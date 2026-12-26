# ADR-0025: Mở issue dạng panel từ danh sách bằng route masking của TanStack Router

- Trạng thái: Accepted (user duyệt 2026-12-26)
- Ngày: 2026-12-03
- Liên quan: story 027 (spec `docs/features/027-issue-side-panel/spec.md`), story 112 (spec `docs/features/112-issue-panel-non-modal/spec.md`, sửa mục Quyết định 5, xem "Sửa đổi 112"), story 054b (spec `docs/features/054b-sub-issue-panel/spec.md`, bổ sung mục Quyết định 4, xem "Sửa đổi 054b"), ADR-0017 (shell, TanStack Router + Query), ADR-0005/ADR-0016 (toast mở `/issues/<id>`), 006b (mở trang issue là đã đọc)

## Bối cảnh
- Inbox `/`, Backlog `/backlog`, Trang hàng đợi `/queue` đang điều hướng sang trang `/issues/:id`; về lại danh sách thì mất vị trí cuộn và phải dựng lại danh sách.
- User muốn mở issue trong panel bên phải, danh sách vẫn ở sau, nhưng: URL vẫn đổi thành `/issues/:id`; deep link, toast, F5, tab mới → trang đầy đủ như cũ; Back đóng panel; giữ bộ lọc / ô tìm / cuộn.
- `/issues/$id` là URL đã khoá (toast, e2e, `router.test.ts`); không được đổi.
- TanStack Router (code-based) chỉ render một nhánh route khớp với vị trí hiện tại.

## Các lựa chọn
- a. **Route masking:** điều hướng tới route danh sách hiện tại với search thêm tham số ẩn `issue=<id>`, kèm `mask: { to: "/issues/$id", params: { id } }`. Router khớp route danh sách (không unmount), thanh địa chỉ / `history` hiện URL mặt nạ.
- b. Location state `background`: điều hướng thật tới `/issues/$id`, route issue tự render lại danh sách ở dưới. Danh sách đọc search bằng `getRouteApi(<route danh sách>)` sẽ hỏng khi route đó không khớp; sidebar sáng sai mục; F5 vẫn còn `state`.
- c. Route con dưới từng danh sách: một URL không có ba cha; đổi URL issue.
- d. State React + `history.pushState` tự viết: lệch state router, Back/Forward khó đúng.

## Quyết định (đề xuất)
Chọn a.
1. Route danh sách (`/`, `/backlog`, `/queue`) thêm tham số search `issue` (zod, tuỳ chọn, giá trị sai → bỏ). Danh sách render `IssuePanel` khi `issue` có giá trị. Query key danh sách không chứa `issue`.
2. Mở từ danh sách đi qua **một helper** dựng tham số điều hướng (`to`, `search`, `mask`, `unmaskOnReload: true`); `Link` dùng helper có `href` = URL mặt nạ (`/issues/<encodeURIComponent(id)>`), nên mở tab mới ra trang đầy đủ.
3. **Bắt buộc `unmaskOnReload: true`.** Đọc mã `@tanstack/router-core@1.171.39` (`dist/esm/router.js`, `commitLocation` và `parseLocation`): vị trí thật được cất trong `history.state.__tempLocation`; `history.state` còn qua reload; nếu `__tempKey` rỗng (mặc định `unmaskOnReload: false`) thì sau reload router dùng lại vị trí thật → F5 hiện lại danh sách + panel. Với `true`, `__tempKey` = khoá ngẫu nhiên của instance router, reload tạo khoá mới nên bỏ `__tempLocation` → render `/issues/<id>` = trang đầy đủ.
4. Chuyển issue trong panel (j/k) điều hướng như mở nhưng `replace: true`; đóng panel lùi lịch sử khi mục trước là danh sách, ngược lại `navigate` bỏ `issue` với `replace: true`. Mục chuông, toast, deep link vẫn điều hướng thật tới `/issues/$id` (trang đầy đủ).
5. Trang issue tách ruột (`IssueReader`) và hai vỏ (trang đầy đủ `PageLayout`; panel hộp thoại modal, **đã thay bởi "Sửa đổi 112"**: panel không modal). Ruột xếp cột bằng container query thay vì media query theo cửa sổ.

