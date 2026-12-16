# 120b — Người thêm / admin sửa quy tắc đóng của board

- Trạng thái: approved
- Tool: translator
- Context: **Tracking** (quyết định thuần quyền sửa, use case `ChangeCloseRule` + `InspectCloseRule`, áp quy tắc mới ở chu kỳ poll kế tiếp); HTTP translator (2 route `scoped` mới); web translator (feature mới hộp sửa quy tắc đóng, nút ở đầu Backlog cho member là người thêm); web khu Quản trị (`/admin/projects`: nút mở hộp trong ô Thao tác của hàng board)
- Cần UI: **có** (một hộp sửa quy tắc đóng dùng chung admin/member, một nút trong hàng board của `/admin/projects`, một nút ở đầu Backlog). Mục UI để trống chờ bước design (GATE 1 Câu 9: đặc tả bằng chữ, không canvas, như 118/120a/119)

> **Nguồn:** dòng 120b của `docs/product/roadmap.md` (dòng 254: "Người thêm / admin sửa quy tắc đóng (field Status, giá trị đóng); cắt được", Tracking, UI có, cỡ S–M, phụ thuộc 120a); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 4 (dòng 11: "người thêm sửa được quy tắc đóng và gỡ board khi không còn ai khác (ngoài admin) được xem"), dòng "Trả lời mục 13" câu 2 (dòng 13: tách 120 thành 120a / **120b (sửa quy tắc đóng, cắt được)**), dòng cuối Nhật ký (dòng 15: thứ tự 120a → 119 → 120b); mục 5 dòng 53 ("Chưa có … sửa quy tắc đóng sau wizard (không route nào ngoài `POST /api/projects/inspect`, `POST /api/projects`)"); mục 6 M4 dòng 104 ("**Sửa quy tắc đóng** (field Status / giá trị đóng) cho admin và người thêm", Tracking, UI có, S–M, phụ thuộc 120a); mục 7 dòng 131 (đường cắt: "Admin gỡ rồi thêm lại board để đổi quy tắc"); mục 8 dòng 142 (ADR D cho 118–120b, bổ sung ADR-0023, ADR-0021, ADR-0031); mục 9 (không có dòng 120b); mục 12 câu 6 dòng 174 ("Sửa quy tắc đóng thì tính lại `ProjectIssue.closed` ngay hay ở chu kỳ poll sau?").
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `758ec90`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/skills/feature/SKILL.md`, `docs/features/_template.md`; epic member-self-serve (toàn bộ), roadmap dòng 240–256; spec 120a (Hiện trạng, Phản biện, D-1…D-10, Re-lock, UI-1…UI-6, Ngoài phạm vi), spec 119 (đầu spec, D-1, D-8, UI-4, UI-5, data-testid, GATE 2, migration `0038`), spec 118 (Phản biện mục 10); ADR-0053 (mục lục), ADR-0056 (mục lục, "Để mở" dòng 65: "Sửa quy tắc đóng trên màn project (120b)"); `docs/domain/ubiquitous-language.md` (dòng 11, 12, 16, 26, 45, 62, 63), `bounded-contexts/tracking.md` (invariant 118/120a/119). Code: `tools/translator/contexts/tracking/domain/{close-rule.ts, suggest-close-rule.ts, effective-closed.ts, tracking-decision.ts, issue.ts (dòng 1–80), project-removal.ts (dòng 1–57)}`, `application/{poll-cycle.ts (toàn bộ), poll-round.ts (dòng 1–80), add-project.ts, inspect-project.ts, sync-configured-projects.ts}`, `infrastructure/sqlite-tracking-repository.ts` (các dòng có `status_field`/`closed_statuses`), migration `0010-project-issue.sql`; `tools/translator/http/translator-api.ts` (dòng 375–490); `server/api-route.ts` (dòng 1–40); `composition-root.ts` (dòng 1405, 1507–1515, 1583–1593); `tools/translator/queries/backlog.ts` (dòng 14–126, chỗ có `closed`/`addedByMe`); `tools/translator/test-harness/fakes.ts` (`describeProject`, `failNext`); web `tools/translator/features/add-project/{rules-form.ts, RulesStep.tsx}` + danh sách file, `features/backlog/BacklogRow.tsx` (`data-closed`), `app/admin/projects/` (danh sách file), `apps/app/web/CLAUDE.md` (luật import feature, mục 120a); e2e `e2e/support/harness.ts` (`SeedIssue`, `ProjectSpec`, `BoardSeed`, danh sách hàm), `120a-admin-projects-remove-board.spec.ts` (dòng 217–247, 296–346, các dòng `toHaveText`/`toHaveCount`/`toEqual`), `118-member-add-board.spec.ts` (dòng có `backlog-add-project`), `023-board-backlog.spec.ts` (dòng 114–120, 199–239), `117-…` dòng 361, 371, `031-…` dòng 219; `grep -l "wizard-rules-"` trên `e2e/specs/`.
>
> **Đọc thêm khi cập nhật theo GATE 1 (2026-12-16, HEAD `8e964e1`):** `apps/app/src/tools/translator/contexts/tracking/domain/project-removal.ts` (toàn bộ: `ProjectRemovalDenial`, `ProjectAudienceOf`, thứ tự của `projectRemovalDecision`), `application/project-audience.port.ts` (`ProjectAudience`, `NO_AUDIENCE`), `application/remove-project.ts` (dòng 1–110: `audience.audienceOf([project.id]).get(project.id) ?? NO_AUDIENCE`, dùng cả trong `RemoveProject` lẫn `PreviewProjectRemoval`), `apps/app/src/contexts/identity-access/application/read-project-audience.ts` (dòng 16: `memberIds` gồm member đang khoá); web `features/project-removal/{project-removal-logic.ts (`canRemoveFromBacklog`, `removeErrorIsFinal`), project-removal-copy.ts (`denied.shared_with_others`, `errors.shared_with_others`)}`, `features/backlog/BacklogPage.tsx:124`; spec 120a AC-6 (dòng 158–166), UI-6 (dòng 359–363); e2e `120a-admin-projects-remove-board.spec.ts:575–632` (AC-6: hộp `denied` `shared_with_others`, nút Huỷ thành "Đóng", link mời tạo bằng `POST /api/admin/invites`).

## User story
- Là **admin**, tôi muốn sửa field Status và các giá trị coi là đã đóng của một board app đang theo dõi, để sửa quy tắc đặt sai lúc thêm (hoặc board đổi cột trên GitHub) mà không phải gỡ rồi thêm lại board (mất dữ liệu, lấy mốc lại).
- Là **member đã thêm một board**, tôi muốn tự sửa quy tắc đóng của board đó, để issue ở cột "xong" của nhóm không còn hiện là đang mở (và không bị dịch, báo) mà không phải nhờ admin.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Quy tắc đóng** (`CloseRule { statusField, closedStatuses }`, `domain/close-rule.ts`) lưu ở hai cột của `tracked_project`: `status_field TEXT NOT NULL DEFAULT 'Status'`, `closed_statuses TEXT NOT NULL DEFAULT '[]'` (JSON mảng tên option) — migration `0010-project-issue.sql` dòng 3–4. `TrackedProject extends CloseRule`. "Không dùng field" được lưu là `{ statusField: "Status", closedStatuses: [] }` (`toCloseRule(null, [])`, `suggest-close-rule.ts`); khi `closedStatuses` rỗng thì quét không đọc field (`scanStatusField` trả `null`).
- **Ghi quy tắc** hiện chỉ có ba đường: wizard thêm board (`AddProject` → `insertProject` / `reactivateProject` với `toCloseRule(input.statusField, input.closedStatuses)`; `statusField = null` mà có `closedStatuses` → `invalid closed_without_field`), đồng bộ cấu hình (`SyncConfiguredProjects` → `updateProjectConfig` khi quy tắc của `config.json` khác hàng đang lưu, **mỗi lần khởi động**, chỉ hàng `source = config`), và theo dõi lại. Không route nào sửa quy tắc sau khi thêm (epic mục 5 dòng 53).
- **Áp quy tắc** chỉ ở chu kỳ poll: `PollRound` đọc `ConfiguredProjects.list()` (DB) **mỗi đầu vòng** và dựng `PollCycle` mới với `project` (gồm `CloseRule`) của hàng (`poll-round.ts` dòng 5–8, 38–40). Trong chu kỳ: `trackingDecision` tính `closedHere = isIssueClosed(stamp, project)` cho **mọi** issue của lần quét (`tracking-decision.ts:44`); pha ghi gọi `recordMembership` cho mọi issue đã lưu (kể cả quyết định `unchanged`, `skip_closed`), ghi `project_issue.closed` và đóng hiệu lực `issue.closed` khi khác (`poll-cycle.ts:204–206, 258–266`). Vậy quy tắc mới tự được áp cho toàn board ở **vòng poll kế tiếp**, không cần code tính lại riêng.
- **App không lưu Status của từng issue**: chỉ `project_issue.closed` (đã áp quy tắc) và `issue.closed` (đóng hiệu lực); `issue_card` chỉ có repo, number, url, title, `ghUpdatedAt`. Tính lại `closed` "ngay" khi lưu quy tắc là không làm được nếu không gọi GitHub (quét board) trong request.
- **Chu kỳ đang chạy** giữ quy tắc đã đọc lúc dựng (`deps.project`); pha ghi đọc lại hàng project (`ensured`, 120a) nhưng không đọc lại quy tắc. Đổi quy tắc giữa chu kỳ → chu kỳ đó ghi theo quy tắc cũ, vòng sau sửa.
- **Đánh thức poll**: nhánh thật có `scheduler.wake()` (`composition-root.ts:1592`, sau khi thêm board): chạy vòng mới ngay, đang chạy thì gộp thành một vòng ngay sau. Nhánh fake (`composition-root.ts:1405`) không có scheduler: vòng chỉ chạy khi `harness.runPoll()`.
- **Không có event "đóng/mở"**: issue chuyển đóng chỉ đổi cờ; worker dịch bỏ qua job của issue đóng khi tới lượt (`translation-worker.ts:342`, lý do `closed`). Issue chuyển mở theo quy tắc mà mốc GitHub không đổi → quyết định `unchanged` → không lấy chi tiết, không event (issue chỉ có mốc vẫn chỉ có mốc).
- **Danh sách field/option của board** lấy bằng `GitHubGateway.describeProject(ref)` (`singleSelectFields`), như bước Kiểm của wizard (`InspectProject`, trả kèm `suggestCloseRule`). Route `POST /api/projects/inspect` là `POST` dù không ghi DB vì chạy lệnh ngoài theo yêu cầu (`translator-api.ts:376`). Fake: `describeProject` trả một field single select (option theo `seedBoard.statusOptions`), lỗi theo `harness.failGitHub` (`fakes.ts:181`).
- **Wizard, bước "Cột đã đóng"**: logic thuần `features/add-project/rules-form.ts` (`initialRules`, `selectField`, `toggleOption`, `rulesPayload`, `rulesSummary`) và component `RulesStep.tsx` (testid `wizard-rules-field`, `wizard-rules-field-choice`, `wizard-rules-field-none`, `wizard-rules-option`). Bốn e2e đã khoá dùng `wizard-rules-*`: `013b-project-wizard.spec.ts`, `048-single-viewing-project.spec.ts`, `118-member-add-board.spec.ts`, `120a-admin-projects-remove-board.spec.ts`.
- **Màn project của admin** (120a): `/admin/projects`, khối `admin-projects-list`, hàng `admin-project-row` (`data-seq`, `data-source`), ô Thao tác (`span.sr-only` "Thao tác", 120px) chứa `admin-project-remove` (board `app`) hoặc `admin-project-config-note` (board `config`). **119 (đang làm, chưa có code)** đổi ô Thao tác: rộng **152px**, công tắc `admin-project-restricted` (+ dòng trạng thái, `admin-project-restricted-error`) **trên** nút gỡ / ghi chú cấu hình, mọi board; lượt tự cấp `admin-project-self-grants` trong ô Board dưới dòng nguồn; đoạn `admin-projects-restricted-help` sau câu dẫn khối; migration `0038`, ADR-0057 (119 spec UI-4, UI-5, D-1, D-8).
- **Backlog** (120a UI-6): đầu Backlog có nhóm hành động bên phải gồm `backlog-add-project` rồi `backlog-remove-project` (chỉ member là người thêm: `project.addedByMe` của `GET /api/backlog`, `!useIsAdmin()`). Backlog đếm mở/đóng theo **đóng trên board** (`backlog-count-closed`, `data-closed` trên `backlog-row`).
- **Route:** `scoped` nhận `POST`/`PUT`/`DELETE`, không `GET`; handler bắt buộc kiểm phạm vi (ngoài phạm vi = 404 như không tồn tại; ADR-0053). `projectSeqOf(c)` có sẵn (`translator-api.ts:181`). Tín hiệu đẩy của `scoped` 2xx: mọi chủ đề translator (ADR-0053 QĐ 5).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 4 và mục 13 câu 2. 120a đã ghi "Sửa quy tắc đóng (120b)" ở Ngoài phạm vi; 119 cũng vậy. Không story khác sửa quy tắc đóng. Đường cắt (epic dòng 131) vẫn đúng: không làm 120b thì gỡ rồi thêm lại.
2. **"Tính lại ngay" không làm được rẻ** (epic mục 12 câu 6): app không lưu Status từng issue, nên "ngay" nghĩa là gọi `gh` quét board trong request (chậm với board lớn, lỗi GitHub lẫn vào lỗi lưu, đua với chu kỳ đang chạy). Đường poll đã tính lại mọi issue của lần quét theo quy tắc của hàng. Đề xuất: **áp ở chu kỳ poll kế tiếp + nhánh thật `wake()` ngay sau khi lưu thay đổi** (Câu hỏi 1). Hệ quả phải nói rõ trên UI: Backlog/Inbox đổi sau lần quét kế tiếp, không phải lúc bấm Lưu.
3. **QĐ 4 đọc được hai cách**: "người thêm sửa được quy tắc đóng và gỡ board khi không còn ai khác (ngoài admin) được xem" — điều kiện "không còn ai khác" gắn với cả hai hay chỉ gỡ? Dòng roadmap/epic của 120b ("cho admin và người thêm") không kèm điều kiện; sửa quy tắc đảo lại được, không xoá dữ liệu. Nhưng nó đổi Backlog/Inbox và việc dịch/báo của **mọi** người xem board. **Đã chốt ở GATE 1 (Câu 2): đọc sát chữ QĐ 4**: điều kiện "không còn ai khác (ngoài admin) được xem" áp cho **cả** sửa quy tắc đóng, giống hệt điều kiện gỡ board của 120a (cùng `ProjectAudience`, cùng lý do `shared_with_others`; tính member đang khoá và link mời còn hiệu lực). Người thêm mà board đã chia sẻ thì nhờ admin sửa; admin (phạm vi `all`) sửa được bất kể người xem. User có thể nới sau (khi đó chỉ bỏ một bước trong D-1 và đổi AC-4).
4. **Board nguồn `config`**: `SyncConfiguredProjects` ghi đè quy tắc mỗi lần khởi động khi khác `config.json` → sửa từ UI sẽ bị hoàn tác lặng lẽ. Đề xuất: **không sửa từ UI** (như gỡ ở 120a), admin sửa `config.json` (Câu hỏi 3).
5. **Issue "mở ra" do đổi quy tắc** (bỏ bớt cột đóng): issue chỉ có mốc (đã thấy đóng lúc lấy mốc hoặc lúc phát hiện) vẫn chỉ có mốc, không báo, không tự dịch (quyết định `unchanged`, không event). Đúng tinh thần "issue cũ không được báo" (120a UI-3); người xem bấm "Tải nội dung" ở Backlog như dòng chỉ có mốc khác (117). Phương án khác (coi là issue mới → báo hàng loạt) tốn dịch và gây ồn. Đề xuất giữ hiện trạng, chỉ khoá bằng test (Câu hỏi 4). Ngược lại issue "đóng lại" do thêm cột đóng: job chờ của nó bị worker bỏ qua khi tới lượt (hiện trạng), không huỷ chủ động.
6. **Đóng hiệu lực xuyên board**: sửa quy tắc của P2 đổi `issue.closed` của issue cũng nằm trên P1 (đóng hiệu lực = đóng trên mọi board đang tính). `recordMembership` đã tính lại; Backlog của P1 (đếm theo **đóng trên board** của P1) không đổi. Chỉ cần test, không code mới.
7. **Tên field/option đã lưu không còn trên board** (đổi tên cột trên GitHub): poll hiện cảnh báo `status_field_missing` / coi option không khớp là mở. Hộp sửa phải cho thấy giá trị đã lưu không còn (để người dùng chọn lại) chứ không lặng lẽ bỏ (Câu hỏi 10 nhỏ, mặc định ở D-6).
8. **Không cần migration, không cần ADR mới.** Quy tắc đã có cột; không thêm lịch sử "ai sửa, lúc nào" (chỉ dòng log). Quyết định của 120b (quyền sửa, board `config`, lúc áp) ghi thành mục "Bổ sung 120b" ở ADR-0056 (Accepted; "Để mở" dòng 65 đã nêu 120b) và thêm route vào danh sách route `scoped` của ADR-0053 khi implement. Migration `0039` và ADR-0058 **không dùng** (Câu hỏi 11).
9. **Tránh đụng 119 ở ô Thao tác** của `/admin/projects`: nút sửa quy tắc là phần tử **riêng**, testid riêng (`admin-project-close-rule`), không lồng trong `label` của công tắc 119, không thay hay đổi chữ nút gỡ / ghi chú cấu hình của 120a; đặt giữa khối công tắc 119 (kể cả `admin-project-restricted-error`) và nút `admin-project-remove`; không có ở board `config` (D-8, Câu hỏi 7).
10. **Cỡ: S–M (≈ 0,75–1 ngày)**, khớp roadmap. Backend (quyết định thuần, 2 use case, 2 route, log, `wake`) ≈ S; web (tách phần chọn field/cột của wizard thành phần dùng chung, hộp sửa 5 trạng thái, 2 nút) ≈ S–M. **Hai lượt implementer** (bước 1–4, 5–7). Không đề xuất tách.

## Quyết định thiết kế (đã chốt ở GATE 1, 2026-12-16)

### D-1. Quyết định quyền sửa (Tracking domain, thuần)
- `closeRuleEditDecision(project: { source, addedBy }, editor: { userId, scope }, audience: ProjectAudienceOf)` → `{ ok: true }` | `{ ok: false, reason: "config_project" | "not_adder" | "shared_with_others" }`. `ProjectAudienceOf` (`{ memberIds, activeInviteCount }`) là kiểu có sẵn của 120a (`domain/project-removal.ts`), đọc qua port `ProjectAudience` (`application/project-audience.port.ts`, không đổi). Đặt cạnh `projectRemovalDecision` (file `domain/project-removal.ts` hoặc file mới `domain/close-rule-edit.ts`: implementer chọn).
- Thứ tự (**giống hệt `projectRemovalDecision`**, GATE 1 Câu 2): `source = config` → `config_project` (mọi vai trò) → phạm vi `all` → ok → `addedBy?.userId !== editor.userId` (kể cả `addedBy = null`) → `not_adder` → `audience.memberIds` có id khác `editor.userId` hoặc `audience.activeInviteCount > 0` → `shared_with_others` → ok.
- "Người xem khác" tính đúng như 120a D-6: `memberIds` = tài khoản vai trò `member` có hàng quyền board (tool `translator`), **kể cả đang khoá**; `activeInviteCount` = số link mời còn hiệu lực có board trong quyền mẫu `translator`; admin không nằm trong `memberIds` (vai trò khác) nên không tính. Implementer có thể cho hai hàm dùng chung một hàm nội bộ (cùng thứ tự, cùng lý do), nhưng giữ hai tên công khai và hai kiểu lý do riêng (`ProjectRemovalDenial` không đổi).
- Kiểm "trong phạm vi" làm ở use case trước hàm này (ngoài phạm vi = `project_not_found`, không lộ lý do), như 120a D-1.

### D-2. Use case `InspectCloseRule` (Tracking application, đọc + GitHub, không ghi)
- `InspectCloseRule.run(seq, viewer: { userId, scope })` → `{ kind: "ok", seq, title, rule: { statusField: string | null, closedStatuses }, fields: SelectableField[], suggestion }` | `{ kind: "project_not_found" }` | `{ kind: "denied", reason, seq }` | `{ kind: "github_failed", reason }`.
- Thứ tự: tìm hàng đang theo dõi theo `seq` (không có, hoặc phạm vi `only` mà `!inScope` → `project_not_found`); `audience = ProjectAudience.audienceOf([id]).get(id) ?? NO_AUDIENCE` (như `PreviewProjectRemoval`); D-1 (từ chối → `denied`, **không gọi GitHub**); `describeProject(ref)` ngoài transaction (`GitHubFailure` → `github_failed`; `project_not_found` của GitHub cũng là `github_failed` với lý do đó: board còn trong app nhưng GitHub không thấy); `suggestion = suggestCloseRule(fields)`.
- `rule.statusField = null` khi `closedStatuses` rỗng (dạng "không dùng field" của wizard; ngược của `toCloseRule`).

### D-3. Use case `ChangeCloseRule` (Tracking application, ghi)
- `ChangeCloseRule.run(seq, input: { statusField: string | null, closedStatuses }, editor: { userId, scope })` → `{ kind: "changed", seq, changed: boolean, closedCount }` | `{ kind: "invalid", reason: "closed_without_field" }` | `{ kind: "project_not_found" }` | `{ kind: "denied", reason, seq }`.
- `statusField = null` mà `closedStatuses` khác rỗng → `invalid closed_without_field` (như `AddProject`). Quy tắc = `toCloseRule(statusField, closedStatuses)` (khử trùng theo tên chuẩn hoá).
- Một `UnitOfWork`: tìm hàng (như D-2) → `audience` (như D-2, đọc lại trong transaction như `RemoveProject`) → D-1 → so với quy tắc đang lưu (cùng phép so `sameRule` của `SyncConfiguredProjects`: cùng `statusField`, cùng mảng theo thứ tự); khác → port mới `TrackingRepository.setCloseRule(projectId, rule)` (chỉ `UPDATE tracked_project SET status_field, closed_statuses`), `changed: true`; giống → không ghi, `changed: false`.
- **Không** đụng `baselined_at`, `seq`, `source`, "Thêm bởi", `project_issue`, `issue`, job, toast; **không** gọi GitHub (tin danh sách của bước D-2 như `AddProject` tin bước Kiểm); **không** phát event (Câu hỏi 6).
- Hai lần lưu đua (hai tab, admin và người thêm): lần sau thắng (không khoá lạc quan).
- Người thêm mở hộp lúc chỉ mình xem (`ready`), rồi admin cấp board cho member khác hoặc tạo link mời có board, rồi người thêm bấm Lưu → `denied shared_with_others` (D-1 tính lại lúc lưu), không ghi.

### D-4. Áp quy tắc mới (epic mục 12 câu 6; Câu hỏi 1)
- Không tính lại `project_issue.closed` / `issue.closed` lúc lưu. **Vòng poll kế tiếp** dựng `PollCycle` từ hàng project (đã có) → mọi issue của lần quét tính lại theo quy tắc mới qua `recordMembership` (đã có). Không sửa `PollCycle`/`PollRound`; chỉ thêm test khoá hành vi.
- Nhánh thật: route ghép gọi `scheduler.wake()` khi `changed: true` (như thêm board). Nhánh fake: không có scheduler, e2e dùng `harness.runPoll()`.
- Chu kỳ đang chạy lúc lưu ghi theo quy tắc cũ; `wake()` gộp thành một vòng ngay sau → vòng đó sửa (chấp nhận, chỉ test).
- Issue mở ra do quy tắc mới mà mốc GitHub không đổi: không lấy chi tiết, không event, không job, không toast (hiện trạng `unchanged`; Câu hỏi 4). Issue đóng lại do quy tắc mới: chỉ đổi cờ; job đang chờ bị worker bỏ qua khi tới lượt (hiện trạng).
- Board chưa lấy mốc (vừa thêm, chưa quét): quy tắc mới dùng ngay cho chu kỳ lấy mốc.

### D-5. HTTP

| Route | Mức | Kết quả |
|---|---|---|
| `POST /api/projects/:seq/close-rule/inspect` | `scoped`, `bodyOptional` (thân rỗng hoặc `{}`) | 200 `{ seq, title, rule: { statusField: string \| null, closedStatuses: string[] }, fields: [{ name, options: string[] }], suggestion: { statusField: string \| null, closedStatuses: string[] } }` \| 404 `{ error: "project_not_found" }` \| 409 `{ error: "config_project" \| "not_adder" \| "shared_with_others" }` \| 502 `{ error: "github_failed", reason }` (kể cả `reason: "project_not_found"` của GitHub; khác 404 của app) |
| `PUT /api/projects/:seq/close-rule` | `scoped` | thân strict `{ statusField: string (≥ 1 ký tự) \| null, closedStatuses: string[] (mỗi mục ≥ 1 ký tự, trần số mục và byte như `POST /api/projects`) }`; 200 `{ seq, rule: { statusField \| null, closedStatuses }, changed: boolean }` \| 400 `{ error: "invalid_input" \| "closed_without_field" }` \| 404 `project_not_found` \| 409 `{ error: "config_project" \| "not_adder" \| "shared_with_others" }` |

- `:seq` không phải số nguyên dương → 404 (`projectSeqOf`). Member không có translator → 403 ở cả hai. Ngoài phạm vi → 404 (như không tồn tại).
- `inspect` là `POST` theo tiền lệ `POST /api/projects/inspect` (chạy `gh` theo yêu cầu) và vì `scoped` không nhận `GET`.
- Đăng ký không đụng route có sẵn: `PUT /api/projects/manage/seen` (120a), `PUT /api/projects/:seq/restricted` (119), `DELETE /api/projects/:seq` (120a) — khác đoạn cuối hoặc phương thức; thêm vào test bảng route.
- Tín hiệu đẩy 2xx của `PUT`: như mọi route `scoped` (mọi chủ đề translator). Lưu không đổi gì (`changed: false`) vẫn 200.

### D-6. Hộp sửa: dữ liệu ban đầu và giá trị đã lưu không còn trên board (web, thuần)
- Form ban đầu = quy tắc **đang lưu** (không phải gợi ý): field đang lưu có trong `fields` → chọn field đó, các option đã lưu có trong field (theo thứ tự của GitHub); quy tắc "không dùng field" → `field = null`.
- Tên đã lưu không còn trên board: field đã lưu không có trong `fields` → form `field = null` + cảnh báo nêu tên field cũ; option đã lưu không có trong field → bỏ khỏi form + cảnh báo nêu các tên đó. Cảnh báo nói rõ: lưu thì quy tắc theo những gì đang chọn. Không có tên lạ → không cảnh báo.
- Nút Lưu bật cả khi form không đổi (server trả `changed: false`, không `wake`); designer có thể chọn tắt nút khi không đổi (GATE 2).
- Gợi ý (`suggestion`) chỉ dùng cho nhãn "Gợi ý" cạnh field như wizard, không chọn sẵn.
- Phần chọn field/cột tái dùng logic `rules-form.ts` và DOM của `RulesStep` (tách thành phần dùng chung nhận tiền tố testid; đặt ở `tools/translator/shared/` vì ≥ 2 feature dùng, hoặc xuất qua `index.ts` của `add-project`: implementer chọn theo luật import của `apps/app/web/CLAUDE.md`). **DOM và testid `wizard-rules-*` của wizard không đổi** (4 e2e đã khoá).

### D-7. Log (`projects-line.ts`; chỉ mã, số, `userId`)
- `[projects] CLOSE_RULE project=<seq> by=<userId> field=<set|none> closed=<n> changed=<true|false>`; `[projects] CLOSE_RULE DENIED reason=<config_project|not_adder|shared_with_others> project=<seq> by=<userId>`; `[projects] CLOSE_RULE NOT_FOUND by=<userId>`; `[projects] CLOSE_RULE INVALID reason=closed_without_field by=<userId>`; inspect: `[projects] CLOSE_RULE INSPECT OK|DENIED|NOT_FOUND|FAIL reason=<…> project=<seq> by=<userId>` (`DENIED` cùng ba lý do trên). Không ghi số member hay số link mời (như `REMOVE DENIED` của 120a). **Không** tên field, tên option, owner, URL, title (tên cột có thể là dữ liệu công ty). Cập nhật bảng log ở `docs/operations/README.md` khi implement.

### D-8. Yêu cầu cho designer (không phải thiết kế)
- **`/admin/projects`, ô Thao tác của `admin-project-row`** (chỉ board `source = app`): nút `admin-project-close-rule` (đề xuất `Button variant="secondary"`, chữ ngắn kiểu "Quy tắc đóng", `aria-label="Sửa quy tắc đóng của board {name}"`). **Vị trí: dưới khối công tắc "Hạn chế" của 119** (`admin-project-restricted` + dòng trạng thái + `admin-project-restricted-error`), **trên** nút `admin-project-remove` (nút nguy hiểm ở cuối); cột dọc, `gap` như 119; hẹp ≤ 899px: thứ tự trong hàng ngang `flex-wrap` = công tắc, nút này, nút gỡ. Giữ độ rộng cột 152px của 119 (chữ nút xuống dòng được), không thêm cột. Board `config`: **không** nút (giữ `admin-project-config-note` của 120a như cũ, không đổi chữ). Không thêm gì vào ô Board, ô "Thêm bởi", ô "Member được xem", câu dẫn khối, `admin-projects-restricted-help`. Nếu 119 chưa merge lúc implement 120b: nút đứng đầu ô, trên nút gỡ.
- **Đầu Backlog** (member là người thêm: `project.addedByMe && !useIsAdmin()`, cùng điều kiện `canRemoveFromBacklog` của 120a): nút `backlog-close-rule` (đề xuất `variant="ghost"`, chữ "Quy tắc đóng") trong nhóm hành động bên phải, **giữa** `backlog-add-project` và `backlog-remove-project`. **Nút không phụ thuộc người xem khác**, giống hệt `backlog-remove-project` của 120a (UI-6: "Không phụ thuộc người xem khác (hộp giải thích khi bị từ chối)"): board đã chia sẻ thì nút vẫn hiện, bấm thì hộp ở `denied` `shared_with_others`. `GET /api/backlog` không thêm trường. Admin không có nút này ở Backlog (Câu hỏi 5).
- **Hộp `close-rule-dialog`** (dùng chung admin/member; `data-seq`, `data-state="loading|error|ready|denied|gone|saved"`, `data-reason` khi `denied`): mỗi lần mở gọi `POST /api/projects/:seq/close-rule/inspect` (không cache, như xem trước gỡ của 120a), chỉ tin bản tải sau khi mở. Nội dung `ready`: quy tắc đang lưu (dòng tóm tắt kiểu `rulesSummary`: "Field trạng thái" / "Cột đã đóng"), phần chọn field + cột (D-6) với testid riêng `close-rule-field` (`data-value`), `close-rule-field-choice` (`data-field`), `close-rule-field-none`, `close-rule-option` (`data-option`), cảnh báo `close-rule-stale` (D-6), ghi chú `close-rule-apply-note` (áp dụng từ lần quét board kế tiếp, vài giây tới vài phút; issue đã thấy trước đó không được báo hay tự dịch lại khi mở ra theo quy tắc mới), nút `close-rule-save`, `close-rule-cancel`. `loading`: chỉ Huỷ. `error` (GitHub lỗi / mạng): `close-rule-load-error` + `close-rule-retry`, **không** nút Lưu (Câu hỏi 8). `denied` (`data-reason="config_project|not_adder|shared_with_others"`): câu theo `data-reason`, không nút Lưu, `close-rule-cancel` chữ "Đóng" (như hộp gỡ 120a); câu `shared_with_others` nói board đã được cấp cho người khác hoặc có trong link mời còn hiệu lực nên chỉ admin sửa được, nhờ admin (cùng ý câu `denied.shared_with_others` của 120a, không số member, không nêu link). `gone` (404): board không còn được theo dõi. Lỗi khi lưu: `close-rule-error` (`data-error-code`: `config_project` | `not_adder` | `shared_with_others` | `project_not_found` | `closed_without_field` | `unknown`); 409 và 404 bỏ nút Lưu, Huỷ thành "Đóng" (như `removeErrorIsFinal` của 120a); `closed_without_field` và `unknown` giữ nút Lưu. Câu `shared_with_others` khi lưu: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực, nhờ admin sửa. Thành công: `data-state="saved"` (`role="status"`, quy tắc mới + nhắc áp ở lần quét kế tiếp; `changed: false` → câu "Quy tắc không đổi"), nút "Đóng"; không đóng hộp tự động (không thêm câu báo nào vào khối của 120a/119 hay Backlog).
- Copy theo `copyRoleOf(useIsAdmin())`: member không có `config.json`, lệnh, `GH_HOST`, số member; câu lỗi GitHub của member dùng `githubReasonHintMember` (như 117/118).
- Không testid nào bắt đầu bằng `nav-admin-` (e2e 068 AC-1, 120a AC-2). Không đụng testid/chữ của 119: `admin-project-restricted*`, `admin-project-self-grant*`, `admin-projects-restricted-help`.

## Acceptance criteria
Quy ước e2e (như 118/120a/119): sau `reset` có admin mặc định (phiên sẵn), `org:fake/1` (`seq` 1, "Fake Project", nguồn `config`), danh sách owner rỗng. **P2** = `org:fake/2` "Bảng thứ hai" (URL `https://ghes.example/orgs/fake/projects/2`), nạp bằng `harness.seedBoard` với `statusOptions: ["Todo", "Doing", "Done", "Verified"]` và ba issue mở trên GitHub: **I_TODO** (Status Todo), **I_DONE** (Done), **I_VER** (Verified). "mem1 thêm P2" = admin "Đặt owner" `["fake"]`, mem1 gọi `POST /api/projects { url, statusField: "Status", closedStatuses: ["Done"] }` (P2 `seq` 2) rồi `harness.runPoll()` (lấy mốc: Backlog P2 đếm mở 2, đóng 1). "mem1" = member có translator, `projects: []` (được cấp P2 khi thêm); "mem2" = member có translator, chỉ `org:fake/1`. Copy là đề xuất (designer chốt); `data-testid`, URL, mã lỗi HTTP là hợp đồng. Cần kiểm ở bước e2e: `seedBoard` gọi lại cho cùng project có thay danh sách option không (AC-6); không thì e2e-writer đề xuất hàm harness.

