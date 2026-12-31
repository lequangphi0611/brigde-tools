# Bounded Context: Tin nhắn và góp ý (223, 233, 234)

Vị trí: `apps/app/src/contexts/messaging/` (context **nền tảng**, ADR-0028). Quyết định: `docs/architecture/adr/0087-member-messages.md`. Epic: `docs/product/epics/app-operations.md`.

Mục đích: admin nhắn cho member ngay trong app và biết ai chưa đọc (223). Góp ý của member cho admin là 232, chưa có.

Phụ thuộc (luật L21 ở `apps/app/src/architecture.test.ts`): chỉ import chính nó và `shared/`. Tài khoản và quyền tool đọc qua port `RecipientDirectory`; danh sách tool chọn được là dữ liệu nền tảng truyền vào.

## Model
- `MessageLevel`: `info` (Thông tin) hoặc `important` (Quan trọng).
- `MessageTarget`: nhóm nhận đã chọn: `people` (từng người), `tool` (mọi người được cấp tool), `everyone`.
- `Person`: một tài khoản dưới mắt context: id, username, có phải admin, có bị khoá, các tool được cấp.
- `StoredMessage`: tin đã gửi, kèm số người nhận, số người đã đọc, lần thu hồi (`Recall`: ai, lúc nào) và việc tin nói tới nếu có.
- `MessageAbout` (234): việc tin nói tới, do nơi soạn tin khai: hệ ngoài hỏng trong một khoảng giờ, hoặc một mã lỗi ở một tool. Dữ liệu mờ với context này.
- `InboxMessage`: tin dưới mắt người nhận; không có người gửi, người nhận khác hay việc tin nói tới.

## Invariant
- Người nhận chốt lúc gửi. Đổi quyền, khoá tài khoản sau đó không thêm bớt người nhận.
- Người gửi và tài khoản đang khoá không bao giờ là người nhận mới. Tin luôn có ít nhất một người nhận.
- Tin Quan trọng chỉ thành đã đọc qua "Đã hiểu"; mở danh sách không tính.
- Đã đọc chỉ đi một chiều, và không lưu giờ đọc.
- Nội dung là chữ thường, 1 đến 1.000 ký tự (`checkBody`), không vào log.
- Tin không sửa, không tự xoá.
- Tin đã thu hồi (233) không hiện với người nhận nào và không ai chuyển sang đã đọc được nữa; admin vẫn thấy. Thu hồi chỉ đi một chiều, lần đầu là lần được giữ.

## Use case
- `SendMessage.execute(actor, { to, level, body })`: đọc lại quyền người gửi, chốt người nhận và ghi trong một transaction, rồi báo từng người nhận.
- `RecallMessage.execute(actor, id)` (233): đọc lại quyền người gọi, thu hồi trong một transaction, rồi báo mọi người nhận nếu có gì đổi.
- `ListAudiences.execute(actor)`: ai chọn được làm người nhận lúc này.
- `SentMessages.list(before)`, `.recipients(id)`: mục Đã gửi, ai đã đọc.
- `MyMessages`: `list`, `unread`, `seen` (chỉ tin Thông tin), `acknowledge` ("Đã hiểu").

HTTP: `apps/app/src/server/messaging/messages-api.ts`.

## Lưu trữ
Bảng `member_message`, `member_message_recipient` (migration `0062-member-message.sql`, cột thu hồi ở `0063-message-recall.sql`, cột `about` ở `0064-message-about.sql`), port `MessageRepository`. `aboutSince` là đường đọc cho Số đo vận hành (234): tin có kèm việc, chưa thu hồi.

## Event
Không. Tín hiệu đẩy `app.messages` luôn có đích.
