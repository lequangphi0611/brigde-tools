# 060 — CLI khôi phục: liệt kê tài khoản, đặt lại mật khẩu (mật khẩu tạm + buộc đổi)

- Trạng thái: done
- Tool: platform (dùng chung mọi tool)
- Context: **Identity & Access** (cột "buộc đổi mật khẩu", migration `0016`; use case `ResetPassword`, `ListAccounts`; port `TemporaryPasswords`); HTTP nền tảng `apps/app/src/server/identity/` (cổng phiên chặn người phải đổi mật khẩu); CLI mới `apps/app/src/cli/user/`, gọi qua CLI `service` (`bridge-tools.cmd user …`, `pnpm -s service user …`); web shell (trang buộc đổi mật khẩu, dòng `login-forgot`)
- Cần UI: **có** (một trang nhỏ: buộc đổi mật khẩu sau khi đăng nhập bằng mật khẩu tạm, không sidebar; sửa copy `login-forgot` trên `/login`; mục UI chờ bước design)

> **Nguồn:** dòng 060 của `docs/product/roadmap.md` (replan 2026-12-08): "CLI khôi phục: `user list`, `user reset-password` (mật khẩu tạm, buộc đổi, thu hồi phiên)". Cỡ S, phụ thuộc 029 (✅); 030, 058 đã xong. Epic `docs/product/epics/platform.md` dòng 060: "`bridge-tools.cmd user list|reset-password <login>` — mật khẩu tạm in một lần, **buộc đổi ở lần đăng nhập kế tiếp**, thu hồi mọi phiên, log `[auth]`; cơ chế đặt lại (chuyển từ 029) dùng chung với 033. Lối khôi phục cuối, luôn có, khi admin quên mật khẩu (kể cả khi chỉ có một admin; GATE 3)".
>
> **Đã chốt ở epic, 029, 030 (không hỏi lại):** không có CLI quản trị tài khoản hay cấp quyền, CLI chỉ khôi phục (GATE 4, ADR-0031 mục 8); phiên lưu phía server, thu hồi = xoá hàng, có hiệu lực ở request kế tiếp (ADR-0030); băm scrypt (`ScryptPasswordHasher`); chính sách mật khẩu 10–128 code point (`checkPasswordPolicy`); `LoginThrottle` trong bộ nhớ của process app; vai trò và quyền đọc lại từ DB mỗi request; 033 dùng lại cơ chế đặt lại trên web.

## User story
Là người vận hành có quyền vào máy chạy app (thường là chính admin), tôi muốn xem danh sách tài khoản và đặt lại mật khẩu của một tài khoản bằng lệnh trên máy server, để khi admin (hay member) quên mật khẩu vẫn vào lại được app mà không phải xoá tài khoản, mất quyền hay mất project đang xem như lối tạm của 029.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** Đây là lối khôi phục mà 029 (Phản biện 6, ADR-0030 "Hệ quả") hứa và 030 (D-3 docs) trỏ tới. 033 (màn Thành viên) sẽ có "đặt lại mật khẩu" trên web: 060 làm phần lõi (use case + cờ buộc đổi + trang buộc đổi), 033 chỉ thêm nút cho admin. Không trùng 059 (tạo tài khoản).
2. **Cỡ S bị đánh giá thấp: thực tế gần M.** "Buộc đổi ở lần đăng nhập kế tiếp" không chỉ là một cột: phải có (a) cổng phiên chặn mọi API khác khi cờ bật, (b) trang web cho người bị buộc đổi (người đó không dùng được gì khác, kể cả sidebar), (c) e2e cho luồng đó. Cộng với CLI (phân tích lệnh, đọc `dataDir`, mở DB khi app đang chạy) và migration. Ước lượng: ~1 ngày. **Khuyến nghị: giữ một story** (CLI vô dụng nếu thiếu trang buộc đổi: người có cờ bị kẹt; ngược lại trang buộc đổi không ai bật được nếu thiếu CLI). Nếu vượt một ngày: tách phần web (AC-13 … AC-20) thành `060b` ngay sau, còn server + CLI (AC-1 … AC-12) đứng riêng; giữa hai phần, cổng phiên chưa chặn nên người có cờ vẫn đổi được ở `/account` (Câu hỏi 9).
3. **CLI không chạy trong e2e** (e2e chạy app fake qua HTTP; CLI là process khác mở thẳng `app.db`). Vì vậy: lõi đặt lại là use case `ResetPassword` dùng chung; CLI khoá bằng test integration với SQLite file tạm (phân tích lệnh, đọc `dataDir`, in kết quả, đồng thời với kết nối thứ hai); harness có endpoint gọi **cùng use case** với mật khẩu tạm cố định, để e2e khoá luồng web (đăng nhập bằng mật khẩu tạm → buộc đổi → thu hồi phiên). Bảng kiểm Windows (AC-23) khoá `bridge-tools.cmd user …` trên máy thật.
4. **Vào bằng `bridge-tools.cmd` hiện có, không thêm file `.cmd`.** `bridge-tools.cmd` chỉ chạy `apps/app/src/cli/service/main.ts` của release hiện hành, và deploy không viết lại file `.cmd` (ADR-0027: `switch` chỉ ghi `deploy.json`, `current.txt`, `launcher.mjs`). Thêm lệnh con `user` vào CLI `service` là cách duy nhất để bản đã cài có lệnh mới ngay sau deploy. Luật L6 (`cli/service/` không import `contexts/`) buộc code CLI khôi phục nằm riêng ở `cli/user/` và `cli/service/main.ts` chỉ nạp nó khi lệnh là `user` (D-7). Quyết định này + việc process thứ hai ghi `app.db` khi app đang chạy → ADR-0033 (Proposed).
5. **CLI ghi thẳng DB trong lúc app chạy.** `app.db` ở WAL, `busy_timeout = 5000`, giao dịch `BEGIN IMMEDIATE` (`openDatabase`, `transactionOn`) nên ghi từ process thứ hai an toàn và tuần tự với app. App đọc phiên và tài khoản từ DB mỗi request (`ResolveSession`, `ReadUserAccess`, `AuthState` không cache) nên thu hồi phiên và mật khẩu mới có hiệu lực ngay ở request kế tiếp, không cần restart. Rủi ro còn lại: `LoginThrottle` nằm trong bộ nhớ app, CLI không xoá được (Câu hỏi 6).
6. **Bẫy: `new DatabaseSync(path)` tạo file rỗng nếu chưa có.** Chạy sai `dataDir` (vd. thiếu `APP_DATA_DIR` của `service.json`) sẽ tạo `app.db` rác. CLI phải kiểm file tồn tại trước khi mở, đọc `env` của `service.json` như `deploy` (D-6), và in đường dẫn DB đang dùng.
7. **Bẫy: schema.** CLI của release mới có thể gặp DB chưa migrate (chạy từ thư mục nguồn mới hơn bản cài) hoặc DB mới hơn code (thư mục nguồn cũ). CLI **không** chạy migration (app cũ đang chạy có thể không hiểu schema mới); từ chối khi `user_version < 16` hoặc lớn hơn số migration của code (D-6).
8. **"Log `[auth]`" của epic:** CLI là process khác, ghi chung `logs\app.log` với app (app tự xoay vòng file khi > 1 MiB) có thể đua trên Windows. Đề xuất CLI chỉ in ra stdout; dấu vết trong `app.log` có ở lần đăng nhập/đổi mật khẩu kế tiếp (`[auth] LOGIN … must_change=1`, `[auth] PASSWORD_CHANGED … forced=1`) (Câu hỏi 7).
9. **"Admin cuối cùng" không phải vấn đề ở 060:** đặt lại mật khẩu không đổi vai trò, không khoá, không xoá tài khoản; admin duy nhất đặt lại cho chính mình là ca chính. Luật "không hạ/khoá admin cuối" thuộc 033.

