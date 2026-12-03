"""Resumen semanal para la entrenadora: quién entrenó (con pesos y repeticiones), quién faltó
y quién lleva días sin aparecer. Sale los lunes y no se repite en la semana."""
from datetime import date, datetime, timedelta

import pytest

import reminders
import weekly_summary
from database import SessionLocal
from models import Activity, Assignment, NotificationLog, User, WorkoutLog
from tests.test_entreno_del_dia import _asignar, _rutina
from tests.test_series import _cliente
from tests.test_seguridad import _admin

# La base de datos se comparte entre pruebas: cada prueba usa su propia semana (un año distinto)
_n = iter(range(100))


class Outbox:
    def __init__(self):
        self.sent = []

    def __call__(self, to, subject, text, html=None):
        self.sent.append((to, subject, text, html))


def _series(aid, uid, ex, filas, cuando):
    s = SessionLocal()
    for n, (kg, reps) in enumerate(filas, 1):
        s.add(WorkoutLog(assignment_id=aid, user_id=uid, exercise_id=ex, kg=kg, reps=reps, set_number=n,
                         created_at=cuando))
    s.commit(); s.close()


class Semana:
    pass


@pytest.fixture()
def semana(client):
    k = next(_n)
    w = Semana()
    first = date(2030 + k, 3, 1)
    w.lunes = LUNES = first + timedelta(days=(7 - first.weekday()) % 7)
    w.hoy = LUNES + timedelta(days=7)   # el lunes siguiente: día de envío
    w.rango = weekly_summary._rango(LUNES, LUNES + timedelta(days=6))
    cuando = datetime.combine(LUNES, datetime.min.time()) + timedelta(hours=18)
    admin = w.admin = _admin(client)
    s = SessionLocal()
    s.query(NotificationLog).filter(NotificationLog.kind == weekly_summary.KIND).delete()
    s.commit(); s.close()

    ana, _ = _cliente(client, admin, f"ana{k}@semanal.com")
    beto, _ = _cliente(client, admin, f"beto{k}@semanal.com")
    cris, _ = _cliente(client, admin, f"cris{k}@semanal.com")
    s = SessionLocal()
    for uid, name in ((ana, f"Ana{k} Semanal"), (beto, f"Beto{k} Semanal"), (cris, f"Cris{k} Semanal")):
        s.get(User, uid).name = name
    s.commit(); s.close()

    rt, e1, e2 = _rutina(client, admin, f"Pierna{k}")   # e1: 2 series, e2: 1 serie
    a_ana = _asignar(client, admin, rt, ana, LUNES)
    _asignar(client, admin, rt, beto, LUNES + timedelta(days=2))
    a_cris = _asignar(client, admin, rt, cris, LUNES + timedelta(days=4))
    _series(a_ana, ana, e1, [(40, 10), (42.5, 8)], cuando)
    _series(a_ana, ana, e2, [(None, 12)], cuando)
    _series(a_cris, cris, e1, [(20, 10)], cuando + timedelta(days=4))
    s = SessionLocal()
    s.add(Activity(user_id=ana, kind="run", started_at=cuando + timedelta(days=2), elapsed_s=1800, distance_m=5200))
    s.query(Assignment).filter(Assignment.id == a_ana).update({"status": "confirmed",
                                                               "confirmed_at": cuando})
    s.commit(); s.close()
    w.k = k
    return w


