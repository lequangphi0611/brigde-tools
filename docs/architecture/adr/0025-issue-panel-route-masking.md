# ADR-0025: Mở issue dạng panel từ danh sách bằng route masking của TanStack Router

- Trạng thái: Proposed
- Ngày: 2026-12-03
- Liên quan: story 027 (spec `docs/features/027-issue-side-panel/spec.md`), ADR-0017 (shell, TanStack Router + Query), ADR-0005/ADR-0016 (toast mở `/issues/<id>`), 006b (mở trang issue là đã đọc)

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
5. Trang issue tách ruột (`IssueReader`) và hai vỏ (trang đầy đủ `PageLayout`; panel hộp thoại modal). Ruột xếp cột bằng container query thay vì media query theo cửa sổ.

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
