# 052 — Đẩy thay đổi bằng SSE + SharedWorker, poll chậm dự phòng

- Trạng thái: done
- Tool: platform (dùng chung: `apps/app/src/server/push/` mới, `apps/app/src/shared/ports/`, khung harness `apps/app/src/test-harness/`; web `apps/app/web/src/shared/api/`); nguồn tín hiệu của translator nằm trong `apps/app/src/tools/translator/` và `composition-root.ts`; khối số đo trên trang `/status` của translator
- Context: không đổi domain của context nào. Hạ tầng nền tảng (kernel kỹ thuật + HTTP server + web shared). Tracking, Translation phía app, Identity & Access chỉ là **nguồn** tín hiệu (qua port mới `ChangeSignals`, đăng ký ở composition root)
- Cần UI: **có, nhỏ**: một khối "Cập nhật đẩy" trên trang `/status` (số kết nối đẩy, request/giây). Không thêm chỉ báo nào ở màn khác (Câu hỏi 6)

> **Nguồn:** dòng 052 của `docs/product/roadmap.md` và dòng 052 của `docs/product/epics/platform.md` (user 2026-12-07, replan 2026-12-09): endpoint SSE phát tín hiệu "key nào đã đổi", event **chỉ chứa tên key, không dữ liệu**, client `invalidateQueries` rồi tải lại qua API có kiểm quyền; **SharedWorker** giữ một kết nối cho mọi tab (HTTP/1.1: 6 kết nối/host); poll chậm 30–60 giây dự phòng; đếm request/giây và số kết nối SSE trên `/status`; member không tải lại query chỉ admin, cân nhắc không phát key vận hành cho phiên member. Cỡ M, phụ thuộc 028b (✅). Là điều kiện của 032 (mở LAN).

## User story
Là admin chạy Bridge Tools (và sắp mở cho member qua LAN), tôi muốn các màn tự cập nhật nhờ server đẩy tín hiệu "cái gì vừa đổi" qua một kết nối duy nhất cho mọi tab của một trình duyệt, thay cho mỗi tab poll 3 giây, để server không bị request dồn khi nhiều người mở app mà UI vẫn cập nhật ngay khi có bản dịch mới.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** Không story nào khác chạm `usePolledQuery`. 032 cần 052 xong trước (đường găng). Phù hợp luật "không đưa dữ liệu ra ngoài": tín hiệu không chứa dữ liệu, dữ liệu vẫn đi qua API có cổng phiên/quyền (030/031/061).
2. **Đo hiện trạng (đọc code).** `usePolledQuery` (`apps/app/web/src/shared/api/use-polled-query.ts`) đặt `refetchInterval: REFRESH_INTERVAL_MS` = 3000 (`polled.ts`) cho 8 hook: `use-issue-page`, `use-queue` (2 chỗ), `use-backlog`, `use-viewing-project`, `use-bell` (`/api/unread`), `use-status-badge` (`/api/status/summary`), `use-status`, `use-issue-list`. Một tab Inbox của admin hiện gửi khoảng 4 request mỗi 3 giây (issue-list, viewing-project, unread, status-summary), tức khoảng 1,3 request/giây/tab khi tab hiện. Màn Thành viên và Link mời không poll (chỉ tải lại khi focus).
3. **Domain event hiện có không đủ làm nguồn tín hiệu.** Chỉ có `IssueDiscovered`, `ContentChanged`, `TranslationReady`, `IssueTranslationCancelled`, `FirstAdminCreated`. Nhiều thay đổi UI thấy được không phát event: job đổi trạng thái (đang dịch, lỗi, hẹn thử lại), ghi bản ghi poll, đọc/chưa đọc, tạm dừng hàng đợi, kết quả kiểm môi trường, project đang xem, mọi thay đổi Identity (quyền, khoá, vai trò, thu hồi phiên). Vì vậy spec dùng **ba loại nguồn** (D-3): domain event, route ghi thành công, mốc của tiến trình nền. Không thêm domain event mới chỉ để báo UI.
4. **Quá to?** Cỡ M ở mức trên: server (trạm đẩy, route SSE, đếm request, nguồn tín hiệu), web (SharedWorker, đổi `usePolledQuery`), harness, khối `/status`, 2 relock. Không tách vẫn làm được trong khoảng 1–1,5 ngày vì mỗi phần nhỏ và tách bước rõ. Phương án tách nếu cần: 052a (trạm đẩy + client + harness, thay poll 3 giây) và 052b (số đo trên `/status`) (Câu hỏi 8).
5. **Rủi ro lớn nhất là bỏ sót nguồn tín hiệu** → màn đứng tới lần poll dự phòng (60 giây). Giảm bằng: mọi route ghi thành công phát cho cả tool (thô nhưng không sót), harness **không** tự phát tín hiệu cho các luồng chạy code thật (poll, dịch) để 25+ spec đã khoá trở thành hồi quy cho phần nối dây (D-9).
6. **Hai chỗ trong e2e đã khoá phụ thuộc đúng vào nhịp poll định kỳ, không vào thay đổi ở server** → cần relock (mục "E2E đã khoá bị ảnh hưởng"). Không đổi hành vi người dùng nhìn thấy, chỉ đổi cách test kích một lần tải lại.

## Trả lời các câu hỏi của epic (đã đọc code và chạy thử)

### 1. Playwright test SharedWorker được tới đâu
Đã chạy thử trên chính môi trường repo (Playwright 1.63.0, `chromium_headless_shell-1243`, server Node thô phát `text/event-stream`), script ở scratchpad, không commit:

| Kiểm | Kết quả |
|---|---|
| `new SharedWorker('/w.js')` chạy trong headless shell, dưới CSP `default-src 'self'` | Chạy |
| Hai trang cùng `BrowserContext` | **Một** kết nối SSE (server đếm 1), cả hai trang nhận cùng message qua `port` |
| Trang ở `BrowserContext` thứ hai | Worker riêng, kết nối thứ hai (server đếm 2) — đúng mô hình "mỗi trình duyệt một kết nối", hợp với e2e admin/member ở hai context |
| Đóng mọi trang của một context | Worker dừng, kết nối đóng (server đếm giảm) |
| Server đóng luồng | `EventSource` trong worker tự nối lại |
| `page.on("request")`, `context.on("request")` | **Không thấy** request của worker |
| `page.route`, `context.route` | **Không chặn được** request của worker |
| `context.setOffline(true)` | **Không cắt** luồng đang mở của worker |
| `BroadcastChannel` + `navigator.locks` | Cũng chạy (một trang giữ khoá, trang kia nhận message) |

