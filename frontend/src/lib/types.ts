export type Role = "ADMIN" | "MODERATOR" | "SELLER";

export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number; totalPages: number };

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive?: boolean;
  createdAt?: string;
  onboardingCompletedAt?: string | null;
  seenGuides?: string[];
  // Renvoyé par la connexion et /auth/me : délai de déconnexion automatique
  idleTimeoutMinutes?: number;
};

export type UserSession = {
  id: string;
  userId: string;
  user: Pick<User, "id" | "name" | "email" | "role">;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  endedAt: string | null;
  // "IDLE" : fermée automatiquement après inactivité
  endReason?: string | null;
  // Admin ayant fermé la session (déconnexion forcée / compte désactivé) ; null si l'utilisateur s'est déconnecté lui-même
  endedBy?: { id: string; name: string } | null;
  // Session de l'admin qui consulte la page
  current: boolean;
};

export type Unit = { id: string; name: string; symbol: string | null };

// monthlyBudget : budget mensuel en Ar (tous emplacements), null = aucun.
// parent : catégorie principale d'une sous-catégorie (un seul niveau).
export type ExpenseCategory = {
  id: string;
  name: string;
  monthlyBudget?: string | null;
  isActive?: boolean;
  parentId?: string | null;
  parent?: { id: string; name: string } | null;
  // GET /expense-categories?stats=1 : dépenses du mois en cours et usages.
  stats?: {
    month: string;
    monthCount: number;
    monthTotal: number;
    expenseCount: number;
    recurringCount: number;
    childrenCount: number;
  };
};

export type Expense = {
  id: string;
  date: string;
  amount: string;
  categoryId: string;
  category: ExpenseCategory;
  // null : dépense globale (tous les emplacements)
  locationId: string | null;
  location: Location | null;
  method: "CASH" | "OTHER";
  note: string | null;
  createdBy: { id: string; name: string };
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: { id: string; name: string } | null;
  cancelReason: string | null;
  // Validation des grosses dépenses d'un vendeur (au-delà du plafond).
  approvalStatus: "NOT_REQUIRED" | "PENDING" | "APPROVED" | "REJECTED";
  decidedAt: string | null;
  decidedBy: { id: string; name: string } | null;
  decisionNote: string | null;
  // Dépense issue d'un modèle récurrent, pour le mois « AAAA-MM ».
  recurringExpense?: { id: string; name: string } | null;
  recurringMonth?: string | null;
  // Bénéficiaire : fournisseur enregistré ou nom libre.
  supplierId: string | null;
  supplier: { id: string; name: string } | null;
  payeeName: string | null;
  // Justificatif : numéro de pièce et fichier joint (receiptName vide = aucun).
  receiptNumber: string | null;
  receiptName: string | null;
  receiptMime: string | null;
  receiptSize: number | null;
};

export type Category = { id: string; name: string; code: string; description: string | null; parentId: string | null };

export type Supplier = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
};

export type ProductSellUnit = {
  id: string;
  productId: string;
  unitId: string;
  unit: Unit;
  conversionFactor: number;
  sellingPrice: string;
  barcode: string | null;
};

export type Location = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
};

export type ProductStock = {
  id: string;
  productId: string;
  locationId: string;
  location: Location;
  quantity: number;
  alertThreshold: number | null; // seuil propre à l'emplacement ; null = seuil du produit
};

export type ProductBatch = {
  id: string;
  productId: string;
  locationId: string;
  location: Location;
  expiryDate: string | null;
  quantityRemaining: number;
};

export type Product = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  categoryId: string;
  category: Category;
  unitId: string;
  unit: Unit;
  purchasePrice?: string;
  sellingPrice: string;
  alertThreshold: number;
  expiryRequired: boolean;
  isActive: boolean;
  sellUnits: ProductSellUnit[];
  stocks: ProductStock[];
  batches: ProductBatch[];
  createdAt: string;
};

export type Animal = {
  id: string;
  clientId: string;
  name: string;
  species: string;
  breed: string | null;
  birthDate: string | null;
  notes: string | null;
};

export type SaleAnimal = { id: string; name: string; species: string };

