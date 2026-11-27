# Pump Radar — Hệ thống phát hiện altcoin sắp pump (Top 100)

> Tài liệu tổng quan (v2 — đã gộp review BA). Vai trò: chuyên gia crypto + senior BA thiết kế hệ thống
> BE + FE + DB để quét top 100 altcoin, phân tích, chấm điểm và cảnh báo đồng nào có xác suất **pump** cao.
>
> **Disclaimer:** Công cụ hỗ trợ ra quyết định, KHÔNG phải lời khuyên đầu tư. Dự đoán pump là xác suất, không
> chắc chắn; thị trường có thao túng, tin giả, rủi ro mất vốn. Mọi tín hiệu phải kiểm chứng forward (paper-trade)
> trước khi dùng tiền thật.

---

## 1. Mục tiêu & phạm vi

- **Input:** Top 100 altcoin (định nghĩa universe — xem §2).
- **Xử lý:** Thu thập dữ liệu nhiều chiều (giá, phái sinh, on-chain, social, fundamental) → chuẩn hóa point-in-time → chấm `PumpScore` (0–100) → tự đo kết quả.
- **Output:**
  1. Bảng xếp hạng coin theo `PumpScore` (dashboard).
  2. Trang chi tiết coin: điểm thành phần + **lý do** (explainability).
  3. **Cảnh báo sớm** khi coin vượt ngưỡng (Telegram / email / web push).
  4. **Theo dõi chất lượng tín hiệu** theo thời gian (rolling precision).

Triết lý cốt lõi: **pump đến từ sự hội tụ (confluence) của nhiều tín hiệu dẫn (leading) trong đúng bối cảnh thị trường (regime)**, không từ một tín hiệu đơn lẻ. Hệ thống đi tìm sự hội tụ đó, và **tự kiểm chứng** mình đúng bao nhiêu.

---

## 2. Các quyết định nghiệp vụ (ĐÃ CHỐT)

> Đây là "đích" của hệ thống. ✅ = đã chốt; ⏳ = mặc định đang dùng, có thể tinh chỉnh sau.

| #                                 | Quyết định  | Trạng thái                                                                                          | Giá trị |
| --------------------------------- | ----------- | --------------------------------------------------------------------------------------------------- | ------- |
| **D1. Định nghĩa "pump" (label)** | ✅ Chốt     | **coin − BTC ≥ +30% trong 14 ngày** (loại beta thị trường)                                          |
| **D2. Horizon & cách đo**         | ⏳ Mặc định | Cửa sổ **14 ngày**, đo theo **max run-up** trong cửa sổ (bắt đỉnh pump, không chỉ close)            |
| **D3. Định nghĩa universe**       | ⏳ Mặc định | **Top 100 theo market cap**, loại stablecoin & wrapped & BTC/ETH; snapshot thành phần **hàng tuần** |
| **D4. Persona**                   | ✅ Chốt     | **Cá nhân tự trade** (swing vài tuần) — chưa cần compliance/ToS                                     |
| **D5. KPI thành công**            | ⏳ Mặc định | `precision@10 ≥ 2× base rate` trên forward test ≥ 8 tuần; ≤ ~10 tín hiệu/tuần                       |
| **D6. Ngân sách data trả phí**    | ✅ Chốt     | **$0 (free-first)** — chỉ chi khi validation chứng minh nguồn đó tăng precision                     |
| **D7. Kiến trúc**                 | ✅ Chốt     | **Modular monolith** (1 app NestJS + 1 feature store TimescaleDB + scheduled jobs) cho MVP          |

---

## 3. Phân tích case study

Mổ xẻ 2 đợt pump điển hình: **ZEC** rồi **NEAR** (dòng tiền luân chuyển từ cái trước sang cái sau).

### 3.1 ZEC (Zcash) — narrative "privacy" + siết cung

**Bối cảnh:** định giá thấp so với đỉnh lịch sử, liquid float nhỏ → bật tăng nhiều lần trong thời gian ngắn.

| Dấu hiệu sớm                               | Bản chất               | Vì sao là tín hiệu dẫn                                   |
| ------------------------------------------ | ---------------------- | -------------------------------------------------------- |
| **% cung vào shielded pool tăng đều**      | On-chain đặc thù Zcash | Chuyển sang "cất giữ dài hạn" → giảm cung bán + niềm tin |
| **Exchange reserve giảm**                  | Coin rút khỏi sàn      | Cung sàn cạn → dễ bị siết (supply squeeze)               |
| **Liquid float nhỏ + MC thấp so ATH**      | Cấu trúc cung          | Dòng tiền nhỏ cũng đẩy giá mạnh (reflexivity)            |
| **Mindshare từ KOL uy tín tăng**           | Social/narrative       | Narrative privacy được người ảnh hưởng châm ngòi         |
| **Cả nhóm privacy coin cùng động**         | Sector rotation        | Dòng tiền vào cả "theme"                                 |
| **Nền tích lũy nhiều tháng + volume bung** | Kỹ thuật               | Breakout có volume xác nhận                              |
| **OI tăng dần → short squeeze**            | Derivatives            | Đòn bẩy vào; short bị thanh lý đẩy giá                   |

