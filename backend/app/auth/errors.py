from app.errors.exception import AppError


class GoogleConfigurationError(AppError):
    code = 'GOOGLE_AUTH_NOT_CONFIGURED'
    status_code = 503
    default_message = 'Google sign-in is not configured'


class GoogleUnavailableError(AppError):
    code = 'GOOGLE_AUTH_UNAVAILABLE'
    status_code = 503
    default_message = 'Google sign-in is temporarily unavailable'


class GoogleInvalidTokenError(AppError):
    code = 'GOOGLE_AUTH_INVALID'
    status_code = 401
    default_message = 'Invalid Google identity'


class GoogleLinkRequiredError(AppError):
    code = 'GOOGLE_LINK_REQUIRED'
    status_code = 409
    default_message = 'Sign in to your existing account and explicitly link Google'


class GoogleAccountConflictError(AppError):
    code = 'GOOGLE_ACCOUNT_CONFLICT'
    status_code = 409
    default_message = 'Google account cannot be linked'


class GoogleEmailMismatchError(AppError):
    code = 'GOOGLE_EMAIL_MISMATCH'
    status_code = 403
    default_message = 'Google email must match the existing account email'


class PasswordNotSetError(AppError):
    code = 'PASSWORD_NOT_SET'
    status_code = 409
    default_message = 'Set a password using email verification first'
