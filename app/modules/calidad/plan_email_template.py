"""Plantilla HTML/texto para correo de plan de mejora."""
from __future__ import annotations

import html
import re
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.modules.calidad.indicator_math import (
    format_indicator_display_value,
    strip_formula_display_text,
)

META_PARSE_RE = re.compile(
    r"^\s*(<=|>=|<|>|=)\s*([\d]+(?:[.,]\d+)?)\s*(%)?\s*$",
    re.IGNORECASE,
)

OPERADOR_LABELS = {
    ">=": "≥ Mayor o igual que",
    "<=": "≤ Menor o igual que",
    ">": "> Mayor que",
    "<": "< Menor que",
    "=": "= Igual a",
}

def _colombia_tz():
    """Windows sin tzdata: fallback fijo UTC-5 (Colombia no usa DST)."""
    try:
        return ZoneInfo("America/Bogota")
    except Exception:
        return timezone(timedelta(hours=-5))


COLOMBIA_TZ = _colombia_tz()


def _meta_display(meta_str: str | None) -> str:
    raw = (meta_str or "").strip()
    if not raw:
        return "—"
    match = META_PARSE_RE.match(raw)
    if not match:
        return html.escape(raw)
    op, num, pct_flag = match.groups()
    op_label = OPERADOR_LABELS.get(op, op)
    suffix = "%" if pct_flag or raw.endswith("%") else ""
    return html.escape(f"{op_label} {num.replace(',', '.')}{suffix}")


def _nl2br(text: str) -> str:
    return html.escape(text).replace("\n", "<br/>")


def format_fecha_colombia(value: date | datetime | None) -> str:
    if value is None:
        return "—"
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=COLOMBIA_TZ)
        else:
            value = value.astimezone(COLOMBIA_TZ)
        return value.strftime("%d/%m/%Y")
    return value.strftime("%d/%m/%Y")


def now_colombia_label() -> str:
    return datetime.now(COLOMBIA_TZ).strftime("%d/%m/%Y %H:%M")


def build_plan_email_bodies(
    *,
    modulo: str,
    indicador: str,
    mes_nombre: str,
    anio: int,
    formula: str | None,
    meta_institucional: str | None,
    numerador,
    denominador,
    resultado,
    observaciones: str,
    responsable_nombre: str,
    fecha_cumplimiento: date,
    destinatarios: list[str],
    enviado_por: str,
    pdf_adjunto: str | None,
) -> tuple[str, str, str]:
    subject = _sanitize_subject(
        f"[Plan de Mejora] {modulo} - {indicador} ({mes_nombre} {anio})"
    )
    formula_limpia = html.escape(strip_formula_display_text(formula or "") or "—")
    meta_html = _meta_display(meta_institucional)
    resultado_fmt = format_indicator_display_value(
        resultado, formula, meta_institucional
    )
    num_txt = html.escape(str(numerador if numerador is not None else "—"))
    den_txt = html.escape(str(denominador if denominador is not None else "—"))
    res_txt = html.escape(resultado_fmt)
    evidencia_html = (
        f"Se adjunta evidencia PDF: {html.escape(pdf_adjunto)}"
        if pdf_adjunto
        else "Sin archivo PDF adjunto en el momento del envío"
    )
    evidencia_txt = (
        f"Se adjunta evidencia PDF: {pdf_adjunto}"
        if pdf_adjunto
        else "Sin archivo PDF adjunto en el momento del envío"
    )

    dest_list = ", ".join(html.escape(d) for d in destinatarios)
    enviado = html.escape(enviado_por or "Sistema")
    cuando = html.escape(now_colombia_label())

    html_body = f"""<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Segoe UI,Arial,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
        <tr><td style="background:#be185d;padding:20px 24px;">
          <h1 style="margin:0;font-size:20px;color:#ffffff;">Plan de mejora — Indicador del mes</h1>
          <p style="margin:8px 0 0;font-size:13px;color:#fce7f3;">Fundación La Liga Ama Salvar Vidas — Gestión de indicadores</p>
        </td></tr>
        <tr><td style="padding:24px;">
          <p style="margin:0 0 12px;font-size:14px;"><strong>Módulo:</strong> {html.escape(modulo)}</p>
          <p style="margin:0 0 12px;font-size:14px;"><strong>Indicador:</strong> {html.escape(indicador)}</p>
          <p style="margin:0 0 16px;font-size:14px;"><strong>Periodo:</strong> {html.escape(mes_nombre.capitalize())} {anio}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
            <tr style="background:#fdf2f8;"><td style="padding:10px;border:1px solid #f3e8ff;"><strong>Fórmula</strong></td><td style="padding:10px;border:1px solid #f3e8ff;">{formula_limpia}</td></tr>
            <tr><td style="padding:10px;border:1px solid #f3e8ff;"><strong>Meta institucional</strong></td><td style="padding:10px;border:1px solid #f3e8ff;">{meta_html}</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:10px;border:1px solid #f3e8ff;"><strong>Numerador</strong></td><td style="padding:10px;border:1px solid #f3e8ff;">{num_txt}</td></tr>
            <tr><td style="padding:10px;border:1px solid #f3e8ff;"><strong>Denominador</strong></td><td style="padding:10px;border:1px solid #f3e8ff;">{den_txt}</td></tr>
            <tr style="background:#fdf2f8;"><td style="padding:10px;border:1px solid #f3e8ff;"><strong>Resultado obtenido</strong></td><td style="padding:10px;border:1px solid #f3e8ff;font-weight:600;color:#be185d;">{res_txt}</td></tr>
          </table>
          <p style="margin:18px 0 6px;font-size:14px;"><strong>Observaciones / causa raíz</strong></p>
          <p style="margin:0 0 16px;font-size:13px;line-height:1.5;background:#f9fafb;border-left:4px solid #db2777;padding:12px;">{_nl2br(observaciones)}</p>
          <p style="margin:0 0 8px;font-size:14px;"><strong>Responsable:</strong> {html.escape(responsable_nombre)}</p>
          <p style="margin:0 0 16px;font-size:14px;"><strong>Fecha a cumplir el plan:</strong> {html.escape(format_fecha_colombia(fecha_cumplimiento))}</p>
          <p style="margin:0;font-size:13px;color:#4b5563;"><strong>Evidencia:</strong> {evidencia_html}</p>
        </td></tr>
        <tr><td style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;line-height:1.5;">
          Destinatarios: {dest_list}<br/>
          Registrado/enviado por: {enviado} · {cuando} (hora Colombia)
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""

    text_body = "\n".join(
        [
            "Plan de mejora — Indicador del mes",
            f"Módulo: {modulo}",
            f"Indicador: {indicador}",
            f"Periodo: {mes_nombre} {anio}",
            f"Fórmula: {strip_formula_display_text(formula or '') or '—'}",
            f"Meta institucional: {(meta_institucional or '—').strip()}",
            f"Numerador: {numerador if numerador is not None else '—'}",
            f"Denominador: {denominador if denominador is not None else '—'}",
            f"Resultado obtenido: {resultado_fmt}",
            "",
            "Observaciones / causa raíz:",
            observaciones,
            "",
            f"Responsable: {responsable_nombre}",
            f"Fecha a cumplir: {format_fecha_colombia(fecha_cumplimiento)}",
            evidencia_txt,
            "",
            f"Destinatarios: {', '.join(destinatarios)}",
            f"Enviado por: {enviado_por} — {now_colombia_label()} (Colombia)",
        ]
    )

    return subject, text_body, html_body


def _sanitize_subject(value: str) -> str:
    return (value or "").replace("\r", " ").replace("\n", " ").strip()