## Quyết định thiết kế (orchestrator duyệt GATE 1, 2026-12-09)

### D-1. Mật khẩu tạm và cờ buộc đổi (domain Identity)
- **Mật khẩu tạm**: do hệ thống sinh ngẫu nhiên (không cho người chạy nhập, Câu hỏi 1), dạng `xxxx-xxxx-xxxx-xxxx` (19 ký tự), mỗi `x` lấy đều từ bảng 31 ký tự `abcdefghjkmnpqrstuvwxyz23456789` (chữ thường, bỏ `i l o 0 1` dễ nhầm). Entropy 16 × log2(31) ≈ 79 bit. Sinh bằng `crypto.randomInt` (không lệch). Qua chính sách mật khẩu (19 code point); trường hợp trùng username (về lý thuyết có thể, username GitHub cho `-`) thì sinh lại.
- **Buộc đổi mật khẩu** `mustChangePassword: boolean` trên `UserAccount`. Bật khi đặt lại; tắt khi tự đổi mật khẩu thành công (`ChangePassword`). Tài khoản tạo ở `/setup` (029) và qua link mời (059) không bật.
- Không có hạn cho mật khẩu tạm (Câu hỏi 4). Mật khẩu tạm là mật khẩu thật của tài khoản cho tới khi đổi (băm như mọi mật khẩu); không lưu rõ ở đâu.

### D-2. Migration `0016-password-reset.sql`
```sql
-- 060 (ADR-0033): cờ buộc đổi mật khẩu ở lần đăng nhập kế tiếp (đặt lại mật khẩu bằng CLI khôi phục; 033 dùng lại).
ALTER TABLE user_account ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1));
```
- Hàng có sẵn nhận `0`. `0013`–`0015` không đổi. Rollback về bản trước 060 dùng `RollbackDbPlan = restore` (ADR-0027) như mọi bản có migration mới.

### D-3. Use case và port (Identity, `contexts/identity-access/application/`)
- Port mới `TemporaryPasswords.generate(): string` (adapter `CryptoTemporaryPasswords` ở `infrastructure/`, `node:crypto`; fake trả chuỗi cố định cho test).
- `UserAccountRepository` thêm: `resetPassword(id, passwordHash, at)` (ghi hash, `passwordChangedAt = at`, `mustChangePassword = true`), `list(): UserAccount[]` (theo `id` tăng dần); `changePassword` tắt cờ; `UserAccount` thêm `mustChangePassword`.
- `SessionRepository` thêm `countActiveByUser(now): Map<UserId, number>` (phiên `expiresAt > now`) cho `user list`.
- **`ResetPassword.reset(username)`** → `{ ok: true, userId, username, role, temporaryPassword, revoked }` | `{ ok: false, error: "user_not_found" }`:
  - tra theo `usernameKey` (chữ thường của chuỗi đã bỏ khoảng trắng hai đầu); chuỗi không qua `parseUsername` cũng là `user_not_found`;
  - sinh mật khẩu tạm (qua chính sách, trùng username thì sinh lại, tối đa 3 lần rồi ném), băm **ngoài** transaction;
  - trong một `UnitOfWork`: tra lại tài khoản (mất giữa chừng → `user_not_found`), `resetPassword`, `deleteExpired(now)` rồi `deleteAllOfUser` (đếm `revoked` chỉ phiên còn hạn);
  - không đụng `LoginThrottle` (nằm ở process app), không đổi vai trò, quyền, project đang xem.
  - Người gọi: CLI khôi phục (060), harness (060), màn Thành viên (033, kiểm "ai được đặt lại cho ai" ở tầng gọi).
- **`ListAccounts.list()`** → `{ id, username, role, createdAt, lastLoginAt, passwordChangedAt, mustChangePassword, activeSessions }[]` theo `id` tăng dần; không trả hash. 033 dùng lại được.
- `ResolveSession` gắn thêm `mustChangePassword` vào `CurrentUser`; `LogIn` trả thêm `mustChangePassword` trong `user`.
- `ChangePassword` (029 D-8) không đổi hợp đồng: vẫn đòi mật khẩu hiện tại (ở đây là mật khẩu tạm, Câu hỏi 3); `newPassword` trùng mật khẩu tạm → `password_unchanged`; thành công tắt cờ, thu hồi mọi phiên, cấp phiên mới.

### D-4. Cổng phiên khi buộc đổi (`server/identity/`)
- Phiên hợp lệ của tài khoản `mustChangePassword = true` chỉ được gọi: route công khai (như cũ), `DELETE /api/session` (đăng xuất), `PUT /api/account/password` (đổi mật khẩu). Danh sách là hằng `PASSWORD_CHANGE_ALLOWED` cạnh `OPERATIONAL_PROBE_PATHS`.
- Route khác (mọi tool, mọi mức `read`/`self`/`write`, kể cả `GET /api/admin/*`) → `403 { error: "password_change_required" }`, handler không chạy. Thứ tự: `401` → `403 password_change_required` → `403 forbidden` → `415` → handler.
- Ngoại lệ probe vận hành (029 D-11) không đổi: không cookie từ loopback vẫn qua; có phiên buộc đổi hợp lệ thì xét như route thường (bị `403 password_change_required`). CLI `service` không gửi cookie nên không bị ảnh hưởng.
- `GET /api/session` (`authenticated`) và `POST /api/session` thêm `user.mustChangePassword: boolean`. `PUT /api/account/password` thành công trả `user` với `mustChangePassword: false`.
- Log `[auth]` (thêm trường, không đổi dòng cũ khi cờ tắt): `[auth] LOGIN user=<id> must_change=1` khi đăng nhập bằng tài khoản có cờ; `[auth] PASSWORD_CHANGED user=<id> revoked=<n> forced=1` khi đổi lúc có cờ. Harness: `[auth] PASSWORD_RESET user=<id> by=harness revoked=<n>` (chỉ fake). Không in mật khẩu tạm.

