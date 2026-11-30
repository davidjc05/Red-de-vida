"""Suscripción con fecha de fin y foto de perfil.

* users.subscription_until: último día en que el cliente puede entrar. Vacío = sin fin (así los
  clientes que ya existían siguen entrando igual que antes).
* users.avatar: la foto de perfil, ya reducida, guardada como texto.

Es segura de repetir: solo añade la columna si no existe.

Revision ID: 0003
Revises: 0002
"""
import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    cols = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}
    if "subscription_until" not in cols:
        op.add_column("users", sa.Column("subscription_until", sa.Date(), nullable=True))
    if "avatar" not in cols:
        op.add_column("users", sa.Column("avatar", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "avatar")
    op.drop_column("users", "subscription_until")
