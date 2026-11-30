/** Limpieza forzada de restos de Driver.js que pueden bloquear la UI. */
export const isDestroyingRef = { current: false };

const DRIVER_NODE_SELECTORS =
  ".driver-overlay, .driver-popover, .driver-active-element";

const DRIVER_BODY_CLASSES = [
  "driver-active",
  "driver-fade",
  "driver-no-interaction",
];

export function forceCleanDriverDom() {
  try {
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";

    for (const cls of DRIVER_BODY_CLASSES) {
      document.body.classList.remove(cls);
      document.documentElement.classList.remove(cls);
    }

    document.querySelectorAll(DRIVER_NODE_SELECTORS).forEach((node) => {
      node.remove();
    });
  } catch {
    /* ignore */
  }
}