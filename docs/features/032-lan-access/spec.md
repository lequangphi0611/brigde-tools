# 032 — Mở truy cập LAN (chỉ HTTP): bind cấu hình được, allowlist `Host`, link mời bằng địa chỉ LAN

- Trạng thái: done
- Tool: platform (server dùng chung, composition root, CLI vận hành, docs vận hành); chạm translator ở toast (Notification) và khu Quản trị (Link mời, 058)
- Context: **nền tảng HTTP / kernel kỹ thuật** (`shared/`, `server/app.ts`, `main.ts`, `composition-root.ts`); Identity & Access (HTTP: địa chỉ link mời); Notification (địa chỉ toast, không đổi domain); Vận hành (log khởi động, README, bảng kiểm)
- Cần UI: **có (nhỏ)**: một Notice có sẵn của 058 (`invite-lan-hint`) đổi copy và chỉ hiện khi LAN tắt (Câu hỏi 2). Không màn hình mới. Nếu orchestrator chốt copy đề xuất ở mục UI thì có thể bỏ bước designer.

> **Nguồn:** dòng 032 của `docs/product/roadmap.md` và dòng 032 của `docs/product/epics/platform.md`: cấu hình địa chỉ bind (mặc định `127.0.0.1`), allowlist `Host` thêm tên máy/IP LAN chỉ khi auth bật (ADR-0014), `/login` và `/invite/*` công khai qua allowlist `Host`, link mời bằng địa chỉ LAN, xoá `invite-lan-hint` (058), `baseUrl` dùng chung toast + link mời, dòng log khởi động ghi chế độ bind, README vận hành (bật LAN, firewall, rủi ro HTTP, rủi ro lộ link + cách dừng link/khoá tài khoản, chỉ sẵn sàng khi laptop bật), bảng kiểm Windows "máy khác mở được" (fail thì dừng và replan), kiểm lại 020a/020b (probe health qua loopback), cân nhắc bỏ ngoại lệ probe 029 D-11 (ADR-0030).
>
> **Quyết định của user (2026-12-09), thay điều kiện của roadmap/epic:** **bỏ điều kiện** "bảng kiểm Windows gom (029, 030, 058, 059, 060, 033/063, 052) phải qua trước 032". Thay vào đó: mặc định app **vẫn chỉ nghe `127.0.0.1`** (merge 032 không mở gì ra LAN); README vận hành ghi bảng kiểm gom là bước **khuyến nghị** ngay trước khi admin bật LAN trên máy thật. 032 merge được khi `pnpm verify` xanh; bảng kiểm Windows của 032 (AC-17) là việc của user khi bật LAN, fail thì dừng bật LAN và `/roadmap replan`.
>
> **Đã chốt ở epic (không hỏi lại):** chỉ HTTP, mật khẩu/cookie/token đi dạng rõ trong LAN là rủi ro đã chấp nhận (GATE 2, GATE 4 mục 5); server = laptop Windows của admin, chỉ sẵn sàng khi máy bật (GATE 1 mục 6); không spike firewall riêng, thành bước trong bảng kiểm (GATE 2 mục 3); mở allowlist `Host` cùng lúc với auth (ADR-0014); địa chỉ link mời do server dựng từ `inviteBaseUrl()`, 032 chỉ thay nguồn (058 D-2, ADR-0032).

## User story
Là admin chạy Bridge Tools trên laptop, tôi muốn bật một cấu hình để đồng nghiệp trong mạng nội bộ mở được app bằng tên máy (hoặc IP) của tôi, link mời tôi gửi là địa chỉ họ mở được, còn mặc định app vẫn chỉ nhận kết nối từ chính máy tôi, để đồng nghiệp tự vào xem bản dịch theo đúng quyền tôi cấp mà không làm yếu đi những gì đang chạy trên laptop (toast, chạy nền, deploy).

## Phản biện story (analyst)
Đã đọc code thật: `apps/app/src/main.ts` (bind cứng `127.0.0.1`), `apps/app/src/server/app.ts` (`ALLOWED_HOSTNAMES`, middleware Host chạy đầu tiên cho mọi request, cả `/__test__`, file tĩnh, `/api/events`), `apps/app/src/server/identity/session-gate.ts` (ngoại lệ probe chỉ cho socket loopback), `apps/app/src/server/identity/identity-api.ts` (`/api/setup` chỉ loopback), `apps/app/src/server/identity/client-address.ts` (địa chỉ chỉ từ socket), `apps/app/src/server/identity/session-cookie.ts` (cookie theo host, không `Secure`), `apps/app/src/server/identity/invite-api.ts` (`inviteBaseUrl()`), `apps/app/src/composition-root.ts` (một chuỗi `baseUrl = http://localhost:<port>` cho toast và link mời, nhánh fake cũng vậy), `apps/app/src/main-wiring.ts`, `apps/app/src/startup.ts`, `apps/app/src/shared/infrastructure/app-config.ts` (khoá lạ bị strip), `apps/app/src/cli/service/infrastructure/http-app-probe.ts` (dò `127.0.0.1` với `Host: 127.0.0.1:<port>`), `apps/app/src/test-harness/routes.ts`, `apps/app/web/src/app/admin/invites/InvitesPage.tsx` + `invite-copy.ts` (`LAN_HINT`).

1. **Không mâu thuẫn vision, không trùng story.** Đây là mốc M2 của epic platform. Mọi phụ thuộc (031, 033, 052, 059, 060, 061, 062) đã xong. Cỡ S hợp lý nếu giữ đúng phạm vi: cấu hình + bind + allowlist + hai địa chỉ + một Notice + docs. Không tách.
2. **Bảo mật: điểm mạnh đã có sẵn, 032 không được làm yếu đi.** Sau 029–061, mở LAN không thêm đường vào nào mới ngoài cổng phiên:
   - `/setup` chỉ từ socket loopback (029). Máy khác vào lúc `setup_required` chỉ thấy lời nhắc. Khoá lại bằng AC-11.
   - Ngoại lệ probe (`GET /api/status*` không phiên) chỉ cho socket loopback; request từ LAN không phải loopback (kể cả từ chính laptop qua IP LAN). Khoá bằng AC-10.
   - Địa chỉ client chỉ đọc từ socket, không từ `Host`/`X-Forwarded-For`: giới hạn đăng nhập sai và giới hạn tạo tài khoản qua link (059) giờ mới có ý nghĩa thật theo máy.
   - `/__test__` chỉ có ở `APP_ADAPTERS=fake`. **Rủi ro mới:** nếu nhánh fake đọc cấu hình LAN và bind `0.0.0.0`, harness (xoá DB, tạo phiên admin) lộ ra LAN. → nhánh fake **luôn** bind `127.0.0.1` (D-3, AC-6).
   - DNS rebinding vẫn bị chặn: allowlist là danh sách chính xác do admin khai, không khớp hậu tố (`bridge-pc.evil.example` bị từ chối, AC-4).
   - CSRF: cookie `SameSite=Lax` + route ghi bắt buộc JSON (ADR-0030) không phụ thuộc host; không đổi.
