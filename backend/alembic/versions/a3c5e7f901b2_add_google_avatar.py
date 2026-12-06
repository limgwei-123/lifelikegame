"""Store optional derived Google profile image, without changing app avatars."""
from alembic import op
import sqlalchemy as sa

revision = 'a3c5e7f901b2'
down_revision = 'f2b4d7e9a165'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('google_identities', sa.Column('avatar_url', sa.String(2048), nullable=True))


def downgrade():
    # Cosmetic metadata can be fetched on the next Google login; keep identities.
    op.drop_column('google_identities', 'avatar_url')
