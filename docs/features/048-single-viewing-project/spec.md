# 048 — Một project đang xem, dùng chung cho mọi màn

- Trạng thái: done
- Tool: translator
- Context: Tracking (thuật ngữ mới **Người xem**, **Project đang xem**, **Project xem được**; bảng `viewing_project`, migration `0012`; read model `IssueListQuery`, `BacklogQuery`); HTTP: `PUT /api/viewing-project`, đổi nghĩa "vắng `project`" của `GET /api/issues` và `GET /api/backlog`; web: Inbox `/`, Backlog `/backlog`, wizard thêm project (013b)
- Cần UI: có (bộ chọn project bỏ "Mọi project", trạng thái lỗi khi đổi, copy `inbox-project-not-found` mới; mục UI chờ bước design)

> **Nguồn:** dòng 048 của `docs/product/roadmap.md` (replan 2026-12-08): "Một project đang xem, dùng chung cho mọi màn: tập board được phép xem vẫn là n (hôm nay = mọi project đang theo dõi; sau 031 = board admin cấp), nhưng Inbox, Backlog (và các màn theo board về sau) xem **một project tại một thời điểm**, giữ nguyên khi chuyển màn, đổi bằng bộ chọn project; lưu ở server. Hiện Inbox xem tất cả và lọc `?project=` riêng từng màn nên qua Backlog ra project khác. Là nền cho 031." Cỡ M, phụ thuộc 010, 023.
>
> **User đã chốt 2026-12-08 (không hỏi lại):** (1) **bỏ "Tất cả project"** (hiện là "Mọi project"), Inbox luôn xem đúng một project; (2) **lưu theo người xem**: bảng lựa chọn có khoá người xem, chưa có auth thì mọi request dùng một người xem cố định `local`, thiết kế để 029 chỉ thay nguồn người xem, không sửa migration cũ (ADR-0008); nợ bắt buộc của 029 là chuyển sang người dùng đăng nhập thật; (3) đã loại hai phương án: chờ 029, và lưu ở localStorage.

## User story
Là người đọc issue trên Bridge Tools, tôi muốn chọn một project đang xem một lần và mọi màn theo board (Inbox, Backlog) cùng hiện đúng project đó, giữ nguyên khi chuyển màn, tải lại trang hay mở tab mới, để không phải chọn lại project ở từng màn và không bị lẫn issue của board khác.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** 010 cho Inbox lọc `?project=` (mặc định mọi project), 023 cho Backlog chọn `?project=` (mặc định `seq` nhỏ nhất); hai màn giữ lựa chọn riêng trên URL nên khi chuyển màn mất lựa chọn. 048 gộp hai lựa chọn đó thành một trạng thái phía server. 031 cần đúng chỗ nối này (tập project xem được thu hẹp theo board được cấp), nên 048 làm trước là hợp lý.
2. **Đổi hành vi đã khoá.** Bỏ "Mọi project" chắc chắn đổi `010` AC-12. Việc `?project=` còn nằm trên URL hay không quyết định thêm 3 file e2e đã khoá nữa (Câu hỏi 1, bảng "Ảnh hưởng tới e2e đã khoá"). Re-lock cần user duyệt.
3. **Mất góc nhìn "mọi project" trên Inbox (user đã chấp nhận).** Hệ quả cần biết khi nâng cấp: người có ≥ 2 project mở Inbox lần đầu sau nâng cấp chỉ thấy project `seq` nhỏ nhất. Thêm nữa, issue đã tải nhưng **không còn trên board nào đang theo dõi** (`ProjectIssue.onBoard = false` ở mọi project, hoặc chỉ thuộc project đã bỏ) trước đây vẫn hiện ở "Mọi project", nay không hiện ở Inbox nữa; vẫn mở được bằng URL, chuông, toast. Ghi vào "Ngoài phạm vi", không thêm màn bù.
4. **Chuông, Hàng đợi, Tình trạng là màn toàn cục, không theo board.** Toast là của mọi project (007), chuông là "có bản dịch mới chưa đọc" (006b), hàng đợi là tài nguyên dùng chung của máy (006), `/status` là vận hành. Đề xuất giữ toàn cục (Câu hỏi 2, 5). Sau 031 member không thấy chuông, hàng đợi, `/status` (epic platform), nên lựa chọn này không chặn 031.
5. **Trang issue đầy đủ `/issues/:id` không phụ thuộc project** (node id duy nhất toàn GHES, toast mở URL này). Mở issue thuộc project khác không đổi project đang xem (Câu hỏi 4). Panel (027) chỉ mở từ danh sách đang hiện, nên j/k tự đi trong project đang xem.
6. **Quyền của route ghi lựa chọn (rủi ro cho 029–031).** `createApiRouter` buộc `PUT` là `access: "write"`, mà epic platform định nghĩa `write` = chỉ admin (029). 031 cần member đổi được project đang xem trong tập board được cấp. 048 khai `write` (đúng luật router hiện tại) và ghi nợ cho 030: thêm loại quyền cho thiết lập riêng của người xem (vd. `access: "self"`) hoặc ngoại lệ cho route này. Ghi trong ADR-0029 (Proposed).
7. **Cỡ M, trong một ngày nếu giữ phạm vi.** Phần backend nhỏ (một bảng, một use case, một hàm thuần, hai read model nhận thêm người xem). Phần lớn là web (bỏ `project` khỏi state URL của hai màn, xử lý link cũ, bộ chọn dùng chung) và sửa e2e đã khoá được duyệt. Không tách.
8. **Không có hệ ngoài mới, không cần harness mới.** `setProjects` (013a) đủ để mô phỏng project bị bỏ; `/__test__/reset` xoá mọi bảng nên cũng xoá lựa chọn.

## Quyết định thiết kế (chốt GATE 1, 2026-12-08)

### D-1. Người xem
- **Người xem** (`ViewerId`, chuỗi mờ): ai đang gửi request. Trước 029: luôn `LOCAL_VIEWER = "local"`. Một hàm duy nhất ở tầng HTTP lấy người xem từ request (`currentViewer(c)`, `apps/app/src/server/viewer.ts`); 029 chỉ thay thân hàm này bằng người dùng của phiên. Kiểu `ViewerId` và hằng `LOCAL_VIEWER` ở `apps/app/src/shared/viewer.ts` (kernel kỹ thuật, vì sau 029 định danh người dùng thuộc context Identity & Access; Tracking chỉ lưu ID, không biết người dùng là gì).
- Use case và read model nhận `viewer` qua tham số, không tự lấy.