### D-5. Web (shell, `apps/app/web/src/app/identity/`)
- Trang **Buộc đổi mật khẩu** (đề xuất đường `/change-password`, Câu hỏi 8), vẽ không sidebar như `/login` (`AuthPage`), form: mật khẩu tạm (mật khẩu hiện tại), mật khẩu mới, nhắc lại; nút đổi; nút đăng xuất. Cảnh báo không dùng mật khẩu công ty như `/setup`.
- **Guard phiên** (`sessionGuardTarget`): `authenticated` + `mustChangePassword` → mọi đường trừ `/change-password` chuyển tới `/change-password?redirect=<đường hiện tại + search>` (`redirect` qua `safeRedirect`); vào `/login`/`/setup` thì cũng về `/change-password` (giữ `redirect` của `/login`). Không có cờ mà vào `/change-password` → `/`.
- Lời gọi API nhận `403 password_change_required` giữa chừng → đọc lại phiên rồi guard chuyển (như xử lý `403 forbidden` của 030).
- Đổi thành công → cập nhật cache phiên (`mustChangePassword: false`) và chuyển tới `redirect` hợp lệ hoặc `/`.
- `login-forgot` đổi copy: chỉ cách chạy `bridge-tools.cmd user reset-password <username>` trên máy chạy app (copy chốt ở design). `README` vận hành mục "Quên mật khẩu" vẫn là đích tham chiếu.

### D-6. CLI khôi phục (`apps/app/src/cli/user/`)
- Cú pháp (qua CLI `service`): `user list` | `user reset-password <username> [--yes]`. Gọi: `<installRoot>\bridge-tools.cmd user …` (bản cài) hoặc `pnpm -s service user …` (thư mục nguồn). Dùng được cả khi chạy từ thư mục cài (khác `install`).
- **Tìm DB**: `env` = biến môi trường của process, đè bằng `env` trong `<installRoot>\service.json` nếu file có và hợp lệ (đúng cách `deploy` tính, `resolveDataDir({ ...env, ...config.env }, …)`); `db = <dataDir>\app.db`. In `[user] db=<đường dẫn>` trước kết quả.
- **Mở DB**: file không tồn tại → `FAIL db_missing` (không tạo file); mở bằng `openDatabase` (quick_check, `busy_timeout = 5000`, WAL); hỏng → `FAIL db_corrupt`; `user_version < 16` → `FAIL schema_outdated db=<n> need=16` (gợi ý chạy app một lần / deploy); `user_version >` số migration của code → `FAIL schema_too_new db=<n> code=<m>`; không chạy migration. Hết `busy_timeout` khi ghi → `FAIL db_busy` (giao dịch rollback, không đổi gì). Đóng DB trước khi thoát.
- **`user list`**: `[user] OK list accounts=<n>` rồi mỗi tài khoản một dòng `  id=<id> username=<username> role=<role> must_change=<yes|no> sessions=<n> last_login=<YYYY-MM-DD HH:mm|never> created=<YYYY-MM-DD HH:mm>` (giờ địa phương như dòng của `deploy`). `accounts=0` thêm dòng `[user] INFO setup_required` (mở `http://localhost:<port>/setup` trên máy này). Không in hash, token.
- **`user reset-password <username>`**:
  - không tìm thấy → `[user] FAIL user_not_found` (exit 2), không hỏi xác nhận;
  - không có `--yes` → hỏi `Đặt lại mật khẩu của <username> (<role>)? Mọi phiên đăng nhập của tài khoản này sẽ bị đăng xuất. [y/N]` qua port `Confirm` có sẵn (`StdinConfirm`; EOF/rỗng/khác `y|yes` = không) → không thì `[user] CANCEL` (exit 1), DB không đổi;
  - thành công → `[user] OK reset-password user=<id> username=<username> revoked=<n>`, rồi đúng một dòng `[user] TEMP_PASSWORD <mật khẩu tạm>`, rồi dòng hướng dẫn: đăng nhập bằng mật khẩu tạm, sẽ phải đặt mật khẩu mới ngay; nếu vừa đăng nhập sai nhiều lần có thể bị chặn tới 15 phút (hoặc `bridge-tools.cmd restart`). Exit 0.
- Mật khẩu tạm **chỉ** ra stdout của lệnh này: không vào `app.log`, `service.log`, file nào trong `dataDir`, không qua argv của process nào.
- Mã thoát: `0` thành công; `1` huỷ, `db_busy`, lỗi không lường trước (`FAIL user unexpected`, không stack); `2` sai cú pháp (`FAIL usage` + dòng cách dùng), `user_not_found`, `config_invalid field=APP_DATA_DIR`, `db_missing`, `db_corrupt`, `schema_outdated`, `schema_too_new`.
- Hàm dựng dòng `user-line.ts` có test; `run-user.ts` thuần theo deps (như `run-service.ts`); `main.ts` mỏng lắp `SqliteUserAccountRepository`, `SqliteSessionRepository`, `ScryptPasswordHasher` (tham số thật), `CryptoTemporaryPasswords`, `systemClock`, `StdinConfirm`.

### D-7. Nối vào CLI `service` và luật phụ thuộc
- `runService` thêm dep `user: (args: readonly string[]) => Promise<ServiceResult>`; `dispatch` chuyển `user …` cho dep (không kiểm `fromInstallDir`). `USAGE_LINES` thêm hai dòng `user list` / `user reset-password <username> [--yes]`.
- `cli/service/main.ts` nạp `../user/main-user.ts` bằng `await import()` chỉ khi lệnh là `user` (lệnh vận hành khác không nạp `node:sqlite`, context Identity). `cli/service/**` vẫn không import `contexts/` (L6 giữ nguyên).
- Luật mới L11 (đặt tên L11 vì L7 đã dành cho luật DDD của `domain/`) trong `architecture.test.ts`: `cli/user/` chỉ import `contexts/identity-access/`, `shared/`, `cli/service/` (port `Confirm`, `StdinConfirm`, `service-config`, `formatLocalTime`); không import `tools/`, `server/`, `test-harness/`, `composition-root.ts`.

