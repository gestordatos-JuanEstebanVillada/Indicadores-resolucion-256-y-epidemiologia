import {
  canAccessAuditoria,
  canAccessGestionAccesos,
  canAccessGestionModulos,
  canMutateModulo,
  esAdminGlobal,
  esAdministradorArea,
  getNombreRol,
  permiteEdicion,
} from "./authRoles";

function pop(title, description, side = "bottom") {
  return { title, description, side, align: "start" };
}

function step(selector, title, description, side, extras = {}) {
  const { tourMeta, ...popoverExtras } = extras;
  return {
    element: selector,
    popover: { ...pop(title, description, side), ...popoverExtras },
    ...(tourMeta ? { tourMeta } : {}),
  };
}

export function resolveModuloFromPath(pathname) {
  const match = pathname.match(/^\/app\/([^/]+)\/(formulario|indicadores|graficos)/i);
  if (!match) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]).toUpperCase();
  } catch {
    return match[1].toUpperCase();
  }
}

export function resolveTourView(pathname = "") {
  const path = pathname.replace(/\/$/, "") || "/app";
  if (path === "/app") {
    return "dashboard";
  }
  if (path.includes("/formulario")) {
    return "formulario";
  }
  if (path.includes("/indicadores")) {
    return "indicadores";
  }
  if (path.includes("/graficos")) {
    return "graficos";
  }
  if (path.includes("planes-mejora")) {
    return "planes-mejora";
  }
  if (path.includes("gestion-accesos")) {
    return "gestion-accesos";
  }
  if (path.includes("gestion-modulos")) {
    return "gestion-modulos";
  }
  if (path.includes("auditoria")) {
    return "auditoria";
  }
  return "generic";
}

function roleIntro() {
  const rol = getNombreRol();
  if (esAdminGlobal()) {
    return `Su perfil es ${rol || "Administrador global"}: puede administrar catálogo, accesos y auditoría en todo el sistema.`;
  }
  if (esAdministradorArea()) {
    return `Su perfil es ${rol || "Administrador de área"}: la gestión de accesos y auditoría aplica solo a los módulos asignados.`;
  }
  return `Su perfil es ${rol || "Usuario"}: consulte y opere los módulos que tiene asignados.`;
}

function sidebarSteps() {
  const steps = [
    step(
      '[data-tour="sidebar-dashboard"]',
      "Panel general",
      "Acceda al resumen ejecutivo con KPIs, gráficos y directorio de indicadores.",
      "right"
    ),
    step(
      '[data-tour="sidebar-modulos"]',
      "Módulos asignados",
      "Aquí aparecen los módulos habilitados para su cuenta. Expanda cada uno para ir a Formulario, Indicadores o Gráficos.",
      "right"
    ),
  ];

  if (canAccessGestionAccesos()) {
    steps.push(
      step(
        '[data-tour="sidebar-gestion-accesos"]',
        "Gestión de accesos",
        esAdministradorArea()
          ? "Asigne usuarios y permisos EDITOR / LECTOR únicamente en sus módulos anclados."
          : "Administre usuarios, jerarquías y permisos EDITOR / LECTOR en todos los módulos.",
        "right"
      )
    );
  }

  if (canAccessGestionModulos()) {
    steps.push(
      step(
        '[data-tour="sidebar-gestion-modulos"]',
        "Gestión de módulos",
        "Cree y edite módulos del catálogo institucional (código, nombre e icono).",
        "right"
      )
    );
  }

  if (canAccessAuditoria()) {
    steps.push(
      step(
        '[data-tour="sidebar-auditoria"]',
        "Auditoría",
        esAdministradorArea()
          ? "Consulte el historial de acciones en los módulos de su área."
          : "Revise el registro completo de acciones del sistema.",
        "right"
      )
    );
  }

  steps.push(
    step(
      '[data-tour="sidebar-logout"]',
      "Cerrar sesión",
      "Finalice su sesión de forma segura al terminar el trabajo.",
      "right"
    )
  );

  return steps;
}

