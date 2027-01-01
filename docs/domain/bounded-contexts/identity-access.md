# Bounded Context: Identity & Access (029)

Vị trí: `contexts/identity-access/{domain,application,infrastructure}` (dưới `apps/app/src`, tạo ở 029) (context **nền tảng**, mọi tool dùng; ADR-0028). HTTP: `server/identity/` (dưới `apps/app/src`, tạo ở 029). Quyết định: ADR-0030 (Proposed). Spec: `docs/features/029-accounts-login-sessions/spec.md`.

Mục đích: trả lời "ai đang gọi app" (xác thực, 029) và "được làm gì" ở mức route (phân quyền theo vai trò, tool, project, 030, ADR-0031 Accepted, spec `docs/features/030-tool-project-permissions/spec.md`). Lọc dữ liệu translator theo project được cấp là 031 (đã làm); link mời 058 (phía admin, ADR-0032 Accepted, spec `docs/features/058-admin-area-invite-links/spec.md`) / 059 (tạo tài khoản qua link); màn Thành viên 033 (spec `docs/features/033-admin-members/spec.md`, draft); khôi phục mật khẩu 060 (ADR-0033, spec `docs/features/060-cli-password-recovery/spec.md`).

## Model
- `UserAccount` (aggregate): `{ id: UserId, username, usernameKey, role: "admin" | "member", passwordHash, createdAt, passwordChangedAt, lastLoginAt | null }`.
  - `UserId`: số nguyên. Người xem (ADR-0029) của tài khoản: `viewerIdOf(id) = "user:<id>"`.
  - `Username` (VO, `parseUsername`): username GitHub tự khai; 1–39 ký tự `A–Z a–z 0–9 - _`, không bắt đầu/kết thúc bằng `-`/`_`, không `--`; `usernameKey` = chữ thường. Không dùng để phân quyền (GATE 4).
  - Mật khẩu: chính sách `checkPasswordPolicy` (10–128 code point sau NFC, khác username); chỉ lưu chuỗi băm scrypt tự mô tả.
- `Session`: `{ tokenHash, userId, createdAt, expiresAt }`. Token chỉ có ở cookie và trong bộ nhớ lúc tạo; DB giữ `sha256(token)`. Hạn tuyệt đối 30 ngày.
- **Trạng thái xác thực của app**: `setup_required` (0 tài khoản) | `ready`.
- `LoginThrottle` (trong bộ nhớ, không phải aggregate): đếm lần sai theo (username đã gõ chữ thường, địa chỉ client); hàm quyết định thuần.

## Invariant
- `usernameKey` duy nhất.
- Thiết lập admin lần đầu xảy ra **đúng một lần** (kiểm "0 tài khoản" và thêm trong cùng `UnitOfWork`) và **chỉ từ máy server** (socket loopback, không theo header).
- Đã có tài khoản thì đăng nhập không kiểm địa chỉ.
- Phiên hợp lệ ⇔ có hàng với `tokenHash` khớp và `now < expiresAt` (`Clock`). Đọc phiên không ghi.
- Đổi mật khẩu thu hồi mọi phiên của tài khoản (kể cả phiên hiện tại), cấp phiên mới cho request đang đổi.
- Khi bị giới hạn, không kiểm mật khẩu (kể cả đúng); thông báo sai không phân biệt "không có username" và "sai mật khẩu".
- Không log mật khẩu, token, cookie, hash, username đã gõ khi thất bại.

## Event
- `FirstAdminCreated { userId, viewerId, occurredAt }` (kiểu ở `shared/events/identity-events.ts` (dưới `apps/app/src`, tạo ở 029)), phát trong transaction của `SetUpFirstAdmin`. Người nghe: Tracking (translator) `AdoptLocalViewingProject` đổi lựa chọn project đang xem của người xem `local` sang `viewerId` (ADR-0029, 048).
- (103, ADR-0048) `AccountCreated { userId, viewerId, role, occurredAt }` (cùng file kiểu), phát trong transaction của mọi use case tạo tài khoản (`SetUpFirstAdmin` cùng `FirstAdminCreated`, `SignUpWithInvite`) và route harness tạo tài khoản; admin mặc định của harness không phát. Người nghe: Tracking (translator) `StartViewerReadState` ghi mốc đọc của người xem mới.

## Use case
- `SetUpFirstAdmin.setUp(username, password)` → `{ user, sessionToken }` | `already_set_up` | lỗi chính sách. Kiểm "máy server" ở tầng HTTP.
- `LogIn.logIn(username, password, clientAddress)` → `{ user, sessionToken }` | `invalid_credentials` | `too_many_attempts(retryAfterSec)` | `setup_required`.
- `ResolveSession.resolve(token)` → người dùng hiện tại | `null`.
- `LogOut.logOut(tokenHash)`.
- `ChangePassword.change(currentUser, currentPassword, newPassword, clientAddress)` → `{ sessionToken, revoked }` | `wrong_current_password` | `password_unchanged` | `too_many_attempts` | lỗi chính sách.
- `AuthState.current()` → `setup_required` | `ready` (+ số tài khoản cho log khởi động).

