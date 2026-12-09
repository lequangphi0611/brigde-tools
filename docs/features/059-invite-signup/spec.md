# 059 — Tạo tài khoản qua link mời

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); không chạm code translator (danh mục project đọc qua port `GrantableProjectCatalog` của 058)
- Context: **Identity & Access** (tra link bằng token, tạo tài khoản `member` qua link, chép quyền mẫu, ghi link nguồn, giới hạn tạo tài khoản, bảng `invite_signup`, migration `0017`); HTTP nền tảng `apps/app/src/server/identity/` (route công khai `/api/invites/:token*`, cột "số người đã vào" trong DTO link mời); web shell (`app/identity/`: trang `/invite/$token` dùng khung `AuthPage`; guard phiên miễn `/invite/*`; `app/admin/invites/`: số người đã vào trên hàng link)
- Cần UI: có (trang mới `/invite/<token>` 5 trạng thái + một dòng trên hàng link mời của 058). Mục UI đã đề xuất đủ copy và `data-testid` theo khung `AuthPage`/`SetupPage`; orchestrator có thể bỏ bước Design Artifact (Câu hỏi 12)

> **Nguồn:** dòng 059 của `docs/product/roadmap.md` (replan 2026-12-08): "Tạo tài khoản qua link mời: username GitHub + mật khẩu tự đặt (cảnh báo không dùng mật khẩu công ty), quyền chép từ link lúc tạo, link dừng/hết hạn bị từ chối". Cỡ M, phụ thuộc 058 (✅). Epic `docs/product/epics/platform.md`: GATE 4 mục 2–6, M2 dòng 059 ("trang `/invite/<token>` không cần đăng nhập; link đã dừng, hết hạn hoặc sai → 'không còn hiệu lực'; … ghi link nguồn; đăng nhập luôn; giới hạn tốc độ; log `[auth]` không chứa mật khẩu/token"), rủi ro "lộ link mời", "username GitHub tự khai".
>
> **Đã chốt ở epic, 029, 030, 058, 060 (không hỏi lại):** username đăng nhập = username GitHub tự khai, duy nhất không phân biệt hoa thường, **không dùng để phân quyền** (GATE 4 mục 4; `parseUsername`, `usernameKey` của 029); mật khẩu tự đặt qua HTTP có cảnh báo + độ dài tối thiểu (GATE 4 mục 5; `checkPasswordPolicy` 10–128 code point, khác username); link dùng nhiều lần, không giới hạn người, không bao giờ cấp admin (tài khoản qua link luôn `member`); quyền trên link là **mẫu** chép lúc tạo, dừng/hết hạn không ảnh hưởng người đã vào (GATE 4 mục 3); "admin duyệt trước" dưới đường cắt (GATE 4 mục 6); token 32 byte base64url lưu rõ, tra bằng token chính xác, trạng thái `inviteStatusAt` từ `Clock` (058 D-1, D-2, D-6); URL `inviteBaseUrl() + "/invite/" + token` (058 D-2: đường dẫn web là `/invite/<token>`); "số người đã vào" dời từ 058 sang 059 (058 Câu hỏi 3); người dùng mới mặc định xem project `seq` nhỏ nhất trong phạm vi (030 Câu hỏi 7, không cần event); `must_change_password` = 0 cho tài khoản tự đặt mật khẩu (060); trước 032 app chỉ nghe loopback nên đồng nghiệp thật chưa vào được, e2e vẫn kiểm qua harness.

## User story
Là đồng nghiệp nhận được link mời từ admin, tôi muốn mở link, nhập username GitHub của mình và tự đặt mật khẩu để có ngay tài khoản (đã đăng nhập) với đúng tool và project admin đã chọn trên link, để đọc bản dịch board của mình mà không phải chờ admin tạo tài khoản; còn admin muốn link đã dừng hoặc hết hạn bị từ chối, và thấy mỗi link đã có bao nhiêu người vào.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** 058 là phía admin (tạo/dừng link), 059 là phía người nhận, 033 là màn Thành viên (đọc "vào qua link nào" mà 059 ghi). 032 chỉ mở mạng và thay `inviteBaseUrl`.
2. **Hợp đồng 058 D-6 nói "gọi `SetUserAccess.set` trong cùng `UnitOfWork`" nhưng không làm được:** `UnitOfWork` không lồng (`shared/ports/unit-of-work.port.ts`) và `SetUserAccess.set` tự mở `unitOfWork.run`. Đề xuất: use case mới chép quyền bằng chính hàm thuần `checkToolGrants(invite.grants, catalog)` + `UserAccessRepository.replaceGrants` **trong** `UnitOfWork` của nó (cùng giao dịch với thêm tài khoản, ghi link nguồn, tạo phiên). Không đổi `SetUserAccess` (D-3).
3. **Route công khai tạo tài khoản là bề mặt tấn công mới.** Token 256 bit nên dò token không khả thi; rủi ro thật là **link bị lộ** (chat chuyển tiếp) → người ngoài tạo hàng loạt tài khoản. Biện pháp ở 059: link không cấp admin, dừng mời có hiệu lực ngay **kể cả khi người kia đang điền form** (kiểm lại trạng thái trong giao dịch), giới hạn số lần gửi form theo địa chỉ client (D-5), log mỗi lần tạo kèm link nguồn và địa chỉ. Tra link (`GET`) không giới hạn (rẻ, entropy đủ) (Câu hỏi 4).
4. **Kiểm "username GitHub tồn tại" (epic: "nếu kiểm chứng được trên GHES") không nên làm ở 059.** (a) Cần port mới bọc `gh api users/<login>` của translator vào Identity; (b) biến trang công khai thành máy dò danh bạ GHES công ty cho bất kỳ ai có link; (c) thêm phụ thuộc `gh` (chậm, lỗi mạng, token hết hạn) vào đường tạo tài khoản; (d) username không dùng để phân quyền nên giá trị thấp; (e) chưa kiểm chứng GHES 3.20 trả gì cho user bị suspend. Đề xuất: chỉ kiểm định dạng + trùng; ghi "kiểm tồn tại" cùng "xác minh OAuth GHES" dưới đường cắt (Câu hỏi 3).
5. **"Username đã có tài khoản" lộ được username nào đã đăng ký** cho người cầm link. Chấp nhận: username GitHub không bí mật, người cầm link đã được mời; đăng nhập vẫn có throttle 029. Không làm "thông báo mập mờ" vì người dùng thật cần biết để chọn đăng nhập.
6. **Người đang đăng nhập mở link** (admin tự thử link, member mở lại link cũ): không được âm thầm tạo tài khoản thứ hai rồi đè cookie. Đề xuất: trang báo "đang đăng nhập là X", nút đăng xuất để tạo tài khoản khác, nút về trang chính (D-8; Câu hỏi 6). Server không kiểm cookie ở route công khai (đơn giản; web chặn).
7. **Guard phiên web đang đẩy mọi đường lạ của người chưa đăng nhập về `/login`**, `AppShell` vẽ sidebar cho mọi đường trừ `/setup`, `/login`, `/change-password`, và `session-expiry` đẩy về `/login` khi gặp 401. Phải miễn `/invite/*` ở cả ba chỗ (D-8). Không e2e đã khoá nào dùng `/invite/` (đã rà `e2e/specs/`), nên không phá spec cũ.
8. **Link nguồn cần lưu (epic M2 dòng 059 "ghi link nguồn"; 033 "vào qua link nào"; 058 dời cột "số người đã vào").** Thêm cột `user_account.invite_id` tạo vòng khoá ngoại (`invite_link.created_by → user_account`, `user_account.invite_id → invite_link`) làm khó dọn harness. Đề xuất bảng riêng `invite_signup(user_id PK, invite_id, created_at)` (D-4; Câu hỏi 7).
9. **Project trong link đã thôi được theo dõi:** chép nguyên (058 D-6, vô hại vì 031 giao với project đang theo dõi); trang `/invite` chỉ liệt kê project **đang theo dõi** (không lộ id, không hiện project "chết" gây hiểu nhầm). Danh mục tool đổi tới mức `checkToolGrants` từ chối quyền mẫu (vd. tool bị gỡ khỏi `GRANTABLE_TOOLS`) → coi như link không còn hiệu lực (D-2).
10. **Đồng thời:** băm scrypt chạy ngoài giao dịch (async); kiểm "username trùng" và "link còn hiệu lực" phải lặp lại **trong** `UnitOfWork` (đồng bộ, một process nên nguyên tử), và lỗi `UNIQUE` của `username_key` vẫn được dịch thành `username_taken` làm lưới cuối (D-3).
11. **Cỡ: sát trần M.** Server (migration, 2 hàm repo, use case, throttle tham số hoá, 2 route, log, DTO) + web (trang 5 trạng thái, guard, hàng link). Nếu vượt một ngày: dời "số người đã vào" (AC-7 phần đếm, AC-21 phần đếm) sang 033 (Câu hỏi 11).

