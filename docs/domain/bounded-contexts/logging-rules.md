# Bounded Context: Logging Rules (worklog-assistant)

Vị trí: `apps/app/src/tools/worklog-assistant/contexts/logging-rules/{domain,application,infrastructure}` (tool `worklog-assistant`, ADR-0028). HTTP: `tools/worklog-assistant/http/worklog-assistant-api.ts`. Ranh giới với Worklog và bản chụp theo phiên bản: ADR-0045 (Accepted, mục "Ghi nhận khi triển khai (093)"). Vision và lộ trình: `docs/product/tools/worklog-assistant/`. Tạo ở 093.

Mục đích (cả lộ trình): bộ rule log work của từng người: bảng ánh xạ dự án, mẫu tham chiếu (093), instruction văn xuôi, nhiều bộ, bộ đang dùng (094), Cải thiện bằng AI (098), share/copy (100); mỗi lần lưu có thay đổi là một phiên bản bất biến; context khác đọc **bản chụp** theo ID + phiên bản.

Phụ thuộc: không import context Worklog, `tools/translator`, `contexts/` gốc, `@app/ai-core`. Người dùng hiện tại nhận từ HTTP (`actorOf`). Kiểm mã ticket qua `JiraGateway` của tool (093b, chưa có ở 093).

## Model (093, spec `docs/features/093-logging-rules-mapping/spec.md`)
- `RuleSet` (gốc): `{ id, ownerUserId, createdAt }`. 093: mỗi người tối đa một bộ, tạo ngầm ở lần lưu đầu, không tên.
- `RuleSetVersion` (bất biến): `{ ruleSetId, version, savedAt, content }`, `version` 1, 2, 3… theo bộ; `content = { rows: ProjectMapping[] }` đã chuẩn hoá. Phiên bản hiện hành = lớn nhất.
- Chuẩn hoá chuỗi chung (`domain/rule-text.ts`): NFC rồi trim, ký tự điều khiển U+0000–U+001F, U+007F còn lại → `invalid_text` (kiểm trước mọi mã khác), độ dài đếm theo code point.
- `ProjectMapping` (VO, `domain/project-mapping.ts`, `parseProjectMappings`, giới hạn `RULE_SET_LIMITS`, lỗi `RuleSetIssue { path, code }`): `project` (1–100, duy nhất trong bộ không phân biệt hoa thường), `kind` `A` (log trên chính ticket đang làm) | `B` (log vào ticket cố định), `defaultLogTicket` (bắt buộc với B), `workTypeTickets` `{ workType, ticket }[]` (≤ 20, loại việc duy nhất trong dòng), `signals { jiraPrefixes, repos, keywords }` (mỗi danh sách ≤ 20), `referencePatterns` (1–10). Khoá ticket qua `parseLogTicket` (trim, chữ hoa, cùng luật `isJiraIssueKey` của Worklog). Chuẩn hoá: trim, NFC, bỏ phần tử rỗng, gộp trùng trong danh sách (giữ mục đầu, giữ thứ tự; tiền tố so không phân biệt hoa thường vì đã viết hoa, repo/từ khoá/mẫu so chính xác). `too_many` đếm mục khác nhau, không rỗng; chỉ số trong path là vị trí trong mảng client gửi. Bộ 0–50 dòng. Lỗi trả đủ danh sách `{ path, code }` (tối đa 100, theo thứ tự path).
- `ReferencePattern` (VO, `domain/reference-pattern.ts`): ký tự cố định xen chỗ trống `{số}` (chữ số, 1–18) và `{tên}` (`A-Za-z0-9._-`, 1–100); bí danh `{so}`, `{ten}` lưu dạng chuẩn. Kiểm: ≤ 300 ký tự, không khoảng trắng, không chỗ trống lạ / ngoặc lẻ, ≥ 1 chỗ trống, không hai chỗ trống liền nhau, ≥ 1 ký tự cố định. Không phải regex. Ngữ nghĩa khớp (spec 093 D-3, code ở 096): đoạn con, ký tự cố định không phân biệt hoa thường, chỗ trống ăn trọn, chặn đầu chữ/số; nhiều mẫu khớp một là đủ.
- Nội dung và phiên bản (`domain/rule-set.ts`): `ruleSetContentJson` (JSON dạng chuẩn `{"rows":[...]}` lưu ở cột `content`), `sameRuleSetContent`, `snapshotOf`, `ruleSetSaveDecision` (tạo bộ / phiên bản kế tiếp / không đổi / xung đột).
- `RuleSetSnapshot`: `{ ruleSetId, version, savedAt, rows }` (094 thêm `instruction`); hợp đồng chỉ thêm trường.
- Use case: `GetRuleSet.forUser` (`application/get-rule-set.ts`), `SaveRuleSet.save(userId, { baseVersion, rows })` (`application/save-rule-set.ts`: kiểm → so phiên bản gốc → không đổi thì `changed: false` → tạo phiên bản kế tiếp; một `UnitOfWork.run`), `ReadRuleSetSnapshot.current(owner)` / `.of(owner, ruleSetId, version)` (`application/read-rule-set-snapshot.ts`; API đọc công bố cho Worklog, chưa nối ở composition root: adapter từ 095).
- Port: `RuleSetRepository` (`application/rule-set-repository.port.ts`: `findByOwner`, `currentVersion`, `version`, `create`, `appendVersion`), cài bởi `SqliteRuleSetRepository` (`infrastructure/sqlite-rule-set-repository.ts`); migration `apps/app/src/shared/infrastructure/sqlite/migrations/0023-logging-rule-set.sql`: `logging_rule_set (id AUTOINCREMENT, owner_user_id, created_at)` + index duy nhất `logging_rule_set_one_per_owner`, `logging_rule_set_version (rule_set_id, version, content, saved_at)` khoá `(rule_set_id, version)`. Đọc `content` hỏng (sai schema strict / không ở dạng JSON chuẩn) → `StorageError("corrupt")`; đọc không chạy lại kiểm nghiệp vụ hiện hành (phiên bản bất biến, ADR-0045). Luật L17 (`apps/app/src/architecture.test.ts`): không import chéo với Worklog, không dùng `shared/ports/` của tool (tới 093b), `RuleSetRepository` chỉ khai/cài/dựng ở đúng ba chỗ.
- Route: `GET /api/worklog-assistant/rules` (`read`), `PUT /api/worklog-assistant/rules` (`self`; `400 invalid_input` / `400 invalid_rule_set` + `issues` / `409 version_conflict` + `current`; thân sai kiểm trước phiên bản). Không gọi Jira. Web: trang `/worklog-assistant/rules` (`apps/app/web/src/tools/worklog-assistant/features/rules/`).

