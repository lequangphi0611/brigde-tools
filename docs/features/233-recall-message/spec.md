# 233 — Thu hồi tin đã gửi

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Tin nhắn và góp ý (`contexts/messaging`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm chung với 223f.

## User story
Là admin, tôi muốn thu hồi một tin đã gửi nhầm hoặc đã cũ, để nó thôi hiện với người nhận, nhất là tin quan trọng đang nằm ở đầu mọi trang của người chưa bấm "Đã hiểu".

## Hành trình
**Admin:** vừa gửi xong thì nhận ra sai nội dung, hoặc sự cố đã hết mà thanh ngang còn treo ở máy mọi người → vào trang Nhắn tin, mục Đã gửi → bấm Thu hồi ở tin đó → đọc câu hỏi lại (tin sẽ biến mất với mọi người nhận, bao nhiêu người đã đọc, không hoàn tác được) → xác nhận → tin vẫn nằm trong Đã gửi, ghi là đã thu hồi, ai thu hồi và lúc nào. Người đã đọc tin sai thì không tự được báo: admin mở danh sách ai đã đọc, gửi tin mới đính chính cho họ.

**Member:** đang mở app thì thanh ngang tự biến mất, số chưa đọc giảm, tin không còn trong mục Tin nhắn. Không có thông báo nào về việc thu hồi. Bấm "Đã hiểu" đúng lúc tin vừa bị thu hồi thì thanh cũng chỉ biến mất, không báo lỗi.

## Luật
- **Thu hồi áp cho cả tin, với mọi người nhận.** Không thu hồi riêng một người.
- **Tin nào cũng thu hồi được,** cả hai mức, dù đã có người đọc hay chưa, không giới hạn thời gian.
- **Mọi admin đều thu hồi được tin của nhau,** như mọi admin đều xem được tin của nhau: tin sai phải gỡ được cả khi người gửi vắng mặt hoặc đã bị khoá.
- **Người nhận không còn thấy tin ở bất cứ đâu,** kể cả người đã đọc. Không có dòng "tin đã thu hồi".
- **Admin vẫn thấy tin trong mục Đã gửi,** đủ nội dung, kèm ai thu hồi và lúc nào. Danh sách ai đã đọc giữ như lúc thu hồi: từ đó không ai chuyển sang đã đọc nữa.
- **Không hoàn tác.** Muốn hiện lại thì gửi tin mới. Thu hồi lần hai không đổi gì, giữ người và giờ của lần đầu.
- **Thu hồi không xoá nội dung** khỏi `app.db` và bản sao lưu.

## Acceptance criteria

```gherkin
Scenario: AC-1 Tin biến mất với mọi người nhận
  Given một tin quan trọng gửi cho A và B, A đã bấm Đã hiểu, B thì chưa
  When admin thu hồi tin
  Then cả A và B không còn thấy tin trong mục Tin nhắn
  And với B, tin không còn ở thanh ngang và không còn tính vào số chưa đọc
  And các tin khác của họ không đổi

Scenario: AC-2 Admin vẫn xem lại được
  Given tin ở AC-1 đã thu hồi
  Then mục Đã gửi vẫn có tin với đủ nội dung, kèm tên người thu hồi và giờ thu hồi
  And số người đã đọc và danh sách ai đã đọc vẫn như lúc thu hồi
  And tin chưa thu hồi thì ghi rõ là chưa

Scenario: AC-3 Admin khác thu hồi được, và chỉ lần đầu tính
  Given tin do admin này gửi
  When admin khác thu hồi
  Then tin được thu hồi, ghi tên người vừa thu hồi
  When ai đó thu hồi lại lần nữa
  Then server trả thành công, người và giờ thu hồi vẫn là của lần đầu, không ai nhận tín hiệu

Scenario: AC-4 Đọc tin vừa bị thu hồi
  Given tin đã thu hồi mà tab của người nhận chưa kịp cập nhật
  When họ bấm Đã hiểu, hoặc web báo tin đã hiện
  Then server trả thành công nhưng tin không chuyển sang đã đọc, và không phát tín hiệu
  And không có lỗi nào bị ghi cho họ ở trang Lỗi
  When một người không nhận tin đó bấm Đã hiểu bằng id của nó
  Then server trả lời như tin không tồn tại

Scenario: AC-5 Chỉ admin thu hồi, và tin phải có thật
  When member gọi route thu hồi
  Then 403, tin không đổi
  When chưa đăng nhập
  Then 401
  When id không có thật hoặc sai dạng
  Then 404
  When người gọi vừa bị hạ quyền hoặc khoá
  Then 403, tin không đổi

Scenario: AC-6 Người đang mở app thấy ngay
  Given người nhận đang mở app
  When admin thu hồi tin
  Then app của mọi người nhận, đã đọc hay chưa, nhận tín hiệu; người không nhận tin thì không

Scenario: AC-7 Thu hồi trên trang Nhắn tin (phần f)
  When admin bấm Thu hồi ở một tin trong mục Đã gửi
  Then có câu hỏi lại nói tin sẽ biến mất với mọi người nhận, bao nhiêu người đã đọc, và không hoàn tác được
  When admin bỏ qua câu hỏi
  Then tin không đổi
  When admin xác nhận
  Then tin ghi là đã thu hồi, bởi ai, lúc nào, và không còn nút Thu hồi
  And vẫn xem được ai đã đọc

Scenario: AC-8 Thanh ngang biến mất (phần f)
  Given member đang mở app và thấy thanh ngang của một tin quan trọng
  When admin thu hồi tin đó
  Then thanh biến mất mà không cần tải lại trang, và mục Tin nhắn không còn tin đó

Scenario: AC-9 Gửi đính chính cho người đã đọc (phần f)
  Given tin có một người đã đọc và một người chưa đọc
  When admin thu hồi tin rồi chọn Soạn tin đính chính
  Then form soạn tin chọn sẵn đúng người đã đọc, và chưa có tin nào được gửi
  When không ai đã đọc tin vừa thu hồi
  Then không có gợi ý đính chính
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-4 | unit | `apps/app/src/contexts/messaging/application/recall-message.test.ts` | b |
| AC-1, AC-2, AC-4 – AC-6 | unit | `apps/app/src/server/messaging/messages-api.test.ts` | b |
| AC-7 – AC-9 | e2e | `e2e/specs/233-recall-message.spec.ts` | f |

## Hợp đồng API
Nối tiếp hợp đồng của spec 223: cùng quy ước id, giờ, `Cache-Control: no-store`.

| Route | Thân | 200 |
|---|---|---|
| `POST /api/admin/messages/:id/recall` (tool `admin`) | `{}` | `{ message: SentMessage }` |

- `SentMessage` có thêm `recalled`: `null` khi chưa thu hồi, hoặc `{ "at": "<ISO UTC>", "by": "<username>" | null }` (`null` nếu tài khoản không còn). Trường này có ở cả `GET /api/admin/messages` và kết quả gửi tin (lúc đó luôn `null`).
- Đã thu hồi từ trước: vẫn `200`, `recalled` là của lần đầu.
- Lỗi: `404 message_not_found`, `403 forbidden` (người gọi vừa bị hạ quyền hoặc khoá), `400 invalid_input` (thân khác `{}`).
- `GET /api/admin/messages/:id/recipients` của tin đã thu hồi vẫn trả như thường.
- Phía người nhận không đổi dạng: `GET /api/messages/unread` và `GET /api/messages` không trả tin đã thu hồi. `POST /api/messages/:id/ack` của tin đã thu hồi trả `200` với chính người nhận.

### Tín hiệu đẩy
Dùng chủ đề `app.messages` có sẵn: tới mọi người nhận của tin, một lần, khi tin thật sự được thu hồi. Không thêm chủ đề mới. Tab của admin khác không được báo; mục Đã gửi cập nhật khi tải lại hoặc quay lại tab.

### Để phần `f` lưu ý
- Làm chung với 223f, một lần dựng màn Nhắn tin; mỗi story vẫn có file e2e riêng.
- Canvas chưa vẽ nút Thu hồi và trạng thái đã thu hồi: bước design của 223f chốt thêm. Nút là hành động không hoàn tác nên phải hỏi lại một lần, và nói rõ bao nhiêu người đã đọc.
- Người đã đọc không được báo gì. Sau khi thu hồi nên gợi ý gửi tin mới cho họ: mở hộp soạn tin với `to: people` là những người có `read: true` trong danh sách người nhận. Chỉ giữ id còn trong `audiences.people` (danh sách có thể gồm chính admin đang thu hồi, hoặc người bị khoá sau khi nhận); không còn ai thì không gợi ý.
- Số đã đọc trên màn có thể cũ; sau khi thu hồi lấy số trong response.
- Thanh ngang và số chưa đọc phải nghe `app.messages` cả khi query đang tải (`REREAD_AFTER_IN_FLIGHT`, xem spec 223), nếu không tin vừa thu hồi còn treo tới lần tải sau.
- "Đã hiểu" với tin vừa thu hồi trả `200`: chỉ cần tải lại số chưa đọc như bình thường.
- Admin có thể thu hồi một tin do admin khác gửi mà chính họ cũng nhận: thanh ngang của họ cũng phải mất ngay.

## Tác động domain
- Thuật ngữ mới: Thu hồi tin (`docs/domain/ubiquitous-language.md`). Bỏ invariant "không thu hồi" ở `docs/domain/bounded-contexts/messaging.md`.
- Port đổi: `MessageRepository.recall`, `StoredMessage.recalled`. Migration `0063-message-recall`: thêm hai cột, tin có sẵn là chưa thu hồi. Không event.
- ADR: bổ sung mục 8 vào `docs/architecture/adr/0087-member-messages.md`.

## UI
Canvas, trang Nhắn tin, mục Đã gửi, hộp "Ai chưa đọc", component và ràng buộc e2e: mục "UI" của `docs/features/223-member-messages/spec.md`. Artboard riêng của story này: "Ai chưa đọc và thu hồi", "Tối: hộp thoại"; tin đã thu hồi nằm trong "Nhắn tin, admin". Dưới đây chỉ ghi phần thu hồi.

### Nút và hộp hỏi lại
- Mỗi tin chưa thu hồi có nút "Thu hồi" dạng ghost, cạnh "Ai chưa đọc".
- Bấm mở `recall-dialog` (`ConfirmDialog`, nút xác nhận kiểu danger): trích tin 3 dòng (cùng khối trích với hộp ai đọc, `readers-excerpt`), số người nhận, số đã đọc, câu không hoàn tác. Focus đầu ở "Để nguyên". Esc như "Để nguyên": không gọi API, tin không đổi, focus về nút Thu hồi.
- Đang thu hồi: khoá các nút. Lỗi: hộp ở lại, câu lỗi trên hàng nút, bấm lại được.

### Thu hồi xong
- Số đã đọc lấy từ response, không lấy số đang có trên màn.
- Có người đã đọc: chuyển sang `recall-done-dialog`. Chưa ai đọc: đóng hộp luôn, focus về nút "Ai đã đọc" của hàng đó.
- "Soạn tin đính chính" chỉ hiện khi còn người có `read: true` nằm trong `audiences.people`; nếu không thì chỉ có "Đóng", và bỏ câu gợi ý đính chính. Bấm: form chuyển sang "Chọn từng người…" với những người đó, mức chưa chọn, focus vào nội dung, giữ nội dung đang soạn nếu có.

### Tin đã thu hồi
- Hàng ở lại mục Đã gửi: nội dung chuyển `--ink-muted`, nhãn trung tính ghi giờ và người thu hồi, mất nút Thu hồi, nút "Ai chưa đọc" thành "Ai đã đọc".
- Hộp ai đọc của tin này: người đã đọc là danh sách chính và là danh sách "Chép tên" chép; người chưa đọc nằm trong phần mở thêm; có "Soạn tin đính chính" theo cùng điều kiện ở trên. Chưa ai đọc thì không có nút chép và nút đính chính.
- Phía member: tin mất khỏi thanh ngang và trang Tin nhắn, không có câu báo nào; còn tin quan trọng khác thì thanh hiện tin kế.

### Copy
| Chỗ | Chữ |
|---|---|
| Nút trong hàng | Thu hồi / Ai đã đọc |
| Tiêu đề hộp hỏi | Thu hồi tin này? |
| Hậu quả | Tin sẽ biến mất với cả N người nhận. M người đã đọc và không được báo gì. |
| Hậu quả khi M = 0 | Tin sẽ biến mất với cả N người nhận. Chưa ai đọc. |
| Hậu quả khi N = 1 | Tin sẽ biến mất với người nhận. Người đó đã đọc và không được báo gì. (chưa đọc: Người đó chưa đọc.) |
| Không hoàn tác | Không hoàn tác được. Muốn hiện lại thì phải gửi tin mới. |
| Nút của hộp | Thu hồi tin / Đang thu hồi… / Để nguyên |
| Lỗi | Chưa thu hồi được. Kiểm tra mạng rồi bấm lại. |
| Xong | Đã thu hồi tin / N người đã đọc trước đó và không được báo gì. Nếu tin sai, hãy gửi tin đính chính cho họ. / Soạn tin đính chính / Đóng |
| Nhãn trong hàng | Đã thu hồi {giờ} bởi {ai} (`by` là `null`: Đã thu hồi {giờ}) |
| Hộp ai đọc của tin đã thu hồi | N người đã đọc trước khi thu hồi / Chưa ai đọc trước khi thu hồi / N người chưa đọc (phần mở thêm) |

### data-testid
`sent-recall`, `sent-recalled`, `data-recalled` trên `sent-row`, `recall-dialog`, `recall-confirm`, `recall-cancel`, `recall-error`, `recall-done-dialog`, `recall-correct`, `recall-close`, `readers-correct`.

### Thêm ngoài AC (đã duyệt)
Gợi ý "Soạn tin đính chính" sau khi thu hồi và trong hộp "Ai đã đọc" của tin đã thu hồi.

## Hiệu năng
- Cỡ dữ liệu thật và trần: như 223. Hai truy vấn của người nhận thêm một điều kiện trên bảng tin, tra theo khoá chính.
- Mở màn hoặc bấm nút phát bao nhiêu request: một request khi thu hồi. Mỗi người nhận đang mở app tải lại số chưa đọc một lần, như khi có tin mới.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy.

## Ngoài phạm vi
- Sửa tin đã gửi, hoàn tác thu hồi, thu hồi riêng một người, tự hết hạn.
- Xoá hẳn nội dung tin khỏi DB.
- Báo cho người đã đọc rằng tin đã bị thu hồi.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Migration 0063, port và adapter SQLite.
2. Use case `RecallMessage`; người nhận không còn thấy tin đã thu hồi.
3. Route, route im lặng, lắp ở `composition-root.ts`.
4. Docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec. GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 8 AC, phần b giữ AC-1 – AC-6. Trả lời bốn câu hỏi ở mục 8 của epic bằng cách đơn giản nhất mà sau này nới được: hàng người nhận còn nguyên, nên thêm dòng "đã thu hồi" không cần đổi dữ liệu |
| 1b Tư vấn | 2026-12-30 | advisor: bỏ qua — cỡ S, theo khuôn của 223, migration chỉ thêm hai cột |
| 4 Implement | 2026-12-30 | Orchestrator tự viết, test trước: `RecallMessage`, migration 0063 (lúc đó là 0058), route thứ chín của tin nhắn |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e, kiểm migration xanh. e2e do CI của PR #60 chạy |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVE: 0 must-fix, 0 should-fix, 1 nit (lọc người nhận khi gợi ý gửi tin đính chính), đã sửa trong spec. Đã thử bỏ từng điều kiện lọc, bỏ cái nào cũng có test đỏ |
| User duyệt | 2026-12-30 | Giữ nguyên cả 5 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
| 2 Design | 2026-12-30 | Chung canvas với 223. GATE 2 tự duyệt theo quyền uỷ. Thêm AC-9: gợi ý đính chính vốn chỉ nằm ở "Để phần `f` lưu ý", đưa thành AC để khoá được |
| 3 Khoá hành vi | 2026-12-30 | `e2e-writer`: 7 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. Mốc trước khi sửa: 1829 e2e xanh. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-30 | Chung với 223f: `implementer`, `86640ce5` |
| 5b Dùng thử | 2026-12-30 | Chung với 223f: admin mới thu hồi đúng tin, không kẹt |
| 5c Soát màn thật | 2026-12-30 | Designer soát: chung với 223f, phần thu hồi chỉ có điểm nên sửa, đã sửa ở `7847908a` |
| 6 Review phần f | 2026-12-30 | Độc lập: `reviewer`, chung với 223f, hai vòng — APPROVE, không còn must-fix hay should-fix |
| 6b Có gì mới | 2026-12-30 | `whats-new-writer`: 2 câu. Câu cho mọi người nói tin bị thu hồi biến mất "không có thông báo nào": user xem lại trước khi phát hành |
| 5 Verify phần f | 2026-12-30 | `pnpm verify` tại chỗ, bản cuối: 1852 e2e xanh, typecheck, unit, khoá, migration, bundle xanh. Đóng story |
