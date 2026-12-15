# 093b — Bộ rule: kiểm ticket qua Jira sau khi lưu

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: use case mới `CheckRuleTickets` đọc phiên bản bộ rule qua port có sẵn `RuleSetVersionReader`, đọc ticket qua `JiraGateway.readIssue` bằng thông tin đăng nhập lấy qua `JiraCredentials.forUser`; một hàm domain thuần). **Không** đổi Logging Rules (vẫn không gọi Jira, D-1), port `JiraGateway` (không thêm phương thức), adapter `HttpJiraGateway`, harness, migration, `packages/*`. Web: khối kết quả kiểm ticket trên trang bộ rule `/worklog-assistant/rules`
- Cần UI: **có**: khối "Kiểm ticket trên Jira" trên trang bộ rule (tự chạy sau khi lưu có thay đổi, nút kiểm lại, các trạng thái). Mục UI để trống chờ designer (yêu cầu ở D-9)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 093b (M2, cỡ S, phụ thuộc 093, 089: "Bộ rule — kiểm ticket qua Jira khi lưu (tách từ 093, 2026-12-12): đọc từng ticket trong bảng ánh xạ qua `JiraGateway`; không tồn tại / không có quyền xem → cảnh báo, không chặn lưu. Jira trả 404 cho cả hai trường hợp; quyền log là quyền khác (cần kiểm chứng)"). Spec 093 (Phản biện 2, 3; D-8; Câu hỏi 2), 094 (nhiều bộ, `PUT /rules` trả `{ changed, ruleSet }`, `?set=<id>`), 096 (`readIssue` ở `PreviewLogBatch`, 401 → `reportUnauthorized`, trần 30 ticket, hạn tổng 30 giây), 099 (`RuleSetVersionReader`), 100 (bộ được share chỉ đọc với người nhận), 102 (ADR-0047: hai loại Jira sau cùng một cổng). Mặc định của orchestrator (campaign `worklog-usable`, uỷ quyền đầy đủ) ghi ở "Câu hỏi mở".

## User story
Là người dùng Worklog Assistant vừa lưu bộ rule, tôi muốn app đọc thử từng mã ticket trong bảng ánh xạ trên Jira bằng chính kết nối Jira của tôi và cảnh báo ticket nào Jira không cho tôi thấy, để sửa mã gõ nhầm ngay lúc khai báo thay vì tới lúc log (096) mới bị chặn; còn việc lưu bộ rule thì không bao giờ phụ thuộc vào Jira.

## Hiện trạng (dữ kiện, đọc repo 2026-12-15, nhánh `claude/code-run-oxqlbq`, HEAD `3460f3f`)
- **Ticket trong bộ rule** chỉ ở hai trường của dòng ánh xạ: `defaultLogTicket` và `workTypeTickets[].ticket`, đều qua `parseLogTicket` (Logging Rules: trim, chữ hoa, cùng luật `isJiraIssueKey`), nên **luôn là khoá cụ thể**, không bao giờ có chỗ trống. `{số}`/`{tên}` chỉ có trong **mẫu tham chiếu** (`referencePatterns`), là mẫu khớp description chứ không phải ticket. Tiền tố Jira, repo, từ khoá cũng không phải ticket.
- **Worklog đã có đủ nguyên liệu:** `ruleTicketsOf(ruleSet)` (`contexts/worklog/domain/worklog-draft.ts`, 095: ticket mặc định + ticket theo loại việc, chữ hoa, `Set` giữ thứ tự gặp đầu); port `RuleSetVersionReader.of(userId, ruleSetId, version)` (099, chỉ bộ của chính `userId`, kể cả bộ đã xoá mềm; adapter `ruleSetVersionReaderOf` ở `composition-root.ts`); `JiraCredentials.forUser` / `.reportUnauthorized` (089, 096, 102: trả `{ baseUrl, token: JiraAuth }` theo loại Jira, hoặc `jira_url_not_set` / `not_connected` / `needs_reentry`); `JiraGateway.readIssue(baseUrl, auth, key, opts)` (096: một request, không chuyển hướng, không retry, thân ≤ 64 KiB; kết quả `ok` / `not_found` / `forbidden` / `unauthorized` / `redirect` / `http` / `not_jira` / `unreachable`; 102: biến thể Cloud `GET /rest/api/3/issue/{key}?fields=summary` chọn theo `JiraAuth`); `jiraCheckOf` (`preview-log-batch.ts`).
- **096 `PreviewLogBatch`** là chỗ duy nhất trong application gọi `readIssue`: tuần tự, hạn mỗi lần 10 giây (`ISSUE_READ_TIMEOUT_MS`), hạn tổng 30 giây (`ISSUE_CHECK_TIMEOUT_MS`), trần 30 ticket (`MAX_PREVIEW_TICKETS`, domain `log-check.ts`); 404 → `ticket_not_found`, 403 → `ticket_forbidden` (theo ticket, không phải lỗi kết nối); 401 → `reportUnauthorized` + `needs_reentry`; lỗi khác → dừng, `jira_check_failed`; ngoại lệ → `unreachable network`; một dòng `[jira] ISSUE_CHECK`.
- **L17** (`apps/app/src/architecture.test.ts`): `it.each([["addWorklog","log-draft-batch.ts"],["readIssue","preview-log-batch.ts"]])` khoá **đúng một** file application gọi mỗi phương thức, với `credentials.forUser(` và `readIssue(credential.baseUrl, credential.token,`; ngoài application chỉ adapter/fake/contract. Luật 093 "logging-rules (kể cả test) không import `shared/ports/**`, không nhắc `JiraGateway`". ADR-0045 (Quyết định) và `bounded-contexts/logging-rules.md` ghi "Logging Rules dùng `JiraGateway` của tool chỉ khi cần kiểm ticket (093b)".
- **HTTP:** `PUT /rules` (`self`) trả `{ changed, ruleSet: { id, version, savedAt, rows, instruction, … } }`; `GET /log-batch/preview` là tiền lệ route `read` có gọi Jira (và có thể đánh dấu kết nối bị từ chối khi 401). `/rule-sets/:id*` trả `404 not_found` cho bộ không có / của người khác / đã xoá.
- **Harness có sẵn đủ** (096, 102): `POST /__test__/worklog-assistant/jira/issues` `{ token, issues }` (ticket "tồn tại" với token) hoặc `{ token, script: { key, status | redirect | notJira | unreachable } }`; ticket không có trong tập → `not_found`; token không có `myself` → `unauthorized`; Cloud tra theo `apiToken` + email; `GET /jira` đếm `issueReads`. Fake trả `unreachable timeout` khi `signal` đã huỷ.
- **e2e đã khoá liên quan:** 093/094 đếm "không gọi Jira" bằng `calls`, `myselfCalls`, `worklogReads` (không đếm `issueReads`); không spec nào dùng `getByRole("alert"|"status")` hay `toBeFocused` trên trang rule. Trang rule của 093/094/098/100 có `role="status"` (câu đã lưu) và `role="alert"` (lỗi) trong thanh lưu.
- **Web:** trang rule `features/rules/` (`RulesEditor`, `RulesSaveBar`, `use-worklog-rules.ts` `useSaveWorklogRules`, `rules-copy.ts`); loại Jira ở `shared/use-jira-flavor.ts`; copy "chưa kết nối" theo loại đã có mẫu ở `day-copy.ts`, `chat-copy.ts`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 096 vẫn là chốt chặn lúc log (chặn `ticket_not_found`/`ticket_forbidden`); 093b chỉ là cảnh báo sớm lúc khai báo. Không thêm hành vi nào cho 096.
2. **"Kiểm khi lưu" trong cùng request `PUT /rules` là cách sai:** làm lưu chậm tới 30 giây và phụ thuộc Jira, trái "không chặn lưu"; và `PUT /rules` có e2e đã khoá so hình dạng response (`changed`, `ruleSet`). Mặc định: **route kiểm riêng, chỉ đọc**, trang gọi ngay sau lưu 200 (D-4, D-8). Lưu không đổi một byte.
3. **Chỗ đặt use case lệch với chữ của ADR-0045** ("Logging Rules dùng `JiraGateway` … 093b"). Đặt ở Logging Rules thì context đó phải có thông tin đăng nhập Jira (thuộc Worklog: niêm phong, loại Jira, `reportUnauthorized`), tức thêm một port + adapter bắc qua Worklog ở composition root, và nhân đôi luật 401/hạn giờ của 096. Worklog đã có mọi thứ (đọc phiên bản bộ rule của chính chủ, `ruleTicketsOf`, credentials, `readIssue`). Đề xuất: **use case ở Worklog**, Logging Rules **vĩnh viễn** không gọi Jira; sửa ADR-0045 bằng mục "Bổ sung 093b" (D-1, Câu hỏi 1).
4. **Jira không phân biệt "không tồn tại" và "không có quyền xem"** (404 cho cả hai; port 096 đã ghi). Một câu duy nhất "không tìm thấy hoặc bạn không có quyền xem", không bao giờ nói chắc "không tồn tại". Lỗi khác (hết giờ, 5xx, chuyển hướng) → "chưa kiểm được", không bao giờ thành cảnh báo không tồn tại.
5. **403 lệch mặc định orchestrator** ("401/403 → cần nhập lại"). 403 trên `GET issue` không phải "token sai": 096 đã coi 403 là kết quả **theo ticket** (`ticket_forbidden`) và **không** đánh dấu kết nối bị từ chối; đánh dấu "cần nhập lại" vì 403 sẽ bắt người dùng nhập lại token còn tốt. Đề xuất: 401 → cần nhập lại (như 096); 403 → trạng thái riêng của ticket "Jira từ chối cho xem" (D-3, Câu hỏi 4).
6. **Quyền log (Work On Issues) khác quyền xem**: ticket xem được vẫn có thể bị từ chối lúc log. Ngoài phạm vi (không gọi `mypermissions`); khối kết quả nói rõ "xem được", không nói "log được" (D-3, Câu hỏi 5).
7. **Tải Jira:** bộ tối đa 50 dòng × (1 + 20) ticket. Trần **50** ticket khác nhau mỗi lần, đọc tuần tự, hạn tổng 30 giây; phần vượt trần là "chưa kiểm (quá 50)". Không tự kiểm khi chỉ mở trang hay lưu không đổi (D-4, Câu hỏi 3, 6).
8. **Cỡ: S** (không migration, không đổi port/adapter/harness; một use case + một route + một khối web + mở rộng L17). Rủi ro duy nhất làm phình: UI chỉ ra từng chỗ ticket xuất hiện; phần đó tính ở web từ bảng đã lưu (D-9), cắt được (Đường cắt).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Chỗ đặt và luật import
- Use case **`CheckRuleTickets`** ở `contexts/worklog/application/check-rule-tickets.ts`; hàm thuần ở `contexts/worklog/domain/rule-ticket-check.ts`. Deps: `ruleSets: Pick<RuleSetVersionReader, "of">`, `credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized">`, `gateway: Pick<JiraGateway, "readIssue">`, `log`, `elapsedMs?`, `deadlineMs?` (mặc định 30 000, để unit test hạn tổng không phải chờ thật).
- Logging Rules **không đổi**: không import cổng Jira, không nhắc `JiraGateway` (luật L17 của 093 giữ nguyên, chỉ sửa câu chú thích "093 không gọi Jira" thành "Logging Rules không gọi Jira; kiểm ticket ở Worklog (093b)").
- Không event, không bảng, không migration, không port mới, không phương thức cổng mới. Loại Jira (Server/Cloud) chỉ do `JiraAuth` của `JiraCredentials.forUser` quyết định ở adapter (ADR-0047): **không** có nhánh theo loại trong use case, domain hay route.
- ADR-0045 thêm mục **"Bổ sung 093b"** (Proposed): kiểm ticket của bộ rule là việc của Worklog, đọc phiên bản qua `RuleSetVersionReader`; Logging Rules không dùng `JiraGateway` (thay câu ở mục Quyết định).

