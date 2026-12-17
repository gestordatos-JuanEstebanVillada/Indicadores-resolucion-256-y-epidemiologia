"""Envío de correo vía Gmail API (OAuth 2.0 refresh token)."""
from __future__ import annotations

import base64
import json
import logging
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any

from app.core.config import settings

logger = logging.getLogger(__name__)

TOKEN_URL = "https://oauth2.googleapis.com/token"
GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
MAX_GMAIL_MESSAGE_BYTES = 25 * 1024 * 1024

_token_lock = threading.Lock()
_token_cache: dict[str, Any] = {"access_token": None, "expires_at": 0.0}


class GmailServiceError(Exception):
    """Error de envío sin exponer secretos."""

    def __init__(self, message: str, *, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def _gmail_configured() -> bool:
    return bool(
        settings.gmail_user
        and settings.gmail_client_id
        and settings.gmail_client_secret
        and settings.gmail_refresh_token
    )


def _http_post_form(url: str, data: dict[str, str], timeout: float = 30.0) -> dict:
    body = urllib.parse.urlencode(data).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            payload = {"error": raw[:200]}
        raise GmailServiceError(
            _translate_google_error(payload, exc.code),
            status_code=exc.code,
        ) from exc
    except urllib.error.URLError as exc:
        raise GmailServiceError(
            "No se pudo conectar con el servicio de correo. Verifique la red e intente de nuevo."
        ) from exc
    except TimeoutError as exc:
        raise GmailServiceError(
            "El servicio de correo tardó demasiado en responder. Intente reenviar más tarde."
        ) from exc


def _http_post_json(
    url: str, payload: dict, token: str, timeout: float = 45.0
) -> dict:
    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            err_payload = json.loads(raw)
        except json.JSONDecodeError:
            err_payload = {"error": raw[:200]}
        raise GmailServiceError(
            _translate_google_error(err_payload, exc.code),
            status_code=exc.code,
        ) from exc
    except urllib.error.URLError as exc:
        raise GmailServiceError(
            "No se pudo enviar el correo por un problema de conexión."
        ) from exc
    except TimeoutError as exc:
        raise GmailServiceError(
            "Tiempo de espera agotado al enviar el correo."
        ) from exc


def _translate_google_error(payload: dict, status: int) -> str:
    err = payload.get("error")
    code = ""
    desc = ""
    if isinstance(err, dict):
        code = str(err.get("error") or err.get("code") or "")
        desc = str(err.get("error_description") or err.get("message") or "")
    elif isinstance(err, str):
        code = err
    text = f"{code} {desc}".lower()
    if "invalid_grant" in text:
        return (
            "El token de Gmail expiró o fue revocado. "
            "Renueve GMAIL_REFRESH_TOKEN en el servidor."
        )
    if status == 403 or "insufficient" in text or "access_not_configured" in text:
        return (
            "Gmail API no está habilitada o el permiso de envío es insuficiente "
            "para la cuenta configurada."
        )
    if status == 413:
        return "El mensaje supera el tamaño máximo permitido por Gmail (25 MB)."
    return (
        "No se pudo enviar el correo con Gmail. "
        "Revise la configuración del servidor o intente más tarde."
    )


def get_access_token(*, force_refresh: bool = False) -> str:
    if not _gmail_configured():
        raise GmailServiceError(
            "El envío de correo no está configurado en el servidor "
            "(variables GMAIL_* faltantes)."
        )

    now = time.time()
    with _token_lock:
        cached = _token_cache.get("access_token")
        expires_at = float(_token_cache.get("expires_at") or 0)
        if not force_refresh and cached and now < expires_at - 30:
            return str(cached)

    data = {
        "client_id": settings.gmail_client_id,
        "client_secret": settings.gmail_client_secret,
        "refresh_token": settings.gmail_refresh_token,
        "grant_type": "refresh_token",
    }
    payload = _http_post_form(TOKEN_URL, data)
    access = payload.get("access_token")
    if not access:
        raise GmailServiceError(
            "Google no devolvió un token de acceso válido para Gmail."
        )
    expires_in = int(payload.get("expires_in") or 3600)
    with _token_lock:
        _token_cache["access_token"] = access
        _token_cache["expires_at"] = time.time() + expires_in
    return str(access)


def _sanitize_header_value(value: str) -> str:
    return (value or "").replace("\r", " ").replace("\n", " ").strip()


def build_mime_message(
    *,
    to_addresses: list[str],
    subject: str,
    text_body: str,
    html_body: str,
    pdf_bytes: bytes | None = None,
    pdf_filename: str | None = None,
) -> MIMEMultipart:
    root = MIMEMultipart("mixed")
    display_from = (
        f"Indicadores de Calidad - Fundación La Liga Ama Salvar Vidas "
        f"<{settings.gmail_user}>"
    )
    root["From"] = display_from
    root["To"] = ", ".join(to_addresses)
    root["Subject"] = _sanitize_header_value(subject)

    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(text_body, "plain", "utf-8"))
    alt.attach(MIMEText(html_body, "html", "utf-8"))
    root.attach(alt)

    if pdf_bytes:
        fname = _sanitize_header_value(pdf_filename or "evidencia.pdf")
        attachment = MIMEApplication(pdf_bytes, _subtype="pdf")
        attachment.add_header("Content-Disposition", "attachment", filename=fname)
        root.attach(attachment)

    return root


def send_gmail_message(
    message: MIMEMultipart,
    *,
    retry_on_auth: bool = True,
) -> None:
    raw_bytes = message.as_bytes()
    if len(raw_bytes) > MAX_GMAIL_MESSAGE_BYTES:
        raise GmailServiceError(
            "El correo con adjunto supera 25 MB. Use un PDF más liviano."
        )

    raw_b64 = base64.urlsafe_b64encode(raw_bytes).decode("ascii")
    token = get_access_token()
    try:
        _http_post_json(GMAIL_SEND_URL, {"raw": raw_b64}, token)
    except GmailServiceError as exc:
        if retry_on_auth and exc.status_code in {401, 403}:
            token = get_access_token(force_refresh=True)
            _http_post_json(GMAIL_SEND_URL, {"raw": raw_b64}, token)
            return
        raise