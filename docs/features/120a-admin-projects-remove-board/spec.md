# 120a — Màn project của admin + gỡ board (gộp 016)

- Trạng thái: approved
- Tool: translator (+ nền tảng: Identity & Access thu hồi quyền và sửa quyền mẫu link mời khi gỡ; khu Quản trị mở rộng trang `/admin/projects`)
- Context: **Tracking** (use case `RemoveProject`, xem trước gỡ, kế hoạch dọn dữ liệu, event `ProjectRemoved`, port đọc `ProjectAudience`, read model màn project + mốc đã xem, chặn `PollCycle` ghi vào board vừa gỡ); **Translation phía app** (huỷ job + xoá bản dịch của issue bị xoá); **Notification** (xoá toast của issue bị xoá); **Identity & Access** (`RevokeRemovedProject`: xoá hàng quyền board, bỏ board khỏi quyền mẫu link mời); HTTP translator (4 route mới); web khu Quản trị (danh sách board, gỡ board, huy hiệu mục "Project"); web translator (nút "Gỡ board" ở Backlog cho member là người thêm)
- Cần UI: **có** (bảng board + hộp xác nhận gỡ trên `/admin/projects`, huy hiệu trên mục nav "Project", nút + hộp xác nhận gỡ ở đầu Backlog của member). Mục UI để trống chờ bước design (Câu hỏi 14: đề xuất đặc tả bằng chữ, không canvas, như 118)

> **Nguồn:** dòng 120a của `docs/product/roadmap.md` (dòng 252: "Màn project của admin (cột 'Thêm bởi / Tự cấp', huy hiệu trên mục Quản trị) + gỡ board (admin luôn; member khi không còn ai khác ngoài admin xem; gộp 016)", Tracking, UI có, cỡ M, phụ thuộc 118); dòng 016 (dòng 113, đã gạch: "Xoá project (dữ liệu và job liên quan)" gộp vào 120a); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 4 (người thêm gỡ board khi không còn ai khác ngoài admin được xem; admin gỡ luôn được, gộp 016), dòng "Trả lời mục 13" câu 2 (tách 120 thành 120a/120b) và câu 3 (báo admin qua **màn project** — cột "Thêm bởi / Tự cấp" + thời điểm — + **huy hiệu trên mục Quản trị**; chuông để sau), dòng "Bỏ hai spike" 13:29Z (118/119 dùng danh sách owner admin cho phép; thứ tự 118 → 120a → 119 → 120b); mục 3 mục tiêu 3; mục 5 (chưa có xoá project, chưa có màn quản lý project; nguồn `config` được đồng bộ lại mỗi lần khởi động; grants ở Identity, project ở Tracking → event hoặc port lắp ở composition root); mục 6 M4 dòng 120a và "Xong khi"; mục 8 ADR D; mục 9 (không có dòng 120a); mục 12 câu 6.
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `726938c`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve (toàn bộ), roadmap dòng 113, 240–259; spec 118 (toàn bộ, gồm UI-7 và Workflow log), ADR-0055, ADR-0021 (QĐ 2, 5, "Để mở"), ADR-0023 (Hệ quả), ADR-0029 (dòng 29: FK `viewing_project`), ADR-0031 (dòng 36: "016 có thể dọn hàng quyền qua event"), ADR-0032 (QĐ 1), spec 059 Câu 9; `docs/domain/ubiquitous-language.md` (dòng 55–68), `docs/domain/context-map.md`, `bounded-contexts/tracking.md`, `identity-access.md`. Code: migration `0003`, `0004`, `0006`, `0010`, `0011`, `0012`, `0014`, `0015`, `0030`, `0032`–`0036`; `shared/infrastructure/sqlite/open-database.ts` (`PRAGMA foreign_keys = ON`); `tools/translator/contexts/tracking/application/{add-project.ts, sync-configured-projects.ts, poll-cycle.ts (dòng 74–135), tracking-repository.port.ts}`, `domain/issue-scope.ts`, `infrastructure/sqlite-tracking-repository.ts` (dòng 150–380); `contexts/translation/application/{cancel-issue-translation.ts, translation-job-repository.port.ts}`, `infrastructure/sqlite-translation-job-repository.ts` (dòng 160–200); `shared/project-scope.ts`; `server/api-route.ts`; `tools/translator/http/translator-api.ts` (dòng 200–400); `tools/translator/queries/backlog.ts`; web `app/admin/{tool.ts, projects/*}`, `app/shell/Sidebar.tsx`, `shared/router/tool-definition.ts` (`NavBadge`), `tools/translator/features/viewing-project/ProjectSwitchPage.tsx`, `features/backlog/BacklogPage.tsx` (dòng 90–135); e2e `118-member-add-board.spec.ts` (dòng 60–100, 455–540), `068-ai-settings-page.spec.ts` (dòng 115–130), `031-translator-member-readonly.spec.ts` (dòng 180–228), `030-tool-project-permissions.spec.ts` (AC-19, AC-20), `032-lan-access.spec.ts` AC-13, `058` dòng 48, `e2e/support/harness.ts` (danh sách hàm).

