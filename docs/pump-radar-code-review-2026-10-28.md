# Pump Radar — Code Review & Remediation Backlog

> Review toàn hệ thống theo từng phase (góc nhìn senior fullstack). Ngày: **2026-10-28**.
> Mục đích: danh sách việc **sửa dần** — ưu tiên từ trên xuống. Mỗi mục có `file:line`, mô tả, cách fix.
>
> Quy ước: Mỗi fix PHẢI kèm test (xem `CLAUDE.md` §Testing). Sửa bug → thêm regression test tái hiện bug **trước** khi fix.

## 1. Scorecard sức khỏe

| Vùng (phase)                         | Điểm   | Điểm mạnh                              | Rủi ro lớn nhất                                                                |
| ------------------------------------ | ------ | -------------------------------------- | ------------------------------------------------------------------------------ |
| `scoring-core` + `contracts` (E)     | 6.5/10 | No-look-ahead, pure function tốt       | Nhóm `social` bị loại khỏi sub-score; `FeatureGroup` lệch giữa 2 package       |
| Pipeline + feature-store (P1, C1/C2) | 5.5/10 | CQRS đúng bài, as-of query chuẩn       | **Barrier BullMQ không tồn tại**; `date` không chuẩn hóa UTC-midnight          |
| Collectors (P2/P3/P4, C3)            | 4.5/10 | Degrade nguồn phụ, chuẩn hóa đơn vị ok | **Thiếu timeout/retry/circuit-breaker**; CoinGecko ngoài try/catch làm sập job |
| Scoring API + Monitoring (P1/P5, C5) | 6.5/10 | Shared core, versioning truy được      | **Route collision** `/metrics/monitor`; backtest thiếu liquidity filter        |
| Gateway + microservices (P4)         | 5.5/10 | Convention sạch, RPC→HTTP ổn           | **Không có auth/authz — IDOR toàn bộ watchlist/alert**                         |
| Web frontend                         | 7/10   | Server Component đúng, helper có test  | Event handler trong Server Component; DTO inline vi phạm `@repo/contracts`     |

**Kết luận:** nền tảng logic (scoring-core, CQRS, versioning) đúng hướng, nhưng **chưa thể lên production**. Hai nhóm chặn: (A) orchestration/data-integrity của pipeline, (B) security (không auth). Thêm resilience collector (C3) còn thiếu nhiều.

---

## 2. Lộ trình sửa dần (fix theo đợt)

- **Đợt 0 — Blockers (phải xong trước production):** P0-1 → P0-6. ✅ Done (P0-5 auth ✅ Done 2026-11-05).
- **Đợt 1 — Correctness:** nhóm High về scoring/pipeline/monitoring. ✅ Done toàn bộ.
- **Đợt 2 — Resilience (C3):** wrapper HTTP chung (`collectors/http.ts`: timeout + retry + circuit breaker + cache) migrate 11 collector + confidence thật (down-weight feature 'low' trong scoring). ✅ Done (2026-11-03).
- **Đợt 3 — Dọn dẹp:** Medium/Low (scoring-core, monitoring, gateway/notification, frontend). ✅ Done (2026-11-03) — một số item deferred có lý do (xem §6 + memory).
- **P0-5 — Auth/IDOR (story riêng):** ✅ Done (2026-11-05). Full auth: `User.passwordHash` (bcryptjs) + migration; `/auth/register` + `/auth/login` (user-service verify credential → gateway ký JWT); `JwtAuthGuard` + `OwnershipGuard` (`token.sub === :userId` → 403) chặn IDOR toàn bộ watchlist/alert; web có trang `/login` (login+register), token lưu cookie httpOnly, watchlist page dùng session thật. +32 test (705 total).
- **P0-6 — Admin role (auth phần còn lại):** ✅ Done (2026-11-05). `User.role` (`'user'|'admin'`, default 'user') + migration `20261105010000_add_user_role`; role vào `AuthUserDto` + `JwtPayload` (gateway ký role vào JWT). `AdminGuard` (`common/admin.guard.ts`, `role!=='admin'`→403, fail-closed 401) + `JwtAuthGuard` gắn method-level lên 3 route ghi: `POST /model-config`, `/model-config/:version/activate`, `/metrics/quality/clamp`. Role DB-driven (cấp admin bằng `UPDATE users SET role='admin'`). +8 test (**713 total**). **Toàn bộ P0 (P0-1..P0-6) ✅ Done.**

