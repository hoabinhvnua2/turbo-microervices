# Pump Radar — Tech Stack & Library Decisions

> Vai trò: Tech Lead. Danh sách thư viện chốt cho Frontend / Backend / Shared, bám đúng stack repo.
> Quy ước cột **Trạng thái**: ✅ đã có trong repo · ➕ thêm mới · ⭐ lựa chọn chính · ↔ phương án thay thế.

## Nguyên tắc chọn lib

1. **Tái dùng stack sẵn có** (Next 16 / React 19 / Nest 11 / Prisma 6 / ioredis) — không thay nền.
2. **TypeScript-first**, ưu tiên lib **headless + nhẹ**, tránh phụ thuộc nặng khi chưa cần.
3. **Cài theo phase** — không cài hết từ đầu (xem §7).
4. Mỗi nhu cầu **1 lib chính**; chỉ thêm lib thứ 2 khi lib chính không làm được (vd chart tài chính).

## Stack nền (đã có — giữ nguyên)

| Lớp                   | Công nghệ                             | Version          |
| --------------------- | ------------------------------------- | ---------------- |
| Monorepo              | pnpm + Turborepo                      | 10.28 / 2.11     |
| Ngôn ngữ              | TypeScript                            | 5.9.3 (Node ≥20) |
| Frontend              | Next.js (App Router) + React          | 16.4 / 19.2      |
| Backend               | NestJS (+ microservices, config)      | 11.2             |
| ORM / DB              | Prisma + PostgreSQL → **TimescaleDB** | 6.19             |
| Cache/Event           | Redis (ioredis)                       | 5.11             |
| Validation (HTTP DTO) | class-validator / class-transformer   | 0.14 / 0.5       |

---

## 1. Frontend (`apps/web`, `packages/ui`)

| Nhu cầu                                              | Thư viện                                      | Trạng thái | Lý do                                                                        |
| ---------------------------------------------------- | --------------------------------------------- | ---------- | ---------------------------------------------------------------------------- |
| CSS / styling                                        | **Tailwind CSS v4**                           | ➕⭐       | Nhanh, utility-first, hợp dashboard dày dữ liệu                              |
| Component primitives                                 | **shadcn/ui** (trên Radix UI)                 | ➕⭐       | Copy-in, không lock-in, bỏ thẳng vào `packages/ui`; accessible               |
| Icon                                                 | **lucide-react**                              | ➕         | Bộ icon nhẹ, hợp shadcn                                                      |
| Bảng xếp hạng (sort/filter/paginate)                 | **@tanstack/react-table**                     | ➕⭐       | Headless, tự style bằng Tailwind; chuẩn cho bảng 100 coin                    |
| Data fetching client (polling signal feed, realtime) | **@tanstack/react-query**                     | ➕⭐       | Cache + refetch interval cho feed/score; phần server-side vẫn dùng RSC fetch |
| Chart giá / nến + overlay tín hiệu                   | **lightweight-charts** (TradingView)          | ➕⭐       | Chart tài chính tốt nhất, nhẹ; Recharts làm nến kém                          |
| Radar (5 sub-score), bar, line, sparkline            | **Recharts**                                  | ➕⭐       | API React đơn giản, đủ cho widget dashboard                                  |
| Heatmap sector rotation                              | **CSS grid tự build**                         | ➕         | Đơn giản, tránh thêm lib; `@nivo/heatmap` ↔ nếu cần nâng cao                 |
| Form cấu hình alert                                  | **react-hook-form** + **@hookform/resolvers** | ➕         | Nhẹ, ít re-render; nối với Zod                                               |
| Format ngày                                          | **date-fns**                                  | ➕         | Tree-shakeable, hơn moment                                                   |
| Format số/tiền                                       | **Intl.NumberFormat** (native)                | ✅         | Không cần lib                                                                |
| State cục bộ (nếu cần)                               | **Zustand**                                   | ➕↔        | Chỉ thêm khi state client phức tạp; mặc định dựa React Query                 |

> **Quyết định chart:** `lightweight-charts` cho giá/nến + `Recharts` cho radar/bar. Hai lib, trách nhiệm tách bạch. **Không** dùng Chart.js (yếu TS) hay D3 trực tiếp (quá tay).

