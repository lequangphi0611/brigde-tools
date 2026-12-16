# 115 — Phạm vi key chung theo tính năng (admin thu hẹp trên Cài đặt AI)

- Trạng thái: done
- Tool: platform (nền tảng gọi model dùng chung; người dùng hôm nay: worklog-assistant; 116 thêm mục "dịch do member yêu cầu")
- Context: **Kho bí mật AI** (`contexts/ai-secrets`: danh mục tính năng nhận như dữ liệu, phạm vi lưu ở `SettingStore`, luật key chung xét thêm phạm vi, `resolveForUser` nhận tính năng); HTTP nền tảng `server/ai/ai-settings-api.ts` (hai route mới), `server/ai/account-ai-key-api.ts` (thân `in-use` thêm một trường tuỳ chọn); danh mục khai ở `server/` (như `GRANTABLE_TOOLS`); composition root (adapter của worklog truyền mã tính năng); worklog-assistant (một lý do mới đi qua port, HTTP, Notice); web: khối mới trên Cài đặt AI, một dòng trên trang Key AI, Notice của chat và Cải thiện instruction. Không migration, không bảng, không event. Không đổi `packages/*`, Translation, Identity & Access
- Cần UI: **có** (khối "Phạm vi key chung" trên `/admin/ai-settings`; dòng "key chung không dùng cho …" trong `account-ai-key-in-use`; Notice lý do mới ở chat và Cải thiện instruction). Mục UI để trống chờ bước design

> **Nguồn:** dòng 247 của `docs/product/roadmap.md` (story 115: "Admin thu hẹp phạm vi key chung theo tính năng (Cài đặt AI); mặc định mọi tính năng"); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 1 ("phạm vi mặc định mọi tính năng, admin thu hẹp được theo tính năng; chi phí chỉ kiểm bằng budget LiteLLM"), mục 6 M2 dòng 115 ("danh mục tính năng: worklog, dịch do member yêu cầu, prompt-coach về sau; tính năng bị tắt mà người dùng không có key riêng → Notice + nút tới trang Key AI (073 D-10)") và "Xong khi" của M2, mục 7 (115 cắt được: mặc định mọi tính năng dùng key chung), mục 8 ADR A ("phạm vi theo tính năng"), mục 9 (không có dòng 115), mục 12 câu 3 (danh mục là dữ liệu do nền tảng khai như `GrantableTool`? worklog là **một** tính năng).
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve, roadmap dòng 244–254; spec 114 (cả Workflow log), ADR-0052 (cả "Để mở", "Ghi nhận khi triển khai"), ADR-0046 (Bổ sung 114); `docs/domain/bounded-contexts/ai-secrets.md`, `docs/domain/ubiquitous-language.md` (mục Kho bí mật AI, "Danh mục tool cấp được"), `docs/domain/context-map.md`; code: `contexts/ai-secrets/domain/secret-state.ts`, `application/user-ai-credential-source.port.ts`, `composition-root.ts` (`callWithUserAiKey`, `draftAssistantAiOf`, `instructionReviewAiOf`, khối `account.getKeyInUse`), `server/tool-catalog.ts`, `server/ai/ai-settings-api.ts`, `server/ai/account-ai-key-api.ts`, `shared/ports/setting-store.port.ts`, worklog-assistant `draft-assistant-ai.port.ts`, `instruction-review-ai.port.ts`, `review-instruction.ts`, `send-chat-message.ts`, web `chat-copy.ts`, `chat-logic.ts`, `admin/ai-settings/*` (testid), `identity/AccountAiKeyInUse.tsx`; e2e `114-shared-app-key.spec.ts` (`expectInUseApi` `toEqual`, AC-5, AC-8), `068-ai-settings-page.spec.ts`, `071-ai-provider-switch.spec.ts` (thứ tự khối), `067-ai-secret-store.spec.ts` + `073-member-ai-key.spec.ts` (`toEqual` cả body GET Cài đặt AI).

## User story
Là **admin**, tôi muốn chọn **tính năng AI nào được dùng key chung của app** cho người dùng chưa có key riêng (hôm nay: Worklog Assistant; sau: dịch do member yêu cầu), để giữ chi phí của key app cho tính năng tôi muốn mà không tắt hẳn key chung. Là **người dùng chưa có key riêng**, khi admin tắt key chung cho một tính năng, tôi muốn tính năng đó nói rõ vì sao không chạy và dẫn tôi tới trang Key AI.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Luật key chung (114)** ở domain `secret-state.ts`: `sharedKeyChoice(user, app)` và `aiKeyInUseOf(baseUrl, user, app)`. Không có khái niệm tính năng: key chung áp cho mọi người gọi `resolveForUser`.
- **Port** `UserAiCredentialSource.resolveForUser(userId)` → `ResolveUserCredentialResult` (`{ ok, credential, keySource }` | `{ ok: false, reason: CredentialUnavailable }`). Người gọi duy nhất: composition root (`callWithUserAiKey` dùng chung cho `draftAssistantAiOf` — chat 095, câu hỏi 101, học từ sửa 099 qua `chat-thread.ts` — và `instructionReviewAiOf` 098); `GetAiKeyInUse` (114) cũng tính bằng `resolveForUser`. 114 Câu hỏi 10 đã chốt "port chưa có tham số tính năng; 115 thêm rẻ".
- **Danh mục do nền tảng khai** đã có mẫu: `server/tool-catalog.ts` khai `GRANTABLE_TOOLS`, Identity nhận như dữ liệu (030, D-1).
- **Setting không bí mật của Kho bí mật AI** đã có mẫu: provider 071 ở `SettingStore` khoá `ai.provider`. Khoá hợp lệ theo mẫu `<context>.<tên>`, tên `[A-Za-z0-9_.-]{1,100}`.
- **HTTP Cài đặt AI:** body `GET /api/admin/ai-settings` bị khoá bằng `toEqual` cả body ở e2e 067 (dòng 51, 192) và 073 (dòng 779); 071 đã chọn route riêng `GET|PUT …/provider` để giữ dạng GET này. e2e 071 khoá thứ tự: Notice Giới hạn → khối provider → khối Base URL.
- **`GET /api/account/ai-key/in-use`** bị e2e 114 khoá bằng `toEqual` (`{ source: "app" }`, `{ source: "user" }`, `{ source: "none", reason }`) ở AC-5, AC-8; mọi e2e đó chạy với phạm vi mặc định.
- **Worklog:** tập lý do key ở hai port riêng (`AiCredentialReason` của Worklog, `InstructionReviewCredentialReason` của Logging Rules) + hai tập `CREDENTIAL_REASONS` quyết định `409 ai_unavailable` vs `502 ai_failed`; web map `copy.aiNotice[reason]` (`chat-logic.ts`) và tương tự ở rules.
- Không e2e đã khoá nào đặt phạm vi key chung (chưa tồn tại) → mặc định "mọi tính năng" giữ nguyên mọi kết quả đã khoá.

