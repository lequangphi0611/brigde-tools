# ADR-0056: Gỡ board: dọn dữ liệu chỉ thuộc board, thu hồi quyền qua event; màn project của admin và "mục mới"

- Trạng thái: Accepted (2026-12-16, triển khai 120a; Proposed cùng ngày ở bước phân tích)
- Ngày: 2026-12-16
- Bổ sung: ADR-0021 (bỏ project từ UI, không chỉ từ `config.json`; lần đầu xoá dữ liệu issue), ADR-0023 (hàng `app` gỡ được từ UI), ADR-0031 ("016 có thể dọn hàng quyền qua event": làm ở đây), ADR-0032 (link mời có thêm một thay đổi sau khi tạo: bỏ project đã gỡ khỏi quyền mẫu), ADR-0053 (route `scoped` thứ sáu: gỡ board), ADR-0055 ("Thêm bởi" được hiển thị; dọn quyền của board bỏ, "Để mở")
- Liên quan: story 120a (`docs/features/120a-admin-projects-remove-board/spec.md`); epic `docs/product/epics/member-self-serve.md` (Nhật ký QĐ 4, dòng "Trả lời mục 13" câu 2 và 3, mục 5, mục 8 "ADR D", mục 12 câu 6); ADR-0011 (event đồng bộ trong transaction), ADR-0020 (huỷ job đang chạy), ADR-0028 (tool không import context nền tảng), ADR-0029 (FK `viewing_project`), ADR-0048 (dấu đọc theo người xem); story sau dùng lại: 119 (thêm loại mục "Tự cấp" vào cùng danh sách và huy hiệu), 120b (sửa quy tắc đóng trên cùng màn)

## Bối cảnh
- QĐ 4 của epic: người thêm gỡ được board khi không còn ai khác (ngoài admin) được xem; admin gỡ luôn được; gộp 016 (xoá project: dữ liệu, job, quyền liên quan). Mục 6 M4 dòng 120a: issue còn trên board khác giữ lại.
- Hôm nay chỉ có **bỏ** project qua `config.json` (`SyncConfiguredProjects`, `removed_at`, ADR-0021 QĐ 2): không xoá dữ liệu. Read model của admin (phạm vi `all`) liệt kê **mọi** issue đã tải ở Inbox, kể cả issue của board đã bỏ; nên "bỏ" không đủ cho "gỡ board".
- Dữ liệu theo issue nằm ở ba context của translator: Tracking (`issue`, `content`, `project_issue`, `issue_card`, `issue_read_mark`, `issue_assignee_set`, `issue_interest`, `issue_inbox_pin`), Translation phía app (`job`, `job_content`, `content_translation`), Notification (`toast`). Quyền ở Identity & Access (`user_project_grant`, quyền mẫu `invite_link.grants`). `viewing_project` (Tracking) có FK sang `tracked_project` (ADR-0029). `issue.project_id` (project gốc, bất biến, ADR-0021 QĐ 5) có FK sang `tracked_project`.
- `seq` không dùng lại (`seq` = max + 1 trên cả hàng đã bỏ); xoá hẳn hàng `tracked_project` có `seq` lớn nhất làm `seq` bị dùng lại.
- `PollCycle` quét bất đồng bộ rồi ghi; không đọc lại `removedAt` trước pha ghi.
- Epic (mục 13 câu 3): báo admin qua màn project (cột "Thêm bởi / Tự cấp" + thời điểm) và huy hiệu trên mục Quản trị; chuông để sau. Shell đã có huy hiệu theo mục nav (`ToolNavItem.useBadge`, `NavBadge`).

