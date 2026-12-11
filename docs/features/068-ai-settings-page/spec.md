# 068 — Trang Cài đặt AI (admin): key, base URL, model gợi ý từ `/v1/models`, kiểm thử kết nối

- Trạng thái: done
- Tool: platform (hạ tầng dùng chung gọi model; màn mới của khu Quản trị, tool hệ thống `admin`)
- Context: **Kho bí mật AI** (`contexts/ai-secrets/`: use case kiểm thử kết nối + port mới tới gateway LiteLLM); HTTP nền tảng `server/ai/`; web `apps/app/web/src/app/admin/`; thêm một hàm ở entry phụ `@app/ai-core/anthropic-api`. Không đổi Identity & Access, translator, `packages/core-translate`, migration
- Cần UI: **có** (màn mới `/admin/ai-settings` + mục sidebar; mục UI để trống chờ bước design, xem "Yêu cầu cho designer")

> **Nguồn:** `docs/product/roadmap.md` dòng 068; `docs/product/epics/claude-sdk-migration.md` mục 11.3 dòng 068, Nhật ký 2026-12-10 (model theo key; model có thể là alias không phải `claude-*`, "068 ô model nhận tên tuỳ ý, gợi ý toàn bộ `/v1/models`"), 11.8 (dạng che trên UI). Phụ thuộc 067 ✅: `docs/features/067-ai-secret-store/spec.md` (4 route admin D-6, `AiSettingsView`, dạng che + dấu vân, câu giới hạn để 068 hiện ở UI, chủ đề đẩy `admin.aiSettings` để 068 thêm nếu cần). Kết quả spike 064: `docs/spikes/litellm-messages-api.md` (Bearer và `x-api-key` đều chạy; 401 = key sai, 403 = model không được phép; key có thể chỉ thấy 1 model alias; `has_more` của `/v1/models` chưa kiểm chứng). Platform 035 (`docs/product/epics/platform.md` dòng 14, 300: ô nhập kiểu password, chỉ dạng che + Thay/Xoá, câu giới hạn "admin máy chủ vẫn lấy được key" ghi ở UI). Cỡ S.

## User story
Là admin, tôi muốn một trang Cài đặt AI trong khu Quản trị để đặt base URL LiteLLM, nhập/thay/xoá virtual key của app kèm model (gõ tay hoặc chọn từ danh sách model gateway trả về) và bấm kiểm thử kết nối, để biết key + base URL dùng được trước khi bật provider `anthropic-api` (071), mà không bao giờ thấy lại key hay URL đầy đủ trên màn hình.

## Hiện trạng (dữ kiện, đọc repo ngày 2026-12-11)
- **API 067 có đủ phần lưu:** `GET /api/admin/ai-settings`, `PUT …/base-url`, `PUT|DELETE …/app-key` (`apps/app/src/server/ai/ai-settings-api.ts`, tool `admin`, `Cache-Control: no-store`, JSON lỗi bắt bằng `.catch`). `PUT …/app-key` **bắt buộc `model`** (`parseAiKeyModel`, 1–200 ký tự) và `token` khi key chưa có hoặc "cần nhập lại" (`token_required`). Use case ở `apps/app/src/contexts/ai-secrets/application/ai-secrets.ts`; `ResolveAiCredential` (port `AiCredentialSource`) trả bản rõ `{ token, baseUrl, model, authHeader }` hoặc lý do `key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry`.
- **Chưa có đường gọi gateway từ server.** Provider `anthropic-api` (069) chưa có; port `AiProvider` chỉ có "một lần gọi có cấu trúc", không có liệt kê model.
- **Entry phụ `@app/ai-core/anthropic-api` đã có (064):** `createLiteLlmProbeClient` (client `@anthropic-ai/sdk` với `guardedFetch`: chỉ cho request tới origin của base URL, chỉ giữ header trong danh sách cho phép, đặt header xác thực tường minh, `redirect: "manual"`, `maxRetries: 0`, logger tắt, không đọc credential/base URL từ env), `probeLiteLlmModels` (`GET /v1/models`) và `classifyNetworkError` (`NetworkFailureKind`). Nhưng `probeLiteLlmModels` chỉ trả `claudeIds` (lọc `claude-*`) + số đếm, **không trả toàn bộ id** → không đủ cho gợi ý "toàn bộ danh sách". `@anthropic-ai/sdk` 1.19.0 đã là dependency của `apps/app` và devDependency/peer optional của `ai-core`.
- `litellm-check` (`apps/app/src/cli/litellm-check/`) có sẵn logic gọi `/v1/models` + phân loại lỗi, nhưng luật kiến trúc chỉ cho CLI đó import node built-in, `@app/ai-core/anthropic-api` và file cùng thư mục, và context không được import `cli/`. Dùng lại qua entry phụ của ai-core, không qua CLI.
- **Luật hiện tại của context ai-secrets:** "không import `tools/`, Identity hay `@app/ai-core`" (`apps/app/src/CLAUDE.md`, `docs/domain/bounded-contexts/ai-secrets.md`, `docs/domain/context-map.md`). `architecture.test.ts` chưa có test riêng cho điều này (chỉ khai `ai-secrets` trong `PLATFORM_CONTEXTS`).
- **Khu Quản trị (058/033/063):** route web `/admin/invites`, `/admin/members` (`apps/app/web/src/app/admin/routes.ts`, mỗi route `requireTool("admin")`: member thấy trang chưa được cấp quyền, URL giữ nguyên); nav trong `apps/app/web/src/app/admin/tool.ts` (`nav-admin-invites`, `nav-admin-members`); primitive hộp thoại xác nhận có từ 063 (`shared/ui`); mẫu tải lại khi focus (`use-members.ts`).
- **Đẩy (052):** route ghi 2xx của tool `admin` phát `admin.members`, `admin.invites` + kiểm lại kết nối (`apps/app/src/server/push/route-signals.ts`); web map chủ đề → query key ở `apps/app/web/src/shared/api/change-feed/topics.ts`; composition root đăng ký chủ đề với `audience: admin`.
- **Harness 067:** `POST /__test__/ai-secrets/master-key { state: lost|corrupt }`, `Harness.setAiMasterKey`; `/reset` xoá `ai_key`, `ai_base_url`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 068 là màn cho API 067 + một năng lực mới (kiểm thử, gợi ý model). Radio provider (071) và trạng thái AI trên Tình trạng (072) là story khác; 068 không vẽ trước chỗ cho radio.
2. **"Nút kiểm thử gọi qua provider" khi provider chưa có.** Story ghi "gọi qua provider", nhưng `AiProvider` không có thao tác liệt kê model và 069 chưa có. Đề xuất (D-1): port mới trong context ai-secrets (`AiGatewayModels`), adapter gọi **entry phụ `@app/ai-core/anthropic-api`** (cùng client có rào bảo vệ của 064, cũng là chỗ 069 sẽ dựng provider), fake trong harness. Không đợi 069 (Câu hỏi 1). Hệ quả: nới luật import của ai-secrets cho **riêng `infrastructure/`** và **riêng entry phụ** (D-1).
3. **Gà và trứng ở ô model.** Gợi ý model cần key, nhưng API 067 bắt buộc `model` khi lưu key. Nếu chỉ gợi ý sau khi lưu, admin phải gõ đại một model, lưu, rồi mới được gợi ý và sửa lại. Đề xuất (D-2): endpoint kiểm thử nhận **token đang gõ** (không lưu) để lấy danh sách model ngay trên form; base URL luôn là base URL **đã lưu** (key không đi tới URL chưa qua `parseAiBaseUrl`) (Câu hỏi 2).
4. **Phân biệt 401/403 bằng `/v1/models` chỉ được một nửa.** 064: key sai → 401 ở cả `/v1/models`; "model không được phép" → 403 chỉ hiện ở `/v1/messages`. Kiểm thử bằng `/v1/models` (không tốn token) phát hiện được key sai, base URL sai, mạng/TLS/proxy; với model, chỉ so được **model của key có trong danh sách gateway không** → cảnh báo, không khẳng định. Một lần gọi ngắn `/v1/messages` (tốn vài token) mới khẳng định được: epic để "tuỳ chọn" → đề xuất **không làm ở 068** để giữ cỡ S (Câu hỏi 3).
5. **Cỡ S, sát trần.** Việc: một hàm ở ai-core, một port + adapter + fake + use case, một route, harness, màn 3 khối + mục sidebar, chủ đề đẩy. Phần cắt được nếu phình: chủ đề đẩy `admin.aiSettings` (D-7), gợi ý bằng token chưa lưu (D-2, lùi về "gợi ý sau khi lưu"). Nếu vẫn vượt: tách 068a (port + adapter + fake + route kiểm thử, không UI) / 068b (màn) (Câu hỏi 11).
6. **Song song với 069 trên cùng entry phụ.** 068 thêm `listLiteLlmModels` vào `packages/ai-core/src/infrastructure/anthropic-api/`; 069 dựng provider cùng thư mục → rủi ro xung đột merge (nhỏ: hàm mới, file mới). Orchestrator nên làm 068 trước hoặc rebase 069.
7. **Danh sách model là dữ liệu từ hệ ngoài, có thể là alias nội bộ.** Trả cho admin (đã đăng nhập, `no-store`) là đúng mục đích; **không** ghi vào log (giữ quy tắc D-7 của 067: log không có model). Lọc id theo cùng quy tắc `parseAiKeyModel` (id nào chọn được thì cũng lưu được), giới hạn số lượng.
8. **`has_more` của `/v1/models` chưa kiểm chứng** (spike 064). 068 đọc một trang; nếu gateway phân trang thì gợi ý thiếu, admin vẫn gõ tay được. Cần kiểm chứng khi chạy thật (AC-20) (Câu hỏi 7).
9. **Chuyển hướng (3xx).** Client dùng `redirect: "manual"`: LiteLLM sau SSO/proxy có thể trả 302. Đề xuất coi là `bad_response` ("địa chỉ không trả về danh sách model của LiteLLM"), không theo redirect (key không đi tới host khác). **Cần kiểm chứng** (ở bước 1 của kế hoạch, bằng `fetch` tiêm): SDK 1.19.0 có ném `APIError` với `status` 3xx khi `fetch` trả 302 ở chế độ `manual` không; nếu SDK xử lý khác thì `listLiteLlmModels` tự đọc status từ bản sao `Response` (như `probeLiteLlmModels` đang làm) (Câu hỏi 9).
10. **Câu giới hạn bảo mật phải ở UI** (035, ADR-0040): "server giải mã được key nên người kiểm soát máy chủ vẫn lấy được key; mã hoá khi lưu không bảo vệ lúc truyền qua HTTP trong LAN". Copy chốt ở bước design; AC chỉ khoá sự có mặt và ý chính.
11. **Kiểm thử là POST `write`.** Không đổi dữ liệu nhưng gọi hệ ngoài và nhận token trong body → không thể là `GET` (luật "GET không đổi dữ liệu" + không để trình duyệt prefetch gọi gateway). Hệ quả phụ: route ghi 2xx của tool `admin` phát tín hiệu đẩy cho admin khác (vô hại, chỉ tải lại).
12. **Không lưu kết quả kiểm thử.** Kết quả chỉ sống trên trang đến khi tải lại. "Kết quả kiểm thử gần nhất" của 035 thuộc trang Tài khoản của member (073) (Câu hỏi 10).