3. **Rủi ro HTTP (đã chấp nhận, phải ghi rõ trong README):** mật khẩu (đăng nhập, tạo tài khoản qua link, đổi mật khẩu, mật khẩu tạm của màn Thành viên trả trong response), cookie phiên và token link mời đi dạng rõ; ai bắt gói trong cùng mạng (Wi-Fi chung, máy bị nhiễm) lấy được phiên 30 ngày hoặc link còn đang mời. Biện pháp đã có: mật khẩu chỉ dùng cho app (cảnh báo trên form), phiên thu hồi được (khoá tài khoản, đặt lại mật khẩu, đổi mật khẩu), link dừng được, hạn mặc định 7 ngày, không link nào cấp admin. 032 thêm: README hướng dẫn **admin quản trị từ laptop** (`localhost`, không qua mạng) thay vì từ máy khác (Câu hỏi 8), rule firewall chỉ profile `Domain` + `LocalSubnet`.
4. **Rủi ro mới: laptop đổi mạng khi đang bật LAN** (Wi-Fi công cộng, mạng nhà). App bind `0.0.0.0` nghe mọi card. Hai lớp chặn: firewall (rule chỉ profile `Domain`; nhưng Windows có thể đã có rule cho `node.exe` từ hộp thoại firewall lần đầu, Cần kiểm chứng), và allowlist `Host` (người lạ gõ IP của laptop mà IP đó không có trong `lan.hosts` → `403`). README khuyên khai **tên máy** thay vì IP khi tên máy phân giải được, và tắt LAN khi mang máy ra ngoài. Không làm "chỉ nhận IP riêng RFC 1918" vì mạng công cộng cũng dùng dải đó.
5. **Bind phải là `0.0.0.0`, không phải IP LAN cụ thể.** CLI `service` (020a/020b) dò `http://127.0.0.1:<port>`; bind một IP LAN thì probe không tới app → `start` báo lỗi, `deploy` tự rollback; toast `localhost` cũng hỏng; IP đổi theo DHCP thì app không khởi động được (`EADDRNOTAVAIL`). `0.0.0.0` gồm cả loopback nên probe, toast, `/setup` không đổi (AC-7). Không dùng `::` (đổi hành vi IPv6 loopback, cần kiểm thêm). Không cho cấu hình địa chỉ bind tuỳ ý (Câu hỏi 6).
6. **Không tự dò tên máy/IP.** `os.networkInterfaces()` trả cả card ảo (WSL, Hyper-V, VPN); tên NetBIOS từ `os.hostname()` có thể không phân giải được từ máy khác (Cần kiểm chứng ở AC-17). Admin khai `lan.hosts` (tên ngắn, FQDN, IP); host đầu tiên dùng cho link mời. README chỉ cách lấy (`hostname`, `ipconfig`) và thử từ máy đồng nghiệp.
7. **"`baseUrl` dùng chung toast + link mời" (roadmap) cần đọc lại.** Toast chỉ hiện trên laptop; cookie phiên theo host (ADR-0030). Nếu toast mở địa chỉ LAN thì admin đang đăng nhập ở `localhost` phải đăng nhập lại, và toast hỏng khi IP đổi. Đề xuất: **một nguồn** (`AppAddresses` ở composition root, từ chế độ mạng + cổng) cho **hai địa chỉ**: toast giữ `http://localhost:<port>`, link mời dùng địa chỉ chia sẻ (`http://<lan.hosts[0]>:<port>` khi LAN bật). Đây là khác biệt so với chữ của roadmap → Câu hỏi 1.
8. **"Xoá `invite-lan-hint`" chỉ đúng khi LAN bật.** Mặc định vẫn `127.0.0.1` (quyết định user 2026-12-09), nên nếu xoá hẳn dòng nhắc, admin ở chế độ mặc định sẽ gửi link `http://localhost:…` mà đồng nghiệp không mở được. Đề xuất: Notice chỉ hiện khi LAN tắt, copy trỏ tới hướng dẫn bật LAN; LAN bật → không có Notice (Câu hỏi 2). Server trả thêm chế độ mạng trong `GET /api/admin/invites`.
9. **Ngoại lệ probe 029 D-11: đề xuất giữ.** Bỏ ngoại lệ chỉ an toàn khi CLI `service` trên máy cài thật đã ≥ 029; repo không biết được điều này, và user vừa bỏ điều kiện bảng kiểm gom nên không chắc máy thật đã deploy qua 029. Bỏ sai thì deploy 032 bằng CLI cũ nhận `401` → coi là `other` → tự rollback. Ngoại lệ chỉ cho socket loopback nên mở LAN không làm nó rộng thêm. Bỏ ở một story sau (Câu hỏi 3).
10. **Cấu hình sai thì dừng khởi động** (`[startup] FAIL config_invalid field=lan…`, exit 2) như mọi lỗi `config.json` hiện có, không lặng lẽ lùi về loopback (admin tưởng đã bật LAN). Câu hỏi 5.
11. **`/login` và `/invite/*` "công khai qua allowlist":** không cần route mới. Middleware `Host` áp cho mọi request; khi host LAN được phép thì file tĩnh của SPA (`/login`, `/invite/<token>`) và các route công khai đã có (`GET /api/health`, `GET|POST /api/session`, `GET|POST /api/setup`, `GET /api/invites/:token`, `POST /api/invites/:token/signup`) phục vụ như ở `localhost`; mọi route khác qua cổng phiên + phân quyền. "Chỉ khi auth bật": từ 029 không có cấu hình tắt auth, nên điều kiện luôn đúng; khoá bằng AC-10 (host LAN không phiên → 401 ở route không công khai).
12. **E2E không thể bind LAN thật.** Bind là logic khởi động (unit + AC-17 thủ công). Allowlist và địa chỉ chia sẻ e2e được qua harness `POST /__test__/network` (đổi chế độ mạng trong bộ nhớ, không đổi bind) + header `Host` + ghi đè địa chỉ client (đã có, 029). Luồng trình duyệt qua tên host LAN: Cần kiểm chứng `--host-resolver-rules` của Chromium trong spec (mục Cần kiểm chứng); không được thì e2e mức API.
13. **E2E đã khoá bị ảnh hưởng: không có, không dự kiến relock.** Đã kiểm `e2e/specs/`: không spec nào nhắc `invite-lan-hint`; `058-admin-area-invite-links.spec.ts` khoá URL `http://localhost:4317/invite/…` (giữ nguyên vì harness mặc định `loopback`); `052-sse-push-updates.spec.ts` khoá `Host: evil.example` → `403 forbidden_host` (giữ nguyên); `007-new-issue-toast.spec.ts`, `013a-multi-project-model.spec.ts` khoá toast `http://localhost:4317` (giữ nguyên, D-5). `playwright.config.ts` dùng `http://127.0.0.1:4317` (giữ). Nếu Câu hỏi 2 chọn "xoá hẳn" thì cũng không relock (không spec nào dùng testid đó). Nếu Câu hỏi 1 chọn "toast dùng địa chỉ LAN" thì cũng không relock (harness mặc định loopback).
14. **Chạy song song `pnpm dev`/`pnpm start` cùng cổng** với app đang bind `0.0.0.0`: Windows có thể cho cả hai bind (`127.0.0.1:4317` và `0.0.0.0:4317`) và request loopback rơi vào process kia (Cần kiểm chứng, AC-17). README khuyên `PORT` khác cho `pnpm dev`; khoá instance theo `dataDir` (007a) vẫn chặn hai instance thật.
15. **Chính sách dữ liệu công ty:** ADR-0014 ghi "bind ra ngoài `127.0.0.1` cần đối chiếu chính sách dữ liệu công ty trước". Đây là trách nhiệm của user khi bật LAN, ghi trong README (bước 0 của AC-17), không chặn merge vì mặc định không mở.