---

## 2. Backend (`apps/pump-radar` monolith + services sẵn có)

| Nhu cầu                                            | Thư viện                               | Trạng thái | Lý do                                                                             |
| -------------------------------------------------- | -------------------------------------- | ---------- | --------------------------------------------------------------------------------- |
| Framework                                          | NestJS 11                              | ✅         | Giữ nguyên                                                                        |
| ORM                                                | Prisma 6 + driver Postgres             | ✅         | TimescaleDB tương thích; **hypertable tạo bằng raw SQL migration**                |
| Job queue + pipeline (C2)                          | **BullMQ** + **@nestjs/bullmq**        | ➕⭐       | Pipeline có bậc/barrier/retry/idempotency/lock; chạy trên Redis đã có             |
| Trigger cron (enqueue job)                         | **@nestjs/schedule**                   | ➕         | Chỉ để _đẩy job vào BullMQ_, không chạy việc nặng trực tiếp                       |
| HTTP client (collector)                            | **undici** (hoặc `fetch` native)       | ✅/➕      | Node ≥20 có `fetch`; `undici` khi cần pool/timeout mịn hơn                        |
| Rate-limit outbound theo nguồn (C3)                | **Bottleneck**                         | ➕⭐       | Giới hạn req/s theo từng API (Binance/CoinGecko weight)                           |
| Resilience: retry + circuit breaker + timeout (C3) | **cockatiel**                          | ➕⭐       | Gói policy hiện đại (retry, breaker, timeout, bulkhead) cho anti-corruption layer |
| Redis client                                       | ioredis                                | ✅         | BullMQ dùng chung                                                                 |
| Validation HTTP DTO (gateway)                      | class-validator / transformer          | ✅         | Giữ cho gateway (idiomatic Nest)                                                  |
| Thống kê / indicator                               | **tự viết trong `@repo/scoring-core`** | ➕⭐       | Point-in-time chuẩn xác; `simple-statistics` ↔ cho z-score/quantile nếu muốn      |
| Gửi Telegram alert                                 | **grammY**                             | ➕⭐       | Modern, TS tốt; ↔ gọi thẳng Bot API qua `fetch` nếu chỉ gửi                       |
| Gửi email (tùy chọn)                               | **nodemailer**                         | ➕↔        | Chỉ khi cần kênh email                                                            |
| Logging có cấu trúc                                | **nestjs-pino** (pino)                 | ➕⭐       | Log JSON cho monitoring/ops (§Phase 5)                                            |
| Validate biến môi trường                           | **Zod** + @nestjs/config               | ➕         | Fail-fast khi thiếu env/API key                                                   |

> **Chốt dữ liệu sàn:** gọi **REST công khai trực tiếp** (Binance/CoinGecko) qua client có Bottleneck+cockatiel. **Không** dùng `ccxt` ở MVP (nặng); cân nhắc nếu sau này cần nhiều sàn.
> **Không** dùng `technicalindicators` (hộp đen, khó đảm bảo no-look-ahead) — logic chỉ báo tự giữ trong `scoring-core`.

---

## 3. Shared / cross-cutting (`packages/`)

| Package                           | Nhu cầu                                    | Thư viện                           | Trạng thái |
| --------------------------------- | ------------------------------------------ | ---------------------------------- | ---------- |
| `@repo/scoring-core` (MỚI, thuần) | Indicator + normalize + `computePumpScore` | TS thuần (+ `simple-statistics` ↔) | ➕⭐       |
| `@repo/contracts`                 | DTO + schema runtime dùng chung FE↔BE      | **Zod** (suy ra type + validate)   | ➕⭐       |
| `@repo/ui`                        | Component tái dùng                         | shadcn/ui + Tailwind               | ➕         |

> **Chuẩn hóa schema:** dùng **Zod** làm nguồn sự thật cho DTO shared, env, và `ModelConfig` (trọng số/ngưỡng). FE lấy type qua `z.infer`; gateway giữ class-validator cho HTTP là chấp nhận được (không ép refactor). Cầu nối `nestjs-zod` ↔ nếu muốn thống nhất hẳn.

---

## 4. Testing & Dev tooling

