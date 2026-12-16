# Bounded Context: Kho bí mật AI (067)

Vị trí: `contexts/ai-secrets/{domain,application,infrastructure}` dưới `apps/app/src` (context **nền tảng**, ADR-0028). HTTP: `server/ai/ai-settings-api.ts` (admin, key của app), `server/ai/account-ai-key-api.ts` (073, key cá nhân). Quyết định: ADR-0040 (Accepted). Spec: `docs/features/067-ai-secret-store/spec.md`. Epic: `docs/product/epics/claude-sdk-migration.md`.

Mục đích: giữ bí mật cần để gọi model qua LiteLLM (virtual key, base URL của app) cùng model và kiểu header của từng key; mã hoá khi lưu, chỉ trả dạng che ra ngoài, giao bản rõ cho composition root dựng provider theo từng lần gọi. AI core (`@app/ai-core`) không lưu gì; kho này là phía app. (071, ADR-0042 Proposed) Giữ thêm **provider AI của app** (setting không bí mật, radio "Claude CLI" / "API (LiteLLM)" của trang Cài đặt AI).

Phụ thuộc: không import `tools/`, không import Identity & Access (chủ key là ID `user:<id>`), không import `@app/ai-core`. (068) Ngoại lệ hẹp (luật L13 ở `apps/app/src/architecture.test.ts`): chỉ file của `infrastructure/` được import **entry phụ** `@app/ai-core/anthropic-api` (adapter của port `AiGatewayModels`, dùng client có rào của 064); không file nào import entry chính `@app/ai-core` hay `@anthropic-ai/sdk`.

## Model
- `StoredAiKey` (aggregate, bảng `ai_key`, một hàng mỗi chủ key): `{ owner: AiKeyOwner, sealedToken: SealedSecret, tokenHint, model, authHeader: AiAuthHeader, createdAt, updatedAt, updatedBy }`.
  - `AiKeyOwner`: `"app"` (key của app, admin quản lý, 067) | `"user:<id>"` (key member, 073).
  - `model`: chuỗi mờ (`parseAiKeyModel`), có thể là alias, không cần `claude-*`.
  - `authHeader`: `bearer` (mặc định) | `x-api-key`.
  - `tokenHint`: dạng che của token (`maskAiToken`), lưu rõ.
- `AiBaseUrl` (VO, `parseAiBaseUrl`): https, URL tuyệt đối, không user:pass, không query/fragment, không kết thúc bằng `/v1`; chuẩn hoá bỏ `/` cuối. Một giá trị của app (bảng `ai_base_url`, một hàng), niêm phong.
- `SecretState`: `not_set` | `set` | `needs_reentry`.
- `ResolvedAiCredential`: `{ token, baseUrl, model, authHeader }` (bản rõ, chỉ trong bộ nhớ của một lần gọi).
- (071) `AiProviderId` = `claude-cli` (mặc định) | `anthropic-api`: provider AI của app, lưu ở `SettingStore` khoá `ai.provider`; vắng hoặc giá trị lạ đọc thành `claude-cli`. `AiProviderView` = `{ provider, api: { available: true } | { available: false, reason } }` (`reason` cùng tập lý do với `resolve` nhưng theo thứ tự base URL trước, key sau, như kiểm thử 068: `apiUnavailableReason`).

