# 071 — Radio "API (LiteLLM)" / "Claude CLI": chọn provider dịch cấp app, áp cho mỗi lần chạy job, khoá cache theo provider + model

- Trạng thái: done
- Tool: translator (job dịch đổi provider) + platform (setting cấp app trên trang Cài đặt AI của khu Quản trị)
- Context: **Kho bí mật AI** (`contexts/ai-secrets/`: setting "provider AI của app", use case chọn/đọc, chặn xoá key khi đang dùng API; HTTP `server/ai/`); **Translation (phía app)** (`tools/translator/contexts/translation/`: worker chọn engine mỗi lần chạy job, dòng `[translate]` ghi provider); `composition-root.ts` (dựng engine theo provider, `EngineVersion` theo provider + model); web `apps/app/web/src/app/admin/ai-settings/`. Không đổi `packages/ai-core`; `packages/core-translate` không đổi API (chỉ dùng lại `AiTranslator`, `CachingTranslator`). Không migration
- Cần UI: **có** (khối mới trên trang `/admin/ai-settings` của 068 + trạng thái nút "Xoá key"; mục UI để trống chờ bước design, xem "Yêu cầu cho designer")

> **Nguồn:** `docs/product/roadmap.md` dòng 194 (cỡ S–M, phụ thuộc 070, 068); `docs/product/epics/claude-sdk-migration.md` mục 11.3 dòng 426 (cỡ **M**, phụ thuộc 069, 068), 3.1 T7 ("đổi provider không cần deploy; log ghi provider đã chạy"), 4 (hàng Cache: "quyết định khoá cache khi đổi provider"), 6.2 G16, 11.1 đường găng (070 → 071 → 072), 11.3 "Cổng dùng thật (M1)" (radio = đường quay về CLI), 11.6 ("Analyst 071: dịch lại toàn bộ khi đổi provider hay dùng lại cache"; "đổi radio khi job đang chạy: job chạy nốt"), 11.7 ("không nên cắt 071: radio = cơ chế rollback"), 11.8 ("radio đổi tức thì, áp cho job mới, job đang chạy chạy nốt"), Nhật ký GATE 2 (2026-12-09: radio cấp app, chỉ admin, "chuyển qua lại tức thì — cơ chế rollback"), 2026-12-10 (mỗi key một model → khoá cache gồm model), replan 2026-12-10 R6 (nhãn "API (LiteLLM)" / "Claude CLI"). Spec 069 D-8 (gán thẳng `ResolvedAiCredential` → `AiCredential` ở composition root; `resolve()` trả `ok:false` thì không gọi provider), Câu hỏi 6 (071 truyền `timeoutMs` theo cấu hình), 7 (071 kiểm `AiCredentialSource` trước), 10 (khoá cache dùng model của key). Spec 070 D-1 (`AiTranslator` dùng lại cho job), D-5 (`timeoutSeconds`/`maxInputChars` của cấu hình CLI cho cả hai phía), "Cần kiểm chứng" 3–4 (`max_tokens`, độ trễ lùi). Spec 068 (trang, `data-testid`, chủ đề đẩy `admin.aiSettings`, harness `ai-secrets/*`, canvas https://claude.ai/artifact/G7YfjZwQKHSEmJZTZwNnKi). Spec 067 (`AiCredentialSource`, Câu hỏi 7: key thuộc `app`). Spec 066 Phản biện 4 (`concurrency` của cấu hình CLI: 071 xét lại). ADR-0009 (khoá cache), ADR-0012 (retry/`not_configured`), ADR-0039, ADR-0040, ADR-0041.

## User story
Là admin, tôi muốn chọn trên trang Cài đặt AI giữa **"Claude CLI"** và **"API (LiteLLM)"** làm cách app gọi model khi dịch, có hiệu lực cho mỗi lần chạy job bắt đầu sau khi đổi mà không cần khởi động lại hay deploy, để bật API sau khi parity (070) đạt và quay về Claude CLI ngay khi thấy lạ, mà không phải dịch lại những gì đã dịch và không bao giờ trộn bản dịch của hai provider (hay hai model) trong cache.

## Hiện trạng (đọc repo ngày 2026-12-11)
- **Job dịch luôn chạy Claude CLI.** Nhánh thật: `buildRealTranslator` = `CachingTranslator({ inner: ClaudeCliTranslator(configPath), engineVersion: () => claudeCliEngineVersion(configPath) })`, dựng **một lần** lúc khởi động, truyền vào `TranslationWorker` qua `deps.translator` (`composition-root.ts` ~dòng 757, 919–942). Nhánh fake: `CachingTranslator({ inner: ScriptedTranslator(FakeTranslator), engineVersion: () => ({ promptVersion: "fake/1", configuredModel: "" }) })`.
- **Worker** (`translation-worker.ts`): mỗi lần chạy job gọi `translator.translate(request, { signal })` đúng một lần (chia lô nằm trong translator → mọi lần gọi con của một job đi cùng một engine). Lỗi `TranslationFailure.reason` → `JobErrorCode`; `not_configured` → `wait` `retryMaxDelaySec` (mặc định 1800 giây), **trừ lại** lượt thử, không bao giờ `failed` (`retry-decision.ts`). Dòng log `formatTranslateLine` (`translate-line.ts`): `[translate] OK|RETRY|FAIL|WAIT|SKIP|CANCEL job=… …`, không có provider.
- **Khoá cache** (`translation-cache-key.ts`, ADR-0009): `sourceHash` + `direction` + `glossaryVersion` + `promptVersion` + `configuredModel`; bảng `translation` khoá duy nhất 5 cột (`sqlite-translation-cache.ts`). `claudeCliEngineVersion` = `{ promptVersion: CLAUDE_CLI_PROMPT_VERSION ("claude-cli/p1"), configuredModel: extractConfiguredModel(args) }`.
- **070 đã có sẵn** `AiTranslator({ provider, maxInputChars, credential?, timeoutMs? })` trong `core-translate` (cùng prompt, chia lô, kiểm tra chặt; lý do gateway → `process_failed` + `detail`) và cách dựng phía API trong `buildParityTranslators` / `parityApiProviderOptions` (`AnthropicApiProvider({ defaultTimeoutMs: timeoutSeconds × 1000, maxOutputTokens? })`).
- **Kho bí mật AI** (067/068): `ResolveAiCredential` (`AiCredentialSource.resolve("app")`, đọc lại mỗi lần, không cache) → `{ token, baseUrl, model, authHeader }` hoặc `key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry`. API `GET /api/admin/ai-settings` (e2e 067 khoá **đúng nguyên dạng** `{ baseUrl, appKey }`, `e2e/specs/067-ai-secret-store.spec.ts:51`), `PUT …/base-url`, `PUT|DELETE …/app-key`, `POST …/check`. Mọi route ghi 2xx của tool `admin` phát `admin.aiSettings` (`route-signals.ts`); web map chủ đề → query key `["admin", "ai-settings"]` (TanStack invalidate theo tiền tố).
- **`SettingStore`** (`shared/ports`, bảng `setting`): khoá mẫu `^[a-z]+\.[A-Za-z0-9_.-]{1,100}$` (tiền tố chỉ chữ thường, không gạch nối), vd. `translation.queuePaused`. Harness `/reset` xoá mọi bảng.
- **Harness:** `POST /__test__/translator/failures|hold|release|outputs`, `/translate`, `/translate/start`; `POST /__test__/ai-secrets/master-key { state: lost|corrupt }` (không phát tín hiệu đẩy), `POST|GET /__test__/ai-secrets/gateway`. Chưa có cách quan sát lần gọi engine theo provider.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 070 là cổng chất lượng; 071 nối provider vào job thật và là đường quay về (không nên cắt, epic 11.7); 072 hiện provider trên `diagnose`/Tình trạng. 071 không vẽ trước 072 (Tình trạng, bản ghi lần gọi engine không đổi).
2. **"Job mới" phải định nghĩa theo lần chạy, không theo lúc tạo job.** Nếu provider gắn lúc tạo job thì job xếp hàng hay chờ thử lại từ trước khi admin bấm "Claude CLI" vẫn chạy API: radio không còn là cơ chế rollback. Đề xuất (D-2): provider đọc **lúc một lần chạy job bắt đầu** (mỗi lần thử, kể cả thử lại); lần chạy đang dở chạy nốt bằng engine đã chọn (Câu hỏi 2).
3. **Credential có thể mất sau khi đã chọn API** (khoá chủ mất/hỏng → `needs_reentry`; xảy ra không cần admin thao tác). Không được âm thầm rơi sang CLI (đổi đường tính tiền, đổi dữ liệu đi đâu mà admin không biết) và không được đốt lượt thử. Đề xuất (D-4): lần chạy job → `TranslationFailure("not_configured", …, detail = lý do)` → job **chờ** như CLI cấu hình hỏng (ADR-0012), không gọi provider (069 D-8); trang hiện cảnh báo (Câu hỏi 3).
4. **"Chọn API khi kho chưa có key hợp lệ → từ chối" cần định nghĩa "hợp lệ".** Kho không lưu kết quả kiểm thử (068 Phản biện 12). Đề xuất: hợp lệ = `resolve("app")` trả `ok` (base URL và key đều `set`, mở được); **không** bắt buộc đã bấm Kiểm thử hay đã chạy parity (khuyến nghị bằng copy) (Câu hỏi 4).
5. **Xoá key khi đang chọn API** để lại app ở trạng thái "API mà không có key": mọi job chờ 30 phút. Đề xuất (D-5): chặn `DELETE …/app-key` bằng `409 provider_in_use` khi provider = `anthropic-api`; UI vô hiệu nút kèm lý do. Đổi hành vi một route đã có của 067, nhưng chỉ khi provider = API (không có ở e2e đã khoá của 067/068) (Câu hỏi 5).
6. **Khoá cache gồm provider + model (G16) mà không migration.** Thêm cột vào bảng `translation` = dựng lại bảng (khoá duy nhất 5 cột, SQLite không đổi ràng buộc bằng `ALTER`) + đổi kiểu công khai `TranslationCacheKey`/`EngineVersion` của `core-translate` (tool dịch chat). Đề xuất (D-6): giữ 5 cột, mã hoá provider vào `configuredModel` cho provider khác `claude-cli` (`anthropic-api:<model của key>`); phía CLI **không đổi** → không dịch lại gì khi deploy, quay về CLI trúng lại cache cũ. ADR mới (ADR-0042, Proposed) vì dòng cache đã ghi là khó đảo ngược (Câu hỏi 6).
7. **"Dịch lại toàn bộ khi đổi provider hay dùng lại cache" (epic 11.6).** Đề xuất (D-7): **không** dịch lại gì khi đổi radio; bản dịch hiện hành giữ nguyên; chỉ nội dung mới/đổi/Dịch ngay đi qua provider đang chọn. Cache tách theo provider + model nên không dùng chéo (đúng ý G16); không phát sinh chi phí token khi đổi qua lại (Câu hỏi 8).
8. **Không được thêm trường vào `GET /api/admin/ai-settings`**: e2e 067 khoá dạng `toEqual({ baseUrl, appKey })`. Đề xuất (D-3): route riêng `GET|PUT /api/admin/ai-settings/provider`.
9. **Fake phải quan sát được provider.** Hai fake hiện cùng trả "[vi] …" nên UI không phân biệt được. Đề xuất (D-9): nhánh fake dùng chung `ScriptedTranslator` cho cả hai provider (để `failures`/`hold` của harness chạy với cả hai) bọc bằng lớp ghi lần gọi engine theo provider; harness mới `GET /__test__/translator/engine-calls`. Đường `AnthropicApiProvider` thật khoá bằng test wiring với `fetch` giả (như 070 AC-17).
10. **Tham số engine cho API.** `maxInputChars`, `timeoutSeconds` lấy từ cấu hình CLI như 070 (số parity áp được); `concurrency` của cấu hình CLI giữ cho cả hai provider (066 Phản biện 4: xét lại ở 077); `maxOutputTokens` = mặc định provider 16 384 (chờ 070 "Cần kiểm chứng" 3). Hệ quả: cấu hình CLI hỏng thì job API cũng `not_configured` (Câu hỏi 9).
11. **Cỡ:** roadmap S–M, epic M. Việc: setting + 2 use case + 2 route + chặn xoá (S); bộ chọn engine ở composition root + worker + `EngineVersion` + log (S–M); fake + harness (S); khối UI (S); docs. **Đề xuất M**, sửa dòng roadmap thành M (phụ thuộc 069, 068, 070 đều ✅). Đường cắt nếu phình, theo thứ tự: (a) AC-8 e2e → chỉ unit AC-13 + wiring AC-12; (b) AC-5 (trang cũ bị server từ chối) → chỉ unit AC-4; (c) cảnh báo trên trang ở AC-9 (giữ phần job chờ, không rơi sang CLI); (d) chặn xoá key (AC-10) → cho xoá, job chờ `not_configured` như AC-9. Không cắt: D-2 (theo lần chạy), D-4 (không rơi sang CLI), D-6 (khoá cache), AC-6, AC-7 (rollback).
12. **Lệch nhỏ roadmap ↔ epic:** roadmap ghi phụ thuộc 070, 068; epic ghi 069, 068. Cả ba đã ✅; đề xuất roadmap ghi "069, 070, 068", cỡ M.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Setting "provider AI của app" thuộc Kho bí mật AI
- Giá trị `AiProviderId` = `claude-cli` | `anthropic-api` (khai ở domain của ai-secrets; trùng giá trị `AiProvider.id` của AI core, không import AI core). Nhãn hiển thị: "Claude CLI" / "API (LiteLLM)".
- Lưu ở `SettingStore`, khoá **`ai.provider`** (tiền tố `ai`: mẫu khoá không cho gạch nối), giá trị là chuỗi id. Vắng hoặc giá trị lạ → `claude-cli` (mặc định an toàn, AC-14). Không migration, không bảng mới.
- Lý do đặt ở ai-secrets (Câu hỏi 1): setting cấp app trên cùng trang, kiểm hợp lệ cần `AiCredentialSource` của cùng context, route nằm ở `server/ai/` (nền tảng không import tool), 072 và prompt-coach đọc cùng chỗ. Translation (phía app) chỉ thấy port của mình (D-2).
- Use case (application của ai-secrets):
  - `GetAiProvider.read()` → `AiProviderView` = `{ provider: AiProviderId, api: { available: true } | { available: false, reason: CredentialUnavailableReason } }` (`reason` theo thứ tự của `resolve`: base URL trước, key sau — khớp 068).
  - `SelectAiProvider.select(provider, by)` → `ok` (view mới) | `provider_unavailable(reason)` khi chọn `anthropic-api` mà `resolve("app")` không `ok`. Chọn `claude-cli` luôn được, kể cả kho trống. Chọn lại giá trị đang có → `ok`, vẫn ghi log. Kiểm và ghi **đồng bộ, không `await` giữa hai bước** (không đan xen với xoá key).
  - `DeleteAppAiKey.delete(by)` → thêm kết quả `provider_in_use` khi provider = `anthropic-api` (D-5).
- Log (hàm ở `ai-secrets-line.ts`, chỉ mã): `[ai-secrets] PROVIDER_SET by=<userId> provider=<id>`, `[ai-secrets] PROVIDER_REJECTED by=<userId> reason=<lý do>`, `[ai-secrets] KEY_DELETE_REJECTED owner=app by=<userId> reason=provider_in_use`. Không model, base URL, token.

### D-2. Engine chọn theo **mỗi lần chạy job** (Translation phía app)
- Port mới của Translation phía app: `TranslationEngineSelector.select(): SelectedTranslationEngine` = `{ provider: TranslationProviderId; translator: Translator }` (`TranslationProviderId` khai lại ở domain của Translation phía app, cùng giá trị; context không import ai-secrets). Worker thay `deps.translator` bằng `deps.engines: TranslationEngineSelector`.
- Worker gọi `select()` **ngay trước** `translator.translate(...)` của mỗi lần chạy job (sau bước bỏ job `skip`), giữ `{ provider, translator }` tới hết lần chạy. Hệ quả: lần chạy đang dở chạy nốt bằng engine đã chọn (đổi radio không chạm `AbortController` của job); job xếp hàng, job chờ thử lại và lần thử lại đều đọc provider lúc bắt đầu chạy.
- Composition root cài selector (không ở context): đọc `GetAiProvider` (hoặc đọc thẳng setting qua cùng hàm thuần) mỗi lần `select()`:
  - `claude-cli` → `CachingTranslator({ inner: ClaudeCliTranslator(configPath), engineVersion: () => claudeCliEngineVersion(configPath) })` (như hôm nay).
  - `anthropic-api` → `resolve("app")`; `ok:false` → translator luôn ném `TranslationFailure("not_configured", <câu cố định>, <reason>)`, **không** bọc cache, **không** dựng provider (D-4). `ok:true` → đọc cấu hình CLI (`loadCliConfig`; lỗi → `not_configured` như CLI) → `CachingTranslator({ inner: AiTranslator({ provider: new AnthropicApiProvider({ defaultTimeoutMs: timeoutSeconds × 1000 }), maxInputChars, credential }), engineVersion: () => apiEngineVersion(credential.model) })`. `credential` = gán thẳng `ResolvedAiCredential` (069 D-8). Dùng lại hàm tuỳ chọn provider của 070 (`parityApiProviderOptions` hoặc tách hàm chung) để job và parity cùng tham số.
  - Không cache selector hay credential giữa hai lần chạy: thay key/model/base URL có hiệu lực ở lần chạy kế tiếp, không restart.

### D-3. HTTP (tool `admin`, `Cache-Control: no-store`, JSON lỗi như 067)

| Method | Path | access | Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/admin/ai-settings/provider` | read | – | 200 `AiProviderView` |
| PUT | `/api/admin/ai-settings/provider` | write | `{ provider: "claude-cli" \| "anthropic-api" }` (strict) | 200 `AiProviderView` · 400 `{ error: "invalid_input" }` · 409 `{ error: "provider_unavailable", reason }` |
| DELETE | `/api/admin/ai-settings/app-key` (đã có) | write | – | 204 như cũ · **mới** 409 `{ error: "provider_in_use" }` khi provider = `anthropic-api` |

- `GET /api/admin/ai-settings` **không đổi dạng** (e2e 067). PUT 2xx phát `admin.aiSettings` qua cơ chế có sẵn → trang của admin khác tải lại; web đặt query key con của `["admin", "ai-settings"]` để invalidate theo tiền tố (không thêm chủ đề).
- 401/403/415 của guard như 067 (member → 403).

### D-3b. Copy, state, testid → bước design (xem "Yêu cầu cho designer").

### D-4. API đang chọn mà credential không dùng được lúc chạy job
- `not_configured` với `detail` = `key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry` → `retryDecision` hiện có: `wait` 1800 giây, trừ lại lượt thử, không `failed`, không gọi engine nào, **không** rơi sang CLI. Job chạy lại khi tới giờ (hoặc admin bấm Dịch ngay / thử lại theo cơ chế có sẵn) và đọc provider lúc đó (D-2) → admin chọn "Claude CLI" là đường ra.
- Trang hiện cảnh báo khi `provider = anthropic-api` và `api.available = false` (AC-9).

### D-5. Chặn xoá key khi đang dùng API
- `DeleteAppAiKey` kiểm provider đồng bộ trước khi xoá; `anthropic-api` → `provider_in_use`, key giữ nguyên. Đổi base URL/thay key/đổi model khi đang chọn API vẫn được (có hiệu lực ở lần chạy kế tiếp; đổi model → cache tách, D-6). UI vô hiệu "Xoá key" kèm lý do khi provider = API.

### D-6. `EngineVersion` theo provider + model (ADR-0042)
- Hàm thuần (Translation phía app, hoặc composition root; implementer chọn chỗ, không đổi `core-translate`): `apiEngineVersion(model) = { promptVersion: CLAUDE_CLI_PROMPT_VERSION, configuredModel: "anthropic-api:" + model }`; phía CLI giữ `claudeCliEngineVersion` nguyên văn.
- Tính chất cần khoá (AC-13): khoá CLI hôm nay không đổi (dòng cache cũ vẫn trúng); CLI ≠ API cùng text; API model A ≠ API model B; cùng provider + model → bằng nhau. Base URL **không** vào khoá (Câu hỏi 7). Fake: CLI `{ "fake/1", "" }`, API `{ "fake/1", "anthropic-api:" + model }`.
- Va chạm lý thuyết: cờ `--model` của CLI có giá trị bắt đầu bằng `anthropic-api:` (không có model thật nào tên vậy). Ghi trong ADR, không chặn.

### D-7. Không dịch lại khi đổi provider
- Đổi radio không tạo job, không xoá cache, không đổi `content_translation`. Quay về CLI: nội dung đã dịch bằng CLI trước đó trúng cache CLI (không tốn lần gọi). Nội dung đã dịch bằng API vẫn hiển thị bản API cho tới khi nội dung đổi hoặc được dịch lại; `content_translation.model` giữ model gateway báo (đã có).

### D-8. Dòng `[translate]` ghi provider
- `TranslateOutcome` các loại `ok | retry | fail | wait | cancel` thêm `provider`; `formatTranslateLine` **nối cuối** ` provider=<claude-cli|anthropic-api>` (giữ thứ tự trường cũ cho ai đang đọc log). `skip`, `storage`, `internal` không có (chưa chọn engine). Không ghi model, base URL, key, `detail` của credential. Bản ghi lần gọi engine (009) không đổi (072).

### D-9. Fake + harness
- Nhánh fake: selector dùng setting thật (SQLite trong bộ nhớ) + `ResolveAiCredential` thật (khoá chủ giả), engine của **cả hai** provider là lớp ghi `RecordingEngine(provider, model)` bọc **cùng** `ScriptedTranslator(FakeTranslator)` (failures/hold/outputs của harness áp cho cả hai), trong `CachingTranslator` với `EngineVersion` fake theo D-6. Credential không dùng được → `not_configured` như nhánh thật.
- `GET /__test__/translator/engine-calls` → `{ calls: [{ provider: "claude-cli" | "anthropic-api", model: string | null }] }` theo thứ tự, ghi **khi engine được gọi** (lần trượt cache), trước `hold`; `model` = model của key cho API, `null` cho CLI. Không token, không URL. `/reset` xoá. Fixture `Harness.translatorEngineCalls()` (trả mảng `calls`). Không phát tín hiệu đẩy. Bảng trong `docs/architecture/testing-harness.md`.
  - Làm rõ (e2e-writer, bước 3): ghi **trước** cả lỗi nạp bằng `POST /__test__/translator/failures` (lần gọi bị làm lỗi vẫn là một phần tử, AC-7); lần trúng cache toàn bộ không ghi (AC-8); credential không dùng được (`not_configured` trước khi dựng/gọi engine) không ghi (AC-9). Route là GET JSON (`content-type: application/json`), chưa có thì fixture throw.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; `URL` = `https://litellm.corp-test.local`, `TOKEN` = `sk-test-0123456789abcdefWXYZ` (như 068); "đủ cấu hình" = base URL `URL` + key `TOKEN` model `team-default` đã lưu (qua API 067 hoặc trang 068); "dịch một issue" = `seedIssues` → `runPoll()` → `runTranslation()`. Copy hiển thị chốt ở bước design; AC kiểm theo `data-testid` và ý chính.

```gherkin
Scenario: AC-1 Mặc định là Claude CLI
  Given app vừa reset, admin mở /admin/ai-settings
  Then khối provider hiện, lựa chọn "Claude CLI" được chọn (ai-provider-state data-value="claude-cli")
  And lựa chọn "API (LiteLLM)" bị vô hiệu, lý do hiện ngay (ai-provider-unavailable data-reason="base_url_not_set")
  When dịch một issue
  Then engine-calls = [{ provider: "claude-cli", model: null }] và bản dịch hiện trên trang issue

Scenario Outline: AC-2 Chưa đủ cấu hình thì không chọn được API, lý do theo thứ tự base URL rồi key
  Given <cấu hình>
  When admin mở /admin/ai-settings
  Then lựa chọn "API (LiteLLM)" bị vô hiệu, ai-provider-unavailable data-reason="<reason>"
  And ai-provider-state vẫn "claude-cli"
  Examples:
    | cấu hình                                              | reason                 |
    | chưa có gì                                            | base_url_not_set       |
    | có base URL, chưa có key                              | key_not_set            |
    | đủ cấu hình rồi khoá chủ giả mất (ai-secrets/master-key lost) | base_url_needs_reentry |

Scenario: AC-3 Chọn API khi đủ cấu hình, có hiệu lực cho job kế tiếp không cần khởi động lại
  Given đủ cấu hình, admin mở /admin/ai-settings ở hai trang (hai context trình duyệt cùng admin)
  When ở trang thứ nhất admin chọn "API (LiteLLM)"
  Then ai-provider-state = "anthropic-api" ở trang thứ nhất, và ở trang thứ hai mà không tải lại
  And sau khi tải lại vẫn là "anthropic-api"
  When dịch một issue
  Then engine-calls = [{ provider: "anthropic-api", model: "team-default" }] và bản dịch hiện trên trang issue

Scenario: AC-4 Server từ chối chọn API khi credential không dùng được
  Given lần lượt: kho trống / chỉ có base URL / đủ cấu hình nhưng mất khoá chủ
  When PUT /api/admin/ai-settings/provider { provider: "anthropic-api" }
  Then 409 { error: "provider_unavailable", reason } với reason lần lượt base_url_not_set / key_not_set / base_url_needs_reentry
  And GET …/provider vẫn trả provider "claude-cli"; log có "[ai-secrets] PROVIDER_REJECTED by=<id> reason=<reason>", không có token, base URL, host, model
  And PUT { provider: "claude-cli" } luôn 200 kể cả kho trống; chọn lại giá trị đang có → 200
  And body sai (thiếu provider, giá trị lạ "agent-sdk", trường thừa, không JSON) → 400 { error: "invalid_input" }
  And member gọi GET/PUT → 403; mọi response của handler có Cache-Control: no-store

Scenario: AC-5 Trang cũ chọn API sau khi credential mất thì hiện lý do của server
  Given đủ cấu hình, admin mở /admin/ai-settings (lựa chọn API đang bật được)
  And khoá chủ giả mất qua harness (không phát tín hiệu đẩy, trang không tự tải lại)
  When admin chọn "API (LiteLLM)"
  Then ai-provider-error hiện với data-error="provider_unavailable" data-reason="base_url_needs_reentry"
  And ai-provider-state vẫn "claude-cli"; sau đó lựa chọn API bị vô hiệu kèm lý do (trang đọc lại)

Scenario: AC-6 Lần chạy đang dở chạy nốt bằng provider cũ, lần chạy sau dùng provider mới
  Given đủ cấu hình, provider "claude-cli", issue A đã seed và poll
  And harness hold, startTranslation (job của A đang chạy; engine-calls = [claude-cli])
  When admin chọn "API (LiteLLM)" (thành công khi job đang chạy)
  And harness release, runTranslation
  Then bản dịch của A hiện; engine-calls vẫn chỉ [claude-cli]
  When seed issue B mới, runPoll, runTranslation
  Then engine-calls = [claude-cli, anthropic-api]

Scenario: AC-7 Quay về CLI: lần thử lại sau khi đổi chạy bằng CLI
  Given đủ cấu hình, provider "anthropic-api"
  And harness failTranslations(1, "process_failed")
  When dịch một issue
  Then báo cáo dịch retried = 1; engine-calls = [anthropic-api]
  When admin chọn "Claude CLI", đồng hồ harness qua giờ thử lại, runTranslation
  Then bản dịch hiện; engine-calls = [anthropic-api, claude-cli]

Scenario: AC-8 Cache tách theo provider và model; quay về CLI trúng cache cũ
  Given đủ cấu hình (model "team-default"), provider "claude-cli"
  And issue A (title T, body X tiếng Nhật) đã dịch: engine-calls có 1 phần tử
  When chọn "API (LiteLLM)", dịch issue B có title T, body X
  Then engine-calls thêm { anthropic-api, "team-default" } (không trúng cache CLI)
  When đổi model của key thành "team-other" (giữ key), dịch issue C có title T, body X
  Then engine-calls thêm { anthropic-api, "team-other" }
  When chọn "Claude CLI", dịch issue D có title T, body X
  Then engine-calls không thêm phần tử nào và bản dịch của D hiện (trúng cache CLI của A)

Scenario: AC-9 API đang chọn mà credential mất: job chờ, không rơi sang CLI, trang cảnh báo
  Given đủ cấu hình, provider "anthropic-api", rồi khoá chủ giả mất
  When dịch một issue
  Then engine-calls = []; issue chưa có bản dịch; job ở trạng thái chờ (không failed)
  When admin mở /admin/ai-settings
  Then ai-provider-state = "anthropic-api" và ai-provider-warning hiện với data-reason="base_url_needs_reentry"
  When admin chọn "Claude CLI", đồng hồ harness qua giờ chờ, runTranslation
  Then bản dịch hiện; engine-calls = [claude-cli]

Scenario: AC-10 Không xoá được key khi đang dùng API
  Given đủ cấu hình, provider "anthropic-api", admin mở /admin/ai-settings
  Then nút "Xoá key" (ai-key-delete) bị vô hiệu và ai-key-delete-blocked giải thích phải chuyển về Claude CLI trước
  And DELETE /api/admin/ai-settings/app-key → 409 { error: "provider_in_use" }; key vẫn "Đã lưu"; log "[ai-secrets] KEY_DELETE_REJECTED owner=app by=<id> reason=provider_in_use"
  When admin chọn "Claude CLI"
  Then nút "Xoá key" bật lại và xoá được như 068

Scenario: AC-11 Dòng log ghi provider, không lộ bí mật
  Then formatTranslateLine cho ok/retry/fail/wait/cancel kết thúc bằng " provider=claude-cli" hoặc " provider=anthropic-api", phần trước không đổi so với hôm nay
  And skip/storage/internal không có provider
  And worker truyền đúng provider của engine đã chọn cho lần chạy đó (cả khi lỗi, chờ, huỷ)
  And dòng [translate] và [ai-secrets] PROVIDER_* không chứa token, base URL, host, model, detail credential

Scenario: AC-12 Composition root nhánh thật chọn engine cho mỗi lần chạy job
  Given dataDir tạm có app.db đủ migration, kho có CRED (khoá chủ file), cấu hình CLI trỏ fake-claude-cli.mjs, fetch giả cho AnthropicApiProvider
  When provider "claude-cli" và worker chạy một job
  Then fake CLI được spawn, fetch giả 0 lần
  When chọn "anthropic-api" (không dựng lại deps) và chạy job kế tiếp
  Then fetch giả nhận POST <CRED.baseUrl>/v1/messages với model CRED.model, header xác thực theo CRED.authHeader; fake CLI không spawn
  And AnthropicApiProvider dựng với defaultTimeoutMs = timeoutSeconds × 1000, AiTranslator với maxInputChars của cấu hình CLI
  When thay model của key rồi chạy job kế tiếp
  Then request mang model mới (không restart)
  When khoá chủ mất rồi chạy job kế tiếp
  Then TranslationFailure not_configured với detail "key_needs_reentry" hoặc "base_url_needs_reentry"; fetch giả và fake CLI đều 0 lần; job wait, attempts không tăng

Scenario: AC-13 EngineVersion theo provider + model
  Then EngineVersion của claude-cli với cùng cấu hình bằng đúng giá trị hôm nay ({ "claude-cli/p1", extractConfiguredModel(args) })
  And apiEngineVersion("corp/Fast") = { "claude-cli/p1", "anthropic-api:corp/Fast" }
  And cacheKeyString cùng text khác nhau giữa claude-cli và anthropic-api, giữa hai model API; bằng nhau khi cùng provider + model

Scenario: AC-14 Setting vắng hoặc lạ coi là Claude CLI; route đọc
  Given setting "ai.provider" vắng / bằng "agent-sdk"
  Then GET /api/admin/ai-settings/provider trả provider "claude-cli" và selector chọn engine CLI
  And GET trả { provider, api: { available: true } } khi đủ cấu hình, { available: false, reason } khi không
  And GET /api/admin/ai-settings giữ nguyên dạng { baseUrl, appKey } (e2e 067, 068 xanh không sửa)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-3, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10 (phần UI), lỗi mạng (state 6) | e2e (đã khoá) | `e2e/specs/071-ai-provider-switch.spec.ts` |
| AC-1–3, AC-5, AC-9, AC-10 (phần state của khối: state 1–6, chặn Xoá key), state 7 (`ai-key-delete-error`, `keyErrorMessage("provider_in_use")`), query provider là con của `["admin", "ai-settings"]` | unit logic web | `apps/app/web/src/app/admin/ai-settings/ai-provider-logic.test.ts` |
| AC-4, AC-10 (use case: `provider_in_use`, log), AC-14 (setting vắng/lạ) | unit use case + domain | `apps/app/src/contexts/ai-secrets/application/ai-provider.test.ts`, `apps/app/src/contexts/ai-secrets/domain/ai-provider.test.ts` |
| AC-4, AC-10 (409, `no-store`), AC-14 (route; `GET /api/admin/ai-settings` giữ dạng) | unit route `app.request` | `apps/app/src/server/ai/ai-settings-api.test.ts` ("071 …"), `apps/app/src/server/api-route.test.ts` (bảng route) |
| AC-6, AC-7, AC-8, AC-9 (nhánh fake + harness: engine theo provider, model của key, cache tách, lỗi nạp áp cho API, `not_configured` không ghi, `/reset` xoá) | unit harness (`buildDeps("fake")` + `/__test__/*`) | `apps/app/src/test-harness/routes.test.ts` ("071 D-9 …"), `apps/app/src/tools/translator/test-harness/recording-engine.test.ts` |
| AC-11 | unit | `apps/app/src/tools/translator/contexts/translation/application/translate-line.test.ts`, `translation-worker.test.ts` (mục 071 AC-11) |
| AC-12 | test wiring (nhánh thật, không mạng) | `apps/app/src/translation-engine-selector.wiring.test.ts` |
| AC-13 | unit | `apps/app/src/tools/translator/contexts/translation/domain/engine-version.test.ts` |
| Luật phụ thuộc (context không import Kho bí mật AI/AI core phía API) | test kiến trúc | `apps/app/src/architecture.test.ts` (L14) |
| e2e đã khoá 067, 068 | e2e có sẵn, không sửa | `e2e/specs/067-ai-secret-store.spec.ts`, `e2e/specs/068-ai-settings-page.spec.ts` |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã sửa, đánh dấu draft 071): **Provider AI của app** (`AiProviderId`, setting `ai.provider`), **Chọn provider** (`SelectAiProvider`, `provider_unavailable`), **Engine của lần chạy job** (`TranslationEngineSelector`, `SelectedTranslationEngine`), **Khoá cache theo provider** (`apiEngineVersion`, `configuredModel` = `anthropic-api:<model>`). Sửa mục `EngineVersion`, `configuredModel`.
- Aggregate / invariant / event: không aggregate, không event, không migration. Invariant mới: (ai-secrets) chỉ chọn `anthropic-api` khi `resolve("app")` ok; không xoá key của app khi đang chọn `anthropic-api`; kiểm và ghi không đan xen. (Translation phía app) engine chọn một lần cho mỗi lần chạy job, không đổi giữa chừng; credential không dùng được → `not_configured`, không gọi engine nào, không rơi sang provider khác. (Cache) khoá CLI không đổi; provider khác CLI có không gian khoá riêng theo model (→ `bounded-contexts/ai-secrets.md`, `bounded-contexts/translation.md`, đã sửa).
- Port mới hoặc đổi: `TranslationEngineSelector` (Translation phía app, thay `deps.translator` của worker); ai-secrets dùng `SettingStore` (kernel). `AiProvider`, `Translator`, `TranslationCache`, `EngineVersion` không đổi.
- ADR cần viết: **ADR-0042** (nháp, Proposed) — provider dịch cấp app chọn theo từng lần chạy job, không rơi sang provider khác, khoá cache theo provider + model mã hoá trong `configuredModel`. Bổ sung, không thay ADR-0009.

## UI (nếu có)
- **Canvas:** https://claude.ai/artifact/RJrXwjpZgFDgkNCWizVGXR ("071 Chọn provider AI", 15 artboard; artboard `<url>#artboard-<tên>`). Canvas 068 không đổi. Stylesheet là `app.css` của 068 cộng các lớp `.choice*`.
- **Artboard:** `Main`, `ApiSelected`, `Unconfigured`, `ApiCredentialLost`, `Dark`, `Narrow720` (trang đầy đủ); `UnavailableKeyNotSet`, `UnavailableBaseUrlReentry`, `UnavailableKeyReentry`, `Pending`, `ErrorUnavailable`, `ErrorGeneric`, `WarningKeyReentry` (khối provider); `KeyDeleteBlocked`, `DeleteInUse`.
- **Vị trí:** khối thẻ (`.card`) mới đặt sau các Notice của 068 (Notice "Cần nhập lại" nếu có, Notice "Giới hạn"), trước khối Base URL.
- **Bố cục khối:** `section` `ai-provider-block` (`aria-labelledby` → h2 `t-title-section`) + StatusBadge `ai-provider-state` (`data-value` = giá trị server đã lưu, không đổi khi đang gửi; tông `neutral`, `warning` khi đang dùng API mà credential không dùng được). Thứ tự: Notice cảnh báo (chỉ state 4) → câu hiệu lực (`lead t-meta`) → `fieldset.choices` (tối đa 560px, `legend` chỉ cho trình đọc màn hình, `aria-describedby` → câu hiệu lực và câu lỗi) → dòng đang gửi hoặc câu lỗi → gợi ý parity (chỉ khi đang dùng CLI và không gửi).
- **Lựa chọn:** mỗi lựa chọn là `label.choice` (viền `--border`, bo `--radius-md`, padding `--space-3`) gồm `input type="radio" name="ai-provider"` (`value` = id), tên `t-body-strong`, mô tả `t-meta` `--ink-muted`, câu lý do vô hiệu nếu có. Đang chọn: `data-selected="true"`, viền `--ai`, nền `--ai-soft`. Vô hiệu: `data-disabled="true"`, tên `--ink-muted`. Style theo `data-*`, không dùng `:has`.
- **State:** (1) CLI, API chọn được: có gợi ý parity. (2) CLI, API vô hiệu: radio API `disabled` + `aria-describedby` → `ai-provider-unavailable` trong hàng API. (3) Đang dùng API: không gợi ý parity; khối Key: nút `ai-key-delete` `disabled` + `aria-describedby` → dòng `ai-key-delete-blocked` (`lead t-meta`) dưới mô tả khối Key. (4) API, credential không dùng được: Notice `warning` `ai-provider-warning` (`role="status"`) đầu khối; API vẫn được chọn, CLI bấm được; không hiện thêm `ai-provider-unavailable`. (5) Đang gửi: `aria-busy="true"`, hai radio `disabled`, radio mới chọn tạm, dòng "Đang đổi cách gọi model…" (`role="status"`), không spinner. (6) Lỗi: câu `ai-provider-error` (`--status-failed`, `role="alert"`) dưới nhóm radio, radio về lựa chọn cũ; AC-5: sau khi đọc lại, hàng API vô hiệu kèm lý do, câu lỗi vẫn hiện. (7) Hộp xoá gặp 409: câu lỗi `ai-key-delete-error` trên hàng nút. (8) Dark, Narrow720: chỉ đổi theme và độ rộng.

#### Copy chính xác
| Chỗ | Copy |
|---|---|
| Tiêu đề | Cách gọi model khi dịch |
| Badge | Đang dùng Claude CLI / Đang dùng API (LiteLLM) |
| Câu hiệu lực | Áp cho job bắt đầu chạy sau khi đổi, kể cả lần thử lại; job đang chạy chạy nốt bằng cách cũ. Không cần khởi động lại app, bản dịch đã có giữ nguyên. |
| Lựa chọn CLI | Tên "Claude CLI"; mô tả "Dịch bằng `claude -p` trên máy chạy app. Mặc định." |
| Lựa chọn API | Tên "API (LiteLLM)"; mô tả "Dịch qua LiteLLM bằng base URL và key của app ở các khối bên dưới. Tính tiền theo token vào key đó." |
| Gợi ý parity | Trước khi chọn API: bấm Kiểm thử ở cuối trang và chạy `pnpm -s translate-parity` trên máy chạy app để so bản dịch của hai cách. |
| Vô hiệu `base_url_not_set` | Chưa chọn được: cần đặt base URL ở khối “Base URL của LiteLLM” bên dưới. |
| Vô hiệu `base_url_needs_reentry` | Chưa chọn được: base URL cần nhập lại ở khối “Base URL của LiteLLM” bên dưới. |
| Vô hiệu `key_not_set` | Chưa chọn được: cần lưu key ở khối “Key của app” bên dưới. |
| Vô hiệu `key_needs_reentry` | Chưa chọn được: key cần nhập lại ở khối “Key của app” bên dưới. |
| Cảnh báo, tiêu đề | Job dịch đang chờ: API (LiteLLM) chưa dùng được |
| Cảnh báo, câu đầu | `base_url_not_set` "Base URL của LiteLLM chưa được đặt." · `base_url_needs_reentry` "Base URL đã lưu không giải mã được, cần nhập lại." · `key_not_set` "Key của app chưa được lưu." · `key_needs_reentry` "Key đã lưu không giải mã được, cần nhập lại." |
| Cảnh báo, câu chung | App không tự chuyển sang Claude CLI: job dịch chờ rồi tự thử lại sau, không tính vào số lần thử. Sửa ở khối bên dưới, hoặc chọn Claude CLI để lần chạy kế tiếp của job dùng Claude CLI. |
| Đang gửi | Đang đổi cách gọi model… |
| Lỗi `provider_unavailable` | "Không chọn được API (LiteLLM): " + một trong "base URL chưa được đặt." / "base URL cần nhập lại." / "key của app chưa được lưu." / "key cần nhập lại." |
| Lỗi khác (kể cả mạng) | Không đổi được cách gọi model, hãy thử lại. |
| `ai-key-delete-blocked` | Không xoá được key khi đang dùng API (LiteLLM) để dịch. Chọn Claude CLI ở khối “Cách gọi model khi dịch” trước, rồi xoá. |
| Hộp xoá gặp `provider_in_use` | Không xoá được: app đang dùng API (LiteLLM) để dịch. Chọn Claude CLI ở khối “Cách gọi model khi dịch” trước, rồi xoá. |

#### `data-testid`
`ai-provider-block` (section); `ai-provider-state` (badge, `data-value`); `ai-provider-option-claude-cli`, `ai-provider-option-anthropic-api` (input radio, `disabled` khi không chọn được hoặc đang gửi); `ai-provider-unavailable` (span trong hàng API, `data-reason`, chỉ khi API chưa được chọn); `ai-provider-warning` (Notice, `data-reason`); `ai-provider-error` (`p`, `data-error` = `provider_unavailable` / mã khác / `network`, `data-reason` chỉ với `provider_unavailable`); `ai-key-delete-blocked` (`p`); **mới:** `ai-key-delete-error` (câu lỗi trong hộp xoá, `data-error="provider_in_use"`). Mọi testid và copy của 067/068 giữ nguyên.

#### Quyết định GATE 2 (orchestrator duyệt theo quyền uỷ campaign, 2026-12-11)
Nhận cả 6 quyết định của designer (khối ở đầu trang; lựa chọn là hàng có viền + mô tả; badge giữ giá trị server; state 4 chỉ hiện cảnh báo; lỗi là câu tại chỗ; dòng chặn xoá dưới mô tả khối Key) và các phần thêm: vế "bản dịch đã có giữ nguyên", gợi ý parity, dòng "Đang đổi cách gọi model…", testid `ai-key-delete-error`. Câu cảnh báo không ghi "30 phút" (`retryMaxDelaySec` cấu hình được). Dòng giới thiệu trang 068 giữ nguyên. Implementer: `keyErrorMessage` xử lý thêm `provider_in_use`.


### Yêu cầu cho designer (không phải thiết kế)
- **Chỗ:** một khối mới trên `/admin/ai-settings`, cùng kiểu thẻ với ba khối 068. Đề xuất đặt **đầu trang** (sau các Notice, trước Base URL) vì là trạng thái chạy hiện tại và chỗ quay về khi có sự cố; designer quyết, ghi lý do.
- **Nội dung khối:** tiêu đề (gợi ý "Cách gọi model khi dịch"); nhóm radio hai lựa chọn có mô tả ngắn: "Claude CLI" (dịch bằng `claude -p` trên máy chạy app, mặc định) và "API (LiteLLM)" (dịch qua LiteLLM bằng base URL và key của app bên dưới, tính tiền theo token vào key đó); một câu cố định về hiệu lực: áp cho job bắt đầu chạy sau khi đổi, job đang chạy chạy nốt bằng cách cũ, không cần khởi động lại; gợi ý nên bấm Kiểm thử và chạy `pnpm -s translate-parity` trước khi chọn API (tuỳ designer).
- **Hành vi:** chọn radio là gửi ngay (một PUT), không hộp xác nhận, không nút Lưu riêng (Câu hỏi 11). Trong lúc gửi: nhóm radio `aria-busy`, vô hiệu tạm. Lỗi → về lựa chọn cũ + câu lỗi.
- **State cần vẽ:** (1) Claude CLI được chọn, API bật được; (2) Claude CLI được chọn, API vô hiệu + lý do theo `reason` (4 lý do: `base_url_not_set`, `base_url_needs_reentry`, `key_not_set`, `key_needs_reentry`); (3) API được chọn, bình thường; (4) API được chọn nhưng credential không dùng được → cảnh báo (job dịch đang chờ; nhập lại ở khối bên dưới hoặc chuyển về Claude CLI); (5) đang gửi; (6) lỗi server `provider_unavailable` theo `reason` (AC-5) và lỗi khác ("Không đổi được, thử lại"); (7) khối Key khi đang chọn API: nút "Xoá key" vô hiệu + câu giải thích (AC-10); lỗi `provider_in_use` nếu vẫn gặp (trang cũ) trong hộp xác nhận xoá; (8) Dark, Narrow720 như 068.
- **Copy cần chốt:** tiêu đề, nhãn + mô tả hai lựa chọn, câu hiệu lực, 4 câu lý do vô hiệu, câu cảnh báo (4), câu lỗi server (4 lý do + chung), câu chặn xoá key, câu lỗi `provider_in_use`. Giữ giọng 068, không in giá trị biến môi trường, không in model/base URL.
- **`data-testid` đề xuất (chốt ở design):** `ai-provider-block`, `ai-provider-state` (`data-value` = `claude-cli` / `anthropic-api`), `ai-provider-option-claude-cli`, `ai-provider-option-anthropic-api` (input radio; `disabled` khi không chọn được), `ai-provider-unavailable` (`data-reason`), `ai-provider-warning` (`data-reason`), `ai-provider-error` (`data-error`, `data-reason`), `ai-key-delete-blocked`. Giữ nguyên mọi testid của 068.
- Token: dùng token có sẵn (Notice `warning`/`error`, StatusBadge); không thêm spinner.

## Ngoài phạm vi
- Hiện provider trên trang Tình trạng, `diagnose` (kể cả `--scheduler`), wizard; ghi provider vào bản ghi lần gọi engine (072).
- `translate-issue` (003b) vẫn chỉ Claude CLI; `translate-parity` không đổi.
- Chọn provider theo project, theo tool (prompt-coach), key member/pool (M2a); tự rơi sang CLI khi API lỗi; dự phòng key admin (081).
- Dịch lại hàng loạt khi đổi provider; xoá cache theo provider; lịch sử đổi provider; "đổi lúc/bởi ai" trên UI.
- Chỉnh `maxOutputTokens`, timeout, `concurrency` riêng cho API (mặc định như D-2; trần đồng thời ở 077).
- Ghi provider vào `content_translation` (chỉ có `model`).
- Đổi kiểu công khai của `core-translate` (`EngineVersion`, `TranslationCacheKey`) hoặc bảng `translation`.

## Câu hỏi mở
(Mỗi câu có đề xuất mặc định; orchestrator duyệt theo uỷ quyền campaign.)
- [x] 1. **Context nào sở hữu setting provider?** **Mặc định: Kho bí mật AI**, khoá `ai.provider` trong `SettingStore`. Lý do: cùng trang/route `server/ai/`, kiểm hợp lệ cần `AiCredentialSource` cùng context, nền tảng không import tool, 072/prompt-coach đọc chung. Phương án khác: Translation phía app (`translation.provider`) — route admin phải gọi use case của tool (nền tảng import tool) hoặc thành route của tool `translator`.
- [x] 2. **"Job mới" là gì?** **Mặc định: mỗi lần chạy job (kể cả thử lại) đọc provider lúc bắt đầu chạy; lần chạy đang dở chạy nốt.** Lý do: job xếp hàng hay chờ thử lại phải theo radio mới, nếu không radio không quay về được (AC-7). Phương án khác: gắn provider lúc tạo job (cần cột mới, migration; rollback chậm).
- [x] 3. **API đang chọn mà credential mất lúc chạy job?** **Mặc định: `not_configured` (chờ 30 phút, không tốn lượt), không rơi sang CLI, trang cảnh báo.** Lý do: không đổi đường tính tiền/dữ liệu âm thầm; dùng lại quy tắc ADR-0012. Phương án khác: tự rơi sang CLI (trái 069 D-8 và tinh thần epic "không tự rơi").
- [x] 4. **Điều kiện chọn API?** **Mặc định: chỉ cần `resolve("app")` ok.** Không bắt buộc Kiểm thử/parity (kho không lưu kết quả kiểm thử; copy khuyến nghị). Phương án khác: kiểm thử `/v1/models` ngay khi chọn (thêm 15 giây chờ và một lần gọi gateway mỗi lần đổi).
- [x] 5. **Xoá key khi đang chọn API?** **Mặc định: chặn (409 `provider_in_use`), UI vô hiệu nút.** Lý do: tránh vô tình làm mọi job chờ; admin chuyển về CLI trước. Phương án khác (đường cắt d): cho xoá, job chờ `not_configured`, trang cảnh báo (AC-9).
- [x] 6. **Khoá cache gồm provider thế nào?** **Mặc định: mã hoá vào `configuredModel` (`anthropic-api:<model của key>`), CLI giữ nguyên; không migration, không đổi kiểu `core-translate`; ADR-0042.** Lý do: không dịch lại khi deploy, rollback trúng cache, không chạm tool dịch chat. Phương án khác: cột `provider` mới (dựng lại bảng `translation`, đổi `TranslationCacheKey`).
- [x] 7. **Base URL vào khoá cache?** **Mặc định: không.** Lý do: một base URL chung của app (quyết định (i)), đổi hiếm; G16 rủi ro thấp; `content_translation.model` giữ model gateway báo làm dấu vết. Thêm sau được (chỉ làm trượt cache một lần).
- [x] 8. **Đổi provider có dịch lại nội dung đã dịch?** **Mặc định: không** (D-7). Lý do: tốn token/thời gian, không có yêu cầu; cache tách nên không trộn. Trả lời câu epic 11.6.
- [x] 9. **Tham số engine cho API?** **Mặc định: `maxInputChars`, `timeoutSeconds` từ cấu hình CLI (như 070), `concurrency` của cấu hình CLI cho cả hai, `maxOutputTokens` mặc định provider (16 384).** Hệ quả: cấu hình CLI hỏng → job API cũng `not_configured`. Phương án khác: mặc định riêng cho API khi cấu hình CLI hỏng (thêm nhánh, lệch với số parity).
- [x] 10. **Định dạng log?** **Mặc định: nối cuối ` provider=<id>` vào dòng `[translate]` ok/retry/fail/wait/cancel; dòng `[ai-secrets] PROVIDER_SET|PROVIDER_REJECTED|KEY_DELETE_REJECTED`; không ghi model.** Lý do: quy tắc log 067 (model không vào log); nối cuối không phá ai đang đọc dòng cũ.
- [x] 11. **Đổi radio cần xác nhận?** **Mặc định: không; chọn là gửi ngay.** Lý do: là đường quay về, phải nhanh; đổi lại được ngay; không tốn gì cho tới khi có job. Phương án khác: hộp xác nhận khi chọn API (tốn tiền key).
- [x] 12. **Cỡ và roadmap?** **Mặc định: M** (theo epic); orchestrator sửa dòng roadmap 071 thành cỡ M, phụ thuộc 069, 070, 068. Đường cắt ở Phản biện 11.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit, TDD.)
1. **Domain + use case ai-secrets:** `AiProviderId`, đọc/ghi setting `ai.provider` (vắng/lạ → `claude-cli`), `GetAiProvider`, `SelectAiProvider` (kiểm `resolve("app")` đồng bộ), `DeleteAppAiKey` trả `provider_in_use`, dòng log. Test: AC-4 (phần use case), AC-10 (phần use case), AC-14 (phần setting), dòng log của AC-11.
2. **HTTP:** `GET|PUT /api/admin/ai-settings/provider`, 409 ở `DELETE …/app-key`, `no-store`, zod strict. Test: AC-4, AC-10 (409), AC-14 (route; `GET /api/admin/ai-settings` không đổi dạng).
3. **Translation phía app:** port `TranslationEngineSelector`, worker gọi `select()` mỗi lần chạy, `provider` trong `TranslateOutcome`, `formatTranslateLine` nối cuối. Test: AC-11; test worker hiện có đổi chỗ lắp (`translator` → selector trả một engine) mà không đổi hành vi.
4. **`apiEngineVersion` + selector ở composition root (nhánh thật):** dựng engine theo D-2, gán thẳng credential, dùng chung tuỳ chọn provider với 070, `not_configured` khi credential không dùng được. Test: AC-12, AC-13, test kiến trúc (context không import ai-secrets/AI core sai luật).
5. **Nhánh fake + harness:** selector fake theo D-9, `RecordingEngine`, `GET /__test__/translator/engine-calls`, `/reset`, `Harness.translatorEngineCalls()`, bảng ở `testing-harness.md`.
6. **Web:** khối provider theo design, query con của `["admin", "ai-settings"]`, vô hiệu "Xoá key" khi API, xử lý 409. Test: e2e AC-1–3, AC-5–10 (e2e-writer viết ở bước 3 của `/feature`, đã khoá trước khi implement).
7. **Docs:** hướng dẫn tool translator (hệ ngoài LiteLLM: job dịch theo radio; cách bật API sau parity, cách quay về CLI), `docs/operations/README.md` (mục Cài đặt AI: radio, hiệu lực theo lần chạy, job chờ khi credential mất, rollback deploy về bản trước 071 bỏ qua `ai.provider` nên quay về CLI, dòng log `provider=`), bỏ "draft 071" ở domain, ADR-0042 → Accepted nếu user đồng ý ở bước PR; roadmap/epic đánh dấu khi xong (orchestrator).

## Cần kiểm chứng (user chạy tay trên máy công ty, sau khi implement)
1. Bật "API (LiteLLM)" sau khi 070 đạt ngưỡng T1 và 072 `diagnose --scheduler` qua (cổng dùng thật M1); xem `app.log` có `[translate] OK … provider=anthropic-api` và bản dịch hiện trên trang issue.
2. Quay về "Claude CLI" khi job API đang chạy: job đó xong bằng API, job kế tiếp `provider=claude-cli`; không cần restart service.
3. Job API lỗi hàng loạt (vd. 429/hết budget): sau khi chọn "Claude CLI", lần thử lại chạy CLI (`RETRY … provider=anthropic-api` rồi `OK … provider=claude-cli`).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | Analyst viết spec draft: setting `ai.provider` thuộc Kho bí mật AI (`SettingStore`, không migration), route riêng `GET\|PUT /api/admin/ai-settings/provider` (không đổi dạng `GET /api/admin/ai-settings` vì e2e 067 khoá), chọn API cần `resolve("app")` ok (409 `provider_unavailable`), chặn xoá key khi đang dùng API (409 `provider_in_use`); worker chọn engine qua port `TranslationEngineSelector` **mỗi lần chạy job** (kể cả thử lại), lần chạy dở chạy nốt; credential mất → `not_configured` (chờ, không rơi sang CLI); khoá cache: CLI giữ nguyên, API `configuredModel = anthropic-api:<model>` (ADR-0042 nháp); không dịch lại khi đổi provider; `[translate] … provider=<id>`; harness `GET /__test__/translator/engine-calls`. 14 AC (9 e2e, còn lại unit/wiring), Cần UI: có (khối provider trên trang 068). 12 câu hỏi mở đều có mặc định. Sửa `ubiquitous-language.md`, `bounded-contexts/ai-secrets.md`, `bounded-contexts/translation.md`; ADR-0042 nháp |
| GATE 1 | 2026-12-11 | Orchestrator tự duyệt theo quyền uỷ campaign: nhận cả 12 đề xuất mặc định (setting `ai.provider` ở Kho bí mật AI; engine chọn theo từng lần chạy job; credential mất → `not_configured`, không tự về CLI; chặn xoá key khi đang dùng API; khoá cache API `anthropic-api:<model>`, CLI giữ nguyên, không migration; không dịch lại; chọn là gửi). Roadmap 071 sửa: cỡ M, phụ thuộc 069, 070, 068 |
| 2 Design + GATE 2 | 2026-12-11 | designer: canvas mới https://claude.ai/artifact/RJrXwjpZgFDgkNCWizVGXR (15 artboard); orchestrator duyệt theo uỷ quyền, nhận 6 quyết định + testid `ai-key-delete-error`; ghi mục UI |
| 3 Khoá hành vi + GATE 3 | 2026-12-11 | e2e-writer: `e2e/specs/071-ai-provider-switch.spec.ts` (12 test: AC-1, AC-2 ×3, AC-3, AC-5, lỗi mạng, AC-6, AC-7, AC-8, AC-9, AC-10) + `translatorEngineCalls()` trong harness; typecheck và `playwright --list` xanh, chưa chạy đỏ được cục bộ (không có trình duyệt), CI chạy. State 7 (`ai-key-delete-error`) khoá bằng unit. Orchestrator duyệt theo uỷ quyền, `pnpm e2e:lock` |
| 4 Implement (lượt 1) | 2026-12-11 | implementer, bước 1–4 của Kế hoạch (4 commit `feat(…): … (071)`). **Bước 1** (ai-secrets): `domain/ai-provider.ts` (`AiProviderId`, `aiProviderOf` vắng/lạ → `claude-cli`, `AI_PROVIDER_SETTING_KEY = "ai.provider"`, `apiUnavailableReason` thứ tự base URL trước, key sau), `application/ai-provider-setting.ts` (`AiProviderSetting` đọc/ghi `SettingStore`), `application/ai-provider.ts` (`GetAiProvider`, `SelectAiProvider`, `AiProviderView`), `readCredentialStates` + `DeleteAppAiKey(deps, provider)` → `{ ok:false, error:"provider_in_use" }`, dòng `PROVIDER_SET`/`PROVIDER_REJECTED`/`KEY_DELETE_REJECTED` ở `ai-secrets-line.ts`; test `ai-provider.test.ts`, `domain/ai-provider.test.ts`. **Bước 2**: `GET\|PUT /api/admin/ai-settings/provider` + 409 `provider_in_use` ở `DELETE …/app-key` (`server/ai/ai-settings-api.ts`, `AiSettingsApiDeps.getProvider/selectProvider`), bảng `api-route.test.ts`; test trong `ai-settings-api.test.ts`. **Bước 3**: `domain/translation-provider.ts`, port `application/translation-engine-selector.port.ts`, worker `deps.engines` (gọi `select()` ngay trước `translate`, sau bước SKIP), `TranslateOutcome.provider` + `formatTranslateLine` nối cuối (retry/fail/wait vắng provider chỉ khi `internal` trước khi chọn engine), `Deps.translator` → `Deps.translationEngines`; test `translate-line.test.ts`, `translation-worker.test.ts` (mục 071 AC-11). **Bước 4**: `domain/engine-version.ts` (`apiEngineVersion`, test AC-13), `buildRealTranslationEngines` + `apiProviderOptions` (dùng chung với `parityApiProviderOptions`) + `RealWiring.createApiProvider` (chỉ test) ở `composition-root.ts`, nhánh thật dựng Kho bí mật AI trước worker; test `translation-engine-selector.wiring.test.ts` (AC-12), luật L14 ở `architecture.test.ts`. Docs domain sửa thứ tự lý do (base URL trước) và mục Engine theo lần chạy job. **Để ngỏ cho lượt 2:** nhánh fake vẫn là selector hằng `claude-cli` (`composition-root.ts` nhánh fake) → bước 5 (selector fake theo D-9 dùng `aiSecrets.provider` + `aiSecrets.credentials`, `RecordingEngine`, `GET /__test__/translator/engine-calls`, `/reset`, bảng `testing-harness.md`); bước 6 web (khối provider, query con của `["admin","ai-settings"]`, `keyErrorMessage` xử lý `provider_in_use`, `ai-key-delete-error`); bước 7 docs (operations: dòng `provider=` và `[ai-secrets] PROVIDER_*`, hướng dẫn tool translator, ADR-0042, bỏ "draft 071"). E2E 071 còn đỏ tới hết bước 6 |
| 4 Implement (lượt 2) | 2026-12-11 | implementer, bước 5–7 của Kế hoạch (3 commit). **Bước 5** (fake + harness, D-9): `RecordingEngine` + `EngineCallLog` (`tools/translator/test-harness/recording-engine.ts`, ghi trước khi chuyển cho `ScriptedTranslator` nên lần bị lỗi nạp/`hold` vẫn được ghi; nằm trong `CachingTranslator` nên lần trúng cache không ghi), `buildFakeTranslationEngines` ở `composition-root.ts` (setting `ai.provider` + `ResolveAiCredential` thật, Kho bí mật AI dựng trước worker; credential không dùng được → `not_configured` dùng chung `credentialUnavailableTranslator` với nhánh thật), `GET /__test__/translator/engine-calls` → `{ calls }`, `/reset` xoá sau `settle()`; bảng ở `testing-harness.md`. Kiểm bằng curl trên app fake: dạng JSON, model của key, 409 `provider_in_use`/`provider_unavailable`, reset. **Bước 6** (web): `ProviderBlock` + `ProviderBlock.module.css` (state 1–6 theo mục UI, copy ở `ai-settings-copy.ts` `provider`), logic thuần `ai-provider-logic.ts` (`providerBlockView`, `providerErrorView`, `deleteKeyBlocked`), `useAiProvider`/`useSelectProvider` (query `["admin","ai-settings","provider"]`, mutation chờ tải lại cả tiền tố rồi mới hết "đang gửi"), trang chờ cả hai query (trạng thái tải/lỗi chung của 068), `AppKeyBlock` nhận `deleteBlocked` (nút `disabled` + `aria-describedby` → `ai-key-delete-blocked`), `DeleteKeyConfirm` thêm `ai-key-delete-error` `data-error`, `keyErrorMessage("provider_in_use")`. Không chạy được Playwright trong phiên: đối chiếu tay selector/copy/testid/`aria-*`/thứ tự DOM với e2e 071. **Bước 7** (docs): `docs/operations/README.md` (mục Kho bí mật AI: cách gọi model, bật API sau parity, quay về, job chờ khi credential mất, chặn xoá key, rollback deploy; dòng log `provider=` và `[ai-secrets] PROVIDER_*`), hướng dẫn tool translator (hệ ngoài LiteLLM, harness, log, ADR), ADR-0042 thêm "Ghi nhận khi triển khai (071)" (vẫn Proposed), bỏ "draft 071" ở domain, `apps/app/web/CLAUDE.md` (ai-settings) |
| 6 Review | 2026-12-11 | APPROVE, 0 must/should-fix, sửa 4 nit (câu lỗi `ai-provider-error` xoá khi provider đã lưu đổi hoặc API từ vô hiệu sang chọn được, giữ ở AC-5: `keepProviderError` + unit; hướng dẫn tool translator: dòng `[translate]` nào có `provider=` theo `docs/operations/README.md`; rollback: bản cũ không chặn xoá key → deploy lại 071 job chờ `not_configured` tới khi chọn lại Claude CLI; assert AC-14 ở bộ chọn: `ai.provider=agent-sdk` → `select().provider === "claude-cli"` trong `translation-engine-selector.wiring.test.ts`); nit `recordEngineRun` chưa ghi provider để lại cho 072 |
| 5 Verify | 2026-12-11 | CI PR #36: ở 4e804cd (chưa implement) 12/12 test 071 đỏ đúng lý do; ở b9f0e8f 327 passed, chỉ đỏ 063 AC-4 (đỏ sẵn cả trên main). Orchestrator tự chạy ở 8136cdf: typecheck exit 0, `pnpm test` 318 file / 3453 test, build xanh, `e2e:lock:check` OK (34 file) |
| 7 PR | 2026-12-11 | Gộp vào PR nháp #36 của campaign sdk-admin-verify. ADR-0042 → Accepted, roadmap 071 ✅ (orchestrator duyệt theo quyền uỷ campaign) |
