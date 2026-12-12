# 094 — Bộ rule: instruction văn xuôi, nhiều bộ, bộ đang dùng, xoá bộ

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Logging Rules** (`tools/worklog-assistant/contexts/logging-rules`, mở rộng 093: instruction trong nội dung phiên bản, tên bộ, bộ đang dùng, xoá mềm bộ; **một migration mới**). Không đổi context Worklog, `JiraGateway`, Identity & Access, `packages/*`. Web: mở rộng trang `/worklog-assistant/rules` của 093
- Cần UI: **có**: trang "Bộ rule log work" thêm ô instruction, thanh chọn bộ (chọn bộ đang xem, đánh dấu / đặt bộ đang dùng, tạo bộ, đổi tên, xoá bộ), trạng thái "không tìm thấy bộ". Không thêm mục sidebar, không đổi trang "Kết nối Jira". Mục UI để trống chờ designer (yêu cầu ở D-9)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 094 (M2, cỡ S, phụ thuộc 093: "Bộ rule — instruction và nhiều bộ: ô instruction văn xuôi (format comment, cách chọn ticket, giờ, ngoại lệ) thuộc phiên bản rule; một người nhiều bộ rule, chọn bộ đang dùng; xoá bộ rule (nháp và ví dụ cũ vẫn giữ tham chiếu phiên bản)"), "Đường găng" (093 → 094, xong trước 095), "Đường cắt" ("Nhiều bộ rule (094) → Một bộ mỗi người; 100 copy thì ghi đè sau xác nhận"). `vision.md` quyết định 6, 10.5 (B2), thuật ngữ mục 8. Nền: spec 093 (D-4, D-5, D-6, Workflow log), ADR-0045 (mục "Ghi nhận khi triển khai (093)"), `docs/domain/bounded-contexts/logging-rules.md`.

## User story
Là một người dùng được cấp Worklog Assistant (member hoặc admin), tôi muốn viết thêm một đoạn instruction văn xuôi cho bộ rule (format comment, cách chọn ticket, cách tính giờ, ngoại lệ), có nhiều bộ rule và chọn bộ nào đang dùng, và xoá bộ không còn cần, để AI soạn nháp (095) và bước kiểm (096) theo đúng cách tôi làm hiện tại, mà nháp và ví dụ cũ vẫn biết chính xác phiên bản rule đã dùng.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, sau commit `a6f18cb` 093 done)
- **Domain** (`contexts/logging-rules/domain/`): `RuleSet { id, ownerUserId, createdAt }` (không tên); `RuleSetContent { rows }`; `ruleSetContentJson` (JSON dạng chuẩn, khoá cố định), `sameRuleSetContent` (so chuỗi JSON chuẩn), `snapshotOf`, `ruleSetSaveDecision(current, baseVersion, content)` (đã xử lý bộ chưa có phiên bản: `current = null`, `baseVersion = null` → phiên bản 1). `rule-text.ts`: `normalizeRuleText` (NFC + trim), `hasControlChar`, `charLength`, `caseInsensitiveKey`.
- **Application:** `RuleSetRepository` (`findByOwner`, `currentVersion`, `version`, `create`, `appendVersion`); `SaveRuleSet.save(userId, { baseVersion, rows })` (một `UnitOfWork.run`); `GetRuleSet.forUser`; `ReadRuleSetSnapshot.current(owner)` / `.of(owner, ruleSetId, version)` (có test, **chưa nối** ở composition root, chưa ai đọc tới 095).
- **Lưu trữ:** migration cuối `0023-logging-rule-set.sql`: `logging_rule_set (id AUTOINCREMENT, owner_user_id, created_at)` + `logging_rule_set_one_per_owner` (index duy nhất, migration 0023 ghi rõ "094 xoá index này"); `logging_rule_set_version (rule_set_id, version, content, saved_at)` khoá `(rule_set_id, version)`. Đọc `content`: schema strict + phải đúng chuỗi `ruleSetContentJson`, không thì `StorageError("corrupt")`.
- **HTTP** (`http/worklog-assistant-api.ts`): `GET /rules` (`read`, query lạ → 400) trả `{ ruleSet: { id, version, savedAt, rows } | null }`; `PUT /rules` (`self`) thân strict `{ baseVersion, rows }`, trần `MAX_RULES_BODY_BYTES`, chuỗi thô ≤ `MAX_RAW_RULE_STRING` (2000) → `400 invalid_input`; `400 invalid_rule_set` + `issues`; `409 version_conflict` + `current`. Mọi route `self` 2xx phát chủ đề `worklog-assistant.reminder` (092).
- **Web** (`web/src/tools/worklog-assistant/features/rules/`): `WorklogRulesPage`, `RulesEditor`, `RuleRowCard`, `RulesSaveBar`, `FieldErrors`, `rules-logic.ts` (reducer thuần `rulesReducer`, `formOf`, `baseOf`, `payloadOf`, `sameForm`, `vnTimeLabel`, `fieldErrorsOf`), `api.ts`, `use-worklog-rules.ts`; query `["worklog-assistant","rules"]` qua `GET /rules`; route `/worklog-assistant/rules` không search param; `nav-worklog-home` `activeOn` gồm `/worklog-assistant/rules`. `shared/ui/Dialog.tsx` có sẵn (modal).
- **e2e đã khoá phải xanh, không re-lock:** `e2e/specs/093-logging-rules-mapping.spec.ts` (8 test) và 088–092, 049. Ràng buộc 093 e2e đặt lên 094 (đọc file spec):
  - `GET /rules` 200: `Object.keys(body)` **đúng** `["ruleSet"]`; `ruleSet` so `toEqual({ id, version, savedAt, rows })` → **không thêm khoá nào** vào `ruleSet` hay vào thân.
  - Nút "Lưu" trên trang phải gửi **`PUT /api/worklog-assistant/rules`** (`waitForResponse` theo đúng path); response so `toEqual({ changed, ruleSet: { id, version, savedAt, rows } })` → response của `PUT /rules` **giữ nguyên hình dạng 093**; thân gửi chỉ bị kiểm `baseVersion`, `rows` (thêm khoá tuỳ chọn được).
  - `PUT /rules` từ API: thân thiếu `baseVersion`, khoá lạ `userId`, `kind "C"`, `rows` không phải mảng, JSON hỏng → `400 { error: "invalid_input" }`; `GET /rules?x=1` → 400; `baseVersion: null` khi đã có bộ → `409 { error: "version_conflict", current: { version, savedAt } }`.
  - Trang khi người dùng chưa có bộ nào: `data-state="ready"`, `worklog-rules-version` "Chưa lưu lần nào", `worklog-rules-empty`, `worklog-rules-add-row`, 0 `worklog-rules-row`; lưu lần đầu gửi `baseVersion: null`. Testid, copy, luật lỗi theo ô, xung đột, Huỷ thay đổi của 093 giữ nguyên.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 094; 093 đã để chỗ (index một bộ mỗi người ghi "094 xoá", hợp đồng bản chụp "094 thêm `instruction`", ID `AUTOINCREMENT` để xoá bộ không dùng lại ID).
2. **Hợp đồng `/rules` của 093 bị e2e khoá đóng băng** (xem Hiện trạng): không thêm được `instruction` hay tên vào response `GET`/`PUT /rules`, và nút Lưu phải đi qua `PUT /rules`. Mặc định (D-6): `/rules` giữ nguyên hình dạng, nhắm **bộ đang dùng** khi không chỉ định bộ; `PUT /rules` nhận thêm hai khoá **tuỳ chọn** `ruleSetId`, `instruction` (thân 093 vẫn hợp lệ, nghĩa không đổi); đọc instruction, tên, danh sách bộ qua route mới `/rule-sets`. Hệ quả: sau khi lưu, web không đọc instruction đã chuẩn hoá từ response mà tự chuẩn hoá bằng **cùng luật** (luật nhỏ, thuần, có test đối chiếu bảng ca hai phía) (Câu hỏi 2).
3. **"Xoá bộ, nháp và ví dụ cũ vẫn giữ tham chiếu phiên bản"** ⇒ xoá **mềm**: bộ có `deleted_at`, không còn trong danh sách, không sửa/chọn được, nhưng mọi phiên bản vẫn đọc được qua `ReadRuleSetSnapshot.of` (Câu hỏi 4). Chưa có người đọc bản chụp (095/096/099 sau), nên 094 chỉ khoá bằng unit test.
4. **Bộ đang dùng phải luôn xác định** để 095 không phải đoán: mặc định invariant "người có ≥ 1 bộ còn sống ⇔ đúng một bộ đang dùng"; bộ đầu tiên tự là bộ đang dùng; **không xoá được bộ đang dùng khi còn bộ khác** (đổi bộ đang dùng trước); xoá bộ duy nhất thì về trạng thái chưa có bộ của 093 (Câu hỏi 5).
5. **Cỡ S là sát.** Phạm vi gồm: instruction (domain nhỏ, ô văn xuôi), tên + 4 route mới (tạo, đổi tên, đặt bộ đang dùng, xoá) + đọc danh sách/chi tiết, migration, thanh chọn bộ + 3 hộp thoại trên web. Phần server mỗi thứ nhỏ; rủi ro cỡ nằm ở web. Mặc định giữ một story như roadmap; nếu cần ra sớm cho 095 thì tách 094a (instruction, 095 cần) / 094b (nhiều bộ) (Câu hỏi 1). Không làm "nhân bản bộ" (copy là 100).
6. **Instruction là dữ liệu công ty** (format comment, tên khách hàng có thể có): như bảng ánh xạ, không vào log, không rời server ngoài response cho chính chủ; vào prompt AI chỉ ở 095 (bằng key của chính người dùng).
7. **Tên bộ không thuộc phiên bản.** Đổi tên, đặt bộ đang dùng, xoá không tạo phiên bản (bản chụp, G3, ví dụ chỉ quan tâm nội dung). Instruction thì có (roadmap: "thuộc phiên bản rule"): đổi chỉ instruction cũng là phiên bản mới.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Phạm vi trong context
Mọi thay đổi trong `contexts/logging-rules/{domain,application,infrastructure}` + route trong `http/worklog-assistant-api.ts` + web `features/rules`. Luật import và L17 của 093 giữ nguyên (không import Worklog, không `JiraGateway`; `RuleSetRepository` chỉ khai/cài/dựng ở ba chỗ). Không event, không dòng log.

