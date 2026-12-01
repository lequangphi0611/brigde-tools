# 006 — Hàng đợi dịch bền (bảng `job`)

- Trạng thái: done
- Context: Translation (phần phía app: `apps/app/src/contexts/translation/{domain,application,infrastructure}`, ADR-0012 Proposed); dùng event của Tracking (005b), `CachingTranslator` (003), cấu hình app (005c)
- Cần UI: không

> Nguồn: dòng 006 trong `docs/product/roadmap.md` (M2). Phụ thuộc 003, 004 (xong); 005b/005c (xong) đã phát `IssueDiscovered` / `ContentChanged` qua bus đồng bộ trong transaction (ADR-0011). 006 là **bên nghe đầu tiên** của các event đó.
>
> Quyết định đã có của user (2026-12-01): chưa đo thời gian dịch theo độ dài trước 006, user sẽ đo khi vận hành thật ⇒ số job song song, timeout, số lần thử, backoff phải **cấu hình được** với mặc định hợp lý, không hard-code. Dòng log `[translate]` của 006 in số ký tự và thời gian mỗi job để user đo.
>
> GATE 1 (2026-12-01): user duyệt toàn bộ đề xuất trong "Câu hỏi mở" (Câu 1–9). Theo Câu 9, **story 006 = Phần A (AC-1…23)**; Phần B (AC-24…26, bảng kiểm Windows, bước 6–9 của kế hoạch) thuộc story **006c**, giữ lại ở đây làm đầu vào cho spec 006c, không implement trong 006.

## User story
Là người dùng theo dõi board Projects v2 tiếng Nhật, tôi muốn mỗi issue mới, comment mới hay nội dung bị sửa mà poller phát hiện được tự động đưa vào một hàng đợi dịch lưu trong DB, chạy tối đa vài lần dịch cùng lúc, gộp các thay đổi của cùng một issue vào một lần gọi `claude -p`, tự thử lại có giới hạn khi lỗi, và không mất việc khi app khởi động lại, để mở ra là có bản dịch tiếng Việt mà không phải tự dịch, và để toast (007) và trang issue (008) có bản dịch cùng trạng thái "đang dịch / dịch lỗi" để dùng.

## Phản biện story (analyst)
1. **"Ưu tiên mục liên quan tới tôi" chưa làm được ở 006.** Phải biết login của "tôi" (port `GitHubGateway` chưa có `viewer`) và phát hiện assign/mention, cả hai thuộc 014 (M4). Làm ở 006 nghĩa là kéo một phần 014 lên M2. **Đồng ý với đề xuất của orchestrator: bỏ phần "liên quan tới tôi" khỏi 006, chuyển sang 014.** Nhưng **không nên bỏ hẳn ưu tiên**: 006 đã có một tiêu chí ưu tiên dùng được ngay mà không cần 014: job có nội dung mới (`new_issue` / `new_comment`, thứ sẽ có toast) chạy trước job chỉ gồm nội dung bị sửa (`edited`, dịch lại im lặng). Cột `priority` vì thế có lý do tồn tại ngay ở 006, và 014 chỉ thêm một mức cao hơn (Câu 1).
2. **Tham số song song và timeout đã có chỗ trong cấu hình Claude CLI.** `config/claude-cli.local.json` đã có `concurrency` (1–4, mặc định 2, ADR-0003: "Theo thiết kế, tối đa 2 job song song"; spec 001: "`concurrency` là việc của hàng đợi 006") và `timeoutSeconds` (10–1800, mặc định 300, tính **cho mỗi lần gọi con**). Thêm cùng tham số vào `<dataDir>/config.json` thì có hai nơi cùng ý nghĩa. Đề xuất dùng lại hai trường đó, chỉ thêm tham số retry vào `AppConfig` (Câu 2).
3. **"≈70 lần gọi/giờ" đã lỗi thời.** Con số đó tính từ ~100 giây/lần. Lần đo trên issue thật (spike Lần 5) mất 154 giây cho 1024 ký tự, tức khoảng 47 lần/giờ với 2 job song song. Con số này không vào AC, chỉ là cấu hình; dòng `[translate]` ghi `chars=` và `ms=` để user đo.
4. **Ranh giới context là quyết định khó đảo ngược.** `core-translate` không được import `apps/` và dùng chung với tool dịch chat, nhưng job gắn với `ContentId`, `ContentChanged`, SQLite, `Clock` của app. CLAUDE.md hiện ghi `contexts/translation/infrastructure/` **chỉ** chứa adapter cho port của core-translate. 006 đề xuất mở rộng thành phần Translation phía app có `domain/` + `application/` riêng. Đã viết ADR-0012 (Proposed); cần sửa câu đó trong CLAUDE.md sau khi user đồng ý (Câu 3).
5. **Kết quả dịch không thể chỉ nằm trong cache 003.** Khoá cache gồm `glossaryVersion` + `promptVersion` + `configuredModel`. Muốn 008 đọc bản dịch từ cache thì phải tính lại khoá đúng lúc đọc, và đổi glossary hay prompt là bản dịch cũ "biến mất" khỏi trang issue. Đề xuất thêm bảng `content_translation` (bản dịch hiện hành của từng `Content`), cache vẫn giữ để chống dịch lại (Câu 4).
6. **Cỡ: sát ngưỡng L.** Phần logic (domain job, migration, handler, worker, retry, khôi phục, kết quả, harness) đã bằng cỡ 005b; cộng phần lắp nhánh thật, cấu hình và bảng kiểm Windows thì vượt M. Đề xuất tách như 005b/005c: **006** (logic, kiểm trọn trong container) và **006c** (lắp nhánh thật + cấu hình + kiểm trên Windows) (Câu 9). Spec giữ cả hai phần, có ranh giới rõ (Phần A / Phần B) để tách được ngay.
7. **Không có e2e.** 006 không đổi UI, không bắn toast. Mọi kết quả chỉ thấy được trong DB hoặc dòng log; muốn e2e thì phải mở endpoint `/__test__` đọc bảng nội bộ, mà làm vậy là khoá chi tiết cài đặt chứ không phải hành vi người dùng. Đề xuất bỏ bước `e2e-writer` (như 005b) và khoá bằng Vitest (unit + tích hợp trong process với SQLite thật). Phần harness (`/__test__/translate`, gây lỗi cho translator) vẫn làm ở 006 để e2e của 007/008 dùng (Câu 8).

## Phạm vi
**Phần A (006, kiểm trọn trong container)**
- Domain thuần của job: gộp mục, thứ tự ưu tiên, chính sách thử lại, chuyển trạng thái, gộp khi khôi phục.
- Migration `0004-translation-job.sql`: bảng `job`, `job_content`, `content_translation`.
- Repository `TranslationJobRepository` (port đồng bộ) + `SqliteTranslationJobRepository`.
- Handler `ContentChanged` → tạo hoặc gộp job, chạy đồng bộ trong transaction của Tracking (ADR-0011).
- Port đọc nội dung `IssueContentReader` (Translation khai báo) + adapter đọc qua `TrackingRepository` (ACL).
- `TranslationWorker`: lấy job theo thứ tự, tối đa N job song song, gọi `Translator` (đã bọc `CachingTranslator`), lưu `content_translation`, phát `TranslationReady`, thử lại có giới hạn, khôi phục job dở khi khởi động; dòng log `[translate]` / `[queue]`.
- Event `TranslationReady` (`shared/events/translation-events.ts`).
- Chế độ fake: lắp handler + worker (không tự chạy); `POST /__test__/translate`, `POST /__test__/translator/failures`; `Harness.runTranslation()`, `Harness.failTranslations()`.

