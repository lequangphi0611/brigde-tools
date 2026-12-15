# ADR-0050: "Liên quan tới tôi": assignees ở pha quét, "vừa được assign" trong dấu đọc, Quan tâm tính lúc đọc

- Trạng thái: Accepted (2026-12-15, story 105)
- Ngày: 2026-12-15
- Liên quan: story 105 (spec `docs/features/105-relevant-to-me-bell/spec.md`), epic `docs/product/epics/relevant-inbox.md` (Nhật ký quyết định 2026-12-15 (1), GATE 3 (1), (2), (4); Phản biện 2, 3, 6, 7; "ADR cần viết" 3, phần của 105), spike 110 (`docs/features/110-ghes-assignee-spike/spec.md`, kết quả `docs/spikes/ghes-assignee-login.md`, **chưa có**), ADR-0010 (port `GitHubGateway` hai pha), ADR-0011 (event trong transaction), ADR-0022 (thẻ issue từ lần quét, bảng riêng), ADR-0048 (read state theo người xem), ADR-0049 (GitHub login của tài khoản)

## Bối cảnh
- User chốt: **liên quan tới tôi = đang assign cho tôi HOẶC đang Quan tâm**; mention `@tôi` và comment của tôi chỉ là **nguồn tự bật Quan tâm** (nút tay ở 106); **vừa được assign → chưa đọc với người đó**, kể cả không có bản dịch mới; chưa khớp GitHub thì không lọc.
- Lần quét board (ADR-0010) hôm nay không có assignees; pha chi tiết có `assignees(first: 20)` nhưng chỉ chạy khi `Issue.updatedAt` mới hơn mốc. Chưa biết assign có đẩy `Issue.updatedAt` trên GHES 3.20 không (A1) và thêm assignees vào lần quét tốn bao nhiêu (A2): spike 110 chưa chạy trên máy công ty. User chốt 2026-12-15 không chờ, dùng phương án đúng với mọi kết quả A1 (bảng diễn giải 110).
- `saveIssue` ghi đè mọi cột của `issue` (issue chỉ có mốc ghi `assignees = null`); ADR-0022 đã loại "cột mới trên `issue`" vì lý do này.
- Read state theo người (ADR-0048) tính chưa đọc lúc đọc từ `Issue.lastTranslatedAt` + dấu đọc + mốc đọc; dấu đọc chỉ ghi khi người đó thao tác. GitHub login là của Identity & Access (ADR-0049), sửa được, tool chỉ thấy `GitHubIdentity` qua tham số.
- E2E đã khoá giả định admin mặc định của harness chưa khớp (`FakeGitHub` không biết login nào).

## Các lựa chọn
Nguồn assignees:
- a. Pha chi tiết (đã có): rẻ nếu A1 = `bumped`; sai nếu không (assignee trong DB cũ mãi), không thấy issue chỉ có mốc.
- b. **Pha quét** (thêm `assignees(first: 20) { totalCount nodes { login } }`): thấy mọi issue mỗi chu kỳ, đúng với mọi A1; chi phí A2 chưa đo.

Lưu "vừa được assign":
- c. Dùng lại `unreadSince` của dấu đọc: không cần cột; mục chuông hiện giờ bản dịch cũ, "Đánh dấu tất cả" có thể nuốt lần assign tới sau.
- d. **Trường riêng `assignedAt` trong dấu đọc**, ghi lúc poll cho người xem đã khớp.
- e. Tính lúc đọc từ thời điểm assign theo login: không cần ánh xạ login → người lúc poll; nhưng đổi login hoặc vừa khớp làm hiện lại mọi lần assign cũ, và `readUpTo` phải phủ cả thời điểm assign.

Quan tâm tự bật:
- f. Ghi hàng (người, issue) lúc poll khi thấy mention/comment: giữ được khi nguồn mất; cần gieo lúc ra mắt và ánh xạ login → người cho mọi nội dung.
- g. **Tính lúc đọc** theo login hiện tại từ chỉ mục mention của `Content` và tác giả comment.

