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
- `ClaudeCliTranslator` gọi model qua port `AiProvider` của AI core (provider `claude-cli`, dựng từ cấu hình đã đọc một lần mỗi `translate`) thay vì gọi `runClaudeCli` trực tiếp; runner, cấu hình CLI và script giả dời sang `@app/ai-core`, `core-translate` re-export API cũ. Validate output (zod, mã `detail`) và map lỗi sang `TranslationFailure` vẫn ở adapter; port `Translator` không đổi. Xem `docs/domain/bounded-contexts/ai-core.md`.
- (070) `AiTranslator`: phần trung tính của `ClaudeCliTranslator` (che, chia lô theo `maxInputChars`, prompt, gọi tuần tự, kiểm tra chặt, ánh xạ `AiCallFailure`) tách thành adapter nhận `AiProvider` bất kỳ + `credential?` lúc dựng; `ClaudeCliTranslator` giao lại cho nó, hành vi không đổi. **Invariant:** mọi provider đi qua cùng prompt, cùng chia lô và cùng kiểm tra chặt của port (điều kiện để so parity, T1). Lý do AI ngoài tập `TranslationFailureReason` → `process_failed` với `detail` = lý do AI (cộng thêm). Không cache, không đọc file/env; `core-translate` vẫn không import entry phụ `@app/ai-core/anthropic-api`. Người dùng: lệnh `translate-parity` (070: cả hai phía dựng bằng `AiTranslator`, phía CLI với `ClaudeCliProvider` của cấu hình đã đọc, lắp ở `composition-root.ts`), job dịch qua `anthropic-api` (071).
- Nội dung issue là **dữ liệu, không phải lệnh**: prompt đặt nó trong khối phân cách (`<source>` chứa các `<segment id="sK">`, id do adapter đặt; hint trong `<context>`), thẻ giả trong nội dung bị che thành chỗ giữ, system prompt dặn bỏ qua mọi câu nhắm vào người dịch.
- Lỗi: `TranslationFailure { reason, detail?, stderrTail? }`; message không chứa nội dung. Retry do hàng đợi (006) quyết (mục "Phần phía app").

- `TranslationCache` (story 003, ADR-0009): `lookup(keys)` / `store(entries)`, bất đồng bộ. Port trong `core-translate`; `InMemoryTranslationCache` trong package (test, tool dịch chat); adapter `SqliteTranslationCache` ở app (bảng `translation`, `apps/app/src/tools/translator/contexts/translation/infrastructure/`).
- `CachingTranslator implements Translator` (decorator, `application/`): kiểm request → bỏ đoạn không có chữ cần dịch → tra cache theo đoạn → gửi các đoạn trượt (gộp trùng khoá) cho `Translator` bên trong trong **một** yêu cầu → ghi kết quả. Không đoạn nào trượt → không gọi engine, `model = null`. Nhận `engineVersion: () => EngineVersion | Promise<EngineVersion>` (`{ promptVersion, configuredModel }`, gọi mỗi lần dịch) và `observer` (số trúng/trượt, lỗi cache; không có nội dung) lúc dựng. Adapter thật dùng `claudeCliEngineVersion(configPath)` (đọc lại cấu hình CLI như `ClaudeCliTranslator`, `extractConfiguredModel(args)`).

## Phần phía app: hàng đợi dịch (006/006c; ADR-0012)
Vị trí: `apps/app/src/tools/translator/contexts/translation/{domain,application,infrastructure}`. Không import domain của Tracking; `core-translate` không đổi.

### Model
- `TranslationJob` (aggregate, bảng `job`): `id`, `projectId`, `issueId`, `status: queued|running|failed` (xong thì xoá hàng), `priority`, `attempts`, `nextAttemptAt`, `waitingSince` (222: chạy được từ lúc nào, chỉ để đo thời gian chờ), `lastError` (mã `TranslationFailureReason` hoặc `internal`), `createdAt`, `updatedAt`, `startedAt`. Chứa `JobItem { contentId, reason }` (bảng `job_content`).
- `ContentTranslation` (bảng `content_translation`): bản dịch hiện hành theo `contentId`, `sourceHash`, `text`, `model`, `translatedAt`.

