# 093 — Bộ rule: bảng ánh xạ dự án, mẫu tham chiếu, phiên bản

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Logging Rules** (mới, `tools/worklog-assistant/contexts/logging-rules`: bộ rule của từng người, dòng ánh xạ dự án, mẫu tham chiếu, phiên bản bất biến, đọc bản chụp theo ID + phiên bản; **một migration mới**). Không đổi context Worklog, port `JiraGateway`, Identity & Access, kernel bí mật, translator, `packages/*`. Web: trang mới của tool + một link trên trang "Kết nối Jira"
- Cần UI: **có**: trang mới "Bộ rule log work" `/worklog-assistant/rules` (mọi người dùng được cấp tool, kể cả admin, mỗi người bộ của mình), **không thêm mục sidebar** (Câu hỏi 1); một link trên trang "Kết nối Jira" `/worklog-assistant`. Mục UI để trống chờ designer (yêu cầu ở D-10)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 093 (M2, cỡ M, phụ thuộc 088, 089: "Bộ rule — bảng ánh xạ: context mới `logging-rules`. Mỗi dòng gồm: dự án, kiểu A/B, ticket log mặc định, ticket theo loại việc (dev, họp…), dấu hiệu nhận diện (tiền tố Jira, tên repo, từ khoá), nhiều mẫu tham chiếu (mẫu có chỗ trống thân thiện, không regex, khớp một là đủ). Mỗi lần lưu là một phiên bản. Port đọc bản chụp theo ID + phiên bản cho `worklog`. Khi lưu, kiểm mã ticket qua Jira: không tồn tại / không có quyền thì cảnh báo"), dòng 094 (ranh giới: instruction văn xuôi thuộc phiên bản rule, nhiều bộ, chọn bộ đang dùng, xoá bộ), "Đường găng" (093 → 094 song song 090 → 092, xong trước 095), "Không nên cắt" ("Phiên bản rule (093): 098, 099 và G3 đều dựa vào"), "Đường cắt" ("Kiểm mã ticket khi lưu bảng ánh xạ (093) → Chỉ kiểm lúc log (096 vẫn chặn)"), "ADR cần viết" mục 4. `vision.md`: quyết định 5, 6 (bộ rule, kiểu A/B, ticket log, tham chiếu làm việc), GATE 1 (4) (mẫu tham chiếu có chỗ trống, không regex, không kiểm GHES; nhiều mẫu, khớp một là đủ), 10.5 (B2: `logging-rules` + `worklog`, bản chụp theo ID + phiên bản), thuật ngữ mục 8 (`RuleSet`, `ProjectMapping`, `ReferencePattern`), R5, R7, G3.

## User story
Là một người dùng được cấp Worklog Assistant (member hoặc admin), tôi muốn khai báo một lần bảng ánh xạ các dự án tôi làm: dự án nào log kiểu A (trên chính ticket) hay kiểu B (vào ticket cố định), ticket log mặc định, ticket theo loại việc, dấu hiệu để nhận ra dự án, và các mẫu tham chiếu làm việc của dự án, rồi lưu thành phiên bản, để AI soạn nháp (095) và bước kiểm trước khi log (096) dùng đúng rule của tôi thay vì tôi phải nhớ.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`)
- **Context Worklog (088–092)** ở `tools/worklog-assistant/contexts/worklog`. Chưa có thư mục `contexts/logging-rules`. Doc `docs/domain/bounded-contexts/worklog.md` đã ghi "Bộ rule thuộc context `logging-rules` (093)".
- **Khoá ticket:** `isJiraIssueKey` (domain Worklog, `domain/jira-issue-key.ts`, regex `^[A-Z][A-Z0-9_]{0,254}-[1-9][0-9]{0,17}$`). Context khác không được import domain Worklog ở code không phải test (L9; test được, `apps/app/src/CLAUDE.md`).
- **Port `JiraGateway`** (`tools/worklog-assistant/shared/ports/`): `checkServer`, `whoAmI`, `listWorklogs`. ADR-0044 hẹn `logging-rules` dùng chung port để kiểm mã ticket; **chưa có** phương thức đọc một ticket.
- **HTTP:** `registerWorklogAssistantApi` (`tools/worklog-assistant/http/worklog-assistant-api.ts`); mọi route `self` 2xx của tool tự phát chủ đề 052 `worklog-assistant.reminder` tới người gọi (092). Thân zod strict, `Cache-Control: no-store`.
- **Migration cuối:** `0022-worklog-reminder-time.sql`. `/__test__/reset` xoá mọi bảng và `sqlite_sequence` (`clearAllTables`).
- **Web:** nav của tool `["nav-worklog-day", "nav-worklog-home", "nav-worklog-jira-settings"]` (`tool.ts`); `nav-worklog-home` `activeOn: ["/worklog-assistant"]` (khớp chính xác qua `useMatchRoute`). Trang "Kết nối Jira" (`features/home`) có trạng thái `loading` / `error` / `unset` / `ready`, khối kết nối Jira (089) và khối "Nhắc log work" (092).
- **e2e đã khoá chạm danh sách nav** (`toEqual` trên testid `nav-worklog-*`): `e2e/specs/088-worklog-tool-shell.spec.ts` dòng 142; `e2e/specs/090-my-worklogs-by-day.spec.ts` dòng 926, 944; `e2e/specs/091-worklog-calendar-days-off.spec.ts` dòng 491; `e2e/specs/092-worklog-short-day-reminders.spec.ts` dòng 535, 559. `e2e/specs/049-sticky-shell-sidebar.spec.ts` dòng 67 (sidebar ngang 720px < 450px) nhạy với số mục nav. Không spec khoá nào khẳng định toàn bộ nội dung trang "Kết nối Jira" (chỉ `toContainText(LEAD)`, các Notice và link Cài đặt Jira theo testid).
- **Harness:** `GET /__test__/worklog-assistant/jira` trả `{ calls, myselfCalls, worklogReads }` (đếm mọi lời gọi Jira giả).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 093. Ranh giới với 094 rõ: 093 không có instruction văn xuôi, không đặt tên bộ, không nhiều bộ, không chọn bộ đang dùng, không xoá bộ.
2. **Story quá to nếu giữ phần kiểm ticket qua Jira.** Phần còn lại đã là cỡ M: context mới (domain mẫu tham chiếu + dòng ánh xạ có nhiều danh sách lồng nhau), migration hai bảng, phiên bản bất biến + chống ghi đè giữa tab, API đọc bản chụp, trang sửa bảng nhiều trường. Kiểm ticket thêm: phương thức mới của `JiraGateway` (`GET /rest/api/2/issue/{key}`, Bearer PAT) + fake + contract + adapter + bổ sung ADR-0044, use case gọi Jira có trần thời gian, phụ thuộc kết nối PAT (089), cảnh báo trên UI. Roadmap đã định sẵn phần này là phần cắt được (096 vẫn chặn ticket không tồn tại / không quyền lúc log). Mặc định: **tách thành 093b** (ngay sau 093, song song 094, trước 095); 093 **không gọi Jira** và không còn phụ thuộc 089 (Câu hỏi 2).
3. **Jira báo 404 cho cả "không tồn tại" lẫn "không có quyền xem"**, và quyền log (Work On Issues) là quyền khác quyền xem: kiểm khi lưu chỉ cảnh báo được một phần. Ghi cho 093b; **Cần kiểm chứng** khi làm 093b (`GET /rest/api/2/mypermissions?issueKey=` có lọc theo quyền trên bản DC của công ty hay không).
4. **Mẫu tham chiếu "thân thiện, không regex" cần một ngữ nghĩa chặt** để 096 chặn dòng đúng và user không bị bất ngờ. 093 chốt cú pháp (hai chỗ trống `{số}`, `{tên}`) và luật kiểm khi lưu; ngữ nghĩa khớp ghi luôn ở đây (D-3) để 095/096 dùng, code khớp viết ở 096 (nơi đầu tiên cần, cùng chỗ quyết định port).
5. **Chưa có người đọc bản chụp trong 093.** Người dùng đầu tiên là 095. Mặc định: 093 công bố API đọc của Logging Rules (`ReadRuleSetSnapshot`: bản hiện hành, và theo ID + phiên bản), có unit test; port phía Worklog và adapter ở composition root làm ở 095 (Câu hỏi 12). Tránh viết port không ai gọi.
6. **Hai tab cùng sửa bộ rule** sẽ ghi đè im lặng nếu không có phiên bản gốc. Phiên bản đã có sẵn trong story nên chống ghi đè gần như miễn phí: lưu gửi `baseVersion`, lệch → `409` (Câu hỏi 5).
7. **Thêm mục sidebar "Bộ rule" phải khoá lại 6 khẳng định ở 4 spec** (088, 090, 091, 092) và có rủi ro với 049. Lối vào mặc định: link trên trang "Kết nối Jira" (trang thiết lập: kết nối, giờ nhắc), mục `nav-worklog-home` sáng khi ở trang rule; **không re-lock** (Câu hỏi 1). Khi 095 thêm trang chat (gần như chắc phải có mục nav và re-lock), gộp mục "Bộ rule" vào cùng lần re-lock đó.
8. **Dữ liệu bộ rule là dữ liệu công ty** (mã ticket, tên repo, URL GHES nội bộ trong mẫu): không vào log, không rời server ngoài response cho chính chủ.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Context, chỗ đặt, luật import
- Context mới **Logging Rules**: `apps/app/src/tools/worklog-assistant/contexts/logging-rules/{domain,application,infrastructure}`; doc `docs/domain/bounded-contexts/logging-rules.md`; ADR-0045 (Proposed) chốt ranh giới với Worklog và bản chụp theo phiên bản (roadmap "ADR cần viết" mục 4).
- Logging Rules **không** import context Worklog (code không phải test) và ngược lại; 093 không import `JiraGateway` (không gọi Jira). Không event.
- Khoá ticket: Logging Rules có hàm riêng `parseLogTicket` (trim, chữ hoa, rồi đúng regex của `isJiraIssueKey`). Unit test của Logging Rules đối chiếu cùng bảng ca với `isJiraIssueKey` của Worklog (test được import chéo) để hai bên không lệch. Không dời code của 090.

### D-2. Dòng ánh xạ dự án (`ProjectMapping`, domain `domain/project-mapping.ts`, thuần)
Mọi chuỗi: trim, chuẩn hoá Unicode NFC; chứa ký tự điều khiển (U+0000–U+001F, U+007F) → `invalid_text`.

| Trường | Kiểu | Luật |
|---|---|---|
| `project` | chuỗi | bắt buộc, 1–100 ký tự; **duy nhất** trong bộ (so sau NFC + `toLowerCase()`) → `duplicate_project` |
| `kind` | `"A"` \| `"B"` | bắt buộc. A: log trên chính ticket Jira đang làm. B: làm ở chỗ khác (vd issue GHES), log vào ticket Jira cố định của dự án |
| `defaultLogTicket` | khoá ticket \| `null` | qua `parseLogTicket` (sai → `invalid_ticket`); **B bắt buộc** (`log_ticket_required`); A tuỳ chọn; `""` = `null` |
| `workTypeTickets` | `{ workType, ticket }[]` | 0–20 phần tử; `workType` 1–100 ký tự (vd "dev", "họp"), **duy nhất** trong dòng (NFC + chữ thường) → `duplicate_work_type`; `ticket` qua `parseLogTicket` |
| `signals.jiraPrefixes` | chuỗi[] | 0–20; trim, chữ hoa, đúng `^[A-Z][A-Z0-9_]{0,49}$` (sai → `invalid_prefix`) |
| `signals.repos` | chuỗi[] | 0–20; 1–200 ký tự, không khoảng trắng (`has_whitespace`), vd `sao-mai/web` |
| `signals.keywords` | chuỗi[] | 0–20; 1–100 ký tự |
| `referencePatterns` | chuỗi[] | **1–10** (thiếu → `patterns_required`); mỗi mẫu qua `parseReferencePattern` (D-3) |

- Tên dự án hay loại việc trùng: lỗi gắn vào **lần xuất hiện sau** (lần đầu hợp lệ).
- Phần tử rỗng sau trim trong mọi danh sách chuỗi bị bỏ. Phần tử trùng trong `jiraPrefixes`, `repos`, `keywords`, `referencePatterns` (so sau chuẩn hoá) **gộp lại, giữ lần đầu**, không lỗi. Thứ tự người dùng nhập được giữ.
- Cùng tiền tố/repo/từ khoá ở hai dự án: cho phép (AI hỏi lại ở 095).
- Bộ rule 0–50 dòng (`too_many` ở đường dẫn `rows`). Bộ rỗng lưu được.
- Lỗi trả **đủ danh sách** (tối đa 100 mục, theo thứ tự đường dẫn), mỗi mục `{ path, code }`, `path` dạng chấm: `rows.2.defaultLogTicket`, `rows.0.workTypeTickets.1.workType`, `rows.1.referencePatterns.0`, `rows`. Mã: `required`, `too_long`, `too_many`, `invalid_text`, `invalid_ticket`, `invalid_prefix`, `has_whitespace`, `duplicate_project`, `duplicate_work_type`, `log_ticket_required`, `patterns_required`, và mã mẫu ở D-3. Đường dẫn chỉ số theo **danh sách người dùng gửi** (trước khi bỏ phần tử rỗng / gộp trùng).

### D-3. Mẫu tham chiếu (`ReferencePattern`, domain `domain/reference-pattern.ts`, thuần)
- **Cú pháp:** chuỗi ký tự cố định xen **chỗ trống**:
  - `{số}`: một dãy chữ số `0-9`, 1–18 ký tự;
  - `{tên}`: một đoạn tên `A-Z a-z 0-9 . _ -`, 1–100 ký tự (không có `/`, `#`, khoảng trắng): tên repo, tên tổ chức.
  - Bí danh gõ không dấu `{so}`, `{ten}` được nhận và **lưu dưới dạng chuẩn** `{số}`, `{tên}`.
  - Ví dụ: `ABC-{số}` (khoá Jira), `sao-mai/{tên}#{số}` (`org/repo#123`), `https://ghes.example/sao-mai/{tên}/issues/{số}` (URL issue GHES). Dấu `.`, `?`, `*`, `(` … là ký tự thường, không phải regex.
