# 202 — Tin nhắn thiếu ngày: nói rõ ngày đang đoán, đổi bằng một lần bấm

- Trạng thái: in-progress
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): đầu ra AI, thao tác nháp, dòng nháp (một cột mới), payload tin chat; một use case và một route mới
- Cần UI: có (phần `f`, phiên Claude Code; mục UI để trống)
- Epic: `docs/product/epics/worklog-auto-log.md` (V3 lỗ hổng a, mốc 1). Chiến dịch: `worklog-auto-log`, mục 202b (backend) và 202f

## User story
Là người log work vào cuối ngày hoặc sáng hôm sau, khi kể việc mà quên nói ngày, tôi muốn tool nói rõ nó đang để vào ngày nào và cho đổi bằng một lần bấm, để worklog không âm thầm vào sai ngày.

## Hành trình
Vai: member log work (`docs/product/users.md`). Sáng thứ Ba mở "Soạn log", gõ "sửa form đăng nhập SM-1 1h30" mà quên chữ "hôm qua" → dòng vào nháp hôm nay, dưới câu trả lời có lời báo "đang để hôm nay" cùng nút chuyển sang hôm qua → bấm một lần → dòng sang hôm qua, lời báo hết. Đúng là hôm nay thì bấm xác nhận, hoặc cứ để đó: dòng vẫn log tay được, chỉ là không tự log (206). Lỗi (dòng vừa bị đổi ở tab khác): giữ nguyên nháp, đọc lại và hiện lời báo đúng với hiện tại.

## Khái niệm
- **Ngày đoán:** ngày của dòng nháp do tool tự chọn vì người dùng không nói, và chưa ai xác nhận. Lưu ở dòng nháp, không theo hạn 7 ngày của chat.
- **Trích lời nói ngày** (`dateQuote`): đúng những chữ người dùng gõ mà AI dựa vào để chọn ngày. Code kiểm chữ đó có thật trong lời người dùng, đúng là chữ chỉ ngày và khớp ngày AI chọn; AI không tự khai "ngày này rõ ràng".

## Acceptance criteria

