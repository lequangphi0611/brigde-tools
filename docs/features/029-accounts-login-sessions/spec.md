# 029 — Tài khoản, đăng nhập, phiên phía server

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); chạm translator ở người xem của project đang xem (048) và ở guard của web
- Context: **Identity & Access** (mới, context nền tảng `apps/app/src/contexts/identity-access/`; bảng `user_account`, `user_session`, migration `0013`); Tracking (handler mới chuyển lựa chọn project đang xem của người xem `local` sang admin đầu tiên); HTTP nền tảng `apps/app/src/server/identity/` (cổng phiên cho `/api/*`, route đăng nhập/thiết lập/đổi mật khẩu); CLI `service` (probe sức khoẻ); web shell (`/setup`, `/login`, `/account`, guard phiên, khối người dùng trên sidebar)
- Cần UI: có (trang thiết lập admin lần đầu, trang đăng nhập, trang tài khoản để đổi mật khẩu, khối người dùng + đăng xuất trên sidebar; mục UI chờ bước design)

> **Nguồn:** dòng 029 của `docs/product/roadmap.md` (replan 2026-12-08): "Tài khoản, đăng nhập, phiên phía server; **username = username GitHub**; onboarding admin lần đầu chỉ từ máy server (điền sẵn `login` của `gh`); tự đổi mật khẩu (đặt lại + buộc đổi chuyển sang 060); **bắt buộc:** project đang xem (048) chuyển từ người xem cố định sang người dùng đăng nhập". Cỡ M, phụ thuộc 028b (✅). Chi tiết ở epic `docs/product/epics/platform.md` (M2, dòng 029; quyết định GATE 2, GATE 3, GATE 4).
>
> **Đã chốt ở epic (không hỏi lại):** chỉ HTTP, rủi ro đã chấp nhận (GATE 2); băm `scrypt` của `node:crypto`, phiên lưu phía server trong SQLite, thu hồi = xoá hàng (epic mục 9.1); **không** có "loopback = admin không cần đăng nhập": chưa có admin thì tạo admin, chỉ từ chính máy server (địa chỉ socket loopback, không theo header); đã có admin thì không kiểm IP (GATE 3); username = username GitHub, tự khai, không dùng để phân quyền (GATE 4); đặt lại mật khẩu + buộc đổi ở 060, phân quyền theo tool/project ở 030, link mời ở 058/059 (GATE 4). Orchestrator chốt thêm (2026-12-08): cookie `SameSite=Lax` (epic mục 9.1 ghi `Strict`, xem Phản biện 7).

## User story
Là admin chạy Bridge Tools trên laptop, tôi muốn app có tài khoản và đăng nhập (tạo tài khoản admin lần đầu ngay trên máy chạy app, username là username GitHub của tôi, tự đổi được mật khẩu), để khi mở app cho đồng nghiệp qua LAN (032) thì không ai đọc hay thao tác được nếu không có tài khoản, và mỗi người giữ project đang xem của riêng mình.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** Vision translator có "Chia sẻ chỉ xem + đăng nhập" ở Giai đoạn 2; epic platform hiện thực hoá. 029 là nền của 030 (quyền), 058/059 (link mời), 060 (CLI khôi phục), 035 (key theo tài khoản). Ranh giới với 030: 029 **xác thực** (ai đang gọi), 030 **phân quyền** (được làm gì).
2. **Story to, sát trần M.** Gồm: context mới + migration, băm mật khẩu, phiên, cổng phiên cho mọi `/api/*`, thiết lập admin lần đầu (kiểm socket loopback, gợi ý login `gh`), đăng nhập + giới hạn sai, đăng xuất, đổi mật khẩu, chuyển người xem (048), harness + fixture e2e cho mọi spec cũ, tương thích probe của CLI `service`, 3 trang web + guard. Đề xuất giữ một story vì mọi phần dùng chung hạ tầng phiên và e2e một file; nếu vượt một ngày thì cắt **đổi mật khẩu (AC-14, AC-27)** sang `029b` (Câu hỏi 10). Không cắt giới hạn đăng nhập sai (biện pháp bù HTTP đã cam kết).
3. **"Route `access: "write"` chỉ cho admin" (dòng 029 của epic) nên dời sang 030.** Trong 029 không có đường tạo member (058/059 sau), nên mọi tài khoản đều là admin; kiểm vai trò ở 029 chỉ là code chết, lại đụng ngay `PUT /api/viewing-project` và đổi mật khẩu (cả hai là `write` nhưng là thiết lập của chính người dùng, đúng chỗ 030 thêm `access: "self"`). Đề xuất: 029 có cột vai trò, chưa kiểm vai trò (Câu hỏi 2).
4. **Bẫy tương thích deploy (phát hiện khi đọc code).** CLI `service` dò app bằng `GET /api/status/summary` (có `problems` → "app của mình") và lấy `build.version` từ `GET /api/status` (`apps/app/src/cli/service/infrastructure/http-app-probe.ts`). `bridge-tools.cmd` chạy CLI của **release đang cài** (ADR-0027), nên lần deploy lên 029 là CLI cũ dò app mới. Nếu hai route này đòi phiên thì health check của deploy thất bại và **tự rollback**. ADR-0027 yêu cầu "deploy của bản cũ phải cài được bản mới". Đề xuất D-11 (ngoại lệ hẹp, chỉ socket loopback, chỉ hai route GET đó) + `GET /api/health` mang `build` cho CLI mới (Câu hỏi 1).
5. **Đổi `viewing_project` không làm được bằng migration như epic ghi.** Epic: "hàng `local` chuyển sang admin bằng migration mới". Nhưng admin được tạo **lúc chạy** (trang thiết lập), sau mọi migration; migration không biết id admin. Đề xuất: Identity phát event `FirstAdminCreated`, Tracking nghe và đổi `viewer_id` `local` → admin trong cùng transaction (ADR-0011). Không migration nào sửa `0012`.
6. **Không còn lối khôi phục mật khẩu tới khi có 060.** Admin quên mật khẩu giữa 029 và 060 thì không vào được app. Đề xuất làm 060 ngay sau 029 (cỡ S) và ghi lối tạm trong README vận hành (Câu hỏi 12).
7. **`SameSite=Lax` thay `Strict` của epic.** `Strict` không gửi cookie khi đi từ trang khác tới (link trong chat, có thể cả toast mở trình duyệt từ Windows), người dùng thấy trang đăng nhập dù vẫn còn phiên. `Lax` không gửi cookie cho `POST`/`PUT`/`DELETE` từ trang khác; mọi route ghi đã bắt buộc `Content-Type: application/json` (chặn form HTML), nên CSRF vẫn được chặn. Orchestrator đã chốt `Lax`; epic cần sửa dòng 9.1 cho khớp.
8. **Bảng kiểm epic dòng "Laptop của admin: mọi thứ hiện có chạy như cũ không cần đăng nhập" đã lỗi thời** (GATE 3 bỏ "loopback = admin"). Sau 029 admin phải đăng nhập cả trên laptop; poll, dịch, toast chạy nền không đổi. Orchestrator sửa dòng đó trong epic.
9. **Cookie theo host và cổng.** Cookie gắn theo host, không theo cổng: (a) đăng nhập ở `http://127.0.0.1:4317` thì toast mở `http://localhost:4317/issues/…` vẫn hỏi đăng nhập (khác host); (b) chạy `pnpm dev` và bản cài cùng `localhost` khác cổng thì cookie cùng tên đè nhau. Đề xuất tên cookie có cổng `bt_session_<port>` (Câu hỏi 9) và README ghi "luôn mở bằng `http://localhost:4317`".
10. **E2E cũ không phải sửa (đã rà, mục "E2E đã khoá").** Cách làm: harness tạo sẵn admin + phiên cố định, fixture (không khoá) gắn cookie vào browser context của mọi test.

## Quyết định thiết kế (chốt ở GATE 1)

### D-1. Context Identity & Access
- Context nền tảng tại `apps/app/src/contexts/identity-access/{domain,application,infrastructure}` (ADR-0028: `contexts/` gốc, không import `tools/`). Tool không import context này; tool chỉ nhận **người xem** qua tham số `viewerOf` (đã có từ 048/028b).
- HTTP của nền tảng: `apps/app/src/server/identity/` (cổng phiên, cookie, địa chỉ client, route `/api/session`, `/api/setup`, `/api/account/password`). `server/` được import context nền tảng để lắp ráp.
- Doc: `docs/domain/bounded-contexts/identity-access.md`. ADR: `docs/architecture/adr/0030-accounts-sessions-first-admin-setup.md` (Proposed).

### D-2. Tài khoản và username GitHub
- `UserAccount { id: UserId, username, usernameKey, role, passwordHash, createdAt, passwordChangedAt, lastLoginAt | null }`.
- `UserId`: số nguyên (rowid). **Người xem** của tài khoản: `viewerIdOf(userId) = "user:<id>"` (không bao giờ trùng `"local"`).
- **Username GitHub** (`Username`, hàm thuần `parseUsername`): bỏ khoảng trắng hai đầu; 1–39 ký tự; ký tự `A–Z a–z 0–9 - _`; không bắt đầu hoặc kết thúc bằng `-` hoặc `_`; không có `--`. Sai → `invalid_username`. Lưu nguyên dạng đã gõ (`username`, để hiển thị) và khoá so trùng `usernameKey` = chữ thường. Duy nhất theo `usernameKey`. Cần kiểm chứng quy tắc với GHES của công ty (mục "Cần kiểm chứng").
- **Vai trò** `role`: `admin` | `member`. 029 chỉ tạo `admin` (trang thiết lập). Chưa kiểm vai trò ở route nào (030, Câu hỏi 2).

