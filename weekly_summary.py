"""Resumen semanal por correo para la entrenadora.

Cada lunes por la mañana (hora de España) le llega un correo con la semana anterior (de lunes a domingo):

* Quién ha entrenado: cada entreno con el peso y las repeticiones de cada serie que apuntó el cliente.
* Quién ha faltado: entrenos que se quedaron sin registrar o a medias, y los que el cliente avisó que no podía.
* Quién lleva días sin aparecer: clientes activos sin ningún entreno, serie ni carrera en 7 días o más.

Lo envía el mismo hilo de los recordatorios diarios (reminders.py): no hace falta ningún programa
externo. Si el lunes el servidor estuvo caído, se manda el martes o el miércoles. Queda anotado en
notification_logs (tipo "weekly_summary", día = lunes de la semana resumida) para no repetirlo.

La entrenadora también puede pedirlo cuando quiera desde la app (POST /reports/weekly/send-me):
llega el resumen de los últimos 7 días, sin contar hoy.
"""
from __future__ import annotations

import html
import logging
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy import func, or_
from sqlalchemy.orm import Session, selectinload

from entrenos import logged_sets, state_of
from models import Activity, Assignment, Block, BlockExercise, Routine, User, WorkoutLog

log = logging.getLogger("weekly_summary")

INACTIVE_DAYS = 7            # "lleva días sin aparecer" a partir de 7 días
SEND_WEEKDAYS = (0, 1, 2)    # lunes; martes o miércoles solo si el lunes no se pudo
KIND = "weekly_summary"

_DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
          "septiembre", "octubre", "noviembre", "diciembre"]


# ── datos ────────────────────────────────────────────────────────────────────

@dataclass
class SetRow:
    number: int
    kg: float | None
    reps: int | None


@dataclass
class ExerciseRow:
    name: str
    sets: list[SetRow]


@dataclass
class WorkoutRow:
    day: date
    routine: str
    state: str           # completed | partial | missed | declined
    sets_done: int
    sets_total: int
    exercises: list[ExerciseRow] = field(default_factory=list)


@dataclass
class ClientWeek:
    id: int
    name: str
    workouts: list[WorkoutRow] = field(default_factory=list)
    activities: int = 0
    activity_km: float = 0.0

    @property
    def trained(self) -> list[WorkoutRow]:
        return [w for w in self.workouts if w.state in ("completed", "partial")]

    @property
    def not_trained(self) -> list[WorkoutRow]:
        return [w for w in self.workouts if w.state in ("missed", "declined")]


@dataclass
class Inactive:
    name: str
    days: int | None      # None = nunca ha registrado nada
    has_plan: bool        # tiene algún entreno asignado


@dataclass
class Summary:
    start: date
    end: date
    clients: list[ClientWeek]
    inactive: list[Inactive]

    @property
    def trained(self) -> list[ClientWeek]:
        return [c for c in self.clients if c.trained or c.activities]

    @property
    def missed(self) -> list[ClientWeek]:
        return [c for c in self.clients if c.not_trained or any(w.state == "partial" for w in c.workouts)]

    def count(self, *states: str) -> int:
        return sum(1 for c in self.clients for w in c.workouts if w.state in states)


def _active_clients(db: Session, today: date):
    return (
        db.query(User)
        .filter(User.role != "admin", User.status == "active",
                or_(User.subscription_until.is_(None), User.subscription_until >= today))
        .order_by(User.name)
        .all()
    )


