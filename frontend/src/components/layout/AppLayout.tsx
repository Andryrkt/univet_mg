import { useEffect, useState } from "react";
import { NavLink, Outlet, matchPath, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { useTour } from "../../context/TourContext";
import { TourOverlay } from "../onboarding/TourOverlay";
import { ThemeToggle } from "../ui/ThemeToggle";
import { ChevronLeftIcon, ChevronRightIcon, ChevronDownIcon, BookOpenIcon, KeyIcon } from "../ui/icons";
import { ChangePasswordModal } from "../account/ChangePasswordModal";
import { IdleLogout } from "../account/IdleLogout";
import { navGroups } from "../../lib/navigation";

const SIDEBAR_STORAGE_KEY = "univet-sidebar-collapsed";
// Ancienne clé : l'état des sections n'est plus mémorisé (toutes fermées au chargement)
const LEGACY_CLOSED_GROUPS_STORAGE_KEY = "univet-sidebar-closed-groups";

export function AppLayout() {
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const { active: tourActive, pageGuide, start: startGuide } = useTour();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true");
  // Au premier affichage, toutes les sections sont fermées ; celle de la page courante est rouverte juste après
  const [closedGroups, setClosedGroups] = useState<string[]>(() => navGroups.map((group) => group.label));
  const [passwordOpen, setPasswordOpen] = useState(false);

  useEffect(() => {
    document.title = settings.name;
  }, [settings.name]);

  useEffect(() => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    localStorage.removeItem(LEGACY_CLOSED_GROUPS_STORAGE_KEY);
  }, []);

  // Rouvre la section de la page courante quand on y navigue (lien direct, bouton retour, etc.)
  useEffect(() => {
    const activeGroup = navGroups.find((group) =>
      group.items.some((item) => matchPath({ path: item.to, end: item.end ?? false }, pathname)),
    );
    if (activeGroup) {
      setClosedGroups((prev) => (prev.includes(activeGroup.label) ? prev.filter((l) => l !== activeGroup.label) : prev));
    }
  }, [pathname]);

  const toggleGroup = (label: string) =>
    setClosedGroups((prev) => (prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]));

  if (!user) return null;

  const groups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(user.role)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      <aside
        data-tour="sidebar"
        className={`sticky top-0 flex h-screen shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-[width] duration-200 ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-4">
          {!collapsed && (
            <div className="min-w-0 px-1">
              <p className="truncate text-lg font-bold text-slate-900 dark:text-slate-100">{settings.name}</p>
              {settings.tagline && (
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{settings.tagline}</p>
              )}
            </div>
          )}
          <button
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? "Ouvrir le menu" : "Réduire le menu"}
            title={collapsed ? "Ouvrir le menu" : "Réduire le menu"}
            className={`shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${
              collapsed ? "mx-auto" : ""
            }`}
          >
            {collapsed ? <ChevronRightIcon className="h-5 w-5" /> : <ChevronLeftIcon className="h-5 w-5" />}
          </button>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 [scrollbar-width:thin]">
          {groups.map((group) => {
            // Menu réduit (icônes seules) ou visite guidée : toutes les sections restent dépliées
            const open = collapsed || tourActive || !closedGroups.includes(group.label);
            const groupId = `nav-group-${group.label}`;
            return (
              <div key={group.label}>
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.label)}
                    aria-expanded={open}
                    aria-controls={groupId}
                    className="flex w-full items-center justify-between rounded-md px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                  >
                    {group.label}
                    <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
                  </button>
                )}
                <div id={groupId} className={open ? "flex flex-col gap-1" : "hidden"}>
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      data-tour={`nav-${item.to}`}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                          collapsed ? "justify-center" : ""
                        } ${
                          isActive
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`
                      }
                    >
                      <item.icon className="h-5 w-5 shrink-0" />
                      {!collapsed && item.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-end border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3">
          <div className="flex items-center gap-3 text-sm">
            {pageGuide && (
              <button
                type="button"
                data-tour="guide-button"
                onClick={() => startGuide()}
                title={`Lancer le guide de la page « ${pageGuide.title} »`}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <BookOpenIcon className="h-4 w-4" />
                Guide
              </button>
            )}
            <ThemeToggle />
            <span data-tour="header-user" className="text-slate-600 dark:text-slate-400">
              {user.name} · <span className="font-medium">{user.role}</span>
            </span>
            <button
              type="button"
              data-tour="change-password"
              onClick={() => setPasswordOpen(true)}
              title="Changer mon mot de passe"
              className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-900 dark:text-slate-500 dark:hover:text-slate-100"
            >
              <KeyIcon className="h-4 w-4" />
              Mot de passe
            </button>
            <button onClick={() => logout()} className="text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400">
              Déconnexion
            </button>
          </div>
        </header>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
      {tourActive && <TourOverlay />}
      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <IdleLogout />
    </div>
  );
}
