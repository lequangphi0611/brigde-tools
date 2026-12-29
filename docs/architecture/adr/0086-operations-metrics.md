# ADR-0086: Số đo vận hành: đo gì, giữ bao lâu, ranh giới riêng tư

- Trạng thái: Accepted (2026-12-29, orchestrator đặt theo quyền uỷ của chiến dịch app-operations; phạm vi đo và thời gian giữ do user chốt ở epic mục 4)
- Ngày: 2026-12-29
- Story: 220 (`docs/features/220-usage-counts/spec.md`). 221 (lỗi) và 222 (tốc độ, máy) bổ sung vào ADR này.
- Liên quan: ADR-0008 (SQLite), ADR-0017 (`createApiRouter`), ADR-0028 (context nền tảng), ADR-0037 (tín hiệu đẩy), ADR-0059 mục 10 (không lưu "ai xem lúc nào")

## Bối cảnh
Admin cần biết ai dùng tool nào, app có bao nhiêu người dùng cùng lúc, lỗi gì xảy ra, để quyết định tối ưu gì và có mời thêm người được không. Hiện app chỉ có lần đăng nhập cuối (phiên sống 30 ngày nên không nói lên việc có dùng hay không) và số request trong 60 giây gần nhất, giữ trong RAM.

User chọn **mức B**: số đếm theo người, tool, ngày; chi tiết từng lần chỉ ghi cho lỗi. Không chọn mức C (nhật ký từng thao tác).

## Quyết định
1. **Context nền tảng mới `contexts/monitoring`** (tên trong docs: Số đo vận hành). Không dùng lại `Operations`: tên đó là phần kiểm môi trường của translator. Context không import tool, `server/` hay context khác; id tool và id người dùng là dữ liệu mờ truyền vào.
2. **Lượt dùng** gồm hai số đếm riêng: **lượt mở** (web báo khi mở màn hình lúc tab đang hiện) và **lượt thao tác** (server tự đếm route ghi trả 2xx). Web không báo thao tác, nên không có cách nào đếm hai lần, và không phải gắn mã đo vào từng nút.
3. **Request nền không tính.** `GET` không bao giờ tính. Route ghi mà web tự gọi, không do người dùng bấm, khai cờ `notUserAction` ngay chỗ đăng ký route. Route `POST` chỉ kiểm tra để hiện hộp thoại và route cấu hình của admin (mang id tool nhưng nằm ở khu Quản trị) cũng khai cờ này.
4. **Chỉ lưu ngày, không lưu giờ, theo người.** Một hàng mỗi (ngày VN, người, tool). Không màn hình nào, không issue nào, không địa chỉ.
5. **Số người dùng cùng lúc** là số người khác nhau có lượt dùng trong 5 phút gần nhất, tính trong RAM. DB chỉ giữ số cao nhất mỗi ngày và giờ đạt số đó, không kèm tên.
6. **Giữ 365 ngày**, tự xoá ở lượt dùng đầu tiên của mỗi ngày. Không cần tiến trình nền: app không có ai dùng thì cũng không có gì mới để dọn.
7. **Số đo không được làm hỏng việc chính.** Ghi hỏng thì bỏ lượt đó, in một dòng log, response giữ nguyên. Ghi thẳng vào DB trong một transaction riêng, sau khi route đã ghi xong phần của nó. Cách này chỉ dành cho lượt dùng, vì lượt dùng do người bấm nên thưa.
8. **Không phát tín hiệu đẩy** cho lượt dùng: tín hiệu sẽ cho tab admin biết ai vừa làm gì, và làm mọi tab tải lại vô ích.

## Ràng buộc cho 221 và 222
- Không dùng móc sau route ghi của 220: móc đó không thấy `GET`, response lỗi, request bị chặn ở cổng hay handler ném. Cần móc bao quanh handler.
- 222 phải gộp trong RAM theo giờ rồi mới ghi: `GET` hỏi lại định kỳ nhiều hơn lượt dùng rất nhiều. Tách riêng các route chờ GitHub hay AI, nếu không ngưỡng "chậm hơn 2 giây" luôn vượt.
- `POST /api/usage` đứng ngoài thống kê lỗi và tốc độ.
- 221 không suy lỗi chỉ từ mã HTTP: log cả lô lên Jira trả 200 dù từng dòng hỏng, và job dịch hỏng không có request nào.

## Phương án đã loại
- **Đếm số kết nối đẩy (SSE) làm "cùng lúc":** tab để quên cả ngày vẫn có kết nối, trái luật "tab để quên không tính".
- **Đếm mọi request:** phần lớn request là hỏi lại định kỳ, không nói lên việc có người dùng.
- **Gộp trong RAM rồi ghi mỗi phút:** ít lần ghi hơn, nhưng cần thêm tiến trình, mất số khi app tắt đột ngột, và trang admin phải đợi. Với 50 người thì mỗi giây chỉ vài lượt.
- **Web gửi cả thao tác:** phải sửa mọi màn, dễ quên khi thêm nút mới.
- **Bảng "lần dùng cuối" giữ mãi:** giữ quá 12 tháng, trái mốc user đã chốt.

## Hệ quả
- Người mở một màn hình rồi chỉ đọc lâu được tính một lượt, và sau 5 phút không còn tính là "đang dùng". Số cùng lúc vì vậy hơi thấp hơn thực tế, nhưng so được giữa các ngày.
- Người dùng lần cuối cách đây hơn 365 ngày thì không còn hàng nào. Trang Mức sử dụng (224) phải phân biệt với "chưa bắt đầu" bằng ngày được cấp quyền.
- App chạy lại thì danh sách "đang dùng" bắt đầu từ 0; số cao nhất đã ghi của ngày vẫn giữ.
- Tiến trình khác giữ khoá ghi DB (vd lệnh `service user`) thì một lượt dùng có thể chặn cả app tới 5 giây (`busy_timeout`) rồi mới bỏ, như mọi route ghi khác. Khác trước ở chỗ mở màn hình nay cũng ghi. Hiếm, chấp nhận.
- Thêm route ghi mà web tự gọi thì phải khai `notUserAction`; quên thì số thao tác cao hơn thật, không test nào bắt được.
- Ngay sau 0 giờ, số cùng lúc của ngày mới vẫn tính người dùng lúc 23:57, nên có thể lớn hơn số người có hàng trong ngày đó.
- Lượt thao tác không so được giữa các tool; so bằng số người và số ngày có dùng.
- Số đo nằm trong bản sao lưu DB như mọi bảng khác (ADR-0062).

## Khi nào phải đổi
- Dùng thật thấy mức B không đủ để tìm nguyên nhân: hỏi user trước khi sang mức C.
- Ghi số đo chiếm phần đáng kể thời gian xử lý (222 đo được): chuyển sang gộp trong RAM.
- App chạy nhiều process: danh sách "đang dùng" trong RAM không còn đúng.
