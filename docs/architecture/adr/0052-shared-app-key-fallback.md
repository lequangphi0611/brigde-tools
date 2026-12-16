# ADR-0052: Key chung: key của app dùng thay khi người dùng chưa có key AI riêng (thay invariant 073)

- Trạng thái: Accepted (2026-12-16, implement 114; Bổ sung 115 Accepted 2026-12-16, implement 115)
- Ngày: 2026-12-16
- Liên quan: story 114 (`docs/features/114-shared-app-key/spec.md`); epic `docs/product/epics/member-self-serve.md` (QĐ 1, mục 5, mục 8 "ADR A", mục 12 câu 1); spec 073 (D-5, D-10, invariant "không rơi sang key của app"); ADR-0040 (Kho bí mật AI), ADR-0046 (gọi AI theo key người dùng qua port của tool), ADR-0042 (radio provider của job dịch); story sau dùng lại: 115 (phạm vi theo tính năng), 116 (job dịch do member yêu cầu). **Bổ sung bởi ADR-0054** (116): job dịch do member yêu cầu là người dùng thứ hai của `resolveForUser` (tính năng `member-translate`); lỗi key riêng của người yêu cầu → job `failed` ngay, không rơi sang key app

## Bối cảnh
- 073 chốt: **key cá nhân không bao giờ thay cho key của app và ngược lại**; port `UserAiCredentialSource.resolveForUser` chỉ trả key `user:<id>`; tool thiếu key thì hiện Notice + nút tới `/account/ai-key` (D-10). Worklog (095, 098, 099, 101) gọi AI qua công thức đó (ADR-0046), nên member chưa có virtual key riêng thì không dùng được tool AI nào.
- Công ty đã có key của app (067/068) và đặt budget trên LiteLLM. User chốt (epic QĐ 1): **key chung = key của app**; luật chọn key cho mọi tính năng AI của người dùng là **key riêng trước, thiếu thì key app**; chi phí chỉ kiểm bằng budget LiteLLM, app không đếm hay chặn theo người; admin thu hẹp phạm vi theo tính năng ở 115.
- Câu hỏi còn lại cho kiến trúc: "thiếu key riêng" gồm những trạng thái nào; luật nằm ở đâu để tool không đổi và job dịch (116) dùng lại; người dùng biết đang tiêu key nào ra sao.

## Các lựa chọn
**Khi nào rơi sang key app**
1. Chỉ khi key riêng `not_set`. `needs_reentry` (mất/khác khoá chủ) và key bị LiteLLM từ chối lúc gọi thì báo lỗi như 073. Người dùng có key riêng không bao giờ tiêu key app ngoài ý muốn; muốn dùng key chung thì xoá key riêng.
2. Rơi sang key app cả khi `needs_reentry`. Người dùng không bị chặn sau sự cố khoá chủ, nhưng lặng lẽ tiêu key app khi họ tưởng đang tiêu key mình (sau sự cố khoá chủ, base URL cũng cần nhập lại nên thực tế hiếm có lợi).
3. Thử key riêng, LiteLLM trả 401/403/429 thì gọi lại bằng key app. Gấp đôi lần gọi khi lỗi, che lỗi key riêng, chi tiêu chuyển sang app mà không ai thấy; trái "lỗi key tách khỏi lỗi job" (116).

**Luật nằm ở đâu**
- (a) Trong Kho bí mật AI: hàm thuần chọn key theo trạng thái hai key; `resolveForUser` áp luật và trả thêm **nguồn key** (`user` | `app`). Composition root và tool không đổi công thức; job dịch 116 gọi cùng port.
- (b) Ở composition root (adapter của từng tool tự gọi `resolve("app")` khi `resolveForUser` báo `key_not_set`). Luật bị chép ở mỗi adapter; trang Tài khoản không có nguồn sự thật để hiện "đang dùng key nào".
- (c) Chủ key mới `shared` (key chung tách khỏi key của app). Epic đã chốt key chung chính là key của app; thêm chủ key là thêm màn, migration CHECK, không có người dùng.

**Radio provider (071)**
- Không đọc radio: key chung dùng được khi `resolve("app")` ok, dù job dịch đang chạy bằng Claude CLI. Radio là cách **job dịch của app** gọi model (ADR-0042), không phải công tắc chi tiêu cho người dùng.
- Đọc radio: radio = CLI thì không có key chung. Trộn hai ý nghĩa vào một công tắc; admin muốn dịch bằng CLI nhưng cho member dùng worklog thì không làm được.

