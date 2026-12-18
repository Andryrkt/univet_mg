import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTour } from "../context/TourContext";
import { WELCOME_GUIDE_ID, canSeeGuide, guides, type Guide } from "../lib/guides";
import { guideTasks } from "../lib/guideTasks";
import { navGroups } from "../lib/navigation";
import { Button } from "../components/ui/Button";
import { SearchInput } from "../components/ui/SearchInput";
import { BookOpenIcon, ChevronRightIcon } from "../components/ui/icons";

// Pages de détail rattachées à la page de liste qui y mène
const detailGuidesAfter: Record<string, string> = {
  "/commandes": "commande-detail",
  "/clients": "client-detail",
};

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function guideMatches(guide: Guide, query: string) {
  if (!query) return true;
  const haystack = normalize([guide.title, guide.summary, ...guide.steps.flatMap((s) => [s.title, s.text])].join(" "));
  return haystack.includes(query);
}

export function GuidePage() {
  const { user, resetGuides } = useAuth();
  const { start } = useTour();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [openGuides, setOpenGuides] = useState<Record<string, boolean>>({});
  const [openTasks, setOpenTasks] = useState<Record<string, boolean>>({ vente: true });
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!user) return null;
  const role = user.role;
  const seen = new Set(user.seenGuides ?? []);
  const query = normalize(search.trim());

  // Guides des pages, dans l'ordre du menu, filtrés selon le rôle
  const groups = navGroups
    .map((group) => {
      const items: Guide[] = [];
      for (const item of group.items) {
        for (const id of [guides.find((g) => g.path === item.to)?.id, detailGuidesAfter[item.to]]) {
          const guide = id ? guides.find((g) => g.id === id) : undefined;
          if (guide && canSeeGuide(guide, role) && guideMatches(guide, query)) items.push(guide);
        }
      }
      return { label: group.label, items };
    })
    .filter((group) => group.items.length > 0);

  const tasks = guideTasks.filter(
    (t) =>
      !query ||
      normalize(
        [t.title, ...t.content, ...(t.table ? [...t.table.headers, ...t.table.rows.flat()] : []), ...(t.notes ?? [])].join(" ")
      ).includes(query)
  );

  function launch(guide: Guide) {
    start(guide.id);
    if (guide.path) navigate(guide.path);
  }

  async function handleReset() {
    if (!confirm("Les guides de chaque page se relanceront automatiquement à votre prochaine visite. Continuer ?")) return;
    setResetting(true);
    try {
      await resetGuides();
      setMessage("Les guides des pages se relanceront à votre prochaine visite de chaque page.");
    } catch {
      setMessage("Impossible de réinitialiser les guides.");
    } finally {
      setResetting(false);
    }
  }

  const totalGuides = guides.filter((g) => g.path && canSeeGuide(g, role)).length;
  const seenCount = guides.filter((g) => g.path && canSeeGuide(g, role) && seen.has(g.id)).length;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Guide d'utilisation</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Chaque page a son guide interactif : il se lance à votre première visite et à tout moment avec le bouton
            « Guide » en haut de l'écran. Vous avez parcouru {seenCount} guide{seenCount > 1 ? "s" : ""} sur {totalGuides}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => start(WELCOME_GUIDE_ID)}>
            Revoir la visite de bienvenue
          </Button>
          <Button variant="secondary" onClick={handleReset} disabled={resetting || seen.size === 0}>
            Réinitialiser les guides
          </Button>
        </div>
      </div>

      {message && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{message}</p>
      )}

      <SearchInput value={search} onChange={setSearch} placeholder="Rechercher dans le guide (ex. péremption, crédit, caisse)…" className="max-w-md" />

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Guides des pages</h2>
        {groups.length === 0 && <p className="text-sm text-slate-400 dark:text-slate-500">Aucun guide ne correspond à votre recherche.</p>}
        {groups.map((group) => (
          <div key={group.label} className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{group.label}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {group.items.map((guide) => {
                const isOpen = openGuides[guide.id] || !!query;
                const isSeen = seen.has(guide.id);
                return (
                  <div
                    key={guide.id}
                    className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex-1 space-y-1 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{guide.title}</p>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                            isSeen
                              ? "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                              : "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300"
                          }`}
                        >
                          {isSeen ? "Vu" : "Nouveau"}
                        </span>
                      </div>
                      <p className="text-sm text-slate-500 dark:text-slate-400">{guide.summary}</p>
                      {guide.howToOpen && <p className="text-xs italic text-slate-400 dark:text-slate-500">{guide.howToOpen}</p>}
                    </div>

                    {isOpen && (
                      <ol className="space-y-2 border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
                        {guide.steps.map((s, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {i + 1}
                            </span>
                            <span className="text-slate-600 dark:text-slate-400">
                              <span className="font-medium text-slate-800 dark:text-slate-200">{s.title} — </span>
                              {s.text}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}

                    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setOpenGuides((prev) => ({ ...prev, [guide.id]: !prev[guide.id] }))}
                        aria-expanded={isOpen}
                        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      >
                        <ChevronRightIcon className={`h-4 w-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                        {isOpen ? "Masquer le détail" : "Lire le détail"}
                      </button>
                      {!guide.howToOpen && (
                        <button
                          type="button"
                          onClick={() => launch(guide)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <BookOpenIcon className="h-4 w-4" />
                          Lancer le guide
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Tâches courantes pas à pas</h2>
        {tasks.length === 0 && <p className="text-sm text-slate-400 dark:text-slate-500">Aucune tâche ne correspond à votre recherche.</p>}
        {tasks.map((t) => {
          const isOpen = openTasks[t.id] || !!query;
          return (
            <div key={t.id} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setOpenTasks((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between px-4 py-3 text-left"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100">{t.title}</span>
                <ChevronRightIcon className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  <ol className="space-y-2">
                    {t.content.map((line, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-slate-400 dark:text-slate-500">{i + 1}.</span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ol>
                  {t.table && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
                        <thead className="bg-slate-50 dark:bg-slate-950">
                          <tr>
                            {t.table.headers.map((h) => (
                              <th key={h} className="px-3 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {t.table.rows.map((row) => (
                            <tr key={row[0]} className="align-top">
                              {row.map((cell, i) => (
                                <td
                                  key={i}
                                  className={`px-3 py-2 ${
                                    i === 0
                                      ? "font-medium text-slate-800 dark:text-slate-200"
                                      : cell === "Non"
                                        ? "text-slate-400 dark:text-slate-500"
                                        : "text-slate-700 dark:text-slate-300"
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {t.notes && (
                    <ul className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {t.notes.map((note, i) => (
                        <li key={i} className="flex gap-2">
                          <span>•</span>
                          <span>{note}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