## User story
- Là **admin**, tôi muốn một màn liệt kê mọi board app đang theo dõi kèm ai thêm và lúc nào, thấy ngay trên sidebar khi có board mới do người khác thêm, và gỡ được board không cần nữa (gỡ hẳn: dữ liệu, job, quyền của board đó), để quản lý được việc member tự thêm board mà không phải đọc log hay sửa `config.json`.
- Là **member đã thêm một board**, tôi muốn tự gỡ board đó khi chỉ mình tôi (và admin) xem nó, để dọn board tôi thêm nhầm hoặc không dùng nữa mà không phải nhờ admin.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Trang `/admin/projects`** (118 UI-7) chỉ có câu dẫn "Board Projects v2 mà Issue Translator theo dõi. Hiện trang này chỉ có cài đặt cho phép member tự thêm board." và khối `member-owners`. Mục nav `nav-admin-projects` là mục thứ tư của nhóm Quản trị (`app/admin/tool.ts`), không có `useBadge`.
- **Huy hiệu nav có sẵn ở shell:** `ToolNavItem.useBadge?: () => NavBadge | null`; `NavBadge { count?, description, tone?: "warning" | "neutral", testId? }`; sidebar vẽ `span data-testid={badge.testId ?? "<testId mục>-alert"}` trong link (cảnh báo: icon `IconWarn` + số; neutral: icon tạm dừng, không số) và câu `sr-only` cho trình đọc màn hình. Chưa có tông "thông tin" (số, không icon cảnh báo).
- **"Thêm bởi"** đã ghi (`tracked_project.added_by_user_id`, `added_at`, migration `0036`) cho mọi lần thêm từ UI, `null` với board `config`; chưa read model nào trả.
- **Bỏ project** chỉ có qua `config.json` (`SyncConfiguredProjects` → `removeProject` = `removed_at`, "không xoá dữ liệu"). `AddProject` theo dõi lại hàng đã bỏ (lấy mốc lại, `seq` giữ, ghi đè "Thêm bởi"). Read model Inbox của admin (`listLoadedIssues()` không lọc) liệt kê **mọi** issue đã tải, kể cả issue chỉ thuộc board đã bỏ; scope `only` lọc theo board đang theo dõi (`issue-scope.ts`).
- **FK đang bật** (`PRAGMA foreign_keys = ON`): `issue.project_id → tracked_project` (project gốc, bất biến), `project_issue`, `viewing_project → tracked_project`; `content`, `issue_card`, `issue_read_mark`, `issue_assignee_set`, `issue_interest`, `issue_inbox_pin`, `project_issue → issue`. Không FK: `job`, `job_content` (cascade theo `job`), `content_translation`, `toast`, `user_project_grant.project_id`, `invite_link.grants` (JSON).
- **Huỷ job** có sẵn: `TranslationJobRepository.cancelForIssue(issueId, now)` xoá job chờ/lỗi, đặt `cancelRequestedAt` cho job đang chạy; worker đọc lại cờ và không lưu kết quả (ADR-0020).
- **`PollCycle`** (`poll-cycle.ts:74–135`): quét + lấy chi tiết bất đồng bộ, rồi pha ghi đồng bộ chỉ kiểm hàng project còn tồn tại (`getProject`), không kiểm `removedAt`.
- **Quyền:** `UserAccessRepository` có `grantsOf`, `replaceGrants`, `addProjectGrant` (118); chưa có đường xoá theo project. Link mời (ADR-0032): sau khi tạo chỉ "dừng mời"; 059 Câu 9: project trong link đã thôi theo dõi "chép nguyên, vô hại".
- **Route:** `DELETE` dùng được với `bodyOptional` (`api-route.ts`); `scoped` không nhận `GET`. Không e2e đã khoá nào gọi `/api/backlog`, `/api/projects*` (trừ 118) hay so nguyên thân `GET /api/viewing-project`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 4 (gỡ), mục 13 câu 2–3 (màn project + huy hiệu). "Tự cấp" là 119 (chưa có): 120a chỉ hiện "Thêm bởi" nhưng trả danh sách dạng **hoạt động** để 119 thêm loại "Tự cấp" vào cùng cột và cùng huy hiệu, không đổi hình dạng (Câu hỏi 9). Sửa quy tắc đóng là 120b.
2. **"Gỡ" phải xoá dữ liệu, không chỉ bỏ theo dõi:** admin (phạm vi `all`) vẫn thấy issue của board đã bỏ ở Inbox/chuông; 016 ghi rõ "dữ liệu và job liên quan". Nhưng không xoá được hẳn hàng project: issue giữ lại có thể có project gốc là board này (FK, ADR-0021 QĐ 5) và `seq` sẽ bị dùng lại. Đề xuất: **đánh dấu bỏ + xoá dữ liệu của issue chỉ thuộc board này** (ADR-0056 QĐ 1, Câu hỏi 2).
3. **Dọn dữ liệu xuyên bốn context trong một transaction:** Tracking phát `ProjectRemoved` (có danh sách issue bị xoá) trong `UnitOfWork`; Translation, Notification nghe như các event Tracking khác; Identity qua composition root như `ProjectAdded` (ADR-0055). Gỡ nửa chừng không xảy ra (ném → rollback).
4. **"Không còn ai khác ngoài admin được xem"** cần Identity: Tracking khai port đọc `ProjectAudience`, adapter ở composition root (mẫu `AppAccountNames` của worklog). Định nghĩa đề xuất: không member nào **khác người gỡ** có hàng quyền board (kể cả tài khoản đang khoá) **và** không link mời còn hiệu lực có board trong quyền mẫu (Câu hỏi 5). Link mời tính là "người khác": admin cố ý chia sẻ board cho người sắp vào.
5. **Board nguồn `config`** không gỡ được từ UI (đồng bộ cấu hình thêm lại ở lần khởi động sau, dữ liệu bị xoá rồi lấy mốc lại: tệ hơn không gỡ). Epic mục 12 câu 6 để mở (Câu hỏi 4).
6. **Thêm lại board đã gỡ** (118 làm việc này dễ: member thêm lại được) phải sạch: quyền cũ và quyền mẫu của link mời chứa board phải dọn khi gỡ, không thì thêm lại "hồi sinh" quyền của người khác (rủi ro (a) của 118 phản biện 9, ADR-0055 Hệ quả). Đề xuất xoá hàng quyền và bỏ board khỏi quyền mẫu link mời (Câu hỏi 6, 7); đây là thay đổi thứ hai của link mời sau khi tạo (bổ sung ADR-0032).
7. **Đua với poll:** board bị gỡ khi chu kỳ poll của nó đang chờ `gh` → pha ghi sẽ tạo lại issue/`project_issue` cho board đã gỡ. Bắt buộc: `PollCycle` đọc lại project đầu pha ghi, đã bỏ thì bỏ qua chu kỳ (ADR-0056 QĐ 4). Job đang dịch của issue bị xoá: như Huỷ dịch, worker bỏ kết quả (tốn tối đa một lượt dịch, Câu hỏi 12).
8. **Member gỡ ở đâu:** member không vào được `/admin/projects`. Màn `/projects` (048) có điều hướng phím ↑/↓ trên mọi `button` của danh sách nên thêm nút vào thẻ dễ vỡ 048; đề xuất nút "Gỡ board" ở **đầu Backlog** của board, chỉ khi người xem là member và là người thêm (Câu hỏi 10). Admin gỡ ở `/admin/projects` (không thêm nút ở Backlog cho admin: không đổi màn admin của 013b/023).
9. **Huy hiệu "trên mục Quản trị":** shell chỉ có huy hiệu theo mục nav; đặt ở mục "Project" (`nav-admin-projects`) của nhóm Quản trị. **Testid của huy hiệu không được bắt đầu bằng `nav-admin-`** (e2e đã khoá 068 AC-1 dòng 124–125 so đúng mảng `[data-testid^="nav-admin-"]` trong nhóm admin; testid mặc định `nav-admin-projects-alert` sẽ làm đỏ khi huy hiệu hiện). Đề xuất `admin-projects-new-badge`. "Mục mới" = board được người **khác** người xem thêm sau mốc đã xem của chính admin đó (Câu hỏi 8).
10. **Re-lock ngoài mục 9 (không tránh được nếu sửa đúng chữ):** câu dẫn trang `/admin/projects` do 118 chốt nói "Hiện trang này chỉ có cài đặt cho phép member tự thêm board." — sai khi trang có danh sách board; e2e 118 AC-5 khẳng định nguyên câu (`e2e/specs/118-member-add-board.spec.ts:78` hằng `ADMIN_PROJECTS_LEAD`, dùng ở `:477`). Mục 9 của epic không có dòng 120a. Spec 118 UI-7 đã ghi "120a … sửa câu dẫn". Phương án không re-lock: giữ nguyên câu (sai sự thật) (Câu hỏi 13).
11. **Cỡ: M+ (cận L, ước 1,5–2 ngày)**, vượt ngưỡng ~1 ngày của analyst. Backend gỡ (kế hoạch dọn, xoá ở 8 bảng Tracking, event, 3 handler, port người xem, chặn poll, 2 route, log) ≈ M; màn project (read model, migration mốc đã xem, 2 route, bảng + huy hiệu) ≈ S–M; web gỡ (2 hộp xác nhận, nút Backlog member) ≈ S. Đề xuất **giữ một story, ba lượt implementer** (Câu hỏi 1); đường cắt nếu vượt: tách phần member gỡ trên Backlog (AC-5, AC-6 phần UI) thành story nhỏ sau 120a, backend vẫn cho member gỡ qua route.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Quyết định quyền gỡ (Tracking domain, thuần; ADR-0056 QĐ 5)
- `projectRemovalDecision(project: { source, addedBy }, remover: { userId, scope }, audience: { memberIds, activeInviteCount })` → `{ ok: true }` | `{ ok: false, reason: "config_project" | "not_adder" | "shared_with_others" }`.
- Thứ tự: `source = config` → `config_project` (mọi vai trò) → phạm vi `all` → ok → `addedBy?.userId !== remover.userId` → `not_adder` → `memberIds` có id khác `remover.userId` hoặc `activeInviteCount > 0` → `shared_with_others` → ok.
- Kiểm "trong phạm vi" làm ở use case trước hàm này (ngoài phạm vi = `project_not_found`, không lộ lý do).

