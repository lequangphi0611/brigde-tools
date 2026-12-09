# ADR-0034: Tạo tài khoản qua link mời (route công khai, giới hạn, link nguồn)

- Trạng thái: Accepted (2026-12-09)
- Ngày: 2026-12-09
- Liên quan: story 059 (spec `docs/features/059-invite-signup/spec.md`), 058 (link mời, ADR-0032), 033 (màn Thành viên, đọc link nguồn), 032 (LAN, allowlist `Host`); ADR-0030 (tài khoản, phiên, route công khai, throttle đăng nhập), ADR-0031 (`checkToolGrants`, `SetUserAccess`), ADR-0011 (`UnitOfWork` không lồng), ADR-0027 (rollback DB); epic `docs/product/epics/platform.md` (GATE 4 mục 2–6, rủi ro "lộ link mời", "username GitHub tự khai")

## Bối cảnh
- GATE 4: người nhận link mời tự tạo tài khoản `member` bằng username GitHub tự khai + mật khẩu tự đặt qua HTTP; quyền trên link là mẫu chép lúc tạo; link dừng/hết hạn bị từ chối; không bao giờ cấp admin.
- Đây là route đầu tiên **ghi dữ liệu mà không cần phiên** ngoài `/api/setup` (loopback) và đăng nhập. Rủi ro chính là link bị lộ, không phải dò token (token 256 bit, ADR-0032).
- `UnitOfWork` không lồng; `SetUserAccess.set` tự mở giao dịch, nên không gọi được trong giao dịch tạo tài khoản như 058 D-6 đã ghi.
- 033 cần biết tài khoản vào qua link nào; 058 đã dời "số người đã vào" sang 059. `invite_link.created_by` đã tham chiếu `user_account`.

## Các lựa chọn
- **Bề mặt API:** (a) `GET /api/invites/:token` + `POST /api/invites/:token/signup`, công khai, tool `app`; (b) gửi token trong thân `POST` (tránh token trong đường dẫn; không có log request nên lợi ích nhỏ, URL web vẫn chứa token).
- **Lỗi link:** (a) một mã `invite_unavailable` cho sai/dừng/hết hạn; (b) mã riêng từng trạng thái.
- **Giới hạn:** (a) theo địa chỉ client, tính mọi lần gửi form; (b) theo link; (c) không giới hạn (dựa vào dừng mời).
- **Link nguồn:** (a) bảng riêng `invite_signup`; (b) cột `user_account.invite_id` (vòng khoá ngoại với `invite_link.created_by`).
- **Kiểm username tồn tại trên GHES:** (a) không; (b) qua `gh api users/<login>`.

## Quyết định (đề xuất)
1. Hai route công khai (a), tool `app`: `GET /api/invites/:token` (xem trước: tool + project đang theo dõi, không lộ id/token/người tạo), `POST /api/invites/:token/signup` (thân strict `{ username, password }`, `201` + cookie phiên như `/api/setup`). Web `/invite/<token>` không sidebar, miễn guard phiên.
2. Một mã `404 invite_unavailable` cho mọi link không dùng được; lý do (`unknown`/`stopped`/`expired`/`template_invalid`) chỉ vào log `[auth]`.
3. `SignUpWithInvite`: kiểm định dạng, chính sách, link, trùng trước; băm ngoài giao dịch; trong một `UnitOfWork` kiểm **lại** trạng thái link tại `Clock` và username trùng, rồi thêm tài khoản `member` (`must_change_password` = 0), chép quyền mẫu bằng `checkToolGrants` + `UserAccessRepository.replaceGrants` (không qua `SetUserAccess.set`), ghi link nguồn, ghi lần đăng nhập, tạo phiên. Lỗi `UNIQUE` của `username_key` (đua) → `username_taken`.
4. `SignupThrottle` trong bộ nhớ: 10 lần gửi form / 15 phút / địa chỉ client, tính cả lần thành công; hàm quyết định của `LoginThrottle` được tham số hoá (đăng nhập giữ 5 lần / 15 phút). `GET` xem trước không giới hạn. Token sai dạng ở POST vẫn tính throttle và log `INVITE_SIGNUP_FAIL reason=unknown invite=-`.
5. Migration `0017-invite-signup.sql`: bảng `invite_signup(user_id PK → user_account, invite_id → invite_link, created_at)`. DTO link mời của admin thêm `joinedCount`.
6. Không kiểm username tồn tại trên GHES ở 059 (biến trang công khai thành máy dò danh bạ GHES, thêm phụ thuộc `gh`, username không dùng để phân quyền); để dưới đường cắt cùng xác minh OAuth GHES.
7. Không event mới (project đang xem mặc định theo ADR-0029/0031; báo admin khi có người vào nằm dưới đường cắt).

## Hệ quả
- Ai có link đang mời tạo được tài khoản `member` với quyền của link cho tới khi admin dừng link; giới hạn theo địa chỉ chỉ làm chậm tạo hàng loạt từ một máy. Biện pháp: dừng mời có hiệu lực ngay (kể cả form đang mở), log mỗi lần tạo kèm link nguồn và địa chỉ, khoá tài khoản ở 033.
- Người cầm link biết được một username đã có tài khoản (`username_taken`): chấp nhận, username GitHub không bí mật.
- 032 phải đưa `/invite/*` và `/api/invites/*` vào nhóm route công khai qua allowlist `Host`.
- Rollback về bản trước 059: `user_version 17 > 16` → khôi phục bản sao DB, mất tài khoản tạo sau deploy.
- Bổ sung ADR-0032 mục hợp đồng cho 059: chép quyền không gọi `SetUserAccess.set` trong cùng giao dịch (không lồng được), dùng cùng hàm kiểm `checkToolGrants`.
