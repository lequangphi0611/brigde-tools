# 033 — Màn Thành viên: danh sách, sửa quyền, khoá/mở, đặt lại mật khẩu, sửa username

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); màn thứ hai của khu Quản trị (tool hệ thống `admin`, 058)
- Context: **Identity & Access** (trạng thái khoá tài khoản, migration `0018`; use case quản trị tài khoản theo id; đọc danh sách thành viên); HTTP nền tảng `apps/app/src/server/identity/` (route `/api/admin/members*`, `tool: "admin"`); web shell `apps/app/web/src/app/admin/members/` + mục "Thành viên" trên sidebar; chạm `cli/user/` (thêm cột `locked=` vào `user list`)
- Cần UI: **có** (màn `/admin/members`: danh sách + bốn thao tác trên từng hàng; mục UI chờ bước design, xem "Yêu cầu cho designer")

> **Nguồn:** dòng 033 của `docs/product/roadmap.md` và `docs/product/epics/platform.md` (M2, replan 2026-12-08 và 2026-12-09): "Màn Thành viên trong khu Quản trị: danh sách (username GitHub, vai trò, trạng thái, vào qua link nào, lần đăng nhập cuối); sửa tool và project cho từng member (dùng lại bộ chọn của 058); khoá/mở (thu hồi phiên); đặt lại mật khẩu (mật khẩu tạm + buộc đổi, cơ chế 060); sửa username GitHub; nhiều admin … Vượt M thì tách phần nhiều admin sang số mới. Lắp `ResetPassword`/`ListAccounts` (060) vào nhánh adapter thật. 'Vào qua link nào' dùng `invite_signup` của 059". Phụ thuộc 058 ✅, 060 ✅ (và 059 ✅ cho link nguồn).
>
> **Phần tách sang 062 (đề xuất, Câu hỏi 1):** nhiều admin: nâng member lên admin, hạ admin xuống member, thao tác (khoá, đặt lại mật khẩu) của admin này lên admin khác, luật "không hạ/khoá admin cuối", "không tự hạ/khoá mình", log `ROLE_CHANGED`. 033 chỉ thao tác lên tài khoản **member**; hàng admin chỉ sửa được username. Xem mục "Phần tách: 062".
>
> **Đã chốt ở epic, 029, 030, 058, 059, 060 (không hỏi lại):** username = username GitHub tự khai, duy nhất không phân biệt hoa thường, không dùng để phân quyền; admin có mọi quyền ngầm định, không có hàng quyền (ADR-0031); quyền và vai trò đọc lại từ DB mỗi request, thu hồi quyền có hiệu lực ở request kế tiếp không cần thu hồi phiên; phiên lưu phía server, thu hồi = xoá hàng (ADR-0030); khu Quản trị là tool hệ thống `admin`, member nhận `403` ở mọi `/api/admin/*` (ADR-0032); link mời không cấp admin, quyền mẫu chép một lần (059); `ResetPassword` = mật khẩu tạm + bật buộc đổi + xoá mọi phiên trong một giao dịch, mật khẩu tạm không vào log (060, ADR-0033); không có CLI quản trị (CLI chỉ khôi phục).

## User story
Là admin chạy Bridge Tools, tôi muốn xem mọi tài khoản trên một màn Thành viên (username GitHub, vai trò, trạng thái, vào qua link mời nào, lần đăng nhập cuối) và với từng member: sửa tool + project được xem, khoá/mở tài khoản, đặt lại mật khẩu, sửa username GitHub gõ sai, để quản lý đồng nghiệp trên UI mà không phải dùng CLI hay sửa DB, và chặn được ngay một người khi cần.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 058 là link mời (phía admin), 059 là tạo tài khoản qua link, 060 là lõi đặt lại + CLI khôi phục; 033 là nơi duy nhất sửa tài khoản đã có trên web (ADR-0031 mục 8 bỏ CLI quản trị, trỏ tới 033). 031 (lọc dữ liệu translator theo project) độc lập: 033 ghi quyền, 031 đọc.
2. **Cỡ: story như nguồn ghi vượt M rõ.** Đếm việc: migration + trạng thái khoá ảnh hưởng `LogIn`/`ResolveSession` + 5 use case ghi + 1 use case đọc ghép 3 nguồn (tài khoản, quyền, link nguồn + trạng thái link + tên project) + 6 route + log + web (một màn danh sách, bộ chọn quyền tách từ 058, 4 luồng thao tác có xác nhận/kết quả) + **nhiều admin** (nâng/hạ, luật admin cuối đếm admin chưa khoá, cấm tự thao tác, đồng thời hai admin cùng hạ nhau, ảnh hưởng `GET /api/session` và sidebar của người bị hạ đang mở trang). Ước lượng ~2 ngày. **Đề xuất tách phần nhiều admin sang 062** (số lớn nhất trong `docs/features` + roadmap là 061). Sau khi tách, 033 vẫn sát trần M (~1–1,5 ngày); nếu vượt thì tách tiếp như 058: server + harness (AC-1 … AC-13) trước, web (AC-14 … AC-22) sau (Câu hỏi 2).
3. **Tách sạch được vì trước 062 không có admin thứ hai ở nhánh thật:** thiết lập admin chạy đúng một lần (029), link mời không bao giờ cấp admin (058/059). Vậy nếu 033 **chỉ cho thao tác lên member** (hàng admin chỉ sửa username), mọi luật "admin cuối", "tự khoá/tự hạ" không phát sinh: admin không bao giờ bị khoá, mất vai trò hay bị đặt lại mật khẩu trên web ở 033. Đặt lại mật khẩu admin vẫn có CLI khôi phục (060).
4. **"Thu hồi phiên khi khoá/hạ quyền/đặt lại mật khẩu/đổi quyền" (orchestrator nêu):** khoá và đặt lại mật khẩu **phải** thu hồi (người bị khoá không được dùng phiên cũ; đặt lại đã thu hồi ở 060). Đổi quyền và hạ admin **không cần** thu hồi: vai trò và quyền đọc lại từ DB mỗi request (ADR-0031), request kế tiếp đã bị từ chối `403`; thu hồi thêm chỉ làm người bị đổi quyền phải đăng nhập lại vô cớ. Sửa username không thu hồi (phiên gắn `userId`). Đề xuất như vậy (Câu hỏi 3).
5. **Khoá cần thêm trạng thái lưu, và chặn ở hai chỗ.** Xoá phiên lúc khoá chưa đủ: (a) `LogIn` phải từ chối tài khoản đã khoá, kiểm lại **trong** `UnitOfWork` (scrypt chạy ngoài giao dịch: khoá xảy ra giữa lúc so mật khẩu và lúc cấp phiên thì vẫn không được cấp phiên); (b) `ResolveSession` trả `null` cho tài khoản đã khoá (lưới cuối nếu có phiên lọt). DB hiện **chưa có** cột khoá → migration `0018` (`locked_at`). "Lần đăng nhập cuối" **đã có** (`user_account.last_login_at`, 0013; `LogIn` ghi) → không cần migration cho phần này.
6. **Bẫy: member bị khoá tự tạo tài khoản mới bằng chính link mời cũ** nếu link vẫn đang mời (link dùng nhiều lần). Khoá tài khoản không dừng link (GATE 4: link và tài khoản độc lập). Đề xuất: khung xác nhận khoá nhắc "Link mời #N người này đã dùng vẫn đang mời…" khi link nguồn còn `active`, kèm đường tới màn Link mời; không tự dừng link (Câu hỏi 7).
7. **Thông báo khi tài khoản đã khoá đăng nhập:** trả `invalid_credentials` chung thì người dùng không hiểu vì sao; trả `account_locked` trước khi kiểm mật khẩu thì lộ "username này tồn tại và bị khoá". Đề xuất: chỉ báo `account_locked` **khi mật khẩu đúng** (người không biết mật khẩu vẫn chỉ thấy "sai username hoặc mật khẩu") (Câu hỏi 4).
8. **Đặt lại mật khẩu trên web làm mật khẩu tạm đi qua HTTP và màn hình admin.** Khác CLI (stdout trên máy server). Sau 032 (HTTP qua LAN, rủi ro đã chấp nhận ở GATE 2) mật khẩu tạm đi trên mạng nội bộ một lần, rồi admin chuyển cho member qua chat. Biện pháp: trả đúng một lần trong response `POST`, `Cache-Control: no-store`, không vào log, không lưu ở client (chỉ trong state của component, rời màn là mất), buộc đổi ở lần đăng nhập kế tiếp. **Hạn của mật khẩu tạm (060 Câu hỏi 4 để 033 xem lại):** mật khẩu tạm chưa dùng nằm trong lịch sử chat là mật khẩu thật vô hạn. Thêm hạn cần cột + nhánh lỗi đăng nhập mới + copy + CLI. Đề xuất **chưa thêm hạn ở 033** (trước 032 chỉ loopback; admin có thể đặt lại lần nữa để vô hiệu mật khẩu tạm cũ), ghi rủi ro để 032 quyết (Câu hỏi 5).
9. **Thao tác theo `userId`, không theo username.** `ResetPassword.reset(username)` của 060 tra theo username: khi màn Thành viên cũng sửa được username, gọi theo username có thể nhắm nhầm người (tab cũ). Đề xuất thêm `ResetPassword.resetById(userId)` dùng chung lõi; mọi route `/api/admin/members/:id/*` theo id.
10. **Đồng thời (hai admin, hoặc một admin hai tab).** Ở 033 chỉ có một admin thật nhưng vẫn có hai tab. Mỗi thao tác là một giao dịch `BEGIN IMMEDIATE` (tuần tự với nhau); khoá/mở idempotent; username trùng do tab khác vừa đặt → `409 username_taken` (kiểm trong giao dịch, `UNIQUE` là lưới cuối); sửa quyền là thay toàn bộ → **ghi sau thắng** (không khoá lạc quan). Web tải lại danh sách sau mỗi thao tác và khi cửa sổ được focus lại. Luật đồng thời khó (hai admin hạ nhau cùng lúc) thuộc 062 (Câu hỏi 9).
11. **"Dùng lại bộ chọn của 058":** bộ chọn project đang nằm trong `CreateInviteForm.tsx` với `data-testid` `invite-project-option` mà e2e 058 đã khoá. Phải tách thành component dùng chung nhận tiền tố testid; giữ nguyên DOM/testid của màn Link mời. Ngữ nghĩa giữ như 058: translator được cấp **khi và chỉ khi** chọn ≥ 1 project (bỏ hết project = thu hồi translator) (Câu hỏi 8).
12. **Sidebar thêm mục "Thành viên"**: e2e đã khoá kiểm cấu trúc sidebar (008 AC-31/32, 048 AC-24, 049 AC-2 thanh ngang ở 720px cao < 450px, 058 AC-15 `/admin` → `/admin/invites`). Thêm một mục con trong tool "Quản trị" không đổi các assert **nếu** thanh ngang ở 720px vẫn < 450px và `/admin` vẫn chuyển `/admin/invites`. Designer kiểm, implementer chạy lại các spec đó.
13. **Lắp nhánh thật (replan 2026-12-09):** `wireIdentity` dùng chung cho thật và fake, nhưng hiện chưa dựng `ResetPassword`/`ListAccounts` (060 chỉ lắp vào harness và CLI). 033 dựng chúng trong `wireIdentity` với `CryptoTemporaryPasswords` ở **cả hai nhánh** (không phải hệ ngoài; e2e đọc mật khẩu tạm từ UI), harness `/__test__/identity/reset-password` giữ `FixedTemporaryPasswords` riêng như cũ.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Domain Identity
- `UserAccount` thêm `lockedAt: string | null` (ISO UTC từ `Clock`; `null` = không khoá).
- **Trạng thái tài khoản** (tính, không lưu) `accountStatusOf(account)`: `locked` (ưu tiên) | `password_change_required` (`mustChangePassword`) | `active`. Web hiện: Đã khoá / Chờ đổi mật khẩu / Đang hoạt động.
- **Quyết định thao tác quản trị** `memberActionDecision(actorId, target, action)` (thuần), `action ∈ { "set_access", "lock", "unlock", "reset_password", "change_username" }`:
  - `change_username`: luôn được (kể cả hàng admin, kể cả chính mình).
  - Hành động khác: `target.id === actorId` → `cannot_target_self`; `target.role === "admin"` → `target_is_admin` (062 nới luật này); còn lại → ok.
