#!/usr/bin/env node
// PostToolUse hook (Edit|Write|MultiEdit): nhắc khi sửa/ tạo file source .ts/.tsx
// mà CHƯA có file test đi kèm. KHÔNG chặn — chỉ bơm nhắc nhở cho Claude (additionalContext).
//
// Tự-phòng-vệ: im lặng thoát 0 nếu dự án chưa cài test runner (vitest/jest) → an toàn khi
// bật sớm lúc chưa scaffold. Xem .claude/hooks/README.md để bật.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';

const data = (() => {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
})();
const fp = data?.tool_input?.file_path || data?.tool_input?.filePath;
if (!fp) process.exit(0);

const ext = extname(fp);
if (ext !== '.ts' && ext !== '.tsx') process.exit(0);

const base = basename(fp);
// Bỏ qua: chính file test, type decl, config/setup, entrypoint/barrel
if (/\.(test|spec)\.(ts|tsx)$/.test(base)) process.exit(0);
if (base.endsWith('.d.ts')) process.exit(0);
if (/\.(config|setup)\.(ts|tsx)$/.test(base)) process.exit(0);
if (['index.ts', 'index.tsx', 'main.ts', 'app.module.ts'].includes(base)) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
// Tự-phòng-vệ: chưa có test runner → không nhắc
const hasRunner =
  existsSync(join(root, 'node_modules', '.bin', 'vitest')) ||
  existsSync(join(root, 'node_modules', '.bin', 'jest'));
if (!hasRunner) process.exit(0);

const dir = dirname(fp);
const name = base.replace(/\.(ts|tsx)$/, '');
const companions = [
  `${name}.test.ts`,
  `${name}.test.tsx`,
  `${name}.spec.ts`,
  `${name}.spec.tsx`,
].flatMap((f) => [join(dir, f), join(dir, '__tests__', f)]);
if (companions.some(existsSync)) process.exit(0);

const testExt = ext === '.tsx' ? 'tsx' : 'ts';
const kind =
  ext === '.tsx' ? '.test.tsx (Vitest + RTL)' : '.test.ts (Vitest) / .spec.ts (NestJS Jest)';
const msg =
  `⚠️ Testing rule (CLAUDE.md §Testing): "${base}" chưa có unit test đi kèm. ` +
  `Thêm "${name}.${testExt === 'tsx' ? 'test.tsx' : 'test.ts'}" ${kind} trong cùng lần thay đổi ` +
  `(happy + edge; bugfix → regression test trước). Chạy "pnpm test" xanh mới coi là Done. ` +
  `Quy trình: skill feature-with-tests.`;

console.log(
  JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: msg },
  }),
);
process.exit(0);
