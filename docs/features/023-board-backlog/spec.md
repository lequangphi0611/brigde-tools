# 023 — Backlog: xem toàn bộ issue trên board

- Trạng thái: done
- Context: Tracking (mở rộng `ProjectIssueStamp` của port `GitHubGateway`, entity mới `IssueCard` + migration `0011`, `PollCycle` ghi thẻ issue, `LoadIssueOnDemand.load(issueId)`); read model `BacklogQuery` (ADR-0013, ghép Tracking + Translation); web: trang `/backlog` trong tool translator + mục sidebar
- Cần UI: có (trang mới `/backlog`, mục sidebar "Backlog"; xem mục UI, chờ bước design)

> **Đổi bởi 048:** vắng `project` = project đang xem hiệu lực (không còn "`seq` nhỏ nhất" riêng của Backlog); `project` không còn trên URL, chỉ còn là link chuyển project (AC-14 đổi). Xem `docs/features/048-single-viewing-project/spec.md`.
>
> **Nguồn:** dòng 023 của `docs/product/roadmap.md` (user thêm ở GATE 1 của 011; làm sau 013a, user chốt 2026-12-02): "Backlog: xem toàn bộ issue trên board, kể cả issue chỉ có mốc. Mở rộng `scanProject` lấy title/số/repo (sửa port 005a, contract test, `GhCliGateway`) để liệt kê. Phần lấy chi tiết theo yêu cầu đã làm ở 011 (`LoadIssueOnDemand`, ADR-0018), 023 chỉ dùng lại khi bấm mở / Dịch ngay ở issue chỉ có mốc. 008 AC-19 đã khoá: danh sách `/` không có issue chỉ có mốc → backlog là màn riêng". Cỡ M, phụ thuộc 011, 008, 013a (xong).
>
> **User chốt trước khi phân tích (2026-12-02):** backlog là **màn riêng** (không đụng 008 AC-19), lọc theo project bằng `?project=`, phải tính cho nhiều project.
>
> **Uỷ quyền:** user giao orchestrator tự duyệt GATE. Mọi câu hỏi mở có "Khuyến nghị:"; mục "Quyết định đề xuất" là phương án analyst chọn, orchestrator chốt ở GATE 1.

## User story
Là người dùng theo dõi một hoặc nhiều board Projects v2 tiếng Nhật, tôi muốn xem **mọi issue đang nằm trên một board** (kể cả issue cũ app mới chỉ ghi mốc, issue đã đóng), có số issue, title và trạng thái theo dõi, rồi tải nội dung một issue chỉ có mốc bằng một cú bấm để đọc và Dịch ngay, để không phải mở GitHub hay chép URL từng issue khi muốn đọc backlog cũ.

## Phản biện story (analyst)
Đã đọc code ngày 2026-12-02: `github-gateway.port.ts`, `gh-cli-gateway.ts` (query `ScanProject`), `test-harness/fakes.ts` (`FakeGitHub`), `github-gateway.contract.ts`, `poll-cycle.ts`, `load-issue-on-demand.ts`, `refresh-issue.ts`, `diff-contents.ts`, `tracking-repository.port.ts`, migration `0003`/`0008`/`0009`/`0010`, `queries/issue-list.ts`, `queries/issue-page.ts`, `server/app.ts`, `web/src/tools/translator/{routes,tool}.ts`, `features/onboarding/onboarding-guard.ts`, `features/open-issue/open-issue-error.ts`, e2e đã khoá 008, 011, 013a, 022.

1. **Không trùng story khác, không mâu thuẫn vision.** Inbox (`/`, 008/010) là "issue đã tải nội dung, mới cập nhật trước" trên mọi project; backlog là "mọi issue đang nằm trên **một** board". Lọc Inbox theo project (`/?project=`) vẫn là 010. Unlisten/listen project (018), xoá project (016) không đụng.
2. **Rủi ro reviewer 013a #1 — `listIssues(projectId)` / `lastSeen(projectId)` tính cả `on_board = 0`.** Backlog **không** dùng hai phương thức đó. Thêm phương thức đọc riêng `listOnBoard(projectId)`: chỉ hàng `project_issue` có `on_board = 1` của project **đang theo dõi** (`removed_at IS NULL`). Project đã bỏ không có backlog (Quyết định 2). Không đổi nghĩa `listIssues`/`lastSeen` (người dùng của chúng là `PollCycle`/009).
3. **Rủi ro #2 — đóng theo board (`project_issue.closed`) hay đóng hiệu lực (`issue.closed`).** Backlog là góc nhìn của **một board**, nên lọc Mở/Đóng và nhãn "Đóng" dùng **đóng trên board này** (`project_issue.closed`, theo `CloseRule` của project đó), khớp với cột Status người dùng thấy trên GitHub. Ca lệch duy nhất có thể xảy ra: đóng ở board này nhưng mở ở board khác → issue vẫn được theo dõi (đóng hiệu lực = false); dòng đó nằm ở "Đóng" của board này và "Mở" của board kia. Không hiển thị đóng hiệu lực trên backlog (trang issue đã có hộp "Đã đóng" theo đóng hiệu lực). Ca ngược (mở ở đây, đóng hiệu lực) không thể xảy ra theo định nghĩa `effectiveClosed`.
4. **Rủi ro #3 — issue chỉ có mốc không có `repo`/`number`/`title`; lưu ở đâu, đừng ghi đè.** Phương án đã cân nhắc:
   - a. Ghi vào cột `issue.repo/number/url` khi đang null + title vào bảng `content`: phá invariant "issue chỉ có mốc → `repo`/`number`/`url` null, không có `Content`" mà nhiều nơi dựa vào: 008 AC-13 (đã khoá) khẳng định trang issue chỉ có mốc **không** có link GitHub (`issue-github-link` count 0) — trang dựng link từ `issue.url`; `IssueContentReader.readAll` (011) trả `contents: []`; `translateNow.count` = 0; `diffContents` với `contentsLoaded = false` sẽ ghi đè title im lặng. Loại.
   - b. Cột mới trên `issue` (`card_title`, …): `saveIssue` ghi đè mọi cột trừ vài ngoại lệ → thêm ngoại lệ thứ ba, dễ sót. Loại.
   - c. **Bảng riêng `issue_card`** (Thẻ issue, `IssueCard`): `issue_id` (PK, → `issue`), `repo`, `number`, `url`, `title`, `gh_updated_at` (= `Issue.updatedAt` của lần quét gần nhất). Chỉ backlog đọc. Ghi trong pha ghi của `PollCycle` cho **mọi** issue có trong lần quét đã có hàng `issue` (kể cả issue đã tải nội dung, đang đóng, không theo dõi), chỉ khi khác giá trị đang có. **Không** đụng hàng `issue` (mốc, `contentsLoaded`, `repo`/`number`/`url`, `closed`, `listening`, read state), `content`, `project_issue`; không event, không job. → **Chọn c** (Quyết định 1, ADR-0022 Proposed).
   - Title hiển thị: issue đã tải nội dung → title trong `content` (khớp bản dịch, Inbox, trang issue); issue chỉ có mốc → title của thẻ. Title trên GitHub đổi mà issue đang đóng (`skip_closed`, không lấy chi tiết) thì backlog hiện title cũ đã tải — chấp nhận, nhất quán với trang issue.
