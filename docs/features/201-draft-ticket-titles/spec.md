# 201 — Bảng nháp hiện title ticket, dòng cùng ticket đứng thành nhóm

- Trạng thái: in-progress
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): một use case và một route chỉ đọc mới; nhóm dòng là việc của web
- Cần UI: có (phần `f`, phiên Claude Code; mục UI bên dưới)
- Epic: `docs/product/epics/worklog-auto-log.md` (V2, mốc 1). Chiến dịch: `worklog-auto-log`, mục 201b (backend) và 201f

## User story
Là người soát nháp trước khi log work, tôi muốn thấy title của từng ticket và các dòng cùng ticket đứng cạnh nhau với tổng giờ, để nhận ra dòng gắn sai ticket hay bị kể hai lần trước khi nó lên Jira.

## Hành trình
Vai: member log work (`docs/product/users.md`). Cuối ngày mở "Soạn log" → bảng nháp hiện ngay với mã ticket như hiện nay → title lần lượt hiện cạnh mã → ba dòng SM-1 đứng thành một nhóm "SM-1 · Sửa form đăng nhập · 3h" → thấy một dòng nằm dưới title lạ, sửa mã rồi Lưu. Lỗi (Jira chậm hoặc hỏng): bảng vẫn soạn, lưu, log được; chỗ title nói chưa đọc được.

## Acceptance criteria

```gherkin
Background:
  Given mai dùng được Worklog Assistant, đã kết nối Jira
  And Jira có SM-1 "Sửa form đăng nhập" và SM-2 "Họp tuần"
  And nháp hôm nay của mai theo thứ tự: A (SM-1, 1h), B (SM-2, 30m), C (SM-1, 2h), D (chưa có ticket, 15m)

Scenario: AC-1 Thấy title của ticket
  When mai mở bảng nháp hôm nay
  Then cạnh SM-1 có "Sửa form đăng nhập", cạnh SM-2 có "Họp tuần"
  And mỗi ticket chỉ đọc một lần dù có nhiều dòng

Scenario: AC-2 Dòng cùng ticket đứng thành một nhóm
  When mai mở bảng nháp hôm nay
  Then thứ tự trên bảng là A, C (nhóm SM-1, tổng 3h), rồi B, rồi D
  And số dòng vẫn theo thứ tự đã lưu: A là dòng 1, C là dòng 3, B là dòng 2, D là dòng 4
  And log lên Jira vẫn ra hai worklog SM-1 riêng, 1h và 2h, đúng mô tả từng dòng

Scenario: AC-3 Bảng không chờ Jira
  Given Jira trả lời chậm
  When mai mở bảng nháp
  Then các dòng, nút Lưu và nút log dùng được ngay, trước khi có title nào

Scenario: AC-4 Ticket không xem được
  Given nháp có dòng gắn XX-9 (Jira trả 404) và dòng gắn SM-3 (Jira trả 403)
  Then cạnh XX-9 nói không tìm thấy hoặc không có quyền xem, cạnh SM-3 nói Jira từ chối cho xem
  And title của các ticket khác vẫn hiện, không dòng nào bị khoá

Scenario: AC-5 Jira hỏng giữa chừng
  Given Jira đọc được SM-1 rồi lỗi
  Then title SM-1 vẫn hiện; các ticket còn lại nói chưa đọc được, không nói là không tồn tại
  And mai đọc lại được mà không phải tải lại trang
  And vẫn sửa, lưu và mở hộp log được

Scenario: AC-6 Chưa kết nối Jira, hoặc token cần nhập lại
  Then bảng nháp vẫn soạn và lưu được, chỉ có mã ticket; không thêm một thông báo kết nối thứ hai cạnh thông báo của khối "Đã log"

Scenario: AC-7 Chỉ là cách hiển thị
  Then đọc title cho bảng nháp không ghi gì vào nháp hay Jira, và không đưa title đó vào lượt chat với AI
  And xem nhóm rồi Lưu mà không sửa gì thì nháp không đổi, thứ tự đã lưu vẫn là A, B, C, D

Scenario: AC-8 Không lộ dữ liệu
  Then title chỉ tới chính người có quyền xem ticket đó trên Jira, đọc bằng kết nối của họ
  And log của app không có mã ticket, title, địa chỉ Jira hay token

Scenario: AC-9 Đang sửa mã ticket
  When mai gõ lại mã ticket của dòng B
  Then trong lúc gõ dòng không nhảy chỗ và không đọc Jira; title cũ không còn đứng cạnh mã mới
  And Lưu xong thì dòng về nhóm mới và title mới được đọc
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-4, AC-5, AC-6 | e2e (201f) + unit | `e2e/specs/201-draft-ticket-titles.spec.ts`; `application/read-ticket-titles.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-2, AC-3, AC-9 | e2e (201f) + unit web | như trên |
| AC-7 | e2e (201f) + unit | như trên; luật L17 ở `apps/app/src/architecture.test.ts` |
| AC-8 | unit | `application/read-ticket-titles.test.ts`, `application/jira-line.test.ts` |