## Phản biện story (analyst)
1. **Không mâu thuẫn, không trùng.** Đúng QĐ 1 của epic; nằm trên đường cắt (mục 7) nên giữ nhỏ: không đếm chi phí, không trần theo người, không phạm vi theo người/nhóm.
2. **Lưu dạng "danh sách tắt", không "danh sách bật"** (Câu hỏi 2). Mặc định "mọi tính năng" của epic chỉ giữ được cho tính năng **thêm sau** (116) nếu lưu cái bị tắt. Hệ quả cần biết: admin đã tắt worklog thì khi 116 lên, "dịch do member yêu cầu" vẫn **bật** mặc định. Ghi vào ghi chú triển khai 116.
3. **Một khoá setting mỗi tính năng** (`ai.sharedKeyOff.<featureId>` = `"off"`, bật = xoá khoá) thay một mảng JSON: hai admin bật/tắt hai tính năng khác nhau không ghi đè nhau, không có ca JSON hỏng, mã tính năng lạ (đã bỏ khỏi danh mục) chỉ là khoá mồ côi bị bỏ qua.
4. **Lý do mới `shared_key_off`** thay vì dùng lại `key_not_set` (Câu hỏi 4). Câu Notice `key_not_set` hiện nói "app chưa có key chung dùng được": sai khi app có key chung mà chỉ tắt cho tính năng này, và mâu thuẫn với trang Key AI ("Tool AI đang dùng key chung của app"). Giá phải trả: một giá trị mới trong hai tập lý do của worklog + một Notice. Dùng lại `key_not_set` là đường cắt (b).
5. **Thứ tự lý do giữ "key trước, base URL sau".** Key riêng `set` → dùng key riêng (phạm vi không ảnh hưởng); `needs_reentry` → `key_needs_reentry`; `not_set` và tính năng bị tắt → `shared_key_off` **dù key app có hay không** (thông tin đúng và hữu ích nhất: lưu key riêng là lối ra duy nhất); `not_set`, bật, key app `set` → key app; còn lại → `key_not_set`; sau đó base URL.
6. **Port bắt buộc có tham số tính năng** (`resolveForUser(userId, feature)`): tham số không chọn được chủ key (chỉ thu hẹp), nên invariant 073/114 "không tham số nào chọn được chủ `app`" vẫn đúng. Bắt buộc để 116 không quên khai tính năng.
7. **"Key đang dùng" vẫn theo key, không theo tính năng** (Câu hỏi 5): giữ đúng body đã khoá ở 114; thêm trường tuỳ chọn `excludedFeatures` **chỉ khi** `source = "app"` và có tính năng bị tắt (cùng kiểu với `reason` chỉ có khi `none`). Mặc định không có trường → e2e 114 không đổi.
8. **Chỉ worklog trong danh mục ở 115** (một tính năng, epic mục 12 câu 3): khối trên Cài đặt AI chỉ có một dòng cho tới 116. Không khai trước mục của 116 (chưa có người gọi).
9. **Áp cho mọi người dùng, kể cả admin** chưa lưu key riêng: đúng luật 114 (admin cũng là người dùng). Job dịch của app (poll, Dịch ngay của admin) không thuộc danh mục: vẫn radio + key app (ADR-0042).
10. **Cỡ S, có thể S–M** vì chạm worklog (lý do mới). Đường cắt nếu phình, theo thứ tự: (a) dòng `excludedFeatures` trên trang Key AI (AC-6 phần UI + trường HTTP); (b) lý do `shared_key_off` → dùng lại `key_not_set` (bỏ phần worklog). Không cắt: danh mục + lưu phạm vi + luật + khối Cài đặt AI + tham số tính năng của port.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Danh mục tính năng dùng key chung (nền tảng khai)
- `server/tool-catalog.ts` (hoặc file cạnh, tên chốt khi implement) khai `SHARED_KEY_FEATURES: readonly SharedKeyFeatureId[] = ["worklog"]` (thứ tự = thứ tự hiển thị). Composition root truyền vào Kho bí mật AI như dữ liệu (như `GRANTABLE_TOOLS` → Identity). Kho bí mật AI không biết tool nào là gì; mã tính năng là chuỗi mờ đã kiểm theo danh mục nhận được.
- Mã: `worklog` (gồm mọi lần gọi AI của Worklog Assistant: chat 095, câu hỏi 101, học từ sửa 099, Cải thiện instruction 098). **116 thêm đúng một mục** (đề xuất `member-translate`) + một nhãn ở web + truyền mã ở adapter của job; không đổi gì khác của 115.

### D-2. Domain Kho bí mật AI: luật key chung xét phạm vi (hàm thuần)
- `sharedKeyChoice(user, app, sharedForFeature: boolean)` (đổi chữ ký hàm 114; tên chốt khi implement):

| Key riêng | Tính năng | Key app | Kết quả |
|---|---|---|---|
| `set` | bất kỳ | bất kỳ | key riêng |
| `needs_reentry` | bất kỳ | bất kỳ | `key_needs_reentry` |
| `not_set` | tắt | bất kỳ | `shared_key_off` |
| `not_set` | bật | `set` | key app |
| `not_set` | bật | `not_set` / `needs_reentry` | `key_not_set` |