## Quyết định thiết kế (đề xuất, chờ GATE)
### D-1. Chế độ mạng trong `config.json`
- Khoá tuỳ chọn `lan` trong `<dataDir>/config.json`: `{ "enabled": boolean, "hosts": string[] }`. Thiếu khoá hoặc `enabled: false` (mặc định) → chế độ `loopback`. `enabled: true` → chế độ `lan`.
- Kiểm (`hosts` luôn được kiểm nếu có, kể cả khi `enabled: false`, để bật lại không bất ngờ):
  - `enabled: true` mà thiếu `hosts` hoặc rỗng → `field=lan.hosts`; quá 10 phần tử → `field=lan.hosts`.
  - Mỗi phần tử: chuỗi sau `trim` + chữ thường là **tên host** (các nhãn `[a-z0-9-]{1,63}` nối bằng `.`, nhãn không bắt đầu/kết thúc bằng `-`, tổng ≤ 253, không có `.` cuối) hoặc **IPv4** chấm 4 phần 0–255. Từ chối: `localhost`, `*.localhost`, `127.x.x.x`, `0.0.0.0`, `255.255.255.255`, IPv6 (có `:`/`[`), có scheme, cổng, `/`, khoảng trắng, `*` → `field=lan.hosts.<i>`. Trùng (sau chuẩn hoá) → `field=lan.hosts.<i>` của phần tử trùng sau.
  - `enabled` không phải boolean → `field=lan.enabled`.
  - Dòng lỗi theo mẫu hiện có `[startup] FAIL config_invalid field=<…>`, không in giá trị, exit 2.
- Kiểu kết quả: `NetworkMode = { kind: "loopback" } | { kind: "lan"; hosts: readonly string[] }` (kernel kỹ thuật `shared/`, hàm thuần, không phải domain của context nào). `AppConfig.network: NetworkMode`.
- Đọc một lần lúc khởi động; đổi cấu hình cần `bridge-tools.cmd restart`. Bản trước 032 bỏ qua khoá `lan` (zod strip) → rollback quay về `127.0.0.1`.

### D-2. Bind
- `bindAddressOf(mode)`: `loopback` → `127.0.0.1`; `lan` → `0.0.0.0`. `main.ts` dùng giá trị này thay hằng.
- Lỗi bind giữ `formatListenError` hiện có (`port_in_use`, `listen code=…`).

### D-3. Nhánh fake luôn loopback
- `APP_ADAPTERS=fake` không đọc `config.json` (đã vậy) và **luôn bind `127.0.0.1`**; chế độ mạng của app fake chỉ đổi qua harness (D-7) và chỉ ảnh hưởng allowlist + địa chỉ chia sẻ, không bao giờ đổi bind.

### D-4. Allowlist `Host`
- `isAllowedHost(hostHeader, mode)`: hostname (bỏ cổng như `hostnameOf` hiện có, chữ thường) thuộc hằng loopback của ADR-0014 (`localhost`, `127.0.0.1`, `[::1]`) **hoặc** (khi `lan`) thuộc `mode.hosts`. So khớp chính xác, không hậu tố, không wildcard. Không kiểm cổng (như hiện nay).
- Middleware ở `server/app.ts` đọc chế độ mạng **hiện tại** qua một hàm trong `Deps` (nhánh thật: hằng từ cấu hình; fake: giá trị harness đặt) thay hằng `ALLOWED_HOSTNAMES`. Vị trí middleware không đổi (đầu tiên, mọi request). Phản hồi từ chối giữ `403 { "error": "forbidden_host" }`.

### D-5. Hai địa chỉ app, một nguồn (`AppAddresses`)
- Composition root dựng `AppAddresses` từ chế độ mạng + cổng (hàm, tính mỗi lần gọi, không lưu):
  - `local()` = `http://localhost:<port>`: **toast** (`wireToasts.baseUrl`), dòng `[auth] STATE setup_required` (không đổi).
  - `share()` = `http://<hosts[0]>:<port>` khi `lan`, = `local()` khi `loopback`: **`inviteBaseUrl`** (058 D-2).
- Thay chuỗi `baseUrl` dùng chung hiện tại (nhánh thật và fake). Phụ thuộc Câu hỏi 1.

### D-6. Log khởi động
- Nhánh thật và fake, ngay trước dòng `listening on`: `[startup] network=loopback bind=127.0.0.1 port=<n>` hoặc `[startup] network=lan bind=0.0.0.0 port=<n> hosts=<số host>`. Không in tên host/IP (bảng "Dòng trạng thái trong log" của README: dòng không chứa host).
- `listening on http://<bind>:<port> (adapters=…)` in địa chỉ bind thật (hôm nay cứng `127.0.0.1`).
- Hàm dựng dòng thuần, có test (`network-line.ts` cạnh `NetworkMode`).

