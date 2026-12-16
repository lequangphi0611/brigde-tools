# 118 — Member thêm board mới (owner do admin cho phép)

- Trạng thái: done
- Tool: translator (+ nền tảng: Identity & Access ghi quyền cho người thêm; khu Quản trị có trang mới)
- Context: **Tracking** (`TrackedProject.addedBy`, danh sách owner cho phép, `InspectProject` / `AddProject` nhận người gọi + phạm vi, event `ProjectAdded`); **Identity & Access** (use case `GrantProjectToAdder`, `UserAccessRepository.addProjectGrant`); HTTP translator (hai route `write` → `scoped`, hai route mới cho danh sách owner); web translator (lối vào "Thêm project" cho member, guard `/projects/new`, copy biến thể member của wizard); web khu Quản trị (trang `/admin/projects`, khối danh sách owner)
- Cần UI: **có** (lối vào cho member ở 3 chỗ có sẵn, copy biến thể member của wizard, một trang nhỏ mới trong khu Quản trị). Mục UI để trống chờ bước design (Câu hỏi 11: đề xuất đặc tả bằng chữ, không canvas)

> **Nguồn:** dòng 118 của `docs/product/roadmap.md` (dòng 251: "Member thêm board mới bằng wizard 013b (bỏ bước kiểm môi trường), chỉ khi member có quyền đọc trên GHES (theo 118s), ghi 'thêm bởi', người thêm + admin xem", Tracking + Identity & Access, UI có, cỡ M, phụ thuộc 117, 118s, 013b, 033); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 4 (member thêm board mới không cần duyệt, poll bằng `gh` của admin, ghi "thêm bởi" + lúc thêm, board mới chỉ người thêm + admin xem), dòng "Trả lời mục 13" câu 1 (chỉ khi member có quyền GHES; spike 118s; lùi: **danh sách org/owner do admin cho phép**), dòng cuối Nhật ký (2026-12-16 13:29Z: **bỏ 118s, 118 dùng ngay phương án lùi**, rủi ro mục 10 dòng 1 thành hiện hành); mục 5 (route `write` chỉ admin là luật router; `projects/inspect`, `POST /api/projects` cần mức có kiểm phạm vi; grants ở Identity, project ở Tracking → event hoặc port lắp ở composition root); mục 6 M4 dòng 118 ("bỏ bước kiểm môi trường cho member", "`TrackedProject` ghi người thêm + lúc thêm; người thêm tự được cấp board (Tracking → Identity qua event)"); mục 7 "Không nên cắt" (kiểm quyền GHES ở 118/119; "chỉ trong board được xem"); mục 8 ADR D; mục 9 dòng 118 (`031-…` AC-11, AC-13, AC-15, có thể AC-16); mục 10 dòng 1, dòng 4; mục 12 câu 4.
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `a869058`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve (toàn bộ), roadmap dòng 240–259, `.claude/campaigns/member-self-serve.md`; spec 013b (Q-1…Q-8, AC, UI đã chốt), 031 (AC-9…AC-17 qua e2e), 117 (toàn bộ, làm mẫu), ADR-0011, ADR-0023, ADR-0031, ADR-0053 (cả Bổ sung 117), ADR-0054 (đầu); `docs/domain/ubiquitous-language.md` (dòng 37, 58–64, 200–204), `docs/domain/context-map.md`, `bounded-contexts/tracking.md`, `identity-access.md`; `apps/app/src/CLAUDE.md`; `docs/product/tools/translator/README.md` (dòng 15–23, 80–86). Code: `tools/translator/contexts/tracking/application/{add-project.ts, inspect-project.ts, projects-line.ts, tracking-repository.port.ts}`, `domain/issue.ts` (`TrackedProject`), `tools/translator/http/translator-api.ts` (dòng 80–200, 285–360), `tools/translator/shared/events/tracking-events.ts`, `shared/events/{domain-event.ts, identity-events.ts}`, `shared/project-scope.ts`, `shared/ports/setting-store.port.ts`, `shared/testing/clear-storage.ts`, migration `0001`, `0003`, `0010`, `0014`, `0035`, `contexts/identity-access/application/{user-access-repository.port.ts, set-member-access.ts, sign-up-with-invite.ts, grantable-project-catalog.port.ts}`, `server/{tool-catalog.ts, access.ts, viewer.ts, identity/access-gate.ts}`, `composition-root.ts` (dòng 1060–1085, 1225–1300, 1405–1475); web `tools/translator/routes.ts`, `features/add-project/{AddProjectPage.tsx, AddProjectWizard.tsx, use-add-project.ts, use-env-check.ts, wizard-step.ts, add-project-error.ts}`, `features/backlog/BacklogPage.tsx`, `features/viewing-project/{ProjectSwitchPage.tsx, ViewingProjectTile.tsx, viewing-project-labels.ts}`, `shared/NoBoardMessage.tsx`, `shared/github-hint.ts`, `shared/router/tool-guard.ts`, `app/NoAccessPage.tsx`, `app/admin/tool.ts`; e2e `031` (AC-9…AC-17), `030` AC-16, AC-19, `032` AC-13, `013b`, `048` AC-14, AC-15, `023` dòng 77, `e2e/support/harness.ts`.