```gherkin
Scenario: AC-1 Admin mở hộp sửa quy tắc đóng của board app; board cấu hình không có nút
  Given mem1 thêm P2
  When admin mở "/admin/projects"
  Then hàng data-seq="2" có "admin-project-close-rule"; hàng data-seq="1" không có "admin-project-close-rule" và vẫn có "admin-project-config-note" như 120a
  And trong ô Thao tác của hàng 2, "admin-project-close-rule" đứng trước "admin-project-remove" (thứ tự DOM)
  When admin bấm "admin-project-close-rule" ở hàng 2
  Then "close-rule-dialog" data-seq="2" sang data-state="ready"
  And "close-rule-field" data-value="Status"; bốn "close-rule-option" Todo, Doing, Done, Verified theo thứ tự đó; chỉ Done được chọn
  And không có "close-rule-stale"; có "close-rule-apply-note"
  When admin bấm "close-rule-cancel"
  Then hộp đóng, focus về "admin-project-close-rule" của hàng 2; không request PUT nào tới /api/projects/2/close-rule

Scenario: AC-2 Admin lưu quy tắc mới: Backlog đổi sau lần quét kế tiếp, không trước
  Given mem1 thêm P2; admin mở hộp sửa quy tắc của hàng 2
  When admin chọn thêm "Verified" và bấm "close-rule-save"
  Then "close-rule-dialog" data-state="saved" nêu cột đã đóng "Done, Verified" và nhắc áp dụng từ lần quét kế tiếp
  And PUT trả 200 { seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true }
  And Backlog P2 (admin, "/backlog?project=2") chưa đổi: "backlog-count-closed" 1, dòng I_VER data-closed="false"
  When harness.runPoll()
  Then Backlog P2: "backlog-count-closed" 2; I_DONE, I_VER data-closed="true"; I_TODO data-closed="false"
  And harness.toasts() không có mục mới so với trước khi lưu

Scenario: AC-3 Bỏ field: chỉ issue đóng trên GitHub là đã đóng; issue mở ra không được báo hay tự dịch
  Given mem1 thêm P2; sau lần lấy mốc, nạp thêm vào P2 issue I_NEW_DONE (Status Done, mở trên GitHub, updatedAt sau mốc); harness.runPoll() (I_NEW_DONE lưu chỉ có mốc vì đóng theo quy tắc)
  When admin mở hộp sửa quy tắc của hàng 2, chọn "close-rule-field-none", bấm "close-rule-save"
  Then PUT trả rule { statusField: null, closedStatuses: [] }, changed true
  When harness.runPoll()
  Then Backlog P2: "backlog-count-closed" 0; dòng I_NEW_DONE data-closed="false" và data-loaded="false"
  And harness.toasts() không có toast của I_NEW_DONE; "/queue" của admin không có job của I_NEW_DONE

Scenario: AC-4 Người thêm sửa quy tắc khi chỉ mình (và admin) được xem; board đã chia sẻ thì chỉ admin sửa
  Given mem1 thêm P2 (chỉ mem1 được cấp P2; admin không tính là người xem khác)
  When mem1 mở "/backlog?project=2"
  Then thấy "backlog-close-rule" (đứng trước "backlog-remove-project")
  When mem1 bấm "backlog-close-rule", chọn thêm "Verified", bấm "close-rule-save"
  Then "close-rule-dialog" data-state="saved"; hộp không chứa "config.json" và không có số member
  When harness.runPoll()
  Then Backlog P2 của mem1 có "backlog-count-closed" 2
  When mem1 mở lại hộp (data-state="ready"), bỏ chọn "Verified"; admin cấp P2 cho mem2 (harness.setAccess: org:fake/1, org:fake/2); mem1 bấm "close-rule-save"
  Then "close-rule-error" data-error-code="shared_with_others"; không còn "close-rule-save"; "close-rule-cancel" có chữ "Đóng"
  When mem1 tải lại "/backlog?project=2"
  Then vẫn thấy "backlog-close-rule" (nút không phụ thuộc người xem khác, như "backlog-remove-project" của 120a)
  When mem1 bấm "backlog-close-rule"
  Then "close-rule-dialog" data-state="denied" data-reason="shared_with_others", có câu nhờ admin sửa; không có "close-rule-save"; "close-rule-cancel" có chữ "Đóng"; hộp không chứa "config.json" và không có số member
  And POST /api/projects/2/close-rule/inspect và PUT /api/projects/2/close-rule { statusField: "Status", closedStatuses: ["Done"] } (phiên mem1) trả 409 { "error": "shared_with_others" }
  And mem2 mở "/backlog?project=2" không thấy "backlog-close-rule"; inspect và PUT (phiên mem2) trả 409 { "error": "not_adder" }
  And admin mở "/backlog?project=2" không thấy "backlog-close-rule"; PUT /api/projects/2/close-rule { statusField: "Status", closedStatuses: ["Done"] } (phiên admin) trả 200 changed true (phạm vi all sửa được bất kể người xem)
  And mem2 gọi PUT /api/projects/3/close-rule (board không tồn tại) trả 404 { "error": "project_not_found" }; mem1 gọi PUT /api/projects/1/close-rule (ngoài phạm vi) trả 404 { "error": "project_not_found" }
  Given admin bỏ P2 khỏi quyền của mem2 (harness.setAccess: org:fake/1); admin tạo link mời có translator + org:fake/2 (POST /api/admin/invites, như 120a AC-6)
  Then POST /api/projects/2/close-rule/inspect và PUT /api/projects/2/close-rule (phiên mem1) vẫn trả 409 { "error": "shared_with_others" }

Scenario: AC-5 Board nguồn cấu hình không sửa được từ UI
  When admin gọi PUT /api/projects/1/close-rule { statusField: "Status", closedStatuses: ["Done"] }
  Then trả 409 { "error": "config_project" }; POST /api/projects/1/close-rule/inspect trả 409 { "error": "config_project" }
  And harness.runPoll() rồi Backlog P1 không đổi so với trước

Scenario: AC-6 Hộp sửa: lỗi GitHub, giá trị đã lưu không còn trên board, board vừa gỡ
  Given mem1 thêm P2
  When harness.failGitHub(1, "network") rồi admin mở hộp sửa quy tắc của hàng 2
  Then "close-rule-dialog" data-state="error" có "close-rule-load-error", không có "close-rule-save"
  When admin bấm "close-rule-retry"
  Then data-state="ready"
  When P2 được nạp lại với statusOptions ["Todo", "Doing", "完了", "Verified"] và admin mở lại hộp
  Then "close-rule-stale" nêu "Done"; không "close-rule-option" nào được chọn
  When mem1 gỡ P2 (DELETE /api/projects/2, chỉ mình xem) trong lúc hộp của admin mở, rồi admin bấm "close-rule-save"
  Then "close-rule-error" data-error-code="project_not_found"
  When admin mở "/admin/projects" lại
  Then không có hàng data-seq="2"

Scenario: AC-7 HTTP: kiểm thân, mã lỗi, quyền
  Then PUT /api/projects/2/close-rule với thân thiếu trường, trường thừa, statusField "" hay option "" → 400 { "error": "invalid_input" }
  And { statusField: null, closedStatuses: ["Done"] } → 400 { "error": "closed_without_field" }
  And `:seq` "abc" / "0" → 404 project_not_found; member không có translator → 403 ở cả hai route
  And inspect khi GitHub lỗi → 502 { error: "github_failed", reason }; GitHub không thấy board → 502 reason "project_not_found"
  And lưu cùng quy tắc đang có → 200 changed false
  And bảng route: hai route mới là `scoped`; PUT /api/projects/manage/seen vẫn tới handler 120a; DELETE /api/projects/:seq vẫn tới handler 120a

Scenario: AC-8 Quyết định quyền sửa (thuần)
  Then closeRuleEditDecision: source config → config_project (cả phạm vi all, kể cả audience có người khác); phạm vi all, source app → ok (kể cả addedBy null, người khác thêm, audience { memberIds [9], 2 }); phạm vi only, addedBy null → not_adder; phạm vi only, addedBy là người khác → not_adder (kể cả audience có người khác: not_adder đứng trước)
  And người thêm + audience { memberIds [], 0 } → ok; { memberIds [người thêm], 0 } → ok; { memberIds [người thêm, 9], 0 } → shared_with_others; { memberIds [9], 0 } → shared_with_others; { memberIds [người thêm], 1 } → shared_with_others
  And với cùng đầu vào, closeRuleEditDecision và projectRemovalDecision trả cùng kết quả (bảng ca dùng chung)

Scenario: AC-9 ChangeCloseRule / InspectCloseRule (SQLite)
  Then ChangeCloseRule ghi đúng status_field, closed_statuses (khử trùng theo tên chuẩn hoá, giữ lần đầu); "không dùng field" lưu { "Status", [] }
  And không đổi baselined_at, seq, source, added_by_user_id, added_at, removed_at, hàng project_issue, issue, job, toast
  And quy tắc giống quy tắc đang lưu → changed false, không UPDATE
  And denied (config_project, not_adder, shared_with_others) / project_not_found / invalid không ghi gì; InspectCloseRule denied (cả shared_with_others) / project_not_found không gọi describeProject
  And người xem lấy từ port ProjectAudience (fake trong test): người thêm + audience có member khác (kể cả member đang khoá, theo adapter 120a) hoặc link mời → denied shared_with_others; project vắng trong kết quả audienceOf → coi như không ai (NO_AUDIENCE) → changed
  And InspectCloseRule trả rule.statusField null khi closedStatuses rỗng

Scenario: AC-10 Chu kỳ poll áp quy tắc mới cho mọi issue của lần quét
  Given board đã lấy mốc, issue đã lưu với project_issue.closed theo quy tắc cũ, mốc GitHub không đổi
  When đổi quy tắc rồi chạy vòng poll
  Then project_issue.closed của mọi issue tính lại theo quy tắc mới (kể cả quyết định unchanged, skip_closed); issue.closed tính lại theo đóng hiệu lực trên các board đang tính (issue cũng nằm trên board khác)
  And không event IssueDiscovered / ContentChanged nào cho issue mở ra do quy tắc; issue chỉ có mốc vẫn chỉ có mốc
  And chu kỳ đã dựng trước khi đổi quy tắc ghi theo quy tắc cũ; vòng sau theo quy tắc mới
  And bỏ field (closedStatuses rỗng) → lần quét không yêu cầu Status field (scanStatusField null); thêm field không có trên board → cảnh báo status_field_missing như hiện tại

Scenario: AC-11 Nhánh thật đánh thức poll khi quy tắc đổi
  Then route ghép ở composition root gọi scheduler.wake() đúng một lần khi changed true; không gọi khi changed false, denied, not_found, invalid

Scenario: AC-12 Log
  Then các dòng D-7 đúng định dạng (DENIED với cả ba lý do config_project, not_adder, shared_with_others, cả CLOSE_RULE và CLOSE_RULE INSPECT); không chứa tên field, tên option, owner, URL, title, số member, số link mời

Scenario: AC-13 Logic web thuần
  Then form ban đầu từ quy tắc đã lưu (D-6) gồm ca field/option không còn trên board và ca "không dùng field"
  And câu theo data-state / data-reason (config_project, not_adder, shared_with_others) / data-error-code (gồm shared_with_others) và theo vai trò (copy member không có config.json, lệnh, GH_HOST, số member)
  And ánh xạ phản hồi: 409 shared_with_others của inspect → denied; của PUT → lỗi khi lưu shared_with_others, bỏ nút Lưu (như 409 khác và 404); unknown giữ nút Lưu
  And điều kiện nút Backlog (member là người thêm, không phải admin; không phụ thuộc người xem khác, cùng kết quả canRemoveFromBacklog) và nút ở hàng admin (chỉ board app)

Scenario: AC-14 Không đổi hành vi đã khoá
  Then 013b, 048, 118, 120a (gồm mọi "wizard-rules-*", "admin-project-*", "backlog-remove-project", "backlog-add-project"), 023, 031, 117, 068 chạy xanh không đổi một dòng
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-2 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-3 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-4 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-5 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-6 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-7 | unit + integration HTTP | test HTTP của translator (cạnh `tools/translator/http/`), `apps/app/src/server/api-route.test.ts` |
| AC-8 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/close-rule-edit.test.ts` (hoặc `project-removal.test.ts` nếu đặt chung) |
| AC-9 | integration SQLite | `apps/app/src/tools/translator/contexts/tracking/application/change-close-rule.test.ts`, `inspect-close-rule.test.ts`, `infrastructure/sqlite-tracking-repository.test.ts` (`setCloseRule`) |
| AC-10 | unit | `apps/app/src/tools/translator/contexts/tracking/application/poll-cycle.test.ts`, `poll-round.test.ts` |
| AC-11 | unit (wiring) | test wiring ở composition root (implementer đặt tên, mẫu `composition-root.*.wiring.test.ts`) |
| AC-12 | unit | `apps/app/src/tools/translator/contexts/tracking/application/projects-line.test.ts` |
| AC-13 | unit | test cạnh feature web mới của translator và `apps/app/web/src/app/admin/projects/` |
| AC-14 | e2e có sẵn | các file đã khoá nêu ở AC-14 (chạy trong `pnpm verify`) |

