"""Chat entre cada cliente y la entrenadora."""
from tests.test_seguridad import _admin, _headers, _register


def _cliente(client, admin, email):
    uid = _register(client, email, name=email.split("@")[0].capitalize()).json()["id"]
    client.patch(f"/users/{uid}/status", json={"status": "active"}, headers=admin)
    return uid, _headers(client, email)


def test_conversacion_completa_y_no_leidos(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "chat1@test.com")

    # El cliente escribe; a la entrenadora le sale como no leído
    r = client.post("/chat/messages", json={"body": "  Hola, ¿mañana a qué hora?  "}, headers=cli)
    assert r.status_code == 201 and r.json()["body"] == "Hola, ¿mañana a qué hora?" and r.json()["mine"]
    first_id = r.json()["id"]
    assert client.get("/chat/unread", headers=admin).json()["unread"] >= 1
    conv = next(c for c in client.get("/chat/conversations", headers=admin).json() if c["client_id"] == uid)
    assert conv["unread"] == 1 and conv["last_message"]["body"].startswith("Hola") and not conv["last_message"]["mine"]

    # La entrenadora abre la conversación: queda leída y el cliente lo ve como "Leído"
    r = client.get("/chat/messages", params={"client_id": uid}, headers=admin).json()
    assert [m["mine"] for m in r["messages"]] == [False] and r["partner"]["id"] == uid
    conv = next(c for c in client.get("/chat/conversations", headers=admin).json() if c["client_id"] == uid)
    assert conv["unread"] == 0
    assert client.get("/chat/messages", headers=cli).json()["read_until"] == first_id

    # Responde; al cliente le llega solo lo nuevo con after_id
    client.post("/chat/messages", json={"body": "A las 10", "client_id": uid}, headers=admin)
    assert client.get("/chat/unread", headers=cli).json()["unread"] == 1
    r = client.get("/chat/messages", params={"after_id": first_id}, headers=cli).json()
    assert [m["body"] for m in r["messages"]] == ["A las 10"] and not r["messages"][0]["mine"]
    assert r["partner"]["name"] == "Test"   # la entrenadora (admin@test.com)
    assert client.get("/chat/unread", headers=cli).json()["unread"] == 0


def test_cada_cliente_solo_ve_su_chat(client):
    admin = _admin(client)
    a_id, a = _cliente(client, admin, "chata@test.com")
    b_id, b = _cliente(client, admin, "chatb@test.com")
    client.post("/chat/messages", json={"body": "secreto de A"}, headers=a)

    # B no puede leer ni escribir en el chat de A, ni ver la lista de conversaciones
    assert client.get("/chat/messages", params={"client_id": a_id}, headers=b).status_code == 403
    assert client.post("/chat/messages", json={"body": "x", "client_id": a_id}, headers=b).status_code == 403
    assert client.get("/chat/conversations", headers=b).status_code == 403
    assert all(m["body"] != "secreto de A" for m in client.get("/chat/messages", headers=b).json()["messages"])
    # Sin sesión, nada
    assert client.get("/chat/unread").status_code == 401


def test_mensajes_no_validos(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "chatv@test.com")
    assert client.post("/chat/messages", json={"body": "   "}, headers=cli).status_code == 422
    assert client.post("/chat/messages", json={"body": "x" * 2001}, headers=cli).status_code == 422
    # La entrenadora tiene que decir a quién escribe, y debe ser un cliente
    assert client.post("/chat/messages", json={"body": "hola"}, headers=admin).status_code == 404
    me = client.get("/auth/me", headers=admin).json()["id"]
    assert client.post("/chat/messages", json={"body": "hola", "client_id": me}, headers=admin).status_code == 404


def test_borrar_cliente_borra_sus_mensajes_y_salen_en_la_descarga(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "chatdel@test.com")
    client.post("/chat/messages", json={"body": "mi mensaje"}, headers=cli)
    client.post("/chat/messages", json={"body": "respuesta", "client_id": uid}, headers=admin)

    datos = client.get("/auth/me/export", headers=cli).json()
    assert [(m["de"], m["texto"]) for m in datos["mensajes_del_chat"]] == [("yo", "mi mensaje"), ("entrenadora", "respuesta")]

    assert client.delete(f"/users/{uid}", headers=admin).status_code == 204
    assert all(c["client_id"] != uid for c in client.get("/chat/conversations", headers=admin).json())
    from database import SessionLocal
    from models import Message
    db = SessionLocal()
    assert db.query(Message).filter(Message.client_id == uid).count() == 0
    db.close()
