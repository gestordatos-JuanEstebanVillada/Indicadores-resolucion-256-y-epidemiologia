from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.modules.auth.router import router as auth_router
from app.modules.calidad.planes_pdf_router import router as planes_pdf_router
from app.modules.calidad.planes_router import router as planes_router
from app.modules.calidad.planes_pdf_storage import ensure_upload_dir
from app.modules.calidad.observaciones_router import router as observaciones_router
from app.modules.calidad.router import router as calidad_router
from app.modules.iaas.router import router as iaas_router
from app.modules.tableau.router import router as tableau_router
from app.modules.usuarios.router import router as usuarios_router
from app.modules.auditoria.router import router as auditoria_router
from app.modules.modulos.router import router as modulos_catalog_router
from app.modules.modulos.indicadores_router import router as modulos_indicadores_router
from app.modules.dashboard.router import router as dashboard_router


app = FastAPI(title=settings.app_name)
register_exception_handlers(app)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(
    auth_router,
    prefix=settings.api_prefix
)

app.include_router(
    observaciones_router,
    prefix=settings.api_prefix,
)

app.include_router(
    calidad_router,
    prefix=settings.api_prefix
)

# PDF estático (/planes-mejora/pdf) antes que /planes-mejora/{plan_id} en planes_router
app.include_router(
    planes_pdf_router,
    prefix=settings.api_prefix,
)

app.include_router(
    planes_router,
    prefix=settings.api_prefix,
)

app.include_router(
    iaas_router,
    prefix=settings.api_prefix
)

app.include_router(
    tableau_router,
    prefix=settings.api_prefix,
)

app.include_router(
    usuarios_router,
    prefix=settings.api_prefix,
)

app.include_router(
    auditoria_router,
    prefix=settings.api_prefix,
)

app.include_router(
    modulos_catalog_router,
    prefix=settings.api_prefix,
)

app.include_router(
    modulos_indicadores_router,
    prefix=settings.api_prefix,
)

app.include_router(
    dashboard_router,
    prefix=settings.api_prefix,
)


@app.on_event("startup")
def _ensure_local_upload_dirs() -> None:
    ensure_upload_dir()


@app.get("/health")
async def health():
    return {"status": "ok"}