**Đề xuất: SharedWorker** (một kết nối mỗi trình duyệt), dự phòng **mỗi tab tự mở luồng** khi trình duyệt không có `SharedWorker`; **không** làm BroadcastChannel + Web Locks. Lý do: (a) đã chứng minh Playwright chạy được, kể cả đếm một kết nối cho nhiều tab; (b) không cần bầu tab giữ kết nối, chuyển giao khi tab đó đóng/bị ngủ (Chrome hạn chế timer của tab nền, worker thì không); (c) Chrome/Edge trên Windows (người dùng thật) đều có SharedWorker. Cái giá: Playwright không nhìn/chặn được traffic của worker, nên mọi kịch bản lỗi luồng (ngắt, từ chối) đi qua **harness phía server** (mục 2), và kiểm nội dung luồng bằng một `EventSource` mở trong trang qua `page.evaluate` (thấy được, vì cùng cookie phiên).

### 2. Harness cần gì
Khung chung (không thuộc tool) `apps/app/src/test-harness/push.ts`, mount dưới `/__test__/push/*`, method tương ứng trong `e2e/support/harness.ts`:

| Endpoint | `Harness` | Tác dụng |
|---|---|---|
| `POST /__test__/push/signal` `{ topics: string[] \| "all" }` | `signalChange(topics)` | Phát tín hiệu qua đúng đường lọc người nhận như tín hiệu thật (sai dạng, chủ đề lạ → 400) |
| `GET /__test__/push/connections` | `pushConnections()` | `{ connections: [{ userId, username }] }` các kết nối đẩy đang mở |
| `POST /__test__/push/drop` | `dropPushConnections()` | Server đóng mọi luồng đang mở (mô phỏng mất mạng, restart) |
| `POST /__test__/push/refuse` `{ refuse: boolean }` | `refusePush(refuse)` | Khi `true`, `GET /api/events` trả `503 { error: "push_unavailable" }` (mô phỏng không nối được) |
| `POST /__test__/reset` (có sẵn) | | Thêm: tắt `refuse`, đóng mọi luồng |

Quy tắc tự phát của harness (D-9): route harness đổi trạng thái **ngoài** luồng ứng dụng mà production có route/tiến trình riêng (`/clock`, `/identity/{default,clear}`, `/projects`, `/project`, `/build-info`, `/reset`) phát `"all"` + kiểm lại mọi kết nối sau khi xong; `/identity/{accounts,sessions,access,reset-password}` chỉ phát `admin.members`, `admin.invites` + kiểm lại (như route `app`/`admin` thật). Route chạy **chính** luồng nền thật (`/poll`, `/translate`, `/translate/start`, `/translator/release`) **không** phát thêm: tín hiệu phải đến từ nối dây thật. Route chỉ nạp đồ giả (`/github/*`, `/translator/failures|outputs|hold`, `/claude-cli/probe`, `/identity/client-address`) không phát (UI không đổi tới khi có luồng thật chạy).

### 3. E2E đã khoá dựa vào tự cập nhật
Đã rà mọi spec trong `e2e/specs/` (script liệt kê lời gọi harness sau khi trang đã mở mà theo sau là `expect` không tải lại, cộng tìm `waitForResponse`, `page.route`, chú thích "3 giây"). Chia hai nhóm:

**A. Dựa vào thay đổi ở server rồi màn tự cập nhật (≤ 10–15 giây)** — giữ xanh **không relock**, nhờ tín hiệu đẩy (miễn nguồn tín hiệu đúng D-3/D-9):
- Luồng nền thật qua harness: `006b-read-state` AC-A5, AC-A8 (phần trước `waitTwoBellRefreshes`); `006b-translation-queue` AC-B3, B7, B8, B10, B11; `007` AC-6; `008` AC-7, AC-8, AC-10, AC-16; `009` AC-8, AC-12, AC-14; `011` AC-1, 3, 4, 5, 6, 7, 15, 21; `013a` AC-19; `013b` AC-11; `023` AC-11; `027` AC-14, AC-21; `048` AC-14.
- Chỉ đổi đồng hồ: `009` AC-10 (poll trễ) → nhờ `/clock` phát `"all"`. Ở production trạng thái suy từ thời gian được poll dự phòng 60 giây bắt (Câu hỏi 1).
- Đổi cấu hình/quyền qua harness: `022` AC-11, `048` AC-13 (giữ GET `/api/viewing-project` — tín hiệu từ `/projects` làm GET bị giữ đúng như nhịp poll cũ), `030` AC-17, `031` AC-16, AC-18 → nhờ harness phát `"all"` + kiểm lại kết nối (chủ đề `app.session`).
- Thao tác thật ở context khác: `029` AC-26 (đổi mật khẩu ở context khác → trang đang mở về `/login` ≤ 15 giây) → nhờ kiểm lại kết nối sau route ghi của `app` (D-6): luồng của phiên bị thu hồi bị đóng, worker nối lại nhận 401, tab tải lại mọi query → 401 → `/login`.
- Các spec còn lại tải lại trang (`reload`/`goto`) trước khi kiểm (033 AC-18, AC-20; 060 AC-16; 062 AC-14…AC-17; 030 AC-18).

**B. Dựa vào nhịp poll định kỳ, không có thay đổi nào ở server** — **phải relock** (không có cách giữ xanh mà vẫn bỏ poll 3 giây):

