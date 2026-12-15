# 100 — Share và copy bộ rule

- Trạng thái: approved
- Tool: worklog-assistant
- Context: **Logging Rules** (`tools/worklog-assistant/contexts/logging-rules`: bản share của bộ rule, danh sách bộ được share, copy thành bộ mới; **một migration mới** `0029`). Port đọc mới sang Identity & Access (tên người share, người share còn dùng được tool) cài ở `composition-root.ts`. Không đổi context Worklog, `JiraGateway`, Kho bí mật AI, `packages/*`. Web: thêm khối "Share" trên trang `/worklog-assistant/rules` (094) và **một trang mới** `/worklog-assistant/shared-rules`
- Cần UI: **có**: khối Share + hộp xem trước trên trang bộ rule; trang "Bộ rule được share" (danh sách, xem chi tiết, hộp Copy). Không thêm mục sidebar. Mục UI để trống chờ designer (yêu cầu ở D-10)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 100 (M3, cỡ M, phụ thuộc 094: "bật/tắt share cho mọi member, có xem trước nội dung sẽ share; danh sách bộ rule được share; copy = bản chụp gồm bảng ánh xạ, mẫu tham chiếu, instruction, không mang ví dụ sửa hay token, không theo dõi gốc; tắt share không thu hồi bản đã copy (nói rõ trên UI)"), mục "Xong khi" của M3 ("Member B copy được bộ rule share của member A; sửa bản copy không ảnh hưởng bản của A; ví dụ sửa và token của A không đi theo"), câu hỏi mở 100 (chủ xoá bộ đã share thì bản copy vẫn giữ). `vision.md` quyết định 6, 8, mục 4 (dòng "Share rule"), R6. ADR-0045 (mục Hệ quả: "Share/copy (100) là tạo bộ mới cho người nhận từ một bản chụp; không theo dõi gốc"). Nền: spec 093, 094, 098, 099, 102.

## User story
Là một người dùng được cấp Worklog Assistant, tôi muốn share một bộ rule của mình cho mọi member sau khi xem trước đúng nội dung người khác sẽ thấy, và copy bộ rule người khác share thành một bộ của riêng tôi, để đồng nghiệp cùng dự án không phải tự gõ lại bảng ánh xạ, mẫu tham chiếu và instruction, mà dữ liệu riêng (ví dụ sửa, nháp, token Jira) không bao giờ rời chủ.

## Hiện trạng (dữ kiện, đọc repo 2026-12-15, nhánh `claude/code-run-oxqlbq`, HEAD `22c2c92`)
- **Domain Logging Rules:** `RuleSet { id, ownerUserId, name, active, createdAt, deletedAt }`, `RuleSetContent { rows, instruction }`, `RuleSetVersion` bất biến, `RuleSetSummary`, `RuleSetDetail`, `ruleSetContentJson` (JSON chuẩn), `ruleSetSaveDecision`. `parseRuleSetName`, `ruleSetNameTaken`, `MAX_RULE_SETS` = 10, `DEFAULT_RULE_SET_NAME`. `parseProjectMappings`, `parseInstruction`.
- **Application:** `ListRuleSets`, `GetRuleSet` (`forUser`, `byId`), `SaveRuleSet`, `CreateRuleSet` / `RenameRuleSet` / `ActivateRuleSet` / `DeleteRuleSet` (`manage-rule-sets.ts`, mỗi cái một `UnitOfWork.run`; bộ không có / của người khác / đã xoá đều `not_found`), `ReadRuleSetSnapshot` (`current`, `of`, `latest`), `ReviewInstruction` (098). Port `RuleSetRepository` (`listLiveByOwner`, `findById`, `findActive`, `currentVersion`, `currentStamp`, `version`, `create`, `rename`, `setActive`, `markDeleted`, `appendVersion`), cài `SqliteRuleSetRepository`.
- **Lưu trữ:** `logging_rule_set` (0023 + 0024: `name`, `active`, `deleted_at`, index một bộ đang dùng), `logging_rule_set_version (rule_set_id, version, content, saved_at)` khoá `(rule_set_id, version)`. Migration cuối: `0028-worklog-edit-example.sql` → số kế tiếp **0029**.
- **Invariant hiện tại (logging-rules.md):** "Chỉ chính chủ đọc/sửa bộ rule (admin cũng chỉ bộ của mình)"; "Nội dung bộ rule không vào log, không rời server ngoài response cho chính chủ". **100 là story đầu tiên cho người khác đọc nội dung bộ rule**, nên hai invariant này đổi (D-2).
- **Ví dụ sửa (099):** bảng `worklog_edit_example` theo `(owner_user_id, rule_set_id)` của Worklog; Logging Rules không biết tới. Bộ copy có `id` mới và chủ mới nên không ví dụ nào khớp: không cần code gì để "không mang ví dụ".
- **Tên người dùng:** Identity chỉ có `username` (không có tên hiển thị riêng). Worklog đã đọc tên qua port `AppAccountNames` (089, L17: chỉ khai ở application Worklog). Quyền tool đọc bằng `read-user-access.ts` của Identity; admin có mọi tool (`accessOf`).
- **HTTP:** route bộ rule trong `http/worklog-assistant-api.ts`; route `self` 2xx phát chủ đề `worklog-assistant.reminder` **chỉ tới tab của chính người gọi** (052, 092).
- **Web:** trang `/worklog-assistant/rules` (`features/rules/`: `WorklogRulesPage`, `RulesEditor`, `RuleSetBar`, `InstructionBlock`, `EditExamplesBlock`, `RuleSetDialog`…), `?set=<id>`; `tool.ts` nav cố định 3 mục, `nav-worklog-home` `activeOn` gồm `/worklog-assistant/rules`.
- **e2e đã khoá phải xanh, không re-lock** (ràng buộc đặt lên 100):
  - `088`: danh sách mục nav của tool **đúng** `["nav-worklog-day", "nav-worklog-home", "nav-worklog-jira-settings"]` → không thêm mục nav.
  - `094`, `098`: `RuleSetSummaryDto` (`{ id, name, active, version, savedAt }`) và `RuleSetDetailDto` (+ `rows`, `instruction`) so bằng `toEqual` ở `GET /rule-sets`, `GET /rule-sets/:id`, `POST /rule-sets`, `PUT /active-rule-set` → **không thêm khoá** (vd `shared`) vào hai DTO này.
  - `094`: chữ của từng `option` trong ô chọn bộ so đúng (`"<tên> (đang dùng)"`, `"<tên> (đã xoá)"`) → trạng thái share **không** được thêm vào chữ option.
  - `094`, `098`: đếm request **ghi** tới `PUT /rules`, `/rule-sets`, `/rule-sets/*`, `/active-rule-set` trong một số thao tác → trang rule **không tự gửi request ghi** nào tới route share (chỉ khi người dùng bấm). Request `GET` thêm (đọc trạng thái share) không bị đếm.
  - `093`: khối link trên trang Kết nối Jira (`worklog-home-rules`, đúng một link) → không thêm link vào khối này.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng quyết định 6, 8 và dòng "Share rule" của vision (theo dõi gốc, share theo nhóm là sau MVP). 094 D-8 đã để "nhân bản bộ" cho 100; ở đây copy chỉ áp cho bộ **người khác** share (tự nhân bản bộ của mình vẫn ngoài phạm vi, Câu hỏi 7).