### D-7. Harness
- `POST /__test__/network` body `{ "lanHosts": string[] | null }`: `null` → `loopback`; mảng → kiểm như D-1 (sai → `400 { "error": "invalid_body" }`), đặt chế độ `lan`. `/__test__/reset` → `loopback`. Phát tín hiệu như route harness khác không cần (không đổi dữ liệu).
- Fixture `e2e/support/harness.ts` thêm `setNetwork(lanHosts | null)`. Ghi đè địa chỉ client dùng `POST /__test__/identity/client-address` đã có.

### D-8. Dòng nhắc trên màn Link mời
- `GET /api/admin/invites` trả thêm `network: "loopback" | "lan"` (cạnh `invites`). Web: `invite-lan-hint` chỉ hiện khi `network === "loopback"`, copy mới (mục UI). Phụ thuộc Câu hỏi 2.

### D-9. Giữ nguyên
- Ngoại lệ probe 029 D-11 (Câu hỏi 3), máy server = socket loopback, danh sách route công khai, cookie (`HttpOnly; SameSite=Lax`, không `Secure`), CSP, `HttpAppProbe` (`127.0.0.1`).

## Acceptance criteria
Đồng hồ không liên quan. "Host LAN" trong e2e = header `Host: bridge-pc:4317` (hoặc dạng ghi rõ) gửi tới server fake ở `127.0.0.1:4317`. "Máy khác" = địa chỉ client ghi đè qua harness thành `192.168.1.50`.