**Công thức ZEC:** `cung khan (on-chain + float nhỏ)` × `narrative châm ngòi` × `định giá rẻ so ATH` × `breakout có volume`.

### 3.2 NEAR — narrative "AI" + luân chuyển dòng tiền

**Bối cảnh:** sau khi privacy chạy, dòng tiền luân chuyển sang large-cap có câu chuyện mạnh. NEAR gắn narrative **AI x crypto** (uy tín AI của đội ngũ).

| Dấu hiệu sớm                            | Bản chất        | Vì sao là tín hiệu dẫn                      |
| --------------------------------------- | --------------- | ------------------------------------------- |
| **Narrative AI nóng toàn thị trường**   | Sector rotation | "Theme" dẫn dắt dòng tiền cả chu kỳ         |
| **Dev activity tăng (GitHub)**          | Fundamental     | Hệ sinh thái tăng tốc trước thị giá         |
| **Active addresses / TVL / usage tăng** | On-chain usage  | Nhu cầu dùng thật tăng                      |
| **RS vs BTC chuyển dương**              | Kỹ thuật        | Coin khỏe hơn thị trường **trước** breakout |
| **Social volume bật quanh catalyst**    | Social          | Sự kiện kéo chú ý                           |
| **OI + dòng tiền phái sinh**            | Derivatives     | Xác nhận đòn bẩy nhập cuộc                  |

**Công thức NEAR:** `narrative dẫn (AI) + độ tín nhiệm` × `fundamental/usage tăng tốc` × `RS vượt BTC sớm` × `catalyst` × `luân chuyển dòng tiền đúng lúc`.

### 3.3 Điểm chung (quan trọng nhất)

1. **Narrative là ngòi nổ**, chỉ "bắt lửa" khi có **cấu trúc cung/cầu thuận lợi** (cung khan / định giá rẻ / usage tăng).
2. **On-chain & dòng tiền đi TRƯỚC giá** (rút khỏi sàn / vào staking-shielded / whale gom).
3. **Sector rotation**: pump theo "theme" và **luân chuyển** (privacy → AI...). Bắt theme đang được bid quan trọng hơn bắt coin lẻ.
4. **Relative strength xuất hiện trước breakout** vài tuần.
5. **Derivatives xác nhận, không dẫn** — khuếch đại cú move, hữu ích canh timing.
6. **BTC regime** quyết định alt có "mùa" hay không.

---

## 4. Bộ tín hiệu dẫn sớm & khả thi (feature catalog)

Phân theo **nhóm** + **sức mạnh dẫn** + **độ khả thi dữ liệu** (free vs trả phí). Đây là xương sống mô hình.

### Nhóm A — On-chain: dòng tiền & cung (dẫn mạnh nhất)

| Tín hiệu                                       | Ý nghĩa bullish         | Nguồn                               | Khả thi                       |
| ---------------------------------------------- | ----------------------- | ----------------------------------- | ----------------------------- |
| Exchange **netflow** âm                        | Giảm áp lực bán         | Glassnode / Santiment / CryptoQuant | Trung bình (phần lớn trả phí) |
| Exchange **reserve** giảm                      | Cung sàn cạn            | CryptoQuant / Glassnode             | Trung bình                    |
| **Supply staked / locked / shielded** tăng     | Siết cung lưu hành      | Staking explorer / chain API        | Khá (tùy chain)               |
| **Smart-money / whale** gom (xem §4.1)         | Tiền thông minh vào sớm | Nansen / Arkham                     | Trả phí                       |
| **Stablecoin inflow**                          | "Đạn" chờ mua           | DefiLlama / chain API               | Khá                           |
| **Liquid float** nhỏ & **unlock** sắp tới thấp | Ít cung xả              | Token Unlocks / CoinGecko           | Free/Khá                      |

#### 4.1 Smart money — dẫn mạnh nhất, nhưng có điều kiện

Theo dõi ví VC / early accumulator / whale có track record. Họ **gom trước khi giá chạy**.