## User story
Là **member có quyền translator**, khi tôi cần theo dõi một board Projects v2 mà app chưa theo dõi, tôi muốn tự dán URL board vào wizard "Thêm project", chọn cột đã đóng và bấm Thêm, để thấy issue của board đó trong Inbox/Backlog của mình mà không phải nhờ admin, miễn là board thuộc một owner (org/user GitHub) admin đã cho phép. Board tôi thêm chỉ tôi và admin xem được.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Hai route chỉ admin:** `POST /api/projects/inspect` (`translator-api.ts:318`) và `POST /api/projects` (`translator-api.ts:341`) là `{ tool: "translator", access: "write" }`; handler gọi `deps.inspectProject(url)`, `deps.addProject(input)` **không có người gọi, không có phạm vi**. Helper `scopedRoute` (117) có sẵn ở dòng 192.
- **`InspectProject.run(url)`** (`inspect-project.ts`): parse URL theo `GH_HOST` → `listProjects()` có hàng `sameProjectRef` → `already_tracked { seq, source }` (không gọi GitHub) → `describeProject` (gh của admin) → `ok`. **`AddProject.run(input)`** (`add-project.ts`): parse, `closed_without_field`, một `UnitOfWork`: trùng đang theo dõi → `already_tracked`; trùng đã bỏ → `reactivateProject` (`source = app`, lấy mốc lại, `seq` giữ); chưa có → `insertProject` `source = app`. **Không event.** Log `[projects] INSPECT …` / `[projects] ADD project=<seq> reactivated=<0|1>` (`projects-line.ts`), nhánh thật `wake()` poller.
- **`TrackedProject`** (`domain/issue.ts:14`) không có trường người thêm; bảng `tracked_project` (migration `0003`, `0005`, `0010`) không có cột tương ứng. Migration cuối: `0035-job-requester.sql`.
- **Quyền** (`user_tool_grant`, `user_project_grant`, migration `0014`; FK `(user_id, tool)` → `user_tool_grant`): port `UserAccessRepository` chỉ có `grantsOf`, `replaceGrants` (thay toàn bộ). `SetMemberAccess` (màn Thành viên 033) thay toàn bộ, "ghi sau thắng". Quyền và phạm vi đọc lại từ DB mỗi request (`server/access.ts`, ADR-0031): quyền mới có hiệu lực ở request kế tiếp.
- **Event:** bus đồng bộ trong transaction (ADR-0011). Identity (nền tảng) không import `tools/` (`apps/app/src/CLAUDE.md`); event Tracking ở `tools/translator/shared/events/tracking-events.ts` (`IssueDiscovered`, `ContentChanged`, `IssueAssigneesChanged`). Mẫu "context nền tảng ↔ tool chỉ qua composition root" đã có (Kho bí mật AI → Worklog/Translation, context-map).
- **Cài đặt khoá-giá trị:** `SettingStore` (`shared/ports/setting-store.port.ts`, khoá `<context>.<tên>`), đã dùng cho phạm vi key chung (115). `clearAllTables` của `/__test__/reset` xoá cả bảng `setting`.
- **Web:** `/projects/new` dùng `requireTranslatorAdmin` (`routes.ts:71`); member → `no-access-page` `data-reason="admin"`. Lối vào chỉ admin: `backlog-add-project` (`BacklogPage.tsx:123`, `isAdmin`), `project-switch-add` (`ProjectSwitchPage.tsx:99`, `isAdmin`). `NoBoardMessage` (`translator-no-board`) không nút, không link. Ô sidebar của member luôn dẫn `/projects` (`tileTarget`). Wizard luồng `add` (3 bước, không `env`) đã có nhánh dự phòng cho member: `useEnvCheck` không gọi `GET /api/status` khi không phải admin (`use-env-check.ts:19–31`), host lấy từ URL người dùng nhập. Copy lỗi wizard (`add-project-error.ts`) nhắc `GH_HOST`, tài khoản `gh`, "xem log của app": hợp với admin, không hợp với member. Đã có `githubReasonHintMember`, `MEMBER_UNKNOWN_HINT`, `copyRoleOf` (117, `shared/github-hint.ts`).
- **Khu Quản trị** (`app/admin/tool.ts`): Link mời, Thành viên, Cài đặt AI. Chưa có trang project (120a làm "Màn project của admin").
- **e2e đã khoá khẳng định member không thêm được:** 031 AC-11 (`project-switch-add` vắng, dòng 192), AC-13 (`backlog-add-project` vắng, dòng 219), AC-15 (`/onboarding`, `/projects/new` là `no-access-page` `data-reason="admin"`, không gọi `/api/onboarding`, `/api/status`, dòng 249–277), AC-16 (câu "Liên hệ admin để được cấp quyền xem.", dòng 293). Không e2e nào gọi `POST /api/projects*` bằng phiên member.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 4 + quyết định 13:29Z. Dán URL board **đã theo dõi** để tự cấp quyền là 119 (không làm ở đây); gỡ board, cột "Thêm bởi", huy hiệu là 120a; sửa quy tắc đóng là 120b.
2. **"Kiểm quyền GHES" giờ là danh sách owner do admin cho phép.** Danh sách cần **chỗ để admin nhập**; epic không nói ở đâu, story khác chưa có. Không có chỗ nhập thì 118 không dùng được trên máy thật. Đề xuất làm trong 118: một trang nhỏ mới `/admin/projects` trong khu Quản trị chỉ có khối "Owner member được thêm board"; 120a ("Màn project của admin", có huy hiệu trên mục Quản trị) mở rộng chính trang này bằng danh sách board. Phương án rẻ hơn: khoá `config.json`, không UI (Câu hỏi 1). Không thêm story mới.
3. **Danh sách rỗng = tính năng tắt.** Mặc định sau nâng cấp (và sau `reset` của harness) danh sách rỗng: member không thêm được gì, nên web **ẩn mọi lối vào** với member và giữ `/projects/new` là trang chỉ admin cho member. Hệ quả: e2e 031 AC-11, AC-13, AC-15, AC-16 **giữ xanh không sửa** (mục 9 của epic dự kiến phải re-lock). Lối vào hiện khi admin đã khai ít nhất một owner (Câu hỏi 3).
4. **Thứ tự kiểm để không lộ gì ngoài owner được phép:** board đang theo dõi **trong phạm vi** → `already_tracked` (member đã xem được nó); owner không được phép → `owner_not_allowed` (không gọi `gh`, không cho biết board có được theo dõi không); board đang theo dõi **ngoài phạm vi** → `tracked_not_granted` (không `seq`, không `source`); rồi mới gọi GitHub. `tracked_not_granted` cho member biết một board của owner được phép đang được theo dõi: chấp nhận được vì QĐ 5 (119) chủ ý cho member dán URL board đã theo dõi để tự cấp; ở 118 câu trả lời là "nhờ admin cấp quyền" (Câu hỏi 4).
5. **"Người thêm tự được cấp board" cần ghi xuyên context trong cùng transaction.** Identity không được import `tools/`; route gọi hai use case tách rời thì có thể thêm board mà không cấp được (hai transaction). Đề xuất: Tracking phát event `ProjectAdded` trong `UnitOfWork` của `AddProject`; composition root đăng ký handler gọi use case mới của Identity `GrantProjectToAdder` (thêm **một** hàng `user_project_grant`, không thay toàn bộ). Handler ném → rollback cả hàng project (ADR-0011). ADR-0055 (Proposed).
6. **Admin không đổi hành vi:** phạm vi `all` bỏ qua kiểm owner; mọi e2e 013b, 048, 022, 023 của admin giữ nguyên. Thay đổi duy nhất admin thấy: dòng log ADD có `by=<userId>`, và cột mới được ghi (chưa hiện ở đâu tới 120a).
7. **Bỏ bước kiểm môi trường cho member:** member dùng luồng `add` (`/projects/new`, 3 bước) như admin đã có project; `/onboarding` (4 bước, khối file cấu hình) giữ chỉ admin. Member thêm được board đầu tiên của app (app chưa có project, 031 AC-17) qua `/projects/new` vì route này không có guard onboarding; chấp nhận (admin phải khai owner trước, tức admin đã dùng app).
8. **Rủi ro (đã chấp nhận ở epic, nay hiện hành):** member trong owner được phép thêm được board/repo họ không có quyền trên GHES; nội dung đọc bằng `gh` của admin (tên board, mẫu repo ở bước Kiểm tra; issue sau khi thêm). Thêm: member làm app chạy `describeProject` bằng `gh` của admin mỗi lần Kiểm tra (không trần, như 117); board member thêm kéo dài chu kỳ poll (epic mục 10 dòng 4).
9. **Rủi ro mới (epic chưa nêu):** (a) **Theo dõi lại board đã bỏ** làm sống lại hàng quyền cũ của member khác (ADR-0031: board bỏ để lại hàng quyền vô hại) → board đó không còn "chỉ người thêm + admin" (Câu hỏi 8). (b) Màn Thành viên "ghi sau thắng": admin lưu quyền của member từ màn mở trước khi member thêm board sẽ bỏ quyền tự cấp (admin vẫn xem được board; ghi vào rủi ro, không xử lý). (c) Hai member thêm cùng board gần như cùng lúc: người sau nhận `tracked_not_granted`.
10. **Cỡ: M (cận trên, ước 1–1,5 ngày)**: backend (migration, hai use case đổi chữ ký, event + use case Identity + port, danh sách owner: port/adapter/use case, 4 route, log) ≈ M−; web (guard, 3 lối vào, copy member, trang Quản trị một khối) ≈ M−. Đề xuất hai lượt implementer (bước 1–6, 7–9). Đường cắt nếu vượt: Câu hỏi 1 phương án `config.json` (bỏ trang Quản trị, bỏ `PUT`), giữ phần còn lại.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Danh sách owner cho phép (Tracking, ADR-0055 QĐ 1)
- Hàm thuần (domain, `member-project-owners.ts`): `normalizeMemberProjectOwners(input: readonly string[])` → `{ ok: true, owners }` | `{ ok: false, error: "invalid_owner", index }` | `{ ok: false, error: "too_many" }`: trim từng mục, bỏ mục rỗng, mỗi mục khớp `^[A-Za-z0-9][A-Za-z0-9._-]*$` và ≤ 100 ký tự (cùng mẫu owner của `parseProjectUrl`), khử trùng không phân biệt hoa thường (giữ cách viết lần đầu, giữ thứ tự), ≤ 50 mục. `isOwnerAllowed(owners, owner)`: so không phân biệt hoa thường; danh sách rỗng → `false`.
- Port (application) `MemberProjectOwners { list(): readonly string[]; replace(owners: readonly string[]): void }`; adapter trên `SettingStore`, khoá `tracking.memberProjectOwners` (mảng JSON; vắng hoặc hỏng → `[]`).
- Use case `SetMemberProjectOwners.run(input)` → `{ ok: true, owners }` | lỗi của hàm thuần. Ghi thay toàn bộ. Log `[projects] MEMBER_OWNERS count=<n>` (không tên owner).
- So khớp theo login, không phân biệt org/user (login GitHub chung không gian tên). 119 dùng lại danh sách này.

### D-2. Người gọi và thứ tự kiểm (ADR-0055 QĐ 2)
- `InspectProject.run(url, scope)`; `AddProject.run(input, adder: { userId, scope })` (tham số bắt buộc; harness/composition root truyền `ALL_PROJECTS` + id admin cho lời gọi không từ HTTP, nếu có).
- Thứ tự (cả hai use case; inspect đọc ngoài transaction, add trong `UnitOfWork`):
  1. parse URL (và `closed_without_field` ở add) → `invalid` (như cũ).
  2. hàng **đang theo dõi** trùng (`sameProjectRef`) và `inScope(scope, id)` → `already_tracked { seq, source }` (như cũ; với admin luôn trong phạm vi).
  3. phạm vi `only` và `!isOwnerAllowed(owners, ref.owner)` → `owner_not_allowed`.
  4. hàng đang theo dõi trùng nhưng ngoài phạm vi → `tracked_not_granted` (kết quả mang `seq` chỉ cho dòng log).
  5. inspect: `describeProject` như cũ. add: theo dõi lại hàng đã bỏ hoặc thêm hàng mới, **ghi `addedBy`**, phát `ProjectAdded`.
- Bước 1–4 không gọi GitHub. Phạm vi `all` không đọc danh sách owner. `AddProject` kiểm owner lại (danh sách có thể đổi sau bước Kiểm tra).

### D-3. "Thêm bởi" (ADR-0055 QĐ 3)
- Migration `0036-tracked-project-added-by.sql`: `ALTER TABLE tracked_project ADD COLUMN added_by_user_id INTEGER CHECK (added_by_user_id IS NULL OR added_by_user_id > 0)`; `ADD COLUMN added_at TEXT` với ràng buộc cùng NULL hoặc cùng có giá trị (mẫu `0035`). Hàng cũ NULL. Không FK sang `user_account` (khác context).
- `TrackedProject.addedBy: { userId: number; at: string } | null`. `insertProject` / `reactivateProject` nhận `addedBy` (bắt buộc với `AddProject`; `SyncConfiguredProjects` truyền `null` cho hàng `config` mới, không đụng khi cập nhật/chiếm hàng `app`). Theo dõi lại → ghi đè người thêm + lúc thêm. `at` từ `Clock`.
- Ghi cho **mọi** lần thêm từ UI (admin và member) (Câu hỏi 7). Không read model nào trả trường này ở 118 (120a hiện).

### D-4. Event và cấp board cho người thêm (ADR-0055 QĐ 4)
- `ProjectAdded { type, projectId, addedBy: number, reactivated: boolean, occurredAt }` thêm vào `TrackingEvent` (chỉ ID + thời điểm). Phát trong `UnitOfWork` của `AddProject` khi kết quả `added` (mọi người thêm).
- Identity: port `UserAccessRepository.addProjectGrant(userId, tool, projectId): "added" | "exists" | "no_tool"` (một hàng `user_project_grant`; không có hàng `user_tool_grant (user, tool)` → `no_tool`, không ghi). Use case `GrantProjectToAdder.handle({ userId, tool, projectId })`: tài khoản không có hoặc `admin` → không làm gì; `member` → `addProjectGrant` (cả `no_tool` lẫn `exists` đều không lỗi).
- Composition root (cả nhánh thật và fake): `bus.subscribe("ProjectAdded", (e) => grantProjectToAdder.handle({ userId: e.addedBy, tool: "translator", projectId: e.projectId }))`. Không log riêng (dòng ADD đã có `by=`).
- Không đụng quyền khác của member, không đụng quyền mẫu của link mời, không đụng `viewing_project` (wizard đã điều hướng `/backlog?project=<seq>` như 013b, link chuyển project đặt project đang xem).

### D-5. HTTP (ADR-0055 QĐ 5)
- `POST /api/projects/inspect`, `POST /api/projects`: đăng ký qua `scopedRoute` (`scoped`); người thêm = `requesterOf(c).userId` (tham số có sẵn, không thêm tham số cho `registerTranslatorApi`). Body, trần, `415`, thứ tự `401 → 403 → 415 → handler` như cũ. Member không có translator → `403`.
- Ánh xạ thêm (admin không bao giờ nhận hai mã mới):

  | Kết quả | Status | Body |
  |---|---|---|
  | `owner_not_allowed` (inspect, add) | 409 | `{ "error": "owner_not_allowed" }` |
  | `tracked_not_granted` (inspect, add) | 409 | `{ "error": "tracked_not_granted" }` (không `seq`, `source`) |
  | còn lại | như bảng Q-6 của 013b | |
- `GET /api/projects/member-owners` (`read`, mọi người có translator, không `adminOnly`) → `{ owners: string[] }`. `PUT /api/projects/member-owners` (`write`, chỉ admin; zod strict `{ owners: string[] }`, trần thân như route ghi khác) → 200 `{ owners }` (đã chuẩn hoá) | 400 `{ error: "invalid_input" }` | 400 `{ error: "invalid_owner", index }` | 400 `{ error: "too_many" }`. Tín hiệu đẩy 2xx như `write` (chủ đề do implementer chọn theo bảng 052; web của member làm mới danh sách owner khi nhận).
- `POST /api/status/checks`, `GET /api/onboarding`, `GET /api/status*` không đổi (member không gọi).