**Phần B → story 006c (Câu 9, đã duyệt; không làm trong 006)**
- `AppConfig.translationQueue` (`maxAttempts`, `retryBaseDelaySec`, `retryMaxDelaySec`); đọc `concurrency` từ cấu hình Claude CLI (chờ Câu 2).
- Nhánh adapter thật: đăng ký handler, khôi phục khi khởi động, chạy vòng lặp worker sau khi server lên, dừng khi SIGINT/SIGTERM.
- Bảng kiểm trên Windows thật; số đo `chars=`/`ms=` ghi vào `docs/spikes/claude-cli-windows.md`.

**Không làm:** "liên quan tới tôi" (014), toast (007), trang issue và trạng thái trên UI (008), trang hàng đợi, huỷ/dừng job, tạm dừng hàng đợi (006b), Dịch ngay (011), glossary lưu ở app (015: 006 gửi glossary rỗng), dịch lại khi glossary đổi (012), unlisten issue (006b), xoá job khi xoá project (016), dọn `content_translation` hay cache, log ra file (009), kill process `claude` khi tắt app.

## Thiết kế

### Ranh giới context (ADR-0012, Proposed)
- `packages/core-translate` **không đổi**: vẫn là `Translator`, `CachingTranslator`, cache port. Tool dịch chat không cần hàng đợi bền.
- Phần Translation phía app: `apps/app/src/contexts/translation/`
  - `domain/`: `TranslationJob`, `JobItem`, `jobPriority`, `retryDecision`, `mergeJobItems` (thuần, không I/O, không import Tracking).
  - `application/`: port `TranslationJobRepository`, port `IssueContentReader`, `EnqueueOnContentChanged` (handler), `TranslationWorker`, `TranslationReport` + `formatTranslateLine`.
  - `infrastructure/`: `SqliteTranslationCache` (đã có), `SqliteTranslationJobRepository`, `TrackingIssueContentReader` (adapter của `IssueContentReader`, bọc `TrackingRepository` của Tracking và ánh xạ sang kiểu của Translation; đây là chỗ **duy nhất** Translation chạm vào Tracking, và chỉ ở tầng infrastructure).
- Ai subscribe: `composition-root.ts` đăng ký `EnqueueOnContentChanged` cho `ContentChanged` trên `InProcessEventBus` (cả fake lẫn thật). 006 **không** nghe `IssueDiscovered`, vì `ContentChanged(new_issue)` đã mang mọi `contentIds`.
- Tracking không biết gì về job. Translation không đọc bảng của Tracking bằng SQL.

### Dữ liệu (migration `0004-translation-job.sql`)
Thời gian là TEXT ISO UTC lấy từ `Clock` (ADR-0008).

| Bảng | Cột | Ghi chú |
|---|---|---|
| `job` | `id` INTEGER PK AUTOINCREMENT, `project_id`, `issue_id`, `status` (`queued`/`running`/`failed`), `priority` INTEGER, `attempts` INTEGER, `next_attempt_at` (NULL = chạy được ngay), `last_error` (NULL hoặc mã lỗi), `created_at`, `updated_at`, `started_at` | Một job = một issue. Job xong thì **xoá hàng** (kết quả nằm ở `content_translation`) |
| `job_content` | `job_id` (FK → `job` ON DELETE CASCADE), `content_id`, `reason` (`new_issue`/`new_comment`/`edited`); PK (`job_id`, `content_id`) | Mục của job (`JobItem`) |
| `content_translation` | `content_id` PK, `issue_id`, `source_hash` (sha256 của text gốc **đã gửi dịch**), `text` (bản dịch), `model` (NULL nếu không gọi engine), `translated_at` | Bản dịch hiện hành của một `Content` (chờ Câu 4). 008 so `source_hash` với `Content.hash` để biết bản dịch đã cũ chưa |

Index ép invariant:
- `UNIQUE (issue_id) WHERE status IN ('queued','failed')`: mỗi issue tối đa **một** job đang chờ hoặc lỗi.
- `UNIQUE (issue_id) WHERE status = 'running'`: mỗi issue tối đa **một** job đang dịch.
- `(status, priority, created_at)` để lấy job.

`last_error`: mã `TranslationFailureReason` (`not_configured`/`input_too_large`/`timeout`/`process_failed`/`bad_output`) hoặc `internal`. Không lưu message hay `stderrTail`.

### Tạo và gộp job (handler `ContentChanged`, đồng bộ, trong transaction của Tracking)
Đầu vào: `ContentChanged { projectId, issueId, contentIds, reason, occurredAt }`. Chỉ ghi bảng `job` / `job_content`; không gọi `claude`, không `await`.

| Issue đang có | Hành động |
|---|---|
| Không có job `queued`/`failed` (có thể có job `running`) | Tạo job `queued`, `attempts = 0`, `next_attempt_at = NULL`, mục = `contentIds` với `reason` |
| Job `queued` | Gộp mục vào job đó |
| Job `failed` | **Mở lại** job đó: gộp mục, `status = queued`, `attempts = 0`, `next_attempt_at = NULL`, giữ `last_error` tới lần chạy sau. Thay đổi mới là một cơ hội mới, và mục lỗi cũ được thử lại cùng |

- Gộp mục: theo `content_id`; trùng thì giữ `reason` mạnh hơn theo thứ tự `new_issue` > `new_comment` > `edited` (bên báo cần biết đây là nội dung mới).
- Job `running` của cùng issue **không** bị sửa; job mới chờ tới khi job đang dịch xong (luật lấy job).
- `priority` tính lại sau mỗi lần gộp: `jobPriority(items)` = 1 nếu có mục `new_issue`/`new_comment`, 0 nếu chỉ có `edited`. 014 sẽ thêm mức 2 cho "liên quan tới tôi" (chờ Câu 1).
- `created_at` giữ nguyên khi gộp (không bị đẩy xuống cuối hàng); `updated_at` = `occurredAt`.
- Handler ném lỗi (vd. lỗi SQLite) → transaction của issue đó rollback, chu kỳ poll đếm `failed=1`, chu kỳ sau phát lại (ADR-0011). Không có job "mồ côi".