### D-2. Instruction (thuộc nội dung phiên bản, domain `domain/instruction.ts`, thuần)
- `RuleSetContent = { rows, instruction }`, `instruction: string` ("" = không có).
- **Chuẩn hoá** (`normalizeInstruction`): NFC → `\r\n` và `\r` thành `\n` → trim đầu/cuối (khoảng trắng và dòng trống). Giữ nguyên dòng trống, thụt lề, tab ở giữa.
- **Kiểm** (`parseInstruction`, mã đầu tiên gặp, đường dẫn `instruction`): còn ký tự điều khiển ngoài `\n`, `\t` (U+0000–U+0008, U+000B–U+001F, U+007F) → `invalid_text`; > **4000** code point → `too_long` (Câu hỏi 3). Rỗng hợp lệ.
- Lỗi instruction đi chung danh sách `issues` của `invalid_rule_set` (cùng thứ tự path: `instruction` đứng trước `rows…`), nên một lần lưu báo đủ lỗi bảng và lỗi instruction.
- **JSON dạng chuẩn:** `ruleSetContentJson` ghi `{"rows":[...]}` khi instruction rỗng, `{"rows":[...],"instruction":"..."}` khi có. Nhờ vậy mọi phiên bản 093 (không có khoá `instruction`) **đã ở dạng chuẩn** của 094: đọc ra `instruction: ""`, không bị `corrupt`, không cần chuyển dữ liệu. `sameRuleSetContent` vẫn so chuỗi chuẩn (gồm instruction).
- `RuleSetSnapshot` thêm `instruction: string` (chỉ thêm, ADR-0045).

### D-3. Tên bộ (domain `domain/rule-set-name.ts`, thuần)
- `parseRuleSetName`: `normalizeRuleText` (NFC + trim); rỗng → `required`; ký tự điều khiển → `invalid_text`; > 100 code point → `too_long`.
- **Duy nhất** trong các bộ **còn sống** của một người, so `caseInsensitiveKey` (NFC + chữ thường) → `duplicate_name`. Kiểm ở application trong transaction (SQLite `lower()` không đúng Unicode; một tiến trình), không index DB.
- Tên mặc định khi bộ được tạo ngầm (lưu lần đầu qua `PUT /rules` lúc chưa có bộ nào, như 093) và cho bộ đã có từ 093 (migration): **"Bộ rule 1"** (Câu hỏi 6).
- Tối đa **10 bộ còn sống** mỗi người → `too_many_rule_sets` (Câu hỏi 7). Bộ đã xoá không tính.

### D-4. Bộ rule, bộ đang dùng, xoá (domain + application)
- `RuleSet { id, ownerUserId, name, active, createdAt, deletedAt }`. Bộ **có thể chưa có phiên bản nào** (tạo bằng "Bộ mới", D-6), như `ruleSetSaveDecision` đã hỗ trợ: lần lưu đầu của bộ đó gửi `baseVersion: null` → phiên bản 1.
- **Invariant bộ đang dùng:** người có ≥ 1 bộ còn sống ⇔ đúng một bộ còn sống có `active`; bộ đã xoá không bao giờ `active`.
- **Use case** (application, mỗi cái một `UnitOfWork.run`, `at` từ `Clock`):
  - `ListRuleSets.forUser(userId)` → các bộ còn sống, theo `createdAt` rồi `id` tăng dần, mỗi bộ `{ id, name, active, version | null, savedAt | null }` (phiên bản hiện hành).
  - `GetRuleSet.byId(userId, ruleSetId)` → bộ còn sống của chính người đó + phiên bản hiện hành (`rows`, `instruction`; chưa có phiên bản → `rows: []`, `instruction: ""`, `version: null`), hoặc `not_found` (không có, của người khác, đã xoá). `GetRuleSet.forUser(userId)` (093) đổi nghĩa thành bản chụp của **bộ đang dùng**.
  - `CreateRuleSet.create(userId, { name })` → tên hợp lệ, không trùng, chưa đủ 10 → bộ mới **chưa có phiên bản**, `active` = (người đó chưa có bộ còn sống nào). Không đổi bộ đang dùng khi đã có.
  - `RenameRuleSet.rename(userId, ruleSetId, { name })` → không tạo phiên bản; tên giống hệt tên hiện tại (sau chuẩn hoá) → thành công, không ghi; trùng (so với **bộ khác**) → `duplicate_name`.
  - `ActivateRuleSet.activate(userId, ruleSetId)` → bộ còn sống của chính người đó thành bộ đang dùng, bộ cũ bỏ `active`; đã là bộ đang dùng → thành công, không ghi.
  - `DeleteRuleSet.delete(userId, ruleSetId)` → bộ đang dùng và còn bộ khác → `rule_set_active`; còn lại: `deleted_at = at`, `active = 0`. **Không xoá, không sửa phiên bản nào.** Xoá bộ duy nhất → người đó về 0 bộ (trang 093 "Chưa lưu lần nào"; lần lưu kế tiếp tạo ngầm bộ mới, ID mới).
  - `SaveRuleSet.save(userId, { ruleSetId?, baseVersion, rows, instruction? })`:
    1. kiểm + chuẩn hoá `rows` (093) và `instruction` (D-2, nếu có); lỗi → `invalid_rule_set` + đủ danh sách, không ghi;
    2. xác định bộ đích: có `ruleSetId` → bộ còn sống của chính người đó, không thì `rule_set_not_found`; không có `ruleSetId` → bộ đang dùng; không có bộ nào → (khi `baseVersion` là `null`) tạo ngầm bộ "Bộ rule 1", `active`, như 093;
    3. `instruction` vắng → giữ instruction của phiên bản hiện hành (`""` nếu chưa có) để client 093 không xoá mất instruction;
    4. so `baseVersion` / không đổi / phiên bản kế tiếp: đúng như 093 (`ruleSetSaveDecision`). Thứ tự lỗi giữ như 093: thân sai → 400 trước, nội dung sai → 400, rồi bộ không tồn tại → 404, rồi phiên bản → 409.
  - `ReadRuleSetSnapshot.current(owner)` → phiên bản hiện hành của **bộ đang dùng** (chưa có bộ hoặc bộ đang dùng chưa có phiên bản → `null`). `.of(owner, ruleSetId, version)` → đúng phiên bản của **bất kỳ bộ nào của người đó, kể cả đã xoá** (tham chiếu cũ của nháp/ví dụ vẫn đọc được); bộ của người khác / phiên bản không có → `not_found`. Bản chụp có thêm `instruction`.

### D-5. Lưu trữ
- Migration mới `0024-logging-rule-sets-multi.sql` (không sửa 0023):
  - `DROP INDEX logging_rule_set_one_per_owner`;
  - `logging_rule_set` thêm `name TEXT NOT NULL DEFAULT 'Bộ rule 1'`, `active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1))`, `deleted_at TEXT` (NULL = còn sống); `UPDATE logging_rule_set SET active = 1` (mỗi người có tối đa một bộ ở 093 ⇒ đúng một bộ đang dùng);
  - `CREATE UNIQUE INDEX logging_rule_set_one_active ON logging_rule_set(owner_user_id) WHERE active = 1`.
  - `logging_rule_set_version` không đổi. **Cần kiểm chứng** khi implement (test migration): `ALTER TABLE … ADD COLUMN` với `NOT NULL DEFAULT` + `CHECK` trên bảng `STRICT` chạy được với bản SQLite của dự án; không được thì dựng lại bảng trong migration (giữ ID và `sqlite_sequence`).
- `RuleSetRepository` (thay các phương thức 093 theo nhu cầu, implementer chốt tên): đọc bộ còn sống theo người (`listLiveByOwner`), bộ theo ID gồm cả đã xoá (`findById`), bộ đang dùng (`findActive`), `currentVersion`, `version`, `create(owner, name, active, at)`, `rename`, `setActive(owner, ruleSetId)` (bỏ `active` bộ cũ rồi đặt bộ mới, trong cùng transaction), `markDeleted(ruleSetId, at)`, `appendVersion`. Vẫn không có phương thức sửa hay xoá phiên bản.
- `/__test__/reset` (`clearAllTables`) vẫn làm rỗng hai bảng và đặt lại ID; không route harness mới.

### D-6. HTTP (`/api/worklog-assistant/*`, `createApiRouter`, `Cache-Control: no-store`, người đọc/sửa luôn là người dùng của phiên)
**Giữ hợp đồng 093 (`/rules`), chỉ thêm khoá tuỳ chọn ở thân `PUT`:**

| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /rules` | `read` | không query | `200 { ruleSet: RuleSetDto \| null }`: **bộ đang dùng**, hình dạng 093 (`{ id, version, savedAt, rows }`, không instruction, không tên); `null` khi chưa có bộ hoặc bộ đang dùng chưa có phiên bản |
| `PUT /rules` | `self` | thân strict `{ baseVersion, rows, ruleSetId?: number (nguyên dương), instruction?: string }` | như 093 (`200 { changed, ruleSet: RuleSetDto }` hình dạng 093, `id` = bộ đích; `400 invalid_input`; `400 invalid_rule_set` + `issues` (thêm path `instruction`); `409 version_conflict`) · **mới** `404 { error: "rule_set_not_found" }` (`ruleSetId` không có / của người khác / đã xoá) |

**Mới (`/rule-sets`, `/active-rule-set`):**

| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /rule-sets` | `read` | không query | `200 { ruleSets: RuleSetSummaryDto[] }` (còn sống, thứ tự tạo) |
| `GET /rule-sets/:id` | `read` | `:id` nguyên dương (khác → `400 invalid_input`) | `200 { ruleSet: RuleSetDetailDto }` · `404 { error: "not_found" }` |
| `POST /rule-sets` | `self` | strict `{ name: string }` | `201 { ruleSet: RuleSetSummaryDto }` · `400 { error: "invalid_name", code: "required" \| "too_long" \| "invalid_text" }` · `409 { error: "duplicate_name" }` · `409 { error: "too_many_rule_sets", max: 10 }` |
| `PATCH /rule-sets/:id` | `self` | strict `{ name: string }` | `200 { ruleSet: RuleSetSummaryDto }` · `400 invalid_name` · `409 duplicate_name` · `404 not_found` |
| `DELETE /rule-sets/:id` | `self` | không thân | `204` · `409 { error: "rule_set_active" }` · `404 not_found` |
| `PUT /active-rule-set` | `self` | strict `{ ruleSetId: number }` | `200 { ruleSets: RuleSetSummaryDto[] }` (danh sách sau khi đổi) · `404 not_found` |

```ts
type RuleSetSummaryDto = { id: number; name: string; active: boolean; version: number | null; savedAt: string | null };
type RuleSetDetailDto = RuleSetSummaryDto & { rows: ProjectMappingDto[]; instruction: string };
```
- Trần thân `PUT /rules`: `MAX_RULES_BODY_BYTES` tính lại có cộng instruction tối đa; instruction có trần chuỗi thô riêng (vd `2 × 4000` đơn vị UTF-16 + phần chuẩn hoá) thay cho `MAX_RAW_RULE_STRING` (2000) vốn nhỏ hơn giới hạn instruction; quá → `400 invalid_input`. Dài nhưng dưới trần → tới domain, nhận `too_long`.
- Thân `PUT /rules` của client 093 (`{ baseVersion, rows }`) giữ nguyên nghĩa: bộ đang dùng (hoặc tạo bộ đầu tiên), instruction giữ nguyên.
- Mọi route `self` 2xx vẫn phát chủ đề `worklog-assistant.reminder` (092, vô hại). Không thêm chủ đề.

### D-7. Web
- Route `/worklog-assistant/rules` thêm search param tuỳ chọn `set` (giữ nguyên văn chuỗi; server quyết). Vắng → mở **bộ đang dùng**; người chưa có bộ → trang trống của 093 (gửi `PUT /rules` không `ruleSetId`).
- Query: `["worklog-assistant", "rule-sets"]` (`GET /rule-sets`) và `["worklog-assistant", "rule-sets", id]` (`GET /rule-sets/:id`), `gcTime: 0` như 093. Trang không còn dùng `GET /rules`.
- Form (tách khỏi query, reducer thuần như 093) thêm trường `instruction`: tính vào "Có thay đổi chưa lưu", "Huỷ thay đổi", xung đột, "Tải bản mới nhất". Lưu = `PUT /rules` với `ruleSetId` của bộ đang xem (khi có), `baseVersion`, `rows`, `instruction`. `200` → form = `rows` của response + instruction đã gửi **chuẩn hoá bằng `normalizeInstruction` phía web** (cùng luật D-2, test đối chiếu cùng bảng ca với domain); làm mới danh sách bộ (phiên bản/giờ lưu trong thanh chọn).
- `404 rule_set_not_found` khi lưu → báo bộ đã bị xoá ở nơi khác, form giữ nguyên (người dùng còn chép được), có lối mở bộ đang dùng. `GET /rule-sets/:id` 404 hoặc `set` không phải số nguyên dương → trạng thái trang "không tìm thấy bộ" với lối mở bộ đang dùng.
- Đổi bộ đang xem (chọn trong danh sách, sau "Bộ mới") khi form có thay đổi chưa lưu → hộp xác nhận bỏ thay đổi (Câu hỏi 8). "Dùng bộ này", "Đổi tên" không đụng form nên không hỏi.
- "Xoá bộ" luôn qua hộp xác nhận (`shared/ui/Dialog`), nói rõ: bộ biến mất khỏi danh sách, không khôi phục được trên app; xoá xong mở bộ đang dùng (hoặc trang trống khi hết bộ). Nút xoá vô hiệu với bộ đang dùng khi còn bộ khác (kèm lý do); server vẫn chặn `409`.
- "Bộ mới": hộp thoại nhập tên (gợi ý sẵn "Bộ rule N" với N = số bộ + 1, sửa được), tạo xong mở bộ mới (`?set=<id>`, trống, "Chưa lưu lần nào"). "Đổi tên": hộp thoại nhập tên. Lỗi tên hiện dưới ô trong hộp thoại.

### D-8. Không làm ở 094
Nhân bản bộ / tạo bộ từ bộ khác (100 làm copy); khôi phục bộ đã xoá; xem lịch sử phiên bản; sắp xếp bộ; chọn bộ đang dùng từ trang khác (095 sẽ đọc bộ đang dùng); Cải thiện bằng AI cho instruction (098).

### D-9. Yêu cầu cho designer (không phải thiết kế)
- **Giữ nguyên** mọi phần tử, copy, testid của 093 trên trang rule và trang "Kết nối Jira" (e2e 093 khoá). Trạng thái chưa có bộ nào trông như 093 (có thể thêm ô instruction).
- **Thanh chọn bộ** (đầu trang, trên dòng "Phiên bản N · Lưu lúc …"): chọn bộ đang xem (tên + dấu "Đang dùng"), nút "Dùng bộ này" (chỉ khi bộ đang xem không phải bộ đang dùng), "Bộ mới", "Đổi tên", "Xoá bộ". 720px, theme tối.
- **Ô instruction** (thuộc form, đề xuất ngay dưới đoạn giới thiệu, trên danh sách dự án): nhãn "Instruction", gợi ý nêu ví dụ nội dung (format comment, cách chọn ticket, cách tính giờ, ngoại lệ) và "Tối đa 4000 ký tự"; bộ đếm ký tự; lỗi `too_long`, `invalid_text` dưới ô như lỗi ô khác của 093 (`worklog-rules-field-error` `data-path="instruction"`). Chỗ để nút "Cải thiện bằng AI" (098) sau này, chưa vẽ nút.
- **Hộp thoại:** Bộ mới (ô tên + Tạo/Huỷ), Đổi tên (ô tên + Lưu/Huỷ), Xoá bộ (xác nhận, tên bộ trong câu), Bỏ thay đổi khi đổi bộ. Lỗi `required`, `too_long`, `invalid_text`, `duplicate_name`, `too_many_rule_sets` (đủ 10 bộ thì "Bộ mới" vô hiệu kèm câu).
- **Trạng thái mới:** không tìm thấy bộ (`set` sai hoặc bộ đã xoá); lưu gặp `rule_set_not_found`; lỗi khi đặt bộ đang dùng / xoá / đổi tên (mạng, 5xx).
- **`data-testid` đề xuất** (chốt ở design): `worklog-rules-sets` (thanh chọn), `worklog-rules-set-select`, `worklog-rules-set-active-badge`, `worklog-rules-set-activate`, `worklog-rules-set-new`, `worklog-rules-set-rename`, `worklog-rules-set-delete`, `worklog-rules-set-dialog` (`data-kind` = new / rename / delete / discard), `worklog-rules-set-name-input`, `worklog-rules-set-dialog-confirm`, `worklog-rules-set-dialog-cancel`, `worklog-rules-set-name-error` (`data-code`), `worklog-rules-set-error` (lỗi thao tác bộ), `worklog-rules-instruction`, `worklog-rules-instruction-count`, `worklog-rules-not-found`, `worklog-rules-open-active`, `worklog-rules-set-gone` (lưu gặp 404). Trên `worklog-rules` thêm `data-set-id`, `data-active` (`"true"`/`"false"`).

## Acceptance criteria
Nhân vật, đồng hồ, dữ liệu như spec 093: member "mai" chỉ được cấp worklog-assistant, chưa đặt địa chỉ Jira (bộ rule không cần Jira); member "an"; admin; "khach" không được cấp tool. Đồng hồ server `2026-12-11T03:00:00Z` (10:00 giờ VN); trình duyệt `America/Los_Angeles`. `RULES_INPUT` / `RULES_V1` của spec 093. `INSTR_INPUT` = `"  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n"`; dạng chuẩn `INSTR_V` = `"Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút"`.

