import { NextResponse } from "next/server";
import { getAuthUser, sessionCookieOptions } from "@/lib/auth";
import { endUserSession } from "@/lib/user-sessions";

export async function POST(request: Request) {
  const user = await getAuthUser(request);
  // Déconnexion automatique du frontend après inactivité : { reason: "idle" }
  const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
  const endReason = body.reason === "idle" ? "IDLE" : null;
  if (user) {
    try {
      await endUserSession(user.sid, null, endReason);
    } catch (error) {
      // La déconnexion doit aboutir même si le suivi échoue
      console.error(error);
    }
  }

  const response = NextResponse.json({ ok: true });
  const cookie = sessionCookieOptions();
  response.cookies.set(cookie.name, "", { ...cookie, maxAge: 0 });
  return response;
}
