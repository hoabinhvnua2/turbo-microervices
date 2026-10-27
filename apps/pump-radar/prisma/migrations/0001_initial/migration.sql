-- Migration 0001: Pump Radar initial schema + TimescaleDB hypertables
-- Prisma sẽ tạo bảng trước, raw SQL bên dưới chuyển Feature & PriceCandle thành hypertable.

-- CreateTable
CREATE TABLE IF NOT EXISTS "Coin" (
    "symbol" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "exchangeSymbol" TEXT,
    "chain" TEXT,
    "categories" TEXT[],
    "athPrice" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Coin_pkey" PRIMARY KEY ("symbol")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "UniverseSnapshot" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "symbol" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "marketCap" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "UniverseSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Feature" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "confidence" TEXT NOT NULL DEFAULT 'high',
    "eventDate" TIMESTAMP(3) NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL,
    "ingestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Feature_pkey" PRIMARY KEY ("id", "asOf")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FeatureSnapshot" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL,
    "features" JSONB NOT NULL,
    "confidence" TEXT NOT NULL DEFAULT 'high',
    CONSTRAINT "FeatureSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PriceCandle" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "interval" TEXT NOT NULL,
    "openTime" TIMESTAMP(3) NOT NULL,
    "open" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "close" DOUBLE PRECISION NOT NULL,
    "quoteVolume" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "PriceCandle_pkey" PRIMARY KEY ("id", "openTime")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ModelConfig" (
    "version" TEXT NOT NULL,
    "weights" JSONB NOT NULL,
    "thresholds" JSONB NOT NULL,
    "cooldownDays" INTEGER NOT NULL DEFAULT 7,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ModelConfig_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Score" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "pumpScore" DOUBLE PRECISION NOT NULL,
    "technicalScore" DOUBLE PRECISION NOT NULL,
    "derivativesScore" DOUBLE PRECISION NOT NULL,
    "onchainScore" DOUBLE PRECISION NOT NULL,
    "narrativeScore" DOUBLE PRECISION NOT NULL,
    "fundamentalScore" DOUBLE PRECISION NOT NULL,
    "regimeFactor" DOUBLE PRECISION NOT NULL,
    "rank" INTEGER NOT NULL,
    "confidence" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "reasons" JSONB NOT NULL,
    CONSTRAINT "Score_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Signal" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pumpScore" DOUBLE PRECISION NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'medium',
    "reason" TEXT NOT NULL,
    "cooldownUntil" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'open',
    "evaluatedAt" TIMESTAMP(3),
    "forwardReturn" DOUBLE PRECISION,
    "outcome" TEXT,
    CONSTRAINT "Signal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UniverseSnapshot_date_symbol_key" ON "UniverseSnapshot"("date", "symbol");
CREATE INDEX IF NOT EXISTS "UniverseSnapshot_date_idx" ON "UniverseSnapshot"("date");
CREATE UNIQUE INDEX IF NOT EXISTS "Feature_symbol_name_eventDate_asOf_key" ON "Feature"("symbol", "name", "eventDate", "asOf");
CREATE INDEX IF NOT EXISTS "Feature_symbol_name_asOf_idx" ON "Feature"("symbol", "name", "asOf");
CREATE INDEX IF NOT EXISTS "Feature_eventDate_idx" ON "Feature"("eventDate");
CREATE UNIQUE INDEX IF NOT EXISTS "FeatureSnapshot_symbol_scoredAt_key" ON "FeatureSnapshot"("symbol", "scoredAt");
CREATE INDEX IF NOT EXISTS "FeatureSnapshot_scoredAt_idx" ON "FeatureSnapshot"("scoredAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PriceCandle_symbol_interval_openTime_key" ON "PriceCandle"("symbol", "interval", "openTime");
CREATE INDEX IF NOT EXISTS "PriceCandle_symbol_openTime_idx" ON "PriceCandle"("symbol", "openTime");
CREATE UNIQUE INDEX IF NOT EXISTS "Score_symbol_date_modelVersion_key" ON "Score"("symbol", "date", "modelVersion");
CREATE INDEX IF NOT EXISTS "Score_date_pumpScore_idx" ON "Score"("date", "pumpScore");
CREATE INDEX IF NOT EXISTS "Signal_symbol_status_idx" ON "Signal"("symbol", "status");
CREATE INDEX IF NOT EXISTS "Signal_firedAt_idx" ON "Signal"("firedAt");

-- ── TimescaleDB hypertables ───────────────────────────────────────────────────
-- Feature: time-series per asOf (hàng triệu rows theo thời gian)
SELECT create_hypertable('"Feature"', 'asOf', if_not_exists => TRUE);
-- PriceCandle: time-series per openTime
SELECT create_hypertable('"PriceCandle"', 'openTime', if_not_exists => TRUE);

-- ── Default ModelConfig v1 ────────────────────────────────────────────────────
INSERT INTO "ModelConfig" ("version", "weights", "thresholds", "cooldownDays", "active", "createdAt")
VALUES (
  'v1',
  '{"technical":0.25,"derivatives":0.15,"onchain":0.25,"narrative":0.20,"fundamental":0.15}',
  '{"fire":75,"minRegimeFactor":0.5,"minQuoteVol":2000000,"confluenceGroups":2}',
  7,
  true,
  NOW()
) ON CONFLICT ("version") DO NOTHING;