5. **Chi phí query quét thêm trường (ADR-0010).** `... on Issue { id updatedAt state }` thêm `number url title repository { nameWithOwner }`: mỗi item thêm một node `repository` (100 node/trang, xa giới hạn 500 000 node), payload tăng theo độ dài title (≤ 256 ký tự; ~286 item ≈ +80 KB/chu kỳ). Số đo gốc (Lần 4): `item scan pages=3 items=286 ms=1868`. **Cần kiểm chứng** trên GHES bằng `github-check` (`scanMs`) trước/sau (bảng kiểm bước 1). Nếu `scanMs` tăng quá 2 lần thì phương án dự phòng: quét giữ nguyên, lấy thẻ bằng `nodes(ids:)` riêng chỉ cho issue chưa có thẻ (ghi vào ADR-0022, không làm trừ khi số đo buộc).
6. **Rủi ro #4 — `project_issue → issue` có khoá ngoại; PR và draft issue không có hàng `issue`.** Port vẫn bỏ qua PR/draft/item không có quyền (chỉ đếm `skipped`, ADR-0010). Backlog chỉ có Issue. Hiện "N pull request / draft không hiển thị" cần lưu `skipped` theo project (chưa lưu) → ngoài phạm vi (Câu 6).
7. **Mở issue chỉ có mốc: lấy theo node id, không theo URL.** `LoadIssueOnDemand` (011) nhận URL → `fetchIssueByNumber(repo, number)`. Backlog đã có node id, nên thêm lối vào **`load(issueId)`** dùng `fetchIssueDetails([issueId])` (đã có, theo lô, comment phân trang): không phụ thuộc thẻ (issue chuyển repo vẫn đúng), không cần `GH_HOST`/`parseIssueUrl`. Phần sau khi có snapshot (một `UnitOfWork`, đọc lại, `refreshIssue`, quy tắc im lặng) **dùng chung nguyên vẹn** với `open(url)`, nên ngữ nghĩa ADR-0018 giữ: không `IssueDiscovered`/`new_issue`, issue đóng hoặc không theo dõi thì lưu im lặng, poll chạy chồng không phát trùng. `missing` → kết quả mới `issue_unavailable` (không ghi gì). Ghi vào ADR-0022 (bổ sung cho ADR-0018, không sửa ADR đã Accepted).
8. **Không đổi trang issue và Inbox.** Bấm "Tải nội dung" xong thì mở `/issues/:id` như 011; trang issue chỉ có mốc (008 AC-13) giữ nguyên (không thêm nút, không link GitHub dù thẻ có `url`). Issue vừa tải nội dung tự xuất hiện ở Inbox (đúng quy tắc 008: đã tải nội dung) — giống luồng URL của 011, 008 AC-19 không bị ảnh hưởng vì không mở E.
9. **Nhiều project.** Tham số `?project=<seq>` (số hiệu project của 013a: nguyên dương, không dùng lại, ngắn, khớp `[poll] … project=<seq>` và danh sách trên `/status`). Vắng tham số → project đang theo dõi có `seq` nhỏ nhất. Một issue trên hai board xuất hiện ở backlog của **mỗi** board (mỗi dòng là một hàng `project_issue`). Không có chế độ "tất cả project" (Câu 3). Bộ chọn project chỉ hiện khi có ≥ 2 project (cùng quy tắc với danh sách project trên `/status` của 013a).
10. **Board lớn.** Board thật ~286 issue (spike Lần 4); vài trăm dòng render một lần không cần phân trang. Server trả tối đa `BACKLOG_LIMIT = 1000` dòng sau lọc + `total`; vượt thì UI báo "đang hiện 1000/N" (Câu 4). Không tìm kiếm chữ (Câu 5).
11. **Thứ tự** theo `Issue.updatedAt` giảm dần (so bằng thời điểm), rồi `id`. Nguồn: `IssueCard.ghUpdatedAt` (Issue.updatedAt của lần quét gần nhất, đúng với board) nếu có thẻ, không thì mốc `issue.gh_updated_at`. Không dùng `item.updatedAt` (bẫy đã biết).
12. **Trước lần quét đầu sau nâng cấp** chưa có thẻ nào: dòng issue chỉ có mốc không có title/số → hiện "Chưa có thông tin, chờ lần quét sau" và vẫn tải nội dung được (theo node id). Project mới thêm chưa quét lần nào (`lastPolledAt = null`) → trạng thái "Board chưa được quét".
13. **Kích cỡ.** Ước lượng **M** (cận trên): port + 2 fake + adapter (S), migration + repository + ghi thẻ trong `PollCycle` (S), `load(issueId)` + route (S), read model + route (S), trang web + mục sidebar (M−). **Đường cắt nếu vượt M** (đề xuất cụ thể, Câu 8): tách **023b "Tải nội dung từ backlog"** = AC-7, AC-8, AC-11, AC-12 + bước 4 kế hoạch; 023 còn backlog chỉ đọc, dòng issue chỉ có mốc có link GitHub (`url` của thẻ) để người dùng dán vào ô "Mở issue bằng URL" của 011 (đã có).

## Quyết định đề xuất (orchestrator chốt ở GATE 1)

### Q-1. Thẻ issue (`IssueCard`) và mở rộng lần quét
- Port `GitHubGateway`: `ProjectIssueStamp` thêm `repo` (`owner/name`), `number`, `url`, `title` (bắt buộc; adapter thiếu/sai kiểu → `GitHubFailure("bad_output")` như các trường khác). `scanProject` không đổi chữ ký, không đổi số trang, `ScanOptions` giữ nguyên. Adapter vẫn không áp quy tắc close.
- `GhCliGateway`: `... on Issue { id updatedAt state number url title repository { nameWithOwner } }`; không biến mới.
- `FakeGitHub` và `fake-gh.mjs`: lấy từ `GitHubIssueSnapshot` của fixture (đã có `repo`/`number`/`url`/`title`); contract test chung thêm ca.
- Migration `0011-issue-card.sql`: bảng `issue_card (issue_id TEXT PRIMARY KEY REFERENCES issue (id), repo TEXT NOT NULL, number INTEGER NOT NULL, url TEXT NOT NULL, title TEXT NOT NULL, gh_updated_at TEXT NOT NULL) STRICT`. Không backfill (thẻ có sau lần quét thành công kế tiếp).
- `PollCycle`: trong transaction cuối của chu kỳ thành công (BASELINE: transaction lấy mốc; OK/PARTIAL: transaction `setOnBoard` + `markPolled`), với mọi `stamp` có hàng `issue` (đọc lại trong transaction): thẻ chưa có hoặc khác (`repo`, `number`, `url`, `title`, `ghUpdatedAt`) → ghi; giống → không ghi. Issue `discover` bị `missing` (chưa có hàng `issue`) → không thẻ. Chu kỳ FAIL → không ghi gì (như 013a). Hai project cùng thấy một issue ghi cùng một thẻ (thẻ theo issue, không theo cặp).
- Thẻ **không bao giờ** đổi: hàng `issue` (mốc, `contentsLoaded`, `repo`/`number`/`url`/`assignees`, `closed`, `listening`, read state, project gốc), `content`, `project_issue`, job, toast; không event. `trackingDecision` không đọc thẻ.
- Log `[poll]` không đổi (không title, không số issue — 005b AC-27).