## Invariant (093)
- Mỗi người tối đa một bộ rule; chỉ chính chủ đọc/sửa (admin cũng chỉ bộ của mình). Khoá tài khoản app giữ bộ rule.
- Mỗi phiên bản đã qua kiểm dòng ánh xạ và mẫu tham chiếu; phiên bản không bao giờ bị sửa hay xoá; số phiên bản tăng liên tục từ 1.
- Lưu từ phiên bản cũ (hoặc `null` khi đã có bộ) bị từ chối `version_conflict`; không ghi đè im lặng giữa các tab.
- Lưu nội dung giống hệt (sau chuẩn hoá) không tạo phiên bản.
- Nội dung bộ rule (mã ticket, repo, URL trong mẫu) không vào log, không rời server ngoài response cho chính chủ.

## Event
Không có (093).

## 094 (đề xuất, spec `docs/features/094-rule-sets-instruction/spec.md`, ADR-0045 "Bổ sung 094")
- **Instruction** (`domain/instruction.ts`): `RuleSetContent = { rows, instruction }`; 0–4000 code point, chuẩn hoá NFC + `\r\n`→`\n` + trim, ký tự điều khiển ngoài `\n` `\t` → `invalid_text`; lỗi ở path `instruction` trong `invalid_rule_set`. JSON dạng chuẩn bỏ khoá `instruction` khi rỗng (phiên bản 093 đã ở dạng chuẩn, đọc ra `""`). Đổi chỉ instruction tạo phiên bản mới.
- **`RuleSet`** thêm `name` (`domain/rule-set-name.ts`: 1–100, duy nhất không phân biệt hoa thường trong bộ còn sống, không thuộc phiên bản), `active`, `deletedAt`. Tối đa 10 bộ còn sống. Bộ có thể chưa có phiên bản. Bộ tạo ngầm (lưu lần đầu khi chưa có bộ) và bộ cũ của 093 tên "Bộ rule 1".
- **Use case mới:** `ListRuleSets`, `GetRuleSet.byId`, `CreateRuleSet`, `RenameRuleSet`, `ActivateRuleSet`, `DeleteRuleSet` (xoá mềm). `SaveRuleSet` nhận `ruleSetId?` (vắng = bộ đang dùng) và `instruction?` (vắng = giữ instruction hiện hành); bộ không tồn tại / đã xoá / của người khác → `rule_set_not_found`. `ReadRuleSetSnapshot.current` = bộ đang dùng; `.of` đọc được cả bộ đã xoá; bản chụp thêm `instruction`.
- **Lưu trữ:** migration `0024-logging-rule-sets-multi.sql` (bỏ `logging_rule_set_one_per_owner`; thêm `name`, `active`, `deleted_at`; index duy nhất từng phần `logging_rule_set_one_active ... WHERE active = 1`); `logging_rule_set_version` không đổi.
- **Route:** `GET`/`PUT /rules` giữ hình dạng 093 (nhắm bộ đang dùng; `PUT` thêm khoá tuỳ chọn `ruleSetId`, `instruction`, thêm `404 rule_set_not_found`); mới `GET /rule-sets`, `GET /rule-sets/:id`, `POST /rule-sets`, `PATCH /rule-sets/:id`, `DELETE /rule-sets/:id`, `PUT /active-rule-set`. Web: trang rule có thanh chọn bộ, ô instruction, `?set=<id>`.
- **Invariant thêm:** người có ≥ 1 bộ còn sống ⇔ đúng một bộ đang dùng; không xoá được bộ đang dùng khi còn bộ khác; xoá mềm không đụng phiên bản; đổi tên / đặt bộ đang dùng / xoá không tạo phiên bản.

## Sẽ thêm (story sau)
- 093b: kiểm mã ticket qua Jira khi lưu (cảnh báo, không chặn), phương thức mới của `JiraGateway`.
- 094: xem mục "094 (đề xuất)" ở trên.
- 095: port phía Worklog đọc bản chụp; 096: code khớp mẫu tham chiếu; 098: Cải thiện bằng AI (nhận = phiên bản mới); 100: share/copy.