## Quyết định thiết kế (orchestrator duyệt GATE 1, 2026-12-09)

### D-1. Tra link mời bằng token (domain + port)
- `InviteRepository.findByToken(token): Invite | null` (so chính xác, cột `UNIQUE`).
- Hàm thuần `signupDecision(invite: Invite | null, now): { ok: true } | { ok: false, error: "invite_unavailable", reason: "unknown" | "stopped" | "expired" }`: `null` → `unknown`; `inviteStatusAt` = `stopped`/`expired` → tương ứng; `active` → ok. **Ra ngoài API chỉ có một mã `invite_unavailable`** (không phân biệt sai/dừng/hết hạn, đúng epic "không còn hiệu lực"); `reason` chỉ vào log.
- HTTP từ chối sớm token không khớp `^[A-Za-z0-9_-]{43}$` bằng cùng `invite_unavailable` (không chạm DB). Application không kiểm dạng token (test unit dùng token giả như `"tok-1"`).

### D-2. Xem trước link (`GetInvitePreview`, application)
- `GetInvitePreview.preview(token)` → `{ ok: true, tools: [{ tool, projects: [{ title: string | null, ref }] }] }` | `invite_unavailable`.
- `projects`: chỉ project của quyền mẫu **đang theo dõi** theo `GrantableProjectCatalog` hiện hành, giữ thứ tự của quyền mẫu; tool `scope: "none"` → không có `projects`. Không trả token, id link, id project, người tạo, hạn dùng.
- `checkToolGrants(invite.grants, catalog)` lỗi (danh mục đổi) → `invite_unavailable` (log `reason=template_invalid` ở bước tạo).

### D-3. Tạo tài khoản qua link mời (`SignUpWithInvite`, application)
`SignUpWithInvite.signUp(token, usernameInput, passwordInput)` (deps: `invites`, `accounts`, `access`, `sessions`, `hasher`, `tokens`, `unitOfWork`, `clock`, `catalog`):
1. `parseUsername` lỗi → `invalid_username`; `checkPasswordPolicy` lỗi → mã chính sách (029). Không ghi gì.
2. `findByToken` + `signupDecision` tại `Clock` → lỗi `invite_unavailable` (kèm `reason`, `inviteId` nếu có để log).
3. `accounts.findByUsernameKey` có → `username_taken` (kiểm sớm để khỏi băm vô ích).
4. Băm mật khẩu **ngoài** giao dịch.
5. Một `UnitOfWork`: đọc lại link + `signupDecision` tại `Clock.now()` (link bị dừng/hết hạn trong lúc băm hoặc lúc người dùng điền form → `invite_unavailable`, không ghi); `findByUsernameKey` lại → `username_taken`; `checkToolGrants(invite.grants, catalog)` lỗi → `invite_unavailable` (`reason: "template_invalid"`); `accounts.add({ role: "member", … })` (luôn `member`, không có tham số vai trò; `must_change_password` = 0); `access.replaceGrants(userId, grants, now)`; `invites.recordSignup(userId, invite.id, now)`; `accounts.recordLogin(userId, now)`; `issueSession` → token phiên.
6. Ném lỗi `UNIQUE` của `username_key` trong bước 5 (đua) → bắt, trả `username_taken` (giao dịch đã huỷ).
7. Trả `{ ok: true, userId, inviteId, user: { username, role: "member", mustChangePassword: false }, sessionToken, grants }`.
- Không phát event (không ai nghe: project đang xem mặc định theo ADR-0029/030; báo admin khi có người vào là dưới đường cắt).

### D-4. Migration `0017-invite-signup.sql` (link nguồn)
```sql
-- 059 (ADR-0034): tài khoản tạo qua link mời nào (link nguồn). Một tài khoản tối đa một link nguồn.
-- Bảng riêng (không thêm cột vào user_account) để tránh vòng khoá ngoại với invite_link.created_by.
CREATE TABLE invite_signup (
  user_id INTEGER PRIMARY KEY REFERENCES user_account (id),
  invite_id INTEGER NOT NULL REFERENCES invite_link (id),
  created_at TEXT NOT NULL                                   -- ISO UTC từ Clock
) STRICT;
CREATE INDEX invite_signup_by_invite ON invite_signup (invite_id);
```
- `InviteRepository.recordSignup(userId, inviteId, at)`; `InviteRepository.signupCounts(): ReadonlyMap<InviteId, number>` (một truy vấn `GROUP BY`). 033 đọc `invite_signup` để hiện "vào qua link nào".
- `POST /__test__/identity/clear` xoá `invite_signup` **đầu tiên** (trước `invite_link`, `user_account`). `clearAllTables` tự quét.
- Rollback về bản 058/060: `user_version 17 > 16` → `RollbackDbPlan = restore` (ADR-0027), mất tài khoản tạo sau deploy (chấp nhận, như 058).

### D-5. Giới hạn tạo tài khoản (`SignupThrottle`)
- Tham số hoá hàm quyết định của 029 (`decideThrottle`, `recordFailure`, `activeState` nhận `{ maxAttempts, windowMs }`; `LoginThrottle` giữ 5 lần / 15 phút, hành vi không đổi). Instance riêng cho tạo tài khoản: **10 lần gửi form / 15 phút / địa chỉ client** (khoá = địa chỉ client, không theo username).
- Mọi `POST /api/invites/:token/signup` có thân hợp lệ (qua zod) đều **giữ chỗ** một lần (`reserve`) trước khi làm gì khác, **kể cả lần thành công** (giới hạn số tài khoản tạo hàng loạt từ một máy). Bị chặn → `429 { error: "too_many_attempts", retryAfterSec }` + `Retry-After`, không tra link, không băm, không ghi.
- Trong bộ nhớ, cùng trần khoá `THROTTLE_MAX_KEYS`; `/__test__/reset` xoá đếm. Trước 032 mọi request là loopback (một khoá); e2e đổi địa chỉ bằng `harness` `client-address` đã có.
- `GET /api/invites/:token` không giới hạn (Câu hỏi 4).