---

## 3. 🔴 Đợt 0 — Critical blockers

> **Nhật ký sửa (2026-10-28):** P0-1..P0-4 ✅ Done; P0-6 ✅ Done (validate, chưa auth);
> P0-5 ⏸️ Deferred → story riêng "Auth/IDOR". Bonus: fix infra Prisma client collision
> (hai schema cùng output → tách `output` riêng + `pretest: prisma generate`).
> `pnpm test` xanh **505** test (pump-radar 292, api-gateway 35, user-service 18,
> notification 13, scoring-core 91, web 56).
>
> | ID                        | Trạng thái           | Test thêm                                                                      |
> | ------------------------- | -------------------- | ------------------------------------------------------------------------------ |
> | P0-1 barrier FlowProducer | ✅                   | `pipeline.service.spec` (cây signal→score→normalize→3 ingest)                  |
> | P0-2 date UTC-midnight    | ✅                   | `pipeline.util.spec` + assert payload trong service spec                       |
> | P0-3 outcome align        | ✅                   | `outcome.processor.spec` (+4 regression: D0, window cố định, align BTC)        |
> | P0-4 route collision      | ✅                   | `route-collision.spec` (metadata guard)                                        |
> | P0-5 IDOR auth            | ✅ Done (2026-11-05) | Full auth: JWT + bcrypt + JwtAuthGuard/OwnershipGuard + web /login             |
> | P0-6 admin validate       | ✅                   | `admin-dto.spec` (Create/Clamp DTO, over-posting)                              |
> | P0-6 admin auth           | ✅ Done (2026-11-05) | `AdminGuard` + `JwtAuthGuard` method-level 3 route ghi; `User.role` + JWT role |

### P0-1 · Barrier BullMQ không tồn tại (normalize chạy song song với ingest)

- **File:** `apps/pump-radar/src/pipeline/pipeline.service.ts:32-82`
- **Vấn đề:** Comment ghi "dùng flow producer để có barrier thật sự" nhưng code chỉ `this.queue.add()` 7 job rời rạc vào **cùng một queue**; mọi processor là `@Processor(QUEUES.PIPELINE)`, không có quan hệ parent/children. Không có `FlowProducer`, không có `PipelineFlowService`. → `normalize` (cross-sectional) có thể chạy khi `ingest` chưa xong → z-score & sector-RS tính trên universe thiếu coin → **sai điểm, non-deterministic**.
- **Fix:** Dùng `FlowProducer` thật: `normalize` là parent của 3 `ingest`; `score` parent của `normalize`; `signal` parent của `score`. Hoặc tách mỗi tầng thành queue riêng + flow. Thêm test: mock FlowProducer, assert `normalize.children.length === 3`.

### P0-2 · `date` không chuẩn hóa UTC-midnight → mất idempotency theo ngày

- **File:** `apps/pump-radar/src/pipeline/pipeline.scheduler.ts:16` (`date: new Date()`), lan sang `feature-store.service.ts:84-88`, `score.processor.ts:52`, `signal.processor.ts:36`.
- **Vấn đề:** `date` mang timestamp đầy đủ (có giờ). `@@unique([symbol, scoredAt])` / `@@unique([symbol, date, modelVersion])` vì thế khóa theo **thời điểm chạy** chứ không phải **ngày D**. Re-run/backfill cùng ngày tạo **bản ghi trùng** thay vì upsert đè.
- **Fix:** Chuẩn hóa `date` về UTC-midnight (`setUTCHours(0,0,0,0)`) tại `pipeline.service.startPipelineRun` trước khi truyền xuống mọi tầng. Test: assert `scoredAt.getUTCHours() === 0`; re-run 2 lần cùng ngày → 1 row.

### P0-3 · Outcome loop: sai alignment ngày + cửa sổ phụ thuộc `now`

