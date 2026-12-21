import { mkdir, readFile, rename, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

// Stockage des fichiers joints (justificatifs de dépenses) sur le disque du
// serveur, dans UPLOAD_DIR (par défaut « uploads » à la racine du backend).
// En production, ce dossier doit être un volume Docker persistant, sauvegardé
// avec la base de données. Les noms de fichiers sont générés ici : jamais le
// nom envoyé par l'utilisateur, pour qu'aucun chemin ne puisse sortir du dossier.

const ROOT = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"));
const KEY_PATTERN = /^[a-z]+\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

export type StoredFileType = { ext: "jpg" | "png" | "webp" | "pdf"; mime: string };

// Type réel du fichier d'après ses premiers octets (le type annoncé par le
// navigateur n'est pas fiable) : photo JPEG, PNG ou WebP, ou PDF.
export function detectFileType(bytes: Uint8Array): StoredFileType | null {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg" };
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", mime: "image/png" };
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return { ext: "webp", mime: "image/webp" };
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return { ext: "pdf", mime: "application/pdf" };
  return null;
}

function resolveKey(key: string): string {
  if (!KEY_PATTERN.test(key)) throw new Error(`Clé de fichier invalide : ${key}`);
  const full = path.resolve(ROOT, key);
  if (!full.startsWith(ROOT + path.sep)) throw new Error(`Clé de fichier invalide : ${key}`);
  return full;
}

// Enregistre le fichier sous « <dossier>/AAAA/MM/<uuid>.<ext> » et renvoie sa clé.
export async function saveFile(folder: string, ext: StoredFileType["ext"], bytes: Uint8Array): Promise<string> {
  const now = new Date();
  const key = `${folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ext}`;
  const full = resolveKey(key);
  await mkdir(path.dirname(full), { recursive: true });
  // Écriture puis renommage : jamais de fichier à moitié écrit sous la clé finale.
  const tmp = `${full}.${process.pid}.tmp`;
  await writeFile(tmp, bytes);
  await rename(tmp, full);
  return key;
}

export async function readStoredFile(key: string): Promise<Buffer> {
  return readFile(resolveKey(key));
}

// Suppression sans erreur si le fichier n'existe déjà plus.
export async function deleteStoredFile(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    await unlink(resolveKey(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error("Suppression du fichier impossible", key, error);
  }
}