2. **Đổi invariant riêng tư của Logging Rules.** Từ 100, nội dung **một phiên bản** của bộ rule rời chủ khi và chỉ khi chủ bấm Share sau khi xem trước. Điểm chốt an toàn: người khác chỉ thấy **đúng bản chủ đã xem trước** (D-3: share ghim phiên bản + tên tại lúc share), không thấy phiên bản lưu sau đó cho tới khi chủ xem trước và share lại.
3. **"Xem trước nội dung sẽ share" phải khớp byte với cái người khác thấy.** Mặc định: server dựng bản xem trước bằng **cùng hàm** dựng DTO cho người xem, và lệnh share gửi kèm `version` của bản đã xem trước; khác phiên bản hiện hành → `409`, không share (D-4, D-6).
4. **Lộ dữ liệu dự án cho member ngoài dự án** (R6 của vision): đã được user chấp nhận (quyết định 6). Giảm nhẹ: xem trước, danh sách "không share" nói rõ trong hộp, tắt share bất cứ lúc nào, câu "tắt share không thu hồi bản đã copy" hiện ở cả trang chủ và trang người nhận.
5. **Lộ tên đăng nhập.** Người nhận cần biết bộ của ai; Identity chỉ có `username` (cũng là tên đăng nhập). Mặc định hiện `username` của người share (Câu hỏi 2). Hệ quả: member khác biết tên đăng nhập của người share (đã có giới hạn đăng nhập sai 029). Không bao giờ trả email Atlassian (102), `userId`, Jira identity.
6. **Người share bị khoá hay mất quyền tool:** họ không vào được để tắt share. Mặc định ẩn bộ của họ khỏi danh sách và chặn copy (tính lúc đọc), giữ bản ghi share; khi được mở lại thì hiện lại (Câu hỏi 4).
7. **Cỡ M là sát.** Server: một bảng, 6 route, 1 port. Web: một khối + một hộp trên trang có sẵn, một trang mới có danh sách + chi tiết + hộp copy. Đường cắt ở cuối nếu cần giữ M; nếu vẫn to: tách 100a (share + danh sách + copy từ danh sách, chi tiết là hộp) / 100b (cập nhật bản share khi đã lưu phiên bản mới) (Câu hỏi 8).
8. **Đẩy tín hiệu cho người khác:** route `self` chỉ phát tới tab của người gọi, nên khi chủ tắt share, trang danh sách đang mở của người khác không tự cập nhật (chỉ khi mở lại / poll dự phòng). Chấp nhận: copy luôn kiểm lại ở server (`404` / `409`), trang hiện câu rõ ràng rồi tải lại danh sách. Không thêm chủ đề đẩy (Ngoài phạm vi).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Phạm vi
Code mới ở `contexts/logging-rules/{domain,application,infrastructure}`, migration `0029-logging-rule-set-share.sql`, port đọc người share (adapter ở `composition-root.ts`), route trong `http/worklog-assistant-api.ts`, web `features/rules` + `features/shared-rules` (mới) + một route web. Không event, **không dòng log nào** (L17 giữ: tên bộ, nội dung, tên người share là dữ liệu công ty). Không gọi Jira, không gọi AI.

### D-2. Invariant mới (thay hai invariant riêng tư của 093)
- Nội dung bộ rule chỉ rời chủ qua **bản share**: đúng một phiên bản đã lưu, chủ đã xem trước, cho người dùng được cấp tool `worklog-assistant` (member hay admin như nhau).
- Bản share mang **chỉ**: tên bộ (lúc share), `rows` (bảng ánh xạ: dự án, kiểu A/B, ticket mặc định, ticket theo loại việc, dấu hiệu nhận diện, mẫu tham chiếu), `instruction`, số phiên bản, giờ share, `username` của chủ. **Không bao giờ**: `ownerUserId`, `savedAt` của phiên bản, các phiên bản khác, bộ khác của chủ, bộ đang dùng hay không, ví dụ sửa (099), nháp, chat, worklog đã log, kết nối/token/email Jira (089, 102), key AI.
- Copy tạo **bộ mới độc lập** của người copy, phiên bản 1 = nội dung bản share; **không lưu tham chiếu tới bộ gốc** (không cột `copied_from`): không theo dõi gốc, chủ không biết ai đã copy, tắt share / xoá / sửa bộ gốc không ảnh hưởng bản copy và ngược lại.
- Mỗi bộ có **tối đa một bản share**. Chủ tắt share bất cứ lúc nào; xoá mềm bộ (094) xoá bản share trong **cùng transaction**.

