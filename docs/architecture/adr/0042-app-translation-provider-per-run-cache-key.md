# ADR-0042: Provider dịch cấp app chọn theo từng lần chạy job; khoá cache theo provider + model

- Trạng thái: Accepted
- Ngày: 2026-12-11
- Liên quan: story 071 (`docs/features/071-ai-provider-switch/spec.md`), epic `docs/product/epics/claude-sdk-migration.md` (GATE 2: radio cấp app là cơ chế rollback; 11.6; G16), ADR-0009 (cache theo đoạn, `EngineVersion`), ADR-0012 (hàng đợi job, `not_configured` chờ không tốn lượt), ADR-0039 (port `AiProvider`), ADR-0040 (Kho bí mật AI, `AiCredentialSource`), ADR-0041 (provider `anthropic-api`). **Bổ sung bởi ADR-0054** (116): `TranslationEngineSelector.select(requester)` trả thêm `keySource`; job do member yêu cầu (luật key `requester`) giải credential bằng luật key chung (`member-translate`) thay vì key của app; radio và khoá cache giữ nguyên

## Bối cảnh
- Job dịch hôm nay luôn chạy `CachingTranslator(ClaudeCliTranslator)` dựng một lần lúc khởi động. 069 có provider `anthropic-api`, 070 có `AiTranslator` chạy trên `AiProvider` bất kỳ và đo parity.
- GATE 2: admin chọn "Claude CLI" / "API (LiteLLM)" cho cả app, đổi tức thì, áp cho job mới, job đang chạy chạy nốt; radio là đường quay về khi API có vấn đề.
- Mỗi key có model riêng (067); model có thể là alias. Bản dịch của hai provider hay hai model không được trộn trong cache (G16).
- Khoá cache (ADR-0009) là 5 cột của bảng `translation` (khoá duy nhất); `EngineVersion`/`TranslationCacheKey` là kiểu công khai của `core-translate`, dùng chung với tool dịch chat.

## Các lựa chọn
Lúc chọn provider:
- a. Lúc tạo job (lưu trên job): cần migration; job xếp hàng hoặc chờ thử lại từ trước khi quay về CLI vẫn chạy API — rollback chậm.
- b. **Lúc mỗi lần chạy job bắt đầu (kể cả thử lại)**: không lưu gì trên job; lần chạy đang dở giữ engine đã chọn.

Credential không dùng được khi đang chọn API:
- c. Tự rơi sang CLI: đổi đường tính tiền và nơi dữ liệu đi mà admin không biết.
- d. **`not_configured`** (chờ, không tốn lượt thử, không gọi engine nào), trang cảnh báo.

Khoá cache gồm provider:
- e. Cột `provider` mới: dựng lại bảng `translation` (SQLite không đổi ràng buộc khoá duy nhất bằng `ALTER`), đổi kiểu công khai của `core-translate`.
- f. **Mã hoá vào `configuredModel`**: CLI giữ nguyên giá trị hôm nay; provider khác CLI dùng `<provider id>:<model của key>` (vd. `anthropic-api:team-default`). `promptVersion` giữ nguyên (cùng prompt qua `AiTranslator`).

## Quyết định
Chọn b + d + f.
- Setting cấp app `ai.provider` (`claude-cli` mặc định | `anthropic-api`) thuộc Kho bí mật AI, ghi qua route admin; chỉ chọn `anthropic-api` khi `AiCredentialSource.resolve("app")` ok; không xoá key của app khi đang chọn `anthropic-api`.
- Worker của Translation phía app hỏi port `TranslationEngineSelector` ngay trước mỗi lần chạy job; composition root đọc setting, giải credential (không cache), dựng `CachingTranslator` + engine tương ứng. Không bao giờ rơi sang provider khác.
- `EngineVersion` của `anthropic-api` = `{ promptVersion: CLAUDE_CLI_PROMPT_VERSION, configuredModel: "anthropic-api:" + model }`. Base URL không vào khoá.
- Đổi provider không dịch lại, không xoá cache.

