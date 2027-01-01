# ADR-0021: Nhiều project: bảng project là nguồn sự thật, issue ↔ project nhiều-nhiều, đóng hiệu lực

- Trạng thái: Proposed
- Ngày: 2026-12-02
- Liên quan: story 013a (spec `docs/features/013a-multi-project-model/spec.md`), 013b (wizard), 023 (backlog), 005b (`PollCycle`, `trackingDecision`), 007/ADR-0016 (toast), 009/ADR-0019 (`PollRecord`), 022 (`ConfiguredProject`), ADR-0008 (migration), ADR-0011 (event trong transaction), ADR-0018 (`LoadIssueOnDemand`)

## Bối cảnh
- Trước 013a: một project trong `config.json`; bảng `issue` có PK = node id và một `project_id`, `closed` là cột của issue; `saveIssue` ghi đè `project_id`. Cùng issue trên hai board sẽ "nhảy" project và trạng thái đóng của board quét sau thắng.
- Quy tắc close (`CloseRule`) theo project, Status là giá trị của project item (mỗi board một giá trị). Mốc `Issue.updatedAt` và nội dung là của issue GitHub.
- Máy thật nhận code bằng zip, cấu hình sửa bằng tay; trước wizard 013b không có UI quản lý project.
- Log được người dùng gõ lại ra ngoài máy công ty: không được có owner/số project/title (005b AC-27).

## Quyết định (đề xuất)
1. **Bảng `tracked_project` là nguồn sự thật** của danh sách project (đang theo dõi = `removed_at IS NULL`, thứ tự `seq`). Mỗi hàng giữ `CloseRule`, `seq` (số hiệu do app cấp, duy nhất, không dùng lại, dùng trong log), `source` (`config` | `app`).
2. **`config.json` là một nguồn nhập**, đồng bộ mỗi lần khởi động và chỉ chạm hàng `source = 'config'`: thêm mới, cập nhật `CloseRule`, đánh dấu bỏ (`removed_at`) hàng không còn trong cấu hình, theo dõi lại hàng đã bỏ (lấy mốc lại). Không xoá dữ liệu. 013b ghi hàng `source = 'app'`, không bị đồng bộ cấu hình đụng tới.
3. **Quan hệ nhiều-nhiều** bằng bảng `project_issue (project_id, issue_id, closed, on_board)`. Migration `0010` chép mỗi hàng `issue` thành một hàng `project_issue`, không dựng lại bảng `issue`.
4. **Mốc theo issue**, không theo cặp: một thay đổi chỉ được phát hiện một lần trên toàn app; `PollCycle` đọc lại trong transaction (005b/ADR-0011) chống phát trùng giữa hai project.
5. **`issue.project_id` = project gốc**, bất biến sau lần lưu đầu. Mọi event Tracking mang project gốc; `IssueDiscovered` chỉ một lần mỗi issue (issue mới = `nodeId` chưa biết trên toàn app), nên toast 007 dùng tên project gốc và không trùng (thêm vào `UNIQUE (issue_id, kind)` của ADR-0016).
6. **Đóng hiệu lực:** issue đóng ⇔ đóng trên mọi board đang tính (project đang theo dõi, `on_board = 1`). `issue.closed` lưu giá trị hiệu lực, tính lại cùng transaction khi ghi `project_issue`; người đọc hiện có không đổi. `trackingDecision` vẫn là chỗ duy nhất quyết định, nhận thêm trạng thái của các board khác. Kết quả không được phụ thuộc thứ tự `seq`: issue mới đóng ở board quét trước (chỉ lưu mốc) mà mở ở board quét sau thì board sau `discover` (chỉ khi project đã lấy mốc và chưa có hàng `project_issue` của issue); `skip_closed` không tiến mốc khi có board khác đang tính. Hệ quả: issue trên ≥ 2 board có comment/sửa lúc đóng hiệu lực thì thành nội dung mới khi mở lại (job, chuông, không toast), khác issue một board (005b). Ca discover bù chỉ áp khi mốc issue sau `baselinedAt` của project gốc (Q-5).
7. **Lấy mốc của project mới** không đụng issue đang có project khác giữ mốc (chỉ thêm `project_issue`); issue không ai giữ mốc thì lấy mốc như 005b.
8. **Vòng poll** chạy tuần tự các project; lỗi một project không chặn project khác. Bản ghi poll gộp theo vòng (giữ hình dạng 009) + bản ghi theo project trên `tracked_project`.