```gherkin
Background:
  Given hôm nay là thứ Ba 29/12/2026, giờ Việt Nam, sau 04:00
  And mai dùng được Worklog Assistant, đã có key AI

Scenario: AC-1 Không nói ngày thì vào ngày của bảng và nói rõ là đoán
  Given bảng nháp đang mở hôm nay
  When mai gửi "sửa form SM-1 1h30"
  Then dòng vào nháp 29/12 và được đánh dấu ngày đoán
  And dưới câu trả lời của bot có lời báo ngày đang đoán là hôm nay 29/12, kèm nút chuyển sang thứ Hai 28/12

Scenario: AC-2 Đang mở bảng ngày khác thì tính tới ngày đó
  Given bảng nháp đang mở thứ Sáu 25/12
  When mai gửi "review PR 1h"
  Then dòng vào nháp 25/12, đánh dấu ngày đoán, dù AI trả về ngày khác
  And nút chuyển trỏ tới hôm nay 29/12

Scenario: AC-3 Nói ngày rồi thì không báo đoán
  When mai gửi "hôm qua sửa form SM-1 1h30"
  Then dòng vào nháp 28/12, không đánh dấu, không có lời báo

Scenario: AC-4 AI trích chữ người dùng không gõ thì vẫn là đoán
  When mai gửi "sửa form 1h" và AI trả ngày 28/12 với trích lời "hôm qua"
  Then dòng ở 28/12 (ngày AI chọn), đánh dấu ngày đoán, có lời báo
  And chữ nói ngày trong tin gửi từ hôm trước, hay của một việc khác đã kể xong, cũng không được tính
  And trích "hôm qua" mà AI đổi ra sai ngày cũng là đoán

Scenario: AC-5 Bấm chuyển ngày
  Given lời báo của AC-1
  When mai bấm chuyển sang 28/12
  Then mọi dòng còn đoán của lời báo sang cuối nháp 28/12 và hết đánh dấu
  And mở lại trang, lời báo không còn hỏi

Scenario: AC-6 Bấm xác nhận đúng ngày
  Given lời báo của AC-1
  When mai xác nhận đúng là hôm nay
  Then dòng ở nguyên 29/12, hết đánh dấu, lời báo không còn hỏi

Scenario: AC-7 Trả lời bằng chat
  Given dòng của AC-1 còn đánh dấu
  When mai gửi "à hôm qua nhé"
  Then dòng sang 28/12 và hết đánh dấu

Scenario: AC-8 Sửa thứ khác không đổi ngày, không coi là xác nhận
  Given dòng ngày đoán ở 29/12
  When mai nhờ bot sửa giờ, hoặc sửa tay mô tả trên bảng rồi Lưu
  Then dòng vẫn ở 29/12 và vẫn đánh dấu

Scenario: AC-9 Trước 04:00
  Given bây giờ là 01:30, bảng đang mở hôm nay
  When mai kể việc mà không nói ngày
  Then bot hỏi lại ngày, không tự đoán
  But bảng đang mở một ngày khác hôm nay thì dùng ngày đó như AC-2
  And mai nói "hôm nay" hay "hôm qua" thì dòng vẫn là ngày đoán, vì có thể đang tính theo ngày làm việc chưa kết thúc

Scenario: AC-10 Chuyển hoặc xác nhận khi nháp đã đổi
  Given một dòng của lời báo vừa bị xoá, log lên Jira hoặc chuyển ngày ở tab khác
  When mai bấm chuyển hoặc xác nhận
  Then không dòng nào đổi, tool báo nháp đã thay đổi và hiện lại lời báo theo nháp hiện tại

Scenario: AC-11 Giới hạn khi chuyển
  Then ngày đích sau hôm nay, ngày đích quá 30 dòng, hay đang log lên Jira đều bị từ chối và không dòng nào đổi
  And không ai chuyển được dòng của người khác

Scenario: AC-12 Ngày gợi ý trên nút
  Then đang đoán đúng ngày gửi tin → gợi ý ngày làm việc liền trước (bỏ thứ Bảy, Chủ nhật và ngày mai đã đánh dấu nghỉ)
  And đang đoán ngày khác → gợi ý ngày gửi tin
  And gợi ý không đổi khi mở lại vào hôm sau, hay khi AI trả lời sau nửa đêm

Scenario: AC-13 Dữ liệu cũ
  Then dòng nháp và tin chat có từ trước bản này không bị đánh dấu và đọc bình thường

Scenario: AC-14 Chỉ nói buổi thì chưa phải nói ngày
  When mai gửi "sáng sửa form 1h30, chiều review PR 30p"
  Then cả hai dòng vào ngày của bảng và đánh dấu ngày đoán
  And "mấy hôm nay sửa form 8h" cũng là ngày đoán
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-3, AC-5, AC-6, AC-10 | e2e (202f) + unit | `e2e/specs/202-guessed-date.spec.ts`; `application/send-chat-message.test.ts`, `application/move-draft-entries.test.ts` |
| AC-4, AC-7, AC-8, AC-12, AC-14 | unit | `domain/day-words.test.ts`, `domain/date-guess.test.ts`, `domain/worklog-draft.test.ts`, `application/send-chat-message.test.ts` |
| AC-9 | unit; phần hỏi lại chỉ khoá chữ của prompt, AI có làm theo hay không chỉ biết khi dùng thật | `domain/draft-prompt.test.ts`, `application/send-chat-message.test.ts` |
| AC-11 | unit | `domain/draft-move.test.ts`, `application/move-draft-entries.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-13 | unit | `infrastructure/sqlite-draft-repository.test.ts`, `infrastructure/sqlite-chat-repository.test.ts` |

