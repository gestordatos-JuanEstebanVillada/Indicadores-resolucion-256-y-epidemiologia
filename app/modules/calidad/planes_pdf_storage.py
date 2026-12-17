"""Almacenamiento local de PDF de planes de mejora (sin DDL en Oracle)."""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import BASE_DIR, settings

_MODULO_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_FILENAME_SAFE_RE = re.compile(r"[^\w.\- ()áéíóúÁÉÍÓÚñÑ]", re.UNICODE)
PDF_MAGIC = b"%PDF-"


def get_upload_base_dir() -> Path:
    raw = (settings.planes_mejora_upload_dir or "uploads/planes_mejora").strip()
    path = Path(raw)
    if not path.is_absolute():
        path = BASE_DIR / path
    return path


def ensure_upload_dir() -> Path:
    base = get_upload_base_dir()
    base.mkdir(parents=True, exist_ok=True)
    return base


def max_pdf_bytes() -> int:
    mb = int(settings.max_pdf_size_mb or 10)
    return max(1, mb) * 1024 * 1024


def normalize_modulo_key(modulo: str) -> str:
    raw = (modulo or "").strip().upper().replace(" ", "_")
    if not raw or not _MODULO_RE.fullmatch(raw):
        raise ValueError("Módulo inválido")
    return raw


def validate_period(anio: int, mes: int) -> None:
    if not (2000 <= int(anio) <= 2100):
        raise ValueError("Año inválido")
    if not (1 <= int(mes) <= 12):
        raise ValueError("Mes inválido")


def validate_indicador_id(indicador_id: int) -> int:
    i = int(indicador_id)
    if i < 0:
        raise ValueError("indicador_id inválido")
    return i


def storage_key(modulo: str, indicador_id: int, anio: int, mes: int) -> str:
    modulo_norm = normalize_modulo_key(modulo)
    ind_id = validate_indicador_id(indicador_id)
    validate_period(anio, mes)
    return f"{modulo_norm}__{ind_id}__{int(anio)}__{int(mes)}"


def pdf_path_for_key(base: Path, key: str) -> Path:
    if not _MODULO_RE.fullmatch(key.split("__")[0]):
        raise ValueError("Clave de almacenamiento inválida")
    return base / f"{key}.pdf"


def meta_path_for_key(base: Path, key: str) -> Path:
    return base / f"{key}.meta.json"


def assert_path_inside_base(base: Path, target: Path) -> Path:
    base_resolved = base.resolve()
    target_resolved = target.resolve()
    if not target_resolved.is_relative_to(base_resolved):
        raise ValueError("Ruta fuera del directorio permitido")
    return target_resolved


def sanitize_original_filename(name: str) -> str:
    base = Path(name or "documento.pdf").name
    cleaned = _FILENAME_SAFE_RE.sub("_", base).strip("._")
    if not cleaned:
        cleaned = "documento.pdf"
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:200]


def public_meta_from_full(meta: dict[str, Any]) -> dict[str, Any]:
    return {
        "original_filename": str(meta.get("original_filename") or "documento.pdf"),
        "size_bytes": int(meta.get("size_bytes") or 0),
        "uploaded_by": str(meta.get("uploaded_by") or ""),
        "uploaded_at": str(meta.get("uploaded_at") or ""),
    }


def read_meta_file(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, json.JSONDecodeError, TypeError):
        return None
    return None


def get_pdf_public_meta(
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
) -> dict[str, Any] | None:
    base = ensure_upload_dir()
    try:
        key = storage_key(modulo, indicador_id, anio, mes)
    except ValueError:
        return None
    pdf_file = pdf_path_for_key(base, key)
    meta_file = meta_path_for_key(base, key)
    if not pdf_file.is_file():
        return None
    meta = read_meta_file(meta_file)
    if not meta:
        return {
            "original_filename": pdf_file.name,
            "size_bytes": pdf_file.stat().st_size,
            "uploaded_by": "",
            "uploaded_at": "",
        }
    return public_meta_from_full(meta)


def index_public_pdf_meta() -> dict[str, dict[str, Any]]:
    """Clave compuesta storage_key → metadatos públicos (una pasada por disco)."""
    base = ensure_upload_dir()
    index: dict[str, dict[str, Any]] = {}
    for meta_file in base.glob("*.meta.json"):
        key = meta_file.name[: -len(".meta.json")]
        if "__" not in key:
            continue
        pdf_file = pdf_path_for_key(base, key)
        if not pdf_file.is_file():
            continue
        meta = read_meta_file(meta_file)
        if meta:
            index[key] = public_meta_from_full(meta)
        else:
            index[key] = {
                "original_filename": pdf_file.name,
                "size_bytes": pdf_file.stat().st_size,
                "uploaded_by": "",
                "uploaded_at": "",
            }
    return index


def lookup_public_meta(
    index: dict[str, dict[str, Any]],
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
) -> dict[str, Any] | None:
    try:
        key = storage_key(modulo, indicador_id, anio, mes)
    except ValueError:
        return None
    return index.get(key)


def write_pdf_atomic(
    *,
    modulo: str,
    indicador_id: int,
    anio: int,
    mes: int,
    content: bytes,
    original_filename: str,
    uploaded_by: str,
) -> dict[str, Any]:
    base = ensure_upload_dir()
    key = storage_key(modulo, indicador_id, anio, mes)
    pdf_target = assert_path_inside_base(base, pdf_path_for_key(base, key))
    meta_target = assert_path_inside_base(base, meta_path_for_key(base, key))

    if pdf_target.is_file():
        raise FileExistsError("PDF ya existe para este plan")

    pdf_tmp = pdf_target.with_suffix(pdf_target.suffix + ".tmp")
    meta_tmp = meta_target.with_suffix(meta_target.suffix + ".tmp")
    assert_path_inside_base(base, pdf_tmp)
    assert_path_inside_base(base, meta_tmp)

    uploaded_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    full_meta = {
        "original_filename": sanitize_original_filename(original_filename),
        "size_bytes": len(content),
        "uploaded_by": (uploaded_by or "").strip()[:250],
        "uploaded_at": uploaded_at,
        "modulo": normalize_modulo_key(modulo),
        "indicador_id": validate_indicador_id(indicador_id),
        "anio": int(anio),
        "mes": int(mes),
    }

    try:
        pdf_tmp.write_bytes(content)
        meta_tmp.write_text(
            json.dumps(full_meta, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(pdf_tmp, pdf_target)
        os.replace(meta_tmp, meta_target)
    except Exception:
        for temp in (pdf_tmp, meta_tmp):
            try:
                if temp.is_file():
                    temp.unlink()
            except OSError:
                pass
        raise

    return public_meta_from_full(full_meta)


def delete_pdf_files(modulo: str, indicador_id: int, anio: int, mes: int) -> bool:
    base = ensure_upload_dir()
    key = storage_key(modulo, indicador_id, anio, mes)
    pdf_target = assert_path_inside_base(base, pdf_path_for_key(base, key))
    meta_target = assert_path_inside_base(base, meta_path_for_key(base, key))
    removed = False
    for path in (pdf_target, meta_target):
        if path.is_file():
            path.unlink()
            removed = True
    return removed


def resolved_pdf_path(modulo: str, indicador_id: int, anio: int, mes: int) -> Path | None:
    base = ensure_upload_dir()
    try:
        key = storage_key(modulo, indicador_id, anio, mes)
    except ValueError:
        return None
    pdf_target = assert_path_inside_base(base, pdf_path_for_key(base, key))
    if not pdf_target.is_file():
        return None
    return pdf_target