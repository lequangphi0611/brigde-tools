# Hướng dẫn tool: translator (GH Issue Translator)

Điểm vào duy nhất cho người hoặc agent sửa tool translator. Đọc file này sau `CLAUDE.md` gốc; phần dùng chung (server, sqlite, shell web) đọc thêm `apps/app/src/CLAUDE.md` và `apps/app/web/CLAUDE.md`.

> Quy ước: file này mô tả **hiện trạng theo màn hình, context, thư mục, lệnh, ADR**. Cập nhật khi thêm hoặc đổi màn hình, context, lệnh, ADR; không ghi theo story, không ghi nhật ký. Danh sách story ở `docs/product/roadmap.md`.

## Nghiệp vụ

Process Node chạy nền trên Windows theo dõi GitHub Projects v2 (tiếng Nhật), dịch issue và comment sang tiếng Việt bằng `claude -p` chạy local, báo issue mới bằng toast Windows, và đọc bản dịch ở `localhost` (cột Việt | Nhật). Vision, phạm vi, câu hỏi mở: `docs/product/tools/translator/vision.md`. Lộ trình MVP và sổ story toàn app: `docs/product/roadmap.md`.

## Màn hình

Route khai báo ở `apps/app/web/src/tools/translator/routes.ts`; mỗi màn là một feature dưới `apps/app/web/src/tools/translator/features/<x>`. Backend: route `/api/*` khai báo `{ tool: "translator", access }` trong `apps/app/src/tools/translator/http/translator-api.ts`; read model trong `apps/app/src/tools/translator/queries/` (ADR-0013).

| Route | Feature web | Backend (read model / use case) | Context | ADR chính | Spec | E2E |
|---|---|---|---|---|---|---|
| `/` Inbox (project đang xem (048), hiện ở ô đầu sidebar, lọc Mở/Đóng, tìm `?q=`; mở issue bằng URL; panel issue) | `features/inbox`, `features/open-issue`, `features/issue-reader` (panel) | `queries/issue-list.ts`, `queries/issue-search.ts`; `LoadIssueOnDemand` (mở bằng URL và `load`) | Tracking | 0013, 0018, 0024, 0025, 0029 | `docs/features/010-inbox-filter-search/spec.md`, `docs/features/048-single-viewing-project/spec.md`, `docs/features/011-translate-now/spec.md`, `docs/features/027-issue-side-panel/spec.md`, `docs/features/031-translator-member-readonly/spec.md` | `e2e/specs/010-inbox-filter-search.spec.ts`, `e2e/specs/011-translate-now.spec.ts`, `e2e/specs/027-issue-side-panel.spec.ts`, `e2e/specs/048-single-viewing-project.spec.ts`, `e2e/specs/031-translator-member-readonly.spec.ts` |
| `/issues/:id` trang issue Việt \| Nhật, "Dịch ngay", "Theo dõi lại", đã đọc/chưa đọc | `features/issue-reader`, `features/unread` | `queries/issue-page.ts`, `queries/unread.ts` (`UnreadQuery`); `refreshIssue`, `MarkIssueRead`, `RelistenIssue` | Tracking, Translation | 0012, 0013, 0014, 0018, 0025 | `docs/features/008-issue-page/spec.md`, `docs/features/006b-read-state-and-queue/spec.md`, `docs/features/011-translate-now/spec.md`, `docs/features/024-markdown-line-breaks/spec.md`, `docs/features/026-vi-mode-wide-column/spec.md`, `docs/features/031-translator-member-readonly/spec.md` | `e2e/specs/008-issue-page.spec.ts`, `e2e/specs/006b-read-state.spec.ts`, `e2e/specs/011-translate-now.spec.ts`, `e2e/specs/024-markdown-line-breaks.spec.ts`, `e2e/specs/026-vi-mode-wide-column.spec.ts`, `e2e/specs/031-translator-member-readonly.spec.ts` |
| `/queue` hàng đợi dịch (huỷ, dừng, dịch lại, tạm dừng); **chỉ admin** (061) | `features/queue` | `queries/queue.ts` (`QueueQuery`); `TranslationWorker` | Translation | 0012, 0020 | `docs/features/006b-read-state-and-queue/spec.md`, `docs/features/006-translation-job-queue/spec.md` | `e2e/specs/006b-translation-queue.spec.ts` |
| `/status` tình trạng, **chỉ admin** (061) (`gh`, Claude CLI, poll, job lỗi, phiên bản, danh sách project, khối Cập nhật đẩy: số kết nối đẩy và request/giây 60 giây, 052; biết provider AI, 072: dòng "Cách gọi model" + link Cài đặt AI, khối "API (LiteLLM)" khi đang dùng API, "Lần gọi model cuối" ghi provider) | `features/status` | `queries/status.ts` (`StatusQuery`); `EnvironmentChecks` (port `AiProviderProbe`), `BuildInfo` | Operations | 0019, 0021, 0026 | `docs/features/009-status-page/spec.md`, `docs/features/072-provider-aware-diagnose/spec.md` | `e2e/specs/009-status-page.spec.ts`, `e2e/specs/072-provider-aware-diagnose.spec.ts` |
| `/backlog` mọi issue trên board của project đang xem (048), "Tải nội dung" | `features/backlog` | `queries/backlog.ts`; `LoadIssueOnDemand.load` | Tracking | 0021, 0022, 0024, 0029 | `docs/features/023-board-backlog/spec.md`, `docs/features/048-single-viewing-project/spec.md`, `docs/features/031-translator-member-readonly/spec.md` | `e2e/specs/023-board-backlog.spec.ts`, `e2e/specs/048-single-viewing-project.spec.ts`, `e2e/specs/031-translator-member-readonly.spec.ts` |
| `/onboarding` chưa có project; **chỉ admin** (031): kiểm môi trường, dán URL, chọn field, xác nhận | `features/onboarding` (dùng lại các bước của `features/add-project`) | `queries/onboarding.ts`; `InspectProject`, `AddProject` | Tracking, Operations | 0023 | `docs/features/022-start-without-project/spec.md`, `docs/features/013b-project-wizard/spec.md` | `e2e/specs/022-start-without-project.spec.ts`, `e2e/specs/013b-project-wizard.spec.ts` |
| `/projects` đổi project đang xem (card + số chưa đọc; ô project đầu sidebar dẫn tới đây) | `features/viewing-project` (`ProjectSwitchPage`, `ViewingProjectTile` qua `ToolDefinition.sidebarHeader`) | `queries/viewing-project.ts` (`GET /api/viewing-project`); `SelectViewingProject` | Tracking | 0017, 0029 | `docs/features/048-single-viewing-project/spec.md`, `docs/features/031-translator-member-readonly/spec.md` | `e2e/specs/048-single-viewing-project.spec.ts`, `e2e/specs/031-translator-member-readonly.spec.ts` |
| `/projects/new` thêm project khi đã có project (3 bước); **chỉ admin** (031) | `features/add-project` | `InspectProject`, `AddProject` | Tracking | 0021, 0023 | `docs/features/013b-project-wizard/spec.md` | `e2e/specs/013b-project-wizard.spec.ts` |

