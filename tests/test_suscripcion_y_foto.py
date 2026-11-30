"""Suscripciones de 1 o 2 meses que caducan y foto de perfil guardada en el servidor."""
import base64
import io
from datetime import date, timedelta

from PIL import Image

from database import SessionLocal
from models import User
from tests.test_seguridad import _admin, _headers, _login, _register
from timeutil import add_months, today_es


def test_sumar_meses():
    assert add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert add_months(date(2026, 11, 30), 2) == date(2027, 1, 30)
    assert add_months(date(2026, 12, 15), 1) == date(2027, 1, 15)


def _fijar_fin(uid, fin):
    db = SessionLocal()
    u = db.get(User, uid)
    u.subscription_until = fin
    db.commit()
    db.close()


def test_aprobar_con_meses_y_caducar(client):
    admin = _admin(client)
    uid = _register(client, "mensual@test.com").json()["id"]

    r = client.patch(f"/users/{uid}/status", json={"status": "active", "months": 1}, headers=admin)
    assert r.status_code == 200
    assert r.json()["subscription_until"] == add_months(today_es(), 1).isoformat()
    cli = _headers(client, "mensual@test.com")
    assert client.get("/auth/me", headers=cli).status_code == 200

    # Pasa la fecha: el token deja de valer y no puede volver a entrar
    _fijar_fin(uid, today_es() - timedelta(days=1))
    assert client.get("/auth/me", headers=cli).status_code == 401
    r = _login(client, "mensual@test.com")
    assert r.status_code == 403 and "caducado" in r.json()["detail"]

    # Renovar 2 meses: cuenta desde hoy y vuelve a entrar
    r = client.patch(f"/users/{uid}/status", json={"status": "active", "months": 2}, headers=admin)
    assert r.json()["subscription_until"] == add_months(today_es(), 2).isoformat()
    assert _login(client, "mensual@test.com").status_code == 200


def test_renovar_antes_de_tiempo_suma_al_final(client):
    admin = _admin(client)
    uid = _register(client, "renueva@test.com").json()["id"]
    fin = today_es() + timedelta(days=10)
    client.patch(f"/users/{uid}/status", json={"status": "active"}, headers=admin)
    _fijar_fin(uid, fin)
    r = client.patch(f"/users/{uid}/status", json={"status": "active", "months": 1}, headers=admin)
    assert r.json()["subscription_until"] == add_months(fin, 1).isoformat()


def test_el_ultimo_dia_aun_puede_entrar_y_sin_fecha_nunca_caduca(client):
    admin = _admin(client)
    uid = _register(client, "ultimo@test.com").json()["id"]
    client.patch(f"/users/{uid}/status", json={"status": "active"}, headers=admin)
    assert _login(client, "ultimo@test.com").status_code == 200   # sin fecha: como antes
    _fijar_fin(uid, today_es())
    assert _login(client, "ultimo@test.com").status_code == 200   # hoy es el último día


def test_meses_no_validos(client):
    admin = _admin(client)
    uid = _register(client, "tres@test.com").json()["id"]
    assert client.patch(f"/users/{uid}/status", json={"status": "active", "months": 3}, headers=admin).status_code == 422


def _foto(w=1200, h=800):
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (200, 220, 60)).save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def test_foto_de_perfil_se_guarda_reducida_y_la_ve_la_entrenadora(client):
    admin = _admin(client)
    uid = _register(client, "foto@test.com").json()["id"]
    client.patch(f"/users/{uid}/status", json={"status": "active", "months": 1}, headers=admin)
    cli = _headers(client, "foto@test.com")

    r = client.put("/auth/me/avatar", json={"image": _foto()}, headers=cli)
    assert r.status_code == 200
    guardada = r.json()["avatar"]
    assert guardada.startswith("data:image/jpeg;base64,")
    img = Image.open(io.BytesIO(base64.b64decode(guardada.split(",", 1)[1])))
    assert img.size == (256, 256)

    assert client.get("/auth/me", headers=cli).json()["avatar"] == guardada
    clientes = client.get("/users/", headers=admin).json()
    assert next(u for u in clientes if u["id"] == uid)["avatar"] == guardada

    assert client.delete("/auth/me/avatar", headers=cli).json()["avatar"] is None


def test_foto_no_valida(client):
    _admin(client)
    admin = _headers(client, "admin@test.com")
    r = client.put("/auth/me/avatar", json={"image": base64.b64encode(b"no soy una foto").decode()}, headers=admin)
    assert r.status_code == 400