```gherkin
Scenario: AC-1 Instruction thuộc phiên bản rule
  Given mai có bộ rule phiên bản 1 = RULES_V1 (đặt qua PUT /rules như 093), bộ tên "Bộ rule 1", đang dùng
  When mai mở /worklog-assistant/rules, gõ INSTR_INPUT vào ô instruction rồi bấm "Lưu"
  Then trang báo "Đã lưu phiên bản 2.", ô instruction hiện INSTR_V, không còn "Có thay đổi chưa lưu"
  And GET /rule-sets/{id} trả instruction = INSTR_V, version 2, rows = RULES_V1
  And GET /rules vẫn trả đúng các khoá { id, version: 2, savedAt, rows } (không có instruction)
  When mai bấm "Lưu" lần nữa không sửa gì
  Then "Không có thay đổi, vẫn là phiên bản 2."
  When mai sửa instruction rồi bấm "Huỷ thay đổi"
  Then ô instruction về INSTR_V, không có request ghi
  When PUT /rules gửi { baseVersion: 2, rows: RULES_INPUT } (thân 093, không instruction)
  Then 200 changed false, version 2; GET /rule-sets/{id} vẫn instruction = INSTR_V (không bị xoá)
  When mai gõ instruction 4001 ký tự rồi bấm "Lưu"
  Then trang báo "Có 1 lỗi, chưa lưu.", lỗi dưới ô instruction (data-path "instruction", data-code "too_long"), phiên bản vẫn 2
  And mai tải lại trang thì ô instruction là INSTR_V

Scenario: AC-2 Nhiều bộ rule: tạo, xem, lưu độc lập
  Given mai có bộ "Bộ rule 1" phiên bản 2 (RULES_V1 + INSTR_V), đang dùng
  When mai bấm "Bộ mới", nhập "bộ rule 1" (trùng, khác hoa thường) và bấm Tạo
  Then hộp thoại báo lỗi duplicate_name, không bộ nào được tạo
  When mai nhập "Dự án ngoài giờ" và bấm Tạo
  Then URL có ?set=<id mới>, trang trống "Chưa lưu lần nào", ô instruction trống, bộ đang xem không có dấu "Đang dùng"
  When mai thêm dự án "Ops" (kiểu A, mẫu "OPS-{số}") rồi bấm "Lưu"
  Then "Đã lưu phiên bản 1." (phiên bản đếm riêng theo bộ); PUT /rules đã gửi ruleSetId của bộ mới, baseVersion null
  And GET /rule-sets trả hai bộ theo thứ tự tạo: "Bộ rule 1" (active true, version 2), "Dự án ngoài giờ" (active false, version 1)
  And GET /rules vẫn là "Bộ rule 1" phiên bản 2 (bộ đang dùng không đổi)
  When mai gõ vào ô tên dự án "Ops" rồi chọn "Bộ rule 1" trong thanh chọn bộ
  Then hộp xác nhận bỏ thay đổi hiện; bấm Huỷ thì vẫn ở bộ "Dự án ngoài giờ" với thay đổi; xác nhận thì mở "Bộ rule 1" (RULES_V1, INSTR_V)
  And PUT /rules cho bộ mới với baseVersion null lần nữa trả 409 version_conflict current version 1

Scenario: AC-3 Chọn bộ đang dùng
  Given mai có "Bộ rule 1" (đang dùng, phiên bản 2) và "Dự án ngoài giờ" (phiên bản 1)
  When mai mở bộ "Dự án ngoài giờ" và bấm "Dùng bộ này"
  Then dấu "Đang dùng" chuyển sang "Dự án ngoài giờ", nút "Dùng bộ này" mất; không phiên bản nào được tạo
  And GET /rules trả bộ "Dự án ngoài giờ" ({ id, version: 1, savedAt, rows: [Ops] }); GET /rule-sets có đúng một bộ active
  When mai mở /worklog-assistant/rules (không ?set)
  Then trang mở bộ "Dự án ngoài giờ"
  And PUT /rules thân 093 { baseVersion: 1, rows } (không ruleSetId) lưu vào "Dự án ngoài giờ" (phiên bản 2), "Bộ rule 1" vẫn phiên bản 2

Scenario: AC-4 Đổi tên bộ
  Given mai có "Bộ rule 1" và "Dự án ngoài giờ"
  When mai mở "Bộ rule 1", bấm "Đổi tên", nhập "Dự án ngoài giờ" và Lưu
  Then hộp thoại báo duplicate_name
  When mai nhập "Sao Mai + Core" và Lưu
  Then thanh chọn hiện "Sao Mai + Core"; phiên bản và giờ lưu của bộ không đổi; GET /rule-sets trả tên mới
  And PATCH tên rỗng / 101 ký tự / có U+0007 trả 400 invalid_name với code required / too_long / invalid_text

Scenario: AC-5 Xoá bộ
  Given mai có "Bộ rule 1" (đang dùng) và "Dự án ngoài giờ"
  When mai mở "Bộ rule 1"
  Then nút "Xoá bộ" vô hiệu (đang dùng và còn bộ khác); DELETE /rule-sets/{id Bộ rule 1} trả 409 rule_set_active
  When mai mở "Dự án ngoài giờ", bấm "Xoá bộ", bấm Huỷ trong hộp xác nhận
  Then bộ vẫn còn
  When mai bấm "Xoá bộ" và xác nhận
  Then trang mở "Bộ rule 1"; thanh chọn chỉ còn "Bộ rule 1"; GET /rule-sets trả một bộ
  And GET /rule-sets/{id đã xoá} và PATCH, DELETE, PUT /active-rule-set, PUT /rules với ruleSetId đó đều trả 404
  When mai xoá nốt "Bộ rule 1" (bộ duy nhất, xác nhận)
  Then trang về trạng thái trống của 093 ("Chưa lưu lần nào"); GET /rules trả { ruleSet: null }; GET /rule-sets trả []
  When mai thêm một dự án và bấm "Lưu"
  Then "Đã lưu phiên bản 1."; bộ mới tên "Bộ rule 1", đang dùng, id khác cả hai id đã xoá

Scenario: AC-6 Bộ của từng người, bộ bị xoá ở tab khác, quyền, giới hạn
  Given mai có "Bộ rule 1" (đang dùng) và "Dự án ngoài giờ"; an có một bộ
  When an gọi GET /rule-sets/{id bộ của mai}, PATCH, DELETE, PUT /active-rule-set, PUT /rules với ruleSetId bộ của mai
  Then đều 404; GET /rule-sets của an chỉ có bộ của an; bộ của mai không đổi
  When mai mở "Dự án ngoài giờ" ở tab B, sửa tên một dự án; ở tab A mai xoá "Dự án ngoài giờ"; ở tab B mai bấm "Lưu"
  Then tab B báo bộ đã bị xoá ở nơi khác (worklog-rules-set-gone), form tab B giữ thay đổi, có lối mở bộ đang dùng
  When mai mở /worklog-assistant/rules?set=abc và ?set=<id đã xoá>
  Then trang ở trạng thái không tìm thấy bộ, có lối mở bộ đang dùng
  And POST /rule-sets lần thứ 11 (10 bộ còn sống) trả 409 too_many_rule_sets max 10; xoá một bộ thì tạo lại được
  And GET /rule-sets?x=1, GET /rule-sets/0, thân POST có khoá lạ trả 400 invalid_input
  And khach gọi GET, POST /rule-sets, PUT /active-rule-set trả 403 forbidden
  And calls, myselfCalls, worklogReads của harness Jira không đổi
```

```gherkin
Scenario: AC-7 Domain instruction và nội dung (unit)
  Then normalizeInstruction: NFC, \r\n và \r → \n, trim đầu/cuối, giữ dòng trống và tab ở giữa
  And parseInstruction: rỗng hợp lệ; tab và xuống dòng hợp lệ; U+0000, U+000B, U+001F, U+007F → invalid_text (trước too_long); 4000 / 4001 code point (ký tự ngoài BMP đếm 1) → hợp lệ / too_long
  And ruleSetContentJson bỏ khoá instruction khi rỗng; chuỗi JSON của một phiên bản 093 ({"rows":[...]}) đọc ra instruction "" và ghi lại bằng hệt; sameRuleSetContent phân biệt hai nội dung chỉ khác instruction
  And bảng ca chuẩn hoá instruction dùng chung (cùng đầu vào → cùng đầu ra) với test normalizeInstruction phía web

Scenario: AC-8 Domain tên bộ (unit)
  Then parseRuleSetName: NFC + trim; rỗng → required; ký tự điều khiển → invalid_text; 100 / 101 code point → hợp lệ / too_long
  And so trùng theo NFC + chữ thường (dạng NFD và NFC của cùng tên là trùng); chỉ so với bộ còn sống

Scenario: AC-9 Use case bộ rule (unit)
  Then CreateRuleSet: bộ đầu tiên của người đó active, bộ sau không; trùng tên → duplicate_name; bộ thứ 11 còn sống → too_many_rule_sets; bộ mới không có phiên bản
  And RenameRuleSet không tạo phiên bản; tên giống hệt hiện tại → không ghi; ActivateRuleSet giữ đúng một bộ active; DeleteRuleSet: bộ đang dùng còn bộ khác → rule_set_active, bộ duy nhất → xoá được, người đó về 0 bộ; mọi thao tác trên bộ đã xoá / của người khác → not_found
  And SaveRuleSet: không ruleSetId → bộ đang dùng; chưa có bộ + baseVersion null → tạo ngầm "Bộ rule 1" active + phiên bản 1; ruleSetId của người khác / đã xoá → rule_set_not_found (sau kiểm nội dung, trước so phiên bản); instruction vắng → giữ instruction hiện hành; chỉ đổi instruction → phiên bản mới; lỗi rows và lỗi instruction trả chung một danh sách
  And ReadRuleSetSnapshot.current = phiên bản hiện hành của bộ đang dùng (đổi bộ đang dùng thì current đổi); .of(owner, id, v) vẫn trả đúng phiên bản (kèm instruction) sau khi bộ bị xoá và sau khi có phiên bản mới; bộ của người khác → not_found
  And không dòng log, không event

Scenario: AC-10 Repository và migration (unit)
  Then migration 0024 chạy trên schema 0023 có dữ liệu 093: bộ cũ có name "Bộ rule 1", active 1, deleted_at NULL; phiên bản cũ đọc lại bằng hệt (instruction ""); schemaVersion tăng 1; không sửa migration cũ
  And index một-bộ-mỗi-người đã bỏ (một người có nhiều bộ); index bộ-đang-dùng chặn hai bộ active của cùng người; ID không dùng lại sau khi xoá mềm
  And xoá mềm không đụng logging_rule_set_version; bộ đã xoá không có trong danh sách còn sống nhưng findById và version() vẫn đọc được
  And POST /__test__/reset vẫn làm rỗng hai bảng và đặt lại ID

Scenario: AC-11 Route và luật kiến trúc (unit)
  Then api-route.test.ts có thêm đúng GET /rule-sets, GET /rule-sets/:id { access: "read" }; POST /rule-sets, PATCH /rule-sets/:id, DELETE /rule-sets/:id, PUT /active-rule-set { access: "self" }; GET/PUT /rules giữ metadata 093; mọi response no-store
  And response GET /rules và PUT /rules (200) có đúng các khoá của 093; thân PUT /rules nhận ruleSetId (nguyên dương), instruction (chuỗi), từ chối ruleSetId 0 / "1" / null và khoá lạ bằng invalid_input; instruction vượt trần chuỗi thô / thân vượt trần byte → invalid_input; instruction dài dưới trần → invalid_rule_set too_long
  And L17 của 093 giữ nguyên và áp cho file mới; route 088–093 không đổi hành vi

Scenario: AC-12 Logic web (unit)
  Then reducer: instruction tính vào thay đổi chưa lưu, Huỷ thay đổi, Tải bản mới nhất; sau 200 base = rows response + normalizeInstruction(instruction đã gửi); tải nền không ghi đè form bẩn
  And payload: có ruleSetId khi đang xem một bộ, không có khi chưa có bộ nào; ánh xạ path "instruction" → ô instruction
  And phân tích ?set: số nguyên dương → id, khác → không tìm thấy; đổi bộ khi form bẩn cần xác nhận; lỗi tên theo mã ra đúng câu
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-6 | e2e | `e2e/specs/094-rule-sets-instruction.spec.ts` (tạo ở bước 3) |
| AC-7, AC-8 | unit | `instruction.test.ts`, `rule-set-name.test.ts`, `rule-set.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/logging-rules/domain/` |
| AC-9 | unit | `save-rule-set.test.ts`, `read-rule-set-snapshot.test.ts` + test của các use case mới dưới `.../logging-rules/application/` |
| AC-10 | unit | `sqlite-rule-set-repository.test.ts` (`.../logging-rules/infrastructure/`), test migration có sẵn, `apps/app/src/test-harness/worklog-assistant.test.ts` |
| AC-11 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts`, `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.test.ts` |
| AC-12 | unit | `features/rules/rules-logic.test.ts` (+ file logic mới) dưới `apps/app/web/src/tools/worklog-assistant/` |
| 093 (8 test), 088–092, 049 | e2e đã khoá | phải xanh, **không re-lock** |

