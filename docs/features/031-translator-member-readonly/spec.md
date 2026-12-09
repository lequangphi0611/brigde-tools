# 031 — Translator chỉ xem cho member

- Trạng thái: done
- Tool: translator (read model `queries/`, route `translator-api.ts`, web `apps/app/web/src/tools/translator/`); dùng cơ chế nền tảng của 030/061 (`projectScopeOf`, `adminOnly`, `requireAdminPage`, `useIsAdmin`, trang chưa được cấp quyền)
- Context: **Tracking** (read model Inbox, Backlog, trang issue, project đang xem: lọc theo **phạm vi project**; hàm thuần mới ở domain); **Identity & Access** (chỉ gắn `adminOnly` cho thêm hai route, không đổi domain); web shell (`ToolDefinition.bell` chỉ admin) và web translator (ẩn thao tác ghi, màn chưa có board)
- Cần UI: **có, ít** (ẩn phần tử có sẵn + một trạng thái trống theo mẫu `PageMessage` có sẵn + vài biến thể copy). **Đề xuất không cần Design Artifact** (Câu hỏi 9): copy và `data-testid` chốt ở mục UI bên dưới.

> **Nguồn:** dòng 031 của `docs/product/roadmap.md` và dòng 031 của `docs/product/epics/platform.md` (replan 2026-12-09): "Translator ở chế độ chỉ xem cho member: Inbox, Backlog, tìm kiếm, trang issue/panel và bộ đếm chỉ gồm issue nằm trên **ít nhất một board được cấp** (lọc ở `queries/`; ngoài phạm vi = không tồn tại); ẩn với member: chuông, nút đọc/chưa đọc, Dịch ngay, mở bằng URL, Tải nội dung, Thêm project, `/onboarding`; **mở trang không đánh dấu đã đọc khi người xem không phải admin** … Hàng đợi và Tình trạng … đã khoá ở 061; **không lọc hàng đợi theo board cho member**. Member chưa được cấp board nào → màn trống có hướng dẫn liên hệ admin." Cỡ M, phụ thuộc 030 ✅, 048 ✅, 061 ✅. GATE 1 của epic (2026-12-05) đã chốt: member chỉ xem board admin chỉ định; chưa cần chưa đọc riêng từng người; mở trang của member không đổi trạng thái đọc của admin; chuông và nút đọc chỉ admin; member không Dịch ngay, không thao tác hàng đợi, không thêm project.
>
> **Ghi chú lỗi thời:** spec 030 (Câu hỏi 2, "Phản biện" ý 2) còn ghi 031 gắn `adminOnly` cho `/api/queue`, `/api/status*` và "hàng đợi chỉ gồm project được cấp". Đã thay bởi 061 (xong) và replan 2026-12-09. 031 chỉ còn `/api/onboarding`, `/api/unread`.

