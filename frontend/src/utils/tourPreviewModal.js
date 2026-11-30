import { isElementVisible, resolveSelector } from "./tourDom";

export const SELECTOR_VISTA_BTN = '[data-tour="indicador-btn-vista-previa"]';
export const SELECTOR_MODAL_ROOT = '[data-tour="modal-vista-previa"]';
export const SELECTOR_MODAL_CLOSE = '[data-tour="modal-vista-previa-close"]';

function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function waitForModalVisible(selector, timeout = 3000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const el = resolveSelector(selector);
    if (isElementVisible(el)) {
      return el;
    }
    await sleep(80);
  }
  throw new Error(`Elemento no encontrado: ${selector}`);
}

export function closeVistaPreviaModal() {
  const close =
    resolveSelector(SELECTOR_MODAL_CLOSE) ||
    resolveSelector('[data-tour="modal-vista-previa-cerrar"]');
  if (close instanceof HTMLElement) {
    close.click();
  }
}

/** Cierre del modal y espera a que el portal termine de desmontarse. */
export async function closeVistaPreviaModalAndWait(unmountMs = 200) {
  closeVistaPreviaModal();
  await sleep(unmountMs);
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    const root = resolveSelector(SELECTOR_MODAL_ROOT);
    if (!isElementVisible(root)) {
      return;
    }
    await sleep(60);
  }
}

export async function openVistaPreviaModalFromList(timeout = 3000) {
  const btn = resolveSelector(SELECTOR_VISTA_BTN);
  if (!(btn instanceof HTMLElement)) {
    return false;
  }
  btn.click();
  try {
    await waitForModalVisible(SELECTOR_MODAL_ROOT, timeout);
    return true;
  } catch {
    return isElementVisible(resolveSelector(SELECTOR_MODAL_ROOT));
  }
}