Tổng: 12 AC (6 e2e + 6 unit).

> Ghi chú cho e2e-writer: seed bộ đầu tiên bằng `PUT /rules` thân 093 như spec 093; bộ khác bằng `POST /rule-sets` rồi `PUT /rules` có `ruleSetId`. AC-6 tab B dùng trang thứ hai cùng ngữ cảnh như AC-7 của 093. Không gọi Jira; không cần route harness mới.

## Tác động domain
- **Thuật ngữ mới / đổi** (`docs/domain/ubiquitous-language.md`, context Logging Rules): Instruction (bộ rule) (`instruction`, `normalizeInstruction`, `parseInstruction`); Tên bộ rule (`name`, `parseRuleSetName`, `duplicate_name`); Bộ rule đang dùng (`active`, `ActivateRuleSet`, `PUT /active-rule-set`); Xoá bộ rule (xoá mềm, `deleted_at`, `rule_set_active`); cập nhật Bộ rule (nhiều bộ, tối đa 10, có thể chưa có phiên bản), Phiên bản bộ rule (`content = { rows, instruction }`), Bản chụp bộ rule (`instruction`; `current` = bộ đang dùng; `of` đọc cả bộ đã xoá).
- **Aggregate / invariant:** `RuleSet` thêm `name`, `active`, `deletedAt`. Invariant mới: ≥ 1 bộ còn sống ⇔ đúng một bộ đang dùng; tên duy nhất (không phân biệt hoa thường) trong bộ còn sống; ≤ 10 bộ còn sống; xoá mềm không đụng phiên bản; đổi tên / đặt bộ đang dùng / xoá không tạo phiên bản; đổi instruction có tạo. Không event.
- **Port:** `RuleSetRepository` mở rộng (D-5). `ReadRuleSetSnapshot` đổi nghĩa `current` (bộ đang dùng) và thêm `instruction`; vẫn chưa nối ở composition root (095).
- **Migration:** `0024-logging-rule-sets-multi.sql`.
- **ADR:** bổ sung ADR-0045 mục "Bổ sung 094 (Proposed)": xoá mềm, bộ đang dùng, tên không thuộc phiên bản, instruction trong nội dung (dạng chuẩn bỏ khoá khi rỗng), `/rules` nhắm bộ đang dùng với hình dạng 093 đóng băng.
- `docs/domain/bounded-contexts/logging-rules.md` thêm mục 094 (đề xuất).

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-12.)_

- **Canvas:** https://claude.ai/artifact/RRmSK4SekgLkw1gy1bxzVH (mới, "094 Nhiều bộ rule, instruction"; design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; artboard `<url>#artboard-<tên>`; `bt.css` = canvas 093 + một khối "094"). Canvas 093 (https://claude.ai/artifact/UNjcAL8b3aXHhy2ww44an7) giữ nguyên, không sửa; mọi thứ không nói ở đây = như mục UI của spec 093.
- **Artboard (11):** Main (Bộ rule 1 · đang dùng · phiên bản 2 vừa lưu, RULES_V1 + INSTR_V, AC-1); NewSet (bộ "Dự án ngoài giờ" vừa tạo · chưa lưu lần nào · không đang dùng, AC-2/AC-3); NoSet (chưa có bộ nào: như 093 Empty + ô instruction, không thanh chọn bộ); Instruction (trống / có nội dung / quá 4000 trước khi lưu / `too_long` / `invalid_text` / đang lưu); SetBar (xem bộ đang dùng · xem bộ khác · đang đặt · lỗi mạng · 404 · chỉ một bộ · đủ 10 bộ · bộ đã xoá khi lưu · vô hiệu); Dialogs (Bộ mới · `duplicate_name` · Bộ mới khi form bẩn · `too_many_rule_sets` · Đổi tên `duplicate_name` · đang lưu · 404 · Xoá bộ · Xoá bộ duy nhất khi form bẩn · `rule_set_active` · Bỏ thay đổi); NotFound (AC-6); SetGone (lưu gặp `404 rule_set_not_found`, AC-6 tab B); Narrow720; Dark (trang, instruction `too_long`); DarkParts (thanh chọn bộ, hộp thoại, không tìm thấy ở theme tối).

### Bố cục
- **Giữ nguyên 093:** topbar h1 "Bộ rule log work", `worklog-rules-version`, giới thiệu, thẻ dự án, "Thêm dự án", trạng thái trống, thanh lưu, Notice xung đột, loading / load_error, khối link trên trang Kết nối Jira, sidebar (không mục nav mới). Không đổi phần tử, copy, testid nào của 093.
- **`main` (`worklog-rules`):** thêm `data-state="not_found"`; thêm `data-set-id` = id bộ đang xem và `data-active` = `"true"` | `"false"` (bộ đang xem có phải bộ đang dùng); bỏ hai thuộc tính khi chưa có bộ nào, ở `loading`, `load_error`, `not_found`. `data-version`, `data-dirty` như 093 (theo bộ đang xem).
- **Thứ tự trong `.page` (cột `gap` `--space-6`):** 1. thanh chọn bộ (chỉ khi người dùng có ≥ 1 bộ còn sống) · 2. `worklog-rules-version` · 3. giới thiệu · 4. khối Instruction · 5. danh sách dự án hoặc trạng thái trống · 6. "Thêm dự án". Khối Instruction và danh sách dự án cùng nằm trong `form noValidate` > `fieldset` của 093 (đang lưu: cả hai `disabled`).
- **Thanh chọn bộ** (`div role="group"` `aria-labelledby` nhãn, `worklog-rules-sets`; cột `gap` `--space-2`, kẻ dưới 1px `--border-subtle`, padding-bottom `--space-4`):
  1. Hàng flex `wrap` `align-items: center` `gap` `--space-2` `--space-3`: `label.t-label` "Bộ rule" + `select` gốc (`worklog-rules-set-select`, dáng `.select` của 088, chữ sans 15/24, rộng 320px, < 900px rộng cả hàng): mỗi bộ còn sống một `option` theo thứ tự tạo, `value` = id, chữ = tên, bộ đang dùng thêm đuôi " (đang dùng)"; `value` = bộ đang xem. Cạnh đó `span role="status"`: badge `b-ok` "Đang dùng" (`worklog-rules-set-active-badge`) chỉ khi bộ đang xem là bộ đang dùng. Không phải bộ đang dùng: `Button secondary` "Dùng bộ này" (`worklog-rules-set-activate`; đang chạy: "Đang đặt…" `disabled aria-busy="true"`), nằm ngoài vùng `status`. Bên phải (`margin-left: auto`; < 900px xuống dòng, canh trái): `Button secondary` `IconPlus` "Bộ mới" (`worklog-rules-set-new`), "Đổi tên" (`worklog-rules-set-rename`), "Xoá bộ" (`worklog-rules-set-delete`).
  2. Câu `p.t-meta` `--ink-muted`: xem bộ đang dùng: "Bộ đang dùng là bộ Worklog Assistant dùng để soạn nháp log work."; xem bộ khác: "Bộ này chưa được dùng. Bộ đang dùng: <tên>.". Xoá bộ vô hiệu vì đang dùng và còn bộ khác: thêm câu `worklog-rules-set-delete-hint` (là `aria-describedby` của nút). Đủ 10 bộ: "Bộ mới" `disabled` + câu `worklog-rules-sets-full` (`aria-describedby`).
  3. `div role="alert"` (luôn có trong DOM): dòng lỗi thao tác "Dùng bộ này" (`worklog-rules-set-error`, `data-error`), với 404 thêm link `ghost` "Mở bộ đang dùng" (`worklog-rules-open-active`).
  - Bật/tắt: "Xoá bộ" vô hiệu khi bộ đang xem là bộ đang dùng và còn bộ khác (server vẫn chặn `409`); bật khi bộ đang xem không đang dùng, hoặc là bộ duy nhất. Đang lưu form hoặc đang chạy một thao tác bộ: cả thanh (ô chọn + nút) `disabled`.
