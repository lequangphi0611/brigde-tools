# Bounded Context: Operations (vận hành) — draft 009

Vị trí: `apps/app/src/tools/translator/contexts/operations/{domain,application,infrastructure}`. Supporting. Quyết định: ADR-0019 (Accepted).

Mục đích: trả lời "môi trường chạy của app có dùng được không" (`gh`, Claude CLI) cho trang tình trạng (009), wizard onboarding (013, bước kiểm `gh`/`claude`) và trang tình trạng đầy đủ (021). Không theo dõi issue, không dịch.

## Model
- `EnvironmentReport` (VO): `{ checkedAt, github: GitHubCheck, claudeCli: ClaudeCliCheck, ai: AiProviderCheck }` (`ai` từ 072, xem mục 072).
  - `GitHubCheck` = `{ status: "ok", login }` | `{ status: "fail", reason: GitHubFailureReason }`.
  - `ClaudeCliCheck` = `{ status: "ok", version | null }` | `{ status: "config_problem", code: CliConfigProblemCode, field? }` | `{ status: "not_runnable", reason: "not_found" | "timeout" | "process_failed" }`.
- Không aggregate, không bảng, không event. Kết quả cuối giữ trong bộ nhớ của process (mất khi restart; nhánh thật kiểm lại khi khởi động).

- `StatusProblem` = `github` | `claude_cli` | `ai_api` (072) | `poll_failed` | `poll_overdue` | `engine_failed` | `backup_failed` (156: lần sao lưu định kỳ gần nhất lỗi; `StatusQuery` nhận hàm `backupStatus()` do composition root cấp); hàm thuần `statusProblems(input)` (input là kiểu khai báo lại trong Operations domain: kết quả kiểm môi trường, `PollRecord`, cờ trễ, `EngineRunRecord`; read model ánh xạ từ Tracking/Translation). Nguồn của huy hiệu cảnh báo trên sidebar và trường `problems` của trang tình trạng. (022, draft) Input thêm `pollConfigured`: `false` (chưa có project) → không bao giờ trả `poll_failed`/`poll_overdue`, kể cả khi `PollRecord` cũ của project trước là FAIL hoặc đã trễ; read model đặt `poll.overdue = false`.

Ghi chú phụ thuộc: domain Operations chỉ `import type` từ `@app/core-translate` và `tools/translator/shared/ports` (kiểu thuần, không I/O), theo tiền lệ `tools/translator/contexts/notification/domain`.

## Invariant
- Tối đa **một** lần kiểm chạy cùng lúc; lời gọi chồng nhận cùng kết quả (không spawn thêm).
- Kiểm không bao giờ reject; lỗi bất ngờ của một mục → mục đó `process_failed`, mục kia không ảnh hưởng.
- Không gọi `claude -p` (không tốn quota): Claude CLI chỉ kiểm cấu hình (`loadCliConfig`) + `--version` qua runner của AI core (`packages/ai-core`, ADR-0003, re-export ở `core-translate`).
- Kết quả và dòng log `[check]` không chứa stderr, giá trị `env` của cấu hình Claude CLI, nội dung issue; dòng log còn không chứa login, `GH_HOST`, đường dẫn.
- Đọc trạng thái (`GET /api/status`, `GET /api/status/summary`) không bao giờ kích hoạt kiểm.
- Chưa kiểm / chưa poll / chưa gọi Claude không phải vấn đề; `PARTIAL`, job lỗi và `input_too_large` không phải vấn đề vận hành (009 GATE 1; Câu 13 đã chốt: không tính job lỗi vào vấn đề vận hành).

## Use case
- `EnvironmentChecks.run(): Promise<EnvironmentReport>` — song song `GitHubGateway.checkAccess()` và `ClaudeCliProbe.check()`, mỗi mục có timeout, `checkedAt` từ `Clock`.
- `EnvironmentChecks.current()` — `{ state: "never" | "checking" | "done", last }`.
- Người gọi: `lifecycle.onListening` (nhánh thật, một lần, qua `checkEnvironment` là nơi duy nhất in `[check]`; lời gọi chồng với POST dùng chung một lần chạy, một dòng), `POST /api/status/checks`, sau này wizard 013.

## Ports
- `GitHubGateway.checkAccess()` (`tools/translator/shared/ports`, port dùng chung với Tracking; adapter `GhCliGateway`, fake `FakeGitHub`).
- `ClaudeCliProbe.check(): Promise<ClaudeCliCheck>` (port của Operations) → adapter `ClaudeCliConfigProbe(configPath)` (đọc lại file cấu hình mỗi lần, `probeClaudeCliVersion` của AI core, re-export ở core-translate); fake `ScriptedClaudeCliProbe` trong `test-harness/`.
- `Clock`.

