-- Client générique pour les ventes au comptoir sans fiche client
-- (identifiant fixe, comme l'emplacement par défaut « default-location »).
INSERT INTO "Client" ("id", "name", "phone")
VALUES ('walk-in-client', 'Client de passage', '')
ON CONFLICT ("id") DO NOTHING;
