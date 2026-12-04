-- Récurrence : chaque occurrence pointe vers la précédente. L'index unique garantit qu'une
-- occurrence n'a qu'une seule suivante (création idempotente par le cron).
-- AlterTable
ALTER TABLE "Need" ADD COLUMN     "previousOccurrenceId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Need_previousOccurrenceId_key" ON "Need"("previousOccurrenceId");

-- AddForeignKey
ALTER TABLE "Need" ADD CONSTRAINT "Need_previousOccurrenceId_fkey" FOREIGN KEY ("previousOccurrenceId") REFERENCES "Need"("id") ON DELETE SET NULL ON UPDATE CASCADE;

