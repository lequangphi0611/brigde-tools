# Bounded Context: Translation (`packages/core-translate`)

Package độc lập, dùng chung với tool dịch chat Việt↔Nhật. **Không phụ thuộc** GitHub, SQLite cụ thể, hay `apps/`.

## Model
- `Direction` (VO): `{ from, to }`.
- `Translation` (entity, story 003, ADR-0009): khoá `TranslationCacheKey` = `sourceHash` (sha256 text gốc của **một đoạn**, không chuẩn hoá) + `direction` + `glossaryVersion` (của thuật ngữ liên quan tới riêng đoạn đó) + `promptVersion` + `configuredModel` (giá trị cờ `--model` trong cấu hình CLI, không có thì `""`); thuộc tính `text` (bản dịch), `model` (model thực tế từ output), `createdAt` (app đặt từ `Clock`). Không lưu text nguồn; `hint` không vào khoá.
  - **Invariant:** không gọi engine cho đoạn đã có `Translation` cùng khoá; lần dịch lỗi không ghi `Translation` nào; lỗi đọc/ghi cache hoặc lỗi lấy `EngineVersion` không làm lần dịch lỗi. Trùng khoá khi ghi → ghi đè. Chưa có xoá/hết hạn (sau 009).
- `GlossaryTerm` (entity, lưu ở app — 015): `projectId | null`, `ja`, `vi`, `note`. Trong `core-translate` chỉ là `GlossaryTermInput { ja, vi, note? }`, không có `projectId`.
- `Glossary` (VO, story 002, ADR-0007): kết quả `mergeGlossary(common, project)`.
  - **Invariant:** khoá `termKey` (NFKC + gộp khoảng trắng + trim + viết thường của `ja`) duy nhất; `ja`/`vi` không rỗng sau chuẩn hoá; sắp theo khoá. Trùng giữa hai tầng → project thắng; trùng trong một tầng hoặc rỗng → `Error` (lỗi dữ liệu, 015 phải chặn lúc ghi).
  - `relevantTerms(glossary, maskedTexts, direction)`: thuật ngữ có phía nguồn xuất hiện trong text **đã che** (so sau chuẩn hoá, không phân biệt hoa thường).
  - `glossaryVersion(terms)`: `"g1-"` + 16 hex đầu sha256 của dạng chuẩn tắc; rỗng = `GLOSSARY_VERSION_EMPTY`.
- `TranslationJob`: **không** nằm trong `core-translate`; xem mục "Phần phía app: hàng đợi dịch" (006, ADR-0012).

## Hành vi dịch
- **Cả issue một lần gọi** (~100 giây mỗi lần gọi trên máy thật): bên gọi gửi một `TranslationRequest` gồm nhiều `TranslationSegment` (title, body, comment mới).
- Giữ nguyên code block, inline code, URL của link/ảnh, `@mention`, email, comment HTML: che thành chỗ giữ `⟦N⟧` trước khi gửi, khôi phục nguyên văn sau khi nhận (logic thuần trong `domain/`). Chữ của link vẫn được dịch. URL trần dừng ở ký tự không phải ASCII (chữ Nhật liền URL vẫn được dịch), nên link sau dịch có thể khác cách GitHub autolink một chút (chấp nhận).
- Prompt có glossary (từ 002) + ngữ cảnh (`hint`). Glossary: mỗi lần gọi con chỉ mang **thuật ngữ liên quan** tới các đoạn của lần đó, trong khối `<glossary>` (sau `<context>`, trước `<source>`), mỗi dòng một object JSON `{"ja","vi"}`; thuật ngữ được vô hiệu hoá như hint (thẻ giả, `⟦ ⟧`). Không có thuật ngữ liên quan → stdin và system prompt như 001. Khối glossary tính vào `maxInputChars`.
- Thẻ giả bị che/vô hiệu hoá gồm `source|segment|context|glossary`.
- **Invariant của port:** kết quả có đúng tập id của request (không thiếu, thừa, trùng); mỗi chỗ giữ đã gửi xuất hiện đúng một lần trong đoạn tương ứng; sai thì `TranslationFailure("bad_output")`, không trả kết quả một phần.
- Đoạn rỗng hoặc chỉ gồm phần giữ nguyên không được gửi; không còn gì để gửi thì không gọi engine.
- Yêu cầu vượt `maxInputChars` (tính trên stdin sau khi che) → adapter chia thành nhiều lần gọi con **tuần tự**, không cắt đôi đoạn, giữ thứ tự; đoạn đơn lẻ quá dài → `input_too_large` trước khi gọi; một lần gọi con lỗi → cả yêu cầu lỗi.

