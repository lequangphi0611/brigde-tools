# 053 — Spike GHES cho sub-issue: Sub-issues gốc, tasklist trong body, chi phí quét

- Trạng thái: done
- Tool: translator (lệnh CLI `github-check`, `apps/app/src/tools/translator/cli/github-check/`)
- Context: Tracking (adapter `GhCliGateway` + `fake-gh.mjs`; **không** đổi port `GitHubGateway`, `FakeGitHub`, contract test, poller)
- Cần UI: không

> **Nguồn:** epic `docs/product/epics/member-self-serve.md` mục 6 "M0 song song + M5" (dòng 053 và câu "053 xong khi"), mục 12 câu 8, nguồn web cuối mục 13; dòng 053 của `docs/product/roadmap.md`; quyết định của user ghi ở `.claude/campaigns/member-self-serve.md` (2026-12-16 15:43Z giữ sub-issue/parent issue, tức giữ 054a, 054b; 15:53Z chọn "Mình chạy thử trước": spike chạy tay trên Windows trước 054a). Tiền lệ: spike 110 (`docs/features/110-ghes-assignee-spike/spec.md`, `docs/spikes/ghes-assignee-login.md`). Ràng buộc như 110: GHES 3.20, `gh` CLI, user chạy tay trên máy công ty; mọi dòng in ra **chỉ có mã và số đếm** (không title, body, tên repo, owner, login, hostname, nodeId, URL, số issue); không ghi DB, không gọi Claude, không ghi gì lên GitHub công ty. Hành vi Sub-issues / tracked issues trên GHES 3.20 chưa xác nhận (tài liệu GraphQL GHES 3.20 có nhóm mutation sub-issue là nguồn web, chưa kiểm trên máy công ty), không suy từ github.com.

## User story
Là người phân tích story 054a, tôi muốn chạy trên máy công ty một lệnh chỉ in mã và số để biết GHES có Sub-issues gốc không, board công ty có dùng quan hệ cha/con nào (Sub-issues gốc, tracked issues, tasklist trong body), cỡ của nó (số cha/con, con ngoài board/repo, nhiều con nhất), quét kèm quan hệ tốn thêm bao nhiêu, và (bước tay trên project cá nhân) thêm/bỏ một sub-issue có đẩy `Issue.updatedAt` của cha và con không, để chọn **nguồn** (gốc / tasklist / cả hai / không) và **chỗ đọc** (quét / chi tiết) cho 054a mà không mang dữ liệu công ty ra ngoài.

## Phản biện story (analyst)
1. **Không trùng, không mâu thuẫn vision.** Cùng họ với 110: mở rộng `github-check`, phương thức ngoài port của `GhCliGateway`, `fake-gh.mjs`. Cỡ S.
2. **Query quét của poller giữ nguyên từng byte** (AC-1). Spike dùng query riêng (`operationName` `SubIssueScan`), dựng từ query quét có assignees của poller cộng đoạn quan hệ; `scanQuery` không đổi.
3. **Introspection trước, rồi mới hỏi field.** Query có field không tồn tại thì GraphQL từ chối cả query, nên lệnh hỏi `__type(name: "Issue") { fields(includeDeprecated: true) }` trước và chỉ đưa vào query những field có thật. Có `includeDeprecated` vì tracked issues bị GitHub đánh dấu bỏ dần: field bị deprecated không hiện trong introspection mặc định nhưng vẫn gọi được. Field thiếu → mã `ERR:field_missing` (dữ liệu, exit 0), không vỡ lệnh.
4. **Tasklist đọc từ body**, nên cần body của mọi issue trên board: lệnh quét một lần kèm `body` (số lần gọi = số trang, rẻ hơn lấy chi tiết theo lô 25). Body chỉ ở trong bộ nhớ của process.
5. **Bước tay trên project cá nhân** (như A1 của 110): thêm sub-issue trên issue công ty gửi thông báo và để lại vết. Lệnh từ chối bước tay với project org. Giới hạn: kết quả đo trên repo cá nhân, suy cho repo org trên cùng máy chủ GHES.
6. **Không đo:** đóng/mở một con có đẩy `Issue.updatedAt` của cha không (054a đọc trạng thái con từ chính con); đổi thứ tự con; sub-issue qua board Projects (field "Parent issue"); tracked issues bằng bước tay (đang bị bỏ dần; sửa body chắc chắn đẩy mốc).
7. **Rủi ro chưa kiểm:** Sub-issues trên GHES 3.20 có thể cần header tính năng (`GraphQL-Features: sub_issues`, như giai đoạn preview trên github.com) thì introspection mới hiện field; runner `gh api graphql --input -` không gửi header. Nếu SCHEMA ra `subIssues=no` mà UI GHES có nút sub-issue → ghi lại, xét một lần chạy bổ sung có header (story khác, không làm ở đây).

