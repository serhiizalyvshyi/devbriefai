-- Bring production schema in sync with current Prisma model.
-- Safe on repeated deploys.

ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'TIKTOK';

ALTER TABLE "Post"
ADD COLUMN IF NOT EXISTS "imageHeadline" TEXT,
ADD COLUMN IF NOT EXISTS "imageUrl" TEXT,
ADD COLUMN IF NOT EXISTS "carouselJson" JSONB;
