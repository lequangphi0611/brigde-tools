# ADR-0045: Context Logging Rules: bộ rule có phiên bản bất biến, Worklog đọc bản chụp theo ID + phiên bản

- Trạng thái: Accepted (2026-12-12, implement 093)
- Ngày: 2026-12-12
- Liên quan: story 093 (`docs/features/093-logging-rules-mapping/spec.md`), 094 (instruction, nhiều bộ), 095/096/099 (người đọc bản chụp), roadmap worklog-assistant mục "ADR cần viết" dòng 4, vision worklog-assistant 10.5 (B2) và quyết định 6; ADR-0028 (context theo tool, luật import), ADR-0008 (một chuỗi migration, thời gian từ `Clock`), ADR-0011 (event chỉ chứa ID), ADR-0044 (cổng Jira dùng chung trong tool)

## Bối cảnh
- GATE 2 của vision chọn B2: hai context trong tool worklog-assistant, **Logging Rules** (bộ rule, bảng ánh xạ, mẫu tham chiếu, instruction, share/copy, phiên bản) và **Worklog** (kết nối Jira, đọc worklog, nháp, kiểm, log, ví dụ sửa).
- Worklog cần bộ rule ở nhiều thời điểm: lúc AI soạn nháp (095), lúc kiểm trước khi log (096), và lâu sau đó khi chọn ví dụ sửa (099: loại ví dụ của phiên bản đã đổi ticket/mẫu) và đo G3 (đứt chuỗi khi rule đổi). Ba việc sau cần biết **chính xác** bộ rule đã dùng, kể cả khi người dùng đã sửa hay xoá bộ (094).
- Context không được import domain/repository của nhau (`apps/app/src/CLAUDE.md`, L9).
- Bộ rule có thể được sửa ở hai tab cùng lúc.

## Các lựa chọn
1. **Bộ rule có phiên bản bất biến**: mỗi lần lưu có thay đổi tạo phiên bản mới (toàn bộ nội dung, JSON đã chuẩn hoá); Worklog chỉ giữ `(ruleSetId, version)` và đọc **bản chụp** qua API đọc của Logging Rules, nối bằng adapter ở composition root. Lưu gửi phiên bản gốc; lệch thì từ chối.
2. Bộ rule sửa tại chỗ (một bản), Worklog sao chép nội dung rule vào mỗi nháp/ví dụ. Không cần phiên bản nhưng nhân bản dữ liệu, không so được "rule đã đổi chưa" giữa hai lần, và share/copy (100) cũng phải tự làm bản chụp.
3. Bảng chuẩn hoá theo dòng (dự án, mẫu, ticket mỗi thứ một bảng) có cột phiên bản. Truy vấn được từng phần nhưng ghi một phiên bản là nhiều bảng, và chưa có nhu cầu truy vấn theo phần.

## Quyết định
Chọn **1**.
- Code ở `apps/app/src/tools/worklog-assistant/contexts/logging-rules/{domain,application,infrastructure}`. Logging Rules và Worklog không import nhau (code không phải test). Logging Rules dùng `JiraGateway` của tool chỉ khi cần kiểm ticket (093b), không dùng gì khác của Worklog.
- `RuleSet { id, ownerUserId, createdAt }` + `RuleSetVersion { ruleSetId, version, savedAt, content }`. `version` tăng liên tục từ 1 theo từng bộ; phiên bản **không bao giờ bị sửa hay xoá** (094 xoá bộ thì giữ phiên bản hoặc đánh dấu bộ đã xoá, để tham chiếu cũ vẫn đọc được; chốt ở 094). ID bộ `AUTOINCREMENT`, không dùng lại.
- Lưu: kiểm + chuẩn hoá toàn bộ nội dung; `baseVersion` phải bằng phiên bản hiện hành (hoặc `null` khi chưa có bộ), không thì `version_conflict`; nội dung chuẩn hoá giống hệt phiên bản hiện hành thì không tạo phiên bản. Một transaction.
- **Bản chụp** `RuleSetSnapshot { ruleSetId, version, savedAt, rows[, instruction (094)] }`: `ReadRuleSetSnapshot.current(ownerUserId)` và `.of(ownerUserId, ruleSetId, version)` (chỉ của chính chủ; khác → `not_found`). Đây là hợp đồng với Worklog: chỉ thêm trường, không đổi nghĩa trường cũ. Port phía Worklog (do Worklog khai) và adapter bọc `ReadRuleSetSnapshot` ở composition root làm ở story đọc đầu tiên (095).
- Nội dung phiên bản lưu JSON một cột (`logging_rule_set_version.content`), đọc bằng schema strict; hỏng là lỗi lưu trữ.
- 093: mỗi người tối đa một bộ (index duy nhất theo owner, 094 xoá bằng migration mới). Không domain event, không dòng log (nội dung là dữ liệu công ty).