**6 AC cần e2e mới** (AC-1…AC-6, một file `e2e/specs/120b-edit-close-rule.spec.ts`, đề xuất mỗi AC một test như 120a). AC-3 theo Câu 4, AC-4 theo Câu 2 (cách đọc chặt QĐ 4: người thêm chỉ sửa khi không còn ai khác ngoài admin được xem), AC-5 theo Câu 3 — cả ba đã chốt ở GATE 1. Tổng 14 AC (6 e2e mới, 7 unit/integration, 1 e2e có sẵn).

### Re-lock e2e đã khoá
Mục 9 của epic **không có dòng 120b**. Đã rà bằng grep (HEAD `758ec90`), **không file nào phải re-lock** nếu giữ các ràng buộc sau:
- `wizard-rules-*` (`grep -l` trả `013b-project-wizard.spec.ts`, `048-single-viewing-project.spec.ts`, `118-member-add-board.spec.ts`, `120a-admin-projects-remove-board.spec.ts`): tách phần chọn field/cột thành phần dùng chung **không đổi DOM, testid, chữ** của bước "Cột đã đóng" trong wizard (D-6).
- `120a-admin-projects-remove-board.spec.ts`: khẳng định trên hàng là `toContainText` (tên, ref, nguồn: dòng 318–320, 328–330) và trên phần tử con theo testid (`:321–344`); không đếm nút trong hàng, không so nguyên văn cả hàng. Nút mới thêm chữ vào hàng nhưng không làm sai `toContainText`. `:309` so thứ tự khối `admin-projects-list`, `member-owners` (không đổi). `:392` mảng `nav-admin-*` (không testid mới có tiền tố đó). Không e2e nào gọi `/api/projects/:seq/close-rule*` hay so nguyên thân `GET /api/projects/manage` / `GET /api/backlog` (120b không đổi hai thân này).
- Đầu Backlog: `118-member-add-board.spec.ts:419, 439, 580`, `117-member-open-load-issue.spec.ts:361, 371`, `031-translator-member-readonly.spec.ts:219`, `013b-project-wizard.spec.ts:203` chỉ khẳng định theo testid `backlog-add-project`; 120a `:539, 568, 572, 616` theo testid `backlog-remove-project`. Nút mới chỉ hiện cho member là người thêm (harness cấp quyền không ghi "Thêm bởi"), admin không có.
- `023-board-backlog.spec.ts:199`, `013a-multi-project-model.spec.ts:42`, `027-issue-side-panel.spec.ts:183` đặt quy tắc qua `harness.setProjects` (board `config`): 120b không đổi đường đồng bộ cấu hình.
- **Sau GATE 1 Câu 2 (rà lại 2026-12-16, HEAD `8e964e1`):** `grep -rln "close-rule\|closeRule\|close_rule" e2e/` không trả file nào; `grep -rn "shared_with_others" e2e/specs` chỉ trả `120a-admin-projects-remove-board.spec.ts:590, 602, 628` (hộp gỡ và `DELETE /api/projects/2`). 120b không đổi `projectRemovalDecision`, `ProjectRemovalDenial`, `DELETE /api/projects/:seq`, `GET /api/projects/:seq/removal`, hộp `project-remove-confirm`, `canRemoveFromBacklog` hay thân `GET /api/backlog` (nút `backlog-close-rule` dùng `addedByMe` có sẵn) → **vẫn không re-lock**. `e2e/specs.lock.json` không có mục 119/120b.
- **Chưa kiểm được:** e2e của 119 chưa khoá (chưa có file `e2e/specs/119-*`). Khi 119 khoá, e2e-writer của 120b rà lại các khẳng định của 119 trên ô Thao tác (nếu 119 so thứ tự/đếm phần tử trong ô, nút mới có thể làm đỏ → phải đặt nút theo đúng D-8 hoặc báo user).

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, thêm khi implement; analyst không sửa file dùng chung lúc 119 đang làm song song): mới **Sửa quy tắc đóng** (`ChangeCloseRule`, `PUT /api/projects/:seq/close-rule`, `closeRuleEditDecision`), **Kiểm quy tắc đóng** (`InspectCloseRule`, `POST /api/projects/:seq/close-rule/inspect`). Sửa dòng "Quy tắc close" (dòng 45): admin và người thêm sửa được sau khi thêm (board `app`), áp ở chu kỳ poll kế tiếp; dòng "Đồng bộ cấu hình project" (dòng 16): quy tắc board `config` chỉ sửa trong `config.json`.
- Aggregate / invariant (draft cho `bounded-contexts/tracking.md`, thêm khi implement): **Invariant (120b):** quy tắc đóng chỉ sửa được ở board `source = app`, bởi phạm vi `all`, hoặc bởi người thêm (`addedBy`) trong phạm vi **khi không còn ai khác ngoài admin được xem** (không member nào khác, kể cả đang khoá, được cấp board; không link mời còn hiệu lực có board) — cùng điều kiện gỡ board của 120a (QĐ 4, `ProjectAudience`); sửa quy tắc chỉ đổi `status_field`/`closed_statuses`, không ghi `project_issue`/`issue`, không phát event, không gọi GitHub; `project_issue.closed` và đóng hiệu lực theo quy tắc mới từ chu kỳ poll kế tiếp; issue mở ra do quy tắc mới không được phát hiện lại (không báo, không job).
- Event: không có event mới.
- Port mới hoặc đổi: `TrackingRepository.setCloseRule(projectId, rule)`; `TranslatorApiDeps` thêm `inspectCloseRule`, `changeCloseRule`. `GitHubGateway` không đổi (dùng `describeProject`). `ProjectAudience` (port 120a) dùng lại không đổi: `InspectCloseRule`, `ChangeCloseRule` nhận nó như `RemoveProject`/`PreviewProjectRemoval`; composition root (thật và fake) truyền cùng adapter.
- Migration: **không** (số `0039` không dùng).
- ADR: **không ADR mới** (ADR-0058 không dùng). Khi implement: mục "Bổ sung 120b" ở ADR-0056 (quyền sửa, board `config`, áp ở poll kế tiếp + `wake`; gạch dòng "Để mở" 65) và thêm hai route vào danh sách route `scoped` của ADR-0053 (Câu hỏi 11).

