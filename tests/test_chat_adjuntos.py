"""Fotos, vídeos, notas de voz y archivos en el chat."""
import io
from urllib.parse import parse_qs, urlparse

import chat_storage
from tests.test_seguridad import _admin, _headers, _register

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 200


def _cliente(client, admin, email):
    uid = _register(client, email).json()["id"]
    client.patch(f"/users/{uid}/status", json={"status": "active"}, headers=admin)
    return uid, _headers(client, email)


def _enviar(client, headers, nombre, contenido, tipo, **form):
    return client.post("/chat/attachments", headers=headers,
                       files={"file": (nombre, io.BytesIO(contenido), tipo)},
                       data={k: str(v) for k, v in form.items()})


def test_foto_con_texto_y_nota_de_voz(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "adj1@test.com")

    r = _enviar(client, cli, "rodilla.png", PNG, "image/png", body="Así tengo la rodilla")
    assert r.status_code == 201, r.text
    m = r.json()
    assert m["body"] == "Así tengo la rodilla" and m["attachment"]["kind"] == "image"
    assert m["attachment"]["size"] == len(PNG)

    # La entrenadora lo ve en la lista con su icono y puede abrir la foto con el enlace firmado
    conv = next(c for c in client.get("/chat/conversations", headers=admin).json() if c["client_id"] == uid)
    assert conv["last_message"]["body"] == "📷 Foto · Así tengo la rodilla" and conv["unread"] == 1
    msgs = client.get("/chat/messages", params={"client_id": uid}, headers=admin).json()["messages"]
    url = msgs[-1]["attachment"]["url"]
    f = client.get(url)
    assert f.status_code == 200 and f.content == PNG and f.headers["content-type"] == "image/png"
    assert f.headers["x-content-type-options"] == "nosniff"

    # Nota de voz desde la web (webm) con su duración; un iPhone pide el audio a trozos
    r = _enviar(client, admin, "nota.webm", b"A" * 1000, "audio/webm;codecs=opus", client_id=uid, duration_s=7)
    a = r.json()["attachment"]
    assert a["kind"] == "audio" and a["duration_s"] == 7 and a["mime"] == "audio/webm"
    trozo = client.get(a["url"], headers={"Range": "bytes=0-99"})
    assert trozo.status_code == 206 and len(trozo.content) == 100
    assert trozo.headers["content-range"] == "bytes 0-99/1000"


def test_enlaces_y_permisos(client):
    admin = _admin(client)
    a_id, a = _cliente(client, admin, "adja@test.com")
    b_id, b = _cliente(client, admin, "adjb@test.com")
    url = _enviar(client, a, "a.pdf", b"%PDF-1.4 hola", "application/pdf").json()["attachment"]["url"]

    # B no puede mandar archivos al chat de A
    assert _enviar(client, b, "x.png", PNG, "image/png", client_id=a_id).status_code == 403
    # Un enlace manipulado o caducado no vale
    q = parse_qs(urlparse(url).query)
    path = urlparse(url).path
    assert client.get(f"{path}?exp={q['exp'][0]}&sig={'0' * 32}").status_code == 403
    assert client.get(f"{path}?exp=1&sig={q['sig'][0]}").status_code == 403
    otro = int(path.rsplit("/", 1)[1]) + 1
    assert client.get(f"/chat/files/{otro}?exp={q['exp'][0]}&sig={q['sig'][0]}").status_code == 403
    # Los documentos se descargan, no se abren dentro de la web
    assert client.get(url).headers["content-disposition"].startswith("attachment")


def test_tipos_y_tamanos_no_validos(client):
    admin = _admin(client)
    uid, cli = _cliente(client, admin, "adjv@test.com")
    assert _enviar(client, cli, "pagina.html", b"<script>", "text/html").status_code == 415
    assert _enviar(client, cli, "logo.svg", b"<svg/>", "image/svg+xml").status_code == 415
    assert _enviar(client, cli, "vacio.png", b"", "image/png").status_code == 422
    grande = b"0" * (chat_storage.MAX_SIZE_DB + 1)
    r = _enviar(client, cli, "video.mp4", grande, "video/mp4")
    assert r.status_code == 413 and "5 MB" in r.json()["detail"]
    # Android a veces no dice el tipo: se mira la extensión
    r = _enviar(client, cli, "clip.mp4", b"0" * 100, "application/octet-stream")
    assert r.status_code == 201 and r.json()["attachment"]["kind"] == "video"
    # El nombre no puede colarse en otras carpetas
    r = _enviar(client, cli, "../../etc/passwd.txt", b"hola", "text/plain")
    assert r.json()["attachment"]["name"] == "passwd.txt"


def test_con_supabase_storage(client, monkeypatch):
    """Con las claves de Supabase el archivo va a Storage (se crea la carpeta la primera vez)."""
    import urllib.error
    calls = []
    estado = {"bucket": False}

    def falso(method, path, data=None, headers=None):
        calls.append((method, path))
        if path.startswith("/object/chat/") and method == "POST" and not estado["bucket"]:
            raise urllib.error.HTTPError(path, 400, "x", {}, io.BytesIO(b'{"error":"Bucket not found"}'))
        if path == "/bucket":
            estado["bucket"] = True
            return {"name": "chat"}
        if path.startswith("/object/sign/"):
            return {"signedURL": "/object/sign/chat/x.png?token=abc"}
        return {}

    monkeypatch.setenv("SUPABASE_URL", "https://proyecto.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_prueba")
    monkeypatch.setattr(chat_storage, "_call", falso)

    admin = _admin(client)
    uid, cli = _cliente(client, admin, "adjs@test.com")
    a = _enviar(client, cli, "foto.jpg", PNG, "image/jpeg").json()["attachment"]
    assert [c[0] for c in calls] == ["POST", "POST", "POST"]   # falla, crea la carpeta, reintenta
    assert calls[0][1].startswith(f"/object/chat/{uid}/") and calls[0][1].endswith(".jpg")

    r = client.get(a["url"], follow_redirects=False)
    assert r.status_code == 302
    assert r.headers["location"] == "https://proyecto.supabase.co/storage/v1/object/sign/chat/x.png?token=abc"

    # Un vídeo de 10 MB cabe en Storage (en la base de datos no)
    assert _enviar(client, cli, "v.mp4", b"0" * (10 * chat_storage.MB), "video/mp4").status_code == 201

    # Al borrar al cliente se borran también sus archivos de Storage
    calls.clear()
    assert client.delete(f"/users/{uid}", headers=admin).status_code == 204
    assert calls == [("DELETE", "/object/chat")]
