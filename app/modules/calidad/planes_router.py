from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models import IntranetCalidad, IntranetPlanMejora
from app.modules.calidad.meta_evaluation import evaluar_cumplimiento_meta
from app.modules.calidad.plan_correos_storage import delete_correos_overflow
from app.modules.calidad.planes_pdf_storage import (
    delete_pdf_files,
    index_public_pdf_meta,
    lookup_public_meta,
)
from app.modules.calidad.planes_schemas import (
    ESTADOS_PLAN_PERMITIDOS,
    IncumplimientoOut,
    PlanEliminarOut,
    PlanEstadoMasivoResponse,
    PlanEstadoMasivoUpdate,
    PlanEnviarCorreoRequest,
    PlanMejoraCreate,
    PlanMejoraListadoOut,
    PlanMejoraOperacionOut,
    PlanMejoraOut,
    PlanMejoraUpdate,
    PlanPdfPublicMeta,
)
from app.modules.calidad.router import MONTH_NAMES, _normalize_modulo, _normalize_requiere_plan
from app.modules.auditoria.dependencies import get_audit_actor
from app.modules.auditoria.service import codigo_modulo_auditoria, registrar_auditoria
from app.modules.auth.admin_dependencies import get_current_token_payload
from app.modules.auth.module_access import (
    filtro_modulos_planes,
    resolver_filtro_modulo,
)
from app.modules.auth.permissions import assert_escritura_modulo_codigo
from app.modules.calidad.laliga_email import is_empty_correo_storage
from app.modules.calidad.plan_email_helpers import (
    collect_correos_from_payload,
    correos_for_plan_row,
    empty_correo_resultado,
    oracle_value_for_correos,
    try_send_plan_email,
)
from app.shared.database.session import get_db

router = APIRouter(tags=["Planes de mejora"])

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


def _month_has_data(quality: IntranetCalidad, month: int) -> bool:
    name = MONTH_NAMES.get(month)
    if not name:
        return False
    numerador = getattr(quality, f"numerador_{name}", None)
    denominador = getattr(quality, f"denominador_{name}", None)
    indicador = getattr(quality, f"indicador_{name}", None)
    if indicador is None:
        return False
    return (float(numerador or 0) != 0) or (float(denominador or 0) != 0)


def _month_indicator_value(quality: IntranetCalidad, month: int) -> float | None:
    name = MONTH_NAMES.get(month)
    if not name:
        return None
    value = getattr(quality, f"indicador_{name}", None)
    if value is None:
        return None
    return float(value)


def _aparece_como_incidencia(
    db: Session,
    quality: IntranetCalidad,
    record_year: int,
    month: int,
) -> bool:
    """True si el mes figuraría en Incidencias por gestionar (sin plan)."""
    if _plan_exists(db, quality.id, record_year, month):
        return False
    if not _month_has_data(quality, month):
        return False
    valor = _month_indicator_value(quality, month)
    if valor is None:
        return False
    if evaluar_cumplimiento_meta(valor, quality.meta_institucional):
        return False
    month_name = MONTH_NAMES.get(month)
    if not month_name:
        return False
    requiere_plan = _normalize_requiere_plan(
        getattr(quality, f"requiere_plan_{month_name}", None)
    )
    return requiere_plan == "SI"


def _plan_exists(db: Session, calidad_id: int, year: int, mes: int) -> bool:
    existing = db.scalar(
        select(IntranetPlanMejora.id).where(
            IntranetPlanMejora.calidad_id == calidad_id,
            IntranetPlanMejora.year == year,
            IntranetPlanMejora.mes == mes,
        )
    )
    return existing is not None


def _format_incumplimiento_message(
    modulo: str,
    indicador: str,
    mes_nombre: str,
    year: int,
    meta: str | None,
    valor: float,
) -> str:
    meta_text = meta or "—"
    return (
        f"La meta en el indicador de la {modulo} en el indicador {indicador} "
        f"no se cumplió en el mes de {mes_nombre} ({year}). "
        f"Meta: {meta_text}, Obtenido: {valor}"
    )


