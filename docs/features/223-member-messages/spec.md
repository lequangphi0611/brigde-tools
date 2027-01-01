# 223 — Nhắn tin cho member

- Trạng thái: done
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
- `SentMessage` = `{ id, level, body, sentAt, sentBy, to: { kind, tool? }, recipients, read, recalled }`; `sentBy` là username (`null` nếu tài khoản không còn), `recipients` và `read` là số người; `recalled` (233) là `null` hoặc `{ at, by }`. Thân gửi tin có thêm `about?`, `SentMessage` có thêm `about` (234).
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
- Port mới: `MessageRepository`, `RecipientDirectory` (composition root cài bằng Identity & Access), adapter SQLite, migration `0062-member-message`.
- ADR: `docs/architecture/adr/0087-member-messages.md`.

## UI
Canvas: https://claude.ai/artifact/RTFw7HYzkH78DifzCfmZhi (16 artboard, làm chung cho 223f và 233f), dựa trên canvas của epic. Orchestrator duyệt 2026-12-30 theo quyền uỷ của chiến dịch. Phần thu hồi (nút, hộp hỏi lại, tin đã thu hồi, tin đính chính): mục "UI" của `docs/features/233-recall-message/spec.md`.

### Người dùng
- Member đang log work hoặc đọc issue thì bị chen ngang: cần biết ngay có phải làm gì không rồi quay lại việc. Xong khi bấm Đã hiểu và thanh mất. Người chưa có tool nào chỉ có mục Tin nhắn để nhận tin.
- Admin vào từ menu hoặc từ trang 224–226 với người nhận điền sẵn: gửi nhanh đúng người, biết ai chưa đọc để nhắc qua chat.
- Dễ làm sai: gửi nhầm nhóm, gửi hai lần khi mất mạng, bấm Đã hiểu nhầm sang tin kế.
- Giả định: khoảng 20–50 người, vài tin mỗi tuần; tin quan trọng mới nhất đáng đọc trước; tên chép ra để dán vào chat.

### Route
| Route | Quyền | Ghi chú |
|---|---|---|
| `/messages` | mọi người đã đăng nhập, không `requireTool` | trang nền tảng, h1 "Tin nhắn" |
| `/admin/messages` | `requireTool("admin")` | h1 "Nhắn tin"; mục menu cuối nhóm Quản trị |

Điền sẵn form qua router state `{ people: [{ userId, username }], body? }`; kèm `username` để nói được đã bỏ ai.

### Mục Tin nhắn trong menu
- Một hàng riêng phía trên hàng tên/Tài khoản trong `UserBlock`: `IconChat`, "Tin nhắn", số chưa đọc bên phải. `aria-current="page"` khi ở `/messages`.
- Số có dáng số của chuông: nền `--nav-ink`, chữ `--nav-bg`; quá 99 thì "99+"; chữ cho trình đọc màn hình "N tin nhắn chưa đọc". Bằng 0, đang tải hoặc lỗi: chỉ hiện mục, không hiện số.
- Menu thu gọn: hình 36px, số ở góc, tooltip "Tin nhắn".
- Màn hẹp: mục nằm trong ngăn kéo. Nút "Mở menu" có chấm `--nav-ink` khi còn tin chưa đọc, `aria-describedby` có câu "N tin nhắn chưa đọc", gộp với mô tả cảnh báo đã có ở nút này.
- Chưa có tool nào: menu vẫn ghi "Không có tool", mục Tin nhắn vẫn hiện.

### Trang Tin nhắn (`/messages`)
- `PageLayout` rộng cỡ form. Mới nhất trước, vạch `--line` giữa các tin, không đóng thẻ. Mỗi tin: dòng phụ "Từ admin, {giờ}" kèm nhãn, rồi nội dung `white-space: pre-wrap`, `overflow-wrap: anywhere`, chữ thường.
- Nhãn "Quan trọng" (`StatusBadge` tone warning) cho tin quan trọng. Nhãn "Mới" (tone accent) cho tin Thông tin chưa đọc lúc trang nạp tin đó, giữ tới khi rời trang dù `seen` đã làm số biến mất.
- Tin quan trọng chưa đọc có nút "Đã hiểu" (lỗi hiện dưới nút); đã đọc thì icon check và chữ "Đã hiểu".
- State: đang tải, trống, lỗi tải có nút thử lại. Làm mới nền bị lỗi: giữ danh sách, chỉ hiện `StatusBadge` nhỏ. Từ 100 tin trở lên, cuối danh sách ghi "Chỉ hiện 100 tin gần nhất."
- Thanh ngang vẫn hiện ở trang này nếu còn tin quan trọng chưa đọc.

