-- Additive migration for TalentLens Profile Match configuration on PlacementDrive.

ALTER TABLE "PlacementDrive"
  ADD COLUMN IF NOT EXISTS "talentLensConfig" JSONB;