- **File:** `apps/pump-radar/src/pipeline/processors/outcome.processor.ts:33-38, 68-86`
- **Vấn đề:** (1) `computeForwardReturn` query candle coin & BTC độc lập, không align theo `openTime` → nếu coin thiếu candle ngày đầu, baseline coin lệch pha BTC → "coin − BTC" sai. (2) `gte: firedAt` (có giờ) loại candle ngày D0 (openTime 00:00 < firedAt 00:15) → baseline dịch 1 ngày. (3) Dùng `now` làm endpoint → retry trễ cho cửa sổ 15–16 ngày thay vì cố định 14. (4) Hardcode `13 ngày` lệch với `delay 14 ngày` ở `pipeline.service.ts:77`.
- **Fix:** Align bằng Map theo `openTime`, chỉ giữ ngày có cả coin & BTC; baseline = `startOfDay(firedAt)`, endpoint = `baseline + horizon` (từ config), không dùng `now`. Test: candle có `openTime`, coin thiếu D0, assert baseline đúng ngày + window cố định.

### P0-4 · Route collision `GET /metrics/monitor`

- **File:** `apps/pump-radar/src/scoring/scoring.controller.ts:12,43` **và** `monitoring.controller.ts:17,28` — cả hai `@Controller()` (root) + cùng `@Get('metrics/monitor')`, cả hai module import trong `app.module.ts`.
- **Vấn đề:** Nest map route trùng, chỉ 1 handler thắng tùy thứ tự load → dashboard có thể gọi nhầm handler.
- **Fix:** Bỏ `getMonitor` khỏi `ScoringController` (giữ ở `MonitoringController`), hoặc đặt prefix khác (`@Controller('scoring')` / `@Controller('monitoring')`). Test: thêm spec cho route này.

### P0-5 · Không có auth/authz — IDOR toàn bộ watchlist & alert-config

- **File:** `apps/api-gateway/src/watchlist/watchlist.controller.ts:24,29,35,44,52,60` (`@Controller('users/:userId/watchlist')`, `userId` từ `@Param`, chỉ `ParseUUIDPipe`); `apps/user-service/src/watchlist/watchlist.service.ts` tin tuyệt đối `input.userId`.
- **Vấn đề:** `userId` do client tự khai trong path, không guard/JWT/session. Bất kỳ ai gọi `GET/POST/DELETE /api/users/<uuid>/watchlist` đều thao tác data user khác (IDOR).
- **Fix:** Thêm `AuthGuard` (JWT/session) ở gateway, lấy `userId` từ token (`req.user.sub`); tối thiểu assert `token.sub === param.userId` → 403 khi lệch. Test: request với token khác user → 403.
- **✅ Done (2026-11-05):** `JwtAuthGuard` (`common/jwt-auth.guard.ts`, verify Bearer → `req.user`) + `OwnershipGuard` (`common/ownership.guard.ts`, `sub !== :userId` → 403) gắn `@UseGuards` lên `WatchlistController`. Credential (`passwordHash` bcrypt) verify ở `user-service/src/auth/`, JWT ký ở `api-gateway/src/auth/`. Web `/login`. Test: `jwt-auth.guard.spec.ts`, `ownership.guard.spec.ts`, `auth.*.spec.ts`.

### P0-6 · Endpoint quản trị Phase 5 không auth + không validation

- **File:** `apps/api-gateway/src/pump-radar/pump-radar.controller.ts:89-99,129-133` — `POST /api/model-config`, `/model-config/:version/activate`, `/metrics/quality/clamp` nhận `@Body() body: object`, `JSON.stringify` forward nguyên xi, không auth.
- **Vấn đề:** Public ai cũng activate model version lạ / clamp feature → bóp méo pipeline. Over-posting hoàn toàn (ValidationPipe vô tác dụng với `object`).
- **Fix:** Auth guard + role admin cho các route ghi; thay `body: object` bằng DTO class-validator (`CreateModelConfigDto`, `ClampOutlierDto`) `implements` type từ `@repo/contracts`.
- **✅ Done:** DTO validate (2026-10-28) + admin auth (2026-11-05). `@UseGuards(JwtAuthGuard, AdminGuard)` method-level lên cả 3 route ghi; `User.role` DB-driven, role ký vào JWT. Test: `admin.guard.spec.ts` (admin→200, user→403, vô danh→401).

