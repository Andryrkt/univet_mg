-- Rattrapage : tout stock doit appartenir à un lot (suivi FEFO des péremptions).
-- Le script d'initialisation (seed) créait du stock sans lot : ces produits ne
-- pouvaient ni être vendus (« incohérence des lots ») ni recevoir de date de
-- péremption. Pour chaque stock dont la quantité dépasse le total de ses lots,
-- la différence est placée dans le lot « sans date de péremption » de cet
-- emplacement (créé s'il n'existe pas). Sans effet si tout est déjà cohérent.

CREATE TEMP TABLE "_missing_batch_qty" AS
SELECT s."id" AS "stockId", s."productId", s."locationId",
       s."quantity" - COALESCE(b."total", 0) AS "missing"
FROM "ProductStock" s
LEFT JOIN (
  SELECT "productId", "locationId", SUM("quantityRemaining") AS "total"
  FROM "ProductBatch"
  GROUP BY "productId", "locationId"
) b ON b."productId" = s."productId" AND b."locationId" = s."locationId"
WHERE s."quantity" > COALESCE(b."total", 0);

-- 1. Lot « sans date » déjà existant (même vide) : on le complète.
UPDATE "ProductBatch" pb
SET "quantityRemaining" = pb."quantityRemaining" + m."missing"
FROM "_missing_batch_qty" m
WHERE pb."id" = (
  SELECT x."id" FROM "ProductBatch" x
  WHERE x."productId" = m."productId" AND x."locationId" = m."locationId" AND x."expiryDate" IS NULL
  ORDER BY x."createdAt" LIMIT 1
);

-- 2. Sinon : création du lot « sans date ».
INSERT INTO "ProductBatch" ("id", "productId", "locationId", "expiryDate", "quantityRemaining")
SELECT 'batch_backfill_' || m."stockId", m."productId", m."locationId", NULL, m."missing"
FROM "_missing_batch_qty" m
WHERE NOT EXISTS (
  SELECT 1 FROM "ProductBatch" x
  WHERE x."productId" = m."productId" AND x."locationId" = m."locationId" AND x."expiryDate" IS NULL
);

DROP TABLE "_missing_batch_qty";
