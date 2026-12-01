# 006c — Lắp hàng đợi dịch vào nhánh adapter thật + kiểm trên Windows thật

- Trạng thái: done
- Context: Translation (phần phía app: `TranslationWorker`, `TranslationJobRepository`, ADR-0012); hạ tầng dùng chung (`AppConfig`, nhánh thật của `composition-root.ts`, `main.ts`); dùng `PollCycle` / `PollScheduler` (005b), `startup` (005c), `buildRealTranslator` (003b)
- Cần UI: không

> **Tách từ 006 ở GATE 1 (2026-12-01, Câu 9).** Đầu vào: Phần B của `docs/features/006-translation-job-queue/spec.md` (AC-24…26, mục "Cấu hình", bảng kiểm Windows 6 bước, bước 6–9 của kế hoạch), đã được user duyệt cùng 006. Câu 2 của 006 đã chốt: dùng lại `concurrency` / `timeoutSeconds` của cấu hình Claude CLI, chỉ thêm `translationQueue { maxAttempts, retryBaseDelaySec, retryMaxDelaySec }` vào `<dataDir>/config.json`, **không** có timeout cho cả job.
>
> Đánh số lại: AC-24 (006) → **AC-1**, **AC-2**; AC-25 (006) → **AC-10**; AC-26 (006) → **AC-11**. AC-3…5 là 3 nit dời từ review vòng 2 của 006. AC-6…9, AC-12…14 mới, làm rõ phần mà spec 006 chỉ mô tả một dòng ("`start()`/`stop()`…").
>
> Cập nhật theo code thực tế của 006 (Workflow log 006, khác spec 006): `recover()` của worker gọi `repository.recover(now, maxAttempts)` (job hết lượt → `failed` `internal`); lỗi ngoài lần dịch đi qua `settleFailure(job, "internal")` trong `run()`; worker **tự bơm lại** khi một job xong (`finally → pump()`), nên điều kiện "(a) bơm khi một job xong" của spec 006 đã có; `claimNext(now)` không có `excludeLimit`; `concurrency()` ném lỗi hoặc trả giá trị sai → 2 (đã có); `TranslationWorker` từ chối policy < 1 (đã có, nhưng chưa kiểm số nguyên).

## User story
Là người dùng chạy `pnpm start` trên máy Windows công ty, tôi muốn issue mới, comment mới và nội dung bị sửa mà poller phát hiện được tự động dịch nền bằng `claude -p` (tối đa `concurrency` lần cùng lúc, tự thử lại có giới hạn, job dở được chạy lại sau khi khởi động lại), có số lần thử và khoảng chờ cấu hình được trong `config.json`, và mỗi job in một dòng `[translate]` có `chars=` / `ms=`, để hàng đợi dịch của 006 thật sự chạy trên máy tôi và tôi có số đo thời gian theo độ dài để chọn `timeoutSeconds` / `concurrency`.

