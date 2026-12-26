import React from "react";
import { MessageSquareText } from "lucide-react";

import { extractoObservacion } from "../../utils/indicadorObservaciones";

export default function ObservacionMesButton({
  mesNombre,
  tieneTexto,
  texto,
  onClick,
  dataTour,
}) {
  const title = tieneTexto
    ? extractoObservacion(texto) || "Ver análisis guardado"
    : `Agregar análisis / observación de ${mesNombre}`;

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
      }}
      title={title}
      aria-label={title}
      data-tour={dataTour}
      className={`inline-flex items-center justify-center rounded-md border p-1.5 transition ${
        tieneTexto
          ? "border-amber-300 bg-amber-50 text-amber-600 hover:bg-amber-100"
          : "border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      }`}
    >
      <MessageSquareText size={16} strokeWidth={tieneTexto ? 2.2 : 1.8} />
      {tieneTexto ? (
        <span className="sr-only">Análisis guardado</span>
      ) : null}
    </button>
  );
}