### Q-2. Backlog: phạm vi dữ liệu
- Dòng backlog của project P = hàng `project_issue` của P có `on_board = 1`, P đang theo dõi (`removed_at IS NULL`). Mỗi dòng ghép: hàng `issue`, `project_issue.closed` (đóng trên board này), thẻ (nếu có), title nguồn + bản dịch title (nếu issue đã tải nội dung; giống `IssueListQuery`).
- Lọc trạng thái (`state`): `open` (mặc định) = `closed` trên board này là false; `closed` = true; `all`. `counts { open, closed }` của P luôn trả cả hai (không phụ thuộc lọc).
- Sắp xếp: `updatedAt` giảm dần (thẻ, không thì mốc), so bằng thời điểm, rồi `id` tăng dần. Tối đa 1000 dòng sau lọc, `total` = số dòng sau lọc.
- Chọn project: `?project=<seq>`; vắng → `seq` nhỏ nhất trong project đang theo dõi. `seq` không khớp project đang theo dõi (không có hoặc đã bỏ) → `project: null`, UI hiện "không tìm thấy project". Không có project nào → guard chuyển `/onboarding` (như `/`, 022).
- Trạng thái theo dõi trên dòng (cờ, UI chọn cách hiện): `contentsLoaded` (false = "Chỉ có mốc"), `closedOnBoard`, `listening` (false = "Không theo dõi"), bản dịch title (có / bản cũ / chưa).

### Q-3. API
`GET /api/backlog?project=<seq>&state=open|closed|all` — `{ tool: "translator", access: "read" }`. `project` không phải số nguyên dương hoặc `state` sai → `400 { error: "invalid_input" }`. 200:
```jsonc
{
  "projects": [{ "seq": 1, "title": "Fake Project", "owner": "fake", "ownerType": "org", "number": 1 }], // đang theo dõi, theo seq
  "project": { "seq": 1, "title": "Fake Project", "owner": "fake", "ownerType": "org", "number": 1, "lastPolledAt": "…" | null } | null,
  "state": "open",
  "counts": { "open": 3, "closed": 1 },           // của project đã chọn; { 0, 0 } khi project null
  "total": 3,                                     // sau lọc
  "rows": [{
    "id": "I_E",
    "repo": "acme/web" | null, "number": 5 | null, "url": "https://…" | null,  // issue đã tải: cột issue; chỉ có mốc: thẻ; không có: null
    "titleSource": "古い課題E" | null,             // đã tải: content title; chỉ có mốc: thẻ; không có: null
    "titleTranslation": { "text": "…", "stale": false } | null,
    "updatedAt": "2026-12-01T01:00:00Z",
    "closedOnBoard": false,
    "contentsLoaded": false,
    "listening": true
  }]
}
```
`POST /api/issues/:id/load` — `{ tool: "translator", access: "write" }`, bắt buộc `Content-Type: application/json` (415 như mọi route write, 011), body `{}`. 200 `{ issueId }`; 404 `{ error: "issue_not_found" }` (không có trong DB, không gọi GitHub); 404 `{ error: "issue_unavailable" }` (GitHub không trả issue: `missing`); 502 `{ error: "github_failed", reason }`. Nhánh thật: in một dòng `[load-issue] OK events=<n>` / `NOT_FOUND` / `UNAVAILABLE` / `FAIL reason=<r>` (không id, repo, số, title) và đánh thức worker khi `events > 0` (như `open-by-url`).

### Q-4. `LoadIssueOnDemand.load(issueId)`
- Không có hàng `issue` → `issue_not_found`, không gọi GitHub.
- `fetchIssueDetails([issueId])` ngoài transaction (lời gọi chồng cùng id gộp một lần gọi); `GitHubFailure` → `github_failed`; id trong `missing` → `issue_unavailable`, không ghi.
- Có snapshot → **cùng đoạn mã** với `open(url)` sau khi có snapshot (một `UnitOfWork`, đọc lại issue, bỏ qua nếu poll đã tải tới mốc ≥ snapshot, `refreshIssue`, im lặng khi đóng hiệu lực / không theo dõi / snapshot không mới hơn mốc). Không bao giờ `IssueDiscovered`/`new_issue`; project gốc, `project_issue`, thẻ không đổi.
- Kết quả: `opened { issueId, events }` | `issue_not_found` | `issue_unavailable` | `github_failed { reason }`.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có một project `org:fake/1` (`seq` 1, board "Fake Project"); đồng hồ `2026-12-01T03:00:00Z` (`NOW`), trình duyệt `Asia/Ho_Chi_Minh` như 008/013a. Issue mẫu theo `issueA` của 008: A = `I_A`, `acme/web#12`, title "ログイン画面が崩れる", updatedAt `NOW`, một comment. E = `I_E`, `acme/web#5`, url `https://ghes.example/acme/web/issues/5`, title "古い課題E", body "古い説明E", updatedAt `2026-12-01T01:00:00Z`. D = `I_D`, `acme/web#13`, title "別の課題D", updatedAt `2026-12-01T02:00:00Z`. C = `I_C`, `acme/web#14`, title "閉じた課題C", `state: "CLOSED"`, updatedAt `2026-12-01T00:30:00Z`. Copy trong AC e2e là tạm, chốt ở mục UI sau design; `data-testid` và `data-*` là hợp đồng.