## Thiết kế

### Hai cờ mới của `github-check`

```
pnpm -s github-check --sub-issues <URL board> [--status-field <tên>] [--repeat <1-5>] [--raw]
pnpm -s github-check --sub-issue-probe <URL project cá nhân> [--status-field <tên>] [--raw]
```

- URL board là URL copy từ trình duyệt (`https://<GH_HOST>/orgs/<org>/projects/<n>` hoặc `/users/<login>/projects/<n>`, cho phép `/views/<k>`, query, fragment), parse bằng `parseProjectUrl` của 013b với `GH_HOST`. URL sai → `github-check FAIL project_url:<invalid_url|wrong_host|not_project_url>`, exit 2, không gọi `gh`.
- Hai cờ không đi cùng nhau, không đi cùng `--owner`, `--number`, `--owner-type`, `--days`, `--max-details`, `--relevance`, `--assign-probe` → `github-check FAIL usage` (exit 2). `--repeat` hợp lệ kèm `--relevance` hoặc `--sub-issues`.
- `--sub-issue-probe` với URL `/orgs/…` → `github-check FAIL probe_needs_user_project`, exit 2, không gọi `gh`.
- Cả hai cờ không in dòng `github-check OK …` và không lấy chi tiết issue.

### Adapter (chỉ `GhCliGateway`, ngoài port)

- `introspectSubIssueSchema()`: một lần gọi `query SubIssueSchema { issue: __type(name: "Issue") { fields(includeDeprecated: true) { name isDeprecated } } mutation: __type(name: "Mutation") { fields(includeDeprecated: true) { name isDeprecated } } }` → tên field của `Issue` và `Mutation` kèm cờ deprecated.
- `scanProjectWithRelations(project, { statusField, fields })`: như `scanProject(…, { assignees: true })` (cùng biến, cùng phân trang) nhưng `operationName` `SubIssueScan` và nhánh `... on Issue` thêm đúng các phần được yêu cầu:
  - `parent` → `parent { id number repository { nameWithOwner } }`
  - `subIssues` → `subIssues(first: 50) { totalCount nodes { id number repository { nameWithOwner } } }`
  - `subIssuesSummary` → `subIssuesSummary { total completed }`
  - `trackedIssues` → `trackedIssues(first: 50) { totalCount nodes { id number repository { nameWithOwner } } }`
  - `trackedInIssues` → `trackedInIssues(first: 1) { totalCount }`
  - `body` → `body`
  Trả `ProjectScan` cộng bảng `nodeId → quan hệ` và `errorPages` (số trang có `errors` đi kèm `data`). Node con null (không có quyền) được giữ là null để đếm.
- `scanQuery`, `scanProject`, `ProjectIssueStamp`, `FakeGitHub`, contract test: **không đổi**. Vòng lặp quét riêng tư nhận thêm một tham số tuỳ chọn (query thay thế + hàm đọc thêm từng Issue); không truyền thì chạy đúng như cũ.

### Dòng output `--sub-issues` (stdout; chỉ mã và số; thứ tự cố định)

