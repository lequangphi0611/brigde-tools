# Bounded Context: Task Board (145)

Vị trí: `tools/todo/contexts/task-board` dưới `apps/app/src` (tạo ở 145). Tool: `todo`. Spec: `docs/features/145-todo-sticky-board/spec.md`, `docs/features/146-todo-edit-arrange/spec.md`, `docs/features/147-todo-today-strip/spec.md`, `docs/features/157-todo-child-sticky/spec.md`. Vision và lộ trình: `docs/product/tools/todo/vision.md`, `docs/product/tools/todo/roadmap.md`.

Mục đích: giữ bảng việc riêng của từng người, gồm sticky (chủ đề) và việc gõ tay, ghi nhanh gần bằng sổ giấy.

## Model
- `Sticky { id, name, color, createdAt, position, deletedAt }`: chủ đề. `color` là số 1–6, nghĩa hiển thị do token quyết.
- `TodoTask { id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt }`: việc, thuộc đúng một sticky.

## Invariant
- Mọi sticky và việc thuộc đúng một người (`userId` lấy từ phiên). Đọc hoặc ghi thứ của người khác trả như "không tồn tại"; admin cũng không có ngoại lệ.
- Tên được chuẩn hoá NFC, bỏ khoảng trắng hai đầu, một dòng, không ký tự điều khiển, đếm theo ký tự Unicode: sticky 1–40, việc 1–200.
- Tên sticky không trùng trong bảng của một người, không phân biệt hoa thường; sửa sticky không tính trùng với chính nó. Tên việc được trùng.
- Tối đa 20 sticky mỗi người, 200 việc chưa xong mỗi sticky (việc đã xong không tính). Giới hạn 200 xét khi ghi mới, không xét khi bỏ tick hay khôi phục việc; khôi phục sticky vẫn xét trùng tên và giới hạn 20.
- `doneAt` là lần đầu báo xong; lặp lại không đổi; bỏ tick về `null`. `createdAt` không đổi. Thời gian ISO UTC từ `Clock`.
- `clientKey` (32 ký tự hex thường) duy nhất theo người: thêm lại cùng khoá trả về thứ đã tạo, xét trước luật trùng tên và giới hạn.
- `id` không bao giờ dùng lại (`AUTOINCREMENT`), vì nơi khác sẽ tham chiếu bằng id.
- Thứ tự: sticky và việc chưa xong theo `(position, id)`; việc đã xong đứng cuối, xong gần nhất trước. Thêm mới lấy `position` lớn nhất trong phạm vi (người với sticky, sticky với việc, tính cả đã xong và đã xoá) cộng 1, trong cùng transaction. Sửa, tick, bỏ tick, xoá và khôi phục không đổi `position`.
- Đặt chỗ: lệnh nói đích ("trước M" hoặc "cuối"), gửi lại cho cùng thứ tự; đặt trước chính nó bị từ chối. Việc mốc là việc bất kỳ còn trên bảng của sticky đích, kể cả đã xong; mốc không còn ở đó thì bị từ chối (`place_changed`). Chuyển sang sticky khác là đặt chỗ ở sticky đó. Dời vị trí chạm mọi hàng của phạm vi, kể cả đã xong và đã xoá, để bỏ tick và hoàn tác về đúng chỗ.
- Giới hạn 200 cũng xét khi chuyển một việc chưa xong sang sticky khác; đổi chỗ trong cùng sticky thì không.
- Xoá mềm: xoá chỉ đặt `deletedAt` (giữ mốc lần đầu), khôi phục về `null`; lặp lại là không làm gì. Xoá sticky không đánh dấu từng việc; việc còn trên bảng khi cả việc và sticky của nó chưa xoá. Thứ đã xoá trả như "không tồn tại" với mọi thao tác trừ khôi phục, và không tính vào trùng tên hay giới hạn.
- Khi sticky đã xoá: khôi phục việc trong đó bị từ chối (`sticky_deleted`); xoá một việc chưa xoá riêng trong đó trả như "không tồn tại".
- Gửi lại `clientKey` của thứ đã xoá bị từ chối (`task_deleted`, `sticky_deleted`): không tạo mới, không dựng lại. Với việc, xét theo sticky hiện tại của nó, không theo sticky lúc gửi.