function headerSteps() {
  return [
    step(
      '[data-tour="header-welcome"]',
      "Encabezado y saludo",
      `${roleIntro()} El saludo muestra su nombre para confirmar la sesión activa.`,
      "bottom"
    ),
    step(
      '[data-tour="header-user-role"]',
      "Rol activo en el sistema",
      "Identifique si opera como ADMINISTRADOR_GLOBAL, ADMINISTRADOR_AREA o USUARIO. El alcance de menús y permisos depende de este rol.",
      "bottom"
    ),
    step(
      '[data-tour="header-notifications"]',
      "Alertas de cumplimiento",
      "Revise incumplimientos de meta y acceda rápidamente a gráficos o planes de mejora.",
      "left"
    ),
  ];
}

function dashboardSteps() {
  return [
    ...headerSteps(),
  step(
    '[data-tour="dashboard-header"]',
    "Panel general",
    "Vista ejecutiva consolidada según el módulo seleccionado.",
    "bottom"
  ),
  step(
    '[data-tour="dashboard-modulo-filter"]',
    "Filtro de módulo",
    esAdminGlobal()
      ? "Cambie entre todos los módulos o uno específico para ajustar KPIs y gráficas."
      : "Seleccione entre los módulos que tiene asignados.",
    "bottom"
  ),
  step(
    '[data-tour="dashboard-kpis"]',
    "Tarjetas de resumen (KPIs)",
    "Consolidado de cumplimiento global, total de indicadores vigentes y alertas activas que requieren atención.",
    "top"
  ),
  step(
    '[data-tour="dashboard-charts"]',
    "Gráficas generales del dashboard",
    "Visualización comparativa del desempeño institucional por módulo y evolución mensual de incumplimientos.",
    "top"
  ),
  step(
    '[data-tour="dashboard-directory"]',
    "Directorio / accesos rápidos",
    "Consulte indicadores por nombre y salte directamente a los módulos habilitados para su cuenta.",
    "top"
  ),
  ...sidebarSteps(),
  ];
}

function indicadoresSteps(moduloCodigo, canEdit) {
  const steps = [
    ...headerSteps(),
    step(
      '[data-tour="indicadores-header"]',
      "Listado de indicadores",
      canEdit
        ? "Administre versiones vigentes: edite metadatos, abra vista previa o cree continuidad desde un mes."
        : "Modo consulta: visualice versiones, años y resultados sin modificar datos.",
      "bottom"
    ),
    step(
      '[data-tour="indicadores-search"]',
      "Buscar",
      "Filtre por nombre de indicador, fórmula, meta, año o vigencia.",
      "bottom"
    ),
    step(
      '[data-tour="indicadores-table"]',
      "Tabla de indicadores",
      "Cada fila representa una versión. Use el selector de año en la primera fila del grupo para cambiar el periodo consultado.",
      "top"
    ),
  ];

  if (canEdit) {
    steps.push(
      step(
        '[data-tour="indicadores-edit-actions"]',
        "Acciones de edición",
        "Edite la versión actual o cree una nueva vigencia desde un mes con datos actualizados.",
        "left"
      ),
      step(
        '[data-tour="sidebar-modulo-formulario"]',
        "Nuevo indicador",
        "Desde el menú lateral, abra Formulario del módulo para registrar un indicador nuevo con captura mensual.",
        "right"
      )
    );
  }

  steps.push(
    step(
      '[data-tour="indicadores-requiere-plan"]',
      "Requiere plan / incumplimiento",
      canEdit
        ? "Abra la vista previa: allí verá el switch «Requiere plan» y la alerta de incumplimiento por mes."
        : "Abra la vista previa para consultar incumplimientos y el estado del plan en modo lectura.",
      "left"
    ),
    ...sidebarSteps()
  );

  return steps;
}