| Spec | Test | Vì sao | Sửa đề xuất (e2e-writer viết, user/orchestrator duyệt) |
|---|---|---|---|
| `e2e/specs/006b-read-state.spec.ts` | AC-A8, AC-A9, AC-A15 (helper `waitTwoBellRefreshes`, dòng 85–89) | Chờ **hai response** `/api/unread` sinh ra bởi nhịp poll để chứng minh trạng thái bền. Không còn poll 3 giây → không có response nào trong 30 giây → hết giờ test | Helper đăng ký `waitForResponse` rồi `harness.signalChange(["translator.unread"])`, làm hai lần. Ý nghĩa giữ nguyên: hai lần tải lại liên tiếp vẫn ra cùng trạng thái |
| `e2e/specs/008-issue-page.spec.ts` | AC-28 "Lỗi khi tự cập nhật" (dòng 545–561) | Chặn `/api/issues/**` rồi chờ lần tự cập nhật kế tiếp lỗi (≤ 10 giây), bỏ chặn rồi chờ lần kế tiếp thành công. Không có thay đổi server nào kích tải lại | Sau `page.route(... abort)` gọi `harness.signalChange(["translator.issues"])`; sau `unroute` gọi lại. Copy, testid, trạng thái giữ nguyên |

Không spec nào khác cần relock. `061` AC-7/AC-9 (member không gọi API vận hành trong 7 giây) vẫn đúng và chặt hơn. Spec doc `docs/features/061-translator-ops-admin-only/spec.md` có câu "hơn hai chu kỳ poll 3 giây": chỉ là lý do lịch sử, không sửa.

### 4. Phiên, quyền, Host
- `GET /api/events` đăng ký qua `createApiRouter` với `{ tool: "app", access: "read" }` (không `public`) → đi qua **cùng** cổng phiên (029: 401 `unauthenticated`/`setup_required`) và cổng phân quyền (060: 403 `password_change_required`). Middleware Host (ADR-0014) và CSP chạy cho mọi request nên luồng tự hưởng allowlist; 032 mở rộng allowlist là luồng theo luôn, không sửa gì ở 052.
- Phiên bị thu hồi/khoá/hết hạn → server **đóng** luồng của phiên đó (D-6): kiểm lại ngay sau mỗi route ghi 2xx của tool `app`/`admin` và route harness danh tính; kiểm lại định kỳ mỗi nhịp giữ kết nối (25 giây) để bắt phiên hết hạn theo giờ. Quyền/vai trò đổi mà phiên còn hiệu lực → gửi chủ đề `app.session` cho riêng kết nối đó (web đọc lại phiên, chạy lại guard, tải lại query; 403 `forbidden` → trang chưa được cấp quyền như 030).
- Người nhận theo vai trò và tool (D-5): chủ đề vận hành/quản trị (`translator.queue`, `translator.status`, `translator.unread`, `admin.*`) **không bao giờ** gửi cho phiên member; chủ đề `translator.*` còn lại chỉ gửi cho người có tool translator.

### 5. Windows, một process Node, HTTP/1.1
- Một process: trạm đẩy là bộ nhớ trong process, không cần hàng đợi ngoài; mỗi kết nối một socket giữ mở. Giới hạn 10 kết nối/người dùng, 100 tổng (Câu hỏi 5) để LAN không làm cạn socket.
- HTTP/1.1, 6 kết nối/host/trình duyệt: SharedWorker dùng 1, còn 5 cho fetch. Dự phòng mỗi tab một luồng chỉ khi không có SharedWorker (không gặp với Chrome/Edge).
- Tắt app (`lifecycle.shutdown`) đóng mọi luồng trước khi đóng server; deploy/restart → client tự nối lại có backoff (tối đa 10 giây) rồi tải lại mọi query đang mở (bắt kịp thay đổi trong lúc mất).
- Nhịp giữ kết nối (comment SSE mỗi 25 giây) để phát hiện client chết và để proxy/antivirus không đóng kết nối nhàn rỗi. Antivirus/proxy có buffer `text/event-stream` trên localhost không: **Cần kiểm chứng** trên máy Windows thật (AC-20).

## Quyết định thiết kế (đề xuất, chốt ở GATE 1; chi tiết ở ADR-0037 Proposed)

- **D-1 Luồng đẩy.** `GET /api/events`, `Content-Type: text/event-stream`, `Cache-Control: no-store`. Message duy nhất: `event: change` + `data: {"topics":["translator.issues",…]}` (chỉ tên chủ đề, không id, không project, không nội dung). Mở luồng gửi `retry: 2000` và một comment; mỗi 25 giây một comment `: ping`. Lỗi trước khi mở luồng trả JSON như mọi `/api/*` (401/403/503).
- **D-2 Chủ đề thay đổi** (`ChangeTopic`, chuỗi `<tool>.<tên>`; tool khai báo chủ đề và người nhận của mình ở composition root, kernel không biết tên chủ đề của tool):

  | Chủ đề | Người nhận | Web tải lại (query key) |
  |---|---|---|
  | `translator.issues` | có tool translator | `["translator","issue-list"]`, `["translator","issue-page"]`, `["translator","backlog"]`; **(103, D-5)** thêm `["translator","unread"]`, `["translator","viewing-project"]` (member biết có bản dịch mới qua chủ đề này) |
  | `translator.projects` | có tool translator | `["translator","viewing-project"]`, `["translator","onboarding"]`, `["translator","backlog"]`, `["translator","issue-list"]` |
  | `translator.unread` | chỉ admin. **(103, D-5)** loại `toolTarget`: tín hiệu có đích → người được nhắm nếu có translator (kể cả member); không đích → chỉ admin (như trên) | `["translator","unread"]`, `["translator","viewing-project"]`, `["translator","issue-list"]`, `["translator","issue-page"]` |
  | `translator.queue` | chỉ admin | `["translator","queue"]` |
  | `translator.status` | chỉ admin | `["translator","status"]`, `["translator","status-summary"]` |
  | `admin.members` | chỉ admin | `["admin","members"]` |
  | `admin.invites` | chỉ admin | `["admin","invites"]`, `["admin","grantable-tools"]` |
  | `admin.aiSettings` (068) | chỉ admin | `["admin","ai-settings"]` |
  | `app.session` | chỉ kết nối được nhắm | `["app","session"]` rồi mọi query đang mở |

