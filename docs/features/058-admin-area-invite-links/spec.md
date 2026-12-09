# 058 — Khu Quản trị và link mời (tạo, danh sách, dừng mời)

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); khu Quản trị là **tool hệ thống** `admin` đầu tiên (`SYSTEM_TOOLS`, `ToolDefinition.system`); chạm translator chỉ ở chỗ composition root đọc danh sách project đang theo dõi cho bộ chọn project (qua port của Identity, translator không đổi code)
- Context: **Identity & Access** (link mời: model, invariant, bảng `invite_link`, migration `0015`, use case tạo/liệt kê/dừng, port `GrantableProjectCatalog`, `InviteTokens`); HTTP nền tảng `apps/app/src/server/identity/` (route `/api/admin/*` `tool: "admin"`, dựng địa chỉ link mời); `apps/app/src/server/tool-catalog.ts` (`SYSTEM_TOOLS = ["admin"]`); web shell (`app/admin/`: mục "Quản trị" trên sidebar, màn Link mời)
- Cần UI: có (mục "Quản trị" trên sidebar, màn Link mời: form tạo, link vừa tạo + sao chép, danh sách theo trạng thái, dừng mời; mục UI chờ bước design)

> **Nguồn:** dòng 058 của `docs/product/roadmap.md` (replan 2026-12-08): "Khu Quản trị trên sidebar (chỉ admin, ngang translator) + link mời: tạo (tool, project, hạn tuỳ chọn mặc định 7 ngày, có 'không hạn'), danh sách, dừng mời; dùng nhiều lần, không sửa được, không cấp admin". Cỡ M, phụ thuộc 030 (✅). Epic `docs/product/epics/platform.md`: GATE 4 ngày 2026-12-08 mục 2–3, M2 dòng 058/059/033, rủi ro "lộ link mời", "ADR cần viết" mục 2.
>
> **Đã chốt ở epic và 030 (không hỏi lại):** khu Quản trị là mục trên sidebar ngang translator, chỉ admin thấy, tool hệ thống trong registry, không cấp được qua link (GATE 4 mục 2); link chọn tool + project, **dùng nhiều lần, không giới hạn số người**, hạn dùng tuỳ chọn **mặc định 7 ngày**, có "không hạn", **dừng mời** thì không tạo được tài khoản bằng link đó nữa, link **không sửa được**, **không bao giờ cấp admin** (GATE 4 mục 2); quyền trên link là **mẫu** chép vào tài khoản lúc tạo, dừng/hết hạn không ảnh hưởng người đã vào (GATE 4 mục 3, làm ở 059); token entropy cao (epic rủi ro "lộ link"); link hiện bằng địa chỉ LAN từ 032, trước đó là localhost (roadmap 032); quyền mẫu kiểm bằng `checkToolGrants` (030 D-1); route `write` chỉ admin, tool hệ thống chỉ admin ở `decideRouteAccess` (030 D-2); guard theo tool + `NoAccessPage` ở web (030 D-8).

## User story
Là admin chạy Bridge Tools, tôi muốn có khu Quản trị trên sidebar (chỉ tôi thấy) để tạo link mời mang sẵn tool và project (board) đồng nghiệp được xem, có hạn dùng (mặc định 7 ngày, hoặc không hạn), xem danh sách link đang mời / đã dừng / hết hạn và dừng một link bất cứ lúc nào, để khi 059 và 032 xong tôi chỉ cần gửi link là đồng nghiệp tự vào được với đúng quyền, và chặn được ngay nếu link bị lộ.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** 058 chỉ **phía admin** của link mời; 059 là **phía người được mời** (trang `/invite/<token>`, tạo tài khoản, chép quyền); 033 là màn Thành viên. 058 phải chốt **hợp đồng link** (token, lưu trữ, trạng thái, quyền mẫu, địa chỉ) để 059 chỉ đọc và dùng (mục "Hợp đồng cho 059 và 032").
2. **Sau 058 link chưa dùng được** (chưa có trang `/invite/<token>`, 059; chưa mở LAN, 032). Mở link lúc này: người chưa đăng nhập bị guard phiên chuyển `/login`, người đã đăng nhập thấy "Không tìm thấy trang". Chấp nhận: 058 → 059 liền nhau trên đường găng. Màn Link mời ghi một dòng phụ "Người nhận chỉ mở được link khi app mở cho mạng nội bộ" (đề xuất, chốt ở design) để admin không gửi link quá sớm (Câu hỏi 8).
3. **Cột "số người đã vào" (epic M2 dòng 058) chưa có dữ liệu ở 058.** Tài khoản chỉ được tạo qua link từ 059; cột nối tài khoản ↔ link (`user_account.invite_id` hay tương đương) thuộc 059. Làm ở 058 thì cột luôn là 0. Đề xuất dời cột "số người đã vào" sang 059 (059 thêm migration + số trong danh sách) (Câu hỏi 3).
4. **Bộ chọn project cần danh sách project của translator nhưng Identity không được đọc bảng Tracking, và web `tools/admin` không được import `tools/translator`.** Đề xuất: port Identity `GrantableProjectCatalog` (adapter ở composition root bọc `TrackingRepository.listProjects()` theo cấu trúc, cùng mẫu `ServerGitHubLogin` bọc `GitHubGateway`), route nền tảng `GET /api/admin/grantable-tools` trả danh mục tool cấp được kèm project; web khu Quản trị đặt ở `app/admin/` (nền tảng, như `app/identity/`) để lấy tên tool từ registry (D-7, D-9).
5. **Có port danh mục project thì kiểm project tồn tại lúc tạo link được với giá rẻ** (030 Câu hỏi 4 không kiểm vì chưa có nguồn). Đề xuất kiểm: project không đang theo dõi → `project_not_found` (Câu hỏi 5). Không đổi `SetUserAccess` của 030.
6. **Lưu token rõ hay băm (orchestrator hỏi).** Link dùng nhiều lần, sống tới 7 ngày hoặc không hạn: admin sẽ cần gửi lại cho người vào muộn. Băm (như phiên 029) thì link chỉ hiện một lần lúc tạo, mất thì tạo link mới (danh sách đầy link trùng quyền, 033 "vào qua link nào" phân mảnh). Lưu rõ thì ai đọc được `app.db` hay bản sao DB (chỉ ở máy server, ADR-0027) tạo được tài khoản member với quyền của link, nhưng người đó vốn đã đọc được toàn bộ nội dung issue trong cùng file. Đề xuất **lưu rõ**, chỉ trả `url` qua API cho link **đang mời** và chỉ cho admin, không bao giờ vào log (Câu hỏi 1; ADR-0032).
7. **Địa chỉ trong link phải do server dựng, không lấy `window.location.origin`.** Sau 032 admin vẫn mở app bằng `http://localhost:<port>` trên laptop, nhưng link gửi đi phải là địa chỉ LAN. Đề xuất server trả `url` dựng từ hàm `inviteBaseUrl()` do composition root cấp (058: `http://localhost:<port>`, cùng nguồn `baseUrl` của toast); 032 chỉ thay nguồn trong composition root. URL không lưu trong DB, tính lại mỗi lần đọc (AC-11 khoá điều này).
8. **Nút sao chép có bẫy sau 032:** `navigator.clipboard` chỉ có trong secure context; `http://localhost` là secure context nhưng `http://<IP LAN>` thì không. Admin mở app qua địa chỉ LAN sẽ không sao chép bằng API được. Đề xuất: luôn hiện link trong ô chỉ đọc chọn được toàn bộ, nút "Sao chép" dùng `navigator.clipboard` khi có, không có thì chọn sẵn chữ trong ô và báo "Nhấn Ctrl+C để sao chép" (Cần kiểm chứng; chốt ở design).
9. **Sidebar thêm một nhóm cho admin: e2e đã khoá có kiểm cấu trúc sidebar** (008 AC-31 danh sách "Công cụ", AC-32 cửa sổ hẹp ẩn tên tool, 048 AC-24 vị trí ô project so với nhãn "Công cụ", 049 AC-2 thanh ngang hẹp cao < 450px). Đã rà: thêm một tool vào cùng danh sách "Công cụ" không phá các assert hiện có **nếu** design giữ (a) nhãn nhóm tool ẩn ở < 900px như "Issue Translator", (b) thanh ngang ở 720px vẫn thấp hơn 450px khi có thêm mục "Link mời", (c) không thêm chữ "Công cụ" thứ hai. Designer phải kiểm ba điều này; implementer chạy lại 008, 048, 049 sau khi gắn sidebar.
10. **Cỡ: sát trần M.** Server (domain, migration, 3 use case, 2 port, 4 route, log) + web (tool hệ thống mới, màn có form + danh sách + sao chép + xác nhận dừng). Nếu vượt một ngày: tách web (AC-14 … AC-22) thành `058b` ngay sau, server + harness giữ ở 058 (Câu hỏi 10).