### D-2. Ticket được kiểm (domain thuần, `rule-ticket-check.ts`)
- `ruleTicketCheckPlan(ruleSet: DraftRuleSet)` → `{ toRead: string[], skipped: string[] }`: lấy `ruleTicketsOf(ruleSet)` (thứ tự: dòng 0..n, trong mỗi dòng ticket mặc định rồi ticket theo loại việc theo thứ tự; trùng lặp giữa dòng/trường chỉ giữ lần đầu); khoá không qua `isJiraIssueKey` (không xảy ra vì Logging Rules kiểm cùng luật, phòng vệ) bị bỏ khỏi `toRead` và báo `unchecked` (không gọi `readIssue`, vì `readIssue` ném với khoá sai). `toRead` = tối đa **`RULE_TICKET_CHECK_MAX = 50`** khoá đầu; phần còn lại vào `skipped`.
- **Không kiểm:** mẫu tham chiếu (kể cả mẫu dạng `ABC-{số}`), tiền tố Jira, repo, từ khoá. Vision GATE 1 (4): không kiểm tham chiếu trên GHES/Jira.
- `ruleTicketStatusOf(read: JiraIssueRead)` → `ok` | `not_found` | `forbidden` | `stop` (mọi `kind` khác, gồm `unauthorized`).

### D-3. Trạng thái của một ticket (gửi trình duyệt)
| `status` | Khi | Nghĩa nói với người dùng |
|---|---|---|
| `ok` | `readIssue` `ok` | Xem được trên Jira (không nói "log được") |
| `not_found` | 404 | **Không tìm thấy trên Jira hoặc bạn không có quyền xem** (một câu, Jira không phân biệt) |
| `forbidden` | 403 | Jira từ chối cho bạn xem ticket này (**lệch mặc định**, Phản biện 5) |
| `unchecked` | ticket bị dừng giữa chừng (lỗi chung, hết hạn tổng, huỷ) hoặc khoá sai dạng | Chưa kiểm được; **không bao giờ** là cảnh báo không tồn tại |
| `skipped` | vượt trần 50 | Chưa kiểm: quá 50 ticket mỗi lần |

Không trả summary, tác giả, URL, host hay bất kỳ phần nào của thân Jira (Câu hỏi 7).