## Quyết định thiết kế
- **D-1 Ai quyết "ngày rõ ràng".** Schema AI thêm `entry.dateQuote` (chữ trích hoặc `null`). Code chỉ coi ngày là rõ khi chữ đó: (1) có thật trong tin đang gửi, hoặc trong tin cùng ngày mà bot vừa hỏi lại; (2) là chữ chỉ **một** ngày mà code nhận ra (`day-words.ts`: hôm nay, hôm qua, buổi kèm "nay"/"qua", thứ, dd/mm, "ngày 28"), xét trên tin gốc nên "mấy hôm nay", "từ thứ 2 đến giờ", "hôm qua và hôm nay" không tính dù AI trích thiếu; (3) khớp ngày AI chọn, và là ngày gần đây nếu người dùng không nói năm. So không phân biệt hoa thường và dấu. Lý do: 206 sẽ tự log dòng "ngày rõ ràng", nên không thể tin lời AI tự nhận. Sai lệch nghiêng về phía hỏi thừa, không phải log nhầm.
- **D-2 Ngày cuối cùng của một thao tác** (`resolveDraftDates`, thuần):

  | Thao tác | Trích đạt cả ba điều của D-1 | `dateQuote: null` | Trích không đạt, hoặc thiếu khoá |
  |---|---|---|---|
  | `add` | ngày AI, rõ | **ngày của bảng**, đoán | ngày AI, đoán |
  | `update` | ngày AI, rõ | dòng ngày rõ: giữ nguyên; dòng đang đoán: như cột bên phải | trùng ngày cũ: giữ dấu cũ; khác: ngày AI, đoán |

- **D-3 Lưu ở dòng nháp:** cột `date_guessed` (migration 0053, mặc định 0). Dòng cũ coi là rõ (AC-13): không biết nguồn ngày của chúng, và tự log mặc định tắt.
- **D-4 Lời báo do code dựng, không phải câu của AI.** Tin AI lưu nhóm dòng vừa bị đoán theo ngày cùng ngày gợi ý; khi đọc, server so với nháp hiện tại để biết dòng nào còn chờ. AI được dặn không nhắc ngày đoán.
- **D-5 Một route chuyển ngày** dùng cho cả chuyển lẫn xác nhận (`toDate` = `fromDate`). Tất cả hoặc không. 203 dùng lại route này cho bảng nháp.
- **D-6** `recentMessages` trong prompt thêm `date` (ngày gửi), vì "hôm qua" trong tin hôm trước không phải hôm qua của bây giờ. `drafts` thêm `dateGuessed`, tin AI thêm `assumedDayEntryIds`, để AI hiểu "à hôm qua nhé" nói về dòng nào. Giờ của tin người dùng giờ là lúc gửi, không phải lúc AI trả lời xong.

## Hợp đồng API (cho 202f)

**Dòng nháp** (`GET /drafts`, `PUT /drafts/:date`): thêm khoá `dateGuessed: true` **chỉ khi** đang đoán; vắng = rõ. Thân `PUT` không đổi, không gửi khoá này; Lưu giữ nguyên dấu.

**Tin AI** (`GET /chat`, `POST /chat/messages`): thêm khoá `dateGuesses` **chỉ khi** lượt đó có dòng bị đoán ngày:

```ts
dateGuesses?: Array<{
  date: string;            // ngày đang đoán
  suggestedDate: string;   // ngày cho nút "Chuyển sang …", luôn khác `date`, không sau hôm nay
  count: number;           // số dòng bị đoán ở lượt đó
  openEntryIds: number[];  // dòng còn chờ: còn ở `date` và còn đoán; [] = xong, không hỏi nữa
}>
```
Thường có một nhóm; AI trích sai (AC-4) có thể ra nhiều nhóm, tăng dần theo ngày. Nhãn "hôm nay", "hôm qua" do web tính từ `today` của server.

**`POST /api/worklog-assistant/drafts/move`** (`self`), thân strict `{ fromDate, toDate, entryIds }`, `entryIds` 1–30 số, không lặp:

| Status | Thân | Khi |
|---|---|---|
| 200 | `{ changed, changedDates }` | Xong. Xác nhận dòng đã rõ sẵn: `changed: false`, `changedDates: []` |
| 400 | `{ error: "invalid_input" }` | Thân sai |
| 400 | `{ error: "invalid_date" }` | Ngày sai dạng hoặc sau hôm nay |
| 409 | `{ error: "draft_changed" }` | Có dòng không còn ở `fromDate` |
| 409 | `{ error: "batch_in_progress" }` | Đang log lên Jira |
| 422 | `{ error: "too_many_entries", date, max }` | Ngày đích quá 30 dòng |

Điều web phải lo:
- Sau 200 hoặc `draft_changed`: đọc lại `GET /chat` và nháp của các ngày liên quan.
- Mỗi ngày đổi tăng phiên bản. Bảng đang có thay đổi chưa lưu thì khoá nút như đang khoá ô gửi chat (`worklog-chat-blocked`), nếu không lần Lưu sau sẽ `version_conflict`.
- Sau khi chuyển, bảng nên nhảy tới ngày đích.