## UI (nếu có)
(Để trống, chờ bước design. Yêu cầu cho designer: D-8.)

## Ngoài phạm vi
- Sửa quy tắc board nguồn `config` từ UI (sửa `config.json`).
- Tính lại `closed` ngay lúc lưu bằng cách quét board trong request; hiển thị "đang chờ áp" cho tới lần quét kế tiếp.
- Lịch sử/huy hiệu "ai sửa quy tắc" trên màn project (`activity`); chuông báo admin.
- Hiện quy tắc đang lưu trong bảng `/admin/projects` hay đầu Backlog (chỉ trong hộp).
- Phát hiện lại / tải nội dung / dịch tự động issue mở ra do quy tắc mới; huỷ chủ động job của issue đóng lại.
- Khoá lạc quan khi hai người sửa cùng lúc.
- Sửa field khác ngoài quy tắc đóng (tên board, owner, số).
- Nới QĐ 4 cho sửa quy tắc (người thêm sửa cả khi board đã chia sẻ): GATE 1 chốt cách đọc chặt; user có thể nới sau (bỏ bước `shared_with_others` của D-1, đảo AC-4).

## Câu hỏi mở
(Đã chốt hết ở GATE 1, 2026-12-16. Orchestrator duyệt câu 1, 3–12 theo mặc định analyst; Câu 2 **không** theo mặc định. **Chạm quyết định sản phẩm đã chốt ở epic:** Câu 2 diễn giải QĐ 4; Câu 1 trả lời epic mục 12 câu 6 (để mở, không phải quyết định đã chốt); Câu 3 mở rộng cho 120b cách 120a đã chốt với board `config` khi gỡ.)
- [x] 1. **Sửa quy tắc thì tính lại `ProjectIssue.closed` ngay hay ở chu kỳ poll sau (epic mục 12 câu 6)?** **Mặc định: ở chu kỳ poll kế tiếp, và nhánh thật `wake()` ngay sau khi lưu có thay đổi** (vòng mới bắt đầu trong vài giây; nếu đang có vòng chạy thì ngay sau vòng đó; chu kỳ đang chạy lúc lưu vẫn ghi theo quy tắc cũ). Lý do: app không lưu Status của từng issue nên "ngay" bắt buộc gọi `gh` quét board trong request (chậm với board lớn, lỗi GitHub làm hỏng việc lưu, đua với chu kỳ đang chạy); đường poll đã tính lại mọi issue của lần quét theo quy tắc của hàng, không cần code tính lại mới. Hộp nói rõ "áp dụng từ lần quét kế tiếp". Phương án: (a) không `wake`, chờ chu kỳ theo `pollIntervalMin` (mặc định 5 phút); (b) route chờ một chu kỳ poll của board xong mới trả (đồng bộ, chậm, gộp lỗi). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 2. **Người thêm sửa quy tắc khi board đã được cấp cho người khác / có trong link mời?** **Mặc định: được** (điều kiện "không còn ai khác ngoài admin được xem" của QĐ 4 chỉ áp cho gỡ board). Lý do: dòng 120b ở epic (dòng 104) và roadmap (dòng 254) ghi "cho admin và người thêm" không kèm điều kiện; sửa quy tắc đảo lại được, không xoá dữ liệu. Rủi ro: người thêm đổi cách Backlog/Inbox và việc dịch/báo của người xem khác. Phương án: áp cùng điều kiện như gỡ (`shared_with_others`, dùng `ProjectAudience` của 120a), khi đó người thêm phải nhờ admin. **Đã chốt: KHÔNG theo mặc định — orchestrator chốt cách đọc chặt QĐ 4 (2026-12-16), user xác nhận cuối chiến dịch.** Điều kiện "không còn ai khác (ngoài admin) được xem" áp cho cả sửa quy tắc đóng, giống hệt gỡ board của 120a: người thêm bị từ chối `409 shared_with_others` khi còn member khác (kể cả đang khoá) được cấp board hoặc còn link mời hiệu lực có board; admin (phạm vi `all`) sửa được bất kể. Lý do: orchestrator không được uỷ quyền nới quyết định sản phẩm đã chốt; cách đọc chặt không đổi QĐ 4; user có thể nới sau. Áp vào D-1, D-2, D-3, D-5, D-7, D-8, AC-4, AC-8, AC-9, AC-12, AC-13.
- [x] 3. **Board nguồn `config`:** **mặc định không sửa từ UI** (không nút, route trả 409 `config_project`; admin sửa `config.json` rồi khởi động lại). Lý do: `SyncConfiguredProjects` ghi đè quy tắc mỗi lần khởi động khi khác `config.json`, sửa từ UI sẽ mất lặng lẽ; nhất quán với gỡ (120a). Phương án: cho sửa và để `config.json` thắng khi khởi động (người dùng bất ngờ). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 4. **Issue mở ra do quy tắc mới (vd bỏ cột "Done"):** **mặc định giữ hiện trạng: không báo, không tự dịch, issue chỉ có mốc vẫn chỉ có mốc** (người xem bấm "Tải nội dung" ở Backlog). Lý do: không phải issue mới hay hoạt động mới trên GitHub; tránh báo/dịch hàng loạt khi đổi quy tắc. Phương án: coi như phát hiện (`IssueDiscovered`) → báo + dịch hàng loạt (tốn key, ồn). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 5. **Admin có nút sửa ở Backlog không?** **Mặc định không**, admin sửa ở `/admin/projects` (nhất quán 120a: admin gỡ ở màn project, không có nút ở Backlog; không đổi màn admin của 013b/023). Phương án: thêm nút cho admin ở Backlog của mọi board `app`. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 6. **Báo admin khi member sửa quy tắc** (mục `activity` mới, huy hiệu, chip "Mới")? **Mặc định không**, chỉ dòng log `[projects] CLOSE_RULE`. Lý do: epic chỉ yêu cầu báo admin về thêm board và tự cấp (mục 13 câu 3); thêm loại mục đụng read model/huy hiệu mà 119 đang sửa. Phương án: thêm loại `close_rule_changed` vào `activity` (cần lưu lịch sử → migration `0039`). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 7. **Chỗ đặt nút ở `/admin/projects`:** **mặc định trong ô Thao tác, dưới khối công tắc "Hạn chế" của 119, trên nút "Gỡ board"**, testid riêng `admin-project-close-rule`, không có ở board `config`, giữ cột 152px của 119 (D-8). Lý do: không thêm cột (bảng 900–1199px đã hẹp, 119 phản biện 1), không đụng ô Board (119 đặt lượt tự cấp ở đó) hay ô "Thêm bởi" (testid `admin-project-added-by` của 120a), nút nguy hiểm vẫn ở cuối. Phương án: dòng "Quy tắc đóng: …" + nút sửa trong ô Board dưới lượt tự cấp của 119. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 8. **Mở hộp mà GitHub lỗi:** **mặc định không cho lưu** (chỉ Thử lại). Lý do: không có danh sách field thì người dùng chọn mù; ca "chỉ muốn bỏ field" hiếm. Phương án: vẫn cho chọn "Không dùng field" và lưu. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 9. **Design:** **mặc định đặc tả bằng chữ, không canvas** (như 118, 120a, 119): một hộp, hai nút, dùng lại phần chọn field/cột của wizard và mẫu hộp `project-remove-confirm` của 120a. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 10. **Field/option đã lưu không còn trên board:** **mặc định bỏ khỏi form ban đầu + cảnh báo `close-rule-stale` nêu tên** (D-6); lưu thì quy tắc theo những gì đang chọn. Phương án: giữ tên lạ như một ô tích "không còn trên board" (lưu lại được nguyên tên cũ). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 11. **ADR / migration:** **mặc định không ADR mới, không migration**; ghi "Bổ sung 120b" vào ADR-0056 và danh sách route `scoped` của ADR-0053 khi implement. Lý do: không có quyết định khó đảo ngược mới (quyền và lúc áp đều đảo được bằng code; dữ liệu không đổi dạng). ADR-0058 / migration `0039` để trống cho story sau. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 12. **Cỡ, tách story:** **mặc định giữ một story, cỡ S–M, hai lượt implementer** (bước 1–4 backend, 5–7 web + docs). Không đề xuất tách; story vẫn nằm dưới đường cắt (epic dòng 131). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit. **Lượt 1:** bước 1–4. **Lượt 2:** bước 5–7.)
1. **Domain.** `closeRuleEditDecision` (D-1, nhận `ProjectAudienceOf`, cùng thứ tự với `projectRemovalDecision`) + test (AC-8). Kiểm: `pnpm test` file domain.
2. **Lưu trữ + use case.** `TrackingRepository.setCloseRule` (port, SQLite, fake nếu có); `InspectCloseRule` (D-2), `ChangeCloseRule` (D-3), cả hai nhận `ProjectAudience` như `RemoveProject` + test SQLite (AC-9). Test `poll-cycle`/`poll-round` khoá áp quy tắc ở vòng kế tiếp, chu kỳ đang chạy giữ quy tắc cũ, issue mở ra không event (AC-10). Kiểm: AC-9, AC-10.
3. **Log.** `projects-line.ts` dòng D-7 + test (AC-12); bảng log ở `docs/operations/README.md`.
4. **HTTP + wiring.** Hai route D-5 (`scopedRoute`, `bodyOptional` cho inspect, thân strict cho PUT), `TranslatorApiDeps`; composition root nhánh thật (log + `scheduler.wake()` khi `changed`) và fake, truyền adapter `ProjectAudience` có sẵn của 120a; test HTTP + bảng route (AC-7), test wiring `wake` (AC-11). Kiểm: AC-7, AC-11.
5. **Web: phần chọn field/cột dùng chung.** Tách DOM của `RulesStep` thành thành phần nhận tiền tố testid; wizard giữ nguyên DOM (`wizard-rules-*`); logic thuần form ban đầu từ quy tắc đã lưu + tên lạ (D-6) + test (một phần AC-13). Kiểm: `pnpm e2e e2e/specs/013b-project-wizard.spec.ts` xanh.
6. **Web: hộp `close-rule-dialog` + hai nút.** Feature mới của translator (xuất qua `index.ts`), `api.ts` (DTO, hai fetch), hook; nút `admin-project-close-rule` trong ô Thao tác (D-8, sau công tắc 119), nút `backlog-close-rule` ở đầu Backlog; copy theo vai trò; test logic (AC-13). Implementer chụp ảnh tự kiểm (sáng/tối, rộng/hẹp ≤ 899px). Kiểm: e2e 120b xanh (AC-1…AC-6), AC-14.
7. **Docs.** `ubiquitous-language.md`, `bounded-contexts/tracking.md` (Tác động domain), ADR-0056 "Bổ sung 120b", ADR-0053 danh sách route `scoped`, hướng dẫn tool translator (`docs/product/tools/translator/README.md`: màn project, Backlog), `apps/app/web/CLAUDE.md` (mục `admin/projects`, mục member là người thêm). Kiểm: `pnpm test` (kiểm đường dẫn trong docs).

