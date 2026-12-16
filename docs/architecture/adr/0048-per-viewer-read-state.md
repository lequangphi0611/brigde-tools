# ADR-0048: Read state theo người xem: dấu đọc + mốc đọc, tính lúc đọc

- Trạng thái: Accepted (2026-12-15, story 103)
- Ngày: 2026-12-15
- Liên quan: story 103 (`docs/features/103-per-user-read-state/spec.md`), epic `docs/product/epics/relevant-inbox.md` (GATE 3, 2026-12-15; "ADR cần viết" 1); ADR-0008 (lưu trữ, migration), ADR-0011 (event đồng bộ trong transaction), ADR-0013 (read model), ADR-0029 (người xem, `FirstAdminCreated`), ADR-0031 (quyền, read state trung tính của 031), ADR-0037 (tín hiệu đẩy)

## Bối cảnh
- 006b lưu đọc/chưa đọc trên chính `Issue` (`unreadSince`, `lastTranslatedAt`): một trạng thái chung. 031 coi đó là trạng thái **của admin**, member nhận read state trung tính và không có chuông. Có nhiều admin (062) thì một người đọc là mất "chưa đọc" của người kia.
- User chốt (GATE 3): đọc/chưa đọc riêng từng người cho mọi issue trong phạm vi; member có chuông; mốc bắt đầu: read state chung chép cho admin, member hiện có và tài khoản mới coi mọi thứ trước mốc là đã đọc; bản dịch mới chỉ gồm comment của chính tôi vẫn làm chưa đọc với tôi. Story 105 sẽ cần "chưa đọc cho riêng một người" (vừa được assign).
- Quy mô: vài người × vài trăm issue. Worker dịch ghi read state trong transaction của mình (ADR-0011). Migration là SQL thuần, không có `Clock`; nhánh fake chạy migration lúc dựng DB rỗng, trước khi e2e đặt đồng hồ.
- E2E đã khoá: 006b (một admin), 030 AC-19 (`POST /api/issues/:id/read` của member → 403), 052 AC-5 (tín hiệu `translator.unread` không đích không tới member), 006b AC-A15 (chặn `**/api/issues/*/read`).

## Các lựa chọn
1. **Lưu chưa đọc theo (người, issue), ghi lúc có bản dịch:** worker ghi một hàng cho mỗi người xem có issue trong phạm vi. Tầng Tracking phải biết danh sách người và phạm vi (Identity) lúc dịch; số hàng tăng theo người × bản dịch; người được cấp quyền sau phải bù.
2. **Dấu đọc theo (người, issue) chỉ ghi khi người đó thao tác + mốc đọc theo người; tính chưa đọc lúc đọc** từ `Issue.lastTranslatedAt` (chung).
3. **Một mốc "đã đọc tới" theo người** (watermark duy nhất, không theo issue): không biểu diễn được "đọc issue này, chưa đọc issue kia".

Mốc của tài khoản có sẵn: (a) giờ chạy migration (giờ tường, nhánh fake lệch đồng hồ e2e); (b) `MAX(issue.last_translated_at)` lúc migrate (mọi bản dịch đã có là trước mốc). Mốc của tài khoản mới: (c) event mới `AccountCreated` từ Identity; (d) tool đọc `created_at` của tài khoản qua port do composition root cài.

