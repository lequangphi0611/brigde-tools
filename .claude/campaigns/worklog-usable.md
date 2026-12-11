# Campaign worklog-usable
- Mục tiêu: dùng được tool worklog-assistant (đọc: kết nối Jira, worklog theo ngày, lịch, nhắc) + bộ rule; gồm story tiền đề 073. Dừng trước cổng dùng thật 1.
- Quyền uỷ: toàn bộ (orchestrator tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock`), như chiến dịch sdk-admin-verify (user không đổi, 2026-12-11).
- Khoảng chờ giữa story: 30 phút (thread tự chờ, không cần hẹn giờ từ main chat).
- Nhánh: claude/code-run-oxqlbq · PR: một PR nháp gộp cả chiến dịch (cần cho CI e2e; phiên cloud không có trình duyệt Playwright).
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; tới mục user làm tay; điểm dừng M0 (GZ1 / GZ10 fail → replan).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 073 key member trên trang Tài khoản (tiền đề, epic claude-sdk-migration) | /feature | đang làm | |
| 2 | 085 `jira-check` phần đọc | /feature | chờ | |
| 3 | 086 `jira-check` phần ghi thử | /feature | chờ | |
| 4 | 087 kho bí mật xuống kernel | /feature | chờ | |
| ⏸ | user chạy `jira-check` (085/086) trên máy công ty bằng PAT thật, báo kết quả | tay | chờ | |
| 5 | 088 khung tool + URL Jira + JiraGateway thật | /feature | chờ (sau ⏸) | |
| 6 | 089 kết nối Jira bằng PAT + liên kết định danh | /feature | chờ | |
| 7 | 090 worklog của tôi theo ngày | /feature | chờ | |
| 8 | 091 lịch tuần/tháng, ngày nghỉ | /feature | chờ | |
| 9 | 092 nhắc: badge, tiêu đề tab, banner | /feature | chờ | |
| 10 | 093 bộ rule: bảng ánh xạ, mẫu, phiên bản | /feature | chờ | |
| 11 | 094 bộ rule: instruction, nhiều bộ | /feature | chờ | |

## Hẹn kế
(không)

## Cần user xác nhận cuối chiến dịch
- 073: làm 073 trước khi mở "cổng duyệt M2a" của epic (radio API chạy thật […] ngày) theo lời user 2026-12-11 "đưa các story tiền đề vào chiến dịch".

## Việc user phải làm tay
- Chạy `jira-check` 085/086 trên máy công ty (trước mục 5).
