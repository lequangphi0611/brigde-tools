# Campaign todo
- Trạng thái: **CHƯA CHẠY.** User (2026-12-22) chỉ nhờ tạo campaign, chưa làm feature. Chỉ bắt đầu khi user gõ `/campaign resume todo` hoặc nói rõ là chạy.
- Mục tiêu: có tool Todo dùng thật hằng ngày (story 145–152), rồi quyết có làm AI nhập nhanh (153) theo cổng K2. Lộ trình: `docs/product/tools/todo/roadmap.md`.
- Quyền uỷ: **chưa chốt**. Hỏi user trước khi chạy; chưa trả lời thì coi là không uỷ (mọi GATE dừng).
- Khoảng chờ giữa story: **chưa chốt** (đề xuất 60 phút).
- Nhánh: `claude/admiring-heisenberg-398if9` · PR: không tự tạo; cuối chiến dịch hỏi gộp/tách
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi hoặc e2e đã khoá ngoài quyền uỷ; tới K1, K2; 145 vượt cỡ M (tách rồi hỏi).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 145 khung tool, sticky, ghi nhanh | /feature | chờ (cần user: re-lock e2e 088) | |
| 2 | 147 dải Hôm nay | /feature | chờ | |
| 3 | 146 sửa, xoá, sắp xếp, dán nhiều dòng | /feature | chờ | |
| 4 | 148 sticky issue của tôi | /feature | chờ (cần user: K1; ADR-0061 trước spec) | |
| 5 | 149 issue vào Hôm nay | /feature | chờ | |
| 6 | 150 cờ Quan trọng, hạn | /feature | chờ | |
| 7 | 151 gợi ý hai nhóm | /feature | chờ | |
| 8 | 152 lệnh số đo dùng thật | /feature | chờ | |
| 9 | Replan sau K2 | /roadmap replan todo | chờ (cần user: K2, 3 tuần) | |
| 10 | 153 AI nhập nhanh | /feature | chờ (K2 đạt; cần user: re-lock e2e 115) | |

147 đứng trước 146 vì nằm trên đường găng và trả lời thẳng "làm gì tiếp"; cả hai chỉ cần 145.

## Hẹn kế
Không có.

## Cần user chốt trước khi chạy
- Quyền uỷ, khoảng chờ.
- Đồng ý re-lock e2e 088 ở 145 (test đòi đúng 3 nhóm sidebar, 2 tool ở form mời). Đã hỏi, chưa trả lời.

## Cần user xác nhận cuối chiến dịch
- (chưa có)

## Việc user phải làm tay
- K1, làm được ngay, song song mục 1–3: xem mục K1 trong lộ trình.
- K2: dùng thật 3 tuần sau 152.
