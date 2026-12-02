# 007a — Chặn instance thứ hai của `pnpm start` (khoá theo dataDir)

- Trạng thái: done
- Context: hạ tầng dùng chung (`startup`, `lifecycle`, `main.ts`); không đổi bounded context nào
- Cần UI: không

> **Tách từ 007 ở GATE 1 (user chốt 2026-12-01, Câu 4 và 8).** Đây là Phần A (AC-1…5) của spec 007 bản phân tích đầu, không đổi AC. Phần "một instance" vốn của 020 được kéo lên vì hai instance cùng chạy sẽ bắn toast trùng (007) và bước 7 của bảng kiểm 006c (instance thứ hai) chưa kiểm được trên Windows. Làm **trước** 007; hai story chung branch và chung một PR. Bảng kiểm Windows chạy chung một lần với 007 (`docs/features/007-new-issue-toast/spec.md`, cột "Story"); các bước của 007a được chép lại ở đây.

## User story
Là người dùng chạy `pnpm start` trên máy Windows công ty, tôi muốn nếu lỡ mở app lần hai trên cùng thư mục dữ liệu thì lần hai bị chặn ngay với một dòng log rõ ràng, trước khi nó đụng vào DB, để không bị dịch trùng, không hỏng trạng thái hàng đợi và không bị toast trùng.

## Phản biện story (analyst)
1. **Bind cổng không phải khoá đúng chỗ.** Tài nguyên dùng chung là `dataDir` (`app.db`), không phải cổng: chạy lần hai với `PORT` khác thì cả hai cùng poll, cùng dịch, cùng toast. Ngoài ra `startup()` mở `app.db` và chạy migration **trước** khi bind. Bằng chứng duy nhất từ Windows (`docs/spikes/claude-cli-windows.md`, bước 7 của 006c): instance thứ hai thoát mã 1 nhưng không rõ lý do.
2. **File PID không hợp với Windows.** Process hay bị dừng không qua handler (Task Manager = `TerminateProcess`, cập nhật Windows, mất điện) → file PID còn lại; PID bị tái dùng sau khi khởi động lại máy → báo nhầm "đang chạy".
3. **Chọn khoá SQLite độc quyền trên file riêng** `<dataDir>/instance.lock` (ADR-0015): OS nhả khi process chết theo bất kỳ cách nào, một nhánh code cho mọi hệ điều hành, test được trên Linux bằng process con, không thêm dependency. **Cần kiểm chứng** trên Windows (bước 5a và 6 của bảng kiểm).
4. **Giữ bind cổng làm lớp thứ hai** (`[startup] FAIL port_in_use port=<n>` của 006c): bắt trường hợp hai `dataDir` khác nhau cùng cổng hoặc app khác chiếm cổng. `recover` vẫn chạy sau khi bind (006c).
5. **Không e2e.** Chế độ fake không dùng `dataDir` và không lấy khoá; hành vi chỉ thấy ở nhánh thật. Khoá bằng Vitest, gồm test với process con.

## Phạm vi
- **Có:** `acquireInstanceLock(dataDir)`; `startup()` lấy khoá sau khi đọc `config.json`, trước khi mở `app.db`; dòng `[startup] FAIL already_running` / `[startup] FAIL instance_lock code=<mã>`; nhả khoá khi tắt, khi lỗi bind cổng, khi mở storage lỗi; ADR-0015; docs.
- **Không:** cài/gỡ Task Scheduler, cổng cố định (020); chặn instance ở chế độ fake, `translate-issue`, `github-check`, `diagnose`; kill process con khi tắt.

## Thiết kế
- `apps/app/src/shared/infrastructure/instance-lock.ts`: `acquireInstanceLock(dataDir, clock): { ok: true; release(): void } | { ok: false; reason: "already_running" } | { ok: false; reason: "lock_failed"; code: string }`.
  - Mở `<dataDir>/instance.lock` bằng `node:sqlite` (busy timeout 0), `PRAGMA locking_mode = EXCLUSIVE`, `BEGIN EXCLUSIVE`, ghi/cập nhật một hàng (`started_at` ISO UTC từ `Clock`), `COMMIT`; giữ kết nối mở suốt đời process. `SQLITE_BUSY` / `SQLITE_LOCKED` → `already_running`; lỗi khác → `lock_failed` với mã an toàn (vd. `SQLITE_CANTOPEN`, `EPERM`), không message.
  - `release()` đóng kết nối, gọi nhiều lần không lỗi. Không xoá file.