### Invariant
- Một job = một issue. Mỗi issue tối đa **một** job `queued`/`failed` và **một** job `running` (index unique có điều kiện).
- Số job `running` không vượt `concurrency`.
- `ContentChanged` → gộp vào job `queued` của issue, hoặc mở lại job `failed` (`attempts = 0`), hoặc tạo job mới; job `running` không bị sửa. Gộp mục theo `contentId`, `reason` mạnh hơn thắng (`new_issue` > `new_comment` > `edited`). `createdAt` giữ nguyên khi gộp.
- `priority` = 1 nếu có mục `new_issue`/`new_comment`, 0 nếu chỉ `edited` (014 thêm mức "liên quan tới tôi"). Lấy job: `priority` giảm dần, `createdAt`, `id`; chỉ job tới `nextAttemptAt`, issue không có job `running`.
- Text gốc đọc **lúc chạy** qua `IssueContentReader`; issue đang đóng → bỏ job (011: trừ mục `requested`, xem mục "Dịch ngay"); mục không còn → bỏ mục.
- Thành công: ghi `content_translation` + xoá job + phát `TranslationReady` trong một transaction.
- Thử lại: lỗi tạm thời (`timeout`/`process_failed`/`bad_output`/`internal`) tới `maxAttempts`, delay `min(base × 2^(n−1), max)`; `input_too_large` → `failed` ngay; (121) `output_too_large` (chạm trần output token) → `failed` ngay; `not_configured` → chờ `retryMaxDelaySec`, không tính lần thử. Trả về `queued`/`failed` khi đã có job `queued` cùng issue → gộp vào job đó.
- Khởi động (`recover`): `running` → `queued`, giữ `attempts`; `attempts ≥ maxAttempts` → `failed` `internal`. Job `failed` không tự mở lại. Job `failed` `input_too_large` gặp thay đổi mới: mục cũ bị bỏ, job mới chỉ có mục mới; lỗi sau khi dịch (lưu kết quả, event handler, đọc nội dung) đưa job về `queued`/`failed` như lỗi `internal`.
- Thời gian từ `Clock` (ADR-0008).
- (006c) `complete` / `reschedule` / `fail` chỉ chuyển job đang `running` (job khác → lỗi, transaction rollback). Job đã được xử lý (thành công, thử lại, lỗi, bỏ) không bị đưa về `internal` lần nữa vì lỗi xảy ra sau đó (vd. in log lỗi). `recover` chỉ chạy khi worker không có job đang chạy.

### Vòng lặp ở nhánh thật (006c)
- `start()` bơm ngay; bơm lại khi (a) một job xong, (b) `nudge()` sau mỗi chu kỳ poll (sau commit, không gọi từ handler của bus), (c) timer tới `nextAttemptAt` sớm nhất, (d) nhịp an toàn; một timer duy nhất `clamp(nextAttemptAt sớm nhất − now, 1s, 60s)`, tính lại theo `Clock` mỗi lần thức (chịu được máy ngủ, đồng hồ nhảy). Hẹn giờ tiêm vào.
- `stop()` huỷ timer và `nudge` chờ, không lấy job mới; job đang chạy không bị huỷ (không kill process `claude`), lần khởi động sau `recover`.
- Thứ tự ở `pnpm start`: server lên → `recover` (`[queue] START …`) → `worker.start()` → `scheduler.start()`. Tắt (SIGINT/SIGTERM): `worker.stop()` → `scheduler.stop()` → `[queue] STOP running=<n>` → server → DB.
- `concurrency` đọc đồng bộ từ cấu hình Claude CLI mỗi lần bơm (adapter phía app, `checkCliConfig`); lỗi → 2. `RetryPolicy` từ `AppConfig.translationQueue`.

### Trạng thái dịch hiển thị (008)
- `contentTranslationStatus(content { contentId, hash }, translation?, jobsOfIssue)` thuần, ở `domain/`: `translation.stale = sourceHash ≠ hash`; `job.state` theo job chứa `contentId`, ưu tiên `running` > `retrying` (`queued` có `lastError`) > `queued` > `failed`; không có job → `null`. Không lưu, không cột mới.
- Mục `input_too_large` bị bỏ khi job mở lại → hiển thị "chưa dịch" (mất dấu lỗi); 011 vá bằng Dịch ngay (bấm thì dịch lại, quá dài thì nhãn "Dịch lỗi (nội dung quá dài)" quay lại).