def build_summary(db: Session, start: date, end: date, today: date | None = None) -> Summary:
    """Resumen de los entrenos con fecha entre start y end (ambos incluidos)."""
    today = today or end + timedelta(days=1)

    assignments = (
        db.query(Assignment)
        .options(
            selectinload(Assignment.routine).selectinload(Routine.blocks)
            .selectinload(Block.exercises).selectinload(BlockExercise.exercise),
            selectinload(Assignment.assigned_to),
        )
        .join(User, User.id == Assignment.assigned_to_id)
        .filter(User.role != "admin", Assignment.date >= start, Assignment.date <= end)
        .order_by(Assignment.date, Assignment.id)
        .all()
    )
    ids = [a.id for a in assignments]
    counts = logged_sets(db, ids)

    # series apuntadas: {entreno: {ejercicio: [series]}}
    logs: dict[int, dict[int, list[WorkoutLog]]] = {}
    if ids:
        for wl in (
            db.query(WorkoutLog)
            .options(selectinload(WorkoutLog.exercise))
            .filter(WorkoutLog.assignment_id.in_(ids))
            .order_by(WorkoutLog.set_number, WorkoutLog.created_at, WorkoutLog.id)
        ):
            logs.setdefault(wl.assignment_id, {}).setdefault(wl.exercise_id, []).append(wl)

    clients: dict[int, ClientWeek] = {}
    for a in assignments:
        user = a.assigned_to
        if user is None:
            continue
        cw = clients.setdefault(user.id, ClientWeek(user.id, user.name or user.email))
        info = state_of(a, counts, today)
        row = WorkoutRow(a.date, a.routine.name if a.routine else "Rutina eliminada",
                         info["state"], info["sets_done"], info["sets_total"])

        mine = dict(logs.get(a.id, {}))
        order: list[tuple[int, str]] = []
        if a.routine:
            for block in a.routine.blocks:
                for be in block.exercises:
                    if be.exercise is not None and be.exercise_id not in [e for e, _ in order]:
                        order.append((be.exercise_id, be.exercise.name))
        # ejercicios apuntados que ya no están en la rutina (se editó después)
        for ex_id, done in mine.items():
            if ex_id not in [e for e, _ in order]:
                ex = done[0].exercise
                order.append((ex_id, ex.name if ex else f"Ejercicio {ex_id}"))
        for ex_id, name in order:
            done = mine.get(ex_id)
            if done:
                row.exercises.append(ExerciseRow(name, [
                    SetRow(l.set_number or i + 1, l.kg, l.reps) for i, l in enumerate(done)
                ]))
        cw.workouts.append(row)

    # carreras y paseos de la semana (se guardan en UTC: vale de sobra para un resumen)
    acts = (
        db.query(Activity.user_id, func.count(Activity.id), func.coalesce(func.sum(Activity.distance_m), 0))
        .join(User, User.id == Activity.user_id)
        .filter(User.role != "admin",
                func.date(Activity.started_at) >= start, func.date(Activity.started_at) <= end)
        .group_by(Activity.user_id)
        .all()
    )
    for uid, n, meters in acts:
        if uid not in clients:
            u = db.get(User, uid)
            clients[uid] = ClientWeek(uid, u.name or u.email)
        clients[uid].activities = int(n)
        clients[uid].activity_km = float(meters or 0) / 1000

    ordered = sorted(clients.values(), key=lambda c: (c.name or "").lower())
    return Summary(start, end, ordered, inactive_clients(db, today))


def inactive_clients(db: Session, today: date) -> list[Inactive]:
    """Clientes activos sin ningún entreno hecho, serie apuntada ni carrera en INACTIVE_DAYS días."""
    clients = _active_clients(db, today)
    if not clients:
        return []
    ids = [c.id for c in clients]
    last_done = dict(
        db.query(Assignment.assigned_to_id, func.max(Assignment.confirmed_at))
        .filter(Assignment.assigned_to_id.in_(ids), Assignment.status == "confirmed")
        .group_by(Assignment.assigned_to_id)
    )
    last_log = dict(
        db.query(WorkoutLog.user_id, func.max(WorkoutLog.created_at))
        .filter(WorkoutLog.user_id.in_(ids)).group_by(WorkoutLog.user_id)
    )
    last_act = dict(
        db.query(Activity.user_id, func.max(Activity.started_at))
        .filter(Activity.user_id.in_(ids)).group_by(Activity.user_id)
    )
    with_plan = {
        uid for (uid,) in db.query(Assignment.assigned_to_id)
        .filter(Assignment.assigned_to_id.in_(ids)).distinct()
    }
    out = []
    for c in clients:
        seen = [d for d in (last_done.get(c.id), last_log.get(c.id), last_act.get(c.id)) if d]
        if seen:
            days = (today - max(seen).date()).days
            if days >= INACTIVE_DAYS:
                out.append(Inactive(c.name or c.email, days, c.id in with_plan))
        else:
            out.append(Inactive(c.name or c.email, None, c.id in with_plan))
    # primero los que llevan más tiempo; los que nunca han entrenado, al final
    out.sort(key=lambda i: (i.days is None, -(i.days or 0), i.name.lower()))
    return out


