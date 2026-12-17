"""Orquestación del envío de correo de plan de mejora."""
from __future__ import annotations

import logging
from pathlib import Path

from app.models import IntranetCalidad, IntranetPlanMejora
from app.modules.calidad.plan_correos_storage import resolve_plan_correos
from app.modules.calidad.plan_email_template import build_plan_email_bodies
from app.modules.calidad.planes_pdf_storage import (
    get_pdf_public_meta,
    meta_path_for_key,
    read_meta_file,
    resolved_pdf_path,
    storage_key,
    get_upload_base_dir,
)
from app.modules.calidad.router import MONTH_NAMES

MONTH_LABELS = {
    1: "enero",
    2: "febrero",
    3: "marzo",
    4: "abril",
    5: "mayo",
    6: "junio",
    7: "julio",
    8: "agosto",
    9: "septiembre",
    10: "octubre",
    11: "noviembre",
    12: "diciembre",
}
from app.services.gmail_service import (
    GmailServiceError,
    build_mime_message,
    send_gmail_message,
)

logger = logging.getLogger(__name__)


def _month_numerador_denominador(
    quality: IntranetCalidad, mes: int
) -> tuple[float | None, float | None]:
    name = MONTH_NAMES.get(mes)
    if not name:
        return None, None
    num = getattr(quality, f"numerador_{name}", None)
    den = getattr(quality, f"denominador_{name}", None)
    return num, den


def _load_pdf_attachment(
    modulo: str,
    calidad_id: int,
    year: int,
    mes: int,
) -> tuple[bytes | None, str | None]:
    pdf_path = resolved_pdf_path(modulo, calidad_id, year, mes)
    if not pdf_path:
        return None, None
    try:
        key = storage_key(modulo, calidad_id, year, mes)
        meta = read_meta_file(meta_path_for_key(get_upload_base_dir(), key))
        filename = (meta or {}).get("original_filename") or pdf_path.name
        data = Path(pdf_path).read_bytes()
        return data, str(filename)
    except OSError as exc:
        logger.warning("No se pudo leer PDF adjunto: %s", exc.__class__.__name__)
        return None, None


def send_plan_mejora_email(
    *,
    plan: IntranetPlanMejora,
    quality: IntranetCalidad,
    destinatarios: list[str],
    enviado_por: str,
    indicador_nombre: str | None = None,
) -> tuple[bool, str | None, str | None]:
    """
    Returns (ok, error_message, adjunto_filename).
    """
    modulo = plan.modulo or quality.modulo or ""
    mes_nombre = MONTH_LABELS.get(plan.mes, str(plan.mes))
    indicador = indicador_nombre or quality.indicador or "Indicador"
    numerador, denominador = _month_numerador_denominador(quality, plan.mes)
    resultado = plan.valor_obtenido
    if resultado is None:
        name = MONTH_NAMES.get(plan.mes)
        if name:
            resultado = getattr(quality, f"indicador_{name}", None)

    pdf_bytes, pdf_name = _load_pdf_attachment(
        modulo, plan.calidad_id, plan.year, plan.mes
    )
    pdf_public = get_pdf_public_meta(modulo, plan.calidad_id, plan.year, plan.mes)
    adjunto_label = pdf_name or (pdf_public or {}).get("original_filename")

    subject, text_body, html_body = build_plan_email_bodies(
        modulo=modulo,
        indicador=indicador,
        mes_nombre=mes_nombre,
        anio=plan.year,
        formula=quality.formula,
        meta_institucional=plan.meta_institucional or quality.meta_institucional,
        numerador=numerador,
        denominador=denominador,
        resultado=resultado,
        observaciones=str(plan.observaciones or ""),
        responsable_nombre=plan.responsable_nombre,
        fecha_cumplimiento=plan.fecha_cumplimiento,
        destinatarios=destinatarios,
        enviado_por=enviado_por,
        pdf_adjunto=adjunto_label if pdf_bytes else None,
    )

    message = build_mime_message(
        to_addresses=destinatarios,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        pdf_bytes=pdf_bytes,
        pdf_filename=pdf_name,
    )
    try:
        send_gmail_message(message)
        return True, None, adjunto_label if pdf_bytes else None
    except GmailServiceError as exc:
        return False, str(exc), adjunto_label if pdf_bytes else None


def destinatarios_for_plan(plan: IntranetPlanMejora) -> list[str]:
    return resolve_plan_correos(
        plan.modulo or "",
        plan.calidad_id,
        plan.year,
        plan.mes,
        plan.responsable_correo,
    )