@router.get("/notificaciones/incumplimientos", response_model=list[IncumplimientoOut])
def listar_incumplimientos(
    modulo: str = Query(..., description="RESOLUCION_256 o EPIDEMIOLOGIA"),
    year: int | None = Query(None),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
):
    filter_modulo = resolver_filtro_modulo(
        token_payload, modulo, normalize=_normalize_modulo
    )
    if not filter_modulo:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Parámetro modulo requerido",
        )
    stmt = select(IntranetCalidad).where(IntranetCalidad.modulo == filter_modulo)
    if year is not None:
        stmt = stmt.where(IntranetCalidad.year == year)

    records = db.scalars(stmt).all()
    alerts: list[IncumplimientoOut] = []
    pdf_index = index_public_pdf_meta()

    for quality in records:
        record_year = quality.year or year or 0
        meta = quality.meta_institucional
        indicador_name = quality.indicador or "Indicador sin nombre"
        modulo_value = quality.modulo or filter_modulo

        for month in range(1, 13):
            if not _month_has_data(quality, month):
                continue

            valor = _month_indicator_value(quality, month)
            if valor is None:
                continue

            if evaluar_cumplimiento_meta(valor, meta):
                continue

            month_name = MONTH_NAMES.get(month)
            if not month_name:
                continue

            requiere_plan = _normalize_requiere_plan(
                getattr(quality, f"requiere_plan_{month_name}", None)
            )
            if requiere_plan != "SI":
                continue

            if _plan_exists(db, quality.id, record_year, month):
                continue

            mes_nombre = MONTH_LABELS[month]
            pdf_raw = lookup_public_meta(
                pdf_index,
                modulo_value,
                quality.id,
                record_year,
                month,
            )
            pdf_meta = (
                PlanPdfPublicMeta(**pdf_raw) if pdf_raw else None
            )
            alerts.append(
                IncumplimientoOut(
                    calidad_id=quality.id,
                    modulo=modulo_value,
                    year=record_year,
                    mes=month,
                    mes_nombre=mes_nombre,
                    indicador=indicador_name,
                    meta_institucional=meta,
                    valor_obtenido=valor,
                    formula=quality.formula,
                    mensaje=_format_incumplimiento_message(
                        modulo_value,
                        indicador_name,
                        mes_nombre,
                        record_year,
                        meta,
                        valor,
                    ),
                    pdf=pdf_meta,
                )
            )

    return alerts