## Các lựa chọn đã cân nhắc
- **Chuyển `project` của cấu hình sang DB một lần rồi bỏ qua:** không còn cách thêm/sửa/bỏ project trước 013b ngoài sửa DB hoặc API ghi chưa có auth. Loại.
- **Cấu hình là nguồn sự thật, DB chỉ là bản sao:** 013b ghi DB sẽ bị cấu hình ghi đè mỗi lần khởi động. Loại.
- **Mốc theo cặp (project, issue):** cùng comment bị phát hiện hai lần, hai job, phải chống trùng ở Translation. Loại.
- **Đóng nếu đóng trên bất kỳ board nào:** bỏ sót nội dung người dùng còn theo dõi qua board khác. Loại.
- **Dựng lại bảng `issue` với PK kép:** đụng khoá ngoại của `content`, read state, mọi query; không cần vì node id duy nhất toàn GHES. Loại.

## Hệ quả
- Hàng đợi, toast, chuông, `/queue` hiển thị project gốc; nhiều tên project cho một issue để sau (014/023 đọc `project_issue`).
- `on_board` có sẵn cho 023 (liệt kê issue đang nằm trên board).
- Dòng `[poll]` thêm `project=<seq>`; tra `seq → tên` trên `/status`.
- Đổi tên `Issue.projectId` không làm (giữ tên, đổi nghĩa thành project gốc), tránh đụng 6 story.

## Để mở
- Thêm project lúc đang chạy (013b), ~~xoá project (016)~~ (gộp vào 120a: gỡ board từ UI, ADR-0056), ~~listen/unlisten project và dịch bù (018)~~ (ADR-0088), quy tắc báo theo project (014, cần chọn project nào khi issue trên nhiều board).
- Thiếu file `config.json` khi đã có project trong DB (013b).

## Bổ sung 120a (ADR-0056)
- Bỏ project từ UI ("gỡ board", board nguồn `app`): `removed_at` + `baselined_at = NULL` như bỏ, **và** xoá dữ liệu của issue chỉ thuộc board; issue còn trên board đang theo dõi khác giữ (QĐ 5 project gốc không đổi). Đồng bộ `config.json` (QĐ 2) không đổi: bỏ qua cấu hình vẫn không xoá dữ liệu; board nguồn `config` không gỡ từ UI.

## Bổ sung 229 (`docs/features/229-issue-closed-since/spec.md`)
- Lưu **"Đóng từ lúc"** (`issue.closed_since`) theo đóng hiệu lực, vì nội dung và bản dịch lưu theo issue và 230 dọn theo issue.
- Giờ lấy từ `Clock` khi app thấy, không phải `closedAt` của GitHub: đóng theo cột của board thì GitHub không có giờ. Issue đã đóng từ trước tính từ lần khởi động đầu tiên (`StartClosedSince`), không đoán ngược. Mọi chỗ không chắc đều chọn mốc muộn hơn.
- Đặt mốc lúc khởi động chứ không trong migration: thời gian lưu phải lấy từ `Clock` (ADR-0008). Không chờ lần quét, vì issue đã rời board không bao giờ được quét lại.
- Loại: mốc theo từng board (`project_issue`): phải suy lại khi board bị gỡ, rời, đổi quy tắc, mà không ai cần số đó.

## Bổ sung 018 (ADR-0088)
- Đóng hiệu lực chỉ tính board **đang được quét**, không phải mọi board đang theo dõi: trạng thái đóng của board tạm dừng đã cũ. Quyền xem và kế hoạch gỡ board vẫn theo board đang theo dõi.