### D-6. Log (`projects-line.ts`; chỉ mã, số và `userId`)
- `[projects] INSPECT OWNER_NOT_ALLOWED`, `[projects] INSPECT NOT_GRANTED project=<seq>`; `[projects] ADD OWNER_NOT_ALLOWED`, `[projects] ADD NOT_GRANTED project=<seq>`; `[projects] ADD project=<seq> reactivated=<0|1> by=<userId>` (thêm `by=` cho mọi lần thêm); `[projects] MEMBER_OWNERS count=<n>`. Không owner, không URL, không title. Cập nhật bảng log ở `docs/operations/README.md` khi implement.

### D-7. Yêu cầu cho designer (không phải thiết kế)
- **Khi nào member có lối vào:** member có translator **và** danh sách owner không rỗng (`GET /api/projects/member-owners`). Chưa tải được danh sách → ẩn. Ba lối vào, cùng đích `/projects/new`: `backlog-add-project` (đầu board, như admin), `project-switch-add` (topbar `/projects`, như admin), và một link mới trong `translator-no-board` (testid đề xuất `translator-no-board-add`) **giữ nguyên câu hiện có** ("Tài khoản của bạn chưa được cấp board nào… Liên hệ admin để được cấp quyền xem."), thêm một câu kiểu "Hoặc tự thêm board của <owner>". Ô sidebar của member không đổi (luôn `/projects`).
- **Guard `/projects/new`:** admin → như cũ; member có translator, danh sách không rỗng → wizard luồng `add`; danh sách rỗng → `no-access-page` `data-reason="admin"` như hôm nay; lỗi đọc danh sách → cho vào (server vẫn chặn). `/onboarding` không đổi (chỉ admin). Trang member không gọi `GET /api/status`, `GET /api/onboarding`, `POST /api/status/checks`.
- **Wizard của member** (cùng component, cùng testid 013b; copy theo vai trò bằng `useIsAdmin()`, chưa biết phiên → member):
  - Câu dẫn trang và bước Project nêu owner được phép (testid đề xuất `wizard-member-owners`) và rằng board mới chỉ bạn và admin xem được.
  - `wizard-project-error` thêm hai mã: `owner_not_allowed` (board thuộc owner admin chưa cho phép; liệt kê owner được phép; nhờ admin thêm owner), `tracked_not_granted` (board đã được theo dõi trong app nhưng bạn chưa được cấp; nhờ admin cấp quyền xem). Biến thể member cho `project_not_found` (không nhắc tài khoản `gh`: "tài khoản GitHub của app"), `github_failed` (`githubReasonHintMember`, không `gh …`/`pnpm`), `wrong_host` (không `GH_HOST`), `unknown` (`MEMBER_UNKNOWN_HINT`). `already_tracked`: như admin (có link Backlog). Admin: không đổi chữ nào.
  - `wizard-add-error` thêm `owner_not_allowed`, `tracked_not_granted` (cả admin lẫn member có thể gặp do đua; admin thực tế không gặp).
  - Bước Xác nhận của member: một câu "Board mới chỉ bạn và admin xem được; admin cấp cho người khác nếu cần." cạnh `wizard-confirm-baseline-note`.
- **Trang `/admin/projects`** (khu Quản trị, mục nav mới "Project" `nav-admin-projects`; 120a sẽ thêm danh sách board vào trang này): một khối "Owner member được thêm board" (testid đề xuất `member-owners`): danh sách hiện tại, sửa (ô nhập mỗi dòng một owner hoặc thêm/xoá từng mục: designer chọn), nút lưu `member-owners-save`, lỗi `member-owners-error` (`data-error-code` `invalid_owner` kèm mục sai / `too_many` / `unknown`), trạng thái trống giải thích "member chưa tự thêm được board nào", câu nói rõ rủi ro (member trong owner này thêm được mọi board của owner, kể cả board họ không có quyền trên GitHub; app đọc bằng tài khoản `gh` của máy chạy app).

## Acceptance criteria
Quy ước e2e (như 013b/031): sau `reset` có admin mặc định (phiên sẵn trong context mặc định), project `org:fake/1` (`seq` 1, "Fake Project") đang theo dõi, danh sách owner rỗng. **P2** = `org:fake/2`, URL `https://ghes.example/orgs/fake/projects/2`, nạp bằng `harness.seedBoard({ project: { owner: "fake", number: 2 }, title: "Bảng thứ hai", issues: [I_OLD], statusOptions: ["未着手", "対応中", "完了"] })` (chưa theo dõi). **URL_OTHER** = `https://ghes.example/orgs/other/projects/3`. "mem1" = member `dong-nghiep`, translator, `projects: []` (chưa có board), phiên trong context riêng; "mem2" = member thứ hai, translator, chỉ `org:fake/1`. "Đặt owner" = admin gọi `PUT /api/projects/member-owners { owners: ["fake"] }` bằng `page.request`. Copy là đề xuất (designer chốt); `data-testid`, URL, mã lỗi HTTP là hợp đồng.

