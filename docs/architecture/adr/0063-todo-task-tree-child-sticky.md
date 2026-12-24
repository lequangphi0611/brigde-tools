# ADR-0063: Cây việc của Todo: sticky con nối vào việc gốc, còn hay mất suy từ nhánh

- Trạng thái: Accepted (orchestrator, 2026-12-24)
- Ngày: 2026-12-24
- Liên quan: story 157 (`docs/features/157-todo-child-sticky/spec.md`), 158 (đóng sticky con); ADR-0008 (migration); `docs/domain/bounded-contexts/task-board.md`

## Bối cảnh
User muốn chia một việc thành nhiều tầng, không giới hạn: mở một việc thành sticky con, việc trong đó lại mở được tiếp. Việc còn việc con chưa xong thì chưa tick được. Bảng hiện chỉ có hai mức (sticky, việc), xoá mềm, và xoá sticky không đánh dấu từng việc của nó.

Story 157 ra trước 158, nên dữ liệu ghi trong thời gian đó phải đúng với luật của 158 ("sticky con đóng" suy từ "việc gốc đã xong").

## Các lựa chọn

**A. Chỗ giữ liên kết**
1. **Trên `todo_sticky`: `parent_task_id INTEGER`.** Dùng lại nguyên việc, ghi nhanh, dán, sắp xếp, Hôm nay.
2. Trên `todo_sticky`, dạng `{ kind, id }` chuỗi như `todo_today_item`: chừa chỗ cho issue, nhưng chưa biết issue làm việc gốc thì tick, mở lại và quyền xem chạy thế nào; trong lúc đó mọi phép nối phải đổi kiểu id.
3. Trên `todo_task`: `parent_task_id`, sticky con chỉ là cách vẽ. Bỏ được sticky con khỏi DB, nhưng việc con không còn thuộc một sticky, nên phải viết lại đặt chỗ, giới hạn 200 và mọi câu đọc.
4. Bảng cạnh riêng: thêm một chỗ phải giữ khớp, không được gì hơn 1.

**B. Tên và màu của sticky con**
1. **Không lưu: tên là tên việc gốc, màu là màu sticky chủ đề ở gốc cây.** Sửa một nơi, không lệch.
2. Chép lúc mở: tên việc dài tới 200 ký tự và được trùng, tên sticky tối đa 40 và không trùng, nên phải cắt hoặc hỏi lại; sửa tên việc xong thì hai nơi khác nhau.

**C. Xoá một nhánh**
1. **Chỉ đánh dấu thứ bị xoá; phần dưới nó khỏi bảng vì suy từ trên xuống.** Hoàn tác là bỏ đúng một dấu. Phải dựng cây khi đọc.
2. Đánh dấu cả nhánh: đọc đơn giản, nhưng hoàn tác phải biết hàng nào bị xoá cùng lần đó và hàng nào đã bị xoá riêng từ trước.

**D. Giữ luật "việc gốc xong thì không còn việc con mở" khi có việc mở xuất hiện dưới một việc gốc đã xong**
1. **Mở lại các việc gốc phía trên, trong cùng transaction.** Không thêm câu lỗi nào cho người dùng.
2. Từ chối thao tác, bắt bỏ tick việc gốc trước: cũng phải chặn ở từng ấy chỗ, thêm một loại lỗi cho mỗi chỗ, kể cả lúc hoàn tác.
3. Để lệch ở 157, sửa bằng migration ở 158: 157 nhỏ hơn, nhưng người dùng thấy việc đã xong mà ghi "2/5", và 158 phải sửa dữ liệu của họ.

**E. Chống vòng**
1. **Đi ngược từ sticky đích lên gốc mỗi lần chuyển.**
2. Lưu đường đi hoặc bảng tổ tiên: đọc nhanh hơn, nhưng mỗi lần chuyển phải sửa cả nhánh.

**F. Đọc cả bảng theo cây**
1. **Đọc phẳng hai bảng (chưa bị xoá), dựng cây bằng một hàm thuần TypeScript.** Bản SQLite và bản trong bộ nhớ dùng chung một luật.
2. Câu SQL đệ quy với `CROSS JOIN`: nhanh ngang, nhưng luật nằm hai nơi (SQL và bản trong bộ nhớ), và viết `JOIN` thường thì SQLite chọn thứ tự nối rất chậm mà kết quả vẫn đúng, nên khó phát hiện.

Số đo của `solution-advisor` (300 tầng, 6.000 việc, Linux): đọc phẳng 7,7 ms, đệ quy `CROSS JOIN` 6,2 ms, đệ quy `JOIN` thường 516 ms.

## Quyết định
Chọn phương án 1 ở cả sáu mục.