### Thanh ngang
- Khung chung `shell-banners` ở ô lưới dành cho phần không phải `main` của `AppShell`: thanh tin ở trên, banner Worklog ở dưới, vạch ngăn 1px. Cuộn theo trang, không dính đỉnh. Nền `--status-warning-bg`, icon `--status-warning-ink`, chữ `--ink`, padding như banner Worklog.
- Chỉ một tin một lúc, là `important[0]`. Còn tin khác thì có link "Còn N tin khác" (N = số tin quan trọng chưa đọc trừ 1) tới `/messages`. Đã hiểu xong thì hiện tin kế; tin mới hơn tới thì thay chỗ.
- Tin dài: cắt 3 dòng kèm "Xem hết", chỉ khi thật sự bị cắt (đo bằng ResizeObserver). Mở ra cao tối đa `min(40vh, 228px)` rồi cuộn bên trong, vùng cuộn có `tabindex="0"`. Đổi tin thì thu gọn lại.
- "Đã hiểu" khoá khi đang ghi nhận, và khoá thêm 600 ms sau khi thanh đổi sang tin khác để không bấm nhầm tin chưa đọc. Lỗi: thanh ở lại, câu lỗi `--status-error-ink` dưới nội dung.
- Hết tin (hoặc tin bị thu hồi): thanh mất, không thông báo; focus về `main h1` chỉ khi focus đang ở trong thanh. Query lỗi: không hiện thanh.
- Màn hẹp: link và nút xuống hàng dưới nội dung.

### Trang Nhắn tin, phần Soạn tin (`/admin/messages`)
Thứ tự: câu dẫn, Gửi tới, Mức, Nội dung, nút. Nút chính duy nhất là "Gửi tin".
- **Gửi tới:** một `select`; tool có 0 người thì lựa chọn bị khoá. "Chọn từng người…" mở khối nền `--surface` có ô tìm, số đã chọn và lưới ô chọn 3 cột (hẹp: 2 cột). Lọc không làm mất người đã chọn.
- **Mức:** hai radio trong `fieldset`, không chọn sẵn, mỗi mức có câu nói người nhận sẽ thấy gì.
- **Nội dung:** textarea 5 dòng, kéo cao được. Đếm `[...body.trim()].length`; không đặt `maxlength`. Quá 1.000 thì bộ đếm chuyển màu lỗi.
- **Gửi tin** luôn bấm được, trừ lúc đang gửi. Bấm khi thiếu: hiện mọi lỗi cạnh ô, focus ô sai đầu tiên, không gọi API. Chống bấm đúp bằng cờ đồng bộ (ref), không chỉ dựa vào state. Đang gửi: khoá các ô, nút "Đang gửi…".
- **Chép tin nhắn** khoá khi nội dung trống; chép đúng nội dung đã `trim` bằng `use-copy`. Khi clipboard bị chặn (HTTP qua LAN) thì chọn sẵn chữ và nói nhấn Ctrl+C; phần chọn sẵn cần hỗ trợ thêm `textarea`.
- **Gửi xong:** form về trống, `Notice` thành công dưới nút, có nút chép tin vừa gửi; mất khi bắt đầu soạn tin mới. Tải lại Đã gửi.
- **Mất mạng hoặc 5xx:** `Notice` cảnh báo, giữ nguyên form, không tự gửi lại, tự tải lại Đã gửi. Nút "Xem mục Đã gửi" đưa focus tới tiêu đề mục đó.
- **Điền sẵn:** chọn "Chọn từng người…" với các id còn trong `audiences.people`, nêu tên người đã bỏ, focus vào nội dung (tin hỏi thăm từ trang Mức sử dụng thì focus vào ô Gửi tới, 224). Xoá state sau khi gửi.
- **Rời trang khi nội dung chưa gửi:** hỏi lại (luật 192), dùng `useBlocker`, `registerLeaveQuestion` và `ConfirmDialog`. `LeaveGuard` đang nằm trong tool worklog-assistant nên không import thẳng; đưa phần chung ra `shared` nếu cần.
- Không có ai để nhắn, hoặc không tải được danh sách người nhận: `Notice` thay cho form; mục Đã gửi vẫn hiện.

