---
name: feature-with-tests
description: Quy trình chuẩn để triển khai BẤT KỲ feature/story/bugfix nào trong monorepo này — luôn kèm unit test (Frontend + Backend) và chạy test xanh trước khi coi là xong. Dùng khi được yêu cầu implement code, thêm chức năng, sửa bug, hoặc hoàn thành một story P* trong execution plan.
---

# Feature with Tests — quy trình bắt buộc

Mọi lần viết code trong repo này đều PHẢI theo quy trình dưới đây. Code không có test tương ứng = CHƯA xong. Tham chiếu: `AGENTS.md` (§Testing) và `docs/pump-radar-testing-guide.md`.

## Bước 1 — Xác định tầng & runner

Xác định code thuộc tầng nào để chọn đúng test runner:

- Logic thuần (`packages/scoring-core`, `packages/contracts`) → **Vitest**, `*.test.ts`.
- Backend NestJS (`api-gateway`, `*-service`, monolith `pump-radar`) → **Jest**, `*.spec.ts`.
- Frontend (`apps/web`, `packages/ui`) → **Vitest + @testing-library/react**, `*.test.tsx`.

Nếu một thay đổi chạm cả FE lẫn BE (ví dụ thêm endpoint + hiển thị), phải có test ở **cả hai** phía.

## Bước 2 — Viết code theo đúng convention repo

Đặt file đúng folder theo `AGENTS.md`. Giữ logic quyết định (chỉ báo, điểm, điều kiện) trong code **thuần, dễ test** (ưu tiên đẩy vào `scoring-core` thay vì nhét trong service/component).

## Bước 3 — Viết unit test CÙNG lần (không để sau)

Cho mỗi đơn vị code mới/sửa:

- ≥1 test **happy path** + ≥1 test **edge** (giá trị 0, mảng rỗng, lỗi nguồn, biên ngưỡng).
- Mock mọi phụ thuộc ngoài (API sàn, Prisma, Redis) — không gọi mạng/DB thật.
- `scoring-core`: bắt buộc test **no-look-ahead** (chỉ dùng dữ liệu t≤D) và đúng công thức.
- Nếu là **bugfix**: viết regression test **tái hiện bug trước**, xác nhận nó đỏ, rồi mới sửa cho xanh.

## Bước 4 — Chạy test, đảm bảo xanh

- Chạy `pnpm --filter <pkg> test` cho package vừa đụng, và `pnpm test` nếu thay đổi liên package.
- KHÔNG kết thúc task khi còn test đỏ, test bị skip để pass, hoặc code chưa có test.
- Nếu test infra của package chưa tồn tại (dự án đang scaffold), thiết lập runner trước theo `docs/pump-radar-testing-guide.md` §3.

## Bước 5 — Cập nhật trạng thái & báo cáo

- Nếu thuộc một story trong `docs/pump-radar-execution-plan.md`: chỉ đổi sang ✅ **Done** khi code + test đi kèm + `pnpm test` xanh (đạt DoD).
- Báo cáo trung thực: liệt kê test đã thêm và kết quả chạy. Nếu có test đỏ hoặc phần chưa test được, nói rõ — không che giấu.

## Checklist nhanh (tự kiểm trước khi nói "xong")

- [ ] Code đặt đúng folder theo `AGENTS.md`
- [ ] Có test FE cho phần FE, test BE cho phần BE
- [ ] Mỗi logic quan trọng có happy + edge
- [ ] Bugfix có regression test
- [ ] Phụ thuộc ngoài đã mock
- [ ] `pnpm test` xanh
- [ ] Trạng thái story cập nhật (nếu có)
