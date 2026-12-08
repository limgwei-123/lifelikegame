"""Mail boundary. Never log addresses, codes, credentials or provider responses."""
import base64

from email.message import EmailMessage
import logging
import smtplib
import ssl

import requests

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


def send_reset_email(email: str, code: str, language: str) -> None:
    settings = get_settings()
    message = EmailMessage()
    message['From'] = settings.gmail_from if settings.recovery_mail_provider == 'gmail_api' else settings.smtp_from
    message['To'] = email
    chinese = language == 'zh-CN'
    message['Subject'] = '重置 Lifelikegame 密码' if chinese else 'Reset your Lifelikegame password'
    message.set_content(
        f'你的 Lifelikegame 找回密码验证码是：\n\n{code}\n\n请回到 App 输入验证码并设置新密码。验证码 10 分钟内有效，只能使用一次。请勿向他人透露验证码。\n\n如果不是你申请的，请忽略这封邮件。'
        if chinese else
        f'Your Lifelikegame password recovery code is:\n\n{code}\n\nReturn to the app to enter it and set a new password. The code expires in 10 minutes and can only be used once. Do not share it.\n\nIf you did not request this, ignore this email.'
    )
    if settings.recovery_mail_provider == 'gmail_api':
        send_gmail_message(message, settings)
        return
    context = ssl.create_default_context()
    if settings.smtp_security == 'ssl':
        connection = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10, context=context)
    else:
        connection = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10)
    with connection as smtp:
        if settings.smtp_security == 'starttls':
            smtp.starttls(context=context)
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value())
        smtp.send_message(message)


def send_gmail_message(message: EmailMessage, settings: Settings) -> None:
    # Low-volume recovery: refresh per send, without storing mutable token state.
    # Do not retry sends automatically: a timeout may follow a successful send.
    response = requests.post(
        'https://oauth2.googleapis.com/token',
        data={
            'client_id': settings.gmail_client_id,
            'client_secret': settings.gmail_client_secret.get_secret_value(),
            'refresh_token': settings.gmail_refresh_token.get_secret_value(),
            'grant_type': 'refresh_token',
        },
        timeout=10, allow_redirects=False,
    )
    response.raise_for_status()
    if response.status_code != 200:
        raise ValueError('Gmail authorization failed')
    token = response.json().get('access_token')
    if not isinstance(token, str) or not token or '\r' in token or '\n' in token:
        raise ValueError('Gmail authorization failed')
    response = requests.post(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        headers={'Authorization': f'Bearer {token}'},
        json={'raw': base64.urlsafe_b64encode(message.as_bytes()).decode('ascii')},
        timeout=10, allow_redirects=False,
    )
    response.raise_for_status()
    # requests does not consider redirects errors. Never follow one with secrets.
    if not 200 <= response.status_code < 300:
        raise ValueError('Gmail delivery failed')


def deliver_reset_email(email: str, code: str, language: str) -> None:
    try:
        send_reset_email(email, code, language)
    except Exception:
        # A uniform HTTP response has already been sent. The user can retry;
        # no account information or credentials are exposed in operational logs.
        logger.warning('Password recovery email delivery failed')