```
github-check SUBISSUES SCHEMA subIssues=yes parent=yes subIssuesSummary=yes trackedIssues=deprecated trackedInIssues=deprecated addSubIssue=yes
github-check SUBISSUES NATIVE OK issues=278 parents=12 children=40 listed=40 childOnBoard=35 childOffBoard=4 childNoAccess=1 childOtherRepo=2 withParent=36 parentOffBoard=1 nested=2 maxChildren=9 truncated=0 summaryMismatch=0 errPages=0
github-check SUBISSUES TRACKED ERR:field_missing
github-check SUBISSUES TASKLIST OK issues=278 parents=3 refs=10 refOnBoard=8 refOffBoard=2 refOtherRepo=1 viaHash=5 viaRepoHash=1 viaUrl=4 checked=3 maxRefs=5 tasklistBlocks=0 alsoNative=2 bodyMs=2300 pages=3
github-check SUBISSUES COST OK rel=native runs=3 scanMs=1870 scanMsRel=2100 ratio=1.12 pages=3 pagesRel=3
```

Thứ tự chạy: introspection → quét `NATIVE` (nếu có `subIssues`) → quét `TRACKED` (nếu có `trackedIssues`) → quét kèm `body` (`TASKLIST`) → `--repeat` lần xen kẽ quét của poller / quét kèm quan hệ (`COST`).