## Quyết định
1. **Lựa chọn 1 + (a) + không đọc radio.**
2. Domain Kho bí mật AI có hàm thuần chọn key (`sharedKeyChoice`, tên chốt khi implement): key riêng `set` → dùng key riêng; key riêng `needs_reentry` → lý do `key_needs_reentry` (không rơi); key riêng `not_set` → key app `set` thì dùng key app, còn lại (`not_set` hoặc `needs_reentry`) → lý do `key_not_set`. Sau đó base URL của app xét như cũ (`base_url_not_set`, `base_url_needs_reentry`). Thứ tự lý do giữ như `credentialDecision` (key trước, base URL sau).
3. `UserAiCredentialSource.resolveForUser(userId)` áp luật trên; kết quả thành công mang thêm `keySource: "user" | "app"`. Tập lý do thất bại **không đổi** (tool, HTTP và web của worklog giữ nguyên mã). Port vẫn không có tham số nào chọn được chủ `app` hay chủ khác: chỉ luật bên trong quyết định.
4. **Invariant mới (thay invariant 073):** key cá nhân không bao giờ thay cho key của app (job dịch của app, kiểm thử của admin, chọn provider, `ai-check`); key của app chỉ thay cho key cá nhân qua luật key chung, cho tính năng AI của chính người dùng, khi key cá nhân `not_set`. Kiểm thử trên trang Key AI chỉ kiểm key cá nhân (người chưa có key → `key_not_set`, không gọi LiteLLM, 073 AC-10 giữ nguyên). Không API nào trả token, dạng che hay model của key app cho người không phải admin.
5. **Người dùng biết đang dùng key nào:** use case đọc **key đang dùng** của chính người gọi (`source: user | app | none` + lý do khi `none`), cùng hàm thuần với `resolveForUser`, không trả bản rõ; HTTP `GET /api/account/ai-key/in-use` (tool `app`, `read`). Route riêng để `AccountAiKeyView` (body của GET/PUT/DELETE `/api/account/ai-key`) giữ đúng dạng 073.
6. **Lỗi của key chung lúc gọi** (LiteLLM từ chối, không cho gọi model, giới hạn/hết budget) không dẫn người dùng tới trang Key AI: adapter ở composition root đổi `key_rejected`, `access_denied`, `rate_limited` của lần gọi bằng key app thành `failed` ("báo admin"). Lỗi của key riêng giữ mã 073/095.
7. **Log:** dòng `[worklog-ai] TURN` / `REVIEW` nối ` key=user|app` khi lần gọi đã tới provider; không bao giờ in token, model, dạng che.
8. Phạm vi mặc định: **mọi** tính năng AI của người dùng (hôm nay: worklog 095/098/099/101). 115 thêm phạm vi theo tính năng trên Cài đặt AI; 116 dùng cùng port cho job dịch do member yêu cầu. Job dịch của app (poll, Dịch ngay của admin) không đổi: radio + key app (ADR-0042).

## Hệ quả
- (+) Member không key dùng được worklog ngay; tool không đổi công thức (ADR-0046 vẫn đúng: tool khai port, composition root cài bằng `resolveForUser`).
- (+) Một nguồn sự thật cho "đang dùng key nào" (trang Tài khoản, log, 116 ghi nguồn key lên job).
- (−) Chi tiêu của mọi người không key dồn vào key app; app không đếm, không chặn (đã chấp nhận ở epic mục 10). Admin xoá key app hay khoá chủ mất là mọi người không key mất tool AI cùng lúc; Cài đặt AI phải nói rõ điều này.
- (−) Lỗi key chung lúc gọi chỉ hiện "báo admin" cho người dùng; admin chẩn đoán bằng `pnpm -s ai-check` (kiểm key app) và log `key=app`.
- (−) Người có key riêng `needs_reentry` bị chặn dù app có key chung; lối ra là nhập lại hoặc xoá key riêng (trang Key AI nói rõ).
- Không migration, không bảng, không event. Unit test 073 AC-14 (`resolveForUser(8)` → `key_not_set` dù key app đã lưu) đổi kỳ vọng theo ADR này; e2e 073 không đổi.

## Để mở
- ~~Phạm vi theo tính năng và danh mục tính năng (115).~~ Đã chốt ở Bổ sung 115.
- ~~Nguồn key trên job dịch, lỗi key tách khỏi lỗi job, hành vi khi radio = CLI (116, ADR C của epic).~~ Đã chốt ở ADR-0054 (Accepted, implement 116).
- Cách LiteLLM báo hết budget (429 hay 400) với virtual key của app: Cần kiểm chứng trên LiteLLM thật (bảng kiểm tay của 114); mã khác 429 hiện rơi vào `failed` như lỗi khác.