// Fiche de l'historique de soins d'un animal : soin vendu pour lui (saleItem)
// ou fiche saisie à la main. Décimaux renvoyés en texte.
export type CareRecord = {
  id: string;
  animalId: string;
  date: string;
  serviceId: string | null;
  service: { id: string; name: string; category: string | null } | null;
  saleItemId: string | null;
  saleItem: { id: string; quantity: number; unitLabel: string; sale: { id: string; cancelledAt: string | null } } | null;
  title: string | null;
  performedById: string | null;
  performedBy: { id: string; name: string } | null;
  weightKg: string | null;
  temperature: string | null;
  reason: string | null;
  diagnosis: string | null;
  treatment: string | null;
  notes: string | null;
  createdById: string;
  createdBy: { id: string; name: string };
  createdAt: string;
};

// GET /animals/:id : fiche, propriétaire, soins et achats faits pour l'animal.
export type AnimalDetail = Animal & {
  client: { id: string; name: string; phone: string };
  careRecords: CareRecord[];
  sales: {
    id: string;
    createdAt: string;
    totalAmount: string;
    cancelledAt: string | null;
    items: { id: string; quantity: number; unitLabel: string; subtotal: string; product: { name: string } | null; service: { name: string } | null }[];
  }[];
};

export type Client = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  // Client fidèle : remise en % sur ses achats (null = non).
  loyaltyPercent?: string | null;
  animals: Animal[];
};

export type ClientDetail = Client & { sales: Sale[] };

export type PurchaseOrderItem = {
  id: string;
  productId: string;
  product: Product;
  quantityOrdered: number;
  quantityReceived: number;
  unitPrice: string;
};

export type PurchaseOrder = {
  id: string;
  supplierId: string;
  supplier: Supplier;
  locationId: string;
  location: Location;
  status: "PENDING" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  orderDate: string;
  receivedAt: string | null;
  createdBy: { id: string; name: string };
  items: PurchaseOrderItem[];
};

// Soin du catalogue (consultation, vaccination…), vendu sans stock.
export type Service = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  // unité facturée : « acte », « jour », « séance »…
  unitLabel: string;
  price: string;
  isActive: boolean;
  // GET /services?stats=1 : quantité vendue et montant (ventes non annulées)
  stats?: { soldQuantity: number; revenue: number; lineCount: number };
};

// Une ligne vend soit un produit (product), soit un soin (service).
export type SaleItem = {
  id: string;
  productId: string | null;
  product: Product | null;
  serviceId?: string | null;
  service?: { id: string; name: string; category: string | null } | null;
  quantity: number;
  unitLabel: string;
  // listUnitPrice = prix catalogue ; unitPrice = prix facturé après la remise de ligne.
  listUnitPrice: string;
  unitPrice: string;
  subtotal: string;
  discountSource: "PROMOTION" | "LOYALTY" | "MANUAL" | null;
  discountLabel: string | null;
  // Quantité rapportée par le client (déjà déduite de quantity et subtotal).
  returnedQuantity: number;
};

export type SaleReturn = {
  id: string;
  amount: string;
  refundAmount: string;
  refundMethod: PaymentMethod | null;
  reason: string | null;
  createdBy: { id: string; name: string };
  createdAt: string;
  items: {
    id: string;
    saleItemId: string;
    quantity: number;
    amount: string;
    saleItem: { unitLabel: string; unitPrice: string; product: { name: string } | null; service?: { name: string } | null };
  }[];
};

export type PaymentMethod = "CASH" | "OTHER";

export type Payment = {
  id: string;
  amount: string;
  method: PaymentMethod;
  cashReceived: string | null;
  note: string | null;
  createdBy: { id: string; name: string };
  createdAt: string;
};

export type PaymentStatus = "PAID" | "PARTIAL" | "UNPAID";

export type CashSession = {
  id: string;
  locationId: string;
  location: Location;
  openingAmount: string;
  openedBy: { id: string; name: string };
  openedAt: string;
  expectedAmount: string | null;
  otherAmount: string | null;
  cashExpenses: string | null;
  otherExpenses: string | null;
  countedAmount: string | null;
  difference: string | null;
  note: string | null;
  closedBy: { id: string; name: string } | null;
  closedAt: string | null;
  liveCashCollected?: string | null;
  liveOtherCollected?: string | null;
  liveCashExpenses?: string | null;
  liveOtherExpenses?: string | null;
};

export type Sale = {
  id: string;
  clientId: string;
  client: Client;
  sellerId: string;
  seller: { id: string; name: string };
  locationId: string;
  location: Location;
  // totalAmount = somme des lignes − remise.
  totalAmount: string;
  discountAmount: string;
  discountReason: string | null;
  amountPaid: string;
  paymentStatus: PaymentStatus;
  createdAt: string;
  items: SaleItem[];
  payments: Payment[];
  cancelledAt: string | null;
  cancelledBy: { id: string; name: string } | null;
  cancelReason: string | null;
  returns?: SaleReturn[];
  // Animal du client concerné par la vente (facultatif).
  animalId?: string | null;
  animal?: SaleAnimal | null;
};

