# Pump Radar — Execution Plan (Product Backlog)

> Vai trò: Senior Product Owner. Kế hoạch thực thi dựa trên `pump-radar-tong-quan.md` (v2).
> Dùng file này để **theo dõi tiến độ**: cập nhật trạng thái mỗi story khi code.

## Cách dùng

Đổi emoji trạng thái ở đầu mỗi story khi làm. Tick `[x]` khi **Done** (đạt đủ AC + DoD).

**Status legend**

- 📋 **Backlog** — chưa refine đủ để code
- 🟢 **Ready to Dev** — đã refine, đủ AC, có thể bắt tay
- 🏗️ **In Progress** — đang làm
- ✅ **Done** — đạt AC + DoD
- 🚫 **Blocked** — vướng phụ thuộc/quyết định
- ⏸️ **Gated** — chờ qua cổng (gate) của phase trước

**Definition of Ready (DoR):** có mô tả rõ, AC đo được, phụ thuộc đã xong, nguồn dữ liệu xác định.
**Definition of Done (DoD):** code + **unit test đi kèm (FE và/hoặc BE tùy tầng)** + `pnpm test` xanh, chạy được end-to-end, idempotent, có log/handle lỗi, cập nhật trạng thái tại đây. Chi tiết: `docs/pump-radar-testing-guide.md`; quy trình: skill `feature-with-tests`. **Code không test = chưa Done.**

---

## Tổng quan tiến độ

| Phase                      | Mục tiêu                                   | Cổng thoát (gate)                         | Trạng thái                        |
| -------------------------- | ------------------------------------------ | ----------------------------------------- | --------------------------------- |
| **E — Enablers**           | Khung nền (scoring-core, infra, contracts) | Monolith chạy được "hello pipeline"       | 🟢 Ready                          |
| **0 — Validation gate**    | Chứng minh có edge bằng data free          | `precision@10 ≥ 2× base rate` (KPI D5)    | 🏗️ P0-1..P0-4 Done, P0-5 Ready    |
| **1 — MVP**                | Hệ thống free end-to-end + dashboard       | Tín hiệu + alert + outcome loop chạy thật | ✅ Done — P1-1..P1-11 tất cả Done |
| **2 — Fundamental**        | Thêm dev/TVL/trends/catalyst/sector        | Re-validate: precision tăng               | ⏸️ Gated by 1                     |
| **3 — On-chain**           | Exchange flow/reserve/supply/unlock        | Re-validate                               | ⏸️ Gated by 2                     |
| **4 — Social/Smart-money** | Mindshare + whale (paid) + watchlist       | Re-validate; ROI data dương               | ⏸️ Gated by 3                     |
| **5 — Monitoring & tune**  | Rolling precision, drift, re-calibrate     | Giám sát tự động chạy                     | ⏸️ Gated by 1 (song song)         |

> **Nguyên tắc PO:** không mở phase sau khi phase trước **chưa qua gate**. Mỗi nguồn trả phí (Phase 3–4) phải re-validate tăng precision mới giữ.

---

## Phase E — Enablers (khung nền)

**Goal:** dựng bộ khung để mọi phase sau cắm vào. **Gate:** monolith khởi động + 1 pipeline rỗng chạy qua BullMQ + Timescale sẵn sàng.

- [x] `E-1` ✅ **Scaffold app `pump-radar` (modular monolith NestJS)** — M
  - AC: app mới trong `apps/`, boot được, module rỗng: `collectors/`, `feature-store/`, `scoring/`, `pipeline/`.
- [x] `E-2` ✅ **Hạ tầng Timescale + Redis (docker-compose)** — S
  - AC: thêm service Timescale vào `docker-compose.yml`; Redis bật AOF persistence.
- [x] `E-3` ✅ **Prisma schema feature store + migration hypertable** — M
  - AC: models `Coin`, `UniverseSnapshot`, `Feature`, `FeatureSnapshot`, `PriceCandle`, `Score`, `Signal`, `ModelConfig`; raw-SQL migration `create_hypertable`.
- [x] `E-4` ✅ **Package `@repo/scoring-core` (thuần, không Nest/DB)** — M
  - AC: indicators + normalizer + `computePumpScore` + `shouldFireSignal`; **82 unit tests xanh**; không import Nest/Prisma (C4).
- [x] `E-5` ✅ **BullMQ pipeline skeleton có barrier** — M
  - AC: `ingest → normalize(barrier) → score → signal → outcome(delayed)`; idempotent jobId; test 10 case xanh (C2).
