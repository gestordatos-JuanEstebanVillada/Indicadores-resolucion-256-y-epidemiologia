let abortHandler = null;

export function registerTourAbortHandler(handler) {
  abortHandler = handler;
}

export function invokeTourAbort(reason) {
  try {
    abortHandler?.(reason);
  } catch {
    /* ignore */
  }
}