## Ports
- `UserAccountRepository`, `SessionRepository` (SQLite, bảng `user_account`, `user_session`, migration `0013`).
- `PasswordHasher` (adapter `ScryptPasswordHasher`, `node:crypto`), `SessionTokens` (sinh token, băm sha256).
- `ServerGitHubLogin.currentLogin(): Promise<string | null>`: login `gh` trên server để gợi ý username khi thiết lập; adapter ở composition root bọc `GitHubGateway.checkAccess()` của translator (context nền tảng không import tool). Lỗi → `null`.
- `Clock`, `UnitOfWork`, `DomainEventPublisher` (`shared/ports`).

## HTTP (nền tảng, `server/identity/`)
- Cổng phiên cho `/api/*` (route không khai `public`), gắn người dùng hiện tại vào request; `currentViewer(c)` = `viewerIdOf(userId)`.
- Route: `GET|POST|DELETE /api/session`, `GET|POST /api/setup`, `PUT /api/account/password`; `GET /api/health` công khai mang `build`.
- Ngoại lệ probe vận hành: `GET /api/status/summary`, `GET /api/status` không cần phiên khi socket loopback (ADR-0030 mục 9, tạm thời). (030) Chỉ miễn khi **không có phiên hợp lệ**: có cookie hợp lệ thì gắn người dùng và cổng phân quyền xét như route thường (member không tool nhận `403`).

## Phân quyền (030, ADR-0031 Accepted)

### Model
- `GrantableTool { id, scope: "project" | "none" }`: danh mục tool cấp được, nền tảng khai (`server/tool-catalog.ts` dưới `apps/app/src`, tạo ở 030), truyền vào use case như dữ liệu. Tool hệ thống (`SYSTEM_TOOLS`) và `"app"` không cấp được.
- `ToolGrant { tool, projects: ProjectRef[] | null }`: quyền truy cập tool của member; `projects` (project được cấp, chuỗi mờ, translator = `TrackedProject.id`) bắt buộc khi `scope: "project"` (có thể rỗng), `null` khi `scope: "none"`.
- `UserAccess = { kind: "full" } | { kind: "granted", tools: ToolGrant[] }`; `accessOf(role, grants)`: admin → `full`.
- `ProjectScope` (kernel, `shared/project-scope.ts` dưới `apps/app/src`, tạo ở 030): `all` | `only(projectIds)`; `projectScopeOf(access, tool)` → phạm vi hoặc `null` khi tool không được cấp.
- `decideRouteAccess(access, route)` (thuần) → `allow` | `forbidden`, bảng quyết định ở spec 030 D-2.

