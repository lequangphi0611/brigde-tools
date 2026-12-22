# 119 — Member tự cấp quyền xem board đã theo dõi + board hạn chế

- Trạng thái: done
- Tool: translator (+ nền tảng: Identity & Access ghi quyền cho member tự cấp; khu Quản trị: cột "Tự cấp", cờ hạn chế, huy hiệu trên trang `/admin/projects` có sẵn)
- Context: **Tracking** (cờ `TrackedProject.restricted`, quyết định thuần tự cấp, use case `SelfGrantProject`, nhánh mới của `InspectProject` / `AddProject`, lịch sử tự cấp, event `ProjectSelfGranted`, read model màn project thêm loại mục `self_granted` + cờ hạn chế, use case `SetProjectRestricted`); **Identity & Access** (dùng lại `GrantProjectToAdder` qua handler lắp ở composition root); HTTP translator (1 route `scoped` mới, 1 route `write` mới, 1 mã 409 mới ở inspect/add); web translator (wizard `/projects/new`: khối tự cấp ở bước Project, nhánh đua ở bước Xác nhận); web khu Quản trị (`/admin/projects`: danh sách "Tự cấp" trong hàng board, công tắc "Hạn chế", câu huy hiệu theo loại mục)
- Cần UI: **có** (một khối mới trong wizard có sẵn, thêm nội dung vào hàng board và một công tắc trên `/admin/projects`, câu trình đọc màn hình của huy hiệu). Mục UI để trống chờ bước design (Câu hỏi 9: đề xuất đặc tả bằng chữ, không canvas, như 118/120a)

> **Nguồn:** dòng 119 của `docs/product/roadmap.md` (dòng 253: "Dán URL board đã theo dõi: tự cấp quyền xem chỉ khi member có quyền trên GHES + báo admin trên màn project; cờ 'board hạn chế' do admin đặt", Tracking + Identity & Access, UI có, cỡ S–M, phụ thuộc 120a, 118); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 5 (dán URL board đã theo dõi mà chưa được cấp → tự cấp + báo admin; cờ board hạn chế do admin đặt chặn tự cấp, làm cùng đợt), dòng "Trả lời mục 13" câu 1 (chỉ khi member có quyền GHES; lùi: danh sách org/owner do admin cho phép) và câu 3 (báo admin qua **màn project** — cột "Thêm bởi / Tự cấp" + thời điểm — + **huy hiệu trên mục Quản trị**; chuông để sau), dòng "Bỏ hai spike" 13:29Z (118 và 119 dùng ngay danh sách owner, rủi ro mục 10 dòng 1 thành hiện hành), dòng cuối (thứ tự 120a → 119 → 120b); mục 3 mục tiêu 3; mục 6 M4 dòng 119 và "Xong khi"; mục 7 "Không nên cắt" (kiểm quyền ở 118/119 và cờ board hạn chế); mục 8 ADR D; mục 9 (không có dòng 119); mục 10 dòng 1; mục 11 (thuật ngữ "Board hạn chế", "Tự cấp quyền xem"); mục 12 câu 5. Quyết định của user được orchestrator nhắc (2026-12-16): điều kiện "chỉ khi member có quyền trên GHES" = **cùng cách kiểm của 118** (owner của board nằm trong danh sách owner admin cho phép, ADR-0055); báo admin qua màn project + huy hiệu của 120a, không vào chuông.
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `2651627`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve (toàn bộ), roadmap dòng 238–259; spec 118 (toàn bộ: D-1…D-7, AC, UI-1…UI-7, Câu hỏi, Workflow log), spec 120a (Hiện trạng, Phản biện, D-1…D-10, Re-lock, Tác động domain, UI-1…UI-6, Câu hỏi, Workflow log); ADR-0053 (mục lục, Bổ sung 118, 120a), ADR-0055 (toàn bộ), ADR-0056 (Bối cảnh, Lựa chọn 7, QĐ 6, Để mở); `docs/domain/ubiquitous-language.md` (dòng 37, 59–76), `docs/domain/context-map.md` (dòng 37–38), `bounded-contexts/tracking.md` (dòng 1–25, 52–86), `identity-access.md` (dòng 48–80). Code: `tools/translator/contexts/tracking/application/{inspect-project.ts, add-project.ts, sync-configured-projects.ts, tracking-repository.port.ts}`, `domain/issue.ts` (`TrackedProject`, `AddedBy`), `tools/translator/queries/project-manage.ts`, `tools/translator/http/translator-api.ts` (dòng 375–430), `tools/translator/test-harness/routes.ts` (`resetAfterStorage`), migration (cuối: `0037-project-activity-seen.sql`); web `app/admin/projects/` (danh sách file, `project-list-copy.ts:28`), `tools/translator/features/add-project/{add-project-error.ts, api.ts}`. e2e `118-member-add-board.spec.ts` (dòng 1–120, 340–470, 571–590), `120a-admin-projects-remove-board.spec.ts` (dòng 1–120, 291–426, các dòng `toEqual`/`toHaveText`), `068` (mảng `nav-admin-*`), `030` AC-19, `031`, `032` AC-13, `048`, `058` (grep `/api/projects`, testid mới).
>
> **Cập nhật 2026-12-17 (HEAD `5b2eaf3`, sau khi 120b merge):** user trả lời câu 1 (2026-12-16 23:13Z, "1 Mở sẵn"): board nguồn `config`, board có sẵn lúc nâng cấp và board admin thêm **không hạn chế**; board member thêm **hạn chế**; user cho phép re-lock `e2e/specs/118-member-add-board.spec.ts:372–384`. Đọc lại: spec 120b (D-8, UI-1, Câu 7, Re-lock), `e2e/specs/120b-edit-close-rule.spec.ts` (mọi khẳng định trên `/admin/projects`), `apps/app/web/src/app/admin/projects/{ProjectListBlock.tsx, ProjectListBlock.module.css, project-list-logic.ts}`, e2e 118 dòng 1–100, 160–180, 301–470, 541–590, e2e 120a dòng 160–180, 240–260, 291–345, 495–510, 635–680; `ls apps/app/src/shared/infrastructure/sqlite/migrations` (cuối vẫn `0037-project-activity-seen.sql`: 120b không thêm migration, 119 giữ `0038`).

## User story
- Là **member có quyền translator**, khi đồng nghiệp đã đưa một board vào app mà tôi chưa được cấp, tôi muốn dán URL board đó vào "Thêm project" và tự mở quyền xem bằng một lần bấm, để đọc issue của board ngay mà không phải nhờ admin, miễn là board thuộc owner admin cho phép và admin không đặt board đó là hạn chế.
- Là **admin**, tôi muốn thấy ai đã tự cấp board nào và lúc nào ngay trên màn project (huy hiệu khi có lượt mới), và đánh dấu một board là **hạn chế** để không ai tự cấp được, để kiểm soát board nhạy cảm mà vẫn để member tự phục vụ với các board còn lại.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Board đang theo dõi ngoài phạm vi = `tracked_not_granted`** (118): `InspectProject.run` (`inspect-project.ts:38–40`) và `AddProject.run` (`add-project.ts:67`) trả `tracked_not_granted` khi hàng đang theo dõi trùng URL không nằm trong phạm vi `only` của người gọi, **sau** bước owner (`owner_not_allowed` đứng trước). HTTP: `409 { error: "tracked_not_granted" }` chỉ có mã (`translator-api.ts:390–392`, `:418–420`). Web: copy "Board này đã được theo dõi trong app." / "Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn." (`add-project-error.ts:102`, `:127`). Phạm vi `all` (admin) không bao giờ nhận mã này.
- **Cấp quyền cộng thêm** có sẵn: `GrantProjectToAdder.handle({ userId, tool, projectId })` (Identity) thêm **một** hàng `user_project_grant` cho member có quyền tool (đã có → không làm gì; admin, không có tài khoản, không có tool → không làm gì), lắp qua `wireProjectAddedGrant` ở composition root cho event `ProjectAdded` (ADR-0055 QĐ 4). Quyền đọc lại từ DB mỗi request (ADR-0031): cấp xong là request sau thấy board.
- **`TrackedProject`** (`domain/issue.ts:23–40`) không có cờ hạn chế; bảng `tracked_project` không có cột tương ứng. Migration cuối: `0037-project-activity-seen.sql`. Hàng `config` được `SyncConfiguredProjects` tạo (`addedBy: null`, `sync-configured-projects.ts:41`); `/__test__/reset` xoá bảng rồi nạp lại `org:fake/1` qua chính đường này (`test-harness/routes.ts`, `resetAfterStorage`).
- **Màn project** (120a, `queries/project-manage.ts`): `ProjectManageRow.activity: ProjectActivityItem[]` hiện chỉ có `kind: "added"` (dòng 14–22, 72–84), `isNew` = của người khác người xem và sau mốc đã xem; `newCount` cộng mọi `isNew` (dòng 94). Comment và ADR-0056 Lựa chọn 7 ghi sẵn: 119 thêm loại mục mới vào cùng danh sách, không đổi hình dạng. Huy hiệu `admin-projects-new-badge`, câu trình đọc màn hình `"{n} board mới do người khác thêm"` (`app/admin/projects/project-list-copy.ts:28`).
- **Gỡ board** (120a): `RemoveProject` xoá dữ liệu issue chỉ thuộc board, phát `ProjectRemoved` → `RevokeRemovedProject` xoá mọi hàng quyền của board. Member là người thêm gỡ được khi `ProjectAudience` không còn member khác/link mời còn hiệu lực (`shared_with_others`).
- **e2e đã khoá khẳng định `tracked_not_granted`:** `e2e/specs/118-member-add-board.spec.ts:372–384` (AC-3: mem1 chưa có board, owner `["fake"]`, kiểm `https://ghes.example/orgs/fake/projects/1` — board `org:fake/1` **nguồn `config`** tạo lúc `reset` — thấy `data-error-code="tracked_not_granted"`, hai câu copy ở `:64–65`, không `#1`, không tên board, không link, không `wizard-next`; `inspect` trả `409` thân **đúng** `{ error: "tracked_not_granted" }`). e2e 118 còn khoá bằng `toHaveText` (chính xác từng chữ) câu "Board bạn thêm chỉ bạn và admin xem được." (`:57` dùng ở `:276`) và "Board mới chỉ bạn và admin xem được; admin cấp cho người khác nếu cần." (`:59` dùng ở `:280`), bằng `toContainText` các câu `:51` (dùng `:259`), `:54` (dùng `:270`). e2e 120a khoá câu huy hiệu `"1 board mới do người khác thêm"` (`:87` dùng `:380`, `toHaveAccessibleDescription`).
- **Ô Thao tác sau 120b** (`app/admin/projects/ProjectListBlock.tsx:191–202`, `ProjectListBlock.module.css:8`, `:20–22`, `:33`): cột `.cActions` 120px; `div.actionStack` (cột dọc, `align-items: flex-start`, `gap: --space-2`; ≤ 899px hàng ngang `flex-wrap`) chỉ render khi hàng có nút quy tắc đóng hoặc nút gỡ (board `app`), chứa `admin-project-close-rule` → `admin-project-remove` → `ProjectRemoveDialog` (khi mở); `admin-project-config-note` (board `config`) là `p` **ngoài** `actionStack`. Hộp `close-rule-dialog` render ở cuối khối danh sách. e2e 120b AC-1 khẳng định thứ tự DOM `admin-project-close-rule` trước `admin-project-remove` (`:313–316`, chỉ lọc hai testid đó) và hàng `config` không có nút quy tắc đóng, ghi chú giữ chữ (`:302–304`, `:551`).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 5 + mục 13 câu 3 + quyết định bỏ spike. 120a đã làm màn project, huy hiệu và dạng `activity[]` chờ 119; 120b (sửa quy tắc đóng) không đụng. Không story nào khác đụng cờ hạn chế.
2. **Hai quyết định của epic va nhau ở board do member thêm.** QĐ 4: "board mới chỉ người thêm + admin xem" (118 đã hứa với member bằng copy khoá e2e: "Board bạn thêm chỉ bạn và admin xem được"). QĐ 5: board đã theo dõi chưa được cấp → tự cấp, trừ board hạn chế. Nếu board member thêm mặc định **không** hạn chế, đồng nghiệp tự cấp được ngay, câu 118 thành sai và người thêm mất quyền gỡ (120a `shared_with_others`). Cần chọn giá trị mặc định của cờ theo nguồn gốc board (Câu hỏi 1).
3. **Nâng cấp không được mở rộng quyền ngầm.** 118 đã chạy (danh sách owner có thể đã có owner công ty). Nếu mọi board có sẵn mặc định không hạn chế, ngay khi cài 119 mọi member có translator tự mở được **mọi** board của owner được phép, kể cả board admin đã cố ý chỉ cấp cho vài người (link mời 058, màn Thành viên 033). Đề xuất: board có sẵn lúc nâng cấp và board nguồn `config` mặc định **hạn chế**; admin bỏ hạn chế từng board (Câu hỏi 1). Hệ quả phụ: e2e 118 AC-3 (`org:fake/1` là board `config`) **giữ xanh không sửa**. **User chọn khác (câu 1 = Mở sẵn, 2026-12-16 23:13Z):** board có sẵn và board `config` không hạn chế; rủi ro này được chấp nhận, admin bật hạn chế những board cần giữ kín (Bảng kiểm Windows bước 1); re-lock `118…:372–384` (user duyệt).
4. **"Tự cấp" là một thao tác ghi, không làm ngầm trong "Kiểm tra".** `inspect` là đọc (013b: "Không ghi DB"); cấp ngầm khi member chỉ dán để thử là bất ngờ và khó giải thích ở log. Đề xuất: Kiểm tra trả `409 self_grantable` kèm tên board, wizard hiện một khối với nút "Xem board này"; bấm mới cấp qua route riêng (Câu hỏi 2). Thêm đúng một lần bấm so với chữ "dán URL → tự cấp" của epic.
5. **Ghi quyền xuyên context trong cùng transaction**, cùng mẫu 118: Tracking quyết định (đang theo dõi, ngoài phạm vi, owner được phép, không hạn chế), ghi lịch sử tự cấp (cho màn project), phát `ProjectSelfGranted`; composition root nối sang `GrantProjectToAdder` của Identity (đúng ngữ nghĩa "cộng thêm một project cho member có tool"). Handler ném → rollback.
6. **"Báo admin"** = mục `self_granted` trong `activity[]` của hàng board + chip "Mới" + cùng huy hiệu `admin-projects-new-badge` (120a). Câu trình đọc màn hình của huy hiệu phải đổi khi có lượt tự cấp ("board mới do người khác thêm" không còn đúng) nhưng **giữ nguyên từng chữ khi chỉ có board mới** để e2e 120a `:380` xanh (Câu hỏi 7).
7. **Bật "hạn chế" không thu hồi quyền đã tự cấp** (mặc định epic mục 12 câu 5): admin gỡ tay trên màn Thành viên; màn project vẫn hiện số member và các lượt tự cấp để admin biết ai đang xem (Câu hỏi 3).
8. **Rủi ro (đã chấp nhận ở epic, nay mở rộng):** mục 10 dòng 1 áp cho cả tự cấp: member trong owner được phép tự mở được board của repo họ không có quyền trên GHES (nội dung đọc bằng `gh` của admin, đã có trong DB). Khác 118: tự cấp **không** gọi `gh` (board đã quét), nên không thêm tải `gh`.
9. **Rủi ro mới:** (a) Màn Thành viên "ghi sau thắng" (rủi ro 118) cũng xoá được quyền tự cấp; lịch sử tự cấp vẫn hiện trên màn project dù quyền đã mất (lịch sử là "đã từng tự cấp", không phải "đang xem"; số member là số đang xem). (b) Admin bỏ hạn chế board do member thêm → đồng nghiệp tự cấp → người thêm không gỡ được nữa (`shared_with_others`); đúng QĐ 4 vì board đã có người khác xem. (c) Member có `translator` nhưng `GrantProjectToAdder` trả `no_tool` (mất quyền tool giữa lúc đọc quyền đầu request và transaction) → lịch sử ghi mà quyền không ghi; thực tế không xảy ra qua HTTP (route `scoped` chặn member không có tool), chấp nhận (Câu hỏi 11).
10. **Re-lock:** câu 1 = Mở sẵn làm đỏ đúng một chỗ, `e2e/specs/118-member-add-board.spec.ts:372–384` (board `config` `org:fake/1` thành tự cấp được); user duyệt re-lock (2026-12-16 23:13Z), ngoài mục 9 của epic (không có dòng 119). Nội dung ở mục "Re-lock e2e đã khoá". Câu 7 giữ câu huy hiệu 120a nên 120a không đỏ.
11. **Cỡ: M (≈ 1 ngày)**, trên S–M của roadmap vì có thêm lịch sử tự cấp (bảng mới) và công tắc hạn chế cho admin. Backend (migration cột + bảng, quyết định thuần, use case, event + wiring, 2 route + 1 mã mới, read model, gỡ board dọn lịch sử, log) ≈ M−; web (khối tự cấp trong wizard, nhánh đua bước Xác nhận, hàng board: danh sách tự cấp + công tắc, câu huy hiệu) ≈ S. **Hai lượt implementer** (bước 1–6, 7–9). Không đề xuất tách.

