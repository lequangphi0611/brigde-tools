# Campaign worklog-auto-log
- Mục tiêu: xong epic `docs/product/epics/worklog-auto-log.md` (200–207), giao cùng một lần, không dùng thử (user 2026-12-29).
- Quyền uỷ: toàn bộ, gồm khoá lại e2e của story bị ảnh hưởng (dự kiến 095, 096). User cho chạy `pnpm e2e:lock` cho 200 và mọi story còn lại (2026-12-29). Ngoại lệ: dừng hỏi ở design của 205 và 206.
- Nhịp: user gọi; mỗi lần gọi, duet chạy liền các mục `b` của đợt, Claude Code làm một mục `f`
- Nhánh: claude/eloquent-ride-ngufqo · PR: một PR cho cả chiến dịch, chỉ tạo khi user yêu cầu
- Điều kiện dừng: verify đỏ 3 vòng; phải đổi hành vi ngoài epic

## Hai phiên (user chốt 2026-12-29; quy ước tạm, không chép vào CLAUDE.md, skill hay docs)
Trước mỗi mục: `git fetch`, `git pull`. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Claude duet (không Chromium): mục `b`** = spec và backend: domain, application, prompt AI, port + fake, migration, route, ADR. Bỏ design, e2e, dùng thử. Không đụng `e2e/` hay `apps/app/web/`. Spec viết cả AC của phần `f` và phải có mục "Hợp đồng API" cho `f`. Verify = `pnpm typecheck && pnpm test && pnpm e2e:lock:check && pnpm migrations:check`; ghi "e2e chưa chạy" vào Workflow log. Có review độc lập trước khi đóng. Chạy liền các mục `b` của đợt.
- **Claude Code (có Chromium): mục `f`** = design, e2e và khoá, frontend, `user-tester`, soát UI, chụp màn gửi user, "Có gì mới", đóng story (✅ ở roadmap). Trước mục `f` đầu tiên của mỗi đợt: chạy `pnpm verify` để bắt lỗi e2e do các mục `b` gây ra.
- **`f` cần đổi backend:** thiếu nhỏ trong hợp đồng thì tự sửa, ghi vào Workflow log; đổi hợp đồng hay domain thì ghi thành mục `b` mới cho duet.
- **Nhánh của duet:** xuất phát từ nhánh chung ở trên và push thẳng vào đó. Môi trường không cho thì push nhánh của mình và ghi tên nhánh vào Workflow log của spec; user báo tên nhánh cho phiên `f` để merge về.
- **Gặp mục không thuộc phiên mình:** commit, push, dừng. Báo user: vừa xong gì, mục kế, phiên nào chạy, lệnh cần gõ.

## Thứ tự
| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 200 khoảng trắng khi cuộn (/bugfix) | Claude Code | ✅ | de1d9fbc |
| | **Đợt 1: soát được, sửa được** | | | |
| 2 | 202b ngày AI đoán | duet | chờ | |
| 3 | 203b chuyển dòng nháp sang ngày khác | duet | chờ | |
| 4 | 201b title ticket cho nháp | duet | chờ | |
| 5 | 204b chuyển ngày worklog đã log, ADR-0044 bổ sung | duet | chờ | |
| 6 | 202f | Claude Code | chờ | |
| 7 | 203f | Claude Code | chờ | |
| 8 | 201f title, nhóm ticket khi xem | Claude Code | chờ | |
| 9 | 204f | Claude Code | chờ | |
| | **Đợt 2: tự log theo giờ hẹn** | | | |
| 10 | 205, 206: design trước backend, user duyệt | Claude Code | chờ (cần user) | |
| 11 | 205b cấu hình giờ hẹn, ngưỡng, giữ lại dòng; ADR log theo hẹn | duet | chờ | |
| 12 | 206b chạy lúc tới giờ, kết quả, lỗi | duet | chờ | |
| 13 | 207b hoàn tác | duet | chờ | |
| 14 | 205f | Claude Code | chờ | |
| 15 | 206f | Claude Code | chờ | |
| 16 | 207f | Claude Code | chờ | |

Mọi mục còn lại chạy bằng `/feature <số>`, đúng phần của phiên mình. Design 205, 206 làm trước backend vì user còn duyệt màn, tránh sửa lại API.

## Hẹn kế
Không hẹn. Mục kế là 2 (202b), của **duet**: user mở phiên duet ở nhánh này rồi gõ `/campaign next`

## Cần user xác nhận cuối chiến dịch

## Việc user phải làm tay