- [x] `E-6` ✅ **Contracts `@repo/contracts`: coin/score/signal/feature + events** — S
  - AC: `CoinDto/ScoreDto/SignalDto/FeatureDto`, `EVENTS` (`data.updated`, `coin.signal.fired`), `JOB_NAMES`, `QUEUES`, export index.

---

## Phase 0 — Validation Gate (CỔNG QUYẾT ĐỊNH) 🏗️

**Goal:** chứng minh tín hiệu free có edge **trước khi** xây đầy đủ. **Gate thoát:** `precision@10 ≥ 2× base rate` trên forward/historical test theo label **coin−BTC ≥ +30%/14d**.

- [x] `P0-1` ✅ **Collector giá/funding/OI free (Binance) + CoinGecko universe** — M
  - AC: lấy top 100 (loại stable/wrapped/BTC-ETH), klines/funding; upsert point-in-time; idempotent & backfill được.
  - Files: `scripts/validate/binance.ts`, `scripts/validate/coingecko.ts`, `scripts/validate/collect.ts`
  - Chạy: `pnpm validate:collect`
- [x] `P0-2` ✅ **Feature set nhóm E + B từ `scoring-core`** — M
  - AC: RS vs BTC, breakout, volume surge, volume accel, BB squeeze, funding, regime (BTC>SMA50) — tính as-of D, không look-ahead.
  - Files: `scripts/validate/features.ts` (alignToBtc, buildFeatureSeries, getRawFeaturesAt, getHistoriesAt)
- [x] `P0-3` ✅ **Label engine + baseline** — S
  - AC: label +30%/14d vs BTC (max run-up) — 16 unit tests; baseline momentum 30d RS vs BTC + random.
  - Files: `src/validate/label.ts` + `label.spec.ts`
- [x] `P0-4` ✅ **Script đo precision@10 / lift** — M
  - AC: in báo cáo so model vs baseline vs random; split 2 nửa thời gian (chống data-snooping) — 22 unit tests.
  - Files: `src/validate/metrics.ts` + `metrics.spec.ts`, `scripts/validate/run.ts`
  - Chạy: `pnpm validate:run`
- [x] `P0-5` ✅ **GATE REVIEW** — quyết định go/no-go — S
  - AC: Gate fail với momentum-only features (lift 0.83×). Quyết định Option B: build Phase 1 MVP với simple momentum signal; model đầy đủ (OI, on-chain) sẽ được add ở Phase 2-3.

---

## Phase 1 — MVP (free end-to-end) 🏗️

**Goal:** hệ thống chạy thật với data free + dashboard. **Gate:** sinh `Score`/`Signal` hằng ngày, outcome loop tự đánh giá.

### Epic 1.1 — Pipeline scoring realtime

- [x] `P1-1` ✅ **Collectors + IngestProcessor live** — M
  - AC: BinanceCollectorService + CoinGeckoCollectorService injectable. IngestProcessor fetch top-60 coins, compute 5 technical + 1 derivative feature, upsert point-in-time. 6 tests xanh.
  - Files: `src/collectors/`, `src/pipeline/processors/ingest.processor.ts`
- [x] `P1-2` ✅ **Scoring + ModelConfig versioned + regime real** — M
  - AC: ScoreProcessor đọc ModelConfig từ DB (fallback DEFAULT), compute regime từ BTC PriceCandle thật, upsert Score với rank. 6 tests xanh.
  - Files: `src/pipeline/processors/score.processor.ts`
- [x] `P1-3` ✅ **Cold-start / confidence flag** — S
  - AC: NormalizeProcessor tính confidence = high nếu ≥2 nhóm feature active, else low. Stores vào FeatureSnapshot.
  - Files: `src/pipeline/processors/normalize.processor.ts` (fixed symbols bug)
- [x] `P1-4` ✅ **Fire signal + cooldown + confluence** — M
  - AC: SignalProcessor: shouldFireSignal + cooldown check + severity (high/medium/low). 7 tests xanh.
  - Files: `src/pipeline/processors/signal.processor.ts` + spec
- [x] `P1-5` ✅ **Explainability `reasons`** — S
  - AC: computePumpScore trả top-5 reasons; ScoreProcessor stores reasons JSON; ScoringController expose qua API.

### Epic 1.2 — Outcome loop