## Quyết định thiết kế (đã duyệt GATE 1; câu 1 = Mở sẵn, user 2026-12-16 23:13Z)

### D-1. Cờ "board hạn chế" (Tracking; ADR-0057 QĐ 1, 2)
- `TrackedProject.restricted: boolean`. Migration `0038-project-restricted-self-grant.sql`: `ALTER TABLE tracked_project ADD COLUMN restricted INTEGER NOT NULL DEFAULT 0 CHECK (restricted IN (0, 1))`; **không** `UPDATE`: mọi hàng có sẵn (hàng `config`, hàng admin thêm, hàng member thêm qua 118 trước khi nâng cấp, hàng đã bỏ) nhận `0` = không hạn chế (câu 1 = Mở sẵn: "board đang có" mở sẵn). Migration không đọc vai trò tài khoản để tách hàng member thêm (khác context, như `0036`); admin bật hạn chế tay trên `/admin/projects` nếu cần.
- Giá trị khi tạo/theo dõi lại (hàm thuần `defaultRestricted(origin)`; Câu hỏi 1 = Mở sẵn, user chốt):

  | Đường ghi | `restricted` |
  |---|---|
  | `AddProject` phạm vi `all` (admin thêm trong app), hàng mới hoặc theo dõi lại | `false` |
  | `AddProject` phạm vi `only` (member thêm), hàng mới hoặc theo dõi lại | `true` (giữ lời "chỉ bạn và admin xem được" của 118, QĐ 4) |
  | `SyncConfiguredProjects` tạo hàng `config` mới | `false` |
  | `SyncConfiguredProjects` cập nhật / chiếm hàng `app` / theo dõi lại hàng `config` | giữ nguyên giá trị đang có |
  | Migration `0038` (hàng có sẵn, mọi nguồn) | `false` (cột `DEFAULT 0`, không `UPDATE`) |
- Use case `SetProjectRestricted.run(seq, restricted, by: userId)` (chỉ admin, qua route `write`): hàng **đang theo dõi** theo `seq` (không có → `project_not_found`); ghi cờ (mọi nguồn, kể cả `config`); không đụng quyền đã cấp, không phát event. `{ kind: "ok", seq, restricted }`. Ghi cùng giá trị → vẫn `ok`.
- Cờ chỉ chặn **tự cấp**. Không đổi gì của admin, của quyền đã có, của Thêm project, Gỡ board, poll.

### D-2. Quyết định tự cấp (Tracking domain, thuần; ADR-0057 QĐ 3)
- `selfGrantDecision({ tracked: { id, seq, restricted } | null, inScope: boolean, ownerAllowed: boolean })` → `already_granted` | `owner_not_allowed` | `not_tracked` | `restricted` | `grantable`.
- Thứ tự: `tracked && inScope` → `already_granted` → `!ownerAllowed` → `owner_not_allowed` → `!tracked` → `not_tracked` → `tracked.restricted` → `restricted` → `grantable`. Giữ đúng thứ tự 118: board trong phạm vi được báo trước owner; owner không được phép không cho biết board có được theo dõi không.
- Chỉ áp cho phạm vi `only`. Phạm vi `all` luôn "trong phạm vi".

### D-3. `InspectProject` / `AddProject`: nhánh mới (ADR-0057 QĐ 3)
- Bước 4 của thứ tự 118 (board đang theo dõi ngoài phạm vi) tách đôi: `restricted` → `tracked_not_granted` (**như 118**, không đổi mã, thân, copy); không hạn chế → kết quả mới `{ kind: "self_grantable", seq, title }` (`seq` chỉ cho log). Không gọi GitHub, không ghi DB (cả `AddProject`: không tự cấp ngầm ở bước Thêm; nhánh đua, Câu hỏi 12).
- Các bước khác của 118 không đổi.

### D-4. Use case `SelfGrantProject` (Tracking application; ADR-0057 QĐ 4)
- `SelfGrantProject.run(url, requester: { userId, scope })` → `{ kind: "granted", seq }` | `{ kind: "invalid", reason }` (parse URL như inspect) | `{ kind: "already_tracked", seq, source }` (đã trong phạm vi) | `{ kind: "owner_not_allowed" }` | `{ kind: "not_tracked" }` | `{ kind: "tracked_not_granted", seq }` (hạn chế; `seq` chỉ cho log).
- Một `UnitOfWork`: parse; tìm hàng **đang theo dõi** trùng (`sameProjectRef`); đọc danh sách owner (`MemberProjectOwners`); D-2; `grantable` → `TrackingRepository.recordSelfGrant(projectId, userId, at)` (bảng `project_self_grant`, D-5) và phát `ProjectSelfGranted { type, projectId, userId, occurredAt }`.
- Phạm vi `all` (admin) → luôn `already_tracked` hoặc `not_tracked` (không bao giờ ghi).
- Không gọi GitHub. Không đụng `viewing_project` (web điều hướng `/backlog?project=<seq>` như sau khi thêm; link chuyển project đặt project đang xem như 118).

### D-5. Lịch sử tự cấp (Tracking; ADR-0057 QĐ 5)
- Migration `0038` (cùng file): `CREATE TABLE project_self_grant (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES tracked_project(id), user_id INTEGER NOT NULL CHECK (user_id > 0), granted_at TEXT NOT NULL) STRICT;` + chỉ mục `(project_id, granted_at)`. Mỗi lượt tự cấp một hàng (cùng người tự cấp lại sau khi bị thu hồi → hàng mới). Không FK sang tài khoản (khác context, như `added_by_user_id`).
- Port `TrackingRepository`: `recordSelfGrant(projectId, userId, at)`, `listSelfGrants(projectIds): Map<projectId, { userId, at }[]>` (theo `at` tăng dần), `deleteSelfGrantsOf(projectId)`.
- `RemoveProject` (120a) gọi `deleteSelfGrantsOf` trong cùng `UnitOfWork` (thêm lại board là sạch). Bỏ qua `config.json` không xoá (như dữ liệu khác của board bỏ qua cấu hình).

### D-6. Cấp quyền: event → Identity (ADR-0057 QĐ 4)
- `ProjectSelfGranted { type, projectId, userId, occurredAt }` thêm vào `TrackingEvent` (`tools/translator/shared/events/tracking-events.ts`; chỉ ID + thời điểm).
- Composition root (nhánh thật và fake): `wireProjectSelfGrantedGrant(bus, grantProjectToAdder)` → `grantProjectToAdder.handle({ userId: e.userId, tool: "translator", projectId: e.projectId })`. **Dùng lại** use case Identity của 118 (không đổi tên, không đổi port): ngữ nghĩa đã là "cộng thêm một project cho member có quyền tool". Handler ném → rollback cả lịch sử.
- Identity không import `tools/` (giữ ADR-0028).

### D-7. Màn project: read model (ADR-0057 QĐ 6; bổ sung ADR-0056 QĐ 6)
- `ProjectActivityItem.kind: "added" | "self_granted"`; cùng `userId`, `username`, `at`, `isNew` (cùng luật 120a: `userId ≠` người xem và `at > seenUpTo`). `activity` của mỗi board: mục `added` (nếu có) trước, rồi mọi mục `self_granted` theo `at` tăng dần. `newCount` cộng cả hai loại (không đổi công thức).
- `ProjectManageRow` thêm `restricted: boolean`.
- Không thêm trường tổng hợp: web tự đếm `isNew` theo loại để dựng câu huy hiệu (D-9).

### D-8. HTTP (ADR-0057 QĐ 7; bổ sung ADR-0053)

| Route | Mức | Kết quả |
|---|---|---|
| `POST /api/projects/inspect`, `POST /api/projects` | `scoped` (như 118) | thêm `409 { "error": "self_grantable", "title": string \| null }` (không `seq`, không `source`); mọi mã khác như 118 |
| `POST /api/projects/self-grant` (mới) | `scoped` qua `scopedRoute`, thân strict `{ url: string }` như inspect | 200 `{ seq }` \| 400 `{ error: <lỗi parse như inspect> }` \| 400 `invalid_input` \| 409 `{ error: "already_tracked", seq, source }` \| 409 `{ error: "owner_not_allowed" }` \| 409 `{ error: "not_tracked" }` \| 409 `{ error: "tracked_not_granted" }` |
| `PUT /api/projects/:seq/restricted` (mới) | `write` (chỉ admin) | thân strict `{ restricted: boolean }`; 200 `{ seq, restricted }` \| 400 `invalid_input` \| 404 `{ error: "project_not_found" }` (`:seq` không phải số nguyên dương cũng 404) |

- Member không có translator → 403 ở cả hai route mới; member gọi `PUT …/restricted` → 403. Người tự cấp = `requesterOf(c).userId`.
- Đăng ký `PUT /api/projects/:seq/restricted` không được nuốt `PUT /api/projects/manage/seen` (120a): chỉ khớp `:seq` số, hoặc đăng ký route chữ trước (implementer kiểm bằng test bảng route).
- Tín hiệu đẩy 2xx: `self-grant` như route `scoped` (mọi chủ đề translator, gồm `translator.projects` để màn project + huy hiệu của admin làm mới) kèm `admin.members` (quyền member đổi); `PUT …/restricted` như route `write`.

### D-9. Log (`projects-line.ts`; chỉ mã, số, `userId`)
- `[projects] INSPECT SELF_GRANTABLE project=<seq>`; `[projects] ADD SELF_GRANTABLE project=<seq>`; `[projects] SELF_GRANT project=<seq> by=<userId>`; `[projects] SELF_GRANT DENIED reason=<owner_not_allowed|not_tracked|restricted|already_granted|invalid> by=<userId>` (kèm `project=<seq>` khi có hàng); `[projects] RESTRICTED project=<seq> value=<0|1> by=<userId>`; `[projects] RESTRICTED NOT_FOUND by=<userId>`. Không owner, URL, title. Cập nhật bảng log ở `docs/operations/README.md` khi implement.

