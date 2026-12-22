# 131 — Cấp quyền tool cho nhiều member một lần

- Trạng thái: done
- Tool: platform (khu Quản trị, màn Thành viên)
- Context: **Identity & Access** (use case mới `GrantToolToMembers`, port `UserAccessRepository.addToolGrant`); HTTP `apps/app/src/server/identity/member-api.ts` (route `POST /api/admin/members/grants`, `tool: "admin"`); web `apps/app/web/src/app/admin/members/` (nút + hộp thoại "Cấp thêm quyền"). Không migration
- Cần UI: có

> **Nguồn:** dòng 131 của `docs/product/roadmap.md` (Đề xuất của user 2026-12-22, Đợt 1); chiến dịch `daily-quick-wins`, mục "User đã chốt" (2026-12-23): "131: chỉ admin dùng được; chỉ cộng thêm quyền; bỏ qua tài khoản admin và tài khoản đang khoá."
>
> **Đã đọc (2026-12-23, nhánh `claude/vigilant-feynman-345kar`, HEAD `976782f`):** `CLAUDE.md`, `.claude/skills/feature/SKILL.md`, `.claude/campaigns/daily-quick-wins.md`; spec 030, 033, 063; `contexts/identity-access/{domain/tool-access.ts,domain/account-admin.ts,domain/invite.ts,application/set-member-access.ts,application/list-members.ts,application/user-access-repository.port.ts,application/grantable-project-catalog.port.ts}`, `infrastructure/sqlite-user-access-repository.ts`, migration `0014`; `server/identity/member-api.ts`, `server/tool-catalog.ts`, `composition-root.ts` (`wireIdentity`); web `admin/members/*`, `admin/invites/{api.ts,invite-logic.ts,use-invites.ts}`, `admin/shared/GrantPicker.tsx`, `shared/ui/Dialog.tsx`; e2e 033, 063.

## User story
Là admin, tôi muốn chọn một tool (và board nếu là Issue Translator) rồi cấp thêm cho nhiều member một lần, để khi có board mới hay tool mới không phải mở "Sửa quyền" của từng người.

## Hành trình
Vai: admin (`docs/product/users.md`). Vừa thêm một board mới, hoặc muốn cho cả nhóm dùng Worklog Assistant. Hôm nay phải mở "Sửa quyền" từng người (033), tick lại, lưu, lặp N lần, và dễ bỏ sót quyền cũ vì màn đó thay toàn bộ quyền. Sau story: màn Thành viên có nút "Cấp thêm quyền" mở hộp thoại: chọn tool, chọn board (Issue Translator bắt buộc chọn ít nhất một), tick người nhận (có "Chọn tất cả"), bấm "Cấp thêm". Trang báo đã cấp cho bao nhiêu người, bao nhiêu người đã có sẵn; quyền cũ của từng người giữ nguyên.

## Hiện trạng (dữ kiện, đọc repo 2026-12-23)
- `PUT /api/admin/members/:id/access` (033) **thay toàn bộ** quyền một người (`replaceGrants`, ghi lại `granted_at` mọi hàng).
- Danh mục tool cấp được (`GRANTABLE_TOOLS`): `translator` (`scope: "project"`), `worklog-assistant` (`scope: "none"`). Web đọc danh mục + board đang theo dõi bằng `GET /api/admin/grantable-tools` (058).
- Bảng `user_tool_grant` (khoá `user_id, tool`) và `user_project_grant` (khoá `user_id, tool, project_id`, FK về quyền tool): cộng thêm được bằng `INSERT … ON CONFLICT DO NOTHING`, không cần migration (mẫu `addProjectGrant` của 118).
- Admin có mọi quyền ngầm định, không có hàng quyền (ADR-0031); `memberActionDecision` từ chối `set_access` lên admin.
- Link mời (058) đã kiểm board phải đang theo dõi (`project_not_found`); `SetMemberAccess` thì không (030 Câu hỏi 4).

