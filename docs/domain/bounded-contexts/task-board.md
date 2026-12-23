# Bounded Context: Task Board (145)

Vị trí: `tools/todo/contexts/task-board` dưới `apps/app/src` (tạo ở 145). Tool: `todo`. Spec: `docs/features/145-todo-sticky-board/spec.md`. Vision và lộ trình: `docs/product/tools/todo/vision.md`, `docs/product/tools/todo/roadmap.md`.

Mục đích: giữ bảng việc riêng của từng người, gồm sticky (chủ đề) và việc gõ tay, ghi nhanh gần bằng sổ giấy.

## Model
- `Sticky { id, name, color, createdAt }`: chủ đề. `color` là số 1–6, nghĩa hiển thị do token quyết.
- `TodoTask { id, stickyId, title, clientKey, createdAt, doneAt }`: việc, thuộc đúng một sticky.

## Invariant
- Mọi sticky và việc thuộc đúng một người (`userId` lấy từ phiên). Đọc hoặc ghi thứ của người khác trả như "không tồn tại"; admin cũng không có ngoại lệ.
- Tên được chuẩn hoá NFC, bỏ khoảng trắng hai đầu, một dòng, không ký tự điều khiển, đếm theo ký tự Unicode: sticky 1–40, việc 1–200.
- Tên sticky không trùng trong bảng của một người, không phân biệt hoa thường. Tên việc được trùng.
- Tối đa 20 sticky mỗi người, 200 việc chưa xong mỗi sticky (việc đã xong không tính).
- `doneAt` là lần đầu báo xong; lặp lại không đổi; bỏ tick về `null`. `createdAt` không đổi. Thời gian ISO UTC từ `Clock`.
- `clientKey` (32 ký tự hex thường) duy nhất theo người: thêm lại cùng khoá trả về thứ đã tạo, xét trước luật trùng tên và giới hạn.
- `id` không bao giờ dùng lại (`AUTOINCREMENT`), vì nơi khác sẽ tham chiếu bằng id.
- Thứ tự: sticky và việc chưa xong theo thứ tự tạo; việc đã xong đứng cuối, xong gần nhất trước.

## Use case
`GetBoard`, `AddSticky`, `AddTask`, `SetTaskDone`.

## Port
- `TaskBoardRepository` (đồng bộ, SQLite: bảng `todo_sticky`, `todo_task`, migration 0043). Không khoá ngoại sang bảng tài khoản.

## Event và quan hệ
Không phát, không nghe domain event. Không gọi hệ ngoài. Route ghi mức `self` phát chủ đề đẩy `todo.board` tới các tab của chính người đó.

## Dữ liệu nhạy cảm
Tên sticky và tên việc có thể chứa thông tin công ty: nằm dạng rõ trong `app.db` và bản sao lưu, không bao giờ vào log.

## Nháp cho 146 (draft, chưa có trong code)
Spec: `docs/features/146-todo-edit-arrange/spec.md`. Khi story xong thì gộp vào các mục trên.

- **Model:** `Sticky` và `TodoTask` thêm `position`, `deletedAt`.
- **Thứ tự:** sticky và việc chưa xong theo `(position, id)`, thay cho thứ tự tạo; việc đã xong vẫn xong gần nhất trước. Tick và bỏ tick không đổi `position`.
- **Xoá mềm:** xoá chỉ đặt `deletedAt` (lần đầu), khôi phục về `null`. Xoá sticky không đánh dấu từng việc; việc còn trên bảng khi cả việc và sticky của nó chưa xoá. Thứ đã xoá trả như "không tồn tại" với mọi thao tác trừ khôi phục, và không tính vào trùng tên hay giới hạn.
- **Repository** mặc định bỏ qua thứ đã xoá, kể cả việc trong sticky đã xoá; chỉ khôi phục và tìm `clientKey` có phương thức riêng.
- **`clientKey` của thứ đã xoá:** gửi lại bị từ chối, không tạo mới, không dựng lại. Xét theo sticky hiện tại của việc, không theo sticky lúc gửi.
- **Đặt chỗ:** `position` mới = lớn nhất trong phạm vi (cả đã xong, đã xoá) cộng 1, trong cùng transaction; việc mốc được phép đã xong, không được phép đã xoá.
- **Giới hạn 200** xét khi ghi mới và chuyển tới; không xét khi bỏ tick hay khôi phục việc. Khôi phục sticky vẫn xét trùng tên và giới hạn 20.
- **Bảng trả về:** mỗi sticky đủ việc chưa xong, tối đa 20 việc xong gần nhất, `doneCount` là tổng việc xong còn trên bảng.
- **Xoá, khôi phục việc khi sticky đã xoá:** khôi phục bị từ chối (`sticky_deleted`); xoá một việc chưa xoá riêng trong đó trả như "không tồn tại"; xoá lại việc đã xoá vẫn là không làm gì.
- **Use case:** `RenameTask`, `EditSticky`, `SetTaskDeleted`, `SetStickyDeleted`, `PlaceTask`, `PlaceSticky`.
