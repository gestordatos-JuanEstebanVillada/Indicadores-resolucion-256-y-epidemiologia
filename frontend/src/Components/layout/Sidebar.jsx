import React, { useEffect, useMemo, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";

import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  LogOut,
  HeartPulse,
  FileSpreadsheet,
  Hospital,
  ClipboardList,
  Users,
  ScrollText,
  LayoutGrid,
} from "lucide-react";

import { logoLiga50 } from "../../assets/images";
import { useAuth } from "../../context/AuthContext";
import {
  canAccessAuditoria,
  canAccessGestionAccesos,
  canAccessGestionModulos,
  canMutateModulo,
  canViewModulo,
} from "../../utils/authRoles";
import { fetchModulosActivos, resolveModuloIcon } from "../../utils/modulosCatalog";

const staticItems = [
  {
    name: "Dashboard",
    path: "/app",
    icon: FileSpreadsheet,
  },
  {
    name: "Planes de mejora",
    path: "/app/planes-mejora",
    icon: ClipboardList,
  },
];

const navLinkBaseClass = (isActive, collapsed) => `
  flex
  items-center
  gap-3
  rounded-xl
  px-3
  py-3
  transition
  group
  ${
    isActive
      ? "bg-pink-50 text-pink-600"
      : "text-gray-600 hover:bg-gray-50"
  }
  ${collapsed ? "justify-center" : ""}
`;