function formularioSteps(canEdit) {
  const steps = [
    ...headerSteps(),
    step(
      '[data-tour="form-header"]',
      "Formulario de indicadores",
      canEdit
        ? "Registre o actualice un indicador de forma manual, mes a mes."
        : "Vista de consulta del formulario; su perfil no permite guardar cambios.",
      "bottom"
    ),
    step(
      '[data-tour="form-year"]',
      "Año de vigencia",
      "Seleccione el año al que aplican los datos capturados.",
      "bottom"
    ),
    step(
      '[data-tour="form-indicador-info"]',
      "Información del indicador",
      "Nombre, meta institucional (operador, valor, % y × 100/× 1000), fórmula y observatorio.",
      "bottom"
    ),
    step(
      '[data-tour="form-meta"]',
      "Meta institucional",
      "Defina operador, valor, % , multiplicador (× 100 / × 1000) y decimales (0 a 4, por defecto 1) del resultado.",
      "right"
    ),
    step(
      '[data-tour="form-monthly-table"]',
      "Captura mensual",
      canEdit
        ? "Ingrese numerador y denominador; el valor del indicador se calcula automáticamente según la fórmula."
        : "Revise numerador, denominador y resultado calculado por mes.",
      "top"
    ),
    step(
      '[data-tour="form-actions"]',
      "Guardar",
      canEdit
        ? "Al guardar, se crea el indicador y regresará a la lista del módulo."
        : "En modo lectura este control no está disponible.",
      "top"
    ),
    ...sidebarSteps(),
  ];

  return steps;
}

function graficosSteps(canEdit) {
  return [
    ...headerSteps(),
    step(
      '[data-tour="graficos-header"]',
      "Gráficos del módulo",
      canEdit
        ? "Analice tendencias y compare cumplimiento; úselo junto con la edición de indicadores."
        : "Consulte tendencias y cumplimiento en modo solo lectura.",
      "bottom"
    ),
    step(
      '[data-tour="graficos-filters"]',
      "Filtros",
      "Ajuste año e indicador para focalizar la visualización.",
      "bottom"
    ),
    step(
      '[data-tour="graficos-chart"]',
      "Visualización",
      "Gráficas interactivas según los datos consolidados del módulo.",
      "top"
    ),
    ...sidebarSteps(),
  ];
}

function gestionAccesosSteps() {
  return [
    ...headerSteps(),
    step(
      '[data-tour="accesos-header"]',
      "Gestión de accesos",
      esAdministradorArea()
        ? "Gestione accesos solo dentro de los módulos de su área."
        : "Administre de forma centralizada quién puede leer o editar cada módulo.",
      "bottom"
    ),
    step(
      '[data-tour="accesos-search"]',
      "Buscar usuarios",
      "Filtre por nombre o login institucional.",
      "bottom"
    ),
    step(
      '[data-tour="accesos-assign"]',
      "Asignar acceso",
      "Vincule usuarios del directorio activo y defina jerarquía y módulos.",
      "bottom"
    ),
    step(
      '[data-tour="accesos-modulos-toggle"]',
      "Permisos EDITOR / LECTOR",
      "Por cada módulo, elija si el usuario edita datos o solo consulta.",
      "top"
    ),
    step(
      '[data-tour="accesos-list"]',
      "Usuarios con acceso",
      "Edite permisos existentes o revoque el acceso al portal.",
      "top"
    ),
    ...sidebarSteps(),
  ];
}

function gestionModulosSteps() {
  return [
    ...headerSteps(),
    step(
      '[data-tour="modulos-header"]',
      "Catálogo de módulos",
      "Cree módulos nuevos y mantenga nombre, icono y código alineados con el catálogo Oracle.",
      "bottom"
    ),
    step(
      '[data-tour="modulos-create"]',
      "Crear módulo",
      "Registre un módulo institucional que luego aparecerá en el menú lateral.",
      "bottom"
    ),
    step(
      '[data-tour="modulos-list"]',
      "Módulos existentes",
      "Edite metadatos, consulte usuarios vinculados o desactive módulos obsoletos.",
      "top"
    ),
    ...sidebarSteps(),
  ];
}

