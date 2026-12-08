-- Branches explored on the analysis board, stored beside the review so a
-- reload restores them. Nullable: existing games simply have no saved lines.
ALTER TABLE "Game" ADD COLUMN "analysisTree" TEXT;
