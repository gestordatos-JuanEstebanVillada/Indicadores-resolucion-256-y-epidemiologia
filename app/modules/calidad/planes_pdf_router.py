from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.models import IntranetCalidad
from app.modules.auditoria.dependencies import get_audit_actor
from app.modules.auditoria.service import codigo_modulo_auditoria, registrar_auditoria
from app.modules.auth.admin_dependencies import get_current_token_payload
from app.modules.auth.permissions import (
    assert_escritura_modulo_codigo,
    assert_lectura_modulo_codigo,
)
from app.modules.calidad.planes_pdf_storage import (
    PDF_MAGIC,
    delete_pdf_files,
    get_pdf_public_meta,
    max_pdf_bytes,
    read_meta_file,
    meta_path_for_key,
    resolved_pdf_path,
    sanitize_original_filename,
    storage_key,
    write_pdf_atomic,
    ensure_upload_dir,
    get_upload_base_dir,
)
from app.modules.calidad.planes_schemas import PlanPdfPublicMeta
from app.modules.calidad.router import _normalize_modulo
from app.shared.database.session import get_db

router = APIRouter(tags=["Planes de mejora — PDF"])


def _assert_indicador_modulo(
    db: Session, indicador_id: int, modulo: str
) -> IntranetCalidad:
    quality = db.get(IntranetCalidad, indicador_id)
    if quality is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Indicador no encontrado",
        )
    modulo_norm = _normalize_modulo(modulo)
    record_mod = _normalize_modulo(quality.modulo)
    if modulo_norm and record_mod and modulo_norm != record_mod:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El indicador no pertenece al módulo indicado",
        )
    return quality


def _parse_query_key(
    modulo: str,
    indicador_id: int = Query(..., ge=0),
    anio: int = Query(..., ge=2000, le=2100),
    mes: int = Query(..., ge=1, le=12),
) -> tuple[str, int, int, int]:
    modulo_norm = _normalize_modulo(modulo)
    if not modulo_norm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Parámetro modulo requerido",
        )
    return modulo_norm, int(indicador_id), int(anio), int(mes)


def _audit_pdf_event(
    db: Session,
    *,
    actor: str,
    accion: str,
    modulo: str,
    detalle: str,
) -> None:
    try:
        registrar_auditoria(
            db,
            actor=actor,
            accion=accion,
            modulo=codigo_modulo_auditoria(modulo, fallback="PLANES_MEJORA"),
            detalle=detalle,
        )
        db.commit()
    except Exception:
        db.rollback()


@router.post(
    "/planes-mejora/pdf",
    response_model=PlanPdfPublicMeta,
    status_code=status.HTTP_201_CREATED,
)
async def subir_pdf_plan_mejora(
    file: UploadFile = File(...),
    modulo: str = Form(...),
    indicador_id: int = Form(...),
    anio: int = Form(...),
    mes: int = Form(...),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
    actor: str = Depends(get_audit_actor),
):
    modulo_norm = _normalize_modulo(modulo)
    if not modulo_norm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Módulo requerido",
        )
    assert_escritura_modulo_codigo(token_payload, modulo_norm)
    _assert_indicador_modulo(db, indicador_id, modulo_norm)

    original_name = sanitize_original_filename(file.filename or "documento.pdf")
    if not original_name.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Solo se permiten archivos PDF",
        )

    content_type = (file.content_type or "").lower()
    if content_type and content_type not in {
        "application/pdf",
        "application/x-pdf",
        "application/acrobat",
        "applications/vnd.pdf",
        "text/pdf",
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo debe ser application/pdf",
        )

    limit = max_pdf_bytes()
    chunks: list[bytes] = []
    total = 0
    while True:
        piece = await file.read(1024 * 256)
        if not piece:
            break
        total += len(piece)
        if total > limit:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"El PDF no puede superar {limit // (1024 * 1024)} MB",
            )
        chunks.append(piece)

    content = b"".join(chunks)
    if len(content) < 5 or not content.startswith(PDF_MAGIC):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo no es un PDF válido (firma %PDF- ausente)",
        )

    ensure_upload_dir()
    try:
        public = write_pdf_atomic(
            modulo=modulo_norm,
            indicador_id=indicador_id,
            anio=anio,
            mes=mes,
            content=content,
            original_filename=original_name,
            uploaded_by=actor,
        )
    except FileExistsError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Este plan ya tiene un PDF adjunto. "
                "Elimínalo primero para subir uno nuevo."
            ),
        ) from None
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    _audit_pdf_event(
        db,
        actor=actor,
        accion="POST",
        modulo=modulo_norm,
        detalle=(
            f"Subió PDF del plan indicador_id={indicador_id}, "
            f"{modulo_norm} {anio}-{mes:02d}: {original_name}"
        ),
    )
    return PlanPdfPublicMeta(**public)


@router.get("/planes-mejora/pdf")
def obtener_pdf_plan_mejora(
    modulo: str = Query(...),
    indicador_id: int = Query(..., ge=0),
    anio: int = Query(..., ge=2000, le=2100),
    mes: int = Query(..., ge=1, le=12),
    download: bool = Query(False),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
):
    modulo_norm, ind_id, year, month = _parse_query_key(
        modulo, indicador_id, anio, mes
    )
    assert_lectura_modulo_codigo(token_payload, modulo_norm)
    _assert_indicador_modulo(db, ind_id, modulo_norm)

    pdf_path = resolved_pdf_path(modulo_norm, ind_id, year, month)
    if pdf_path is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No hay PDF adjunto para este plan",
        )

    key = storage_key(modulo_norm, ind_id, year, month)
    meta_file = meta_path_for_key(get_upload_base_dir(), key)
    meta = read_meta_file(meta_file) or {}
    filename = sanitize_original_filename(
        meta.get("original_filename") or pdf_path.name
    )
    disposition = "attachment" if download else "inline"

    return FileResponse(
        path=pdf_path,
        media_type="application/pdf",
        filename=filename,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/planes-mejora/pdf", status_code=status.HTTP_200_OK)
def eliminar_pdf_plan_mejora(
    modulo: str = Query(...),
    indicador_id: int = Query(..., ge=0),
    anio: int = Query(..., ge=2000, le=2100),
    mes: int = Query(..., ge=1, le=12),
    db: Session = Depends(get_db),
    token_payload: dict = Depends(get_current_token_payload),
    actor: str = Depends(get_audit_actor),
):
    modulo_norm, ind_id, year, month = _parse_query_key(
        modulo, indicador_id, anio, mes
    )
    assert_escritura_modulo_codigo(token_payload, modulo_norm)
    _assert_indicador_modulo(db, ind_id, modulo_norm)

    meta_before = get_pdf_public_meta(modulo_norm, ind_id, year, month)
    if not delete_pdf_files(modulo_norm, ind_id, year, month):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No hay PDF adjunto para este plan",
        )

    nombre = (meta_before or {}).get("original_filename") or "documento.pdf"
    _audit_pdf_event(
        db,
        actor=actor,
        accion="DELETE",
        modulo=modulo_norm,
        detalle=(
            f"Eliminó PDF del plan indicador_id={ind_id}, "
            f"{modulo_norm} {year}-{month:02d}: {nombre}"
        ),
    )
    return {"message": "PDF eliminado correctamente"}