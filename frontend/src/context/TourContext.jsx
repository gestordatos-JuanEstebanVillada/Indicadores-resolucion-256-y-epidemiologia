import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import {
  TOUR_MOUNT_MS,
  buildStepsForChapter,
  getChapterById,
  getFullTourChapterSequence,
  getTourChapterCatalog,
} from "../utils/tourChapters";
import { registerTourAbortHandler } from "../utils/tourAbortBridge";
import { forceCleanDriverDom } from "../utils/tourDomCleanup";
import { isSafeTourPath, resolveModuleCode } from "../utils/tourActiveModulo";
import {
  EMPTY_MODULE_TOAST,
  formPathForModulo,
  primaryModuloCanEdit,
  waitForIndicadoresListReady,
} from "../utils/tourModuleGuards";
import {
  closeVistaPreviaModal,
  closeVistaPreviaModalAndWait,
} from "../utils/tourPreviewModal";
import {
  bumpTourSession,
  getTourSessionId,
  isSessionStale,
} from "../utils/tourSession";
import {
  TOUR_ELEMENT_TIMEOUT_MS,
  destroyActiveTour,
  filterVisibleTourSteps,
  isClosingRef,
  isTourRunning,
  runInteractiveTourAsync,
  sleep,
  waitForElement,
} from "../utils/runInteractiveTour";

const TourContext = createContext(null);

const GRAFICOS_SELECTOR = '[data-tour="graficos-select-indicador"]';
const ABORT_TOAST =
  "La guía interactiva se desactivó porque esta sección no estaba disponible.";

const CHAPTER_READY_SELECTORS = {
  "panoramic-full-tour": '[data-tour="header-welcome"]',
  "modulos-creacion": '[data-tour="form-header"]',
  diligenciamiento: '[data-tour="indicadores-search"]',
  "vista-previa": '[data-tour="indicador-btn-vista-previa"]',
  graficos: GRAFICOS_SELECTOR,
  "planes-mejora": '[data-tour="planes-header"]',
  "gestion-usuarios": '[data-tour="accesos-header"]',
  "modulos-catalog": '[data-tour="modulos-header"]',
  auditoria: '[data-tour="auditoria-header"]',
  dashboard: '[data-tour="header-welcome"]',
};

async function driveSteps(steps, tourOptions = {}) {
  if (!steps?.length) {
    return { aborted: false, completed: false };
  }
  try {
    return await runInteractiveTourAsync(steps, tourOptions);
  } catch (err) {
    tourOptions.onFatalError?.(err);
    return { aborted: true, completed: false };
  }
}

