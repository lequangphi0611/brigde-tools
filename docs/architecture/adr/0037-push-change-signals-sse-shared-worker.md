# ADR-0037: Đẩy tín hiệu thay đổi qua SSE, một SharedWorker mỗi trình duyệt, poll chậm dự phòng

- Trạng thái: Accepted
- Ngày: 2026-12-09
- Liên quan: story 052 (spec `docs/features/052-sse-push-updates/spec.md`), 032 (mở LAN); ADR-0011 (bus đồng bộ trong transaction), ADR-0014 (Host allowlist, CSP), ADR-0017 (`createApiRouter`, TanStack Query), ADR-0030 (phiên), ADR-0031 (quyền, đọc lại mỗi request), ADR-0035 (khoá thu hồi phiên)

## Bối cảnh
- Web tự cập nhật bằng `usePolledQuery`: `refetchInterval` 3 giây cho 8 hook (Inbox, trang issue, Backlog, project đang xem, chuông, huy hiệu tình trạng, Hàng đợi, Tình trạng). Một tab Inbox của admin gửi khoảng 1,3 request/giây khi hiện. Mở LAN (032) nhân số này theo số người và số tab.
- Server là một process Node trên laptop Windows, HTTP/1.1 (trình duyệt giới hạn 6 kết nối/host), `node:sqlite` đồng bộ, bus domain event đồng bộ trong transaction (ADR-0011).
- Domain event hiện có (`IssueDiscovered`, `ContentChanged`, `TranslationReady`, `IssueTranslationCancelled`, `FirstAdminCreated`) không phủ hết thay đổi UI thấy được (job đổi trạng thái, bản ghi poll, đọc/chưa đọc, tạm dừng, kiểm môi trường, quyền, phiên).
- Dữ liệu phải luôn đi qua API có cổng phiên/quyền (030, 031, 061); member không được thấy dữ liệu vận hành.
- E2E chạy Playwright Chromium headless. Đã chạy thử (Playwright 1.63, headless shell 1243): SharedWorker chạy, nhiều trang cùng `BrowserContext` dùng chung một kết nối, context khác có worker riêng; request của worker không hiện ở `page.on("request")`, không chặn được bằng `page.route`/`context.route`, `setOffline` không cắt luồng của worker.

## Các lựa chọn
- **Kênh đẩy:** (a) SSE; (b) WebSocket; (c) long-poll. (a) một chiều đúng nhu cầu, chạy trên HTTP/1.1 và Hono có sẵn `streamSSE`, đi qua đúng middleware Host/CSP và cổng phiên như mọi `/api/*`.
- **Nội dung message:** (a) dữ liệu đã đổi; (b) chỉ tên chủ đề, client tải lại qua API. (a) phải lặp lại logic lọc quyền/phạm vi ở luồng.
- **Một kết nối cho mọi tab:** (a) mỗi tab một luồng; (b) SharedWorker; (c) BroadcastChannel + Web Locks (một tab giữ luồng). (a) cạn 6 kết nối/host khi mở nhiều tab. (c) phải bầu và chuyển giao tab giữ luồng, tab nền bị hạn chế timer.
- **Nguồn tín hiệu:** (a) chỉ domain event; (b) thêm domain event cho mọi thay đổi; (c) ba nguồn: domain event + route ghi thành công + mốc của tiến trình nền, qua một port kỹ thuật.
- **Lọc người nhận:** (a) không lọc; (b) theo vai trò + tool; (c) thêm theo project.
- **Dự phòng:** (a) bỏ hẳn poll; (b) poll chậm (60 giây khi có luồng, 30 giây khi mất).

