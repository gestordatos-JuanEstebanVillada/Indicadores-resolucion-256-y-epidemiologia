import React, { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";

import ModalOverlay from "./ModalOverlay";

export default function PlanEliminarModal({
  plan,
  onClose,
  onConfirm,
}) {
  const [eliminarPdf, setEliminarPdf] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!plan) {
    return null;
  }

  const pdfName = plan.pdf?.original_filename;
  const hasPdf = Boolean(pdfName);

  async function handleConfirm() {
    setLoading(true);
    try {
      await onConfirm({ eliminarPdf: hasPdf && eliminarPdf });
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalOverlay
      onBackdropClick={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-semibold text-gray-900">
          Eliminar plan de mejora
        </h3>
        <dl className="mt-3 space-y-1 text-sm text-gray-700">
          <div>
            <dt className="inline font-medium">ID: </dt>
            <dd className="inline">{plan.id}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Módulo: </dt>
            <dd className="inline">{plan.modulo}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Indicador: </dt>
            <dd className="inline">{plan.indicador}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Periodo: </dt>
            <dd className="inline capitalize">
              {plan.mes_nombre} {plan.year}
            </dd>
          </div>
          <div>
            <dt className="inline font-medium">Responsable: </dt>
            <dd className="inline">{plan.responsable_nombre}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-gray-600">
          El registro del plan se eliminará y este indicador volverá a la pestaña{" "}
          <strong>Incidencias por gestionar</strong> para poder asignarle un nuevo
          plan. No se modifican numerador, denominador ni el switch Requiere plan.
        </p>
        {hasPdf ? (
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={eliminarPdf}
              disabled={loading}
              onChange={(e) => setEliminarPdf(e.target.checked)}
              className="mt-0.5 rounded border-gray-300"
            />
            <span>
              Eliminar también el archivo PDF adjunto ({pdfName})
              <span className="mt-1 block text-xs text-gray-500">
                Si lo dejas desmarcado, el PDF se conservará en Incidencias por
                gestionar.
              </span>
            </span>
          </label>
        ) : null}
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Trash2 size={16} />
            )}
            Eliminar plan
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}