```gherkin
Scenario: AC-1 Mặc định là chế độ loopback
  Given config.json không có khoá "lan", hoặc có "lan": { "enabled": false, "hosts": ["bridge-pc"] }
  When đọc cấu hình
  Then chế độ mạng là loopback
  And địa chỉ bind là "127.0.0.1"
  And địa chỉ chia sẻ là "http://localhost:<port>"

Scenario: AC-2 Bật LAN hợp lệ
  Given config.json có "lan": { "enabled": true, "hosts": [" Bridge-PC ", "bridge-pc.corp.example", "192.168.1.20"] }
  When đọc cấu hình
  Then chế độ mạng là lan với hosts ["bridge-pc", "bridge-pc.corp.example", "192.168.1.20"]
  And địa chỉ bind là "0.0.0.0"
  And địa chỉ chia sẻ là "http://bridge-pc:<port>"
  And địa chỉ trên máy server vẫn là "http://localhost:<port>"

Scenario: AC-3 Cấu hình LAN sai dừng khởi động
  Given config.json có lần lượt:
    | lan                                                     | field          |
    | { "enabled": true }                                     | lan.hosts      |
    | { "enabled": true, "hosts": [] }                        | lan.hosts      |
    | { "enabled": "yes", "hosts": ["bridge-pc"] }            | lan.enabled    |
    | { "enabled": true, "hosts": ["http://bridge-pc"] }      | lan.hosts.0    |
    | { "enabled": true, "hosts": ["bridge-pc:4317"] }        | lan.hosts.0    |
    | { "enabled": true, "hosts": ["localhost"] }             | lan.hosts.0    |
    | { "enabled": true, "hosts": ["127.0.0.2"] }             | lan.hosts.0    |
    | { "enabled": true, "hosts": ["0.0.0.0"] }               | lan.hosts.0    |
    | { "enabled": true, "hosts": ["*.corp.example"] }        | lan.hosts.0    |
    | { "enabled": true, "hosts": ["fe80::1"] }               | lan.hosts.0    |
    | { "enabled": true, "hosts": ["-bad-.example"] }         | lan.hosts.0    |
    | { "enabled": true, "hosts": ["256.1.1.1"] }             | lan.hosts.0    |
    | { "enabled": true, "hosts": ["bridge-pc", "BRIDGE-PC"] }| lan.hosts.1    |
    | { "enabled": false, "hosts": ["bad host"] }             | lan.hosts.0    |
    | { "enabled": true, "hosts": [11 host hợp lệ khác nhau] }| lan.hosts      |
  When app khởi động nhánh thật
  Then in đúng một dòng "[startup] FAIL config_invalid field=<field>" và thoát mã 2
  And dòng không chứa giá trị đã nhập
  And không bind cổng nào

Scenario: AC-4 So khớp Host theo chế độ mạng
  Given chế độ lan với hosts ["bridge-pc", "192.168.1.20"]
  Then các Host sau được nhận: "localhost:4317", "127.0.0.1:4317", "[::1]:4317", "bridge-pc", "BRIDGE-PC:4317", "192.168.1.20:4317"
  And các Host sau bị từ chối: "evil.example", "bridge-pc.evil.example", "xbridge-pc", "bridge-pc.", "192.168.1.21:4317", "0.0.0.0:4317", ""
  Given chế độ loopback
  Then chỉ "localhost", "127.0.0.1", "[::1]" (có hoặc không cổng) được nhận; "bridge-pc:4317" và "192.168.1.20:4317" bị từ chối

Scenario: AC-5 Dòng log khởi động ghi chế độ mạng
  Given nhánh thật, cổng 4317
  When server bind xong ở chế độ loopback
  Then log có "[startup] network=loopback bind=127.0.0.1 port=4317" rồi "listening on http://127.0.0.1:4317 (adapters=real)"
  When server bind xong ở chế độ lan với 3 host
  Then log có "[startup] network=lan bind=0.0.0.0 port=4317 hosts=3" rồi "listening on http://0.0.0.0:4317 (adapters=real)"
  And không dòng nào chứa tên host hay IP đã khai
  And hai dòng có trong <dataDir>/logs/app.log

Scenario: AC-6 App fake không bao giờ nghe ngoài loopback
  Given APP_ADAPTERS=fake (bất kể config.json hay biến môi trường nào)
  When app fake khởi động
  Then địa chỉ bind là "127.0.0.1" và log có "[startup] network=loopback bind=127.0.0.1 port=<n>"
  And sau POST /__test__/network { lanHosts: ["bridge-pc"] } địa chỉ bind không đổi

Scenario: AC-7 Probe của CLI service vẫn qua loopback khi bind 0.0.0.0 (020a/020b)
  Given app (createApp với nhánh fake/thật tối thiểu) đang nghe "0.0.0.0" ở một cổng trống, chế độ lan hosts ["bridge-pc"]
  When HttpAppProbe.responds(port) và HttpAppProbe.buildVersion(port)
  Then responds trả "app" và buildVersion trả phiên bản của app
  And GET /api/status/summary từ 127.0.0.1 không cookie vẫn 200 (ngoại lệ probe giữ nguyên)

Scenario: AC-8 Chế độ mặc định từ chối host LAN
  Given app fake ở chế độ loopback (mặc định sau reset)
  When gửi request có Host "bridge-pc:4317" tới "/", "/login", "/invite/abc", "/api/health", "/api/session", "/api/invites/abc", "/api/events"
  Then mỗi request nhận 403 { "error": "forbidden_host" }

Scenario: AC-9 Bật LAN nhận host đã khai, vẫn chặn host lạ
  Given harness đặt chế độ lan với hosts ["bridge-pc", "192.168.1.20"]
  When gửi GET "/api/health" với Host "bridge-pc:4317", "BRIDGE-PC:4317", "192.168.1.20:4317"
  Then mỗi request nhận 200 với "app": "bridge-tools"
  And GET "/login" và GET "/invite/abc" với Host "bridge-pc:4317" trả trang HTML của app (200, có Content-Security-Policy)
  And Host "evil.example" và "bridge-pc.evil.example" nhận 403 { "error": "forbidden_host" }
  When harness reset
  Then Host "bridge-pc:4317" lại nhận 403 { "error": "forbidden_host" }

Scenario: AC-10 Host LAN không mở đường vào nào ngoài cổng phiên
  Given chế độ lan hosts ["bridge-pc"], địa chỉ client "192.168.1.50", không có cookie phiên
  When gửi Host "bridge-pc:4317" tới GET /api/issues, GET /api/admin/invites, GET /api/admin/members, GET /api/events, GET /api/status/summary, GET /api/status, GET /api/queue
  Then mỗi request nhận 401 { "error": "unauthenticated" }
  And GET /api/session nhận 200 { "state": "anonymous" }
  And GET /api/health nhận 200

Scenario: AC-11 Không tạo được admin đầu tiên từ máy khác qua LAN
  Given app chưa có tài khoản nào (setup_required), chế độ lan hosts ["bridge-pc"]
  And địa chỉ client "192.168.1.50"
  When GET /api/session với Host "bridge-pc:4317"
  Then nhận state "setup_required" và setupAllowedHere false
  When POST /api/setup với Host "bridge-pc:4317" và username/mật khẩu hợp lệ
  Then nhận 403 { "error": "setup_local_only" } và vẫn không có tài khoản nào
  When bỏ ghi đè địa chỉ (loopback) và POST /api/setup với Host "localhost:4317"
  Then tạo được admin như 029

Scenario: AC-12 Link mời hiện bằng địa chỉ LAN
  Given admin đăng nhập (localhost), có một project đang theo dõi, harness đặt chế độ lan hosts ["bridge-pc", "192.168.1.20"]
  When admin tạo link mời trên màn Link mời
  Then ô "invite-created-url" có giá trị khớp ^http://bridge-pc:4317/invite/[A-Za-z0-9_-]{43}$
  And GET /api/admin/invites trả url của link đó cùng giá trị
  When harness đặt lại chế độ loopback
  Then GET /api/admin/invites trả url của cùng link là http://localhost:4317/invite/<cùng token> (không lưu địa chỉ)

Scenario: AC-13 Member vào và dùng app qua host LAN
  Given chế độ lan hosts ["bridge-pc"], hai project P1 "Fake Project" và P2 "Bảng thứ hai" đang theo dõi, có issue ở cả hai
  And admin tạo link mời cấp translator chỉ P2, url "http://bridge-pc:4317/invite/<token>"
  And địa chỉ client "192.168.1.50"
  When người được mời mở url đó (Host "bridge-pc:4317"), tạo tài khoản "dong-nghiep" với mật khẩu hợp lệ
  Then nhận phiên member (cookie bt_session_4317)
  And với Host "bridge-pc:4317" và cookie đó: danh sách issue chỉ có issue của P2
  And GET /api/events trả 200 "text/event-stream"
  And POST /api/issues/<id của P2>/translate-now nhận 403 { "error": "forbidden" }
  And GET /api/queue nhận 403 { "error": "forbidden" }
  And log có "[auth] INVITE_SIGNUP … from=192.168.1.50"

Scenario: AC-14 Toast vẫn mở địa chỉ trên máy server khi bật LAN
  Given harness đặt chế độ lan hosts ["bridge-pc"], đã có baseline poll
  When poll thấy một issue mới và toast được gửi
  Then openUrl của toast bắt đầu bằng "http://localhost:4317/issues/"

Scenario: AC-15 Dòng nhắc trên màn Link mời theo chế độ mạng
  Given admin mở /admin/invites
  When chế độ mạng là loopback
  Then thấy "invite-lan-hint" với copy chốt ở mục UI
  When harness đặt chế độ lan hosts ["bridge-pc"] và admin tải lại trang
  Then không có "invite-lan-hint"
  And GET /api/admin/invites trả "network": "lan" (loopback: "loopback")

Scenario: AC-16 Harness chế độ mạng
  Given app fake
  When POST /__test__/network { "lanHosts": ["bridge-pc"] }
  Then 200 { ok: true } và Host "bridge-pc:4317" được nhận
  When POST /__test__/network với lanHosts ["http://x"], [], ["localhost"], hoặc body thiếu khoá / khoá lạ
  Then 400 { "error": "invalid_body" } và chế độ mạng không đổi
  When POST /__test__/network { "lanHosts": null } hoặc POST /__test__/reset
  Then chế độ mạng về loopback

Scenario: AC-17 Bảng kiểm Windows (thủ công, user chạy khi bật LAN, không chặn merge)
  Given máy Windows thật đã deploy bản 032, đã có admin
  Then các bước ở mục "Bảng kiểm Windows (AC-17)" bên dưới đều qua; bước nào fail thì tắt LAN và /roadmap replan

Scenario: AC-18 README vận hành có mục "Mở truy cập LAN (032)"
  Then mục ghi: mặc định chỉ 127.0.0.1; bảng kiểm gom 029, 030, 058, 059, 060, 033/063, 052 là bước khuyến nghị ngay trước khi bật;
       cách lấy tên máy/IP và khai "lan" trong config.json; restart; dòng log để xác nhận; lệnh firewall (tạo, gỡ) và yêu cầu quyền admin cục bộ;
       địa chỉ đồng nghiệp mở; link mời dùng host đầu tiên; admin vẫn mở bằng http://localhost:<port> trên laptop;
       rủi ro HTTP (mật khẩu, cookie, token link mời đi dạng rõ); rủi ro lộ link + dừng link (Quản trị → Link mời) + khoá tài khoản (Quản trị → Thành viên);
       chỉ sẵn sàng khi laptop bật và admin đăng nhập Windows; tắt LAN khi rời mạng công ty; cách tắt LAN; rollback về trước 032 thì quay về loopback;
       chạy pnpm dev song song phải dùng PORT khác
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts`, test của `NetworkMode` (`apps/app/src/shared/infrastructure/network-mode.test.ts`) |
| AC-2 | unit | như AC-1; `apps/app/src/composition-root.test.ts` (`AppAddresses`) |
| AC-3 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts`, `apps/app/src/startup.test.ts` |
| AC-4 | unit | `network-mode.test.ts`, `apps/app/src/server/app.test.ts` |
| AC-5 | unit | `apps/app/src/shared/infrastructure/network-mode.test.ts` (describe "network line (AC-5)"), `apps/app/src/main-wiring.test.ts` |
| AC-6 | unit | `apps/app/src/main-wiring.test.ts` |
| AC-7 | unit (socket thật, cổng trống) | `apps/app/src/cli/service/infrastructure/http-app-probe.test.ts` hoặc test tích hợp mới cạnh `main.ts` |
| AC-8 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-9 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-10 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-11 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-12 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-13 | e2e (UI nếu `--host-resolver-rules` chạy, không thì API) | `e2e/specs/032-lan-access.spec.ts` |
| AC-14 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-15 | e2e | `e2e/specs/032-lan-access.spec.ts` |
| AC-16 | unit | `apps/app/src/test-harness/routes.test.ts` |
| AC-17 | thủ công | `docs/spikes/diagnose.md` mục "Kiểm truy cập LAN (032)" |
| AC-18 | thủ công (reviewer đọc) | `docs/operations/README.md` |

### Bảng kiểm Windows (AC-17)
Thủ công, user chạy trên laptop thật khi quyết định bật LAN; cần một máy đồng nghiệp cùng mạng công ty. Kết quả ghi vào Workflow log. Bước 0 khuyến nghị, không bắt buộc (quyết định user 2026-12-09).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 0 (khuyến nghị) | Chạy gom bảng kiểm Windows của 029, 030, 058, 059, 060, 033/063, 052 (`docs/spikes/diagnose.md`); đối chiếu chính sách dữ liệu công ty về chia sẻ trong LAN (ADR-0014) | Đều qua; ghi kết quả |
| 1 | `bridge-tools.cmd status`, `deploy` bản 032 (chưa sửa `config.json`) | Deploy OK; log `[startup] network=loopback bind=127.0.0.1 port=4317` |
| 2 | Từ máy đồng nghiệp mở `http://<tên máy>:4317` | Không kết nối được (app chưa nghe LAN) |
| 3 | Lấy tên máy (`hostname`) và IP (`ipconfig`); khai `"lan": { "enabled": true, "hosts": ["<tên máy>", "<IP>"] }` trong `config.json`; `bridge-tools.cmd restart` | Hai dòng OK; log `[startup] network=lan bind=0.0.0.0 port=4317 hosts=2`; `status` `app=up` |
| 4 | Ghi lại có hộp thoại Windows Defender Firewall hiện ra không (task chạy ẩn), đã chọn gì | Ghi kết quả (Cần kiểm chứng) |
| 5 | Từ máy đồng nghiệp mở `http://<tên máy>:4317` rồi `http://<IP>:4317` | Thấy trang đăng nhập. Không mở được → tạo rule firewall (lệnh trong README, quyền admin cục bộ) rồi thử lại; vẫn không được → ghi lỗi, tắt LAN, `/roadmap replan` |
| 6 | Từ máy đồng nghiệp mở `http://<IP khác của laptop, nếu có>:4317` hoặc dùng IP không khai | `403` (trang JSON `forbidden_host`) |
| 7 | Admin (trên laptop, `localhost`) tạo link mời chỉ một board | Link dạng `http://<tên máy>:4317/invite/…`; Notice nhắc LAN không còn; nút Sao chép chạy (laptop là `localhost`) |
| 8 | Đồng nghiệp mở link, tạo tài khoản, xem translator | Chỉ thấy board được cấp; không có Hàng đợi, Tình trạng, Quản trị; trang tự cập nhật khi có bản dịch mới (052 qua LAN, SharedWorker trên HTTP không phải `localhost`) |
| 9 | Admin dừng link; đồng nghiệp thứ hai mở link | "Link mời không còn hiệu lực" |
| 10 | Admin khoá tài khoản đồng nghiệp; đồng nghiệp tải lại trang | Bị đưa về đăng nhập; đăng nhập báo "Tài khoản đã bị khoá" |
| 11 | Mở toast issue mới trên laptop | Mở `http://localhost:4317/issues/…`, admin vẫn đăng nhập |
| 12 | `bridge-tools.cmd status`, `restart`, `deploy` (cùng zip), `rollback` rồi `deploy` lại | Đều OK (probe qua `127.0.0.1` khi bind `0.0.0.0`); sau rollback về trước 032 log không có `network=`, máy đồng nghiệp không kết nối được; deploy lại thì LAN bật lại |
| 13 | Trong khi app chạy nền ở LAN, chạy `pnpm dev` với `PORT=4317` ở repo | Ghi kết quả: `port_in_use` hay cả hai cùng chạy (Cần kiểm chứng) |
| 14 | Đọc `app.log` | Không có tên máy/IP đã khai trong dòng `[startup]`; `[auth] LOGIN … from=<IP đồng nghiệp>` |
| 15 | Đặt `"enabled": false`, `restart` | Log `network=loopback`; máy đồng nghiệp không kết nối được |