## User story
Là member được admin cấp translator với một số board, tôi muốn xem Inbox, Backlog, tìm kiếm và đọc bản dịch của đúng các board đó mà không thấy board khác, không thấy nút mình không dùng được, và việc tôi mở issue không làm mất "chưa đọc" của admin, để đọc issue tiếng Nhật bằng tiếng Việt mà không ảnh hưởng tới cách admin vận hành app.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 030 lo lớp route và phía ghi của `PUT /api/viewing-project`; 061 lo Hàng đợi/Tình trạng; 031 lo **mọi chỗ đọc còn lại** của translator và chế độ chỉ xem trên web. Không đụng 052 (SSE chưa có, xem ý 8).
2. **Bảo mật nằm ở server, đa phần đã có.** Mọi route `write` của translator đã trả `403` cho member từ 030 (`decideRouteAccess`), trước handler, nên member không dò được issue nào tồn tại qua route ghi. Việc còn thiếu ở server chỉ là: (a) bốn read model nhận phạm vi project; (b) `adminOnly` cho `GET /api/unread`, `GET /api/onboarding`. Mọi việc ở web là phụ: ẩn để member không bấm vào nút sẽ nhận `403`, và **không bắn request bị từ chối** (một `403 forbidden` làm web đọc lại phiên và chạy lại guard, 030 D-8; lặp mỗi 3 giây là nhiễu).
3. **Hai thay đổi server và web phải đi cùng một PR.** Nếu khoá `GET /api/unread` mà chuông member còn mount, chuông poll mỗi 3 giây nhận `403` → web đọc lại phiên liên tục. Kế hoạch đặt bước web ẩn chuông và bỏ guard onboarding cho member **trước** bước gắn `adminOnly`.
4. **"Issue trong phạm vi" phải định nghĩa chính xác** (D-1). Issue nằm trên nhiều board (ADR-0021): member thấy issue nếu nó **đang nằm** (`ProjectIssue.onBoard = true`) trên ít nhất một board **đang theo dõi** (`removedAt = null`) **thuộc phạm vi**. Issue đã rời board được cấp (`onBoard = false`) mà còn ở board khác → ngoài phạm vi (404). Admin (`all`) giữ nguyên hành vi cũ ở trang issue (thấy cả issue đã rời mọi board), không đổi e2e đã khoá.
5. **Đọc/chưa đọc vẫn là một trạng thái chung của admin** (GATE 1). Member không đổi được (route ghi `403` từ 030) và không thấy (chấm, chữ đậm, số chưa đọc ở `/projects`, nút đọc, chuông). Đề xuất trung tính hoá ở server (`unread: false`, `unreadCount: 0` khi phạm vi không phải `all`) để web không còn nhánh nào tự gửi `read` cho member, kèm ẩn nút bằng vai trò ở web (Câu hỏi 4).
6. **Project đang xem không được cấp.** Không cần code mới: `resolveViewingProject(selected, viewable)` với `viewable = project đang theo dõi ∩ phạm vi` tự rơi về board được cấp có `seq` nhỏ nhất, **không ghi lại** lựa chọn cũ (048 D-2). Admin thu hồi board đang xem → lần poll kế tiếp member thấy board khác; cấp lại → lựa chọn cũ có hiệu lực lại.
7. **`/api/onboarding` khoá `adminOnly`, không lọc** (Câu hỏi 1). DTO chứa đường dẫn `config.json` trên máy server (thông tin vận hành) và trả lời "app đã có project chưa", câu hỏi chỉ có nghĩa với admin. Member không qua guard 022: `/`, `/backlog`, `/projects` của member không gọi `/api/onboarding`; member không có board nào trong phạm vi thấy **màn chưa có board** ngay tại trang. `/onboarding` và `/projects/new` thành **trang chỉ admin** (061).
8. **Realtime/SSE, toast: không có kênh rò.** Hiện chưa có SSE (052 làm sau, đã ghi "event chỉ chứa tên key, client tải lại qua API có kiểm quyền"). Toast do `Notifier` bắn trên chính máy server (Windows của admin), không gửi tới phiên nào; member không nhận toast. Không cần AC; ghi ràng buộc cho 052 ở "Ngoài phạm vi".
9. **Trang issue lộ id project gốc.** `IssuePageView.issue.projectId` là project gốc (có thể là board không được cấp, vd. `org:fake/2`). Web không dùng trường này. Đề xuất: với phạm vi `only`, trả id board trong phạm vi có `seq` nhỏ nhất mà issue đang nằm (D-3). Nhỏ, nhưng là "không tồn tại" đúng nghĩa.
10. **Hàng đợi không lọc theo board** (replan 2026-12-09): giữ. Trang issue của member vẫn có `queue.paused`/`waiting` (hộp "Hàng đợi đang tạm dừng" copy member đã chốt ở 061).
11. **E2E đã khoá bị ảnh hưởng: không thấy.** Đã rà các spec có `role: "member"` (030, 033, 058, 061, 062, 063): member luôn được cấp `org:fake/1` = project mặc định sau `reset`, nên Inbox vẫn có I_A (030 AC-14, 061 AC-7/AC-9). 030 AC-16 (member không tool mở `/onboarding`, `/projects/new`) vẫn ra biến thể `no-tools`/`tool` vì `requireTool` chạy trước `requireAdminPage`. 030 AC-19 (member POST `read` → 403) không đổi. Spec chạy bằng admin `fake-user` không đổi (phạm vi `all`). Không cần re-lock; e2e-writer kiểm lại khi viết.
12. **Cỡ: M, sát trần.** Server: 4 read model + 1 hàm domain + 2 cờ route + test. Web: ~10 điểm ẩn theo vai trò, 3 guard, 1 trạng thái trống, ô project đang xem. Nếu vượt một ngày: tách **031a** (server + ẩn chuông/guard onboarding ở web, AC-1…AC-8 và AC-15, AC-16) và **031b** (ẩn nút còn lại, màn `/projects`, ô sidebar: AC-9…AC-14 phần UI). 032 cần cả hai (Câu hỏi 10).

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Phạm vi xem của translator (Tracking, domain thuần)
- `viewableProjects(active, scope)` (`contexts/tracking/domain/viewing-project.ts`, cạnh `resolveViewingProject`): `active.filter(p => inScope(scope, p.id))`, giữ thứ tự `seq`. Đây là **project xem được** (048) từ 031.
- `isIssueInScope(boards, scope)` (cùng thư mục, file mới `issue-scope.ts`): `scope.kind === "all"` → `true`; `only` → có ít nhất một `IssueBoard` với `onBoard = true`, project đang theo dõi, `inScope(scope, projectId)`. Đầu vào là kết quả `TrackingRepository.listBoardsOf([issueId])` (đã có, không thêm port).
- Bất biến (ghi ở `tracking.md`): chỉ admin có phạm vi `all` (ADR-0031 D-1); member có phạm vi `only(...)`, kể cả rỗng.

### D-2. Read model nhận phạm vi
| Read model | Đổi | Member (`only`) | Admin (`all`) |
|---|---|---|---|
| `IssueListQuery.list({ viewer, scope, … })` (`GET /api/issues`) | `active` → `viewableProjects(active, scope)` cho cả `projects`, project đang xem hiệu lực và `?project=<seq>` tường minh | `projects` chỉ board xem được; `project=<seq>` ngoài phạm vi → `project: null`, `issues: []` (như `seq` không tồn tại); `unread: false`, `lastTranslatedAt: null` mọi dòng | không đổi |
| `BacklogQuery.get({ viewer, scope, … })` (`GET /api/backlog`) | như trên | như trên (Backlog không có read state) | không đổi |
| `ViewingProjectQuery.get({ viewer, scope })` (`GET /api/viewing-project`) | như trên | chỉ board xem được; `unreadCount: 0` mọi project; không có board nào → `{ project: null, projects: [] }` | không đổi |
| `IssuePageQuery.get(issueId, scope)` (`GET /api/issues/:id`) | `isIssueInScope` trước khi đọc nội dung | ngoài phạm vi → `undefined` → `404 { "error": "issue_not_found" }` (giống hệt issue không tồn tại); trong phạm vi: `read = { unread: false, lastTranslatedAt: null }`, `issue.projectId` = board trong phạm vi `seq` nhỏ nhất mà issue đang nằm | không đổi (kể cả issue đã rời mọi board) |
| `UnreadQuery`, `OnboardingQuery`, `QueueQuery`, `StatusQuery` | không đổi; route chỉ admin | — | không đổi |