@router.post(
    "/planes-mejora",
    response_model=PlanMejoraOperacionOut,
    status_code=status.HTTP_201_CREATED,
)
def crear_plan_mejora(
    payload: PlanMejoraCreate,
    db: Session = Depends(get_db),
    actor: str = Depends(get_audit_actor),
    token_payload: dict = Depends(get_current_token_payload),
):
    quality = db.get(IntranetCalidad, payload.calidad_id)
    if quality is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Indicador (calidad_id) no encontrado",
        )

    modulo_norm = _normalize_modulo(payload.modulo) or _normalize_modulo(
        quality.modulo
    )
    if not modulo_norm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Módulo requerido",
        )
    assert_escritura_modulo_codigo(token_payload, modulo_norm)

    correos = collect_correos_from_payload(
        payload.correos, payload.responsable_correo
    )

    if _plan_exists(db, payload.calidad_id, payload.year, payload.mes):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe un plan de mejora para este indicador, año y mes",
        )

    columna_correos = oracle_value_for_correos(
        modulo_norm,
        payload.calidad_id,
        payload.year,
        payload.mes,
        correos,
    )

    plan = IntranetPlanMejora(
        calidad_id=payload.calidad_id,
        modulo=modulo_norm,
        year=payload.year,
        mes=payload.mes,
        valor_obtenido=payload.valor_obtenido,
        meta_institucional=payload.meta_institucional or quality.meta_institucional,
        observaciones=payload.observaciones,
        responsable_nombre=payload.responsable_nombre,
        responsable_correo=columna_correos,
        fecha_cumplimiento=payload.fecha_cumplimiento,
        estado="PENDIENTE",
    )
    db.add(plan)
    registrar_auditoria(
        db,
        actor=actor,
        accion="POST",
        modulo=codigo_modulo_auditoria(
            plan.modulo or quality.modulo,
            fallback="PLANES_MEJORA",
        ),
        detalle=(
            f"Creó plan de mejora para indicador id={payload.calidad_id}, "
            f"año {payload.year}, mes {payload.mes} "
            f"({MONTH_LABELS.get(payload.mes, payload.mes)})"
            + (
                ""
                if correos
                else ". Sin destinatarios; sin envío de correo"
            )
        ),
    )
    db.commit()
    db.refresh(plan)

    if correos:
        email_result = try_send_plan_email(
            db,
            plan=plan,
            quality=quality,
            destinatarios=correos,
            actor=actor,
            indicador_nombre=quality.indicador,
        )
    else:
        email_result = empty_correo_resultado()

    return PlanMejoraOperacionOut(
        plan_guardado=True,
        plan=PlanMejoraOut.model_validate(plan),
        correos=correos,
        correo_enviado=email_result.correo_enviado,
        destinatarios=email_result.destinatarios,
        adjunto_pdf=email_result.adjunto_pdf,
        correo_error=email_result.correo_error,
    )


@router.put("/planes-mejora/{plan_id}", response_model=PlanMejoraOperacionOut)
def actualizar_plan_mejora(
    plan_id: int,
    payload: PlanMejoraUpdate,
    db: Session = Depends(get_db),
    actor: str = Depends(get_audit_actor),
    token_payload: dict = Depends(get_current_token_payload),
):
    plan = db.get(IntranetPlanMejora, plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Plan de mejora no encontrado",
        )
    modulo_norm = _normalize_modulo(plan.modulo)
    if not modulo_norm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Plan sin módulo válido",
        )
    assert_escritura_modulo_codigo(token_payload, modulo_norm)

    quality = db.get(IntranetCalidad, plan.calidad_id)
    if quality is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Indicador asociado no encontrado",
        )

    correos_anteriores = correos_for_plan_row(plan)
    correos = collect_correos_from_payload(
        payload.correos, payload.responsable_correo
    )
    columna_correos = oracle_value_for_correos(
        modulo_norm,
        plan.calidad_id,
        plan.year,
        plan.mes,
        correos,
    )

    cambios: list[str] = []
    if str(plan.observaciones or "") != payload.observaciones:
        cambios.append("observaciones")
    if plan.responsable_nombre != payload.responsable_nombre:
        cambios.append("responsable_nombre")
    if plan.fecha_cumplimiento != payload.fecha_cumplimiento:
        cambios.append("fecha_cumplimiento")
    if correos != correos_anteriores:
        cambios.append("correos")

    plan.observaciones = payload.observaciones
    plan.responsable_nombre = payload.responsable_nombre
    plan.fecha_cumplimiento = payload.fecha_cumplimiento
    plan.responsable_correo = columna_correos

    if payload.estado is not None:
        nuevo = payload.estado.upper()
        if nuevo not in ESTADOS_PLAN_PERMITIDOS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Estado de plan no válido",
            )
        if (plan.estado or "").upper() != nuevo:
            cambios.append(f"estado→{nuevo}")
        plan.estado = nuevo

    try:
        registrar_auditoria(
            db,
            actor=actor,
            accion="PUT",
            modulo=codigo_modulo_auditoria(modulo_norm, fallback="PLANES_MEJORA"),
            detalle=(
                f"Actualizó plan id={plan.id} indicador={plan.calidad_id} "
                f"{plan.year}-{plan.mes:02d}. Campos: "
                f"{', '.join(cambios) if cambios else 'sin cambios detectados'}. "
                + (
                    "Correo: no (sin destinatarios)"
                    if not correos
                    else f"Correo: {'sí' if payload.enviar_correo else 'no'}"
                )
            ),
        )
        db.commit()
        db.refresh(plan)
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No se pudo actualizar el plan",
        ) from exc

    email_result = None
    if payload.enviar_correo:
        if not correos:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Agregue al menos un correo @laliga.org.co "
                    "para enviar el plan por correo."
                ),
            )
        email_result = try_send_plan_email(
            db,
            plan=plan,
            quality=quality,
            destinatarios=correos,
            actor=actor,
            indicador_nombre=quality.indicador,
        )

    pdf_index = index_public_pdf_meta()
    fila = _plan_to_listado(
        plan, quality.indicador, pdf_index, formula=quality.formula
    )

    return PlanMejoraOperacionOut(
        plan_actualizado=True,
        plan=PlanMejoraOut.model_validate(plan),
        fila=fila,
        correos=correos,
        correo_enviado=email_result.correo_enviado if email_result else False,
        destinatarios=email_result.destinatarios if email_result else correos,
        adjunto_pdf=email_result.adjunto_pdf if email_result else None,
        correo_error=email_result.correo_error if email_result else None,
    )