### D-2. Kế hoạch dọn (Tracking domain, thuần)
- `removalPlan(projectId, boards: readonly IssueBoard[])` (đầu vào là `listBoardsOf(issue của board)`) → `{ purge: issueId[], keep: { issueId, closed }[] }`: issue **giữ** ⇔ có hàng `project_issue` của project **khác**, đang theo dõi (`projectActive`), bất kể `onBoard` (Câu hỏi 3); `closed` của issue giữ = `effectiveClosed` trên các board còn lại (hàm có sẵn của 013a).
- Issue không có hàng nào khác → xoá. Issue chỉ còn hàng của board đã bỏ trước đó → xoá (kèm các hàng `project_issue` đó).

### D-3. Use case `RemoveProject` (Tracking application; ADR-0056 QĐ 1)
- `RemoveProject.run(seq, remover: { userId, scope })` → `{ kind: "removed", seq, purged, kept }` | `{ kind: "project_not_found" }` | `{ kind: "denied", reason, seq }` (`seq` chỉ cho log).
- Một `UnitOfWork`: tìm hàng đang theo dõi theo `seq` (không có, hoặc `only` mà `!inScope` → `project_not_found`); `audience = ProjectAudience.audienceOf([id])`; D-1; D-2; ghi:
  - issue xoá: port mới `TrackingRepository.purgeIssues(ids)` xoá ở `content`, `issue_card`, `issue_read_mark`, `issue_assignee_set`, `issue_interest`, `issue_inbox_pin`, `project_issue` (mọi project), `issue` (thứ tự theo FK; chia lô như `getIssues`);
  - issue giữ: `deleteProjectIssue(projectId, issueId)`, `setIssueClosed` khi khác;
  - `deleteViewingProjectsOf(projectId)`;
  - `markProjectRemoved(projectId, at)`: `removed_at = at`, `baselined_at = NULL` (giữ `seq`, `addedBy`, `title`, `source`);
  - phát `ProjectRemoved { type, projectId, removedBy: remover.userId, purgedIssueIds, occurredAt }`.
- Hai lời gọi liên tiếp (hai tab): lần sau `project_not_found`.
- `PreviewProjectRemoval.run(seq, viewer: { userId, scope })` (chỉ đọc, ngoài transaction) → `{ kind: "ok", seq, title, purge, keep, memberCount }` | `project_not_found` | `denied { reason }`; `memberCount` = số member mất quyền (chỉ trả HTTP cho admin).

### D-4. Handler của `ProjectRemoved` (cùng transaction, ADR-0011; ADR-0056 QĐ 2)
- **Translation phía app** (`PurgeTranslationsOnProjectRemoved`): với mỗi `purgedIssueIds`: `jobs.cancelForIssue(id, occurredAt)`; port mới `ContentTranslationRepository` (hoặc repository có sẵn của bản dịch, implementer chọn) `deleteForIssues(ids)`. Không phát `IssueTranslationCancelled` (issue đã bị xoá).
- **Notification** (`DropToastsOnProjectRemoved`): `ToastRepository.deleteForIssues(ids)`.
- **Identity & Access** (composition root `wireProjectRemovedRevoke`, nhánh thật và fake): `RevokeRemovedProject.handle({ tool: "translator", projectId })` → `{ grants: n, invites: n }`: `UserAccessRepository.removeProjectGrants(tool, projectId)` (xoá mọi hàng `user_project_grant` khớp) và `InviteRepository.removeProjectFromTemplates(tool, projectId)` (mọi link, mọi trạng thái; quyền mẫu `translator` còn `projects: []` giữ nguyên; trả số link đổi). Số đếm vào dòng log REMOVE (route ghép, hoặc use case Identity trả qua một bộ đếm ở composition root: implementer chọn).

### D-5. Chặn poll ghi vào board đã gỡ (ADR-0056 QĐ 4)
- `PollCycle.runCycle`: đầu pha ghi (sau mọi `await`), `getProject(projectId)`; `removedAt !== null` → trả báo cáo "bỏ qua" không ghi gì (không `markPolled`, không `recordProjectPoll`, không event). `PollRound` không coi là lỗi. Log `[poll] SKIP project=<seq> reason=removed`.
- `LoadIssueOnDemand` (open/load) đã đọc lại issue trong `UnitOfWork`; issue đã xoá → `issue_not_found`/`out_of_scope` như hiện tại (không cần sửa, chỉ test).

### D-6. Người xem của board (port `ProjectAudience`; ADR-0056 QĐ 5)
- Tracking application: `ProjectAudience { audienceOf(projectIds: readonly string[]): Map<string, { memberIds: readonly number[]; activeInviteCount: number }>; usernamesOf(userIds: readonly number[]): Map<number, string> }`.
- Adapter ở composition root (thật và fake dùng chung), đọc Identity: hàng `user_project_grant` (tool `translator`) của tài khoản vai trò `member` (kể cả khoá); link mời `inviteStatusAt = active` có project trong quyền mẫu `translator`; tên đăng nhập theo id (tài khoản không còn → vắng).

### D-7. Màn project: read model, mốc đã xem (ADR-0056 QĐ 6)
- Migration `0037-project-activity-seen.sql`: `CREATE TABLE project_activity_seen (viewer_id TEXT PRIMARY KEY NOT NULL, seen_up_to TEXT NOT NULL) STRICT;` (người xem `user:<id>`, ISO UTC). Port Tracking `ProjectActivitySeen { get(viewer): string | null; advance(viewer, upTo): string }` (chỉ tiến: lưu `max(cũ, upTo)`).
- Read model `ProjectManageQuery.get({ viewer, viewerUserId, now })` (`tools/translator/queries/project-manage.ts`) → `{ asOf, seenUpTo, newCount, projects: [{ seq, title, owner, ownerType, number, source, memberCount, activity: [{ kind: "added", userId, username: string | null, at, isNew }] }] }`; board đang theo dõi theo `seq`; `activity` rỗng khi `addedBy = null`. `isNew` ⇔ `userId !== viewerUserId && (seenUpTo === null || at > seenUpTo)`; `newCount` = tổng `isNew`.
- `BacklogQuery`: `project` trả thêm `addedByMe: boolean` (`addedBy?.userId` = người xem).

### D-8. HTTP (ADR-0056 QĐ 7)

| Route | Mức | Kết quả |
|---|---|---|
| `GET /api/projects/manage` | `read`, `adminOnly` | 200 D-7 |
| `PUT /api/projects/manage/seen` | `write` | thân strict `{ upTo: ISO }`; `upTo > now` → 400 `invalid_input`; 200 `{ seenUpTo }` |
| `GET /api/projects/:seq/removal` | `read` (handler kiểm phạm vi) | 200 `{ seq, title, removable: true, purge, keep, memberCount? }` (`memberCount` chỉ khi admin) \| 200 `{ seq, title, removable: false, reason }` \| 404 `{ error: "project_not_found" }`; `:seq` không phải số nguyên dương → 404 |
| `DELETE /api/projects/:seq` | `scoped`, `bodyOptional` | 200 `{ seq, purgedIssues, keptIssues }` \| 404 `project_not_found` \| 409 `{ error: "config_project" \| "not_adder" \| "shared_with_others" }` |

- Member không có translator → 403 ở cả bốn; member gọi hai route `manage` → 403. Tín hiệu đẩy 2xx của `DELETE` như route `scoped`/`write` (chủ đề `translator.projects`, `translator.issues`, hàng đợi: implementer theo bảng 052); `PUT …/seen` chỉ cần làm mới huy hiệu của chính admin (chủ đề `translator.projects` chấp nhận được).
- Nhánh thật sau khi gỡ: không cần `wake()`.

