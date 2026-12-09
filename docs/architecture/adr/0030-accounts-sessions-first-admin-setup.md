# ADR-0030: Tài khoản, phiên phía server, thiết lập admin lần đầu từ máy server

- Trạng thái: Accepted
- Ngày: 2026-12-08
- Liên quan: story 029 (spec `docs/features/029-accounts-login-sessions/spec.md`), epic `docs/product/epics/platform.md` (GATE 2, 3, 4; mục 9.1; "ADR cần viết" mục 2), ADR-0008 (migration chỉ thêm), ADR-0011 (event đồng bộ trong transaction), ADR-0014 (kiểm Host, CSP), ADR-0017 (metadata `{ tool, access }`, `GET` không ghi), ADR-0026/0027 (chạy nền, deploy, probe sức khoẻ), ADR-0028 (context nền tảng ở `contexts/` gốc), ADR-0029 (người xem)

## Bối cảnh
- App hôm nay không có tài khoản: bind `127.0.0.1`, kiểm `Host`, mọi request là người xem `local` (ADR-0029). Epic platform cần đăng nhập trước khi mở LAN (032), chỉ HTTP (rủi ro đã chấp nhận ở GATE 2).
- GATE 3: không có "loopback = admin không cần đăng nhập"; chưa có admin thì tạo admin, chỉ từ chính máy server (địa chỉ socket, không theo header); đã có admin thì không kiểm IP. GATE 4: username = username GitHub, tự khai, không dùng để phân quyền.
- `createApiRouter` đã bắt mọi route `/api/*` khai `{ tool, access }`; route `write` bắt buộc `Content-Type: application/json`.
- CLI `service` (chạy bằng CLI của release đang cài) dò app bằng `GET /api/status/summary` và `GET /api/status`, bỏ qua mã HTTP.
- E2E đã khoá chạy ở `APP_ADAPTERS=fake`, mọi spec đi qua fixture `harness` trong `e2e/support/harness.ts` (không nằm trong lock).

## Các lựa chọn
- **Phiên:** (a) phiên lưu phía server trong SQLite, cookie mang token ngẫu nhiên; (b) JWT không trạng thái. (b) khó thu hồi ngay (mục tiêu epic: khoá tài khoản có hiệu lực ở request kế tiếp) → loại.
- **Băm mật khẩu:** (a) `scrypt` của `node:crypto`; (b) argon2/bcrypt (module native, rủi ro build trên Windows, thêm dependency) → chọn (a).
- **Thiết lập admin đầu tiên:** (a) trang `/setup` chỉ nhận từ socket loopback khi chưa có tài khoản; (b) CLI tạo admin; (c) loopback luôn là admin. (c) bị user loại (GATE 3); (b) thêm bước ngoài trình duyệt và không điền sẵn được trên UI → chọn (a), CLI khôi phục ở 060.
- **Chuyển lựa chọn project đang xem của `local`:** (a) migration; (b) event khi tạo admin đầu tiên. Migration chạy trước khi có admin nên không biết id → chọn (b).
- **E2E cũ:** (a) sửa mọi spec để đăng nhập; (b) harness tạo admin + phiên cố định, fixture tự động gắn cookie; (c) nhánh fake bỏ qua xác thực. (a) phải re-lock 19 file; (c) để cổng phiên không được e2e cũ đi qua và tạo đường vòng trong code → chọn (b).