```gherkin
Scenario: AC-1 Lần quét trả thẻ issue (port, contract test)
  Given fixture board có Issue I1 (repo "acme/web", number 7, url ".../issues/7", title "課題"), một PR, một draft
  When scanProject chạy với FakeGitHub và với GhCliGateway trên fake-gh.mjs (contract test chung)
  Then stamp của I1 có repo "acme/web", number 7, url ".../issues/7", title "課題" cùng nodeId/updatedAt/state/status như trước
  And PR, draft vẫn chỉ đếm trong skipped; số trang không đổi
  And GhCliGateway: query ScanProject chứa "number url title repository { nameWithOwner }" trong "... on Issue", biến GraphQL không đổi
  And item Issue thiếu title hoặc number không phải số nguyên → GitHubFailure bad_output

Scenario: AC-2 Migration 0011
  Given app.db ở user_version 10 có issue I1 (chỉ có mốc) và I2 (đã tải nội dung), project_issue, content
  When mở DB bằng openAppStorage
  Then user_version = 11, có bảng issue_card rỗng
  And hàng issue, content, project_issue, tracked_project không đổi
  And DB rỗng ở user_version 10 lên 11 không lỗi

Scenario: AC-3 Chu kỳ poll ghi thẻ issue, không đụng gì khác
  Given project P đã lấy mốc; DB có E (chỉ có mốc, mốc M), A (đã tải nội dung, có bản dịch, chưa đọc), U (đã tải, listening false), K (đóng, đã tải)
  And board P có E, A, U, K và issue mới N (đang mở) mà fetchIssueDetails trả missing cho N
  When PollCycle chạy (OK/PARTIAL)
  Then issue_card có thẻ của E, A, U, K đúng repo/number/url/title/updatedAt của lần quét; không có thẻ của N
  And hàng issue của E vẫn contentsLoaded false, repo/number/url/assignees null, mốc M; không có content của E
  And hàng issue, content, read state, listening, project_issue của A, U, K giống như khi chạy cùng chu kỳ không có ghi thẻ; không thêm event, job, toast nào
  And chạy lại chu kỳ với cùng board → không ghi thẻ nào (đếm lời gọi ghi = 0)
  And title của E đổi trên GitHub (Issue.updatedAt không đổi) → chu kỳ sau thẻ của E có title mới, không event
  And chu kỳ BASELINE (project mới) ghi thẻ cho mọi issue trong lần quét, cùng transaction lấy mốc
  And chu kỳ FAIL (scanProject ném) → không ghi thẻ nào

Scenario: AC-4 Thẻ không làm đổi Inbox, trang issue, quyết định theo dõi
  Given E chỉ có mốc và đã có thẻ
  Then IssueListQuery.recent() không có E (008)
  And IssuePageQuery.get("I_E") → contentsLoaded false, contents [], không có url/repo/number (008 AC-13)
  And trackingDecision của các chu kỳ sau giống hệt khi không có thẻ (không discover/refresh do thẻ)

Scenario: AC-5 Read model backlog
  Given P1 (seq 1) và P2 (seq 2) đang theo dõi, P3 (seq 3) đã bỏ
  And board P1: E (chỉ có mốc, có thẻ), A (đã tải, title đã dịch), D (đã tải, chưa dịch), C (đóng trên P1), X (đóng trên P1, mở trên P2); R có hàng project_issue P1 với on_board 0
  And board P2: X, Y
  When BacklogQuery.get({ project: 1, state: "open" })
  Then rows = A, D, E theo updatedAt giảm dần (thẻ nếu có, không thì mốc; so bằng thời điểm; hoà thì id tăng dần); không có C, X, R
  And dòng A: titleSource = content title, titleTranslation { text "[vi] …", stale false }, repo/number từ issue; dòng D: titleTranslation null
  And dòng E: contentsLoaded false, titleSource/repo/number/url từ thẻ, titleTranslation null
  And counts = { open: 3, closed: 2 }, total = 3
  And state "closed" → C, X; state "all" → 5 dòng
  And get({ project: 2, state: "open" }) → X, Y (X mở trên P2 dù đóng trên P1); get({ project: 2, state: "closed" }) → []
  And get({ project: 3 }) và get({ project: 9 }) → project null, rows [], counts {0,0}; projects = [P1, P2]
  And get({}) → project P1 (seq nhỏ nhất)
  And không có project nào đang theo dõi → projects [], project null
  And dòng chỉ có mốc chưa có thẻ → titleSource, repo, number, url null; updatedAt = mốc
  And P mới chưa quét (lastPolledAt null, chưa có project_issue) → project có lastPolledAt null, rows []
  And có 1005 dòng khớp lọc → rows 1000 dòng đầu theo thứ tự, total 1005
  And mọi đọc trong một UnitOfWork; không ghi gì

Scenario: AC-6 GET /api/backlog
  When GET /api/backlog?project=1&state=closed
  Then 200 đúng hình Q-3
  And project=0, project=abc, state=xyz → 400 {"error":"invalid_input"}; không tham số → mặc định như AC-5
  And route khai báo { tool: "translator", access: "read" }

Scenario: AC-7 LoadIssueOnDemand.load(issueId)
  Given DB có E chỉ có mốc (mốc M, mở), K chỉ có mốc (đóng hiệu lực), U (chỉ có mốc, listening false)
  When load("I_E") với snapshot E có comment Cn tạo sau M
  Then kết quả opened { issueId "I_E", events 1 }: E contentsLoaded true, repo/number/url từ snapshot, title/body lưu im lặng, một ContentChanged(new_comment) chứa Cn, projectId = project gốc
  And snapshot không mới hơn M → opened, events 0, nội dung lưu im lặng
  And load("I_K") → lưu im lặng, events 0, closed giữ; load("I_U") → lưu im lặng, events 0
  And load("khong-co") → issue_not_found, không gọi GitHub
  And fetchIssueDetails trả missing → issue_unavailable, DB không đổi
  And fetchIssueDetails ném GitHubFailure(network) → github_failed network, DB không đổi
  And hai lời gọi chồng load("I_E") → một lần fetchIssueDetails
  And không bao giờ IssueDiscovered / new_issue; project gốc, project_issue, thẻ của E không đổi
  And PollCycle chạy sau load với cùng mốc → unchanged, không event trùng (ADR-0018)

Scenario: AC-8 POST /api/issues/:id/load và dòng log
  Then 200 {"issueId"}; 404 {"error":"issue_not_found"}; 404 {"error":"issue_unavailable"}; 502 {"error":"github_failed","reason":"network"}
  And thiếu Content-Type application/json → 415; route { tool: "translator", access: "write" }
  And formatLoadIssueLine: "[load-issue] OK events=1", "[load-issue] NOT_FOUND", "[load-issue] UNAVAILABLE", "[load-issue] FAIL reason=network"; với dữ liệu có id/repo/title đặc trưng, dòng không chứa chuỗi đó
  And nhánh thật: events > 0 → worker được đánh thức đúng một lần; use case ném lỗi lạ → in "[load-issue] FAIL reason=internal" rồi 500

Scenario: AC-9 E2E: backlog liệt kê mọi issue đang mở trên board, kể cả issue chỉ có mốc
  Given seedIssues([E]) rồi runPoll (BASELINE: E chỉ có mốc)
  And seedIssues([E, A]) rồi runPoll và runTranslation (A đã dịch)
  And seedIssues([E, A, D]) rồi runPoll (D mới, chưa dịch)
  When tôi mở "/backlog"
  Then heading "Backlog" và tên board "Fake Project"; không có "backlog-project-select" (chỉ một project)
  And "backlog-row" theo thứ tự data-issue-id I_A, I_D, I_E
  And dòng I_A chứa "[vi] ログイン画面が崩れる" và "acme/web#12", data-loaded="true"
  And dòng I_D chứa "別の課題D", data-loaded="true"
  And dòng I_E chứa "古い課題E" và "acme/web#5", data-loaded="false", có nhãn "Chỉ có mốc" và nút "backlog-load"
  And "backlog-count-open" chứa "3"
  When tôi mở "/"
  Then Inbox vẫn có đúng hai dòng I_A, I_D (E không có)

Scenario: AC-10 E2E: lọc Mở / Đóng theo board
  Given seedIssues([]) rồi runPoll (lấy mốc board rỗng)
  And seedIssues([A, C]) với C state CLOSED, rồi runPoll và runTranslation (A mới, đã dịch; C vào board khi đã đóng → chỉ có mốc)
  When tôi mở "/backlog"
  Then chỉ có dòng I_A; "backlog-state-open" đang chọn; "backlog-count-closed" chứa "1"
  When tôi chọn "backlog-state-closed"
  Then URL có "state=closed", chỉ có dòng I_C, data-closed="true", data-loaded="false", có nhãn "Đóng"
  When tôi chọn "backlog-state-all"
  Then có hai dòng I_A, I_C
  When tôi tải lại trang
  Then bộ lọc vẫn là "Tất cả" (nằm trên URL)

Scenario: AC-11 E2E: tải nội dung issue chỉ có mốc từ backlog rồi Dịch ngay
  Given seedIssues([E]) với E có comment Ce "古いコメントE", rồi runPoll (BASELINE)
  When tôi mở "/backlog" và bấm "backlog-load" ở dòng I_E
  Then URL là "/issues/I_E", "issue-title-ja" là "古い課題E", các khối title/body/comment ở trạng thái "Chưa dịch", có nút Dịch ngay
  When tôi bấm Dịch ngay rồi runTranslation
  Then "issue-title-vi" là "[vi] 古い課題E"
  And harness.toasts() rỗng
  When tôi mở "/backlog"
  Then dòng I_E data-loaded="true", chứa "[vi] 古い課題E", không có "backlog-load"

Scenario: AC-12 E2E: lỗi khi tải nội dung từ backlog
  Given E chỉ có mốc (như AC-11)
  And failGitHub(1, "network")
  When tôi mở "/backlog" và bấm "backlog-load" ở dòng I_E
  Then vẫn ở "/backlog"; dòng I_E có "backlog-row-error" data-error-code="github_failed" chứa "Không kết nối được tới máy chủ GitHub"; nút "backlog-load" bấm lại được
  When seedIssues([]) (E không còn trên GitHub, không runPoll) và bấm lại "backlog-load"
  Then "backlog-row-error" data-error-code="issue_unavailable"
  And GET /api/issues/I_E vẫn trả contentsLoaded false

Scenario: AC-13 E2E: mở issue đã tải nội dung từ backlog
  Given A đã dịch (như AC-9)
  When tôi mở "/backlog" và bấm title dòng I_A
  Then URL là "/issues/I_A" và trang issue A hiện ra

Scenario: AC-14 E2E: nhiều project, issue trên hai board, đóng theo board
  Given setProjects([fake/1 statusField "Status" closedStatuses ["Done"], fake/2])
  And seedBoard fake/1 "Fake Project" statusOptions ["Doing","Done"]: A (Status "Done"), D; seedBoard fake/2 "Bảng thứ hai": A, Y (I_Y, acme/web#20, "二枚目の課題Y", updatedAt 2026-12-01T02:30:00Z)
  And runPoll (lấy mốc cả hai)
  When tôi mở "/backlog"
  Then "backlog-project-select" có hai lựa chọn "Fake Project", "Bảng thứ hai", đang chọn "Fake Project"; chỉ có dòng I_D; "backlog-count-closed" chứa "1"
  When tôi chọn "Bảng thứ hai"
  Then URL có "project=2"; các dòng theo thứ tự I_A, I_Y (A mở trên board này; cả hai chỉ có mốc, title từ thẻ)
  When seedBoard fake/2 chỉ còn A rồi runPoll và tải lại trang
  Then chỉ còn dòng I_A
  When tôi mở "/backlog?project=1&state=closed"
  Then có dòng I_A với nhãn "Đóng"

Scenario: AC-15 E2E: trạng thái đặc biệt của trang
  Given setProjectConfigured(false)
  When tôi mở "/backlog"
  Then URL thành "/onboarding"
  Given setProjectConfigured(true) (chưa runPoll)
  When tôi mở "/backlog"
  Then thấy "backlog-not-scanned"
  Given seedIssues([]) rồi runPoll
  When tôi mở "/backlog"
  Then thấy "backlog-empty"
  When tôi mở "/backlog?project=9"
  Then thấy "backlog-project-not-found" có link về "/backlog"

Scenario: AC-16 E2E: mục sidebar
  Given A mới đã dịch (seedIssues([]), runPoll, seedIssues([A]), runPoll, runTranslation)
  When tôi mở "/backlog"
  Then sidebar có link "Backlog" (testid "nav-backlog") tới "/backlog" với aria-current="page"; "nav-inbox" không có aria-current
  When tôi mở "/issues/I_A"
  Then "nav-inbox" có aria-current="page" (008 giữ), "nav-backlog" không có

Scenario: AC-17 Bảng kiểm Windows (thủ công, không chặn merge)
  Then các bước ở mục "Bảng kiểm Windows" được user chạy và ghi kết quả vào docs/spikes/diagnose.md (mục "Kiểm backlog (023)")
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (contract) | `apps/app/src/shared/ports/testing/github-gateway.contract.ts`, `apps/app/src/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts`, `apps/app/src/test-harness/fake-github.test.ts` |
| AC-2 | unit | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (hoặc test riêng `0011`) |
| AC-3 | unit | `apps/app/src/contexts/tracking/application/poll-cycle.test.ts`, `…/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-4 | unit | `apps/app/src/queries/issue-list` (test có sẵn của `IssueListQuery` nếu có, không thì `issue-page.test.ts`), `poll-cycle.test.ts` |
| AC-5 | unit | `apps/app/src/queries/backlog.test.ts` |
| AC-6 | unit | `apps/app/src/server/app.test.ts` |
| AC-7 | unit | `apps/app/src/contexts/tracking/application/load-issue-on-demand.test.ts` |
| AC-8 | unit | `apps/app/src/server/app.test.ts`, `…/application/load-issue-line.test.ts`, `apps/app/src/composition-root.test.ts` |
| AC-9 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-10 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-11 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-12 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-13 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-14 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-15 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-16 | e2e | `e2e/specs/023-board-backlog.spec.ts` |
| AC-17 | thủ công | `docs/spikes/diagnose.md` |