---

## 4. 🟠 Đợt 1 — High (correctness)

> **Nhật ký sửa (2026-10-28) — Đợt 1 ✅ DONE toàn bộ.** `pnpm test` xanh **627**
> (scoring-core 114, pump-radar 334, api-gateway 59, user-service 20, notification 13, web 87).
>
> | Nhóm         | ID   | Trạng thái | Ghi chú                                                                             |
> | ------------ | ---- | ---------- | ----------------------------------------------------------------------------------- |
> | Scoring-core | S-1  | ✅         | `social` gộp vào `narrative` (narrativeScore = narrative+social)                    |
> |              | S-2  | ✅         | `FeatureGroup` hợp nhất (`contracts/coin.ts` = scoring-core); scale reasons đồng bộ |
> |              | S-3  | ✅         | Re-normalize theo nhóm active + test khẳng định hành vi                             |
> |              | S-4  | ✅         | `breakoutDistAt` window + mẫu số sửa; test giá trị cụ thể                           |
> |              | S-5  | ✅         | Bổ sung hàm/test no-look-ahead còn thiếu                                            |
> | Pipeline     | H-1  | ✅         | `DISTINCT ON (eventDate)` + `asOf DESC` ở `getFeatureHistory`                       |
> |              | H-2  | ✅         | `@@index([asOf])` thêm vào schema                                                   |
> |              | H-3  | ✅         | `score.processor` `$transaction`; `normalize` → `upsertSnapshotsAtomic`             |
> |              | H-4  | ✅         | `Signal @@unique([symbol, dateD])` + `modelVersion`; upsert/updateMany              |
> | Monitoring   | M-1  | ✅         | `ValidationPipe` global (whitelist+transform+forbidNonWhitelisted) + DTO            |
> |              | M-2  | ✅         | `clampLimit`/`clampWindowDays` [1,100]/[1,365] trong service                        |
> |              | M-3  | ✅         | Read-API lọc theo `modelVersion` active                                             |
> |              | M-4  | ✅         | Backtest áp liquidity gate (`passesLiquidityFilter`, `src/validate/liquidity.ts`)   |
> |              | M-5  | ✅         | `Signal.modelVersion`; window mốc từ `MAX(asOf)`                                    |
> | Collectors   | C3-1 | ✅         | `fetchTop100`/BTC klines bọc degrade mềm (Đợt 2 làm wrapper chung)                  |
> |              | C3-2 | ✅         | GoogleTrends tách lỗi parse (warn) khỏi network                                     |
> | Gateway      | G-1  | ✅         | `forbidNonWhitelisted: true`                                                        |
> |              | G-2  | ✅         | `pump-radar-query.dto.ts` ràng buộc query/param                                     |
> |              | G-3  | ✅         | `rpc-to-http` log err gốc + message generic (`rpc-to-http.spec`)                    |
> |              | G-4  | ✅         | `upsertAlertConfig` bắt `P2003`→404                                                 |
> | Frontend     | F-1  | ✅         | `score-row.tsx` tách Client Component                                               |
> |              | F-2  | ✅         | `signals/helpers.ts` `fmtPct/fmtScore` + test                                       |
> |              | F-3  | ✅         | DTO monitor → `packages/contracts/src/monitor.ts`                                   |
> |              | F-4  | ✅         | `lib/api.ts` `AbortSignal.timeout` → `ApiError(504)`                                |
> |              | F-5  | ✅         | Watchlist cột Alert fetch thật                                                      |
> |              | F-6  | ✅         | `radar/page.tsx` `page-data.ts` + `Promise.allSettled`                              |

### Scoring-core / contracts

