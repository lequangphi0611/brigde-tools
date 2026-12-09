# 030 — Quyền theo tool và project, phân quyền route theo vai trò

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); chạm translator ở route `PUT /api/viewing-project` (`access: "self"`, kiểm project được cấp khi ghi) và ở chữ ký `registerTranslatorApi`
- Context: **Identity & Access** (quyền truy cập tool, project được cấp, quyết định phân quyền route; bảng `user_tool_grant`, `user_project_grant`, migration `0014`); HTTP nền tảng `apps/app/src/server/` (`api-route.ts`: mức truy cập `self`, `adminOnly`, danh mục tool; `server/identity/`: cổng phiên mở rộng thành cổng phân quyền, `GET /api/session` trả "được gì"); Tracking (translator: `SelectViewingProject` nhận phạm vi project); web shell (sidebar lọc theo quyền, trang "chưa được cấp quyền", bắt `403`)
- Cần UI: có, ít (trang "chưa được cấp quyền" cho route của tool không được cấp, sidebar khi không có tool nào; mục UI chờ bước design)

> **Nguồn:** dòng 030 của `docs/product/roadmap.md` (replan 2026-12-08): "Quyền theo tool + project, authz `{ tool, access }` + vai trò, `access: "self"` (nợ ADR-0029), API "tôi là ai, được gì", sidebar lọc theo quyền; bỏ CLI quản trị". Cỡ M, phụ thuộc 029 (✅). Chi tiết ở epic `docs/product/epics/platform.md` (M2 dòng 030; GATE 1 mục 2, GATE 4 mục 1–3; mục 9.1 "Kiểm quyền ở server, không chỉ ẩn UI").
>
> **Đã chốt ở epic và 029 (không hỏi lại):** quyền theo tool **và** theo project (board) cho từng member (GATE 1); route `write` chỉ admin, kiểm ở server, ẩn UI chỉ để đẹp (ADR-0017, epic 9.1); vai trò admin không cấp qua link, quyền trên link là mẫu chép lúc tạo tài khoản (GATE 4, làm ở 058/059); UI quản trị thay CLI quản trị, CLI chỉ còn khôi phục (060) (GATE 4 mục 1); kiểm vai trò cho route `write` dời từ 029 sang 030 (029 Câu hỏi 2); cột `role` đã có (029 D-10); cổng phiên ở `apps/app/src/server/identity/session-gate.ts`, `createApiRouter` đã có `public` (029 D-5); `user_account.id` là `AUTOINCREMENT` (029 D-10).

## User story
Là admin chạy Bridge Tools, tôi muốn mỗi tài khoản member chỉ dùng được những tool (và với translator, những project) được cấp, mọi thao tác ghi chỉ admin làm được, còn thiết lập riêng của mỗi người (đổi mật khẩu, đăng xuất, project đang xem) thì ai cũng tự làm được, để khi link mời (058/059) và LAN (032) mở ra, member vào app chỉ thấy và gọi được đúng phần của mình, kiểm ở server.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** 029 trả lời "ai đang gọi", 030 trả lời "được làm gì" ở **mức route** và mang dữ liệu quyền tới UI; 031 trả lời "thấy dữ liệu nào" trong translator. 030 là nền của 058 (link mời mang tool + project), 059 (chép quyền vào tài khoản), 033 (sửa quyền), 031 (lọc theo project được cấp).
2. **Ranh giới 030 / 031 (đề xuất, Câu hỏi 1).** Một quy tắc: 030 lo **lớp route** (tool được cấp, mức truy cập, vai trò) và **phía ghi** của route `self` duy nhất của translator; 031 lo **mọi chỗ đọc** của translator theo project được cấp.
   - 030: mô hình quyền + lưu trữ; cổng phân quyền cho mọi `/api/*`; `access: "self"`; cơ chế `adminOnly` cho route đọc chỉ admin (chưa gắn cho route nào của translator); `GET /api/session` trả "được gì"; đường ống đưa **phạm vi project** từ Identity tới translator (`projectScopeOf`, như `viewerOf`); `SelectViewingProject` từ chối project ngoài phạm vi; sidebar lọc tool; trang "chưa được cấp quyền" cho route của tool không được cấp.
   - 031: Inbox, Backlog, tìm kiếm, `GET /api/viewing-project` (danh sách project và project đang xem hiệu lực), trang issue / panel, chuông, bộ đếm, hàng đợi chỉ gồm project được cấp; gắn `adminOnly` cho `/api/queue`, `/api/status*`, `/api/onboarding`, `/api/unread` (hoặc lọc), ẩn nút ghi, không tự đánh dấu đã đọc khi người xem không phải admin, màn trống khi member chưa có project nào.
   - Hệ quả chấp nhận được: giữa 030 và 031 một member có quyền translator **đọc** được dữ liệu mọi project qua route `read`, và trang issue của member gọi `POST /api/issues/:id/read` sẽ nhận `403`. Không ai gặp điều này ngoài test: sau 030 chưa có đường tạo member thật (058/059), và 032 (mở LAN) phụ thuộc 031. **Ràng buộc thứ tự phải giữ:** không phát hành đường tạo member tới người thật trước khi 031 xong (roadmap đã có 032 ← 031).
3. **"Bỏ CLI quản trị" không có code để bỏ.** Đã kiểm `apps/app/src/cli/` (chỉ có `service`) và `package.json`: chưa từng có lệnh `user …` quản trị. Việc của 030 chỉ là docs: không ai thêm CLI cấp quyền; chỗ epic còn ghi "CLI 030" cho quên mật khẩu (GATE 3) trỏ sang 060. Không có AC riêng.
4. **Sau 030 chưa có đường thật để tạo member hay cấp quyền.** Tạo member: harness `POST /__test__/identity/accounts` với `role: "member"` (đã có từ 029). Cấp quyền: harness mới `PUT /__test__/identity/access` gọi **chính use case `SetUserAccess`** mà 059 (chép từ link) và 033 (màn Thành viên) sẽ dùng, nên quy tắc kiểm được test thật ngay ở 030. Nhánh thật: chỉ có admin (từ `/setup`), admin có mọi quyền, nên 030 không đổi gì người dùng thấy trên máy thật.
5. **Admin có mọi quyền ngầm định, không có hàng quyền nào** (Câu hỏi 5). Đây là lý do mọi e2e đã khoá giữ xanh: admin mặc định `fake-user` của harness đi qua mọi route như trước. Không cần migration chèn quyền cho admin.
6. **Route ghi của chính người dùng phải đổi sang `self` ngay trong 030**, không chỉ `PUT /api/viewing-project`: `DELETE /api/session` (đăng xuất) và `PUT /api/account/password` (đổi mật khẩu) đang là `write`; nếu "write = chỉ admin" mà không đổi, member không đăng xuất hay đổi mật khẩu được. Route công khai (`POST /api/session`, `POST /api/setup`) không qua phân quyền.
7. **Phiên trong cache của web không tự biết quyền đổi.** Guard 029 cache `GET /api/session` khi đã đăng nhập. Quyền bị **thu hồi**: server chặn ngay ở request kế tiếp (kiểm mỗi request, đọc DB), web bắt `403 forbidden` → đọc lại phiên → hiện trang "chưa được cấp quyền". Quyền được **cấp thêm**: chỉ hiện sau khi tải lại trang (Câu hỏi 7). Đủ cho 030 vì chưa có màn sửa quyền; 033 có thể thêm làm mới.
8. **Cỡ: sát trần M.** Gồm domain + migration + use case, đổi `createApiRouter`, cổng phân quyền, mở rộng `GET /api/session`, đường ống phạm vi tới translator, harness, web (lọc sidebar, guard theo tool, trang mới, bắt 403). Nếu vượt một ngày: tách phần web (AC-13, AC-14 … AC-20 phần UI) thành `030b` ngay sau, server và harness giữ ở 030 (Câu hỏi 11).