### D-6. HTTP (`server/identity/invite-signup-api.ts`, `registerInviteSignupApi(api, deps)`)
| Route | Meta | Thân / trả |
|---|---|---|
| `GET /api/invites/:token` | `{ tool: "app", access: "read", public: true }` | `200 { tools: [{ tool, projects?: [{ title, ref }] }] }`; `404 { error: "invite_unavailable" }` (sai dạng, không có, đã dừng, hết hạn, quyền mẫu không còn hợp lệ: cùng thân) |
| `POST /api/invites/:token/signup` | `{ tool: "app", access: "write", public: true }` | Thân `{ username: string, password: string }` (zod `.strict()`, trường lạ như `role` → `400 invalid_input`). `201 { user: { username, role: "member", mustChangePassword: false }, access }` + `Set-Cookie` phiên (như `POST /api/setup`). Lỗi: `400 invalid_input`, `400 invalid_username`, `400 password_too_short|password_too_long|password_same_as_username`, `404 invite_unavailable`, `409 username_taken`, `429 too_many_attempts` |
- Token sai dạng ở POST vẫn tính throttle và ghi log `INVITE_SIGNUP_FAIL reason=unknown invite=-` (404 `invite_unavailable`, không chạm DB).
- Thứ tự trong handler POST: zod → throttle → use case. Cổng phiên không chạy (route công khai). Có cookie phiên cũ vẫn tạo được (server không xét); cookie mới đè cookie cũ (phiên cũ vẫn còn hạn trong DB tới khi hết hạn; chấp nhận, web chặn ca này ở D-8).
- `GET /api/admin/invites` (058): `InviteDto` thêm `joinedCount: number` (số tài khoản có link nguồn này). `POST /api/admin/invites` và `…/stop` trả cùng DTO (`joinedCount` 0 với link mới).
- Log `[auth]` (`auth-line.ts`), **không token, không URL, không username đã gõ, không mật khẩu, không id project**:
  - thành công: `[auth] INVITE_SIGNUP user=<id> invite=<inviteId> tools=<id,…> projects=<số> from=<địa chỉ>`
  - thất bại: `[auth] INVITE_SIGNUP_FAIL reason=<unknown|stopped|expired|template_invalid|username_taken|too_many_attempts> invite=<id|-> from=<địa chỉ>` (chỉ các lý do này; lỗi định dạng/chính sách mật khẩu và `GET` không ghi).
- Địa chỉ client: `identity.clientAddress(c)` như đăng nhập (fake ghi đè được).

### D-7. Hợp đồng cho 032 và 033
- 032: `/invite/*` (web) và `/api/invites/*` là route công khai phải qua allowlist `Host`; không gì khác của 059 phụ thuộc host.
- 033: "vào qua link nào" = `invite_signup.invite_id` (hoặc không có hàng = admin đầu tiên / tạo bằng harness). Sửa username ở 033 không đổi `invite_signup`.

### D-8. Web
- Route `/invite/$token` ở `app/identity/routes.ts` (`invitePage`), component `InvitePage.tsx` dùng `AuthPage` (`testId="invite-page"`, `width="setup"`, h1 "Tạo tài khoản"). `AuthPage.testId` thêm `"invite-page"`.
- Guard phiên (`sessionGuardTarget`): `pathname` bắt đầu bằng `/invite/` → không chuyển hướng với `anonymous`, `authenticated` (kể cả có `mustChangePassword`); `setup_required` vẫn → `/setup`. `AppShell`: `/invite/*` không sidebar. `session-expiry`: bỏ qua khi đang ở `/invite/*`.
- Trạng thái trang (chọn theo thứ tự): đang tải → lỗi tải → `invite_unavailable` → đã đăng nhập (phiên `authenticated`) → form.
- Query `["invite", token]` (`gcTime: 0`, không refetch khi focus). Gửi form thành công → `setAuthenticated(client, data)` (như `/setup`) rồi `router.history.push("/")`. Gửi form nhận `invite_unavailable` → chuyển cả trang sang trạng thái `invite-unavailable` (form biến mất).
- Tên tool trong khối quyền lấy từ `app/tool-registry.ts` (`tools`), id lạ → hiện nguyên id.
- Kiểm ở web trước khi gửi: `validateSetup` của 029 (username rỗng → độ dài → khớp), dùng lại nguyên. Hàm map lỗi mới `inviteSignupServerError(code, retryAfterSec)`.
- Màn Link mời (058): hàng link hiện `invite-row-joined` (`data-count`) trong dòng meta.

## E2E đã khoá: vì sao không phải sửa
- Không spec nào trong `e2e/specs/` mở `/invite/…` hay gọi `/api/invites/…`; guard phiên chỉ thêm ngoại lệ cho tiền tố `/invite/`.
- 058 AC-16/19/20 kiểm hàng link bằng `toContainText`/`data-status`/nút theo testid; thêm `invite-row-joined` vào meta không làm sai assert nào. `InviteDto` chỉ thêm trường.
- Bảng route trong `api-route.test.ts` chỉ thêm 2 dòng; route cũ không đổi.
- Migration 0017 chỉ thêm bảng. `LoginThrottle` giữ 5 lần / 15 phút (029 AC giữ nguyên).

Nếu một spec cũ đỏ vì lý do không lường trước thì implementer dừng và báo, không sửa spec.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` (cookie phiên trong browser context), project `org:fake/1` "Fake Project". Hai project: `harness.setProjects` với `org:fake/1` "Fake Project" và `org:fake/2` "Bảng thứ hai". Giờ server T0 = `2026-12-10T01:00:00Z`. "Link L" = tạo bằng `page.request.post("/api/admin/invites", …)` với cookie admin (058), lấy `invite.url` → đường dẫn `/invite/<token>`; "người nhận" = sau khi tạo link gọi `context.clearCookies()`. Thao tác admin khi trình duyệt đang là người nhận (dừng link) đi qua request context riêng mang cookie của `harness.createSession("fake-user")`. Mật khẩu hợp lệ mẫu: `mat-khau-dong-nghiep-1`. Copy là đề xuất ở mục UI; `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Quyết định link còn tạo được tài khoản (domain, thuần)
  Given link expiresAt "2026-12-17T01:00:00.000Z", chưa dừng
  Then signupDecision(link, "2026-12-17T00:59:59.999Z") → ok
  And signupDecision(link, "2026-12-17T01:00:00.000Z") → invite_unavailable reason "expired"
  And link đã dừng (kể cả chưa quá hạn) → invite_unavailable reason "stopped"
  And signupDecision(null, …) → invite_unavailable reason "unknown"
  And link expiresAt null, chưa dừng, lúc năm 2099 → ok