## Quyết định
1. **Chọn 2.** `Issue.lastTranslatedAt` là sự thật chung; bảng `issue_read_mark (viewer_id, issue_id, read_up_to, unread_since)` và `viewer_read_start (viewer_id, started_at)`. Chưa đọc với V ⇔ `unread_since ≠ null` hoặc `lastTranslatedAt > max(started_at, read_up_to)`. Bản dịch mới không ghi gì theo người. `unread_since` theo người là chỗ 105 đặt "vừa được assign → chưa đọc" cho riêng một người. `Issue.lastTranslatedAt` tăng ngặt theo issue (bản dịch mới có `occurredAt` ≤ giá trị hiện có thì ghi giá trị cũ + 1 ms), vì dấu đọc chỉ ghi tới `lastTranslatedAt` đã có nên bản dịch mới luôn là chưa đọc kể cả khi cùng thời điểm (006b AC-A5, đồng hồ đứng yên của e2e).
2. **Mốc (b) cho tài khoản có sẵn**, chép `issue.unread_since` thành dấu đọc cho **mọi admin có sẵn**; member có sẵn không có dấu (mọi thứ đã đọc). Migration `0030` đọc `user_account (id, role)` một lần: ngoại lệ có chủ đích của quy tắc "context không đọc bảng của context khác", chỉ ở migration; code chạy không đọc chéo. Cột `issue.unread_since` giữ nguyên, không đọc nữa.
3. **Mốc (c) cho tài khoản mới:** `AccountCreated { userId, viewerId, role, occurredAt }` (kernel `shared/events/identity-events.ts`), phát trong transaction của mọi use case tạo tài khoản; Tracking ghi `viewer_read_start` (idempotent). Admin mặc định của harness được tạo thẳng, không phát event, nên không có mốc (tương đương "admin có sẵn" trên DB rỗng); nhờ vậy e2e của admin đơn lẻ không phụ thuộc đồng hồ lúc `/reset`.
4. **Lệnh đọc là `PUT` mức `self` trên đúng ba đường dẫn cũ**; ba `POST` cũ giữ mức `write` (chỉ admin) và ghi dấu của chính admin gọi. Giữ hợp đồng 030 AC-19 và 006b AC-A15; bỏ alias khi user duyệt re-lock 030 AC-19.
5. **Người nhận mới của `translator.unread`:** tín hiệu có đích → người đó nếu có translator; không đích → chỉ admin (như ADR-0037 hôm nay). Thao tác đọc (route `self`) đã phát có đích người gọi. Member biết có bản dịch mới qua `translator.issues`; web tải lại chuông và `/projects` theo chủ đề này.
6. Phạm vi project lọc lúc đọc (chuông member chỉ đếm issue trong phạm vi, 031); mốc theo tài khoản, không theo board.

## Hệ quả
- Không thêm ghi theo người ở đường nóng của worker; đếm chuông nạp issue có bản dịch hoặc có dấu chưa đọc (join theo người xem) rồi tính chưa đọc bằng `readStateFor` trong JS để quy tắc nằm một chỗ; ổn ở quy mô vài người × vài trăm issue. Lớn hơn thì đưa phép so mốc vào SQL.
- Số chưa đọc của admin ngay sau nâng cấp bằng số trước nâng cấp; member có sẵn bắt đầu từ 0.
- Board được cấp sau làm hiện chưa đọc các bản dịch sau mốc tài khoản trên board đó (chấp nhận, spec 103 Câu hỏi 4).
- Hai cách gọi lệnh đọc cùng tồn tại tới khi re-lock 030 AC-19; web chỉ dùng `PUT`.
- `TrackingRepository` đổi nhóm phương thức read state sang theo người xem; read state trung tính và `seesReadState` của 031 bị bỏ; `ToolBell.adminOnly` bị bỏ.
- Bổ sung ADR-0031 (read state trung tính không còn) và ADR-0037 (loại người nhận "có đích, không đích chỉ admin") khi story xong: đã ghi "Hệ quả đã thực hiện (103)" ở cả hai.
- Hệ quả đã thực hiện (103): migration `0030` (`issue_read_mark`, `viewer_read_start`, chép state chung cho mọi admin có sẵn); event `AccountCreated` (Identity & Access → Tracking `StartViewerReadState`), admin mặc định `fake-user` của harness không phát nên không có mốc; read model `UnreadQuery`, `IssueListQuery`, `IssuePageQuery`, `ViewingProjectQuery` nhận người xem; ba `PUT` mức `self` + ba `POST` cũ mức `write`; người nhận `toolTarget` cho `translator.unread`; web gửi `PUT`, chuông và đọc/chưa đọc cho mọi người có translator, `translator.issues` tải lại thêm chuông và `viewing-project`.
- (105, ADR-0050) Dấu đọc thêm `assignedAt` ("vừa được assign", cột `issue_read_mark.assigned_at`, migration `0032`): handler Tracking ghi lúc poll cho người xem đã khớp GitHub; `readStateFor` thêm `?? mark.assignedAt` cuối chuỗi (mốc đọc không áp lên nó), thời điểm trên chuông `unreadAt = max(lastTranslatedAt, assignedAt) ?? unreadSince`, đánh dấu đã đọc xoá cả `assignedAt`, "Đánh dấu tất cả" chỉ xoá khi `assignedAt ≤ upTo`, ứng viên `listUnread` thêm `assigned_at IS NOT NULL`. Người chưa khớp không bao giờ có `assignedAt`: hành vi của ADR này giữ nguyên.