## Quyết định thiết kế (chốt ở GATE 1)

### D-1. Mô hình quyền (Identity & Access, domain thuần)
- **Danh mục tool cấp được** `GrantableTool { id: ToolId, scope: "project" | "none" }`: danh sách do nền tảng khai (hằng ở `apps/app/src/server/tool-catalog.ts`, truyền vào use case như dữ liệu; Identity không import tool). Hôm nay: `[{ id: "translator", scope: "project" }]`. **Tool hệ thống** (`SYSTEM_TOOLS`, hôm nay rỗng; 058 thêm khu Quản trị): chỉ admin, không bao giờ cấp được. `"app"` là định danh của route nền tảng, không phải tool cấp được.
- **Quyền truy cập tool** `ToolGrant { tool: ToolId, projects: readonly ProjectRef[] | null }`: tài khoản được dùng tool đó. `projects` bắt buộc (mảng, có thể rỗng) khi tool có `scope: "project"`, `null` khi `scope: "none"`. `ProjectRef` là chuỗi mờ với Identity (translator: `TrackedProject.id`, vd. `org:fake/1`), 1–200 ký tự, không kiểm tồn tại (Câu hỏi 4).
- **Quyền của người dùng** `UserAccess = { kind: "full" } | { kind: "granted", tools: readonly ToolGrant[] }`. Hàm thuần `accessOf(role, grants)`: `admin` → `full` (bỏ qua mọi hàng quyền); `member` → `granted` với các hàng đã lưu.
- **Phạm vi project** (kernel, `apps/app/src/shared/project-scope.ts`, cạnh `shared/viewer.ts`): `ProjectScope = { kind: "all" } | { kind: "only", projectIds: ReadonlySet<string> }`. Hàm thuần `projectScopeOf(access, tool)`: `full` → `all`; tool được cấp có `projects` → `only(...)`; tool không được cấp → `null`.
- **Kiểm danh sách quyền** `checkToolGrants(grants, catalog)` (thuần) trả danh sách đã chuẩn hoá (bỏ trùng tool → lỗi; bỏ trùng project, sắp xếp) hoặc lỗi `tool_not_grantable` | `duplicate_tool` | `projects_required` | `projects_not_allowed` | `invalid_project`.

### D-2. Mức truy cập route và quyết định phân quyền
- `ApiAccess = "read" | "self" | "write"` (`apps/app/src/server/api-route.ts`):
  - `read`: chỉ đọc; luôn `GET` (giữ luật ADR-0017 `GET ⇔ read`).
  - `self`: **thiết lập riêng của chính người gọi**, chỉ ghi dữ liệu gắn với người dùng hiện tại (phiên, mật khẩu của mình, lựa chọn theo người xem). Không bao giờ `GET`; bắt buộc `Content-Type: application/json` như `write` (415).
  - `write`: thay đổi dữ liệu dùng chung; chỉ admin.
- `ApiRouteMeta.adminOnly?: true`: chỉ hợp lệ với `read` (route đọc chỉ admin, vd. `/status` ở 031). `write` vốn chỉ admin; `self` không nhận.
- `createApiRouter(app, { guard, knownTools })` ném lúc dựng khi: `self` đi với `GET`; `adminOnly` đi với `self`/`write`; `public` đi với `self` (route công khai không có người dùng); `tool` không thuộc `{"app"} ∪ GRANTABLE_TOOLS ∪ SYSTEM_TOOLS` (khi truyền `knownTools`).
- **Quyết định phân quyền** `decideRouteAccess(access: UserAccess, route: { tool, access, adminOnly, system })` (thuần) → `"allow" | "forbidden"`:

| Route | admin (`full`) | member có tool | member không có tool |
|---|---|---|---|
| `tool: "app"`, `read` / `self` | allow | allow | allow |
| `tool: "app"`, `write` (không công khai) | allow | forbidden | forbidden |
| tool hệ thống (mọi mức) | allow | forbidden | forbidden |
| tool cấp được, `read` | allow | allow | forbidden |
| tool cấp được, `read` + `adminOnly` | allow | forbidden | forbidden |
| tool cấp được, `self` | allow | allow | forbidden |
| tool cấp được, `write` | allow | forbidden | forbidden |

- Route nền tảng hiện có đổi mức: `DELETE /api/session` → `self`; `PUT /api/account/password` → `self`. Route translator đổi: `PUT /api/viewing-project` → `self`. Mọi route khác giữ nguyên URL, thứ tự, mức.

### D-3. Cổng phân quyền (`server/identity/`)
- Mở rộng cổng phiên 029 (cùng một `ApiGuard`, thứ tự cố định): route công khai → qua (không phân quyền); ngoại lệ probe vận hành (029 D-11, GET loopback) → qua **chỉ khi không có phiên hợp lệ** (không có người dùng, không phân quyền; có cookie hợp lệ thì gắn người dùng và xét như route thường, quyết định lượt 1); `setup_required` → `401`; không phiên hợp lệ → `401 unauthenticated`; **có phiên → đọc quyền của người dùng từ DB (mỗi request, không cache) → `decideRouteAccess` → `forbidden` thì `403 { "error": "forbidden" }`**; cho qua thì gắn người dùng hiện tại **và** quyền vào context.
- Thứ tự mã lỗi: `401` trước `403`, `403` trước `415` (kiểm Content-Type), rồi handler. `/api/*` không khớp route: chỉ cổng phiên (401/404 như 029), không phân quyền.
- `ApiGuard` nhận thêm metadata của route (`tool`, `access`, `adminOnly`) thay vì chỉ `{ method, public }`.
- Một mã lỗi `forbidden` cho mọi ca từ chối (tool không được cấp, cần admin) (Câu hỏi 3). Không log dòng nào khi từ chối (Câu hỏi 9).
- Quyền thu hồi có hiệu lực ở request kế tiếp (kiểm mỗi request). Vai trò cũng đọc lại mỗi request (`ResolveSession` đã tra tài khoản theo id).

### D-4. "Tôi là ai, được gì" (mở rộng `GET /api/session`, Câu hỏi 6)
- Trạng thái `authenticated` thêm `access`:
  - admin: `{ "state": "authenticated", "user": { "username": "fake-user", "role": "admin" }, "access": { "tools": [ { "tool": "translator", "projects": "all" } ] } }` (mọi tool cấp được theo thứ tự danh mục; tool hệ thống không liệt kê, web suy từ `role`).
  - member: `"access": { "tools": [ { "tool": "translator", "projects": ["org:fake/1"] } ] }`; chưa có quyền nào: `"access": { "tools": [] }`.
  - tool `scope: "none"` (sau này): `{ "tool": "<id>" }` không có `projects`.
