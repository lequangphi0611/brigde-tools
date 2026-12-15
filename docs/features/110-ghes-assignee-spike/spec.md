# 110 — Spike GHES cho "liên quan tới tôi": assignees, chi phí quét, tra login

- Trạng thái: done
- Tool: translator (lệnh CLI `github-check`, `apps/app/src/tools/translator/cli/github-check/`)
- Context: Tracking (adapter `GhCliGateway` + `fake-gh.mjs`; **không** đổi port `GitHubGateway`, `FakeGitHub`, contract test, poller)
- Cần UI: không

> **Nguồn:** dòng 110 của `docs/product/roadmap.md`; epic `docs/product/epics/relevant-inbox.md` mục 6.2 (A1–A4), 6.3, Phản biện 6–8, mục 8 (dòng 110, M0) và Nhật ký GATE 3 (5): campaign dừng chờ user chạy spike này trên Windows trước GATE 1 của 105. Ràng buộc epic mục 5: GHES 3.20.12, gh 2.94.0; mọi kiểm trên máy thật **chỉ in mã và số đếm**, user chạy tay rồi gõ lại; **login người dùng là dữ liệu công ty: không in ra** (stdout, stderr không `--raw`, log). Hành vi API GitHub trên GHES 3.20 ở đây chưa xác nhận, không suy từ github.com.

## User story
Là người phân tích story 105 (và 104), tôi muốn chạy trên máy công ty một lệnh chỉ in mã và số để biết (A1) assign/bỏ assign có đẩy `Issue.updatedAt` không, (A2) thêm assignees vào lần quét board tốn thêm bao nhiêu `scanMs`, (A4) có bao nhiêu issue đang mở có assignee mà app chỉ có mốc, và (A3) tra một login trên GHES bằng `gh` có phân biệt được "có" / "không có", để chọn nguồn assignees cho 105 và cách tra login cho 104 mà không mang dữ liệu công ty ra ngoài.

## Phản biện story (analyst)
1. **Không trùng, không mâu thuẫn vision.** Cùng họ với spike S0.2 (`docs/spikes/projects-v2-polling.md`) và cùng cách làm của 005a: mở rộng `github-check`, không ghi DB, không gọi Claude.
2. **Giữ spike nhỏ (S):** không sửa port `GitHubGateway` (quyết định đó thuộc 105 sau khi có số), nên không kéo `FakeGitHub`, contract test ADR-0010, poller. Phần mới chỉ nằm trên `GhCliGateway` (phương thức ngoài port, như `fetchIssueDetailsWithStats` đã có), `fake-gh.mjs` và lệnh `github-check`.
3. **Query quét của poller phải giữ nguyên từng byte** khi không yêu cầu assignees (AC-1). Spike không được làm đổi chi phí hay hình dạng chu kỳ poll đang chạy.
4. **A1 đo trên project cá nhân** (Lần 5 đã đọc được project `ownerType: user` trên GHES), không trên board công ty: assign trên issue công ty gửi thông báo cho đồng nghiệp và để lại vết. Lệnh từ chối bước tay với project org (Câu hỏi 2). Giới hạn: kết quả đo trên repo cá nhân, suy cho repo org trên **cùng** máy chủ GHES (cùng model Issue); ghi rõ giới hạn này khi diễn giải.
5. **A4 không đọc DB:** "issue chỉ có mốc" được xấp xỉ bằng "issue đang mở có `Issue.updatedAt` cũ hơn `--days`" với `--days` = số ngày từ lần đầu app theo dõi board. Đây là **cận trên** (issue mới thêm vào board sau mốc đã được lấy chi tiết một lần dù `Issue.updatedAt` cũ). Chấp nhận vì A4 chỉ cần khi A2 không đạt (epic 6.2), và mở DB làm spike to hơn (Câu hỏi 3).
6. **Rủi ro bước tay:** lệnh chờ người dùng nhấn Enter qua `pnpm -s` trên Windows (stdin) **chưa kiểm**. Có lối dự phòng (mục Thiết kế) và một process test trên Linux.

## Thiết kế

### Hai cờ mới của `github-check`

```
pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên>] [--days <1-30>] [--max-details <1-200>] [--raw] [--relevance [--repeat <1-5>]]
pnpm -s github-check --owner <user> --owner-type user --number <n> [--status-field <tên>] [--raw] --assign-probe
```