## Tác động domain
- Thuật ngữ mới (→ `docs/domain/ubiquitous-language.md`, draft): **Chế độ mạng** (`NetworkMode`: `loopback` | `lan`), **Host LAN được phép** (`lan.hosts`), **Địa chỉ app** (`AppAddresses`: địa chỉ trên máy server / địa chỉ chia sẻ). Sửa **Địa chỉ link mời** (nguồn = địa chỉ chia sẻ), **Toast** (địa chỉ trên máy server).
- Aggregate / invariant / event: không đổi domain của context nào. Invariant kỹ thuật mới: host LAN chỉ được nhận khi chế độ `lan`; nhánh fake không bao giờ bind ngoài loopback; máy server vẫn là socket loopback.
- Port mới hoặc đổi: không có port domain. `Deps` thêm nguồn chế độ mạng (hàm) và `AppAddresses`; `InviteApiDeps` thêm hàm chế độ mạng (D-8).
- ADR: **ADR-0038 (Proposed)** `docs/architecture/adr/0038-lan-access-network-mode.md`. Khi implement xong: ADR-0014 thêm dòng "Bổ sung (032)" trỏ ADR-0038; ADR-0030 mục Hệ quả "032 mở `Host`/bind" trỏ ADR-0038.

## UI (nếu có)
Chờ bước design (nhỏ). Đề xuất của analyst để designer/orchestrator chốt:
- Màn `/admin/invites`: giữ vị trí, component `Notice` và `data-testid="invite-lan-hint"` của 058; chỉ render khi `network === "loopback"`.
- Copy đề xuất: "Link mời hiện là địa chỉ của máy này nên đồng nghiệp chưa mở được. Bật truy cập mạng nội bộ theo hướng dẫn vận hành (mục "Mở truy cập LAN") rồi gửi link."
- LAN bật: không có Notice (không hiện địa chỉ LAN riêng; link đã mang địa chỉ).