### D-4. Use case `CheckRuleTickets.check(userId, ruleSetId, version, { signal? })`
Thứ tự:
1. `ruleSets.of(userId, ruleSetId, version)`; `null` (không có, của người khác, phiên bản không có) → `not_found`. Không gọi Jira, không đọc credentials. Bộ đã xoá mềm của chính chủ vẫn kiểm được (cùng luật `of` của 099; trang không có lối vào).
2. `ruleTicketCheckPlan`; `toRead` rỗng → `ok` với danh sách (chỉ `skipped`/`unchecked` nếu có, thực tế rỗng), **không** đọc credentials, không gọi Jira, không dòng log.
3. `credentials.forUser(userId)`; không `ok` → `jira_url_not_set` | `not_connected` | `needs_reentry`. Không gọi Jira.
4. Đọc tuần tự (một request đang chạy tại một thời điểm), mỗi lần `timeoutMs` 10 000 (`ISSUE_READ_TIMEOUT_MS` của 096) + `signal` = `AbortSignal.any([deadline(deadlineMs), signal của request])`; đã hết hạn trước một lần đọc → không gọi, dừng với `unreachable timeout`. Ngoại lệ từ cổng → `unreachable network` (thông điệp có thể chứa token/địa chỉ: không đi tiếp).
5. `ok` / `not_found` / `forbidden` → ghi trạng thái, đọc tiếp. Kết quả khác → **dừng**: ticket đó và mọi ticket sau trong `toRead` thành `unchecked`; `stopped` = `jiraCheckOf(kết quả)` (`unreachable` + lý do, `http` + mã, `redirect`, `not_jira`).
6. `unauthorized` (bất kỳ lần nào) → `credentials.reportUnauthorized(credential)` (kết nối thành "cần nhập lại", lý do `jira_rejected` như 096) rồi trả `needs_reentry`; bỏ kết quả một phần.
7. Một dòng log (D-7), rồi trả `{ ruleSetId, version, tickets: [{ key, status }], stopped }`, `tickets` theo thứ tự D-2 (đọc được trước, rồi `skipped`).
- Không ghi DB nào (trừ `reportUnauthorized` ở bước 6), không cache, không lưu kết quả (Câu hỏi 6).

### D-5. Thời điểm chạy (web)
- **Tự chạy** ngay sau `PUT /rules` trả `200` với `changed: true`, cho đúng `(ruleSet.id, ruleSet.version)` vừa trả về.
- `changed: false`, chỉ mở trang, đổi bộ (`?set=`), tải lại, đổi tên/xoá/đặt bộ đang dùng, copy bộ được share (100), xem trước share: **không** tự chạy.
- Nút **"Kiểm ticket trên Jira"** chạy cho phiên bản **đã lưu** của bộ đang xem; vô hiệu khi bộ chưa có phiên bản, khi form có thay đổi chưa lưu (câu gợi ý "Lưu trước rồi kiểm") và khi đang kiểm.
- Kết quả gắn với `(ruleSetId, version)`. Response của lần kiểm cũ về muộn (đã lưu tiếp, đã đổi bộ) bị bỏ; đổi bộ hay tải lại thì khối về trạng thái chưa kiểm. Rời trang / đổi bộ huỷ request đang chạy (signal → server dừng đọc).
- Form có thay đổi sau khi kiểm: khối giữ kết quả, ghi rõ "của phiên bản N đã lưu".

### D-6. Không lưu kết quả, không lộ dữ liệu
- Kết quả chỉ sống trong response và state của trang. Không bảng, không cột, không cache server, không `localStorage`.
- Response chỉ có `ruleSetId`, `version`, khoá ticket (đã có trong bộ rule của chính chủ) và mã. Không summary, token, email, `accountId`, URL, host, thân thô hay câu lỗi Jira.

### D-7. Log
- Dòng mới `jiraLine.ruleTicketCheck`: `[jira] RULE_TICKET_CHECK by=<userId> tickets=<số khoá khác nhau của bộ> read=<số lần gọi readIssue> ok=<n> notFound=<n> forbidden=<n> skipped=<n> result=<ok|kind dừng> ms=<n>`; chỉ khi có ít nhất một lần đọc (bước 4). `result=unauthorized` khi 401. Không bao giờ khoá ticket, `ruleSetId`, tên dự án, địa chỉ, token, email.

### D-8. HTTP
`GET /api/worklog-assistant/rule-sets/:id/ticket-check?version=<n>`, `{ tool: "worklog-assistant", access: "read" }`, `Cache-Control: no-store`, `signal` của request truyền xuống use case (như `GET /log-batch/preview`).

| Ra | Khi |
|---|---|
| `200 { ruleSetId, version, tickets: [{ key, status }], stopped: null \| { kind: "unreachable", reason } \| { kind: "http", status } \| { kind: "redirect" } \| { kind: "not_jira" } }` | bước 2, 5, 7 |
| `400 { error: "invalid_input" }` | `:id` hoặc `version` không phải số nguyên dương thập phân ≤ 2^31−1; thiếu `version`; khoá query lạ; khoá lặp |
| `404 { error: "not_found" }` | bước 1 (bộ không có / của người khác / phiên bản không có; không phân biệt được) |
| `409 { error: "jira_url_not_set" \| "not_connected" \| "needs_reentry" }` | bước 3, 6 |

- `read` (không phát chủ đề 052), như `GET /log-batch/preview`; không đổi `PUT /rules` hay route nào khác.
- Người dùng hiện tại lấy từ phiên (`actorOf`); không nhận `userId`. Admin cũng chỉ kiểm bộ của mình.

### D-9. Web (yêu cầu cho designer, không phải thiết kế)
- Khối mới trên trang `/worklog-assistant/rules` (vị trí, Notice hay danh sách, cách nhóm do designer chọn), **không** đặt trong `SharedRuleSetView` (dùng chung với xem trước share và trang "Bộ rule được share" của 100) và không có trên trang "Bộ rule được share".
- Trạng thái tối thiểu (`data-state` của khối): `idle` (chưa kiểm phiên bản này), `checking`, `done`, `not_checked` (409: lý do + link), `error` (lỗi mạng tới app / 5xx của app: "Không kiểm được lúc này" + nút thử lại). `done` có các dạng: mọi ticket `ok`; có cảnh báo; có `unchecked`/`skipped`; bộ không có ticket nào.
- Mỗi ticket có vấn đề hiện **mã ticket** và **nơi xuất hiện** (dự án + "ticket log mặc định" / "loại việc <tên>"), tính ở web từ `rows` của phiên bản đã lưu (form không bẩn) hoặc từ dữ liệu `ruleSet` vừa lưu; nếu form đã bẩn, vẫn tính từ bản đã lưu (state lưu cùng kết quả). Ticket `ok` gộp thành một câu đếm ("N ticket xem được trên Jira").
- 409: `not_connected` / `needs_reentry` có link tới trang "Kết nối Jira" `/worklog-assistant`; câu `not_connected` theo loại Jira (`GET /jira-flavor`: Server "Personal Access Token", Cloud "email và API token", như `day-copy.ts`); `jira_url_not_set` "Admin chưa đặt địa chỉ Jira" (admin: link tới Cài đặt Jira).
- Thanh lưu, câu "Đã lưu phiên bản N", focus sau lưu, `role="status"`/`role="alert"` hiện có **không đổi**. Khối mới không thêm vùng `role="alert"`; nếu cần vùng live dùng `role="status"` riêng trong khối và báo một lần khi `done`/`not_checked` (không đọc từng ticket).
- testid tối thiểu để e2e bám: `worklog-rules-ticket-check` (`data-state`, `data-version`), `worklog-rules-ticket-check-run` (nút), `worklog-rules-ticket-check-item` (mỗi ticket có vấn đề hoặc chưa kiểm: `data-key`, `data-status`), `worklog-rules-ticket-check-ok-count` (`data-count`), `worklog-rules-ticket-check-reason` (`data-reason` = mã 409 hoặc `kind` của `stopped`), `worklog-rules-ticket-check-connect-link`.
- Logic thuần (`ticket-check-logic.ts`): chọn state, bỏ response cũ theo `(ruleSetId, version)`, nơi xuất hiện của từng khoá, copy theo trạng thái/lý do/loại Jira; có unit test.

