// Dernière action de l'utilisateur (souris, clavier, défilement, toucher), partagée
// entre les onglets via localStorage : travailler dans un onglet garde les autres actifs.
const STORAGE_KEY = "univet-last-activity";
// Écriture dans localStorage au plus toutes les 5 secondes
const WRITE_INTERVAL_MS = 5000;

let lastActivity = Date.now();
let lastWrite = 0;

function readShared() {
  const value = Number(localStorage.getItem(STORAGE_KEY));
  return Number.isFinite(value) ? value : 0;
}

export function markActivity() {
  const now = Date.now();
  lastActivity = now;
  if (now - lastWrite >= WRITE_INTERVAL_MS) {
    lastWrite = now;
    localStorage.setItem(STORAGE_KEY, String(now));
  }
}

// Repart de zéro (à la connexion), sans tenir compte d'une ancienne valeur
export function resetActivity() {
  lastWrite = 0;
  markActivity();
}

export function getIdleMs() {
  return Date.now() - Math.max(lastActivity, readShared());
}
