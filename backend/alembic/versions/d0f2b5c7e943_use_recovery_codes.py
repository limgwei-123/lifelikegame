"""Persist recovery guess limits and invalidate superseded web links."""
from alembic import op
import sqlalchemy as sa

revision = 'd0f2b5c7e943'
down_revision = 'c9e1a4b6d832'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('password_reset_attempts', sa.Integer(), nullable=False, server_default='0'))
    op.create_check_constraint('ck_users_password_reset_attempts', 'users', 'password_reset_attempts BETWEEN 0 AND 5')
    op.execute('UPDATE users SET password_reset_digest=NULL, password_reset_expires_at=NULL')


def downgrade():
    op.execute('UPDATE users SET password_reset_digest=NULL, password_reset_expires_at=NULL')
    op.drop_constraint('ck_users_password_reset_attempts', 'users', type_='check')
    op.drop_column('users', 'password_reset_attempts')
