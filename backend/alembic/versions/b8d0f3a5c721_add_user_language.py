"""Persist device-following or explicit user language preference."""
from alembic import op
import sqlalchemy as sa

revision = 'b8d0f3a5c721'
down_revision = 'a7c9e2d4b610'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('language', sa.String(10), nullable=False, server_default='system'))
    op.create_check_constraint('ck_users_language_supported', 'users', "language IN ('system', 'zh-CN', 'en')")


def downgrade() -> None:
    # Do not silently discard users' explicit saved choices.
    op.execute(sa.text('LOCK TABLE users IN ACCESS EXCLUSIVE MODE'))
    if op.get_context().as_sql:
        op.execute(sa.text("""DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM users WHERE language <> 'system') THEN
            RAISE EXCEPTION 'Cannot downgrade while explicit language preferences exist';
          END IF;
        END $$;"""))
    elif op.get_bind().scalar(sa.text("SELECT 1 FROM users WHERE language <> 'system' LIMIT 1")) is not None:
        raise RuntimeError('Cannot downgrade while explicit language preferences exist; no data changed.')
    op.drop_constraint('ck_users_language_supported', 'users', type_='check')
    op.drop_column('users', 'language')
