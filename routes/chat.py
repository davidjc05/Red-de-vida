"""Chat entre cada cliente y la entrenadora.

* El cliente solo tiene una conversación: la suya con la entrenadora.
* La entrenadora (admin) ve la lista de conversaciones con los mensajes sin leer y puede
  escribir a cualquier cliente.
* La app pregunta cada pocos segundos si hay mensajes nuevos (after_id), sin servicios externos.
* Se pueden enviar fotos, vídeos, notas de voz y archivos (ver chat_storage.py: dónde se guardan).
"""
import logging
import os
import re
import uuid
from urllib.parse import quote
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session, defer

import ratelimit
from auth.auth import get_current_user
from database import get_db
import chat_storage
from models import ChatAttachment, Message, User
from permissions import require_admin
from timeutil import utcnow

router = APIRouter(prefix="/chat", tags=["chat"])
log = logging.getLogger("chat")

# Tipos de archivo que se aceptan. Nada de páginas web, SVG ni programas: podrían ejecutar código.
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"}
VIDEO_TYPES = {"video/mp4", "video/quicktime", "video/webm", "video/3gpp", "video/x-m4v"}
AUDIO_TYPES = {"audio/webm", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg",
               "audio/ogg", "audio/wav", "audio/x-wav", "audio/3gpp", "audio/amr"}
