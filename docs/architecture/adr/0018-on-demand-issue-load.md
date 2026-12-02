# ADR-0018: Lấy chi tiết một issue theo yêu cầu, ngoài `PollCycle`

- Trạng thái: Accepted (2026-12-02, user duyệt sau review 011; ca `NOT_FOUND` trên GHES còn chờ bảng kiểm Windows trong `docs/spikes/diagnose.md`)
- Ngày: 2026-12-02
- Liên quan: story 011 (mở issue bằng URL + Dịch ngay), 023 (trang backlog, dùng lại), 005b (`PollCycle`, `trackingDecision`, `diffContents`), ADR-0010 (`GitHubGateway` hai pha), ADR-0011 (event đồng bộ trong transaction)

## Bối cảnh
- Lần lấy mốc (và issue vào board khi đã đóng) chỉ lưu `nodeId` + `Issue.updatedAt` + `closed` (`markOnly`, `contentsLoaded = false`, `repo`/`number`/`url` null). Nội dung chỉ được tải khi `PollCycle` thấy `Issue.updatedAt` mới hơn mốc (`refresh`), mà issue đang đóng thì không bao giờ được tải.
- 011: người dùng dán URL issue (`https://<GH_HOST>/<owner>/<repo>/issues/<n>`) để app tải nội dung ngay rồi mở trang issue. URL cho `owner/repo/number`, không cho node id; DB không có `repo`/`number` của issue chỉ có mốc.
- `PollCycle` làm hết `await` (quét, lấy chi tiết) trước, rồi mỗi issue một transaction; trong transaction đọc lại issue và tính lại `trackingDecision`, khác kết quả đã lên kế hoạch thì bỏ qua (chống phát event trùng). Mốc không bao giờ lùi. `diffContents` phân loại theo mốc `M` trước chu kỳ: comment chưa biết có `createdAt > M` là mới, còn lại lưu im lặng; issue chỉ có mốc thì title/body lưu im lặng.
- Ràng buộc: chu kỳ poll kế tiếp không được phát nhầm `IssueDiscovered`/`new_issue`/`ContentChanged`, không toast 007; không mất `new_comment` mà poll lẽ ra phát.

## Các lựa chọn
1. **Chỉ lưu nội dung, giữ mốc `M`.** Đơn giản. Nhưng chu kỳ sau `refresh` với `contentsLoaded = true`: comment sau `M` đã có hash trong DB nên bị coi là cũ → mất `new_comment` (014 sẽ không báo).
2. **Chạy cả `PollCycle`.** Đúng ngữ nghĩa, nhưng quét toàn board (~3 trang) cho một issue; và issue không đổi kể từ mốc (ca phổ biến nhất) vẫn không được tải.
3. **Một lần `refresh` cho một issue, dùng chung code với `PollCycle`.** Lấy snapshot ngoài transaction, rồi trong một `UnitOfWork`: đọc lại issue, áp cùng logic ghi + phân loại như `refresh`, mốc = `max(M, snapshot.updatedAt)`.

## Quyết định (đề xuất)
Chọn **3**.
- Port: thêm `GitHubGateway.fetchIssueByNumber({ repo, number }): Promise<GitHubIssueSnapshot | null>` (GraphQL `repository(owner,name){ issue(number){…} }`, biến qua stdin, comment phân trang như `IssueComments`). `null` = không đọc được (không có, không có quyền, là PR). Port + `FakeGitHub` + fake `gh` mức process + contract test trước adapter thật.
- Use case Tracking `LoadIssueOnDemand`:
  1. Ngoài transaction: `fetchIssueByNumber`. Lời gọi chồng cùng `repo#number` được gộp trong bộ nhớ.
  2. Không có hàng `issue` với `snapshot.nodeId` → `issue_not_on_board`, không ghi gì (bảng `issue` bắt buộc `project_id`; đa project thuộc 013).
  3. Một `UnitOfWork.run`: đọc lại issue (`current`). Nếu issue **đang mở**, `current.contentsLoaded` và `current.ghUpdatedAt ≥ snapshot.updatedAt` → không ghi (poll đã làm). Issue **đóng** thì luôn ghi nội dung từ snapshot (im lặng): `skip_closed` chỉ tiến mốc mà không ghi nội dung, nên mốc không chứng minh nội dung đã mới; poll không ghi nội dung issue đóng nên không đua. Còn lại: ghi issue với `contentsLoaded = true`, `repo`/`number`/`url`/`assignees` từ snapshot, **giữ `closed`** (snapshot không có state/Status của item), mốc `laterTimestamp(current.ghUpdatedAt, snapshot.updatedAt)`; ghi nội dung theo `diffContents(snapshot, storedHashes, current.contentsLoaded, M = current.ghUpdatedAt)`.
  4. Event: chỉ khi issue **đang mở** và `snapshot.updatedAt > M` — `ContentChanged(new_comment)` / `ContentChanged(edited)` như `refresh`. Issue đóng hoặc snapshot không mới hơn: không event (khớp 005b). **Không bao giờ** `IssueDiscovered`/`new_issue`.
- Tranh chấp với `PollCycle`: `BEGIN IMMEDIATE` tuần tự hoá. Poll commit trước → bước 3 không ghi đè. `LoadIssueOnDemand` commit trước → poll đọc lại, `trackingDecision` ra `unchanged` ≠ `refresh`, bỏ qua (cơ chế có sẵn).
- Logic ghi/phân loại của `refresh` tách khỏi `poll-cycle.ts` thành hàm dùng chung; không chép lại.

## Hệ quả
- Chu kỳ poll kế tiếp với cùng dữ liệu GitHub thấy `unchanged`: không event, không job, không toast.
- Issue đóng lấy được nội dung (không áp quy tắc close khi người dùng yêu cầu). Nội dung lưu im lặng; dịch qua Dịch ngay (`reason = requested`, 011).
- `GitHubGateway` thêm một method: `GhCliGateway`, `FakeGitHub`, `fake-gh.mjs`, contract test phải theo. Hình dạng lỗi `NOT_FOUND` của GraphQL trên GHES **cần kiểm chứng** trên máy thật trước khi chốt cách adapter nhận "không tìm thấy".
- 023 (trang backlog) dùng lại use case này (theo node id hoặc theo số).

## Để mở
- Issue không nằm trên board: hiện từ chối; xem lại khi 013 tách issue ↔ project nhiều-nhiều.

## Cập nhật 006b (issue không theo dõi)
- `trackingDecision` thêm quyết định `refresh_silent`: issue đã biết, mở, `listening = 0`, `updatedAt` > mốc. `refreshIssue({ silent: true })` lưu nội dung và tiến mốc nhưng không phát `ContentChanged`; `PollCycle` và `LoadIssueOnDemand` dùng chung. Issue đóng + không theo dõi vẫn là `skip_closed`. Theo dõi lại không dịch bù (nội dung hiện "Chưa dịch", dùng "Dịch ngay"). Xem ADR-0020.