### Trang Nhắn tin, phần Đã gửi
- Bảng: Nội dung 37%, Gửi tới 16%, Mức 12%, Đã đọc 11%, thao tác 24%. Dưới khoảng 1100px thì thành danh sách xếp dọc, một dòng gom "{Gửi tới}. {Mức}. Đã đọc {x} trong {y}.".
- Nội dung cắt 2 dòng kèm "Xem hết" khi bị cắt. Dưới là "{sentBy} gửi {giờ}"; `sentBy` là `null` thì "Gửi {giờ}".
- `hasMore` thì có "Tải thêm tin cũ"; lỗi tải thêm vẫn giữ danh sách. State: đang tải, trống, lỗi tải.
- **Hộp "Ai chưa đọc"** (`Modal`): tải mới mỗi lần mở và làm mới số trong danh sách. Tên cách nhau ", ", mỗi tên không bẻ dòng. Có dòng nêu người đang bị khoá. "N người đã đọc" nằm trong phần mở thêm (`More`). "Chép tên" chép đúng danh sách tên chính, không gồm dòng phụ. Mọi người đã đọc: đổi tiêu đề, hiện tên người đã đọc, không có nút chép. Có state đang tải và lỗi.

### Copy
`{giờ}` theo `format-time.ts`: hôm nay "17:24", ngày khác "24/12 16:40".

