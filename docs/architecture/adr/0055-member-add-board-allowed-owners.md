# ADR-0055: Member thêm board: danh sách owner cho phép, "Thêm bởi", cấp board cho người thêm qua event

- Trạng thái: Proposed (2026-12-16, story 118, chờ GATE 1)
- Ngày: 2026-12-16
- Bổ sung: ADR-0023 (thêm project từ UI: thêm người gọi, kiểm owner cho phép, phát event), ADR-0053 (route `scoped` thứ tư và thứ năm: kiểm project và thêm project), ADR-0031 (một đường ghi quyền mới ngoài `SetUserAccess` / `SetMemberAccess`)
- Liên quan: story 118 (`docs/features/118-member-add-board/spec.md`); epic `docs/product/epics/member-self-serve.md` (Nhật ký QĐ 4, dòng "Trả lời mục 13" câu 1, dòng "Bỏ hai spike" 13:29Z; mục 5, mục 8 "ADR D", mục 10 dòng 1); ADR-0011 (event đồng bộ trong transaction), ADR-0021 (bảng project là nguồn sự thật, `source`), ADR-0028 (tool không import context nền tảng); story sau dùng lại: 119 (tự cấp board đã theo dõi, cùng danh sách owner), 120a (cột "Thêm bởi", gỡ board)

## Bối cảnh
- QĐ 4 của epic: member có translator **thêm board mới** không cần duyệt, poll bằng `gh` của admin, ghi "thêm bởi" + lúc thêm, board mới chỉ người thêm + admin xem.
- Mục 13 câu 1 đổi QĐ 4: chỉ cho thêm khi chính member có quyền đọc trên GHES; user bỏ spike 118s (13:29Z) nên dùng ngay phương án lùi: **danh sách org/owner do admin cho phép**. Rủi ro mục 10 dòng 1 thành hiện hành: member trong org được phép nhưng không có quyền trên một repo/board cụ thể vẫn thêm được board đó, nội dung đọc bằng `gh` của admin.
- `InspectProject` / `AddProject` (013b, ADR-0023) không biết người gọi; hai route `POST /api/projects/inspect`, `POST /api/projects` là `write` (chỉ admin).
- Quyền xem board của member ở Identity & Access (`user_project_grant`, ADR-0031), project ở Tracking (`tracked_project`); context không import nhau, Identity (nền tảng) không import `tools/` (ADR-0028).
- `user_project_grant` có FK `(user_id, tool)` sang `user_tool_grant`: chỉ cấp project cho người đã có quyền tool.

## Các lựa chọn
1. **Lưu danh sách owner cho phép:** (a) `SettingStore` của Tracking (khoá `tracking.memberProjectOwners`, JSON), admin sửa qua API; (b) khoá trong `config.json` (đọc lúc khởi động, sửa tay, khởi động lại); (c) bảng mới. (b) rẻ nhất nhưng ngược hướng 013b (project vào DB, không sửa file) và phải khởi động lại mỗi lần đổi; (c) thừa cho một danh sách ≤ 50 chuỗi không cần truy vấn. → (a), như phạm vi key chung (115).
2. **Ai bị kiểm owner:** (a) chỉ người có phạm vi `only` (member); (b) mọi người. (b) bắt admin khai owner trước khi tự thêm board, đổi hành vi 013b đã khoá. → (a).
3. **So khớp owner:** (a) theo login, không phân biệt hoa thường, không phân biệt org/user; (b) cặp `(ownerType, owner)`. Login GitHub dùng chung không gian tên cho user và org nên (a) không nhập nhằng; (b) bắt admin khai loại. → (a).
4. **"Người thêm tự được cấp board":** (a) Tracking phát event `ProjectAdded { projectId, addedBy, … }` trong transaction của `AddProject`; composition root đăng ký handler gọi use case của Identity `GrantProjectToAdder` (cùng transaction, ADR-0011); (b) Identity nghe thẳng event của tool (phải import `tools/`, trái ADR-0028); (c) route HTTP gọi hai use case lần lượt (hai transaction: board có mà không ai ngoài admin xem nếu bước hai lỗi); (d) port ghi của Identity tiêm vào Tracking (Tracking phụ thuộc khái niệm quyền). → (a), cùng mẫu "chỉ qua composition root" của Kho bí mật AI → Worklog/Translation.
5. **Mức route của kiểm/thêm project:** (a) `scoped` qua helper `scopedRoute` (handler nhận phạm vi, dùng để biết có kiểm owner không và để trả `already_tracked` chỉ cho board trong phạm vi); (b) mức mới `create`. (b) thêm một giá trị cho mọi `switch` theo `ApiAccess` mà khác `scoped` đúng ở chỗ "phạm vi" là danh sách owner; ADR-0053 quyết định 6 đã dự kiến 118 dùng `scoped`. → (a).
6. **"Thêm bởi":** (a) hai cột `added_by_user_id`, `added_at` trên `tracked_project`, ghi cho **mọi** lần thêm từ UI (admin lẫn member), ghi đè khi theo dõi lại; (b) chỉ ghi cho member. (a) cho 120a một cột đủ nghĩa cho mọi board thêm từ UI; board `config` để trống.

