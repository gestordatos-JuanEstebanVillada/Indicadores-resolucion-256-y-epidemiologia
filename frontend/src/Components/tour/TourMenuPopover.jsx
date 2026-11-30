import { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";

import { useTour } from "../../context/TourContext";

export default function TourMenuPopover({ shellRef }) {
  const {
    guideEnabled,
    menuOpen,
    chapters,
    tourBusy,
    startChapter,
    startFullTour,
    disableGuide,
  } = useTour();

  const panelRef = useRef(null);

  useEffect(() => {
    if (!menuOpen || tourBusy) {
      return undefined;
    }
    function onKeyDown(event) {
      if (event.key === "Escape") {
        disableGuide();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [disableGuide, menuOpen, tourBusy]);

  useEffect(() => {
    if (!menuOpen || tourBusy) {
      return undefined;
    }

    function onPointerDown(event) {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      const shell = shellRef?.current;
      const panel = panelRef.current;
      if (shell?.contains(target)) {
        return;
      }
      if (panel?.contains(target)) {
        return;
      }
      disableGuide();
    }

    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [disableGuide, menuOpen, shellRef, tourBusy]);

  if (!guideEnabled || !menuOpen || tourBusy) {
    return null;
  }

  return (
    <div
      ref={panelRef}
      data-tour-menu="popover"
      className="absolute right-0 z-[60] mt-2 flex w-[360px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5.5rem)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
      role="dialog"
      aria-label="Documentación interactiva"
    >
      <div
        className="flex shrink-0 items-start justify-between gap-3 px-4 py-3"
        style={{ backgroundColor: "#141E3C" }}
      >
        <div className="min-w-0 pr-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/90">
            Documentación interactiva
          </p>
          <p className="mt-0.5 text-xs text-white/70">
            Elige qué parte de la app deseas explorar
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[#E11D48] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
          Activo
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <button
            type="button"
            onClick={startFullTour}
            className="w-full rounded-xl border border-pink-200 bg-pink-50 p-3 text-left transition hover:border-pink-300 hover:bg-pink-100/80"
          >
            <div className="flex items-start gap-2">
              <Sparkles size={18} className="mt-0.5 shrink-0 text-[#E11D48]" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">
                  ★ Recorrido completo (paso a paso)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  Recorrido guiado de principio a fin según su rol y módulos.
                </p>
              </div>
            </div>
          </button>

          <ol className="space-y-2">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <button
                  type="button"
                  onClick={() => startChapter(chapter.id)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-3 py-2.5 text-left transition hover:border-pink-200 hover:bg-white"
                >
                  <p className="text-sm font-semibold text-gray-900">
                    <span className="text-[#E11D48]">{chapter.number}.</span>{" "}
                    {chapter.title}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-600">
                    {chapter.description}
                  </p>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-gray-100 bg-gray-50 px-4 py-3">
        <p className="text-[11px] text-gray-500">
          Apaga el switch para ocultar la guía
        </p>
        <button
          type="button"
          onClick={disableGuide}
          className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
        >
          Desactivar
        </button>
      </div>
    </div>
  );
}