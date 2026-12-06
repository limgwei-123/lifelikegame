"""Single active recovery link per account; never store the raw token."""
from alembic import op
import sqlalchemy as sa

revision = 'c9e1a4b6d832'
down_revision = 'b8d0f3a5c721'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('password_reset_digest', sa.String(64), nullable=True))
    op.add_column('users', sa.Column('password_reset_expires_at', sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint('uq_users_password_reset_digest', 'users', ['password_reset_digest'])


def downgrade():
    op.drop_constraint('uq_users_password_reset_digest', 'users', type_='unique')
    op.drop_column('users', 'password_reset_expires_at')
    op.drop_column('users', 'password_reset_digest')