### Hôm nay (147)
- `TodayItem { day, ref: { kind, id }, position, chosenAt, removedAt }`: một việc được chọn cho một ngày giờ VN. Chỉ là tham chiếu: tên và trạng thái xong đọc từ việc. `kind` là `task`; 149 thêm `issue` (id chuỗi).
- Mỗi người, mỗi ngày, mỗi tham chiếu có tối đa một mục; đưa vào lặp lại không đổi gì.
- "Hôm nay" là ngày VN theo `Clock` ở server. Lệnh mang ngày đang hiện; khác ngày của server thì bị từ chối (`day_changed`), không ghi vào ngày nào. Không có tác vụ dọn nửa đêm.
- Không xoá hàng nào: bỏ ra đặt `removedAt`; đưa lại thì về `null` và đứng cuối. Mục trỏ tới việc không còn trên bảng thì không hiện, việc trở lại thì hiện lại đúng chỗ.
- Thứ tự theo `position`; giao diện đưa việc đã xong xuống cuối. Đặt chỗ nói đích như việc và sticky, dời mọi hàng của ngày.
- Quá 3 việc chưa xong chỉ nhắc (ở giao diện). Tối đa 20 mục có việc còn trên bảng mỗi ngày, xét khi đưa vào mục chưa có trong ngày (kể cả mục đã bỏ ra trước đó), không xét khi hoàn tác.
- Chỉ "đưa vào" kiểm việc còn trên bảng; bỏ ra và đặt chỗ chỉ xét mục. Đưa vào việc đã xong thì chấp nhận.
- Việc hôm trước: lấy từ ngày gần nhất trước hôm nay có mục chưa bỏ ra. Server trả mọi mục chưa bỏ ra của ngày đó; giao diện bỏ việc đã xong và việc đã có trong Hôm nay. Ngày đó đã xong hết, hoặc mọi việc của nó đã bị xoá (`items` rỗng), thì không lùi tiếp.
- `GetBoard` trả Hôm nay dạng tham chiếu, không chép nội dung; việc đã xong đang ở Hôm nay luôn có trong bảng, kể cả ngoài 20 việc xong gần nhất.
- Bảng `todo_today_item` không khoá ngoại, `ref_id` là chuỗi (luôn `String(id)`).

### Sticky con (157, ADR-0063)
- Hai loại sticky: **chủ đề** (có tên, màu, không gốc) và **sticky con** (`parent: { kind: "task", id }`, mở từ một việc). Sticky con không lưu tên, màu: tên là tên việc gốc, màu là màu sticky chủ đề ở gốc cây. Không giới hạn số tầng.
- Mỗi việc có tối đa một sticky con chưa bị xoá. Lệnh mở không có khoá phía client: mở lần nữa trả sticky con đang có; việc đã xong thì không mở được (`task_done`).
- "Còn trên bảng" đi theo cây: sticky con còn khi chính nó chưa bị xoá và việc gốc còn trên bảng. Xoá chỉ đánh dấu thứ bị xoá, cả nhánh khỏi bảng theo và trở lại khi hoàn tác.
- Việc gốc đã xong thì sticky con còn trên bảng của nó không có việc chưa xong. Tick khi còn việc con bị từ chối (`subtasks_open`); việc chưa xong xuất hiện dưới việc gốc đã xong thì các việc gốc phía trên mở lại, trong cùng transaction, không xét giới hạn 200.
- Luật trên chỉ áp khi việc gốc là việc gõ tay; issue làm việc gốc thì quyết khi làm.
- Không có vòng: chuyển một việc vào sticky thuộc nhánh của chính nó bị từ chối (`own_branch`).
- Khôi phục sticky con bị từ chối khi việc gốc không còn trên bảng (`parent_deleted`) hoặc đang có sticky con khác (`child_sticky_exists`).
- Giới hạn 20 sticky và luật trùng tên chỉ xét sticky chủ đề. Đổi tên, màu sticky con bị từ chối (`not_topic`).
- `GetBoard` luôn trả việc gốc của mọi sticky con còn trên bảng, kể cả việc đã xong ngoài 20 việc gần nhất.
- Liên kết lưu ở cột `parent_task_id` của `todo_sticky` (migration 0046, không khoá ngoại). Phần "còn trên bảng" do một hàm thuần dựng cây tính, chung cho SQLite và bản trong bộ nhớ.

### Đóng sticky con (158)
- Sticky con **đã đóng** khi việc gốc đã xong và nó không còn việc chưa xong. Suy ra, không lưu; mở lại là bỏ tick việc gốc.
- Việc gốc chỉ xong được khi mọi việc con đã xong, nên dưới một sticky đã đóng thì mọi sticky con cũng đã đóng: mỗi lần đóng chỉ ẩn một tầng.
- Ẩn là chuyện của giao diện. `GetBoard` vẫn trả sticky đã đóng, vì nhãn ở Hôm nay và tiến độ của việc gốc lấy từ đó. Sticky con đang giữ chữ chưa lưu thì chưa ẩn, kéo theo mọi sticky phía trên nó.

