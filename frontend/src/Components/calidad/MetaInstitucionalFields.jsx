import { useEffect, useMemo, useState } from "react";

import { computeAndFormatIndicator } from "../../utils/indicatorFormula";
import {
  META_OPERADORES,
  deserializeMetaInstitucional,
  serializeMetaInstitucional,
} from "../../utils/metaInstitucional";

const DECIMAL_OPTIONS = [
  { value: 0, label: "0 decimales (entero)" },
  { value: 1, label: "1 decimal (por defecto)" },
  { value: 2, label: "2 decimales" },
  { value: 3, label: "3 decimales" },
  { value: 4, label: "4 decimales" },
];

export default function MetaInstitucionalFields({
  value,
  onChange,
  multiplicador = 100,
  onMultiplicadorChange,
  decimales = 1,
  onDecimalesChange,
  className = "",
  label = "Meta institucional",
}) {
  const [draft, setDraft] = useState(() => deserializeMetaInstitucional(value));

  useEffect(() => {
    setDraft(deserializeMetaInstitucional(value));
  }, [value]);

  function emit(nextDraft) {
    setDraft(nextDraft);
    onChange(serializeMetaInstitucional(nextDraft));
  }

  const factor = multiplicador === 1000 ? 1000 : 100;
  const decimalPlaces = Number(decimales);
  const safeDecimals = Number.isFinite(decimalPlaces)
    ? Math.min(4, Math.max(0, decimalPlaces))
    : 1;

  const exampleLabel = useMemo(() => {
    if (!onMultiplicadorChange && !onDecimalesChange) {
      return null;
    }
    return computeAndFormatIndicator({
      numerador: 75,
      denominador: 132,
      multiplicador: factor,
      esPorcentaje: draft.esPorcentaje,
      decimales: safeDecimals,
    });
  }, [draft.esPorcentaje, factor, onDecimalesChange, onMultiplicadorChange, safeDecimals]);

  return (
    <fieldset
      data-tour="form-meta"
      className={`border-0 p-0 ${className}`}
    >
      <span className="mb-2 block text-sm font-medium text-gray-700">{label}</span>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-[14rem] flex-1 text-xs text-gray-600" data-tour="form-meta-operador">
          Operador
          <select
            value={draft.operador}
            onChange={(e) =>
              emit({ ...draft, operador: e.target.value })
            }
            className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800"
          >
            {META_OPERADORES.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-[8rem] flex-1 text-xs text-gray-600" data-tour="form-meta-valor">
          Valor meta
          <input
            type="number"
            step="any"
            inputMode="decimal"
            value={draft.valor}
            onChange={(e) => emit({ ...draft, valor: e.target.value })}
            placeholder="80, 10, 0.3"
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800"
          />
        </label>

        <label
          data-tour="form-meta-porcentaje"
          className="flex min-w-[10rem] flex-1 cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-700"
        >
          <input
            type="checkbox"
            checked={draft.esPorcentaje}
            onChange={(e) =>
              emit({ ...draft, esPorcentaje: e.target.checked })
            }
            className="h-4 w-4 rounded border-gray-300 text-pink-600 focus:ring-pink-500"
          />
          ¿Es porcentaje?
        </label>

        {onMultiplicadorChange ? (
          <label
            data-tour="form-multiplicador"
            className="block min-w-[7.5rem] text-xs text-gray-600"
          >
            Multiplicador
            <select
              value={factor}
              onChange={(e) =>
                onMultiplicadorChange(Number(e.target.value))
              }
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800"
            >
              <option value={100}>× 100</option>
              <option value={1000}>× 1000</option>
            </select>
          </label>
        ) : null}

        {onDecimalesChange ? (
          <label
            data-tour="form-decimales"
            className="block min-w-[9rem] text-xs text-gray-600"
          >
            Decimales
            <select
              value={safeDecimals}
              onChange={(e) =>
                onDecimalesChange(Number(e.target.value))
              }
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800"
            >
              {DECIMAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {onMultiplicadorChange || onDecimalesChange ? (
        <p className="mt-2 text-xs text-gray-500">
          (num / den) × {factor}
          {exampleLabel ? (
            <span className="ml-2 text-gray-600">
              · Ejemplo (75÷132): <strong>{exampleLabel}</strong>
            </span>
          ) : null}
          {factor === 1000 && draft.esPorcentaje ? (
            <span className="ml-2 text-amber-700">
              Las tasas × 1000 normalmente no llevan %.
            </span>
          ) : null}
        </p>
      ) : null}
    </fieldset>
  );
}