# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Dự án

GH Issue Translator: process Node chạy nền trên Windows, theo dõi GitHub Projects v2 tiếng Nhật, dịch issue/comment sang tiếng Việt bằng `claude -p` local, báo bằng toast Windows, UI đọc ở `localhost`. Vision, phạm vi và câu hỏi mở: `docs/product/tools/translator/vision.md`. Lộ trình MVP theo mốc và story: `docs/product/roadmap.md`. Giao tiếp với user bằng tiếng Việt.

Trạng thái hiện tại: khung + harness + runner Claude CLI (`packages/core-translate/src/infrastructure/claude-cli/`, ADR-0003). Adapter `Translator` thật, `GhCliGateway` (005a), poller (`PollCycle`/`PollScheduler`, 005b), nhánh adapter thật của `pnpm start` (005c) và hàng đợi dịch nền (`TranslationWorker`, 006/006c), app shell "Bridge Tools" nhiều tool (tool registry, TanStack Router + Query, cấu trúc `tools/<tool>/features`, ADR-0017) + trang issue Việt | Nhật `/issues/:id` + Inbox tối thiểu ở `/` (008; read model `apps/app/src/queries/`, ADR-0013; markdown an toàn, CSP, kiểm Host, ADR-0014) khoá một instance theo dataDir (007a, ADR-0015) và toast issue mới qua PowerShell (007, contexts/notification, ADR-0016: ghi nhận trong transaction rồi gửi tối đa một lần), nút "Dịch ngay" trên trang issue (reason `requested`, không toast, ADR-0012) và mở issue bằng URL ở `/` (`LoadIssueOnDemand` dùng chung `refreshIssue` với `PollCycle`, ADR-0018; route write bắt buộc `Content-Type: application/json`) (011) và đã đọc/chưa đọc theo issue (006b vòng 1: bản dịch mới → chưa đọc, mở trang là đã đọc; chuông trên shell qua `ToolDefinition.bell`, nút icon + tooltip trên Inbox và trang issue; Tracking sở hữu read state, `UnreadQuery`) và trang hàng đợi `/queue` (006b vòng 2, ADR-0020: huỷ job chờ, dừng job đang dịch bằng `AbortSignal` + kill cây process, dịch lại job lỗi, tạm dừng hàng đợi bền qua khởi động lại; huỷ thì issue thôi được theo dõi, `refresh_silent` lưu im lặng, "Theo dõi lại" trên trang issue; read model `QueueQuery`; dòng `[translate] CANCEL`, `[queue] PAUSE|RESUME`; kill trên Windows kiểm theo `docs/spikes/diagnose.md`) và trang tình trạng `/status` (009, `contexts/operations`, ADR-0019 Accepted: kiểm `gh` + Claude CLI bằng nút "Kiểm lại" và một lần khi khởi động, bản ghi poll, lần gọi Claude cuối, đếm job lỗi theo mã; huy hiệu cảnh báo cạnh mục "Tình trạng" trên sidebar qua `ToolNavItem.useBadge`; dòng `[check]`) và chạy không cần project (022: `project` tuỳ chọn trong `config.json`, màn onboarding `/onboarding`, khối Poll `/status` trạng thái `idle`) và mô hình nhiều project (013a, ADR-0021: bảng `tracked_project` là nguồn sự thật, `config.json` khoá `projects` (hoặc `project` cũ) đồng bộ vào bảng mỗi lần khởi động bằng `SyncConfiguredProjects`, dòng `[projects] SYNC`; issue ↔ project nhiều-nhiều qua `project_issue`, project gốc bất biến, đóng hiệu lực = đóng trên mọi board; `PollRound` quét tuần tự, dòng `[poll] … project=<seq>`, danh sách project trên `/status` khi ≥ 2; lỗi lưu trữ lúc đồng bộ ra `[storage] FAIL`) và trang Backlog `/backlog` (023, ADR-0022 Proposed: mọi issue đang nằm trên một board kể cả issue chỉ có mốc, chọn board `?project=<seq>`, lọc Mở/Đóng theo đóng trên board; Thẻ issue `issue_card` ghi mỗi lần quét; nút "Tải nội dung" = `LoadIssueOnDemand.load(issueId)`, dòng `[load-issue]`) và wizard thêm project (013b, ADR-0023: `/onboarding` 4 bước và `/projects/new` 3 bước từ link "Thêm project" trên `/backlog`; kiểm `gh` + Claude CLI → dán URL (`InspectProject`, `GitHubGateway.describeProject`) → chọn field Status và cột đã đóng → `AddProject` ghi hàng `source = app`; nhánh thật luôn dựng `PollScheduler`, nằm im khi chưa có project và `wake()` quét ngay, lần đầu chỉ lấy mốc; dòng `[projects] INSPECT|ADD`) và lọc/tìm Inbox + Backlog (010, ADR-0024 Proposed: Inbox `/` mặc định lọc Mở theo đóng hiệu lực, `?state=closed|all`, lọc project `?project=<seq>`, tìm `?q=` theo số `#123` hoặc title Nhật / Việt phía server trước trần 100 dòng; ô "Tìm issue" dùng chung với `/backlog`; `inbox-empty` khác `inbox-no-results`; harness `POST /__test__/translator/outputs` nạp bản dịch cố định) và chạy nền khi đăng nhập (020a, ADR-0026 Proposed: task Task Scheduler `Bridge Tools` qua PowerShell ẩn + `launcher.mjs`, thư mục cài `releases\<id>` + `current.txt`, CLI `service` `install|start|stop|restart|status|uninstall`, `BuildInfo` trên `/status` và dòng `[startup] version=`; dòng `[service]`/`[launcher]`; README vận hành `docs/operations/README.md`, bảng kiểm Windows W0–W14 trong `docs/spikes/diagnose.md`; 020b, ADR-0027 Proposed: `bridge-tools.cmd deploy [zip] [--yes]` cài bản mới từ zip tải tay (dựng khi bản cũ vẫn chạy, sao lưu `app.db` vào `<dataDir>\backups`, health check, tự rollback, giữ 3 bản), `rollback [--yes]`, lối tắt `Deploy Bridge Tools.cmd` trên Desktop, dòng `[deploy]`/`[rollback]`, bảng kiểm D0–D14) và cột Việt dùng `--measure-wide` (026) và panel issue trượt từ phải trên Inbox/Backlog/Hàng đợi với route masking `/issues/:id`, Esc/Back đóng, j/k chuyển issue (027, ADR-0025 Proposed) đã có; 007a/007 đã kiểm `github-check` + `toast-check` trên Windows, bước 1–8 của bảng kiểm (`docs/spikes/diagnose.md`) kiểm khi vận hành — mốc M0 trong roadmap là spike các điểm rủi ro trên Windows trước khi viết tính năng phụ thuộc vào chúng.

