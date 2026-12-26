"""Respaldo local de listas de correos que no caben en VARCHAR2(250) — cero DDL."""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from app.modules.calidad.laliga_email import (
    EMPTY_CORREO_ORACLE_MARKER,
    RESPONSABLE_CORREO_MAX_LEN,
    dedupe_preserve_order,
    is_empty_correo_storage,
    parse_correos_csv,
)
from app.modules.calidad.planes_pdf_storage import ensure_upload_dir, storage_key


def _correos_path(base: Path, key: str) -> Path:
    return base / f"{key}.correos.json"


def save_correos_overflow(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
    correos: list[str],
) -> None:
    base = ensure_upload_dir()
    key = storage_key(modulo, indicador_id, anio, mes)
    target = _correos_path(base, key)
    tmp = target.with_suffix(target.suffix + ".tmp")
    payload = {"correos": dedupe_preserve_order(correos)}
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, target)


def load_correos_overflow(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
) -> list[str] | None:
    base = ensure_upload_dir()
    try:
        key = storage_key(modulo, indicador_id, anio, mes)
    except ValueError:
        return None
    path = _correos_path(base, key)
    if not path.is_file():
        return None
    try:
        data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        raw = data.get("correos")
        if isinstance(raw, list):
            return dedupe_preserve_order([str(x) for x in raw if str(x).strip()])
    except (OSError, json.JSONDecodeError, TypeError):
        return None
    return None


def delete_correos_overflow(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
) -> bool:
    base = ensure_upload_dir()
    try:
        key = storage_key(modulo, indicador_id, anio, mes)
    except ValueError:
        return False
    path = _correos_path(base, key)
    if path.is_file():
        path.unlink()
        return True
    return False


def persist_plan_correos(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
    correos: list[str],
) -> str:
    ordered = dedupe_preserve_order(correos)
    if not ordered:
        delete_correos_overflow(modulo, indicador_id, anio, mes)
        return EMPTY_CORREO_ORACLE_MARKER
    joined = ", ".join(ordered)
    if len(joined) <= RESPONSABLE_CORREO_MAX_LEN:
        delete_correos_overflow(modulo, indicador_id, anio, mes)
        return joined
    save_correos_overflow(modulo, indicador_id, anio, mes, ordered)
    partial: list[str] = []
    length = 0
    for email in ordered:
        addition = email if not partial else f", {email}"
        if length + len(addition) > RESPONSABLE_CORREO_MAX_LEN:
            break
        partial.append(email)
        length += len(addition)
    return ", ".join(partial) if partial else ordered[0]


def resolve_plan_correos(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
    stored_column: str | None,
) -> list[str]:
    overflow = load_correos_overflow(modulo, indicador_id, anio, mes)
    if overflow is not None:
        return overflow
    if is_empty_correo_storage(stored_column):
        return []
    return parse_correos_csv(stored_column)