## Hệ quả
- Tốt: danh sách không unmount (giữ cuộn, ô tìm, polling, cache), Back/Forward tự nhiên, sidebar sáng đúng danh sách đang ở sau, URL đã khoá không đổi, e2e đã khoá không phải sửa.
- Xấu: dựa vào masking (ít dùng) và cấu trúc `history.state` nội bộ của TanStack; nâng phiên bản router phải chạy lại e2e Back/F5 của 027 (AC-8, AC-10). Gõ tay `/?issue=<id>` (không mặt nạ) cũng mở panel — chấp nhận. Guard `beforeLoad` của route danh sách chạy ở mỗi lần mở/đóng/j/k: bỏ qua khi `cause === "stay"` (Cần kiểm chứng khi implement).

## Ghi nhận khi triển khai
- `cause === "stay"` của TanStack Router đã được xác nhận: điều hướng giữ nguyên route danh sách (không unmount) khi chỉ đổi search `issue`, nên danh sách giữ cuộn và dữ liệu.
- `unmaskOnReload` phải đặt trong `mask` (không chỉ ở cấp `navigate`): router chỉ đọc nó từ vị trí đã che khi ghi `__tempKey` vào history; đặt sai thì F5 hiện lại danh sách + panel.
- Cờ `issuePanel` trong `router.state.location.state` (mục lịch sử do mở panel tạo ra) phải ép kiểu `as never` vì kiểu `HistoryState` không mở rộng được từ app; đọc cờ từ vị trí thật (`router.state.location`), không phải vị trí mặt nạ. j/k điều hướng bằng `replace: true` qua `issuePanelNav` nên giữ cờ, đóng panel vẫn lùi đúng lịch sử.
- Hiệu ứng mở dùng `clip-path` thay `translateX`, vì e2e đo toạ độ của gốc `issue-panel` ngay khi hiện (transform làm sai toạ độ).
- Ở chế độ "Chỉ tiếng Việt" khi khối đóng đặt `column-gap: 0` để cột Việt không lệch do khoảng cách của cột ẩn.
- j/k: dãy id do trang danh sách truyền vào (`inboxSequence`, `backlogSequence`, `queueSequence`), không vòng ở hai đầu; issue đang xem rời danh sách thì j/k không làm gì; mỗi issue xem qua j/k được đánh dấu đã đọc như mở trang.

## Sửa đổi 112 (2026-12-16)
Story 112 (spec `docs/features/112-issue-panel-non-modal/spec.md`) đảo quyết định modal của 027. ADR vẫn Proposed; route masking (mục 1–3) giữ nguyên.

**Thay mục Quyết định 5** (vỏ panel):
- Panel **không modal** (D-1): portal vào `body`, `role="dialog"` + tên truy cập, không `aria-modal`, không lớp phủ (`--scrim` chỉ còn cho `<dialog>`), không bẫy focus, không `inert` trên `#root`, không khoá cuộn ở bố cục cạnh nhau. Bấm chỗ trống không đóng. Mở: focus vào gốc panel; đóng: focus về link của dòng (nếu còn) hoặc `main`. Đổi issue (j/k, bấm dòng): focus chỉ chuyển vào panel khi focus đang ở chính dòng của issue mới hoặc đã mất, để không giật focus khỏi danh sách.
- Esc (D-5) do một listener `keydown` trên `document` xử lý qua hàm thuần `panelEscapeAction`: đóng trừ khi đang gõ (ô nhập, textarea, contenteditable, IME), có phím bổ trợ, phím lặp, hoặc sự kiện đã bị xử lý (`defaultPrevented`). Chuông (084) chặn lan truyền Esc của nó nên Esc trong chuông không đóng panel.
- Bố cục theo bề rộng cửa sổ (D-2, `panel-layout.ts`, ngưỡng B = 1200px): `side` (≥ B) panel nằm cạnh danh sách, rộng `min(--panel-max, 100% - --sidebar-width - --list-min)`, `<html data-issue-panel="side">` đặt `--page-inset-end` để `main` và hàng banner của tool (092, ngoài `main`) chừa chỗ; `cover` (< B) panel phủ vùng nội dung từ mép trên của `main` (banner của tool vẫn thấy và dùng được), chừa shell (sidebar, chuông), `main` được `inert` và khoá cuộn trang. Gốc panel mang `data-layout`. Sidebar z 42 trên panel z 41: ở ≥ 900px luôn (sidebar `sticky`), ở < 900px chỉ trong lúc panel mở (`html[data-issue-panel]`: thanh trên `sticky; top: 0`). Hàng danh sách co theo container query trên vỏ danh sách (`.list` Inbox, `.page` Backlog, `.group` Hàng đợi, không phải `main`) thay vì media query cửa sổ; ẩn giờ cập nhật của dòng Inbox chỉ khi panel mở.

