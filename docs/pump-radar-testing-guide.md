# Pump Radar — Testing Guide (Tech Lead standard)

> Nguyên tắc tối thượng: **viết code tới đâu, test tới đó — FE và BE.** Code không test = chưa Done.
> Rule ngắn gọn ở `CLAUDE.md` (§Testing). Quy trình thực thi: skill `feature-with-tests`.

## 1. Vì sao bắt buộc

- Hệ thống chấm điểm tài chính: một lỗi chỉ báo/điểm → quyết định sai → mất tiền. Test là lưới an toàn.
- Pipeline nhiều bước (ingest→normalize→score→signal→outcome): test chặn regression khi sửa một mắt xích.
- `scoring-core` dùng chung backtest/live → test đảm bảo "điều validate = điều chạy thật".

## 2. Test stack theo tầng

| Tầng                                                                 | Runner                                      | File                        | Phạm vi test                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------- |
| **Logic thuần** `packages/scoring-core`, `packages/contracts`        | **Vitest**                                  | `*.test.ts` cạnh source     | Chỉ báo, normalize, `computePumpScore`, Zod schema. **No-look-ahead bắt buộc.** |
| **Backend NestJS** `api-gateway`, `*-service`, monolith `pump-radar` | **Jest** (default Nest)                     | `*.spec.ts` cạnh source     | Service (mock Prisma/HTTP), controller, pipeline job, collector (mock API)      |
| **Frontend** `apps/web`, `packages/ui`                               | **Vitest + @testing-library/react** (jsdom) | `*.test.tsx` cạnh component | Render, tương tác user, hook, format hiển thị                                   |

> Dùng **Vitest cho phần không-Nest** (nhanh, ESM), **Jest cho Nest** (hệ sinh thái `@nestjs/testing`). Không trộn trong cùng package.

## 3. Thiết lập (một lần, ở Phase E)

**scoring-core / contracts (Vitest):**

```bash
pnpm --filter @repo/scoring-core add -D vitest
```

`vitest.config.ts`: mặc định đủ; thêm `test: { coverage: { provider: 'v8' } }` nếu cần.

**Nest apps (Jest):** `@nestjs/cli` đã tạo sẵn cấu hình Jest + `@nestjs/testing`. Giữ `jest` trong `package.json` của app.

**Frontend (Vitest + RTL):**

```bash
pnpm --filter web add -D vitest @testing-library/react @testing-library/user-event \
  @testing-library/jest-dom jsdom @vitejs/plugin-react
```

`apps/web/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: ['./vitest.setup.ts'], globals: true },
});
```

`apps/web/vitest.setup.ts`: `import '@testing-library/jest-dom';`

**Turbo (`turbo.json`):** thêm task `test` để `pnpm test` chạy & cache toàn repo.

```json
"test": { "dependsOn": ["^build"], "outputs": ["coverage/**"] }
```

Mỗi package thêm script `"test"` (vitest run / jest).

## 4. Mẫu test từng tầng

**scoring-core (Vitest) — quan trọng nhất:**

```ts
import { describe, it, expect } from 'vitest';
import { zscore, computePumpScore } from './index';

describe('zscore', () => {
  it('trả 0 khi độ lệch chuẩn = 0', () => expect(zscore(5, [5, 5, 5])).toBe(0));
});

describe('computePumpScore — no-look-ahead', () => {
  it('chỉ dùng dữ liệu t<=D, không chạm tương lai', () => {
    const score = computePumpScore(featuresAsOfD, config);
    expect(score.pumpScore).toBeGreaterThanOrEqual(0);
    expect(score.pumpScore).toBeLessThanOrEqual(100);
  });
  it('regimeFactor thấp kéo điểm xuống', () => {
    /* ... */
  });
});
```

**Backend service (Jest):**

```ts
import { Test } from '@nestjs/testing';
import { ScoringService } from './scoring.service';

it('fire signal khi score>=ngưỡng & đủ confluence', async () => {
  const mod = await Test.createTestingModule({
    providers: [ScoringService, { provide: PrismaService, useValue: prismaMock }],
  }).compile();
  const svc = mod.get(ScoringService);
  await expect(svc.evaluate(coin)).resolves.toMatchObject({ fired: true });
});
```

**Collector (Jest) — mock API ngoài, test anti-corruption:**

```ts
it('nguồn lỗi → degrade mềm, feature low-confidence, không throw', async () => {
  httpMock.get.mockRejectedValue(new Error('503'));
  const out = await collector.run();
  expect(out[0].confidence).toBe('low'); // không làm sập pipeline
});
```

**Frontend (Vitest + RTL):**

```tsx
import { render, screen } from '@testing-library/react';
import { PumpScoreBadge } from './pump-score-badge';

it('PumpScore>=75 hiển thị màu "up"', () => {
  render(<PumpScoreBadge score={82} />);
  expect(screen.getByText('82')).toHaveClass('text-up');
});
```

## 5. Chuẩn chất lượng (Definition of Done về test)

- ✅ Mỗi hàm/logic quyết định quan trọng: ≥1 test **happy** + ≥1 **edge** (0, rỗng, lỗi, biên).
- ✅ Mỗi bug fix: thêm **regression test tái hiện bug TRƯỚC** khi sửa.
- ✅ Mock mọi phụ thuộc ngoài (API sàn, Prisma, Redis) — unit test không gọi mạng/DB thật.
- ✅ `pnpm test` xanh trước khi coi task là Done.
- 🎯 Coverage mục tiêu: **`scoring-core` ~100%** (critical); service/collector ≥80%; UI test hành vi (không ép % cao).
- ❌ Không có test "giả" (assert luôn đúng), không skip test để pass.

## 6. Ánh xạ với Execution Plan

Mọi story `P*` chỉ `✅ Done` khi **có test FE/BE tương ứng + `pnpm test` xanh**. Cụ thể các story bắt buộc test nặng:

- `E-4` scoring-core: test chỉ báo + no-look-ahead (gần như full coverage).
- `P0-2/P0-3/P0-4`: test label engine + feature + đo precision.
- `P1-2/P1-4`: test công thức điểm + điều kiện fire/cooldown/confluence.
- `P1-9/P1-10/P1-11`: test component bảng/radar/feed.

## 7. Enforcement cơ học (tùy chọn — bật sau khi có test infra)

Hiện dự án **chưa scaffold** nên chưa gắn hook chạy test. Khi đã có `pnpm test` chạy được, cân nhắc thêm **hook** trong `.claude/settings.json` (qua skill `update-config`) để Claude Code tự nhắc/chạy test — ví dụ `Stop` hook chạy `pnpm test` hoặc `PostToolUse` hook nhắc khi sửa `*.ts(x)` chưa có file test. Rule trong `CLAUDE.md` + skill `feature-with-tests` là lớp tuân thủ chính; hook là lớp chặn cứng bổ sung.

---

### TL;DR

- **Vitest** cho logic thuần + frontend (RTL), **Jest** cho Nest.
- Test **cùng lần** với code; bug → regression test trước.
- `scoring-core` test gần như full; mock mọi I/O; `pnpm test` xanh = điều kiện Done.