### Bảng tự do (159, ADR-0064)
- Mỗi người có một kiểu bảng: `grid` (mặc định) hoặc `free`. Đổi kiểu không xoá toạ độ hay `position`.
- Toạ độ `spot { x, y }` là số nguyên từ 0 tới 20000. Bảng `free` thì mọi hàng `todo_sticky` còn trên bảng có toạ độ; sticky còn thiếu (mới tạo, vừa khôi phục, đang ẩn lúc chuyển kiểu) được cấp chỗ ở cuối transaction, sticky chứa việc gốc trước sticky con.
- Lệnh chuyển sang `free` nhận cả toạ độ của sticky đã xoá của chính người gọi; sticky không tồn tại hay của người khác thì cả lệnh bị từ chối.
- Dời sticky không đổi `position`; đặt chỗ (`PlaceSticky`) không đổi toạ độ. Ẩn, xoá và khôi phục giữ toạ độ.
- Lệnh không hợp với kiểu bảng hiện tại bị từ chối (`layout_changed`), nên tab cũ không ghi đè cách xếp mới.
- Sticky được đè nhau. Thứ tự chồng suy từ toạ độ ở giao diện, không lưu.
- Công thức chọn chỗ (`domain/spot.ts`) được web viết lại; `scripts/todo/spot-rules.test.ts` chạy bảng ca mẫu `domain/spot-cases.ts` và đầu vào ngẫu nhiên có seed qua cả hai bản.

### Cờ Quan trọng và hạn (150a)
- `PrioritySignal { ref: ItemRef, importantAt, due }`: tín hiệu ưu tiên người dùng tự đặt. Mỗi người, mỗi tham chiếu có tối đa một. Cả hai giá trị tuỳ chọn; việc mới không có tín hiệu nào. `kind` là `task`; 150b thêm `issue` (id chuỗi).
- `importantAt` là mốc đánh dấu (`null` = không quan trọng); đánh dấu lặp lại không đổi, bỏ rồi đánh dấu lại lấy mốc mới. `due` là ngày VN từ 2000-01-01 tới 2099-12-31, được phép đã qua.
- Hai giá trị đặt bằng hai lệnh riêng, không ghi đè nhau. Không đổi thứ tự việc.
- Việc đã xong thì từ chối đổi (`task_done`), nên số việc quan trọng đã xong của tuần cũ không đổi theo. Bỏ tick, mở lại lan lên, xoá, khôi phục, chuyển, đổi tên đều giữ nguyên tín hiệu.
- Việc gốc và việc con có tín hiệu riêng, không thừa kế.
- Quá hạn suy ra từ ngày của server, không lưu.
- Bảng `todo_signal` (migration 0051) không khoá ngoại, `ref_id` là chuỗi (luôn `String(id)`). `ItemRef { kind, id }` (`domain/item-ref.ts`) dùng chung với Hôm nay. Port `SignalRepository`; use case `SetImportant`, `SetDue`; `GetBoard` trả `signals` của các việc có trong câu trả lời.

### Đang làm (195)
- `PrioritySignal.doingAt`: mốc nhãn "Đang làm" người dùng tự đặt (`null` = không). Mỗi người, mỗi tham chiếu có tối đa một; không giới hạn số việc.
- Cùng luật mốc và luật việc đã xong với cờ Quan trọng (`application/set-mark.ts`): đánh dấu lặp lại giữ mốc, bỏ rồi đánh dấu lại lấy mốc mới, việc đã xong thì từ chối đổi (`task_done`).
- Độc lập với cờ, hạn và Hôm nay: không đổi thứ tự, không tự vào Hôm nay, việc gốc và việc con không thừa kế nhau.
- Tick, bỏ tick, mở lại lan lên, xoá, khôi phục, chuyển, đổi tên, sang ngày mới không ghi gì vào mốc.
- Cột `doing_at` của `todo_signal` (migration 0052); use case `SetDoing`.

### Số việc còn lại của Hôm nay (196)
- Số việc **chưa xong** đang hiện trong Hôm nay của ngày theo `Clock`, luôn bằng số việc chưa xong trong `today.items` của `GetBoard`. Việc hôm trước, kế hoạch ngày mai, việc đã xong, việc không còn trên bảng không tính; việc gốc và việc con cùng ở Hôm nay tính hai.
- Use case đọc `CountOpenToday` (không ghi, không event): chỉ đọc mục của ngày rồi từng việc bằng `findTask`, không đọc cả bảng. Route `GET /api/todo/today/open-count` trả `{ openCount }`.