### Invariant
- Admin không có hàng quyền nào và luôn `full`; `SetUserAccess` với admin → `admin_has_full_access`.
- Quyền ghi bằng thay thế toàn bộ trong một `UnitOfWork` (không cộng dồn, không ghi nửa chừng); tool phải thuộc danh mục, không trùng tool; project bỏ trùng, 1–200 ký tự.
- Quyền và vai trò đọc lại từ DB mỗi request: thu hồi có hiệu lực ở request kế tiếp, không cần thu hồi phiên.
- Route `write` và route `adminOnly` chỉ admin; route `scoped` (116) cho admin và member có quyền tool; route `self` cho mọi người có quyền tool (route `app`: mọi người đã đăng nhập); member không có tool thì mọi route của tool đó bị từ chối, kể cả `read`.
- (061) Hàng đợi và Tình trạng của translator là vận hành, chỉ admin: `GET /api/queue`, `GET /api/status`, `GET /api/status/summary` là `adminOnly`; ngoại lệ probe vận hành chỉ còn tác dụng khi không có phiên hợp lệ. Web ẩn mục sidebar và chặn URL bằng **trang chỉ admin**.
- (031) Thêm `GET /api/unread` (chuông chỉ admin; 103 bỏ, chuông của mọi người có translator) và `GET /api/onboarding` (guard 022 chỉ admin; member không qua guard này) vào route `adminOnly`; `/onboarding`, `/projects/new` là trang chỉ admin (118: member vào được `/projects/new` khi admin đã khai ít nhất một owner cho phép). Lọc dữ liệu đọc theo phạm vi project nằm ở read model của translator (`tracking.md`), không ở cổng phân quyền.
- Không kiểm project được cấp có tồn tại (không đọc bảng của Tracking).
- (118, ADR-0055) **Cấp board cho người thêm:** `GrantProjectToAdder.handle({ userId, tool, projectId })`, gọi từ handler `ProjectAdded` (event của Tracking) lắp ở composition root, trong transaction của `AddProject`: member có quyền tool → thêm **một** hàng `user_project_grant` (đã có → không làm gì); admin, tài khoản không có, member không có quyền tool → không làm gì. Đây là đường ghi quyền **cộng thêm** đầu tiên; `SetUserAccess`/`SetMemberAccess`/link mời vẫn thay toàn bộ (màn Thành viên mở trước khi member thêm board có thể ghi đè bỏ quyền này: "ghi sau thắng"). Context không import `tools/`.
- (120a, ADR-0056) **Thu hồi board đã gỡ:** `RevokeRemovedProject.handle({ tool, projectId })`, gọi từ handler `ProjectRemoved` (event của Tracking) lắp ở composition root (`wireProjectRemovedRevoke`), trong transaction của `RemoveProject`: xoá mọi hàng `user_project_grant` của board (`UserAccessRepository.removeProjectGrants`) và bỏ board khỏi quyền mẫu của mọi link mời (`InviteRepository.removeProjectFromTemplates`; link giữ trạng thái, token; quyền mẫu còn `projects: []` vẫn hợp lệ). Đây là thay đổi thứ hai của link mời sau khi tạo (ADR-0032 chỉ có "dừng mời"). Thay "project bị bỏ để lại hàng quyền vô hại" (ADR-0031) cho board gỡ từ UI; board bỏ qua `config.json` vẫn để lại hàng quyền. `RevokeRemovedProject.handle` trả `{ grants, invites }` (số hàng quyền đã xoá, số link mời đã đổi) cho dòng log `[projects] REMOVE`. Port đọc `ProjectAudience` (Tracking) lắp ở composition root (`translatorProjectAudienceOf`) trên use case chỉ đọc `ReadProjectAudience` (`audienceOf(tool, projectIds)`: member vai trò `member` có hàng quyền project của tool, kể cả khoá, và số link mời `active` có project trong quyền mẫu; `usernamesOf(userIds)`: tên đăng nhập, id không còn thì vắng).
- (119, ADR-0057) **Tự cấp quyền xem:** `GrantProjectToAdder` được gọi thêm từ handler `ProjectSelfGranted` (event của Tracking) lắp ở composition root (`wireProjectSelfGrantedGrant`), trong transaction của `SelfGrantProject`: cùng hành vi 118 (member có quyền tool → thêm một hàng `user_project_grant`; đã có hoặc không có tool → không làm gì). Không port mới, không cột mới: bảng quyền không phân biệt quyền tự cấp với quyền admin cấp (lịch sử tự cấp ở Tracking, bảng `project_self_grant`). Bật "board hạn chế" không thu hồi gì; màn Thành viên vẫn thay toàn bộ quyền ("ghi sau thắng" có thể bỏ quyền tự cấp).
- (116, ADR-0053) Mức `scoped`: ghi dữ liệu dùng chung **trong phạm vi project được cấp** của tool; `decideRouteAccess` cho admin và member có quyền tool qua (member không tool → `forbidden`; route tool `app` không bao giờ `scoped`). Cổng không kiểm phạm vi: handler bắt buộc kiểm bằng `projectScopeOf` (ngoài phạm vi = trả như "không tồn tại" của route đó: 404, riêng `open-by-url` của member 409 `issue_not_on_board`). Router chỉ nhận `scoped` cho tool trong `SCOPED_TOOLS` (`server/tool-catalog.ts`: tool cấp được `scope: "project"`, hôm nay `translator`), không `GET`, không `adminOnly`/`public`. Route đầu tiên: `POST /api/issues/:id/translate-now` (Dịch ngay của member); (117) thêm `POST /api/issues/open-by-url`, `POST /api/issues/:id/load` (mở issue bằng URL, Tải nội dung của member); translator nhận người gọi + luật key qua tham số `requesterOf` (`currentRequester` ở `server/viewer.ts`: admin → `app`, member → `requester`), không import context này. (116) Tên tài khoản của người yêu cầu job tới read model Hàng đợi của translator qua port `AccountNames` của tool, composition root cài bằng kho tài khoản (`translatorAccountNamesOf`).

### Use case
- `SetUserAccess.set(userId, grants)` → ok | `user_not_found` | `admin_has_full_access` | `tool_not_grantable` | `duplicate_tool` | `projects_required` | `projects_not_allowed` | `invalid_project`. Người gọi: harness (030), link mời (059), màn Thành viên (033).
- `ReadUserAccess.of(currentUser)` → `UserAccess` (cổng phân quyền, `GET /api/session`).

