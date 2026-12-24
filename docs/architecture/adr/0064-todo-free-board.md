# ADR-0064: Bảng tự do của Todo: toạ độ px lưu ở server, kiểu bảng lưu riêng

- Trạng thái: Accepted (2026-12-24, user chốt hướng sau khi dùng bản kéo thử)
- Ngày: 2026-12-24
- Liên quan: story 159 (`docs/features/159-todo-free-board/spec.md`), 160 (dây nối); ADR-0063 (cây việc); ADR-0008 (migration); `docs/domain/bounded-contexts/task-board.md`

## Bối cảnh
User muốn đặt sticky ở chỗ bất kỳ và tải lại vẫn ở đó. Hiện bảng là lưới CSS, thứ tự theo `position`. Sticky cao theo nội dung (có trần), và server không biết chiều cao. E2e đã khoá đòi bảng chưa kéo vẫn là lưới với nút đổi thứ tự.

## Các lựa chọn

**A. Chỗ giữ toạ độ**
1. **Cột `x`, `y` (px, số nguyên) trên `todo_sticky`.** Theo người dùng ở mọi máy, đi cùng sticky khi ẩn, xoá mềm và hoàn tác.
2. `localStorage`: không migration, mỗi máy một cách xếp hợp với màn của nó. Mất khi xoá dữ liệu trình duyệt hay đổi máy, và không có trong bản sao lưu.
3. Theo ô lưới (cột, hàng) hoặc phần trăm bề rộng: hợp nhiều cỡ màn hơn. Theo ô thì không phải "vị trí bất kỳ". Theo phần trăm thì sticky rộng cố định sẽ đè nhau khi cửa sổ hẹp lại.

**B. Biết bảng đang là lưới hay tự do**
1. **Lưu riêng, bảng `todo_board (user_id, layout)`.** Xếp gọn chỉ đổi một giá trị, nên quay lại được kể cả sau khi tải lại.
2. Suy từ "có sticky nào có toạ độ": không cần bảng mới, nhưng xếp gọn phải xoá toạ độ. Muốn hoàn tác thì web phải nhớ cách xếp cũ và thêm một loại mục vào khay, mất khi tải lại.

**C. Từ lưới sang tự do**
1. **Web đo chỗ mọi sticky đang hiện, gửi trong một lệnh; server chỉ nhận khi bảng đang là lưới.** Không sticky nào nhảy, tab cũ không ghi đè cách xếp của tab khác.
2. Chỉ sticky được kéo có toạ độ, còn lại vẫn trong lưới: các sticky khác dồn chỗ sau mỗi lần kéo.
3. Server tự tính chỗ: không biết chiều cao thẻ nên các sticky sẽ nhảy.

**D. Bề rộng sticky**
1. **Cố định 280px từ 900px trở lên, bằng nhau ở lưới và tự do.** 280px là mức tối thiểu của lưới hiện nay nên số cột không đổi. Lưới dư chỗ bên phải.
2. Nhớ bề rộng cột lúc kéo lần đầu: lưới giữ nguyên, nhưng cỡ sticky tuỳ vào cửa sổ hôm đó, và thêm một giá trị phải lưu.
3. Tự do cố định, lưới co giãn: thẻ đổi bề rộng và chiều cao ngay lúc kéo lần đầu, có thể đè nhau.

**E. Thứ tự chồng**
1. **Suy ra: sticky vừa chạm ở trên cùng (chỉ trong tab đó, tới khi chạm sticky khác hoặc bấm chỗ trống), còn lại sticky có `y` lớn hơn nằm trên.** Sticky cao hơn luôn ló phần mép trên để bấm, trừ khi hai mép trên gần như trùng nhau; lệch đủ chiều cao dải tên thì thấy trọn dải. Không lưu gì.
2. Lưu thứ tự chồng, kéo sau nằm trên: đúng thói quen hơn, nhưng sticky lớn thả lên sticky nhỏ thì che mất hẳn, và thêm một cột phải giữ khớp.

**F. Cách kéo**
1. **Tự viết bằng Pointer Events.** Một thẻ, không đích thả, không đổi thứ tự.
2. Thư viện kéo thả: dependency mới, phải hỏi user. Phần mạnh của nó (đích thả, danh sách) không dùng tới.

**G. Bàn phím**
1. **Bốn nút dời trong ⋯, mỗi lần bấm là một lần lưu.** Cùng kiểu với các nút sắp xếp có sẵn, chạy được với trình đọc màn hình và người chỉ bấm được chuột.
2. Chế độ dời bằng phím mũi tên: nhanh hơn, nhưng phải học, cần lối vào và lối ra, và trình đọc màn hình thường giữ phím mũi tên.

**H. Sticky dài ra**
1. **Được đè lên sticky dưới, không đẩy.** Mỗi sticky có trần chiều cao nên phần đè có giới hạn.
2. Cột tự xếp: sticky nằm trong cột, cái dài ra đẩy cái dưới xuống. Không bao giờ che nhau, màn nào cũng vừa. Loại vì không phải "chỗ bất kỳ" (không để trống, không lệch cột được), và ghi việc ở một sticky làm các sticky khác rời chỗ người dùng đã nhớ.