## Quyết định thiết kế (chốt ở GATE 1)

### D-1. Link mời (Identity & Access, domain thuần)
- **Link mời** `Invite` (aggregate): `{ id: InviteId, token: InviteToken, grants: readonly ToolGrant[], createdBy: UserId, createdAt, expiresAt: string | null, stoppedAt: string | null, stoppedBy: UserId | null }`.
  - `InviteId`: số nguyên `AUTOINCREMENT` (không dùng lại).
  - **Không có trường vai trò.** Tài khoản tạo qua link luôn là `member` (059). API tạo link từ chối mọi trường lạ (zod `.strict()`), kể cả `role` → `400 invalid_input`.
  - **Không sửa được:** sau khi tạo chỉ có một thay đổi duy nhất là dừng mời (một chiều, một lần). Không có route sửa/xoá.
- **Quyền mẫu** (`Invite.grants`): danh sách `ToolGrant` đã chuẩn hoá. Hàm thuần `checkInviteTemplate(input, catalog, projectsOf)`:
  1. `input` rỗng → `invite_needs_tool`.
  2. `checkToolGrants(input, catalog)` (030) lỗi → trả nguyên mã (`tool_not_grantable` cho `admin`/`app`/tool lạ, `duplicate_tool`, `projects_required`, `projects_not_allowed`, `invalid_project`).
  3. Tool `scope: "project"` có danh sách rỗng → `invite_needs_project` (link không project tạo ra tài khoản không xem được gì).
  4. Project không nằm trong danh mục project cấp được của tool lúc tạo → `project_not_found` (Câu hỏi 5).
  5. Hợp lệ → quyền đã chuẩn hoá (bỏ trùng, sắp xếp như `checkToolGrants`).
- **Hạn dùng**: `expiresInDays ∈ {1, …, 90}` (số nguyên) hoặc `null` (không hạn). `expiresAtOf(createdAt, days)` = `createdAt + days × 24 giờ` (ISO UTC, cộng mili giây, không theo lịch địa phương). UI có lựa chọn 1 / 7 / 30 ngày / Không hạn, **mặc định 7** (Câu hỏi 4).
- **Trạng thái link mời** (tính, không lưu) `inviteStatusAt(invite, now)`: `stoppedAt ≠ null` → `stopped` (đã dừng, ưu tiên kể cả khi cũng đã quá hạn); ngược lại `expiresAt ≠ null && now ≥ expiresAt` → `expired` (hết hạn); còn lại `active` (đang mời). `now` từ `Clock`.
- **Dừng mời** `stopDecision(invite, now)`: chỉ `active` → dừng được; `stopped` hoặc `expired` → `invite_not_active`.

### D-2. Token và địa chỉ link
- **Token link mời**: 32 byte `crypto.randomBytes`, base64url (43 ký tự `A–Z a–z 0–9 - _`), port `InviteTokens.generate()` (adapter `CryptoInviteTokens`; fake trong unit có thể trả chuỗi cố định). Duy nhất (`UNIQUE`; trùng thì `CreateInvite` sinh lại đúng một lần, trùng lần hai thì ném lỗi lưu trữ; xác suất không đáng kể).
- **Lưu rõ** trong `invite_link.token` (Câu hỏi 1). Không bao giờ in vào log, không nằm trong DTO của link không còn `active`.
- **Địa chỉ link mời** = `inviteBaseUrl() + "/invite/" + token`, dựng ở HTTP (`server/identity/`), **không lưu**. `inviteBaseUrl: () => string` là phụ thuộc của `InviteApiDeps`, composition root cấp:
  - nhánh thật: `http://localhost:<port>` (cùng giá trị `baseUrl` của toast);
  - nhánh fake: `http://localhost:<PORT|4317>`.
  - 032 chỉ thay hàm này (đọc địa chỉ LAN từ cấu hình), không đổi domain, DB, route, web.
- Đường dẫn `/invite/<token>` được giữ chỗ cho 059 (058 không đăng ký route web hay API nào cho nó).

### D-3. Migration `0015-invite-links.sql`
```sql
-- 058 (ADR-0032): link mời. Quyền mẫu bất biến, lưu JSON đã chuẩn hoá bằng checkInviteTemplate.
-- Token lưu rõ (admin sao chép lại được khi link đang mời). Thời gian ISO UTC từ Clock.
CREATE TABLE invite_link (
  id INTEGER PRIMARY KEY AUTOINCREMENT,                      -- InviteId, không dùng lại
  token TEXT NOT NULL UNIQUE,                                -- 32 byte base64url
  grants TEXT NOT NULL,                                      -- JSON [{ "tool": "translator", "projects": ["org:fake/1"] }]
  created_by INTEGER NOT NULL REFERENCES user_account (id),
  created_at TEXT NOT NULL,
  expires_at TEXT,                                           -- NULL = không hạn
  stopped_at TEXT,                                           -- NULL = chưa dừng
  stopped_by INTEGER REFERENCES user_account (id),
  CHECK ((stopped_at IS NULL) = (stopped_by IS NULL))
) STRICT;
```
- Quyền mẫu lưu JSON thay vì hai bảng như 0014: bất biến, luôn đọc cả khối, không truy vấn theo project (ADR-0032 mục Các lựa chọn). Repository tự kiểm dạng JSON khi đọc (mảng `{ tool, projects? }` đúng kiểu, không qua danh mục hiện hành); JSON hỏng → ném (lỗi lưu trữ, không phải ca nghiệp vụ).
- `clearAllTables` tự quét. `POST /__test__/identity/clear` xoá `invite_link` **trước** `user_account` (khoá ngoại).
- Rollback về bản 030: `user_version 15 > 14` → `RollbackDbPlan = restore` (ADR-0027), mất link mời đã tạo (chấp nhận).

