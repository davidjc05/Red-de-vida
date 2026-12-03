import logging
from typing import List, Literal, Optional

from pydantic import BaseModel

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from account import erase_client
from auth.auth import find_user_by_email, hash_password
from database import get_db
from email_service import email_enabled, send_email
from models import User
from permissions import require_admin
from schemas import UserCreate, UserOut
from timeutil import add_months, today_es

router = APIRouter(prefix="/users", tags=["Usuarios"])
log = logging.getLogger("users")


def _send_approved_email(to: str, name: str) -> None:
    """Avisa al cliente por correo de que su cuenta ya está activa (si Brevo está configurado)."""
    if not email_enabled():
        return
    from reminders import app_url
    first = (name or "").split(" ")[0] or "hola"
    body = (
        f"¡Hola, {first}!\n\n"
        "Tu entrenadora ya ha aprobado tu cuenta de Red de Vida. "
        "Ya puedes entrar con tu email y tu contraseña:\n\n"
        f"{app_url()}\n\n"
        "¡Nos vemos en el entreno!"
    )
    try:
        send_email(to, "Tu cuenta de Red de Vida ya está activa", body)
    except Exception as e:  # en los logs no va el email
        log.warning("No se pudo enviar el aviso de cuenta aprobada: %s", e)


# Todas las rutas de este router son solo para administradores.

@router.post("/", response_model=UserOut, status_code=201)
def create_user(
    user: UserCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    if find_user_by_email(db, user.email):
        raise HTTPException(status_code=400, detail="El email ya está registrado")

    db_user = User(
        name=user.name,
        email=user.email,
        age=user.age,
        weight_kg=user.weight_kg,
        phone=user.phone,
        country=user.country,
        city=user.city,
        birth_date=user.birth_date,
        hashed_password=hash_password(user.password),
        role="client",  # mismo valor que /auth/register
        status="active",  # lo crea el entrenador, no necesita aprobación
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user


@router.get("/", response_model=List[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    return db.query(User).all()


@router.get("/{user_id}", response_model=UserOut)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return user


@router.delete("/{user_id}", status_code=204)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="No puedes borrarte a ti mismo")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="No se puede borrar a un entrenador")
    erase_client(db, user)



class StatusUpdate(BaseModel):
    status: Literal["active", "suspended"]
    # Al aprobar o renovar: cuántos meses de suscripción se dan (1 o 2). Sin meses no se toca la fecha.
    months: Optional[Literal[1, 2]] = None


@router.patch("/{user_id}/status", response_model=UserOut)
def set_user_status(
    user_id: int,
    data: StatusUpdate,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Aprueba una alta pendiente, cancela la suscripción (suspended) o la reactiva (active)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="No se puede cambiar el estado de un entrenador")

    was_pending = user.status == "pending"
    user.status = data.status
    if data.status == "active" and data.months:
        # Si aún le quedan días, los meses se suman al final; si no, cuentan desde hoy
        today = today_es()
        base = user.subscription_until if user.subscription_until and user.subscription_until >= today else today
        user.subscription_until = add_months(base, data.months)
    db.commit()
    db.refresh(user)
    # Alta aprobada: se le avisa por correo para que no tenga que ir probando a entrar
    if was_pending and user.status == "active":
        background.add_task(_send_approved_email, user.email, user.name)
    return user
