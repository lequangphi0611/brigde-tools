# 009 — Trang tình trạng tối thiểu + huy hiệu cảnh báo + ghi log ra file

- Trạng thái: done
- Context: Operations (context mới, supporting: kiểm môi trường `gh` + Claude CLI, ADR-0019 Proposed); Tracking (ghi `PollRecord` sau mỗi chu kỳ, `pollOverdue`, `GitHubGateway.checkAccess`); Translation phía app (ghi `EngineRunRecord`, đếm job lỗi theo mã); core-translate (`probeClaudeCliVersion` trong runner, ADR-0003); read model `StatusQuery` (ADR-0013); web `tools/translator/features/status`. web shell (`ToolNavItem.useBadge`, huy hiệu sidebar); log file: hạ tầng dùng chung
- Cần UI: có

> **Nguồn:** dòng 009 của `docs/product/roadmap.md` (M2): "Trang tình trạng tối thiểu: gh đã đăng nhập chưa, Claude CLI đã cấu hình chưa, lần poll cuối, số job lỗi; ghi log ra file local | vận hành | có | S | phụ thuộc 005c, 006". Roadmap ghi "không nên cắt" vì app chạy nền mà lỗi im lặng thì người dùng không biết; nghiệm thu MVP: "gh hết đăng nhập hoặc Claude CLI lỗi → trang tình trạng chỉ rõ lỗi". 013 (wizard onboarding) và 021 (trang tình trạng đầy đủ) dùng lại phần kiểm `gh`/`claude`.
>
> **GATE 1 (2026-12-02):** user giữ log file trong 009 (không tách 009b), cỡ **M** giữ đủ (AC-11 theo mã, AC-12); kiểm Claude = cấu hình + `--version`; kiểm khi khởi động + nút; poll trễ = 3 × `pollIntervalMin`; **bỏ dòng tổng quan trên trang**, **thêm huy hiệu cảnh báo trên sidebar** cạnh "Tình trạng"; log 1 MiB × 5 file, giờ ISO UTC; toast khi app hỏng và đếm toast lỗi để 021. AC đánh số lại: AC-1…AC-15 e2e, AC-16…AC-24 unit, AC-25…AC-31 log file.

## User story
Là người dùng để app chạy nền cả ngày, tôi muốn mở một trang thấy ngay `gh` còn đăng nhập không, Claude CLI có cấu hình và chạy được không, chu kỳ poll gần nhất chạy lúc nào và có lỗi không, có bao nhiêu job dịch lỗi, để biết app còn làm việc hay đang hỏng im lặng và biết phải sửa gì. Khi app chạy bằng Task Scheduler (không có cửa sổ console), tôi muốn các dòng trạng thái được ghi vào một file trong thư mục dữ liệu để đọc lại khi có sự cố.

## Phản biện story (analyst)
Đã kiểm trong code (2026-12-02):

1. **"Ghi log ra file" là mối quan tâm khác (analyst đã đề xuất tách 009b).** Trang tình trạng là UI + kiểm hệ ngoài + read model. Log file là hạ tầng thuần (sink cho các dòng `[poll]`/`[queue]`/`[translate]`/`[toast]`/`[startup]`/`[open-issue]` đang in stdout qua hàm `log` tiêm vào `buildDeps`/`createLifecycle`), không UI, không e2e được (chế độ fake không ghi file), rủi ro riêng trên Windows (đổi tên file khi xoay vòng bị antivirus giữ). Người cần nó thật là **020** (chạy nền bằng Task Scheduler: stdout không đi đâu cả); khi còn chạy `pnpm start` trong console thì stdout đã đủ. Hai phần không phụ thuộc nhau, trừ một dòng "đường dẫn file log" trên trang (AC-30). Gộp thì story thành M+ (xem điểm 2). → **GATE 1: user giữ gộp** (Phần B làm trong 009, sau Phần A).
2. **Cỡ thật của Phần A là M, không phải S.** Roadmap ghi S, nhưng mỗi dòng trên trang cần một mảnh hạ tầng chưa có:
   - "gh đã đăng nhập": port `GitHubGateway` chưa có phương thức nào chỉ kiểm đăng nhập (`scanProject` cần project, quét cả board). Cần `checkAccess()` + adapter + `fake-gh.mjs` + contract test.
   - "Claude CLI đã cấu hình": có `loadCliConfig` (core-translate) nhưng chưa có cách kiểm "chạy được" mà không gọi `claude -p`. Cần hàm mới trong runner (ADR-0003 cấm spawn claude ngoài runner).
   - "Lần poll cuối": không lưu ở đâu. `PollScheduler` chỉ in dòng `[poll]` rồi bỏ `PollReport`; chế độ fake không có scheduler (`/__test__/poll` gọi thẳng `PollCycle.run()`). Cần ghi `PollRecord`.
   - "Số job lỗi": có sẵn (`TranslationJobRepository.counts()` → `queued`/`running`/`failed`). Rẻ.
   - Đề xuất thêm (Câu 4, Câu 5): đếm job lỗi theo mã, và "lần gọi Claude cuối" (lỗi `timeout`/`process_failed` hiện ngay, không phải chờ hết `maxAttempts` ≈ 30 phút mới thành job lỗi).
   → **GATE 1: cỡ M, giữ đủ.**