### Ports
- `UserAccessRepository` (SQLite, bảng `user_tool_grant`, `user_project_grant`, migration `0014`): `grantsOf(userId)`, `replaceGrants(userId, grants, at)` (220: tool đã có giữ `granted_at` cũ, tool mới lấy `at`; thu hồi rồi cấp lại là ngày mới); (118) `addProjectGrant(userId, tool, projectId)` → `added` | `exists` | `no_tool`; (224) `toolGrantDates()` (phần chỉ đọc `ToolGrantDates`): mọi quyền tool kèm lần được cấp gần nhất, cho danh bạ của Số đo vận hành.

### HTTP
- Cổng phân quyền: cùng guard với cổng phiên; có phiên → `decideRouteAccess` → `403 { error: "forbidden" }`; gắn quyền vào context để `projectScopeOf(c)` đọc. Thứ tự: `401` → `403` → `415` → handler.
- `GET /api/session` (`authenticated`) thêm `access.tools`; `POST /api/session`, `POST /api/setup` trả cùng khối.
- Route `self`: `DELETE /api/session`, `PUT /api/account/password`, `PUT /api/viewing-project` (translator, kiểm project thuộc phạm vi khi ghi).
- Translator nhận phạm vi qua tham số `projectScopeOf` của `registerTranslatorApi` (không import context này).

## Link mời (058, ADR-0032)

### Model
- `Invite` (aggregate, bảng `invite_link`, migration `0015`): `{ id: InviteId, token, grants: ToolGrant[], createdBy: UserId, createdAt, expiresAt | null, stoppedAt | null, stoppedBy | null }`. Không có vai trò.
- **Quyền mẫu** `grants`: `checkInviteTemplate(input, catalog, projectsOf)` = `checkToolGrants` + `invite_needs_tool` (rỗng) + `invite_needs_project` (tool theo project mà không project nào) + `project_not_found` (project không đang theo dõi lúc tạo). Lưu JSON đã chuẩn hoá.
- **Hạn dùng**: `expiresInDays` 1–90 hoặc `null`; `expiresAtOf(createdAt, days)`.
- **Trạng thái** `inviteStatusAt(invite, now)`: `stopped` (ưu tiên) | `expired` (`now ≥ expiresAt`) | `active`. `stopDecision`: chỉ `active` dừng được.
- **Token** 32 byte base64url, `UNIQUE`, lưu rõ. **Địa chỉ link mời** dựng ở HTTP từ `inviteBaseUrl()`, không lưu. (032, ADR-0038) `inviteBaseUrl()` = **địa chỉ chia sẻ** của `AppAddresses` (composition root): `localhost` ở chế độ mạng `loopback`, host LAN đầu tiên ở chế độ `lan`. Identity không biết chế độ mạng; máy server vẫn là socket loopback (`/setup`, ngoại lệ probe không đổi khi mở LAN).

### Invariant
- Link không sửa được; thay đổi duy nhất là dừng mời, một chiều, một lần, chỉ khi `active`.
- Link không bao giờ cấp admin: không có trường vai trò; API tạo từ chối trường lạ (`invalid_input`); tài khoản tạo qua link luôn là `member` (059).
- Quyền mẫu có ít nhất một tool; tool theo project có ít nhất một project đang theo dõi lúc tạo.
- Token và URL không bao giờ vào log; API chỉ trả URL cho admin và chỉ khi link `active`.
- Dừng hay hết hạn không ảnh hưởng tài khoản đã tạo qua link (quyền là mẫu, GATE 4).

### Use case
- `CreateInvite.create(createdBy, { tools, expiresInDays })` → `{ invite }` | `invite_needs_tool` | `invite_needs_project` | `project_not_found` | mã của `checkToolGrants`.
- `StopInvite.stop(id, by)` → ok | `invite_not_found` | `invite_not_active`.
- `ListInvites.list()` → mới nhất trước, kèm trạng thái tại `Clock`, username người tạo, project kèm tên/`tracked`.
- `ListGrantableTools.list()` → danh mục tool cấp được kèm project chọn được.
- 059: tra link bằng token, tạo tài khoản `member`, chép quyền mẫu (mục "Tạo tài khoản qua link mời" bên dưới).

### Ports
- `InviteRepository` (SQLite, `invite_link`): `add`, `findById`, `list`, `markStopped`; 059 thêm `findByToken`, `recordSignup`, `signupCounts` (bảng `invite_signup`).
- `InviteTokens.generate()` (adapter `node:crypto`).
- `GrantableProjectCatalog.projectsOf(tool)`: project chọn được của tool; adapter ở `server/identity/` bọc nguồn đọc của tool theo cấu trúc (translator: `TrackingRepository.listProjects()`, project đang theo dõi), lắp ở composition root như `ServerGitHubLogin`.

