# ADR-0020: Huỷ, dừng và tạm dừng hàng đợi dịch: huỷ ghi DB trước, `AbortSignal` qua port `Translator`, kill cây process

- Trạng thái: Proposed (story 006b, Phần B; đã implement, chờ review rồi đổi Accepted)
- Ngày: 2026-12-02
- Liên quan: ADR-0003 (runner `claude -p`), ADR-0006 (port theo lô), ADR-0009 (cache theo đoạn), ADR-0011 (event đồng bộ trong transaction), ADR-0012 (hàng đợi dịch phía app), ADR-0018 (`refreshIssue`), story 006b (`docs/features/006b-read-state-and-queue/spec.md`), 019, 020

## Bối cảnh
- 006b cho người dùng huỷ job đang chờ, dừng job đang dịch (một lần gọi `claude -p` mất 20–450 giây trên máy thật), tạm dừng / bật lại cả hàng đợi; huỷ kéo theo unlisten issue (Tracking).
- `runClaudeCli` (core-translate, dùng chung với tool dịch chat) không nhận tín hiệu huỷ; timeout kill bằng `child.kill("SIGKILL")`. Trên Windows lệnh này là `TerminateProcess` của **riêng** process con trực tiếp; process cháu (nếu có) sống tiếp. Chưa kiểm chứng Claude CLI có sinh process con khi `--tools ""`.
- `job.status` có `CHECK (status IN ('queued','running','failed'))`, `job_content` tham chiếu `job` → thêm trạng thái phải dựng lại bảng có khoá ngoại.
- Roadmap (user chốt 2026-11-27): dừng job đang dịch **không bắt buộc** kill được; phương án lùi: job đánh dấu huỷ, chạy nốt, kết quả không hiển thị, không báo, nhưng vẫn vào cache dịch.
- Translation không được ghi bảng của Tracking (unlisten là cờ trên `Issue`).

## Các lựa chọn
Ghi nhận huỷ:
1. Chỉ trong bộ nhớ (worker giữ cờ). Mất khi restart; `recover` đưa job về `queued` và dịch lại.
2. **Cột `job.cancel_requested_at`** (`ALTER TABLE ADD COLUMN`), ghi trong transaction của lệnh huỷ; worker đọc lại sau khi dịch xong/lỗi.
3. Trạng thái mới `cancelling` (dựng lại bảng `job`).

Dừng process:
- a. Không kill, chỉ chạy nốt (phương án lùi).
- b. **`AbortSignal` tuỳ chọn** trên `Translator.translate(request, { signal })` → `CachingTranslator` → `ClaudeCliTranslator` → `runClaudeCli({ signal })`; abort → kill cây (Windows: `taskkill /PID <pid> /T /F`, không shell; nơi khác `SIGKILL`) → `CliRunFailure("aborted")`; lần gọi con kế tiếp không bắt đầu.
- c. Worker tự kill theo PID (lộ chi tiết runner ra app).

Unlisten khi huỷ:
- x. Route gọi use case của Translation rồi của Tracking: hai transaction, hoặc HTTP điều phối hai context.
- y. **Event `IssueTranslationCancelled { projectId, issueId, occurredAt }`** phát trong transaction của lệnh huỷ; Tracking nghe, đặt `Issue.listening = 0` (ADR-0011).

Tạm dừng:
- p. Trong bộ nhớ. Mất khi restart.
- q. **`SettingStore` khoá `translation.queuePaused`**; worker kiểm trước mỗi `claimNext`.