### D-10. Yêu cầu cho designer (không phải thiết kế)
- **Wizard `/projects/new` của member, bước Project** (lối vào, guard, copy cũ của 118 không đổi): khi Kiểm tra trả `self_grantable`, thay vì `wizard-project-error` hiện một khối mới (testid đề xuất `wizard-self-grant`, `data-state="ready|granting|error"`, **không** dùng biến thể lỗi; designer chọn `Notice` biến thể phù hợp): nói board "{title}" (title `null` → `owner/number` lấy từ URL đã dán) đã được theo dõi trong app và bạn tự mở quyền xem được; admin sẽ thấy trên màn project. Nút chính `wizard-self-grant-submit` (đề xuất "Xem board này"; đang gửi "Đang mở…"). Không `wizard-next`, không `wizard-project-summary`. Thành công → điều hướng `/backlog?project=<seq>` (invalidate như sau khi thêm: viewing-project, backlog, inbox của member). Lỗi khi bấm: `wizard-self-grant-error` (`data-error-code` = `tracked_not_granted` | `not_tracked` | `owner_not_allowed` | `already_tracked` | `unknown`): `already_tracked` có link Backlog như 118 (`wizard-project-error-link` hoặc testid riêng: designer chọn); `not_tracked` gợi ý Kiểm tra lại để thêm board; `tracked_not_granted` dùng lại hai câu 118 (board vừa bị đặt hạn chế, không cần nói từ "hạn chế"). Copy member không có lệnh, `GH_HOST`, `config.json`.
- **`tracked_not_granted` ở bước Project giữ nguyên chữ của 118** (UI-5 của 118, khoá e2e 118 AC-3): board hạn chế trả đúng mã cũ.
- **Bước Xác nhận, đua** (board vừa được người khác thêm giữa Kiểm tra và Thêm, không hạn chế): `wizard-add-error` `data-error-code="self_grantable"` với nút tự cấp (cùng `wizard-self-grant-submit`, hoặc quay lại bước Project: designer chọn). Nhánh `tracked_not_granted` của 118 giữ cho board hạn chế.
- **`/admin/projects`, hàng board** (`admin-project-row`): (a) các lượt tự cấp (testid đề xuất `admin-project-self-grants` bọc, mỗi lượt `admin-project-self-grant` có tên đăng nhập + `<time>` như "Thêm bởi"; chỉ render khi có ≥ 1 lượt); vị trí: cùng ô "Thêm bởi" (tiêu đề cột thành "Thêm bởi / Tự cấp" như chữ epic) hoặc cột mới: designer chọn, nhưng **không đổi** nội dung đang có của `admin-project-added-by` khi board không có lượt tự cấp (e2e 120a AC-1); nhiều lượt: designer chọn cách gọn (vd. 3 lượt mới nhất + "và n lượt khác"). Chip "Mới" (`admin-project-new`) hiện khi bất kỳ mục nào `isNew` (luật 120a, mở rộng tự nhiên). (b) Công tắc **Hạn chế** (testid đề xuất `admin-project-restricted`, `role="switch"` hoặc checkbox, `aria-checked`/`checked` theo `restricted`; **không** bắt đầu bằng `nav-admin-`) cho mọi board kể cả `config`; câu giải thích ngắn (board hạn chế: member không tự cấp được; bật không thu hồi quyền đã có, gỡ quyền ở màn Thành viên); lỗi lưu `admin-project-restricted-error`. Câu dẫn khối "Board đang theo dõi" của 120a giữ nguyên chữ (`toContainText` ở e2e 120a: thêm câu mới **sau** câu cũ được; không sửa câu cũ).
- **Huy hiệu** `admin-projects-new-badge`: số = `newCount` (cả hai loại). Câu trình đọc màn hình: chỉ board mới → **giữ đúng** `"{n} board mới do người khác thêm"`; chỉ tự cấp → đề xuất `"{m} lượt tự cấp quyền xem mới"`; cả hai → đề xuất `"{n} board mới do người khác thêm, {m} lượt tự cấp quyền xem mới"`.

## Acceptance criteria
Quy ước e2e (như 118, 120a): sau `reset` có admin mặc định `fake-user` (phiên sẵn), `org:fake/1` (`seq` 1, "Fake Project", nguồn `config`, **không hạn chế** theo D-1, câu 1 = Mở sẵn), danh sách owner rỗng. **P2** = `org:fake/2` "Bảng thứ hai" (URL `https://ghes.example/orgs/fake/projects/2`) nạp bằng `harness.seedBoard` với một issue **I_P2**; "admin thêm P2" = admin gọi `POST /api/projects` (phiên admin, `statusField: null`) rồi `harness.runPoll()` (P2 `seq` 2, **không hạn chế**). **P3** = `org:fake/3` "三枚目のボード" do mem1 thêm (hạn chế theo D-1). **OTHER** = `org:other/3` admin thêm trong app (không hạn chế, owner không được phép). "mem1" = member `dong-nghiep`, translator, `projects: []`; "mem2" = member `dong-nghiep-hai`, translator, chỉ `org:fake/1`; mỗi member một context riêng. "Đặt owner" = admin `PUT /api/projects/member-owners { owners: ["fake"] }`. Copy là đề xuất (designer chốt); `data-testid`, URL, mã lỗi HTTP, thân JSON là hợp đồng.

```gherkin
Scenario: AC-1 Member tự cấp board đã theo dõi từ wizard
  Given đặt owner ["fake"]; admin thêm P2; mem1 đăng nhập
  When mem1 mở "/", bấm "translator-no-board-add", điền URL P2, bấm "wizard-project-inspect"
  Then thấy "wizard-self-grant" data-state="ready" chứa "Bảng thứ hai"; không có "wizard-project-error", "wizard-next", "wizard-project-summary"
  And POST /api/projects/inspect (phiên mem1) với URL P2 trả 409 đúng thân { "error": "self_grantable", "title": "Bảng thứ hai" }
  When mem1 bấm "wizard-self-grant-submit"
  Then URL là "/backlog" (query project=2); "backlog-project-title" là "Bảng thứ hai"; thấy dòng của I_P2
  And GET /api/viewing-project của mem1 có P2; mem1 mở "/projects" thấy đúng một "viewing-project-option" ("Bảng thứ hai")
  And POST /api/projects/self-grant (phiên mem1) với URL P2 lần nữa trả 409 { "error": "already_tracked", "seq": 2, "source": "app" }
  And trong suốt kịch bản trình duyệt mem1 không gọi "/api/status", "/api/status/checks", "/api/onboarding" và không nhận phản hồi 403
  And harness không ghi lần gọi GitHub nào cho bước Kiểm tra và Tự cấp của mem1 (board đã quét)

Scenario: AC-2 Admin thấy lượt tự cấp trên màn project và huy hiệu
  Given như AC-1 trước khi mem1 bấm tự cấp; admin đang mở "/" (huy hiệu vắng: P2 do chính admin thêm)
  When mem1 tự cấp P2 lúc T2
  Then (không tải lại trang admin) "admin-projects-new-badge" là "1"; "nav-admin-projects" có accessible description "1 lượt tự cấp quyền xem mới"
  When admin mở "/admin/projects"
  Then hàng data-seq="2" có "admin-project-self-grant" chứa "dong-nghiep" và thời điểm T2 (giờ VN), có "admin-project-new"; "admin-project-added-by" vẫn chứa "fake-user"; "admin-project-members" data-count="1"
  And hàng data-seq="1" không có "admin-project-self-grants"
  And huy hiệu mất sau khi lưu mốc; tải lại trang thì không còn "admin-project-new"
  And GET /api/projects/manage: activity của seq 2 = [{ kind "added", username "fake-user", … }, { kind "self_granted", username "dong-nghiep", at T2, … }]

Scenario: AC-3 Board hạn chế: không tự cấp; bật không thu hồi quyền đã tự cấp; tắt thì tự cấp được
  Given AC-1 đã xong (mem1 tự cấp P2); mem2 đăng nhập
  When admin mở "/admin/projects" và bật "admin-project-restricted" của hàng data-seq="2"
  Then công tắc ở trạng thái bật sau khi tải lại; GET /api/projects/manage trả restricted true cho seq 2
  When mem2 mở "/projects/new" và kiểm URL P2
  Then "wizard-project-error" data-error-code="tracked_not_granted" với hai câu của 118; không có "wizard-self-grant"
  And POST /api/projects/self-grant (phiên mem2) với URL P2 trả 409 đúng thân { "error": "tracked_not_granted" }
  And GET /api/viewing-project của mem1 vẫn có P2 (bật hạn chế không thu hồi)
  When admin tắt "admin-project-restricted" của hàng 2 và mem2 kiểm lại URL P2
  Then thấy "wizard-self-grant"; bấm "wizard-self-grant-submit" thì mở Backlog của P2
  And PUT /api/projects/2/restricted (phiên member) trả 403 { "error": "forbidden" }

Scenario: AC-4 Giá trị mặc định của cờ hạn chế (Mở sẵn) và thứ tự kiểm
  Given đặt owner ["fake"]; admin thêm P2 và OTHER; mem1 thêm P3 (wizard hoặc POST /api/projects); mem2 đăng nhập
  When admin mở "/admin/projects"
  Then "admin-project-restricted" tắt (data-restricted="false") ở hàng data-seq="1" (config), hàng P2 và hàng OTHER (admin thêm); bật (data-restricted="true") ở hàng của P3 (member thêm)
  When mem1 (chỉ được cấp P3) kiểm URL của fake/1
  Then thấy "wizard-self-grant" chứa "Fake Project" (board config mặc định không hạn chế); không có "wizard-project-error"
  And POST /api/projects/inspect (phiên mem1) với URL fake/1 trả 409 đúng thân { "error": "self_grantable", "title": "Fake Project" }
  When mem2 kiểm URL của fake/1 (đã được cấp)
  Then data-error-code="already_tracked" như 118
  When mem2 kiểm URL của P3
  Then data-error-code="tracked_not_granted" (board member thêm mặc định hạn chế)
  When mem2 kiểm URL của OTHER
  Then data-error-code="owner_not_allowed" (owner kiểm trước, dù OTHER không hạn chế)
  And POST /api/projects/self-grant (phiên mem2) với URL OTHER trả 409 { "error": "owner_not_allowed" }; với "https://ghes.example/orgs/fake/projects/9" (không theo dõi) trả 409 { "error": "not_tracked" }

Scenario: AC-5 Đua giữa Kiểm tra và bấm tự cấp
  Given đặt owner ["fake"]; admin thêm P2; mem1 đã Kiểm tra P2 và thấy "wizard-self-grant"
  When admin bật hạn chế P2 (PUT /api/projects/2/restricted { restricted: true }) rồi mem1 bấm "wizard-self-grant-submit"
  Then "wizard-self-grant-error" data-error-code="tracked_not_granted", role="alert"; URL vẫn "/projects/new"; GET /api/viewing-project của mem1 không có P2
  Given admin tắt hạn chế; mem1 Kiểm tra lại P2 thấy "wizard-self-grant"
  When admin gỡ P2 (DELETE /api/projects/2) rồi mem1 bấm "wizard-self-grant-submit"
  Then "wizard-self-grant-error" data-error-code="not_tracked"; không có project mới, không quyền mới

Scenario: AC-6 e2e đã khoá giữ xanh (một re-lock 118 đã duyệt)
  Then 118 sau re-lock `:372–384` (AC-3 kiểm `tracked_not_granted` trên fake/1 sau khi admin bật hạn chế board đó, mục "Re-lock e2e đã khoá"; các câu "chỉ bạn và admin xem được" không đổi) chạy xanh
  And 120a (AC-1 cột "Thêm bởi", AC-2 câu huy hiệu "1 board mới do người khác thêm", mảng nav), 120b (AC-1 thứ tự "admin-project-close-rule" trước "admin-project-remove", hàng config không nút quy tắc đóng và "admin-project-config-note" giữ chữ), 068 AC-1, 013b, 022, 023, 030 AC-16, AC-19, 031, 032 AC-13, 048, 058 chạy xanh không đổi một dòng

Scenario: AC-7 Quyết định thuần (unit, domain)
  Then selfGrantDecision: tracked + inScope → already_granted (kể cả owner không được phép, kể cả restricted)
  And tracked, ngoài phạm vi, owner không được phép → owner_not_allowed (kể cả restricted); không tracked, owner không được phép → owner_not_allowed
  And không tracked, owner được phép → not_tracked; tracked restricted → restricted; tracked không restricted → grantable
  And defaultRestricted: add_all → false; add_only → true; config_new → false

Scenario: AC-8 InspectProject / AddProject nhánh mới (unit, FakeGitHub + integration SQLite)
  Given org:fake/1 (seq 1, config, fixture đặt restricted; mặc định của config là không hạn chế), org:fake/5 (seq 2, app, không restricted), owner ["fake"]
  Then InspectProject.run(URL fake/5, only {org:fake/1}) → self_grantable { seq 2, title }, không gọi GitHub; run(URL fake/1, only {}) → tracked_not_granted { seq 1 }
  And AddProject.run(url fake/5, { 7, only {} }) → self_grantable, không ghi hàng, không quyền, không event
  And AddProject phạm vi all thêm hàng mới → restricted false; phạm vi only → restricted true; theo dõi lại hàng đã bỏ có restricted true bởi admin → false, bởi member → true
  And SyncConfiguredProjects tạo hàng config → restricted false; config chiếm hàng app restricted true (member thêm) → giữ true; theo dõi lại hàng config đang restricted true → giữ true (không về mặc định)
  And migration 0038: hàng có sẵn trước migration có restricted 0 (hàng config, hàng app có added_by_user_id, hàng đã bỏ); restricted ngoài {0,1} → lỗi ràng buộc; project_self_grant user_id 0 → lỗi ràng buộc

Scenario: AC-9 SelfGrantProject + cấp quyền (integration: Tracking + Identity cùng app.db, bus thật)
  Given như AC-8; member 7 có translator với projects ["org:fake/1"]; Clock = 2026-12-16T06:00:00Z
  When SelfGrantProject.run(URL fake/5, { 7, only {org:fake/1} })
  Then granted { seq 2 }; grantsOf(7) = translator ["org:fake/1", "org:fake/5"]; một hàng project_self_grant (org:fake/5, 7, "2026-12-16T06:00:00.000Z"); đúng một event ProjectSelfGranted
  And run lần nữa → already_tracked { seq 2, source app }, không hàng mới
  And run(URL fake/1 khi 7 không còn được cấp, restricted) → tracked_not_granted; run(URL other/3) → owner_not_allowed; run(URL fake/9) → not_tracked; run("abc") → invalid; các ca không ghi, không event
  And run(URL fake/5, { 1, all }) → already_tracked; không ghi
  And handler Identity ném (repository giả ném) → không hàng project_self_grant, không quyền (rollback)
  And RemoveProject gỡ org:fake/5 → không còn hàng project_self_grant của board

Scenario: AC-10 SetProjectRestricted (unit/integration)
  Then run(seq 2, true, by 1) → ok; listProjects có restricted true; quyền đã có không đổi; không event
  And run(seq của hàng đã bỏ) và run(99) → project_not_found
  And run cùng giá trị hai lần → ok cả hai

Scenario: AC-11 Read model màn project (integration)
  Given P2 do admin 1 thêm lúc T1, member 7 tự cấp lúc T2, member 8 tự cấp lúc T3; mốc đã xem của admin 1 = T2
  Then activity của P2 = [added (1, T1, isNew false), self_granted (7, T2, isNew false), self_granted (8, T3, isNew true)]; newCount 1; restricted đúng giá trị cột
  And người xem là member 8 (gọi read model trực tiếp) thì mục của 8 không isNew
  And tài khoản 7 bị xoá → username null

Scenario: AC-12 HTTP: bảng route, ánh xạ, quyền (unit + integration)
  Then bảng route: POST /api/projects/self-grant là scoped (scopedRoute); PUT /api/projects/:seq/restricted là write; PUT /api/projects/manage/seen vẫn tới handler của 120a
  And inspect/add: self_grantable → 409 { error, title } không seq, không source; admin không bao giờ nhận self_grantable
  And self-grant: ánh xạ D-8; thân thừa trường hoặc url không phải chuỗi → 400 invalid_input; thiếu JSON → 415; member không translator → 403
  And PUT restricted: { restricted: "yes" } → 400 invalid_input; :seq "abc" hoặc 99 → 404 project_not_found; member → 403
  And tín hiệu đẩy: self-grant 2xx phát mọi chủ đề translator + admin.members; PUT restricted 2xx như write

Scenario: AC-13 Dòng log (unit)
  Then "[projects] INSPECT SELF_GRANTABLE project=2", "[projects] ADD SELF_GRANTABLE project=2", "[projects] SELF_GRANT project=2 by=7", "[projects] SELF_GRANT DENIED reason=restricted project=1 by=7", "[projects] SELF_GRANT DENIED reason=not_tracked by=7", "[projects] RESTRICTED project=2 value=1 by=1", "[projects] RESTRICTED NOT_FOUND by=1"
  And với owner/URL/title đặc trưng trong đầu vào, không dòng nào chứa chúng

Scenario: AC-14 Web thuần (unit)
  Then câu huy hiệu: (added 1, self 0) → "1 board mới do người khác thêm" (đúng chuỗi 120a); (0, 2) → "2 lượt tự cấp quyền xem mới"; (1, 2) → "1 board mới do người khác thêm, 2 lượt tự cấp quyền xem mới"; tổng 0 → không huy hiệu
  And copy khối tự cấp: title null → dùng owner/number của URL; copy member mọi mã không chứa "gh ", "pnpm", "GH_HOST", "config.json"
  And chip "Mới" của hàng khi bất kỳ mục activity (cả self_granted) isNew
  And add-project-error có nhánh self_grantable; inspectErrorCopy của tracked_not_granted giữ đúng chuỗi 118
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e mới (UI + `page.request`) | `e2e/specs/119-member-self-grant-board.spec.ts` |
| AC-2 | e2e mới | e2e ở trên |
| AC-3 | e2e mới (UI + `page.request`) | e2e ở trên |
| AC-4 | e2e mới | e2e ở trên |
| AC-5 | e2e mới | e2e ở trên |
| AC-6 | e2e đã khoá (118 re-lock `:372–384` đã duyệt; file khác không sửa) | `e2e/specs/118-member-add-board.spec.ts`, `120a-admin-projects-remove-board.spec.ts`, `120b-edit-close-rule.spec.ts`, `068-ai-settings-page.spec.ts`, `013b-project-wizard.spec.ts`, `022-start-without-project.spec.ts`, `023-board-backlog.spec.ts`, `030-tool-project-permissions.spec.ts`, `031-translator-member-readonly.spec.ts`, `032-lan-access.spec.ts`, `048-single-viewing-project.spec.ts`, `058-admin-area-invite-links.spec.ts` |
| AC-7 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/self-grant.test.ts` (implementer đặt tên) |
| AC-8 | unit + integration SQLite | `.../tracking/application/inspect-project.test.ts`, `add-project.test.ts`, `sync-configured-projects.test.ts`, `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` |
| AC-9 | integration | `.../tracking/application/self-grant-project.test.ts`, `remove-project.test.ts`, file wiring cạnh `composition-root.ts` (mẫu `composition-root.project-added-grant.wiring.test.ts`), `composition-root.test.ts` (nhánh thật) |
| AC-10 | unit/integration | `.../tracking/application/set-project-restricted.test.ts` |
| AC-11 | integration | `apps/app/src/tools/translator/queries/project-manage.test.ts` |
| AC-12 | unit + integration HTTP | `apps/app/src/server/api-route.test.ts`, test HTTP của translator, `apps/app/src/server/push/route-signals.test.ts` |
| AC-13 | unit | `.../tracking/application/projects-line.test.ts` |
| AC-14 | unit | `apps/app/web/src/app/admin/projects/project-list-logic.test.ts`, `apps/app/web/src/tools/translator/features/add-project/add-project-error.test.ts` |

