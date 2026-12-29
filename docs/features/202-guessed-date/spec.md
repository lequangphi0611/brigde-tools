# 202 — Tin nhắn không nói ngày: tool tự để ngày, đổi ở hộp xác nhận

- Trạng thái: done
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): đầu ra AI, thao tác nháp, dòng nháp (một cột mới); một use case và một route mới
- Cần UI: không. Chỗ đổi ngày nằm ở bảng nháp và hộp xác nhận của 203. Dấu ngày đoán chỉ có ở dữ liệu và API, không hiện trên màn (user 2026-12-29); "đánh dấu" trong các AC dưới đây hiểu như vậy
- Epic: `docs/product/epics/worklog-auto-log.md` (V3 lỗ hổng a, mốc 1). Chiến dịch: `worklog-auto-log`, mục 202b, 202c (backend). 202f đã bỏ; 202 đóng cùng 203f

> **Đổi hướng 2026-12-29 (202c), theo lời user:** "nếu không đề cập thì cứ để ngày hôm nay, không cần check giờ đâu. Khi bấm log work thì có thể thay đổi ngày ở dialog confirm". Bỏ lời báo và nút chuyển, xác nhận ngày trong chat; bỏ luật trước 04:00 (cả ở 095). Số AC giữ nguyên, AC đã bỏ ghi rõ.

## User story
Là người log work vào cuối ngày hoặc sáng hôm sau, khi kể việc mà không nói ngày, tôi muốn tool cứ để vào hôm nay mà không hỏi lại, rồi đổi được ngày ở hộp xác nhận lúc bấm log, để soạn nhanh mà worklog không âm thầm lên sai ngày.

## Hành trình
Vai: member log work (`docs/product/users.md`). Sáng thứ Ba mở "Soạn log", gõ "sửa form đăng nhập SM-1 1h30" mà quên chữ "hôm qua" → dòng vào nháp hôm nay, chat không hỏi gì thêm → bấm "Log lên Jira" → hộp xác nhận ghi rõ hôm nay → chuyển sang hôm qua ngay trong hộp (203) rồi log. Nhớ ra sớm hơn thì gõ "à hôm qua nhé" trong chat.

## Khái niệm
- **Ngày đoán:** ngày của dòng nháp do tool tự để vì người dùng không nói. Lưu ở dòng nháp, không theo hạn 7 ngày của chat. Không hiện trên màn, không chặn log tay; để dành cho tự log theo hẹn (205, 206).
- **Trích lời nói ngày** (`dateQuote`): đúng những chữ người dùng gõ mà AI dựa vào để chọn ngày. Code kiểm chữ đó có thật trong lời người dùng, đúng là chữ chỉ ngày và khớp ngày AI chọn; AI không tự khai "ngày này rõ ràng".

## Acceptance criteria