- Rồi base URL như `credentialDecision` (lý do của key, kể cả `shared_key_off`, thắng lý do base URL).
- Kiểu: `UserCredentialUnavailable = CredentialUnavailable | "shared_key_off"` chỉ cho kết quả theo người dùng; `CredentialUnavailable` (của `resolve(owner)`, kiểm thử 068, provider 071) **không đổi**.
- `aiKeyInUseOf(baseUrl, user, app)` giữ nghĩa "theo key" của 114 (không xét phạm vi) để body `in-use` đã khoá không đổi.

### D-3. Application Kho bí mật AI
- Phạm vi lưu ở `SettingStore`: khoá `ai.sharedKeyOff.<featureId>`, giá trị `"off"`; bật = xoá khoá. Đọc: chỉ mã có trong danh mục; giá trị khác `"off"` coi như bật. Không cache (đổi có hiệu lực ở lần gọi kế tiếp).
- `GetSharedKeyScope.read()` → `{ features: [{ feature, shared: boolean }] }` theo thứ tự danh mục.
- `SetSharedKeyScope.set(feature, shared, by)` → ok (view mới) | `unknown_feature`; idempotent; ghi một dòng `[ai-secrets] SHARED_SCOPE_SET by=<id> feature=<mã> shared=on|off` (mã tính năng không phải bí mật).
- `UserAiCredentialSource.resolveForUser(userId, feature)` áp D-2; mã tính năng ngoài danh mục → **ném lỗi lập trình** (chỉ composition root gọi, mã là hằng). Tập lý do thất bại: `UserCredentialUnavailable`. Key app vẫn chỉ được đọc/mở khi key riêng `not_set` **và** tính năng bật.
- `GetAiKeyInUse.read(userId)` → như 114; thêm `excludedFeatures: SharedKeyFeatureId[]` (theo thứ tự danh mục) chỉ khi kết quả là `{ source: "app" }` và có ít nhất một tính năng tắt. Không bản rõ, không log.

### D-4. HTTP
- `GET /api/admin/ai-settings/shared-key-scope` (tool `admin`, `read`, `Cache-Control: no-store`) → 200 `{ features: [{ feature: "worklog", shared: true }] }`.
- `PUT /api/admin/ai-settings/shared-key-scope` (tool `admin`, `write`), thân đúng `{ feature: string, shared: boolean }` (thiếu trường, sai kiểu, trường thừa → 400 `invalid_input`; mã ngoài danh mục → 400 `unknown_feature`) → 200 cùng dạng GET. Thân có trần như các route Cài đặt AI.
- `GET /api/admin/ai-settings`, `…/provider`: **không đổi**. `GET /api/account/ai-key/in-use`: như D-3 (trường mới tuỳ chọn).
- Member gọi hai route admin → 403 như mọi route của tool `admin` (luật router).

### D-5. Composition root + worklog-assistant
- `callWithUserAiKey` nhận mã tính năng; `draftAssistantAiOf`, `instructionReviewAiOf` truyền `"worklog"`. `status(userId)` dùng cùng tính năng.
- Lý do `shared_key_off` đi qua như lý do key: thêm vào `AiCredentialReason` (Worklog) và `InstructionReviewCredentialReason` (Logging Rules) + hai tập `CREDENTIAL_REASONS` → HTTP `409 { error: "ai_unavailable", reason: "shared_key_off" }`; `GET /api/worklog-assistant/chat` trả `ai = "shared_key_off"`. Provider không được gọi, không đọc Jira (như `key_not_set`).
- Dòng `[worklog-ai] TURN|REVIEW` với lý do này: mã `shared_key_off`, không có ` key=` (như thiếu key). L17 cập nhật nếu mẫu liệt kê mã.

### D-6. Yêu cầu cho designer (không phải thiết kế)
- **Cài đặt AI:** khối mới "Phạm vi key chung" (`ai-shared-scope-block`), mỗi tính năng của danh mục một điều khiển bật/tắt (`ai-shared-scope-<feature>`, vd `ai-shared-scope-worklog`, trạng thái đọc được bằng `checked`/`aria-checked` và `data-shared="on|off"`), lưu ngay khi đổi (như radio provider 071: đang lưu, lỗi lưu giữ giá trị cũ + thông báo `ai-shared-scope-error`), state đang tải / lỗi tải không làm hỏng khối khác. Một câu giải thích: tắt thì người dùng chưa có key riêng không dùng được tính năng đó bằng key chung (họ thấy hướng dẫn tới trang Key AI); người đã có key riêng không bị ảnh hưởng; job dịch của app không thuộc phạm vi này. Hiện kể cả khi key app chưa lưu. Vị trí: designer chọn, **không** chen giữa Notice Giới hạn → khối provider → khối Base URL (thứ tự e2e 071 khoá), không đổi `ai-key-shared-note` (e2e 114 khoá vị trí trước `ai-key-delete-blocked`). Nhãn tính năng là copy web theo mã (`worklog` → "Worklog Assistant (soạn log bằng chat, cải thiện instruction)" hoặc gọn hơn); mã lạ → hiện chính mã.
- **Trang `/account/ai-key`:** khi `source = "app"` và có `excludedFeatures`: thêm một dòng trong/ngay sau `account-ai-key-in-use` (testid đề xuất `account-ai-key-in-use-excluded`): key chung không dùng cho <danh sách nhãn>; lưu key riêng để dùng các tính năng đó. Khi không có trường: phần tử giữ **đúng** nội dung 114 (e2e 114 khoá).
- **Notice `shared_key_off`** ở chat (`worklog-chat-ai-notice`, `data-reason="shared_key_off"`) và Cải thiện instruction (`worklog-rules-review-ai-notice`): có link "Mở trang Key AI" (`/account/ai-key`) như 073 D-10; thân nói admin không cho Worklog Assistant dùng key chung của app; lưu key AI riêng để dùng, hoặc báo admin. Các Notice khác không đổi.
- 720px, dark.