Cần kiểm ở bước e2e: harness hiện có (`seedBoard`, `runPoll`, `setAccess`, `createAccount`, phiên member theo context, lời gọi HTTP thô) đủ cho AC-1…AC-5; "không gọi GitHub" ở AC-1 cần đếm lần gọi `GitHubGateway` của harness: nếu chưa có route đếm (`/__test__` hiện có đếm `findUser` của 104), e2e-writer bỏ khẳng định này khỏi e2e (đã khoá bằng unit AC-8, AC-9) thay vì thêm harness.

### Re-lock e2e đã khoá
Mục 9 của epic **không có dòng 119**. Câu 1 = Mở sẵn: **một re-lock, user duyệt** (2026-12-16 23:13Z, "1 Mở sẵn", kèm cho phép re-lock `118…:372–384`). e2e-writer làm ở bước 3 cùng lượt khoá e2e 119 (`pnpm e2e:lock`; commit ghi rõ "relock 118 — board config không hạn chế (119 câu 1, user duyệt)").

**1. `e2e/specs/118-member-add-board.spec.ts:372–384` (AC-3 của 118) — re-lock**
- **Vì sao đỏ:** `org:fake/1` là board `config` tạo lại sau `reset` qua `SyncConfiguredProjects` → `restricted = false` (D-1) → mem1 (owner `fake` được phép, chưa được cấp) kiểm URL fake/1 nhận `self_grantable` thay vì `tracked_not_granted`: `:373` đỏ (không còn `wizard-project-error`, có `wizard-self-grant`), kéo theo `:374–380`; `:383` vẫn 409 nhưng `:384` thân thành `{ error: "self_grantable", title: "Fake Project" }`.
- **Ý định ban đầu của test** (118 D-5, UI-5): board **đang theo dõi** mà member **không được xem** (owner được phép) → mã `tracked_not_granted`, copy "nhờ admin cấp quyền", không lộ `#seq`/tên/link, thân chỉ có mã. Sau 119 tình huống đó chỉ còn ở **board hạn chế** (D-3 giữ nguyên mã, thân, copy của 118).
- **Nội dung re-lock (chọn):** chèn **3 dòng** ngay trước `:372` (sau dòng trống `:371`, vẫn trong callback `asMember` của mem1), **không sửa dòng nào có sẵn** (`:372–384` giữ nguyên từng chữ):
  ```ts
      // 119 (câu 1 = Mở sẵn): board `config` mặc định không hạn chế (tự cấp được); `tracked_not_granted` chỉ còn ở board hạn chế.
      const restricted = await send(page.request, "PUT", "/api/projects/1/restricted", { restricted: true });
      expectStatus(restricted, 200, "PUT /api/projects/1/restricted (admin)");
  ```
  `page` là context mặc định có phiên admin, cùng test đã dùng ở `setOwners(page.request, ["fake"])` (`:354`); `send` (`:163`), `expectStatus` (`:167`) là helper có sẵn trong file. Tuỳ chọn (không bắt buộc cho xanh): chú thích đầu file `:9` thêm "(board hạn chế, 119)" sau "`409 tracked_not_granted`".
- **Lý do chọn** (giữ ý định, ít đổi nhất):
  - (a, chọn) Chèn 3 dòng: khẳng định `tracked_not_granted` + hai câu copy 118 + thân chỉ có mã vẫn khoá ở e2e 118 đúng như cũ, chỉ thêm điều kiện "board hạn chế" mà 119 đặt ra. Các bước sau vẫn đúng: `:386` `setAccess(MEMBER, ONLY_P1)` → `:387–393` fake/1 ra `already_tracked` có `#1` (D-2: trong phạm vi đứng trước hạn chế); `:396–400` OTHER ra `owner_not_allowed` (owner kiểm trước). Chỉ phụ thuộc thêm route mới `PUT /api/projects/:seq/restricted` (D-8), route mà e2e 119 AC-3, AC-5 cũng khoá.
  - (b) Đổi khẳng định sang `self_grantable` (`:373` → `wizard-self-grant`, bỏ `:374–379`, `:384` → `{ error: "self_grantable", title: "Fake Project" }`): bỏ mất khoá `tracked_not_granted`/copy 118 ở e2e 118 (chỉ còn ở 119 AC-3), đổi ≥ 8 dòng và trùng e2e 119 AC-1, AC-4.
  - (c) Dời sang board do member khác thêm (mặc định hạn chế): phải tạo member thứ hai, thêm P2 bằng phiên đó, `runPoll`, rồi đổi `URL_P1`/`"#1"`/`TITLE_1` ở `:372–384` và cả bước `already_tracked` `:386–393` (câu "(#1)", link `/backlog?project=1`, `TRACKED_CONFIG_HINT_MEMBER` là copy riêng của board `config`): đổi nhiều nhất.
- **Không đổi:** `:64–65` (hai câu copy), `:51`, `:54`, `:57`, `:59` và chỗ dùng `:259`, `:270`, `:276`, `:280` (câu "chỉ bạn và admin xem được": board member thêm vẫn hạn chế sẵn), `:583–592` (admin, `already_tracked` có `#1`).

**2. Đã rà, không đỏ (grep thật, HEAD `5b2eaf3`, 2026-12-17)**
- `grep -rln "tracked_not_granted\|NOT_GRANTED" e2e/` → chỉ `118-member-add-board.spec.ts` (`:9` chú thích, `:64–65`, `:373–375`, `:384`; `:587` chú thích của nhánh admin).
- `grep -rln "member-owners" e2e/specs/` → chỉ 118, 120a, 120b. Mọi e2e khác chạy với danh sách owner rỗng (mặc định sau `reset`) nên `owner_not_allowed` đứng trước, không tới nhánh mới. Trong ba file đó, `inspect`/`POST /api/projects` của member chỉ tới board **chưa theo dõi**, owner không được phép hoặc board trong phạm vi, trừ `118…:372–384`: 118 `:278`, `:310`, `:450` (P2 chưa theo dõi), `:363`, `:396–400` (OTHER), `:432` (owner rỗng), `:553`, `:561` (P2, P9 chưa theo dõi), `:387` (trong phạm vi); 120a `:174` (member thêm P2 mới); 120b `:207` (member thêm P2 mới; các `inspect` khác của 120b là `POST /api/projects/:seq/close-rule/inspect`).
- `120b-edit-close-rule.spec.ts`: `:23` ghi rõ không khẳng định thứ tự so với công tắc 119; `:313–316` `testIdsIn(row2, ["admin-project-close-rule", "admin-project-remove"])` chỉ lọc hai testid đó → thứ tự UI-5 (công tắc → lỗi → quy tắc đóng → gỡ) vẫn cho `[close-rule, remove]`; `:302–304`, `:551` hàng `config`: không `admin-project-close-rule`, `admin-project-config-note` `toHaveText(CONFIG_NOTE)` trên chính phần tử `p` (dời vào `actionStack`, chữ và testid không đổi); `:252`, `:307–310`, `:434` nút theo testid (`click`, `toHaveText`, `toHaveAccessibleName`); focus `:282`, `:343–347`, `:458`, `:480`, `:499` theo testid. P2 của 120b do member thêm nên hạn chế sẵn; cờ không đổi `shared_with_others`/`not_adder`/`config_project` (`:501`, `:509`, `:529`, `:554`).
- `120a-admin-projects-remove-board.spec.ts`: như rà cũ (`:87`/`:380` câu huy hiệu khi chỉ có board mới; `:315–344`, `:503–507` hàng theo testid và `toContainText`, ô `admin-project-added-by` không đổi, `admin-project-config-note` `toHaveText` trên phần tử riêng; `:64` câu dẫn khối; `:392` mảng `nav-admin-*`; AC-7 `:635–680` admin thêm lại P2 qua wizard, không tự cấp).
- Không e2e nào (118, 120a, 120b, 068) dùng `getByRole("switch"|"checkbox"|"button")` trong hàng, `innerText` của ô Thao tác, `keyboard.press("Tab")` hay aria snapshot trên `/admin/projects` (grep). `068…:121–125` mảng `nav-admin-*`; `115`, `116…:1007` (`getByRole("switch")` trong `ai-shared-scope-block`, primitive giữ DOM); `031`, `030` AC-16, AC-19, `032` AC-13, `048`, `058`, `013b`, `022`, `023`: không đổi như rà cũ.

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, draft 119): mới **Board hạn chế** (`TrackedProject.restricted`, `SetProjectRestricted`, `PUT /api/projects/:seq/restricted`), **Tự cấp quyền xem** (`SelfGrantProject`, `POST /api/projects/self-grant`, `selfGrantDecision`), **Lượt tự cấp** (bảng `project_self_grant`, mục `activity` `self_granted`), event **Board được tự cấp** (`ProjectSelfGranted`). Sửa: "Kiểm project", "Thêm project" (kết quả `self_grantable`), "Cấp board cho người thêm" (dùng cho cả tự cấp), "Màn project", "Mục mới" (thêm loại tự cấp), "Chế độ chỉ xem".
- Aggregate / invariant: `TrackedProject` thêm `restricted`. Invariant mới (draft ở `tracking.md`): member chỉ tự cấp được board **đang theo dõi**, ngoài phạm vi của mình, owner trong danh sách cho phép, **không hạn chế**, kiểm trong transaction ghi; tự cấp không gọi GitHub; mỗi lượt tự cấp có một hàng lịch sử và quyền được ghi trong cùng transaction (handler ném → rollback); giá trị mặc định của cờ theo đường ghi (D-1); đổi cờ không đổi quyền đã cấp; gỡ board xoá lịch sử tự cấp của board.
- Event mới: `ProjectSelfGranted { projectId, userId, occurredAt }` (Tracking → Identity & Access qua composition root, `wireProjectSelfGrantedGrant` → `GrantProjectToAdder`).
- Port mới hoặc đổi: `TrackingRepository` thêm `recordSelfGrant`, `listSelfGrants`, `deleteSelfGrantsOf`, `setProjectRestricted`; `insertProject` / `reactivateProject` nhận `restricted`; `InspectProjectResult`, `AddProjectResult` thêm `self_grantable`; `TranslatorApiDeps` thêm `selfGrantProject(url, requester)`, `setProjectRestricted(seq, restricted, by)`. Identity: không port mới.
- Migration: `0038-project-restricted-self-grant.sql`.
- ADR: **ADR-0057 (Proposed)** `docs/architecture/adr/0057-member-self-grant-restricted-board.md` (phần còn lại của ADR D của epic); ADR-0053 thêm "Bổ sung 119" (draft, route `scoped` thứ bảy); ADR-0055, ADR-0056 mục "Để mở" trỏ ADR-0057 khi implement (không sửa ở bước phân tích).

