import { metaEsPorcentaje } from "./metaInstitucional";
import {
  DEFAULT_DECIMAL_PLACES,
  DEFAULT_FORMULA_FACTOR,
  clampDecimalPlaces,
  computeIndicatorExact,
  formatIndicatorExactValue,
  normalizeNegativeZero,
  parseFormulaDecimals,
  parseFormulaFactor,
} from "./indicatorFormula";

export {
  DEFAULT_FORMULA_FACTOR,
  DEFAULT_DECIMAL_PLACES,
  parseFormulaFactor,
  parseFormulaDecimals,
  syncFormulaMultiplier,
  syncFormulaDecimals,
  buildPersistedFormula,
  stripFormulaDisplayText,
  parseIndicatorFormulaConfig,
  computeIndicatorExact,
  computeIndicatorNumeric,
  computeAndFormatIndicator,
  formatIndicatorExactValue,
  getMultiplier,
} from "./indicatorFormula";

/** @deprecated */
export function formulaExigeMultiplicadorCien(formula) {
  return parseFormulaFactor(formula) === DEFAULT_FORMULA_FACTOR;
}

/**
 * Valor exacto del indicador (para meta, BD y gráficos).
 */
export function calculateIndicatorValue(
  numerador,
  denominador,
  formula,
  _indicadorName = "",
  _metaInstitucional = "",
  explicitFactor = null
) {
  const factor =
    explicitFactor != null
      ? explicitFactor === 1000
        ? 1000
        : DEFAULT_FORMULA_FACTOR
      : parseFormulaFactor(formula);

  return computeIndicatorExact(numerador, denominador, factor);
}

export function formatIndicatorDisplay(
  value,
  metaInstitucional = "",
  formula = "",
  _indicadorName = "",
  explicitDecimals = null
) {
  const decimales =
    explicitDecimals != null
      ? clampDecimalPlaces(explicitDecimals)
      : parseFormulaDecimals(formula);

  return formatIndicatorExactValue(
    normalizeNegativeZero(value),
    metaEsPorcentaje(metaInstitucional),
    decimales
  );
}

export function resolveIndicatorValue(
  row,
  formula,
  indicadorName = "",
  metaInstitucional = ""
) {
  void indicadorName;
  void metaInstitucional;

  const denominador = Number(row?.denominador) || 0;

  if (denominador > 0) {
    return calculateIndicatorValue(
      row?.numerador,
      denominador,
      formula,
      indicadorName,
      metaInstitucional
    );
  }

  const stored = row?.indicador_valor;

  if (stored === null || stored === undefined || stored === "") {
    return null;
  }

  return normalizeNegativeZero(stored);
}

export function formatIndicatorRowDisplay(
  row,
  formula,
  indicadorName = "",
  metaInstitucional = "",
  explicitDecimals = null
) {
  return formatIndicatorDisplay(
    resolveIndicatorValue(row, formula, indicadorName, metaInstitucional),
    metaInstitucional,
    formula,
    indicadorName,
    explicitDecimals
  );
}

export function recalculateRowsWithIndicator(
  rows,
  formula,
  indicadorName = "",
  metaInstitucional = ""
) {
  return (rows || []).map((row) => {
    const num = Number(row.numerador) || 0;
    const den = Number(row.denominador) || 0;

    return {
      ...row,
      indicador_valor: calculateIndicatorValue(
        num,
        den,
        formula,
        indicadorName,
        metaInstitucional
      ),
    };
  });
}

function normalizeRequierePlanFlag(value) {
  return (value || "NO").toUpperCase() === "SI" ? "SI" : "NO";
}

export function recalculateVersionIndicatorRows(version, emptyRows = []) {
  const formula = version?.formula ?? "";
  const indicadorName = version?.indicador ?? "";
  const metaInstitucional = version?.meta_institucional ?? "";
  const sourceRows = version?.rows?.length ? version.rows : emptyRows;
  const normalizedRows = sourceRows.map((row, index) => ({
    ...(emptyRows[index] || { requiere_plan: "NO" }),
    ...row,
    requiere_plan: normalizeRequierePlanFlag(row.requiere_plan),
  }));

  return recalculateRowsWithIndicator(
    normalizedRows,
    formula,
    indicadorName,
    metaInstitucional
  );
}

export function recalculateVersionsFromApi(versions = []) {
  return versions.map((version) => ({
    ...version,
    rows: recalculateRowsWithIndicator(
      version.rows,
      version.formula,
      version.indicador,
      version.meta_institucional
    ),
  }));
}

/** Valor numérico para Chart.js (exacto, sin redondeo de decimales de UI). */
export function toChartIndicatorDisplayValue(value, _formula) {
  const normalized = normalizeNegativeZero(value);
  if (normalized === null) {
    return null;
  }
  return normalized;
}

/** Formatea valor en tooltips de gráficos según fórmula/meta del indicador. */
export function formatChartIndicatorTooltipValue(
  value,
  metaInstitucional,
  formula,
  explicitDecimals = null
) {
  return formatIndicatorDisplay(
    value,
    metaInstitucional,
    formula,
    "",
    explicitDecimals
  );
}