FILE_TYPES = {
    "application/pdf", "text/plain", "text/csv",
    "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.text", "application/vnd.oasis.opendocument.spreadsheet",
    "application/zip",
}
EXT_TYPES = {  # por si el móvil no dice el tipo (algunos Android mandan application/octet-stream)
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif",
    "heic": "image/heic", "mp4": "video/mp4", "mov": "video/quicktime", "webm": "video/webm",
    "m4a": "audio/mp4", "aac": "audio/aac", "mp3": "audio/mpeg", "ogg": "audio/ogg", "wav": "audio/wav",
    "pdf": "application/pdf", "txt": "text/plain", "csv": "text/csv",
    "doc": "application/msword", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xls": "application/vnd.ms-excel", "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
PREVIEW = {"image": "📷 Foto", "video": "🎬 Vídeo", "audio": "🎤 Nota de voz", "file": "📎 Archivo"}

MAX_BODY = 2000
PAGE = 200  # mensajes que se cargan al abrir una conversación


class MessageIn(BaseModel):
    body: str = Field(max_length=MAX_BODY)
    client_id: Optional[int] = None  # solo la entrenadora: a qué cliente escribe

    @field_validator("body")
    @classmethod
    def not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("El mensaje está vacío")
        return v


def _iso(dt):
    # Las horas se guardan en UTC sin zona: se marca con Z para que el móvil las pase a su hora
    return dt.isoformat() + "Z" if dt else None


def _att_out(a: Optional[ChatAttachment]) -> Optional[dict]:
    if not a:
        return None
    return {
        "id": a.id, "kind": a.kind, "name": a.name, "mime": a.mime, "size": a.size,
        "duration_s": a.duration_s,
        # enlace relativo al servidor; la app le pone delante la dirección del servidor
        "url": f"/chat/files/{a.id}?{chat_storage.sign(a.id)}",
    }


def _out(m: Message, me: User, att: Optional[ChatAttachment] = None) -> dict:
    return {
        "id": m.id,
        "body": m.body,
        "created_at": _iso(m.created_at),
        "mine": m.sender_id == me.id,
        "read": m.read_at is not None,
        "attachment": _att_out(att),
    }


def _attachments(db: Session, msgs: list) -> dict:
    ids = [m.id for m in msgs]
    if not ids:
        return {}
    # sin la columna data: no hace falta cargar los archivos para listar los mensajes
    rows = db.query(ChatAttachment).filter(ChatAttachment.message_id.in_(ids)).options(
        defer(ChatAttachment.data)).all()
    return {a.message_id: a for a in rows}


def _preview(m: Message, att: Optional[ChatAttachment]) -> str:
    if att and not m.body:
        return PREVIEW.get(att.kind, PREVIEW["file"])
    if att:
        return f"{PREVIEW.get(att.kind, PREVIEW['file'])} · {m.body}"
    return m.body


def _client_or_404(db: Session, client_id: Optional[int]) -> User:
    client = db.get(User, client_id) if client_id else None
    if not client or client.role == "admin":
        raise HTTPException(404, "Cliente no encontrado")
    return client


def _conversation_for(db: Session, me: User, client_id: Optional[int]) -> User:
    """Devuelve el cliente dueño de la conversación, comprobando permisos."""
    if me.role == "admin":
        return _client_or_404(db, client_id)
    if client_id is not None and client_id != me.id:
        raise HTTPException(403, "No tienes permiso")
    return me


def _unread_q(db: Session, me: User):
    """Mensajes que me han escrito y aún no he abierto."""
    q = db.query(Message).filter(Message.read_at.is_(None), Message.sender_id != me.id)
    if me.role != "admin":
        q = q.filter(Message.client_id == me.id)
    return q


@router.get("/unread")
def unread_count(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """Número de mensajes sin leer (para el globo de la pestaña Chat)."""
    return {"unread": _unread_q(db, me).count()}


@router.get("/conversations")
def conversations(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Lista de clientes para la entrenadora: último mensaje y sin leer de cada uno.
    Primero los que tienen mensajes (el más reciente arriba) y después el resto por nombre."""
    clients = db.query(User).filter(User.role != "admin", User.status != "pending").all()

    last_ids = dict(
        db.query(Message.client_id, func.max(Message.id)).group_by(Message.client_id).all()
    )
    last = {m.client_id: m for m in db.query(Message).filter(Message.id.in_(list(last_ids.values()) or [0]))}
    last_att = _attachments(db, list(last.values()))
    unread = dict(
        db.query(Message.client_id, func.count(Message.id))
        .filter(Message.read_at.is_(None), Message.sender_id == Message.client_id)
        .group_by(Message.client_id)
        .all()
    )

    rows = []
    for c in clients:
        m = last.get(c.id)
        rows.append({
            "client_id": c.id,
            "name": c.name,
            "avatar": c.avatar,
            "status": c.status,
            "unread": unread.get(c.id, 0),
            "last_message": None if not m else {
                "body": _preview(m, last_att.get(m.id))[:140],
                "created_at": _iso(m.created_at),
                "mine": m.sender_id != c.id,  # lo escribió la entrenadora
            },
            "_order": m.id if m else 0,
        })
    rows.sort(key=lambda r: (-r["_order"], (r["name"] or "").lower()))
    for r in rows:
        del r["_order"]
    return rows


@router.get("/messages")
def get_messages(
    client_id: Optional[int] = Query(None),
    after_id: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    """Mensajes de una conversación. Con after_id solo llegan los nuevos (para preguntar cada
    pocos segundos sin descargarlo todo). Al pedirlos, los de la otra persona quedan leídos."""
    client = _conversation_for(db, me, client_id)

    q = db.query(Message).filter(Message.client_id == client.id)
    if after_id:
        msgs = q.filter(Message.id > after_id).order_by(Message.id).limit(PAGE).all()
    else:
        msgs = list(reversed(q.order_by(Message.id.desc()).limit(PAGE).all()))

    # Marca como leídos los que me han escrito
    pending = [m for m in msgs if m.sender_id != me.id and m.read_at is None]
    if not after_id:
        pending = q.filter(Message.sender_id != me.id, Message.read_at.is_(None)).all()
    if pending:
        now = utcnow()
        for m in pending:
            m.read_at = now
        db.commit()

    atts = _attachments(db, msgs)

    # Hasta qué mensaje mío ha leído ya la otra persona (para el "Leído")
    read_until = (
        db.query(func.max(Message.id))
        .filter(Message.client_id == client.id, Message.sender_id == me.id, Message.read_at.isnot(None))
        .scalar()
    ) or 0

    if me.role == "admin":
        partner = {"id": client.id, "name": client.name, "avatar": client.avatar, "status": client.status}
    else:
        trainer = db.query(User).filter(User.role == "admin").order_by(User.id).first()
        partner = {"id": trainer.id if trainer else None, "name": trainer.name if trainer else "Tu entrenadora",
                   "avatar": trainer.avatar if trainer else None, "status": "active"}

    return {
        "partner": partner,
        "messages": [_out(m, me, atts.get(m.id)) for m in msgs],
        "read_until": read_until,
    }


@router.post("/messages", status_code=201)
def send_message(data: MessageIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    ratelimit.hit(f"chat:user:{me.id}", 30, 60)  # evita que un error o un abuso inunde el chat
    if me.role == "admin":
        client = _client_or_404(db, data.client_id)
    else:
        client = _conversation_for(db, me, data.client_id)

    m = Message(client_id=client.id, sender_id=me.id, body=data.body)
    db.add(m)
    db.commit()
    db.refresh(m)
    return _out(m, me)


def _kind_and_mime(filename: str, mime: str) -> tuple[str, str]:
    mime = (mime or "").split(";")[0].strip().lower()
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if mime in ("", "application/octet-stream") and ext in EXT_TYPES:
        mime = EXT_TYPES[ext]
    if mime in IMAGE_TYPES:
        return "image", mime
    if mime in VIDEO_TYPES:
        return "video", mime
    if mime in AUDIO_TYPES:
        return "audio", mime
    if mime in FILE_TYPES:
        return "file", mime
    raise HTTPException(415, "Ese tipo de archivo no se puede enviar. Prueba con una foto, un vídeo, un audio o un PDF")


def _clean_name(name: str) -> str:
    name = os.path.basename((name or "").replace("\\", "/")).strip()
    name = re.sub(r"[\x00-\x1f\"<>]", "", name)[:120]
    return name or "archivo"


@router.post("/attachments", status_code=201)
def send_attachment(
    file: UploadFile = File(...),
    body: str = Form(""),
    client_id: Optional[int] = Form(None),
    duration_s: Optional[int] = Form(None),
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    """Envía una foto, un vídeo, una nota de voz o un archivo (con un texto opcional)."""
    ratelimit.hit(f"chat-file:user:{me.id}", 20, 600)
    client = _client_or_404(db, client_id) if me.role == "admin" else _conversation_for(db, me, client_id)
    body = (body or "").strip()
    if len(body) > MAX_BODY:
        raise HTTPException(422, "El texto es demasiado largo")

    name = _clean_name(file.filename or "")
    kind, mime = _kind_and_mime(name, file.content_type or "")
    limit = chat_storage.max_size()
    content = file.file.read(limit + 1)
    if not content:
        raise HTTPException(422, "El archivo está vacío")
    if len(content) > limit:
        raise HTTPException(413, f"El archivo es demasiado grande (máximo {limit // chat_storage.MB} MB)")

    att = ChatAttachment(kind=kind, name=name, mime=mime, size=len(content),
                         duration_s=duration_s if kind == "audio" and duration_s and 0 < duration_s < 36000 else None)
    if chat_storage.storage_enabled():
        ext = name.rsplit(".", 1)[-1].lower()[:8] if "." in name else "bin"
        att.storage, att.path = "supabase", f"{client.id}/{uuid.uuid4().hex}.{ext}"
        try:
            chat_storage.upload(att.path, content, mime)
        except Exception as e:
            log.warning("No se pudo subir un archivo del chat a Storage: %s", e)
            raise HTTPException(502, "No se pudo guardar el archivo. Inténtalo de nuevo en un momento")
    else:
        att.storage, att.data = "db", content

    m = Message(client_id=client.id, sender_id=me.id, body=body)
    db.add(m)
    db.flush()
    att.message_id = m.id
    db.add(att)
    db.commit()
    db.refresh(m)
    return _out(m, me, att)


@router.get("/files/{att_id}")
def get_file(att_id: int, request: Request, exp: int = Query(...), sig: str = Query(...),
             download: bool = Query(False), db: Session = Depends(get_db)):
    """Descarga un archivo del chat. No pide la sesión (las fotos y los vídeos del navegador no
    pueden mandarla), pero el enlace va firmado por el servidor y caduca en un día."""
    if not chat_storage.check(att_id, exp, sig):
        raise HTTPException(403, "Enlace caducado. Vuelve a abrir el chat")
    a = db.get(ChatAttachment, att_id)
    if not a:
        raise HTTPException(404, "Archivo no encontrado")

    if a.storage == "supabase":
        try:
            url = chat_storage.signed_url(a.path, 3600)
        except Exception as e:
            log.warning("No se pudo firmar un archivo del chat en Storage: %s", e)
            raise HTTPException(502, "No se pudo abrir el archivo")
        if download:
            url += "&download=" + quote(a.name)
        return RedirectResponse(url, status_code=302)

    data = a.data or b""
    disp = "attachment" if download or a.kind == "file" else "inline"
    quoted = quote(a.name)
    headers = {
        "Content-Disposition": f"{disp}; filename*=UTF-8''{quoted}",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=86400",
        "Accept-Ranges": "bytes",
    }
    # Los vídeos y audios del iPhone piden el archivo a trozos (cabecera Range)
    rng = request.headers.get("range", "")
    mt = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
    if mt and data:
        start = int(mt.group(1)) if mt.group(1) else max(len(data) - int(mt.group(2) or 0), 0)
        end = int(mt.group(2)) if mt.group(1) and mt.group(2) else len(data) - 1
        end = min(end, len(data) - 1)
        if start > end:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{len(data)}"})
        headers["Content-Range"] = f"bytes {start}-{end}/{len(data)}"
        return Response(data[start:end + 1], status_code=206, media_type=a.mime, headers=headers)
    return Response(data, media_type=a.mime, headers=headers)
