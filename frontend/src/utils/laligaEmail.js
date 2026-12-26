const LALIGA_EMAIL_RE =
  /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@laliga\.org\.co$/;

/** Marcador interno en Oracle (columna NOT NULL); no es un correo real. */
export const EMPTY_CORREO_ORACLE_MARKER = "__SIN_CORREO__";

export function normalizeLaligaEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function isValidLaligaEmail(value) {
  const email = normalizeLaligaEmail(value);
  if (!email || email.length > 254) {
    return false;
  }
  return LALIGA_EMAIL_RE.test(email);
}

export function dedupeEmailsPreserveOrder(items) {
  const seen = new Set();
  const result = [];
  for (const raw of items) {
    const key = normalizeLaligaEmail(raw);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(key);
  }
  return result;
}

export function splitEmailTokens(text) {
  return String(text ?? "")
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function splitValidAndInvalidCorreos(stored) {
  const tokens = Array.isArray(stored)
    ? stored
    : splitEmailTokens(String(stored ?? "").replace(/,/g, " "));
  const valid = [];
  const invalid = [];
  const seenValid = new Set();
  const seenInvalid = new Set();
  for (const raw of tokens) {
    const text = String(raw ?? "").trim();
    if (!text) {
      continue;
    }
    const normalized = normalizeLaligaEmail(text);
    if (isValidLaligaEmail(normalized)) {
      if (!seenValid.has(normalized)) {
        seenValid.add(normalized);
        valid.push(normalized);
      }
    } else if (!seenInvalid.has(text.toLowerCase())) {
      seenInvalid.add(text.toLowerCase());
      invalid.push(text);
    }
  }
  return { valid, invalid };
}

export function parseStoredCorreos(stored) {
  if (Array.isArray(stored)) {
    return dedupeEmailsPreserveOrder(
      stored.filter(
        (x) => x && x !== EMPTY_CORREO_ORACLE_MARKER
      )
    );
  }
  const raw = String(stored ?? "").trim();
  if (!raw || raw === EMPTY_CORREO_ORACLE_MARKER) {
    return [];
  }
  return dedupeEmailsPreserveOrder(
    splitEmailTokens(stored).filter((x) => x !== EMPTY_CORREO_ORACLE_MARKER)
  );
}