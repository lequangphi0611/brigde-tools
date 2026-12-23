# Campaign todo
- Trạng thái: đang chạy từ 2026-12-22.
- Mục tiêu: có tool Todo dùng thật hằng ngày (story 145–152), rồi quyết có làm AI nhập nhanh (153) theo cổng K2. Lộ trình: `docs/product/tools/todo/roadmap.md`.
- Quyền uỷ: **spec+review** (user chốt 2026-12-22). Orchestrator tự duyệt GATE spec và review; **dừng cho user duyệt design và e2e** (kể cả `pnpm e2e:lock`), và trước khi tạo PR. Được push commit lên nhánh chiến dịch (cần cho bàn giao). Câu hỏi mở của spec: theo phương án đề xuất, liệt kê cho user ở GATE design; story không có UI thì ở GATE e2e. Nhóm "Phải hỏi user" của `/advise` vẫn dừng hỏi.
- Đã cho phép riêng: sửa và re-lock e2e **088** ở story 145, chỉ các chỗ liệt kê nhóm sidebar và tool cấp được; user xem thay đổi trước khi khoá.
- Nhịp: **user gọi** (xong một mục thì dừng, bàn giao, user clear context rồi gọi mục kế)
- Nhánh: `claude/admiring-heisenberg-398if9` · PR: không tự tạo; cuối chiến dịch hỏi gộp/tách
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi hoặc e2e đã khoá ngoài quyền uỷ; tới K1, K2; 145 vượt cỡ M (tách rồi hỏi).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 145 khung tool, sticky, ghi nhanh | /feature | đang làm | |
| 2 | 146 sửa, xoá, sắp xếp, dán nhiều dòng | /feature | chờ | |
| 3 | 147 dải Hôm nay | /feature | chờ | |
| 4 | 148 sticky issue của tôi | /feature | chờ (cần user: K1; ADR-0061 trước spec) | |
| 5 | 149 issue vào Hôm nay | /feature | chờ | |
| 6 | 150 cờ Quan trọng, hạn | /feature | chờ | |
| 7 | 151 gợi ý hai nhóm | /feature | chờ | |
| 8 | 152 lệnh số đo dùng thật | /feature | chờ | |
| 9 | Replan sau K2 | /roadmap replan todo | chờ (cần user: K2, 3 tuần) | |
| 10 | 153 AI nhập nhanh | /feature | chờ (K2 đạt; cần user: re-lock e2e 115) | |

146 đứng trước 147 (user chốt 2026-12-23): 145 chưa sửa/xoá được nên gõ nhầm là kẹt; dùng thật bắt đầu sau 146. Không làm chọn cỡ hay kéo dãn sticky (user chốt 2026-12-23), sticky tự cao theo nội dung. Cả hai chỉ cần 145.

## Hẹn kế
Không hẹn, chờ user gọi.

## Cần user xác nhận cuối chiến dịch
- (chưa có)

## Việc user phải làm tay
- K1, làm được ngay, song song mục 1–3: xem mục K1 trong lộ trình.
- K2: dùng thật 3 tuần sau 152.