### D-7. Harness
- Không endpoint harness mới. e2e đặt phạm vi bằng `PUT /api/admin/ai-settings/shared-key-scope` (phiên admin), seed key app/base URL như 114, AI giả bằng `setWorklogAi`, đếm gọi bằng `worklogAiCalls()`.

## Acceptance criteria
Quy ước như spec 114: "admin" = phiên admin mặc định; "mem1" = member được cấp worklog-assistant, có kết nối Jira và bộ rule như e2e 114 (`worklogGiven`); `APPTOKEN`/`"app-m"`, `TOKEN1`/`"m1"`, `URL` như 114. "Key chung sẵn" = base URL đã đặt + key app đã lưu. "Tắt worklog" = admin `PUT /api/admin/ai-settings/shared-key-scope { feature: "worklog", shared: false }`. "Không chứa bí mật" như 114.

```gherkin
Scenario: AC-1 Admin thấy và đổi phạm vi key chung trên Cài đặt AI; mặc định bật
  Given chưa từng đặt phạm vi
  When admin mở /admin/ai-settings
  Then ai-shared-scope-block hiện một điều khiển cho mỗi tính năng của danh mục (hôm nay: ai-shared-scope-worklog), đang bật, theo mục UI
  And GET /api/admin/ai-settings/shared-key-scope trả 200 đúng { features: [{ feature: "worklog", shared: true }] } kèm Cache-Control: no-store
  When admin tắt Worklog Assistant
  Then điều khiển ở trạng thái tắt sau khi lưu; GET trả { features: [{ feature: "worklog", shared: false }] }
  When admin tải lại trang
  Then điều khiển vẫn tắt
  When admin bật lại
  Then GET trả shared: true
  And thứ tự Notice Giới hạn → khối provider → khối Base URL và vị trí ai-key-shared-note không đổi

Scenario: AC-2 Tính năng bị tắt, người dùng chưa có key riêng: Notice shared_key_off, không gọi AI
  Given key chung sẵn, mem1 chưa có key riêng, admin đã tắt worklog
  When mem1 mở trang Soạn log bằng chat
  Then worklog-chat-ai-notice có data-reason="shared_key_off", thân theo mục UI, link "Mở trang Key AI" tới /account/ai-key; ô chat vô hiệu
  And GET /api/worklog-assistant/chat trả ai = "shared_key_off"
  And POST /api/worklog-assistant/chat/messages trả 409 { error: "ai_unavailable", reason: "shared_key_off" }; worklogAiCalls().calls = 0
  When mem1 bấm "Cải thiện instruction bằng AI"
  Then 409 { error: "ai_unavailable", reason: "shared_key_off" }; worklog-rules-review-ai-notice data-reason="shared_key_off" có link tới /account/ai-key; worklogAiCalls().calls = 0
  And không response, HTML nào của mem1 chứa bí mật

Scenario: AC-3 Người có key riêng không bị phạm vi ảnh hưởng
  Given key chung sẵn, admin đã tắt worklog, mem1 đã lưu key riêng (TOKEN1, "m1")
  When mem1 gửi một tin chat
  Then lượt thành công; worklogAiCalls().lastModel = "m1"
  When mem1 xoá key riêng rồi gửi tin chat
  Then 409 { error: "ai_unavailable", reason: "shared_key_off" }; số lần gọi AI không tăng

Scenario: AC-4 Bật lại thì lượt kế tiếp dùng key chung, không cần khởi động lại
  Given như AC-2 (mem1 đang ở trang chat thấy Notice shared_key_off)
  When admin bật lại worklog và mem1 tải lại trang chat
  Then không có worklog-chat-ai-notice; mem1 gửi tin → 200, worklogAiCalls().lastModel = "app-m"
  When admin tắt worklog trong lúc mem1 vẫn mở trang (không tải lại) và mem1 gửi tin
  Then 409 { error: "ai_unavailable", reason: "shared_key_off" } và Notice shared_key_off hiện; ô chat giữ chữ đã gõ

Scenario: AC-5 Thứ tự lý do khi tính năng bị tắt
  Given admin đã tắt worklog, mem1 chưa có key riêng
  When key app chưa lưu (base URL đã đặt)
  Then POST …/chat/messages trả 409 reason "shared_key_off" (không phải key_not_set)
  When base URL cũng chưa đặt
  Then vẫn "shared_key_off" (lý do key trước base URL)
  Given mem1 có key riêng "Cần nhập lại" (khoá chủ mất, admin lưu lại base URL và key app)
  Then reason "key_needs_reentry" (key riêng thắng phạm vi)

Scenario: AC-6 Trang Key AI cho biết tính năng không dùng key chung
  Given key chung sẵn, mem1 chưa có key riêng
  When admin tắt worklog và mem1 mở /account/ai-key
  Then account-ai-key-in-use có data-source="app" và dòng account-ai-key-in-use-excluded nêu nhãn Worklog Assistant theo mục UI
  And GET /api/account/ai-key/in-use trả đúng { source: "app", excludedFeatures: ["worklog"] }
  When admin bật lại worklog và mem1 quay lại tab (focus)
  Then không còn account-ai-key-in-use-excluded; GET …/in-use trả đúng { source: "app" }
  Given mem1 lưu key riêng, worklog đang tắt
  Then GET …/in-use trả đúng { source: "user" } (không có excludedFeatures)

Scenario: AC-7 Hợp đồng HTTP của phạm vi key chung
  Then GET và PUT /api/admin/ai-settings/shared-key-scope không phiên → 401; phiên mem1 → 403
  And PUT với thân {}, { feature: "worklog" }, { feature: "worklog", shared: "no" }, { feature: "worklog", shared: false, extra: 1 } → 400 { error: "invalid_input" }
  And PUT { feature: "translate-all", shared: false } → 400 { error: "unknown_feature" }; phạm vi không đổi
  And PUT cùng giá trị hai lần → 200 cả hai, body như nhau
  And GET /api/admin/ai-settings vẫn trả đúng dạng 068 (không trường phạm vi)
  And hai route nằm trong bảng route: tool "admin", access "read" / "write"

Scenario: AC-8 Luật key chung có phạm vi (hàm thuần)
  Then sharedKeyChoice cho đủ 18 tổ hợp (key riêng × key app ∈ not_set | set | needs_reentry; tính năng bật | tắt) đúng bảng D-2
  And với tính năng bật, kết quả trùng luật 114 ở cả 9 cặp
  And lý do key (kể cả shared_key_off) thắng lý do base URL

Scenario: AC-9 Use case và port
  Given danh mục ["worklog"], base URL + key app đã lưu, user 7 có key riêng, user 8 chưa có
  Then mặc định (không khoá setting) resolveForUser(8, "worklog") = key app, keySource "app"
  When SetSharedKeyScope.set("worklog", false, 1)
  Then setting "ai.sharedKeyOff.worklog" = "off"; một dòng [ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=off
  And resolveForUser(8, "worklog") = { ok: false, reason: "shared_key_off" } và key app không được mở (repo không đọc key app)
  And resolveForUser(7, "worklog") = key riêng, keySource "user"
  And GetAiKeyInUse.read(8) = { source: "app", excludedFeatures: ["worklog"] }; read(7) = { source: "user" }
  When set("worklog", true, 1)
  Then khoá setting bị xoá; resolveForUser(8, "worklog") lại là key app
  And set("x", false, 1) → unknown_feature, không ghi setting; resolveForUser(8, "x") ném lỗi lập trình
  And khoá mồ côi "ai.sharedKeyOff.old" (ngoài danh mục) bị bỏ qua ở GetSharedKeyScope và GetAiKeyInUse
  And resolve("app"), CheckAiConnection, SelectAiProvider, DeleteAppAiKey, GetAiSettings cho kết quả như trước 115

Scenario: AC-10 Adapter của worklog truyền tính năng; lý do mới đi qua tool
  Then draftAssistantAiOf.status và draft, instructionReviewAiOf.review gọi resolveForUser với "worklog"
  And lý do shared_key_off → status "shared_key_off"; draft/review → { ok: false, reason: "shared_key_off" } không keySource, provider không được gọi
  And SendChatMessage và ReviewInstruction đổi shared_key_off thành ai_unavailable (không ai_failed), không đọc Jira
  And dòng [worklog-ai] TURN / REVIEW của lượt này có mã shared_key_off, không có "key="
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/115-shared-key-scope.spec.ts` |
| AC-2 | e2e | e2e ở trên |
| AC-3 | e2e | e2e ở trên |
| AC-4 | e2e | e2e ở trên |
| AC-5 | e2e (`page.request`) + unit (AC-8) | e2e ở trên |
| AC-6 | e2e (UI + `page.request`) | e2e ở trên |
| AC-7 | integration HTTP + bảng route (+ e2e `page.request` phần 401/403/400) | `apps/app/src/server/ai/ai-settings-api.test.ts`; `apps/app/src/server/api-route.test.ts`; e2e ở trên |
| AC-8 | unit | `apps/app/src/contexts/ai-secrets/domain/ai-key.test.ts` |
| AC-9 | unit | `apps/app/src/contexts/ai-secrets/application/ai-secrets.test.ts` (+ test mới cho `GetSharedKeyScope`/`SetSharedKeyScope` cạnh file) |
| AC-10 | unit + luật kiến trúc | `apps/app/src/composition-root.draft-ai.wiring.test.ts`; test của `send-chat-message.ts`, `review-instruction.ts`; `apps/app/src/architecture.test.ts` (L17, nếu mẫu đổi) |