- **Khối Instruction** (`div.block`, tối đa `--measure`, cột `gap` `--space-2`): `label.t-title-section` "Instruction" (gắn `textarea`) · `p.t-meta` muted gợi ý · `textarea` (`worklog-rules-instruction`) dáng `textarea` của 093 nhưng chữ sans 15/24, `rows` = max(6, số dòng + 1) tối đa 20, cao tối thiểu 168px, `resize: vertical`, `aria-describedby` = gợi ý + bộ đếm + câu lỗi, gửi nguyên văn (server chuẩn hoá) · hàng dưới: bên trái để trống cho nút "Cải thiện bằng AI" (098, chưa vẽ), bên phải bộ đếm `p.t-meta` muted `tabular-nums` (`worklog-rules-instruction-count`, `data-count`, `data-over`): "N / 4000 ký tự", N = số code point của `normalizeInstruction(giá trị ô)`; N > 4000: chữ `--status-warning` + đuôi " · quá M" (không chặn Lưu, không phải lỗi) · câu lỗi `worklog-rules-field-error` `data-path="instruction"` dưới cùng, ô `aria-invalid="true"`, như ô khác của 093.
- **Hộp thoại** (`shared/ui/Dialog`, 480px, `testId="worklog-rules-set-dialog"`, `data-kind` = `new` | `rename` | `delete` | `discard`; h2 `t-title-section`; `p.t-body` mô tả là `describedBy`; nút canh trái: `Button primary` xác nhận (`worklog-rules-set-dialog-confirm`) rồi `Button secondary` "Huỷ" (`worklog-rules-set-dialog-cancel`); mỗi lúc một hộp):
  - **Bộ mới** (`new`): ô "Tên bộ rule" (`worklog-rules-set-name-input`, `input` sans của 093) gợi ý sẵn "Bộ rule N" (N = số bộ còn sống + 1, tăng tới khi không trùng tên nào), chữ được chọn sẵn; gợi ý `p.t-meta` muted; form bẩn: thêm câu cảnh báo `t-meta` `--status-warning` + `IconWarn` trước ô. "Tạo" → `POST /rule-sets`; `201` → đóng hộp, mở `?set=<id mới>` (không hỏi Bỏ thay đổi nữa: câu cảnh báo đã nói).
  - **Đổi tên** (`rename`): ô tên gợi ý sẵn tên hiện tại; "Lưu" → `PATCH /rule-sets/:id`; `200` → đóng hộp, ô chọn hiện tên mới; phiên bản, giờ lưu, form không đổi.
  - **Xoá bộ** (`delete`): không ô; tiêu đề có tên bộ; câu thêm khi là bộ duy nhất; câu cảnh báo khi form bẩn. "Xoá bộ" → `DELETE /rule-sets/:id`; `204` (và `404`) → đóng hộp, mở `/worklog-assistant/rules` (bộ đang dùng; hết bộ thì trạng thái trống 093).
  - **Bỏ thay đổi** (`discard`): khi chọn bộ khác trong ô chọn mà form bẩn (ô chọn giữ bộ cũ tới khi xác nhận). "Bỏ thay đổi" → mở `?set=<id>`; "Huỷ"/Escape → ở lại, form giữ nguyên.
  - Lỗi tên: `p.t-meta` `--status-failed` `IconWarn` dưới gợi ý, trong `div role="alert"` (`worklog-rules-set-name-error`, `data-code`), ô `aria-invalid="true"`; gõ lại thì lỗi mất. Lỗi khác của thao tác: dòng `worklog-rules-set-error` (`data-error`) trên hàng nút, 404 kèm link "Mở bộ đang dùng". Đang chạy: nút xác nhận đổi chữ ("Đang tạo…", "Đang lưu…", "Đang xoá…") `disabled aria-busy`, ô và "Huỷ" `disabled`, Escape không đóng (`dismissible={false}` trong lúc chạy).
- **Không tìm thấy bộ** (`data-state="not_found"`: `?set` không phải số nguyên dương, hoặc `GET /rule-sets/:id` 404 ở lần tải đầu): chỉ `Notice` mặc định (`worklog-rules-not-found`) tiêu đề + thân + `actions`: link dáng `Button secondary` "Mở bộ đang dùng" (`worklog-rules-open-active`) tới `/worklog-assistant/rules`. Không thanh chọn bộ, đầu trang, form, thanh lưu.
- **Bộ bị xoá khi lưu** (`PUT /rules` → `404 rule_set_not_found`): trong thanh lưu, chỗ của Notice xung đột: `Notice warning role="alert"` (`worklog-rules-set-gone`) + link `secondary` "Mở bộ đang dùng" (`worklog-rules-open-active`); form giữ nguyên, vẫn sửa/chép được; "Có thay đổi chưa lưu" còn; "Lưu" vô hiệu. Danh sách bộ tải lại; ô chọn giữ một mục `"<tên> (đã xoá)"` `disabled` đang chọn; "Dùng bộ này" ẩn, "Đổi tên", "Xoá bộ" vô hiệu; chọn bộ khác → hộp Bỏ thay đổi.
- **"Mở bộ đang dùng"** luôn là link (điều hướng) tới `/worklog-assistant/rules` không `set`, không hỏi xác nhận; nếu đang ở đúng URL đó thì tải lại cả hai query.
- **Luật trạng thái thêm:**
  - Instruction tính vào "Có thay đổi chưa lưu", "Huỷ thay đổi", Tải bản mới nhất, xung đột như mọi ô 093. Sau `200`: ô = `normalizeInstruction(instruction đã gửi)`.
  - Ánh xạ path: `instruction` → dưới ô Instruction (đứng trước mọi lỗi `rows…` khi đếm "Tới lỗi đầu tiên", đúng thứ tự trang).
  - Tải lại nền `GET /rule-sets/:id` gặp 404 hay lỗi khi đã có dữ liệu: không đổi gì (lần Lưu sau mới báo `set-gone`). `load_error` khi lần tải đầu của danh sách hoặc chi tiết lỗi (copy 093).
  - Focus: mở Bộ mới / Đổi tên → ô tên (chữ chọn sẵn); mở Xoá bộ / Bỏ thay đổi → "Huỷ"; Huỷ / Escape → trả về nút hoặc ô chọn đã mở hộp; tạo xong, xoá xong, Bỏ thay đổi xong, "Mở bộ đang dùng" → h1; đổi tên xong → nút "Đổi tên"; "Dùng bộ này" xong (nút mất) → ô chọn.
- **720px:** thanh chọn bộ xuống dòng: nhãn, ô chọn rộng cả hàng, badge/"Dùng bộ này", rồi ba nút canh trái; hộp thoại `max-width: calc(100vw - 32px)` (sẵn trong `Dialog`). Phần còn lại như 093.
- **Theme tối:** chỉ token (artboard Dark, DarkParts). Tương phản (sáng / tối, tính theo công thức WCAG từ giá trị token): `--status-ok` trên `--status-ok-bg` 5.7:1 / 7.8:1, `--status-warning` trên `--bg` 7.1:1 / 11.0:1, `--ink-muted` trên `--bg` 6.6:1 / 7.8:1, `--status-failed` trên `--bg` 7.5:1 / 9.2:1.

### Copy chính xác
(Mọi copy 093 giữ nguyên, không lặp lại ở đây trừ chỗ dùng lại.)

