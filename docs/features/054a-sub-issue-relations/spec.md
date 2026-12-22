# 054a — Quan hệ cha/con sub-issue (dữ liệu + read model)

- Trạng thái: done
- Tool: translator
- Context: **Tracking** (port `GitHubGateway` trả quan hệ ở lần quét, `PollCycle` ghi quan hệ + Status từng board, kế hoạch dọn khi gỡ board); read model `IssueSubIssuesQuery` (Tracking + bản dịch title của Translation, ADR-0013); HTTP translator (một route `read` mới)
- Cần UI: **không** (panel, copy, Back là 054b; 054a chỉ có JSON của `GET /api/issues/:id/sub-issues`, e2e khoá qua HTTP)

> **Nguồn:** epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 7 (dòng 11: "Sub-issue: một panel, bấm là đổi, Back quay lại; spike 053 kiểm cả Sub-issues gốc lẫn tasklist"), dòng strategist 2026-12-16 (tách 054 thành 054a dữ liệu / 054b panel), dòng 15:43Z/15:53Z (giữ sub-issue, 054a, 054b chạy sau 120b khi có kết quả 053); mục 3 mục tiêu 4; mục 4 (Để sau: "tải/dịch sub-issue ngoài board"); mục 6 "M0 song song + M5" (dòng 054a: "Dữ liệu quan hệ cha/con theo nguồn spike chọn: port `GitHubGateway` + fake + contract test, migration, làm mới theo poll; read model: cha, danh sách con (title Việt nếu đã dịch, chưa thì Nhật; mở/đóng + Status theo quy tắc đóng; assignee; cờ ngoài board)", Tracking, UI –, M, phụ thuộc 053; dòng 054b: "Panel: đầu panel link issue cha, danh sách sub-issue; bấm là panel đổi sang issue đó, Back quay lại (cả trang đầy đủ); con ngoài board chỉ thẻ title + link GitHub, không tải, không dịch", phụ thuộc 054a, 112); mục 7 (054b không cắt riêng được giá trị, cắt cả M5); mục 8 "ADR E (054a): nguồn và chỗ đọc quan hệ cha/con; bổ sung ADR-0010/0022"; mục 9 (không có dòng 054a/054b); mục 12 câu 8 (ưu tiên Sub-issues gốc; Back theo lịch sử trình duyệt là 054b). Roadmap `docs/product/roadmap.md` dòng 255–257 (053 ✅: "nguồn Sub-issues gốc, đọc ở Quét"; 054a; 054b "dòng con: title Việt, mở/đóng + Status, assignee; con ngoài board chỉ thẻ + link"). Epic `docs/product/epics/issue-split-view.md` (cũ, phần còn hiệu lực): mục 2 "Member … sub-issue nằm ngoài các board được cấp: không lộ title, chỉ hiện '1 sub-issue ngoài phạm vi của bạn'", Phản biện 7, 8, Câu hỏi 5 (MVP: con ngoài board chỉ thẻ + link). Kết quả spike 053: `docs/spikes/sub-issues.md` mục "Lần 1" và "Kết luận cho 054a"; spec 053: `docs/features/053-sub-issue-spike/spec.md`.
>
> **Đã đọc (2026-12-17, nhánh `claude/clever-wright-5uj7vv`, HEAD `7e27ae3`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/skills/feature/SKILL.md`, `docs/features/_template.md`; epic member-self-serve (toàn bộ), epic issue-split-view (toàn bộ); roadmap dòng 210–257; `docs/spikes/sub-issues.md` (toàn bộ); spec 053 (các dòng nhắc 054a), spec 120b và 119 (mẫu, Câu hỏi mở, Workflow log); ADR-0057 (mẫu), ADR-0022 (dòng 35, 42: ngưỡng `scanMs` ≤ 2 lần); `docs/domain/ubiquitous-language.md` (dòng 12, 24–28, 36, 46–48, 69, 73, 107). Code: `tools/translator/shared/ports/github-gateway.port.ts` (toàn bộ), `contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts` (query quét, `RELATION_FIELDS`, `relationScanQuery`, `scanProjectWithRelations`, `readRelations`, phân trang comment), `cli/github-check/sub-issues.ts` (dòng 40–105: `countList`, `countNative`), `cli/github-check/run-github-check.ts` (dòng 47, 552–634: trường dùng cho dòng COST là `parent`, `subIssues`, `subIssuesSummary`), `test-harness/github-fixture.ts` (`subIssues` đã có, chỉ `fake-gh.mjs` dùng), `test-harness/fakes.ts` (dòng 34, 140, 241–253), `gh-cli/testing/fake-gh.mjs` (dòng 10–20, 114, 168, 292–335), `shared/ports/testing/github-gateway.contract.ts` (danh sách test), `contexts/tracking/application/poll-cycle.ts` (dòng 60–285: pha quét, lấy mốc, `recordMembership`, `recordIssueCards`, transaction cuối), `poll-line.ts`, `poll-report.ts` (`PollStats`), `infrastructure/sqlite-tracking-repository.ts` (dòng 228–275: `purgeIssues`), `domain/issue-scope.ts`, `queries/issue-page.ts` (dòng 1–80), `queries/issue-list.ts` (title + bản dịch, dòng 100–180), `queries/backlog.ts` (dòng 1–60), `http/translator-api.ts` (dòng 278–285: `GET /api/issues/:id`); migrations `0003-tracking.sql`, `0010-project-issue.sql`, `0011-issue-card.sql`, `0032-relevant-to-me.sql`, `0038-project-restricted-self-grant.sql`; e2e `e2e/support/harness.ts` (`SeedIssue`, `ProjectSpec`, `BoardSeed`), `grep` `/api/issues/` và `toEqual` trên `e2e/specs/`.

## User story
- Là **người đọc issue** (admin, member có translator), tôi muốn app biết issue cha và danh sách sub-issue của mỗi issue trên board như trên GitHub (đúng thứ tự, trạng thái, Status, assignee, title Việt khi đã dịch), để 054b hiện được chúng trong panel mà không phải mở GitHub.
- Là **member**, tôi muốn sub-issue nằm trên board tôi không được xem **không lộ** số, title hay repo, để luật "ngoài phạm vi = không tồn tại" (031) vẫn đúng khi có quan hệ cha/con.

## Hiện trạng (dữ kiện, đọc repo 2026-12-17)
- **Lần quét** (`GhCliGateway.scanProject`, query `ScanProject`) đọc của mỗi Issue: `id updatedAt state number url title repository { nameWithOwner }` + `assignees(first: 20)` (105) + giá trị field Status. **Không** đọc cha/con. Pha chi tiết (`IssueDetails`, `IssueByNumber`) cũng không.
- **Đã có cho spike 053, ngoài port:** `RELATION_FIELDS` (`parent { id number repository }`, `subIssues(first: 50) { totalCount nodes { id number repository } }`, `subIssuesSummary`, tracked, body), `relationScanQuery` (đổi tên query thành `SubIssueScan`), `scanProjectWithRelations`, `readRelations`, `IssueRelations`. Chỉ `github-check --sub-issues`/`--sub-issue-probe` dùng (khai báo trong `CheckGateway`). `subIssues` **không** có `pageInfo` (spike chỉ đếm `truncated`).
- **Dòng COST của spike** đo `parent` + `subIssues(first: 50)` + `subIssuesSummary` với node con chỉ `id number repository`: `ratio=1.24`, `pages=pagesRel=3`. GHES trả các field này **không cần header tính năng** (dòng NATIVE OK).
- **Fixture GitHub giả:** `GitHubFixture.subIssues` (cha → danh sách node id con; id không có trong `items`/`extraIssues` = node không đọc được) đã có, **chỉ `fake-gh.mjs`** đọc (operation `SubIssueScan`). `FakeGitHub` (trong bộ nhớ, e2e dùng) chưa có quan hệ. `extraIssues` là `GitHubIssueSnapshot` (không có `state`). Harness e2e: `SeedIssue` có `onBoard: false` (vào `extraIssues`), chưa có trường sub-issue.
- **Lưu trữ:** `issue` (mốc, đóng hiệu lực), `project_issue` (`closed` theo quy tắc đóng của board, `on_board`), `issue_card` (repo/số/url/title theo lần quét gần nhất), `issue_assignee_set` (assignee theo lần quét). **Không lưu tên Status** của từng issue (120b Hiện trạng); không có bảng quan hệ.
- **Ghi ở chu kỳ poll:** lấy mốc ghi mốc + `project_issue` + thẻ + tập assignee trong một transaction; chu kỳ thường ghi từng issue (transaction riêng, `recordMembership`) rồi transaction cuối ghi `setOnBoard`, thẻ issue, tập assignee, `markPolled`. `FAIL` (ném lúc quét/chi tiết) và `SKIP removed` (120a) không ghi gì.
- **Gỡ board (120a):** `purgeIssues` xoá theo thứ tự `content, issue_card, issue_read_mark, issue_assignee_set, issue_interest, issue_inbox_pin, project_issue, issue` (bảng con có FK sang `issue` trước).
- **Phạm vi (031):** `isIssueInScope(boards, scope)`: phạm vi `all` luôn đúng (kể cả issue đã rời mọi board); `only` cần đang nằm trên một board đang theo dõi trong phạm vi. `scopedBoardOf` chọn board trong phạm vi có `seq` nhỏ nhất. `GET /api/issues/:id` trả `404 { error: "issue_not_found" }` cho issue không có lẫn ngoài phạm vi.
- **Title Việt:** Inbox/Backlog ghép nội dung title (`titleContentId`) với bản dịch (`jobs.listTranslations`) thành `titleSource` + `titleTranslation { text, stale } | null`; issue chỉ có mốc lấy title Nhật từ `issue_card`.
- **E2E đã khoá** đọc `GET /api/issues/:id` (117 dòng 212–213, chỉ kiểm mã); không e2e nào `toEqual` toàn bộ DTO trang issue (grep `toEqual` trên 008, 031, 117).

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 054a (epic mục 6) và kết luận của spike: nguồn Sub-issues gốc, đọc ở Quét. Tasklist không dùng (spike: 18 ref đều là `#số` nhắc tên, `tasklistBlocks=0`, `alsoNative=0`); hiện các nhắc `#số` là story khác (Ngoài phạm vi).
2. **Ranh giới 054a / 054b** (epic mục 6, đối chiếu từng chữ):

   | Việc | 054a | 054b |
   |---|---|---|
   | Port + adapter + fake + contract test, phân trang > 50 con | ✓ | |
   | Migration, ghi theo poll, dọn khi gỡ board | ✓ | |
   | Read model: cha, danh sách con có thứ tự; mỗi con: title Việt/Nhật, mở/đóng, Status, assignee, chỉ có mốc hay đã tải, cờ ngoài board, số con của con | ✓ (JSON) | dùng |
   | Phạm vi member: con/cha ngoài phạm vi chỉ đếm, không lộ | ✓ (dữ liệu) | copy |
   | Đầu panel link issue cha, danh sách sub-issue, bấm là đổi, Back (cả trang đầy đủ) | | ✓ |
   | Thẻ ngoài board (title + link GitHub), không tải, không dịch | dữ liệu | ✓ hiện |
   | Copy cho con ngoài phạm vi / không đọc được, trạng thái loading/lỗi | | ✓ |

   054a không đổi màn hình nào; giá trị cho người dùng chỉ tới ở 054b (epic mục 7: cắt thì cắt cả M5).
3. **Đọc ở Quét đúng với mọi kết quả bước tay của 053** (bước 2 chưa chạy): `ratio=1.24` ≤ 2 (bảng "Chỗ đọc" của spike, dòng 1–2). Không cần chờ user chạy bước 2. Hệ quả: quan hệ của cả issue chỉ có mốc cũng có (đa số board sau lấy mốc).
4. **Phân trang là bắt buộc** (`maxChildren=55`, `truncated=1`). Chọn `first: 50` trong query quét (đúng số đã đo) + query trang riêng cho cha bị cắt, adapter gộp (D-2). Board công ty: thêm **một** lần gọi mỗi chu kỳ. `first: 100` cũng đủ cho 55 nhưng vẫn sai khi > 100 và nặng hơn cho mọi trang quét.
5. **Chi phí thật sẽ khác số đo 1.24**: 054a thêm `url title state` cho node con và node cha (thẻ ngoài board cần title/link/trạng thái; con trên board đã có thẻ của chính nó nhưng dùng chung một hình node cho đơn giản). Bỏ `subIssuesSummary` (đã có `totalCount` và danh sách đủ). Kiểm lại bằng `ms` của dòng `[poll]` trên board công ty (bảng kiểm Windows); vượt 2 lần thì mở lại ADR-0058 Lựa chọn 2/3.
6. **"Status theo quy tắc đóng"** (epic) đọc là: `closed` = **đóng hiệu lực** (đã áp quy tắc đóng của mọi board đang tính, như `closed` của trang issue) + **tên option Status** của item (roadmap dòng 257: "mở/đóng + Status"). App chưa lưu tên Status → thêm cột `project_issue.status` (giá trị đã có trong lần quét, không thêm gọi). Lần quét chỉ đọc field Status khi quy tắc đóng của board có cột đóng (`scanStatusField`: `closedStatuses` rỗng → không đọc); 054a **giữ** luật đó, nên board không dùng field có `status: null` (board công ty dùng field). Đọc Status cả khi không có quy tắc đóng sẽ đổi query và cảnh báo `status_field_missing` của mọi board như vậy: không làm. Con nằm trên nhiều board: lấy Status ở board `scopedBoardOf` (trong phạm vi người xem, `seq` nhỏ nhất), cùng cách chọn `projectId` của trang issue.
7. **Phạm vi member có ba loại con/cha**, epic chỉ chốt hai: (a) issue của app trong phạm vi → đủ dòng; (b) issue của app trên board đang theo dõi nhưng ngoài phạm vi (kể cả board hạn chế của 119) → chỉ đếm, không lộ (issue-split-view mục 2, luật 031); (c) **không thuộc app** (ngoài mọi board đang theo dõi) → epic 054b ghi "con ngoài board chỉ thẻ title + link GitHub" mà không nói member. Thẻ (c) lấy bằng `gh` của admin: con khác repo có thể là repo member không đọc được trên GHES. Đây là quyết định sản phẩm → **Câu hỏi 1** (đề xuất: member thấy thẻ khi cùng repo với issue đang xem, khác repo chỉ đếm; dữ liệu hiện tại `childOtherRepo=0` nên 7 con ngoài board đều hiện).
8. **Route riêng thay vì thêm vào `GET /api/issues/:id`** (D-6): không đổi DTO trang issue (tránh re-lock), 054b tải panel quan hệ độc lập, trang issue không phải đọc thêm khi chưa có panel.
9. **Không event, không báo** khi quan hệ đổi (thêm/bỏ/đổi thứ tự con): epic không yêu cầu; nếu GitHub đẩy `Issue.updatedAt` khi thêm con thì poller đã xử lý như sửa issue (hiện trạng). Ghi rõ ở Ngoài phạm vi; hỏi xác nhận ở **Câu hỏi 2**.
10. **Cỡ: M (≈ 1 ngày)**, khớp roadmap. Backend nhiều mảnh nhỏ (port + adapter phân trang + hai fake + contract test; migration + repository; poll; read model + route; dọn khi gỡ). Không có UI. **Hai lượt implementer** (bước 1–4, 5–8). Không đề xuất tách thêm (Câu hỏi 3).
11. **Cần kiểm chứng (không bịa hành vi GitHub):**
    - Thứ tự node của `subIssues` = thứ tự trên GitHub web: chưa đo (spike không đo đổi thứ tự). Kiểm bằng bảng kiểm Windows bước 2 (so một cha trên GitHub web với JSON của route).
    - `subIssues` trả cả con đã đóng: chưa đo riêng (`children=207`, `listed=202` cộng 5 con của cha bị cắt khớp `total` = mọi con). Kiểm cùng bước 2.
    - Trần của GitHub (100 sub-issue mỗi cha, 8 tầng) là kiến thức chung về github.com, **chưa kiểm trên GHES 3.20**; thiết kế không dựa vào trần (phân trang tới hết, không duyệt cây).
    - `parent: null` không phân biệt "không có cha" với "cha không đọc được" (GraphQL trả null cả hai); spike `parentOffBoard=0`, không đo ca không đọc được.

## Quyết định thiết kế (đề xuất, chờ GATE 1; ADR-0058 Proposed)

### D-1. Port `GitHubGateway` (ADR-0058 QĐ 2)
- `ScanOptions.relations: boolean`. Poller truyền `true`. Mọi nơi gọi khác (`github-check` các cờ cũ, `scanProjectWithAssignees`) truyền `false` → **query quét giữ nguyên từng byte** như hôm nay (test byte có sẵn của 105/110 giữ xanh; tiền lệ ADR-0050).
- `ProjectIssueStamp.relations: ScanRelations | null` (`null` khi `relations: false`).
- `ScanRelations = { parent: RelatedIssueRef | null; subIssues: { total: number; nodes: readonly (RelatedIssueRef | null)[] } }`; `RelatedIssueRef = { nodeId, repo /* owner/name */, number, url, title, state: "OPEN" | "CLOSED" }`.
- `nodes` theo **thứ tự GitHub trả**, **đủ** (adapter đã phân trang); `null` = node con không đọc được. `total` = `subIssues.totalCount`. Không hứa `nodes.length === total` (con thêm/bớt giữa hai trang).
- `ProjectScan` thêm `subIssuePages: number` (số lần gọi trang con thêm; 0 khi `relations: false`).
- Phương thức của spike (`scanProjectWithRelations`, `introspectSubIssueSchema`, `RELATION_FIELDS`) **giữ nguyên** cho `github-check`; implementer được dùng lại `readRelations`/zod schema nếu không đổi output của `github-check`.

### D-2. Adapter `GhCliGateway` (ADR-0058 QĐ 3)
- `relations: true`: nhánh `... on Issue` của query quét thêm `parent { id number url title state repository { nameWithOwner } }` và `subIssues(first: 50) { totalCount pageInfo { hasNextPage endCursor } nodes { id number url title state repository { nameWithOwner } } }`. Tên operation giữ `ScanProject` hay đổi (vd `ScanProjectRelations`) do implementer chọn, miễn `fake-gh.mjs` nhận ra; owner/số/cursor/id vẫn là biến GraphQL.
- Với mỗi Issue có `subIssues.pageInfo.hasNextPage`: gọi `SubIssuePage($id: ID!, $cursor: String)` (`node(id:) { ... on Issue { subIssues(first: 50, after: $cursor) { pageInfo nodes { … } } } }`) tới hết, nối vào `nodes`, ngay trong `scanProject` (trước khi trả). Đếm vào `subIssuePages`.
- Trang phụ lỗi (kể cả `node` null, hình sai) → ném `GitHubFailure` (lý do theo phân loại có sẵn; hình sai → `bad_output`) → chu kỳ `FAIL`, không ghi gì (ADR-0058 Lựa chọn 6).
- Node con null → `null`; node cha null → `parent: null`.

### D-3. Fake và contract test
- `FakeGitHub` (trong bộ nhớ) đọc `GitHubFixture.subIssues` (thứ tự = thứ tự mảng), trả `relations` khi `relations: true`: con có trong `items`/`extraIssues` → `RelatedIssueRef` (`state` của item trên board; con trong `extraIssues` cần trường trạng thái mới, mặc định `OPEN`); id không có → `null`; `parent` = cha đầu tiên trong `subIssues` có chứa id (như `fake-gh.mjs` dòng 328). `subIssuePages` của fake trong bộ nhớ = số trang 50 cần thêm (để log giống nhau).
- `fake-gh.mjs`: query quét có `subIssues(first: 50` → trả 50 node đầu + `pageInfo`; operation `SubIssuePage` trả trang tiếp theo theo cursor. `SubIssueScan` của spike giữ nguyên.
- Contract test (chạy cho cả hai adapter): (1) `relations: false` → `relations` null, `subIssuePages` 0; (2) cha 3 con theo thứ tự [con trên board, con ngoài board, id không đọc được] → `nodes` đúng thứ tự, đúng trường, có `null`; `total` 3; con có `parent` trỏ cha; (3) cha 55 con → `nodes` đủ 55 đúng thứ tự, `total` 55, `subIssuePages` 1; (4) cây 3 tầng (A → B → D): B có `parent` A và `subIssues` [D].
- Harness e2e (việc của e2e-writer, đề xuất): `SeedIssue.subIssues?: string[]` (node id con theo thứ tự) và trạng thái cho issue `onBoard: false`; nạp lại board thay được danh sách con (để AC-4).

### D-4. Lưu trữ: migration `0039-sub-issue-relations.sql` (ADR-0058 QĐ 4)
- `ALTER TABLE project_issue ADD COLUMN status TEXT;` — tên option Status của item trên board này; `NULL` = không đọc field (`closedStatuses` rỗng: `scanStatusField` trả `null`, không đổi luật này), field không có / không phải single select, item chưa có giá trị.
- `CREATE TABLE issue_relation (issue_id TEXT PRIMARY KEY REFERENCES issue (id), parent_node_id TEXT, parent_repo TEXT, parent_number INTEGER, parent_url TEXT, parent_title TEXT, parent_state TEXT CHECK (parent_state IN ('OPEN','CLOSED')), sub_issue_total INTEGER NOT NULL CHECK (sub_issue_total >= 0)) STRICT;` — cột `parent_*` cùng NULL hoặc cùng có.
- `CREATE TABLE issue_sub_issue (parent_id TEXT NOT NULL REFERENCES issue (id), position INTEGER NOT NULL CHECK (position >= 0), child_node_id TEXT /* NULL = không đọc được */, repo TEXT, number INTEGER, url TEXT, title TEXT, state TEXT CHECK (state IN ('OPEN','CLOSED')), PRIMARY KEY (parent_id, position)) STRICT;` + chỉ mục `(child_node_id)` (tra "con này đang có trong danh sách nào" khi cần; implementer bỏ nếu không truy vấn).
- Không backfill. **Vắng hàng `issue_relation` = chưa quan sát quan hệ** (issue chưa nằm trên board nào được quét sau khi nâng cấp). Có hàng với `sub_issue_total = 0`, `parent_*` NULL = đã quan sát, không cha, không con.
- Tên bảng/cột là đề xuất; implementer đổi được nếu giữ ý nghĩa và ghi vào ADR-0058.

### D-5. Ghi ở chu kỳ poll (ADR-0058 QĐ 5)
- Hàm thuần (Tracking domain) `sameRelations(stored, next)`: so cha (mọi trường), `total`, danh sách theo thứ tự với mọi trường (kể cả `null`).
- `PollCycle`: lần quét gọi với `relations: true`. **Lấy mốc** và **transaction cuối của chu kỳ thường** (cùng chỗ `recordIssueCards`, `recordAssigneeSets`): với mỗi stamp có `relations` và có hàng `issue` (đọc trong transaction) → nếu khác bản đã lưu (hoặc chưa có) thì thay cả hàng `issue_relation` và danh sách `issue_sub_issue` của issue đó; giống → không ghi.
- `PARTIAL` vẫn ghi (như thẻ issue); `FAIL`, `SKIP removed` không ghi.
- **Status:** `recordMembership` và đường lấy mốc ghi `project_issue.status = stamp.status?.name ?? null`, chỉ khi khác (như `closed`, `onBoard`). Chu kỳ đầu sau nâng cấp ghi một lần cho mọi hàng (NULL → giá trị).
- **Không** phát event, không toast, không dấu chưa đọc / "vừa được assign", không job, không đổi `Issue.updatedAt` hay thẻ issue vì quan hệ.
- Một issue trên hai board: hai chu kỳ ghi cùng dữ liệu; so-khác-mới-ghi nên không ghi lặp.
- Issue rời mọi board: quan hệ giữ bản cuối (không làm mới, không xoá).

### D-6. Read model `IssueSubIssuesQuery` và HTTP (ADR-0058 QĐ 7)

| Route | Mức | Kết quả |
|---|---|---|
| `GET /api/issues/:id/sub-issues` | `read` (`tool: "translator"`) | 200 `IssueSubIssuesView` \| 404 `{ error: "issue_not_found" }` (issue không có hoặc ngoài phạm vi; cùng thân `GET /api/issues/:id`) |

```ts
type RelatedIssueView =
  | { kind: "in_app"; id: string; repo: string; number: number; url: string;
      titleSource: string; titleTranslation: { text: string; stale: boolean } | null;
      closed: boolean; status: string | null; assignees: string[]; contentsLoaded: boolean;
      subIssueCount: number | null }
  | { kind: "off_board"; repo: string; number: number; url: string; title: string; closed: boolean };

interface IssueSubIssuesView {
  issueId: string;
  parent: RelatedIssueView | { kind: "hidden" } | null;           // null: không có cha (hoặc chưa quan sát)
  subIssues: { total: number; items: RelatedIssueView[]; hidden: number; inaccessible: number } | null; // null: chưa quan sát
}
```

- **Phân loại** (hàm thuần Tracking domain, vd `relatedIssueVisibility(ref, boardsOfRef, scope, viewedIssueRepo)` → `in_app` | `hidden` | `off_board` | `omitted`):
  1. Có hàng `issue` và `isIssueInScope(boards, scope)` → `in_app`. (Phạm vi `all` luôn đúng khi có hàng `issue`.)
  2. Có hàng `issue` và đang nằm (`onBoard`) trên ít nhất một board đang theo dõi (ngoài phạm vi) → `hidden`.
  3. Còn lại (không có hàng `issue`, hoặc có nhưng không nằm trên board đang theo dõi nào) → `off_board` theo **Câu hỏi 1**: mặc định đề xuất admin luôn thấy; member thấy khi `ref.repo` trùng repo của issue đang xem (không phân biệt hoa thường), khác repo → tính vào `hidden` (với cha: `{ kind: "hidden" }`).
  - Node con `null` → `inaccessible` (mọi vai trò).
- **Dòng `in_app`:** `id` = node id (= id issue trong app, 054b mở `/issues/:id`); `repo/number/url` từ `RelatedIssueRef` đã lưu (GitHub hiện tại); `titleSource` = nội dung title đã tải, thiếu thì `issue_card.title`, thiếu nữa thì title đã lưu trong quan hệ; `titleTranslation` như Inbox/Backlog; `closed` = đóng hiệu lực (`issue.closed`); `status` = `project_issue.status` ở board `scopedBoardOf(boards của con, scope)`, không có board → `null`; `assignees` = `issue_assignee_set.logins`, vắng thì `issue.assignees`, vắng nữa `[]`; `contentsLoaded` như trang issue; `subIssueCount` = `sub_issue_total` của con nếu đã quan sát, không thì `null`.
- **Thẻ `off_board`:** từ dữ liệu đã lưu trong quan hệ; `closed = state === "CLOSED"`; không Status, không assignee (054b: "chỉ thẻ title + link").
- `items` theo `position`; `hidden` và `inaccessible` chỉ là số (không vị trí, không id). Với dữ liệu nhất quán: `items.length + hidden + inaccessible` = số node đã lưu.
- Cha: cùng phân loại; `parent_node_id` NULL → `parent: null`.
- Một `UnitOfWork.run` cho mọi câu đọc (ADR-0013). Không gọi `gh`, không ghi.
- Member không có translator → 403 (router, như mọi route `read` của translator).

### D-7. Gỡ board (bổ sung ADR-0056)
- `purgeIssues` thêm `issue_sub_issue` (cột `parent_id`) và `issue_relation` (cột `issue_id`) vào danh sách xoá, **trước** `issue`.
- Issue được giữ (còn hàng `project_issue` của board đang theo dõi khác) giữ nguyên quan hệ. Danh sách con của issue được giữ có thể trỏ tới node id vừa bị xoá → phân loại lại thành thẻ `off_board` (D-6 bước 3) từ dữ liệu đã lưu.

### D-8. Log
- Dòng `[poll]` OK/PARTIAL thêm `subPages=<n>` (= `ProjectScan.subIssuePages`) sau `pages=`; dòng lấy mốc cũng vậy. Chỉ số, không id/title/repo. Cập nhật bảng log ở `docs/operations/README.md` khi implement.
- Không dòng log riêng cho ghi quan hệ (đếm số issue đổi quan hệ là tuỳ chọn: `relChanged=<n>`, implementer chọn).

### D-9. Docs khi implement
- Ubiquitous language + `docs/domain/bounded-contexts/tracking.md`: thuật ngữ ở mục "Tác động domain" (analyst không sửa ở bước này theo giới hạn của lượt; implementer hoặc orchestrator thêm sau GATE 1).
- Hướng dẫn tool translator: chỉ mục route mới + dòng log (không màn hình mới).
- ADR-0058 → Accepted khi xong; ADR-0056 thêm "Bổ sung 054a" (danh sách dọn).

## Acceptance criteria
Quy ước e2e (như 117/119/120b): sau `reset` có admin mặc định (phiên sẵn). **P1** = `org:fake/1` (`seq` 1, "Fake Project", nguồn `config`) với quy tắc đóng `statusField: "Status", closedStatuses: ["Done"]` (`harness.setProjects`; cần có cột đóng thì lần quét mới đọc Status). **P2** = `org:fake/2` "Bảng thứ hai", admin thêm trong app (`POST /api/projects { url, statusField: "Status", closedStatuses: ["Done"] }`, nguồn `app`, `seq` 2) để gỡ được ở AC-6. Repo `fake/repo` trừ khi ghi khác. Nạp board bằng `harness.seedBoard` với `statusOptions: ["Todo", "Doing", "Done"]`; quan hệ bằng trường harness mới (D-3, e2e-writer chốt tên).
- Trên P1: **A** (#1, cha), **B** (#2, Status Doing, assignee `alice`), **C** (#3, `CLOSED`), **D** (#4, con của B), **R** (#5, con của S).
- Trên P2: **Q** (#20), **S** (#21).
- Ngoài board (`onBoard: false`): **X** (#10, `fake/repo`), **Y** (#11, repo `fake/other`).
- Con của A theo thứ tự: **C, B, X, Y, Q, N** (N = node id không tồn tại → không đọc được). Con của B: **D**. Con của S: **R**.
- "Đã quét" = `harness.runPoll()` sau khi nạp (lấy mốc cả hai board). **mem1** = member có translator, chỉ `org:fake/1`. "GET quan hệ của X" = `GET /api/issues/<node id X>/sub-issues`. Không có copy (không UI); JSON, mã HTTP, `kind` là hợp đồng.

```gherkin
Scenario: AC-1 Admin đọc danh sách con của issue cha: đúng thứ tự GitHub, đủ trường, issue chỉ có mốc dùng title Nhật
  Given P1, P2 như quy ước; đã quét
  When admin GET quan hệ của A
  Then 200; issueId = A; parent = null
  And subIssues.total = 6; subIssues.inaccessible = 1; subIssues.hidden = 0
  And subIssues.items theo thứ tự [C, B, X, Y, Q] với kind [in_app, in_app, off_board, off_board, in_app]
  And dòng C: closed true
  And dòng B: id = node id B, repo "fake/repo", number 2, url của B, titleSource = title Nhật của B, titleTranslation null, closed false, status "Doing", assignees ["alice"], contentsLoaded false, subIssueCount 1
  And dòng X: { kind "off_board", repo "fake/repo", number 10, url của X, title Nhật của X, closed false }; không có trường status, assignees
  And dòng Q: kind in_app (admin phạm vi all; Q nằm trên P2)
  And harness.toasts() không có mục nào do quan hệ

Scenario: AC-2 Cây nhiều tầng: issue con biết cha và con của nó
  Given P1, P2 như quy ước; đã quét
  When admin GET quan hệ của B
  Then parent = { kind "in_app", id A, number 1, … }; subIssues.items = [D] (in_app), total 1
  When admin GET quan hệ của D
  Then parent là B (in_app); subIssues = { total 0, items [], hidden 0, inaccessible 0 }
  When admin GET quan hệ của X (không có trong app) hoặc một id không tồn tại
  Then 404 { "error": "issue_not_found" }

Scenario: AC-3 Member: con và cha ngoài phạm vi chỉ được đếm, không lộ; issue ngoài phạm vi là không tồn tại
  Given P1, P2 như quy ước; đã quét; mem1 đăng nhập
  When mem1 GET quan hệ của A
  Then subIssues.items theo thứ tự [C, B, X] (X cùng repo với A: thẻ off_board, theo mặc định Câu hỏi 1)
  And subIssues.hidden = 2 (Q trên P2 ngoài phạm vi; Y khác repo); subIssues.inaccessible = 1; total 6
  And thân JSON không chứa node id, số (#20, #11), title hay url của Q và Y, không chứa "fake/other"
  When mem1 GET quan hệ của R
  Then parent = { "kind": "hidden" } (S chỉ trên P2); thân không chứa node id, số, title của S
  And admin GET quan hệ của R thì parent là S (in_app)
  When mem1 GET quan hệ của Q (ngoài phạm vi)
  Then 404 { "error": "issue_not_found" }
  And member không có tool translator GET quan hệ của A → 403

Scenario: AC-4 Quan hệ đổi trên GitHub được cập nhật ở lần quét kế tiếp, không trước; không báo, không job
  Given P1, P2 như quy ước; đã quét; harness.toasts() và job của "/queue" (admin) ghi lại
  When trên GitHub giả: con của A thành [B, C, Z] (bỏ X, Y, Q, N; Z là issue mới #6 trên P1 có Status Todo), C mở lại (OPEN), title của B đổi; Issue.updatedAt của A không đổi
  Then (chưa quét) admin GET quan hệ của A vẫn như AC-1
  When harness.runPoll()
  Then admin GET quan hệ của A: items theo thứ tự [B, C, Z], total 3, inaccessible 0; dòng C closed false; dòng B titleSource là title mới; dòng Z status "Todo"
  And admin GET quan hệ của X vẫn 404; GET quan hệ của Q có parent = null
  And harness.toasts() không thêm mục nào do A; "/queue" không có job mới của A

Scenario: AC-5 Title Việt khi con đã được dịch
  Given P1, P2 như quy ước; đã quét
  When B được tải nội dung và dịch xong (vd Issue.updatedAt của B tăng rồi harness.runPoll() và hàng đợi dịch chạy xong; e2e-writer chọn đường)
  Then admin GET quan hệ của A: dòng B contentsLoaded true, titleSource = title Nhật của B, titleTranslation = { text: <bản dịch của FakeTranslator>, stale: false }

Scenario: AC-6 Gỡ board xoá quan hệ của issue bị xoá; con trỏ tới issue đã xoá thành thẻ ngoài board
  Given P1, P2 như quy ước (P2 do admin thêm, nguồn app); đã quét
  When admin gỡ P2 (luồng gỡ của 120a; Q và S chỉ thuộc P2 nên bị xoá)
  Then 200 như 120a; admin GET quan hệ của A: dòng thứ 5 là { kind "off_board", number 20, … } (Q), các dòng khác như AC-1
  And admin GET quan hệ của R: parent = { kind "off_board", number 21, … } (S)
  And admin GET quan hệ của Q → 404
  And harness.runPoll() chạy OK (không lỗi khoá ngoại)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/054a-sub-issue-relations.spec.ts` (tạo ở bước 3) |
| AC-2 | e2e | như trên |
| AC-3 | e2e | như trên |
| AC-4 | e2e | như trên |
| AC-5 | e2e | như trên |
| AC-6 | e2e | như trên |
| AC-7 Adapter: `relations: false` → query quét giữ nguyên từng byte, `relations` null; `github-check --sub-issues` và các cờ cũ in như cũ | unit | `gh-cli-gateway.test.ts`, `run-github-check.test.ts`, `sub-issues.test.ts` (giữ xanh, không sửa kỳ vọng) |
| AC-8 Contract: thứ tự, `null`, cha, cây 3 tầng, **55 con đủ và đúng thứ tự, `subIssuePages` 1** (cả `FakeGitHub` lẫn `GhCliGateway` + `fake-gh.mjs`) | unit (contract) | `shared/ports/testing/github-gateway.contract.ts` |
| AC-9 Trang con phụ lỗi → `GitHubFailure` → chu kỳ `FAIL`, quan hệ và mọi dữ liệu đã lưu không đổi; vòng sau OK thì ghi | unit | `gh-cli-gateway.test.ts`, `poll-cycle.test.ts` |
| AC-10 Ghi khi khác: quét lại không đổi → không câu ghi nào vào `issue_relation`/`issue_sub_issue`/`project_issue.status`; đổi một trường bất kỳ (thứ tự, title con, state con, cha, total) → thay đúng issue đó | unit | `poll-cycle.test.ts`, `sqlite-tracking-repository.test.ts`, test của `sameRelations` |
| AC-11 Lấy mốc ghi quan hệ + Status không event; chưa quan sát (vắng hàng) → `subIssues: null`, `parent: null` | unit | `poll-cycle.test.ts`, `issue-sub-issues.test.ts` (query) |
| AC-12 Phân loại: `in_app`/`hidden`/`off_board`/`inaccessible` theo phạm vi `all`/`only`, board đã bỏ, issue rời mọi board, cùng/khác repo (không phân biệt hoa thường); Status theo `scopedBoardOf` khi con trên hai board; board không có cột đóng (`closedStatuses` rỗng) → `status: null` | unit | test hàm phân loại (Tracking domain), `issue-sub-issues.test.ts` |
| AC-13 Migration `0039` chạy trên DB có dữ liệu (không backfill, `project_issue.status` NULL); `purgeIssues` xoá hai bảng mới | unit | test migration/repository sẵn có |
| AC-14 Dòng `[poll]` có `subPages=<n>` (0 khi không cha nào > 50 con) | unit | `poll-line.test.ts` |

### Re-lock e2e đã khoá
- **Không dự kiến.** Không đổi DTO `GET /api/issues/:id`, không đổi màn hình, không đổi route có sẵn; query quét của poller đổi nhưng e2e đi qua `FakeGitHub`; route mới là `read` (030 AC-19, 032 AC-13 kiểm route ghi). e2e-writer xác nhận ở bước 3; đỏ → báo, không tự sửa.

## Tác động domain
- **Thuật ngữ mới** (→ `ubiquitous-language.md`, thêm khi implement):
  - **Sub-issue / Issue cha** — `ScanRelations.subIssues` / `parent`; quan hệ Sub-issues gốc của GitHub, đọc ở lần quét board; con có thứ tự của GitHub; con có thể ngoài board / khác repo / không đọc được.
  - **Quan hệ cha/con của issue** — `issue_relation` + `issue_sub_issue`; ghi khi khác theo lần quét thành công gần nhất; vắng = chưa quan sát.
  - **Status trên board** — `ProjectIssue.status` (tên option Status của item trên một board; khác **đóng trên board**).
  - **Con ngoài board** (`off_board`), **con ngoài phạm vi** (`hidden`, chỉ đếm), **con không đọc được** (`inaccessible`, chỉ đếm).
- **Aggregate / invariant:** Tracking: (1) quan hệ chỉ đổi qua lần quét thành công (lấy mốc hoặc chu kỳ thường), chỉ ghi khi khác, không phát event; (2) read model không lộ id/số/title/repo của con/cha ngoài phạm vi người xem (031); (3) gỡ board xoá quan hệ của issue bị xoá.
- **Event:** không có event mới.
- **Port đổi:** `GitHubGateway.scanProject` (`ScanOptions.relations`, `ProjectIssueStamp.relations`, `ProjectScan.subIssuePages`); `TrackingRepository` thêm đọc/ghi quan hệ (vd `getRelations(ids)`, `saveRelations(issueId, relations)`) và Status trong `saveProjectIssue`/`listBoardsOf`.
- **ADR:** `docs/architecture/adr/0058-sub-issue-relations-from-board-scan.md` (Proposed): nguồn, chỗ đọc, phân trang, lưu, ghi, dọn, read model. Bổ sung ADR-0010, ADR-0022, ADR-0050, ADR-0056.

## UI (nếu có)
Không có (Cần UI: không). Hình JSON ở D-6 là hợp đồng cho 054b; 054b có thể đề nghị thêm trường (quay lại GATE 1 rút gọn của 054a nếu 054a đã merge).

## Ngoài phạm vi
- Panel, link "Issue cha", bấm là đổi, Back, copy, trạng thái tải/lỗi của panel (054b).
- Hai popup song song (055), pin (056): dưới đường cắt.
- Tạo/sửa/sắp xếp sub-issue lên GitHub.
- Tải nội dung / dịch con ngoài board (epic mục 4 "Để sau"); thẻ ngoài board không có nút.
- Báo (toast, chuông, dấu chưa đọc) khi quan hệ đổi (Câu hỏi 2).
- Tiến độ x/y hay số con trên dòng Inbox/Backlog; lọc theo cha.
- Hiện các nhắc `#số` / tasklist trong body thành link (ADR-0014; spike kết luận là story khác).
- Tracked issues (không có trên GHES), field "Parent issue" của board Projects.
- Làm mới quan hệ của issue đã rời mọi board; đọc quan hệ khi mở trang (gọi `gh` theo yêu cầu).
- Đổi DTO `GET /api/issues/:id`.

## Câu hỏi mở
(Câu 1, 2 là quyết định sản phẩm epic chưa chốt; câu 3 là quy trình. Mọi câu có phương án đề xuất; analyst không tự chốt.)
- [x] 1. **Member có thấy thẻ của con/cha ngoài board (không thuộc board đang theo dõi nào) không?** Epic 054b ghi "con ngoài board chỉ thẻ title + link GitHub" nhưng không nói member; epic cũ (issue-split-view mục 2) chỉ chốt con trên board **ngoài phạm vi** là chỉ đếm. Thẻ ngoài board lấy bằng `gh` của admin, có thể thuộc repo member không có quyền trên GHES (app không kiểm quyền GHES của member: 118s đã bỏ). **Đề xuất (C): member thấy thẻ khi con cùng repo với issue đang xem; khác repo → chỉ đếm vào `hidden`; admin luôn thấy.** Lý do: issue cùng repo member đã thấy qua board của mình nên không lộ thêm loại dữ liệu mới; dữ liệu công ty hiện tại `childOtherRepo=0` nên cả 7 con ngoài board vẫn hiện (giữ mục tiêu 4 của epic). Phương án: (A) mọi người xem issue cha đều thấy thẻ (đơn giản nhất, có thể lộ title repo khác); (B) member không thấy thẻ ngoài board nào, chỉ đếm (an toàn nhất, member mất 7 thẻ trên board công ty). Đổi phương án chỉ đổi một nhánh của hàm phân loại và AC-3. **Chốt (GATE 1, orchestrator theo uỷ quyền, 2026-12-17): (C).** Ghi vào danh sách user xác nhận cuối chiến dịch.
- [x] 2. **Thêm/bỏ/đổi thứ tự sub-issue có báo gì không** (toast, chuông, dấu chưa đọc, Inbox)? **Đề xuất: không** (chỉ cập nhật dữ liệu ở lần quét kế tiếp). Lý do: epic không yêu cầu; quan hệ đổi thường đi cùng tạo issue con mới (đã được báo như issue mới nếu nằm trên board) hoặc sửa issue (nếu GitHub đẩy `Issue.updatedAt`, poller đã xử lý). Phương án: báo "issue X có sub-issue mới" cho người Quan tâm issue cha (cần event mới + read model chuông; story riêng). **Chốt: không báo.**
- [x] 3. **Cỡ / tách:** **Đề xuất giữ một story M, hai lượt implementer** (bước 1–4 dữ liệu GitHub + lưu + poll; bước 5–8 read model, route, dọn, docs). Phương án: tách 054a1 (port + lưu + poll) / 054a2 (read model + route); không đề xuất vì 054a1 không có cách kiểm bằng e2e (chưa có route) và 054b cần cả hai. **Chốt: một story M, hai lượt.**

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(tracking): … (054a)`; TDD theo AC ở cột Khoá bằng.)
1. **Port + contract test + fake** (D-1, D-3): kiểu `ScanRelations`, `RelatedIssueRef`, `ScanOptions.relations`, `ProjectScan.subIssuePages`; mọi nơi gọi `scanProject` truyền `relations` (poller `true`, còn lại `false`); contract test mới (AC-8) đỏ; `FakeGitHub` đọc `GitHubFixture.subIssues` (+ trạng thái cho `extraIssues`) → xanh cho fake trong bộ nhớ. Kiểm: `pnpm test` contract `FakeGitHub`.
2. **Adapter `GhCliGateway` + `fake-gh.mjs`** (D-2): trường trong query quét khi `relations: true`, `SubIssuePage` + phân trang + đếm, lỗi trang phụ ném `GitHubFailure`; `fake-gh.mjs` cắt 50 + trả trang theo cursor. Kiểm: contract (AC-8) cho `GhCliGateway`, AC-7 (byte cũ, `github-check` cũ), phần adapter của AC-9.
3. **Migration `0039` + repository** (D-4, D-7): `project_issue.status`, `issue_relation`, `issue_sub_issue`; `TrackingRepository` đọc/ghi quan hệ, Status trong `saveProjectIssue`/`listBoardsOf`; `purgeIssues` thêm hai bảng. Kiểm: AC-13, test repository.
4. **Poll** (D-5, D-8): `sameRelations` (domain), ghi ở lấy mốc + transaction cuối, Status trong `recordMembership`/lấy mốc, `subPages=` trong dòng `[poll]`. Kiểm: AC-9 (phần poll), AC-10, AC-11 (phần poll), AC-14. — *Hết lượt implementer 1.*
5. **Phân loại** (D-6, domain thuần): hàm phân loại theo phạm vi + Câu hỏi 1. Kiểm: AC-12.
6. **Read model `IssueSubIssuesQuery`** (`queries/issue-sub-issues.ts`): title/bản dịch như Inbox, Status theo `scopedBoardOf`, assignee, `subIssueCount`, `hidden`/`inaccessible`. Kiểm: AC-11 (phần query), AC-12.
7. **Route** `GET /api/issues/:id/sub-issues` (`read`, 404 như trang issue) + nối composition root (nhánh thật và fake). Kiểm: e2e AC-1…AC-6 xanh.
8. **Docs:** UL + `tracking.md` (D-9), hướng dẫn tool translator (route, log), `docs/operations/README.md` (`subPages=`), ADR-0058 → Accepted, ADR-0056 "Bổ sung 054a".

### Bảng kiểm Windows (thủ công, không chặn merge; chỉ đọc số/so trên máy công ty, không gửi dữ liệu ra ngoài)
1. Ghi `ms=` và `pages=` của vài dòng `[poll]` của board công ty **trước** khi nâng cấp; sau nâng cấp ghi `ms=`, `pages=`, `subPages=` (kỳ vọng `subPages=1`, `pages` không đổi); ghi cả `skipped=…noaccess` trước/sau (nếu tăng: trường `subIssues` lỗi làm item mất `content`, báo lại). `ms` sau ≤ 2 lần trước (ngưỡng ADR-0022); vượt → báo để mở lại ADR-0058.
2. Mở `/api/issues/<id cha>/sub-issues` trên trình duyệt (đã đăng nhập admin) cho cha có nhiều con nhất và một cha có con đã đóng; so với mục Sub-issues trên GitHub web: số con, **thứ tự**, con đã đóng, 7 con ngoài board ra `off_board`. Chỉ ghi lại khớp/không khớp (và số), không chép title.
3. Đăng nhập một member chỉ được xem board công ty, mở cùng URL: không thấy dòng nào của board khác; `hidden` đúng số con trên board khác.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-17 | analyst: spec draft, 14 AC (6 e2e qua HTTP, 8 unit/contract), Cần UI **không**. Cỡ M, hai lượt implementer. ADR-0058 Proposed (nguồn Sub-issues gốc, đọc ở Quét, `ScanOptions.relations`, phân trang `SubIssuePage` trong adapter, migration `0039` gồm `project_issue.status` + `issue_relation` + `issue_sub_issue`, ghi khi khác không event, dọn khi gỡ board, route `GET /api/issues/:id/sub-issues`, phân loại theo phạm vi). Không re-lock dự kiến (e2e-writer xác nhận). 3 câu hỏi mở: Câu 1 (member và thẻ ngoài board, đề xuất cùng repo), Câu 2 (không báo khi quan hệ đổi), Câu 3 (giữ một story). Chưa sửa UL/`tracking.md` (giới hạn lượt: chỉ spec + ADR); để bước 8. Rủi ro: chi phí quét thật (thêm `url title state` so với số đo 1.24), thứ tự `subIssues` chưa kiểm trên GHES |
| GATE 1 | 2026-12-17 | orchestrator tự duyệt (uỷ quyền) theo mặc định analyst: Câu 1 = (C) member thấy thẻ con/cha ngoài board khi cùng repo với issue đang xem, khác repo chỉ đếm, admin luôn thấy (epic chưa chốt; ghi để user xác nhận cuối chiến dịch, đổi sang A/B chỉ đổi một nhánh phân loại + AC-3); Câu 2 = không báo khi quan hệ đổi; Câu 3 = một story M, hai lượt implementer. Cần UI không nên bỏ bước 2 Design. Spec approved. |
| 3 e2e | 2026-12-17 | e2e-writer: `e2e/specs/054a-sub-issue-relations.spec.ts`, 6 test (AC-1…AC-6, mỗi AC một test, chỉ HTTP: `GET /api/issues/:id/sub-issues`, `/api/queue`, `harness.toasts()`). Dữ liệu quan hệ khai báo trong spec e2e: trường `subIssues: string[]` trên issue của `seedBoard` (node id con theo thứ tự; id không có = không đọc được), kiểu cục bộ `SeedIssue & { subIssues? }`. Harness implementer phải thêm (D-3): `SeedIssue.subIssues` trong `e2e/support/harness.ts`; `subIssues` trong `boardIssueSchema` (`test-harness/routes.ts`, hiện schema không strict nên trường bị bỏ im lặng); `FakeGitHub.seedBoard` dựng `GitHubFixture.subIssues` và giữ `state` của issue `onBoard: false`; `FakeGitHub.scanProject` tra cha/con qua **mọi board đã nạp** (A trên P1 có con Q trên P2; S trên P2 có con R trên P1); nạp lại board thay danh sách con. AC-5 dùng `POST /api/issues/:id/load` + `translate-now` + `harness.runTranslation()` với `setTranslationOutputs`. Rà e2e đã khoá: không thấy test nào đỏ do 054a (không e2e nào `toEqual` `stats` của poll, dòng `[poll]`, DTO `GET /api/issues/:id` hay liệt kê route) → không re-lock. Không `e2e:lock`. Chỉ kiểm được typecheck + `playwright test --list` (không có trình duyệt Playwright trên máy). |
| 4–5 Implement + verify | 2026-12-17 | implementer (một lượt, bước 1–8): commit `ad4cd61` port + fake + contract (AC-8), `30745fa` adapter `GhCliGateway` + `fake-gh.mjs` (`SubIssuePage`, AC-7/AC-8/AC-9 phần adapter), `0507527` migration `0039` + repository (AC-13), `f4f950b` poll (`sameRelations`, Status trên board, `subPages=`; AC-9/10/11/14), `e19ad74` phân loại `relatedIssueVisibility` (AC-12), `a32b821` read model `IssueSubIssuesQuery` (AC-11/12), `c9e100c` route `GET /api/issues/:id/sub-issues` (`read`) + nối `buildQueries` (dùng chung nhánh thật/fake; test nối dây fail khi bỏ dòng), docs. Lệch nhỏ: 3 danh sách `Object.keys` trong `gh-cli-gateway.test.ts` thêm `subIssuePages` (trường port mới, query cũ vẫn giữ từng byte); `run-user.test.ts` schema 38 → 39 nằm ở commit poll; không index `child_node_id`; `ProjectIssue.status` tuỳ chọn khi ghi; không `relChanged`. Ghi nhận ở ADR-0058 (Accepted). e2e AC-1…AC-6 chỉ rà bằng đọc (máy không có trình duyệt Playwright). |
| 6 Review + 7 Đóng | 2026-12-22 | reviewer APPROVE (HEAD f017c3a; 7279 test, CI xanh cả e2e trên f017c3a). Should-fix: ADR-0058 chưa ghi chỗ hở của luật cùng repo (con/cha chưa có hàng `issue` hoặc chỉ trên board đã bỏ thành thẻ `off_board` mà member cùng repo thấy) — đã thêm dòng (−) ở Hệ quả và đưa vào danh sách user xác nhận. Nit 1 (comment cũ ở `run-github-check.ts` về query của poller) và nit 3 (bảng kiểm Windows ghi thêm `noaccess`) đã sửa. Nit để lại: AC-7 phải thêm `subIssuePages` vào 3 danh sách `Object.keys` trong `gh-cli-gateway.test.ts` (port có trường mới, query cũ vẫn giữ byte). |