**Thêm vào mục Quyết định 4** (lịch sử):
- Khi panel **đang mở**, mọi cách mở issue từ danh sách (bấm dòng, "Tải nội dung", "Mở issue bằng URL") và đổi bộ lọc / ô tìm đi qua `issuePanelNav(list, search, id, { panelOpen: true })`: `replace: true`, giữ cờ `issuePanel` (D-3, D-4). Panel chưa mở thì `push` như 027 và ghi search danh sách lúc mở vào `history.state.issuePanelFrom`.
- Đóng theo hàm thuần `closeStrategy(entryState, currentSearch)`: lùi lịch sử khi mục hiện tại do mở panel tạo ra và search danh sách (bỏ `issue`) **chưa đổi** so với lúc mở; ngược lại `navigate` bỏ `issue` với `replace: true`, nên đóng sau khi đổi lọc về danh sách với bộ lọc mới.
- Dòng danh sách dùng `PanelRowLink` (`createLink` với thẻ `<a>` riêng) để gắn `aria-current="true"` cho dòng đang xem, vì `Link` của TanStack tự đặt `aria-current="page"` khi khớp.

**Hệ quả thêm:**
- Bỏ `inert`, bẫy focus, lớp phủ: hai vùng focus (danh sách, panel); Esc phải phân biệt ô nhập. Đổi lại danh sách, ô tìm, bộ lọc, chuông, sidebar dùng được khi panel mở.
- 027 AC-9 (giữ `scrollY` ±1px) là ràng buộc của bố cục cạnh nhau: danh sách co bề rộng làm dòng đổi chiều cao, nên khi đổi bố cục và khi đóng, `scrollY` được ghi lại và đặt lại đồng bộ, `main` tắt `overflow-anchor` trong lúc panel mở (scroll anchoring của trình duyệt có thể dời `scrollY`). Nâng phiên bản router hoặc đổi layout danh sách phải chạy lại 027 AC-9.
- Cửa sổ < 900px: trong lúc panel mở, thanh trên của shell (sidebar, có chuông) `position: sticky; top: 0; z-index: 42`; đỉnh panel ở `cover` = `max(đỉnh main, đáy thanh trên)` (`use-panel-layout.ts`, đo lại khi đổi cỡ, cuộn, đổi bố cục thân trang). Trang đã cuộn trước khi mở (cuộn bị khoá ở `cover`) thì thanh trên vẫn dính đỉnh khung nhìn, panel nằm ngay dưới nó, chuông và nav vẫn dùng được (D-2, AC-13).
- Epic issue-split-view (055/056): "Panel không modal" không còn là ngoài phạm vi; 056 Câu hỏi 3 (Esc rồi bấm dòng khác) thừa vì bấm dòng trực tiếp được; 055 (hai popup) phải chọn lại cách bố trí với danh sách khi ở bố cục cạnh nhau. Ghi vào lần replan của epic đó.

## Sửa đổi 054b (2026-12-22)
Story 054b (spec `docs/features/054b-sub-issue-panel/spec.md`, GATE 1 Câu 1 = a, Câu 4 = giữ `replace`) thêm khối quan hệ cha/con vào ruột `IssueReader`. ADR vẫn Proposed; route masking (mục 1–3), vỏ panel ("Sửa đổi 112") giữ nguyên.

