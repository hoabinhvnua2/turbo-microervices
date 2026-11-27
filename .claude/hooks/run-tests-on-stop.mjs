#!/usr/bin/env node
// Stop hook (lớp chặn CỨNG): khi Claude kết thúc lượt, chạy `pnpm test`. Nếu ĐỎ → block,
// buộc Claude sửa cho xanh trước khi dừng. Nếu xanh → im lặng.
//
// Tự-phòng-vệ:
//  - thoát 0 nếu chưa có test runner hoặc root chưa có script "test" (dự án chưa scaffold).
//  - tôn trọng stop_hook_active để tránh lặp vô hạn.
// Lưu ý: chạy toàn bộ test có thể chậm. Nếu muốn nhẹ hơn, đổi lệnh ở ENABLE sang filter.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const data = (() => {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
})();
if (data.stop_hook_active) process.exit(0); // tránh loop vô hạn

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

const hasRunner =
  existsSync(join(root, 'node_modules', '.bin', 'vitest')) ||
  existsSync(join(root, 'node_modules', '.bin', 'jest'));
if (!hasRunner) process.exit(0);

try {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  if (!pkg?.scripts?.test) process.exit(0);
} catch {
  process.exit(0);
}

try {
  execSync('pnpm -s test', { cwd: root, stdio: 'pipe', timeout: 10 * 60 * 1000 });
  process.exit(0); // tất cả xanh
} catch (e) {
  const out = ((e.stdout?.toString() || '') + '\n' + (e.stderr?.toString() || ''))
    .trim()
    .slice(-4000);
  console.log(
    JSON.stringify({
      decision: 'block',
      reason:
        '❌ Unit test đang ĐỎ — chưa đạt Definition of Done (CLAUDE.md §Testing). ' +
        'Sửa cho xanh rồi mới kết thúc:\n\n' +
        out,
    }),
  );
  process.exit(0);
}