## Hệ quả
- Nháp, ví dụ sửa, số đo G3 chỉ cần lưu hai số; so "rule đã đổi chưa" là so `(ruleSetId, version)`.
- Dữ liệu tăng theo số lần lưu có thay đổi (mỗi phiên bản vài KB, tối đa 50 dự án). Chưa dọn phiên bản cũ; nếu cần sau này phải giữ mọi phiên bản còn được tham chiếu.
- Share/copy (100) là tạo bộ mới cho người nhận từ một bản chụp; không theo dõi gốc.
- Ngữ nghĩa khớp mẫu tham chiếu chốt ở spec 093 (D-3) nhưng code khớp nằm ở story dùng đầu tiên (096); 096 chọn chỗ đặt (Logging Rules công bố hàm khớp qua bản chụp hay Worklog tự khớp theo ngữ nghĩa đã chốt) và ghi bổ sung vào ADR này.
- Thêm luật vào L17 (`architecture.test.ts`): không import chéo hai context; `RuleSetRepository` chỉ khai ở application Logging Rules, chỉ `SqliteRuleSetRepository` cài, chỉ composition root dựng.

## Ghi nhận khi triển khai (093)
- Đúng quyết định. Code ở `apps/app/src/tools/worklog-assistant/contexts/logging-rules/`: domain `rule-text.ts` (NFC + trim, ký tự điều khiển, độ dài theo code point), `reference-pattern.ts` (`parseReferencePattern`, `{số}`/`{tên}`, bí danh `{so}`/`{ten}`), `project-mapping.ts` (`parseLogTicket`, `parseProjectMappings`, `RULE_SET_LIMITS`, `RuleSetIssue`), `rule-set.ts` (`ruleSetContentJson` dạng chuẩn, `sameRuleSetContent`, `snapshotOf`, `ruleSetSaveDecision`); application `rule-set-repository.port.ts`, `get-rule-set.ts` (`GetRuleSet`, uỷ cho `ReadRuleSetSnapshot.current`), `save-rule-set.ts` (`SaveRuleSet.save`, một `UnitOfWork.run`), `read-rule-set-snapshot.ts`; infrastructure `sqlite-rule-set-repository.ts`; migration `0023-logging-rule-set.sql` (`logging_rule_set` `AUTOINCREMENT` + index duy nhất `logging_rule_set_one_per_owner`; `logging_rule_set_version` khoá `(rule_set_id, version)`, `STRICT, WITHOUT ROWID`). Đọc `content` hỏng (sai schema strict hoặc không đúng chuỗi JSON dạng chuẩn `ruleSetContentJson`) → `StorageError("corrupt")`.
- **Đọc phiên bản đã lưu chỉ kiểm hình dạng, không chạy lại kiểm nghiệp vụ** (`parseProjectMappings`: giới hạn số mục/độ dài, B bắt buộc ticket, cú pháp mẫu…). Phiên bản là bất biến và đã qua kiểm của lúc lưu; siết luật về sau (story sau) chỉ áp cho lần lưu mới, không được làm phiên bản cũ đọc ra lỗi 500. Đổi hình dạng `content` thì theo kiểu chỉ thêm, mở rộng schema đọc (như `instruction` ở 094).
- `ReadRuleSetSnapshot` có test nhưng **chưa nối** ở composition root: chưa có người đọc tới 095 (spec 093 Câu hỏi 12).
- Thân `PUT /rules` có trần: quá `MAX_RULES_BODY_BYTES` byte (tính từ giới hạn của bộ, gấp đôi bộ hợp lệ lớn nhất với 4 byte/ký tự) hoặc chuỗi thô quá `MAX_RAW_RULE_STRING` đơn vị UTF-16 → `400 invalid_input` trước khi parse/kiểm; chuỗi dài nhưng dưới trần vẫn tới domain và nhận `too_long`.
- Thứ tự kiểm: thân sai hình dạng → `400 invalid_input`; nội dung sai → `400 invalid_rule_set` (tối đa 100 lỗi, theo thứ tự path); chỉ khi nội dung hợp lệ mới so `baseVersion` → `409 version_conflict`. Nên thân sai kèm `baseVersion` cũ nhận 400, không 409. `baseVersion` phải là số nguyên JSON hoặc `null` (`1.5`, `"1"` → `invalid_input`).
- `invalid_text` (ký tự điều khiển còn lại sau trim) kiểm **trước** mọi mã khác của mọi chuỗi, kể cả ticket và mẫu (tab trong mẫu là `invalid_text`, không phải `pattern_whitespace`).
- `too_many` của danh sách chuỗi đếm mục khác nhau, không rỗng (sau chuẩn hoá, gồm cả mục sai); chỉ số `k` trong path là vị trí trong mảng client gửi (trước khi bỏ mục rỗng, gộp trùng). Cặp loại việc không bao giờ bị bỏ: ticket trống trong cặp là `required` ở `.ticket`.
- Test đối chiếu `parseLogTicket` với `isJiraIssueKey` của Worklog đặt ở `application/log-ticket-parity.test.ts` (L7 cấm file `domain/`, kể cả test, import domain của context khác). Test `/__test__/reset` làm rỗng hai bảng và đặt lại ID ở `apps/app/src/test-harness/worklog-assistant.test.ts` (reset là route cấp app); không thêm route harness.
- L17 thêm ba luật: hai context Logging Rules và Worklog (code không phải test) không import nhau; `contexts/logging-rules` (kể cả test) không import `tools/worklog-assistant/shared/ports/**`, không nhắc `JiraGateway` (tới 093b); `RuleSetRepository` chỉ khai ở `application/rule-set-repository.port.ts`, chỉ `SqliteRuleSetRepository` cài, chỉ `composition-root.ts` dựng.
- Web (`apps/app/web/src/tools/worklog-assistant/features/rules/`): query `["worklog-assistant","rules"]` bật, `gcTime: 0`; form khởi tạo một lần từ dữ liệu đầu, mọi chuyển trạng thái qua reducer thuần `rulesReducer` (tải lại nền là action không đổi gì); không thêm chủ đề đẩy (route `self` vẫn phát `worklog-assistant.reminder` như mọi route `self` của tool, vô hại).
- Không dòng log, không domain event. e2e 093 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI.

