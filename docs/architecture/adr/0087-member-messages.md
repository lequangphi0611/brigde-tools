# ADR-0087: Tin nhắn cho member: ai nhận, thế nào là đã đọc, ranh giới riêng tư

- Trạng thái: Accepted (2026-12-30, orchestrator đặt theo quyền uỷ của chiến dịch app-operations; hai mức tin và "admin xem được ai đã đọc" do user chốt ở epic mục 4)
- Ngày: 2026-12-30
- Story: 223 (`docs/features/223-member-messages/spec.md`), 233 (`docs/features/233-recall-message/spec.md`, mục 8), 234 (`docs/features/234-told-already/spec.md`, mục 9). 232 (góp ý) sẽ bổ sung vào ADR này.
- Liên quan: ADR-0028 (context nền tảng), ADR-0031 (quyền theo tool), ADR-0037 (tín hiệu đẩy), ADR-0059 mục 10 và ADR-0086 mục 4 (không lưu giờ theo người)

## Bối cảnh
Admin cần báo sự cố và nhắc việc ngay trong app. Đường duy nhất tới người dùng hiện nay là chuông, nhưng chuông thuộc translator và nói về issue; member không có translator thì không thấy chuông.

## Quyết định
1. **Context nền tảng mới `contexts/messaging`** (tên trong docs: Tin nhắn và góp ý). Không import tool, `server/` hay context khác. Danh sách tài khoản và quyền lấy qua port `RecipientDirectory`, composition root cài bằng Identity & Access.
2. **Người nhận chốt lúc gửi,** mỗi người một hàng. Nhóm nhận (tool, tất cả) chỉ lưu để hiện lại, không tính lại.
3. **Người dùng một tool = người được cấp tool.** Không dựa vào lượt dùng của ADR-0086: người chưa dùng lần nào vẫn cần nhận tin.
4. **Đã đọc phụ thuộc mức tin, và server giữ luật này.** Hai route riêng: `seen` chỉ đánh dấu tin Thông tin, `ack` là nút "Đã hiểu". Web có gọi nhầm `seen` cho tin quan trọng thì thanh ngang vẫn còn.
5. **Lưu đã đọc hay chưa, không lưu đọc lúc nào.** Admin cần biết ai chưa đọc để tìm cách khác báo cho họ; giờ đọc không giúp thêm gì cho việc đó.
6. **Mục Tin nhắn thuộc nền tảng** (tool `app`), mọi tài khoản đều có. Chuông không đổi.
7. **Tín hiệu đẩy có đích:** chủ đề `app.messages` chỉ tới người nhận, và tới các tab của chính người vừa đọc. Không báo cho tab admin khi có người đọc. Ba route ghi nằm trong danh sách im lặng của `route-signals.ts` và use case tự phát sau transaction: ngoại lệ của luật "route ghi không tự phát", vì chỉ use case biết ai nhận tin và có tin nào vừa đổi. Đọc lại một tin đã đọc thì không phát, nếu không một trang đánh dấu sau mỗi lần tải lại sẽ tự làm mình tải lại mãi.

8. **Thu hồi (233): tin biến mất hẳn với mọi người nhận, admin vẫn xem lại được.** Admin nào cũng thu hồi được tin của nhau, vì tin sai phải gỡ được cả khi người gửi vắng mặt. Lưu ai thu hồi và lúc nào ngay trên hàng tin; hàng người nhận giữ nguyên, và từ lúc đó không ai chuyển sang đã đọc nữa, nên admin biết ai đã kịp đọc tin sai. Không hoàn tác. "Đã hiểu" đúng lúc tin vừa bị thu hồi vẫn trả thành công: trả 404 thì người bấm bị ghi một lỗi thao tác ở trang Lỗi (221) dù không làm sai gì. Route thu hồi cũng im lặng như ba route ghi ở mục 7; use case báo mọi người nhận.
9. **Tin mang theo việc nó nói tới (234).** Nơi soạn tin khai `about` lúc gửi: một hệ ngoài hỏng từ giờ nào tới giờ nào, hoặc một mã lỗi ở một tool. Lưu một cột JSON; context này chỉ giữ hộ và trả lại, không hiểu nghĩa và không kiểm có thật. Người nhận không thấy. Số đo vận hành đọc qua port của nó, composition root nối vào kho tin nhắn (ADR-0086, "Bổ sung 234").

## Phương án đã loại
- **Tính người nhận lúc đọc (theo quyền hiện tại):** không tốn hàng, nhưng "13 trong 16 đã đọc" đổi nghĩa mỗi lần sửa quyền, và người mới vào thấy lại tin sự cố cũ.
- **Dùng chung chuông của translator:** hai thứ khác nghĩa vào một số đếm, phải sửa bảng `toast` và mọi luật đọc theo người của 103, và người không có translator vẫn không thấy.
- **Một route đánh dấu đã đọc cho cả hai mức:** một lỗi nhỏ ở web là mất tin quan trọng mà không ai biết.
- **Thu hồi thì hiện dòng "tin đã thu hồi" cho người nhận:** với người chưa đọc thì đó là một thứ nữa phải để ý mà không giúp gì. Người đã đọc tin sai cần tin đính chính có nội dung, admin gửi được ngay. Hàng người nhận còn nguyên nên thêm sau không phải đổi dữ liệu.
- **Thu hồi thì xoá hẳn tin và người nhận:** không còn biết ai đã đọc tin sai để đính chính, và admin khác không biết chuyện gì đã xảy ra.
- **Đoán tin nói về việc gì từ nội dung hoặc giờ gửi (234):** tin nhắc log giờ gửi đúng lúc Jira hỏng sẽ bị coi là đã báo sự cố.
- **Mỗi trường của `about` một cột, hoặc bảng riêng (234):** không câu truy vấn nào lọc theo trường bên trong, và hai loại việc không chung trường nào.
- **Dùng "Có gì mới" (ADR-0059):** nội dung đó đi theo bản phát hành, không gửi được lúc đang chạy.

## Hệ quả
- Mỗi tin gửi cho mọi người tốn một hàng mỗi người. Với 50 người thì không đáng kể.
- Không sửa được tin đã gửi: thu hồi rồi gửi tin mới. Thu hồi không báo cho người đã đọc, và không xoá nội dung khỏi `app.db`.
- Tool mới cấp được cho member tự có trong danh sách nhóm nhận.
- Số đo tốc độ (222) vẫn đếm hai route `seen` và `ack` theo giờ, không kèm tên. Tin chỉ gửi cho một người thì từ số đó suy ra được giờ đọc, nên trang Tốc độ (226) không hiện hai route này theo giờ. Không bỏ hẳn khỏi số đo, vì như vậy cũng mất luôn lỗi của chúng.
- Tin admin gõ tay ở trang Nhắn tin không có `about` nên không được tính là đã báo sự cố nào.
- Nội dung tin nằm trong `app.db` và các bản sao lưu.

## Khi nào phải đổi
- Cần báo cho người không mở app: thêm kênh ngoài (Slack, email), epic đã hoãn.
- Số tài khoản lên hàng nghìn: xem lại việc mỗi người một hàng.