### D-10. Copy đề xuất (designer chốt ở GATE 2; e2e khoá theo bản chốt)
- Tiêu đề khối: `Kiểm ticket trên Jira`. Nút: `Kiểm ticket trên Jira` / đang chạy `Đang kiểm…`. Gợi ý khi form bẩn: `Lưu trước rồi kiểm.`
- `ok` gộp: `{n} ticket xem được trên Jira.` Ghi chú cố định: `Xem được chưa chắc log được: quyền log do dự án trên Jira quyết định.`
- `not_found`: `Không tìm thấy trên Jira hoặc bạn không có quyền xem.` `forbidden`: `Jira từ chối cho bạn xem ticket này.` `unchecked`: `Chưa kiểm được.` `skipped`: `Chưa kiểm: mỗi lần kiểm tối đa 50 ticket.`
- Lý do dừng: `unreachable timeout` `Jira không trả lời kịp.`; `unreachable` khác `Không kết nối được tới Jira.`; `http` `Jira trả lỗi {status}.`; `redirect` / `not_jira` `Địa chỉ Jira không trả lời như Jira.`
- Không có ticket: `Bộ rule này chưa có ticket nào để kiểm.`
- 409: `not_connected` `Chưa kiểm ticket: bạn chưa kết nối Jira (Personal Access Token | email và API token). Bộ rule vẫn đã lưu.` + link `Kết nối Jira`; `needs_reentry` `Chưa kiểm ticket: cần nhập lại thông tin đăng nhập Jira. Bộ rule vẫn đã lưu.` + link; `jira_url_not_set` `Chưa kiểm ticket: admin chưa đặt địa chỉ Jira. Bộ rule vẫn đã lưu.`
- Kết quả của phiên bản cũ khi form bẩn: `Kết quả của phiên bản {n} đã lưu.`

### D-11. Kiến trúc (L17)
- Luật 096 "`readIssue` trong application chỉ ở …" đổi từ một file thành **đúng hai**: `preview-log-batch.ts`, `check-rule-tickets.ts`; cả hai có `credentials.forUser(` và `readIssue(credential.baseUrl, credential.token,`, không `cipher`, `patOf(`, `settings.`. Ngoài application vẫn chỉ adapter/fake/contract. (`addWorklog` giữ đúng một file.)
- Mới: `check-rule-tickets.ts` không import `contexts/logging-rules/**` (luật chung đã có), chỉ đọc bộ rule qua `RuleSetVersionReader`; không gọi `listWorklogs`, `whoAmI`, `addWorklog`; không có chuỗi `/rest/api/` (luật 102 đã có) và không có `flavor` (không nhánh theo loại Jira).
- Luật 093 "logging-rules (kể cả test) không import cổng Jira" giữ nguyên (chỉ sửa tên/chú thích).

## Acceptance criteria
Nhân vật, đồng hồ như spec 096: member "mai", "an" (cấp worklog-assistant), admin của harness; đồng hồ server `2026-12-11T03:00:00Z`. Địa chỉ Jira Server giả + PAT giả của mai, an như 096 (kết nối qua helper sẵn có); Cloud như 102 (email + API token giả, `accountId`). Ticket "tồn tại với token" đặt bằng `POST /__test__/worklog-assistant/jira/issues`; kịch bản lỗi bằng `{ token, script }`; số lần đọc ticket = `issueReads` của `GET /__test__/worklog-assistant/jira`.

Dữ liệu `RULES_T` (gửi qua UI hoặc `PUT /rules`):
| # | project | kind | defaultLogTicket | workTypeTickets | referencePatterns | jiraPrefixes |
|---|---|---|---|---|---|---|
| 0 | `Sao Mai` | B | `SMLOG-1` | `họp`→`SMLOG-2`, `review`→`SMLOG-1` | `sao-mai/{tên}#{số}` | `SM` |
| 1 | `Core API` | A | – | `họp`→`SMLOG-2` | `CORE-{số}` | `CORE` |
| 2 | `Nội bộ` | B | `ADM-7` | – | `ADM-{số}` | – |

Khoá khác nhau theo thứ tự: `SMLOG-1`, `SMLOG-2`, `ADM-7`. Trừ khi nói khác: với token của mai, `SMLOG-1`, `SMLOG-2` tồn tại, `ADM-7` không (404).

