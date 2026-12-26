import { API_URL, apiFetch, readApiErrorMessage } from "../config/api";

export const MAX_OBSERVACION_CHARS = 8000;

export function observacionClave(calidadId, mes) {
  return `${calidadId}:${mes}`;
}

export async function fetchObservacionesMap(calidadIds) {
  const ids = [...new Set((calidadIds || []).filter((id) => Number(id) > 0))];
  if (ids.length === 0) {
    return {};
  }
  const qs = `calidad_ids=${encodeURIComponent(ids.join(","))}`;
  const response = await apiFetch(
    `${API_URL}/indicadores/observaciones?${qs}`
  );
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(
        response,
        "No se pudieron cargar las observaciones"
      )
    );
  }
  const data = await response.json();
  return data.por_clave || {};
}

export async function putObservacionMensual({ calidad_id, mes, texto }) {
  const response = await apiFetch(`${API_URL}/indicadores/observaciones`, {
    method: "PUT",
    body: JSON.stringify({ calidad_id, mes, texto }),
  });
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo guardar el análisis")
    );
  }
  return response.json();
}

export function extractoObservacion(texto, maxLen = 72) {
  const oneLine = String(texto || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!oneLine) {
    return "";
  }
  if (oneLine.length <= maxLen) {
    return oneLine;
  }
  return `${oneLine.slice(0, maxLen - 1)}…`;
}