Scenario: AC-2 Giới hạn tham số hoá (domain + application, thuần)
  Given SignupThrottle (10 lần / 15 phút), đồng hồ giả
  When reserve("10.0.0.5") 10 lần
  Then lần 11 bị chặn với retryAfterSec = 900 lúc ngay sau lần 10 (và ≥ 1)
  And reserve("10.0.0.6") vẫn qua
  And sau 15 phút kể từ lần đầu, reserve("10.0.0.5") qua lại
  And LoginThrottle vẫn chặn ở lần sai thứ 6 với cửa sổ 15 phút (test 029 giữ nguyên)

Scenario: AC-3 Migration 0017 và repository (SQLite :memory: và file)
  Given DB phiên bản 16 có tài khoản, quyền, link mời
  When chạy migration
  Then có bảng invite_signup rỗng; dữ liệu cũ không đổi; user_version = 17
  And thêm hàng có user_id hoặc invite_id không tồn tại → lỗi khoá ngoại; hai hàng cùng user_id → lỗi PRIMARY KEY
  And findByToken(token của link) trả đúng link; findByToken("khong-co") → null
  And recordSignup(u1, L1), recordSignup(u2, L1), recordSignup(u3, L2) → signupCounts() = {L1: 2, L2: 1}; link không ai vào không có trong map
  And clearAllTables xoá invite_signup

Scenario: AC-4 SignUpWithInvite: tạo thành công (application, SQLite :memory:)
  Given admin A (id 1); link L đang mời với quyền mẫu [{translator, ["org:fake/1"]}]; đồng hồ T0
  When signUp(token L, "  Dong-Nghiep ", "mat-khau-dong-nghiep-1")
  Then ok; tài khoản username "Dong-Nghiep", usernameKey "dong-nghiep", role "member", mustChangePassword false, createdAt T0, lastLoginAt T0
  And grantsOf(tài khoản) = [{translator, ["org:fake/1"]}]
  And invite_signup có hàng (tài khoản, L, T0)
  And có đúng một phiên của tài khoản, sessionToken trả về resolve được ra tài khoản này
  And không event nào được phát

Scenario: AC-5 SignUpWithInvite: từ chối, không ghi gì (application)
  Given admin "fake-user"; link L đang mời; L2 đã dừng; L3 hết hạn
  Then token không có, L2, L3 → invite_unavailable (reason unknown, stopped, expired)
  And username "-sai-" → invalid_username; mật khẩu 9 ký tự → password_too_short; mật khẩu = username → password_same_as_username
  And username "FAKE-USER" → username_taken
  And sau mỗi ca: số tài khoản, số hàng quyền, invite_signup, số phiên không đổi
  When hasher giả dừng L trong lúc băm (hoặc đồng hồ vượt expiresAt của L trong lúc băm)
  Then invite_unavailable, không ghi gì
  When hai lần signUp cùng token, cùng username "dong-nghiep" (khác hoa thường) chạy song song
  Then đúng một ok, lần kia username_taken; chỉ một tài khoản
  When danh mục không còn tool của quyền mẫu (catalog [])
  Then invite_unavailable reason "template_invalid", không ghi gì

Scenario: AC-6 Quyền là mẫu, không ràng buộc về sau (application)
  Given member M tạo qua link L với [{translator, ["org:fake/1","org:fake/2"]}], "org:fake/2" đã thôi theo dõi
  Then grantsOf(M) chép nguyên cả hai project
  When admin dừng L, rồi đồng hồ vượt mọi hạn
  Then grantsOf(M) không đổi; M đăng nhập được (LogIn ok)
  When SetUserAccess.set(M, [])
  Then invite_link.grants của L không đổi

Scenario: AC-7 Xem trước link và số người đã vào (application)
  Given link L đang mời [{translator, ["org:fake/2","org:fake/1"]}]; chỉ "org:fake/1" đang theo dõi ("Fake Project")
  Then GetInvitePreview.preview(token L) = { tools: [{ tool: "translator", projects: [{ title: "Fake Project", ref: "fake/1" }] }] }
  And preview(token đã dừng / hết hạn / không có) → invite_unavailable
  And ListInvites.list() trả joinedCount của từng link (2 cho link có hai người vào, 0 cho link chưa ai vào)

Scenario: AC-8 Bảng route
  Then bảng route trong api-route.test.ts chỉ thêm: GET /api/invites/:token {app, read, public}, POST /api/invites/:token/signup {app, write, public}; mọi route khác không đổi

Scenario: AC-9 API xem trước link (HTTP, app.request, không cookie)
  Given link L đang mời với "org:fake/1"
  Then GET /api/invites/<token L> → 200 {"tools":[{"tool":"translator","projects":[{"title":"Fake Project","ref":"fake/1"}]}]}; thân không chứa token, "org:fake/1", "fake-user", "expires"
  And token đã dừng, token hết hạn, token 43 ký tự không có, token "abc", token có ký tự "." → 404 {"error":"invite_unavailable"} với thân giống hệt nhau
  And có cookie admin hay member → cùng kết quả như không cookie
  And app đang setup_required (không tài khoản) → 404 invite_unavailable

Scenario: AC-10 API tạo tài khoản qua link (HTTP)
  Given link L đang mời với [{translator, ["org:fake/1"]}], đồng hồ T0
  When POST /api/invites/<token L>/signup {"username":"dong-nghiep","password":"mat-khau-dong-nghiep-1"} không cookie
  Then 201 {"user":{"username":"dong-nghiep","role":"member","mustChangePassword":false},"access":{…translator, projects ["org:fake/1"]}}; có Set-Cookie phiên HttpOnly, SameSite=Lax
  And GET /api/session với cookie đó → state "authenticated", role "member", access.tools có translator với "org:fake/1"
  And thêm "role":"admin" vào thân → 400 invalid_input, không tài khoản nào được tạo
  And thân không phải JSON hay thiếu password → 400 invalid_input
  And username "-sai-" → 400 invalid_username; mật khẩu ngắn → 400 password_too_short
  And username "DONG-NGHIEP" lần hai → 409 username_taken
  And token đã dừng hoặc hết hạn → 404 invite_unavailable, không ghi gì
  And GET /api/admin/invites (cookie admin) → link L có joinedCount 1

Scenario: AC-11 Giới hạn tạo tài khoản (HTTP)
  Given địa chỉ client "10.0.0.5"
  When gửi 10 POST /api/invites/<token>/signup có thân hợp lệ (trộn thành công, username_taken, invite_unavailable)
  Then POST thứ 11 (dữ liệu đúng, username mới) → 429 {"error":"too_many_attempts","retryAfterSec":n}, header Retry-After = n, không tài khoản nào được tạo
  And cùng lúc địa chỉ "10.0.0.6" → 201
  And POST có thân sai dạng (400 invalid_input) không tính vào giới hạn
  And /__test__/reset xoá đếm (POST kế tiếp từ "10.0.0.5" không bị 429)