- **D-3 Nguồn tín hiệu** (port `ChangeSignals.signal(topics, audience?)` ở `apps/app/src/shared/ports/`, chỉ ghi vào bộ nhớ, an toàn khi gọi trong transaction):

  | Nguồn | Chủ đề |
  |---|---|
  | `IssueDiscovered`, `ContentChanged`, `IssueTranslationCancelled` (handler của bus) | `translator.issues`, `translator.queue` |
  | `TranslationReady` | `translator.issues`, `translator.unread`, `translator.queue`, `translator.status` (không đích; 103: `translator.unread` vì vậy chỉ tới admin, member tải lại chuông qua `translator.issues`) |
  | Job dịch đổi trạng thái (nhận chạy, lỗi, hẹn thử lại, xong, huỷ) trong `TranslationWorker` | `translator.issues`, `translator.queue`, `translator.status` |
  | Xong một vòng poll (mọi kết quả, kể cả FAIL/BASELINE; cùng chỗ `translationWorker.nudge()`) | `translator.issues`, `translator.projects`, `translator.queue`, `translator.status` |
  | Kiểm môi trường xong lúc khởi động (nhánh thật) | `translator.status` |
  | Route `write` 2xx của tool T | mọi chủ đề của T (lọc theo người nhận) |
  | Route `self` 2xx của tool T | mọi chủ đề của T, **chỉ** các kết nối của chính người gọi (103: `PUT` đọc/chưa đọc/tất cả của translator → người gọi nhận cả `translator.unread`, kể cả member) |
  | Route ghi 2xx của tool `app` hoặc `admin` | `admin.members`, `admin.invites`, `admin.aiSettings` (068) + kiểm lại mọi kết nối (D-6) |
  | GET, response 4xx/5xx | không phát |

- **D-4 Gộp và phát sau transaction.** Tín hiệu gom trong 200 ms rồi phát một message mỗi kết nối, chủ đề không trùng, thứ tự cố định. Phát luôn chạy ở tick sau (không ghi socket trong handler của bus, giữ luật ADR-0011). Transaction rollback sau khi đã ghi nhận tín hiệu → tải lại thừa một lần, vô hại.
- **D-5 Người nhận.** Mỗi kết nối nhớ `userId`, phiên, vai trò, tool được cấp lúc mở và sau mỗi lần kiểm lại. Lọc theo vai trò + tool, **không** theo project (Câu hỏi 4).
- **D-6 Kiểm lại kết nối.** `revalidate()`: đọc lại phiên của từng kết nối (cùng `ResolveSession` của cổng phiên) + vai trò/quyền; phiên không còn hiệu lực hoặc buộc đổi mật khẩu → đóng luồng; vai trò/tool/phạm vi project đổi → gửi `app.session` cho kết nối đó. Chạy sau route ghi 2xx của `app`/`admin`, sau route harness danh tính, và mỗi nhịp giữ kết nối.
- **D-7 Client.** Một module `shared/api/change-feed` ở web: SharedWorker (`name: "bridge-change-feed"`) đọc luồng bằng `fetch` + đọc stream (không dùng `EventSource`, để phân biệt 401/403/503 với lỗi mạng), chuyển `{ topics }` và trạng thái (`connecting` | `open` | `closed` | `unauthenticated`) cho mọi tab qua `port`. Không có SharedWorker → cùng code chạy trong tab. Nối lại: backoff 1, 2, 4, 8, rồi 10 giây (có jitter); 401/403 → dừng tới khi tab báo `reconnect` (sau đăng nhập, đổi mật khẩu, đăng xuất). Đăng nhập/đăng xuất thành công → tab gửi `reconnect` để luồng mang cookie phiên mới.
- **D-8 Tải lại và poll dự phòng.** Tab nhận chủ đề → `invalidateQueries` các key ở D-2 với `cancelRefetch: false` (không huỷ lần tải đang chạy); query không tồn tại hoặc bị tắt (member: queue/status/unread/onboarding) không gửi request. Tab ẩn chỉ đánh dấu cũ, tải lại khi hiện lại (đã có `refetchOnWindowFocus`). Chuyển sang `open` sau khi mất kết nối, hoặc nhận `closed`/`unauthenticated` → tải lại mọi query đang mở (bắt kịp, và để 401 dẫn về `/login`). `refetchInterval` của `usePolledQuery`: **60 giây** khi luồng `open`, **30 giây** khi không (Câu hỏi 1). `REFRESH_INTERVAL_MS = 3000` bị bỏ. Tên `usePolledQuery`/`Polled` giữ nguyên (đổi tên là việc riêng, tránh diff lớn).
- **D-9 Harness** như mục 2 ở trên.
- **D-10 Số đo.** `RequestRateMeter`: đếm request `/api/*` (trừ `/api/events`; không tính `/__test__/*`, file tĩnh) trong cửa sổ trượt 60 giây theo đồng hồ đơn điệu của process (không theo `Clock` domain, để đồng hồ giả của harness không làm sai); request/giây = số đếm / 60. Số kết nối đẩy = số luồng đang mở. `GET /api/status` (adminOnly, 061) thêm `push: { connections, requestsPerSecond }` qua dep do composition root cấp (tool không import `server/`).
- **D-11 Không log mỗi kết nối**, không thêm tiền tố log (Câu hỏi 10). Không migration, không bảng mới.

## Acceptance criteria

