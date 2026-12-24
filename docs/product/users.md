# Người dùng của Bridge Tools

Nguồn chung về **ai dùng app, trong hoàn cảnh nào** cho `analyst`, `designer`, `strategist`, `user-tester`. Chỉ ghi điều có nguồn; chưa biết thì để ở mục "Chưa biết", không đoán. Mô tả ở đây mới hơn mục "Người dùng" trong các vision cũ.

## Bối cảnh chung
- App chạy trên máy của admin (Windows; chuyển sang Mac mini từ 179); mọi người mở bằng trình duyệt, member vào qua mạng LAN công ty (epic platform, 032).
- Người dùng nói tiếng Việt, làm việc với dự án có issue tiếng Nhật và phải log work trên Jira.
- App là việc phụ chen giữa giờ làm: mở ra, xong việc, đóng lại. Không ai mở app để khám phá.
- Tool nào dùng được là do admin cấp cho từng người. Hai member có thể thấy hai app khác nhau.

## Vai

### Admin
- Là chủ app, cũng là người dùng hằng ngày của mọi tool.
- Việc: cài và giữ app chạy, mời member, cấp tool và board, đặt cấu hình Jira và AI.
- Biết rõ app bên trong, nên **không đại diện cho member** khi xét một màn có dễ hiểu không.

### Member đọc bản dịch (tool `translator`)
- Đồng nghiệp được cấp một số board. Cần nắm nhanh issue tiếng Nhật nói gì và có việc gì cho mình; đối chiếu bản gốc khi nghi ngờ.
- Chỉ thấy board được cấp. Có thể dịch, thêm board trong phạm vi admin cho phép (113–121).
- Không biết các khái niệm bên trong: hàng đợi, vòng quét, provider, scope.

### Member log work (tool `worklog-assistant`)
- Phải log đủ giờ mỗi ngày trên Jira (khuyến nghị từ 7h); hay quên log, quên tổng giờ, quên rule chọn ticket (vision Worklog Assistant, mục 1).
- Dùng cuối ngày hoặc sáng hôm sau, muốn xong nhanh: mục tiêu dưới 3 phút một ngày (G2).
- Lần đầu phải tự lấy token Jira và có thể cả key AI: đây là đoạn dễ bỏ cuộc nhất (giả định, chưa đo).
- Sợ nhất: ghi sai lên Jira, vì tool không hoàn tác được.

### Người mới nhận link mời
- Chưa biết app làm gì; chỉ có đường link admin gửi. Tạo tài khoản xong phải tự thấy được việc đầu tiên nên làm.

## Câu hỏi phải trả lời khi thiết kế hay phân tích
1. Vai nào dùng, đang làm dở việc gì khi mở màn này, vào từ đâu?
2. Việc chính là gì, làm xong thì họ biết bằng cách nào?
3. Lần đầu (chưa có dữ liệu, chưa cấu hình) họ thấy gì? Vai không có quyền thấy gì?
4. Chữ nào trên màn chỉ người viết code mới hiểu?
5. Họ dễ làm sai ở đâu, sai rồi quay lại được không?

## Phản hồi dùng thật
Ghi nguyên ý người dùng, không diễn giải thành giải pháp. Không ghi tên thật, tên dự án hay nội dung issue.

| Ngày | Vai | Tool | Phản hồi | Xử lý |
|---|---|---|---|---|
| 2026-12-22 | member | các tool được cấp | User cho biết đã có thành viên dùng và **chưa nghe than phiền**. Chưa ai chủ động hỏi họ, nên đây là "chưa có phản hồi", không phải bằng chứng là họ hài lòng | Hỏi trực tiếp 1–2 member |

## Chưa biết
- Bao nhiêu member đang dùng, dùng tool nào thường xuyên, ai đã bỏ dùng.
- Lần đầu dùng họ mất bao lâu, có phải nhờ admin không.
- Mở trên laptop hay màn hình lớn, có chia đôi màn hình không.