```gherkin
Scenario: AC-1 Member thêm board mới từ màn chưa có board
  Given P2 đã nạp; đặt owner ["fake"]; mem1 đăng nhập
  When mem1 mở "/"
  Then thấy "translator-no-board" vẫn chứa "Liên hệ admin để được cấp quyền xem." và có link "translator-no-board-add"
  When mem1 bấm "translator-no-board-add"
  Then URL là "/projects/new"; thấy "wizard" data-flow="add", "wizard-step-project"; không có "wizard-step-env"
  And thấy "wizard-member-owners" chứa "fake"
  When mem1 điền URL của P2, bấm "wizard-project-inspect"
  Then "wizard-project-summary" chứa "Bảng thứ hai", "fake/2", "acme/web"
  When mem1 bấm "wizard-next", chọn "wizard-rules-field-none", bấm "wizard-next", bấm "wizard-add"
  Then URL là "/backlog" và thấy "backlog-not-scanned"
  When harness.runPoll() và mem1 tải lại trang
  Then "backlog-project-title" chứa "Bảng thứ hai"; dòng I_OLD có data-loaded="false"; "sidebar-project-name" là "Bảng thứ hai"
  And trong suốt kịch bản trình duyệt mem1 không gọi "/api/status", "/api/status/checks", "/api/onboarding" và không nhận phản hồi 403

Scenario: AC-2 Board member thêm chỉ người thêm và admin xem được
  Given mem1 đã thêm P2 như AC-1 và harness.runPoll(); mem2 (chỉ org:fake/1) đăng nhập
  Then GET /api/viewing-project của mem2 không có project nào tên "Bảng thứ hai" hoặc ref fake/2; mem2 mở "/backlog?project=2" thấy "backlog-project-not-found"
  And GET /api/viewing-project của mem1 có cả P2; của admin có "Fake Project" và "Bảng thứ hai"
  And admin mở "/projects" thấy hai "viewing-project-option"
  And mem1 mở "/projects" thấy đúng một "viewing-project-option" ("Bảng thứ hai")

Scenario: AC-3 Owner không được phép, board đã theo dõi chưa được cấp, board đã theo dõi đã được cấp
  Given P2 đã nạp; đặt owner ["fake"]; mem1 đăng nhập và mở "/projects/new"
  When mem1 kiểm URL_OTHER
  Then "wizard-project-error" data-error-code="owner_not_allowed", role="alert", chứa "fake"; không có "wizard-next"
  When mem1 kiểm "https://ghes.example/orgs/fake/projects/1" (đang theo dõi, mem1 chưa được cấp)
  Then data-error-code="tracked_not_granted"; không chứa "#1", không chứa "Fake Project"
  When admin cấp org:fake/1 cho mem1 (harness.setAccess) và mem1 kiểm lại URL đó
  Then data-error-code="already_tracked"; có link "wizard-project-error-link" tới Backlog của project 1
  And POST /api/projects/inspect (phiên mem1) với URL_OTHER trả 409 đúng thân { "error": "owner_not_allowed" }
  And POST /api/projects (phiên mem1) với URL_OTHER trả 409 { "error": "owner_not_allowed" }; GET /api/viewing-project của admin không có project mới

Scenario: AC-4 Danh sách owner rỗng: member không có lối vào, server từ chối
  Given P2 đã nạp; danh sách owner rỗng; mem2 (chỉ org:fake/1) đăng nhập
  Then "/backlog" không có "backlog-add-project"; "/projects" không có "project-switch-add"
  And "/projects/new" là "no-access-page" data-reason="admin"; không có "wizard"
  And POST /api/projects (phiên mem2) với URL của P2 trả 409 { "error": "owner_not_allowed" }
  When đặt owner ["fake"] và mem2 tải lại "/backlog"
  Then thấy "backlog-add-project"; "/projects" có "project-switch-add"
  Given mem1 đang ở bước Xác nhận của P2 (đã kiểm khi danh sách có "fake")
  When admin đặt owner [] rồi mem1 bấm "wizard-add"
  Then "wizard-add-error" data-error-code="owner_not_allowed"; không có project mới

Scenario: AC-5 Admin quản lý danh sách owner
  When admin mở "/admin/projects" (qua "nav-admin-projects")
  Then thấy "member-owners" ở trạng thái trống
  When admin nhập "fake", "bad owner" rồi bấm "member-owners-save"
  Then "member-owners-error" data-error-code="invalid_owner"; danh sách đã lưu vẫn rỗng (GET trả { owners: [] })
  When admin nhập "Fake", "acme", "fake " rồi lưu
  Then GET /api/projects/member-owners trả { "owners": ["Fake", "acme"] }; tải lại trang vẫn thấy hai owner
  And PUT /api/projects/member-owners (phiên member) trả 403 { "error": "forbidden" }; GET (phiên member có translator) trả 200 cùng danh sách
  And member mở "/admin/projects" thấy "no-access-page"

Scenario: AC-6 Lỗi GitHub và project không tìm thấy với member: không lệnh vận hành
  Given đặt owner ["fake"]; mem1 ở "/projects/new"
  When harness.failGitHub(1, "not_authenticated") và mem1 kiểm URL của P2
  Then "wizard-project-error" data-error-code="github_failed" data-reason="not_authenticated"; chứa "báo admin" (không phân biệt hoa thường); không chứa "gh auth login", "pnpm", "GH_HOST"
  When mem1 kiểm "https://ghes.example/orgs/fake/projects/9" (không có)
  Then data-error-code="project_not_found"; không chứa "`gh`"

Scenario: AC-7 Admin không đổi
  Then e2e đã khoá giữ xanh không sửa: 013b AC-11…AC-16, 048 AC-14, AC-15, 022, 023, 031 AC-9…AC-17, 030 AC-16, AC-19, 032 AC-13
  And admin thêm board của owner không có trong danh sách (danh sách rỗng) bằng wizard như 013b

Scenario: AC-8 Danh sách owner (unit, domain + use case)
  Then normalizeMemberProjectOwners([" Fake ", "acme", "FAKE", ""]) → ok ["Fake", "acme"]
  And ["a b"] → invalid_owner index 0; ["ok", "-bad"] → invalid_owner index 1; chuỗi 101 ký tự → invalid_owner; 51 owner khác nhau → too_many; [] → ok []
  And isOwnerAllowed(["Fake"], "fake") = true; isOwnerAllowed([], "fake") = false; isOwnerAllowed(["fake"], "fake2") = false
  And adapter SettingStore: vắng khoá hoặc JSON hỏng → []; replace rồi list trả đúng thứ tự; khoá "tracking.memberProjectOwners"
  And SetMemberProjectOwners lỗi → không ghi

Scenario: AC-9 InspectProject theo phạm vi (unit, FakeGitHub)
  Given đang theo dõi org:fake/1 (seq 1, config) và org:fake/5 (seq 2, app); org:old/4 đã bỏ; owner ["fake", "old"]
  Then run(URL fake/1, only {org:fake/1}) → already_tracked { seq 1, source config }, không gọi GitHub
  And run(URL fake/5, only {org:fake/1}) → tracked_not_granted, không gọi GitHub
  And run(URL other/3, only {…}) → owner_not_allowed, không gọi GitHub; run(URL other/3 khi other/3 đang theo dõi, only {}) → owner_not_allowed
  And run(URL old/4, only {}) → gọi describeProject (đã bỏ không tính trùng)
  And run(URL other/3, all) → gọi describeProject, không đọc danh sách owner (admin như 013b); run(URL fake/5, all) → already_tracked
  And không ghi DB trong mọi trường hợp

Scenario: AC-10 AddProject theo người thêm (integration SQLite :memory: + RecordingEventBus)
  Given như AC-9; Clock = 2026-12-16T05:00:00Z
  When run({ url fake/2, statusField null, closedStatuses [] }, { userId 7, scope only {} })
  Then hàng org:fake/2 seq 3, source app, added_by_user_id 7, added_at "2026-12-16T05:00:00.000Z"; added { seq 3, reactivated false }
  And đúng một event ProjectAdded { projectId "org:fake/2", addedBy 7, reactivated false, occurredAt }
  When run(url old/4, { userId 7, only {} }) → added { seq của old/4, reactivated true }; added_by 7, added_at ghi đè; event reactivated true
  And run(url other/3, { 7, only {…} }) → owner_not_allowed; run(url fake/5, { 7, only {} }) → tracked_not_granted; run(url fake/1, { 7, only {org:fake/1} }) → already_tracked; ba ca không ghi, không event
  And run(url other/3, { userId 1, scope all }) → added, added_by 1, event có addedBy 1
  And SyncConfiguredProjects thêm hàng config mới → added_by NULL; config chiếm hàng app do người 7 thêm → added_by giữ 7
  And migration 0036: hàng có sẵn trước migration có added_by_user_id, added_at NULL; ghi một cột mà thiếu cột kia → lỗi ràng buộc

Scenario: AC-11 Cấp board cho người thêm (integration: Tracking + Identity cùng app.db, bus thật)
  Given member 7 có quyền translator với projects ["org:fake/1"]; admin id 1
  When AddProject thêm org:fake/2 với người thêm 7
  Then grantsOf(7) = translator ["org:fake/1", "org:fake/2"]
  When admin 1 thêm org:fake/3 → không có hàng quyền nào cho admin
  When member 8 bị thu hồi translator giữa kiểm và thêm rồi thêm org:fake/4 → board được thêm, grantsOf(8) = [], không lỗi
  When handler của Identity ném (repository giả ném) → không có hàng org:fake/6 trong tracked_project, không quyền nào được ghi (rollback)
  And addProjectGrant cùng (user, tool, project) hai lần → "exists", một hàng

Scenario: AC-12 HTTP: bảng route, ánh xạ, quyền (unit + integration)
  Then bảng route translator: /api/projects/inspect, /api/projects là scoped (đăng ký qua scopedRoute); GET /api/projects/member-owners là read không adminOnly; PUT /api/projects/member-owners là write
  And member có translator gọi được inspect/add (phạm vi only, người thêm = userId của phiên); member không translator → 403 ở cả bốn route; thiếu JSON → 415
  And ánh xạ D-5: owner_not_allowed, tracked_not_granted → 409 thân chỉ có error; admin: bảng Q-6 của 013b không đổi
  And PUT member-owners: { owners: [1] } hoặc trường thừa → 400 invalid_input; owner sai → 400 { error: invalid_owner, index }; 51 owner → 400 too_many

Scenario: AC-13 Dòng log
  Then formatInspectLine: owner_not_allowed → "[projects] INSPECT OWNER_NOT_ALLOWED"; tracked_not_granted seq 2 → "[projects] INSPECT NOT_GRANTED project=2"
  And formatAddLine: added seq 3 bởi 7 → "[projects] ADD project=3 reactivated=0 by=7"; "[projects] ADD OWNER_NOT_ALLOWED"; "[projects] ADD NOT_GRANTED project=2"
  And dòng MEMBER_OWNERS "[projects] MEMBER_OWNERS count=2"
  And với owner/URL/title đặc trưng trong đầu vào, không dòng nào chứa chúng

Scenario: AC-14 Web thuần (unit)
  Then canMemberAddProject(owners) (hoặc tên implementer chọn): [] → false; ["fake"] → true; chưa tải → false
  And quyết định guard /projects/new: admin → vào; member + [] → admin_only; member + ["fake"] → vào; member + lỗi đọc → vào
  And inspectErrorCopy(…, "member") cho owner_not_allowed liệt kê owner; github_failed mọi reason không chứa "gh ", "pnpm", "GH_HOST"; project_not_found không chứa "`gh`"; "admin" giữ đúng chuỗi cũ cho mọi mã cũ
  And addErrorCopy có nhánh owner_not_allowed, tracked_not_granted
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/118-member-add-board.spec.ts` |
| AC-2 | e2e (UI + `page.request`) | e2e ở trên |
| AC-3 | e2e (UI + `page.request`) | e2e ở trên |
| AC-4 | e2e | e2e ở trên |
| AC-5 | e2e | e2e ở trên |
| AC-6 | e2e (`failGitHub`) | e2e ở trên |
| AC-7 | e2e đã khoá (không sửa) + một test admin trong e2e 118 | `e2e/specs/013b-project-wizard.spec.ts`, `048-single-viewing-project.spec.ts`, `022-start-without-project.spec.ts`, `023-board-backlog.spec.ts`, `031-translator-member-readonly.spec.ts`, `030-tool-project-permissions.spec.ts`, `032-lan-access.spec.ts`; `e2e/specs/118-member-add-board.spec.ts` |
| AC-8 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/member-project-owners.test.ts`; test adapter + use case cạnh file (implementer đặt tên) |
| AC-9 | unit | `apps/app/src/tools/translator/contexts/tracking/application/inspect-project.test.ts` |
| AC-10 | integration SQLite | `apps/app/src/tools/translator/contexts/tracking/application/add-project.test.ts`, `sync-configured-projects.test.ts`, `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` |
| AC-11 | integration | `apps/app/src/contexts/identity-access/application/user-access.test.ts` (port), file wiring cạnh `composition-root.ts` (mẫu `composition-root.*.wiring.test.ts`) |
| AC-12 | unit + integration HTTP | `apps/app/src/server/api-route.test.ts` (bảng route), test HTTP của translator, `apps/app/src/server/push/route-signals.test.ts` |
| AC-13 | unit | `apps/app/src/tools/translator/contexts/tracking/application/projects-line.test.ts` |
| AC-14 | unit | `apps/app/web/src/tools/translator/features/add-project/add-project-error.test.ts`, file test hàm guard/lối vào (implementer đặt cạnh `routes.ts` / feature) |

### Re-lock e2e đã khoá
**Không cần re-lock** theo mặc định Câu hỏi 3 (danh sách owner rỗng sau `reset` → mọi khẳng định "member không thêm được" giữ đúng). Đã rà, không re-lock:
- **Trong mục 9 của epic (dòng 118):** `031-translator-member-readonly.spec.ts` AC-11 dòng 192 (`project-switch-add` vắng: danh sách rỗng → vẫn vắng), AC-13 dòng 219 (`backlog-add-project` vắng: như trên), AC-15 dòng 249–277 (`/onboarding` giữ chỉ admin; `/projects/new` của member khi danh sách rỗng vẫn `no-access-page` `data-reason="admin"`, không `wizard`; guard đọc `GET /api/projects/member-owners`, không gọi `/api/onboarding`, `/api/status` nên mảng `seen` vẫn rỗng), AC-16 dòng 279–306 (câu "Liên hệ admin…" giữ nguyên; link `translator-no-board-add` chỉ hiện khi danh sách không rỗng).
- **Ngoài mục 9:** `030` AC-16 dòng 133 (member không có tool → `no-access-page` ở `/projects/new`: guard tool chạy trước), AC-19 (không gọi route project); `032` AC-13 (không gọi route project); `031` AC-10 (route mới `GET /api/projects/member-owners` không `adminOnly`); `031` AC-17 (member, app chưa có project: `translator-no-board`, danh sách rỗng); `013b`, `048` AC-14, AC-15, `022`, `023` dòng 77 (admin, không đổi).

**Nếu GATE 1 chọn phương án khác của Câu hỏi 3** (lối vào luôn hiện với member có translator): re-lock trong mục 9: 031 dòng 192, 219 (bỏ phần tử khỏi mảng vắng), 259–266 (bỏ `/projects/new` khỏi vòng `no-access`, thêm khẳng định wizard + không gọi `/api/onboarding`, `/api/status`); AC-16 không cần.

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, draft 118): mới: **Owner cho phép** (`MemberProjectOwners`, `tracking.memberProjectOwners`), **Thêm bởi** (`TrackedProject.addedBy`), **Cấp board cho người thêm** (`GrantProjectToAdder`), event `ProjectAdded`. Sửa: "Chế độ chỉ xem" (Thêm project không còn chỉ admin), "Wizard thêm project" (member dùng luồng `add`), "Kiểm project", "Thêm project" (người gọi, hai kết quả mới, event), "Mức truy cập route" (route `scoped` thứ tư, thứ năm).
- Aggregate / invariant: `TrackedProject` thêm `addedBy`. Invariant mới (draft ở `tracking.md`): member (phạm vi `only`) chỉ thêm được board có owner trong danh sách cho phép, kiểm lại trong transaction thêm; member không bao giờ nhận `seq`/`source` của board ngoài phạm vi; board member thêm được cấp cho chính người đó trong cùng transaction. Identity (draft ở `identity-access.md`): đường ghi quyền cộng thêm một project (không thay toàn bộ), chỉ cho member đã có quyền tool, gọi từ handler `ProjectAdded` lắp ở composition root.
- Event mới: `ProjectAdded` (Tracking → Identity & Access qua composition root).
- Port mới hoặc đổi: `MemberProjectOwners` (Tracking, mới); `TrackingRepository.insertProject` / `reactivateProject` nhận `addedBy`; `InspectProject.run(url, scope)`, `AddProject.run(input, adder)`; `TranslatorApiDeps.inspectProject(url, scope)`, `addProject(input, adder)` + hai hàm danh sách owner; `UserAccessRepository.addProjectGrant` (Identity).
- Migration: `0036-tracked-project-added-by.sql`.
- ADR: **ADR-0055 (Proposed)** `docs/architecture/adr/0055-member-add-board-allowed-owners.md`; ADR-0053 thêm mục "Bổ sung 118" (draft, trỏ ADR-0055).

## UI (nếu có)
Không canvas (GATE 1, Câu 11): không màn mới cho translator, chỉ mở lối vào có sẵn cho member, thêm biến thể copy cho wizard 013b và một trang một khối trong khu Quản trị. Chỉ token có sẵn, không token mới, không primitive mới (`PageMessage`, `Notice` các biến thể `error`/`warning`, `Button`, `IconPlus`, `IconList` đều đã có). Implementer chụp ảnh tự kiểm (sáng/tối, rộng/hẹp ≤ 899px).

**Admin giữ nguyên 013b (không đổi chữ nào, không đổi hành vi):** mọi chuỗi trong "UI đã chốt" của 013b (câu dẫn trang, bốn bước, bảng lỗi `wizard-project-error`, `wizard-add-error`, câu meta bước Xác nhận), placeholder `https://{ghHost}/orgs/<org>/projects/<số>`, `/onboarding` (4 bước, khối "Cách khác"), điều kiện hiện `backlog-add-project` và `project-switch-add` của admin, điều hướng sau khi thêm. Admin không bao giờ thấy `wizard-member-owners`, `wizard-confirm-visibility-note`, `translator-no-board-add`. Admin không nhận hai mã mới (phạm vi `all` bỏ qua kiểm owner, D-2), nên hai mã mới chỉ có một bộ copy.