function auditoriaSteps() {
  return [
    ...headerSteps(),
    step(
      '[data-tour="auditoria-header"]',
      "Auditoría",
      esAdministradorArea()
        ? "Trazabilidad de acciones en sus módulos asignados y eventos de usuarios de su área."
        : "Historial global de acciones: quién hizo qué, cuándo y en qué módulo.",
      "bottom"
    ),
    step(
      '[data-tour="auditoria-filters"]',
      "Filtros",
      "Acote por módulo, usuario o texto libre en el detalle del evento.",
      "bottom"
    ),
    step(
      '[data-tour="auditoria-table"]',
      "Registros",
      "Tabla paginada con acciones de indicadores, planes, usuarios y más.",
      "top"
    ),
    ...sidebarSteps(),
  ];
}

function planesMejoraSteps(canEdit) {
  return [
    ...headerSteps(),
    step(
      '[data-tour="planes-header"]',
      "Planes de mejora",
      "Seguimiento de planes vinculados a meses que incumplen la meta institucional.",
      "bottom"
    ),
    step(
      '[data-tour="planes-filters"]',
      "Filtros",
      "Busque por indicador, módulo o estado del plan.",
      "bottom"
    ),
    step(
      '[data-tour="planes-table"]',
      "Listado de planes",
      canEdit
        ? "Registre acciones correctivas y haga seguimiento al cumplimiento."
        : "Consulte el estado de los planes asignados a su alcance.",
      "top"
    ),
    ...sidebarSteps(),
  ];
}

/**
 * @param {{ pathname: string }} ctx
 * @returns {import('driver.js').DriveStep[]}
 */
export function buildTourStepsForRoute({ pathname }) {
  const view = resolveTourView(pathname);
  const modulo = resolveModuloFromPath(pathname);
  const canEdit = modulo ? canMutateModulo(modulo) : permiteEdicionFallback(view);

  switch (view) {
    case "dashboard":
      return dashboardSteps();
    case "indicadores":
      return indicadoresSteps(modulo, canEdit);
    case "formulario":
      return formularioSteps(canEdit);
    case "graficos":
      return graficosSteps(canEdit);
    case "gestion-accesos":
      return canAccessGestionAccesos() ? gestionAccesosSteps() : sidebarSteps();
    case "gestion-modulos":
      return canAccessGestionModulos() ? gestionModulosSteps() : sidebarSteps();
    case "auditoria":
      return canAccessAuditoria() ? auditoriaSteps() : sidebarSteps();
    case "planes-mejora":
      return planesMejoraSteps(permiteEdicion());
    default:
      return [...headerSteps(), ...sidebarSteps()];
  }
}

function permiteEdicionFallback(view) {
  if (view === "planes-mejora") {
    return permiteEdicion();
  }
  return esAdminGlobal();
}

function formularioFocusSteps(canEdit) {
  return [
    step(
      '[data-tour="form-header"]',
      "Formulario de indicadores",
      canEdit
        ? "Creación y edición manual de indicadores con captura mensual integrada."
        : "Vista de consulta del formulario; su perfil no permite guardar cambios.",
      "bottom"
    ),
    step(
      '[data-tour="form-year"]',
      "Vigencia / año",
      "Seleccione el periodo anual al que pertenecen los datos capturados.",
      "bottom"
    ),
    step(
      '[data-tour="form-nombre"]',
      "Nombre del indicador",
      "Redacte el título oficial del indicador que medirá en este módulo.",
      "bottom"
    ),
    step(
      '[data-tour="form-meta-operador"]',
      "Meta: operador",
      "Elija el operador institucional (>=, <=, >, <, =) con el que se evaluará el cumplimiento.",
      "right"
    ),
    step(
      '[data-tour="form-meta-valor"]',
      "Meta: valor numérico",
      "Ingrese el umbral de cumplimiento esperado (por ejemplo 80, 10 u 0,3).",
      "right"
    ),
    step(
      '[data-tour="form-meta-porcentaje"]',
      "Meta: ¿es porcentaje?",
      "Active el switch si el indicador se interpreta como porcentaje; desactivado, el resultado se muestra como valor numérico sin %.",
      "left"
    ),
    step(
      '[data-tour="form-multiplicador"]',
      "Meta: multiplicador",
      "Elija × 100 (por defecto) o × 1000 para calcular (numerador ÷ denominador) antes de comparar contra la meta.",
      "left"
    ),
    step(
      '[data-tour="form-decimales"]',
      "Meta: decimales",
      "Elija cuántos decimales mostrar en el resultado (0 a 4; por defecto 1). El cumplimiento de la meta se evalúa con el valor exacto.",
      "left"
    ),
    step(
      '[data-tour="form-formula"]',
      "Fórmula de cálculo",
      "Documente la expresión del numerador y denominador que usará el sistema.",
      "top"
    ),
    step(
      '[data-tour="form-observatorio"]',
      "Observatorio / fuente de referencia",
      "Registre norma, resolución o tendencia histórica de referencia (ej. Resolución 2471/2022).",
      "top"
    ),
    step(
      '[data-tour="form-monthly-table"]',
      "Tabla de captura mensual",
      canEdit
        ? "Digite numerador y denominador de cada mes desde la creación del indicador."
        : "Revise la captura mensual en modo consulta.",
      "top"
    ),
    step(
      '[data-tour="form-actions"]',
      "Guardar y validación",
      canEdit
        ? "Use «Guardar información» para persistir el indicador y volver al listado actualizado."
        : "En modo lectura este control no está disponible.",
      "top"
    ),
  ];
}