### Lấy job và chạy (`TranslationWorker`)
- **Lấy job** (`claim`, một `UnitOfWork`): job `queued` có `next_attempt_at` NULL hoặc ≤ `Clock.now()`, issue **không** có job `running`; sắp `priority` giảm dần, rồi `created_at`, rồi `id`. Đặt `running`, `attempts + 1`, `started_at = now`.
- **Song song**: số job `running` do worker này chạy không vượt `concurrency` (đọc mỗi lần bơm; chờ Câu 2). Mỗi lần một slot rảnh thì lấy job kế tiếp.
- **Dựng yêu cầu** (ngoài transaction): `IssueContentReader.read(issueId, contentIds)` → `{ closed, title, contents: [{ contentId, kind, text, hash, createdAt }] }` (đọc **lúc chạy**, nên luôn là text mới nhất).
  - Issue đang đóng → bỏ job (chờ Câu 5).
  - Mục không còn tìm thấy → bỏ mục đó. Job không còn mục nào → xoá job, không gọi translator, không event.
  - `TranslationRequest`: `direction = ja→vi`; `segments` = các mục theo thứ tự title, body, comment theo `createdAt`, `id` = `ContentId`; `context.glossary = []` (tới 015); `context.hint` = title gốc tiếng Nhật khi title **không** nằm trong job (vd. job chỉ có comment), ngược lại không có hint (chờ Câu 6).
- **Thành công** (một `UnitOfWork`): ghi đè `content_translation` cho mọi mục (`source_hash` = hash của text đã gửi, `text` = kết quả **nguyên văn**, `model`), xoá job, `publish([TranslationReady])`.
- **Thất bại**: `retryDecision(error, attempts, policy)`:

| Lỗi | Quyết định |
|---|---|
| `TranslationFailure` `timeout` / `process_failed` / `bad_output`, hoặc lỗi khác (`internal`) | `attempts < maxAttempts` → `queued`, `next_attempt_at = now + delay(attempts)`; ngược lại → `failed` |
| `input_too_large` | `failed` ngay (thử lại không giúp gì) |
| `not_configured` | `queued`, `attempts` **trừ lại** lần vừa tính, `next_attempt_at = now + retryMaxDelaySec`; không bao giờ thành `failed` vì lý do này (chờ Câu 7) |

  - `delay(n) = min(retryBaseDelaySec × 2^(n−1), retryMaxDelaySec)`; mặc định 60 / 1800 giây, `maxAttempts = 3` → thử lại sau 60s rồi 120s.
  - Khi trả job về `queued` mà issue đã có job `queued` khác (tạo ra lúc đang dịch) → **gộp vào job đó** (hợp mục, `attempts` = lớn hơn, `next_attempt_at` = muộn hơn, `priority` tính lại) rồi xoá job vừa lỗi. Khi job thành `failed` mà đã có job `queued` cùng issue → gộp mục lỗi vào job `queued` (mục lỗi được thử lại cùng thay đổi mới) và xoá job lỗi. Hai invariant unique luôn giữ.
  - `last_error` = mã lỗi; `updated_at` = now.
- **Lỗi của chính worker** (đọc/ghi DB): không làm dừng vòng lặp; in `[translate] FAIL storage …`; job có thể đứng ở `running` tới lần khôi phục sau (khởi động lại).

### Khôi phục khi khởi động (`recover`)
Một `UnitOfWork`, chạy **trước** lần bơm đầu tiên:
- Mọi job `running` (process trước chết hoặc bị tắt giữa chừng) → `queued`, `next_attempt_at = NULL`, giữ `attempts` (lần dở vẫn tính là một lần thử, để job làm process chết không lặp mãi). Có job `queued` cùng issue → gộp như trên.
- Job `queued` / `failed` giữ nguyên. Job `failed` **không** tự mở lại khi khởi động.
- In `[queue] START recovered=<n> queued=<n> failed=<n>`.

### Vòng lặp
- `TranslationWorker.pump()`: lấp đầy slot rảnh bằng job chạy được ngay; không đợi job chạy xong.
- `TranslationWorker.drain()` (chế độ fake + test): bơm, chờ, lặp tới khi không còn job nào chạy được **tại giờ hiện tại** và không còn job đang chạy; trả `TranslationReport` (`{ ok, retried, failed, skipped, remaining }`).
- Nhánh thật (`start()`/`stop()`): sau `recover`, bơm ngay; bơm lại khi (a) một job xong, (b) handler vừa thêm job (handler chỉ gọi `worker.nudge()`, việc bơm hẹn sau commit qua `setImmediate`; transaction rollback thì lần bơm chỉ không thấy gì), (c) hẹn giờ tới `next_attempt_at` sớm nhất, (d) nhịp an toàn mỗi 60 giây. Hàm hẹn giờ tiêm vào (test không chờ thật). `stop()` không lấy job mới; job đang chạy để nguyên, lần khởi động sau khôi phục.

### Event `TranslationReady` (`apps/app/src/shared/events/translation-events.ts`)
```ts
interface TranslationReady {
  readonly type: "TranslationReady";
  readonly projectId: string;
  readonly issueId: string;
  readonly contents: ReadonlyArray<{ readonly contentId: string; readonly reason: ContentChangeReason }>;
  readonly occurredAt: string;
}
```
- Thay dạng nháp `TranslationReady { contentId, direction }` trong `bounded-contexts/translation.md`: một event mỗi job (mỗi issue), có `reason` từng mục để 007/014 chọn toast mà không phải đọc bảng của Translation. Chiều dịch luôn ja→vi ở MVP nên bỏ `direction`.
- Phát trong transaction lưu kết quả; 006 chưa có bên nghe.

### Dòng log (stdout; không bao giờ in owner, node id, `ContentId`, title hay nội dung)
```
[queue] START recovered=1 queued=3 failed=0
[translate] OK job=17 segments=3 chars=1450 engine=called attempt=1 ms=153842
[translate] OK job=18 segments=1 chars=210 engine=skipped attempt=1 ms=4
[translate] RETRY job=19 reason=timeout attempt=1/3 next=60s ms=300012
[translate] FAIL job=19 reason=timeout attempt=3/3 ms=300010
[translate] FAIL job=20 reason=input_too_large attempt=1/3 ms=12
[translate] WAIT job=21 reason=not_configured next=1800s
[translate] SKIP job=22 reason=closed
[translate] FAIL storage sqlite=5
```
- `job` là id số của hàng `job` (không phải dữ liệu công ty). `chars` = tổng độ dài text gốc của các đoạn gửi đi (trước khi che; để user đo thời gian theo độ dài). `engine` = `called` nếu `model !== null`, ngược lại `skipped`.

### Cấu hình (Phần B; chờ Câu 2)
`<dataDir>/config.json` thêm khối tuỳ chọn (thiếu khối = mặc định, file của 005c vẫn hợp lệ):
```json
{ "translationQueue": { "maxAttempts": 3, "retryBaseDelaySec": 60, "retryMaxDelaySec": 1800 } }
```
- `maxAttempts` số nguyên 1–10; `retryBaseDelaySec` 10–3600; `retryMaxDelaySec` 60–86400 và ≥ `retryBaseDelaySec`. Sai → `config_invalid field=translationQueue.<tên>`.
- `concurrency` (1–4, mặc định 2) và `timeoutSeconds` (10–1800, mặc định 300, **mỗi lần gọi con**) lấy từ cấu hình Claude CLI như ADR-0003, đọc lại mỗi lần, đổi không cần restart. Đọc cấu hình Claude CLI lỗi → `concurrency = 2` (job vẫn lỗi `not_configured` khi chạy). Không có timeout riêng cho cả job: job dài bị chia thành nhiều lần gọi con tuần tự (ADR-0006), mỗi lần có `timeoutSeconds` riêng.