- **Rất hiệu quả** với coin EVM / Solana (vd hệ NEAR).
- **Gần như mù** với coin privacy (vd ZEC — shielded pool) và một số non-EVM L1 → thay bằng _exchange flow + float + supply shielded_.

**Dùng đúng:** (1) net accumulation N ngày, không phải 1 giao dịch; (2) confluence nhiều ví + size đủ lớn; (3) **tự hạ trọng số về 0** cho coin không trace được; (4) cảnh giác front-run ví đã bị gắn nhãn. Thuộc **Phase 3–4** (trả phí).

### Nhóm B — Derivatives (xác nhận & canh timing)

| Tín hiệu                                          | Ý nghĩa                  | Nguồn              | Khả thi            |
| ------------------------------------------------- | ------------------------ | ------------------ | ------------------ |
| **OI acceleration** (tốc độ tăng, không phải mức) | Đòn bẩy nhập cuộc        | Binance, Coinglass | **Free** (Binance) |
| **Funding** không quá nóng / âm khi tích lũy      | Nhiên liệu short squeeze | Binance            | **Free**           |
| **Long/short ratio**, **taker buy/sell**          | Phe mua áp đảo           | Binance            | **Free**           |
| **Liquidation clusters** phía trên                | "Nam châm" giá           | Coinglass          | Free/Khá           |

### Nhóm C — Narrative & Social (ngòi nổ)

| Tín hiệu                             | Ý nghĩa             | Nguồn                       | Khả thi             |
| ------------------------------------ | ------------------- | --------------------------- | ------------------- |
| **Mindshare / share-of-voice** tăng  | Chú ý dồn về coin   | LunarCrush / Santiment      | Free tier / Trả phí |
| **Sector rotation** — theme được bid | Bắt "mùa" narrative | Tự tính từ RS theo category | **Free** (tự build) |
| **Endorsement** KOL uy tín           | Châm ngòi narrative | Twitter/X, news             | Khá                 |
| **Google Trends** tăng               | Quan tâm retail     | Google Trends               | **Free**            |

### Nhóm D — Fundamental / Ecosystem (chất lượng & độ bền)

| Tín hiệu                                                            | Ý nghĩa           | Nguồn              | Khả thi  |
| ------------------------------------------------------------------- | ----------------- | ------------------ | -------- |
| **Dev activity** (commits, contributors)                            | Dự án tăng tốc    | GitHub API         | **Free** |
| **TVL** tăng                                                        | Vốn thực vào DeFi | DefiLlama          | **Free** |
| **Active addresses / tx**                                           | Nhu cầu dùng thật | Explorer / Artemis | Free/Khá |
| **Catalyst calendar** (mainnet, listing, upgrade, unlock, hội nghị) | Sự kiện châm ngòi | CoinMarketCal      | Free/Khá |

### Nhóm E — Technical / Price structure (timing & xác nhận)

| Tín hiệu                              | Ý nghĩa                            | Nguồn          | Khả thi  |
| ------------------------------------- | ---------------------------------- | -------------- | -------- |
| **RS vs BTC** chuyển dương            | Khỏe hơn thị trường trước breakout | Binance klines | **Free** |
| **Nền tích lũy + breakout có volume** | Thoát vùng tích lũy dài            | Binance klines | **Free** |
| **Volume surge / acceleration**       | Dòng tiền thực vào                 | Binance klines | **Free** |
| **Reclaim MA dài hạn** (200D)         | Đổi xu hướng                       | Binance klines | **Free** |
| **MC thấp so ATH** (room to run)      | Dư địa tăng                        | CoinGecko      | **Free** |

### Nhóm F — Market regime (meta-filter, nhân toàn cục)

| Tín hiệu                          | Ý nghĩa                         | Nguồn          | Khả thi  |
| --------------------------------- | ------------------------------- | -------------- | -------- |
| **BTC trend** (close > SMA50/200) | Risk-on mới nên đánh alt        | Binance klines | **Free** |
| **BTC dominance** đi xuống        | Dòng tiền sang alt (alt season) | CoinGecko      | **Free** |

> **Chiến lược dữ liệu:** khởi động với **E + F + B + D free** (Binance + CoinGecko + GitHub + DefiLlama + Google Trends) để chạy ngay; bổ sung **A (on-chain) + C (social) + smart-money** trả phí **chỉ khi validation chứng minh giá trị**.

---

## 5. Mô hình chấm điểm — `PumpScore`

### 5.1 Pipeline chuẩn hóa (point-in-time)

Mỗi feature thô → chuẩn hóa 2 tầng:

1. **Z-score theo chính coin** (lịch sử ~90 ngày) → bất thường so với chính nó.
2. **Percentile rank cross-sectional** (so 99 coin còn lại cùng ngày) → nổi bật so phần còn lại.

→ Đưa mỗi feature về `0..1`.

- **Point-in-time bắt buộc:** tại ngày D chỉ dùng **giá trị biết được tại D** (`asOf ≤ D`) — chống look-ahead **và** chống data-revision/backfill.
- **Cold-start:** coin mới vào top 100 chưa đủ 90 ngày → chỉ dùng cross-sectional rank + gắn cờ `low-confidence` (không bắn alert mạnh).

### 5.2 Sub-score & trọng số (giả thuyết — calibrate bằng validation)

| Sub-score          | Nhóm | Trọng số đề xuất |
| ------------------ | ---- | ---------------- |
| `onchainScore`     | A    | 25%              |
| `technicalScore`   | E    | 25%              |
| `narrativeScore`   | C    | 20%              |
| `derivativesScore` | B    | 15%              |
| `fundamentalScore` | D    | 15%              |

```
raw = 0.25*onchain + 0.25*technical + 0.20*narrative + 0.15*derivatives + 0.15*fundamental   // 0..100
PumpScore = raw × regimeFactor
```

`regimeFactor` ∈ [0..1]: `1.0` khi BTC risk-on (close > SMA50 & dominance không tăng mạnh), hạ `0.3–0.5` khi risk-off — bộ lọc **timing**.

### 5.3 Điều kiện bắn tín hiệu

Fire khi hội đủ: (1) `PumpScore ≥ ngưỡng` (vd 75); (2) `regimeFactor` đạt tối thiểu; (3) **thanh khoản** ≥ ngưỡng (chống coin ma/thao túng); (4) **≥ N nhóm cùng "sáng"** (ép confluence). Thêm **cooldown** để không bắn lại cùng coin mỗi ngày (xem §5.5).

### 5.4 Explainability (bắt buộc)

Mỗi điểm kèm **lý do**: top feature đóng góp (vd "exchange outflow p95, RS vs BTC +18%, mindshare x3, OI +40%/tuần"). Không bao giờ là hộp đen.

### 5.5 Vòng đời & chống nhiễu tín hiệu

- Trạng thái: `open → played_out (đạt mục tiêu) / expired (hết horizon) / invalidated`.
- **Cooldown**: sau khi bắn, không bắn lại cùng coin trong X ngày.
- **Severity**: phân cấp theo điểm & số nhóm hội tụ.

### 5.6 Outcome loop — hệ thống tự kiểm chứng (bắt buộc)

Mỗi `Signal` đã bắn → sau N ngày tính **forward return thực tế** → cập nhật `outcome` (hit/miss) + return. Dashboard theo dõi **precision cuộn (rolling)** để phát hiện **model decay/drift** → trigger re-calibrate trọng số. Đây là thứ biến "đoán" thành "học".

### 5.7 Đánh giá chất lượng (trước khi tin dùng)

- **Forward / paper-trade**: đo `precision@K` realtime.
- So **baseline** (mua coin tăng mạnh nhất) để chắc mô hình thêm giá trị.
- Theo dõi **lift vs random** + **PnL sau phí**; re-calibrate định kỳ.

---

## 6. Kiến trúc hệ thống

> **Quyết định kiến trúc then chốt:** bài toán này là **pipeline ETL + scoring theo lô + dashboard**, không phải hệ transactional high-QPS. `scoring-service` phải **join feature từ mọi domain** mỗi chu kỳ → nếu dùng database-per-service, đây thành _distributed join_ đúng chỗ nóng. Vì vậy ta dùng **một Feature Store trung tâm** (read-model dùng chung) thay vì DB riêng cho từng collector.

```
                         ┌─────────── Collectors (ingest, mỗi nguồn 1 module/service) ───────────┐
  Binance/CoinGecko ──►  market collector                                                         │
  Glassnode/CryptoQuant► onchain collector      ──ghi (point-in-time, asOf)──►  ┌──────────────┐  │
  LunarCrush/GitHub ──►  social collector                                       │ FEATURE STORE│  │
  DefiLlama/Trends ──►   fundamental collector                                  │ (TimescaleDB)│  │
                         └──────────────────────────────────────────────────►  └──────┬───────┘  │
                                                                                       │ đọc      │
                                                        scoring-service (chuẩn hóa + PumpScore + outcome loop)
                                                                                       │ Redis: coin.signal.fired
  web (Next.js :3000) ──► api-gateway (:4000/api) ──► scoring-service / feature store │
                                                                                       ▼
                                                                          notification-service ─► Telegram/Email/Push
```

