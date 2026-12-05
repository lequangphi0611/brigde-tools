# Epic: Nền tảng Bridge Tools (platform)

Trạng thái: draft (discovery)
Ngày: 2026-12-05
Loại: epic trong app Bridge Tools đã có (không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-05 | Bước 0 / GATE 0: (1) Triển khai **một server do admin chạy**, đồng nghiệp trỏ tới qua mạng nội bộ; nội dung issue được phép đưa lên vì là nội bộ công ty (lời user). (2) GH Translator **giữ `claude -p` của admin** trên server; member chỉ xem kết quả dịch (không Dịch ngay, không thao tác hàng đợi…). Migrate translator sang Claude SDK "ai dùng key nấy" để sau, không gấp. (3) Proxy LLM là **LiteLLM** (nhiều nhà cung cấp); AI core dùng chung phải đi qua đó bằng key của người dùng + base URL proxy, admin đặt URL mặc định. (4) Refactor CLAUDE.md + chia folder theo tool = **story 028**, story đầu tiên của epic, làm thẳng. (5) Thứ tự định hướng: 028 → AI core → (prompt-coach, roadmap riêng, phụ thuộc AI core, không phụ thuộc auth) → auth / quyền theo tool / IP check → chatbot cuối | user |

---

## 1. Vấn đề

Hôm nay Bridge Tools là app **một người, một máy**: bind `127.0.0.1` (`apps/app/src/main.ts:36`), không auth, kiểm `Host` chỉ cho loopback (ADR-0014), toast và chạy nền theo phiên đăng nhập Windows của chính người đó (ADR-0026). Vision ghi "Chia sẻ chỉ xem + đăng nhập" là Giai đoạn 2 (`docs/product/vision.md`, dòng "Truy cập UI").

User muốn biến nó thành **nền tảng cho nhiều tool, nhiều người** trong công ty. Bốn chỗ đau cụ thể:

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| P1 | `CLAUDE.md` gốc là một đoạn trạng thái dài (mọi story 001→027 dồn trong một câu), backend để mọi context của translator ngang hàng với thứ dùng chung (`apps/app/src/contexts/{tracking,translation,notification,operations}`), docs (`docs/features`, `docs/domain`, `docs/product/roadmap.md`) không chia theo tool. Thêm tool thứ hai thì agent không biết đọc gì, đặt file ở đâu | User (PO) + các agent trong workflow | Web đã chia theo tool (`apps/app/web/src/tools/translator`, ADR-0017); phần còn lại dựa vào agent đọc hết |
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
| Auth + quyền | Member đăng nhập từ máy khác trong LAN, sidebar chỉ hiện tool được cấp; gọi route `access: "write"` của translator → bị từ chối; admin thu hồi quyền → lần request kế tiếp bị chặn; member mở trang issue **không** làm đổi trạng thái chưa đọc của admin |
| Chatbot | Member hỏi "làm sao lọc issue đã đóng" và nhận câu trả lời đúng với app hiện tại, dẫn tới đúng màn hình (tiêu chí chất lượng cụ thể để discovery riêng khi tới lượt) |

## 4. Phạm vi

| Hạng mục | Trong epic | Để sau (Giai đoạn 2) | Ngoài phạm vi |
|---|---|---|---|
| Cấu trúc repo | 028: `CLAUDE.md` gốc chỉ điều hướng; hướng dẫn + docs nghiệp vụ + code backend theo tool; phần shared (shell, auth, AI core) tách rõ | Tách thành package riêng mỗi tool | Đổi tên/di chuyển `packages/core-translate` (dùng chung với tool dịch chat bên ngoài) |
| AI core | Port gọi LLM dùng chung (một lần gọi, có huỷ, có timeout), adapter LiteLLM, cấu hình URL proxy mặc định của admin + URL riêng của người dùng, lưu key người dùng đã mã hoá, log trạng thái không nội dung | Streaming nếu tool cần; hạn mức/chi phí theo người (LiteLLM có sẵn tính năng này, xem 6.3) | Tự host model; gọi thẳng nhà cung cấp không qua LiteLLM |
| GH Translator | Giữ `claude -p` của admin; member chỉ xem | Migrate sang AI core, ai dùng key nấy (user chốt "để sau") | Member tự chạy `claude -p` |
| Tài khoản | Admin có sẵn; admin tạo tài khoản member, đặt/đổi mật khẩu, khoá tài khoản | Member tự đổi mật khẩu; SSO công ty nếu có | Tự đăng ký; quên mật khẩu qua email |
| Quyền | Theo tool (được dùng / không), trong tool theo route `{ tool, access }` đã có (ADR-0017); translator: member = read | Phạm vi project cho member (ADR-0017 đã dự tính "chỉ xem các project user chọn") — chờ Câu hỏi 4 | Vai trò tuỳ biến, nhóm, phân quyền chi tiết theo issue |
| Mạng | Bind ra LAN, mở rộng allowlist `Host` **cùng lúc** với auth (ADR-0014) | HTTPS nội bộ nếu Câu hỏi 3 chọn để sau | Truy cập từ Internet |
| IP check | Tuỳ chọn (user: "có thì kiểm kỹ hơn") — đề xuất để sau, xem 7 | Allowlist dải mạng | |
| Chatbot | Ưu tiên cuối, discovery riêng khi tới lượt | | |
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
| D4 | Backend chưa chia theo tool: 4 context của translator nằm thẳng dưới `apps/app/src/contexts/` | cấu trúc repo |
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
- SDK nào: `@anthropic-ai/sdk` (đặt `baseURL`) nói `/v1/messages`; SDK OpenAI nói `/chat/completions`; Claude Agent SDK chạy Claude Code bên dưới (nặng, có tool, giống `claude -p`). "Claude SDK" user nói là cái nào → hỏi ở `options`, khuyến nghị sơ bộ: SDK gọi API thuần, không dùng Agent SDK cho tool web (không cần tool/shell, khớp tinh thần `--tools ""` của ADR-0003).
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

1. **(Chặn thứ tự AI core / prompt-coach)** Trước khi có đăng nhập, prompt-coach chỉ admin dùng (localhost), key gắn vào tài khoản admin hạt giống? *Khuyến nghị: có — AI core kèm lược đồ tài khoản tối thiểu, không kéo auth lên.* Nếu muốn đồng nghiệp dùng prompt-coach ngay bản đầu thì auth phải lên trước prompt-coach.
2. **(Chặn thiết kế lưu key)** "Key của user" là gì: **virtual key do LiteLLM cấp** hay key gốc của nhà cung cấp (Anthropic/OpenAI…)? LiteLLM đã có sẵn trong công ty (ai vận hành, phiên bản) hay admin phải tự dựng (cần PostgreSQL cho virtual key)? *Khuyến nghị: chỉ nhận virtual key LiteLLM — thu hồi/hạn mức ở proxy, lộ key ít hại hơn.*
3. **(Chặn auth)** Truy cập qua LAN dùng HTTP thường hay phải HTTPS? Công ty có CA nội bộ / chứng chỉ cho máy không? *Khuyến nghị: không nhận mật khẩu và key từ máy khác qua HTTP thường; nếu chưa có chứng chỉ thì spike HTTPS trước story auth.*
4. **(Chặn phạm vi quyền translator)** Member xem **mọi** project admin theo dõi, hay chỉ project admin chọn cho từng người? Có repo/board nào bị giới hạn quyền trên GHES không? Member có cần trạng thái chưa đọc riêng không? *Khuyến nghị: bản đầu mọi project nếu không có board nhạy cảm; read state theo tài khoản (mở trang của member không đổi "chưa đọc" của admin).*
5. **(Chặn mốc LAN)** Server chạy trên máy nào: laptop Windows của admin (chỉ sống khi admin đăng nhập, cần quyền mở firewall inbound) hay một máy luôn bật? Bạn có quyền local admin / IT cho phép mở cổng không? *Khuyến nghị: trả lời trước khi lập mốc auth; nếu laptop thì chấp nhận "chỉ sẵn sàng trong giờ admin làm việc" là điều kiện rõ ràng.*
6. **(Không chặn)** IP check: để sau hay làm cùng auth? Mạng có VPN / DHCP không? Và chatbot: có cần thật, hay một trang hướng dẫn tĩnh là đủ trước? *Khuyến nghị: IP check để sau (allowlist dải mạng nếu cần); chatbot giữ cuối, cân nhắc trang hướng dẫn trước.*