- `loginLockDecision`: tài khoản `lockedAt ≠ null` → `account_locked` (chỉ xét **sau** khi mật khẩu đúng).

### D-2. Migration `0018-account-lock.sql`
```sql
-- 033 (ADR-0035): khoá tài khoản. NULL = không khoá. Thời gian ISO UTC từ Clock.
ALTER TABLE user_account ADD COLUMN locked_at TEXT;
```
- Không lưu "ai khoá" (dấu vết ở log `[auth]`); không thêm khoá ngoại tự tham chiếu (giữ `/__test__/identity/clear` đơn giản).
- Rollback về bản trước 033: `user_version 18 > 17` → `RollbackDbPlan = restore` (ADR-0027).
- "Lần đăng nhập cuối" dùng `last_login_at` có sẵn (0013). "Vào qua link nào" dùng `invite_signup` (0017).

### D-3. Port và use case (Identity, `contexts/identity-access/application/`)
- `UserAccountRepository` thêm: `lock(id, at)`, `unlock(id)`, `changeUsername(id, username, usernameKey)` (`usernameKey` trùng tài khoản khác thì ném lỗi `UNIQUE`; use case dịch thành `username_taken`); `findById`/`list` trả `lockedAt`.
- `InviteRepository` thêm `signupSources(): ReadonlyMap<UserId, InviteId>` (đọc `invite_signup`).
- Mọi use case ghi dưới đây nhận `actor: UserId` (admin hiện tại), tra tài khoản đích **trong** `UnitOfWork`, áp `memberActionDecision`; trả `member_not_found` khi không có. Không event mới (không context nào cần nghe).
  - **`SetMemberAccess.set(actor, userId, grants)`**: luật D-1, rồi `checkToolGrants` + `replaceGrants` trong cùng `UnitOfWork` (không gọi `SetUserAccess.set` vì `UnitOfWork` không lồng, mẫu 059). Lỗi: mã của `checkToolGrants`. `tools: []` hợp lệ (thu hồi mọi tool). Không kiểm project tồn tại (030 Câu hỏi 4; UI chỉ đưa project đang theo dõi + project đã cấp). Không thu hồi phiên.
  - **`LockAccount.lock(actor, userId)`**: đã khoá → `{ changed: false, revoked: 0 }` (idempotent, không ghi); chưa → `lock(now)`, `deleteExpired(now)`, `deleteAllOfUser` → `{ changed: true, revoked }`.
  - **`UnlockAccount.unlock(actor, userId)`**: chưa khoá → `{ changed: false }`; đã khoá → `unlock`. Không cấp phiên, không đổi mật khẩu/cờ buộc đổi/quyền.
  - **`ResetMemberPassword.reset(actor, userId)`**: luật D-1 (kiểm trước, ngoài giao dịch, để khỏi băm vô ích), rồi `ResetPassword.resetById(userId)` (060, lõi chung; kiểm lại tồn tại trong `UnitOfWork`). Tài khoản đã khoá vẫn đặt lại được và **vẫn khoá**. Trả `{ temporaryPassword, revoked }`.
  - **`ChangeUsername.change(actor, userId, usernameTyped)`**: `parseUsername` lỗi → `invalid_username`; cùng `usernameKey` với chính nó → cập nhật cách viết hoa nếu khác, `{ changed: username khác }`; `usernameKey` thuộc tài khoản khác → `username_taken`. Không thu hồi phiên, không đổi quyền, project đang xem (khoá theo `user:<id>`), link nguồn, mật khẩu. (Không kiểm "mật khẩu khác username" vì không biết mật khẩu; chấp nhận.)
  - **`ResetPassword.resetById(userId)`** (060): tách lõi dùng chung với `reset(username)`; hợp đồng kết quả giữ nguyên.
- **`ListMembers.list(actor)`** (đọc, một `UnitOfWork` để nhất quán): mọi tài khoản theo `id` tăng dần, mỗi hàng `{ id, username, role, status, lockedAt, mustChangePassword, createdAt, lastLoginAt, activeSessions, isSelf, source, access }`:
  - `source`: `null` (admin đầu tiên, tài khoản tạo bằng harness) hoặc `{ inviteId, createdAt, createdBy (username | null), status }` (trạng thái link tại `Clock`, `inviteStatusAt`).
  - `access`: `{ kind: "full" }` cho admin; `{ kind: "granted", tools: [{ tool, projects: [{ id, title, ref, tracked }] }] }` cho member (tên project qua `GrantableProjectCatalog` như `ListInvites`; project không còn theo dõi → `tracked: false`).
- `LogIn` (029): sau khi mật khẩu đúng, trong `UnitOfWork` đọc lại tài khoản; `lockedAt ≠ null` → `{ ok: false, error: "account_locked" }`, không ghi `lastLoginAt`, không cấp phiên; xoá đếm `LoginThrottle` của khoá đó như đăng nhập đúng (mật khẩu đúng không phải lần đoán sai) (Câu hỏi 4).
- `ResolveSession` (029): tài khoản `lockedAt ≠ null` → `null` (→ `401 unauthenticated`).
- `ListAccounts` (060): thêm `lockedAt` (CLI `user list` in `locked=yes|no`).