## Hệ quả
- Deploy 071 không làm trượt cache CLI; quay về CLI trúng lại bản dịch CLI cũ, không tốn lần gọi. Nội dung đã dịch bằng API giữ bản API cho tới khi nội dung đổi hoặc được dịch lại.
- Đổi model của key → không gian khoá mới (dịch lại những gì gặp lại sau đó); đổi base URL sang LiteLLM khác cùng tên model thì cache vẫn dùng chung (chấp nhận; `content_translation.model` giữ model gateway báo).
- Va chạm lý thuyết nếu cờ `--model` của CLI có giá trị bắt đầu bằng `anthropic-api:`; không chặn.
- Dòng `translation` mang tiền tố provider là dữ liệu đã ghi: đổi sang cột riêng sau này cần migration chuyển dữ liệu (hoặc chấp nhận trượt cache một lần).
- Bản trước 071 (rollback deploy) bỏ qua `ai.provider` và dòng cache có tiền tố → chạy CLI như cũ.
- Thêm provider thứ ba: thêm một nhánh trong selector + một tiền tố; không đổi worker, cache hay `core-translate`.

## Ghi nhận khi triển khai (071)
- Đúng quyết định b + d + f. Setting `ai.provider` đọc/ghi qua `AiProviderSetting` (`contexts/ai-secrets/application/`), vắng hoặc lạ → `claude-cli` (`aiProviderOf`); lý do không chọn được theo thứ tự base URL trước, key sau (`apiUnavailableReason`, khớp nút Kiểm thử của 068), khác thứ tự của `resolve` (key trước).
- Port `TranslationEngineSelector` (`tools/translator/contexts/translation/application/`), `TranslationProviderId` khai lại ở domain của Translation phía app; worker gọi `select()` sau bước bỏ job `SKIP`, ngay trước `translate`. Luật L14 ở `architecture.test.ts` giữ context không import Kho bí mật AI hay AI core.
- Nhánh thật `buildRealTranslationEngines` (`composition-root.ts`): phía CLI là `buildRealTranslator` dựng một lần (như trước 071); phía API đọc cấu hình CLI mỗi lần dịch, dựng `AnthropicApiProvider` bằng `apiProviderOptions` dùng chung với `translate-parity` (070); một `SqliteTranslationCache` cho cả hai, tách nhờ khoá. `apiEngineVersion` ở `domain/engine-version.ts` (tiền tố `API_CONFIGURED_MODEL_PREFIX`).
- Nhánh fake `buildFakeTranslationEngines`: cùng luật, engine là `RecordingEngine(provider, model)` bọc chung `ScriptedTranslator`; `EngineVersion` fake `{ "fake/1", "" }` và `{ "fake/1", "anthropic-api:" + model }`; harness `GET /__test__/translator/engine-calls`.
- Web: khối "Cách gọi model khi dịch" đầu trang Cài đặt AI, query con `["admin", "ai-settings", "provider"]` (chủ đề `admin.aiSettings` sẵn có invalidate theo tiền tố, không thêm chủ đề); "Xoá key" vô hiệu khi provider đã lưu là `anthropic-api`.

## Hệ quả đã thực hiện (116, ADR-0054)
- `select()` nhận người yêu cầu của job: radio `claude-cli` → CLI (`keySource: cli`) cho mọi job; radio `anthropic-api` + người yêu cầu null hoặc luật `app` → key của app như quyết định gốc (`app`); luật `requester` → `resolveForUser(userId, "member-translate")` (`user` hoặc `app`), không cho key → `not_configured` với `keySource: null` (worker phân loại thành `key_unavailable`), không rơi sang key của app. Khoá cache vẫn `anthropic-api:<model của key đã dùng>`. Dòng `[translate]` thêm ` requester=` và ` key=` sau ` provider=`.