```gherkin
Background:
  Given hôm nay là thứ Ba 29/12/2026, giờ Việt Nam
  And mai dùng được Worklog Assistant, đã có key AI

Scenario: AC-1 Không nói ngày thì vào hôm nay, không hỏi lại
  Given bảng nháp đang mở hôm nay
  When mai gửi "sửa form SM-1 1h30"
  Then dòng vào nháp 29/12 và được đánh dấu ngày đoán
  And bot không hỏi ngày, dưới câu trả lời không có lời báo hay nút về ngày

Scenario: AC-2 Đang mở bảng ngày khác thì tính tới ngày đó (user chọn "Ngày của bảng", 2026-12-29)
  Given bảng nháp đang mở thứ Sáu 25/12
  When mai gửi "review PR 1h"
  Then dòng vào nháp 25/12, đánh dấu ngày đoán, dù AI trả về ngày khác

Scenario: AC-3 Nói ngày rồi thì là ngày rõ
  When mai gửi "hôm qua sửa form SM-1 1h30"
  Then dòng vào nháp 28/12, không đánh dấu

Scenario: AC-4 AI trích chữ người dùng không gõ thì vẫn là đoán
  When mai gửi "sửa form 1h" và AI trả ngày 28/12 với trích lời "hôm qua"
  Then dòng ở 28/12 (ngày AI chọn), đánh dấu ngày đoán
  And chữ nói ngày trong tin gửi từ hôm trước, hay của một việc khác đã kể xong, cũng không được tính
  And trích "hôm qua" mà AI đổi ra sai ngày cũng là đoán

Scenario: AC-5 Chuyển ngày
  Given dòng của AC-1
  When mai chuyển dòng đó sang 28/12 (ở bảng nháp hoặc hộp xác nhận, 203)
  Then dòng sang cuối nháp 28/12 và hết đánh dấu

Scenario: AC-6 (đã bỏ 2026-12-29) Bấm xác nhận đúng ngày ở lời báo trong chat

Scenario: AC-7 Trả lời bằng chat
  Given dòng của AC-1 còn đánh dấu
  When mai gửi "à hôm qua nhé"
  Then dòng sang 28/12 và hết đánh dấu

Scenario: AC-8 Sửa thứ khác không đổi ngày và không đổi dấu
  Given dòng ngày đoán ở 29/12
  When mai nhờ bot sửa giờ, hoặc sửa tay mô tả trên bảng rồi Lưu
  Then dòng vẫn ở 29/12 và vẫn đánh dấu

Scenario: AC-9 Không xét giờ
  Given bây giờ là 01:30 ngày 29/12
  Then "hôm nay" là 29/12, "hôm qua" là 28/12 theo lịch, và đều là ngày rõ
  And không nói ngày thì vẫn như AC-1, AC-2; bot không hỏi lại ngày

Scenario: AC-10 Chuyển khi nháp đã đổi
  Given một dòng vừa bị xoá, log lên Jira hoặc chuyển ngày ở tab khác
  When mai chuyển ngày dòng đó
  Then không dòng nào đổi, tool báo nháp đã thay đổi

Scenario: AC-11 Giới hạn khi chuyển
  Then ngày đích sau hôm nay, ngày đích quá 30 dòng, hay đang log lên Jira đều bị từ chối và không dòng nào đổi
  And không ai chuyển được dòng của người khác

Scenario: AC-12 (đã bỏ 2026-12-29) Ngày gợi ý trên nút của lời báo

Scenario: AC-13 Dữ liệu cũ
  Then dòng nháp có từ trước bản này không bị đánh dấu và đọc bình thường

Scenario: AC-14 Chỉ nói buổi thì chưa phải nói ngày
  When mai gửi "sáng sửa form 1h30, chiều review PR 30p"
  Then cả hai dòng vào ngày của bảng và đánh dấu ngày đoán
  And "mấy hôm nay sửa form 8h" cũng là ngày đoán
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-5, AC-7 | unit; e2e cùng 203f | `application/send-chat-message.test.ts`, `application/move-draft-entries.test.ts`; `e2e/specs/203-move-draft-day.spec.ts` |
| AC-3, AC-4, AC-8, AC-9, AC-14 | unit | `domain/day-words.test.ts`, `domain/date-guess.test.ts`, `domain/draft-prompt.test.ts`, `application/send-chat-message.test.ts`, `application/save-draft-day.test.ts` |
| AC-10, AC-11 | unit; AC-10 thêm e2e của 203f | `domain/draft-move.test.ts`, `application/move-draft-entries.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-13 | unit | `infrastructure/sqlite-draft-repository.test.ts` |

AI có làm theo prompt hay không (không hỏi ngày, trích đúng chữ) chỉ biết khi dùng thật; unit chỉ khoá chữ của prompt.

