# Pump Radar — UI Theme (Dark-only, Bitget palette)

> Vai trò: Tech Lead / UI. Chốt bảng màu & token cho `apps/web` + `packages/ui`.
> Ràng buộc: **luôn dark mode**; màu chủ đạo theo **Bitget** (teal brand + xanh/đỏ trading).

## Nguồn màu

| Màu                                    | Hex       | Trạng thái                                           |
| -------------------------------------- | --------- | ---------------------------------------------------- |
| **Brand teal/cyan** (Bitget signature) | `#00F0FF` | ✅ Xác nhận từ brand guide                           |
| Xanh "lên/mua" (up/long)               | `#2EBD85` | ⚙️ Chuẩn trading khớp style Bitget — tinh chỉnh được |
| Đỏ "xuống/bán" (down/short)            | `#F6465D` | ⚙️ Chuẩn trading khớp style Bitget — tinh chỉnh được |

> Bitget cho phép user đổi màu nến nên không có hex up/down "chính thức". Nếu bạn muốn khớp tuyệt đối, gửi screenshot giao diện trading của họ, tôi sẽ lấy đúng mã.

---

## 1. Bảng token màu (dark-only)

### Thương hiệu & semantic

| Token                 | Hex       | Dùng cho                                         |
| --------------------- | --------- | ------------------------------------------------ |
| `--color-brand`       | `#00F0FF` | Accent chính, link, active, logo, viền highlight |
| `--color-brand-hover` | `#33F3FF` | Hover của brand                                  |
| `--color-brand-dim`   | `#0A6E75` | Nền nhạt của brand (badge, highlight mờ)         |
| `--color-up`          | `#2EBD85` | Giá tăng, mua/long, PumpScore cao, outcome hit   |
| `--color-up-dim`      | `#143D30` | Nền xanh mờ (ô bảng, badge)                      |
| `--color-down`        | `#F6465D` | Giá giảm, bán/short, risk, outcome miss          |
| `--color-down-dim`    | `#3D1620` | Nền đỏ mờ                                        |
| `--color-warning`     | `#F0B90B` | Cảnh báo, PumpScore trung bình, funding nóng     |
| `--color-info`        | `#00F0FF` | Thông tin (= brand)                              |

### Nền & chữ (near-black trading dark)

| Token           | Hex       | Dùng cho                   |
| --------------- | --------- | -------------------------- |
| `--bg-base`     | `#0B0E11` | Nền trang                  |
| `--bg-surface`  | `#161A1F` | Card, panel                |
| `--bg-elevated` | `#1E242C` | Dropdown, modal, hover row |
| `--border`      | `#2B313A` | Viền, divider              |
| `--text`        | `#EAECEF` | Chữ chính                  |
| `--text-muted`  | `#848E9C` | Chữ phụ, label             |
| `--text-faint`  | `#5E6673` | Placeholder, disabled      |

---

## 2. Cấu hình Tailwind v4 (CSS-first)

`apps/web/app/globals.css`:

```css
@import 'tailwindcss';

/* Luôn dark: khai báo palette làm mặc định, không dùng biến thể light */
@theme {
  --color-brand: #00f0ff;
  --color-brand-hover: #33f3ff;
  --color-brand-dim: #0a6e75;

  --color-up: #2ebd85;
  --color-up-dim: #143d30;
  --color-down: #f6465d;
  --color-down-dim: #3d1620;
  --color-warning: #f0b90b;

  --color-bg-base: #0b0e11;
  --color-bg-surface: #161a1f;
  --color-bg-elevated: #1e242c;
  --color-border: #2b313a;

  --color-text: #eaecef;
  --color-text-muted: #848e9c;
  --color-text-faint: #5e6673;
}

:root {
  color-scheme: dark;
} /* scrollbar, form control đen */

html,
body {
  background: var(--color-bg-base);
  color: var(--color-text);
}
```

→ sinh ra class Tailwind: `bg-bg-base`, `bg-bg-surface`, `text-brand`, `text-up`, `bg-down-dim`, `border-border`...

### Ép dark tuyệt đối (không có toggle)

`apps/web/app/layout.tsx`:

```tsx
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" style={{ colorScheme: 'dark' }}>
      <body className="bg-bg-base text-text antialiased">{children}</body>
    </html>
  );
}
```

Không render nút đổi theme; không đọc `prefers-color-scheme`. Luôn dark.

---

## 3. Áp dụng vào domain (quy ước dùng màu)

| Thành phần                           | Màu                                                         |
| ------------------------------------ | ----------------------------------------------------------- |
| **Giá tăng / % dương / mua**         | `text-up` (`#2EBD85`)                                       |
| **Giá giảm / % âm / bán**            | `text-down` (`#F6465D`)                                     |
| **PumpScore ≥ 75** (sắp pump)        | `text-up` + glow brand                                      |
| **PumpScore 50–74**                  | `text-warning`                                              |
| **PumpScore < 50**                   | `text-text-muted`                                           |
| **Signal severity: high**            | nền `bg-up-dim`, viền `border-up`                           |
| **Signal severity: medium**          | nền warning mờ                                              |
| **Accent / CTA / link / active tab** | `brand` (`#00F0FF`)                                         |
| **Heatmap sector rotation**          | gradient `down → warning → up` (đỏ→vàng→xanh)               |
| **Outcome: hit / miss**              | `up` / `down`                                               |
| **Chart nến (lightweight-charts)**   | up `#2EBD85`, down `#F6465D`, nền `#0B0E11`, grid `#2B313A` |

### Cấu hình nhanh lightweight-charts

```ts
createChart(el, {
  layout: { background: { color: '#0B0E11' }, textColor: '#EAECEF' },
  grid: { vertLines: { color: '#2B313A' }, horzLines: { color: '#2B313A' } },
});
candleSeries.applyOptions({
  upColor: '#2EBD85',
  downColor: '#F6465D',
  borderUpColor: '#2EBD85',
  borderDownColor: '#F6465D',
  wickUpColor: '#2EBD85',
  wickDownColor: '#F6465D',
});
```

---

## 4. Ghi chú & accessibility

- Brand teal `#00F0FF` **rất sáng** → dùng làm accent/viền/điểm nhấn, **không** dùng làm nền mảng lớn hay chữ body (chói trên nền đen). Chữ body dùng `--text`.
- Xanh `#2EBD85` / đỏ `#F6465D` đạt contrast tốt trên nền `#0B0E11`.
- Cân nhắc chế độ **colorblind** (deuteranopia): cho phép đổi cặp up/down sang xanh dương/cam sau — token hóa sẵn nên dễ.

---

### TL;DR

- **Màu chủ đạo:** brand `#00F0FF` (teal Bitget) + up `#2EBD85` + down `#F6465D`.
- **Dark-only:** khai palette trong `@theme`, `color-scheme: dark`, `<html class="dark">`, không toggle.
- Token hóa toàn bộ → đổi màu / thêm chế độ colorblind sau rất gọn.

**Sources:** [Bitget brand colors — BrandColorCode](https://www.brandcolorcode.com/bitget) · [Bitget brand assets — Brandfetch](https://brandfetch.com/bitget.site) · [Bitget: red & green on crypto charts](https://www.bitget.com/wiki/on-crypto-charts-what-is-red-and-what-is-green)