## Quyết định thiết kế (đề xuất, chờ duyệt)

### D-1. Đường gọi gateway: port `AiGatewayModels` trong ai-secrets, adapter qua `@app/ai-core/anthropic-api`

| Lựa chọn | Ưu | Nhược |
|---|---|---|
| (a) Port `AiGatewayModels` (application của ai-secrets) + adapter `AnthropicApiGatewayModels` (infrastructure của ai-secrets) gọi hàm mới `listLiteLlmModels` ở entry phụ `@app/ai-core/anthropic-api` + fake `FakeAiGateway` | Dùng lại client có rào của 064 (khoá origin, lọc header, không redirect, không retry, không đọc env); cùng đường với 069; test bằng `fetch` tiêm, không mạng; không đợi 069 | Nới luật "ai-secrets không import `@app/ai-core`"; sửa ai-core (một hàm thêm, không phá) |
| (b) Adapter `fetch` thuần trong ai-secrets, không SDK | Không chạm ai-core, giữ luật import | Viết lại rào bảo vệ + phân loại lỗi mạng (nhân đôi 064), lệch với 069 |
| (c) Đợi 069, thêm "liệt kê model" vào port `AiProvider` | "Qua provider" đúng chữ | Chặn 068 sau 069; đổi port dùng chung (tool dịch chat) cho một nhu cầu của app |
| (d) Gọi lệnh `litellm-check` bằng process con | Không viết gì mới | Spawn từ server, parse stdout, không trả được danh sách id |

**Đề xuất (a).**
- `packages/ai-core`: thêm `listLiteLlmModels(target: ProbeTarget): Promise<ModelsListResult>` ở `infrastructure/anthropic-api/litellm-probe.ts` (export qua `anthropic-api.ts`): `GET /v1/models` một trang, `{ outcome: "ok", status, ms, ids: string[] }` (mọi `data[].id`, theo thứ tự gateway, tối đa 2000 phần tử đầu) hoặc `ProbeFailure` như `probeLiteLlmModels` (body không có mảng `data` id chuỗi → `{ outcome: "http", status, errorCode: "bad_output" }`; `sdk_missing`). Không đổi `probeLiteLlmModels` (lệnh `litellm-check` giữ nguyên). Entry chính không đổi; tool dịch chat không bị kéo SDK.
- Port (`contexts/ai-secrets/application/ai-gateway-models.port.ts`): `list(target: { baseUrl, token, authHeader }, opts: { timeoutMs, signal? }): Promise<GatewayModelsOutcome>` với `GatewayModelsOutcome = { kind: "ok", ids: readonly string[] } | { kind: "http", status: number } | { kind: "bad_response" } | { kind: "unreachable", reason: GatewayUnreachable }`; `GatewayUnreachable` cùng giá trị `NetworkFailureKind` (khai lại phía app, như `AiAuthHeader`). Không bao giờ ném cho ca dự kiến; không mang `message` lỗi.
- Adapter (`contexts/ai-secrets/infrastructure/anthropic-api-gateway-models.ts`): ánh xạ `ModelsListResult` → `GatewayModelsOutcome` (`sdk_missing` → `unreachable/network`; `http` + `errorCode: "bad_output"` → `bad_response`). Fake (`contexts/ai-secrets/infrastructure/fake-ai-gateway.ts`): kịch bản điều khiển được (D-6), đếm số lần gọi, ghi base URL/kiểu header đã nhận để test.
- **Luật mới (architecture.test.ts):** trong `contexts/ai-secrets/`, chỉ file không phải test dưới `infrastructure/` được import `@app/ai-core/anthropic-api`; không file nào của context import `@app/ai-core` (entry chính) hay `@anthropic-ai/sdk`. Cập nhật `apps/app/src/CLAUDE.md`, bounded context, context map.
- Contract test chung cho port (`ai-gateway-models.contract.ts`) chạy với fake và với adapter thật + `fetch` giả.

### D-2. Endpoint kiểm thử: `POST /api/admin/ai-settings/check` (một endpoint cho cả "Kiểm thử" và "Lấy gợi ý model")

| Method | Path | access | Body | Kết quả |
|---|---|---|---|---|
| POST | `/api/admin/ai-settings/check` | write | `{ token?: string, authHeader?: "bearer" \| "x-api-key" }` (strict) | 200 `AiConnectionCheck` · 400 `{ error: "invalid_input" }` / `{ error: "invalid_token" }` |

```ts
type AiConnectionCheck =
  | { result: "ok"; source: "saved" | "form"; models: string[]; truncated: boolean; modelListed?: boolean } // modelListed chỉ khi source = "saved"
  | { result: "base_url_not_set" | "base_url_needs_reentry" | "key_not_set" | "key_needs_reentry" }
  | { result: "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error"; status: number }
  | { result: "bad_response" }
  | { result: "unreachable"; reason: "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network" };
```
- **Base URL luôn là base URL đã lưu** (không nhận từ body). Thứ tự tiền kiểm: base URL (`base_url_not_set`, `base_url_needs_reentry`) → nguồn key.
- **Vắng `token` → `source: "saved"`:** dùng key của app đã lưu qua `AiCredentialSource.resolve("app")` (`key_not_set`, `key_needs_reentry` khi không dùng được); `authHeader` trong body bị bỏ qua (dùng của key đã lưu); `modelListed` = model của key có **đúng nguyên văn** trong `ids` gốc của gateway.
- **Có `token` → `source: "form"`:** `parseAiToken` (sai → `400 invalid_token`, kiểm trước mọi tiền kiểm), `authHeader` = body ?? kiểu header của key đã lưu (đọc được cả khi `needs_reentry`) ?? `bearer`. **Không lưu gì**, không đổi trạng thái key.
- Tiền kiểm không đạt → 200 với mã tương ứng, **không gọi gateway**.
- Thứ tự kiểm body: zod `invalid_input` (không JSON, sai kiểu, trường thừa, `authHeader` lạ) → `invalid_token`.
- Mọi response do handler trả có `Cache-Control: no-store`; không response nào lặp lại token, base URL, host hay dấu vân. 401/403/415 của guard như 067.
- Huỷ: truyền `AbortSignal` của request (client ngắt thì huỷ lần gọi gateway).