### HTTP (tool hệ thống `admin`)
- `GET /api/admin/grantable-tools`, `GET /api/admin/invites` (`read`); `POST /api/admin/invites`, `POST /api/admin/invites/:id/stop` (`write`). Member → `403 forbidden` (tool hệ thống, 030). Không có route sửa/xoá.
- Log `[auth] INVITE_CREATED invite=… by=… tools=… projects=<số> expires=<ISO|never>`, `[auth] INVITE_STOPPED invite=… by=…`.

## Tạo tài khoản qua link mời (059, ADR-0034 Proposed)
Spec: `docs/features/059-invite-signup/spec.md`.

### Model
- **Link nguồn** (bảng `invite_signup`, migration `0017`): `{ userId (PK), inviteId, createdAt }`, tài khoản được tạo qua link mời nào; tối đa một link nguồn mỗi tài khoản. Không có hàng = admin đầu tiên hoặc tài khoản tạo bằng harness. 033 đọc để hiện "vào qua link nào".
- **Số người đã vào** của một link = số hàng `invite_signup` của link (`signupCounts`), trả trong DTO link mời (`joinedCount`).
- `signupDecision(invite | null, now)` (thuần): `active` → ok; ngược lại `invite_unavailable` với `reason` `unknown` | `stopped` | `expired` (lý do chỉ vào log).
- **Giới hạn tạo tài khoản** `SignupThrottle` (trong bộ nhớ): 10 lần gửi form / 15 phút / địa chỉ client, tính cả lần thành công; dùng chung hàm quyết định đã tham số hoá với `LoginThrottle` (5 lần / 15 phút, không đổi).

### Invariant
- Tài khoản tạo qua link luôn là `member`, `mustChangePassword` = 0; không có tham số vai trò.
- Chỉ link `active` **tại thời điểm ghi** tạo được tài khoản: trạng thái được kiểm lại trong `UnitOfWork` (link bị dừng hay hết hạn khi người nhận đang điền form thì bị từ chối).
- Thêm tài khoản, chép quyền mẫu (`checkToolGrants` + `replaceGrants`, không qua `SetUserAccess.set` vì `UnitOfWork` không lồng), ghi link nguồn, ghi lần đăng nhập, tạo phiên: một `UnitOfWork`.
- Quyền mẫu chép một lần; sau đó link và quyền của tài khoản độc lập (dừng/hết hạn link, sửa quyền tài khoản không ảnh hưởng nhau).
- API công khai không phân biệt link sai / đã dừng / hết hạn (một mã `invite_unavailable`).
- Không log token, URL link, username đã gõ, mật khẩu, id project.

### Use case
- `GetInvitePreview.preview(token)` → `{ tools: [{ tool, projects?: [{ title, ref }] }] }` (chỉ project đang theo dõi) | `invite_unavailable`.
- `SignUpWithInvite.signUp(token, username, password)` → `{ userId, inviteId, user, sessionToken, grants }` | `invalid_username` | lỗi chính sách mật khẩu | `invite_unavailable` (+ `reason`) | `username_taken`.
- `ListInvites.list()` thêm `joinedCount`.

### HTTP (route công khai, tool `app`)
- `GET /api/invites/:token` (`read`, `public`): `200` xem trước | `404 invite_unavailable`.
- `POST /api/invites/:token/signup` (`write`, `public`): thân `{ username, password }` strict; `201` + cookie phiên | `400` | `404 invite_unavailable` | `409 username_taken` | `429 too_many_attempts`.
- Log `[auth] INVITE_SIGNUP user=… invite=… tools=… projects=<số> from=…`, `[auth] INVITE_SIGNUP_FAIL reason=… invite=<id|-> from=…`.
- Web: trang `/invite/<token>` (khung `AuthPage`, không sidebar), miễn guard phiên.

## Đặt lại mật khẩu và buộc đổi (060, ADR-0033)

### Model
- `UserAccount` thêm `mustChangePassword: boolean` (cột `must_change_password`, migration `0016`, mặc định `false`).
- **Mật khẩu tạm**: hệ thống sinh (`xxxx-xxxx-xxxx-xxxx`, bảng 31 ký tự dễ đọc, ≈ 79 bit), qua chính sách mật khẩu, băm như mọi mật khẩu; không hạn.

### Invariant
- Đặt lại = mật khẩu tạm + bật cờ + xoá mọi phiên của tài khoản, trong một `UnitOfWork`; không đổi vai trò, quyền, project đang xem.
- Phiên của tài khoản có cờ chỉ gọi được route công khai, `DELETE /api/session`, `PUT /api/account/password`; còn lại `403 { error: "password_change_required" }` (sau `401`, trước `403 forbidden`).
- Tự đổi mật khẩu thành công tắt cờ (vẫn đòi mật khẩu hiện tại = mật khẩu tạm; mới phải khác).
- Mật khẩu tạm không bao giờ vào log, file, argv; chỉ trả cho người gọi `ResetPassword` một lần.