@router.delete("/planes-mejora/{plan_id}", response_model=PlanEliminarOut)
def eliminar_plan_mejora(
    plan_id: int,
    eliminar_pdf: bool = Query(False),
    db: Session = Depends(get_db),
    actor: str = Depends(get_audit_actor),
    token_payload: dict = Depends(get_current_token_payload),
):
    plan = db.get(IntranetPlanMejora, plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Plan de mejora no encontrado",
        )
    modulo_norm = _normalize_modulo(plan.modulo)
    if not modulo_norm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Plan sin módulo válido",
        )
    assert_escritura_modulo_codigo(token_payload, modulo_norm)

    quality = db.get(IntranetCalidad, plan.calidad_id)
    calidad_id = plan.calidad_id
    year = plan.year
    mes = plan.mes
    audit_line = (
        f"Eliminó plan id={plan_id} indicador={calidad_id} "
        f"{modulo_norm} {year}-{mes:02d}"
    )

    db.execute(delete(IntranetPlanMejora).where(IntranetPlanMejora.id == plan_id))
    try:
        registrar_auditoria(
            db,
            actor=actor,
            accion="DELETE",
            modulo=codigo_modulo_auditoria(modulo_norm, fallback="PLANES_MEJORA"),
            detalle=audit_line + (". PDF: conservado" if not eliminar_pdf else ". PDF: eliminado"),
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No se pudo eliminar el plan",
        ) from exc

    delete_correos_overflow(modulo_norm, calidad_id, year, mes)
    pdf_eliminado = False
    if eliminar_pdf:
        pdf_eliminado = delete_pdf_files(modulo_norm, calidad_id, year, mes)

    vuelve = False
    if quality is not None:
        vuelve = _aparece_como_incidencia(db, quality, year, mes)

    return PlanEliminarOut(
        eliminado=True,
        vuelve_a_incidencias=vuelve,
        pdf_eliminado=pdf_eliminado,
    )