## Quyết định
Chọn **2 + b + y + q**.
- Huỷ theo **issue**: trong một `UnitOfWork`: xoá job `queued`/`failed`, đặt `cancel_requested_at` cho job `running`, phát `IssueTranslationCancelled`. Sau commit, worker abort job đang chạy (nếu đang giữ) và `nudge()`.
- Worker: sau `translate` (thành công hoặc lỗi) đọc lại job; có `cancel_requested_at` → xoá job, không ghi `content_translation`, không phát `TranslationReady`, không ghi `EngineRunRecord` cho lỗi do abort; dòng `[translate] CANCEL job=<id> ms=<n>`. `complete`/`reschedule`/`fail` không bao giờ áp cho job đang huỷ.
- `recover`: job `running` có `cancel_requested_at` → xoá.
- Kill chỉ là cố gắng thêm. Kill không ăn (Windows) → lần gọi chạy nốt; `CachingTranslator` vẫn ghi cache (ADR-0009) nên Dịch ngay sau khi theo dõi lại trúng cache. Đây chính là phương án lùi của roadmap, không cần nhánh code riêng.
- `signal` là tham số tuỳ chọn: tool dịch chat không đổi. Timeout dùng chung hàm kill cây.
- Tạm dừng không cắt job đang chạy; poll và Dịch ngay vẫn tạo job; bật lại → `nudge()`. Dòng `[queue] PAUSE` / `[queue] RESUME`; `[queue] START … paused=1`.

## Hệ quả
- API công khai của `core-translate` thêm tham số tuỳ chọn và mã lỗi runner `aborted` (không phải `TranslationFailureReason` lưu ở job).
- Một event mới Translation → Tracking. Tracking có thêm handler trong transaction của Translation (như Notification với `TranslationReady`).
- Job đang huỷ vẫn chiếm một slot `concurrency` tới khi process dừng (kill được: vài giây; không được: tới khi xong hoặc timeout).
- Index unique `job_issue_running` giữ nguyên; Dịch ngay trong lúc job đang huỷ tạo job `queued` riêng.
- 020 (kill `claude` khi tắt app) dùng lại hàm kill cây.

## Ghi nhận khi triển khai (006b vòng 2)
- Migration `0009-issue-listening-job-cancel.sql`: `issue.listening` (NULL/1 = theo dõi, 0 = không) và `job.cancel_requested_at`; không dựng lại bảng.
- `kill-process-tree.ts` (core-translate): nhận `platform` tiêm vào để unit test không cần Windows; Windows `taskkill /PID <pid> /T /F` không shell, nơi khác `SIGKILL`. Windows chỉ gọi `child.kill` dự phòng sau khi taskkill kết thúc với mã ≠ 0 hoặc lỗi (kill cha trước làm cháu mồ côi nên taskkill không liệt kê được cây). Runner không chờ `close` quá 300ms sau `exit` khi đã chủ động kill (cháu có thể giữ pipe): destroy stdout/stderr rồi reject. Timeout của runner dùng chung hàm này.
- API: `POST /api/issues/:id/cancel-translation` (dùng cho cả "Huỷ" và "Dừng"), `POST /api/queue/jobs/:jobId/retry`, `POST /api/queue/pause|resume`, `POST /api/issues/:id/relisten`, `GET /api/queue`; mọi route ghi cần `Content-Type: application/json`. Sau commit, route abort `AbortController` của job đang chạy và `nudge()`.
- Web: `tools/translator/features/queue`; "Dừng" để hàng ở nhóm "Đang dịch" với `data-cancelling="true"` ("Đang dừng…") tới khi worker xoá job. Tạm dừng có dấu `nav-queue-paused` trên sidebar (`NavBadge.tone = "neutral"`).
- `TranslationWorker.drain()` không còn reset tally ở đầu lần gọi mà reset sau khi trả báo cáo: job bắt đầu bằng `pump()` và xong trước lần `drain()` kế tiếp vẫn được tính (e2e AC-B11).
- `ScriptedTranslator` (harness) tôn trọng `signal`: lần gọi đang giữ mà bị abort thì reject ngay.

## Cần kiểm chứng
- `taskkill /PID <pid> /T /F` từ Node (`shell: false`) dừng hết cây process của `claude.exe` / `node cli.js`, kể cả khi app chạy từ Task Scheduler; không còn process trong Task Manager sau 5 giây. Cách kiểm: bảng kiểm AC-B16 của spec 006b.
- Claude CLI có sinh process con khi `--tools ""` không (Process Explorer trong lúc dịch).