| Dòng / trường | Ý nghĩa |
|---|---|
| `SCHEMA` mỗi field | `yes` có · `deprecated` có nhưng bị đánh dấu bỏ · `no` không có. `addSubIssue` là mutation (UI thêm sub-issue có thể có) |
| `NATIVE` | Chỉ khi `subIssues` có. Không có → `NATIVE ERR:field_missing`. Kèm `parent`, `subIssuesSummary` nếu có |
| `issues` | Số Issue trên board |
| `parents` | Issue trên board có `subIssues.totalCount` > 0 |
| `children` | Tổng `subIssues.totalCount` của các cha trên board |
| `listed` | Số node con trả về (≤ 50 mỗi cha) |
| `childOnBoard`, `childOffBoard`, `childNoAccess` | Node con nằm trên board / không trên board / null (token không đọc được) |
| `childOtherRepo` | Node con khác repo với cha (054a không giải `#số` theo repo cha được) |
| `withParent`, `parentOffBoard` | Issue trên board có `parent` khác null; trong đó cha không nằm trên board (`-` nếu GHES không có `parent`) |
| `nested` | Issue trên board vừa là cha vừa là con (cây nhiều tầng) (`-` nếu không có `parent`) |
| `maxChildren` | `subIssues.totalCount` lớn nhất |
| `truncated` | Cha có `totalCount` > số node trả về (bị cắt bởi `first: 50`) |
| `summaryMismatch` | Cha có `subIssuesSummary.total` khác `subIssues.totalCount` (`-` nếu không có `subIssuesSummary`) |
| `errPages` | Số trang có `errors` kèm `data` (lỗi một phần) |
| `TRACKED` | Như `NATIVE` cho `trackedIssues` (chỉ khi có): `parents`, `refs` (tổng `totalCount`), `listed`, `refOnBoard`, `refOffBoard`, `refNoAccess`, `refOtherRepo`, `trackedIn` (issue có `trackedInIssues.totalCount` > 0, `-` nếu không có field), `maxRefs`, `truncated`, `errPages` |
| `TASKLIST` | Dòng task (`- [ ]`, `* [x]`, `+ [X]`, thụt lề được) trong body; mỗi dòng lấy mọi tham chiếu `#số` (cùng repo với issue), `owner/repo#số`, URL issue `https://<GH_HOST>/<owner>/<repo>/issues/<số>` (host khác bỏ qua); bỏ tham chiếu tới chính nó; trùng trong một issue tính một |
| `parents`, `refs` | Issue có ≥ 1 tham chiếu; tổng tham chiếu |
| `refOnBoard`, `refOffBoard`, `refOtherRepo` | Tham chiếu tới issue trên board / không trên board (gồm cả không tồn tại, lệnh không tra) / khác repo với issue chứa nó |
| `viaHash`, `viaRepoHash`, `viaUrl` | Số tham chiếu theo dạng viết |
| `checked` | Tham chiếu nằm trên dòng `[x]` |
| `maxRefs` | Nhiều tham chiếu nhất trong một body |
| `tasklistBlocks` | Issue có khối rào ```` ```[tasklist] ```` (tasklist kiểu beta) |
| `alsoNative` | Tham chiếu cũng là sub-issue gốc (đã liệt kê) của cùng issue; `-` nếu `NATIVE` không OK |
| `bodyMs`, `pages` | Thời gian và số trang của lần quét kèm `body` |
| `COST` | `rel=native` nếu `NATIVE` OK, không thì `rel=tracked` nếu `TRACKED` OK, không thì `COST SKIP no_graph_source`. Quét của poller = đúng query `scanProject(…, { assignees: true })`; quét kèm quan hệ = các field của nguồn đó, không `body` |
| `runs`, `scanMs`, `scanMsRel`, `ratio` | `--repeat` (mặc định 3); trung vị thời gian hai biến thể (ms); `ratio` = `scanMsRel / scanMs`, 2 chữ số, `-` nếu `scanMs` = 0 |
| `pages`, `pagesRel` | Số trang lần cuối mỗi biến thể (phải bằng nhau) |

Lỗi: introspection lỗi → chỉ `github-check FAIL github:<reason>`, exit 1. Một lần quét lỗi → dòng đó là `github-check SUBISSUES <NATIVE|TRACKED|TASKLIST|COST> FAIL github:<reason>`, các dòng sau vẫn chạy (`COST` dùng nguồn còn OK). Có dòng `FAIL` → exit 1; `ERR:field_missing`, `SKIP` là dữ liệu, exit 0.

### Dòng output `--sub-issue-probe` (bước tay; hướng dẫn ra stderr, tiếng Việt, không dữ liệu)

```
(stderr) Bước 1/2: trên web GHES, mở MỘT issue đang mở của bạn trên project này và thêm MỘT issue khác (cũng trên project này) làm sub-issue của nó, rồi nhấn Enter.
github-check SUBPROBE step=add issues=4 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=1 childNotBumped=0 bumpedOther=0
(stderr) Bước 2/2: bỏ sub-issue vừa thêm ở bước 1 (issue con vẫn giữ, chỉ gỡ quan hệ), rồi nhấn Enter.
github-check SUBPROBE step=remove issues=4 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=1 childNotBumped=0 bumpedOther=0
github-check SUBPROBE RESULT add=bumped remove=bumped childAdd=bumped childRemove=bumped
```

- Introspection trước: thiếu `subIssues` hoặc `parent` → một dòng `github-check SUBPROBE SKIP native=ERR:field_missing`, exit 0, không chờ Enter.
- Ba lần quét kèm `parent` + `subIssues` (trước bước 1, sau mỗi Enter), so theo nodeId: `parentChanged` = issue có tập con (nodeId đã liệt kê + `totalCount`) khác; `bumped`/`notBumped` = trong số đó `Issue.updatedAt` mới hơn / không đổi; `childChanged` = issue có `parent` khác; `childBumped`/`childNotBumped` tương tự; `bumpedOther` = mốc mới hơn mà không đổi quan hệ nào.
- `RESULT` mỗi vế: `bumped` · `not_bumped` · `mixed` · `no_change` (cùng luật `probeResult` của 110). Hết stdin trước một lần Enter → `github-check SUBPROBE FAIL no_input`, exit 2. Lỗi `gh` → `github-check FAIL github:<reason>`, exit 1.

### Diễn giải cho 054a (053 xong khi chọn được nguồn và chỗ đọc)

Nguồn (dòng `NATIVE`, `TRACKED`, `TASKLIST` trên board công ty):

| Kết quả | Nguồn cho 054a |
|---|---|
| `NATIVE parents` > 0, `TASKLIST parents` = 0 | Gốc |
| `NATIVE` `ERR:field_missing` hoặc `parents=0`, `TASKLIST parents` > 0 | Tasklist (nếu `TRACKED parents` > 0: đọc quan hệ tracked bằng GraphQL thay vì tự parse body là lựa chọn ở GATE 1 của 054a) |
| Cả hai > 0 | Cả hai, ưu tiên gốc (epic mục 12 câu 8). `alsoNative` gần bằng `refs` → tasklist chỉ lặp lại gốc, chọn gốc |
| Cả hai = 0 (và `TRACKED` không có hoặc = 0) | Không: theo epic bỏ 054a–b; báo user trước khi bỏ (board có thể chưa dùng sub-issue dù GHES có) |

Chỗ đọc:

| Nguồn | Điều kiện | Chỗ đọc |
|---|---|---|
| Gốc | `SUBPROBE add=bumped remove=bumped childAdd=bumped childRemove=bumped` | **Chi tiết** đủ (thêm/bỏ con đẩy mốc của cả cha và con nên poller lấy lại chi tiết). Quét cũng được nếu `ratio` ≤ 2 (ngưỡng ADR-0022) |
| Gốc | Một vế cha `not_bumped`/`mixed`, `ratio` ≤ 2 | **Quét** (bắt buộc) |
| Gốc | Một vế cha `not_bumped`/`mixed`, `ratio` > 2 | Không phương án nào đủ: query nhẹ riêng (chỉ `subIssuesSummary`) hoặc chu kỳ thưa; `/roadmap replan` trước GATE 1 của 054a |
| Gốc | Chỉ vế con (`childAdd`/`childRemove`) không đẩy mốc | Đọc danh sách con ở cha (chi tiết); link "cha" của con lấy ngược từ cha trên board, cha ngoài board (`parentOffBoard`) cần đọc `parent` ở quét |
| Gốc | `no_change` sau hai lần chạy bước tay | Chưa kết luận được: không mở GATE 1 của 054a, báo user |
| Tasklist | (luôn) | **Chi tiết**: body đã có ở pha chi tiết, sửa body là sửa issue (giả định chung của 005b: đổi body đẩy `Issue.updatedAt`) |

Thêm cho 054a: `truncated` > 0 hoặc `maxChildren` > 50 → tăng `first:` hoặc phân trang; `childOffBoard`/`refOffBoard` > 0 → 054b cần thẻ con ngoài board (đã trong phạm vi); `childOtherRepo`/`refOtherRepo` > 0 → read model phải lưu repo của con; `childNoAccess` > 0 → con không đọc được hiện thế nào; `nested` > 0 → panel cần đi nhiều tầng; `summaryMismatch` > 0 hoặc `pages` ≠ `pagesRel` → bất thường, báo lại.

## Acceptance criteria

Không UI → không e2e. Khoá bằng Vitest: `run-github-check.test.ts` (lệnh trong process với `fake-gh.mjs` qua `setupFakeGh`), `sub-issues.test.ts` (hàm thuần), `gh-cli-gateway.test.ts` (adapter + fake gh), `github-check.process.test.ts` (đúng lệnh `pnpm -s`, bỏ qua trên Windows như ca hiện có). Fixture dùng tiền tố `ZZMARK` cho owner, repo, title, body như test hiện có.

```gherkin
Scenario: AC-1 Không cờ mới thì không đổi gì
  Given fixture có quan hệ sub-issue
  When chạy github-check không có --sub-issues, --sub-issue-probe
  Then không có lần gọi SubIssueSchema hay SubIssueScan
  And GhCliGateway.scanProject gửi query đúng từng byte như trước (assignees false và true)