```gherkin
Scenario: AC-1 Không còn poll 3 giây, thay đổi nền vẫn hiện ngay
  Given admin mở Inbox, issue A đã dịch hiện trên danh sách, chuông hiện 1
  And trang đã tải xong và luồng đẩy đã mở
  When trang để yên 10 giây
  Then trình duyệt không gửi request nào tới /api/issues, /api/unread, /api/viewing-project, /api/status/summary
  When một vòng poll phát hiện issue B mới và hàng đợi dịch xong B (harness runPoll + runTranslation)
  Then trong 10 giây, không tải lại trang, Inbox có dòng B với tiêu đề "[vi] …" và chuông hiện 2

Scenario: AC-2 Thao tác ở tab này cập nhật tab khác của cùng người dùng
  Given admin mở Inbox ở tab 1 và tab 2 cùng trình duyệt, issue A chưa đọc, chuông hai tab đều hiện 1
  When ở tab 1 admin bấm "Đánh dấu đã đọc" trên dòng A
  Then trong 10 giây, không tải lại, chuông của tab 2 không còn số và dòng A ở tab 2 không còn dấu chưa đọc
  When ở tab 1 admin đổi project đang xem sang project thứ hai
  Then trong 10 giây, ô project đang xem trên sidebar của tab 2 hiện tên project thứ hai

Scenario: AC-3 Một kết nối đẩy cho mọi tab của một trình duyệt
  Given admin mở 3 tab cùng trình duyệt: Inbox, Backlog, /status
  Then harness báo đúng 1 kết nối đẩy, của admin
  And khối "Cập nhật đẩy" trên /status hiện số kết nối 1 (sau khi tải lại /status)
  When member M đăng nhập ở một trình duyệt khác và mở Inbox
  Then harness báo 2 kết nối: một của admin, một của M
  When trình duyệt của M đóng
  Then trong 10 giây harness báo lại 1 kết nối

Scenario: AC-4 Tín hiệu chỉ chứa tên chủ đề, không chứa dữ liệu
  Given admin mở Inbox và một luồng /api/events mở trong trang ghi lại mọi message nhận được
  When issue có tiêu đề "新しい課題X" (node id I_X) được phát hiện và dịch xong
  Then mọi message nhận được có data là JSON đúng dạng {"topics":[...]} và mỗi phần tử là một chủ đề trong bảng D-2
  And không message nào chứa "I_X", "新しい課題X", "[vi]", tên project hay số issue

Scenario: AC-5 Member không nhận chủ đề vận hành, quản trị; người không có translator không nhận chủ đề translator
  Given member M có translator (board P1), member N không có tool nào, và admin; mỗi người một luồng /api/events ghi lại message
  When harness phát tín hiệu translator.issues, translator.unread, translator.queue, translator.status, admin.members
  Then luồng của admin nhận đủ năm chủ đề
  And luồng của M chỉ nhận translator.issues
  And luồng của N không nhận chủ đề nào

Scenario: AC-6 Member không gọi API chỉ admin khi có tín hiệu
  Given member M mở Inbox (board P1)
  When harness phát tín hiệu "all" hai lần, cách nhau 1 giây
  Then trong 5 giây sau đó trình duyệt của M không gửi request nào tới /api/queue, /api/status, /api/status/summary, /api/unread, /api/onboarding, /api/admin/*
  And trình duyệt của M có tải lại /api/issues ít nhất một lần

Scenario: AC-7 Luồng đẩy qua cùng cổng phiên, quyền và Host
  When gọi GET /api/events không có cookie phiên
  Then nhận 401 {"error":"unauthenticated"}
  When gọi GET /api/events bằng phiên của tài khoản vừa bị đặt lại mật khẩu (buộc đổi)
  Then nhận 403 {"error":"password_change_required"}
  When gọi GET /api/events với header Host "evil.example"
  Then nhận 403 {"error":"forbidden_host"}
  When app chưa có admin (setup_required) và gọi GET /api/events
  Then nhận 401 {"error":"setup_required"}

Scenario: AC-8 Phiên bị khoá khi trang đang mở thì về trang đăng nhập không cần thao tác
  Given member M đang mở Inbox (không tải lại trang trong suốt kịch bản)
  When admin khoá M trên màn Thành viên ở trình duyệt khác
  Then trong 10 giây trang của M chuyển tới /login?redirect=%2F
  And harness không còn kết nối đẩy nào của M

Scenario: AC-9 Quyền đổi trên màn Thành viên khi trang member đang mở
  Given member M được cấp board P1, đang mở Inbox thấy issue của P1 (không tải lại trang)
  When admin sửa quyền của M thành chỉ board P2 trên màn Thành viên ở trình duyệt khác
  Then trong 10 giây ô project đang xem của M hiện tên P2 và Inbox của M chỉ có issue của P2
  When admin thu hồi mọi tool của M
  Then trong 10 giây trang của M hiện trang chưa được cấp quyền

Scenario: AC-10 Đăng xuất rồi đăng nhập người khác trong cùng trình duyệt
  Given admin mở Inbox ở tab 1 và tab 2 cùng trình duyệt, harness báo 1 kết nối của admin
  When ở tab 1 admin đăng xuất, rồi đăng nhập bằng member M
  Then trong 10 giây harness báo đúng 1 kết nối từ trình duyệt này và kết nối đó là của M
  And tab 2 chuyển tới /login hoặc hiện giao diện của M (không còn dữ liệu chỉ admin)

Scenario: AC-11 Mất kết nối đẩy, nối lại và bắt kịp thay đổi trong lúc mất
  Given admin mở Inbox, issue A đã hiện
  When harness bật từ chối kết nối và đóng mọi luồng
  And trong lúc đó một vòng poll phát hiện issue B và hàng đợi dịch xong B
  And harness tắt từ chối kết nối
  Then trong 15 giây, không tải lại trang, harness báo lại 1 kết nối của admin
  And Inbox có dòng B với tiêu đề "[vi] …"

Scenario: AC-12 Trang tình trạng hiện số kết nối đẩy và request/giây
  Given admin mở /status
  Then khối "Cập nhật đẩy" (status-push) hiện số kết nối đẩy là số nguyên ≥ 1
  And hiện request/giây là số không âm, một chữ số thập phân, dấu phẩy thập phân, kèm ghi chú cửa sổ 60 giây
  And GET /api/status trả "push": { "connections": <số nguyên>, "requestsPerSecond": <số> }
  And member vẫn nhận 403 ở GET /api/status (061, không đổi)

Scenario: AC-13 Nguồn tín hiệu ra đúng chủ đề (unit)
  Given trạm đẩy giả ghi lại tín hiệu
  Then mỗi nguồn trong bảng D-3 phát đúng tập chủ đề của nó
  And route write 2xx của translator phát mọi chủ đề translator; route self 2xx chỉ tới kết nối của người gọi
  And GET, response 4xx, 5xx không phát gì
  And route ghi 2xx của app/admin phát admin.members, admin.invites và gọi kiểm lại kết nối

Scenario: AC-14 Gộp tín hiệu và phát sau transaction (unit)
  When ba tín hiệu {translator.issues}, {translator.queue, translator.issues}, {translator.status} được ghi nhận trong 200 ms
  Then mỗi kết nối nhận đúng một message {"topics":["translator.issues","translator.queue","translator.status"]}
  And ghi nhận tín hiệu bên trong UnitOfWork.run không ghi gì ra socket trước khi run trả về

Scenario: AC-15 Lọc người nhận và kiểm lại kết nối (unit)
  Then bảng người nhận D-2 áp đúng cho admin, member có translator, member không tool
  And kiểm lại: phiên bị thu hồi, hết hạn hoặc buộc đổi mật khẩu → luồng đóng; vai trò, tool hoặc phạm vi project đổi → kết nối đó nhận app.session; không đổi → không nhận gì

Scenario: AC-16 Đếm request/giây (unit)
  Given đồng hồ đơn điệu giả
  When có 120 request /api/* trong 60 giây gần nhất và 30 request cũ hơn 60 giây
  Then requestsPerSecond = 2
  And request /api/events, /__test__/*, file tĩnh không được đếm

Scenario: AC-17 Giới hạn và vòng đời kết nối (unit)
  Given một người dùng đã có 10 kết nối đẩy mở
  When người đó mở kết nối thứ 11
  Then nhận 503 {"error":"push_unavailable"} và 10 kết nối cũ không bị ảnh hưởng
  And tổng 100 kết nối thì kết nối thứ 101 cũng nhận 503
  And mỗi 25 giây mỗi luồng nhận một comment giữ kết nối; ghi lỗi thì kết nối bị bỏ khỏi trạm
  And tắt app đóng mọi luồng trước khi đóng server HTTP, không chờ treo

Scenario: AC-18 Client: tải lại theo chủ đề, poll dự phòng, nối lại (unit)
  Then mỗi chủ đề D-2 ánh xạ đúng tập query key; chủ đề lạ bị bỏ qua không lỗi
  And chu kỳ dự phòng là 60 000 ms khi luồng open, 30 000 ms khi connecting, closed hoặc unauthenticated
  And backoff nối lại là 1, 2, 4, 8, 10, 10… giây (±20% jitter); 401/403 dừng nối lại tới khi có reconnect
  And chuyển về open sau khi mất, hoặc sang closed/unauthenticated → tải lại mọi query đang mở
  And tab ẩn nhận chủ đề chỉ đánh dấu query cũ, không gửi request
  And không có SharedWorker → dùng luồng trong tab, cùng hành vi

Scenario: AC-19 Hồi quy: toàn bộ e2e đã khoá xanh
  Given relock đã duyệt cho 006b-read-state (AC-A8, AC-A9, AC-A15) và 008-issue-page (AC-28)
  Then pnpm verify xanh, không spec đã khoá nào khác đổi nội dung

Scenario: AC-20 Bảng kiểm Windows (thủ công, máy thật, chạy nền)
  Given app chạy nền bằng service trên Windows, admin mở Chrome hoặc Edge
  Then mở 3 tab → /status hiện 1 kết nối đẩy; mở thêm trình duyệt thứ hai → 2
  And một issue thật được dịch xong → Inbox đang mở hiện bản dịch trong 5 giây, không tải lại (luồng không bị antivirus/proxy buffer)
  And bridge-tools.cmd restart → trong 30 giây các tab đang mở tự nối lại (/status hiện lại số kết nối) và tiếp tục cập nhật
  And để yên một tab Inbox 2 phút → request/giây trên /status ≤ 0,1 (trước 052: khoảng 1,3 mỗi tab)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-2 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-3 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-4 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-5 | e2e (+ unit AC-15) | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-6 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-7 | e2e (API) | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-8 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-9 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-10 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-11 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-12 | e2e | `e2e/specs/052-sse-push-updates.spec.ts` |
| AC-13 | unit | `apps/app/src/server/push/*.test.ts`, `apps/app/src/composition-root.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-14 | unit | `apps/app/src/server/push/push-hub.test.ts` |
| AC-15 | unit | `apps/app/src/server/push/push-hub.test.ts` |
| AC-16 | unit | `apps/app/src/server/push/request-rate-meter.test.ts` |
| AC-17 | unit (+ tích hợp `serve()` thật) | `apps/app/src/server/push/push-api.test.ts`, `apps/app/src/lifecycle.test.ts` |
| AC-18 | unit | `apps/app/web/src/shared/api/change-feed/*.test.ts`, `apps/app/web/src/shared/api/polled.test.ts` |
| AC-19 | hồi quy | `pnpm verify` |
| AC-20 | thủ công | `docs/product/tools/translator/README.md` mục "Bảng kiểm Windows" (hoặc `docs/operations/README.md`) |

Ghi chú cho e2e-writer:
- Không dùng `page.route`/`page.on("request")` cho traffic của luồng đẩy (worker không lộ ra Playwright). Đếm/ngắt kết nối bằng harness; xem nội dung luồng bằng `EventSource` mở trong trang (`page.evaluate`), mỗi người một `BrowserContext`.
- AC-1 "để yên 10 giây": đếm request bằng `page.on("request")` (fetch của tab vẫn thấy được). Đợi luồng mở trước khi đếm: `expect.poll(() => harness.pushConnections())`.
- Trang không ở trước trong headless có `visibilityState = "visible"` không: **Cần kiểm chứng** khi viết AC-2; nếu không thì `bringToFront()` tab 2 trước khi kiểm (vẫn không tải lại).

## E2E đã khoá bị ảnh hưởng (relock dự kiến)
- `e2e/specs/006b-read-state.spec.ts`: helper `waitTwoBellRefreshes` (AC-A8, AC-A9, AC-A15).
- `e2e/specs/008-issue-page.spec.ts`: AC-28.
Lý do và cách sửa: bảng ở mục "Trả lời các câu hỏi của epic", ý 3B. Hành vi người dùng không đổi; chỉ đổi cách test kích một lần tải lại (thay "chờ nhịp poll" bằng `harness.signalChange`). Cần user/orchestrator duyệt trước `pnpm e2e:lock`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): Luồng đẩy, Tín hiệu thay đổi, Chủ đề thay đổi, Trạm đẩy, Kết nối đẩy, Kiểm lại kết nối, Poll dự phòng, Request/giây.
- Aggregate / invariant / event: không đổi. Không domain event mới. Bất biến mới (hạ tầng): tín hiệu không bao giờ chứa dữ liệu; chủ đề vận hành/quản trị không bao giờ gửi cho phiên member; luồng của phiên không còn hiệu lực bị đóng.
- Port mới: `ChangeSignals` (`apps/app/src/shared/ports/change-signals.port.ts`): `signal(topics, target?)`, đồng bộ, không I/O, gọi được trong transaction.
- ADR: `docs/architecture/adr/0037-push-change-signals-sse-shared-worker.md` (Proposed).
- `context-map.md`: thêm quy tắc "Tín hiệu thay đổi cho UI" (đã thêm).

## UI (nếu có)
Chờ bước design. Phạm vi: một khối trên `/status` (đặt sau các khối hiện có, cùng kiểu `StatusSection`), tên đề xuất "Cập nhật đẩy". `data-testid` đề xuất: `status-push` (khối), `status-push-connections` (số kết nối), `status-push-rate` (request/giây). Không có trạng thái lỗi riêng (lỗi tải `/api/status` dùng trạng thái có sẵn của trang). Không thêm chỉ báo ở màn khác.

## Ngoài phạm vi
- Lọc tín hiệu theo project/board của member (Câu hỏi 4).
- Đổi tên `usePolledQuery`/`Polled`.
- Màn Thành viên/Link mời tự cập nhật theo tín hiệu ngoài những gì D-2/D-3 cho sẵn (đã có tải lại khi focus); không thêm AC cho hai màn này ngoài unit AC-13.
- WebSocket, HTTP/2, Service Worker, push khi đóng mọi tab.
- Chỉ báo "mất kết nối cập nhật" trên UI (Câu hỏi 6).
- Log từng kết nối, tiền tố log mới.
- Mở LAN (032).

## Câu hỏi mở
Mỗi câu kèm khuyến nghị mặc định để orchestrator chốt.
- [x] **1. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Chu kỳ poll dự phòng.** Khuyến nghị: **60 giây khi luồng mở, 30 giây khi mất luồng**. Hệ quả: trạng thái suy từ thời gian (vd "Poll đang trễ" trên `/status`) ở production cập nhật chậm nhất 60 giây (trước: 3 giây); không có tín hiệu nào cho việc "thời gian trôi".
- [x] **2. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Hướng client.** Khuyến nghị: **SharedWorker + dự phòng luồng trong tab**, không BroadcastChannel + Web Locks (đã chạy thử, lý do ở mục 1 trên).
- [x] **3. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Relock 006b-read-state (AC-A8, AC-A9, AC-A15) và 008-issue-page (AC-28).** Khuyến nghị: **đồng ý**, thay chờ nhịp poll bằng `harness.signalChange`; không đổi hành vi người dùng.
- [x] **4. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Lọc người nhận theo project của member.** Khuyến nghị: **không ở 052** (chỉ lọc theo vai trò + tool). Hệ quả: member nhận `translator.issues` cả khi thay đổi nằm ở board không được cấp (chỉ biết "có gì đó đổi", không biết gì khác) và tải lại thừa. Xem lại khi có nhiều member hoặc ở story chia sẻ tiếp theo.
- [x] **5. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Giới hạn kết nối.** Khuyến nghị: **10 mỗi người dùng, 100 tổng**, vượt → `503 push_unavailable` (client dùng poll dự phòng).
- [x] **6. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Chỉ báo mất kết nối trên UI.** Khuyến nghị: **không** (lỗi tải đã có `refreshError` "Không cập nhật được, đang thử lại…"; khi luồng mất mà API vẫn chạy, poll dự phòng 30 giây lo phần còn lại).
- [x] **7. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Định nghĩa request/giây.** Khuyến nghị: **mọi request `/api/*` trừ `/api/events`, cửa sổ trượt 60 giây, 1 chữ số thập phân**, đếm cả request bị 401/403.
- [x] **8. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Tách story.** Khuyến nghị: **không tách**; nếu implement vượt 1,5 ngày thì tách khối `/status` (AC-12, AC-16) thành 052b.
- [x] **9. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Tab ẩn.** Khuyến nghị: **không tải lại khi ẩn, tải lại khi hiện lại** (giữ ngữ nghĩa "dừng khi tab ẩn" của poll cũ).
- [x] **10. (Chốt: theo khuyến nghị — orchestrator, quyền uỷ campaign) Log.** Khuyến nghị: **không log mỗi kết nối, không tiền tố mới**; số đo xem trên `/status`.

## Cần kiểm chứng
1. `streamSSE` của Hono 4.13 + `@hono/node-server` 1.19: phát hiện client ngắt (`stream.onAbort`), header CSP/`Cache-Control` có trên response stream, `server.close()` không treo khi còn luồng. Cách: test tích hợp với `serve()` thật trên cổng tạm, `fetch` luồng rồi `abort`, kiểm trạm đếm về 0 (bước 3 kế hoạch).
2. `fetch` + đọc stream trong SharedWorker gửi cookie phiên (same-origin mặc định gửi cookie). Cách: AC-3 tự chứng minh (harness thấy `userId` đúng); thử nhanh trước khi viết worker.
3. Vite 6 build `new SharedWorker(new URL("./x.ts", import.meta.url), { type: "module" })` ra file cùng origin, chạy dưới CSP hiện có (đã thử worker script thường dưới `default-src 'self'`, chưa thử module worker build bằng Vite). Cách: `pnpm e2e` AC-3.
4. Trang không ở trước trong headless có `visibilityState = "visible"` (ảnh hưởng AC-2). Cách: e2e-writer chạy thử.
5. Antivirus/proxy trên Windows không buffer `text/event-stream` ở `localhost`. Cách: AC-20.

## Kế hoạch implement
(Mỗi bước một commit `feat(platform): … (052)`, TDD.)
1. **Port + trạm đẩy (thuần, không HTTP).** `shared/ports/change-signals.port.ts`; `server/push/push-hub.ts`: đăng ký chủ đề + người nhận, ghi nhận tín hiệu, gộp 200 ms (bộ hẹn giờ tiêm vào), lọc người nhận, đích "chỉ người dùng X", `revalidate(resolve)`, giới hạn 10/100, nhịp giữ kết nối. Unit AC-14, AC-15, phần giới hạn AC-17.
2. **`RequestRateMeter`** (`server/push/request-rate-meter.ts`, đồng hồ đơn điệu tiêm vào). Unit AC-16.
3. **Route `GET /api/events`** (`server/push/push-api.ts`, `streamSSE`, `{ tool: "app", access: "read" }`), middleware đếm request trong `server/app.ts`, cập nhật bảng `api-route.test.ts`; test tích hợp `serve()` thật (Cần kiểm chứng 1); lifecycle đóng luồng trước `closeServer`. Unit AC-7 (phần server), AC-17.
4. **Phát sau route ghi** trong `createApiRouter` (2xx của `write`/`self`, theo tool; `app`/`admin` → kiểm lại kết nối). Unit AC-13 (phần route).
5. **Nguồn translator** ở composition root (cả nhánh thật lẫn fake): handler bus cho bốn domain event, `TranslationWorker` nhận `ChangeSignals` (đổi trạng thái job), sau vòng poll (cùng chỗ `nudge`), kiểm môi trường lúc khởi động; khai báo chủ đề + người nhận của translator và `admin`. Unit AC-13.
6. **`/api/status` thêm `push`** (dep `pushMetrics()` như `buildInfo`), cập nhật `queries/status.ts` + test. Unit phần dữ liệu AC-12.
7. **Harness** `test-harness/push.ts` + tự phát theo D-9 ở route harness; `Harness` thêm `signalChange`, `pushConnections`, `dropPushConnections`, `refusePush`; cập nhật bảng trong `docs/architecture/testing-harness.md`.
8. **Web `shared/api/change-feed/`**: hàm thuần (ánh xạ chủ đề → key, chu kỳ theo trạng thái, backoff, đọc SSE từ stream), SharedWorker + dự phòng trong tab, hook lắp ở `main.tsx`/`app/` (đăng ký `invalidateQueries`, `reconnect` sau đăng nhập/đăng xuất/đổi mật khẩu). Unit AC-18.
9. **`usePolledQuery` đọc chu kỳ từ trạng thái luồng**, bỏ `REFRESH_INTERVAL_MS = 3000`. Chạy toàn bộ e2e: chỉ 006b (3 test) và 008 AC-28 được phép đỏ (chờ relock đã duyệt).
10. **UI khối "Cập nhật đẩy"** trên `/status` theo design. E2E AC-12.
11. **Docs:** hướng dẫn tool translator (màn `/status`, bảng kiểm Windows AC-20, ADR liên quan), `apps/app/src/CLAUDE.md` (bản đồ `server/push/`, luật route ghi phát tín hiệu), `apps/app/web/CLAUDE.md` (`shared/api/change-feed`), `docs/architecture/overview.md` (một dòng), `docs/operations/README.md` nếu bảng kiểm đặt ở đó.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 20 AC (12 e2e, 6 unit, 1 hồi quy, 1 thủ công), Cần UI: có, nhỏ (khối "Cập nhật đẩy" trên `/status`). Đã chạy thử SharedWorker trên Playwright 1.63/Chromium headless: một kết nối cho nhiều tab cùng context, worker không lộ ra `page.route`/`page.on("request")`/`setOffline` → kiểm qua harness `/__test__/push/*`. Relock dự kiến: 006b-read-state (AC-A8, A9, A15), 008-issue-page (AC-28). ADR-0037 Proposed. Sửa `ubiquitous-language.md`, `context-map.md`. 10 câu hỏi mở, đều có khuyến nghị |
| GATE 1 | 2026-12-09 | Orchestrator duyệt theo quyền uỷ campaign share-members: chốt cả 10 câu hỏi mở theo khuyến nghị (gồm relock 006b AC-A8/A9/A15 và 008 AC-28; member nhận tín hiệu `translator.issues` không lọc theo board — chấp nhận, xem lại sau). Spec → approved |
| 2 Design | 2026-12-09 | Bỏ designer: UI chỉ một khối số liệu trên `/status` (admin), theo khuôn khối có sẵn của trang; chụp màn thật trước khi đóng story |
| 3 Khoá e2e | 2026-12-09 | 12 test AC-1..AC-12 đỏ đúng lý do (thiếu `/api/events`, harness `/__test__/push/*`); relock 006b AC-A8/A9/A15 + 008 AC-28 (thay chờ nhịp poll bằng `harness.signalChange`). Orchestrator duyệt GATE 3 theo quyền uỷ, chạy `pnpm e2e:lock`. Lưu ý cho implementer: AC-7 ca Host giả chưa kiểm được Playwright có gửi header `Host` hay không |
| 4 Implement | 2026-12-09 | 4 lượt implementer (c9f80f7…b7ad7a4). Orchestrator bác độ trễ 1,2 s khởi động worker (né `networkidle`), thay bằng relock 052 AC-1/AC-6 chờ `/api` yên (41cfaf7) |
| 5 Verify | 2026-12-09 | `pnpm verify` xanh: 2597 unit, lock OK (30 file), 274 e2e |
| 6 Review | 2026-12-09 | Reviewer APPROVE, không must-fix. Sửa 2 should-fix (đăng xuất `setAnonymous` → reconnect; test nhánh không SharedWorker + port hub) và nit 1,2,3,5,6 (b9854cc, 0b5a61d, ff79039); nit 4 (tab mới nhập worker tải lại một lượt) chấp nhận |
| 6b Hồi quy | 2026-12-09 | Verify sau review đỏ chập chờn 061 AC-7: lô tín hiệu `all` từ route harness identity tới trang admin cũ trước khi `goto` commit. Sửa harness: route `identity/{accounts,sessions,access,reset-password}` chỉ phát `admin.*` + kiểm lại kết nối như route thật (f2ea077); D-9 tinh chỉnh, orchestrator duyệt theo quyền uỷ |
| 7 Đóng | 2026-12-09 | `pnpm verify` xanh: 2608 unit, lock OK, 274 e2e. ADR-0037 → Accepted (quyền uỷ campaign). Ảnh `/status` đã gửi user. Không PR (campaign) |