function graficosFocusSteps(canEdit) {
  return [
    step(
      '[data-tour="graficos-select-indicador"]',
      "Indicador a graficar",
      canEdit
        ? "Filtre y elija cualquier indicador del módulo. Verá de inmediato los años registrados, la meta configurada y el resumen de incidencias."
        : "En modo lectura, elija el indicador a analizar y consulte años, meta e incidencias asociadas.",
      "bottom"
    ),
    step(
      '[data-tour="graficos-chart-comportamiento"]',
      "Comportamiento del indicador",
      "Compare el rendimiento mes a mes entre vigencias o filtre un año puntual con el selector Año (Todos o un año). La línea punteada amarilla marca el límite de la meta institucional.",
      "top"
    ),
    step(
      '[data-tour="graficos-chart-volumen"]',
      "Numerador vs denominador",
      "Analice el volumen mensual de casos frente al total evaluado y alterne la vigencia con el filtro Año del panel derecho.",
      "top"
    ),
  ];
}

function gestionAccesosFocusSteps() {
  return [
    step(
      '[data-tour="accesos-header"]',
      "Gestión de usuarios y accesos",
      esAdministradorArea()
        ? "Gestione colaboradores solo en los módulos anclados a su área."
        : "Administre accesos globales al portal de indicadores.",
      "bottom"
    ),
    step(
      '[data-tour="accesos-search"]',
      "Búsqueda de usuarios",
      "Localice colaboradores por nombre o usuario institucional.",
      "bottom"
    ),
    step(
      '[data-tour="accesos-assign"]',
      "Creación y asignación",
      esAdministradorArea()
        ? "Habilite nuevos usuarios o vincule accesos dentro de sus módulos."
        : "Cree usuarios locales o asigne acceso a personal institucional.",
      "bottom"
    ),
    step(
      '[data-tour="accesos-list"]',
      "Usuarios, módulos y permisos",
      esAdministradorArea()
        ? "Edite accesos en sus módulos: asigne EDITOR (edición) o LECTOR (solo consulta) y confirme con Guardar."
        : "Edite módulos por usuario, asigne EDITOR o LECTOR y aplique cambios en tiempo real.",
      "top"
    ),
  ];
}

function gestionModulosFocusSteps() {
  return [
    step(
      '[data-tour="modulos-header"]',
      "Catálogo de módulos",
      "Administre el catálogo institucional (código, nombre, ícono y estado).",
      "bottom"
    ),
    step(
      '[data-tour="modulos-create"]',
      "Crear módulo",
      "Registre módulos nuevos que aparecerán en el menú lateral operativo.",
      "bottom"
    ),
    step(
      '[data-tour="modulos-list"]',
      "Edición y protección",
      "Edite metadatos; el borrado se bloquea si el módulo tiene usuarios asignados.",
      "top"
    ),
  ];
}