### Chế độ fake và harness
- `buildDeps("fake")`: đăng ký handler trên bus của `PollCycle`; dựng `TranslationWorker` với `CachingTranslator(ScriptedTranslator(FakeTranslator))`, `ControllableClock`, `concurrency = 2`, chính sách mặc định. **Không** tự chạy vòng lặp, không chạy `recover` tự động.
- `ScriptedTranslator` (`apps/app/src/test-harness/`): decorator, ném `TranslationFailure(reason)` cho `n` lần gọi kế tiếp rồi chuyển cho translator bên trong. Không sửa `FakeTranslator` của core-translate.
- `POST /__test__/translate` → `worker.drain()`, trả `TranslationReport` JSON. Tất định: retry chỉ chạy khi test đặt đồng hồ qua `next_attempt_at` rồi gọi lại.
- `POST /__test__/translator/failures` `{ count, reason }` → nạp lỗi cho `ScriptedTranslator`.
- `/__test__/reset` xoá thêm bảng job (tự có qua `clearAllTables`) và lỗi đã nạp.
- `Harness.runTranslation()`, `Harness.failTranslations(count, reason)` trong `e2e/support/harness.ts` (không đụng `e2e/specs/`). Cách dùng cho e2e của 007/008: `seedIssues` → `runPoll()` → `seedIssues` thêm → `runPoll()` → `runTranslation()`.

## Acceptance criteria
Không có e2e (Phản biện 7, chờ Câu 8). Khoá bằng Vitest: domain thuần; repository + handler + worker với SQLite `:memory:` (helper chung), `ControllableClock`, `FakeTranslator` / translator điều khiển được (deferred promise để kiểm song song); tích hợp trong process qua `buildDeps("fake")` + `PollCycle` + `FakeGitHub`; nhánh thật với thư mục tạm, `fake-gh.mjs` và `fake-claude-cli.mjs`.