- `--relevance` (không tương tác; chạy trên **board công ty**): chạy như cũ (dòng `github-check OK …` không đổi), rồi thêm dòng `ASSIGNEES` (A2, A4) và dòng `LOGIN` (A3).
- `--repeat <1-5>` (mặc định 3): chỉ hợp lệ kèm `--relevance`.
- `--assign-probe` (tương tác; chạy trên **project cá nhân**): chỉ in các dòng `PROBE` (A1); không chạy phần lấy chi tiết, không in dòng `OK`.
- `--relevance` cùng `--assign-probe`, hoặc `--repeat` không có `--relevance` → `github-check FAIL usage` (exit 2, như lỗi đầu vào hiện có).
- `--assign-probe` mà `--owner-type` không phải `user` → `github-check FAIL probe_needs_user_project` (exit 2), **không gọi `gh`**.
- `--days` giữ nghĩa cũ cho dòng `OK`; với `--relevance` nó còn là mốc của `openAssignedOld` (mục A4). Hướng dẫn: đặt `--days` = số ngày kể từ lần đầu app theo dõi board (ngày của dòng `[poll] BASELINE` đầu tiên trong log, hoặc ngày thêm project); không biết thì `30`.

### Adapter (chỉ `GhCliGateway`, ngoài port)

- `scanQuery(ownerField, { withAssignees })`: `withAssignees = false` cho ra **đúng chuỗi query hiện tại**; `true` thêm vào nhánh `... on Issue { … }` đoạn `assignees(first: 20) { totalCount nodes { login } }`. Giữ `operationName: "ScanProject"` và mọi biến như cũ.
- Phương thức mới trên `GhCliGateway` (khai báo trong `CheckGateway` của `run-github-check.ts`, như `fetchIssueDetailsWithStats`):
  - `scanProjectWithAssignees(project, options)` → `ProjectScan` cộng bảng `nodeId → { logins, total }`. Dữ liệu login chỉ ở trong bộ nhớ của process.
  - `lookupUser(login)` → `ok` (kèm login GitHub trả về) | `not_found` | `null` | `err(<GitHubFailureReason>)`. Query `query UserLookup($login: String!) { user(login: $login) { login } }`, login là **biến GraphQL** qua stdin (ADR-0010).
    - `data.user` khác null → `ok`.
    - `data.user` null và mọi `errors[].type` là `NOT_FOUND` → `not_found`. **Phân loại bằng `errorTypes`, không bằng `failureHint`**: thông điệp "Could not resolve to a User …" bị `classifyGhFailure` hiểu là `project_not_found` (mẫu `Could not resolve to an? (Organization|User)`), như cách `fetchIssueByNumber` đã làm.
    - `data.user` null, không có `errors` → `null` (tách riêng để biết GHES trả kiểu nào).
    - Còn lại (errors khác `NOT_FOUND`, hoặc không có `data`) → `err(failureHint ?? "process_failed")` hoặc `err(reason)` của `GitHubFailure`.
  - Login của chính `gh` lấy từ `checkAccess()` (đã có, `viewer { login }`), chỉ giữ trong bộ nhớ.
- Port `GitHubGateway`, `ProjectIssueStamp`, `FakeGitHub`, `github-gateway.contract.ts`: **không đổi**.

### `fake-gh.mjs` và `setupFakeGh`

- `ScanProject`: query có chữ `assignees` → mỗi Issue có thêm `assignees { totalCount nodes { login } }` từ `issue.assignees` của fixture (cùng kiểu đã làm với `title`). Query không có chữ đó → như cũ.
- `UserLookup` (operation mới): login khớp **không phân biệt hoa thường** với `fake-user` (login của `Viewer`) hoặc `fixture.users` (trường tuỳ chọn mới của `GitHubFixture`, mặc định rỗng) → `{ user: { login: <login gốc> } }`; owner của fixture có `ownerType: "user"` cũng tính là user. Không khớp → `{ user: null }` + `errors [{ type: "NOT_FOUND", message: "Could not resolve to a User with the login of '…'." }]`, exit 1 (giống GitHub). Đây là **giả định của fake** về hoa thường; GHES thật trả lời ở trường `selfUpper` của spike.
- Chế độ: `error-partial` mở rộng cho `UserLookup` (`user` null + `FORBIDDEN`, exit 1); `user-null` (mới: `user` null, không errors, exit 0); `assignees-unsupported` (mới: query `ScanProject` có `assignees` → stderr `Field 'assignees' doesn't exist on type 'Issue'`, exit 1; query khác chạy bình thường).
- `setupFakeGh` trả thêm `setFixture(fixture)` để test đổi fixture giữa các lần quét của bước tay.

