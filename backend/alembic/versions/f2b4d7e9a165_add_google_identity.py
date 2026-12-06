"""Add explicit Google identity links and allow passwordless accounts."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = 'f2b4d7e9a165'
down_revision = 'e1a3c6d8f054'
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column('users', 'password_hash', existing_type=sa.String(255), nullable=True)
    op.create_table('google_identities',
                    sa.Column('user_id', postgresql.UUID(as_uuid=True), nullable=False),
                    sa.Column('subject', sa.String(255), nullable=False),
                    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
                    sa.PrimaryKeyConstraint('user_id'),
                    sa.UniqueConstraint('subject', name='uq_google_identities_subject'))


def downgrade():
    op.execute('LOCK TABLE users, google_identities IN ACCESS EXCLUSIVE MODE')
    guard = 'SELECT 1 FROM google_identities UNION ALL SELECT 1 FROM users WHERE password_hash IS NULL LIMIT 1'
    if op.get_context().as_sql:
        op.execute(sa.text("""DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM google_identities)
             OR EXISTS (SELECT 1 FROM users WHERE password_hash IS NULL) THEN
            RAISE EXCEPTION 'Cannot downgrade while Google identities or passwordless accounts exist';
          END IF;
        END $$;"""))
    elif op.get_bind().scalar(sa.text(guard)) is not None:
        raise RuntimeError('Cannot downgrade while Google identities or passwordless accounts exist; no data changed.')
    op.drop_table('google_identities')
    op.alter_column('users', 'password_hash', existing_type=sa.String(255), nullable=False)