### D-3. Bản share ghim phiên bản (không đi theo phiên bản mới nhất)
- **Mặc định: ghim.** Share lưu `(ruleSetId, version, name, sharedAt)`; người khác thấy và copy đúng phiên bản đó, kể cả khi chủ đã lưu phiên bản 3, 4… sau đó. Tên cũng ghim (đổi tên sau khi share không đổi tên người khác thấy).
- **Lý do:** (1) đúng nghĩa "xem trước nội dung sẽ share": chủ không bao giờ để lộ nội dung chưa xem trước (vd vừa dán URL GHES nội bộ hay tên khách hàng vào instruction rồi Lưu); (2) người nhận thấy bản ổn định, không đổi giữa lúc xem và lúc copy; (3) rẻ: phiên bản đã bất biến (ADR-0045), bản share chỉ là một con trỏ, không chép nội dung.
- **Cập nhật:** khi bộ có phiên bản mới hơn bản share (hoặc tên khác), khối Share của chủ báo "Người khác vẫn thấy phiên bản M" + nút "Cập nhật bản share…" → cùng hộp xem trước với phiên bản mới nhất → Share (ghi đè con trỏ, `sharedAt` mới). Phương án "luôn theo phiên bản mới nhất": Câu hỏi 1.

### D-4. Domain (`domain/rule-set-share.ts`, thuần)
- `RuleSetShare { ruleSetId, version, name, sharedAt }`.
- `shareDecision(current: RuleSetVersionStamp | null, requestedVersion, name, existing: RuleSetShare | null)` → `conflict { current }` (bộ chưa có phiên bản, hoặc `requestedVersion` ≠ phiên bản hiện hành) · `unchanged { share }` (đã share đúng phiên bản và tên đó: không ghi, `sharedAt` giữ) · `upsert { version, name }`.
- `shareOutdated(share, currentStamp, currentName)` → `true` khi phiên bản hiện hành > `share.version` hoặc tên khác (cho khối Share của chủ).
- Copy (`copiedContentOf(snapshot)`): chạy lại `parseProjectMappings` + `parseInstruction` trên nội dung phiên bản (giữ invariant "mỗi phiên bản đã qua kiểm luật hiện hành lúc lưu"; nội dung đã chuẩn hoá nên thường giống hệt). Không hợp lệ theo luật hiện hành → `shared_content_invalid` (chỉ xảy ra nếu luật chặt hơn sau này; khoá bằng unit).

### D-5. Application
- **Port mới `ShareOwnerDirectory`** (`application/share-owner-directory.port.ts`): `eligibleOwners(userIds) → ReadonlyMap<userId, username>` = người còn tài khoản, **không bị khoá**, có quyền tool `worklog-assistant` (admin luôn có); vắng = không đủ điều kiện. Adapter ở `composition-root.ts` dựa trên `ListAccounts` (có `lockedAt`) + quyền tool của Identity (**Cần kiểm chứng** khi implement: `read-user-access.ts` đọc được theo danh sách id hay từng người; số tài khoản app nhỏ, đọc từng người chấp nhận được).
- `RuleSetRepository` thêm (cài ở `SqliteRuleSetRepository`): `findShare(ruleSetId)`, `upsertShare(share)`, `deleteShare(ruleSetId)` (không có → không lỗi), `listShares()` (mọi bản share của bộ còn sống, theo `sharedAt` giảm dần rồi `ruleSetId` giảm dần, kèm `ownerUserId` của bộ). `markDeleted` của `DeleteRuleSet` gọi kèm `deleteShare` trong cùng `UnitOfWork.run`.
- Use case (mỗi cái một `UnitOfWork.run`, `at` từ `Clock`):
  - `GetRuleSetShare.of(userId, ruleSetId)` → bộ còn sống của chính người đó (không thì `not_found`): `{ share: RuleSetShare | null, outdated, preview: SharedRuleSetView | null }`; `preview` = **đúng DTO người khác sẽ thấy nếu share ngay** (phiên bản hiện hành, tên hiện tại, `username` của chính người đó qua `ShareOwnerDirectory`; bộ chưa có phiên bản → `null`). Người gọi không đủ điều kiện làm chủ (không thể xảy ra khi đã qua cổng quyền) → `preview` dùng `ownerName` rỗng là lỗi lập trình: ném.
  - `ShareRuleSet.share(userId, ruleSetId, { version })` → `not_found` · `version_conflict { current: stamp | null }` · `{ changed, share }`.
  - `UnshareRuleSet.unshare(userId, ruleSetId)` → `not_found` (bộ không phải của mình/đã xoá) · `ok` (kể cả khi chưa share: idempotent).
  - `ListSharedRuleSets.forUser(userId)` → bản share của bộ còn sống, **trừ bộ của chính người gọi**, trừ chủ không đủ điều kiện; mỗi mục `{ id: ruleSetId, name, ownerName, version, sharedAt, projectCount }`.
  - `GetSharedRuleSet.of(userId, ruleSetId)` → như mục danh sách + `rows`, `instruction` của đúng phiên bản ghim; không share / bộ của chính mình / chủ không đủ điều kiện / bộ đã xoá → `not_found` (gộp, không lộ lý do).
  - `CopySharedRuleSet.copy(userId, ruleSetId, { version, name })`: thứ tự kiểm (lỗi đầu tiên thắng): tên (`invalid_name` + `code`) → bản share đọc được như `GetSharedRuleSet` (không thì `not_found`) → `version` ≠ phiên bản đang share → `share_changed { current: { version, name, sharedAt } }` → `too_many_rule_sets` (≥ 10 bộ còn sống) → `duplicate_name` → `shared_content_invalid` → tạo bộ (`active` = người copy chưa có bộ còn sống nào, như `CreateRuleSet`) + `appendVersion(id, 1, content, at)` trong **một** transaction. Trả `RuleSetSummary` của bộ mới.

### D-6. HTTP (`/api/worklog-assistant/*`, `createApiRouter`, `Cache-Control: no-store`, người thao tác luôn là người của phiên)
Không đổi route hay DTO có sẵn (e2e 094/098 khoá). Route mới:

| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /rule-sets/:id/share` | `read` | không query | `200 { share: RuleSetShareDto \| null, outdated: boolean, preview: SharedRuleSetDto \| null }` · `404 not_found` · `:id` sai / có query → `400 invalid_input` |
| `PUT /rule-sets/:id/share` | `self` | strict `{ version: số nguyên dương }` | `200 { changed, share: RuleSetShareDto }` · `400 invalid_input` · `404 not_found` · `409 { error: "version_conflict", current: { version, savedAt } \| null }` |
| `DELETE /rule-sets/:id/share` | `self`, `bodyOptional` | không thân hoặc `{}` | `204` (cả khi chưa share) · `404 not_found` |
| `GET /shared-rule-sets` | `read` | không query | `200 { sharedRuleSets: SharedRuleSetSummaryDto[] }` |
| `GET /shared-rule-sets/:id` | `read` | không query | `200 { sharedRuleSet: SharedRuleSetDto }` · `404 not_found` |
| `POST /shared-rule-sets/:id/copy` | `self` | strict `{ version: số nguyên dương, name: string }` (trần thân như `POST /rule-sets`) | `201 { ruleSet: RuleSetSummaryDto }` (DTO 094) · `400 invalid_input` · `400 { error: "invalid_name", code }` · `404 not_found` · `409 { error: "share_changed", current: RuleSetShareDto }` · `409 { error: "too_many_rule_sets", max: 10 }` · `409 { error: "duplicate_name" }` · `409 { error: "shared_content_invalid" }` |

```ts
type RuleSetShareDto = { version: number; name: string; sharedAt: string };
type SharedRuleSetSummaryDto = { id: number; name: string; ownerName: string; version: number; sharedAt: string; projectCount: number };
type SharedRuleSetDto = SharedRuleSetSummaryDto & { rows: ProjectMappingDto[]; instruction: string };
```
- `id` của bản share = `ruleSetId` của bộ gốc (số mờ, không lộ gì thêm). `sharedAt` ISO UTC; web đổi sang giờ VN.
- Mọi route `self` 2xx vẫn phát chủ đề `worklog-assistant.reminder` tới tab của chính người gọi (vô hại, như 094). Không chủ đề mới.

### D-7. Lưu trữ
- Migration `0029-logging-rule-set-share.sql` (không sửa migration cũ): bảng `logging_rule_set_share (rule_set_id INTEGER PRIMARY KEY REFERENCES logging_rule_set(id), version INTEGER NOT NULL CHECK (version > 0), name TEXT NOT NULL, shared_at TEXT NOT NULL, FOREIGN KEY (rule_set_id, version) REFERENCES logging_rule_set_version(rule_set_id, version)) STRICT` + index `(shared_at, rule_set_id)`. Không cột chủ (đọc qua `logging_rule_set`), không cột nội dung (đọc `logging_rule_set_version`), không bảng ghi ai đã copy.
- **Cần kiểm chứng** khi implement (test migration): khoá ngoại ghép tới bảng `WITHOUT ROWID` chạy được; `clearAllTables` (`/__test__/reset`) xoá bảng mới trước `logging_rule_set_version` mà không vướng khoá ngoại (nếu vướng: thứ tự xoá hoặc bỏ khoá ngoại ghép, giữ kiểm ở application).

### D-8. Web
- **Trang bộ rule** (`features/rules`, chỉ khi đang xem một bộ còn sống): khối **Share** đọc `GET /rule-sets/:id/share` (query `["worklog-assistant","rule-sets",id,"share"]`, `gcTime: 0`), không gửi request ghi nào khi tải.
  - Chưa share: câu "Chưa share" + nút "Share cho mọi member…". Đang share: "Đang share phiên bản N (tên "…") từ HH:mm DD/MM/YYYY (giờ VN)" + "Tắt share"; `outdated` → thêm câu "Bạn đã lưu phiên bản mới hơn; người khác vẫn thấy phiên bản N." + "Cập nhật bản share…".
  - Nút share/cập nhật **vô hiệu** khi bộ chưa có phiên bản ("Lưu bộ trước khi share") hoặc form có thay đổi chưa lưu ("Chỉ phiên bản đã lưu được share. Lưu hoặc huỷ thay đổi trước."), kèm câu lý do (mẫu `worklog-rules-set-delete-hint` của 094).
  - Câu luôn hiện trong khối: **"Tắt share không thu hồi các bản người khác đã copy."**
  - **Hộp xem trước** (`shared/ui/Dialog`): hiện đúng `preview` (tên, "Người share: <ownerName>", phiên bản, từng dự án chỉ đọc, instruction) + mục "Không share" liệt kê: ví dụ học từ lần sửa, nháp và lịch sử chat, worklog đã log, kết nối Jira (token, email), key AI, các bộ khác của bạn + câu về bản copy không thu hồi. Nút "Share" → `PUT … { version: preview.version }`; `409 version_conflict` → câu "Bộ vừa được lưu ở nơi khác. Xem lại bản mới trước khi share." và tải lại `preview` trong hộp (không share). "Huỷ" không gửi gì.
  - "Tắt share": không hộp xác nhận (giảm phơi bày, làm lại được), gửi `DELETE`, khối về "Chưa share".
  - Link **"Bộ rule được share"** tới `/worklog-assistant/shared-rules`, hiện ở mọi trạng thái `ready` của trang (kể cả chưa có bộ nào: người mới copy được bộ đầu tiên).
- **Trang mới `/worklog-assistant/shared-rules`** (`features/shared-rules`, `requireWorklog`, không mục nav; `nav-worklog-home` thêm vào `activeOn`), `?set=<id>` tuỳ chọn (giữ nguyên văn như 094) mở chi tiết:
  - Danh sách: query `["worklog-assistant","shared-rule-sets"]`, mỗi mục: tên, "của <ownerName>", "Phiên bản N · Share lúc HH:mm DD/MM/YYYY", "M dự án", "Xem", "Copy về bộ của tôi…". Trống: câu giải thích (chưa ai share). Câu giới thiệu cố định: copy tạo **bộ mới của bạn** từ bản chụp; bản copy không đổi theo bộ gốc, người share tắt share hay xoá bộ thì bản copy vẫn giữ; không mang ví dụ học, nháp hay kết nối Jira của người share.
  - Chi tiết: bảng ánh xạ + instruction chỉ đọc (cùng cách hiện với hộp xem trước của chủ), nút Copy; `404` hoặc `?set` sai → trạng thái "Bộ này không còn được share" + link về danh sách.
  - **Hộp Copy:** ô tên gợi ý sẵn (`copyNameSuggestion`: tên bản share; trùng (không phân biệt hoa thường) một bộ còn sống của mình → "<tên> (copy)", rồi "(copy 2)"…, cắt về 100 ký tự), gửi `{ version, name }` của bản đang xem. `201` → chuyển tới `/worklog-assistant/rules?set=<id mới>`. Lỗi: tên (dưới ô, cùng copy lỗi tên của 094), `too_many_rule_sets` (câu, như "Bộ mới" 094), `404` ("Bộ này không còn được share", đóng hộp, tải lại danh sách), `409 share_changed` ("Người share vừa cập nhật bộ này. Xem lại bản mới trước khi copy.", tải lại chi tiết, không copy), `shared_content_invalid` / mạng / 5xx (câu lỗi chung).

### D-9. Giới hạn
- Mỗi bộ tối đa một bản share ⇒ mỗi người tối đa 10 bản share (theo `MAX_RULE_SETS`). Danh sách không phân trang (số tài khoản app nhỏ; ≤ 10 × số người).
- Copy tính vào 10 bộ còn sống của người copy. Không giới hạn số lần copy (mỗi lần một bộ mới, chịu `duplicate_name` / `too_many_rule_sets`).

### D-10. Yêu cầu cho designer (không phải thiết kế)
- **Giữ nguyên** mọi phần tử, copy, testid của trang rule 093/094/098/099 (đặc biệt chữ option ô chọn bộ, thanh chọn bộ). Không mục nav, không đổi trang Kết nối Jira.
- Khối Share: vị trí đề xuất ngay dưới thanh chọn bộ (trên dòng phiên bản) hoặc cuối trang cạnh khối Ví dụ (099); designer chốt. Trạng thái: chưa share / đang share / đang share nhưng cũ / không share được (chưa lưu, form bẩn) / đang gửi / lỗi (mạng, 5xx, 404 bộ đã xoá ở tab khác).
- Hộp xem trước 720px theme tối, nội dung dài (50 dự án, instruction 4000 ký tự) cuộn trong hộp.
- Trang "Bộ rule được share": danh sách, trống, lỗi tải + Thử lại, chi tiết, không còn share, hộp Copy (gợi ý tên, lỗi tên, đủ 10 bộ, share đã đổi).
- **`data-testid` đề xuất** (chốt ở design): khối `worklog-rules-share` (`data-state` = `none` | `shared` | `outdated`), `worklog-rules-share-status`, `worklog-rules-share-open`, `worklog-rules-share-hint`, `worklog-rules-unshare`, `worklog-rules-share-note` (câu không thu hồi), `worklog-rules-share-error`, `worklog-rules-shared-link`; hộp `worklog-rules-share-dialog` (`worklog-share-preview`, `worklog-share-preview-row`, `worklog-share-preview-instruction`, `worklog-share-preview-owner`, `worklog-share-excluded`, `worklog-rules-share-confirm`, `worklog-rules-share-cancel`, `worklog-rules-share-conflict`); trang `worklog-shared-rules` (`data-state` = `loading` | `ready` | `error`), `worklog-shared-rule` (`data-id`), `worklog-shared-rule-view`, `worklog-shared-rule-copy`, `worklog-shared-empty`, `worklog-shared-note`, chi tiết `worklog-shared-detail` (`data-id`), `worklog-shared-gone`; hộp `worklog-shared-copy-dialog`, `worklog-shared-copy-name`, `worklog-shared-copy-name-error` (`data-code`), `worklog-shared-copy-error` (`data-error`), `worklog-shared-copy-confirm`, `worklog-shared-copy-cancel`.

## Acceptance criteria
Nhân vật, đồng hồ như spec 094: member "mai" và member "an" (cùng được cấp worklog-assistant, chưa đặt địa chỉ Jira), "khach" không được cấp tool, admin mặc định của harness. Đồng hồ server `2026-12-11T03:00:00Z` (10:00 giờ VN). `RULES_V1`, `INSTR_V` của spec 093/094. Bộ "Bộ rule 1" của mai phiên bản 2 = `RULES_V1` + `INSTR_V` (đặt qua `PUT /rules` như 094). Tạo tài khoản, quyền, phiên bằng `harness.createAccount` / `setAccess` / `createSession` (như e2e 094); ví dụ sửa của mai gieo bằng `harness.seedEditExamples` (099). Không cần route harness mới.

```gherkin
Scenario: AC-1 Chủ xem trước rồi share đúng phiên bản đã lưu
  Given mai có "Bộ rule 1" phiên bản 2, chưa share
  When mai mở /worklog-assistant/rules
  Then khối Share có data-state "none", câu "Tắt share không thu hồi các bản người khác đã copy." và link "Bộ rule được share"
  And không có request ghi nào tới /rule-sets/{id}/share
  When mai bấm "Share cho mọi member…"
  Then hộp xem trước hiện tên "Bộ rule 1", "Người share: mai", phiên bản 2, đủ các dự án của RULES_V1 (dự án, kiểu, ticket, dấu hiệu, mẫu tham chiếu) và instruction INSTR_V
  And mục "Không share" nêu ví dụ học từ lần sửa, nháp, worklog đã log, kết nối Jira
  And bản xem trước bằng đúng preview của GET /rule-sets/{id}/share
  When mai bấm "Huỷ"
  Then không có request ghi nào; GET /rule-sets/{id}/share trả share null
  When mai mở lại hộp và bấm "Share"
  Then PUT /rule-sets/{id}/share đã gửi { version: 2 } và trả 200 changed true, share { version: 2, name: "Bộ rule 1", sharedAt }
  And khối Share có data-state "shared", hiện "Đang share phiên bản 2" và giờ share theo giờ VN
  And GET /rule-sets, GET /rule-sets/{id} của mai vẫn đúng hình dạng 094 (không khoá share)