3. **"Claude CLI đã cấu hình" nghĩa là gì: chọn hai mức không tốn quota.** Ba mức có thể:
   - (i) **Cấu hình hợp lệ:** đọc + kiểm file cấu hình Claude CLI bằng `loadCliConfig` (`config_missing` / `config_not_json` / `config_invalid` + field / `forbidden_flag` / `command_cmd_bat`). Tức thì, không spawn.
   - (ii) **Chạy được:** spawn `command` + `args` của cấu hình + `--version`, cwd tạm rỗng, không stdin nội dung, timeout 30s. Bắt được: sai đường dẫn, `.cmd`, thiếu quyền, `node` + `cli.js` sai. Không gọi model, không tốn quota (Cần kiểm chứng, mục "Cần kiểm chứng" #2). **Không** bắt được: hết đăng nhập Claude, proxy/gateway hỏng.
   - (iii) **Gọi thật** `claude -p` với câu mẫu: chắc chắn nhất nhưng 30–150s và tốn quota mỗi lần.
   → Đề xuất (i) + (ii) cho kiểm chủ động; phần (iii) thay bằng tín hiệu thụ động "lần gọi Claude cuối" (AC-12) lấy từ chính các job dịch thật, không tốn thêm gì. Nút "Thử dịch mẫu" (mức iii) để 013/021 (Câu 3).
4. **"gh đã đăng nhập" kiểm bằng gì.** `pnpm diagnose` dùng `gh auth status --hostname <GH_HOST>` (exit code) và đọc dòng `Token scopes:` (văn bản cho người đọc, đổi theo phiên bản `gh`). App đã thống nhất chỉ gọi `gh api graphql` qua `runGhCli` (ADR-0010: không shell, query qua stdin, `classifyGhFailure`). Đề xuất `checkAccess()` = một query GraphQL `viewer { login projectsV2(first: 1) { totalCount } }`: một lần gọi, 1 điểm rate limit, kiểm cùng lúc `gh` có trong PATH (`gh_not_found`), đã đăng nhập vào `GH_HOST` (`not_authenticated`), mạng/TLS (`network`/`timeout`), và có scope `read:project` (`projectsV2` của viewer đòi scope này → `scope_missing`), GHES có Projects v2 (`projects_v2_unsupported`). Cần kiểm chứng hình dạng lỗi trên GHES (#1, #3). Không kiểm quyền vào project đã cấu hình: việc đó do dòng "lần poll cuối" cho biết (`project_not_found` của chu kỳ).
5. **Dùng lại `pnpm diagnose`? Không, chấp nhận trùng có kiểm soát.** `scripts/diagnose/` là Node thuần chạy **trước** `pnpm install` (ràng buộc M0), không import được TS của app, và in dòng cho người gõ lại; còn app cần port + fake + kết quả có kiểu cho UI. Tiền lệ: `classifyGhFailure` (TS) là bản viết lại của `classifyGhError` (mjs); `FORBIDDEN_CLI_FLAGS` có bản sao giữ đồng bộ bằng `checks.test.ts`. 009 không sửa `diagnose`; phần kiểm trong app viết trên `runGhCli`/`loadCliConfig`/runner có sẵn. Logic dùng lại cho 013/021 nằm ở use case `EnvironmentChecks` (context Operations), không ở UI (ADR-0019).
6. **Khi nào kiểm, giữ kết quả bao lâu.** Kiểm `gh` + Claude CLI tốn 1–30s (spawn hai process). Đề xuất: (a) tự kiểm **một lần sau khi server lên** ở nhánh thật (cùng lúc chu kỳ poll đầu), in một dòng `[check] …`; (b) nút **"Kiểm lại"** trên trang; (c) kết quả giữ **trong bộ nhớ** kèm giờ kiểm, không lưu DB (sau restart kiểm lại ở bước a). Không kiểm định kỳ: token hết hạn giữa chừng thì chu kỳ poll kế tiếp FAIL `github:not_authenticated` và dòng "lần poll cuối" hiện ngay. Hệ quả: dòng `gh` (kiểm lúc khởi động, OK) có thể mâu thuẫn với dòng poll (FAIL `not_authenticated`); trang hiện giờ kiểm và huy hiệu sidebar tính cả hai là vấn đề (AC-24). GATE 1: không tự kiểm lại khi mở trang. Lời gọi "Kiểm lại" chồng nhau (bấm hai lần, hai tab) gộp vào lần đang chạy (AC-18).
7. **"Lần poll cuối" lưu ở đâu: `setting` (bền qua restart).** Ghi `PollRecord` (`finishedAt`, `status`, `reason`) mỗi chu kỳ vào `SettingStore` khoá `tracking.lastPoll`, và `tracking.lastPollSuccessAt` khi chu kỳ không FAIL. Bền qua restart để sau khi máy khởi động lại vẫn thấy chu kỳ cuối của lần chạy trước (vd. app chết lúc nào). Không cần migration (bảng `setting` có từ 004). Ghi ở một bọc quanh `PollCycle.run()` dùng chung cho `PollScheduler` và `/__test__/poll`, để chu kỳ ném lỗi (scheduler in `FAIL internal`) cũng được ghi. Ghi lỗi (DB hỏng) thì nuốt: không làm dừng vòng lặp poll.
8. **Poll "đang trễ".** Poller có thể treo (process `gh` treo quá timeout không xảy ra vì có kill, nhưng lỗi logic hoặc máy ngủ thì có). Đề xuất hàm thuần Tracking `pollOverdue(lastFinishedAt, pollIntervalMin, now)` = `now − lastFinishedAt > 3 × pollIntervalMin` phút (mặc định 5 → trễ sau 15 phút). Một chu kỳ dài (nhiều chi tiết) không vượt nổi 2× khoảng: lấy chi tiết theo lô ~vài giây/lô. Máy ngủ dậy thì trễ là đúng (chưa poll). Tính ở server bằng `Clock` để e2e điều khiển được (Câu 7).
9. **Số job lỗi.** `counts()` có sẵn. Thêm đếm `failed` theo `lastError` (`input_too_large: 1, timeout: 2`) để biết nên sửa gì (tăng `maxInputChars`, tăng `timeoutSeconds`) mà không phải mở từng issue. Danh sách issue lỗi + nút dịch lại/huỷ thuộc **006b** (trang hàng đợi), 009 chỉ đếm (Câu 4).
10. **Trang thuộc tool nào, URL nào.** Các mục đang kiểm (`gh`, Claude CLI, poll, hàng đợi) đều là của tool Issue Translator → `tools/translator/features/status`, route **`/status`** (tool translator hiện không có tiền tố URL: `/`, `/issues/$id`), mục sidebar "Tình trạng" thứ hai sau "Inbox". Khi có tool thứ hai, phần kiểm chung (vd. Claude CLI dùng chung) có thể chuyển lên trang của shell (ADR-0017, để sau). Kiểm e2e đã khoá: 008 AC-31/AC-32 tìm link "Inbox" `exact: true` và `nav-inbox`, không đếm số mục nav → thêm mục không phá. Smoke tìm heading "Inbox" không `exact` → trang `/status` không liên quan.
11. **Bảo mật / dữ liệu công ty.** Trang chỉ chạy ở `127.0.0.1` (kiểm `Host`, ADR-0014), nên được hiện `GH_HOST`, login `gh`, đường dẫn file cấu hình Claude CLI (để gợi ý lệnh sửa đúng). Không hiện: nội dung issue, owner/số project, stderr của `gh`/`claude`, giá trị `env` trong cấu hình Claude CLI. **Dòng log `[check]` không chứa** login, host, đường dẫn, phiên bản chi tiết ngoài số phiên bản (giống quy tắc dòng trạng thái 003b/005b: gõ lại được để gửi đi).
12. **Ghi đè quyền.** "Kiểm lại" spawn process trên máy → route `POST` `access: "write"` (bắt buộc `Content-Type: application/json`, ADR-0017); khi có auth, người chỉ xem không được kích hoạt spawn. `GET /api/status` không bao giờ kích hoạt kiểm.
13. **Harness.** `gh`: dùng `failGitHub(count, reason)` có sẵn (đếm mọi method, kể cả `checkAccess`); login fake mặc định `fake-user`. Claude CLI: fake mới `ScriptedClaudeCliProbe` + route đặt kết quả. Poll/hàng đợi: `runPoll`, `runTranslation`, `failTranslations`, `setClock` có sẵn. Không có năng lực "giữ" lần kiểm (trạng thái "đang kiểm" chỉ khoá bằng unit, như "đang mở" của 011).
14. **Không trùng story khác.** 006b (trang hàng đợi: danh sách + hành động), 021 (hướng dẫn cài đặt + trang tình trạng đầy đủ), 013 (wizard dùng lại `EnvironmentChecks`), 020 (Task Scheduler; dùng log file của Phần B), 022 (chưa có project: dòng poll khi đó hiện "Chưa có project" — 022 thêm, 009 giả định luôn có project như 005c).
15. **Huy hiệu cảnh báo trên sidebar (thêm ở GATE 1).** Trang chỉ được mở khi người dùng nhớ ra; huy hiệu ở sidebar (hiện trên mọi trang của shell) là chỗ duy nhất người dùng thấy lỗi mà không phải tìm. Quyết định chi tiết:
    - **Điều kiện "vấn đề"** = hàm thuần `statusProblems` (Operations domain, dùng chung cho `GET /api/status` và `GET /api/status/summary`, read model gọi như `IssuePageQuery` gọi `translateNowSelection`): `github` (kiểm gh cuối fail), `claude_cli` (kiểm Claude cuối không ok), `poll_failed` (chu kỳ cuối FAIL), `poll_overdue` (trễ, chỉ khi chu kỳ cuối không FAIL), `engine_failed` (lần gọi Claude cuối có outcome ≠ `ok` và ≠ `input_too_large`: `input_too_large` là lỗi của một nội dung, không phải Claude hỏng). **Không tính:** chưa kiểm/chưa poll/chưa gọi Claude (unknown), chu kỳ `PARTIAL` (chu kỳ sau thử lại), **job lỗi > 0** (lỗi theo từng issue, tồn tại tới khi người dùng Dịch lại; chưa có trang hàng đợi 006b để xử lý hàng loạt → huy hiệu sẽ sáng mãi, gây mỏi cảnh báo; số job lỗi vẫn hiện trên trang) → Câu 13.
    - **Nguồn dữ liệu:** route nhẹ riêng `GET /api/status/summary` → `{ problems: StatusProblem[] }` (đọc `setting` + kết quả kiểm trong bộ nhớ, không đếm job, không spawn). Sidebar không gọi `GET /api/status` đầy đủ.
    - **Tần suất:** `usePolledQuery` 3s như các màn khác (cùng `REFRESH_INTERVAL_MS`; localhost, query rẻ); mutation "Kiểm lại" `invalidateQueries` cả key summary. Lỗi tải summary → không hiện huy hiệu (không báo lỗi ở sidebar).
    - **Cơ chế web (ADR-0017):** `ToolNavItem` thêm trường tuỳ chọn `useBadge?: () => NavBadge | null` (hook do tool cung cấp, `shared/router` chỉ khai báo kiểu); `Sidebar` gọi hook cho mục có trường này. Hook nằm ở `tools/translator/features/status` (xuất qua `index.ts`), `tool.ts` gắn vào mục "Tình trạng". Chiều import giữ `app → tools → shared`.
    - **A11y:** huy hiệu hiện **số** vấn đề (không chỉ màu), phần tử huy hiệu `aria-hidden`; link nhận `aria-describedby` trỏ tới text ẩn "N vấn đề cần xem" → **tên truy cập của link giữ đúng "Tình trạng"** (e2e `exact` không vỡ), screen reader đọc mô tả. Không dùng `role="alert"` (cập nhật mỗi 3s sẽ đọc lặp).
    - **testid:** `nav-status-alert` (chỉ tồn tại khi có vấn đề).
    - **E2E đã khoá:** 008 AC-31/32 chỉ kiểm link "Inbox" (exact) + `nav-inbox`, không đếm mục, không kiểm "Tình trạng" → không re-lock. Smoke không bị ảnh hưởng.

## Phạm vi

### Phần A — Trang tình trạng
- **Kiểm môi trường** (`EnvironmentChecks`, context Operations, ADR-0019): chạy song song hai mục, mỗi mục có timeout riêng, trả `EnvironmentReport { checkedAt, github, claudeCli }`; gộp lời gọi chồng; giữ kết quả cuối trong bộ nhớ; in một dòng `[check] …`.
  - `github` = `GitHubGateway.checkAccess()` (port Tracking/shared): `{ status: "ok", login }` hoặc `{ status: "fail", reason: GitHubFailureReason }`.
  - `claudeCli` = port `ClaudeCliProbe` (Operations), adapter `ClaudeCliConfigProbe`: mức (i) `loadCliConfig(configPath)` → lỗi thì `{ status: "config_problem", code, field? }`; mức (ii) `probeClaudeCliVersion(config)` (hàm mới trong `claude-cli-runner.ts` của core-translate) → `{ status: "ok", version }` hoặc `{ status: "not_runnable", reason: "not_found" | "timeout" | "process_failed" }`. Kèm `configPath` (đường dẫn file cấu hình đang dùng).
- **Bản ghi poll** (Tracking): `PollRecord { finishedAt, status: BASELINE|OK|PARTIAL|FAIL, reason? }` + `lastSuccessAt`, ghi sau mỗi chu kỳ (kể cả ném lỗi → `FAIL internal`), qua port `PollRecordStore` (adapter trên `SettingStore`, khoá `tracking.lastPoll`, `tracking.lastPollSuccessAt`). Hàm thuần `pollOverdue`.
- **Bản ghi lần gọi Claude cuối** (Translation phía app): `EngineRunRecord { at, outcome: "ok" | JobErrorCode }`, `TranslationWorker` ghi sau mỗi job có gọi engine (thành công, thử lại, lỗi hẳn, `not_configured`); job trúng cache hết (`engine=skipped`) và job bị bỏ (`SKIP`) không ghi. Khoá `translation.lastEngineRun`.
- **Đếm job lỗi theo mã**: `TranslationJobRepository.failedCountsByReason()`.
- **Vấn đề vận hành** `statusProblems` (Operations domain, thuần): danh sách `StatusProblem` (phản biện 15).
- **Read model** `StatusQuery` (`queries/status.ts`): ghép `EnvironmentChecks.current()`, `PollRecordStore`, `pollOverdue`, `counts()` + `failedCountsByReason()`, `EngineRunRecord`, `statusProblems`; `summary()` nhẹ chỉ trả `problems`.
- **API:** `GET /api/status` (`read`), `GET /api/status/summary` (`read`), `POST /api/status/checks` (`write`).
- **Nhánh thật:** `lifecycle.onListening` chạy kiểm một lần (không chờ, lỗi không dừng app), sau `scheduler.start()`.
- **UI:** trang `/status`, mục sidebar "Tình trạng", 4 khối (GitHub, Claude CLI, Poll, Hàng đợi dịch gồm "Lần gọi Claude cuối") + nút "Kiểm lại", tự làm mới 3s (`usePolledQuery`); **không** có dòng tổng quan (GATE 1). Huy hiệu cảnh báo cạnh mục "Tình trạng" trên mọi trang của shell (`ToolNavItem.useBadge`).
- **Harness:** `POST /__test__/claude-cli/probe` + `Harness.setClaudeCliProbe(result)`; `FakeGitHub.checkAccess` (login `fake-user`, theo `failNext`); `pollIntervalMin` của fake = 5.

### Phần B — Ghi log ra file
- Nhánh thật (`pnpm start`) ghi **đúng các dòng nó in ra stdout/stderr** sau khi đã biết `dataDir` và đã lấy khoá instance, vào `<dataDir>/logs/app.log`, mỗi dòng có tiền tố giờ ISO UTC. Xoay vòng theo kích thước. Ghi lỗi không làm dừng app. Trang tình trạng hiện đường dẫn file log.

## Ngoài phạm vi
- Gọi `claude -p` thật để kiểm (nút "Thử dịch mẫu") → 013/021 (Câu 3).
- Danh sách job lỗi, dịch lại/huỷ từ trang tình trạng → 006b.
- Kiểm quyền vào project đã cấu hình bằng nút riêng (dòng poll đã phản ánh) → 013 (bước dán URL).
- Dòng tổng quan ok/problem trên trang (bỏ ở GATE 1; huy hiệu sidebar thay thế).
- Toast khi app gặp lỗi (vd. `gh` hết đăng nhập) → 021.
- Số toast lỗi (`ToastRecord.status = failed`) → 021.
- Tự kiểm lại khi mở trang hoặc định kỳ.
- Trạng thái "chưa có project" (022), nhiều project (013).
- Sửa `pnpm diagnose`.
- Phần B: log có cấu trúc (JSON), mức log, xem log trên UI, ghi log của các lệnh CLI (`github-check`, `translate-issue`, `toast-check`).

## Hợp đồng

### Kiểm môi trường
```ts
// contexts/operations/domain/environment-report.ts (thuần)
type GitHubCheck = { status: "ok"; login: string } | { status: "fail"; reason: GitHubFailureReason };
type ClaudeCliCheck =
  | { status: "ok"; version: string | null }                       // exit 0; version = dòng đầu stdout đã làm sạch (≤ 80 ký tự in được), không đọc được thì null
  | { status: "config_problem"; code: CliConfigProblemCode; field?: CliConfigField }
  | { status: "not_runnable"; reason: "not_found" | "timeout" | "process_failed" };
interface EnvironmentReport { checkedAt: string; github: GitHubCheck; claudeCli: ClaudeCliCheck }

// contexts/operations/application/environment-checks.ts
class EnvironmentChecks {
  run(): Promise<EnvironmentReport>;   // lời gọi khi đang chạy → trả cùng promise (không spawn thêm)
  current(): { state: "never" | "checking" | "done"; last: EnvironmentReport | null };  // "checking" vẫn trả `last` của lần trước
}
```
- `GitHubGateway.checkAccess(): Promise<{ login: string }>` — ném `GitHubFailure`. Adapter thật: `runGhCli` với `operationName: "Viewer"`, query `viewer { login projectsV2(first: 1) { totalCount } }`, không biến; `timeoutMs` 20 000. Phản hồi một phần (có `login`, `projectsV2` null, `errors`) → ném `GitHubFailure(failureHint ?? "process_failed")`. `checkAccess` không ghi DB, không phát event.
- `probeClaudeCliVersion(config): Promise<{ ok: true; version: string | null } | { ok: false; reason: "not_found" | "timeout" | "process_failed" }>` (core-translate, `claude-cli-runner.ts`): `spawn(config.command, [...config.args, "--version"])`, `shell: false`, `windowsHide`, cwd tạm rỗng, env `{ ...process.env, ...config.env }`, stdin đóng ngay (rỗng), timeout 30s + kill, giới hạn stdout 64 KB. Lỗi spawn (`error` event) → `not_found`; quá giờ → `timeout`; exit ≠ 0 → `process_failed`. Không trả stderr.
- Thời gian `checkedAt` lấy từ `Clock`. Một mục ném lỗi bất ngờ → `github: { status: "fail", reason: "process_failed" }` / `claudeCli: { status: "not_runnable", reason: "process_failed" }`; `run()` không bao giờ reject.
- Dòng log (hàm `check-line.ts` có test), in sau mỗi lần `run()` ở nhánh thật:
  - `[check] gh=OK claude=OK`
  - `[check] gh=FAIL:not_authenticated claude=FAIL:config_missing`
  - `[check] gh=OK claude=FAIL:config_invalid:timeoutSeconds` (field nếu có) / `claude=FAIL:not_found`
  - Không có login, `GH_HOST`, đường dẫn, phiên bản.

### Vấn đề vận hành (huy hiệu)
```ts
// contexts/operations/domain/status-problems.ts (thuần)
type StatusProblem = "github" | "claude_cli" | "poll_failed" | "poll_overdue" | "engine_failed";
function statusProblems(input: {
  environment: { state: "never" | "checking" | "done"; last: EnvironmentReport | null };
  lastPoll: PollRecord | null; pollOverdue: boolean;
  lastEngineRun: EngineRunRecord | null;
}): StatusProblem[];   // thứ tự cố định, không trùng; điều kiện ở phản biện 15 và AC-24
```
Kiểu input khai báo lại trong Operations domain (không import domain Tracking/Translation); read model ánh xạ.

### Bản ghi poll và lần gọi Claude cuối
- `PollRecord { finishedAt: ISO; status: "BASELINE" | "OK" | "PARTIAL" | "FAIL"; reason?: string }`, `reason` chỉ khi FAIL, dạng như dòng `[poll]`: `github:<reason>` / `storage` / `internal`.
- `pollOverdue(lastFinishedAt: string | null, pollIntervalMin: number, now: string): boolean` — `false` khi `null` (chưa poll lần nào); `true` khi `now − lastFinishedAt > 3 × pollIntervalMin` phút (đúng bằng thì chưa trễ).
- `EngineRunRecord { at: ISO; outcome: "ok" | JobErrorCode }`.

### API
```jsonc
// GET /api/status   { tool: "translator", access: "read" }
{
  "environment": {
    "state": "never" | "checking" | "done",
    "checkedAt": "2026-12-01T03:00:00.000Z" | null,
    "ghHost": "ghes.example",
    "github": { "status": "ok", "login": "fake-user" } | { "status": "fail", "reason": "not_authenticated" } | null,
    "claudeCli": { "status": "ok", "version": "2.1.0" } | { "status": "config_problem", "code": "config_invalid", "field": "timeoutSeconds" }
               | { "status": "not_runnable", "reason": "not_found" } | null,
    "claudeCliConfigPath": "C:\\...\\claude-cli.local.json"
  },
  "poll": {
    "intervalMin": 5,
    "last": { "finishedAt": "…", "status": "OK" } | { "finishedAt": "…", "status": "FAIL", "reason": "github:network" } | null,
    "lastSuccessAt": "…" | null,
    "overdue": false
  },
  "queue": { "queued": 1, "running": 0, "failed": 2, "failedByReason": { "input_too_large": 1, "timeout": 1 } },
  "lastEngineRun": { "at": "…", "outcome": "ok" } | { "at": "…", "outcome": "timeout" } | null,
  "problems": ["github", "poll_failed"],
  "logFile": "C:\\Users\\…\\gh-issue-translator\\logs\\app.log" | null      // null ở fake (AC-30)
}
// GET /api/status/summary   { tool: "translator", access: "read" }   — sidebar, mỗi 3s
{ "problems": ["github", "poll_failed"] }
// POST /api/status/checks   { tool: "translator", access: "write" }, Content-Type: application/json, body {}
// 200 → khối "environment" như trên, state "done" (chờ lần kiểm xong; lời gọi chồng chờ cùng lần)
// 415 { "error": "unsupported_media_type" }
```
- Chế độ fake: `ghHost` = `ghes.example`, `claudeCliConfigPath` = `/fake/config/claude-cli.local.json`, `intervalMin` = 5.

### Harness
| Năng lực | Route | `Harness` | Dùng cho |
|---|---|---|---|
| Đặt kết quả cho **mọi** lần kiểm Claude CLI kế tiếp (tới khi đặt lại hoặc `/reset`); mặc định `{ status: "ok", version: "0.0.0-fake" }`. Body là một `ClaudeCliCheck`; sai dạng → 400 | `POST /__test__/claude-cli/probe` | `setClaudeCliProbe(result)` | AC-3, AC-5, AC-6, AC-7, AC-14 |
| `FakeGitHub.checkAccess()` trả `{ login: "fake-user" }`, chịu `failNext` như các method khác | (có sẵn) `POST /__test__/github/failures` | `failGitHub(count, reason)` | AC-4, AC-7, AC-9, AC-14, AC-15 |
| `/reset` xoá thêm kết quả kiểm môi trường trong bộ nhớ (về `never`) và kết quả Claude CLI đã đặt | `POST /__test__/reset` | `reset()` | mọi AC |

Chế độ fake không tự kiểm khi khởi động: sau `reset` trạng thái là `never`, e2e bấm "Kiểm lại". Cập nhật bảng trong `docs/architecture/testing-harness.md`.

## Acceptance criteria
Dữ liệu chung: sau `reset`, đồng hồ fake `2026-12-01T03:00:00Z` (`setClock`), trình duyệt `Asia/Ho_Chi_Minh` + `page.clock.setFixedTime` cùng giờ (như 008). "Issue mới A" = `seedIssues([])` → `runPoll()` (BASELINE) → `seedIssues([A])` → `runPoll()` (OK, job `queued`). Copy trong AC là **tạm**, chốt ở GATE 2 (mục UI); `data-testid` là hợp đồng (tên đề xuất, designer có thể đổi trước GATE 2). Đánh số lại sau GATE 1 (2026-12-02): bỏ AC tổng quan cũ, thêm huy hiệu sidebar (AC-14, AC-15, AC-24), log file thành AC-25…AC-31.

### e2e

```gherkin
Scenario: AC-1 Mở trang tình trạng từ sidebar
  Given app vừa reset
  When tôi mở "/" và bấm mục "Tình trạng" trong điều hướng (testid "nav-status")
  Then URL là "/status"
  And trang có một heading cấp 1 "Tình trạng"
  And mục "Tình trạng" có aria-current="page", mục "Inbox" không có
  And mở thẳng "/status" bằng URL cũng ra trang này

Scenario: AC-2 Trạng thái ban đầu: chưa kiểm, chưa poll, hàng đợi trống
  Given app vừa reset (chưa kiểm môi trường, chưa chạy chu kỳ poll nào)
  When tôi mở "/status"
  Then khối GitHub ("status-github") và khối Claude CLI ("status-claude") đều ghi "Chưa kiểm" (data-state="unknown")
  And khối Poll ("status-poll") ghi "Chưa có chu kỳ poll nào"
  And khối Hàng đợi ("status-queue") hiện 0 job lỗi, 0 đang chờ, 0 đang dịch
  And khối "Lần gọi Claude cuối" ("status-engine-last") ghi "Chưa gọi lần nào"
  And có nút "Kiểm lại" ("status-recheck")
  And không có "status-log-file" (chế độ fake không ghi log file, AC-30)
  And sidebar không có huy hiệu cảnh báo ("nav-status-alert") — chưa kiểm không phải vấn đề

Scenario: AC-3 Kiểm môi trường thành công
  Given app vừa reset, kết quả Claude CLI mặc định (ok, version "0.0.0-fake")
  When tôi mở "/status" và bấm "Kiểm lại"
  Then khối GitHub ghi "Đã đăng nhập" (data-state="ok"), hiện login "fake-user" và host "ghes.example"
  And khối Claude CLI ghi "Chạy được" (data-state="ok"), hiện phiên bản "0.0.0-fake"
  And mỗi khối hiện giờ kiểm là 10:00 (giờ fake theo Asia/Ho_Chi_Minh)
  And không khối nào có role="alert"

Scenario Outline: AC-4 gh lỗi: hiện mã lỗi và lệnh gợi ý
  Given app vừa reset và `failGitHub(1, "<reason>")`
  When tôi mở "/status" và bấm "Kiểm lại"
  Then khối GitHub ở trạng thái lỗi (data-state="fail") với câu "<câu>"
  And phần gợi ý ("status-github-hint") chứa "<gợi ý>"
  And khối Claude CLI vẫn "Chạy được" (một mục lỗi không ảnh hưởng mục kia)

  Examples:
    | reason            | câu                               | gợi ý                                                   |
    | not_authenticated | gh chưa đăng nhập vào GH_HOST      | gh auth login --hostname ghes.example                   |
    | scope_missing     | Token thiếu quyền read:project     | gh auth refresh -s read:project --hostname ghes.example |
    | gh_not_found      | Không tìm thấy lệnh gh             | (câu hướng dẫn cài GitHub CLI, chốt ở GATE 2)           |
    | network           | Không kết nối được GH_HOST         | (câu kiểm mạng/proxy, chốt ở GATE 2)                    |

Scenario: AC-5 Claude CLI chưa cấu hình hoặc cấu hình sai
  Given app vừa reset và `setClaudeCliProbe({ status: "config_problem", code: "config_missing" })`
  When tôi mở "/status" và bấm "Kiểm lại"
  Then khối Claude CLI ở trạng thái lỗi (data-state="fail") với câu "Chưa có file cấu hình Claude CLI"
  And hiện đường dẫn file đang dùng "/fake/config/claude-cli.local.json"
  When đặt `{ status: "config_problem", code: "config_invalid", field: "timeoutSeconds" }` và bấm "Kiểm lại"
  Then khối Claude CLI nêu trường sai "timeoutSeconds"
  When đặt `{ status: "config_problem", code: "forbidden_flag", field: "args" }` và bấm "Kiểm lại"
  Then khối Claude CLI nêu "args" chứa cờ không được phép

Scenario: AC-6 Claude CLI có cấu hình nhưng không chạy được
  Given app vừa reset và `setClaudeCliProbe({ status: "not_runnable", reason: "not_found" })`
  When tôi mở "/status" và bấm "Kiểm lại"
  Then khối Claude CLI ở trạng thái lỗi với câu "Không chạy được lệnh trong cấu hình" và đường dẫn file cấu hình
  When đặt `{ status: "not_runnable", reason: "timeout" }` và bấm "Kiểm lại"
  Then khối Claude CLI ghi quá thời gian (câu chốt ở GATE 2)

Scenario: AC-7 Kiểm lại sau khi sửa thay kết quả cũ
  Given app vừa reset, `failGitHub(1, "not_authenticated")`, `setClaudeCliProbe({ status: "config_problem", code: "config_missing" })`
  And tôi đã bấm "Kiểm lại" và thấy hai khối lỗi
  When đặt `setClaudeCliProbe({ status: "ok", version: "2.1.0" })`, đặt đồng hồ fake (server + trình duyệt) sang 03:05Z và bấm "Kiểm lại"
  Then khối GitHub "Đã đăng nhập", khối Claude CLI "Chạy được" phiên bản "2.1.0"
  And giờ kiểm là 10:05

Scenario: AC-8 Lần poll cuối thành công
  Given app vừa reset, `seedIssues([])`, `runPoll()` lúc 03:00Z (BASELINE)
  When tôi mở "/status"
  Then khối Poll ghi chu kỳ cuối lúc 10:00 với nhãn "Lấy mốc" (data-state="ok")
  And ghi chu kỳ 5 phút
  When đặt đồng hồ fake 03:05Z, `runPoll()` (OK) và chờ trang tự làm mới (không tải lại)
  Then khối Poll ghi chu kỳ cuối lúc 10:05 với nhãn "Thành công"

Scenario: AC-9 Chu kỳ poll lỗi
  Given app vừa reset, `runPoll()` thành công lúc 03:00Z
  And đồng hồ fake 03:05Z, `failGitHub(1, "network")`, `runPoll()` (FAIL)
  When tôi mở "/status"
  Then khối Poll ở trạng thái lỗi (data-state="fail"), hiện mã "github:network"
  And hiện "Lần thành công cuối" lúc 10:00

Scenario: AC-10 Poll đang trễ
  Given app vừa reset, `runPoll()` thành công lúc 03:00Z
  When đặt đồng hồ fake 03:15Z và mở "/status"
  Then khối Poll chưa trễ (data-state="ok", không có cảnh báo trễ)
  When đặt đồng hồ fake 03:16Z và trang tự làm mới
  Then khối Poll có cảnh báo "Poll đang trễ" (data-state="overdue")

Scenario: AC-11 Số job lỗi, đang chờ, theo mã lỗi
  Given app vừa reset, issue mới A và issue mới B có job queued
  And `failTranslations(1, "input_too_large")` rồi `runTranslation()` → một job failed (input_too_large), một job xong
  And issue mới C vào hàng đợi (`seedIssues` thêm C, `runPoll()`), chưa dịch
  When tôi mở "/status"
  Then khối Hàng đợi hiện 1 job lỗi, 1 đang chờ, 0 đang dịch
  And có dòng theo mã: "input_too_large" 1 (nhãn tiếng Việt chốt ở GATE 2)

Scenario: AC-12 Lần gọi Claude cuối
  Given app vừa reset, issue mới A có job queued
  And `failTranslations(1, "timeout")` rồi `runTranslation()` lúc 03:00Z (job thử lại, chưa lỗi hẳn)
  When tôi mở "/status"
  Then khối "Lần gọi Claude cuối" ở trạng thái lỗi (data-state="fail"), mã "timeout", lúc 10:00
  And khối Hàng đợi hiện 0 job lỗi
  When đặt đồng hồ fake qua giờ thử lại của job, `runTranslation()` (thành công) và trang tự làm mới
  Then khối "Lần gọi Claude cuối" ghi "Thành công" với giờ mới (data-state="ok")

Scenario: AC-13 Lỗi tải trang và lỗi gửi "Kiểm lại"
  Given app vừa reset
  When GET "/api/status" bị chặn (page.route abort) và tôi mở "/status"
  Then thấy hộp lỗi ("status-load-error") có nút "Thử lại"; bỏ chặn rồi bấm "Thử lại" thì trang hiện dữ liệu
  When POST "/api/status/checks" bị chặn và tôi bấm "Kiểm lại"
  Then thấy thông báo lỗi gửi ("status-recheck-error"), các khối giữ nội dung cũ, nút "Kiểm lại" bấm lại được

Scenario: AC-14 Huy hiệu cảnh báo trên sidebar hiện khi có vấn đề, mất khi hết
  Given app vừa reset, đang ở "/" (Inbox)
  Then mục "Tình trạng" không có huy hiệu ("nav-status-alert" không tồn tại)
  When `failGitHub(1, "network")` rồi `runPoll()` (FAIL), không tải lại trang
  Then trong vòng một chu kỳ làm mới, mục "Tình trạng" có huy hiệu "nav-status-alert" hiện số "1"
  And link "Tình trạng" có mô tả truy cập (accessible description) "1 vấn đề cần xem"
  And tên truy cập của link vẫn đúng "Tình trạng" (exact), link "Inbox" vẫn đúng "Inbox" (exact)
  When `setClaudeCliProbe({ status: "config_problem", code: "config_missing" })`, mở "/status", bấm "Kiểm lại"
  Then huy hiệu hiện số "2"
  When `setClaudeCliProbe({ status: "ok", version: "2.1.0" })`, bấm "Kiểm lại", rồi `runPoll()` thành công
  Then huy hiệu biến mất và link "Tình trạng" không còn mô tả "vấn đề"

Scenario: AC-15 Huy hiệu hiện trên mọi trang, không tính thứ không phải vấn đề
  Given app vừa reset, issue mới A đã dịch, `failGitHub(1, "not_authenticated")`, `runPoll()` (FAIL)
  Then huy hiệu "nav-status-alert" hiện ở "/", ở "/issues/<A>", ở "/status" và ở trang không tồn tại "/khong-co/trang-nay"
  And ở cửa sổ hẹp (720px, như 008 AC-32) huy hiệu vẫn nhìn thấy và có số
  Given app vừa reset, issue mới A, `failTranslations(1, "input_too_large")`, `runTranslation()` (1 job lỗi hẳn), `runPoll()` thành công
  Then không có huy hiệu (job lỗi và lỗi `input_too_large` không tính, AC-24)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-15 | e2e | `e2e/specs/009-status-page.spec.ts` |

Lưu ý cho e2e-writer: 008 AC-31/AC-32 tìm link "Inbox" `exact: true` và `nav-inbox`, không đếm số mục nav; huy hiệu chỉ gắn vào mục "Tình trạng" và không đổi tên truy cập của link (mô tả qua `aria-describedby`), nên không phải re-lock 008. Các e2e đã khoá có `failTranslations("timeout")` hoặc poll FAIL sẽ làm huy hiệu hiện trong lúc chạy, nhưng không test nào kiểm mục "Tình trạng".

### unit (logic không có UI hoặc không e2e được)

```gherkin
Scenario: AC-16 pollOverdue
  Then null → false; đúng bằng 3 × interval → false; hơn 1 ms → true; interval 1 và 60 đều đúng công thức

Scenario: AC-17 Ghi bản ghi poll
  Given bọc ghi quanh PollCycle
  Then mỗi kết quả BASELINE/OK/PARTIAL ghi `tracking.lastPoll` và `tracking.lastPollSuccessAt` bằng giờ Clock lúc xong
  And FAIL ghi `tracking.lastPoll` với reason như dòng `[poll]`, không đổi `lastPollSuccessAt`
  And chu kỳ ném lỗi được ghi FAIL `internal` rồi lỗi vẫn tới PollScheduler như cũ (dòng `[poll] FAIL internal` không đổi)
  And ghi setting ném lỗi thì nuốt, chu kỳ trả kết quả như cũ
  And đọc lại sau khi mở lại DB (file) thấy bản ghi cũ

Scenario: AC-18 EnvironmentChecks
  Then hai mục chạy song song; `current()` là never → checking (giữ `last` cũ) → done
  And gọi `run()` lần hai khi đang chạy: cùng promise, mỗi probe chỉ chạy một lần
  And một probe ném lỗi bất ngờ → mục đó `process_failed`, mục kia giữ kết quả, `run()` không reject
  And `checkedAt` lấy từ Clock lúc xong

Scenario: AC-19 checkAccess (GhCliGateway + fake-gh mức process, contract test chung với FakeGitHub)
  Then `operationName` "Viewer", query qua stdin, không owner/biến nào ở argv; trả `{ login }`
  And mode auth → not_authenticated; scope (phản hồi một phần INSUFFICIENT_SCOPES, `projectsV2` null) → scope_missing;
      unsupported (`projectsV2` không tồn tại trên viewer) → projects_v2_unsupported; network; hang → timeout; garbage → bad_output; lệnh không tồn tại → gh_not_found

Scenario: AC-20 probeClaudeCliVersion (fake-claude-cli mức process)
  Then argv = args của cấu hình + "--version" (không có "-p", không có cờ cố định của dịch), shell false, cwd là thư mục tạm rỗng đã xoá sau đó, stdin rỗng
  And exit 0 → ok + dòng đầu stdout làm sạch (≤ 80 ký tự); stdout rỗng → ok, version null
  And command không tồn tại → not_found; hang → timeout (kill); exit ≠ 0 → process_failed; không trả stderr
  And ClaudeCliConfigProbe: lỗi cấu hình (5 mã) trả `config_problem` và không spawn

Scenario: AC-21 Lần gọi Claude cuối và đếm job lỗi
  Then TranslationWorker ghi `translation.lastEngineRun` sau job OK có gọi engine, RETRY, FAIL, WAIT not_configured (outcome = mã)
  And không ghi khi job trúng cache hết (engine=skipped) hoặc SKIP (closed/missing)
  And `failedCountsByReason()` chỉ đếm job failed, nhóm theo lastError

Scenario: AC-22 Nhánh thật: kiểm khi khởi động và dòng [check]
  Given lifecycle với deps giả
  Then onListening gọi environmentChecks.run() đúng một lần sau scheduler.start(), không chờ kết quả
  And kết quả in một dòng `[check] …` theo format; lỗi không làm thoát app
  And formatCheckLine không chứa login, host, đường dẫn, phiên bản (test với giá trị nhạy cảm giả)
  And khi recover lỗi (teardown) thì không kiểm

Scenario: AC-23 API
  Then `GET /api/status` và `GET /api/status/summary` không kích hoạt kiểm (probe không được gọi), trả đúng hình dạng hợp đồng trong cả fake và nhánh thật
  And `POST /api/status/checks` thiếu Content-Type JSON → 415, probe không chạy
  And bảng route trong `api-route.test.ts` có ba route mới với `{ tool: "translator", access }` đúng
  And DTO không chứa stderr hay giá trị `env` của cấu hình Claude CLI
  And `problems` của `GET /api/status` bằng `problems` của `GET /api/status/summary` với cùng dữ liệu

Scenario: AC-24 statusProblems (hàm thuần, Operations domain)
  Then `github` khi kết quả kiểm gh cuối là fail; `claude_cli` khi kết quả kiểm Claude cuối không ok
  And `poll_failed` khi chu kỳ cuối FAIL; `poll_overdue` khi trễ và chu kỳ cuối không FAIL (cả hai cùng đúng thì chỉ trả `poll_failed`)
  And `engine_failed` khi lần gọi Claude cuối có outcome ≠ ok và ≠ input_too_large
  And chưa kiểm (`never`), đang kiểm lần đầu, chưa poll, chưa gọi Claude lần nào, chu kỳ PARTIAL, job failed > 0 → không phải vấn đề
  And thứ tự cố định github, claude_cli, poll_failed | poll_overdue, engine_failed; không trùng
  And web: `nav-badge` (hàm thuần) — 0 vấn đề hoặc lỗi tải summary → không huy hiệu; n > 0 → số n + câu "n vấn đề cần xem"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-16 | unit | `apps/app/src/contexts/tracking/domain/poll-overdue.test.ts` |
| AC-17 | unit | `apps/app/src/contexts/tracking/application/poll-recorder.test.ts`, `.../infrastructure/setting-poll-record-store.test.ts` |
| AC-18 | unit | `apps/app/src/contexts/operations/application/environment-checks.test.ts` |
| AC-19 | unit (adapter + contract) | `gh-cli-gateway.test.ts`, `shared/ports/testing/github-gateway.contract.ts` |
| AC-20 | unit (adapter) | `packages/core-translate/src/infrastructure/claude-cli/claude-cli-runner.test.ts`, `contexts/operations/infrastructure/claude-cli-config-probe.test.ts` |
| AC-21 | unit | `translation-worker.test.ts`, `sqlite-translation-job-repository.test.ts` |
| AC-22 | unit | `lifecycle.test.ts`, `contexts/operations/application/check-line.test.ts` |
| AC-23 | unit | `server/app.test.ts`, `server/api-route.test.ts` |
| AC-24 | unit | `contexts/operations/domain/status-problems.test.ts`, `web/src/tools/translator/features/status/nav-badge.test.ts` |

### Ghi log ra file

```gherkin
Scenario: AC-25 Dòng trạng thái được ghi vào file
  Given nhánh thật đã qua startup (biết dataDir, đã giữ khoá instance)
  When app in bất kỳ dòng nào qua `log` (stdout) hoặc dòng lỗi (stderr) — [poll], [queue], [translate], [toast], [open-issue], [check], [startup], "listening on …"
  Then `<dataDir>/logs/app.log` có thêm đúng dòng đó, tiền tố giờ ISO UTC từ Clock và một khoảng trắng: "2026-12-01T03:00:00.000Z [poll] OK …"
  And stdout/stderr giữ nguyên như trước (không thêm tiền tố)
  And thư mục `logs` được tạo nếu chưa có; file mã hoá UTF-8, xuống dòng "\n"

Scenario: AC-26 Xoay vòng theo kích thước (1 MiB × 5 file, cố định trong code)
  Given `app.log` đã ≥ 1 MiB
  When ghi dòng kế tiếp
  Then app.3.log → app.4.log (ghi đè), app.2 → app.3, app.1 → app.2, app.log → app.1.log, rồi dòng mới vào app.log mới
  And tổng tối đa 5 file (~5 MiB); không có cấu hình đổi ngưỡng (test tiêm ngưỡng nhỏ qua tham số hàm)

Scenario: AC-27 Ghi file lỗi không làm hỏng app
  Given không ghi được file (thư mục chỉ đọc, đĩa đầy) hoặc đổi tên khi xoay vòng bị EPERM/EBUSY
  Then app vẫn chạy và in stdout bình thường
  And stderr có đúng một dòng "[log] FAIL code=<errno>" cho tới khi ghi lại được (không lặp mỗi dòng)
  And xoay vòng lỗi thì tiếp tục ghi vào app.log hiện tại, thử xoay lại ở lần ghi sau

Scenario: AC-28 Chỉ nhánh thật của pnpm start ghi file
  Then APP_ADAPTERS=fake, test, và các lệnh CLI (github-check, translate-issue, toast-check, diagnose) không tạo file nào
  And dòng lỗi trước khi biết dataDir hoặc khi không lấy được khoá instance ([startup] FAIL already_running) chỉ ra stderr, instance thứ hai không đụng vào file log của instance đang chạy

Scenario: AC-29 Không có nội dung issue trong file
  Then file chỉ chứa các dòng app đã in (vốn không có nội dung issue, bản dịch, stderr của gh/claude); không ghi thêm stack trace hay object lỗi

Scenario: AC-30 Trang tình trạng hiện đường dẫn file log
  Then GET /api/status có "logFile": "<dataDir>/logs/app.log" ở nhánh thật, `null` ở fake
  And trang hiện đường dẫn khi khác null ("status-log-file"), ẩn khi null (e2e phần ẩn nằm trong AC-2)

Scenario: AC-31 Bảng kiểm Windows
  Then chạy `pnpm start` trên máy thật vài phút: file có dòng [poll]/[check] với giờ UTC; tắt bằng Ctrl+C rồi chạy lại: ghi nối tiếp; trang tình trạng hiện đúng đường dẫn
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-25 … AC-29 | unit (file thật trong thư mục tạm) | `apps/app/src/shared/infrastructure/logging/file-line-log.test.ts`, test lắp ráp `main`/`startup` |
| AC-30 | unit (API) + e2e (ẩn ở fake, trong AC-2) | `server/app.test.ts` |
| AC-31 | bảng kiểm tay | `docs/spikes/diagnose.md` |

## Cần kiểm chứng
1. **GHES: token thiếu `read:project` khi query `viewer { login projectsV2(first: 1) { totalCount } }`** trả gì: phản hồi một phần (`data.viewer.login` có, `projectsV2` null, `errors[].type = "INSUFFICIENT_SCOPES"`) hay lỗi toàn phần, exit code của `gh`. `classifyGhFailure` đã bắt `INSUFFICIENT_SCOPES|read:project|required scopes`. Cách kiểm: bảng kiểm Windows — `gh auth refresh --remove-scopes read:project --hostname $env:GH_HOST`, mở `/status`, "Kiểm lại" → mong `scope_missing`; `gh auth refresh -s read:project` rồi kiểm lại → OK. Nếu GHES không báo lỗi scope ở field này thì `checkAccess` chỉ kiểm đăng nhập, scope dựa vào dòng poll (ghi vào spec khi biết).
2. **`<command> <args của cấu hình> --version`** thoát 0, in phiên bản, không gọi mạng/model, kể cả khi `args` có `--model`, `--settings <file>`, hoặc `command` là `node` + `cli.js`. `pnpm diagnose` (Lần 2, `docs/spikes/claude-cli-windows.md`) đã chạy `--version` nhưng **bỏ** `--model`. Cách kiểm: bảng kiểm Windows với `config/claude-cli.local.json` thật; nếu `--model x --version` lỗi thì lọc `--model <giá trị>` như diagnose (AC-20 cập nhật).
3. **GHES không có Projects v2 trên `viewer`**: thông điệp lỗi chứa `projectsV2` (có chữ `s`), trong khi `classifyGhFailure` dò `/projectV2/i` (không khớp `projectsV2`). Implementer cần mở rộng mẫu và thêm mode `unsupported` cho `Viewer` trong `fake-gh.mjs`; GHES của user đã có Projects v2 (M0) nên ca này chỉ kiểm bằng fake.
4. **`--version` có ghi gì vào cwd hay hồ sơ người dùng** (cập nhật tự động của Claude Code?). Cách kiểm: chạy trên Windows, xem cwd tạm rỗng được xoá không (`claude tmp` của diagnose đã báo EPERM ở một lần; runner đã nuốt lỗi dọn dẹp).

## Tác động domain
- **Thuật ngữ mới** (→ `ubiquitous-language.md`, đã thêm, đánh dấu 009 draft): Trang tình trạng (`StatusPage`, `/status`), Kiểm môi trường (`EnvironmentChecks`, `EnvironmentReport`), Kiểm truy cập GitHub (`checkAccess`, `GitHubCheck`), Kiểm Claude CLI (`ClaudeCliProbe`, `ClaudeCliCheck`), Bản ghi poll (`PollRecord`), Poll trễ (`pollOverdue`), Lần gọi Claude cuối (`EngineRunRecord`), Vấn đề vận hành (`StatusProblem` / `statusProblems`) + Huy hiệu cảnh báo (`nav-status-alert`), context Vận hành (`Operations`), File log (`AppLogFile`).
- **Aggregate / invariant / event:** không aggregate mới, không event mới, không migration (dùng bảng `setting`). Invariant mới: `GET /api/status` và `/api/status/summary` không bao giờ spawn; chưa kiểm/chưa poll không phải vấn đề; kiểm môi trường tối đa một lần chạy cùng lúc; bản ghi poll không bao giờ làm chu kỳ lỗi.
- **Port mới hoặc đổi:** `GitHubGateway.checkAccess()` (đổi port dùng chung, contract test); `ClaudeCliProbe` (Operations); `PollRecordStore` (Tracking); `EngineRunRecordStore` (Translation phía app); `TranslationJobRepository.failedCountsByReason()`; core-translate xuất `probeClaudeCliVersion`. Web: `ToolNavItem.useBadge` (kiểu trong `shared/router`).
- **ADR:** ADR-0019 (Proposed) "Kiểm môi trường dùng chung: context Operations, hai mức kiểm Claude CLI không tốn quota, `gh` qua GraphQL `viewer`". Phần B không cần ADR (quyết định đảo ngược dễ), ghi vào ADR-0008 mục "dataDir chứa gì" khi implement.
- Doc cập nhật: `context-map.md` (Operations), `bounded-contexts/operations.md` (mới), `tracking.md` (bản ghi poll, `checkAccess`), `translation.md` (bản ghi lần gọi engine, đếm theo mã).

## UI (nếu có)
Chốt ở GATE 2 (2026-12-02). Canvas: https://claude.ai/artifact/7VU1NwVzvaRpoJcN71yKQZ (HTML tĩnh 14 artboard dùng `tokens.css` thật; A1 đủ ổn, A2 ban đầu, A3 nhiều lỗi + huy hiệu 3, A4 tối/trễ, A5 đang kiểm, A5b lỗi gửi, A6 đang tải, A7 lỗi tải, A8–A9 hẹp 720, B1–B4 biến thể khối). **Bỏ so với canvas (user):** câu giới thiệu đầu trang và hai tiêu đề nhóm "Môi trường"/"Hoạt động" — các khối đặt thẳng trong lưới.

### Bố cục
- **Sidebar:** mục "Tình trạng" dưới "Inbox", icon mới `IconActivity`. Huy hiệu ở mép phải mục: viên thuốc 20px, nền `--status-failed-bg`, chữ `--status-failed`, `IconWarn` 12px + số, `aria-hidden`; dưới 900px huy hiệu đứng ngay sau chữ "Tình trạng".
- **Topbar** (`PageLayout`): h1 "Tình trạng" (`TopbarTitle`); bên phải chữ "Đang kiểm…" (`role="status"`, rỗng thì ẩn) + nút secondary "Kiểm lại". Ẩn nút khi đang tải và khi lỗi tải.
- **Thân:** Notice lỗi gửi (nếu có) → nhãn lỗi làm mới nền (nếu có) → lưới 2 cột GitHub | Claude CLI → lưới 2 cột Poll board | Hàng đợi dịch (khối "Lần gọi Claude cuối" ở cuối khối Hàng đợi, ngăn bằng `--border-subtle`) → dòng "File log". Lưới tối đa 1040px, gap `--space-4`; dưới 900px một cột.
- **Khối:** `section` + `aria-labelledby`, h3 `.t-body-strong`, viền `--border`, `--radius-lg`, padding `--space-4`; `StatusBadge` ở đầu khối; dữ liệu là `dl` (nhãn `--ink-muted`, giá trị `--ink`, `.t-meta`). Hộp lỗi `--status-failed-bg` + `--radius-md`, câu lỗi `--status-failed` `.t-body-strong`, gợi ý `--ink`, lệnh trong `pre` trên `--code-surface`, `user-select: all`. Hộp trễ: token mới `--status-warning(-bg)`.
- **Hàng đợi:** 3 ô số trên `--surface-1` (`.t-title-page`; số job lỗi > 0 màu `--status-failed`), dưới là danh sách "Job lỗi theo nguyên nhân".
- **Loading:** skeleton 4 khối + "Đang tải tình trạng…".
- Giờ render `<time dateTime=ISO>` qua `formatTime`. `dt`/`dd` ghép textContent không khoảng trắng → e2e assert qua testid con.

### Token và primitive (user chốt)
- Thêm alias `--status-warning` / `--status-warning-bg` vào `tokens.json` (cùng giá trị nhóm translating ở cả sáng/tối), chạy `pnpm tokens`, ghi vào `docs/architecture/design-tokens.md`; cần đồng bộ lại Design System artifact.
- `StatusBadge` thêm tone `ok` và `warning`. Thêm `.sr-only` (toàn cục trong `base.css` hoặc cục bộ `Sidebar.module.css`). Icon mới `IconActivity`.

### Copy chung
| Chỗ | Copy |
|---|---|
| Mục sidebar / h1 | Tình trạng |
| Mô tả huy hiệu (ẩn) | {n} vấn đề cần xem |
| Nút / khi đang kiểm | Kiểm lại / Đang kiểm… |
| Tiêu đề khối | GitHub · Claude CLI · Poll board · Hàng đợi dịch · Lần gọi Claude cuối |
| Đang tải | Đang tải tình trạng… |
| Lỗi tải | "Không tải được tình trạng" / "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." / nút "Thử lại" |
| Lỗi gửi kiểm lại | "Không gửi được yêu cầu kiểm lại" / "App không phản hồi. Kết quả bên dưới là của lần kiểm trước; kiểm tra app còn đang chạy rồi bấm “Kiểm lại”." |
| Lỗi làm mới nền | Không cập nhật được, đang thử lại… |
| File log | File log: `{path}` |
| Nhãn dữ liệu | Tài khoản · Máy chủ (`GH_HOST`) · Kiểm lúc · Phiên bản · File cấu hình · Chu kỳ cuối · Lần thành công cuối · Chu kỳ ("5 phút") · Kết quả chu kỳ cuối |
| Huy hiệu khối | Chưa kiểm · Đang kiểm… · Đã đăng nhập · Chạy được · Lỗi · Chưa poll · Lấy mốc · Thành công · Một phần · Poll đang trễ |

### Khối GitHub
Chưa kiểm: "Bấm “Kiểm lại” để kiểm `gh` trên máy này." Lỗi: câu lỗi + gợi ý (`status-github-hint`); "câu chạy lệnh" = "Chạy lệnh này trong terminal rồi bấm “Kiểm lại”:".
| Mã | Câu lỗi | Gợi ý |
|---|---|---|
| not_authenticated | `gh` chưa đăng nhập vào `GH_HOST` | câu chạy lệnh + `gh auth login --hostname {host}` |
| scope_missing | Token thiếu quyền `read:project` | câu chạy lệnh + `gh auth refresh -s read:project --hostname {host}` |
| gh_not_found | Không tìm thấy lệnh `gh` | "Cài GitHub CLI (cli.github.com), đăng nhập bằng lệnh dưới, rồi khởi động lại app: app chỉ đọc PATH lúc khởi động." + `gh auth login --hostname {host}` |
| network | Không kết nối được `GH_HOST` | "Kiểm tra mạng, VPN hoặc proxy tới `{host}` rồi bấm “Kiểm lại”." |
| timeout | `gh` phản hồi quá lâu | "Máy chủ GitHub có thể đang chậm. Thử lại sau ít phút; nếu vẫn vậy, kiểm tra mạng hoặc VPN." |
| projects_v2_unsupported | Máy chủ GitHub không hỗ trợ Projects v2 | "App cần GitHub Enterprise Server có Projects v2. Hỏi quản trị viên GHES về phiên bản máy chủ." |
| project_not_found | Không tìm thấy project trên `GH_HOST` | "Kiểm tra owner và số project trong cấu hình của app, và tài khoản `gh` có quyền xem project." |
| process_failed | Lệnh `gh` bị lỗi | "Bấm “Kiểm lại”; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra." |
| bad_output | Không đọc được kết quả từ `gh` | như process_failed |

### Khối Claude CLI
Chưa kiểm: "Bấm “Kiểm lại” để kiểm file cấu hình và chạy thử `--version` (không gọi model, không tốn lượt dùng)." Chạy được: "Chỉ kiểm cấu hình và `--version`. Claude hết đăng nhập sẽ hiện ở “Lần gọi Claude cuối”."; `version` null → Phiên bản "không đọc được". Đang kiểm lần đầu: huy hiệu "Đang kiểm…", `data-state="unknown"`. Mọi gợi ý cấu hình kết thúc "Sửa xong bấm “Kiểm lại”."
| Mã | Câu lỗi | Gợi ý |
|---|---|---|
| config_missing | Chưa có file cấu hình Claude CLI | "Chép `config/claude-cli.example.json` thành file ở đường dẫn bên dưới, sửa `command` cho đúng máy, rồi bấm “Kiểm lại”." |
| config_not_json | File cấu hình Claude CLI không phải JSON hợp lệ | "Mở file ở đường dẫn bên dưới và sửa lỗi cú pháp JSON (dấu phẩy thừa, thiếu ngoặc kép…). Sửa xong bấm “Kiểm lại”." |
| config_invalid + field | File cấu hình Claude CLI sai ở trường `{field}` | quy tắc field + " Sửa xong bấm “Kiểm lại”." |
| config_invalid (không field) | File cấu hình Claude CLI sai định dạng | "File phải là một object JSON. Sửa xong bấm “Kiểm lại”." |
| forbidden_flag | `args` chứa cờ không được phép | "App tự đặt các cờ khi dịch và chặn cờ cho model dùng tool. Xoá các cờ như `-p`, `--tools`, `--output-format`, `--dangerously-skip-permissions` khỏi `args`. Sửa xong bấm “Kiểm lại”." |
| command_cmd_bat | `command` không được là file .cmd hoặc .bat | "App không chạy qua shell. Trỏ `command` tới `claude.exe`, hoặc tới `node` và đặt đường dẫn `cli.js` của Claude Code ở đầu `args`. Sửa xong bấm “Kiểm lại”." |
| not_found | Không chạy được lệnh trong cấu hình | "Không tìm thấy chương trình ở `command`. Kiểm tra đường dẫn trong file cấu hình. Sửa xong bấm “Kiểm lại”." |
| timeout | Lệnh trong cấu hình chạy quá thời gian (30 giây) | "Mở terminal, chạy `command` + `args` trong file cấu hình kèm `--version` để xem lệnh có bị treo hay chờ nhập gì không." |
| process_failed | Lệnh trong cấu hình thoát với lỗi | "Mở terminal, chạy `command` + `args` trong file cấu hình kèm `--version` để xem thông báo lỗi." |

Quy tắc field: `command` "phải là chuỗi không rỗng." · `args` "phải là mảng chuỗi (tối đa 50 phần tử)." · `timeoutSeconds` "phải là số nguyên từ 10 đến 1800." · `concurrency` "phải là số nguyên từ 1 đến 4." · `maxInputChars` "phải là số nguyên từ 100 đến 200000." · `env` "phải là object: tên biến (chữ, số, _) → chuỗi."

### Khối Poll board
- Chưa có chu kỳ: "Chưa có chu kỳ poll nào". BASELINE: "Lần đầu chỉ ghi mốc thời gian, không báo issue cũ." PARTIAL: "Một số issue chưa lấy được chi tiết; chu kỳ sau sẽ thử lại."
- FAIL: "Chu kỳ cuối lỗi: " + câu theo mã (`github:<r>` dùng câu lỗi GitHub; `storage` → "Lỗi ghi cơ sở dữ liệu của app"; `internal` → "Lỗi nội bộ của app"). Dòng mã: "Mã lỗi `{reason}`. App tự thử lại ở chu kỳ sau" + (mã github) "; xem gợi ý ở khối GitHub và bấm “Kiểm lại”" + ".". Lần thành công cuối chưa có → "chưa có".
- Trễ: tiêu đề "Không có chu kỳ mới trong hơn {3×interval} phút"; thân "Gấp 3 lần chu kỳ {interval} phút. App có thể bị treo, hoặc máy vừa thức dậy sau khi ngủ. Nếu không tự hết, khởi động lại app."
- Vừa FAIL vừa trễ → hiện theo FAIL (`data-state="fail"`).

### Khối Hàng đợi dịch
Ô số: "{n} job lỗi" / "{n} đang chờ" / "{n} đang dịch". Danh sách "Job lỗi theo nguyên nhân", cuối danh sách: "Mở từng issue và bấm “Dịch lại” để thử lại." Mỗi hàng = nhãn + `mã` + số + gợi ý:
| Mã | Nhãn | Gợi ý |
|---|---|---|
| not_configured | Claude CLI chưa được cấu hình | Xem khối Claude CLI. |
| input_too_large | Nội dung quá dài | Tăng `maxInputChars` trong file cấu hình Claude CLI nếu cần dịch issue dài. |
| timeout | Quá thời gian | Tăng `timeoutSeconds` trong file cấu hình Claude CLI nếu lặp lại. |
| process_failed | Claude CLI lỗi | Chạy thử `claude` trong terminal: có thể cần đăng nhập lại. |
| bad_output | Kết quả dịch không hợp lệ | Thường tự hết khi dịch lại. |
| internal | Lỗi nội bộ | Xem file log của app. |

### Khối Lần gọi Claude cuối
Chưa gọi: "Chưa gọi lần nào". Thành công: huy hiệu "Thành công", "Lúc {giờ}". Lỗi: "{nhãn} · mã `{outcome}` · lúc {giờ}", dòng dưới "Job tự thử lại theo lịch. {gợi ý}". `input_too_large`: `data-state="ok"`, huy hiệu trung tính "Nội dung quá dài", "Lúc {giờ} · mã `input_too_large`. Lỗi của một issue, Claude CLI vẫn chạy bình thường." (user chốt).

### data-testid
- Theo spec: `nav-status`; `nav-status-alert` (span `aria-hidden`, nội dung = số; link `aria-describedby="nav-status-alert-desc"` → span `.sr-only` "{n} vấn đề cần xem"); `status-github` / `status-claude` (`data-state` = `unknown|ok|fail`), `status-poll` (thêm `overdue`); `status-github-hint`, `status-claude-hint`; `status-queue` (không `data-state`); `status-engine-last` (`role="group"`, `data-state`); `status-recheck` (đang kiểm: `disabled` + `aria-busy="true"`, tên luôn "Kiểm lại"); `status-recheck-error`, `status-load-error` (Notice `role="alert"`); `status-log-file` (không render khi `logFile` null).
- Mới: `status-loading` (`aria-busy`), `status-refresh-error` (`role="status"`), `status-page` (trên `main`, tuỳ chọn); `status-github-message` (`data-reason`), `status-github-login`, `status-github-host`, `status-github-checked-at`; `status-claude-message` (`data-code`), `status-claude-version`, `status-claude-config-path`, `status-claude-checked-at`; `status-poll-empty`, `status-poll-result` (`data-result` = BASELINE/OK/PARTIAL/FAIL), `status-poll-reason`, `status-poll-last-at`, `status-poll-last-success`, `status-poll-interval`, `status-poll-overdue`; `status-queue-failed`, `status-queue-queued`, `status-queue-running`, `status-queue-reason` (`data-reason`, mỗi mã một hàng); `status-engine-outcome`.

## Câu hỏi mở
Đã chốt ở GATE 1 (2026-12-02): Câu 1 giữ log trong 009; Câu 2 cỡ M giữ đủ; Câu 3 cấu hình + `--version`, "Thử dịch mẫu" để 013/021; Câu 4 đếm theo mã; Câu 5 giữ "Lần gọi Claude cuối"; Câu 6 chỉ kiểm khi khởi động + nút; Câu 7 trễ = 3 × `pollIntervalMin`; Câu 8 toast khi hỏng → 021; Câu 9 **thêm huy hiệu sidebar**; Câu 10 đếm toast lỗi → 021; Câu 11 1 MiB × 5 file cố định; Câu 12 ISO UTC. Thêm: bỏ dòng tổng quan trên trang.

- [x] **Câu 13 — "Job lỗi > 0" có làm sáng huy hiệu không?** → **User chốt: không tính** (2026-12-02). Khuyến nghị: **không** (phản biện 15): lỗi theo từng issue, nhiều khi là `input_too_large`, tồn tại tới khi người dùng Dịch lại ở từng trang issue; chưa có 006b nên huy hiệu sẽ sáng gần như mãi → người dùng quen bỏ qua, mất tác dụng với lỗi thật (`gh`/Claude/poll). Số job lỗi vẫn hiện trên trang. Phương án: tính khi 006b có nút xử lý hàng loạt. Nếu user muốn tính ngay: thêm `jobs_failed` vào `statusProblems`, sửa AC-15 (ca thứ hai đảo kết quả) và AC-24.

## Kế hoạch implement
(Mỗi bước một commit, kiểm chứng bằng test của bước đó; thứ tự domain → application → infrastructure → HTTP → UI.)

**Phần A**
1. **Tracking domain + bản ghi poll:** `pollOverdue` (AC-16); kiểu `PollRecord`, port `PollRecordStore`, adapter trên `SettingStore` (`tracking.lastPoll` JSON, `tracking.lastPollSuccessAt`); `PollRecorder` bọc `PollCycle.run` (AC-17). Composition root: `PollScheduler.runCycle` và `harness.pollCycle` (route `/__test__/poll`) đi qua bọc này.
2. **Translation phía app:** port `EngineRunRecordStore` + adapter setting; `TranslationWorker` ghi sau mỗi outcome có gọi engine; `failedCountsByReason()` trong repository (AC-21).
3. **`GitHubGateway.checkAccess`:** port + JSDoc; `FakeGitHub` (login `fake-user`, `failNext`); `fake-gh.mjs` op `Viewer` + mode `auth`/`scope`/`unsupported`/…; contract test; `GhCliGateway` (timeout 20s, phản hồi một phần → `GitHubFailure`); mở rộng `classifyGhFailure` cho `projectsV2` (AC-19, Cần kiểm chứng #3).
4. **core-translate:** `probeClaudeCliVersion` trong `claude-cli-runner.ts`, xuất ở `index.ts`; `fake-claude-cli.mjs` trả phiên bản khi argv có `--version` (mode hang/fail vẫn áp dụng) (AC-20 phần runner).
5. **Context Operations:** `contexts/operations/domain/environment-report.ts`; `application/claude-cli-probe.port.ts`, `environment-checks.ts` (AC-18), `check-line.ts` (AC-22 phần format), `domain/status-problems.ts` (AC-24); `infrastructure/claude-cli-config-probe.ts` (AC-20 phần cấu hình); `test-harness/scripted-claude-cli-probe.ts`.
6. **Read model + lắp ráp:** `queries/status.ts` (`StatusQuery`); `composition-root.ts` lắp cả hai nhánh (`FAKE_POLL_INTERVAL_MIN = 5`, `claudeCliConfigPath`, `ghHost`), `Deps.environmentChecks`; `lifecycle.onListening` gọi `run()` + in `[check]` (AC-22); harness route `POST /__test__/claude-cli/probe`, `/reset` xoá trạng thái kiểm; `Harness.setClaudeCliProbe` trong `e2e/support/harness.ts` (do e2e-writer viết phía client nếu cần); bảng trong `testing-harness.md`.
7. **HTTP:** `GET /api/status`, `GET /api/status/summary`, `POST /api/status/checks` qua `createApiRouter`; cập nhật bảng `api-route.test.ts` (AC-23).
8. **Web — trang:** `tools/translator/features/status/` (`api.ts`, `use-status.ts` với `usePolledQuery`, `use-recheck.ts` mutation + `invalidateQueries` (key trang + key summary), `status-labels.ts` + test, `StatusPage.tsx` + component khối); route `/status` trong `routes.ts`; mục nav "Tình trạng" (`testId: "nav-status"`, `activeOn: ["/status"]`) trong `tool.ts`. E2E AC-1…AC-13 xanh.
8b. **Web — huy hiệu:** `ToolNavItem.useBadge?` (kiểu `NavBadge { count, description }` trong `shared/router/tool-definition.ts`); `Sidebar` render huy hiệu `aria-hidden` + text ẩn qua `aria-describedby`; `use-status-badge.ts` (`usePolledQuery` `GET /api/status/summary`) + `nav-badge.ts` thuần + test (AC-24 phần web), xuất qua `features/status/index.ts`, gắn trong `tool.ts`; `architecture.test.ts` vẫn xanh. E2E AC-14, AC-15 xanh; e2e 008/011/smoke vẫn xanh.
9. **Docs:** bảng kiểm Windows trong `docs/spikes/diagnose.md` (mục "Kiểm trang tình trạng": Cần kiểm chứng #1, #2, #4; `gh auth logout` → `[check] gh=FAIL:not_authenticated`); `CLAUDE.md` (trạng thái hiện tại, dòng `[check]`); `apps/app/src/CLAUDE.md` (thêm `[check]` vào danh sách tiền tố, `contexts/operations` vào bản đồ thư mục); ADR-0019 ghi nhận khi triển khai.

**Phần B — log file (sau Phần A, cùng PR)**
10. `shared/infrastructure/logging/file-line-log.ts`: `appendFileSync` từng dòng (mở/đóng mỗi lần, không giữ handle → không chặn đổi tên trên Windows), xoay vòng trước khi ghi khi `size ≥ 1 MiB`, báo lỗi một lần; test trên thư mục tạm, ngưỡng tiêm vào (AC-25…AC-27, AC-29).
11. `main.ts`: sau `startup()` ok, dựng `teeLog(console, fileLog)` và truyền vào `buildDeps(...{ log })`, `createLifecycle({ log })`, dòng `listening on` và lỗi listen; fake/CLI không đổi (AC-28). `StatusQuery` thêm `logFile`; web hiện `status-log-file` (AC-30). Bảng kiểm Windows (AC-31). Ghi `logs/` vào ADR-0008 (dataDir chứa gì).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Spec draft: Phần A 22 AC (14 e2e, 8 unit), Phần B 7 AC (log file, đề xuất tách 009b). Kiểm code: poll không lưu kết quả (cần `PollRecord` trên `setting`), port GitHub không có cách kiểm đăng nhập riêng (→ `checkAccess` GraphQL `viewer`), Claude CLI chỉ có `loadCliConfig` (→ thêm `probeClaudeCliVersion` trong runner, không gọi `claude -p`), `counts()` có sẵn; `diagnose` không dùng lại được (Node thuần trước install). Context mới Operations + ADR-0019 Proposed. Cập nhật `ubiquitous-language.md`, `context-map.md`, `bounded-contexts/{operations,tracking,translation}.md`. Đề xuất cỡ M. 12 câu hỏi mở, 4 mục cần kiểm chứng |
| GATE 1 — trả lời câu hỏi | 2026-12-02 | User: giữ log trong 009, cỡ M giữ đủ, kiểm Claude cấu hình + `--version`, kiểm khi khởi động + nút, trễ = 3 × interval, **bỏ AC tổng quan**, **thêm huy hiệu sidebar**, log 1 MiB × 5 / ISO UTC, toast khi hỏng + đếm toast lỗi → 021. Spec đánh số lại 31 AC (15 e2e, 9 unit, 7 log file); thêm `statusProblems` (Operations domain), `GET /api/status/summary`, `ToolNavItem.useBadge`, testid `nav-status-alert`; huy hiệu không đổi tên truy cập link (aria-describedby) → không re-lock 008. Còn Câu 13 (job lỗi có tính vào huy hiệu?). Spec vẫn draft |
| GATE 1 — duyệt | 2026-12-02 | User duyệt spec; Câu 13: job lỗi **không** làm sáng huy hiệu. Trạng thái approved |
| 2 Design | 2026-12-02 | Designer không có tool Artifact → canvas HTML tĩnh 14 artboard (tokens.css thật), orchestrator publish: https://claude.ai/artifact/7VU1NwVzvaRpoJcN71yKQZ (slug 34904d06-7f6b-4a74-a93e-297122f2481e; không gắn design system qua Design Artifact). Chờ GATE 2 |
| GATE 2 — duyệt | 2026-12-02 | User duyệt canvas. Giữ: câu hướng dẫn theo mã, nhãn lỗi làm mới nền, `IconActivity` + tone `ok`/`warning`; bỏ câu giới thiệu và tiêu đề nhóm; thêm token `--status-warning(-bg)`; `input_too_large` ở lần gọi Claude cuối = `data-state="ok"`. Mục UI cập nhật, AC không đổi hành vi |
| 3 Khoá hành vi | 2026-12-02 | 18 test e2e (AC-1…15), đỏ 18/18 vì thiếu tính năng (orchestrator tự chạy). User duyệt GATE 3, `pnpm e2e:lock` |
| 4 Implement | 2026-12-02 | 4 lượt implementer: backend nền (ae4b990..f29eed5), Operations + API (f74a58d..9352511), web + docs (bfbf2b6, 85d2307), log file (52cf420, 33efbf5). Lệch: `ControllableClock.INITIAL` → 2026-12-01T03:00Z (khớp "Dữ liệu chung"); lỗi listen in qua log (stdout) thay vì stderr |
| 5 Verify | 2026-12-02 | Orchestrator chạy `pnpm verify`: xanh — typecheck, 1167 unit, lock OK, 69/69 e2e |
| 6 Review | 2026-12-02 | Vòng 1: CHANGES_REQUESTED (must-fix xoay vòng log lặp FAIL, should-fix wireMain + `[check]` một chỗ, 6 nit) → sửa hết. Vòng 2: APPROVE, 2 nit → sửa (322ebba) |
| 7 PR | 2026-12-02 | Spec done, roadmap ✅, ADR-0019 Accepted (user đồng ý). GATE 4 duyệt tạo PR |