- **Luật khi lưu** (theo thứ tự, mã đầu tiên gặp): 1–300 ký tự (`required` / `too_long`); có khoảng trắng → `pattern_whitespace`; `{…}` không phải bốn dạng trên, hoặc `{`/`}` lẻ → `pattern_unknown_placeholder`; không có chỗ trống nào → `pattern_no_placeholder` (mẫu cố định gần như chắc là dán nhầm một tham chiếu cụ thể); hai chỗ trống liền nhau (`{tên}{số}`) → `pattern_adjacent_placeholders`; không có ký tự cố định nào (`{số}`) → `pattern_no_literal`.
- **Ngữ nghĩa khớp (chốt ở 093, code ở 096; 095 dùng để nhắc AI):** một description "chứa tham chiếu khớp mẫu" khi có một đoạn con khớp mẫu, trong đó ký tự cố định so **không phân biệt hoa thường**, mỗi chỗ trống ăn **trọn** dãy ký tự thuộc lớp của nó (ký tự ngay sau đoạn khớp không được thuộc lớp của chỗ trống cuối), và nếu mẫu bắt đầu bằng chữ/số thì ký tự ngay trước đoạn khớp không được là chữ/số (`ABC-{số}` không khớp trong `XABC-12`, khớp trong `(ABC-12)`, và trong `ABC-123` khớp trọn `ABC-123`). Một dự án có nhiều mẫu: **khớp một là đủ**. Không kiểm tham chiếu có tồn tại trên GHES/Jira (vision GATE 1 (4)).
- Dạng lưu: chuỗi chuẩn (bí danh đã đổi). Không lưu regex.

### D-4. Bộ rule, phiên bản, bản chụp (domain + application)
- **Bộ rule** (`RuleSet`): `{ id, ownerUserId, createdAt }`. 093: **mỗi người tối đa một bộ**, tạo ngầm ở lần lưu đầu, không tên (094 thêm nhiều bộ, tên, bộ đang dùng, xoá).
- **Phiên bản bộ rule** (`RuleSetVersion`): `{ ruleSetId, version, savedAt, content }`, `version` = 1, 2, 3… theo từng bộ; `content` = `{ rows: ProjectMapping[] }` đã chuẩn hoá. **Bất biến**: không sửa, không xoá phiên bản (093 không có đường xoá). Phiên bản hiện hành = phiên bản lớn nhất.
- **Lưu** (`SaveRuleSet.save(userId, { baseVersion, rows })`), trong một transaction:
  1. chuẩn hoá + kiểm toàn bộ (D-2, D-3); lỗi → `invalid_rule_set` + danh sách, không ghi gì;
  2. đọc bộ của người đó; chưa có bộ: `baseVersion` phải `null`, có bộ: `baseVersion` phải bằng phiên bản hiện hành; lệch → `version_conflict` kèm phiên bản hiện hành (`{ version, savedAt }` hoặc `null`);
  3. nội dung đã chuẩn hoá **bằng hệt** phiên bản hiện hành → không tạo phiên bản, trả `changed: false`;
  4. còn lại: tạo bộ (nếu chưa có) + phiên bản kế tiếp, `savedAt` ISO UTC từ `Clock`; trả `changed: true`.
- **Đọc** (`GetRuleSet.forUser(userId)`): bộ của người đó + phiên bản hiện hành, hoặc `null`.
- **Bản chụp** (`RuleSetSnapshot` = `{ ruleSetId, version, savedAt, rows }`) qua `ReadRuleSetSnapshot` (application Logging Rules, API đọc công bố cho context khác qua adapter ở composition root): `current(ownerUserId)` → bản chụp hoặc `null`; `of(ownerUserId, ruleSetId, version)` → bản chụp hoặc `not_found` (bộ không thuộc người đó, hoặc phiên bản không có). Chỉ đọc, không cache. Hình dạng bản chụp là hợp đồng cho 095/096/099 (thêm trường thì chỉ thêm, không đổi nghĩa trường cũ; 094 thêm `instruction`).
- Không domain event (chưa ai nghe; 095 đọc bản chụp theo nhu cầu). Không dòng log (nội dung là dữ liệu công ty; thao tác lưu không cần cho vận hành).

### D-5. Lưu trữ
- Migration kế tiếp (dự kiến `0023-logging-rule-set.sql`):
  - `logging_rule_set (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0), created_at TEXT NOT NULL) STRICT` + `CREATE UNIQUE INDEX logging_rule_set_one_per_owner ON logging_rule_set(owner_user_id)` (094 xoá index này bằng migration mới khi cho nhiều bộ). `AUTOINCREMENT` để ID không bao giờ dùng lại sau khi 094 xoá bộ (nháp, ví dụ giữ tham chiếu).
  - `logging_rule_set_version (rule_set_id INTEGER NOT NULL REFERENCES logging_rule_set(id), version INTEGER NOT NULL CHECK (version > 0), content TEXT NOT NULL, saved_at TEXT NOT NULL, PRIMARY KEY (rule_set_id, version)) STRICT, WITHOUT ROWID`. `content` là JSON `{ "rows": [...] }` đã chuẩn hoá (094 thêm khoá `instruction`, phiên bản cũ đọc ra `""`).
  - Không khoá ngoại sang `user_account` (như 0020–0022). Khoá tài khoản app giữ bộ rule.
- Port `RuleSetRepository` (application Logging Rules): `findByOwner(userId)`, `currentVersion(ruleSetId)`, `version(ruleSetId, version)`, `create(userId, at)`, `appendVersion(ruleSetId, version, content, at)`. Cài duy nhất bởi `SqliteRuleSetRepository` (infrastructure Logging Rules), chỉ composition root dựng. Đọc `content` bằng schema strict; hỏng → lỗi lưu trữ (500), không đoán.