Scenario: AC-2 Member khác thấy danh sách và chi tiết, không thấy dữ liệu riêng của chủ
  Given mai đã share "Bộ rule 1" phiên bản 2; mai có 2 ví dụ sửa của bộ đó; an chưa có bộ rule nào
  When an mở /worklog-assistant/shared-rules
  Then danh sách có đúng một mục: "Bộ rule 1", "của mai", phiên bản 2, số dự án của RULES_V1
  And GET /shared-rule-sets của an trả đúng các khoá { id, name, ownerName, version, sharedAt, projectCount } cho mỗi mục
  When an bấm "Xem"
  Then trang chi tiết (?set=<id>) hiện rows và instruction đúng phiên bản 2
  And GET /shared-rule-sets/{id} chỉ có các khoá { id, name, ownerName, version, sharedAt, projectCount, rows, instruction }, không chứa userId của mai, savedAt, câu chat hay nội dung ví dụ sửa của mai
  When mai mở /worklog-assistant/shared-rules
  Then danh sách của mai trống (không có bộ của chính mình); GET /shared-rule-sets/{id} của mai trả 404
  And khach nhận 403 ở GET /shared-rule-sets và không vào được trang

Scenario: AC-3 Copy tạo bộ mới độc lập của người copy
  Given mai đã share "Bộ rule 1" phiên bản 2; an chưa có bộ rule nào
  When an mở chi tiết bộ đó, bấm "Copy về bộ của tôi…"
  Then hộp Copy có ô tên "Bộ rule 1" và câu bản copy không theo dõi bộ gốc
  When an bấm Copy
  Then POST /shared-rule-sets/{id}/copy đã gửi { version: 2, name: "Bộ rule 1" } và trả 201 { ruleSet: { id: <mới>, name: "Bộ rule 1", active: true, version: 1, savedAt } }
  And trình duyệt ở /worklog-assistant/rules?set=<id mới>, trang hiện "Phiên bản 1", bảng = RULES_V1, instruction = INSTR_V
  And GET /edit-examples?ruleSetId=<id mới> của an trả examples []
  When an sửa tên một dự án rồi bấm "Lưu"
  Then bộ của an lên phiên bản 2; GET /rule-sets/{id gốc} của mai vẫn phiên bản 2 với RULES_V1; bản share vẫn phiên bản 2
  When an copy lần nữa với tên gợi ý
  Then ô tên gợi ý "Bộ rule 1 (copy)"; copy thành bộ thứ hai của an, không phải bộ đang dùng
  And POST copy với tên "bộ rule 1" (trùng khác hoa thường) trả 409 duplicate_name; tên rỗng trả 400 invalid_name code required; thân có khoá lạ trả 400 invalid_input