### D-9. Log (`projects-line.ts`, `poll-line.ts`; chỉ mã, số, `userId`)
- `[projects] REMOVE project=<seq> by=<userId> purged=<n> kept=<n> grants=<n> invites=<n>`; `[projects] REMOVE DENIED reason=<config_project|not_adder|shared_with_others> project=<seq> by=<userId>`; `[projects] REMOVE NOT_FOUND by=<userId>`; `[poll] SKIP project=<seq> reason=removed`. Không owner, URL, title. Cập nhật bảng log ở `docs/operations/README.md` khi implement.

### D-10. Yêu cầu cho designer (không phải thiết kế)
- **`/admin/projects`:** câu dẫn mới (thay câu 118, Câu hỏi 13); **khối "Board đang theo dõi"** (đề xuất đặt **trên** khối `member-owners`; testid đề xuất `admin-projects-list`, `data-state="loading|error|ok"`), mỗi board một hàng `admin-project-row` (`data-seq`): tên (hoặc `owner/number` khi chưa có tên), ref `owner/number`, nguồn ("Cấu hình" cho `config`), cột **"Thêm bởi"** (tên đăng nhập + thời điểm; `config`/hàng cũ: "—"), số member được xem, đánh dấu **mới** (`admin-project-new`) khi `isNew`, nút **Gỡ** (`admin-project-remove`) chỉ ở board `app`; board `config` có câu ngắn thay nút (gỡ bằng cách bỏ khỏi `config.json`, admin được thấy tên file). Rỗng (không board nào): câu trống. Hẹp ≤ 899px: designer chọn (bảng cuộn ngang hay thẻ).
- **Hộp xác nhận gỡ (admin)** (testid đề xuất `project-remove-confirm`): đọc `GET /api/projects/:seq/removal` khi mở; nêu tên board, số issue sẽ xoá (kèm bản dịch, trạng thái đọc), số issue giữ (còn trên board khác), số member mất quyền xem, rằng link mời có board sẽ bỏ board đó, và **không hoàn tác được**; nút nguy hiểm `project-remove-submit`, nút huỷ; lỗi `project-remove-error` (`data-error-code`). Mẫu xác nhận tại chỗ của màn Thành viên (`LockConfirm`, `RoleConfirm`) dùng lại được.
- **Mốc đã xem:** khi danh sách tải xong, web gọi `PUT /api/projects/manage/seen { upTo: asOf }`; đánh dấu "mới" giữ tới khi rời trang/tải lại; huy hiệu mất sau khi lưu mốc.
- **Huy hiệu** trên `nav-admin-projects`: `useBadge` đọc `GET /api/projects/manage` (cùng query với trang), `newCount = 0` → `null`; `testId: "admin-projects-new-badge"` (**không** bắt đầu bằng `nav-admin-`); câu cho trình đọc màn hình kiểu "{n} board mới do người khác thêm". Tông: tông cảnh báo hiện có (icon cảnh báo) không hợp "mục mới"; designer chọn: thêm tông `info` cho `NavBadge` (số, không icon cảnh báo; thay đổi nhỏ ở shell) hay dùng tông có sẵn. Làm mới theo chủ đề đẩy `translator.projects`.
- **Backlog của member là người thêm** (`project.addedByMe` và không phải admin): nút **"Gỡ board"** (`backlog-remove-project`) ở đầu Backlog cạnh `backlog-add-project`; hộp xác nhận cùng testid `project-remove-confirm`: `removable: false` `shared_with_others` → giải thích "board đã được cấp cho người khác hoặc có trong link mời, nhờ admin gỡ", không nút gỡ; được gỡ → số issue xoá/giữ (không số member), không hoàn tác; thành công → điều hướng `/` (project đang xem rơi về mặc định; member hết board thấy `translator-no-board`). Admin không thấy nút này.
- Copy member không có `config.json`, lệnh, `GH_HOST` (như 117/118).

## Acceptance criteria
Quy ước e2e (như 118): sau `reset` có admin mặc định (phiên sẵn), project `org:fake/1` (`seq` 1, "Fake Project", nguồn `config`), danh sách owner rỗng. **P2** = `org:fake/2` (URL `https://ghes.example/orgs/fake/projects/2`), nạp bằng `harness.seedBoard` với **I_ONLY** (chỉ trên P2) và **I_BOTH** (đã có trên P1, nạp vào cả P2); "thêm P2 bởi X" = X gọi `POST /api/projects` (hoặc qua wizard) sau khi admin "Đặt owner" `["fake"]` như 118; P2 có `seq` 2 khi chưa ai thêm board khác. "mem1" = member có translator, `projects: []`; "mem2" = member có translator, chỉ `org:fake/1`. Copy là đề xuất (designer chốt); `data-testid`, URL, mã lỗi HTTP là hợp đồng. Cần kiểm ở bước e2e: harness hiện có (`seedBoard`, `runPoll`, `setAccess`, `holdTranslations`, `runTranslation`, route Hàng đợi) đủ dựng job chờ cho I_ONLY; không đủ thì e2e-writer đề xuất hàm harness.