| Chỗ | Chữ |
|---|---|
| Mục menu, tên trang member | Tin nhắn |
| Region của thanh (`aria-label`) | Tin quan trọng từ admin |
| Đầu thanh, chữ đậm | Tin từ admin, {giờ}. |
| Link, nút của thanh | Còn N tin khác / Đã hiểu / Xem hết / Thu gọn |
| Lỗi Đã hiểu (thanh và trang Tin nhắn) | Chưa ghi nhận được. Kiểm tra mạng rồi bấm lại. |
| Tin nhắn: nhãn | Quan trọng / Mới |
| Tin nhắn: trống | Chưa có tin nào / Khi admin nhắn cho bạn, tin nằm ở đây. Tin quan trọng còn hiện ở đầu mọi trang tới khi bạn bấm Đã hiểu. |
| Tin nhắn: đang tải | Đang tải tin nhắn… |
| Tin nhắn: lỗi | Không tải được tin nhắn / Kiểm tra mạng rồi thử lại. / Thử lại |
| Soạn: tiêu đề, câu dẫn | Nhắn tin / Soạn tin / Tin hiện trong app. Người không mở app sẽ không thấy: chép tin rồi gửi họ qua chat. |
| Nhãn ô | Gửi tới / Mức / Nội dung |
| Lựa chọn người nhận | Chọn người nhận… / Mọi người dùng {tên tool} (N) / Tất cả (N) / Chọn từng người… |
| Dưới ô chọn, khi chọn một tool | Gồm mọi người được cấp tool này, kể cả admin khác và người chưa mở lần nào. |
| Chọn từng người | Tìm người / Đã chọn N người |
| Mức Thông tin | Nằm trong mục Tin nhắn của họ, có số chưa đọc. |
| Mức Quan trọng | Thêm thanh ngang ở đầu mọi trang tới khi họ bấm Đã hiểu. |
| Bộ đếm | 136/1.000 ký tự |
| Nút | Gửi tin / Đang gửi… / Chép tin nhắn |
| Đã chép (theo `use-copy`) | Đã sao chép |
| Thiếu người nhận | Chọn người nhận. (chọn từng người mà trống: Chọn ít nhất một người.) |
| Thiếu mức | Chọn mức. |
| Lỗi nội dung | Nhập nội dung. / Dài quá N ký tự. Rút gọn rồi gửi. (N là số ký tự vượt 1.000) |
| 409 `no_recipients`, tải lại audiences | Không còn ai nhận được tin này. Chọn người khác. |
| 400 `invalid_input`, tải lại audiences | Danh sách người nhận vừa đổi. Chọn lại người nhận. |
| Không rõ kết quả gửi | Chưa rõ tin đã gửi hay chưa / Mất kết nối lúc đang gửi. Xem mục Đã gửi bên dưới trước khi bấm gửi lại, để người nhận không thấy tin hai lần. / Xem mục Đã gửi |
| Gửi xong | Đã gửi cho N người / Xem ai đã đọc ở mục Đã gửi bên dưới. |
| Bỏ qua | Bỏ qua N người: tuan-vo (đang khoá), fake-user (chính bạn). |
| Bỏ qua `not_found` | trong câu trên, thay tên bằng "1 người không còn trong app" |
| Điền sẵn bị bỏ | Đã bỏ {tên, tên}: không gửi tin được cho người này. (nhiều người: cho những người này.) |
| Điền sẵn bị bỏ hết | Không còn ai trong danh sách nhận được tin. Chọn người khác. |
| Không có ai để nhắn | Chưa có ai để nhắn / App chưa có tài khoản nào khác đang dùng được. / Mở Link mời |
| Lỗi tải người nhận | Không tải được danh sách người nhận / Kiểm tra app còn chạy rồi thử lại. / Thử lại |
| Rời trang | Bỏ tin đang soạn? / Tin này chưa gửi. Rời trang thì nội dung đang soạn sẽ mất. / Rời trang, bỏ tin / Ở lại |
| Đã gửi: tiêu đề, cột | Đã gửi / Nội dung, Gửi tới, Mức, Đã đọc |
| Đã gửi: ô Gửi tới | {Tên tool}, N người / Tất cả, N người / N người |
| Đã gửi: ô Đã đọc, nút | 9 trong 16 / Ai chưa đọc / Tải thêm tin cũ |
| Đã gửi: đang tải | Đang tải tin đã gửi… |
| Đã gửi: trống | Chưa có tin nào được gửi / Tin của mọi admin nằm ở đây, kèm số người đã đọc. |
| Đã gửi: lỗi | Không tải được tin đã gửi / Kiểm tra app còn chạy rồi thử lại. / Thử lại |
| Đã gửi: lỗi tải thêm | Chưa tải thêm được. Kiểm tra mạng rồi bấm lại. |
| Hộp ai đọc: tiêu đề | N người chưa đọc / Mọi người đã đọc (đang tải hoặc lỗi: chữ của nút vừa bấm) |
| Hộp ai đọc: người khoá, phần mở thêm | {tên} đang bị khoá nên không mở được app. / N người đã đọc |
| Hộp ai đọc: nút | Chép tên / Đóng |
| Hộp ai đọc: đang tải, lỗi | Đang tải danh sách… / Không tải được danh sách / Kiểm tra app còn chạy rồi thử lại. / Thử lại |