- `POST /api/session` (200) và `POST /api/setup` (201) trả cùng khối `{ user, access }` để web đặt cache đầy đủ (không phải đọc lại).
- `setup_required`, `anonymous` không đổi.

### D-5. Phạm vi project tới translator (đường ống, không lọc đọc)
- `server/access.ts`: `projectScopeOf(tool)(c): ProjectScope` đọc quyền đã gắn vào context (không có → ném, như `currentViewer`).
- `registerTranslatorApi(api, deps, viewerOf, projectScopeOf)`: tham số thứ tư `(c) => ProjectScope`. Tool vẫn chỉ import `server/api-route.ts` và kernel `shared/project-scope.ts`.
- `SelectViewingProject.select(viewer, seq, scope)`: project phải đang theo dõi **và** thuộc `scope` (`all` hoặc có trong `projectIds`), không thì `project_not_found` (404, không ghi). Không lộ project có tồn tại hay không.
- `GET /api/viewing-project`, `/api/issues`, `/api/backlog` **chưa** dùng phạm vi (031).

### D-6. Migration `0014-tool-project-grants.sql`
```sql
-- 030 (ADR-0031): quyền truy cập tool và project được cấp của tài khoản member.
-- Admin có mọi quyền ngầm định: không có hàng nào. Thời gian ISO UTC từ Clock.
CREATE TABLE user_tool_grant (
  user_id INTEGER NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
  tool TEXT NOT NULL,                                  -- id tool (ADR-0028), thuộc danh mục tool cấp được
  granted_at TEXT NOT NULL,
  PRIMARY KEY (user_id, tool)
) STRICT;

CREATE TABLE user_project_grant (
  user_id INTEGER NOT NULL,
  tool TEXT NOT NULL,
  project_id TEXT NOT NULL,                            -- id project của tool (translator: tracked_project.id); mờ với Identity, không FK
  PRIMARY KEY (user_id, tool, project_id),
  FOREIGN KEY (user_id, tool) REFERENCES user_tool_grant (user_id, tool) ON DELETE CASCADE
) STRICT;
```
- Không chèn hàng. Không FK sang `tracked_project` (Identity không đọc bảng của Tracking; project bị bỏ/xoá thì hàng quyền thành vô hại vì 031 giao với project đang theo dõi).
- `clearAllTables` xoá cả hai bảng (đã tự quét `sqlite_master`). `POST /__test__/identity/clear` xoá thêm hai bảng này trước `user_account`.

### D-7. Use case và port (Identity)
- Port `UserAccessRepository`: `grantsOf(userId): ToolGrant[]` (đọc, sắp theo danh mục rồi project); `replaceGrants(userId, grants, at)` (xoá rồi ghi, gọi trong `UnitOfWork`).
- `SetUserAccess.set(userId, grants)` (một `UnitOfWork`): tài khoản không có → `user_not_found`; là admin → `admin_has_full_access`; `checkToolGrants` lỗi → mã tương ứng; hợp lệ → thay toàn bộ quyền (thay thế, không cộng dồn), `granted_at` = giờ `Clock` cho mọi hàng ghi lần này. Không event, không log (người gọi thật ở 059/033 sẽ log `[auth]`).
- `ReadUserAccess.of(user: CurrentUser): UserAccess` (đọc mỗi request; dùng ở cổng và `GET /api/session`).
- Sau này 059 gọi `SetUserAccess` với quyền chép từ link; 033 gọi khi admin sửa.

### D-8. Web
- `SessionDto` (`apps/app/web/src/app/identity/api.ts`) thêm `access` cho `authenticated`; đăng nhập / thiết lập đặt cache từ response mới.
- `ToolDefinition.system?: true` (tool hệ thống, chỉ admin thấy; 058 dùng). Hàm thuần `visibleTools(tools, session)` (`app/`): admin → mọi tool; member → tool có trong `access.tools` và không `system`.
- Sidebar dựng từ `visibleTools`; chuông và `sidebarHeader` lấy từ **tool hiển thị** đầu tiên có trường đó (member không có translator thì không có chuông, không có ô project đang xem).
- **Guard theo tool**: điều hướng tới route thuộc một tool không hiển thị với người dùng → vẽ **trang "chưa được cấp quyền"** (`no-access-page`) trong shell, URL giữ nguyên, **trước** mọi `beforeLoad` của tool (không gọi `/api/onboarding`, không chuyển `/onboarding`, không gọi API của tool). Route nền tảng (`/account`, `/login`, `/setup`) không thuộc tool nào. Cách gắn tool cho route: Cần kiểm chứng (mục cuối).
- `/` là Inbox của translator: member không có translator mở `/` → trang "chưa được cấp quyền" (biến thể "chưa có tool nào" khi `access.tools` rỗng).
- **Bắt `403 forbidden` giữa chừng**: `shared/api/session-expiry.ts` mở rộng: phản hồi `403` có `error: "forbidden"` từ `/api/*` cùng origin → callback do `app/identity` đăng ký → đọc lại `GET /api/session` (bỏ cache) và chạy lại guard (`router.invalidate()`). Không chuyển trang khi quyền vẫn còn (vd. member bấm một nút ghi trước 031: chỉ lỗi tại chỗ như hiện nay).

### D-9. Harness (không sửa `e2e/specs/**`)
| Endpoint | Tác dụng |
|---|---|
| `PUT /__test__/identity/access` | Body `{ username, tools: [{ tool, projects? }] }`: gọi `SetUserAccess` (thay toàn bộ quyền). Sai → `400 { error: <mã D-1/D-7> }`; không có tài khoản → `404`. `Harness.setAccess(username, tools)` |

- Tạo member để test: `Harness.createAccount({ username, password, role: "member" })` (029); phiên: `Harness.createSession(username)` rồi `context.clearCookies()` + `context.addCookies(...)`, hoặc đăng nhập qua `/login`.
- `/__test__/reset` không cần thêm gì (xoá mọi bảng, tạo lại admin mặc định; admin không có hàng quyền).
- Cập nhật bảng trong `docs/architecture/testing-harness.md`.

## E2E đã khoá: vì sao không phải sửa
- Mọi spec chạy với phiên admin mặc định `fake-user` (fixture 029). Admin → `full` → `decideRouteAccess` luôn `allow`; mọi route trả như trước. `PUT /api/viewing-project` với phạm vi `all` giữ hành vi 048.
- Đổi `write` → `self` ở 3 route không đổi gì với admin (vẫn bắt buộc JSON, 415 như cũ).
- `GET /api/session` thêm trường `access`: không spec nào kiểm thân response này (đã rà: `e2e/specs/*.spec.ts` không gọi `/api/session`).
- Sidebar với admin: `visibleTools` trả đúng danh sách cũ, chuông và ô project đang xem giữ nguyên; `008` AC-31/32, `048`, `049` không đổi cấu trúc.
- Guard theo tool cho admin luôn qua; guard 022 vẫn chạy sau guard phiên.
- `029` AC-28 tạo tài khoản thứ hai với `role: "admin"` → `full`.
- Không spec nào nhận `403`.

