/**
 * Factor ×100/×1000 y decimales (0–4) sin DDL: marcador al final de FORMULA.
 */
export const DEFAULT_FORMULA_FACTOR = 100;
export const SUPPORTED_FORMULA_FACTORS = [100, 1000];
export const DEFAULT_DECIMAL_PLACES = 1;
export const MIN_DECIMAL_PLACES = 0;
export const MAX_DECIMAL_PLACES = 4;

const MULT_1000_RE = /([x×*]|\bpor\b)\s*1000(?:\.0+)?(?!\d)/i;
const MULT_100_RE = /([x×*]|\bpor\b)\s*100(?:\.0+)?(?!\d)/i;
const DECIMAL_MARKER_RE = /\s*\[\[decimales:([0-4])\]\]\s*$/i;

function compactFormula(formula) {
  return String(formula ?? "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/\s+/g, "");
}

export function clampDecimalPlaces(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return DEFAULT_DECIMAL_PLACES;
  }
  return Math.min(
    MAX_DECIMAL_PLACES,
    Math.max(MIN_DECIMAL_PLACES, Math.round(n))
  );
}

/** Texto visible en UI (sin marcador de decimales). */
export function stripFormulaDisplayText(formula) {
  return String(formula ?? "")
    .replace(DECIMAL_MARKER_RE, "")
    .trimEnd();
}

/**
 * @param {string|null|undefined} formula Fórmula persistida (con marcador opcional)
 * @returns {number} 0–4, default 1
 */
export function parseFormulaDecimals(formula) {
  const match = String(formula ?? "").match(DECIMAL_MARKER_RE);
  if (!match) {
    return DEFAULT_DECIMAL_PLACES;
  }
  return clampDecimalPlaces(Number(match[1]));
}

export function syncFormulaDecimals(formula, decimales) {
  const base = stripFormulaDisplayText(formula).trimEnd();
  const d = clampDecimalPlaces(decimales);
  if (d === DEFAULT_DECIMAL_PLACES) {
    return base;
  }
  return `${base} [[decimales:${d}]]`;
}

export function parseFormulaFactor(formula) {
  const text = stripFormulaDisplayText(formula);
  if (!text.trim()) {
    return DEFAULT_FORMULA_FACTOR;
  }

  if (MULT_1000_RE.test(text)) {
    return 1000;
  }

  const compact = compactFormula(text);
  if (
    /x1000(?:\.0+)?|\*1000(?:\.0+)?|1000paciente/.test(compact)
  ) {
    return 1000;
  }

  if (MULT_100_RE.test(text)) {
    return DEFAULT_FORMULA_FACTOR;
  }

  if (
    /x100(?:\.0+)?|\*100(?:\.0+)?/.test(compact)
    || compact.includes("%")
  ) {
    return DEFAULT_FORMULA_FACTOR;
  }

  return DEFAULT_FORMULA_FACTOR;
}

export function syncFormulaMultiplier(displayFormula, factor) {
  const target = factor === 1000 ? 1000 : DEFAULT_FORMULA_FACTOR;
  const targetLabel = String(target);
  let text = stripFormulaDisplayText(displayFormula).trim();

  if (MULT_1000_RE.test(text)) {
    return text.replace(MULT_1000_RE, (match) =>
      match.replace(/1000(?:\.0+)?/i, targetLabel)
    );
  }

  if (MULT_100_RE.test(text)) {
    return text.replace(MULT_100_RE, (match) =>
      match.replace(/100(?:\.0+)?/i, targetLabel)
    );
  }

  if (!text) {
    return `x ${targetLabel}`;
  }

  return `${text} x ${targetLabel}`;
}

/** Fórmula para Oracle (multiplicador + marcador de decimales). */
export function buildPersistedFormula(displayFormula, multiplicador, decimales) {
  const withMult = syncFormulaMultiplier(displayFormula, multiplicador);
  return syncFormulaDecimals(withMult, decimales);
}

export function parseIndicatorFormulaConfig(storedFormula) {
  return {
    displayFormula: stripFormulaDisplayText(storedFormula),
    multiplicador: parseFormulaFactor(storedFormula),
    decimales: parseFormulaDecimals(storedFormula),
  };
}

/**
 * Valor exacto para meta / almacenamiento (sin redondeo de visualización).
 * @returns {number|null}
 */
export function computeIndicatorExact(numerador, denominador, factor) {
  if (
    denominador === null
    || denominador === undefined
    || denominador === ""
  ) {
    return null;
  }

  const d = Number(denominador);
  if (!Number.isFinite(d) || d === 0) {
    return null;
  }

  const n = Number(numerador);
  const nn = Number.isFinite(n) ? n : 0;
  const ratio = nn / d;

  if (!Number.isFinite(ratio)) {
    return null;
  }

  const f = factor === 1000 ? 1000 : DEFAULT_FORMULA_FACTOR;
  let exact = ratio * f;
  if (Math.abs(exact) === 0 || Object.is(exact, -0)) {
    exact = 0;
  }
  return exact;
}

/** @deprecated alias */
export function computeIndicatorNumeric(numerador, denominador, factor) {
  return computeIndicatorExact(numerador, denominador, factor);
}

export function normalizeFormulaFactor(value) {
  const n = Number(value);
  return n === 1000 ? 1000 : DEFAULT_FORMULA_FACTOR;
}

export function normalizeNegativeZero(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return null;
  }
  if (Math.abs(n) === 0 || Object.is(n, -0)) {
    return 0;
  }
  return n;
}

export function formatIndicatorExactValue(exact, esPorcentaje, decimales) {
  const normalized = normalizeNegativeZero(exact);
  if (normalized === null) {
    return "—";
  }

  const d = clampDecimalPlaces(decimales);
  let formatted = normalized.toFixed(d);
  if (esPorcentaje) {
    formatted += "%";
  }
  return formatted;
}

/**
 * Cálculo + formato para pantalla.
 */
export function computeAndFormatIndicator({
  numerador,
  denominador,
  multiplicador = DEFAULT_FORMULA_FACTOR,
  esPorcentaje = false,
  decimales = DEFAULT_DECIMAL_PLACES,
}) {
  const exact = computeIndicatorExact(
    numerador,
    denominador,
    normalizeFormulaFactor(multiplicador)
  );
  return formatIndicatorExactValue(exact, esPorcentaje, decimales);
}

/** @deprecated Use parseFormulaFactor */
export function getMultiplier(formula) {
  return parseFormulaFactor(formula);
}