# ── texto ────────────────────────────────────────────────────────────────────

def _fecha(d: date) -> str:
    return f"{_DIAS[d.weekday()]} {d.day}"


def _rango(start: date, end: date) -> str:
    if start.month == end.month:
        return f"del {start.day} al {end.day} de {_MESES[end.month - 1]}"
    return f"del {start.day} de {_MESES[start.month - 1]} al {end.day} de {_MESES[end.month - 1]}"


def _num(x: float) -> str:
    return (f"{x:.2f}".rstrip("0").rstrip(".")).replace(".", ",")


def _serie(s: SetRow) -> str:
    if s.kg is not None and s.reps is not None:
        return f"{_num(s.kg)} kg × {s.reps}"
    if s.kg is not None:
        return f"{_num(s.kg)} kg"
    if s.reps is not None:
        return f"{s.reps} reps"
    return "—"


_ESTADO = {
    "completed": "Completado",
    "partial": "Incompleto",
    "missed": "No registrado",
    "declined": "Avisó que no podía",
}


def _estado(w: WorkoutRow) -> str:
    if w.state == "partial" and w.sets_total:
        return f"Incompleto {w.sets_done}/{w.sets_total} series"
    return _ESTADO.get(w.state, w.state)


def _hace(i: Inactive) -> str:
    if i.days is None:
        return "todavía no ha registrado ningún entreno" if i.has_plan else "todavía no tiene entrenos asignados"
    return f"{i.days} días sin entrenar"


def _actividades(c: ClientWeek) -> str:
    n = c.activities
    return f"{n} {'carrera o paseo' if n == 1 else 'carreras o paseos'} ({_num(round(c.activity_km, 1))} km)"


def render_text(s: Summary, admin_name: str, app_url: str) -> str:
    out = [f"Hola {admin_name},", "", f"Este es el resumen de la semana {_rango(s.start, s.end)}.", ""]
    out.append(f"Entrenos completados: {s.count('completed')} · Incompletos: {s.count('partial')} · "
               f"No registrados: {s.count('missed')} · Avisaron que no podían: {s.count('declined')}")
    out.append("")

    out.append("QUIÉN HA ENTRENADO")
    if not s.trained:
        out.append("  Nadie ha registrado entrenos esta semana.")
    for c in s.trained:
        out.append(f"\n{c.name}")
        for w in c.trained:
            out.append(f"  {_fecha(w.day).capitalize()} · {w.routine} · {_estado(w)}")
            for e in w.exercises:
                out.append(f"    - {e.name}: " + ", ".join(_serie(x) for x in e.sets))
        if c.activities:
            out.append(f"  Además: {_actividades(c)}")
    out.append("")

    out.append("QUIÉN HA FALTADO")
    if not s.missed:
        out.append("  Nadie. ¡Semana perfecta!")
    for c in s.missed:
        faltas = [w for w in c.workouts if w.state in ("missed", "partial", "declined")]
        out.append(f"  • {c.name}: " + "; ".join(f"{_fecha(w.day)} ({w.routine}) {_estado(w).lower()}" for w in faltas))
    out.append("")

    out.append(f"LLEVAN {INACTIVE_DAYS} DÍAS O MÁS SIN APARECER")
    if not s.inactive:
        out.append("  Nadie. Todos tus clientes activos han entrenado esta semana.")
    for i in s.inactive:
        out.append(f"  • {i.name}: {_hace(i)}")

    out += ["", f"Abre Red de Vida para ver más detalle: {app_url}",
            "Puedes dejar de recibir este correo en Mis datos y ajustes → Recordatorios por correo."]
    return "\n".join(out)


# ── HTML (con estilos en línea, que es lo que entienden Gmail y Outlook) ─────

_INK, _MUTED, _LIME, _BG, _LINE = "#1B1D17", "#6B6F63", "#E3EF45", "#F6F7F2", "#ECEEE4"
_PILL = {
    "completed": ("#E3EF45", "#1B1D17"),
    "partial": ("#FFE8B3", "#6A4A00"),
    "missed": ("#FDE2E1", "#9B1C1C"),
    "declined": ("#E8E9E4", "#4B4F45"),
}