### Re-lock e2e đã khoá
**Không có.** 115 không nằm trong bảng mục 9 của epic, và đúng là không cần: mặc định "mọi tính năng" (không khoá setting) giữ nguyên mọi kết quả đã khoá. Đã đối chiếu: `e2e/specs/114-shared-app-key.spec.ts` (`expectInUseApi` `toEqual` dòng 219, dùng ở AC-5 và AC-8: trường `excludedFeatures` chỉ có khi có tính năng tắt; `ai-key-shared-note` và thứ tự trước `ai-key-delete-blocked`), `067-ai-secret-store.spec.ts` dòng 51, 192 và `073-member-ai-key.spec.ts` dòng 779 (`toEqual` cả body `GET /api/admin/ai-settings`: không đổi vì phạm vi ở route riêng), `068-ai-settings-page.spec.ts`, `071-ai-provider-switch.spec.ts` dòng 214–215 (thứ tự khối: mục UI cấm chen vào), `095`/`098` (thân Notice `key_not_set` không đổi; e2e không đặt phạm vi). Nếu GATE chọn phương án khác ở Câu hỏi 5 (đưa phạm vi vào `source`/`reason` của `in-use`) hoặc Câu hỏi 6 (thêm trường vào `GET /api/admin/ai-settings`) thì phát sinh re-lock: Câu hỏi 5 → `e2e/specs/114-shared-app-key.spec.ts` dòng 219 (helper `expectInUseApi`, kéo theo AC-5, AC-8); Câu hỏi 6 → `e2e/specs/067-ai-secret-store.spec.ts` dòng 51, 192 và `e2e/specs/073-member-ai-key.spec.ts` dòng 779 (`toEqual` cả body `GET /api/admin/ai-settings`). Cả hai **ngoài mục 9 của epic**, cần user duyệt riêng.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft 115): **Danh mục tính năng key chung** (`SHARED_KEY_FEATURES`, `SharedKeyFeatureId`), **Phạm vi key chung** (`GetSharedKeyScope`, `SetSharedKeyScope`, setting `ai.sharedKeyOff.<mã>`, HTTP `…/shared-key-scope`), lý do **`shared_key_off`**. Sửa dòng "Luật key chung", "Key đang dùng", "Giải credential theo người dùng" (tham số tính năng).
- Aggregate / invariant / event: không aggregate, bảng, migration, event. Invariant thêm (đã ghi draft ở `docs/domain/bounded-contexts/ai-secrets.md`): key của app chỉ thay cho key cá nhân khi tính năng đang gọi nằm trong phạm vi key chung; phạm vi chỉ thu hẹp, không bao giờ làm key cá nhân `set` bị chặn; tham số tính năng không chọn được chủ key.
- Port đổi: `UserAiCredentialSource.resolveForUser(userId, feature)`; tập lý do thêm `shared_key_off` (chỉ kết quả theo người dùng). Port của worklog: `AiCredentialReason`, `InstructionReviewCredentialReason` thêm `shared_key_off`. `AiCredentialSource`, `AiProvider`, `SettingStore` không đổi.
- Use case mới: `GetSharedKeyScope`, `SetSharedKeyScope`. Route mới: `GET|PUT /api/admin/ai-settings/shared-key-scope`.
- Context map: dòng Kho bí mật AI (đã sửa draft).
- ADR: **Bổ sung 115 (Proposed) ở ADR-0052** (phạm vi theo tính năng là phần "Để mở" của ADR A; không viết ADR mới).

