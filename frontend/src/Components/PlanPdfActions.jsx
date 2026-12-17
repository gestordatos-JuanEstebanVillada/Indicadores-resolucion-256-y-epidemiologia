import React, { useId, useRef, useState } from "react";
import { Eye, FileText, Loader2, Trash2 } from "lucide-react";
import toast from "react-hot-toast";

import ModalOverlay from "./ModalOverlay";
import PdfViewerModal from "./PdfViewerModal";
import {
  deletePlanPdf,
  planPdfRowKey,
  uploadPlanPdf,
  validateClientPdfFile,
} from "../utils/planesMejoraPdf";

export default function PlanPdfActions({
  row,
  pdf,
  canEdit,
  onPdfChange,
  dataTour,
}) {
  const inputId = useId();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const hasPdf = Boolean(pdf?.original_filename || pdf?.size_bytes);

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    const validationError = validateClientPdfFile(file);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    setUploading(true);
    try {
      const meta = await uploadPlanPdf({
        modulo: row.modulo,
        calidad_id: row.calidad_id,
        year: row.year,
        mes: row.mes,
        file,
      });
      onPdfChange(planPdfRowKey(row), meta);
      toast.success("PDF adjunto correctamente");
    } catch (err) {
      toast.error(err.message || "Error al subir el PDF");
    } finally {
      setUploading(false);
    }
  }

  async function confirmRemove() {
    setDeleting(true);
    try {
      await deletePlanPdf(row);
      onPdfChange(planPdfRowKey(row), null);
      setConfirmDelete(false);
      setViewerOpen(false);
      toast.success("PDF eliminado");
    } catch (err) {
      toast.error(err.message || "No se pudo eliminar el PDF");
    } finally {
      setDeleting(false);
    }
  }

  const filename = pdf?.original_filename || "documento.pdf";

  return (
    <>
      <PlanPdfActionContainer data-tour={dataTour}>
        {!hasPdf ? (
          <>
            <input
              id={inputId}
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              disabled={!canEdit || uploading}
              onChange={handleFileChange}
            />
            <button
              type="button"
              disabled={!canEdit || uploading}
              onClick={() => fileInputRef.current?.click()}
              title="Subir PDF del plan"
              className="inline-flex items-center gap-1.5 rounded-md border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-medium text-pink-800 shadow-sm hover:bg-pink-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FileText size={14} />
              )}
              {uploading ? "Subiendo…" : "Subir PDF"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              title={filename}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800 shadow-sm hover:bg-gray-50"
            >
              <Eye size={14} className="text-pink-700" />
              Ver PDF
            </button>
            {canEdit ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title="Eliminar PDF"
                className="inline-flex items-center justify-center rounded-md border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
              >
                <Trash2 size={14} />
              </button>
            ) : null}
          </>
        )}
      </PlanPdfActionContainer>

      <PdfViewerModal
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        row={row}
        pdfMeta={pdf}
        canDelete={canEdit}
        onDeleteRequest={() => setConfirmDelete(true)}
      />

      {confirmDelete ? (
        <ModalOverlay
          onBackdropClick={(event) => {
            if (event.target === event.currentTarget && !deleting) {
              setConfirmDelete(false);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-gray-900">Eliminar PDF</h3>
            <p className="mt-2 text-sm text-gray-600">
              ¿Confirma eliminar el archivo{" "}
              <strong className="text-gray-800">{filename}</strong> del plan en{" "}
              <strong>{row.modulo}</strong>,{" "}
              {row.mes_nombre ? `${row.mes_nombre} ` : ""}
              {row.year}?
            </p>
            <p className="mt-2 text-xs text-gray-500">
              Esta acción no se puede deshacer. Podrá subir un nuevo PDF después.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmRemove}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Trash2 size={16} />
                )}
                Eliminar
              </button>
            </div>
          </div>
        </ModalOverlay>
      ) : null}
    </>
  );
}

function PlanPdfActionContainer({ children, dataTour }) {
  return (
    <div
      className="inline-flex shrink-0 items-center justify-end gap-1"
      data-tour={dataTour}
    >
      {children}
    </div>
  );
}