**Quy tắc chọn biến thể:** như 117: `copyRoleOf(useIsAdmin())` (không fetch); `true` → admin, `false` hoặc chưa biết phiên → member. Copy member không có lệnh vận hành (`gh …`, `pnpm …`), không `GH_HOST`, không `config.json`, không "xem log của app", không đoạn `code` (không dấu huyền) trong câu lỗi. Gợi ý hình dạng code (implementer chọn tên): `inspectErrorCopy(error, ctx, role)` với `ctx` thêm `owners: readonly string[] | null` (null = chưa tải/lỗi tải), `addErrorCopy(error, role)`, `ownersText(owners) = owners.join(", ")` (liệt kê đủ, không rút gọn: tối đa 50 owner).

### UI-1. Danh sách owner ở web và điều kiện lối vào
- Một query dùng chung (implementer đặt khoá, vd. `["translator", "member-owners"]`) đọc `GET /api/projects/member-owners`; bật cho mọi người có translator (route `read`, không `adminOnly`, 031 AC-10 vẫn đúng). Làm mới khi nhận tín hiệu đẩy của `PUT /api/projects/member-owners` (chủ đề theo bảng 052), nên lối vào hiện/ẩn không cần tải lại trang.
- Hàm thuần `canMemberAddProject` (AC-14): `owners` chưa tải hoặc lỗi tải → `false`; `[]` → `false`; ≥ 1 → `true`.

| Người xem | `backlog-add-project` | `project-switch-add` | `translator-no-board-add` |
|---|---|---|---|
| admin | như 013b (không chờ query) | như 048 (không chờ query) | không có (admin không thấy `translator-no-board`) |
| member, query đang tải / lỗi | không | không | không |
| member, `owners = []` | không | không | không |
| member, `owners` ≥ 1 | có | có | có (khi màn chưa có board hiện) |

- Đổi giữa chừng (tín hiệu đẩy): admin xoá hết owner → ba lối vào mất ngay; member đang ở wizard thì ở lại, server từ chối khi bấm (AC-4, `wizard-add-error` `owner_not_allowed`).
- Ba lối vào cùng đích `/projects/new` (search rỗng). Ô sidebar của member không đổi (luôn `/projects`). Inbox không thêm lối vào.

### UI-2. Ba lối vào của member
1. **`backlog-add-project`** (đầu board `/backlog`): cùng phần tử, nhãn "Thêm project", `IconPlus`, màu `--ai`, cùng vị trí với admin; chỉ đổi điều kiện `isAdmin` → `isAdmin || canMemberAddProject(owners)`. Vẫn không render khi project-not-found / loading / error (như 013b). Member 0 board thấy `translator-no-board` thay cả trang Backlog (header không render), nên lối vào ở đó là `translator-no-board-add`.
2. **`project-switch-add`** (topbar `/projects`, `TopbarActions`): như admin, đổi điều kiện như trên. Member 0 board ở `/projects` thấy cả nút topbar và link trong `translator-no-board` (chấp nhận trùng: topbar là thao tác của trang, link là lời mời trong thông báo; GATE 2 điểm 4).
3. **`translator-no-board-add`** trong `NoBoardMessage` (`translator-no-board`, dùng ở `/`, `/backlog`, `/projects`). Component nhận `owners` (hoặc tự đọc query), chỉ thêm phần mới khi `canMemberAddProject(owners)`; không thì giữ đúng như hôm nay (031 AC-16):
   - `h1` "Chưa có board nào" (giữ).
   - `p.t-body` (giữ từng chữ): "Tài khoản của bạn chưa được cấp board nào trong Issue Translator. Liên hệ admin để được cấp quyền xem."
   - **Mới** `p.t-body` (ngay sau câu trên): "Hoặc tự thêm board của {ownersText}: admin đã cho phép member thêm board của các owner này. Board bạn thêm chỉ bạn và admin xem được."
   - `PageMessageMuted` (giữ): "Khi admin cấp board, issue sẽ tự hiện ở đây."
   - **Mới** slot `action` của `PageMessage`: `<Link to="/projects/new" search={{}} data-testid="translator-no-board-add">` `IconPlus` + "Thêm project"; dáng như `backlog-add-project` (inline-flex, gap `--space-2`, cao `--control-h`, chữ `--ai` 13px/500, hover nền `--ai-soft`, viền focus mặc định).

### UI-3. Guard `/projects/new` và trạng thái tải
- `beforeLoad`: `requireTranslator` trước (030 AC-16 giữ: member không có translator → `no-access-page` của tool). Rồi: admin → vào (như cũ); member → `fetchQuery` danh sách owner: `[]` → `NoAccessPage adminOnly` (`data-reason="admin"`, như hôm nay, 031 AC-15); ≥ 1 → vào; lỗi đọc → vào (server vẫn chặn bằng `owner_not_allowed`). Hàm thuần quyết định guard ở AC-14.
- Đang đọc danh sách trong guard: không vẽ gì riêng (router giữ màn cũ như các guard đọc onboarding hôm nay). Trang member không gọi `GET /api/status`, `GET /api/onboarding`, `POST /api/status/checks` (đã đúng nhờ `useEnvCheck`; xem "Không tự kiểm được" về `invalidateQueries`).
- `/onboarding` không đổi: chỉ admin.

### UI-4. Wizard `/projects/new` của member (luồng `add`, 3 bước, cùng component, cùng testid 013b)
**Trang** (`add-project-page`, topbar "Thêm project"): câu dẫn member = câu admin + một câu:
- admin (giữ): "Dán URL project Projects v2 để theo dõi thêm một board. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ."
- member: "Dán URL project Projects v2 để theo dõi thêm một board. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ. Board bạn thêm chỉ bạn và admin xem được."

**Bước Project** (`wizard-step-project`): h2, nhãn, nút, gợi ý `wizard-project-hint`, câu `role="status"` như admin. Khác:
- Placeholder member: "https://<máy chủ GitHub>/orgs/<org>/projects/<số>" (member không gọi `/api/status` nên không biết `ghHost`; hôm nay placeholder rơi về chữ `GH_HOST`).
- **Mới** `p.t-meta` `id="wizard-member-owners"` `data-testid="wizard-member-owners"` `data-state="loading|error|empty|ok"`, ngay sau `wizard-project-hint`; ô URL `aria-describedby` = `wizard-project-hint wizard-member-owners` khi chưa có lỗi (có lỗi: `wizard-project-error` như cũ). Chữ `--ink-muted`, owner viết thường (không `code`, không đậm):
  - `ok`: "Admin cho phép member thêm board của: {ownersText}. Board bạn thêm chỉ bạn và admin xem được."
  - `empty`: "Admin chưa cho phép member thêm board nào. Bấm Kiểm tra sẽ báo lỗi; nhờ admin nếu cần thêm board."
  - `loading`: "Đang tải danh sách owner được phép…"
  - `error`: "Chưa tải được danh sách owner được phép. App vẫn kiểm owner khi bạn bấm Kiểm tra."
- Không đổi luồng bước, nút `wizard-next` chỉ hiện khi có tóm tắt.

**Bước Cột đã đóng:** không đổi chữ nào (không nhắc lệnh hay file).

**Bước Xác nhận** (`wizard-step-confirm`): `dl wizard-confirm`, `wizard-confirm-baseline-note`, câu "Sau khi thêm, app quét board ngay; danh sách ở Backlog hiện ra sau vài giây." như admin. Khác:
- **Mới** `p.t-body` `data-testid="wizard-confirm-visibility-note"` ngay sau `wizard-confirm-baseline-note`: "Board mới chỉ bạn và admin xem được; admin cấp cho người khác nếu cần."
- Câu meta cuối, member: "Cột đã đóng chưa sửa được trong app. Muốn đổi sau này, nhờ admin." (admin giữ: "… khai báo project trong `config.json`.")
- `wizard-add` "Thêm project" / "Đang thêm…"; thành công: invalidate như 013b, điều hướng `/backlog?project=<seq>` (board đã được cấp cho member trong cùng transaction nên Backlog mở được ngay, hiện `backlog-not-scanned`).