### D-2. Project xem được và project đang xem
- **Project xem được** của một người xem: hôm nay = mọi project đang theo dõi (`removedAt = null`), theo `seq`. Sau 031: thu hẹp theo board được cấp (chỉ đổi chỗ tính danh sách này).
- **Project đang xem**: lựa chọn đã lưu của người xem (`viewing_project`), có thể vắng.
- **Project đang xem hiệu lực** (hàm thuần `resolveViewingProject(selected, viewable)`, Tracking domain): `selected` nếu nằm trong project xem được; không thì project xem được có `seq` nhỏ nhất; không có project xem được nào → `null`. Tính lúc đọc; `GET` **không ghi** gì (luật router: GET không đổi dữ liệu). Hệ quả: project đang xem bị bỏ theo dõi → hiện project `seq` nhỏ nhất; project đó được theo dõi lại → lựa chọn cũ hiệu lực lại.
- Lần đầu (chưa có hàng) = `seq` nhỏ nhất (giống mặc định Backlog 023 hiện nay).

### D-3. Lưu trữ (migration `0012-viewing-project.sql`)
```sql
-- 048 (ADR-0029): project đang xem theo người xem. Trước 029 viewer_id luôn 'local'.
CREATE TABLE viewing_project (
  viewer_id TEXT PRIMARY KEY NOT NULL,                              -- người xem (chuỗi mờ)
  project_id TEXT NOT NULL REFERENCES tracked_project (id),
  selected_at TEXT NOT NULL                                         -- ISO UTC từ Clock
) STRICT;
```
- Không chèn hàng mặc định (vắng = mặc định D-2). `viewer_id` là chuỗi mờ nên 029 không phải đổi bảng; nếu 029 muốn chuyển lựa chọn của `local` sang admin thì thêm migration/lệnh mới, không sửa `0012`.
- Lưu `project_id` (ổn định, `<ownerType>:<owner>/<number>`), không lưu `seq`; read model đổi ra `seq` khi trả. 016 (xoá project, về sau) phải xoá hàng `viewing_project` trỏ tới project bị xoá trước khi xoá `tracked_project` (FK đang bật).
- Port: thêm vào `TrackingRepository` hai phương thức `getViewingProject(viewer): ProjectId | null` và `saveViewingProject(viewer, projectId, selectedAt)` (upsert).

### D-4. Đổi project đang xem
- Use case `SelectViewingProject.select(viewer, seq)` (Tracking application), một `UnitOfWork`: tìm `seq` trong project xem được của người xem; không có → `project_not_found`, không ghi; có → `saveViewingProject(viewer, id, clock.now())`, trả project. Không event, không log (thao tác UI thường xuyên, không có ý nghĩa vận hành).
- `PUT /api/viewing-project` body `{ "project": <seq> }`, `{ tool: "translator", access: "write" }` (bắt buộc `Content-Type: application/json`, 415 như mọi route ghi).
  - 200 `{ "project": { "seq", "title", "owner", "ownerType", "number" } }`.
  - 404 `{ "error": "project_not_found" }` (không có hoặc đã bỏ theo dõi; sau 031: ngoài board được cấp).
  - 400 `{ "error": "invalid_input" }` (`project` không phải số nguyên dương, body không phải JSON object).
- ~~Không có `GET /api/viewing-project`~~ (ĐÃ BỊ THAY THẾ bởi AC-23: có `GET /api/viewing-project` do `ViewingProjectQuery` phục vụ ô sidebar và màn `/projects`). Mọi màn theo board vẫn trả `projects` (project xem được) và `project` (hiệu lực) trong read model của mình (đã có ở 010/023).

### D-5. Read model và API danh sách
- `IssueListQuery.list({ viewer, state?, project?, q? })` và `BacklogQuery.get({ viewer, project?, state?, q? })`: `project` vắng → **project đang xem hiệu lực** của `viewer` (Inbox: thay "mọi project"; Backlog: thay "`seq` nhỏ nhất"). `project` có → giữ nghĩa cũ (lọc theo `seq` đó, không ghi gì; không đang theo dõi → `project: null`, rỗng), chỉ còn dùng cho link cũ không hợp lệ (D-6).
- Không còn chế độ mọi project ở Inbox. `filter.project` = `seq` của project đã dùng (hiệu lực, hoặc `seq` đã hỏi); `project: null` khi không tìm thấy hoặc không có project nào.
- Hình DTO của `GET /api/issues` và `GET /api/backlog` không đổi khoá (giữ 010 Q-5, 023 Q-3).

### D-6. URL và link cũ `?project=<seq>` (đề xuất phương án A, xem Câu hỏi 1)
- Inbox và Backlog **không giữ project trên URL**. Search param còn lại: Inbox `state`, `q`, `issue` (ẩn); Backlog `state`, `q`, `issue`.
- **Link chuyển project**: URL có `?project=<seq>` (bookmark cũ, link `ConfirmStep` và điều hướng sau khi thêm project của 013b): trong `beforeLoad` của route, web gọi `PUT /api/viewing-project`:
  - 200 → chuyển hướng (replace, không thêm lịch sử) tới cùng route, giữ `state`/`q`, bỏ `project`; danh sách hiện project vừa chọn.
  - 404 → ở lại URL có `project`, trang hiện `inbox-project-not-found` / `backlog-project-not-found` (read model nhận `project` tường minh, D-5); project đang xem **không đổi**. Link trong thông báo về `/` / `/backlog` (project đang xem).
  - Lỗi khác (mạng, 5xx) → bỏ `project` khỏi URL, hiện project đang xem hiện tại (fail open như guard 022).
- Bộ chọn project: đổi → `PUT`, thành công thì làm mới dữ liệu của Inbox và Backlog; URL không đổi.
- `nav-inbox` vẫn `/`, `nav-backlog` vẫn `/backlog`.

### D-7. Màn khác
- Thêm project (013b): thành công → project mới thành project đang xem (web điều hướng bằng link chuyển project `/backlog?project=<seq>`; xong còn `/backlog`). Áp cho cả onboarding và `/projects/new`.
- Chuông (`GET /api/unread`), Hàng đợi `/queue`, Tình trạng `/status`, trang issue `/issues/:id`, "Mở issue bằng URL" (011): không lọc theo project đang xem, không đổi project đang xem (Câu hỏi 2, 4, 5).
- Panel (027): j/k theo thứ tự danh sách đang hiện, tức trong project đang xem; không đổi gì ở 027.

## Acceptance criteria
Dữ liệu chung e2e: như 010. Sau `reset` có một project `org:fake/1` (`seq` 1, "Fake Project"), chưa có lựa chọn project đang xem. "Hai project" = `setProjects([fake/1, fake/2])`, `seedBoard` fake/1 "Fake Project" rỗng và fake/2 "Bảng thứ hai" rỗng, `runPoll` (lấy mốc cả hai), rồi `seedBoard` fake/1: A, D; fake/2: A, Y; `runPoll`, `runTranslation` (A, D, Y như 010 AC-12: A trên cả hai board, D chỉ fake/1, Y chỉ fake/2, Y `updatedAt` 02:30Z). Copy trong AC e2e là tạm (chốt ở mục UI sau design); `data-testid`, `data-*` và URL là hợp đồng.