### Use case
- `ResetPassword.reset(username)` → `{ userId, username, role, temporaryPassword, revoked }` | `user_not_found`. Người gọi: CLI khôi phục (060), harness `POST /__test__/identity/reset-password` (060), màn Thành viên (033, kiểm ai được đặt lại cho ai ở tầng gọi).
- `ListAccounts.list()` → tài khoản theo `id` (vai trò, lần đăng nhập cuối, `mustChangePassword`, số phiên còn hạn), không hash.
- `ResolveSession`/`LogIn` mang `mustChangePassword`.

### Ports
- `TemporaryPasswords.generate()` (adapter `CryptoTemporaryPasswords`, `node:crypto`).
- `UserAccountRepository.resetPassword(id, hash, at)`, `.list()`; `SessionRepository.countActiveByUser(now)`.

### CLI khôi phục (ngoài process app)
- `bridge-tools.cmd user list | user reset-password <username> [--yes]` (`pnpm -s service user …` từ thư mục nguồn): lệnh con của CLI `service`, code ở `cli/user/` dưới `apps/app/src` (được import context này; `cli/service/` vẫn không). Mở thẳng `<dataDir>\app.db` khi app chạy hay tắt (WAL, `busy_timeout`), không chạy migration, không ghi `app.log`; in `[user] …`, mật khẩu tạm một dòng `[user] TEMP_PASSWORD`.

## Màn Thành viên (033, ADR-0035)
Spec: `docs/features/033-admin-members/spec.md`. Nhiều admin (nâng/hạ, luật admin cuối): mục "Nhiều admin (062)" bên dưới.

### Model
- `UserAccount` thêm `lockedAt: string | null` (cột `locked_at`, migration `0018`; `null` = không khoá).
- **Trạng thái tài khoản** `accountStatusOf(account)` (tính, không lưu): `locked` (ưu tiên) | `password_change_required` | `active`.
- **Thao tác quản trị tài khoản** `memberActionDecision(actor, target, action)` (thuần; chữ ký 062: `actor` là tài khoản người thao tác), `action` ∈ `set_access` | `lock` | `unlock` | `reset_password` | `change_username`: sửa username luôn được; hành động khác lên chính mình → `cannot_target_self`, lên admin → `target_is_admin` (062 nới: chỉ còn cho `set_access`).
- **Hàng thành viên** (đọc, `ListMembers`): tài khoản + trạng thái + lần đăng nhập cuối (`lastLoginAt`, có từ 0013) + số phiên còn hạn + link nguồn (`invite_signup`, kèm trạng thái link tại `Clock`) + quyền (admin `full`; member kèm tên project qua `GrantableProjectCatalog`).

### Invariant
- Tài khoản đã khoá không đăng nhập được: `LogIn` kiểm **sau** khi mật khẩu đúng và kiểm lại trong `UnitOfWork` trước khi cấp phiên → `account_locked` (sai mật khẩu vẫn `invalid_credentials`); `ResolveSession` trả `null` cho mọi phiên của tài khoản đã khoá.
- Khoá = ghi `lockedAt` + xoá mọi phiên trong một `UnitOfWork`; khoá/mở idempotent; mở khoá không cấp phiên, không đổi mật khẩu, cờ buộc đổi, quyền.
- Đặt lại mật khẩu từ web theo `userId` (`ResetPassword.resetById`); tài khoản đã khoá vẫn khoá sau khi đặt lại. Mật khẩu tạm chỉ trả một lần trong response (`Cache-Control: no-store`), không vào log.
- Sửa quyền, sửa username **không** thu hồi phiên (quyền đọc lại mỗi request). Sửa username giữ `userId`, quyền, link nguồn, project đang xem (`user:<id>`); `usernameKey` trùng → `username_taken` (kiểm trong giao dịch, `UNIQUE` là lưới cuối).
- 033: mọi thao tác trừ sửa username chỉ áp cho member khác chính mình. Trước 062 nhánh thật chỉ có một admin, nên không phát sinh luật "admin cuối".
- Không event mới.

### Use case
- `ListMembers.list(actor)`; `SetMemberAccess.set(actor, userId, grants)`; `LockAccount.lock(actor, userId)` → `{ changed, revoked }`; `UnlockAccount.unlock(actor, userId)` → `{ changed }`; `ResetMemberPassword.reset(actor, userId)` → `{ temporaryPassword, revoked }`; `ChangeUsername.change(actor, userId, username)` → `{ changed }` | `invalid_username` | `username_taken`. Lỗi chung: `member_not_found`, `cannot_target_self`, `target_is_admin`.

### Ports
- `UserAccountRepository` thêm `lock(id, at)`, `unlock(id)`, `changeUsername(id, username, usernameKey)`; `InviteRepository` thêm `signupSources()`.