### UI-5. Copy `wizard-project-error` (bước Project)
Dáng như 013b: `Notice variant="error" role="alert"`, tiêu đề + gợi ý (`RichText`, member không có dấu huyền), `data-error-code`, `data-reason` khi `github_failed`; link `wizard-project-error-link` "Mở Backlog của project này" chỉ khi `already_tracked`.

**Hai mã mới (một bộ copy cho mọi vai trò):**

| `data-error-code` | Tiêu đề | Gợi ý |
|---|---|---|
| `owner_not_allowed` | "Board này không thuộc owner admin cho phép." | `owners` ≥ 1: "Bạn chỉ thêm được board của: {ownersText}. Muốn thêm board của owner khác, nhờ admin thêm owner đó vào danh sách cho phép." · `owners = []`: "Admin chưa cho phép member thêm board nào. Nhờ admin nếu cần thêm board này." · chưa tải/lỗi: "Nhờ admin thêm owner của board này vào danh sách cho phép." |
| `tracked_not_granted` | "Board này đã được theo dõi trong app." | "Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn." (không `#seq`, không tên board, không link) |

**Biến thể member của mã cũ** (admin: bảng 013b, không đổi):

| `data-error-code` | Tiêu đề (member) | Gợi ý (member) |
|---|---|---|
| `invalid_url` | "Không đọc được URL." (như admin) | "Dán URL đầy đủ của project, dạng https://<máy chủ GitHub>/orgs/<org>/projects/<số>." (admin chèn host, member rơi về chữ `GH_HOST` khi URL không đọc được) |
| `wrong_host` | "URL không thuộc máy chủ GitHub app đang theo dõi." (bỏ `({host})`: host đọc từ URL là host sai) | "App chỉ theo dõi board trên máy chủ GitHub đã cấu hình cho app. Kiểm tra lại tên máy chủ trong URL." |
| `not_project_url` | như admin | như admin (chỉ mẫu URL, không lệnh; giữ dấu huyền của mẫu URL như admin) |
| `already_tracked` | như admin: "Project này đã được theo dõi (#{seq})." | `source = config`: "Project do admin khai báo trong cấu hình của app." · `source = app`: "Project đã được thêm trong app." (như admin) · link `wizard-project-error-link` như admin (GATE 2 điểm 2) |
| `project_not_found` | "Không tìm thấy project." (như admin) | "Project không tồn tại, hoặc tài khoản GitHub của app không có quyền xem project này. Kiểm tra số project trong URL; nếu đúng, báo admin." |
| `github_failed` | "App không đọc được project từ GitHub." | `githubReasonHintMember(reason)` (bảng UI-4 của 117); `projects_v2_unsupported`: "Máy chủ GitHub của app không hỗ trợ Projects v2. Báo admin." |
| `unknown` | "Không kiểm được project." (như admin) | `MEMBER_UNKNOWN_HINT`: "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." |

AC-6: `not_authenticated` → "GitHub CLI trên máy chạy app chưa đăng nhập. Báo admin." (chứa "báo admin" không phân biệt hoa thường; không "gh auth login", "pnpm", "GH_HOST"); `project_not_found` member không chứa "`gh`".

### UI-6. Copy `wizard-add-error` (bước Xác nhận)
Dáng như 013b (`Notice variant="error" role="alert"`, `data-error-code`, link Backlog chỉ khi `already_tracked`).

| `data-error-code` | Tiêu đề | Gợi ý |
|---|---|---|
| `owner_not_allowed` (mới, mọi vai trò) | "Không thêm được project." | "Owner của board không còn trong danh sách admin cho phép (danh sách vừa đổi sau lúc kiểm). Nhờ admin thêm lại owner nếu cần." |
| `tracked_not_granted` (mới, mọi vai trò) | "Không thêm được project." | "Board vừa được người khác thêm vào app và bạn chưa được cấp quyền xem. Nhờ admin cấp quyền xem board này cho bạn." |
| `unknown` (member) | "Không thêm được project." | "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." |
| `already_tracked`, `invalid_url`, `wrong_host`, `not_project_url`, `closed_without_field` | như 013b, cả hai vai trò | như 013b (không nhắc lệnh hay file) |

### UI-7. Khu Quản trị: trang `/admin/projects`
- **Nav:** mục mới thứ tư của nhóm Quản trị, sau "Cài đặt AI": `{ label: "Project", icon: IconList, to: "/admin/projects", testId: "nav-admin-projects", activeOn: ["/admin/projects"] }`. Route `/admin/projects` `beforeLoad: requireAdmin` như ba trang kia: member → `no-access-page` (URL giữ). **Chạm e2e đã khoá 068 AC-1** (GATE 2 điểm 1).
- **Trang:** `PageLayout data-testid="admin-projects-page"`, topbar `TopbarTitle` "Project". Thân như Cài đặt AI (cột dọc, gap như `AiSettingsPage.module.css`): câu dẫn `muted t-meta` "Board Projects v2 mà Issue Translator theo dõi. Hiện trang này chỉ có cài đặt cho phép member tự thêm board." (120a thêm danh sách board dưới khối này và sửa câu dẫn). Rồi một khối.
- **Khối** `section data-testid="member-owners" data-state="loading|error|empty|set" aria-labelledby=<h2>`: thẻ viền như `AiSettingsBlock` (`--border`, `--radius-lg`, padding `--space-4`, gap `--space-3`); query riêng (UI-1), tải/lỗi chỉ trong khối.
  - `h2.t-title-section`: "Owner member được thêm board"
  - Câu dẫn `muted t-meta`: "Member có quyền Issue Translator tự thêm được board Projects v2 của các owner (org hoặc user GitHub) trong danh sách này, không cần admin duyệt. Board member thêm chỉ người thêm và admin xem được; muốn cho người khác xem, cấp ở trang Thành viên."
  - Rủi ro: `Notice variant="warning" role="note" flush testId="member-owners-risk"`, tiêu đề "Member thêm được mọi board của owner trong danh sách", thân: "App không kiểm quyền của member trên GitHub: member thêm được cả board mà họ không có quyền xem trên GitHub. App đọc board và issue bằng tài khoản GitHub CLI (gh) của máy chạy app, và mỗi board thêm vào làm chu kỳ quét dài thêm. Chỉ thêm owner mà mọi member đều được phép đọc."
  - Trạng thái trống (`data-state="empty"`, danh sách **đã lưu** rỗng): `p.t-meta` `data-testid="member-owners-empty"`: "Danh sách đang trống: member chưa tự thêm được board nào, chỉ admin thêm board." (đứng trước form; mất khi đã lưu ≥ 1 owner).
  - Form `noValidate`, tối đa 560px:
    - `label.t-label` (for textarea): "Owner được phép, mỗi dòng một owner"
    - `textarea data-testid="member-owners-input"` `rows=6`, `spellCheck=false`, `autoComplete="off"`, chữ `--font-mono`; dáng textarea của worklog (`InstructionBlock.module.css`: viền `--border-strong`, nền `--bg`, `--radius-md`, padding `--space-2` `--space-3`, `resize: vertical`), `aria-invalid="true"` khi lỗi `invalid_owner`/`too_many` (viền `--status-failed`), `aria-describedby` = id gợi ý (+ id lỗi khi có). Điền sẵn danh sách đã lưu nối `\n` khi tải xong và sau mỗi lần lưu thành công (giá trị server đã chuẩn hoá: "Fake", "acme", "fake " → hai dòng "Fake", "acme"). Dữ liệu server đổi (tab khác lưu, tín hiệu đẩy) khi ô chưa sửa → cập nhật ô; ô đã sửa → giữ chữ đang gõ (ghi sau thắng như màn Thành viên).
    - Gợi ý `p.t-meta` muted: "Login GitHub của org hoặc user, là phần sau /orgs/ hoặc /users/ trong URL project. Không phân biệt hoa thường; dòng trống và dòng trùng được bỏ. Tối đa 50 owner. Xoá hết rồi lưu để tắt."
    - Lỗi `p.t-meta` `role="alert"` `data-testid="member-owners-error"` `data-error-code="invalid_owner|too_many|unknown"` (+ `data-index` khi `invalid_owner`), chữ `--status-failed`, dưới gợi ý; giữ tới lần lưu kế tiếp hoặc tới khi sửa ô.
    - `member-owners-save`: `Button variant="primary" type="submit"` "Lưu danh sách" / "Đang lưu…" (`disabled` + `aria-busy="true"` khi đang gửi; ô cũng `disabled`). Luôn bấm được khi rảnh (kể cả chưa sửa).
    - Đã lưu: `p.t-meta role="status"` `data-testid="member-owners-saved"`, muted, cạnh nút: ≥ 1 owner "Đã lưu. Member tự thêm được board của {n} owner." · 0 owner "Đã lưu. Member không tự thêm được board nào." Mất khi sửa ô.
  - Gửi: `PUT /api/projects/member-owners { owners: text.split(/\r?\n/) }`, **gửi mọi dòng như đã gõ** (kể cả dòng trống; server trim, bỏ rỗng), để `index` của lỗi trỏ đúng dòng (GATE 2 điểm 3).
  - Copy lỗi lưu:
    | `data-error-code` | Câu |
    |---|---|
    | `invalid_owner` | "Dòng {index + 1} (“{dòng đó đã trim}”) không phải login GitHub hợp lệ: chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới, bắt đầu bằng chữ hoặc số, tối đa 100 ký tự." |
    | `too_many` | "Danh sách quá 50 owner. Bớt owner rồi lưu lại." |
    | `unknown` (mạng, `invalid_input`, 5xx, phản hồi lạ) | "Không lưu được danh sách owner, hãy thử lại." |
    Lỗi lưu không đổi danh sách đã lưu (AC-5), ô giữ chữ đang gõ. 401/403 để `session-expiry` lo như mọi trang.
  - Đang tải (`data-state="loading"`): `p.t-meta role="status" aria-busy="true"` `data-testid="member-owners-loading"`: "Đang tải danh sách owner…". Lúc này khối chỉ có h2, câu dẫn và dòng tải (chưa có Notice rủi ro, câu trống, form).
  - Lỗi tải (`data-state="error"`), như trên chỉ thêm Notice: `Notice variant="error" role="alert" flush testId="member-owners-load-error"` tiêu đề "Không tải được danh sách owner", thân "Kiểm tra app còn chạy rồi thử lại." (`commonCopy.loadErrorBody`), `actions`: `Button data-testid="member-owners-retry"` "Thử lại".
- Hẹp (≤ 899px): như khối Cài đặt AI (padding `--space-4`), textarea rộng 100%, nút xuống dòng dưới textarea. Tối: chỉ token.

