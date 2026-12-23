# ADR-0022: Thẻ issue từ lần quét board, tải nội dung theo node id

- Trạng thái: Proposed
- Ngày: 2026-12-02
- Liên quan: story 023 (spec `docs/features/023-board-backlog/spec.md`), ADR-0010 (`GitHubGateway` hai pha), ADR-0018 (`LoadIssueOnDemand`), ADR-0021 (issue ↔ project nhiều-nhiều, `on_board`), 008 (trang issue, AC-13 đã khoá), ADR-0013 (read model)

## Bối cảnh
- Trang backlog (023) liệt kê mọi issue đang nằm trên một board, kể cả issue chỉ có mốc. Issue chỉ có mốc (`contentsLoaded = false`) không có `repo`/`number`/`url` và không có `Content`; quét board (ADR-0010) chỉ lấy `id`, `updatedAt`, `state`, Status.
- Nhiều nơi dựa vào invariant "issue chỉ có mốc → `url` null, không `Content`": trang issue (008 AC-13 đã khoá: không link GitHub), `IssueContentReader.readAll` (011), số "Dịch ngay", `diffContents` (title/body của issue chỉ có mốc lưu im lặng lần đầu lấy chi tiết).
- `LoadIssueOnDemand` (ADR-0018) chỉ có lối vào theo URL (`fetchIssueByNumber`). Backlog đã có node id.
- Board thật ~286 issue, 3 trang, quét ≈ 1,9 s (spike Lần 4).

## Các lựa chọn
Nơi lưu title/số/repo của lần quét:
- a. Điền cột `issue.repo/number/url` khi null + title vào `content`: phá invariant trên, có nguy cơ ghi đè title đã tải, đổi hành vi 008 AC-13.
- b. Cột mới trên `issue`: `saveIssue` ghi đè mọi cột trừ ngoại lệ → thêm ngoại lệ, dễ sót.
- c. **Bảng riêng `issue_card`** theo issue, chỉ read model backlog đọc.

Lấy dữ liệu:
- d. **Thêm trường vào query quét** (`number url title repository { nameWithOwner }`): không thêm lần gọi, dữ liệu luôn mới theo chu kỳ.
- e. `nodes(ids:)` riêng cho issue chưa có thẻ: thêm lần gọi, thẻ cũ không tự cập nhật khi title đổi.

Tải nội dung từ backlog:
- f. Theo URL của thẻ (`open(url)`): phụ thuộc thẻ đúng repo hiện tại, `GH_HOST`.
- g. **Theo node id** (`fetchIssueDetails([id])`, đã có).

## Quyết định (đề xuất)
Chọn c + d + g.
1. `ProjectIssueStamp` thêm `repo`, `number`, `url`, `title` (bắt buộc; thiếu → `bad_output`). Chữ ký `scanProject` không đổi.
2. Bảng `issue_card (issue_id PK → issue, repo, number, url, title, gh_updated_at)` (migration `0011`). `PollCycle` ghi trong transaction cuối của chu kỳ thành công, cho mọi issue trong lần quét đã có hàng `issue`, chỉ khi khác. Ghi thẻ **không** đụng hàng `issue`, `content`, `project_issue`, không event; `trackingDecision` không đọc thẻ.
3. `LoadIssueOnDemand.load(issueId)`: issue phải có trong DB; `fetchIssueDetails([id])` ngoài transaction; `missing` → `issue_unavailable`; phần sau khi có snapshot dùng chung với `open(url)` (ngữ nghĩa ADR-0018 giữ nguyên). Dòng log `[load-issue] …` chỉ có mã và số.
4. Backlog lọc/nhãn đóng theo **đóng trên board** (`project_issue.closed`); dòng = `project_issue` có `on_board = 1` của project đang theo dõi.

## Hệ quả
- Payload quét tăng theo độ dài title (~+80 KB/chu kỳ với ~286 item), thêm một node `repository` mỗi item. **Cần kiểm chứng** `scanMs` trước/sau bằng `github-check` (bảng kiểm 023 bước 1). Tăng quá 2 lần → chuyển sang (e) cho riêng issue chưa có thẻ.
- Thẻ là dữ liệu hiển thị, có thể cũ tới một chu kỳ; title của issue đã tải nội dung vẫn lấy từ `content` (khớp bản dịch).
- Issue chỉ có mốc vẫn không có `url` trên trang issue (008 AC-13 giữ); link GitHub của dòng backlog đến từ thẻ.
- Thẻ không có cho PR/draft (không có hàng `issue`, khoá ngoại); backlog chỉ có Issue.

## Bổ sung (105)
- Lần quét lấy thêm assignees (ADR-0050, ADR-0010 "Bổ sung (105)"); tập assignee lưu ở bảng riêng `issue_assignee_set` theo issue, cùng lý do với `issue_card` (`saveIssue` ghi đè mọi cột của `issue`): ghi trong transaction cuối của chu kỳ (cả BASELINE) cho issue của lần quét đã có hàng `issue`, chỉ khi khác (so khoá chữ thường, bỏ thứ tự, cùng `total`). Không đổi `issue.assignees`, thẻ, mốc.
- Ngưỡng chi phí `scanMs` ≤ 2 lần của mục Hệ quả áp cho cả assignees: kết quả 110 vượt ngưỡng thì chuyển nguồn assignees sang pha chi tiết (ADR-0050 Hệ quả).

## Bổ sung (135)
- Lần quét lấy thêm label của Issue (`labels(first: 20) { totalCount nodes { name } }`, ngay sau assignees; `ScanOptions.labels`, poller `true`). Số đo trên GHES (`docs/spikes/ghes-labels.md` Lần 1, lệnh của 135a): query của poller kèm label chậm hơn 1,02 lần, dưới ngưỡng 2 lần ở mục Hệ quả, nên đọc ở pha quét thay vì pha chi tiết; query của poller bằng đúng query đã đo (khác tên operation).
- Tập label lưu ở bảng riêng `issue_label_set` theo issue (cùng lý do với `issue_card`, `issue_assignee_set`): ghi trong transaction cuối của chu kỳ (cả BASELINE) cho issue của lần quét đã có hàng `issue`, chỉ khi khác (cùng tên theo cùng thứ tự, cùng `total`). Không event, không đổi mốc, thẻ, quyết định theo dõi; `purgeIssues` xoá cùng các bảng con khác.
- GHES không có field `labels` trên Issue → lần quét lỗi `process_failed` (chu kỳ FAIL). Lần đo 135a trên GHES công ty đã đọc được label, nên không thêm nhánh dự phòng.

## Để mở
- Tên option Status trên dòng backlog (cột `status` cho `project_issue`).
- Lưu số item bị bỏ qua (`skipped`) theo project để hiện trên backlog.