### D-6. HTTP (`/api/worklog-assistant/*`, qua `createApiRouter`, `Cache-Control: no-store`)
| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /rules` | `read` | không query (có query → `400 invalid_input`) | `200 { ruleSet: RuleSetDto \| null }` |
| `PUT /rules` | `self` | thân strict `{ baseVersion: number \| null, rows: ProjectMappingInput[] }` | `200 { changed: boolean, ruleSet: RuleSetDto }` · `400 { error: "invalid_input" }` (khoá lạ, sai kiểu, mảng > 1000 phần tử, JSON hỏng) · `400 { error: "invalid_rule_set", issues: [{ path, code }] }` · `409 { error: "version_conflict", current: { version, savedAt } \| null }` |

```ts
type ProjectMappingDto = {
  project: string;
  kind: "A" | "B";
  defaultLogTicket: string | null;
  workTypeTickets: Array<{ workType: string; ticket: string }>;
  signals: { jiraPrefixes: string[]; repos: string[]; keywords: string[] };
  referencePatterns: string[];          // dạng chuẩn `{số}`, `{tên}`
};
type ProjectMappingInput = ProjectMappingDto;   // cùng khoá, chưa chuẩn hoá; mọi khoá bắt buộc
type RuleSetDto = { id: number; version: number; savedAt: string; rows: ProjectMappingDto[] };
```
- Người được đọc/sửa luôn là người dùng hiện tại của phiên; thân không nhận `userId` hay định danh nào. Admin cũng chỉ thấy/sửa bộ của chính mình.
- Không gọi Jira, không cần địa chỉ Jira hay kết nối PAT.
- `PUT /rules` 2xx tự phát chủ đề `worklog-assistant.reminder` tới người gọi như mọi route `self` của tool (092); không hại (query nhắc chỉ đọc bộ nhớ). Không thêm chủ đề mới.

### D-7. Web
- Route mới `/worklog-assistant/rules` (`requireTool`), không search param. **Không thêm mục nav** (Câu hỏi 1); `nav-worklog-home` thêm `"/worklog-assistant/rules"` vào `activeOn`.
- Trang "Kết nối Jira" thêm một link tới trang rule (`worklog-home-rules-link`) ở trạng thái `unset` và `ready` (không ở `loading`/`error`), không gọi API nào thêm, không đổi testid/copy hiện có.
- Đọc: query `["worklog-assistant", "rules"]` (dữ liệu cục bộ, rẻ). **Form tách khỏi dữ liệu query**: khởi tạo một lần từ dữ liệu đầu, sau khi lưu thành công, khi "Huỷ thay đổi", khi "Tải bản mới nhất"; tải lại nền (focus, chủ đề đẩy) **không bao giờ** ghi đè thay đổi chưa lưu.
- Lưu: `PUT` với `baseVersion` = phiên bản form được khởi tạo từ. `200` → form = `ruleSet` trả về (dạng chuẩn), câu "Đã lưu phiên bản N." hoặc "Không có thay đổi, vẫn là phiên bản N."; `400 invalid_rule_set` → lỗi gắn đúng ô theo `path`, form giữ nguyên; `409` → Notice xung đột + nút "Tải bản mới nhất" (bỏ thay đổi chưa lưu, form = bản hiện hành), không gộp.
- Danh sách chuỗi (tiền tố, repo, từ khoá, mẫu) nhập mỗi dòng một mục (designer chọn ô nhiều dòng hay danh sách ô); gửi nguyên các dòng (kể cả dòng trống), server chuẩn hoá. Ticket theo loại việc là danh sách cặp có Thêm/Xoá.
- "Lưu lúc" hiển thị giờ VN bằng số học UTC+7 cố định trên chuỗi ISO (`HH:mm DD/MM/YYYY`), không dùng múi giờ trình duyệt.

### D-8. Không kiểm ticket qua Jira trong 093
Ticket chỉ kiểm **dạng** (D-2). Kiểm tồn tại/quyền khi lưu là **093b** (Câu hỏi 2): thêm phương thức `JiraGateway` đọc một ticket, cảnh báo không chặn lưu. 096 vẫn chặn lúc log (roadmap).

### D-9. Fake + hợp đồng harness e2e
- **Không thêm route harness.** Bộ rule đặt qua UI hoặc API thật `PUT /api/worklog-assistant/rules` bằng phiên của người dùng. `POST /__test__/reset` làm rỗng hai bảng mới và đặt lại ID (`clearAllTables` đã xoá `sqlite_sequence`; ghi vào `docs/architecture/testing-harness.md`).
- Kiểm "không gọi Jira" bằng `GET /__test__/worklog-assistant/jira` (`calls`, `myselfCalls`, `worklogReads` không đổi).

### D-10. Yêu cầu cho designer (không phải thiết kế)
- **Chỗ:** trang mới `/worklog-assistant/rules`, h1 đề xuất "Bộ rule log work". Không mục sidebar mới; ở trang này `nav-worklog-home` sáng. Link "Bộ rule log work" trên trang "Kết nối Jira" (vị trí designer chọn, vd một khối nhỏ sau khối "Nhắc log work" với một câu giải thích; không đổi phần tử, copy hay testid nào đang có). Giữ 049 (sidebar không đổi).
- **Đầu trang:** "Phiên bản N · Lưu lúc HH:mm DD/MM/YYYY (giờ VN)" hoặc "Chưa lưu lần nào"; một đoạn giải thích ngắn kiểu A/B và mẫu tham chiếu (có ví dụ `ABC-{số}`, `sao-mai/{tên}#{số}`, URL issue GHES; nói rõ "không phải regex").
- **Danh sách dự án:** mỗi dự án một khối/thẻ: Tên dự án; Kiểu (hai lựa chọn có nhãn chữ: "A — log trên chính ticket đang làm", "B — log vào ticket cố định của dự án"); Ticket log mặc định (nhãn "bắt buộc với kiểu B"); Ticket theo loại việc (cặp Loại việc + Ticket, Thêm/Xoá); Dấu hiệu nhận diện (Tiền tố Jira, Repo, Từ khoá: mỗi dòng một mục); Mẫu tham chiếu (mỗi dòng một mẫu, ít nhất một, tối đa 10). Nút "Xoá dự án" (chỉ đổi form, có hiệu lực khi Lưu). Nút "Thêm dự án" (tối đa 50: vô hiệu khi đủ).
- **Thanh lưu:** "Lưu" (primary), "Huỷ thay đổi" (vô hiệu khi không có thay đổi); chỉ báo "Có thay đổi chưa lưu"; đang lưu → mọi nút vô hiệu, "Đang lưu…".
- **Trạng thái trang:** `loading` · `load_error` (Notice + Thử lại) · `ready` (gồm trống: chưa có bộ/không dự án → câu trống + "Thêm dự án"). Sau lưu: thông báo thành công (`role="status"`) / không có thay đổi; lỗi kiểm: tóm tắt "Có N lỗi, chưa lưu." (`role="alert"`) + lỗi dưới từng ô (`aria-describedby`, `aria-invalid`), với lỗi theo dòng của ô nhiều dòng ghi "Dòng k: …"; xung đột: Notice cảnh báo + "Tải bản mới nhất"; lỗi khác (mạng, 500): một dòng lỗi, form giữ nguyên. 720px, theme tối.
- **Copy lỗi** (đề xuất, chốt ở design): một câu cho mỗi mã của D-2/D-3, vd `log_ticket_required` "Dự án kiểu B cần ticket log mặc định.", `pattern_no_placeholder` "Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}.", `pattern_adjacent_placeholders` "Hai chỗ trống không được đứng liền nhau.".
- **`data-testid` đề xuất** (chốt ở design): `worklog-home-rules-link`; `worklog-rules` (`data-state` = loading / load_error / ready; `data-version`; `data-dirty`), `worklog-rules-version`, `worklog-rules-empty`, `worklog-rules-row` (`data-index`), `worklog-rules-project`, `worklog-rules-kind-a`, `worklog-rules-kind-b`, `worklog-rules-default-ticket`, `worklog-rules-work-type-row`, `worklog-rules-work-type`, `worklog-rules-work-type-ticket`, `worklog-rules-add-work-type`, `worklog-rules-remove-work-type`, `worklog-rules-prefixes`, `worklog-rules-repos`, `worklog-rules-keywords`, `worklog-rules-patterns`, `worklog-rules-remove-row`, `worklog-rules-add-row`, `worklog-rules-save`, `worklog-rules-discard`, `worklog-rules-dirty`, `worklog-rules-saved` (`data-version`, `data-changed`), `worklog-rules-issues` (`data-count`), `worklog-rules-field-error` (`data-path`, `data-code`), `worklog-rules-conflict`, `worklog-rules-reload`, `worklog-rules-save-error`, `worklog-rules-load-error`, `worklog-rules-retry`.

## Acceptance criteria
Nhân vật (e2e): member "mai" chỉ được cấp worklog-assistant, **chưa** đặt địa chỉ Jira và chưa kết nối (bộ rule không cần Jira) trừ khi nói khác; member "an" cũng được cấp tool; admin. Đồng hồ server `2026-12-11T03:00:00Z` (10:00 giờ VN); trình duyệt `America/Los_Angeles`.

Dữ liệu `RULES_INPUT` (gửi qua UI hoặc API, chưa chuẩn hoá):
| # | project | kind | defaultLogTicket | workTypeTickets | jiraPrefixes | repos | keywords | referencePatterns |
|---|---|---|---|---|---|---|---|---|
| 0 | `  Sao Mai  ` | B | `smlog-1` | `{ "họp", "smlog-2" }` | `sm` | `sao-mai/web` | `sao mai`, ``, `sao mai` | `https://ghes.e2e.test/sao-mai/{ten}/issues/{so}`, `sao-mai/{tên}#{số}` |
| 1 | `Core API` | A | `` | – | `CORE` | – | – | `CORE-{số}` |

Dạng chuẩn `RULES_V1`: dòng 0 `project "Sao Mai"`, `defaultLogTicket "SMLOG-1"`, `workTypeTickets [{ workType: "họp", ticket: "SMLOG-2" }]`, `jiraPrefixes ["SM"]`, `keywords ["sao mai"]`, `referencePatterns ["https://ghes.e2e.test/sao-mai/{tên}/issues/{số}", "sao-mai/{tên}#{số}"]`; dòng 1 `defaultLogTicket null`, `referencePatterns ["CORE-{số}"]`.

