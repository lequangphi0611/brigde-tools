# 007 — Toast khi bản dịch issue mới đã sẵn

- Trạng thái: done
- Context: Notification; Tracking (thêm tên project vào lần quét board, Câu 5b đã chốt); dùng `TranslationReady` của Translation phía app (006, ADR-0012), route `/issues/:id` (008)
- Cần UI: không (không thêm/đổi màn hình; toast là thông báo của Windows, copy chốt ở mục "UI")
- Phụ thuộc: **007a** (khoá một instance, `docs/features/007a-single-instance-lock/spec.md`), 006, 006c, 008, ADR-0005

> **GATE 1 (user chốt 2026-12-01):** (1) gửi tối đa một lần, bảng `toast`, ghi cùng transaction với `TranslationReady`; (2) báo từng cái, tuần tự; (3) issue mới dịch lỗi hẳn: im lặng; (4) tách phần khoá một instance thành **007a** (làm trước, chung branch và chung PR, bảng kiểm Windows chạy chung một lần, cột "Story" ghi bước nào của story nào); AC đánh số lại từ AC-1; (5) dòng 2 của toast là `Issue mới · <tên project>` (không phải `repo#number`).
>
> Phạm vi: **chỉ issue mới** (`reason = new_issue`). Comment mới, assign/mention, quy tắc theo project thuộc 014; tạm dừng thuộc 017.

## User story
Là người dùng chạy `pnpm start` trên máy Windows công ty, tôi muốn khi poller phát hiện một issue mới trên board và bản dịch tiếng Việt của nó đã xong thì nhận đúng một toast Windows có title tiếng Việt và tên project, bấm vào là mở trang issue Việt | Nhật ở `localhost`, để biết có việc mới mà không phải tự vào board và không bị báo trùng.

## Phản biện story (analyst)
1. **Cỡ M** (sau khi tách 007a): domain quyết định + bảng ghi nhận (migration) + handler + bộ gửi ngoài transaction + adapter PowerShell (dựng XML, escape, spawn, fake `powershell` mức process) + `toast-check` + harness + e2e + tên project (Câu 5b). Không tách thêm.
2. **Idempotence dựa vào DB** (GATE 1 Câu 1). `TranslationReady` phát một lần mỗi job, trong transaction lưu `content_translation` (ADR-0012). Một issue có thể có nhiều job mang `new_issue` (job lỗi được mở lại khi issue bị sửa giữ `reason` mạnh nhất). Chống trùng bằng `UNIQUE (issue_id, kind)` trong bảng `toast`, chèn trong **cùng transaction** với `TranslationReady` (ADR-0016).
3. **Gửi toast không chạy trong handler.** ADR-0011: handler đồng bộ, chỉ ghi DB. `ToastDispatcher` đọc hàng `pending` ngoài transaction, gửi tuần tự, **tối đa một lần** (`sending` trước khi spawn; còn `sending` lúc khởi động → `failed interrupted`). Có thể mất một toast nếu process chết đúng trong ~1 giây gửi, không bao giờ trùng.
4. **ADR-0005 đặt dữ liệu (base64) trong argv `-EncodedCommand`.** Đổi: script cố định qua `-EncodedCommand`, XML base64 qua stdin (base64 vì stdin của PowerShell 5.1 đọc theo code page OEM). **Cần kiểm chứng** trên Windows → lệnh `pnpm -s toast-check` là bước 0 của bảng kiểm (ADR-0016).
5. **Title tiếng Việt và tên project đọc lúc gửi** qua port `ToastContentReader` (Notification khai báo), adapter ở `contexts/notification/infrastructure/` bọc phương thức đọc của `TrackingRepository` (`getIssue`, `listTitles`, `getProject`) và `TranslationJobRepository` (`listTranslations`). Cùng mẫu `TrackingIssueContentReader` (ADR-0012).
6. **Tên project hiện không có ở đâu** (Câu 5b): `config.json` (005c) chỉ có `owner`/`ownerType`/`number`; bảng `tracked_project` (`0003-tracking.sql`) không có cột tên; query `ScanProject` của `GhCliGateway` không lấy `title` của `ProjectV2`, `ProjectScan` không có trường tên. Phải thêm một nguồn.
7. **Issue mới dịch lỗi hẳn: im lặng** (GATE 1 Câu 3). **Ca im lặng vĩnh viễn:** issue mới dịch lỗi `input_too_large`, sau đó được sửa và dịch xong thì không bao giờ có toast, vì `dropOld` trong `translation-job.ts` bỏ reason `new_issue` khi mở lại job. User đã chấp nhận (2026-12-01); muốn có toast cho ca này thì tách story riêng vì đụng hành vi của 006. Rủi ro đã ghi nhận: Claude CLI hỏng lâu thì issue mới không được báo; trạng thái "dịch lỗi" thấy ở Inbox/trang issue, 009 đếm job lỗi.
8. **011 "Dịch ngay" không được phát `TranslationReady` mang `new_issue`**, nếu không issue cũ sẽ bị toast. Ghi ràng buộc ở "Ngoài phạm vi".
9. **`localhost` và server chỉ bind `127.0.0.1`.** Trình duyệt có thể thử `::1` trước. Giữ `localhost` (hợp đồng của 008); bước 2 bảng kiểm xác nhận; hỏng thì đổi sang `127.0.0.1` (một hằng số).
10. **Có e2e** (AC-1…6) qua `RecordingNotifier` + `GET /__test__/toasts` (đã có) và trang issue (008). Restart, gửi lỗi, escape XML, spawn → Vitest.