### Dòng output (stdout; chỉ mã và số)

Không bao giờ in: login (của `gh`, của assignee, login thử), owner, hostname, tên repo, tên field/giá trị Status, nodeId, nội dung. Thứ tự trường cố định như dưới.

**`--relevance`** (ba dòng):
```
github-check OK host=GH_HOST items=286 issues=278 … detailMs=2900
github-check ASSIGNEES OK runs=3 scanMs=1870 scanMsAssignees=2100 ratio=1.12 pages=3 pagesAssignees=3 issues=278 assigned=150 openAssigned=20 openAssignedOld=12 mineOpen=4 maxAssignees=3 over20=0
github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=NOT_FOUND
```

| Trường | Ý nghĩa |
|---|---|
| `runs` | `--repeat`: số lần quét mỗi biến thể, chạy xen kẽ (thường, có assignees, thường, …) để giảm lệch do mạng/ấm máy |
| `scanMs`, `scanMsAssignees` | Trung vị thời gian quét toàn board không / có `assignees` (ms, số nguyên) |
| `ratio` | `scanMsAssignees / scanMs`, 2 chữ số thập phân; `-` nếu `scanMs` = 0 |
| `pages`, `pagesAssignees` | Số trang của lần quét cuối mỗi biến thể (phải bằng nhau) |
| `issues` | Số Issue trên board (lần quét có assignees cuối) |
| `assigned` | Issue có ≥ 1 assignee (mọi trạng thái) |
| `openAssigned` | Issue `OPEN` có ≥ 1 assignee |
| `openAssignedOld` | Issue `OPEN` có ≥ 1 assignee và `Issue.updatedAt` cũ hơn `--days` ngày: xấp xỉ **cận trên** của "issue chỉ có mốc có assignee" (A4) |
| `mineOpen` | Issue `OPEN` có login của `gh` trong assignees (so không phân biệt hoa thường). Chỉ là số, giúp ước lượng cỡ "liên quan" (A6) |
| `maxAssignees` | Nhiều assignee nhất trên một issue (`totalCount`) |
| `over20` | Số issue có `totalCount` > 20 (bị cắt bởi `first: 20`) |
| `self` | Tra login của chính `gh` |
| `selfUpper` | Tra login đó viết HOA toàn bộ; `SKIP` nếu viết hoa không đổi chuỗi |
| `selfUpperCanonical` | Khi `selfUpper=OK`: `yes` nếu GHES trả lại login đúng như `self` (chuẩn hoá hoa thường), `no` nếu trả đúng chuỗi đã gõ; `-` khi `selfUpper` khác `OK` |
| `missing` | Tra login cố định chắc chắn không tồn tại `bridge-tools-no-such-user-7f3a9c` (hằng trong code, không phải dữ liệu công ty) |
| `ownerAsUser` | Tra `--owner` như một user: board org → kỳ vọng `NOT_FOUND` (login org không được coi là login người), board user → `OK` |

Giá trị của mỗi lần tra: `OK` | `NOT_FOUND` | `NULL` | `ERR:<reason>` (`reason` là `GitHubFailureReason`).

Lỗi: phần quét có assignees lỗi → `github-check ASSIGNEES FAIL github:<reason>`; `checkAccess()` lỗi → `github-check LOGIN FAIL github:<reason>`. Mỗi dòng độc lập: dòng này lỗi vẫn chạy dòng sau; có dòng `FAIL` thì exit 1, không thì 0 (một lần tra `ERR:` vẫn là dữ liệu, exit 0). Dòng `OK` đầu lỗi thì như hiện tại: `github-check FAIL github:<reason>`, exit 1, không chạy hai dòng sau.

**`--assign-probe`** (bước tay; hướng dẫn in ra **stderr**, tiếng Việt, không chứa dữ liệu):
```
(stderr) Bước 1/2: trên web GHES, assign CHÍNH BẠN vào MỘT issue đang mở trên board này (cột Assignees của trang issue), rồi nhấn Enter.
github-check PROBE step=assign issues=4 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0
(stderr) Bước 2/2: bỏ assign vừa làm ở bước 1, rồi nhấn Enter.
github-check PROBE step=unassign issues=4 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0
github-check PROBE RESULT assign=bumped unassign=bumped
```
Ba lần quét có assignees: trước bước 1, sau Enter thứ nhất, sau Enter thứ hai. Mỗi dòng `step` so hai lần quét liền nhau, theo `nodeId`:

| Trường | Ý nghĩa |
|---|---|
| `issues`, `open` | Số Issue / Issue `OPEN` ở lần quét sau |
| `assigneeChanged` | Issue có tập assignee khác giữa hai lần quét |
| `bumped` | Trong số đó, `Issue.updatedAt` mới hơn |
| `notBumped` | Trong số đó, `Issue.updatedAt` không đổi |
| `bumpedOther` | Issue `Issue.updatedAt` mới hơn mà assignee không đổi (thay đổi khác xen vào; không tính vào kết luận) |

`RESULT` cho mỗi bước: `bumped` (`assigneeChanged` ≥ 1, `notBumped` = 0) · `not_bumped` (`assigneeChanged` ≥ 1, `bumped` = 0) · `mixed` (cả hai ≥ 1) · `no_change` (`assigneeChanged` = 0: chưa làm, làm trên board khác, hoặc lần quét chưa thấy). Bước tay hoàn tất thì exit 0 bất kể kết quả. Stdin hết (EOF) trước một lần Enter → `github-check PROBE FAIL no_input`, exit 2 (các dòng `step` đã in vẫn giữ). Lỗi `gh` → `github-check FAIL github:<reason>`, exit 1.

Dự phòng nếu `pnpm -s` không chuyển được phím Enter tới lệnh trên Windows: chạy thẳng `pnpm exec tsx apps/app/src/tools/translator/cli/github-check/main.ts <cùng tham số>`.

### Bước tay của user (Windows, máy công ty)

1. `git pull`, `pnpm install`, `GH_HOST` đã đặt như mọi lần.
2. **Board công ty** (`<org>`, số board như cấu hình app), `--days` = số ngày từ lần đầu app theo dõi board (không biết thì `30`):
   `pnpm -s github-check --owner <org> --number <n> --days <d> --relevance`
   Gõ lại **ba dòng** stdout.
3. **Project cá nhân** (project `ownerType: user` đã dùng ở Lần 5; cần ít nhất một issue đang mở trong repo của chính bạn):
   `pnpm -s github-check --owner <login của bạn> --owner-type user --number <n> --assign-probe`
   Làm theo hai dòng hướng dẫn (assign chính mình vào một issue đang mở trên trang issue, Enter; bỏ assign đó, Enter). Gõ lại **ba dòng** `PROBE`. Có `no_change` thì làm lại bước 3 một lần, chờ vài giây trước khi nhấn Enter.
4. Không gõ lại gì từ stderr; không dùng `--raw` trừ khi có `FAIL`/`ERR:` (khi đó tự đọc stderr, không gõ lại).
5. Gửi các dòng cho orchestrator; kết quả ghi vào `docs/spikes/ghes-assignee-login.md` (file do implementer tạo sẵn khung, mục "Lần 1").

### Diễn giải cho GATE 1 của 105 (và 104)

Ngưỡng `ratio` ≤ 2 lấy từ ADR-0022 (chi phí quét tối đa 2 lần trước khi đổi phương án).

| A1 (`RESULT`) | A2 (`ratio`) | Đề xuất cho 105 |
|---|---|---|
| `assign=bumped unassign=bumped` | ≤ 2 | **Đọc assignees ở pha quét** (thêm vào `ProjectIssueStamp`, bổ sung ADR-0010/0022): mỗi chu kỳ thấy assign/bỏ assign của mọi issue, kể cả issue chỉ có mốc và issue đóng; A4 hết cần. Phát hiện "vừa được assign" bằng so tập assignee giữa hai lần quét |
| `bumped` cả hai | > 2 | Đọc assignees ở **pha chi tiết** (đã có, F1): assign đẩy mốc nên poller lấy lại chi tiết. Cần xử lý issue chỉ có mốc: nếu `openAssignedOld` nhỏ (vài chục), lấy chi tiết một lần cho issue `OPEN` chỉ có mốc khi ra mắt 105 (rẻ: `ceil(n/25)` lần gọi); lớn thì ghi Phản biện ở GATE 1 |
| `not_bumped` hoặc `mixed` (ít nhất một bước) | ≤ 2 | **Bắt buộc đọc ở pha quét** (pha chi tiết không biết khi nào assignee đổi) |
| `not_bumped` / `mixed` | > 2 | Không phương án nào ở trên đủ: xét query riêng chỉ `assignees` cho issue `OPEN` qua `nodes(ids:)` mỗi chu kỳ (board công ty ~23 issue mở, Lần 4) hoặc chu kỳ thưa hơn; đưa về `/roadmap replan` trước GATE 1 của 105 |
| `no_change` sau hai lần | bất kỳ | Chưa kết luận được A1: không mở GATE 1 của 105, báo user |

