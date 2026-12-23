# Campaign daily-quick-wins
- Mục tiêu: Đợt 1 của đề xuất 2026-12-22 trong `docs/product/roadmap.md` (130, 131, 134, 135), trừ 132 và 133.
- Quyền uỷ: toàn bộ (user 2026-12-23) — tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock` cho story trong danh sách; gồm thay đổi phân quyền của 131 đúng phạm vi ở "User đã chốt".
- Khoảng chờ giữa story: 0
- Nhánh: claude/vigilant-feynman-345kar · PR: cuối chiến dịch hỏi user
- Điều kiện dừng: verify đỏ 3 vòng; phải đổi hành vi đã khoá; rủi ro bảo mật hoặc mất dữ liệu ngoài phạm vi đã chốt; phát sinh story ngoài danh sách; tới mục 5 mà chưa có số đo.

## User đã chốt (2026-12-23)
- 130: Jira lỗi vẫn hiện khối "Nháp chưa log".
- 131: chỉ admin dùng được; chỉ cộng thêm quyền; bỏ qua tài khoản admin và tài khoản đang khoá.
- 134: mỗi người tự chọn Status "có thể nhận" cho từng board, app nhớ lại.
- 132, 133: ngoài chiến dịch; xét lại sau deploy nếu issue dài còn timeout.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 135a (lệnh đo `scanMs` khi quét thêm label, tách từ 135) | /feature | ✅ | 72c44d39 |
| 2 | 130 | /feature | ✅ | e90eeba |
| 3 | 131 | /feature | ✅ | 423bceb |
| 4 | 134 | /feature | ✅ | d26b5cc |
| 5 | 135 | /feature | ✅ | c407676 |

## Hẹn kế
User cho chạy 2026-12-23 (cloud): mỗi story một phiên mới, e2e để CI chạy (máy cloud không tải được Chromium). Khoảng chờ 0.

## Cần user xác nhận cuối chiến dịch
- 135a: mốc so là query quét của poller hôm nay (assignees + quan hệ), không phải query trần của dòng OK.
- 135a: chưa đo label đổi có đẩy `Issue.updatedAt`; chỉ cần nếu `ratio` > 2, khi đó 135 thêm bước tay kiểu `--assign-probe`.
- 135a: phiên cloud không cài package; typecheck, unit, e2e chỉ chạy trên CI.
- 130: khối nháp hiện cả khi chưa kết nối / cần nhập lại token Jira (user chỉ chốt "Jira lỗi"); ẩn hẳn khi ngày không có nháp.
- 130: không có canvas design (phiên cloud không có Design Artifact): UI theo mẫu thẻ + bảng của 090; không chạy dùng thử (không có trình duyệt).
- 131: board cấp thêm phải đang theo dõi (`project_not_found` như link mời), khác Sửa quyền giữ được board đã thôi theo dõi.
- 131: nút "Cấp thêm quyền" chỉ hiện khi có member chưa khoá; mỗi lần cấp một tool (nhiều tool thì mở lại hộp); có ô "Chọn tất cả" nhưng không tick sẵn ai, không chọn sẵn tool.
- 131: không có canvas design, không chạy dùng thử (phiên cloud): hộp thoại theo mẫu "Sửa quyền" 033/063.
- 134: chip Status sắp theo tên (app không lưu thứ tự cột trên GitHub); không có lọc "không có Status".
- 134: issue chưa biết người được assign (chỉ có mốc, chưa quét với assignee) không tính là "Chưa assign ai" nên không vào "Việc có thể nhận".
- 134: "Việc có thể nhận" bật thì nhóm Mở/Đóng, chip Status, "Chưa assign ai" bị tắt (không cộng dồn); chưa chọn Status thì danh sách rỗng kèm lời nhắc "Chọn Status".
- 134: tập Status có thể nhận không xoá khi gỡ board (thêm lại board thì lựa chọn cũ quay lại); chip Status và "Chưa assign ai" chỉ nằm trên URL, không lưu theo người (để 135).
- 134: không có canvas design, không chạy dùng thử (phiên cloud): chip theo mẫu nhóm Mở/Đóng, hộp theo mẫu 131.
- 135: "nhớ bộ lọc" là nút "Lưu bộ lọc" (không tự nhớ bộ lọc lần cuối: tự nhớ làm đổi e2e 134 AC-4 đã khoá); mở `/backlog` không có bộ lọc trên URL thì bật sẵn bộ lọc đã lưu; có nút "Bỏ bộ lọc đã lưu".
- 135: nhiều label = issue có đủ các label (như GitHub), khác chip Status (một trong các Status); chọn từ 2 label hiện câu "Issue có đủ các label đã chọn."
- 135: bộ lọc đã lưu gồm Mở/Đóng/Tất cả, Status, label, "Chưa assign ai", "Việc có thể nhận"; không gồm từ khoá tìm; lưu theo người và board, không xoá khi gỡ board.
- 135: đổi board ở `/projects` rồi quay lại vẫn mang chip của board trước trên URL (như 134), nên bộ lọc đã lưu của board mới chỉ bật khi mở Backlog từ menu.
- 135: "Việc có thể nhận" bật thì chip label bị tắt (như chip Status).
- 135: GHES không đọc được label → chu kỳ poll FAIL `process_failed` (đo trên GHES công ty đã đọc được, không thêm nhánh dự phòng).
- 135: không có canvas design, không chạy dùng thử (phiên cloud): chip label theo mẫu chip Status 134.
- 135: relock e2e 135 AC-2 một lần (chỉ sửa biểu thức kiểm URL: router ghi mảng dạng JSON trên URL), không đổi hành vi.

## Việc user phải làm tay
- (xong 2026-12-23) Số đo 135a trên GHES đã ghi vào `docs/spikes/ghes-labels.md` mục "Lần 1".