## Phản biện story (analyst)
1. **`concurrency` đọc đồng bộ, nhưng `loadCliConfig` của core-translate là `async`.** `TranslationWorker` gọi `concurrency()` đồng bộ trong `pump()`. Không đổi core-translate: thêm adapter nhỏ phía app đọc file bằng `readFileSync` + `checkCliConfig` (đã export) mỗi lần bơm; lỗi đọc/kiểm → 2. Không đổi ADR-0003.
2. **`nudge()` sau commit: đề xuất đổi so với spec 006.** Spec 006 dự định "handler gọi `worker.nudge()`, hẹn bơm qua `setImmediate`". Làm vậy thì handler của bus làm thêm việc ngoài ghi DB, trái quy tắc của ADR-0011 ("handler phải đồng bộ và chỉ ghi DB"). Đề xuất đơn giản hơn: bọc `runCycle` của `PollScheduler` ở composition root, **sau khi `pollCycle.run()` xong** (mọi transaction đã commit, kể cả khi chu kỳ `FAIL`/`PARTIAL`) thì gọi `worker.nudge()`. Job mới bắt đầu chậm hơn vài giây (phần còn lại của chu kỳ), không đáng kể so với ~150 giây một lần dịch. Rollback không cần xử lý riêng: lần bơm chỉ không thấy gì (Câu 1).
3. **Khôi phục phải chạy sau khi server lên, không phải trước.** Trước 020 chưa có cơ chế một instance. Nếu user lỡ chạy `pnpm start` lần thứ hai, instance thứ hai mà `recover` trước khi bind cổng sẽ đưa job đang dịch của instance thứ nhất về `queued`, rồi mới chết vì `EADDRINUSE` — instance thứ nhất sau đó dịch trùng và ghi đè trạng thái. Bind `127.0.0.1:4317` thành công là một "khoá" tạm. Vì vậy thứ tự là: server lên → `recover` → `worker.start()` → `scheduler.start()`. **Cần kiểm chứng trên Windows** rằng instance thứ hai thật sự nhận `EADDRINUSE` (libuv trên Windows có thể cho hai socket cùng bind tuỳ cờ `SO_REUSEADDR` / `SO_EXCLUSIVEADDRUSE`); cách kiểm: bước 7 của bảng kiểm Windows.
4. **Thời gian dịch so với `timeoutSeconds` mặc định là rủi ro thật, nhất là ở bước 5 của bảng kiểm.** Lần đo trên máy thật: 1024 ký tự mất 154s; 1450 ký tự hết giờ ở 120s (spike Lần 5). `maxInputChars` mặc định 30 000 cho mỗi lần gọi con, `timeoutSeconds` mặc định 300. Body > 2000 ký tự (bước 5) rất có thể vượt 300s → `RETRY reason=timeout` ba lần cùng kích thước rồi `FAIL`, mà thử lại với cùng kích thước không giúp gì. 006c **không** sửa chính sách (ngoài phạm vi, chờ số đo), nhưng bảng kiểm dặn đặt `timeoutSeconds` cao (vd. 900) trước bước 5 để lấy được số đo thay vì chỉ thấy timeout (Câu 4).
5. **Số `chars=` / `ms=` chỉ là số đo thô.** `ms` gồm cả khởi động process `claude` (12–16s cho câu ngắn), mọi lần gọi con tuần tự khi job bị chia (`maxInputChars`), và tra cache; `chars` là tổng text gốc trước khi che (kể cả code block được giữ nguyên, kể cả đoạn trúng cache). Hai job chạy song song có thể chậm hơn chạy một mình nếu gateway giới hạn. Để số đo dùng được: chỉ ghi dòng `engine=called`, ghi kèm `concurrency` lúc đo, và đo ít nhất một lần với `concurrency: 1`. Không thêm trường log mới (port `Translator` không trả số lần gọi con).
6. **Windows và hẹn giờ.** `setTimeout` của Node chạy bình thường trên Windows; điểm cần chú ý là máy ngủ (sleep/hibernate) và đồng hồ hệ thống nhảy. `next_attempt_at` tính theo giờ hệ thống (`systemClock`), còn `setTimeout` theo đồng hồ đơn điệu. Đề xuất: hẹn giờ luôn ≤ 60 giây (gộp "nhịp an toàn" và "hẹn theo `next_attempt_at`" vào một timer `min(next_attempt_at − now, 60s)`), mỗi lần thức dậy tính lại theo giờ hệ thống ⇒ sau khi máy thức hoặc đồng hồ nhảy, job tới hạn chạy chậm nhất ~60 giây. Timer `unref()` như `PollScheduler`. Không cần gì riêng cho Windows ngoài đó.
7. **Tắt app trên Windows.** Ctrl+C trong console: Windows gửi `CTRL_C_EVENT` cho cả nhóm process của console, nên process `claude` con cũng nhận và thường dừng theo; Node phát `SIGINT`. `SIGTERM` gần như không xảy ra trên Windows (kill từ Task Manager là `TerminateProcess`, không có handler). Đóng cửa sổ console phát `SIGHUP` (Node có ~10 giây), hiện không xử lý. Mọi trường hợp đều để lại job `running` trong DB và `recover` lần sau xử lý, nên 006c không cần làm thêm. Không kill process `claude` (006b/020).
8. **Cỡ: S là hợp lý.** Phần lớn logic đã có ở 006. Phần mới: cấu hình, đọc `concurrency`, vòng lặp `start/stop/nudge/timer` (một port mới nhỏ), 3 nit, lắp ráp + thứ tự khởi động/tắt, docs, bảng kiểm. Không đề xuất tách.
9. **Không e2e** (như 006, đề xuất giữ). Story không đổi UI, không có toast; mọi kết quả nằm ở dòng log và DB của nhánh thật, mà e2e chỉ chạy nhánh fake. Chế độ fake không đổi hành vi (worker vẫn không tự chạy, e2e của 007/008 vẫn dùng `/__test__/translate`). Khoá bằng Vitest (Câu 5).

## Phạm vi
- **Có:**
  - `AppConfig.translationQueue` (zod, tuỳ chọn, mặc định 3 / 60 / 1800, số nguyên); ánh xạ sang `RetryPolicy`.
  - Adapter đọc `concurrency` đồng bộ từ cấu hình Claude CLI (mỗi lần bơm; lỗi → 2).
  - 3 nit của review 006: `run()` không settle lại job đã xử lý; `recover()` không chạy khi đang có job + chuyển trạng thái chỉ từ `running`; `maxAttempts` nguyên.
  - Vòng lặp của `TranslationWorker` ở nhánh thật: `start()` / `stop()` / `nudge()`, một timer `min(next_attempt_at sớm nhất − now, 60s)`, hàm hẹn giờ tiêm vào. Port thêm `earliestNextAttemptAt(now)`.
  - Nhánh thật của `buildDeps`: đăng ký `EnqueueOnContentChanged` trên bus của `PollCycle`, dựng worker với `buildRealTranslator`, `nudge()` sau mỗi chu kỳ poll, `Deps.translationWorker`.
  - Thứ tự khởi động/tắt (tách khỏi `main.ts` thành hàm test được); dòng `[queue] STOP …`, `[queue] FAIL …`.
  - Docs: mục "Kiểm hàng đợi dịch (006/006c)" trong `docs/spikes/diagnose.md`; câu trạng thái và mô tả `pnpm start` trong `CLAUDE.md`; số đo vào `docs/spikes/claude-cli-windows.md` (Lần 6).
- **Không:** đổi chính sách thử lại theo loại lỗi / theo độ dài (timeout tăng theo ký tự, trần kích thước job: chờ số đo). Kill process `claude` khi tắt (006b/020). Xử lý `SIGHUP`. Toast (007), trang issue (008), trang tình trạng / log ra file (009), cấu hình từ UI (013), một instance / chạy nền (020). Đổi chế độ fake hay harness.

## Thiết kế

