import {
  canAccessAuditoria,
  canAccessGestionAccesos,
  canAccessGestionModulos,
  canMutateModulo,
  canViewModulo,
  esAdminGlobal,
  esAdministradorArea,
  permiteEdicion,
} from "./authRoles";
import {
  buildAuditoriaChapterSteps,
  buildDashboardChapterSteps,
  buildFormularioChapterSteps,
  buildGestionAccesosChapterSteps,
  buildGestionModulosChapterSteps,
  buildGraficosChapterSteps,
  buildIndicadoresFocusSteps,
  buildPanoramicTourSteps,
  buildPlanesFocusSteps,
  buildVistaPreviaChapterSteps,
} from "./tourConfig";
import {
  getActiveModuloCodigo,
  isSafeTourPath,
  moduloTourBasePath,
  resolveModuleCode,
} from "./tourActiveModulo";

export const TOUR_MOUNT_MS = 350;

/** @deprecated Use getActiveModuloCodigo(pathname) */
export function getPrimaryModuloCodigo(pathname) {
  return getActiveModuloCodigo(pathname);
}

function hasAssignedModules() {
  return esAdminGlobal() || getActiveModuloCodigo() !== null;
}

/**
 * Catálogo de capítulos para el menú flotante (filtrado por rol).
 * @param {string} [pathname]
 */
export function getTourChapterCatalog(pathname) {
  const codigo = resolveModuleCode(pathname);
  const canEditMod = codigo ? canMutateModulo(codigo) : esAdminGlobal();
  const chapters = [];

  chapters.push({
    id: "dashboard",
    number: 1,
    title: "Panel general y notificaciones",
    description:
      "Saludo, rol, KPIs, gráficas del panel, menú lateral y campana de alertas.",
    path: "/app",
  });

  if (hasAssignedModules() && codigo) {
    chapters.push({
      id: "modulos-creacion",
      number: 2,
      title: "Formulario de indicadores",
      description:
        "Nombre, meta, fórmula, observatorio, captura mensual y guardado.",
      path: moduloTourBasePath(codigo, "formulario"),
    });

    chapters.push({
      id: "diligenciamiento",
      number: 3,
      title: "Listado de indicadores",
      description: "Buscador, edición y continuidad desde un mes.",
      path: moduloTourBasePath(codigo, "indicadores"),
    });

    chapters.push({
      id: "vista-previa",
      number: 4,
      title: "Vista previa y Requiere plan",
      description:
        "Histórico unificado en modal y switch de planes de mejora.",
      path: moduloTourBasePath(codigo, "indicadores"),
    });

    chapters.push({
      id: "graficos",
      number: 5,
      title: "Gráficos analíticos",
      description:
        "Selector de indicador, comportamiento frente a la meta y volumen mensual.",
      path: moduloTourBasePath(codigo, "graficos"),
    });

    chapters.push({
      id: "planes-mejora",
      number: 6,
      title: "Planes de mejora",
      description:
        "Gestión de acciones correctivas cuando un mes incumple la meta.",
      path: "/app/planes-mejora",
    });
  }

  if (canAccessGestionAccesos()) {
    const gestionChapter = {
      id: "gestion-usuarios",
      number: chapters.length + 1,
      title: "Gestión de usuarios y accesos",
      description: esAdministradorArea()
        ? "Asigne EDITOR o LECTOR solo en módulos de su área."
        : "Búsqueda, asignación de módulos y permisos.",
      path: "/app/gestion-accesos",
    };
    if (canAccessGestionModulos()) {
      gestionChapter.afterPath = "/app/gestion-modulos";
      gestionChapter.afterChapterId = "modulos-catalog";
    }
    chapters.push(gestionChapter);
  }

  if (canAccessAuditoria()) {
    chapters.push({
      id: "auditoria",
      number: chapters.length + 1,
      title: "Trazabilidad y auditoría",
      description: esAdministradorArea()
        ? "Historial de cambios en los módulos asignados a su área."
        : "Auditoría completa del sistema.",
      path: "/app/auditoria",
    });
  }

  return chapters.map((ch, index) => ({ ...ch, number: index + 1 }));
}

/** Secuencia del recorrido completo (sin rutas inválidas). */
export function getFullTourChapterSequence(pathname) {
  const catalog = getTourChapterCatalog(pathname);
  const ordered = [
    "panoramic-full-tour",
    "modulos-creacion",
    "diligenciamiento",
    "vista-previa",
    "graficos",
    "planes-mejora",
  ];
  return ordered.filter((id) => {
    if (id === "panoramic-full-tour") {
      return true;
    }
    const ch = catalog.find((c) => c.id === id);
    return Boolean(ch?.path && isSafeTourPath(ch.path));
  });
}

export function buildStepsForChapter(chapterId, pathname) {
  const codigo = resolveModuleCode(pathname);
  const canEditMod = codigo ? canMutateModulo(codigo) : false;

  switch (chapterId) {
    case "dashboard":
      return buildDashboardChapterSteps();
    case "panoramic-full-tour":
      return buildPanoramicTourSteps();
    case "modulos-creacion":
      return buildFormularioChapterSteps(canEditMod || esAdminGlobal());
    case "diligenciamiento":
      return codigo ? buildIndicadoresFocusSteps(codigo, canEditMod) : [];
    case "vista-previa":
      return buildVistaPreviaChapterSteps(canEditMod);
    case "graficos":
      return buildGraficosChapterSteps(canEditMod);
    case "planes-mejora":
      return buildPlanesFocusSteps(permiteEdicion());
    case "gestion-usuarios":
      return buildGestionAccesosChapterSteps();
    case "modulos-catalog":
      return buildGestionModulosChapterSteps();
    case "auditoria":
      return buildAuditoriaChapterSteps();
    default:
      return [];
  }
}

export function getChapterById(chapterId, pathname) {
  if (chapterId === "panoramic-full-tour") {
    return {
      id: "panoramic-full-tour",
      title: "Recorrido completo",
      path: "/app",
    };
  }
  return getTourChapterCatalog(pathname).find((c) => c.id === chapterId) || null;
}

export function userCanTourModulo(codigo) {
  if (!codigo) {
    return false;
  }
  return canViewModulo(codigo) || esAdminGlobal();
}