## Các lựa chọn
1. **Gỡ là gì:** (a) chỉ `removed_at` như bỏ qua cấu hình (dữ liệu còn, admin vẫn thấy issue ở Inbox); (b) xoá hẳn hàng `tracked_project` và mọi dữ liệu (vỡ FK của issue giữ lại có project gốc là board này, `seq` có thể bị dùng lại); (c) đánh dấu `removed_at` cho hàng project **và** xoá dữ liệu của issue chỉ thuộc board này, cắt quan hệ của issue còn trên board khác. → (c).
2. **Issue nào bị xoá:** (a) issue không còn hàng `project_issue` của **board đang theo dõi khác** (kể cả `onBoard = false`); (b) issue không còn **đang nằm** (`onBoard = true`) trên board đang theo dõi khác. (b) xoá issue vừa rời board kia, nếu nó quay lại thì thành "issue mới" (toast, dịch lại). → (a).
3. **Dọn dữ liệu của context khác:** (a) Tracking phát một event `ProjectRemoved { projectId, removedBy, purgedIssueIds, occurredAt }` trong `UnitOfWork`; Translation, Notification nghe trong cùng transaction, Identity qua composition root (ADR-0055 QĐ 4 cùng mẫu); (b) route HTTP gọi lần lượt use case của từng context (nhiều transaction, gỡ nửa chừng); (c) mỗi context tự quét "issue không còn tồn tại" định kỳ. → (a).
4. **Job đang chạy của issue bị xoá:** (a) như Huỷ dịch (ADR-0020): job chờ/lỗi xoá, job đang chạy đặt `cancelRequestedAt`, worker bỏ kết quả; không abort process ngay (handler event không trả được id job để abort sau commit); (b) thêm đường abort sau commit. → (a); tốn tối đa một lượt dịch.
5. **Ai được gỡ:** quyết định thuần `projectRemovalDecision(project, remover, audience)`: board nguồn `config` → không ai gỡ từ UI (đồng bộ cấu hình thêm lại lúc khởi động); phạm vi `all` (admin) → được; phạm vi `only` → board phải trong phạm vi (không thì như không tồn tại), là **người thêm** (`addedBy.userId`), và **không còn ai khác được xem**: không member nào khác có hàng quyền board này (kể cả tài khoản đang khoá) và không link mời còn hiệu lực nào có board trong quyền mẫu. Người xem lấy qua port đọc `ProjectAudience` của Tracking, adapter ở composition root đọc Identity (context không import nhau).
6. **Quyền và link mời:** (a) xoá mọi hàng `user_project_grant` của board (tool `translator`) và bỏ board khỏi quyền mẫu của mọi link mời; (b) chỉ xoá quyền, để link mời nguyên (thêm lại board thì link cũ cấp lại cho người đăng ký mới); (c) để nguyên cả hai (ADR-0031 "vô hại" chỉ đúng khi board không được thêm lại; 118 làm việc thêm lại dễ). → (a). Link có quyền mẫu `translator` còn `projects: []` vẫn hợp lệ (`checkToolGrants` cho phép rỗng): người đăng ký vào màn "chưa có board".
7. **"Mục mới" và huy hiệu:** (a) mỗi lần board được thêm (hàng đang theo dõi có `addedBy`) bởi tài khoản **khác** người xem, sau **mốc đã xem** của chính admin đó; mốc lưu theo người xem (bảng mới), đặt khi admin mở `/admin/projects`; huy hiệu ở mục nav "Project" của khu Quản trị; (b) đếm chỉ board do member thêm (Tracking không biết vai trò); (c) mốc chung cho mọi admin. → (a). Danh sách trả dạng **hoạt động** (`activity: [{ kind: "added", … }]`) để 119 thêm `self_granted` mà không đổi hình dạng.

