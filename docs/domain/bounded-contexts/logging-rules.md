# Bounded Context: Logging Rules (worklog-assistant)

Vị trí: `apps/app/src/tools/worklog-assistant/contexts/logging-rules/{domain,application,infrastructure}` (tool `worklog-assistant`, ADR-0028). HTTP: `tools/worklog-assistant/http/worklog-assistant-api.ts`. Ranh giới với Worklog và bản chụp theo phiên bản: ADR-0045 (Proposed). Vision và lộ trình: `docs/product/tools/worklog-assistant/`. Tạo ở 093.

Mục đích (cả lộ trình): bộ rule log work của từng người: bảng ánh xạ dự án, mẫu tham chiếu (093), instruction văn xuôi, nhiều bộ, bộ đang dùng (094), Cải thiện bằng AI (098), share/copy (100); mỗi lần lưu có thay đổi là một phiên bản bất biến; context khác đọc **bản chụp** theo ID + phiên bản.

Phụ thuộc: không import context Worklog, `tools/translator`, `contexts/` gốc, `@app/ai-core`. Người dùng hiện tại nhận từ HTTP (`actorOf`). Kiểm mã ticket qua `JiraGateway` của tool (093b, chưa có ở 093).

## Model (093, đề xuất, spec `docs/features/093-logging-rules-mapping/spec.md`)
- `RuleSet` (gốc): `{ id, ownerUserId, createdAt }`. 093: mỗi người tối đa một bộ, tạo ngầm ở lần lưu đầu, không tên.
- `RuleSetVersion` (bất biến): `{ ruleSetId, version, savedAt, content }`, `version` 1, 2, 3… theo bộ; `content = { rows: ProjectMapping[] }` đã chuẩn hoá. Phiên bản hiện hành = lớn nhất.
- `ProjectMapping` (VO, `domain/project-mapping.ts`): `project` (1–100, duy nhất trong bộ không phân biệt hoa thường), `kind` `A` (log trên chính ticket đang làm) | `B` (log vào ticket cố định), `defaultLogTicket` (bắt buộc với B), `workTypeTickets` `{ workType, ticket }[]` (≤ 20, loại việc duy nhất trong dòng), `signals { jiraPrefixes, repos, keywords }` (mỗi danh sách ≤ 20), `referencePatterns` (1–10). Khoá ticket qua `parseLogTicket` (trim, chữ hoa, cùng luật `isJiraIssueKey` của Worklog). Chuẩn hoá: trim, NFC, bỏ phần tử rỗng, gộp trùng trong danh sách. Bộ 0–50 dòng. Lỗi trả đủ danh sách `{ path, code }`.
- `ReferencePattern` (VO, `domain/reference-pattern.ts`): ký tự cố định xen chỗ trống `{số}` (chữ số, 1–18) và `{tên}` (`A-Za-z0-9._-`, 1–100); bí danh `{so}`, `{ten}` lưu dạng chuẩn. Kiểm: ≤ 300 ký tự, không khoảng trắng, không chỗ trống lạ / ngoặc lẻ, ≥ 1 chỗ trống, không hai chỗ trống liền nhau, ≥ 1 ký tự cố định. Không phải regex. Ngữ nghĩa khớp (spec 093 D-3, code ở 096): đoạn con, ký tự cố định không phân biệt hoa thường, chỗ trống ăn trọn, chặn đầu chữ/số; nhiều mẫu khớp một là đủ.
- `RuleSetSnapshot`: `{ ruleSetId, version, savedAt, rows }` (094 thêm `instruction`); hợp đồng chỉ thêm trường.
- Use case: `GetRuleSet.forUser`, `SaveRuleSet.save(userId, { baseVersion, rows })` (kiểm → so phiên bản gốc → không đổi thì `changed: false` → tạo phiên bản kế tiếp; một transaction), `ReadRuleSetSnapshot.current(owner)` / `.of(owner, ruleSetId, version)` (API đọc công bố cho Worklog qua adapter ở composition root, từ 095).
- Port: `RuleSetRepository` (bảng `logging_rule_set`, `logging_rule_set_version`, migration dự kiến `0023-logging-rule-set.sql`), cài bởi `SqliteRuleSetRepository`.
- Route: `GET /api/worklog-assistant/rules` (`read`), `PUT /api/worklog-assistant/rules` (`self`; `400 invalid_input` / `400 invalid_rule_set` + `issues` / `409 version_conflict` + `current`). Không gọi Jira.

## Invariant (093)
- Mỗi người tối đa một bộ rule; chỉ chính chủ đọc/sửa (admin cũng chỉ bộ của mình). Khoá tài khoản app giữ bộ rule.
- Mỗi phiên bản đã qua kiểm dòng ánh xạ và mẫu tham chiếu; phiên bản không bao giờ bị sửa hay xoá; số phiên bản tăng liên tục từ 1.
- Lưu từ phiên bản cũ (hoặc `null` khi đã có bộ) bị từ chối `version_conflict`; không ghi đè im lặng giữa các tab.
- Lưu nội dung giống hệt (sau chuẩn hoá) không tạo phiên bản.
- Nội dung bộ rule (mã ticket, repo, URL trong mẫu) không vào log, không rời server ngoài response cho chính chủ.

## Event
Không có (093).

## Sẽ thêm (story sau)
- 093b: kiểm mã ticket qua Jira khi lưu (cảnh báo, không chặn), phương thức mới của `JiraGateway`.
- 094: instruction trong phiên bản, nhiều bộ có tên, bộ đang dùng, xoá bộ (tham chiếu phiên bản cũ vẫn đọc được).
- 095: port phía Worklog đọc bản chụp; 096: code khớp mẫu tham chiếu; 098: Cải thiện bằng AI (nhận = phiên bản mới); 100: share/copy.
