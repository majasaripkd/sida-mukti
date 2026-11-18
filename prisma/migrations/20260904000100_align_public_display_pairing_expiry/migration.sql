-- A display becomes paired only when it verifies the issued credential.
-- Pending pairing links therefore do not consume the 24-hour display session.
ALTER TABLE "sesi_public_display"
  ADD COLUMN "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "dipasangkan_pada" DROP NOT NULL,
  ALTER COLUMN "berakhir_pada" DROP NOT NULL;