### Cấu hình (`<dataDir>/config.json`)
Khối tuỳ chọn (thiếu khối hoặc thiếu trường = mặc định; `config.json` của 005c vẫn hợp lệ, khoá lạ vẫn bị bỏ qua):
```json
{ "translationQueue": { "maxAttempts": 3, "retryBaseDelaySec": 60, "retryMaxDelaySec": 1800 } }
```
| Trường | Kiểu | Khoảng | Mặc định |
|---|---|---|---|
| `maxAttempts` | số nguyên | 1–10 | 3 |
| `retryBaseDelaySec` | số nguyên | 10–3600 | 60 |
| `retryMaxDelaySec` | số nguyên | 60–86400, ≥ `retryBaseDelaySec` | 1800 |

- Sai → `[startup] FAIL config_invalid field=translationQueue.<tên>` (exit 2), không chứa giá trị đã nhập. `retryMaxDelaySec < retryBaseDelaySec` → `field=translationQueue.retryMaxDelaySec`. `translationQueue` không phải object → `field=translationQueue`.
- Đọc một lần khi khởi động (như `pollIntervalMin`); đổi thì chạy lại app.
- `concurrency` (1–4, mặc định 2) và `timeoutSeconds` (10–1800, mặc định 300, **mỗi lần gọi con**) lấy từ cấu hình Claude CLI (`config.claudeCliConfig`), đọc lại mỗi lần (đổi không cần restart). Không có timeout cho cả job.

### Đọc `concurrency` (`contexts/translation/infrastructure/cli-concurrency.ts`, đề xuất tên)
- `cliConcurrency(configPath): () => number`: mỗi lần gọi `readFileSync` + `JSON.parse` + `checkCliConfig` (core-translate) → `config.concurrency`. Không có file / không phải JSON / sai schema / cờ cấm → 2 (job vẫn lỗi `not_configured` khi chạy, chờ như AC-14 của 006).
- Giảm `concurrency` khi đang có job chạy: không dừng job nào; chỉ không lấy thêm tới khi số job đang chạy < giá trị mới.

### Sửa theo review 006 (nit)
1. **`run()` không settle lại job đã xử lý.** Chỉ lỗi ném ra từ `process()` mới dẫn tới `settleFailure(job, "internal")`, và chỉ khi job **vẫn `running`** trong DB (`repository.get(job.id)?.status === "running"`). Lỗi sau khi job đã được xử lý (vd. `log` ném lỗi khi in dòng `WAIT`/`RETRY`/`FAIL`/`OK`) chỉ được nuốt, không đổi DB. Lỗi của chính `log` không bao giờ làm worker dừng hay sinh unhandled rejection.
2. **`recover()` không chạy khi đang có job.** `TranslationWorker.recover()` ném `Error` nếu `inFlight > 0`, không chạm DB. Thêm lớp chặn ở repository: `complete`, `reschedule`, `fail` ném lỗi nếu job không tồn tại hoặc không ở `running` (transaction rollback, không ghi `content_translation`, không event).
3. **`maxAttempts` nguyên.** Constructor `TranslationWorker` từ chối policy có `maxAttempts`, `retryBaseDelaySec` hoặc `retryMaxDelaySec` không phải số nguyên ≥ 1 (hiện chỉ kiểm ≥ 1). Cấu hình cũng chặn từ trước (zod `int()`).

### Vòng lặp worker ở nhánh thật
`TranslationWorker` thêm (fake **không** gọi các hàm này, giữ hành vi 006):
- `start()`: bật vòng lặp, `pump()` ngay, rồi `arm()`. Gọi lần hai khi đang chạy: không làm gì.
- `nudge()`: hẹn một lần `pump()` + `arm()` (gộp nhiều lần gọi liền nhau thành một, qua `setImmediate` hoặc tương đương tiêm vào). Không làm gì khi vòng lặp chưa `start()` hoặc đã `stop()`.
- Sau mỗi job xong: đã có `finally → pump()`; thêm `arm()` (job vừa được hẹn thử lại có thể làm `next_attempt_at` sớm nhất đổi).
- `arm()`: huỷ timer cũ, đặt timer mới sau `clamp(earliestNextAttemptAt(now) − now, 1s, 60s)`; không có job hẹn giờ → 60s (nhịp an toàn: bù cho lần bơm bị lỡ vì lỗi lưu trữ, đồng hồ nhảy, máy ngủ). Khi timer chạy: `pump()` rồi `arm()`.
- `stop()`: tắt vòng lặp, huỷ timer, huỷ `nudge` đang chờ; từ đó `pump()` không lấy job mới (kể cả `finally → pump()` của job đang chạy). Job đang chạy để nguyên: process `claude` không bị kill; nếu nó xong trước khi process app thoát thì kết quả vẫn được ghi như bình thường (DB còn mở), nếu không thì lần khởi động sau `recover`. Ghi sau khi DB đã đóng → lỗi bị nuốt (dòng `[translate] FAIL …` nếu `log` còn dùng được), không crash. Idempotent.
- Hàm hẹn giờ tiêm vào (`schedule(fn, delayMs) → cancel`, mặc định `setTimeout` + `unref()`), cùng kiểu với `PollScheduler` nhưng **là một tham số riêng** để test điều khiển hai vòng lặp độc lập.
- Port mới: `TranslationJobRepository.earliestNextAttemptAt(now): string | undefined` = `next_attempt_at` nhỏ nhất của các job `queued` có `next_attempt_at > now`.

Tóm tắt khi nào bơm: (a) job xong (đã có), (b) sau mỗi chu kỳ poll (`nudge`, Câu 1), (c) timer tới `next_attempt_at` sớm nhất, (d) nhịp 60s. Job bị chặn vì issue có job đang dịch được bơm ở (a).