## Quyết định thiết kế
- **D-1 Route riêng, gọi sau khi bảng đã hiện.** `GET /drafts` chỉ đọc DB và được web tải lại mỗi khi focus và sau lượt chat; gắn title vào đó thì mỗi lần như vậy bảng phải chờ Jira, và Jira hỏng là mất bảng.
- **D-2 Web gửi khoá ticket, không gửi ngày.** Web chỉ hỏi khoá chưa có kết quả, nên thêm một dòng hay đổi ngày không đọc lại cả bảng. Khoá do trình duyệt gửi không mở thêm quyền: server đọc bằng kết nối Jira của chính người đó, như khi họ lưu dòng ấy rồi mở hộp log.
- **D-3 Đọc tuần tự, trần 30 khoá mỗi lần** (`readIssue` của 096, 10 giây mỗi ticket, hạn tổng 30 giây). 30 bằng số dòng tối đa của một ngày. Vòng đọc dùng chung với 093b (`readIssuesInOrder`).
- **D-4 Giữ kết quả một phần.** Khác hộp log (096 đòi đọc đủ vì sắp ghi): ở đây title chỉ để nhìn, có bao nhiêu hiện bấy nhiêu. Trừ 401: token hỏng nên trả `needs_reentry` và đánh dấu kết nối, như mọi lần đọc khác.
- **D-5 Không lưu title ở server,** cả DB lẫn bộ nhớ: title đổi trên Jira, và quyền xem của từng người khác nhau. Trang giữ trong lúc mở.
- **D-6 Nhóm là cách hiển thị.** Không gộp dòng, không đổi thứ tự đã lưu: thứ tự đó quyết giờ bắt đầu của worklog (`placeStarts`, 192) và là thứ tự AI thấy trong prompt. Vì vậy số dòng trên bảng cũng giữ theo thứ tự đã lưu, dù nhìn không liền nhau: nếu đánh lại theo chỗ đang đứng thì "xoá dòng 2" trong chat dễ xoá nhầm dòng.

Phương án đã loại: gắn title vào `GET /drafts` (D-1); một lần `search` với JQL `key in (…)` (nhanh hơn, nhưng thêm một lời gọi mới vào cổng Jira cho cả hai loại, và theo tài liệu của Atlassian một khoá không tồn tại có thể làm hỏng cả câu JQL: **chưa kiểm trên Jira thật**); đọc song song (nhanh hơn, dồn tải lên Jira công ty, ngược với cách đọc tuần tự của ADR-0044). Nếu dùng thật thấy chậm thì xem lại hai cách sau.

## Hợp đồng API (cho 201f)

**`GET /api/worklog-assistant/ticket-titles?keys=SM-1,SM-2`** (`read`, `Cache-Control: no-store`). `keys`: đúng một lần, 1–30 khoá **chữ hoa, đúng dạng, không lặp**, cách nhau dấu phẩy.

| Status | Thân | Khi |
|---|---|---|
| 200 | `{ tickets: Array<{ key, status, summary }>, stopped }` | Đọc xong, kể cả khi dừng giữa chừng |
| 400 | `{ error: "invalid_input" }` | `keys` thiếu, sai dạng, lặp, quá 30; khoá query lạ |
| 409 | `{ error: "jira_url_not_set" \| "not_connected" \| "needs_reentry" }` | Chưa có địa chỉ Jira, chưa kết nối, token hỏng (kể cả vừa bị Jira từ chối ở lần này) |