## Lệnh

```bash
pnpm install
pnpm verify                         # cổng bắt buộc trước PR: typecheck → unit → e2e lock check → e2e
pnpm typecheck                      # tsc từng workspace (server + web riêng)
pnpm test                           # Vitest, mọi *.test.ts trong packages/*/src và apps/*/src
pnpm test path/to/file.test.ts      # một file unit
pnpm test -t "tên test"             # một test theo tên
pnpm e2e                            # Playwright; tự build web và chạy app fake ở :4317
pnpm e2e e2e/specs/<file>.spec.ts   # một file e2e
pnpm tokens                         # sinh apps/app/web/src/styles/tokens.css từ tokens.json
pnpm diagnose                       # kiểm M0 trên máy Windows thật (GH_HOST, Projects v2, claude -p, --scheduler, --toast); không cần install
pnpm -s translate-issue <file.json> [--config <path>] [--out <file>]  # dịch title+body của một issue (JSON xuất bằng gh) bằng claude -p thật, cache vào app.db; in dòng trạng thái cuối
pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên>] [--days <1-30>] [--max-details <1-200>] [--raw]  # cần GH_HOST; quét board Projects v2 + lấy chi tiết issue gần đây bằng `gh` thật, in một dòng số đếm (không ghi DB, không gọi Claude)
pnpm -s toast-check [--port <n>]    # gửi một toast thử qua PowerShell thật (Windows), in OK/FAIL; bước 0 của bảng kiểm toast
pnpm -s service <install|start|stop|restart|status|uninstall> [--dir <d>] [--port <n>] [--commit <h>]  # chạy nền (020a, Windows): `install` chỉ từ thư mục nguồn (cần GH_HOST trong phiên, config.json); các lệnh còn lại dùng `<installRoot>\bridge-tools.cmd`; in dòng `[service] OK|FAIL|WARN|STATUS …`; xem docs/operations/README.md
pnpm -s service <deploy [<zip>] [--yes]|rollback [--yes]>  # 020b (Windows): cập nhật bản mới từ zip / về bản trước; thường chạy qua `<installRoot>\bridge-tools.cmd` hoặc lối tắt Desktop; in dần dòng `[deploy]`/`[rollback]`; xem docs/operations/README.md
pnpm start                          # chạy nhánh adapter thật: cần GH_HOST và <dataDir>/config.json; khoá `project`/`projects` trong file là tuỳ chọn (022/013a: thiếu thì poller nằm im, in `[poll] IDLE no_project`, `/` chuyển sang màn `/onboarding`; xem docs/spikes/diagnose.md, mục "Kiểm poller"); poll theo chu kỳ và dịch nền, in dòng [poll], [queue], [translate], [toast], [check] (kiểm môi trường lúc khởi động, xem `/status`); các dòng này cũng được ghi (tiền tố giờ UTC) vào `<dataDir>/logs/app.log`, xoay vòng 1 MiB × 5 (009); instance thứ hai trên cùng dataDir dừng ở `[startup] FAIL already_running` và không đụng file log; xem mục "Kiểm hàng đợi dịch"
pnpm dev                            # chạy app fake (APP_ADAPTERS=fake, qua cross-env) dạng watch
```