export function TourProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [guideEnabled, setGuideEnabled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tourBusy, setTourBusy] = useState(false);
  const cancelRef = useRef(false);
  const tourSessionIdRef = useRef(getTourSessionId());

  const abortAndResetTour = useCallback((motivoError = null) => {
    try {
      tourSessionIdRef.current = bumpTourSession();
      cancelRef.current = true;
      isClosingRef.current = true;
      closeVistaPreviaModal();
      destroyActiveTour();
      forceCleanDriverDom();
      setTourBusy(false);
      setMenuOpen(false);
      setGuideEnabled(false);
      if (motivoError != null) {
        toast(ABORT_TOAST);
      }
    } catch {
      forceCleanDriverDom();
      setGuideEnabled(false);
      setTourBusy(false);
    }
  }, []);

  useEffect(() => {
    registerTourAbortHandler(abortAndResetTour);
    return () => registerTourAbortHandler(null);
  }, [abortAndResetTour]);

  const onFatalError = useCallback(
    (err) => {
      abortAndResetTour(err ?? new Error("Tour error"));
    },
    [abortAndResetTour]
  );

  const finishTourSuccess = useCallback(() => {
    cancelRef.current = true;
    tourSessionIdRef.current = bumpTourSession();
    closeVistaPreviaModal();
    destroyActiveTour();
    setTourBusy(false);
    setMenuOpen(false);
    setGuideEnabled(false);
    toast.success("¡Recorrido interactivo finalizado!");
  }, []);

  const abortTourInteraction = useCallback(() => {
    abortAndResetTour(null);
  }, [abortAndResetTour]);

  const openGuideMenu = useCallback(() => {
    setGuideEnabled(true);
    setMenuOpen(true);
  }, []);

  const disableGuide = useCallback(() => {
    abortTourInteraction();
  }, [abortTourInteraction]);

  const toggleGuide = useCallback(
    (next) => {
      if (next) {
        cancelRef.current = false;
        isClosingRef.current = false;
        tourSessionIdRef.current = bumpTourSession();
        openGuideMenu();
        return;
      }
      disableGuide();
    },
    [disableGuide, openGuideMenu]
  );

  const waitForChapterAnchor = useCallback(
    async (chapterId, sessionId) => {
      const selector = CHAPTER_READY_SELECTORS[chapterId];
      if (!selector || isSessionStale(sessionId)) {
        return;
      }
      try {
        await waitForElement(selector, TOUR_ELEMENT_TIMEOUT_MS, sessionId);
      } catch (err) {
        if (!isSessionStale(sessionId)) {
          throw err;
        }
      }
    },
    []
  );

  const maybeRedirectEmptyIndicadores = useCallback(
    async (pathname, sessionId) => {
      const listState = await waitForIndicadoresListReady(4000);
      if (isSessionStale(sessionId)) {
        return null;
      }
      if (listState === "empty" && primaryModuloCanEdit(pathname)) {
        const formPath = formPathForModulo(pathname);
        if (formPath && isSafeTourPath(formPath)) {
          toast(EMPTY_MODULE_TOAST);
          navigate(formPath);
          await sleep(TOUR_MOUNT_MS);
          return "modulos-creacion";
        }
      }
      return null;
    },
    [navigate]
  );

  const resolveChapterRouteAndSteps = useCallback(
    async (chapterId, sessionId) => {
      if (isSessionStale(sessionId)) {
        return null;
      }

      await closeVistaPreviaModalAndWait(200);

      let pathname = location.pathname;
      const meta = getChapterById(chapterId, pathname);
      if (!meta?.path || !isSafeTourPath(meta.path)) {
        throw new Error("Ruta de capítulo no disponible");
      }

      if (!resolveModuleCode(pathname) && chapterId !== "panoramic-full-tour") {
        const codigo = resolveModuleCode(meta.path);
        if (!codigo && chapterId !== "planes-mejora") {
          throw new Error("Módulo no definido para el tour");
        }
      }

      let chapterKey = chapterId;

      navigate(meta.path);
      await sleep(TOUR_MOUNT_MS);
      pathname =
        typeof window !== "undefined"
          ? window.location.pathname
          : location.pathname;

      if (isSessionStale(sessionId)) {
        return null;
      }

      await waitForChapterAnchor(chapterKey, sessionId);

      if (chapterId === "diligenciamiento") {
        const redirected = await maybeRedirectEmptyIndicadores(
          pathname,
          sessionId
        );
        if (redirected) {
          chapterKey = redirected;
        }
      }

      if (chapterId === "vista-previa") {
        const listState = await waitForIndicadoresListReady(4000);
        if (isSessionStale(sessionId)) {
          return null;
        }
        if (listState === "empty") {
          const redirected = await maybeRedirectEmptyIndicadores(
            pathname,
            sessionId
          );
          if (redirected) {
            chapterKey = redirected;
          } else {
            return { steps: [] };
          }
        } else {
          try {
            await waitForElement(
              CHAPTER_READY_SELECTORS["vista-previa"],
              TOUR_ELEMENT_TIMEOUT_MS,
              sessionId
            );
          } catch (err) {
            throw err;
          }
        }
      }

      if (chapterId === "graficos") {
        try {
          await waitForElement(
            GRAFICOS_SELECTOR,
            TOUR_ELEMENT_TIMEOUT_MS,
            sessionId
          );
        } catch {
          /* continuar si hay pasos visibles */
        }
      }

      const rawSteps = buildStepsForChapter(chapterKey, pathname);
      const visibleSteps = filterVisibleTourSteps(rawSteps);
      return { steps: visibleSteps };
    },
    [location.pathname, maybeRedirectEmptyIndicadores, navigate, waitForChapterAnchor]
  );

  const runSingleChapter = useCallback(
    async (chapterId, runOptions = {}) => {
      const sessionId = runOptions.sessionId ?? tourSessionIdRef.current;
      const isFinalChapter = runOptions.isFinalChapter ?? true;
      const inSequence = runOptions.inSequence ?? false;

      const meta = getChapterById(chapterId, location.pathname);
      if (!meta) {
        return { ok: false };
      }

      if (isSessionStale(sessionId)) {
        return { ok: false };
      }

      cancelRef.current = false;
      isClosingRef.current = false;
      setTourBusy(true);
      setMenuOpen(false);
      closeVistaPreviaModal();
      destroyActiveTour();

      const continueOnDone = inSequence && !isFinalChapter;

      try {
        const resolved = await resolveChapterRouteAndSteps(chapterId, sessionId);
        if (isSessionStale(sessionId) || cancelRef.current) {
          return { ok: false };
        }
        if (!resolved?.steps?.length) {
          throw new Error("Elemento no encontrado");
        }

        if (meta.afterPath && chapterId === "gestion-usuarios") {
          const mainResult = await driveSteps(resolved.steps, {
            continueOnDone: true,
            onUserAbort: abortTourInteraction,
            onLastStepFinish: finishTourSuccess,
            onFatalError,
            onChapterComplete: async () => {
              await closeVistaPreviaModalAndWait(200);
            },
          });
          if (mainResult?.aborted || isSessionStale(sessionId)) {
            return { ok: false };
          }

          await closeVistaPreviaModalAndWait(200);
          if (meta.afterPath && isSafeTourPath(meta.afterPath)) {
            navigate(meta.afterPath);
            await sleep(TOUR_MOUNT_MS);
            await waitForChapterAnchor(
              meta.afterChapterId || "modulos-catalog",
              sessionId
            );
          }

          const afterSteps = filterVisibleTourSteps(
            buildStepsForChapter(
              meta.afterChapterId || "modulos-catalog",
              location.pathname
            )
          );
          if (afterSteps.length && !isSessionStale(sessionId)) {
            await driveSteps(afterSteps, {
              onUserAbort: abortTourInteraction,
              onLastStepFinish: isFinalChapter ? finishTourSuccess : undefined,
              continueOnDone: false,
              onFatalError,
            });
          }
          return { ok: true, completed: true };
        }

        const result = await driveSteps(resolved.steps, {
          continueOnDone,
          onUserAbort: abortTourInteraction,
          onChapterComplete: async () => {
            await closeVistaPreviaModalAndWait(200);
          },
          onLastStepFinish: isFinalChapter ? finishTourSuccess : undefined,
          onFatalError,
        });

        if (result?.aborted || isSessionStale(sessionId)) {
          return { ok: false };
        }

        if (result?.completed && continueOnDone) {
          await closeVistaPreviaModalAndWait(200);
          return { ok: true, completed: true, continue: true };
        }

        return { ok: true, completed: Boolean(result?.completed) };
      } catch (err) {
        abortAndResetTour(err);
        return { ok: false };
      } finally {
        if (!isSessionStale(sessionId)) {
          closeVistaPreviaModal();
          forceCleanDriverDom();
        }
        setTourBusy(false);
        if (
          !cancelRef.current &&
          guideEnabled &&
          !isSessionStale(sessionId) &&
          !inSequence
        ) {
          setMenuOpen(true);
        }
      }
    },
    [
      abortAndResetTour,
      abortTourInteraction,
      finishTourSuccess,
      guideEnabled,
      location.pathname,
      navigate,
      onFatalError,
      resolveChapterRouteAndSteps,
      waitForChapterAnchor,
    ]
  );

  const startChapter = useCallback(
    (chapterId) => {
      const sessionId = bumpTourSession();
      tourSessionIdRef.current = sessionId;
      try {
        runSingleChapter(chapterId, {
          sessionId,
          isFinalChapter: true,
          inSequence: false,
        });
      } catch (err) {
        abortAndResetTour(err);
      }
    },
    [abortAndResetTour, runSingleChapter]
  );

  const startFullTour = useCallback(async () => {
    const sessionId = bumpTourSession();
    tourSessionIdRef.current = sessionId;
    cancelRef.current = false;
    isClosingRef.current = false;
    setTourBusy(true);
    setMenuOpen(false);
    closeVistaPreviaModal();
    destroyActiveTour();

    const sequence = getFullTourChapterSequence(location.pathname);

    try {
      for (let i = 0; i < sequence.length; i += 1) {
        if (isSessionStale(sessionId) || cancelRef.current) {
          break;
        }

        const chapterId = sequence[i];
        const isFinal = i === sequence.length - 1;

        const outcome = await runSingleChapter(chapterId, {
          sessionId,
          isFinalChapter: isFinal,
          inSequence: sequence.length > 1,
        });

        if (!outcome?.ok) {
          if (!cancelRef.current) {
            abortAndResetTour(new Error("Recorrido interrumpido"));
          }
          break;
        }

        if (!isFinal && outcome?.continue) {
          await closeVistaPreviaModalAndWait(200);
          await sleep(TOUR_MOUNT_MS);
        }
      }
    } catch (err) {
      abortAndResetTour(err);
    } finally {
      setTourBusy(false);
    }
  }, [abortAndResetTour, location.pathname, runSingleChapter]);

  const chapters = useMemo(
    () =>
      getTourChapterCatalog(location.pathname).filter(
        (ch) => ch.id !== "panoramic-full-tour"
      ),
    [location.pathname]
  );

  const value = useMemo(
    () => ({
      guideEnabled,
      menuOpen,
      tourBusy,
      chapters,
      toggleGuide,
      disableGuide,
      startChapter,
      startFullTour,
      isTourRunning,
      abortAndResetTour,
    }),
    [
      abortAndResetTour,
      chapters,
      disableGuide,
      guideEnabled,
      menuOpen,
      startChapter,
      startFullTour,
      tourBusy,
      toggleGuide,
    ]
  );

  return (
    <TourContext.Provider value={value}>{children}</TourContext.Provider>
  );
}

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) {
    throw new Error("useTour debe utilizar TourProvider");
  }
  return ctx;
}