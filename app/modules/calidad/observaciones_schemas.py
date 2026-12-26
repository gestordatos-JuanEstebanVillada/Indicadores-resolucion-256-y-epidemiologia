from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


MAX_OBSERVACION_CHARS = 8000


class ObservacionMensualOut(BaseModel):
    calidad_id: int
    modulo: str
    year: int
    mes: int
    texto: Optional[str] = None
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None


class ObservacionesMapOut(BaseModel):
    por_clave: dict[str, ObservacionMensualOut] = Field(default_factory=dict)


class ObservacionPutIn(BaseModel):
    calidad_id: int = Field(ge=1)
    mes: int = Field(ge=1, le=12)
    texto: str = ""


class ObservacionPutOut(BaseModel):
    tiene_observacion: bool
    observacion: Optional[ObservacionMensualOut] = None