- "Read state trung tính" (`unread: false`, `unreadCount: 0`, `lastTranslatedAt: null`) áp khi `scope.kind !== "all"` (Câu hỏi 4). Tìm (`q`) chạy sau khi đã giới hạn project nên không thể trả issue ngoài phạm vi.

### D-3. Route translator (bảng đầy đủ, 24 route)
Cột "Member" là kết quả sau 031 với member có translator. "Đổi ở 031" chỉ ghi phần mới.

| Route | Mức | Member | Đổi ở 031 |
|---|---|---|---|
| `GET /api/issues` | read | 200, lọc phạm vi | truyền `projectScopeOf(c)` |
| `GET /api/issues/:id` | read | 200 / 404 theo phạm vi | truyền `projectScopeOf(c)` |
| `POST /api/issues/:id/translate-now` | write | 403 | — |
| `GET /api/unread` | read + **adminOnly** | 403 | **gắn `adminOnly`** |
| `POST /api/issues/:id/read` | write | 403 | — |
| `POST /api/issues/:id/unread` | write | 403 | — |
| `POST /api/unread/mark-all-read` | write | 403 | — |
| `POST /api/issues/:id/relisten` | write | 403 | — |
| `GET /api/queue` | read + adminOnly (061) | 403 | — |
| `POST /api/issues/:id/cancel-translation` | write | 403 | — |
| `POST /api/queue/jobs/:jobId/retry` | write | 403 | — |
| `POST /api/queue/pause` | write | 403 | — |
| `POST /api/queue/resume` | write | 403 | — |
| `POST /api/issues/open-by-url` | write | 403 | — |
| `POST /api/issues/:id/load` | write | 403 | — |
| `GET /api/backlog` | read | 200, lọc phạm vi | truyền `projectScopeOf(c)` |
| `GET /api/onboarding` | read + **adminOnly** | 403 | **gắn `adminOnly`** |
| `GET /api/status` | read + adminOnly (061) | 403 | — |
| `GET /api/status/summary` | read + adminOnly (061) | 403 (probe loopback không phiên vẫn 200) | — |
| `POST /api/status/checks` | write | 403 | — |
| `POST /api/projects/inspect` | write | 403 | — |
| `POST /api/projects` | write | 403 | — |
| `GET /api/viewing-project` | read | 200, lọc phạm vi | truyền `projectScopeOf(c)` |
| `PUT /api/viewing-project` | self | 200 / 404 theo phạm vi (030) | — |

`GET /api/onboarding` không nằm trong `OPERATIONAL_PROBE_PATHS`: không phiên → 401 như cũ.

### D-4. Web: chế độ chỉ xem
Vai trò đọc bằng `useIsAdmin()` / `isAdminSession` (061, `shared/api/viewer-role.ts`): chưa biết phiên → coi như **không phải admin** ở các điểm gọi API chỉ admin (không gọi), như 061.
- **Chuông:** `ToolBell.adminOnly?: true` (shell), translator khai `adminOnly: true`; hàm thuần `visibleBell(tools, session)` cạnh `visibleNavItems`: member → không chuông (component không mount, không poll `/api/unread`). Chưa biết phiên → giữ (fail open như 061; server vẫn chặn).
- **Guard:** `/`, `/backlog`, `/projects`: chỉ gọi `readOnboarding` khi phiên là admin; member bỏ qua guard 022. `/onboarding`, `/projects/new`: `requireAdminPage("translator", …)` sau `requireTranslator` → trang chưa được cấp quyền `data-reason="admin"`.
- **Ẩn với member:** `OpenIssueForm` (Inbox), `RowMarkReadButton` + chấm chưa đọc (tự mất vì `unread: false`), `MarkReadControl` (trang issue/panel), tự đánh dấu đã đọc (`useAutoMarkRead` không gửi khi không phải admin, thêm vào `shouldAutoMarkRead`), `TranslateNowControl` + `translate-now-done`/`translate-now-error` + câu `TRANSLATE_NOW_CLOSED_NOTE`, nút "Theo dõi lại" (hộp "Không theo dõi" đổi copy member, mục UI), nút `backlog-load` (dòng chỉ có mốc vẫn hiện, không nút), link `backlog-add-project`, link `project-switch-add`, số `viewing-project-unread` (tự mất vì `unreadCount: 0`).
- **Ô project đang xem (sidebar):** member luôn dẫn tới `/projects` (kể cả khi chỉ có một board), tên truy cập "…, đổi project"; admin giữ quy tắc 048 (1 project → `/projects/new`). `tileTarget(count, isAdmin)`.
- **Màn chưa có board** (`translator-no-board`): Inbox, Backlog, `/projects` của member khi `projects` rỗng (không có board xem được). Trang tự hiện danh sách khi admin cấp board (poll 3 giây đã có, không cần tải lại).