- **S-1 · Nhóm `social` bị loại khỏi toàn bộ sub-score** — `packages/scoring-core/src/scoring.ts:49,83-100`. `computePumpScore` không gọi `groupScore(..., 'social')` nên `mindshare/googleTrends/sectorRs` không vào rawScore, nhưng vẫn xuất hiện trong `reasons` với weight narrative. → gộp social vào sub-score (hoặc tạo `socialScore`) và đồng bộ `buildReasons`. Test tính tay rawScore đủ 5 nhóm.
- **S-2 · `FeatureGroup` lệch giữa 2 package** — `packages/contracts/src/coin.ts:23` (`market|onchain|social|fundamental|derivatives`) vs `scoring-core/types.ts:32` (`technical|derivatives|onchain|social|narrative|fundamental`). Khác `market` vs `technical`, thiếu `narrative`. → hợp nhất một nguồn sự thật. Đồng thời `ScoreReasonItem` (contracts, contribution 0..1) lệch `ReasonItem` (scoring-core, 0..100) — thống nhất scale.
- **S-3 · `rawScore` cộng nhóm thiếu = 50 không re-normalize** — `scoring.ts:60-68`. Nhóm thiếu data đóng góp `50×weight`, kéo điểm về trung tính. → quyết định: re-normalize theo nhóm active **hoặc** viết test + doc khẳng định hành vi cố ý.
- **S-4 · `breakoutDistAt` off-by-one + mẫu số** — `indicators.ts:166-170`. Window `slice(i-55,i)` không gồm bar hiện tại, lệch doc "max(high,55d)". → thống nhất `slice(i-54,i+1)` hoặc sửa doc; thêm test giá trị cụ thể.
- **S-5 · Indicator khai báo nhưng thiếu hàm/test** — `types.ts:11-12` (`ma200Reclaim`, `mcVsAth`), `atrPctAt` không có test. → xác nhận nơi tính point-in-time; bổ sung test no-look-ahead.

### Pipeline / feature-store

- **H-1 · `getFeatureHistory` ORDER BY sai field** — `feature-store.service.ts:59-66`. Order theo `eventDate DESC` trộn nhiều `asOf` revision → z-score history lẫn giá trị revise; không nhất quán với `getUniverseHistoriesBatch` (order `asOf DESC`). → `DISTINCT ON (eventDate) WHERE asOf <= D ORDER BY eventDate DESC, asOf DESC`.
- **H-2 · Thiếu index cho query `asOf`-only** — `schema.prisma:54-55`. `getActiveSymbolsAsOf` filter theo `asOf` không có leading `symbol/name` → không dùng được index hiện có. → thêm `@@index([asOf])` (và cân nhắc `[symbol, asOf]`).
- **H-3 · Upsert `Promise.all` không atomic** — `score.processor.ts:82-90`, `normalize.processor.ts:67-76`. 1 fail reject cả batch → retry toàn bộ; downstream đọc score nửa vời. → bọc `prisma.$transaction`.
- **H-4 · `Signal` thiếu idempotency + outcome quét lẫn run** — `schema.prisma:122-138`, `signal.processor.ts:77`, `outcome.processor.ts:33-38`. `Signal` không `@@unique`, `create` (không upsert) → retry tạo trùng; `OutcomeProcessor` bỏ qua `job.data`, quét **mọi** signal đủ hạn của mọi run. → thêm `@@unique([symbol, dateD])`, đổi sang upsert/`updateMany` có điều kiện `status:'open'`.

### Collectors (C3) — xem Đợt 2 cho wrapper chung

- **C3-1 · `fetchTop100`/BTC klines ngoài try/catch** — `ingest.processor.ts:73,76,172,261`. CoinGecko 429 (free tier hay gặp) → throw → cả job fail, không feature nào ghi. → degrade (cache/rỗng) hoặc bọc try/catch + abort mềm.
- **C3-2 · GoogleTrends silent catch mức `debug`** — `google-trends-collector.service.ts:80-83`. Nuốt cả lỗi parse (Google đổi schema/block) ở mức debug → feature biến mất âm thầm. → tách lỗi parse (log `warn`) khỏi lỗi network.

### Scoring API / Monitoring

