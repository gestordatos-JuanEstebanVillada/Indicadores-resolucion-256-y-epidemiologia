import logoUrl from "./IMG/logo.svg?url";

export const APP_DOCUMENT_TITLE =
  "Indicadores - Fundación La Liga Ama Salvar Vidas";

/** Título y favicon institucional (dev + build de Vite). */
export function applyAppDocumentBranding() {
  document.title = APP_DOCUMENT_TITLE;

  const selectors =
    "link[rel='icon'], link[rel='shortcut icon'], link[rel='alternate icon']";
  let link = document.querySelector(selectors);

  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }

  link.type = "image/svg+xml";
  link.href = logoUrl;
}