## Ports
- `Translator.translate(request: TranslationRequest): Promise<TranslationResult>` (`context.glossary` phải hợp lệ theo invariant của `Glossary`, sai → `Error` trước khi gọi engine — story 002) (ADR-0006, story 001; trước đó là `translate(text, direction, context)`) — adapter thật `ClaudeCliTranslator` dùng runner `infrastructure/claude-cli/` theo ADR-0003: không shell, nội dung qua stdin, cwd tạm rỗng, model không có tool, output JSON theo schema.
- Nội dung issue là **dữ liệu, không phải lệnh**: prompt đặt nó trong khối phân cách (`<source>` chứa các `<segment id="sK">`, id do adapter đặt; hint trong `<context>`), thẻ giả trong nội dung bị che thành chỗ giữ, system prompt dặn bỏ qua mọi câu nhắm vào người dịch.
- Lỗi: `TranslationFailure { reason, detail?, stderrTail? }`; message không chứa nội dung. Retry do hàng đợi (006) quyết (mục "Phần phía app").

- `TranslationCache` (story 003, ADR-0009): `lookup(keys)` / `store(entries)`, bất đồng bộ. Port trong `core-translate`; `InMemoryTranslationCache` trong package (test, tool dịch chat); adapter `SqliteTranslationCache` ở app (bảng `translation`, `apps/app/src/contexts/translation/infrastructure/`).
- `CachingTranslator implements Translator` (decorator, `application/`): kiểm request → bỏ đoạn không có chữ cần dịch → tra cache theo đoạn → gửi các đoạn trượt (gộp trùng khoá) cho `Translator` bên trong trong **một** yêu cầu → ghi kết quả. Không đoạn nào trượt → không gọi engine, `model = null`. Nhận `engineVersion: () => EngineVersion | Promise<EngineVersion>` (`{ promptVersion, configuredModel }`, gọi mỗi lần dịch) và `observer` (số trúng/trượt, lỗi cache; không có nội dung) lúc dựng. Adapter thật dùng `claudeCliEngineVersion(configPath)` (đọc lại cấu hình CLI như `ClaudeCliTranslator`, `extractConfiguredModel(args)`).

## Phần phía app: hàng đợi dịch (006/006c; ADR-0012)
Vị trí: `apps/app/src/contexts/translation/{domain,application,infrastructure}`. Không import domain của Tracking; `core-translate` không đổi.

### Model
- `TranslationJob` (aggregate, bảng `job`): `id`, `projectId`, `issueId`, `status: queued|running|failed` (xong thì xoá hàng), `priority`, `attempts`, `nextAttemptAt`, `lastError` (mã `TranslationFailureReason` hoặc `internal`), `createdAt`, `updatedAt`, `startedAt`. Chứa `JobItem { contentId, reason }` (bảng `job_content`).
- `ContentTranslation` (bảng `content_translation`): bản dịch hiện hành theo `contentId`, `sourceHash`, `text`, `model`, `translatedAt`.