### Lắp nhánh thật (`buildDeps(mode !== "fake", real)`)
- Một `InProcessEventBus` cho `PollCycle`; `bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs).handle)` (thay comment "chưa có bên nghe").
- `TranslationWorker` với: `SqliteTranslationJobRepository(storage)`, `TrackingIssueContentReader(trackingRepository)`, `translator = buildRealTranslator({ configPath: config.claudeCliConfig, storage, clock })` (chính là `Deps.translator`), `SqliteUnitOfWork`, publisher = cùng bus, `systemClock`, `concurrency = cliConcurrency(config.claudeCliConfig)`, `policy = config.translationQueue`, `log = real.log ?? console.log`, `classifyStorageError = classifyStorageFailure`, `schedule = real.translationSchedule` (mặc định timer thật).
- `PollScheduler.runCycle = async () => { try { return await pollCycle.run(); } finally { worker.nudge(); } }`.
- `Deps.translationWorker?: TranslationWorker` (chỉ nhánh thật; fake vẫn để trong `harness`). `RealWiring.translationSchedule?` cho test.
- Không `recover`, không `start` trong `buildDeps` (người gọi quyết định thứ tự).

### Khởi động và tắt (`apps/app/src/lifecycle.ts`, đề xuất; `main.ts` chỉ gọi)
- `onListening(deps, log)`: (1) `deps.translationWorker?.recover()` — in `[queue] START recovered=<n> queued=<n> failed=<n>`; (2) `deps.translationWorker?.start()`; (3) `deps.scheduler?.start()`. Worker trước để job khôi phục chạy ngay, không chờ chu kỳ poll đầu.
- `recover` ném lỗi (lỗi lưu trữ) → in `[queue] FAIL storage[ sqlite=<n>]` (hoặc `[queue] FAIL internal`), **không** start worker và scheduler, chạy thủ tục tắt, exit 1 (Câu 2).
- `shutdown(deps, closeServer, log)` khi `SIGINT`/`SIGTERM`: (1) `worker.stop()`; (2) `scheduler.stop()`; (3) in `[queue] STOP running=<số job worker này đang chạy>` (Câu 3); (4) đóng server; (5) đóng DB; (6) `process.exit(0)`. Tín hiệu lần hai trong lúc đang tắt: không làm gì thêm.
- Chế độ fake: không có `translationWorker` / `scheduler` ở `Deps` → hai hàm chỉ đóng server + DB như hiện tại.

### Dòng log (thêm vào mẫu của 006; không bao giờ in owner, node id, `ContentId`, title, nội dung, đường dẫn)
```
[queue] START recovered=1 queued=3 failed=0          (đã có, 006)
[queue] STOP running=1
[queue] FAIL storage sqlite=5
[queue] FAIL internal
```
Thứ tự khi `pnpm start`: `listening on …` → `[queue] START …` → (các `[translate] …` của job khôi phục) → `[poll] …`. Dòng `[translate]` giữ nguyên mẫu 006.

## Acceptance criteria
Không có e2e (Phản biện 9, Câu 5). Khoá bằng Vitest: unit cho cấu hình, đọc `concurrency`, worker (SQLite `:memory:`, `ControllableClock`, translator điều khiển được, hàm hẹn giờ giả), lifecycle (deps giả ghi thứ tự gọi); tích hợp nhánh thật trong process với thư mục tạm + `fake-gh.mjs` + `fake-claude-cli.mjs` (không gọi AI hay GitHub thật).