### D-4. HTTP (`server/identity/member-api.ts`, `registerMemberApi(api, deps)`, tool hệ thống `admin`)
| Route | Meta | Thân / trả |
|---|---|---|
| `GET /api/admin/members` | `{ tool: "admin", access: "read" }` | `200 { members: MemberDto[] }` |
| `PUT /api/admin/members/:id/access` | `{ tool: "admin", access: "write" }` | Thân `{ tools: [{ tool, projects? }] }` (strict hai cấp). `200 { member: MemberDto }`; `400 invalid_input` / mã của `checkToolGrants` |
| `POST /api/admin/members/:id/lock` | `write` | Thân `{}`. `200 { member }` |
| `POST /api/admin/members/:id/unlock` | `write` | Thân `{}`. `200 { member }` |
| `POST /api/admin/members/:id/reset-password` | `write` | Thân `{}`. `200 { member, temporaryPassword }`, header `Cache-Control: no-store` |
| `PUT /api/admin/members/:id/username` | `write` | Thân `{ username }`. `200 { member }`; `400 invalid_username`; `409 username_taken` |

- Lỗi chung: `404 member_not_found` (kể cả `:id` không phải số nguyên dương); `409 cannot_target_self`; `409 target_is_admin`. Member gọi bất kỳ route nào → `403 forbidden` (tool hệ thống, 030); thứ tự `401` → `403 password_change_required` → `403 forbidden` → `415` → handler giữ nguyên.
- `MemberDto` = hàng của `ListMembers` (D-3), thời gian ISO UTC; không bao giờ có hash, token, mật khẩu tạm (trừ trường `temporaryPassword` riêng của response đặt lại).
- `POST /api/session` (029): tài khoản khoá + mật khẩu đúng → `403 { error: "account_locked" }`.
- Log `[auth]` (`auth-line.ts`), chỉ id, không username, không id project, không mật khẩu tạm, chỉ in khi có thay đổi (riêng `MEMBER_ACCESS_SET` in mỗi lần lưu thành công vì sửa quyền là thay toàn bộ, không so sánh với quyền cũ):
  - `[auth] MEMBER_ACCESS_SET user=<id> by=<id> tools=<ids|-> projects=<số>`
  - `[auth] ACCOUNT_LOCKED user=<id> by=<id> revoked=<n>` / `[auth] ACCOUNT_UNLOCKED user=<id> by=<id>`
  - `[auth] PASSWORD_RESET user=<id> by=<id> revoked=<n>` (cùng dạng dòng harness 060 `by=harness`)
  - `[auth] USERNAME_CHANGED user=<id> by=<id>`
  - `[auth] LOGIN_FAIL reason=account_locked from=<địa chỉ>`
  - Thao tác bị từ chối (`cannot_target_self`, `target_is_admin`, `username_taken`) không log (không phải sự kiện bảo mật; trả lỗi cho UI).
- `inviteBaseUrl` không dùng (DTO không có URL link mời).

### D-5. Composition root
- `wireIdentity` (dùng chung thật + fake) dựng `ListMembers`, `SetMemberAccess`, `LockAccount`, `UnlockAccount`, `ResetMemberPassword` (với `ResetPassword` + `CryptoTemporaryPasswords`), `ChangeUsername`; trả `members: MemberApiDeps`; `server/app.ts` thêm một dòng `registerMemberApi`. Đây là phần "lắp `ResetPassword`/`ListAccounts` vào nhánh adapter thật" của replan 2026-12-09.
- Harness: không cần endpoint mới. E2E tạo member bằng `harness.createAccount` + `harness.setAccess`, tạo member "vào qua link" bằng `POST /api/admin/invites` rồi `POST /api/invites/:token/signup` từ **một `APIRequestContext` riêng** (không dùng `page.request` vì response đặt cookie phiên đè cookie admin), lần đăng nhập cuối bằng `POST /api/session` từ context riêng tại giờ `harness.setClock`. `/__test__/identity/clear` không đổi (cột mới, không bảng mới).

### D-6. Web (`apps/app/web/src/app/admin/`)
- `tool.ts`: `nav` thêm `{ label: "Thành viên", to: "/admin/members", testId: "nav-admin-members", activeOn: ["/admin/members"] }` **sau** "Link mời"; `/admin` vẫn chuyển `/admin/invites` (058 AC-15 đã khoá) (Câu hỏi 10).
- `routes.ts`: `/admin/members` với `requireTool("admin")`.
- `members/`: trang, `api.ts`, hook (`["admin","members"]`, `refetchOnWindowFocus: true`), logic thuần + test (nhãn trạng thái, nhãn link nguồn, chuyển `access` ↔ lựa chọn bộ chọn, thân `PUT access`, hàng có thao tác nào).
- Bộ chọn project tách từ `invites/CreateInviteForm.tsx` thành component dùng chung (vd. `admin/shared/GrantPicker.tsx`) nhận tiền tố `data-testid`; màn Link mời giữ nguyên DOM và testid. Ở màn Thành viên, project đã cấp mà không còn theo dõi hiện thêm, đã chọn, nhãn "{ref} (đã thôi theo dõi)", bỏ chọn được.
- Sau mỗi mutation: `invalidateQueries(["admin","members"])`; lỗi `409`/`404` → báo tại hàng + tải lại danh sách. Admin sửa username của chính mình → tải lại phiên (`GET /api/session`) để khối người dùng ở sidebar đổi tên.
- `/login`: `account_locked` → `login-error` "Tài khoản đã bị khoá. Liên hệ admin để mở lại." (copy chốt ở design).
- Member mở `/admin/members` → `no-access-page` `data-reason="tool"` `data-tool="admin"` như 058.

## Yêu cầu cho designer (mục UI để trống tới GATE 2)
Màn và state cần vẽ (testid đề xuất là hợp đồng cho e2e-writer, designer được đổi tên trước GATE 2):
1. **Sidebar admin**: mục con "Thành viên" (`nav-admin-members`, `aria-current="page"` ở `/admin/members`) dưới "Link mời"; kiểm 720px (thanh ngang < 450px), dark.
2. **Trang `/admin/members`** (`admin-members-page`), h1 "Thành viên": danh sách `member-list`, hàng `member-row` (`data-member-id`, `data-role`, `data-status` = `active|locked|password_change_required`) gồm: username (`member-username`), nhãn "Bạn" cho chính mình (`member-self`), vai trò (`member-role`), trạng thái (`member-status`), vào qua (`member-source`: "Link mời #N · tạo dd/mm bởi X · Đang mời/Đã dừng/Hết hạn" hoặc "Không qua link mời"), lần đăng nhập cuối (`member-last-login`: thời gian hoặc "Chưa đăng nhập"), quyền (`member-access`: "Mọi quyền" cho admin; "Issue Translator · project…" hoặc "Chưa được cấp tool nào" cho member). Số phiên đang mở: tuỳ designer (có trong DTO).
3. **State danh sách**: đang tải `member-list-loading`; lỗi `member-list-error` + `member-list-retry`; **chỉ có mình admin** `member-list-only-self` (hàng của admin vẫn hiện, kèm câu hướng dẫn + đường tới `/admin/invites`).
4. **Thao tác trên hàng member** (hàng admin không có, trừ sửa username): `member-edit-access`, `member-lock` | `member-unlock`, `member-reset-password`, `member-edit-username`. Một hàng chỉ mở một vùng thao tác tại một thời điểm.
5. **Sửa quyền** (`member-access-editor`): bộ chọn project dùng lại từ 058 (`member-access-project-option`, `data-project-id`), project đã thôi theo dõi, không có project đang theo dõi nào, đang tải / lỗi tải danh mục; nút `member-access-save` / `member-access-cancel`; lỗi `member-access-error`. Câu giải thích "bỏ hết project = không còn dùng Issue Translator".
6. **Khoá** (xác nhận tại hàng, mẫu `invite-stop` 058): `member-lock-group`, `member-lock-confirm`, `member-lock-cancel`; câu "mọi phiên đăng nhập bị đăng xuất ngay"; nhắc link nguồn còn đang mời (`member-lock-invite-hint`) khi có. **Mở khoá**: một nút, không xác nhận (Câu hỏi 11).
7. **Đặt lại mật khẩu**: xác nhận (`member-reset-group`, `member-reset-confirm`, `member-reset-cancel`; câu "mật khẩu cũ hết dùng được, mọi phiên bị đăng xuất"); **kết quả một lần** `member-temp-password` (ô `readonly`, đọc bằng `toHaveValue`), `member-temp-password-copy` (cùng cơ chế sao chép + dự phòng Ctrl+C của 058), câu "chỉ hiện một lần; người này phải đặt mật khẩu mới khi đăng nhập; gửi qua kênh riêng", nút `member-temp-password-done` đóng vĩnh viễn.
8. **Sửa username**: ô `member-username-input` (điền sẵn), `member-username-save` / `member-username-cancel`; lỗi `member-username-error` (`invalid_username`, `username_taken`).
9. **Lỗi thao tác chung** tại hàng `member-row-error` (thử lại / danh sách đã được tải lại khi `409`/`404`).
10. **Member** mở URL: `no-access-page` mẫu 058. **720px**: hàng một cột. **Dark**.
11. **`/login`**: thông báo tài khoản đã khoá trong `login-error`.