### D-3. Phân loại kết quả (hàm thuần `aiConnectionResultOf`, domain của ai-secrets)

| Kết quả gateway | `result` |
|---|---|
| 2xx, có `data[].id` chuỗi | `ok` |
| 2xx body sai dạng; mọi 3xx (không theo redirect) | `bad_response` |
| 401 | `key_rejected` |
| 403 | `access_denied` |
| 404, 405 | `not_found` (base URL sai path hoặc không phải LiteLLM) |
| 429 | `rate_limited` |
| 4xx khác, 5xx | `gateway_error` |
| Không có HTTP response | `unreachable` + `reason` (`NetworkFailureKind` của 064; `sdk_missing` → `network`) |

### D-4. Danh sách gợi ý (hàm thuần `gatewayModelSuggestions`, domain)
- Giữ id là chuỗi, **không đổi khi trim** và qua `parseAiKeyModel` (1–200 code point, không ký tự điều khiển): id gợi ý được thì lưu được. Bỏ phần còn lại (im lặng).
- Gộp trùng, sắp xếp theo code point (ổn định, không phụ thuộc locale), tối đa **500** → `truncated: true` khi nhiều hơn. **Không lọc `claude-*`.**
- Gateway trả 0 id hợp lệ → `ok` với `models: []` (UI: "gateway không trả model nào, gõ tay").

### D-5. Thời gian chờ và log
- Timeout cố định **15 giây** mỗi lần kiểm thử, `maxRetries: 0` (theo client 064), không chỉnh ở UI (Câu hỏi 6).
- Use case `CheckAiConnection` ghi đúng một dòng mỗi lần gọi (kể cả tiền kiểm không đạt): `[ai-secrets] CHECK by=<userId> source=<saved|form> result=<mã>[ status=<n>][ reason=<kind>] models=<số id hợp lệ> listed=<yes|no|-> ms=<n>`. Hàm dựng ở `ai-secrets-line.ts`. Không bao giờ có token, đuôi che, base URL, host, dấu vân, model, id trong danh sách. Lỗi nhập 400 không in.

### D-6. Fake và harness
- Nhánh fake lắp `FakeAiGateway`; nhánh thật lắp `AnthropicApiGatewayModels` (composition root là nơi duy nhất chọn).
- `POST /__test__/ai-secrets/gateway` body (sai → `400 { error: "invalid_body" }`):
  - `{ models: string[], acceptToken?: string }`: trả danh sách; có `acceptToken` thì token khác → 401.
  - `{ status: number }` (300–599): trả HTTP lỗi đó.
  - `{ unreachable: "<NetworkFailureKind>" }`, `{ badResponse: true }`.
- `GET /__test__/ai-secrets/gateway` → `{ calls: number, lastAuthHeader: "bearer" | "x-api-key" | null }` (không trả token, không trả URL).
- `/reset`: kịch bản mặc định `{ models: [] }` không `acceptToken`, `calls = 0`.
- `Harness.setAiGateway(script)`, `Harness.aiGatewayCalls()`; bảng trong `docs/architecture/testing-harness.md`.

### D-7. Chủ đề đẩy `admin.aiSettings`
- Thêm vào `ADMIN_TOPICS` (`route-signals.ts`), đăng ký `audience: admin` ở composition root, web map → query key của trang. Admin khác đang mở trang thấy cập nhật sau khi một admin lưu/xoá (052). Phần cắt được đầu tiên nếu phình (Câu hỏi 5).

### D-8. Yêu cầu cho designer (không phải thiết kế)
- Route `/admin/ai-settings`, `requireTool("admin")`; mục sidebar thứ ba của khu Quản trị "Cài đặt AI" (sau Thành viên), `/admin` vẫn chuyển tới Link mời.
- Ba khối: **Base URL** (trạng thái: Chưa đặt / dạng che + dấu vân 8 hex + "cập nhật lúc" / Cần nhập lại; ô nhập để đặt hoặc thay, không bao giờ điền sẵn URL), **Key của app** (Chưa có / dạng che + model + kiểu header + "cập nhật lúc" / Cần nhập lại; ô token kiểu password, `autocomplete="off"`, xoá trống sau khi lưu; ô model gõ tự do + gợi ý từ gateway; kiểu header Bearer/`x-api-key`, mặc định Bearer; Thay; Xoá có hộp xác nhận dùng primitive 063), **Kiểm thử kết nối** (nút + kết quả theo mã D-3; `modelListed=false` là cảnh báo, không phải lỗi).
- Nút "Lấy danh sách model" trong khối Key: dùng token đang gõ nếu có, không thì key đã lưu; cần base URL đã lưu (chưa có → hướng dẫn đặt base URL trước, không gọi).
- Câu giới hạn bảo mật hiện thường trực trên trang (không ẩn sau tooltip).
- Thông báo cho mỗi lý do của `invalid_base_url` (8 lý do của `parseAiBaseUrl`), `invalid_token`, `invalid_model`, `token_required`, `secret_store_unavailable`, và mỗi `result` của D-3 (`unreachable` theo `reason`: gợi ý ngắn cho TLS/CA nội bộ, DNS/VPN, proxy/timeout; không in giá trị biến môi trường).
- Trạng thái tải, lỗi tải trang, nút bận khi đang kiểm thử (tối đa 15 giây), 720px.
- `data-testid` đề xuất (chốt ở design): `nav-admin-ai-settings`, `ai-base-url-state`, `ai-base-url-masked`, `ai-base-url-fingerprint`, `ai-base-url-input`, `ai-base-url-save`, `ai-base-url-error`, `ai-key-state`, `ai-key-masked`, `ai-key-model`, `ai-key-auth-header`, `ai-key-token-input`, `ai-key-model-input`, `ai-key-model-suggestions`, `ai-key-fetch-models`, `ai-key-models-message`, `ai-key-save`, `ai-key-error`, `ai-key-delete`, `ai-key-delete-confirm`, `ai-check-run`, `ai-check-result`, `ai-settings-limitation`, `ai-settings-reentry`.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; `TOKEN` = `sk-test-0123456789abcdefWXYZ` (dạng che `sk-…WXYZ`); `TOKEN2` = `sk-other-0123456789abcdefQRST`; `URL` = `https://litellm.corp-test.local` (dạng che `https://li…al`); "không chứa bí mật" = không chứa `TOKEN`, `TOKEN2`, phần giữa `0123456789abcdef`, `URL`, host `litellm.corp-test.local`. Copy hiển thị chốt ở bước design; AC kiểm theo `data-testid` và ý chính.

