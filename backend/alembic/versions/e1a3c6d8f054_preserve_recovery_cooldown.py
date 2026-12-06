"""Keep resend cooldown when password changes clear recovery credentials."""
from alembic import op
import sqlalchemy as sa

revision = 'e1a3c6d8f054'
down_revision = 'd0f2b5c7e943'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('password_reset_sent_at', sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE users SET password_reset_sent_at=password_reset_expires_at - INTERVAL '10 minutes' WHERE password_reset_expires_at IS NOT NULL")


def downgrade():
    op.drop_column('users', 'password_reset_sent_at')
