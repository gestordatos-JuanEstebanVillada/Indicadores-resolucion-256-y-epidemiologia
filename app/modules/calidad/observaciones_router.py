"""Rutas estáticas /indicadores/observaciones (registrar antes que /indicadores/{id})."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.models import IntranetCalidad
from app.modules.auditoria.dependencies import get_audit_actor
from app.modules.auth.admin_dependencies import get_current_token_payload
from app.modules.auth.permissions import (
    assert_escritura_modulo_codigo,
    assert_lectura_modulo_codigo,
    require_lectura_indicadores,
)
from app.modules.calidad.observaciones_schemas import (
    ObservacionPutIn,
    ObservacionPutOut,
    ObservacionesMapOut,
)
from app.modules.calidad.observaciones_service import (
    audit_observacion,
    guardar_observacion,
    listar_observaciones,
)
from app.modules.calidad.router import _normalize_modulo
from app.shared.database.session import get_db

router = APIRouter(tags=["Indicadores — observaciones mensuales"])


def _parse_calidad_ids(raw: str | None) -> list[int]:
    if not raw or not raw.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Parámetro calidad_ids o calidad_id requerido",
        )
    ids: list[int] = []
    for piece in raw.split(","):
        piece = piece.strip()
        if not piece:
            continue
        try:
            val = int(piece)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"calidad_id inválido: {piece}",
            ) from exc
        if val > 0:
            ids.append(val)
    if not ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Debe indicar al menos un calidad_id válido",
        )
    return ids


def _assert_lectura_ids(
    db: Session,
    token_payload: dict,
    calidad_ids: list[int],
) -> None:
    for cid in calidad_ids:
        quality = db.get(IntranetCalidad, cid)
        if quality is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Indicador calidad_id={cid} no encontrado",
            )
        modulo_real = _normalize_modulo(quality.modulo)
        if not modulo_real:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Indicador id={cid} sin módulo válido",
            )
        assert_lectura_modulo_codigo(token_payload, modulo_real)


@router.get(
    "/indicadores/observaciones",
    response_model=ObservacionesMapOut,
)
def obtener_observaciones_indicador(
    calidad_id: int | None = Query(None, ge=1),
    calidad_ids: str | None = Query(
        None,
        description="Lista separada por comas de INTRANET_CALIDAD.ID",
    ),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(require_lectura_indicadores),
):
    if calidad_ids:
        ids = _parse_calidad_ids(calidad_ids)
    elif calidad_id is not None:
        ids = [calidad_id]
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Indique calidad_id o calidad_ids",
        )

    _assert_lectura_ids(db, token_payload, ids)
    return listar_observaciones(db, ids)


@router.put(
    "/indicadores/observaciones",
    response_model=ObservacionPutOut,
)
def guardar_observacion_indicador(
    payload: ObservacionPutIn,
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
    actor: str = Depends(get_audit_actor),
):
    quality = db.get(IntranetCalidad, payload.calidad_id)
    if quality is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Indicador (calidad_id) no encontrado",
        )
    modulo_real = _normalize_modulo(quality.modulo)
    if not modulo_real:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Indicador sin módulo válido",
        )
    assert_escritura_modulo_codigo(token_payload, modulo_real)

    result = guardar_observacion(
        db,
        calidad_id=payload.calidad_id,
        mes=payload.mes,
        texto=payload.texto,
        actor=actor,
    )

    accion = "eliminó" if not result.tiene_observacion else "guardó"
    audit_observacion(
        db,
        actor=actor,
        modulo=modulo_real,
        detalle=(
            f"Observación mensual Vista previa: {accion} análisis "
            f"calidad_id={payload.calidad_id} año={quality.year} "
            f"mes={payload.mes:02d}"
        ),
    )
    return result