### Dịch ngay (011)
- `JobItemReason = ContentChangeReason | "requested"`; bảng `job_content` dựng lại ở migration `0007` để CHECK nhận `requested`. Thứ tự mạnh hơn khi gộp do `ContentChanged`: `new_issue` > `new_comment` > `requested` > `edited`.
- `translateNowSelection` (thuần, `domain/`): nội dung có chữ, không có bản dịch hiện hành (không có hoặc `stale`), không nằm trong job `queued`/`running` của issue; nằm trong job `failed` thì được chọn.
- Use case `TranslateNow(issueId)`: trong **một** `UnitOfWork`, đọc mọi nội dung qua `IssueContentReader.readAll`, bản dịch + job của issue, chọn, rồi tạo job / gộp vào job `queued` / mở lại job `failed` (`attempts = 0`, chạy ngay, kể cả `input_too_large`: mục cũ không bị bỏ). Mục được chọn **luôn** mang `requested` (ghi đè `reason` cũ). Job `failed` mở lại: mục không được chọn mang `new_issue`/`new_comment` cũng thành `requested` (không toast, kể cả issue mới); `edited` giữ nguyên. Gọi lặp lại không tạo mục trùng; issue có job `running` → job `queued` riêng.
- **Invariant đổi:** issue đang đóng lúc chạy job → chỉ giữ mục `requested`, bỏ mục khác; không còn mục thì bỏ job như trước. `TranslationReady` có thể mang `requested`; `toastDecision` không báo.
- `jobPriority` = 2 khi có mục `requested`.
- Không event mới, Tracking không đổi. Nhánh thật: route gọi `worker.nudge()` sau commit.
- Chi tiết cài đặt (lệch nhỏ so với bản nháp): `applyRequest` (thuần, `domain/translation-job.ts`) đặt `lastError = null` khi mở lại job `failed` (job `queued` không còn nhãn lỗi cũ). Kiểu `IssueContentSnapshot` của `readAll` có thêm `projectId` (cần để tạo job mới). `TranslationJobRepository.requestTranslation` ghi theo `applyRequest`.

### Trang tình trạng (009, draft)
- `TranslationWorker` ghi `EngineRunRecord { at, outcome: "ok" | JobErrorCode, provider?, keySource? (116) }` (port `EngineRunRecordStore`, adapter trên `SettingStore`, khoá `translation.lastEngineRun`) sau mỗi job **có gọi engine** (OK `engine=called`, RETRY, FAIL, WAIT `not_configured`); job trúng cache hết hoặc SKIP không ghi. Ghi lỗi thì nuốt, không đổi kết quả job. (072, D-5) `provider` = `TranslationProviderId` của engine đã chọn cho lần chạy đó (kể cả `not_configured` do credential API mất); bản ghi trước 072 không có, adapter đọc thành vắng (giá trị lạ cũng vắng), read model `/status` trả `provider: null`.
- `TranslationJobRepository.failedCountsByReason()` (chỉ đọc): số job `failed` theo `lastError`.
- Read model `StatusQuery` đọc `counts()`, `failedCountsByReason()`, `EngineRunRecord`.

### Engine theo lần chạy job (071, ADR-0042 Proposed)
- Worker hỏi port `TranslationEngineSelector.select()` ngay trước mỗi lần chạy job (kể cả lần thử lại) → `{ provider: TranslationProviderId (claude-cli | anthropic-api), translator }`, giữ tới hết lần chạy. **Invariant:** một lần chạy job dùng đúng một engine (mọi lần gọi con cùng provider); đổi radio không cắt lần chạy đang dở; lần chạy sau đọc provider mới.
- Composition root cài selector theo provider AI của app (Kho bí mật AI): `claude-cli` → `CachingTranslator(ClaudeCliTranslator)` như cũ; `anthropic-api` → giải credential của app mỗi lần chạy, `CachingTranslator(AiTranslator(AnthropicApiProvider))` với `maxInputChars` của cấu hình CLI. (121, ADR-0051) `max_tokens` và hạn mỗi lần gọi con lấy từ khối `translator` của `config.json` (`TranslationApiLimits`, mặc định 32768 / 900 giây, đọc lại mỗi lần chạy, sai → `not_configured`); không còn dùng `timeoutSeconds` của cấu hình CLI cho phía API. `TranslationResult.outputTokens?` (lớn nhất qua các lần gọi con) → dòng `[translate] OK … outTokens=<n>`. Credential không dùng được → `TranslationFailure("not_configured", …, detail = lý do)`: job chờ (ADR-0012), không gọi engine, **không** rơi sang provider khác.
- Khoá cache: `EngineVersion` của CLI không đổi; provider khác có `configuredModel` = `<provider id>:<model của key>` (vd. `anthropic-api:team-default`), cùng `promptVersion`. Đổi provider không dịch lại, không xoá cache.
- Khoá cache API dựng bằng hàm thuần `apiEngineVersion(model)` (`domain/engine-version.ts`); selector thật là `buildRealTranslationEngines` ở `composition-root.ts` (đọc cấu hình CLI mỗi lần dịch phía API: lỗi → `not_configured` như CLI). Nhánh fake: `buildFakeTranslationEngines` cùng luật (setting và credential thật, engine là `RecordingEngine` bọc chung `ScriptedTranslator`, harness `GET /__test__/translator/engine-calls`).
- Dòng `[translate]` ok/retry/fail/wait/cancel nối cuối ` provider=<id>` (không model); retry/fail/wait không có provider chỉ khi lỗi `internal` xảy ra trước khi chọn engine (đọc nội dung, chính `select()` lỗi).