### Bảng kiểm Windows (thủ công, không chặn merge)
1. Admin sửa quy tắc một board thật: dòng `[projects] CLOSE_RULE … changed=true`, vòng poll bắt đầu trong vài giây (dòng `[poll]`), Backlog đổi số đóng/mở sau vòng đó.
2. Đổi quy tắc sang field không có (đổi tên trên GitHub): poll in `warn=status_field_missing`; mở hộp thấy cảnh báo tên cũ.
3. Member là người thêm sửa từ Backlog trên LAN; member khác không thấy nút.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft. 14 AC (6 e2e mới trong `e2e/specs/120b-edit-close-rule.spec.ts`: AC-1…AC-6); không re-lock e2e đã khoá (rà 013b, 048, 118, 120a, 023, 031, 117, 013a, 027; e2e 119 chưa khoá: rà lại khi khoá). Cỡ S–M, 2 lượt implementer. Không migration (`0039` không dùng), không ADR mới (`0058` không dùng; Bổ sung ADR-0056, ADR-0053 khi implement). 12 câu hỏi GATE 1; Câu 1 trả lời epic mục 12 câu 6 (mặc định: chu kỳ poll kế tiếp + `wake`), Câu 2 chạm QĐ 4. |
| GATE 1 | 2026-12-16 | orchestrator duyệt câu 1, 3–12 theo mặc định analyst (áp ở poll kế tiếp + `wake`; board `config` không sửa từ UI; issue mở ra không báo/dịch; admin không có nút ở Backlog; không báo admin; nút trong ô Thao tác dưới công tắc 119; GitHub lỗi không cho lưu; design bằng chữ; tên lạ bỏ khỏi form + `close-rule-stale`; không ADR/migration mới; một story S–M hai lượt). **Câu 2 không theo mặc định**: orchestrator chốt cách đọc chặt QĐ 4 (user xác nhận cuối chiến dịch): người thêm chỉ sửa khi không còn ai khác ngoài admin được xem, cùng `ProjectAudience` và lý do `shared_with_others` của 120a (tính member khoá, link mời); admin sửa bất kể. analyst cập nhật D-1 (thêm đầu vào `audience`, thứ tự như `projectRemovalDecision`), D-2/D-3 (đọc `ProjectAudience`), D-5 (409 thêm `shared_with_others`), D-7, D-8 (`denied` + `data-reason`/`data-error-code` `shared_with_others`; nút `backlog-close-rule` vẫn hiện như `backlog-remove-project` của 120a), AC-4 đảo (người thêm sửa được khi chỉ mình và admin xem; bị 409 `shared_with_others` khi đã cấp mem2 / có link mời; admin vẫn sửa), AC-8, AC-9, AC-12, AC-13. Vẫn 14 AC, 6 e2e mới. Rà lại e2e đã khoá (grep `close-rule`, `shared_with_others`): không re-lock. Spec vẫn draft tới khi orchestrator đặt approved. |
