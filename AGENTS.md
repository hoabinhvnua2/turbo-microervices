# AGENTS.md

Turborepo + pnpm monorepo. **Luôn tuân theo quy ước đặt file dưới đây khi gen code mới.**
Khi thêm một thứ gì đó, đặt file vào đúng folder quy định — không tự tạo folder mới hay pattern khác trừ khi được yêu cầu.

## Luồng kiến trúc

```
web (Next.js :3000) ──fetch──► api-gateway (HTTP :4000/api) ──TCP──► user-service (:4001) ──► Postgres
   │ JWT cookie (pr_token)        │ JwtAuthGuard + OwnershipGuard            │ Redis events
   └─ /login (register/login)     └─ ký JWT; user-service verify bcrypt      ▼
                                                              notification-service
```

**Auth (P0-5/P0-6):** `/api/auth/register|login` → user-service xác thực credential (bcrypt), gateway ký JWT (gồm `sub`, `email`, `role`). Route `users/:userId/*` bảo vệ bằng `JwtAuthGuard` (verify Bearer → `req.user`) + `OwnershipGuard` (`token.sub === :userId`, lệch → 403). Route ghi admin (`POST /model-config`, `/model-config/:version/activate`, `/metrics/quality/clamp`) bảo vệ bằng `JwtAuthGuard` + `AdminGuard` (`role !== 'admin'` → 403). `User.role` mặc định `'user'`, cấp admin bằng `UPDATE users SET role='admin'`. Web lưu token ở cookie httpOnly, `lib/session.ts` đọc/ghi, `lib/api.ts` tự gắn `Authorization: Bearer`.

## Nơi đặt file khi gen code (QUAN TRỌNG)

### Frontend — `apps/web/`

| Khi cần thêm...             | Đặt vào                           | Ghi chú                                                                     |
| --------------------------- | --------------------------------- | --------------------------------------------------------------------------- |
| Gọi API tới gateway         | `apps/web/lib/api.ts`             | Thêm method vào object `api`. KHÔNG tạo folder `services/`.                 |
| Type / DTO dùng chung FE↔BE | `packages/contracts/src/`         | Import qua `@repo/contracts`. KHÔNG định nghĩa DTO cục bộ trong `apps/web`. |
| Route / page                | `apps/web/app/<route>/page.tsx`   | App Router. Server Component mặc định.                                      |
| Server Action               | `apps/web/app/<route>/actions.ts` | Bắt đầu bằng `'use server'`.                                                |
| Component gắn với route     | `apps/web/app/<route>/<name>.tsx` | Component dùng chung nhiều nơi → `packages/ui`.                             |
| Component UI tái sử dụng    | `packages/ui/src/<name>.tsx`      | Export lại trong `packages/ui/src/index.ts`.                                |

Types FE **không** tạo folder `types/` riêng — dùng `@repo/contracts`. `lib/api.ts` gọi `GATEWAY_URL/api`, ném `ApiError` khi `!res.ok`.

### Shared contracts — `packages/contracts/src/`

| Khi cần thêm...                      | Đặt vào                              | Ghi chú                                        |
| ------------------------------------ | ------------------------------------ | ---------------------------------------------- |
| DTO / Event interface của một domain | `packages/contracts/src/<domain>.ts` | VD `user.ts`. Rồi `export *` trong `index.ts`. |
| Message pattern (RPC)                | `patterns.ts`                        | VD `USER_PATTERNS`, `EVENTS`.                  |
| Service token / tên service          | `services.ts`                        | VD `SERVICES`.                                 |

### API Gateway — `apps/api-gateway/src/`

| Khi cần thêm...                  | Đặt vào                                                | Ghi chú                                                                              |
| -------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| HTTP controller cho một domain   | `apps/api-gateway/src/<domain>/<domain>.controller.ts` | `@Controller('<domain>')`, forward qua `ClientProxy.send(PATTERN)` + helper `rpc()`. |
| Validation DTO (class-validator) | `apps/api-gateway/src/<domain>/create-<x>.dto.ts`      | `implements` type từ `@repo/contracts`.                                              |
| Module                           | `apps/api-gateway/src/<domain>/<domain>.module.ts`     | Đăng ký trong `app.module.ts`.                                                       |

### Microservices — `apps/user-service/`, `apps/notification-service/` (NestJS)

| Khi cần thêm...   | Đặt vào                                  | Ghi chú                                            |
| ----------------- | ---------------------------------------- | -------------------------------------------------- |
| Handler RPC/event | `src/<domain>/<domain>.controller.ts`    | Dùng `@MessagePattern(PATTERN)` / `@EventPattern`. |
| Business logic    | `src/<domain>/<domain>.service.ts`       | `@Injectable`. Map entity → DTO bằng hàm `toDto`.  |
| Module            | `src/<domain>/<domain>.module.ts`        | Đăng ký trong `app.module.ts`.                     |
| Prisma schema     | `apps/user-service/prisma/schema.prisma` | DB access qua `PrismaService` (`src/prisma/`).     |

## Quy ước chung

- Mỗi domain là một folder chứa đủ `*.controller.ts` / `*.service.ts` / `*.module.ts` (NestJS).
- Type dùng chung FE+BE **luôn** ở `packages/contracts`, không nhân bản.
- Import nội bộ qua alias: `@repo/contracts`, `@repo/ui`; trong `apps/web` dùng `@/lib/...`.
- Lỗi service → `RpcException({ statusCode, message })`; gateway map RPC→HTTP qua `common/rpc-to-http.ts`.
- tsconfig/eslint kế thừa từ `packages/typescript-config` và `packages/eslint-config`.

## Lệnh

- `pnpm dev` — chạy tất cả qua turbo. `pnpm build`, `pnpm lint`, `pnpm format`.
- `pnpm --filter <app> <script>` — chạy cho một app cụ thể.
- `pnpm test` — chạy toàn bộ unit test qua turbo. `pnpm --filter <pkg> test` cho một package.

## Testing — BẮT BUỘC (không có ngoại lệ)

**Mọi code mới PHẢI kèm unit test trong CÙNG lần thay đổi — cả Frontend lẫn Backend.** Code không test = chưa Done.
Chi tiết stack/convention/ví dụ: xem `docs/pump-radar-testing-guide.md`. Quy trình: skill `feature-with-tests`.

- *_Backend (NestJS: api-gateway, *-service, monolith)*_ → **Jest**, file `*.spec.ts` cạnh source. Test service/controller với dependency mock.
- **Logic thuần (`packages/scoring-core`, `packages/contracts`)** → **Vitest**, file `*.test.ts`. Với scoring-core: bắt buộc test **no-look-ahead** + đúng công thức chỉ báo/điểm.
- **Frontend (`apps/web`, `packages/ui`)** → **Vitest + @testing-library/react** (jsdom), file `*.test.tsx`. Test render, tương tác user, state/hook. Server Component: tách logic thuần ra để test.
- **Định nghĩa Done (DoD):** code + test đi kèm, `pnpm test` xanh, mỗi nhánh logic/quyết định quan trọng có ít nhất 1 test (happy + 1 edge). Sửa bug → thêm test tái hiện bug trước khi fix (regression).
- **Không** commit/kết thúc task khi còn test đỏ hoặc code chưa có test tương ứng.