```gherkin
Scenario: AC-1 Lối vào và trạng thái trống, không cần Jira
  Given mai chưa có bộ rule, địa chỉ Jira chưa đặt
  When mai mở /worklog-assistant rồi bấm link "Bộ rule log work"
  Then URL là /worklog-assistant/rules, trang ở trạng thái ready, có câu trống và nút "Thêm dự án", "Chưa lưu lần nào"
  And nav-worklog-home có aria-current="page"; danh sách mục nav của tool không đổi (["nav-worklog-day", "nav-worklog-home"])
  And GET /api/worklog-assistant/rules trả 200 { ruleSet: null }
  And link cũng có khi địa chỉ Jira đã đặt và mai đã kết nối (trang Kết nối Jira ở trạng thái ready)
  And calls, myselfCalls, worklogReads của harness Jira không đổi

Scenario: AC-2 Lưu bộ rule đầu tiên thành phiên bản 1, đã chuẩn hoá
  Given mai đang ở trang rule trống
  When mai thêm hai dự án theo RULES_INPUT rồi bấm "Lưu"
  Then trang báo "Đã lưu phiên bản 1.", đầu trang "Phiên bản 1 · Lưu lúc 10:00 11/12/2026"
  And form hiện dạng chuẩn RULES_V1 (ticket chữ hoa, tiền tố chữ hoa, từ khoá trùng và dòng trống bị bỏ, mẫu {ten}/{so} hiện là {tên}/{số}, ô ticket mặc định của Core API trống)
  When mai tải lại trang
  Then form vẫn là RULES_V1, phiên bản 1
  And GET /rules trả ruleSet { version: 1, savedAt: "2026-12-11T03:00:00.000Z", rows: RULES_V1 } (đúng thứ tự dòng)
  And calls, myselfCalls, worklogReads của harness Jira không đổi

Scenario: AC-3 Mỗi lần lưu có thay đổi là một phiên bản; không đổi thì giữ phiên bản; Huỷ thay đổi
  Given mai có bộ rule phiên bản 1 = RULES_V1
  When mai thêm mẫu "SM-{số}" cho Sao Mai và bấm "Lưu" (đồng hồ 2026-12-11T04:30:00Z)
  Then trang báo "Đã lưu phiên bản 2.", "Lưu lúc 11:30 11/12/2026"
  When mai bấm "Lưu" lần nữa không sửa gì
  Then trang báo "Không có thay đổi, vẫn là phiên bản 2."; GET /rules trả version 2
  And PUT /rules gửi lại đúng RULES_INPUT kèm mẫu mới, baseVersion 2, trả 200 { changed: false } với version 2 (khác dạng gõ nhưng cùng dạng chuẩn)
  When mai đổi tên "Core API" thành "Core" rồi bấm "Huỷ thay đổi"
  Then form về đúng phiên bản 2, chỉ báo "Có thay đổi chưa lưu" mất, không có request ghi nào

Scenario: AC-4 Lỗi kiểm dòng ánh xạ hiện đúng ô, không lưu gì
  Given mai có bộ rule phiên bản 1 = RULES_V1
  When mai sửa form: xoá ticket log mặc định của Sao Mai (kiểu B), ticket loại việc "họp" thành "SM 2", thêm dự án thứ ba kiểu A tên "sao mai" (trùng, khác hoa thường) với mẫu "X-{số}", thêm loại việc "Họp" thứ hai cho Sao Mai, rồi bấm "Lưu"
  Then trang báo "Có 4 lỗi, chưa lưu." và lỗi dưới đúng ô: rows.0.defaultLogTicket log_ticket_required, rows.0.workTypeTickets.0.ticket invalid_ticket, rows.0.workTypeTickets.1.workType duplicate_work_type, rows.2.project duplicate_project
  And phiên bản vẫn là 1 (đầu trang, và GET /rules); form giữ nguyên những gì mai gõ
  When mai sửa hết bốn lỗi rồi bấm "Lưu"
  Then "Đã lưu phiên bản 2."
  And đổi Sao Mai sang kiểu A với ô ticket mặc định trống thì lưu được (A không bắt buộc ticket mặc định)

Scenario: AC-5 Mẫu tham chiếu: cú pháp hợp lệ và các lỗi
  Given mai đang ở trang rule với một dự án kiểu A "Core API"
  When ô mẫu tham chiếu lần lượt chứa một trong các dòng: "CORE-123", "CORE-{số} x", "CORE-{id}", "CORE-{số", "{tên}{số}", "{số}" rồi bấm "Lưu"
  Then lỗi theo dòng của ô mẫu lần lượt là: pattern_no_placeholder, pattern_whitespace, pattern_unknown_placeholder, pattern_unknown_placeholder, pattern_adjacent_placeholders, pattern_no_literal; không phiên bản nào được tạo
  When ô mẫu để trống
  Then lỗi rows.0.referencePatterns patterns_required
  When ô mẫu chứa các dòng "CORE-{so}", "org/{ten}#{so}", "https://ghes.e2e.test/a.b/{tên}/issues/{số}?x=(1)*", "CORE-{số}" rồi bấm "Lưu"
  Then lưu được; form và GET /rules hiện đúng ba mẫu "CORE-{số}", "org/{tên}#{số}" và mẫu URL nguyên văn ("CORE-{số}" ở dòng cuối trùng dạng chuẩn của dòng đầu nên được gộp)

Scenario: AC-6 Giới hạn và thân request (API)
  Given phiên của mai
  Then PUT /rules với 51 dự án hợp lệ trả 400 invalid_rule_set có { path: "rows", code: "too_many" }
  And một dự án có 11 mẫu → rows.0.referencePatterns too_many; 21 tiền tố → rows.0.signals.jiraPrefixes too_many; tên dự án 101 ký tự → rows.0.project too_long; tên chứa ký tự điều khiển U+0007 → invalid_text; repo "a b" → rows.0.signals.repos.0 has_whitespace; tiền tố "1AB" → invalid_prefix
  And thân thiếu baseVersion, có khoá lạ (vd "userId"), kind "C", rows không phải mảng, JSON hỏng đều trả 400 { error: "invalid_input" }
  And GET /rules?x=1 trả 400 invalid_input
  And sau mọi request trên GET /rules vẫn trả { ruleSet: null }
  And PUT với 50 dự án hợp lệ, mỗi dự án 10 mẫu, 20 loại việc, 20 mục mỗi danh sách dấu hiệu trả 200 version 1

Scenario: AC-7 Hai tab: không ghi đè im lặng
  Given mai có bộ rule phiên bản 1 và mở trang rule ở hai tab A và B
  When ở tab A mai thêm dự án "Ops" (mẫu "OPS-{số}") và lưu
  Then tab A báo "Đã lưu phiên bản 2."
  When ở tab B (vẫn từ phiên bản 1) mai đổi tên "Core API" thành "Core" và lưu
  Then tab B hiện Notice xung đột (có phiên bản 2), form tab B giữ thay đổi của B, GET /rules vẫn là phiên bản 2 có "Ops" và "Core API"
  When ở tab B mai bấm "Tải bản mới nhất"
  Then form tab B là phiên bản 2 (có "Ops", "Core API"), không còn chỉ báo thay đổi chưa lưu
  And PUT /rules với baseVersion null khi đã có bộ trả 409 { error: "version_conflict", current: { version: 2, savedAt } }
  And khi tab B đang có thay đổi chưa lưu, focus lại tab B (dữ liệu tải lại nền) không làm mất thay đổi đó

Scenario: AC-8 Bộ rule là của từng người; quyền
  Given mai có bộ rule RULES_V1
  When an mở /worklog-assistant/rules
  Then an thấy trang trống; GET /rules của an trả { ruleSet: null }
  When an lưu một bộ rule
  Then bộ rule của mai không đổi (vẫn phiên bản của mai); phiên bản của an bắt đầu từ 1
  And admin mở trang rule thấy bộ của chính admin (trống), không thấy bộ của mai
  And response GET /rules của an không chứa "Sao Mai" hay "SMLOG"
  And người không được cấp tool mở /worklog-assistant/rules thấy trang chưa được cấp quyền; GET và PUT /rules trả 403 forbidden
```

```gherkin
Scenario: AC-9 Domain dòng ánh xạ (unit)
  Then chuẩn hoá: trim, NFC (tên dạng NFD được lưu NFC và so trùng đúng), ticket/tiền tố chữ hoa, bỏ phần tử rỗng, gộp trùng giữ lần đầu, giữ thứ tự
  And đủ mọi mã lỗi của D-2 với đường dẫn theo chỉ số của danh sách gửi lên; nhiều lỗi trả đủ, tối đa 100, theo thứ tự đường dẫn
  And B thiếu ticket mặc định → log_ticket_required; A thiếu thì hợp lệ; "" = null
  And parseLogTicket nhận/từ chối đúng cùng bảng ca với isJiraIssueKey của Worklog (sau trim + chữ hoa)
  And biên: 50/51 dòng, 20/21 phần tử, 10/11 mẫu, 0 mẫu, độ dài 100/101 (project), 200/201 (repo), 300/301 (mẫu)

Scenario: AC-10 Domain mẫu tham chiếu (unit)
  Then parseReferencePattern nhận {số}, {tên}, {so}, {ten} và trả dạng chuẩn; ký tự . ? * ( ) [ ] + là ký tự thường
  And thứ tự mã lỗi đúng D-3 (whitespace trước unknown_placeholder trước no_placeholder trước adjacent trước no_literal); { hoặc } lẻ → pattern_unknown_placeholder
  And 093 không có code khớp mẫu với description (ngữ nghĩa D-3 khoá ở 096)

Scenario: AC-11 Use case lưu, đọc, bản chụp (unit)
  Then SaveRuleSet: chưa có bộ + baseVersion null → tạo bộ + phiên bản 1; có bộ + baseVersion đúng → phiên bản kế tiếp; nội dung chuẩn hoá giống hệt → changed false, không ghi
  And baseVersion lệch (lớn hơn, nhỏ hơn, null khi đã có, số khi chưa có) → version_conflict kèm current; lỗi kiểm → không ghi gì
  And savedAt lấy từ Clock; hai người độc lập; một người không bao giờ có hai bộ
  And ReadRuleSetSnapshot.current trả phiên bản lớn nhất; of(owner, id, v) trả đúng phiên bản cũ sau khi đã có phiên bản mới (bất biến); bộ của người khác hoặc phiên bản không có → not_found
  And không dòng log nào, không event

Scenario: AC-12 Repository và migration (unit)
  Then migration mới chạy trên schema 0022, không sửa migration cũ; schemaVersion tăng 1
  And index duy nhất theo owner chặn bộ thứ hai; ID không dùng lại (AUTOINCREMENT); phiên bản trùng (rule_set_id, version) bị chặn
  And content JSON đọc lại bằng hệt; JSON hỏng hoặc sai schema → lỗi lưu trữ, không đoán

Scenario: AC-13 Route và luật kiến trúc (unit)
  Then api-route.test.ts có thêm đúng GET /api/worklog-assistant/rules { access: "read" } và PUT /api/worklog-assistant/rules { access: "self" }, response no-store, lỗi map đúng status
  And L17 mở rộng: logging-rules không import contexts/worklog và ngược lại (code không phải test); logging-rules không import JiraGateway; RuleSetRepository chỉ khai ở application Logging Rules, chỉ SqliteRuleSetRepository cài, chỉ composition-root.ts dựng
  And route của 088–092 không đổi

Scenario: AC-14 Logic web (unit)
  Then form ↔ DTO: ô nhiều dòng tách theo dòng (giữ dòng trống khi gửi), ticket mặc định trống gửi null; ánh xạ path lỗi → ô và "Dòng k" của ô nhiều dòng
  And phát hiện thay đổi chưa lưu so với phiên bản đang làm gốc; tải nền không ghi đè form bẩn
  And nhãn "Lưu lúc HH:mm DD/MM/YYYY" từ ISO theo UTC+7 cố định, giống nhau khi chạy với TZ khác (UTC, Asia/Ho_Chi_Minh, America/Los_Angeles)

Scenario: AC-15 Harness
  Then POST /__test__/reset làm rỗng logging_rule_set, logging_rule_set_version và đặt lại ID; các route /__test__/worklog-assistant/* của 088–092 giữ nguyên
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-8 | e2e | `e2e/specs/093-logging-rules-mapping.spec.ts` (tạo ở bước 3) |
| AC-9, AC-10 | unit | `project-mapping.test.ts`, `reference-pattern.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/logging-rules/domain/` |
| AC-11 | unit | `save-rule-set.test.ts`, `read-rule-set-snapshot.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/logging-rules/application/` |
| AC-12 | unit | `sqlite-rule-set-repository.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/logging-rules/infrastructure/`; test migration có sẵn |
| AC-13 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts` (L17), `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.test.ts` |
| AC-14 | unit | `features/rules/*-logic.test.ts` dưới `apps/app/web/src/tools/worklog-assistant/` |
| AC-15 | unit | `apps/app/src/test-harness/worklog-assistant.test.ts` |
| 088, 089, 090, 091, 092, 049 | e2e đã khoá | phải xanh, **không re-lock** |