## Ghi nhận khi triển khai (114)
- Domain `contexts/ai-secrets/domain/secret-state.ts`: `sharedKeyChoice(user, app)` giữ tên đề xuất; thêm `aiKeyInUseOf(baseUrl, user, app)` → `AiKeyInUse` (luật key chung rồi base URL, lý do key trước). Một hàm cho cả `resolveForUser` lẫn `GetAiKeyInUse`. Kiểu `AiKeySource = "user" | "app"`, `AiKeyInUse = { source: AiKeySource } | { source: "none", reason }`.
- Port: kết quả của `resolveForUser` có tên riêng `ResolveUserCredentialResult` (`AiCredentialSource.resolve` giữ kiểu cũ). Lớp `ResolveUserAiCredential` nhận thẳng `AiSecretsDeps` (không bọc `ResolveAiCredential` nữa) vì phải đọc ba trạng thái; key của app chỉ được đọc/mở khi key cá nhân `not_set`. `GetAiKeyInUse` nhận `UserAiCredentialSource` và tính bằng chính `resolveForUser`.
- Composition root: hàm chung đổi tên `callWithPersonalKey` → `callWithUserAiKey`; tập lỗi đổi thành `failed` khi `keySource = app` là `key_rejected`, `access_denied`, `rate_limited`.
- `AiKeySource` khai **riêng** ở hai port của worklog-assistant (`draft-assistant-ai.port.ts` của Worklog, `instruction-review-ai.port.ts` của Logging Rules), cùng dạng `"user" | "app"`, vì luật L17 (`apps/app/src/architecture.test.ts`) cấm tool import `contexts/ai-secrets`; composition root gán kiểu của Kho bí mật AI vào hai kiểu đó (TypeScript kiểm theo cấu trúc).
- Phạm vi `key=` (quyết định 7): dòng `[worklog-ai] TURN` / `REVIEW` có ` key=user|app` khi lần gọi đã tới provider, kể cả khi lượt hỏng sau đó (`bad_output`, `too_many_entries`, `batch_in_progress`, `aborted` khi đang đọc Jira, `failed=error`); không có khi thiếu key / base URL, `drafts_too_large` hay lỗi trước lần gọi.
- Web: phần tử `account-ai-key-in-use` trên `/account/ai-key` (query riêng `GET /api/account/ai-key/in-use`, tải lại khi focus và sau Lưu/Xoá key); thân Notice `key_not_set` của chat và Cải thiện instruction đổi; câu key chung `ai-key-shared-note` và câu thêm trong hộp xoá key của app ở Cài đặt AI.

## Bổ sung 115 (Accepted, 2026-12-16, implement 115; spec `docs/features/115-shared-key-scope/spec.md`)
Trả lời mục "Để mở" thứ nhất (phạm vi theo tính năng, danh mục tính năng).

**Các lựa chọn đã cân nhắc**
- Lưu phạm vi: (a) **danh sách tắt**, mỗi tính năng một khoá `SettingStore` `ai.sharedKeyOff.<mã>` = `"off"`; (b) danh sách bật (một mảng JSON). (b) làm tính năng thêm sau (116) tắt sẵn, trái "mặc định mọi tính năng" của epic; mảng JSON có ca hỏng và hai admin đổi hai mục ghi đè nhau.
- Lý do khi tính năng tắt: (a) **mã mới `shared_key_off`** chỉ cho kết quả theo người dùng; (b) dùng lại `key_not_set`. (b) không chạm tool nhưng câu Notice "app chưa có key chung dùng được" sai khi app có key chung, và mâu thuẫn trang Key AI.
- Chỗ áp phạm vi: (a) **trong luật key chung của Kho bí mật AI**, `resolveForUser(userId, feature)`; (b) ở adapter từng tool trong composition root. (b) chép luật, trang Key AI mất nguồn sự thật.

**Quyết định**
1. Danh mục tính năng do nền tảng khai ở `server/` (như `GRANTABLE_TOOLS`, ADR-0031), truyền vào Kho bí mật AI như dữ liệu; hôm nay một mục `worklog`; 116 thêm đúng một mục.
2. Lưu danh sách tắt (lựa chọn a). Hệ quả biết trước: tính năng thêm sau bật sẵn kể cả khi admin đã tắt tính năng khác.
3. Luật key chung thêm một nhánh: key cá nhân `not_set` + tính năng tắt → `shared_key_off` (key của app không được mở), trước mọi xét key app và base URL; key cá nhân `set` / `needs_reentry` không bị phạm vi ảnh hưởng. Quyết định 3 gốc ("tập lý do thất bại không đổi") **được nới**: kết quả theo người dùng (`UserCredentialUnavailable`) có thêm `shared_key_off`; `CredentialUnavailable` của `resolve(owner)` không đổi.
4. `resolveForUser` bắt buộc nhận mã tính năng; tham số chỉ thu hẹp, không chọn được chủ key (invariant 073/114 giữ nguyên ý).
5. "Key đang dùng" (quyết định 5 gốc) giữ nghĩa theo key; thêm `excludedFeatures` chỉ khi `source = app` và có tính năng tắt, để body 114 giữ nguyên khi không thu hẹp.
6. HTTP phạm vi ở route riêng `GET|PUT /api/admin/ai-settings/shared-key-scope` (như `…/provider` của 071).