```gherkin
Scenario: AC-1 Admin mở Cài đặt AI khi chưa cấu hình
  Given app vừa reset, admin đăng nhập
  When admin bấm mục "Cài đặt AI" trong nhóm Quản trị của sidebar
  Then URL là /admin/ai-settings và mục đó có aria-current="page"
  And khối base URL ở trạng thái "Chưa đặt", khối key ở trạng thái "Chưa có"
  And câu giới hạn bảo mật hiển thị (ý: người kiểm soát máy chủ vẫn lấy được key; không bảo vệ lúc truyền qua HTTP)

Scenario: AC-2 Đặt base URL, chỉ hiện dạng che và dấu vân
  When admin nhập "  https://litellm.corp-test.local/  " vào ô base URL và lưu
  Then khối base URL hiện "https://li…al", dấu vân = 8 hex đầu sha256("https://litellm.corp-test.local"), thời điểm theo đồng hồ harness
  And ô base URL trống
  And sau khi tải lại trang, nội dung trang và giá trị mọi ô nhập không chứa bí mật

Scenario: AC-3 Base URL không hợp lệ bị từ chối kèm lý do, giá trị cũ giữ nguyên
  Given base URL đã đặt là URL
  When admin lưu lần lượt "http://litellm.corp-test.local", "https://litellm.corp-test.local/v1", "https://u:p@litellm.corp-test.local"
  Then mỗi lần hiện thông báo lỗi riêng cho lý do not_https, v1_suffix, has_credentials (ba thông báo khác nhau)
  And khối base URL vẫn hiện "https://li…al"
  # đủ 8 lý do của 067 D-3 → unit (bảng copy)

Scenario: AC-4 Lưu key lần đầu với model gõ tay tên tuỳ ý
  Given base URL đã đặt
  When admin nhập TOKEN vào ô token (kiểu password), gõ model "corp/Fast-Alias@2", để kiểu header mặc định, lưu
  Then khối key hiện "sk-…WXYZ", model "corp/Fast-Alias@2", kiểu header Bearer
  And ô token trống, nội dung trang không chứa bí mật

Scenario: AC-5 Lỗi khi lưu key hiện tại chỗ, không lưu
  Given chưa có key
  When admin lưu với token "short" và model "m1"
  Then thông báo token không hợp lệ, khối key vẫn "Chưa có"
  When admin lưu với TOKEN và model để trống
  Then thông báo model không hợp lệ (hoặc nút lưu bị chặn khi model trống), khối key vẫn "Chưa có"

Scenario: AC-6 Gợi ý model bằng token đang gõ, chưa lưu key
  Given base URL đã đặt, chưa có key
  And gateway giả trả models ["corp/Fast-Alias@2", "claude-sonnet-x", "gpt-4o", "corp/Fast-Alias@2"] và chỉ chấp nhận TOKEN
  When admin nhập TOKEN vào ô token rồi bấm "Lấy danh sách model"
  Then ô model gợi ý đúng 3 mục "claude-sonnet-x", "corp/Fast-Alias@2", "gpt-4o" (gộp trùng, sắp xếp, không lọc claude-*)
  And GET /api/admin/ai-settings vẫn appKey.state = "not_set"
  When admin chọn "gpt-4o" và lưu
  Then khối key hiện model "gpt-4o", "sk-…WXYZ"

Scenario: AC-7 Gợi ý model không lấy được
  Given chưa đặt base URL
  When admin nhập TOKEN rồi bấm "Lấy danh sách model"
  Then thông báo cần đặt base URL trước, gateway giả nhận 0 lần gọi
  Given base URL đã đặt, gateway giả chỉ chấp nhận TOKEN
  When admin nhập TOKEN2 rồi bấm "Lấy danh sách model"
  Then thông báo key bị từ chối (401)
  Given gateway giả trả models [] 
  When admin bấm "Lấy danh sách model" với TOKEN
  Then thông báo gateway không trả model nào, ô model vẫn gõ tay và lưu được

Scenario: AC-8 Kiểm thử thành công, model của key có trong danh sách
  Given base URL và key (TOKEN, model "corp/Fast-Alias@2", Bearer) đã lưu
  And gateway giả trả models ["corp/Fast-Alias@2", "x"] và chỉ chấp nhận TOKEN
  When admin bấm "Kiểm thử"
  Then kết quả báo kết nối được, 2 model, model của key có trong danh sách
  And gateway giả ghi lastAuthHeader = "bearer", calls tăng đúng 1

Scenario: AC-9 Kiểm thử: model của key không có trong danh sách là cảnh báo
  Given base URL và key (model "m-khong-co") đã lưu, gateway giả trả models ["corp/Fast-Alias@2"]
  When admin bấm "Kiểm thử"
  Then kết quả báo kết nối được kèm cảnh báo model của key không có trong danh sách của gateway (lần gọi có thể bị từ chối)

Scenario Outline: AC-10 Kiểm thử thất bại hiện mã phân loại
  Given base URL và key đã lưu
  And gateway giả được đặt <kịch bản>
  When admin bấm "Kiểm thử"
  Then kết quả hiện thông báo của <result> (mỗi result một thông báo khác nhau), không chứa bí mật
  Examples:
    | kịch bản                           | result                    |
    | { status: 401 }                    | key_rejected              |
    | { status: 403 }                    | access_denied             |
    | { status: 404 }                    | not_found                 |
    | { unreachable: "tls_untrusted" }   | unreachable/tls_untrusted |
    | { unreachable: "timeout" }         | unreachable/timeout       |
  # 405, 429, 400, 5xx, 3xx, badResponse, các reason còn lại → unit (phân loại + bảng copy)

Scenario: AC-11 Kiểm thử khi chưa đủ cấu hình không gọi gateway
  Given lần lượt: chưa có gì; có base URL, chưa có key; có key, chưa có base URL
  When admin bấm "Kiểm thử" (hoặc nút ở trạng thái vô hiệu kèm lý do)
  Then trang báo lý do tương ứng (cần base URL / cần key), gateway giả nhận 0 lần gọi

Scenario: AC-12 Thay key: đổi model và kiểu header giữ token; đổi token đổi dạng che
  Given key đã lưu (TOKEN, model "m1", Bearer)
  When admin để trống ô token, đổi model "m2" và kiểu header x-api-key, lưu
  Then khối key hiện "sk-…WXYZ", "m2", x-api-key
  When admin nhập TOKEN2, lưu
  Then khối key hiện "sk-…QRST", kiểu header vẫn x-api-key
  And bấm "Kiểm thử" với gateway chỉ chấp nhận TOKEN2 → kết nối được, lastAuthHeader = "x-api-key"

Scenario: AC-13 Xoá key có xác nhận
  Given key và base URL đã lưu
  When admin bấm Xoá rồi huỷ ở hộp xác nhận
  Then key vẫn "sk-…WXYZ"
  When admin bấm Xoá rồi xác nhận
  Then khối key "Chưa có", khối base URL vẫn "https://li…al"

Scenario: AC-14 Cần nhập lại khi mất khoá chủ
  Given base URL và key đã lưu
  When khoá chủ bị mất (harness lost) và admin tải lại trang
  Then khối base URL và khối key ở trạng thái "Cần nhập lại" (key vẫn hiện "sk-…WXYZ" và model), có lời nhắc nhập lại
  And lưu key không có token → thông báo cần nhập token
  And "Kiểm thử" báo base URL cần nhập lại, gateway giả nhận 0 lần gọi
  When admin nhập lại base URL và key (TOKEN)
  Then cả hai khối về trạng thái đã lưu

Scenario: AC-15 Chỉ admin
  Given member "mem1" được cấp translator
  When mem1 đăng nhập
  Then sidebar không có mục "Cài đặt AI"
  When mem1 mở /admin/ai-settings
  Then thấy trang chưa được cấp quyền, URL giữ nguyên, không có ô nhập nào của trang Cài đặt AI
  And mem1 POST /api/admin/ai-settings/check → 403 { error: "forbidden" }, gateway giả nhận 0 lần gọi

Scenario: AC-16 Hợp đồng HTTP của endpoint kiểm thử
  Given base URL và key đã lưu, gateway giả trả models ["corp/Fast-Alias@2"] và chỉ chấp nhận TOKEN
  When admin POST /api/admin/ai-settings/check {}
  Then 200 { result: "ok", source: "saved", models: ["corp/Fast-Alias@2"], truncated: false, modelListed: true }, Cache-Control: no-store
  When admin POST …/check { token: TOKEN, authHeader: "x-api-key" }
  Then 200 result "ok", source "form", không có modelListed; lastAuthHeader = "x-api-key"; trạng thái key không đổi
  When admin POST …/check với body "{\"token\":\"sk-test-0123456789abcdefWXYZ\"" (JSON cụt), body [], { token: TOKEN, extra: 1 }, { authHeader: "basic" }
  Then mỗi lần 400 { error: "invalid_input" }, không 500
  When admin POST …/check { token: "sk-abc\r\nX-Evil: 1" }
  Then 400 { error: "invalid_token" }, gateway giả không nhận lần gọi mới
  And mọi body response ở trên không chứa bí mật; POST không content-type JSON → 415

Scenario: AC-17 Adapter gọi đúng gateway, đúng header, có rào
  Given adapter thật với fetch tiêm
  When list({ baseUrl: URL, token: TOKEN, authHeader }, { timeoutMs: 15000 })
  Then đúng một request GET tới "https://litellm.corp-test.local/v1/models"
  And authHeader = bearer → "Authorization: Bearer TOKEN", không có x-api-key; x-api-key → "x-api-key: TOKEN", không có Authorization
  And redirect "manual", không retry (fetch trả 503 → đúng 1 request), không header nào ngoài danh sách cho phép của 064
  And fetch trả 302 → { kind: "http", status: 302 }; body không có data[] → bad_response; lỗi ENOTFOUND → unreachable/dns
  And không đọc ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL của process
  And fake và adapter qua cùng bộ contract test của port

Scenario: AC-18 Phân loại và lọc danh sách là hàm thuần
  Then aiConnectionResultOf ánh xạ đúng bảng D-3 (200, 2xx sai dạng, 301, 302, 400, 401, 403, 404, 405, 429, 500, 503, mọi NetworkFailureKind)
  And gatewayModelSuggestions bỏ id không phải chuỗi, rỗng, có khoảng trắng đầu/cuối, có ký tự điều khiển, dài hơn 200 code point; gộp trùng; sắp theo code point; 501 id hợp lệ → 500 + truncated = true
  And modelListed so nguyên văn với ids gốc (phân biệt hoa thường)

Scenario: AC-19 Không lộ qua log
  When chạy lần lượt: kiểm thử ok (saved), gợi ý với token form, token form bị 401, unreachable/tls_untrusted, tiền kiểm base_url_not_set, body JSON cụt chứa TOKEN
  Then mỗi lần gọi hợp lệ có đúng một dòng "[ai-secrets] CHECK by=<id admin> source=… result=…" theo D-5
  And không dòng log nào (kể cả console.error) chứa bí mật, đuôi "WXYZ"/"QRST", dấu vân, model hay id trong danh sách
  And lỗi 400 không sinh dòng CHECK

Scenario: AC-20 Bảng kiểm Windows (tay, máy công ty, LiteLLM thật)
  Given bản có 068 đã deploy, chạy nền (Task Scheduler)
  When admin đặt base URL + key thật trên trang, bấm "Lấy danh sách model" và "Kiểm thử"
  Then kiểm thử báo kết nối được; gợi ý có model alias mà litellm-check thấy (dòng models total=)
  And dấu vân trên trang bằng env hash= của litellm-check cho cùng URL
  And đổi token sai một ký tự → key_rejected; tắt VPN → unreachable (ghi lại reason thực tế)
  And ghi lại /v1/models có has_more/phân trang không
  And findstr TOKEN/host trong logs\*.log không thấy
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/068-ai-settings-page.spec.ts` |
| AC-2 | e2e | e2e ở trên |
| AC-3 | e2e (3 lý do) + unit (bảng copy đủ 8 lý do) | e2e ở trên; `apps/app/web/src/app/admin/ai-settings/ai-settings-logic.test.ts` |
| AC-4 | e2e | e2e ở trên |
| AC-5 | e2e + unit (copy) | e2e ở trên; `ai-settings-logic.test.ts` |
| AC-6 | e2e + unit (`gatewayModelSuggestions`) | e2e ở trên; `apps/app/src/contexts/ai-secrets/domain/ai-connection.test.ts` |
| AC-7 | e2e | e2e ở trên |
| AC-8 | e2e + unit (use case) | e2e ở trên; `apps/app/src/contexts/ai-secrets/application/check-ai-connection.test.ts` |
| AC-9 | e2e + unit | e2e ở trên; `check-ai-connection.test.ts` |
| AC-10 | e2e (5 ca) + unit (đủ bảng phân loại + copy) | e2e ở trên; `ai-connection.test.ts`; `ai-settings-logic.test.ts` |
| AC-11 | e2e + unit | e2e ở trên; `check-ai-connection.test.ts` |
| AC-12 | e2e | e2e ở trên |
| AC-13 | e2e | e2e ở trên |
| AC-14 | e2e (harness mất khoá chủ) | e2e ở trên |
| AC-15 | e2e + bảng route | e2e ở trên; `apps/app/src/server/api-route.test.ts` |
| AC-16 | e2e (HTTP, `page.request`) + integration HTTP | e2e ở trên; `apps/app/src/server/ai/ai-settings-api.test.ts` |
| AC-17 | unit/integration (`fetch` tiêm, không mạng) + contract | `packages/ai-core/src/infrastructure/anthropic-api/litellm-probe.test.ts` (phần `listLiteLlmModels`); `apps/app/src/contexts/ai-secrets/infrastructure/anthropic-api-gateway-models.test.ts`; `apps/app/src/contexts/ai-secrets/application/ai-gateway-models.contract.ts` |
| AC-18 | unit | `ai-connection.test.ts` |
| AC-19 | unit (dòng log) + integration HTTP (log recorder, `console.error` bị chặn) | `check-ai-connection.test.ts`; `ai-settings-api.test.ts` |
| AC-20 | bảng kiểm tay | `docs/spikes/diagnose.md` (thêm vào mục "Kiểm kho bí mật AI (067)" phần 068) |

