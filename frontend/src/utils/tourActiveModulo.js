import { canViewModulo, esAdminGlobal, getUserModulos } from "./authRoles";
import { MODULO_RESOLUCION_256 } from "./moduleConstants";
import { resolveModuloFromPath } from "./tourConfig";

const NON_MODULE_APP_SEGMENTS = new Set([
  "planes-mejora",
  "gestion-accesos",
  "gestion-modulos",
  "auditoria",
  "pacientes",
  "reportes",
  "usuarios",
  "infecciones",
  "indicadores",
]);

function normalizeModuloCodigo(value) {
  if (value == null || value === "") {
    return null;
  }
  return String(value).trim().toUpperCase();
}

function firstAssignedModuloCodigo() {
  const modulos = getUserModulos();
  const first = modulos[0];
  if (!first) {
    return null;
  }
  if (typeof first === "string") {
    return normalizeModuloCodigo(first);
  }
  if (typeof first === "object" && first?.codigo) {
    return normalizeModuloCodigo(first.codigo);
  }
  return null;
}

/**
 * Código de módulo desde URL (/app/:codigo/...) o respaldo seguro (primer módulo asignado).
 */
export function resolveModuleCode(pathname) {
  const path =
    pathname ||
    (typeof window !== "undefined" ? window.location.pathname : "");

  const match = path.match(/^\/app\/([^/]+)/i);
  if (match) {
    let segment = match[1];
    try {
      segment = decodeURIComponent(segment);
    } catch {
      /* keep raw */
    }
    if (!NON_MODULE_APP_SEGMENTS.has(segment.toLowerCase())) {
      const codigo = normalizeModuloCodigo(segment);
      if (codigo && (canViewModulo(codigo) || esAdminGlobal())) {
        return codigo;
      }
    }
  }

  const fromTourPath = resolveModuloFromPath(path);
  if (fromTourPath) {
    const codigo = normalizeModuloCodigo(fromTourPath);
    if (codigo && (canViewModulo(codigo) || esAdminGlobal())) {
      return codigo;
    }
  }

  const assigned = firstAssignedModuloCodigo();
  if (assigned) {
    return assigned;
  }

  if (esAdminGlobal()) {
    return MODULO_RESOLUCION_256;
  }

  return null;
}

/**
 * @deprecated Prefer resolveModuleCode — mismo comportamiento unificado.
 */
export function getActiveModuloCodigo(pathname) {
  return resolveModuleCode(pathname);
}

export function moduloTourBasePath(codigo, suffix) {
  const normalized = normalizeModuloCodigo(codigo);
  if (!normalized || !suffix) {
    return null;
  }
  return `/app/${encodeURIComponent(normalized)}/${suffix}`;
}

export function isSafeTourPath(path) {
  if (!path || typeof path !== "string") {
    return false;
  }
  if (/\/undefined\b/i.test(path) || path.includes("null")) {
    return false;
  }
  return path.startsWith("/app");
}