## UI (GATE 2, duyệt 2026-12-09)

> Bố cục thay bởi 063 (bảng gọn, menu ⋯, hộp thoại): copy và testid giữ; xem `docs/features/063-members-compact-table/spec.md`.

Canvas: https://claude.ai/artifact/BppG6dHS2QueyVLkPbfXRU (gắn "GH Issue Translator Design System"; dùng lại stylesheet + sidebar canvas 058). 14 artboard: Main, AccessEditor, AccessEditor-States, LockUnlock, LockConfirm-NoLink, ResetPassword, Username, Loading, LoadError, OnlySelf, Narrow 720, Dark, Member-NoAccess, Login-Locked.

**Bố cục**
- Sidebar: "Thành viên" (`nav-admin-members`, `aria-current="page"`, icon mới `IconUsers` nét 1.5px) ngay sau "Link mời" trong tool Quản trị. 720px: cùng hàng ngang, thanh ngang < 450px (chạy lại e2e 008 AC-31/32, 048 AC-24, 049 AC-2).
- Trang `main[data-testid=admin-members-page]`, h1 "Thành viên", cột tối đa 880px, dòng giới thiệu `t-meta`, `ul member-list` (viền `--border-subtle`).
- Hàng `member-row` (`data-member-id`, `data-role`, `data-status`): lưới `128px | 1fr`. Trái: nhãn trạng thái chữ `t-label` — Đang hoạt động `--status-ok/-bg`; Chờ đổi mật khẩu `--status-warning/-bg`; Đã khoá `--status-paused` trên `--surface-2` (+ `IconLock` tuỳ chọn; tông trung tính như "Đã dừng" 058, không dùng `--status-failed`). Phải: username `t-body-strong` + chip "Bạn" (`--ai-soft`/`--ai`) + vai trò `t-meta`; quyền `t-body`; nguồn `t-meta`; đăng nhập cuối · số phiên · giờ khoá `t-meta`; hàng nút ghost. 720px: một cột.
- Vùng thao tác: panel `--surface-1`, `--radius-lg`, tối đa `--measure`, dưới cột phải; mỗi hàng mở một vùng; nút mở có `aria-expanded`/`aria-controls`, nền `--surface-2` khi mở; vùng `role="group"`, kết quả mật khẩu tạm `role="region"`.
- Xác nhận: nút primary + Huỷ ghost (mẫu `invite-stop`). Mở khoá không xác nhận.
- Mật khẩu tạm: `input readonly` mono 15px + nút secondary "Sao chép" (cơ chế 058, không `execCommand`; dự phòng chọn sẵn chữ, viền `--ai`, nền `--ai-soft`). Khi kết quả còn hiện, các nút khác của hàng vô hiệu tới khi bấm Xong; state kết quả giữ theo id member, không mất khi danh sách tải lại lúc focus.
- `/login`: `login-error` dạng Notice lỗi (dòng chính + dòng phụ), như lỗi 029.
- Mọi nút hàng `aria-describedby` → username của hàng; lỗi `role="alert"`; ô username lỗi `aria-invalid` + `aria-describedby`.

**Copy chính xác**

| Chỗ | Copy |
|---|---|
| Sidebar / h1 | Thành viên |
| Giới thiệu | Mọi tài khoản của app, theo thứ tự tạo. Với tài khoản admin (kể cả bạn), ở đây chỉ sửa được username. |
| Trạng thái | Đang hoạt động / Đã khoá / Chờ đổi mật khẩu |
| Vai trò | Admin / Thành viên · chip: Bạn |
| Quyền | Mọi quyền · Issue Translator · {title ?? ref}, … · {ref} (đã thôi theo dõi) · Chưa được cấp tool nào |
| Nguồn | Vào qua Link mời #{N} · tạo {dd/MM} bởi {username} · Đang mời\|Đã dừng\|Hết hạn · Không qua link mời |
| Đăng nhập | Đăng nhập lần cuối {formatTime} · Chưa đăng nhập |
| Phiên / khoá | {n} phiên đang mở · Không có phiên nào · Khoá lúc {formatTime} |
| Nút hàng | Sửa quyền · Sửa username · Đặt lại mật khẩu · Khoá tài khoản · Mở khoá |
| Hàng của bạn | Đổi mật khẩu của bạn ở trang Tài khoản. (link `/account`) |
| Sửa quyền | Sửa quyền của {u} · Chọn project người này được xem. Bỏ chọn hết thì người này không còn dùng Issue Translator. · Người này không bị đăng xuất. Quyền mới áp dụng từ lần thao tác kế tiếp của họ. · Lưu quyền / Huỷ |
| Lỗi lưu quyền | Không lưu được quyền, hãy thử lại. |
| Danh mục project | Đang tải danh sách project… · Không tải được danh sách project — Kiểm tra app còn chạy rồi thử lại. · Thử lại · Chưa có project nào đang theo dõi. Thêm project ở Issue Translator để cấp thêm quyền; project đã cấp vẫn hiện bên dưới, bỏ chọn được. |
| Khoá | Khoá tài khoản {u}? · Người này không đăng nhập được nữa và mọi phiên đăng nhập bị đăng xuất ngay. Quyền và dữ liệu giữ nguyên; bạn mở khoá lại được bất cứ lúc nào. · Khoá tài khoản / Huỷ |
| Nhắc link | Link mời #{N} vẫn đang mời · Người này đã vào bằng link đó. Ai có link, kể cả người này, vẫn tạo được tài khoản mới. Dừng link ở màn Link mời nếu cần. · Mở Link mời |
| Đặt lại | Đặt lại mật khẩu cho {u}? · App tạo một mật khẩu tạm. Mật khẩu cũ hết dùng được và mọi phiên đăng nhập của người này bị đăng xuất ngay. Ở lần đăng nhập kế tiếp, người này phải đặt mật khẩu mới. · (đang khoá) Tài khoản đang bị khoá và vẫn khoá sau khi đặt lại. · Đặt lại mật khẩu / Huỷ |
| Mật khẩu tạm | Mật khẩu tạm của {u} · Sao chép · Đã sao chép / Đã chọn sẵn mật khẩu. Nhấn Ctrl+C để sao chép. · Mật khẩu này chỉ hiện một lần: bấm Xong hoặc rời trang là không xem lại được (lỡ mất thì đặt lại lần nữa). Gửi cho {u} qua kênh riêng, không gửi vào nhóm chat. Ở lần đăng nhập kế tiếp, {u} phải đặt mật khẩu mới. · Xong |
| Username | Sửa username của {u} · nhãn: Username GitHub · gợi ý: Sửa khi username GitHub bị gõ sai. Người này đăng nhập bằng username mới, mật khẩu giữ nguyên, không bị đăng xuất. · (chính mình) Bạn đăng nhập bằng username mới từ lần sau. Mật khẩu và phiên hiện tại giữ nguyên. · Lưu username / Huỷ |
| Lỗi username | `username_taken`: Username này đã có người dùng. + Danh sách đã được tải lại. Chọn username khác. · `invalid_username`: dùng lại `USERNAME_RULE` |
| Lỗi tại hàng | 404: Không tìm thấy tài khoản này nữa. Danh sách đã được tải lại. · 409 `cannot_target_self`/`target_is_admin`: Không làm được thao tác này với tài khoản này. Danh sách đã được tải lại. · khác: Không thực hiện được, hãy thử lại. |
| Danh sách | Đang tải danh sách thành viên… · Không tải được danh sách thành viên — Kiểm tra app còn chạy rồi thử lại. · Thử lại |
| Chỉ có mình | Chưa có thành viên nào. · Đồng nghiệp tự tạo tài khoản bằng link mời bạn gửi, rồi hiện ở đây kèm quyền và trạng thái. · Tạo link mời (`/admin/invites`) |
| /login | Tài khoản đã bị khoá. (dòng phụ) Liên hệ admin để mở lại. |
| Member vào `/admin/members` | Không đổi so với 058 (tên tool "Quản trị") |

