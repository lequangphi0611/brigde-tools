# ADR-0057: Member tự cấp quyền xem board đã theo dõi; cờ "board hạn chế" và giá trị mặc định theo đường ghi

- Trạng thái: Proposed (2026-12-16, phân tích 119)
- Ngày: 2026-12-16
- Bổ sung: ADR-0055 (thứ tự kiểm của `InspectProject`/`AddProject`: nhánh "board đang theo dõi ngoài phạm vi" tách đôi; dùng lại `GrantProjectToAdder` cho đường cấp quyền thứ hai), ADR-0056 (loại mục `self_granted` trong `activity[]` và huy hiệu của màn project; gỡ board xoá lịch sử tự cấp), ADR-0053 (route `scoped` thứ bảy: tự cấp), ADR-0031 (một đường ghi quyền cộng thêm nữa, do chính member kích hoạt)
- Liên quan: story 119 (`docs/features/119-member-self-grant-board/spec.md`); epic `docs/product/epics/member-self-serve.md` (Nhật ký QĐ 4, QĐ 5, dòng "Trả lời mục 13" câu 1 và 3, dòng "Bỏ hai spike" 13:29Z; mục 7 "Không nên cắt", mục 8 "ADR D", mục 10 dòng 1, mục 12 câu 5); ADR-0011 (event đồng bộ trong transaction), ADR-0028 (tool không import context nền tảng)

## Bối cảnh
- QĐ 5 của epic: member dán URL board **đã theo dõi** mà chưa được cấp → tự cấp quyền xem + báo admin; cờ **board hạn chế** (admin đặt) chặn tự cấp; làm cùng đợt (mục 7: không cắt cờ khỏi tự cấp).
- Điều kiện "member có quyền trên GHES" = **cùng cách kiểm của 118**: owner của board nằm trong danh sách owner admin cho phép (ADR-0055 QĐ 1; user bỏ spike 118s, rủi ro mục 10 dòng 1 hiện hành).
- Báo admin: màn project (cột "Thêm bởi / Tự cấp" + thời điểm) + huy hiệu trên mục Quản trị (mục 13 câu 3); 120a đã làm màn, huy hiệu, `activity[]` dạng hoạt động chờ loại mục mới (ADR-0056 Lựa chọn 7).
- 118 trả `409 tracked_not_granted` cho board đang theo dõi ngoài phạm vi (owner được phép) với copy "nhờ admin cấp quyền xem"; e2e 118 AC-3 khoá hành vi đó trên board **nguồn `config`** `org:fake/1`.
- QĐ 4 (118): "board mới chỉ người thêm + admin xem"; copy 118 khoá e2e: "Board bạn thêm chỉ bạn và admin xem được." Người thêm gỡ được board khi không còn member khác xem (120a).
- 118 đã chạy: danh sách owner có thể đã có owner công ty; board `config` và board có sẵn thường đã được admin cấp từng người (link mời 058, màn Thành viên 033).
- Quyền ở Identity (`user_project_grant`, không có cột nguồn hay thời điểm); project ở Tracking. `GrantProjectToAdder` (118) đã là "cộng thêm một project cho member có quyền tool".

## Các lựa chọn
1. **Giá trị mặc định của cờ:** (a) theo đường ghi: admin thêm trong app → mở; member thêm, hàng `config` mới, hàng có sẵn lúc nâng cấp → hạn chế; (b) mọi board thêm trong app mở, `config`/có sẵn hạn chế; (c) mọi board mở (đúng chữ "admin đặt"); (d) mọi board hạn chế (admin "mở" từng board). (c) mở ngầm mọi board có sẵn khi cài và đổi hành vi e2e 118 AC-3; (b) làm câu 118 "chỉ bạn và admin xem được" thành sai và người thêm mất quyền gỡ khi có người tự cấp; (d) đảo nghĩa "cờ do admin đặt". → (a), giữ mọi lời hứa "ai xem" đã có (nâng cấp, `config`, QĐ 4) và chỉ mở board admin chủ động thêm trong app; chờ GATE 1 (chạm epic).
2. **Lưu cờ:** (a) cột `restricted` trên `tracked_project`; (b) danh sách trong `SettingStore` như owner cho phép. (b) phải dọn khi gỡ/theo dõi lại và tách khỏi hàng project. → (a).
3. **Quyết định tự cấp:** hàm thuần `selfGrantDecision`, thứ tự: trong phạm vi → `already_granted`; owner không được phép → `owner_not_allowed`; không theo dõi → `not_tracked`; hạn chế → `restricted`; còn lại → `grantable`. Giữ thứ tự 118 (owner không được phép không cho biết board có được theo dõi không). `InspectProject`/`AddProject` dùng cùng thứ tự: hạn chế → `tracked_not_granted` (như 118), không hạn chế → `self_grantable` (không ghi, không gọi GitHub).
4. **Khi nào cấp và cấp thế nào:** (a) route riêng `POST /api/projects/self-grant` (`scoped`), use case `SelfGrantProject` một `UnitOfWork`, phát `ProjectSelfGranted`, composition root nối sang `GrantProjectToAdder` (cùng transaction); (b) `inspect` tự cấp luôn (route đọc có tác dụng ghi, member dán thử là mở quyền); (c) `AddProject` tự cấp khi gặp board đã theo dõi (gộp hai nghĩa vào "Thêm"). → (a). Identity không import `tools/`.
5. **Lịch sử tự cấp (cho "báo admin"):** (a) bảng Tracking `project_self_grant` mỗi lượt một hàng; (b) cột thời điểm/nguồn trên `user_project_grant` (Identity) và đọc qua `ProjectAudience` (đổi bảng quyền, mọi đường ghi quyền phải điền); (c) một hàng mỗi (board, người). → (a): "đã từng tự cấp lúc nào" là dữ liệu của màn project (Tracking); số member đang xem vẫn từ Identity.
6. **Báo admin:** loại mục `self_granted` trong `activity[]` của `ProjectManageQuery`, cùng luật `isNew`, cùng `newCount`/huy hiệu/chip "Mới" của 120a; câu trình đọc màn hình theo loại mục, giữ đúng câu 120a khi chỉ có board mới.
7. **Đặt cờ:** chỉ admin, `PUT /api/projects/:seq/restricted` (`write`), mọi nguồn kể cả `config`; đổi cờ không đổi quyền đã cấp (epic mục 12 câu 5: không thu hồi).

