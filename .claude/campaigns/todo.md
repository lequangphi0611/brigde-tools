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
| 1 | 145 khung tool, sticky, ghi nhanh | /feature | ✅ | 4f1eb37 |
| 2 | 146 sửa, xoá, sắp xếp, dán nhiều dòng | /feature | đang làm | |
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
- **Trùng số migration với PR #45** (thấy 2026-12-23): nhánh `claude/vigilant-feynman-345kar` có `0041`, `0042` khác nội dung `0041-todo-task-board.sql`; runner chỉ so số nên máy đã cài bản này sẽ bỏ qua file kia mà không báo. Chờ user: merge #45 trước, rồi nhánh này đổi số (0041 → 0043, 146 dùng 0044); không cài bản nào của nhánh này lên máy thật trước khi đổi số.
- PR #46 (mở từ lúc lập lộ trình) nay chứa cả code 145, CI xanh ở 4f1eb37; tiêu đề và mô tả chưa cập nhật. Chờ user quyết: merge #46 kèm 145 hay để gom thêm story. Merge thì chạy `/whats-new gom` trước; nhánh khởi động lại từ `main` sau khi merge.
- 145, chờ user chọn (đề xuất đưa vào 146): sticky dài thiếu dấu hiệu còn việc bên dưới.
- 145: re-lock e2e AC-6 (đảo thứ tự `unroute`/`abort`), user đã đồng ý 2026-12-23.
- 145: test 092 "Banner tới giờ" (Worklog) chập chờn có sẵn, đã tìm ra nguyên nhân (Workflow log 145); chờ user quyết `/bugfix` (cần re-lock 092).
- Trước K2: có làm sao lưu `app.db` định kỳ không (rollback qua bản có migration mới làm mất việc gõ tay).
- Mục 146 đọc "Để lại cho story sau" trong spec 145; phải hỏi user: link bấm được cần re-lock AC-8 của 145.

## Việc user phải làm tay
- 145: thử gõ Enter bằng Unikey/EVKey trên Windows (việc không bị gửi nửa chừng hay gửi hai lần).
- K1, làm được ngay, song song mục 1–3: xem mục K1 trong lộ trình.
- K2: dùng thật 3 tuần sau 152.
