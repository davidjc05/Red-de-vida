"""Estado de cada entreno asignado, calculado a partir de las series que ha apuntado el cliente.

Reglas:
* Los pesos solo se pueden apuntar el MISMO día del entreno (hora de España).
* "completed"  → ha apuntado todas las series de todos los ejercicios de la rutina.
* "today"      → es hoy y todavía le faltan series: puede apuntarlas.
* "upcoming"   → es otro día más adelante: todavía no se puede registrar.
* "partial"    → el día ya pasó y apuntó algunas series pero no todas.
* "missed"     → el día ya pasó y no apuntó nada: "No entrenado / No registrado".
* "declined"   → el cliente avisó de que no podía entrenar.

Los entrenos antiguos que quedaron "confirmed" (de antes de este cambio) se siguen contando
como completados, para no cambiar el historial.
"""
from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from models import Assignment, WorkoutLog
from timeutil import today_es, utcnow


def planned_sets(assignment: Assignment) -> dict[int, int]:
    """Series que pide la rutina, por ejercicio. Si un ejercicio sale dos veces, vale la mayor
    (los pesos se apuntan una sola vez por ejercicio)."""
    plan: dict[int, int] = {}
    routine = assignment.routine
    if not routine:
        return plan
    for block in routine.blocks:
        for be in block.exercises:
            if be.exercise_id is None or be.exercise is None:
                continue
            plan[be.exercise_id] = max(plan.get(be.exercise_id, 0), max(be.sets or 3, 1))
    return plan


def logged_sets(db: Session, assignment_ids: list[int]) -> dict[tuple[int, int], int]:
    """Cuántas series distintas hay apuntadas por (entreno, ejercicio), en una sola consulta."""
    if not assignment_ids:
        return {}
    rows = (
        db.query(WorkoutLog.assignment_id, WorkoutLog.exercise_id, func.count(func.distinct(WorkoutLog.set_number)))
        .filter(WorkoutLog.assignment_id.in_(assignment_ids))
        .group_by(WorkoutLog.assignment_id, WorkoutLog.exercise_id)
        .all()
    )
    return {(a, e): n for a, e, n in rows}


def progress(assignment: Assignment, counts: dict[tuple[int, int], int]) -> tuple[int, int]:
    """(series hechas, series que pide la rutina)."""
    plan = planned_sets(assignment)
    total = sum(plan.values())
    done = sum(min(counts.get((assignment.id, e), 0), n) for e, n in plan.items())
    return done, total


def state_of(assignment: Assignment, counts: dict[tuple[int, int], int], today: date | None = None) -> dict:
    today = today or today_es()
    done, total = progress(assignment, counts)
    complete = done >= total if total else assignment.status == "confirmed"
    past = assignment.date < today

    if complete or (past and assignment.status == "confirmed"):
        state = "completed"
    elif assignment.status == "declined":
        state = "declined"
    elif past:
        state = "partial" if done else "missed"
    elif assignment.date == today:
        state = "today"
    else:
        state = "upcoming"
    return {"state": state, "sets_done": done, "sets_total": total}


def update_completion(db: Session, assignment: Assignment) -> dict:
    """Después de guardar series: si ya están todas, el entreno queda completado
    (status "confirmed"); si se quitó alguna, vuelve a pendiente."""
    info = state_of(assignment, logged_sets(db, [assignment.id]))
    if info["state"] == "completed" and info["sets_total"]:
        if assignment.status != "confirmed":
            assignment.status = "confirmed"
            assignment.confirmed_at = utcnow()
            assignment.declined_at = None
    elif assignment.status == "confirmed":
        assignment.status = "pending"
        assignment.confirmed_at = None
    return info