Scenario: AC-2 Introspection: dòng SCHEMA
  Given GHES giả có subIssues, parent, subIssuesSummary, trackedIssues và trackedInIssues bị deprecated, mutation addSubIssue
  When chạy github-check --sub-issues <URL board org>
  Then dòng đầu là "github-check SUBISSUES SCHEMA subIssues=yes parent=yes subIssuesSummary=yes trackedIssues=deprecated trackedInIssues=deprecated addSubIssue=yes"
  And query introspection có fields(includeDeprecated: true)

Scenario: AC-3 Dòng NATIVE với số đếm đúng
  Given board 6 issue: cha A có 3 con (2 trên board, 1 ngoài board khác repo), cha B có 1 con trên board là A (lồng) và 1 con không đọc được, cha C ngoài board có 1 con trên board
  When chạy --sub-issues
  Then dòng NATIVE là "github-check SUBISSUES NATIVE OK issues=6 parents=2 children=5 listed=5 childOnBoard=3 childOffBoard=1 childNoAccess=1 childOtherRepo=1 withParent=4 parentOffBoard=1 nested=1 maxChildren=3 truncated=0 summaryMismatch=0 errPages=0"

Scenario: AC-4 Dòng TRACKED
  Given cùng board có tracked issues (một issue theo dõi 2 issue, một trên board một ngoài board)
  Then dòng TRACKED khớp "github-check SUBISSUES TRACKED OK issues=6 parents=1 refs=2 listed=2 refOnBoard=1 refOffBoard=1 refNoAccess=0 refOtherRepo=0 trackedIn=1 maxRefs=2 truncated=0 errPages=0"
  Given chế độ tracked-missing
  Then dòng TRACKED là "github-check SUBISSUES TRACKED ERR:field_missing" và không query nào có chữ trackedIssues

