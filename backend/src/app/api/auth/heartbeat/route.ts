import { NextResponse } from "next/server";
import { requireUser, handleApiError } from "@/lib/api-helpers";

// Signal envoyé régulièrement par le frontend tant que l'onglet est visible :
// requireUser met à jour la dernière activité de la session.
export async function POST(request: Request) {
  try {
    await requireUser(request);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
