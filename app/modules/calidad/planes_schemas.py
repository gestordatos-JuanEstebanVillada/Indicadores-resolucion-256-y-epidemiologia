from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

ESTADOS_PLAN_PERMITIDOS = ("PENDIENTE", "CUMPLIDO", "NO_CUMPLIDO")


class PlanPdfPublicMeta(BaseModel):
    original_filename: str
    size_bytes: int
    uploaded_by: str
    uploaded_at: str


class IncumplimientoOut(BaseModel):
    calidad_id: int
    modulo: str
    year: int
    mes: int
    mes_nombre: str
    indicador: str
    meta_institucional: Optional[str] = None
    valor_obtenido: float
    mensaje: str
    formula: Optional[str] = None
    pdf: Optional[PlanPdfPublicMeta] = None


class PlanMejoraCreate(BaseModel):
    calidad_id: int
    modulo: str
    year: int = Field(ge=2000, le=2100)
    mes: int = Field(ge=1, le=12)
    valor_obtenido: Optional[float] = None
    meta_institucional: Optional[str] = None
    observaciones: str = Field(min_length=1)
    responsable_nombre: str = Field(min_length=1, max_length=250)
    correos: list[str] = Field(default_factory=list)
    responsable_correo: Optional[str] = None
    fecha_cumplimiento: date


class PlanMejoraListadoOut(BaseModel):
    id: int
    calidad_id: int
    modulo: str
    year: int
    mes: int
    mes_nombre: str
    indicador: str
    valor_obtenido: Optional[float] = None
    meta_institucional: Optional[str] = None
    observaciones: str
    responsable_nombre: str
    responsable_correo: str
    correos: list[str] = Field(default_factory=list)
    fecha_cumplimiento: date
    estado: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    pdf: Optional[PlanPdfPublicMeta] = None
    formula: Optional[str] = None


class PlanEstadoMasivoUpdate(BaseModel):
    plan_ids: list[int] = Field(min_length=1)
    nuevo_estado: Literal["CUMPLIDO", "NO_CUMPLIDO"]


class PlanEstadoMasivoResponse(BaseModel):
    message: str
    actualizados: int


class PlanCorreoResultado(BaseModel):
    correo_enviado: bool
    destinatarios: list[str]
    adjunto_pdf: Optional[str] = None
    correo_error: Optional[str] = None


class PlanMejoraUpdate(BaseModel):
    observaciones: str = Field(min_length=1)
    responsable_nombre: str = Field(min_length=1, max_length=250)
    correos: list[str] = Field(default_factory=list)
    responsable_correo: Optional[str] = None
    fecha_cumplimiento: date
    estado: Optional[Literal["PENDIENTE", "CUMPLIDO", "NO_CUMPLIDO"]] = None
    enviar_correo: bool = False


class PlanEliminarOut(BaseModel):
    eliminado: bool = True
    vuelve_a_incidencias: bool
    pdf_eliminado: bool = False


class PlanMejoraOperacionOut(BaseModel):
    plan_guardado: bool = False
    plan_actualizado: bool = False
    correo_enviado: bool = False
    destinatarios: list[str] = Field(default_factory=list)
    adjunto_pdf: Optional[str] = None
    correo_error: Optional[str] = None
    correos: list[str] = Field(default_factory=list)
    plan: Optional["PlanMejoraOut"] = None
    fila: Optional[PlanMejoraListadoOut] = None


class PlanEnviarCorreoRequest(BaseModel):
    plan_id: int = Field(ge=1)


class PlanMejoraOut(BaseModel):
    id: int
    calidad_id: int
    modulo: str
    year: int
    mes: int
    valor_obtenido: Optional[float] = None
    meta_institucional: Optional[str] = None
    observaciones: str
    responsable_nombre: str
    responsable_correo: str
    fecha_cumplimiento: date
    estado: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True