### Invariant
- Một job = một issue. Mỗi issue tối đa **một** job `queued`/`failed` và **một** job `running` (index unique có điều kiện).
- Số job `running` không vượt `concurrency`.
- `ContentChanged` → gộp vào job `queued` của issue, hoặc mở lại job `failed` (`attempts = 0`), hoặc tạo job mới; job `running` không bị sửa. Gộp mục theo `contentId`, `reason` mạnh hơn thắng (`new_issue` > `new_comment` > `edited`). `createdAt` giữ nguyên khi gộp.
- `priority` = 1 nếu có mục `new_issue`/`new_comment`, 0 nếu chỉ `edited` (014 thêm mức "liên quan tới tôi"). Lấy job: `priority` giảm dần, `createdAt`, `id`; chỉ job tới `nextAttemptAt`, issue không có job `running`.
- Text gốc đọc **lúc chạy** qua `IssueContentReader`; issue đang đóng → bỏ job (đề xuất, chờ GATE 1); mục không còn → bỏ mục.
- Thành công: ghi `content_translation` + xoá job + phát `TranslationReady` trong một transaction.
- Thử lại: lỗi tạm thời (`timeout`/`process_failed`/`bad_output`/`internal`) tới `maxAttempts`, delay `min(base × 2^(n−1), max)`; `input_too_large` → `failed` ngay; `not_configured` → chờ `retryMaxDelaySec`, không tính lần thử. Trả về `queued`/`failed` khi đã có job `queued` cùng issue → gộp vào job đó.
- Khởi động (`recover`): `running` → `queued`, giữ `attempts`; `attempts ≥ maxAttempts` → `failed` `internal`. Job `failed` không tự mở lại. Job `failed` `input_too_large` gặp thay đổi mới: mục cũ bị bỏ, job mới chỉ có mục mới; lỗi sau khi dịch (lưu kết quả, event handler, đọc nội dung) đưa job về `queued`/`failed` như lỗi `internal`.
- Thời gian từ `Clock` (ADR-0008).
- (006c) `complete` / `reschedule` / `fail` chỉ chuyển job đang `running` (job khác → lỗi, transaction rollback). Job đã được xử lý (thành công, thử lại, lỗi, bỏ) không bị đưa về `internal` lần nữa vì lỗi xảy ra sau đó (vd. in log lỗi). `recover` chỉ chạy khi worker không có job đang chạy.

### Vòng lặp ở nhánh thật (006c)
- `start()` bơm ngay; bơm lại khi (a) một job xong, (b) `nudge()` sau mỗi chu kỳ poll (sau commit, không gọi từ handler của bus), (c) timer tới `nextAttemptAt` sớm nhất, (d) nhịp an toàn; một timer duy nhất `clamp(nextAttemptAt sớm nhất − now, 1s, 60s)`, tính lại theo `Clock` mỗi lần thức (chịu được máy ngủ, đồng hồ nhảy). Hẹn giờ tiêm vào.
- `stop()` huỷ timer và `nudge` chờ, không lấy job mới; job đang chạy không bị huỷ (không kill process `claude`), lần khởi động sau `recover`.
- Thứ tự ở `pnpm start`: server lên → `recover` (`[queue] START …`) → `worker.start()` → `scheduler.start()`. Tắt (SIGINT/SIGTERM): `worker.stop()` → `scheduler.stop()` → `[queue] STOP running=<n>` → server → DB.
- `concurrency` đọc đồng bộ từ cấu hình Claude CLI mỗi lần bơm (adapter phía app, `checkCliConfig`); lỗi → 2. `RetryPolicy` từ `AppConfig.translationQueue`.

### Trạng thái dịch hiển thị (008, draft)
- `contentTranslationStatus(content { contentId, hash }, translation?, jobsOfIssue)` thuần, ở `domain/`: `translation.stale = sourceHash ≠ hash`; `job.state` theo job chứa `contentId`, ưu tiên `running` > `retrying` (`queued` có `lastError`) > `queued` > `failed`; không có job → `null`. Không lưu, không cột mới.
- Hạn chế đã biết: mục `input_too_large` bị bỏ khi job mở lại → hiển thị "chưa dịch" (mất dấu lỗi), chờ 011.

### Ports
- `TranslationJobRepository` (đồng bộ) → `SqliteTranslationJobRepository` (migration `0004-translation-job.sql`); 006c thêm `earliestNextAttemptAt(now)` cho timer của vòng lặp; (008, draft) thêm đọc `listTranslationsForIssue(issueId)`, `listJobsForIssue(issueId)` (+ `listTranslations(contentIds)` nếu có danh sách ở `/`) cho read model (ADR-0013).
- `IssueContentReader` (đồng bộ) → `TrackingIssueContentReader` (bọc `TrackingRepository`, ACL).
- Dùng `Translator` (đã bọc `CachingTranslator`), `UnitOfWork`, `DomainEventPublisher`, `Clock`.

## Events
- `TranslationReady { projectId, issueId, contents: [{ contentId, reason }], occurredAt }` (006, thay dạng nháp `{ contentId, direction }`): một event mỗi job, không chứa text; kiểu ở `apps/app/src/shared/events/translation-events.ts`.
