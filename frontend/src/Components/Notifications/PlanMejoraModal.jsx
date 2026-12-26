import React, { useEffect, useRef, useState } from "react";
import { FileText, Loader2, X } from "lucide-react";
import toast from "react-hot-toast";

import ModalOverlay from "../ModalOverlay";
import EmailsTagInput from "../EmailsTagInput";
import { API_URL, apiFetch, readApiErrorMessage } from "../../config/api";
import { dispatchIncumplimientosRefresh } from "../../utils/incumplimientosEvents";
import { formatIndicatorDisplay } from "../../utils/formatIndicator";
import {
  parseStoredCorreos,
  splitValidAndInvalidCorreos,
} from "../../utils/laligaEmail";
import { updatePlanMejora } from "../../utils/planesMejoraPdf";

const emptyForm = {
  observaciones: "",
  responsable_nombre: "",
  fecha_cumplimiento: "",
};

function extractApiDetail(data) {
  const detail = data?.detail;
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object" && detail.message) {
    return detail.message;
  }
  return null;
}

function formatDateInput(value) {
  if (!value) {
    return "";
  }
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

export default function PlanMejoraModal({
  mode = "create",
  alert,
  plan,
  onClose,
  onSaved,
}) {
  const isEdit = mode === "edit" && plan;
  const isOpen = isEdit || (mode === "create" && alert);

  const [form, setForm] = useState(emptyForm);
  const [correos, setCorreos] = useState([]);
  const [legacyInvalid, setLegacyInvalid] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMode, setSaveMode] = useState(null);
  const emailsRef = useRef(null);

  useEffect(() => {
    setError("");
    setSaveMode(null);
    if (isEdit) {
      const sources = [
        ...(Array.isArray(plan.correos) ? plan.correos : []),
        plan.responsable_correo,
      ].filter(Boolean);
      const { valid, invalid } = splitValidAndInvalidCorreos(
        sources.length ? sources : plan.responsable_correo || ""
      );
      setCorreos(valid);
      setLegacyInvalid(invalid);
      setForm({
        observaciones: plan.observaciones || "",
        responsable_nombre: plan.responsable_nombre || "",
        fecha_cumplimiento: formatDateInput(plan.fecha_cumplimiento),
      });
    } else if (alert) {
      setForm(emptyForm);
      setCorreos([]);
      setLegacyInvalid([]);
    }
  }, [isEdit, plan, alert]);

  if (!isOpen) {
    return null;
  }

  const display = isEdit
    ? {
        titulo: "Editar plan de mejora",
        indicador: plan.indicador,
        subtituloExtra: `ID ${plan.id} · ${plan.modulo}`,
        mes_nombre: plan.mes_nombre,
        year: plan.year,
        meta: plan.meta_institucional,
        valor: plan.valor_obtenido,
        formula: plan.formula || "",
        pdf: plan.pdf,
      }
    : {
        titulo: "Plan de mejora",
        indicador: alert.indicador,
        subtituloExtra: null,
        mes_nombre: alert.mes_nombre,
        year: alert.year,
        meta: alert.meta_institucional,
        valor: alert.valor_obtenido,
        formula: alert.formula || "",
        pdf: alert.pdf,
      };

  const obtenidoLabel = formatIndicatorDisplay(
    display.valor,
    display.meta,
    display.formula
  );

  const pdfMeta = display.pdf;
  const hasPdf = Boolean(pdfMeta?.original_filename);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function validateBeforeSave() {
    const committed = emailsRef.current?.commitPending?.();
    if (committed === null) {
      setError(
        "Hay un correo inválido en el campo. Corríjalo, agréguelo con Enter o vacíe el texto antes de guardar."
      );
      return null;
    }
    const finalCorreos = committed ?? correos;

    if (legacyInvalid.length > 0) {
      setError(
        "Hay correos con dominio inválido. Elimínelos o reemplácelos por @laliga.org.co antes de guardar."
      );
      return null;
    }

    if (
      !form.observaciones.trim()
      || !form.responsable_nombre.trim()
      || !form.fecha_cumplimiento
    ) {
      setError("Complete todos los campos obligatorios.");
      return null;
    }

    setCorreos(finalCorreos);
    return finalCorreos;
  }

  function toastSavedWithoutEmail() {
    toast.success("Plan de mejora guardado (sin envío de correo).");
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    const finalCorreos = validateBeforeSave();
    if (!finalCorreos) {
      return;
    }

    setSaving(true);
    setSaveMode("create");
    try {
      const response = await apiFetch(`${API_URL}/planes-mejora`, {
        method: "POST",
        body: JSON.stringify({
          calidad_id: alert.calidad_id,
          modulo: alert.modulo,
          year: alert.year,
          mes: alert.mes,
          valor_obtenido: alert.valor_obtenido,
          meta_institucional: alert.meta_institucional,
          observaciones: form.observaciones.trim(),
          responsable_nombre: form.responsable_nombre.trim(),
          correos: finalCorreos,
          fecha_cumplimiento: form.fecha_cumplimiento,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          extractApiDetail(data)
            || (await readApiErrorMessage(response, "No se pudo guardar el plan."))
        );
      }

      const data = await response.json();
      if (finalCorreos.length === 0) {
        toastSavedWithoutEmail();
      } else {
        notifyEmailOutcome(data, finalCorreos.length);
      }
      onSaved?.({ mode: "create", alert, data });
      dispatchIncumplimientosRefresh();
      onClose();
    } catch (submitError) {
      setError(submitError.message || "Error al guardar.");
    } finally {
      setSaving(false);
      setSaveMode(null);
    }
  }

  async function handleEditSave(enviarCorreo) {
    const finalCorreos = validateBeforeSave();
    if (!finalCorreos) {
      return;
    }

    setSaving(true);
    setSaveMode(enviarCorreo ? "edit-mail" : "edit");
    try {
      const data = await updatePlanMejora(plan.id, {
        observaciones: form.observaciones.trim(),
        responsable_nombre: form.responsable_nombre.trim(),
        correos: finalCorreos,
        fecha_cumplimiento: form.fecha_cumplimiento,
        enviar_correo: enviarCorreo,
      });

      if (data.plan_actualizado) {
        if (enviarCorreo) {
          notifyEmailOutcome(data, finalCorreos.length);
        } else if (finalCorreos.length === 0) {
          toastSavedWithoutEmail();
        } else {
          toast.success("Cambios guardados correctamente.");
        }
        onSaved?.({ mode: "edit", plan: data.fila || plan, data });
        dispatchIncumplimientosRefresh();
        onClose();
      } else {
        throw new Error("No se pudo confirmar la actualización.");
      }
    } catch (submitError) {
      setError(submitError.message || "Error al guardar.");
    } finally {
      setSaving(false);
      setSaveMode(null);
    }
  }

  function notifyEmailOutcome(data, fallbackCount) {
    const n = data.destinatarios?.length || fallbackCount;
    const pdfNote = data.adjunto_pdf ? " Se incluyó el PDF adjunto." : "";
    if (data.correo_enviado) {
      toast.success(
        `Plan guardado y correo enviado a ${n} destinatario${n === 1 ? "" : "s"}.${pdfNote}`
      );
    } else if (data.correo_error) {
      toast(
        data.correo_error
          || "El plan se guardó, pero no se pudo enviar el correo. Puede reenviarlo desde seguimiento.",
        { icon: "⚠️", duration: 6000 }
      );
    }
  }

  const canResendFromModal = correos.length > 0;

  return (
    <ModalOverlay onBackdropClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-gray-200"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{display.titulo}</h2>
            <p className="mt-1 text-sm text-gray-600">{display.indicador}</p>
            {display.subtituloExtra ? (
              <p className="text-xs text-gray-500">{display.subtituloExtra}</p>
            ) : null}
            <p className="text-xs text-gray-500 mt-1 capitalize">
              {display.mes_nombre} {display.year} · Meta:{" "}
              {display.meta || "—"} · Obtenido: {obtenidoLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={isEdit ? (e) => e.preventDefault() : handleCreateSubmit}
          className="px-6 py-5 space-y-4"
        >
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              hasPdf
                ? "border-pink-200 bg-pink-50 text-pink-900"
                : "border-gray-200 bg-gray-50 text-gray-600"
            }`}
          >
            <FileText className="mr-1 inline" size={14} />
            {hasPdf ? (
              <>
                Se adjuntará automáticamente:{" "}
                <strong>{pdfMeta.original_filename}</strong>
              </>
            ) : (
              <>
                Sin PDF adjunto — puede subirlo desde la tabla si desea incluirlo
                en el correo.
              </>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">
              Observaciones / causa raíz
            </label>
            <textarea
              name="observaciones"
              value={form.observaciones}
              onChange={updateField}
              required
              rows={4}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">
              Responsable — nombre
            </label>
            <input
              name="responsable_nombre"
              value={form.responsable_nombre}
              onChange={updateField}
              required
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <EmailsTagInput
            ref={emailsRef}
            id="plan-correos"
            label="Correos (opcional)"
            helpText='Opcional. Si agregas correos, deben ser @laliga.org.co. Presiona Enter, coma o "Agregar".'
            value={correos}
            onChange={setCorreos}
            disabled={saving}
            legacyInvalid={legacyInvalid}
            onRemoveLegacyInvalid={(email) =>
              setLegacyInvalid((list) => list.filter((x) => x !== email))
            }
          />

          <div>
            <label className="block text-sm font-medium text-gray-700">
              Fecha a cumplir el plan
            </label>
            <input
              type="date"
              name="fecha_cumplimiento"
              value={form.fecha_cumplimiento}
              onChange={updateField}
              required
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          {error ? <p className="text-sm text-red-600">{error}</p> : null}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            {isEdit ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleEditSave(false)}
                  className="rounded-lg border border-pink-300 bg-white px-4 py-2 text-sm font-medium text-pink-800 hover:bg-pink-50 disabled:opacity-60"
                >
                  {saving && saveMode === "edit" ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin" />
                      Guardando…
                    </span>
                  ) : (
                    "Guardar cambios"
                  )}
                </button>
                <button
                  type="button"
                  disabled={saving || !canResendFromModal}
                  title={
                    canResendFromModal
                      ? "Guardar cambios y enviar correo a los destinatarios"
                      : "Agrega al menos un correo @laliga.org.co para enviar"
                  }
                  onClick={() => handleEditSave(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-pink-600 px-4 py-2 text-sm font-medium text-white hover:bg-pink-700 disabled:opacity-60"
                >
                  {saving && saveMode === "edit-mail" ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Guardando y enviando…
                    </>
                  ) : (
                    "Guardar y reenviar correo"
                  )}
                </button>
              </>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-pink-600 px-4 py-2 text-sm font-medium text-white hover:bg-pink-700 disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Guardando…
                  </>
                ) : (
                  "Guardar plan de mejora"
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </ModalOverlay>
  );
}

export function correosFromPlan(plan) {
  if (plan?.correos?.length) {
    return parseStoredCorreos(plan.correos);
  }
  return parseStoredCorreos(plan?.responsable_correo);
}