Harness: **không cần route mới.** `seedIssues`/`seedBoard` đã mang `repo`/`number`/`url`/`title`; `failGitHub` đã áp cho mọi method (gồm `fetchIssueDetails`); `missing` tái hiện bằng cách nạp lại board không có issue mà không `runPoll`; `setProjects`/`setProjectConfigured` có sẵn (013a/022).

### Ảnh hưởng tới e2e đã khoá (mục tiêu: không sửa, không re-lock)
| Spec đã khoá | Phụ thuộc có nguy cơ | Cách giữ nguyên |
|---|---|---|
| `008-issue-page` AC-13 | trang issue chỉ có mốc: không link GitHub, không nội dung, hai câu cố định | thẻ nằm bảng riêng; `IssuePageQuery` không đọc thẻ; `issue.url` vẫn null (AC-4) |
| `008-issue-page` AC-19, smoke | `/` không có issue chỉ có mốc; heading "Inbox" không `exact` ở smoke | Inbox không đổi; trang backlog có heading "Backlog" (không chứa chữ "Inbox"), testid `backlog-row` (không dùng `issue-row`) |
| `008-issue-page` AC-31/32 (shell) | danh sách "Công cụ", `nav-inbox` `aria-current` trên `/` và `/issues/*`; cửa sổ hẹp | thêm mục nav mới, không đổi `activeOn` của Inbox; `/backlog` không nằm trong `activeOn` của Inbox (AC-16) |
| `011-translate-now` | mở bằng URL, `issue_not_on_board`, `failGitHub` trên `fetchIssueByNumber`, Dịch ngay | `open(url)` giữ hành vi (dùng chung đoạn sau snapshot, có test cũ); route `open-by-url` không đổi |
| `013a-multi-project-model` | một toast cho issue hai board; `/status` danh sách project | thẻ không phát event; `[poll]` không đổi |
| `022-start-without-project` | guard `/` ↔ `/onboarding` | `/onboarding` khi có project vẫn về `/` (không đổi `guardTarget` cho hai đường này; thêm đích cho `/backlog`) |
| `007`, `006b-*`, `009`, `024` | không | không |

Unit test đã có sẽ phải sửa (không khoá): fixture tay của `ProjectIssueStamp` (nếu có) thêm 4 trường; test `gh-cli-gateway` khớp chuỗi query.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): **Backlog** (`/backlog`, `BacklogQuery`, `GET /api/backlog`), **Thẻ issue** (`IssueCard`, bảng `issue_card`), **Đóng trên board** (`ProjectIssue.closed`, nhấn mạnh đối lập với đóng hiệu lực), **Tải nội dung** (`LoadIssueOnDemand.load(issueId)`, dòng `[load-issue]`). Sửa: `ProjectIssueStamp` (+ `repo`, `number`, `url`, `title`), `LoadIssueOnDemand` (hai lối vào).
- Aggregate / invariant / event thay đổi: entity mới `IssueCard` thuộc aggregate `Issue` (chỉ để hiển thị, không tham gia quyết định); invariant "ghi thẻ không đụng mốc/nội dung/thành viên, không event". Không event mới.
- Port mới hoặc đổi: `GitHubGateway.scanProject` trả `ProjectIssueStamp` rộng hơn (không đổi chữ ký). `TrackingRepository`: `listIssueCards(ids): Map<string, IssueCard>`, `saveIssueCard(card)`, `listOnBoard(projectId): Array<{ issue: StoredIssue; closedOnBoard: boolean; card: IssueCard | null }>` (chỉ `on_board = 1`, project đang theo dõi; chỉ đọc). Read model `BacklogQuery` (Tracking + `TranslationJobRepository.listTranslations` như `IssueListQuery`).
- ADR cần viết: **ADR-0022 (Proposed)** `docs/architecture/adr/0022-issue-card-from-board-scan.md` (thẻ issue bảng riêng, mở rộng query quét, lối vào `load(issueId)` theo node id).