**data-testid**
- Theo spec: `nav-admin-members`, `admin-members-page`, `member-list`, `member-row`, `member-username`, `member-self`, `member-role`, `member-status`, `member-source`, `member-last-login`, `member-access`, `member-list-loading`, `member-list-error`, `member-list-retry`, `member-list-only-self`, `member-edit-access`, `member-lock`, `member-unlock`, `member-reset-password`, `member-edit-username`, `member-access-editor`, `member-access-project-option` (+`data-project-id`, đặt trên `label` như code 058), `member-access-save`, `member-access-cancel`, `member-access-error`, `member-lock-group`, `member-lock-confirm`, `member-lock-cancel`, `member-lock-invite-hint`, `member-reset-group`, `member-reset-confirm`, `member-reset-cancel`, `member-temp-password`, `member-temp-password-copy`, `member-temp-password-done`, `member-username-input`, `member-username-save`, `member-username-cancel`, `member-username-error`, `member-row-error`.
- Thêm (designer): `member-username-editor`, `member-temp-password-result`, `member-temp-password-copied`, `member-temp-password-copy-hint`, `member-access-loading`, `member-access-catalog-error`, `member-access-catalog-retry`, `member-access-no-projects`, `member-lock-invite-link`, `member-list-only-self-link`, `member-self-account`, `member-sessions`, `member-locked-at`, `member-reset-locked-note`.
- `member-source`, `member-last-login` chứa cả chữ dẫn ("Vào qua …", "Đăng nhập lần cuối …").

**Phần thêm ngoài AC (orchestrator chấp nhận cả 6):** dòng giới thiệu, câu "Đổi mật khẩu… Tài khoản" trên hàng của bạn, số phiên + "Khoá lúc"; câu "không bị đăng xuất" ở sửa quyền/username, ghi chú "vẫn khoá sau khi đặt lại"; vô hiệu nút hàng khi mật khẩu tạm còn hiện (state theo id member); câu "lỡ mất thì đặt lại" + "không gửi vào nhóm chat"; "Danh sách đã được tải lại" ở lỗi username_taken/404/409; "Đã khoá" tông trung tính. Không đổi hành vi AC → không quay GATE 1. API danh sách cần trả số phiên đang mở và `lockedAt` (thêm vào `ListMembers` nếu chưa có).

## E2E đã khoá: ảnh hưởng
- **058** (`058-admin-area-invite-links.spec.ts`): `nav-admin-invites`, `/admin` → `/admin/invites`, testid `invite-*` phải giữ nguyên khi tách bộ chọn. Không đổi nếu D-6 làm đúng.
- **008 AC-31/32, 048 AC-24, 049 AC-2**: sidebar thêm một mục con; điều kiện ở Phản biện 12.
- **029** (`login-error` của sai mật khẩu / quá nhiều lần): copy và luồng không đổi; `account_locked` là nhánh mới.
- **060**: harness `reset-password` và dòng `PASSWORD_RESET … by=harness` giữ nguyên; `ResetPassword.reset(username)` giữ hợp đồng.
- **030, 059, 061**: không đổi route, mức, thứ tự cổng.
- Unit (không khoá nhưng phải cập nhật): bảng `api-route.test.ts` thêm 6 dòng; test CLI `user-line` thêm `locked=`.

Không spec đã khoá nào phải sửa. Nếu một spec cũ đỏ vì lý do không lường trước thì implementer dừng và báo.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` (cookie phiên), project `org:fake/1` "Fake Project" và (khi cần) `org:fake/2` "Bảng thứ hai" qua `harness.setProjects`. Giờ server T0 = `2026-12-10T01:00:00Z`. "Member M" = `harness.createAccount({ username: "Octo-Cat", password: "member-pass-123", role: "member" })` + `harness.setAccess("Octo-Cat", [{ tool: "translator", projects: ["org:fake/1"] }])`. "Member L (qua link)" = admin tạo link (translator, `org:fake/1`) qua `POST /api/admin/invites`, rồi một `APIRequestContext` riêng gọi `POST /api/invites/<token>/signup` với `{ username: "link-user", password: "link-pass-1234" }` lúc T0. Copy trong AC e2e là tạm (chốt ở design); `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Trạng thái tài khoản và quyết định thao tác (domain, thuần)
  Given tài khoản với lockedAt / mustChangePassword các tổ hợp
  Then accountStatusOf trả locked khi lockedAt ≠ null (kể cả khi đang buộc đổi), password_change_required khi chỉ buộc đổi, còn lại active
  And memberActionDecision(actor, target, action):
    | target          | action          | kết quả            |
    | member khác     | mọi action      | ok                 |
    | chính actor     | change_username | ok                 |
    | chính actor     | lock/unlock/reset_password/set_access | cannot_target_self |
    | admin khác      | change_username | ok                 |
    | admin khác      | lock/unlock/reset_password/set_access | target_is_admin    |

Scenario: AC-2 Migration 0018 và repository (SQLite :memory: và file)
  Given DB ở user_version 17 có 2 tài khoản
  When mở bằng openAppStorage
  Then user_version = 18, hai tài khoản có lockedAt = null, mọi cột cũ giữ nguyên
  And lock(id, T0) rồi findById → lockedAt = T0; unlock → null; list() mang lockedAt
  And changeUsername(id, "New-Name", "new-name") đổi username + usernameKey; trùng usernameKey của tài khoản khác thì ném
  And InviteRepository.signupSources() trả map userId → inviteId từ invite_signup

Scenario: AC-3 Khoá và mở khoá (application, SQLite :memory:)
  Given admin A, member M có 2 phiên còn hạn và 1 phiên hết hạn
  When LockAccount.lock(A, M)
  Then { changed: true, revoked: 2 }, M.lockedAt = giờ Clock, M không còn phiên nào
  And lock lần hai → { changed: false, revoked: 0 }, lockedAt không đổi
  And UnlockAccount.unlock(A, M) → { changed: true }, lockedAt = null, không có phiên mới, mật khẩu/cờ buộc đổi/quyền không đổi; unlock lần hai → { changed: false }
  And lock(A, A) → cannot_target_self; lock(A, admin B) → target_is_admin; lock(A, 999) → member_not_found; không ghi gì

Scenario: AC-4 Tài khoản đã khoá không đăng nhập, không dùng phiên (application)
  Given member M đã khoá, mật khẩu "member-pass-123"
  When LogIn.logIn("Octo-Cat", "member-pass-123", addr)
  Then account_locked, lastLoginAt không đổi, không có phiên mới, đếm LoginThrottle của (octo-cat, addr) bị xoá
  When LogIn.logIn("Octo-Cat", "sai-mat-khau-1", addr)
  Then invalid_credentials (giống tài khoản không khoá) và đếm sai tăng 1
  When M bị khoá giữa lúc so mật khẩu (hasher giả dừng giữa chừng) và lúc cấp phiên
  Then account_locked, không có phiên
  And ResolveSession.resolve(token của một phiên của M chèn thẳng vào DB) → null

Scenario: AC-5 Đặt lại mật khẩu từ màn Thành viên (application)
  Given admin A, member M (2 phiên), member K đã khoá
  When ResetMemberPassword.reset(A, M)
  Then trả temporaryPassword (qua chính sách) và revoked = 2; M.mustChangePassword = true; vai trò, quyền, project đang xem của M không đổi
  And reset(A, K) thành công và K vẫn khoá
  And reset(A, A) → cannot_target_self; reset(A, admin B) → target_is_admin; không băm, không ghi
  And ResetPassword.resetById và ResetPassword.reset(username) cho cùng kết quả hợp đồng (060 AC giữ xanh)

Scenario: AC-6 Sửa username (application)
  Given admin A, member M "Octo-Cat", member N "other-user"
  When ChangeUsername.change(A, M, "octo-dog")
  Then { changed: true }, M đăng nhập được bằng "octo-dog" (không phân biệt hoa thường) với mật khẩu cũ, "Octo-Cat" → invalid_credentials
  And phiên, quyền, link nguồn, project đang xem (user:<id>) của M không đổi
  And change(A, M, "OCTO-DOG") → cập nhật cách viết, { changed: true }; change(A, M, "OCTO-DOG") lần hai → { changed: false }
  And change(A, M, "Other-User") → username_taken; change(A, M, "-bad") → invalid_username; change(A, 999, "x1") → member_not_found
  And change(A, A, "fake-admin") và change(A, admin B, "b2") được phép

Scenario: AC-7 Sửa quyền member (application)
  Given admin A, member M có translator [org:fake/1] và 1 phiên
  When SetMemberAccess.set(A, M, [{ tool: "translator", projects: ["org:fake/2"] }])
  Then quyền của M = translator [org:fake/2], phiên của M còn nguyên
  And set(A, M, []) → M không còn tool nào
  And set(A, M, [{ tool: "admin" }]) → tool_not_grantable, quyền không đổi
  And set(A, A, …) → cannot_target_self; set(A, admin B, …) → target_is_admin