1. **Hai loại sticky.** Chủ đề: `parent_task_id` là `NULL`. Sticky con: `parent_task_id` là id việc gốc, không khoá ngoại. Domain và API vẫn dùng tham chiếu `{ kind: "task", id }` như Hôm nay. Cột `name`, `color` là `NOT NULL` từ trước, sticky con ghi `''` và `0`; adapter đổi thành kiểu riêng không có tên, màu, nên giá trị giữ chỗ không ra khỏi adapter.
2. **Mỗi việc tối đa một sticky con chưa bị xoá**, khoá bằng unique index một phần. Sticky con đã xoá không tính: mở lại ra sticky trống mới.
3. **Còn trên bảng:** sticky chủ đề khi nó chưa bị xoá; việc khi nó chưa bị xoá và sticky của nó còn trên bảng; sticky con khi nó chưa bị xoá và việc gốc còn trên bảng. Tìm một sticky hay một việc thì đi ngược theo khoá chính tới sticky chủ đề; chống vòng và mở lại lan lên dùng chung đường đi này.
4. **Invariant**, chỉ áp cho việc gốc là việc gõ tay: việc gốc đã xong thì sticky con còn trên bảng của nó không có việc chưa xong. Tick bị từ chối (`subtasks_open`) khi vi phạm. Ghi việc, bỏ tick, hoàn tác việc, chuyển việc và hoàn tác sticky con đều mở lại dần lên trên, dừng ở việc gốc đầu tiên đang chưa xong.
5. **Đóng (158) là "việc gốc đã xong"**, không thêm cột trạng thái.
6. **Chống vòng:** từ chối chuyển việc X sang sticky mà chuỗi việc gốc phía trên có X (`own_branch`). Kiểm và ghi trong cùng transaction.
7. Trần 20 sticky và luật trùng tên chỉ xét sticky chủ đề. Số sticky con và số tầng không có trần.
8. **Lệnh mở là idempotent theo việc gốc** nhờ quyết định 2, nên không cần khoá phía client; server tự sinh giá trị cho cột `client_key`.
9. **Issue làm việc gốc: quyết khi làm.** App không tick hay mở lại issue trên GitHub, nên invariant 4 không áp được nguyên như vậy, và khi đó có thể phải thêm cột.

## Về yêu cầu "chống vòng xét cả hàng đã xoá"
Với quyết định 3, yêu cầu này tự thoả. Chỉ chuyển được tới sticky còn trên bảng, mà sticky còn trên bảng thì mọi thứ phía trên nó đều chưa bị xoá. Hoàn tác chỉ bỏ dấu xoá, không đổi liên kết, nên không tạo vòng. Phép kiểm vẫn đi theo liên kết gốc mà không lọc hàng đã xoá: không tốn thêm và vẫn đúng nếu sau này đổi quyết định 3.

## Đã kiểm (script thử ngoài repo, SQLite trong bộ nhớ)
- Vài chục nghìn thao tác ngẫu nhiên (ghi, mở, tick, xoá, hoàn tác, chuyển): không vòng, không ca nào việc gốc xong mà còn việc con mở. Tập "còn trên bảng" tính từ gốc xuống khớp với đi ngược từng hàng. Bỏ quyết định 4 thì có vi phạm. Bỏ quyết định 6 thì script không dừng trong 50 giây (có phép kiểm thì xong trong vài giây), nhiều khả năng vì đã có vòng.

## Hệ quả
- (+) 158 không cần migration và không phải sửa dữ liệu.
- (+) Tham chiếu `{ kind, id }` của Hôm nay không đổi.
- (−) Phần "mở lại lan lên" và "chưa tick được" của 158 chuyển sang 157.
- (−) Mỗi lượt đọc bảng đọc cả việc nằm dưới thứ đã xoá rồi mới bỏ đi, nên chậm dần theo lượng đã xoá.
- (−) Lệnh mở tới trễ sau khi người dùng đã xoá sticky con sẽ tạo một sticky con trống. Chấp nhận: hiếm và xoá được.
- (−) Vòng đi ngược phải nhớ chỗ đã qua: nếu dữ liệu hỏng có vòng thì báo lỗi, không treo app.
- (−) Bỏ tick một việc con có thể đổi `done_at` của các việc phía trên. 152 khi đếm phải biết điều này.
- (−) Khi 158 phát hành, sticky con của các việc gốc đã xong từ 157 sẽ ẩn ngay lần mở đầu. 158 phải báo cho người dùng. *Ghi chú 158 (nháp):* báo bằng một câu ở "Có gì mới", không thông báo trong app, vì 157 và 158 dự kiến ra cùng PR.
- (−) Mở lại lan lên đi ngược cho từng tầng nên chi phí tăng theo bình phương số tầng (đo: 24 ms ở 50 tầng, 1,1 s ở 300, chỉ khi cả chuỗi đã xong). Tối ưu khi có người dùng trên 100 tầng.