## UI (nếu có)
Chờ bước design chốt copy/bố cục. Đề xuất ban đầu (designer đổi được copy và bố cục, giữ testid, `data-*` và điều kiện hiện):
- **Sidebar:** mục "Backlog" (`nav-backlog`, `to: "/backlog"`, `activeOn: ["/backlog"]`) giữa "Inbox" và "Hàng đợi". Không huy hiệu.
- **Trang `/backlog`** (`data-testid="backlog-page"`, cùng `PageLayout`): heading "Backlog"; tên board đang xem (`backlog-project-title`, `title` của project, `null` → `owner/number`); khi ≥ 2 project: bộ chọn `backlog-project-select` (đổi → `?project=<seq>`). Bộ lọc `backlog-state-open` / `backlog-state-closed` / `backlog-state-all` (nhóm nút có `aria-pressed`, giá trị trên search param `state`) kèm số `backlog-count-open`, `backlog-count-closed`.
- **Dòng** `backlog-row` (`data-issue-id`, `data-loaded`, `data-closed`, `data-listening`): `repo#number` (`backlog-row-ref`); title: đã tải nội dung → bản Việt nếu có (kèm Nhật phụ) hoặc Nhật, là link `/issues/:id` (`backlog-row-title`); chỉ có mốc → title Nhật không link + nhãn "Chỉ có mốc" + nút "Tải nội dung" (`backlog-load`; đang chạy: disabled, "Đang tải…"; xong → điều hướng `/issues/:id`); nhãn (`backlog-row-tag`, `data-tag="baseline|closed|unlisten"`) "Chỉ có mốc", "Đóng", "Không theo dõi"; thời điểm cập nhật tương đối. Lỗi tải nội dung trong dòng: `backlog-row-error` (`data-error-code`: `github_failed` | `issue_unavailable` | `issue_not_found` | `unknown`), copy `github_failed` dùng lại `githubReasonHint` của 011; `issue_unavailable`: "GitHub không trả issue này (đã xoá, chuyển sang repo không có quyền, hoặc không có quyền đọc)."
- Dòng chưa có thẻ (trước lần quét đầu sau nâng cấp): "Chưa có thông tin, chờ lần quét sau" thay cho title/số; vẫn có nút tải.
- **Trạng thái trang:** `backlog-loading`; `backlog-error` (Notice + "Thử lại"); `backlog-not-scanned` ("Board chưa được quét. Danh sách có sau lần poll đầu tiên."); `backlog-empty` (board không có issue khớp lọc); `backlog-project-not-found` (link về `/backlog`); `backlog-truncated` ("Đang hiện 1000 / N issue."). Làm mới nền như Inbox; lỗi làm mới giữ dữ liệu.
- Không thêm gì vào trang issue, Inbox, `/status`.

### UI đã chốt (GATE 2, 2026-12-02)
Không có canvas (phiên không truy cập được Design Artifact); đặc tả text dưới đây thay canvas, ghép từ primitive sẵn có (`PageLayout`/`TopbarTitle`, `Button`, `StatusBadge`, `JaTag`, `Notice`, segmented kiểu `ViewModeSwitch`, dòng kiểu `IssueRow`, lỗi kiểu `open-issue-error.ts`). Chỉ token, không mã màu.

**Sidebar:** mục "Backlog" giữa "Inbox" và "Hàng đợi": `{ label: "Backlog", icon: IconList, to: "/backlog", testId: "nav-backlog", activeOn: ["/backlog"] }`, không huy hiệu; `activeOn` của Inbox giữ nguyên. Icon mới `IconList` trong `shared/ui/Icons.tsx`.

**Trang** `<PageLayout data-testid="backlog-page">`, topbar "Backlog" (h1 duy nhất). Từ trên xuống:
1. Đầu board: `h2 t-title-section data-testid="backlog-project-title"` = `projectDisplayName` (title, null → `owner/number`), hiện cả khi ≥ 2 project; dưới là `t-meta`: `{owner}/{number} · Quét lần cuối lúc {giờ}` hoặc `{owner}/{number} · Chưa quét`.
2. Thanh lọc (wrap): khi ≥ 2 project `label "Board"` + `select#backlog-project-select data-testid="backlog-project-select"` (option value = seq, đổi → `?project=<seq>` giữ `state`; select để trong feature). Nhóm `role="group" data-testid="backlog-state"` nhãn "Trạng thái", ba nút `aria-pressed`: `backlog-state-open` "Mở" + `backlog-count-open`, `backlog-state-closed` "Đóng" + `backlog-count-closed`, `backlog-state-all` "Tất cả" (không số). Lọc ở search param `state`.
3. Dòng phụ `t-meta`: "Issue đang nằm trên board, mới cập nhật trước."; làm mới nền lỗi: `StatusBadge failed role="status" data-testid="backlog-refresh-error"` "Không cập nhật được, đang thử lại…".
4. Trần: `p role="note" data-testid="backlog-truncated"` "Đang hiện 1000 / {total} issue."
5. `ul data-testid="backlog-list"`; dòng `li data-testid="backlog-row" data-issue-id data-loaded data-closed data-listening`, grid `title | meta | hành động 128px`, min-height 44px; màn hẹp (< ~720px) thành `"title title" "meta action"`.

**Ô title:** đã tải + có bản dịch → `Link /issues/$id data-testid="backlog-row-title"` chữ Việt (`lang="vi"`) + dòng 2 `t-meta` JaTag + Nhật (`lang="ja"`); đã tải chưa dịch → Link JaTag + Nhật; chỉ mốc có thẻ → `span data-testid="backlog-row-title"` (không link) JaTag + Nhật; chỉ mốc chưa có thẻ → `span data-testid="backlog-row-no-card"` "Chưa có thông tin, chờ lần quét sau" (không có `backlog-row-title`, `backlog-row-ref`). Một dòng, ellipsis, `title` attribute đầy đủ.

**Ô meta:** nhãn `StatusBadge neutral data-testid="backlog-row-tag" data-tag` theo thứ tự `closed` "Đóng trên board" → `unlisten` "Không theo dõi" → `baseline` "Chỉ có mốc"; ref `backlog-row-ref` (`acme/web#12`); `·`; `<time>` qua `formatTime`.

**Hành động:** chỉ dòng `data-loaded="false"`: `Button secondary data-testid="backlog-load" aria-describedby=<id title>` "Tải nội dung"; đang chạy `disabled aria-busy="true"` "Đang tải…", các nút dòng khác disabled; thành công → invalidate backlog + Inbox, điều hướng `/issues/$id`. Lỗi: hàng 2 của dòng `div role="alert" data-testid="backlog-row-error" data-error-code`, giữ tới lần bấm sau:
- `github_failed`: **Không tải được nội dung từ GitHub.** + `githubReasonHint(reason, host)` của 011 (host = `hostOfUrl(row.url)`, null → "GH_HOST"); dùng lại helper qua `tools/translator/shared/` hoặc `index.ts` của feature open-issue.
- `issue_unavailable`: **GitHub không trả issue này.** Issue có thể đã bị xoá, chuyển sang repo bạn không có quyền, hoặc bạn không có quyền đọc.
- `issue_not_found`: **App không còn issue này.** Tải lại trang để xem danh sách mới.
- `unknown`: **Không tải được nội dung.** Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.