Chủ đề đẩy `admin.aiSettings` (D-7): khoá bằng unit `apps/app/src/server/push/route-signals.test.ts` (route ghi của tool `admin` phát thêm `admin.aiSettings`); không thêm e2e hai trình duyệt (052 đã khoá cơ chế).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm, draft): Kiểm thử kết nối AI (`CheckAiConnection`, `AiConnectionCheck`, `aiConnectionResultOf`), Danh sách model của gateway (`AiGatewayModels`, `listLiteLlmModels`), Gợi ý model (`gatewayModelSuggestions`), Model có trong danh sách (`modelListed`), Trang Cài đặt AI (`/admin/ai-settings`). Sửa dòng "Cài đặt AI (API)" thêm route `check`.
- Aggregate / invariant / event: không aggregate mới, không bảng, không migration, không event. Invariant mới (đã ghi draft ở `docs/domain/bounded-contexts/ai-secrets.md`): key chỉ được gửi tới **base URL đã lưu**; kiểm thử không bao giờ lưu hay đổi trạng thái bí mật; danh sách model không vào log.
- Port mới: `AiGatewayModels` (hệ ngoài: LiteLLM `/v1/models`), adapter thật qua `@app/ai-core/anthropic-api`, fake `FakeAiGateway`. Không đổi `AiProvider`, `AiCredentialSource`.
- Luật phụ thuộc đổi: ai-secrets/infrastructure được import entry phụ `@app/ai-core/anthropic-api` (đã ghi draft ở context map và bounded context; implementer cập nhật `apps/app/src/CLAUDE.md` + test kiến trúc).
- ADR cần viết: **không** (nới luật hẹp, đảo lại dễ: một adapter; ghi lý do ở bounded context). Nếu orchestrator muốn ghi chính thức thì bổ sung mục "Ghi nhận" vào ADR-0040.

## UI (nếu có)
_(GATE 2 duyệt 2026-12-11 bởi orchestrator theo uỷ quyền campaign.)_

- **Canvas:** https://claude.ai/artifact/G7YfjZwQKHSEmJZTZwNnKi ("068 Cài đặt AI", 19 artboard; artboard `<url>#artboard-<tên>`). Dữ liệu mẫu trung tính (`https://litellm.example`, `sk-…WXYZ`, `team-default`).
- **Artboard:** Main, Unconfigured (AC-1), Reentry (AC-14), Dark, Narrow720; BaseUrlError, KeyError, ModelsFetching, ModelSuggestions (AC-6), ModelSuggestionsFailed, ModelSuggestionsNoBaseUrl (AC-7), DeleteConfirm (AC-13); CheckRunning, CheckOk (AC-8), CheckModelWarning (AC-9), CheckFailed401, CheckFailedTls (AC-10), Loading, LoadError.

