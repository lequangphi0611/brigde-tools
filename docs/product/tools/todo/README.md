# Hướng dẫn tool: todo (Todo)

Bảng việc riêng của từng người: sticky (một chủ đề có tên và màu) chứa việc gõ tay, ghi bằng gõ tên rồi Enter. Cấp cho member theo cả tool (`scope: "none"`), không theo project. Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Đọc gì

- Vision và lộ trình: `docs/product/tools/todo/vision.md`, `docs/product/tools/todo/roadmap.md`.
- Model và invariant: `docs/domain/bounded-contexts/task-board.md`. Tên trong code: `docs/domain/ubiquitous-language.md`.
- Shell, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`); cấu trúc theo tool: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).
- Màu sticky: `docs/architecture/design-tokens.md`.

## Màn hình

| URL | Mục sidebar | Việc làm được |
|---|---|---|
| `/todo` | Bảng việc | Tạo sticky, ghi nhanh, tick xong và bỏ tick; sửa tên việc (bấm chữ hoặc ⋯), đổi tên và màu sticky; xoá việc, xoá sticky và "Hoàn tác"; việc đã xong gập còn 3, xem được 20 gần nhất; đổi thứ tự việc ("Lên", "Xuống") và sticky ("Lên trước", "Xuống sau"), chuyển việc sang sticky khác; dán nhiều dòng thành nhiều việc, "Thử lại tất cả"; link `http(s)` trong tên việc; dải đáy "Đã xong (n)" và "Còn việc bên dưới" khi sticky tràn; "Mở sticky con" ở ⋯ của việc để chia việc thành nhiều tầng: "Từ: …" ở sticky con về việc gốc, tiến độ "2/5" ở việc gốc xuống sticky con, còn việc con chưa xong thì chưa tick được việc gốc; dải "Hôm nay" (dòng dưới) |
| `/todo`, dải "Hôm nay" trên lưới sticky (chỉ khi bảng có sticky) | — | "Đưa vào Hôm nay" / "Bỏ khỏi Hôm nay" ở hàng ⋯ của việc (kèm dấu số thứ tự trong sticky); trong dải: tick (cùng một trạng thái với sticky), "Lên", "Xuống", "Bỏ khỏi Hôm nay"; câu nhắc khi quá 3 việc chưa xong; việc chưa xong của ngày gần nhất có chọn kèm "Chọn lại" (ẩn khi dải đủ 3 mục) |

## Context và thư mục code

- Backend: `apps/app/src/tools/todo/contexts/task-board` (domain, application, infrastructure; bảng `todo_sticky`, `todo_task`, `todo_today_item`), route `/api/todo/*` ở `apps/app/src/tools/todo/http/todo-api.ts`. Không hệ ngoài, không event, không route `/__test__` riêng.
- Web: `apps/app/web/src/tools/todo` (feature `board`).
- Xoá là xoá mềm (`deleted_at`, migration 0044): giữ id và khoá phía client, nên hoàn tác trả đúng việc cũ và lần gửi lại trễ không dựng lại thứ đã xoá. Xoá sticky chỉ đánh dấu sticky, không đánh dấu từng việc.
- Thứ tự theo `(position, id)`; việc đã xong theo lúc xong. Bảng trả tối đa 20 việc đã xong mỗi sticky, cộng việc đã xong đang ở Hôm nay; tổng thật ở `doneCount`. Đổi chỗ là lệnh "đặt trước M hoặc cuối" (`PUT …/place`), mỗi lúc web chỉ gửi một lệnh.
- Link, dán nhiều dòng và dải đáy chỉ ở web: server nhận tên nguyên văn, mỗi dòng dán là một lần ghi việc thường.
- Cây việc (ADR-0063): sticky con nối vào việc gốc bằng `todo_sticky.parent_task_id` (migration 0046), không lưu tên và màu. "Còn trên bảng" suy từ gốc xuống: server ở `domain/tree.ts`, web ở `board-tree.ts`; câu đọc hay chỗ vẽ mới phải đi qua hai chỗ này. Việc chưa xong mới xuất hiện dưới việc gốc đã xong thì server mở lại các việc gốc phía trên, trong cùng transaction.
- Đẩy: chủ đề `todo.board`, chỉ tới chính người vừa ghi (ADR-0037).

## Lệnh

Không có lệnh riêng.

## E2e

`e2e/specs/145-todo-sticky-board.spec.ts` (tạo, ghi, tick), `e2e/specs/146a-todo-edit-delete.spec.ts` (sửa, xoá, hoàn tác, gập), `e2e/specs/146b-todo-arrange.spec.ts` (link, dải đáy, sắp xếp, chuyển, dán), `e2e/specs/147-todo-today-strip.spec.ts` (Hôm nay, sang ngày mới, riêng tư hai tài khoản), `e2e/specs/155-todo-paste-reveal.spec.ts` (dán xong thấy từ dòng đầu), `e2e/specs/157-todo-child-sticky.spec.ts` (sticky con: mở, tiến độ, khoá tick, xoá và chuyển cả nhánh).

## Bẫy đã biết

- App được mở qua http trong LAN: không dùng API chỉ có ở origin an toàn (`crypto.randomUUID`); khoá phía client sinh bằng `crypto.getRandomValues`.
- Hạn 15 giây của lần ghi dùng `setTimeout` + `AbortController`: đồng hồ giả của e2e không điều khiển `AbortSignal.timeout`.
- Hàng chờ ghi nhanh và tick giữ ở cấp module (`board-stores.ts`) để rời trang vẫn gửi tiếp; gắn theo username, bỏ khi đăng xuất (`apps/app/web/src/shared/api/session-signals.ts`), không lưu `localStorage`.
- Tên sticky và tên việc nằm dạng rõ trong `app.db` và bản sao lưu, không đưa vào log. Xoá trên màn **không** xoá chữ khỏi DB và chưa có việc dọn hàng đã xoá. Nói rõ hai điều này trước khi cấp tool cho member.
- Đường lấy lại việc đã xoá chỉ là thanh "Hoàn tác": đóng mục hoặc tải lại trang thì trên màn không còn cách nào.
- Sticky cắt phần tràn nên hàng nút ⋯ mở tại chỗ, không dùng menu nổi (`MenuButton`).
- Chromium mới cho `scrollIntoView` trả Promise: trong `useEffect` phải viết thân có ngoặc, nếu không React coi Promise là hàm dọn và trang sập.
- Ô sửa không xử lý Enter, Escape khi bộ gõ đang ghép chữ.
- Dải đáy (`bottom-strip.ts`, `use-sticky-scroll.ts`): xét tràn theo chỗ từ mép trên vùng cuộn tới mép dưới bên trong sticky, không theo chiều cao vùng cuộn (nó đổi theo chính dải và không co dưới đệm 8px của nó, dải bật tắt vô hạn làm sập trang); vùng cuộn phải là con trực tiếp của sticky, sau nó chỉ có dải; cuộn tới dòng cần thấy phải đợi dải hiện xong.
- Đổi thứ tự sticky làm React dời thẻ trong DOM, vùng cuộn của thẻ bị dời (có khi là thẻ bên cạnh) về 0: `use-sticky-scroll.ts` nhớ `scrollTop` và trả lại khi thứ tự đổi.
- Rollback qua một bản có migration mới khôi phục DB lúc deploy: sticky và việc ghi sau đó mất (`docs/operations/README.md`, mục Rollback và "Khôi phục từ bản sao"). App sao lưu `app.db` mỗi ngày khi đang chạy (156); bản sao đó không che ca rollback và nằm cùng ổ với DB.
- Enter lúc bộ gõ đang ghép chữ không được gửi; Unikey/EVKey thật chỉ kiểm được bằng tay trên Windows.

- "Hôm nay" là ngày VN theo `Clock` ở server; web không tính ngày từ đồng hồ trình duyệt và không hẹn giờ nửa đêm (lượt đọc lại sẵn có đủ). Lệnh mang `day` đang hiện: qua nửa đêm mà trang chưa đọc lại thì bị từ chối (`day_changed`), và lệnh của ngày cũ không được áp lên dải của ngày mới (`today-logic.ts`).
- `ref_id` của `todo_today_item` là `TEXT` (149 dùng id chuỗi của issue): luôn ghi và tìm bằng `String(id)`, đưa thẳng số JS vào thì `node:sqlite` lưu `'12.0'`.
- Trần 20 sticky và luật trùng tên chỉ xét sticky chủ đề; `name`, `color` của sticky con là `null` ở API, `''` và `0` trong DB.
- Phần tử trong dải dùng testid `todo-today-*` và nằm ngoài mọi `todo-sticky`; e2e của 145, 146 đếm `todo-task-*` trên cả trang. Dải trống cao hơn khoảng 250px thì các e2e đó có thể đỏ (dòng cần thấy rơi khỏi khung nhìn).

## Tìm spec của tool

`docs/features/NNN-slug/spec.md` có dòng `Tool: todo`.