### 6.1 Lựa chọn triển khai (ĐÃ CHỐT: Phương án A cho MVP)

| Phương án                                                                                                | Khi nào dùng                                              | Đánh đổi                                                                            |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **✅ A. Modular monolith** (1 app NestJS: collectors là modules + scheduled jobs + 1 Postgres/Timescale) | **MVP / Phase 0–1 — ĐÃ CHỐT**                             | Đơn giản, nhanh, dễ join; đủ cho tải batch                                          |
| B. Collectors tách service ghi vào **1 feature store** dùng chung + `scoring-service` riêng              | Nâng cấp sau khi cần thêm/sửa nguồn độc lập, scale ingest | Đúng tinh thần repo nhưng phức tạp hơn; **không dùng db-per-service cho analytics** |

> Đường nâng cấp: giữ ranh giới module (collectors / feature-store / scoring) rõ ràng trong monolith → tách thành service B sau này ít đau.

> Lưu ý: quy ước db-per-service của repo **đúng cho domain transactional** (`user-service`). Workload analytics/scoring cần feature store dùng chung — đây là ngoại lệ có chủ đích.

### 6.2 Các thành phần

| Thành phần                                                 | Trách nhiệm                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Collectors** (market / onchain / social / fundamental)   | Ingest nguồn → ghi feature **point-in-time** (`asOf`, `ingestedAt`) vào `Feature` (raw log). **Là anti-corruption layer** (xem §6.4-C3): rate-limiter, cache, retry/backoff, circuit breaker, degrade mềm. Idempotent (upsert theo unique key) → dùng chung cho live & backfill. |
| **Feature store** (TimescaleDB)                            | 2 lớp (CQRS): `Feature` raw append-only (nguồn sự thật point-in-time) + `FeatureSnapshot` wide-format (read model cho scoring/dashboard). Xem §6.4-C1.                                                                                                                           |
| **`packages/scoring-core`** (package thuần, không Nest/DB) | Toàn bộ indicator + normalization + công thức `PumpScore`. **Dùng chung** bởi Phase 0 script và `scoring` module → backtest = live. Xem §6.4-C4.                                                                                                                                 |
| **scoring module**                                         | Resolve feature as-of D → gọi `scoring-core` → ghi `Score`/`Signal` (kèm `modelVersion`) → **outcome loop**; emit `coin.signal.fired`.                                                                                                                                           |
| **Job pipeline (BullMQ/Redis)**                            | Điều phối có bậc + barrier + idempotency + distributed lock (xem §6.4-C2): `ingest(all) → derive → normalize(barrier) → score → signal → outcome`.                                                                                                                               |
| **notification-service** _(có)_                            | Nghe event → gửi alert (dedup/cooldown/severity).                                                                                                                                                                                                                                |
| **user-service** _(có, db-per-service)_                    | Auth, watchlist, cấu hình alert.                                                                                                                                                                                                                                                 |
| **api-gateway** _(có)_                                     | HTTP, validation, map RPC→HTTP.                                                                                                                                                                                                                                                  |
| **web**                                                    | Dashboard, coin detail, signal feed, outcome monitor.                                                                                                                                                                                                                            |

### 6.3 Luồng một chu kỳ (BullMQ pipeline có barrier)

1. **ingest** (song song): mỗi collector kéo nguồn → upsert vào `Feature` (point-in-time). Nguồn lỗi → degrade mềm, feature `low-confidence`, không chặn pipeline.
2. **derive**: tính feature phái sinh (OI accel, RS, volAccel...).
3. **normalize** — ⛔ _barrier_: chỉ chạy khi đủ feature của universe (cross-sectional cần tất cả coin) → z-score + percentile rank → ghi `FeatureSnapshot` (wide).
4. **score**: `scoring-core` đọc `FeatureSnapshot` → `PumpScore` (+ `modelVersion`) → lưu `Score`.
5. **signal**: coin vượt ngưỡng (+ cooldown + confluence) → `Signal` → emit `coin.signal.fired` → `notification-service` alert.
6. **outcome** (job trễ): signal tới hạn N ngày → tính forward return → cập nhật `outcome`.
7. `web` → `api-gateway` render dashboard + rolling precision.

### 6.4 Năm điểm hardening kiến trúc (bắt buộc làm đúng từ đầu)