### data-testid
- Mới: `translator-no-board-add`, `wizard-member-owners` (`data-state`), `wizard-confirm-visibility-note`, `nav-admin-projects`, `admin-projects-page`, `member-owners` (`data-state`), `member-owners-risk`, `member-owners-empty`, `member-owners-input`, `member-owners-save`, `member-owners-saved`, `member-owners-error` (`data-error-code`, `data-index`), `member-owners-loading`, `member-owners-load-error`, `member-owners-retry`.
- Dùng lại không đổi: mọi testid của 013b (`wizard`, `wizard-step-*`, `wizard-project-*`, `wizard-rules-*`, `wizard-confirm`, `wizard-confirm-baseline-note`, `wizard-add`, `wizard-add-error`, `wizard-back`, `wizard-next`, `wizard-cancel`, `add-project-page`), `backlog-add-project`, `project-switch-add`, `translator-no-board`, `no-access-page` (`data-reason="admin"`).

### Cần duyệt ở GATE 2
1. **Mục nav `nav-admin-projects` làm đỏ e2e đã khoá 068 AC-1** (`e2e/specs/068-ai-settings-page.spec.ts` dòng 121–124 so đúng mảng `["nav-admin-invites", "nav-admin-members", "nav-admin-ai-settings"]` trong nhóm `data-tool="admin"`). Spec ghi "không re-lock" nhưng chưa rà file này. Đề xuất: đặt "Project" cuối nhóm và **re-lock 068 AC-1** thêm `"nav-admin-projects"` vào cuối mảng (sửa comment "Mục thứ ba…" nếu cần), cần user đồng ý. Phương án không re-lock: đặt testid không bắt đầu bằng `nav-admin-` (vd. `admin-nav-projects`), lệch quy ước đặt tên và đổi testid AC-5.
2. **`already_tracked` của member, `source = config`:** đề xuất "Project do admin khai báo trong cấu hình của app." thay câu admin có `config.json` (D-7 ghi "như admin"; câu admin nhắc file member không sửa được). Bỏ điểm này thì member thấy đúng câu admin.
3. **`index` của `invalid_owner` phải là vị trí trong mảng gửi lên (trước khi bỏ dòng trống)**; web gửi mọi dòng của ô. D-1 chưa nói rõ (AC-8 không có ca dòng trống đứng trước dòng sai). Nếu server trả chỉ số sau khi bỏ dòng trống, câu "Dòng {n}" lệch; khi đó web phải tự bỏ dòng trống trước khi gửi và câu lỗi chỉ trích giá trị, không số dòng.
4. **Member 0 board ở `/projects` thấy hai lối vào** (topbar `project-switch-add` và `translator-no-board-add`). Giữ cả hai cho đơn giản; muốn một thì ẩn link trong `NoBoardMessage` khi ở `/projects`.
5. **Ngoài D-7 (đề xuất, giữ hoặc bỏ từng mục):** placeholder member không có host; biến thể member cho `invalid_url`, `wrong_host` (bỏ host trong tiêu đề); tiêu đề `github_failed` member thêm "App" (theo 117); câu meta bước Xác nhận của member ("nhờ admin" thay `config.json`); `wizard-confirm-visibility-note` thành `p.t-body` có testid (D-7 chỉ nói "một câu cạnh baseline note"); `data-state` trên `wizard-member-owners` và `member-owners`; `member-owners-risk`, `member-owners-saved`, `member-owners-loading`, `member-owners-load-error`, `member-owners-retry`; câu dẫn trang wizard của member chỉ nêu "chỉ bạn và admin xem được", danh sách owner nằm ở bước Project (một testid).
6. **Nhãn nav "Project"** (không phải "Board") cho khớp "Thêm project" và 120a "Màn project của admin"; icon `IconList` dùng lại (cùng icon Backlog).

Không tự kiểm được: (a) render thật (sáng/tối, hẹp) của link trong `translator-no-board`, textarea và Notice rủi ro; (b) `useAddProject` gọi `invalidateQueries` cho `onboardingQueryKey`/`statusQueryKey` sau khi thêm: với member các query này phải không active để không phát `GET /api/onboarding`, `GET /api/status` (AC-1 khẳng định không gọi); implementer kiểm bằng e2e AC-1, nếu lộ thì chỉ invalidate các khoá đó khi admin.

## Ngoài phạm vi
- Dán URL board **đã theo dõi** để tự cấp quyền, cờ board hạn chế (119); gỡ board, cột "Thêm bởi / Tự cấp", huy hiệu Quản trị, dọn quyền của board bỏ (120a); sửa quy tắc đóng (120b); chuông báo admin (Để sau).
- Kiểm quyền thật của member trên GHES (token của member: Để sau của epic).
- Trần số board / số lần Kiểm tra của member; chu kỳ poll riêng.
- `/onboarding` cho member; bước kiểm môi trường cho member.
- Hiển thị "Thêm bởi" ở bất cứ màn nào (120a).

## Câu hỏi mở
(Mỗi câu một mặc định + lý do. Không câu nào đổi quyết định sản phẩm đã chốt ở epic: mặc định giữ QĐ 4 + quyết định 13:29Z. **Câu 1** chọn phạm vi việc của 118 (có trang Quản trị hay không). **Câu 8** chạm rìa QĐ 4 "board mới chỉ người thêm + admin xem" trong ca theo dõi lại board đã bỏ.)
- [x] 1. **Admin nhập danh sách owner ở đâu, thuộc story nào:** **mặc định trong 118: trang mới `/admin/projects` (khu Quản trị, mục "Project") chỉ có khối danh sách owner; 120a thêm danh sách board + huy hiệu vào cùng trang.** Lý do: không có chỗ nhập thì 118 không dùng được trên máy thật; epic đặt "huy hiệu trên mục Quản trị" cho màn project của 120a nên trang thuộc khu Quản trị; khối nhỏ (một API GET/PUT có sẵn trong 118). Phương án cắt: khoá `config.json` (vd `memberProjectOwners`), không UI, admin sửa file và khởi động lại; 120a làm UI. Giảm cỡ 118 về M−.
- [x] 2. **So khớp owner:** **mặc định theo login, không phân biệt hoa thường, không phân biệt org/user; mặc định rỗng.** Lý do: login GitHub chung không gian tên cho user và org; rỗng = tính năng tắt cho tới khi admin chủ động bật (an toàn khi nâng cấp).
- [x] 3. **Lối vào khi danh sách rỗng:** **mặc định ẩn mọi lối vào với member, `/projects/new` vẫn là trang chỉ admin với member.** Lý do: member không thêm được gì thì nút chỉ dẫn tới lỗi; giữ xanh 031 AC-11, AC-13, AC-15, AC-16 (không re-lock). Phương án khác: luôn hiện + Notice "admin chưa cho phép" (re-lock 031 dòng 192, 219, 259–266).
- [x] 4. **Board đã theo dõi nhưng member chưa được cấp:** **mặc định `409 tracked_not_granted` không `seq`/`source`, copy "nhờ admin cấp quyền xem"; 119 đổi thành tự cấp.** Lý do: QĐ 5 chủ ý cho member dán URL board đã theo dõi; chỉ trả cho owner được phép (owner không được phép trả `owner_not_allowed` trước). Phương án khác: trả như `project_not_found` (giấu hẳn), nhưng 119 sẽ phải đổi lại.
- [x] 5. **Member có thấy danh sách owner không:** **mặc định có** (`GET /api/projects/member-owners` cho mọi người có translator; wizard và màn chưa có board nêu owner). Lý do: member cần biết dán board nào được; tên org trên GHES nội bộ không bí mật với đồng nghiệp trên LAN. Phương án khác: chỉ trả `canAdd: boolean`.
- [x] 6. **Mức route của kiểm/thêm project:** **mặc định `scoped` qua `scopedRoute`, "phạm vi" gồm phạm vi board (cho `already_tracked`) và danh sách owner (cho board mới); không thêm mức route mới.** Lý do: ADR-0053 QĐ 6 đã dự kiến 118 dùng `scoped`; mức mới phải sửa mọi `switch` theo `ApiAccess`.
- [x] 7. **Ghi "Thêm bởi" cho cả admin:** **mặc định có** (mọi lần thêm từ UI). Lý do: 120a hiện cột cho mọi board thêm từ UI; board `config` để trống là đủ phân biệt; không tốn thêm.
- [x] 8. **Member theo dõi lại board đã bỏ:** **mặc định cho phép, quyền cũ của người khác (nếu còn) có hiệu lực lại; ghi rủi ro.** Lý do: chỉ xảy ra với board từng bị bỏ khỏi `config.json` (chưa có gỡ board trên UI), hành vi giống admin theo dõi lại hôm nay; 120a (gỡ board) dọn quyền. Phương án khác: xoá quyền project đó của mọi member khác khi member theo dõi lại (thêm một handler Identity), hoặc không cho member theo dõi lại (trả `tracked_not_granted`).
- [x] 9. **Cấp board cho người thêm:** **mặc định event `ProjectAdded` + handler lắp ở composition root gọi `GrantProjectToAdder` (cùng transaction); member đã mất quyền tool thì board vẫn được thêm, không cấp gì.** Lý do: Identity không import `tools/`; cùng transaction nên không có board "mồ côi" do lỗi giữa hai bước; ca mất quyền tool giữa chừng hiếm, admin vẫn xem được board. Phương án khác: ném để huỷ cả việc thêm.
- [x] 10. **Wizard của member:** **mặc định luồng `add` 3 bước như admin đã có project, copy biến thể member (như 117), thêm câu "chỉ bạn và admin xem được" ở bước Xác nhận.** Lý do: epic "bỏ bước kiểm môi trường cho member"; `useEnvCheck` đã không gọi API admin cho member.
- [x] 11. **Bước design:** **mặc định đặc tả bằng chữ, không canvas** (như 013b, 117). Lý do: wizard có sẵn, chỉ thêm lối vào và copy; trang Quản trị một khối theo mẫu Cài đặt AI.
- [x] 12. **Trần:** **mặc định không trần** số board member thêm hay số lần Kiểm tra. Lý do: epic mục 10 dòng 4 (theo dõi khi dùng thật); chỉ owner được phép mới gọi `gh`.

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, kiểm chứng bằng test nêu kèm. Lượt 1: bước 1–6; lượt 2: bước 7–9.)
1. **Domain Tracking.** `member-project-owners.ts` (`normalizeMemberProjectOwners`, `isOwnerAllowed`); `TrackedProject.addedBy`. Kiểm: AC-8 (phần domain).
2. **Lưu trữ.** Migration `0036`; `SqliteTrackingRepository`: đọc/ghi `addedBy` (`insertProject`, `reactivateProject`, `SyncConfiguredProjects` truyền `null`); port + adapter `MemberProjectOwners` trên `SettingStore`; use case `SetMemberProjectOwners` + dòng log. Kiểm: AC-8, phần migration/sync của AC-10.
3. **Application Tracking.** `InspectProject.run(url, scope)`, `AddProject.run(input, adder)` theo D-2; event `ProjectAdded` (kiểu + hợp `DomainEvent`); `projects-line.ts` (D-6). Kiểm: AC-9, AC-10, AC-13.
4. **Identity.** `UserAccessRepository.addProjectGrant` (SQLite), `GrantProjectToAdder`. Kiểm: phần port của AC-11.
5. **Composition root.** Nhánh thật và fake: dựng `MemberProjectOwners`, truyền vào hai use case; `subscribe("ProjectAdded", …)`; `Deps.inspectProject(url, scope)`, `addProject(input, adder)` (nhánh thật giữ log + `wake()`); deps danh sách owner. Kiểm: AC-11 (wiring, rollback), typecheck.
6. **HTTP.** `scopedRoute` cho inspect/add (người thêm = `requesterOf(c).userId`), ánh xạ D-5; `GET|PUT /api/projects/member-owners`; bảng route ở `api-route.test.ts`; tín hiệu đẩy. Kiểm: AC-12.
7. **Web translator.** Query danh sách owner (`features/add-project` hoặc `shared/`); guard `/projects/new` (thay `requireTranslatorAdmin` bằng guard có nhánh member); lối vào `backlog-add-project`, `project-switch-add`, `translator-no-board-add`; copy member của wizard (`add-project-error.ts` nhận vai trò, hai mã mới), `wizard-member-owners`, câu ở bước Xác nhận. Kiểm: AC-14, e2e AC-1…AC-4, AC-6.
8. **Web Quản trị.** Mục nav "Project", route `/admin/projects`, khối danh sách owner (API `GET|PUT`). Kiểm: e2e AC-5; chạy toàn bộ e2e đã khoá (AC-7).
9. **Docs.** ADR-0055 → ghi nhận khi triển khai (trạng thái do user/orchestrator chốt); ADR-0053 "Bổ sung 118"; `tracking.md`, `identity-access.md`, `context-map.md`, UL bỏ chữ "draft 118"; hướng dẫn tool translator (dòng `/onboarding`, thêm `/projects/new` và `/admin/projects`, bảng kiểm Quyền); `docs/operations/README.md` (dòng log mới); `apps/app/src/CLAUDE.md` (route `scoped` hiện có); `apps/app/web/CLAUDE.md` mục 061 (Thêm project không còn chỉ admin khi có owner); bảng kiểm Windows dưới đây vào `docs/spikes/diagnose.md` nếu orchestrator muốn.

