"""Chat entre cada cliente y la entrenadora.

* El cliente solo tiene una conversación: la suya con la entrenadora.
* La entrenadora (admin) ve la lista de conversaciones con los mensajes sin leer y puede
  escribir a cualquier cliente.
* La app pregunta cada pocos segundos si hay mensajes nuevos (after_id), sin servicios externos.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

import ratelimit
from auth.auth import get_current_user
from database import get_db
from models import Message, User
from permissions import require_admin
from timeutil import utcnow

router = APIRouter(prefix="/chat", tags=["chat"])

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


def _out(m: Message, me: User) -> dict:
    return {
        "id": m.id,
        "body": m.body,
        "created_at": _iso(m.created_at),
        "mine": m.sender_id == me.id,
        "read": m.read_at is not None,
    }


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
                "body": m.body[:140],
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
        "messages": [_out(m, me) for m in msgs],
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
