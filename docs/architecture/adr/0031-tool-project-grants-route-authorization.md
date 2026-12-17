# ADR-0031: Quyền theo tool và project, phân quyền route theo `{ tool, access }` + vai trò

- Trạng thái: Accepted
- Ngày: 2026-12-08
- Liên quan: story 030 (spec `docs/features/030-tool-project-permissions/spec.md`), 031 (lọc dữ liệu translator theo project được cấp), 058/059 (link mời mang quyền), 033 (màn Thành viên); epic `docs/product/epics/platform.md` (GATE 1 mục 2, GATE 4 mục 1–3, mục 9.1, "ADR cần viết" mục 2); ADR-0017 (metadata `{ tool, access }`, `GET ⇔ read`, quyền ở server), ADR-0028 (tool không import context nền tảng), ADR-0029 (nợ: thiết lập riêng của người xem), ADR-0030 (tài khoản, phiên, cổng phiên). **Bổ sung bởi ADR-0053** (116): mức truy cập thứ tư `scoped` (member có tool ghi dữ liệu dùng chung trong phạm vi project được cấp, handler kiểm phạm vi); quyết định 4 (`write` chỉ admin) giữ cho mọi route không chuyển sang `scoped`

## Bối cảnh
- 029 đã có tài khoản với `role` (`admin`|`member`) và cổng phiên cho `/api/*`, nhưng chưa kiểm vai trò ở route nào (029 Câu hỏi 2). Mọi route đã khai `{ tool, access: "read" | "write" }` qua `createApiRouter` (ADR-0017).
- GATE 1: member chỉ dùng tool được cấp, và với translator chỉ các board admin chỉ định cho từng người. GATE 4: quyền là mẫu chép từ link mời lúc tạo tài khoản, admin sửa từng người ở màn Thành viên; không cấp admin qua link; khu Quản trị là tool hệ thống.
- ADR-0029 để nợ: nếu `write` = chỉ admin thì member không đổi được project đang xem; cần một mức cho thiết lập riêng (`access: "self"`).
- Tool không được import context nền tảng (ADR-0028): translator phải nhận phạm vi project qua tham số, như `viewerOf`.

## Các lựa chọn
- **Lưu quyền:** (a) hai bảng chuẩn hoá `user_tool_grant (user_id, tool)` + `user_project_grant (user_id, tool, project_id)`; (b) một cột JSON trên `user_account`; (c) bảng chung `(user_id, tool, resource_id NULL)`. (b) khó ràng buộc và khó truy vấn cho 031/033; (c) trộn "có tool" với "có project" trong một hàng, tool không có phạm vi cần hàng `NULL` đặc biệt → chọn (a).
- **Quyền của admin:** (a) ngầm định mọi quyền, không hàng nào; (b) chèn hàng quyền cho admin. (b) phải chèn lúc thiết lập và mỗi khi thêm tool/project, e2e đã khoá phải sửa → chọn (a).
- **Mức truy cập:** (a) thêm `self` vào `ApiAccess` và cờ `adminOnly` cho route đọc chỉ admin; (b) danh sách ngoại lệ theo đường dẫn; (c) mở `GET` cho mức khác ngoài `read`. (b) phân tán, dễ quên khi thêm route; (c) phá luật `GET ⇔ read` → chọn (a).
- **Nơi kiểm:** (a) cùng guard của cổng phiên, đọc quyền từ DB mỗi request; (b) đóng quyền vào phiên lúc đăng nhập. (b) không thu hồi được ngay (mục tiêu epic: sửa quyền có hiệu lực ở request kế tiếp) → chọn (a).
- **"Tôi là ai, được gì":** (a) mở rộng `GET /api/session`; (b) `GET /api/me` riêng. (a) guard web đã đọc và cache route này → chọn (a).