## Phạm vi
- **Có:** domain Notification (`toastDecision`, `ToastRecord`, dựng `Toast`), migration `0006-notification.sql` (bảng `toast`), handler `RecordToastOnTranslationReady`, port `ToastContentReader` + adapter, `ToastDispatcher` (`start` / `nudge` / `drain` / `stop`), `PowerShellToastNotifier` + `fake-powershell.mjs`, `UnsupportedPlatformNotifier`, `ToastFailure` trong port `Notifier`, dòng `[toast] …`, `pnpm -s toast-check`, tên project (Câu 5b: `ProjectScan.title` + migration `0005-tracked-project-title.sql`), harness (`/__test__/translate` gửi toast sau khi dịch xong; fixture có tên project), e2e `e2e/specs/007-new-issue-toast.spec.ts`, ADR-0016, docs.
- **Không:** khoá một instance (007a); toast comment mới / assign / mention, `NotifyRules` (014); tạm dừng (017); `SummaryToast`, listen/unlisten (018/019); nút "gửi toast thử" (009); AppUserModelID riêng, Task Scheduler (020); retry gửi toast; toast khi dịch lỗi; gom toast; dịch tên project.

## Thiết kế

### Domain (`contexts/notification/domain/`)
- `ToastKind = "new_issue"` (014 thêm loại).
- `toastDecision(event: TranslationReady): ToastKind | null` → `"new_issue"` khi có ít nhất một mục `reason = "new_issue"`; còn lại `null`. Không xét `contentId`.
- `ToastRecord { id, projectId, issueId, kind, status: "pending" | "sending" | "sent" | "failed", lastError, createdAt, updatedAt }`.
- `buildIssueToast({ issueId, titleVi, projectTitle, baseUrl }): Toast`:
  - `title` = `titleVi` trim, xuống dòng → khoảng trắng, cắt ở 200 ký tự (code point) + `…`.
  - `body` = `Issue mới · <projectTitle>` (trim, một dòng, cắt ở 100 ký tự + `…`); `projectTitle` rỗng/không có → `Issue mới` (Câu 5c). Tên project hiển thị nguyên văn (thường là tiếng Nhật), không dịch.
  - `openUrl` = `${baseUrl}/issues/${encodeURIComponent(issueId)}`, `baseUrl` = `http://localhost:<port>`.
- `ToastErrorCode` = `ToastFailureReason` ∪ `content_missing` ∪ `interrupted` ∪ `internal`.

### Port `Notifier` (`shared/ports/notifier.port.ts`, sửa)
- `notify(toast): Promise<void>`; thất bại ném `ToastFailure(reason)`: `unsupported_platform` / `not_found` / `timeout` / `process_failed` (kèm `exitCode`) / `bad_toast` (title rỗng hoặc `openUrl` không bắt đầu bằng `http://localhost:`). Không chứa nội dung.
- `RecordingNotifier` giữ nguyên.

### Tên project (Tracking, Câu 5b — chốt phương án a)
- Query `ScanProject` lấy thêm `projectV2 { title }` (trang đầu). `ProjectScan.title: string | null` (thiếu/không phải chuỗi → `null`, **không** làm scan lỗi). `FakeGitHub`/`GitHubFixture` có `project.title` (mặc định `"Fake Project"`); contract test chung kiểm trường mới; `fake-gh.mjs` fixture có title.
- Migration `0005-tracked-project-title.sql`: `ALTER TABLE tracked_project ADD COLUMN title TEXT` (NULL = chưa biết).
- `PollCycle`: mỗi chu kỳ (kể cả lấy mốc) sau scan thành công, `title` khác `null` và khác giá trị đã lưu → `repository.setProjectTitle(projectId, title)`. `TrackedProject.title: string | null`.
- Không in tên project ra log (dữ liệu công ty).
- **Cần kiểm chứng** `ProjectV2.title` trên GHES đang dùng: ngay sau bước 1 của kế hoạch, user chạy `pnpm -s github-check` trên GHES (bước 0a của bảng kiểm). Trường không tồn tại thì cả query lỗi → báo user trước khi đi tiếp.

### Application (`contexts/notification/application/`)
- Port `ToastRepository`: `recordIfAbsent({ projectId, issueId, kind, at }): boolean`, `claimNextPending(at)` (`pending → sending`, cũ nhất trước), `markSent`, `markFailed(id, code, at)`, `failInterrupted(at): number`, `countPending()`.
- Port `ToastContentReader.read(projectId, issueId): { titleVi: string | null; projectTitle: string | null } | undefined`.
- `RecordToastOnTranslationReady.handle(event)`: `toastDecision` → `recordIfAbsent`. Đồng bộ, chỉ ghi DB; lỗi ném ra → rollback transaction của worker.
- `ToastDispatcher({ repository, reader, notifier, unitOfWork, clock, baseUrl, log })`:
  - `start()`: `failInterrupted` → `[toast] START pending=<n> interrupted=<n>` → `nudge()`.
  - `nudge()`: hẹn một lần `dispatchPending()` qua `setImmediate` (gộp; chạy sau khi transaction hiện tại kết thúc). Không làm gì trước `start()` / sau `stop()`.
  - `dispatchPending()`: tuần tự: `claimNextPending` (commit) → `reader.read` → không có `titleVi` → `failed content_missing`; có → `buildIssueToast` → `notify` → `sent`, lỗi → `failed <mã>`. Không bao giờ hai lần gửi song song.
  - `drain()` (fake/test): gửi tới khi hết `pending`; không cần `start()`.
  - `stop()`: không lấy hàng mới; chờ lần gửi đang chạy xong (tối đa 15 giây, timeout gửi) rồi mới trả về.
  - Mọi lỗi bị bắt: không unhandled rejection, không ảnh hưởng worker dịch.