```gherkin
Scenario: AC-1 Cấu hình hàng đợi: mặc định và kiểm
  Given config.json của 005c, không có translationQueue
  Then AppConfig.translationQueue = { maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 }
  Given translationQueue chỉ có { maxAttempts: 5 }
  Then maxAttempts 5, hai trường còn lại theo mặc định
  Given translationQueue.maxAttempts là 0, 11, 2.5 hoặc "3"
  Then lỗi config_invalid field=translationQueue.maxAttempts
  Given retryBaseDelaySec là 9 hoặc 30.5; retryMaxDelaySec là 86401
  Then lỗi config_invalid field=translationQueue.<trường tương ứng>
  Given retryBaseDelaySec 600 và retryMaxDelaySec 300
  Then lỗi config_invalid field=translationQueue.retryMaxDelaySec
  Given translationQueue là 5 (không phải object)
  Then lỗi config_invalid field=translationQueue
  And mọi dòng lỗi trên không chứa giá trị đã nhập

Scenario: AC-2 concurrency đọc từ cấu hình Claude CLI mỗi lần bơm
  Given file cấu hình Claude CLI có concurrency 1, 3 job queued của 3 issue, translator chờ tới khi test cho phép
  When worker bơm
  Then đúng 1 lời gọi translator đang chờ
  When sửa file thành concurrency 2 (không dựng lại worker) và một lần bơm mới xảy ra
  Then đúng 2 lời gọi đang chờ
  When sửa file thành concurrency 1 khi 2 job đang chạy, rồi một job xong
  Then không có lời gọi mới cho tới khi job còn lại xong
  Given file không tồn tại, hoặc không phải JSON, hoặc concurrency 9, hoặc args có cờ cấm
  Then cliConcurrency trả 2

Scenario: AC-3 Chính sách thử lại phải là số nguyên
  When dựng TranslationWorker với policy maxAttempts 2.5, hoặc retryBaseDelaySec 0.5, hoặc retryMaxDelaySec 1.5
  Then constructor ném lỗi
  And policy { 3, 60, 1800 } dựng được

Scenario: AC-4 Lỗi sau khi job đã xử lý không làm mất mã lỗi gốc
  Given log ném lỗi khi nhận dòng bắt đầu bằng "[translate] WAIT", translator ném not_configured
  When worker chạy job J (drain)
  Then J vẫn queued, attempts 0, last_error not_configured, next_attempt_at = giờ hiện tại + retryMaxDelaySec
  And không có lần đưa về internal nào (không có dòng "RETRY … reason=internal")
  And drain kết thúc bình thường, không có unhandled rejection
  Given tương tự với input_too_large và log ném lỗi ở dòng "[translate] FAIL"
  Then J có status failed, last_error input_too_large
  Given log ném lỗi ở dòng "[translate] OK"
  Then content_translation đã ghi, J đã bị xoá, có đúng một TranslationReady
  Given process() ném lỗi khi J vẫn running (vd. đọc nội dung lỗi)
  Then J được đưa về queued với last_error internal như 006 (AC-7 của 006 không đổi)

Scenario: AC-5 Khôi phục không chạy khi đang có job; chuyển trạng thái chỉ từ running
  Given worker đang chạy job J (translator chưa trả)
  When gọi worker.recover()
  Then ném lỗi và J vẫn running trong DB (attempts không đổi)
  Given job J ở queued trong DB
  When repository.complete(J), repository.reschedule(J, …) hoặc repository.fail(J, …)
  Then ném lỗi, J không đổi, không có content_translation, job khác không đổi
  Given job id không tồn tại
  Then ba lệnh trên đều ném lỗi

Scenario: AC-6 Vòng lặp: bơm khi start, hẹn theo next_attempt_at, nhịp 60 giây
  Given hàm hẹn giờ giả (ghi delay, test tự kích), ControllableClock ở 10:00:00, job A queued chạy được ngay
  When worker.start()
  Then translator được gọi cho A ngay (không cần kích timer)
  Given A lỗi timeout (retryBaseDelaySec 60) nên next_attempt_at 10:01:00
  Then timer hiện hành có delay 60000 ms
  Given thêm job B có next_attempt_at 10:00:20 và đồng hồ ở 10:00:00
  Then sau lần arm kế tiếp timer có delay 20000 ms
  When đồng hồ ở 10:00:20 và test kích timer
  Then B được lấy
  Given không có job nào có next_attempt_at trong tương lai
  Then timer có delay 60000 ms (nhịp an toàn)
  Given next_attempt_at sớm nhất cách 2 giờ
  Then timer có delay 60000 ms (không quá 60 giây)
  Given lần claim ném lỗi lưu trữ
  Then có dòng "[translate] FAIL storage …", vòng lặp vẫn còn timer 60000 ms, lần kích sau claim lại được

Scenario: AC-7 Job mới được bơm ngay sau chu kỳ poll
  Given nhánh thật (thư mục tạm, fake-gh mode ok, board đã lấy mốc), worker.start(), hàm hẹn giờ giả không bao giờ tự kích
  When chu kỳ poll qua PollScheduler phát hiện issue mới N và chu kỳ kết thúc
  Then job của N được lấy và translator được gọi mà không cần kích timer
  Given chu kỳ poll FAIL (fake-gh mode auth)
  Then nudge vẫn xảy ra và không có lỗi (không có job để lấy)
  Given chưa gọi worker.start() hoặc đã stop()
  Then nudge không lấy job nào

Scenario: AC-8 stop(): không lấy job mới, job đang chạy để nguyên
  Given worker đã start(), job A đang chạy (translator chưa trả), job B queued chạy được, concurrency 1
  When worker.stop()
  Then không còn timer nào đang hẹn
  When translator trả kết quả cho A
  Then A xong như bình thường (content_translation ghi, job xoá) và B không được lấy (vẫn queued)
  When gọi stop() lần hai
  Then không lỗi
  Given worker đã stop(), A đang chạy, rồi DB bị đóng, rồi translator trả kết quả cho A
  Then không crash, không unhandled rejection

Scenario: AC-9 Thứ tự khởi động và tắt
  Given deps giả ghi lại thứ tự gọi
  When onListening
  Then thứ tự là worker.recover → worker.start → scheduler.start
  And dòng "[queue] START …" in trước mọi dòng "[poll]"
  Given worker.recover ném lỗi lưu trữ có sqliteCode 5
  Then in "[queue] FAIL storage sqlite=5", không gọi worker.start và scheduler.start, server và DB được đóng, mã thoát 1
  When shutdown (SIGINT) khi worker đang chạy 1 job
  Then thứ tự là worker.stop → scheduler.stop → in "[queue] STOP running=1" → đóng server → đóng DB → thoát 0
  When shutdown được gọi lần hai trong lúc đang tắt
  Then không gọi lại các bước trên
  Given deps của chế độ fake (không có translationWorker, scheduler)
  Then onListening không in gì; shutdown chỉ đóng server và DB

Scenario: AC-10 Nhánh adapter thật dịch được issue mới
  Given thư mục tạm có config.json hợp lệ, fake-gh mức process có board đã lấy mốc, claudeCliConfig trỏ tới file cấu hình dùng fake-claude-cli mode ok
  When dựng deps nhánh thật, onListening, chu kỳ poll có issue mới N, rồi chờ worker xong
  Then log có theo thứ tự "[queue] START recovered=0 queued=0 failed=0", "[poll] OK … new=1 …", "[translate] OK job=<id> segments=2 chars=<n> engine=called attempt=1 ms=<n>"
  And content_translation của title:N, body:N có bản dịch "[vi] …" từ fake-claude-cli, không còn job
  Given fake-claude-cli mode fail
  Then log có "[translate] RETRY job=<id> reason=process_failed attempt=1/3 next=60s ms=<n>" và job queued, attempts 1
  Given claudeCliConfig trỏ tới file không tồn tại
  Then log có "[translate] WAIT job=<id> reason=not_configured next=1800s" và job queued, attempts 0
  And mọi dòng log của kịch bản không chứa owner, node id, ContentId, title hay text của issue (kiểm bằng chuỗi đánh dấu)

Scenario: AC-11 Tắt và khởi động lại khi đang dịch
  Given nhánh thật đang dịch job J (fake-claude-cli mode slow), worker đã start()
  When shutdown chạy tới bước đóng DB (không gọi process.exit trong test)
  Then J vẫn running trong DB, log có "[queue] STOP running=1"
  When dựng lại deps trên cùng thư mục và onListening
  Then log có "[queue] START recovered=1 queued=1 failed=0" và sau đó "[translate] OK job=<id J> … attempt=2 …"

Scenario: AC-12 Nhánh thật dùng translationQueue của config.json
  Given config.json có translationQueue { maxAttempts: 1, retryBaseDelaySec: 10, retryMaxDelaySec: 60 }, fake-claude-cli mode fail
  When chu kỳ poll có issue mới và worker chạy
  Then log có "[translate] FAIL job=<id> reason=process_failed attempt=1/1 ms=<n>" và job failed
  Given maxAttempts 2 và cùng lỗi
  Then log có "[translate] RETRY … attempt=1/2 next=10s …"

Scenario: AC-13 Dòng log mới chỉ có mã và số
  When format [queue] STOP với running 0 và 2, [queue] FAIL storage có và không có sqlite code, [queue] FAIL internal
  Then đúng mẫu "[queue] STOP running=<n>", "[queue] FAIL storage sqlite=<n>", "[queue] FAIL storage", "[queue] FAIL internal"

Scenario: AC-14 Chế độ fake không đổi
  Given buildDeps("fake")
  Then Deps.translationWorker không có, harness.translationWorker không có vòng lặp chạy và không đặt timer nào
  And seedIssues → runPoll → seedIssues thêm issue N → runPoll không gọi translator cho tới khi POST /__test__/translate (AC-22 của 006 vẫn xanh)
```

