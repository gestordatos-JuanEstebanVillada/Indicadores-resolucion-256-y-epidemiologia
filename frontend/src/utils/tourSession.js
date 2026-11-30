let tourSessionId = 0;

export function bumpTourSession() {
  tourSessionId += 1;
  return tourSessionId;
}

export function getTourSessionId() {
  return tourSessionId;
}

export function isSessionStale(expectedSessionId) {
  if (expectedSessionId == null) {
    return false;
  }
  return expectedSessionId !== tourSessionId;
}