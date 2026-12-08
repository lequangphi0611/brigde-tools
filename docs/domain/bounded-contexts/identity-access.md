# Bounded Context: Identity & Access — draft 029

Vị trí: `contexts/identity-access/{domain,application,infrastructure}` (dưới `apps/app/src`, tạo ở 029) (context **nền tảng**, mọi tool dùng; ADR-0028). HTTP: `server/identity/` (dưới `apps/app/src`, tạo ở 029). Quyết định: ADR-0030 (Proposed). Spec: `docs/features/029-accounts-login-sessions/spec.md`.

Mục đích: trả lời "ai đang gọi app" (xác thực). Phân quyền theo vai trò, tool, project là 030; link mời 058/059; màn Thành viên 033; khôi phục mật khẩu 060.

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
- Ngoại lệ probe vận hành: `GET /api/status/summary`, `GET /api/status` không cần phiên khi socket loopback (ADR-0030 mục 9, tạm thời).