def test_resumen_con_pesos_faltas_y_sin_aparecer(semana):
    k, L = semana.k, semana.lunes
    db = SessionLocal()
    s = weekly_summary.build_summary(db, L, L + timedelta(days=6), semana.hoy)
    text = weekly_summary.render_text(s, "Laura", "https://app")
    html = weekly_summary.render_html(s, "Laura", "https://app")
    db.close()

    assert semana.rango in text
    entreno, faltas = text.split("QUIÉN HA FALTADO")
    faltas, sin_aparecer = faltas.split("SIN APARECER")
    # quién ha entrenado, con cada serie
    assert f"Ana{k} Semanal" in entreno and f"Lunes {L.day} · Pierna{k} · Completado" in entreno
    assert f"Remo Pierna{k}: 40 kg × 10, 42,5 kg × 8" in entreno
    assert f"Curl Pierna{k}: 12 reps" in entreno
    assert "1 carrera o paseo (5,2 km)" in entreno
    assert f"Cris{k} Semanal" in entreno and "Incompleto 1/3 series" in entreno
    assert f"Beto{k} Semanal" not in entreno
    # quién ha faltado
    mie = L + timedelta(days=2)
    assert f"Beto{k} Semanal: miércoles {mie.day} (Pierna{k}) no registrado" in faltas
    assert f"Cris{k} Semanal" in faltas and f"Ana{k} Semanal" not in faltas
    # sin aparecer: Beto nunca ha apuntado nada; Ana entrenó hace 5 días (carrera del miércoles): no sale
    assert f"Beto{k} Semanal: todavía no ha registrado ningún entreno" in sin_aparecer
    assert f"Ana{k} Semanal" not in sin_aparecer and f"Cris{k} Semanal" not in sin_aparecer
    # versión bonita: mismos datos
    assert "42,5 kg × 8" in html and "Completado" in html and "Abrir Red de Vida" in html


def test_nombres_con_html_no_rompen_el_correo():
    w = weekly_summary.WorkoutRow(date(2030, 1, 7), "<b>Rutina</b>", "completed", 1, 1,
                                  [weekly_summary.ExerciseRow("<script>x</script>", [weekly_summary.SetRow(1, 10, 5)])])
    s = weekly_summary.Summary(date(2030, 1, 7), date(2030, 1, 13),
                               [weekly_summary.ClientWeek(1, "Eva <img>", [w])], [])
    html = weekly_summary.render_html(s, "Laura", "https://app")
    assert "<script>" not in html and "&lt;script&gt;" in html and "Eva &lt;img&gt;" in html


def test_se_envia_el_lunes_una_sola_vez(semana):
    db = SessionLocal()
    out = Outbox()
    hoy = semana.hoy
    assert weekly_summary.send_weekly_summary(db, hoy + timedelta(days=3), out, reminders._deliver, "https://app") == 0  # jueves
    assert reminders.run_daily(db, hoy, out)["weekly_summaries"] == 1
    mios = [m for m in out.sent if m[0] == "admin@test.com" and m[1].startswith("Resumen semanal")]
    assert len(mios) == 1
    to, subject, text, html = mios[0]
    assert semana.rango in subject and "42,5 kg × 8" in text and html and "<table" in html
    # martes: esa semana ya se mandó, no se repite
    assert weekly_summary.send_weekly_summary(db, hoy + timedelta(days=1), out, reminders._deliver, "https://app") == 0
    db.close()


def test_si_el_lunes_falla_sale_el_martes(semana):
    db = SessionLocal()

    def roto(*a, **k):
        raise RuntimeError("Brevo caído")

    assert weekly_summary.send_weekly_summary(db, semana.hoy, roto, reminders._deliver, "https://app") == 0
    out = Outbox()
    assert weekly_summary.send_weekly_summary(db, semana.hoy + timedelta(days=1), out, reminders._deliver, "https://app") == 1
    db.close()


def test_pedirlo_a_mano(client, semana, monkeypatch):
    from routes import reports
    from tests.test_seguridad import _headers

    assert client.post("/reports/weekly/send-me", headers=semana.admin).status_code == 503  # sin Brevo configurado
    out = Outbox()
    monkeypatch.setattr(reports, "email_enabled", lambda: True)
    monkeypatch.setattr(reports, "send_email", out)
    cliente = _headers(client, f"ana{semana.k}@semanal.com")
    assert client.post("/reports/weekly/send-me", headers=cliente).status_code == 403
    r = client.post("/reports/weekly/send-me", headers=semana.admin)
    assert r.status_code == 200 and r.json()["email"] == "admin@test.com"
    assert out.sent and out.sent[0][3] and out.sent[0][1].startswith("Resumen semanal")