Nếu một spec cũ đỏ vì lý do không lường trước thì implementer dừng và báo, không sửa spec.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` (đã có cookie phiên trong browser context), project `org:fake/1` ("Fake Project"). "Member M có translator" = `createAccount({ username: "dong-nghiep", password: "mat-khau-dong-nghiep-1", role: "member" })` + `setAccess("dong-nghiep", [{ tool: "translator", projects: ["org:fake/1"] }])`, rồi `context.clearCookies()` và gắn cookie từ `createSession("dong-nghiep")` (hoặc đăng nhập qua `/login`). "Member không tool" = như trên nhưng `setAccess("dong-nghiep", [])` (hoặc không gọi). Copy trong AC e2e là tạm (chốt ở mục UI sau design); `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Quyết định phân quyền route (domain, thuần)
  Given decideRouteAccess
  Then với UserAccess full: mọi tổ hợp (tool app / tool hệ thống / translator) × (read, read+adminOnly, self, write) → allow
  And với member có translator: app read → allow; app self → allow; app write → forbidden; tool hệ thống "admin" mọi mức → forbidden; translator read → allow; translator read+adminOnly → forbidden; translator self → allow; translator write → forbidden
  And với member không tool: app read, app self → allow; mọi route translator (kể cả read, self) → forbidden
  And member có translator với projects rỗng → như member có translator (phạm vi project không ảnh hưởng quyết định route)

Scenario: AC-2 Quyền của người dùng và phạm vi project (domain, thuần)
  Then accessOf("admin", [bất kỳ hàng nào]) → full
  And accessOf("member", []) → granted, tools []
  And projectScopeOf(full, "translator") → all
  And projectScopeOf(member có translator ["org:fake/2","org:fake/1"], "translator") → only {"org:fake/1","org:fake/2"}
  And projectScopeOf(member có translator [], "translator") → only {} (rỗng)
  And projectScopeOf(member không tool, "translator") → null

Scenario: AC-3 Kiểm danh sách quyền khi cấp (domain, thuần)
  Given danh mục [{ id: "translator", scope: "project" }, { id: "x-none", scope: "none" }] (danh mục test)
  Then [{translator, ["org:fake/1","org:fake/1","org:a/2"]}] → hợp lệ, projects ["org:a/2","org:fake/1"] (bỏ trùng, sắp xếp)
  And [] → hợp lệ (thu hồi mọi quyền)
  And [{translator, []}] → hợp lệ
  And [{translator}] (thiếu projects) → projects_required
  And [{x-none, ["p"]}] → projects_not_allowed; [{x-none}] → hợp lệ
  And [{app, []}], [{admin, []}], [{khong-co, []}] → tool_not_grantable
  And hai mục cùng tool → duplicate_tool
  And project "" hoặc dài 201 ký tự → invalid_project

Scenario: AC-4 Migration 0014 và repository (SQLite :memory: và file)
  Given DB ở phiên bản 13 có tài khoản và phiên
  When chạy migration
  Then có bảng user_tool_grant, user_project_grant, không hàng nào; dữ liệu cũ không đổi; user_version = 14
  And thêm user_tool_grant cho user_id không tồn tại → lỗi khoá ngoại
  And thêm user_project_grant khi chưa có user_tool_grant cùng (user_id, tool) → lỗi khoá ngoại
  And replaceGrants(u, [{translator, ["org:fake/1"]}]) rồi replaceGrants(u, []) → grantsOf(u) = []
  And grantsOf trả theo thứ tự tool rồi project_id
  And clearAllTables xoá cả hai bảng

Scenario: AC-5 SetUserAccess (application, SQLite :memory:)
  Given member M (id 2), admin A (id 1), đồng hồ 2026-12-10T01:00:00Z
  When set(2, [{translator, ["org:fake/1"]}])
  Then ok; grantsOf(2) = [{translator, ["org:fake/1"]}]; granted_at = 2026-12-10T01:00:00.000Z
  When set(2, [{translator, ["org:fake/2"]}])
  Then grantsOf(2) = [{translator, ["org:fake/2"]}] (thay thế, không cộng dồn)
  When set(2, [])
  Then grantsOf(2) = []
  And set(1, …) → admin_has_full_access, không ghi
  And set(99, …) → user_not_found
  And lỗi checkToolGrants → đúng mã, quyền cũ giữ nguyên (một UnitOfWork, không ghi nửa chừng)

Scenario: AC-6 Quyền đọc mới ở mỗi request (application)
  Given member M có translator
  Then ReadUserAccess.of(M) → granted [translator]
  When SetUserAccess.set(M, []) (không đăng nhập lại)
  Then ReadUserAccess.of(M) → granted [] ngay lần gọi kế tiếp
  And of(admin) → full, không đọc bảng quyền

Scenario: AC-7 createApiRouter: mức self, adminOnly, danh mục tool
  Then route("PUT", …, { tool: "translator", access: "self" }) hợp lệ; route("GET", …, { access: "self" }) → ném
  And route self thiếu Content-Type JSON → 415 unsupported_media_type, handler không chạy
  And adminOnly với read → hợp lệ; adminOnly với self hoặc write → ném
  And public với self → ném
  And với knownTools, tool "khong-co" → ném; tool "app", "translator" → hợp lệ
  And guard nhận được { method, public, tool, access, adminOnly } của route

Scenario: AC-8 Bảng route
  Then bảng route trong api-route.test.ts đổi đúng ba dòng: DELETE /api/session {app, self}, PUT /api/account/password {app, self}, PUT /api/viewing-project {translator, self}
  And mọi route khác không đổi URL, tool, mức, thứ tự; không route nào có adminOnly
  And mọi route có tool thuộc {"app"} ∪ danh mục tool cấp được ∪ tool hệ thống

Scenario: AC-9 Cổng phân quyền (HTTP, app.request)
  Given admin A, member có translator MT (projects ["org:fake/1"]), member không tool MN; mỗi người một phiên
  Then với MN: mọi route translator trong bảng (read, self, write) → 403 {"error":"forbidden"}; handler không chạy
  And với MN: GET /api/session → 200; PUT /api/account/password (sai mật khẩu hiện tại) → 400 wrong_current_password (đi qua phân quyền); DELETE /api/session → 204
  And với MT: mọi route translator read → không phải 401/403; mọi route translator write trong bảng → 403 forbidden; PUT /api/viewing-project → không phải 403
  And với A: mọi route → không phải 403 (như trước 030)
  And không cookie → 401 unauthenticated (trước phân quyền) cho route translator write
  And MN gọi route translator write thiếu Content-Type JSON → 403 (phân quyền trước 415); MT gọi PUT /api/viewing-project thiếu Content-Type → 415
  And GET /api/status/summary, GET /api/status không cookie từ socket loopback → 200 (ngoại lệ probe 029 giữ nguyên)
  When SetUserAccess.set(MT, []) giữa hai request
  Then request kế tiếp của MT tới GET /api/issues → 403 forbidden (không cần đăng nhập lại)
  And /api/khong-co với cookie MN → 404 not_found (không phân quyền route không tồn tại)