Scenario: AC-5 Parse tasklist (hàm thuần)
  Given body có "- [ ] #12", "* [x] other/repo#3", "  + [X] https://<GH_HOST>/a/b/issues/7 タイトル", "- [ ] https://github.com/a/b/issues/8", "- [ ] #5 và #12", "#9 không phải dòng task", "- [ ] #<chính nó>", "- [ ]#4" (thiếu khoảng trắng)
  Then tham chiếu là #12 (hash), other/repo#3 (repoHash, checked), a/b#7 (url, checked), #5 (hash); không có #8, #9, chính nó, #4; #12 tính một lần
  And khối ```[tasklist] được đếm là tasklist block

Scenario: AC-6 Dòng TASKLIST
  Given body trên board có tham chiếu tasklist tới issue trên board, ngoài board, khác repo, trùng sub-issue gốc
  Then dòng TASKLIST khớp các số đếm, alsoNative đúng, bodyMs và pages là số
  And khi NATIVE không OK thì alsoNative=-

Scenario: AC-7 Dòng COST
  When chạy --sub-issues --repeat 2
  Then dòng cuối khớp "github-check SUBISSUES COST OK rel=native runs=2 scanMs=<số> scanMsRel=<số> ratio=<số.2 chữ số|-> pages=1 pagesRel=1"
  And 2 lần quét của poller có query đúng như scanProject(…, assignees true) và operationName ScanProject, xen kẽ với 2 lần SubIssueScan không có body, không có trackedIssues
  And khi không có nguồn GraphQL nào OK thì dòng là "github-check SUBISSUES COST SKIP no_graph_source"

Scenario: AC-8 GHES thiếu field
  Given chế độ sub-issues-missing (không có cả năm field quan hệ)
  When chạy --sub-issues
  Then có đúng 5 dòng: SCHEMA toàn "no" (addSubIssue=no), "NATIVE ERR:field_missing", "TRACKED ERR:field_missing", TASKLIST OK, "COST SKIP no_graph_source"
  And không query nào chứa subIssues, parent {, trackedIssues
  And exit 0

Scenario: AC-9 Lỗi
  Given chế độ auth
  Then stdout chỉ là "github-check FAIL github:not_authenticated", exit 1
  Given chế độ sub-issues-disabled (introspection có field, query có subIssues bị từ chối)
  Then dòng NATIVE là "github-check SUBISSUES NATIVE FAIL github:process_failed", TRACKED và TASKLIST vẫn OK, COST dùng rel=tracked, exit 1

Scenario: AC-10 Kiểm đầu vào
  When --sub-issues cùng --owner, --number, --owner-type, --days, --max-details, --relevance, --assign-probe hoặc --sub-issue-probe; hoặc --sub-issues thiếu giá trị
  Then stdout "github-check FAIL usage", stderr có cách dùng với --sub-issues và --sub-issue-probe, exit 2, không gọi gh
  When URL không phải URL project, sai host, hoặc không phải URL
  Then stdout "github-check FAIL project_url:<not_project_url|wrong_host|invalid_url>", exit 2, không gọi gh
  When --sub-issue-probe với URL /orgs/…
  Then "github-check FAIL probe_needs_user_project", exit 2, không gọi gh

Scenario: AC-11 Không rò dữ liệu
  Given owner, repo, title, body, GH_HOST chứa "ZZMARK"
  When chạy --sub-issues và --sub-issue-probe (không --raw) ở mọi chế độ, kể cả nhánh lỗi
  Then stdout và stderr không chứa "ZZMARK"

Scenario: AC-12 Bước tay: thêm và bỏ sub-issue đẩy mốc của cha và con
  Given project user 3 issue OPEN, chưa có quan hệ
  And sau Enter thứ nhất: issue 0 có con issue 1, mốc của cả hai mới hơn
  And sau Enter thứ hai: bỏ quan hệ, mốc của cả hai mới hơn nữa
  When chạy --sub-issue-probe <URL project user>
  Then stdout đúng ba dòng SUBPROBE (add và remove: parentChanged=1 bumped=1 childChanged=1 childBumped=1), RESULT "add=bumped remove=bumped childAdd=bumped childRemove=bumped"
  And stderr có "Bước 1/2" và "Bước 2/2", không dữ liệu; 1 SubIssueSchema + 3 SubIssueScan, exit 0

Scenario: AC-13 Bước tay: không đẩy mốc, thiếu field, hết stdin
  Given quan hệ đổi mà mốc giữ, và một issue khác mốc mới hơn mà không đổi quan hệ
  Then dòng step=add có bumped=0 notBumped=1 bumpedOther=1, RESULT có add=not_bumped
  Given chế độ sub-issues-missing
  Then stdout chỉ "github-check SUBPROBE SKIP native=ERR:field_missing", exit 0, không chờ Enter
  Given stdin hết trước Enter thứ hai
  Then dòng step=add giữ, dòng cuối "github-check SUBPROBE FAIL no_input", exit 2

Scenario: AC-14 Mức process
  Given gh giả đầu PATH
  When spawn "pnpm -s github-check --sub-issues https://ZZhost.example.test/orgs/ZZOWNER/projects/3" ở chế độ ok và sub-issues-missing
  Then 5 dòng SUBISSUES, exit 0, không chứa "ZZ"
  When spawn "pnpm -s github-check --sub-issue-probe https://ZZhost.example.test/users/ZZOWNER/projects/3" với stdin "\n\n"
  Then ba dòng SUBPROBE, RESULT "add=no_change remove=no_change childAdd=no_change childRemove=no_change", exit 0
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts`, `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts` |
| AC-2 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts`, `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts` |
| AC-3 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-4 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-5 | unit (hàm thuần) | `apps/app/src/tools/translator/cli/github-check/sub-issues.test.ts` |
| AC-6 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-7 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-8 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-9 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-10 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-11 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-12 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-13 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts`, `apps/app/src/tools/translator/cli/github-check/sub-issues.test.ts` |
| AC-14 | unit (mức process, bỏ qua trên Windows) | `apps/app/src/tools/translator/cli/github-check/github-check.process.test.ts` |