Scenario: AC-4 Bản share ghim phiên bản; chủ cập nhật sau khi xem trước
  Given mai đã share "Bộ rule 1" phiên bản 2; an đang mở chi tiết bộ đó
  When mai đổi instruction rồi bấm "Lưu" (phiên bản 3) và đổi tên bộ thành "Sao Mai"
  Then khối Share của mai có data-state "outdated", câu "người khác vẫn thấy phiên bản 2" và nút "Cập nhật bản share…"
  And GET /shared-rule-sets/{id} của an vẫn tên "Bộ rule 1", phiên bản 2, instruction INSTR_V
  When mai bấm "Cập nhật bản share…"
  Then hộp xem trước hiện "Sao Mai", phiên bản 3 và instruction mới
  When mai bấm "Share"
  Then khối về data-state "shared", "Đang share phiên bản 3"
  When an (trang chi tiết cũ, phiên bản 2) bấm Copy
  Then POST copy với { version: 2 } trả 409 share_changed current { version: 3, name: "Sao Mai" }; hộp báo người share vừa cập nhật, chi tiết tải lại phiên bản 3; an không có bộ mới
  And PUT /rule-sets/{id}/share với { version: 2 } (cũ) trả 409 version_conflict current version 3

Scenario: AC-5 Tắt share không thu hồi bản đã copy
  Given mai share "Bộ rule 1"; an đã copy thành bộ của an
  When mai bấm "Tắt share"
  Then khối Share của mai về data-state "none" (không hộp xác nhận); DELETE /rule-sets/{id}/share trả 204; gọi lại vẫn 204
  And danh sách của an trống; GET /shared-rule-sets/{id} và POST /shared-rule-sets/{id}/copy của an trả 404
  And bộ copy của an vẫn còn nguyên (GET /rule-sets/{id copy} 200, nội dung không đổi)
  And trang "Bộ rule được share" của an hiện câu bản copy vẫn giữ khi người share tắt share hay xoá bộ
  When an đang mở chi tiết cũ và bấm Copy
  Then hộp báo "Bộ này không còn được share", danh sách tải lại trống

Scenario: AC-6 Xoá bộ đã share, điều kiện share, quyền của chủ
  Given mai có "Bộ rule 1" (đang dùng, đã share) và "Bộ phụ" (chưa lưu lần nào); an đã copy "Bộ rule 1"
  When mai mở "Bộ phụ"
  Then nút share vô hiệu kèm câu "Lưu bộ trước khi share"; PUT /rule-sets/{id Bộ phụ}/share { version: 1 } trả 409 version_conflict current null
  When mai mở "Bộ rule 1" và sửa một ô (form bẩn)
  Then nút "Tắt share" vẫn bấm được; nút cập nhật/share vô hiệu kèm câu chỉ phiên bản đã lưu được share
  And an gọi PUT, DELETE, GET /rule-sets/{id của mai}/share đều trả 404 not_found (không share hay tắt share bộ người khác)
  When mai đặt "Bộ phụ" làm bộ đang dùng (sau khi lưu) rồi xoá "Bộ rule 1"
  Then danh sách của an không còn bộ đó; bộ copy của an vẫn còn