### D-8. Harness (không sửa `e2e/specs/**` cũ)
- `POST /__test__/identity/reset-password` body `{ username, temporaryPassword }` (mật khẩu tạm phải qua chính sách, sai → 400): chạy **`ResetPassword`** với `TemporaryPasswords` trả đúng `temporaryPassword`; trả `{ userId, revoked }`; không có tài khoản → 404 `{ error: "user_not_found" }`.
- `e2e/support/harness.ts` thêm `resetPassword(username, temporaryPassword)`.
- `docs/architecture/testing-harness.md` thêm endpoint.

## E2E đã khoá: vì sao không phải sửa
- Không spec nào đọc chữ của `login-forgot` (đã tìm "Quên"/"forgot" trong `e2e/`: không có).
- Cờ mặc định `0` cho mọi tài khoản (admin mặc định `fake-user`, tài khoản tạo qua harness) → cổng phiên và guard xử lý như cũ.
- Thêm trường `mustChangePassword` vào `user` của `GET|POST /api/session` là thêm khoá; spec 029/030/058 kiểm khoá cụ thể, không so cả object (implementer xác nhận khi chạy toàn bộ; đỏ thì dừng và báo).

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` / `fake-password-123`, browser context có cookie phiên của `fake-user`, một project `org:fake/1`. Mật khẩu tạm trong e2e: `temp-pass-1234-abcd`. Copy trong AC e2e là tạm (chốt ở mục UI sau design); `data-testid`, URL, mã lỗi API là hợp đồng. Dữ liệu chung unit CLI: thư mục tạm làm `dataDir`, `app.db` đã migrate bằng `openAppStorage`, tài khoản tạo bằng repository.

```gherkin
Scenario: AC-1 Mật khẩu tạm (adapter node:crypto + chính sách)
  Given CryptoTemporaryPasswords
  When sinh 1000 mật khẩu tạm
  Then mỗi mật khẩu khớp ^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){3}$
  And mỗi mật khẩu qua checkPasswordPolicy với username bất kỳ hợp lệ khác chính nó
  And không có hai mật khẩu trùng nhau

Scenario: AC-2 Migration 0016 và repository (SQLite :memory: và file)
  Given DB ở user_version 15 có một tài khoản admin
  When chạy migration
  Then user_version là 16 và tài khoản có mustChangePassword = false
  When resetPassword(id, hash mới, at)
  Then findById trả passwordHash mới, passwordChangedAt = at, mustChangePassword = true
  When changePassword(id, hash khác, at2)
  Then mustChangePassword = false
  And list() trả mọi tài khoản theo id tăng dần
  And countActiveByUser(now) không đếm phiên có expiresAt <= now

Scenario: AC-3 ResetPassword (application, fake port + SQLite :memory:)
  Given tài khoản "Octo-Cat" (member) có 2 phiên còn hạn và 1 phiên hết hạn, mật khẩu cũ "old-password-1"
  And TemporaryPasswords giả trả "abcd-efgh-jkmn-pqrs"
  When ResetPassword.reset("  octo-cat ")
  Then kết quả ok với username "Octo-Cat", role "member", temporaryPassword "abcd-efgh-jkmn-pqrs", revoked 2
  And không còn phiên nào của tài khoản
  And mật khẩu "old-password-1" không còn khớp, "abcd-efgh-jkmn-pqrs" khớp
  And mustChangePassword = true, passwordChangedAt = giờ của Clock
  And quyền truy cập tool của tài khoản không đổi
  When ResetPassword.reset("nobody") hoặc reset("--x") hoặc khi chưa có tài khoản nào
  Then kết quả user_not_found và DB không đổi
  Given tài khoản có username "abcd-efgh-jkmn-pqrs" và TemporaryPasswords giả trả lần lượt "abcd-efgh-jkmn-pqrs", "wxyz-2345-6789-abcd"
  When ResetPassword.reset("abcd-efgh-jkmn-pqrs")
  Then temporaryPassword là "wxyz-2345-6789-abcd" (sinh lại khi trùng username)

Scenario: AC-4 ListAccounts (application)
  Given admin "alice" (đăng nhập lần cuối có), member "bob" (chưa đăng nhập, đang buộc đổi, 1 phiên còn hạn)
  When ListAccounts.list()
  Then trả [alice, bob] theo id với role, lastLoginAt (bob: null), mustChangePassword, activeSessions đúng
  And kết quả không có passwordHash

Scenario: AC-5 Đăng nhập và đổi mật khẩu khi buộc đổi (application + auth-line)
  Given tài khoản có mustChangePassword = true, mật khẩu tạm T
  When LogIn với T
  Then thành công, user.mustChangePassword = true, dòng log "[auth] LOGIN user=<id> must_change=1"
  And ResolveSession của phiên đó trả CurrentUser có mustChangePassword = true
  When ChangePassword(T → T)
  Then password_unchanged
  When ChangePassword(T → "new-password-99")
  Then thành công, mustChangePassword = false, mọi phiên cũ bị thu hồi, cấp phiên mới
  And dòng log "[auth] PASSWORD_CHANGED user=<id> revoked=<n> forced=1"
  And tài khoản không có cờ vẫn log "[auth] LOGIN user=<id>" và "[auth] PASSWORD_CHANGED user=<id> revoked=<n>" như cũ

Scenario: AC-6 Cổng phiên chặn người phải đổi mật khẩu (HTTP, app.request)
  Given phiên hợp lệ của tài khoản có mustChangePassword = true
  When gọi GET /api/unread, GET /api/admin/invites, PUT /api/viewing-project, POST một route write của translator
  Then mỗi lời gọi trả 403 { error: "password_change_required" } và handler không chạy
  When gọi GET /api/session
  Then 200 { state: "authenticated", user: { …, mustChangePassword: true }, … }
  When gọi PUT /api/account/password (đúng mật khẩu tạm) hoặc DELETE /api/session
  Then không bị chặn bởi cổng
  And không cookie → vẫn 401 unauthenticated (401 trước 403)
  And GET /api/status từ loopback không cookie vẫn 200 (ngoại lệ probe không đổi)

Scenario: AC-7 Phân tích lệnh user (thuần, run-service + run-user với stub)
  When chạy "user list", "user reset-password octo-cat", "user reset-password octo-cat --yes", "user reset-password --yes octo-cat"
  Then mỗi lệnh tới đúng nhánh với đúng tham số, kể cả khi fromInstallDir = true
  When chạy "user", "user lst", "user list x", "user reset-password", "user reset-password a b", "user reset-password a --yes --yes", "user reset-password --force a"
  Then in dòng cách dùng (có hai dòng user) và "[user] FAIL usage", exit 2
  And "service" không tham số vẫn in cách dùng có hai dòng user
  And lệnh vận hành khác (start, status, deploy…) không nạp module cli/user

