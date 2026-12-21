import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import type { AuthPayload } from "@/lib/auth";
import { deleteStoredFile, detectFileType, readStoredFile, saveFile } from "@/lib/file-storage";

// Justificatif d'une dépense : numéro de pièce et fichier joint (photo ou PDF).
//   GET    : le fichier (tout utilisateur, comme la liste des dépenses).
//   POST   : multipart, champs facultatifs « file » (ajoute ou remplace le
//            fichier) et « number » (numéro de pièce ; vide = effacé).
//   DELETE : retire le fichier (le numéro de pièce est gardé).
// Modification : l'auteur de la dépense ou un Admin/Modérateur, tant que la
// dépense n'est ni annulée ni refusée.

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

async function editableExpense(id: string, user: AuthPayload) {
  const expense = await prisma.expense.findUnique({ where: { id } });
  if (!expense) throw new ApiError(404, "Dépense introuvable");
  const isManager = user.role === "ADMIN" || user.role === "MODERATOR";
  if (!isManager && expense.createdById !== user.sub) {
    throw new ApiError(403, "Seuls l'auteur de la dépense et un administrateur peuvent modifier son justificatif");
  }
  if (expense.cancelledAt) throw new ApiError(409, "Cette dépense est annulée : son justificatif ne peut plus être modifié");
  if (expense.approvalStatus === "REJECTED") throw new ApiError(409, "Cette dépense a été refusée : son justificatif ne peut plus être modifié");
  return expense;
}

const receiptSelect = { id: true, receiptNumber: true, receiptName: true, receiptMime: true, receiptSize: true } as const;

// Nom affiché du fichier, avec la bonne extension.
function displayName(original: string, ext: string): string {
  const base = (original || "justificatif").replace(/[\\/\r\n"]/g, "_").slice(0, 120);
  const hasExt = ext === "jpg" ? /\.jpe?g$/i.test(base) : base.toLowerCase().endsWith(`.${ext}`);
  return hasExt ? base : `${base}.${ext}`;
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser(request);
    const expense = await prisma.expense.findUnique({
      where: { id: params.id },
      select: { receiptKey: true, receiptName: true, receiptMime: true },
    });
    if (!expense?.receiptKey) throw new ApiError(404, "Aucun justificatif pour cette dépense");
    let bytes: Buffer;
    try {
      bytes = await readStoredFile(expense.receiptKey);
    } catch {
      throw new ApiError(404, "Le fichier du justificatif est introuvable sur le serveur");
    }
    const name = expense.receiptName ?? "justificatif";
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": expense.receiptMime ?? "application/octet-stream",
        "Content-Length": String(bytes.length),
        "Content-Disposition": `inline; filename="${name.replace(/[^\w.-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(request);
    const expense = await editableExpense(params.id, user);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "Envoi invalide : formulaire multipart attendu");
    }
    const file = form.get("file");
    const number = form.get("number");
    const data: {
      receiptNumber?: string | null;
      receiptKey?: string;
      receiptName?: string;
      receiptMime?: string;
      receiptSize?: number;
    } = {};

    if (typeof number === "string") data.receiptNumber = number.trim().slice(0, 100) || null;

    let newKey: string | null = null;
    if (file !== null && typeof file !== "string") {
      if (file.size === 0) throw new ApiError(400, "Le fichier est vide");
      if (file.size > MAX_RECEIPT_BYTES) throw new ApiError(400, "Fichier trop lourd : 10 Mo au maximum");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = detectFileType(bytes);
      if (!type) throw new ApiError(400, "Format non accepté : photo (JPEG, PNG, WebP) ou PDF");
      newKey = await saveFile("receipts", type.ext, bytes);
      data.receiptKey = newKey;
      data.receiptName = displayName(file.name, type.ext);
      data.receiptMime = type.mime;
      data.receiptSize = bytes.length;
    }

    if (Object.keys(data).length === 0) throw new ApiError(400, "Rien à enregistrer : joignez un fichier ou un numéro de pièce");

    let updated;
    try {
      updated = await prisma.expense.update({ where: { id: expense.id }, data, select: receiptSelect });
    } catch (error) {
      await deleteStoredFile(newKey);
      throw error;
    }
    // L'ancien fichier n'est retiré qu'une fois le nouveau enregistré.
    if (newKey && expense.receiptKey) await deleteStoredFile(expense.receiptKey);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(request);
    const expense = await editableExpense(params.id, user);
    if (!expense.receiptKey) throw new ApiError(404, "Aucun fichier joint à cette dépense");
    const updated = await prisma.expense.update({
      where: { id: expense.id },
      data: { receiptKey: null, receiptName: null, receiptMime: null, receiptSize: null },
      select: receiptSelect,
    });
    await deleteStoredFile(expense.receiptKey);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