Scenario: AC-7 Copy khi đã đủ 10 bộ
  Given an có 10 bộ còn sống; mai đã share "Bộ rule 1"
  When an mở hộp Copy và bấm Copy
  Then hộp báo đã đủ 10 bộ (POST trả 409 too_many_rule_sets max 10); an vẫn 10 bộ
```

Unit (logic không UI, hoặc ca e2e không dựng được rẻ):

```gherkin
Scenario: AC-8 Chủ không đủ điều kiện thì bản share bị ẩn
  Given mai share một bộ
  When tài khoản mai bị khoá, hoặc mai bị thu hồi quyền worklog-assistant
  Then ListSharedRuleSets của an không có bộ đó; GetSharedRuleSet và CopySharedRuleSet trả not_found; bản ghi share vẫn còn
  When mai được mở khoá / cấp lại quyền
  Then bộ hiện lại với cùng phiên bản ghim
  And đổi username của mai (062) → ownerName đổi theo ở lần đọc sau; admin làm chủ luôn đủ điều kiện

Scenario: AC-9 Domain và use case share/copy
  Then shareDecision: bộ chưa có phiên bản → conflict null; version khác hiện hành → conflict; cùng phiên bản và tên → unchanged (không ghi, sharedAt giữ); còn lại → upsert
  And shareOutdated đúng khi phiên bản mới hơn hoặc tên khác
  And DeleteRuleSet xoá bản share trong cùng transaction (lỗi giữa chừng → cả hai giữ nguyên)
  And CopySharedRuleSet: thứ tự lỗi invalid_name → not_found → share_changed → too_many_rule_sets → duplicate_name → shared_content_invalid; thành công tạo bộ mới chủ = người copy, phiên bản 1 có ruleSetContentJson bằng hệt phiên bản ghim, active chỉ khi người copy chưa có bộ, không ghi gì liên kết tới bộ gốc
  And nội dung ghim không qua parseProjectMappings/parseInstruction hiện hành → shared_content_invalid, không tạo bộ
  And GetRuleSetShare.preview bằng đúng giá trị GetSharedRuleSet sẽ trả sau khi share (cùng hàm dựng)

Scenario: AC-10 Lưu trữ, nối dây, luật kiến trúc
  Then migration 0029 tạo logging_rule_set_share; SqliteRuleSetRepository: upsert/xoá/đọc share, listShares bỏ bộ đã xoá, theo sharedAt giảm dần; /__test__/reset làm rỗng bảng
  And route mới khai đúng { tool: "worklog-assistant", access } (read cho GET, self cho PUT/DELETE/POST), schema strict, query lạ → 400, Cache-Control no-store
  And architecture.test.ts L17: logging-rules vẫn không log, không event; ShareOwnerDirectory chỉ khai ở application Logging Rules, chỉ composition-root.ts cài; logging-rules không import Identity

Scenario: AC-11 Logic web
  Then copyNameSuggestion: tên chưa trùng → giữ; trùng (không phân biệt hoa thường, NFC) → "(copy)", "(copy 2)"…; cắt để vừa 100 ký tự
  And trạng thái khối Share (none / shared / outdated, lý do vô hiệu: chưa có phiên bản, form bẩn) và chuỗi giờ VN của sharedAt
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-7 | e2e | `e2e/specs/100-share-rule-sets.spec.ts` |
| AC-8 | unit | `.../contexts/logging-rules/application/shared-rule-sets.test.ts`, test adapter `ShareOwnerDirectory` ở `apps/app/src/composition-root*.test.ts` |
| AC-9 | unit | `.../contexts/logging-rules/domain/rule-set-share.test.ts`, `.../application/share-rule-set.test.ts`, `.../application/shared-rule-sets.test.ts`, `.../application/manage-rule-sets.test.ts` |
| AC-10 | unit | `.../infrastructure/sqlite-rule-set-repository.test.ts`, test migration, test HTTP của tool, `api-route.test.ts`, `architecture.test.ts` |
| AC-11 | unit | `apps/app/web/src/tools/worklog-assistant/features/shared-rules/*.test.ts`, `features/rules/share-logic.test.ts` |

## Tác động domain
- **Thuật ngữ mới** (`ubiquitous-language.md`, Logging Rules; ghi "(100, draft)"): Bản share bộ rule (`RuleSetShare`), Bộ rule được share (`SharedRuleSet`, trang "Bộ rule được share"), Copy bộ rule (`CopySharedRuleSet`), Người share (`ownerName`, port `ShareOwnerDirectory`).
- **Aggregate / invariant:** `RuleSet` có tối đa một bản share (con trỏ tới một phiên bản + tên ghim). Invariant riêng tư của 093 đổi thành D-2. Xoá mềm bộ xoá bản share cùng transaction. Copy = bộ mới + phiên bản 1, không liên kết gốc. Không event.
- **Port mới:** `ShareOwnerDirectory` (application Logging Rules, adapter ở composition root đọc Identity). `RuleSetRepository` thêm 4 phương thức share.
- **Migration:** `0029-logging-rule-set-share.sql`.
- **ADR:** không ADR mới (bản share chỉ là con trỏ tới phiên bản bất biến, đúng hệ quả ADR-0045 đã ghi). Khi implement ghi "Bổ sung 100" vào ADR-0045: ghim phiên bản, người khác đọc được qua bản share, không theo dõi gốc.
- Đã sửa ở bước này: `docs/domain/ubiquitous-language.md` (4 dòng draft), `docs/domain/bounded-contexts/logging-rules.md` (mục "100 (draft)").

## UI (nếu có)
_(Chờ designer, theo D-8 và D-10.)_

## Ngoài phạm vi
- Theo dõi bộ gốc / đồng bộ khi chủ sửa (vision: sau MVP); thông báo cho người đã copy.
- Share theo nhóm / cho người cụ thể; ẩn danh người share.
- Chủ xem ai đã copy, số lần copy; admin gỡ bản share của người khác.
- Tự nhân bản bộ của chính mình (094 D-8).
- Xem lại nội dung bản đang share cũ khi đã `outdated` (chủ chỉ thấy số phiên bản; nội dung phiên bản cũ không có UI lịch sử).
- Chủ đề đẩy SSE cho người khác khi share/tắt share.
- Kiểm ticket qua Jira khi copy (093b).