function auditoriaFocusSteps() {
  return [
    step(
      '[data-tour="auditoria-header"]',
      "Trazabilidad y auditoría",
      esAdministradorArea()
        ? "Historial de creaciones, ediciones y permisos en sus módulos anclados."
        : "Historial global del sistema (indicadores, planes y usuarios).",
      "bottom"
    ),
    step(
      '[data-tour="auditoria-filters"]',
      "Filtros de auditoría",
      "Filtre por módulo, usuario, tipo de acción o texto en el detalle.",
      "bottom"
    ),
    step(
      '[data-tour="auditoria-table"]',
      "Historial de trazabilidad",
      "Tabla paginada con cada creación, edición o cambio de permisos registrado.",
      "top"
    ),
  ];
}

/** Bloques exportados para capítulos multi-ruta (sin repetir bienvenida/rol en cada uno) */
export function buildDashboardChapterSteps(options = {}) {
  let steps = dashboardSteps();
  if (options.omitLogout) {
    steps = steps.filter(
      (s) => s.element !== '[data-tour="sidebar-logout"]'
    );
  }
  return steps;
}

/** Recorrido completo: panel + navegación lateral sin saltar entre 7 pantallas. */
export function buildPanoramicTourSteps() {
  const navSteps = [
    step(
      '[data-tour="sidebar-modulos"]',
      "Módulos en el menú lateral",
      "Despliegue su módulo asignado para acceder a Formulario, Indicadores y Gráficos sin salir del panel.",
      "right"
    ),
    step(
      '[data-tour="sidebar-modulo-formulario"]',
      "Formulario",
      "Registre o actualice indicadores: nombre, meta, fórmula, observatorio y captura mensual.",
      "right"
    ),
    step(
      '[data-tour="sidebar-modulo-indicadores"]',
      "Indicadores",
      "Liste versiones por año, edite cifras, cree continuidades desde un mes y abra Vista previa.",
      "right"
    ),
    step(
      '[data-tour="sidebar-modulo-graficos"]',
      "Gráficos",
      "Analice cada indicador: comportamiento frente a la meta y volumen numerador vs denominador.",
      "right"
    ),
    step(
      '[data-tour="sidebar-planes-mejora"]',
      "Planes de mejora",
      "Gestione acciones correctivas de meses marcados con Requiere plan.",
      "right"
    ),
  ];

  if (canAccessGestionAccesos()) {
    navSteps.push(
      step(
        '[data-tour="sidebar-gestion-accesos"]',
        "Gestión de accesos",
        esAdministradorArea()
          ? "Administre permisos EDITOR/LECTOR en los módulos de su área."
          : "Controle accesos globales a módulos y usuarios.",
        "right"
      )
    );
  }
  if (canAccessGestionModulos()) {
    navSteps.push(
      step(
        '[data-tour="sidebar-gestion-modulos"]',
        "Gestión de módulos",
        "Catálogo institucional: cree y edite módulos del menú lateral.",
        "right"
      )
    );
  }
  if (canAccessAuditoria()) {
    navSteps.push(
      step(
        '[data-tour="sidebar-auditoria"]',
        "Auditoría",
        "Consulte el historial de cambios según el alcance de su rol.",
        "right"
      )
    );
  }

  return [
    ...headerSteps(),
    step(
      '[data-tour="dashboard-kpis"]',
      "Tarjetas de resumen (KPIs)",
      "Totales de indicadores, cumplimiento global y alertas activas.",
      "top"
    ),
    step(
      '[data-tour="dashboard-charts"]',
      "Gráficas del panel",
      "Comparativa institucional de desempeño por módulo.",
      "top"
    ),
    ...navSteps,
    step(
      '[data-tour="header-notifications"]',
      "Campana de notificaciones",
      "Centro de alertas de vencimientos e incumplimientos.",
      "left"
    ),
  ];
}

export function buildIndicadoresChapterSteps(moduloCodigo, canEdit) {
  return buildIndicadoresFocusSteps(moduloCodigo, canEdit);
}

