-- Aligne la table "Session" sur le schéma : clé primaire sur "sessionToken", sans index unique en double.
-- Deux états possibles selon l'origine de la base :
--   * base créée par les migrations : "Session_pkey" existe déjà, plus l'index redondant "Session_sessionToken_key" ;
--   * base créée par `prisma db push` puis baselinée (production) : seulement l'index unique, aucune clé primaire.
-- Dans le second cas, l'index unique existant devient la clé primaire (aucune reconstruction d'index).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = '"Session"'::regclass AND contype = 'p'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'Session_sessionToken_key'
    ) THEN
      ALTER TABLE "Session" ADD CONSTRAINT "Session_pkey" PRIMARY KEY USING INDEX "Session_sessionToken_key";
    ELSE
      ALTER TABLE "Session" ADD CONSTRAINT "Session_pkey" PRIMARY KEY ("sessionToken");
    END IF;
  END IF;
END $$;

DROP INDEX IF EXISTS "Session_sessionToken_key";
