# ADR-0038: Mở truy cập LAN chỉ HTTP: chế độ mạng trong `config.json`, bind `0.0.0.0`, allowlist `Host` theo cấu hình, hai địa chỉ app

- Trạng thái: Accepted
- Ngày: 2026-12-09
- Liên quan: story 032 (spec `docs/features/032-lan-access/spec.md`), epic `docs/product/epics/platform.md` (GATE 1 mục 6, GATE 2 mục 2–3, G4, G6, "ADR cần viết" mục 1); ADR-0014 (kiểm `Host`, sửa phần "Hệ quả"/định hướng), ADR-0026/0027 (chạy nền, probe `127.0.0.1`, deploy tự rollback), ADR-0030 (phiên, máy server = socket loopback, ngoại lệ probe), ADR-0032 (địa chỉ link mời do server dựng), ADR-0034 (route công khai tạo tài khoản qua link), ADR-0037 (SSE qua cùng cổng Host)

## Bối cảnh
- Hôm nay `main.ts` bind cứng `127.0.0.1`; middleware ở `server/app.ts` từ chối mọi `Host` ngoài hằng `ALLOWED_HOSTNAMES` (`localhost`, `127.0.0.1`, `[::1]`) bằng `403 forbidden_host` (ADR-0014, chống DNS rebinding).
- Từ 029 cổng phiên luôn bật (không có cấu hình tắt auth); `/setup` chỉ nhận từ socket loopback; ngoại lệ probe (`GET /api/status*` không phiên) chỉ cho socket loopback. Từ 030/031/061 quyền theo tool/board/`adminOnly` kiểm ở server.
- CLI `service` (020a/020b) dò app bằng `http://127.0.0.1:<port>` với `Host: 127.0.0.1:<port>`; deploy hỏng probe thì tự rollback.
- Composition root có một chuỗi `baseUrl = http://localhost:<port>` dùng cho toast (Notification) và `inviteBaseUrl` (058). Cookie phiên gắn theo host (ADR-0030): toast mở `localhost` thì admin trên laptop giữ phiên `localhost`.
- `config.json` ở `dataDir` đọc một lần lúc khởi động, khoá lạ bị bỏ qua (zod strip): bản cũ đọc file mới không lỗi.
- GATE 2: chỉ HTTP là rủi ro đã chấp nhận. User (2026-12-09): mặc định vẫn chỉ nghe `127.0.0.1`; bảng kiểm Windows gom của 029, 030, 058, 059, 060, 033/063, 052 là bước **khuyến nghị** trước khi bật LAN, không còn là điều kiện chặn 032.

## Các lựa chọn
**Nơi cấu hình:** (a) khoá `lan` trong `<dataDir>/config.json`; (b) biến môi trường (`service.json` `env`, launcher); (c) màn hình trong khu Quản trị. (b) phải `install` lại để đổi, khó thấy; (c) thêm UI ghi cấu hình mạng qua chính kênh HTTP, và đổi bind cần khởi động lại → loại.

**Địa chỉ bind:** (a) `0.0.0.0` khi bật LAN; (b) một IP LAN cụ thể; (c) `::` (dual stack). (b) làm probe `127.0.0.1` của CLI `service` không tới được app → deploy tự rollback, toast `localhost` hỏng; IP đổi theo DHCP thì app không khởi động. (c) đổi hành vi IPv6 loopback hiện có (hôm nay không nghe `::1`), cần kiểm thêm trên Windows → để sau.

**Tên host được phép:** (a) admin khai trong cấu hình; (b) tự dò `os.hostname()` + `os.networkInterfaces()`. (b) dò ra cả card ảo (WSL, Hyper-V, VPN) và tên NetBIOS mà máy khác có thể không phân giải được (Cần kiểm chứng), mở rộng allowlist ngoài ý admin → loại.

**Địa chỉ trong toast khi bật LAN:** (a) giữ `localhost`; (b) dùng địa chỉ LAN như link mời. (b) toast chỉ hiện trên laptop, mở bằng host LAN thì admin mất phiên (cookie theo host) và toast hỏng khi IP đổi → (a).