## 020a (draft, ADR-0026 Proposed): phiên bản trên `/status` và CLI vận hành
- `StatusView.build = { version, commit }` lấy từ `BuildInfo` (hạ tầng dùng chung `shared/infrastructure/build-info.ts`, đọc `build-info.json` ở gốc release một lần lúc khởi động; fake: holder đặt qua `POST /__test__/build-info`). Không phải dữ liệu của Operations domain, không tham gia `statusProblems`.
- CLI vận hành (`apps/app/src/cli/service/`: cài/gỡ/dừng/chạy/tình trạng task Task Scheduler `Bridge Tools`) **chạy ngoài process app**, không import context nào ngoài kiểm cấu hình dùng chung (`loadAppConfig`, `resolveDataDir`). Port riêng của CLI: `TaskScheduler`, `AppProcesses`, `AppProbe`, `PackageManager`, `InstallFiles` (+ `Clock`). Không bảng, không event.
- Invariant vận hành: `dataDir` không nằm trong `installRoot` và không bị lệnh cài/gỡ đụng tới; `current.txt` chỉ ghi sau khi release đã install + build xong; dò trạng thái app bằng HTTP tới cổng, **không** bằng thử lấy `instance.lock` (giữ khoá dù ngắn có thể làm app đang khởi động báo `already_running`).