Scenario: AC-10 "Tôi là ai, được gì" (HTTP)
  Then GET /api/session với cookie admin → {"state":"authenticated","user":{"username":…,"role":"admin"},"access":{"tools":[{"tool":"translator","projects":"all"}]}}
  And với MT → "access":{"tools":[{"tool":"translator","projects":["org:fake/1"]}]}; với MN → "access":{"tools":[]}
  And POST /api/session thành công trả {"user":…,"access":…} cùng dạng; POST /api/setup (201) trả access của admin
  And GET /api/session khi anonymous / setup_required không đổi so với 029

Scenario: AC-11 Project đang xem: member tự đổi trong tập được cấp
  Given hai project đang theo dõi: org:fake/1 (seq 1), org:fake/2 (seq 2)
  Then SelectViewingProject.select(v, 1, only {"org:fake/1"}) → ok; select(v, 2, only {"org:fake/1"}) → project_not_found, không ghi; select(v, 2, all) → ok
  And PUT /api/viewing-project {"project":1} với cookie MT → 200; {"project":2} → 404 {"error":"project_not_found"}; lựa chọn đã lưu của MT vẫn là seq 1
  And PUT /api/viewing-project {"project":2} với cookie admin → 200 (phạm vi all, như 048)
  And projectScopeOf("translator") gọi khi context chưa có quyền (route chưa qua cổng) → ném

Scenario: AC-12 Harness cấp quyền
  Then PUT /__test__/identity/access {"username":"dong-nghiep","tools":[{"tool":"translator","projects":["org:fake/1"]}]} → 200; GET /api/session của dong-nghiep có access tương ứng
  And username không có → 404; tool "admin" → 400 {"error":"tool_not_grantable"}; username của admin → 400 {"error":"admin_has_full_access"}
  And /__test__/identity/clear xoá cả quyền; /__test__/reset → không còn hàng quyền nào

Scenario: AC-13 Web: lọc tool, guard theo tool, bắt 403 (logic thuần)
  Then visibleTools([translator, sys(system)], admin) → [translator, sys]
  And visibleTools([translator, sys], member có translator) → [translator]; member tools [] → []
  And toolAccessTarget(route của translator, member tools []) → "no_access"; route nền tảng /account → null; admin → null
  And accessLostReason(403, {"error":"forbidden"}) → "forbidden"; 403 thân khác, 401, 404 → null

Scenario: AC-14 E2E: member có translator đăng nhập thấy translator
  Given member M có translator; seed issue I_A; chưa đăng nhập
  When tôi đăng nhập "dong-nghiep" / "mat-khau-dong-nghiep-1" qua "/login"
  Then URL là "/"; Inbox hiện và có dòng I_A; "nav-inbox" hiện; "sidebar-user" chứa "dong-nghiep"
  When tôi bấm "sidebar-account"
  Then "account-role" chứa "Thành viên"

Scenario: AC-15 E2E: member không có tool nào
  Given member không tool, đã có phiên trong browser context
  When tôi mở "/"
  Then "no-access-page" hiện (đề xuất: "Tài khoản của bạn chưa được cấp tool nào. Liên hệ admin để được cấp quyền."); URL vẫn là "/"
  And không có "nav-inbox", "nav-backlog", "nav-queue", "nav-status"; không có chuông; không có "sidebar-project"
  And "sidebar-user" chứa "dong-nghiep"; "sidebar-account" và "sidebar-logout" hiện
  When tôi bấm "sidebar-account"
  Then URL là "/account"; "account-page" hiện
  When tôi bấm "sidebar-logout"
  Then URL là "/login"

Scenario: AC-16 E2E: member không có tool mở thẳng URL của translator
  Given member không tool; issue I_A đã tải và dịch
  When tôi lần lượt mở "/issues/I_A", "/backlog", "/queue", "/status", "/onboarding", "/projects/new"
  Then mỗi lần "no-access-page" hiện; URL giữ nguyên (không chuyển "/onboarding", không về "/login")
  And không thấy tiêu đề hay nội dung của I_A ở đâu trên trang

Scenario: AC-17 E2E: quyền bị thu hồi khi trang đang mở
  Given member M có translator; issue I_A; tôi mở "/" thấy dòng I_A
  When harness setAccess("dong-nghiep", [])
  Then trong lần làm mới kế tiếp (≤ 10 giây) "no-access-page" hiện; không còn dòng I_A; không có "nav-inbox"; tôi vẫn đăng nhập ("sidebar-user" chứa "dong-nghiep")

Scenario: AC-18 E2E: được cấp quyền thì thấy sau khi tải lại
  Given member không tool; tôi mở "/" thấy "no-access-page"
  When harness setAccess("dong-nghiep", [{ tool: "translator", projects: ["org:fake/1"] }]) rồi tôi tải lại trang
  Then Inbox hiện; "nav-inbox" hiện; không có "no-access-page"

Scenario: AC-19 E2E: member không gọi được route ghi, chưa đọc của admin không đổi
  Given member M có translator; issue I_A đã dịch và đang chưa đọc (chuông của admin có I_A)
  When trong context của M, page.request POST "/api/issues/I_A/read", "/api/queue/pause", "/api/issues/I_A/translate-now" (JSON)
  Then mỗi lời gọi → 403 và thân {"error":"forbidden"}
  When trong context của admin (browser context khác) tôi mở "/"
  Then chuông vẫn đếm I_A là chưa đọc; hàng đợi không bị tạm dừng

Scenario: AC-20 E2E: member tự làm thiết lập riêng (self)
  Given member M có translator; hai project (org:fake/1 "Fake Project", org:fake/2 "Bảng thứ hai")
  Then page.request PUT "/api/viewing-project" {"project":1} → 200; {"project":2} → 404 project_not_found
  When tôi đổi mật khẩu ở "/account" (hiện tại đúng, mới "mat-khau-moi-dn-12")
  Then "account-password-done" hiện
  When tôi bấm "sidebar-logout" rồi đăng nhập bằng mật khẩu mới
  Then URL là "/"

Scenario: AC-21 E2E đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** chạy xanh; e2e/specs.lock.json chỉ thêm dòng của 030, không đổi dòng nào khác

