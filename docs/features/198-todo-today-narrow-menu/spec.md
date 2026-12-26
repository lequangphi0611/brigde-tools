# 198 — Dưới 900px, nút ⋯ của dải Hôm nay không sát mép phải (bugfix)

- Trạng thái: done
- Tool: todo
- Context: task-board (chỉ web)
- Cần UI: không
- Loại: bugfix

## Lỗi
Trên điện thoại hoặc cửa sổ hẹp hơn 900px, nút ⋯ của mỗi việc ở dải Hôm nay nằm giữa màn, ngay sau tên việc dài nhất, thay vì ở mép phải. Tên các việc ngắn thì ⋯ lùi sát vào chữ; thêm một việc tên dài thì ⋯ của mọi việc nhảy sang phải. Có từ story 192.

## Nguyên nhân
`.today` trong `apps/app/web/src/tools/todo/features/board/TodayStrip.module.css` là lưới với `align-items: start` (giữ các ô sát đỉnh). Dưới 900px nó đổi sang `display: flex; flex-direction: column` nhưng vẫn giữ `align-items: start`, mà ở cột flex giá trị này là trục ngang: khối danh sách co theo chữ. `.zone` bọc ngoài đã đặt lại `stretch`, `.today` thì sót.

## Cách sửa
Thêm `align-items: stretch` cho `.today` trong đúng khối `@media (max-width: 899px)`. Từ 900px không đổi gì.

## Acceptance criteria

```gherkin
Scenario: AC-1 Nút ⋯ ở mép phải trên màn hẹp
  Given Hôm nay có việc tên ngắn, có và không có việc hôm trước
  When mở "/todo" ở khung rộng 320, 375, 720 và 899px
  Then nút ⋯ của mọi việc sát mép phải phần nội dung của dải
  And thêm một việc tên dài thì nút ⋯ của việc cũ không đổi vị trí ngang
  And trang không cuộn ngang

Scenario: AC-2 Màn rộng giữ nguyên hai cột
  When mở "/todo" ở khung rộng 900 và 1280px
  Then danh sách việc của Hôm nay vẫn chỉ ở nửa trái của dải
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | e2e | `198-todo-today-narrow-menu.spec.ts` trong `e2e/specs/` |

## Tác động domain
Không. Không ADR.

## Ngoài phạm vi
- Cột tên hẹp của việc gốc đủ mọi dấu trong sticky (đã đề xuất thành story riêng).

## Kế hoạch implement
1. E2e đỏ ở AC-1, xanh sẵn ở AC-2 (chặn hồi quy).
2. Một dòng CSS.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-26 | Nguyên nhân ở trên; `solution-advisor`: không cần, một cách sửa rõ |
| GATE A | 2026-12-26 | Orchestrator duyệt theo quyền uỷ toàn bộ của user |
| 2 Test tái hiện, GATE B | 2026-12-26 | AC-1 đỏ 8/8 (⋯ cách mép phải 100–630px), AC-2 xanh sẵn (chặn hồi quy); orchestrator duyệt và khoá theo quyền uỷ của user |
| 3 Sửa | 2026-12-26 | Một dòng CSS; e2e 198 xanh 10/10; xem ảnh 375, 720, 900, 1280 sáng và tối: đúng |
| 4b Có gì mới | 2026-12-26 | Agent `whats-new-writer`: một note |
| 4 Verify + review | 2026-12-27 | Bỏ review: một dòng CSS trong một media query, có e2e hai phía và ảnh màn thật; e2e toàn bộ lượt cuối 1804/1805. Test đỏ (008 AC-27) do orchestrator mở app thứ hai, dựng lại `web/dist` giữa lượt chạy (đã tái hiện); chạy riêng xanh 40/40. Typecheck, 9422 unit, lock, migration, bundle xanh |
| 7 Đóng | 2026-12-27 | PR để user quyết khi kết thúc chiến dịch todo-plan |