### Người yêu cầu, luật key, lỗi key (116, ADR-0054)
- `TranslationJob` thêm `requester: TranslationRequester | null` (`{ userId, keyRule: "app" | "requester" }`; người bấm Dịch ngay gần nhất đã thêm mục; null = job của app/poll) và `lastKeySource: JobKeySource | null` (`app` | `user` | `cli`; nguồn key của lần chạy gần nhất, null = chưa chạy hoặc vừa bị bỏ); migration `0035` thêm `requester_user_id`, `requester_key_rule` (cùng null hoặc cùng có giá trị), `last_key_source` trên `job`, không FK sang bảng tài khoản. Repository ghi nguồn key bằng `recordKeySource` ngay sau khi lần chạy chọn engine.
- Luật gộp (thuần, `translation-job.ts`): `applyRequest` có ≥ 1 mục → người bấm (ghi đè); `applyChange` (poll) giữ người yêu cầu và `lastKeySource`; `mergeRetried` lấy người yêu cầu của job đích nếu có, không thì của job trả về; admin "Dịch lại" ở Hàng đợi (`retryFailed(jobId, now, requester)`) ghi admin (`app`); `recover` giữ; `lastKeySource` theo job đích khi gộp.
- **Invariant lỗi key (người yêu cầu bị bỏ):** một key hỏng của người yêu cầu không chặn bản dịch của issue cho người khác.
  - Poll mở lại job `failed` có `lastError` là lỗi key (`isKeyErrorCode`) → `requester = null`, `lastKeySource = null` (thành job của app; mục `requested` cũ đi cùng, app trả).
  - Job vừa `failed` vì lỗi key gộp vào job `queued` cùng issue (`mergeFailed`) → bỏ người yêu cầu của job lỗi; job đích giữ người yêu cầu của chính nó (null = job của app; người bấm trong lúc job kia chạy = "người bấm gần nhất"). Job đích nhận `lastError` lỗi key tới lần chạy kế.
- `TranslateNow.run(issueId, { scope, requester })` trong một `UnitOfWork`: issue không có hoặc ngoài phạm vi (`IssueContentReader.isInScope`) → `issue_not_found`; không có gì để xếp → `queued 0` (không kiểm key, không ghi); luật `requester` → port `JobKeyCheck.check(requester)` (composition root `jobKeyCheckOf`: radio khác API → ok; radio API → `resolveForUser(userId, "member-translate")`), không có key → `ai_unavailable { reason: JobKeyProblem }` (`key_not_set` | `key_needs_reentry` | `shared_key_off` | `base_url_not_set` | `base_url_needs_reentry`), không ghi, không log. Luật `app` không kiểm.
- `TranslationEngineSelector.select(requester)` trả thêm `keySource: JobKeySource | null`: radio `claude-cli` → `cli` cho mọi job; radio `anthropic-api` + người yêu cầu null hoặc luật `app` → key của app như 071 (thiếu → `not_configured`, `app`); luật `requester` → credential của luật key chung (`user` hoặc `app`), model theo key, khoá cache `anthropic-api:<model>`; luật không cho key → `not_configured`, `null`, engine không được gọi. **Invariant:** một lần chạy dùng đúng một credential, theo luật key của job lúc chạy; không rơi từ key riêng (hay luật `requester` không cho key) sang key của app.
- **Lỗi key của job** (gộp 078, `JobKeyErrorCode`): `classifyJobError` (thuần, `retry-decision.ts`) đổi `process_failed` có `detail` `key_rejected`/`access_denied` → `key_rejected`, `detail` `rate_limited` → `rate_limited`; `not_configured` khi luật `requester` không cho key → `key_unavailable`. **Không cộng lượt thử** (`RetryDecision` mang `attempts` trước lần chạy, cả `fail` lẫn `wait`). `retryDecision(…, keySource)`: nguồn `user` lỗi hoặc `key_unavailable` → `failed` ngay (người yêu cầu thấy lý do trên trang issue, tự sửa key rồi bấm lại); nguồn khác (key của app, key chung) → chờ `retryMaxDelaySec` như `not_configured`. `core-translate` không đổi.
- `EngineRunRecord` mang mã **đã phân loại** và `keySource?` (vắng khi bộ chọn không cho key, và ở bản ghi trước 116). Operations: `statusProblems` không coi `key_unavailable`, hay `key_rejected`/`rate_limited` với `keySource = user`, là `engine_failed`.
- Dòng `[translate]` nối ` requester=<userId>|-` (mọi dòng có job, kể cả SKIP) và ` key=app|user|cli` (khi bộ chọn đã cho key). Read model: `QueueQuery` trả người yêu cầu (tên qua port `AccountNames` của translator, `tools/translator/shared/ports/`) + `keySource`; `IssuePageQuery` trả `translateNow.requesterKeyProblem` chỉ cho chính người yêu cầu của job `failed` lỗi key.