### D-5. Không đổi
- Migration: không. Port: không (dùng `listBoardsOf` có sẵn). Event: không. Harness: không cần endpoint mới (`setAccess`, `setProjects`, `seedBoard`, `createSession` đã có).
- `SelectViewingProject` (030 đã kiểm phạm vi khi ghi), hàng đợi, toast, `/status`.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin `fake-user` (cookie phiên sẵn trong context). "Hai board" = `setProjects([P1, P2])`, `seedBoard` P1 "Fake Project" (`org:fake/1`, seq 1) có I_A (`acme/web#12` "ログイン画面が崩れる"), P2 "Bảng thứ hai" (`org:fake/2`, seq 2) có I_Y (`acme/web#20` "二枚目の課題Y"), BASELINE rỗng rồi phát hiện, dịch xong (`runTranslation`) → admin có 2 issue chưa đọc. "Member B2" = `createAccount({ username: "dong-nghiep", role: "member" })` + `setAccess("dong-nghiep", [{ tool: "translator", projects: ["org:fake/2"] }])` + phiên trong context (như 030). Copy là đề xuất (chốt ở GATE 1); `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Phạm vi xem (domain, thuần)
  Given project đang theo dõi [org:fake/1 seq 1, org:fake/2 seq 2]
  Then viewableProjects(active, all) = cả hai; viewableProjects(active, only {org:fake/2}) = [org:fake/2]; only {} → []; only {org:fake/9} → []
  And isIssueInScope(boards, all) = true với mọi boards (kể cả rỗng, onBoard false, project đã bỏ)
  And với only {org:fake/2}: board org:fake/2 onBoard true → true; org:fake/2 onBoard false → false; org:fake/2 thuộc project đã bỏ → false; chỉ org:fake/1 → false
  And issue trên org:fake/1 (onBoard) và org:fake/2 (onBoard), phạm vi only {org:fake/2} → true

Scenario: AC-2 Inbox lọc theo phạm vi (read model, SQLite :memory:)
  Given hai board như dữ liệu chung; người xem v đã lưu project đang xem = org:fake/1
  When list({ viewer: v, scope: only {org:fake/2} })
  Then project = org:fake/2 (rơi về board xem được, lựa chọn đã lưu vẫn là org:fake/1); projects = [org:fake/2]; issues = [I_Y]
  And mọi dòng có unread = false, lastTranslatedAt = null (dù I_Y chưa đọc với admin)
  And list({ …, project: 1 }) → project null, issues [], projects [org:fake/2]
  And list({ …, q: "#12" }) và q "ログイン" → issues []
  And list({ viewer: v, scope: all }) trả đúng như trước 031 (project org:fake/1, unread true cho I_A)
  And scope only {} → project null, projects [], issues [], counts {0,0}

Scenario: AC-3 Backlog lọc theo phạm vi (read model)
  Given như AC-2, thêm một issue chỉ có mốc trên org:fake/2
  When get({ viewer: v, scope: only {org:fake/2} })
  Then project = org:fake/2; projects = [org:fake/2]; rows gồm I_Y và issue chỉ có mốc
  And get({ …, project: 1 }) → project null, rows []
  And scope all không đổi so với trước 031

Scenario: AC-4 Project đang xem theo phạm vi (read model)
  Then get({ viewer: v, scope: only {org:fake/2} }) → project org:fake/2, projects [org:fake/2], mọi unreadCount = 0
  And scope only {} → { project: null, projects: [] }
  And scope all → như 048 (unreadCount thật)
  And không lời gọi nào ghi bảng viewing_project

Scenario: AC-5 Trang issue theo phạm vi (read model)
  Then get("I_Y", only {org:fake/2}) → có view; read = { unread: false, lastTranslatedAt: null }; issue.projectId = "org:fake/2"
  And get("I_A", only {org:fake/2}) → undefined
  And issue I_B nằm trên cả org:fake/1 và org:fake/2 (project gốc org:fake/1): get("I_B", only {org:fake/2}) → có view, issue.projectId = "org:fake/2"
  And sau khi I_Y rời board org:fake/2 (quét thành công không còn thấy, onBoard false): get("I_Y", only {org:fake/2}) → undefined; get("I_Y", all) → vẫn có view (admin như cũ)
  And sau khi bỏ theo dõi org:fake/2: get("I_Y", only {org:fake/2}) → undefined

Scenario: AC-6 Bảng route: route chỉ admin
  When dựng app và đọc bảng route /api/*
  Then các route có adminOnly đúng là GET /api/unread, GET /api/queue, GET /api/onboarding, GET /api/status, GET /api/status/summary (tool "translator")
  And mọi route khác không đổi URL, tool, mức, thứ tự

Scenario: AC-7 HTTP: member đọc theo phạm vi, không thấy dữ liệu ngoài phạm vi
  Given hai board; member B2 có phiên; admin có phiên
  Then với B2: GET /api/unread → 403 {"error":"forbidden"}; GET /api/onboarding → 403 {"error":"forbidden"}; handler không chạy
  And với B2: GET /api/issues/I_A → 404 {"error":"issue_not_found"}, thân giống hệt GET /api/issues/I_KHONG_CO
  And với B2: GET /api/issues/I_Y → 200, read.unread = false
  And với B2: GET /api/issues → projects chỉ seq 2, issues [I_Y]; GET /api/issues?project=1 → project null; GET /api/backlog?project=1 → project null; GET /api/viewing-project → projects chỉ seq 2
  And với admin: GET /api/unread → 200 count 2; GET /api/onboarding → 200 hasProject true; GET /api/issues/I_A → 200 (không đổi)
  And không cookie: GET /api/onboarding, GET /api/unread → 401 (kể cả từ loopback)

Scenario: AC-8 Web: logic chỉ xem (thuần)
  Then visibleBell([translator], admin) → bell của translator; member có translator → null; phiên chưa biết → bell (fail open)
  And tileTarget(1, admin) → "/projects/new"; tileTarget(1, member) → "/projects"; tileTarget(2, member) → "/projects"
  And shouldAutoMarkRead({ contentsLoaded: true, unread: true, suppressed: false, visible: true, isAdmin: false }) → false; isAdmin true → true
  And guard của "/", "/backlog", "/projects" với phiên member không gọi readOnboarding (không đổi đích); với admin như 022

Scenario: AC-9 E2E: Inbox của member chỉ có board được cấp, không có thao tác ghi
  Given hai board (admin có 2 issue chưa đọc, chuông admin "bell-count" = 2); member B2 đăng nhập
  When tôi mở "/"
  Then thấy dòng I_Y, không thấy dòng I_A
  And "sidebar-project-name" là "Bảng thứ hai"
  And không có "bell", "open-issue-url", "issue-row-unread", "issue-row-mark-read"
  When tôi tìm "#12" rồi tìm "ログイン"
  Then mỗi lần thấy "inbox-no-results", không có "issue-row"

Scenario: AC-10 E2E: member mở issue không đổi trạng thái đọc của admin
  Given như AC-9; ghi lại mọi request của trình duyệt member
  When tôi bấm dòng I_Y (panel) rồi mở thẳng "/issues/I_Y", ở lại ít nhất 7 giây
  Then thấy "issue-title-vi"; không có "issue-mark-read", "issue-mark-unread", "translate-now"
  And trình duyệt member không gửi request nào tới /api/issues/I_Y/read, /api/unread, /api/onboarding, và không nhận response 403 nào
  When admin (browser context khác) mở "/"
  Then "bell-count" vẫn là "2"

Scenario: AC-11 E2E: issue và project ngoài phạm vi là "không tồn tại"
  Given như AC-9
  When tôi mở thẳng "/issues/I_A"
  Then thấy "issue-not-found"; không thấy "ログイン画面が崩れる" ở đâu trên trang
  When tôi mở "/" rồi mở panel I_A bằng URL "/?issue=I_A"
  Then panel hiện "issue-not-found"
  When tôi mở "/?project=1" và "/backlog?project=1"
  Then thấy "inbox-project-not-found" / "backlog-project-not-found"; project đang xem vẫn là "Bảng thứ hai"
  When tôi mở "/projects"
  Then chỉ có một "viewing-project-option" ("Bảng thứ hai"); không có "project-switch-add", "viewing-project-unread"

Scenario: AC-12 E2E: issue nằm trên nhiều board
  Given issue I_B ("両方の課題") nằm trên cả org:fake/1 và org:fake/2, đã dịch; member B2
  When tôi mở "/" rồi "/issues/I_B"
  Then thấy dòng I_B; trang issue hiện "issue-title-vi"

Scenario: AC-13 E2E: Backlog của member chỉ xem
  Given hai board, org:fake/2 có thêm issue I_Z chỉ có mốc (chưa tải nội dung); member B2
  When tôi mở "/backlog"
  Then "backlog-project-title" là "Bảng thứ hai"; có dòng I_Y và I_Z; không có dòng I_A
  And không có "backlog-load", "backlog-add-project"
  When tôi bấm dòng I_Z
  Then panel hiện "issue-not-loaded"

Scenario: AC-14 E2E: trang issue chỉ xem với issue đã huỷ dịch và issue đã đóng
  Given I_Y đã huỷ dịch (admin POST cancel-translation) và đã đóng trên board; member B2
  When tôi mở "/issues/I_Y"
  Then thấy "issue-unlistened" với copy member (mục UI), không có "issue-relisten"
  And thấy "issue-closed", không có câu "Nút “Dịch ngay” vẫn dịch được nội dung app đang lưu."

Scenario: AC-15 E2E: trang chỉ admin và guard onboarding
  Given member B2
  When tôi mở thẳng "/onboarding" rồi "/projects/new"
  Then mỗi lần "no-access-page" có data-reason="admin", data-tool="translator"; URL giữ nguyên; không có "wizard"
  And trình duyệt không gửi request nào tới /api/onboarding, /api/status
  When tôi mở thẳng "/onboarding" bằng member không có tool translator
  Then "no-access-page" có data-reason "no-tools" (thứ tự guard 030 giữ nguyên)

Scenario: AC-16 E2E: member chưa được cấp board nào
  Given app có project org:fake/1 với I_A; member được cấp translator với projects []
  When tôi mở "/", "/backlog", "/projects"
  Then mỗi lần thấy "translator-no-board" (copy mục UI); URL giữ nguyên (không chuyển "/onboarding"); không có "issue-row", "backlog-row", "sidebar-project", "bell"
  When harness setAccess("dong-nghiep", [{ tool: "translator", projects: ["org:fake/1"] }]) khi tôi đang ở "/"
  Then trong 10 giây (không tải lại) thấy dòng I_A, không còn "translator-no-board"

Scenario: AC-17 E2E: member khi app chưa có project nào
  Given harness setProjects([]) (app chưa có project); member có translator với projects ["org:fake/1"]
  When tôi mở "/"
  Then thấy "translator-no-board"; URL vẫn là "/"; không có "onboarding-page"
  And admin mở "/" trong context khác vẫn chuyển "/onboarding" (022 không đổi)

Scenario: AC-18 E2E: board đang xem bị thu hồi
  Given hai board; member có translator ["org:fake/1","org:fake/2"], đã chọn "Bảng thứ hai" ở "/projects"; đang ở "/" thấy I_Y
  When harness setAccess("dong-nghiep", [{ tool: "translator", projects: ["org:fake/1"] }])
  Then trong 10 giây "sidebar-project-name" là "Fake Project", thấy I_A, không còn I_Y
  When harness cấp lại cả hai board
  Then trong 10 giây "sidebar-project-name" lại là "Bảng thứ hai" (lựa chọn cũ không bị ghi đè)

Scenario: AC-19 Admin không đổi, e2e đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** xanh; e2e/specs.lock.json chỉ thêm dòng của 031
  And admin vẫn thấy chuông, nút đọc, Dịch ngay, mở bằng URL, Tải nội dung, Thêm project; mở trang issue vẫn tự đánh dấu đã đọc (006b, 008, 011, 023, 048 xanh)

Scenario: AC-20 Bảng kiểm Windows (thủ công, không chặn merge)
  Given máy thật chạy bản 031, admin đã có ≥ 2 project, một member được cấp 1 board (tạo qua link mời 059 hoặc màn Thành viên 033)
  When member đăng nhập từ trình duyệt khác trên cùng máy (chưa mở LAN)
  Then chỉ thấy board được cấp; không chuông, không nút ghi; mở vài issue rồi admin kiểm chuông vẫn đếm như trước
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/issue-scope.test.ts` (mới), `viewing-project.test.ts` |
| AC-2 | unit (SQLite `:memory:`) | `apps/app/src/tools/translator/queries/issue-list.test.ts` |
| AC-3 | unit | `apps/app/src/tools/translator/queries/backlog.test.ts` |
| AC-4 | unit | `apps/app/src/tools/translator/queries/viewing-project.test.ts` |
| AC-5 | unit | `apps/app/src/tools/translator/queries/issue-page.test.ts` |
| AC-6 | unit | `apps/app/src/server/api-route.test.ts` (sửa ca 061 AC-6) |
| AC-7 | unit (HTTP `app.request`) | `apps/app/src/server/identity/access-gate.test.ts`, test HTTP translator hiện có |
| AC-8 | unit (web) | `apps/app/web/src/app/identity/tool-access.test.ts`, `apps/app/web/src/tools/translator/features/viewing-project/viewing-project-labels.test.ts`, `features/issue-reader/auto-mark-read.test.ts`, `features/onboarding/onboarding-guard.test.ts` |
| AC-9 … AC-18 | e2e | `e2e/specs/031-translator-member-readonly.spec.ts` (mới) |
| AC-19 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-20 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm chế độ chỉ xem của member (031)" |