@router.post(
    "/planes-mejora/enviar-correo",
    response_model=PlanMejoraOperacionOut,
)
def reenviar_correo_plan_mejora(
    payload: PlanEnviarCorreoRequest,
    db: Session = Depends(get_db),
    actor: str = Depends(get_audit_actor),
    token_payload: dict = Depends(get_current_token_payload),
):
    plan = db.get(IntranetPlanMejora, payload.plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Plan de mejora no encontrado",
        )
    modulo_norm = _normalize_modulo(plan.modulo)
    if not modulo_norm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Plan sin módulo válido",
        )
    assert_escritura_modulo_codigo(token_payload, modulo_norm)

    quality = db.get(IntranetCalidad, plan.calidad_id)
    if quality is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Indicador asociado no encontrado",
        )

    destinatarios = correos_for_plan_row(plan)
    if not destinatarios:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Este plan no tiene correos @laliga.org.co registrados. "
                "Edítelo para agregar destinatarios antes de reenviar."
            ),
        )

    email_result = try_send_plan_email(
        db,
        plan=plan,
        quality=quality,
        destinatarios=destinatarios,
        actor=actor,
        indicador_nombre=quality.indicador,
    )

    return PlanMejoraOperacionOut(
        plan_guardado=True,
        plan=PlanMejoraOut.model_validate(plan),
        correos=destinatarios,
        correo_enviado=email_result.correo_enviado,
        destinatarios=email_result.destinatarios,
        adjunto_pdf=email_result.adjunto_pdf,
        correo_error=email_result.correo_error,
    )


def _build_planes_query(
    *,
    modulo: str | None = None,
    modulos_in: set[str] | None = None,
    estado: str | None = None,
    year: int | None = None,
):
    stmt = (
        select(
            IntranetPlanMejora,
            IntranetCalidad.indicador,
            IntranetCalidad.formula,
        )
        .join(IntranetCalidad, IntranetCalidad.id == IntranetPlanMejora.calidad_id)
        .order_by(
            IntranetPlanMejora.year.desc(),
            IntranetPlanMejora.mes.desc(),
            IntranetPlanMejora.id.desc(),
        )
    )
    if modulo:
        stmt = stmt.where(IntranetPlanMejora.modulo == _normalize_modulo(modulo))
    elif modulos_in:
        normalizados = sorted(
            {_normalize_modulo(m) for m in modulos_in if _normalize_modulo(m)}
        )
        if normalizados:
            stmt = stmt.where(IntranetPlanMejora.modulo.in_(normalizados))
    if estado:
        stmt = stmt.where(IntranetPlanMejora.estado == estado.strip().upper())
    if year is not None:
        stmt = stmt.where(IntranetPlanMejora.year == year)
    return stmt


def _plan_to_listado(
    plan: IntranetPlanMejora,
    indicador: str | None,
    pdf_index: dict | None = None,
    formula: str | None = None,
) -> PlanMejoraListadoOut:
    modulo_val = plan.modulo or ""
    pdf_raw = None
    if pdf_index is not None:
        pdf_raw = lookup_public_meta(
            pdf_index,
            modulo_val,
            plan.calidad_id,
            plan.year,
            plan.mes,
        )
    pdf_meta = PlanPdfPublicMeta(**pdf_raw) if pdf_raw else None
    correos = correos_for_plan_row(plan)
    resp_correo_column = plan.responsable_correo or ""
    if not correos or is_empty_correo_storage(resp_correo_column):
        resp_correo_column = ""
    return PlanMejoraListadoOut(
        id=plan.id,
        calidad_id=plan.calidad_id,
        modulo=plan.modulo,
        year=plan.year,
        mes=plan.mes,
        mes_nombre=MONTH_LABELS.get(plan.mes, str(plan.mes)),
        indicador=indicador or "Indicador sin nombre",
        valor_obtenido=float(plan.valor_obtenido) if plan.valor_obtenido is not None else None,
        meta_institucional=plan.meta_institucional,
        observaciones=str(plan.observaciones or ""),
        responsable_nombre=plan.responsable_nombre,
        responsable_correo=resp_correo_column,
        correos=correos,
        fecha_cumplimiento=plan.fecha_cumplimiento,
        estado=(plan.estado or "PENDIENTE").upper(),
        created_at=plan.created_at,
        updated_at=plan.updated_at,
        pdf=pdf_meta,
        formula=formula,
    )