### D-4. Use case và port (Identity)
- Port `InviteRepository`: `add(invite): InviteId` (trong `UnitOfWork`); `findById(id)`; `list(): Invite[]` (mới nhất trước: `created_at` giảm, rồi `id` giảm); `markStopped(id, at, by)`. (`findByToken` để 059 thêm.)
- Port `InviteTokens.generate(): string`.
- Port `GrantableProjectCatalog.projectsOf(tool): readonly GrantableProject[]`: `GrantableProject { id: ProjectRef, title: string | null, ref: string }` (`ref` = `owner/number`, vd. `fake/1`). Translator: project **đang theo dõi** theo `seq`. Tool `scope: "none"`: `[]`. Adapter `createGrantableProjectCatalog({ translator: { listProjects() } })` ở `server/identity/` (cấu trúc, không import tool), composition root truyền `TrackingRepository`.
- `CreateInvite.create(createdBy: UserId, input: { tools: ToolGrantInput[], expiresInDays: number | null })` (một `UnitOfWork`): `checkInviteTemplate` lỗi → mã tương ứng, không ghi; hợp lệ → sinh token, `createdAt` = `Clock`, ghi; trả `{ invite }`. Không event.
- `StopInvite.stop(id, by: UserId)` (một `UnitOfWork`): không có → `invite_not_found`; `stopDecision` từ chối → `invite_not_active`, không ghi; được → `stoppedAt` = `Clock`, `stoppedBy` = `by`.
- `ListInvites.list()` → `InviteView[]`: mỗi link kèm `status` tại `Clock.now()`, username người tạo, và từng project kèm `title`/`ref`/`tracked` (tra `GrantableProjectCatalog` hiện hành; project không còn theo dõi → `tracked: false`, `title: null`, `ref` suy từ id nếu dạng `org:<owner>/<number>`, không thì nguyên id).
- `ListGrantableTools.list()` → danh mục tool cấp được (`GRANTABLE_TOOLS`, thứ tự danh mục) kèm `projectsOf(tool)`.

### D-5. HTTP (`server/identity/invite-api.ts`, `registerInviteApi(api, deps)`, tool hệ thống `admin`)
| Route | Meta | Thân / trả |
|---|---|---|
| `GET /api/admin/grantable-tools` | `{ tool: "admin", access: "read" }` | `200 { tools: [{ tool, scope, projects: [{ id, title, ref }] }] }` (`projects` có khi `scope: "project"`) |
| `GET /api/admin/invites` | `{ tool: "admin", access: "read" }` | `200 { invites: InviteDto[] }` |
| `POST /api/admin/invites` | `{ tool: "admin", access: "write" }` | Thân `{ tools: [{ tool, projects? }], expiresInDays: number \| null }` (strict). `201 { invite: InviteDto }`; `400 { error }` với `invalid_input` (zod, kể cả trường lạ như `role`, `expiresInDays` ngoài 1–90 hay không nguyên), `invite_needs_tool`, `invite_needs_project`, `project_not_found`, mã của `checkToolGrants` |
| `POST /api/admin/invites/:id/stop` | `{ tool: "admin", access: "write" }` | Thân `{}`. `200 { invite: InviteDto }`; `404 invite_not_found` (cả id không phải số); `409 invite_not_active` |

```json
InviteDto = {
  "id": 3,
  "status": "active" | "stopped" | "expired",
  "url": "http://localhost:4317/invite/<43 ký tự>" | null,   // chỉ khi status = active
  "tools": [{ "tool": "translator", "projects": [{ "id": "org:fake/1", "title": "Fake Project", "ref": "fake/1", "tracked": true }] }],
  "createdAt": "2026-12-10T01:00:00.000Z", "createdBy": "fake-user",
  "expiresAt": "2026-12-17T01:00:00.000Z" | null,
  "stoppedAt": null | "…"
}
```
- Không có `PUT`/`PATCH`/`DELETE` dưới `/api/admin/invites*` (không sửa được): gọi → `404 not_found` như mọi `/api/*` không khớp.
- Phân quyền: `admin` là tool hệ thống nên `decideRouteAccess` đã từ chối member ở mọi mức (030 D-2) → `403 forbidden`; thứ tự `401` → `403` → `415` giữ nguyên.
- `server/tool-catalog.ts`: `SYSTEM_TOOLS = ["admin"]`. `GET /api/session` không đổi (tool hệ thống không liệt kê; web suy từ `role`).
- Log `[auth]` (`auth-line.ts`): `[auth] INVITE_CREATED invite=<id> by=<userId> tools=<id,…> projects=<số> expires=<ISO|never>`; `[auth] INVITE_STOPPED invite=<id> by=<userId>`. Không token, không URL, không id project (Câu hỏi 9).

### D-6. Hợp đồng cho 059 và 032
- 059 tra link bằng **token chính xác** (`InviteRepository.findByToken`, cột `UNIQUE`), dùng `inviteStatusAt` (D-1) để từ chối `stopped`/`expired`/không có (một thông báo "không còn hiệu lực"), tạo tài khoản `member` rồi gọi `SetUserAccess.set(userId, invite.grants)` (030) trong cùng `UnitOfWork`; quyền mẫu đã qua `checkInviteTemplate` lúc tạo, `SetUserAccess` vẫn kiểm lại theo danh mục hiện hành. Project của link đã thôi theo dõi được chép nguyên (vô hại, 031 giao với project đang theo dõi). 059 thêm nối tài khoản ↔ link và cột "số người đã vào" (Câu hỏi 3).
- `/invite/<token>` là route công khai của 059 (web + API); 032 thêm nó vào nhóm qua allowlist `Host`.
- 032 thay `inviteBaseUrl` trong composition root (D-2). Không gì khác của 058 phụ thuộc host.

### D-7. Danh mục project cấp được tới khu Quản trị
- Chỉ đọc, qua `GrantableProjectCatalog` (D-4). Admin thấy project **đang theo dõi** của translator (giống danh sách `/projects` của 048), nhãn = `title ?? ref`, phụ = `ref`.
- Chưa có project nào đang theo dõi → translator vẫn có trong danh mục với `projects: []`; web báo không tạo được link cho translator (copy ở design) và nút tạo bị vô hiệu.

### D-8. Harness (không sửa `e2e/specs/**`)
- Không thêm endpoint: e2e tạo link qua UI hoặc `page.request` (`POST /api/admin/invites` với cookie admin mặc định), đổi giờ server bằng `harness.setClock`, project bằng `harness.setProjects`.
- `POST /__test__/identity/clear` xoá thêm `invite_link` (trước `user_account`); `/__test__/reset` xoá qua `clearAllTables`. Cập nhật bảng trong `docs/architecture/testing-harness.md`.

### D-9. Web
- Khu Quản trị ở `apps/app/web/src/app/admin/` (nền tảng, như `app/identity/`; lấy tên tool từ `app/tool-registry.ts`): `tool.ts` (`adminTool: ToolDefinition = { id: "admin", name: "Quản trị", system: true, nav: [{ label: "Link mời", to: "/admin/invites", testId: "nav-admin-invites", activeOn: ["/admin/invites"] }] }`), `routes.ts` (mọi route gọi `requireTool("admin", context)` đầu `beforeLoad`; `/admin` chuyển `/admin/invites`), `invites/` (trang, hook, `api.ts`, logic thuần + test).
- `app/tool-registry.ts`: `[translatorTool, adminTool]` (Quản trị dưới translator trong nhóm "Công cụ"; vị trí cuối cùng chốt ở design).
- Query key `["admin", "invites"]`, `["admin", "grantable-tools"]`. Tạo / dừng: `useMutation` → `invalidateQueries(["admin","invites"])`. Danh sách không cần poll (đổi trạng thái do chính admin, hết hạn hiện khi tải lại hay khi mutation xong; Câu hỏi 7).
- Member (có hay không có tool) mở `/admin` hoặc `/admin/invites` → `no-access-page` (biến thể theo quy tắc 030: không tool → `no-tools`; có translator → `tool`, `data-tool="admin"`, câu "Bạn chưa được cấp quyền dùng Quản trị."). Server trả `403` cho mọi `/api/admin/*`.