Scenario: AC-8 Danh sách thành viên (application)
  Given admin A (id 1, đã đăng nhập lúc T0), member M (harness, chưa đăng nhập, translator [org:fake/1, org:old/9]), member L (qua link #3 do A tạo, link đã dừng), member K (đã khoá, buộc đổi)
  When ListMembers.list(A)
  Then 4 hàng theo id tăng dần
  And A: role admin, access full, source null, isSelf true, lastLoginAt T0
  And M: status active, lastLoginAt null, source null, access translator với org:fake/1 { title "Fake Project", tracked true } và org:old/9 { tracked false, title null, ref "old/9" }
  And L: source { inviteId 3, createdBy "fake-user", status "stopped" }
  And K: status locked, mustChangePassword true, lockedAt có giá trị
  And không hàng nào chứa passwordHash

Scenario: AC-9 API Thành viên (HTTP, app.request)
  Given admin có cookie, member M
  Then GET /api/admin/members → 200 { members } đúng dạng MemberDto
  And PUT /api/admin/members/<M>/access, POST …/lock, …/unlock, …/reset-password, PUT …/username trả 200 { member } với trạng thái mới
  And POST …/reset-password trả temporaryPassword và header Cache-Control: no-store
  And id không phải số hoặc không tồn tại → 404 member_not_found; thân có trường lạ (vd. "role") → 400 invalid_input; route ghi thiếu content-type JSON → 415
  And thao tác lên chính mình → 409 cannot_target_self; lên admin khác → 409 target_is_admin; username trùng → 409 username_taken; sai định dạng → 400 invalid_username
  And phiên member (có hay không có tool) gọi mọi route trên → 403 forbidden; không phiên → 401
  And POST /api/session của M đã khoá với mật khẩu đúng → 403 account_locked; sai mật khẩu → 401 invalid_credentials như cũ
  And api-route.test.ts có đủ 6 route với meta đúng

Scenario: AC-10 Dòng [auth] của thao tác quản trị (unit + HTTP)
  Then mỗi thao tác có thay đổi in đúng một dòng: MEMBER_ACCESS_SET user=<M> by=<A> tools=translator projects=1; ACCOUNT_LOCKED user=<M> by=<A> revoked=<n>; ACCOUNT_UNLOCKED; PASSWORD_RESET user=<M> by=<A> revoked=<n>; USERNAME_CHANGED user=<M> by=<A>; LOGIN_FAIL reason=account_locked from=<addr>
  And thao tác không thay đổi (khoá lại tài khoản đã khoá) và thao tác bị từ chối không in dòng nào
  And không dòng nào chứa username (cũ hay mới), mật khẩu tạm, id project, token

Scenario: AC-11 Đồng thời (application, SQLite file, hai kết nối)
  Given hai yêu cầu đổi username của hai member khác nhau sang cùng "same-name" xen kẽ (băm/đọc trước, ghi sau)
  Then đúng một thành công, cái còn lại username_taken (không ném lỗi UNIQUE ra ngoài)
  And khoá và đặt lại mật khẩu cùng một member xen kẽ theo mọi thứ tự → cuối cùng member khoá, buộc đổi, không còn phiên nào

Scenario: AC-12 Lắp ráp nhánh thật (composition-root.test.ts)
  When buildDeps ở nhánh thật (RealWiring với storage :memory:)
  Then deps có MemberApiDeps với ResetPassword dùng CryptoTemporaryPasswords; GET /api/admin/members với phiên admin → 200

Scenario: AC-13 CLI user list có trạng thái khoá (unit)
  Given app.db có member M đã khoá
  When bridge-tools.cmd user list
  Then dòng của M có "locked=yes", tài khoản khác "locked=no"; CLI từ chối DB user_version < 16 như cũ và chấp nhận 16–18

Scenario: AC-14 Web: logic thuần màn Thành viên
  Then nhãn trạng thái (Đang hoạt động / Đã khoá / Chờ đổi mật khẩu), nhãn link nguồn, nhãn lần đăng nhập cuối ("Chưa đăng nhập"), thao tác của hàng (admin/chính mình: chỉ sửa username; member: đủ 4, lock|unlock theo trạng thái)
  And chuyển access ↔ lựa chọn bộ chọn (project đã thôi theo dõi giữ được), thân PUT access (bỏ hết project → tools [])

Scenario: AC-15 E2E: danh sách thành viên
  Given member M, member L (qua link), giờ T0 + 1 giờ L đăng nhập bằng context riêng
  When admin bấm nav-admin-members
  Then URL /admin/members, nav-admin-members có aria-current="page"
  And có 3 member-row: fake-user (member-self, member-role "Admin", member-access "Mọi quyền", không có member-lock / member-reset-password / member-edit-access), Octo-Cat (member-last-login "Chưa đăng nhập", member-source "Không qua link mời"), link-user (member-source chứa "Link mời #<id>" và "Đang mời", member-last-login có giờ)

Scenario: AC-16 E2E: chỉ có mình admin
  Given sau reset không có member nào
  When admin mở /admin/members
  Then một member-row (fake-user) và member-list-only-self có đường tới /admin/invites

Scenario: AC-17 E2E: sửa quyền member
  Given hai project, member M có translator [org:fake/1]
  When admin mở member-edit-access của Octo-Cat, bỏ "Fake Project", chọn "Bảng thứ hai", bấm member-access-save
  Then member-access của hàng hiện "Bảng thứ hai"
  And GET /api/session của M (context riêng, phiên cũ còn hiệu lực) trả access.tools = [{ tool: "translator", projects: ["org:fake/2"] }]
  When admin bỏ hết project rồi lưu
  Then member-access hiện "Chưa được cấp tool nào" và GET /api/session của M trả access.tools = []

Scenario: AC-18 E2E: khoá và mở khoá
  Given member M đang mở "/" trong trang thứ hai (đã đăng nhập)
  When admin bấm member-lock của Octo-Cat rồi member-lock-confirm
  Then hàng có data-status="locked" và member-status "Đã khoá"
  And trang của M tải lại → về /login
  When M đăng nhập đúng mật khẩu
  Then login-error chứa "Tài khoản đã bị khoá"
  When admin bấm member-unlock
  Then hàng data-status="active"; M đăng nhập được và thấy Inbox

Scenario: AC-19 E2E: khoá nhắc link nguồn còn đang mời
  Given member L (qua link đang mời)
  When admin bấm member-lock của link-user
  Then member-lock-invite-hint hiện, chứa "#<id>" và có đường tới /admin/invites
  And với Octo-Cat (không qua link) không có member-lock-invite-hint

Scenario: AC-20 E2E: đặt lại mật khẩu
  Given member M đang mở "/" trong trang thứ hai
  When admin bấm member-reset-password của Octo-Cat rồi member-reset-confirm
  Then member-temp-password có giá trị dạng xxxx-xxxx-xxxx-xxxx và hàng data-status="password_change_required"
  And trang của M tải lại → về /login
  When M đăng nhập bằng mật khẩu tạm đọc từ member-temp-password
  Then M ở /change-password (luồng 060)
  When admin bấm member-temp-password-done rồi tải lại /admin/members
  Then không còn member-temp-password nào trên trang

Scenario: AC-21 E2E: sửa username
  Given member M "Octo-Cat" và member N "other-user"
  When admin sửa username Octo-Cat thành "octo-dog" và lưu
  Then hàng hiện member-username "octo-dog"; M đăng nhập bằng "octo-dog" + mật khẩu cũ thành công
  When admin sửa username của octo-dog thành "Other-User"
  Then member-username-error chứa thông báo username đã có người dùng, hàng vẫn "octo-dog"
  When admin sửa username của chính mình thành "fake-admin"
  Then hàng có member-self hiện "fake-admin" và khối người dùng ở sidebar hiện "fake-admin"

Scenario: AC-22 E2E: hai tab, thao tác trên dữ liệu cũ
  Given admin mở /admin/members ở hai trang P1, P2; member M "Octo-Cat", member N "other-user"
  When ở P2 đổi username other-user thành "taken-name"
  And ở P1 (danh sách cũ) đổi username Octo-Cat thành "taken-name"
  Then P1 hiện member-username-error (username_taken) và sau đó danh sách của P1 có hàng "taken-name" của N

Scenario: AC-23 E2E: member không vào được màn Thành viên
  Given member M có translator, đăng nhập
  Then sidebar không có nav-admin-members
  When mở /admin/members
  Then no-access-page data-tool="admin", URL giữ /admin/members
  And GET /api/admin/members và POST /api/admin/members/1/lock từ phiên M → 403

Scenario: AC-24 E2E đã khoá giữ nguyên
  When pnpm e2e
  Then mọi spec đã khoá xanh (đặc biệt 008, 029, 048, 049, 058, 060) mà không sửa e2e/specs/**

Scenario: AC-25 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản cài trên Windows đã deploy lên 033
  Then log [storage] có migration lên 18; admin mở Quản trị → Thành viên thấy danh sách; tạo member qua link (từ chính máy), khoá → member bị đăng xuất, đăng nhập báo đã khoá; mở khoá; đặt lại mật khẩu → mật khẩu tạm dùng được, buộc đổi; sửa username; app.log có các dòng [auth] tương ứng, không có mật khẩu tạm; bridge-tools.cmd user list có cột locked
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/identity-access/domain/account-admin.test.ts` |
| AC-2 | unit (SQLite) | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (hoặc test migration hiện có), `apps/app/src/contexts/identity-access/infrastructure/sqlite-user-account-repository.test.ts`, `sqlite-invite-repository.test.ts` |
| AC-3 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` |
| AC-4 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` (gồm `LogIn`, `ResolveSession`) |
| AC-5 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` |
| AC-6 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` |
| AC-7 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` |
| AC-8 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` |
| AC-9 | unit (HTTP) | `apps/app/src/server/identity/member-api.test.ts`, `identity-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-10 | unit | `apps/app/src/server/identity/auth-line.test.ts`, `member-api.test.ts` |
| AC-11 | unit (SQLite file) | `apps/app/src/contexts/identity-access/application/member-admin-concurrency.test.ts` |
| AC-12 | unit | `apps/app/src/composition-root.test.ts` |
| AC-13 | unit | `apps/app/src/cli/user/user-line.test.ts`, `run-user.test.ts` |
| AC-14 | unit | `apps/app/web/src/app/admin/members/member-logic.test.ts` |
| AC-15 … AC-23 | e2e | `e2e/specs/033-admin-members.spec.ts` |
| AC-24 | e2e (toàn bộ) | `e2e/specs/**` |
| AC-25 | thủ công | `docs/spikes/diagnose.md` mục "Kiểm màn Thành viên (033)" |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Màn Thành viên**, **Khoá tài khoản** / **Mở khoá**, **Trạng thái tài khoản**, **Sửa username**, **Thao tác quản trị tài khoản** (`memberActionDecision`); sửa **Đặt lại mật khẩu** (thêm `resetById`, người gọi 033), **Tài khoản** (`lockedAt`), **Khu Quản trị** (màn Thành viên).
- Aggregate / invariant: `UserAccount` có `lockedAt`; tài khoản khoá không đăng nhập được (chỉ báo khi mật khẩu đúng) và không phiên nào của nó hợp lệ; khoá thu hồi mọi phiên trong cùng giao dịch; 033 chỉ thao tác lên member (trừ sửa username), không thao tác lên chính mình. Không event mới.
- Port đổi: `UserAccountRepository` (`lock`, `unlock`, `changeUsername`, `lockedAt`), `InviteRepository.signupSources`. Use case mới: `ListMembers`, `SetMemberAccess`, `LockAccount`, `UnlockAccount`, `ResetMemberPassword`, `ChangeUsername`; `ResetPassword.resetById`.
- Migration: `0018-account-lock.sql`.
- Bounded context: `docs/domain/bounded-contexts/identity-access.md` mục "Màn Thành viên (033)" (draft); `context-map.md` dòng Identity & Access (033).
- ADR: **ADR-0035 (Proposed)** `docs/architecture/adr/0035-member-admin-account-lock.md`: trạng thái khoá trên tài khoản, chính sách thu hồi phiên, mật khẩu tạm qua HTTP một lần, thao tác theo id, đồng thời "ghi sau thắng" cho quyền, tách nhiều admin sang 062.
- Luật kiến trúc: không cần luật mới (code mới nằm trong `contexts/identity-access/`, `server/identity/`, `app/admin/` theo luật hiện có).

## Phần tách: 062 (đề xuất, chờ orchestrator thêm vào roadmap)
**062 — Nhiều admin trên màn Thành viên** (Identity & Access, UI ít, cỡ S–M, phụ thuộc 033): nâng member lên admin (xoá hàng quyền, ADR-0031 "admin không có hàng quyền"), hạ admin xuống member (không tool nào, admin cấp lại sau); admin khoá / đặt lại mật khẩu cho admin khác; luật: không hạ, không khoá **admin cuối chưa khoá** (đếm trong cùng giao dịch `BEGIN IMMEDIATE` để hai admin hạ nhau cùng lúc thì một bên nhận `last_admin`), không tự hạ, không tự khoá (đã có `cannot_target_self` từ 033); `memberActionDecision` nới `target_is_admin`; log `[auth] ROLE_CHANGED user=… by=… role=…`; xác nhận nâng admin có cảnh báo; người bị hạ đang mở trang nhận `403` ở request kế tiếp và web tải lại phiên (cơ chế 030). Câu hỏi cho 062: có cho đặt lại mật khẩu admin khác trên web không hay chỉ CLI; có chặn 032 hay không (Câu hỏi 1).

## Ngoài phạm vi
- Nhiều admin (062).
- Xoá tài khoản; tạo tài khoản trực tiếp trên màn Thành viên (chỉ qua link mời 059); đổi link nguồn.
- Hạn cho mật khẩu tạm (Câu hỏi 5), gửi mật khẩu tạm qua kênh khác.
- Tự dừng link mời khi khoá tài khoản (chỉ nhắc, Câu hỏi 7).
- Lọc dữ liệu translator theo project được cấp (031); địa chỉ LAN (032).
- Khoá lạc quan / phát hiện xung đột khi sửa quyền (ghi sau thắng, Câu hỏi 9); đẩy thay đổi realtime (052).
- Xem lịch sử thao tác quản trị trên UI (chỉ log `[auth]`).

## Câu hỏi mở
(User uỷ quyền cho orchestrator; mỗi câu kèm đề xuất mặc định.)
- [ ] **1. Tách nhiều admin sang 062.** **Đề xuất: tách.** 033 chỉ thao tác lên member (hàng admin chỉ sửa username). 062 vẫn nằm trong M2 và **là phụ thuộc của 032** như epic ghi "không còn cắt được, làm trước 032" (orchestrator cập nhật roadmap/epic hoặc chạy `/roadmap replan`). Phương án khác: 062 không chặn 032 (một admin + CLI khôi phục đủ cho walking skeleton).
- [ ] **2. Nếu 033 vẫn vượt một ngày.** **Đề xuất:** tách web (AC-14 … AC-23) thành `033b` làm ngay sau; server + harness + CLI (AC-1 … AC-13) đứng riêng.
- [ ] **3. Thu hồi phiên.** **Đề xuất:** khoá và đặt lại mật khẩu thu hồi mọi phiên; sửa quyền, sửa username không thu hồi (quyền đọc lại mỗi request, ADR-0031). (062: hạ admin cũng không thu hồi.)
- [ ] **4. Đăng nhập tài khoản đã khoá.** **Đề xuất:** `403 account_locked` chỉ khi mật khẩu đúng (xoá đếm sai như đăng nhập đúng); sai mật khẩu vẫn `invalid_credentials`. Phương án khác: luôn `invalid_credentials` (không lộ gì, người bị khoá không hiểu vì sao).
- [ ] **5. Hạn mật khẩu tạm.** **Đề xuất: chưa thêm ở 033** (giữ 060), ghi rủi ro "mật khẩu tạm chưa dùng trong lịch sử chat" vào README vận hành; 032 xem lại (đề xuất khi đó: 72 giờ). Admin vô hiệu mật khẩu tạm cũ bằng cách đặt lại lần nữa.
- [ ] **6. Thao tác lên chính mình.** **Đề xuất:** admin sửa được username của mình; không tự khoá, tự đặt lại mật khẩu, tự sửa quyền trên màn Thành viên (`cannot_target_self`; tự đổi mật khẩu ở `/account`).
- [ ] **7. Khoá member mà link nguồn còn đang mời.** **Đề xuất:** chỉ nhắc trong khung xác nhận + đường tới màn Link mời; không tự dừng link (link có thể đang dùng cho người khác).
- [ ] **8. Ngữ nghĩa bộ chọn quyền.** **Đề xuất:** như 058: translator được cấp khi và chỉ khi ≥ 1 project; bỏ hết project = thu hồi translator; project đã thôi theo dõi vẫn hiện (đã chọn, bỏ được); server không kiểm project tồn tại (030 Câu hỏi 4).
- [ ] **9. Đồng thời.** **Đề xuất:** mỗi thao tác một giao dịch, kiểm lại trong giao dịch; sửa quyền ghi sau thắng (không phiên bản/ETag); web tải lại sau mỗi thao tác và khi focus cửa sổ.
- [ ] **10. Vị trí mục sidebar.** **Đề xuất:** "Thành viên" sau "Link mời"; `/admin` vẫn chuyển `/admin/invites` (058 đã khoá).
- [ ] **11. Mở khoá có xác nhận không.** **Đề xuất: không** (vô hại, đảo được bằng khoá lại).
- [ ] **12. Sắp xếp danh sách.** **Đề xuất:** theo `id` tăng dần (admin đầu tiên luôn ở đầu, người mới cuối); không lọc/tìm (số tài khoản nhỏ).

## Cần kiểm chứng
- `ALTER TABLE … ADD COLUMN locked_at TEXT` trên `node:sqlite` với bảng `STRICT`: hợp lệ (cột `TEXT` có thể `NULL`, không ràng buộc). Cách kiểm: test migration AC-2.
- Playwright: `APIRequestContext` mới (`playwright.request.newContext({ baseURL })`) không chia sẻ cookie với `page`; cần cho signup/đăng nhập member trong e2e. Cách kiểm: e2e-writer chạy AC-15 đỏ trước khi khoá.
- TanStack Query `refetchOnWindowFocus` có đang tắt toàn cục trong `apps/app/web` không (nếu tắt, bật riêng cho query `["admin","members"]`). Cách kiểm: đọc `QueryClient` trong web.

## Kế hoạch implement
(TDD, mỗi bước một commit; mỗi bước `pnpm test` xanh; từ bước 5 chạy `pnpm e2e` xanh, không sửa spec cũ.)
1. **Domain:** `domain/session.ts` thêm `lockedAt`; `domain/account-admin.ts` (`accountStatusOf`, `memberActionDecision`) + test (AC-1).
2. **Lưu trữ:** `0018-account-lock.sql`; `SqliteUserAccountRepository` (`lock`, `unlock`, `changeUsername`, đọc `locked_at`); `SqliteInviteRepository.signupSources` + test (AC-2). `ListAccounts` + CLI `user list` thêm `locked=` (AC-13).
3. **Application:** `LogIn`/`ResolveSession` chặn khoá (AC-4); `ResetPassword.resetById`; `LockAccount`, `UnlockAccount`, `ResetMemberPassword`, `ChangeUsername`, `SetMemberAccess`, `ListMembers` + test (AC-3, AC-5 … AC-8); test đồng thời (AC-11).
4. **HTTP + wiring:** `server/identity/member-api.ts` (`registerMemberApi`, DTO, `Cache-Control: no-store`), `POST /api/session` → `403 account_locked`, `authLine` mới; một dòng trong `server/app.ts`; `wireIdentity` dựng use case cho cả hai nhánh (`CryptoTemporaryPasswords`); bảng `api-route.test.ts` (AC-9, AC-10, AC-12).
5. **Harness/docs harness:** không endpoint mới; ghi cách tạo member qua link bằng context riêng vào `docs/architecture/testing-harness.md`. Chạy toàn bộ e2e: xanh.
6. **Web (sau design):** tách bộ chọn project từ `CreateInviteForm` (chạy e2e 058 ngay sau bước tách); `tool.ts` thêm "Thành viên"; `routes.ts`; `members/` (trang, hàng, 4 vùng thao tác, logic thuần + test AC-14); `/login` thông báo khoá. Chạy e2e 033 (AC-15 … AC-23) + toàn bộ (AC-24), đặc biệt 008 AC-31/32, 048 AC-24, 049 AC-2, 058.
7. **Docs:** `apps/app/src/CLAUDE.md` (bản đồ `server/identity/member-api.ts`), `apps/app/web/CLAUDE.md` (`app/admin/members/`, bộ chọn dùng chung), `docs/operations/README.md` (khoá/mở, đặt lại mật khẩu trên web, rủi ro mật khẩu tạm, rollback 0018, dòng `[auth]` mới), `docs/spikes/diagnose.md` mục "Kiểm màn Thành viên (033)" (AC-25), `docs/product/tools/translator/README.md` nếu nhắc khu Quản trị, `docs/domain/*` bỏ chữ draft, ADR-0035 → Accepted, roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 25 AC (14 unit, 9 e2e mới, 1 e2e toàn bộ, 1 thủ công), Cần UI: có. Đề xuất tách nhiều admin sang 062 (033 chỉ thao tác lên member, hàng admin chỉ sửa username). "Lần đăng nhập cuối" đã có (`last_login_at`); khoá cần migration `0018` (`locked_at`). Khoá + đặt lại thu hồi phiên; sửa quyền/username không. 12 câu hỏi mở kèm đề xuất. ADR-0035 nháp (Proposed); cập nhật `ubiquitous-language.md`, `bounded-contexts/identity-access.md`, `context-map.md` |
| GATE 1 | 2026-12-09 | Orchestrator duyệt (uỷ quyền của user): Q1 tách **062** "Nhiều admin" (đã thêm vào roadmap + epic, phụ thuộc 033, chặn 032; thứ tự còn lại 033 → 062 → 031 → 052 → 032). Q2 **không** tách 033b — giữ một story, implement chia nhiều lượt implementer (server → web). Q3–Q12 theo đề xuất analyst: thu hồi phiên chỉ khi khoá/đặt lại; `account_locked` chỉ khi mật khẩu đúng; chưa thêm hạn mật khẩu tạm (032 xem lại, gợi ý 72h); thao tác lên chính mình chỉ sửa username; khoá chỉ nhắc link nguồn đang mời; giữ ngữ nghĩa bộ chọn 058; ghi sau thắng + tải lại khi focus; mục "Thành viên" sau "Link mời", `/admin` vẫn về `/admin/invites`; mở khoá không xác nhận; sắp id tăng dần. ADR-0035 Proposed |
| 2 Design / GATE 2 | 2026-12-09 | Designer: canvas https://claude.ai/artifact/BppG6dHS2QueyVLkPbfXRU (14 artboard). Orchestrator duyệt, chấp nhận 6 phần thêm ngoài AC, ghi mục "UI". Không xem hình render (designer cũng chưa) — rủi ro chiều cao frame chỉ ảnh hưởng canvas, không ảnh hưởng hành vi |
| 3 Khoá hành vi | 2026-12-09 | e2e 9 test (AC-15…AC-23), 9/9 đỏ đúng lý do thiếu tính năng; không thêm harness. Orchestrator duyệt GATE 3, chạy `pnpm e2e:lock` |
| 3b Relock | 2026-12-09 | AC-16 e2e khai báo `({ page })` không lấy fixture `harness` nên không reset DB, thấy dữ liệu của AC-15 (chạy riêng thì xanh). Orchestrator sửa chữ ký thành `({ page, harness: _harness })` — không đổi hành vi — rồi `pnpm e2e:lock` |
| 4 Implement | 2026-12-09 | Lượt 1 server: e9f5d4a, 7c19fa0, 2063e36, 7b788bd. Lượt 2 web + docs: 23df0c9 (tách `GrantPicker`), d7a976b (màn Thành viên, `/login` khoá), 2916cd8 (docs, ADR-0035 Accepted) |
| 5 Verify | 2026-12-09 | Orchestrator chạy `pnpm verify`: 2453 unit, lock OK 26 file, 236 e2e xanh |
| 6 Review | 2026-12-09 | Reviewer: CHANGES_REQUESTED. must-fix (quy trình): relock AC-16 do orchestrator tự làm — orchestrator giữ, vì user đã uỷ quyền chạy `pnpm e2e:lock` cho phiên này và thay đổi không đổi hành vi; nêu lại trong tổng kết cuối phiên để user xác nhận. should-fix đã sửa ở d078660: `lockedAt ?? null` (CLI `user list` trên DB 16–17 in `locked=yes` sai), `LogIn` kiểm lại `passwordHash` trong giao dịch (race đặt lại mật khẩu, có từ 060), test nhánh UNIQUE username. Nit: spec D-4, comment 062 ở `reset-member-password.ts`, comment `scope: "none"` ở `accessBody`, bảng test map. Verify lại: 2456 unit, lock OK 26, 236 e2e. Vòng 2: orchestrator tự đọc báo cáo sửa (nhỏ, có test), không gọi reviewer lần nữa |
| 7 Đóng | 2026-12-09 | Spec done, roadmap ✅, ADR-0035 Accepted (2916cd8); docs vận hành + diagnose (AC-25 chờ user chạy trên Windows). Push nhánh, không PR (theo rule phiên). Ghi cho 062: kiểm lại vai trò trong `UnitOfWork` ở `resetById`/lock khi có nâng/hạ admin |
