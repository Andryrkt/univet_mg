import type { Role } from "./types";

// Une étape met en surbrillance l'élément portant data-tour="<target>".
// Sans target, l'étape s'affiche au centre de l'écran (introduction).
// Une étape dont l'élément n'est pas affiché (droits, données vides…) est sautée.
export type GuideStep = {
  target?: string;
  title: string;
  text: string;
  roles?: Role[];
};

export type Guide = {
  id: string;
  // Motif de route react-router (ex. "/commandes/:id") ; absent pour la visite de bienvenue
  path?: string;
  title: string;
  summary: string;
  roles?: Role[];
  // Pour les pages de détail, sans lien direct depuis le menu
  howToOpen?: string;
  steps: GuideStep[];
};

const MANAGERS: Role[] = ["ADMIN", "MODERATOR"];
const ADMIN: Role[] = ["ADMIN"];

export const WELCOME_GUIDE_ID = "bienvenue";

export const guides: Guide[] = [
  {
    id: WELCOME_GUIDE_ID,
    title: "Visite de bienvenue",
    summary: "Découvrez le menu, l'organisation de l'application et où trouver de l'aide.",
    steps: [
      {
        target: "sidebar",
        title: "Bienvenue !",
        text: "Voici le menu principal : il regroupe toutes les fonctionnalités par catégorie (Catalogue, Achats, Stock, Ventes, Dépenses…). Cliquez sur un titre de catégorie pour la replier ou la déplier.",
      },
      {
        target: "nav-/",
        title: "Tableau de bord",
        text: "Vue d'ensemble : chiffres du jour, alertes de stock, produits qui périment bientôt, produits peu vendus.",
      },
      {
        target: "nav-/produits",
        title: "Produits",
        text: "Gérez vos produits, leurs prix, et ajustez le stock à tout moment.",
      },
      {
        target: "nav-/ventes",
        title: "Point de vente",
        text: "C'est ici que se font les ventes : ajoutez des produits au panier, choisissez le client et le mode de paiement. Le panier en cours est conservé si vous quittez la page.",
      },
      {
        target: "nav-/caisse",
        title: "Caisse",
        text: "Déclarez le fond de caisse en début de service, et clôturez-la en fin de service.",
      },
      {
        target: "nav-/utilisateurs",
        title: "Utilisateurs",
        text: "En tant qu'Admin, gérez les comptes et les rôles (Admin, Modérateur, Vendeur) de votre équipe ici.",
        roles: ADMIN,
      },
      {
        target: "guide-button",
        title: "Un guide sur chaque page",
        text: "À votre première visite d'une page, un guide vous en présente les éléments. Ce bouton le relance à tout moment.",
      },
      {
        target: "nav-/guide",
        title: "La page Guide",
        text: "Elle regroupe les guides de toutes les pages et les tâches courantes expliquées pas à pas. Vous pouvez y rejouer cette visite.",
      },
      {
        target: "header-user",
        title: "Votre profil",
        text: "Votre nom et votre rôle sont affichés ici, avec le bouton pour vous déconnecter. Par sécurité, vous êtes déconnecté automatiquement après 15 minutes sans activité (un avertissement s'affiche une minute avant).",
      },
      {
        target: "change-password",
        title: "Votre mot de passe",
        text: "Changez votre mot de passe à tout moment ici. Si vous l'avez oublié, demandez à un Admin de le réinitialiser.",
      },
    ],
  },

  // ── Général ──────────────────────────────────────────────────────────
  {
    id: "tableau-de-bord",
    path: "/",
    title: "Tableau de bord",
    summary: "Les chiffres du jour et les alertes à traiter : stock bas, péremptions proches, produits qui ne se vendent pas.",
    steps: [
      {
        title: "Tableau de bord",
        text: "C'est la page d'accueil : un coup d'œil chaque matin suffit pour savoir ce qui demande votre attention.",
      },
      {
        target: "dashboard-location",
        title: "Filtrer par emplacement",
        text: "Choisissez un emplacement pour n'afficher que ses chiffres : ventes, encaissé, dépenses, bénéfice, courbe, produits les plus vendus, caisse, créances et alertes de stock. « Tous les emplacements » additionne tout. Le choix est mémorisé sur cet ordinateur.",
      },
      {
        target: "dashboard-period",
        title: "Choisir la période",
        text: "Aujourd'hui, 7 derniers jours ou mois en cours : les chiffres juste en dessous (ventes, chiffre d'affaires, encaissé, dépenses, bénéfice) portent sur la période choisie. Caisses, créances et alertes montrent toujours la situation actuelle.",
      },
      {
        target: "dashboard-recurring",
        title: "Dépenses récurrentes",
        text: "N'apparaît que s'il reste des dépenses récurrentes (loyer, salaires…) à enregistrer ce mois-ci ou en retard. « Enregistrer » ouvre la page Dépenses.",
      },
      {
        target: "dashboard-pending-expenses",
        title: "Dépenses à valider",
        text: "Admin et Modérateur : les dépenses de vendeurs au-delà du plafond des Paramètres qui attendent votre décision. « Valider » ouvre la liste des dépenses à valider.",
      },
      {
        target: "dashboard-stats",
        title: "Les chiffres de la période",
        text: "Ventes et chiffre d'affaires (ventes annulées non comptées), encaissé par moyen de paiement, dépenses et nombre de produits actifs. Le chiffre d'affaires compte toutes les ventes, même à crédit ; l'encaissé ne compte que l'argent reçu. Admin et Modérateur voient aussi le bénéfice : ventes − coût d'achat des produits vendus − dépenses. Sur « Aujourd'hui », tout se remet à zéro chaque jour.",
      },
      {
        target: "dashboard-trend",
        title: "Courbe des ventes",
        text: "Chiffre d'affaires par jour sur les 7 ou 30 derniers jours (ventes annulées non comptées), avec l'évolution par rapport à la période précédente. Survolez une colonne pour le détail du jour ; « Tableau » affiche les chiffres jour par jour.",
      },
      {
        target: "dashboard-top-products",
        title: "Produits les plus vendus",
        text: "Les 5 produits qui ont rapporté le plus sur les 7 ou 30 derniers jours : montant, quantité vendue (en unité de stock, ventes à la boîte converties), nombre de ventes et part du chiffre d'affaires.",
      },
      {
        target: "dashboard-promotions",
        title: "Promotions",
        text: "Les promotions en cours à l'emplacement choisi (et celles valables partout) : produits et remise, date de fin (en orange les 3 derniers jours), et depuis leur début le nombre de ventes au prix promo, le montant vendu et la remise accordée. En dessous, les promotions des 14 prochains jours et celles terminées depuis moins de 7 jours avec leur résultat.",
      },
      {
        target: "dashboard-budgets",
        title: "Alerte budgets",
        text: "N'apparaît que si un budget mensuel est dépassé ou atteint 80 % ce mois-ci (tous emplacements) : jauge de chaque catégorie concernée et lien vers les budgets du rapport.",
      },
      {
        target: "dashboard-expenses",
        title: "Dépenses par mois",
        text: "Les dépenses des 6 derniers mois (annulées exclues) et les principales catégories du mois en cours, comparées au mois précédent (repère gris). Cliquez sur un mois pour voir ses catégories ; « Voir le rapport » ouvre le rapport complet.",
      },
      {
        target: "dashboard-cash",
        title: "État des caisses",
        text: "Pour chaque emplacement : caisse ouverte ou fermée. Si elle est ouverte, les espèces qui doivent s'y trouver en ce moment (fond + espèces encaissées − dépenses en espèces). Si elle est fermée, aucune vente n'est possible : ouvrez-la depuis « Caisse ».",
      },
      {
        target: "dashboard-receivables",
        title: "Créances clients",
        text: "Total restant dû sur les ventes à crédit ou partiellement payées, et les plus anciennes. Cliquez sur une vente pour l'ouvrir et encaisser le reste.",
      },
      {
        target: "dashboard-low-stock",
        title: "Alertes de stock bas",
        text: "Produits dont le stock vendable (lots périmés non comptés) est passé sous leur seuil d'alerte, par emplacement, ainsi que les produits encore jamais entrés en stock. Pensez à passer une commande fournisseur ou à faire un transfert. Cliquez sur une ligne pour ouvrir le produit (et « Ajuster le stock » à cet emplacement pour Admin et Modérateur).",
      },
      {
        target: "dashboard-expiring",
        title: "Produits qui périment bientôt",
        text: "Lots dont la date de péremption approche. Le nombre de jours d'alerte se règle dans Paramètres. En rouge : lots déjà périmés, non vendables. Cliquez sur un lot pour ouvrir directement « Ajuster le stock » du produit à cet emplacement, et le retirer ou corriger sa date.",
      },
      {
        target: "dashboard-slow",
        title: "Produits peu vendus",
        text: "Produits actifs sans vente depuis un certain temps (réglable dans Paramètres) : à mettre en avant ou à ne plus commander.",
      },
    ],
  },

  // ── Catalogue ────────────────────────────────────────────────────────
  {
    id: "soins",
    path: "/soins",
    title: "Soins",
    summary: "Le catalogue des soins (consultation, vaccination, chirurgie…) vendus au point de vente.",
    steps: [
      {
        title: "Soins",
        text: "Les soins du cabinet, avec leur prix. Ils se vendent au point de vente dans la même vente que les produits, sans stock. Les Admins et Modérateurs gèrent le catalogue ; les vendeurs le consultent.",
      },
      {
        target: "add",
        title: "Ajouter un soin",
        text: "Nom, catégorie (Consultation, Vaccination, Chirurgie…), prix et unité facturée : « acte », ou « jour » pour l'hospitalisation. Il est aussitôt proposé au point de vente.",
        roles: MANAGERS,
      },
      { target: "search", title: "Rechercher", text: "Par nom ou catégorie ; le menu à côté filtre une catégorie." },
      { target: "table", title: "La liste", text: "Chaque soin avec son prix, la quantité vendue et le montant (ventes annulées exclues)." },
      {
        target: "row-actions",
        title: "Les actions",
        text: "Modifiez un soin (un nouveau prix vaut pour les ventes suivantes), désactivez-le pour ne plus le proposer, ou supprimez-le s'il n'a jamais été vendu.",
        roles: MANAGERS,
      },
    ],
  },
  {
    id: "produits",
    path: "/produits",
    title: "Produits",
    summary: "Le catalogue : prix, catégories, unités, stock vendable par emplacement, unités de vente alternatives et ajustements de stock.",
    steps: [
      {
        title: "Produits",
        text: "Tous les produits du cabinet avec leur prix et leur stock vendable (lots périmés déduits), tous emplacements confondus. Un stock affiché en rouge est sous le seuil d'alerte ; « sur X en stock » apparaît quand une partie est périmée.",
      },
      {
        target: "add",
        title: "Ajouter un produit",
        text: "Créez un produit avec sa catégorie, son unité de stock (la plus petite unité vendue : comprimé, pièce, ml…), ses prix et son seuil d'alerte.",
        roles: MANAGERS,
      },
      {
        target: "product-filters",
        title: "Rechercher et filtrer",
        text: "Cherchez par nom, référence, code-barres (scannez directement dans le champ), catégorie ou unité, puis affinez : catégorie (sous-catégories comprises), emplacement (la colonne Stock montre alors le stock de cet emplacement), état du stock (rupture, stock bas, lots périmés, péremption proche, normal) produits actifs ou désactivés, et « En promotion » (promotions du jour). « Réinitialiser les filtres » efface tout.",
      },
      {
        target: "table",
        title: "La liste des produits",
        text: "Cliquez sur le nom d'un produit pour ouvrir sa fiche (ventes, lots, achats…). Le code à 3 lettres indique la catégorie. Les produits désactivés apparaissent grisés. Un badge rouge « X périmés » signale du stock périmé, non vendable. Cliquez sur un en-tête (Nom, Catégorie, Prix, Marge, Stock) pour trier ; un second clic inverse l'ordre.",
      },
      {
        target: "import-export",
        title: "Exporter et importer",
        text: "« Exporter » télécharge le catalogue en CSV pour un tableur (prix, seuils, stock par emplacement). « Importer » (Admin et Modérateur) crée ou met à jour des produits depuis un CSV au même format : un aperçu ligne par ligne s'affiche, et rien n'est enregistré tant qu'il reste une erreur.",
      },
      {
        target: "select-products",
        title: "Modifier les prix en masse",
        text: "Cochez des produits (la case de l'en-tête coche tous les produits filtrés, toutes pages comprises) puis cliquez sur « Modifier les prix » : hausse ou baisse en % ou en Ar, ou marge cible, avec arrondi. Un aperçu montre chaque nouveau prix avant d'appliquer.",
        roles: MANAGERS,
      },
      {
        target: "promo-badge",
        title: "Produits en promotion",
        text: "Le badge « Promo » signale une promotion valable aujourd'hui (ex. « Promo −10 % » ; « Promo ×2 » s'il y en a plusieurs). Survolez-le pour voir la promotion, l'emplacement et la date de fin. Avec un filtre Emplacement, seules les promotions de cet emplacement ou de tous sont prises en compte. Admin et Modérateur : un clic ouvre la page Promotions.",
      },
      {
        target: "margin",
        title: "La marge",
        text: "Prix de vente − prix d'achat pour l'unité de stock, et la part du prix de vente qu'elle représente. En rouge : vendu à perte ou sans marge. « Prix d'achat ? » : prix d'achat à 0, à compléter (il fausse aussi le bénéfice du tableau de bord). Triez sur « Marge » pour voir d'abord les moins rentables. La marge est aussi indiquée en saisissant les prix d'un produit et pour chaque unité de vente.",
        roles: MANAGERS,
      },
      {
        target: "stock-detail",
        title: "Stock par emplacement",
        text: "Cliquez sur le chiffre du stock pour déplier le détail par emplacement : vendable, périmé, en stock et seuil d'alerte (« produit » quand l'emplacement n'a pas de seuil propre ; il se règle dans « Modifier »). Les emplacements à 0 sont aussi listés, pour voir où réapprovisionner.",
      },
      {
        target: "row-actions",
        title: "Les actions",
        text: "Survolez une icône pour voir son nom : unités de vente (vendre aussi à la boîte, par ex.), ajuster le stock (corriger une quantité, ajouter une date de péremption, retirer un lot périmé ou corriger sa date), modifier, désactiver.",
        roles: MANAGERS,
      },
    ],
  },
  {
    id: "fiche-produit",
    path: "/produits/:id",
    title: "Fiche produit",
    summary: "Tout sur un produit : prix, ventes, stock par emplacement, lots, unités de vente, promotions, achats et mouvements.",
    howToOpen: "Cliquez sur le nom d'un produit dans la page Produits.",
    steps: [
      { title: "Fiche produit", text: "Toutes les informations d'un produit sur une seule page. « ← Produits » revient à la liste." },
      {
        target: "product-prices",
        title: "Prix",
        text: "Prix de vente par unité de stock. Admins et Modérateurs voient aussi le prix d'achat et la marge.",
      },
      {
        target: "product-sales",
        title: "Ventes",
        text: "Quantités vendues et chiffre d'affaires sur 30 et 90 jours (ventes non annulées, retours déduits), et date de la dernière vente.",
      },
      {
        target: "product-stock",
        title: "Stock et couverture",
        text: "Stock vendable (lots périmés déduits) et couverture : le nombre de jours que durera ce stock au rythme des ventes des 30 derniers jours. Utile pour savoir quand recommander.",
      },
      {
        title: "Lots, unités, achats et mouvements",
        text: "Plus bas : le stock de chaque emplacement, les lots avec leur date de péremption, les unités de vente et les promotions du jour. Admins et Modérateurs voient aussi les dernières commandes fournisseur (avec le prix payé) et les derniers mouvements de stock, et peuvent ajuster le stock ou modifier le produit depuis les boutons en haut.",
      },
    ],
  },
  {
    id: "categories",
    path: "/categories",
    title: "Catégories",
    summary: "Classer les produits en catégories et sous-catégories, chacune avec un code de 3 lettres.",
    roles: MANAGERS,
    steps: [
      {
        title: "Catégories",
        text: "Les catégories classent vos produits (Médicament, Alimentation…). Chacune a un code de 3 lettres affiché à côté des produits.",
      },
      { target: "add", title: "Ajouter une catégorie", text: "Créez une catégorie principale avec son nom et un code de 3 lettres (ex. MED pour Médicament)." },
      { target: "search", title: "Rechercher", text: "Filtrez par nom ou par code." },
      { target: "table", title: "L'arborescence", text: "Les sous-catégories apparaissent sous leur catégorie parente." },
      {
        target: "row-actions",
        title: "Les actions",
        text: "Ajoutez une sous-catégorie, modifiez ou supprimez. Une catégorie qui contient encore des produits ne peut pas être supprimée.",
      },
    ],
  },
  {
    id: "unites",
    path: "/unites",
    title: "Unités",
    summary: "Les unités de stock et de vente des produits (comprimé, flacon, boîte…).",
    roles: MANAGERS,
    steps: [
      {
        title: "Unités",
        text: "Les unités dans lesquelles vos produits sont stockés et vendus. Choisissez pour chaque produit la plus petite unité vendue.",
      },
      { target: "add", title: "Ajouter une unité", text: "Donnez un nom (Comprimé) et, si vous voulez, un symbole court (cp)." },
      { target: "search", title: "Rechercher", text: "Filtrez la liste des unités." },
      { target: "table", title: "La liste", text: "Les unités utilisées par des produits ne peuvent pas être supprimées." },
      { target: "row-actions", title: "Les actions", text: "Modifiez ou supprimez une unité." },
    ],
  },

  // ── Achats ───────────────────────────────────────────────────────────
  {
    id: "fournisseurs",
    path: "/fournisseurs",
    title: "Fournisseurs",
    summary: "Le carnet d'adresses des fournisseurs, nécessaire pour passer des commandes.",
    roles: MANAGERS,
    steps: [
      { title: "Fournisseurs", text: "Ajoutez un fournisseur avant de pouvoir lui passer une commande. Ses coordonnées servent aussi à le recontacter." },
      { target: "add", title: "Ajouter un fournisseur", text: "Nom, téléphone, email et adresse." },
      { target: "search", title: "Rechercher", text: "Retrouvez un fournisseur par son nom ou ses coordonnées." },
      { target: "table", title: "La liste", text: "Tous vos fournisseurs." },
      { target: "row-actions", title: "Les actions", text: "Modifiez ses coordonnées ou supprimez un fournisseur sans commande." },
    ],
  },
  {
    id: "reapprovisionnement",
    path: "/reapprovisionnement",
    title: "Réapprovisionnement",
    summary: "Les produits à recommander pour un emplacement, et la création des commandes fournisseurs en un clic.",
    roles: MANAGERS,
    steps: [
      {
        title: "Réapprovisionnement",
        text: "La liste des produits actifs qui ne tiendront pas jusqu'à la prochaine livraison, du plus urgent (rupture, couverture la plus courte) au moins urgent.",
      },
      {
        target: "replenishment-settings",
        title: "Réglages",
        text: "L'emplacement à réapprovisionner, la période de ventes qui donne le rythme (30, 60 ou 90 jours) et la durée que le stock doit couvrir, délai de livraison compris.",
      },
      {
        target: "replenishment-table",
        title: "Quantités suggérées",
        text: "À commander = ventes par jour × jours à couvrir + seuil d'alerte + 1, moins le stock vendable et ce qui est déjà en commande. Modifiez la quantité, le fournisseur (le dernier utilisé est proposé) ou le prix d'achat (le dernier payé) si besoin. Un produit sans seuil et sans vente sur la période n'apparaît pas.",
      },
      {
        target: "replenishment-create",
        title: "Créer les commandes",
        text: "Une commande fournisseur est créée par fournisseur pour les produits cochés, en attente de réception. Elles apparaissent dans « Commandes fournisseurs » et leurs quantités comptent aussitôt comme « en commande ».",
      },
    ],
  },
  {
    id: "commandes",
    path: "/commandes",
    title: "Commandes fournisseurs",
    summary: "Passer une commande à un fournisseur, puis la suivre jusqu'à sa réception complète.",
    roles: MANAGERS,
    steps: [
      {
        title: "Commandes fournisseurs",
        text: "Une commande décrit ce que vous attendez d'un fournisseur, pour un emplacement donné. Le stock n'augmente qu'à la réception.",
      },
      { target: "add", title: "Nouvelle commande", text: "Choisissez le fournisseur, l'emplacement de livraison, puis ajoutez les produits avec quantité et prix unitaire." },
      { target: "search", title: "Rechercher", text: "Filtrez par fournisseur, emplacement ou statut." },
      {
        target: "table",
        title: "Suivi des commandes",
        text: "Le statut indique où en est chaque commande : en attente, partiellement reçue, reçue ou annulée. Cliquez sur une commande pour l'ouvrir et la réceptionner.",
      },
    ],
  },
  {
    id: "commande-detail",
    path: "/commandes/:id",
    title: "Détail d'une commande",
    summary: "Réceptionner une commande (en une ou plusieurs fois), imprimer le bon de commande, clôturer ou annuler.",
    roles: MANAGERS,
    howToOpen: "Ouvrez une commande depuis la liste des Commandes fournisseurs.",
    steps: [
      { title: "Détail de la commande", text: "Tout ce qu'il faut pour recevoir la marchandise commandée." },
      {
        target: "po-actions",
        title: "Les actions",
        text: "Générez le bon de commande à envoyer au fournisseur. « Réceptionner » ajoute au stock les quantités saisies. Tant que rien n'est reçu, la commande peut être annulée ; si un solde ne sera jamais livré, clôturez-la.",
      },
      {
        target: "table",
        title: "Les lignes",
        text: "Pour chaque produit : quantité commandée, déjà reçue, et les champs pour saisir la quantité reçue aujourd'hui et sa date de péremption.",
      },
      { target: "po-receptions", title: "Historique des réceptions", text: "Chaque réception, avec son bon imprimable." },
    ],
  },

  // ── Stock ────────────────────────────────────────────────────────────
  {
    id: "emplacements",
    path: "/emplacements",
    title: "Emplacements",
    summary: "Les points de vente et lieux de stockage : chacun a son propre stock.",
    roles: MANAGERS,
    steps: [
      {
        title: "Emplacements",
        text: "Chaque emplacement (cabinet, annexe, dépôt…) a son propre stock par produit. Tout utilisateur peut travailler depuis n'importe quel emplacement actif.",
      },
      { target: "add", title: "Ajouter un emplacement", text: "Nom, adresse et téléphone." },
      { target: "search", title: "Rechercher", text: "Filtrez la liste." },
      { target: "table", title: "La liste", text: "Les emplacements désactivés apparaissent grisés." },
      {
        target: "row-actions",
        title: "Les actions",
        text: "Modifiez ou désactivez : un emplacement désactivé disparaît des listes de choix sans perdre son historique. Il peut être réactivé.",
      },
    ],
  },
  {
    id: "transferts",
    path: "/transferts-stock",
    title: "Transferts de stock",
    summary: "Déplacer du stock d'un emplacement à un autre.",
    roles: MANAGERS,
    steps: [
      { title: "Transferts de stock", text: "Pour réapprovisionner un emplacement à partir d'un autre." },
      {
        target: "transfer-form",
        title: "Nouveau transfert",
        text: "Choisissez le produit, l'emplacement de départ et d'arrivée, puis la quantité. Les dates de péremption des lots sont conservées à l'arrivée.",
      },
      { target: "search", title: "Rechercher", text: "Filtrez l'historique par produit ou emplacement." },
      { target: "table", title: "Historique", text: "Tous les transferts effectués, du plus récent au plus ancien." },
    ],
  },
  {
    id: "inventaires",
    path: "/inventaires",
    title: "Inventaires",
    summary: "Compter le stock réel d'un emplacement et corriger les écarts.",
    roles: MANAGERS,
    steps: [
      {
        title: "Inventaires",
        text: "Un inventaire compare le stock compté sur place au stock enregistré, puis corrige le stock pour chaque produit compté.",
      },
      {
        target: "add",
        title: "Nouvel inventaire",
        text: "Choisissez l'emplacement et, pour un inventaire partiel, une catégorie (sous-catégories comprises). Un seul inventaire peut être en cours par emplacement.",
      },
      {
        target: "table",
        title: "Historique",
        text: "Tous les inventaires avec leur état. Pour un inventaire validé : nombre d'écarts et valeur nette au prix d'achat (négative = perte). Cliquez sur une ligne pour l'ouvrir.",
      },
    ],
  },
  {
    id: "inventaire",
    path: "/inventaires/:id",
    title: "Saisie d'un inventaire",
    summary: "Saisir les quantités comptées, vérifier les écarts et valider.",
    howToOpen: "Ouvrez un inventaire depuis la page Inventaires.",
    roles: MANAGERS,
    steps: [
      {
        target: "inventory-table",
        title: "Saisir les quantités",
        text: "Tapez la quantité comptée de chaque produit, périmés compris ; Entrée passe au produit suivant. Les saisies sont enregistrées automatiquement : vous pouvez fermer la page et reprendre plus tard. Pour un surplus, indiquez la date de péremption du lot trouvé (obligatoire si le produit l'exige).",
      },
      {
        target: "inventory-filter",
        title: "Filtrer",
        text: "« Non comptés » pour voir ce qui reste à compter, « Écarts » pour vérifier les différences avant de valider.",
      },
      {
        target: "inventory-totals",
        title: "Bilan",
        text: "Produits comptés, écarts, surplus et manques, et leur valeur au prix d'achat.",
      },
      {
        target: "inventory-validate",
        title: "Valider",
        text: "Le stock de chaque produit compté devient la quantité comptée ; les produits non comptés ne changent pas. Les manques sont retirés des lots qui périment le plus tôt (périmés d'abord). Les corrections apparaissent dans « Mouvements de stock » (type « Inventaire »). Une validation ne s'annule pas. « Annuler l'inventaire » abandonne la saisie sans toucher au stock.",
      },
    ],
  },
  {
    id: "mouvements",
    path: "/mouvements-stock",
    title: "Mouvements de stock",
    summary: "Le journal de toutes les entrées et sorties de stock.",
    roles: MANAGERS,
    steps: [
      {
        title: "Mouvements de stock",
        text: "Chaque variation de stock est enregistrée ici : vente, réception, transfert, ajustement manuel, inventaire, annulation de vente…",
      },
      { target: "search", title: "Rechercher", text: "Filtrez par produit, emplacement ou type de mouvement." },
      {
        target: "table",
        title: "Le journal",
        text: "Date, produit, emplacement, type, quantité et utilisateur à l'origine du mouvement. Utile pour comprendre un écart de stock.",
      },
    ],
  },

  // ── Ventes ───────────────────────────────────────────────────────────
  {
    id: "promotions",
    path: "/promotions",
    title: "Promotions",
    summary: "Baisser le prix de produits pendant une période.",
    steps: [
      { title: "Promotions", text: "Les promotions s'appliquent d'elles-mêmes au point de vente pendant leur période, dans l'emplacement choisi ou partout." },
      {
        target: "promotions-new",
        title: "Nouvelle promotion",
        text: "Nom, période (dates incluses), emplacement, puis les produits : une remise en % (toutes les unités ou une seule) ou un prix promo pour une unité.",
      },
      {
        target: "table",
        title: "La liste",
        text: "État du jour : En cours, À venir, Terminée ou Désactivée. Désactivez une promotion pour la suspendre, modifiez-la ou supprimez-la ; les ventes déjà faites ne changent pas.",
      },
    ],
  },
  {
    id: "point-de-vente",
    path: "/ventes",
    title: "Point de vente",
    summary: "Enregistrer une vente : emplacement, panier, client, paiement.",
    steps: [
      { title: "Point de vente", text: "Une vente se fait en quatre étapes, de haut en bas." },
      {
        target: "sale-location",
        title: "1. L'emplacement",
        text: "D'où part la marchandise. Le stock affiché dépend de ce choix ; changer d'emplacement vide le panier. La caisse de cet emplacement doit être ouverte : sinon, un bandeau propose de l'ouvrir.",
      },
      {
        target: "sale-scan",
        title: "Scanner un code-barres",
        text: "Avec une douchette : cliquez dans ce champ et scannez l'emballage, le produit s'ajoute au panier (une unité de plus à chaque scan). Le code d'une boîte ajoute la boîte. Les codes se renseignent dans la fiche produit et dans « Unités de vente ».",
      },
      {
        target: "sale-product",
        title: "2. Les produits",
        text: "Ajoutez les produits au panier. L'unité (pièce, boîte…) et le stock disponible sont indiqués ; un produit sans stock est grisé.",
      },
      {
        target: "sale-service",
        title: "Les soins",
        text: "Consultation, vaccination, hospitalisation… Ajoutez les soins du catalogue dans la même vente que les produits : un seul ticket et un seul encaissement. Un soin n'a pas de stock.",
      },
      { target: "table", title: "Le panier", text: "Ajustez les quantités ou retirez une ligne." },
      {
        target: "sale-client",
        title: "3. Le client",
        text: "Par défaut : « Client de passage », pour une vente au comptoir sans fiche, payée intégralement. Pour une vente à crédit ou partielle, ou pour garder l'historique d'un client, choisissez-le : tapez son nom ou son numéro de téléphone, dans n'importe quel format (034…, +261 34…). S'il n'existe pas encore, « Nouveau client » le crée sans quitter la vente, avec ce que vous avez tapé déjà rempli. Si le client doit déjà de l'argent, le montant s'affiche sous son nom, et une confirmation est demandée avant une nouvelle vente à crédit ou partielle. Si le client a des animaux enregistrés, « Animal concerné » permet d'indiquer pour lequel est la vente (choisi d'office s'il n'en a qu'un).",
      },
      {
        target: "sale-payment",
        title: "4. Le paiement",
        text: "Payé intégralement, paiement partiel (le reste reste dû) ou à crédit. En espèces, saisissez le montant reçu pour voir le rendu. « Mixte » partage le paiement entre espèces et Mvola/carte. « + Accorder une remise » sous le total permet de baisser le prix de la vente (en Ar ou en %). Cliquez enfin sur « Valider la vente » : un récapitulatif propose d'imprimer le ticket ou d'enchaîner sur une nouvelle vente.",
      },
    ],
  },
  {
    id: "historique-ventes",
    path: "/historique-ventes",
    title: "Historique des ventes",
    summary: "Retrouver une vente, encaisser un impayé, ajouter des produits, imprimer ou annuler.",
    steps: [
      { title: "Historique des ventes", text: "Toutes les ventes, de la plus récente à la plus ancienne." },
      { target: "search", title: "Rechercher", text: "Par client, emplacement ou vendeur." },
      { target: "sales-dates", title: "Filtrer par date", text: "Limitez la liste à une période (du… au…)." },
      {
        target: "sales-filters",
        title: "Filtrer par statut, emplacement ou vendeur",
        text: "« Avec reste dû » regroupe les ventes partielles et impayées : pratique pour relancer les clients. Les filtres se combinent ; « Réinitialiser les filtres » les efface tous.",
      },
      {
        target: "sales-totals",
        title: "Totaux de la sélection",
        text: "Nombre de ventes, montant total, encaissé et reste dû calculés sur toutes les pages qui correspondent aux filtres. Les ventes annulées ne sont pas comptées dans les montants.",
      },
      {
        target: "sales-export",
        title: "Exporter en CSV",
        text: "Télécharge les ventes de la sélection (toutes les pages, mêmes filtres) dans un fichier à ouvrir avec Excel ou LibreOffice : date, client, emplacement, vendeur, statut, montants, modes de paiement et articles.",
      },
      {
        target: "table",
        title: "Les ventes",
        text: "Un badge signale les ventes partiellement payées ou impayées. Cliquez sur une vente pour l'ouvrir : enregistrer un paiement, ajouter des produits, imprimer la facture ou le ticket, ou l'annuler (Admin et Modérateur).",
      },
    ],
  },
  {
    id: "caisse",
    path: "/caisse",
    title: "Caisse",
    summary: "Ouvrir la caisse avec un fond de départ, la clôturer en fin de service et contrôler l'écart.",
    steps: [
      { title: "Caisse", text: "Une caisse par emplacement : ouverte en début de service, clôturée en fin de service. Aucune vente ni aucun encaissement n'est possible caisse fermée." },
      { target: "cash-location", title: "L'emplacement", text: "Choisissez la caisse de quel emplacement vous gérez." },
      {
        target: "cash-form",
        title: "Ouvrir ou clôturer",
        text: "À l'ouverture, déclarez le fond de caisse. À la clôture, saisissez l'argent réellement compté : l'application calcule le montant théorique (fond + ventes en espèces − dépenses en espèces) et l'écart.",
      },
      { target: "table", title: "Historique", text: "Les sessions de caisse précédentes avec leurs écarts." },
    ],
  },
  {
    id: "clients",
    path: "/clients",
    title: "Clients",
    summary: "Les fiches clients et leurs animaux.",
    steps: [
      { title: "Clients", text: "Le fichier de vos clients. Un client est nécessaire pour chaque vente." },
      { target: "add", title: "Ajouter un client", text: "Au minimum un nom et un téléphone." },
      { target: "search", title: "Rechercher", text: "Par nom, téléphone ou email." },
      { target: "table", title: "La liste", text: "Cliquez sur le nom d'un client pour ouvrir sa fiche : ses animaux et l'historique de ses achats." },
    ],
  },
  {
    id: "animal-detail",
    path: "/animaux/:id",
    title: "Fiche animal",
    summary: "L'historique de soins d'un animal, son poids et ses achats.",
    howToOpen: "Cliquez sur le nom d'un animal dans la fiche de son propriétaire (page Clients).",
    steps: [
      { title: "Fiche animal", text: "L'espèce, la race, l'âge et le propriétaire de l'animal, puis son historique de soins et ses achats." },
      {
        target: "animal-summary",
        title: "En un coup d'œil",
        text: "Le dernier poids enregistré (et l'écart avec la pesée précédente), le nombre de soins et d'achats.",
      },
      {
        target: "add",
        title: "Ajouter une fiche",
        text: "Pour un contrôle, une pesée ou un soin fait sans vente : date, soin du catalogue ou intitulé libre, qui l'a réalisé, poids, température, motif, diagnostic, traitement et notes.",
      },
      {
        target: "animal-care",
        title: "Historique de soins",
        text: "Du plus récent au plus ancien. Un soin vendu pour cet animal crée sa fiche automatiquement (« facturé ») : cliquez sur « À compléter » pour noter le poids, la température, le diagnostic et le traitement. Une fiche facturée ne se supprime pas ; si la vente est annulée, une fiche vide disparaît et une fiche complétée reste, marquée « vente annulée ».",
      },
      { target: "animal-purchases", title: "Achats", text: "Les ventes où cet animal a été choisi, avec les produits et les soins ; cliquez pour ouvrir la vente." },
    ],
  },
  {
    id: "client-detail",
    path: "/clients/:id",
    title: "Fiche client",
    summary: "Les animaux d'un client et l'historique de ses achats.",
    howToOpen: "Cliquez sur le nom d'un client dans la page Clients.",
    steps: [
      { title: "Fiche client", text: "Les coordonnées du client, ses animaux et ses achats." },
      {
        target: "client-loyalty",
        title: "Client fidèle",
        text: "Admins et Modérateurs : « Marquer comme fidèle » avec un pourcentage. La remise s'applique ensuite d'office au point de vente, dans tous les emplacements, sauf si une promotion est plus avantageuse.",
      },
      {
        target: "client-animals",
        title: "Animaux",
        text: "Ajoutez ses animaux : nom, espèce, race et notes. Cliquez sur le nom d'un animal pour ouvrir sa fiche et son historique de soins.",
      },
      {
        target: "client-purchases",
        title: "Historique des achats",
        text: "Toutes ses ventes, de la plus récente à la plus ancienne. Le reste dû est indiqué en rouge sur les ventes pas entièrement payées ; cliquez sur une vente pour l'ouvrir et encaisser.",
      },
    ],
  },

  // ── Dépenses ─────────────────────────────────────────────────────────
  {
    id: "depenses",
    path: "/depenses",
    title: "Dépenses",
    summary: "Enregistrer les sorties d'argent du cabinet (loyer, salaires, transport…).",
    steps: [
      { title: "Dépenses", text: "Chaque sortie d'argent du cabinet, classée par catégorie." },
      {
        target: "expense-form",
        title: "Nouvelle dépense",
        text: "Catégorie, emplacement, montant, mode de paiement, bénéficiaire (un fournisseur ou un nom libre : propriétaire, JIRAMA, prestataire…) et note éventuelle. Une dépense en espèces sort du tiroir : la caisse de l'emplacement doit être ouverte, le formulaire affiche les espèces disponibles et refuse un montant supérieur. Sinon, choisissez « Autre ». Pour une dépense qui concerne tout le cabinet (comptable, assurance, abonnement…), choisissez l'emplacement « Global (tous les emplacements) » : elle se paie alors en « Autre ».",
      },
      {
        target: "expense-recurring-due",
        title: "Dépenses récurrentes à enregistrer",
        text: "Loyer, salaires, abonnements… : à partir du jour prévu, chaque mois non encore saisi apparaît ici (« En retard » pour un mois passé). « Enregistrer » préremplit le formulaire : vérifiez le montant puis enregistrez. Admin et Modérateur peuvent « Ignorer ce mois ».",
      },
      {
        target: "expense-budget",
        title: "Budget de la catégorie",
        text: "Si la catégorie choisie a un budget mensuel, le formulaire affiche ce qui a déjà été dépensé ce mois-ci et prévient si la nouvelle dépense le ferait dépasser (sans l'empêcher).",
      },
      {
        target: "expense-approval",
        title: "Dépense à valider",
        text: "Si un plafond est fixé dans Paramètres, la dépense d'un vendeur au-delà de ce montant reste « à valider » : elle ne compte pas tant qu'un Admin ou un Modérateur ne l'a pas validée. En espèces, ne sortez pas l'argent avant la validation : il est déduit de la caisse à ce moment-là.",
      },
      {
        target: "expense-receipt",
        title: "Justificatif",
        text: "Joignez la photo ou le PDF du reçu (10 Mo au maximum) et notez son numéro de pièce. Sur téléphone, la photo peut être prise directement ; une photo lourde est réduite automatiquement.",
      },
      {
        target: "expense-filters",
        title: "Rechercher et filtrer",
        text: "Recherche par catégorie, bénéficiaire, emplacement, note, auteur ou n° de pièce, et filtres par période (date de la dépense), catégorie, emplacement (ou « Dépenses globales uniquement »), mode de paiement, auteur, justificatif (avec ou sans fichier joint) et statut (comptées, à valider, refusées, annulées). « Réinitialiser les filtres » efface tout.",
      },
      {
        target: "expense-totals",
        title: "Totaux de la sélection",
        text: "Nombre de dépenses et montants (total, espèces, autre) de toute la sélection, toutes pages confondues. Les dépenses annulées sont signalées à part et ne comptent pas dans les montants. Filtré sur un emplacement, le montant des dépenses globales (non comptées dans cet emplacement) est indiqué à part.",
      },
      {
        target: "expense-export",
        title: "Exporter (CSV)",
        text: "Télécharge les dépenses de la sélection (mêmes filtres, toutes les pages) dans un fichier ouvrable avec Excel ou LibreOffice. Les dépenses annulées y figurent avec la mention « Annulée », le motif et l'auteur de l'annulation.",
      },
      {
        target: "table",
        title: "Historique",
        text: "Toutes les dépenses enregistrées. Admin et Modérateur valident ou refusent (avec un motif) les dépenses « à valider » ; une dépense refusée reste visible, barrée, sans compter. Le trombone de la colonne « Pièce » ouvre le justificatif (aperçu, téléchargement) ; l'auteur de la dépense ou un Admin/Modérateur peut y joindre, remplacer ou retirer le fichier et corriger le numéro. « Annuler » retire une dépense saisie par erreur (motif obligatoire) : elle reste visible, barrée, mais ne compte plus. Un vendeur peut annuler ses propres dépenses le jour même, tant que la caisse n'est pas clôturée ; Admin et Modérateur, toujours.",
      },
    ],
  },
  {
    id: "rapport-depenses",
    path: "/depenses/rapport",
    title: "Rapport des dépenses",
    summary: "Évolution des dépenses mois par mois et répartition par catégorie, comparée au mois précédent.",
    steps: [
      {
        title: "Rapport des dépenses",
        text: "Où part l'argent du cabinet et comment cela évolue. Les dépenses annulées ne sont pas comptées.",
      },
      {
        target: "expense-report-filters",
        title: "Emplacement et période",
        text: "Un emplacement ou tous, sur les 6 ou 12 derniers mois (mois en cours inclus).",
      },
      {
        target: "expense-report-summary",
        title: "Le mois choisi",
        text: "Total du mois choisi et variation par rapport au mois précédent, total du mois précédent et moyenne mensuelle de la période. Attention : le mois en cours n'est pas terminé.",
      },
      {
        target: "expense-report-months",
        title: "Dépenses par mois",
        text: "Une colonne par mois ; survolez-la pour le détail espèces / autre et la variation. Cliquez sur un mois pour le choisir. « Tableau » affiche les mêmes chiffres en liste.",
      },
      {
        target: "expense-report-budgets",
        title: "Budgets",
        text: "Pour chaque catégorie qui a un budget mensuel : jauge de ce qui est dépensé dans le mois choisi (tous emplacements). Bleu : normal ; orange : 80 % atteints ; rouge : dépassé. Les dépenses encore à valider sont indiquées à part. Le budget d'une catégorie principale inclut ses sous-catégories. Les budgets se fixent dans « Catégories de dépenses ».",
      },
      {
        target: "expense-report-categories",
        title: "Par catégorie",
        text: "Pour le mois choisi : montant de chaque catégorie (barre bleue), montant du mois précédent (repère gris) et variation. Une catégorie sans dépense ce mois-ci mais présente le mois précédent apparaît à zéro. « Tableau » ajoute la part du mois et l'écart en Ar.",
      },
    ],
  },
  {
    id: "depenses-recurrentes",
    path: "/depenses/recurrentes",
    title: "Dépenses récurrentes",
    summary: "Les dépenses de chaque mois (loyer, salaires, abonnements) avec un rappel pour les enregistrer.",
    roles: MANAGERS,
    steps: [
      {
        title: "Dépenses récurrentes",
        text: "Un modèle par dépense mensuelle. Rien n'est enregistré automatiquement : chaque mois, un rappel propose de la saisir, en passant par les contrôles habituels (caisse ouverte pour les espèces, validation au-delà du plafond).",
      },
      {
        target: "recurring-add",
        title: "Nouvelle dépense récurrente",
        text: "Nom, catégorie, emplacement, montant habituel, mode de paiement, bénéficiaire, jour du rappel (1 à 28) et premier mois concerné.",
      },
      {
        target: "recurring-table",
        title: "Les modèles",
        text: "Modifiez un modèle (nouveau loyer…), désactivez-le pour suspendre ses rappels, ou supprimez-le : les dépenses déjà enregistrées sont conservées.",
      },
    ],
  },
  {
    id: "categories-depenses",
    path: "/categories-depenses",
    title: "Catégories de dépenses",
    summary: "Les catégories proposées lors de l'enregistrement d'une dépense.",
    roles: MANAGERS,
    steps: [
      {
        title: "Catégories de dépenses",
        text: "Classez vos dépenses (loyer, salaires, transport, fournitures…), avec des sous-catégories si besoin, par exemple Charges › Électricité.",
      },
      {
        target: "add",
        title: "Ajouter une catégorie",
        text: "Elle sera aussitôt proposée dans la page Dépenses. Choisissez une catégorie principale pour en faire une sous-catégorie (un seul niveau), et fixez si vous voulez un budget mensuel (facultatif, tous emplacements confondus).",
      },
      { target: "search", title: "Rechercher", text: "Filtrez la liste. Cochez « Afficher les désactivées » pour revoir les catégories désactivées." },
      {
        target: "table",
        title: "La liste",
        text: "Pour chaque catégorie : nombre et total des dépenses du mois en cours, budget mensuel et statut. Le total d'une catégorie principale inclut ses sous-catégories, et son budget les couvre aussi.",
      },
      {
        target: "row-actions",
        title: "Les actions",
        text: "Ajoutez une sous-catégorie, modifiez (nom, catégorie principale, budget), désactivez ou réactivez. Une catégorie désactivée n'est plus proposée pour les nouvelles dépenses, mais son historique reste. Seule une catégorie jamais utilisée peut être supprimée.",
      },
    ],
  },

  // ── Administration ───────────────────────────────────────────────────
  {
    id: "utilisateurs",
    path: "/utilisateurs",
    title: "Utilisateurs",
    summary: "Les comptes de l'équipe et leurs rôles.",
    roles: ADMIN,
    steps: [
      {
        title: "Utilisateurs",
        text: "Admin : accès complet. Modérateur : catalogue, achats, stock et ventes. Vendeur : ventes, clients et caisse.",
      },
      { target: "add", title: "Ajouter un utilisateur", text: "Nom, email, mot de passe initial (au moins 8 caractères, à lui communiquer) et rôle." },
      { target: "search", title: "Rechercher", text: "Par nom, email ou rôle." },
      { target: "table", title: "La liste", text: "Les comptes désactivés apparaissent grisés." },
      {
        target: "row-actions",
        title: "Les actions",
        text: "La clé réinitialise le mot de passe d'un utilisateur qui l'a oublié (il est déconnecté partout). Désactiver un compte l'empêche de se connecter, sans perdre son historique ; il peut être réactivé.",
      },
    ],
  },
  {
    id: "connexions",
    path: "/connexions",
    title: "Connexions",
    summary: "Qui est connecté en ce moment, l'historique des connexions et la déconnexion forcée.",
    roles: ADMIN,
    steps: [
      { title: "Connexions", text: "Le suivi des connexions à l'application. La page se met à jour toute seule toutes les 30 secondes." },
      {
        target: "connections-online",
        title: "En ligne maintenant",
        text: "Les utilisateurs actifs dans les 5 dernières minutes, avec leur appareil. L'icône de déconnexion ferme leur session : ils reviennent à l'écran de connexion.",
      },
      {
        target: "connections-history",
        title: "Historique",
        text: "Toutes les connexions, filtrables par utilisateur : heure, durée, appareil, et comment la session s'est terminée (déconnexion, inactivité de 15 minutes, ou fermée par un admin).",
      },
    ],
  },
  {
    id: "parametres",
    path: "/parametres",
    title: "Paramètres",
    summary: "Les informations du cabinet et les seuils d'alerte du tableau de bord.",
    roles: ADMIN,
    steps: [
      {
        title: "Paramètres du cabinet",
        text: "Le nom, les coordonnées et les seuils d'alerte. Le nom et les coordonnées apparaissent sur les factures et tickets.",
      },
      {
        target: "settings-form",
        title: "Le formulaire",
        text: "En bas, réglez le nombre de jours avant péremption pour l'alerte, le nombre de jours sans vente pour « Produits peu vendus », la remise maximale d'un vendeur et le plafond au-delà duquel ses dépenses doivent être validées (vide = aucune validation). Cliquez sur Enregistrer.",
      },
    ],
  },
];

export function getGuide(id: string) {
  return guides.find((g) => g.id === id);
}

export function canSeeGuide(guide: Guide, role: Role) {
  return !guide.roles || guide.roles.includes(role);
}