## UI (nếu có)
Không canvas (GATE 1, Câu 9): một khối mới trong bước Project có sẵn của wizard, một nhánh lỗi mới ở bước Xác nhận, thêm nội dung vào hàng board của bảng 120a, một công tắc trên mỗi hàng, câu trình đọc màn hình của huy hiệu. Chỉ token có sẵn, không token mới. Primitive dùng lại: `Notice` (`default`, `error`), `Button`, `PageLayout`; công tắc theo mẫu `input type="checkbox" role="switch"` của 115 (`SharedScopeBlock`), đưa lên `shared/ui` theo quy tắc hai lần (UI-5, GATE 2 điểm 3). Implementer chụp ảnh tự kiểm (sáng/tối, rộng/hẹp ≤ 899px).

**Giữ nguyên của 118 (không đổi chữ, testid, hành vi):** mọi copy và testid ở UI-1…UI-7 của 118, trong đó: hai câu `tracked_not_granted` của `wizard-project-error` ("Board này đã được theo dõi trong app." / "Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.", không `#seq`, không tên board, không link), câu `wizard-member-owners` (`toHaveText` ở e2e 118), câu dẫn trang wizard của member (chỉ thêm câu **sau**, UI-1), `wizard-confirm-visibility-note`, mọi lỗi `wizard-add-error` của 118, khối `member-owners`. Admin không bao giờ nhận `self_grantable` (D-3), nên mọi phần mới của wizard chỉ có một bộ copy (member).

**Giữ nguyên của 120a:** câu dẫn trang `/admin/projects` (khoá `118…:78` dùng ở `:477`, `120a…:58` dùng ở `:302`), tiêu đề và câu dẫn khối "Board đang theo dõi" (`listCopy.intro`, thêm câu mới ở đoạn **riêng** sau nó), bốn cột và độ rộng hai cột "Thêm bởi" (176px), "Member được xem" (128px), ô `admin-project-added-by` (chỉ mục `added`, không thêm gì vào ô), `admin-project-members`, `admin-project-remove`, `admin-project-config-note`, chip `admin-project-new`, mốc đã xem, tông `info` và testid `admin-projects-new-badge`, câu `"{n} board mới do người khác thêm"` khi chỉ có board mới.

**Câu 1 đã chốt: phương án (D) "Mở sẵn"** (user 2026-12-16 23:13Z): board cấu hình, board có sẵn, board admin thêm mở sẵn; board member thêm hạn chế sẵn. Bố cục, testid, copy, trạng thái của UI-1…UI-6 không đổi so với lúc chờ; chỉ chốt câu cuối của `admin-projects-restricted-help` (UI-4, GATE 2 điểm 4) và giá trị ban đầu của công tắc (dữ liệu). Bảng đối chiếu giữ ở "Khác nhau giữa A và D" cuối mục để tra. Ô Thao tác chốt cùng 120b (UI-5).

**Quy tắc copy member (như 117, 118):** không lệnh vận hành (`gh …`, `pnpm …`), không `GH_HOST`, không `config.json`, không "xem log của app", không đoạn `code`, không chữ "hạn chế" (Câu 8). Gợi ý hình dạng code (implementer chọn tên, AC-14): `selfGrantName(title, url)`, `selfGrantErrorCopy(code, step)` (`step` = `"project" | "confirm"`), `selfGrantBlockState(pending, error)`, `selfGrantView(activity, now)` (3 mới nhất + phần còn lại), `restrictedView(saved, pending)`, `projectsNewBadge(data)` (đếm theo loại mục).

### UI-1. Wizard `/projects/new` của member, bước Project: khối `wizard-self-grant`
**Khi nào:** `POST /api/projects/inspect` trả `409 { error: "self_grantable", title }`. Khối thay chỗ `wizard-project-error` (cùng vị trí: sau form, trước chỗ của tóm tắt); không có `wizard-project-error`, `wizard-project-summary`, `wizard-next`. Đổi chữ trong ô URL hoặc bấm Kiểm tra lại thì khối mất như kết quả kiểm cũ. `api.ts` thêm mã `self_grantable` (giữ `title: string | null` từ thân) và `not_tracked` vào danh sách mã biết (`parseWizardError`).

**Dáng:** `Notice` biến thể `default` (nền `--surface-1`, không phải biến thể lỗi), `flush`, `id="wizard-self-grant"`, `testId="wizard-self-grant"`, `data-state="ready|granting|error"`, không `role` (dòng `role="status"` của bước đọc kết quả, xem dưới). Ô URL: `aria-invalid` không đặt; `aria-describedby` = `wizard-project-hint wizard-member-owners wizard-self-grant`.
- **Tiêu đề** (`title` của `Notice`, `t-body-strong`): "Board “{name}” đã được theo dõi trong app." · `{name}` = `title` của thân 409; `title` rỗng hoặc `null` → `{owner}/{number}` đọc từ URL đã kiểm (`/orgs/<o>/projects/<n>` hoặc `/users/<u>/projects/<n>`); không đọc được (không xảy ra vì server đã parse) → "Board này đã được theo dõi trong app."
- **Thân** (hai `p` trong `Notice`):
  - "Bạn chưa được cấp quyền xem board này nhưng tự mở được, không cần nhờ admin: bấm Xem board này, board vào danh sách board của bạn và Backlog của board mở ngay."
  - "Admin thấy tên bạn và thời điểm bạn tự mở trên màn project."
- **Nút** (slot `actions`): `Button variant="primary" data-testid="wizard-self-grant-submit"` "Xem board này"; đang gửi "Đang mở…" (`disabled`, `aria-busy="true"`).
- **Dòng `role="status"`** có sẵn của bước Project (`styles.status`, cạnh "Đã tìm thấy project."): khi kết quả là `self_grantable`: "Board đã có trong app, bạn tự mở được quyền xem."; đang gửi: "Đang mở quyền xem…".

**Trạng thái:**
- `ready`: như trên.
- `granting` (đang `POST /api/projects/self-grant { url }`, `url` = URL đã kiểm, đã trim): nút như trên; ô URL và `wizard-project-inspect` `disabled`; `wizard-cancel` giữ nguyên.
- `error`: tiêu đề và thân giữ; thêm `p.t-meta role="alert" data-testid="wizard-self-grant-error" data-error-code=<mã>`, chữ `--status-failed`, ngay sau thân, trước nút. Câu và việc giữ nút theo bảng UI-3. Lỗi mất khi bấm lại nút (mã `unknown`), sửa ô URL hoặc Kiểm tra lại.
- **Thành công (200 `{ seq }`):** invalidate như sau khi member thêm board (khoá backlog, viewing-project; không khoá `onboarding`/`status`, như `useAddProject` với member), điều hướng `/backlog?project=<seq>` (`navigate` có kiểu, như sau khi thêm). Không thêm câu báo ở Backlog.
- 401/403 để `session-expiry` lo như mọi trang.

**Câu dẫn trang wizard của member** (ngoài D-10, GATE 2 điểm 9): thêm một câu **sau** câu member của 118 (e2e 118 khoá bằng `toContainText` hai phần cũ): "… Board bạn thêm chỉ bạn và admin xem được. Board đồng nghiệp đã thêm vào app cũng dán URL ở đây: nếu admin cho phép, bạn tự mở được quyền xem." Admin không có câu này.

### UI-2. Bước Xác nhận: đua `self_grantable` (`wizard-add-error`)
Board vừa được người khác thêm (không hạn chế) giữa Kiểm tra và Thêm: `POST /api/projects` trả `409 self_grantable` (D-3, không ghi).
- `wizard-add-error` dáng như 013b/118 (`Notice variant="error" role="alert"`), `data-error-code="self_grantable"`, tiêu đề "Không thêm được project.", gợi ý: "Board vừa được người khác thêm vào app nên không cần thêm nữa. Bạn tự mở được quyền xem board này mà không cần nhờ admin."; slot `actions`: cùng nút `wizard-self-grant-submit` "Xem board này" / "Đang mở…" (bước Project không render ở bước này nên testid không trùng).
- Nút footer `wizard-add` `disabled` khi lỗi thêm là `self_grantable` (thêm lại chắc chắn cùng lỗi; tránh hai nút chính cùng lúc). `wizard-back` giữ.
- Lỗi khi tự cấp: `p.t-meta role="alert" data-testid="wizard-self-grant-error" data-error-code` đặt **ngay sau** `wizard-add-error` (anh em, không lồng vùng `alert`), câu theo bảng UI-3 (cột bước Xác nhận). `not_tracked`: xoá lỗi thêm (`add.reset()`, hộp `wizard-add-error` mất), bật lại `wizard-add`, câu `not_tracked` giữ tới lần bấm kế tiếp.
- Thành công: như UI-1.

### UI-3. Copy `wizard-self-grant-error` (cả hai bước)
| `data-error-code` | Câu (bước Project) | Câu (bước Xác nhận, nếu khác) | Sau lỗi |
|---|---|---|---|
| `tracked_not_granted` (board vừa bị đặt hạn chế) | "Không mở được quyền xem: admin vừa đổi cài đặt của board này. Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn." (câu sau là nguyên câu gợi ý của 118) | | bỏ nút tự cấp |
| `owner_not_allowed` (owner vừa bị bỏ khỏi danh sách) | "Không mở được quyền xem: owner của board vừa bị bỏ khỏi danh sách admin cho phép. Nhờ admin cấp quyền xem board này cho bạn." | | bỏ nút tự cấp |
| `not_tracked` (board vừa bị gỡ) | "Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Kiểm tra lại nếu muốn thêm board này như board mới." | "Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Thêm project nếu muốn thêm board này như board mới." | bỏ nút tự cấp (bước Xác nhận: xoá lỗi thêm, bật `wizard-add`, UI-2) |
| `already_tracked` (đã được cấp ở nơi khác) | "Bạn đã được cấp quyền xem board này." + link `wizard-self-grant-link` "Mở Backlog của project này" (`/backlog?project=<seq>`, `seq` của thân 409) | | bỏ nút tự cấp |
| `unknown` (mạng, 5xx, `400 invalid_input`/lỗi parse, phản hồi lạ) | "Không mở được quyền xem. Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." | | giữ nút (bấm lại) |

`data-state` của `wizard-self-grant` là `error` khi có dòng lỗi (cả khi đã bỏ nút). Không chữ "hạn chế" trong copy member (Câu 8).

### UI-4. `/admin/projects`: lượt tự cấp trong hàng board và đoạn giải thích
**Đoạn giải thích** (khối `admin-projects-list`, `p.t-meta` muted `data-testid="admin-projects-restricted-help"`, ngay sau câu dẫn khối của 120a, trước `admin-projects-removed`; hiện ở mọi `data-state` trừ `loading`, `error`):
- Phần chung: "Công tắc Hạn chế chặn member tự cấp quyền xem board đó khi dán URL ở Thêm project. Board không hạn chế thì member có quyền Issue Translator tự cấp được nếu owner của board có trong danh sách owner ở khối dưới; mỗi lượt tự cấp hiện dưới tên board. Bật hạn chế không thu hồi quyền đã có: gỡ quyền ở trang Thành viên."
- **Câu cuối (chốt GATE 2 điểm 4, phương án D "Mở sẵn"):** "Board member thêm hạn chế sẵn để chỉ người thêm và admin xem; các board khác không hạn chế sẵn." Đặt sau phần chung, cùng `p`. Một hằng copy `restrictedDefault` (`app/admin/projects/project-list-copy.ts`, cạnh `listCopy`) chỉ có biến thể này; không giữ biến thể (A) hay biến thể A gốc. Câu khớp `defaultRestricted` phía server (D-1): `add_only` → hạn chế; `add_all`, `config_new`, hàng có sẵn → không.

**Lượt tự cấp** (ô Board của `admin-project-row`, **dưới** dòng nguồn "{owner}/{number} · …"; không cột mới, không đụng ô "Thêm bởi"): chỉ render khi `activity` có ≥ 1 mục `self_granted`.
- `div data-testid="admin-project-self-grants"` (cột dọc, `gap: --space-1`, `padding-top: --space-1`).
- Nhãn `span.t-label` muted `id=<tự sinh>`: "Tự cấp quyền xem".
- `ul aria-labelledby=<nhãn>` (không gạch đầu dòng, `margin/padding 0`): **3 lượt mới nhất trước** (sắp theo `at` giảm dần), mỗi lượt `li data-testid="admin-project-self-grant"` một dòng (xuống dòng được): `span.t-ui` tên đăng nhập (`username = null` → "Tài khoản không còn") + `span` muted `aria-hidden="true"` " · " + `<time dateTime={at} title={formatDateTime(at)} className="t-meta">` muted, chữ `formatTime(at, now)` (như "Thêm bởi").
- Còn hơn 3 lượt: `details data-testid="admin-project-self-grants-more"`, `summary.t-meta` (chữ `--ai`, hover gạch chân) "Và {n} lượt khác"; mở ra là `ul` cùng dáng, các lượt còn lại cũng mới nhất trước, mỗi lượt cũng `admin-project-self-grant`.
- Không đánh dấu "mới" từng lượt; chip "Mới" của hàng (`admin-project-new`) hiện khi bất kỳ mục `activity` (cả `self_granted`) `isNew`, cộng dồn suốt lần xem như 120a UI-4 (`newSeqsOf`/`rowIsNew` đã xét mọi mục, không đổi).
- Lịch sử là "đã từng tự cấp" (rủi ro 9a): số ở "Member được xem" vẫn là số đang xem; không thêm chữ giải thích ở hàng.
- Hẹp ≤ 899px: ô Board ở đầu thẻ nên danh sách nằm dưới tên và dòng nguồn, không đổi gì thêm.

