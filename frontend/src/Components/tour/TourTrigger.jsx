import { HelpCircle } from "lucide-react";

import { useTour } from "../../context/TourContext";

export default function TourTrigger() {
  const { guideEnabled, toggleGuide, tourBusy } = useTour();

  return (
    <div
      data-tour="header-tour-trigger"
      className="inline-flex max-w-[9.5rem] items-center gap-1.5 rounded-lg border border-gray-200 bg-white py-1 pl-2 pr-1.5 shadow-sm sm:max-w-none sm:gap-2 sm:px-2 sm:py-1.5"
    >
      <HelpCircle
        size={15}
        className="shrink-0 text-[#E11D48]"
        aria-hidden
      />
      <span className="truncate text-xs font-semibold text-gray-700">Guía</span>
      <button
        type="button"
        role="switch"
        aria-checked={guideEnabled}
        aria-label="Activar documentación interactiva"
        disabled={tourBusy}
        onClick={(event) => {
          event.stopPropagation();
          toggleGuide(!guideEnabled);
        }}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out disabled:cursor-not-allowed disabled:opacity-50 ${
          guideEnabled ? "bg-[#E11D48]" : "bg-slate-300"
        }`}
      >
        <span
          aria-hidden
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
            guideEnabled ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}