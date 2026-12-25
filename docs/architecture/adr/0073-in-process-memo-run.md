# ADR-0073: Chạy nền trong process

- Trạng thái: Accepted (2026-12-24, orchestrator đặt theo quyền uỷ khi 176b xong; user duyệt 2026-12-24: "Duyệt, mở review")
- Ngày: 2026-12-24
- Story: 176 (`docs/features/176-create-memo/spec.md`)
- Liên quan: ADR-0012 (hàng đợi dịch bền), ADR-0070 (Slack chỉ đọc), ADR-0071 (khoá gateway), ADR-0072 (tạo memo hai bước)

## Bối cảnh
Tạo một memo mất từ khoảng một phút tới vài chục phút: đọc Slack theo giới hạn tần suất, rồi nhiều lần gọi AI. Request HTTP không giữ được lâu như vậy, và người dùng cần đóng trang mà memo vẫn chạy. App đã có một hàng đợi bền cho việc dịch (ADR-0012): job nằm trong DB, app tắt thì chạy tiếp. Memo khác ở hai điểm: người dùng chủ động bấm và đang chờ, và **không được lưu tin gốc**, nên không có gì để chạy tiếp từ giữa chừng.

## Quyết định
1. **Chạy trong process, không hàng đợi.** `MemoRuns` giữ tối đa một memo đang chạy cho cả app; đang bận thì từ chối `memo_running`. Chỉ mục duy nhất trong DB cũng giữ luật này.
2. **Kiểm xong mới nhận.** Request kiểm AI, lựa chọn, token rồi mới tạo hàng `running` và trả 202. Mọi lý do sửa được đều trả ngay cho người đang chờ.
3. **Tin gốc chỉ ở bộ nhớ** trong lúc chạy. DB chỉ nhận một lần ghi lúc xong: ý, phán quyết, độ phủ, chỗ của tin được dẫn (`ts`), số đo gọi AI.
4. **Tiến độ chỉ ở bộ nhớ**, báo qua chủ đề đẩy `slack-catchup.memo` tới đúng chủ memo; web hỏi lại `GET …/memos/latest`.
5. **App tắt thì memo gián đoạn, không chạy tiếp.** Tắt có thứ tự: dừng rồi đánh dấu trước khi đóng DB. Tắt đột ngột: lần khởi động sau đánh dấu. Người dùng tự chạy lại.
6. **Huỷ có hiệu lực ngay**: hàng thành `cancelled`, request đang chạy bị cắt, nội dung bị bỏ; số đo gọi AI vẫn giữ vì đã tốn token.
7. **Song song và gọi lại nằm ở một chỗ** (`MemoAiCalls`), bọc port `CatchupAi`. Mỗi request, kể cả song song và gửi lại, vẫn đi qua khoá gateway của ADR-0071.

## Phương án đã loại
- **Hàng đợi bền như ADR-0012**: phải lưu tin gốc để chạy tiếp, trái luật; hoặc đọc lại Slack từ đầu, tức là bằng chạy lại.
- **Lưu ý của từng channel ngay khi xong** để chạy tiếp phần còn lại: thêm trạng thái dở dang, và ý của hai lần đọc Slack khác nhau trộn vào một memo.
- **Nhiều memo cùng lúc**: dùng chung giới hạn tần suất của Slack và gateway nên chậm cả hai; hiện chỉ admin dùng.

## Khi nào phải đổi
- Cấp tool cho member (M4) và có người phải chờ nhau thường xuyên: thêm hàng đợi trong process trước, chưa cần bền.
- Memo chạy theo lịch, không có người chờ: cần biết lần chạy bị lỡ, xem lại ADR này.
- App chạy nhiều process: chỗ giữ `current` trong bộ nhớ không còn đủ.