**Thêm vào mục Quyết định 4** (lịch sử):
- Link cha và dòng sub-issue `in_app` của khối quan hệ **trong panel** đi qua `issuePanelNav(list, search, id, { panelOpen: true, push: true })`: **`push`** (không `replace`), mục mới chép state của mục hiện tại (cờ `issuePanel`, `issuePanelFrom`) và mang `issuePanelDepth` = độ sâu hiện tại + 1 (mục mở panel độ sâu 0, vắng = 0); `href` vẫn là URL mặt nạ `/issues/<id>`. Back / Forward đi theo lịch sử: từ con về cha, từ mục độ sâu 0 đóng panel như trước.
- Mọi đường khác khi panel mở (bấm dòng danh sách, j/k, "Tải nội dung", "Mở issue bằng URL", đổi lọc / ô tìm) giữ `replace` và giữ nguyên state, **kể cả độ sâu** (112 D-3, D-4). Mở panel khi đang đóng ghi độ sâu 0.
- `closeStrategy(entryState, currentSearch)` trả `{ kind: "back", steps }` hoặc `{ kind: "replace", backFirst }`: có cờ + search danh sách chưa đổi → lùi `độ sâu + 1` mục; có cờ + search đã đổi → lùi `độ sâu` mục về mục mở panel rồi `navigate` bỏ `issue` với `replace` (search danh sách lúc bấm đóng); không cờ → `replace` tại chỗ. Esc / nút Đóng / `issue-not-found-close` vì vậy **đóng hẳn về danh sách** ở mọi độ sâu, Back sau đó về mục trước khi mở panel; Back và Esc chỉ còn cùng một đường ở độ sâu 0. Độ sâu 0 cho đúng kết quả 112 (AC-16 giữ xanh).
- Trang đầy đủ: link cha / dòng con là `Link` tới `/issues/$id` (`push`), không masking.

**Hệ quả thêm:**
- Lùi nhiều mục bằng `router.history.go(-n)`: trình duyệt nhảy thẳng tới mục đích trong một `popstate`, router (`parseLocation`) đọc `__tempLocation` của **chính mục đó** (khoá `__tempKey` của instance router còn khớp trong cùng lần tải trang), nên không dựng lại từng issue trung gian (đọc mã `@tanstack/history@1.162.5`: `go` đặt `nextPopIsGo`, `notifyOnIndexChange: false`, chỉ báo subscriber khi `popstate` tới). `back` một mục vẫn dùng `history.back()` như 112.
- Đường `replace` sau khi lùi (`backFirst > 0`) phải chờ history báo đã về mục mở panel (subscriber một lần trên `router.history`, dự phòng 1 giây) rồi mới `navigate({ replace: true })`, để `replaceState` thay đúng mục mở panel; search danh sách được đọc **trước** khi lùi. Trong khoảnh khắc giữa hai bước router có thể bắt đầu tải mục mở panel (bộ lọc cũ) rồi bị lần `navigate` thay ngay; chưa đo bằng mắt (bảng kiểm Windows bước 2 của 054b).
- Phần tử của khối quan hệ không mang `data-issue-id` (dùng `data-sub-issue-id`): `rowLinkOf` và `usePanelFocus` tìm dòng danh sách bằng thuộc tính đó. Đổi issue bằng link trong panel gỡ link vừa bấm (thân panel dựng lại theo `key`), focus rơi về `body` nên `focusPanelOnIssueChange` đưa focus vào gốc panel.
- Nâng phiên bản router/history phải chạy lại e2e 054b AC-2, AC-3 (Back qua nhiều mục mặt nạ, Esc ở độ sâu 2, đóng sau khi đổi lọc) cùng 027 AC-8/AC-10.

## Sửa đổi 192: Back từ trang đầy đủ (2026-12-25)
- "Mở trang đầy đủ" trong panel **thêm** một mục lịch sử (trước: `replace`). Back về mục panel, panel mở lại với issue đó, danh sách và ruột panel ở đúng chỗ cuộn, "chưa đọc" đang giữ vẫn giữ. Đóng panel sau đó vẫn theo `closeStrategy` ở trên. Đổi 027 AC-24.
- Chỗ đọc nhớ trong bộ nhớ của tab (`features/issue-reader/reading-return.ts`), theo khoá mục lịch sử `__TSR_key` của TanStack, bỏ khi đăng xuất hay đăng nhập. Đây là khoá nội bộ: nâng router phải chạy lại các ca Back của `e2e/specs/192-ui-modernize.spec.ts`. Tải lại trang thì panel vẫn mở nhưng không đặt lại chỗ cuộn.
- Link Inbox / Backlog ở đường dẫn của trang đầy đủ là link thường: về danh sách đúng bộ lọc và dòng, không mở panel.