## Quyết định
1. **SSE, message chỉ chứa tên chủ đề.** `GET /api/events` (`{ tool: "app", access: "read" }` qua `createApiRouter`, nên qua cổng phiên + cổng phân quyền + Host + CSP). Message: `event: change`, `data: {"topics":[…]}`. Comment giữ kết nối mỗi 25 giây.
2. **Chủ đề thay đổi** là chuỗi `<tool>.<tên>`; mỗi tool khai báo chủ đề và người nhận (`admin` hoặc "có tool") ở composition root; kernel không biết tên chủ đề của tool. `app.session` là chủ đề nền tảng chỉ gửi cho một kết nối.
3. **Port `ChangeSignals`** (`shared/ports`): `signal(topics, target?)` đồng bộ, chỉ ghi vào bộ nhớ, gọi được trong transaction. **Trạm đẩy** (`server/push`) gộp tín hiệu 200 ms và ghi socket ở tick sau, nên handler của bus vẫn không làm I/O (ADR-0011). Rollback sau khi đã ghi nhận chỉ gây một lần tải lại thừa.
4. **Ba nguồn (c):** handler bus cho domain event có sẵn; `createApiRouter` phát sau route `write` 2xx (mọi chủ đề của tool) và `self` 2xx (chỉ kết nối của người gọi); `TranslationWorker` (đổi trạng thái job) và vòng poll (cùng chỗ đánh thức worker). Không thêm domain event chỉ để báo UI.
5. **Kiểm lại kết nối** sau route ghi 2xx của `app`/`admin`, sau route harness danh tính và mỗi nhịp giữ kết nối: phiên không còn hiệu lực hoặc buộc đổi mật khẩu → đóng luồng; vai trò/tool/phạm vi đổi → gửi `app.session` cho kết nối đó.
6. **Lọc (b):** chủ đề vận hành/quản trị không bao giờ gửi cho member; chủ đề translator khác chỉ gửi cho người có tool. Không lọc theo project ở 052.
7. **Client:** SharedWorker đọc luồng bằng `fetch` + stream (phân biệt 401/403/503 với lỗi mạng, điều `EventSource` không làm được), chuyển chủ đề và trạng thái luồng cho các tab qua `port`; không có SharedWorker thì cùng code chạy trong tab. Nối lại có backoff tối đa 10 giây; 401/403 dừng tới khi tab báo nối lại (sau đăng nhập/đăng xuất/đổi mật khẩu). Tab `invalidateQueries` theo bảng chủ đề → query key; chuyển trạng thái luồng → tải lại mọi query đang mở. **Bổ sung 196:** quá 10 giây chưa có header trả lời thì coi như `closed` (query tự đọc lại, nối lại có backoff), không ở mãi `connecting`. Vì client có thể huỷ sớm, đường xử lý `/api/events` ở server không được chờ I/O trước khi mở luồng: đã thử, chờ 5 ms là chỗ của kết nối bị huỷ không được trả lại trạm.
8. **Poll dự phòng (b):** `refetchInterval` 60 giây khi luồng mở, 30 giây khi không; bỏ 3 giây.
9. **Giới hạn:** 10 kết nối mỗi người dùng, 100 tổng; vượt → `503 push_unavailable`.
10. **Số đo:** số kết nối đẩy và request `/api/*`/giây (cửa sổ 60 giây, đồng hồ đơn điệu của process) hiện trên `/status` (admin).
11. **Harness:** `/__test__/push/{signal,connections,drop,refuse}`. Route harness đổi trạng thái ngoài luồng ứng dụng tự phát mọi chủ đề + kiểm lại kết nối; route chạy luồng nền thật (poll, dịch) không tự phát, để e2e đã khoá kiểm luôn phần nối dây.

## Hệ quả
- Tải nền khi nhàn rỗi giảm từ khoảng 1,3 request/giây/tab xuống khoảng 0,07 request/giây/tab (một vòng tải lại mỗi 60 giây) cộng một socket mỗi trình duyệt.
- Bỏ sót một nguồn tín hiệu làm màn đứng tới 60 giây; giảm bằng phát thô theo tool ở route ghi và e2e đã khoá làm hồi quy cho nối dây.
- Trạng thái chỉ suy từ thời gian (vd "Poll đang trễ") ở production cập nhật chậm nhất 60 giây.
- Playwright không nhìn/chặn được luồng của worker: test lỗi luồng phải đi qua harness phía server; xem nội dung luồng bằng `EventSource` mở trong trang.
- Sau deploy, worker của bản cũ chạy tới khi đóng hết tab cũ (URL worker có hash nên tab mới dùng worker mới; tạm thời 2 kết nối); chủ đề lạ bị bỏ qua.
- Hai e2e đã khoá chờ đúng nhịp poll định kỳ phải relock (006b-read-state, 008-issue-page AC-28).
- Member biết "có gì đó đổi" ở translator kể cả ở board không được cấp (không biết gì khác); xem lại khi có nhiều member.
- Không migration, không bảng; rollback về bản trước 052 không ảnh hưởng dữ liệu.
- 032 mở rộng allowlist Host thì luồng đẩy theo luôn (middleware chung).
- Hệ quả đã thực hiện (103, ADR-0048): thêm loại người nhận `toolTarget` (tín hiệu có đích → người đó nếu có tool; không đích → chỉ admin) cho `translator.unread`, nên thao tác đọc của một người (route `self`, phát có đích người gọi) chỉ tới các tab của chính họ và 052 AC-5 giữ nguyên. Bản dịch mới (không đích) tới member qua `translator.issues`; web cho chủ đề này tải lại thêm `["translator","unread"]` và `["translator","viewing-project"]`.