### HTTP (tool hệ thống `admin`)
- `GET /api/admin/members` (`read`); `PUT /api/admin/members/:id/access`, `POST …/lock`, `POST …/unlock`, `POST …/reset-password`, `PUT …/username` (`write`). `POST /api/session` của tài khoản khoá với mật khẩu đúng → `403 account_locked`.
- Log `[auth] MEMBER_ACCESS_SET`, `ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`, `PASSWORD_RESET … by=<id>`, `USERNAME_CHANGED`, `LOGIN_FAIL reason=account_locked`; chỉ id, không username, không mật khẩu tạm, không id project.

## Nhiều admin (062, ADR-0036)
Spec: `docs/features/062-multi-admin/spec.md`. Đã implement (done 2026-12-09); ADR-0036 Accepted.

### Model
- `memberActionDecision(actor, target, action)` nhận **tài khoản người thao tác** `{ id, role, lockedAt }` (đọc trong giao dịch); `action` thêm `promote` | `demote`. Thứ tự: người thao tác không phải admin chưa khoá → `actor_not_admin`; `change_username` → ok; chính mình → `cannot_target_self`; `set_access` lên admin → `target_is_admin`; còn lại ok (khoá/mở/đặt lại/hạ admin khác được).
- **Admin chưa khoá**: `role = admin` và `lockedAt = null` (tính cả đang buộc đổi mật khẩu). `lastAdminDecision(target, action, unlockedAdminCount)`: hạ/khoá một admin chưa khoá khi đếm ≤ 1 → `last_admin`.

### Invariant
- Luôn còn ≥ 1 admin chưa khoá: `ChangeRole` (hạ) và `LockAccount` đếm trong cùng `UnitOfWork` trước khi ghi.
- Mọi use case ghi của màn Thành viên (`ChangeRole`, `LockAccount`, `UnlockAccount`, `ResetMemberPassword` qua `guard` của `ResetPassword.resetById`, `SetMemberAccess`, `ChangeUsername`) đọc lại người thao tác trong `UnitOfWork`.
- Nâng: ghi `role = admin` + xoá mọi hàng quyền trong một giao dịch (admin không có hàng quyền). Hạ: `role = member`, không tạo hàng quyền (không tool nào).
- Đổi vai trò không thu hồi phiên, không đổi khoá, mật khẩu, cờ buộc đổi, username, link nguồn, project đang xem. Không tự hạ, không tự khoá.
- Web: menu ⋯ có "Nâng lên admin" (hàng member) và "Hạ xuống thành viên" (hàng admin khác), mỗi mục một hộp xác nhận (`RoleConfirm`); `409 last_admin` báo tại hàng; `403 forbidden` (người thao tác vừa bị hạ/khoá) làm web đọc lại phiên.
- Không đường khôi phục admin nào ngoài admin khác (web) và CLI `user reset-password` (060); member, link mời, CLI không đổi được vai trò.
- Không event mới.

### Use case
- `ChangeRole.change(actor, userId, role)` → `{ changed, from, to, grantsRemoved }` | `actor_not_admin` | `member_not_found` | `cannot_target_self` | `last_admin`.
- `LockAccount.lock` thêm `last_admin`; mọi use case ghi của màn Thành viên thêm `actor_not_admin`.

### Ports
- `UserAccountRepository.changeRole(id, role)`, `.countUnlockedAdmins()`; `ResetPassword.resetById(userId, { guard? })`.

### HTTP
- `PUT /api/admin/members/:id/role` (`{ tool: "admin", access: "write" }`), thân `{ role: "admin" | "member" }` strict, idempotent. `actor_not_admin` → `403 forbidden`; `last_admin` → `409`.
- Log `[auth] ROLE_CHANGED user=<id> by=<id> from=<role> to=<role>` chỉ khi đổi.

## Cấp thêm quyền cho nhiều member (131)
- Domain `bulk-grant.ts`: `checkGrantToAdd` (tool trong danh mục; tool theo board cần ≥ 1 board đang theo dõi, không thì `projects_required` / `project_not_found`), `grantTargetOutcome` (`not_found` / `skipped_admin` / `skipped_locked` / `eligible`), `grantAddition` (chỉ phần còn thiếu).
- `GrantToolToMembers.grant(actor, { tool, projects? }, userIds)`: một `UnitOfWork`; người thao tác là admin chưa khoá (`actor_not_admin` → `403 forbidden`); kết quả từng người `granted` / `unchanged` / `skipped_admin` / `skipped_locked` / `not_found`. Port `UserAccessRepository.addToolGrant` (`INSERT … ON CONFLICT DO NOTHING`, không đổi `granted_at` hàng cũ). Không event, không thu hồi phiên.
- HTTP `POST /api/admin/members/grants` (`{ tool: "admin", access: "write" }`), thân strict `{ tool, projects?, userIds }` (1–200 id). Log `[auth] MEMBER_ACCESS_ADDED user=<id> by=<id> tool=<tool> projects=<n>` mỗi người `granted`.

