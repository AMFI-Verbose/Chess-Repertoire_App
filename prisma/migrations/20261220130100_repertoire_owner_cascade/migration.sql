-- Deleting an account removes its private repertoires rather than turning
-- them into ownerless legacy rows that everyone could edit.

ALTER TABLE "Repertoire" DROP CONSTRAINT "Repertoire_userId_fkey";
ALTER TABLE "Repertoire" ADD CONSTRAINT "Repertoire_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
