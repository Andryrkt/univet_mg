import { NextResponse } from "next/server";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { recordUserActivity } from "@/lib/user-sessions";

// Signal envoyé chaque minute par le frontend tant que l'onglet est visible.
// requireUser met à jour lastSeenAt (onglet ouvert) ; idleSeconds indique depuis
// combien de temps l'utilisateur n'a rien fait (souris, clavier…), pour la
// déconnexion automatique après inactivité. Le signal lui-même n'est pas une activité.
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const body = (await request.json().catch(() => ({}))) as { idleSeconds?: unknown };
    if (typeof body.idleSeconds === "number" && Number.isFinite(body.idleSeconds)) {
      await recordUserActivity(user.sid, body.idleSeconds);
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