Tổng: 15 AC (8 e2e + 7 unit/harness).

> Ghi chú cho e2e-writer: e2e không cần token Jira trừ nhánh "đã kết nối" của AC-1 (dùng lại cách kết nối của 089). AC-3 đổi đồng hồ bằng `POST /__test__/clock` trước lần lưu thứ hai.

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`, context Logging Rules): Bộ rule (`RuleSet`), Phiên bản bộ rule (`RuleSetVersion`), Dòng ánh xạ dự án (`ProjectMapping`), Kiểu dự án A/B (`kind`), Ticket log mặc định (`defaultLogTicket`), Ticket theo loại việc (`workTypeTickets`), Dấu hiệu nhận diện (`signals`), Mẫu tham chiếu (`ReferencePattern`, `{số}`, `{tên}`), Bản chụp bộ rule (`RuleSetSnapshot`, `ReadRuleSetSnapshot`), Xung đột phiên bản bộ rule (`version_conflict`). Tham chiếu làm việc (`WorkReference`) và Ticket log (`LogTicket`) giữ định nghĩa ở vision; vào UL ở 095 khi có dòng nháp.
- **Aggregate / invariant:** `RuleSet` (gốc) + `RuleSetVersion` bất biến. Invariant: mỗi người tối đa một bộ (093); phiên bản tăng liên tục từ 1, không sửa/xoá; mỗi phiên bản đã qua kiểm D-2/D-3; lưu từ phiên bản cũ bị từ chối; chỉ chính chủ đọc/sửa. Không domain event.
- **Port:** `RuleSetRepository` (mới, application Logging Rules). API đọc công bố `ReadRuleSetSnapshot` (port phía Worklog ở 095). `JiraGateway` không đổi.
- **Migration:** một file mới (hai bảng `logging_rule_set`, `logging_rule_set_version`).
- **ADR:** ADR-0045 (Proposed) "Ranh giới Logging Rules / Worklog, bộ rule có phiên bản bất biến, bản chụp theo ID + phiên bản". ADR-0044 không đổi ở 093 (093b thêm endpoint).
- Doc mới `docs/domain/bounded-contexts/logging-rules.md`; `docs/domain/context-map.md` thêm dòng Logging Rules; `docs/domain/bounded-contexts/worklog.md` trỏ sang.

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-12.)_

- **Canvas:** https://claude.ai/artifact/UNjcAL8b3aXHhy2ww44an7 (design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; artboard `<url>#artboard-<tên>`; `bt.css` chép từ canvas 092 + một khối "093"). Canvas 088–092 giữ nguyên, không sửa.
- **Artboard (10):** Main (trang rule · phiên bản 1 vừa lưu · RULES_V1 · mai); Errors (AC-4: 4 lỗi dưới đúng ô, tóm tắt "Có 4 lỗi, chưa lưu."); Empty (AC-1: trống, "Chưa lưu lần nào"); States (`loading` / `load_error`); FieldErrors (lỗi theo dòng của ô mẫu theo AC-5, lỗi cả ô, lỗi dấu hiệu, lỗi ô một dòng, đủ 20 loại việc, đủ 50 dự án + lỗi `rows`); SaveBar (sạch / có thay đổi / đang lưu / đã lưu / không đổi / lỗi kiểm / xung đột / đang tải bản mới nhất / lỗi lưu); HomeLink (trang Kết nối Jira `ready` · khối link sau khối Nhắc log work); HomeLinkUnset (trang Kết nối Jira `unset` · member · khối link); Narrow720 (720px · sidebar ngang · đang sửa); Dark (theme tối · đang sửa · 1 lỗi).

### Bố cục
- **Khối link trên trang "Kết nối Jira" (`/worklog-assistant`):** chỉ ở `data-state` `unset` (sau Notice "Chưa đặt địa chỉ Jira") và `ready` (sau khối "Nhắc log work" của 092); không ở `loading`/`error`; không gọi API thêm; không đổi phần tử, copy hay testid nào đang có. `section.block` (`worklog-home-rules`, `aria-labelledby` h2): h2 `t-title-section` chứa `Link` (`worklog-home-rules-link`, chữ `--ai`, không gạch chân, gạch chân khi hover) "Bộ rule log work" + `IconChevronRight` 14px `aria-hidden`; dưới là `p.t-meta` `--ink-muted` mô tả. Tên truy cập của link đúng "Bộ rule log work".
- **Trang `/worklog-assistant/rules`:** `PageLayout` (`main` mang `data-testid="worklog-rules"`, `data-state` = `loading` | `load_error` | `ready`, `data-version` = phiên bản form đang làm gốc (bỏ thuộc tính khi chưa có bộ), `data-dirty` = `"true"` | `"false"`), `TopbarTitle` "Bộ rule log work". Sidebar không đổi; `nav-worklog-home` có `aria-current="page"` (thêm `/worklog-assistant/rules` vào `activeOn`). Nội dung trong `.page` hiện có (padding `--space-6` `--space-8`, tối đa 880px), cột `gap` `--space-6`, từ trên xuống:
  1. `p.t-meta` `--ink-muted` `tabular-nums` (`worklog-rules-version`): "Phiên bản N · Lưu lúc HH:mm DD/MM/YYYY (giờ VN)" hoặc "Chưa lưu lần nào". Cập nhật theo phiên bản form đang làm gốc (sau lưu 200, sau Tải bản mới nhất).
  2. Giới thiệu (tối đa `--measure`, cột `gap` `--space-3`): `p.t-body` + `dl` lưới `max-content | 1fr` (`gap` `--space-2` `--space-4`, `t-meta`, `dt` 600): Kiểu A, Kiểu B, Mẫu tham chiếu (ví dụ mẫu chữ `--font-mono`, `overflow-wrap: anywhere`).
  3. Danh sách dự án (cột `gap` `--space-4`): mỗi dự án một `section.block` (`worklog-rules-row`, `data-index` = vị trí trong form = chỉ số gửi lên), viền 1px `--border`, `--radius-lg`, padding `--space-4`, cột `gap` `--space-4`:
     - Hàng đầu (`.head`): h2 `t-title-section` "Dự án k · <tên>" (chỉ "Dự án k" khi tên trống; k = `data-index` + 1) + bên phải `Button secondary` `IconX` "Xoá dự án" (`worklog-rules-remove-row`, `aria-label` "Xoá dự án k (<tên>)", chỉ đổi form).
     - Các hàng trường: lưới `168px | minmax(0,1fr)`, `gap` `--space-1` `--space-4`, `align-items: start`; nhãn `t-label` bên trái (padding-top 10px để canh với ô 36px); < 900px: một cột, nhãn trên ô. Theo thứ tự:
       a. "Tên dự án": `input` (`worklog-rules-project`) dáng `.input` của 089 (cao 36px, viền `--border-strong`, `--radius-md`) nhưng chữ `--font-sans`, tối đa 400px, `aria-required="true"`.
       b. "Kiểu log": nhóm `role="radiogroup"` (`aria-labelledby` nhãn), hai `label.option` xếp dọc (min-height `--control-h`), `input type="radio"` 16px `accent-color: var(--ai)` (`worklog-rules-kind-a`, `worklog-rules-kind-b`), chữ `t-body` "**A** — log trên chính ticket đang làm" / "**B** — log vào ticket cố định của dự án". Dự án mới mặc định A.
       c. "Ticket log mặc định": `input` mono (`worklog-rules-default-ticket`), tối đa 220px, `spellcheck=false`; dưới là `p.t-meta` `--ink-muted` gợi ý (cùng `aria-describedby`).
       d. "Ticket theo loại việc": nhóm `role="group"` + `aria-describedby` gợi ý; `p.t-meta` gợi ý; khi có phần tử: hàng tiêu đề cột `t-label` `--ink-muted` `aria-hidden` ("Loại việc", "Ticket") + mỗi cặp một hàng (`worklog-rules-work-type-row`, `data-index`) lưới `1fr | 220px | --control-h`, `gap` `--space-2`: `input` sans (`worklog-rules-work-type`, `aria-label` "Loại việc j"), `input` mono (`worklog-rules-work-type-ticket`, `aria-label` "Ticket của loại việc j"), `IconButton` `IconX` (`worklog-rules-remove-work-type`, label "Xoá loại việc j"); lỗi nằm ngay dưới ô của nó. Không phần tử: `p.t-meta` muted "Chưa có loại việc nào.". Cuối: `Button secondary` `IconPlus` "Thêm loại việc" (`worklog-rules-add-work-type`); đủ 20: nút `disabled` + `p.t-meta` muted bên cạnh.
       e. "Dấu hiệu nhận diện": nhóm `role="group"`; `p.t-meta` gợi ý; lưới `repeat(auto-fit, minmax(180px, 1fr))` `gap` `--space-3` gồm ba ô `textarea` có `label t-label` riêng: "Tiền tố Jira" (`worklog-rules-prefixes`, mono), "Repo" (`worklog-rules-repos`, mono), "Từ khoá" (`worklog-rules-keywords`, sans 15/24); cả ba `aria-describedby` câu gợi ý.
       f. "Mẫu tham chiếu": `textarea` mono (`worklog-rules-patterns`) rộng cả cột + `p.t-meta` gợi ý.
     - `textarea` (mới, trong feature, không vào `shared/ui`): padding `--space-2` `--space-3`, viền 1px `--border-strong`, `--radius-md`, nền `--bg`, chữ `--font-mono` 14/24 (Từ khoá: sans 15/24), `resize: vertical`, `spellcheck=false`, `autocapitalize=off`, `rows` = max(3, số dòng) lúc chạy. Mỗi dòng một mục; gửi nguyên các dòng (kể cả dòng trống).
  4. Hàng "Thêm dự án": `Button secondary` `IconPlus` (`worklog-rules-add-row`); đủ 50: `disabled` + `p.t-meta` muted (`worklog-rules-rows-full`); lỗi đường dẫn `rows` (nếu server trả) hiện ngay sau.
  5. **Trống** (không dự án trong form, kể cả bộ đã lưu với 0 dòng): thay mục 3–4 bằng hộp nền `--surface-1`, `--radius-lg`, padding `--space-6`: `p.t-body` (`worklog-rules-empty`) + nút "Thêm dự án" (`worklog-rules-add-row`).