## E2E đã khoá: vì sao không phải sửa
- `decideRouteAccess` đã từ chối tool hệ thống với member (030 AC-1 dùng chính tên `admin`); thêm `admin` vào `SYSTEM_TOOLS` không đổi quyết định nào của route cũ.
- `GET /api/session` không đổi (tool hệ thống không vào `access.tools`).
- Sidebar admin có thêm một tool trong danh sách "Công cụ": điều kiện ở Phản biện 9 (designer giữ). 030 AC-15/16: member không thấy tool hệ thống (`visibleTools`), sidebar member không đổi.
- Không route cũ nào đổi URL, mức, thứ tự; `api-route.test.ts` chỉ thêm 4 dòng.
- Migration 0015 chỉ thêm bảng.

Nếu một spec cũ đỏ vì lý do không lường trước thì implementer dừng và báo, không sửa spec.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` (đã có cookie phiên), project `org:fake/1` ("Fake Project", `fake/1`). Hai project: `harness.setProjects` với `org:fake/1` "Fake Project" và `org:fake/2` "Bảng thứ hai". Giờ server T0 = `2026-12-10T01:00:00Z` (`harness.setClock`). "Member M có translator" và "member không tool" như dữ liệu chung của spec 030. Copy trong AC e2e là tạm (chốt ở mục UI sau design); `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Quyền mẫu của link mời (domain, thuần)
  Given danh mục [{ id: "translator", scope: "project" }, { id: "x-none", scope: "none" }]
  And projectsOf("translator") = ["org:fake/1", "org:fake/2"], projectsOf("x-none") = []
  Then checkInviteTemplate([]) → invite_needs_tool
  And [{translator, ["org:fake/2","org:fake/1","org:fake/1"]}] → hợp lệ, projects ["org:fake/1","org:fake/2"]
  And [{translator, []}] → invite_needs_project; [{translator}] → projects_required
  And [{translator, ["org:fake/9"]}] → project_not_found
  And [{admin, []}], [{app, []}], [{khong-co, []}] → tool_not_grantable
  And hai mục translator → duplicate_tool; [{x-none, ["p"]}] → projects_not_allowed; [{x-none}] → hợp lệ (projects null)

Scenario: AC-2 Hạn dùng, trạng thái, dừng mời (domain, thuần)
  Then expiresAtOf("2026-12-10T01:00:00.000Z", 7) = "2026-12-17T01:00:00.000Z"; expiresAtOf(…, null) = null
  And inviteStatusAt với expiresAt 2026-12-17T01:00:00.000Z: lúc 2026-12-17T00:59:59.999Z → active; lúc 2026-12-17T01:00:00.000Z → expired
  And expiresAt null, chưa dừng, lúc năm 2099 → active
  And stoppedAt có giá trị → stopped, kể cả khi đã quá expiresAt
  And stopDecision(active) → dừng được; stopDecision(stopped) và stopDecision(expired) → invite_not_active

Scenario: AC-3 Migration 0015 và repository (SQLite :memory: và file)
  Given DB ở phiên bản 14 có tài khoản, phiên, quyền
  When chạy migration
  Then có bảng invite_link, không hàng nào; dữ liệu cũ không đổi; user_version = 15
  And thêm hàng có created_by không tồn tại → lỗi khoá ngoại; hai hàng cùng token → lỗi UNIQUE
  And stopped_at có giá trị mà stopped_by NULL → lỗi CHECK
  And add rồi findById trả đúng grants, expiresAt (kể cả null); list trả mới nhất trước
  And markStopped ghi stopped_at, stopped_by; clearAllTables xoá invite_link

Scenario: AC-4 CreateInvite (application, SQLite :memory:)
  Given admin A (id 1), đồng hồ T0, InviteTokens giả trả "tok-1", danh mục project translator ["org:fake/1"]
  When create(1, { tools: [{translator, ["org:fake/1"]}], expiresInDays: 7 })
  Then ok; invite có token "tok-1", createdBy 1, createdAt T0, expiresAt T0 + 7 ngày, stoppedAt null
  When create(1, { …, expiresInDays: null })
  Then expiresAt null
  And mỗi lỗi của checkInviteTemplate → đúng mã, không hàng nào được ghi

Scenario: AC-5 StopInvite (application)
  Given link L1 đang mời, L2 đã dừng, L3 có expiresAt T0 + 1 ngày, đồng hồ T0 + 2 ngày
  Then stop(L1, 1) → ok, stoppedAt = giờ đồng hồ, stoppedBy 1
  And stop(L2, 1) → invite_not_active, stoppedAt cũ giữ nguyên
  And stop(L3, 1) → invite_not_active, không ghi
  And stop(999, 1) → invite_not_found

Scenario: AC-6 ListInvites và ListGrantableTools (application)
  Given ba link tạo lần lượt lúc T0, T0+1 phút, T0+2 phút; link giữa có project "org:fake/2" đã thôi theo dõi
  Then list() trả theo thứ tự mới nhất trước, mỗi link có status tại Clock, createdBy = username người tạo
  And project "org:fake/1" có title "Fake Project", ref "fake/1", tracked true; "org:fake/2" có tracked false, title null, ref "fake/2"
  And ListGrantableTools.list() = [{ tool: "translator", scope: "project", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }] }]
  And không có project nào đang theo dõi → translator với projects []

Scenario: AC-7 Danh mục tool và bảng route
  Then SYSTEM_TOOLS = ["admin"]; KNOWN_TOOLS chứa "admin"; GRANTABLE_TOOLS không đổi
  And bảng route trong api-route.test.ts chỉ thêm: GET /api/admin/grantable-tools {admin, read}, GET /api/admin/invites {admin, read}, POST /api/admin/invites {admin, write}, POST /api/admin/invites/:id/stop {admin, write}
  And không route nào dưới /api/admin/invites dùng PUT, PATCH, DELETE; mọi route khác không đổi

Scenario: AC-8 API link mời của admin (HTTP, app.request)
  Given cookie admin, đồng hồ T0, inviteBaseUrl() = "http://localhost:4317"
  When POST /api/admin/invites {"tools":[{"tool":"translator","projects":["org:fake/1"]}],"expiresInDays":7}
  Then 201; invite.status "active"; invite.url khớp ^http://localhost:4317/invite/[A-Za-z0-9_-]{43}$; expiresAt = T0 + 7 ngày; createdBy "fake-user"
  And thêm "role":"admin" vào thân → 400 invalid_input, không hàng nào được ghi
  And expiresInDays 0, 91, 1.5, "7" hoặc thiếu trường → 400 invalid_input
  And tools [] → 400 invite_needs_tool; projects [] → 400 invite_needs_project; project "org:fake/9" → 400 project_not_found; tool "admin" → 400 tool_not_grantable
  And hai link tạo liên tiếp với cùng thân → hai token khác nhau
  When POST /api/admin/invites/<id>/stop {} 
  Then 200, invite.status "stopped", invite.url null
  And gọi lại → 409 invite_not_active; id 999 hoặc "abc" → 404 invite_not_found
  And GET /api/admin/invites → link mới nhất trước; link đã dừng và hết hạn có url null
  And PUT, PATCH, DELETE /api/admin/invites/<id> → 404 not_found

