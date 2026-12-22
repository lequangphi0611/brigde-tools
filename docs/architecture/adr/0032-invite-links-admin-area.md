# ADR-0032: Link mời (token, lưu trữ, địa chỉ) và khu Quản trị là tool hệ thống

- Trạng thái: Accepted
- Ngày: 2026-12-08
- Liên quan: story 058 (spec `docs/features/058-admin-area-invite-links/spec.md`), 059 (tạo tài khoản qua link), 032 (LAN, link bằng địa chỉ LAN), 033 (màn Thành viên); epic `docs/product/epics/platform.md` (GATE 4 mục 2–3, rủi ro "lộ link mời", "ADR cần viết" mục 2); ADR-0017 (shell nhiều tool, `ToolDefinition`), ADR-0028 (tool không import context nền tảng), ADR-0030 (token phiên băm sha256), ADR-0031 (danh mục tool cấp được, tool hệ thống, `checkToolGrants`, `SetUserAccess`), ADR-0027 (bản sao DB, rollback)

## Bối cảnh
- GATE 4: admin tạo **link mời** trên khu **Quản trị** (mục sidebar chỉ admin thấy, tool hệ thống trong registry), chọn tool + project, dùng nhiều lần, không giới hạn số người, hạn dùng tuỳ chọn (mặc định 7 ngày, có "không hạn"), dừng được, không sửa được, không bao giờ cấp admin. Quyền trên link là mẫu chép vào tài khoản lúc tạo (059).
- 030 đã có danh mục tool cấp được, `SYSTEM_TOOLS` (rỗng), `decideRouteAccess` từ chối tool hệ thống với member ở mọi mức, `checkToolGrants`, `SetUserAccess`.
- Trước 032 app chỉ nghe loopback: link mời chỉ có thể là `http://localhost:<port>/…`; 032 đổi sang địa chỉ LAN. Admin vẫn mở app bằng `localhost` trên laptop sau 032.
- Identity không đọc bảng Tracking; web của một tool không import tool khác.

## Các lựa chọn
- **Lưu token:** (a) lưu rõ, admin sao chép lại từ danh sách khi link đang mời; (b) chỉ lưu `sha256` như phiên (ADR-0030), link hiện một lần lúc tạo. (b) an toàn hơn khi lộ `app.db`/bản sao DB, nhưng link dùng nhiều lần và sống dài nên admin cần gửi lại; mất link thì phải tạo link mới, danh sách đầy link trùng quyền và việc truy vết "vào qua link nào" (033) phân mảnh. Người đọc được `app.db` (chỉ trên máy server) vốn đã đọc được toàn bộ nội dung issue; hệ quả xấu nhất của (a) là tạo được tài khoản member với quyền của link, chặn được bằng dừng mời và khoá tài khoản → **đề xuất (a)** (spec 058 Câu hỏi 1).
- **Lưu quyền mẫu:** (a) cột JSON trên `invite_link`; (b) hai bảng như `user_tool_grant`/`user_project_grant` (ADR-0031). Quyền mẫu bất biến, luôn đọc cả khối, không truy vấn theo project; ADR-0031 chọn bảng vì quyền người dùng bị sửa và lọc (031/033) → chọn (a).
- **Địa chỉ trong link:** (a) server dựng từ hàm `inviteBaseUrl()` do composition root cấp, không lưu; (b) web dựng từ `window.location.origin`; (c) lưu URL đầy đủ lúc tạo. (b) sai sau 032 (admin mở bằng `localhost` nhưng link gửi đi phải là địa chỉ LAN); (c) link tạo trước 032 giữ `localhost` mãi → chọn (a).
- **Khu Quản trị:** (a) tool hệ thống `admin` (`SYSTEM_TOOLS`, `ToolDefinition.system`), route `tool: "admin"` với `read`/`write`; (b) route `tool: "app"` + `adminOnly`. `adminOnly` chỉ đi với `read` (ADR-0031), route ghi `app` lại mở cho mọi người đã đăng nhập ở mức `self` → chọn (a).
- **Danh sách project cho bộ chọn:** (a) port Identity `GrantableProjectCatalog`, adapter cấu trúc bọc `TrackingRepository.listProjects()` lắp ở composition root (mẫu `ServerGitHubLogin`), route nền tảng `GET /api/admin/grantable-tools`; (b) web khu Quản trị gọi `GET /api/viewing-project` của translator. (b) buộc khu Quản trị biết API từng tool và 031 sẽ lọc route đó theo người xem → chọn (a).
- **Vị trí web:** (a) `apps/app/web/src/app/admin/` (nền tảng, như `app/identity/`, đọc tên tool từ registry); (b) `tools/admin/` (không được import registry/tool khác, phải lấy tên tool từ server) → chọn (a).

