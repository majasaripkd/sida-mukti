-- Additive non-destructive migration: add nullable autoplay status columns on public_display.
-- Does not drop, rename, change data types, or modify any existing rows.

ALTER TABLE "public_display"
ADD COLUMN IF NOT EXISTS "audio_autoplay_blocked" BOOLEAN,
ADD COLUMN IF NOT EXISTS "audio_status_reported_at" TIMESTAMP(3);