| AC | Khoá bằng | File (đề xuất; implementer giữ đúng tầng) |
|---|---|---|
| AC-1 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts`, `apps/app/src/startup.test.ts` (dòng lỗi) |
| AC-2 (đọc file) | unit (thư mục tạm) | `apps/app/src/contexts/translation/infrastructure/cli-concurrency.test.ts` |
| AC-2 (worker dùng giá trị mới), AC-3, AC-4, AC-5 (worker), AC-6, AC-8 | unit (worker + repository `:memory:`, `ControllableClock`, translator deferred, hẹn giờ giả) | `apps/app/src/contexts/translation/application/translation-worker.test.ts` |
| AC-5 (repository), `earliestNextAttemptAt` | adapter | `apps/app/src/contexts/translation/infrastructure/sqlite-translation-job-repository.test.ts` |
| AC-9 | unit (deps giả) | `apps/app/src/lifecycle.test.ts` |
| AC-7, AC-10, AC-11, AC-12 | tích hợp trong process (thư mục tạm + `fake-gh.mjs` + `fake-claude-cli.mjs`) | `apps/app/src/composition-root.test.ts` |
| AC-13 | unit (hàm format thuần) | `apps/app/src/contexts/translation/application/translate-line.test.ts` |
| AC-14 | unit | `apps/app/src/composition-root.test.ts`, `apps/app/src/test-harness/routes.test.ts` (có sẵn) |

## Kiểm trên máy Windows thật (không tự động, user gõ lại dòng log)
Điều kiện "done" của 006c. Dùng project cá nhân GHES và `config.json` của 005c (`pollIntervalMin: 1`), `config/claude-cli.local.json` đã chạy được (003b). Ghi `concurrency` và `timeoutSeconds` đang dùng.

| Bước | Thao tác | Dòng mong đợi |
|---|---|---|
| 1 | `pnpm start` | `listening on …`, `[queue] START recovered=0 queued=0 failed=0`, rồi `[poll] OK …` |
| 2 | Tạo một issue mới ngắn trên board | `[poll] OK … new=1 …`, rồi `[translate] OK job=… segments=2 chars=… engine=called attempt=1 ms=…` |
| 3 | Chờ dòng `OK` của bước 2. Thêm hai comment vào issue đó trong cùng một phút | `[poll] OK … newComments=2 …`, đúng **một** dòng `[translate] OK … segments=2 …` (nếu một chu kỳ poll chạy giữa hai comment thì có hai job, mỗi job `segments=1`: làm lại nhanh hơn) |
| 4 | Sửa body | `[poll] OK … edited=1 …`, `[translate] OK … segments=1 …` |
| 5 | Đặt `timeoutSeconds: 900` trong cấu hình Claude CLI (Phản biện 4). Comment vào một issue khác có body dài (> 2000 ký tự), Ctrl+C khi chưa có dòng `[translate]` cho job đó, rồi `pnpm start` lại | `[queue] STOP running=1` khi tắt; khi chạy lại `[queue] START recovered=1 …`, rồi `[translate] OK … attempt=2 …` cho job đó |
| 6 | Đặt `timeoutSeconds: 10`, comment mới | `[translate] RETRY … reason=timeout attempt=1/3 next=60s …`; trả lại giá trị cũ, sau ~60 giây lần thử sau `OK … attempt=2 …` (không restart) |
| 7 | Khi app đang chạy, mở cửa sổ thứ hai chạy `pnpm start` | Instance thứ hai in đúng một dòng `[startup] FAIL port_in_use port=4317` (không stack; lỗi bind khác: `[startup] FAIL listen code=<code>`), thoát mã 1 **trước** khi in `[queue] START`; instance thứ nhất không có dòng lạ (Phản biện 3, Cần kiểm chứng) |
| 8 | Đổi tên tạm file cấu hình Claude CLI, comment mới; đổi lại tên | `[translate] WAIT job=… reason=not_configured next=1800s`. Sau khi đổi lại, job chạy ở lần thử sau (≤ `retryMaxDelaySec`); muốn nhanh thì đặt `translationQueue.retryMaxDelaySec: 60` trong `config.json` trước bước này rồi chạy lại app |

Thêm (không bắt buộc): một lần đo với `concurrency: 1` trên issue dài để có số đo không bị song song ảnh hưởng.

Ghi mọi cặp `chars=` / `ms=` (chỉ dòng `engine=called`, kèm `segments=`, `concurrency`, `timeoutSeconds`) vào `docs/spikes/claude-cli-windows.md` (Lần 6). Bước lệch → ghi Workflow log, báo user trước khi sửa. Bước 7 không đạt (instance thứ hai vẫn chạy) → ghi lại, báo user; khi đó cần chặn hai instance sớm hơn 020.

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, đã sửa, đánh dấu "006c, draft"): thêm **Đánh thức worker** (`nudge`); sửa **Worker dịch** (`start`/`stop`, timer ≤ 60 giây), **Khôi phục hàng đợi** (chạy sau khi server lên, không chạy khi đang có job), **Cấu hình hàng đợi** (đã chốt GATE 1 006: số nguyên, khoảng, đọc khi khởi động).
- Invariant (→ `bounded-contexts/translation.md`, đã sửa): `complete`/`reschedule`/`fail` chỉ từ `running`; `recover` chỉ khi worker không có job đang chạy; job đã được xử lý không bị settle lại. Thêm mục "Vòng lặp ở nhánh thật (006c)".
- Port đổi: `TranslationJobRepository.earliestNextAttemptAt(now)`; `TranslationWorkerDeps.schedule?` (hẹn giờ). Không đổi `Translator`, `UnitOfWork`, `DomainEventPublisher`, bus.
- ADR: không cần ADR mới (thứ tự khởi động và vị trí `nudge` dễ đảo ngược). ADR-0011 giữ nguyên nếu Câu 1 chọn (a). ADR-0003 không đổi (chỉ đọc thêm `concurrency` đồng bộ phía app).

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Chính sách thử lại theo độ dài / không thử lại `timeout` với cùng kích thước; timeout tăng theo số ký tự; trần kích thước job (chờ số đo Lần 6).
- Kill process `claude` / `gh` con khi tắt app; xử lý `SIGHUP` (đóng cửa sổ console); chạy nền, một instance (020).
- Trang tình trạng, số job lỗi, log ra file (009). Toast (007). Trang issue (008). Trang hàng đợi (006b).
- Đổi `translationQueue` không cần restart (013 có UI cấu hình).

## Câu hỏi mở
- [x] 1. **`nudge()` đặt ở đâu.** Đề xuất (a): bọc `runCycle` của `PollScheduler` ở composition root, gọi `worker.nudge()` sau khi `pollCycle.run()` kết thúc (mọi transaction đã commit; kể cả chu kỳ `FAIL`/`PARTIAL`). Handler của bus giữ đúng ADR-0011 (chỉ ghi DB). Job mới chậm thêm phần còn lại của chu kỳ (vài giây). Phương án (b) như spec 006: thêm handler `ContentChanged → worker.nudge()` hẹn bơm qua `setImmediate` (bắt đầu sớm hơn vài giây, nhưng handler có tác dụng phụ ngoài DB, cần ghi ngoại lệ vào ADR-0011).
- [x] 2. **`recover` lỗi khi khởi động.** Đề xuất: in `[queue] FAIL storage …`, không chạy worker và poller, đóng server + DB, exit 1 (giống lỗi lưu trữ khi khởi động; chạy poller mà không có worker thì job chất đống không ai dịch). Phương án khác: vẫn chạy poller, worker không chạy (app "nửa sống", khó nhận ra).
- [x] 3. **Dòng `[queue] STOP running=<n>` khi tắt.** Đề xuất: có. Giúp bước 5 của bảng kiểm thấy job nào sẽ được khôi phục; chỉ có số. Phương án khác: không in gì (giữ như 005c).
- [x] 4. **Bước 5 của bảng kiểm và `timeoutSeconds`.** Đề xuất: dặn user đặt `timeoutSeconds: 900` trước bước 5 để đo được issue dài (300s mặc định nhiều khả năng hết giờ, Phản biện 4), và thêm một lần đo với `concurrency: 1`. Không đổi mặc định 300 trong 006c; chọn lại sau khi có số đo Lần 6. Đồng ý, hay muốn đổi mặc định ngay?
- [x] 5. **Không e2e cho 006c.** Đề xuất: bỏ bước `e2e-writer` như 006 (story không đổi UI, nhánh fake không đổi), khoá bằng Vitest theo bảng trên.
- [x] 6. **Bước 7 (hai instance).** Đề xuất: giữ trong bảng kiểm như một bước "Cần kiểm chứng". Nếu Windows cho cả hai cùng bind cổng thì báo user và cân nhắc kéo phần "một instance" của 020 lên trước 007 (không làm trong 006c).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(translation): … (006c)` hoặc `feat(app): … (006c)`, test xanh sau mỗi bước.)
1. **Nit của review 006 (application + infrastructure):** `run()` chỉ settle khi lỗi từ `process()` và job còn `running`; `log` ném lỗi không làm dừng; `recover()` ném khi `inFlight > 0`; `complete`/`reschedule`/`fail` của `SqliteTranslationJobRepository` ném khi job không ở `running`; constructor kiểm số nguyên. AC-3, AC-4, AC-5. Kiểm lại toàn bộ test của 006 vẫn xanh (đặc biệt AC-7, AC-17, AC-18 của 006).
2. **Cấu hình:** `AppConfig.translationQueue` (zod `int()`, khoảng, `superRefine` cho `retryMaxDelaySec ≥ retryBaseDelaySec` với path `translationQueue.retryMaxDelaySec`, mặc định khi thiếu). AC-1.
3. **Đọc `concurrency`:** `contexts/translation/infrastructure/cli-concurrency.ts` (`readFileSync` + `checkCliConfig`; lỗi → 2). AC-2 (phần đọc file và phần worker dùng giá trị mới).
4. **Vòng lặp worker:** port `earliestNextAttemptAt(now)` + adapter SQLite; `TranslationWorker.start()` / `stop()` / `nudge()` / `arm()` với `schedule` tiêm vào, timer `clamp(…, 1s, 60s)`; `pump()` không lấy job khi đã `stop()`. `formatQueueStopLine`, `formatQueueFailLine`. AC-6, AC-8, AC-13.
5. **Lắp nhánh thật:** `buildDeps` thật đăng ký `EnqueueOnContentChanged`, dựng worker (`buildRealTranslator`, `cliConcurrency`, `config.translationQueue`), `runCycle` gọi `nudge()` sau chu kỳ (theo Câu 1), `Deps.translationWorker`, `RealWiring.translationSchedule`. AC-7, AC-10, AC-12, AC-14.
6. **Khởi động / tắt:** `lifecycle.ts` (`onListening`, `shutdown` với `exit` tiêm vào), `main.ts` chỉ gọi hai hàm. AC-9, AC-11.
7. **Docs:** `docs/spikes/diagnose.md` thêm mục "Kiểm hàng đợi dịch (006/006c)" (khối `translationQueue` + bảng trường, 8 bước ở trên, bảng trường dòng `[translate]` / `[queue]`, lưu ý `timeoutSeconds`), sửa câu "`claudeCliConfig` … chưa dùng ở 005c" trong mục "Kiểm poller"; `CLAUDE.md`: câu trạng thái (hàng đợi dịch 006/006c đã có, toast chưa có) và mô tả `pnpm start` (in dòng `[poll]`, `[queue]`, `[translate]`) — cần user đồng ý; `docs/domain/*` bỏ dấu "draft" của phần đã làm. `pnpm verify` xanh.
8. **ĐIỂM DỪNG, kiểm trên máy thật** (user): 8 bước ở trên. Orchestrator ghi số đo vào `docs/spikes/claude-cli-windows.md` (Lần 6) và Workflow log. Lệch → báo user, không tự sửa AC.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-01 | Spec draft 14 AC (AC-1/2 từ AC-24 của 006, AC-10 từ AC-25, AC-11 từ AC-26; AC-3…5 là nit review 006; còn lại mới cho vòng lặp, lắp ráp, khởi động/tắt). Bảng kiểm Windows 8 bước (6 bước của 006 + hai instance + `not_configured`). Cập nhật `ubiquitous-language.md`, `bounded-contexts/translation.md`. Không ADR mới. 6 câu hỏi mở |
| GATE 1 | 2026-12-01 | User duyệt theo đề xuất Câu 1–6; bỏ bước e2e-writer, khoá bằng Vitest. Làm tiếp trên branch của PR #12 (006 + 006c chung một PR). Spec approved |
| 4 Implement | 2026-12-01 | Bước 1–7 xong (bước 8 chờ user kiểm máy thật). Lệch nhỏ so với spec, đã chấp nhận: `nudge()` dùng `setImmediate` trực tiếp (không qua `schedule`), `arm()` bắt lỗi `earliestNextAttemptAt` rồi dùng 60s, thêm `TranslationWorker.running()`; `lifecycle.ts` là factory `createLifecycle({ deps, log, closeServer, exit })` trả `{ onListening, shutdown }` (thay vì hai hàm rời); khi `recover` lỗi không in `[queue] STOP` |
| 6 Review | 2026-12-01 | APPROVE, 0 must-fix. User đồng ý sửa hết finding (1 should-fix test nudge AC-7, 5 nit: onListening sau shutdown, lỗi bind cổng thành dòng `[startup] FAIL port_in_use`, flush dòng STOP trước exit, kiểm không lộ giá trị trong app-config test, chờ process slow ở AC-11). Sửa CLAUDE.md (bước 7) nằm trong spec user đã duyệt ở GATE 1 |
| 5 Verify | 2026-12-01 | `pnpm verify` xanh: 57 file / 744 unit test, e2e lock OK, smoke 1/1 |
| 7 PR | 2026-12-01 | Gộp vào PR #12 cùng 006 (user chọn). ADR-0012 → Accepted. Spec giữ `approved` tới khi có kết quả bước 8 (kiểm Windows) |
| 8 Kiểm Windows | 2026-12-01 | Bước 1, 2, 6, 8 đạt; dòng `[queue] STOP` hiện trên Windows. Bước 3, 5, 7 chưa kiểm được, user chốt bỏ qua ("tính năng cơ bản dùng được, lên thật lỗi thì xem lại"). Số đo: ~4000 ký tự mất 205–452s, ngắn ~20s → máy thật dùng `timeoutSeconds` 900. Ghi ở `docs/spikes/claude-cli-windows.md` Lần 6. Spec done |