Scenario: AC-12 Log [auth] tạo tài khoản qua link
  Then thành công ghi đúng một dòng khớp "[auth] INVITE_SIGNUP user=<id> invite=<id L> tools=translator projects=1 from=<địa chỉ>"
  And link đã dừng → "[auth] INVITE_SIGNUP_FAIL reason=stopped invite=<id L> from=…"; hết hạn → reason=expired; token không có → reason=unknown invite=-
  And username trùng → reason=username_taken; bị giới hạn → reason=too_many_attempts invite=-
  And 400 (invalid_input, invalid_username, lỗi chính sách) và mọi GET /api/invites/* không ghi dòng nào
  And không dòng nào chứa token, "/invite/", username đã gõ, mật khẩu, id project

Scenario: AC-13 Harness dọn dữ liệu 059
  Then POST /__test__/identity/clear khi có invite_signup → 200, không còn hàng invite_signup, invite_link, user_account; không lỗi khoá ngoại
  And /__test__/reset → không còn invite_signup; đếm giới hạn tạo tài khoản về 0

Scenario: AC-14 Web: logic thuần
  Then sessionGuardTarget("/invite/abc", …, anonymous) → null; với authenticated → null; với authenticated + mustChangePassword → null; với setup_required → /setup
  And sessionGuardTarget("/inbox", …, anonymous) vẫn → /login (không đổi)
  And AppShell không sidebar với "/invite/abc"; session-expiry không chuyển hướng khi pathname bắt đầu "/invite/"
  And inviteSignupServerError: username_taken → field username, có hành động đi tới đăng nhập; too_many_attempts với 900 → "Thử quá nhiều lần. Thử lại sau 15 phút."; invalid_username → quy tắc username của 029; mã chính sách mật khẩu → field password; invalid_input; khác → NETWORK_ERROR
  And invite_unavailable khi gửi form → trang chuyển sang trạng thái unavailable (hàm chọn trạng thái trang)
  And tên tool trong khối quyền lấy từ registry: "translator" → "Issue Translator"; id lạ → nguyên id

Scenario: AC-15 E2E: tạo tài khoản qua link, vào thẳng app
  Given hai project; link L với "Bảng thứ hai", 7 ngày; người nhận (không cookie)
  When tôi mở đường dẫn của L
  Then URL giữ "/invite/<token>"; "invite-page" hiện; không có "app-sidebar"
  And "invite-grants" chứa "Issue Translator" và "Bảng thứ hai", không chứa "Fake Project"
  And "invite-password-warning" hiện, chứa "Không dùng lại mật khẩu công ty"
  When tôi nhập "dong-nghiep" vào "invite-username", "mat-khau-dong-nghiep-1" vào "invite-password" và "invite-password-confirm", bấm "invite-submit"
  Then URL là "/"; "sidebar-user" có text "dong-nghiep"; sidebar không có "nav-admin-invites"
  When tôi tải lại trang
  Then vẫn đăng nhập ("sidebar-user" là "dong-nghiep")
  When tôi bấm "sidebar-logout" rồi đăng nhập ở "/login" bằng "Dong-Nghiep" / "mat-khau-dong-nghiep-1"
  Then vào được app, "sidebar-user" là "dong-nghiep"

Scenario: AC-16 E2E: link không còn hiệu lực
  Given link L1 đã dừng (qua page.request POST /api/admin/invites/<id>/stop); link L2 1 ngày rồi harness.setClock(T0 + 1 ngày); người nhận
  When tôi mở đường dẫn của L1
  Then "invite-unavailable" hiện, chứa "Link mời không còn hiệu lực"; không có "invite-form", "invite-username"
  When tôi mở đường dẫn của L2, rồi "/invite/khong-co-link-nay"
  Then cả hai đều hiện "invite-unavailable", không có "invite-form"
  When tôi bấm "invite-go-login"
  Then URL là "/login"

Scenario: AC-17 E2E: link bị dừng trong lúc đang điền form
  Given link L; người nhận đã mở đường dẫn của L và thấy "invite-form"
  When admin dừng L (request context riêng có cookie admin), rồi tôi điền hợp lệ và bấm "invite-submit"
  Then "invite-unavailable" hiện; "invite-form" biến mất; URL vẫn "/invite/<token>"
  And đăng nhập "dong-nghiep" ở "/login" → "login-error" (sai username hoặc mật khẩu)

Scenario: AC-18 E2E: username đã có tài khoản (không phân biệt hoa thường)
  Given link L; người nhận mở đường dẫn của L
  When tôi nhập "FAKE-USER" và mật khẩu hợp lệ, bấm "invite-submit"
  Then "invite-error" hiện, chứa "Username này đã có tài khoản"; "invite-username" được focus; URL vẫn "/invite/<token>"
  When tôi đổi username thành "dong-nghiep" rồi bấm "invite-submit"
  Then URL là "/"; "sidebar-user" là "dong-nghiep"

Scenario: AC-19 E2E: kiểm ở web trước khi gửi
  Given link L; người nhận mở đường dẫn của L
  When tôi nhập "dong-nghiep", mật khẩu "ngan" ở cả hai ô, bấm "invite-submit"
  Then "invite-error" chứa "ít nhất 10 ký tự"; "invite-password" được focus
  When mật khẩu hợp lệ nhưng "invite-password-confirm" khác
  Then "invite-error" chứa "không khớp"; "invite-password-confirm" được focus
  And không có tài khoản "dong-nghiep" (đăng nhập ở request riêng → 401)

Scenario: AC-20 E2E: người đang đăng nhập mở link mời
  Given link L; trình duyệt vẫn có cookie admin "fake-user"
  When tôi mở đường dẫn của L
  Then "invite-signed-in" hiện, chứa "fake-user"; không có "invite-form"; không có "app-sidebar"
  When tôi bấm "invite-go-home"
  Then URL là "/"
  When tôi mở lại đường dẫn của L và bấm "invite-sign-out"
  Then "invite-form" hiện; URL vẫn "/invite/<token>"; GET /api/session → state "anonymous"

Scenario: AC-21 E2E: quyền là mẫu, admin thấy số người đã vào
  Given link L với "Fake Project"; người nhận tạo tài khoản "dong-nghiep" qua L rồi đăng xuất
  When admin dừng L (request context riêng), rồi tôi đăng nhập "dong-nghiep" ở "/login"
  Then vào được "/"; sidebar có tool Issue Translator
  When tôi (admin, cookie admin) mở "/admin/invites"
  Then hàng của L có data-status="stopped" và "invite-row-joined" có data-count="1", chứa "1 người đã vào"
  And hàng link mới chưa ai vào có "invite-row-joined" chứa "Chưa ai vào"

Scenario: AC-22 E2E đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** chạy xanh; e2e/specs.lock.json chỉ thêm dòng của 059, không đổi dòng nào khác

Scenario: AC-23 Bảng kiểm Windows (thủ công, không chặn merge)
  Given máy thật chạy bản 058/060 có admin, ít nhất một project, một link đang mời
  When bridge-tools.cmd deploy bản 059
  Then deploy OK; log [storage] có migration lên 17
  And mở link mời trong cửa sổ InPrivate trên chính máy server → trang Tạo tài khoản; tạo "thu-nghiem-059" → vào app, chỉ thấy Issue Translator, không thấy Quản trị
  And màn Link mời của admin hiện "1 người đã vào"; dừng link → mở lại link → "Link mời không còn hiệu lực"; "thu-nghiem-059" vẫn đăng nhập được
  And app.log có INVITE_SIGNUP, INVITE_SIGNUP_FAIL reason=stopped, không có token, mật khẩu
  When bridge-tools.cmd rollback rồi deploy lại
  Then cả hai OK; RollbackDbPlan = restore (user_version 17 > 16), cảnh báo mất dữ liệu như ADR-0027
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/identity-access/domain/invite.test.ts` |
| AC-2 | unit | `apps/app/src/contexts/identity-access/domain/login-throttle.test.ts`, `apps/app/src/contexts/identity-access/application/login-throttle.test.ts` |
| AC-3 | unit (SQLite `:memory:` + file tạm) | test migration hiện có (`apps/app/src/shared/infrastructure/sqlite/`), `apps/app/src/contexts/identity-access/infrastructure/sqlite-invite-repository.test.ts` |
| AC-4 … AC-7 | unit | `apps/app/src/contexts/identity-access/application/sign-up-with-invite.test.ts` (mới), `apps/app/src/contexts/identity-access/application/invites.test.ts` |
| AC-8 | unit | `apps/app/src/server/api-route.test.ts` |
| AC-9 … AC-12 | unit (HTTP `app.request`) | `apps/app/src/server/identity/invite-signup-api.test.ts` (mới), `apps/app/src/server/identity/invite-api.test.ts`, `apps/app/src/server/identity/auth-line.test.ts` |
| AC-13 | unit | `apps/app/src/test-harness/identity.test.ts` |
| AC-14 | unit (web) | `apps/app/web/src/app/identity/session-guard.test.ts`, `apps/app/web/src/app/identity/identity-copy.test.ts`, `apps/app/web/src/app/identity/invite-page-logic.test.ts` (mới) |
| AC-15 … AC-21 | e2e | `e2e/specs/059-invite-signup.spec.ts` (mới) |
| AC-22 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-23 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm tạo tài khoản qua link mời (059)" |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Tạo tài khoản qua link mời** (`SignUpWithInvite`), **Trang link mời** (`/invite/<token>`), **Link nguồn** (`invite_signup`), **Số người đã vào** (`joinedCount`), **Giới hạn tạo tài khoản** (`SignupThrottle`), **Link không còn hiệu lực** (`invite_unavailable`).
- Aggregate / invariant: tài khoản qua link luôn `member`, `mustChangePassword` 0; chỉ link `active` **tại thời điểm ghi** tạo được tài khoản (kiểm lại trong giao dịch); quyền mẫu chép một lần, không ràng buộc về sau; mỗi tài khoản tối đa một link nguồn; tạo tài khoản + quyền + link nguồn + phiên trong một `UnitOfWork`; API không phân biệt link sai/dừng/hết hạn. Không event mới.
- Port đổi: `InviteRepository` thêm `findByToken`, `recordSignup`, `signupCounts`. Không port mới. Hàm throttle tham số hoá.
- Migration: `0017-invite-signup.sql`.
- Bounded context: `docs/domain/bounded-contexts/identity-access.md` (mục "Tạo tài khoản qua link mời (059)", đã thêm draft).
- ADR: **ADR-0034 (Proposed)** `docs/architecture/adr/0034-invite-signup-public-route.md` (route công khai tạo tài khoản, một mã lỗi cho mọi link không dùng được, giới hạn theo địa chỉ, link nguồn bảng riêng, không kiểm tồn tại trên GHES).

## UI (nếu có)
Đề xuất đủ để bỏ bước Design Artifact (Câu hỏi 12). Khung: `AuthPage` (`testId="invite-page"`, `width="setup"`), form theo mẫu `SetupForm` (`TextField`, `Notice`, `FormErrorNotice`, `Button`, `auth-form.module.css`). Không màu/token mới.

### Trạng thái và `data-testid`
| Trạng thái | Nội dung |
|---|---|
| Đang tải | `p.t-body` `invite-loading` |
| Lỗi tải (mạng/5xx) | `Notice` error `role="alert"` `invite-load-error` + nút "Thử lại" (`invite-load-retry`) |
| Không còn hiệu lực | `Notice` warning `role="note"` `invite-unavailable` + nút ghost `invite-go-login` (→ `/login`) |
| Đã đăng nhập | `Notice` default `invite-signed-in` + nút primary `invite-go-home` (→ `/`) + nút secondary `invite-sign-out` (gọi `DELETE /api/session`, xoá cache phiên, ở lại trang, hiện form) |
| Form | `form` `invite-form`: đoạn mở đầu; khối quyền `invite-grants` (`ul`, mỗi tool một `li` `invite-grant` `data-tool`); `TextField` `invite-username`, `invite-password`, `invite-password-confirm`; `Notice` warning `invite-password-warning`; `FormErrorNotice` `invite-error` (`id="invite-error"`, `aria-describedby` của ô username khi có lỗi); nút primary `invite-submit` (`aria-busy` khi chờ); dòng `t-meta` `invite-login-hint` có link `invite-login-link` (→ `/login`) |

Màn Link mời (058): trong dòng meta của `invite-row`, thêm `span` `invite-row-joined` (`data-count`).

### Copy
| Chỗ | Copy |
|---|---|
| h1 (mọi trạng thái) | Tạo tài khoản |
| `invite-loading` | Đang kiểm tra link mời… |
| `invite-load-error` | Không kết nối được app. · Kiểm tra app còn đang chạy rồi thử lại. · Thử lại |
| `invite-unavailable` | Tiêu đề: Link mời không còn hiệu lực · Link có thể đã bị dừng, đã hết hạn hoặc bị chép thiếu. Nhờ người gửi link tạo link mới cho bạn. · Nút: Đi tới đăng nhập |
| `invite-signed-in` | Bạn đang đăng nhập với tài khoản **{username}**. · Link mời dùng để tạo tài khoản mới cho người chưa có tài khoản. · Nút: Về trang chính / Đăng xuất để tạo tài khoản khác |
| Mở đầu form | Bạn được mời dùng Bridge Tools. Tạo tài khoản để xem: |
| `invite-grant` | {tên tool}: {project 1}, {project 2} (project = `title ?? ref`); tool không có project nào đang theo dõi hoặc `scope: "none"`: chỉ {tên tool} |
| `invite-username` | Nhãn: Username GitHub · Gợi ý: Nhập đúng username GitHub của bạn; đây là tên đăng nhập. |
| `invite-password` | Nhãn: Mật khẩu · Gợi ý: Ít nhất 10 ký tự, khác username. |
| `invite-password-confirm` | Nhãn: Nhập lại mật khẩu |
| `invite-password-warning` | Tiêu đề: Không dùng lại mật khẩu công ty · App chạy qua HTTP, mật khẩu không được mã hoá khi gửi đi. Đặt một mật khẩu chỉ dùng cho Bridge Tools. (giống `setup-password-warning`) |
| `invite-submit` | Tạo tài khoản và đăng nhập / chờ: Đang tạo tài khoản… |
| `invite-login-hint` | Đã có tài khoản? **Đăng nhập** |
| Lỗi web | như `validateSetup` (029): Nhập username GitHub. / Mật khẩu cần ít nhất 10 ký tự. / Mật khẩu tối đa 128 ký tự. / Hai mật khẩu không khớp. |
| `username_taken` | Username này đã có tài khoản. · Nếu đó là bạn, hãy đăng nhập. Nếu không, kiểm tra lại username GitHub. · Nút ghost: Đi tới đăng nhập |
| `too_many_attempts` | Thử quá nhiều lần. Thử lại sau {n} phút. · Việc tạo tài khoản tạm khoá trên máy này. |
| `invalid_username`, mã mật khẩu, `invalid_input`, mạng | như `setupServerError` / `NETWORK_ERROR` của 029 |
| `invite-row-joined` (058) | `{n} người đã vào` · `n = 0`: Chưa ai vào |

## Ngoài phạm vi
- Kiểm username GitHub tồn tại trên GHES, xác minh OAuth GHES (dưới đường cắt; Câu hỏi 3).
- Admin duyệt tài khoản qua link, báo admin khi có người vào, khoá mọi tài khoản của một link (dưới đường cắt epic).
- Màn Thành viên, sửa username, sửa quyền từng member, hiện "vào qua link nào" (033).
- Địa chỉ LAN, allowlist `Host` cho `/invite/*` (032).
- Giới hạn số người mỗi link (GATE 4: không giới hạn); captcha; giới hạn `GET` xem trước.
- Hiện hạn dùng hay người tạo trên trang link mời.

## Câu hỏi mở
(Người dùng uỷ quyền orchestrator quyết; mỗi câu kèm khuyến nghị.)
- [ ] **1. Tạo xong tự đăng nhập hay về `/login`.** **Khuyến nghị: tự đăng nhập**, chuyển `/` (epic M2 dòng 059 "đăng nhập luôn"; giống `/setup`). Về `/login` bắt gõ lại mật khẩu, không thêm an toàn.
- [ ] **2. Một mã cho mọi link không dùng được (sai/dừng/hết hạn).** **Khuyến nghị: một mã `invite_unavailable` (404), một thông báo**, lý do chỉ vào log (epic: "không còn hiệu lực"). Phương án khác: tách "hết hạn" / "đã dừng" để người nhận biết hỏi admin gì (lộ trạng thái link cho người cầm token cũ; ít giá trị).
- [ ] **3. Kiểm username GitHub tồn tại.** **Khuyến nghị: không làm ở 059**, chỉ kiểm định dạng + trùng; ghi dưới đường cắt cùng OAuth GHES (Phản biện 4: biến trang công khai thành máy dò danh bạ GHES, thêm phụ thuộc `gh`, giá trị thấp). Nếu muốn làm: port `GitHubUserDirectory.exists(login)` bọc `gh api users/<login>` (Cần kiểm chứng trên GHES 3.20), lỗi `gh` → bỏ qua kiểm (không chặn tạo tài khoản).
- [ ] **4. Giới hạn tốc độ.** **Khuyến nghị: 10 lần gửi form / 15 phút / địa chỉ client, tính cả lần thành công, trong bộ nhớ** (D-5); `GET` xem trước không giới hạn (token 256 bit). Phương án khác: giới hạn theo link (một link lộ bị chặn sau N tài khoản/giờ; phạt cả nhóm thật khi admin gửi link cho cả team cùng lúc).
- [ ] **5. Username trùng.** **Khuyến nghị: không phân biệt hoa thường** (dùng `usernameKey` của 029, đã có `UNIQUE`); thông báo rõ "đã có tài khoản" kèm nút đăng nhập (Phản biện 5).
- [ ] **6. Người đang đăng nhập mở link.** **Khuyến nghị: trang báo "đang đăng nhập là X"** + "Về trang chính" + "Đăng xuất để tạo tài khoản khác" (D-8). Phương án khác: chuyển thẳng `/` (admin tự thử link sẽ không hiểu vì sao link "không chạy").
- [ ] **7. Lưu link nguồn.** **Khuyến nghị: bảng riêng `invite_signup`** (migration 0017), tránh vòng khoá ngoại; 033 đọc lại. Phương án khác: cột `user_account.invite_id` (gọn hơn khi truy vấn, nhưng vòng khoá ngoại với `invite_link.created_by`, phải sửa thứ tự dọn harness).
- [ ] **8. Link có project đã thôi theo dõi.** **Khuyến nghị: vẫn tạo tài khoản, chép nguyên quyền mẫu** (058 D-6); trang chỉ liệt kê project đang theo dõi. Nếu mọi project trong link đã thôi theo dõi thì khối quyền chỉ hiện tên tool (không chặn; admin tự dừng link).
- [ ] **9. Link hết hạn/bị dừng giữa lúc điền form.** **Khuyến nghị: kiểm lại trạng thái trong giao dịch lúc ghi** (D-3 bước 5), trả `invite_unavailable`, trang chuyển sang "không còn hiệu lực" (AC-17). Không có "ân hạn".
- [ ] **10. Log `[auth]`.** **Khuyến nghị:** `INVITE_SIGNUP user=… invite=… tools=… projects=<số> from=…` và `INVITE_SIGNUP_FAIL reason=… invite=<id|-> from=…` cho các lý do ở D-6; không token, URL, username đã gõ, mật khẩu, id project; không log lỗi định dạng và `GET`.
- [ ] **11. Cột "số người đã vào" có làm ở 059 không.** **Khuyến nghị: có** (058 đã dời sang đây; dữ liệu có sẵn từ `invite_signup`, một trường DTO + một `span`). Nếu 059 vượt một ngày thì dời sang 033.
- [ ] **12. Bỏ bước Design Artifact.** **Khuyến nghị: bỏ**: trang dùng nguyên khung `AuthPage` + mẫu `SetupForm`, mọi trạng thái/copy/testid đã có ở mục UI; không thành phần, token, bố cục mới. Designer chỉ cần nếu muốn đổi cách hiện khối quyền.
- [ ] **13. Slug.** `059-invite-signup` (giữ).

## Cần kiểm chứng
- Hono `app.request` với `Set-Cookie` ở route công khai `POST` (đã có mẫu `POST /api/setup`): không cần kiểm thêm.
- `ALTER`/`CREATE TABLE … REFERENCES invite_link` khi `PRAGMA foreign_keys = ON` và bảng tham chiếu đã có dữ liệu: `CREATE TABLE` mới không kiểm dữ liệu cũ. Cách kiểm: test migration AC-3 trên DB file có sẵn link mời.
- TanStack Router: route `/invite/$token` với token chứa `-`/`_` (base64url) không bị mã hoá/giải mã sai; cách kiểm: unit router + e2e AC-15.
- Playwright: tạo request context thứ hai mang cookie admin trong khi page là người nhận (AC-17, AC-21): `playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie } })` hoặc `browser.newContext()` thứ hai; e2e-writer chọn, không cần endpoint harness mới.
- (Chỉ khi chốt làm Câu hỏi 3) GHES 3.20 `GET /users/{username}`: 404 với username không có; user bị suspend trả gì; cách kiểm: `gh api users/<login>` trên máy thật (không đưa username ra dịch vụ ngoài).

## Kế hoạch implement
(TDD, mỗi bước một commit; bước nào xong cũng phải `pnpm test` xanh; từ bước 5 chạy `pnpm e2e` xanh không sửa spec cũ.)
1. **Domain Identity:** `signupDecision` trong `domain/invite.ts` (AC-1); tham số hoá `domain/login-throttle.ts` + `SignupThrottle` (instance `LoginThrottle` với giới hạn riêng hoặc lớp con mỏng) (AC-2).
2. **Lưu trữ:** migration `0017-invite-signup.sql` + test nâng cấp từ 16; `SqliteInviteRepository.findByToken`, `recordSignup`, `signupCounts` (AC-3); `/__test__/identity/clear` xoá `invite_signup` đầu tiên; harness `reset` xoá đếm `SignupThrottle` (AC-13).
3. **Application:** `sign-up-with-invite.ts` (`SignUpWithInvite`), `GetInvitePreview` (cùng file hoặc `invites.ts`), `ListInvites` thêm `joinedCount` (AC-4 … AC-7).
4. **HTTP:** `server/identity/invite-signup-api.ts` (`registerInviteSignupApi`), `authLine.inviteSignup/inviteSignupFail`, `InviteDto.joinedCount`; đăng ký trong `server/app.ts`; wiring `composition-root.ts` (thật + fake, chung `clientAddress`, `catalog: GRANTABLE_TOOLS`); bảng `api-route.test.ts` (AC-8 … AC-12).
5. **Docs harness:** cập nhật `docs/architecture/testing-harness.md` (bảng dọn `invite_signup`, đếm giới hạn). Chạy toàn bộ e2e: xanh.
6. **Web:** `app/identity/InvitePage.tsx` + `invite-page-logic.ts` (chọn trạng thái, tên tool) + `api.ts` (`fetchInvitePreview`, `postInviteSignup`) + `identity-copy.ts` (`inviteSignupServerError`) + route trong `routes.ts`; `AuthPage` thêm testId; `session-guard.ts`, `AppShell.tsx`, `session-expiry.ts` miễn `/invite/*`; `app/admin/invites/InviteRow.tsx` + `invite-copy.ts` hiện `invite-row-joined` (AC-14). Chạy e2e 059 (AC-15 … AC-21) + toàn bộ (AC-22), đặc biệt 029, 030, 058, 060.
7. **Docs:** `apps/app/src/CLAUDE.md` (bản đồ `server/identity/invite-signup-api.ts`), `apps/app/web/CLAUDE.md` (trang `/invite/$token` không sidebar, miễn guard), `docs/operations/README.md` (người nhận tạo tài khoản; link lộ → dừng link; xem số người đã vào; giới hạn 10 lần/15 phút; rollback mất tài khoản mới), `docs/spikes/diagnose.md` mục "Kiểm tạo tài khoản qua link mời (059)" (AC-23), `docs/domain/*` bỏ chữ draft, ADR-0034 → Accepted, ADR-0032 ghi chú D-6 (chép quyền không qua `SetUserAccess.set` vì `UnitOfWork` không lồng), roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 23 AC (14 unit, 7 e2e mới, 1 e2e toàn bộ, 1 thủ công), Cần UI: có (đề xuất đủ copy + testid để bỏ Design Artifact). Đề xuất: route công khai `GET /api/invites/:token`, `POST /api/invites/:token/signup`; một mã `invite_unavailable` cho link sai/dừng/hết hạn; kiểm lại trạng thái link trong giao dịch (dừng giữa lúc điền form); tự đăng nhập; giới hạn 10 lần/15 phút/địa chỉ; link nguồn bảng `invite_signup` (migration 0017); `joinedCount` cho màn Link mời; không kiểm tồn tại trên GHES. Phát hiện: hợp đồng 058 D-6 "gọi `SetUserAccess.set` trong cùng `UnitOfWork`" không làm được (`UnitOfWork` không lồng) → chép quyền bằng `checkToolGrants` + `replaceGrants`; guard phiên, `AppShell`, `session-expiry` phải miễn `/invite/*`. 13 câu hỏi mở, đều có khuyến nghị. Thêm thuật ngữ vào `ubiquitous-language.md`, mục 059 trong `bounded-contexts/identity-access.md`, dòng `context-map.md`, ADR-0034 Proposed |
| GATE 1 | 2026-12-09 | Orchestrator (được uỷ quyền) duyệt theo cả 13 khuyến nghị: tự đăng nhập rồi về `/`; một mã `404 invite_unavailable` (lý do chỉ trong log); không kiểm username tồn tại trên GHES (dưới đường cắt cùng OAuth); giới hạn 10 lần gửi/15 phút/địa chỉ (bộ nhớ); trùng username không phân biệt hoa thường; trang `invite-signed-in` cho người đang đăng nhập; bảng `invite_signup` (0017); project thôi theo dõi vẫn chép quyền; kiểm lại link trong giao dịch, không ân hạn; log `INVITE_SIGNUP`/`_FAIL`; làm "số người đã vào" (vượt cỡ thì dời 033); giữ slug. Chấp nhận sửa hợp đồng 058 D-6 (chép quyền bằng `checkToolGrants` + `replaceGrants` trong cùng giao dịch, ghi chú ở ADR-0034). ADR-0034 Proposed tới khi xong |
| 2 Design | 2026-12-09 | Bỏ Design Artifact (khung `AuthPage` + mẫu `SetupPage`); mục UI của analyst (copy + `data-testid`) là hợp đồng |
| 3 Khoá e2e | 2026-12-09 | e2e-writer: 7 test AC-15…AC-21, không cần helper harness mới; đỏ vì thiếu trang `/invite/*`. Orchestrator duyệt GATE 3, chạy `pnpm e2e:lock`. Ghi chú: testid `invite-form` trùng tên với form tạo link của 058 nhưng khác route — chấp nhận |
| 4 Implement lượt 1 | 2026-12-09 | Backend (4 commit): 2393 unit xanh, e2e 216 pass / 7 đỏ (web lượt 2). Orchestrator chấp nhận: `Deps.inviteSignup` tách khỏi `InviteApiDeps`; lỗi mang `inviteId`/`reason` cho log; token sai dạng ở POST vẫn tính throttle và log `reason=unknown invite=-` |
| 4 Implement lượt 2 | 2026-12-09 | Web + docs (2 commit): trang `/invite/$token` 5 trạng thái, miễn guard/AppShell/session-expiry, `invite-row-joined`; docs vận hành, diagnose, bản đồ backend/web, domain, ghi chú ADR-0032. Chấp nhận: `hasSidebar` tách `shell/shell-layout.ts` |
| 5 Verify | 2026-12-09 | Orchestrator chạy `pnpm verify`: 2399 unit, lock OK (24 file), 223 e2e xanh |
| 6 Review | 2026-12-09 | APPROVE, không must-fix. Orchestrator quyết sửa hết: đăng xuất ở trang link mời theo mẫu `UserBlock` + dọn cache (giữ query phiên và invite); test 15 POST song song (đúng 10 qua); `signupCountOf`; spec D-6/ADR-0034 ghi token sai dạng vẫn tính throttle. Sau sửa `pnpm verify`: 2401 unit, lock OK, 223 e2e xanh |
| 7 Done | 2026-12-09 | Spec done, roadmap ✅, ADR-0034 Accepted; không tạo PR (rule phiên). Chờ user: bảng kiểm Windows AC-23 (`docs/spikes/diagnose.md` mục "Kiểm tạo tài khoản qua link mời (059)") |