def _e(x) -> str:
    return html.escape(str(x))


def _pill(w: WorkoutRow) -> str:
    bg, fg = _PILL.get(w.state, ("#E8E9E4", _INK))
    return (f'<span style="display:inline-block;background:{bg};color:{fg};border-radius:999px;'
            f'padding:3px 10px;font-size:12px;font-weight:700;white-space:nowrap">{_e(_estado(w))}</span>')


def _section(title: str, body: str) -> str:
    return (f'<tr><td style="padding:22px 24px 6px"><div style="font-size:13px;font-weight:800;'
            f'letter-spacing:.06em;text-transform:uppercase;color:{_MUTED}">{_e(title)}</div></td></tr>'
            f'<tr><td style="padding:0 24px">{body}</td></tr>')


def _stat(n: int, label: str, bg: str) -> str:
    return (f'<td width="25%" style="padding:4px"><div style="background:{bg};border-radius:14px;padding:12px 6px;'
            f'text-align:center"><div style="font-size:24px;font-weight:800;color:{_INK}">{n}</div>'
            f'<div style="font-size:11px;color:{_INK};opacity:.75">{_e(label)}</div></div></td>')


def _workout_html(w: WorkoutRow) -> str:
    rows = ""
    for e in w.exercises:
        sets = "".join(
            f'<span style="display:inline-block;background:{_BG};border:1px solid {_LINE};border-radius:8px;'
            f'padding:3px 8px;margin:2px 4px 2px 0;font-size:13px;white-space:nowrap">'
            f'<span style="color:{_MUTED}">S{x.number}</span>&nbsp; <b>{_e(_serie(x))}</b></span>'
            for x in e.sets
        )
        rows += (f'<tr><td style="padding:6px 0;border-top:1px solid {_LINE};font-size:14px;color:{_INK};'
                 f'vertical-align:top;width:38%">{_e(e.name)}</td>'
                 f'<td style="padding:4px 0;border-top:1px solid {_LINE}">{sets}</td></tr>')
    if not rows:
        rows = (f'<tr><td colspan="2" style="padding:6px 0;border-top:1px solid {_LINE};font-size:13px;'
                f'color:{_MUTED}">Sin series apuntadas</td></tr>')
    return (f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 10px">'
            f'<tr><td style="padding:4px 0 6px;font-size:14px;color:{_INK}"><b>{_e(_fecha(w.day).capitalize())}</b>'
            f' · {_e(w.routine)}</td><td align="right" style="padding:4px 0 6px">{_pill(w)}</td></tr>'
            f'<tr><td colspan="2"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">{rows}'
            f'</table></td></tr></table>')


def _card(inner: str) -> str:
    return (f'<div style="border:1px solid {_LINE};border-radius:16px;padding:12px 14px;margin:0 0 10px;'
            f'background:#fff">{inner}</div>')


def _empty(text: str) -> str:
    return f'<p style="margin:4px 0 8px;font-size:14px;color:{_MUTED}">{_e(text)}</p>'


