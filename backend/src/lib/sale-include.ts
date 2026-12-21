import type { Prisma } from "@prisma/client";

// Relations renvoyées avec une vente (liste, détail, et réponse des actions
// paiement / ajout / retour / annulation) pour que l'écran affiche partout la
// même chose.
export const saleDetailInclude = {
  client: { include: { animals: { orderBy: { name: "asc" } } } },
  animal: { select: { id: true, name: true, species: true } },
  seller: { select: { id: true, name: true } },
  location: true,
  items: { include: { product: true, service: { select: { id: true, name: true, category: true } } } },
  payments: { include: { createdBy: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
  cancelledBy: { select: { id: true, name: true } },
  returns: {
    include: {
      createdBy: { select: { id: true, name: true } },
      items: {
        include: {
          saleItem: { select: { unitLabel: true, unitPrice: true, product: { select: { name: true } }, service: { select: { name: true } } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.SaleInclude;