## Quyết định (đề xuất)
1. **Chế độ mạng** (`NetworkMode`, kernel kỹ thuật `shared/`, hàm thuần): `loopback` (mặc định) hoặc `lan` với danh sách **host LAN được phép**. Đọc từ khoá `lan` của `config.json`: `{ "enabled": boolean (mặc định false), "hosts": string[] }`. `enabled: true` cần 1–10 host; mỗi host là tên DNS/NetBIOS (nhãn `[a-z0-9-]`, không bắt đầu/kết thúc bằng `-`, tối đa 253 ký tự) hoặc IPv4 chấm; chuẩn hoá chữ thường; từ chối loopback (`localhost`, `127.*`), `0.0.0.0`, IPv6, có scheme/cổng/đường dẫn/khoảng trắng/ký tự đại diện, trùng lặp. Sai → `[startup] FAIL config_invalid field=lan…` (exit 2) như mọi lỗi cấu hình, không in giá trị.
2. **Bind:** `loopback` → `127.0.0.1`; `lan` → `0.0.0.0` (mọi IPv4, gồm cả loopback nên probe và toast không đổi). Không cho cấu hình IP bind tuỳ ý. **Nhánh fake (`APP_ADAPTERS=fake`) luôn bind `127.0.0.1`** bất kể cấu hình, vì nhánh này mount `/__test__`.
3. **Allowlist `Host`** = hằng loopback của ADR-0014 + host LAN được phép (chỉ khi `lan`). So khớp chính xác hostname (bỏ cổng, không phân biệt hoa thường, không khớp hậu tố). Middleware vẫn chạy trước mọi thứ (cả `/__test__`, file tĩnh, `/api/events`). Không có đường nào cho host LAN đi qua mà không qua cổng phiên: route công khai giữ nguyên danh sách của 029/059 (`/api/health`, `/api/session`, `/api/setup` (loopback mới tạo được), `/api/invites/:token…`), trang `/login`, `/invite/*` chỉ là file tĩnh của SPA.
4. **Hai địa chỉ app, một nguồn** (`AppAddresses`, dựng ở composition root từ chế độ mạng + cổng): **địa chỉ trên máy server** `http://localhost:<port>` (toast, dòng `[auth] STATE setup_required`) và **địa chỉ chia sẻ** `http://<hosts[0]>:<port>` khi `lan`, bằng địa chỉ trên máy server khi `loopback` (link mời, `inviteBaseUrl`). Hàm, tính mỗi lần dùng, không lưu.
5. **Không đổi** máy server = socket loopback (ADR-0030 mục 6), ngoại lệ probe vẫn chỉ cho socket loopback. **Giữ** ngoại lệ probe ở 032 (bỏ ở story sau khi máy cài thật đã chạy CLI ≥ 029, xác nhận bằng `bridge-tools.cmd status`).
6. **Log khởi động** một dòng `[startup] network=loopback bind=127.0.0.1 port=<n>` hoặc `[startup] network=lan bind=0.0.0.0 port=<n> hosts=<số>`, không in tên host/IP; dòng `listening on http://<bind>:<port> (adapters=…)` in địa chỉ bind thật.
7. **Harness:** `POST /__test__/network { "lanHosts": string[] | null }` đổi chế độ mạng trong bộ nhớ của app fake (allowlist + địa chỉ chia sẻ; không đổi bind), kiểm dạng như cấu hình; `/__test__/reset` về `loopback`.
8. **Firewall:** app không tự tạo rule. README vận hành ghi lệnh PowerShell (quyền admin cục bộ) giới hạn theo cổng, profile `Domain` (không `Public`), `RemoteAddress LocalSubnet`, và lệnh gỡ.

## Hệ quả
- Thay câu "Mở app bằng tên máy hay IP LAN … sẽ bị 403 — đúng ý" của ADR-0014: chỉ đúng ở chế độ `loopback`; ở `lan` thì host đã khai được nhận, mọi host khác vẫn `403`. Chống DNS rebinding vẫn giữ (tên miền của kẻ tấn công không nằm trong allowlist).
- Mật khẩu, cookie phiên, token link mời đi dạng rõ trong LAN (GATE 2). Cookie không `Secure`. `navigator.clipboard` không có trên `http://<IP LAN>` (058 đã có dự phòng).
- Bật/tắt LAN = sửa `config.json` rồi `bridge-tools.cmd restart`; tắt LAN có hiệu lực ngay sau khởi động lại (máy khác không kết nối được). Không cần migration. Rollback về bản trước 032: khoá `lan` bị bỏ qua → app quay về `127.0.0.1` (an toàn).
- Laptop đổi mạng (Wi-Fi công cộng) khi đang bật LAN: app vẫn nghe mọi card; chỉ firewall (profile `Domain`) và allowlist `Host` (chỉ tên/IP đã khai) ngăn. README khuyến nghị khai tên máy thay vì IP và rule firewall chỉ profile `Domain`.
- Chạy song song `pnpm dev` (bind `127.0.0.1`) cùng cổng với app bind `0.0.0.0`: hành vi Windows cần kiểm chứng (bảng kiểm 032); README khuyên dùng cổng khác.
- `AppAddresses` thay chuỗi `baseUrl` trong composition root; 058 D-2 ("032 chỉ thay nguồn `inviteBaseUrl`") giữ nguyên.