## Phản biện story
1. **Không trùng 033:** 033 sửa (thay) quyền một người; 131 chỉ cộng thêm một tool cho nhiều người, không bao giờ thu hồi. Không thêm "thu hồi hàng loạt" (ngoài phạm vi).
2. **"Không tự cấp tool mới cho mọi người":** không có lựa chọn mặc định; người nhận phải tick tay (có "Chọn tất cả" nhưng không tick sẵn); tool cũng không chọn sẵn.
3. **Bỏ qua admin và tài khoản đang khoá** (user chốt): danh sách người nhận chỉ có member chưa khoá; server vẫn kiểm lại trong giao dịch và trả từng người là `skipped_admin` / `skipped_locked` (danh sách cũ, tab khác vừa khoá hay nâng admin).
4. **Rủi ro bảo mật:** chỉ thêm quyền đọc tool cho member đã có tài khoản, đúng như admin làm tay ở 033; route là tool hệ thống `admin` (member nhận 403 ở cổng), người thao tác đọc lại trong giao dịch (phải là admin chưa khoá).
5. **Board phải đang theo dõi:** khác 033 (giữ được board đã thôi theo dõi trên quyền cũ), cộng thêm một board không còn theo dõi là vô nghĩa → `400 project_not_found` như link mời.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ toàn bộ của chiến dịch)
- **D-1 Domain** (`domain/bulk-grant.ts`, thuần):
  - `checkGrantToAdd(input, catalog, trackedOf)`: tool không có trong danh mục → `tool_not_grantable`; tool `scope: "none"` mà có `projects` → `projects_not_allowed`; tool `scope: "project"` mà thiếu hoặc rỗng `projects` → `projects_required`; id board rỗng hay dài quá `MAX_PROJECT_REF_LENGTH` → `invalid_project`; board không đang theo dõi → `project_not_found`. Kết quả chuẩn hoá: bỏ trùng, sắp xếp.
  - `grantTargetOutcome(target)`: không có → `not_found`; `role = admin` → `skipped_admin`; `lockedAt ≠ null` → `skipped_locked`; còn lại → `eligible`. Thứ tự admin trước khoá.
  - `grantAddition(existing, grant)`: phần còn thiếu = tool (nếu chưa có) + board chưa có. Không thiếu gì → `unchanged`.
- **D-2 Port:** `UserAccessRepository.addToolGrant(userId, tool, projects, at)`: thêm hàng quyền tool nếu chưa có (`granted_at = at`), thêm các hàng board chưa có; không đụng quyền khác, không đổi `granted_at` hàng cũ. Gọi trong `UnitOfWork`.
- **D-3 Use case** `GrantToolToMembers.grant(actor, input, userIds)` trong một `UnitOfWork`: người thao tác phải là admin chưa khoá (`actor_not_admin`); kiểm D-1; `userIds` bỏ trùng, giữ thứ tự; mỗi người tính `grantTargetOutcome`, người đủ điều kiện tính `grantAddition` rồi ghi. Kết quả mỗi người: `granted` (có thêm tool hoặc board) | `unchanged` | `skipped_admin` | `skipped_locked` | `not_found`. Không event, không thu hồi phiên (quyền đọc lại mỗi request).
- **D-4 HTTP** `POST /api/admin/members/grants` (`{ tool: "admin", access: "write" }`), thân strict `{ tool: string, projects?: string[], userIds: number[] }` (1–200 id nguyên dương). `200 { results: [{ userId, outcome }] }`; `400 invalid_input` / mã của D-1; `403 forbidden` khi người thao tác không còn là admin. Log mỗi người `granted`: `[auth] MEMBER_ACCESS_ADDED user=<id> by=<id> tool=<tool> projects=<số board mới>`.
- **D-5 Web:** nút "Cấp thêm quyền" trên màn Thành viên chỉ hiện khi có ít nhất một member chưa khoá. Hộp thoại: tool (radio, không chọn sẵn), board của tool theo project (bộ chọn 058, bắt buộc ≥ 1), người nhận (member chưa khoá, không tick sẵn, "Chọn tất cả"), ghi chú "đã có" cho người đã có đủ quyền đang chọn. "Cấp thêm" chỉ bật khi đủ. Xong: đóng hộp, tải lại danh sách, trang hiện câu kết quả.
- **D-6 Advise (1b):** bỏ qua: không đổi kiến trúc, không migration, không hệ ngoài; quyền mới chỉ là cộng thêm cùng kiểu admin làm tay ở 033, user đã chốt phạm vi.

## Acceptance criteria
Dữ liệu chung: admin `fake-user`; hai board đang theo dõi `org:fake/1` "Fake Project", `org:fake/2` "Bảng thứ hai"; member `Octo-Cat` có Issue Translator board 1; member `other-user` có Issue Translator board 1 và Worklog Assistant; member `Khoa-K` đã khoá.