## Quyết định thiết kế
- **D-1 Ai quyết "ngày rõ ràng".** Schema AI thêm `entry.dateQuote` (chữ trích hoặc `null`). Code chỉ coi ngày là rõ khi chữ đó: (1) có thật trong tin đang gửi, hoặc trong tin cùng ngày mà bot vừa hỏi lại; (2) là chữ chỉ **một** ngày mà code nhận ra (`day-words.ts`: hôm nay, hôm qua, buổi kèm "nay"/"qua", thứ, dd/mm, "ngày 28"), xét trên tin gốc nên "mấy hôm nay", "từ thứ 2 đến giờ", "hôm qua và hôm nay" không tính dù AI trích thiếu; (3) khớp ngày AI chọn, và là ngày gần đây nếu người dùng không nói năm. So không phân biệt hoa thường và dấu. "Hôm nay", "hôm qua" theo lịch của ngày gửi tin, không xét giờ (AC-9).
- **D-2 Ngày cuối cùng của một thao tác** (`resolveDraftDates`, thuần):

  | Thao tác | Trích đạt cả ba điều của D-1 | `dateQuote: null` | Trích không đạt, hoặc thiếu khoá |
  |---|---|---|---|
  | `add` | ngày AI, rõ | **ngày của bảng**, đoán | ngày AI, đoán |
  | `update` | ngày AI, rõ | dòng ngày rõ: giữ nguyên; dòng đang đoán: như cột bên phải | trùng ngày cũ: giữ dấu cũ; khác: ngày AI, đoán |

- **D-3 Lưu ở dòng nháp:** cột `date_guessed` (migration 0053, mặc định 0). Dòng cũ coi là rõ (AC-13): không biết nguồn ngày của chúng.
- **D-4 (thay 2026-12-29) Không có lời báo trong chat.** Bảng trong chat đã ghi ngày của từng dòng; AI được dặn không hỏi và không nhắc ngày tự để. Chỗ thấy và sửa là hộp xác nhận (203).
- **D-5 Một route chuyển ngày**, tất cả hoặc không; 203 dùng cho bảng nháp và hộp xác nhận. `toDate` = `fromDate` chỉ xoá dấu; hiện chưa màn nào dùng, giữ hay bỏ tuỳ việc 205/206 có cần xác nhận ngày không.
- **D-6** `recentMessages` trong prompt thêm `date` (ngày gửi), vì "hôm qua" trong tin hôm trước không phải hôm qua của bây giờ. `drafts` thêm `dateGuessed`; tin AI thêm `assumedDayEntryIds` = các dòng lượt đó đã thêm (lấy từ bảng trong chat đã lưu) mà vẫn còn ngày đoán, để AI hiểu "à hôm qua nhé" nói về dòng nào. Giờ của tin người dùng là lúc gửi, không phải lúc AI trả lời xong.

## Hợp đồng API
**Dòng nháp** (`GET /drafts`, `PUT /drafts/:date`): thêm khoá `dateGuessed: true` **chỉ khi** đang đoán; vắng = rõ. Thân `PUT` không đổi, không gửi khoá này; Lưu giữ nguyên dấu.

**Tin chat** (`GET /chat`, `POST /chat/messages`): không đổi so với trước 202.

**`POST /api/worklog-assistant/drafts/move`** (`self`), thân strict `{ fromDate, toDate, entryIds }`, `entryIds` 1–30 số, không lặp:

| Status | Thân | Khi |
|---|---|---|
| 200 | `{ changed, changedDates }` | Xong. `toDate` = `fromDate` với dòng đã rõ sẵn: `changed: false`, `changedDates: []` |
| 400 | `{ error: "invalid_input" }` | Thân sai |
| 400 | `{ error: "invalid_date" }` | Ngày sai dạng hoặc sau hôm nay |
| 409 | `{ error: "draft_changed" }` | Có dòng không còn ở `fromDate` |
| 409 | `{ error: "batch_in_progress" }` | Đang log lên Jira |
| 422 | `{ error: "too_many_entries", date, max }` | Ngày đích quá 30 dòng |

"Điều web phải lo" ở spec 203 (`docs/features/203-move-draft-day/spec.md`).

**E2e:** bước AI giả không khai `dateQuote` được app fake coi như người dùng đã nói ngày, nên e2e đã khoá không phải đổi. Muốn có dòng ngày đoán thì ghi `dateQuote: null` trong `entry`; muốn ngày rõ thì ghi chữ chỉ ngày có trong tin và đúng ngày.

## Tác động domain
- Thuật ngữ mới: Ngày đoán, Trích lời nói ngày, Chuyển ngày dòng nháp (`ubiquitous-language.md`).
- `DraftEntry.dateGuessed`; `DraftOperation` mang ngày đã chốt. Không event, không port mới.
- ADR-0046 "Bổ sung 202". Luật "trước 04:00 thiếu ngày thì hỏi lại" của 095 bị thay.