- `tickets` đủ mọi khoá đã hỏi, đúng thứ tự hỏi. `status`: `ok` · `not_found` (404: không tồn tại **hoặc** không có quyền xem) · `forbidden` (403) · `unchecked` (chưa đọc được, không phải là không tồn tại).
- `summary: string | null`, khác `null` chỉ khi `ok`. `ok` mà `null`: Jira không trả title dùng được, chỉ hiện mã.
- `stopped`: `null`, hoặc lý do dừng: `{ kind: "unreachable", reason }` · `{ kind: "http", status }` · `{ kind: "redirect" }` · `{ kind: "not_jira" }`, cùng bảng câu với kiểm ticket bộ rule (093b).

Điều web phải lo:
- **Khoá để hỏi:** `logTicket` khác `null` của các dòng **đã lưu** trong ngày (server đã viết hoa và kiểm dạng), bỏ trùng, bỏ khoá đã có **kết quả**. `ok` (kể cả `summary: null`), `not_found`, `forbidden` đều là đã có kết quả; chỉ `unchecked` là chưa. Hỏi lại mọi khoá không có title mỗi lần dựng bảng sẽ thành vòng lặp. Không lấy từ ô đang gõ.
- **Sau Lưu:** hỏi theo nháp trong response của `PUT` (web không tải lại `GET /drafts` lúc đó).
- **Title có sẵn không cần hỏi:** khối "Đã log trên Jira" cùng trang (`GET /worklogs`, `issueSummary`) và hộp log (`GET /log-batch/preview`), khi `issueSummary` khác `null`. Không chờ khối "Đã log" đọc xong mới hỏi: khối đó có thể mất tới 30 giây.
- **Giữ kết quả trong lúc trang mở.** `unchecked` hỏi lại khi người dùng bấm đọc lại, mở lại ngày hoặc Lưu; `not_found`, `forbidden` chỉ hỏi lại khi bấm đọc lại. Bỏ hết khi đổi người đăng nhập, đổi kết nối hay loại Jira. Query đắt nên để tắt theo `apps/app/web/CLAUDE.md`, không để focus hay luồng đẩy tự đọc lại.
- **Nhiều ticket thì chờ lâu:** 30 ticket đọc tuần tự có thể mất nhiều giây. Gửi từng nhóm khoảng 5 khoá, hết nhóm này tới nhóm kia, thì title hiện dần. Nhóm nào có `stopped`, trả 409 hay không có response thì thôi các nhóm sau; title đã có vẫn giữ.
- **409:** thường khối "Đã log" đã hiện thông báo kết nối nên không báo thêm (AC-6). Riêng `needs_reentry` mà khối đó đang hiện dữ liệu (token hỏng đúng giữa hai lần đọc) thì đọc lại khối đó để thông báo hiện ra.
- **Đổi ngày hay rời trang:** huỷ request, server dừng đọc.
- **Nhóm:** theo `logTicket` đã lưu, nhóm đứng ở chỗ dòng đầu tiên của nó, trong nhóm giữ thứ tự cũ; dòng chưa có ticket thành một nhóm riêng ở cuối. Dòng mới chưa lưu ở cuối bảng.
- **Tổng của nhóm:** tính theo ô đang hiện như dòng Tổng của bảng, không tính dòng thiếu giờ và nói rõ khi có dòng như vậy. Trong lúc một dòng đang được gõ mã khác, đầu nhóm giữ mã và title đã lưu; cách hiện riêng dòng đó do design 201f quyết.
- **Số dòng** ("Dòng N", cả chữ lẫn tên cho trình đọc màn hình) theo thứ tự đã lưu, không theo chỗ đang đứng (AC-2, D-6). Hiện `DraftForm` đánh số theo thứ tự render.
- **Lưu:** thân `PUT /drafts/:date` phải theo thứ tự gốc, không theo thứ tự đang hiện; `entries.<i>` trong lỗi cũng tính theo thứ tự gốc.
- **Ticket log và tham chiếu khác nhau:** dự án kiểu B log nhiều việc vào một ticket, nên title là của ticket log và nhóm lớn là bình thường; đừng tô nhóm nhiều dòng như một lỗi.
- **E2e đã khoá sẽ bị ảnh hưởng:** `e2e/specs/096-log-batch.spec.ts` đếm tuyệt đối số lần đọc ticket ở hai chỗ (`jiraIssueReads()` bằng 2 và bằng 4), nên sẽ đỏ khi bảng tự đọc title. AC-2 của 096 cũng đỏ: dòng SM-404 lên trước dòng chưa có ticket nên `entries.nth(3)` đổi. Hai chỗ bằng 0 trong file đó và thứ tự dòng ở 095 thì không đổi. Quyền khoá lại đã có trong file campaign.
- **Thử "Jira chậm" (AC-3):** chặn route `ticket-titles` ở Playwright; Jira giả không có chế độ treo.