Copy UI (nhãn nút, thông báo) đã ghi trong spec được user duyệt: đổi copy là đổi hành vi đã duyệt, phải hỏi user, kể cả khi e2e không khoá chữ đó. Tên thư mục spec và file e2e có thể khác nhau nên bảng ghi cả hai.

Chuông chưa đọc trên shell đi qua `ToolDefinition.bell` ở `apps/app/web/src/tools/translator/tool.ts`, khai `ToolBell.adminOnly` (031: member không thấy chuông, server `GET /api/unread` là `adminOnly`); màn `translator-no-board` (031) là trạng thái trống của member chưa có board xem được ở Inbox, Backlog, `/projects`; huy hiệu cảnh báo cạnh mục "Tình trạng" qua `ToolNavItem.useBadge` (ADR-0017, ADR-0019). Hai mục "Hàng đợi", "Tình trạng" khai `adminOnly: true` (061): member không thấy mục và huy hiệu (hook không mount, không poll); route `/queue`, `/status` gọi `requireAdminPage` sau `requireTool` → trang chưa được cấp quyền `data-reason="admin"`; server: `GET /api/queue`, `/api/status`, `/api/status/summary` là `adminOnly` (member 403; probe loopback không phiên của CLI `service` vẫn qua).

## Context

Mọi context hiện có đều của translator. Model, invariant, event: `docs/domain/bounded-contexts/<ctx>.md`; thuật ngữ: `docs/domain/ubiquitous-language.md`; quan hệ: `docs/domain/context-map.md`.