```gherkin
Scenario: AC-1 Cấp thêm board cho nhiều member, quyền cũ giữ nguyên
  When admin mở Thành viên, bấm "Cấp thêm quyền", chọn Issue Translator
  Then "Cấp thêm" bị tắt cho tới khi chọn ít nhất một board và một người
  When admin chọn "Bảng thứ hai", tick Octo-Cat và other-user, bấm "Cấp thêm"
  Then hộp đóng, trang báo "Đã cấp thêm Issue Translator cho 2 người."
  And quyền của Octo-Cat và other-user có cả "Fake Project" và "Bảng thứ hai"
  And other-user vẫn có Worklog Assistant

Scenario: AC-2 Tool không theo board; người đã có thì không đổi
  When admin cấp thêm Worklog Assistant cho Octo-Cat và other-user
  Then trang báo "Đã cấp thêm Worklog Assistant cho 1 người." và "1 người đã có sẵn quyền này."
  And Octo-Cat có Worklog Assistant, vẫn có Issue Translator "Fake Project"
  And trong hộp thoại, other-user có ghi chú "Đã có" khi chọn Worklog Assistant

Scenario: AC-3 Không có admin và tài khoản đang khoá
  When admin mở hộp "Cấp thêm quyền"
  Then danh sách người nhận chỉ có Octo-Cat và other-user, không tick sẵn ai, không chọn sẵn tool
  And "Chọn tất cả" tick cả hai, bấm lần nữa bỏ cả hai
  When gọi thẳng API cấp thêm cho fake-user và Khoa-K
  Then kết quả là skipped_admin và skipped_locked, quyền của Khoa-K không đổi

Scenario: AC-4 Chỉ admin
  Given Octo-Cat đăng nhập
  When Octo-Cat gọi POST /api/admin/members/grants
  Then nhận 403

Scenario: AC-5 Không có member nào để cấp thì không có nút
  Given chỉ có admin và một member đang khoá
  When admin mở Thành viên
  Then không có nút "Cấp thêm quyền"

Scenario: AC-6 Lỗi đầu vào
  When gọi API cấp Issue Translator không kèm board, hoặc kèm board không đang theo dõi, hoặc userIds rỗng
  Then nhận 400 với mã projects_required, project_not_found, invalid_input và không ai đổi quyền
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/131-bulk-grant-tool.spec.ts |
| AC-2 | e2e + unit (`grantAddition`) | e2e/specs/131-bulk-grant-tool.spec.ts, apps/app/src/contexts/identity-access/domain/bulk-grant.test.ts |
| AC-3 | e2e + unit (`grantTargetOutcome`, `GrantToolToMembers`) | e2e/specs/131-bulk-grant-tool.spec.ts, apps/app/src/contexts/identity-access/application/grant-tool-to-members.test.ts |
| AC-4 | e2e + unit (route) | e2e/specs/131-bulk-grant-tool.spec.ts, apps/app/src/server/identity/member-api.test.ts |
| AC-5 | e2e + unit (`bulkCandidates`) | e2e/specs/131-bulk-grant-tool.spec.ts, apps/app/web/src/app/admin/members/bulk-grant-logic.test.ts |
| AC-6 | e2e + unit (`checkGrantToAdd`) | e2e/specs/131-bulk-grant-tool.spec.ts, apps/app/src/contexts/identity-access/domain/bulk-grant.test.ts |

## Tác động domain
- Thuật ngữ: "Cấp thêm quyền" (cộng thêm một tool, kèm board nếu tool theo board, cho nhiều member) — thêm vào `docs/domain/ubiquitous-language.md` mục Identity & Access.
- Aggregate / invariant: quyền admin ngầm định giữ nguyên; cấp thêm không bao giờ xoá hàng quyền.
- Port: `UserAccessRepository.addToolGrant`. Event: không. ADR: không.

## UI
Không có canvas Design Artifact (phiên cloud không có agent `designer`; GATE 2 tự duyệt theo quyền uỷ): nút theo mẫu nút phụ, hộp thoại theo mẫu hộp "Sửa quyền" (033/063, `Dialog wide`).

- Nút "Cấp thêm quyền" `member-bulk-open` (secondary), ngay dưới dòng giới thiệu, trên bảng; chỉ hiện khi có member chưa khoá.
- Hộp thoại `member-bulk-dialog`, h2 "Cấp thêm quyền cho nhiều người", câu "Chỉ cộng thêm: quyền đang có của từng người giữ nguyên. Tài khoản admin và tài khoản đang khoá không có trong danh sách."
  - fieldset "Tool": radio `member-bulk-tool-option` (`data-tool`), nhãn tên tool.
  - Tool theo board: fieldset "Board": bộ chọn 058 `member-bulk-project-option` (`data-project-id`), câu "Chọn ít nhất một board."; chưa có board nào → `member-bulk-no-projects` "Chưa có board nào đang theo dõi. Thêm board ở Issue Translator trước."
  - fieldset "Người nhận": ô "Chọn tất cả" `member-bulk-select-all`; mỗi người `member-bulk-member-option` (`data-member-id`, ô chọn + username); người đã có đủ quyền đang chọn thêm nhãn "Đã có" `member-bulk-member-has`.
  - Danh mục đang tải `member-bulk-loading`; lỗi `member-bulk-catalog-error` + `member-bulk-catalog-retry`.
  - Nút `member-bulk-save` "Cấp thêm" (primary), `member-bulk-cancel` "Huỷ"; lỗi `member-bulk-error` "Không cấp được quyền, hãy thử lại."
- Kết quả trên trang `member-bulk-result` (`role="status"`): "Đã cấp thêm {tool} cho {n} người." + "{m} người đã có sẵn quyền này." (khi m > 0) + "Bỏ qua {k} tài khoản là admin hoặc đang khoá." (khi k > 0) + "{j} tài khoản không còn." (khi j > 0); nút đóng `member-bulk-result-close` "Đóng".

## Ngoài phạm vi
- Thu hồi quyền hàng loạt; cấp nhiều tool một lần (lặp lại hộp thoại).
- Cấp board đã thôi theo dõi.
- Tự cấp tool cho member mới (link mời làm việc này, 058).

## Câu hỏi mở
- (không — user đã chốt phạm vi; các điểm tự chốt D-1 `project_not_found`, D-5 ghi ở "Cần user xác nhận" của chiến dịch)

## Kế hoạch implement
1. Domain `bulk-grant.ts` + test; port `addToolGrant` + sqlite + test.
2. Use case `GrantToolToMembers` + test; route + auth line + test; wiring `wireIdentity`.
3. Web: `api.ts` (`postBulkGrant`), `bulk-grant-logic.ts` + test, `BulkGrantDialog.tsx`, nút + kết quả ở `MembersPage.tsx`, copy.
4. Hướng dẫn (bảng Màn hình nền tảng), thuật ngữ, roadmap ✅, whats-new.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator tự phân tích (agent `analyst` chưa đăng ký trong phiên cloud); uỷ toàn bộ → spec approved. 1b bỏ qua (D-6) |
| 2 Design | 2026-12-23 | Không có Design Artifact / agent `designer` trong phiên cloud: UI theo mẫu hộp "Sửa quyền" 033/063, tự duyệt theo quyền uỷ |
| 3 Khoá hành vi | 2026-12-23 | Orchestrator tự viết `e2e/specs/131-bulk-grant-tool.spec.ts` (agent `e2e-writer` chưa đăng ký); không chạy được đỏ tại chỗ (máy cloud không có Chromium); `pnpm e2e:lock` theo quyền uỷ (`node scripts/e2e-lock.mjs write`) |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo kế hoạch 1–3 (agent `implementer` chưa đăng ký). Không đổi e2e đã khoá nào |
| 5 Verify | 2026-12-23 | Không `pnpm install` trên cloud: typecheck, unit, e2e giao CI của PR #45 |
| 5b Dùng thử | – | Bỏ qua: phiên cloud không có trình duyệt cho `user-tester` |
| 6 Review | 2026-12-23 | Tự review diff (agent `reviewer` chưa đăng ký): route tool hệ thống `admin`; người thao tác đọc lại trong giao dịch; chỉ `INSERT … ON CONFLICT DO NOTHING`, không xoá hàng quyền, không đổi `granted_at` cũ; log không có username hay id board; nút trên trang không đổi số nút trong hàng (063 AC-4). Không còn must-fix |
| 6b Có gì mới | 2026-12-23 | Có note (`app`, admin); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` (agent chưa đăng ký) |
| 7 PR | 2026-12-23 | Chung PR #45 của chiến dịch; GATE 4 tự duyệt theo quyền uỷ toàn bộ |