### D-3. Mật khẩu
- **Chính sách** (hàm thuần `checkPasswordPolicy`): chuẩn hoá NFC rồi đếm theo code point; 10–128 ký tự (`password_too_short` / `password_too_long`); khác username (so chữ thường, `password_same_as_username`). Không quy tắc ký tự bắt buộc. Không cắt khoảng trắng.
- **Băm** (port `PasswordHasher`, adapter `ScryptPasswordHasher`, chỉ `node:crypto`): `crypto.scrypt` bất đồng bộ, salt 16 byte ngẫu nhiên, khoá 64 byte, `N=2^15, r=8, p=1`, `maxmem` 64 MiB. Chuỗi lưu tự mô tả: `scrypt$N=32768,r=8,p=1$<salt base64>$<hash base64>`, nên đổi tham số sau này không phải migration. So bằng `timingSafeEqual`. Chuỗi hỏng → không khớp (không ném).
- Đăng nhập với username không tồn tại vẫn chạy một lần băm giả (cùng tham số) để thời gian trả lời không lộ username có hay không.
- Nhánh fake (`APP_ADAPTERS=fake`) dùng tham số rẻ (`N=2^10`) cho e2e nhanh; chuỗi tự mô tả nên kiểm vẫn đúng. Test unit của adapter chạy tham số thật ít nhất một lần.

### D-4. Phiên
- Token: 32 byte `crypto.randomBytes`, base64url. DB chỉ lưu `sha256(token)` hex (lộ `app.db` hay bản sao lưu không lộ phiên đang sống).
- Hạn **tuyệt đối 30 ngày** từ lúc tạo, không gia hạn trượt (Câu hỏi 3). Kiểm hạn bằng `Clock`. `GET` không ghi gì (giữ luật ADR-0017), nên không có "lần dùng cuối".
- Một tài khoản có nhiều phiên (nhiều máy, nhiều trình duyệt). Thu hồi = xoá hàng, có hiệu lực ở request kế tiếp.
- Cookie `bt_session_<port>` (Câu hỏi 9): `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`, **không** `Secure` (chỉ HTTP, rủi ro đã chấp nhận). Đăng xuất: xoá hàng + `Max-Age=0`.
- Phiên hết hạn được xoá khi có thao tác ghi của Identity (đăng nhập, thiết lập, đổi mật khẩu), không xoá trong `GET`.

### D-5. Trạng thái app và cổng phiên cho `/api/*`
- **Trạng thái xác thực của app**: `setup_required` (chưa có tài khoản nào) hoặc `ready`.
- `ApiRouteMeta` thêm `public?: true` (chỉ cho route `tool: "app"`; `createApiRouter` ném lúc dựng nếu tool khác khai `public`). Route công khai của 029: `GET /api/health`, `GET /api/session`, `POST /api/session`, `GET /api/setup`, `POST /api/setup`. Route `write` công khai vẫn bắt buộc `Content-Type: application/json` (415).
- **Cổng phiên** (middleware trong `server/identity/`, đặt sau kiểm Host, trước mọi route `/api/*`), cho route không công khai:
  - app `setup_required` → `401 { error: "setup_required" }`.
  - không có cookie, token không khớp hàng nào, hoặc hết hạn → `401 { error: "unauthenticated" }` (cùng mã cho ba ca).
  - hợp lệ → gắn **người dùng hiện tại** `{ userId, username, role, sessionTokenHash }` vào context của request.
  - Ngoại lệ probe vận hành: D-11.
- Không qua cổng: file tĩnh và `index.html` (không chứa dữ liệu), `/__test__/*` (chỉ có ở fake), `/api/*` không khớp route nào (vẫn `404 { error: "not_found" }`, chỉ sau khi qua cổng: chưa đăng nhập thì `401`).
- Host allowlist (ADR-0014) và bind `127.0.0.1` **không đổi** (mở LAN là 032).

### D-6. Thiết lập admin lần đầu (`/setup`)
- Tên gọi: **Thiết lập admin lần đầu**, để không lẫn với **Màn onboarding** `/onboarding` của translator (022, chưa có project).
- **Máy server** = request đến từ socket có địa chỉ loopback: `127.0.0.0/8`, `::1`, `::ffff:127.x.x.x`. Lấy từ socket (`getConnInfo` của `@hono/node-server/conninfo`, Cần kiểm chứng), **không** đọc `Host`, `X-Forwarded-For`, `Forwarded`, `X-Real-IP`. Một hàm duy nhất `clientAddressOf(c)` ở `server/identity/client-address.ts`; nhánh fake bọc hàm này để harness ghi đè được (D-14).
- `GET /api/setup` (công khai):
  - app `ready` → `409 { error: "already_set_up" }`.
  - không phải máy server → `200 { allowedHere: false, suggestedUsername: null }` (không gọi `gh`).
  - máy server → `200 { allowedHere: true, suggestedUsername }`: login của `gh` trên server qua port `ServerGitHubLogin.currentLogin(): Promise<string | null>` (adapter ở composition root bọc `GitHubGateway.checkAccess()` của translator, vì context nền tảng không import tool); lỗi, hết giờ, hoặc login không qua `parseUsername` → `null`.
- `POST /api/setup` (công khai, JSON) body `{ username, password }`:
  - không phải máy server → `403 { error: "setup_local_only" }`, không ghi gì.
  - app `ready` → `409 { error: "already_set_up" }`.
  - `invalid_input` (400) khi body sai dạng; `invalid_username`, `password_too_short`, `password_too_long`, `password_same_as_username` (400).
  - thành công → `201 { user: { username, role: "admin" } }` + `Set-Cookie` (đăng nhập luôn), phát `FirstAdminCreated { userId }`, log `[auth] SETUP user=<id>`.
- Use case `SetUpFirstAdmin`: băm mật khẩu **ngoài** transaction, rồi trong một `UnitOfWork`: đếm tài khoản (> 0 → `already_set_up`), thêm tài khoản `admin`, tạo phiên, phát event. Hai lần gửi đồng thời → đúng một admin, lần sau `already_set_up`.
- Ô nhắc lại mật khẩu chỉ kiểm ở web (server chỉ nhận `password`).

### D-7. Đăng nhập, giới hạn sai, đăng xuất
- `POST /api/session` (công khai, JSON) body `{ username, password }`:
  - app `setup_required` → `409 { error: "setup_required" }`.
  - sai username hoặc mật khẩu → `401 { error: "invalid_credentials" }` (cùng mã, không lộ username có hay không).
  - bị chặn → `429 { error: "too_many_attempts", retryAfterSec }` + header `Retry-After`; khi bị chặn **không** kiểm mật khẩu (kể cả đúng).
  - thành công → `200 { user: { username, role } }` + `Set-Cookie`; cập nhật `lastLoginAt`; xoá phiên hết hạn; log `[auth] LOGIN user=<id>`.
  - username so không phân biệt hoa thường (`usernameKey`).
- **Giới hạn đăng nhập sai** (`LoginThrottle`, trong bộ nhớ, dùng `Clock`; hàm quyết định thuần có test): khoá = `usernameKey` (chuỗi đã gõ, chữ thường) + địa chỉ client. 5 lần sai trong cửa sổ 15 phút → chặn tới hết 15 phút kể từ lần sai đầu của cửa sổ. Thành công → xoá đếm của khoá đó. Restart app → mất đếm (chấp nhận). `/__test__/reset` xoá (Câu hỏi 5).
- `DELETE /api/session` (cần phiên, JSON): xoá phiên hiện tại, `204`, cookie `Max-Age=0`, log `[auth] LOGOUT user=<id>`. Không có phiên → `401` như mọi route.
- `GET /api/session` (công khai): `{ state: "setup_required", setupAllowedHere: boolean }` | `{ state: "anonymous" }` | `{ state: "authenticated", user: { username, role } }`. 030 mở rộng thành "tôi là ai, được gì".

### D-8. Tự đổi mật khẩu
- `PUT /api/account/password` (cần phiên, JSON) body `{ currentPassword, newPassword }`:
  - mật khẩu hiện tại sai → `400 { error: "wrong_current_password" }`; tính vào `LoginThrottle` (khoá = username của phiên + địa chỉ), quá ngưỡng → `429 too_many_attempts`.
  - chính sách D-3 cho `newPassword`; trùng mật khẩu hiện tại → `400 { error: "password_unchanged" }`.
  - thành công → `200`; **thu hồi mọi phiên của tài khoản (kể cả phiên hiện tại) rồi cấp phiên mới** cho request này (`Set-Cookie` mới); cập nhật `passwordChangedAt`; log `[auth] PASSWORD_CHANGED user=<id> revoked=<n>` (Câu hỏi 8).
- Trang `/account` ("Tài khoản") trên shell, có form đổi mật khẩu (mật khẩu hiện tại, mật khẩu mới, nhắc lại).

### D-9. Người xem = người dùng đăng nhập (trả nợ 048)
- `currentViewer(c)` (`server/viewer.ts`) trả `viewerIdOf(userId)` của người dùng hiện tại do cổng phiên gắn; không có (lỗi lắp ráp) → ném (500), không bao giờ rơi về `"local"`. `registerTranslatorApi` không đổi chữ ký.
- `LOCAL_VIEWER` chỉ còn dùng cho việc chuyển lựa chọn cũ.
- Event `FirstAdminCreated { type, userId, viewerId, occurredAt }`, kiểu ở `apps/app/src/shared/events/identity-events.ts` (kernel: hợp đồng event nền tảng mà tool được nghe; `DomainEvent` thêm vào hợp). Tracking đăng ký handler `AdoptLocalViewingProject`: trong transaction của bên phát, nếu có hàng `viewing_project` của `"local"` và chưa có hàng của `viewerId` thì đổi `viewer_id` của hàng đó sang `viewerId`; không thì không làm gì. Không migration mới cho việc này; `0012` không đổi.
- Người dùng chưa có lựa chọn → project đang xem hiệu lực = `seq` nhỏ nhất trong project xem được (ADR-0029, không đổi; Câu hỏi 7).

