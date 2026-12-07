from sqlalchemy.exc import IntegrityError, OperationalError

from app.auth.errors import (GoogleAccountConflictError, GoogleEmailMismatchError,
                             GoogleInvalidTokenError, GoogleLinkRequiredError, PasswordNotSetError)
from app.auth.google_provider import GoogleTokenVerifier, google_avatar_url
from app.auth.google_repository import GoogleIdentityRepository
from app.errors.exception import AuthenticationError, ConflictError, PermissionDeniedError
from app.users.repository import UserRepository


class GoogleAuthService:
    def __init__(self, users: UserRepository, identities: GoogleIdentityRepository, verifier: GoogleTokenVerifier):
        self.users, self.identities, self.verifier = users, identities, verifier

    def _linked_user(self, identity):
        user = self.users.get_by_id_for_update(identity.user_id)
        if user is None:
            raise GoogleInvalidTokenError()
        # Unlink may commit while this sign-in waits for the account row lock.
        current = self.identities.by_subject(identity.subject)
        if current is None or current.user_id != user.id:
            raise GoogleInvalidTokenError()
        return user

    def sign_in(self, token: str):
        account = self.verifier.verify(token)
        self.identities.lock_identity(account.subject, account.email)
        existing = self.identities.by_subject(account.subject)
        if existing is not None:
            user = self._linked_user(existing)
            self.identities.update_avatar(user.id, google_avatar_url(account.avatar_url))
            return user
        if self.identities.email_reserved(account.email):
            raise GoogleLinkRequiredError()
        try:
            user = self.identities.create_account(account.subject, account.email)
            self.identities.update_avatar(user.id, google_avatar_url(account.avatar_url))
            return user
        except IntegrityError as error:
            if getattr(error.orig, 'pgcode', None) != '23505':
                raise
            # A legacy or external writer may bypass registration locks.
            # The savepoint keeps our UoW usable after a unique collision.
            existing = self.identities.by_subject(account.subject)
            if existing is not None:
                user = self._linked_user(existing)
                self.identities.update_avatar(user.id, google_avatar_url(account.avatar_url))
                return user
            if self.identities.email_reserved(account.email):
                raise GoogleLinkRequiredError() from None
            raise GoogleAccountConflictError() from None

    def link(self, user_id, auth_version: int, token: str) -> None:
        account = self.verifier.verify(token)
        self.identities.lock_identity(account.subject, account.email)
        user = self.users.get_by_id_for_update(user_id)
        if user is None or user.auth_version != auth_version:
            raise AuthenticationError()
        if user.email.lower() != account.email.lower():
            raise GoogleEmailMismatchError()
        owner = self.identities.by_subject(account.subject)
        binding = self.identities.by_user(user.id)
        if ((owner is not None and owner.user_id != user.id)
                or (binding is not None and binding.subject != account.subject)):
            raise GoogleAccountConflictError()
        if binding is not None:
            self.identities.update_avatar(user.id, google_avatar_url(account.avatar_url))
            return
        try:
            self.identities.link(user.id, account.subject)
            self.identities.update_avatar(user.id, google_avatar_url(account.avatar_url))
        except IntegrityError as error:
            if getattr(error.orig, 'pgcode', None) != '23505':
                raise
            raise GoogleAccountConflictError() from None

    def unlink(self, user_id, auth_version: int) -> None:
        user = self.users.get_by_id_for_update(user_id)
        if user is None or user.auth_version != auth_version:
            raise AuthenticationError()
        identity = self.identities.by_user(user.id)
        if identity is None:
            return
        if user.password_hash is None:
            raise PasswordNotSetError()
        self.identities.remove(identity)

    def methods(self, user):
        identity = self.identities.by_user(user.id)
        return {'password_enabled': user.password_hash is not None,
                'google_linked': identity is not None,
                'google_avatar_url': google_avatar_url(identity.avatar_url) if identity else None}

    def delete_passwordless_account(self, user_id, auth_version: int, token: str) -> None:
        account = self.verifier.verify(token)
        self.identities.lock_identity(account.subject, account.email)
        try:
            user = self.users.get_by_id_for_delete(user_id)
        except OperationalError as error:
            if getattr(error.orig, 'pgcode', None) != '55P03':
                raise
            # Busy accounts must retry explicitly; never wait into a creation/
            # completion lock cycle or perform a partially completed deletion.
            raise ConflictError('Account is busy; try deleting again') from None
        if user is None or user.auth_version != auth_version:
            raise AuthenticationError()
        identity = self.identities.by_user(user.id)
        if (identity is None or identity.subject != account.subject
                or user.email.lower() != account.email.lower()):
            raise PermissionDeniedError('Google identity must match the account being deleted')
        if user.password_hash is not None:
            raise ConflictError('Use Google unlink to preserve your password account')
        self.users.delete_account(user)