- `startup()`: `GH_HOST` → `dataDir` → `config.json` → **khoá** → storage. Storage lỗi sau khi có khoá → `release()` rồi trả lỗi như cũ. `StartupResult.ok` có thêm `instanceLock`.
- `formatStartupError`: `already_running` → `[startup] FAIL already_running`; `instance_lock` → `[startup] FAIL instance_lock code=<mã>`. Cả hai exit 1, không đường dẫn, không PID.
- `lifecycle.teardown`: … đóng server → đóng DB → `instanceLock.release()` → exit. `onServerError` (`port_in_use`) đi cùng đường.
- `main.ts`: chỉ nhánh thật lấy khoá (qua `startup()`), truyền handle cho `createLifecycle`.

## Acceptance criteria

```gherkin
Scenario: AC-1 Instance thứ hai trên cùng dataDir bị chặn trước khi đụng DB
  Given process P1 đã startup() với dataDir D và đang giữ khoá
  When process P2 chạy startup() với cùng dataDir D
  Then P2 in đúng một dòng "[startup] FAIL already_running" và kết quả exitCode 1
  And P2 không mở <D>/app.db (openStorage không được gọi), không bind cổng, không in "[queue] START"
  And P1 vẫn giữ khoá và không in thêm dòng nào

Scenario: AC-2 Khoá được nhả khi process chết đột ngột
  Given process con P1 giữ khoá trên dataDir D
  When P1 bị kill (SIGKILL)
  Then một startup() mới trên D lấy được khoá và chạy bình thường

Scenario: AC-3 Khoá theo dataDir, không chặn công cụ khác
  Given P1 giữ khoá trên dataDir D
  When chạy startup() với dataDir E khác D
  Then lấy được khoá trên E
  And translate-issue và github-check trên D vẫn chạy (không lấy khoá)

Scenario: AC-4 Nhả khoá khi tắt và khi khởi động lỗi
  Given startup() đã lấy khoá trên D
  When shutdown (SIGINT), hoặc onServerError (port_in_use), hoặc openStorage ném StorageError
  Then khoá được nhả sau khi đóng DB (thứ tự: … đóng DB → release → exit), release() gọi hai lần không lỗi
  And một startup() mới trên D lấy được khoá

Scenario: AC-5 Lỗi tạo khoá khác bận
  Given không tạo/mở được <D>/instance.lock (vd. thư mục chỉ đọc)
  When startup()
  Then in "[startup] FAIL instance_lock code=<mã>" (không đường dẫn), exitCode 1, không mở app.db
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-3 (khoá theo dataDir), AC-5 | unit + tích hợp (process con, thư mục tạm) | `apps/app/src/shared/infrastructure/instance-lock.test.ts`, `apps/app/src/startup.test.ts` |
| AC-3 (công cụ khác) | unit | `apps/app/src/startup.test.ts` (`openRealTranslationRuntime` / `github-check` chạy được khi D đang bị khoá) |
| AC-4 | unit (deps giả ghi thứ tự) | `apps/app/src/lifecycle.test.ts`, `apps/app/src/startup.test.ts` |
| Bảng kiểm Windows | tay | dưới đây (chạy chung với 007) |

### Bảng kiểm Windows (phần của 007a; số bước theo bảng chung trong spec 007)
| Bước | Thao tác | Mong đợi |
|---|---|---|
| 5a | Khi `pnpm start` đang chạy, cửa sổ thứ hai `pnpm start` | Instance hai in `[startup] FAIL already_running`, thoát; **không** có `listening on`, `[queue] START`, `[toast] START`; instance một không có dòng lạ |
| 5b | (Tuỳ chọn, kiểm lớp thứ hai) Cửa sổ thứ hai đặt `APP_DATA_DIR` tới một thư mục tạm có `config.json` rồi `pnpm start` | `[startup] FAIL port_in_use port=4317` (xác nhận Windows trả `EADDRINUSE`) |
| 6 (phần khoá) | End task process `node` trong Task Manager rồi `pnpm start` lại | Khởi động bình thường, **không** `already_running` (OS đã nhả khoá) |
| 8 (phần khoá) | Rà output | Các dòng `[startup] FAIL …` không có đường dẫn, PID |

Bước 5a không đạt → ghi Workflow log, báo user. Nếu sau End task vẫn `already_running` ngay lập tức nhưng lần chạy thứ hai sau vài giây thì được: thêm thử lại ~2 giây trước khi báo (ADR-0015 "Cần kiểm chứng"), cần user đồng ý.

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, đã thêm, "007a, draft"): **Khoá một instance** (`InstanceLock` / `acquireInstanceLock`). Sửa **Khôi phục hàng đợi** (bind cổng không còn là khoá duy nhất).
- Aggregate / invariant / event: không đổi. Invariant hạ tầng: mỗi `dataDir` tối đa một `pnpm start` đang chạy.
- Port: không (hạ tầng chỉ nhánh thật dùng).
- ADR: **ADR-0015** (Proposed → Accepted sau review).

## UI (nếu có)
Không.

## Ngoài phạm vi
- Cài/gỡ Task Scheduler, cổng cố định, tuỳ chọn "Do not start a new instance" (020).
- Khoá ở chế độ fake, `translate-issue`, `github-check`, `diagnose`.
- `dataDir` trên ổ mạng / OneDrive (ghi nhận ở ADR-0015, không xử lý).

## Câu hỏi mở
- [x] 1. Cơ chế: khoá SQLite độc quyền trên `<dataDir>/instance.lock`, giữ bind cổng làm lớp thứ hai (ADR-0015). → Đồng ý (GATE 1, 2026-12-01, cùng câu tách story).
- [x] 2. Mã thoát `already_running`: 1. → Theo đề xuất (020 có thể xét lại).

## Kế hoạch implement
1. **Khoá:** `instance-lock.ts` + test (process con giữ khoá; SIGKILL → lấy lại được; dataDir khác; thư mục không ghi được). AC-1, AC-2, AC-3, AC-5. Commit `feat(shared): instance lock theo dataDir (007a)`.
2. **Lắp khoá:** `startup()` (thứ tự, `instanceLock` trong kết quả, nhả khi storage lỗi), `formatStartupError`, `lifecycle` nhả sau khi đóng DB (cả `onServerError`), `main.ts`. AC-1, AC-4, AC-5.
3. **Docs:** `docs/spikes/diagnose.md` (bước 5a/5b/6 trong mục kiểm của 007), câu trạng thái `CLAUDE.md` (cần user đồng ý), ADR-0015 → Accepted sau review, bỏ dấu draft thuật ngữ. `pnpm verify` xanh.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-01 | Tách từ spec 007 (Phần A, AC-1…5 giữ nguyên) theo GATE 1 của 007. Không e2e. ADR-0015 Proposed |
| GATE 1 | 2026-12-01 | User duyệt qua phỏng vấn: tách 007a, làm trước 007, chung branch/PR, bảng kiểm Windows chạy chung; cơ chế khoá theo ADR-0015. Spec approved |
| 4 Implement | 2026-12-01 | Bước 1 `acquireInstanceLock` + test process con (SIGKILL, dataDir khác, dir không tồn tại); bước 2 lắp vào `startup()`/`lifecycle`/`main.ts`; bước 3 docs (diagnose.md, thuật ngữ). `pnpm typecheck` + `pnpm test` xanh. Chưa làm: câu trạng thái `CLAUDE.md` (cần user đồng ý), ADR-0015 → Accepted (sau review), bảng kiểm Windows (user), `pnpm verify` (orchestrator) |
| 7 PR | 2026-12-01 | Draft PR #14 chung 007a + 007 (user chọn). Spec giữ `approved`, roadmap chưa ✅, ADR-0015/0016 giữ Proposed tới khi có kết quả kiểm Windows (bước 0a github-check, 0 toast-check, 1–8). CLAUDE.md đã cập nhật |
| 8 Kiểm Windows | 2026-12-02 | Bước 0a `github-check OK` (query có `ProjectV2.title` chạy trên GHES), bước 0 `[toast] OK ms=782` (stdin base64 của ADR-0016 chạy được). Bước 1–8 user chốt kiểm trong lúc vận hành. Ghi ở `docs/spikes/windows-toast.md` Lần 3, `projects-v2-polling.md` Lần 6 |
| Đóng | 2026-12-02 | User chốt đóng story: spec done, roadmap ✅, ADR-0015/0016 Accepted, PR #14 ready. Bước 1–8 kiểm khi vận hành, lỗi thì mở story sửa |