### Bố cục
- Shell như các trang Quản trị: sidebar, `PageLayout`, `TopbarTitle` "Cài đặt AI". Mục sidebar thứ ba "Cài đặt AI" (icon nét mới `IconKey`), `aria-current="page"`. Route `/admin/ai-settings`; `/admin` vẫn mở Link mời.
- Thân trang `max-width: 880px`, cột dọc, khoảng cách `--space-6`. Thứ tự: dòng giới thiệu (`t-meta`, `--ink-muted`) → Notice "Cần nhập lại" (chỉ khi có) → Notice giới hạn (luôn hiện) → khối Base URL → khối Key → khối Kiểm thử.
- Mỗi khối là thẻ viền 1px `--border`, `--radius-lg`, padding `--space-4` (như StatusSection). Đầu khối: `h2` `.t-title-section` + StatusBadge có chữ: `ok` (Đã đặt / Đã lưu), `neutral` (Chưa đặt / Chưa có), `warning` (Cần nhập lại). Thông tin đã lưu: `dl` lưới hai cột, giá trị che `--font-mono`.
- Form `max-width: 560px`; ô nhập 36px, viền `--border-strong`; lỗi: `aria-invalid`, viền `--status-failed`, câu lỗi `t-meta` màu `--status-failed`, `role="alert"`.
- Base URL: ô `type="url"`, không bao giờ điền sẵn; nút primary "Lưu base URL". Khi `needs_reentry` không có dạng che (API 067 không trả).
- Key: nút secondary "Xoá key" ở đầu khối, chỉ khi `set`/`needs_reentry` (`Button` không có biến thể danger). Ô token `type="password"`, `autocomplete="off"`, luôn trống. Ô model điền sẵn model đang lưu (giữ token khi chỉ đổi model, AC-12); nút secondary "Lấy danh sách model" cùng hàng. Gợi ý là danh sách nút luôn mở dưới ô model (không dùng `datalist`, không lọc theo chữ đang gõ), khung `--border`, cao tối đa 196px cuộn; mỗi mục `button` `--font-mono` 28px, `aria-pressed` khi khớp nguyên văn; mục chọn nền `--ai-soft`, chữ `--ai`, dấu ✓. Kiểu header: `fieldset` radio nhỏ luôn hiện cuối form, mặc định Bearer, khi có key chọn sẵn giá trị đang lưu. Model trống không chặn nút Lưu: server trả `invalid_model`.
- Kiểm thử: mô tả + nút primary "Kiểm thử". Kết quả là Notice: `success` (✓) cho ok, `warning` cho model không có trong danh sách, `error` cho thất bại, `default` cho chưa đủ cấu hình. Chưa đủ cấu hình (AC-11, AC-14): nút bị vô hiệu, một lý do hiện ngay trong `ai-check-result` (base URL trước, key sau), `aria-describedby` trỏ tới. Bận: `disabled` + `aria-busy`, chữ "Đang kiểm thử…" + "Tối đa 15 giây." (không thêm spinner mới).
- Hộp xác nhận xoá: primitive `Dialog` 480px, nền `--scrim`, focus ban đầu ở "Huỷ" (mẫu LockConfirm).
- Dưới 900px: sidebar thành thanh ngang như hiện tại, padding `--space-4`. Dưới 600px: hàng ô model + nút xuống dòng, `dl` một cột.
- Không có thông báo "Đã lưu" riêng: badge và thông tin đã lưu tự cập nhật. Theme theo `prefers-color-scheme`.

### Copy chính xác
**Trang:** tiêu đề "Cài đặt AI"; giới thiệu "Base URL và key của app dùng để gọi model qua LiteLLM."; giới hạn: tiêu đề "Giới hạn của việc mã hoá", nội dung "Key và base URL được mã hoá khi lưu và chỉ hiện lại ở dạng che. Nhưng server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ (admin máy chủ, tiến trình chạy cùng user Windows) vẫn lấy được key. Mã hoá khi lưu cũng không bảo vệ key lúc gửi qua HTTP trong mạng LAN."; cần nhập lại: tiêu đề "Cần nhập lại base URL và key" (hoặc "Cần nhập lại base URL" / "Cần nhập lại key"), nội dung "App không giải mã được giá trị đã lưu vì khoá chủ đã mất hoặc không khớp. Nhập lại ở các khối bên dưới; kiểm thử và gọi model chỉ chạy lại sau khi nhập lại."; đang tải "Đang tải cài đặt AI…"; lỗi tải "Không tải được cài đặt AI" / "Kiểm tra app còn chạy rồi thử lại." / nút "Thử lại".

**Khối Base URL:** tiêu đề "Base URL của LiteLLM"; trạng thái "Chưa đặt" / "Đã đặt" / "Cần nhập lại"; nhãn "Địa chỉ", "Dấu vân" (kèm " · so với dòng env hash= của litellm-check"), "Cập nhật"; khi cần nhập lại Địa chỉ ghi "Không đọc được, cần nhập lại". Nhãn ô "Base URL" / "Base URL mới" / "Nhập lại base URL"; placeholder "https://litellm.example"; gợi ý "Địa chỉ gốc https của LiteLLM, không có /v1 ở cuối (app tự thêm). Vì bảo mật, ô không điền sẵn địa chỉ đã lưu."; nút "Lưu base URL" / "Đang lưu…". Lỗi theo `reason` (8 lý do của `parseAiBaseUrl`):

