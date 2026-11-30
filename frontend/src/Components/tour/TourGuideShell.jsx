import { useRef } from "react";

import TourMenuPopover from "./TourMenuPopover";
import TourTrigger from "./TourTrigger";

/** Agrupa switch + menú para anclaje, click-outside y posicionamiento. */
export default function TourGuideShell() {
  const shellRef = useRef(null);

  return (
    <div ref={shellRef} className="relative shrink-0">
      <TourTrigger />
      <TourMenuPopover shellRef={shellRef} />
    </div>
  );
}