## UI (nếu có)
Canvas: https://claude.ai/artifact/8nwkXG9WvrBzXX2LhcPocf (artboard Main, ScopeStates, ScopeNarrowDark, WorklogNotice, KeyAIExcluded).

### UI-1. Cài đặt AI: khối "Phạm vi key chung" (`ai-shared-scope-block`)
- Vị trí: sau khối Key của app, trước Kiểm thử kết nối. Thứ tự đã khoá ở e2e 071 giữ nguyên; `ai-key-shared-note` vẫn trước `ai-key-delete-blocked`.
- Thẻ có viền như `AiSettingsBlock`: `h2`, hai câu dẫn (`muted t-meta`), `fieldset` (`legend` sr-only, `aria-describedby` trỏ hai câu dẫn và câu lỗi). Mỗi tính năng một hàng `label` dáng lựa chọn của `ProviderBlock`; hàng bật viền `--ai`, nền `--ai-soft`.
- Công tắc: `<input type="checkbox" role="switch">` rộng 36px; rãnh tắt `--surface-2` viền `--border-strong`, rãnh bật `--ai`, núm `--on-ai`. Primitive để trong feature `admin/ai-settings` (một nơi dùng).
  - `data-testid="ai-shared-scope-<mã>"`; `data-shared="on|off"` = giá trị **server đã lưu**; `checked` = giá trị đang hiện (khi đang lưu đã là giá trị mới). E2e chờ `data-shared` để biết đã lưu xong.
  - Bên phải mỗi hàng nhãn chữ `aria-hidden`: "Dùng key chung" (tone ok) / "Không dùng key chung" (neutral). Hàng có `data-on="true|false"` theo `checked` (chỉ để tạo kiểu).
- Lưu ngay khi đổi (như radio provider 071). Đang lưu: input `disabled`, `fieldset aria-busy="true"`, dòng `role="status"`. Lỗi: công tắc về giá trị cũ, câu lỗi `role="alert"` `ai-shared-scope-error` (có `data-error` = `failed`|`unknown_feature`, `data-feature`) giữ tới lần đổi kế tiếp.
- Query riêng: đang tải `ai-shared-scope-loading`, lỗi tải Notice error `ai-shared-scope-load-error` với nút `ai-shared-scope-retry`; chỉ trong khối này, các khối khác vẫn hiện. Không có state rỗng (danh mục là hằng, luôn có mục).
- Key app chưa dùng được (chưa lưu hoặc cần nhập lại): dòng `ai-shared-scope-no-app-key` (chữ `--status-warning`).
- Copy:
  - Tiêu đề: "Phạm vi key chung"
  - Câu dẫn 1: "Chọn tính năng AI nào được dùng key chung của app cho người dùng chưa lưu key AI riêng. Đổi là lưu ngay, áp cho lần gọi AI kế tiếp."
  - Câu dẫn 2: "Tắt một tính năng thì người dùng chưa có key riêng (kể cả admin) không dùng được tính năng đó bằng key chung và được hướng dẫn tới trang Key AI. Người đã có key riêng không bị ảnh hưởng. Job dịch issue của app không thuộc phạm vi này."
  - Nhãn `worklog`: "Worklog Assistant"; mô tả: "Soạn log bằng chat, câu hỏi của AI, học từ lần sửa, Cải thiện instruction." Mã chưa có nhãn ở web: tên là chính mã (mono), không mô tả.
  - Nhãn trạng thái: "Dùng key chung" / "Không dùng key chung"
  - Đang lưu: "Đang lưu phạm vi key chung…"
  - Lỗi lưu (mạng, `invalid_input`, khác): "Không lưu được thay đổi cho {nhãn}, hãy thử lại."
  - Lỗi lưu `unknown_feature`: "App không còn tính năng {nhãn} trong danh mục. Tải lại trang."
  - Đang tải: "Đang tải phạm vi key chung…"
  - Lỗi tải: tiêu đề "Không tải được phạm vi key chung", thân "Các khối khác của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại.", nút "Thử lại"
  - Key app chưa dùng được: "Key của app chưa dùng được (chưa lưu hoặc cần nhập lại) nên hiện chưa ai dùng key chung. Phạm vi đã chọn vẫn được giữ."

### UI-2. Notice `shared_key_off` (chat worklog, Cải thiện instruction)
- Notice `warning`, `role="note"`, link tới `/account/ai-key` (chuỗi `aiKeyLink`/`keyLink` sẵn có "Mở trang Key AI").
- Chat: `worklog-chat-ai-notice` `data-reason="shared_key_off"`, link `worklog-chat-ai-key-link`; ô chat vô hiệu nhưng giữ chữ đã gõ. Cải thiện instruction: `worklog-rules-review-ai-notice` `data-reason="shared_key_off"`, link `worklog-rules-review-ai-key-link` (câu `dirtyWarning` sẵn có hiện khi form chưa lưu). `aiNoticeView` tính `keyLink = true`; thêm `shared_key_off` vào `REVIEW_NOTICE_REASONS` và kiểu lý do của chat.
- Copy:
  - Tiêu đề (cả hai): "Key chung không dùng cho Worklog Assistant"
  - Thân chat: "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin."
  - Thân Cải thiện instruction: "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin."