Thêm cho 105: `over20` > 0 → tăng `first:` hoặc chấp nhận cắt (ghi ở spec 105). `pages ≠ pagesAssignees` → bất thường, báo lại.

| A3 (dòng `LOGIN`) | Đề xuất cho 104 |
|---|---|
| `self=OK missing=NOT_FOUND` | Tra login bằng GraphQL `user(login:)` qua `gh` (cùng runner, phân loại bằng `errorTypes`): khớp = `OK`, không có = `NOT_FOUND`, còn lại = "không kiểm được" |
| `missing=NULL` | Như trên, nhưng "không có" gồm cả `NULL` |
| `self` hoặc `missing` = `ERR:<…>` | GraphQL `user(login:)` không dùng được với token hiện có: 104 xét REST `users/<login>` (cần thêm đường gọi `gh api <path>` vào runner và fake gh) |
| `selfUpper=OK` | GHES tra không phân biệt hoa thường; `selfUpperCanonical=yes` → 104 lưu/hiện login theo bản GHES trả về và so assignee không phân biệt hoa thường. `selfUpper=NOT_FOUND` → 104 phải so đúng hoa thường người dùng gõ |
| `ownerAsUser=NOT_FOUND` (board org) | Login của org không bị coi là khớp. `OK` → 104 phải chặn thêm (kiểm kiểu chủ sở hữu) |

`mineOpen` không quyết định gì; ghi lại làm mốc cho A6 (epic mục 3.1).

## Acceptance criteria

Không UI → không e2e. Khoá bằng Vitest: `run-github-check.test.ts` (lệnh trong process với `fake-gh.mjs` qua `setupFakeGh`, như các AC hiện có), `gh-cli-gateway.test.ts` (adapter + fake gh), và một ca ở `github-check.process.test.ts` (đúng lệnh `pnpm -s`, bỏ qua trên Windows như ca hiện có). Fixture dùng tiền tố `ZZMARK` cho owner, login, repo, title như test hiện có.