### UI-5. Công tắc "Hạn chế" (`admin-project-restricted`) trên mọi hàng
**Vị trí (chốt cùng 120b, 2026-12-17):** ô Thao tác (cột `sr-only` "Thao tác"), dùng chung `div.actionStack` của 120b (cột dọc, `align-items: flex-start`, `gap: --space-2`; ≤ 899px hàng ngang `flex-wrap`, căn trái). Thứ tự DOM trong `actionStack`:
  1. `label` công tắc `admin-project-restricted` (kèm dòng trạng thái) — **mọi** board, kể cả `config` (Câu 4);
  2. `admin-project-restricted-error` (khi lỗi lưu);
  3. `admin-project-close-rule` (120b; chỉ board `app`);
  4. `admin-project-remove` (120a; chỉ board `app`), rồi `ProjectRemoveDialog` khi mở (giữ chỗ như 120b);
  5. `admin-project-config-note` (chỉ board `config`): **dời vào trong** `actionStack`, sau lỗi (cùng `p.t-meta` muted, testid, chữ; `.actions p { margin: 0 }` vẫn áp).

  `actionStack` luôn render (mọi hàng có công tắc): bỏ điều kiện `actions.closeRule || actions.remove` ở `ProjectListBlock.tsx:192`; `rowActions` (120b, `project-list-logic.ts:81–85`) giữ ba cờ. `close-rule-dialog` vẫn render ở cuối khối danh sách (120b), không vào ô.
- **Độ rộng cột: chốt 152px.** Đổi `app/admin/projects/ProjectListBlock.module.css:8` `.cActions { width: 120px; }` → `.cActions { width: 152px; }`, sửa chú thích dòng 21 thành "120b UI-1 + 119 UI-5: công tắc → lỗi → Quy tắc đóng → Gỡ board / ghi chú cấu hình (cột dọc); hẹp: hàng ngang `flex-wrap`, căn trái". Không đổi `.actionStack`, `.cAddedBy` (176px), `.cMembers` (128px). Lý do 152: nội dung ô = 152 − 2 × `--space-3` = 128px; công tắc 36px + `gap` 8px còn 84px cho "Hạn chế" và dòng trạng thái ("Member không tự cấp được" xuống hai dòng `t-meta`); nút "Quy tắc đóng" (120b GATE 2 điểm 8 chọn chữ để vừa một dòng ở 152px) và "Gỡ board" vừa một dòng; spec 120b (D-8, Câu 7) đã ghi giữ 152px của 119. Hệ quả: ở rộng 900px cột Board hẹp thêm 32px (GATE 2 điểm 2 đã nhận; implementer chụp ảnh tự kiểm).
- Hẹp ≤ 899px: hàng ngang `flex-wrap` của `actionStack`: công tắc → (lỗi) → "Quy tắc đóng" → "Gỡ board" / ghi chú, căn trái.

**Phần tử:**
- `label` (flex, `gap: --space-2`, `align-items: flex-start`, `cursor: pointer`) gồm:
  - `input type="checkbox" role="switch" data-testid="admin-project-restricted"` `checked={đang hiện}` `data-restricted="true|false"` (giá trị server đã lưu, như `data-shared` của 115) `aria-label="Hạn chế board {name}"` (`{name}` = `projectName`, như `aria-label` của nút gỡ). Dáng công tắc 115 (36×20px, viền `--border-strong`, nền `--surface-2`; bật: nền và viền `--ai`, núm `--on-ai`; `disabled` mờ 0.7).
  - `span` cột dọc: `span.t-ui` "Hạn chế" (`aria-hidden="true"`, tên truy cập đã có trong `aria-label`); `span.t-meta` muted `role="status"` dòng trạng thái: đã lưu bật "Member không tự cấp được" · đã lưu tắt "Member tự cấp được" · đang lưu "Đang lưu…". Trạng thái luôn có chữ, không chỉ dựa vào màu/vị trí núm.
- **Primitive:** `shared/ui/Switch` (chỉ dáng của `input` 115: nhận `checked`, `disabled`, `onChange`, `aria-*`, `data-*`, không `className`), `SharedScopeBlock` của 115 dùng lại (DOM không đổi: `input type="checkbox" role="switch"`, cùng testid, e2e 115/116 `getByRole("switch")` giữ). Cập nhật bảng `shared/ui` trong `apps/app/web/CLAUDE.md`. GATE 2 điểm 3.

**Hành vi:** bấm (hoặc Space) là gửi ngay `PUT /api/projects/:seq/restricted { restricted: <giá trị mới> }`; không nút Lưu.
- Đang gửi: `checked` = giá trị mới (lạc quan), `disabled`, `aria-busy="true"`, dòng trạng thái "Đang lưu…". Mỗi hàng một lần gửi một lúc; các hàng khác vẫn bấm được.
- Thành công (200 `{ seq, restricted }`): invalidate khoá `["admin","projects","manage"]` (hoặc chờ tín hiệu đẩy của route `write`); `data-restricted`, `checked`, dòng trạng thái theo giá trị đã lưu.
- Lỗi: `checked` về giá trị đã lưu; `p.t-meta role="alert" data-testid="admin-project-restricted-error" data-error-code=<mã>`, chữ `--status-failed`, ngay dưới công tắc trong ô Thao tác; giữ tới lần bấm kế tiếp ở hàng đó hoặc tới khi giá trị đã lưu đổi.

  | `data-error-code` | Câu | Sau lỗi |
  |---|---|---|
  | `project_not_found` | "Không lưu được: board không còn được theo dõi." | làm mới danh sách (hàng biến mất cùng câu) |
  | `unknown` (mạng, 5xx, `invalid_input`, phản hồi lạ) | "Không lưu được, hãy thử lại." | giữ |
  401/403 để `session-expiry` lo.
- Dữ liệu server đổi (tab khác, tín hiệu đẩy) khi hàng không đang gửi → công tắc theo giá trị mới.
- Đổi cờ không đổi chip "Mới", huy hiệu, số member (D-1).
- `ProjectManageRowDto` thêm `restricted: boolean`.

### UI-6. Huy hiệu `admin-projects-new-badge`: câu trình đọc màn hình theo loại mục
- Số hiện (`count`) = `newCount` (cả hai loại; công thức 120a không đổi). Tông `info`, testid, vị trí như 120a UI-5.
- `description` theo số mục `isNew` của từng loại trên mọi board (`n` = loại `added`, `m` = loại `self_granted`):
  - `m = 0`: "{n} board mới do người khác thêm" (**đúng từng chữ 120a**, e2e `120a…:380`).
  - `n = 0`: "{m} lượt tự cấp quyền xem mới".
  - cả hai: "{n} board mới do người khác thêm, {m} lượt tự cấp quyền xem mới".
  - `newCount > 0` mà không đếm được loại nào (loại lạ): câu 120a với `newCount`.
- Huy hiệu tới không tải lại sau lượt tự cấp: `POST /api/projects/self-grant` 2xx phát mọi chủ đề translator (gồm `translator.projects`, D-8) nên query dùng chung làm mới.

### data-testid
- Mới: `wizard-self-grant` (`data-state="ready|granting|error"`), `wizard-self-grant-submit`, `wizard-self-grant-error` (`data-error-code`), `wizard-self-grant-link`, `admin-projects-restricted-help`, `admin-project-self-grants`, `admin-project-self-grant`, `admin-project-self-grants-more`, `admin-project-restricted` (`data-restricted`, `role="switch"`, `checked`), `admin-project-restricted-error` (`data-error-code`). Không testid mới nào bắt đầu bằng `nav-admin-` (e2e 068 AC-1, 120a AC-2 so đúng mảng testid có tiền tố đó).
- Thuộc tính mới trên testid cũ: `wizard-add-error` thêm giá trị `data-error-code="self_grantable"`.
- Dùng lại không đổi: mọi testid của 013b, 118 (`wizard-project-error`, `wizard-project-error-link`, `wizard-member-owners`, `wizard-confirm-visibility-note`, `add-project-page`, …), 120a (`admin-projects-list`, `admin-project-row`, `admin-project-added-by`, `admin-project-members`, `admin-project-new`, `admin-project-remove`, `admin-project-config-note`, `admin-projects-new-badge`, `nav-admin-projects`, …), `backlog-project-title`, `viewing-project-option`.

### Khác nhau giữa A và D (Câu 1, đã chốt D "Mở sẵn")
| Chỗ | (A) mọi board hạn chế sẵn | (D) chỉ board member thêm hạn chế sẵn |
|---|---|---|
| Câu cuối của `admin-projects-restricted-help` (UI-4) | câu (A) | câu (D) |
| Công tắc ban đầu trên `/admin/projects` (dữ liệu) | bật ở mọi hàng, kể cả board admin vừa thêm | tắt ở board `config`, board có sẵn, board admin thêm; bật ở board member thêm |
| Member kiểm URL board `config`/board có sẵn ngay sau khi cài (dữ liệu) | `wizard-project-error` `tracked_not_granted` (copy 118) tới khi admin tắt hạn chế | khối `wizard-self-grant` ngay |
| Member kiểm URL board admin vừa thêm | `tracked_not_granted` tới khi admin tắt hạn chế | khối `wizard-self-grant` |
| Member kiểm URL board member khác thêm | `tracked_not_granted` | `tracked_not_granted` |
| e2e đã khoá | không đỏ | `e2e/specs/118-member-add-board.spec.ts:372–384` đỏ (board `config` `org:fake/1` thành `self_grantable`) |

Mọi phần còn lại (bố cục, copy, testid, trạng thái của UI-1…UI-6) chung cho hai phương án. Nếu "A" là phương án A gốc của analyst (board admin thêm mở sẵn): giao diện vẫn như trên, chỉ đổi câu cuối (biến thể thứ ba ở UI-4) và giá trị ban đầu (board admin thêm tắt).

### Cần duyệt ở GATE 2
1. **Lượt tự cấp nằm trong ô Board** (dưới dòng nguồn), không thêm cột: bảng 120a ở 900–1199px đã hẹp (rộng 900px: cột Board ≈ 140px), thêm cột 176px thì cột Board mất chỗ; ô "Thêm bởi" mang testid `admin-project-added-by` nên không đặt gì vào đó. Phương án: cột mới "Tự cấp" + đổi điểm chuyển sang thẻ lên ≤ 1199px.
2. **Công tắc ở ô Thao tác** (cột 120 → 152px), trên nút gỡ/ghi chú cấu hình, mọi board. Phương án: cột riêng "Hạn chế" (cùng vấn đề độ rộng như điểm 1).
3. **Primitive `Switch` mới ở `shared/ui`** (lần dùng thứ hai sau 115, quy tắc hai lần; 115 chuyển sang dùng, DOM không đổi). Phương án: chép CSS công tắc vào `ProjectListBlock.module.css`, giữ 115 nguyên.
4. **Câu mặc định trong đoạn giải thích** (chỗ duy nhất giao diện khác giữa A và D): mặc định có câu (admin biết vì sao board đang hạn chế). Phương án: bỏ câu cuối, giao diện giống hệt hai phương án. **Đã chốt (2026-12-17, theo câu 1 = Mở sẵn):** giữ câu, biến thể (D) "Board member thêm hạn chế sẵn để chỉ người thêm và admin xem; các board khác không hạn chế sẵn." (hằng `restrictedDefault`, UI-4).
5. **`already_tracked` khi tự cấp:** mặc định câu + link `wizard-self-grant-link` (theo D-10). Phương án: điều hướng thẳng Backlog như thành công (member đã đạt mục đích).
6. **Đua ở bước Xác nhận:** nút tự cấp ngay trong `wizard-add-error`, `wizard-add` vô hiệu khi lỗi là `self_grantable`, `not_tracked` thì bỏ lỗi thêm và bật lại `wizard-add`. Phương án: chỉ câu "Quay lại bước Project để kiểm lại" (thêm hai lần bấm, ít logic hơn).
7. **Lỗi kết thúc bỏ nút tự cấp** (`tracked_not_granted`, `owner_not_allowed`, `not_tracked`, `already_tracked`); `unknown` giữ nút.
8. **Câu `tracked_not_granted` khi tự cấp** = "Không mở được quyền xem: admin vừa đổi cài đặt của board này." + nguyên câu gợi ý của 118; không chữ "hạn chế" (Câu 8).
9. **Ngoài D-10 (giữ hoặc bỏ từng mục):** câu thêm ở câu dẫn trang wizard của member (để member biết dán URL board đồng nghiệp đã thêm); câu của dòng `role="status"` ở bước Project; `wizard-self-grant-link`; `admin-projects-restricted-help`; `admin-project-self-grants-more` (`details`, 3 lượt mới nhất trước + "Và {n} lượt khác"); `data-restricted`; dòng trạng thái dưới công tắc; `admin-project-restricted-error`; câu huy hiệu cho loại lạ.
10. **Không đánh dấu "mới" từng lượt tự cấp**, chỉ chip "Mới" của hàng (luật 120a); lượt mới nhất đứng đầu.
11. **Không đổi câu dẫn trang `/admin/projects`** (đã khoá `118…:78`/`:477`, `120a…:58`/`:302` bằng `toContainText`) dù câu chưa nhắc tự cấp và hạn chế; phần giải thích nằm trong khối. Phương án: thêm một câu **sau** câu cũ (vẫn xanh).
12. **AC cần chỉnh theo Câu 1** (không phải thay đổi giao diện; analyst/orchestrator quyết): AC-4 (công tắc ban đầu từng hàng) theo phương án chọn; với (A) mọi board hạn chế sẵn, AC-1, AC-2, AC-3, AC-5 cần thêm bước admin tắt hạn chế P2 trước khi member kiểm; với (D) re-lock `118…:372–384` (ngoài mục 9). **Đã chốt (2026-12-17, theo câu 1 = Mở sẵn):** AC-4 đổi giá trị ban đầu (tắt ở hàng `config`, P2, OTHER; bật ở P3) và thêm bước mem1 kiểm fake/1 ra `self_grantable`; AC-1, AC-2, AC-3, AC-5 không thêm bước (P2 do admin thêm, không hạn chế); AC-6, AC-7, AC-8 sửa theo D-1; re-lock `118…:372–384` theo mục "Re-lock e2e đã khoá" (user duyệt).