### UI-3. Trang Key AI: tính năng không dùng key chung
- `<p data-testid="account-ai-key-in-use-excluded">` là đoạn thứ hai bên trong Notice `account-ai-key-in-use` (giữ `role="status"`, `data-source="app"`). Chỉ hiện khi `source = "app"` và có `excludedFeatures`; không có thì phần tử đúng như 114.
- Copy: một tính năng "Key chung không dùng cho Worklog Assistant: admin đã tắt. Muốn dùng tính năng này, lưu key riêng bên dưới."; nhiều tính năng (nhãn nối ", "): "Key chung không dùng cho {A}, {B}: admin đã tắt. Muốn dùng các tính năng này, lưu key riêng bên dưới."
- Bảng nhãn theo mã (`worklog` → "Worklog Assistant"; 116 thêm `member-translate`) ở `app/ai-connection/`, dùng chung UI-1 và UI-3; mã lạ hiện chính mã.

## Ngoài phạm vi
- Phạm vi theo người hoặc nhóm người; trần chi phí/số lần gọi; app đếm chi phí (chỉ budget LiteLLM, epic QĐ 1).
- Mục "dịch do member yêu cầu" trong danh mục và cách job dịch dùng phạm vi (116); prompt-coach (chưa có code).
- Admin xem key đang dùng của từng member.
- Lọc `excludedFeatures` theo tool người dùng được cấp (Câu hỏi 7).
- Hiện phạm vi trong `/status`, `pnpm -s ai-check`, dòng `[ai-secrets] STATE`.
- Đẩy thay đổi phạm vi tới trang đang mở của member (trang tải lại khi focus như 114; lượt gửi kế tiếp nhận lý do mới).