def render_html(s: Summary, admin_name: str, app_url: str) -> str:
    stats = ("<table role='presentation' width='100%' cellspacing='0' cellpadding='0'><tr>"
             + _stat(s.count("completed"), "Completados", _LIME)
             + _stat(s.count("partial"), "Incompletos", "#FFE8B3")
             + _stat(s.count("missed"), "No registrados", "#FDE2E1")
             + _stat(len(s.inactive), "Sin aparecer", "#E8E9E4")
             + "</tr></table>")

    trained = ""
    for c in s.trained:
        inner = f'<div style="font-size:16px;font-weight:800;color:{_INK};margin:2px 0 4px">{_e(c.name)}</div>'
        inner += "".join(_workout_html(w) for w in c.trained)
        if c.activities:
            inner += (f'<div style="font-size:13px;color:{_MUTED};margin-top:2px">Además: '
                      f'{_e(_actividades(c))}</div>')
        trained += _card(inner)
    trained = trained or _empty("Nadie ha registrado entrenos esta semana.")

    missed = ""
    for c in s.missed:
        items = "".join(
            f'<tr><td style="padding:5px 0;font-size:14px;color:{_INK}">{_e(_fecha(w.day).capitalize())} · {_e(w.routine)}</td>'
            f'<td align="right" style="padding:5px 0">{_pill(w)}</td></tr>'
            for w in c.workouts if w.state in ("missed", "partial", "declined")
        )
        missed += _card(f'<div style="font-size:15px;font-weight:800;color:{_INK};margin-bottom:2px">{_e(c.name)}</div>'
                        f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0">{items}</table>')
    missed = missed or _empty("Nadie. ¡Semana perfecta!")

    inactive = "".join(
        f'<tr><td style="padding:8px 0;border-top:1px solid {_LINE};font-size:14px;color:{_INK}"><b>{_e(i.name)}</b></td>'
        f'<td align="right" style="padding:8px 0;border-top:1px solid {_LINE};font-size:13px;color:'
        f'{"#9B1C1C" if (i.days or 0) >= 14 else _MUTED}">{_e(_hace(i))}</td></tr>'
        for i in s.inactive
    )
    inactive = (_card(f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0">{inactive}</table>')
                if inactive else _empty("Nadie. Todos tus clientes activos han entrenado esta semana."))

    return f"""<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Resumen semanal</title></head>
<body style="margin:0;padding:0;background:{_BG};font-family:'Plus Jakarta Sans',Segoe UI,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:{_BG}"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fff;border-radius:22px;overflow:hidden">
<tr><td style="background:{_LIME};padding:22px 24px">
  <div style="font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:{_INK};opacity:.7">Red de Vida · Resumen semanal</div>
  <div style="font-size:24px;font-weight:800;color:{_INK};margin-top:4px">Semana {_e(_rango(s.start, s.end))}</div>
</td></tr>
<tr><td style="padding:20px 24px 4px;font-size:15px;color:{_INK}">Hola {_e(admin_name)}, así ha ido la semana de tus clientes.</td></tr>
<tr><td style="padding:8px 20px 0">{stats}</td></tr>
{_section("Quién ha entrenado", trained)}
{_section("Quién ha faltado", missed)}
{_section(f"Llevan {INACTIVE_DAYS} días o más sin aparecer", inactive)}
<tr><td align="center" style="padding:22px 24px 8px">
  <a href="{_e(app_url)}" style="display:inline-block;background:{_INK};color:#fff;text-decoration:none;border-radius:999px;padding:12px 26px;font-size:15px;font-weight:700">Abrir Red de Vida</a>
</td></tr>
<tr><td style="padding:8px 24px 22px;font-size:12px;color:{_MUTED};text-align:center">
  Te llega cada lunes por la mañana. Puedes desactivarlo en Mis datos y ajustes → Recordatorios por correo.
</td></tr>
</table></td></tr></table></body></html>"""


# ── envío ────────────────────────────────────────────────────────────────────

def last_week(today: date) -> tuple[date, date]:
    """Lunes y domingo de la semana anterior a la de `today`."""
    monday = today - timedelta(days=today.weekday())
    return monday - timedelta(days=7), monday - timedelta(days=1)


def _first_name(user: User) -> str:
    return (user.name or "").split(" ")[0] or "hola"


def compose(db: Session, admin: User, start: date, end: date, today: date, app_url: str):
    s = build_summary(db, start, end, today)
    subject = f"Resumen semanal: {_rango(start, end)}"
    name = _first_name(admin)
    return subject, render_text(s, name, app_url), render_html(s, name, app_url)


def send_weekly_summary(db: Session, today: date, send, deliver, app_url: str) -> int:
    """Se llama cada día desde el hilo de recordatorios; solo envía de lunes a miércoles y una vez por semana.
    `deliver` es reminders._deliver (anota el envío para no repetirlo)."""
    if today.weekday() not in SEND_WEEKDAYS:
        return 0
    start, end = last_week(today)
    admins = (
        db.query(User)
        .filter(User.role == "admin", User.status == "active", User.email_reminders.is_(True))
        .all()
    )
    sent = 0
    for admin in admins:
        subject, text, body_html = compose(db, admin, start, end, today, app_url)
        html_send = lambda to, subj, txt: send(to, subj, txt, html=body_html)  # noqa: E731
        # se anota con el lunes de la semana resumida: así el martes ya no se repite
        if deliver(db, html_send, KIND, admin, start, subject, text):
            sent += 1
    return sent
