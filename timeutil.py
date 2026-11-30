"""Fechas y horas de la app.

* utcnow(): hora UTC sin zona, que es como se guardan las columnas DateTime.
  Sustituye a datetime.utcnow(), que Python ha marcado como obsoleto.
* today_es(): el día de hoy en España. El servidor de Render va en UTC, así que entre las
  00:00 y la 01:00/02:00 en España date.today() todavía devolvería el día anterior.
"""
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

_TZ = ZoneInfo("Europe/Madrid")


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def today_es() -> date:
    return datetime.now(_TZ).date()


def add_months(d: date, months: int) -> date:
    """Mismo día N meses después (31 de enero + 1 mes = 28/29 de febrero)."""
    import calendar
    m = d.month - 1 + months
    y = d.year + m // 12
    m = m % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def subscription_expired(user) -> bool:
    """True si es un cliente con fecha de fin de suscripción y ya ha pasado. El entrenador nunca caduca."""
    until = getattr(user, "subscription_until", None)
    return user.role != "admin" and until is not None and today_es() > until
