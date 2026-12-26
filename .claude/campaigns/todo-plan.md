# Campaign todo-plan
- Mục tiêu: hoàn thành nhóm M3b của Todo (194–198): kế hoạch ngày mai, "Đang làm", số việc ở sidebar và hai việc phát sinh; thêm 199 tách phần tải lần đầu theo tool (user thêm 2026-12-26). Lộ trình: `docs/product/tools/todo/roadmap.md`, mục M3b.
- Quyền uỷ: **toàn bộ** (user 2026-12-26, nguyên văn: "Bạn cứ làm đi. Tôi giao toàn quyền cho bạn bao gồm cả lock e2e. Bạn tự canh usage, hẹn giờ khi có lại usage mục tiêu là hoàn thành hết công việc"). Tự duyệt mọi GATE, tự khoá và khoá lại e2e. Không bỏ review độc lập. Nhóm "Phải hỏi user" của `/advise`: chọn hướng đảo lại được rồi ghi vào "Cần user xác nhận"; việc không đảo lại được thì gác. Không tự merge PR.
- User đã chốt: số ở sidebar là việc chưa xong của **Hôm nay**; **nhiều việc "Đang làm"** cùng lúc; "ngày mai" là ngày làm việc kế tiếp.
- Nhịp: tự động, chạy liền; hẹn lặp 2 giờ một lần để chạy tiếp khi có lại usage.
- Nhánh: `claude/sleepy-thompson-ywobag` · PR: không tự tạo; cuối chiến dịch hỏi gộp/tách
- Điều kiện dừng: verify đỏ 3 vòng; việc không đảo lại được.
- Chạy e2e: cổng 4317 chỉ một lượt mỗi lúc; đừng chạy app hay build song song với e2e.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 194 kế hoạch ngày mai | /feature | ✅ | cf256d1e |
| 2 | 197 lên kế hoạch từ dải Hôm nay, dấu ở sticky | /feature | ✅ | 271416f1 |
| 3 | 199 tách phần tải lần đầu theo tool (user khuyên làm trước) | /feature | ✅ | 291afb68 |
| 4 | 195 đánh dấu "Đang làm" (menu ⋯ đã đủ 10 lần Tab của 146a) | /feature | ✅ | 26d742c8 |
| 5 | 196 số việc Hôm nay ở sidebar | /feature | đang làm (review đạt, chờ e2e cuối) | |
| 6 | 198 ⋯ của dải Hôm nay lệch mép dưới 900px | /bugfix | đang làm (đã sửa, chờ e2e cuối) | |

## Hẹn kế
Lặp 2 giờ một lần, phút 17 giờ Việt Nam · `trig_01XQ6uCWSsPwdeVCASYjrbYP` · `/campaign resume todo-plan`

## Cần user xác nhận cuối chiến dịch
- 194: bảng sticky bị đẩy xuống 76–158px khi có 3 việc ngày mai (bản vẽ ghi 0px); đã báo user.
- 197: không vẽ canvas (theo khuôn 194); đổi một khẳng định của e2e 162 AC-2; menu có dòng "Vẫn giữ ở Hôm nay"; dấu ở sticky là biểu tượng, không chữ.
- 195: khoá lại 146a (10 thành 11 lần Tab tới "Xoá"), 162, 197; không tự gỡ nhãn khi quên; bỏ canvas.
- 196: màn hẹp phải mở menu mới thấy số; bỏ canvas.
- 199: tách mức tool, kèm nén và cache ở server; sau deploy, tab cũ mở tool chưa từng mở thì phải bấm "Tải lại" một lần (không tự tải lại); một file CSS chung; bỏ canvas.
- 197: để hẳn một việc sang ngày kế tiếp vẫn phải mở menu hai lần (do chọn giữ cả hai nơi); có thể thêm mục "Chuyển hẳn" sau.
- E2e 092 AC-9 đỏ một lần trong lượt đầy đủ (hàm chờ mạng yên của test); đỏ lại thì sửa bằng /bugfix.
- 199: đề xuất story sau: chỉ tải bộ đọc markdown khi mở issue (translator khoảng 320 xuống 215 kB).
- 195: việc Đang làm mà không nằm ở Hôm nay thì chỉ thấy nhãn ở sticky (người dùng thử nêu); có thể nhắc ở dải sau. Dải ở màn hẹp: mục có cờ hoặc hạn cao thêm một ít.
- 195/197: việc gốc đủ mọi dấu thì cột tên hẹp, tên dài xuống khoảng 6 hàng; đề xuất story đưa nút tiến độ xuống dòng dưới tên (khoá lại 197 AC-6).
- 196: ở trang khác, số cạnh Todo không có chữ nào nói là việc của hôm nay (người dùng thử chắc khoảng 60%); có thể thêm chú thích khi rê chuột.
- 196: kênh đẩy dùng chung nay có hạn nối 10 giây (ADR-0037).
- Đề xuất story sau từ audit: câu SQL lấy lại dữ liệu Todo chưa có Hôm nay, kế hoạch, cờ, Đang làm; trần CSS chỉ còn khoảng 2 kB khi thêm tool; 149/150b phải phân biệt loại mục khi đếm.

## Việc user phải làm tay
- 199: sau lần deploy kế, giữ một tab cũ rồi bấm sang tool chưa mở, bấm "Tải lại" phải vào đúng trang; ở Edge, tab Network, file `tool-….js` có `content-encoding: gzip`.
- Deploy: bản này nâng dữ liệu lên 0052; rollback tay sẽ mất mọi thứ ghi sau lúc deploy, nên thử kỹ ngay sau deploy.
- 194: xem khu "Ngày mai" trên Windows bằng font Segoe UI.