| reason | Câu |
|---|---|
| `empty` | Nhập base URL. |
| `too_long` | Base URL dài quá 2048 ký tự. |
| `has_query` | Base URL không được có phần ?… (query). |
| `has_fragment` | Base URL không được có phần #… |
| `not_absolute` | Base URL phải là địa chỉ đầy đủ, vd. https://litellm.example. |
| `not_https` | Base URL phải dùng https://. |
| `has_credentials` | Base URL không được chứa tên đăng nhập hay mật khẩu (dạng https://user:pass@…). |
| `v1_suffix` | Bỏ /v1 ở cuối: app tự thêm /v1/… khi gọi LiteLLM. |
| `secret_store_unavailable` | Không ghi được kho bí mật (đĩa hoặc quyền thư mục). Xem log [ai-secrets] rồi thử lại. |
| khác | Không lưu được base URL, hãy thử lại. |

**Khối Key:** tiêu đề "Key của app"; trạng thái "Chưa có" / "Đã lưu" / "Cần nhập lại"; mô tả "Virtual key LiteLLM mà app dùng khi gọi model, kèm model của key."; nhãn "Key", "Model", "Kiểu header" (giá trị "Bearer" / "x-api-key"), "Cập nhật"; khi cần nhập lại sau Key thêm " · không giải mã được, cần nhập lại". Nhãn ô token "Key" / "Key mới" / "Nhập lại key"; gợi ý: chưa có "Dán virtual key LiteLLM (thường bắt đầu bằng sk-). Sau khi lưu, ô được xoá trống."; đã lưu "Để trống để giữ key đang lưu, chỉ đổi model hoặc kiểu header."; cần nhập lại "Key đã lưu không giải mã được nữa, cần dán lại key.". Ô model: nhãn "Model", placeholder "vd. claude-sonnet-4-5", gợi ý "Gõ tên model hoặc alias của key. “Lấy danh sách model” dùng key đang nhập ở trên, nếu trống thì dùng key đã lưu.". Nút "Lấy danh sách model" / "Đang lấy…"; tên truy cập danh sách "Model LiteLLM trả về". Kiểu header: legend "Kiểu header xác thực", lựa chọn "Bearer (Authorization)" / "x-api-key", gợi ý "Mặc định Bearer. Chỉ đổi khi LiteLLM của bạn yêu cầu x-api-key.". Nút "Lưu key" / "Đang lưu…".

Lỗi lưu: `invalid_token` "Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng."; `invalid_model` "Nhập model (1–200 ký tự, không có ký tự điều khiển)."; `token_required` "Nhập key để lưu." (chưa có) / "Key cần nhập lại: dán key rồi lưu." (cần nhập lại); `secret_store_unavailable` như khối Base URL; khác "Không lưu được key, hãy thử lại.".

Thông báo gợi ý model (`ai-key-models-message`): ok có model "LiteLLM trả về {n} model. Chọn một model hoặc gõ tên khác."; ok bị cắt "LiteLLM trả về hơn 500 model; chỉ hiện 500 model đầu theo thứ tự chữ. Gõ tên nếu không thấy model cần dùng."; ok 0 model "LiteLLM không trả model nào cho key này. Gõ tên model rồi lưu."; `base_url_not_set` "Cần đặt base URL trước khi lấy danh sách model."; `base_url_needs_reentry` "Base URL cần nhập lại trước khi lấy danh sách model."; `key_not_set` "Nhập key ở ô trên để lấy danh sách model."; `key_needs_reentry` "Key đã lưu cần nhập lại: dán key ở ô trên để lấy danh sách model."; thất bại: chữ đậm "Không lấy được danh sách model: {tiêu đề kết quả, viết thường đầu câu}." rồi nội dung kết quả (vd. "**Không lấy được danh sách model: key bị từ chối (401).** LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng."); `invalid_token` dùng câu lỗi `invalid_token`; app không phản hồi "Không lấy được danh sách model: app không phản hồi. Thử lại.".

**Hộp xác nhận xoá:** tiêu đề "Xoá key của app?"; nội dung "Sau khi xoá, app không gọi được LiteLLM bằng key này nữa cho tới khi lưu key mới. Base URL vẫn giữ. Không hoàn tác được: muốn dùng lại phải dán lại key."; nút "Xoá key" / "Huỷ".

**Khối Kiểm thử:** tiêu đề "Kiểm thử kết nối"; mô tả "Gọi danh sách model của LiteLLM (GET /v1/models) bằng base URL và key đã lưu. Không tốn token, không lưu kết quả."; nút "Kiểm thử" / "Đang kiểm thử…" + "Tối đa 15 giây."; mọi kết quả từ gateway kết thúc bằng "Kiểm thử lúc HH:mm.".

| Kết quả | Tiêu đề | Nội dung |
|---|---|---|
| ok, có model của key | Kết nối được | LiteLLM trả về {n} model, có model của key ({model}). (bị cắt: "hơn 500 model") |
| ok, không có model của key | Kết nối được, nhưng model của key không có trong danh sách | LiteLLM trả về {n} model, không có {model}. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở khối Key của app. (n = 0: "LiteLLM không trả về model nào cho key này. Lần gọi model có thể bị từ chối (403): kiểm tra quyền của key với người quản lý LiteLLM.") |
| `key_rejected` | Key bị từ chối (401) | LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở khối Key của app. |
| `access_denied` | Không có quyền (403) | LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key. |
| `not_found` | Không tìm thấy API của LiteLLM ({status}) | Base URL có thể sai đường dẫn hoặc không phải LiteLLM. Kiểm tra lại địa chỉ gốc. |
| `rate_limited` | LiteLLM đang giới hạn tần suất (429) | Đợi một lúc rồi kiểm thử lại. |
| `gateway_error` | LiteLLM trả lỗi (HTTP {status}) | Lỗi phía LiteLLM hoặc proxy. Thử lại sau; nếu vẫn lỗi, báo người quản lý LiteLLM. |
| `bad_response` | Địa chỉ không trả về danh sách model của LiteLLM | Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Kiểm tra lại base URL. |
| `unreachable` | Không kết nối được tới LiteLLM | theo `reason` bên dưới, rồi dòng "Chi tiết: chạy pnpm -s litellm-check trên máy chạy app." |
| app không phản hồi | Không kiểm thử được | App không phản hồi. Kiểm tra app còn chạy rồi thử lại. |

`unreachable` theo `reason`: `tls_untrusted` "Chứng chỉ TLS không được tin cậy (thường do CA nội bộ của công ty). Cấu hình CA cho app bằng NODE_EXTRA_CA_CERTS hoặc kho chứng chỉ hệ thống, khởi động lại app rồi thử lại."; `tls_hostname` "Tên máy trong chứng chỉ TLS không khớp với base URL. Kiểm tra lại base URL."; `tls_expired` "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Báo người quản lý LiteLLM."; `dns` "Không tìm thấy tên máy trong base URL. Kiểm tra VPN và base URL."; `refused` "Máy chủ từ chối kết nối. Kiểm tra cổng trong base URL và LiteLLM còn chạy."; `reset` "Kết nối bị ngắt giữa chừng, thường do proxy hoặc tường lửa. Kiểm tra cấu hình proxy (HTTPS_PROXY) rồi thử lại."; `timeout` "Quá 15 giây không có phản hồi. Kiểm tra VPN và proxy (HTTPS_PROXY, NO_PROXY) rồi thử lại."; `network` "Lỗi mạng không rõ loại. Kiểm tra VPN và proxy rồi thử lại.".

Chưa đủ cấu hình: `base_url_not_set` "Cần đặt base URL trước khi kiểm thử."; `base_url_needs_reentry` "Base URL cần nhập lại trước khi kiểm thử."; `key_not_set` "Cần lưu key của app trước khi kiểm thử."; `key_needs_reentry` "Key cần nhập lại trước khi kiểm thử.".

### data-testid
- Trang: `admin-ai-settings-page` (`main`), `nav-admin-ai-settings`, `ai-settings-loading`, `ai-settings-error`, `ai-settings-retry`, `ai-settings-limitation`, `ai-settings-reentry`.
- Base URL: `ai-base-url-block`, `ai-base-url-state` (`data-state` = not_set / set / needs_reentry), `ai-base-url-masked`, `ai-base-url-fingerprint`, `ai-base-url-form`, `ai-base-url-input`, `ai-base-url-save`, `ai-base-url-error` (`data-reason`).
- Key: `ai-key-block`, `ai-key-state` (`data-state`), `ai-key-masked`, `ai-key-model`, `ai-key-auth-header` (`data-value` = bearer / x-api-key), `ai-key-form`, `ai-key-token-input`, `ai-key-model-input`, `ai-key-auth-header-bearer`, `ai-key-auth-header-x-api-key`, `ai-key-save`, `ai-key-fetch-models`, `ai-key-model-suggestions` (`ul`; mục `button` có `data-model`, `aria-pressed`), `ai-key-models-message` (`role="status"`, `data-result`, `data-tone` = error / warning), `ai-key-error` (`data-error`), `ai-key-delete`, `ai-key-delete-dialog`, `ai-key-delete-confirm`, `ai-key-delete-cancel`.
- Kiểm thử: `ai-check-block`, `ai-check-run`, `ai-check-result` (`data-result`; `data-status` cho kết quả HTTP; `data-reason` cho unreachable; `data-model-listed` = true / false cho ok).

### Quyết định GATE 2 (orchestrator)
- Nhận mọi chỗ làm rõ của designer (8 lý do base URL thay vì 9 như D-8 ghi; nút Kiểm thử vô hiệu khi chưa đủ cấu hình; danh sách gợi ý luôn mở, không `datalist`; radio kiểu header luôn hiện).
- Nhận phần thêm ngoài AC: dòng "Kiểm thử lúc HH:mm", dòng gợi ý `pnpm -s litellm-check`, gợi ý so dấu vân, dòng giới thiệu, `IconKey`, trạng thái tải/lỗi tải trang. **Bỏ spinner** (phần tử mới chưa có trong `shared/ui`).
- Token: không thiếu.

## Ngoài phạm vi
- Một lần gọi ngắn `/v1/messages` để khẳng định model được phép (403) (Câu hỏi 3; đề xuất xét ở 069/072 hoặc story sau).
- Radio provider "API (LiteLLM)" / "Claude CLI" (071); trạng thái AI trên Tình trạng, `diagnose` (072).
- Xoá base URL; đổi base URL tạm để thử mà không lưu; nhập base URL không phải https.
- Lưu/hiện "kết quả kiểm thử gần nhất"; lịch sử kiểm thử.
- Theo `has_more`/phân trang của `/v1/models`; tự chọn model; tự kiểm thử sau khi lưu.
- Giới hạn tần suất bấm kiểm thử (chỉ admin; mỗi lần một request, nút bận khi đang chạy).
- Key member, trang Tài khoản (073); hướng dẫn lấy key (074).
- Đổi API 067 (giữ nguyên 4 route, `AiSettingsView`).

## Câu hỏi mở
Mỗi câu kèm **đề xuất mặc định** (orchestrator có uỷ quyền chọn mặc định).
- [x] 1. Đường gọi của nút kiểm thử khi 069 chưa có? **Mặc định: D-1 (a)** — port `AiGatewayModels` trong ai-secrets, adapter gọi hàm mới `listLiteLlmModels` ở entry phụ `@app/ai-core/anthropic-api` (client có rào của 064), fake trong harness; nới luật cho riêng `contexts/ai-secrets/infrastructure/` import riêng entry phụ. Lý do: không nhân đôi rào bảo vệ, cùng đường với 069, không chặn bởi 069.
- [x] 2. Lấy gợi ý model bằng token đang gõ (chưa lưu, gửi trong body `check`)? **Mặc định: có.** Lý do: API 067 bắt buộc model khi lưu key; không có cách này admin phải lưu model đoán rồi sửa. Base URL vẫn chỉ là base URL đã lưu.
- [x] 3. Thêm một lần gọi ngắn `/v1/messages` (tốn vài token) để khẳng định model được phép? **Mặc định: không ở 068**; dùng cảnh báo `modelListed=false`. Lý do: giữ cỡ S, story ghi "tuỳ chọn"; 069 (lỗi có kiểu, 403) và 072 (kiểm provider) là chỗ hợp hơn.
- [x] 4. Lỗi gateway trả 200 + `result` (không dùng 4xx/5xx cho kết quả kiểm thử)? **Mặc định: có.** Lý do: kiểm thử chạy đúng là thành công của request; 4xx/5xx dành cho lỗi của chính request (body sai, quyền).
- [x] 5. Thêm chủ đề đẩy `admin.aiSettings`? **Mặc định: có** (một dòng server + một dòng web, nhất quán 058/033). Cắt đầu tiên nếu phình.
- [x] 6. Timeout kiểm thử? **Mặc định: 15 giây cố định**, không chỉnh ở UI. Lý do: `/v1/models` rẻ; độ trễ 8–154 giây của gateway là ở lần gọi model, không phải liệt kê.
- [x] 7. Danh sách gợi ý: một trang, tối đa 500, không theo `has_more`? **Mặc định: có**; kiểm chứng phân trang ở AC-20.
- [x] 8. Kiểu header (Bearer / `x-api-key`) hiện thẳng trên form hay để dưới "Nâng cao"? **Mặc định: hiện ở dạng phụ, mặc định Bearer** (designer chốt vị trí). Lý do: 064 thấy cả hai chạy; người dùng hiếm khi đổi.
- [x] 9. 3xx (vd. SSO/proxy chuyển hướng) coi là `bad_response`, không theo redirect? **Mặc định: có.** Lý do: không gửi key tới host khác base URL.
- [x] 10. Lưu kết quả kiểm thử gần nhất? **Mặc định: không** (cần bảng/migration; 073 xét cho member).
- [x] 11. Nếu vượt cỡ S: tách 068a (ai-core + port + adapter + fake + route `check` + harness, không UI) / 068b (màn)? **Mặc định: không tách**, chỉ tách khi implementer báo vượt; cắt D-7 trước.
- [x] 12. Vị trí sidebar: "Cài đặt AI" là mục thứ ba, `/admin` vẫn mở Link mời? **Mặc định: có.**

## Kế hoạch implement
(Mỗi bước một commit `feat(ai-secrets): … (068)` / `feat(admin): … (068)`, kiểm bằng test của bước; `pnpm typecheck` xanh sau mỗi bước.)
1. **ai-core:** `listLiteLlmModels` trong `packages/ai-core/src/infrastructure/anthropic-api/litellm-probe.ts` + export ở `anthropic-api.ts`; test với `fetch` tiêm (AC-17 phần ai-core: URL, header hai kiểu, không retry, 3xx, body sai dạng, lỗi mạng, cắt 2000). `litellm-check` không đổi.
2. **Domain ai-secrets:** `domain/ai-connection.ts`: `aiConnectionResultOf`, `gatewayModelSuggestions`, kiểu `AiConnectionResult`, `GatewayUnreachable` (AC-18, AC-6 phần thuần).
3. **Port + use case:** `application/ai-gateway-models.port.ts`, contract `ai-gateway-models.contract.ts`, `CheckAiConnection` (tiền kiểm, chọn nguồn key, `modelListed`, timeout 15 s, signal, dòng CHECK) trong `application/check-ai-connection.ts`; dòng log ở `ai-secrets-line.ts` (AC-8, AC-9, AC-11, AC-19 phần dòng).
4. **Infrastructure + luật:** `infrastructure/anthropic-api-gateway-models.ts` (+ test fetch tiêm, chạy contract), `infrastructure/fake-ai-gateway.ts` (chạy contract); test kiến trúc mới cho import của ai-secrets (D-1).
5. **Composition root + harness:** lắp adapter thật/fake; `test-harness/ai-secrets.ts` thêm `POST|GET /__test__/ai-secrets/gateway`, `/reset` về kịch bản mặc định; `Harness.setAiGateway`, `Harness.aiGatewayCalls` trong `e2e/support/harness.ts`; bảng `docs/architecture/testing-harness.md`.
6. **HTTP + đẩy:** route `POST /api/admin/ai-settings/check` trong `server/ai/ai-settings-api.ts`; bảng `api-route.test.ts`; `ai-settings-api.test.ts` (AC-16, AC-19 phần HTTP); `admin.aiSettings` trong `route-signals.ts` + composition root + test (D-7).
7. **Web:** `apps/app/web/src/app/admin/ai-settings/` (trang, `api.ts`, `ai-settings-logic.ts` + test: copy cho mọi lý do/mã, quyết định trạng thái nút; hook tải lại khi focus như `use-members.ts`); route trong `admin/routes.ts`, mục nav trong `admin/tool.ts`; topic trong `change-feed/topics.ts`. Theo UI đã chốt ở bước design. Sau bước này e2e 068 phải xanh.
8. **Docs:** `docs/operations/README.md` (mục Kho bí mật AI: trang Cài đặt AI, dòng `CHECK` trong bảng log), `docs/spikes/diagnose.md` (bảng kiểm AC-20), `apps/app/src/CLAUDE.md` (bản đồ thư mục + luật import mới của ai-secrets), `docs/domain/bounded-contexts/ai-secrets.md` và `docs/domain/context-map.md` (bỏ chữ "draft 068" khi xong), `docs/spikes/litellm-messages-api.md` (dòng "068 dùng `listLiteLlmModels`").

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst viết spec: 20 AC, 12 câu hỏi mở kèm mặc định, Cần UI: có; thêm thuật ngữ (draft) vào ubiquitous language, ghi port/invariant/luật import (draft) vào `bounded-contexts/ai-secrets.md` và context map; không ADR |
| GATE 1 | 2026-12-11 | orchestrator duyệt theo uỷ quyền campaign: chọn mặc định cả 12 câu hỏi mở; spec approved |
| 2 Design + GATE 2 | 2026-12-11 | designer: canvas https://claude.ai/artifact/G7YfjZwQKHSEmJZTZwNnKi (19 artboard); orchestrator duyệt theo uỷ quyền, bỏ spinner; ghi mục UI |
| 3 Khoá hành vi + GATE 3 | 2026-12-11 | e2e-writer: `e2e/specs/068-ai-settings-page.spec.ts` 20 test (AC-1…AC-16), harness client `setAiGateway`/`aiGatewayCalls` (server `/__test__/ai-secrets/gateway` do implementer làm). Máy cloud không có Chromium → chưa chạy tại chỗ; typecheck + unit xanh. Orchestrator tự duyệt (campaign), `pnpm e2e:lock`; user đồng ý mở PR nháp để CI chạy e2e |
| 4 Implement | 2026-12-11 | implementer 2 lượt: bước 1–5 (9b71abc, 8f7f6f5, ac8462c, 9f22d1b, b897dd7), bước 6–8 (bd81133, 6470341, 1dfa12c). Typecheck + 3091 unit + lock check + build xanh tại chỗ; e2e chạy trên CI PR #36. Tự chọn: `data-result="app_error"` khi app không phản hồi; lỗi xoá key mượn câu "Không lưu được key, hãy thử lại." |
| 5 Verify | 2026-12-11 | CI PR #36 (361c65f): typecheck + 3091 unit + lock check xanh; e2e 315/316, 20/20 test 068 xanh. Test đỏ duy nhất: 063 AC-4 (hàng bảng thành viên cao 71px > 64) — đỏ y hệt trên `main` (run 48424509052, 045ddce), không thuộc 068 |
| 6 Review | 2026-12-11 | reviewer APPROVE, không must-fix; should-fix "gợi ý model cũ còn hiện khi đổi token/kiểu header" đã sửa (b3e2635); 4 nit để lại (id không phải chuỗi → bad_response cả lô; `postCheck` không huỷ khi rời trang; log `unreachable network` khi client huỷ; `savedSignature` lặp `keySignature`) |
| 7 Đóng | 2026-12-11 | Trạng thái done, roadmap ✅. Không chụp được màn thật (phiên cloud không có trình duyệt); e2e 20/20 xanh trên CI thay cho kiểm hình. Gộp vào PR #36 cuối campaign. Còn bảng kiểm tay AC-20 trên Windows |
