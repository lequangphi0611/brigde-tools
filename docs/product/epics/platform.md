# Epic: Nền tảng Bridge Tools (platform)

Trạng thái: approved (replan 2026-12-09)
Ngày: 2026-12-05 (replan 2026-12-08, 2026-12-09)
Loại: epic trong app Bridge Tools đã có (không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-05 | Bước 0 / GATE 0: (1) Triển khai **một server do admin chạy**, đồng nghiệp trỏ tới qua mạng nội bộ; nội dung issue được phép đưa lên vì là nội bộ công ty (lời user). (2) GH Translator **giữ `claude -p` của admin** trên server; member chỉ xem kết quả dịch (không Dịch ngay, không thao tác hàng đợi…). Migrate translator sang Claude SDK "ai dùng key nấy" để sau, không gấp. (3) Proxy LLM là **LiteLLM** (nhiều nhà cung cấp); AI core dùng chung phải đi qua đó bằng key của người dùng + base URL proxy, admin đặt URL mặc định. (4) Refactor CLAUDE.md + chia folder theo tool = **story 028**, story đầu tiên của epic, làm thẳng. (5) Thứ tự định hướng: 028 → AI core → (prompt-coach, roadmap riêng, phụ thuộc AI core, không phụ thuộc auth) → auth / quyền theo tool / IP check → chatbot cuối | user |
| 2026-12-05 | GATE 1: (1) **Đổi thứ tự:** 028 → auth + quyền theo tool + member xem translator → AI core (LiteLLM, virtual key) → prompt-coach (roadmap riêng) → chatbot (rất xa, chỉ khi có nhiều tool; mốc "để sau", coi như ngoài epic). Lý do: prompt-coach còn phải kiểm chứng, view chung translator có giá trị ngay. (2) Member chỉ xem **các board admin chỉ định cho từng người** (quyền theo project, không chỉ theo tool). (3) **Chưa cần** chưa đọc riêng từng người: member mở trang không được đổi trạng thái đọc của admin; chuông và nút đọc chỉ hiện với admin. (4) Member không có `claude -p`: chỉ xem bản dịch; không Dịch ngay, không thao tác hàng đợi, không thêm project. (5) LLM của công ty qua LiteLLM, **virtual key** do LiteLLM công ty cấp; admin chỉ đặt URL proxy mặc định, **không vận hành LiteLLM**. (6) **Server = laptop Windows của user**, chạy nền khi máy bật (020a); member chỉ vào được khi laptop bật — ràng buộc đã chấp nhận. (7) Lưu prompt thô có code trên server: được phép. (8) IP check: tuỳ chọn, để sau trong epic, không chặn. (9) Chưa trả lời: HTTP hay HTTPS trong LAN, quyền mở firewall → đưa vào phương án như rủi ro/spike. (10) 028 được tách 028a/028b nếu cần | user |
| 2026-12-05 | GATE 2: (1) **Hướng A** (mỏng toàn tuyến, quản trị bằng CLI trước, UI quản trị sau). (2) **Chỉ HTTP**, kể cả khi AI core nhận virtual key — **rủi ro đã chấp nhận**: mật khẩu, cookie phiên, virtual key đi dạng rõ trong LAN; HTTPS thành story tuỳ chọn dưới đường cắt; giữ biện pháp không cần HTTPS (virtual key có giới hạn ở LiteLLM, không hiện lại key sau khi lưu, thu hồi phiên). (3) **Không spike firewall riêng**: máy nội bộ chung LAN đã chia sẻ được với nhau (lời user); thành bước kiểm trong bảng kiểm Windows của story mở LAN (bind ra LAN, máy khác mở được, ghi lệnh firewall nếu cần); fail thì replan. (4) Chatbot ngoài epic / dưới đường cắt. (5) Đánh số: 028a, 028b, 029–035; 036 trở đi dành cho prompt-coach | user |
| 2026-12-05 | Bổ sung cho AI core (035): ô nhập virtual key kiểu password; sau khi lưu chỉ hiện dạng che (vd. `sk-…abcd`) + nút Thay / Xoá, API không trả key về client; mã hoá khi lưu (vd. AES-GCM qua `node:crypto`), khoá chủ ngoài `app.db` và ngoài `backups\`; key không xuất hiện trong log, `/status`, thông báo lỗi. Giới hạn ghi rõ: server phải giải mã để gọi LiteLLM nên người kiểm soát máy chủ (admin) về kỹ thuật vẫn lấy được key — "không ai thấy" = không ai thấy qua UI, DB, backup, log; mã hoá khi lưu không thay HTTPS lúc truyền (rủi ro HTTP vẫn còn) | user |
| 2026-12-05 | GATE 3: duyệt lộ trình. Sửa 029: **bỏ "loopback = admin không cần đăng nhập"**; thay bằng **onboarding admin lần đầu** — app chưa có admin thì UI mở màn tạo admin (username + mật khẩu), chỉ cho phép từ chính máy server (kiểm theo địa chỉ socket loopback, không theo header); máy khác vào lúc đó bị từ chối. Từ khi đã có admin: không kiểm IP, admin đăng nhập từ máy nào cũng được bằng username + mật khẩu (kể cả trên laptop). Quên mật khẩu admin → CLI 030 trên máy server. 035 thêm: mất khoá chủ → key đánh dấu "cần nhập lại", không lỗi app. Thêm dưới đường cắt: dịch song song theo số key (pool worker), member tự onboarding project. Story ưu tiên trước epic (048–051) ghi trong `docs/product/roadmap.md` | user |
| 2026-12-05 | GATE 3 (bổ sung): user xác nhận máy nội bộ chung LAN mở được nhau → giữ 032 ở vị trí cũ. **Quên mật khẩu luôn có lối khôi phục, kể cả admin.** User gợi ý "nhờ một người trong app xác nhận"; orchestrator khuyến nghị và ghi theo biến thể an toàn hơn: (1) member quên → admin đặt lại (CLI 030 / UI 033), mật khẩu tạm một lần, **buộc đổi ở lần đăng nhập kế tiếp**; (2) admin quên → **một admin khác** đặt lại (cho phép ≥ 2 admin, khuyến nghị luôn có 2), hoặc CLI trên máy server — lối cuối luôn có, vì ai nắm máy server là gốc tin cậy; (3) **không** cho member xác nhận để khôi phục admin (một member bị lừa hoặc thông đồng là chiếm được admin; app không có kênh thứ hai như email/SMS). Mọi lần đặt lại thu hồi phiên cũ và ghi log `[auth]`. Kéo "tự đổi mật khẩu" từ dưới đường cắt vào 029. Câu hỏi để analyst 029/033 hỏi lại user: có cần member xác nhận lẫn nhau cho member (không cho admin) không — khuyến nghị không | user + orchestrator |
| 2026-12-07 | Thêm 052 (user): chuyển cập nhật UI từ poll 3 giây (`usePolledQuery`) sang **SSE đẩy tín hiệu thay đổi + SharedWorker** (một kết nối cho mọi tab, tránh giới hạn 6 kết nối/host của HTTP/1.1), poll chậm làm dự phòng; làm trước 032 để ngày mở LAN server không bị poll dồn | user |
| 2026-12-08 | GATE 4 (replan, user theo mọi khuyến nghị của strategist): (1) **Đổi Hướng A:** UI quản trị lên đường găng M2; CLI chỉ còn khôi phục (060). (2) **Link mời** (058): admin tạo trên khu **Quản trị** (mục trên sidebar ngang translator, chỉ admin thấy, tool hệ thống trong registry — không cấp được qua link), chọn tool + project, **dùng nhiều lần, không giới hạn số người**, hạn dùng tuỳ chọn (**mặc định 7 ngày**, có "không hạn"), **dừng mời** → không tạo tài khoản được bằng link đó nữa; link **không sửa được** sau khi tạo, **không bao giờ cấp admin**. (3) **Quyền trên link là mẫu** chép vào tài khoản lúc tạo; dừng/hết hạn link không ảnh hưởng người đã vào; admin sửa quyền từng member ở màn Thành viên (033). (4) Tạo tài khoản qua link (059): **username đăng nhập = username GitHub**, tự khai (kiểm định dạng, trùng, tồn tại nếu kiểm chứng được), **không dùng để phân quyền**, admin sửa được; xác minh thật (OAuth GHES) để sau. (5) **Chấp nhận mật khẩu member tự đặt qua HTTP** (thay biện pháp "admin sinh ngẫu nhiên" của GATE 2), có cảnh báo không dùng mật khẩu công ty trên form + độ dài tối thiểu. (6) "Admin duyệt trước khi tài khoản qua link dùng được" để dưới đường cắt. (7) 033 thành màn Thành viên, không còn cắt được, làm trước 032; cơ chế đặt lại mật khẩu (mật khẩu tạm + buộc đổi) chuyển từ 029 sang 060. (8) Bỏ phụ thuộc 053 → 032 của epic issue-split-view | user |
| 2026-12-09 | Replan sau 029/030/058/059/060: (1) Hàng đợi, Tình trạng = vận hành, chỉ admin, khoá ở server (`adminOnly`), giữ probe loopback; tách thành 061 (S) trước 031. (2) Mô hình hai lớp ghi dưới đường cắt: bản dịch chung theo board, job riêng theo người yêu cầu/chủ key, admin thấy mọi job; key của job poll để mở. (3) 035: trạng thái key của member ở trang Tài khoản; `/status` chỉ admin vĩnh viễn. (4) Điều kiện của 032: bảng kiểm Windows của 029, 030, 058, 059, 060 đã chạy gom và qua trước khi mở LAN | user |

## 1. Vấn đề

Hôm nay Bridge Tools là app **một người, một máy**: bind `127.0.0.1` (`apps/app/src/main.ts:36`), không auth, kiểm `Host` chỉ cho loopback (ADR-0014), toast và chạy nền theo phiên đăng nhập Windows của chính người đó (ADR-0026). Vision ghi "Chia sẻ chỉ xem + đăng nhập" là Giai đoạn 2 (`docs/product/tools/translator/vision.md`, dòng "Truy cập UI").

User muốn biến nó thành **nền tảng cho nhiều tool, nhiều người** trong công ty. Bốn chỗ đau cụ thể:

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| P1 | `CLAUDE.md` gốc là một đoạn trạng thái dài (mọi story 001→027 dồn trong một câu), backend để mọi context của translator ngang hàng với thứ dùng chung (`contexts/{tracking,translation,notification,operations}` gốc của `apps/app/src`, trước 028b), docs (`docs/features`, `docs/domain`, `docs/product/roadmap.md`) không chia theo tool. Thêm tool thứ hai thì agent không biết đọc gì, đặt file ở đâu | User (PO) + các agent trong workflow | Web đã chia theo tool (`apps/app/web/src/tools/translator`, ADR-0017); phần còn lại dựa vào agent đọc hết |
| P2 | Tool tiếp theo (prompt-coach) và chatbot cần gọi LLM nhưng chỉ có runner `claude -p` (ADR-0003) gắn với tài khoản Claude của người chạy máy, một nhà cung cấp, không có khái niệm "key của ai" | User + đồng nghiệp muốn dùng tool AI | Chưa có; translator dùng `claude -p` của chính user |
| P3 | Đồng nghiệp muốn đọc bản dịch issue nhưng app chỉ mở được trên máy của user | Đồng nghiệp trong dự án Nhật | (Giả định) gửi link GitHub, tự dịch, hoặc hỏi user |
| P4 | Không có cách cấp/thu hồi quyền dùng từng tool cho từng người | User (admin) | Chưa cần vì chưa chia sẻ |

## 2. Người dùng

- **Admin** (chính user): chạy server, sở hữu `gh` (GHES) và `claude -p` trên server, cài URL proxy LiteLLM mặc định, cấp tài khoản và quyền theo tool. Có sẵn từ đầu.
- **Member**: đồng nghiệp trong công ty, mở app qua mạng nội bộ. Với GH Translator: **chỉ xem**. Với tool AI (prompt-coach, chatbot): dùng được nếu tự cung cấp key (và URL proxy nếu khác mặc định).
- **Agent trong workflow** (`analyst`, `implementer`…): "người dùng" của P1, đọc `CLAUDE.md` để biết vào đâu.

Số lượng member, phòng ban, dự án nào: **chưa có dữ liệu** (xem Câu hỏi mở).

## 3. Mục tiêu đo được

| Khối | Tín hiệu quan sát được khi dùng thật |
|---|---|
| 028 Refactor | Một phiên mới được giao "sửa X trong GH Translator" chỉ cần đọc `CLAUDE.md` gốc → hướng dẫn của tool translator để biết thư mục code, docs nghiệp vụ, e2e của nó; mọi file story sửa nằm trong thư mục của tool đó hoặc `shared/` có lý do. `CLAUDE.md` gốc không còn mục "trạng thái hiện tại" liệt kê story. `pnpm verify` xanh, không đổi hành vi (e2e đã khoá không đổi nội dung) |
| AI core | Một tool (prompt-coach) gọi được LLM qua LiteLLM bằng key của người đang dùng; đổi model/nhà cung cấp = đổi cấu hình, không sửa code tool; key **không** xuất hiện trong log, response API, `app.db` dạng rõ, bản sao lưu `backups\` ở dạng rõ; mỗi lần gọi có một dòng log trạng thái không chứa nội dung (như mẫu `[translate]`) |
| Auth + quyền | Member đăng nhập từ máy khác trong LAN, sidebar chỉ hiện tool được cấp; gọi route `access: "write"` của translator → bị từ chối; gọi `GET /api/queue`, `/api/status` bằng phiên member → bị từ chối; admin thu hồi quyền → lần request kế tiếp bị chặn; member mở trang issue **không** làm đổi trạng thái chưa đọc của admin |
| Chatbot | Member hỏi "làm sao lọc issue đã đóng" và nhận câu trả lời đúng với app hiện tại, dẫn tới đúng màn hình (tiêu chí chất lượng cụ thể để discovery riêng khi tới lượt) |

## 4. Phạm vi

| Hạng mục | Trong epic | Để sau (Giai đoạn 2) | Ngoài phạm vi |
|---|---|---|---|
| Cấu trúc repo | 028: `CLAUDE.md` gốc chỉ điều hướng; hướng dẫn + docs nghiệp vụ + code backend theo tool; phần shared (shell, auth, AI core) tách rõ | Tách thành package riêng mỗi tool | Đổi tên/di chuyển `packages/core-translate` (dùng chung với tool dịch chat bên ngoài) |
| AI core | Port gọi LLM dùng chung (một lần gọi, có huỷ, có timeout), adapter LiteLLM, cấu hình URL proxy mặc định của admin + URL riêng của người dùng, lưu key người dùng đã mã hoá, log trạng thái không nội dung | Streaming nếu tool cần; hạn mức/chi phí theo người (LiteLLM có sẵn tính năng này, xem 6.3) | Tự host model; gọi thẳng nhà cung cấp không qua LiteLLM |
| GH Translator | Giữ `claude -p` của admin; member chỉ xem | Migrate sang AI core, ai dùng key nấy (user chốt "để sau") | Member tự chạy `claude -p` |
| Ẩn/chặn với member (GATE 1) | Chuông, nút đọc/chưa đọc, tự đánh dấu đã đọc khi mở trang (chỉ admin), Dịch ngay, mở issue bằng URL / Tải nội dung (gọi `gh`), `/queue`, `/status` (vận hành, chặn ở server bằng `adminOnly`, không chỉ ẩn), wizard thêm project, `/onboarding` | Chưa đọc riêng từng người | |
| Tài khoản | Admin có sẵn (onboarding lần đầu); admin tạo **link mời** (tool + project, hạn dùng tuỳ chọn, dừng được); member tự tạo tài khoản qua link với **username GitHub** + mật khẩu tự đặt; tự đổi mật khẩu; admin sửa quyền, khoá, đặt lại mật khẩu (replan 2026-12-08) | Xác minh username GitHub thật (OAuth GHES); admin duyệt tài khoản qua link; SSO công ty nếu có | Tự đăng ký **không có link mời**; quên mật khẩu qua email |
| Quyền | Theo tool (được dùng / không), trong tool theo route `{ tool, access }` đã có (ADR-0017); translator: member = read, **chỉ các board admin chỉ định cho từng người** (GATE 1); quyền chép từ link mời lúc tạo tài khoản, admin sửa từng người; vai trò admin không cấp qua link (GATE 4) | | Vai trò tuỳ biến, nhóm, phân quyền chi tiết theo issue |
| Mạng | Bind ra LAN, mở rộng allowlist `Host` **cùng lúc** với auth (ADR-0014); server = laptop Windows của admin, chỉ sẵn sàng khi máy bật (GATE 1) | HTTPS nội bộ nếu phương án chọn để sau (mục 9) | Truy cập từ Internet; máy chủ luôn bật |
| IP check | | Tuỳ chọn, mốc cuối của epic, không chặn (GATE 1) | |
| Chatbot | | Rất xa, chỉ khi có nhiều tool (GATE 1) — coi như ngoài epic | |
| prompt-coach | **Không** thiết kế ở đây; epic chỉ cung cấp AI core | | |

**028 (một dòng):** Viết lại `CLAUDE.md` gốc thành bản điều hướng, thêm hướng dẫn riêng của tool translator, chuyển code backend + docs nghiệp vụ của translator vào cấu trúc theo tool, tách rõ shared, không đổi hành vi. **Lý do làm trước:** mọi story sau (AI core, auth, prompt-coach) phải đặt file theo cấu trúc mới; làm sau thì phải dời file hai lần và đụng import của nhiều nhánh song song.

## 5. Ràng buộc

**Kỹ thuật**
- Server là **Windows**, chạy nền bằng Task Scheduler trigger lúc admin đăng nhập, `Interactive` (ADR-0026, `docs/architecture/adr/0026-*`): server **chỉ sống khi admin đăng nhập**; ADR-0026 đã loại phương án chạy khi không đăng nhập (S4U: session 0, toast không hiện, không có thông tin xác thực mạng).
- `claude -p` luôn qua `runClaudeCli` (ADR-0003); không gọi AI thật trong test; hệ ngoài mới → port + fake trong `test-harness/` trước (`CLAUDE.md`).
- `packages/core-translate` không import `apps/` (`CLAUDE.md`, `docs/domain/context-map.md`).
- Kiểm `Host` allowlist là hằng số một chỗ; chỉ mở rộng cùng lúc với auth (ADR-0014).
- Mỗi route API đã khai báo `{ tool, access: "read" | "write" }` (ADR-0017, `apps/app/src/server/api-route.ts`) → middleware authz đọc metadata này, không đổi URL. Đây là chỗ đã chuẩn bị sẵn cho epic.
- `e2e/specs.lock.json` khoá theo **đường dẫn file** (`"e2e/specs/006b-read-state.spec.ts": "<sha>"`): 028 di chuyển spec sang thư mục theo tool = đổi lock → cần user duyệt re-lock. Giữ nguyên `e2e/specs/` thì không.
- Sao lưu `app.db` khi deploy (ADR-0027) → mọi bí mật trong DB đi theo bản sao lưu.

**Dữ liệu**
- Nội dung issue công ty được phép đưa lên server nội bộ cho đồng nghiệp xem (lời user, 2026-12-05). Ràng buộc "không mang dữ liệu công ty ra ngoài" (M0) vẫn áp dụng cho truy vấn web và cho LLM ngoài LiteLLM.
- Prompt gửi qua LiteLLM đi tới nhà cung cấp nào là chính sách của LiteLLM/admin — app không kiểm soát (xem giả định G7).

**Quan hệ với cái đã có**
- Dùng lại: shell + tool registry + `ToolDefinition` (lọc sidebar theo quyền là chỗ ADR-0017 ghi "sau này"), metadata `{ tool, access }`, `SettingStore` cho URL proxy mặc định, `contexts/operations` cho kiểm môi trường (thêm kiểm LiteLLM), log tee + xoay vòng (009).
- Chạm: Tracking read state (`Issue.unreadSince`, `POST /api/issues/:id/read` là `access: write`, `apps/app/src/server/api-route.test.ts:62`) đang là **một trạng thái chung** cho cả app; `Bell`, Inbox, `/status`, `/queue`, wizard project.
- Context mới đề xuất (tên là đề xuất thuật ngữ, chưa thêm vào `ubiquitous-language.md`): **Identity/Access** (tài khoản, phiên, quyền theo tool), **AI** (cấu hình proxy, key người dùng, port gọi LLM). AI core nên là package dùng chung (như `core-translate`) hay context trong app: để chế độ `options` quyết.

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện (có nguồn)

| # | Dữ kiện | Nguồn |
|---|---|---|
| D1 | Server bind `127.0.0.1` | `apps/app/src/main.ts:36` |
| D2 | Kiểm `Host` chỉ cho `localhost`/`127.0.0.1`/`[::1]`; mở tên máy/IP LAN → 403; mở allowlist cùng lúc với auth | ADR-0014 |
| D3 | Web đã chia `tools/translator/features/*`; mỗi route API có `{ tool, access }`; định hướng member chỉ xem, chỉ project được chọn | ADR-0017, `apps/app/web/src/tools/translator/` |
| D4 | Backend chưa chia theo tool: 4 context của translator nằm thẳng dưới `contexts/` gốc của `apps/app/src` (trước 028b) | cấu trúc repo |
| D5 | Đánh dấu đã đọc là route write `POST /api/issues/:id/read`; mở trang issue là đã đọc; read state thuộc Tracking, theo issue (không theo người) | `apps/app/src/server/api-route.test.ts:62`, `ubiquitous-language.md` ("Chưa đọc") |
| D6 | Task chạy nền chỉ khi admin đăng nhập, `Interactive`; HTTP probe tới `127.0.0.1:<port>` | ADR-0026 |
| D7 | Deploy sao lưu `app.db` vào `<dataDir>\backups`, giữ 3 bản | ADR-0027 |
| D8 | e2e lock khoá theo đường dẫn file spec | `e2e/specs.lock.json` |
| D9 | Claude Code dùng được LiteLLM qua `ANTHROPIC_BASE_URL`; LiteLLM phục vụ định dạng Anthropic Messages ở `/v1/messages`; Anthropic không bảo trợ/kiểm định LiteLLM | [LiteLLM: Claude Code](https://docs.litellm.ai/docs/proxy/client_setup/claude_code), [Claude Code: LLM gateway](https://code.claude.com/docs/en/llm-gateway) |
| D10 | Virtual key của LiteLLM cần PostgreSQL; tài liệu không thống nhất cách truyền key (`ANTHROPIC_AUTH_TOKEN` hay header `x-litellm-api-key`) | [LiteLLM BYOK](https://docs.litellm.ai/docs/tutorials/claude_code_byok), [LiteLLM Claude Code Max](https://docs.litellm.ai/docs/tutorials/claude_code_max_subscription) |
| D11 | Số story lớn nhất hiện có: 027 → 028 là story kế | `docs/product/roadmap.md` |

### 6.2 Giả định (mức rủi ro, cách kiểm)

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| G1 | **`gh` của admin → member thấy mọi issue trên mọi board admin theo dõi**, kể cả repo member không có quyền trên GHES. Chấp nhận được vì "nội bộ" | **Cao** (lộ issue của repo bị giới hạn quyền trong chính công ty) | Hỏi user (Câu hỏi 4): có repo/project nhạy cảm không; nếu có → phạm vi project cho member |
| G2 | Key người dùng lưu trên server được mã hoá đủ an toàn | **Cao** | Spike: chọn cách mã hoá (khoá chủ ngoài `app.db` và ngoài `backups\`, hoặc DPAPI của Windows — Node không có sẵn DPAPI, phải qua PowerShell hoặc module native: Cần kiểm chứng). Giảm rủi ro mạnh nhất: key là **virtual key LiteLLM** (thu hồi được, có hạn mức) thay vì key gốc của nhà cung cấp (Câu hỏi 2) |
| G3 | LiteLLM của công ty phục vụ một giao thức đủ cho mọi tool (Anthropic `/v1/messages` hoặc OpenAI-compatible `/chat/completions`) với mọi nhà cung cấp đã cấu hình | **Cao** (chọn sai giao thức = viết lại adapter) | Spike M0: gọi thử cả hai endpoint trên proxy thật bằng một virtual key, ghi phiên bản LiteLLM, cách truyền key (D10), model list |
| G4 | Server Windows phục vụ được LAN: bind ra ngoài loopback, Windows Firewall cho inbound, máy có địa chỉ/ tên ổn định | **Cao** (máy công ty có thể không có quyền local admin để mở firewall; chính sách IT) | Spike trên máy thật: bind + rule firewall + mở từ máy đồng nghiệp; hỏi user (Câu hỏi 5) |
| G5 | Server sẵn sàng đủ khi đồng nghiệp cần (admin đăng nhập, máy không ngủ) | **Cao** nếu chạy trên laptop của admin (D6) | Hỏi user (Câu hỏi 5); dùng thật một tuần, đếm lần member không vào được |
| G6 | HTTP thường trong LAN chấp nhận được cho mật khẩu và key | **Cao** (mật khẩu, phiên, key đi dạng rõ trong mạng) | Hỏi user/IT (Câu hỏi 3): có CA nội bộ / chứng chỉ không |
| G7 | Prompt của member gửi qua LiteLLM tới nhà cung cấp nào là trách nhiệm cấu hình LiteLLM, không phải app | Thấp | Ghi rõ trong README vận hành |
| G8 | IP check có ý nghĩa trong mạng nội bộ | Thấp (giá trị thấp, không phải rủi ro hỏng) | Trong LAN không NAT, server thấy IP thật của máy; nhưng DHCP đổi IP, VPN gom về dải IP chung, reverse proxy/NAT che IP → allowlist từng IP dễ vỡ. Hỏi user về VPN/DHCP; đề xuất để sau |
| G9 | Dùng `claude -p` (tài khoản Claude của admin) để phục vụ bản dịch cho đồng nghiệp xem không vi phạm điều khoản gói Claude/chính sách công ty | Trung bình | Cần kiểm chứng: điều khoản của gói đang dùng và chính sách nội bộ (user/IT); không tự kết luận |
| G10 | 028 làm được không đổi hành vi, một lượt `/feature` | Trung bình (di chuyển nhiều file, đụng mọi import; nếu dời cả e2e thì phải re-lock) | Ước lượng ở `options`; có thể tách 028a docs/CLAUDE.md, 028b dời code |
| G11 | prompt-coach cần AI core "theo người dùng" ngay từ bản đầu | Trung bình | Phụ thuộc Câu hỏi 1 |

### 6.3 Cần kiểm chứng (kiến thức chung, chưa xác nhận trên môi trường thật)

- LiteLLM "unified endpoint" chuyển định dạng Anthropic Messages sang nhà cung cấp không phải Anthropic tới đâu (tool use, system prompt, giới hạn token) — kiểm bằng spike G3.
- LiteLLM có quản lý user, virtual key, budget, SSO cho chính nó; có dùng lại được để app không phải giữ key không (vd. admin cấp virtual key cho member trên LiteLLM, member dán vào app) — kiểm khi biết LiteLLM do ai vận hành.
- SDK nào: `@anthropic-ai/sdk` (đặt `baseURL`) nói `/v1/messages`; SDK OpenAI nói `/chat/completions`; Claude Agent SDK chạy Claude Code bên dưới (nặng, có tool, giống `claude -p`). "Claude SDK" user nói là cái nào → hỏi ở `options`, khuyến nghị sơ bộ: SDK gọi API thuần, không dùng Agent SDK cho tool web (không cần tool/shell, khớp tinh thần `--tools ""` của ADR-0003). **(replan 2026-12-09) Đã bị thay:** user chọn Claude Agent SDK, xem [epic claude-sdk-migration](claude-sdk-migration.md).
- Đọc IP client sau reverse proxy (nếu sau này đặt trước app) cần tin `X-Forwarded-For` có kiểm soát.

## 7. Phản biện

1. **"prompt-coach trước auth" mâu thuẫn với "ai dùng key nấy".** Không có tài khoản thì không biết key thuộc ai. Ba cách:
   - (a) Kéo auth đầy đủ lên trước prompt-coach — đúng nhưng chậm giá trị của prompt-coach, và auth kéo theo LAN/TLS/firewall (G4–G6), toàn rủi ro cao.
   - (b) **Khuyến nghị:** AI core đi kèm **mô hình tài khoản tối thiểu không có đăng nhập**: bảng tài khoản với một admin hạt giống, key và URL proxy gắn theo ID tài khoản. Trước auth, mọi request localhost được coi là admin (đúng như hiện nay: chỉ admin mở được app, D1/D2). Auth sau này chỉ thêm đăng nhập + phiên + gán request vào tài khoản, không đổi lược đồ key. prompt-coach ra trước auth nhưng **chỉ admin dùng** cho tới khi auth xong.
   - (c) Key cấp server (một key chung) — đơn giản nhất, nhưng trái quyết định 3 ("key của user") và phải đổi lại khi có auth.
   → Không cần kéo auth đầy đủ lên; chỉ cần kéo **lược đồ tài khoản** lên cùng AI core. Cần user xác nhận prompt-coach bản đầu chỉ admin dùng (Câu hỏi 1).
2. **Read state đang là của chung.** Hôm nay mở trang issue = đánh dấu đã đọc (D5). Member chỉ xem mà mở trang thì hoặc bị chặn (route write) và UI báo lỗi, hoặc làm mất "chưa đọc" của admin. Auth phải kèm quyết định: read state theo tài khoản, hay member không có read state. Đây là việc ẩn, dễ bị bỏ sót khi ước lượng auth.
3. **Toast và chuông chỉ cho admin.** Member không nhận toast (toast là PowerShell trên máy server). Giá trị cho member chỉ là "vào xem được". Nếu vấn đề P3 thật ra là "đồng nghiệp muốn được báo", epic này không giải.
4. **Hướng đơn giản hơn cho P3:** nếu chỉ một vài đồng nghiệp cần đọc bản dịch, có thể chưa cần auth: (i) mỗi người tự chạy Bridge Tools (đã có 020a/020b, nhưng cần `claude -p` + `gh` riêng — trái quyết định 2), hoặc (ii) xuất/chia sẻ bản dịch theo cách khác. User đã chốt mô hình server, nên chỉ ghi lại để đối chiếu khi số member rất nhỏ.
5. **Server trên Windows laptop là nút thắt sẵn sàng** (D6, G5). Nếu đồng nghiệp phụ thuộc vào app, app tắt mỗi khi admin đăng xuất / gập máy. Trước khi làm auth nên chốt máy chạy.
6. **IP check gần như không thêm an toàn khi đã có tài khoản**, lại dễ khoá nhầm người (DHCP/VPN). Đề xuất để sau hoặc chỉ allowlist dải mạng ở mức cấu hình.
7. **Chatbot có thể quá to so với giá trị.** Một trang hướng dẫn tĩnh + README có thể trả lời phần lớn câu "làm sao…". Chatbot cũng cần nguồn tri thức luôn đúng với app (docs trong repo có thể chứa chi tiết nội bộ) và mỗi câu hỏi tốn key của người hỏi. Giữ ưu tiên cuối, discovery riêng; cân nhắc "trang hướng dẫn" trước.
8. **028 dễ phình.** Dời code backend + docs + e2e + viết hướng dẫn trong một story là L. Không dời `e2e/specs/` (tránh re-lock) và tách docs/CLAUDE.md khỏi dời code là cách giữ cỡ M.
9. **Không trùng thứ đã có, không mâu thuẫn vision** — vision đã có "Nhiều tool chung một app" và "Chia sẻ chỉ xem + đăng nhập" ở Giai đoạn 2; epic này là hiện thực hoá. Phần mới so với vision là AI core qua LiteLLM và key theo người; vision cần cập nhật khi epic được duyệt (orchestrator làm).

## 8. Câu hỏi mở (câu chặn quyết định trước)

> Kết quả GATE 1 (2026-12-05): Câu 1 → không còn áp dụng (auth lên trước AI core; phản biện 7.1 hết hiệu lực, AI core gắn key vào tài khoản đã có). Câu 2 → virtual key của LiteLLM công ty, admin không vận hành LiteLLM (G2 giảm, G3 vẫn cần spike trên proxy công ty). Câu 4 → board chỉ định từng member, chưa đọc không riêng (G1 được xử lý bằng quyền theo board). Câu 5 → laptop của user, chấp nhận chỉ sẵn sàng khi máy bật (G5 chấp nhận); quyền firewall **chưa trả lời**. Câu 6 → IP check để sau; chatbot rất xa. **Còn mở:** Câu 3 (HTTP/HTTPS) và phần firewall của Câu 5 → xử lý ở mục 9 như spike.

1. **(Chặn thứ tự AI core / prompt-coach)** Trước khi có đăng nhập, prompt-coach chỉ admin dùng (localhost), key gắn vào tài khoản admin hạt giống? *Khuyến nghị: có — AI core kèm lược đồ tài khoản tối thiểu, không kéo auth lên.* Nếu muốn đồng nghiệp dùng prompt-coach ngay bản đầu thì auth phải lên trước prompt-coach.
2. **(Chặn thiết kế lưu key)** "Key của user" là gì: **virtual key do LiteLLM cấp** hay key gốc của nhà cung cấp (Anthropic/OpenAI…)? LiteLLM đã có sẵn trong công ty (ai vận hành, phiên bản) hay admin phải tự dựng (cần PostgreSQL cho virtual key)? *Khuyến nghị: chỉ nhận virtual key LiteLLM — thu hồi/hạn mức ở proxy, lộ key ít hại hơn.*
3. **(Chặn auth)** Truy cập qua LAN dùng HTTP thường hay phải HTTPS? Công ty có CA nội bộ / chứng chỉ cho máy không? *Khuyến nghị: không nhận mật khẩu và key từ máy khác qua HTTP thường; nếu chưa có chứng chỉ thì spike HTTPS trước story auth.*
4. **(Chặn phạm vi quyền translator)** Member xem **mọi** project admin theo dõi, hay chỉ project admin chọn cho từng người? Có repo/board nào bị giới hạn quyền trên GHES không? Member có cần trạng thái chưa đọc riêng không? *Khuyến nghị: bản đầu mọi project nếu không có board nhạy cảm; read state theo tài khoản (mở trang của member không đổi "chưa đọc" của admin).*
5. **(Chặn mốc LAN)** Server chạy trên máy nào: laptop Windows của admin (chỉ sống khi admin đăng nhập, cần quyền mở firewall inbound) hay một máy luôn bật? Bạn có quyền local admin / IT cho phép mở cổng không? *Khuyến nghị: trả lời trước khi lập mốc auth; nếu laptop thì chấp nhận "chỉ sẵn sàng trong giờ admin làm việc" là điều kiện rõ ràng.*
6. **(Không chặn)** IP check: để sau hay làm cùng auth? Mạng có VPN / DHCP không? Và chatbot: có cần thật, hay một trang hướng dẫn tĩnh là đủ trước? *Khuyến nghị: IP check để sau (allowlist dải mạng nếu cần); chatbot giữ cuối, cân nhắc trang hướng dẫn trước.*

## 9. Phương án (chế độ `options`, sau GATE 1)

### 9.1 Điểm chung của mọi hướng (không phải lựa chọn)

- **M0 spike LAN trước khi viết auth:** trên laptop thật: (a) bind ra địa chỉ LAN và mở từ máy đồng nghiệp; (b) Windows Firewall có cho tạo rule inbound không (thường cần quyền admin cục bộ; laptop công ty có thể bị IT khoá bằng chính sách) — Cần kiểm chứng; (c) máy có tên/IP ổn định không (DHCP); (d) công ty có CA nội bộ / cấp được chứng chỉ cho máy không. Đầu ra: một trang ghi kết quả + quyết định HTTP/HTTPS. **Nếu (b) thất bại thì cả nhánh chia sẻ dừng** (chỉ còn 028 và AI core cho admin), nên spike phải trước mọi story auth.
- **028 tách đôi:** 028a — `CLAUDE.md` gốc chỉ điều hướng + hướng dẫn riêng của tool translator + docs nghiệp vụ theo tool, định nghĩa cấu trúc đích (S). 028b — dời code backend của translator vào cấu trúc theo tool, tách rõ shared, cập nhật đường dẫn trong 028a; giữ nguyên `e2e/specs/` để không phải khoá lại (M). Lý do tách: dời code đụng mọi import, gộp với viết docs thành L.
- **Kiểm quyền ở server, không chỉ ẩn UI:** middleware đọc `{ tool, access }` (ADR-0017); phạm vi board lọc ở `queries/` (Inbox, Backlog, trang issue, tìm kiếm) — issue nằm trên nhiều board (`project_issue`) thì member thấy nếu **một** board của nó được cấp; `/issues/:id` ngoài phạm vi trả như không tồn tại. Route write của translator (gồm `POST /api/issues/:id/read`, Dịch ngay, mở bằng URL, Tải nội dung, hàng đợi, thêm project) chỉ admin.
- **Đọc/chưa đọc chỉ là của admin (GATE 1):** việc tự đánh dấu đã đọc khi mở trang chỉ xảy ra khi người xem là admin; chuông (`ToolDefinition.bell`) và nút đọc ẩn với member; huy hiệu `/status` cũng ẩn. UI cần biết "tôi là ai, được gì" (đề xuất thuật ngữ: **Phiên**, **Quyền truy cập tool**, **Board được cấp**).
- **Trước khi có member, localhost = admin** (giữ hành vi hiện nay; e2e đã khoá không đổi). Mở allowlist `Host` cùng lúc với auth (ADR-0014).
- **Phiên + mật khẩu (khuyến nghị cho mọi hướng có mật khẩu):** phiên lưu phía server trong SQLite (thu hồi = xoá hàng, có hiệu lực ngay request kế tiếp — đúng mục tiêu ở mục 3), cookie `HttpOnly` + `SameSite=Lax` (chốt ở 029: `Strict` làm mất cookie khi mở link từ toast/ngoài; + `Secure` khi có HTTPS); không dùng JWT không trạng thái (khó thu hồi). Băm mật khẩu bằng `scrypt` có sẵn trong `node:crypto` (không thêm module native — tránh rủi ro build trên Windows như argon2/bcrypt native). CSRF: route write đã bắt buộc `Content-Type: application/json` (011) + `SameSite`. Giới hạn số lần đăng nhập sai.

### 9.2 Ba hướng

**Hướng A — Mỏng toàn tuyến: chỉ xem trước, quản trị bằng CLI, giao diện quản trị sau**
- M0 spike LAN → 028a → 028b → **M2 xem chung**: đăng nhập, phiên, member chỉ xem translator theo board được cấp, ẩn/chặn hành động admin; tài khoản + cấp tool + cấp board quản lý bằng lệnh `bridge-tools.cmd user …` trên laptop (admin vốn đã dùng CLI 020a/020b) → **M3 quản trị trên UI** (trang tài khoản, cấp tool/board, khoá, đặt lại mật khẩu) → M4 AI core (virtual key theo tài khoản, URL proxy mặc định) → để sau: IP check, chatbot.
- Giá trị sớm nhất: đồng nghiệp đầu tiên đọc được bản dịch ngay sau M2, khoảng 2–3 story sau 028.
- Rủi ro: CLI quản trị là đường tạm, sẽ có hai lối quản trị (CLI giữ lại cho khôi phục admin quên mật khẩu — vẫn có ích).
- Chi phí: thấp nhất tới giá trị đầu; tổng cộng ngang B (UI quản trị chỉ dời ra sau).
- Khó đảo ngược: lược đồ tài khoản/phiên/quyền theo board (migration) — giống mọi hướng.

**Hướng B — Làm trọn một lần rồi mới mở cho member**
- M0 → 028a/b → auth + UI quản trị tài khoản/tool/board + HTTPS + IP check, nghiệm thu cả gói → mới mở LAN → AI core.
- Giá trị sớm nhất: muộn (đồng nghiệp chờ cả gói, ước ~2× số story của A trước lần dùng thật đầu).
- Rủi ro: thiết kế UI quản trị trước khi biết member dùng thế nào (bao nhiêu người, đổi quyền thường không); làm IP check trong khi user nói để sau.
- Chi phí: cao nhất trước giá trị đầu; ít đường tạm.
- Khó đảo ngược: như A.

**Hướng C — Không mật khẩu: link mời có token theo member**
- Admin tạo "member" + board được cấp (CLI hoặc UI), app sinh link mời một lần; mở link → đặt phiên dài hạn vào cookie; thu hồi = xoá phiên/member. Không trang đăng nhập, không lưu mật khẩu.
- Giá trị sớm nhất: sớm nhất (ít story hơn A một chút: không có màn đăng nhập, không đổi mật khẩu).
- Rủi ro: link bị chuyển tiếp = người khác vào được; mất cookie (xoá trình duyệt, máy khác) phải xin link mới; qua HTTP thì token lộ y như mật khẩu. Khi AI core gắn virtual key theo người, "người" chỉ là một cookie → yếu hơn để giữ key.
- Chi phí: thấp nhất; nhưng muốn thêm mật khẩu sau thì phải làm lại phần đăng nhập.
- Khó đảo ngược: thấp (bảng member/phiên dùng lại được), nhưng tạo thói quen dùng link.

### 9.3 HTTP hay HTTPS trong LAN

| Cách | Ưu | Nhược |
|---|---|---|
| H1 HTTP tới hết epic | Không cần chứng chỉ | Mật khẩu, cookie phiên, virtual key đi dạng rõ trong mạng; không đặt được `Secure` |
| H2 HTTPS ngay từ mốc auth, chứng chỉ do CA nội bộ cấp | Đúng chuẩn, trình duyệt không cảnh báo | Phụ thuộc IT (chưa biết có không); chứng chỉ gắn tên máy/IP — laptop đổi IP thì vỡ; thêm bước gia hạn vào vận hành |
| H3 HTTPS tự ký | Không phụ thuộc IT | Mọi member phải bấm qua cảnh báo hoặc cài chứng chỉ thủ công; tập thói quen bỏ qua cảnh báo |
| **H4 Theo cổng (khuyến nghị)** | Giá trị sớm, rủi ro có giới hạn | M2 chạy HTTP **chỉ khi**: mật khẩu member do admin sinh ngẫu nhiên (không trùng mật khẩu công ty), phiên có hạn, thu hồi được; **HTTPS (H2, lùi H3) là điều kiện bắt buộc trước khi AI core nhận virtual key từ máy không phải localhost**. Spike M0 trả lời có CA nội bộ không |

### 9.4 Khuyến nghị

**Hướng A + H4**, với M0 spike LAN đứng đầu (song song được với 028a vì không đụng code).
- Đúng lý do GATE 1: view chung translator có giá trị ngay → A đưa member vào dùng sớm nhất mà vẫn có tài khoản thật (B quá muộn; C rẻ hơn chút nhưng yếu đúng chỗ AI core cần sau này: danh tính để gắn key).
- Quản trị bằng CLI hợp với thực tế: admin là một người, ngồi trên chính máy server, đã quen `bridge-tools.cmd`; UI quản trị làm khi số member/tần suất đổi quyền cho thấy cần (cổng dùng thật sau M2).
- Phần khó đảo ngược (lược đồ tài khoản, phiên, board được cấp; mở bind/`Host`) giống nhau ở mọi hướng → ghi ADR trước M2.
- Đường lùi: M0 cho thấy firewall bị khoá → dừng nhánh chia sẻ, làm 028 + AI core cho admin, xin IT mở cổng; không viết auth khi chưa vào được từ máy khác.

**ADR cần viết (khi lập lộ trình):** mở truy cập LAN (bind, allowlist `Host`, HTTP/HTTPS — sửa định hướng ADR-0014); tài khoản, phiên, băm mật khẩu, quyền theo tool + board (mở rộng ADR-0017 phần authz); cấu trúc thư mục theo tool cho backend + docs (028); AI core (giao thức LiteLLM, lưu virtual key mã hoá, chỗ đặt package).

**Câu hỏi cho user ở GATE 2:**
1. Chọn hướng A / B / C (khuyến nghị A)?
2. Đồng ý H4: HTTP cho mốc xem chung với điều kiện trên, HTTPS bắt buộc trước AI core nhận key từ máy khác?
3. Bạn có thể tự chạy spike M0 trên laptop (thử mở cổng firewall, hỏi IT về chứng chỉ nội bộ) trước khi bắt đầu story auth không?

## 10. Lộ trình (chế độ `roadmap`, sau GATE 2)

Hướng A, chỉ HTTP. Story của epic chỉ được thêm vào `docs/product/roadmap.md` sau khi user duyệt (orchestrator làm). Số story: 028a, 028b, 029–035, **058–060** (thêm ở replan 2026-12-08; 053–057 đã dùng), **061** (replan 2026-12-09) (đã kiểm `docs/features/` và `docs/product/roadmap.md`: chưa dùng; số lớn nhất đang có là 027). **036 trở đi dành cho prompt-coach.** Việc dưới đường cắt chưa đánh số, lấy số mới khi được kéo vào.

Nguyên tắc sắp xếp:
1. **Rủi ro trước:** rủi ro cao còn lại là giao thức LiteLLM công ty (G3) → bước kiểm đầu tiên của 034 là lệnh chẩn đoán gọi thử proxy thật, trước khi dựng port. Bind ra LAN/firewall (G4) được user hạ mức → bước kiểm trong bảng kiểm Windows của 032; fail thì `/roadmap replan`.
2. **Giá trị sớm:** M2 kết thúc là đồng nghiệp đọc được bản dịch qua LAN (cổng dùng thật chính của epic).
3. **Story S/M**, không viết AC; `analyst` mở rộng từng story.

Không ghi ngày (không có số đo tốc độ riêng cho loại việc này). Tốc độ quan sát (Workflow log): 029, 030, 058, 059, 060 hoàn tất trong 2026-12-08…09, đều do orchestrator duyệt thay user và còn chờ bảng kiểm Windows. Không suy ra ngày cho 032 vì còn bảng kiểm LAN trên máy thật (replan 2026-12-09).

### Đường găng

(replan 2026-12-08; 2026-12-09: thêm 061 trước 031)

```
028a ✅ ─▶ 028b ✅ ─┬─▶ 029 ─▶ 030 ─▶ 058 ─▶ 059 ──────────────┐
                   │    │       │      └──▶ 033 ◀── 060 ◀─┐  │
                   │    │       └──▶ 061 ─▶ 031 ───────────┼──┤
                   │    └──────────────────────────────────┘  ├─▶ 032 ══▶ [M2: member vào qua link mời, xem translator qua LAN]
                   ├─▶ 052 ────────────────────────────────────┘
                   │
                   └─▶ 034 (AI core, không cần auth) ──┐
                                        029 ──────────┴─▶ 035 ══▶ [M4: AI core xong] ──▶ prompt-coach (036+)
```

Đường găng tới giá trị đầu: 029 → 030 → 058 → 059 (hoặc 033) → 032. 031, 060, 052 song song được; 032 cần cả 031, 033, 062, 052, 059, 060, 061 và bảng kiểm Windows gom của 029, 030, 058, 059, 060. Còn lại (2026-12-09): 061 → 033 → 063 → 062 → 031 → 052 → 032; 034/035 song song. 034 chạy song song sau 028b. Prompt-coach cho member cần cả 035, 059 và 032.

### Rủi ro đã chấp nhận (GATE 2, cập nhật GATE 4)

| Rủi ro | Giảm nhẹ không cần HTTPS (phải giữ) |
|---|---|
| Mật khẩu, cookie phiên, virtual key đi dạng rõ trong LAN (HTTP); mã hoá khi lưu (035) không bảo vệ lúc truyền | Mật khẩu member **do member tự đặt** khi tạo tài khoản qua link mời (GATE 4, thay "admin sinh ngẫu nhiên"): form cảnh báo không dùng mật khẩu công ty, độ dài tối thiểu; mật khẩu tạm khi đặt lại do app sinh ngẫu nhiên; phiên có hạn, thu hồi được (xoá hàng phiên); virtual key do LiteLLM giới hạn (model, ngân sách) và thu hồi được ở LiteLLM; key không bao giờ hiện lại sau khi lưu, không vào log/API; README vận hành ghi rõ rủi ro |
| Admin (người kiểm soát laptop) về kỹ thuật lấy được virtual key của member, vì server phải giải mã để gọi LiteLLM | Ghi rõ trên trang nhập key và README; virtual key có giới hạn và thu hồi được ở LiteLLM |
| Server chỉ sẵn sàng khi laptop bật (ADR-0026) | Trang đăng nhập/README nói rõ; không cam kết sẵn sàng |
| `gh` của admin đọc mọi board admin thấy | Member chỉ thấy board được cấp, lọc ở server (031); hàng đợi và tình trạng (lộ issue của mọi board) chỉ admin (061) |
| Lộ link mời (chat chuyển tiếp, lịch sử trình duyệt, bắt gói HTTP) → người ngoài nhóm tạo được tài khoản với quyền của link cho tới khi link bị dừng (GATE 4) | Link không bao giờ cấp admin; dừng mời có hiệu lực ngay; hạn dùng mặc định 7 ngày; token entropy cao; giới hạn tốc độ tạo tài khoản; admin thấy ai vào qua link nào (033) và khoá được tài khoản (thu hồi phiên) |
| Username GitHub tự khai, không xác minh (GATE 4) | Không dùng để phân quyền (chỉ là bộ lọc trong board đã được cấp); duy nhất; admin sửa được (033); username của admin lấy từ `gh` của server. Xác minh thật để sau |

---

## M1 — Cấu trúc theo tool

**Mục tiêu:** mọi story sau đặt file đúng chỗ; agent biết vào đâu chỉ từ `CLAUDE.md`.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 028a ✅ | `CLAUDE.md` gốc chỉ còn điều hướng (dự án là app nhiều tool; đọc gì khi sửa tool X, khi sửa shared; lệnh; workflow), bỏ mục trạng thái liệt kê story; thêm hướng dẫn riêng cho tool translator (nghiệp vụ, context, thư mục code web/backend, e2e, bảng kiểm Windows); sắp docs nghiệp vụ theo tool (vision/roadmap/features/domain của translator) và định nghĩa **cấu trúc đích** cho backend (thư mục tool vs `shared`/platform) mà 028b thực hiện. Không đổi code, không dời `e2e/specs/` | docs | – | S | – |
| 028b ✅ | Dời code backend của translator (contexts tracking, translation phía app, notification, phần operations riêng của translator, `queries/`, CLI riêng) vào cấu trúc theo tool đã chốt ở 028a; tách rõ phần dùng chung (server, sqlite, logging, shell API, sau này identity/AI); cập nhật luật import (test kiến trúc như `apps/app/web/src/architecture.test.ts`) và đường dẫn trong docs; không đổi hành vi, giữ nguyên `e2e/specs/` và lock; migration không đổi | hạ tầng | – | M | 028a |

**Xong khi:** `pnpm verify` xanh, `e2e/specs.lock.json` không đổi; luật "tool không import tool khác" được kiểm bằng test; `CLAUDE.md` gốc không còn danh sách story.
**Cổng dùng thật:** một phiên mới được giao một sửa nhỏ trong translator tìm đúng hướng dẫn và thư mục chỉ từ `CLAUDE.md` gốc.

## M2 — Member xem GH Translator qua LAN (walking skeleton chia sẻ)

**Mục tiêu:** admin tạo link mời trên khu Quản trị (tool + board), đồng nghiệp tự tạo tài khoản qua link bằng username GitHub, đăng nhập từ máy khác, chỉ đọc bản dịch của board được cấp; admin sửa quyền, khoá từng người trên màn Thành viên (replan 2026-12-08).

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 029 | Tài khoản + đăng nhập + phiên: context mới (đề xuất tên Identity & Access); tài khoản admin hạt giống, vai trò `admin`/`member`; **username = username GitHub** (không phân biệt hoa thường, duy nhất; replan 2026-12-08); mật khẩu băm `scrypt` (`node:crypto`); phiên lưu phía server trong SQLite, cookie `HttpOnly` + `SameSite=Lax`, có hạn; trang đăng nhập + đăng xuất trên shell; giới hạn đăng nhập sai; middleware gắn người dùng vào request. **Onboarding admin lần đầu (user, GATE 3):** chưa có admin → UI mở màn tạo admin (username GitHub, điền sẵn `login` của `gh` trên server qua `GitHubGateway.checkAccess`, + mật khẩu), chỉ nhận từ chính máy server (địa chỉ socket loopback, không theo header); máy khác bị từ chối. Đã có admin → không kiểm IP, đăng nhập từ máy nào cũng được (kể cả laptop). E2E: harness tạo sẵn admin/phiên để spec cũ không đổi — analyst xác nhận, nếu buộc sửa spec đã khoá thì xin user. Route `access: "write"` chỉ cho admin. **Tự đổi mật khẩu** (kéo từ dưới đường cắt), đổi thì thu hồi phiên cũ. (Replan 2026-12-08: "đặt lại → mật khẩu tạm + buộc đổi" chuyển sang 060 để giữ cỡ M.) **Bắt buộc (user, 2026-12-08):** project đang xem của 048 đang lưu theo một người xem cố định → chuyển sang khoá theo người dùng đăng nhập (người dùng mới mặc định ra sao: analyst hỏi user; hàng `local` chuyển sang admin bằng migration mới). Chưa mở LAN | Identity & Access (mới) + hạ tầng server | có (đăng nhập) | M | 028b |
| 030 | (replan 2026-12-08) Quyền theo tool và theo project (board): mô hình quyền được cấp theo tài khoản (tool + project của translator); middleware authz đọc `{ tool, access }` + vai trò, từ chối route của tool không được cấp, route `write` chỉ admin; thêm **`access: "self"`** cho thiết lập riêng của người xem (trả nợ ADR-0029: member đổi được project đang xem trong tập được cấp); **API "tôi là ai, được gì"** cho UI (chuyển từ 031); sidebar/`ToolDefinition` lọc theo quyền, mục chỉ admin thấy (khu Quản trị, tool hệ thống, không cấp được). **Bỏ CLI quản trị** (UI 058/033 thay; khôi phục ở 060). Quyền tạo qua harness trong test | Identity & Access | ít (sidebar) | M | 029 |
| 061 | (replan 2026-12-09) **Vận hành translator chỉ admin:** Hàng đợi và Tình trạng là vận hành (ai yêu cầu, lỗi, chi phí), không phải bản dịch → `GET /api/queue`, `/api/status`, `/api/status/summary` gắn `adminOnly` (member có phiên → 403); giữ ngoại lệ probe loopback của CLI `service` khi không có phiên (029 D-11, ADR-0030); mục sidebar "Hàng đợi", "Tình trạng" và hai huy hiệu chỉ hiện với admin (member không gọi các API này); vào thẳng `/queue`, `/status` → trang chưa được cấp quyền (030). Không đụng `/api/onboarding` (guard `/` của 022, để 031) | Identity & Access + UI translator | ít | S | 030 |
| 031 | Translator ở chế độ chỉ xem cho member: Inbox, Backlog, tìm kiếm, trang issue/panel và bộ đếm chỉ gồm issue nằm trên **ít nhất một board được cấp** (lọc ở `queries/`; ngoài phạm vi = không tồn tại); ẩn với member: chuông, nút đọc/chưa đọc, Dịch ngay, mở bằng URL, Tải nội dung, Thêm project, `/onboarding`; **mở trang không đánh dấu đã đọc khi người xem không phải admin** (API "tôi là ai, được gì" đã chuyển sang 030, replan 2026-12-08). (Replan 2026-12-09) Hàng đợi và Tình trạng là vận hành, chỉ admin, đã khoá ở 061; **không lọc hàng đợi theo board cho member**. Member chưa được cấp board nào → màn trống có hướng dẫn liên hệ admin. Câu hỏi cho analyst: `/api/onboarding` (guard `/` của 022) lọc theo board hay khoá kèm nhánh guard cho member; `/api/unread` khoá `adminOnly` (chuông chỉ admin) | Tracking (read model) + Identity & Access + UI translator | có | M | 030, 048 (phạm vi project dùng chung), 061 |
| 058 | (replan 2026-12-08) **Khu Quản trị + link mời:** mục "Quản trị" trên sidebar ngang translator, chỉ admin thấy (tool hệ thống trong registry, ADR-0017 cần bổ sung). Màn Link mời: tạo link (chọn tool; có translator thì chọn project; hạn dùng tuỳ chọn, mặc định 7 ngày, có "không hạn"), sao chép, danh sách (đang mời / đã dừng / hết hạn, số người đã vào), **Dừng mời**. Link dùng nhiều lần, không giới hạn số người, token entropy cao, **không bao giờ cấp vai trò admin**, không sửa được sau khi tạo | Identity & Access (đọc danh sách project qua read model) | có | M | 030 |
| 059 | (replan 2026-12-08) **Tạo tài khoản qua link mời:** trang `/invite/<token>` không cần đăng nhập; link đã dừng, hết hạn hoặc sai → "không còn hiệu lực"; nhập username GitHub (kiểm định dạng, trùng; kiểm tồn tại qua `gh` của server nếu kiểm chứng được trên GHES) + mật khẩu + nhắc lại, **cảnh báo không dùng mật khẩu công ty**, độ dài tối thiểu; tạo member với quyền **chép từ link lúc tạo** (mẫu, không ràng buộc về sau), ghi link nguồn; đăng nhập luôn; giới hạn tốc độ; log `[auth]` không chứa mật khẩu/token | Identity & Access | có | M | 058 |
| 033 | (replan 2026-12-08, chuyển từ M3, **không còn cắt được**) **Màn Thành viên** trong khu Quản trị: danh sách (username GitHub, vai trò, trạng thái, vào qua link nào, lần đăng nhập cuối); sửa tool và project cho từng member (dùng lại bộ chọn của 058); khoá/mở (thu hồi phiên); đặt lại mật khẩu (mật khẩu tạm + buộc đổi, cơ chế 060); sửa username GitHub; **nhiều admin**: nâng/hạ admin, admin này đặt lại mật khẩu cho admin khác (không hạ/khoá admin cuối, không tự khoá mình; không cho member khôi phục admin). Vượt M thì tách phần nhiều admin sang số mới. (Replan 2026-12-09) Lắp `ResetPassword`/`ListAccounts` (đã có từ 060) vào nhánh adapter thật. 'Vào qua link nào' dùng dữ liệu `invite_signup` của 059 | Identity & Access | có | M | 058, 060 |
| 063 | (thêm 2026-12-09 sau khi user xem ảnh 033) **Màn Thành viên dạng bảng gọn**: hàng 5 dòng + 4 nút lặp lại khó lướt khi 15–20 người; đổi sang bảng một dòng/người với menu ⋯ và panel/hộp thoại cho thao tác; làm trước 062 để 062 chỉ thêm mục menu | Identity & Access | có | M | 033 |
| 062 | (tách từ 033 ở bước phân tích, 2026-12-09, vì 033 vượt M) **Nhiều admin** trên màn Thành viên: nâng/hạ admin, admin khoá hoặc đặt lại mật khẩu cho admin khác; không hạ/khoá admin cuối chưa khoá, không tự hạ/khoá mình, member không khôi phục admin; log `ROLE_CHANGED`. Trước 062 nhánh thật chỉ có một admin (link mời không cấp admin) nên 033 an toàn khi chỉ thao tác lên member | Identity & Access | có | S–M | 033, 063 |
| 060 | (replan 2026-12-08) **CLI khôi phục trên máy server:** `bridge-tools.cmd user list\|reset-password <login>` — mật khẩu tạm in một lần, **buộc đổi ở lần đăng nhập kế tiếp**, thu hồi mọi phiên, log `[auth]`; cơ chế đặt lại (chuyển từ 029) dùng chung với 033. Lối khôi phục cuối, luôn có, khi admin quên mật khẩu (kể cả khi chỉ có một admin; GATE 3) | Identity & Access | – | S | 029 |
| 052 | **Đẩy thay đổi bằng SSE, thay poll 3 giây** (user, 2026-12-07): endpoint SSE phát tín hiệu "key nào đã đổi" khi có domain event (`TranslationReady`, xong một vòng poll, job đổi trạng thái, read state…); event **chỉ chứa tên key, không chứa dữ liệu**, client `invalidateQueries` rồi tải lại qua API có kiểm quyền (không lộ dữ liệu ngoài quyền khi có member); **SharedWorker** giữ một kết nối SSE cho mọi tab (HTTP/1.1 chỉ 6 kết nối/host); poll chậm (30–60 giây) làm dự phòng khi mất kết nối; đếm request/giây và số kết nối SSE trên `/status`. Câu hỏi cho analyst: Playwright test SharedWorker được tới đâu — không được thì dùng BroadcastChannel + Web Locks (một tab giữ EventSource, phát lại cho tab khác); harness cần cách phát event; spec e2e đã khoá nào dựa vào tự cập nhật sau 3 giây; client chỉ invalidate query mà người xem được phép (member không tải lại `queue`/`status`), cân nhắc không phát key vận hành cho phiên member (replan 2026-12-09) | hạ tầng web + server (shared) | ít | M | 028b |
| 032 ✅ | Mở truy cập LAN: cấu hình địa chỉ bind (mặc định vẫn `127.0.0.1`), allowlist `Host` thêm tên máy/IP LAN chỉ khi auth bật (ADR-0014), đường dẫn mở app cho member; **link mời hiện bằng địa chỉ LAN** (trước 032 chỉ là localhost); `/login` và `/invite/*` là route công khai qua allowlist `Host`; dòng log khởi động ghi chế độ bind; README vận hành (bật LAN, link mời, rủi ro lộ link + cách dừng link/khoá tài khoản, rủi ro HTTP đã chấp nhận, chỉ sẵn sàng khi laptop bật) (replan 2026-12-08); **bảng kiểm Windows có bước: bind ra LAN, máy đồng nghiệp mở được, ghi lệnh firewall nếu cần** — fail thì dừng và replan; kiểm lại 020a/020b (probe health vẫn qua loopback). (Replan 2026-12-09) Xoá dòng nhắc `invite-lan-hint` (058); `baseUrl` dùng chung cho toast và link mời. Cân nhắc bỏ ngoại lệ probe 029 D-11 nếu mọi bản cài đã có CLI ≥ 029 (ADR-0030). **Điều kiện trước khi mở LAN:** bảng kiểm Windows của 029, 030, 058, 059, 060 đã chạy gom và qua | hạ tầng + vận hành | ít | S | 031, 033, 062, 052, 059, 060, 061; bảng kiểm Windows gom của 029, 030, 058, 059, 060 |

**Xong khi:** từ máy khác trong LAN, member đăng nhập, chỉ thấy tool và board được cấp, mọi route write trả từ chối ở server; Hàng đợi và Tình trạng trả từ chối với phiên member; member vào qua link chỉ có quyền của link; admin dừng link → không tạo được tài khoản qua link đó nữa; admin sửa quyền một member → có hiệu lực ở request kế tiếp; admin khoá tài khoản → request kế tiếp của member bị chặn; trạng thái chưa đọc của admin không đổi sau khi member mở issue; bảng kiểm Windows của 032 qua.
**Cổng dùng thật:** ít nhất một đồng nghiệp thật đọc bản dịch board của họ trong vài ngày làm việc; ghi lại số lần không vào được (laptop tắt, IP đổi) để quyết HTTPS/IP check/xác minh username GitHub.

## M3 — Quản trị trên UI

Replan 2026-12-08 (GATE 4): đã gộp vào M2 — 033 thành màn Thành viên, làm trước 032; link mời là 058/059; CLI khôi phục là 060.

## M4 — AI core (LiteLLM, virtual key) → điểm nối prompt-coach

**(replan 2026-12-09, GATE 4) Chuyển sang [epic claude-sdk-migration](claude-sdk-migration.md):** 034 thay bằng 064 + 066 + 069; 035 tách sang 067/068 (kho key + base URL của app) và 073 (key member); bỏ URL riêng của người dùng. Cổng mở prompt-coach: **M1 của epic đó xong** (066, 069, 067; member dùng thêm 073). Bảng dưới giữ để tra lịch sử.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 034 | AI core: **bước đầu là lệnh chẩn đoán** (kiểu `github-check`) gọi thử LiteLLM công ty bằng một virtual key — liệt kê model, một lần gọi ngắn ở endpoint đã chọn (Anthropic `/v1/messages` hoặc OpenAI-compatible `/chat/completions`), cách truyền key — in mã + số đếm, không in nội dung/key; rồi port gọi LLM dùng chung (một lần gọi, có timeout và huỷ, kết quả JSON theo schema cho tool như prompt-coach), adapter LiteLLM, fake trong `test-harness/` (không gọi AI thật trong test), dòng log trạng thái không nội dung. Chỗ đặt (package như `core-translate` hay context trong app) theo ADR. Không UI | AI (mới) | – | M | 028b |
| 035 | Virtual key theo tài khoản: admin đặt URL proxy mặc định (setting); mỗi người (admin, member) nhập/thay/xoá virtual key và URL riêng tuỳ chọn trên trang "Tài khoản của tôi", nút kiểm thử (gọi danh sách model); AI core lấy key của người đang gọi; trạng thái key của chính mình (đã lưu / cần nhập lại / kết quả kiểm thử gần nhất) ở trang Tài khoản; `/status` chỉ admin vĩnh viễn, chỉ hiện trạng thái proxy chung (URL mặc định, kết nối), không liệt kê key hay trạng thái key của từng người (replan 2026-12-09). **Bảo vệ key (user, 2026-12-05):** ô nhập kiểu password; sau khi lưu key không bao giờ hiện lại — chỉ dạng che (vd. `sk-…abcd`) kèm nút Thay / Xoá, không API nào trả key về client; mã hoá khi lưu (vd. AES-GCM qua `node:crypto`) với khoá chủ **ngoài `app.db` và ngoài `backups\`**; key không xuất hiện trong log, `/status`, thông báo lỗi (kể cả lỗi từ LiteLLM được chuyển tiếp). **Giới hạn phải ghi trong UI/README, không hứa quá:** server giải mã được key để gọi LiteLLM nên người kiểm soát máy chủ (admin) về kỹ thuật vẫn lấy được key; "không ai thấy" = không ai thấy qua UI, DB, backup, log; mã hoá khi lưu không bảo vệ lúc truyền qua HTTP (rủi ro đã chấp nhận ở GATE 2). **Mất khoá chủ (user, GATE 3):** không giải mã được → không lỗi app, key đánh dấu "cần nhập lại", người dùng thấy lời nhắc nhập lại virtual key khi vào chức năng AI; không có khôi phục (virtual key chỉ nhập lại); README vận hành ghi chỗ để khoá chủ và cách sao lưu riêng | AI + Identity & Access | có | M | 034, 029 |

**Xong khi:** admin và một member lưu được virtual key, kiểm thử qua LiteLLM công ty OK; key không tìm thấy dạng rõ trong `app.db`, bản sao lưu, log, `/status`, thông báo lỗi, response API; UI chỉ hiện dạng che; mất khoá chủ → key cũ không giải mã được, người dùng nhập lại (không mất dữ liệu khác); tool mẫu/test gọi port bằng key của người đang đăng nhập.
**Cổng dùng thật / điểm nối:** ~~AI core xong (034 + 035) thì prompt-coach (036+) bắt đầu được.~~ (replan 2026-12-09) M1 của [epic claude-sdk-migration](claude-sdk-migration.md) xong thì prompt-coach bắt đầu được. `analyst` của prompt-coach có thể bắt đầu đặc tả từ khi port của 034 cố định; member dùng prompt-coach cần thêm 032. Nếu prompt-coach chọn lối vào ngoài trình duyệt (CLI/skill), cần thêm token API theo người — chưa nằm trong epic, lấy số khi prompt-coach chốt.

## Để sau (dưới đường cắt, chưa đánh số)

| Việc | Ghi chú |
|---|---|
| HTTPS trong LAN (chứng chỉ CA nội bộ, lùi tự ký) | Tuỳ chọn (GATE 2). Kéo vào nếu IT/chính sách yêu cầu hoặc khi có member ngoài nhóm tin cậy |
| IP check (allowlist dải mạng) | Tuỳ chọn (GATE 1); giá trị thấp khi đã có tài khoản, dễ vỡ với DHCP/VPN |
| Chưa đọc riêng từng người | User: chưa cần (GATE 1) |
| Translator sang AI core, ai dùng key nấy  (replan 2026-12-09) **Chuyển vào M2a của [epic claude-sdk-migration](claude-sdk-migration.md)** (073, 075–079). | User: để sau, không gấp |
| Mô hình hai lớp khi ai dùng key nấy (user, 2026-12-09)  (replan 2026-12-09) **Chuyển vào M2a của [epic claude-sdk-migration](claude-sdk-migration.md)** (073, 075–079). | **Bản dịch là tài sản chung theo board**: ai được cấp board thì đọc, bất kể key ai trả. **Job (vận hành: ai yêu cầu, lỗi, chi phí) riêng theo người yêu cầu / chủ key**; member chỉ thấy job của mình, admin thấy mọi job. Khi làm: thêm cột người yêu cầu / chủ key trên `translation_job` (migration mới, ADR-0008). Câu hỏi mở: (a) job dịch tự động (poll) chạy bằng key của ai (admin, người theo dõi đầu, chia vòng, chủ project); (b) một job gộp từ nhiều người yêu cầu (cùng issue) thì ai thấy và ai trả. Trước khi làm, Hàng đợi/Tình trạng chỉ admin (061) |
| Chatbot hướng dẫn | Ngoài epic; khi có nhiều tool. Cân nhắc trang hướng dẫn tĩnh trước |
| Dịch song song theo số key (user, GATE 3)  (replan 2026-12-09) **Chuyển vào M2a của [epic claude-sdk-migration](claude-sdk-migration.md)** (073, 075–079). | Sau "Translator sang AI core". Pool worker: mỗi virtual key thêm suất chạy; job vẫn gắn với issue nên nhiều người cùng theo dõi một project chỉ ra một job, bản dịch dùng chung. Chốt khi làm: job của project dùng chung trừ vào key của ai (người theo dõi đầu, chia vòng, chủ project) |
| Member tự onboarding project (user, GATE 3) | Cần member có key. Server vẫn poll bằng `gh` của admin → board admin không có quyền thì không poll được; quyền board của member do admin duyệt hay tự động |
| Admin duyệt trước khi tài khoản qua link mời dùng được (GATE 4) | Chặn lộ link mạnh nhất; thêm một bước cho admin |
| Báo admin (chuông/toast) khi có người vào qua link mời (GATE 4) | Tín hiệu sớm khi link bị lộ |
| Khoá mọi tài khoản đã vào qua một link (GATE 4) | Phản ứng nhanh khi link bị lộ; 033 khoá được từng người |
| Xác minh username GitHub thật (OAuth app trên GHES) (GATE 4) | Cần khi app làm thay người dùng trên GitHub hoặc báo riêng theo người. Cần kiểm chứng: đăng ký OAuth app trên GHES, callback về địa chỉ LAN HTTP, chính sách IT |
| "Việc assign cho tôi" theo từng tài khoản (GATE 4) | Dùng username GitHub của tài khoản; phụ thuộc 014 (phát hiện assign) |

## Checklist nghiệm thu epic

- [ ] Phiên mới chỉ đọc `CLAUDE.md` gốc → tìm đúng hướng dẫn và thư mục của translator
- [ ] Laptop của admin: sau khi đăng nhập, mọi thứ hiện có chạy như cũ (toast, `/queue`, Dịch ngay) (sửa 029: bỏ "không cần đăng nhập" theo GATE 3)
- [ ] Member đăng nhập từ máy khác, chỉ thấy tool + board được cấp; vào thẳng URL issue ngoài phạm vi → không thấy
- [ ] Member không gọi được route write nào (kiểm ở server, không chỉ ẩn nút); chưa đọc của admin không đổi
- [ ] Member không mở được Hàng đợi, Tình trạng (server từ chối, không chỉ ẩn); CLI `service` vẫn dò được app qua loopback
- [ ] Admin khoá tài khoản / đổi mật khẩu → phiên của member mất hiệu lực ngay
- [ ] Link mời đã dừng hoặc hết hạn không tạo được tài khoản; link không bao giờ cấp admin; member vào qua link chỉ có quyền của link
- [ ] Ô nhập key kiểu password; virtual key lưu mã hoá (khoá chủ ngoài `app.db`/`backups\`), chỉ hiện dạng che, không có trong log/API/`/status`/thông báo lỗi/bản sao lưu; giới hạn "admin máy chủ vẫn lấy được" được ghi rõ; gọi được LiteLLM công ty bằng key của từng người
- [ ] README vận hành ghi rõ: chỉ HTTP (rủi ro đã chấp nhận), chỉ sẵn sàng khi laptop bật, link mời (tạo, dừng, rủi ro lộ link), cách khoá tài khoản, khôi phục admin bằng CLI

## Đường cắt nếu cần ra sớm hơn

| Có thể dời | Lý do giữ được |
|---|---|
| Hạn dùng tuỳ chọn của link mời (058) | Dừng mời tay vẫn chặn được link |
| Sửa username GitHub, cột "vào qua link nào" (033) | Chưa có tính năng dùng username GitHub; khoá vẫn có |
| Nâng/hạ admin, nhiều admin (033) | CLI 060 khôi phục được admin duy nhất |
| Mọi dòng ở "Để sau" | Đã ngoài phạm vi bắt buộc |

**Không nên cắt:** 028b (mọi story sau đặt file theo cấu trúc mới; dời sau = dời hai lần); dừng mời (058), link không cấp admin, khoá tài khoản (033), CLI khôi phục 060 (GATE 4); lọc board ở server trong 031 (thiếu thì member thấy mọi board admin thấy — trái quyết định GATE 1); "không đánh dấu đã đọc khi không phải admin" (031); khoá `adminOnly` Hàng đợi/Tình trạng (061); bảng kiểm LAN của 032; mã hoá + không hiện lại key trong 035 (biện pháp thay HTTPS đã cam kết ở GATE 2); bước chẩn đoán LiteLLM đầu 034 (rủi ro cao duy nhất còn lại).

## ADR cần viết (không viết ở đây)

1. Cấu trúc theo tool cho backend + docs, luật import tool/shared (028a/028b; bổ sung ADR-0017 phía server).
2. Tài khoản, phiên phía server, băm mật khẩu, onboarding admin lần đầu chỉ từ máy server, quyền theo tool + board, authz đọc `{ tool, access }`, `access: "self"` (029–031; mở rộng ADR-0017). Replan 2026-12-08 thêm: link mời (độ dài token, lưu token thế nào, quyền là mẫu chép lúc tạo, không cấp admin, hạn dùng, dừng mời), username = username GitHub không dùng để phân quyền, khu Quản trị là "tool hệ thống" trong registry (bổ sung ADR-0017, ADR-0028) (058–060, 033).
3. Mở truy cập LAN chỉ HTTP: bind, allowlist `Host` cùng auth, rủi ro đã chấp nhận (032; thay định hướng trong ADR-0014).
4. AI core: giao thức LiteLLM chọn sau chẩn đoán, port dùng chung, chỗ đặt package/context (034).
5. Lưu virtual key: AES-GCM qua `node:crypto`, chỗ để và quyền file của khoá chủ (ngoài `app.db`, ngoài `backups\`), quan hệ với sao lưu/rollback của ADR-0027 (bản sao lưu không mang khoá chủ), mất/xoay khoá chủ, che key trong UI/API/log, giới hạn "admin máy chủ lấy được key" (035).
