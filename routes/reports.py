"""Resumen semanal para la entrenadora: pedirlo a mano desde la app (el automático sale los lunes)."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import ratelimit
import reminders
import weekly_summary
from database import get_db
from email_service import email_enabled, send_email
from models import User
from permissions import require_admin
from timeutil import today_es

router = APIRouter(prefix="/reports", tags=["Resumen semanal"])


@router.post("/weekly/send-me")
def send_me_weekly_summary(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Envía ahora a la entrenadora el resumen de los últimos 7 días (sin contar hoy)."""
    if not email_enabled():
        raise HTTPException(503, "El envío de correos no está configurado en el servidor")
    ratelimit.hit(f"weekly-summary:user:{admin.id}", 5, 3600)
    today = today_es()
    start, end = today - timedelta(days=7), today - timedelta(days=1)
    subject, text, html = weekly_summary.compose(db, admin, start, end, today, reminders.app_url())
    try:
        send_email(admin.email, subject, text, html=html)
    except Exception:
        raise HTTPException(502, "No se pudo enviar el correo. Inténtalo de nuevo en unos minutos")
    return {"ok": True, "email": admin.email, "start": start.isoformat(), "end": end.isoformat()}
