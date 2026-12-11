# 084 — Khung thông báo của chuông bị sidebar cắt, trông như nằm sau nội dung trang (bugfix)

- Trạng thái: done
- Tool: platform (khung app, dùng chung)
- Context: khung app (shell: sidebar + chuông 006b)
- Cần UI: không
- Loại: bugfix

## Lỗi
User báo 2026-12-11: "Khi bấm vào chuông để xem thông báo thì thông báo bị nằm phía sau phần content của trang". Ở cửa sổ rộng (≥ 900px), phần khung thông báo nằm ngoài sidebar không thấy được, vùng nội dung trang hiện đè lên.

## Nguyên nhân
- `apps/app/web/src/app/shell/Sidebar.module.css` (media `min-width: 900px`, từ 049): `.sidebar { position: sticky; top: 0; height: 100vh; overflow-y: auto; }`. `overflow-y: auto` biến sidebar thành hộp cuộn, kéo theo `overflow-x` cũng thành `auto`, nên mọi con `position: absolute` bị cắt ở mép sidebar (240px).
- `apps/app/web/src/app/shell/Bell.module.css`: `.panel { position: absolute; left: 0; width: 360px; z-index: 10; }`, neo vào chuông ở mép phải sidebar (x ≈ 196px), nên khoảng 320px của khung nằm ngoài sidebar và bị cắt; sidebar còn sinh thanh cuộn ngang khi khung mở. `position: sticky` cũng tạo stacking context ở mức z-index auto, nên kể cả không bị cắt, nội dung định vị của trang (đứng sau trong DOM) vẫn có thể vẽ đè lên khung.
- E2E cũ (006b AC-A14) vẫn xanh vì Playwright tự cuộn ngang sidebar để bấm được mục, người dùng thì không.
- Chẩn đoán bằng đọc code; test tái hiện 084 xác nhận trên CI (phiên không có trình duyệt).

## Cách sửa
- Ở cửa sổ rộng (≥ 900px), khung thông báo dùng `position: fixed`, toạ độ lấy từ vị trí nút chuông (`getBoundingClientRect`) lúc mở, cập nhật khi đổi cỡ cửa sổ hoặc khi cuộn (kể cả cuộn trong sidebar). Phần tử fixed không bị hộp cuộn của sidebar cắt và không làm sidebar tràn ngang.
- Sidebar ở ≥ 900px thêm `z-index: 1` để stacking context của nó nằm trên nội dung định vị z-index auto của trang (sidebar và nội dung không chồng nhau nên chỉ khung thông báo bị ảnh hưởng; menu z 10, tooltip z 20, khung issue z 40 của trang vẫn như cũ).
- Cửa sổ hẹp (< 900px) giữ nguyên `position: absolute` neo phải như cũ (sidebar không cuộn ở đó).
- DOM, thứ tự focus, Escape và bấm ra ngoài để đóng giữ nguyên.

Phương án khác đã cân nhắc:
- Render khung qua portal vào `body`: đổi thứ tự Tab (khung không còn ngay sau nút chuông) và phải sửa kiểm tra "bấm ra ngoài".
- Chuyển `overflow-y: auto` từ `.sidebar` xuống hàng nav: đổi cấu trúc grid sidebar của 049, khung vẫn có thể bị nội dung định vị đè do stacking context sticky.
- Mở khung sang phải với z-index cao hơn: không giải quyết việc bị hộp cuộn cắt.

## Acceptance criteria
```gherkin
Scenario: AC-1 Cửa sổ rộng: khung nằm trên nội dung trang, không bị sidebar cắt
  Given có 2 issue chưa đọc, cửa sổ 1280×800 ở trang "/"
  When bấm chuông
  Then khung tràn sang vùng nội dung và các điểm trong khung (gồm phần ngoài sidebar) đều là khung ở trên cùng
  And sidebar không có thanh cuộn ngang

Scenario: AC-2 Cửa sổ rộng, trang đã cuộn: khung mở ngay dưới chuông, nằm trên cùng

Scenario: AC-3 Chặn hồi quy: cửa sổ hẹp 720px, khung dưới chuông, trong khung nhìn, trang không tràn ngang

Scenario: AC-4 Chặn hồi quy: Tab từ chuông vào nút "Đánh dấu tất cả đã đọc", Escape đóng và trả focus, bấm mục đi tới issue, bấm ra ngoài thì đóng
```

| AC | Loại | Test |
|---|---|---|
| AC-1 … AC-4 | e2e | `e2e/specs/084-bell-panel-clipped.spec.ts` |
| (đã khoá) | e2e | `006b-read-state` AC-A14, `049-sticky-shell-sidebar` AC-1/2 xanh, không sửa |

## Tác động domain
Không. Không ADR.

## Ngoài phạm vi
- Các popover khác đặt trong sidebar (nếu có) có thể bị cắt cùng cách; chưa thấy báo lỗi, không sửa trong bugfix này.

## Kế hoạch implement
1. `Bell.tsx`: khi mở, đo nút chuông, đặt biến CSS `--bell-panel-top`, `--bell-panel-left` trên khung; nghe `resize` và `scroll` (capture) khi mở.
2. `Bell.module.css`: ở `min-width: 900px`, `.panel { position: fixed; top: var(--bell-panel-top); left: var(--bell-panel-left); }`.
3. `Sidebar.module.css`: ở `min-width: 900px` thêm `z-index: 1` cho `.sidebar`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-11 | Đọc code: sidebar `overflow-y: auto` + sticky (049) cắt khung 360px của chuông |
| GATE A + B | 2026-12-11 | User: "Cứ fix lỗi đó cho tôi luôn" (gộp vào PR #36). Orchestrator viết spec và e2e 084 (4 test), khoá e2e mới (không re-lock spec cũ) |
| 2 Test tái hiện | 2026-12-11 | CI a118870: AC-1, AC-2 đỏ đúng lý do (khung x=199, sidebar phải 240; điểm giữa và phần ngoài sidebar trúng nội dung trang `form[open-issue-url]`, `content-vi`), AC-3, AC-4 xanh. Xác nhận chẩn đoán |
| 3 Sửa | 2026-12-11 | orchestrator: `Bell.tsx` (đo nút chuông khi mở, biến CSS, nghe resize/scroll), `Bell.module.css` (≥ 900px `position: fixed`), `Sidebar.module.css` (≥ 900px `z-index: 1`) |
| 4 Verify | 2026-12-11 | typecheck exit 0; unit 323 file / 3555 test xanh; build exit 0. Bỏ review: diff ~30 dòng CSS/JSX ở khung app, không đụng bảo mật, SQLite, hàng đợi, Claude CLI, toast. E2E chờ CI |
| 4 Verify (CI) | 2026-12-11 | CI 1081d99 xanh toàn bộ, gồm e2e 084 AC-1…AC-4, 006b AC-A14, 049 |
| 5 PR | 2026-12-11 | Gộp vào PR #36 theo lựa chọn của user ("Giữ 1 pr") |