## Quyết định (đề xuất)
1. **Danh mục tool cấp được** do nền tảng khai (`GrantableTool { id, scope: "project" | "none" }`, hôm nay `translator`/`project`), truyền vào Identity như dữ liệu. **Tool hệ thống** (khu Quản trị từ 058) và `"app"` không cấp được. `createApiRouter` từ chối route có `tool` lạ.
2. **Quyền truy cập tool** của member lưu ở `user_tool_grant`, **project được cấp** ở `user_project_grant` (id mờ, translator = `TrackedProject.id`, không FK sang bảng của Tracking, không kiểm tồn tại). Ghi bằng `SetUserAccess`: thay toàn bộ trong một `UnitOfWork`. Migration `0014`.
3. **Admin = mọi quyền ngầm định**, không có hàng quyền.
4. **Mức truy cập route:** `read` (luôn `GET`), `self` (thiết lập riêng của chính người gọi, không `GET`, bắt buộc JSON), `write` (chỉ admin); `adminOnly` chỉ đi với `read`. `DELETE /api/session`, `PUT /api/account/password`, `PUT /api/viewing-project` là `self`. Route `self` chỉ được ghi dữ liệu của người dùng hiện tại: giữ bằng quy ước + review (router không kiểm được nội dung handler).
5. **Cổng phân quyền** chạy trong cùng guard với cổng phiên, sau xác thực: đọc vai trò + quyền từ DB mỗi request, `decideRouteAccess` (hàm thuần, bảng quyết định ở spec 030 D-2) → `403 { error: "forbidden" }` (một mã cho mọi ca). Thứ tự `401` → `403` → `415`. Route công khai không qua phân quyền. Ngoại lệ probe vận hành (ADR-0030 mục 9) chỉ miễn khi **không có phiên hợp lệ** (CLI `service` dò từ loopback không có cookie); có cookie hợp lệ thì gắn người dùng và xét phân quyền như route thường, nên member không tool nhận `403` kể cả ở `/api/status*`. Không log khi từ chối.
6. **Phạm vi project tới tool:** kiểu kernel `ProjectScope` (`all` | `only`); `registerTranslatorApi` nhận `projectScopeOf(c)` như `viewerOf`. 030 dùng ở phía ghi `SelectViewingProject`; 031 dùng ở mọi read model của translator.
7. **UI:** `GET /api/session` trả `access.tools`; sidebar chỉ hiện tool người dùng có (tool hệ thống chỉ cho admin); route của tool không được cấp hiện trang "chưa được cấp quyền"; web nhận `403 forbidden` thì đọc lại phiên. Ẩn UI không phải lớp bảo vệ (ADR-0017).
8. **Không có CLI quản trị** tài khoản/quyền (GATE 4); cấp quyền qua link mời (058/059) và màn Thành viên (033); CLI chỉ khôi phục mật khẩu (060).

## Hệ quả
- Mọi e2e đã khoá giữ xanh vì admin mặc định của harness có mọi quyền; harness thêm `PUT /__test__/identity/access` gọi chính `SetUserAccess`.
- Thêm route mới phải chọn đúng mức (`read`/`self`/`write`, `adminOnly`); `api-route.test.ts` giữ bảng route.
- Mỗi request có phiên thêm một lần đọc bảng quyền (member); admin không đọc.
- Giữa 030 và 031, member có quyền translator đọc được dữ liệu mọi project qua route `read`. Chấp nhận vì chưa có đường tạo member thật trước 059 và 032 (mở LAN) phụ thuộc 031; thứ tự này phải giữ.
- Quyền được cấp thêm chỉ hiện trên web sau khi tải lại (thu hồi thì có hiệu lực ngay ở server).
- Project bị bỏ/xoá để lại hàng quyền vô hại; 016 (xoá project) có thể dọn hàng quyền qua event nếu cần. (120a, ADR-0056) Đã làm cho board gỡ từ UI: `ProjectRemoved` → `RevokeRemovedProject` xoá mọi hàng `user_project_grant` của board; bỏ qua `config.json` vẫn để lại hàng quyền.
- Hệ quả đã thực hiện (031): read model Inbox/Backlog/trang issue/project đang xem lọc theo phạm vi, `/api/unread` và `/api/onboarding` là `adminOnly`, web ẩn thao tác ghi và chuông với member.
- Hệ quả đã thực hiện (103, ADR-0048): đọc/chưa đọc thành của riêng từng người xem, không còn read state trung tính cho phạm vi khác `all`; `GET /api/unread` bỏ `adminOnly` (chuông của mọi người có translator, đếm issue trong phạm vi); lệnh đọc/chưa đọc/tất cả thêm `PUT` mức `self` trên ba đường dẫn cũ, `POST` cũ giữ `write` (member 403, 030 AC-19 giữ). Web không còn ẩn chuông và đọc/chưa đọc với member; các thao tác ghi khác vẫn ẩn.
- Hệ quả đã thực hiện (116, ADR-0053): `ApiAccess` thêm `scoped`; `POST /api/issues/:id/translate-now` chuyển từ `write` sang `scoped` (member có translator Dịch ngay trong board được xem, ngoài phạm vi 404); route ghi khác của translator giữ `write`. 030 AC-19 và 032 AC-13 re-lock theo.
- ADR-0029: nợ `access: "self"` được trả; phần "read model nhận tập xem được = board được cấp" làm ở 031.