| Nhu cầu                                  | Thư viện              | Trạng thái | Ghi chú                                                       |
| ---------------------------------------- | --------------------- | ---------- | ------------------------------------------------------------- |
| Unit test `scoring-core` (bắt buộc — C4) | **Vitest**            | ➕⭐       | Nhanh, hợp package thuần; test no-look-ahead & công thức điểm |
| Test Nest apps                           | **Jest**              | ✅         | Default của Nest; giữ                                         |
| Chạy script TS (Phase 0)                 | **tsx**               | ➕         | Chạy `.ts` trực tiếp không build                              |
| Lint / format                            | ESLint 9 + Prettier 3 | ✅         | Giữ config `@repo/*`                                          |
| Build/cache                              | Turborepo             | ✅         | Thêm task cho app mới                                         |

---

## 5. Không dùng (loại có chủ đích — tránh bàn lại)

| Bị loại               | Lý do                               |
| --------------------- | ----------------------------------- |
| Redux / Redux Toolkit | Thừa; React Query + Zustand đủ      |
| Chart.js              | TS yếu, kém cho chart tài chính     |
| Moment.js             | Nặng, không tree-shake → date-fns   |
| ccxt (ở MVP)          | Nặng; REST công khai đủ             |
| technicalindicators   | Hộp đen, rủi ro look-ahead          |
| TypeORM / Drizzle     | Đã chuẩn Prisma                     |
| Axios                 | `fetch`/`undici` native đủ; bớt dep |

---

## 6. Rủi ro tích hợp (tech-lead note)

- **Prisma × TimescaleDB:** Prisma không quản hypertable → viết raw SQL migration (`create_hypertable`) + giữ Prisma cho CRUD thường. Kiểm thử sớm ở `E-3`.
- **Tailwind v4 × Next 16:** dùng cấu hình v4 mới (PostCSS plugin) — verify khi scaffold.
- **BullMQ cần Redis bền:** đảm bảo Redis persist (AOF) để job không mất khi restart.
- **React 19 × thư viện chart:** xác nhận Recharts/lightweight-charts tương thích React 19 khi cài (E-1).

---

## 7. Cài đặt theo phase (không cài hết từ đầu)

**Phase E — Enablers**

```bash
# scoring-core (package thuần) + test
pnpm --filter @repo/scoring-core add -D vitest
pnpm --filter @repo/scoring-core add simple-statistics        # optional
# queue/pipeline trong app monolith
pnpm --filter pump-radar add bullmq @nestjs/bullmq @nestjs/schedule
pnpm --filter pump-radar add bottleneck cockatiel undici nestjs-pino pino
pnpm --filter @repo/contracts add zod
pnpm add -Dw tsx                                              # chạy script Phase 0
```

**Phase 0 — Validation (chủ yếu dùng scoring-core + tsx, data free)** — không thêm lib mới đáng kể.

**Phase 1 — MVP (Frontend + alert)**

```bash
# web
pnpm --filter web add @tanstack/react-table @tanstack/react-query recharts lightweight-charts \
  react-hook-form @hookform/resolvers zod date-fns lucide-react
pnpm --filter web add -D tailwindcss @tailwindcss/postcss
# shadcn/ui: khởi tạo bằng CLI, component đổ vào packages/ui
# alert
pnpm --filter notification-service add grammy
```

**Phase 2–4** — thêm client cho nguồn mới (GitHub/DefiLlama/LunarCrush/Nansen) qua `undici`, không cần SDK riêng; `nodemailer` nếu bật email.

---

### TL;DR

- **FE:** Next 16/React 19 (có) + **Tailwind v4 + shadcn/ui + TanStack Table + TanStack Query + Recharts + lightweight-charts** + react-hook-form/Zod.
- **BE:** NestJS 11 + Prisma 6/TimescaleDB (có) + **BullMQ + Bottleneck + cockatiel + undici + nestjs-pino** + grammY.
- **Shared:** `@repo/scoring-core` (TS thuần, Vitest), **Zod** cho contracts/env/config.
- **Nguyên tắc:** tái dùng nền, 1 nhu cầu 1 lib, cài theo phase, giữ logic chỉ báo tự viết để đảm bảo point-in-time.