### data-testid
- Menu: `sidebar-messages`, `sidebar-messages-badge`, `nav-messages`. Có sẵn: `nav-open`, `nav-drawer`, `sidebar-account`, `sidebar-logout`, `worklog-reminder-banner`.
- Thanh: `shell-banners`, `message-bar` (`data-message-id`), `message-bar-body`, `message-bar-others` (`data-count`), `message-bar-toggle` (`aria-expanded`), `message-bar-ack`, `message-bar-error`.
- Trang Tin nhắn: `messages-page`, `message-list`, `message` (`data-message-id`, `data-level`, `data-read`), `message-text`, `message-ack`, `message-acked`, `message-ack-error`, `messages-empty`, `messages-loading`, `messages-error`, `messages-retry`.
- Form: `admin-messages-page`, `message-form`, `message-to`, `message-tool-hint`, `message-to-error`, `message-people`, `message-people-search`, `message-people-count`, `message-person` (`data-user-id`), `message-dropped`, `message-levels`, `message-level` (`data-level`), `message-level-error`, `message-body` (textarea), `message-counter`, `message-body-error`, `message-send`, `message-copy`, `message-sent`, `message-sent-copy`, `message-send-unknown`, `message-check-sent`, `message-no-people`, `message-no-people-link`, `message-form-error`, `message-form-retry`, `message-leave-dialog`, `message-leave-confirm`, `message-leave-stay`.
- Đã gửi: `sent-section`, `sent-list`, `sent-row` (`data-message-id`), `sent-body`, `sent-body-toggle`, `sent-meta`, `sent-read`, `sent-readers`, `sent-more`, `sent-more-error`, `sent-loading`, `sent-empty`, `sent-error`, `sent-retry`, `sent-refresh-error`.
- Hộp ai đọc: `readers-dialog`, `readers-excerpt` (trích 3 dòng của tin, dưới tiêu đề), `readers-unread-names`, `readers-read-names`, `readers-locked`, `readers-copy`, `readers-close`, `readers-loading`, `readers-error`, `readers-retry`.

Lỗi ô nhập nối bằng `aria-invalid` và `aria-describedby`. Câu lỗi hành động dùng `role="alert"`; câu đang tải và gửi xong dùng `role="status"`.

### Dùng lại
`PageLayout`, `Button`, `Notice`, `StatusBadge`, `Modal`, `ConfirmDialog`, `More` và ô form trong `shared/ui`; `use-copy`, `format-time`, `bell-count-label`, `NavLink`, `UserBlock`. Mẫu có sẵn: form của `CreateInviteForm`, chọn nhiều người của `BulkGrantDialog`. Không thêm dependency, không thiếu token. Thêm một icon máy bay giấy (`IconSend`) vào `Icons.tsx`.

### Ràng buộc từ e2e đã khoá
- 088, 145, 173 khoá danh sách nhóm menu của admin: không thêm nhóm mới ở story này.
- 068, 120a khoá các testid tiền tố `nav-admin-` đúng 4 mục: mục mới là `nav-messages`.
- 192 AC-4: `nav-queue` đứng đầu nhóm Quản trị, và link cuối nhóm (giờ là Nhắn tin) nằm trong tầm nhìn khi mở nhóm.
- 073 khoá thanh con `/account` đúng hai mục: Tin nhắn không nằm ở đó.
- 220: khai hai route mới trong `ROUTE_USAGE` (`apps/app/web/src/app/usage/screen.ts`) với giá trị `null`.
- 199: trần bundle ở `scripts/bundle/bundle-size.ts`; trang admin tải theo route.

### Lệch canvas của epic
- "Nhắn tin" nằm cuối nhóm Quản trị, không phải nhóm "Vận hành"; dời sang "Vận hành" ở 224f/227f, lúc đó xin khoá lại 088, 145, 173.
- Xác nhận gửi là câu trong trang, không phải hộp thoại, để thấy ngay mục Đã gửi.
- Tiêu đề và bố cục theo app thật; giờ và người gửi nằm dưới nội dung, không thành cột riêng.
- Giữ hai tên "Tin nhắn" (tin mình nhận) và "Nhắn tin" (gửi đi).

