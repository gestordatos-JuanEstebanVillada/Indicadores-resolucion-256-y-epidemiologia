"""Lectura/escritura de INTRANET_CALIDAD_OBS_MENSUAL (sin DDL)."""
from __future__ import annotations

from datetime import datetime, timezone

import oracledb
from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from app.models import IntranetCalidad, IntranetCalidadObsMensual
from app.modules.calidad.observaciones_schemas import (
    MAX_OBSERVACION_CHARS,
    ObservacionMensualOut,
    ObservacionPutOut,
    ObservacionesMapOut,
)
from app.modules.calidad.router import _normalize_modulo


def _clob_to_str(value) -> str | None:
    if value is None:
        return None
    if hasattr(value, "read"):
        try:
            return value.read()
        except Exception:
            return str(value)
    return str(value)


def _oracle_schema_error(exc: BaseException) -> bool:
    raw = str(getattr(exc, "orig", exc)).upper()
    return "ORA-00942" in raw or "ORA-00904" in raw


def _raise_oracle_schema_http(exc: BaseException) -> None:
    if _oracle_schema_error(exc):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "La tabla INTRANET_CALIDAD_OBS_MENSUAL no está disponible en el "
                "mismo esquema que INTRANET_CALIDAD. Verifique el DDL en Oracle."
            ),
        ) from exc
    raise exc


def _load_quality_or_404(db: Session, calidad_id: int) -> IntranetCalidad:
    quality = db.get(IntranetCalidad, calidad_id)
    if quality is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Indicador (calidad_id) no encontrado",
        )
    modulo = _normalize_modulo(quality.modulo)
    if not modulo or quality.year is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Registro de calidad sin módulo o año válido",
        )
    return quality


def clave_observacion(calidad_id: int, mes: int) -> str:
    return f"{calidad_id}:{mes}"


_MERGE_OBSERVACION_SQL = """
MERGE INTO INTRANET_CALIDAD_OBS_MENSUAL t
USING (
    SELECT :calidad_id AS calidad_id, :mes AS mes FROM DUAL
) s
ON (t.CALIDAD_ID = s.calidad_id AND t.MES = s.mes)
WHEN MATCHED THEN
    UPDATE SET
        t.MODULO = :modulo,
        t.YEAR = :year,
        t.OBSERVACION = :observacion,
        t.UPDATED_BY = :updated_by,
        t.UPDATED_AT = SYSTIMESTAMP
WHEN NOT MATCHED THEN
    INSERT (
        CALIDAD_ID, MODULO, YEAR, MES, OBSERVACION, UPDATED_BY, UPDATED_AT
    )
    VALUES (
        :calidad_id, :modulo, :year, :mes, :observacion, :updated_by, SYSTIMESTAMP
    )
"""


def _merge_observacion_clob(
    db: Session,
    *,
    calidad_id: int,
    modulo: str,
    year: int,
    mes: int,
    observacion: str,
    updated_by: str | None,
) -> None:
    raw = db.connection().connection
    cursor = raw.cursor()
    try:
        cursor.setinputsizes(observacion=oracledb.DB_TYPE_CLOB)
        cursor.execute(
            _MERGE_OBSERVACION_SQL,
            {
                "calidad_id": calidad_id,
                "modulo": modulo,
                "year": year,
                "mes": mes,
                "observacion": observacion,
                "updated_by": updated_by,
            },
        )
    finally:
        cursor.close()


def listar_observaciones(
    db: Session,
    calidad_ids: list[int],
) -> ObservacionesMapOut:
    if not calidad_ids:
        return ObservacionesMapOut()
    unique_ids = sorted({int(i) for i in calidad_ids if int(i) > 0})
    if len(unique_ids) > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Demasiados calidad_id en una sola consulta (máx. 100)",
        )

    try:
        rows = db.scalars(
            select(IntranetCalidadObsMensual).where(
                IntranetCalidadObsMensual.calidad_id.in_(unique_ids)
            )
        ).all()
    except SQLAlchemyError as exc:
        _raise_oracle_schema_http(exc)

    por_clave: dict[str, ObservacionMensualOut] = {}
    for row in rows:
        texto = _clob_to_str(row.observacion)
        if not (texto or "").strip():
            continue
        por_clave[clave_observacion(row.calidad_id, row.mes)] = ObservacionMensualOut(
            calidad_id=row.calidad_id,
            modulo=_normalize_modulo(row.modulo) or row.modulo,
            year=int(row.year),
            mes=int(row.mes),
            texto=texto.strip(),
            updated_by=row.updated_by,
            updated_at=row.updated_at,
        )
    return ObservacionesMapOut(por_clave=por_clave)


def guardar_observacion(
    db: Session,
    *,
    calidad_id: int,
    mes: int,
    texto: str,
    actor: str,
) -> ObservacionPutOut:
    quality = _load_quality_or_404(db, calidad_id)
    modulo_real = _normalize_modulo(quality.modulo) or ""
    year_real = int(quality.year)

    cleaned = (texto or "").strip()
    if len(cleaned) > MAX_OBSERVACION_CHARS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"El texto no puede superar {MAX_OBSERVACION_CHARS} caracteres",
        )

    updated_by = (actor[:250] if actor else None)

    try:
        if not cleaned:
            db.execute(
                text(
                    "DELETE FROM INTRANET_CALIDAD_OBS_MENSUAL "
                    "WHERE CALIDAD_ID = :calidad_id AND MES = :mes"
                ),
                {"calidad_id": calidad_id, "mes": mes},
            )
            db.commit()
            return ObservacionPutOut(tiene_observacion=False, observacion=None)

        _merge_observacion_clob(
            db,
            calidad_id=calidad_id,
            modulo=modulo_real,
            year=year_real,
            mes=mes,
            observacion=cleaned,
            updated_by=updated_by,
        )
        db.commit()

        target = db.scalar(
            select(IntranetCalidadObsMensual).where(
                IntranetCalidadObsMensual.calidad_id == calidad_id,
                IntranetCalidadObsMensual.mes == mes,
            )
        )
        if target is None:
            now = datetime.now(timezone.utc)
            return ObservacionPutOut(
                tiene_observacion=True,
                observacion=ObservacionMensualOut(
                    calidad_id=calidad_id,
                    modulo=modulo_real,
                    year=year_real,
                    mes=mes,
                    texto=cleaned,
                    updated_by=updated_by,
                    updated_at=now,
                ),
            )

        return ObservacionPutOut(
            tiene_observacion=True,
            observacion=ObservacionMensualOut(
                calidad_id=target.calidad_id,
                modulo=modulo_real,
                year=year_real,
                mes=mes,
                texto=cleaned,
                updated_by=target.updated_by,
                updated_at=target.updated_at,
            ),
        )
    except SQLAlchemyError as exc:
        db.rollback()
        _raise_oracle_schema_http(exc)
    except oracledb.Error as exc:
        db.rollback()
        _raise_oracle_schema_http(exc)


def audit_observacion(
    db: Session,
    *,
    actor: str,
    modulo: str,
    detalle: str,
) -> None:
    try:
        from app.modules.auditoria.service import (
            codigo_modulo_auditoria,
            registrar_auditoria,
        )

        registrar_auditoria(
            db,
            actor=actor,
            accion="PUT",
            modulo=codigo_modulo_auditoria(modulo, fallback="INDICADORES"),
            detalle=detalle,
        )
        db.commit()
    except Exception:
        db.rollback()