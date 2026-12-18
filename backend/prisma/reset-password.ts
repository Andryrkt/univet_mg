import { randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Commande de secours, à lancer sur le serveur quand personne ne peut se
// connecter en admin (ex. seul admin qui a oublié son mot de passe) :
//   npm run reset-password -- admin@univet.mg
// Génère un mot de passe provisoire (affiché une seule fois), ferme toutes les
// sessions du compte et le réactive s'il était désactivé. Sans email, liste
// les comptes admin.

// Sans caractères ambigus (0/O, 1/l/I) pour pouvoir le recopier sans erreur
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const LENGTH = 12;

function generatePassword() {
  return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

async function listAdmins() {
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: { email: true, name: true, isActive: true },
    orderBy: { email: "asc" },
  });
  console.log("Usage : npm run reset-password -- <email>\n");
  if (admins.length === 0) {
    console.log("Aucun compte admin. Utilisez « npm run create-admin » pour en créer un.");
    return;
  }
  console.log("Comptes admin :");
  for (const a of admins) console.log(`  ${a.email}  (${a.name}${a.isActive ? "" : ", désactivé"})`);
}

async function main() {
  const email = process.argv[2]?.trim();
  if (!email) {
    await listAdmins();
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, role: true, isActive: true } });
  if (!user) {
    console.error(`Aucun utilisateur avec l'email « ${email} ».`);
    await listAdmins();
    process.exitCode = 1;
    return;
  }

  const password = generatePassword();
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(password, 10), isActive: true },
  });
  const sessions = await prisma.userSession.updateMany({
    where: { userId: user.id, endedAt: null },
    data: { endedAt: new Date() },
  });

  console.log(`Mot de passe réinitialisé pour ${user.name} (${email}, ${user.role}).`);
  if (!user.isActive) console.log("Le compte était désactivé : il a été réactivé.");
  if (sessions.count > 0) console.log(`${sessions.count} session(s) ouverte(s) fermée(s).`);
  console.log(`\n  Mot de passe provisoire : ${password}\n`);
  console.log("Il n'est affiché qu'une fois. Connectez-vous avec, puis changez-le avec « Mot de passe » en haut de l'écran.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
