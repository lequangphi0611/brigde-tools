# Campaign app-operations
- Trạng thái: **chờ user xác nhận** (thứ tự, quyền uỷ, PR). Chưa chạy mục nào.
- Mục tiêu: xong epic `docs/product/epics/app-operations.md` (220–232 và 018).
- Quyền uỷ: chưa hỏi.
- Nhịp (đề xuất): duet chạy liền các mục `b` của một đợt; Claude Code chạy các mục `f`, dừng gửi ảnh màn thật sau mỗi mục.
- Nhánh: `claude/great-thompson-r5cdl9` · PR (đề xuất): mỗi đợt một PR, để CI chạy e2e và để deploy sớm; chỉ tạo khi user đồng ý.
- Điều kiện dừng: verify đỏ 3 vòng; phải đổi hành vi ngoài epic; thêm dependency; tới mục của user hoặc của phiên kia.

## Hai phiên (quy ước tạm, không chép vào CLAUDE.md, skill hay docs)
Trước mỗi mục: `git fetch`, `git pull` nhánh trên. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Claude duet (không Chromium): mục `b`** = spec, domain, application, port và fake, migration, route, ADR. Bỏ design, e2e, dùng thử. Không đụng `e2e/` hay `apps/app/web/`. Spec viết cả AC của phần `f` và phải có mục "Hợp đồng API". Verify = `pnpm typecheck && pnpm test && pnpm e2e:lock:check && pnpm migrations:check`; ghi "e2e chưa chạy" vào Workflow log. Có review độc lập trước khi đóng.
- **Claude Code (có Chromium): mục `f`** = design (từ canvas của epic), e2e và khoá, frontend, `user-tester` thử luồng thật trên app giả, `designer` soát màn thật, chụp màn gửi user, "Có gì mới", đóng story. Trước mục `f` đầu tiên của mỗi đợt: chạy `pnpm verify` để bắt lỗi do các mục `b`.
- **`f` cần đổi backend:** thiếu nhỏ trong hợp đồng thì tự sửa, ghi Workflow log; đổi hợp đồng hay domain thì thêm mục `b` mới cho duet.
- **Nhánh của duet:** push thẳng vào nhánh chung. Môi trường không cho thì push nhánh của mình, ghi tên nhánh vào Workflow log; user báo tên nhánh cho phiên `f` để merge về.
- **Gặp mục không thuộc phiên mình:** commit, push, dừng, không hẹn giờ. Báo user: vừa xong gì, mục kế, phiên nào chạy, lệnh cần gõ.

## Thứ tự
Mọi mục chạy bằng `/feature <số>`.

| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| | **Đợt 1: bắt đầu đo** | | | |
| 1 | 220b đếm lượt dùng (kèm ADR đo gì, giữ bao lâu) | duet | chờ duyệt | |
| 2 | 221b ghi lỗi | duet | chờ | |
| 3 | 222b đo tốc độ và máy | duet | chờ | |
| 4 | 229b ghi lúc issue đóng | duet | chờ | |
| 5 | 220f gửi tín hiệu dùng, trang "App ghi gì về tôi" | Claude Code | chờ (1) | |
| 6 | 221f báo trang web hỏng | Claude Code | chờ (2) | |
| – | Deploy để số liệu bắt đầu tích | user | chờ (6) | |
| | **Đợt 2: nhìn thấy và báo được** | | | |
| 7 | 223b nhắn tin | duet | chờ | |
| 8 | 224b, 225b, 226b API ba trang | duet | chờ (1–3) | |
| 9 | 227b việc cần xử lý, thông báo việc nặng | duet | chờ (8) | |
| 10 | 223f | Claude Code | chờ (7) | |
| 11 | 224f | Claude Code | chờ (8, 10) | |
| 12 | 225f | Claude Code | chờ (8, 10) | |
| 13 | 226f | Claude Code | chờ (8, 10) | |
| 14 | 227f | Claude Code | chờ (9, 11–13) | |
| – | Dùng thật hai tuần, xem lại ngưỡng | user | chờ (14) | |
| | **Đợt 3: dọn dữ liệu** (không cần chờ hết hai tuần) | | | |
| 15 | 228b, 018b | duet | chờ | |
| 16 | 230b, 231b dọn issue đã đóng và bộ đệm | duet | chờ (4, 15) | |
| 17 | 228f, 018f | Claude Code | chờ (15) | |
| 18 | 230f | Claude Code | chờ (16, 17) | |
| | **Đợt 4: góp ý** | | | |
| 19 | 232b | duet | chờ (7) | |
| 20 | 232f | Claude Code | chờ (19) | |

## Hẹn kế
Không hẹn, chờ user.

## Cần user xác nhận cuối chiến dịch

## Việc user phải làm tay
- Deploy sau đợt 1.
- Bật dọn dữ liệu lần đầu trên máy thật, sau khi xem danh sách.