## Đường cắt (giữ cỡ M)
| Cắt | Thay bằng ở 100 | Ghi chú |
|---|---|---|
| Trang chi tiết riêng (`?set=`) | Xem chi tiết trong hộp trên trang danh sách | Giữ route danh sách |
| "Cập nhật bản share" khi `outdated` | Tắt share rồi share lại | Câu hỏi 8 (100b) |
| Gợi ý tên copy tránh trùng | Ô tên = tên bản share, server báo `duplicate_name` | |
| `projectCount` trong danh sách | Bỏ cột | |

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**; orchestrator duyệt GATE 1 theo mặc định.
- [x] 1. **Share theo phiên bản nào:** **mặc định ghim phiên bản (và tên) lúc share; phiên bản mới chỉ ra ngoài sau khi chủ xem trước và bấm "Cập nhật bản share"** (D-3). Phương án: luôn theo phiên bản mới nhất (tiện hơn cho người nhận nhưng mọi lần Lưu sau đó lộ nội dung chưa xem trước, trái "có xem trước").
- [x] 2. **Hiện gì về người share:** **mặc định `username` app (Identity không có tên hiển thị); không bao giờ email, userId, định danh Jira.** Phương án: không hiện người share (người nhận khó đánh giá bộ của ai, của dự án nào).
- [x] 3. **Ai thấy bộ được share:** **mặc định mọi người được cấp tool `worklog-assistant` (member và admin như nhau), trừ chính chủ; admin không có quyền gì thêm (không tắt share hộ).**
- [x] 4. **Chủ bị khoá / mất quyền tool:** **mặc định ẩn bản share và chặn copy (tính lúc đọc), giữ bản ghi; mở lại thì hiện lại.** Phương án: xoá bản share khi khoá (cần handler giữa hai context, tốn hơn).
- [x] 5. **Chủ xoá bộ đã share:** **mặc định bản share mất cùng lúc (cùng transaction); bản copy của người khác giữ nguyên** (đúng khuyến nghị roadmap).
- [x] 6. **Copy là bộ đang dùng không:** **mặc định chỉ khi người copy chưa có bộ nào (như "Bộ mới" 094); không thì không đổi bộ đang dùng.** Sau copy mở trang bộ rule của bộ mới.
- [x] 7. **Copy bộ của chính mình:** **mặc định không (bộ của mình không có trong danh sách, route trả 404).** Nhân bản bộ là story khác nếu cần.
- [x] 8. **Cỡ:** **mặc định một story M.** Nếu vượt: tách 100a (share ghim, danh sách, chi tiết, copy) / 100b (`outdated` + "Cập nhật bản share"; trước đó chủ tắt rồi share lại).
- [x] 9. **Tắt share có hỏi lại không:** **mặc định không** (giảm phơi bày, làm lại được). Share thì luôn qua hộp xem trước.

## Kế hoạch implement
(Mỗi bước một commit.)
1. **Domain** `domain/rule-set-share.ts` (`RuleSetShare`, `shareDecision`, `shareOutdated`, `copiedContentOf`). Test AC-9 (phần domain).
2. **Lưu trữ:** migration `0029`, 4 phương thức share của `RuleSetRepository` + `SqliteRuleSetRepository`; `DeleteRuleSet` xoá bản share. Test AC-10 (repository, migration, reset), AC-9 (xoá cùng transaction).
3. **Application:** port `ShareOwnerDirectory`; `share-rule-set.ts` (`GetRuleSetShare`, `ShareRuleSet`, `UnshareRuleSet`), `shared-rule-sets.ts` (`ListSharedRuleSets`, `GetSharedRuleSet`, `CopySharedRuleSet`), hàm dựng view dùng chung cho `preview` và người xem. Test AC-8, AC-9 với port giả.
4. **Composition root + HTTP:** adapter `ShareOwnerDirectory` (Identity: `ListAccounts` + quyền tool), 6 route D-6, schema strict; L17 trong `architecture.test.ts`. Test AC-8 (adapter), AC-10.
5. **Web trang rule:** khối Share, hộp xem trước, link "Bộ rule được share", logic thuần `share-logic.ts`. Test AC-11. Theo mục UI sau design.
6. **Web trang mới** `features/shared-rules` (danh sách, chi tiết, hộp Copy, `copyNameSuggestion`), route `/worklog-assistant/shared-rules`, `activeOn` của `nav-worklog-home`. Test AC-11.
7. **Docs:** hướng dẫn tool (màn hình, route, giới hạn), UL + `logging-rules.md` (bỏ nhãn draft), "Bổ sung 100" ở ADR-0045, `testing-harness.md` nếu e2e thêm helper (dự kiến không cần route harness mới).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | analyst: spec draft, 11 AC (7 e2e, 4 unit), cỡ M (đường cắt + phương án tách 100a/100b), 9 câu hỏi mở có mặc định (ghim phiên bản lúc share; hiện `username`; mọi người có tool trừ chủ; chủ bị khoá/mất quyền → ẩn; xoá bộ → mất share, copy giữ). Migration `0029`, port `ShareOwnerDirectory`, không route harness mới. Không e2e đã khoá nào phải đổi nếu giữ: không thêm mục nav (088), không thêm khoá vào DTO bộ 094 (094/098), không đổi chữ option ô chọn bộ (094), không request ghi tự động trên trang rule (094/098), không link mới trong khối trang Kết nối Jira (093) |
| GATE 1 | 2026-12-15 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 9 câu hỏi mở (ghim phiên bản lúc share; hiện username, không email; mọi người có tool trừ chủ; chủ bị khoá/mất quyền → ẩn; xoá bộ → mất share, copy giữ; copy chỉ thành bộ đang dùng nếu là bộ đầu tiên; không copy bộ của mình; giữ một story; tắt share không hỏi xác nhận). |
