import { API_URL, apiFetch, readApiErrorMessage } from "../config/api";
import { getAuthToken } from "./authRoles";

export const MAX_PLAN_PDF_BYTES = 10 * 1024 * 1024;

export function planPdfRowKey(row) {
  const id = row.calidad_id ?? row.indicador_id;
  const anio = row.year ?? row.anio;
  return `${row.modulo}|${id}|${anio}|${row.mes}`;
}

/** Misma clave de consulta que GET/POST/DELETE /planes-mejora/pdf */
export function planPdfQueryParams(row) {
  const modulo = row?.modulo;
  const indicadorId = row?.calidad_id ?? row?.indicador_id;
  const anio = row?.year ?? row?.anio;
  const mesNum = Number(row?.mes);
  if (!modulo || indicadorId == null || anio == null) {
    throw new Error("Faltan datos del plan para el PDF (módulo, indicador o año).");
  }
  if (!Number.isInteger(mesNum) || mesNum < 1 || mesNum > 12) {
    throw new Error("Mes inválido para el PDF del plan.");
  }
  return {
    modulo: String(modulo),
    indicador_id: String(indicadorId),
    anio: String(anio),
    mes: String(mesNum),
  };
}

function pdfQuery(row) {
  return new URLSearchParams(planPdfQueryParams(row)).toString();
}

export async function uploadPlanPdf({ modulo, calidad_id, year, mes, file }) {
  const form = new FormData();
  form.append("file", file);
  form.append("modulo", modulo);
  form.append("indicador_id", String(calidad_id));
  form.append("anio", String(year));
  form.append("mes", String(mes));

  const response = await apiFetch(`${API_URL}/planes-mejora/pdf`, {
    method: "POST",
    body: form,
  });

  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo subir el PDF")
    );
  }
  return response.json();
}

export async function deletePlanPdf(row) {
  const qs = pdfQuery(row);
  const response = await apiFetch(`${API_URL}/planes-mejora/pdf?${qs}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo eliminar el PDF")
    );
  }
}

export async function fetchPlanPdfBlob(row, { download = false } = {}) {
  const params = new URLSearchParams(planPdfQueryParams(row));
  if (download) {
    params.set("download", "true");
  }

  const token = getAuthToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(
    `${API_URL}/planes-mejora/pdf?${params.toString()}`,
    { headers }
  );

  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo obtener el PDF")
    );
  }
  const blob = await response.blob();
  const disp = response.headers.get("Content-Disposition") || "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i.exec(disp);
  const filename = match
    ? decodeURIComponent(match[1])
    : row.pdf?.original_filename || "plan.pdf";
  return { blob, filename };
}

export function formatPdfSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) {
    return `${n} B`;
  }
  if (n < 1024 * 1024) {
    return `${(n / 1024).toFixed(1)} KB`;
  }
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export async function updatePlanMejora(planId, payload) {
  const response = await apiFetch(`${API_URL}/planes-mejora/${planId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo actualizar el plan")
    );
  }
  return response.json();
}

export async function deletePlanMejora(planId, { eliminarPdf = false } = {}) {
  const qs = eliminarPdf ? "?eliminar_pdf=true" : "";
  const response = await apiFetch(
    `${API_URL}/planes-mejora/${planId}${qs}`,
    { method: "DELETE" }
  );
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo eliminar el plan")
    );
  }
  return response.json();
}

export async function resendPlanEmail(planId) {
  const response = await apiFetch(`${API_URL}/planes-mejora/enviar-correo`, {
    method: "POST",
    body: JSON.stringify({ plan_id: planId }),
  });
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "No se pudo reenviar el correo")
    );
  }
  return response.json();
}

export function validateClientPdfFile(file) {
  if (!file) {
    return "Seleccione un archivo PDF";
  }
  const name = (file.name || "").toLowerCase();
  if (!name.endsWith(".pdf")) {
    return "Solo se permiten archivos .pdf";
  }
  const type = (file.type || "").toLowerCase();
  if (type && type !== "application/pdf") {
    return "El archivo debe ser application/pdf";
  }
  if (file.size > MAX_PLAN_PDF_BYTES) {
    return "El PDF no puede superar 10 MB";
  }
  return null;
}