```gherkin
Scenario: AC-1 Không cờ mới thì không đổi gì
  Given fixture board org có issue có assignees
  When chạy github-check không có --relevance và --assign-probe
  Then stdout chỉ có một dòng "github-check OK host=GH_HOST …" đúng định dạng hiện tại
  And mọi lần gọi ScanProject đã ghi lại có query không chứa chữ "assignees"
  And không có lần gọi UserLookup
  And GhCliGateway.scanProject (đường của poller) gửi query đúng từng byte như trước khi có 110

Scenario: AC-2 --relevance in dòng ASSIGNEES với số đếm đúng
  Given fixture board org 10 issue: 6 OPEN, trong đó 4 có assignee (2 cũ hơn --days, 1 có login của gh viết khác hoa thường, 1 có 3 assignee), 2 CLOSED có assignee
  When chạy github-check --days 7 --relevance --repeat 2
  Then dòng thứ hai khớp "github-check ASSIGNEES OK runs=2 scanMs=<số> scanMsAssignees=<số> ratio=<số.2 chữ số> pages=1 pagesAssignees=1 issues=10 assigned=6 openAssigned=4 openAssignedOld=2 mineOpen=1 maxAssignees=3 over20=0"
  And có đúng 1 + 2×2 lần gọi ScanProject, xen kẽ không assignees / có assignees sau lần đầu
  And exit 0

Scenario: AC-3 Tính trung vị, ratio và over20 (hàm thuần)
  Given các thời gian quét [500, 700, 600] và [900, 800, 1000]
  When tính dòng ASSIGNEES
  Then scanMs=600 scanMsAssignees=900 ratio=1.50
  And khi scanMs = 0 thì ratio=-
  And một issue có totalCount 25 (nodes 20) làm over20=1 và maxAssignees=25

Scenario: AC-4 --relevance in dòng LOGIN
  Given gh đăng nhập là "fake-user", board thuộc org
  When chạy github-check --relevance
  Then dòng thứ ba là "github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=NOT_FOUND"
  And mỗi lần UserLookup đưa login qua biến GraphQL trong stdin, không có trong argv hay chuỗi query
  And với board user (owner có trong fixture như user) thì ownerAsUser=OK

Scenario: AC-5 Phân loại kết quả tra login
  Given fake gh trả user null kèm lỗi NOT_FOUND "Could not resolve to a User …"
  Then lần tra đó là NOT_FOUND (không phải ERR:project_not_found)
  Given chế độ error-partial (FORBIDDEN)
  Then mọi lần tra là ERR:<reason> và exit vẫn 0
  Given chế độ user-null (user null, không errors)
  Then mọi lần tra là NULL
  Given login của gh viết hoa không đổi chuỗi (vd. toàn chữ số)
  Then selfUpper=SKIP selfUpperCanonical=-

Scenario: AC-6 Lỗi từng phần của --relevance
  Given chế độ assignees-unsupported
  When chạy github-check --relevance
  Then dòng một là "github-check OK …", dòng hai là "github-check ASSIGNEES FAIL github:process_failed", dòng ba là dòng LOGIN bình thường
  And exit 1
  Given chế độ auth
  Then stdout chỉ là "github-check FAIL github:not_authenticated", exit 1

Scenario: AC-7 Không rò dữ liệu
  Given owner, login của assignee, login trong fixture.users, repo, title đều chứa "ZZMARK"
  When chạy --relevance và --assign-probe (không --raw), kể cả nhánh lỗi
  Then stdout và stderr không chứa "ZZMARK" và không chứa "fake-user"

Scenario: AC-8 Bước tay: assign và bỏ assign có đẩy mốc
  Given project user có 3 issue OPEN, không ai được assign
  And sau Enter thứ nhất fixture đổi: một issue thêm assignee "fake-user" và Issue.updatedAt mới hơn
  And sau Enter thứ hai fixture đổi: issue đó bỏ assignee và Issue.updatedAt mới hơn nữa
  When chạy github-check --owner-type user --assign-probe
  Then stdout có đúng ba dòng:
    "github-check PROBE step=assign issues=3 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0"
    "github-check PROBE step=unassign issues=3 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0"
    "github-check PROBE RESULT assign=bumped unassign=bumped"
  And stderr có hai dòng hướng dẫn "Bước 1/2" và "Bước 2/2", không dữ liệu
  And có đúng 3 lần gọi ScanProject có assignees, không gọi IssueDetails, exit 0

Scenario: AC-9 Bước tay: không đẩy mốc, không thay đổi, thay đổi xen vào
  Given ở bước 1 assignee đổi nhưng Issue.updatedAt giữ nguyên, và một issue khác có Issue.updatedAt mới hơn mà assignee không đổi
  And ở bước 2 không có gì đổi
  Then dòng step=assign có assigneeChanged=1 bumped=0 notBumped=1 bumpedOther=1
  And RESULT là "assign=not_bumped unassign=no_change"
  And khi bước 1 có hai issue đổi assignee, một đẩy mốc một không, thì assign=mixed

Scenario: AC-10 Kiểm đầu vào của cờ mới
  Given không đặt --owner-type user
  When chạy --assign-probe
  Then stdout "github-check FAIL probe_needs_user_project", exit 2, không có lần gọi gh nào
  When chạy --relevance --assign-probe, hoặc --repeat 3 không có --relevance, hoặc --repeat 0 / 6 / abc
  Then stdout "github-check FAIL usage", stderr in cách dùng có --relevance, --repeat, --assign-probe, exit 2

Scenario: AC-11 Bước tay: hết stdin
  Given stdin kết thúc trước Enter thứ hai
  When chạy --assign-probe
  Then dòng step=assign đã in giữ nguyên, dòng cuối là "github-check PROBE FAIL no_input", exit 2

Scenario: AC-12 Mức process: Enter đi qua pnpm -s
  Given gh giả đầu PATH, fixture project user không đổi
  When spawn "pnpm -s github-check --owner ZZOWNER --owner-type user --number 3 --assign-probe" với stdin "\n\n"
  Then stdout có ba dòng PROBE, dòng cuối "github-check PROBE RESULT assign=no_change unassign=no_change", exit 0
  And stdout và stderr không chứa "ZZ"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts`, `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts` |