### Bảng kiểm Windows (thủ công, không chặn merge)
1. Admin khai một owner thật trên `/admin/projects`; log `[projects] MEMBER_OWNERS count=1`.
2. Member (máy LAN) thấy "Thêm project" ở Backlog, dán URL board thật của owner đó → thấy tên board, field; thêm → `[projects] ADD project=<n> reactivated=0 by=<id>` rồi `[poll] BASELINE project=<n> …` ngay sau.
3. Member khác và admin: chỉ admin thấy board mới; màn Thành viên của admin hiện board trong quyền của người thêm.
4. Dán board của owner khác → báo owner chưa được phép, log `INSPECT OWNER_NOT_ALLOWED`, không lời gọi `gh` (không dòng `INSPECT OK/FAIL`).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 14 AC (6 e2e mới, 1 khoá bằng e2e đã có + một test admin, 7 unit/integration), Cần UI có (đề xuất không canvas, Câu 11). ADR-0055 Proposed (danh sách owner trong `SettingStore` của Tracking, `TrackedProject.addedBy` migration 0036, event `ProjectAdded` → `GrantProjectToAdder` của Identity qua composition root, inspect/add thành `scoped`); ADR-0053 thêm "Bổ sung 118" (draft); draft UL, `tracking.md`, `identity-access.md`, `context-map.md`. Cỡ M (cận trên), hai lượt implementer. **Không re-lock** theo mặc định Câu 3 (danh sách rỗng sau reset; 031 AC-11, AC-13, AC-15, AC-16 giữ xanh). 12 câu hỏi mở; Câu 1 (trang Quản trị trong 118 hay `config.json`) quyết định phạm vi; Câu 8 chạm rìa QĐ 4 (theo dõi lại board đã bỏ). Rủi ro: mục 10 dòng 1 của epic hiện hành; `gh` của admin chạy cho member ở bước Kiểm tra; màn Thành viên "ghi sau thắng" có thể bỏ quyền tự cấp |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ) câu 1–12 theo mặc định analyst (trang `/admin/projects` trong 118; owner so theo login không phân biệt hoa thường, rỗng = tắt; ẩn lối vào khi rỗng nên không re-lock; `409 tracked_not_granted` tới 119; route `scoped`; "Thêm bởi" cho cả admin; theo dõi lại board đã bỏ làm sống quyền cũ; cấp quyền qua event cùng transaction; design bằng chữ; không trần). Không câu nào đổi quyết định epic. Rủi ro ghi để user xem: màn Thành viên ghi sau thắng có thể xoá quyền tự cấp; Kiểm tra của member gọi `gh` của admin không trần. Giữ một story cỡ M, hai lượt implementer. Spec approved. |
| 2 Design | 2026-12-16 | designer: đặc tả bằng chữ, không canvas (Câu 11). Mục UI-1…UI-7: query danh sách owner + `canMemberAddProject`; ba lối vào member (`backlog-add-project`, `project-switch-add`, `translator-no-board-add` trong slot `action` của `NoBoardMessage`, câu 031 giữ từng chữ) chỉ khi danh sách đã tải và ≥ 1 owner; guard `/projects/new`; wizard member (câu dẫn + "chỉ bạn và admin xem được", `wizard-member-owners` ở bước Project, `wizard-confirm-visibility-note`, câu meta "nhờ admin"); copy `owner_not_allowed`, `tracked_not_granted` (inspect + add) và biến thể member của `invalid_url`, `wrong_host`, `already_tracked` (config), `project_not_found`, `github_failed`, `unknown`; trang `/admin/projects` một khối (textarea mỗi dòng một owner, trống, rủi ro, lưu, lỗi theo dòng, tải/lỗi tải). Copy và hành vi admin của 013b giữ nguyên. Không token mới, không primitive mới. GATE 2: `nav-admin-projects` làm đỏ e2e đã khoá 068 AC-1 (đề xuất re-lock thêm vào cuối mảng); `index` của `invalid_owner` phải theo mảng gửi lên; `already_tracked` config của member; hai lối vào trùng ở `/projects` khi 0 board |
| GATE 2 | 2026-12-16 | orchestrator tự duyệt (uỷ quyền) điểm 2–5 của designer: `already_tracked` của member khi board khai trong config dùng câu "Project do admin khai báo trong cấu hình của app."; `index` của `invalid_owner` tính cả dòng trống; member chưa có board ở `/projects` thấy cả hai lối vào; giữ các testid/thuộc tính phụ, tiêu đề `github_failed` member có "App", nhãn nav "Project". Điểm 1 (mục nav `nav-admin-projects` làm đỏ `e2e/specs/068-ai-settings-page.spec.ts:121–124`, ngoài mục 9): **chờ user**; 120a cũng cần mục nav này nên không tránh được. Implementer: với member, sau khi thêm board không làm phát `GET /api/onboarding`/`/api/status` (chỉ invalidate các khoá đó khi là admin). |
| 3 Khoá hành vi | 2026-12-16 | e2e-writer: `e2e/specs/118-member-add-board.spec.ts`, 7 test: AC-1…AC-6 + test admin của AC-7 (admin thêm board owner `other` khi danh sách rỗng, xác nhận trước `GET /api/projects/member-owners` = `{ owners: [] }`). Copy và testid lấy đúng UI-2…UI-7; AC-5 thêm ca GATE 2 điểm 3 (`fake`, dòng trống, `bad owner` → `data-index="2"`, "Dòng 3"). Không thêm harness: "Đặt owner" là `PUT /api/projects/member-owners` bằng phiên admin (`page.request`), `reset` xoá bảng `setting` nên danh sách rỗng. Cho implementer: khẳng định "không có lối vào" (AC-4) chờ phản hồi `GET /api/projects/member-owners` của trang rồi mới đếm, nên mỗi lần tải `/backlog`, `/projects` của member phải gọi route này; AC-1 nghe cả context member: không request tới `/api/status`, `/api/status/checks`, `/api/onboarding`, không phản hồi 403 nào (kể cả sau khi thêm board). Chưa chạy (cloud không có trình duyệt Playwright); `tsc` sạch (trừ lỗi có sẵn ở `024`). Re-lock: không sửa e2e đã khoá; bản sửa đề xuất 068 AC-1 (thêm `"nav-admin-projects"` cuối mảng) để ở file patch, chờ user duyệt (GATE 2 điểm 1). Không thấy chỗ khác cần re-lock. |
| Re-lock 068 | 2026-12-16 | user duyệt ("Cho sửa dòng 068", 13:47Z): `e2e/specs/068-ai-settings-page.spec.ts` dòng 125 thêm `"nav-admin-projects"` vào cuối mảng `nav-admin-*`; ý test giữ nguyên. Orchestrator `pnpm e2e:lock`. |
| 4–5 Implement + verify | 2026-12-16 | implementer 2 lượt, 9 commit: backend `2bf8a24` domain owner + `AddedBy`, `806e842` migration 0036 + setting `tracking.memberProjectOwners`, `01573c0` inspect/add theo phạm vi + `ProjectAdded`, `1dde694` `GrantProjectToAdder`, `590b5c6` `wireProjectAddedGrant`, `dd45541` route `scoped` + `GET|PUT /api/projects/member-owners`; web `662025c` lối vào member + guard + wizard, `1d7d877` `/admin/projects` + `nav-admin-projects`; `b81f2cc` docs, ADR-0055 Accepted. typecheck, 6933 unit, lock check xanh; CI `b81f2cc` xanh (cả e2e 118, 068, 031, 013b). |
| 6 Review + 7 Đóng | 2026-12-16 | reviewer APPROVE. Should-fix: nhánh thật chưa có test cho `wireProjectAddedGrant` → thêm test vào `composition-root.test.ts` (member thêm board qua `deps.addProject` → được cấp board; bỏ dòng lắp thì đỏ) ở `a4ac7dc`, cùng 2 nit docs (`identity-access.md` trang `/projects/new`, UL "Không event"). Nit để lại: hai route `/api/projects/member-owners` không đặt `maxBodyBytes`. |