## Quyết định
1. **`TrackedProject.restricted: boolean`**, migration `0038-project-restricted-self-grant.sql`: cột `restricted INTEGER NOT NULL DEFAULT 0 CHECK (restricted IN (0,1))`, `UPDATE … SET restricted = 1` cho mọi hàng có sẵn.
2. **Mặc định theo đường ghi** (`defaultRestricted`): `AddProject` phạm vi `all` → `false`; phạm vi `only` → `true` (cả hàng mới và theo dõi lại); `SyncConfiguredProjects` tạo hàng `config` → `true`, cập nhật/chiếm/theo dõi lại → giữ nguyên. (Chờ GATE 1, Lựa chọn 1.)
3. **`selfGrantDecision`** như Lựa chọn 3; `InspectProject`/`AddProject` thêm kết quả `self_grantable { seq, title }` (HTTP `409 { error: "self_grantable", title }`, không `seq`/`source`); `tracked_not_granted` giữ nguyên mã, thân, copy cho board hạn chế.
4. **`SelfGrantProject.run(url, { userId, scope })`** → `granted { seq }` | `invalid` | `already_tracked { seq, source }` | `owner_not_allowed` | `not_tracked` | `tracked_not_granted`; khi `grantable`: `recordSelfGrant` + phát `ProjectSelfGranted { projectId, userId, occurredAt }`; `wireProjectSelfGrantedGrant` (composition root, nhánh thật và fake) gọi `GrantProjectToAdder.handle({ userId, tool: "translator", projectId })`; handler ném → rollback. Không gọi GitHub.
5. **Bảng `project_self_grant (id, project_id → tracked_project, user_id > 0, granted_at)`**; `RemoveProject` xoá lịch sử của board trong cùng transaction.
6. **Màn project:** `ProjectActivityItem.kind: "added" | "self_granted"`; `ProjectManageRow.restricted`. `activity`: `added` trước, `self_granted` theo thời điểm tăng dần.
7. **Route:** `POST /api/projects/self-grant` (`scoped` qua `scopedRoute`, thân strict `{ url }`); `PUT /api/projects/:seq/restricted` (`write`, thân strict `{ restricted: boolean }`). Tín hiệu đẩy của tự cấp: mọi chủ đề translator + `admin.members`.

## Hệ quả
- (+) Member tự mở board đồng nghiệp đã đưa vào app mà không nhờ admin, không gọi `gh`; admin thấy ai tự cấp, lúc nào, trên màn project và huy hiệu có sẵn.
- (+) Nâng cấp không mở rộng ai xem board nào; lời hứa "chỉ bạn và admin xem được" của 118 giữ đúng; e2e đã khoá không đổi.
- (−) Ngay sau khi cài, không board có sẵn nào tự cấp được tới khi admin bỏ hạn chế; board member thêm cần admin bỏ hạn chế thì đồng nghiệp mới tự cấp được (theo Quyết định 2).
- (−) Rủi ro mục 10 dòng 1 của epic áp cho tự cấp: member trong owner được phép mở được board của repo họ không có quyền trên GHES.
- (−) Bật hạn chế không thu hồi quyền đã tự cấp; màn Thành viên "ghi sau thắng" (033) xoá được quyền tự cấp trong khi lịch sử vẫn ghi lượt đó (lịch sử là "đã từng", số member là "đang").
- (−) Admin bỏ hạn chế board member thêm → có người tự cấp → người thêm không gỡ được nữa (`shared_with_others`, 120a).
- (−) Thêm một kết quả cho mọi `switch` theo kết quả `InspectProject`/`AddProject` (web, log, ánh xạ HTTP).

## Để mở
- Người thêm tự đặt/bỏ hạn chế board của mình; member xin quyền board hạn chế.
- Thu hồi theo lượt tự cấp trên màn project; cột nguồn quyền ở Identity nếu cần thu hồi tự động khi bật hạn chế.
- Thay danh sách owner bằng kiểm quyền thật bằng token GHES của member (Để sau của epic); chuông báo admin (Để sau).