- **C1 — Tách read/write feature store (CQRS nhẹ):** `Feature` raw (long-format, append-only, point-in-time) ↔ `FeatureSnapshot` (wide, do pipeline ghi, scoring/dashboard đọc). Tránh pivot EAV đắt đỏ khi chấm điểm. Dùng Timescale **continuous aggregate** cho rollup hay dùng. Index point-in-time: `(symbol, name, asOf DESC)`.
- **C2 — Orchestration bằng BullMQ, không cron thuần:** `@nestjs/schedule` không an toàn đa-instance và khó biểu diễn phụ thuộc. BullMQ cho pipeline có bậc + **barrier trước normalize** + retry + idempotency + distributed lock.
- **C3 — Collector = anti-corruption layer:** rate-limiter theo nguồn, cache, retry/backoff, **circuit breaker**, **degrade mềm** (nguồn chết → `low-confidence`, không sập scoring). Đây là điểm gãy thực tế số 1 (API ngoài).
- **C4 — `scoring-core` dùng chung:** toàn bộ logic chấm điểm là **hàm thuần của (features as-of D)** trong 1 package, để Phase 0 backtest và live chạy **cùng code** → điều validate = điều chạy thật.
- **C5 — Model config versioning:** trọng số/ngưỡng/cooldown là **config versioned**, không hardcode (vì outcome loop sẽ re-calibrate). Mỗi `Score` lưu `modelVersion` để truy nguyên drift.

### 6.5 Khả năng scale & đường tiến hóa

Kiến trúc right-sized cho yêu cầu đã chốt; scale tuyến tính, không có điểm gãy buộc viết lại.

| Chiều scale                  | Chịu được?   | Tiến hóa khi cần                                                                                                           |
| ---------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Số coin (100 → 1.000)        | ✅ Thoải mái | Timescale xử lý dễ; scoring cross-sectional vẫn rẻ                                                                         |
| Tần suất (hourly → intraday) | ⚠️ Khi cần   | Tách **hot path** (giá/OI qua WebSocket) khỏi **cold path** (daily). _Horizon 14 ngày hiện tại chưa cần — không build sớm_ |
| Số user (1 → nhiều)          | ✅           | Scoring tính 1 lần phục vụ nhiều → cache + read-replica; chỉ fan-out notification tăng                                     |
| Số nguồn dữ liệu             | ✅           | Thêm collector module (nhờ C3 cô lập được thay đổi)                                                                        |
| Compute scoring              | ✅           | Stateless → tách worker, song song theo coin                                                                               |

**Đường nâng cấp monolith → phân tán:** giữ ranh giới module rõ (collectors / feature-store / scoring-core / scoring) → tách collector workers → tách scoring worker → read-replica cho API. Ít đau vì ranh giới đã sạch.

---

## 7. Database (Prisma)

> Feature store (phân tích) nên là **TimescaleDB** (Postgres-compatible). `user-service` giữ DB riêng theo convention. Dưới đây là mô hình logic.

### Feature store (analytics)

```prisma
// Danh mục coin + thành phần universe theo thời điểm (chống survivorship)
model Coin {
  id String @id @default(cuid())
  symbol String @unique
  name String
  exchangeSymbol String?
  chain String?           // EVM / Solana / privacy... → quyết định smartMoneyTraceable
  categories String[]     // taxonomy chuẩn hóa cho sector rotation (xem §9 P2)
  athPrice Float?
}
model UniverseSnapshot { id String @id @default(cuid()) date DateTime symbol String rank Int marketCap Float @@unique([date, symbol]) }

// C1 — WRITE side: Feature raw, long-format, append-only, point-in-time.
// Hypertable (Timescale) tạo bằng raw SQL migration: SELECT create_hypertable('Feature','asOf');
model Feature {
  id String @id @default(cuid())
  symbol String
  group String            // market|onchain|social|fundamental|derivatives
  name String             // "exchangeNetflow", "rsVsBtc", "oiAccel"...
  value Float
  confidence String @default("high")  // low = nguồn degrade (C3)
  eventDate DateTime      // ngày dữ liệu thuộc về
  asOf DateTime           // thời điểm biết được giá trị này (point-in-time)
  ingestedAt DateTime @default(now())
  @@unique([symbol, name, eventDate, asOf])   // idempotent upsert
  @@index([symbol, name, asOf])               // truy vấn as-of D
}

// C1 — READ side: snapshot wide-format cho mỗi lần chấm (scoring & dashboard đọc ở đây).
model FeatureSnapshot {
  id String @id @default(cuid())
  symbol String
  scoredAt DateTime
  features Json           // { rsVsBtc: 0.82, oiAccel: 0.91, ... } đã resolve as-of + normalize
  confidence String       // high | low (cold-start / nguồn thiếu)
  @@unique([symbol, scoredAt])
}
model PriceCandle { id String @id @default(cuid()) symbol String interval String openTime DateTime o Float h Float l Float c Float quoteVolume Float @@unique([symbol, interval, openTime]) }
```