| Chỗ | Copy |
|---|---|
| Thanh chọn bộ | nhãn "Bộ rule" · mục ô chọn "<tên>" / "<tên> (đang dùng)" / "<tên> (đã xoá)" · badge "Đang dùng" · "Dùng bộ này" · "Đang đặt…" · "Bộ mới" · "Đổi tên" · "Xoá bộ" |
| Câu dưới thanh | "Bộ đang dùng là bộ Worklog Assistant dùng để soạn nháp log work." · "Bộ này chưa được dùng. Bộ đang dùng: <tên>." · "Không xoá được bộ đang dùng khi còn bộ khác: dùng bộ khác trước rồi xoá." · "Đã đủ 10 bộ rule." |
| Khối Instruction | nhãn "Instruction" · gợi ý "Viết bằng lời những gì bảng dự án chưa nói hết: format comment, cách chọn ticket, cách tính giờ, các ngoại lệ. Instruction thuộc phiên bản bộ rule như bảng dự án. Tối đa 4000 ký tự." · bộ đếm "N / 4000 ký tự" / "N / 4000 ký tự · quá M" |
| Lỗi instruction (`invalid_rule_set`, path `instruction`) | `too_long` "Dài quá 4000 ký tự." · `invalid_text` "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại." · mã lạ "Giá trị không hợp lệ." · tóm tắt đếm chung "Có N lỗi, chưa lưu." (093) |
| Hộp Bộ mới | tiêu đề "Tạo bộ rule mới" · thân "Bộ mới trống: chưa có dự án, chưa có instruction. Bộ đang dùng không đổi." · cảnh báo (form bẩn) "Thay đổi chưa lưu ở bộ “<tên bộ đang xem>” sẽ mất khi mở bộ mới." · nhãn "Tên bộ rule" · gợi ý sẵn "Bộ rule N" · gợi ý "Tối đa 100 ký tự, không trùng tên bộ khác." · nút "Tạo" / "Đang tạo…" · "Huỷ" |
| Hộp Đổi tên | tiêu đề "Đổi tên bộ rule" · thân "Đổi tên không tạo phiên bản mới." · nhãn, gợi ý như Bộ mới · nút "Lưu" / "Đang lưu…" · "Huỷ" |
| Hộp Xoá bộ | tiêu đề "Xoá bộ “<tên>”?" · thân "Bộ này sẽ biến mất khỏi danh sách và không khôi phục được trên app." · thêm khi là bộ duy nhất " Đây là bộ duy nhất: xoá xong trang về trạng thái chưa có bộ rule." · cảnh báo (form bẩn) "Thay đổi chưa lưu trên trang này cũng sẽ mất." · nút "Xoá bộ" / "Đang xoá…" · "Huỷ" |
| Hộp Bỏ thay đổi | tiêu đề "Bỏ thay đổi chưa lưu?" · thân "Bộ “<tên bộ đang xem>” có thay đổi chưa lưu. Mở bộ “<tên bộ chọn>” sẽ bỏ các thay đổi đó." · nút "Bỏ thay đổi" · "Huỷ" |
| Lỗi tên (`invalid_name` `code`, `duplicate_name`) | `required` "Nhập tên bộ rule." · `too_long` "Dài quá 100 ký tự." · `invalid_text` "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại." · `duplicate_name` "Đã có bộ rule tên này (không phân biệt chữ hoa, chữ thường)." · mã lạ "Tên không hợp lệ." |
| `409 too_many_rule_sets` (hộp Bộ mới) | "Đã đủ {max} bộ rule. Xoá bớt một bộ rồi tạo lại." (`max` từ response, hiện là 10) |
| `409 rule_set_active` (hộp Xoá bộ) | "Bộ này vừa thành bộ đang dùng. Dùng bộ khác trước rồi xoá." |
| `404 not_found` (Đổi tên, Dùng bộ này) | "Bộ rule này không còn: có thể đã bị xoá ở nơi khác." + link "Mở bộ đang dùng" |
| `app_error` (mạng, 5xx, `400 invalid_input`, `403`, phản hồi sai dạng) | Bộ mới "Không tạo được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại." · Đổi tên "Không đổi được tên bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại." · Xoá bộ "Không xoá được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại." · Dùng bộ này "Không đặt được bộ đang dùng. App không phản hồi: kiểm tra app còn chạy rồi thử lại." · Lưu: câu `app_error` của 093 |
| Không tìm thấy bộ | tiêu đề "Không tìm thấy bộ rule" · thân "Bộ rule này không có hoặc đã bị xoá." · link "Mở bộ đang dùng" |
| Lưu gặp `404 rule_set_not_found` | tiêu đề "Bộ rule này đã bị xoá ở nơi khác" · thân "Thay đổi ở trang này chưa được lưu và vẫn còn đây để bạn chép lại. Mở bộ đang dùng sẽ bỏ các thay đổi đó." · link "Mở bộ đang dùng" |
| `409 version_conflict` khi lưu | copy 093 nguyên văn ("Bộ rule vừa được lưu ở nơi khác"…), áp cho bộ đang xem |

### data-testid
- **Giữ nguyên toàn bộ testid 093.** `worklog-rules-field-error` dùng thêm cho `data-path="instruction"`.
- **Theo D-9:** `worklog-rules-sets`, `worklog-rules-set-select` (trên `select`; `option` `value` = id), `worklog-rules-set-active-badge`, `worklog-rules-set-activate`, `worklog-rules-set-new`, `worklog-rules-set-rename`, `worklog-rules-set-delete`, `worklog-rules-set-dialog` (`data-kind` = `new` | `rename` | `delete` | `discard`), `worklog-rules-set-name-input`, `worklog-rules-set-dialog-confirm`, `worklog-rules-set-dialog-cancel`, `worklog-rules-set-name-error` (`data-code`), `worklog-rules-set-error` (`data-error` = `app_error` | `not_found` | `rule_set_active` | `too_many_rule_sets`; ở thanh chọn bộ hoặc trong hộp đang mở), `worklog-rules-instruction`, `worklog-rules-instruction-count`, `worklog-rules-not-found`, `worklog-rules-open-active` (link; trong not_found, set-gone, hoặc cạnh dòng lỗi 404; mỗi lúc tối đa một), `worklog-rules-set-gone`; trên `worklog-rules`: `data-set-id`, `data-active`, `data-state="not_found"`.
- **Mới ngoài D-9:** `worklog-rules-set-delete-hint`, `worklog-rules-sets-full`; `data-count`, `data-over` (`"true"` | `"false"`) trên `worklog-rules-instruction-count`; `data-error` trên `worklog-rules-set-error`.
- **a11y:** thanh chọn bộ `role="group"` có tên; badge trong `role="status"`; lỗi trong `role="alert"`; nút vô hiệu có lý do qua `aria-describedby` + câu nhìn thấy; hộp thoại `role="dialog"` có `aria-labelledby`/`aria-describedby`; "Mở bộ đang dùng" là `a`; trạng thái luôn có chữ.
- **Ghi chú cho implementer:** dùng lại `PageLayout`, `Button` (primary/secondary/ghost), `Notice`, `Dialog`, `IconPlus`, `IconWarn`; `select`, khối Instruction, thanh chọn bộ viết trong `features/rules` (CSS module). Không primitive mới ở `shared/ui`, không token mới.

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC / D-7 / D-9** (không mục nào đổi API):
1. Chưa có bộ nào: không có thanh chọn bộ (trang như 093 + ô instruction); "Bộ mới" chỉ có từ khi có bộ đầu tiên (lưu lần đầu tạo ngầm "Bộ rule 1"). Không đổi API.
2. Ô chọn bộ là `select` gốc, `value` = id, bộ đang dùng có đuôi " (đang dùng)" trong chữ mục; e2e nên chọn theo `value`. Không đổi API.
3. D-7 nói "sau Bộ mới" khi form bẩn thì hỏi Bỏ thay đổi: thiết kế đặt câu cảnh báo ngay trong hộp Bộ mới (một hộp, "Tạo" là đồng ý bỏ), tương tự trong hộp Xoá bộ; hộp Bỏ thay đổi riêng chỉ cho đổi bộ bằng ô chọn. Không đổi API.
4. Tên gợi ý "Bộ rule N": N = số bộ + 1 (D-7), tăng tiếp tới khi không trùng (tránh gợi ý sẵn một tên lỗi `duplicate_name`). Không đổi API.
5. Bộ đếm instruction đếm code point sau `normalizeInstruction`; quá 4000 chỉ đổi màu + "quá M", không chặn Lưu (như 093: không kiểm ở client; lỗi `too_long` của AC-1 đến từ server). Không đổi API.
6. `DELETE` trả 404 (bộ đã bị xoá ở nơi khác) được coi như xoá xong: đóng hộp, mở bộ đang dùng, không báo lỗi. Không đổi API.
7. "Mở bộ đang dùng" là link tới `/worklog-assistant/rules` không `set`, không hỏi xác nhận kể cả khi form bẩn (Notice set-gone đã nói trước); ở đúng URL đó thì tải lại query. Không đổi API.
8. Khi `set-gone`: "Lưu" vô hiệu; ô chọn giữ mục "<tên> (đã xoá)" vô hiệu; "Dùng bộ này" ẩn, "Đổi tên", "Xoá bộ" vô hiệu; "Huỷ thay đổi" vẫn bấm được. Không đổi API.
9. Tải lại nền chi tiết bộ gặp 404 không đổi trang; trạng thái `not_found` chỉ ở lần tải đầu. Không đổi API.
10. Đang lưu form hoặc đang chạy một thao tác bộ: cả thanh chọn bộ vô hiệu; hộp thoại không đóng bằng Escape khi đang chạy. Không đổi API.
11. `too_many_rule_sets` hiện ở `worklog-rules-set-error` (không phải `worklog-rules-set-name-error`) vì không phải lỗi của tên; câu dùng `max` của response. Không đổi API.
12. "Dùng bộ này" bấm được cả với bộ chưa có phiên bản (AC không cấm; `GET /rules` khi đó trả `null` đúng D-6). Không đổi API.
13. `403`, `400 invalid_input`, mạng, 5xx của các route `/rule-sets` gộp vào một câu `app_error` theo thao tác. Không đổi API.

**Phần thêm ngoài AC:**
1. Câu dưới thanh chọn bộ (bộ đang dùng nghĩa là gì / bộ đang dùng là bộ nào).
2. Lý do nút "Xoá bộ" vô hiệu (`worklog-rules-set-delete-hint`) và "Đã đủ 10 bộ rule." (`worklog-rules-sets-full`).
3. Câu mô tả trong hộp Bộ mới, Đổi tên, câu "bộ duy nhất" và cảnh báo form bẩn trong hộp Xoá bộ / Bộ mới.
4. Đuôi "quá M" và màu cảnh báo của bộ đếm.
5. Luật focus cho hộp thoại và thao tác bộ.
6. Toàn bộ copy lỗi thao tác bộ, không tìm thấy, set-gone.
7. Testid / thuộc tính mới ngoài D-9: `worklog-rules-set-delete-hint`, `worklog-rules-sets-full`, `data-count`, `data-over`, `data-error` trên `worklog-rules-set-error`.

**Không thiết kế (để user quyết nếu muốn):** cảnh báo rời trang khi chưa lưu (như 093); chọn bộ đang dùng từ trang khác (D-8); nút "Cải thiện bằng AI" (098, chỉ để chỗ).

**Token thiếu:** không.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn, chiều cao artboard ước theo bề rộng chữ, font Linux khác Segoe UI); dáng `select` gốc theo trình duyệt/OS.