- **Thanh lưu** (`worklog-rules-savebar`): con cuối của `main`, ngoài `.page`; `position: sticky; bottom: 0`, nền `--bg`, kẻ trên 1px `--border`; bên trong tối đa 880px, padding `--space-3` `--space-8` (< 900px: `--space-3` `--space-4`), cột `gap` `--space-3`:
  1. (Khi xung đột) `Notice variant="warning" role="alert"` (`worklog-rules-conflict`, `data-current-version`) + `actions`: `Button secondary` `IconRetry` "Tải bản mới nhất" (`worklog-rules-reload`; đang tải: `disabled aria-busy="true"`).
  2. Hàng flex `wrap` `align-items: center` `gap` `--space-2` `--space-4`: (khi có thay đổi) nhãn `badge b-warning` "Có thay đổi chưa lưu" (`worklog-rules-dirty`, ngoài vùng live) · `div role="status"` (luôn có trong DOM): `p.t-meta` `IconCheck` (`worklog-rules-saved`, `data-version`, `data-changed`): có thay đổi chữ `--status-ok`, không đổi chữ `--ink-muted` · `div role="alert"` (luôn có trong DOM): tóm tắt `p.t-meta` `--status-failed` `IconWarn` (`worklog-rules-issues`, `data-count`) + `Button ghost` "Tới lỗi đầu tiên" (`worklog-rules-first-error`), hoặc dòng lỗi lưu (`worklog-rules-save-error`, `data-error`) · bên phải (`margin-left: auto`): `Button secondary` "Huỷ thay đổi" (`worklog-rules-discard`) và `Button primary` "Lưu" (`worklog-rules-save`).
- **Luật trạng thái:**
  - Form tách khỏi query (D-7). "Có thay đổi" = form khác form dựng từ phiên bản gốc.
  - "Lưu" bấm được ở `ready` cả khi form sạch (ra "Không có thay đổi…"); vô hiệu khi đang lưu và khi đang có Notice xung đột. "Huỷ thay đổi" vô hiệu khi form sạch, đang lưu, đang tải bản mới nhất.
  - Đang lưu: các trường và nút của form nằm trong `fieldset disabled` (không viền), "Lưu" đổi chữ "Đang lưu…" + `aria-busy="true"`.
  - `200`: form = `ruleSet` trả về (dạng chuẩn), đầu trang cập nhật, hiện câu đã lưu; câu này mất khi form có thay đổi trở lại. Focus ở lại nút Lưu.
  - `400 invalid_rule_set`: lỗi gắn vào ô theo `path` (bảng ánh xạ dưới), ô `aria-invalid="true"` (viền `--status-failed`) và `aria-describedby` = gợi ý + các câu lỗi; ô một dòng: câu lỗi ngay dưới ô; `textarea`: mỗi lỗi theo phần tử một câu "Dòng k: …" (k = chỉ số trong `path` + 1 = dòng thứ k của ô, vì client gửi nguyên dòng), lỗi cả danh sách không có "Dòng k". Câu lỗi `p.t-meta` `--status-failed` + `IconWarn` 14px (`worklog-rules-field-error`, `data-path` = path server trả, `data-code`). Lỗi gắn theo khoá dòng phía client (thêm/xoá dự án hay loại việc không làm lỗi nhảy chỗ); sửa ô nào thì lỗi của ô đó mất; xoá dự án mất lỗi của nó; "Có N lỗi, chưa lưu." đếm lỗi còn lại (lúc vừa nhận = số mục `issues`), ẩn khi N = 0; Huỷ thay đổi, Tải bản mới nhất, lưu thành công xoá mọi lỗi. "Tới lỗi đầu tiên" đưa focus vào ô `aria-invalid` đầu tiên theo thứ tự trang.
  - `409`: Notice xung đột; form giữ nguyên và vẫn sửa được; "Tải bản mới nhất" → tải lại query, xong thì form = bản hiện hành, mất Notice, lỗi và chỉ báo thay đổi; tải lỗi → dòng lỗi `data-error="reload_failed"`, Notice còn.
  - `400 invalid_input`, lỗi mạng, 5xx, phản hồi sai dạng: dòng lỗi `data-error="app_error"`, form giữ nguyên; mất ở lần lưu sau.
  - Focus: "Thêm dự án" → ô "Tên dự án" của thẻ mới; "Xoá dự án" → h2 của thẻ thay chỗ (h2 `tabIndex=-1`), không còn thẻ nào → nút "Thêm dự án"; "Thêm loại việc" → ô "Loại việc" mới; xoá loại việc → ô "Loại việc" kế tiếp, hết thì nút "Thêm loại việc"; Huỷ thay đổi / Tải bản mới nhất xong → h1 (`TopbarTitle` đã `tabIndex=-1`).
- **Ánh xạ path → ô:** `rows.i.project` → Tên dự án · `rows.i.defaultLogTicket` → Ticket log mặc định · `rows.i.workTypeTickets` → dưới danh sách loại việc · `rows.i.workTypeTickets.j.workType` / `.ticket` → ô tương ứng ở hàng j · `rows.i.signals.jiraPrefixes|repos|keywords[.k]` → `textarea` tương ứng · `rows.i.referencePatterns[.k]` → `textarea` mẫu · `rows` → dưới nút Thêm dự án · path khác (vd `rows.i.kind`) → chỉ tính trong N.
- **Đang tải / không tải được:** chưa có dữ liệu → chỉ `p.t-meta role="status" aria-busy="true"` (`worklog-rules-loading`), không đầu trang, form, thanh lưu; lỗi và chưa có dữ liệu → `Notice variant="error" role="alert" flush` (`worklog-rules-load-error`) + `Button secondary` "Thử lại" (`worklog-rules-retry`). Tải lại nền lỗi khi đã có dữ liệu: không đổi gì.
- **720px:** sidebar ngang của shell không đổi; hàng trường thành một cột (nhãn trên ô), cột Ticket của loại việc 160px, ba ô dấu hiệu vẫn ba cột (≥ 180px mỗi ô), thanh lưu xuống dòng khi chật.
- **Theme tối:** chỉ token; canvas dùng `.theme-dark`, code giữ `prefers-color-scheme`. Tương phản (tính theo công thức WCAG từ giá trị token, sáng / tối): `--status-failed` trên `--bg` 7.5:1 / 9.2:1, `--status-warning` trên `--status-warning-bg` 6.3:1 / 7.9:1, `--ai` trên `--bg` 8.5:1 / 8.5:1, `--status-ok` trên `--bg` 6.6:1 / 10.3:1, `--ink-muted` trên `--bg` 6.6:1 / 7.8:1, trên `--surface-1` 6.2:1 / 7.1:1.

