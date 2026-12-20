-- Repertoires belong to the account that built them; existing rows stay legacy (null).

ALTER TABLE "Repertoire" ADD COLUMN "userId" TEXT;

CREATE INDEX "Repertoire_userId_idx" ON "Repertoire"("userId");

ALTER TABLE "Repertoire" ADD CONSTRAINT "Repertoire_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