### Gợi ý cho hôm nay (151a)
- Suy ra ở giao diện từ `GetBoard`, không lưu, không event. Chọn một gợi ý là lệnh `ChooseForToday`. `signals` trong GET trả thêm `importantAt`.
- Hai nhóm tách riêng: "Sắp tới hạn" (`due` không muộn hơn hôm nay cộng 3 ngày, hạn sớm trước) và "Quan trọng, chưa có hạn" (mốc `importantAt` cũ trước). Việc Quan trọng có hạn xa hơn thì chưa gợi ý.
- Không gợi ý việc đã xong, đã ở Hôm nay, hoặc đang là việc hôm trước.
- Không gợi ý cả việc gốc lẫn việc con: việc gốc nhường khi trong nhánh còn việc chưa xong đủ điều kiện, đang ở Hôm nay hoặc là việc hôm trước.
- Quy tắc nhận ứng viên theo tham chiếu `{ kind, id }`, không biết loại việc.

### Kế hoạch ngày mai (194)
- Kế hoạch là các `TodayItem` có `day` là **ngày kế hoạch**: ngày làm việc kế tiếp sau hôm nay (`nextWorkingDay`, bỏ thứ Bảy, Chủ nhật). Không bảng, không cột mới; tới ngày thì mục tự ở trong Hôm nay.
- Từ lúc chọn tới hết ngày trước ngày kế hoạch, ngày kế hoạch không đổi, nên không mục nào bị bỏ rơi và làm việc cuối tuần không đụng tới kế hoạch thứ Hai.
- Đưa vào, bỏ ra, đặt chỗ nhận `day` là hôm nay hoặc ngày kế hoạch; ngày khác bị từ chối (`day_changed`). Thay luật "chỉ hôm nay" của 147.
- Mục chỉ hiện ở ngày D khi việc chưa xong, hoặc xong từ 00:00 ngày D. Việc xong trước ngày thì mục ẩn (không xoá hàng), không tính vào trần; bỏ tick thì hiện lại đúng chỗ.
- Trần 20 mục tính riêng từng ngày. Một việc được ở cả Hôm nay lẫn kế hoạch; thứ tự hai ngày độc lập.
- Việc đang có trong kế hoạch thì giao diện không gợi ý (151a) và không nhắc ở việc hôm trước.
- `GetBoard` trả `plan { day, items }` dạng tham chiếu.

## Use case
`GetBoard`, `AddSticky`, `AddTask`, `SetTaskDone`, `RenameTask`, `EditSticky`, `SetTaskDeleted`, `SetStickyDeleted`, `PlaceTask`, `PlaceSticky`, `ChooseForToday`, `PlaceTodayItem`, `OpenChildSticky`, `MoveSticky`, `SetBoardLayout`, `SetImportant`, `SetDue`, `SetDoing`.

`GetBoard` trả mỗi sticky đủ việc chưa xong, tối đa 20 việc xong gần nhất cộng việc đã xong đang ở Hôm nay, và `doneCount` là tổng việc xong còn trên bảng.

## Port
- `TaskBoardRepository` (đồng bộ, SQLite: bảng `todo_sticky`, `todo_task`, migration 0043; cột `position`, `deleted_at` ở migration 0044). Kiểu bảng ở bảng `todo_board`, toạ độ ở cột `x`, `y` của `todo_sticky` (migration 0047). Không khoá ngoại sang bảng tài khoản. Phương thức đọc và ghi mặc định bỏ qua thứ đã xoá, kể cả việc trong sticky đã xoá; chỉ khôi phục, tìm `clientKey` và đặt chỗ (`placeTask`, `placeSticky`, dời cả hàng đã xong và đã xoá) có phương thức thấy chúng.

- `SignalRepository` (đồng bộ, SQLite: bảng `todo_signal`): tìm, liệt kê theo người, ghi mốc Quan trọng, ghi hạn, ghi mốc Đang làm; mỗi phương thức ghi chỉ đổi một cột.
- `TodayRepository` (đồng bộ, SQLite: bảng `todo_today_item`, migration 0045): mục chưa bỏ ra của một ngày, ngày gần nhất trước đó, đưa vào, bỏ ra, đặt chỗ. Không bản trong bộ nhớ.

## Event và quan hệ
Không phát, không nghe domain event. Không gọi hệ ngoài. Route ghi mức `self` phát chủ đề đẩy `todo.board` tới các tab của chính người đó.

## Dữ liệu nhạy cảm
Tên sticky và tên việc có thể chứa thông tin công ty: nằm dạng rõ trong `app.db` và bản sao lưu, không bao giờ vào log.