Kiểm trên máy thật (mục đích của spike, không phải AC): `docs/spikes/sub-issues.md`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): không. "Sub-issue", "issue cha" vào ubiquitous language ở 054a theo nguồn được chọn.
- Aggregate / invariant / event thay đổi: không.
- Port mới hoặc đổi: không. `introspectSubIssueSchema`, `scanProjectWithRelations` là phương thức của `GhCliGateway` dành cho `github-check` (khai báo trong `CheckGateway`). 054a quyết định đưa quan hệ vào `ProjectIssueStamp` (quét) hay `GitHubIssueSnapshot` (chi tiết).
- ADR cần viết: không cho 053. Kết quả là đầu vào ADR nguồn quan hệ cha/con của 054a.

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Đổi port `GitHubGateway`, `FakeGitHub`, contract test, poller, DB, migration (thuộc 054a).
- Header tính năng GraphQL (`GraphQL-Features`) cho runner (Phản biện 7).
- Đo đóng/mở con có đẩy mốc cha; sub-issue qua field "Parent issue" của board; bước tay cho tracked issues/tasklist.
- Tra tham chiếu tasklist ngoài board có tồn tại không (chỉ đếm).
- Thêm dòng vào `pnpm diagnose`.

## Câu hỏi mở
(Orchestrator duyệt mặc định theo uỷ quyền; không câu nào chặn bởi epic.)
1. [x] Cờ nhận URL board thay vì `--owner/--number`? **Mặc định: URL** (user dán từ trình duyệt, ít gõ sai; dùng lại `parseProjectUrl` của 013b). Đã duyệt.
2. [x] `subIssues(first: 50)` / `trackedIssues(first: 50)`? **Mặc định: 50** (100 item × 50 = 5 000 node mỗi trang, dưới giới hạn GraphQL); `truncated`, `maxChildren` cho biết có bị cắt. Đã duyệt.
3. [x] Tasklist đếm mọi tham chiếu trên dòng task hay chỉ dòng chỉ có một tham chiếu? **Mặc định: mọi tham chiếu** trên dòng task (cận trên; người viết hay để `- [ ] #12 タイトル`). Đã duyệt.
4. [x] Kết quả ghi ở file mới `docs/spikes/sub-issues.md`? **Mặc định: có**, như 110. Đã duyệt.

