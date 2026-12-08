# ADR-0029: Project đang xem lưu phía server theo người xem

- Trạng thái: Accepted (user duyệt 2026-12-08)
- Ngày: 2026-12-08
- Liên quan: story 048 (spec `docs/features/048-single-viewing-project/spec.md`), 010 (lọc `?project=` trên Inbox), 023 (Backlog `?project=`), ADR-0008 (migration chỉ thêm), ADR-0013 (read model), ADR-0017 (metadata `{ tool, access }`, `GET` ⇔ `read`), ADR-0021 (số hiệu project), epic platform (029 đăng nhập, 030 quyền, 031 member chỉ xem)

## Bối cảnh
- Inbox (010) lọc `?project=` (vắng = mọi project), Backlog (023) chọn `?project=` (vắng = `seq` nhỏ nhất). Mỗi màn giữ lựa chọn riêng trên URL nên chuyển màn thì ra project khác.
- User chốt (2026-12-08): một **project đang xem** cho mọi màn theo board, bỏ "mọi project", lưu **ở server theo người xem**; chưa có đăng nhập thì mọi request là một người xem cố định; 029 chỉ được thay nguồn người xem, không sửa migration cũ. Đã loại: chờ 029, localStorage.
- 031 sẽ thu hẹp tập project được xem theo board được cấp và cho member đổi project đang xem trong tập đó.

## Các lựa chọn
- a. **Bảng `viewing_project (viewer_id, project_id, selected_at)` khoá theo người xem; người xem lấy từ một hàm duy nhất ở tầng HTTP (`currentViewer`), hôm nay trả `"local"`.**
- b. Một khoá trong bảng `setting` (không có người xem): 029 phải đổi cấu trúc lưu và chuyển dữ liệu.
- c. localStorage / cookie phía trình duyệt: user loại (không theo người dùng khi đổi máy, không kiểm được quyền ở server cho 031).
- d. Giữ trên URL từng màn (hiện trạng): chính là vấn đề cần giải.

## Quyết định (đề xuất)
Chọn a.
1. `viewer_id` là chuỗi mờ (`ViewerId`, `apps/app/src/shared/viewer.ts`); Tracking chỉ lưu ID, không biết người dùng. Không chèn hàng mặc định; vắng hàng = mặc định.
2. **Project đang xem hiệu lực** tính lúc đọc bằng hàm thuần `resolveViewingProject(selected, viewable)`: lựa chọn nếu còn xem được, không thì `seq` nhỏ nhất, không có gì thì `null`. `GET` không ghi (giữ luật ADR-0017).
3. Ghi qua use case `SelectViewingProject` (kiểm project thuộc tập xem được) và `PUT /api/viewing-project` (`access: "write"` theo luật router hiện tại).
4. Read model của màn theo board (`IssueListQuery`, `BacklogQuery`, màn sau này) nhận `viewer`; vắng `project` = project đang xem hiệu lực. Tham số `project` tường minh chỉ còn phục vụ link cũ không hợp lệ (hiện "không tìm thấy").
5. URL (đề xuất, chờ user chốt ở spec 048 Câu hỏi 1): web không giữ project trên URL; `?project=<seq>` là **link chuyển project**: `beforeLoad` gọi `PUT` rồi chuyển hướng replace bỏ tham số; 404 thì ở lại và hiện "không tìm thấy", không đổi lựa chọn.

## Hệ quả
- 029: thay thân `currentViewer` bằng người dùng của phiên; có thể thêm migration mới chuyển hàng `local` sang tài khoản admin. Không sửa `0012`. Người dùng mới chưa có hàng → `seq` nhỏ nhất trong tập xem được (029 hỏi user nếu muốn khác).
- 030/031 (**nợ**): `access: "write"` sẽ là chỉ admin; member phải đổi được project đang xem. Cần thêm loại quyền cho thiết lập riêng của người xem (vd. `access: "self"`, không phải GET, vẫn bắt buộc JSON) hoặc ngoại lệ cho route này. `SelectViewingProject` và `resolveViewingProject` nhận tập xem được = board được cấp.
- 016 (xoá project): FK `viewing_project.project_id → tracked_project.id` đang bật; phải xoá hàng trỏ tới project bị xoá trước.
- Inbox không còn chế độ mọi project; issue không còn trên board nào đang theo dõi không hiện ở Inbox (vẫn mở được bằng URL, chuông, toast).
- Chuông, hàng đợi, `/status`, trang issue không phụ thuộc project đang xem (đã chốt, spec 048 Câu hỏi 2, 4, 5).
- 029 (đã thực hiện): `currentViewer` trả `user:<id>` của người dùng hiện tại do cổng phiên gắn (không bao giờ rơi về `local`); hàng `local` chuyển sang admin đầu tiên bằng handler Tracking `AdoptLocalViewingProject` nghe `FirstAdminCreated` (không migration; `0012` không đổi). Xem ADR-0030.
- 030 (đã thực hiện): nợ `access: "self"` đã trả: `PUT /api/viewing-project` là `self` (member đổi được), `SelectViewingProject.select(viewer, seq, scope)` từ chối project ngoài phạm vi (`project_not_found`). Phần `resolveViewingProject` nhận tập xem được = board được cấp còn lại cho 031. Xem ADR-0031.