**State trang:** đang tải `p data-testid="backlog-loading" aria-busy` "Đang tải backlog…"; lỗi `Notice error testId="backlog-error"` "Không tải được backlog" / "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." + "Thử lại"; chưa quét `backlog-not-scanned` **Board chưa được quét.** Danh sách có sau lần poll đầu tiên. + link "Xem trang Tình trạng" (ẩn nhóm lọc); rỗng `backlog-empty data-state=open|closed|all`: **Không có issue đang mở trên board.** / **Không có issue đã đóng trên board.** / **Board chưa có issue nào.** + "Pull request và draft issue không hiển thị ở đây."; không có project → `/onboarding`; project lạ `backlog-project-not-found` **Không tìm thấy board.** Board #{seq} không có trong danh sách đang theo dõi. + link "Về Backlog" (ẩn đầu board, lọc). Khối rỗng/thông báo không có heading.

**Lệch/thêm ngoài AC đã chấp nhận:** nhãn "Đóng trên board" (AC-10/14 vẫn chứa "Đóng"); `backlog-project-title` cả khi ≥ 2 project; copy lỗi tách tiêu đề + gợi ý, thêm `issue_not_found`/`unknown`; dòng "Quét lần cuối", câu PR/draft ở state rỗng, link Tình trạng, dòng Nhật phụ, disabled nút dòng khác khi đang tải, testid mới `backlog-state`, `backlog-list`, `backlog-row-no-card`, `backlog-refresh-error`, `data-state` trên `backlog-empty`. Không thêm: số đếm "Tất cả", nhãn "Bản dịch cũ", nhãn "Chưa dịch". Chưa kiểm render thật (sáng/tối, hẹp) → implementer chụp ảnh tự kiểm.

## Ngoài phạm vi
- Pull request, draft issue trên board; số item bị bỏ qua (Câu 6).
- Cột Status của board (tên option), sắp xếp/lọc theo Status, assignee, nhãn (Câu 7).
- Tìm kiếm chữ, phân trang, chế độ "tất cả project" (Câu 3, 4, 5).
- Nút "Dịch ngay" ngay trên dòng backlog (Câu 2); tải nội dung hàng loạt.
- Lọc Inbox theo project `/?project=` (010). Đổi trang issue chỉ có mốc (008 AC-13), trail "Inbox / …" của trang issue khi đi từ backlog.
- Backlog của project đã bỏ (016/018). Đổi nghĩa `listIssues`/`lastSeen`.
- Làm tươi nội dung issue đã tải nhưng cũ (issue đóng `skip_closed`) từ backlog.

## Câu hỏi mở
Mọi câu có khuyến nghị; orchestrator chốt ở GATE 1.
1. [x] Lưu title/số/repo của issue chỉ có mốc ở đâu? **Khuyến nghị: bảng riêng `issue_card`, ghi mỗi lần quét thành công cho mọi issue đã có hàng `issue`, chỉ khi khác** (Phản biện 4c). Lý do: không phá invariant "issue chỉ có mốc không có `url`/`Content`" mà 008 AC-13 (đã khoá), `IssueContentReader`, Dịch ngay dựa vào; không có nguy cơ ghi đè title đã tải hay phát event; `saveIssue` không phải thêm ngoại lệ.
2. [x] Issue chỉ có mốc: một nút "Tải nội dung" (rồi Dịch ngay trên trang issue) hay thêm "Tải và dịch" ngay trên dòng? **Khuyến nghị: chỉ "Tải nội dung" → mở trang issue**. Lý do: dùng lại nguyên luồng 011 AC-15 đã khoá (Dịch ngay trên trang issue), người dùng thấy nội dung trước khi tốn ~150 s/job dịch; ít UI mới.
3. [x] Có chế độ "Tất cả project" không? **Khuyến nghị: không** (mặc định `seq` nhỏ nhất, bộ chọn khi ≥ 2). Lý do: issue nhiều board sẽ lặp hoặc phải chọn trạng thái đóng của board nào; user chốt "lọc theo project".
4. [x] Phân trang? **Khuyến nghị: không; trần 1000 dòng sau lọc + báo "đang hiện 1000/N"**. Lý do: board thật ~286 issue, lọc "Mở" mặc định còn ít hơn; một lần render đủ nhanh; trần chặn trường hợp bất thường.
5. [x] Tìm kiếm theo chữ? **Khuyến nghị: không trong 023** (Ctrl+F của trình duyệt đủ với vài trăm dòng; thêm sau nếu dùng thật thấy cần).
6. [x] Hiện PR/draft hoặc số đếm của chúng? **Khuyến nghị: không**. Lý do: không có hàng `issue` (khoá ngoại), không dịch được bằng luồng hiện có; số đếm cần lưu `skipped` theo project — nhỏ nhưng không ai yêu cầu.
7. [x] Hiện tên Status (cột board) trên dòng? **Khuyến nghị: không trong 023** (cần thêm cột `status` vào `project_issue` và ghi mỗi chu kỳ, đụng logic "chỉ ghi khi khác" vừa review ở 013a); nhãn "Đóng" theo board đã phủ nhu cầu chính. Ghi vào roadmap như ý tưởng sau nếu user muốn.
8. [x] Nếu implement vượt M, cắt gì? **Khuyến nghị: tách 023b "Tải nội dung từ backlog"** (AC-7, AC-8, AC-11, AC-12, bước 4); 023 còn backlog chỉ đọc, dòng chỉ có mốc có link GitHub (`url` của thẻ) để dán vào ô "Mở issue bằng URL" (011). Giữ multi-project và lọc vì user đã chốt.
9. [x] Bảng kiểm Windows gom với 013a AC-23 hay riêng? **Khuyến nghị: mục riêng "Kiểm backlog (023)" ngay sau "Kiểm nhiều project" trong `docs/spikes/diagnose.md`, chạy cùng buổi** (bước 1 đo `scanMs` nên chạy trước khi nâng cấp, các bước sau cần bản có 013a + 023). Lý do: ADR-0021 chờ AC-23 riêng; trộn làm khó ghi kết quả theo story.
10. [x] Thứ tự theo `Issue.updatedAt` lấy từ thẻ (lần quét gần nhất) hay mốc đã lưu? **Khuyến nghị: thẻ, không có thì mốc.** Lý do: mốc có thể đứng yên (issue nhiều board `skip_closed`, issue không ai lấy chi tiết), thẻ phản ánh đúng GitHub ở lần quét gần nhất; cả hai đều là `Issue.updatedAt`, không phải `item.updatedAt`.