### Thêm ngoài AC (đã duyệt)
- Ô tìm người; câu giải thích nhóm tool; nút chép tin vừa gửi; hộp hỏi khi rời trang lúc đang soạn.
- Nhãn "Mới"; bấm Đã hiểu ngay trong danh sách; chấm trên nút menu ở màn hẹp.
- Khoá 600 ms khi thanh đổi tin (e2e bấm liên tiếp phải chờ nút bật lại).
- Dòng nêu người đang bị khoá trong hộp Ai chưa đọc.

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
1. Domain: kiểm nội dung, chọn người nhận; migration 0062; port và adapter SQLite.
2. Use case gửi, đọc danh sách đã gửi, đọc và đánh dấu tin của mình.
3. Route, chủ đề đẩy, route im lặng; lắp ở `composition-root.ts`.
4. Test kiến trúc, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 14 AC, phần b giữ AC-1 – AC-10. Trả lời câu hỏi mở của epic: tin Thông tin nằm ở mục Tin nhắn của nền tảng, không dùng chuông của translator |
| 1b Tư vấn | 2026-12-30 | advisor (solution, `general-purpose` theo `solution-advisor.md`): hướng đúng, khuyên 8 điểm. Quyết: nhận cả. Ở b: chỉ phát tín hiệu khi có tin đổi, ba route ghi im lặng, đọc lại quyền người gửi trong transaction, định nghĩa cách đếm ký tự và trần thân 64 KiB, thêm hai bảng vào lệnh xoá của harness. Phần còn lại ghi ở "Để phần `f` lưu ý". Nhóm "Tất cả" có trên canvas user đã duyệt nên giữ |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`): context `messaging`, migration 0062 (lúc đó là 0057), tám route, chủ đề `app.messages`, luật L21 |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e xanh. Kiểm migration và e2e do CI của PR đợt 2 chạy |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVED: 0 must-fix, 2 should-fix (thiếu test cho tin quan trọng đã xác nhận khi còn tin khác chưa đọc; số đo 222 cho suy ra giờ đọc), 6 nit. Đã sửa hết; phần sửa orchestrator tự soát |
| User duyệt | 2026-12-30 | Giữ nguyên cả 6 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
| 2 Design | 2026-12-30 | Designer dựng canvas https://claude.ai/artifact/RTFw7HYzkH78DifzCfmZhi (16 artboard, chung với 233). GATE 2 tự duyệt theo quyền uỷ. Quyết: "Nhắn tin" ở cuối nhóm Quản trị vì e2e 088, 145, 173 khoá danh sách nhóm; nhóm "Vận hành" để 224f/227f. Giữ các phần thêm ngoài AC |
| 3 Khoá hành vi | 2026-12-30 | `e2e-writer`: 16 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. Mốc trước khi sửa: 1829 e2e xanh. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-30 | `implementer` hai lượt: phía người nhận (`a5bd7016`), trang admin chung với 233 (`86640ce5`). Trần bundle khu Quản trị 210 → 216 kB (đo 214,9), chỉ tải khi mở khu này. `LeaveGuard` đưa ra `shared/ui` |
| 5b Dùng thử | 2026-12-30 | `user-tester` hai vai (admin mới, member log work): cả hai xong hết việc chính, không kẹt. Đã sửa: hộp Ai chưa đọc trích tin đang nói tới. Để user chọn: tên "Nhắn tin" và "Tin nhắn" gần giống nhau; không xem trước nhóm nhận gồm ai; F5 mất tin đang soạn |
| 5c Soát màn thật | 2026-12-30 | Designer soát: 2 phải sửa (các ô trong form dính nhau, câu giải thích mức xếp lệch), 14 nên sửa; sửa hết ở `7847908a`. Orchestrator tự xem lại các màn chính sau khi sửa. Chưa chụp: đang tải, đang gửi, đang thu hồi, Đã gửi trống, không có ai để nhắn, tải thêm tin cũ |
| 6 Review phần f, vòng 1 | 2026-12-30 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 3 should-fix (Đã gửi cũ khi chưa rõ kết quả gửi, Đã hiểu kẹt khi mất mạng, menu nhớ điền sẵn đã bỏ), 10 nit. Sửa ở `2d27ea0d`, trừ hai nit chấp nhận và nit `CLAUDE.md` chờ user |
| 6b Có gì mới | 2026-12-30 | `whats-new-writer`: 3 câu |
| 6 Review phần f, vòng 2 | 2026-12-30 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 0 should-fix, 5 nit. Bốn nit về code để 224f (xem spec 224, "Để phần `f` lưu ý") |
| 5 Verify phần f | 2026-12-30 | `pnpm verify` tại chỗ, bản cuối: 1852 e2e xanh, typecheck, unit, khoá, migration, bundle xanh. Đóng story |