## GitHub login của tài khoản (104, ADR-0049)
Spec: `docs/features/104-my-github-login/spec.md`. Epic `docs/product/epics/relevant-inbox.md` (quyết định (2), Phản biện 6, 8).

### Model
- `UserAccount` thêm `githubLogin: string | null` (cột `user_account.github_login`, migration `0031`; `null` = dùng username).
- **Login hiệu lực** `effectiveGitHubLogin(account)` = `githubLogin ?? username`; khoá = chữ thường.
- `parseGitHubLoginInput(input, username)` (thuần): bỏ khoảng trắng hai đầu và một `@` đầu; rỗng hoặc trùng username (không phân biệt hoa thường) → `null`; còn lại theo cú pháp `Username`, sai → `invalid_github_login`.
- **Kết quả tra** `GitHubLoginCheck { userId, loginKey, result: matched | not_found | unchecked, githubLogin, reason, checkedAt }` (bảng `github_login_check`, một hàng mỗi tài khoản). **Trạng thái GitHub login** `githubLoginStatus(account, check)`: kết quả chỉ có hiệu lực khi `loginKey` = khoá login hiệu lực, không thì `unchecked`.
- `checkDue(account, check, now)` (thuần): vắng/khác khoá → tra; `matched`/`not_found` ≥ 24 giờ, `unchecked` ≥ 10 phút → tra; `now < checkedAt` → không.

### Invariant
- Không duy nhất, không dùng để phân quyền; login (đã gõ, hiệu lực, GHES trả về) không bao giờ vào log, diagnose, CLI.
- Gọi `gh` ngoài transaction; kết quả ghi theo khoá đã tra, nên lần tra cũ về muộn không đè trạng thái của login mới. Lần tra đồng thời cùng (tài khoản, khoá) dùng chung một lần gọi.
- Sửa username (033) khi đang dùng username làm kết quả cũ hết hiệu lực qua khoá; không event mới.

### Use case
- `GetGitHubLogin.get(userId)` → `GitHubLoginView` (login hiệu lực, nguồn `username` | `custom`, trạng thái); tra lười khi `checkDue` (chờ tối đa 5 giây).
- `SetGitHubLogin.set(userId, input)` → `GitHubLoginView` | `invalid_github_login`; lưu rồi luôn tra lại.
- `GetGitHubLogin.identityOf(userId)` → kernel `GitHubIdentity` (`matched` + login GHES trả về | `unmatched`), truyền cho translator qua tham số `githubIdentityOf` của `registerTranslatorApi`.
- Hai use case dùng chung `GitHubLoginLookups` (`application/github-login.ts`): đọc trong unit of work, tra khi `checkDue` (hoặc buộc khi lưu), gộp lần tra đang chạy theo (tài khoản, khoá), tự giới hạn 5 giây, ghi theo khoá đã tra.

### Ports
- `GitHubUserDirectory.find(login)` → `found(login)` | `not_found` | `unavailable(reason)`, không ném; adapter ở `server/identity/` bọc `findUser` của `GitHubGateway` (translator) theo cấu trúc, giới hạn 5 giây, cài ở composition root (như `ServerGitHubLogin`).
- `UserAccountRepository` đọc/ghi `githubLogin`; repository kết quả tra (`github_login_check`).
- (105, ADR-0050) Query `GitHubLoginOwners.matchedViewersOf(loginKeys)` → tài khoản có kết quả tra `matched` còn hiệu lực (khoá đã tra = khoá login hiệu lực) với login thuộc tập đã cho, không phân biệt hoa thường, không tra GHES; Tracking dùng để đặt dấu đọc `assignedAt` cho người vừa được assign. Truy vấn đọc `SqliteMatchedGitHubLogins` (infrastructure của context này); adapter cài ở composition root, Tracking không import context này. Kết quả tra `matched` được tính bất kể tuổi, tài khoản đang bị khoá vẫn tính.

### HTTP (tool `app`)
- `GET /api/account/github-login` (mức `read`: `createApiRouter` không cho `self` trên GET; route chỉ trả dữ liệu của chính người gọi), `PUT /api/account/github-login` (mức `self`, thân `{ login: string | null }`, tối đa 1 KB). `400 invalid_github_login` | `invalid_input`.
- Log `[auth] GITHUB_LOGIN_SET user=<id> source=<username|custom>`, `[auth] GITHUB_LOGIN_CHECK user=<id> result=<…>[ reason=<mã>]` (chỉ khi kết quả đổi).
- Web: mục "GitHub login" trong trang `/account` (không thêm mục thanh con), chỉ hiện với người có translator.