```gherkin
Scenario: AC-1 Project đang xem hiệu lực (logic thuần)
  Given hàm resolveViewingProject(selected, viewable)
  Then viewable [P1 seq 1, P2 seq 2], selected P2 → P2
  And selected null → P1 (seq nhỏ nhất, không phụ thuộc thứ tự mảng đầu vào)
  And selected P3 không nằm trong viewable (đã bỏ theo dõi hoặc không tồn tại) → P1
  And viewable [] → null, kể cả khi selected khác null
  And viewable [P2 seq 2] (P1 đã bỏ), selected null → P2

Scenario: AC-2 Migration 0012 và lưu project đang xem (SQLite :memory: và file)
  Given DB ở phiên bản 11 có tracked_project P1, P2
  When chạy migration
  Then có bảng viewing_project, không có hàng nào; dữ liệu cũ không đổi
  And saveViewingProject("local", P2, t1) rồi getViewingProject("local") → P2
  And saveViewingProject("local", P1, t2) ghi đè (một hàng), selected_at = t2 (ISO UTC từ Clock)
  And getViewingProject("u-khác") → null; lưu cho "u-khác" không đổi lựa chọn của "local"
  And saveViewingProject với project_id không có trong tracked_project → lỗi (FK), không có hàng nào
  And sau khi đóng và mở lại file DB, getViewingProject("local") vẫn trả lựa chọn cuối

Scenario: AC-3 SelectViewingProject
  Given P1 (seq 1), P2 (seq 2) đang theo dõi, P3 (seq 3) đã bỏ
  When select("local", 2)
  Then ok, trả P2; getViewingProject("local") = P2; ghi trong một UnitOfWork; không phát event
  When select("local", 3) hoặc select("local", 9)
  Then project_not_found; lựa chọn vẫn là P2
  And select của người xem khác không đổi lựa chọn của "local"

Scenario: AC-4 Read model Inbox theo project đang xem (SQLite :memory:)
  Given dữ liệu như 010 AC-2: P1, P2 đang theo dõi, P3 đã bỏ; A (P1+P2), D (P1), C (P1 đóng hiệu lực), K (P2), R (P1 onBoard false), Z (chỉ P3)
  When IssueListQuery.list({ viewer: "local" }) khi chưa có lựa chọn
  Then project = P1, filter.project = 1, issues = A, D; counts { open: 2, closed: 1 }
  And sau select("local", 2): list({ viewer: "local" }) → project P2, issues A, K
  And lựa chọn là P2 rồi P2 bị bỏ theo dõi → list({ viewer: "local" }) → project P1; hàng viewing_project vẫn là P2 (GET không ghi)
  And list({ viewer: "local", project: 9 }) → project null, issues [], counts {0,0}, filter.project 9; lựa chọn không đổi
  And không có project nào đang theo dõi → project null, projects [], issues []
  And không còn nhánh "mọi project": Z và R không bao giờ có trong kết quả của list({ viewer })
  And lọc state, tìm q, trần 100 vẫn như 010 AC-2 nhưng trong phạm vi project đang xem

Scenario: AC-5 Read model Backlog theo project đang xem (SQLite :memory:)
  Given dữ liệu như 023 AC-5
  When BacklogQuery.get({ viewer: "local" }) khi chưa có lựa chọn
  Then project = P1 (giống 023: seq nhỏ nhất)
  And sau select("local", 2): get({ viewer: "local" }) → project P2, rows X, Y
  And get({ viewer: "local", project: 1 }) → project P1, lựa chọn vẫn là P2
  And get({ viewer: "local", project: 3 }) → project null, rows []

Scenario: AC-6 HTTP: PUT /api/viewing-project, người xem cố định
  When PUT /api/viewing-project, Content-Type application/json, body {"project":2}
  Then 200 {"project":{"seq":2,…}}; GET /api/issues và GET /api/backlog (không tham số) sau đó trả project seq 2
  And body {"project":9} hoặc project đã bỏ theo dõi → 404 {"error":"project_not_found"}
  And body {"project":0}, {"project":"abc"}, {} hoặc không phải JSON → 400 {"error":"invalid_input"}
  And thiếu Content-Type application/json → 415
  And bảng route có { method "PUT", path "/api/viewing-project", tool "translator", access "write" }
  And mọi request (không cookie, header bất kỳ) dùng người xem "local": currentViewer trả "local"

Scenario: AC-7 E2E: lần đầu xem project seq nhỏ nhất, không còn "Mọi project"
  Given hai project
  When tôi mở "/"
  Then "inbox-project-select" có đúng hai lựa chọn "Fake Project", "Bảng thứ hai", đang chọn "Fake Project"
  And các dòng theo thứ tự I_A, I_D; không có dòng I_Y
  And URL không có "project="

Scenario: AC-8 E2E: đổi trên Inbox, giữ khi sang Backlog, tải lại và tab mới
  Given hai project
  When tôi mở "/" và chọn "Bảng thứ hai" trong "inbox-project-select"
  Then URL vẫn không có "project="; các dòng I_A, I_Y
  When tôi bấm "nav-backlog"
  Then URL là "/backlog"; "backlog-project-select" đang chọn "Bảng thứ hai"; "backlog-project-title" là "Bảng thứ hai"; các dòng I_A, I_Y
  When tôi tải lại trang
  Then "backlog-project-select" vẫn đang chọn "Bảng thứ hai"
  When tôi mở "/" trong một tab mới
  Then "inbox-project-select" đang chọn "Bảng thứ hai"; các dòng I_A, I_Y

Scenario: AC-9 E2E: đổi trên Backlog thì Inbox theo, giữ lọc trạng thái và ô tìm của từng màn
  Given hai project
  When tôi mở "/backlog?state=all", chọn "Bảng thứ hai" trong "backlog-project-select"
  Then URL là "/backlog?state=all" (không có "project="); các dòng của board fake/2
  When tôi bấm "nav-inbox"
  Then "inbox-project-select" đang chọn "Bảng thứ hai"; các dòng I_A, I_Y
  When tôi gõ "二枚目" vào "inbox-search-input"
  Then chỉ có dòng I_Y
  When tôi chọn "Fake Project"
  Then URL vẫn có "q="; "inbox-no-results" hiện với data-reason "search"

Scenario: AC-10 E2E: link cũ ?project=<seq> hợp lệ đổi project đang xem rồi bỏ khỏi URL
  Given hai project
  When tôi mở "/?project=2&state=all"
  Then URL là "/?state=all" (không có "project="); "inbox-project-select" đang chọn "Bảng thứ hai"; các dòng I_A, I_Y
  When tôi mở "/backlog"
  Then "backlog-project-select" đang chọn "Bảng thứ hai"
  When tôi mở "/backlog?project=1&state=closed"
  Then URL là "/backlog?state=closed"; "backlog-project-select" đang chọn "Fake Project"
  When tôi bấm Back của trình duyệt
  Then URL là "/backlog" (link chuyển project không để lại mục lịch sử riêng); "backlog-project-select" đang chọn "Fake Project"

Scenario: AC-11 E2E: link cũ ?project=<seq> không hợp lệ không đổi project đang xem
  Given hai project; tôi đã chọn "Bảng thứ hai" trên Inbox
  When tôi mở "/?project=9"
  Then "inbox-project-not-found" hiện, có link "Về project đang xem" tới "/"; không có "issue-row"
  When tôi bấm link đó
  Then URL là "/"; "inbox-project-select" đang chọn "Bảng thứ hai"
  When tôi mở "/backlog?project=9"
  Then "backlog-project-not-found" hiện, link tới "/backlog"
  When tôi bấm link đó
  Then "backlog-project-select" đang chọn "Bảng thứ hai"

Scenario: AC-12 E2E: project đang xem bị bỏ theo dõi
  Given hai project; tôi đã chọn "Bảng thứ hai"
  When setProjects([fake/1]) (fake/2 bị bỏ) rồi tôi mở "/"
  Then không có "inbox-project-select" (còn một project); các dòng I_A, I_D
  When tôi mở "/backlog"
  Then "backlog-project-title" là "Fake Project"
  When setProjects([fake/1, fake/2]) rồi tôi mở "/"
  Then "inbox-project-select" đang chọn "Bảng thứ hai" (lựa chọn cũ hiệu lực lại)

Scenario: AC-13 E2E: đổi sang project vừa bị bỏ theo dõi khi trang đang mở
  Given hai project; tôi mở "/" (đang chọn "Fake Project")
  When setProjects([fake/1, fake/3]) (fake/2 bị bỏ, fake/3 "Bảng thứ ba" thêm, chưa quét) rồi tôi chọn "Bảng thứ hai" trong bộ chọn đang hiện
  Then "viewing-project-error" hiện (đề xuất: "Không đổi được project: project không còn được theo dõi.")
  And bộ chọn được làm mới: các lựa chọn "Fake Project", "fake/3" (chưa có tên), đang chọn "Fake Project"; các dòng I_A, I_D

Scenario: AC-14 E2E: thêm project bằng wizard thì project mới thành project đang xem
  Given một project fake/1 đã lấy mốc, có issue A, D đã tải; board fake/2 "Bảng thứ hai" có Y
  When tôi thêm fake/2 qua "/projects/new" (như 013b AC-15) và bấm "wizard-add"
  Then URL là "/backlog"; "backlog-project-select" đang chọn mục của fake/2
  When runPoll rồi tôi bấm "nav-inbox"
  Then "inbox-project-select" đang chọn "Bảng thứ hai"; "inbox-empty" hiện (fake/2 mới lấy mốc, chưa có issue đã tải)

Scenario: AC-15 E2E: chưa có project nào
  Given setProjectConfigured(false)
  When tôi mở "/" hoặc "/backlog" hoặc "/?project=1"
  Then URL thành "/onboarding" (guard 022 giữ nguyên, không gọi PUT trước guard)
  When tôi thêm fake/2 qua wizard onboarding
  Then URL là "/backlog"; "backlog-project-title" chứa tên fake/2 sau runPoll và tải lại

Scenario: AC-16 E2E: trang issue, toast và chuông không đổi project đang xem
  Given hai project; tôi đang xem "Fake Project"; A, D, Y đều chưa đọc
  When tôi mở "/"
  Then huy hiệu chuông đếm 3 (mọi project, như 006b); danh sách chuông có mục của I_Y
  When tôi mở thẳng "/issues/I_Y" (như toast mở)
  Then trang issue Y hiện đầy đủ
  When tôi bấm "nav-inbox"
  Then "inbox-project-select" đang chọn "Fake Project"; không có dòng I_Y; huy hiệu chuông đếm 2

Scenario: AC-17 E2E: j/k trong panel chỉ đi trong project đang xem
  Given hai project; tôi đang xem "Fake Project"
  When tôi mở "/" và mở panel của I_A từ dòng Inbox rồi bấm "j"
  Then panel hiện I_D (không phải I_Y dù Y mới hơn D); bấm "j" lần nữa không đổi (dừng ở cuối như 027)

Scenario: AC-18 E2E: Hàng đợi và Tình trạng không lọc theo project đang xem
  Given hai project nhưng chưa runTranslation; tôi đang xem "Fake Project"
  When tôi mở "/queue"
  Then có dòng hàng đợi của I_Y (issue chỉ trên fake/2)
  When tôi mở "/status"
  Then khối Poll liệt kê cả hai project như 013a AC-21

Scenario: AC-19 Bảng kiểm Windows (thủ công, không chặn merge)
  Given máy thật đang chạy bản trước 048 với ≥ 2 project trong config.json
  When deploy bản 048 (giữ dataDir)
  Then khởi động không lỗi, migration lên 12; Inbox hiện project seq nhỏ nhất, có bộ chọn
  When chọn project thứ hai, `pnpm -s service restart`, mở lại "/" và "/backlog"
  Then cả hai màn vẫn hiện project thứ hai
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/tracking/domain/viewing-project.test.ts` (mới) |
| AC-2 | unit (SQLite `:memory:` + file tạm) | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (hoặc file test migration hiện có), `apps/app/src/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-3 | unit | `apps/app/src/contexts/tracking/application/select-viewing-project.test.ts` (mới) |
| AC-4 | unit | `apps/app/src/queries/issue-list.test.ts` (sửa các ca "mọi project" của 010 AC-2) |
| AC-5 | unit | `apps/app/src/queries/backlog.test.ts` |
| AC-6 | unit | `apps/app/src/server/app.test.ts`, `apps/app/src/server/api-route.test.ts`, `apps/app/src/server/viewer.test.ts` (mới) |
| AC-7 … AC-12, AC-14 … AC-18 | e2e | `e2e/specs/048-single-viewing-project.spec.ts` (mới) |
| AC-13 | e2e (dừng làm mới 3 giây bằng `page.clock` để bộ chọn còn mục cũ); không ổn định thì unit cho hook/hàm xử lý `404 project_not_found` ở `tools/translator/shared/` + AC-6 | `e2e/specs/048-single-viewing-project.spec.ts` |
| AC-19 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm project đang xem (048)" |

Harness: không cần năng lực mới (`setProjects`, `seedBoard`, `reset` đủ; `reset` xoá bảng `viewing_project` qua `clearAllTables`, implementer kiểm bằng test).

### Ảnh hưởng tới e2e đã khoá
Đã rà mọi spec trong `e2e/specs/` có `?project=`, `*-project-select`, `setProjects`/`seedBoard` hoặc kiểm dòng Inbox với nhiều project. Spec chỉ có một project (smoke, 006b, 007, 008, 009, 011, 020a, 022, 024, 026, 049, 051 và phần một project của 010/023/027) không đổi: với một project, project đang xem hiệu lực luôn là project đó và Inbox hiện đúng tập issue cũ (mọi issue đã tải của fake/1 đều `onBoard` trên fake/1).

**Theo phương án A (đề xuất, Câu hỏi 1), cần user duyệt sửa + re-lock 4 file:**

| Spec đã khoá | Test | AC gốc | Điểm vỡ | Sửa thành |
|---|---|---|---|---|
| `e2e/specs/010-inbox-filter-search.spec.ts` | "AC-12 Lọc theo project" | 010 AC-12 | (a) lựa chọn "Mọi project" và mặc định đang chọn nó, 3 dòng I_A, I_Y, I_D; (b) `toHaveURL(/project=2/)` sau khi chọn và sau khi tải lại; (c) link "Xem mọi project" trong `inbox-project-not-found` | (a) hai lựa chọn, mặc định "Fake Project", dòng I_A, I_D; (b) URL không có `project=`, sau tải lại vẫn chọn "Bảng thứ hai" (giữ `state=all`); (c) link copy mới (đề xuất "Về project đang xem"), href vẫn `/`. Phần `/?project=9` và "còn một project thì không có select" giữ |
| `e2e/specs/023-board-backlog.spec.ts` | "AC-14 Nhiều project: issue trên hai board, đóng theo board" | 023 AC-14 | `toHaveURL(/project=2/)` sau khi chọn "Bảng thứ hai" | URL không có `project=`. Bước `/backlog?project=1&state=closed` vẫn đúng (link chuyển project) |
| `e2e/specs/027-issue-side-panel.spec.ts` | "AC-6 Nút đóng" | 027 AC-6 | `expect(before).toBe("/backlog?project=2&state=closed")` | `"/backlog?state=closed"` (mở bằng link cũ vẫn chọn board 2) |
| `e2e/specs/013b-project-wizard.spec.ts` | helper `addP2ViaOnboarding` (dùng trong "AC-12 Quy tắc đóng đã chọn được dùng khi poll"), "AC-11 Onboarding: wizard thêm project đầu tiên, lần quét đầu chỉ lấy mốc", "AC-15 Thêm project khi đã có project; trùng project" | 013b AC-11, AC-12, AC-15 | `toHaveURL(/\/backlog\?project=2$/)` (3 chỗ) | `toHaveURL(/\/backlog$/)`; phần còn lại giữ |

**Theo phương án B (Câu hỏi 1):** chỉ sửa `010` "AC-12 Lọc theo project" phần (a) và (c); (b) giữ vì URL vẫn mang `project=`.

**Không vỡ nhưng cần implementer để ý:**
- `027` "AC-5 Esc đóng panel, giữ nguyên bộ lọc, ô tìm và focus về dòng" mở `/?state=all&project=1&q=課題` rồi chụp `before` sau khi có 2 dòng: phương án A phải bỏ `project` **trước** khi danh sách hiện (trong `beforeLoad`, không phải sau render), để `before` đã là URL cuối; test chỉ kiểm `before` chứa `q=課題` và select đang chọn "Fake Project".
- `013a` "AC-18 …" và "AC-19 …": Inbox với hai project, project đang xem mặc định là fake/1; I_X / I_A đều trên fake/1 nên vẫn đúng.
- `023` "AC-15 Trạng thái đặc biệt của trang": `/backlog?project=9` vẫn hiện `backlog-project-not-found`, link `/backlog` (D-6).
- `013b` "AC-15": sau khi thêm, select phải chứa "Fake Project" và "fake/2"; với D-7 mục đang chọn là fake/2 (test không kiểm mục đang chọn).

Unit test không khoá nhưng đổi kỳ vọng: 010 AC-2/AC-3 (`list({})` = mọi project), 023 AC-5/AC-6 (`get({})` = `seq` nhỏ nhất → project đang xem hiệu lực, cùng kết quả khi chưa có lựa chọn).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Người xem** (`ViewerId`, `LOCAL_VIEWER`, `currentViewer`), **Project xem được**, **Project đang xem** (`viewing_project`, `SelectViewingProject`, `PUT /api/viewing-project`), **Project đang xem hiệu lực** (`resolveViewingProject`), **Link chuyển project** (`?project=<seq>` trên `/` và `/backlog`). Sửa định nghĩa **Inbox** (một project: project đang xem; bỏ "mọi project") và **Backlog** (vắng `project` = project đang xem).
- Aggregate / invariant / event thay đổi: không đổi aggregate. Invariant mới: project đang xem luôn thuộc project xem được khi ghi (`SelectViewingProject`); khi đọc, lựa chọn không còn xem được thì dùng `seq` nhỏ nhất, không ghi. Không event.
- Port mới hoặc đổi: `TrackingRepository.getViewingProject`, `saveViewingProject`. Read model `IssueListQuery.list` và `BacklogQuery.get` nhận `viewer`.
- Migration: `0012-viewing-project.sql` (mới).
- ADR cần viết: **ADR-0029 (Proposed)** `docs/architecture/adr/0029-viewing-project-per-viewer-server-side.md`.

## UI (nếu có)
Bỏ bước design (orchestrator, theo uỷ quyền của user 2026-12-08): thay đổi nhỏ, đi theo UI tối giản bám AC. Copy `inbox-project-not-found` dòng 2 và link chốt "Về project đang xem"; copy `viewing-project-error` dùng bản tạm ở AC-13. Ràng buộc cho designer (để không mở rộng re-lock):
- Giữ bộ chọn ở thanh lọc của từng màn với testid hiện có `inbox-project-select` (nhãn "Project") và `backlog-project-select` (nhãn "Board"); dùng chung một component (đề xuất `tools/translator/shared/ViewingProjectSelect.tsx`). Chỉ hiện khi có ≥ 2 project xem được (như 010/023). Không đưa bộ chọn lên shell trong story này (đổi testid sẽ vỡ thêm 010, 023, 027, 013b).
- Bỏ lựa chọn "Mọi project". Lựa chọn = project xem được theo `seq`, tên = `title` hoặc `owner/number`.
- Cần thêm: trạng thái lỗi khi đổi (`viewing-project-error`, copy tạm AC-13); trong lúc `PUT` đang chạy: select `aria-busy`.
- **Lệch đã chấp nhận (implement):** trong lúc đổi project, danh sách tạm ẩn và hiện `viewing-project-pending` ("Đang đổi project…") thay cho `keepPreviousData`. Lý do: tránh hiện issue của project cũ dưới bộ chọn đã đổi, và tránh race với 010 AC-12.
- Copy đã dùng (đọc trong code): `viewing-project-error` = "Không đổi được project: project không còn được theo dõi." (404 `project_not_found`) hoặc "Không đổi được project: app không phản hồi." (lỗi khác); `viewing-project-pending` = "Đang đổi project…".
- Copy cần duyệt lại: `inbox-project-not-found` dòng 2 và link (hiện "Xem mọi project"; đề xuất "Về project đang xem"). Đổi copy là đổi hành vi đã duyệt.
- Không thêm heading nào chứa chữ "Inbox" (ràng buộc r3 của 010, smoke).

### ~~Bổ sung (user, 2026-12-08, sau review): bảng thẻ project có radio thay cho `<select>`~~ (ĐÃ BỊ THAY THẾ bởi mục "Thay thế … sidebar + màn `/projects`" bên dưới; AC-21, AC-22 bỏ; AC-20 `unreadCount` giữ)
User yêu cầu: chọn project bằng **thẻ lớn có radio**, không dùng `<select>`. User chốt: trên màn chỉ còn **nút gọn**, bấm mở **bảng thẻ** (không đặt thẻ thẳng trên màn, không làm trang riêng); mỗi thẻ hiện **tên + owner/số + số issue chưa đọc**. Hệ quả: re-lock thêm các dòng dùng `selectOption` / `option:checked` trong 010 AC-12, 023 AC-14, 027, 013b, 048 (cùng file đã re-lock của 048, khoá lại một lần trong PR này).

Hợp đồng UI (`data-testid` là hợp đồng, copy chốt):
- **Nút mở** giữ testid `inbox-project-select` / `backlog-project-select` (để AC "không hiện khi < 2 project" giữ nguyên): `<button aria-haspopup="dialog" aria-expanded>`, nhãn nhìn thấy "Project" (Inbox) / "Board" (Backlog), chữ trên nút = tên project đang xem (`title` hoặc `owner/number`) + dấu ▾. Chỉ hiện khi ≥ 2 project xem được.
- **Bảng** `viewing-project-picker`: `role="dialog"`, `aria-label="Chọn project"`, neo dưới nút (popover), rộng ~ 26–30rem, cao tối đa theo khung nhìn, cuộn khi nhiều project. Mở: focus vào radio đang chọn. Esc hoặc bấm ra ngoài: đóng, không đổi gì, focus trả về nút.
- **Thẻ** `viewing-project-option` (`data-seq`), mỗi thẻ là một `<label>` lớn (cao ≥ 4rem, padding rộng, viền; thẻ đang chọn viền/nền nhấn theo token) chứa `<input type="radio" name="viewing-project">` (radio thật, thấy rõ ở bên trái, `checked` = project đang xem) + dòng tên (chữ lớn) + dòng `viewing-project-option-ref` "`owner/number`" (chữ phụ) + huy hiệu `viewing-project-unread` hiện số issue chưa đọc khi > 0 (không hiện khi 0). Nhóm `role="radiogroup"`; phím mũi tên đi giữa radio như radio gốc.
- **Chọn** thẻ khác (click hoặc mũi tên/Space): gọi `PUT /api/viewing-project`; trong lúc chạy các radio `disabled`, bảng `aria-busy`; thành công → bảng đóng, focus về nút, danh sách tải theo project mới (giữ `viewing-project-pending` như trước). Lỗi → bảng vẫn mở, hiện `viewing-project-error` (copy như cũ) trong bảng, danh sách project được làm mới.
- **Số chưa đọc theo project**: cùng định nghĩa "chưa đọc" của chuông (006b, `queries/unread.ts`), lọc theo issue đang nằm trên board của project đó; issue trên hai board được đếm ở cả hai. ~~Mỗi phần tử `projects` của `GET /api/issues` và `GET /api/backlog` thêm `unreadCount: number`~~ (sau review: `unreadCount` chuyển sang `GET /api/viewing-project` (AC-23, `ViewingProjectQuery`); Inbox/Backlog không còn trả field này, unit test AC-20 nằm ở `queries/viewing-project.test.ts`).

```gherkin
Scenario: AC-20 Unit: unreadCount theo project trong read model viewing-project (GET /api/viewing-project)
  Given hai project, A (trên cả hai board) và Y (chỉ fake/2) có bản dịch chưa đọc, D (chỉ fake/1) đã đọc
  Then projects[seq 1].unreadCount = 1 và projects[seq 2].unreadCount = 2
  And đánh dấu đã đọc A thì cả hai giảm 1