- Composition root: `bus.subscribe("TranslationReady", (e) => { record.handle(e); dispatcher.nudge(); })`.

### Infrastructure (`contexts/notification/infrastructure/`)
- `SqliteToastRepository` (bảng `toast`: `id`, `project_id`, `issue_id`, `kind`, `status`, `last_error`, `created_at`, `updated_at`, `UNIQUE (issue_id, kind)`).
- `IssueToastContentReader`: title Việt hiện hành (`stale` vẫn dùng) + `TrackedProject.title`.
- `powershell-toast/`:
  - `buildToastXml(toast)` thuần: `<toast activationType="protocol" launch="…"><visual><binding template="ToastGeneric"><text>title</text><text>body</text></binding></visual></toast>`; mọi giá trị qua `escapeXml` (`& < > " '`) sau khi bỏ ký tự không hợp lệ trong XML 1.0.
  - `TOAST_SCRIPT` hằng số: nạp `ToastNotificationManager` + `XmlDocument`, `[Console]::In.ReadToEnd().Trim()` → base64 decode → UTF-8 → `LoadXml` → `CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe').Show(...)`.
  - `PowerShellToastNotifier({ executable?, timeoutMs = 15000 })`: kiểm `bad_toast` trước khi spawn; `spawn(executable, ["-NoProfile", "-NonInteractive", "-EncodedCommand", base64UTF16LE(TOAST_SCRIPT)], { shell: false, windowsHide: true })`; stdin = base64(UTF-8 XML) + `\n`; `executable` mặc định `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` (thiếu `SystemRoot` → `powershell.exe`). `ENOENT` → `not_found`; quá giờ → kill → `timeout`; exit ≠ 0 → `process_failed`. stderr không bao giờ in.
  - `fake-powershell.mjs` (`powershell-toast/testing/`): ghi argv/stdin vào `FAKE_PS_RECORD`, `FAKE_PS_MODE` = `ok` / `fail` / `hang`.
- `UnsupportedPlatformNotifier`: luôn `ToastFailure("unsupported_platform")`.
- Composition root: nhánh thật `PowerShellToastNotifier` khi `win32`, ngược lại `UnsupportedPlatformNotifier` (thay `NoopNotifier`); `baseUrl` từ `RealWiring.port`. Fake: `RecordingNotifier`, `baseUrl = http://localhost:<PORT|4317>`, dispatcher không `start()`.
- `lifecycle.onListening`: `worker.recover()` → `worker.start()` → `toastDispatcher.start()` → `scheduler.start()`. `teardown`: `worker.stop()` → `scheduler.stop()` (đồng bộ, trước khi chờ) → `toastDispatcher.stop()` (chờ) → `[queue] STOP …` → đóng server → đóng DB → nhả khoá (007a) → exit.

### Dòng log `[toast]` (chỉ mã và số; không title, tên project, node id, URL, đường dẫn)
| Dòng | Khi nào |
|---|---|
| `[toast] START pending=<n> interrupted=<n>` | `toastDispatcher.start()` ở nhánh thật |
| `[toast] OK kind=new_issue ms=<n>` | Gửi xong |
| `[toast] FAIL kind=new_issue reason=<mã>[ code=<exit>]` | `<mã>` ∈ `unsupported_platform` / `not_found` / `timeout` / `process_failed` / `bad_toast` / `content_missing` / `internal` |
| `[toast] FAIL storage[ sqlite=<n>]` | Lỗi DB của dispatcher |

### `pnpm -s toast-check [--port <n>]` (`apps/app/src/cli/toast-check.ts`)
Gửi toast cố định (title `[007] Thử toast: Lỗi đăng nhập — tiếng Việt đúng dấu`, body `Issue mới · Dự án thử`, mở `http://localhost:<port>/`) qua `PowerShellToastNotifier` thật; in `[toast] OK ms=<n>` (exit 0) hoặc `[toast] FAIL reason=<mã>[ code=<n>]` (exit 1). Không đọc DB, không cần `GH_HOST`.

### Harness (chế độ fake)
- `POST /__test__/translate`: `worker.drain()` rồi `toastDispatcher.drain()`; trả `TranslationReport` như cũ.
- Fixture board giả có `project.title = "Fake Project"` (mặc định của `FakeGitHub`, `seedIssues` giữ nguyên). Không thêm endpoint.
- `POST /__test__/reset` đã xoá `notifier.sent` và mọi bảng (gồm `toast`).
- Cập nhật `docs/architecture/testing-harness.md`.

## Acceptance criteria

Fixture chung cho e2e: `harness.reset()`; board giả `fake/org/1`, tên project `Fake Project`; `FakeTranslator` trả `"[vi] " + text`; app ở `:4317`. "Issue mới" = `seedIssues([cũ])` → `runPoll()` (lấy mốc) → `seedIssues([cũ, mới])` → `runPoll()` → `runTranslation()`.