## Quyết định
1. **Assignees ở pha quét** (b): `ScanOptions.assignees`, `ProjectIssueStamp.assignees = { logins, total } | null`; poller luôn yêu cầu; `false` giữ đúng query trước 110 (cho `github-check --relevance` so chi phí). Lưu ở bảng riêng `issue_assignee_set` (theo issue, như `issue_card` của ADR-0022), ghi khi khác; vắng hàng = chưa quan sát. Assignee hiện tại = tập quan sát, dự phòng `issue.assignees` cho issue chưa từng được quét.
2. **So login không phân biệt hoa thường** (khoá chữ thường), như ADR-0049.
3. **Tập đổi → event `IssueAssigneesChanged { projectId, issueId, added, removed, occurredAt }`** trong transaction của `PollCycle` (ADR-0011). Lần quan sát đầu (issue mới, issue chỉ có mốc trước 105, chu kỳ đầu sau nâng cấp) không phải thay đổi. `added` chỉ có login khi issue mở hiệu lực và không tập nào bị cắt (`total > logins.length`). Issue chỉ có mốc, mở, có `added`, mốc không đổi → `refresh_silent` (lấy chi tiết, lưu im lặng) để chuông có title và đọc được.
4. **"Vừa được assign" là trường `assignedAt` của dấu đọc** (d): handler Tracking ghi cho người xem **đã khớp** có khoá thuộc `added`, qua port `GitHubLoginOwners` (composition root cài bằng truy vấn đọc của Identity: kết quả tra đã lưu `matched` với khoá = login hiệu lực hiện tại, bất kể tuổi; không gọi `gh`). Chưa đọc nếu `assignedAt ≠ null`; mở issue xoá; "Đánh dấu tất cả" chỉ xoá khi `assignedAt ≤ upTo`; thời điểm trên chuông = `max(lastTranslatedAt, assignedAt)`.
5. **Quan tâm tự bật tính lúc đọc** (g): `Content.mentions` (khoá login được `@`, bỏ code, `@org/team`, email; body và comment, không title) lập lúc ghi nội dung, chạy bù một lần lúc khởi động cho nội dung cũ; nguồn `mentioned` (thời điểm `Content.ghUpdatedAt`) và `commented` (tác giả comment, `ghCreatedAt`). 106 thêm bản ghi tay; bản ghi mới nhất giữa nguồn tự bật và bản ghi tay thắng (mention mới sau Bỏ quan tâm bật lại).
6. **Liên quan tính lúc đọc** theo login đã khớp hiện tại; chuông và "Đánh dấu tất cả" chỉ trên issue liên quan khi đã khớp; chưa khớp giữ hành vi ADR-0048/0049. Inbox, `/projects` không lọc ở 105 (107).
7. Quan tâm tách hẳn khỏi `Issue.listening` / "Theo dõi lại" (tên, bảng, UI).

