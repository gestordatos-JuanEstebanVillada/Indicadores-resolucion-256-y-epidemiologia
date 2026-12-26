import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import toast from "react-hot-toast";

import {
  MAX_OBSERVACION_CHARS,
  observacionClave,
  putObservacionMensual,
} from "../../utils/indicadorObservaciones";
import {
  formatIndicatorRowDisplay,
  resolveIndicatorValue,
} from "../../utils/formatIndicator";
import {
  evaluarCumplimientoMeta,
  filaMensualTieneDatos,
} from "../../utils/evaluateMetaCompliance";
import { stripFormulaDisplayText } from "../../utils/indicatorFormula";

function formatUpdatedAt(value) {
  if (!value) {
    return "—";
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return String(value);
  }
  return d.toLocaleString("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Vista previa: ModalOverlay z-[9999]. Driver.js: overlay 10040 / popover 10050 (driver-theme.css). */
const OBSERVACION_MODAL_Z = 10020;

function estadoMesLabel(row, formula, indicador, meta) {
  if (!filaMensualTieneDatos(row)) {
    return { label: "Sin datos", className: "bg-gray-100 text-gray-700" };
  }
  const denominador = Number(row?.denominador) || 0;
  if (denominador === 0) {
    return { label: "Sin datos", className: "bg-gray-100 text-gray-700" };
  }
  const valor = resolveIndicatorValue(row, formula, indicador, meta);
  if (valor == null) {
    return { label: "Sin datos", className: "bg-gray-100 text-gray-700" };
  }
  if (evaluarCumplimientoMeta(valor, meta)) {
    return { label: "Cumple meta", className: "bg-green-100 text-green-800" };
  }
  return { label: "Incumple meta", className: "bg-red-100 text-red-800" };
}

export default function IndicadorObservacionModal({
  open,
  onClose,
  version,
  row,
  monthLabel,
  moduloLabel,
  entry,
  canEdit,
  onSaved,
}) {
  const backdropRef = useRef(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const calidadId = version?.calidad_id;
  const mes = row?.month;
  const hadSaved = Boolean((entry?.texto || "").trim());

  useEffect(() => {
    if (open) {
      setDraft(entry?.texto || "");
    }
  }, [open, entry?.texto]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open || !version || !row) {
    return null;
  }

  const estado = estadoMesLabel(
    row,
    version.formula,
    version.indicador,
    version.meta_institucional
  );

  const resultado = formatIndicatorRowDisplay(
    row,
    version.formula,
    version.indicador,
    version.meta_institucional
  );

  async function persist(texto) {
    const data = await putObservacionMensual({
      calidad_id: calidadId,
      mes,
      texto,
    });
    const clave = observacionClave(calidadId, mes);
    onSaved?.(clave, data);
    return data;
  }

  async function handleSave() {
    setSaving(true);
    try {
      await persist(draft);
      toast.success(`Análisis de ${monthLabel} ${version.year} guardado`);
      onClose();
    } catch (err) {
      toast.error(err.message || "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await persist("");
      toast.success("Análisis eliminado");
      onClose();
    } catch (err) {
      toast.error(err.message || "Error al eliminar");
    } finally {
      setDeleting(false);
    }
  }

  const busy = saving || deleting;

  return createPortal(
    <div
      ref={backdropRef}
      className="fixed inset-0 flex items-center justify-center bg-black/45 p-4"
      style={{ zIndex: OBSERVACION_MODAL_Z }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="obs-modal-title"
      onMouseDown={(event) => {
        if (event.target === backdropRef.current && !busy) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-y-auto rounded-2xl bg-white opacity-100 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="obs-modal-title"
                className="text-lg font-semibold text-gray-900"
              >
                Análisis del indicador
              </h2>
              <span className="rounded-full bg-pink-100 px-2.5 py-0.5 text-xs font-semibold text-pink-800">
                {monthLabel} {version.year}
              </span>
            </div>
            <p className="mt-1 text-sm text-gray-800">{version.indicador}</p>
            <span className="mt-1 inline-block rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
              {moduloLabel || version.modulo}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
            aria-label="Cerrar análisis"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-4 space-y-4">
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm space-y-2">
            <p>
              <span className="font-medium text-gray-700">Fórmula: </span>
              {stripFormulaDisplayText(version.formula) || "—"}
            </p>
            <p>
              <span className="font-medium text-gray-700">Meta institucional: </span>
              {version.meta_institucional || "—"}
            </p>
            <MediaResumen
              label="Numerador"
              value={row.numerador ?? "—"}
            />
            <MediaResumen
              label="Denominador"
              value={row.denominador ?? "—"}
            />
            <p>
              <span className="font-medium text-gray-700">Resultado: </span>
              {resultado}
            </p>
            <p>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${estado.className}`}
              >
                {estado.label}
              </span>
            </p>
          </div>

          <div>
            <label
              htmlFor="obs-mensual-text"
              className="block text-sm font-medium text-gray-700"
            >
              Observación / análisis mensual
            </label>
            <textarea
              id="obs-mensual-text"
              rows={7}
              maxLength={MAX_OBSERVACION_CHARS}
              readOnly={!canEdit}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Describe por qué se cumplió o no se cumplió la meta en este mes, causas identificadas, acciones previstas o si se gestionará mediante plan de mejora..."
              className="mt-2 min-h-[170px] w-full resize-y rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 focus:border-pink-500 focus:outline-none focus:ring-1 focus:ring-pink-500"
            />
            <p className="mt-1 text-right text-xs text-gray-500">
              {draft.length} / {MAX_OBSERVACION_CHARS} caracteres
            </p>
            {hadSaved && entry?.updated_at ? (
              <p className="mt-2 text-xs text-gray-500">
                Última actualización: {formatUpdatedAt(entry.updated_at)} por{" "}
                {entry.updated_by || "—"}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 px-6 py-4">
          {canEdit ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60"
              >
                Cancelar
              </button>
              {hadSaved ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
                >
                  {deleting ? (
                    <Loader2 size={16} className="animate-spin inline" />
                  ) : (
                    "Eliminar análisis"
                  )}
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={handleSave}
                className="inline-flex items-center gap-2 rounded-lg bg-pink-600 px-4 py-2 text-sm font-medium text-white hover:bg-pink-700 disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Guardando…
                  </>
                ) : (
                  "Guardar análisis"
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Cerrar
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function MediaResumen({ label, value }) {
  return (
    <p>
      <span className="font-medium text-gray-700">{label}: </span>
      {value}
    </p>
  );
}