- **M-1 · Thiếu `ValidationPipe` global + DTO validate** — `apps/pump-radar/src/main.ts:5-12`; `monitoring.controller.ts:52-95` nhận `CreateModelConfigInput` (interface, runtime không kiểm). → `useGlobalPipes(new ValidationPipe({whitelist:true, transform:true}))` + class DTO.
- **M-2 · `ParseIntPipe` không chặn limit âm/khổng lồ** — `scoring.controller.ts:18,32`, `monitoring.controller.ts:39-40,84`. `take:-5`/`take:999999` → DoS/OOM. → clamp `[1, 100]`.
- **M-3 · Read-API không lọc `modelVersion`** — `scoring.service.ts:32-56`. 1 ngày nhiều version/symbol → leaderboard trùng symbol, trộn điểm model. → lọc theo version active.
- **M-4 · Backtest thiếu liquidity filter → lift lạc quan giả** — `scripts/validate/run.ts:178-194`. Không áp `minQuoteVol` như live → coin micro-cap đẩy precision@10 cao hơn thực. **Quan trọng: gate P0 có thể dựa trên edge không tồn tại.** → áp cùng bộ lọc thanh khoản ở backtest.
- **M-5 · A/B compare join sai version + window theo `now`** — `model-calibration.service.ts:103-120`, `scoring.service.ts:92,95,118-120`. `Signal` không mang `modelVersion` → cùng signal gán cho cả 2 version; window từ wall-clock lệch khi job trễ. → thêm `modelVersion` vào `Signal`; mốc window từ `MAX(asOf)`.

### Gateway / microservices

- **G-1 · `ValidationPipe` thiếu `forbidNonWhitelisted`** — `apps/api-gateway/src/main.ts:12`. Field lạ bị strip âm thầm. → thêm `forbidNonWhitelisted: true`.
- **G-2 · Proxy pump-radar không validate query/param** — `pump-radar.controller.ts:43,52-53,97,104-125`. `versionA/B`, `from/to`, `status`, `feature` không ràng buộc; `limit` không giới hạn. → DTO query `@IsOptional/@IsISO8601/@IsIn/@Min/@Max`.
- **G-3 · `rpc-to-http.ts` nuốt lỗi lạ thành 502 + lộ message nội bộ** — `common/rpc-to-http.ts:13-31`. → log `err` gốc trước khi map; message generic cho client.
- **G-4 · `upsertAlertConfig` không bắt `P2003`** — `user-service/.../watchlist.service.ts:80-96`. userId không tồn tại → 502 thay vì 404; còn cho tạo alert cho symbol chưa add watchlist. → bắt `P2003`→404; cân nhắc yêu cầu symbol ∈ watchlist.

### Frontend

- **F-1 · Event handler trong Server Component** — `apps/web/app/radar/page.tsx:155-160`. `<tr onMouseEnter/onMouseLeave>` trong Server Component → không chạy / lỗi runtime. → tách row ra Client Component, hoặc dùng CSS `:hover`.
- **F-2 · Nguy cơ `NaN%` ở signals** — `apps/web/app/radar/signals/page.tsx:125,138`. → helper `fmtPct/fmtScore` trả `'—'` khi `!Number.isFinite`; tách ra `helpers.ts` + test (route signals hiện **không có helper/test** — trái DoD).
- **F-3 · DTO monitoring/model-config inline trong `lib/api.ts:51-76`** vi phạm `@repo/contracts`; `monitor/helpers.ts:3-18` khai báo lại shape. → chuyển vào `packages/contracts`, import ở cả gateway & web.
- **F-4 · `lib/api.ts:22-34` không có timeout** — → `AbortSignal.timeout(8000)` + map thành `ApiError(504)`; thêm `loading.tsx`.
- **F-5 · Watchlist cột Alert hard-code `null`** — `apps/web/app/radar/watchlist/page.tsx:113`. → fetch alert-config thật hoặc ẩn cột.
- **F-6 · `radar/page.tsx:77-81` double-fetch + nuốt lỗi khó hiểu** — → `Promise.allSettled`, chỉ báo đỏ khi `scores` fail.

---

## 5. 🟡 Đợt 2 — Resilience C3 (wrapper HTTP chung)

**Điểm C3 hiện 4.5/10 — 4/5 trụ cột vắng mặt.** Giải pháp gọn nhất: trích một `httpGetJson<T>(url, opts)` dùng chung cho cả 11 collector, bao gồm:

- **Timeout** mọi `fetch` (hiện **không collector nào** có) — `AbortSignal.timeout(8000)`. Nếu không, API ngoài hang → treo cứng cả pipeline. (binance:11,43 · coingecko:63 · coinglass:35 · coinmarketcal:52 · defillama:23 · github:93 · google-trends:38,65 · lunarcrush:39 · smartmoney:61 · onchain-supply:34 · stablecoin:29)
- **Retry/backoff** cho 429/5xx/network (3 lần, exp backoff + jitter, tôn trọng `Retry-After`).
- **Circuit breaker**: sau K lỗi liên tiếp → short-circuit phần còn lại của batch (CoinGlass/GitHub/GoogleTrends/SmartMoney loop per-symbol tới 60 lần).
- **Cache** theo nguồn/TTL: `fetchTop100` gọi **3 lần/run** (market/onchain/social); DefiLlama `/protocols` tải 2 lần.
- **Confidence thật**: hiện mọi feature hardcode `confidence: 'high'` (`ingest.processor.ts` — 11 chỗ), kể cả GoogleTrends tự nhận "low confidence". → collector trả `{value, confidence}`; scoring **thực sự** dùng confidence để hạ trọng số.

Collector yếu nhất cần ưu tiên: **GoogleTrends** (unofficial, silent catch) → **CoinGecko** (throw, SPOF, gọi 3×) → **CoinGlass** (field parse không chắc đúng, degrade im lặng).

Khác: `stablecoin:49-53` giả định điểm cách đúng 1 ngày (dùng offset mảng thay vì timestamp); `smartmoney:35-41` `TRACEABLE_SYMBOLS` hardcode; `lunarcrush:39` API key trong query string (nên dùng header).

---

## 6. 🟢 Đợt 3 — Medium / Low (dọn dẹp)

- **Scoring-core:** `returnAt:75`/`bollingerWidthAt:90` dùng falsy check loại nhầm giá trị 0 → dùng `isFinite && >0`. `computeRegimeFactor:135-138` cold-start trả 1.0 (risk-on) — thiên lệch lạc quan, cân nhắc trung tính/`confidence:low`. `normalizeUniverse:51-66` self-inclusion trong population. `groupScore` quét 105 iteration/coin — build sẵn `Map<group, feature[]>`.
- **Pipeline:** `confidence` nên theo collector (M-4 trên); `eventDate: date` cho onchain/social dùng timestamp run (ingest.processor.ts:159…); `getLatestFeaturesAsOf` không whitelist `name`; `PriceCandle` thiếu cột `volume` (base). Dọn `as any` cho `reasons` JSON (→ type ở contracts).
- **Monitoring:** `detectOutliers:70-98` std gồm chính outlier + trộn cross-symbol → dùng median/MAD hoặc leave-one-out. `compareVersions:106-117` N+1 query → gom 1 query. `createConfig` không validate `sum(weights)=1`; `activateConfig` deactivate+activate không trong transaction. `getRecentHealth` `expectedCount=60` hardcode.
- **Gateway/notification:** Telegram (`telegram.service.ts:34-44`) không retry/rate-limit/timeout. Test `notifications.service.spec.ts:39-43` mâu thuẫn intent (assert throw trong khi thiết kế graceful). Health endpoint tĩnh, không ping downstream. `pump-radar.controller.ts:18` proxy `fetch` không timeout. Symbol `@Param` không validate (maxlen/regex) ở remove/alert-config.
- **Frontend:** timezone hiển thị không nhất quát (`toUTCString` vs `toLocaleDateString()` không tham số → hydration lệch) → helper `formatDate` cố định `timeZone:'UTC'`. `[symbol]/page.tsx:71-77` `?? 50` biến "no data" thành điểm trung tính. `barPct = contribution*400` magic number không test. `packages/ui` (button/card) thiếu test (trái DoD). Palette màu copy-paste → tokens ở `packages/ui`.

---

## 7. Checklist cập nhật tài liệu/memory sau khi fix

- [ ] Sau mỗi đợt: chạy `pnpm test` xanh + cập nhật test counts trong memory `project-pump-radar-state`.
- [ ] Nếu đổi `FeatureGroup`/contracts: cập nhật `docs/pump-radar-tong-quan.md` §7.
- [ ] Nếu thêm auth: cập nhật sơ đồ luồng trong `CLAUDE.md` + tong-quan.
- [ ] C3 wrapper: ghi chú vào tong-quan §6.4 (C3) là đã hiện thực hóa.
</content>

</invoke>