| Context | Doc | Code | Ghi chú |
|---|---|---|---|
| Tracking | `docs/domain/bounded-contexts/tracking.md` | `apps/app/src/tools/translator/contexts/tracking` | Project, issue, phát hiện thay đổi, poller (`PollCycle`, `PollRound`, `PollScheduler`), đọc/chưa đọc, nhiều project (`SyncConfiguredProjects`, `InspectProject`, `AddProject`) |
| Translation | `docs/domain/bounded-contexts/translation.md` | `packages/core-translate` (không import `apps/`) + `apps/app/src/tools/translator/contexts/translation` | Lõi dịch + adapter `Translator` gọi model qua AI core (`packages/ai-core`, ADR-0003, ADR-0039); hàng đợi dịch bền, cache (ADR-0009, ADR-0012) |
| Notification | `docs/domain/bounded-contexts/notification.md` | `apps/app/src/tools/translator/contexts/notification` | Toast: ghi trong transaction rồi gửi tối đa một lần (ADR-0016) |
| Operations | `docs/domain/bounded-contexts/operations.md` | `apps/app/src/tools/translator/contexts/operations` | Kiểm môi trường cho `/status` và wizard (ADR-0019) |

## Thư mục code

Cấu trúc backend theo tool (ADR-0028, từ story 028b); luật import được test ở `apps/app/src/architecture.test.ts`.

- Web: `apps/app/web/src/tools/translator/{routes.ts,tool.ts,features/<x>,shared}`. Quy ước: `apps/app/web/CLAUDE.md`.
- Backend context: `apps/app/src/tools/translator/contexts/{tracking,translation,notification,operations}/{domain,application,infrastructure}`.
- Read model: `apps/app/src/tools/translator/queries/`.
- Route `/api/*`: `apps/app/src/tools/translator/http/translator-api.ts` (`registerTranslatorApi`, `TranslatorApiDeps`), nối từ `apps/app/src/server/app.ts`; helper `apps/app/src/server/api-route.ts`.
- Port và event của translator: `apps/app/src/tools/translator/shared/ports/{github-gateway,notifier}.port.ts`, `apps/app/src/tools/translator/shared/events/{tracking,translation}-events.ts`.
- CLI riêng: `apps/app/src/tools/translator/cli/{github-check,translate-issue,translate-parity,toast-check}`.
- Migration: một chuỗi toàn app ở `apps/app/src/shared/infrastructure/sqlite/migrations/` (ADR-0008).

## Hệ ngoài và adapter

Mọi hệ ngoài đi qua port, domain không thấy JSON của GitHub hay stdout của CLI (ACL, `docs/domain/context-map.md`).

| Hệ ngoài | Port | Adapter thật | ADR |
|---|---|---|---|
| GitHub (GHES, `GH_HOST`) | `GitHubGateway` (`scanProject`, `fetchIssueDetails`, `describeProject`, `checkAccess`) | `GhCliGateway` ở `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/` | 0010 |
| Claude CLI | `Translator` (core-translate), `ClaudeCliProbe` | Provider `claude-cli` ở `packages/ai-core/src/infrastructure/claude-cli/` (`core-translate` re-export API cũ); không tự `spawn` claude chỗ khác | 0003, 0039 |
| LiteLLM (Messages API) | `AiProvider` (AI core) | Provider `anthropic-api` ở `packages/ai-core/src/infrastructure/anthropic-api/`, lắp ở `composition-root.ts`; dùng bởi lệnh `translate-parity` (070) và job dịch khi admin chọn "API (LiteLLM)" ở trang Cài đặt AI (071: worker hỏi port `TranslationEngineSelector` mỗi lần chạy job, `buildRealTranslationEngines` dựng `CachingTranslator(AiTranslator(AnthropicApiProvider))`, khoá cache `anthropic-api:<model của key>`; credential không dùng được → `not_configured`, không rơi sang CLI); credential từ Kho bí mật AI | 0039, 0041, 0042 |
| Windows toast | `Notifier` | PowerShell WinRT ở `apps/app/src/tools/translator/contexts/notification/infrastructure/powershell-toast/` | 0005, 0016 |

## E2E và harness