**Ghi nhận khi triển khai (115)**
- Danh mục: `SHARED_KEY_FEATURES` (`["worklog"]`, hằng `WORKLOG_AI_FEATURE`) ở `apps/app/src/server/tool-catalog.ts`, cạnh `GRANTABLE_TOOLS`. Danh mục không đi qua `AiSecretsDeps` như spec bước 2 đề xuất mà qua lớp **`SharedKeyScopeSetting`** (`contexts/ai-secrets/application/shared-key-scope.ts`, nhận `SettingStore` + danh mục): một đối tượng do composition root dựng một lần, dùng chung cho `ResolveUserAiCredential`, `GetAiKeyInUse`, `GetSharedKeyScope`, `SetSharedKeyScope`. Danh mục được kiểm khi dựng (mã sai dạng `^[a-z][a-z0-9-]{0,62}$` hoặc trùng → ném), để mã an toàn làm đuôi khoá setting và đi vào dòng log.
- Domain: `sharedKeyChoice(user, app, sharedForFeature)` (chữ ký mới, tên giữ); thêm `userAiKeyDecision(baseUrl, user, app, sharedForFeature)` → `UserAiKeyDecision` (luật có phạm vi rồi base URL; lý do key, kể cả `shared_key_off`, thắng lý do base URL) cho `resolveForUser`. `aiKeyInUseOf` giữ nghĩa theo key (không xét phạm vi).
- `GetAiKeyInUse` không tính bằng `resolveForUser` nữa (ghi nhận 114): nhận `AiSecretsDeps` + `SharedKeyScopeSetting` (`new GetAiKeyInUse(deps, scope)`), tự đọc kho (key cá nhân, key của app chỉ khi key cá nhân `not_set`, base URL) qua `aiKeyInUseOf`, rồi thêm `excludedFeatures` khi nguồn là key của app. Lý do: `resolveForUser` giờ đòi một tính năng, còn "key đang dùng" theo key, không theo tính năng.
- `resolveForUser(userId, feature)` đọc phạm vi trước mọi lần đọc kho (mã ngoài danh mục → ném trước khi đọc gì); key của app chỉ được mở khi key cá nhân `not_set` **và** tính năng trong phạm vi.
- `SetSharedKeyScope.set` ghi và log mỗi lần gọi hợp lệ, kể cả khi đặt lại giá trị đang có (như `SelectAiProvider`); mã ngoài danh mục → `unknown_feature`, không ghi, không log.
- HTTP: `PUT …/shared-key-scope` có trần thân 1024 byte (`SHARED_KEY_SCOPE_MAX_BODY_BYTES`, thân đúng `{ feature, shared }` chỉ vài chục byte). PUT 2xx phát `admin.aiSettings` như mọi route ghi của tool `admin`.
- Web: khối `ai-shared-scope-block` trên Cài đặt AI (query con `["admin","ai-settings","shared-key-scope"]`, đổi là `PUT`, xong tải lại tiền tố `["admin","ai-settings"]`); bảng nhãn theo mã ở `apps/app/web/src/app/ai-connection/shared-key-features.ts` (dùng chung khối phạm vi và đoạn `account-ai-key-in-use-excluded` của trang Key AI; mã chưa có nhãn hiện chính mã); Notice `shared_key_off` ở chat và Cải thiện instruction có link tới `/account/ai-key`.
- Thứ tự commit: domain (luật có phạm vi, `shared_key_off`) → worklog-assistant (lý do đi qua hai port và hai tập `CREDENTIAL_REASONS`) → application + danh mục + composition root → HTTP → web → docs. Worklog đi trước application vì kiểu lý do của port tool phải nhận `shared_key_off` trước khi composition root truyền nó qua.
- Cho 116: thêm đúng một mục (đề xuất `member-translate`) vào `SHARED_KEY_FEATURES` và một nhãn ở `shared-key-features.ts` (web), truyền mã ở adapter của job. Vì lưu danh sách tắt, tính năng mới **bật** mặc định kể cả khi admin đã tắt `worklog`.

**Hệ quả đã thực hiện (116, ADR-0054)**
- Danh mục `SHARED_KEY_FEATURES = ["worklog", "member-translate"]` (hằng `MEMBER_TRANSLATE_AI_FEATURE`), bật mặc định; nhãn web "Issue Translator (Dịch ngay của thành viên)" ở `shared-key-features.ts`. Bộ chọn engine của job có luật key `requester` và kiểm key lúc Dịch ngay của member (`JobKeyCheck`) gọi `resolveForUser(userId, "member-translate")`; luật key chung và tập lý do không đổi. Quyết định 8 giữ: Dịch ngay của admin và job tự dịch dùng radio + key của app.