Scenario: AC-8 Tìm và mở DB (integration, thư mục tạm)
  Given service.json ở installRoot có env.APP_DATA_DIR = <thư mục tạm A>, biến môi trường APP_DATA_DIR = <B>
  When chạy "user list"
  Then dùng <A>\app.db và in "[user] db=<A>\app.db"
  When không có service.json
  Then dùng dataDir theo biến môi trường của process
  When APP_DATA_DIR tương đối → "[user] FAIL config_invalid field=APP_DATA_DIR", exit 2
  When dataDir không có app.db → "[user] FAIL db_missing", exit 2, và không có file app.db nào được tạo
  When app.db là file rác → "[user] FAIL db_corrupt", exit 2
  When app.db ở user_version 15 → "[user] FAIL schema_outdated db=15 need=16", exit 2, user_version vẫn 15
  When app.db ở user_version lớn hơn số migration của code → "[user] FAIL schema_too_new db=<n> code=<m>", exit 2

Scenario: AC-9 user list (integration)
  Given app.db có admin "alice" và member "bob" (buộc đổi, 1 phiên còn hạn)
  When chạy "user list"
  Then in "[user] OK list accounts=2" và hai dòng "  id=1 username=alice role=admin must_change=no sessions=0 last_login=… created=…", "  id=2 username=bob role=member must_change=yes sessions=1 last_login=never created=…", exit 0
  And đầu ra không chứa "scrypt$" hay token phiên
  Given app.db chưa có tài khoản
  When chạy "user list"
  Then in "[user] OK list accounts=0" và "[user] INFO setup_required …", exit 0

Scenario: AC-10 user reset-password (integration)
  Given app.db có member "bob" với 2 phiên còn hạn
  When chạy "user reset-password BOB" và trả lời "n" (hoặc EOF)
  Then câu hỏi xác nhận có "bob" và "member", in "[user] CANCEL", exit 1, DB không đổi
  When chạy "user reset-password bob" và trả lời "y" (hoặc chạy với --yes, không hỏi)
  Then in "[user] OK reset-password user=2 username=bob revoked=2", đúng một dòng "[user] TEMP_PASSWORD <p>" với p khớp định dạng AC-1, rồi dòng hướng dẫn, exit 0
  And DB: p khớp hash của bob, must_change_password = 1, không còn phiên của bob
  And chuỗi p không có trong file .log hay .json nào dưới dataDir (kể cả logs\)
  When chạy "user reset-password nobody"
  Then in "[user] FAIL user_not_found", exit 2, không hỏi xác nhận

Scenario: AC-11 Ghi khi app đang mở DB (integration, hai kết nối)
  Given một kết nối khác (đóng vai app) đang mở app.db ở WAL và vừa đọc/ghi
  When chạy "user reset-password bob --yes"
  Then thành công, và kết nối kia đọc thấy hash mới, cờ bật, không còn phiên của bob ngay sau đó
  Given kết nối kia giữ giao dịch ghi (BEGIN IMMEDIATE) lâu hơn busy_timeout
  When chạy "user reset-password bob --yes"
  Then in "[user] FAIL db_busy", exit 1, và sau khi kết nối kia nhả, hash và phiên của bob không đổi

Scenario: AC-12 Luật phụ thuộc
  When chạy architecture.test.ts
  Then L6 vẫn xanh (cli/service không import contexts/, tools/)
  And L11: cli/user không import tools/, server/, test-harness/, composition-root.ts

Scenario: AC-13 Đăng nhập bằng mật khẩu tạm → trang buộc đổi (e2e)
  Given harness.resetPassword("fake-user", "temp-pass-1234-abcd") và context đã xoá cookie
  When mở "/backlog", được chuyển tới /login, đăng nhập fake-user / temp-pass-1234-abcd
  Then URL là /change-password?redirect=%2Fbacklog, thấy "password-change-page", không thấy sidebar
  When mở "/"
  Then quay lại /change-password (redirect=%2F)

Scenario: AC-14 Đổi mật khẩu xong dùng được app (e2e)
  Given đang ở trang buộc đổi sau AC-13
  When nhập mật khẩu tạm, mật khẩu mới "brand-new-pass-77" hai lần, bấm đổi
  Then tới /backlog và thấy nội dung Backlog, sidebar có "sidebar-user" là fake-user
  When đăng xuất rồi đăng nhập fake-user / temp-pass-1234-abcd
  Then thấy "login-error"
  When đăng nhập fake-user / brand-new-pass-77
  Then vào app bình thường, không qua /change-password

Scenario: AC-15 Lỗi trên trang buộc đổi (e2e)
  Given đang ở trang buộc đổi
  When mật khẩu hiện tại sai → thấy "password-change-error", vẫn ở trang
  When mật khẩu mới trùng mật khẩu tạm → thấy "password-change-error" (mật khẩu mới phải khác mật khẩu tạm)
  When mật khẩu mới ngắn hơn 10 ký tự → thấy "password-change-error"
  When nhắc lại không khớp → thấy "password-change-error", không gửi request

Scenario: AC-16 Đặt lại thu hồi phiên đang mở (e2e)
  Given fake-user đang ở Inbox với cookie phiên mặc định
  When harness.resetPassword("fake-user", "temp-pass-1234-abcd") rồi tải lại trang
  Then được chuyển tới /login?redirect=%2F

Scenario: AC-17 Mật khẩu cũ hết hiệu lực sau đặt lại (e2e)
  Given harness.resetPassword("fake-user", "temp-pass-1234-abcd") và context đã xoá cookie
  When đăng nhập fake-user / fake-password-123
  Then thấy "login-error", vẫn ở /login

Scenario: AC-18 Đăng xuất từ trang buộc đổi (e2e)
  Given đang ở trang buộc đổi
  When bấm "password-change-logout"
  Then tới /login; mở "/" vẫn ở /login

Scenario: AC-19 API chặn khi buộc đổi (e2e, page.request)
  Given đang ở trang buộc đổi (phiên buộc đổi trong cookie)
  When page.request.get("/api/unread")
  Then 403 { error: "password_change_required" }

Scenario: AC-20 Dòng quên mật khẩu trỏ tới CLI (e2e)
  Given context đã xoá cookie
  When mở /login
  Then "login-forgot" chứa "user reset-password"