## Quyết định (đề xuất)
1. **Context nền tảng Identity & Access** ở `apps/app/src/contexts/identity-access/`; HTTP ở `apps/app/src/server/identity/`. Tool không import context này; tool nhận người xem qua `viewerOf` (đã có).
2. **Tài khoản:** bảng `user_account` (`id` số nguyên, `username` như đã gõ, `username_key` chữ thường duy nhất, `role` `admin|member`, `password_hash`, thời gian ISO UTC). Người xem của tài khoản = `"user:<id>"`.
3. **Mật khẩu:** 10–128 code point sau NFC, khác username; `crypto.scrypt` bất đồng bộ, salt 16 byte, khoá 64 byte, `N=2^15, r=8, p=1`, `maxmem` 64 MiB; chuỗi tự mô tả `scrypt$N=…,r=…,p=…$salt$hash`; so bằng `timingSafeEqual`; username không tồn tại vẫn băm giả. Fake dùng `N=2^10`.
4. **Phiên:** token 32 byte ngẫu nhiên, DB chỉ lưu `sha256`; hạn tuyệt đối 30 ngày, không gia hạn trượt (`GET` không ghi); nhiều phiên mỗi tài khoản; thu hồi = xoá hàng. Cookie `bt_session_<port>`, `HttpOnly; SameSite=Lax; Path=/`, không `Secure` (chỉ HTTP). `Lax` thay `Strict` của epic: điều hướng từ trang khác (link chat, toast) vẫn mang phiên; CSRF trên route ghi vẫn bị chặn bởi `Lax` + bắt buộc JSON.
5. **Cổng phiên:** middleware sau kiểm Host, trước mọi `/api/*`. Route công khai khai `public: true` trong metadata (chỉ `tool: "app"`): `GET /api/health`, `GET|POST /api/session`, `GET|POST /api/setup`. Còn lại: chưa có tài khoản → `401 setup_required`; không/sai/hết hạn phiên → `401 unauthenticated`. Không chặn file tĩnh, `/__test__`. Chưa kiểm vai trò (030).
6. **Máy server** = socket loopback (`127.0.0.0/8`, `::1`, `::ffff:127.*`), lấy từ socket qua một hàm `clientAddressOf`; không đọc `Host`, `X-Forwarded-For`, `Forwarded`. Chỉ dùng cho thiết lập admin lần đầu và ngoại lệ probe (mục 9).
7. **Thiết lập admin lần đầu:** `GET /api/setup` gợi ý username = login `gh` trên server (port `ServerGitHubLogin`, adapter ở composition root bọc `GitHubGateway.checkAccess` của translator); `POST /api/setup` chỉ từ máy server, một lần (kiểm trong `UnitOfWork`), đăng nhập luôn, phát `FirstAdminCreated`.
8. **Event nền tảng cho tool:** kiểu `FirstAdminCreated` ở `apps/app/src/shared/events/identity-events.ts` (hợp đồng event nền tảng tool được nghe, thêm vào `DomainEvent`). Tracking nghe để đổi `viewing_project` của `local` sang người xem của admin, cùng transaction.
9. **Tương thích probe:** `GET /api/health` trả thêm `app: "bridge-tools"` và `build`; CLI mới dò `/api/health` trước, lùi về route cũ khi dò bản trước 029. Ngoại lệ có tên: `GET /api/status/summary`, `GET /api/status` không cần phiên **khi socket là loopback**, để CLI của bản đã cài deploy được lên 029 (ADR-0027: deploy của bản cũ phải cài được bản mới). Bỏ ngoại lệ ở một story sau, khi mọi bản cài đã có CLI ≥ 029.
10. **Giới hạn đăng nhập sai:** trong bộ nhớ, theo (username đã gõ chữ thường, địa chỉ client): 5 lần sai / 15 phút → `429 too_many_attempts`; đổi mật khẩu sai mật khẩu hiện tại cũng tính.
11. **Harness:** nhánh fake luôn có admin mặc định (`fake-user`) và một phiên token cố định hạn năm 9999, tạo lại sau mỗi `/__test__/reset`; fixture tự động trong `e2e/support/harness.ts` gắn cookie vào browser context của mọi test. Harness có thêm xoá tài khoản, tạo tài khoản/phiên, ghi đè địa chỉ client (chỉ fake).
12. **Log `[auth]`:** không bao giờ in mật khẩu, token, cookie, hash, hay username đã gõ khi thất bại.

## Hệ quả
- Sau khi nâng cấp lên 029, app ở trạng thái `setup_required` tới khi admin tạo tài khoản trên laptop; poll, dịch, toast chạy nền không đổi.
- Admin phải đăng nhập cả trên laptop. Cookie gắn theo host: mở bằng `127.0.0.1` và toast mở `localhost` là hai phiên khác nhau; README hướng dẫn luôn dùng `http://localhost:<port>`.
- `user_account.id` là `AUTOINCREMENT`: id không dùng lại sau khi xoá tài khoản, nên dữ liệu gắn `user:<id>` (vd. lựa chọn project đang xem) của tài khoản cũ không rơi sang người mới; lối tạm quên mật khẩu vì vậy dọn luôn bảng `viewing_project`.
- Quên mật khẩu chưa có lối khôi phục tới 060 (CLI); README ghi lối tạm. (060, ADR-0033) Lối khôi phục đã có: `bridge-tools.cmd user reset-password <username>` (mật khẩu tạm, buộc đổi, thu hồi phiên); lối tạm xoá bảng đã bỏ khỏi README.
- 030 đọc `role` + metadata route để phân quyền, thêm `access: "self"`; 032 mở `Host`/bind (ADR-0038, Accepted), `/login`, `/setup` đã là route công khai.
- Lộ `app.db`/bản sao lưu không lộ phiên đang sống (chỉ có hash) nhưng lộ hash mật khẩu (scrypt làm chậm dò).
- Mật khẩu và cookie đi dạng rõ trong LAN sau 032 (rủi ro GATE 2).
- Mỗi lần tải trang web đọc `GET /api/session` một lần (guard).