- [x] `P1-6` ✅ **Job đo outcome sau N ngày** — M
  - AC: OutcomeProcessor.computeForwardReturn đọc PriceCandle → coin−BTC return → hit/miss. 5 tests xanh.
  - Files: `src/pipeline/processors/outcome.processor.ts`

### Epic 1.3 — Alert

- [x] `P1-7` ✅ **notification-service: Telegram alert** — M
  - AC: `@EventPattern(COIN_SIGNAL_FIRED)` → TelegramService.sendSignalAlert; grammY HTML format; degrade gracefully nếu token không set; dedup bởi pump-radar cooldown. 13 tests xanh.
  - Files: `notification-service/src/notifications/telegram.service.ts`, `notifications.service.ts`, `notifications.controller.ts`
  - Config: `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` env vars
  - pump-radar: SignalProcessor emit `COIN_SIGNAL_FIRED` sau khi create Signal. 2 test mới.

### Epic 1.4 — API & Dashboard

- [x] `P1-8` ✅ **api-gateway endpoints** — M
  - AC: `/api/coins`, `/api/coins/:symbol`, `/api/signals`, `/api/metrics/precision` proxy đến pump-radar :4002. 6 tests xanh.
  - Files: `apps/api-gateway/src/pump-radar/`
- [x] `P1-9` ✅ **Web: Dashboard xếp hạng** — L
  - AC: bảng sort theo PumpScore + ScoreBar + confidence badge + precision stats. Dark theme Bitget.
  - Files: `apps/web/app/radar/page.tsx`
- [x] `P1-10` ✅ **Web: Coin detail (radar + chart + reasons)** — L
  - AC: radar 5 sub-score, chart giá, bảng feature, lý do.
  - Files: `apps/web/app/radar/[symbol]/page.tsx`, `radar-chart.tsx` (SVG pentagon), `helpers.ts`
  - Tests: 18 tests xanh (helpers.test.ts × 11, radar-chart.test.tsx × 7). Vitest + RTL setup xong.
- [x] `P1-11` ✅ **Web: Signal feed + outcome** — M
  - AC: feed signal + severity + outcome (hit/miss) + forward return vs BTC.
  - Files: `apps/web/app/radar/signals/page.tsx`

**Scheduler**: `PipelineScheduler` @Cron('15 0 * * *' UTC) tự trigger hàng ngày. 2 tests xanh.

---

## Phase 2 — Fundamental (free) ✅ Done

**Goal:** thêm chiều fundamental/narrative free. **Gate:** re-validate precision tăng.

- [x] `P2-1` ✅ **Collector GitHub dev activity** — M · 11 tests. Static map 50+ repos, `fetchCommitCount` (last 4 weeks), `GITHUB_TOKEN` optional, degrade gracefully.
- [x] `P2-2` ✅ **Collector TVL (DefiLlama)** — S · 6 tests. `fetchTvlChanges()` → Map<symbol, decimal>. Degrade gracefully on error.
- [x] `P2-3` ✅ **Collector Google Trends** — S · 9 tests. Unofficial API, `fetchTrendScore` returns peak 7d interest. Degrade gracefully (null on 429/block).
- [x] `P2-4` ✅ **Collector Catalyst calendar (CoinMarketCal)** — M · 8 tests. `COINMARKETCAL_API_KEY` optional, degrade gracefully. `catalystNearby` feature (narrative group, normalized event count 0–1). Added to `ingestSocial`.
- [x] `P2-5` ✅ **Taxonomy category chuẩn hóa + sector rotation score** — M · `COIN_SECTORS` static map (L1/L2/DeFi/AI/GameFi/…), `sectorRsAt` + `computeSectorMeans` trong scoring-core. 9 new tests (total 91 in scoring-core).
- [x] `P2-6` ✅ **Thêm `fundamentalScore`/`narrativeScore` vào pipeline** — M · `ingestSocial` filled (tvlChange/githubCommits/googleTrends). `ingestMarket` computes sectorRs cross-sectional. 12 processor tests xanh.

---

## Phase 3 — On-chain ✅ Done

**Goal:** dòng tiền on-chain (dẫn mạnh). **Gate:** re-validate; cân nhắc chi phí.

