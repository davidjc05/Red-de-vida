from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import date, datetime
from pydantic import field_validator


# ─── USER ─────────────────────────────────

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)  # bcrypt solo usa 72 bytes
    age: Optional[int] = None
    weight_kg: Optional[float] = None
    phone: Optional[str] = Field(default=None, max_length=30)
    country: Optional[str] = Field(default=None, max_length=60)
    city: Optional[str] = Field(default=None, max_length=60)
    birth_date: Optional[date] = None
    accept_terms: bool = False  # el registro exige aceptar la política de privacidad

    @field_validator("email")
    @classmethod
    def _email_lower(cls, v):
        return v.strip().lower()

    @field_validator("birth_date")
    @classmethod
    def _birth_ok(cls, v):
        if v is not None and not (date(1900, 1, 1) <= v <= date.today()):
            raise ValueError("Fecha de nacimiento no válida")
        return v


class UserUpdate(BaseModel):
    """Datos que el propio usuario puede modificar en su perfil."""
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=30)
    country: Optional[str] = Field(default=None, max_length=60)
    city: Optional[str] = Field(default=None, max_length=60)
    birth_date: Optional[date] = None
    weight_kg: Optional[float] = Field(default=None, gt=0, le=500)
    email_reminders: Optional[bool] = None

    @field_validator("birth_date")
    @classmethod
    def _birth_ok(cls, v):
        if v is not None and not (date(1900, 1, 1) <= v <= date.today()):
            raise ValueError("Fecha de nacimiento no válida")
        return v


class UserOut(BaseModel):
    id: int
    name: str
    email: EmailStr
    age: Optional[int] = None
    weight_kg: Optional[float] = None
    role: str
    phone: Optional[str] = None
    country: Optional[str] = None
    city: Optional[str] = None
    birth_date: Optional[date] = None
    status: str = "active"
    email_verified: bool = True
    consent_at: Optional[datetime] = None
    email_reminders: bool = True
    subscription_until: Optional[date] = None
    avatar: Optional[str] = None

    class Config:
        from_attributes = True


# ─── AUTH ─────────────────────────────────

class Token(BaseModel):
    access_token: str
    token_type: str


# ─── EXERCISES ────────────────────────────

def _web_url(v: Optional[str]) -> Optional[str]:
    """Enlace de imagen o vídeo: vacío = sin enlace; si hay, tiene que ser http(s)."""
    if v is None:
        return None
    v = v.strip()
    if not v:
        return None
    if not v.lower().startswith(("https://", "http://")):
        raise ValueError("El enlace debe empezar por https://")
    return v


class ExerciseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    muscle_group: str = Field(min_length=1, max_length=50)
    description: Optional[str] = Field(default=None, max_length=2000)
    image_url: Optional[str] = Field(default=None, max_length=500)
    video_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("image_url", "video_url")
    @classmethod
    def _urls(cls, v):
        return _web_url(v)


class ExerciseOut(BaseModel):
    id: int
    name: str
    muscle_group: str
    description: Optional[str]
    image_url: Optional[str]
    video_url: Optional[str]

    class Config:
        from_attributes = True


class ExerciseUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    muscle_group: Optional[str] = Field(default=None, min_length=1, max_length=50)
    description: Optional[str] = Field(default=None, max_length=2000)
    image_url: Optional[str] = Field(default=None, max_length=500)
    video_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("image_url", "video_url")
    @classmethod
    def _urls(cls, v):
        return _web_url(v)


# ─── RELACIÓN ─────────────────────────────

class RoutineExerciseOut(BaseModel):
    id: int
    sets: Optional[int]
    reps: Optional[int]
    exercise: ExerciseOut

    class Config:
        from_attributes = True


# ─── ROUTINES ─────────────────────────────

class RoutineCreate(BaseModel):
    name: str
    description: Optional[str] = None
    user_id: int
    date: date


class RoutineOut(BaseModel):
    id: int
    name: str
    description: Optional[str]
    user_id: int
    date: date

    # nombre correcto
    routine_exercises: List[RoutineExerciseOut] = []

    class Config:
        from_attributes = True

class RoutineUpdate(BaseModel):
    name: str
    description: Optional[str] = None


# ─── ASSIGNMENTS ──────────────────────────

class AssignmentCreate(BaseModel):
    routine_id: int
    assigned_to_ids: List[int]
    note: Optional[str] = None
    date:date


class AssignmentOut(BaseModel):
    id: int
    routine_id: int
    assigned_to_id: int
    note: Optional[str]
    date: date

    routine: Optional[RoutineOut] = None

    class Config:
        from_attributes = True