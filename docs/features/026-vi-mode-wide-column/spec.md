# 026 — Chế độ "Chỉ tiếng Việt": cột Việt rộng hơn (bugfix)

- Trạng thái: done
- Context: Tracking (UI trang issue `/issues/:id`)
- Cần UI: không (user chốt hướng ở chat 2026-12-03; chỉ đổi bề rộng, không đổi copy/testid)
- Loại: bugfix — luồng rút gọn

## Lỗi
Ở chế độ "Chỉ tiếng Việt", khối title/body/comment chưa mở bản gốc chỉ rộng tối đa `--measure` (72ch, khoảng 600px), nửa phải màn hình bỏ trống. User muốn nội dung chiếm gần hết bề rộng.

## Nguyên nhân
- `ContentBlock.module.css:15`: `[data-view-mode="vi"] .block:not([data-ja-open="true"])` đặt `grid-template-columns: minmax(0, var(--measure)) minmax(0, 1fr)`; cột thứ hai chừa chỗ cho cột Nhật (đã ẩn).
- `ContentBlock.module.css:5`: `.colVi { max-width: var(--measure) }` áp cho mọi chế độ.
- Token `--measure` (72ch) theo design system dành cho "cột văn bản khi chỉ đọc tiếng Việt" — chọn có chủ đích cho độ dài dòng dễ đọc, nhưng quá hẹp so với vùng nội dung (`--content-max` 1440px).

## Acceptance criteria

```gherkin
Scenario: AC-1 Khối chưa mở bản gốc dùng cột Việt rộng
  Given chế độ "Chỉ tiếng Việt", viewport 1600px
  When mở trang issue
  Then cột Việt của title/body/comment (khối chưa mở bản gốc) rộng hơn 72ch rõ rệt, tối đa `--measure-wide` (120ch)
  And cột Việt không vượt quá vùng nội dung của trang

Scenario: AC-2 Mở bản gốc thì quay về chia đôi (chặn hồi quy)
  Given chế độ "Chỉ tiếng Việt", một khối đã bấm "Xem bản gốc"
  Then cột Việt và cột Nhật của khối đó chia đôi hàng như chế độ Song song

Scenario: AC-3 Chế độ Song song không đổi (chặn hồi quy)
  Given chế độ "Song song"
  Then cột Việt và cột Nhật chia đôi hàng như trước

Scenario: AC-4 Nút "Xem bản gốc" vẫn ở mép phải hàng meta (chặn hồi quy)
  Given chế độ "Chỉ tiếng Việt"
  Then nút "Xem bản gốc" của khối đóng và khối mở cùng nằm sát mép phải vùng nội dung
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1..AC-4 | e2e | e2e/specs/026-vi-mode-wide-column.spec.ts |

## Tác động domain
- Không có thuật ngữ, aggregate, port mới.
- Design token mới `--measure-wide: 120ch` trong `tokens.json` (`pnpm tokens`). Bản sao token lệch Design System artifact → ghi chú trong `docs/architecture/design-tokens.md` để đồng bộ ngược.

## Ngoài phạm vi
- Căn giữa nội dung: trang (`PageLayout .page`) và đầu trang đều căn trái, căn giữa riêng cột Việt sẽ lệch với tiêu đề (đổi so với hướng B ban đầu, nêu ở GATE A).
- Mở issue dạng popup: story riêng 027.

## Kế hoạch implement
1. e2e 026 (AC-1 đỏ, AC-2..4 xanh) → lock.
2. Thêm token `measure-wide` → `pnpm tokens`.
3. CSS: vi + khối đóng → `grid-template-columns: minmax(0, var(--measure-wide)) minmax(0, 1fr)` và `.colVi` trong khối đó `max-width: var(--measure-wide)`.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-03 | Nguyên nhân: `--measure` 72ch ở `ContentBlock.module.css:5,15` |
| 1 Spec ngắn (GATE A) | 2026-12-03 | User duyệt hướng căn trái 120ch; gộp chung PR với 027 |
| 2 Test tái hiện (GATE B) | 2026-12-03 | AC-1 đỏ đúng lý do (cột Việt 681px = 72ch), AC-2..4 xanh; user duyệt, `pnpm e2e:lock` (từ đây user giao orchestrator tự duyệt gate + lock, chỉ báo kết quả) |
| 3 Sửa | 2026-12-03 | Token `--measure-wide` 120ch + 2 dòng CSS trong `ContentBlock.module.css`; ghi chú `design-tokens.md` |
| 4 Verify | 2026-12-03 | `pnpm verify` xanh (137 e2e, lock OK). Bỏ review: chỉ CSS + token, không đụng vùng bắt buộc review |
| 5 PR (GATE C) | 2026-12-03 | Gộp chung PR với 027 (user chốt); orchestrator duyệt theo quyền user giao |
