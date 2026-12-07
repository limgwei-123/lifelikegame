"""Independent normalized login usernames; preserve existing and Google-only users."""
from alembic import op
import sqlalchemy as sa

revision = 'b4d6f8a012c3'
down_revision = 'a3c5e7f901b2'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('username', sa.String(30), nullable=True))
    op.create_unique_constraint('uq_users_username', 'users', ['username'])
    op.create_check_constraint('ck_users_username_format', 'users', "username IS NULL OR username ~ '^[a-z0-9_]{3,30}$'")


def downgrade():
    op.execute('LOCK TABLE users IN ACCESS EXCLUSIVE MODE')
    if op.get_context().as_sql:
        op.execute(sa.text("""DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM users WHERE username IS NOT NULL) THEN
            RAISE EXCEPTION 'Cannot remove usernames while login names exist';
          END IF;
        END $$;"""))
    elif op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM users WHERE username IS NOT NULL)')):
        raise RuntimeError('Cannot remove usernames while login names exist')
    op.drop_constraint('ck_users_username_format', 'users', type_='check')
    op.drop_constraint('uq_users_username', 'users', type_='unique')
    op.drop_column('users', 'username')