## Kế hoạch implement
(Mỗi bước một commit `feat(053): …` / `docs(053): …`; test trước.)
1. `fake-gh.mjs` + `GitHubFixture.subIssues?`, `trackedIssues?`: operation `SubIssueSchema`, `SubIssueScan` (thêm `parent`, `subIssues`, `subIssuesSummary`, `trackedIssues`, `trackedInIssues`, `body` theo query); chế độ `sub-issues-missing`, `tracked-missing`, `sub-issues-disabled`. `GhCliGateway`: `introspectSubIssueSchema`, `scanProjectWithRelations` (vòng quét nhận tham số tuỳ chọn; AC-1 query poller không đổi).
2. `sub-issues.ts`: hàm thuần (parse tasklist, đếm NATIVE/TRACKED/TASKLIST, so ba lần quét của bước tay, format dòng) + `sub-issues.test.ts`.
3. `run-github-check.ts`: parse `--sub-issues`, `--sub-issue-probe` (+ `USAGE`), luồng hai cờ; test lệnh trong process; process test.
4. Docs: `docs/spikes/sub-issues.md` (cách chạy trên Windows, output mẫu, dòng cần gửi lại, diễn giải, "Lần 1 (chờ user)"); `docs/spikes/diagnose.md` mục "Kiểm adapter GitHub (005a)"; hướng dẫn tool translator mục lệnh riêng; roadmap dòng 053 ghi lệnh đã có, chờ user chạy (không ✅).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | Analyst viết spec (campaign member-self-serve, user 15:53Z chọn "Mình chạy thử trước"). 14 AC (unit + process), Cần UI không, không e2e. 4 câu hỏi mở có mặc định. Không sửa domain/ADR |
| GATE 1 | 2026-12-16 | GATE 1: orchestrator tự duyệt (uỷ quyền), spike không đổi hành vi sản phẩm. Duyệt mặc định cả 4 câu hỏi mở. Trạng thái approved |
| 4–5 Implement + verify | 2026-12-16 | 816979b (spec), 7288d13 (fake gh `SubIssueSchema`/`SubIssueScan` + 3 chế độ, `GhCliGateway.introspectSubIssueSchema`/`scanProjectWithRelations` ngoài port, `sub-issues.ts` hàm thuần, hai cờ của `github-check`, unit + process test), commit docs (`docs/spikes/sub-issues.md`, `docs/spikes/diagnose.md`, hướng dẫn tool translator, roadmap dòng 053). `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh (7073 test), không e2e. Lệch nhỏ so với kế hoạch: gộp bước 1–3 vào một commit code. Spike **chưa xong**: chờ user chạy trên Windows, ghi kết quả vào `docs/spikes/sub-issues.md` mục "Lần 1" |
| 7 Đóng | 2026-12-17 | User chạy bước 1 trên board công ty (02:38Z), kết quả ở `docs/spikes/sub-issues.md` "Lần 1". Kết luận: nguồn Sub-issues gốc, chỗ đọc Quét (`ratio=1.24`), phân trang con (`maxChildren=55`, `truncated=1`), nhiều tầng (`nested=26`), có con ngoài board (7); tasklist chỉ là nhắc `#số` (`tasklistBlocks=0`), không dùng. Bước 2 (probe) chưa chạy, không cần vì `ratio` ≤ 2. |