## Tác động domain
- Thuật ngữ mới: Title ticket của nháp (`ubiquitous-language.md`).
- Không event, port, bảng hay migration mới. ADR-0044 "Bổ sung 201".

## UI (nếu có)
Canvas: https://claude.ai/artifact/B8YfkVy3kdA6ZwsSr4aYRY (12 artboard). Chữ trên màn là "tiêu đề", như hộp log và bảng chat. Không thêm token.

**Bố cục**
- Nhóm từ 2 dòng có đầu nhóm một hàng: mã, tiêu đề, "Tổng 3h" căn phải. Trong nhóm bỏ đường kẻ giữa các dòng, kẻ ở cuối nhóm. Không tô nền.
- Nhóm 1 dòng không có đầu nhóm: tiêu đề là một hàng dưới ô ticket, trên mô tả. Nhóm "Chưa có ticket" theo cùng luật. Dòng mới chưa lưu đứng sau cùng, không đầu nhóm, không hàng tiêu đề.
- Hàng tiêu đề giữ chỗ (`min-height` 24px) từ lúc đang đọc để tiêu đề về không đẩy ô đang gõ. Bỏ hàng khi `ok` không có tiêu đề, hoặc khi server trả 409; khối "Đã log" đã báo chưa kết nối thì không dựng hàng "Đang đọc…".
- DOM phẳng: đầu nhóm là anh em của `worklog-board-entry`, giữ `key` của dòng để Lưu xong không mất focus. Hàng tên cột gắn vào dòng hiện đầu tiên. `parentElement` của ô ticket và ô giờ vẫn là `.cell[data-label]` (e2e 192).

**Copy**

| State | Chữ |
|---|---|
| Đang đọc | `Đang đọc tiêu đề…` |
| Có tiêu đề | nguyên văn, một dòng, cắt "…", toàn văn trong tooltip |
| `not_found` | `Không tìm thấy trên Jira hoặc bạn không có quyền xem.` |
| `forbidden` | `Jira từ chối cho bạn xem ticket này.` |
| `unchecked` | `Chưa đọc được tiêu đề.` + nút `Đọc lại` (1 ticket chưa đọc được) / `Đọc lại 2 ticket` (từ 2) |
| `ok` với `summary: null`; 409; chưa kết nối | không chữ, không hàng; tiêu đề đã có vẫn giữ |
| Đang gõ mã khác mã đã lưu, hoặc xoá trống | `Đang đổi từ SM-2. Lưu nháp để cập nhật bảng.` |
| Đầu nhóm không ticket | `Chưa có ticket` |
| Tổng nhóm | `Tổng 3h` (không dòng nào tính được: `Tổng 0h`) |
| Ghi chú nhóm | `Chưa tính 1 dòng thiếu giờ.` / `1 dòng giờ sai` / `1 dòng đang đổi ticket`, nhiều lý do nối bằng dấu phẩy theo thứ tự này |
| Trình đọc màn hình, sau khi bấm Đọc lại | `Đã đọc xong tiêu đề ticket.` / `Vẫn chưa đọc được tiêu đề của 2 ticket.` |

Bấm Đọc lại ở đâu cũng đọc lại mọi ticket `unchecked`, kèm cả `not_found`, `forbidden`. Dòng đang đổi ticket không tính vào tổng nhóm (tổng cả bảng không đổi).

**`data-testid` mới**

| testid | Ở đâu |
|---|---|
| `worklog-board-group` | đầu nhóm: `data-ticket` (rỗng = chưa có ticket), `data-lines`, `data-minutes` (phút được tính) |
| `worklog-board-group-total`, `worklog-board-group-note` | trong đầu nhóm |
| `worklog-board-title` | trong đầu nhóm, hoặc trong dòng khi nhóm 1 dòng: `data-ticket`, `data-status` (`loading`, `ok`, `not_found`, `forbidden`, `unchecked`); không có trong DOM khi chỉ hiện mã |
| `worklog-board-title-text` (+ `-tooltip`) | nút của `TruncatedText` |
| `worklog-board-title-retry` | nút đọc lại |
| `worklog-board-entry-changing` | câu "Đang đổi từ…", `data-from` = mã đã lưu |
| `worklog-board-title-status` | vùng `role="status"` chỉ cho trình đọc màn hình |