### Scoring

```prisma
model Score {
  id String @id @default(cuid())
  symbol String
  date DateTime
  pumpScore Float
  onchainScore Float  technicalScore Float  narrativeScore Float  derivativesScore Float  fundamentalScore Float
  regimeFactor Float
  rank Int
  confidence String   // high | low (cold-start / thiếu nguồn)
  modelVersion String // C5 — config/trọng số nào tạo ra điểm này (truy nguyên drift)
  reasons Json        // top feature đóng góp (explainability)
  @@unique([symbol, date, modelVersion])
}

// C5 — cấu hình model versioned (trọng số, ngưỡng, cooldown) — KHÔNG hardcode
model ModelConfig {
  version String @id          // "v1", "v2"...
  weights Json                // { onchain:0.25, technical:0.25, ... }
  thresholds Json             // { fire:75, minRegime:0.5, minQuoteVol, confluenceGroups }
  cooldownDays Int
  createdAt DateTime @default(now())
  active Boolean @default(false)
}
model Signal {
  id String @id @default(cuid())
  symbol String
  firedAt DateTime @default(now())
  pumpScore Float
  severity String                 // low | medium | high
  reason String
  cooldownUntil DateTime?
  status String @default("open")  // open | played_out | expired | invalidated
  // outcome loop
  evaluatedAt DateTime?
  forwardReturn Float?            // return thực tế sau N ngày
  outcome String?                // hit | miss
}
```

`user-service` DB (giữ nguyên convention): `User`, `Watchlist`, `AlertConfig`.

---

## 8. Shared contracts, API & Frontend

**Contracts (`packages/contracts/src/`):** `coin.ts` (`CoinDto`, `ScoreDto`, `SignalDto`, `FeatureDto`), `patterns.ts` (`SCORING_PATTERNS`, `EVENTS`: `data.updated`, `coin.signal.fired`), `services.ts`. Mọi DTO FE↔BE ở đây, import `@repo/contracts`.

**`packages/scoring-core` (C4):** package thuần (không Nest/DB) chứa indicator + normalization + công thức `PumpScore`, là **hàm thuần của (features as-of D)**. Import bởi cả Phase 0 validation script và scoring module → backtest = live.

**API (qua `api-gateway`):**

| Endpoint                                       | Mô tả                                        |
| ---------------------------------------------- | -------------------------------------------- |
| `GET /api/coins`                               | Top 100 + `PumpScore` mới nhất, sort/filter  |
| `GET /api/coins/:symbol`                       | Chi tiết: sub-score, feature, chart, reasons |
| `GET /api/signals`                             | Feed tín hiệu + outcome                      |
| `GET /api/metrics/precision`                   | Rolling precision (model monitor)            |
| `GET/POST /api/watchlist` · `POST /api/alerts` | Watchlist & cấu hình alert                   |

**Trang (`apps/web/app/`):**

- `/` Dashboard: xếp hạng theo `PumpScore` + heatmap category (sector rotation) + lọc narrative.
- `/coin/[symbol]`: radar 5 sub-score, chart giá + overlay tín hiệu, bảng feature + percentile, lý do.
- `/signals`: feed realtime + trạng thái + outcome.
- `/monitor`: rolling precision / lift / drift.
- `/watchlist`: coin theo dõi + cấu hình alert.

Component tái sử dụng → `packages/ui`. Gọi API qua `apps/web/lib/api.ts`.

---

## 9. Lộ trình triển khai

| Phase                                     | Nội dung                                                                                                                        | Dữ liệu        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| **0 — Validation gate (CỔNG QUYẾT ĐỊNH)** | Script/notebook chấm điểm free + đo `precision/lift` vs baseline (hoặc paper-trade 4–6 tuần). **Chỉ build tiếp nếu vượt gate.** | Free           |
| **1 — MVP**                               | Modular monolith: collector market + nhóm **E + F + B** free + scoring + **outcome loop** + dashboard xếp hạng                  | Free           |
| **2 — Fundamental**                       | Collector social/fundamental free: GitHub, TVL, Google Trends, catalyst, sector rotation                                        | Free           |
| **3 — On-chain**                          | Collector onchain: exchange flow/reserve, supply locked, unlock                                                                 | Free + trả phí |
| **4 — Social/Smart-money**                | Mindshare (LunarCrush/Santiment), whale (Nansen/Arkham); alert + watchlist hoàn chỉnh                                           | Trả phí        |
| **5 — Monitoring & tune**                 | Rolling precision + drift detection + alert collector fail; re-calibrate trọng số                                               | —              |