## 020b (draft, ADR-0027 Proposed): deploy từ zip, tự rollback, rollback
- Lệnh `deploy` / `rollback` của CLI vận hành (`apps/app/src/cli/service/`), vẫn chạy ngoài process app, không bảng, không event. Port mới: `ZipArchive`, `UserFolders`, `Confirm`, `DatabaseBackup`, `DirLock`; đổi: `AppProbe.buildVersion`, `InstallFiles.stat|copyFile|removeFile`, adapter `PackageManager` thêm nhánh `cmd /c pnpm`. Dùng lại hạ tầng dùng chung: `acquireInstanceLock` (thêm tham số tên file), `parseMigrationFileNames`, `resolveDataDir`, `parseBuildInfo`.
- Invariant (bổ sung/sửa 020a):
  - `current.txt` chỉ trỏ tới release đã install + build xong, và chỉ được ghi sau khi đã có bản sao DB (khi có `app.db`) và `deploy.json`.
  - Chỉ deploy/rollback đụng `dataDir`, và chỉ để ghi `backups\` và thay `app.db` khi khôi phục (xoá `-wal`/`-shm` trước). Lệnh cài/gỡ vẫn không đụng `dataDir`.
  - Ngoại lệ có chủ đích của "không dò trạng thái bằng `instance.lock`": deploy/rollback giữ `instance.lock` của `dataDir` **sau khi đã dừng app**, chỉ trong lúc sao lưu/khôi phục, nhả trước khi chạy task.
  - Không bao giờ xoá release hiện hành hay bản trước; `deploy.json` hợp lệ chỉ khi `release` = `current.txt`.
  - Deploy không ghi `bridge-tools.cmd` (cmd.exe đọc `.bat` đang chạy theo vị trí byte).

## 072: kiểm môi trường biết provider AI
Spec: `docs/features/072-provider-aware-diagnose/spec.md`. Đã có code: domain, application, adapter, read model, trang `/status` biết provider, lệnh `ai-check` và mục `ai-check` của `diagnose`.
- **Model:** `EnvironmentReport` thêm `ai: AiProviderCheck` (provider **lúc kiểm**). `AiProviderCheck` = `{ provider: "claude-cli" }` | `{ provider: "anthropic-api", api: AiApiCheck }`; `AiApiCheck` = `{ status: "ok", modelListed }` | `{ status: "not_configured", reason }` | `{ status: "fail", result, httpStatus? | network? }` (kiểu khai lại trong Operations, không import Kho bí mật AI). `StatusProblem` thêm `ai_api`.
- **Port mới:** `AiProviderProbe` (Operations, `application/ai-provider-probe.port.ts`): `selected(): AiProviderName` (đồng bộ, không gọi mạng; `EnvironmentChecks` dùng khi mục AI quá giờ hay ném) và `check(): Promise<AiProviderCheck>`. Adapter `buildAiProviderProbe` ở `composition-root.ts` (dựng trong `wireAiSecrets`, chung `CheckAiConnection` với nút "Kiểm thử" 068): đọc setting `ai.provider` (`AiProviderSetting.read()`, cùng giá trị `GetAiProvider.read().provider` mà không giải mã credential), `claude-cli` → không gọi gateway; `anthropic-api` → `CheckAiConnection.check({}, "system")` (`GET /v1/models`, credential đã lưu, timeout 15 s) rồi `aiApiCheckOf` ánh xạ sang mã (bỏ `models`, `truncated`, `source`; `modelListed` vắng coi là `true`). Fake: cùng adapter trên `FakeAiGateway` (harness `setAiGateway`/`aiGatewayCalls` đếm được). Nhánh thật: `RealWiring.aiGatewayFetch` cho test tiêm `fetch`.
- **Invariant thêm:**
  - Kiểm AI không tốn token (`GET /v1/models`, không `/v1/messages`) và chỉ gọi gateway khi provider đang chọn là `anthropic-api`.
  - `AiApiCheck`, `[check]` và `/api/status` không chứa model, id model, URL (kể cả dạng che), dấu vân, token, `cause` (067 AC-18).
  - `EnvironmentChecks` chạy ba mục song song, mỗi mục một lưới timeout (AI 25 s), không bao giờ reject; lỗi một mục không ảnh hưởng mục khác. Mục AI quá giờ → đọc lại provider (`selected()`): `anthropic-api` → `fail unreachable timeout`; ném bất ngờ → `fail unreachable network`; provider `claude-cli` (hoặc đọc provider lỗi) → `{ provider: "claude-cli" }`.
  - `statusProblems`: `ai_api` chỉ khi provider **hiện tại** và provider **của lần kiểm cuối** đều `anthropic-api` và `api` không ok (`modelListed=false` không tính). Provider hiện tại là `anthropic-api` thì `claude_cli` chỉ tính `config_problem` (job API vẫn đọc file cấu hình Claude CLI, 071).
  - Đổi provider không kích hoạt kiểm; read model đọc provider hiện tại mỗi request (không gọi mạng).
- **Read model** (`StatusQuery`, `GET /api/status`, `POST /api/status/checks`): `environment` thêm `aiProvider` (hiện tại, hàm `aiProvider()` do composition root cấp), `aiApi` (`AiApiCheck` của lần kiểm cuối nếu lần đó là `anthropic-api`, ngược lại `null`), `aiCheckedProvider` (provider của lần kiểm cuối, `null` khi chưa kiểm); `lastEngineRun` thêm `provider` (`null` với bản ghi trước 072). `GET /api/status/summary` giữ dạng `{ problems }` (có thể chứa `ai_api`).
- **Dòng `[check]`:** `[check] gh=<…> claude=<…> provider=<claude-cli|anthropic-api>[ api=<OK|OK:model_unlisted|FAIL:not_configured:<reason>|FAIL:<result>:<httpStatus>|FAIL:bad_response|FAIL:unreachable:<network>>]` (`formatCheckLine`). Khi đang dùng API, mỗi lần kiểm (cả lúc service khởi động) có thêm đúng một dòng `[ai-secrets] CHECK by=system source=saved …`.
- **Ngoài process app:** lệnh nền tảng `pnpm -s ai-check` (`apps/app/src/cli/ai-check/`, không thuộc Operations; luật phụ thuộc L15) mở `app.db` chỉ đọc, gọi `GET /v1/models` bằng credential đã lưu dù provider đang chọn là gì, in một dòng trạng thái (mã, số, tên biến CA/proxy, dấu vân). `scripts/diagnose` (Node thuần) chạy lệnh này bằng `node --import tsx` ở terminal và trong task tạm của `--scheduler`; phần AI vì vậy cần `pnpm install` (thiếu → `SKIP needs_pnpm_install`; `--skip-ai` bỏ qua), phần còn lại của `diagnose` vẫn không cần cài.

## 179, 180, 182, 183 (ADR-0075, ADR-0076): macOS và chuyển máy
- CLI vận hành chạy trên Windows và macOS với cùng use case; mỗi hệ điều hành một bộ adapter cho `TaskScheduler`, `AppProcesses`, `UserFolders`, `ZipArchive`; `PackageManager` nhận nền tảng làm tham số. `deploy`, `rollback` có trên cả hai (182). Không context, bảng hay event mới.
- Lệnh `restore` (macOS, 180) khôi phục từ gói chuyển máy; chỉ chạy từ mã nguồn trong gói, qua `setup-mac.sh`. Port: `MovePackageReader`, `RestoreTarget`, `RestoreHost`, `PassphrasePrompt`. Lệnh `pack` (Windows, 183) tạo gói, chỉ chạy từ bản cài. Port: `MovePackageBuilder`, `InterruptGuard`, `DatabaseConsolidation`; `TaskScheduler` thêm `disable`.
- Invariant (bổ sung 020b):
  - `pack` chỉ đưa dữ liệu, log và bí mật ra khỏi máy ở dạng niêm phong.
  - `restore` chỉ ghi `dataDir` khi chưa có dữ liệu ở đó, và ghi trọn vẹn bằng một lần đổi tên.
  - `pack` giữ `deploy.lock` suốt lệnh và `instance.lock` từ lúc app dừng tới lúc tác vụ đã tắt; trên `dataDir` nó chỉ gộp WAL vào `app.db`.
  - Phần để rõ của gói theo danh sách cho phép (`domain/pack-source.ts`), không dùng bộ lọc chép của `install`.
  - `pack` hỏng trước khi có file gói thì app chạy lại và tác vụ không đổi.
  - `pack` thành công thì tác vụ trên máy cũ bị tắt, để hai máy không cùng chạy.
