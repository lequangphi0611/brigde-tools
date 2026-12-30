# 223 — Nhắn tin cho member

- Trạng thái: in-progress
- Tool: platform (dùng chung)
- Context: Tin nhắn và góp ý (`contexts/messaging`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau.

## User story
Là admin, tôi muốn gửi tin ngay trong app cho một người, vài người hoặc mọi người dùng một tool, để báo sự cố hay nhắc việc mà không phải tìm từng người trong chat của công ty.
Là member, tôi muốn thấy tin quan trọng ở bất cứ trang nào cho tới khi tôi bấm "Đã hiểu", và xem lại được các tin cũ.

## Hành trình
**Admin:** đang xem trang Lỗi thấy Jira hỏng, hoặc vào thẳng trang Nhắn tin (khu Vận hành) → chọn người nhận, mức, gõ nội dung → bấm Gửi tin → thấy câu xác nhận gửi được cho bao nhiêu người → sau đó mở mục Đã gửi xem ai chưa đọc và chép tên họ. Thiếu gì thì form nói rõ thiếu gì. Người không mở app sẽ không thấy tin, nên form luôn có nút "Chép tin nhắn".

**Member:** đang log work thì thanh ngang hiện ở đầu trang, có giờ gửi → đọc → bấm "Đã hiểu", thanh biến mất. Tin "Thông tin" không chen ngang: mục Tin nhắn trong khu tài khoản có số tin chưa đọc, mở ra là đọc. Quên mất nội dung thì mở lại mục đó. Lần đầu chưa có tin nào thì mục này nói rõ là chưa có tin.

## Luật
- **Ba cách chọn người nhận:** từng người; mọi người dùng một tool; tất cả ("Tất cả" có trên canvas user đã duyệt, artboard "Nhắn tin").
- **"Người dùng một tool" là người được cấp tool đó**, kể cả người chưa mở lần nào. Admin có mọi tool nên luôn thuộc nhóm. Chỉ chọn được tool cấp được cho member.
- **Danh sách người nhận chốt lúc gửi.** Người được cấp tool sau đó không thấy tin cũ; người bị thu hồi tool vẫn giữ tin đã nhận.
- **Không gửi cho:** chính người gửi, và tài khoản đang khoá. Chọn đích danh mà rơi vào hai loại này thì bỏ qua và báo lại là đã bỏ ai.
- **Hai mức:**

| Mức | Hiện ở đâu | Tính là đã đọc khi |
|---|---|---|
| Thông tin (`info`) | mục Tin nhắn, có số chưa đọc | người nhận mở mục Tin nhắn và tin hiện ra |
| Quan trọng (`important`) | thanh ngang ở mọi trang, và mục Tin nhắn | người nhận bấm "Đã hiểu". Chỉ mở mục Tin nhắn thì chưa tính |

- **Mục Tin nhắn là của nền tảng,** mọi người đăng nhập đều có, kể cả người chưa được cấp tool nào. Chuông giữ nguyên là của translator.
- **Nội dung** là chữ thường, giữ xuống dòng, tối đa 1.000 ký tự, không định dạng. Đếm sau khi cắt khoảng trắng hai đầu, và một emoji đơn là một ký tự (`[...text].length`, không phải `text.length`).
- **Admin xem được ai đã đọc, không xem được đọc lúc nào** (cùng ranh giới với ADR-0086: chỉ lỗi mới có giờ theo người). Mọi admin thấy tin của nhau.
- **Người nhận chỉ thấy tin của mình,** không thấy ai khác cũng nhận, và thấy người gửi là "admin", không kèm tên.
- Tin không tự xoá. Admin thu hồi được tin (233).

## Acceptance criteria

```gherkin
Scenario: AC-1 Gửi cho từng người
  Given admin chọn hai member, mức Thông tin và gõ nội dung
  When admin gửi
  Then hai người đó mỗi người có một tin chưa đọc với đúng nội dung, mức và giờ gửi
  And người khác không có tin nào

Scenario: AC-2 Gửi cho mọi người dùng một tool, hoặc tất cả
  Given member A có Worklog, member B chỉ có Todo, member C có Worklog nhưng đang khoá, và một admin khác
  When admin gửi cho mọi người dùng Worklog
  Then A và admin kia nhận được; B, C và người gửi thì không
  When admin gửi cho tất cả
  Then A, B và admin kia nhận được

Scenario: AC-3 Danh sách người nhận chốt lúc gửi
  Given tin đã gửi cho mọi người dùng Worklog
  When member B được cấp Worklog, và A bị thu hồi Worklog
  Then B không thấy tin đó, A vẫn thấy
  And số người nhận của tin không đổi

Scenario: AC-4 Bỏ qua người không gửi được và nói rõ
  When admin chọn đích danh A, chính mình, một tài khoản đang khoá và một id không có thật
  Then tin gửi cho A, và kết quả liệt kê ba người bị bỏ qua kèm lý do
  When không còn ai nhận được
  Then không có tin nào được tạo và server nói là không có người nhận

Scenario: AC-5 Nội dung không hợp lệ
  When nội dung trống hoặc chỉ có khoảng trắng, hoặc dài quá 1.000 ký tự, hoặc mức hay nhóm nhận sai
  Then 400 với mã nói rõ là thiếu nội dung, quá dài hay sai dạng, và không có tin nào được tạo

Scenario: AC-6 Tin quan trọng chỉ hết khi bấm Đã hiểu
  Given một tin quan trọng và một tin thông tin chưa đọc
  When người nhận mở mục Tin nhắn và web báo cả hai tin đã hiện
  Then chỉ tin thông tin thành đã đọc
  When người nhận bấm Đã hiểu ở tin quan trọng
  Then tin đó thành đã đọc, vẫn còn trong mục Tin nhắn
  And bấm lại lần nữa không đổi gì

Scenario: AC-7 Tin của ai người nấy thấy
  When một người đọc hay bấm Đã hiểu bằng id tin của người khác
  Then server trả lời như tin không tồn tại, và trạng thái của người kia không đổi
  And response cho người nhận không có tên người gửi hay người nhận khác

Scenario: AC-8 Admin xem ai đã đọc
  Given tin gửi cho ba người, một người đã đọc
  Then danh sách Đã gửi hiện 1 trong 3
  And mở ra thấy tên từng người và đã đọc hay chưa, không có giờ đọc
  And tin mới nhất đứng đầu, tải thêm được tin cũ hơn

Scenario: AC-9 Chỉ admin gửi và xem tin đã gửi
  When member gọi bất kỳ route nào của phần gửi tin
  Then 403, và không có gì được ghi
  When chưa đăng nhập
  Then 401

Scenario: AC-10 Tin tới ngay khi đang mở app
  Given người nhận đang mở app
  When admin gửi tin cho họ
  Then app của họ nhận tín hiệu có tin; người không nhận tin thì không
  When họ đọc tin ở một tab
  Then chỉ các tab của chính họ nhận tín hiệu

Scenario: AC-11 Thanh ngang (phần f)
  Given member có một tin quan trọng chưa đọc
  When họ mở bất kỳ trang nào có menu, hoặc đang mở sẵn
  Then thanh ngang hiện nội dung và giờ gửi
  And thanh nhắc log work của Worklog cùng hiện thì cả hai đều đọc được, không đè nhau
  When bấm Đã hiểu
  Then thanh biến mất ở mọi tab và không hiện lại khi tải lại trang

Scenario: AC-12 Mục Tin nhắn (phần f)
  Given member chưa được cấp tool nào có một tin thông tin chưa đọc
  Then họ thấy mục Tin nhắn với số 1
  When mở mục đó
  Then thấy tin, và số biến mất
  And tin quan trọng đã bấm Đã hiểu vẫn xem lại được

Scenario: AC-13 Trang Nhắn tin của admin (phần f)
  When admin để trống nội dung, chưa chọn mức hay người nhận rồi bấm Gửi tin
  Then không gửi, và form nói rõ thiếu gì
  When gửi xong
  Then có câu xác nhận nói gửi được cho bao nhiêu người, và bỏ qua ai nếu có
  And nút Chép tin nhắn chép đúng nội dung

Scenario: AC-14 Ai chưa đọc (phần f)
  When admin mở "Ai chưa đọc" của một tin
  Then thấy tên những người chưa đọc và chép được các tên đó
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-5 | unit | `apps/app/src/contexts/messaging/application/send-message.test.ts`, `apps/app/src/server/messaging/messages-api.test.ts` | b |
| AC-6 | unit | `apps/app/src/contexts/messaging/application/my-messages.test.ts` | b |
| AC-7 – AC-10 | unit | `apps/app/src/server/messaging/messages-api.test.ts` | b |
| AC-11 – AC-14 | e2e | `e2e/specs/223-member-messages.spec.ts` | f |

## Hợp đồng API
Mọi response do route trả, và 400 vì thân quá lớn, có `Cache-Control: no-store`. Giờ là ISO UTC. Id tin là số nguyên dương.

### Người nhận (tool `app`, mọi người đã đăng nhập)

| Route | Thân | 200 |
|---|---|---|
| `GET /api/messages/unread` | | `{ count, important: Message[] }` |
| `GET /api/messages` | | `{ messages: Message[] }` |
| `PUT /api/messages/seen` | `{ "ids": [1–200 id] }` | `{ "ok": true }` |
| `POST /api/messages/:id/ack` | `{}` | `{ "ok": true }` |

`Message` = `{ id, level: "info" | "important", body, sentAt, read }`.

- `unread`: dùng cho menu và thanh ngang, gọi ở mọi trang. `count` là số tin chưa đọc cả hai mức; `important` là mọi tin quan trọng chưa đọc, mới nhất trước.
- `GET /api/messages`: mọi tin chưa đọc và 100 tin gần nhất, mới nhất trước.
- `seen`: web gọi khi mục Tin nhắn đang mở và tab đang hiện, với id các tin `info` có `read: false`; không có tin nào như vậy thì không gọi, quá 200 thì chia lượt. Tin mới tới lúc mục đang mở cũng phải được gọi. Server chỉ đánh dấu tin `info` của người gọi; tin quan trọng và id lạ bị bỏ qua.
- `ack`: nút "Đã hiểu". Id không phải tin của người gọi → `404 message_not_found`. Đã đọc rồi, hoặc tin vừa bị thu hồi (233), vẫn `200`.

### Admin (tool `admin`)

| Route | Thân | 200 |
|---|---|---|
| `GET /api/admin/messages/audiences` | | `{ people: [{ userId, username }], tools: [{ tool, userIds }] }` |
| `POST /api/admin/messages` | `{ to, level, body }` | `{ message: SentMessage, skipped: [{ userId, username, reason }] }` |
| `POST /api/admin/messages/:id/recall` (233) | `{}` | `{ message: SentMessage }`, chi tiết ở spec 233 |
| `GET /api/admin/messages?before=<id>` | | `{ messages: SentMessage[], hasMore }` |
| `GET /api/admin/messages/:id/recipients` | | `{ recipients: [{ userId, username, locked, read }] }` |

- `to` = `{ "kind": "people", "userIds": [1–200 id] }` | `{ "kind": "tool", "tool": "<id>" }` | `{ "kind": "everyone" }`.
- `SentMessage` = `{ id, level, body, sentAt, sentBy, to: { kind, tool? }, recipients, read, recalled }`; `sentBy` là username (`null` nếu tài khoản không còn), `recipients` và `read` là số người; `recalled` (233) là `null` hoặc `{ at, by }`.
- `audiences`: `people` là mọi người gửi được lúc này (đã bỏ người gọi và tài khoản khoá), cũng là nhóm "Tất cả"; `tools` theo thứ tự danh mục, `userIds` có thể rỗng. Số và tên trên form lấy từ đây.
- `skipped.reason` = `self` | `locked` | `not_found`; `username` là `null` khi `not_found`. Chỉ có với `kind: "people"`.
- Danh sách đã gửi: 50 tin một trang; `before` là id tin cuối của trang trước.
- Lỗi: `400 body_required`, `400 body_too_long`, `400 invalid_input` (sai dạng, tool không cấp được, thân quá 64 KiB), `403 forbidden` (người gửi vừa bị hạ quyền hoặc khoá), `409 no_recipients`, `404 message_not_found`.

Các trang 224, 225, 226 mở hộp soạn tin của chính trang Nhắn tin, với `to: people` điền sẵn, và gửi qua cùng route.

### Tín hiệu đẩy
Chủ đề `app.messages`, chỉ tới đúng người nhận khi có tin mới hoặc tin bị thu hồi (233), và tới mọi tab của chính người đọc khi `seen`, `ack` thật sự đổi một tin sang đã đọc (gọi lại không phát, nên không tự kích vòng tải lại). Tab admin không được báo khi có người đọc: số ở mục Đã gửi cập nhật khi tải lại hoặc quay lại tab.

### Để phần `f` lưu ý
- Thêm `app.messages` vào cả hai bảng của `apps/app/web/src/shared/api/change-feed/topics.ts` (`REREAD_AFTER_IN_FLIGHT` nữa), cho query số chưa đọc và query danh sách; thiếu thì tin quan trọng tới lúc query đang tải bị lỡ.
- Không gọi các route này khi phiên đang buộc đổi mật khẩu (server trả 403), như `use-whats-new.ts`.
- Mọi thứ không phải `main` đang vào cùng một ô lưới của `AppShell`: thanh ngang và banner của Worklog cần một khung chung.
- Người nhận điền sẵn (224–226) có thể không còn trong `audiences.people`: form chỉ chọn id có trong đó và nói đã bỏ ai. Truyền người nhận và nội dung bằng trạng thái của router, không để trên địa chỉ.
- `POST` không chống trùng: khoá nút lúc đang gửi, lỗi mạng thì không tự gửi lại mà nhắc admin xem mục Đã gửi. Gửi trùng thì thu hồi được một bản (233).
- Làm chung với 233f: đọc cả "Hợp đồng API" và "Để phần `f` lưu ý" của `docs/features/233-recall-message/spec.md`. Tin đã thu hồi vẫn nằm trong mục Đã gửi (`SentMessage.recalled`).

### Để 226 lưu ý
Không hiện số lần theo giờ của `PUT /api/messages/seen` và `POST /api/messages/:id/ack`: tin chỉ gửi một người thì đó là giờ người ấy đọc (ADR-0087, Hệ quả).

## Tác động domain
- Thuật ngữ mới: Tin nhắn, Mức tin, Nhóm nhận, Người nhận, Đã đọc (`docs/domain/ubiquitous-language.md`).
- Context nền tảng mới `contexts/messaging` (`docs/domain/bounded-contexts/messaging.md`), 232 thêm góp ý vào đây. Không event.
- Port mới: `MessageRepository`, `RecipientDirectory` (composition root cài bằng Identity & Access), adapter SQLite, migration `0057-member-message`.
- ADR: `docs/architecture/adr/0087-member-messages.md`.

## UI
Theo canvas của epic, artboard "Nhắn tin" (admin) và "Worklog theo ngày" (thanh ngang của member). Bước design của phần `f` chốt chi tiết; ba điểm canvas chưa có:
- mục Tin nhắn của member: đề xuất đặt trong khối tài khoản ở menu, cùng chỗ canvas đặt "Góp ý của tôi", và hiện cả khi chưa được cấp tool nào;
- nhiều tin quan trọng cùng lúc: không để các thanh đẩy hết nội dung trang;
- nội dung là chữ thường: hiện đúng như đã gõ, giữ xuống dòng, không dựng Markdown hay HTML.

## Hiệu năng
- Cỡ dữ liệu thật và trần: dự kiến vài tin mỗi tuần, mỗi tin tối đa vài chục người nhận. Một tin mỗi ngày cho 50 người là khoảng 18 nghìn hàng người nhận và dưới 2 MB một năm.
- Mở màn hoặc bấm nút phát bao nhiêu request: mỗi lần mở app thêm một `GET /api/messages/unread` nhỏ, tải lại khi có tín hiệu. Đọc theo chỉ mục của người gọi. Không gọi hệ ngoài.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy; gửi cho 200 người là một transaction ngắn.

## Ngoài phạm vi
- Thu hồi tin đã gửi: story 233 (`docs/features/233-recall-message/spec.md`), phần `f` làm chung với phần `f` của story này. Sửa tin đã gửi: không làm, gửi tin mới.
- Member trả lời tin (góp ý là 232). Hẹn giờ gửi. Gửi qua Slack hay email.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: kiểm nội dung, chọn người nhận; migration 0057; port và adapter SQLite.
2. Use case gửi, đọc danh sách đã gửi, đọc và đánh dấu tin của mình.
3. Route, chủ đề đẩy, route im lặng; lắp ở `composition-root.ts`.
4. Test kiến trúc, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 14 AC, phần b giữ AC-1 – AC-10. Trả lời câu hỏi mở của epic: tin Thông tin nằm ở mục Tin nhắn của nền tảng, không dùng chuông của translator |
| 1b Tư vấn | 2026-12-30 | advisor (solution, `general-purpose` theo `solution-advisor.md`): hướng đúng, khuyên 8 điểm. Quyết: nhận cả. Ở b: chỉ phát tín hiệu khi có tin đổi, ba route ghi im lặng, đọc lại quyền người gửi trong transaction, định nghĩa cách đếm ký tự và trần thân 64 KiB, thêm hai bảng vào lệnh xoá của harness. Phần còn lại ghi ở "Để phần `f` lưu ý". Nhóm "Tất cả" có trên canvas user đã duyệt nên giữ |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`): context `messaging`, migration 0057, tám route, chủ đề `app.messages`, luật L21 |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e xanh. Kiểm migration và e2e do CI của PR đợt 2 chạy |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVED: 0 must-fix, 2 should-fix (thiếu test cho tin quan trọng đã xác nhận khi còn tin khác chưa đọc; số đo 222 cho suy ra giờ đọc), 6 nit. Đã sửa hết; phần sửa orchestrator tự soát |
| User duyệt | 2026-12-30 | Giữ nguyên cả 6 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