- Mọi spec trong `e2e/specs/*.spec.ts` hiện đều là của translator; spec khoá hành vi, không sửa khi implement, không chạy `pnpm e2e:lock` (xem `CLAUDE.md`).
- Harness fake (`APP_ADAPTERS=fake`): `FakeGitHub`, `FakeTranslator`, `RecordingNotifier`, `ControllableClock`, route `/__test__/*` (kể cả `POST /__test__/translator/outputs` nạp bản dịch cố định; `GET /__test__/translator/engine-calls` (071) liệt kê lần gọi engine theo provider: nhánh fake chọn engine theo setting `ai.provider` + credential thật như nhánh thật, `RecordingEngine` bọc cùng `ScriptedTranslator`). Chi tiết: `docs/architecture/testing-harness.md`. Code: `apps/app/src/tools/translator/test-harness/` (route và fake của translator), khung chung `apps/app/src/test-harness/`, đồ giả kỹ thuật `apps/app/src/shared/testing/`. E2E chỉ đi qua fixture `harness` ở `e2e/support/harness.ts`.

## Lệnh riêng

- `pnpm -s translate-issue <file.json> [--config <path>] [--out <file>]`: dịch title+body của một issue (JSON xuất bằng `gh`) bằng `claude -p` thật, cache vào `app.db`, in dòng trạng thái cuối.
- `pnpm -s translate-parity <thư mục mẫu> [--config <path>] [--out <thư mục>] [--model <tên>] [--max-tokens <1024-64000>]` (070): so parity hai provider trước khi bật radio "API (LiteLLM)" (071). Dịch từng file `*.json` ngay trong thư mục (tối đa 100, sắp theo tên; file khác bỏ qua) bằng cả `claude-cli` lẫn `anthropic-api`, tuần tự, mỗi mẫu CLI trước rồi API, cùng `AiTranslator` (cùng prompt, chia lô theo `maxInputChars`, kiểm tra chặt) và cùng `timeoutSeconds` của cấu hình CLI. Mỗi file mẫu xuất bằng `gh issue view <số> --repo <owner/repo> --json title,body,comments > <số>.json` (hoặc chỉ `title,body`); đoạn dịch `title`, `body`, `comment-1`…; trường khác bỏ qua. Key, base URL, model chỉ lấy từ Kho bí mật AI (chủ key `app`, đã nhập ở trang Cài đặt AI); không có cờ hay biến môi trường cho key/URL; `--model` thay model của key cho lần chạy này. Mở `<dataDir>/app.db` có sẵn **chỉ đọc** (không migrate, schema ≥ 19, chạy được khi service đang chạy; `APP_DATA_DIR` phải trỏ đúng `dataDir` của service; khi service không chạy, kết nối chỉ đọc vào DB ở chế độ WAL có thể để lại `app.db-wal` (0 byte) và `app.db-shm`, dữ liệu không đổi), không tra/ghi cache, không tạo khoá chủ. Báo cáo: `report.json` (số liệu T1/T2/T3, lùi JSON qua prompt, `stop=max_tokens`, model báo về) + `side-by-side.txt` (BOM, nguồn và hai bản dịch cạnh nhau, dòng "Chấm" để điền tay) ở `<dataDir>/parity/<giờ UTC>/` hoặc `--out` (thư mục chưa có hoặc rỗng). **Báo cáo chứa nội dung issue: nhạy cảm như bộ mẫu, không commit, không gửi đi.** stdout chỉ có `Báo cáo: <thư mục>` và dòng `translate-parity OK|FAIL [<mã>] samples=… cliOk=… apiOk=… cliMsMed=… apiMsMed=… fallback=…`; exit 0 khi chạy hết (kể cả có mẫu lỗi), 2/1 cho lỗi đầu lệnh (mã `usage`, `samples_not_found`, `no_samples`, `too_many_samples`, `translate:not_configured`, `data_dir_invalid`, `storage:db_missing|schema_outdated|schema_too_new` (exit 2), `storage:db_corrupt` và `storage:open_failed` kèm `code=<mã SQLite>` (exit 1), `credential:<…>`, `output_exists` (exit 2), `output_write` (exit 1)), Ctrl+C → báo cáo dở + `FAIL interrupted`, exit 130. Lệnh không phán đạt/không đạt (ngưỡng T1–T3 do admin chấm). Kiểm trên máy công ty: spec 070 mục "Cần kiểm chứng".
- `pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên>] [--days <1-30>] [--max-details <1-200>] [--raw]`: cần `GH_HOST`; quét board Projects v2 + lấy chi tiết issue gần đây bằng `gh` thật, in một dòng số đếm (không ghi DB, không gọi Claude).
- `pnpm -s toast-check [--port <n>]`: gửi một toast thử qua PowerShell thật (Windows), in `OK`/`FAIL`.
- `pnpm start` (nhánh adapter thật): cần `GH_HOST` và `<dataDir>/config.json`. Khoá `project`/`projects` trong file là tuỳ chọn: thiếu thì poller nằm im (`[poll] IDLE no_project`) và `/` chuyển sang `/onboarding`. `config.json` đồng bộ vào bảng `tracked_project` mỗi lần khởi động (`SyncConfiguredProjects`, ADR-0021); project thêm từ UI ghi `source = app`. Kiểm: `docs/spikes/diagnose.md` mục "Kiểm poller".
- `pnpm -s ai-check [--data-dir <đường dẫn tuyệt đối>]` (072, lệnh nền tảng ở `apps/app/src/cli/ai-check/`): mở `app.db` chỉ đọc, gọi `GET /v1/models` bằng base URL + key đã lưu (dù provider đang chọn là gì), in một dòng `ai-check OK|WARN|SKIP|FAIL provider=… api=… hash=<8 hex> tlsEnv=… proxyEnv=… …` (không key, URL, host, model). `pnpm diagnose` chạy lệnh này ở terminal và, với `--scheduler`, trong task tạm (`[sched] ai-check …`).
- Chạy nền: `pnpm -s service …` và `deploy`/`rollback`: `docs/operations/README.md` (nền tảng, không riêng translator).