Scenario: AC-22 Bảng kiểm Windows (thủ công, không chặn merge)
  Given máy thật chạy bản 029 đã có admin
  When bridge-tools.cmd deploy bản 030
  Then deploy OK; log [storage] có migration lên 14; admin đăng nhập thấy đủ Inbox, Backlog, Hàng đợi, Tình trạng; Dịch ngay, tạm dừng hàng đợi, đổi project đang xem, đổi mật khẩu, đăng xuất chạy như trước
  When bridge-tools.cmd rollback rồi deploy lại
  Then cả hai OK; RollbackDbPlan = restore (user_version 14 > 13), cảnh báo mất dữ liệu như ADR-0027
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-3 | unit | `apps/app/src/contexts/identity-access/domain/tool-access.test.ts` (mới) |
| AC-4 | unit (SQLite `:memory:` + file tạm) | test migration hiện có (`apps/app/src/shared/infrastructure/sqlite/`), `apps/app/src/contexts/identity-access/infrastructure/sqlite-user-access-repository.test.ts` (mới) |
| AC-5, AC-6 | unit | `apps/app/src/contexts/identity-access/application/user-access.test.ts` (mới) |
| AC-7, AC-8 | unit | `apps/app/src/server/api-route.test.ts` |
| AC-9, AC-10 | unit (HTTP `app.request`) | `apps/app/src/server/identity/access-gate.test.ts` (mới), `identity-api.test.ts` (sửa toEqual của `GET /api/session`) |
| AC-11 | unit | `apps/app/src/tools/translator/contexts/tracking/application/select-viewing-project.test.ts`, test HTTP translator hiện có, `apps/app/src/server/access.test.ts` (mới) |
| AC-12 | unit | `apps/app/src/test-harness/identity.test.ts` |
| AC-13 | unit (web) | `apps/app/web/src/app/identity/tool-access.test.ts` (mới), `apps/app/web/src/shared/api/session-expiry.test.ts` |
| AC-14 … AC-20 | e2e | `e2e/specs/030-tool-project-permissions.spec.ts` (mới) |
| AC-21 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-22 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm phân quyền (030)" |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Danh mục tool cấp được**, **Tool hệ thống**, **Quyền truy cập tool**, **Project được cấp**, **Quyền của người dùng**, **Phạm vi project**, **Mức truy cập route** (`read`/`self`/`write`), **Thiết lập riêng** (`access: "self"`), **Route chỉ admin** (`adminOnly`), **Cổng phân quyền**, **Trang chưa được cấp quyền**. Sửa **Vai trò** (030: admin = mọi quyền ngầm định, member = theo quyền được cấp).
- Aggregate / invariant: quyền thuộc tài khoản (`UserAccount` + `ToolGrant[]`, ghi thay thế trong một `UnitOfWork`); admin không có hàng quyền, luôn `full`; tool hệ thống và `"app"` không cấp được; tool `scope: "project"` luôn có danh sách project (có thể rỗng); quyết định phân quyền đọc DB mỗi request. Không event mới.
- Port mới: `UserAccessRepository` (Identity); kernel `ProjectScope` (`shared/project-scope.ts`); `ApiRouteMeta` đổi (`access` thêm `self`, `adminOnly`), `ApiGuard` nhận metadata; `registerTranslatorApi` thêm tham số `projectScopeOf`; `SelectViewingProject.select` thêm `scope`.
- Migration: `0014-tool-project-grants.sql`.
- Bounded context: `docs/domain/bounded-contexts/identity-access.md` (thêm mục Phân quyền), `context-map.md` (dòng Identity & Access: phạm vi project tới translator qua `projectScopeOf`).
- ADR: **ADR-0031 (Accepted)** `docs/architecture/adr/0031-tool-project-grants-route-authorization.md` (bổ sung ADR-0017 phần quyền, trả nợ ADR-0029). ADR-0029 thêm dòng hệ quả đã thực hiện khi implement xong.

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-08 bởi orchestrator): https://claude.ai/artifact/WHvUcMuq2NcwyXyJvmJp3p — 7 artboard (no-tools: main/deep link/dark/720px; tool-denied minh hoạ; /account member rộng/hẹp).

### Màn hình
- **`no-access-page`** (cùng mẫu `NotFoundPage`): `PageLayout data-testid="no-access-page"` với `data-reason="no-tools" | "tool"` và `data-tool="<id>"` (luôn có từ 062: đường dẫn đang mở, kể cả `no-tools`); thanh trên để trống (một `h1` duy nhất); trong `PageMessage` (tối đa `--measure`): `h1` `t-title-page`, câu chính `t-body`, dòng phụ `PageMessageMuted`, link `t-ui` màu `--ai` tới `/account`. Không nút gọi API tool, không mục nav nào `aria-current`. Không vẽ loading (guard chờ `GET /api/session` không render gì).
- **Quy tắc biến thể:** `access.tools` rỗng → (a) ở mọi route của tool (kể cả `/`, deep link, URL giữ nguyên); có tool nhưng không có tool của route → (b). Hôm nay danh mục chỉ có translator nên (b) chỉ kiểm bằng unit (hàm chọn copy), không e2e.
- **Sidebar member không có tool:** không chuông, không `sidebar-project`; giữ `nav aria-label="Điều hướng"`, nhãn "Công cụ" và dòng `t-meta` `--ink-muted` "Không có tool" (`sidebar-no-tools`) thay cho `ul` rỗng; khối người dùng 029 ghim đáy. Hẹp < 900px: nhãn "Công cụ" ẩn như cũ, "Không có tool" vẫn hiện; khối người dùng cần `margin-left: auto` **chỉ khi không có chuông** (vd. `.sidebar:not(:has(.bell)) .user` hoặc class).
- **Sidebar admin:** không đổi DOM. Sau implement chạy lại 008 AC-31/32, 048 AC-24 (đổi CSS `.user`).
- **`/account` member:** bố cục 029, `account-role` = "Thành viên", `sidebar-account` `aria-current="page"`.

### Copy chốt
| Chỗ | Copy |
|---|---|
| (a) h1 | Chưa có tool nào |
| (a) câu chính | Tài khoản của bạn chưa được cấp tool nào. Liên hệ admin để được cấp quyền. |
| (b) h1 | Không có quyền truy cập |
| (b) câu chính | Bạn chưa được cấp quyền dùng {tên tool}. Liên hệ admin nếu bạn cần dùng. ({tên tool} = `ToolDefinition.name`) |
| Dòng phụ (a, b) | Khi admin đã cấp quyền, tải lại trang này để thấy tool. |
| Link (a, b) | Mở trang Tài khoản |
| Sidebar nhóm trống | Không có tool |
| `/account` vai trò | Thành viên |

### data-testid
`no-access-page` (trên `main`, có `data-reason`, `data-tool`), `no-access-account`, `sidebar-no-tools`; giữ `app-sidebar`, `sidebar-user`, `sidebar-account`, `sidebar-logout`, `account-page`, `account-role`.

### Quyết định GATE 2 (orchestrator)
Giữ cả 5 khuyến nghị của designer: quy tắc biến thể trên; dòng phụ "tải lại trang" (giải thích AC-18); link "Mở trang Tài khoản"; câu trống "Không có tool" (cố ý khác h1 để `getByText` không trùng); thanh trên trống.

## Ngoài phạm vi
- Lọc dữ liệu đọc của translator theo project được cấp (Inbox, Backlog, tìm kiếm, `GET /api/viewing-project`, trang issue/panel, chuông, bộ đếm, hàng đợi), gắn `adminOnly` cho route đọc của translator, ẩn nút ghi, không đánh dấu đã đọc khi không phải admin, màn trống khi member chưa có project (031).
- UI cấp quyền: khu Quản trị + link mời (058), tạo tài khoản qua link chép quyền (059), màn Thành viên sửa quyền / khoá / nâng hạ admin (033). Log `[auth]` khi đổi quyền (033/059).
- CLI quản trị tài khoản hay cấp quyền: không làm (GATE 4); CLI khôi phục mật khẩu ở 060.
- Kiểm project được cấp có tồn tại (Câu hỏi 4). Vai trò tuỳ biến, nhóm, quyền theo issue (epic: ngoài phạm vi).
- Làm mới quyền trên web khi được cấp thêm mà không tải lại (Câu hỏi 7).
- Mở LAN (032).

