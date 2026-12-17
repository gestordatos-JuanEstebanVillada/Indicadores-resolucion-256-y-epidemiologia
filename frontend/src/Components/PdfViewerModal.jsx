import React, { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink, FileText, Loader2, Trash2, X } from "lucide-react";

import ModalOverlay from "./ModalOverlay";
import { formatPdfSize, fetchPlanPdfBlob } from "../utils/planesMejoraPdf";

function formatUploadedAt(value) {
  if (!value) {
    return "—";
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return value;
  }
  return d.toLocaleString("es-CO");
}

export default function PdfViewerModal({
  open,
  onClose,
  row,
  pdfMeta,
  canDelete = false,
  onDeleteRequest,
}) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filename, setFilename] = useState(pdfMeta?.original_filename || "plan.pdf");

  const cleanupBlob = useCallback(() => {
    setBlobUrl((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return null;
    });
  }, []);

  useEffect(() => {
    if (!open || !row) {
      cleanupBlob();
      setError("");
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError("");
    cleanupBlob();

    fetchPlanPdfBlob(row, { download: false })
      .then(({ blob, filename: name }) => {
        if (cancelled) {
          return;
        }
        setFilename(name);
        setBlobUrl(URL.createObjectURL(blob));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "No se pudo cargar el PDF");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      cleanupBlob();
    };
  }, [open, row, cleanupBlob]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    function onKey(event) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function handleDownload() {
    try {
      const { blob, filename: name } = await fetchPlanPdfBlob(row, {
        download: true,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Error al descargar");
    }
  }

  async function handleOpenTab() {
    try {
      if (blobUrl) {
        window.open(blobUrl, "_blank", "noopener,noreferrer");
        return;
      }
      const { blob } = await fetchPlanPdfBlob(row, { download: false });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err.message || "Error al abrir");
    }
  }

  if (!open || !row) {
    return null;
  }

  const meta = pdfMeta || row.pdf;
  const periodo = `${row.mes_nombre ? `${row.mes_nombre} ` : ""}${row.year ?? row.anio}`;

  return (
    <ModalOverlay
      onBackdropClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl"
        role="dialog"
        aria-labelledby="pdf-viewer-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <PdfViewerHeader
          title="Evidencia PDF del plan"
          filename={meta?.original_filename || filename}
          modulo={row.modulo}
          periodo={periodo}
          meta={meta}
          onClose={onClose}
        />

        <div className="min-h-[20rem] flex-1 overflow-hidden p-4 pt-0">
          {loading ? (
            <div className="flex h-[72vh] items-center justify-center rounded-lg border border-gray-200 bg-gray-50">
              <Loader2 className="animate-spin text-pink-600" size={36} />
              <span className="ml-3 text-sm text-gray-600">Cargando PDF…</span>
            </div>
          ) : error ? (
            <div className="flex h-[72vh] flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50 p-6 text-center">
              <p className="text-sm font-medium text-red-800">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-white"
              >
                Cerrar
              </button>
            </div>
          ) : (
            <iframe
              className="h-[72vh] w-full rounded-lg border border-gray-200"
              title={meta?.original_filename || filename}
              src={blobUrl || undefined}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 px-4 py-3">
          <button
            type="button"
            onClick={handleDownload}
            disabled={loading || !!error}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
          >
            <Download size={16} />
            Descargar
          </button>
          <button
            type="button"
            onClick={handleOpenTab}
            disabled={loading || !!error}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
          >
            <ExternalLink size={16} />
            Abrir en nueva pestaña
          </button>
          {canDelete && onDeleteRequest ? (
            <button
              type="button"
              onClick={() => onDeleteRequest(meta)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 hover:bg-red-100"
            >
              <Trash2 size={16} />
              Eliminar PDF
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg bg-pink-600 px-3 py-2 text-sm font-medium text-white hover:bg-pink-700"
          >
            Cerrar
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}

function PdfViewerHeader({ title, filename, modulo, periodo, meta, onClose }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
      <div className="min-w-0">
        <h3 id="pdf-viewer-title" className="text-lg font-semibold text-gray-900">
          {title}
        </h3>
        <p className="mt-1 truncate text-sm text-gray-700">
          <FileText className="mr-1 inline shrink-0 text-pink-600" size={16} />
          {filename}
        </p>
        <p className="mt-1 text-xs text-gray-500">
          {modulo} · {periodo}
          {meta?.size_bytes != null ? ` · ${formatPdfSize(meta.size_bytes)}` : ""}
          {meta?.uploaded_by ? ` · Subido por ${meta.uploaded_by}` : ""}
          {meta?.uploaded_at ? ` · ${formatUploadedAt(meta.uploaded_at)}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
        aria-label="Cerrar"
      >
        <X size={20} />
      </button>
    </div>
  );
}