## Bảng kiểm Windows (AC-17, user chạy tay, ghi vào `docs/spikes/diagnose.md` mục "Kiểm backlog (023)")
Chỉ chép lại số đếm và dòng trạng thái (không owner, không title, không số issue).
1. **Chi phí quét:** trên bản **trước** 023, `pnpm -s github-check --owner … --number …` ghi `pages`, `issues`, `scanMs`; trên bản 023 chạy lại cùng lệnh. Ghi hai giá trị `scanMs` (mục tiêu: tăng không quá 2 lần; vượt thì báo để xét phương án dự phòng của ADR-0022).
2. **Nâng cấp tại chỗ:** giữ `dataDir`; `pnpm start` → migration lên 11 không lỗi, vòng đầu `[poll] OK project=1 …` (không BASELINE), không toast.
3. **Đủ issue:** mở `/backlog`, cộng `backlog-count-open` + `backlog-count-closed` = `issues=` của `github-check` (cùng board, cùng lúc). Ghi hai số.
4. **Issue chỉ có mốc có thông tin:** chọn một dòng "Chỉ có mốc", so `repo#number` và title với GitHub (chỉ ghi đúng/sai).
5. **Tải nội dung:** bấm "Tải nội dung" ở một dòng chỉ có mốc → mở trang issue có nội dung; log `[load-issue] OK events=<n>`; bấm Dịch ngay → có bản dịch; không toast.
6. **Đóng theo board:** một issue ở cột thuộc `closedStatuses` → nằm ở bộ lọc "Đóng", không ở "Mở".
7. **Nhiều project (nếu đã cấu hình 2 project theo 013a):** bộ chọn có hai board; issue thử nằm trên cả hai board có ở backlog của cả hai.
8. **`app.log`:** dòng `[load-issue]` có trong `<dataDir>/logs/app.log`.

## Cần kiểm chứng
- **Chi phí query quét mở rộng trên GHES** (Phản biện 5): bảng kiểm bước 1. Theo tài liệu GraphQL, `Issue.number`, `Issue.url`, `Issue.title`, `Issue.repository.nameWithOwner` là trường không null; GHES 3.20 đã trả các trường này trong `IssueDetails`/`IssueByNumber` (005a, 011) nên không lo schema, chỉ lo thời gian.
- **`fetchIssueDetails([id])` với issue chuyển repo hoặc mất quyền** trả node `null` (vào `missing`) — đã đo `gql partial` (ADR-0010 (c)): `gh` exit 1 nhưng có `data`; ca này dùng đúng cơ chế đó. Kiểm thêm khi có ca thật (không chặn).

## Kế hoạch implement
(TDD, mỗi bước một commit. Một lượt implementer; nếu vượt M thì dừng sau bước 3 + 5 + 6 + 7 theo đường cắt Câu 8.)
1. **Port + fake + adapter:** `ProjectIssueStamp` thêm `repo`/`number`/`url`/`title`; `FakeGitHub.scanProject`, `fake-gh.mjs`, query `ScanProject` của `GhCliGateway` + schema zod; contract test chung (AC-1). Sửa fixture unit test bị ảnh hưởng.
2. **Migration `0011-issue-card.sql`** + test nâng cấp từ 10 (AC-2). Kiểu `IssueCard` trong `domain/issue.ts`; `SqliteTrackingRepository.listIssueCards`, `saveIssueCard`, `listOnBoard` + test trên `:memory:` (gồm lọc `on_board = 1`, project đã bỏ).
3. **`PollCycle` ghi thẻ** trong transaction cuối của chu kỳ thành công (BASELINE và OK/PARTIAL), chỉ khi khác, bỏ qua issue chưa có hàng (AC-3, AC-4).
4. **`LoadIssueOnDemand.load(issueId)`**: tách đoạn sau snapshot thành hàm riêng dùng chung với `open(url)`, in-flight theo id, kết quả `issue_unavailable`; `formatLoadIssueLine`; route `POST /api/issues/:id/load` + wiring nhánh thật (log, nudge) và fake (AC-7, AC-8). Test cũ của `open(url)` phải xanh không sửa.
5. **Read model `BacklogQuery`** (`apps/app/src/queries/backlog.ts`) + `GET /api/backlog` (zod cho query, 400) (AC-5, AC-6).
6. **Web:** `features/backlog/` (api + hook TanStack Query, `BacklogPage`, `BacklogRow`, hàm thuần nhãn/thứ tự lỗi có test), route `/backlog` với `validateSearch` (`project`, `state`; giá trị sai → mặc định) và guard onboarding (mở rộng `guardTarget` cho `/backlog`, test), mục `nav` ở `tool.ts`. Theo mục UI sau design. Chạy e2e 023 + toàn bộ e2e đã khoá.
7. **Docs:** `CLAUDE.md` (câu trạng thái, tiền tố log `[load-issue]`), `apps/app/src/CLAUDE.md` (danh sách tiền tố log), `docs/spikes/diagnose.md` (mục "Kiểm backlog (023)" = bảng kiểm), `docs/domain/bounded-contexts/tracking.md` (bỏ chữ draft nếu xong), roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Analyst viết spec draft: 17 AC (8 unit, 8 e2e, 1 thủ công), Cần UI: có (trang `/backlog` + mục sidebar). 10 câu hỏi mở, đều có khuyến nghị. Xử lý 4 rủi ro reviewer 013a (lọc `on_board = 1` + project đang theo dõi; lọc/nhãn theo đóng trên board; thẻ issue bảng riêng `issue_card`, không ghi đè issue/nội dung, không event; PR/draft ngoài phạm vi). Cập nhật `ubiquitous-language.md`, `bounded-contexts/tracking.md`; ADR-0022 Proposed. Cỡ M (cận trên), đường cắt: 023b "Tải nội dung từ backlog". Không re-lock e2e nào |
| GATE 1 | 2026-12-02 | Orchestrator duyệt (user giao toàn quyền). Chốt cả 10 khuyến nghị: bảng riêng `issue_card` (giữ 008 AC-13), chỉ nút "Tải nội dung" (dùng lại luồng Dịch ngay 011), không chế độ "Tất cả project", không phân trang (trần 1000), không tìm kiếm, không PR/draft, không cột Status, bảng kiểm Windows mục riêng cùng buổi với 013a. Không tách 023b: "Tải nội dung" là giá trị chính của backlog (không có nó thì issue chỉ có mốc vẫn không đọc được); làm hai lượt implementer |
| 2 Design | 2026-12-02 | Designer không truy cập được Design Artifact → đặc tả text (mục "UI đã chốt"). Orchestrator duyệt GATE 2, chấp nhận mọi phần lệch/thêm designer nêu (nhãn "Đóng trên board", copy lỗi tách tiêu đề + gợi ý, testid mới) |
| 3 E2E | 2026-12-02 | 8 test (AC-9…16) trong `e2e/specs/023-board-backlog.spec.ts`, không cần thêm harness. Cả 8 đỏ vì thiếu route/testid. Orchestrator duyệt GATE 3, `pnpm e2e:lock` |
| 4 Implement | 2026-12-02 | Hai lượt implementer: backend AC-1…8 (33ba129…459a99c), web + docs (7449ed5, 9f8da46, 1889a44). Relock e2e: AC-12 đọc sai hình DTO (`.contentsLoaded` → `.issue.contentsLoaded`), AC-13 chờ `h1` Nhật nhưng issue đã dịch có h1 Việt (008) → dùng `getByTestId('issue-title-ja')`. Lỗi của test, không đổi hành vi; orchestrator duyệt (user giao quyền khoá e2e) |
| 5 Verify | 2026-12-02 | Orchestrator chạy `pnpm verify`: exit 0, 1426 unit, lock OK, 116 e2e |
| 6 Review | 2026-12-02 | APPROVE, không must-fix. Should-fix: nêu relock 433cf66 trong PR body để user xác nhận. 5 nit (JSDoc, điều hướng sau unmount, 3 ca test AC-3, fixture url contract) → sửa ở 27af818. Ghi nhận: `open(url)` và `load(id)` dùng hai map in-flight riêng (kết quả vẫn đúng, chấp nhận) |
| 7 PR | 2026-12-02 | Spec done, roadmap ✅. ADR-0022 giữ Proposed tới khi user chạy bảng kiểm Windows AC-17 (đo `scanMs`) |
