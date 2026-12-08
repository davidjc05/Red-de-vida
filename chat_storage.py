"""Dónde se guardan las fotos, vídeos, audios y archivos del chat.

* Con SUPABASE_URL y SUPABASE_SERVICE_KEY en Render: en Supabase Storage, en una carpeta
  privada ("bucket") que se crea sola la primera vez (por defecto "chat"; se cambia con
  SUPABASE_BUCKET). Es lo recomendado: el plan gratis trae 1 GB.
* Sin esas variables (pruebas, ordenador de casa): dentro de la base de datos, con un límite más
  pequeño para no llenarla.

La app nunca ve las claves: pide el archivo al servidor con un enlace firmado que caduca.
"""
import hashlib
import hmac
import json
import logging
import os
import time
import urllib.error
import urllib.parse
import urllib.request

log = logging.getLogger("chat_storage")

MB = 1024 * 1024
MAX_SIZE_STORAGE = 25 * MB   # con Supabase Storage (un vídeo corto del móvil)
MAX_SIZE_DB = 5 * MB         # guardado en la base de datos
LINK_SECONDS = 24 * 3600     # lo que vale un enlace a un archivo


def _url() -> str:
    return (os.getenv("SUPABASE_URL") or "").rstrip("/")


def _key() -> str:
    return os.getenv("SUPABASE_SERVICE_KEY") or ""


def bucket() -> str:
    return os.getenv("SUPABASE_BUCKET") or "chat"


def storage_enabled() -> bool:
    return bool(_url() and _key())


def max_size() -> int:
    return MAX_SIZE_STORAGE if storage_enabled() else MAX_SIZE_DB


def _headers(extra: dict | None = None) -> dict:
    key = _key()
    h = {"apikey": key}
    if key.startswith("eyJ"):  # clave antigua (service_role, tipo JWT); las nuevas sb_secret_ van solo en apikey
        h["Authorization"] = f"Bearer {key}"
    h.update(extra or {})
    return h


def _call(method: str, path: str, data: bytes | None = None, headers: dict | None = None) -> dict:
    req = urllib.request.Request(f"{_url()}/storage/v1{path}", data=data, method=method, headers=_headers(headers))
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
    return json.loads(raw) if raw else {}


def _json(obj) -> tuple[bytes, dict]:
    return json.dumps(obj).encode(), {"Content-Type": "application/json"}


def _ensure_bucket() -> None:
    data, h = _json({"id": bucket(), "name": bucket(), "public": False})
    try:
        _call("POST", "/bucket", data, h)
    except urllib.error.HTTPError as e:
        if e.code not in (400, 409):  # 400/409 = ya existe
            raise


def upload(path: str, content: bytes, mime: str) -> None:
    q = urllib.parse.quote(path)
    h = {"Content-Type": mime, "x-upsert": "false", "cache-control": "3600"}
    try:
        _call("POST", f"/object/{bucket()}/{q}", content, h)
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="ignore")
        if "not found" in body.lower() or e.code == 404:
            _ensure_bucket()  # primera vez: se crea la carpeta privada y se reintenta
            _call("POST", f"/object/{bucket()}/{q}", content, h)
        else:
            raise RuntimeError(f"Supabase Storage respondió {e.code}: {body[:200]}") from None


def signed_url(path: str, seconds: int = 3600) -> str:
    data, h = _json({"expiresIn": seconds})
    r = _call("POST", f"/object/sign/{bucket()}/{urllib.parse.quote(path)}", data, h)
    signed = r.get("signedURL") or r.get("signedUrl")
    return f"{_url()}/storage/v1{signed}"


def delete(paths: list[str]) -> None:
    if not paths or not storage_enabled():
        return
    data, h = _json({"prefixes": paths})
    try:
        _call("DELETE", f"/object/{bucket()}", data, h)
    except Exception as e:  # si falla, no se impide borrar la cuenta; quedan huérfanos en Storage
        log.warning("No se pudieron borrar %s archivos del chat en Storage: %s", len(paths), e)


# ── Enlaces firmados (los da el servidor; la app no necesita la sesión para ver una foto) ──
def _secret() -> bytes:
    return (os.getenv("SECRET_KEY") or "").encode()


def sign(att_id: int, now: float | None = None) -> str:
    exp = int((now or time.time()) + LINK_SECONDS)
    sig = hmac.new(_secret(), f"chatfile:{att_id}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return f"exp={exp}&sig={sig}"


def check(att_id: int, exp: int, sig: str) -> bool:
    if exp < time.time():
        return False
    good = hmac.new(_secret(), f"chatfile:{att_id}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return hmac.compare_digest(good, sig or "")
