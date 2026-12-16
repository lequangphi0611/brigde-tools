# ADR-0024: Lọc và tìm danh sách issue trong read model (đọc hết, lọc trong bộ nhớ)

- Trạng thái: Proposed
- Ngày: 2026-12-03
- Liên quan: story 010 (spec `docs/features/010-inbox-filter-search/spec.md`), ADR-0013 (read model ghép context ở tầng query), ADR-0021 (issue ↔ project nhiều-nhiều, đóng hiệu lực), ADR-0022 (thẻ issue, Backlog)

## Bối cảnh
- Inbox (`/`, 008) trả tối đa 100 issue đã tải nội dung; Backlog (023) tối đa 1000 dòng của một board. 010 thêm lọc Mở/Đóng (đóng hiệu lực), lọc project và tìm theo số issue hoặc title tiếng Nhật / tiếng Việt, phải chạy phía server (tìm trên 100 dòng đã cắt sẽ bỏ sót).
- Title gốc nằm ở bảng `content` (Tracking); bản dịch title ở `content_translation` (Translation phía app). Context không đọc bảng của nhau; read model chỉ gọi phương thức đọc của port từng context (ADR-0013).
- Người dùng gõ lẫn full-width/half-width (`ＡＰＩ`, `ﾛｸﾞｲﾝ`), chữ Việt có thể ở dạng tổ hợp (NFD) tuỳ bộ gõ. SQLite `LIKE` chỉ không phân biệt hoa/thường cho ASCII, không có NFKC.
- Quy mô: board thật ~286 issue; Inbox vài trăm tới vài nghìn issue đã tải. Danh sách tự làm mới 3 giây/lần khi tab hiện.

## Các lựa chọn
- a. **Read model đọc mọi issue đã tải (lọc project ở SQL), ghép title + bản dịch, lọc trạng thái + tìm + sắp xếp trong JS rồi mới cắt trần.**
- b. SQL `LIKE` trên `content` + JOIN `content_translation`: JOIN chéo bảng của hai context (vi phạm ADR-0013), không NFKC, không lowercase tiếng Việt.
- c. FTS5: bảng ảo + trigger đồng bộ từ hai context, không có tokenizer tiếng Nhật sẵn (trigram cần từ khoá ≥ 3 ký tự, `ログ` không tìm được), thêm migration và rủi ro lệch dữ liệu.
- d. Lọc ở web trên dữ liệu đã cắt: bỏ sót issue ngoài trần.

## Quyết định (đề xuất)
Chọn a.
1. `TrackingRepository.listLoadedIssues({ onBoardOfProject? })` (chỉ đọc) trả mọi issue `contentsLoaded`, lọc project theo `ProjectIssue.onBoard` của project đang theo dõi. `listTitles` chia lô 500.
2. Hàm thuần `parseIssueSearch` / `matchIssueSearch` ở `apps/app/src/queries/issue-search.ts`, dùng chung Inbox và Backlog: chuẩn hoá `NFKC` + `toLowerCase()`, không bỏ dấu, không gộp kana; `#n` / `owner/repo#n` chỉ theo số, `n` theo số hoặc title (khớp số xếp trước), còn lại là các mảnh AND trên title Nhật + bản dịch title hiện có. Đây là quy tắc hiển thị, không phải invariant nghiệp vụ, nên được nằm ở tầng query.
3. Trần áp **sau** lọc và tìm; DTO trả `total` và `counts { open, closed }` (sau project + tìm, trước lọc trạng thái).

## Backlog (bổ sung khi implement 010)
- `BacklogQuery.get` nhận thêm `q` và dùng cùng `parseIssueSearch` / `matchIssueSearch` trên `repo`, `number`, title gốc (thẻ `issue_card` khi chỉ có mốc, `content` khi đã tải) và bản dịch title hiện có. Có `q` thì `counts` và `total` tính sau tìm (trước lọc trạng thái); không `q` thì kết quả giống hệt 023. Backlog giữ lọc theo **đóng trên board**, khác Inbox (đóng hiệu lực).
- Web: một component "Tìm issue" dùng chung (debounce 300 ms, Enter gửi ngay, bỏ qua khi composition). Cả Inbox và Backlog giữ dữ liệu cũ khi đổi bộ lọc/từ khoá (`keepPreviousData`) và chỉ đánh dấu `aria-busy`, không có trạng thái loading mới; trạng thái hiển thị (not-found, rỗng, không kết quả) quyết định theo `filter` mà server echo trong dữ liệu, URL chỉ cho control.

## Hệ quả
- Mỗi lần gọi đọc toàn bộ issue đã tải + title + bản dịch title: O(n) với n vài nghìn, ước tính vài chục ms trên SQLite `:memory:`/file local. **Đã đo** (BacklogQuery, SQLite `:memory:`, 5 000 issue đã tải có title, trung bình 10 lần): có `q` ~37 ms, không `q` ~19 ms; đạt, chưa cần tối ưu (còn Windows máy thật khi vận hành). Vượt ngưỡng → thêm lọc trạng thái trong SQL, hoặc cache theo mốc thay đổi; không đổi hợp đồng API.
- Không thêm bảng, migration hay trigger; đổi quy tắc tìm chỉ là sửa một hàm thuần có test.
- (107) Inbox thêm một bước lọc trong bộ nhớ cùng chỗ: tab "Liên quan tới tôi" (`keepRelevant`, ADR-0050) chạy sau tìm, trước `counts`/lọc trạng thái/trần 100, đọc thêm tập assignee, bản ghi Quan tâm tay và siêu dữ liệu content (không `text`) theo lô 500 chỉ khi người xem đã khớp và ở tab đó; thời gian trên board thật đo ở bảng kiểm Windows của 107 (`docs/spikes/diagnose.md`).
- Tìm chuỗi con không xếp hạng theo độ liên quan; không tìm body/comment. Muốn tìm toàn văn sau này thì xét lại (c) với tokenizer phù hợp.

## Để mở
- Có cần cache khi số issue tăng lên hàng chục nghìn không (chưa có dấu hiệu).