| AC-2 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-3 | unit (hàm thuần) | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-4 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts`, `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts` |
| AC-5 | unit | `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts`, `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-6 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-7 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-8 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-9 | unit (hàm thuần + lệnh) | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-10 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-11 | unit | `apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts` |
| AC-12 | unit (mức process, bỏ qua trên Windows) | `apps/app/src/tools/translator/cli/github-check/github-check.process.test.ts` |

Kiểm trên máy thật (không phải AC, là mục đích của spike): mục "Bước tay của user".

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): không. Spike không đưa khái niệm domain; "Liên quan tới tôi", "GitHub login của tôi" được thêm ở 104/105 theo đề xuất thuật ngữ của epic.
- Aggregate / invariant / event thay đổi: không.
- Port mới hoặc đổi: không. `scanProjectWithAssignees`, `lookupUser` là phương thức của adapter `GhCliGateway` dành cho `github-check` (khai báo trong `CheckGateway`), không thuộc `GitHubGateway`. 105 quyết định đưa assignees vào `ProjectIssueStamp` hay không; 104 quyết định port tra login (Identity & Access hay translator, ADR cần viết 2 của epic) và có thể dùng lại `lookupUser`.
- ADR cần viết: không cho 110. Kết quả là đầu vào của ADR 3 epic (nguồn assignees, bổ sung ADR-0010/0022) ở 105 và ADR 2 ở 104.

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Đổi port `GitHubGateway`, `FakeGitHub`, contract test, poller, DB, migration (thuộc 105).
- Đọc `app.db` để đếm đúng "issue chỉ có mốc" (Câu hỏi 3).
- Tra login của người khác bằng cờ (`--lookup <login>`) (Câu hỏi 9; 104 làm trong app).
- Đo assign qua trường Assignees trên board Projects (chỉ đo trên trang issue); đo trên repo org.
- Mention team, tác giả issue, review request.
- Thêm dòng mới vào `pnpm diagnose`.

## Câu hỏi mở
(Orchestrator chọn mặc định nếu epic không chặn; mỗi câu ghi mặc định đề xuất và lý do. Không câu nào chặn bởi epic.)
1. [ ] Hai cờ (`--relevance` không tương tác + `--assign-probe` tương tác) hay một cờ gộp? **Mặc định: hai cờ.** Lý do: hai lần chạy trên hai board khác nhau (công ty / cá nhân); gộp thì phải bắt người dùng làm bước tay trên board công ty hoặc chạy hai lần cùng cờ.
2. [ ] `--assign-probe` chỉ cho `--owner-type user`? **Mặc định: bắt buộc** (`probe_needs_user_project`). Lý do: assign trên board công ty gửi thông báo cho đồng nghiệp và để lại vết; epic chốt "project cá nhân". Giới hạn: kết quả suy cho repo org trên cùng GHES.
3. [ ] A4 xấp xỉ bằng `--days` (không đọc DB) hay mở `app.db` chỉ đọc để đếm đúng issue chỉ có mốc? **Mặc định: xấp xỉ, cận trên.** Lý do: giữ cỡ S, không kéo storage vào `github-check`; A4 chỉ cần khi A2 không đạt; board công ty chỉ ~23 issue mở (Lần 4) nên cận trên cũng đủ quyết.
4. [ ] Tra login bằng GraphQL `user(login:)` hay REST `users/<login>`? **Mặc định: GraphQL.** Lý do: giữ một runner `gh api graphql --input -` (ADR-0010) và fake gh hiện chỉ hiểu lệnh này; spike sẽ cho biết có cần REST không (bảng diễn giải A3).
5. [ ] Login thử "không tồn tại" là hằng cố định `bridge-tools-no-such-user-7f3a9c` hay sinh ngẫu nhiên? **Mặc định: hằng cố định** (hợp lệ cú pháp, ≤ 39 ký tự, không `_`; chạy lại cho cùng kết quả; không phải dữ liệu công ty).
6. [ ] Ngưỡng A2 = `ratio` ≤ 2 trên trung vị `--repeat 3`? **Mặc định: có** (ngưỡng ADR-0022 đã dùng cho 023; 3 lần xen kẽ đủ khử nhiễu với board ~3 trang, mỗi lần quét ~0,5–2 s).
7. [ ] `assignees(first: 20)`? **Mặc định: 20** (như pha chi tiết, F1); `over20` cho biết có bị cắt.
8. [ ] Ghi kết quả vào file mới `docs/spikes/ghes-assignee-login.md` hay thêm "Lần 7" vào `docs/spikes/projects-v2-polling.md`? **Mặc định: file mới** (analyst của 104/105 đọc một chỗ; file cũ là spike polling S0.2). File mới dẫn chéo sang file cũ.
9. [ ] Thêm cờ tra login bất kỳ (`--lookup <login>`) để thử login của member? **Mặc định: không.** Lý do: login đồng nghiệp là dữ liệu công ty, không cần cho quyết định; 104 tra trong app.
10. [ ] In `mineOpen` (số issue mở assign cho tài khoản `gh`)? **Mặc định: có.** Lý do: chỉ là số, rẻ, cho mốc cỡ "liên quan" (A6) trước khi có 105.

