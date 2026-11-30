import { driver } from "driver.js";

import { invokeTourAbort } from "./tourAbortBridge";
import { forceCleanDriverDom, isDestroyingRef } from "./tourDomCleanup";
import { isSessionStale } from "./tourSession";
import {
  closeVistaPreviaModal,
  closeVistaPreviaModalAndWait,
  openVistaPreviaModalFromList,
} from "./tourPreviewModal";
import { isElementVisible, resolveSelector } from "./tourDom";

let activeDriverInstance = null;

export const isClosingRef = { current: false };

export const TOUR_ELEMENT_TIMEOUT_MS = 3500;

export { isElementVisible, resolveSelector } from "./tourDom";

export function filterVisibleTourSteps(steps = []) {
  return steps.filter((step) => {
    if (step.tourMeta?.modalStep) {
      return true;
    }
    const el = resolveSelector(step.element);
    return isElementVisible(el);
  });
}

function runSafe(fn, onError) {
  try {
    fn();
  } catch (err) {
    onError?.(err);
    invokeTourAbort(err);
  }
}

/**
 * Espera a que un selector sea visible (navegación SPA / modales).
 * @param {number} [sessionId] — si cambia la sesión del tour, aborta.
 */
export function waitForElement(
  selector,
  timeout = TOUR_ELEMENT_TIMEOUT_MS,
  sessionId = null
) {
  return new Promise((resolve, reject) => {
    const tryResolve = () => {
      if (isSessionStale(sessionId)) {
        return "stale";
      }
      const el = resolveSelector(selector);
      if (isElementVisible(el)) {
        return el;
      }
      return null;
    };

    const immediate = tryResolve();
    if (immediate === "stale") {
      reject(new Error("Sesión de tour cancelada"));
      return;
    }
    if (immediate) {
      resolve(immediate);
      return;
    }

    let settled = false;
    const finish = (el, error) => {
      if (settled) {
        return;
      }
      settled = true;
      observer.disconnect();
      clearInterval(poll);
      clearTimeout(timer);
      if (error) {
        reject(error);
      } else {
        resolve(el);
      }
    };

    const observer = new MutationObserver(() => {
      const el = tryResolve();
      if (el === "stale") {
        finish(null, new Error("Sesión de tour cancelada"));
        return;
      }
      if (el) {
        finish(el);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const poll = setInterval(() => {
      const el = tryResolve();
      if (el === "stale") {
        finish(null, new Error("Sesión de tour cancelada"));
        return;
      }
      if (el) {
        finish(el);
      }
    }, 80);

    const timer = setTimeout(() => {
      finish(null, new Error(`Elemento no encontrado: ${selector}`));
    }, timeout);
  });
}

export function destroyActiveTour() {
  if (isDestroyingRef.current) {
    return;
  }
  isDestroyingRef.current = true;
  try {
    closeVistaPreviaModal();
    if (activeDriverInstance) {
      try {
        activeDriverInstance.destroy();
      } catch {
        /* ignore */
      }
      activeDriverInstance = null;
    }
    forceCleanDriverDom();
  } finally {
    isDestroyingRef.current = false;
  }
}

export function isTourRunning() {
  return Boolean(activeDriverInstance);
}

function isUserDismissReason(reason) {
  return reason === "close" || reason === "escape" || reason === "overlay";
}

function enrichSteps(steps, driverRef, options) {
  const onFatal = options?.onFatalError;

  return steps.map((raw) => {
    const popover = { ...(raw.popover || {}) };

    if (raw.tourMeta?.openPreviewOnNext) {
      popover.onNextClick = async (_element, _step, meta) => {
        try {
          const driverInstance = meta?.driver ?? driverRef.current;
          const opened = await openVistaPreviaModalFromList(3000);
          if (!opened) {
            throw new Error("No se pudo abrir la vista previa");
          }
          driverInstance?.moveNext?.();
        } catch (err) {
          onFatal?.(err);
        }
      };
    }

    return {
      ...raw,
      popover,
    };
  });
}

/**
 * @param {import('driver.js').DriveStep[]} steps
 */
export function runInteractiveTour(steps, options = {}) {
  const onFatal = (err) => {
    options.onFatalError?.(err);
    invokeTourAbort(err);
  };

  closeVistaPreviaModal();
  if (activeDriverInstance) {
    try {
      activeDriverInstance.destroy();
    } catch {
      /* ignore */
    }
    activeDriverInstance = null;
  }
  forceCleanDriverDom();

  const driverRef = { current: null };
  const prepared = enrichSteps(steps, driverRef, options);
  const visibleSteps = filterVisibleTourSteps(prepared);

  if (!visibleSteps.length) {
    options.onDestroyed?.({ aborted: false, completed: false });
    return null;
  }

  let closedByUser = false;
  let finishedNormally = false;
  isClosingRef.current = false;

  const continueOnDone = Boolean(options.continueOnDone);

  const markUserClose = () => {
    if (isClosingRef.current) {
      return;
    }
    isClosingRef.current = true;
    closedByUser = true;
    runSafe(() => {
      closeVistaPreviaModal();
      options.onUserAbort?.();
    }, onFatal);
  };

  const driverObj = driver({
    showProgress: true,
    progressText: "Paso {{current}} de {{total}}",
    nextBtnText: "Siguiente →",
    prevBtnText: "← Anterior",
    doneBtnText: continueOnDone ? "Siguiente →" : "Finalizar",
    smoothScroll: true,
    animate: true,
    allowKeyboardControl: true,
    allowClose: true,
    overlayClickBehavior: "close",
    stagePadding: 8,
    stageRadius: 12,
    overlayOpacity: 0.5,
    popoverClass: "driver-tour-popover",
    steps: visibleSteps,
    onDoneClick: () => {
      try {
        finishedNormally = true;
        if (continueOnDone) {
          void (async () => {
            try {
              await closeVistaPreviaModalAndWait(200);
              await options.onChapterComplete?.();
              driverObj.destroy();
            } catch (err) {
              onFatal(err);
            }
          })();
          return;
        }
        closeVistaPreviaModal();
        const activeStep =
          driverObj.getActiveStep?.() ?? driverObj.getState?.()?.activeStep;
        options.onLastStepFinish?.(activeStep);
        driverObj.destroy();
      } catch (err) {
        onFatal(err);
      }
    },
    onCloseClick: () => {
      runSafe(() => {
        markUserClose();
        try {
          driverObj.destroy();
        } catch {
          /* ignore */
        }
      }, onFatal);
    },
    onDestroyStarted: (_el, _step, meta) => {
      runSafe(() => {
        closeVistaPreviaModal();
        const reason = meta?.reason;
        if (isUserDismissReason(reason)) {
          markUserClose();
        }
      }, onFatal);
    },
    onDestroyed: () => {
      runSafe(() => {
        closeVistaPreviaModal();
        forceCleanDriverDom();
        activeDriverInstance = null;
        driverRef.current = null;
        const aborted =
          !finishedNormally && (closedByUser || isClosingRef.current);
        isClosingRef.current = false;
        options.onDestroyed?.({ aborted, completed: finishedNormally });
      }, onFatal);
    },
  });

  driverRef.current = driverObj;
  activeDriverInstance = driverObj;

  requestAnimationFrame(() => {
    runSafe(() => driverObj.drive(), onFatal);
  });

  return driverObj;
}

export function runInteractiveTourAsync(steps, options = {}) {
  return new Promise((resolve) => {
    const instance = runInteractiveTour(steps, {
      ...options,
      onDestroyed: (meta) => {
        options.onDestroyed?.(meta);
        resolve(meta || { aborted: false, completed: false });
      },
    });
    if (!instance) {
      resolve({ aborted: false, completed: false });
    }
  });
}

export function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}