@router.get("/planes-mejora/todos", response_model=list[PlanMejoraListadoOut])
def listar_todos_planes_mejora(
    modulo: str | None = Query(None),
    estado: str | None = Query(None),
    year: int | None = Query(None),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
):
    modulos_scope = filtro_modulos_planes(
        token_payload, modulo, normalize=_normalize_modulo
    )
    query_kw: dict = {"estado": estado, "year": year}
    if modulos_scope is None:
        if modulo:
            query_kw["modulo"] = _normalize_modulo(modulo)
    elif len(modulos_scope) == 1:
        query_kw["modulo"] = next(iter(modulos_scope))
    else:
        query_kw["modulos_in"] = modulos_scope
    rows = db.execute(_build_planes_query(**query_kw)).all()
    pdf_index = index_public_pdf_meta()
    return [
        _plan_to_listado(plan, indicador, pdf_index, formula=formula)
        for plan, indicador, formula in rows
    ]


@router.patch("/planes-mejora/estado-masivo", response_model=PlanEstadoMasivoResponse)
def actualizar_estado_masivo_planes(
    payload: PlanEstadoMasivoUpdate,
    db: Session = Depends(get_db),
    actor: str = Depends(get_audit_actor),
):
    nuevo_estado = payload.nuevo_estado.upper()
    if nuevo_estado not in {"CUMPLIDO", "NO_CUMPLIDO"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Estado no permitido",
        )

    unique_ids = list(dict.fromkeys(payload.plan_ids))
    existing_ids = list(
        db.scalars(
            select(IntranetPlanMejora.id).where(IntranetPlanMejora.id.in_(unique_ids))
        ).all()
    )

    if not existing_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No se encontraron planes con los IDs indicados",
        )

    planes = db.scalars(
        select(IntranetPlanMejora).where(IntranetPlanMejora.id.in_(existing_ids))
    ).all()
    modulos_plan = sorted(
        {
            _normalize_modulo(p.modulo)
            for p in planes
            if _normalize_modulo(p.modulo)
        }
    )
    db.execute(
        update(IntranetPlanMejora)
        .where(IntranetPlanMejora.id.in_(existing_ids))
        .values(estado=nuevo_estado)
    )
    audit_modulo = (
        modulos_plan[0]
        if len(modulos_plan) == 1
        else codigo_modulo_auditoria(None, fallback="PLANES_MEJORA")
    )
    registrar_auditoria(
        db,
        actor=actor,
        accion="PATCH",
        modulo=codigo_modulo_auditoria(audit_modulo, fallback="PLANES_MEJORA"),
        detalle=(
            f"Actualizó estado masivo de {len(existing_ids)} plan(es) a {nuevo_estado}. "
            f"IDs: {', '.join(str(i) for i in existing_ids[:20])}"
            f"{'…' if len(existing_ids) > 20 else ''}"
            + (f" Módulos: {', '.join(modulos_plan)}." if modulos_plan else "")
        ),
    )
    db.commit()

    return PlanEstadoMasivoResponse(
        message="Estados actualizados correctamente",
        actualizados=len(existing_ids),
    )


@router.get("/planes-mejora", response_model=list[PlanMejoraOut])
def listar_planes_mejora(
    modulo: str | None = Query(None),
    year: int | None = Query(None),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
):
    modulos_scope = filtro_modulos_planes(
        token_payload, modulo, normalize=_normalize_modulo
    )
    stmt = select(IntranetPlanMejora).order_by(
        IntranetPlanMejora.year.desc(),
        IntranetPlanMejora.mes.desc(),
        IntranetPlanMejora.id.desc(),
    )
    if modulos_scope is None:
        if modulo:
            stmt = stmt.where(
                IntranetPlanMejora.modulo == _normalize_modulo(modulo)
            )
    elif len(modulos_scope) == 1:
        stmt = stmt.where(IntranetPlanMejora.modulo == next(iter(modulos_scope)))
    else:
        stmt = stmt.where(IntranetPlanMejora.modulo.in_(sorted(modulos_scope)))
    if year is not None:
        stmt = stmt.where(IntranetPlanMejora.year == year)

    return list(db.scalars(stmt).all())