**e2e đã khoá (rà lúc design; rà lại 2026-12-17 sau câu 1 và 120b ở mục "Re-lock e2e đã khoá"):** theo giao diện ở trên, không file nào đỏ ở cả hai phương án; riêng phương án (D) làm đỏ `e2e/specs/118-member-add-board.spec.ts:372–384` qua dữ liệu (`:373` `data-error-code` thành không có `wizard-project-error`, kéo theo `:374–379`; `:384` thân `inspect` thành `{ error: "self_grantable", title: "Fake Project" }`). Đã rà, không đỏ: `118…:269–270` (câu dẫn trang member, `toContainText`, câu mới thêm sau), `118…:276` (`wizard-member-owners` `toHaveText`, không đổi), `118…:280–281` (`wizard-confirm-visibility-note`, câu bước Xác nhận), `118…:477` (câu dẫn `/admin/projects`), `118…:481`, `:486` (`member-owners`, `getByLabel(OWNERS_LABEL)` không trùng `aria-label` công tắc), `118…:582–583`, `:588–590` (admin: không câu member, `already_tracked` có `#1`); `120a…:302–303` (câu dẫn trang, đoạn mới không chứa `OLD_LEAD_TAIL`), `120a…:312–313`, `:508` (heading và câu dẫn khối, đoạn mới ở `p` riêng), `120a…:317–344`, `:503–507` (hàng: `toContainText`, ô `admin-project-added-by` không đổi, `admin-project-members` `toHaveText("1")` trên `span`, `admin-project-config-note` `toHaveText` trên phần tử riêng), `120a…:378–392` (huy hiệu: số, không `svg`, câu khi chỉ có board mới, mảng `nav-admin-*`), `120a…:397–422` (chip "Mới", không lượt tự cấp nào trong 120a), `120a…:465` (focus `h2` sau khi gỡ); `068…:121–125` (mảng `nav-admin-*`); `115`, `116…:1007` (`getByRole("switch")` trong `ai-shared-scope-block`: primitive giữ DOM); `031` AC-10, `052` AC-1/AC-6, `061` AC-7 (member chỉ gọi `POST /api/projects/self-grant` khi bấm; huy hiệu chỉ admin mount); `013b`, `022`, `023`, `048` (admin không nhận `self_grantable`; footer `wizard-add` chỉ vô hiệu với mã đó).

Không tự kiểm được: (a) render thật (sáng/tối, hẹp) của khối `wizard-self-grant` (nút trong `Notice` mặc định), danh sách lượt tự cấp + `details` trong ô Board, công tắc + dòng trạng thái trong cột 152px và trong thẻ ≤ 899px; (b) tương phản `--status-failed` trên `--surface-1` của `Notice` mặc định (theo giá trị token ≥ 4.5:1 cả hai theme, cần nhìn ảnh); (c) số lần tải lại do `self-grant` phát mọi chủ đề translator + `admin.members` (implementer kiểm bằng e2e AC-2).

## Ngoài phạm vi
- Tự cấp từ URL **issue** (117 "Mở issue bằng URL" vẫn trả "không tồn tại" với issue ngoài phạm vi); tự cấp từ màn `/projects` hay danh sách board có sẵn (member không thấy board chưa được cấp).
- Người thêm board tự đặt/bỏ hạn chế; member xin quyền board hạn chế (gửi yêu cầu cho admin).
- Thu hồi quyền khi bật hạn chế; admin thu hồi từng lượt tự cấp trên màn project (dùng màn Thành viên).
- Chuông báo admin (Để sau của epic); kiểm quyền thật trên GHES bằng token của member (Để sau).
- Hiện "Tự cấp" ở màn Thành viên; xoá lịch sử tự cấp bằng tay.
- Sửa quy tắc đóng (120b).

## Câu hỏi mở
(Mỗi câu một mặc định + lý do. **Chạm quyết định sản phẩm của epic:** Câu 1 (giá trị mặc định của cờ: epic nói "cờ do admin đặt", mặc định đề xuất để app đặt sẵn "hạn chế" cho board `config`, board có sẵn và board member thêm; đồng thời là cách giữ QĐ 4 "board mới chỉ người thêm + admin xem"); Câu 2 (thêm một lần bấm so với "dán URL → tự cấp"); Câu 3 trả lời epic mục 12 câu 5 theo đúng mặc định của epic; Câu 7 diễn giải "huy hiệu trên mục Quản trị" cho loại mục mới. Các câu còn lại là cách làm. Câu 2–12 chốt theo mặc định ở GATE 1 (orchestrator uỷ quyền, 2026-12-16); câu 1 user chốt "Mở sẵn" (2026-12-16 23:13Z, ghi 2026-12-17).)
- [x] 1. **Đã chốt (user, 2026-12-16 23:13Z, "1 Mở sẵn"): phương án D "Mở sẵn".** Board nguồn `config`, board có sẵn lúc nâng cấp (migration không `UPDATE`, cột `DEFAULT 0`) và board admin thêm trong app **không hạn chế** (member tự cấp được nếu owner nằm trong danh sách owner admin cho phép); board member thêm **hạn chế**. User duyệt re-lock `118…:372–384`. Hệ quả chấp nhận: ngay khi cài, mọi board đang theo dõi của owner được phép (kể cả board member thêm qua 118 trước khi nâng cấp) tự cấp được tới khi admin bật hạn chế. *Đề xuất ban đầu của analyst (giữ để tra):* **Giá trị mặc định của "board hạn chế":** **mặc định A: board admin thêm trong app (từ 119) mở; board member thêm, board nguồn `config` và mọi board có sẵn lúc nâng cấp hạn chế; admin bỏ/bật từng board trên `/admin/projects`.** Lý do: (a) nâng cấp không mở rộng ngầm ai xem board nào (118 đã chạy, danh sách owner có thể đã gồm owner công ty, board `config` thường đã được admin cấp từng người qua link mời/màn Thành viên); (b) giữ QĐ 4 và câu 118 đã khoá "Board bạn thêm chỉ bạn và admin xem được", người thêm giữ quyền gỡ; (c) không re-lock e2e nào. Hệ quả cần user biết: ngay sau khi cài, **không board nào tự cấp được** cho tới khi admin bỏ hạn chế (hoặc admin thêm board mới trong app). Phương án B: mọi board **thêm trong app** mặc định mở (`config`/có sẵn vẫn hạn chế): đúng tinh thần QĐ 5 hơn với board member thêm, nhưng re-lock `118…:51, :54, :57, :59` (ngoài mục 9) hoặc để câu sai. Phương án C: mọi board mặc định mở (đúng chữ "admin đặt"): re-lock thêm `118…:372–384` (ngoài mục 9), và mở mọi board có sẵn ngay khi cài.
- [x] 2. **Tự cấp ngầm khi Kiểm tra hay một lần bấm:** **mặc định một nút "Xem board này" sau Kiểm tra** (route riêng `POST /api/projects/self-grant`). Lý do: Kiểm tra là thao tác đọc (013b, ADR-0023), member dán thử không nên tự mở quyền; một lần bấm có chủ ý dễ giải thích ở log và màn project; member thấy tên board trước khi mở. Phương án khác: `inspect` tự cấp luôn (ít một lần bấm, nhưng route đọc có tác dụng ghi; đổi mức route).
- [x] 3. **Bật hạn chế có thu hồi quyền đã tự cấp:** **mặc định không** (epic mục 12 câu 5); admin gỡ tay ở màn Thành viên; màn project hiện số member đang xem và các lượt tự cấp. Lý do: thu hồi tự động phải phân biệt quyền tự cấp với quyền admin cấp (cùng bảng `user_project_grant`, không có cột nguồn).
- [x] 4. **Ai đặt cờ, ở đâu:** **mặc định chỉ admin, công tắc trên từng hàng `/admin/projects`, áp cho mọi board kể cả `config`; không thêm ô trong wizard.** Lý do: epic "admin đặt"; wizard 013b của admin giữ nguyên (e2e đã khoá); board `config` cần bật hạn chế được (mặc định không hạn chế, Câu 1 = Mở sẵn).
- [x] 5. **Kiểm tra trả gì cho board tự cấp được:** **mặc định `409 { error: "self_grantable", title }`, không `seq`/`source`.** Lý do: member sắp tự mở được nên lộ tên không thêm rủi ro, giúp member chắc đúng board; `seq` chỉ cần sau khi cấp (route tự cấp trả). Giữ 409 như mọi nhánh "board đã có" của 118. Phương án khác: không trả tên (copy chung chung).
- [x] 6. **Lịch sử tự cấp:** **mặc định bảng mới, mỗi lượt một hàng (tự cấp lại sau khi bị thu hồi là lượt mới), read model trả mọi lượt; gỡ board xoá lịch sử; UI gọn do designer chọn.** Lý do: "Tự cấp + thời điểm" là thông tin báo admin (mục 13 câu 3); bảng quyền của Identity không có thời điểm và không phân biệt nguồn; số lượt bị chặn bởi số member × số lần bị thu hồi (LAN nhỏ). Phương án khác: một hàng mỗi (board, người), ghi đè thời điểm.
- [x] 7. **Huy hiệu:** **mặc định lượt tự cấp tính vào cùng huy hiệu và chip "Mới" của 120a; câu trình đọc màn hình theo loại mục, giữ đúng câu 120a khi chỉ có board mới.** Lý do: một chỗ báo admin như epic; không re-lock 120a `:380`. Phương án khác: huy hiệu riêng cho tự cấp (thêm testid, thêm logic shell).
- [x] 8. **Copy khi board hạn chế:** **mặc định giữ nguyên hai câu `tracked_not_granted` của 118** ("đã được theo dõi… Nhờ admin cấp quyền xem cho bạn."), không nói từ "hạn chế". Lý do: không re-lock (e2e 118 `:64–65` `toContainText`), câu vẫn đúng và đủ để member hành động. Phương án khác: thêm một câu sau (`toContainText` vẫn xanh) "Admin đặt board này là hạn chế."
- [x] 9. **Bước design:** **mặc định đặc tả bằng chữ, không canvas** (như 118, 120a). Lý do: một khối trong wizard có sẵn, nội dung thêm vào hàng bảng có sẵn, một công tắc; không màn mới.
- [x] 10. **Cỡ, lượt:** **mặc định một story cỡ M, hai lượt implementer** (bước 1–6 backend, 7–9 web + docs). Lý do: lớn hơn S–M của roadmap vì lịch sử tự cấp và công tắc admin, vẫn ≈ 1 ngày; tách cờ hạn chế ra story khác thì có một khoảng thời gian tự cấp không có biện pháp chặn (epic mục 7 "không nên cắt").
- [x] 11. **Quyền không ghi được (`no_tool`) khi tự cấp:** **mặc định chấp nhận: lịch sử ghi, quyền không ghi, không lỗi.** Lý do: route `scoped` đã chặn member không có translator ở đầu request (quyền đọc lại mỗi request), chỉ còn khe đua cực hẹp; làm handler ném để rollback phải đổi `GrantProjectToAdder` (đã dùng cho 118 với hành vi "không làm gì"). Phương án khác: handler riêng ném khi `no_tool` (route trả 403).
- [x] 12. **Đua ở bước Thêm** (board vừa được người khác thêm, không hạn chế): **mặc định `AddProject` trả `self_grantable` (không ghi), wizard hiện lỗi ở bước Xác nhận kèm nút tự cấp.** Lý do: một đường ghi duy nhất cho tự cấp; Thêm không tự cấp ngầm. Phương án khác: `AddProject` tự cấp luôn khi đua.

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, kiểm chứng bằng test nêu kèm. Lượt 1: bước 1–6; lượt 2: bước 7–9.)
1. **Domain Tracking.** `TrackedProject.restricted`; `self-grant.ts` (`selfGrantDecision`, `defaultRestricted`). Kiểm: AC-7.
2. **Lưu trữ.** Migration `0038` (cột `restricted` `DEFAULT 0`, không `UPDATE`: hàng có sẵn không hạn chế; bảng `project_self_grant`); `SqliteTrackingRepository`: đọc/ghi `restricted` (`insertProject`, `reactivateProject`, `setProjectRestricted`), `recordSelfGrant`, `listSelfGrants`, `deleteSelfGrantsOf`; `SyncConfiguredProjects` truyền `restricted: false` cho hàng `config` mới, không đụng khi cập nhật/chiếm/theo dõi lại. Kiểm: phần migration/sync của AC-8.
3. **Application Tracking.** `InspectProject` / `AddProject` nhánh `self_grantable` + giá trị cờ theo phạm vi; `SelfGrantProject`; `SetProjectRestricted`; event `ProjectSelfGranted`; `RemoveProject` xoá lịch sử; `projects-line.ts` (D-9). Kiểm: AC-8, AC-9 (phần Tracking), AC-10, AC-13.
4. **Read model.** `ProjectManageQuery`: `activity` thêm `self_granted` (tên qua `ProjectAudience.usernamesOf`), `restricted`. Kiểm: AC-11.
5. **Composition root.** Nhánh thật và fake: `wireProjectSelfGrantedGrant` → `GrantProjectToAdder`; deps `selfGrantProject`, `setProjectRestricted` (nhánh thật giữ log). Kiểm: AC-9 (wiring, rollback, nhánh thật trong `composition-root.test.ts`), typecheck.
6. **HTTP.** `inspect`/`add` ánh xạ `self_grantable`; `POST /api/projects/self-grant` (`scopedRoute`); `PUT /api/projects/:seq/restricted` (`write`, không nuốt `PUT /api/projects/manage/seen`); bảng route; tín hiệu đẩy (`route-signals.ts`: `admin.members` cho self-grant). Kiểm: AC-12.
7. **Web translator.** `api.ts` mã `self_grantable`, `not_tracked`; khối `wizard-self-grant` ở bước Project + `wizard-self-grant-error`; nhánh `self_grantable` của `wizard-add-error`; invalidate + điều hướng sau khi cấp. Kiểm: AC-14 (phần wizard), e2e AC-1, AC-3…AC-5.
8. **Web Quản trị.** Hàng board: danh sách lượt tự cấp, công tắc Hạn chế (`PUT …/restricted`, lỗi tại chỗ); câu huy hiệu theo loại mục (`project-list-copy.ts`, `projectsNewBadge`); chip "Mới" theo mọi loại mục; ô Thao tác theo UI-5 (`actionStack` luôn render, thứ tự công tắc → lỗi → quy tắc đóng → gỡ/ghi chú, `.cActions` 152px). Kiểm: AC-14, e2e AC-2…AC-4; chạy toàn bộ e2e đã khoá (AC-6).
9. **Docs.** Sửa draft cũ theo câu 1 = Mở sẵn (analyst không sửa ở lượt 2026-12-17, ngoài phạm vi được giao): `docs/domain/bounded-contexts/tracking.md:16` ("hàng có sẵn = hạn chế", "tạo hàng `config` → hạn chế"), `docs/domain/ubiquitous-language.md:79` (câu "Mặc định: …"), ADR-0053 `:74` ("Re-lock: không …" → re-lock `118…:372–384` đã duyệt). ADR-0057 → trạng thái do user/orchestrator chốt, mục "Ghi nhận khi triển khai"; ADR-0053 "Bổ sung 119" bỏ chữ draft; ADR-0055, ADR-0056 mục "Để mở" trỏ ADR-0057; `tracking.md`, `identity-access.md`, `context-map.md`, UL bỏ chữ "draft 119"; hướng dẫn tool translator (bảng kiểm Quyền: tự cấp, board hạn chế); `docs/operations/README.md` (dòng log mới); `apps/app/src/CLAUDE.md` (route `scoped` hiện có) nếu file liệt kê.

