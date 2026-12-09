# ADR-0036: Nhiều admin: đổi vai trò, luật admin cuối chưa khoá, kiểm lại người thao tác trong giao dịch

- Trạng thái: Accepted
- Ngày: 2026-12-09
- Liên quan: story 062 (spec `docs/features/062-multi-admin/spec.md`), 033 (màn Thành viên), 063 (menu ⋯); ADR-0030 (tài khoản, phiên), ADR-0031 (quyền, admin không có hàng quyền, đọc lại mỗi request), ADR-0033 (đặt lại mật khẩu, CLI khôi phục), ADR-0035 (khoá, thu hồi phiên, `memberActionDecision`), ADR-0011 (`UnitOfWork`)

## Bối cảnh
- Trước 062 nhánh thật chỉ có một admin (thiết lập một lần; link mời không cấp admin), nên 033 chỉ cho thao tác lên member. GATE 3 epic: "admin quên mật khẩu → một admin khác đặt lại hoặc CLI; không cho member xác nhận khôi phục admin; khuyến nghị luôn có 2 admin".
- Cổng phiên và cổng phân quyền chạy trước handler; handler `await` đọc body rồi mới gọi use case. Trong khe đó một request khác có thể hạ hoặc khoá chính người thao tác.
- `ResetMemberPassword` kiểm luật ngoài giao dịch, băm (async) rồi mới ghi trong `ResetPassword.resetById`.
- Admin không có hàng quyền (ADR-0031); vai trò đọc lại từ DB mỗi request (`ResolveSession`).

## Các lựa chọn
- **Giữ bất biến "≥ 1 admin chưa khoá":** (a) chỉ dựa vào "người thao tác là admin + không tự nhắm mình" ở cổng; (b) đếm admin chưa khoá trong giao dịch trước khi hạ/khoá; (c) kiểm lại người thao tác trong giao dịch; (d) (b) + (c). (a) hở khe cổng–giao dịch (hai admin hạ nhau cùng lúc → 0 admin).
- **Phạm vi kiểm lại người thao tác:** (a) chỉ đổi vai trò và khoá; (b) mọi thao tác ghi của màn Thành viên. (a) để admin vừa bị hạ vẫn hoàn tất đặt lại mật khẩu admin còn lại (chiếm admin) hay nâng người khác.
- **Mã lỗi khi người thao tác không còn là admin:** (a) mã riêng `409`; (b) `403 forbidden` như cổng phân quyền (web đã đọc lại phiên khi gặp mã này).
- **Quyền tool khi nâng/hạ:** (a) nâng xoá hàng quyền, hạ → không tool nào; (b) giữ hàng quyền "ngủ" khi là admin để trả lại khi hạ; (c) hạ → cấp mặc định mọi project đang theo dõi.
- **Thu hồi phiên khi đổi vai trò:** (a) thu hồi; (b) không (ADR-0035 mục 4).
- **API:** (a) `PUT …/role { role }` idempotent; (b) `POST …/promote`, `POST …/demote`.

## Quyết định
1. (d): mọi use case ghi của màn Thành viên đọc lại người thao tác và tài khoản đích trong `UnitOfWork`; người thao tác phải là admin chưa khoá, không → `actor_not_admin`. Hạ hoặc khoá một admin chưa khoá còn kiểm `countUnlockedAdmins() > 1` trong cùng giao dịch, không → `last_admin`. Admin chưa khoá = `role = admin` và `locked_at IS NULL` (tính cả admin đang buộc đổi mật khẩu).
2. Phạm vi (b): `ChangeRole`, `LockAccount`, `UnlockAccount`, `ResetMemberPassword` (qua `guard` trong giao dịch của `ResetPassword.resetById`), `SetMemberAccess`, `ChangeUsername`. `ResetPassword.reset(username)` của CLI/harness không có guard.
3. `actor_not_admin` → HTTP `403 { error: "forbidden" }`; `last_admin` → `409`.
4. Nâng xoá mọi hàng quyền trong cùng giao dịch (giữ invariant ADR-0031); hạ → member không tool nào, admin cấp lại bằng "Sửa quyền".
5. Đổi vai trò không thu hồi phiên; có hiệu lực ở request kế tiếp.
6. `PUT /api/admin/members/:id/role { role: "admin" | "member" }`, idempotent (cùng vai trò → `200`, không ghi, không log). Log `[auth] ROLE_CHANGED user=<id> by=<id> from=<role> to=<role>` chỉ khi đổi.
7. Không tự hạ, không tự khoá (`cannot_target_self`). `set_access` lên admin vẫn `target_is_admin`. Nâng/hạ tài khoản đang khoá được phép (không đổi số admin chưa khoá).
8. Không thêm đường khôi phục admin nào khác: admin khác đặt lại trên web, hoặc CLI `user reset-password` (060). Không CLI đổi vai trò hay mở khoá.

## Hệ quả
- Qua HTTP, `last_admin` thực tế không xảy ra (người thao tác luôn là admin chưa khoá khác đích); nó là lưới an toàn khi thêm đường gọi mới. Bất biến được khoá bằng test hai kết nối SQLite.
- Admin vừa bị hạ/khoá không hoàn tất được request quản trị đang bay; web của họ đọc lại phiên và rời khu Quản trị.
- Mỗi thao tác ghi thêm một lần đọc tài khoản người thao tác trong giao dịch (không đáng kể).
- Bất biến cùng CLI khôi phục bảo đảm luôn đưa được một admin trở lại, kể cả khi mọi admin khác bị khoá.
- Mọi admin ngang nhau: một admin có thể hạ/khoá mọi admin khác trừ mình; lối thoát là CLI trên máy server. "Chủ app" ngoài phạm vi.
- Không migration; rollback về bản trước 062 không mất dữ liệu (admin được nâng vẫn là admin, bản cũ chỉ không cho thao tác lên họ).
