ALTER TYPE "PostStatus" ADD VALUE 'PUBLISHING';

CREATE TABLE "TikTokConnection" (
  "openId" TEXT NOT NULL PRIMARY KEY,
  "displayName" TEXT NOT NULL,
  "sessionHash" TEXT UNIQUE,
  "ticketHash" TEXT UNIQUE,
  "ticketExpiresAt" TIMESTAMP(3),
  "accessToken" TEXT NOT NULL,
  "refreshToken" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "refreshExpiresAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

-- Keep server-side credentials private on Supabase, including when public schema is exposed.
ALTER TABLE "TikTokConnection" ENABLE ROW LEVEL SECURITY;