### D-10. Migration `0013-identity-access.sql`
```sql
-- 029 (ADR-0030): tài khoản và phiên. Thời gian ISO UTC từ Clock.
CREATE TABLE user_account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,                    -- UserId (không dùng lại id); người xem = 'user:' || id
  username TEXT NOT NULL,                                  -- username GitHub như đã gõ
  username_key TEXT NOT NULL UNIQUE,                       -- chữ thường, so trùng
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  password_hash TEXT NOT NULL,                             -- 'scrypt$N=…,r=…,p=…$salt$hash'
  created_at TEXT NOT NULL,
  password_changed_at TEXT NOT NULL,
  last_login_at TEXT
) STRICT;

CREATE TABLE user_session (
  token_hash TEXT PRIMARY KEY NOT NULL,                    -- sha256 hex của token, không lưu token
  user_id INTEGER NOT NULL REFERENCES user_account (id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;
CREATE INDEX user_session_by_user ON user_session (user_id);
```
- Không chèn hàng nào (app nâng cấp lên 029 ở trạng thái `setup_required`). 060 thêm cột "buộc đổi mật khẩu" bằng migration riêng; 033 thêm trạng thái khoá.
- `AUTOINCREMENT`: id không bao giờ dùng lại (tài khoản bị xoá không để `user:<id>` cũ trỏ nhầm sang người mới). `clearAllTables` xoá cả `sqlite_sequence` nên sau `/__test__/reset` id vẫn bắt đầu lại từ 1.

### D-11. Tương thích probe của CLI `service` (Câu hỏi 1)
- `GET /api/health` (công khai) trả thêm `{ ok: true, app: "bridge-tools", build: { version, commit } }` (khoá cũ `ok` giữ nguyên).
- CLI mới (`HttpAppProbe`): `responds` gọi `/api/health` (`app === "bridge-tools"` → `app`), không được thì lùi về `/api/status/summary` như cũ; `buildVersion` đọc `build.version` từ `/api/health`, thiếu thì lùi về `/api/status` (rollback về bản trước 029).
- **Ngoại lệ probe vận hành** (cho CLI của bản đã cài trước 029 deploy lên 029): `GET /api/status/summary` và `GET /api/status` **không cần phiên khi socket là loopback**; từ địa chỉ khác vẫn qua cổng phiên. Chỉ hai route GET này, khai trong một danh sách hằng ở `server/identity/`. Story sau bỏ ngoại lệ khi mọi bản cài đã có CLI ≥ 029 (ghi trong ADR-0030).

### D-12. Log `[auth]`
- Dòng (hàm dựng `auth-line.ts`, có test): `[auth] SETUP user=<id>`, `[auth] LOGIN user=<id>`, `[auth] LOGIN_FAIL reason=invalid_credentials|too_many_attempts from=<địa chỉ>`, `[auth] LOGOUT user=<id>`, `[auth] PASSWORD_CHANGED user=<id> revoked=<n>`, `[auth] PASSWORD_FAIL user=<id> reason=wrong_current_password|too_many_attempts`, khởi động: `[auth] STATE setup_required` (kèm gợi ý "mở http://localhost:<port>/setup trên máy này") hoặc `[auth] STATE ready accounts=<n>`.
- **Không bao giờ** in mật khẩu, token, cookie, hash, và **không in username đã gõ khi thất bại** (người dùng hay gõ nhầm mật khẩu vào ô username). Thêm `[auth]` vào bảng tiền tố của `docs/operations/README.md`.

### D-13. Web
- Route nền tảng ở `apps/app/web/src/app/identity/` (ADR-0017: `app/` giữ "auth context"): `/setup`, `/login`, `/account`. `/setup` và `/login` vẽ **không có sidebar**; `/account` trong shell.
- **Guard phiên** trong `beforeLoad` của route gốc (trước guard onboarding 022 của translator): đọc `GET /api/session` (cache TanStack Query, không gọi lại mỗi lần chuyển trang):
  - `setup_required` → `/setup` (mọi đường trừ `/setup`).
  - `anonymous` → `/login?redirect=<đường hiện tại + search>` (mọi đường trừ `/login`, `/setup`).
  - `authenticated` mà vào `/login` hoặc `/setup` → `redirect` hợp lệ hoặc `/`.
  - Lỗi mạng khi đọc phiên → cho qua (API vẫn chặn, D-5), như guard 022.