**Nguyên tắc:** qua **gate Phase 0** trước; mỗi nguồn trả phí chỉ bật khi **re-validate** nó tăng precision.

---

## 10. NFR & Acceptance criteria

**NFR:**

- **Freshness:** giá/OI ≤ 1h; on-chain/social ≤ 24h.
- **Latency:** tín hiệu → alert ≤ vài phút sau khi feature cập nhật.
- **Reproducibility:** mọi điểm số tái tạo được từ feature store **point-in-time**.
- **Resilience:** collector fail → cảnh báo + không âm thầm chấm điểm sai (gắn `low-confidence`).

**Acceptance (mẫu):**

- Mỗi `Score` có `reasons` ≥ 3 feature, nếu không → fail.
- Mỗi `Signal` được chấm `outcome` sau N ngày.
- Coin thiếu lịch sử/nguồn → `confidence = low`, không bắn alert `high`.
- `precision@10 ≥ 2× base rate` trên forward test ≥ 8 tuần (KPI cổng).

---

## 11. Risk register

| #   | Rủi ro                                                        | Mức        | Giảm thiểu                                          |
| --- | ------------------------------------------------------------- | ---------- | --------------------------------------------------- |
| R1  | Xây xong mới biết không có edge                               | **Cao**    | Phase 0 validation gate                             |
| R2  | Chi phí data trả phí vượt ngân sách                           | Cao        | Cost-value + free-first (D6)                        |
| R3  | Validate thổi phồng (survivorship, look-ahead, data revision) | Cao        | Point-in-time feature store + universe snapshot     |
| R4  | Distributed join làm scoring chậm/phức tạp                    | Trung      | Feature store trung tâm (§6)                        |
| R10 | Read-path EAV pivot đắt khi chấm điểm                         | Trung      | Tách `Feature` raw ↔ `FeatureSnapshot` wide — C1    |
| R11 | Job chạy sai thứ tự / cron đôi khi đa-instance                | Trung      | BullMQ pipeline + barrier + idempotency + lock — C2 |
| R12 | Backtest ≠ live (2 code path)                                 | Cao        | `scoring-core` dùng chung — C4                      |
| R13 | API ngoài chết/đổi schema làm sập scoring                     | Cao        | Collector anti-corruption + degrade mềm — C3        |
| R5  | Model decay không ai phát hiện                                | Trung      | Outcome loop + rolling precision                    |
| R6  | Alert fatigue → bỏ dùng                                       | Trung      | Dedup/cooldown/severity                             |
| R7  | Thao túng coin thanh khoản thấp                               | Trung      | Lọc thanh khoản + cảnh báo rủi ro                   |
| R8  | Pháp lý nếu bán tín hiệu                                      | Thấp–Trung | Disclaimer + rà compliance (nếu đổi persona)        |
| R9  | Taxonomy category nhiễu → sector rotation sai                 | Trung      | Chuẩn hóa taxonomy, xử lý coin đa nhãn (P2)         |

---

## 12. Rủi ro nền tảng & disclaimer

1. **Không có chén thánh**: pump phần nhiều reflexive & narrative-driven → mục tiêu là **tăng xác suất**, không chắc thắng.
2. **Thao túng & bẫy thanh khoản**: luôn lọc thanh khoản + cảnh báo.
3. **Overfitting**: không tin trọng số tối ưu trên quá khứ — phải forward test.
4. **Quản trị vốn** ngoài hệ thống: tín hiệu chỉ là đầu vào; sizing & stop-loss do user.

---

### TL;DR

- **ZEC** = siết cung + narrative privacy + định giá rẻ + breakout có volume. **NEAR** = narrative AI + fundamental/usage tăng + RS vượt BTC sớm + luân chuyển dòng tiền.
- **Dấu hiệu sớm khả thi nhất**: on-chain flow (dẫn mạnh, trả phí), RS/breakout+volume (free, dẫn vừa), OI acceleration (free, xác nhận), dev/TVL/narrative (free), **BTC regime** làm lọc timing.
- **Kiến trúc**: modular monolith + feature store point-in-time + scoring + outcome loop (KHÔNG db-per-service cho analytics). Right-sized & scale tuyến tính (§6.5). **5 điểm hardening (§6.4):** C1 tách Feature raw↔snapshot, C2 BullMQ pipeline có barrier, C3 collector anti-corruption, C4 `scoring-core` dùng chung backtest/live, C5 model versioning.
- **Trước khi code phải CHỐT**: định nghĩa pump (D1–D2), universe (D3), persona (D4), KPI (D5), ngân sách data (D6) — và **qua Phase 0 validation gate**.