Scenario: AC-21 E2E đã khoá giữ nguyên
  When chạy toàn bộ pnpm e2e
  Then mọi spec cũ xanh, không sửa e2e/specs/** cũ

Scenario: AC-22 README vận hành
  Then docs/operations/README.md mục "Quên mật khẩu" hướng dẫn `bridge-tools.cmd user list` / `user reset-password <username>` (chạy khi app chạy hay tắt đều được), không còn lệnh xoá bảng bằng node:sqlite
  And bảng tiền tố log có `[user]` (CLI khôi phục, ngoài process app) và trường must_change/forced của `[auth]`
  And mục "Tài khoản và đăng nhập (029)" bỏ câu "CLI chỉ còn khôi phục mật khẩu (060)" dạng tương lai

Scenario: AC-23 Bảng kiểm Windows (thủ công, docs/spikes/diagnose.md mục "Kiểm khôi phục mật khẩu (060)")
  Given bản cài có 060 đang chạy nền, đăng nhập ở hai trình duyệt
  When chạy `bridge-tools.cmd user list`
  Then thấy tài khoản, sessions=2
  When chạy `bridge-tools.cmd user reset-password <username>` và trả lời y
  Then in mật khẩu tạm; cả hai trình duyệt bị đưa về /login ở thao tác kế tiếp, không cần restart app
  And đăng nhập bằng mật khẩu tạm → trang buộc đổi → đổi xong dùng được app
  When dừng app (`bridge-tools.cmd stop`), chạy lại reset-password, rồi `start`
  Then mật khẩu tạm mới dùng được; logs\app.log không chứa mật khẩu tạm
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/identity-access/infrastructure/crypto-temporary-passwords.test.ts` |
| AC-2 | unit | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts`, `apps/app/src/contexts/identity-access/infrastructure/sqlite-identity-repositories.test.ts` |
| AC-3 | unit | `apps/app/src/contexts/identity-access/application/reset-password.test.ts` |
| AC-4 | unit | `apps/app/src/contexts/identity-access/application/reset-password.test.ts` |
| AC-5 | unit | `apps/app/src/contexts/identity-access/application/identity-use-cases.test.ts`, `apps/app/src/server/identity/auth-line.test.ts` |
| AC-6 | unit | `apps/app/src/server/identity/access-gate.test.ts`, `apps/app/src/server/identity/identity-api.test.ts` |
| AC-7 | unit | `apps/app/src/cli/service/run-service.test.ts`, `apps/app/src/cli/user/run-user.test.ts` |
| AC-8 | unit (integration SQLite file) | `apps/app/src/cli/user/run-user.test.ts` |
| AC-9 | unit (integration) | `apps/app/src/cli/user/run-user.test.ts` |
| AC-10 | unit (integration) | `apps/app/src/cli/user/run-user.test.ts` |
| AC-11 | unit (integration, hai kết nối) | `apps/app/src/cli/user/run-user.test.ts` |
| AC-12 | unit | `apps/app/src/architecture.test.ts` |
| AC-13 … AC-20 | e2e | `e2e/specs/060-cli-password-recovery.spec.ts` |
| AC-21 | e2e (toàn bộ) | `e2e/specs/**` |
| AC-22 | review (đường dẫn trong docs kiểm bằng `scripts/docs`) | `docs/operations/README.md` |
| AC-23 | thủ công | `docs/spikes/diagnose.md` |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): **Đặt lại mật khẩu** (`ResetPassword`), **Mật khẩu tạm** (`TemporaryPasswords`), **Buộc đổi mật khẩu** (`mustChangePassword`, cột `must_change_password`, lỗi `password_change_required`), **CLI khôi phục** (`bridge-tools.cmd user …`, `cli/user/`, tiền tố `[user]`), **Trang buộc đổi mật khẩu** (`/change-password`).
- Aggregate / invariant / event thay đổi: `UserAccount` thêm `mustChangePassword`. Invariant mới: đặt lại = mật khẩu mới + bật cờ + thu hồi mọi phiên trong một giao dịch; tài khoản có cờ chỉ gọi được đăng xuất và đổi mật khẩu; đổi mật khẩu thành công tắt cờ; mật khẩu tạm không bao giờ vào log/file. Không event mới (không context nào cần nghe).
- Port mới hoặc đổi: `TemporaryPasswords` (mới); `UserAccountRepository.resetPassword`, `.list`; `SessionRepository.countActiveByUser`; `CurrentUser.mustChangePassword`.
- ADR cần viết: `docs/architecture/adr/0033-cli-password-recovery-forced-change.md` (Proposed, đã nháp): lệnh con `user` trong CLI `service` + `cli/user/`, process thứ hai ghi `app.db` khi app chạy, mật khẩu tạm sinh ngẫu nhiên in một lần, cờ buộc đổi chặn ở cổng phiên.

## UI (nếu có)
Bỏ bước Design Artifact (orchestrator quyết, 2026-12-09): màn nhỏ, dùng lại nguyên khung `AuthPage` + `TextField` + `Notice` + `FormErrorNotice` của `/setup` và bản đồ lỗi `passwordChangeServerError` của `/account`. Hợp đồng cho e2e:

**Trang Buộc đổi mật khẩu** `/change-password?redirect=<đường dẫn an toàn>` (không sidebar, khung `AuthPage`), `data-testid="password-change-page"`:
- Tiêu đề: `Đặt mật khẩu mới`.
- Mô tả: `Mật khẩu của bạn vừa được đặt lại bằng mật khẩu tạm. Đặt mật khẩu mới để tiếp tục dùng Bridge Tools.`
- Dòng `Đang đăng nhập: <username>` — `password-change-username` (chứa username).
- Ô `Mật khẩu tạm` (`password-change-current`, autocomplete `current-password`), ô `Mật khẩu mới` gợi ý `Ít nhất 10 ký tự, khác username.` (`password-change-new`), ô `Nhập lại mật khẩu mới` (`password-change-confirm`).
- Cảnh báo `password-change-warning`: tiêu đề `Không dùng lại mật khẩu công ty`, nội dung như `setup-password-warning`.
- Lỗi `password-change-error`: chữ theo `passwordChangeServerError` hiện có (`Mật khẩu hiện tại không đúng.`, `Mật khẩu mới phải khác mật khẩu hiện tại.`, chính sách, quá nhiều lần thử, mạng); lỗi phía client `Mật khẩu nhập lại không khớp.` (dùng lại chữ hiện có nếu đã có hàm tương ứng).
- Nút chính `Đổi mật khẩu` (`password-change-submit`, `aria-busy` khi gửi); nút ghost `Đăng xuất` (`password-change-logout`) → về `/login`.
- State: loading = khung trống như guard hiện có; không có empty state.

**Dòng `login-forgot`** (giữ testid): `Quên mật khẩu: nhờ người quản trị chạy "bridge-tools.cmd user reset-password <username>" trên máy chạy app để nhận mật khẩu tạm.`

## Ngoài phạm vi
- Đặt lại mật khẩu trên web, nhiều admin, khoá tài khoản, luật admin cuối (033).
- Hạn dùng của mật khẩu tạm (Câu hỏi 4), tự sinh mật khẩu tạm theo yêu cầu người chạy nhập (Câu hỏi 1).
- Xoá đếm `LoginThrottle` từ CLI (Câu hỏi 6); ghi `app.log` từ CLI (Câu hỏi 7).
- Lệnh tạo/xoá tài khoản, đổi vai trò, cấp quyền bằng CLI (GATE 4: không có CLI quản trị).
- Gỡ ngoại lệ probe vận hành (029 D-11).

## Câu hỏi mở
(Mỗi câu kèm khuyến nghị của analyst; orchestrator được uỷ quyền chốt.)
- [ ] **1. Mật khẩu tạm do CLI sinh hay người chạy nhập?** **Khuyến nghị: CLI sinh ngẫu nhiên, không có tuỳ chọn nhập.** Lý do: nhập qua argv lộ ở lịch sử lệnh/danh sách process; nhập qua stdin ẩn ký tự trên Windows tốn công; mật khẩu tạm chỉ sống tới lần đăng nhập kế tiếp nên không cần dễ nhớ. Dạng 4 nhóm 4 ký tự dễ đọc qua điện thoại/chat.
- [ ] **2. In mật khẩu tạm ra stdout?** **Khuyến nghị: có, đúng một dòng `[user] TEMP_PASSWORD …`, không ghi file/log.** Người chạy đã ngồi trên máy server (đã đọc được `app.db`). README nhắc đóng cửa sổ terminal sau khi chép.
- [ ] **3. Trang buộc đổi có đòi nhập lại mật khẩu tạm?** **Khuyến nghị: có** (dùng lại nguyên `PUT /api/account/password` và `ChangePassword`, không thêm đường đổi mật khẩu không cần mật khẩu cũ; phiên bị lấy cắp không đổi được mật khẩu). Giá: gõ lại mật khẩu vừa gõ; copy ô ghi rõ "Mật khẩu tạm".
- [ ] **4. Mật khẩu tạm có hạn?** **Khuyến nghị: không** ở 060. Thêm hạn cần cột thời gian + nhánh lỗi mới ở đăng nhập; lợi ích nhỏ khi app chỉ nghe loopback tới 032. Ghi lại cho 033 xem xét khi admin đặt lại cho member qua LAN.
- [ ] **5. CLI chạy khi app đang chạy và khi app tắt?** **Khuyến nghị: cả hai, không cần dừng app, không lấy `instance.lock`.** WAL + `busy_timeout` + `BEGIN IMMEDIATE` tuần tự với app; app đọc DB mỗi request nên có hiệu lực ngay. Không gọi HTTP của app (không phụ thuộc app sống). Hết busy → `db_busy`, chạy lại.
- [ ] **6. Có xoá đếm đăng nhập sai (`LoginThrottle`) khi đặt lại?** **Khuyến nghị: không** (đếm nằm trong bộ nhớ process app; muốn xoá phải thêm kênh CLI → app). CLI in dòng nhắc: bị chặn thì đợi tối đa 15 phút hoặc `bridge-tools.cmd restart`.
- [ ] **7. "Log `[auth]`" (epic):** **Khuyến nghị: CLI không ghi `app.log`** (hai process ghi + xoay vòng file trên Windows); dấu vết trong `app.log` qua `[auth] LOGIN … must_change=1` và `[auth] PASSWORD_CHANGED … forced=1`; `user list` cho thấy `must_change`. Kết quả CLI in stdout với tiền tố `[user]`.
- [ ] **8. Trang buộc đổi: trang riêng không sidebar hay dùng lại `/account`?** **Khuyến nghị: trang riêng `/change-password`** dùng `AuthPage` + `TextField` có sẵn. Người có cờ không dùng được mục nào trên sidebar, hiện sidebar chỉ gây bấm rồi bị đẩy lại.
- [ ] **9. Tách story?** **Khuyến nghị: giữ một story**, cỡ thực tế M (Phản biện 2). Vượt một ngày → `060b` cho phần web (AC-13 … AC-20); khi đó 060 tạm thời không chặn ở cổng phiên (cờ chỉ hiện trong `user list`) và người có cờ tự đổi ở `/account`.
- [ ] **10. Định danh tài khoản trong `reset-password`:** **Khuyến nghị: theo username** (không phân biệt hoa thường), không thêm `--id`. Username là duy nhất; `user list` hiện cả hai.
- [ ] **11. Xác nhận trước khi đặt lại:** **Khuyến nghị: hỏi `[y/N]`, bỏ qua bằng `--yes`** (giống `deploy`/`rollback`): lệnh đăng xuất người khác và làm mật khẩu cũ vô hiệu, gõ nhầm username là thiệt.
- [ ] **12. Đặt lại được cả member?** **Khuyến nghị: có.** Trước 033 không có lối nào khác cho member quên mật khẩu (sau 059).

## Cần kiểm chứng
- `ALTER TABLE … ADD COLUMN … NOT NULL DEFAULT 0 CHECK (…)` trên bảng `STRICT` của `node:sqlite` (Node ≥ 22.13): SQLite cho phép CHECK trên cột thêm và kiểm hàng cũ. Cách kiểm: test migration AC-2 trên DB có sẵn hàng.
- `StdinConfirm` khi stdin không phải TTY (chạy qua `bridge-tools.cmd` trong PowerShell, hay pipe `echo y |`): EOF → không. Cách kiểm: test có sẵn của `stdin-confirm.test.ts` + bảng kiểm AC-23.
- `await import()` đường dẫn `.ts` trong `cli/service/main.ts` khi chạy `node --import tsx` từ `bridge-tools.cmd`. Cách kiểm: AC-23 (và chạy `pnpm -s service user list` trên Linux với `APP_DATA_DIR` tạm khi implement).
- `formatLocalTime` của `cli/service/domain/` dùng lại được cho `last_login`/`created` (giờ địa phương). Cách kiểm: test AC-9 với `tzOffsetMinutes` cố định.

## Kế hoạch implement
(TDD, mỗi bước một commit `feat(identity): … (060)`; bước nào xong cũng `pnpm test` xanh; từ bước 4 chạy `pnpm e2e` xanh không sửa spec cũ.)
1. **Lưu trữ + domain:** migration `0016-password-reset.sql` + test nâng cấp từ 15; `UserAccount.mustChangePassword`; `SqliteUserAccountRepository.resetPassword/list`, `changePassword` tắt cờ; `SqliteSessionRepository.countActiveByUser` (AC-2).
2. **Mật khẩu tạm + use case:** port `temporary-passwords.port.ts`, adapter `CryptoTemporaryPasswords` (AC-1); `ResetPassword`, `ListAccounts` (AC-3, AC-4); `ResolveSession`/`LogIn` mang `mustChangePassword`; `ChangePassword` và `auth-line` thêm `must_change=1`/`forced=1` (AC-5).
3. **HTTP:** cổng phiên chặn `password_change_required` (hằng `PASSWORD_CHANGE_ALLOWED`), DTO `user.mustChangePassword` (AC-6); wiring `composition-root.ts` (thật + fake).
4. **Harness:** `POST /__test__/identity/reset-password`, `harness.resetPassword`, `docs/architecture/testing-harness.md`. Chạy toàn bộ e2e: xanh (AC-21).
5. **CLI:** `cli/user/` (`run-user.ts`, `user-line.ts`, `user-database.ts` tìm/mở DB, `main-user.ts`); `run-service.ts` thêm dep `user` + `USAGE_LINES`; `cli/service/main.ts` nạp động; luật L11 (AC-7 … AC-12). Thử tay `pnpm -s service user list` với `APP_DATA_DIR` tạm.
6. **Web (sau design):** `sessionGuardTarget` nhánh `mustChangePassword` + test thuần; trang `/change-password`; bắt `403 password_change_required`; copy `login-forgot` (AC-13 … AC-20).
7. **Docs:** `docs/operations/README.md` (mục "Quên mật khẩu" viết lại, bảng tiền tố `[user]`, trường `[auth]`, rollback 0016) (AC-22); `docs/spikes/diagnose.md` mục "Kiểm khôi phục mật khẩu (060)" (AC-23); `apps/app/src/CLAUDE.md` (bản đồ `cli/user/`, luật L11, `[user]`); `CLAUDE.md` gốc chỉ thêm `user list|reset-password` vào dòng `pnpm -s service <…>` nếu orchestrator đồng ý; ADR-0033 → Accepted; `docs/domain/*` bỏ chữ draft; ADR-0030 thêm dòng hệ quả (lối khôi phục đã có).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 23 AC (12 unit/integration, 8 e2e mới, 1 e2e toàn bộ, 1 review docs, 1 thủ công), Cần UI: có (trang buộc đổi mật khẩu + copy `login-forgot`). Đề xuất: lệnh con `user` trong CLI `service` (chạy qua `bridge-tools.cmd` hiện có), code ở `cli/user/`; ghi thẳng `app.db` khi app chạy; mật khẩu tạm sinh ngẫu nhiên in một lần; cờ `must_change_password` (migration 0016) chặn ở cổng phiên. Cỡ thực tế gần M. 12 câu hỏi mở kèm khuyến nghị. ADR-0033 nháp (Proposed); cập nhật `ubiquitous-language.md`, `bounded-contexts/identity-access.md`, `context-map.md` |
| GATE 1 | 2026-12-09 | Orchestrator (được uỷ quyền) duyệt: theo cả 12 khuyến nghị của analyst — CLI sinh mật khẩu tạm, in một dòng stdout; trang buộc đổi riêng `/change-password` đòi mật khẩu tạm, dùng lại `PUT /api/account/password`; không hạn mật khẩu tạm; chạy khi app bật/tắt; không reset throttle; CLI không ghi `app.log`; chọn theo username; `[y/N]`/`--yes`; đặt lại được member; giữ một story (tách 060b nếu vượt). Đồng ý thêm `user list\|reset-password` vào dòng lệnh service trong `CLAUDE.md` gốc. ADR-0033 giữ Proposed tới khi xong |
| 2 Design | 2026-12-09 | Bỏ Design Artifact (màn nhỏ, dùng lại component `/setup` + `/account`); orchestrator viết mục UI: copy chính xác + `data-testid` |
| 3 Khoá e2e | 2026-12-09 | e2e-writer: 8 test AC-13…AC-20 + harness `resetPassword` (endpoint `POST /__test__/identity/reset-password`); đỏ vì thiếu endpoint/copy. Orchestrator duyệt GATE 3 và chạy `pnpm e2e:lock` |
| 4 Implement lượt 1 | 2026-12-09 | Backend + CLI (288dc52…9d68505): 2352 unit xanh, e2e 210 pass / 6 đỏ (web lượt 2). Orchestrator chấp nhận lệch: luật mới tên L11 (L7 đã dùng); `ResetPassword` xoá phiên hết hạn trước để `revoked` chỉ đếm phiên còn hạn; nhánh thật chưa lắp ResetPassword/ListAccounts vào app (033 lắp); CLI nối đường dẫn theo platform; `POST /api/setup` cũng trả `mustChangePassword`; mở DB CLI không bật WAL trước khi kiểm schema |
| 4 Implement lượt 2 | 2026-12-09 | Web + docs (702d960, fa72287): trang `/change-password`, guard, 403 → đọc lại phiên, copy `login-forgot`; README vận hành, diagnose U1–U7, `apps/app/src/CLAUDE.md`, `CLAUDE.md` gốc (dòng service), domain, ADR-0030 |
| 5 Verify | 2026-12-09 | Orchestrator chạy `pnpm verify`: 2357 unit, lock OK (23 file), 216 e2e xanh |
| 6 Review | 2026-12-09 | Không must-fix. Orchestrator quyết sửa: should-fix `PUT /api/account/password` trả `user` (D-4); nit allowlist theo đường khai báo, `db_busy` qua `StorageError`, JSDoc, đường dẫn test trong bảng AC. Should-fix ADR-0033 → orchestrator chuyển Accepted. Sau sửa `pnpm verify`: 2359 unit, lock OK, 216 e2e xanh. Để lại: web vẫn tự vá cache thay vì dùng `user` trả về (tương đương) |
| 7 Done | 2026-12-09 | Spec done, roadmap ✅, ADR-0033 Accepted; không tạo PR (rule phiên). Chờ user: bảng kiểm Windows AC-23 (`docs/spikes/diagnose.md` mục "Kiểm khôi phục mật khẩu (060)") |