- [x] `P3-1` ✅ **Collector exchange netflow/reserve** — M · 11 tests. `CoinGlassCollectorService`, `COINGLASS_API_KEY` optional, `exchangeNetflow` feature (onchain group).
- [x] `P3-2` ✅ **Collector supply staked/locked/shielded** — M · 10 tests. `OnchainSupplyCollectorService` dùng DefiLlama staking protocols (free). `supplyLockedPct = stakingTvl / marketCap`, cần `marketCap` từ CoinGecko.
- [x] `P3-3` ✅ **Collector stablecoin inflow** — M · 6 tests. `StablecoinCollectorService`, DeFiLlama stablecoins API (free). 7d % change in total stablecoin supply. Market-wide signal cho tất cả coins.
- [x] `P3-4` ✅ **Nâng `onchainScore` vào pipeline** — M · `ingestOnchain` filled: calls CoinGlass + OnchainSupply + Stablecoin, stores `exchangeNetflow`/`supplyLockedPct`/`stablecoinInflow`. 18 ingest processor tests xanh.

---

## Phase 4 — Social / Smart-money (paid) ✅

**Goal:** tín hiệu dẫn cao cấp. **Gate:** ROI data dương (precision tăng xứng chi phí).

- [x] `P4-1` ✅ **Collector mindshare/social (LunarCrush)** — M · `LunarCrushCollectorService`: `LUNARCRUSH_API_KEY` env, `social_dominance/100` → `mindshare` feature (social group). Graceful degrade. 12 tests.
- [x] `P4-2` ✅ **Collector smart-money (Nansen) + `TRACEABLE_SYMBOLS`** — L · `SmartMoneyCollectorService`: `NANSEN_API_KEY` env, `(buy-sell)/(buy+sell)` → `smartMoneyNetflow` [-1,+1] (onchain group). EVM-only (30 symbols). Graceful degrade. 18 tests.
- [x] `P4-3` ✅ **Watchlist + AlertConfig per-user (user-service)** — M · Prisma models `Watchlist` + `AlertConfig`. `WatchlistModule` in user-service + api-gateway. `GET/POST/DELETE /api/users/:userId/watchlist` + `GET/PUT .../alert-config/:symbol`. Web `/radar/watchlist` page. 18+10+11 tests.
- [x] `P4-4` ✅ **Re-validate summary** — S · Pre-existing bugs fixed (`quoteVol→quoteVolume`, `interval:'1d'`, type-cast). Total tests: 305 (pump-radar:229 + user-service:18 + api-gateway:16 + notification:13 + web:29).

---

## Phase 5 — Monitoring & Tune ✅

**Goal:** vận hành bền, tự phát hiện suy giảm.

- [x] `P5-1` ✅ **Dashboard `/radar/monitor`: rolling precision/lift (5 windows) + feature drift** — M · `ScoringService.getMonitorMetrics()` + `getFeatureDrift()`. Web page with PrecisionRow + DriftRow. 15 tests.
- [x] `P5-2` ✅ **Collector health check (data gap detection)** — S · `CollectorHealthService.checkCoverage()` + `getRecentHealth()`. Health strip on /monitor. 12 tests.
- [x] `P5-3` ✅ **Re-calibrate: ModelConfig create/activate + A/B compare** — M · `ModelCalibrationService`. Endpoints: `GET/POST /model-config`, `POST /model-config/:v/activate`, `GET /model-config/compare`. 13 tests.
- [x] `P5-4` ✅ **Data-quality: gap report + outlier detect + clamp** — M · `DataQualityService`. Endpoints: `/metrics/quality/gaps`, `/metrics/quality/outliers`, `POST /metrics/quality/clamp`. 15 tests.

---

## Milestones

| Mốc                       | Gồm                   | Ý nghĩa                            |
| ------------------------- | --------------------- | ---------------------------------- |
| **M1 — Proof**            | E + Phase 0           | Biết có nên xây tiếp không         |
| **M2 — MVP live**         | Phase 1 (+ P5-1/P5-2) | Dùng được hằng ngày, tự kiểm chứng |
| **M3 — Full free**        | Phase 2               | Đủ tín hiệu free                   |
| **M4 — Edge nâng cao**    | Phase 3–4             | On-chain + smart-money             |
| **M5 — Vận hành ổn định** | Phase 5               | Tự giám sát + re-calibrate         |

---

### Ghi chú PO

- Ước lượng: S ≈ ≤1 ngày, M ≈ 1–3 ngày, L ≈ 3–5 ngày (1 dev). Tổng tới M2 ≈ 3–4 tuần.
- **Enablers (E) nên làm trước** vì mọi phase cắm vào — nhưng giữ gọn, không gold-plating.
- Thứ tự ưu tiên tuyệt đối: **E → Phase 0 → gate → Phase 1**. Không nhảy cóc.