## Kế hoạch implement
(Mỗi bước một commit `feat(tracking): … (110)` / `docs(110): …`; test trước.)
1. `fake-gh.mjs` + `GitHubFixture.users?` + `setupFakeGh().setFixture`: assignees trong `ScanProject` khi query yêu cầu, operation `UserLookup`, chế độ `user-null`, `assignees-unsupported`, mở rộng `error-partial`. Kiểm: các test hiện có của gateway và `github-check` vẫn xanh (fixture cũ không có `users`).
2. `GhCliGateway`: `scanQuery(…, { withAssignees })` (test AC-1: query của `scanProject` không đổi từng byte, so với chuỗi chụp trước khi sửa), `scanProjectWithAssignees`, `lookupUser` (AC-4 phần adapter, AC-5).
3. Hàm thuần trong `run-github-check.ts`: trung vị, `ratio`, số đếm assignees, `formatAssigneesLine`, `formatLoginLine`, so hai lần quét (`compareScans`), `probeResult`, `formatProbeLine` (AC-3, phần thuần của AC-9).
4. `runGithubCheck`: parse `--relevance`, `--repeat`, `--assign-probe` (+ `USAGE`), luồng `--relevance` (AC-2, AC-4, AC-6, AC-7, AC-10).
5. Luồng `--assign-probe` với `waitForUser` tiêm qua `RunGithubCheckOptions` (stderr hướng dẫn, `no_input`) (AC-8, AC-9, AC-11); `main.ts` cài `waitForUser` bằng `node:readline` trên `process.stdin`.
6. Process test `--assign-probe` với stdin `"\n\n"` (AC-12).
7. Docs: `docs/spikes/diagnose.md` mục "Kiểm adapter GitHub (005a)" thêm cách chạy và bảng trường của hai cờ; tạo `docs/spikes/ghes-assignee-login.md` (mục đích, lệnh, bảng diễn giải của spec này, mục "Lần 1 (chờ user)" trống); `docs/product/tools/translator/README.md` mục "Lệnh riêng" thêm hai cờ. Kiểm: `pnpm verify` xanh (kể cả `scripts/docs`).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | Analyst viết spec draft (campaign relevant-inbox, quyền uỷ toàn bộ). Cần UI: không. 10 câu hỏi mở, có mặc định. Không sửa domain/ADR |
| 1 Phân tích + GATE 1 | 2026-12-15 | Analyst: 12 AC (unit + process), Cần UI không. Orchestrator duyệt theo quyền uỷ campaign: mặc định cả 10 câu hỏi mở (hai cờ `--relevance`/`--assign-probe`; probe chỉ project user; A4 xấp xỉ; GraphQL `user(login:)`; ngưỡng ratio ≤ 2; kết quả ở `docs/spikes/ghes-assignee-login.md`). Không có e2e nên không có GATE 3 |
| 4 Implement | 2026-12-15 | b550ca5..d2a9a95 (fake gh, gateway ngoài port, hàm thuần, `--relevance`, `--assign-probe`, process test, docs). Lệch nhỏ: biến `FAKE_GH_VIEWER_LOGIN` cho fake gh; `mineOpen=-` khi không lấy được login của `gh` (dòng LOGIN khi đó là `FAIL github:<reason>`); trung vị số lần chẵn = trung bình làm tròn |
| 6 Review | 2026-12-15 | APPROVE, 2 nit: sửa nit 1 (lỗi tra login thiếu `type` không ra `project_not_found`); nit 2 ghi ở dòng trên (`mineOpen=-`) |
| 5 Verify | 2026-12-15 | 6229 unit xanh, e2e lock OK; không có e2e. Phần chạy trên GHES là việc tay của user, kết quả ghi vào `docs/spikes/ghes-assignee-login.md` |