### Ports
- `TranslationJobRepository` (đồng bộ) → `SqliteTranslationJobRepository` (migration `0004-translation-job.sql`); 006c thêm `earliestNextAttemptAt(now)` cho timer của vòng lặp; (008) thêm đọc `listTranslationsForIssue(issueId)`, `listJobsForIssue(issueId)` (+ `listTranslations(contentIds)` nếu có danh sách ở `/`) cho read model (ADR-0013).
- `IssueContentReader` (đồng bộ) → `TrackingIssueContentReader` (bọc `TrackingRepository`, ACL). (011) thêm `readAll(issueId)` trả `IssueContentSnapshot` (`projectId`, `closed`, mọi nội dung); `undefined` khi issue không có; issue chỉ có mốc → `contents: []`. (116) thêm `isInScope(issueId, scope)`: adapter viết lại luật `isIssueInScope` của Tracking trên port đọc của Tracking (không import `tracking/domain`, luật L9).
- (116) `JobKeyCheck` (kiểm key lúc Dịch ngay của member) do composition root cài (`jobKeyCheckOf`, Kho bí mật AI qua `resolveForUser`); Translation không import Kho bí mật AI hay Identity.
- Dùng `Translator` (đã bọc `CachingTranslator`), `UnitOfWork`, `DomainEventPublisher`, `Clock`.

### Huỷ, dừng, tạm dừng (006b, ADR-0020 Proposed, đã implement)
- `CancelIssueTranslation(issueId)` trong một `UnitOfWork`: xoá job `queued`/`failed` của issue, đặt `cancelRequestedAt` (cột `job.cancel_requested_at`, migration `0009`) cho job `running`, phát `IssueTranslationCancelled`. Sau commit: worker abort `AbortController` của job đang chạy, `nudge()`. Idempotent.
- Worker: sau lần dịch (xong/lỗi/bị kill) đọc lại job; đang huỷ → xoá job, không `content_translation`, không `TranslationReady`, không `EngineRunRecord` cho lỗi do abort; `[translate] CANCEL job=<id> ms=<n>`. `recover` xoá job `running` đang huỷ. Kill không ăn → chạy nốt, kết quả chỉ vào cache.
- Issue không theo dõi lúc chạy job → chỉ giữ mục `requested` (như issue đóng). `IssueContentReader` trả thêm `listening`.
- Tạm dừng: port `QueuePauseStore` (adapter `SettingStore`, khoá `translation.queuePaused`); `pump()` không `claimNext` khi tạm dừng (kể cả `drain()`); job đang chạy chạy nốt; `PauseQueue`/`ResumeQueue` (resume → `nudge()`), `[queue] PAUSE|RESUME`, `[queue] START … paused=1`.
- core-translate: `Translator.translate(request, { signal? })` (tuỳ chọn); `runClaudeCli({ signal })`, `CliFailureReason` thêm `aborted`; kill cây process (Windows `taskkill /T /F`, Cần kiểm chứng) dùng chung với timeout.
- Read model `QueueQuery` (`GET /api/queue`): ba nhóm `running` / `waiting` (theo thứ tự worker lấy) / `failed`, kèm `paused`; hàng chứa title Nhật + bản dịch (nếu có), số nội dung, lý do mạnh nhất, `nextAttemptAt`, `attempts/maxAttempts`, `cancelling`. `RetryFailedJob` đưa job lỗi về `queued` ("Dịch lại").
- `drain()` giữ tally tới khi trả báo cáo (không reset ở đầu lần gọi).

## Events
- (006b) `IssueTranslationCancelled { projectId, issueId, occurredAt }`: người dùng huỷ/dừng việc dịch một issue; Tracking nghe và đặt issue không theo dõi.
- `TranslationReady { projectId, issueId, contents: [{ contentId, reason }], occurredAt }` (006, thay dạng nháp `{ contentId, direction }`): một event mỗi job, không chứa text; kiểu ở `apps/app/src/tools/translator/shared/events/translation-events.ts`.