## Quyết định (đề xuất)
1. **Link mời** là aggregate của Identity & Access: `{ id, token, grants, createdBy, createdAt, expiresAt | null, stoppedAt | null, stoppedBy | null }`, không có vai trò. Chỉ một thay đổi sau khi tạo: **dừng mời** (một chiều, chỉ khi đang mời). Không có route sửa/xoá.
2. **Trạng thái** tính từ `Clock`, không lưu: `stopped` (ưu tiên) → `expired` (`now ≥ expiresAt`) → `active`.
3. **Quyền mẫu**: `checkToolGrants` (030) + ít nhất một tool + tool `scope: "project"` có ít nhất một project **đang theo dõi lúc tạo**; lưu JSON đã chuẩn hoá. 059 chép quyền bằng `checkToolGrants` + `UserAccessRepository.replaceGrants` trong cùng giao dịch tạo tài khoản (kiểm lại theo danh mục hiện hành). Sửa bởi ADR-0034: không gọi `SetUserAccess.set` vì `UnitOfWork` không lồng và `set` tự mở giao dịch.
4. **Token**: 32 byte ngẫu nhiên base64url, `UNIQUE`, lưu rõ; API chỉ trả URL cho link `active` và chỉ cho admin; không bao giờ vào log `[auth]`. 059 tra bằng token chính xác.
5. **Địa chỉ link mời** = `inviteBaseUrl() + "/invite/" + token`, dựng ở `server/identity/`, không lưu. 058: `http://localhost:<port>` (cùng nguồn `baseUrl` của toast). 032 chỉ thay hàm trong composition root.
6. **Khu Quản trị** là tool hệ thống `admin`: `SYSTEM_TOOLS = ["admin"]`, route `/api/admin/*` khai `{ tool: "admin", access: "read" | "write" }`; web `app/admin/` với `ToolDefinition { id: "admin", system: true }`, URL `/admin/*`, guard `requireTool("admin")`. Màn Thành viên (033) đặt cùng khu.
7. Migration `0015-invite-links.sql` (bảng `invite_link`).

## Hệ quả
- Lộ `app.db` hoặc bản sao DB lộ token của link đang mời (tạo được tài khoản member tới khi link dừng/hết hạn). README vận hành ghi rủi ro này cùng rủi ro lộ link; hạn mặc định 7 ngày giới hạn cửa sổ.
- Link tạo trước 032 tự hiện địa chỉ LAN sau 032 (URL tính lại mỗi lần đọc).
- Sau 058, trước 059, link chưa mở được (không có trang `/invite/<token>`); trước 032 người ở máy khác không tới được app.
- `api-route.test.ts` thêm bốn route `tool: "admin"`; `decideRouteAccess` không đổi.
- Rollback về bản trước 058: `RollbackDbPlan = restore` (ADR-0027), mất link mời đã tạo.
- ADR-0017 và ADR-0028: tool hệ thống đầu tiên là `admin`, sống ở `app/admin/` (web) và `server/identity/` (HTTP), không có thư mục `tools/admin/`.

## Bổ sung 120a (ADR-0056)
- Thay đổi thứ hai của link mời sau khi tạo (ngoài "dừng mời"): gỡ board từ UI bỏ board khỏi quyền mẫu của **mọi** link (mọi trạng thái; `InviteRepository.removeProjectFromTemplates`), link giữ trạng thái và token; quyền mẫu còn `projects: []` giữ nguyên. Link mời còn hiệu lực có board tính là "người khác" khi member xin gỡ board (`shared_with_others`).
