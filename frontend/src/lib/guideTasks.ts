// Tâches courantes expliquées pas à pas (page Guide)
export type GuideTable = { headers: string[]; rows: string[][] };
// table : tableau affiché après le texte (ex. matrice des droits par rôle)
export type GuideTask = { id: string; title: string; content: string[]; table?: GuideTable; notes?: string[] };

export const guideTasks: GuideTask[] = [
  {
    id: "vente",
    title: "Faire une vente (point de vente)",
    content: [
      "La caisse de l'emplacement doit être ouverte (voir « Ouvrir et clôturer la caisse »). Sinon, un bandeau « Ouvrir la caisse » s'affiche et la vente est bloquée.",
      "Allez dans « Point de vente », choisissez l'emplacement puis ajoutez les produits au panier (cherchez par nom, l'unité de vente — pièce, boîte… — est indiquée entre parenthèses). Avec une douchette, cliquez dans « Scanner un code-barres » et scannez chaque article : il s'ajoute au panier, une unité de plus à chaque scan.",
      "Le client est « Client de passage » par défaut : pas besoin de créer une fiche pour un achat ponctuel. Une vente au client de passage doit être payée intégralement.",
      "Quand vous choisissez un client qui doit déjà de l'argent, le montant dû s'affiche en orange sous son nom. Avant une nouvelle vente à crédit ou partielle, l'application rappelle ce montant et demande confirmation. La fiche du client indique aussi son reste dû, vente par vente.",
      "Pour une vente à crédit ou partielle, ou pour suivre les achats d'un client, choisissez-le : tapez son nom ou son numéro de téléphone (034 12 345 67, 0341234567 et +261 34 12 345 67 le retrouvent tous). S'il n'existe pas, la liste propose « + Nouveau client » avec le nom ou le numéro tapé déjà rempli. Si le numéro saisi appartient déjà à un client, l'application le signale et propose de le choisir.",
      "Si le client a des animaux enregistrés sur sa fiche, choisissez l'« Animal concerné » (facultatif, choisi d'office s'il n'en a qu'un). L'animal apparaît dans l'historique, sur la facture et le ticket, et sur la fiche du client. Oublié ? Vous pouvez le changer ensuite dans le détail de la vente.",
      "Remise sur un produit : saisissez un pourcentage dans la colonne « Remise » de la ligne. Les promotions en cours et la remise du client fidèle s'appliquent d'elles-mêmes (badge « Promo » ou « Fidélité », ancien prix barré). Sur chaque produit, seule la remise la plus avantageuse pour le client est retenue : elles ne se cumulent pas.",
      "Pour accorder une remise sur l'ensemble de la vente, cliquez sur « + Accorder une remise » sous le total : saisissez un montant en Ar ou un pourcentage, et un motif si besoin. Le total et le montant à payer sont recalculés ; la remise apparaît sur la facture, le ticket, dans le détail de la vente et dans l'export. En cas de retour de produits, la remise est répartie au prorata : le client n'est remboursé que de ce qu'il a réellement payé.",
      "Choisissez comment le client paie : Payé intégralement, Paiement partiel (le reste reste dû), ou à crédit s'il n'a pas de quoi payer maintenant.",
      "Si le client paie une partie par Mvola ou carte et le reste en espèces, choisissez « Mixte » : saisissez la part « Autre », la part en espèces est calculée (et le rendu si vous indiquez le montant reçu). Chaque part est comptée dans son mode à la clôture de caisse et apparaît sur la facture et le ticket.",
      "En paiement intégral en espèces, indiquez le montant reçu si le client vous donne plus que le total : le rendu à remettre s'affiche automatiquement.",
      "Cliquez sur « Valider la vente ». Un récapitulatif s'affiche (total, payé, rendu à remettre, reste dû) avec « Imprimer le ticket », « Facture » et « Nouvelle vente », qui vide l'écran pour le client suivant sans quitter le point de vente. « Voir dans l'historique » ouvre le détail de la vente.",
      "Cochez « Imprimer le ticket automatiquement » dans ce récapitulatif pour que le ticket s'ouvre et s'imprime dès chaque validation (réglage propre à ce navigateur). Si le navigateur bloque l'ouverture d'onglets, utilisez le bouton « Imprimer le ticket ».",
      "Le panier en cours est conservé : si vous changez de page, rechargez ou êtes déconnecté pour inactivité, vous le retrouvez (produits, client, animal, remise) en revenant au point de vente, pendant 24 h. Il est propre à chaque utilisateur. Les prix et le stock sont recalculés au retour ; un produit désactivé entre-temps est retiré. « Vider le panier » repart de zéro.",
    ],
  },
  {
    id: "impayes",
    title: "Gérer les impayés et les ventes à crédit",
    content: [
      "Dans « Historique des ventes », les ventes non entièrement payées affichent un badge Partiel ou Impayé. Le filtre « Statut → Avec reste dû » ne montre qu'elles ; le lien « Voir toutes » de l'encadré « Créances clients » du tableau de bord y mène directement.",
      "Cliquez sur la vente pour l'ouvrir : un formulaire « Enregistrer un paiement » permet d'ajouter l'argent reçu quand le client revient payer, avec le mode de paiement (espèces ou autre).",
      "Le même écran permet d'ajouter des produits à une vente déjà validée si le client en veut d'autres pendant qu'il est encore au comptoir.",
    ],
  },
  {
    id: "annulation",
    title: "Annuler une vente",
    content: [
      "Réservé aux Admins et Modérateurs. Dans le détail d'une vente (Historique des ventes), cliquez sur « Annuler cette vente ».",
      "Le stock vendu est automatiquement remis en stock. Si de l'argent avait déjà été encaissé, un rappel s'affiche pour penser au remboursement.",
    ],
  },
  {
    id: "remises",
    title: "Remises, clients fidèles et promotions",
    content: [
      "Trois remises peuvent baisser le prix d'un produit : une promotion en cours, la remise fidélité du client et une remise manuelle saisie au point de vente. Elles ne se cumulent pas : sur chaque ligne, la plus avantageuse pour le client est appliquée. Une remise sur l'ensemble de la vente peut s'y ajouter.",
      "Client fidèle (Admins et Modérateurs) : sur la fiche du client, « Marquer comme fidèle » et indiquez son pourcentage. Dès qu'un vendeur choisit ce client au point de vente, un encadré « Client fidèle : X % de remise » s'affiche et la remise s'applique dans tous les emplacements. Les clients fidèles portent un badge dans la liste des clients.",
      "Dans « Produits », un badge « Promo » signale les produits en promotion aujourd'hui (survolez-le pour le détail) et la case « En promotion » n'affiche qu'eux.",
      "Promotions (Admins et Modérateurs) : menu Ventes → « Promotions ». Donnez un nom, une période (dates incluses), un emplacement ou tous, puis les produits : soit une remise en %, pour toutes les unités ou une seule, soit un prix promo pour une unité. Une promotion peut être désactivée sans être supprimée. La supprimer ne change pas les ventes déjà faites.",
      "Remise manuelle : un vendeur peut accorder au plus le pourcentage réglé dans Paramètres → « Remise maximale d'un vendeur » (10 % par défaut), sur un produit comme sur l'ensemble de la vente. Les Admins et Modérateurs n'ont pas de limite.",
      "Chaque ligne garde son prix normal, son prix facturé et l'origine de la remise : visibles dans le détail de la vente, sur la facture, le ticket et dans l'export.",
    ],
  },
  {
    id: "retour",
    title: "Reprendre une partie des produits (retour)",
    content: [
      "Réservé aux Admins et Modérateurs. Dans le détail d'une vente (Historique des ventes), cliquez sur « Retour de produits » et indiquez la quantité reprise pour chaque produit.",
      "Le stock est remis dans les lots d'où il était sorti et le total de la vente baisse. Si le client avait déjà payé plus que le nouveau total, l'écran affiche le montant à lui rembourser (espèces ou autre) : la caisse de l'emplacement doit être ouverte, et le remboursement est déduit des espèces attendues à la clôture. Sinon, son reste dû diminue simplement.",
      "Si le client rapporte tout, annulez plutôt la vente. Chaque retour reste visible dans le détail de la vente (date, auteur, produits, montant remboursé, motif) et dans « Mouvements de stock » (type « Retour client »).",
    ],
  },
  {
    id: "stock",
    title: "Gérer le stock d'un produit",
    content: [
      "Dans « Produits », l'icône « Ajuster le stock » (plus/moins) de chaque ligne permet de corriger une quantité (positive pour ajouter, négative pour retirer), avec un motif optionnel.",
      "Exporter et importer le catalogue : dans « Produits », « Exporter » télécharge un CSV (ouvrable dans Excel ou LibreOffice) avec référence, nom, catégorie, unité, prix, seuil, péremption obligatoire, actif et stock par emplacement. Pour créer ou modifier beaucoup de produits, le plus simple est d'exporter, de modifier le fichier puis « Importer » (Admin et Modérateur). Un produit est retrouvé par sa référence, sinon par son nom, sinon il est créé ; une cellule vide garde la valeur actuelle ; les catégories (par code ou nom) et unités doivent exister ; les colonnes de stock sont ignorées (utilisez un inventaire). L'aperçu indique pour chaque ligne : nouveau, modifié (avec les champs), inchangé ou erreur ; l'import n'est possible qu'une fois toutes les erreurs corrigées.",
      "Codes-barres (Admin et Modérateur) : dans « Modifier » d'un produit, cliquez dans « Code-barres » et scannez l'emballage avec la douchette (ou tapez le code). Une boîte a souvent son propre code : dans « Unités de vente », renseignez-le à l'ajout ou cliquez sur « Code-barres » à côté d'une unité existante. Un code ne peut appartenir qu'à un seul produit ou unité. Ensuite, au point de vente, scanner l'emballage ajoute directement le bon produit dans la bonne unité ; dans « Produits », scanner dans la recherche retrouve le produit. Les codes peuvent aussi être importés (colonne « Code-barres » du CSV) : dans Excel, mettez cette colonne au format Texte, sinon les longs codes sont abîmés (3,76E+12).",
      "Modifier plusieurs prix d'un coup (Admin et Modérateur) : filtrez si besoin (ex. une catégorie), cochez les produits — la case de l'en-tête coche tous les produits filtrés — puis « Modifier les prix ». Choisissez le prix de vente ou d'achat, puis : augmenter ou baisser de X % (−10 pour baisser), de X Ar, ou appliquer une marge de X % (prix de vente calculé depuis le prix d'achat). Choisissez l'arrondi (1, 10, 50 ou 100 Ar) et, pour le prix de vente, si les unités de vente suivent. L'aperçu affiche l'ancien et le nouveau prix ; les produits ignorés (prix d'achat manquant, prix inchangé…) sont indiqués. Les ventes passées ne changent pas.",
      "Admin et Modérateur voient la colonne « Marge » : prix de vente moins prix d'achat (pour l'unité de stock), en Ar et en part du prix de vente. Une marge en rouge signale une vente à perte ou sans marge ; « Prix d'achat ? » un prix d'achat à 0 à compléter. Dans « Unités de vente », chaque unité affiche sa propre marge (ex. une boîte de 10 vendue moins cher que 10 pièces achetées).",
      "Pour tout voir d'un produit, cliquez sur son nom dans « Produits » : la fiche produit montre ses prix et sa marge, ses ventes sur 30 et 90 jours, son stock vendable et sa couverture en jours, le stock de chaque emplacement, ses lots et dates de péremption, ses unités de vente et promotions, et (Admin et Modérateur) ses derniers achats fournisseurs et mouvements de stock.",
      "La colonne « Stock vendable » ne compte pas les lots périmés ; sous le chiffre, « sur X en stock » indique la quantité réelle quand une partie est périmée. Cliquez sur le chiffre pour voir chaque emplacement (vendable, périmé, en stock) ; le lien « Ajuster » d'une ligne (Admin et Modérateur) ouvre l'ajustement directement à cet emplacement.",
      "Pour retrouver vite les produits à traiter, utilisez les filtres au-dessus de la liste : « Stock » → « En rupture » ou « Stock bas » (calculés sur le stock vendable, lots périmés déduits), « Lots périmés » ou « Péremption proche » (selon le délai réglé dans Paramètres). Choisissez un emplacement pour voir et filtrer le stock de ce seul emplacement. Cliquez sur l'en-tête « Stock » pour trier du plus grand au plus petit, et à nouveau pour l'ordre inverse.",
      "Si vous ajoutez du stock, vous pouvez indiquer une date de péremption : elle sera suivie automatiquement (voir « Suivi des lots et des péremptions » ci-dessous). Elle est obligatoire pour les produits marqués « Date de péremption obligatoire ».",
      "Si vous retirez du stock, la quantité est prise par défaut dans le lot qui périme le plus tôt. Le champ « Lot à retirer » permet de choisir un lot précis.",
      "Le seuil d'alerte stock (dans la fiche produit) déclenche une alerte sur le tableau de bord quand le stock vendable (lots périmés non comptés) passe en dessous. Un produit jamais entré en stock est aussi signalé.",
      "Un emplacement peut avoir son propre seuil (ex. plus élevé pour le site principal) : dans « Modifier » d'un produit, dépliez « Seuils par emplacement » et saisissez le seuil voulu ; laissez vide pour garder celui du produit. Ce seuil sert aux alertes du tableau de bord, au filtre « Stock bas » quand un emplacement est choisi, au détail par emplacement (colonne « Seuil ») et au réapprovisionnement.",
      "Sur le tableau de bord, « Chiffre d'affaires du jour » compte toutes les ventes non annulées, même à crédit. « Encaissé aujourd'hui » compte l'argent réellement reçu, en espèces et par d'autres moyens. Si de l'argent a été reçu sur une vente annulée ensuite, il est signalé « à rembourser ».",
      "« Bénéfice du jour » (Admin et Modérateur seulement) = ventes du jour − coût d'achat des produits vendus − dépenses du jour. Le coût est calculé avec le prix d'achat actuel de chaque produit : tenez les prix d'achat à jour. Un produit vendu sans prix d'achat est signalé, car il fausse le bénéfice.",
      "La courbe des ventes montre le chiffre d'affaires jour par jour sur 7 ou 30 jours, et compare le total à la période précédente de même durée (ex. « +12 % par rapport aux 7 jours précédents »).",
      "« Produits les plus vendus » classe les 5 produits qui ont rapporté le plus sur 7 ou 30 jours. La quantité est donnée en unité de stock : 2 boîtes de 10 comprimés comptent pour 20 comprimés.",
      "Les alertes du tableau de bord sont cliquables : un clic ouvre le produit concerné dans « Produits ». Pour un lot qui périme ou un stock bas, la fenêtre « Ajuster le stock » s'ouvre directement à l'emplacement concerné (Admin et Modérateur).",
      "Au-dessus des chiffres, choisissez la période : « Aujourd'hui », « 7 jours » (les 7 derniers jours, aujourd'hui compris) ou « Ce mois » (depuis le 1er du mois). Ventes, chiffre d'affaires, encaissé, dépenses et bénéfice suivent ce choix, qui est mémorisé sur l'ordinateur.",
      "En haut du tableau de bord, le menu « Emplacement » limite tous les chiffres et alertes à un seul emplacement. « Tous les emplacements » additionne tout. Le choix est mémorisé sur l'ordinateur.",
      "Le tableau de bord montre aussi l'état des caisses (ouverte ou fermée, espèces attendues) et les créances clients (total restant dû, ventes impayées les plus anciennes, cliquables).",
    ],
  },
  {
    id: "commandes",
    title: "Réceptionner une commande fournisseur",
    content: [
      "Pour savoir quoi commander, ouvrez Achats → « Réapprovisionnement » : choisissez l'emplacement et la durée à couvrir, vérifiez les quantités suggérées, les fournisseurs et les prix, puis « Créer les commandes » (une par fournisseur).",
      "Dans « Commandes fournisseurs », créez une commande puis ouvrez-la pour la réceptionner (en une ou plusieurs fois si la livraison est partielle).",
      "Indiquez la date de péremption de chaque produit reçu : elle permet de suivre les produits qui périment bientôt. Elle est obligatoire pour les produits marqués « Date de péremption obligatoire » (mention « obligatoire » sous le champ).",
      "Une commande peut être clôturée si le solde restant ne sera jamais livré, sans perdre ce qui a déjà été reçu.",
    ],
  },
  {
    id: "transferts",
    title: "Transférer du stock entre emplacements",
    content: [
      "Dans « Transferts de stock », choisissez le produit, la quantité, l'emplacement source et destination.",
      "La date de péremption du lot transféré est automatiquement conservée à l'arrivée.",
    ],
  },
  {
    id: "inventaire",
    title: "Faire un inventaire",
    content: [
      "Réservé aux Admins et Modérateurs. Menu Stock → « Inventaires » → « Nouvel inventaire » : choisissez l'emplacement et, si vous ne comptez qu'une partie du stock, une catégorie.",
      "Comptez tout ce qui est sur les étagères, périmés compris, et tapez chaque quantité dans la colonne « Compté » (Entrée passe au produit suivant). Les saisies sont enregistrées automatiquement : le comptage peut se faire en plusieurs fois.",
      "L'écart se calcule sur le stock enregistré au moment présent : évitez de vendre pendant le comptage, ou validez juste après. Pour un surplus d'un produit à date de péremption obligatoire, indiquez la date du lot trouvé.",
      "Avant de valider, utilisez le filtre « Écarts » pour recompter les différences importantes. À la validation, le stock de chaque produit compté devient la quantité comptée ; les manques sont retirés des lots qui périment le plus tôt (périmés d'abord), les produits non comptés ne changent pas. Une validation ne peut pas être annulée.",
      "Chaque correction apparaît dans « Mouvements de stock » avec le type « Inventaire ». La liste des inventaires garde la valeur des écarts au prix d'achat.",
    ],
  },
  {
    id: "peremption",
    title: "Suivi des lots et des péremptions",
    content: [
      "Chaque quantité entrée en stock avec une date de péremption forme un lot, propre à un produit et à un emplacement. Les ventes prennent toujours le lot qui périme le plus tôt ; les lots sans date partent en dernier.",
      "Un lot reste vendable jusqu'à sa date de péremption incluse. À partir du lendemain, il est périmé : il reste en stock mais ne peut plus être vendu. Au point de vente, le stock affiché ne le compte pas. Dans « Produits », un badge rouge « X périmés » le signale.",
      "Pour sortir un lot périmé du stock : « Produits » → « Ajuster le stock » → choisissez l'emplacement → icône corbeille « Retirer ce lot » sur la ligne du lot. Le formulaire est prérempli (quantité du lot, motif « Produit périmé ») : vérifiez puis cliquez sur « Appliquer ».",
      "Pour corriger une date mal saisie : même fenêtre, icône crayon « Corriger la date » sur la ligne du lot (Admin et Modérateur). Si un autre lot porte déjà la nouvelle date, les deux lots sont fusionnés. La correction est tracée dans « Mouvements de stock ».",
      "Pour les médicaments, vaccins et autres produits périssables, cochez « Date de péremption obligatoire » dans la fiche produit : aucune entrée en stock ne sera alors acceptée sans date.",
      "Le tableau de bord affiche « Produits qui périment bientôt » : la fenêtre d'alerte (nombre de jours avant échéance) se règle dans Paramètres. Les lots déjà périmés y apparaissent en rouge tant qu'ils n'ont pas été retirés.",
      "Le tableau de bord affiche aussi « Produits peu vendus » : les produits actifs sans aucune vente depuis un certain nombre de jours (réglable dans Paramètres).",
    ],
  },
  {
    id: "caisse",
    title: "Ouvrir et clôturer la caisse (fond de caisse)",
    content: [
      "Dans « Caisse », choisissez l'emplacement puis déclarez le fond de caisse (montant de départ) en début de service.",
      "La caisse ouverte est obligatoire : sans elle, il est impossible de vendre, d'ajouter des produits à une vente ou d'encaisser un reste dû à cet emplacement. Ainsi, tout l'argent encaissé est compté à la clôture.",
      "En fin de service, comptez l'argent réellement présent et saisissez-le dans « Montant compté à la clôture ». L'application calcule automatiquement le montant théorique (fond de départ + ventes en espèces − dépenses en espèces) et l'écart.",
      "Seuls les paiements et dépenses en espèces comptent dans ce calcul — un paiement ou une dépense par Mvola, carte, etc. n'affecte pas la caisse (affiché à titre informatif uniquement).",
    ],
  },
  {
    id: "depenses",
    title: "Enregistrer une dépense",
    content: [
      "Dans « Dépenses », enregistrez chaque sortie d'argent du cabinet (loyer, salaires, transport, fournitures…) avec sa catégorie, son emplacement et son mode de paiement.",
      "Une dépense en espèces est automatiquement déduite du montant théorique de la caisse à sa prochaine clôture. Une dépense par un autre moyen (virement, Mvola…) est seulement enregistrée pour le suivi comptable.",
      "Dépense saisie par erreur (en double, mauvais montant…) : cliquez sur « Annuler » sur sa ligne et indiquez le motif. Elle reste dans la liste, barrée avec le motif et l'auteur de l'annulation, mais ne compte plus dans la caisse ni dans le bénéfice du tableau de bord. Pour corriger un montant, annulez puis ressaisissez la bonne dépense.",
      "Qui peut annuler : un vendeur, ses propres dépenses le jour même et, pour une dépense en espèces, tant que la caisse n'est pas clôturée ; un Admin ou un Modérateur, n'importe quelle dépense. Si la caisse est déjà clôturée, sa clôture n'est pas recalculée : l'écart constaté à la clôture reste tel quel.",
      "Les catégories de dépenses se gèrent dans « Catégories de dépenses » (réservé aux Admins et Modérateurs) : vous pouvez en ajouter, renommer ou supprimer selon vos besoins.",
    ],
  },
  {
    id: "clients",
    title: "Gérer les clients et leurs animaux",
    content: [
      "Dans « Clients », créez une fiche avec au moins un nom et un téléphone. Ouvrez la fiche pour ajouter ses animaux (espèce, race, date de naissance, notes).",
    ],
  },
  {
    id: "mot-de-passe",
    title: "Changer ou réinitialiser un mot de passe",
    content: [
      "Pour changer votre propre mot de passe : cliquez sur « Mot de passe » en haut de l'écran, saisissez le mot de passe actuel puis le nouveau (au moins 8 caractères) deux fois. Vos autres appareils connectés sont déconnectés.",
      "Mot de passe oublié : demandez à un Admin. Dans « Utilisateurs », il clique sur l'icône clé de votre ligne et choisit un nouveau mot de passe qu'il vous communique. Vous êtes déconnecté de tous vos appareils.",
      "Une fois reconnecté avec ce mot de passe provisoire, changez-le vous-même avec « Mot de passe ».",
      "Le lien « Mot de passe oublié ? » de l'écran de connexion rappelle cette marche à suivre. Si le seul Admin a oublié le sien, la personne qui gère le serveur peut le réinitialiser avec une commande (voir le README).",
    ],
  },
  {
    id: "roles",
    title: "Rôles et permissions",
    content: [
      "Admin : accès complet, y compris les utilisateurs, le suivi des connexions et les paramètres du cabinet.",
      "Modérateur : tout sauf l'administration (utilisateurs, connexions, paramètres).",
      "Vendeur : le comptoir — ventes, caisse, clients et dépenses — et la consultation du catalogue sans le prix d'achat. Il ne touche ni au stock, ni aux achats, ni à la configuration, et ne peut pas annuler une vente.",
    ],
    table: {
      headers: ["Module", "Admin", "Modérateur", "Vendeur"],
      rows: [
        ["Tableau de bord, Guide", "Oui", "Oui", "Oui"],
        [
          "Produits",
          "Complet",
          "Complet : créer, modifier, désactiver, unités de vente, ajuster le stock",
          "Lecture seule, sans le prix d'achat",
        ],
        ["Catégories, Unités", "Complet", "Complet", "Non"],
        ["Fournisseurs, Commandes fournisseurs, Réapprovisionnement", "Complet", "Complet : commander, réceptionner, clôturer, annuler", "Non"],
        ["Emplacements, Transferts de stock, Inventaires, Mouvements de stock", "Complet", "Complet", "Non"],
        ["Point de vente", "Oui", "Oui", "Oui"],
        [
          "Historique des ventes",
          "Complet",
          "Voir, encaisser, ajouter des produits, annuler une vente",
          "Voir, encaisser, ajouter des produits — pas d'annulation",
        ],
        ["Caisse (ouvrir, clôturer)", "Oui", "Oui", "Oui"],
        ["Promotions, client fidèle", "Complet", "Complet", "Non (appliqués automatiquement à ses ventes)"],
        ["Remise manuelle", "Sans limite", "Sans limite", "Jusqu'au plafond réglé dans Paramètres"],
        [
          "Clients et animaux",
          "Complet",
          "Complet : créer, modifier, supprimer",
          "Créer un client, ajouter des animaux — ni modification ni suppression",
        ],
        ["Dépenses", "Voir, enregistrer, annuler", "Voir, enregistrer, annuler", "Voir, enregistrer, annuler les siennes le jour même"],
        ["Catégories de dépenses", "Complet", "Complet", "Non"],
        ["Utilisateurs, Connexions, Paramètres", "Complet", "Non", "Non"],
      ],
    },
    notes: [
      "Ces droits sont vérifiés par le serveur : même en tapant l'adresse d'une page, un utilisateur ne peut pas faire plus que ce qui est indiqué.",
      "Tous les rôles peuvent changer leur propre mot de passe (« Mot de passe » en haut de l'écran) et sont déconnectés après 15 minutes sans activité.",
      "Le vendeur voit toutes les dépenses du cabinet (tous emplacements et utilisateurs), ainsi que le chiffre d'affaires et les dépenses du jour sur le tableau de bord.",
    ],
  },
];