```gherkin
Scenario: AC-1 Issue mới → đúng một toast title tiếng Việt + tên project, bấm mở trang issue
  Given board "Fake Project" có issue cũ I0 đã lấy mốc
  When issue mới I1 (title "ログイン画面でエラーが発生する") xuất hiện, poll rồi dịch xong
  Then harness.toasts() có đúng 1 toast
  And title = "[vi] ログイン画面でエラーが発生する"
  And body = "Issue mới · Fake Project"
  And openUrl = "http://localhost:4317/issues/" + encodeURIComponent(I1.nodeId)
  When mở openUrl trong trình duyệt
  Then trang issue hiện title Việt "[vi] ログイン画面でエラーが発生する" cạnh bản Nhật

Scenario: AC-2 Issue cũ (lấy mốc) và issue mới đã đóng không có toast
  Given board có I0, I2 (CLOSED)
  When runPoll() (lấy mốc) rồi runTranslation()
  Then harness.toasts() rỗng
  When issue mới I3 xuất hiện với state CLOSED, poll rồi dịch
  Then harness.toasts() vẫn rỗng

Scenario: AC-3 Sửa issue sau khi đã báo → dịch lại, không toast lại
  Given I1 đã có toast (AC-1)
  When title và body của I1 bị sửa (updatedAt tăng), poll rồi dịch
  Then trang issue hiện bản dịch mới "[vi] <title mới>"
  And harness.toasts() vẫn đúng 1 toast (toast cũ)

Scenario: AC-4 Node id có ký tự đặc biệt
  Given issue mới có nodeId "MDU6SXNzdWUx+/="
  When poll rồi dịch
  Then openUrl = "http://localhost:4317/issues/MDU6SXNzdWUx%2B%2F%3D"
  And mở openUrl hiện đúng trang issue đó

Scenario: AC-5 Hai issue mới cùng chu kỳ → hai toast riêng
  When I4 và I5 xuất hiện trong cùng một chu kỳ, poll rồi dịch
  Then harness.toasts() có 2 toast, mỗi toast title và openUrl của đúng issue đó

Scenario: AC-6 Issue mới dịch lỗi hẳn → không toast
  Given translator nạp lỗi input_too_large cho lần dịch kế tiếp
  When issue mới I6 xuất hiện, poll rồi dịch
  Then harness.toasts() rỗng và trang issue của I6 hiện trạng thái dịch lỗi

Scenario: AC-7 toastDecision chỉ báo new_issue
  Then TranslationReady có mục reason new_issue (kể cả lẫn new_comment/edited) → "new_issue"
  And chỉ new_comment, chỉ edited, hoặc contents rỗng → null

Scenario: AC-8 Ghi nhận idempotent, cùng transaction với TranslationReady
  Given SQLite :memory: với migration 0006
  When handler nhận TranslationReady(new_issue) cho issue X hai lần (hai job khác nhau)
  Then bảng toast có đúng 1 hàng (X, new_issue, pending)
  When transaction chứa publish bị rollback (handler sau ném lỗi)
  Then không có hàng toast nào cho issue đó
  When job new_issue của issue Y lỗi hẳn, bị mở lại vì ContentChanged(edited) (giữ reason new_issue), rồi dịch xong
  Then bảng toast có đúng 1 hàng cho (Y, new_issue)

Scenario: AC-9 Khởi động: gửi pending, không gửi lại sending (tối đa một lần)
  Given bảng toast có A (pending), B (sending), C (sent), D (failed)
  When toastDispatcher.start()
  Then in "[toast] START pending=1 interrupted=1"
  And B → failed interrupted, không gửi
  And chỉ A được gửi (một lần notify), A → sent; C và D không đổi

Scenario: AC-10 Gửi tuần tự, nudge gộp, stop
  Given 3 hàng pending và notifier treo tới khi test thả
  When nudge() 5 lần liền
  Then tại mỗi thời điểm có tối đa 1 lần notify đang chạy, tổng cộng 3 lần notify theo thứ tự created_at
  When stop() khi đang gửi hàng thứ hai
  Then hàng thứ ba vẫn pending, hàng thứ hai giữ sending; nudge() sau stop không làm gì

Scenario: AC-11 Gửi lỗi: đánh dấu failed, không thử lại, không ảnh hưởng dịch
  Given notifier ném ToastFailure(timeout) / ToastFailure(process_failed, exitCode 1) / lỗi lạ
  When dispatcher gửi hàng A
  Then A → failed với mã timeout / process_failed / internal
  And log "[toast] FAIL kind=new_issue reason=timeout", "… reason=process_failed code=1", "… reason=internal"
  And không gửi lại A ở các lần nudge sau
  And content_translation và việc xoá job tương ứng đã commit

Scenario: AC-12 Thiếu title tiếng Việt
  Given hàng pending cho issue X nhưng ToastContentReader trả titleVi null (hoặc issue không còn)
  When dispatcher gửi
  Then không gọi notify, X → failed content_missing, log "[toast] FAIL kind=new_issue reason=content_missing"

Scenario: AC-13 Dựng toast
  Then title dài 250 ký tự → 200 ký tự + "…"; title có xuống dòng → một dòng
  And projectTitle "開発ボード" → body "Issue mới · 開発ボード"; projectTitle dài 150 ký tự → cắt ở 100 + "…"
  And projectTitle null hoặc chỉ khoảng trắng → body "Issue mới"
  And openUrl = baseUrl + "/issues/" + encodeURIComponent(issueId) với baseUrl theo port

Scenario: AC-14 XML toast an toàn
  Given title "</text><script>&\"'\u0001", body có "<>&" và openUrl có "&"
  When buildToastXml
  Then XML parse được, đúng 2 phần tử text với nội dung nguyên văn sau escape (ký tự \u0001 bị bỏ)
  And activationType="protocol", launch = openUrl đã escape
  And openUrl "https://evil.example/" hoặc "http://localhost.evil/" hoặc title rỗng → ToastFailure(bad_toast), không spawn

Scenario: AC-15 Spawn PowerShell không mang dữ liệu trong argv
  Given PowerShellToastNotifier trỏ tới fake-powershell.mjs
  When notify(toast có title và tên project tiếng Việt/Nhật)
  Then argv = ["-NoProfile", "-NonInteractive", "-EncodedCommand", <base64 của TOAST_SCRIPT cố định>], giống hệt cho mọi toast
  And argv và script đã decode không chứa title, body hay openUrl
  And stdin = base64(UTF-8 XML) + "\n"; decode ra đúng XML của buildToastXml
  And spawn với shell false, windowsHide true
  When fake mode fail (exit 3) / hang / executable không tồn tại
  Then ToastFailure(process_failed, exitCode 3) / ToastFailure(timeout) sau timeoutMs và process bị kill / ToastFailure(not_found)
  And stderr của fake (chứa title) không xuất hiện trong lỗi hay log

Scenario: AC-16 Nhánh thật không phải Windows
  Given buildDeps nhánh thật với platform linux
  When một toast được gửi
  Then log "[toast] FAIL kind=new_issue reason=unsupported_platform", hàng failed, job dịch vẫn OK

Scenario: AC-17 Lắp ráp và thứ tự khởi động/tắt
  Then nhánh thật: đăng ký RecordToastOnTranslationReady cho TranslationReady trên cùng bus với worker
  And onListening: worker.recover → worker.start → toastDispatcher.start → scheduler.start
  And shutdown: worker.stop → scheduler.stop → toastDispatcher.stop (chờ xong) → "[queue] STOP …" → đóng server → đóng DB → nhả khoá → exit 0
  And tích hợp trong process (thư mục tạm, fake-gh có project title, fake-claude-cli, RecordingNotifier tiêm vào): issue mới → đúng 1 toast với body "Issue mới · <title của fixture>"; restart (buildDeps mới trên cùng app.db) → 0 toast mới

Scenario: AC-18 Dòng log không chứa nội dung
  When format mọi dòng [toast]
  Then không chứa title, body, tên project, node id, URL, đường dẫn; đúng mẫu ở mục "Dòng log [toast]"

Scenario: AC-19 toast-check
  Given PowerShellToastNotifier trỏ tới fake-powershell.mjs
  When chạy toast-check --port 4317 với fake ok / fail
  Then in "[toast] OK ms=<n>" exit 0 / "[toast] FAIL reason=process_failed code=<n>" exit 1
  And stdin của fake decode ra XML có launch "http://localhost:4317/"

Scenario: AC-20 Tên project lấy từ lần quét board và lưu lại
  Given board có ProjectV2.title "開発ボード"
  When PollCycle chạy (chu kỳ lấy mốc hoặc chu kỳ thường)
  Then ProjectScan.title = "開発ボード" (GhCliGateway + fake-gh và FakeGitHub qua contract test chung)
  And tracked_project.title = "開発ボード"
  When project đổi tên thành "新ボード" rồi chu kỳ sau chạy
  Then tracked_project.title = "新ボード"
  When output của gh thiếu title hoặc title không phải chuỗi
  Then ProjectScan.title = null, scan vẫn OK, tracked_project.title giữ giá trị cũ
  And dòng [poll] không chứa tên project
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1…AC-6 | e2e | `e2e/specs/007-new-issue-toast.spec.ts` |
| AC-7, AC-13 | unit (domain thuần) | `apps/app/src/contexts/notification/domain/*.test.ts` |
| AC-8 | unit (SQLite `:memory:`, bus + UoW thật) | `apps/app/src/contexts/notification/application/record-toast-on-translation-ready.test.ts`, `…/infrastructure/sqlite-toast-repository.test.ts` |
| AC-9…AC-12 | unit (`:memory:`, `ControllableClock`, notifier điều khiển được) | `apps/app/src/contexts/notification/application/toast-dispatcher.test.ts` |
| AC-14, AC-15 | adapter (fake `powershell` mức process) | `apps/app/src/contexts/notification/infrastructure/powershell-toast/*.test.ts` |
| AC-16, AC-17 | tích hợp trong process + unit lifecycle | `apps/app/src/composition-root.test.ts`, `apps/app/src/lifecycle.test.ts` |
| AC-18 | unit | `apps/app/src/contexts/notification/application/toast-line.test.ts` |
| AC-19 | unit | `apps/app/src/cli/toast-check/run-toast-check.test.ts` |
| AC-20 | unit + contract | `apps/app/src/shared/ports/testing/github-gateway.contract.ts`, `apps/app/src/contexts/tracking/application/poll-cycle.test.ts`, `…/infrastructure/sqlite-tracking-repository.test.ts` |
| Bảng kiểm Windows | tay (user gõ lại dòng log) | dưới đây; kết quả vào `docs/spikes/windows-toast.md` (Lần 3) |

### Bảng kiểm Windows thật (chung cho 007a + 007, chạy một lần)
Project cá nhân trên GHES (không dùng project công ty). `config.json` như 006c, `timeoutSeconds` 900. Gõ lại **chỉ** các dòng log; không gõ title, tên project hay URL thật.

| Bước | Story | Thao tác | Mong đợi |
|---|---|---|---|
| 0a | 007 | Ngay sau khi implement bước 1 của kế hoạch: `pnpm -s github-check --owner <user> --owner-type user --number <n>` trên GHES | Dòng số đếm như trước (không lỗi `bad_output`/`process_failed`): query có `ProjectV2.title` chạy được trên GHES. Lỗi → dừng, báo user |
| 0 | 007 | `pnpm -s toast-check` (app chưa chạy) | Toast "[007] Thử toast: Lỗi đăng nhập — tiếng Việt đúng dấu" hiện đúng dấu; `[toast] OK ms=<n>`. FAIL → dừng, gửi dòng FAIL |
| 1 | 007 | `pnpm start`; tạo một issue mới (title tiếng Nhật) trên board cá nhân | `[toast] START pending=0 interrupted=0`, `[poll] OK … new=1 …`, `[translate] OK … engine=called …`, `[toast] OK kind=new_issue ms=<n>`; toast hiện **title tiếng Việt**, dòng hai `Issue mới · <tên board>` đúng tên board |
| 2 | 007 (+ kiểm 008) | Bấm toast | Trình duyệt mở `http://localhost:4317/issues/<id>`; trang tải được, title/body song song Việt \| Nhật, có link GitHub. Ghi lại nếu tải chậm bất thường (Phản biện 9) |
| 3 | 007 | Sửa title và body của issue đó | `[poll] OK … edited=…`, `[translate] OK …`, **không** có `[toast]`; trang hiện bản dịch mới |
| 4 | 007 | Thêm một comment vào issue đó | `[translate] OK …`, không có `[toast]` (comment thuộc 014) |
| 5a | 007a | Khi app đang chạy, cửa sổ thứ hai `pnpm start` | Instance hai in `[startup] FAIL already_running`, thoát; **không** có `listening on`, `[queue] START`, `[toast] START`; instance một không có dòng lạ |
| 5b | 007a | (Tuỳ chọn) Cửa sổ thứ hai đặt `APP_DATA_DIR` tới thư mục tạm có `config.json` rồi `pnpm start` | `[startup] FAIL port_in_use port=4317` |
| 6 | 007 + 007a | Ctrl+C rồi `pnpm start` lại; sau đó End task process `node` trong Task Manager rồi `pnpm start` lại | Cả hai lần: `[toast] START pending=0 interrupted=0`, không toast nào hiện lại (007); sau End task không bị `already_running` (007a) |
| 7 | 007 | (Tuỳ chọn) Tạo hai issue mới trong cùng một phút | Hai `[toast] OK …`, hai toast, mỗi toast mở đúng issue |
| 8 | 007 + 007a | Rà toàn bộ output | Không dòng nào chứa title, nội dung, tên project, owner, hostname, node id, URL, PID (ngoài `[startup] config=` / `[storage] db=` đã có) |

Bước lệch → ghi Workflow log của story tương ứng, báo user trước khi sửa. Bước 0 FAIL → nghi kênh stdin (ADR-0016); dự phòng là quay về dữ liệu trong `-EncodedCommand` như `diagnose --toast`, cần user đồng ý.

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, đã thêm, "007, draft"): `ToastKind`, `toastDecision`, `ToastRecord`, `ToastDispatcher`, `ToastFailure`, `ToastContentReader`; sửa **Toast**; thêm **Tên project** (`TrackedProject.title`, Câu 5b) và trường `title` của `ProjectScan`.
- Invariant (Notification): mỗi `(issue, kind)` tối đa một `ToastRecord`; mỗi `ToastRecord` gửi tối đa một lần; ghi nhận trong transaction của `TranslationReady`. Cập nhật `bounded-contexts/notification.md`, `bounded-contexts/tracking.md` (tên project, draft).
- Port: `Notifier` thêm `ToastFailure`; `ToastRepository`, `ToastContentReader` mới; `GitHubGateway.scanProject` trả thêm `title`; `TrackingRepository.setProjectTitle`.
- ADR: **ADR-0016** (Proposed). Khoá một instance: ADR-0015 thuộc 007a.

## UI (nếu có)
Không có màn hình mới. Copy toast (GATE 1): dòng 1 = title tiếng Việt (≤ 200 ký tự); dòng 2 = `Issue mới · <tên project>` (tên nguyên văn, ≤ 100 ký tự), không có tên → `Issue mới`; bấm mở `http://localhost:<port>/issues/<encodeURIComponent(issueId)>`. Nguồn toast hiển thị "Windows PowerShell" (ADR-0005).

## Ngoài phạm vi
- Khoá một instance (007a).
- Toast comment mới, assign/mention, `NotifyRules`, ưu tiên "liên quan tới tôi" (014).
- Tạm dừng toàn cục (017): điểm cắm là `toastDecision` / lúc ghi nhận (không bắn bù). Cấu hình thiếu: `pnpm start` đã dừng ở `[startup] FAIL config_*` trước khi có toast.
- `SummaryToast`, listen/unlisten (018/019). 011 **không được** phát `TranslationReady` với `reason = new_issue`.
- Toast khi dịch lỗi, gom toast, retry gửi toast. Dịch tên project.
- Lấy tên project khi thêm bằng URL (013): 013 dùng lại `ProjectScan.title` / cột `tracked_project.title`, không cần đổi lại.
- Trang tình trạng, nút "gửi toast thử", log ra file (009). AppUserModelID riêng, Task Scheduler (020). Dọn bảng `toast`.

## Câu hỏi mở
- [x] 1. **Lưu "đã báo".** → Bảng `toast` (`0006-notification.sql`), `UNIQUE (issue_id, kind)`, chèn trong transaction của `TranslationReady`; gửi tối đa một lần (GATE 1).
- [x] 2. **Toast dồn.** → Báo từng cái, tuần tự; hàng `pending` còn lại sau restart vẫn gửi (GATE 1).
- [x] 3. **Dịch lỗi hẳn.** → Im lặng (GATE 1).
- [x] 4. **Bảo mật và lỗi gửi.** → Script cố định qua `-EncodedCommand`, dữ liệu base64 qua stdin, escape XML, `launch` chỉ `http://localhost:`, không shell, đường dẫn tuyệt đối, timeout 15 giây, stderr không in; lỗi → `failed`, `[toast] FAIL …`, không retry (ADR-0016; theo đề xuất, user không phản đối ở GATE 1).
- [x] 5a. **Harness/e2e.** → `/__test__/translate` drain toast; e2e AC-1…6.
- [x] 6. **Tạm dừng/cấu hình.** → Chỉ ghi nhận (017).
- [x] 7–8. **Một instance, tách story.** → 007a (GATE 1).
- [x] 9. **Copy dòng 2.** → `Issue mới · <tên project>` (GATE 1).
- [x] 5b. **Lấy tên project từ đâu.** → (a): thêm `ProjectV2.title` vào query `ScanProject`, `ProjectScan.title`, cột `tracked_project.title` (migration `0005-tracked-project-title.sql`), `PollCycle` cập nhật mỗi chu kỳ, đọc không được → `null` (không ghi đè, scan không lỗi). Kiểm trên GHES bằng `pnpm -s github-check` ngay sau bước 1 (GATE 1, 2026-12-01).
- [x] 5c. **Fallback khi thiếu tên project.** → Dòng 2 chỉ là `Issue mới` (GATE 1, 2026-12-01).

## Kế hoạch implement
(Sau 007a, cùng branch. Mỗi bước một commit, TDD.)
1. **Tên project (Tracking):** `ProjectScan.title` (port, `GhCliGateway` + `fake-gh.mjs`, `FakeGitHub` + `GitHubFixture`, contract test), migration `0005-tracked-project-title.sql`, `TrackingRepository.setProjectTitle`, `PollCycle`. AC-20. **Ngay sau bước này:** user chạy `pnpm -s github-check` trên GHES (bảng kiểm bước 0a) để xác nhận `ProjectV2.title` có trên GHES; lỗi thì dừng, báo user.
2. **Domain Notification:** `ToastKind`, `toastDecision`, `buildIssueToast`, `ToastRecord`, mã lỗi. AC-7, AC-13.
3. **Lưu trữ:** migration `0006-notification.sql`, `ToastRepository`, `SqliteToastRepository`. AC-8 (phần repository).
4. **Ghi nhận:** `RecordToastOnTranslationReady` + test với bus/UoW thật và worker. AC-8.
5. **Port `Notifier` + bộ gửi:** `ToastFailure`; `ToastContentReader` + `IssueToastContentReader`; `ToastDispatcher`; dòng `[toast]`. AC-9…12, AC-18.
6. **Adapter PowerShell:** `buildToastXml`, `escapeXml`, `TOAST_SCRIPT`, `PowerShellToastNotifier`, `fake-powershell.mjs`, `UnsupportedPlatformNotifier`. AC-14, AC-15.
7. **Lắp ráp:** composition root, `lifecycle` thứ tự mới, harness `/__test__/translate` drain toast, `testing-harness.md`. AC-16, AC-17.
8. **`toast-check`:** `apps/app/src/cli/toast-check.ts`, script trong `package.json`. AC-19.
9. **E2E:** chạy `e2e/specs/007-new-issue-toast.spec.ts` (đã khoá) tới xanh. AC-1…6.
10. **Docs:** `docs/spikes/diagnose.md` mục "Kiểm toast issue mới (007/007a)" (bảng kiểm chung), `CLAUDE.md` (trạng thái + `toast-check`, cần user đồng ý), bỏ dấu draft thuật ngữ, ADR-0016 → Accepted sau review. `pnpm verify` xanh.
11. **Kiểm Windows** (user): bảng kiểm chung bước 0a (đã chạy sau bước 1), 0–8; kết quả vào `docs/spikes/windows-toast.md` Lần 3.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-01 | Spec draft 24 AC (Phần A một instance AC-1…5; Phần B toast AC-6…24). ADR-0015, ADR-0016 (Proposed). 9 câu hỏi mở; đề xuất tách 007a |
| GATE 1 — trả lời câu hỏi | 2026-12-01 | User: Câu 1–3 theo đề xuất; tách 007a (Phần A → `docs/features/007a-single-instance-lock/spec.md`, làm trước, chung branch/PR, bảng kiểm chung); dòng 2 toast = `Issue mới · <tên project>`. Spec 007 viết lại: chỉ phần toast, AC đánh số lại AC-1…19 (= AC-6…24 cũ), AC-1/AC-13 sửa theo copy mới, thêm AC-20 (tên project). Tên project chưa có ở đâu → Câu 5b/5c mới, spec vẫn draft. 007a approved |
| GATE 1 | 2026-12-01 | User duyệt qua phỏng vấn: Câu 5b chọn (a) (`ProjectV2.title` trong `ScanProject`, `tracked_project.title`, `null` khi không đọc được; kiểm bằng `github-check` trên GHES ngay sau bước 1), Câu 5c fallback `Issue mới`. Bỏ phương án (b). Spec approved |
| 4 Implement (lượt 1) | 2026-12-01 | Bước 1–5 xong (4 commit `feat(tracking|notification): … (007)`), bước 6–10 để lượt sau. Lệch: (a) số migration đổi chỗ vì chuỗi phải liên tục và bước 1 đi trước: `0005-tracked-project-title.sql`, `0006-notification.sql` (spec/ADR-0016/docs đã sửa theo); (b) `ToastDispatcherDeps` thêm `classifyStorageError` (bắt buộc, application không import hạ tầng) và `elapsedClock` (tuỳ chọn); (c) `ToastRepository` thêm `get(id)` (cho test), `drain()` trả số hàng đã xử lý; (d) `ToastFailure`/`ToastFailureReason` thêm vào port `Notifier` ở bước 2 (domain cần kiểu mã lỗi); (e) test cũ dùng `user_version = 5` làm "DB mới hơn" đổi thành 99, `composition-root.test` so schema với `loadMigrations().length`. **Bước 0a chưa chạy**: user cần `pnpm -s github-check` trên GHES để xác nhận `ProjectV2.title`; lượt này làm tiếp bằng fake |
| 4 Implement (lượt 2) | 2026-12-01 | Bước 6–9 xong, bước 10 chỉ phần docs (3 commit `feat(notification): … (007)` + 1 commit docs). Lệch: (a) `PowerShellToastNotifier` thêm tuỳ chọn `prefixArgs` (đặt trước argv cố định, để chạy `node fake-powershell.mjs`) và `spawnProcess` (tiêm `spawn` để test kiểm `shell:false`, `windowsHide:true`); stdio của child là `["pipe","ignore","ignore"]` nên stderr không bao giờ được đọc; (b) `ToastDispatcher.stop()` giờ trả `Promise<void>` chờ lần gửi đang chạy, giới hạn `stopTimeoutMs` (mặc định 15 giây); `LifecycleDeps.toastDispatcher` là `{ start, stop(): Promise<void> }`, teardown đi tiếp đồng bộ khi không có bộ gửi (fake, test cũ), có bộ gửi thì chờ `stop()` rồi mới `scheduler.stop → [queue] STOP → server → DB → khoá → exit`; (c) `RealWiring` thêm `port`, `platform`, `notifier` (tiêm cho test AC-16/17; `main.ts` truyền `port`); `Deps.toastDispatcher` (thật) và `Deps.harness.toastDispatcher` (fake); (d) test AC-11 của 006c phải đợi `exits` vì shutdown nay bất đồng bộ; (e) `toast-check` thoát 2 khi sai tham số (usage ra stderr), `toast-check` trên máy không phải Windows dùng `UnsupportedPlatformNotifier` (in `[toast] FAIL reason=unsupported_platform`); (f) e2e `007-new-issue-toast.spec.ts` 6/6 xanh, không sửa. Chưa làm theo chỉ dẫn: `CLAUDE.md` (trạng thái + `toast-check`) và ADR-0016 → Accepted chờ user ở bước PR. Bước 0a và bảng kiểm Windows (bước 11) vẫn chờ user |
| Sửa theo review | 2026-12-01 | Sửa theo review story 007a + 007: (S1) `scheduler.stop()` chạy đồng bộ ngay sau `worker.stop()`, trước khi chờ `toastDispatcher.stop()` (đổi thứ tự AC-17, user đồng ý); (S2) `launch` kiểm bằng `new URL` (chặn userinfo); (S3) ghi ca im lặng `input_too_large` rồi sửa xong không bao giờ có toast, user đã chấp nhận 2026-12-01, muốn có toast thì tách story riêng (đụng 006); nit: câu `stop()`, đường dẫn test AC-19, escape `\uXXXX` trong `INVALID_XML_CHARS`. |
| 7 PR | 2026-12-01 | Draft PR #14 chung 007a + 007 (user chọn). Spec giữ `approved`, roadmap chưa ✅, ADR-0015/0016 giữ Proposed tới khi có kết quả kiểm Windows (bước 0a github-check, 0 toast-check, 1–8). CLAUDE.md đã cập nhật |
| 8 Kiểm Windows | 2026-12-02 | Bước 0a `github-check OK` (query có `ProjectV2.title` chạy trên GHES), bước 0 `[toast] OK ms=782` (stdin base64 của ADR-0016 chạy được). Bước 1–8 user chốt kiểm trong lúc vận hành. Ghi ở `docs/spikes/windows-toast.md` Lần 3, `projects-v2-polling.md` Lần 6 |
| Đóng | 2026-12-02 | User chốt đóng story: spec done, roadmap ✅, ADR-0015/0016 Accepted, PR #14 ready. Bước 1–8 kiểm khi vận hành, lỗi thì mở story sửa |
