# Campaign worklog-usable
- Mục tiêu: dùng được tool worklog-assistant sớm nhất (đọc: kết nối Jira, worklog theo ngày, lịch, nhắc), rồi bộ rule + 073. Dừng trước cổng dùng thật 1.
- Quyền uỷ: toàn bộ (orchestrator tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock`), như chiến dịch sdk-admin-verify (user không đổi, 2026-12-11).
- Khoảng chờ giữa story: 30 phút (thread tự chờ, không cần hẹn giờ từ main chat).
- Nhánh: claude/code-run-oxqlbq · PR: một PR nháp gộp cả chiến dịch (cần cho CI e2e; phiên cloud không có trình duyệt Playwright).
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; tới mục user làm tay.

## Thứ tự (đổi 2026-12-11 14:47Z: user muốn dùng sớm, xác nhận Jira có PAT)
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 087 kho bí mật xuống kernel | /feature | đang làm | |
| 2 | 088 khung tool + URL Jira + JiraGateway thật | /feature | chờ | |
| 3 | 089 kết nối Jira bằng PAT + liên kết định danh | /feature | chờ | |
| 4 | 090 worklog của tôi theo ngày | /feature | chờ | |
| 5 | 091 lịch tuần/tháng, ngày nghỉ | /feature | chờ | |
| 6 | 092 nhắc: badge, tiêu đề tab, banner | /feature | chờ | |
| 7 | 093 bộ rule: bảng ánh xạ, mẫu, phiên bản | /feature | chờ | |
| 8 | 094 bộ rule: instruction, nhiều bộ | /feature | chờ | |
| 9 | 073 key member trên trang Tài khoản (spec draft f0eafab) | /feature resume | chờ | |
| – | 085 `jira-check` phần đọc | – | bỏ (tool tự làm phép thử ở 089/090) | |
| – | 086 `jira-check` phần ghi thử | – | dời tới trước 096 (ngoài chiến dịch) | |

## Hẹn kế
(không)

## Cần user xác nhận cuối chiến dịch
- Bỏ 085, dời 086 (user 2026-12-11: muốn dùng ngay; GZ1 user tự xác nhận có PAT). GZ3/GZ4/GZ11 chưa đo: 088–090 dùng giả định, ghi "Cần kiểm chứng" trong spec. Cần cập nhật roadmap tool cho khớp.
- 073: làm 073 trước khi mở "cổng duyệt M2a" của epic (radio API chạy thật […] ngày) theo lời user 2026-12-11 "đưa các story tiền đề vào chiến dịch".

## Việc user phải làm tay
- Kết nối PAT thật (089) và đối chiếu tổng giờ vài ngày với Jira (090), thay cho spike 085.