## Kiến trúc tổng

pnpm monorepo, TypeScript strict, ESM, import nội bộ có đuôi `.ts` (chạy bằng `tsx`).

- `packages/core-translate` — bounded context **Translation**, package dùng chung với một tool dịch chat khác → **không được import gì từ `apps/`**.
- `apps/app/src/contexts/{tracking,notification,operations}/{domain,application,infrastructure}` — các bounded context còn lại. Domain thuần (không I/O); application chỉ dùng domain + port; context không import domain của nhau, giao tiếp qua domain event hoặc ID. `apps/app/src/contexts/translation/{domain,application,infrastructure}` là phần Translation phía app: hàng đợi dịch bền (006, ADR-0012) và adapter của app cho port trong core-translate (vd. `SqliteTranslationCache`, ADR-0009); core-translate không chứa hàng đợi.
- `apps/app/src/shared/ports` — port cho hệ ngoài (`GitHubGateway`: `scanProject` + `fetchIssueDetails`, adapter thật `GhCliGateway` ở `contexts/tracking/infrastructure/gh-cli/`, `Notifier`, `Clock`); `Translator` nằm trong core-translate.
- `apps/app/src/shared/infrastructure/sqlite` — hạ tầng lưu trữ dùng chung (`node:sqlite`: mở DB, pragma, transaction, migration). Một chuỗi migration toàn app `migrations/NNNN-<tên>.sql`, file đã merge thì không sửa, chỉ thêm file mới; thời gian lưu ISO UTC lấy từ `Clock`, không dùng `CURRENT_TIMESTAMP`. Repository adapter của context nằm trong `infrastructure/` của context đó. Chế độ fake dùng SQLite `:memory:` thật. Chi tiết: ADR-0008.
- `apps/app/src/composition-root.ts` — **nơi duy nhất** chọn adapter thật hay fake, theo `APP_ADAPTERS`.
- `apps/app/src/server` (Hono) phục vụ `/api/*` (mỗi route khai báo `{ tool, access }` qua `createApiRouter`) và build tĩnh của `apps/app/web` (Vite + React 18, TanStack Router + Query, CSS Modules).
- UI: quy ước viết component, cấu trúc thư mục, style, testid, a11y: **`apps/app/web/CLAUDE.md`**. Quy ước backend (luật phụ thuộc DDD, port, migration, HTTP API): **`apps/app/src/CLAUDE.md`**. Shell nhiều tool, TanStack Router/Query, quyền read/write theo route: ADR-0017.
- UI: CSS thường + biến CSS từ design system (chỉ token). `apps/app/web/src/styles/tokens.json` là bản sao token của Design System artifact; sửa ở đó rồi `pnpm tokens`, không sửa `tokens.css` bằng tay, không viết mã màu thẳng trong component. Quy tắc dùng màu, chữ, trạng thái: README của design system (tóm tắt trong `docs/architecture/design-tokens.md`).