## Bảng kiểm Windows

**Quyền (030, ADR-0031).** Member chỉ dùng translator khi được cấp; admin có mọi quyền. Route `PUT /api/viewing-project` là `access: "self"` (member tự đổi project đang xem, `SelectViewingProject.select(viewer, seq, scope)` trả `project_not_found` nếu project ngoài phạm vi được cấp); mọi route `write` chỉ admin (`403 forbidden`). `registerTranslatorApi(api, deps, viewerOf, projectScopeOf)` nhận phạm vi project như `viewerOf`; tool không import context Identity. Web: mọi route gọi `requireTool("translator", …)` đầu `beforeLoad`. **Chế độ chỉ xem của member (031):** Inbox, Backlog, trang issue/panel, `GET /api/viewing-project` lọc theo phạm vi project (`viewableProjects`, `isIssueInScope` ở `contexts/tracking/domain`): issue ngoài phạm vi = không tồn tại (404 `issue_not_found`); read state trung tính (`unread: false`, `unreadCount: 0`) khi phạm vi không phải `all`; `issue.projectId` là board trong phạm vi có `seq` nhỏ nhất. `adminOnly`: `/api/queue`, `/api/status*` (061), `/api/unread`, `/api/onboarding` (031). Web ẩn với member: chuông, đọc/chưa đọc (kể cả tự đánh dấu đã đọc), Dịch ngay, mở bằng URL, Tải nội dung, Theo dõi lại, Thêm project; `/onboarding` và `/projects/new` là trang chỉ admin; guard 022 bỏ qua với member; member chưa có board xem được thấy màn `translator-no-board`; ô project đang xem của member luôn dẫn tới `/projects`.

**Người dùng và người xem (029).** Mọi màn của translator nằm sau cổng phiên của nền tảng (`/login`, `/setup`, `/account` thuộc shell, không thuộc tool). Người xem của mỗi request là `user:<id>` của người dùng đăng nhập (`currentViewer`), nên project đang xem là lựa chọn riêng từng người; lựa chọn cũ của `local` chuyển sang admin đầu tiên. Toast mở `http://localhost:<cổng>/issues/<id>` (luôn địa chỉ trên máy server, kể cả khi bật LAN: 032, `docs/operations/README.md` mục "Mở truy cập LAN"); chưa đăng nhập thì thấy `/login` rồi quay lại đúng trang. Tool không import context danh tính, chỉ nhận người xem qua `viewerOf`.

Kiểm trên máy Windows thật theo `docs/spikes/diagnose.md`, theo mục: kiểm adapter GitHub, dịch thử một issue, poller, nhiều project, project đang xem (048), đăng nhập (029), wizard thêm project, backlog, hàng đợi dịch, dừng và tạm dừng (kill cây process trên Windows, ADR-0020), toast issue mới, Dịch ngay và mở issue bằng URL, trang tình trạng (gồm khối Cập nhật đẩy) và log ra file, cập nhật đẩy SSE (052), chạy nền (W0–W14), deploy (D0–D14). Toast và `github-check` đã kiểm trên Windows; các mục còn lại kiểm khi vận hành. Spike M0 là mốc trong `docs/product/roadmap.md`.

