"""Arregla el chat en bases que ya tenían una tabla "messages" de un chat antiguo.

En mayo de 2026 hubo un primer intento de chat (con Stream) que creó en Supabase una tabla
"messages" con otras columnas (conversation_id, text, read…). La migración 0004 vio que ya existía
una tabla con ese nombre y no creó la nueva, así que el chat fallaba en el servidor.

Aquí, si "messages" es la antigua (no tiene client_id):
* si está vacía, se borra;
* si tiene filas, se guarda con otro nombre (messages_antiguos) para no perder nada.
Después se crea la tabla buena. En una base nueva o ya correcta no hace nada.

Revision ID: 0005
Revises: 0004
"""
import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def _create_messages() -> None:
    op.create_table(
        "messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("read_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_messages_id", "messages", ["id"])
    op.create_index("ix_messages_client_id", "messages", ["client_id"])


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "messages" not in insp.get_table_names():
        _create_messages()
        return
    if "client_id" in {c["name"] for c in insp.get_columns("messages")}:
        return  # ya es la tabla buena

    old_indexes = [i["name"] for i in insp.get_indexes("messages") if i.get("name")]
    rows = bind.execute(sa.text("SELECT COUNT(*) FROM messages")).scalar()

    if not rows:
        op.drop_table("messages")  # borra también sus índices
    else:
        # Los nombres de índices son únicos en toda la base: se apartan para poder reutilizarlos
        if bind.dialect.name == "postgresql":
            for name in old_indexes:
                op.execute(sa.text(f'ALTER INDEX "{name}" RENAME TO "{name}_antiguo"'))
            op.execute(sa.text('ALTER TABLE messages RENAME CONSTRAINT messages_pkey TO messages_antiguos_pkey'))
        else:
            for name in old_indexes:
                op.drop_index(name, table_name="messages")
        op.rename_table("messages", "messages_antiguos")

    _create_messages()


def downgrade() -> None:
    pass  # no se recupera la tabla antigua