## Ngoài phạm vi
- Nhân bản bộ / tạo bộ từ bộ khác (100: copy); khôi phục bộ đã xoá; xoá cứng phiên bản.
- Xem lịch sử phiên bản, so sánh, khôi phục phiên bản cũ.
- Cải thiện bằng AI cho instruction (098); AI dùng instruction (095); kiểm theo instruction (096).
- Port phía Worklog đọc bản chụp, adapter composition root (095).
- Kiểm ticket qua Jira khi lưu (093b).
- Mục sidebar riêng cho bộ rule (093 Câu hỏi 1, gộp vào lần re-lock của 095).
- Chọn bộ đang dùng từ trang khác ngoài trang rule.

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất** (phương án đơn giản, an toàn nhất).
- [ ] 1. **Cỡ / tách:** **mặc định giữ một story như roadmap** (instruction + nhiều bộ + bộ đang dùng + xoá), nhận rủi ro vượt S ở phần web. Phương án: tách 094a (instruction, 095 cần) và 094b (nhiều bộ, bộ đang dùng, xoá; 095 chỉ cần "bộ đang dùng" mà với một bộ thì đã xác định).
- [ ] 2. **Hợp đồng `/rules`:** **mặc định giữ nguyên hình dạng 093** (e2e 093 khoá), nhắm bộ đang dùng khi thân không có `ruleSetId`; `PUT /rules` thêm `ruleSetId?`, `instruction?`; danh sách, chi tiết (tên, instruction) và thao tác bộ ở route mới `/rule-sets`, `/active-rule-set`; web tự chuẩn hoá instruction sau 200 bằng cùng luật. Phương án khác (thêm khoá vào response `/rules`) phải re-lock 093.
- [ ] 3. **Giới hạn instruction:** **mặc định 0–4000 code point**, chuẩn hoá NFC + `\r\n`→`\n` + trim, cho phép `\n` `\t`, ký tự điều khiển khác → `invalid_text`.
- [ ] 4. **Xoá bộ:** **mặc định xoá mềm** (`deleted_at`): không còn trong danh sách, không sửa/chọn được, không khôi phục trên app; mọi phiên bản giữ nguyên, đọc được qua `ReadRuleSetSnapshot.of`.
- [ ] 5. **Bộ đang dùng khi xoá:** **mặc định không xoá được bộ đang dùng khi còn bộ khác** (đổi bộ đang dùng trước; nút vô hiệu + `409 rule_set_active`); xoá bộ duy nhất được, về trạng thái chưa có bộ. Phương án khác: tự chuyển bộ đang dùng sang bộ khác (dễ làm AI đổi hành vi mà người dùng không để ý).
- [ ] 6. **Tên bộ tạo ngầm / bộ cũ của 093:** **mặc định "Bộ rule 1"**; người dùng đổi tên được.
- [ ] 7. **Số bộ tối đa:** **mặc định 10 bộ còn sống mỗi người**; tên 1–100 ký tự, duy nhất không phân biệt hoa thường.
- [ ] 8. **Đổi bộ đang xem khi có thay đổi chưa lưu:** **mặc định hộp xác nhận bỏ thay đổi** (Huỷ ở lại). Rời trang bằng sidebar không cảnh báo (như 093).
- [ ] 9. **Bộ mới:** **mặc định bộ trống, chưa có phiên bản, không thành bộ đang dùng** (trừ bộ đầu tiên); tạo xong mở bộ đó. Nhân bản từ bộ đang xem: không làm (100).

## Kế hoạch implement
(Mỗi bước một commit `feat(logging-rules): … (094)`; `pnpm test` xanh sau mỗi bước. Không sửa `e2e/specs/**` của 088–093 hay 049; e2e 093 phải xanh.)
1. **Domain:** `domain/instruction.ts` (`normalizeInstruction`, `parseInstruction`), `domain/rule-set-name.ts` (`parseRuleSetName`, khoá so trùng, `MAX_RULE_SETS`), `rule-set.ts` (`RuleSet` thêm trường, `RuleSetContent.instruction`, JSON dạng chuẩn bỏ khoá rỗng, `RuleSetSnapshot.instruction`) + test (AC-7, AC-8).
2. **Lưu trữ:** migration `0024-logging-rule-sets-multi.sql` (kiểm chứng `ALTER TABLE` trên STRICT trước); `RuleSetRepository` mở rộng; `SqliteRuleSetRepository` (schema đọc `content` chấp nhận `instruction` tuỳ chọn) + test (AC-10).
3. **Application:** `SaveRuleSet` (bộ đích, instruction, giữ instruction khi vắng), `ListRuleSets`, `GetRuleSet.byId`, `CreateRuleSet`, `RenameRuleSet`, `ActivateRuleSet`, `DeleteRuleSet`, `ReadRuleSetSnapshot` (bộ đang dùng, bộ đã xoá) + test (AC-9).
4. **HTTP + nối:** thân `PUT /rules` mở rộng + trần mới; route `/rule-sets`, `/active-rule-set`; composition root (cả hai nhánh); `api-route.test.ts`, test API, L17 (AC-11).
5. **Web:** query danh sách/chi tiết, `?set`, ô instruction trong reducer/form, thanh chọn bộ, ba hộp thoại + xác nhận bỏ thay đổi, trạng thái không tìm thấy / bộ đã xoá; chạy e2e 094 và 093, 088–092, 049 (AC-1…AC-6, AC-12).
6. **Docs:** hướng dẫn tool (`docs/product/tools/worklog-assistant/README.md`: trang rule, API mới); ADR-0045 "Bổ sung 094" → Accepted + ghi nhận khi triển khai; `logging-rules.md` đường dẫn thật; `docs/architecture/testing-harness.md` nếu đổi gì ở reset.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 12 AC (6 e2e + 6 unit), Cần UI có, 9 câu hỏi mở có mặc định; migration mới `0024`; ADR-0045 thêm "Bổ sung 094 (Proposed)", UL, `logging-rules.md`. Ràng buộc chính: hợp đồng `GET`/`PUT /rules` bị e2e 093 đóng băng → giữ nguyên hình dạng, nhắm bộ đang dùng, route mới `/rule-sets` |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 9 câu hỏi mở (một story; `/rules` giữ nguyên hình dạng, nhắm bộ đang dùng; instruction 0–4000 ký tự; xoá mềm, phiên bản vẫn đọc được; tối đa 10 bộ, tên không trùng; hỏi trước khi đổi bộ khi còn thay đổi chưa lưu; bộ mới trống, không tự thành bộ đang dùng). |
| 2 Design | 2026-12-12 | designer: canvas https://claude.ai/artifact/RRmSK4SekgLkw1gy1bxzVH (11 artboard), mục UI trong spec; 13 điểm làm rõ, 7 phần thêm ngoài AC; không đổi API; giữ nguyên phần tử, copy, testid của 093 |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 13 điểm làm rõ và 7 phần thêm (thêm testid `worklog-rules-set-delete-hint`, `worklog-rules-sets-full`). |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/094-rule-sets-instruction.spec.ts`, 6 test (AC-1…AC-6; còn lại là unit); không đổi harness; spec 093 không đổi. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer, hai lượt. Lượt 1 (server, `bd82a2a`, `137b543`): `domain/instruction.ts`, `rule-set-name.ts`, nội dung `{ rows, instruction }`, migration `0024-logging-rule-sets-multi.sql`, port + repository mới, `ListRuleSets`, `Create`/`Rename`/`Activate`/`DeleteRuleSet`, `GetRuleSet.byId`, `PUT /rules` nhận `ruleSetId?`/`instruction?`, route `/rule-sets*`, `/active-rule-set`, `ApiMethod` thêm `PATCH`, luật L17 không log/event. Lượt 2 (web + docs, `ed015e4` + commit docs): `features/rules` (query `rule-sets` / `rule-sets/:id`, thanh chọn bộ, khối Instruction, bốn hộp thoại, `not_found`, `set-gone`, `?set` qua `validateSearch`), `shared/ui/Dialog` nhận `data-*`; docs (hướng dẫn tool, ADR-0045 "Bổ sung 094" Accepted + "Ghi nhận khi triển khai (094)", `logging-rules.md`, UL, CLAUDE.md server/web). Không lệch hành vi; lựa chọn chỗ spec để mở ghi ở ADR-0045 (thứ tự kiểm tạo bộ, đổi tên chỉ khác hoa thường hợp lệ, trần instruction thô 20000, `DELETE` thân rỗng hoặc `{}`). e2e chưa chạy (không có trình duyệt), lần đầu ở CI |
| 3 Khoá hành vi (khoá lại) | 2026-12-12 | CI 30b3343: AC-5 và AC-6 đỏ vì test đọc thân của response `DELETE` 204 quan sát qua trang, Chromium không trả được ("No data found for resource"). Sửa `bodyOf` trong spec 094: 204 coi thân rỗng, không đổi điều kiện nào. Orchestrator khoá lại (`pnpm e2e:lock`, quyền uỷ campaign). |
| 5 Verify | 2026-12-12 | Local: typecheck, 4998 unit test, `e2e:lock:check` (44 file), build đều qua. CI 30b3343: 2 e2e đỏ (AC-5, AC-6) do test đọc thân 204, đã khoá lại; CI 895e260 (job verify, gồm e2e) xanh, 444 e2e passed |
| 6 Review | 2026-12-12 | reviewer: APPROVE, không must-fix. Đã sửa ở 4561e57: route `bodyOptional` đọc thân có trần 1 KB bằng `bodyLimit` (cả luồng chunked), áp cho cả ngày nghỉ 091. Để lại (nit): kiểu `data-*` của `Dialog` vẫn cho truyền `data-testid`. Viền và padding của khối instruction khớp lớp `.block` của canvas |