- **401 giữa chừng** (phiên bị thu hồi, hết hạn khi trang đang mở): mọi lời gọi API nhận `401` (`unauthenticated` / `setup_required`) → xoá cache, điều hướng `/login?redirect=…` (hoặc `/setup`). Cơ chế ở `shared/api` (đăng ký callback từ `app/`, `shared/` không import `app/`).
- `redirect` chỉ nhận đường tương đối cùng gốc: bắt đầu bằng `/`, không bắt đầu bằng `//` hay `/\`, không phải `/login`/`/setup`; sai → `/` (hàm thuần `safeRedirect`, có test).
- Sidebar: khối người dùng (username), link "Tài khoản" (`/account`), nút "Đăng xuất". Ràng buộc để không vỡ e2e đã khoá ở mục UI.

### D-14. Harness và e2e (không sửa `e2e/specs/**`)
- **Admin mặc định của fake**: username `fake-user` (trùng `FakeGitHub.checkAccess().login`), mật khẩu `fake-password-123`, phiên với token cố định `fake-session-fake-user`, hạn `9999-12-31T00:00:00.000Z`. Được tạo khi app fake khởi động và **sau mỗi `/__test__/reset`** (reset xoá mọi bảng rồi tạo lại). Token cố định chỉ có trong `test-harness/` và chỉ lắp ở nhánh fake.
- Endpoint mới (`apps/app/src/test-harness/identity.ts`, mount trong `/__test__`):

| Endpoint | Tác dụng |
|---|---|
| `POST /__test__/identity/default` | Bảo đảm admin mặc định + phiên cố định tồn tại (idempotent); trả `{ cookieName, token }` |
| `POST /__test__/identity/clear` | Xoá mọi tài khoản và phiên → app `setup_required` |
| `POST /__test__/identity/accounts` | Body `{ username, password, role? }` (mặc định `admin`): tạo tài khoản (qua chính sách D-2/D-3; sai → 400) |
| `POST /__test__/identity/sessions` | Body `{ username }`: tạo phiên mới (hạn theo D-4 từ đồng hồ hiện tại), trả `{ cookieName, token }` |
| `POST /__test__/identity/client-address` | Body `{ address: string \| null }`: mọi request `/api/*` kế tiếp coi như đến từ địa chỉ này (`null` = địa chỉ socket thật). `/reset` về `null` |

- `/__test__/reset` thêm: xoá đếm của `LoginThrottle`, bỏ ghi đè địa chỉ client, tạo lại admin mặc định.
- **`e2e/support/harness.ts`** (không nằm trong lock): thêm fixture tự động (`auto: true`) cho **mọi** test: gọi `POST /__test__/identity/default` rồi `context.addCookies([{ name: cookieName, value: token, url: baseURL }])`. Thứ tự với `harness.reset()` không quan trọng vì reset tạo lại đúng token đó. Thêm vào `Harness`: `clearAccounts()`, `createAccount(...)`, `createSession(username)`, `setClientAddress(address)`; spec 029 xoá cookie bằng `context.clearCookies()`.

## E2E đã khoá: vì sao không phải sửa
Đã rà `e2e/specs/*.spec.ts` (19 file):
- Mọi spec import `test` từ `../support/harness` → nhận fixture tự động, kể cả 3 test không khai `harness` (`008` "AC-14 Issue không tồn tại", "AC-30 Đường lạ"; `011` "AC-17 URL không hợp lệ").
- Gọi API thẳng chỉ qua `page.request` (`008` AC-14, `011`, `023`): `page.request` dùng cookie của browser context → có phiên.
- Tab mới chỉ qua `page.context().newPage()` (`027`, `048`): cùng context, cùng cookie. Không spec nào gọi `browser.newContext()`.
- Không spec nào chặn `/api/session` (`page.route` chỉ khớp `/api/unread`, `/api/issues/**`, `/api/status`, `/api/onboarding`, `/api/viewing-project`, `/api/issues/*/translate-now`, `/api/issues/*/read`).
- Đồng hồ e2e chỉ đặt quanh 2025–2026; phiên mặc định hạn năm 9999.
- Guard phiên chạy trước guard 022 và luôn `authenticated` → `022`, `013b` (onboarding) giữ hành vi.
- `048`: người xem đổi từ `"local"` sang `"user:1"`; sau reset không có lựa chọn nào → mặc định `seq` nhỏ nhất như cũ.
- Sidebar thêm khối người dùng: `008` AC-31/AC-32 và `049` kiểm cấu trúc sidebar → ràng buộc thiết kế ở mục UI.
- Không spec nào gọi route `write` mà bị chặn theo vai trò (029 không kiểm vai trò, Phản biện 3).
- Rủi ro còn lại: thời gian một lượt e2e tăng nhẹ vì guard đọc `/api/session` một lần mỗi lần tải trang.

Nếu một spec cũ đỏ vì lý do không lường trước thì implementer dừng và báo, không sửa spec.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` / `fake-password-123`, browser context đã có cookie phiên của `fake-user` (fixture), một project `org:fake/1`. "Chưa có admin" = `harness.clearAccounts()` + `context.clearCookies()`. "Chưa đăng nhập" = `context.clearCookies()`. Copy trong AC e2e là tạm (chốt ở mục UI sau design); `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Username GitHub (logic thuần)
  Given hàm parseUsername
  Then "octo-cat", "  Octo_Cat  " (→ "Octo_Cat"), "a", chuỗi 39 ký tự hợp lệ → hợp lệ; usernameKey = chữ thường
  And "", "   ", chuỗi 40 ký tự, "-abc", "abc-", "_abc", "a--b", "a b", "tên", "a.b", "a@b" → invalid_username

Scenario: AC-2 Chính sách mật khẩu (logic thuần)
  Then 9 ký tự → password_too_short; 10 ký tự → hợp lệ; 128 → hợp lệ; 129 → password_too_long
  And đếm theo code point sau NFC: "e" + dấu kết hợp U+0301 tính là 1 ký tự
  And mật khẩu bằng username khác hoa thường → password_same_as_username
  And khoảng trắng đầu cuối được giữ (không cắt)

Scenario: AC-3 Băm mật khẩu scrypt (adapter, node:crypto)
  When hash("mat-khau-dung-1") hai lần
  Then hai chuỗi khác nhau (salt), đều dạng "scrypt$N=32768,r=8,p=1$<base64>$<base64>"
  And verify đúng → true; sai một ký tự → false; chuỗi hỏng hoặc tham số lạ → false (không ném)
  And chuỗi băm bằng N=1024 vẫn verify đúng (tham số đọc từ chuỗi)
  And không gọi scryptSync; không thêm dependency ngoài node:crypto

Scenario: AC-4 Migration 0013 và repository (SQLite :memory: và file)
  Given DB ở phiên bản 12 có dữ liệu Tracking và viewing_project của "local"
  When chạy migration
  Then có bảng user_account, user_session, không hàng nào; dữ liệu cũ không đổi
  And thêm hai tài khoản username "Octo" và "octo" → lỗi trùng (username_key UNIQUE)
  And role khác 'admin'/'member' → lỗi CHECK
  And phiên lưu token_hash = sha256 hex của token, không có cột nào chứa token
  And clearAllTables xoá cả hai bảng; tài khoản thêm sau đó có id 1

Scenario: AC-5 Phiên: tạo, tra, hết hạn, thu hồi (application, fake port + SQLite :memory:)
  Given tài khoản A, đồng hồ 2026-12-01T03:00:00Z
  When tạo phiên cho A
  Then token 32 byte base64url (43 ký tự), expires_at = 2026-12-31T03:00:00.000Z
  And resolve(token) → A; resolve("sai") → null
  And đồng hồ 2026-12-31T02:59:59Z → A; 2026-12-31T03:00:00Z → null (hết hạn)
  And resolve không ghi gì vào DB
  And xoá phiên → resolve null; phiên khác của A vẫn còn

Scenario: AC-6 SetUpFirstAdmin
  Given chưa có tài khoản
  When setUp("octo-cat", mật khẩu hợp lệ)
  Then một tài khoản role admin, một phiên, phát đúng một FirstAdminCreated { userId, viewerId "user:<id>" }, tất cả trong một UnitOfWork
  When setUp lần nữa (username khác)
  Then already_set_up; vẫn một tài khoản; không event
  And hai lời gọi đồng thời → đúng một thành công, lời kia already_set_up
  And username sai → invalid_username; mật khẩu sai chính sách → mã tương ứng; không ghi gì

Scenario: AC-7 Đăng nhập và giới hạn sai (application + hàm quyết định thuần)
  Given admin "Octo-Cat" mật khẩu P, đồng hồ T
  Then login("octo-cat", P) → ok, lastLoginAt = T, phiên mới; phiên hết hạn của mọi tài khoản bị xoá
  And login("Octo-Cat", sai) và login("khong-co", P) → invalid_credentials (cùng mã); username không tồn tại vẫn gọi verify một lần (hash giả)
  When 5 lần sai cho ("octo-cat", 10.0.0.5) trong 15 phút
  Then lần thứ 6, kể cả mật khẩu đúng → too_many_attempts, retryAfterSec = số giây tới T_sai_đầu + 15 phút; không verify
  And cùng username từ địa chỉ khác → vẫn đăng nhập được
  And đồng hồ qua T_sai_đầu + 15 phút → đăng nhập đúng được; đếm về 0
  And 4 lần sai rồi 1 lần đúng → đếm về 0
  When chưa có tài khoản nào
  Then login → setup_required

Scenario: AC-8 Đổi mật khẩu (application)
  Given admin A có 3 phiên S1 (hiện tại), S2, S3
  When changePassword(S1, sai, mới hợp lệ)
  Then wrong_current_password; không đổi gì; tính một lần sai vào LoginThrottle
  When changePassword(S1, đúng, = mật khẩu cũ) → password_unchanged
  When changePassword(S1, đúng, "ngan") → password_too_short
  When changePassword(S1, đúng, mới hợp lệ)
  Then ok; S1, S2, S3 không còn hiệu lực; một phiên mới S4 được trả về; passwordChangedAt = giờ hiện tại
  And login bằng mật khẩu cũ → invalid_credentials; mật khẩu mới → ok

Scenario: AC-9 Tracking chuyển lựa chọn project đang xem của "local" cho admin đầu tiên
  Given viewing_project có hàng ("local", P2)
  When FirstAdminCreated { viewerId "user:1" } trong transaction của SetUpFirstAdmin
  Then hàng thành ("user:1", P2); không còn hàng "local"; selected_at giữ nguyên
  And không có hàng "local" → không đổi gì
  And đã có hàng "user:1" → giữ hàng "user:1", hàng "local" không đổi
  And handler ném lỗi → SetUpFirstAdmin rollback (không có tài khoản nào)

Scenario: AC-10 Cổng phiên cho /api/* (HTTP, app.request)
  Given app có admin, phiên hợp lệ token T
  Then mọi route trong bảng route không khai public: không cookie → 401 {"error":"unauthenticated"}; cookie token sai → 401 unauthenticated; cookie T → không phải 401
  And phiên hết hạn (đặt đồng hồ) → 401 unauthenticated
  And route public (GET /api/health, GET/POST /api/session, GET/POST /api/setup) trả lời khi không cookie
  And chưa có tài khoản → route không public trả 401 {"error":"setup_required"}
  And /api/khong-co không cookie → 401; có cookie → 404 {"error":"not_found"}
  And "/", "/issues/x", file tĩnh → không bị cổng chặn
  And route write không public vẫn 415 khi thiếu Content-Type JSON (với cookie hợp lệ)
  And header Authorization, X-Forwarded-For, cookie tên khác không thay được phiên

Scenario: AC-11 Bảng route và metadata public
  Then bảng route có thêm: GET /api/session {app, read, public}, POST /api/session {app, write, public}, DELETE /api/session {app, write}, GET /api/setup {app, read, public}, POST /api/setup {app, write, public}, PUT /api/account/password {app, write}; GET /api/health {app, read, public}
  And createApiRouter ném khi route tool khác "app" khai public
  And route translator không đổi URL, quyền, thứ tự

Scenario: AC-12 HTTP thiết lập admin lần đầu và máy server
  Given chưa có tài khoản
  When GET /api/setup từ socket 127.0.0.1, ::1 hoặc ::ffff:127.0.0.1
  Then 200 { allowedHere: true, suggestedUsername: "<login của gh>" }
  And ServerGitHubLogin lỗi/hết giờ → suggestedUsername null
  When GET /api/setup từ socket 192.168.1.20, kể cả có header Host "localhost", X-Forwarded-For "127.0.0.1", Forwarded "for=127.0.0.1"
  Then 200 { allowedHere: false, suggestedUsername: null }; ServerGitHubLogin không được gọi
  When POST /api/setup từ 192.168.1.20 với body hợp lệ
  Then 403 {"error":"setup_local_only"}; không có tài khoản
  When POST /api/setup từ loopback, body {"username":"octo-cat","password":"<hợp lệ>"}
  Then 201 {"user":{"username":"octo-cat","role":"admin"}}; Set-Cookie bt_session_<port>=…; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000; không có Secure
  And GET /api/setup và POST /api/setup sau đó → 409 {"error":"already_set_up"}
  And body thiếu trường, không phải JSON → 400 invalid_input; username sai → 400 invalid_username; mật khẩu ngắn → 400 password_too_short

Scenario: AC-13 HTTP đăng nhập, phiên, đăng xuất
  Given admin octo-cat
  Then GET /api/session không cookie → {"state":"anonymous"}; có cookie hợp lệ → {"state":"authenticated","user":{"username":"octo-cat","role":"admin"}}
  And chưa có tài khoản: từ loopback → {"state":"setup_required","setupAllowedHere":true}; từ 192.168.1.20 → setupAllowedHere false
  And POST /api/session đúng → 200 + Set-Cookie (thuộc tính như AC-12); sai → 401 invalid_credentials; bị chặn → 429 too_many_attempts + header Retry-After
  And DELETE /api/session có cookie → 204, Set-Cookie Max-Age=0; cookie đó sau đó → 401 unauthenticated
  And đăng nhập từ socket 192.168.1.20 khi đã có admin → thành công (không kiểm địa chỉ)

Scenario: AC-14 HTTP đổi mật khẩu
  When PUT /api/account/password với cookie hợp lệ, body {"currentPassword":…,"newPassword":…} đúng
  Then 200; Set-Cookie mới; cookie cũ → 401; cookie mới dùng được
  And mật khẩu hiện tại sai → 400 wrong_current_password; 5 lần sai → 429 too_many_attempts
  And không cookie → 401 unauthenticated

Scenario: AC-15 Người xem = người dùng đăng nhập
  Given admin A (id 1) và tài khoản B (id 2), mỗi người một phiên; hai project P1, P2
  When A gọi PUT /api/viewing-project {"project":2}
  Then GET /api/viewing-project, /api/issues, /api/backlog của A → project seq 2; của B → seq 1
  And currentViewer với người dùng id 1 trả "user:1"; gọi currentViewer khi chưa có người dùng trong context → ném

Scenario: AC-16 Probe vận hành và GET /api/health
  Given app có admin
  Then GET /api/health không cookie → 200 {"ok":true,"app":"bridge-tools","build":{"version":…,"commit":…}}
  And GET /api/status/summary và GET /api/status không cookie từ socket loopback → 200 như trước 029
  And hai route đó không cookie từ socket 192.168.1.20 → 401 unauthenticated
  And mọi route GET khác không cookie từ loopback → 401
  And HttpAppProbe.responds với app 029 → "app"; với app trước 029 (chỉ có /api/status/summary) → "app"
  And HttpAppProbe.buildVersion với app 029 đọc từ /api/health; với app trước 029 lùi về /api/status

Scenario: AC-17 Log [auth] không chứa bí mật
  Then các dòng SETUP, LOGIN, LOGIN_FAIL, LOGOUT, PASSWORD_CHANGED, PASSWORD_FAIL, STATE đúng mẫu D-12
  And không dòng nào chứa mật khẩu, token, giá trị cookie, chuỗi băm, hay username đã gõ khi thất bại
  And khởi động khi chưa có tài khoản in "[auth] STATE setup_required …/setup…"; có tài khoản in "[auth] STATE ready accounts=<n>"

Scenario: AC-18 safeRedirect (web, logic thuần)
  Then "/issues/I_A" → giữ; "/backlog?state=all" → giữ; "/?q=%E8%AA%B2" → giữ
  And null, "", "issues", "//evil.example", "/\\evil.example", "http://evil.example/", "/login", "/login?redirect=/", "/setup" → "/"

Scenario: AC-19 E2E: chưa có admin → thiết lập admin lần đầu, điền sẵn login của gh
  Given chưa có admin
  When tôi mở "/"
  Then URL là "/setup"; không có "app-sidebar"; "setup-username" có giá trị "fake-user"
  When tôi điền "setup-password" và "setup-password-confirm" "mat-khau-admin-1" rồi bấm "setup-submit"
  Then URL là "/"; Inbox hiện; "sidebar-user" chứa "fake-user"
  When tôi tải lại trang
  Then vẫn ở "/" (phiên còn)

Scenario: AC-20 E2E: thiết lập khi gh lỗi và kiểm form
  Given chưa có admin; failGitHub(1, "not_authenticated")
  When tôi mở "/setup"
  Then "setup-username" trống
  When tôi bấm "setup-submit" khi username trống
  Then "setup-error" hiện lỗi username; vẫn ở "/setup"
  When tôi điền username "octo-cat", mật khẩu "ngan", nhắc lại "ngan"
  Then "setup-error" hiện lỗi độ dài tối thiểu 10 ký tự
  When tôi điền mật khẩu "mat-khau-admin-1", nhắc lại "mat-khau-admin-2"
  Then "setup-error" hiện lỗi nhắc lại không khớp; không gửi request
  When tôi sửa nhắc lại cho khớp và bấm "setup-submit"
  Then URL là "/"; "sidebar-user" chứa "octo-cat"

Scenario: AC-21 E2E: mở thiết lập từ máy khác bị từ chối
  Given chưa có admin; setClientAddress("192.168.1.20")
  When tôi mở "/"
  Then URL là "/setup"; "setup-remote-denied" hiện (đề xuất: "Chưa có tài khoản admin. Mở app trên chính máy đang chạy app để tạo admin."); không có "setup-username"

Scenario: AC-22 E2E: đã có admin thì không vào được trang thiết lập
  When tôi (đã đăng nhập) mở "/setup"
  Then URL là "/"
  When tôi xoá cookie rồi mở "/setup"
  Then URL bắt đầu bằng "/login"

Scenario: AC-23 E2E: chưa đăng nhập → đăng nhập → về đúng trang (như bấm toast)
  Given issue I_A đã tải và dịch; chưa đăng nhập
  When tôi mở "/issues/I_A"
  Then pathname là "/login" và search param "redirect" (đã giải mã) là "/issues/I_A"; không có "app-sidebar"; không có nội dung issue
  When tôi điền "login-username" "FAKE-USER", "login-password" "fake-password-123" rồi bấm "login-submit"
  Then URL là "/issues/I_A"; trang issue hiện đầy đủ
  When tôi mở "/login"
  Then URL là "/"

Scenario: AC-24 E2E: đăng nhập sai và bị chặn tạm thời
  Given chưa đăng nhập
  When tôi đăng nhập "fake-user" với mật khẩu sai
  Then "login-error" hiện (đề xuất: "Sai username hoặc mật khẩu."); vẫn ở "/login"; ô mật khẩu được xoá
  When tôi đăng nhập "khong-ton-tai" với "fake-password-123"
  Then "login-error" hiện đúng câu đó
  When tôi đăng nhập sai thêm cho "fake-user" tới đủ 5 lần sai rồi đăng nhập đúng
  Then "login-error" hiện thông báo bị chặn kèm số phút còn lại (đề xuất: "Sai quá nhiều lần. Thử lại sau 15 phút."); vẫn ở "/login"
  When setClock tới 15 phút sau lần sai đầu rồi đăng nhập đúng
  Then URL là "/"

Scenario: AC-25 E2E: đăng xuất
  When tôi mở "/" rồi bấm "sidebar-logout"
  Then URL là "/login"; không có "app-sidebar"
  When tôi bấm Back của trình duyệt
  Then không thấy dòng issue nào; URL bắt đầu bằng "/login"
  And page.request GET "/api/issues" → 401

Scenario: AC-26 E2E: phiên mất hiệu lực khi trang đang mở
  Given issue I_A đã tải; tôi mở "/" thấy dòng I_A
  When phiên bị thu hồi ở nơi khác (một browser context thứ hai đăng nhập fake-user và đổi mật khẩu)
  Then trong lần làm mới kế tiếp (≤ 10 giây) trang tôi có pathname "/login", search param "redirect" là "/"
  When tôi đăng nhập bằng mật khẩu mới
  Then URL là "/" và thấy dòng I_A

Scenario: AC-27 E2E: tự đổi mật khẩu
  When tôi bấm "sidebar-account"
  Then URL là "/account"; "account-username" chứa "fake-user"
  When tôi nhập mật khẩu hiện tại sai, mật khẩu mới hợp lệ, nhắc lại khớp, bấm "account-password-submit"
  Then "account-password-error" hiện (đề xuất: "Mật khẩu hiện tại không đúng.")
  When tôi nhập mật khẩu mới "ngan"
  Then "account-password-error" hiện lỗi độ dài tối thiểu
  When tôi nhập đúng mật khẩu hiện tại, mật khẩu mới "mat-khau-moi-12", nhắc lại khớp, bấm "account-password-submit"
  Then "account-password-done" hiện (đề xuất: "Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất."); tôi vẫn đang đăng nhập (mở "/" thấy Inbox)
  And một browser context khác đã đăng nhập fake-user trước đó → mở "/" thì về "/login"
  And đăng nhập bằng "fake-password-123" → "login-error"; bằng "mat-khau-moi-12" → vào được

Scenario: AC-28 E2E: project đang xem theo từng người dùng
  Given hai project (như 048); harness tạo tài khoản "dong-nghiep" (admin) và phiên cho tài khoản đó trong browser context thứ hai
  When fake-user đổi project đang xem sang "Bảng thứ hai" (qua "sidebar-project" → card)
  Then trong context thứ hai, "sidebar-project-name" là "Fake Project" và Inbox có I_A, I_D
  When fake-user tải lại "/"
  Then "sidebar-project-name" vẫn là "Bảng thứ hai"

Scenario: AC-29 E2E đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** chạy xanh với fixture mới; e2e/specs.lock.json chỉ thêm dòng của 029, không đổi dòng nào khác

Scenario: AC-30 Bảng kiểm Windows (thủ công, không chặn merge)
  Given máy thật đang chạy bản trước 029 (có project, đã chọn project đang xem khác seq 1), cài bằng service
  When `bridge-tools.cmd deploy` bản 029 (CLI của bản cũ)
  Then deploy OK, không tự rollback; log có "[auth] STATE setup_required"
  When mở http://localhost:4317
  Then chuyển tới /setup, username điền sẵn login gh; tạo admin; Inbox hiện đúng project đã chọn trước khi nâng cấp
  When bấm một toast bản dịch mới
  Then trình duyệt mở trang issue, không hỏi đăng nhập
  When `pnpm -s service restart` rồi mở lại
  Then vẫn đăng nhập
  When `bridge-tools.cmd rollback` (CLI 029 dò app trước 029) rồi deploy lại
  Then cả hai OK; DB rollback theo RollbackDbPlan (user_version 13 > 12 → khôi phục bản sao, cảnh báo mất dữ liệu)
  And mở http://<IP LAN của máy>:4317 từ chính máy đó: Host bị chặn như trước (chưa mở LAN, 032)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit | `apps/app/src/contexts/identity-access/domain/username.test.ts`, `password-policy.test.ts` (mới) |
| AC-3 | unit (adapter, `node:crypto` thật) | `apps/app/src/contexts/identity-access/infrastructure/scrypt-password-hasher.test.ts` (mới) |
| AC-4 | unit (SQLite `:memory:` + file tạm) | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (hoặc file test migration hiện có), `apps/app/src/contexts/identity-access/infrastructure/sqlite-*-repository.test.ts` (mới) |
| AC-5 … AC-8 | unit | `apps/app/src/contexts/identity-access/application/*.test.ts`, `domain/login-throttle.test.ts` (mới) |
| AC-9 | unit (tích hợp SQLite + bus) | `apps/app/src/tools/translator/contexts/tracking/application/adopt-local-viewing-project.test.ts` (mới) |
| AC-10 … AC-16 | unit (HTTP `app.request`, địa chỉ socket giả qua `env`) | `apps/app/src/server/identity/*.test.ts` (mới), `apps/app/src/server/api-route.test.ts`, `apps/app/src/server/app.test.ts`, `apps/app/src/server/viewer.test.ts` (sửa ca "luôn local" của 048 AC-6), `apps/app/src/cli/service/infrastructure/http-app-probe.test.ts` |
| AC-17 | unit | `apps/app/src/server/identity/auth-line.test.ts` (mới), test khởi động hiện có |
| AC-18 | unit (web) | `apps/app/web/src/app/identity/safe-redirect.test.ts` (mới) |
| AC-19 … AC-28 | e2e | `e2e/specs/029-accounts-login-sessions.spec.ts` (mới) |
| AC-29 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-30 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm đăng nhập (029)" |

Harness mới: xem D-14 (cập nhật bảng trong `docs/architecture/testing-harness.md`).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Tài khoản**, **Username GitHub**, **Vai trò**, **Mật khẩu (chính sách, băm)**, **Phiên**, **Người dùng hiện tại**, **Trạng thái xác thực của app**, **Thiết lập admin lần đầu**, **Máy server**, **Route công khai**, **Cổng phiên**, **Giới hạn đăng nhập sai**, **Ngoại lệ probe vận hành**. Sửa **Người xem** (029: `user:<id>` của phiên).
- Aggregate / invariant / event: aggregate `UserAccount` (username duy nhất không phân biệt hoa thường; chỉ một lần thiết lập admin lần đầu; thiết lập chỉ từ máy server); `Session` (chỉ lưu hash token, hạn tuyệt đối, xoá = thu hồi; đổi mật khẩu thu hồi mọi phiên). Event mới `FirstAdminCreated` (Identity → Tracking).
- Port mới: `UserAccountRepository`, `SessionRepository`, `PasswordHasher`, `SessionTokens` (sinh token + hash), `ServerGitHubLogin` (Identity); dùng lại `Clock`, `UnitOfWork`, `DomainEventPublisher`. `ApiRouteMeta.public`. `TrackingRepository` thêm `adoptViewingProject(from, to)` (hoặc tên tương đương).
- Migration: `0013-identity-access.sql`.
- Bounded context mới: `docs/domain/bounded-contexts/identity-access.md`; `context-map.md` thêm dòng.
- ADR: **ADR-0030 (Proposed)** `docs/architecture/adr/0030-accounts-sessions-first-admin-setup.md`. ADR-0029 thêm dòng hệ quả đã thực hiện khi implement xong (không sửa nội dung đã duyệt).

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-08 bởi orchestrator): https://claude.ai/artifact/BM9aH8PgAqhQ8BuUScE2b9 — 21 artboard (setup ×9, login ×6, account + sidebar ×6, gồm loading/error/dark/hẹp).

### Màn hình
- **`/setup`, `/login`**: không sidebar; `<main data-testid="setup-page|login-page">` nền `--surface-1`, căn giữa; dòng thương hiệu ô "B" + "Bridge Tools"; card `--bg`, viền `--border`, `--radius-lg`, padding `--space-6`, rộng tối đa 480px (setup) / 400px (login); một `h1` `t-title-page`; ô nhập có `<label>` + gợi ý `t-meta`; lỗi trong `Notice variant="error"` (`role="alert"`) ngay trên nút gửi; nút chính trải hết card. `/setup` có `Notice variant="warning"` (`role="note"`) trên vùng lỗi. `/login` có dòng "Quên mật khẩu" dưới card.
- **`/account`**: trong shell, `PageLayout`, `TopbarTitle` "Tài khoản" (h1); thân rộng tối đa `--measure`, 2 section `h2`: "Thông tin" (`dl` dáng Facts: Username GitHub, Vai trò) và "Đổi mật khẩu" (câu giải thích, form tối đa 360px, khối lỗi / khối đã đổi, nút chính không trải rộng).
- **Khối người dùng trên sidebar**: `<section aria-label="Người dùng">` cuối sidebar sau `nav`, không đổi thứ tự "Bridge Tools" / `sidebar-project` / "Công cụ". Rộng: viền trên `--border-subtle`; dòng 1 chấm chữ cái đầu (`--ai-soft`/`--ai`) + username (cắt "…"); dòng 2 link "Tài khoản" (`aria-current="page"` ở /account); dòng 3 nút "Đăng xuất". Dưới 900px: cùng DOM, username và nhãn chuyển `sr-only`, còn 2 nút icon 32px có `title`, đứng sau chuông. Implementer: sidebar ngang < 900px thêm `flex-wrap: wrap; row-gap: var(--space-2)`; sidebar rộng ghim khối xuống đáy (`grid-column: 1 / -1; align-self: end`, hàng nav giãn); chạy lại e2e 008 AC-31/32, 048 AC-24, 049 AC-1/2.
- State: guard chờ `GET /api/session` thì không render gì (tránh chớp); `setup-loading` "Đang kiểm tra máy này…"; `setup-load-error` "Không kết nối được app." / "Kiểm tra app còn đang chạy rồi thử lại." / nút "Thử lại".

### Copy chốt
| Chỗ | Copy |
|---|---|
| /setup h1 | Thiết lập admin lần đầu |
| /setup giới thiệu | App chưa có tài khoản nào. Tạo tài khoản admin để bắt đầu; từ nay mở app phải đăng nhập. |
| /setup meta | Chỉ làm được trên chính máy đang chạy app. |
| Nhãn username | Username GitHub |
| Gợi ý username (gh có login / gh lỗi) | Lấy từ `gh` trên máy này. Sửa nếu chưa đúng. / Không đọc được username từ `gh`. Nhập username GitHub của bạn. |
| Mật khẩu / gợi ý / nhắc lại | Mật khẩu / Ít nhất 10 ký tự, khác username. / Nhập lại mật khẩu |
| Cảnh báo | **Không dùng lại mật khẩu công ty** — App chạy qua HTTP, mật khẩu không được mã hoá khi gửi đi. Đặt một mật khẩu chỉ dùng cho Bridge Tools. |
| Nút setup / chờ | Tạo admin và đăng nhập / Đang tạo admin… |
| setup-error | Nhập username GitHub. · Username không hợp lệ: chỉ gồm chữ, số, `-`, `_`, tối đa 39 ký tự, không bắt đầu hay kết thúc bằng `-` hoặc `_`, không có `--`. · Mật khẩu cần ít nhất 10 ký tự. · Mật khẩu tối đa 128 ký tự. · Mật khẩu không được trùng username. · Hai mật khẩu không khớp. · 409: App đã có admin. + "Có người vừa tạo admin trên máy này. [Đi tới đăng nhập]" |
| Lỗi mạng / 5xx (mọi form) | Không kết nối được app. + Kiểm tra app còn đang chạy rồi thử lại. |
| `invalid_input` | Dữ liệu gửi lên không hợp lệ. Tải lại trang rồi thử lại. |
| setup-remote-denied | **Chưa có tài khoản admin. Mở app trên chính máy đang chạy app để tạo admin.** / Vì an toàn, admin đầu tiên chỉ tạo được từ máy đó. Khi đã có admin, tải lại trang này để đăng nhập. / nút "Tải lại" |
| /login h1, nút, chờ | Đăng nhập / Đăng nhập / Đang đăng nhập… |
| login-error | 401: Sai username hoặc mật khẩu. · 429: Sai quá nhiều lần. Thử lại sau {n} phút. (n = ceil(retryAfterSec/60), ≥ 1) + "Đăng nhập tạm khoá cho username này trên máy này." · ô trống (không gửi): Nhập username và mật khẩu. |
| login-forgot | Quên mật khẩu: chưa đặt lại được trong app. Trên máy chạy app, làm theo mục "Quên mật khẩu" trong hướng dẫn vận hành. |
| Sidebar | {username} · Tài khoản (title "Tài khoản ({username})") · Đăng xuất |
| /account | Tài khoản · Thông tin · Username GitHub · Vai trò: Admin · Đổi mật khẩu |
| /account giải thích | Đổi xong, mọi phiên đăng nhập khác (máy khác, trình duyệt khác) bị đăng xuất. Trình duyệt này vẫn đăng nhập. |
| /account nhãn | Mật khẩu hiện tại / Mật khẩu mới (gợi ý: Ít nhất 10 ký tự, khác username và khác mật khẩu hiện tại.) / Nhập lại mật khẩu mới |
| Nút /account / chờ | Đổi mật khẩu / Đang đổi… |
| account-password-error | Mật khẩu hiện tại không đúng. · Nhập mật khẩu hiện tại. · Mật khẩu mới cần ít nhất 10 ký tự. · Mật khẩu mới tối đa 128 ký tự. · Mật khẩu mới không được trùng username. · Mật khẩu mới phải khác mật khẩu hiện tại. · Hai mật khẩu mới không khớp. · Sai quá nhiều lần. Thử lại sau {n} phút. |
| account-password-done | Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất. + "Trình duyệt này vẫn đăng nhập. Máy và trình duyệt khác phải đăng nhập lại bằng mật khẩu mới." |

Hành vi form: setup kiểm ở web theo thứ tự username → độ dài → khớp, lỗi thì không gửi, focus ô sai; login sai thì xoá ô mật khẩu, focus vào đó, giữ username; account đổi xong xoá cả ba ô. Đăng xuất: chờ thì `aria-busy`; 401 coi như đã đăng xuất → /login; lỗi mạng ở lại.

### data-testid
`setup-page`, `setup-username`, `setup-password`, `setup-password-confirm`, `setup-submit`, `setup-error`, `setup-remote-denied`, `setup-loading`, `setup-load-error`, `setup-password-warning`, `setup-remote-reload`; `login-page`, `login-username`, `login-password`, `login-submit`, `login-error`, `login-forgot`; `sidebar-user` (span chỉ chứa username), `sidebar-account` (`<a href="/account">`), `sidebar-logout` (`<button>`); `account-page` (trên `main` của `PageLayout`), `account-username`, `account-role`, `account-current-password`, `account-new-password`, `account-new-password-confirm`, `account-password-submit`, `account-password-error`, `account-password-done`.

Thuộc tính: `autocomplete` `username` / `new-password` / `current-password`; username `autocapitalize="none"` `spellcheck="false"`; nút gửi khi chờ `aria-busy="true"` + `disabled`; lỗi `role="alert"` + `id` cho `aria-describedby`; "đã đổi" `role="status"`; form `noValidate`; form /account có `<input hidden autocomplete="username">`.

### Quyết định GATE 2 (orchestrator)
- Giữ: copy AC nguyên văn + dòng phụ `t-meta`; `account-role`; nút "Tải lại" ở remote-denied và link "Đi tới đăng nhập" ở 409.
- Thêm biến thể `success` cho `shared/ui/Notice` (token `--status-ok`/`--status-ok-bg`, icon check) cho `account-password-done`.
- Để story sau: câu "Phiên đăng nhập đã hết hạn…" khi bị đẩy về /login giữa chừng.
- README vận hành phải có mục tên đúng "Quên mật khẩu" (dòng `login-forgot` trỏ tới).
- Artifact design system thiếu `status-warning(-bg)`, `scrim` so với repo: không chặn 029, ghi lại để đồng bộ sau.

## Ngoài phạm vi
- Phân quyền theo vai trò, tool, project; `access: "self"`; lọc sidebar theo quyền; API "tôi được gì" đầy đủ (030).
- Member chỉ xem translator, chưa đọc chỉ của admin (031). Link mời, tạo member (058, 059). Màn Thành viên, khoá tài khoản, nhiều admin, sửa username (033).
- Đặt lại mật khẩu, mật khẩu tạm, buộc đổi, CLI `user …` (060).
- Mở LAN, mở rộng allowlist `Host`, link bằng địa chỉ LAN (032). HTTPS. IP check. Xác minh username GitHub thật (OAuth GHES).
- "Ghi nhớ đăng nhập" tuỳ chọn, gia hạn phiên trượt, danh sách phiên đang mở để tự thu hồi.
- Member xác nhận lẫn nhau để khôi phục (câu epic để 029/033 hỏi lại): 029 chưa có member; khuyến nghị **không** (Câu hỏi 13).

## Câu hỏi mở
(Người dùng đã uỷ quyền cho orchestrator chốt; GATE 1 ngày 2026-12-08: orchestrator chốt theo khuyến nghị cho mọi câu, riêng câu 12 xem ghi chú.)
- [x] **1. Ngoại lệ probe vận hành (D-11).** Cho `GET /api/status/summary` và `GET /api/status` chạy không cần phiên khi socket là loopback, để CLI của bản đã cài deploy được lên 029 không tự rollback? **Khuyến nghị: có**, kèm `/api/health` mang `build` cho CLI mới; ai đã ở trên máy server thì đọc được `app.db` trong `dataDir` nên ngoại lệ không mở thêm dữ liệu. Phương án khác: buộc cài lại (`service uninstall` + `install`) khi lên 029 (trái ADR-0027 "deploy của bản cũ phải cài được bản mới").
- [x] **2. "Route `write` chỉ admin" làm ở 029 hay 030?** **Khuyến nghị: 030.** 029 không có đường tạo member; 030 làm authz cùng `access: "self"`. 029 vẫn có cột `role`.
- [x] **3. Thời hạn phiên.** **Khuyến nghị: 30 ngày tuyệt đối, không gia hạn trượt** (không phải ghi DB trong `GET`; mỗi tháng đăng nhập lại một lần). Khác: 7 ngày (an toàn hơn khi HTTP, phiền hơn); gia hạn trượt (phải ghi khi đọc).
- [x] **4. Độ dài mật khẩu tối thiểu.** **Khuyến nghị: 10** (tối đa 128, không ép loại ký tự, khác username). Áp cả cho member ở 059.
- [x] **5. Ngưỡng giới hạn sai.** **Khuyến nghị: 5 lần sai / 15 phút theo (username, địa chỉ client), trong bộ nhớ.** Theo riêng username thì người trong LAN khoá được admin bằng cách cố tình gõ sai; theo riêng địa chỉ thì một máy dò được nhiều username.
- [x] **6. Username admin khi thiết lập.** Điền sẵn login `gh`, **cho sửa** (chỉ kiểm định dạng) hay bắt buộc đúng login `gh`? **Khuyến nghị: cho sửa** (`gh` có thể lỗi hoặc thiếu scope, `checkAccess` khi đó ném dù có login).
- [x] **7. Người dùng mới mặc định xem project nào** (câu epic giao cho 029). **Khuyến nghị: giữ mặc định ADR-0029** (`seq` nhỏ nhất trong project xem được; sau 031 là trong board được cấp). Riêng admin đầu tiên nhận lựa chọn của `local` (D-9).
- [x] **8. Đổi mật khẩu thu hồi phiên nào.** **Khuyến nghị: mọi phiên kể cả phiên hiện tại, cấp phiên mới cho tab đang đổi** (tab đó không bị đăng xuất; mọi máy khác phải đăng nhập lại).
- [x] **9. Tên cookie có cổng (`bt_session_<port>`).** **Khuyến nghị: có**, vì user vừa chạy bản cài vừa `pnpm dev` trên cùng `localhost`; cookie không phân biệt cổng.
- [x] **10. Tách story.** **Khuyến nghị: giữ một story**, làm theo thứ tự kế hoạch; nếu vượt một ngày thì tách đổi mật khẩu (D-8, AC-8, AC-14, AC-27) thành `029b` ngay sau, trước 060.
- [x] **11. `SameSite`.** Đã chốt `Lax` (orchestrator). **Khuyến nghị:** sửa dòng 9.1 của epic (đang ghi `Strict`) và dòng bảng kiểm "Laptop của admin… không cần đăng nhập" (Phản biện 8).
- [x] **12. Quên mật khẩu trước khi có 060.** **Khuyến nghị: làm 060 ngay sau 029**; trong lúc chờ, README vận hành ghi lối tạm (dừng app, xoá hai bảng `user_session`, `user_account` bằng một lệnh `node` dùng `node:sqlite`, chạy lại → app về trạng thái thiết lập, chỉ từ máy server). Implementer viết và thử lệnh đó trong bảng kiểm AC-30. **Chốt (orchestrator):** giữ thứ tự user đã duyệt (029 → 030 → 058 → 060 …), không đẩy 060 lên ngay sau 029; lối tạm trong README vận hành đủ cho tới 060 vì các story giữa chưa mở LAN và user chưa deploy giữa chừng.
- [x] **13. Member xác nhận lẫn nhau để khôi phục member** (câu epic để 029/033 hỏi). **Khuyến nghị: không**; không có trong 029; hỏi lại ở 033 nếu cần.

## Cần kiểm chứng
- `getConnInfo(c)` của `@hono/node-server/conninfo` (phiên bản đang dùng, `^1.13`) trả `remote.address` từ socket; trong test `app.request(url, init, env)` truyền được `env.incoming.socket.remoteAddress` giả. Cách kiểm: đọc mã nguồn gói đã cài, viết test AC-12 trước. Không được thì đọc `c.env.incoming.socket.remoteAddress` trực tiếp trong `clientAddressOf`.
- Địa chỉ socket với server bind `127.0.0.1` khi trình duyệt mở `localhost` (IPv4 `127.0.0.1` hay IPv6 `::ffff:127.0.0.1`). Cách kiểm: log `from=` trong AC-30.
- Quy tắc username trên GHES của công ty (GHES chuẩn hoá username khi dùng SAML/LDAP: có thể có `-`, `_`, hậu tố). Cách kiểm: `gh api user --jq .login` trên máy server, hỏi user vài username đồng nghiệp; nới D-2 nếu cần (không chặn 029 vì chỉ có admin, login lấy từ `gh`).
- `crypto.scrypt` với `N=2^15, r=8, p=1` trên laptop Windows mất bao lâu (kỳ vọng 50–150 ms). Cách kiểm: đo trong AC-30; > 300 ms thì giảm `N` (chuỗi tự mô tả nên không cần migration).
- Playwright: fixture `auto: true` dùng fixture có sẵn `context` và `context.addCookies` với `url` chạy trước mọi test kể cả test chỉ khai `{ page }`. Cách kiểm: chạy toàn bộ e2e sau bước harness của kế hoạch (trước khi bật cổng phiên thì vô hại).
- Windows có mở URL của toast bằng điều hướng mang cookie `SameSite=Lax` không (kỳ vọng có: điều hướng cấp cao nhất). Cách kiểm: AC-30.

## Kế hoạch implement
(TDD, mỗi bước một commit; bước nào xong cũng phải `pnpm test` xanh, từ bước 7 phải `pnpm e2e` xanh không sửa spec cũ.)
1. **Domain Identity:** `contexts/identity-access/domain/` `username.ts` (`parseUsername`), `password-policy.ts`, `session.ts` (hạn, `viewerIdOf`), `login-throttle.ts` (hàm quyết định thuần) + test (AC-1, AC-2, phần thuần AC-5, AC-7).
2. **Hạ tầng mật mã:** `infrastructure/scrypt-password-hasher.ts`, `session-tokens.ts` (random + sha256) + test (AC-3). Port `password-hasher.port.ts`, `session-tokens.port.ts`.
3. **Lưu trữ:** migration `0013-identity-access.sql` + test nâng cấp từ 12; `SqliteUserAccountRepository`, `SqliteSessionRepository` + test (AC-4); kiểm `clearAllTables`.
4. **Application:** `SetUpFirstAdmin`, `LogIn`, `ResolveSession`, `LogOut`, `ChangePassword`, `AuthState` (đếm tài khoản), `LoginThrottle` (bộ nhớ + `Clock`), port `ServerGitHubLogin` + test (AC-5 … AC-8).
5. **Event + Tracking:** `shared/events/identity-events.ts` (`FirstAdminCreated`, thêm vào `DomainEvent`), handler `AdoptLocalViewingProject` + phương thức repository + test tích hợp (AC-9). Cập nhật `architecture.test.ts` nếu cần ngoại lệ có tên.
6. **HTTP (chưa bật cổng):** `ApiRouteMeta.public` + kiểm trong `createApiRouter`; `server/identity/` (`client-address.ts`, `session-cookie.ts`, `auth-line.ts`, `identity-api.ts`: `/api/session`, `/api/setup`, `/api/account/password`); `GET /api/health` thêm `app` + `build`; wiring trong `composition-root.ts` (fake: tham số scrypt rẻ, `ServerGitHubLogin` bọc `FakeGitHub`; thật: bọc `GhCliGateway`); bảng route trong `api-route.test.ts` (AC-11, AC-12, AC-13, AC-14, AC-17).
7. **Harness + fixture e2e (trước khi bật cổng):** `test-harness/identity.ts` (D-14), reset tạo lại admin mặc định, fake khởi động có admin mặc định; `e2e/support/harness.ts` thêm fixture tự động + method; cập nhật `docs/architecture/testing-harness.md`. Chạy toàn bộ e2e: xanh.
8. **Bật cổng phiên:** middleware (D-5) + ngoại lệ probe (D-11); `currentViewer` đọc người dùng (D-9, sửa `viewer.test.ts`); dòng `[auth] STATE` lúc khởi động (AC-10, AC-15, AC-16 phần server, AC-17). Chạy toàn bộ e2e: xanh không sửa spec (AC-29). Đỏ vì lý do ngoài dự kiến → dừng, báo.
9. **CLI `service`:** `HttpAppProbe` dùng `/api/health`, lùi về route cũ + test (AC-16 phần CLI).
10. **Web:** `shared/api` callback 401; `app/identity/` (`safe-redirect.ts` + test AC-18, `session.ts` query + guard trong `rootRoute`/`app/router.tsx`, trang `/setup`, `/login`, `/account`); khối người dùng trên sidebar; theo mục UI sau design. Chạy e2e 029 (AC-19 … AC-28) + toàn bộ.
11. **Docs:** `docs/operations/README.md` (lần đầu sau nâng cấp: `/setup`; luôn mở bằng `http://localhost:4317`; rủi ro HTTP; lối tạm khi quên mật khẩu; tiền tố `[auth]`), `docs/spikes/diagnose.md` mục "Kiểm đăng nhập (029)" (AC-30), `apps/app/src/CLAUDE.md` (bản đồ thư mục: `contexts/identity-access`, `server/identity`, tiền tố `[auth]`), `apps/app/web/CLAUDE.md` (`app/identity`, guard phiên), `docs/product/tools/translator/README.md` (người xem = người dùng đăng nhập), `docs/domain/*` bỏ chữ draft, roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-08 | Analyst viết spec draft: 30 AC (18 unit, 10 e2e mới, 1 e2e toàn bộ, 1 thủ công), Cần UI: có. Phát hiện: CLI `service` cũ dò `/api/status*` sẽ tự rollback khi deploy lên 029 (D-11); `viewing_project` không chuyển được bằng migration (event `FirstAdminCreated`); harness tạo admin + phiên cố định, fixture tự động gắn cookie để e2e cũ không đổi. 13 câu hỏi mở, đều có khuyến nghị. Thêm thuật ngữ vào `ubiquitous-language.md`, tạo `bounded-contexts/identity-access.md`, dòng mới trong `context-map.md`, ADR-0030 Proposed |
| GATE 1 | 2026-12-08 | Orchestrator duyệt thay user (user uỷ quyền toàn bộ phiên): chốt 13 câu theo khuyến nghị (câu 12: giữ thứ tự 060 sau 058, dùng lối tạm trong README). Sửa epic: `SameSite=Lax` (mục 9.1, dòng 029), dòng bảng kiểm "không cần đăng nhập" lỗi thời. Spec → approved |
| 2 Design / GATE 2 | 2026-12-08 | Canvas https://claude.ai/artifact/BM9aH8PgAqhQ8BuUScE2b9 (21 artboard). Orchestrator duyệt; quyết định ở mục UI. Thêm testid `setup-loading`, `setup-load-error`, `setup-password-warning`, `setup-remote-reload`, `login-forgot`, `account-role` |
| 3 Khoá hành vi / GATE 3 | 2026-12-08 | `e2e/specs/029-accounts-login-sessions.spec.ts` 10 test (AC-19→28) đỏ vì thiếu tính năng (404 `/__test__/identity/*`, thiếu `/login`, `/setup`); e2e cũ 162 passed với fixture `defaultSession` (bỏ qua khi endpoint 404). Orchestrator duyệt (user uỷ quyền lock), `pnpm e2e:lock` |
| 4 Implement lượt 1 | 2026-12-08 | Bước 1–5 xong (3162fcc…2d98560); test 2145 xanh, typecheck xanh (orchestrator tự chạy). Quyết định: ngưỡng 429 = lần thứ 6 (sau 5 lần sai) cho cả đăng nhập và đổi mật khẩu; L12 cho phép `contexts/identity-access` (PLATFORM_CONTEXTS). Lượt 2 (bước 6–9) cần thêm test tích hợp `SetUpFirstAdmin` thật + handler AC-9 ở file gốc |
| 4 Implement lượt 2 | 2026-12-08 | Bước 6–9 xong (5db1bc7…fd60a02). Orchestrator tự chạy: typecheck xanh, test 2196 xanh, e2e cũ 162 passed (trừ 029). Quyết định: `[auth] STATE` in ở `main-wiring.ts`; admin mặc định fake băm `scryptSync` tham số rẻ; `POST /api/setup` kiểm 403 → 409 → 400; 429 có `retryAfterSec` + `Retry-After`; ADR-0030 ghi bỏ ngoại lệ probe khi mọi bản cài có CLI ≥ 029. Còn: lượt 3 (bước 10 web, 11 docs) |
| 4 Implement lượt 3 | 2026-12-08 | Bước 10–11 xong (f6537df web, a644425 docs). Quyết định: bắt 401 bằng bọc `globalThis.fetch` một lần (`shared/api/session-expiry.ts`); `setRootGuard` trong `shared/router/root-route.ts`; guard chỉ cache khi `authenticated` |
| 5 Verify | 2026-12-08 | Orchestrator chạy `pnpm verify`: typecheck xanh, unit 2213 xanh, lock OK (20 file), e2e 193 passed |
| 6 Review | 2026-12-08 | Reviewer APPROVE, 0 must-fix, 2 should-fix (throttle vượt được bằng request song song; `safeRedirect` không chặn ký tự điều khiển `/\t/evil`), 4 nit. Orchestrator quyết: sửa hết trong 029 (kể cả nit 6: thêm `AUTOINCREMENT` vào 0013 vì migration chưa merge vào main; sửa README "Quên mật khẩu"). Giao implementer sau 30 phút chờ |
| 6b Sửa theo review | 2026-12-08 | 7334e1f, 2d6cf66, 96fd808: sửa đủ 2 should-fix + 4 nit (throttle `reserve` trước verify + trần 10 000 khoá; `safeRedirect` từ chối `[\x00-\x20\x7f]`; `<Navigate>`; hash giả tính sẵn; interceptor chỉ `/api/` cùng origin, bỏ `DELETE /api/session`; `AUTOINCREMENT`, lệnh Quên mật khẩu xoá cả `viewing_project`). Orchestrator chạy lại `pnpm verify`: unit 2217 xanh, lock OK, e2e 193 passed |
| 7 Hoàn tất | 2026-12-08 | Spec done, roadmap ✅, ADR-0030 Accepted (orchestrator, user uỷ quyền). Push nhánh `claude/ecstatic-ritchie-q8jqkf`; **chưa tạo PR** (quyết định phiên: các story nối tiếp cùng nhánh, cuối phiên hỏi user gộp/tách PR). Còn chờ user: bảng kiểm Windows AC-30 (`docs/spikes/diagnose.md`) |
