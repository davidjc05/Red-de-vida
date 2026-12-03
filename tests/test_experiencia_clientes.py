"""Mejoras de la experiencia de los clientes (diciembre 2026)."""
from datetime import date

import routes.assignments as assignments_mod
import routes.users as users_mod
from tests.test_entreno_del_dia import _asignar, _rutina
from tests.test_series import _cliente
from tests.test_seguridad import _admin, _register


def test_tu_semana_incluye_los_dias_del_mes_anterior(client, monkeypatch):
    # Jueves 3 de diciembre: la semana empezó el lunes 30 de noviembre
    monkeypatch.setattr(assignments_mod, "today_es", lambda: date(2026, 12, 3))
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "semana@test.com")
    rt, _, _ = _rutina(client, admin, "Semana")
    lunes = _asignar(client, admin, rt, uid, date(2026, 11, 30))
    domingo_anterior = _asignar(client, admin, rt, uid, date(2026, 11, 29))
    hoy = _asignar(client, admin, rt, uid, date(2026, 12, 3))
    ids = {a["id"] for a in client.get("/assignments/mine", headers=cli).json()}
    assert lunes in ids and hoy in ids
    assert domingo_anterior not in ids  # la semana pasada sigue sin salir


def test_a_mitad_de_mes_solo_sale_el_mes(client, monkeypatch):
    monkeypatch.setattr(assignments_mod, "today_es", lambda: date(2026, 12, 17))
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "mitad@test.com")
    rt, _, _ = _rutina(client, admin, "Mitad")
    nov = _asignar(client, admin, rt, uid, date(2026, 11, 30))
    dic = _asignar(client, admin, rt, uid, date(2026, 12, 14))
    ids = {a["id"] for a in client.get("/assignments/mine", headers=cli).json()}
    assert dic in ids and nov not in ids


def test_correo_al_aprobar_la_cuenta(client, monkeypatch):
    enviados = []
    monkeypatch.setattr(users_mod, "email_enabled", lambda: True)
    monkeypatch.setattr(users_mod, "send_email", lambda to, subject, body: enviados.append((to, subject, body)))
    admin = _admin(client)
    uid = _register(client, "aprobada@test.com").json()["id"]
    r = client.patch(f"/users/{uid}/status", json={"status": "active", "months": 1}, headers=admin)
    assert r.status_code == 200
    assert len(enviados) == 1
    assert enviados[0][0] == "aprobada@test.com"
    assert "ya está activa" in enviados[0][1]
    # Renovar a alguien que ya estaba activo no manda otro correo de bienvenida
    client.patch(f"/users/{uid}/status", json={"status": "active", "months": 1}, headers=admin)
    assert len(enviados) == 1