```gherkin
# ---------- Phần A ----------
Scenario: AC-1 Issue mới tạo một job
  Given project đã lấy mốc
  When chu kỳ poll phát ContentChanged { issueId: N, reason: new_issue, contentIds: [title:N, body:N, comment:c1] }
  Then có đúng một job của N: status queued, attempts 0, priority 1, next_attempt_at NULL
  And job có 3 mục, mỗi mục reason new_issue
  And translator chưa được gọi
  And job và dữ liệu Tracking của N cùng được commit trong transaction của N

Scenario: AC-2 Gộp thay đổi của cùng issue vào job đang chờ
  Given issue A có job queued với mục [comment:c1 (new_comment)]
  When chu kỳ sau phát ContentChanged(new_comment, [comment:c2]) rồi ContentChanged(edited, [body:A]) cho A
  Then A vẫn chỉ có một job queued, mục [comment:c1, comment:c2 (new_comment), body:A (edited)], created_at không đổi
  When có ContentChanged(edited, [comment:c1])
  Then mục comment:c1 giữ reason new_comment (không có mục trùng)

Scenario: AC-3 Job chỉ có nội dung bị sửa xếp sau job có nội dung mới
  Given job X (chỉ edited) tạo lúc 10:00, job Y (new_comment) tạo lúc 10:05, job Z (new_issue) tạo lúc 10:06, concurrency 1
  When worker chạy hết
  Then thứ tự gọi translator là Y, Z, X
  Given cùng ba job như trên, nhưng trước khi worker chạy X nhận thêm một mục new_comment
  Then priority của X thành 1 và thứ tự gọi là X, Y, Z (cùng mức thì job tạo sớm hơn chạy trước)

Scenario: AC-4 Event bị rollback thì không có job
  Given bus có handler của 006 và một handler khác ném lỗi với event của issue N1
  When chu kỳ poll xử lý N1 và N2
  Then không có job nào của N1 (rollback cùng dữ liệu Tracking), có job của N2
  And chu kỳ sau (handler kia hết lỗi) tạo đúng một job của N1

Scenario: AC-5 Tối đa N job chạy cùng lúc
  Given 3 issue A, B, C mỗi issue một job queued, concurrency 2, translator không trả kết quả cho tới khi test cho phép
  When worker bơm
  Then đúng 2 lời gọi translator đang chờ, 2 job running, 1 job queued
  When một lời gọi hoàn tất
  Then job thứ ba được lấy và lời gọi thứ ba bắt đầu; không lúc nào quá 2 lời gọi đang chờ
  Given concurrency 1
  Then không lúc nào quá 1 lời gọi đang chờ

Scenario: AC-6 Một issue không có hai job chạy cùng lúc
  Given job J1 của A đang running
  When chu kỳ poll phát ContentChanged(new_comment, [comment:c9]) cho A
  Then có job J2 queued của A, J1 không đổi mục
  And worker còn slot rảnh nhưng không lấy J2 khi J1 còn running
  When J1 xong
  Then J2 được lấy và chỉ chứa comment:c9

Scenario: AC-7 Dịch thành công
  Given job của N có mục [title:N, body:N, comment:c1], text gốc lấy qua IssueContentReader
  When worker chạy job với FakeTranslator
  Then translator nhận đúng một TranslationRequest: direction ja→vi, segment id theo thứ tự title:N, body:N, comment:c1, glossary rỗng, không có hint
  And content_translation có 3 hàng với text "[vi] <text gốc>", source_hash = hash text gốc, model "fake", translated_at = giờ của Clock
  And job bị xoá
  And có đúng một TranslationReady { issueId: N, contents: [{title:N,new_issue},{body:N,new_issue},{comment:c1,new_issue}] }, không chứa text
  And lưu kết quả, xoá job và phát event cùng một transaction (event handler ném lỗi → không có content_translation; job không đứng running: được đưa về queued như một lần thử lỗi `internal`, next_attempt_at theo backoff, hoặc failed nếu hết lượt; lệnh đưa về này chạy trong transaction riêng, chính nó lỗi thì job đứng running tới lần recover sau) [sửa sau review, user duyệt 2026-12-01]

Scenario: AC-8 Job chỉ có comment mang title gốc làm ngữ cảnh
  Given job của A chỉ có [comment:c2]
  When worker chạy job
  Then request có một segment comment:c2 và context.hint chứa title gốc tiếng Nhật của A

Scenario: AC-9 Nội dung bị sửa khi job đang chờ
  Given job queued của A có mục body:A với text "旧"
  When poll lưu body mới "新" và phát ContentChanged(edited, [body:A])
  And worker chạy job
  Then translator nhận "新", content_translation của body:A có source_hash = hash("新")

Scenario: AC-10 Giữ nguyên code block, link và nội dung chỉ gồm phần giữ nguyên
  Given comment:c1 là "```ts\nconst a = 1\n```" (chỉ code block) và body:N có chữ Nhật kèm link và inline code
  When worker chạy job với FakeTranslator
  Then content_translation của comment:c1 bằng đúng text gốc và body:N bằng đúng kết quả translator trả về (không trim, không chuẩn hoá)
  Given job chỉ gồm các mục như comment:c1
  Then translator bên trong không được gọi, dòng log có engine=skipped, job vẫn xong và có TranslationReady

Scenario: AC-11 Thử lại có giới hạn với lỗi tạm thời
  Given maxAttempts 3, retryBaseDelaySec 60, retryMaxDelaySec 1800, giờ 10:00:00
  And translator ném TranslationFailure("timeout") ở lần gọi đầu
  When worker chạy hết
  Then job queued, attempts 1, last_error timeout, next_attempt_at 10:01:00
  When đồng hồ ở 10:00:59 và worker chạy hết
  Then translator không được gọi thêm
  When đồng hồ ở 10:01:00, translator ném process_failed, worker chạy hết
  Then attempts 2, next_attempt_at 10:03:00 (delay 120s)
  When đồng hồ ở 10:03:00 và translator thành công
  Then job xong như AC-7

Scenario: AC-12 Hết số lần thử thì job lỗi
  Given maxAttempts 3 và translator luôn ném bad_output
  When worker chạy hết, mỗi lần đặt đồng hồ tới next_attempt_at
  Then sau lần gọi thứ 3 job có status failed, attempts 3, last_error bad_output
  And đặt đồng hồ thêm 1 ngày rồi chạy hết thì translator không được gọi thêm
  And không có content_translation và không có TranslationReady của issue đó

Scenario: AC-13 Đoạn quá dài thì lỗi ngay
  When translator ném TranslationFailure("input_too_large") ở lần đầu
  Then job failed, attempts 1, không hẹn thử lại

Scenario: AC-14 Chưa cấu hình Claude CLI thì chờ, không thành lỗi
  Given retryMaxDelaySec 1800, maxAttempts 3
  When translator ném not_configured 5 lần liên tiếp (mỗi lần đặt đồng hồ tới next_attempt_at)
  Then job vẫn queued, attempts 0, last_error not_configured, next_attempt_at = giờ lần gọi cuối + 1800s
  When translator thành công ở lần kế tiếp
  Then job xong

Scenario: AC-15 Lỗi không phải TranslationFailure
  When translator ném Error thường
  Then job được xử lý như lỗi tạm thời với last_error internal (tính một lần thử)

Scenario: AC-16 Thay đổi mới mở lại job lỗi
  Given job của A có status failed, attempts 3, mục [body:A]
  When chu kỳ poll phát ContentChanged(new_comment, [comment:c5]) cho A
  Then A có đúng một job: status queued, attempts 0, mục [body:A, comment:c5]
  And worker chạy hết thì translator nhận cả body:A và comment:c5
  Given job của A có status failed với last_error input_too_large, mục [body:A]
  When chu kỳ poll phát ContentChanged(new_comment, [comment:c5]) cho A
  Then A có đúng một job queued, attempts 0, chỉ có mục [comment:c5] (mục của job input_too_large không đi theo; chờ 011 Dịch ngay)
  And áp dụng tương tự khi job input_too_large gộp vào job queued tạo lúc đang dịch (AC-17): job queued giữ nguyên, không nhận mục lỗi
  [bổ sung sau review, user duyệt 2026-12-01: tránh một mục quá dài chặn mọi comment sau của issue]

Scenario: AC-17 Job lỗi hoặc thử lại gộp với job mới tạo lúc đang dịch
  Given J1 của A running với mục [comment:c1], J2 của A queued với mục [comment:c2] (tạo lúc J1 đang chạy)
  When J1 lỗi tạm thời (attempts 1)
  Then A chỉ còn một job queued: mục [comment:c1, comment:c2], attempts 1, next_attempt_at theo backoff
  Given tương tự nhưng J1 hết số lần thử
  Then A chỉ còn một job queued chứa cả comment:c1 và comment:c2, không còn job failed

Scenario: AC-18 Job dở được chạy lại sau khi khởi động lại
  Given file DB trong thư mục tạm có job J1 của A ở running (attempts 1) và job J2 của B ở queued
  When mở lại DB, dựng worker và recover
  Then J1 thành queued, next_attempt_at NULL, attempts vẫn 1
  And log "[queue] START recovered=1 queued=2 failed=0"
  When worker chạy hết
  Then cả A và B có content_translation, không còn job
  Given trước khi recover A còn có job J3 queued
  Then sau recover A chỉ còn một job queued chứa mục của J1 và J3
  Given job J4 của C ở running với attempts = maxAttempts (process chết khi đang dịch nhiều lần)
  When recover
  Then J4 thành failed với last_error internal (gộp như AC-17 nếu C có job queued), không được lấy lại
  [bổ sung sau review, user duyệt 2026-12-01: job làm process chết không lặp mãi]

Scenario: AC-19 Bản dịch đã có trong cache thì không gọi lại engine
  Given content_translation trống nhưng cache 003 đã có bản dịch của mọi đoạn trong job (vd. process chết sau khi gọi engine, trước khi lưu kết quả)
  When worker chạy job
  Then translator bên trong CachingTranslator không được gọi, content_translation được ghi, log engine=skipped

Scenario: AC-20 Issue đã đóng khi tới lượt (chờ Câu 5)
  Given job queued của A, rồi A bị đóng (IssueContentReader trả closed = true)
  When worker lấy job
  Then translator không được gọi, job bị xoá, không có content_translation, không có TranslationReady
  And log "[translate] SKIP job=<id> reason=closed"

Scenario: AC-21 Nội dung không còn tìm thấy
  Given job của A có mục [comment:cX, body:A], IssueContentReader không trả comment:cX
  When worker chạy job
  Then request chỉ có body:A
  Given không mục nào tìm thấy
  Then translator không được gọi, job bị xoá, không có TranslationReady

Scenario: AC-22 Chế độ fake: chạy hàng đợi tất định qua harness
  Given buildDeps("fake"), seedIssues có A → runPoll (BASELINE) → seedIssues thêm issue N → runPoll
  Then có một job của N và chưa có lời gọi dịch nào (không có vòng lặp tự chạy)
  When POST /__test__/translate
  Then trả { ok: 1, retried: 0, failed: 0, skipped: 0, remaining: 0 } và title:N, body:N có bản dịch "[vi] …"
  When POST /__test__/translator/failures { count: 1, reason: "timeout" }, có thay đổi mới, runPoll, POST /__test__/translate
  Then trả retried 1, remaining 1; POST /__test__/clock tới next_attempt_at rồi /__test__/translate trả ok 1
  When POST /__test__/reset
  Then không còn job, content_translation và lỗi đã nạp

Scenario: AC-23 Dòng log chỉ có mã và số
  Given TranslationReport / kết quả job các loại OK, RETRY, FAIL, WAIT, SKIP, FAIL storage, START
  When format
  Then dòng đúng mẫu trong mục "Dòng log"
  And không chứa owner, node id, ContentId, title hay text của bất kỳ đoạn nào (kiểm bằng dữ liệu có chuỗi đánh dấu)

# ---------- Phần B → 006c (không làm trong 006) ----------
Scenario: AC-24 Cấu hình hàng đợi
  Given config.json không có translationQueue
  Then maxAttempts 3, retryBaseDelaySec 60, retryMaxDelaySec 1800
  Given translationQueue.maxAttempts là 0, hoặc 11, hoặc 2.5, hoặc retryMaxDelaySec nhỏ hơn retryBaseDelaySec
  Then lỗi config_invalid field=translationQueue.<tên tương ứng>, không chứa giá trị đã nhập
  Given cấu hình Claude CLI có concurrency 1
  Then worker không chạy quá 1 job cùng lúc; sửa file thành 2 thì lần bơm sau dùng 2 (không restart)
  Given cấu hình Claude CLI không đọc được
  Then concurrency là 2

Scenario: AC-25 Nhánh adapter thật dịch được issue mới
  Given thư mục tạm có config.json hợp lệ, fake gh mức process có board đã lấy mốc, claudeCliConfig trỏ tới fake-claude-cli (mode ok)
  When dựng deps nhánh thật, recover, chạy một chu kỳ poll có issue mới, rồi chờ worker xong
  Then log có "[queue] START …", "[poll] OK … new=1 …" và "[translate] OK job=… engine=called attempt=1 …"
  And content_translation của title/body issue mới có bản dịch từ fake-claude-cli
  When fake-claude-cli ở mode hang với timeoutSeconds 10
  Then log có "[translate] RETRY job=… reason=timeout attempt=1/3 next=60s …"

Scenario: AC-26 Tắt và khởi động lại khi đang dịch
  Given nhánh thật đang chạy một job (fake-claude-cli mode slow)
  When gọi stop() rồi đóng DB
  Then job vẫn running trong DB
  When dựng lại deps trên cùng thư mục và khởi động
  Then log "[queue] START recovered=1 …" và job được chạy lại tới "[translate] OK …"
```