## Câu hỏi mở
(Người dùng uỷ quyền cho orchestrator chốt; GATE 1 ngày 2026-12-08: chốt theo khuyến nghị cho cả 11 câu.)
- [x] **1. Ranh giới 030 / 031 về phạm vi project.** **Khuyến nghị:** 030 chỉ làm đường ống `projectScopeOf` và kiểm phía ghi của `PUT /api/viewing-project`; **mọi chỗ đọc** (kể cả `GET /api/viewing-project`, Inbox, Backlog) để 031. Lý do: một quy tắc dễ nhớ (030 = route, 031 = dữ liệu translator), giữ 030 trong cỡ M, không member thật nào tồn tại trước 031. Phương án khác: 030 lọc luôn phần "project đang xem hiệu lực" ở `GET /api/viewing-project`, `/api/issues`, `/api/backlog` (vì 048 đã thu Inbox/Backlog về một project, chỉ cần `resolveViewingProject` nhận phạm vi): nhất quán hơn sớm hơn, nhưng thêm 3 read model và test vào 030.
- [x] **2. Cơ chế route đọc chỉ admin (`adminOnly`).** **Khuyến nghị: thêm cơ chế ở 030** (một trường metadata, một dòng trong bảng quyết định, có test), **chưa gắn** cho route nào; 031 gắn cho `/api/queue`, `/api/status`, `/api/status/summary`, `/api/onboarding` cùng lúc ẩn các màn đó. Phương án khác: để cả cơ chế sang 031 (031 phải đụng lại `createApiRouter` và bảng quyết định).
- [x] **3. Mã lỗi từ chối.** **Khuyến nghị: một mã `403 { "error": "forbidden" }`** cho mọi ca (tool không được cấp, cần admin). Phân biệt không giúp member làm gì khác, và web chỉ cần biết "mất quyền" để đọc lại phiên.
- [x] **4. Project được cấp có kiểm tồn tại không.** **Khuyến nghị: không kiểm ở 030**, lưu id mờ (`TrackedProject.id`) không FK; 058/033 chọn từ danh sách project đang theo dõi nên id luôn đúng lúc cấp; project bị bỏ thì hàng quyền vô hại (031 giao với project đang theo dõi). Kiểm tồn tại cần port Identity → Tracking chỉ có lợi khi có UI nhập tay.
- [x] **5. Admin có mọi quyền ngầm định.** **Khuyến nghị: có** (không hàng quyền; `SetUserAccess` với admin trả `admin_has_full_access`). Giữ mọi e2e xanh, không cần migration chèn quyền. Khi 033 hạ admin thành member, tài khoản bắt đầu với quyền rỗng (033 chốt).
- [x] **6. "Tôi là ai, được gì" ở đâu.** **Khuyến nghị: mở rộng `GET /api/session`** (thêm `access`), không thêm route mới; guard 029 đã đọc và cache route này, đăng nhập/thiết lập trả cùng khối. Phương án khác: `GET /api/me` riêng (thêm một lời gọi mỗi lần tải trang).
- [x] **7. Quyền được cấp thêm khi trang đang mở.** **Khuyến nghị: chỉ có hiệu lực sau khi tải lại trang** (hoặc khi một `403` buộc đọc lại phiên). Thu hồi thì có hiệu lực ngay ở server và web phản ứng ở lần làm mới kế tiếp (AC-17). Đọc lại phiên định kỳ để sau (033 hoặc 052 SSE).
- [x] **8. Member không có tool nào thấy gì.** **Khuyến nghị: shell + trang "Chưa có tool nào"** tại `/` và mọi route của tool, vẫn vào được `/account` và đăng xuất (AC-15). Phương án khác: chuyển thẳng `/account` (member không hiểu vì sao).
- [x] **9. Log khi từ chối.** **Khuyến nghị: không log `403`** (UI cũ của member trước 031 có thể gọi lặp mỗi 3 giây; log thành nhiễu). Log thay đổi quyền ở nơi đổi thật (059, 033).
- [x] **10. Slug.** `030-tool-project-permissions` giữ như orchestrator đề xuất.
- [x] **11. Tách story.** **Khuyến nghị: giữ một story**, làm theo kế hoạch; nếu vượt một ngày thì tách phần web (bước 9: `visibleTools`, guard theo tool, trang chưa được cấp quyền, bắt 403; AC-13 … AC-20) thành `030b` làm ngay sau, trước 058. Server + harness (AC-1 … AC-12) đứng riêng được vì UI admin không đổi.

## Cần kiểm chứng
- TanStack Router (bản đang dùng, 1.170.x): cách biết route đích thuộc tool nào **trước** `beforeLoad` của route con. Hướng 1: `staticData: { tool: "translator" }` trên route của tool và đọc `matches` trong `beforeLoad` của `rootRoute` (kiểm `beforeLoad` của route gốc có nhận `matches` của route con không). Hướng 2: `shared/router` lộ `requireTool(id)` (đăng ký hàm kiểm từ `app/` như `setRootGuard`), mỗi route của translator gọi đầu `beforeLoad`, rồi mới tới guard 022. Cách kiểm: đọc type của gói đã cài, viết test router (`app/router.test.ts`) trước khi làm trang.
- Vẽ trang "chưa được cấp quyền" mà giữ URL: `throw` một lỗi riêng trong `beforeLoad` + `errorComponent`, hay trả cờ trong context để component route thay nội dung. Cách kiểm: thử cả hai trên `/issues/$id` (có panel mask 027) xem URL và lịch sử có đổi không.
- Khoá ngoại ghép (`FOREIGN KEY (user_id, tool) REFERENCES user_tool_grant (user_id, tool)`) với `node:sqlite` + `STRICT`: SQLite hỗ trợ khi cột đích là PRIMARY KEY; kiểm bằng test AC-4.

