import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { Paginated, User, UserSession } from "../lib/types";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { Pagination } from "../components/ui/Pagination";
import { Select } from "../components/ui/Select";
import { IconButton } from "../components/ui/IconButton";
import { LogOutIcon } from "../components/ui/icons";
import { TableContainer } from "../components/ui/TableContainer";

const REFRESH_MS = 30_000;

type OnlineResponse = { onlineWindowMinutes: number; sessions: UserSession[] };

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function formatAgo(value: string, now: number) {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h ${minutes % 60 ? `${minutes % 60} min` : ""}`.trim();
  return formatDateTime(value);
}

function formatDuration(from: string, to: string) {
  const minutes = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
  return `${Math.floor(hours / 24)} j ${hours % 24} h`;
}

// Résumé lisible du User-Agent : « Chrome · Windows »
function describeDevice(userAgent: string | null) {
  if (!userAgent) return "—";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Autre navigateur";
  const os = /Android/.test(userAgent)
    ? "Android"
    : /iPhone|iPad/.test(userAgent)
      ? "iOS"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

type Status = { label: string; className: string };

function sessionStatus(session: UserSession, now: number, windowMinutes: number): Status {
  if (session.endedAt && session.endedBy) {
    return {
      label: `Fermée par ${session.endedBy.name}`,
      className: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
    };
  }
  if (session.endedAt && session.endReason === "IDLE") {
    return { label: "Inactivité", className: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400" };
  }
  if (session.endedAt) {
    return { label: "Déconnecté", className: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400" };
  }
  if (now - new Date(session.lastSeenAt).getTime() <= windowMinutes * 60000) {
    return { label: "En ligne", className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" };
  }
  return { label: "Inactif", className: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" };
}

const th = "px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400";
const td = "px-4 py-2 text-slate-700 dark:text-slate-300";

export function ConnectionsPage() {
  const [online, setOnline] = useState<OnlineResponse | null>(null);
  const [history, setHistory] = useState<Paginated<UserSession> | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState("");
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (userId) params.set("userId", userId);
      const [onlineData, historyData] = await Promise.all([
        api.get<OnlineResponse>("/user-sessions/online"),
        api.get<Paginated<UserSession>>(`/user-sessions?${params}`),
      ]);
      setOnline(onlineData);
      setHistory(historyData);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    }
  }, [page, userId]);

  useEffect(() => {
    load();
    const interval = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [load]);

  async function revoke(session: UserSession) {
    if (!confirm(`Forcer la déconnexion de ${session.user.name} (${describeDevice(session.userAgent)}) ? Il devra se reconnecter.`)) return;
    setRevoking(session.id);
    try {
      await api.post(`/user-sessions/${session.id}/revoke`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Déconnexion impossible");
    } finally {
      setRevoking(null);
    }
  }

  function revokeCell(session: UserSession) {
    if (session.endedAt) return null;
    if (session.current) return <span className="text-xs text-slate-400 dark:text-slate-500">Vous</span>;
    return (
      <div className="flex items-center justify-end">
        <IconButton label="Forcer la déconnexion" variant="danger" disabled={revoking === session.id} onClick={() => revoke(session)}>
          <LogOutIcon />
        </IconButton>
      </div>
    );
  }

  useEffect(() => {
    api.get<User[]>("/users").then(setUsers).catch(() => {});
  }, []);

  if (!online || !history) {
    return error ? (
      <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>
    ) : (
      <p className="text-slate-400 dark:text-slate-500">Chargement…</p>
    );
  }

  const windowMinutes = online.onlineWindowMinutes;
  // Un utilisateur peut être connecté sur plusieurs appareils : on compte les personnes, pas les sessions
  const onlineUserCount = new Set(online.sessions.map((s) => s.userId)).size;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1.5">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Connexions</h1>
        <HelpTooltip
          text={`Suivi des utilisateurs connectés. Un utilisateur est « en ligne » s'il a utilisé l'application (ou l'a gardée ouverte à l'écran) dans les ${windowMinutes} dernières minutes. La page se met à jour toutes les 30 secondes. l'icône de déconnexion ferme la session : l'utilisateur revient à l'écran de connexion dans la minute (ou à sa prochaine action).`}
        />
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <section data-tour="connections-online" className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
          <span className="relative flex h-2.5 w-2.5">
            {onlineUserCount > 0 && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            )}
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${onlineUserCount > 0 ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} />
          </span>
          En ligne maintenant : {onlineUserCount} utilisateur{onlineUserCount > 1 ? "s" : ""}
        </h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950">
              <tr>
                <th className={th}>Utilisateur</th>
                <th className={th}>Rôle</th>
                <th className={th}>Connecté depuis</th>
                <th className={th}>Dernière activité</th>
                <th className={th}>Appareil</th>
                <th className={th}>Adresse IP</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {online.sessions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                    Personne n'est connecté en ce moment
                  </td>
                </tr>
              )}
              {online.sessions.map((s) => (
                <tr key={s.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className={td}>
                    <p className="font-medium">{s.user.name}</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">{s.user.email}</p>
                  </td>
                  <td className={td}>{s.user.role}</td>
                  <td className={td}>
                    {formatDateTime(s.createdAt)}
                    <span className="text-xs text-slate-400 dark:text-slate-500"> ({formatDuration(s.createdAt, new Date(now).toISOString())})</span>
                  </td>
                  <td className={td}>{formatAgo(s.lastSeenAt, now)}</td>
                  <td className={td}>{describeDevice(s.userAgent)}</td>
                  <td className={td}>{s.ipAddress ?? "—"}</td>
                  <td className="px-4 py-2 text-right">{revokeCell(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section data-tour="connections-history" className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Historique des connexions</h2>
          <div className="w-64">
            <Select
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les utilisateurs</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <TableContainer scrollKey={`${page}-${userId}`}>
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950">
              <tr>
                <th className={th}>Utilisateur</th>
                <th className={th}>Connexion</th>
                <th className={th}>Dernière activité</th>
                <th className={th}>Déconnexion</th>
                <th className={th}>Durée</th>
                <th className={th}>Statut</th>
                <th className={th}>Appareil</th>
                <th className={th}>Adresse IP</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.items.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                    Aucune connexion enregistrée
                  </td>
                </tr>
              )}
              {history.items.map((s) => {
                const status = sessionStatus(s, now, windowMinutes);
                return (
                  <tr key={s.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className={td}>{s.user.name}</td>
                    <td className={td}>{formatDateTime(s.createdAt)}</td>
                    <td className={td}>{formatDateTime(s.lastSeenAt)}</td>
                    <td className={td}>{s.endedAt ? formatDateTime(s.endedAt) : "—"}</td>
                    <td className={td}>{formatDuration(s.createdAt, s.endedAt ?? s.lastSeenAt)}</td>
                    <td className={td}>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
                    </td>
                    <td className={td}>{describeDevice(s.userAgent)}</td>
                    <td className={td}>{s.ipAddress ?? "—"}</td>
                    <td className="px-4 py-2 text-right">{revokeCell(s)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableContainer>
        <Pagination page={history.page} totalPages={history.totalPages} total={history.total} onChange={setPage} />
      </section>
    </div>
  );
}