Ghi chú cho e2e-writer: phiên member và helper như `e2e/specs/030-tool-project-permissions.spec.ts` (`twoProjects`, `actAsMember`); hai context cho AC-10 như 030 AC-19; đếm request và response 403 bằng `page.on("request")` / `page.on("response")` lọc pathname; cửa sổ quan sát 7 giây như 061 (`page.evaluate` + `setTimeout`). Huỷ dịch ở AC-14 bằng `page.request.post("/api/issues/I_Y/cancel-translation")` với phiên admin trước khi đổi cookie.

## Tác động domain
- Thuật ngữ mới / sửa (→ `ubiquitous-language.md`, đã thêm dạng draft): **Issue trong phạm vi** (mới), **Chế độ chỉ xem** (mới), **Màn chưa có board** (mới); sửa **Project xem được** (= project đang theo dõi ∩ phạm vi project), **Chưa đọc** (trạng thái của admin; member không thấy, không đổi), **Chuông** (chỉ admin), **Trang chỉ admin** (thêm `/onboarding`, `/projects/new`), **Mức truy cập route** (thêm hai route `adminOnly`).
- Aggregate / invariant: không đổi aggregate. Invariant mới ở read model Tracking: member chỉ thấy issue trong phạm vi; ngoài phạm vi = không tồn tại (404 cùng thân); read state trung tính khi phạm vi không phải `all`; chỉ admin có phạm vi `all`. Ghi ở `docs/domain/bounded-contexts/tracking.md` (mục mới "Phạm vi xem của member (031)") và `identity-access.md` (invariant 061 mở rộng).
- Event: không. Port: không (dùng `listBoardsOf` có sẵn). Read model đổi chữ ký: `IssueListQuery.list`, `BacklogQuery.get`, `ViewingProjectQuery.get` thêm `scope`; `IssuePageQuery.get(issueId, scope)`. Web shell: `ToolBell.adminOnly`.
- Migration: không.
- ADR cần viết: **không** (áp ADR-0031 đã Accepted, ADR-0029 "project xem được" đã dự kiến 031; mọi quyết định đảo ngược được). Khi implement xong, ADR-0031 có thể thêm dòng "Hệ quả đã thực hiện (031)".