## Quyết định (đề xuất)
1. **Danh sách owner cho phép** (Tracking): port `MemberProjectOwners { list(): readonly string[]; replace(owners): void }`, adapter trên `SettingStore` khoá `tracking.memberProjectOwners` (mảng JSON, vắng = rỗng). Hàm thuần `normalizeMemberProjectOwners(input)` (trim, mẫu login `^[A-Za-z0-9][A-Za-z0-9._-]*$`, ≤ 100 ký tự, khử trùng không phân biệt hoa thường giữ cách viết đầu, ≤ 50 mục) và `isOwnerAllowed(owners, owner)`. Rỗng = member không thêm được board nào (mặc định sau nâng cấp). Use case `SetMemberProjectOwners` (admin).
2. **`InspectProject.run(url, scope)` / `AddProject.run(input, { userId, scope })`**. Thứ tự kiểm với phạm vi `only`: parse URL → board **đang theo dõi trong phạm vi** → `already_tracked` → owner **không** trong danh sách → `owner_not_allowed` → board đang theo dõi **ngoài phạm vi** → `tracked_not_granted` → (inspect) gọi GitHub / (add) thêm. Ba bước đầu không gọi GitHub. Phạm vi `all` (admin) bỏ qua bước owner, `tracked_not_granted` không xảy ra. `AddProject` kiểm lại owner (danh sách có thể đổi giữa kiểm và thêm).
3. **`TrackedProject.addedBy: { userId, at } | null`** (migration `0036`: `added_by_user_id INTEGER`, `added_at TEXT`, cùng NULL hoặc cùng có giá trị, không FK sang bảng tài khoản). `AddProject` ghi cho hàng mới và hàng theo dõi lại (ghi đè); `SyncConfiguredProjects` không đụng (hàng `config` mới: NULL; config chiếm hàng `app`: giữ).
4. **Event `ProjectAdded { projectId, addedBy, reactivated, occurredAt }`** (kiểu ở `tools/translator/shared/events/tracking-events.ts`) phát trong `UnitOfWork` của `AddProject` khi `added`, cho mọi người thêm. Composition root đăng ký handler gọi `GrantProjectToAdder.handle({ userId, tool: "translator", projectId, at })` của Identity: tài khoản `member` có quyền tool `translator` → thêm một hàng `user_project_grant` (không đụng quyền khác, đã có thì thôi); admin hoặc member không còn quyền tool → không làm gì. Handler ném → rollback cả việc thêm board. Đây là đường ghi quyền đầu tiên **cộng thêm** một project (các đường có sẵn thay toàn bộ quyền).
5. **Route:** `POST /api/projects/inspect`, `POST /api/projects` chuyển `write` → `scoped` qua `scopedRoute` (người gọi lấy từ tham số có sẵn `requesterOf(c).userId`). Ánh xạ: `owner_not_allowed`, `tracked_not_granted` → `409 { error }` không kèm `seq`/`source`. Thêm `GET /api/projects/member-owners` (`read`, mọi người có translator: web cần để hiện lối vào và gợi ý) và `PUT /api/projects/member-owners` (`write`, chỉ admin).
6. **Poll** board do member thêm bằng `gh` của admin như mọi board (QĐ 4); `wake()` như 013b.

## Hệ quả
- (+) Admin bật/tắt việc member thêm board bằng một danh sách; mặc định rỗng = hành vi trước 118 (web ẩn lối vào, không re-lock e2e 031).
- (+) Board mới chỉ người thêm + admin xem mà không cần ai cấp tay; quyền ghi cùng transaction với hàng project.
- (−) Rủi ro mục 10 dòng 1 của epic (hiện hành): member trong owner được phép đọc được board/repo họ không có quyền trên GHES, qua `gh` của admin (tên board, mẫu repo ở bước kiểm; issue sau khi thêm).
- (−) Member làm app chạy `describeProject` bằng `gh` của admin mỗi lần bấm Kiểm tra (chỉ với owner được phép); không trần.
- (−) Theo dõi lại board đã bỏ: hàng quyền cũ (ADR-0031 "Project bị bỏ để lại hàng quyền vô hại") có hiệu lực lại, nên board theo dõi lại không chỉ người thêm xem. Chỉ xảy ra với board từng bị bỏ khỏi `config.json`; 120a (gỡ board) dọn quyền.
- (−) Màn Thành viên ghi quyền theo kiểu thay toàn bộ, "ghi sau thắng" (033): admin lưu từ màn đã mở trước khi member thêm board sẽ bỏ quyền tự cấp đó (admin vẫn xem được board).
- (−) Một giá trị nữa cho mọi `switch` theo kết quả của hai use case (web, log, ánh xạ HTTP).
- e2e đã khoá: không re-lock khi danh sách rỗng là trạng thái sau `reset` (031 AC-11, AC-13, AC-15, AC-16 giữ nguyên).

## Để mở
- Cờ board hạn chế, tự cấp board đã theo dõi (119); gỡ board, dọn quyền và hàng `viewing_project` (120a); chuông báo admin (Để sau của epic).
- Thay danh sách owner bằng kiểm quyền thật khi member chứng minh quyền bằng token GHES của mình (Để sau của epic).
- Trần số board member thêm / chu kỳ poll (epic mục 10).