**I. Gửi lệnh dời**
1. **Hàng lệnh theo từng sticky, giữ toạ độ cuối**, như hàng tick có sẵn. Kéo nhanh hay giữ phím không mất lần nào.
2. Dùng chung lệnh đặt chỗ (`place`): nó bỏ lệnh mới khi đang có lệnh gửi, nên lần thả thứ hai bị mất.

**J. Chỗ của sticky mới và sticky con**
1. **Cạnh sticky chứa việc gốc (sticky mới: gần góc trên trái phần đang thấy), được đè nhưng chừa dải tên.** Luôn gần chỗ đang làm; người dùng tự kéo ra nếu che.
2. Chỗ trống gần nhất: không che gì, nhưng ở bản kéo thử lệch tới 736px ngang, 522px dọc so với việc gốc, và phải thêm hàm tìm chỗ dựa vào chiều cao mọi thẻ.

## Quyết định
Chọn phương án 1 ở cả mười mục.

1. **Toạ độ** tính từ góc trên trái của bảng, số nguyên từ 0 tới 20000. Trong code là `spot { x, y }`, không dùng "vị trí" (`position`).
2. **Hai cách xếp độc lập:** kéo không đổi `position`, đổi thứ tự không đổi toạ độ. Lưới và màn hẹp theo `position`, bảng tự do theo toạ độ.
3. **Invariant:** bảng tự do thì mọi hàng `todo_sticky` còn trên bảng có toạ độ. Một hàm idempotent cuối transaction cấp chỗ cho sticky còn thiếu, chỉ dựa vào toạ độ các sticky khác. Luật này không áp cho thứ không có hàng `todo_sticky` (sticky issue của 148); web vẽ được sticky không có toạ độ.
4. **Một công thức chọn chỗ** cho web và server (spec 159, mục "Chọn chỗ"), viết hai nơi và khoá bằng một test so hai bản (`scripts/todo/spot-rules.test.ts`: bảng ca mẫu, hằng số chung, ca đúng biên và ca ngẫu nhiên có seed). Web tính bằng chiều cao dải tên đo được rồi gửi kèm; server dùng hằng số khi lệnh không kèm chỗ.
5. **Màn dưới 900px** luôn hiện lưới co giãn, không ghi toạ độ.
6. **Hai tab:** mỗi lần dời chỉ ghi một sticky, lần lưu sau thắng. Lệnh không hợp với kiểu bảng hiện tại bị từ chối (`layout_changed`).
7. **Lệnh xếp cả bảng** nhận cả sticky đã xoá của chính người gọi, để tab chưa kịp cập nhật vẫn chuyển được bảng.
8. **Thứ tự trong DOM** (và Tab) luôn theo `position`.

## Khi nào đổi ý
- User than sticky che nhau hoặc phải xếp lại hoài vì sticky dài ra: xét lại cột tự xếp (H2). Toạ độ đã lưu đủ để suy ra cột và thứ tự ban đầu.
- User dùng hai màn khác cỡ và phải cuộn ngang thường xuyên: xét cách xếp theo từng máy (A2).

## Đã kiểm
- Trên trang thử (Chromium): lưới cột cố định chuyển sang toạ độ đo được thì mọi thẻ khớp; focus kéo vùng cuộn ngang tới nơi mà trang không cuộn ngang; kéo có `setPointerCapture` và chặn mặc định của `mousedown` thì không mất focus, không bôi đen chữ, lăn chuột vẫn cuộn.
- Trên bản sao của repo: lưới cột 280px từ 900px và thêm một nút ở thanh trên, 290/290 e2e Todo đã khoá xanh.
- **Chưa kiểm:** cảm ứng và touchpad trên máy thật, trình đọc màn hình.

## Hệ quả
- (+) Xếp gọn không mất gì. Kéo từ lưới thay cách xếp cũ; web lấy lại được bằng hai lệnh có sẵn, tới khi tải lại trang.
- (+) 160 có đủ toạ độ để vẽ dây.
- (−) Một cách xếp cho mọi máy: màn nhỏ hơn lúc xếp thì phải cuộn ngang.
- (−) Hai thứ tự cùng tồn tại; code phải phân biệt rõ đang dùng cái nào.
- (−) Lưới từ 900px hẹp lại với mọi người: ở cửa sổ 1440 từ 363px còn 280px, ở 1536 chỉ 12px.
- (−) Focus có thể nhảy xa khi đi bằng Tab trên bảng đã xếp lại.
- (−) Sticky vừa thả lên sticky khác có thể xuống dưới khi người dùng chạm chỗ khác.
- (−) Công thức chọn chỗ viết hai nơi, phải sửa cùng lúc.
- (−) Sticky mới mở thường đè lên sticky bên cạnh.
- (−) Tab chưa nhận cập nhật (còn là lưới trong khi bảng đã tự do ở nơi khác) mà kéo để xếp thì đè cách xếp cũ, không có lối lấy lại vì tab đó không giữ chỗ cũ. Chấp nhận.
- (−) Sticky issue (148) không có hàng `todo_sticky`, nên phải quyết chỗ lưu toạ độ của nó khi làm.
