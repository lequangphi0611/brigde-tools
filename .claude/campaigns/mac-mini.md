# Campaign mac-mini
- Trạng thái: **tạm dừng, bàn giao cho bên khác** (user 2026-12-24). Bên nhận chạy `/campaign resume mac-mini`.
- Mục tiêu: chuyển máy chạy app từ Windows sang Mac mini bằng một lệnh ở mỗi máy (app, DB, bí mật, log), sau đó deploy trên Mac; Windows giữ nguyên. Lộ trình: `docs/product/roadmap.md`, mục "Chuyển sang Mac mini".
- Quyền uỷ: **toàn bộ** (user chốt 2026-12-24): tự duyệt spec, test, review; commit và push lên nhánh chiến dịch. Không tự tạo hay merge PR. Nhóm "Phải hỏi user" của `/advise` vẫn dừng hỏi, trừ các điểm đã chốt dưới đây.
- Đã chốt (user 2026-12-24): gói mã hoá bằng mật khẩu, có khoá chủ đi cùng DB (ADR-0074); gói không mang token `gh`; `ghHost` trong `config.json`, không UI; đóng gói xong thì app Windows dừng hẳn; đổi máy chủ GitHub khi DB có dữ liệu thì từ chối chạy; **không có CI macOS** (Mac mini là máy công ty).
- Nhịp: tự động, chờ 0 phút (chạy liền)
- Nhánh: `claude/clever-johnson-gjotg9` · PR: user yêu cầu tạo 2026-12-24 (181 và bước 1–3 của 179). Merge rồi thì làm tiếp trên nhánh mới từ `main` và sửa dòng này
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi e2e đã khoá hoặc hành vi trên Windows; dependency mới.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 181 `ghHost` trong `config.json` | /feature | ✅ | 5b58abf8 |
| 2 | 179 cài và chạy nền trên macOS | /feature | đang làm (bước 1–3 xong, bước 4 dở) | |
| 3 | 182 deploy, rollback trên macOS | /feature | chờ | |
| 4 | 180 khôi phục trên máy mới | /feature | chờ | |
| 5 | 183 đóng gói trên Windows | /feature | chờ | |

## Hẹn kế
Không hẹn, chờ bên nhận.

## TODO bàn giao
- [ ] **179 bước 4, 3 test đỏ.** Lấy bản dở: `git cherry-pick -n 134e5375`. Test đỏ trong `launchd-task-scheduler.darwin.test.ts`: "query: đang chạy", "run > đang chạy: không làm gì", "end: lỗi mà vẫn chạy". Nguyên nhân: test khởi tạo `running: true` mà không có `pid`, nên `testing/fake-launchctl.mjs` in `pid = undefined`. Cho đồ giả một pid mặc định; không thấy lỗi ở adapter.
- [ ] 179 bước 5–11 theo spec, rồi review **cả** bước 1–3 (chưa qua reviewer), verify, whats-new. Ràng buộc: không sửa file test cũ nào.
- [ ] 182, 180, 183: spec còn draft, chưa có kế hoạch implement; analyst hoàn thiện khi tới lượt.
- [ ] 183: thêm kiểm trên Linux "build từ đúng danh sách file trong gói" vì không có CI macOS.
- E2e 092 "Banner tới giờ" đỏ ngẫu nhiên có sẵn trên `main`; sửa ở mục 3e-1 của `.claude/campaigns/todo.md`, không sửa ở đây.
- ADR LaunchAgent là **0075** (0073 đã thuộc nhánh Slack catch-up). Kiểm số trên mọi nhánh và PR đang mở trước khi thêm ADR hay story.

## Cần user xác nhận cuối chiến dịch
- 181: `ghHostRenamedFrom` chỉ cần khác rỗng, không kiểm định dạng, để điền lại được tên đã gõ nhầm.
- 179: `service.json` chép cả biến proxy của phiên cài (có thể chứa mật khẩu proxy), quyền file 0600.

## Việc user phải làm tay
- Sau 179: mục "Thử sớm" của spec 179 trên Mac mini (không chặn chiến dịch).
- Sau 183: bảng M (spec 179, 182) và P (spec 180, 183).