## Ngoài phạm vi
- HTTPS / chứng chỉ (dưới đường cắt epic).
- Tự dò tên máy/IP; bind IPv6 (`::`), host IPv6 trong `lan.hosts`.
- CLI hay UI bật/tắt LAN, tự tạo rule firewall.
- Hiện chế độ mạng trên `/status` (Câu hỏi 7).
- Giới hạn admin chỉ đăng nhập từ loopback (Câu hỏi 8).
- Bỏ ngoại lệ probe 029 D-11 (Câu hỏi 3).
- Giới hạn theo dải IP client (IP check, GATE 1 mục 8: để sau).

## Câu hỏi mở
Mỗi câu kèm khuyến nghị mặc định (orchestrator duyệt được theo khuyến nghị).
- [x] **1. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Toast khi bật LAN mở địa chỉ nào?** (a) `localhost` (giữ phiên admin trên laptop, không hỏng khi IP đổi), link mời dùng địa chỉ LAN; hai địa chỉ cùng một nguồn `AppAddresses`. (b) Đọc theo chữ roadmap: một `baseUrl` LAN cho cả hai. **Khuyến nghị: (a).**
- [x] **2. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Dòng nhắc `invite-lan-hint`.** (a) Chỉ hiện khi LAN tắt, copy mới trỏ tới hướng dẫn bật LAN; LAN bật thì không có. (b) Xoá hẳn như roadmap. **Khuyến nghị: (a)** (mặc định vẫn loopback, xoá hẳn thì admin gửi link `localhost` vô dụng). Không relock ở cả hai phương án.
- [x] **3. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Ngoại lệ probe 029 D-11.** (a) Giữ ở 032, bỏ ở story sau khi máy thật đã chạy CLI ≥ 029. (b) Bỏ ngay. **Khuyến nghị: (a)** (chỉ loopback nên LAN không làm rộng; bỏ sai thì deploy tự rollback).
- [x] **4. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Nơi cấu hình.** (a) Khoá `lan { enabled, hosts }` trong `<dataDir>/config.json`. (b) Biến môi trường qua `service.json`. **Khuyến nghị: (a).**
- [x] **5. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Cấu hình LAN sai.** (a) Dừng khởi động `config_invalid` exit 2 như lỗi cấu hình khác. (b) Lùi về loopback + dòng `WARN`. **Khuyến nghị: (a)** (admin biết ngay; (b) làm admin tưởng đã bật).
- [x] **6. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Địa chỉ bind.** (a) Chỉ `127.0.0.1` / `0.0.0.0` theo chế độ. (b) Cho khai IP bind tuỳ ý. **Khuyến nghị: (a)** ((b) làm hỏng probe CLI `service` và toast).
- [x] **7. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Hiện chế độ mạng trên `/status`.** **Khuyến nghị: không ở 032** (log + README đủ; thêm sau nếu cần).
- [x] **8. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Admin đăng nhập từ máy khác qua LAN.** (a) Cho phép (GATE 3: đã có admin thì không kiểm IP), README khuyên quản trị từ laptop. (b) Chỉ cho admin đăng nhập/dùng route `admin` từ socket loopback. **Khuyến nghị: (a) ở 032**; (b) ghi dưới đường cắt (giảm hậu quả lộ mật khẩu admin qua HTTP, nhưng chặn admin thứ hai ở máy khác của 062).
- [x] **9. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Số host tối đa và host đầu tiên cho link.** **Khuyến nghị: tối đa 10; host đầu tiên trong `lan.hosts` là địa chỉ chia sẻ** (admin đặt tên máy trước, IP sau).