## Hệ quả
- Query quét của poller đổi (thêm assignees); chi phí chưa đo. Kết quả A2 của 110 vượt ngưỡng `ratio` ≤ 2 (ADR-0022) mà A1 = `bumped` → chuyển nguồn sang pha chi tiết (poller `assignees: false`, so tập trong `refreshIssue`), domain/read model/web không đổi. A1 không `bumped` và `ratio` > 2 → replan.
- `FakeGitHub`, `fake-gh.mjs`, contract test, `GhCliGateway` theo port mới; test "query của poller giữ nguyên từng byte" của 110 chỉ còn đúng với `assignees: false`.
- Một migration (`0032`): `issue_assignee_set`, `issue_read_mark.assigned_at`, `content.mentions`.
- Đổi GitHub login thì liên quan và Quan tâm đi theo login mới ngay; dấu `assignedAt` đã ghi giữ nguyên. Sửa comment bỏ `@tôi` làm mất nguồn đó.
- Người chưa từng được tra login (chưa mở app sau 104) không nhận dấu "vừa được assign" tới khi có kết quả tra; harness mặc định chưa khớp nên e2e cũ không đổi.
- 014 (toast assign/mention, ưu tiên hàng đợi) nghe `IssueAssigneesChanged.added`; 109 dùng `reasons` của hàm liên quan và `assignedAt`.
- Project mới thêm lấy mốc (BASELINE) chỉ ghi tập assignee, không phát event: issue vừa được assign đúng lúc project được thêm không nhận dấu "vừa được assign" (chấp nhận, review 105).
- Số ADR `0050` có thể trùng nếu 112 chọn ADR mới (112 Câu hỏi 9): story merge sau đánh lại số.
- Hệ quả đã thực hiện (105): migration `0032` (`issue_assignee_set`, `issue_read_mark.assigned_at` + chỉ mục `issue_read_mark_assigned`, `content.mentions` + chỉ mục `content_mentions_pending`; `/__test__/reset` xoá bảng mới qua `clearAllTables`). Domain Tracking: `mentions.ts` (`mentionedLoginKeys`), `assignee-change.ts` (`assigneeChange`, `removedAssignees`, `currentAssignees`), `relevance.ts` (`relevanceFor`, `interestOf`, `autoInterestSourceAt`), `read-state.ts` (`assignedAt`, `markAssignedFor`), `tracking-decision.ts` (`assigneesAdded` → `refresh_silent`), `Content.mentions`. Application: `PollCycle` ghi tập + phát `IssueAssigneesChanged` trong transaction cuối (BASELINE chỉ ghi); handler `MarkUnreadOnAssigneesAdded`; port `GitHubLoginOwners` (adapter ở composition root bọc `SqliteMatchedGitHubLogins` của Identity & Access, cả nhánh thật và fake); `keepRelevant` dùng chung cho `UnreadQuery` và `MarkAllRead` (`relevantTo`); `IndexContentMentions` chạy bù lúc khởi động (log `[tracking] MENTIONS_INDEXED count=<n>`, chỉ khi có content được lập chỉ mục). `asOf` của chuông = max(giờ `Clock`, `lastTranslatedAt`/`assignedAt` mới nhất của các issue đang đếm). HTTP: `GET /api/unread` và `PUT`/`POST /api/unread/mark-all-read` truyền login đã khớp (`GitHubIdentity`) làm `relevantTo`. Tín hiệu: `IssueAssigneesChanged` → `translator.issues` không đích. Web: câu "Đang lọc theo " + login, `BellData.emptyText` ("Không có issue liên quan chưa đọc." khi đã khớp), câu giới thiệu thứ hai trên `/account`. `GhCliGateway` giữ `scanProjectWithAssignees` (cho `github-check --relevance`), dùng chung đường quét với `scanProject(…, { assignees: true })`.

## Bổ sung (109)
- **Lý do liên quan ra API:** `GET /api/unread` trả `items[].reasons` (mảng mã theo thứ tự ưu tiên, hoặc `null` khi người xem chưa khớp GitHub login); không route mới, không lưu, không event, không migration. Lý do tính lúc đọc, cùng snapshot (`UnitOfWork.run`) với `count`/`asOf`, chỉ cho tối đa `UNREAD_ITEMS_LIMIT` mục trả về (`relevanceReasonsOf`: một lần `listRelevanceContents`, không đọc `text`); bước lọc `keepRelevant` giữ tối ưu của 105.
- **Thứ tự ưu tiên cố định** `assigned` > `mentioned` > `commented` > `interested` (`RELEVANCE_REASONS`); lý do chính (`primaryReason`) là lý do đầu, hiện trên mục chuông ("Được assign", "Mention bạn", "Bạn đã comment", "Bạn đang quan tâm"; web bỏ qua mã lạ). "Vừa được assign" (`assignedAt`) là lý do *chưa đọc*, dùng chung nhãn "Được assign".
- **Nguồn hiệu lực với bản ghi tay** (chỗ sẵn cho 106): `relevanceFor` nhận `manualInterest = { state: "on" | "off", at } | null`. Với `off`, nguồn tự bật (mention: `ghUpdatedAt`; comment của tôi: `ghCreatedAt ?? ghUpdatedAt`) chỉ là lý do khi mới hơn hẳn `at`; với `on`, thêm lý do `interested` và giữ mọi nguồn. Invariant `relevant ⇔ reasons ≠ []`, tương đương `assigned ∨ interestOf({ autoSourceAt, manual })` (quyết định 5: bản ghi mới nhất thắng). 109 luôn truyền `null`, nên liên quan và lý do y hệt 105; 106 chỉ cần cấp `manualInterest` trong cùng snapshot của `UnreadQuery`, `keepRelevant`, `MarkAllRead`.
- **Shell chuông** (ADR-0017): `BellEntry.reason?: { code, text }` (tool dịch sẵn ra chữ; shell vẽ `bell-item-reason` với `data-reason`, đầu dòng meta, không tiêu điểm) và `BellData.emptyHint?` (câu phụ `bell-empty-hint` khi rỗng; đã khớp: "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.").