## UI (nếu có)
Không có màn riêng. Xem 203.

## Hiệu năng
- Cỡ dữ liệu thật và trần: ≤ 30 dòng mỗi ngày, ≤ 30 dòng mỗi lần chuyển; một cột số nguyên mỗi dòng nháp.
- Mở màn hoặc bấm nút: mở trang không thêm request hay truy vấn; chuyển ngày một request, không gọi Jira, không gọi AI.
- Gọi AI: vẫn một lần mỗi lượt; đầu vào thêm vài câu trong system prompt và một khoá ngắn mỗi tin, mỗi dòng nháp; đầu ra thêm một chuỗi ngắn mỗi dòng. Độ trễ thật: chưa đo.
- Chờ quá 1 giây: chỉ lượt chat, như hiện tại.

## Ngoài phạm vi
- Đổi ngày ở bảng nháp và hộp xác nhận: 203.
- Dòng ngày đoán có được tự log theo hẹn không: **chưa chốt**, hỏi user lúc duyệt design 205. Lúc tự log không có hộp xác nhận để đổi ngày.
- "Thứ 6" không nói tuần nào: code chỉ kiểm đúng thứ và trong 14 ngày gần nhất.

## Kế hoạch implement
1. (202b) Domain `day-words.ts`, `date-guess.ts`, `draft-move.ts`; migration 0053; `MoveDraftEntries`, route, harness.
2. (202c) Bỏ `dateGuesses`, ngày gợi ý, luật 04:00 khỏi domain, prompt, payload tin AI, `SendChatMessage`, `GetChat`.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet tự soạn spec, không qua agent `analyst`. GATE 1 tự duyệt theo quyền uỷ của campaign |
| 202b-4 Implement | 2026-12-29 | Phiên duet tự viết, không qua agent `implementer` |
| 202b-6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — 1 must-fix (thiếu dòng trong bảng route), 2 should-fix (nửa đêm, chữ nào cũng thành ngày rõ); đã sửa cả ba và ba nit |
| 202b-6 Review vòng 2 | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — 1 must-fix (khoảng nhiều ngày bị coi là một ngày), 4 should-fix (năm và tháng, trích thiếu, hỏi lại qua 04:00, id đã xoá trong prompt); đã sửa cả, kèm ca test cho từng chỗ |
| advisor (`review`) | 2026-12-29 | Không `chặn`. Làm ngay: chỉ nói buổi là đoán, trước 04:00, luật prompt cho nhiều việc nhiều ngày, dòng đoán theo ngày AI, kiểm ngày AI khớp chữ. Để sau: đếm số dòng đoán trong dòng log `TURN`, lưu chữ trích trong `aiOrigin` |
| 202b-5 Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy** (phiên duet không có Chromium), 202f chạy `pnpm verify` trước khi làm |
| 202c Đổi hướng | 2026-12-29 | User: không nói ngày thì để hôm nay, không xét giờ, đổi ngày ở hộp xác nhận. Phiên duet sửa spec và code; bỏ mục 202f |
| 202c Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVE, 0 must-fix, 3 should-fix (hai chỗ tài liệu còn hướng cũ, câu prompt về dòng cần đổi ngày), 5 nit; đã sửa, trừ tin chat của bản 202b thử (ghi ở file campaign). Phần sửa chưa review lại |
| 202c Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy**, model thật chưa thử |
| User duyệt điểm tự chốt | 2026-12-29 | "Duyệt cả 12": chỉ nói buổi vẫn là chưa nói ngày. Còn mở: dòng ngày đoán có được tự log không, hỏi ở design 205 |
| Đóng cùng 203f | 2026-12-29 | E2e AC-1, 2, 5, 7, 10 ở `e2e/specs/203-move-draft-day.spec.ts`; `pnpm verify` xanh. Model thật chưa thử (việc user làm tay ở file campaign) |
| 6 Review | 2026-12-29 | Độc lập: agent `reviewer` cho phần web cùng 203f, `general-purpose` cho backend (các dòng trên) — không còn must-fix |
| 6b Có gì mới | 2026-12-29 | Có note, agent `whats-new-writer` |