Từ vựng (`docs/domain/ubiquitous-language.md`) là bắt buộc cho tên trong code. Model, invariant, event của từng context: `docs/domain/bounded-contexts/`. Quyết định kiến trúc: `docs/architecture/adr/`.

Gọi Claude CLI: luôn qua `runClaudeCli` (không shell, nội dung qua stdin, cwd tạm rỗng, `--tools ""`); không tự `spawn` claude ở chỗ khác. Test bằng `fake-claude-cli.mjs`, không gọi AI thật trong test. Chi tiết và lý do: ADR-0003.

Hai bẫy đã biết từ thiết kế: mốc theo dõi luôn là `Issue.updatedAt` (không phải `updatedAt` của project item); Projects v2 không sort theo thời gian phía server.

## Test harness và e2e lock

Chi tiết: `docs/architecture/testing-harness.md`.

- `APP_ADAPTERS=fake` lắp `FakeGitHub`, `FakeTranslator` (trả `"[vi] " + text`), `RecordingNotifier`, `ControllableClock` và mount `/__test__/*` (reset, nạp issue giả, đặt giờ, đọc toast). E2E chỉ đi qua fixture `harness` trong `e2e/support/harness.ts`.
- Thêm hệ ngoài mới → port + fake trong `apps/app/src/test-harness/` trước, adapter thật sau.
- **`e2e/specs/` là hợp đồng hành vi người dùng đã được user duyệt.** `e2e/specs.lock.json` giữ sha256; `pnpm e2e:lock:check` (trong `verify`/CI) fail nếu spec đổi. Khi implement, không sửa `e2e/specs/**` và không chạy `pnpm e2e:lock`; thấy test sai hay AC bất khả thi thì dừng và báo user. Chỉ re-lock sau khi user đồng ý đổi hành vi.

## Workflow

Ý tưởng, tool mới trong Bridge Tools hoặc epic lớn (nhiều story) đi qua skill `/roadmap <ý tưởng | epic | URL issue>` (`.claude/skills/roadmap/SKILL.md`), agent `strategist` (opus): discovery (vấn đề, phạm vi, giả định cần kiểm) → phương án → lộ trình nhiều mốc với story cỡ S/M, có cổng duyệt giữa các bước. Đầu ra: `docs/product/tools/<slug>/{vision,roadmap}.md` (tool mới) hoặc `docs/product/epics/<slug>.md` + dòng story trong roadmap của tool (epic). Strategist không viết AC hay code, không tự sửa roadmap đang có (chỉ đề xuất). Sau mỗi mốc: `/roadmap replan`. Không đưa dữ liệu công ty vào truy vấn web.

Tính năng mới đi qua skill `/feature <số story trong roadmap | story | URL issue>` (`.claude/skills/feature/SKILL.md`), có cổng duyệt của user giữa các bước:

1. `analyst` (opus) → `docs/features/NNN-slug/spec.md` theo `_template.md`
2. `designer` (opus) thiết kế trên Design Artifact gắn design system của dự án, user xem canvas ở GATE 2; chỉ lưu kết quả đã chốt (URL canvas, copy, testid) vào mục UI của spec. Dự phòng: skill `design-brief` in prompt text (không lưu prompt vào repo)
3. `e2e-writer` (sonnet) viết e2e phải đỏ → user duyệt → `pnpm e2e:lock`
4. `implementer` (sonnet), TDD, commit mỗi bước
5. Orchestrator tự chạy `pnpm verify`
6. `reviewer` (opus), chỉ đọc
7. Push + PR theo `.github/pull_request_template.md`

Sửa lỗi nhỏ (cỡ S, không đổi hành vi đã khoá, không cần design) đi luồng rút gọn `/bugfix <triệu chứng | URL issue>` (`.claude/skills/bugfix/SKILL.md`): chẩn đoán → spec ngắn → test tái hiện đỏ (e2e mới thì lock; lỗi logic thuần chỉ cần unit) → sửa → verify → (review) → PR; số `NNN` chung với story, commit `fix(<ctx>): … (NNN)`.

Tiếp tục dở dang: `/feature resume NNN`, `/bugfix resume NNN` hoặc `/roadmap resume <slug>` (đọc "Workflow log" trong spec). Commit: `docs(NNN): …`, `test(e2e): lock behavior for NNN`, `feat(<ctx>): … (NNN)`.