## Kế hoạch implement
(TDD, mỗi bước một commit; bước nào xong cũng phải `pnpm test` xanh; từ bước 6 chạy `pnpm e2e` xanh không sửa spec cũ.)
1. **Domain Identity:** `contexts/identity-access/domain/tool-access.ts` (`ToolGrant`, `UserAccess`, `GrantableTool`, `accessOf`, `decideRouteAccess`, `projectScopeOf`, `checkToolGrants`) + test (AC-1, AC-2, AC-3). Kernel `shared/project-scope.ts` (`ProjectScope`, `inScope`).
2. **Lưu trữ:** migration `0014-tool-project-grants.sql` + test nâng cấp từ 13; `SqliteUserAccessRepository` + test (AC-4); `/__test__/identity/clear` xoá thêm hai bảng.
3. **Application:** `SetUserAccess`, `ReadUserAccess`, port `user-access-repository.port.ts` + test (AC-5, AC-6).
4. **Router:** `server/tool-catalog.ts` (`APP_TOOL`, `GRANTABLE_TOOLS`, `SYSTEM_TOOLS`); `api-route.ts`: `self`, `adminOnly`, `knownTools`, `ApiGuard` nhận metadata; đổi 3 route sang `self`; cập nhật bảng trong `api-route.test.ts` (AC-7, AC-8).
5. **Cổng phân quyền + "được gì":** mở rộng `session-gate.ts` (hoặc `access-gate.ts` cạnh đó), gắn quyền vào context (`current-user.ts`), `server/access.ts` (`projectScopeOf`); `GET/POST /api/session`, `POST /api/setup` trả `access`; wiring `composition-root.ts` (AC-9, AC-10).
6. **Translator:** `registerTranslatorApi(..., projectScopeOf)`, `SelectViewingProject.select(viewer, seq, scope)` + test (AC-11). Chạy toàn bộ e2e: xanh.
7. **Harness:** `PUT /__test__/identity/access` + `Harness.setAccess` trong `e2e/support/harness.ts`; cập nhật `docs/architecture/testing-harness.md` (AC-12). Chạy toàn bộ e2e: xanh.
8. **Web (sau design):** `SessionDto.access`; `ToolDefinition.system`; `visibleTools` + `toolAccessTarget` + test; Sidebar dùng tool hiển thị (chuông, `sidebarHeader` theo tool hiển thị); guard theo tool + trang chưa được cấp quyền theo mục UI; `session-expiry.ts` bắt `403 forbidden` → đọc lại phiên + `router.invalidate()` (AC-13). Chạy e2e 030 (AC-14 … AC-20) + toàn bộ (AC-21).
9. **Docs:** `apps/app/src/CLAUDE.md` (luật `access: "self"` / `adminOnly` / cổng phân quyền, bảng thư mục), `apps/app/web/CLAUDE.md` (guard theo tool, `visibleTools`, bắt 403, `ToolDefinition.system`), `docs/product/tools/translator/README.md` (route `self`, `projectScopeOf`, ranh giới 031), `docs/operations/README.md` (không có CLI quản trị; cấp quyền qua UI từ 058/059/033), `docs/spikes/diagnose.md` mục "Kiểm phân quyền (030)" (AC-22), epic (sửa "CLI 030" ở GATE 3 thành 060 nếu orchestrator đồng ý), `docs/domain/*` bỏ chữ draft, ADR-0031 → Accepted, ADR-0029 thêm dòng hệ quả, roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-08 | Analyst viết spec draft: 22 AC (13 unit, 7 e2e mới, 1 e2e toàn bộ, 1 thủ công), Cần UI: có (ít). Ranh giới 030/031: 030 = lớp route + phía ghi của route `self`, 031 = mọi chỗ đọc của translator. Phát hiện: `DELETE /api/session` và `PUT /api/account/password` cũng phải thành `self` (không thì member không đăng xuất/đổi mật khẩu được); "bỏ CLI quản trị" không có code để bỏ; admin mọi quyền ngầm định giữ e2e cũ xanh. 11 câu hỏi mở, đều có khuyến nghị. Thêm thuật ngữ vào `ubiquitous-language.md`, mục Phân quyền trong `bounded-contexts/identity-access.md`, dòng `context-map.md`, ADR-0031 Accepted |
| GATE 1 | 2026-12-08 | Orchestrator duyệt thay user (uỷ quyền): chốt 11 câu theo khuyến nghị (030 = lớp route + đường ống `projectScopeOf`, mọi chỗ đọc translator để 031; `adminOnly` có cơ chế, chưa gắn; một mã `403 forbidden`; admin quyền ngầm định; mở rộng `GET /api/session`). Rủi ro 3 chấp nhận: giữa 030 và 031 member có translator đọc được mọi project — chấp nhận vì app chỉ nghe loopback tới 032 và 032 phụ thuộc 031; không phát hành mở LAN trước 031. "CLI 030" trong log GATE 3 của epic là lịch sử, không sửa (CLI khôi phục là 060). Spec → approved |
| 2 Design / GATE 2 | 2026-12-08 | Canvas https://claude.ai/artifact/WHvUcMuq2NcwyXyJvmJp3p (7 artboard). Orchestrator duyệt, giữ 5 khuyến nghị; thêm testid `no-access-account`, `sidebar-no-tools`, `data-reason`/`data-tool` |
| 3 Khoá hành vi / GATE 3 | 2026-12-08 | `e2e/specs/030-tool-project-permissions.spec.ts` 7 test (AC-14→20), đỏ đều ở `PUT /__test__/identity/access` 404 (harness chưa có) → selector UI chưa kiểm chứng; e2e cũ xanh. Orchestrator duyệt + `pnpm e2e:lock`. Nếu implement lộ selector/giả định sai trong test, orchestrator re-lock (user uỷ quyền) và ghi lý do |
| 4 Implement lượt 1 | 2026-12-08 | Bước 1–5 (43c1455…07e308d). User bỏ chờ 30' trước implementer. Quyết định: probe loopback (029 D-11) chỉ miễn khi không có phiên hợp lệ; có cookie hợp lệ thì gắn người dùng và cổng phân quyền xét như route thường (để AC-9 member 403 kể cả `/api/status*`); `createAccessGate` bọc `createSessionGate`; `APP_TOOL` ở domain |
| 4 Implement lượt 2 | 2026-12-08 | Bước 6–9 (7f73884, 161a7b3, 919bfca, f5aa08b). Quyết định: guard theo tool qua `setToolGuard` + ném lỗi trong `beforeLoad` → `defaultErrorComponent` vẽ `NoAccessPage` (URL giữ nguyên); `visibleTools` fail-open khi chưa biết phiên (server vẫn chặn); bắt 403 chỉ `invalidate` khi phiên đổi. Orchestrator sửa README translator: chỉ chặn mở LAN (032) trước 031, 058/059 làm trước được |
| 5 Verify | 2026-12-08 | Orchestrator chạy `pnpm verify`: unit 2279 xanh, lock OK (21 file), e2e 200 passed |
| 6 Review | 2026-12-08 | Reviewer APPROVE, 0 must-fix, 1 should-fix (`adminOnly` bị bỏ qua ở route `tool: "app"`), 4 nit. Orchestrator quyết sửa hết trừ nit ADR (tự làm): 078e28e (adminOnly trước nhánh app; router test duyệt mọi `translatorRoutes`; CLAUDE.md bản đồ; `ON DELETE CASCADE` ở 0014 vì chưa merge). Orchestrator chạy lại `pnpm verify`: unit 2275 xanh (giảm 4 do `it.each` tay → vòng lặp), lock OK, e2e 200 passed |
| 7 Hoàn tất | 2026-12-08 | Spec done, roadmap ✅, ADR-0031 Accepted. Push, chưa tạo PR (quyết định phiên). Chờ user: bảng kiểm Windows AC-22 (`docs/spikes/diagnose.md` mục "Kiểm phân quyền (030)") |