Scenario: AC-21 E2E: bảng thẻ project có radio
  Given hai project (dữ liệu chung), D đã đọc
  When tôi mở "/" và bấm "inbox-project-select" (chữ trên nút chứa "Fake Project")
  Then "viewing-project-picker" hiện 2 "viewing-project-option" theo seq, radio của "Fake Project" được chọn và đang có focus
  And thẻ "Bảng thứ hai" có "viewing-project-option-ref" "fake/2" và "viewing-project-unread" = "2"; thẻ "Fake Project" có "viewing-project-unread" = "1"
  When tôi bấm thẻ "Bảng thứ hai"
  Then bảng đóng, focus về "inbox-project-select", chữ trên nút chứa "Bảng thứ hai", Inbox có dòng I_A, I_Y

Scenario: AC-22 E2E: đóng bảng không đổi project; chọn bằng bàn phím
  When tôi mở bảng rồi nhấn Esc
  Then bảng đóng, project đang xem không đổi, focus về nút
  When tôi mở bảng trên "/backlog", nhấn ArrowDown rồi Space (nếu radio chưa được chọn bởi mũi tên)
  Then project đang xem là "Bảng thứ hai" và bảng đóng
```
**Thêm khi implement (chấp nhận):** bấm thẻ của project đang chọn thì chỉ đóng bảng, không PUT; bấm ra ngoài thì đóng mà không ép focus về nút (Esc và chọn thành công mới trả focus); bảng neo mép phải nút, rộng tối đa 30rem. `unreadCount` tính bằng một câu SQL (`TrackingRepository.countUnreadByProject`).

Các AC e2e cũ (AC-7…AC-18, 010 AC-12, 023 AC-14, 013b, 027) đổi thao tác "chọn trong select / đọc option:checked" thành "mở bảng, bấm thẻ / đọc chữ trên nút hoặc radio checked"; hành vi khác giữ nguyên.

### Thay thế (user, 2026-12-08, GATE 2 lần 2): project đang xem trên sidebar + màn `/projects`
User bác bảng thẻ popover ở trên (mục "Bổ sung … bảng thẻ project", **bị thay thế toàn bộ**). Canvas đã duyệt: https://claude.ai/artifact/BNLiqGB2aRPzKowqjvGz3X (riêng vị trí ô project: user chốt **đưa ra khỏi nhóm "Issue Translator"**, đặt ở đầu sidebar ngay dưới dòng "Bridge Tools", trên "Công cụ"; canvas còn vẽ ô trong nhóm translator, phần còn lại giữ nguyên). Không radio: mỗi project là **card** có trạng thái đã chọn / chưa chọn.

**Ô project trên sidebar** (`sidebar-project`, `<a>`, `data-seq`):
- Shell không biết project: thêm chỗ cắm ở đầu sidebar (vd. `ToolDefinition.sidebarHeader` hoặc slot shell-level do registry cung cấp); translator render ô. Hiện ở mọi màn (kể cả trang issue, `/queue`, `/status`, `/projects`, `/projects/new`), trừ khi chưa có project nào (không render).
- Nội dung: nhãn "Project đang xem", tên `sidebar-project-name` (`title` hoặc `owner/number`, cắt 2 dòng), ref `sidebar-project-ref` `owner/number` (bỏ khi không có title), icon đổi (mũi tên hai chiều, cả khi chỉ có 1 project). Cả ô là link.
- `href`: ≥ 2 project xem được → `/projects`; đúng 1 → `/projects/new`. Tên truy cập: "Project đang xem <tên> <ref>, đổi project" / "…, thêm project".
- Trạng thái: thường, hover, focus, `aria-current="page"` khi ở `/projects`. Cửa sổ < 900px: chip một dòng tối đa 10rem.
- Dữ liệu: `GET /api/viewing-project` mới → `{ project: {seq,title,owner,ownerType,number,unreadCount} | null, projects: [...] }` (người xem `currentViewer`, project đang xem hiệu lực; GET không ghi). Đổi project / thêm project / poll làm mới query này.

**Màn `/projects` "Đổi project"** (`project-switch-page`):
- Thanh trên: `project-switch-back` "Quay lại", h1 "Đổi project", `project-switch-add` "Thêm project" → `/projects/new`.
- Câu giới thiệu: "Inbox và Backlog chỉ hiện issue của project đang xem. Chọn project để đổi, app đưa bạn về màn vừa mở." Gợi ý: "Nhấn Esc hoặc “Quay lại” để về màn trước mà không đổi project."
- Danh sách `<ul aria-label="Project xem được">`, mỗi card `viewing-project-option` là `<button>` (`data-seq`), tên, `viewing-project-option-ref` (`owner/number`; không có title thì dòng "Chưa có tên trên GitHub"), `viewing-project-unread` (khi > 0). Card đang xem: `aria-current="true"`, viền dày + nền nhấn + nhãn `viewing-project-current` "✓ Đang xem".
- Bấm card khác: PUT; đang chạy → mọi card `disabled`, danh sách `aria-busy`, `viewing-project-pending` "Đang đổi project…"; thành công → xoá cache Inbox/Backlog, về màn trước (lịch sử trong app) hoặc `/` nếu không có. Bấm card đang xem → chỉ quay lại. Lỗi → ở lại, `viewing-project-error` (copy cũ; 404 thêm "Danh sách bên dưới đã được làm mới.") và danh sách làm mới.
- Esc / "Quay lại" → về màn trước (hoặc `/`), không đổi. Vào màn: focus card đang xem. ↑/↓ chuyển focus giữa card (không chọn).
- Tải: `project-switch-loading` "Đang tải danh sách project…"; lỗi `project-switch-load-error`. Vào thẳng `/projects` với 1 project vẫn hiện 1 card + Thêm; 0 project → guard onboarding.

**Inbox/Backlog:** bỏ `inbox-project-select`, `backlog-project-select`, `viewing-project-picker`; thanh lọc chỉ còn Tìm + Trạng thái; không thêm tên project trên Inbox. Backlog giữ `backlog-project-title`, `backlog-add-project`. `viewing-project-pending` chuyển sang `/projects`. Wizard thêm project giữ hành vi cũ (project mới thành project đang xem, tới `/backlog`). Link chuyển `?project=` giữ nguyên.

```gherkin
Scenario: AC-23 Unit: GET /api/viewing-project
  Then trả project đang xem hiệu lực + projects (kèm unreadCount); không có project → project null, projects []; GET không ghi

