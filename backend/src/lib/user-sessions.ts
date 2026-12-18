import { prisma } from "@/lib/prisma";

// Un utilisateur est « en ligne » si sa session n'est pas fermée et qu'il a
// montré une activité (requête API ou signal du frontend) dans cette fenêtre.
export const ONLINE_WINDOW_MS = 5 * 60 * 1000;

// Déconnexion automatique après ce délai sans action de l'utilisateur. Le frontend
// déconnecte à ce délai exact ; le serveur applique une marge (signal envoyé chaque
// minute) et couvre les cas où le navigateur ne peut pas le faire (onglet fermé, veille).
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const IDLE_GRACE_MS = 2 * 60 * 1000;

// Pour ne pas écrire en base à chaque requête : au plus une mise à jour par minute et par session.
const TOUCH_INTERVAL_MS = 60 * 1000;

export function onlineSince() {
  return new Date(Date.now() - ONLINE_WINDOW_MS);
}

function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  const ip = forwarded || request.headers.get("x-real-ip");
  // « ::ffff:192.168.1.10 » → « 192.168.1.10 »
  return ip ? ip.replace(/^::ffff:/, "") : null;
}

export async function startUserSession(userId: string, request: Request) {
  const session = await prisma.userSession.create({
    data: {
      userId,
      ipAddress: clientIp(request),
      userAgent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
    },
    select: { id: true },
  });
  return session.id;
}

// Appelé à chaque requête authentifiée : une session fermée (déconnexion,
// déconnexion forcée par un admin) ou d'un compte désactivé n'est plus acceptée.
export async function validateUserSession(sessionId: string): Promise<boolean> {
  const session = await prisma.userSession.findUnique({
    where: { id: sessionId },
    select: { endedAt: true, lastSeenAt: true, lastActivityAt: true, user: { select: { isActive: true } } },
  });
  if (!session || session.endedAt || !session.user.isActive) return false;

  const now = Date.now();
  if (now - session.lastActivityAt.getTime() > IDLE_TIMEOUT_MS + IDLE_GRACE_MS) {
    await prisma.userSession.updateMany({
      where: { id: sessionId, endedAt: null },
      data: { endedAt: new Date(now), endReason: "IDLE" },
    });
    return false;
  }

  if (now - session.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
    // Ne bloque pas la requête
    prisma.userSession
      .updateMany({ where: { id: sessionId, endedAt: null }, data: { lastSeenAt: new Date(now) } })
      .catch((error) => console.error("validateUserSession", error));
  }
  return true;
}

// Activité signalée par le frontend : « l'utilisateur n'a rien fait depuis idleSeconds »
export async function recordUserActivity(sessionId: string, idleSeconds: number) {
  const idleMs = Math.min(Math.max(0, idleSeconds), IDLE_TIMEOUT_MS / 1000) * 1000;
  const lastActivityAt = new Date(Date.now() - idleMs);
  // Ne recule jamais (plusieurs onglets peuvent envoyer des valeurs différentes)
  await prisma.userSession.updateMany({
    where: { id: sessionId, endedAt: null, lastActivityAt: { lt: lastActivityAt } },
    data: { lastActivityAt },
  });
}

export async function endUserSession(sessionId: string, endedById: string | null = null, endReason: string | null = null) {
  const result = await prisma.userSession.updateMany({
    where: { id: sessionId, endedAt: null },
    data: { endedAt: new Date(), endedById, endReason },
  });
  return result.count > 0;
}

// Ferme les sessions d'un utilisateur sauf celle indiquée (changement de son propre mot de passe)
export async function endOtherUserSessions(userId: string, keepSessionId: string) {
  const result = await prisma.userSession.updateMany({
    where: { userId, endedAt: null, id: { not: keepSessionId } },
    data: { endedAt: new Date() },
  });
  return result.count;
}

export async function endAllUserSessions(userId: string, endedById: string | null = null) {
  const result = await prisma.userSession.updateMany({
    where: { userId, endedAt: null },
    data: { endedAt: new Date(), endedById },
  });
  return result.count;
}