Scenario: AC-9 Phân quyền khu Quản trị (HTTP)
  Given member MT có translator, member MN không tool, mỗi người một phiên
  Then với MT và MN: cả bốn route /api/admin/* → 403 {"error":"forbidden"}, handler không chạy, không hàng nào được ghi
  And không cookie → 401 unauthenticated
  And MT gọi POST /api/admin/invites thiếu Content-Type JSON → 403 (phân quyền trước 415); admin thiếu Content-Type → 415
  And GET /api/session của admin không đổi so với 030 (access.tools không có "admin")

Scenario: AC-10 API danh mục tool cấp được (HTTP)
  Given hai project đang theo dõi org:fake/1 "Fake Project", org:fake/2 "Bảng thứ hai"
  Then GET /api/admin/grantable-tools với cookie admin → {"tools":[{"tool":"translator","scope":"project","projects":[{"id":"org:fake/1","title":"Fake Project","ref":"fake/1"},{"id":"org:fake/2","title":"Bảng thứ hai","ref":"fake/2"}]}]}

Scenario: AC-11 Địa chỉ link do server dựng, không lưu (HTTP)
  Given link L đang mời tạo khi inviteBaseUrl() = "http://localhost:4317"
  When inviteBaseUrl đổi thành "http://192.168.1.20:4317" (giả lập 032)
  Then GET /api/admin/invites trả url của L bắt đầu "http://192.168.1.20:4317/invite/" với cùng token
  And không hàng nào của invite_link chứa "http" (URL không lưu)

Scenario: AC-12 Log [auth] của link mời
  Then tạo link ghi đúng một dòng khớp "[auth] INVITE_CREATED invite=<id> by=1 tools=translator projects=1 expires=2026-12-17T01:00:00.000Z"; không hạn → "expires=never"
  And dừng ghi "[auth] INVITE_STOPPED invite=<id> by=1"
  And không dòng nào chứa token, "/invite/", hay id project; lỗi 400/403/404/409 không ghi dòng nào

Scenario: AC-13 Harness dọn link mời
  Then POST /__test__/identity/clear khi có link mời → 200, không còn hàng invite_link, không lỗi khoá ngoại
  And /__test__/reset → không còn link mời nào

Scenario: AC-14 Web: logic thuần màn Link mời
  Then expiryOptions = [1, 7, 30, null] và giá trị mặc định 7
  And createInviteBody(translator chọn ["org:fake/2","org:fake/1"], 7) = {"tools":[{"tool":"translator","projects":["org:fake/2","org:fake/1"]}],"expiresInDays":7}
  And canCreate: không chọn project nào → false; danh mục projects [] → false
  And nhãn trạng thái: active → "Đang mời", stopped → "Đã dừng", expired → "Hết hạn" (copy tạm)
  And chỉ link active có hành động sao chép và dừng
  And visibleTools([translator, admin(system)], member có translator) → [translator]; admin → [translator, admin]

Scenario: AC-15 E2E: admin thấy khu Quản trị, danh sách trống
  When tôi mở "/"
  Then sidebar có "nav-admin-invites" (nhãn "Link mời") trong nhóm "Quản trị"
  When tôi bấm "nav-admin-invites"
  Then URL là "/admin/invites"; "admin-invites-page" hiện; "nav-admin-invites" có aria-current="page"; "invite-list-empty" hiện
  When tôi mở "/admin"
  Then URL là "/admin/invites"

Scenario: AC-16 E2E: tạo link mặc định 7 ngày và sao chép
  Given hai project; giờ server T0; trình duyệt cố định giờ T0
  When tôi mở "/admin/invites"
  Then lựa chọn hạn dùng mặc định là 7 ngày ("invite-expiry" có giá trị "7")
  And nút "invite-create" bị vô hiệu khi chưa chọn project
  When tôi chọn project "Bảng thứ hai" rồi bấm "invite-create"
  Then "invite-created" hiện; "invite-created-url" chứa text khớp ^http://localhost:4317/invite/[A-Za-z0-9_-]{43}$
  When tôi bấm "invite-created-copy"
  Then "invite-copied" hiện (đề xuất "Đã sao chép")
  And "invite-row" đầu tiên có data-status="active", chứa "Đang mời", "Bảng thứ hai", không chứa "Fake Project", và có hạn dùng ngày 17/12

Scenario: AC-17 E2E: tạo link không hạn
  Given một project
  When tôi chọn "Không hạn" ở "invite-expiry", chọn "Fake Project", bấm "invite-create"
  Then "invite-row" đầu tiên có data-status="active" và chứa "Không hạn"

Scenario: AC-18 E2E: chưa có project nào đang theo dõi
  Given harness.setProjects([]) (không project nào)
  When tôi mở "/admin/invites"
  Then "invite-no-projects" hiện; "invite-create" bị vô hiệu

Scenario: AC-19 E2E: sao chép lại và dừng mời
  Given đã tạo link L (qua page.request POST /api/admin/invites) với "Fake Project", 7 ngày
  When tôi mở "/admin/invites"
  Then hàng của L có "invite-row-copy" và "invite-row-stop"; không có nút hay ô nào để sửa tool, project, hạn dùng
  When tôi bấm "invite-row-stop" rồi xác nhận "invite-stop-confirm"
  Then hàng của L có data-status="stopped", chứa "Đã dừng"; không còn "invite-row-copy", "invite-row-stop"; không hiện URL của L
  When tôi tải lại trang
  Then hàng của L vẫn data-status="stopped"
  And page.request GET /api/admin/invites trả L với url null

Scenario: AC-20 E2E: link hết hạn
  Given giờ server T0; đã tạo link L với 1 ngày
  When harness.setClock(T0 + 1 ngày) rồi tôi mở "/admin/invites"
  Then hàng của L có data-status="expired", chứa "Hết hạn"; không có "invite-row-copy", "invite-row-stop"

Scenario: AC-21 E2E: member không thấy và không vào được khu Quản trị
  Given member M có translator, đã có phiên trong browser context
  When tôi mở "/"
  Then không có "nav-admin-invites"; không có chữ "Quản trị" trong sidebar
  When tôi mở "/admin/invites"
  Then "no-access-page" hiện với data-reason="tool", data-tool="admin"; URL vẫn là "/admin/invites"
  And page.request GET "/api/admin/invites" và POST "/api/admin/invites" (JSON hợp lệ) → 403 {"error":"forbidden"}
  Given member không tool
  When tôi mở "/admin/invites"
  Then "no-access-page" hiện với data-reason="no-tools"

Scenario: AC-22 E2E: cửa sổ hẹp
  Given cửa sổ 720×900
  When tôi mở "/admin/invites"
  Then "nav-admin-invites" hiện; "app-sidebar" cao dưới 450px; form tạo và danh sách dùng được (không tràn ngang trang)

Scenario: AC-23 E2E đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** chạy xanh; e2e/specs.lock.json chỉ thêm dòng của 058, không đổi dòng nào khác

Scenario: AC-24 Bảng kiểm Windows (thủ công, không chặn merge)
  Given máy thật chạy bản 030 đã có admin và ít nhất một project
  When bridge-tools.cmd deploy bản 058
  Then deploy OK; log [storage] có migration lên 15; admin thấy "Quản trị" → "Link mời"; tạo link 7 ngày, sao chép được (dán vào Notepad ra http://localhost:<port>/invite/…); dừng link; app.log có INVITE_CREATED, INVITE_STOPPED không có token
  When bridge-tools.cmd rollback rồi deploy lại
  Then cả hai OK; RollbackDbPlan = restore (user_version 15 > 14), cảnh báo mất dữ liệu như ADR-0027
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit | `apps/app/src/contexts/identity-access/domain/invite.test.ts` (mới) |
| AC-3 | unit (SQLite `:memory:` + file tạm) | test migration hiện có (`apps/app/src/shared/infrastructure/sqlite/`), `apps/app/src/contexts/identity-access/infrastructure/sqlite-invite-repository.test.ts` (mới) |
| AC-4, AC-5, AC-6 | unit | `apps/app/src/contexts/identity-access/application/invites.test.ts` (mới) |
| AC-7 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/server/tool-catalog.test.ts` (mới nếu cần) |
| AC-8 … AC-12 | unit (HTTP `app.request`) | `apps/app/src/server/identity/invite-api.test.ts` (mới), `apps/app/src/server/identity/auth-line.test.ts` |
| AC-13 | unit | `apps/app/src/test-harness/identity.test.ts` |
| AC-14 | unit (web) | `apps/app/web/src/app/admin/invites/*.test.ts` (mới), `apps/app/web/src/app/identity/tool-access.test.ts` |
| AC-15 … AC-22 | e2e | `e2e/specs/058-admin-area-invite-links.spec.ts` (mới) |
| AC-23 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-24 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm link mời (058)" |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Khu Quản trị**, **Link mời**, **Token link mời**, **Địa chỉ link mời**, **Quyền mẫu**, **Hạn dùng link mời**, **Trạng thái link mời** (`active`/`stopped`/`expired`), **Dừng mời**, **Danh mục project cấp được**. Sửa **Tool hệ thống** (058: `admin`).
- Aggregate / invariant: `Invite` bất biến trừ dừng mời một chiều; không có vai trò; quyền mẫu ≥ 1 tool, tool `scope: "project"` ≥ 1 project đang theo dõi lúc tạo; trạng thái tính từ `Clock`, `stopped` ưu tiên `expired`; chỉ `active` dừng được; token 32 byte duy nhất, không vào log; URL không lưu. Không event mới.
- Port mới: `InviteRepository`, `InviteTokens`, `GrantableProjectCatalog` (Identity); `InviteApiDeps.inviteBaseUrl` (HTTP).
- Migration: `0015-invite-links.sql`.
- Bounded context: `docs/domain/bounded-contexts/identity-access.md` (mục Link mời, đã thêm draft), `context-map.md` (dòng Identity & Access: đọc project đang theo dõi qua `GrantableProjectCatalog`, đã thêm).
- ADR: **ADR-0032 (Accepted)** `docs/architecture/adr/0032-invite-links-admin-area.md` (token lưu rõ, quyền mẫu JSON, địa chỉ do server dựng, khu Quản trị là tool hệ thống `admin` ở `app/admin/`; bổ sung ADR-0017, ADR-0028 phần tool hệ thống).

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-08 bởi orchestrator): https://claude.ai/artifact/RgATi3f23dowbfESoRwvWq — 10 artboard (Main, Empty, StopConfirm, NoProjects, Loading, LoadErrors, CreateError-Fallback, Narrow 720px, Dark, Member-NoAccess).

### Bố cục
- **Sidebar admin:** "Quản trị" (icon `IconShield`, `li data-tool="admin"`) là mục thứ hai trong danh sách "Công cụ", cùng cấp "Issue Translator"; mục con "Link mời" (`IconLink`, `nav-admin-invites`, `aria-current="page"` ở `/admin/invites`). Không thêm nhãn nhóm, không có chữ "Công cụ" thứ hai; `ul.sub` có `aria-labelledby` trỏ tên tool. Dưới 900px: tên tool ẩn như cũ; `.list` xếp ngang (`flex-direction: row; flex-wrap: wrap`) + vạch `--border-subtle` giữa hai tool. Chạy lại 008 AC-31/32, 048 AC-24, 049 AC-2.
- **Trang `/admin/invites`** (`admin-invites-page` trên `main`): `PageLayout`, `TopbarTitle` h1 "Link mời"; cột tối đa 880px, khối cách `--space-8`. Trên cùng Notice default `invite-lan-hint` (copy để trong một hằng, 032 xoá).
- **"Tạo link mời"** (h2, `invite-form`, tối đa `--measure`): `fieldset` `invite-tool` (`data-tool="translator"`) với checkbox mỗi project (`invite-project-option`, `data-project-id`; nhãn `title ?? ref`, phụ `ref`); tool project-scoped được tính khi có ≥ 1 project; `select` `invite-expiry` (1 / 7 chọn sẵn `value="7"` / 30 / Không hạn `value="none"`); nút primary `invite-create` (vô hiệu + câu nhắc qua `aria-describedby`); dòng `t-meta` quy tắc.
- **Khối vừa tạo** `invite-created`: nền `--surface-1`; `input readonly` mono `invite-created-url` + nút secondary `invite-created-copy`; phản hồi `role="status"`: `invite-copied` "Đã sao chép" (`--status-ok`), dự phòng không có `navigator.clipboard`: chọn sẵn ô (viền `--ai`, nền `--ai-soft`) + `invite-copy-hint`. **Không dùng `execCommand`.** E2E đọc URL bằng `toHaveValue`.
- **"Link đã tạo"** `invite-list` (một `ul`, thứ tự server mới nhất trước, không chia nhóm); `invite-list-empty`. Hàng `invite-row` (`data-status`, `data-invite-id`): grid 96px | 1fr | auto; nhãn trạng thái (Đang mời `--status-ok`/`--status-ok-bg`; Đã dừng, Hết hạn `--status-paused`/`--surface-2`); dòng chính "Issue Translator ·" + project; meta; hàng đang mời có `invite-row-url` (mono, cắt "…"), `invite-row-copy` (secondary), `invite-row-stop` (ghost, `aria-expanded`, `aria-controls`), phản hồi `invite-row-copied` / `invite-row-copy-hint`, lỗi `invite-row-error`. Xác nhận tại hàng theo mẫu `queue-confirm` 006b: vùng `invite-stop` (`role="group"`), nút primary `invite-stop-confirm`, `invite-stop-cancel`. 720px: hàng một cột.
- **State:** `invite-form-loading` / `invite-list-loading`; `invite-form-error` + `invite-form-retry`, `invite-list-error` + `invite-list-retry` (độc lập); `invite-no-projects` (nút tạo vô hiệu); `invite-create-error`.
- **Member:** `no-access-page` mẫu 030 biến thể (b), `data-reason="tool"`, `data-tool="admin"`.

### Copy chốt
| Chỗ | Copy |
|---|---|
| Sidebar | Quản trị / Link mời |
| h1 | Link mời |
| `invite-lan-hint` | Người nhận chỉ mở được link khi app mở cho mạng nội bộ. Hiện app chỉ nhận kết nối từ chính máy này, nên chưa gửi link cho đồng nghiệp được. |
| h2 | Tạo link mời / Link đã tạo |
| Gợi ý project | Chọn project người nhận được xem. |
| Hạn dùng | Hạn dùng: 1 ngày / 7 ngày / 30 ngày / Không hạn |
| Nút tạo / chờ / vô hiệu | Tạo link mời / Đang tạo… / Chọn ít nhất một project để tạo link. |
| Quy tắc | Link dùng được nhiều lần: ai có link đều tạo được tài khoản thành viên với quyền trên, tới khi bạn dừng mời hoặc link hết hạn. Link không bao giờ cấp quyền admin và không sửa được sau khi tạo. |
| Khối vừa tạo | Đã tạo link mời · nhãn ẩn ô: Link mời vừa tạo · nút: Sao chép · Link này cũng nằm trong danh sách bên dưới, sao chép lại được khi còn đang mời. |
| Sao chép | Đã sao chép / dự phòng: Đã chọn sẵn link. Nhấn Ctrl+C để sao chép. |
| Trạng thái | Đang mời / Đã dừng / Hết hạn |
| Meta hàng | Tạo lúc {formatTime} bởi {username} · Hết hạn lúc {formatTime} \| Không hạn \| Đã dừng lúc {formatTime} |
| Project thôi theo dõi | {ref} (đã thôi theo dõi) |
| Nút hàng | Sao chép link / Dừng mời |
| Xác nhận dừng | Dừng link mời này? · Sau khi dừng, không ai tạo được tài khoản bằng link này nữa. Không bật lại được: muốn mời tiếp thì tạo link mới. Người đã vào bằng link vẫn giữ tài khoản và quyền. · Dừng mời / Huỷ |
| Lỗi dừng / 409 | Không dừng được, hãy thử lại. / Link này đã không còn hiệu lực. Danh sách đã được tải lại. |
| Lỗi tạo | `project_not_found`: Có project vừa thôi được theo dõi. Danh sách project đã được tải lại, hãy chọn lại rồi tạo link. · khác: Không tạo được link mời, hãy thử lại. |
| Không có project | Chưa có project nào đang theo dõi · Link mời của Issue Translator cần ít nhất một project. Thêm project ở Issue Translator rồi quay lại đây. · Mở Issue Translator (`/`) |
| Đang tải | Đang tải danh sách project… / Đang tải link mời… |
| Lỗi tải | Không tải được danh sách project — Chưa tạo được link mời lúc này. Kiểm tra app còn chạy rồi thử lại. / Không tải được danh sách link mời — Kiểm tra app còn chạy rồi thử lại. · Thử lại |
| Danh sách trống | Chưa có link mời nào. — Link bạn tạo sẽ hiện ở đây, kèm trạng thái và nút dừng mời. |
| Member | Bạn chưa được cấp quyền dùng Quản trị. Liên hệ admin nếu bạn cần dùng. |

### Quyết định GATE 2 (orchestrator)
Giữ mọi đề xuất của designer: `input readonly` (e2e dùng `toHaveValue`), không checkbox bật/tắt tool, một `ul` có nhãn trạng thái, các phần thêm ngoài AC (URL rút gọn ở hàng, phản hồi sao chép ở hàng, câu nhắc trong khối vừa tạo, link "Mở Issue Translator", câu "người đã vào vẫn giữ tài khoản", lỗi 409), không `execCommand`, sidebar hẹp xếp ngang, nút xác nhận primary, icon mới `IconShield`/`IconLink` (+ `IconCopy` nếu chưa có), copy dòng nhắc gom vào một hằng.

## Ngoài phạm vi
- Trang `/invite/<token>`, tạo tài khoản qua link, chép quyền, giới hạn tốc độ tạo tài khoản, nối tài khoản ↔ link, cột "số người đã vào" (059; Câu hỏi 3).
- Màn Thành viên, sửa quyền từng người, khoá, nhiều admin (033).
- Địa chỉ LAN trong link, allowlist `Host` cho `/invite/*` (032).
- Sửa link, xoá link, bật lại link đã dừng, ghi chú/nhãn cho link (Câu hỏi 6), giới hạn số người mỗi link (GATE 4: không giới hạn).
- Admin duyệt tài khoản qua link, báo admin khi có người vào, khoá mọi tài khoản của một link (dưới đường cắt của epic).
- Dọn link hết hạn/đã dừng khỏi danh sách (giữ để 033 truy vết).

## Câu hỏi mở
(Người dùng giao toàn quyền cho orchestrator; mỗi câu kèm khuyến nghị.)
- [x] **1. Lưu token rõ hay băm.** **Khuyến nghị: lưu rõ**, admin sao chép lại được từ danh sách khi link đang mời; API chỉ trả `url` cho link `active`, chỉ admin; không vào log. Lý do: link dùng nhiều lần, sống dài, cần gửi lại cho người vào muộn; người đọc được `app.db` (chỉ trên máy server) vốn đã đọc được mọi nội dung issue; hệ quả tệ nhất là tạo được tài khoản member với quyền của link, đã có dừng mời + khoá tài khoản (033). Phương án khác: chỉ lưu `sha256` như phiên, link hiện **một lần** lúc tạo, mất thì tạo link mới (an toàn hơn khi lộ bản sao DB; danh sách đầy link trùng quyền, bỏ AC-19 phần sao chép lại).
- [x] **2. Khu Quản trị là tool hệ thống `admin` hay route `tool: "app"` + `adminOnly`.** **Khuyến nghị: tool hệ thống `admin`** (`SYSTEM_TOOLS`, `ToolDefinition.system`), đúng quyết định GATE 4 và 030 đã dựng sẵn (`decideRouteAccess` từ chối tool hệ thống ở mọi mức, kể cả `write`); route ghi dùng `write` bình thường. `app` + `adminOnly` không dùng được cho ghi (030: `adminOnly` chỉ đi với `read`).
- [x] **3. Cột "số người đã vào".** **Khuyến nghị: dời sang 059** (cùng nối tài khoản ↔ link). Ở 058 luôn là 0.
- [x] **4. Lựa chọn hạn dùng.** **Khuyến nghị: 1 / 7 (mặc định) / 30 ngày / Không hạn** trên UI; API nhận số nguyên 1–90 hoặc `null` (bắt buộc có trường). Phương án khác: ô nhập số ngày tự do (thêm kiểm, ít khi cần).
- [x] **5. Kiểm project tồn tại khi tạo link.** **Khuyến nghị: có**, project phải đang theo dõi lúc tạo (`project_not_found`), qua port `GrantableProjectCatalog` vốn đã cần cho bộ chọn. Không áp lại cho `SetUserAccess` (030 giữ nguyên).
- [x] **6. Ghi chú/nhãn cho link** (vd. "Nhóm QA") để phân biệt link vì không sửa được. **Khuyến nghị: không làm ở 058** (story không yêu cầu; tool + project + ngày tạo đủ phân biệt hôm nay). Thêm cột sau là migration nhỏ.
- [x] **7. Danh sách có tự làm mới không.** **Khuyến nghị: không poll**; mọi thay đổi trạng thái đến từ chính admin (mutation làm mới) hoặc từ hết hạn (hiện khi tải lại/mutation kế tiếp). 059 có thể thêm làm mới khi có cột số người vào.
- [x] **8. Dòng nhắc "link chỉ mở được khi app mở cho mạng nội bộ" trước 032.** **Khuyến nghị: có**, một dòng phụ cố định trên màn (bỏ ở 032). Phương án khác: ẩn cả khu Quản trị tới 032 (mất khả năng kiểm 058 trên máy thật).
- [x] **9. Nội dung log `[auth]`.** **Khuyến nghị:** `INVITE_CREATED invite=<id> by=<userId> tools=<ids> projects=<số> expires=<ISO|never>`, `INVITE_STOPPED invite=<id> by=<userId>`; không token, URL, id project (tên repo/org là dữ liệu công ty, log chỉ cần đủ truy vết).
- [x] **10. Tách story.** **Khuyến nghị: giữ một story**; vượt một ngày thì tách phần web (AC-14 … AC-22) thành `058b` làm ngay sau, server + harness (AC-1 … AC-13) đứng riêng.
- [x] **11. Slug.** `058-admin-area-invite-links` (giữ như orchestrator đề xuất).

## Cần kiểm chứng
- `navigator.clipboard.writeText` trong Playwright Chromium: cần `context.grantPermissions(["clipboard-read","clipboard-write"])` hay không với `http://localhost` (secure context); e2e AC-16 chỉ kiểm phản hồi `invite-copied`, nếu cần đọc clipboard thì cấp quyền trong spec. Phương án dự phòng khi không có `navigator.clipboard` (HTTP LAN sau 032): thử `document.execCommand("copy")` (đã cũ nhưng còn chạy) hay chỉ chọn sẵn chữ + hướng dẫn Ctrl+C. Cách kiểm: mở `http://<IP>:4317` trong Chrome/Edge trên máy khác (sau 032) hoặc dùng `--unsafely-treat-insecure-origin-as-secure` để so sánh.
- TanStack Router: route `/admin` chỉ `redirect` sang `/admin/invites` trong `beforeLoad` sau `requireTool("admin")` (để member thấy `no-access-page` ngay tại `/admin` chứ không bị chuyển). Cách kiểm: test router trong `app/router.test.ts`.
- `zod` `.strict()` trên object lồng (`tools[]`) để chặn trường lạ ở cả hai cấp. Cách kiểm: test HTTP AC-8.

## Kế hoạch implement
(TDD, mỗi bước một commit; bước nào xong cũng phải `pnpm test` xanh; từ bước 5 chạy `pnpm e2e` xanh không sửa spec cũ.)
1. **Domain Identity:** `contexts/identity-access/domain/invite.ts` (`Invite`, `InviteId`, `checkInviteTemplate`, `expiresAtOf`, `inviteStatusAt`, `stopDecision`, `GrantableProject`) + test (AC-1, AC-2).
2. **Lưu trữ:** migration `0015-invite-links.sql` + test nâng cấp từ 14; `SqliteInviteRepository` + test (AC-3); `CryptoInviteTokens`; `/__test__/identity/clear` xoá `invite_link` trước `user_account` (AC-13).
3. **Application:** port `invite-repository.port.ts`, `invite-tokens.port.ts`, `grantable-project-catalog.port.ts`; `CreateInvite`, `StopInvite`, `ListInvites`, `ListGrantableTools` + test (AC-4, AC-5, AC-6).
4. **Router + HTTP:** `SYSTEM_TOOLS = ["admin"]`; `server/identity/invite-api.ts` (`registerInviteApi`, DTO, `inviteBaseUrl`), `createGrantableProjectCatalog`, `authLine.inviteCreated/inviteStopped`; gọi trong `server/app.ts`; wiring `composition-root.ts` (thật + fake, `inviteBaseUrl` cùng nguồn `baseUrl` của toast); cập nhật bảng `api-route.test.ts` (AC-7 … AC-12).
5. **Harness/docs harness:** cập nhật `docs/architecture/testing-harness.md`. Chạy toàn bộ e2e: xanh.
6. **Web (sau design):** `app/admin/{tool.ts,routes.ts,invites/}`; `tool-registry.ts` thêm `adminTool`; nối route trong `app/router.tsx`; logic thuần + test (AC-14); trang theo mục UI. Chạy e2e 058 (AC-15 … AC-22) + toàn bộ (AC-23), đặc biệt 008 AC-31/32, 048 AC-24, 049.
7. **Docs:** `apps/app/src/CLAUDE.md` (bản đồ: `server/identity/invite-api.ts`, `SYSTEM_TOOLS`), `apps/app/web/CLAUDE.md` (`app/admin/`, tool hệ thống), `docs/operations/README.md` (tạo/dừng link mời, rủi ro lộ link, link chưa dùng được trước 059/032), `docs/spikes/diagnose.md` mục "Kiểm link mời (058)" (AC-24), `docs/domain/*` bỏ chữ draft, ADR-0032 → Accepted, ADR-0017/0028 thêm dòng "tool hệ thống `admin` (058)", roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-08 | Analyst viết spec draft: 24 AC (14 unit, 8 e2e mới, 1 e2e toàn bộ, 1 thủ công), Cần UI: có. Chốt đề xuất hợp đồng link cho 059/032: token 32 byte lưu rõ (chỉ trả URL khi `active`), trạng thái tính từ `Clock` (`stopped` ưu tiên `expired`), quyền mẫu JSON bất biến kiểm bằng `checkToolGrants` + ≥1 project đang theo dõi, URL do server dựng từ `inviteBaseUrl()` (032 chỉ thay nguồn). Phát hiện: "số người đã vào" chưa có dữ liệu trước 059; bộ chọn project cần port `GrantableProjectCatalog`; clipboard không chạy trên HTTP LAN; ràng buộc sidebar từ e2e đã khoá. 11 câu hỏi mở, đều có khuyến nghị. Thêm thuật ngữ vào `ubiquitous-language.md`, mục Link mời trong `bounded-contexts/identity-access.md`, dòng `context-map.md`, ADR-0032 Proposed |
| GATE 1 | 2026-12-08 | Orchestrator duyệt thay user (uỷ quyền): chốt 11 câu theo khuyến nghị (token lưu rõ — ai đọc được `app.db` đã ở trên máy server, ghi rủi ro vào README vận hành; tool hệ thống `admin`; "số người đã vào" dời 059; hạn 1/7/30/Không hạn, API 1–90|null; kiểm project tồn tại; không nhãn; không poll; có dòng nhắc trước 032). Thêm (rủi ro 4): UI luôn hiện link trong ô chỉ đọc cạnh nút Sao chép; khi `navigator.clipboard` không có (HTTP qua IP LAN sau 032) thì bấm Sao chép sẽ chọn sẵn nội dung ô và hiện hướng dẫn Ctrl+C. Spec → approved |
| 2 Design / GATE 2 | 2026-12-08 | Canvas https://claude.ai/artifact/RgATi3f23dowbfESoRwvWq (10 artboard). Orchestrator duyệt, giữ mọi đề xuất; thêm testid ở mục UI |
| 3 Khoá hành vi / GATE 3 | 2026-12-08 | `e2e/specs/058-admin-area-invite-links.spec.ts` 8 test (AC-15→22) đỏ vì thiếu tính năng (sidebar/trang/API chưa có); e2e cũ 200 passed. Selector `invite-row*`, `invite-stop-confirm`, `invite-project-option`, `value="none"`, định dạng `17/12` chưa kiểm chứng. Orchestrator duyệt + `pnpm e2e:lock` |
| 4 Implement lượt 1 | 2026-12-08 | Bước 1–5 (da83a91…85f5397). Orchestrator chạy lại typecheck + test xanh. Quyết định: `invalid_expiry` phòng thủ ở application (HTTP trả `invalid_input` qua zod); nhánh thật dùng chung `baseUrl` cho toast và link mời |
| 4 Implement lượt 2 | 2026-12-09 | Bước 6–7 (22140d0, 920dcdc, 1e13541). Orchestrator chấp nhận: `HarnessProjects.reset()` (chỉ fake) đặt tên "Fake Project" cho `org:fake/1` theo dữ liệu chung ghi trong spec để AC-17 chạy mà không re-lock; sửa `app.test.ts` 009 AC-23 theo. Ghi nhận: 2 commit giữa có unit đỏ, đã xanh ở 1e13541 |
| 5 Verify | 2026-12-09 | Orchestrator chạy `pnpm verify`: unit 2318 xanh, lock OK (22 file), e2e 208 passed |
| 6 Review | 2026-12-09 | Reviewer APPROVE, 0 must-fix, 2 should-fix (ghi lệch harness reset; tên tool viết cứng ở màn Link mời), 4 nit. Sửa hết: e9fba5d, 7765f28, 5bb8811 (tên tool từ registry, form theo danh mục, sinh lại token 1 lần, `createdBy` null → "?", bỏ `IconCopy`). Orchestrator chạy lại `pnpm verify`: unit 2320 xanh, lock OK, e2e 208 passed |
| 7 Hoàn tất | 2026-12-09 | Spec done, roadmap ✅, ADR-0032 Accepted. Push, chưa tạo PR. Chờ user: bảng kiểm Windows AC-24 (`docs/spikes/diagnose.md` mục "Kiểm link mời (058)"). Cho 032: xoá `LAN_HINT`/`invite-lan-hint`, đổi `baseUrl` dùng chung toast + link mời |