## UI (nếu có)
Không cần Design Artifact (đề xuất, Câu hỏi 9): ẩn phần tử có sẵn, một trạng thái trống dùng `PageMessage` như `issue-not-loaded`, và hai câu copy. Admin không đổi gì.

### Màn chưa có board (`translator-no-board`)
- Vị trí: thân trang Inbox, Backlog, `/projects` (giữ tiêu đề trang và thanh trên như hiện có; không bộ lọc, không ô tìm). `PageMessage` (`t-title-page` h2/h1 theo trang hiện có, câu chính `t-body`, dòng phụ `PageMessageMuted`), không nút, không link.
- Copy đề xuất:
  - Tiêu đề: "Chưa có board nào"
  - Câu chính: "Tài khoản của bạn chưa được cấp board nào trong Issue Translator. Liên hệ admin để được cấp quyền xem."
  - Dòng phụ: "Khi admin cấp board, issue sẽ tự hiện ở đây."
- Sidebar lúc này: không ô project đang xem (đã tự ẩn khi `project === null`), không chuông, có "nav-inbox", "nav-backlog".

### Biến thể copy member
| Chỗ | Admin (giữ nguyên) | Member |
|---|---|---|
| Hộp "Không theo dõi" (`issue-unlistened`), câu chính | "Bạn đã huỷ dịch issue này. App vẫn tải nội dung mới từ GitHub nhưng không tự dịch và không báo." + nút "Theo dõi lại" | "Issue này đang tạm ngừng dịch. Nội dung mới từ GitHub vẫn được tải nhưng không được dịch." (không nút) |
| Hộp "Đã đóng" (`issue-closed`) | kèm câu "Nút “Dịch ngay” …" khi có nội dung cần dịch | bỏ câu "Nút “Dịch ngay” …" |
| Ô project đang xem, tên truy cập khi 1 project | "…, thêm project" | "…, đổi project" |