**Bàn phím, trình đọc màn hình**
- Ô ticket có `aria-describedby`: lỗi, lý do lần kiểm, rồi tiêu đề (dòng trong nhóm trỏ về đầu nhóm) hoặc câu "Đang đổi từ…". Tên nhóm vẫn "Dòng N" theo số đã lưu. Đầu nhóm không phải heading.
- Tiêu đề tự về thì không đọc lên. Bấm Đọc lại: focus chuyển sang hàng tiêu đề đó (`tabindex="-1"`).

## Hiệu năng
- Cỡ dữ liệu thật và trần: ≤ 30 ticket mỗi lần hỏi, thân Jira ≤ 64 KiB mỗi ticket, chỉ giữ title.
- Mở màn hoặc bấm nút: bảng hiện như cũ, không chờ thêm gì. Sau đó một request đọc title, tối đa một lần gọi Jira cho mỗi ticket chưa biết.
- Gọi AI: không.
- Chờ quá 1 giây: đọc title từ vài ticket trở lên. Độ trễ thật của Jira: chưa đo.

## Ngoài phạm vi
- Gộp nhiều dòng thành một worklog: user đã chọn không gộp (epic, mục 3).
- Title của tham chiếu làm việc, link mở ticket từ bảng nháp, nhóm trong hộp log.
- Cảnh báo ticket không có thật ngay ở bảng như một lỗi chặn: vẫn là việc của hộp log (096).

## Kế hoạch implement
1. `domain/ticket-title.ts`; `readIssuesInOrder` ở `application/jira-issue-check.ts` (093b dùng lại); `application/read-ticket-titles.ts`; dòng log `TICKET_TITLES`; route; composition root; luật L17.
2. (201f) design, e2e, web.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet tự soạn spec, không qua agent `analyst`. GATE 1 tự duyệt theo quyền uỷ của campaign |
| 201b-4 Implement | 2026-12-29 | Phiên duet tự viết, không qua agent `implementer` |
| 201b-6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — REQUEST CHANGES: code không có must-fix; 1 must-fix ở hợp đồng cho 201f (số dòng khi nhóm lệch với thứ tự AI thấy), 4 should-fix (khoá đã có kết quả, xử lý 409, danh sách e2e bị ảnh hưởng, test truyền signal), 6 nit; đã sửa cả, phần sửa chưa review lại |
| advisor | 2026-12-29 | Bỏ qua: không endpoint Jira, port, migration hay phụ thuộc mới; phương án đã loại ghi ở "Quyết định thiết kế" và ADR-0044 "Bổ sung 201" |
| 201b-5 Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy** (phiên duet không có Chromium), phiên `f` chạy `pnpm verify` trước khi làm |
| User duyệt điểm tự chốt | 2026-12-29 | "Duyệt cả 12": số dòng theo thứ tự đã lưu; title hiện dần, server không lưu; dòng chưa có ticket thành một nhóm cuối bảng |
| 201f-2 Design | 2026-12-29 | Agent `designer`, canvas ở mục UI. GATE 2 orchestrator tự duyệt theo quyền uỷ: dòng đang đổi ticket không tính vào tổng nhóm; thêm câu "Đang đổi từ…"; 096 AC-2 đổi thứ tự dòng nên cũng phải khoá lại |
| 201f-2 Design, xem lại | 2026-12-29 | **GATE 2 mở lại theo user:** "hơi khó phân biệt", "không order được", thêm tiêu đề kiểu này chưa hợp lý. `user-tester` xem ảnh canvas (chưa có app để bấm): không có chỗ cố định cho tiêu đề (trên cụm hay dưới ô ticket), khó thấy cụm bắt đầu và kết thúc ở đâu, số 1, 3, 2, 4 trông như danh sách bị lộn hoặc xếp lại được, tiêu đề dài bị cắt đúng lúc cần đọc. Mục UI ở trên **chưa được duyệt**. Đang chờ user chọn hướng xếp dòng; e2e chưa viết, chưa khoá |
