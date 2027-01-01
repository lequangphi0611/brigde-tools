# 234 — Biết đã báo ai, lúc nào

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Tin nhắn và góp ý (`contexts/messaging`), Số đo vận hành (`contexts/monitoring`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau, trước khi deploy mốc 2.

## User story
Là admin, khi mở trang Lỗi, Tốc độ hay Cần xử lý, tôi muốn thấy sự cố đang nêu đã được báo cho ai và lúc nào, để không gửi cùng một tin hai lần và vẫn biết ai mới bị mà chưa được báo.

## Hành trình
**Admin:** Jira hỏng → trang Cần xử lý khuyên báo 11 người → bấm Báo, sửa nội dung, gửi → quay lại trang: dòng Jira ghi đã báo 11 người lúc 16:40, ai gửi, không còn giục nữa → nửa giờ sau có thêm hai người gặp: dòng đó nói còn 2 người chưa được báo, nút chỉ điền hai người đó. Admin khác mở trang cũng thấy như vậy. Gửi sai rồi thu hồi thì trang lại nói là chưa báo.

**Hỏi thăm một người bị kẹt:** trang Cần xử lý nêu hoa-le bị từ chối 5 lần → mở trang lỗi của hoa-le → soạn tin, gửi → lần sau mở lại, cả ba chỗ đều ghi đã hỏi hoa-le lúc 10:05.

**Admin nhìn menu:** cửa sổ thấp nên số ở mục Cần xử lý nằm dưới mép; có việc nên làm ngay thì đầu menu có dấu.

## Luật
- **Tin mang theo việc nó nói tới** (`about`), do nút Báo hoặc Soạn tin điền sẵn và lưu cùng tin. App không đoán từ nội dung: tin gõ tay ở trang Nhắn tin không được tính là đã báo.
- **Hai loại việc:** một hệ ngoài hỏng trong một khoảng giờ, hoặc một mã lỗi ở một tool (hỏi thăm người bị kẹt).
- **Tin nói tới một sự cố khi** cùng hệ ngoài và khoảng giờ của tin chạm khoảng của sự cố. Tin gửi lúc hệ ngoài còn đang hỏng thì khoảng của tin kéo tới lúc gửi. Nhờ vậy sự cố kéo dài thêm vẫn là đã báo, còn đợt hỏng bắt đầu sau khi gửi là chuyện mới, phải báo lại.
- **Một người đã được báo về sự cố** khi họ là người nhận, hoặc là người gửi, của một tin nói tới sự cố đó. Tính lúc gửi, không đợi họ đọc: ai chưa đọc thì xem ở mục Đã gửi (223).
- **Một người đã được hỏi về lỗi** khi họ nhận tin nói tới đúng tool và mã đó trong hôm nay (ngày VN), vì "gặp đi gặp lại" cũng tính theo ngày.
- **Tin đã thu hồi (233) không tính.** Người nhận không còn thấy nó, và tin sai thì phải báo lại.
- **Đã báo không làm mất dòng và không đổi mức hay số ở menu** (227): hệ ngoài vẫn đang hỏng. Chỉ lời khuyên và nút báo thay đổi.
- Người nhận không thấy tin nói tới việc gì ngoài nội dung.
- **Bảng nguồn của trang Lỗi** có một dòng cho cả hệ ngoài, dù hôm nay có nhiều đợt hỏng, và nút ở đó luôn soạn tin về đợt mới nhất cho mọi người. Nên ở đó một người đã được báo khi có tin về **đợt gần nhất họ gặp, hoặc về một đợt sau đó**; đòi báo đúng đợt cũ thì trang giục mãi không hết. Người chỉ có lỗi lẻ thì tính theo đợt gần nhất của hệ. Hệ không có đợt nào hôm nay thì là chưa báo.
- App đọc tin và lỗi của 7 ngày: sự cố dài hơn thế thì sau một tuần lại thành chưa báo.

## Acceptance criteria

```gherkin
Scenario: AC-1 Sự cố đã báo cho ai, lúc nào
  Given Jira có sự cố từ 16:20, an và binh bị ảnh hưởng
  When admin gửi tin về sự cố đó cho an lúc 16:40
  Then sự cố ghi có một lần báo lúc 16:40, tên người gửi, 1 người nhận
  And an đã được báo lúc 16:40, binh thì chưa
  And trang Lỗi, trang Tốc độ và trang Cần xử lý nói giống nhau
  When admin gửi thêm cho binh lúc 16:55
  Then có hai lần báo, mới nhất đứng đầu, và cả hai người đã được báo

Scenario: AC-2 Đợt hỏng mới thì phải báo lại
  Given tin về sự cố Jira gửi lúc 9:20 khi còn đang hỏng
  When sự cố đó kéo dài tới 9:50
  Then vẫn là đã báo
  When Jira hỏng một đợt khác từ 14:00
  Then đợt 14:00 chưa được báo cho ai
  When admin gửi tin về đợt 14:00
  Then đợt sáng không có thêm lần báo nào
  And AI hỏng cùng lúc thì chưa được báo

Scenario: AC-3 Tin về đợt đã qua
  Given Jira hỏng từ 9:00 tới 9:30, rồi lại hỏng từ 14:00
  When lúc 14:05 admin gửi tin nói Jira lỗi từ 9:00 tới 9:30
  Then đợt sáng là đã báo, đợt 14:00 thì chưa

Scenario: AC-4 Tin không tính
  When tin về sự cố bị thu hồi
  Then sự cố đó lại là chưa báo
  When admin gửi tin không kèm việc, dù nội dung nhắc tới Jira
  Then không có lần báo nào

Scenario: AC-5 Người gửi
  Given admin A cũng bị ảnh hưởng và gửi tin cho những người khác
  When admin B mở trang
  Then A được tính là đã biết, không nằm trong số người cần báo

Scenario: AC-6 Bảng nguồn của trang Lỗi
  Given an gặp cả hai đợt Jira hỏng sáng và chiều, binh chỉ gặp đợt sáng
  When admin chỉ báo cho cả hai về đợt sáng
  Then ở dòng Jira, binh đã được báo, an thì chưa
  When admin báo cho an về đợt chiều
  Then cả hai đã được báo
  When binh chưa nhận tin nào về đợt sáng nhưng nhận tin về đợt chiều
  Then binh đã được báo

Scenario: AC-7 Hỏi thăm người bị kẹt
  Given hoa-le bị báo sai token 5 lần hôm nay
  When admin gửi hoa-le tin hỏi về lỗi đó
  Then danh sách gặp đi gặp lại của trang Lỗi và dòng bị kẹt của trang Cần xử lý ghi đã hỏi hoa-le lúc nào
  When hoa-le bị kẹt ở một mã khác, hoặc cũng mã đó vào hôm sau
  Then là chưa hỏi

Scenario: AC-8 Trang lỗi của một người
  Then có mọi tin hôm nay hỏi người đó về một lỗi, mới nhất trước, và không có tin của người khác
  And các sự cố nêu ở trang đó cho biết người này đã được báo chưa

Scenario: AC-9 Gửi tin kèm việc
  When admin gửi tin kèm việc
  Then mục Đã gửi trả lại đúng việc đó, tin không kèm thì ghi là không có
  And response cho người nhận không có thông tin này
  When việc sai dạng, hệ ngoài lạ, hoặc giờ kết thúc trước giờ bắt đầu
  Then 400 và không có tin nào được tạo

Scenario: AC-10 Mức và số ở menu không đổi
  When mọi người bị ảnh hưởng đã được báo
  Then dòng của hệ ngoài vẫn còn, cùng mức, và số ở menu không đổi

Scenario: AC-11 Báo xong quay lại (phần f)
  When admin bấm "Báo N người" ở trang Lỗi, Tốc độ hoặc Cần xử lý rồi gửi
  Then quay lại trang đó thấy đã báo bao nhiêu người, lúc nào, ai gửi, và không còn câu giục báo
  When có thêm người bị ảnh hưởng
  Then trang nói còn bao nhiêu người chưa được báo, và nút chỉ điền sẵn những người đó

Scenario: AC-14 Viết chuyện khác từ nháp soạn sẵn (phần f)
  Given nháp soạn sẵn có ô "Ghi là đã báo" hoặc "Ghi là đã hỏi" đang tick
  When admin xoá hết chữ, hoặc chọn hết rồi gõ hay dán đè chuyện khác
  Then ô tự bỏ tick, và gửi đi thì không tính là đã báo
  When admin tick lại rồi viết tiếp
  Then ô giữ nguyên
  When admin chỉ sửa hay thêm chữ
  Then ô vẫn tick

Scenario: AC-12 Đã hỏi thăm (phần f)
  When admin soạn tin từ trang lỗi của một người rồi gửi
  Then trang đó, trang Lỗi và trang Cần xử lý ghi đã hỏi lúc nào, và câu "Nên hỏi thăm" không còn tên người đó

Scenario: AC-13 Dấu ở đầu menu (phần f)
  When có việc nên làm ngay
  Then đầu menu có dấu dẫn tới trang Cần xử lý, thấy được cả khi cửa sổ thấp
  When chỉ có việc cần xem, hoặc không có việc nào
  Then không có dấu
  And member không bao giờ thấy dấu
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-8 | unit | `apps/app/src/contexts/monitoring/application/told.test.ts` | b |
| AC-2, AC-3 | unit | `apps/app/src/contexts/monitoring/domain/told.test.ts` | b |
| AC-1, AC-4, AC-7, AC-9, AC-10 | unit | `apps/app/src/server/monitoring/told-api.test.ts`, `apps/app/src/server/messaging/messages-api.test.ts` | b |
| AC-11 – AC-14 | e2e | `e2e/specs/234-told-already.spec.ts` | f |

## Hợp đồng API
Không có route mới. Mọi trường dưới đây là thêm vào response đã có (spec 223, 225, 226, 227); giờ là ISO UTC.

```
About = { "kind": "outage", "service": Service, "from": string, "to": string | null }   // `to` null: lúc gửi vẫn đang hỏng
      | { "kind": "error", "tool": string, "code": string }

Told  = { messageId: number, sentAt: string, sentBy: string | null, recipients: number }   // một lần báo
```

| Chỗ | Thêm |
|---|---|
| `POST /api/admin/messages` | thân có thêm `about?: About`; vắng là tin thường. Sai → `400 invalid_input` |
| `SentMessage` (223) | `about: About \| null` |
| `Outage` (225, 226, 227) | `told: Told[]`, mới nhất trước; `people[]` thêm `toldAt: string \| null` |
| `GET /api/admin/errors` | `sources[].people[].toldAt` (mục Luật, "Bảng nguồn"; nguồn `input` và `app` luôn `null`); `repeated[].toldAt` |
| `GET /api/admin/errors/people/:userId` | `told: (Told & { tool: string, code: string })[]`: tin hôm nay hỏi người này về một lỗi, mới nhất trước. Tin về sự cố thì xem `outages[]` |
| `GET /api/admin/attention` | `stuck.people[].toldAt`; dòng `service` có sẵn qua `outage` |
| `GET /api/admin/attention/count` | không đổi: `severe` đã đủ cho dấu ở đầu menu |

- `toldAt` là giờ của tin gần nhất. `recipients` là số người nhận tin, gồm cả người không bị ảnh hưởng, nên có thể lớn hơn số người có `toldAt`.
- `repeated[].toldAt` và `stuck.people[].toldAt`: tin hôm nay về đúng tool và mã của dòng đó, không tính tin về sự cố.
- Người gửi có `toldAt` ở sự cố dù không phải người nhận; ở `repeated`, `stuck` và `told` của trang một người thì không.
- `from`, `to` nhận mọi giờ ISO UTC có `Z`. `tool`, `code` tối đa 200 ký tự, server không kiểm có tồn tại không. `to` sau lúc gửi thì chỉ tính tới lúc gửi.
- Phía người nhận (`GET /api/messages`, `unread`) không đổi.

### Để phần `f` lưu ý
- **Người cần báo** = `people` có `toldAt: null`, rồi bỏ chính mình và người khoá như trước (`recipientsOf`). Còn 0 người thì không giục và không có nút chính; muốn cho "báo lại" thì design chốt.
- **`about` phải nói đúng điều câu chữ nói.** Cho `outageMessage` và `personMessage` trả `{ body, about }` từ cùng một nhánh, đừng tính `about` riêng bằng `pickOutage`; thêm `about` vào `MessagePrefill`:
  - câu nói "đang lỗi", "đang trục trặc", "đang trả lời chậm": `{ from, to: null }`, kể cả khi đợt đó đã qua (key AI, tài khoản GitHub);
  - câu nói "từ … tới …": đúng hai giờ được nêu (là `endedToday[0] ?? picked`, không phải lúc nào cũng là `picked`);
  - câu "lỗi vài lần": `from` của đợt đầu, `to` của đợt cuối trong các đợt đó.
- **Tin của trang một người:** lỗi riêng, lỗi lẻ và lỗi app thì `about` là `error` với tool và mã của dòng được nêu. Lỗi app chỉ nêu tool, thì lấy mã nhiều lần nhất ở tool đó. Nói về sự cố thì là `outage`.
- **Một người bị kẹt ở hai mã:** `personMessage` đang luôn chọn mã nhiều lần nhất, nên hỏi xong mã đầu thì mã thứ hai không bao giờ được hỏi và câu "Nên hỏi thăm" không hết. Ưu tiên mã chưa có trong `told`.
- **Câu "Đã báo N người"** đếm người có `toldAt`, không dùng `recipients`. Ai gửi ở bảng nguồn lấy từ `outages[].told` của hệ đó, lọc trùng theo `messageId`.
- Admin đổi người nhận hay sửa chữ thì `about` vẫn giữ. Form nên nói tin này sẽ được ghi là đã báo việc gì, và cho bỏ, vì admin có thể xoá hết chữ để viết chuyện khác. Bỏ nháp hoặc gửi xong thì xoá.
- **Soạn tin đính chính** sau khi thu hồi (233): mang theo `about` của tin vừa thu hồi, nhưng `to: null` thì đổi thành `sentAt` của tin đó. Để nguyên thì khoảng kéo tới lúc gửi đính chính, và một đợt hỏng mới ở giữa bị coi là đã báo.
- `toldAt` sớm hơn `lastAt` của một dòng lặp lại: đã hỏi mà sau đó họ vẫn gặp, nên nói cả hai giờ.
- Nói "đã báo", không nói "đã biết": app chỉ biết tin đã gửi. Ai chưa đọc nằm ở mục Đã gửi.
- Hai admin cùng soạn một lúc thì vẫn gửi trùng được: server không chặn. Trang soạn tin có thể tải lại số liệu ngay trước khi gửi; nếu không thì thu hồi một bản.
- Không có tín hiệu đẩy: quay lại trang thì tải lại như hiện nay.
- Câu ở ba trang phải sửa: "Nên báo N người…", "Chưa báo thì nên báo N người…", "Nên hỏi thăm…", "Nên hỏi {tên} đang vướng gì…". Chỗ đặt dòng "đã báo" ở trang Cần xử lý: spec 227, mục Bố cục.
- Dấu đầu menu dùng `severe` từ query số ở menu đã có, không thêm request. Màn hẹp đã có chấm ở nút menu (227).
- Harness: gửi tin thật qua API và chỉnh giờ bằng `/__test__/clock`; sự cố dựng bằng `POST /__test__/errors`. Không cần route harness mới.

## Tác động domain
- Thuật ngữ mới: Việc tin nói tới, Đã báo (`docs/domain/ubiquitous-language.md`).
- Messaging: `StoredMessage.about`, `MessageRepository.aboutSince`; migration `0064-message-about` thêm một cột, tin có sẵn là không có.
- Monitoring: port mới `ToldLog`, composition root cài bằng kho tin nhắn; luật thuần ở `apps/app/src/contexts/monitoring/domain/told.ts`. Không event.
- ADR: thêm mục 9 vào `docs/architecture/adr/0087-member-messages.md`, "Bổ sung 234" vào `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Canvas: https://claude.ai/artifact/RfxDqZQWdCfnQKDfbkEWJe (21 artboard). Chỉ thêm vào màn đã có; mọi câu "chưa báo", "chưa hỏi" giữ nguyên chữ. Dữ liệu mẫu ở canvas có hai chỗ sai, đừng chép: danh sách Đã gửi trống ở `DinhChinh`, chữ "F" ở menu thu gọn.

### Quyết ở GATE 2 (theo quyền uỷ của chiến dịch)
1. Không có nút "Báo lại": muốn nhắn thêm thì vào Nhắn tin. Thu hồi tin thì tự về chưa báo.
2. Dấu ở đầu menu là một hàng có chữ, không phải chấm; có cả ở đầu ngăn kéo màn hẹp.
3. Số "đã báo" không tính người gửi (thay câu "đếm người có `toldAt`" ở mục "Để phần `f` lưu ý"), để bấm "Báo 10 người" xong thấy đúng 10.
4. Thêm "(chưa báo)" cạnh tên trong danh sách khi báo một phần, và "còn lại" trên nút.
5. Trang một người: "Nên hỏi thêm về lỗi…" chỉ hiện khi mã chưa hỏi gặp từ 3 lần.

### Luật chung cho ba trang
- **N** = `recipientsOf` của những người có `toldAt` null. **K** = số người có `toldAt`, trừ người có `toldAt` chính là giờ của tin do họ gửi (người từng gửi tin về đợt trước rồi được báo về đợt sau thì vẫn tính).
- K = 0: chưa báo. K > 0 và N = 0: báo hết. K > 0 và N > 0: báo một phần.
- Giờ là `toldAt` mới nhất; người gửi là của tin có `sentAt` đó. Bảng nguồn gộp `outages[].told` của hệ, lọc trùng theo `messageId`.
- Thiếu `told` hoặc `toldAt` thì coi là chưa báo.

| Dòng "đã báo" khi | Copy |
|---|---|
| Mọi người cùng một giờ | `{tên} đã báo {K} người lúc {giờ}.` |
| Như trên, mình gửi | `Bạn đã báo {K} người lúc {giờ}.` |
| Như trên, `sentBy` null | `Đã báo {K} người lúc {giờ}.` |
| Nhiều giờ khác nhau | `Đã báo {K} người, lần cuối do {tên} gửi lúc {giờ}.` (mình: `do bạn gửi`; null: `lần cuối lúc {giờ}.`) |

| Nút (`secondary`) khi | Copy |
|---|---|
| Chưa báo | giữ `Báo {N} người` |
| Một phần | `Báo {N} người còn lại`, aria-label `Báo {N} người còn lại bị {Hệ} ảnh hưởng`, chỉ điền N người đó |
| Báo hết | không có nút |

### Trang Cần xử lý
Câu chính, mức và số không đổi. Dòng "đã báo" ở cột phải, trên nút và link; màn hẹp thì dưới phần chữ.

| Khi | Câu việc cần làm |
|---|---|
| Chưa báo | giữ nguyên |
| Một phần | câu nguyên nhân (nếu có) + `Còn {N} người chưa được báo, nên báo nốt để họ biết không phải lỗi của mình.` |
| Báo hết, hệ khác AI | câu sẵn có `Thử mở Jira trên máy chạy app. Không vào được thì do Jira hoặc do mạng.` |
| Báo hết, AI | câu sẵn có `Xem nguyên nhân ở trang Lỗi.` |
| Báo hết, nguyên nhân có chỗ sửa riêng | chỉ câu nguyên nhân |

`Không có ai khác để báo.` chỉ hiện khi N = 0 và K = 0.

### Trang Lỗi
Câu chính không đổi. Câu khuyên (`errors-advice`):

| Khi | Copy |
|---|---|
| Chưa báo | giữ `Nên báo {N} người đang bị {Hệ} ảnh hưởng.` |
| Một hệ, báo một phần | `Còn {N} người bị {Hệ} ảnh hưởng chưa được báo.` |
| Nhiều hệ, có hệ báo một phần | `Còn người bị {Jira và AI} ảnh hưởng chưa được báo.` |
| Hệ đã báo hết | không góp câu |
| Còn người chưa hỏi | giữ `Nên hỏi thăm {tên}.`, bỏ người đã có `toldAt` |
| Hết việc, đã từng báo hoặc hỏi, và không hệ nào còn đang báo dở | `Không còn ai cần nhắn ngay.` |
| Chưa từng có việc | giữ `Chưa có ai cần nhắn ngay.` |

- Bảng nguồn: dòng "đã báo" rồi tới nút, ngay dưới "Đang lỗi từ…". Danh sách tên khi báo một phần: `minh-vu (chưa báo)`.
- Câu "Người cần hỏi thăm có ở danh sách trên." mất khi không còn ai cần hỏi.

### Trang Tốc độ
Câu khuyên theo cùng luật và copy với trang Lỗi; báo hết thì câu đó ẩn. Dòng "đã báo" nằm trên nút và link của hệ đó.

### Đã hỏi thăm
| Chỗ | Chưa gặp lại | Sau đó vẫn gặp (`toldAt` < `lastAt`) |
|---|---|---|
| Lỗi, dưới số lần của dòng lặp lại | `Đã hỏi lúc {giờ}.` | `Đã hỏi lúc {giờ}, sau đó vẫn gặp.` |
| Cần xử lý, một người kẹt | `Đã hỏi {tên} lúc {giờ}. Chưa thấy trả lời thì nhắn qua chat.` | `Đã hỏi {tên} lúc {giờ}, sau đó vẫn gặp. Chưa thấy trả lời thì nhắn qua chat.` |
| Trang một người | `{người gửi} đã hỏi {tên} lúc {giờ} về lỗi “{nhãn}”.` | thêm ` Sau đó vẫn gặp, lần cuối lúc {giờ}.` |

- Cần xử lý, nhiều người cùng kẹt: câu chính giữ; dòng phụ thêm `, đã hỏi lúc {giờ}` sau "lần cuối lúc…" của người đó. Dòng về chính mình hoặc tài khoản khoá giữ câu cũ.
- Trang một người: mình gửi thì `Bạn đã hỏi…`; `sentBy` null thì `Đã hỏi {tên} lúc…`. Mỗi mã một câu, lấy tin mới nhất. `Nên hỏi {tên} đang vướng gì` mất khi đã hỏi; còn mã chưa hỏi gặp từ 3 lần thì `Nên hỏi thêm về lỗi “{nhãn}”.`, nháp ưu tiên mã chưa hỏi. Lỗi hệ ngoài lẻ đã hỏi thì bỏ vế "Có thể nhắn … thử lại.". Nút `Soạn tin cho {tên}` luôn giữ.

| Trang một người, lỗi do sự cố | Copy |
|---|---|
| Người này đã được báo | `Đã báo {tên} về lần {Hệ} lỗi này, không cần nhắn riêng.` |
| Người khác đã được báo, người này chưa | `{tên} nằm trong {n} người bị {Hệ} ảnh hưởng, nhưng chưa được báo.` |
| Chưa báo ai | giữ câu cũ |
| Người này là người gửi | bỏ câu |
| Dải sự cố trong bảng, đã báo | `{n} người bị ảnh hưởng. Đã báo {tên} lúc {giờ}.` |

### Form soạn tin
Ô chọn giữa Nội dung và hàng nút, tick sẵn, chỉ có khi nháp mang `about`.

| Loại | Nhãn | Gợi ý |
|---|---|---|
| Sự cố đang diễn ra | `Ghi là đã báo lần {Hệ} lỗi từ 16:20 ngày 30/12` | `Trang Cần xử lý, Lỗi và Tốc độ sẽ thôi nhắc báo những người nhận. Viết chuyện khác thì bỏ chọn.` |
| Sự cố có `to` | `Ghi là đã báo lần {Hệ} lỗi từ 16:20 tới 16:40 ngày 30/12` (khác ngày thì ghi cả hai ngày) | như trên |
| Hỏi thăm | `Ghi là đã hỏi về lỗi “{nhãn}” ở {tool}` | `Trang Cần xử lý và Lỗi sẽ thôi nhắc hỏi những người nhận. Viết chuyện khác thì bỏ chọn.` |

- Tự bỏ chọn (AC-14, user duyệt 2026-12-31): nháp soạn sẵn bị xoá hết, hoặc một lần sửa chỉ giữ lại dưới 1/10 chữ đang có (chọn hết rồi gõ hay dán đè). Chỉ tự bỏ một lần; admin tick lại thì giữ. Tin đính chính không có chữ soạn sẵn nên không áp dụng.
- Bỏ chọn: gửi không kèm `about`, tick lại được. Đổi người hoặc sửa chữ vẫn giữ ô. Gửi xong, bỏ nháp, hoặc điền sẵn không có `about` thì ô mất.
- Đính chính: mang `about` của tin đã thu hồi, tick sẵn, trừ khi nháp đang có chữ; `to: null` thì lấy `sentAt` của tin đó làm `to`. Tin không có `about` thì không có ô.

### Dấu ở đầu menu
- Hàng link icon cờ + `{severe} việc nên làm ngay`, nền `--nav-alert`, chữ `--nav-alert-ink`, tới `/admin/attention`; chỉ khi `severe` > 0. Dưới hàng tên app và chuông, trên ô project, ngoài vùng cuộn nên cửa sổ cao 600px vẫn thấy. Đang ở trang đó thì có `aria-current`.
- Menu thu gọn: ô cờ 36px, chữ ở tooltip và cho trình đọc màn hình. Màn hẹp: giữ chấm ở nút menu (227), thêm hàng này cao 44px ở đầu ngăn kéo.
- Số lấy từ query số ở menu đã có, không thêm request. Lần tải đầu hoặc lần đầu lỗi thì chưa có dấu; tải lại lỗi thì giữ số cũ.

### testid và a11y
- Mới: `attention-told`, `errors-told`, `speed-told`, `errors-repeated-told`, `message-about`, `nav-severe`.
- Tái dùng: `attention-item-todo`, `attention-item-why`, `attention-message`, `errors-advice`, `errors-message`, `errors-people`, `speed-advice`, `speed-message`, `person-errors-advice`, `person-errors-message`, `person-errors-group`, `nav-attention-alert`.
- Trạng thái luôn có chữ, icon `aria-hidden`; ô chọn là `label` thật, gợi ý nối bằng `aria-describedby`; viền focus trên nền hồng dùng `--nav-alert-ink`. State đang tải, lỗi, trống của các trang không đổi.
- CSS mới chỉ có `.told` (Vận hành) và `.severeBox` (Sidebar); còn lại dùng lại lớp có sẵn.

### Làm rõ ở bước 3
- Một người kẹt hai mã, mới hỏi một: trang Lỗi vẫn còn `Nên hỏi thăm {tên}.` cho tới khi mọi dòng lặp lại của họ đều đã hỏi.
- Cần xử lý, một người kẹt: câu "Đã hỏi…" nằm ở `attention-item-todo`. Testid `nav-severe` đặt trên chính thẻ link.
- Danh sách tên: chỉ người còn cần báo mới có "(chưa báo)"; tài khoản khoá và chính mình thì không.

## Hiệu năng
- Cỡ dữ liệu: đọc tin có kèm việc của 7 ngày và người nhận của chúng; vài tin mỗi tuần, mỗi tin tối đa vài chục người.
- Mở màn hoặc bấm nút phát bao nhiêu request: không thêm request nào. Mỗi lần đọc sổ lỗi thêm một truy vấn tin, và một truy vấn người nhận cho mỗi tin có kèm việc.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy.

## Ngoài phạm vi
- Nhận ra tin gõ tay ở trang Nhắn tin là tin về sự cố.
- Ghi dấu cho tin hỏi thăm ở trang Mức sử dụng (Chưa bắt đầu, Lâu không dùng).
- Tự báo khi hệ ngoài hỏng, tự báo khi đã ổn, chặn gửi trùng ở server.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Messaging: `about` ở domain, port, migration 0064, `SendMessage`, route.
2. Monitoring: `ToldLog`, luật ở `domain/told.ts`, ghép vào `readWeek`, `GetPersonErrors`, dòng bị kẹt.
3. Lắp ở `composition-root.ts`, test qua API thật, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-31 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 13 AC, phần b giữ AC-1 – AC-10 |
| 1b Tư vấn | 2026-12-31 | advisor (solution, `general-purpose` theo `solution-advisor.md`): giữ cách khớp theo khoảng giờ và cột JSON; 1 `chặn`, 4 `nên đổi`, 6 `gợi ý`. Quyết: nhận hết. Luật bảng nguồn đổi thành "đợt gần nhất họ gặp, hoặc đợt sau đó"; `told` ở trang một người chỉ còn tin hỏi về lỗi; ba lưu ý phần f viết lại |
| 4 Implement | 2026-12-31 | Orchestrator tự viết (không giao `implementer`): `about` ở Tin nhắn, migration 0064, port `ToldLog`, luật ở `domain/told.ts`. Không route mới, không route harness mới |
| 6 Review phần b | 2026-12-31 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVE: 0 must-fix, 1 should-fix (test chưa khoá đủ bốn hệ ngoài), 4 nit; thử 47 đột biến, 6 còn sống. Đã sửa cả 5 điểm; phần sửa orchestrator tự soát |
| 5 Verify phần b | 2026-12-31 | Tại chỗ: typecheck, unit, khoá e2e, kiểm migration xanh; hai test `github-check` hết giờ khi máy chạy nhiều việc cùng lúc, chạy riêng thì xanh. e2e do CI của PR #60 chạy |
| User duyệt | 2026-12-31 | Giữ nguyên cả 7 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
| 2 Design | 2026-12-31 | Designer dựng canvas https://claude.ai/artifact/RfxDqZQWdCfnQKDfbkEWJe (21 artboard). GATE 2 tự duyệt theo quyền uỷ, xem "Quyết ở GATE 2" |
| 3 Khoá hành vi | 2026-12-31 | `e2e-writer`: 20 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. Không spec cũ nào đổi. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-31 | `implementer`: tin mang việc và ô Ghi là đã báo (`8f677783`), bốn trang (`9526be24`), dấu đầu menu (`72142013`), docs và trần bundle operations 211 → 213 (`7809bbc4`) |
| 3 Khoá lại e2e | 2026-12-31 | Sửa mốc chờ trong helper `openElsewhere`: menu thu gọn không có link trong DOM (192) nên test AC-13 không bao giờ qua. Không bước hay câu nào của AC đổi. Theo quyền uỷ |
| 6 Review phần f | 2026-12-31 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 3 should-fix (trang Lỗi nói hết người trong khi một đợt đã qua còn báo dở; người gửi tin đợt sáng bị loại khỏi số đã báo đợt chiều; 10/33 đột biến còn sống), 5 nit. Nhận 3 should-fix và nit 1, 4, 5; luật K và câu ở trang Lỗi đã sửa trong mục UI |
| 4 Sửa theo review | 2026-12-31 | `implementer`: `d5ce944f` (nhãn key AI chung, dấu tích), `be880b28` (3 should-fix, nit 1, 4, 5) |
| 5b Dùng thử | 2026-12-31 | `user-tester` vai admin thứ hai: xong cả 5 việc, không gửi trùng tin nào. Để user chọn: thay hết nội dung mà ô "Ghi là đã báo" vẫn tick; bảng Đã gửi không nói tin được ghi là gì; Cần xử lý và Lỗi không ghi ai đã hỏi; menu "Lỗi" mở lại trang một người vừa xem (có từ trước); tiêu đề tab không báo việc gấp |
| 6b Có gì mới | 2026-12-31 | `whats-new-writer`: 3 câu; orchestrator thay câu thứ hai vì trùng ý câu đầu |
| 5c Soát màn thật | 2026-12-31 | Designer soát: ĐẠT, 0 phải sửa, 2 nên sửa (gợi ý của ô Ghi là đã báo không thụt dưới nhãn; dấu đầu menu sát ô project), nhận cả 2 ở `6d0f347c`. Chụp lại sau sửa, orchestrator xem, thêm: tên có "(chưa báo)", người chưa được báo, hỏi rồi vẫn gặp, đính chính. Chưa chụp: nhiều hệ cùng lỗi, nhiều người cùng kẹt |
| 6 Review phần f, vòng 2 | 2026-12-31 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 0 should-fix, 4 nit. Đã sửa câu đính chính ở mục UI; để lại 3 nit hiếm gặp |
| 5 Verify phần f | 2026-12-31 | `pnpm verify` trọn một lệnh trên `ad976e1d`: 2158 e2e, 11034 unit, typecheck, khoá, migration, bundle xanh. Trần operations 211 → 213. Sau đó chỉ sửa docs. Đóng story |
| User duyệt thêm | 2026-12-31 | AC-14: bỏ chữ soạn sẵn thì ô "Ghi là đã…" tự bỏ tick. E2e 2 test đỏ trước, khoá lại (`9236002a`), code `0760f991` do orchestrator tự viết. Đề xuất ban đầu chỉ nói "xoá hết chữ"; làm thêm cả chọn hết rồi gõ hay dán đè, vì khi đó ô không lúc nào trống |
| 6 Review phần f, vòng 3 | 2026-12-31 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 1 should-fix (test chưa chặt, đã thêm), 3 nit để lại: hoàn tác sau khi gõ đè thì ô không tự tick lại; dán đè trùng cả câu chào lẫn câu kết, hoặc xoá dần gần hết rồi viết tiếp, thì ô vẫn tick |
| 5 Verify sau AC-14 | 2027-01-01 | Đủ các bước của `pnpm verify`, e2e chia ba phần chạy song song: 2160 e2e (trên `0760f991`, sau đó chỉ thêm test và docs), 11048 unit, typecheck, khoá, migration, bundle xanh |