### Bảng kiểm Windows (thủ công, không chặn merge)
1. Sau khi cài, `/admin/projects`: mọi board có sẵn (kể cả board Cấu hình và board member đã thêm qua 118) hiện "Hạn chế" tắt; board member thêm sau khi cài hiện bật sẵn. Admin bật rồi tắt lại một board có sẵn → log `[projects] RESTRICTED project=<n> value=1 by=<id>` rồi `value=0` (thật sự dùng: bật cho board cần giữ kín).
2. Member (máy LAN) chưa được cấp board đó dán URL ở "Thêm project" → thấy khối "Xem board này", log `INSPECT SELF_GRANTABLE`, không dòng `INSPECT OK/FAIL` (không gọi `gh`); bấm → mở Backlog của board, log `SELF_GRANT project=<n> by=<id>`.
3. Admin thấy huy hiệu trên mục "Project", hàng board có lượt tự cấp của member + giờ; màn Thành viên có board trong quyền của member.
4. Admin bật lại "Hạn chế"; member khác dán URL → "Nhờ admin cấp quyền xem"; member đã tự cấp vẫn xem được.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 14 AC (5 e2e mới, 1 khoá bằng e2e đã có không sửa, 8 unit/integration), Cần UI có (đề xuất đặc tả bằng chữ, không canvas, Câu 9). Cỡ M (trên S–M của roadmap: thêm lịch sử tự cấp + công tắc admin), hai lượt implementer. ADR-0057 Proposed (cờ `restricted` + mặc định theo đường ghi, `selfGrantDecision`, `SelfGrantProject` + event `ProjectSelfGranted` → `GrantProjectToAdder` dùng lại, bảng `project_self_grant`, `activity` loại `self_granted`, 2 route mới + mã 409 `self_grantable`); ADR-0053 "Bổ sung 119" (draft); draft UL, `tracking.md`, `identity-access.md`, `context-map.md`. **Không re-lock** theo mặc định Câu 1, 7, 8 (board `config` và board member thêm mặc định hạn chế nên 118 AC-3 `:372–384` và câu "chỉ bạn và admin xem được" `:51–59` giữ xanh; câu huy hiệu 120a `:380` giữ khi chỉ có board mới). Phương án B/C của Câu 1 re-lock ngoài mục 9 (liệt kê ở mục Re-lock). 12 câu hỏi mở; chạm epic: Câu 1 (mặc định của cờ, giữ QĐ 4), Câu 2 (một lần bấm), Câu 3 (= epic 12.5), Câu 7 (huy hiệu). Rủi ro: mục 10 dòng 1 của epic áp cho tự cấp; ngay sau khi cài không board nào tự cấp được tới khi admin bỏ hạn chế; màn Thành viên "ghi sau thắng" xoá được quyền tự cấp |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (uỷ quyền) câu 2–12 theo mặc định analyst (một lần bấm sau Kiểm tra; bật hạn chế không thu hồi; chỉ admin đặt cờ trên `/admin/projects`; Kiểm tra trả `title`; lịch sử mỗi lượt một hàng, gỡ board thì xoá; huy hiệu dùng chung; giữ copy `tracked_not_granted`; design bằng chữ; một story M hai lượt; chấp nhận ca `no_tool`; `AddProject` trả `self_grantable` không ghi). **Câu 1 (mặc định của cờ hạn chế) chờ user**: phương án A của analyst để app đặt sẵn "hạn chế" cho board config và board có sẵn, lệch chữ "do admin đặt" của epic QĐ 5; phương án sát epic (board config, board có sẵn, board admin thêm mở; board member thêm hạn chế để giữ QĐ 4) làm đỏ `e2e/specs/118-member-add-board.spec.ts:372–384` (ngoài mục 9). Spec approved trừ câu 1. |
| 2 Design | 2026-12-16 | designer: đặc tả bằng chữ, không canvas (UI-1…UI-6): khối `wizard-self-grant` ở bước Project của member (`Notice` mặc định, tên board, hai câu, nút "Xem board này" `wizard-self-grant-submit`, `data-state` ready/granting/error; thành công → `/backlog?project=<seq>`); đua ở bước Xác nhận: `wizard-add-error` `self_grantable` kèm cùng nút, `wizard-add` vô hiệu; `wizard-self-grant-error` theo mã (`tracked_not_granted` chứa nguyên câu 118, `owner_not_allowed`, `not_tracked`, `already_tracked` + `wizard-self-grant-link`, `unknown` giữ nút); `/admin/projects`: lượt tự cấp trong ô Board (`admin-project-self-grants`, 3 mới nhất + `details` "Và {n} lượt khác"; ô "Thêm bởi" không đổi), công tắc `admin-project-restricted` (`role="switch"`, `data-restricted`, dòng trạng thái có chữ, lưu ngay, lỗi `admin-project-restricted-error`) trong ô Thao tác của mọi hàng, đoạn `admin-projects-restricted-help`; câu huy hiệu theo loại mục (giữ đúng câu 120a khi chỉ có board mới). Đề xuất primitive `shared/ui/Switch` (lần dùng thứ hai sau 115). Giao diện chung cho phương án A và D của Câu 1; khác duy nhất một câu trong `admin-projects-restricted-help` (+ dữ liệu: công tắc ban đầu, board nào cho tự cấp). 12 điểm GATE 2. e2e đã khoá: giao diện không làm đỏ file nào; phương án D làm đỏ `e2e/specs/118-member-add-board.spec.ts:372–384` qua dữ liệu |
| GATE 2 | 2026-12-16 | orchestrator tự duyệt (uỷ quyền) điểm 1–3, 5–11 theo mặc định designer (lượt tự cấp trong ô Board; công tắc trong ô Thao tác; primitive `shared/ui/Switch`, 115 chuyển sang dùng, DOM không đổi; `already_tracked` hiện câu kèm link; nút tự cấp trong `wizard-add-error` khi đua; chỉ `unknown` giữ nút; copy `tracked_not_granted` không chữ "hạn chế"; nhận các phần ngoài D-10; không chip mới từng lượt; không đổi câu dẫn trang). Điểm 4 và 12 theo câu 1, chờ user. |
| GATE 1 câu 1 + GATE 2 điểm 4, 12 | 2026-12-17 | user trả lời câu 1 (2026-12-16 23:13Z, "1 Mở sẵn"): board `config`, board có sẵn (migration `0038` không `UPDATE`, `DEFAULT 0`) và board admin thêm không hạn chế; board member thêm hạn chế; user duyệt re-lock `118…:372–384`. analyst/designer cập nhật: D-1 (bảng mặc định, migration), AC-4 (công tắc ban đầu + bước mem1 kiểm fake/1 ra `self_grantable`), AC-6 (thêm 120b, ghi re-lock), AC-7, AC-8 (mặc định config, migration); GATE 2 điểm 4 = câu (D) của `admin-projects-restricted-help` (hằng `restrictedDefault`), điểm 12 theo câu 1; mục Re-lock: chèn 3 dòng (admin `PUT /api/projects/1/restricted { restricted: true }`) trước `118…:372`, giữ nguyên `:372–384`; rà lại e2e đã khoá (kể cả 120b): không file nào khác đỏ. UI-5: ô Thao tác dùng chung `actionStack` của 120b, thứ tự công tắc → `admin-project-restricted-error` → `admin-project-close-rule` → `admin-project-remove` / `admin-project-config-note` (ghi chú dời vào `actionStack`), `.cActions` 120 → 152px. Migration vẫn `0038` (120b không thêm migration). ADR-0057 cập nhật Lựa chọn 1 (e), QĐ 1, 2, Hệ quả. 14 AC (5 e2e mới, 1 e2e đã khoá kèm một re-lock, 8 unit/integration). Spec `approved`. |
| 3 e2e | 2026-12-17 | e2e-writer: `e2e/specs/119-member-self-grant-board.spec.ts`, 5 test (AC-1…AC-5, mỗi AC một test), không harness/fake mới. Copy, testid, mã lỗi theo UI-1…UI-6 (khối `wizard-self-grant`, `wizard-self-grant-error` `tracked_not_granted`/`not_tracked` bước Project, `admin-project-self-grant(s)`, công tắc `admin-project-restricted` + dòng trạng thái + `aria-label`, câu cuối `admin-projects-restricted-help` phương án D, câu huy hiệu khi chỉ có lượt tự cấp). Bỏ khẳng định "không gọi GitHub" của AC-1 (harness không đếm lần gọi `GitHubGateway` theo board; khoá bằng unit AC-8, AC-9 như spec cho phép); không khẳng định `?project=2` còn trên URL (route Backlog bỏ `project` sau khi áp, 048), thay bằng `/backlog` + `backlog-project-title` + `GET /api/viewing-project`. Re-lock 118 (user duyệt 2026-12-16 23:13Z): chèn 3 dòng trước `118…:372` (admin `PUT /api/projects/1/restricted { restricted: true }`), chú thích `:9` thêm "(board hạn chế, 119)"; không sửa dòng khác, không e2e đã khoá nào khác. Không `e2e:lock` (orchestrator chạy). Chỉ kiểm được typecheck + `playwright test --list` (không có trình duyệt Playwright trên máy). |
| 4–5 Implement + verify | 2026-12-17 | implementer, hai lượt. **Lượt 1 (bước 1–6, backend, `e7fcd32`…`fcc5562`):** domain `self-grant.ts` (`selfGrantDecision`, `defaultRestricted`), migration `0038` (cột `restricted DEFAULT 0` không `UPDATE`, bảng `project_self_grant`), `InspectProject`/`AddProject` nhánh `self_grantable`, `SelfGrantProject`, `SetProjectRestricted`, event `ProjectSelfGranted` → `GrantProjectToAdder` (composition root, thật + fake), `RemoveProject` xoá lịch sử, read model `restricted` + `self_granted`, route `POST /api/projects/self-grant` (`scoped`) và `PUT /api/projects/:seq/restricted` (`write`), log D-9. **Lượt 2 (bước 7–9, web + docs):** wizard: khối `wizard-self-grant` ở bước Project (`Notice` mặc định, `data-state`, nút `wizard-self-grant-submit`, `wizard-self-grant-error` theo mã, `wizard-self-grant-link`), nhánh đua `wizard-add-error` `self_grantable` (nút tự cấp trong hộp, `wizard-add` vô hiệu, `not_tracked` xoá lỗi thêm), câu dẫn member thêm câu sau câu 118; `/admin/projects`: `admin-projects-restricted-help` (hằng `restrictedDefault` Mở sẵn), lượt tự cấp trong ô Board (3 mới nhất + `details`), công tắc `admin-project-restricted` (primitive mới `shared/ui/Switch`, 115 dùng lại, DOM không đổi) + dòng trạng thái + `admin-project-restricted-error` trong `actionStack` của mọi hàng (thứ tự công tắc → lỗi → quy tắc đóng → gỡ / ghi chú cấu hình, `.cActions` 152px), câu huy hiệu theo loại mục. Docs: ADR-0057 Accepted + "Ghi nhận khi triển khai (119)", ADR-0053 Bổ sung 119 (route `scoped` thứ chín, re-lock 118), ADR-0055/0056 "Để mở", bỏ chữ draft và sửa mặc định cũ ở `tracking.md`, UL, `context-map.md`, `identity-access.md`, bảng log `docs/operations/README.md`, hướng dẫn tool translator, `apps/app/web/CLAUDE.md`, `apps/app/src/CLAUDE.md`. Kiểm cục bộ lượt 2: `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh (494 file, 7235 test; 32 unit web mới; lock OK 73 file). Không chạy được e2e (máy không có trình duyệt Playwright): e2e 119, 118, 120a, 120b chỉ rà bằng đọc |
| 6 Review + 7 Đóng | 2026-12-17 | reviewer APPROVE (HEAD 7e27ae3; 7235 test, CI xanh cả e2e trên 7e27ae3, gồm 119 và bản re-lock 118). Should-fix: dòng `SELF_GRANT FAIL reason=internal` chưa có test và chưa vào bảng log (đã thêm test nhánh thật, bảng log `docs/operations/README.md`, ADR-0057; f3edb2b). Nit để lại: `SetProjectRestricted.run(seq, restricted)` không nhận `by` (chỉ dùng cho log ở composition root, lệch chữ D-1/AC-10); `ConfirmStep.tsx` import phần tự cấp từ `ProjectStep.tsx`; hai lượt tự cấp gần như cùng lúc của một member có thể ghi 2 hàng lịch sử (quyền không trùng, web chặn bấm hai lần); `PUT /api/projects/abc/restricted` thân sai trả 400 thay vì 404. |