## Quyết định
1. **Gỡ board** = use case Tracking `RemoveProject.run(seq, remover: { userId, scope })`, một `UnitOfWork`:
   - Tìm hàng **đang theo dõi** theo `seq`; không có, hoặc phạm vi `only` mà ngoài phạm vi → `project_not_found`. Quyết định `projectRemovalDecision` (QĐ 5) → `config_project` | `not_adder` | `shared_with_others` | được.
   - Kế hoạch dọn thuần `removalPlan(projectId, boardsOfIssues)`: issue của board (mọi hàng `project_issue` của board) chia **giữ** (có hàng `project_issue` của project đang theo dõi khác) và **xoá**.
   - Issue xoá: xoá hàng của issue ở mọi bảng Tracking (`content`, `issue_card`, `issue_read_mark`, `issue_assignee_set`, `issue_interest`, `issue_inbox_pin`, mọi `project_issue`, `issue`). Issue giữ: xoá hàng `project_issue` của board, tính lại **đóng hiệu lực** (`effectiveClosed` trên board còn lại) và ghi nếu khác; không đụng mốc, nội dung, read state, `listening`, project gốc.
   - Xoá hàng `viewing_project` trỏ tới board (người xem rơi về project mặc định như 048).
   - Hàng `tracked_project`: `removed_at = now`, `baselined_at = NULL` (thêm lại thì lấy mốc lại, như theo dõi lại 013b), `last_polled_at`, `last_poll_finished_at`, `last_poll_status`, `last_poll_reason` = NULL (thêm lại thì là board chưa quét, không mang lần poll cũ); `seq`, `addedBy`, `title` giữ.
   - Phát `ProjectRemoved { projectId, removedBy, purgedIssueIds, occurredAt }`; handler ném → rollback cả việc gỡ.
2. **Handler của `ProjectRemoved`** (cùng transaction, ADR-0011):
   - Translation phía app: với mỗi issue xoá, `cancelForIssue` (ADR-0020) rồi xoá `content_translation` của issue. Worker thấy `cancelRequestedAt` thì không lưu kết quả.
   - Notification: xoá hàng `toast` của issue xoá.
   - Identity & Access (qua composition root, `wireProjectRemovedRevoke`): use case `RevokeRemovedProject.handle({ tool: "translator", projectId })` xoá mọi hàng `user_project_grant` của board và bỏ `projectId` khỏi quyền mẫu `translator` của mọi link mời (port `InviteRepository.removeProjectFromTemplates`). Thay đổi thứ hai của link mời sau khi tạo (ADR-0032 chỉ có "dừng mời"); không đổi trạng thái link, không đổi token.
3. **Đồng bộ cấu hình** không đổi: bỏ project qua `config.json` vẫn chỉ `removed_at`, không xoá dữ liệu (dữ liệu cũ của board bỏ theo cách này còn nằm trong DB; ngoài phạm vi).
4. **`PollCycle`** đọc lại hàng project ngay đầu pha ghi (đồng bộ, sau mọi `await`); project đã bỏ hoặc không còn → không ghi gì, kết quả chu kỳ "bỏ qua" (không lỗi, không `PollRecord` cho project). Vì pha ghi đồng bộ và một luồng, một lần đọc là đủ.
5. **Người xem của board** (port Tracking `ProjectAudience`, chỉ đọc, adapter ở composition root bọc `UserAccessRepository` + `InviteRepository` + danh sách tài khoản của Identity): `audienceOf(projectIds) → Map<projectId, { memberIds, activeInviteCount }>`, `usernamesOf(userIds)`. Tracking không biết vai trò; adapter chỉ đếm tài khoản `member`.
6. **Màn project của admin** (read model `ProjectManageQuery`, `GET /api/projects/manage`, `read` `adminOnly`): mọi board đang theo dõi theo `seq`: `seq`, `title`, `owner`, `ownerType`, `number`, `source`, `activity: [{ kind: "added", userId, username, at, isNew }]` (rỗng với board `config`/hàng cũ), `memberCount`; kèm `asOf`, `seenUpTo`, `newCount`. **Mục mới** = mục `activity` có `userId ≠` người xem và `at > seenUpTo` (chưa có mốc → mọi mục của người khác). Mốc đã xem: bảng `project_activity_seen (viewer_id PK, seen_up_to)` (migration `0037`), `PUT /api/projects/manage/seen { upTo }` (`write`): chỉ tiến, `upTo ≤ now`.
7. **Route:** `DELETE /api/projects/:seq` (`scoped`, `bodyOptional`) → 200 `{ seq, purgedIssues, keptIssues }` | 404 `project_not_found` | 409 `config_project` | `not_adder` | `shared_with_others`. `GET /api/projects/:seq/removal` (`read`, handler kiểm phạm vi như route đọc khác) → xem trước cùng quyết định + số issue xoá/giữ + số member mất quyền (chỉ admin thấy số này). Backlog trả thêm `project.addedByMe`.
8. **Log** (chỉ mã, số, `userId`): `[projects] REMOVE project=<seq> by=<userId> purged=<n> kept=<n> grants=<n> invites=<n>`, `[projects] REMOVE DENIED reason=<config_project|not_adder|shared_with_others> project=<seq> by=<userId>`, `[projects] REMOVE NOT_FOUND by=<userId>`; `[poll] SKIP project=<seq> reason=removed`.