### Copy chính xác
| Chỗ | Copy |
|---|---|
| Kết nối Jira: khối link | link "Bộ rule log work" · mô tả "Khai báo một lần các dự án bạn làm: log kiểu A hay B, ticket log, dấu hiệu nhận diện và mẫu tham chiếu. Không cần kết nối Jira." |
| Tiêu đề trang (topbar h1) | "Bộ rule log work" |
| Đầu trang | "Phiên bản N · Lưu lúc HH:mm DD/MM/YYYY (giờ VN)" · "Chưa lưu lần nào" |
| Giới thiệu | "Khai báo các dự án bạn làm để Worklog Assistant biết log work vào đâu. Mỗi lần lưu có thay đổi là một phiên bản mới của bộ rule." · "Kiểu A" "Log trên chính ticket Jira đang làm." · "Kiểu B" "Làm ở chỗ khác (vd issue GHES), log vào ticket Jira cố định của dự án." · "Mẫu tham chiếu" "Cách dự án ghi tham chiếu công việc, với chỗ trống {số} và {tên}. Vd ABC-{số}, sao-mai/{tên}#{số}, https://ghes.example/sao-mai/{tên}/issues/{số}. Không phải regex: dấu . ? * ( là ký tự thường. Khớp một mẫu là đủ." |
| Thẻ dự án | tiêu đề "Dự án k · <tên>" / "Dự án k" · nút "Xoá dự án" (`aria-label` "Xoá dự án k (<tên>)" / "Xoá dự án k") |
| Nhãn trường | "Tên dự án" · "Kiểu log" · "A — log trên chính ticket đang làm" · "B — log vào ticket cố định của dự án" · "Ticket log mặc định" · "Ticket theo loại việc" (cột "Loại việc", "Ticket"; `aria-label` "Loại việc j", "Ticket của loại việc j", "Xoá loại việc j") · "Dấu hiệu nhận diện" · "Tiền tố Jira" · "Repo" · "Từ khoá" · "Mẫu tham chiếu" |
| Gợi ý | ticket mặc định "Bắt buộc với kiểu B, tuỳ chọn với kiểu A. Vd SMLOG-1." · loại việc "Loại việc (vd dev, họp) và ticket log riêng cho loại đó. Tối đa 20." · dấu hiệu "Giúp nhận ra công việc thuộc dự án này. Mỗi dòng một mục, tối đa 20 mục mỗi ô." · mẫu "Mỗi dòng một mẫu, ít nhất 1, tối đa 10. Chỗ trống: {số} là dãy chữ số, {tên} là tên gồm chữ, số, dấu . _ - (gõ {so}, {ten} cũng được)." |
| Nút danh sách | "Thêm loại việc" · "Chưa có loại việc nào." · "Đã đủ 20 loại việc." · "Thêm dự án" · "Đã đủ 50 dự án." |
| Trống | "Chưa có dự án nào. Thêm dự án đầu tiên để khai báo cách log work của bạn." |
| Thanh lưu | "Có thay đổi chưa lưu" · "Huỷ thay đổi" · "Lưu" · "Đang lưu…" · "Đã lưu phiên bản N." · "Không có thay đổi, vẫn là phiên bản N." · "Có N lỗi, chưa lưu." · "Tới lỗi đầu tiên" |
| Xung đột | tiêu đề "Bộ rule vừa được lưu ở nơi khác" · thân "Bản trên app là phiên bản N, lưu lúc HH:mm DD/MM/YYYY (giờ VN). Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó." · khi `current: null`: "Bộ rule trên app hiện chưa có phiên bản nào. Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó." · nút "Tải bản mới nhất" |
| Lỗi lưu | `app_error` "Không lưu được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại." · `reload_failed` "Không tải được bản mới nhất. Kiểm tra app còn chạy rồi thử lại." |
| Đang tải / không tải được | "Đang tải bộ rule…" · tiêu đề "Không tải được bộ rule", thân "Kiểm tra app còn chạy rồi thử lại.", nút "Thử lại" |
| `required` | Tên dự án "Nhập tên dự án." · Loại việc "Nhập loại việc." · Ticket của loại việc "Nhập ticket cho loại việc này." · ô khác "Không được để trống." |
| `too_long` | "Dài quá N ký tự." (N: tên dự án, loại việc, từ khoá 100 · repo 200 · mẫu 300) |
| `too_many` | `rows` "Tối đa 50 dự án." · loại việc "Tối đa 20 loại việc." · tiền tố, repo, từ khoá "Tối đa 20 dòng." · mẫu "Tối đa 10 mẫu." |
| `invalid_text` | "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại." |
| `invalid_ticket` | "Ticket không đúng dạng khoá Jira, vd ABC-123." |
| `invalid_prefix` | "Tiền tố bắt đầu bằng chữ cái, chỉ gồm chữ, số và _, tối đa 50 ký tự, vd ABC." |
| `has_whitespace` | "Repo không được có khoảng trắng." |
| `duplicate_project` | "Trùng tên với một dự án phía trên." |
| `duplicate_work_type` | "Trùng với một loại việc phía trên của dự án này." |
| `log_ticket_required` | "Dự án kiểu B cần ticket log mặc định." |
| `patterns_required` | "Cần ít nhất một mẫu tham chiếu." |
| `pattern_whitespace` | "Mẫu không được có khoảng trắng." |
| `pattern_unknown_placeholder` | "Chỉ dùng chỗ trống {số} hoặc {tên}, dấu { } phải đủ cặp." |
| `pattern_no_placeholder` | "Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}." |
| `pattern_adjacent_placeholders` | "Hai chỗ trống không được đứng liền nhau." |
| `pattern_no_literal` | "Mẫu cần có ký tự cố định ngoài chỗ trống, vd ABC-{số}." |
| Mã lạ | "Giá trị không hợp lệ." |
| Tiền tố dòng | lỗi theo phần tử của `textarea`: "Dòng k: " + câu của mã (vd "Dòng 1: Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}.") |

### data-testid
- **Trang Kết nối Jira:** `worklog-home-rules-link`; **mới ngoài D-10:** `worklog-home-rules` (khối).
- **Trang rule (theo D-10):** `worklog-rules` (`data-state`, `data-version`, `data-dirty`), `worklog-rules-version`, `worklog-rules-empty`, `worklog-rules-row` (`data-index`), `worklog-rules-project`, `worklog-rules-kind-a`, `worklog-rules-kind-b` (trên `input type="radio"`), `worklog-rules-default-ticket`, `worklog-rules-work-type-row` (`data-index`), `worklog-rules-work-type`, `worklog-rules-work-type-ticket`, `worklog-rules-add-work-type`, `worklog-rules-remove-work-type`, `worklog-rules-prefixes`, `worklog-rules-repos`, `worklog-rules-keywords`, `worklog-rules-patterns` (trên `textarea`), `worklog-rules-remove-row`, `worklog-rules-add-row`, `worklog-rules-save`, `worklog-rules-discard`, `worklog-rules-dirty`, `worklog-rules-saved` (`data-version`, `data-changed`), `worklog-rules-issues` (`data-count`), `worklog-rules-field-error` (`data-path`, `data-code`), `worklog-rules-conflict`, `worklog-rules-reload`, `worklog-rules-save-error`, `worklog-rules-load-error`, `worklog-rules-retry`.
- **Mới ngoài D-10:** `worklog-rules-loading`, `worklog-rules-savebar`, `worklog-rules-first-error`, `worklog-rules-rows-full`; thuộc tính `data-current-version` trên `worklog-rules-conflict`, `data-error` (`app_error` | `reload_failed`) trên `worklog-rules-save-error`.
- **a11y:** mỗi thẻ là `section` có tên (h2); nhóm radio `role="radiogroup"`, nhóm loại việc và dấu hiệu `role="group"` có tên; mọi ô có `label` hoặc `aria-label`; nút chỉ biểu tượng có `aria-label` + tooltip; lỗi `aria-invalid` + `aria-describedby`; tóm tắt lỗi và lỗi lưu trong `role="alert"`, câu đã lưu trong `role="status"` (hai vùng luôn có trong DOM); chỉ báo thay đổi có chữ, không chỉ màu.
- **Ghi chú cho implementer:** dùng lại `PageLayout`, `TopbarTitle`, `Button` (primary/secondary/ghost), `IconButton`, `Notice`, `IconX`, `IconPlus`, `IconWarn`, `IconCheck`, `IconRetry`, `IconChevronRight`; `textarea`, `input`, hàng trường và thanh lưu viết trong `features/rules` (CSS module). Không primitive mới ở `shared/ui`, không token mới.

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC / D-7 / D-10** (không mục nào đổi API):
1. Ô nhiều dòng là `textarea` (một ô mỗi danh sách); "Dòng k" = dòng thứ k trong ô kể cả dòng trống, khớp chỉ số `path` vì client gửi nguyên dòng.
2. Đầu trang thêm đuôi "(giờ VN)" như D-10; AC-2 "Phiên bản 1 · Lưu lúc 10:00 11/12/2026" vẫn là chuỗi con (e2e dùng `toContainText`).
3. Dự án mới mặc định kiểu A (API bắt buộc `kind`, AC không nói mặc định).
4. "Lưu" bấm được cả khi form sạch (để có "Không có thay đổi…" của AC-3); vô hiệu khi đang lưu và khi có Notice xung đột (lưu lại chắc chắn 409).
5. Đang lưu: cả form `disabled` (không chỉ nút), để chữ gõ trong lúc chờ không bị form trả về ghi đè.
6. Notice xung đột và mọi phản hồi lưu nằm trong thanh lưu dính đáy (cạnh nút Lưu); form vẫn sửa được khi xung đột; có câu riêng cho `current: null`.
7. Lỗi kiểm gắn theo khoá dòng phía client; sửa ô thì lỗi ô đó mất; "Có N lỗi" đếm lỗi còn lại và ẩn ở 0 (lúc nhận đúng số mục `issues`, AC-4 "Có 4 lỗi"); path không ứng ô nào chỉ tính vào N.
8. Câu lỗi `required` / `too_long` / `too_many` đổi theo ô vì giới hạn mỗi ô khác nhau; có câu cho mã lạ.
9. `400 invalid_input`, mạng, 5xx, phản hồi sai dạng → một dòng `app_error`, form giữ nguyên.
10. Khối link: `section` có h2 chứa link "Bộ rule log work" + câu mô tả, sau khối Nhắc log work (`ready`) / sau Notice (`unset`).
11. Không kiểm gì ở client (form `noValidate`, `aria-required` chỉ để đọc màn hình): một đường lỗi theo server.
12. "Xoá dự án" không hỏi xác nhận (chỉ đổi form; "Huỷ thay đổi" lấy lại).

**Phần thêm ngoài AC:**
1. Nút "Tới lỗi đầu tiên" trong tóm tắt lỗi.
2. Tiêu đề thẻ "Dự án k · <tên>"; `aria-label` của nút xoá có số và tên.
3. Câu "Chưa có loại việc nào.", "Đã đủ 20 loại việc.", "Đã đủ 50 dự án.", các câu gợi ý, đoạn giới thiệu, khối mô tả trên trang Kết nối Jira.
4. Luật focus sau Thêm/Xoá dự án, Thêm/Xoá loại việc, Huỷ thay đổi, Tải bản mới nhất.
5. Dòng lỗi khi "Tải bản mới nhất" thất bại (`reload_failed`).
6. Toàn bộ copy lỗi theo mã, lỗi lưu, đang tải / không tải được.
7. Testid mới: `worklog-home-rules`, `worklog-rules-loading`, `worklog-rules-savebar`, `worklog-rules-first-error`, `worklog-rules-rows-full`; thuộc tính `data-current-version`, `data-error`.

**Không thiết kế (để user quyết nếu muốn):** cảnh báo khi rời trang có thay đổi chưa lưu; thu gọn/mở thẻ dự án khi danh sách dài.

