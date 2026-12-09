# ADR-0033: CLI khôi phục mật khẩu (lệnh `user` của CLI `service`) và buộc đổi mật khẩu

- Trạng thái: Accepted (2026-12-09)
- Ngày: 2026-12-09
- Liên quan: story 060 (spec `docs/features/060-cli-password-recovery/spec.md`), 033 (màn Thành viên, dùng lại cơ chế đặt lại); ADR-0026 (chạy nền), ADR-0027 (deploy, `bridge-tools.cmd`), ADR-0030 (tài khoản, phiên), ADR-0031 (không có CLI quản trị); epic `docs/product/epics/platform.md` (GATE 3, GATE 4)

## Bối cảnh
- GATE 3/4: phải luôn có lối khôi phục khi admin (kể cả admin duy nhất) quên mật khẩu, chỉ từ máy server; không có CLI quản trị tài khoản/quyền.
- Từ 029 tới 060 lối tạm là xoá bảng `user_account`, `user_session`, `viewing_project` bằng lệnh `node:sqlite` (mất tài khoản, quyền, project đang xem).
- `bridge-tools.cmd` (cài một lần, deploy không viết lại) chỉ chạy `apps/app/src/cli/service/main.ts` của release hiện hành. Luật L6: `cli/service/` không import `contexts/`.
- `app.db` ở WAL, `busy_timeout = 5000`, giao dịch `BEGIN IMMEDIATE`; app đọc phiên, tài khoản, quyền từ DB mỗi request, không cache.
- `LoginThrottle` nằm trong bộ nhớ process app.

## Các lựa chọn
- **Điểm vào lệnh:** (a) lệnh con `user` của CLI `service`, code ở `cli/user/`, `cli/service/main.ts` nạp động khi lệnh là `user`; (b) script `pnpm user` + file `.cmd` mới (bản đã cài không có file mới tới khi cài lại); (c) route HTTP loopback-only do CLI gọi (cần app đang chạy, mở thêm bề mặt "loopback = quyền admin" mà GATE 3 đã loại).
- **Cách ghi:** (a) CLI mở thẳng `app.db` (process thứ hai) khi app chạy hay tắt; (b) bắt dừng app trước (thêm thao tác, app phải dừng đúng lúc người dùng cần vào lại).
- **Mật khẩu tạm:** (a) hệ thống sinh ngẫu nhiên, in một lần ra stdout; (b) người chạy nhập (argv lộ lịch sử/danh sách process; stdin ẩn ký tự trên Windows tốn công).
- **Buộc đổi:** (a) cột cờ trên `user_account`, cổng phiên chặn mọi route trừ đăng xuất và đổi mật khẩu; (b) chỉ chặn ở web (API vẫn mở: không thật sự buộc).

## Quyết định (đề xuất)
1. Lệnh `user list` | `user reset-password <username> [--yes]` là lệnh con của CLI `service` (`bridge-tools.cmd user …`, `pnpm -s service user …`). Code ở `apps/app/src/cli/user/`, được import `contexts/identity-access/` và `shared/`; `cli/service/main.ts` nạp bằng `await import()` chỉ khi lệnh là `user`. L6 giữ nguyên; thêm L11 (`cli/user/` không import `tools/`, `server/`, `test-harness/`, `composition-root.ts`).
2. CLI mở thẳng `<dataDir>\app.db` (`dataDir` tính như `deploy`: env process đè bằng `env` của `service.json`), chạy được khi app chạy hay tắt, không lấy `instance.lock`, không gọi HTTP của app. Không tạo file khi thiếu DB, không chạy migration; từ chối schema cũ hơn `0016` hoặc mới hơn code.
3. `ResetPassword` (application Identity, dùng chung CLI/harness/033): sinh mật khẩu tạm (port `TemporaryPasswords`, 16 ký tự từ bảng 31 ký tự dễ đọc, nhóm 4, ≈ 79 bit), băm ngoài giao dịch; trong một `UnitOfWork`: ghi hash, bật `must_change_password`, xoá phiên hết hạn rồi mọi phiên của tài khoản còn lại (`revoked` chỉ đếm phiên còn hạn). Mật khẩu tạm chỉ ra stdout của lệnh, không vào log hay file.
4. Migration `0016-password-reset.sql`: cột `must_change_password INTEGER NOT NULL DEFAULT 0` trên `user_account`.
5. Cổng phiên: phiên của tài khoản có cờ chỉ gọi được route công khai, `DELETE /api/session`, `PUT /api/account/password`; còn lại `403 { error: "password_change_required" }` (sau `401`, trước `403 forbidden`). Đổi mật khẩu thành công tắt cờ. Web chuyển người có cờ tới trang buộc đổi.
6. CLI không ghi `app.log` (tránh hai process ghi/xoay vòng cùng file); dấu vết ở `[auth] LOGIN … must_change=1`, `[auth] PASSWORD_CHANGED … forced=1`. CLI không xoá `LoginThrottle` (in dòng nhắc đợi hoặc `restart`).

## Hệ quả
- Bản đã cài nhận lệnh mới ngay sau deploy lên 060, không phải cài lại `bridge-tools.cmd`.
- Ai chạy được lệnh trên máy server (đọc được `app.db`) đặt lại được mật khẩu mọi tài khoản: cùng ranh giới tin cậy với file DB, chấp nhận (GATE 3).
- Thu hồi phiên và mật khẩu mới có hiệu lực ở request kế tiếp mà không restart app. Đếm đăng nhập sai còn nguyên tới hết cửa sổ 15 phút.
- Process thứ hai ghi DB: có thể gặp `SQLITE_BUSY` khi app giữ giao dịch ghi lâu hơn 5 giây → CLI báo `db_busy`, chạy lại.
- 033 dùng lại `ResetPassword` và cờ buộc đổi; chỉ thêm route admin và luật ai được đặt lại cho ai.
- Rollback về bản trước 060: khôi phục DB (`RollbackDbPlan = restore`, ADR-0027).

## Để mở
- Hạn dùng mật khẩu tạm (xem lại ở 033 khi đặt lại cho member qua LAN).
- Kênh CLI → app để xoá đếm đăng nhập sai, nếu thực tế hay vướng.