## Bổ sung 094 (Proposed, 2026-12-12)
Spec `docs/features/094-rule-sets-instruction/spec.md` (D-2…D-6). Chờ GATE 1; chuyển Accepted khi 094 xong.
- **Instruction thuộc nội dung phiên bản:** `content = { rows, instruction }`; đổi chỉ instruction cũng tạo phiên bản mới. JSON dạng chuẩn **bỏ khoá `instruction` khi rỗng**, nên mọi phiên bản 093 (`{"rows":[...]}`) đã ở dạng chuẩn của 094, đọc ra `instruction: ""`, không chuyển dữ liệu, không `corrupt`. `RuleSetSnapshot` thêm `instruction` (chỉ thêm).
- **Nhiều bộ, tên, bộ đang dùng:** `RuleSet` thêm `name` (không thuộc phiên bản; đổi tên không tạo phiên bản; duy nhất không phân biệt hoa thường trong bộ còn sống, kiểm ở application), `active` (index duy nhất từng phần `WHERE active = 1` theo owner), `deletedAt`. Invariant: người có ≥ 1 bộ còn sống ⇔ đúng một bộ đang dùng. Bỏ index một-bộ-mỗi-người của 0023. Bộ có thể chưa có phiên bản (tạo bằng "Bộ mới").
- **Xoá bộ = xoá mềm** (`deleted_at`): bộ không còn trong danh sách, không sửa/chọn được, không khôi phục trên app; **phiên bản không bao giờ bị xoá**: `ReadRuleSetSnapshot.of(owner, ruleSetId, version)` đọc được cả bộ đã xoá, nên `(ruleSetId, version)` mà nháp (095), ví dụ (099), số đo G3 giữ luôn đọc được. Không xoá được bộ đang dùng khi còn bộ khác. ID vẫn `AUTOINCREMENT`, không dùng lại.
- **`ReadRuleSetSnapshot.current(owner)` = phiên bản hiện hành của bộ đang dùng.** Người đọc (095) lưu `(ruleSetId, version)` của bản chụp đã dùng, không lưu "bộ đang dùng".
- **Hợp đồng HTTP 093 giữ nguyên:** `GET`/`PUT /rules` nhắm bộ đang dùng khi không chỉ định bộ, response giữ đúng hình dạng 093 (`{ id, version, savedAt, rows }`, e2e 093 khoá); `PUT /rules` chỉ thêm khoá tuỳ chọn `ruleSetId`, `instruction` (vắng `instruction` = giữ instruction hiện hành). Danh sách, chi tiết (tên, instruction), tạo, đổi tên, xoá, đặt bộ đang dùng ở route mới `/rule-sets`, `/active-rule-set`.
- Migration mới `0024-logging-rule-sets-multi.sql`; không event, không dòng log (như 093).