## Invariant
- Không cột nào chứa token hay base URL dạng rõ; giá trị niêm phong `v1:<keyId>:<iv>:<ct>:<tag>` (AES-256-GCM, AAD gắn trường + chủ).
- Khoá chủ không bao giờ nằm trong `app.db` hay `backups\`; không bao giờ bị ghi đè; file hỏng được dời đi, không xoá.
- Không mở được (mất/khác/hỏng khoá chủ) → `needs_reentry`, không lỗi app; chỉ nhập lại mới về `set`.
- Không API nào trả token hay base URL dạng rõ: chỉ dạng che + dấu vân; bản rõ chỉ ra qua `AiCredentialSource`.
- Token, base URL, host, dấu vân, đuôi che, model không vào log, `/api/status`, thông báo lỗi, `Error.message`.
- Ghi key của app và base URL chỉ admin (route `write` của tool `admin`); key cá nhân do chính người dùng ghi (073, route `self` của tool `app`).
- (071) Chỉ chọn được `anthropic-api` khi `resolve("app")` ok; chọn `claude-cli` luôn được. Không xoá được key của app khi provider = `anthropic-api` (`provider_in_use`). Kiểm và ghi đồng bộ trong một lượt (chọn provider và xoá key không đan xen). Không dòng log nào chứa model.
- (073) Người dùng chỉ đọc/ghi/xoá/kiểm thử **key cá nhân của chính mình**: chủ key `user:<id>` lấy từ phiên, không từ body (trường thừa → `invalid_input`). ~~Key cá nhân không bao giờ thay cho key của app và ngược lại~~ (thay ở 114, xem dòng dưới) (kiểm thử của người chưa có key → `key_not_set`, không đọc key của app). `provider_in_use` chỉ áp cho key của app. Base URL của app không trả cho người dùng dưới dạng nào (chỉ trạng thái).
- (114, ADR-0052) **Luật key chung** thay invariant 073 "không thay nhau": key cá nhân không bao giờ thay cho key của app (job dịch của app, kiểm thử của admin, chọn provider, `ai-check`); key của app chỉ thay cho key cá nhân qua luật key chung, cho tính năng AI của chính người dùng, khi key cá nhân `not_set` (`needs_reentry` hay key bị từ chối lúc gọi thì báo lỗi, không rơi). Kiểm thử trên trang Key AI chỉ kiểm key cá nhân (073 AC-10 giữ nguyên). Không đọc radio 071. Không API nào trả token, dạng che hay model của key app cho người không phải admin (người dùng chỉ thấy nguồn key `user` / `app` / `none`).
- (073) Port cho tool khác (`UserAiCredentialSource`) không có tham số nào chọn được chủ `app`. (114) Vẫn đúng: chỉ luật key chung bên trong port quyết định rơi sang key app, người gọi không chọn được chủ key.
- (068) Key (đã lưu hoặc token đang gõ) chỉ được gửi tới **base URL đã lưu** (đã qua `parseAiBaseUrl`); không theo chuyển hướng. Kiểm thử kết nối không lưu gì, không đổi trạng thái bí mật. Danh sách model của gateway không vào log.

## Event
Không (067).

## Use case
- `GetAiSettings.read()` → dạng che của base URL và key của app.
- `SaveAiBaseUrl.save(raw, by)` → ok | `invalid_base_url(reason)` | `secret_store_unavailable`.
- `SaveAppAiKey.save({ token?, model, authHeader? }, by)` → ok | `invalid_token` | `invalid_model` | `token_required` | `secret_store_unavailable`.
- `DeleteAppAiKey.delete(by)` (idempotent). (071) → `provider_in_use` khi provider = `anthropic-api`, key giữ nguyên, dòng `KEY_DELETE_REJECTED`.
- (071) `GetAiProvider.read()` → `AiProviderView`. `SelectAiProvider.select(provider, by)` → ok | `provider_unavailable(reason)`; dòng `[ai-secrets] PROVIDER_SET by=… provider=…` / `PROVIDER_REJECTED by=… reason=…`. HTTP `GET|PUT /api/admin/ai-settings/provider` (route riêng: `GET /api/admin/ai-settings` giữ nguyên dạng).
- (073) Lõi `saveKeyFor(deps, owner, input, by)` dùng chung cho `SaveAppAiKey` (hành vi 067 không đổi) và `SaveUserAiKey.save(userId, input)` (cùng thứ tự kiểm `invalid_token` → `invalid_model` → `token_required` → `secret_store_unavailable`; kiểu header: body ?? giá trị đang lưu của chính chủ key đó ?? `bearer`); `DeleteUserAiKey.delete(userId)` → `{ deleted }` (idempotent, không kiểm provider); `GetUserAiKey.read(userId)` → `AccountAiKeyView` = `{ key: not_set | { state: set|needs_reentry, masked, model, authHeader, updatedAt }, appBaseUrl: not_set|set|needs_reentry }`. `CheckAiConnection.check(input, by, { signal?, keyOwner? })` (mặc định `app`: 068/072 không đổi); lớp bọc `CheckUserAiConnection.check(userId, input, { signal? })` luôn đặt `keyOwner = user:<userId>` (HTTP người dùng chỉ thấy lớp bọc). Dòng `CHECK` nối cuối ` key=app|user` (sau `cause`); `KEY_SAVED`/`KEY_DELETED` in `owner=user:<id>` cho key cá nhân. HTTP `server/ai/account-ai-key-api.ts` (route `/api/account/ai-key*`, tool `app`: `read` cho GET, `self` cho PUT/DELETE/POST check; thân đọc có trần 16 KiB qua `maxBodyBytes` của `createApiRouter`; DELETE đòi thân đúng `{}`).
- `ResolveAiCredential` (cài `AiCredentialSource.resolve(owner)`) → `{ ok: true, credential }` | `{ ok: false, reason: key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry }`.
- `ReadAiSecretsState` → trạng thái cho dòng `[ai-secrets] STATE` lúc khởi động.
- (068) `CheckAiConnection` → `AiConnectionCheck`: tiền kiểm base URL rồi nguồn key (`saved` qua `AiCredentialSource`, hoặc `form` = token chưa lưu), gọi `AiGatewayModels.list` (timeout 15 giây), phân loại bằng `aiConnectionResultOf`, gợi ý bằng `gatewayModelSuggestions`, `modelListed` khi `saved`; ghi một dòng `[ai-secrets] CHECK`. (072) `check(input, by: number | "system")`: `system` khi kiểm môi trường của app (adapter `AiProviderProbe` của Operations ở composition root) gọi, dòng ghi `by=system`; kết quả `{ ok: true, check, cause? }` mang `cause` (mã Node an toàn, `other` hoặc `null`) chỉ khi `unreachable`, cho người gọi nội bộ (lệnh `ai-check`); `AiConnectionCheck` và body HTTP 068 không đổi. Dòng `CHECK` khi `unreachable` nối cuối ` cause=<mã|other|none>`.

## Ports
- `MasterKeyStore` (adapter `FileMasterKeyStore(<dataDir>/secrets)`, fake `InMemoryMasterKeyStore`).
- `SecretCipher` (adapter `AesGcmSecretCipher`, dùng cả nhánh thật lẫn fake).
  - (087, ADR-0043) Hai port và bốn adapter trên đã dời xuống kernel (`shared/ports/`, `shared/infrastructure/secrets/`), dùng chung với tool khác (worklog-assistant 089, Jira PAT) qua **một** khoá chủ. Context này chỉ ánh xạ ngữ cảnh của mình: `tokenContext(owner)` / `BASE_URL_CONTEXT` → `{ kind: { namespace: "ai", field: "token" | "base_url" }, subject: <AiKeyOwner> }`, AAD giữ nguyên byte `bt-ai:v1:<field>:<owner>` (khoá bằng fixture sinh từ code 067: `apps/app/src/contexts/ai-secrets/infrastructure/testing/sealed-067.fixture.ts`). Context nhận `SecretCipher` của kernel qua constructor từ composition root (một instance mỗi process). Không đổi hành vi, bảng, API, dòng log.
- `AiSecretRepository` (SQLite, bảng `ai_key`, `ai_base_url`, migration `0019`).
- `AiCredentialSource` (port đọc cho composition root: 068 kiểm thử, 069/071 dựng provider, 073 key member).
- (073) `UserAiCredentialSource.resolveForUser(userId)` (port ở `application/user-ai-credential-source.port.ts`, kết quả `ResolveUserCredentialResult`; cài bằng lớp `ResolveUserAiCredential`, từ 114 nhận thẳng `AiSecretsDeps` (không bọc `ResolveAiCredential` nữa, vì phải đọc ba trạng thái: key cá nhân, key của app, base URL); composition root xuất ra `Deps.userAiCredentials` cho tool sau dùng): key cá nhân của đúng `user:<userId>` (114: hoặc key của app qua luật key chung) + base URL của app; không đọc radio 071. Hàm thuần (domain `ai-key.ts`) `userAiKeyOwner(userId)` (ném nếu không phải số nguyên dương an toàn), `userIdOfViewer(viewer)` (chỉ `user:<số dương>` trong phạm vi số an toàn, còn lại `null`).
  - **Công thức cho tool gọi AI bằng key của người đang dùng** (worklog-assistant 095/101; translator pool 076 có công thức riêng): tool khai port trong context của mình nhận `ViewerId`; composition root cài port đó: `userIdOfViewer` → `resolveForUser` → lý do không dùng được trả về cho tool (tool hiện Notice + nút dẫn người dùng tới trang Key AI `/account/ai-key`, quy ước 073 D-10) hoặc gọi provider `anthropic-api` với credential theo lần gọi (069 D-8). Tool không thấy bản rõ, không import Kho bí mật AI hay `@app/ai-core/anthropic-api` (như luật L14 của Translation).
  - (114, ADR-0052) `resolveForUser` áp **luật key chung**: hàm thuần (domain `secret-state.ts`) `sharedKeyChoice(user, app)` (key riêng `set` → key riêng; `needs_reentry` → `key_needs_reentry`; `not_set` → key app nếu `set`, còn lại `key_not_set`) và `aiKeyInUseOf(baseUrl, user, app)` → `AiKeyInUse` (luật key chung rồi base URL như `credentialDecision`: lý do của key trước). Key của app chỉ được đọc/mở khi key cá nhân `not_set`. Kết quả thành công (`ResolveUserCredentialResult`) thêm `keySource: AiKeySource` (`user | app`); tập lý do thất bại không đổi. Use case `GetAiKeyInUse` (nhận `UserAiCredentialSource`) `.read(userId)` → `{ source: user | app } | { source: none, reason }` tính bằng chính `resolveForUser`, không bản rõ, không log; HTTP `GET /api/account/ai-key/in-use` (tool `app`, `read`). Adapter của tool ở composition root: lỗi gọi bằng key app (`key_rejected`, `access_denied`, `rate_limited`) → `failed` (không dẫn người dùng tới trang Key AI).
  - (095, ADR-0046) Người dùng đầu tiên: port `DraftAssistantAi` của Worklog (worklog-assistant), adapter ở composition root (`resolveForUser` + một `AnthropicApiProvider`, hạn 60 giây, `max_tokens` 4096; fake: `FakeAiProvider` theo kịch bản harness). Kho bí mật AI không đổi.
- (068) `AiGatewayModels` (hệ ngoài: LiteLLM `GET /v1/models`; adapter thật qua `@app/ai-core/anthropic-api`, fake `FakeAiGateway` điều khiển bằng harness). (072) `GatewayModelsOutcome.unreachable` thêm `cause: string | null`: adapter lấy từ `classifyNetworkError` (mã Node như `ENOTFOUND`, `SELF_SIGNED_CERT_IN_CHAIN`, hoặc `other`; `null` khi SDK không nạp được/lỗi bất ngờ), fake luôn `null`; contract test chung kiểm `cause` là mã an toàn hoặc `null`.
- `Clock` (`shared/ports`).
- (071) `SettingStore` (`shared/ports`, khoá `ai.provider`).
- Người đọc provider: composition root (bộ chọn engine của job dịch, 071; adapter `AiProviderProbe` và hàm `aiProvider()` của read model `/status`, 072); 072 lượt 2: lệnh `ai-check`/`diagnose`.

## Ghi nhận khi triển khai (073)
- Kiểu cũ `SaveAppAiKeyInput`/`SaveAppAiKeyResult` giữ làm bí danh của `SaveAiKeyInput`/`SaveAiKeyResult`.
- Route ghi 2xx của tool `app` phát `admin.*` + kiểm lại kết nối (`route-signals.ts`), như `PUT /api/account/password`: vô hại; không có chủ đề đẩy riêng cho key cá nhân, web tải lại khi focus.
- Web: trang `/account/ai-key` (`apps/app/web/src/app/identity/`); copy và logic kết quả kiểm thử dùng chung với Cài đặt AI ở `apps/app/web/src/app/ai-connection/` (logic nhận bộ copy theo nơi dùng).

## Ghi nhận khi triển khai (067)
- `SecretCipher.seal` trả `{ sealed, masterKey: { keyId, created, setAside } }` (không đưa byte khoá chủ lên application) để use case ghi `MASTER_KEY_CREATED` / `MASTER_KEY_SET_ASIDE`; lỗi ghi khoá chủ là `MasterKeyStoreError(code)` (chỉ mã errno).
- `GetAiSettings` nhận hàm dấu vân từ composition root (`baseUrlFingerprint`), vì application không import `node:crypto`.
- Use case nhận `log` trong `AiSecretsDeps` và tự ghi dòng `[ai-secrets]` (chỉ mã, `by=<userId>`; 072: `by=system` cho `CHECK` do kiểm môi trường gọi); HTTP không log thêm.
- Nhánh thật luôn in `STATE` lúc dựng; `RealWiring.dataDir` bắt buộc (hoặc test tiêm `masterKeys`), thiếu cả hai thì ném lỗi, không có fallback trong bộ nhớ.
- Định dạng file khoá chủ: `bt-master-v1:<base64 của 32 byte>`, mode 0600 (POSIX); file dời đi: `ai-master.key.invalid-<YYYYMMDDTHHmmssZ>` (trùng giây thêm `-2`, `-3`…).
- Migration `0019-ai-secrets.sql`: `owner` CHECK `'app'` hoặc `'user:<số nguyên dương>'`.