| AC | Khoá bằng | File (đề xuất; implementer giữ đúng tầng) |
|---|---|---|
| AC-2 (phần gộp), AC-3 (priority), AC-11–15 (quyết định thử lại, delay), AC-17 (gộp) | unit (domain thuần) | `apps/app/src/contexts/translation/domain/translation-job.test.ts`, `retry-decision.test.ts` |
| AC-1, AC-2, AC-4, AC-6 (phần tạo job) | unit (handler + `SqliteTranslationJobRepository` `:memory:` + `PollCycle` + `FakeGitHub` + `InProcessEventBus`) | `apps/app/src/contexts/translation/application/enqueue-on-content-changed.test.ts` |
| AC-3, AC-5–21 | unit (worker + repository `:memory:` hoặc file tạm cho AC-18, `ControllableClock`, translator điều khiển được, `IssueContentReader` giả hoặc adapter thật trên `SqliteTrackingRepository`) | `apps/app/src/contexts/translation/application/translation-worker.test.ts` |
| AC-21 (adapter đọc), ánh xạ `TrackingIssueContentReader` | adapter | `apps/app/src/contexts/translation/infrastructure/tracking-issue-content-reader.test.ts` |
| Repository, index unique, cascade | adapter | `apps/app/src/contexts/translation/infrastructure/sqlite-translation-job-repository.test.ts` |
| AC-22 | unit (routes + buildDeps fake) | `apps/app/src/test-harness/routes.test.ts`, `apps/app/src/composition-root.test.ts` |
| AC-23 | unit (hàm format thuần) | `apps/app/src/contexts/translation/application/translate-line.test.ts` |
| AC-24 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts`, `translation-worker.test.ts` |
| AC-25, AC-26 | unit/adapter (thư mục tạm + `fake-gh.mjs` + `fake-claude-cli.mjs`) | `apps/app/src/composition-root.test.ts` |

## Kiểm trên máy Windows thật (Phần B; không tự động, user gõ lại dòng log)
Điều kiện "done" của phần B. Dùng project cá nhân GHES và `config.json` của 005c (`pollIntervalMin: 1`), `config/claude-cli.local.json` đã chạy được (003b).

| Bước | Thao tác | Dòng mong đợi |
|---|---|---|
| 1 | `pnpm start` | `[queue] START recovered=0 queued=0 failed=0`, rồi `[poll] OK …` |
| 2 | Tạo một issue mới ngắn trên board | `[poll] OK … new=1 …`, rồi `[translate] OK job=… segments=2 chars=… engine=called attempt=1 ms=…` |
| 3 | Thêm hai comment vào issue đó trong cùng một phút | `[poll] OK … newComments=2 …`, đúng **một** dòng `[translate] OK … segments=2 …` |
| 4 | Sửa body | `[poll] OK … edited=1 …`, `[translate] OK … segments=1 …` |
| 5 | Comment vào một issue khác có body dài (> 2000 ký tự), Ctrl+C khi chưa có dòng `[translate]`, rồi `pnpm start` lại | `[queue] START recovered=1 …`, rồi `[translate] OK …` cho job đó |
| 6 | Đặt `timeoutSeconds: 10` trong cấu hình Claude CLI, comment mới | `[translate] RETRY … reason=timeout attempt=1/3 next=60s`; trả lại giá trị cũ thì lần thử sau `OK` (không restart) |

Ghi mọi cặp `chars=` / `ms=` vào `docs/spikes/claude-cli-windows.md` (Lần 6): dữ liệu để user chọn `timeoutSeconds` / `concurrency`. Bước lệch → ghi Workflow log, báo user trước khi sửa.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm, đánh dấu "006, draft"): Hàng đợi dịch / worker (`TranslationWorker`), Mục của job (`JobItem`), Ưu tiên job (`jobPriority`), Lấy job (`claim`), Thử lại (`retryDecision`, `nextAttemptAt`, `maxAttempts`), Khôi phục (`recover`), Bản dịch nội dung (`ContentTranslation`), Đọc nội dung issue (`IssueContentReader`), Bản dịch đã sẵn (`TranslationReady`, dạng mới), Cấu hình hàng đợi (`translationQueue`). Sửa định nghĩa `TranslationJob`.
- Aggregate / invariant / event thay đổi (→ `bounded-contexts/translation.md`, đã cập nhật): `TranslationJob` chuyển từ "trong core-translate" sang phần Translation phía app; một job mỗi issue; invariant unique theo issue; luật gộp, thử lại, khôi phục; `TranslationReady` theo issue có `reason` từng mục. `context-map.md`: Translation gồm package + phần phía app. `bounded-contexts/tracking.md`: thêm adapter `TrackingIssueContentReader` đọc qua `TrackingRepository`.
- Port mới: `TranslationJobRepository` (đồng bộ), `IssueContentReader` (đồng bộ) trong `contexts/translation/application/`. `Translator`, `TranslationCache`, `DomainEventPublisher`, `UnitOfWork` không đổi.
- ADR: **ADR-0012 (Proposed)** — hàng đợi dịch phía app: vị trí code, một job mỗi issue, bảng `job` / `job_content` / `content_translation`, đọc nội dung qua port đọc của Tracking, `TranslationReady` theo issue. Sau khi user duyệt: sửa câu về `contexts/translation/infrastructure/` trong `CLAUDE.md` (cần user đồng ý). ADR-0003 không đổi nếu Câu 2 chọn (a).

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Ưu tiên "liên quan tới tôi" (014, chờ Câu 1). Toast (007). Hiển thị bản dịch / trạng thái job (008). Trang hàng đợi, huỷ, dừng, tạm dừng hàng đợi (006b). Dịch ngay (011). Glossary lưu ở app (015). Dịch lại khi glossary đổi (012). Unlisten issue (006b / 019). Xoá job theo project (016).
- Dọn bảng `content_translation` / `translation`; giữ lịch sử job đã xong; số đếm job cho trang tình trạng (009 đọc qua repository).
- Kill process `claude` khi tắt app hoặc khi huỷ (006b / 020). Dọn thư mục `ghit-ai-*` (finding spike).
- Timeout tăng theo số ký tự, trần kích thước job: chờ số đo của bước kiểm Windows.
- Hai instance app cùng chạy trên một DB (020 đảm bảo một instance); `recover` giả định chỉ một process.

## Câu hỏi mở
- [x] 1. **Ưu tiên "liên quan tới tôi".** Đề xuất: bỏ khỏi 006, chuyển sang 014 (cần login "tôi" + phát hiện assign/mention, đều thuộc 014). 006 vẫn có cột `priority` với hai mức: 1 = job có nội dung mới (`new_issue`/`new_comment`, sẽ có toast), 0 = job chỉ có `edited` (dịch lại im lặng); 014 thêm mức 2. Phương án khác: (b) bỏ hẳn ưu tiên, FIFO thuần, 014 thêm cột bằng `ALTER TABLE` (rẻ, nhưng một loạt sửa có thể làm toast issue mới đến muộn); (c) chỉ để cột `priority` mặc định 0 (cột không có tác dụng, không khuyến nghị). Nếu đồng ý thì sửa dòng 006 và 014 trong roadmap.
- [x] 2. **Cấu hình song song / timeout ở đâu.** `concurrency` và `timeoutSeconds` đã có trong cấu hình Claude CLI (ADR-0003; spec 001 nói `concurrency` dành cho 006), có mặc định 2 / 300, có kiểm trong `diagnose`, đọc lại mỗi lần (đổi không cần restart). Đề xuất (a): dùng lại hai trường đó; chỉ thêm `translationQueue { maxAttempts, retryBaseDelaySec, retryMaxDelaySec }` vào `<dataDir>/config.json`. Phương án (b): đưa cả `concurrency` vào `translationQueue` của `config.json`, trường `concurrency` của cấu hình Claude CLI thành không dùng (sửa ADR-0003, `diagnose`, file mẫu). Timeout của cả job: đề xuất **không** thêm, vì mỗi lần gọi con đã có `timeoutSeconds` (tối đa 1800).
- [x] 3. **Vị trí code của hàng đợi (ADR-0012).** Đề xuất: phần Translation phía app có `domain/` + `application/` + `infrastructure/` trong `apps/app/src/contexts/translation/`; `core-translate` không đổi. Sửa câu trong `CLAUDE.md` ("`contexts/translation/infrastructure/` chỉ chứa adapter…"). Phương án khác: đưa domain job (gộp, thử lại) vào `core-translate` để tool dịch chat dùng lại. Không khuyến nghị: tool chat không cần hàng đợi bền, và job gắn với `ContentId`/event của app.
- [x] 4. **Lưu kết quả ở đâu.** Đề xuất: bảng `content_translation` (bản dịch hiện hành theo `ContentId`, có `source_hash`) cho 008 đọc, cache 003 giữ nguyên để chống dịch lại. Phương án khác: chỉ cache, 008 tính lại khoá lúc đọc. Không khuyến nghị: đổi glossary/prompt/model là bản dịch cũ biến khỏi trang issue, 008 phải biết `EngineVersion` và glossary.
- [x] 5. **Issue bị đóng khi job đang chờ.** Đề xuất (a): lúc lấy job, issue đang đóng → bỏ job (không dịch, không event), khớp quy tắc 005b "đang đóng thì không dịch". Hệ quả: issue mở lại thì nội dung trong job đã bỏ không có bản dịch cho tới 011 (Dịch ngay) hoặc lần sửa sau. Phương án (b): vẫn dịch, có `TranslationReady` (tốn một lần gọi; 007 phải tự tránh toast cho issue đã đóng, mà Notification không đọc được Tracking). Phương án (c): giữ job ở trạng thái chờ tới khi mở lại (thêm trạng thái, phức tạp). Issue bị **sửa** khi đang chờ: đã xử lý (gộp vào job, đọc text lúc chạy, AC-9), không cần quyết.
- [x] 6. **Ngữ cảnh cho job chỉ có comment.** Đề xuất: `hint` = title gốc tiếng Nhật khi title không nằm trong job (AC-8). Không gửi body làm ngữ cảnh (dài, tốn `maxInputChars`, tăng thời gian). Có muốn gửi kèm thêm gì không?
- [x] 7. **`not_configured`.** Đề xuất: không tính là một lần thử, chờ `retryMaxDelaySec` rồi thử lại, không bao giờ thành `failed` vì lý do này (AC-14). Lý do: 005c cho khởi động khi chưa có file cấu hình Claude CLI; nếu tính lần thử thì mọi job tạo ra trước khi cấu hình xong sẽ lỗi vĩnh viễn (chưa có 006b để thử lại). Đổi lại, job cứ chờ mãi tới khi cấu hình đúng (thấy qua dòng `WAIT`, 009 sau này). Liên quan: job `failed` không tự mở lại khi khởi động; chỉ mở lại khi issue có thay đổi mới (AC-16) hoặc qua 006b. Đồng ý?
- [x] 8. **Không e2e cho 006.** Đề xuất: bỏ bước `e2e-writer`, khoá bằng Vitest (bảng "Khoá bằng"). Harness (`/__test__/translate`, `/__test__/translator/failures`, `Harness.runTranslation()` / `failTranslations()`) vẫn làm ở 006 cho e2e của 007/008.
- [x] 9. **Tách story.** Đề xuất tách ngay như 005b/005c: **006** = Phần A (AC-1…23, kiểm trọn trong container, cỡ M), **006c** = Phần B (AC-24…26 + bảng kiểm Windows, cỡ S, phụ thuộc 006). M2 chỉ "dùng thật được" sau 006c; 007 phụ thuộc cả hai. Phương án khác: giữ một story, chấp nhận cỡ L.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit, test xanh sau mỗi bước. Commit `feat(translation): … (006)`.)

**Phần A**
1. **Domain thuần** (`contexts/translation/domain/`): `TranslationJob`, `JobItem`, `mergeJobItems` (độ mạnh `reason`), `jobPriority`, `RetryPolicy` + `retryDecision` + `retryDelay`, gộp hai job cùng issue (`mergeJobs`). Kiểu `TranslationReady` ở `shared/events/translation-events.ts`, thêm vào `DomainEvent`. Unit test phần thuần của AC-2, 3, 11–15, 17.
2. **Lưu trữ**: `migrations/0004-translation-job.sql` (`job`, `job_content`, `content_translation`, hai index unique có điều kiện, FK cascade); port `TranslationJobRepository` (`application/`); `SqliteTranslationJobRepository` (`infrastructure/`): `enqueue(event)` (tạo/gộp/mở lại), `claimNext(now, excludeLimit)`, `complete(jobId, translations)`, `reschedule`, `fail`, `drop`, `recover`, `counts()`. Test `:memory:`; kiểm `clearAllTables` gồm bảng mới.
3. **Handler + port đọc**: `EnqueueOnContentChanged`; port `IssueContentReader` + `TrackingIssueContentReader` (bọc `TrackingRepository`: `getIssue` → `closed`, `listContents` → text/hash/kind/createdAt, title). Test AC-1, 2, 4, 6 (phần tạo) bằng `PollCycle` + `FakeGitHub` + `InProcessEventBus` thật; AC-21 phía adapter.
4. **`TranslationWorker`**: `claim` → đọc nội dung → dựng request (thứ tự, hint) → `translate` → `complete`/`reschedule`/`fail`/`drop` → `TranslationReady`; `concurrency` lấy qua hàm tiêm vào; `pump()`, `drain()`, `recover()`; `TranslationReport` + `formatTranslateLine` / `formatQueueStartLine`. Test AC-3, 5–21, 23 với translator điều khiển được (deferred) và `ControllableClock`; AC-18 với file DB tạm.
5. **Chế độ fake + harness + docs**: `ScriptedTranslator` (`test-harness/`); nhánh fake của `buildDeps` đăng ký handler, dựng worker (không vòng lặp); `POST /__test__/translate`, `POST /__test__/translator/failures`, reset lỗi đã nạp; `Harness.runTranslation()` / `failTranslations()`; cập nhật bảng endpoint trong `docs/architecture/testing-harness.md`. AC-22. `pnpm verify` xanh.

> Story 006 kết thúc ở bước 5.

**Phần B → 006c (không làm trong 006)**
6. **Cấu hình**: `AppConfig.translationQueue` (zod, mặc định, kiểm `retryMaxDelaySec ≥ retryBaseDelaySec`); hàm `concurrency()` đọc cấu hình Claude CLI (`loadCliConfig`, lỗi → 2). AC-24.
7. **Nhánh thật**: `buildDeps` thật đăng ký handler, dựng worker với `buildRealTranslator`, `start()`/`stop()` (hẹn giờ tiêm vào, nhịp 60s, hẹn theo `next_attempt_at`, `nudge()` sau commit); `main.ts`: `recover` + `worker.start()` sau server, `worker.stop()` trước `scheduler.stop()` khi tắt. AC-25, 26 với thư mục tạm + `fake-gh.mjs` + `fake-claude-cli.mjs`.
8. **Docs**: mục "Kiểm hàng đợi dịch (006)" trong `docs/spikes/diagnose.md` (khối `translationQueue`, bảng bước/dòng mong đợi, bảng trường `[translate]`); câu trạng thái trong `CLAUDE.md` (cần user đồng ý); sửa câu về `contexts/translation/` trong `CLAUDE.md` theo ADR-0012 (nếu user duyệt Câu 3).
9. **ĐIỂM DỪNG, kiểm trên máy thật** (user): 6 bước ở trên. Orchestrator ghi số đo vào `docs/spikes/claude-cli-windows.md` (Lần 6) và Workflow log. Lệch → báo user, không tự sửa AC.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-01 | Spec draft 26 AC (Phần A: AC-1…23, Phần B: AC-24…26) + bảng kiểm Windows 6 bước. ADR-0012 Proposed. Cập nhật `ubiquitous-language.md`, `bounded-contexts/translation.md`, `bounded-contexts/tracking.md`, `context-map.md` (đánh dấu draft). Đề xuất: không e2e, tách 006/006c, bỏ "liên quan tới tôi" sang 014 nhưng giữ ưu tiên theo `reason`. 9 câu hỏi mở |
| GATE 1 | 2026-12-01 | User duyệt theo đề xuất Câu 1–9. Tách 006 (Phần A) / 006c (Phần B); bỏ bước e2e-writer, khoá bằng Vitest; sửa CLAUDE.md theo ADR-0012 (Câu 3); roadmap cập nhật 006, 006c, 014. Spec approved |
| 4 Implement | 2026-12-01 | Phần A xong (bước 1–5), 5 commit `feat(translation): … (006)`, không e2e mới. Điểm lệch so với spec, đã được orchestrator chấp nhận: (1) `claimNext(now)` không có tham số `excludeLimit`, worker tự đếm job đang chạy so với `concurrency`; (2) thêm `keepItems`, `getTranslation`, `get`, `list` vào `TranslationJobRepository`; (3) `reschedule`/`fail` tự gộp vào job `queued` cùng issue; khi gộp lúc `fail`, job `queued` giữ `attempts` và `nextAttemptAt` của nó (chỉ nhận thêm mục lỗi và `last_error`); (4) `retryDecision(error, attempts, policy, now)` trả `retry`/`wait`/`fail` kèm `delaySec`; (5) `IssueContentReader.read` trả `undefined` nếu issue không còn trong Tracking, coi như không còn mục; (6) thêm hai dòng log ngoài mẫu: `[translate] SKIP job=<id> reason=missing` (không còn mục nào) và `[translate] FAIL internal` (lỗi worker không phải lỗi lưu trữ, vd event handler ném lỗi; job ở `running` tới lần khôi phục); (7) worker tự bơm lại khi một job xong (cả ở `drain()`), nên job vừa gộp/thử lại chạy được ngay sẽ bị lấy lại luôn; (8) `remaining` = số job `queued` + `running`; `wait` tính vào `retried`; (9) mục `Harness.runTranslation()`/`failTranslations()` thêm vào `e2e/support/harness.ts`, không đụng `e2e/specs/`. Phần B (AC-24…26, bước 6–9) để story 006c |
| 6 Review | 2026-12-01 | APPROVE, 0 must-fix. User chọn sửa hết: should-fix 1 (AC-7: lỗi sau khi dịch → đưa job về queued/failed), 2 (AC-18: recover xét maxAttempts), 3 hướng (a) (AC-16: mục của job input_too_large không đi theo thay đổi mới; hướng (b) tách mục quá dài để sau 006b/011), 4 nit (drain chồng, concurrency() ném lỗi → 2, chặn policy delay 0, promise treo ở test AC-17) |
| 4 Implement (sửa review) | 2026-12-01 | Sửa theo review: lỗi sau khi dịch đưa job về queued/failed `internal` trong UoW riêng (nuốt + log nếu chính nó lỗi); `recover(now, maxAttempts)` đưa job hết lượt về failed `internal`; job `input_too_large` không mang mục cũ sang thay đổi mới và không gộp mục vào job queued; `drain()` chồng trả cùng promise; `concurrency()` ném lỗi → 2; `TranslationWorker` từ chối policy có delay/maxAttempts < 1. Log khi lỗi sau dịch: dòng mã lỗi gốc rồi dòng `RETRY`/`FAIL reason=internal` |
| 6 Review vòng 2 | 2026-12-01 | APPROVE, 0 must-fix, 0 should-fix. Nit chuyển sang 006c: (1) `run()` chỉ `settleFailure` khi lỗi từ `process()`, bỏ qua nếu job không còn running (tránh mất mã lỗi gốc); (2) `recover()` ném lỗi khi đang có job chạy hoặc `complete/reschedule/fail` kiểm `status = running`; (4) `maxAttempts` phải nguyên. Ghi chú cho 008: mục `input_too_large` bị bỏ khi mở lại thì mất dấu "dịch lỗi" |
| 5 Verify | 2026-12-01 | `pnpm verify` xanh: 55 file / 685 unit test, e2e lock OK, smoke 1/1 |