Scenario: AC-24 E2E: ô project trên sidebar
  Given hai project
  When tôi mở "/", "/queue", "/status", trang issue
  Then "sidebar-project" hiện "Fake Project", ref "fake/1", href "/projects", nằm ngoài nhóm "Issue Translator" (trước mục "Công cụ")
  And Inbox không có "inbox-project-select"
  Given chỉ một project → href "/projects/new"; chưa có project → không có "sidebar-project"

Scenario: AC-25 E2E: đổi project qua /projects rồi quay về màn trước
  Given hai project, tôi ở "/backlog?state=all"
  When tôi bấm "sidebar-project"
  Then URL "/projects", card "Fake Project" có "viewing-project-current" và aria-current, card "Bảng thứ hai" có ref "fake/2" và "viewing-project-unread"
  When tôi bấm card "Bảng thứ hai"
  Then URL về "/backlog?state=all", backlog-project-title "Bảng thứ hai", sidebar-project hiện "Bảng thứ hai"

Scenario: AC-26 E2E: quay lại không đổi; thêm project; deep link
  When ở "/projects" tôi nhấn Esc (hoặc bấm "project-switch-back") → về màn trước, project không đổi
  When tôi bấm "project-switch-add" → URL "/projects/new"
  When tôi mở thẳng "/projects" rồi chọn card khác → về "/"