## Hệ quả
- (+) Gỡ board xong, admin không còn thấy issue của board ở Inbox/chuông/hàng đợi; issue còn trên board khác không mất bản dịch, read state, Quan tâm, Ghim.
- (+) Thêm lại board đã gỡ = theo dõi lại sạch: lấy mốc lại, không toast, không dịch issue cũ, không ai ngoài người thêm + admin xem được (quyền cũ và quyền mẫu của link đã dọn).
- (+) Một chỗ quyết định quyền gỡ (hàm thuần), cả xem trước lẫn gỡ dùng chung.
- (−) **Không đảo được:** bản dịch đã trả tiền của issue xoá mất hẳn; thêm lại board không dịch lại issue cũ (chỉ lấy mốc). Giảm rủi ro bằng hộp xác nhận có số liệu.
- (−) Một transaction lớn (board ~300 issue, vài nghìn hàng `content`) chặn vòng lặp sự kiện trong thời gian xoá (đồng bộ `node:sqlite`); chấp nhận ở cỡ hiện tại, ghi số đo ở bảng kiểm Windows.
- (−) Link mời có thêm một thay đổi ngoài ý admin (bỏ board) khi board bị gỡ; admin không được hỏi lại.
- (−) Issue giữ lại có project gốc là board đã gỡ (bất biến); `IssueDiscovered`/toast "Issue mới" chỉ phát một lần mỗi issue nên không lộ tên board đã gỡ ở toast mới; job cũ còn mang `project_id` đó.
- (−) Dữ liệu của board đã bỏ qua `config.json` (trước và sau 120a) vẫn nằm trong DB; không có lối dọn từ UI.
- (−) Thêm một event và ba handler xuyên context; thêm hai kiểu kết quả cho web, log, HTTP.

## Ghi nhận khi triển khai (120a)
- Domain `tools/translator/contexts/tracking/domain/project-removal.ts`; use case `RemoveProject`, `PreviewProjectRemoval`, `AdvanceProjectActivitySeen`; read model `tools/translator/queries/project-manage.ts`; migration `0037-project-activity-seen.sql`.
- Handler cùng transaction: `PurgeTranslationsOnProjectRemoved` (Translation phía app, `TranslationJobRepository.cancelForIssue` + `deleteTranslationsForIssues`), `DropToastsOnProjectRemoved` (Notification, `ToastRepository.deleteForIssues`); Identity qua `wireProjectRemovedRevoke` → `RevokeRemovedProject` (trả `{ grants, invites }` cho dòng log). Port `ProjectAudience` lắp bằng `translatorProjectAudienceOf` trên `ReadProjectAudience` (Identity), nhánh thật và fake dùng chung `wireProjectRemoval`.
- `PUT /api/projects/manage/seen` là route `write` (phát mọi chủ đề translator như route ghi khác, 052); web chỉ gửi khi `newCount > 0` và `asOf` chưa gửi trong lần xem, nên không tạo vòng tải lại. Huy hiệu mục nav "Project": `NavBadge` thêm tông `info` (số, không icon), testid `admin-projects-new-badge` (không mang tiền tố `nav-admin-`, e2e 068 AC-1).
- Web: hộp xác nhận chung `project-remove-confirm` ở feature `tools/translator/features/project-removal` (admin mở từ `/admin/projects`, member từ đầu Backlog khi `project.addedByMe`).

## Để mở
- Dọn dữ liệu của board bỏ qua `config.json`; gỡ board nguồn `config` từ UI.
- Loại mục `self_granted` (119) trong `activity` và huy hiệu; chuông báo admin (Để sau của epic).
- Sửa quy tắc đóng trên màn project (120b).