## Cần kiểm chứng
- Windows Defender Firewall khi `node.exe` bind `0.0.0.0` lần đầu trong task chạy ẩn (020a): có hiện hộp thoại không, chọn Huỷ/không có quyền admin thì Windows có tự tạo rule chặn cho `node.exe` không. Cách kiểm: AC-17 bước 4–5, `Get-NetFirewallRule | Where-Object DisplayName -like '*node*'`.
- Lệnh rule đề xuất cho README: `New-NetFirewallRule -DisplayName "Bridge Tools 4317" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4317 -Profile Domain -RemoteAddress LocalSubnet` (PowerShell quyền admin), gỡ: `Remove-NetFirewallRule -DisplayName "Bridge Tools 4317"`. Máy đồng nghiệp ở subnet khác (VLAN) thì `LocalSubnet` chặn họ; profile mạng công ty có thể là `Private` thay vì `Domain` (`Get-NetConnectionProfile`). Cách kiểm: AC-17 bước 5.
- Tên máy (NetBIOS/DNS) phân giải được từ máy đồng nghiệp không. Cách kiểm: `ping <tên máy>`, `Resolve-DnsName <tên máy>` trên máy đồng nghiệp (AC-17 bước 5).
- Windows có cho process thứ hai bind `127.0.0.1:4317` khi app đã bind `0.0.0.0:4317` không (libuv trên Windows có dùng `SO_EXCLUSIVEADDRUSE` không). Cách kiểm: AC-17 bước 13; hoặc script Node nhỏ hai `listen` trên Windows.
- Playwright Chromium: `test.use({ launchOptions: { args: ["--host-resolver-rules=MAP bridge-pc 127.0.0.1"] } })` trong một spec có cho trang mở `http://bridge-pc:4317` tới server fake không (e2e-writer thử; không được thì AC-13 làm mức API với header `Host`). Header `Host` qua `request.newContext({ extraHTTPHeaders })` đã chạy được (052 AC đã khoá dùng cách này).
- SharedWorker (052) trên origin HTTP không phải `localhost`: Chrome/Edge cho tạo (SharedWorker không đòi secure context; Cần kiểm chứng trên Edge công ty). Không chạy thì client đã có dự phòng chạy trong tab. Cách kiểm: AC-17 bước 8, DevTools → `edge://inspect/#workers`.

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit, TDD.)
1. **Kernel chế độ mạng** (`apps/app/src/shared/infrastructure/network-mode.ts` + test): `NetworkMode`, `parseLanHosts`/kiểm host (D-1), `bindAddressOf` (D-2), `isAllowedHost` (D-4, dùng lại `hostnameOf` chuyển từ `server/app.ts`), hàm dòng log (D-6). AC-1…AC-5 phần thuần.
2. **Cấu hình:** `app-config.ts` thêm khoá `lan` → `AppConfig.network`, lỗi `config_invalid field=lan…`. AC-1…AC-3.
3. **Server:** `createApp` đọc chế độ mạng từ `Deps` (hàm) cho middleware `Host`; `ALLOWED_HOSTNAMES` thành hằng loopback trong kernel; sửa `app.test.ts`. AC-4.
4. **Composition root:** `AppAddresses` (D-5) thay `baseUrl` ở nhánh thật và fake (toast dùng `local`, `inviteBaseUrl` dùng `share`); nhánh fake giữ chế độ mạng đổi được + route harness `POST /__test__/network` (D-7) + `/reset`. AC-2, AC-16.
5. **Khởi động:** `main.ts`/`main-wiring.ts` bind theo `bindAddressOf` (fake luôn `127.0.0.1`), in dòng `[startup] network=…` và `listening on http://<bind>:<port>`. Test tích hợp socket thật cho probe (AC-7). AC-5, AC-6, AC-7.
6. **Link mời:** `invite-api.ts` trả `network` trong `GET /api/admin/invites`; web `InvitesPage` hiện `invite-lan-hint` theo `network`, copy mới trong `invite-copy.ts`. Fixture `e2e/support/harness.ts` thêm `setNetwork`. AC-12, AC-15 (e2e do e2e-writer viết trước, chạy xanh ở bước này).
7. **Docs:** `docs/operations/README.md` mục "Mở truy cập LAN (032)" (AC-18) + sửa câu "Trước 032 app chỉ nghe loopback…" ở mục Link mời và câu "Luôn mở bằng localhost" (thêm: trên laptop); `docs/spikes/diagnose.md` mục "Kiểm truy cập LAN (032)" (AC-17); `docs/product/tools/translator/README.md` (nếu có nhắc localhost/LAN); `apps/app/src/CLAUDE.md` (bản đồ: `network-mode.ts`, `AppAddresses`); `docs/architecture/testing-harness.md` (`/__test__/network`); ADR-0014/0030 dòng bổ sung, ADR-0038 → Accepted; `docs/domain/ubiquitous-language.md` bỏ chữ draft; roadmap/epic.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 18 AC (8 unit, 8 e2e, 2 thủ công), Cần UI: có (nhỏ, một Notice có điều kiện). Ghi quyết định user 2026-12-09: bỏ điều kiện bảng kiểm gom, mặc định vẫn `127.0.0.1`, bảng kiểm gom là bước khuyến nghị trước khi bật LAN. Đề xuất: cấu hình `lan { enabled, hosts }` trong `config.json`, bind `0.0.0.0` (giữ probe/toast qua loopback), fake luôn loopback, allowlist chính xác, hai địa chỉ (toast `localhost`, link mời LAN), giữ ngoại lệ probe. Không dự kiến relock. 9 câu hỏi mở, đều có khuyến nghị. ADR-0038 Proposed; thêm thuật ngữ draft vào `ubiquitous-language.md`, ghi chú địa chỉ link mời trong `bounded-contexts/identity-access.md` |
| GATE 1 | 2026-12-09 | Orchestrator duyệt theo quyền uỷ campaign share-members: chốt 9 câu hỏi mở theo khuyến nghị — lệch roadmap có lý do: toast giữ `localhost` (cookie theo host), `invite-lan-hint` giữ nhưng chỉ hiện khi loopback (không xoá). Spec → approved |
| 2 Design | 2026-12-09 | Bỏ designer: UI chỉ đổi điều kiện hiện + copy của Notice có sẵn (058) theo mục UI của spec |
| 3 Khoá e2e | 2026-12-09 | 8 test AC-8..AC-15 đỏ đúng lý do (thiếu `/__test__/network`, copy hint mới). Log `from=` ở AC-13 chỉ kiểm bằng unit (harness không đọc log). Orchestrator duyệt GATE 3 theo quyền uỷ, `pnpm e2e:lock` |
| 4 Implement | 2026-12-09 | 7 bước kế hoạch xong. Lệch nhỏ: `main.ts` hạ chữ thường header `Host` (`server/host-header.ts`) vì `@hono/node-server` 1.19 trả 400 cho `Host` chữ hoa có cổng (e2e AC-9 `BRIDGE-PC:4317`). AC-13 chạy UI với `--host-resolver-rules` được. AC-17 (bảng kiểm Windows) chưa chạy: việc của user khi bật LAN |
| 4 Implement | 2026-12-09 | Một lượt implementer (6cc838d…01c8448). Thêm ngoài kế hoạch: `server/host-header.ts` hạ chữ thường Host (né 400 của @hono/node-server với `BRIDGE-PC:4317`). AC-13 chạy trên UI nhờ `--host-resolver-rules`, không relock |
| 5 Verify | 2026-12-09 | `pnpm verify` xanh: 2670 unit, lock OK (31), 282 e2e |
| 6 Review | 2026-12-09 | Reviewer APPROVE (thử socket thô: Host hoa/hậu tố/rỗng/HTTP 1.0/absolute-form đều an toàn). Sửa should-fix (test AC-7 không mount harness khi bind 0.0.0.0) + nit Host gộp, IPv4 số 0 đầu, chú thích, ADR (f605723) |
| 7 Đóng | 2026-12-09 | `pnpm verify` xanh: 2673 unit, lock OK, 282 e2e. Orchestrator xác nhận spec done + ADR-0038 Accepted (implementer đặt sớm, giữ sau review). Ảnh màn Link mời hai chế độ đã gửi user. AC-17 (bảng kiểm Windows) user bỏ điều kiện, để khuyến nghị trong README |