### Phần tử ẩn với member (không render, không chỉ `hidden`)
`bell` (và `bell-panel`), `open-issue-url`, `issue-row-unread` (+ chữ đậm của dòng chưa đọc), `issue-row-mark-read`, `issue-mark-read`/`issue-mark-unread`, `translate-now`/`translate-now-done`/`translate-now-error`, `issue-relisten`, `backlog-load`, `backlog-add-project`, `project-switch-add`, `viewing-project-unread`. `data-testid` mới: `translator-no-board`.

## Ngoài phạm vi
- Chưa đọc riêng từng người (GATE 1: chưa cần); member tự thêm project (sau 035, key riêng); lọc hàng đợi theo board (replan 2026-12-09: không làm).
- SSE (052): ràng buộc giữ nguyên như roadmap: event chỉ mang tên key, client tải lại qua API có phạm vi; không phát key `unread`/`queue`/`status` cho phiên member.
- Mở LAN (032). Toast (chỉ bắn trên máy server, không theo phiên).
- Làm mới `access` trong cache phiên khi được cấp thêm board (030 Câu hỏi 7): không cần cho 031 vì dữ liệu board đến từ read model đọc phạm vi mỗi request.
- Copy "Project #N không có trong danh sách đang theo dõi." ở `inbox-project-not-found` khi `seq` ngoài phạm vi: giữ nguyên (không lộ gì, câu hơi lệch nghĩa với member; Câu hỏi 8).

## Câu hỏi mở
- [ ] **1. `/api/onboarding`: khoá hay lọc.** **Đề xuất: khoá `adminOnly`** + member bỏ qua guard 022 + màn chưa có board tại trang; `/onboarding`, `/projects/new` là trang chỉ admin. Lý do: DTO có đường dẫn `config.json` trên máy server; "app chưa có project" là việc của admin; một nhánh guard theo vai trò đơn giản hơn ý nghĩa "hasProject trong phạm vi". Phương án khác: lọc `hasProject` theo phạm vi và cho member vào `/onboarding` biến thể "liên hệ admin" (thêm biến thể màn, vẫn phải chặn wizard).
- [ ] **2. `/api/unread`: khoá `adminOnly`.** **Đề xuất: có** (chuông chỉ admin, GATE 1). Phương án khác: lọc theo phạm vi (vô nghĩa vì read state là của admin).
- [ ] **3. Định nghĩa "issue trong phạm vi".** **Đề xuất: đang nằm** (`onBoard = true`) trên ≥ 1 board đang theo dõi thuộc phạm vi; issue đã rời board được cấp → 404 với member. Admin giữ hành vi cũ ở trang issue. Phương án khác: chỉ cần từng có hàng `project_issue` của board được cấp (member thấy cả issue đã rời board, khác với Inbox/Backlog của chính member).
- [ ] **4. Read state với member.** **Đề xuất: server trung tính hoá** (`unread: false`, `lastTranslatedAt: null`, `unreadCount: 0`) khi phạm vi không phải `all`, cộng ẩn nút đọc bằng `useIsAdmin` và `shouldAutoMarkRead` có `isAdmin`. Lý do: không còn đường nào ở web tự gửi `read` (tránh `403` → đọc lại phiên), member không thấy chấm "chưa đọc" của admin. Dựa vào bất biến "chỉ admin có phạm vi `all`" (ADR-0031 D-1), không thêm tham số vai trò cho tool. Phương án khác: (a) chỉ ẩn ở web, DTO giữ read state của admin; (b) thêm tham số `isAdminOf(c)` cho `registerTranslatorApi` (rõ nghĩa hơn, thêm một đường ống).
- [ ] **5. Ô project đang xem của member có một board.** **Đề xuất: dẫn tới `/projects`** (danh sách một thẻ, không link thêm). Phương án khác: ô không phải link khi member chỉ có một board (đổi cấu trúc DOM của ô).
- [ ] **6. `issue.projectId` của trang issue với member.** **Đề xuất: thay bằng board trong phạm vi `seq` nhỏ nhất mà issue đang nằm** (không lộ id board không được cấp). Phương án khác: giữ project gốc (web không dùng; chấp nhận lộ một id).
- [ ] **7. Hộp "Không theo dõi" với member.** **Đề xuất: hiện với copy member, không nút** (mục UI): cho member biết bản dịch có thể cũ. Phương án khác: ẩn hẳn hộp.
- [ ] **8. Copy `inbox-project-not-found`/`backlog-project-not-found` khi `seq` ngoài phạm vi.** **Đề xuất: giữ copy hiện có**, không thêm biến thể. 
- [ ] **9. Design.** **Đề xuất: bỏ bước design** (Cần UI: có nhưng chỉ ẩn phần tử + một `PageMessage` theo mẫu + copy ở mục UI), như 061.
- [ ] **10. Tách story.** **Đề xuất: giữ một story**; nếu vượt một ngày thì tách 031a (server + chuông + guard onboarding + trang chỉ admin: AC-1…AC-8, AC-15…AC-17) / 031b (ẩn nút còn lại, `/projects`, ô sidebar, copy member: AC-9…AC-14, AC-18). 032 cần cả hai.