export function buildFormularioChapterSteps(canEdit) {
  return formularioFocusSteps(canEdit);
}

export function buildGraficosChapterSteps(canEdit) {
  return graficosFocusSteps(canEdit);
}

export function buildPlanesMejoraChapterSteps(canEdit) {
  return buildPlanesFocusSteps(canEdit);
}

export function buildGestionAccesosChapterSteps() {
  return gestionAccesosFocusSteps();
}

export function buildGestionModulosChapterSteps() {
  return gestionModulosFocusSteps();
}

export function buildAuditoriaChapterSteps() {
  return auditoriaFocusSteps();
}

/** Pasos de listado en /app/:modulo/indicadores (capítulo diligenciamiento). */
export function buildIndicadoresFocusSteps(moduloCodigo, canEdit) {
  const steps = [
    step(
      '[data-tour="indicadores-search"]',
      "Buscador y filtro de año",
      "Busque por nombre, fórmula, año o vigencia. En la fila del indicador use el selector de Año para versiones históricas.",
      "bottom"
    ),
    step(
      '[data-tour="indicador-btn-editar"]',
      "Botón Editar",
      canEdit
        ? "Modifique datos generales (nombre, meta, fórmula, observatorio) o las cifras mensuales del indicador."
        : "En modo lectura (LECTOR) puede revisar esta opción en consulta; la edición la realizan perfiles EDITOR o administradores.",
      "left"
    ),
    step(
      '[data-tour="indicador-btn-nueva-mes"]',
      "Botón + Nueva desde mes",
      canEdit
        ? "Cree una continuidad desde un mes concreto (p. ej. septiembre) sin perder el histórico anterior."
        : "En modo consulta (LECTOR) conozca cómo los editores registran cortes de vigencia a mitad de año.",
      "left"
    ),
  ];
  if (!canEdit) {
    return steps.filter(
      (s) =>
        ![
          '[data-tour="indicador-btn-editar"]',
          '[data-tour="indicador-btn-nueva-mes"]',
        ].includes(s.element)
    );
  }
  return steps;
}

/** Capítulo Vista previa: un clic guiado al pulsar Siguiente, luego pasos dentro del modal. */
export function buildVistaPreviaChapterSteps(canEdit) {
  return [
    step(
      '[data-tour="indicador-btn-vista-previa"]',
      "Botón Vista previa",
      "Abre el histórico unificado del indicador. Al pulsar Siguiente, el tour abrirá automáticamente este modal.",
      "left",
      { tourMeta: { openPreviewOnNext: true } }
    ),
    step(
      '[data-tour="modal-vista-previa-tabla"]',
      "Histórico unificado",
      "Consolida periodos, fórmula, meta institucional, observatorio y resultados mensuales de numerador, denominador e indicador.",
      "top",
      { tourMeta: { modalStep: true } }
    ),
    step(
      '[data-tour="modal-switch-requiere-plan"]',
      "Switch Requiere plan",
      canEdit
        ? "Guarda al instante y solo puede activarse en meses que incumplen la meta. Al activarlo, habilita el seguimiento en Planes de mejora del menú lateral."
        : "En modo LECTOR observe el switch: la activación en meses con incumplimiento la realizan perfiles EDITOR o administradores.",
      "left",
      { tourMeta: { modalStep: true } }
    ),
  ];
}

export function buildPlanesFocusSteps(canEdit) {
  return [
    step(
      '[data-tour="planes-header"]',
      "Gestión de planes de mejora",
      "Radique y haga seguimiento cuando un mes incumple la meta institucional.",
      "bottom"
    ),
    step(
      '[data-tour="planes-filters"]',
      "Incidencias y seguimiento",
      "Alterne entre incidencias por gestionar y planes registrados en curso.",
      "bottom"
    ),
    step(
      '[data-tour="planes-table"]',
      "Formulario y seguimiento de planes",
      canEdit
        ? "Registre análisis de causas, acciones correctivas, responsable y fechas; actualice el estado hasta el cierre."
        : "Consulte el estado de los planes en su alcance.",
      "top"
    ),
  ];
}
