"""Los pesos solo se apuntan el día del entreno. Si pasa el día sin apuntarlos queda como
"No registrado" (missed); al apuntar todas las series queda "completed"."""
from datetime import timedelta

from tests.test_series import _cliente
from tests.test_seguridad import _admin
from timeutil import today_es


def _rutina(c, admin, nombre):
    e1 = c.post("/exercises", json={"name": f"Remo {nombre}", "muscle_group": "Espalda"}, headers=admin).json()["id"]
    e2 = c.post("/exercises", json={"name": f"Curl {nombre}", "muscle_group": "Brazo"}, headers=admin).json()["id"]
    rt = c.post("/routines/", json={"name": nombre, "user_id": 1, "date": str(today_es())}, headers=admin).json()["id"]
    c.put(f"/routines/{rt}/full", json={"name": nombre, "blocks": [{"name": "B", "exercises": [
        {"exerciseId": e1, "sets": 2, "reps": 10}, {"exerciseId": e2, "sets": 1, "reps": 12}]}]}, headers=admin)
    return rt, e1, e2


def _asignar(c, admin, rt, uid, dia):
    return c.post("/assignments/", json={"routine_id": rt, "assigned_to_ids": [uid], "date": str(dia)}, headers=admin).json()[0]["id"]


def _estado(c, cli, a):
    return next(x for x in c.get("/assignments/mine", headers=cli).json() if x["id"] == a)


def test_solo_se_apuntan_pesos_el_mismo_dia(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "dia1@test.com")
    rt, e1, _ = _rutina(client, admin, "Dia1")
    hoy = today_es()
    # (ayer/mañana pueden caer en otro mes; el cliente solo ve su mes, así que se mira con la entrenadora)
    ayer, manana = _asignar(client, admin, rt, uid, hoy - timedelta(days=1)), _asignar(client, admin, rt, uid, hoy + timedelta(days=1))
    de_hoy = _asignar(client, admin, rt, uid, hoy)
    serie = lambda a: {"assignment_id": a, "exercise_id": e1, "sets": [{"kg": 30, "reps": 10}]}

    assert client.post("/assignments/log/sets", json=serie(ayer), headers=cli).status_code == 409
    assert client.post("/assignments/log/sets", json=serie(manana), headers=cli).status_code == 409
    assert client.post("/assignments/log", json={"assignment_id": ayer, "exercise_id": e1, "kg": 1, "reps": 1}, headers=cli).status_code == 409
    assert client.post("/assignments/log/sets", json=serie(de_hoy), headers=cli).status_code == 200

    sesiones = {x["id"]: x for x in client.get("/assignments/clients", headers=admin).json() if x["assigned_to"]["id"] == uid}
    assert sesiones[ayer]["state"] == "missed"        # pasó sin registrar → No registrado
    assert sesiones[manana]["state"] == "upcoming"
    assert (sesiones[de_hoy]["state"], sesiones[de_hoy]["sets_done"], sesiones[de_hoy]["sets_total"]) == ("today", 1, 3)


def test_al_apuntar_todas_las_series_queda_completado(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "dia2@test.com")
    rt, e1, e2 = _rutina(client, admin, "Dia2")
    a = _asignar(client, admin, rt, uid, today_es())

    # no se puede marcar como hecho sin apuntar los pesos
    assert client.patch(f"/assignments/{a}/confirm", json={"status": "confirmed"}, headers=cli).status_code == 409

    r = client.post("/assignments/log/sets", json={"assignment_id": a, "exercise_id": e1,
                                                   "sets": [{"kg": 40, "reps": 10}, {"kg": 42, "reps": 9}]}, headers=cli).json()
    assert r["state"] == "today" and (r["sets_done"], r["sets_total"]) == (2, 3)
    r = client.post("/assignments/log/sets", json={"assignment_id": a, "exercise_id": e2,
                                                   "sets": [{"kg": 12, "reps": 12}]}, headers=cli).json()
    assert r["state"] == "completed"
    x = _estado(client, cli, a)
    assert x["state"] == "completed" and x["status"] == "confirmed" and x["confirmed_at"]

    # la entrenadora lo ve como completado
    w = next(w for w in client.get(f"/tracking/client/{uid}", headers=admin).json()["workouts"] if w["assignment_id"] == a)
    assert w["state"] == "completed" and w["status"] == "confirmed"

    # ya completado: no se puede decir "no puedo entrenar"
    assert client.patch(f"/assignments/{a}/confirm", json={"status": "declined"}, headers=cli).status_code == 409

    # si quita una serie el mismo día, vuelve a estar pendiente
    client.post("/assignments/log/sets", json={"assignment_id": a, "exercise_id": e2, "sets": []}, headers=cli)
    x = _estado(client, cli, a)
    assert x["state"] == "today" and x["status"] == "pending"


def test_dia_pasado_con_algunas_series_es_incompleto_y_no_se_rechaza(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "dia3@test.com")
    rt, e1, _ = _rutina(client, admin, "Dia3")
    a = _asignar(client, admin, rt, uid, today_es())
    client.post("/assignments/log/sets", json={"assignment_id": a, "exercise_id": e1, "sets": [{"kg": 40, "reps": 10}]}, headers=cli)

    from unittest.mock import patch
    manana = today_es() + timedelta(days=1)
    with patch("entrenos.today_es", return_value=manana), patch("routes.assignments.today_es", return_value=manana), \
            patch("routes.tracking.today_es", return_value=manana):
        w = next(w for w in client.get(f"/tracking/client/{uid}", headers=admin).json()["workouts"] if w["assignment_id"] == a)
        assert w["state"] == "partial" and (w["sets_done"], w["sets_total"]) == (1, 3)
        assert client.patch(f"/assignments/{a}/confirm", json={"status": "declined"}, headers=cli).status_code == 409
        assert client.post("/assignments/log/sets", json={"assignment_id": a, "exercise_id": e1, "sets": []}, headers=cli).status_code == 409


def test_no_puedo_entrenar_y_entrenos_antiguos(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "dia4@test.com")
    rt, _, _ = _rutina(client, admin, "Dia4")
    a = _asignar(client, admin, rt, uid, today_es())
    assert client.patch(f"/assignments/{a}/confirm", json={"status": "declined"}, headers=cli).json()["state"] == "declined"

    # un entreno antiguo que quedó "confirmed" (antes de este cambio) sigue contando como hecho
    from database import SessionLocal
    from models import Assignment
    viejo = _asignar(client, admin, rt, uid, today_es() - timedelta(days=3))
    s = SessionLocal()
    s.query(Assignment).filter(Assignment.id == viejo).update({"status": "confirmed"})
    s.commit(); s.close()
    w = next(w for w in client.get(f"/tracking/client/{uid}", headers=admin).json()["workouts"] if w["assignment_id"] == viejo)
    assert w["state"] == "completed"
