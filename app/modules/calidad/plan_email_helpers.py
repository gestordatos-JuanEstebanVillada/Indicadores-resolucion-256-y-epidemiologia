"""Helpers de correo para planes de mejora."""
from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import IntranetCalidad, IntranetPlanMejora
from app.modules.auditoria.service import codigo_modulo_auditoria, registrar_auditoria
from app.modules.calidad.laliga_email import validate_laliga_correos_list
from app.modules.calidad.plan_correos_storage import persist_plan_correos
from app.modules.calidad.plan_email_sender import (
    destinatarios_for_plan,
    send_plan_mejora_email,
)
from app.modules.calidad.planes_schemas import PlanCorreoResultado


def collect_correos_from_payload(
    correos: list[str] | None,
    responsable_correo: str | None,
) -> list[str]:
    items: list[str] = []
    if correos:
        items.extend(correos)
    if responsable_correo:
        items.append(responsable_correo)
    valid, invalid = validate_laliga_correos_list(items)
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "message": (
                    "Solo se permiten correos @laliga.org.co. "
                    "Revise los destinatarios indicados."
                ),
                "invalidos": invalid,
            },
        )
    return valid


def empty_correo_resultado() -> PlanCorreoResultado:
    return PlanCorreoResultado(
        correo_enviado=False,
        destinatarios=[],
        adjunto_pdf=None,
        correo_error=None,
    )


def audit_email_attempt(
    db: Session,
    *,
    actor: str,
    modulo: str,
    ok: bool,
    destinatarios: list[str],
    adjunto: str | None,
    plan: IntranetPlanMejora,
) -> None:
    try:
        estado = "enviado" if ok else "fallido"
        lista = ", ".join(destinatarios[:15])
        if len(destinatarios) > 15:
            lista += "…"
        registrar_auditoria(
            db,
            actor=actor,
            accion="EMAIL",
            modulo=codigo_modulo_auditoria(modulo, fallback="PLANES_MEJORA"),
            detalle=(
                f"Correo plan de mejora {estado} · id={plan.id} · "
                f"indicador={plan.calidad_id} · {plan.year}-{plan.mes:02d} · "
                f"destinatarios ({len(destinatarios)}): {lista} · "
                f"PDF: {adjunto or 'sin adjunto'}"
            ),
        )
        db.commit()
    except Exception:
        db.rollback()


def try_send_plan_email(
    db: Session,
    *,
    plan: IntranetPlanMejora,
    quality: IntranetCalidad,
    destinatarios: list[str],
    actor: str,
    indicador_nombre: str | None = None,
) -> PlanCorreoResultado:
    ok, err, adjunto = send_plan_mejora_email(
        plan=plan,
        quality=quality,
        destinatarios=destinatarios,
        enviado_por=actor,
        indicador_nombre=indicador_nombre,
    )
    audit_email_attempt(
        db,
        actor=actor,
        modulo=plan.modulo or quality.modulo or "",
        ok=ok,
        destinatarios=destinatarios,
        adjunto=adjunto,
        plan=plan,
    )
    return PlanCorreoResultado(
        correo_enviado=ok,
        destinatarios=destinatarios,
        adjunto_pdf=adjunto,
        correo_error=err,
    )


def oracle_value_for_correos(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
    correos: list[str],
) -> str:
    return persist_plan_correos(modulo, indicador_id, anio, mes, correos)


def correos_for_plan_row(plan: IntranetPlanMejora) -> list[str]:
    return destinatarios_for_plan(plan)