**Cập nhật đẩy (052, ADR-0037), kiểm tay trên Windows (AC-20).** (1) Antivirus/proxy có buffer `text/event-stream` trên localhost không: dịch xong một issue thật, Inbox đang mở phải hiện bản dịch trong 5 giây không tải lại. (2) `bridge-tools.cmd restart` hoặc deploy: trong 30 giây các tab tự nối lại, `/status` hiện lại số kết nối. (3) Mở 3 tab cùng trình duyệt: `/status` hiện 1 kết nối đẩy; thêm trình duyệt thứ hai: 2. (4) Để yên tab Inbox 2 phút: request/giây trên `/status` ≤ 0,1.

## Dòng log

Tiền tố `[poll]`, `[queue]`, `[translate]`, `[toast]`, `[check]`, `[projects]`, `[load-issue]`, `[open-issue]`, `[storage]`, `[startup]`: bảng đầy đủ (ai in, ý nghĩa, mục kiểm) ở `docs/operations/README.md` mục "Dòng trạng thái trong log". Hàm dựng dòng nằm cạnh use case, tên `*-line.ts`. Từ 071 dòng `[translate]` `OK`, `RETRY`, `FAIL job=…`, `WAIT`, `CANCEL` kết thúc bằng ` provider=<claude-cli|anthropic-api>` (provider của engine đã chọn cho lần chạy đó), vắng khi lỗi xảy ra trước khi chọn engine; `SKIP`, `FAIL storage`, `FAIL internal` không có provider. Từ 072 dòng `[check]` nối ` provider=<claude-cli|anthropic-api>` và, khi đang dùng API, ` api=<OK|OK:model_unlisted|FAIL:…>` (chỉ mã). Bảng đầy đủ: `docs/operations/README.md`.

**Bật API (LiteLLM) cho cả nhóm (cổng dùng thật M1, 072).** Theo thứ tự: (1) "Kiểm thử" OK ở trang Cài đặt AI trên service; (2) `pnpm diagnose --scheduler --skip-claude` → `ai-check OK` và `[sched] ai-check OK` (nếu chỉ `[sched]` FAIL `unreachable`: đặt biến CA/proxy mức user, xem `docs/operations/README.md` mục "Kiểm provider và biến CA/proxy cho service (072)"); (3) `pnpm -s translate-parity` đạt T1 (070); (4) chọn "API (LiteLLM)"; (5) `bridge-tools.cmd restart` → `app.log` có `[check] … provider=anthropic-api api=OK`, `/status` khối API (LiteLLM) "Kết nối được". Bảng kiểm tay: `docs/spikes/diagnose.md` mục "Kiểm provider dưới Task Scheduler (072)".

## ADR liên quan

0003 Claude CLI runner, 0005 toast PowerShell, 0008 lưu trữ, 0009 cache dịch, 0010 gateway `gh`, 0011 event đồng bộ, 0012 hàng đợi dịch, 0013 read model cho UI, 0014 markdown không tin cậy, 0015 khoá một instance, 0016 toast ghi rồi gửi, 0017 shell nhiều tool, 0018 tải issue theo yêu cầu, 0019 kiểm môi trường, 0020 huỷ và tạm dừng hàng đợi, 0021 nhiều project, 0022 thẻ issue từ board, 0023 thêm project từ UI, 0024 lọc và tìm, 0025 panel issue, 0026 chạy nền, 0027 deploy, 0029 project đang xem theo người xem, 0030 tài khoản, phiên, thiết lập admin lần đầu, 0039 port `AiProvider` (AI core), 0041 provider `anthropic-api`, 0042 provider dịch cấp app chọn theo từng lần chạy job, khoá cache theo provider + model. Thư mục: `docs/architecture/adr/`. Cấu trúc theo tool: ADR-0028.

## Bẫy đã biết

- Mốc theo dõi luôn là `Issue.updatedAt`, không phải `updatedAt` của project item.
- Projects v2 không sort theo thời gian phía server: phải quét rồi lọc.
- Route write bắt buộc `Content-Type: application/json` (`apps/app/src/CLAUDE.md`, mục HTTP API); markdown render qua đường an toàn, có CSP và kiểm Host (ADR-0014).

## Tìm spec của tool

Sổ story: `docs/product/roadmap.md`. Spec: `docs/features/NNN-slug/spec.md`, dòng `Tool:` ghi `translator` (spec cũ trước 028a chưa có dòng này: mặc định là translator nếu không phải story platform 028–035 hoặc prompt-coach 036–047; 020a/020b chạy nền và deploy cũng là platform). Epic liên quan: `docs/product/epics/`.
