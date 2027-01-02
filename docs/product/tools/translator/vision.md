# Vision — GH Issue Translator

Tool chạy nền trên Windows, theo dõi các GitHub Projects (v2) tiếng Nhật, báo khi có task mới và dịch sẵn sang tiếng Việt bằng `claude -p` local.

- **Vấn đề:** backlog và issue của dự án Nhật toàn tiếng Nhật; phải tự vào kiểm tra và tự dịch.
- **Người dùng:** một người, làm nhiều project, chung một tài khoản GitHub. Localhost, không auth.
- **Mục tiêu:** mở ra là có bản dịch; chỉ bị báo điều mình quan tâm; tắt được khi không muốn nghe.
- **Quy mô:** 10–50 issue + comment mới/ngày, tổng các project.

## Phạm vi

| Hạng mục | MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|---|
| Nguồn | Nhiều Projects v2, thêm/xoá từ UI | | Issue không nằm trên board |
| Sự kiện báo | Issue mới, assign/mention tôi, comment mới — theo project | | Issue bị sửa (vẫn dịch lại, không báo) |
| Nội dung dịch | Title, body, comment | | Field của Project, chữ trong ảnh |
| Chiều dịch | Nhật→Việt | Việt→Nhật + post comment qua gh | |
| Glossary | Chung + riêng từng project | | |
| Listen/unlisten | Toàn cục, project, issue | | Đồng bộ subscribe lên GitHub |
| Lõi dịch | Package `core-translate` dùng chung với tool dịch chat | | |
| Ứng dụng chứa | Một tool "Issue Translator" trong app localhost "Bridge Tools" (shell có sidebar, 008) | Nhiều tool chung một app: cùng process, cùng cổng (user định hướng 2026-12-01) | |
| Truy cập UI | Chỉ máy local (`127.0.0.1`, kiểm `Host`, không đăng nhập) | Chia sẻ chỉ xem + đăng nhập (sau MVP, user định hướng 2026-12-01) | |

## Roadmap

Chi tiết theo mốc và story: [roadmap.md](../../roadmap.md).

Sau MVP (approved 2026-12-05): epic nền tảng chia sẻ (đăng nhập, quyền theo tool/board, AI core LiteLLM) ở [epics/platform.md](../../epics/platform.md); tool thứ hai **Prompt Coach** (review prompt Claude Code, học sau khi sai) ở [tools/prompt-coach/](../prompt-coach/vision.md).

## Câu hỏi mở (chưa chốt)

- [ ] Tạm dừng toàn cục vẫn dịch nền? ~~Listen lại project gom một toast tóm tắt?~~ (018: quét lại một board không báo gì)
- [x] github.com hay GHES? → **GHES**, hostname qua biến môi trường `GH_HOST` (gh CLI tự dùng; adapter chỉ cần truyền env xuống process `gh`).
- [ ] Chia sẻ chỉ xem + đăng nhập (sau MVP): bind ra ngoài `127.0.0.1` và cho máy khác xem nội dung issue công ty cần đối chiếu chính sách dữ liệu công ty (ràng buộc M0 "không mang dữ liệu công ty ra ngoài"). Khi làm: vẫn giữ kiểm `Host`, mở rộng allowlist cùng lúc với auth (ADR-0014).
- [ ] Nhiều tool trong "Bridge Tools": router và cấu trúc thư mục theo tool (vd. `/<tool>/…`, `apps/app/src/tools/<tool>/`?), cơ chế đăng ký tool vào sidebar. Chưa làm (YAGNI) tới khi có tool thứ hai; 008 chỉ có shell tối thiểu với một tool, route hiện tại `/` và `/issues/:id` giữ nguyên.
- [ ] Độ chi tiết filter `updated:` (ngày tuyệt đối, giờ/phút).
- [x] Lưu trữ: `node:sqlite` (ADR-0004).
- [x] Cách gọi `claude -p`: runner theo p-quizzz (ADR-0003). Còn spike trên Windows/Task Scheduler.
