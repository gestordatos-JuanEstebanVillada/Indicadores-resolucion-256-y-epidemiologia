import { isElementVisible, resolveSelector } from "./tourDom";

function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
import { canMutateModulo } from "./authRoles";
import { getActiveModuloCodigo, moduloTourBasePath } from "./tourActiveModulo";

export const EMPTY_MODULE_TOAST =
  "Aún no hay indicadores en este módulo; usa el Formulario para crear el primero.";

export function formPathForModulo(pathname) {
  const codigo = getActiveModuloCodigo(pathname);
  return codigo ? moduloTourBasePath(codigo, "formulario") : null;
}

export function indicadoresPathForModulo(pathname) {
  const codigo = getActiveModuloCodigo(pathname);
  return codigo ? moduloTourBasePath(codigo, "indicadores") : null;
}

export function graficosPathForModulo(pathname) {
  const codigo = getActiveModuloCodigo(pathname);
  return codigo ? moduloTourBasePath(codigo, "graficos") : null;
}

/** ¿Hay filas de indicadores en la lista (sin esperas largas)? */
export function moduleHasIndicatorDataSync() {
  if (isElementVisible(resolveSelector('[data-tour="indicadores-empty"]'))) {
    return false;
  }
  if (isElementVisible(resolveSelector('[data-tour="indicador-btn-vista-previa"]'))) {
    return true;
  }
  const table = resolveSelector('[data-tour="indicadores-table"]');
  if (table && isElementVisible(table)) {
    return Boolean(table.querySelector("tbody tr"));
  }
  return false;
}

/**
 * Espera a que termine la carga de la lista (botón vista previa o estado vacío).
 * @returns {"ready"|"empty"|"timeout"}
 */
export async function waitForIndicadoresListReady(timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (isElementVisible(resolveSelector('[data-tour="indicador-btn-vista-previa"]'))) {
      return "ready";
    }
    if (isElementVisible(resolveSelector('[data-tour="indicadores-empty"]'))) {
      return "empty";
    }
    await sleep(80);
  }
  return moduleHasIndicatorDataSync() ? "ready" : "timeout";
}

export function primaryModuloCanEdit(pathname) {
  const codigo = getActiveModuloCodigo(pathname);
  return codigo ? canMutateModulo(codigo) : false;
}