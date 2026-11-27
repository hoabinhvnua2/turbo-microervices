# Test-enforcement hooks (ĐÃ CHUẨN BỊ — CHƯA BẬT)

Hook cơ học để đảm bảo "code tới đâu test tới đó" không bị miss. Bổ sung cho rule ở
`CLAUDE.md` (§Testing) và skill `feature-with-tests`.

> **Trạng thái: CHƯA kích hoạt.** Chưa thêm vào `settings.json`. Hai script cũng **tự im lặng**
> nếu dự án chưa cài test runner (vitest/jest) — nên có lỡ bật sớm cũng không gây phiền.

## Hai hook

| Script                     | Event                      | Vai trò                                                              | Chặn?               |
| -------------------------- | -------------------------- | -------------------------------------------------------------------- | ------------------- |
| `check-test-companion.mjs` | `PostToolUse` (Edit/Write) | Sửa/tạo `*.ts(x)` source mà thiếu file test → nhắc Claude thêm test  | ❌ Không (chỉ nhắc) |
| `run-tests-on-stop.mjs`    | `Stop`                     | Khi Claude kết thúc lượt → chạy `pnpm test`; nếu đỏ → chặn, buộc sửa | ✅ Có (lớp cứng)    |

Điều kiện tự-phòng-vệ (cả hai): im lặng thoát nếu chưa có `node_modules/.bin/{vitest,jest}`
(và Stop hook cần root có script `test`). Stop hook tôn trọng `stop_hook_active` để tránh lặp vô hạn.

## Khi nào bật

Sau **Phase E** (đã cài test runner + có `pnpm test` chạy được). Trước đó để nguyên, rule + skill là đủ.

## Cách bật (1 bước)

Tạo/mở `.claude/settings.json` và dán khối `hooks` từ `settings.hooks.example.json` vào.
(Đặt ở `settings.json` — chia sẻ cho cả team; không để ở `settings.local.json` cá nhân, trừ khi chỉ muốn áp cho riêng bạn.)

```jsonc
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/check-test-companion.mjs\"",
          },
        ],
      },
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/run-tests-on-stop.mjs\"",
          },
        ],
      },
    ],
  },
}
```

Sau khi dán, chạy lại Claude Code (hoặc `/hooks` để xác nhận đã nạp).

## Tùy chỉnh

- **Chỉ muốn nhắc, không chặn:** bỏ phần `Stop`.
- **Stop hook quá chậm** (chạy full suite mỗi lượt): đổi lệnh sang chạy có giới hạn, ví dụ chỉ
  package hay đụng: sửa `run-tests-on-stop.mjs` dùng `pnpm --filter ...test` theo thay đổi gần nhất.
- **Gỡ bật:** xóa khối `hooks` khỏi `settings.json`.

## Tự kiểm thử nhanh

```bash
echo '{"tool_input":{"file_path":"apps/web/app/foo.tsx"}}' | node .claude/hooks/check-test-companion.mjs
# Chưa cài vitest/jest → không in gì (đúng, đang tự-phòng-vệ).
```