export type ClinicSettings = {
  id: string;
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  expiryAlertDays: number;
  slowMovingDays: number;
  sellerMaxDiscountPercent: number;
  expenseApprovalThreshold: number | null;
  updatedAt: string;
};

export type PromotionItem = {
  id: string;
  productId: string;
  sellUnitId: string | null;
  percent: string | null;
  price: string | null;
  product: { id: string; name: string; sellingPrice: string; unit: { name: string; symbol: string | null } };
  sellUnit: { id: string; sellingPrice: string; unit: { name: string; symbol: string | null } } | null;
};

export type Promotion = {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  locationId: string | null;
  location: { id: string; name: string } | null;
  isActive: boolean;
  createdBy: { id: string; name: string };
  items: PromotionItem[];
};

export type ReceptionBatch = {
  createdAt: string;
  createdBy: { id: string; name: string };
  lines: { productId: string; productName: string; unitLabel: string; quantity: number }[];
};

export type StockMovement = {
  id: string;
  productId: string;
  product: Product;
  locationId: string;
  location: Location;
  type: "PURCHASE_RECEPTION" | "SALE" | "ADJUSTMENT" | "TRANSFER_OUT" | "TRANSFER_IN" | "SALE_CANCELLATION" | "SALE_RETURN" | "INVENTORY";
  quantity: number;
  note: string | null;
  productBatch: { id: string; expiryDate: string | null } | null;
  createdBy: { id: string; name: string };
  createdAt: string;
};

export type StockTransfer = {
  id: string;
  productId: string;
  product: Product;
  fromLocationId: string;
  fromLocation: Location;
  toLocationId: string;
  toLocation: Location;
  quantity: number;
  note: string | null;
  productBatch: { id: string; expiryDate: string | null } | null;
  createdBy: { id: string; name: string };
  createdAt: string;
};

export type InventoryStatus = "DRAFT" | "VALIDATED" | "CANCELLED";

export type InventorySummary = {
  id: string;
  status: InventoryStatus;
  note: string | null;
  createdAt: string;
  validatedAt: string | null;
  cancelledAt: string | null;
  location: { id: string; name: string };
  category: { id: string; name: string } | null;
  createdBy: { name: string };
  validatedBy: { name: string } | null;
  lineCount: number;
  countedCount: number;
  differenceCount: number;
  differenceValue: number;
};

export type InventoryLine = {
  id: string;
  productId: string;
  countedQuantity: number | null;
  expiryDate: string | null;
  expectedQuantity: number | null;
  difference: number | null;
  unitCost: string | null;
  currentQuantity: number;
  currentExpiredQuantity: number;
  product: {
    id: string;
    name: string;
    sku: string | null;
    isActive: boolean;
    expiryRequired: boolean;
    purchasePrice: string;
    unit: { name: string; symbol: string | null };
    category: { name: string; code: string };
  };
};

export type InventoryDetail = Omit<InventorySummary, "lineCount" | "countedCount" | "differenceCount" | "differenceValue" | "category" | "createdBy" | "validatedBy"> & {
  category: { id: string; name: string; code: string } | null;
  createdBy: { id: string; name: string };
  validatedBy: { id: string; name: string } | null;
  lines: InventoryLine[];
};

// Modèle de dépense mensuelle (loyer, salaires, abonnements).
export type RecurringExpense = {
  id: string;
  name: string;
  categoryId: string;
  category: { id: string; name: string; parent?: { id: string; name: string } | null };
  // null : dépense globale (tous les emplacements)
  locationId: string | null;
  location: { id: string; name: string } | null;
  amount: string;
  method: "CASH" | "OTHER";
  supplierId: string | null;
  supplier: { id: string; name: string } | null;
  payeeName: string | null;
  note: string | null;
  dayOfMonth: number;
  startMonth: string;
  skippedMonths: string[];
  isActive: boolean;
};

// Rappel : un mois d'un modèle récurrent encore à enregistrer.
export type DueRecurringExpense = {
  recurringExpenseId: string;
  month: string;
  dueDay: string;
  overdue: boolean;
  name: string;
  amount: string;
  method: "CASH" | "OTHER";
  category: { id: string; name: string };
  location: { id: string; name: string } | null;
  supplier: { id: string; name: string } | null;
  payeeName: string | null;
  note: string | null;
};