**Token thiếu:** không.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn, chiều cao artboard ước theo bề rộng chữ, font Linux khác Segoe UI); thanh lưu dính đáy chỉ vẽ ở cuối trang trên canvas (cần cha không có `overflow: hidden` để `sticky` chạy); `accent-color` của radio theo trình duyệt; tương phản chỉ tính từ giá trị token, chưa đo trên hình render.

## Ngoài phạm vi
- Kiểm mã ticket qua Jira khi lưu (093b, Câu hỏi 2); kiểm quyền log.
- Instruction văn xuôi, tên bộ, nhiều bộ, chọn bộ đang dùng, xoá bộ (094); Cải thiện bằng AI (098); share/copy (100).
- Xem lịch sử phiên bản, so sánh, khôi phục phiên bản cũ.
- Code khớp mẫu tham chiếu với description, chặn dòng (096); AI dùng bộ rule (095); port phía Worklog đọc bản chụp (095).
- Kiểm tham chiếu có tồn tại trên GHES; token GHES (vision GATE 1).
- Nhập/xuất bộ rule bằng file; kéo thả đổi thứ tự dự án.
- Mục sidebar riêng cho bộ rule (Câu hỏi 1).

## Câu hỏi mở
Orchestrator duyệt GATE theo uỷ quyền; mỗi câu có **mặc định đề xuất** (phương án đơn giản, an toàn nhất).
- [ ] 1. **Lối vào / re-lock:** **mặc định không thêm mục sidebar, không re-lock**: link trên trang "Kết nối Jira", `nav-worklog-home` sáng ở trang rule. Phương án có mục nav "Bộ rule" phải khoá lại 6 khẳng định: 088 dòng 142, 090 dòng 926 và 944, 091 dòng 491, 092 dòng 535 và 559 (thêm testid mới vào `toEqual`), và cho 049 chạy lại (sidebar admin 720px < 450px). Khuyến nghị gộp mục nav "Bộ rule" vào lần re-lock của 095 (trang chat).
- [ ] 2. **Kiểm ticket qua Jira khi lưu:** **mặc định tách thành 093b** (sau 093, song song 094, trước 095; thêm `JiraGateway` đọc một ticket, cảnh báo không chặn lưu, cần kết nối PAT). 093 không gọi Jira, chỉ phụ thuộc 088. Orchestrator thêm dòng 093b vào roadmap nếu duyệt. Phương án khác: giữ trong 093 (vượt cỡ M).
- [ ] 3. **Số bộ mỗi người ở 093:** **mặc định một bộ, tạo ngầm ở lần lưu đầu**; DB sẵn cho nhiều bộ (ID `AUTOINCREMENT`, index duy nhất theo owner sẽ bị 094 xoá).
- [ ] 4. **Phiên bản:** **mặc định mỗi lần lưu có thay đổi = một phiên bản bất biến; lưu không đổi không tạo phiên bản**; không xem lịch sử, không khôi phục.
- [ ] 5. **Hai tab:** **mặc định `baseVersion` + `409 version_conflict`**, nút "Tải bản mới nhất" (bỏ thay đổi chưa lưu), không gộp.
- [ ] 6. **Cú pháp mẫu:** **mặc định hai chỗ trống `{số}`, `{tên}`** (+ bí danh `{so}`, `{ten}`); cần ≥ 1 chỗ trống và ≥ 1 ký tự cố định, không khoảng trắng, không hai chỗ trống liền nhau; ngữ nghĩa khớp D-3 (không phân biệt hoa thường, ăn trọn, chặn đầu chữ/số), code khớp ở 096.
- [ ] 7. **Trường bắt buộc:** **mặc định mỗi dự án ≥ 1 mẫu tham chiếu (cả A và B); B bắt buộc ticket log mặc định, A tuỳ chọn**; dấu hiệu nhận diện tuỳ chọn.
- [ ] 8. **Giới hạn:** **mặc định 50 dự án, 20 loại việc, 20 mục mỗi danh sách dấu hiệu, 10 mẫu**; độ dài: tên dự án / loại việc / từ khoá 100, repo 200, mẫu 300, tiền tố 50.
- [ ] 9. **Trùng:** **mặc định tên dự án và loại việc trùng → lỗi; mục trùng trong danh sách → gộp im lặng**; cùng tiền tố/repo ở hai dự án được phép.
- [ ] 10. **Chuẩn hoá:** **mặc định trim, NFC, ticket và tiền tố chữ hoa, bỏ dòng trống**; server trả dạng chuẩn, form hiện dạng chuẩn sau lưu.
- [ ] 11. **Báo lỗi:** **mặc định trả đủ danh sách lỗi theo đường dẫn** (tối đa 100), web gắn vào từng ô.
- [ ] 12. **Port bản chụp:** **mặc định 093 công bố `ReadRuleSetSnapshot` (application Logging Rules, có unit test); port phía Worklog + adapter ở 095** (người đọc đầu tiên).
- [ ] 13. **Lưu nội dung:** **mặc định JSON một cột cho mỗi phiên bản**; 094 thêm khoá `instruction` theo kiểu chỉ thêm.
- [ ] 14. **Log, event:** **mặc định không dòng log, không domain event**.
- [ ] 15. **Cỡ:** **mặc định M sau khi tách 093b**. Không có đường cắt thêm định sẵn; nếu vượt thì báo trước khi implement phần web.

## Kế hoạch implement
(Mỗi bước một commit `feat(logging-rules): … (093)`; `pnpm test` xanh sau mỗi bước. Không bước nào sửa `e2e/specs/**` của 088–092 hay 049.)
1. **Domain:** `domain/reference-pattern.ts` (`parseReferencePattern`, dạng chuẩn, mã lỗi), `domain/project-mapping.ts` (`parseLogTicket`, chuẩn hoá + kiểm dòng và bộ, giới hạn, đường dẫn lỗi), `domain/rule-set.ts` (nội dung, so bằng nhau, quyết định phiên bản kế tiếp / xung đột) + test (AC-9, AC-10), gồm test đối chiếu `isJiraIssueKey`.
2. **Lưu trữ:** migration `0023-logging-rule-set.sql`; port `RuleSetRepository`; `SqliteRuleSetRepository` + test; L17 (AC-12, phần kiến trúc của AC-13).
3. **Application:** `GetRuleSet`, `SaveRuleSet` (transaction), `ReadRuleSetSnapshot` + test (AC-11).
4. **HTTP + nối:** `GET`/`PUT /rules` trong `worklog-assistant-api.ts`; composition root (cả hai nhánh); `api-route.test.ts`; test harness reset (AC-13, AC-15).
5. **Web:** `features/rules/` (trang, logic form, copy, api, hook), route `/worklog-assistant/rules`, `activeOn` của `nav-worklog-home`, link trên trang "Kết nối Jira"; chạy e2e 093 và 088–092, 049 (AC-1…AC-8, AC-14).
6. **Docs:** hướng dẫn tool `docs/product/tools/worklog-assistant/README.md` (màn hình, API, context, bảng mới); `docs/architecture/testing-harness.md` (reset); ADR-0045 → Accepted + "Ghi nhận khi triển khai"; `docs/domain/bounded-contexts/logging-rules.md` đường dẫn file thật; `apps/app/src/CLAUDE.md` (context mới, L17).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 15 AC (8 e2e + 7 unit), Cần UI có, 15 câu hỏi mở có mặc định; ADR-0045 Proposed, UL, bounded context `logging-rules.md`, context-map, worklog.md |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 15 câu hỏi mở (lối vào bằng link trên trang Kết nối Jira, không mục nav, không re-lock; tách kiểm ticket qua Jira thành 093b, đã thêm dòng 093b vào roadmap, ngoài chiến dịch; mỗi người một bộ rule, phiên bản bất biến, `baseVersion` chống ghi đè giữa tab). |
| 2 Design | 2026-12-12 | designer: canvas https://claude.ai/artifact/UNjcAL8b3aXHhy2ww44an7 (10 artboard), mục UI trong spec; 12 điểm làm rõ, 7 phần thêm ngoài AC; không đổi API |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 12 điểm làm rõ và 7 phần thêm. Xoá dự án không hỏi xác nhận vì chưa lưu tới khi bấm Lưu, và bản cũ vẫn còn trong phiên bản trước. |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/093-logging-rules-mapping.spec.ts`, 8 test (AC-1…AC-8; AC-9…AC-15 là unit); `docs/architecture/testing-harness.md` ghi `/reset` xoá hai bảng mới. Không re-lock file đã khoá. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer, hai lượt. Lượt 1 (server, bước 1–4): domain, migration `0023-logging-rule-set.sql`, repository, `GetRuleSet`/`SaveRuleSet`/`ReadRuleSetSnapshot`, route `GET`/`PUT /rules`, ba luật L17. Lượt 2 (bước 5–6): web `features/rules` (form tách khỏi query qua `rulesReducer`, lỗi theo ô, xung đột phiên bản), khối link trên trang Kết nối Jira, `activeOn` của `nav-worklog-home`; docs (hướng dẫn tool, ADR-0045 Accepted + "Ghi nhận khi triển khai (093)", `logging-rules.md`, CLAUDE.md server/web). Lệch có ghi: test đối chiếu `parseLogTicket` ở `application/` (L7), test reset ở `apps/app/src/test-harness/worklog-assistant.test.ts`. e2e chưa chạy (không có trình duyệt), lần đầu ở CI |
| 5 Verify | 2026-12-12 | Local: typecheck, 4888 unit test, `e2e:lock:check` (43 file), build đều qua. CI (job verify, gồm e2e) xanh ở 6e741f4 và ở 8e08d6e sau khi sửa review (438 e2e passed) |
| 6 Review | 2026-12-12 | reviewer: APPROVE, không must-fix. Đã sửa ở 8e08d6e: trần thân `PUT /rules` (7.255.400 byte, chuỗi thô ≤ 2000) trả 400 `invalid_input`; đọc phiên bản đã lưu chỉ kiểm hình dạng, không kiểm giới hạn hiện hành (ghi ở ADR-0045); `set_kind` B→A xoá lỗi `log_ticket_required`; dòng AC-15 đúng file test. Để lại (nit): thanh Lưu nằm trong `.body`; vi phạm UNIQUE/PK trả 500 thay vì 409 (an toàn vì chỉ một tiến trình) |