**Chữ của lời báo:** tránh "Bạn không nói ngày", vì có ca người dùng có nói mà code không chắc (AC-4, AC-9). Nên theo kiểu "Mình đang để hôm nay 29/12, đúng chưa?".

**E2e:** bước AI giả không khai `dateQuote` được app fake coi như người dùng đã nói ngày, nên e2e đã khoá không phải đổi. Muốn thử ngày đoán thì ghi `dateQuote: null` trong `entry`; thử ngày rõ thì ghi chữ chỉ ngày có trong tin và đúng ngày.

## Tác động domain
- Thuật ngữ mới: Ngày đoán, Trích lời nói ngày, Chuyển ngày dòng nháp (`ubiquitous-language.md`).
- `DraftEntry.dateGuessed`; `DraftOperation` mang ngày đã chốt. Không event, không port mới.
- ADR-0046 "Bổ sung 202".

## UI (nếu có)
Để trống, 202f làm.

## Hiệu năng
- Cỡ dữ liệu thật và trần: ≤ 30 dòng mỗi ngày, ≤ 30 dòng mỗi lần chuyển; một cột số nguyên mỗi dòng nháp.
- Mở màn hoặc bấm nút: mở trang không thêm request; bấm chuyển một request, không gọi Jira, không gọi AI. `GET /chat` đọc thêm nháp của các ngày có lời báo (SQLite, theo khoá người và ngày).
- Gọi AI: vẫn một lần mỗi lượt; đầu vào thêm vài câu trong system prompt và một khoá ngắn mỗi tin, mỗi dòng nháp; đầu ra thêm một chuỗi ngắn mỗi dòng. Độ trễ thật: chưa đo.
- Chờ quá 1 giây: chỉ lượt chat, như hiện tại.

## Ngoài phạm vi
- Chuyển dòng có ngày rõ ở bảng nháp, chuyển cả ngày, hộp xác nhận: 203 (dùng route ở trên).
- Dòng ngày đoán không được tự log: 206 (chỉ cần đọc `dateGuessed`).
- Trả lời "đúng rồi" trong chat không tính là xác nhận (bot được dặn hỏi lại ngày); xác nhận bằng nút.
- "Thứ 6" không nói tuần nào: code chỉ kiểm đúng thứ và trong 14 ngày gần nhất.

## Kế hoạch implement
1. Domain: `day-words.ts` (chữ chỉ ngày), `date-guess.ts` (kiểm trích lời, chốt ngày, ngày gợi ý, nhóm đoán), `draft-ai-output.ts`, `draft-operation.ts`, `worklog-draft.ts`, `draft-move.ts`, `draft-prompt.ts`.
2. Migration 0053, hai repository.
3. Application: `SendChatMessage`, `GetChat`, `MoveDraftEntries`; view.
4. Route, composition root, harness.
5. (202f) design, e2e, web.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet tự soạn spec, không qua agent `analyst`. GATE 1 tự duyệt theo quyền uỷ của campaign |
| 202b-4 Implement | 2026-12-29 | Phiên duet tự viết, không qua agent `implementer` |
| 202b-6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — 1 must-fix (thiếu dòng trong bảng route), 2 should-fix (nửa đêm, chữ nào cũng thành ngày rõ); đã sửa cả ba và ba nit |
| 202b-6 Review vòng 2 | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — 1 must-fix (khoảng nhiều ngày bị coi là một ngày), 4 should-fix (năm và tháng, trích thiếu, hỏi lại qua 04:00, id đã xoá trong prompt); đã sửa cả, kèm ca test cho từng chỗ |
| advisor (`review`) | 2026-12-29 | Không `chặn`. Làm ngay: chỉ nói buổi là đoán, trước 04:00, luật prompt cho nhiều việc nhiều ngày, dòng đoán theo ngày AI, kiểm ngày AI khớp chữ. Để sau: đếm số dòng đoán trong dòng log `TURN`, lưu chữ trích trong `aiOrigin` |
| 202b-5 Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy** (phiên duet không có Chromium), 202f chạy `pnpm verify` trước khi làm |
