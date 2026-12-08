"""Fotos, vídeos, notas de voz y archivos en el chat: tabla chat_attachments.

Es segura de repetir: solo crea la tabla si no existe.

Revision ID: 0006
Revises: 0005
"""
import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "chat_attachments" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "chat_attachments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("message_id", sa.Integer(), sa.ForeignKey("messages.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("mime", sa.String(), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("duration_s", sa.Integer(), nullable=True),
        sa.Column("storage", sa.String(), nullable=False),
        sa.Column("path", sa.String(), nullable=True),
        sa.Column("data", sa.LargeBinary(), nullable=True),
    )
    op.create_index("ix_chat_attachments_id", "chat_attachments", ["id"])


def downgrade() -> None:
    op.drop_index("ix_chat_attachments_id", table_name="chat_attachments")
    op.drop_table("chat_attachments")