## Câu hỏi mở
(Orchestrator duyệt theo mặc định; mỗi câu một mặc định + lý do. **Không câu nào đổi quyết định sản phẩm đã chốt ở epic**: mọi mặc định đều giữ QĐ 1 "phạm vi mặc định mọi tính năng, admin thu hẹp theo tính năng, chi phí chỉ bằng budget LiteLLM" và mục 6 M2 "tính năng tắt + không key riêng → Notice + nút tới trang Key AI". Câu 2 có hệ quả cho 116, ghi để orchestrator biết, không đổi quyết định.)
- [ ] 1. **Danh mục ở đâu, worklog một hay nhiều tính năng** (epic mục 12 câu 3): **mặc định danh mục do nền tảng khai ở `server/` (như `GRANTABLE_TOOLS`), truyền vào Kho bí mật AI như dữ liệu; worklog là một tính năng `worklog`**. Lý do: mặc định của epic; Kho bí mật AI không import tool; 116 chỉ thêm một mục.
- [ ] 2. **Lưu danh sách tắt hay danh sách bật:** **mặc định danh sách tắt** (mỗi tính năng một khoá `ai.sharedKeyOff.<mã>`). Lý do: giữ "mặc định mọi tính năng" của epic cho cả tính năng thêm sau; không có ca JSON hỏng; hai admin đổi hai tính năng không ghi đè nhau. Hệ quả: tính năng mới (116) bật sẵn kể cả khi admin đã tắt worklog → ghi vào ghi chú triển khai 116.
- [ ] 3. **Lưu ngay khi bật/tắt hay có nút Lưu:** **mặc định lưu ngay** (như radio provider 071). Lý do: một lựa chọn độc lập mỗi dòng, cùng mẫu tương tác đã có trên trang.
- [ ] 4. **Lý do khi tính năng bị tắt:** **mặc định mã mới `shared_key_off`** + Notice riêng (vẫn có nút tới trang Key AI, đúng quy ước 073 D-10). Lý do: câu `key_not_set` ("app chưa có key chung dùng được") sai khi app có key chung và mâu thuẫn trang Key AI. Phương án cắt: dùng lại `key_not_set` (không chạm worklog, không Notice mới).
- [ ] 5. **"Key đang dùng" có xét phạm vi không:** **mặc định không đổi `source`/`reason`; thêm `excludedFeatures` chỉ khi `source = "app"` và có tính năng tắt**. Lý do: body của `GET /api/account/ai-key/in-use` bị e2e 114 khoá bằng `toEqual`; trường chỉ có khi cần nên mặc định không đổi gì; người dùng vẫn biết tính năng nào không dùng key chung.
- [ ] 6. **Phạm vi trả ở route riêng hay trong `GET /api/admin/ai-settings`:** **mặc định route riêng `…/shared-key-scope`**. Lý do: như 071 (`…/provider`), giữ body 068 đã khoá.
- [ ] 7. **Lọc `excludedFeatures` theo tool người dùng được cấp:** **mặc định không lọc** ở 115. Lý do: Kho bí mật AI không đọc quyền (không import Identity); chỉ một tính năng; câu thừa với member không có worklog là vô hại. Làm sau nếu danh mục dài ra.
- [ ] 8. **Tắt tính năng có áp cho admin (khi admin chưa lưu key riêng) không:** **mặc định có**. Lý do: luật 114 coi admin là người dùng; admin tự bật lại được; không thêm ngoại lệ.
- [ ] 9. **Tính năng bị tắt khi key riêng `needs_reentry`:** **mặc định `key_needs_reentry`** (key riêng thắng phạm vi). Lý do: người dùng có key riêng không bao giờ bị phạm vi chặn; lối ra là nhập lại key (như 114).
- [ ] 10. **Tắt khi key app chưa lưu:** **mặc định cho phép và lý do là `shared_key_off`** (không `key_not_set`). Lý do: phạm vi là setting độc lập; với tính năng đang tắt, lối ra duy nhất của người dùng là lưu key riêng, nói thẳng điều đó.

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit.)
1. **Domain ai-secrets:** `sharedKeyChoice` thêm tham số phạm vi, `UserCredentialUnavailable`, kiểu `SharedKeyFeatureId`; `aiKeyInUseOf` giữ nghĩa theo key. Test: AC-8 (sửa test 114 theo chữ ký mới, kết quả với tính năng bật không đổi).
2. **Application ai-secrets:** danh mục trong `AiSecretsDeps`; đọc/ghi phạm vi qua `SettingStore`; `GetSharedKeyScope`, `SetSharedKeyScope` (+ dòng `SHARED_SCOPE_SET`); `resolveForUser(userId, feature)`; `GetAiKeyInUse` thêm `excludedFeatures`. Test: AC-9.
3. **Danh mục + composition root + worklog:** `SHARED_KEY_FEATURES` ở `server/`; truyền vào Kho bí mật AI; `callWithUserAiKey` nhận tính năng, hai adapter truyền `"worklog"`; `shared_key_off` vào hai tập lý do của worklog + hai `CREDENTIAL_REASONS`; L17 nếu cần. Test: AC-10. Sau bước này phần server của e2e AC-2..AC-5 xanh.
4. **HTTP:** `GET|PUT /api/admin/ai-settings/shared-key-scope` trong `registerAiSettingsApi`; `in-use` mang trường mới; bảng `api-route.test.ts`. Test: AC-7.
5. **Web (theo mục UI sau design):** khối phạm vi trên Cài đặt AI (query + mutation riêng, nhãn theo mã, mã lạ hiện mã); dòng `account-ai-key-in-use-excluded`; Notice `shared_key_off` ở `chat-copy.ts`/`chat-logic.ts` và `rules-copy.ts`/logic rules + kiểu `api.ts`. Test logic/copy web; e2e AC-1, AC-2, AC-6 xanh.
6. **Docs:** `docs/domain/bounded-contexts/ai-secrets.md`, `ubiquitous-language.md`, `context-map.md` (bỏ "draft 115"); ADR-0052 Bổ sung 115 → Accepted + ghi nhận; ADR-0046 thêm dòng "Bổ sung 115" trỏ ADR-0052; `docs/operations/README.md` (dòng log `SHARED_SCOPE_SET`, mã `shared_key_off` ở `[worklog-ai]`, Cài đặt AI có phạm vi key chung); `docs/product/tools/worklog-assistant/README.md` (Notice `shared_key_off`); `apps/app/src/CLAUDE.md` (route mới, danh mục); `apps/app/web/CLAUDE.md` (quy ước 073 D-10 thêm `shared_key_off`). Ghi chú cho 116: thêm mục `member-translate` vào danh mục + nhãn web; tính năng mới bật mặc định.
7. **e2e (bước e2e-writer, trước implement):** viết `e2e/specs/115-shared-key-scope.spec.ts` (dùng lại mẫu `worklogGiven`, `expectInUseApi` của 114 bằng cách chép, không import từ spec khác). Không re-lock file nào.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 10 AC (6 e2e, 1 integration HTTP, 3 unit), Cần UI có; Bổ sung 115 (Proposed) ở ADR-0052; cập nhật draft `ai-secrets.md`, UL, context map; **không re-lock** e2e nào (115 không có trong epic mục 9, và mặc định "mọi tính năng" giữ nguyên kết quả đã khoá) |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ, campaign member-self-serve): chốt 10 câu hỏi theo mặc định analyst (danh mục khai ở `server/`, worklog một tính năng; lưu danh sách tắt, mỗi tính năng một khoá; lưu ngay; lý do mới `shared_key_off`; `excludedFeatures` chỉ khi đang dùng key app; route riêng `shared-key-scope`; không lọc theo tool được cấp; áp cả admin chưa có key riêng; key riêng cần nhập lại thắng phạm vi; tắt được khi app chưa có key). Không re-lock e2e. Spec approved. |
| 2 Design + GATE 2 | 2026-12-16 | designer: canvas https://claude.ai/artifact/8nwkXG9WvrBzXX2LhcPocf. Orchestrator tự duyệt (uỷ quyền): nhận 3 phần thêm ngoài AC (dòng `ai-shared-scope-no-app-key`; nhãn chữ trạng thái `aria-hidden`; câu lỗi `unknown_feature` + lỗi tải có Thử lại); ghi rõ `data-shared` là giá trị đã lưu, `checked` là giá trị đang hiện (e2e chờ `data-shared`). Chưa có ai xem hình render (độ tương phản công tắc theme tối). |
| 3 Khoá hành vi + GATE 3 | 2026-12-16 | e2e-writer: `e2e/specs/115-shared-key-scope.spec.ts` 7 test (AC-1..AC-7; AC-7 phần 401/403/400 qua `page.request`), không thêm harness; AC-5 đặt base URL sau (không có route xoá base URL). Orchestrator tự duyệt, `pnpm e2e:lock` (67 file); kiểm đỏ trên CI PR #39. |
| 4–5 Implement + verify | 2026-12-16 | implementer 2 lượt: domain/worklog/application/HTTP 124d8e4..178d398, web 73c5a74, docs 8c2b45e. Typecheck + 6731 unit xanh; CI 8c2b45e xanh toàn bộ (gồm 7 e2e 115). |
| 6 Review + 7 Đóng | 2026-12-16 | reviewer APPROVE, 3 nit để lại: `aiKeyInUseOf` viết lại luật 114 thay vì gọi `sharedKeyChoice` (giữ giống nhau bằng test so khớp); `SharedKeyFeatureId = string` không thu hẹp kiểu lúc biên dịch; `GetAiKeyInUse` không qua `resolveForUser` (đã ghi ở ADR-0052). Spec done, roadmap ✅, ADR-0052 Bổ sung 115 Accepted. |
