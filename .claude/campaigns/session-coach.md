# Campaign session-coach
- Mục tiêu: xong MVP tool session-coach theo `docs/product/tools/session-coach/roadmap.md` (200–210).
- Trạng thái: **đã tạo, chưa chạy** (user 2026-12-26: "Tạo chiến dịch luôn"). Chốt "Quyền uỷ" và "Nhịp" trước khi chạy mục 1.
- Quyền uỷ: **chưa chốt, phải hỏi user.** Đề xuất: toàn bộ, gồm khoá e2e của story trong danh sách; nhóm "Phải hỏi user" của `/advise` vẫn hỏi. Chưa chốt thì coi như không uỷ: dừng ở mọi GATE.
- Nhịp: **chưa chốt, phải hỏi user.** Đề xuất: user gọi, mỗi lần một mục. Chưa chốt thì chạy theo đề xuất.
- Nhánh: PR kế hoạch từ `claude/great-pasteur-kgrnv5` (chỉ docs) nên merge vào `main` trước. Nhánh code: ghi vào đây khi bắt đầu mục 1 · PR code: hỏi user trước khi mở; cần mở sớm để CI chạy e2e cho các mục `b`.
- Điều kiện dừng: hai điểm dừng và cổng dùng thật bên dưới; verify đỏ 3 vòng; vượt phạm vi bảo mật ở vision; thêm dependency; tới mục của user hoặc của phiên kia.

## Hai phiên
Luật bàn giao, chỗ dễ đụng và cách verify: roadmap, mục "Tách b và f". Trước mỗi mục: pull, xem mục đó đã có ai làm chưa. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Mục `b`:** mặc định Claude Duet (không Chromium); user bảo thì Claude Code cũng làm được.
- **Mục `f`:** Claude Code, vì cần Chromium. Mục `f` đầu tiên của mỗi đợt chạy `pnpm verify` trước khi sửa gì.
- **Gặp mục của phiên kia:** commit, push, dừng, báo user mục kế và phiên nào chạy.

## Thứ tự
Mọi mục code chạy bằng `/feature <số>`.

| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 200b đọc session, lệnh `session-scan` | duet | chờ | |
| 2 | 201b rút tín hiệu, che, gom nhóm | duet | chờ | |
| 3 | **Điểm dừng 1:** chạy lệnh trên máy thật, xem 20 mẫu | user | chờ | |
| 4 | 202b kiến thức harness, cấu hình đang có | duet | chờ (3) | |
| 5 | 203b hai vai AI, lệnh `session-trial` | duet | chờ | |
| 6 | **Điểm dừng 2:** chạy lệnh, chấm 10 đề xuất | user | chờ (cần danh sách dự án loại trừ) | |
| 7 | 204b nguồn session, API | duet | chờ (6) | |
| 8 | 205b quét nền | duet | chờ | |
| 9 | 206b phân tích nền | duet | chờ | |
| 10 | 207b API đề xuất | duet | chờ | |
| 11 | 204f màn nguồn session | Claude Code | chờ (7) | |
| 12 | 205f tình trạng quét | Claude Code | chờ (8, 11) | |
| 13 | 207f trang đề xuất | Claude Code | chờ (9, 10, 12) | |
| 14 | **Cổng dùng thật 1:** ít nhất hai tuần | user | chờ (13) | |
| 15 | 208b đo trước/sau | duet | chờ (10), không cần chờ 14 | |
| 16 | 209b nhớ quyết định cũ | duet | chờ (15) | |
| 17 | 210b nhóm chưa phân loại | duet | chờ (10) | |
| 18 | 208f kết quả trước/sau | Claude Code | chờ (14, 15, 16) | |
| 19 | 210f màn nhóm chưa phân loại | Claude Code | chờ (17) | |
| 20 | **Cổng dùng thật 2:** khoảng một tháng | user | chờ | |

## Hẹn kế
Không hẹn, chờ user gọi `/campaign resume session-coach`.

## Cần user trả lời
- Trước mục 1: quyền uỷ, nhịp.
- Trước mục 6: dự án nào không được phân tích.
- Không chặn: chuyển phép thử cache của story 139 sang sau 203 không.
- Lúc làm 204f: đồng ý sửa và khoá lại e2e 088, 145 (danh sách sidebar) không, nếu quyền uỷ chưa bao gồm.

## Cần user xác nhận cuối chiến dịch
(chưa có)

## Việc user phải làm tay
- Mục 3, 6, 14, 20.
- PR #50 (Mac mini) và `main` trùng số ADR-0074: bên merge sau đổi số.
