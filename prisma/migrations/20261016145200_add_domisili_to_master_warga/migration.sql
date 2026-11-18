-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "domisili" AS ENUM ('Warga Asli', 'Warga Luar');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable
ALTER TABLE "master_warga" ADD COLUMN IF NOT EXISTS "domisili" "domisili" NOT NULL DEFAULT 'Warga Asli';