```
Các AC e2e cũ đổi thao tác chọn project sang: bấm `sidebar-project` → bấm card trên `/projects`; đọc project đang xem qua `sidebar-project-name`. AC-21, AC-22 (popover) bỏ, thay bằng AC-24..26. AC-13: card và lỗi trên `/projects`.

## Ngoài phạm vi
- Màn xem gộp mọi project; nhãn project trên dòng Inbox; màn cho issue đã tải nhưng không còn trên board nào đang theo dõi (Phản biện 3).
- Bộ chọn project trên shell / topbar dùng cho mọi tool.
- Thông báo "project bạn chọn không còn được theo dõi" khi rơi về `seq` nhỏ nhất (bộ chọn đã cho thấy project đang hiện).
- Lọc chuông, hàng đợi, `/status` theo project đang xem (Câu hỏi 2, 5).
- Đăng nhập, người xem thật, quyền đổi project theo board được cấp (029–031). Người dùng mới sau 029 mặc định xem project nào: hỏi ở 029 (epic platform đã ghi).
- Xoá project (016): chỉ ghi ràng buộc FK ở D-3.

## Câu hỏi mở
**GATE 1 (2026-12-08, orchestrator chốt theo uỷ quyền của user):** cả 5 câu theo đề xuất: 1 → A; 2 → chuông đếm mọi project; 3 → có, project mới thành project đang xem; 4 → không đổi; 5 → không lọc.

- [x] **1. `?project=` trên URL.** A (đề xuất): server là nguồn duy nhất; URL không mang project; `?project=<seq>` chỉ còn là link chuyển project (áp rồi bỏ khỏi URL, không thêm lịch sử). Ưu: không bao giờ có hai nguồn lệch nhau, Back không âm thầm đổi project của mọi màn. Nhược: re-lock 4 file (010 AC-12, 023 AC-14, 027 AC-6, 013b AC-11/12/15, chỉ là dòng kiểm URL ngoài 010). B: bộ chọn vẫn ghi `?project=` lên URL của màn hiện tại và URL có `project` thì thắng (đồng thời lưu server); vào màn bằng sidebar (không có `project`) thì dùng giá trị server. Ưu: chỉ re-lock 010 AC-12. Nhược: hai nguồn; tab cũ còn `?project=` lệch với lựa chọn mới; Back đổi project của mọi màn; trang `GET` phải kèm ghi.
- [x] **2. Chuông (số chưa đọc + danh sách).** Đề xuất: giữ đếm mọi project như 006b (toast cũng của mọi project; mục chuông mở trang issue đầy đủ nên không cần đổi project). Phương án khác: chỉ đếm project đang xem (sẽ bỏ sót bản dịch mới của board khác, và đổi e2e 006b nếu có test hai project).
- [x] **3. Thêm project bằng wizard có tự chọn project mới không.** Đề xuất: có (cả onboarding và `/projects/new`), vì sau khi thêm, wizard đã đưa người dùng tới Backlog của project mới; giữ hành vi đó nghĩa là project mới thành project đang xem. Phương án khác: giữ project đang xem cũ, chỉ mở Backlog của project mới (mâu thuẫn với "một project cho mọi màn").
- [x] **4. Mở `/issues/:id` (toast, deep link, chuông, "Mở issue bằng URL") của issue thuộc project khác.** Đề xuất: không đổi project đang xem (issue có thể nằm trên nhiều board, không biết chọn board nào; toast bấm từ Windows không nên đổi màn đang xem). Trail "Inbox / …" vẫn về Inbox của project đang xem.
- [x] **5. Hàng đợi `/queue` có lọc theo project đang xem không.** Đề xuất: không (hàng đợi là tài nguyên dùng chung của máy, thao tác dừng/tạm dừng tác động mọi project; 031 ẩn `/queue` với member).

## Cần kiểm chứng
- TanStack Router: `throw redirect({ ..., replace: true })` trong `beforeLoad` khi vào trang lần đầu (không có lịch sử trước) không tạo mục lịch sử thừa, và giữ nguyên `q` không bị mã hoá lại thành dạng JSON (010 Q-4). Kiểm bằng e2e AC-10 và `027` "AC-5".
- Inbox tự làm mới 3 giây/lần (010): sau `PUT`, phải huỷ/bỏ qua lần làm mới đang bay của project cũ để không nháy về project cũ. Kiểm bằng e2e AC-8 (chọn rồi kiểm ngay số dòng).

## Kế hoạch implement
(Bước 6 web về bộ chọn trên thanh lọc đã bị thay bằng ô sidebar + `/projects`, xem mục "Thay thế".)
(TDD, mỗi bước một commit. Backend vẫn ở đường dẫn phẳng hiện tại; nếu 028b đã merge trước thì theo cấu trúc ADR-0028.)
1. **Domain:** `apps/app/src/shared/viewer.ts` (`ViewerId`, `LOCAL_VIEWER`); `apps/app/src/contexts/tracking/domain/viewing-project.ts` (`resolveViewingProject`) + test (AC-1).
2. **Lưu trữ:** migration `0012-viewing-project.sql` + test nâng cấp từ 11; `TrackingRepository.getViewingProject` / `saveViewingProject` (port + SQLite + fake nếu có) + test (AC-2); kiểm `clearAllTables` xoá bảng mới.
3. **Application:** `SelectViewingProject` + test (AC-3).
4. **Read model:** `IssueListQuery.list` và `BacklogQuery.get` nhận `viewer`, vắng `project` → project đang xem hiệu lực; bỏ nhánh mọi project của Inbox; sửa test 010 AC-2 và 023 AC-5 (AC-4, AC-5).
5. **HTTP:** `apps/app/src/server/viewer.ts` (`currentViewer`); `PUT /api/viewing-project`; `GET /api/issues`, `GET /api/backlog` truyền `viewer`; wiring ở `composition-root.ts` (AC-6).
6. **Web:** component `ViewingProjectSelect` + hook `useSelectViewingProject` (PUT, làm mới query Inbox/Backlog, lỗi `viewing-project-error`); bỏ `project` khỏi state URL của Inbox và Backlog (`inbox-search.ts`, `BacklogPage.tsx`, query key); link chuyển project trong `beforeLoad` của `inboxRoute`, `backlogRoute` (sau guard onboarding); `inbox-project-not-found` copy mới; wizard giữ điều hướng `/backlog?project=<seq>`. Theo mục UI sau design. Chạy e2e 048 + toàn bộ e2e (re-lock chỉ các test đã được user duyệt).
7. **Docs:** `docs/product/tools/translator/README.md` (bảng Màn hình: Inbox/Backlog theo project đang xem; ADR-0029), `docs/domain/bounded-contexts/tracking.md` và `ubiquitous-language.md` (bỏ chữ draft), `docs/spikes/diagnose.md` mục "Kiểm project đang xem (048)" (AC-19), ghi chú ở 010/023 spec "đổi bởi 048", roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-08 | Analyst viết spec draft: 19 AC (6 unit, 12 e2e trong đó AC-13 có thể lùi về unit, 1 thủ công), Cần UI: có. Bỏ "Mọi project" và lưu theo người xem `local` theo quyết định user 2026-12-08. Đề xuất URL không mang project, `?project=` là link chuyển project (phương án A): re-lock 4 file e2e (010 AC-12, 023 AC-14, 027 AC-6, 013b AC-11/12/15); phương án B chỉ re-lock 010 AC-12. 5 câu hỏi mở, đều có đề xuất. Thêm thuật ngữ vào `ubiquitous-language.md`, mục project đang xem vào `bounded-contexts/tracking.md`; ADR-0029 Proposed |
| GATE 1 | 2026-12-08 | Duyệt (user uỷ quyền cho orchestrator): 5 câu hỏi theo đề xuất, URL phương án A. Re-lock 010 AC-12, 023 AC-14, 027 AC-6, 013b AC-11/12/15 được chấp nhận là hệ quả của 048 |
| 2 Design | 2026-12-08 | Bỏ qua (UI nhỏ), UI tối giản theo AC |
| 3 Khoá e2e | 2026-12-08 | 12 test AC-7..AC-18 đỏ đúng lý do; re-lock 010/023/027/013b; commit e3f3f05 |
| 4 Implement | 2026-12-08 | Backend 5 commit (7ecdbcb..dd779ed), web abb128c (lệch: danh sách tạm ẩn khi đổi project), docs 4f2650c |
| 5 Verify | 2026-12-08 | `pnpm verify` xanh: 2061 unit, lock OK 19 file, 180 e2e |
| 6 Review | 2026-12-08 | APPROVE, không must-fix; sửa 2 should-fix (cache màn kia, khoá select khi đang đổi) + 3 nit ở 5e0b4ee |
| 7 PR | 2026-12-08 | Done; ADR-0029 giữ Proposed chờ user |
| Bổ sung UI | 2026-12-08 | User đổi `<select>` → nút + bảng thẻ radio có số chưa đọc (AC-20..22); relock 0ccc574; implement 267f131, d4aa165 + neo bảng |
| GATE 2 (lần 2) | 2026-12-08 | User bác popover, duyệt canvas sidebar + `/projects` (card, không radio); ô project ở đầu sidebar ngoài nhóm translator; icon đổi giữ cả khi 1 project |
| Implement sidebar | 2026-12-08 | relock f31935b; 7854686 GET /api/viewing-project, 8b743ae `/projects`, 79a8d4b chỗ cắm `sidebarHeader`, 049d5ac bỏ popover. Lỗi đổi project dùng `Notice` thay khung tự vẽ của canvas |
| ADR | 2026-12-08 | User duyệt ADR-0029 → Accepted |