## Kế hoạch implement
(Mỗi bước một commit `feat(<ctx>): … (031)`; chạy unit liên quan sau mỗi bước. Bước web chặn request bị từ chối (3) đứng **trước** bước gắn `adminOnly` (4).)
1. **Domain Tracking**: `viewableProjects(active, scope)` cạnh `resolveViewingProject`; `isIssueInScope(boards, scope)` (`issue-scope.ts`). Unit AC-1. Kiểm: `pnpm test apps/app/src/tools/translator/contexts/tracking/domain`.
2. **Read model**: `IssueListQuery`, `BacklogQuery`, `ViewingProjectQuery`, `IssuePageQuery` nhận `scope`, dùng `viewableProjects`/`isIssueInScope`, read state trung tính khi không phải `all`, `projectId` trong phạm vi; `translator-api.ts` truyền `projectScopeOf(c)` cho `GET /api/issues`, `/api/issues/:id`, `/api/backlog`, `/api/viewing-project`. Unit AC-2…AC-5 + phần đọc của AC-7. Test cũ của các query gọi với `{ kind: "all" }` và phải giữ kết quả. Kiểm: `pnpm test apps/app/src/tools/translator`.
3. **Web chỉ xem (không còn gọi API chỉ admin)**: `ToolBell.adminOnly` + `visibleBell` + `Sidebar`; guard `/`, `/backlog`, `/projects` bỏ `readOnboarding` với member; `requireAdminPage` cho `/onboarding`, `/projects/new`; `shouldAutoMarkRead`/`useAutoMarkRead` có `isAdmin`. Unit AC-8 (phần chuông, guard, auto-mark).
4. **HTTP**: `adminOnly: true` cho `GET /api/unread`, `GET /api/onboarding`; sửa ca bảng route (AC-6); thêm ca AC-7 vào `access-gate.test.ts`. Kiểm: `pnpm test apps/app/src/server`.
5. **Web ẩn thao tác ghi**: `OpenIssueForm`, `MarkReadControl`, `TranslateNowControl` + câu ghi chú, nút "Theo dõi lại" + copy member, `backlog-load`, `backlog-add-project`, `project-switch-add`, `tileTarget(count, isAdmin)` + tên truy cập; màn `translator-no-board` (component chung trong `tools/translator/shared/`) ở Inbox, Backlog, `/projects`. Unit AC-8 (tile). Chạy e2e 031 (AC-9…AC-18) và toàn bộ e2e (AC-19, không sửa spec đã khoá).
6. **Docs**: `docs/product/tools/translator/README.md` (bảng màn hình: chế độ chỉ xem của member, `/onboarding` và `/projects/new` chỉ admin, chuông chỉ admin; sửa đoạn "Ranh giới với 031" thành hiện trạng); `docs/architecture/testing-harness.md` nếu có ghi chú mới; `docs/spikes/diagnose.md` mục AC-20; ADR-0031 dòng hệ quả. `pnpm verify`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 20 AC (8 unit, 10 e2e, 1 hồi quy toàn bộ, 1 thủ công), Cần UI: có, ít (đề xuất bỏ Design Artifact). Server: 4 read model nhận phạm vi, `adminOnly` cho `/api/unread`, `/api/onboarding`; web: chế độ chỉ xem theo vai trò, màn chưa có board. Không migration, không port, không ADR mới. Không e2e đã khoá nào bị ảnh hưởng (đã rà spec có member). 10 câu hỏi mở, đều có đề xuất. Sửa `ubiquitous-language.md`, `bounded-contexts/tracking.md`, `bounded-contexts/identity-access.md` |
| GATE 1 | 2026-12-09 | Orchestrator duyệt (uỷ quyền chiến dịch share-members). Chốt 10 câu theo đề xuất analyst: (1) `/api/onboarding` adminOnly, member bỏ guard 022, `/onboarding` + `/projects/new` chỉ admin; (2) `/api/unread` adminOnly; (3) trong phạm vi = đang `onBoard` trên ≥1 board theo dõi được cấp; (4) server trả read state trung tính khi phạm vi ≠ `all` + ẩn ở web; (5) ô project 1 board dẫn tới `/projects`; (6) `projectId` = board trong phạm vi `seq` nhỏ nhất; (7) hộp "Không theo dõi" hiện copy member, không nút; (8) giữ copy not-found; (9) bỏ Design Artifact, orchestrator chụp màn thật trước khi đóng; (10) một story, tách 031a/b nếu vượt. Ràng buộc: bước web ẩn chuông trước bước adminOnly, cùng nhánh |
| 2 Design | 2026-12-09 | Bỏ canvas: chỉ ẩn phần tử + màn trống `translator-no-board` theo `PageMessage`; copy/testid theo mục UI của spec |
| 3 Khoá e2e | 2026-12-09 | `e2e/specs/031-translator-member-readonly.spec.ts` 10 test (AC-9…AC-18): 9 đỏ đúng lý do (chưa lọc phạm vi, chưa có `translator-no-board`, `/onboarding` chưa chỉ admin, copy member), AC-12 xanh sẵn (chặn hồi quy). Không đổi harness. Orchestrator duyệt + `pnpm e2e:lock` |
| 4 Implement | 2026-12-09 | 7 commit (515263f…2f6cfa6). Lệch: member thấy title dòng backlog chỉ có mốc là link mở panel (admin giữ nguyên) |
| 5 Verify | 2026-12-09 | `pnpm verify` xanh: 2516 unit, 262 e2e |
| 6 Review | 2026-12-09 | Reviewer APPROVE, không must-fix (rà 24 route, không rò ngoài phạm vi). 4 should-fix + 5 nit đã sửa (README màn hình, test AC-4/AC-7 chặt, `scopedBoardOf`/`seesReadState` vào domain, luật kernel `shared/project-scope.ts` được import từ domain, `rowTitle`). Sửa thêm 2 lỗi hình ảnh orchestrator thấy khi chụp: đường kẻ trống Inbox, cột trống Backlog của member |
| 7 Đóng | 2026-12-09 | `pnpm verify` xanh: 2519 unit, 262 e2e. Chụp màn thật member (fake :4400, `shots6.cjs`). Ghi nhận lỗi có sẵn ngoài phạm vi: header Backlog chật (nhãn "Tìm issue" sát dòng phụ đề) ở cả admin → ứng viên `/bugfix`. Roadmap 031 ✅. Không PR (rule chiến dịch) |
