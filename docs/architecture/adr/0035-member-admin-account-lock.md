# ADR-0035: Màn Thành viên: khoá tài khoản, thu hồi phiên, đặt lại mật khẩu trên web

- Trạng thái: Proposed
- Ngày: 2026-12-09
- Liên quan: story 033 (spec `docs/features/033-admin-members/spec.md`), 062 (nhiều admin, đề xuất tách); ADR-0030 (tài khoản, phiên), ADR-0031 (quyền, đọc lại mỗi request), ADR-0032 (khu Quản trị), ADR-0033 (đặt lại mật khẩu, buộc đổi), ADR-0034 (link nguồn)

## Bối cảnh
- Epic M2: "admin khoá tài khoản → request kế tiếp của member bị chặn"; "admin sửa quyền → có hiệu lực ở request kế tiếp". Không có CLI quản trị (ADR-0031 mục 8): mọi sửa tài khoản đi qua màn Thành viên.
- Phiên lưu phía server, thu hồi = xoá hàng (ADR-0030). Vai trò và quyền đọc lại từ DB mỗi request (ADR-0031). `LogIn` băm scrypt ngoài giao dịch rồi cấp phiên trong `UnitOfWork`.
- `ResetPassword` (ADR-0033) tra theo username, mật khẩu tạm chỉ ra stdout của CLI trên máy server.
- Trước 062 nhánh thật chỉ có một admin (thiết lập một lần, link mời không cấp admin).

## Các lựa chọn
- **Lưu trạng thái khoá:** (a) cột `locked_at` trên `user_account`; (b) chỉ xoá phiên + đổi hash thành giá trị không khớp (không mở lại được mà giữ mật khẩu cũ, không phân biệt được "khoá" với "quên mật khẩu"); (c) bảng sự kiện khoá/mở (lịch sử trên UI, ngoài phạm vi). → (a).
- **Chặn tài khoản khoá:** (a) chỉ xoá phiên lúc khoá; (b) xoá phiên + `LogIn` từ chối (kiểm lại trong giao dịch) + `ResolveSession` trả `null`. (a) để lọt phiên cấp giữa lúc so mật khẩu và lúc khoá. → (b).
- **Báo lỗi đăng nhập tài khoản khoá:** (a) luôn `invalid_credentials`; (b) `account_locked` trước khi kiểm mật khẩu (lộ username tồn tại); (c) `account_locked` chỉ khi mật khẩu đúng.
- **Thu hồi phiên khi đổi quyền / vai trò:** (a) thu hồi; (b) không, dựa vào đọc lại mỗi request.
- **Đặt lại mật khẩu trên web:** (a) trả mật khẩu tạm một lần trong response; (b) admin tự nhập mật khẩu tạm (admin biết mật khẩu, phải chọn đủ mạnh); (c) chỉ CLI.
- **Đồng thời sửa quyền:** (a) ghi sau thắng; (b) khoá lạc quan (phiên bản/ETag, thêm cột và nhánh lỗi UI).

## Quyết định (đề xuất)
1. Migration `0018`: `user_account.locked_at TEXT` (`NULL` = không khoá). Không lưu người khoá (log `[auth]` có).
2. Khoá = ghi `locked_at` + xoá mọi phiên trong một `UnitOfWork`; idempotent. `LogIn` kiểm khoá sau khi mật khẩu đúng và kiểm lại trong `UnitOfWork` trước khi cấp phiên; `ResolveSession` trả `null` cho tài khoản khoá. Mở khoá chỉ xoá `locked_at`.
3. Báo `403 account_locked` chỉ khi mật khẩu đúng (c); sai mật khẩu giữ `invalid_credentials`.
4. Khoá và đặt lại mật khẩu thu hồi phiên; sửa quyền, sửa username (và hạ admin ở 062) không thu hồi (b).
5. Đặt lại mật khẩu trên web dùng lõi `ResetPassword` theo `userId` (`resetById`), mật khẩu tạm hệ thống sinh, trả đúng một lần trong response (`Cache-Control: no-store`), không log, không lưu ở client. Chưa có hạn mật khẩu tạm (xem lại ở 032).
6. Mọi route `/api/admin/members/:id/*` theo `userId` (không theo username, vì username sửa được).
7. Mỗi thao tác một giao dịch `BEGIN IMMEDIATE`, kiểm lại điều kiện trong giao dịch; sửa quyền là thay toàn bộ, ghi sau thắng (a). Web tải lại danh sách sau mỗi thao tác và khi focus.
8. 033 chỉ cho thao tác (trừ sửa username) lên member khác chính mình (`memberActionDecision`: `cannot_target_self`, `target_is_admin`). Nhiều admin và luật "admin cuối chưa khoá" thuộc 062, nới đúng hàm quyết định này.

## Hệ quả
- Epic M2 "khoá → request kế tiếp bị chặn" đạt được kể cả khi khoá xảy ra giữa một lần đăng nhập.
- Mật khẩu tạm đi qua HTTP một lần (sau 032 là HTTP trong LAN, rủi ro đã chấp nhận ở GATE 2) và qua kênh admin dùng để gửi cho member; mật khẩu tạm chưa dùng còn hiệu lực vô hạn tới khi đặt lại lần nữa.
- Member bị khoá vẫn tự tạo được tài khoản mới nếu link nguồn còn đang mời: UI nhắc dừng link, không tự dừng.
- Rollback về bản trước 033: `RollbackDbPlan = restore` (ADR-0027), mất trạng thái khoá.
- CLI `user list` thêm cột `locked=`; CLI không mở khoá (không cần: 033 không khoá được admin; 062 giữ ít nhất một admin chưa khoá).