```gherkin
Scenario: AC-1 Lưu có thay đổi → tự kiểm, mọi ticket xem được
  Given mai đã kết nối Jira (PAT), SMLOG-1, SMLOG-2, ADM-7 đều tồn tại với token của mai
  And mai có "Bộ rule 1" chưa có phiên bản
  When mai nhập RULES_T trên /worklog-assistant/rules và bấm "Lưu"
  Then câu "Đã lưu phiên bản 1" hiện như 093 (thanh lưu không đổi)
  And khối worklog-rules-ticket-check chuyển sang data-state "done", data-version "1"
  And worklog-rules-ticket-check-ok-count có data-count "3", không có worklog-rules-ticket-check-item nào
  And issueReads tăng đúng 3

Scenario: AC-2 Ticket 404 → một câu cảnh báo, lưu vẫn thành công
  Given như AC-1 nhưng ADM-7 không tồn tại với token của mai
  When mai lưu RULES_T
  Then phiên bản 1 đã tạo (GET /rules trả version 1, rows đúng RULES_T dạng chuẩn)
  And có đúng một worklog-rules-ticket-check-item data-key "ADM-7" data-status "not_found"
  And item đó chứa câu "Không tìm thấy trên Jira hoặc bạn không có quyền xem." và nơi xuất hiện "Nội bộ"
  And item không chứa chữ "không tồn tại"
  And ok-count data-count "2"

Scenario: AC-3 Ticket trùng chỉ đọc một lần, cảnh báo nêu mọi nơi xuất hiện
  Given SMLOG-2 không tồn tại với token của mai (SMLOG-1, ADM-7 tồn tại)
  When mai lưu RULES_T
  Then issueReads tăng đúng 3 (SMLOG-1 ở hai trường và SMLOG-2 ở hai dòng mỗi khoá đọc một lần)
  And item data-key "SMLOG-2" nêu cả "Sao Mai" (loại việc họp) và "Core API" (loại việc họp)

Scenario: AC-4 Mẫu tham chiếu, tiền tố không bị đọc; bộ không có ticket thì không cần Jira
  Given mai CHƯA kết nối Jira
  And mai lưu một bộ chỉ có dòng "Core API" kiểu A, không ticket mặc định, không loại việc, mẫu "CORE-{số}", tiền tố "CORE"
  Then khối data-state "done" với câu "Bộ rule này chưa có ticket nào để kiểm."
  And issueReads không đổi, không có câu "chưa kết nối"
  And GET /api/worklog-assistant/rule-sets/<id>/ticket-check?version=1 trả 200 { ruleSetId, version: 1, tickets: [], stopped: null }

Scenario Outline: AC-5 Chưa kiểm được vì kết nối Jira → lưu vẫn thành công, có lối sửa
  Given <tình trạng>
  When mai lưu RULES_T
  Then phiên bản 1 đã tạo và câu "Đã lưu phiên bản 1" hiện
  And khối data-state "not_checked", worklog-rules-ticket-check-reason data-reason "<mã>"
  And khối có câu "<câu>" và <link>
  And issueReads không đổi
  Examples:
    | tình trạng                                     | mã               | câu                                                              | link |
    | admin chưa đặt địa chỉ Jira                    | jira_url_not_set | admin chưa đặt địa chỉ Jira                                      | không có worklog-rules-ticket-check-connect-link |
    | địa chỉ đã đặt (Server), mai chưa kết nối      | not_connected    | bạn chưa kết nối Jira (Personal Access Token)                     | connect-link tới /worklog-assistant |
    | loại Jira Cloud, mai chưa kết nối              | not_connected    | bạn chưa kết nối Jira (email và API token)                        | connect-link tới /worklog-assistant |
    | mai đã kết nối nhưng admin đổi địa chỉ Jira    | needs_reentry    | cần nhập lại thông tin đăng nhập Jira                             | connect-link tới /worklog-assistant |

Scenario: AC-6 401 lúc kiểm → kết nối thành "cần nhập lại", không ticket nào bị báo không tìm thấy
  Given mai đã kết nối; kịch bản readIssue của token mai: SMLOG-1 → status 401
  When mai lưu RULES_T
  Then khối data-state "not_checked", data-reason "needs_reentry", có connect-link
  And không có item data-status "not_found"
  And GET /api/worklog-assistant/connection của mai trả state "needs_reentry", reason "jira_rejected"
  And issueReads tăng đúng 1 (dừng ở lần đọc đầu)

Scenario: AC-7 403 của một ticket là trạng thái riêng, không đòi nhập lại
  Given kịch bản readIssue của token mai: SMLOG-2 → status 403
  When mai lưu RULES_T
  Then item data-key "SMLOG-2" data-status "forbidden" với câu "Jira từ chối cho bạn xem ticket này."
  And item data-key "ADM-7" data-status "not_found" (vẫn đọc tiếp sau 403), issueReads tăng 3
  And GET /connection của mai vẫn state "connected"

Scenario Outline: AC-8 Lỗi chung ở ticket thứ hai → dừng, phần còn lại "chưa kiểm được"
  Given kịch bản readIssue của token mai: SMLOG-2 → <kịch bản>
  When mai lưu RULES_T
  Then khối data-state "done" với data-reason "<lý do>" và câu "<câu>"
  And item SMLOG-2 và ADM-7 data-status "unchecked", câu "Chưa kiểm được."
  And ok-count data-count "1" (SMLOG-1), không item nào data-status "not_found"
  And issueReads tăng đúng 2
  Examples:
    | kịch bản               | lý do       | câu                                   |
    | unreachable "timeout"  | unreachable | Jira không trả lời kịp.               |
    | unreachable "refused"  | unreachable | Không kết nối được tới Jira.          |
    | status 502             | http        | Jira trả lỗi 502.                     |
    | redirect 302           | redirect    | Địa chỉ Jira không trả lời như Jira.  |
    | notJira                | not_jira    | Địa chỉ Jira không trả lời như Jira.  |

Scenario: AC-9 Trần 50 ticket mỗi lần
  Given mai đã kết nối; bộ có 3 dòng kiểu B: hai dòng đầu mỗi dòng ticket mặc định + 20 loại việc, dòng thứ ba ticket mặc định + 10 loại việc, tổng 53 khoá khác nhau T-1 … T-53 theo thứ tự bảng, đều tồn tại
  When mai lưu bộ đó
  Then issueReads tăng đúng 50 (T-1 … T-50)
  And ok-count data-count "50", có 3 item data-status "skipped" (T-51, T-52, T-53) với câu "Chưa kiểm: mỗi lần kiểm tối đa 50 ticket."

Scenario: AC-10 Hạn tổng và huỷ (unit, CheckRuleTickets)
  Given cổng giả mà mỗi readIssue chờ tới khi signal huỷ, deadlineMs nhỏ
  When check chạy với 3 ticket
  Then trả 200-kết quả: ticket đang đọc và các ticket sau "unchecked", stopped { kind: "unreachable", reason: "timeout" }; không ném
  And khi signal của request huỷ giữa chừng: dừng, không gọi readIssue cho ticket sau
  And cổng ném ngoại lệ (thông điệp chứa token giả) → unreachable "network", thông điệp không xuất hiện trong kết quả hay log

Scenario: AC-11 Không tự kiểm khi không có thay đổi; kiểm lại bằng nút; kết quả không lưu
  Given mai đã kết nối, "Bộ rule 1" phiên bản 1 = RULES_T
  When mai mở /worklog-assistant/rules
  Then khối data-state "idle", issueReads không đổi
  When mai bấm "Lưu" không sửa gì (changed false)
  Then khối vẫn "idle", issueReads không đổi
  When mai bấm worklog-rules-ticket-check-run
  Then khối "done" data-version "1", issueReads tăng 3
  When mai sửa một ô (form bẩn)
  Then nút worklog-rules-ticket-check-run bị vô hiệu, kết quả vẫn hiện kèm "Kết quả của phiên bản 1 đã lưu."
  When mai tải lại trang
  Then khối "idle" (kết quả không được lưu ở đâu)

Scenario: AC-12 Chỉ chủ kiểm được; bộ được share không bị kiểm
  Given mai share "Bộ rule 1" phiên bản 1 (100); an đã kết nối Jira
  When an gọi GET /api/worklog-assistant/rule-sets/<id của mai>/ticket-check?version=1
  Then 404 { error: "not_found" }, issueReads không đổi
  When an mở /worklog-assistant/shared-rules và xem chi tiết bộ của mai
  Then không có worklog-rules-ticket-check hay worklog-rules-ticket-check-run, issueReads không đổi
  And mai mở xem trước share của chính mình: không có khối kiểm trong hộp xem trước

Scenario: AC-13 Đầu vào route (unit HTTP)
  Then thiếu version, version "0", "1.5", "01x", > 2^31−1, :id không phải số, khoá query lạ, version lặp → 400 invalid_input, không gọi use case
  And phiên bản không có của bộ của chính mình → 404 not_found
  And response có Cache-Control no-store; route khai { tool: "worklog-assistant", access: "read" } trong danh sách route

Scenario: AC-14 Jira Cloud: cùng hành vi, không code theo loại
  Given loại Jira là Cloud, mai kết nối bằng email + API token; SMLOG-1, SMLOG-2 tồn tại với API token của mai, ADM-7 không
  When mai lưu RULES_T
  Then như AC-2 (ADM-7 not_found, ok-count 2, issueReads tăng 3)
  And unit: CheckRuleTickets truyền nguyên credential.token (JiraCloudAuth) cho readIssue; không có nhánh theo flavor

Scenario: AC-15 Không lộ dữ liệu (unit)
  Then body 200 chỉ có các khoá ruleSetId, version, tickets[{ key, status }], stopped; không summary (cả khi Jira giả trả summary), token, email, accountId, URL, host
  And dòng log đúng mẫu "[jira] RULE_TICKET_CHECK by=<v> tickets=<v> read=<v> ok=<v> notFound=<v> forbidden=<v> skipped=<v> result=<v> ms=<v>", không chứa khoá ticket, tên dự án, ruleSetId, địa chỉ, token
  And không có dòng log khi không có lần đọc nào (bộ không ticket, 404 bộ, 409)

Scenario: AC-16 Kết quả cũ không đè kết quả mới (unit web logic)
  Given lần kiểm cho (bộ 1, phiên bản 1) chưa về, người dùng lưu phiên bản 2 (lần kiểm mới) hoặc đổi sang bộ 2
  When response của phiên bản 1 về sau
  Then bị bỏ; khối chỉ hiện kết quả (bộ 1, phiên bản 2) hoặc "idle" của bộ 2

Scenario: AC-17 Domain: danh sách ticket cần đọc (unit)
  Then ruleTicketCheckPlan(RULES_T) = toRead [SMLOG-1, SMLOG-2, ADM-7], skipped []
  And mẫu tham chiếu, tiền tố, repo, từ khoá không bao giờ vào toRead
  And 53 khoá → 50 đầu theo thứ tự bảng, 3 cuối vào skipped
  And ruleTicketStatusOf: ok → ok, not_found → not_found, forbidden → forbidden, mọi kind khác → stop

Scenario: AC-18 Luật kiến trúc (unit, architecture.test.ts L17)
  Then readIssue trong application của Worklog chỉ ở preview-log-batch.ts và check-rule-tickets.ts, cả hai qua credentials.forUser và readIssue(credential.baseUrl, credential.token, …)
  And check-rule-tickets.ts không gọi listWorklogs/whoAmI/addWorklog, không chứa "/rest/api/", "flavor", "cipher"
  And logging-rules (kể cả test) vẫn không import cổng Jira, không nhắc JiraGateway
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-9, AC-11, AC-12, AC-14 (phần e2e) | e2e | `e2e/specs/093b-rule-ticket-check.spec.ts` |
| AC-10 | unit | `apps/app/src/tools/worklog-assistant/contexts/worklog/application/check-rule-tickets.test.ts` |
| AC-13 | unit | `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.test.ts` |
| AC-14 (phần unit), AC-15 | unit | `check-rule-tickets.test.ts`, `jira-line.test.ts`, `worklog-assistant-api.test.ts` |
| AC-16 | unit | `apps/app/web/src/tools/worklog-assistant/features/rules/ticket-check-logic.test.ts` |
| AC-17 | unit | `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/rule-ticket-check.test.ts` |
| AC-18 | unit | `apps/app/src/architecture.test.ts` |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): **Kiểm ticket bộ rule** (`CheckRuleTickets`, `ruleTicketCheckPlan`, `RULE_TICKET_CHECK_MAX`, trạng thái `ok` | `not_found` | `forbidden` | `unchecked` | `skipped`, route `GET …/rule-sets/:id/ticket-check?version=`).
- Aggregate / invariant / event: không aggregate mới, không event. Invariant: lưu bộ rule không bao giờ phụ thuộc Jira; kết quả kiểm không được lưu; 404 không bao giờ được nói là "không tồn tại"; lỗi chung không bao giờ thành cảnh báo ticket; chỉ chủ bộ kiểm được.
- Port mới hoặc đổi: không (dùng `RuleSetVersionReader`, `JiraCredentials`, `JiraGateway.readIssue` có sẵn).
- ADR: ADR-0045 mục "Bổ sung 093b" (Proposed): Logging Rules không dùng `JiraGateway`; kiểm ticket bộ rule ở Worklog qua `RuleSetVersionReader`. ADR-0044/0047 không đổi (không endpoint mới).
- Docs domain đã sửa ở bước phân tích: `ubiquitous-language.md` (một dòng, draft), `bounded-contexts/logging-rules.md` (dòng Phụ thuộc, "Sẽ thêm") và `bounded-contexts/worklog.md` ("Sẽ thêm"), ADR-0045 mục "Bổ sung 093b" (Proposed). `context-map.md`, README tool cập nhật ở bước docs sau implement.

## UI (nếu có)
- **Canvas:** https://claude.ai/artifact/6wrZCNAnyTawjFCLVdA8U1 (5 artboard: Main, States, NotChecked, Narrow720, Dark). Design system "GH Issue Translator"; không token, primitive hay mục nav mới.
- **Chỗ đặt:** trong `.body` của `RulesEditor`, ngay sau `</form>` (thanh lưu dính đáy dừng ở đó), trước `EditExamplesBlock`. Chỉ dựng khi `state.setId !== null && !gone` (như `ShareBlock`). Không có trong `SharedRuleSetView`, hộp xem trước share, trang Bộ rule được share. Thanh lưu không đổi (copy, focus, hai vùng `role="status"`/`role="alert"`).
- **Khung:** `section` `aria-labelledby` (h2) + `aria-describedby` (ghi chú); viền 1px `--border`, bo `--radius-lg`, padding `--space-3` `--space-4`, cột gap `--space-2`; `data-state`, `data-version`, `aria-busy="true"` khi đang kiểm.
- **Thứ tự:** (1) hàng đầu: h2 `t-body-strong` "Kiểm ticket trên Jira" + `Button secondary` dồn phải (dưới 900px xuống hàng, canh trái); (2) dòng "kết quả cũ" khi form bẩn (`t-meta`, `--ink-muted`); (3) một `div role="status"` luôn có trong DOM chứa các dòng tóm tắt; câu idle/đang kiểm và hàng link nằm ngoài vùng live; (4) `ul aria-label="Ticket cần xem lại hoặc chưa kiểm"`, mỗi `li` lưới `136px | 1fr` kẻ `--border-subtle`, mã ticket mono 14/24, câu trạng thái có icon, dưới là "Dùng ở: …" (`t-meta` muted), dưới 900px một cột; (5) gợi ý "Lưu trước rồi kiểm." (chỉ khi nút vô hiệu vì form bẩn/chưa có phiên bản; là `aria-describedby` của nút); (6) ghi chú `t-meta` muted, tối đa `--measure`.
- **Token:** `--status-ok` (dòng đếm ok), `--status-warning` (cần xem lại, lý do dừng, 409), `--status-failed` (lỗi app), `--ink-muted`, `--ai` (link). Icon: `IconCheck`, `IconWarn`, `IconLock` (403), `IconPause` (chưa kiểm), `IconRetry`, `IconChevronRight`.
- **Không có `role="alert"` nào.** Vùng status chỉ đổi nội dung ở `done`, `not_checked`, `error`.

### Nút `worklog-rules-ticket-check-run`
- idle: "Kiểm ticket trên Jira". Đang kiểm: "Đang kiểm…", `disabled`, `aria-busy="true"`. Đã có kết quả (`done`/`not_checked`/`error`): "Kiểm lại" + `IconRetry` (cũng là nút thử lại; không có nút thứ hai).
- Vô hiệu khi: bộ chưa có phiên bản, form có thay đổi, đang lưu, đang kiểm.

### Copy
- Ghi chú (mọi state): "Sau mỗi lần lưu có thay đổi, app đọc thử từng ticket log trong bảng (ticket log mặc định và ticket theo loại việc) trên Jira bằng kết nối Jira của bạn, tối đa 50 ticket mỗi lần. Việc lưu không phụ thuộc kết quả này, và kết quả không được lưu lại." Câu cố định (`worklog-rules-ticket-check-note`): "Xem được chưa chắc log được: quyền log do dự án trên Jira quyết định."
- **idle:** "Chưa kiểm phiên bản {n}." (`data-version` = phiên bản nút sẽ kiểm). Bộ chưa có phiên bản: "Bộ rule này chưa có phiên bản nào." (không `data-version`). Gợi ý: "Lưu trước rồi kiểm."
- **checking:** "Đang đọc từng ticket trên Jira, có thể mất tới 30 giây."
- **done, vùng status:** `ok-count` "{n} ticket xem được trên Jira." (chỉ khi n ≥ 1); `warn-count` "{m} ticket cần xem lại." (`not_found` + `forbidden`); `unchecked-count` "{k} ticket chưa kiểm." (`unchecked` + `skipped`); lý do dừng (`reason`, `data-reason` = kind của `stopped`): "Đã dừng kiểm giữa chừng. " + `unreachable` timeout "Jira không trả lời kịp." / `unreachable` khác "Không kết nối được tới Jira." / `http` "Jira trả lỗi {status}." / `redirect`, `not_jira` "Địa chỉ Jira không trả lời như Jira."; bộ không có ticket: "Bộ rule này chưa có ticket nào để kiểm." (`worklog-rules-ticket-check-empty`).
- **done, item:** `not_found` "Không tìm thấy trên Jira hoặc bạn không có quyền xem."; `forbidden` "Jira từ chối cho bạn xem ticket này."; `unchecked` "Chưa kiểm được."; `skipped` "Chưa kiểm: mỗi lần kiểm tối đa 50 ticket."; nơi xuất hiện "Dùng ở: {dự án} ({phần}, {phần}); {dự án} ({phần})." với `{phần}` = "ticket log mặc định" hoặc loại việc “{tên}”. Thứ tự đúng như server trả; ticket `ok` không liệt kê.
- **done khi form bẩn** (`worklog-rules-ticket-check-stale`): "Kết quả của phiên bản {n} đã lưu." Nút vô hiệu + gợi ý.
- **not_checked (409)**, dòng `reason`: `jira_url_not_set` "Chưa kiểm ticket: admin chưa đặt địa chỉ Jira. Bộ rule vẫn đã lưu." (admin thêm link "Mở Cài đặt Jira" → `/worklog-assistant/admin`, member không link); `not_connected` "Chưa kiểm ticket: bạn chưa kết nối Jira (Personal Access Token). Bộ rule vẫn đã lưu." (Cloud: "(email và API token)"; đang tải/lỗi `/jira-flavor` → câu Server, `copyFlavorOf`); `needs_reentry` "Chưa kiểm ticket: cần nhập lại thông tin đăng nhập Jira. Bộ rule vẫn đã lưu.". `not_connected`/`needs_reentry` có link "Mở trang Kết nối Jira" → `/worklog-assistant`, ngoài vùng live.
- **error** (`worklog-rules-ticket-check-error`): `data-error="app_error"` (mạng, 5xx, 400, response sai dạng) "Không kiểm được lúc này. Kiểm tra app còn chạy rồi bấm Kiểm lại."; `data-error="not_found"` (404) "Không kiểm được: bộ rule hoặc phiên bản này không còn trên app. Tải lại trang để xem bản hiện tại."

### data-testid
`worklog-rules-ticket-check` (`data-state` = `idle`|`checking`|`done`|`not_checked`|`error`, `data-version`), `worklog-rules-ticket-check-run`, `worklog-rules-ticket-check-item` (`data-key`, `data-status`), `worklog-rules-ticket-check-ok-count` (`data-count`), `worklog-rules-ticket-check-warn-count` (`data-count`), `worklog-rules-ticket-check-unchecked-count` (`data-count`), `worklog-rules-ticket-check-reason` (`data-reason`), `worklog-rules-ticket-check-where`, `worklog-rules-ticket-check-empty`, `worklog-rules-ticket-check-idle`, `worklog-rules-ticket-check-stale`, `worklog-rules-ticket-check-hint`, `worklog-rules-ticket-check-note`, `worklog-rules-ticket-check-error` (`data-error`), `worklog-rules-ticket-check-connect-link`, `worklog-rules-ticket-check-settings-link`.

## Ngoài phạm vi
- Quyền **log** (Work On Issues) và `GET …/mypermissions`; 096 vẫn báo lỗi lúc ghi.
- Kiểm mẫu tham chiếu, tiền tố Jira (dự án tồn tại?), repo GHES, từ khoá.
- Kiểm khi chưa lưu (kiểm nội dung form), kiểm tự động định kỳ, lưu lịch sử kết quả, badge/nhắc.
- Kiểm bộ người khác share (100) hay bộ vừa copy (người copy tự bấm nút trên bộ mới của mình).
- Hiện summary ticket (Câu hỏi 7).
- Đổi `PUT /rules`, 096, `JiraGateway`, harness.

## Đường cắt
- Nơi xuất hiện từng ticket (D-9): cắt được, chỉ hiện mã ticket + trạng thái.
- Nút kiểm lại (D-5): cắt được, chỉ tự kiểm sau lưu có thay đổi (AC-11 rút còn phần "không tự kiểm" và "không lưu").

## Câu hỏi mở
Mỗi câu có mặc định; orchestrator duyệt theo quyền uỷ campaign.
- [ ] 1. **Use case ở đâu:** mặc định **Worklog** (`CheckRuleTickets`), Logging Rules không bao giờ gọi Jira; ADR-0045 thêm "Bổ sung 093b" thay câu "Logging Rules dùng `JiraGateway` … (093b)". Phương án khác: ở Logging Rules + port bắc credentials qua composition root (thêm port, nhân đôi luật 401/hạn giờ của 096).
- [ ] 2. **Cách chạy:** mặc định **route riêng chỉ đọc** `GET /rule-sets/:id/ticket-check?version=`, trang gọi ngay sau `PUT /rules` 200 `changed: true`; lưu không gọi Jira, `PUT /rules` không đổi. (Theo mặc định orchestrator.)
- [ ] 3. **Trần:** mặc định **50** ticket khác nhau mỗi lần (phần vượt `skipped`), tuần tự, mỗi lần 10 giây, hạn tổng **30 giây**, trùng khoá đọc một lần. (Orchestrator để analyst chọn số; 096 dùng 30 cho lô log, ở đây 50 để phủ một bảng thường gặp trong một lần.)
- [ ] 4. **403 (lệch mặc định orchestrator):** mặc định 403 là trạng thái **theo ticket** `forbidden` ("Jira từ chối cho bạn xem ticket này"), **không** đánh dấu kết nối cần nhập lại, đọc tiếp các ticket khác (khớp 096 `ticket_forbidden`). Chỉ 401 → "cần nhập lại" (`reportUnauthorized`, như 096). Phương án orchestrator: 403 cũng → cần nhập lại (rủi ro bắt nhập lại token còn tốt).
- [ ] 5. **404:** mặc định một câu "Không tìm thấy trên Jira hoặc bạn không có quyền xem"; lỗi khác/hết giờ → "Chưa kiểm được", không bao giờ "không tồn tại"; không retry, không theo chuyển hướng (giữ rào 096/102). Quyền log ngoài phạm vi, không gọi `mypermissions`; khối có ghi chú "xem được chưa chắc log được". (Theo mặc định orchestrator.)
- [ ] 6. **Không lưu kết quả; khi nào chạy:** mặc định không lưu (response + state trang); tự chạy chỉ sau lưu có thay đổi; mở trang / lưu không đổi / đổi bộ không tự chạy; có nút kiểm lại cho phiên bản đã lưu (vô hiệu khi form bẩn). (Theo mặc định orchestrator, phần nút là bổ sung của analyst.)
- [ ] 7. **Summary ticket:** mặc định **không** trả (chỉ mã, theo mặc định orchestrator "codes only"), dù 096 có hiện summary trong hộp xác nhận. Phương án: trả summary cho ticket `ok` để người dùng thấy đúng ticket (dữ liệu chỉ tới chính chủ, như 096).
- [ ] 8. **Không có kết nối Jira:** mặc định lưu vẫn chạy; khối nói "chưa kiểm ticket" + lý do + link trang "Kết nối Jira" (`not_connected`, `needs_reentry`); bộ không có ticket thì không nhắc kết nối. (Theo mặc định orchestrator.)
- [ ] 9. **Bộ được share (100):** mặc định người nhận không kiểm được (route trả `404` vì chỉ chủ đọc được phiên bản qua `RuleSetVersionReader`), trang "Bộ rule được share" và hộp xem trước share không có khối kiểm. (Theo mặc định orchestrator.)
- [ ] 10. **Cỡ:** mặc định **S**, không tách. Đường cắt ở mục trên nếu vượt.

## Cần kiểm chứng
- K1. 404 của `GET issue` nghĩa "không tồn tại hoặc không có quyền xem" trên cả Server/DC REST v2 và Cloud REST v3: đã ghi ở port 096 và roadmap; khi implement đối chiếu tài liệu REST chính thức của Atlassian (không đưa dữ liệu công ty vào truy vấn). Khi dùng thật: user thử một mã ticket của dự án mình không có quyền xem, kỳ vọng `not_found`.
- K2. 403 trên `GET issue` (WAF, giới hạn IP của site Cloud, CAPTCHA của Server) có xuất hiện trên Jira công ty không: chưa có dữ liệu. Nếu có và là lỗi chung cho mọi ticket, khối sẽ liệt kê nhiều `forbidden`; theo dõi ở lần dùng thật, đổi luật bằng story sau nếu cần.

## Kế hoạch implement
(Mỗi bước một commit `feat(worklog): … (093b)` / `feat(worklog-web): … (093b)`; TDD.)
1. **Domain** `contexts/worklog/domain/rule-ticket-check.ts`: `RULE_TICKET_CHECK_MAX`, `ruleTicketCheckPlan`, `ruleTicketStatusOf`, kiểu `RuleTicketStatus`. Test AC-17.
2. **Log** `jiraLine.ruleTicketCheck` (`application/jira-line.ts`) + test mẫu dòng (AC-15 phần log).
3. **Application** `application/check-rule-tickets.ts` `CheckRuleTickets` theo D-4 (dùng lại `ISSUE_READ_TIMEOUT_MS`, `ISSUE_CHECK_TIMEOUT_MS`, `jiraCheckOf` của `preview-log-batch.ts`, hoặc dời các hằng/hàm này sang một module dùng chung trong application nếu tránh import chéo use case). Test AC-10, AC-14 (unit), AC-15 với `FakeJiraGateway` (kịch bản theo khoá), reader giả, credentials giả, `deadlineMs` nhỏ.
4. **Composition root**: dựng `CheckRuleTickets` (cả nhánh fake và thật dùng chung adapter `ruleSetVersionReaderOf`, `JiraCredentials`, cổng đã dựng); thêm vào deps của `registerWorklogAssistantApi`.
5. **HTTP** route D-8 + test AC-13, AC-15 (body), danh sách route (`worklog-assistant-api.test.ts`).
6. **L17** (`architecture.test.ts`) theo D-11 (AC-18): đổi `it.each` của `readIssue` thành danh sách hai file; thêm luật cho `check-rule-tickets.ts`; sửa chú thích luật 093.
7. **Web**: `features/rules/api.ts` (gọi + parse strict), `ticket-check-logic.ts` (+ test AC-16, nơi xuất hiện, copy theo loại Jira), hook (`useMutation`/query không cache, huỷ khi đổi bộ/rời trang), component khối theo UI đã chốt, nối vào `useSaveWorklogRules` (`changed: true`) và nút; copy ở `rules-copy.ts`. Không đổi thanh lưu.
8. **Docs**: README tool (trang Bộ rule: khối kiểm ticket, route mới), `bounded-contexts/worklog.md` + `logging-rules.md` (bỏ "Sẽ thêm", ghi đã làm), `context-map.md` (bỏ "093b kiểm mã ticket qua `JiraGateway`" ở dòng Logging Rules, thêm vào dòng Worklog), `ubiquitous-language.md` (bỏ "draft"), ADR-0045 "Bổ sung 093b" → Accepted + "Ghi nhận khi triển khai", roadmap 093b ✅, `apps/app/src/CLAUDE.md` bản đồ code nếu có liệt kê use case.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | analyst: spec draft, 18 AC (11 e2e gom trong một file, 7 unit), cỡ S, Cần UI: có. Lệch mặc định orchestrator ở 403 (theo ticket, không đòi nhập lại; Câu hỏi 4); đề xuất use case ở Worklog, Logging Rules không gọi Jira (Câu hỏi 1, ADR-0045 "Bổ sung 093b"). 10 câu hỏi mở có mặc định. |
| GATE 1 | 2026-12-15 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 10 câu hỏi mở; chấp nhận lệch ở 403 (theo ticket như 096, chỉ 401 đòi nhập lại) và use case đặt ở Worklog (ADR-0045 "Bổ sung 093b"). |
| 2 Design | 2026-12-15 | designer: canvas https://claude.ai/artifact/6wrZCNAnyTawjFCLVdA8U1 (5 artboard). Mục UI: bố cục, copy chính xác, testid (D-9 + 10 mới), không `role="alert"`; 9 điểm làm rõ chờ GATE 2 có mặc định. |
| GATE 2 | 2026-12-15 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: nhận cả 9 làm rõ (khối sau form, trước "Ví dụ học từ lần sửa"; một nút đổi chữ thành "Kiểm lại", cũng là nút thử lại; link "Mở trang Kết nối Jira"; tiền tố "Đã dừng kiểm giữa chừng. "; `ok-count` chỉ khi n ≥ 1; ghi chú ở mọi state; 404 của route → `error` `not_found`; admin gặp `jira_url_not_set` có link "Mở Cài đặt Jira"; câu đang kiểm ngoài vùng live). |
| 3 Khoá hành vi | 2026-12-15 | e2e-writer: `e2e/specs/093b-rule-ticket-check.spec.ts` 19 test (AC-5 4 dòng, AC-8 5 dòng tách test), không helper mới. Orchestrator khoá (GATE 3), nhận 6 điểm làm rõ: dòng đếm 0 không kiểm; AC-9 gieo phiên bản 1 qua `PUT /rules` (52 mã) rồi thêm mã thứ 53 trên trang; bộ 1 tạo bằng `POST /rule-sets`; needs_reentry tạo bằng đổi địa chỉ Jira; copy so khớp nguyên văn mục UI; state `checking`/`error` và link Cài đặt Jira chỉ kiểm bằng unit. |
| 4 Implement | 2026-12-15 | implementer: domain `ruleTicketCheckPlan`/`ruleTicketStatusOf`, `CheckRuleTickets` (Worklog, không nhánh theo loại Jira; hằng giờ + `jiraCheckOf` dời sang `application/jira-issue-check.ts`), dòng `[jira] RULE_TICKET_CHECK`, route `GET …/rule-sets/:id/ticket-check?version=`, composition root (một hàm nối cho nhánh thật và giả), L17 (AC-18), khối web "Kiểm ticket trên Jira" (`ticket-check-logic.ts` + test AC-16, `use-ticket-check.ts`, `TicketCheckBlock`); docs (README tool, context-map, bounded-contexts, ubiquitous-language, ADR-0045 "Bổ sung 093b" Accepted + ghi nhận, roadmap, vận hành, bản đồ code). `pnpm typecheck`, `pnpm test`, `pnpm e2e:lock:check`, `pnpm build` xanh; e2e chưa chạy (không có trình duyệt). |
| 5 Verify | 2026-12-15 | Local typecheck, 6148 unit test, e2e:lock:check, build xanh. CI 4a245af và 3d4bd4d: e2e 538 passed (1 flaky 089 AC-17, đã biết, không liên quan). |
| 6 Review | 2026-12-15 | Reviewer APPROVE, không must-fix; sửa ở 3d4bd4d: ghi ngoại lệ dữ liệu web (093b) vào `apps/app/web/CLAUDE.md`, dòng log chỉ khi có ít nhất một lần đọc Jira (D-7), sửa câu chữ bản đồ code/ADR-0045, tên test số route. Để lại: không giới hạn số lần kiểm đồng thời theo người (rủi ro thấp, như preview 096). |