```gherkin
Scenario: AC-1 Admin xem danh sách board trên /admin/projects
  Given đặt owner ["fake"]; mem1 thêm P2 lúc T1; harness.runPoll()
  When admin mở "/admin/projects"
  Then thấy "admin-projects-list" data-state="ok" với hai "admin-project-row" theo seq: data-seq="1", data-seq="2"
  And hàng 1 chứa "Fake Project", "fake/1", nhãn nguồn cấu hình; không có "admin-project-remove"
  And hàng 2 chứa tên P2, "fake/2", tên đăng nhập của mem1 và thời điểm T1 (theo giờ người xem), số member được xem 1; có "admin-project-remove"
  And khối "member-owners" vẫn hiện như 118; câu dẫn trang là câu mới (UI)
  And GET /api/projects/manage (phiên mem1) trả 403 { "error": "forbidden" }

Scenario: AC-2 Huy hiệu số board mới trên mục Project của khu Quản trị
  Given admin mở "/" (chưa có board do người khác thêm)
  Then "nav-admin-projects" không chứa "admin-projects-new-badge"
  When đặt owner ["fake"]; mem1 thêm P2
  Then trên trang admin đang mở (không tải lại) "admin-projects-new-badge" xuất hiện với số "1"
  And mảng testid [data-testid^="nav-admin-"] trong nhóm Quản trị vẫn đúng như 068 AC-1
  When admin bấm "nav-admin-projects"
  Then hàng data-seq="2" có "admin-project-new"; sau đó "admin-projects-new-badge" biến mất
  When admin tải lại trang
  Then không hàng nào có "admin-project-new"
  When admin tự thêm board P3 (org:fake/3) bằng wizard
  Then "admin-projects-new-badge" không xuất hiện

Scenario: AC-3 Admin gỡ board: xoá issue chỉ thuộc board, giữ issue còn trên board khác, thu hồi quyền
  Given mem1 thêm P2; admin cấp P2 cho mem2 (harness.setAccess: org:fake/1, org:fake/2); harness.runPoll() hai lần để I_ONLY, I_BOTH có nội dung và bản dịch; một job chờ của I_ONLY (hàng đợi tạm dừng)
  When admin mở "/admin/projects", bấm "admin-project-remove" ở hàng data-seq="2"
  Then "project-remove-confirm" nêu 1 issue sẽ xoá, 1 issue giữ, 2 member mất quyền xem
  When admin bấm "project-remove-submit"
  Then hàng data-seq="2" biến mất; "admin-projects-list" còn hàng data-seq="1"
  And Inbox "/" của admin không có dòng I_ONLY, vẫn có dòng I_BOTH; "/issues/I_ONLY" hiện trang không tìm thấy issue
  And "/queue" của admin không có job của I_ONLY
  And GET /api/viewing-project của mem1 không có ref fake/2; của mem2 chỉ còn fake/1; mem2 mở "/backlog?project=2" thấy "backlog-project-not-found"
  And Backlog của P1 (admin) vẫn có I_BOTH
  And DELETE /api/projects/2 (phiên admin) lần nữa trả 404 { "error": "project_not_found" }

Scenario: AC-4 Board nguồn cấu hình không gỡ được từ UI
  When admin mở "/admin/projects"
  Then hàng data-seq="1" không có "admin-project-remove" và có câu giải thích gỡ bằng file cấu hình
  And DELETE /api/projects/1 (phiên admin) trả 409 { "error": "config_project" }; GET /api/projects/1/removal trả removable false, reason "config_project"
  And Inbox và Backlog của P1 không đổi

Scenario: AC-5 Member gỡ board mình thêm khi chỉ mình xem
  Given đặt owner ["fake"]; mem1 thêm P2; harness.runPoll()
  When mem1 mở "/backlog?project=2"
  Then thấy "backlog-remove-project"
  When mem1 bấm "backlog-remove-project"
  Then "project-remove-confirm" nêu số issue xoá và giữ, không nêu số member
  When mem1 bấm "project-remove-submit"
  Then URL là "/"; mem1 thấy "translator-no-board"
  And GET /api/viewing-project của admin không có ref fake/2; "/admin/projects" của admin không có hàng data-seq="2"
  And mem2 (chỉ org:fake/1) mở "/backlog?project=1" không thấy "backlog-remove-project"; admin mở "/backlog?project=1" không thấy "backlog-remove-project"

Scenario: AC-6 Member bị từ chối gỡ
  Given đặt owner ["fake"]; mem1 thêm P2; admin cấp P2 cho mem2 (harness.setAccess)
  When mem1 bấm "backlog-remove-project" trên Backlog của P2
  Then "project-remove-confirm" có data-reason="shared_with_others", có câu nhờ admin gỡ, không có "project-remove-submit"
  And DELETE /api/projects/2 (phiên mem1) trả 409 { "error": "shared_with_others" }; mem2 vẫn xem được P2
  And mem2 mở Backlog của P2 không thấy "backlog-remove-project"; DELETE /api/projects/2 (phiên mem2) trả 409 { "error": "not_adder" }
  And DELETE /api/projects/1 (phiên mem1, ngoài phạm vi) trả 404 { "error": "project_not_found" }; DELETE /api/projects/99 trả 404
  Given admin bỏ P2 khỏi quyền của mem2; admin tạo link mời có translator + org:fake/2
  Then DELETE /api/projects/2 (phiên mem1) vẫn trả 409 { "error": "shared_with_others" }

Scenario: AC-7 Thêm lại board đã gỡ là theo dõi lại sạch
  Given mem1 thêm P2, admin cấp P2 cho mem2, admin tạo link mời L có translator + [org:fake/1, org:fake/2]; harness.runPoll(); admin gỡ P2 (AC-3)
  When admin thêm lại P2 bằng wizard ("/projects/new")
  Then Backlog của P2 (admin) hiện "backlog-not-scanned"; sau harness.runPoll(): I_ONLY có data-loaded="false" (chỉ có mốc), không toast mới, không job của I_ONLY
  And GET /api/viewing-project của mem2 không có ref fake/2
  And xem trước link L (GET /api/invites/<token>) chỉ liệt kê org:fake/1
  And "/admin/projects" hàng data-seq="2" có "Thêm bởi" là tên admin (ghi đè người thêm cũ)

Scenario: AC-8 e2e đã khoá giữ xanh (trừ re-lock đã duyệt)
  Then e2e đã khoá giữ xanh không sửa: 068 AC-1, 031, 030, 032, 048, 013b, 022, 023, 058, 062, 118 (trừ hằng ADMIN_PROJECTS_LEAD dòng 78 nếu GATE 1 chọn re-lock, Câu hỏi 13)

Scenario: AC-9 Quyết định quyền gỡ và kế hoạch dọn (unit, domain)
  Then projectRemovalDecision: config + admin → config_project; app + admin (all) → ok; app + member là người thêm, audience { memberIds [người thêm], 0 } → ok
  And member không phải người thêm → not_adder; addedBy null + member → not_adder; người thêm + memberIds [người thêm, 9] → shared_with_others; người thêm + activeInviteCount 1 → shared_with_others
  And removalPlan(P2, boards): issue chỉ có hàng P2 → purge; issue có hàng P1 đang theo dõi (onBoard true hoặc false) → keep; issue có hàng P2 + P5 đã bỏ → purge
  And keep.closed = effectiveClosed trên board còn lại (P1 mở → false; P1 đóng → true)

Scenario: AC-10 RemoveProject ghi đúng và nguyên tử (integration SQLite)
  Given app.db có P1 (config), P2 (app, addedBy 7), I_ONLY (P2), I_BOTH (P1 + P2, P1 mở, P2 đóng, issue.closed = 0), I_ONLY có content, issue_card, issue_read_mark, issue_assignee_set, issue_interest, issue_inbox_pin; viewing_project của user:7 và user:8 trỏ P2
  When RemoveProject.run(2, { userId 7, only {org:fake/2} }) với audience { memberIds [7], 0 }
  Then kết quả removed { seq 2, purged 1, kept 1 }; không còn hàng nào của I_ONLY ở tám bảng Tracking; I_BOTH chỉ mất hàng project_issue của P2, closed tính lại; nội dung, read state, Quan tâm, Ghim của I_BOTH giữ nguyên
  And viewing_project không còn hàng trỏ P2; P2 có removed_at, baselined_at NULL, seq 2, addedBy 7 giữ
  And đúng một event ProjectRemoved { projectId "org:fake/2", removedBy 7, purgedIssueIds ["I_ONLY"], occurredAt }
  And denied / project_not_found → không ghi gì, không event; handler ném → không đổi gì (rollback)
  And sau khi gỡ: AddProject P2 → reactivated, seq 2; PollCycle lấy mốc I_ONLY như issue chưa biết, không event

Scenario: AC-11 Handler xuyên context (integration, bus thật, cùng app.db)
  Given job queued + failed của I_ONLY, job running của I_ONLY, content_translation của I_ONLY và I_BOTH, toast của I_ONLY; user_project_grant (7, translator, P2), (8, translator, P2), (8, translator, P1); link mời A (active, translator [P1, P2]), B (stopped, translator [P2]), C (active, worklog)
  When RemoveProject gỡ P2 với purgedIssueIds ["I_ONLY"]
  Then job queued/failed của I_ONLY bị xoá, job running có cancelRequestedAt; content_translation của I_ONLY bị xoá, của I_BOTH giữ; toast của I_ONLY bị xoá
  And user_project_grant chỉ còn (8, translator, P1); quyền mẫu A = translator [P1], B = translator [], C không đổi; trạng thái, token của link không đổi
  And worker hoàn tất job running sau khi gỡ → không lưu bản dịch, không TranslationReady
  And composition root nhánh thật và fake đều nối ProjectRemoved → RevokeRemovedProject (test wiring; bỏ dòng lắp thì đỏ)

Scenario: AC-12 Poll không ghi vào board vừa gỡ (unit)
  Given PollCycle của P2 đang chờ scanProject
  When RemoveProject gỡ P2 rồi scan trả về
  Then không hàng issue, project_issue, issue_card nào được tạo cho P2; không event; không markPolled, không recordProjectPoll; báo cáo "bỏ qua"; dòng "[poll] SKIP project=2 reason=removed"

Scenario: AC-13 Read model màn project, mốc đã xem, addedByMe (unit)
  Then ProjectManageQuery: board theo seq; board config activity []; activity của board do 7 thêm lúc T1 có username của 7
  And người xem 1, seenUpTo null → isNew true với mục của 7, false với mục của chính 1; newCount đếm đúng
  And advance(user:1, T2) với T2 ≥ T1 → isNew false; advance với giá trị nhỏ hơn mốc đã lưu → giữ mốc cũ; mốc theo người xem (user:3 chưa xem vẫn thấy mới)
  And board đã gỡ không có trong danh sách và không tính vào newCount
  And BacklogQuery project.addedByMe true với người thêm, false với người khác và với board config

Scenario: AC-14 HTTP: bảng route, ánh xạ, quyền (unit + integration)
  Then bảng route translator: GET /api/projects/manage read adminOnly; PUT /api/projects/manage/seen write; GET /api/projects/:seq/removal read; DELETE /api/projects/:seq scoped bodyOptional
  And ánh xạ D-8 (404 project_not_found; 409 config_project | not_adder | shared_with_others; 200 removed); memberCount chỉ có trong xem trước của admin
  And PUT seen: thân thiếu, trường thừa, upTo không phải ISO, upTo > now → 400 invalid_input
  And member không translator → 403 ở cả bốn; member gọi route manage → 403

Scenario: AC-15 Dòng log (unit)
  Then "[projects] REMOVE project=2 by=7 purged=1 kept=1 grants=2 invites=1"; "[projects] REMOVE DENIED reason=shared_with_others project=2 by=7"; "[projects] REMOVE NOT_FOUND by=7"; "[poll] SKIP project=2 reason=removed"
  And với owner/URL/title đặc trưng trong đầu vào, không dòng nào chứa chúng

Scenario: AC-16 Web thuần (unit)
  Then hàm huy hiệu: newCount 0 hoặc chưa tải/lỗi → null; 3 → count 3, testId "admin-projects-new-badge"
  And chọn copy hộp xác nhận theo { removable, reason, role }: admin có số member, member không; shared_with_others không có nút gỡ; config_project có câu file cấu hình chỉ với admin
  And điều kiện nút Backlog: member + addedByMe → có; admin → không; member không phải người thêm → không
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (UI + `page.request`) | `e2e/specs/120a-admin-projects-remove-board.spec.ts` |
| AC-2 | e2e | e2e ở trên |
| AC-3 | e2e (UI + `page.request`) | e2e ở trên |
| AC-4 | e2e (UI + `page.request`) | e2e ở trên |
| AC-5 | e2e | e2e ở trên |
| AC-6 | e2e (UI + `page.request`) | e2e ở trên |
| AC-7 | e2e | e2e ở trên |
| AC-8 | e2e đã khoá (không sửa, trừ re-lock Câu hỏi 13) | `e2e/specs/068-ai-settings-page.spec.ts`, `031-translator-member-readonly.spec.ts`, `030-tool-project-permissions.spec.ts`, `032-lan-access.spec.ts`, `048-single-viewing-project.spec.ts`, `013b-project-wizard.spec.ts`, `022-start-without-project.spec.ts`, `023-board-backlog.spec.ts`, `058-admin-area-invite-links.spec.ts`, `062-multi-admin.spec.ts`, `118-member-add-board.spec.ts` |
| AC-9 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/project-removal.test.ts` |
| AC-10 | integration SQLite | `apps/app/src/tools/translator/contexts/tracking/application/remove-project.test.ts`, `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (0037) |
| AC-11 | integration | test handler cạnh `contexts/translation/application/`, `contexts/notification/application/`, `apps/app/src/contexts/identity-access/application/` (implementer đặt tên); wiring `composition-root.project-removed-revoke.wiring.test.ts`; `translation-worker.test.ts` (ca gỡ khi đang chạy) |
| AC-12 | unit | `apps/app/src/tools/translator/contexts/tracking/application/poll-cycle.test.ts`, `poll-line.test.ts` |
| AC-13 | unit | `apps/app/src/tools/translator/queries/project-manage.test.ts`, `backlog.test.ts`, test adapter `ProjectActivitySeen` |
| AC-14 | unit + integration HTTP | `apps/app/src/server/api-route.test.ts`, test HTTP của translator, `apps/app/src/server/push/route-signals.test.ts` |
| AC-15 | unit | `apps/app/src/tools/translator/contexts/tracking/application/projects-line.test.ts`, `poll-line.test.ts` |
| AC-16 | unit | test cạnh `apps/app/web/src/app/admin/projects/`, `apps/app/web/src/tools/translator/features/backlog/` |

### Re-lock e2e đã khoá
Mục 9 của epic **không có dòng 120a**. Đã rà:
- **Phải re-lock (ngoài mục 9), theo mặc định Câu hỏi 13:** `e2e/specs/118-member-add-board.spec.ts:78` (hằng `ADMIN_PROJECTS_LEAD` = "Board Projects v2 mà Issue Translator theo dõi. Hiện trang này chỉ có cài đặt cho phép member tự thêm board.", khẳng định ở dòng 477 `toContainText`). Sửa: đổi hằng sang câu dẫn mới do designer chốt; ý test (trang có câu dẫn) giữ nguyên. Cần user đồng ý. Phương án không re-lock: giữ nguyên câu cũ trên trang (sai sự thật khi đã có danh sách board).
- **Tránh được, không re-lock:** `e2e/specs/068-ai-settings-page.spec.ts:124–125` (mảng `[data-testid^="nav-admin-"]` của nhóm Quản trị): huy hiệu dùng `testId: "admin-projects-new-badge"`; mặc định của shell (`nav-admin-projects-alert`) sẽ làm đỏ khi huy hiệu hiện. 068 không tạo board do người khác thêm nên huy hiệu không hiện, nhưng giữ quy tắc testid để không phụ thuộc dữ liệu.
- **Không đụng:** 118 AC-1…AC-4, AC-6, AC-7 (huy hiệu có thể hiện ở phiên admin sau khi mem1 thêm board; không khẳng định nào về nội dung sidebar ngoài `sidebar-project-name` của member; AC-5 khẳng định `nav-admin-projects` `toHaveText(/Project/)`, khớp cả khi có số); 031 AC-11, AC-13 (`backlog-remove-project` chỉ hiện cho member là người thêm, harness cấp quyền không ghi "Thêm bởi"); 048 (không đổi `/projects`, không đổi thân `GET /api/viewing-project`); 013b, 022, 023 (admin không thấy nút gỡ ở Backlog); 030 AC-19, 032 AC-13 (không gọi route project); 058 dòng 48 (`toContainText("Quản trị")`).

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, draft 120a): mới **Gỡ board** (`RemoveProject`, `DELETE /api/projects/:seq`), **Xem trước gỡ board** (`PreviewProjectRemoval`), **Kế hoạch dọn** (`removalPlan`), **Board đã gỡ** (event `ProjectRemoved`), **Người xem của board** (`ProjectAudience`), **Thu hồi board đã gỡ** (`RevokeRemovedProject`), **Màn project** (`ProjectManageQuery`, `/admin/projects`), **Mục mới / mốc đã xem** (`ProjectActivitySeen`, bảng `project_activity_seen`). Sửa: "Thêm bởi" (120a hiển thị), "Thêm project" (theo dõi lại sau khi gỡ là sạch).
- Aggregate / invariant: `TrackedProject` gỡ = `removed_at` + `baselined_at = NULL` (khác bỏ qua cấu hình: không đổi `baselined_at`). Invariant mới (draft ở `tracking.md`): gỡ board không để lại hàng nào của issue chỉ thuộc board (ở mọi context của translator) và không đổi gì của issue còn trên board đang theo dõi khác ngoài hàng `project_issue` của board và đóng hiệu lực; chu kỳ poll không ghi vào board đã bỏ; member chỉ gỡ được board mình thêm khi không còn member khác/link mời còn hiệu lực có board; board nguồn `config` không gỡ từ UI. Identity (draft ở `identity-access.md`): gỡ board xoá mọi hàng quyền của board và bỏ board khỏi quyền mẫu link mời (thay đổi thứ hai của link mời sau khi tạo).
- Event mới: `ProjectRemoved { projectId, removedBy, purgedIssueIds, occurredAt }` (Tracking → Translation phía app, Notification; → Identity & Access qua composition root).
- Port mới hoặc đổi: `ProjectAudience`, `ProjectActivitySeen` (Tracking, mới); `TrackingRepository` thêm `purgeIssues`, `deleteProjectIssue`, `deleteViewingProjectsOf`, `markProjectRemoved`; Translation: xoá bản dịch theo issue; Notification: `ToastRepository.deleteForIssues`; Identity: `UserAccessRepository.removeProjectGrants`, `InviteRepository.removeProjectFromTemplates`; `TranslatorApiDeps` thêm bốn hàm.
- Migration: `0037-project-activity-seen.sql`.
- ADR: **ADR-0056 (Proposed)** `docs/architecture/adr/0056-remove-board-purge-and-admin-project-list.md` (ADR D của epic, phần gỡ board + màn project).

## UI (nếu có)
(Để trống, chờ bước design. Yêu cầu ở D-10.)

## Ngoài phạm vi
- "Tự cấp" (119): cột chỉ hiện "Thêm bởi"; read model đã dạng `activity` để 119 thêm loại mục. Cờ board hạn chế (119). Sửa quy tắc đóng (120b). Chuông báo admin (Để sau).
- Gỡ board nguồn `config` từ UI; dọn dữ liệu của board đã bỏ qua `config.json` (trước hay sau 120a); liệt kê board đã gỡ/đã bỏ.
- Hoàn tác gỡ, thùng rác, xuất dữ liệu trước khi gỡ.
- Đổi project gốc của issue giữ lại.
- Abort ngay process đang dịch của issue bị xoá (worker bỏ kết quả khi xong).
- Trần số board, chu kỳ poll riêng.

## Câu hỏi mở
(Mỗi câu một mặc định + lý do. **Chạm quyết định sản phẩm của epic:** Câu 5 và 6 diễn giải "không còn ai khác ngoài admin được xem" của QĐ 4 (tính link mời; sửa link mời); Câu 8 diễn giải "huy hiệu trên mục Quản trị" (mục 13 câu 3); Câu 4 trả lời mục 12 câu 6 (epic để mở). **Câu 13 cần user** vì re-lock ngoài mục 9.)
- [ ] 1. **Cỡ, tách story:** **mặc định giữ một story 120a, ba lượt implementer** (bước 1–5, 6–8, 9–11). Lý do: epic và campaign đã đặt 119 sau 120a vì cần màn project + huy hiệu; gỡ board là nửa còn lại của 120a theo roadmap; tách thêm làm 119 phải chờ. Đường cắt nếu vượt: tách UI member gỡ trên Backlog (AC-5, AC-6 phần UI) thành story nhỏ sau, route vẫn có.
- [ ] 2. **Gỡ là gì:** **mặc định đánh dấu bỏ hàng project (`removed_at`, `baselined_at = NULL`, `seq` giữ) + xoá dữ liệu của issue chỉ thuộc board ở mọi context.** Lý do: chỉ đánh dấu bỏ thì admin vẫn thấy issue ở Inbox; xoá hẳn hàng project vỡ FK project gốc và dùng lại `seq`. Phương án khác: chỉ đánh dấu bỏ (không gộp được 016).
- [ ] 3. **"Issue còn trên board khác":** **mặc định có hàng `project_issue` của board đang theo dõi khác, kể cả `onBoard = false`.** Lý do: issue vừa rời board kia mà bị xoá thì quay lại sẽ thành "issue mới" (toast, dịch lại). Phương án khác: chỉ `onBoard = true` (xoá nhiều hơn).
- [ ] 4. **Board nguồn `config` (epic mục 12 câu 6):** **mặc định không gỡ từ UI cho cả admin** (409 `config_project`, màn project hiện câu "bỏ khỏi file cấu hình"). Lý do: đồng bộ cấu hình thêm lại lúc khởi động sau, dữ liệu đã xoá thì mất mà board vẫn về. Phương án khác: cho gỡ + cảnh báo (bị thêm lại).
- [ ] 5. **"Còn ai khác được xem" (diễn giải QĐ 4):** **mặc định = member khác người gỡ có hàng quyền board (kể cả tài khoản bị khoá) hoặc có link mời còn hiệu lực chứa board.** Lý do: link mời là admin cố ý chia sẻ cho người sắp vào; tài khoản khoá có thể được mở lại. Phương án khác: chỉ member đang hoạt động, bỏ qua link.
- [ ] 6. **Link mời chứa board khi gỡ (epic mục 12 câu 6):** **mặc định bỏ board khỏi quyền mẫu của mọi link (bổ sung ADR-0032), link giữ trạng thái và token.** Lý do: không bỏ thì thêm lại board làm link cũ cấp board cho người đăng ký mới, trái "board mới chỉ người thêm + admin xem". Phương án khác: để nguyên (rủi ro trên), hoặc dừng link.
- [ ] 7. **Quyền khi gỡ:** **mặc định xoá mọi hàng `user_project_grant` của board** (ADR-0031 dòng 36 đã dự kiến). Lý do như câu 6.
- [ ] 8. **"Mục mới" và chỗ huy hiệu (diễn giải mục 13 câu 3):** **mặc định huy hiệu ở mục nav "Project" (`nav-admin-projects`) trong nhóm Quản trị; mục mới = board được tài khoản khác người xem thêm (kể cả admin khác) sau mốc đã xem của chính admin đó; mốc đặt khi mở `/admin/projects`.** Lý do: shell chỉ có huy hiệu theo mục nav; Tracking không biết vai trò; nhiều admin (062) mỗi người tự xem. Phương án khác: huy hiệu ở tiêu đề nhóm "Quản trị" (sửa shell), chỉ đếm board do member thêm (thêm port vai trò), mốc chung.
- [ ] 9. **Cột "Thêm bởi / Tự cấp":** **mặc định 120a hiện cột "Thêm bởi" (tên + thời điểm), read model trả `activity[]` loại `added`; 119 thêm loại `self_granted` và đổi tiêu đề cột.** Lý do: "Tự cấp" chưa có dữ liệu; hình dạng `activity` cho 119 thêm mà không đổi API.
- [ ] 10. **Member gỡ ở đâu:** **mặc định nút "Gỡ board" ở đầu Backlog, chỉ member là người thêm; admin chỉ gỡ ở `/admin/projects`.** Lý do: `/projects` (048) điều hướng ↑/↓ trên mọi `button` của danh sách; admin không đổi màn 013b/023. Phương án khác: nút trên thẻ `/projects`.
- [ ] 11. **Xác nhận gỡ:** **mặc định hộp xác nhận có số liệu (xem trước), một nút nguy hiểm, không bắt gõ tên board.** Lý do: số issue xoá + "không hoàn tác" đủ cảnh báo; app nội bộ ít người. Phương án khác: gõ tên board.
- [ ] 12. **Job đang dịch của issue bị xoá:** **mặc định như Huỷ dịch: đặt cờ huỷ, worker bỏ kết quả, không abort process ngay.** Lý do: handler event không trả id để abort sau commit; tốn tối đa một lượt dịch. Phương án khác: thêm đường abort sau commit cho `DELETE`.
- [ ] 13. **Câu dẫn `/admin/projects` (re-lock ngoài mục 9, cần user):** **mặc định đổi câu dẫn và re-lock `e2e/specs/118-member-add-board.spec.ts:78`** (chỉ hằng `ADMIN_PROJECTS_LEAD`). Lý do: câu 118 nói trang chỉ có cài đặt owner, sai khi có danh sách board; 118 UI-7 đã hẹn 120a sửa. Phương án không re-lock: giữ câu cũ (sai sự thật).
- [ ] 14. **Bước design:** **mặc định đặc tả bằng chữ, không canvas** (như 118). Lý do: bảng + hộp xác nhận theo mẫu màn Thành viên; designer có thể vẽ nhanh nếu bố cục hẹp của bảng chưa rõ.
- [ ] 15. **Hiện người xem trên màn project:** **mặc định chỉ số member được xem, không tên.** Lý do: tên ở màn Thành viên; giữ bảng gọn. Phương án khác: liệt kê tên.

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, kiểm chứng bằng test nêu kèm. Lượt 1: bước 1–5; lượt 2: bước 6–8; lượt 3: bước 9–11.)
1. **Domain Tracking.** `project-removal.ts`: `projectRemovalDecision`, `removalPlan` (dùng `effectiveClosed`); kiểu event `ProjectRemoved` (`tools/translator/shared/events/tracking-events.ts` + hợp `DomainEvent`). Kiểm: AC-9.
2. **Lưu trữ Tracking.** `TrackingRepository`: `purgeIssues`, `deleteProjectIssue`, `deleteViewingProjectsOf`, `markProjectRemoved` (SQLite, chia lô, thứ tự FK); migration `0037` + adapter `ProjectActivitySeen`. Kiểm: phần lưu trữ của AC-10, migration.
3. **Application Tracking.** Port `ProjectAudience`; `RemoveProject`, `PreviewProjectRemoval`; dòng log (`projects-line.ts`). Kiểm: AC-10, AC-15 (phần projects).
4. **Chặn poll.** `PollCycle` đọc lại project đầu pha ghi; `PollRound` coi "bỏ qua" không phải lỗi; dòng `[poll] SKIP`. Kiểm: AC-12.
5. **Handler Translation + Notification.** `cancelForIssue` theo lô issue + xoá `content_translation`; xoá `toast`; đăng ký handler ở composition root như các handler Tracking → Translation có sẵn. Kiểm: phần Translation/Notification của AC-11.
6. **Identity.** `UserAccessRepository.removeProjectGrants`, `InviteRepository.removeProjectFromTemplates`, `RevokeRemovedProject`; adapter `ProjectAudience` (đọc quyền, link mời active, tên tài khoản). Kiểm: phần Identity của AC-11.
7. **Composition root.** Nhánh thật và fake: `wireProjectRemovedRevoke`, `ProjectAudience`, `ProjectActivitySeen`; deps `removeProject`, `previewProjectRemoval`, `projectManage`, `advanceProjectsSeen`. Kiểm: wiring AC-11, typecheck.
8. **HTTP + read model.** `ProjectManageQuery`, `BacklogQuery.project.addedByMe`; bốn route D-8, ánh xạ, bảng route, tín hiệu đẩy. Kiểm: AC-13, AC-14.
9. **Web Quản trị.** Khối danh sách board, câu dẫn mới, hộp xác nhận gỡ, gọi mốc đã xem, `useBadge` của `nav-admin-projects` (testid `admin-projects-new-badge`, tông theo design). Kiểm: AC-16 (phần admin), e2e AC-1…AC-4, AC-7.
10. **Web translator.** Nút `backlog-remove-project` + hộp xác nhận member, điều hướng sau khi gỡ, invalidate/làm mới theo chủ đề. Kiểm: AC-16 (phần member), e2e AC-5, AC-6; chạy toàn bộ e2e đã khoá (AC-8).
11. **Docs.** ADR-0056 → ghi nhận khi triển khai; bổ sung ADR-0021, ADR-0031, ADR-0032, ADR-0055 ("Để mở" đã làm); `tracking.md`, `identity-access.md`, `context-map.md`, UL bỏ chữ "draft 120a"; hướng dẫn tool translator (màn `/admin/projects`, gỡ board, bảng kiểm Quyền); `docs/operations/README.md` (dòng log mới); roadmap dòng 016 trỏ 120a.

### Bảng kiểm Windows (thủ công, không chặn merge)
1. Admin gỡ một board thật đã có vài trăm issue: đo thời gian `DELETE` (log `[projects] REMOVE … purged=<n>`), UI không treo lâu; Inbox không còn issue của board.
2. Gỡ trong lúc poll của board đó đang chạy: thấy `[poll] SKIP project=<n> reason=removed`, không lỗi.
3. Member LAN gỡ board mình thêm: thành công khi chỉ mình xem; bị từ chối sau khi admin cấp cho người khác.
4. Thêm lại board vừa gỡ: `[poll] BASELINE project=<n> …`, không toast, không job.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 16 AC (7 e2e mới, 1 khoá bằng e2e đã có, 8 unit/integration), Cần UI có (đề xuất đặc tả chữ, không canvas, Câu 14). ADR-0056 Proposed (gỡ = `removed_at` + xoá dữ liệu issue chỉ thuộc board, event `ProjectRemoved` → Translation/Notification/Identity cùng transaction, thu hồi quyền + bỏ board khỏi quyền mẫu link mời, port `ProjectAudience`, `PollCycle` bỏ qua board đã gỡ, màn project + mốc đã xem migration 0037, `DELETE /api/projects/:seq` `scoped`); draft UL, `tracking.md`, `identity-access.md`, `context-map.md`. Cỡ M+ (cận L), ba lượt implementer, đề xuất giữ một story (Câu 1). Re-lock: `e2e/specs/118-member-add-board.spec.ts:78` (ngoài mục 9; mục 9 không có dòng 120a), cần user (Câu 13); 068 AC-1 tránh được bằng testid huy hiệu `admin-projects-new-badge`. 15 câu hỏi mở; Câu 4, 5, 6, 8 chạm diễn giải quyết định epic (QĐ 4, mục 12 câu 6, mục 13 câu 3). Rủi ro: gỡ không hoàn tác (mất bản dịch đã trả tiền); transaction lớn; đua với poll; link mời bị sửa ngoài ý admin |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (uỷ quyền) câu 1–12, 14, 15 theo mặc định analyst (một story cỡ M+, 3 lượt implementer; gỡ = đánh dấu bỏ hàng project + xoá dữ liệu issue chỉ thuộc board; board nguồn config không gỡ từ UI; "còn ai khác được xem" tính cả member bị khoá và link mời còn hiệu lực; gỡ thì bỏ board khỏi quyền mẫu của link mời; huy hiệu ở mục nav Project, testid `admin-projects-new-badge` để 068 không đỏ; member gỡ trên Backlog; hộp xác nhận có số liệu; design bằng chữ). Câu 4–6 trả lời mục 12 câu 6 của epic, câu 8 diễn giải mục 13 câu 3; không câu nào đổi quyết định epic. Câu 13 (re-lock `e2e/specs/118-member-add-board.spec.ts:78`, ngoài mục 9): **chờ user**; trong lúc chờ giữ nguyên câu dẫn cũ. Spec approved. |