function SectionTitle({ children, collapsed, first }) {
  if (collapsed) {
    return null;
  }
  return (
    <p
      className={`px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400 ${
        first ? "pt-3" : "mt-6 pt-2"
      }`}
    >
      {children}
    </p>
  );
}

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [openMenus, setOpenMenus] = useState({});

  const navigate = useNavigate();
  const { clearSession } = useAuth();
  const [modulos, setModulos] = useState([]);

  useEffect(() => {
    fetchModulosActivos().then(setModulos);
  }, []);

  const dynamicModuleItems = useMemo(
    () =>
      (modulos || [])
        .filter((modulo) => modulo?.codigo && canViewModulo(modulo.codigo))
        .map((modulo) => ({
          name: modulo?.nombre || modulo?.codigo || "Módulo",
          codigo: modulo?.codigo,
          icon: resolveModuloIcon(modulo?.icono),
          subItems: [
            ...(canMutateModulo(modulo.codigo)
              ? [
                  {
                    name: "Formulario",
                    path: `/app/${encodeURIComponent(modulo.codigo)}/formulario`,
                  },
                ]
              : []),
            {
              name: "Indicadores",
              path: `/app/${encodeURIComponent(modulo.codigo)}/indicadores`,
            },
            {
              name: "Gráficos",
              path: `/app/${encodeURIComponent(modulo.codigo)}/graficos`,
            },
          ],
        })),
    [modulos]
  );

  const visibleModuleItems = [...staticItems, ...dynamicModuleItems];

  const toggleMenu = (name) =>
    setOpenMenus((prev) => ({ ...prev, [name]: !prev[name] }));

  const handleMenuClick = (itemName, hasSubItems) => {
    if (collapsed && hasSubItems) {
      setCollapsed(false);
      setOpenMenus((prev) => ({ ...prev, [itemName]: true }));
    } else if (hasSubItems) {
      toggleMenu(itemName);
    }
  };

  function logout() {
    clearSession();
    navigate("/", { replace: true });
  }

  function renderNavItem(item) {
    const Icon = item?.icon || LayoutGrid;

    if (!item.subItems) {
      return (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.path === "/app"}
          data-tour={
            item.path === "/app"
              ? "sidebar-dashboard"
              : item.path === "/app/planes-mejora"
                ? "sidebar-planes-mejora"
                : undefined
          }
          className={({ isActive }) => navLinkBaseClass(isActive, collapsed)}
        >
          <Icon size={20} strokeWidth={1.8} />
          {!collapsed && <span className="font-medium text-sm">{item.name}</span>}
        </NavLink>
      );
    }

    return (
      <div key={item.name}>
        <button
          type="button"
          onClick={() => handleMenuClick(item.name, Boolean(item.subItems))}
          className={`
            w-full
            flex
            items-center
            gap-3
            rounded-xl
            px-3
            py-3
            transition
            group
            text-gray-600
            hover:bg-gray-50
            ${collapsed ? "justify-center" : ""}
          `}
        >
          <Icon size={20} strokeWidth={1.8} />
          {!collapsed && (
            <>
              <span className="font-medium text-sm flex-1 text-left">{item.name}</span>
              {openMenus[item.name] ? (
                <ChevronUp size={18} />
              ) : (
                <ChevronDown size={18} />
              )}
            </>
          )}
        </button>

        {openMenus[item.name] && !collapsed && (
          <div className="mt-1 space-y-1">
            {item.subItems.map((subItem) => (
              <NavLink
                key={subItem.path}
                to={subItem.path}
                data-tour={
                  subItem.name === "Formulario"
                    ? "sidebar-modulo-formulario"
                    : subItem.name === "Indicadores"
                      ? "sidebar-modulo-indicadores"
                      : subItem.name === "Gráficos"
                        ? "sidebar-modulo-graficos"
                        : undefined
                }
                className={({ isActive }) => `
                  flex
                  items-center
                  gap-3
                  rounded-xl
                  pl-12
                  pr-3
                  py-2.5
                  transition
                  text-sm
                  ${
                    isActive
                      ? "bg-pink-50 text-pink-600 font-medium"
                      : "text-gray-600 hover:bg-gray-50"
                  }
                `}
              >
                {subItem.name}
              </NavLink>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      className={`
        h-screen
        sticky
        top-0
        bg-white
        border-r
        border-gray-200
        flex
        flex-col
        transition-all
        duration-300
        ${collapsed ? "w-20" : "w-64"}
      `}
    >
      <div
        className={`
          h-20
          flex
          items-center
          border-b
          border-gray-200
          ${collapsed ? "justify-center" : "justify-between px-5"}
        `}
      >
        {!collapsed && (
          <div className="flex items-center gap-3">
            <div className="p-8 text-center">
              <img
                src={logoLiga50}
                alt="Logo Fundación La Liga Ama Salvar Vidas"
                className="mx-auto w-100 h-auto"
              />
            </div>
            <div />
          </div>
        )}

        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center transition"
        >
          {collapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
        </button>
      </div>

      <nav
        className="flex-1 overflow-y-auto p-3 space-y-1"
        data-tour="sidebar-modulos"
      >
        <SectionTitle collapsed={collapsed} first>
          Módulos
        </SectionTitle>
        {visibleModuleItems.map(renderNavItem)}

        {canAccessGestionAccesos() || canAccessGestionModulos() ? (
          <>
            <SectionTitle collapsed={collapsed}>Administración</SectionTitle>
            {canAccessGestionAccesos() ? (
              <NavLink
                to="/app/gestion-accesos"
                data-tour="sidebar-gestion-accesos"
                className={({ isActive }) => navLinkBaseClass(isActive, collapsed)}
              >
                <Users size={20} strokeWidth={1.8} />
                {!collapsed && (
                  <span className="font-medium text-sm">Gestión de accesos</span>
                )}
              </NavLink>
            ) : null}
            {canAccessGestionModulos() ? (
              <NavLink
                to="/app/gestion-modulos"
                data-tour="sidebar-gestion-modulos"
                className={({ isActive }) => navLinkBaseClass(isActive, collapsed)}
              >
                <LayoutGrid size={20} strokeWidth={1.8} />
                {!collapsed && (
                  <span className="font-medium text-sm">Gestión de módulos</span>
                )}
              </NavLink>
            ) : null}
          </>
        ) : null}

        {canAccessAuditoria() ? (
          <>
            <SectionTitle collapsed={collapsed}>Trazabilidad y registros</SectionTitle>
            <NavLink
              to="/app/auditoria"
              data-tour="sidebar-auditoria"
              className={({ isActive }) => navLinkBaseClass(isActive, collapsed)}
            >
              <ScrollText size={20} strokeWidth={1.8} />
              {!collapsed && <span className="font-medium text-sm">Auditoría</span>}
            </NavLink>
          </>
        ) : null}
      </nav>

      <div className="p-3 border-t border-gray-200">
        {!collapsed && (
          <div className="flex items-center gap-3 px-3 py-3 mb-2">
            <div className="w-9 h-9 rounded-full bg-pink-100 flex items-center justify-center">
              <Hospital size={18} className="text-pink-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-800">Indicadores</p>
              <p className="text-xs text-gray-400">Aplicativo de Indicadores</p>
            </div>
          </div>
        )}

        <button
          type="button"
          data-tour="sidebar-logout"
          onClick={logout}
          className={`
            w-full
            flex
            items-center
            gap-3
            px-3
            py-3
            rounded-xl
            text-gray-500
            hover:bg-red-50
            hover:text-red-600
            transition
            ${collapsed ? "justify-center" : ""}
          `}
        >
          <LogOut size={19} />
          {!collapsed && <span className="text-sm">Cerrar sesión</span>}
        </button>
      </div>
    </aside>
  );
}
