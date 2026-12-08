# 028b — Dời backend translator vào cấu trúc theo tool, tách phần dùng chung, test luật import

- Trạng thái: done
- Tool: platform (cấu trúc repo, dùng chung); code được dời là của `translator`
- Context: không đổi model. Dời code của Tracking, Translation (phía app), Notification, Operations; kernel `shared/`; HTTP `server/`; harness `test-harness/`
- Cần UI: không (không đổi màn hình, không đổi web)

> **Nguồn:** dòng 028b của `docs/product/roadmap.md`: "Dời code backend translator vào cấu trúc theo tool, tách phần dùng chung, test luật import; giữ `e2e/specs/`". Cỡ M, phụ thuộc 028a (✅). Epic `docs/product/epics/platform.md` (M1). Cấu trúc đích và luật import đã chốt ở ADR-0028 (Proposed) mục 2–3; ADR ghi việc để mở cho 028b: cơ chế nối route của tool.

## User story
Là người (hoặc agent) sắp viết story của nền tảng (029 đăng nhập, 034 AI core) và của tool thứ hai (prompt-coach, 039+), tôi muốn code backend của translator nằm gọn trong `apps/app/src/tools/translator/`, phần dùng chung tách rõ ở `shared/`, `server/`, `test-harness/`, và luật import được test tự động khoá lại, để biết chắc đặt file mới ở đâu, không phải dời file lần hai và không vô tình nối chéo tool.

## Hiện trạng (dữ kiện, đọc cây `apps/app/src` ngày 2026-12-08, sau 048)
- 356 file `.ts`; 190 file thuộc phần cần dời (`contexts/`, `queries/`, ba CLI riêng translator); khoảng 300 file có import tương đối sẽ phải sửa.
- `server/app.ts` (257 dòng) viết inline 24 route `/api/*` của translator + `GET /api/health` (`tool: "app"`) qua `createApiRouter`. `server/viewer.ts` (`currentViewer`) và `shared/viewer.ts` (`ViewerId`, `LOCAL_VIEWER`) là của 048.
- `composition-root.ts` (664 dòng) định nghĩa `Deps`, `Queries`, `buildDeps`, và các hàm dựng adapter thật dùng cho CLI (`buildRealGitHubGateway`, `buildRealTranslator`, `openRealTranslationRuntime`). CLI `github-check` và `translate-issue` import thẳng `composition-root.ts`.
- `test-harness/routes.ts` trộn route chung (`/reset`, `/clock`, `/build-info`) với route của translator (`/github/*`, `/poll`, `/translate*`, `/translator/*`, `/claude-cli/probe`, `/project`, `/projects`, `/toasts`). `test-harness/fakes.ts` gộp `FakeGitHub`, `RecordingNotifier` (translator) với `ControllableClock` (chung).
- **Test của context và `queries/` import đồ giả chung từ `test-harness/`**: `ControllableClock` (14 file), `RecordingEventBus` (3), `clearAllTables` (4); `cli/service/testing/*` cũng dùng `ControllableClock`. Luật ADR-0028 "`tools/**` không import `test-harness/**`" sẽ chặn các test này nếu đồ giả chung ở lại `test-harness/`.
- `shared/infrastructure/app-config.ts`: mọi khoá trong schema (`projects`/`project`, `pollIntervalMin`, `claudeCliConfig`, `translationQueue`) đều là của translator; người dùng là `startup.ts` và `cli/service/install-service.ts` (CLI nền tảng kiểm `config.json` trước khi cài).
- Lệch luật DDD đang có (không phải lỗi của 028b, test phải dung nạp): domain Notification/Operations import **kiểu** từ `shared/ports/{notifier,github-gateway}.port.ts`; `contexts/tracking/domain/content.ts` dùng `node:crypto`; domain Operations import kiểu từ `@app/core-translate`. Adapter đọc chéo context qua port đọc (`translation/infrastructure/tracking-issue-content-reader.ts`, `notification/infrastructure/issue-toast-content-reader.ts`) là mẫu được phép. `contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts` import `test-harness/github-fixture.ts`.
- Đường dẫn tính từ `import.meta.url` (tsc **không** bắt khi sai): `cli/translate-issue/run-translate-issue.ts` (`DEFAULT_CONFIG` → `config/claude-cli.local.json`, chạy thật), các test process (`github-check.process.test.ts`, `translate-issue.process.test.ts`, `run-translate-issue.test.ts`, `run-toast-check.test.ts`, `claude-cli-config-probe.test.ts`, `composition-root.test.ts`). File ở lại không đổi đường dẫn: `migrations.ts`, `build-info.ts`, `app-config.ts`, `cli/service/main.ts`.
- Đường dẫn chữ ngoài `apps/app/src`: `package.json` gốc (script `translate-issue`, `github-check`, `toast-check`), `cli/service/domain/inspect-zip-entries.ts` (yêu cầu `apps/app/src/main.ts`, `apps/app/src/cli/service/main.ts`, `apps/app/src/shared/infrastructure/sqlite/migrations/`: **đều ở lại**), `scripts/service/launcher.mjs` (`src/main.ts`: ở lại), `scripts/diagnose/checks.test.ts` (`shared/infrastructure/data-dir.ts`: ở lại).
- Test kiểm đường dẫn docs `scripts/docs/doc-paths.test.ts` (028a AC-7) chỉ quét "tài liệu sống": `CLAUDE.md`, `apps/app/src/CLAUDE.md`, `apps/app/web/CLAUDE.md`, `docs/README.md`, `docs/product/README.md`, `docs/features/{_template,README}.md`, `docs/product/tools/*/README.md`, `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`. Nó chỉ kiểm đường dẫn có tiền tố gốc repo (`apps/…`); dạng ngắn (`queries/issue-list.ts`, `contexts/tracking/…`) không được kiểm. **028a viết docs theo đường dẫn hiện tại** (hướng dẫn translator mục "Thư mục code" ghi rõ "Đường dẫn **hiện tại** … đổi ở story 028b"), nên 028b dời code xong thì test này fail ngay ở `docs/product/tools/translator/README.md` (13 đường dẫn) cho tới khi sửa docs. `docs/architecture/*.md`, `docs/domain/**` chưa nằm trong tập kiểm (chạy thử hôm nay: các file đó không có đường dẫn gãy).
- Web (`apps/app/web/src`) đã theo tool từ ADR-0017 và có `architecture.test.ts` riêng; không import ra ngoài `web/src`.

## Phản biện (analyst)
1. **Phạm vi chỉ backend `apps/app/src`.** ADR-0028 nói về web chỉ để đối chiếu (web đã xong ở ADR-0017). Không đụng `apps/app/web`, `packages/core-translate` (trừ thêm một test kiến trúc), `e2e/`, migration.
2. **Story to nhưng phần lớn là cơ học.** 190 file `git mv` + sửa import là việc máy làm; phần cần suy nghĩ là ba chỗ: nối route (`http/`), tách harness, đồ giả chung. Ước lượng vừa một ngày nếu sửa import bằng script. Không tách story; kế hoạch chia bước để dừng giữa chừng vẫn xanh (sau bước 5 đã có giá trị: context đã vào `tools/`).
3. **Hai chỗ bảng ánh xạ ADR-0028 không làm được nguyên văn** (đề xuất sửa ADR, xem D-4, D-7 và mục "Bổ sung 028b" trong ADR):
   - Đồ giả chung (`ControllableClock`, `RecordingEventBus`, `clearAllTables`) mà ở lại `test-harness/` thì test trong `tools/translator/**` vi phạm luật "tools không import test-harness". Đề xuất dời chúng xuống `shared/testing/`.
   - `app-config.ts`: tách phần project ra translator buộc `cli/service/install-service.ts` (nền tảng) kiểm config qua schema ghép từ tool, tức là thêm cơ chế "tool khai báo khối config". Đề xuất **chưa tách** trong 028b (Câu hỏi 1).
4. **CLI translator import `composition-root.ts`** (file gốc) trái chữ luật "tools không import file gốc". Đề xuất ngoại lệ có tên trong test: `tools/<tool>/cli/**` được import `composition-root.ts` (CLI là điểm vào process giống `main.ts`; giữ nguyên "chỉ composition root biết adapter cụ thể"). Không tự dời các hàm dựng adapter thật vào tool.
5. **Hành vi không đổi nhưng `pnpm verify` không phủ hết.** `verify` chạy nhánh fake. Đường dẫn runtime (`DEFAULT_CONFIG`, script `package.json`) và nhánh thật trên Windows cần test/kiểm riêng (AC-7, AC-14).
6. **Rủi ro merge:** đụng gần như mọi file backend. Hôm nay không có nhánh backend nào khác đang mở (chỉ `main` và nhánh hiện tại), nên đây là lúc rẻ nhất; cần giữ không merge story backend khác trong lúc làm (Câu hỏi 2).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Bản đồ dời file (`apps/app/src`, mọi dời bằng `git mv`)

| Hiện tại | Đích | Ghi chú |
|---|---|---|
| `contexts/tracking/` | `tools/translator/contexts/tracking/` | cả `infrastructure/gh-cli/testing/` |
| `contexts/translation/` | `tools/translator/contexts/translation/` | |
| `contexts/notification/` | `tools/translator/contexts/notification/` | cả `powershell-toast/testing/` |
| `contexts/operations/` | `tools/translator/contexts/operations/` | kiểm `gh` + Claude CLI cho `/status` của translator (ADR-0028); kiểm LiteLLM sau này là của nền tảng |
| `queries/` (19 file) | `tools/translator/queries/` | read model đọc chéo các context **của cùng tool** (ADR-0013 giữ nguyên) |
| route translator trong `server/app.ts` | `tools/translator/http/translator-api.ts` (+ schema zod) | xem D-3 |
| `shared/ports/github-gateway.port.ts`, `notifier.port.ts`, `notifier.port.test.ts`, `testing/github-gateway.contract.ts` | `tools/translator/shared/ports/…` (giữ tên file, `testing/` theo cùng) | |
| `shared/events/tracking-events.ts`, `translation-events.ts` | `tools/translator/shared/events/` | |
| `cli/github-check/`, `cli/translate-issue/`, `cli/toast-check/` | `tools/translator/cli/<lệnh>/` | tên lệnh `pnpm` giữ nguyên, đổi đường dẫn trong `package.json` gốc |
| `test-harness/fakes.ts`: `FakeGitHub`, `RecordingNotifier`, `SCAN_PAGE_SIZE`, `FAKE_GH_LOGIN`, `SeedBoardIssue` | `tools/translator/test-harness/fakes.ts` | `git mv` file rồi tách phần đồng hồ ra (D-4) |
| `test-harness/{github-fixture,harness-projects,scripted-translator(.test),scripted-claude-cli-probe,fake-github.test}.ts` | `tools/translator/test-harness/` | |
| route translator trong `test-harness/routes.ts` | `tools/translator/test-harness/routes.ts` | xem D-5 |
| `test-harness/fakes.ts`: `ControllableClock` | `shared/testing/controllable-clock.ts` | lệch bảng ADR, D-4 |
| `test-harness/recording-event-bus(.test).ts`, `clear-storage(.test).ts` | `shared/testing/` | lệch bảng ADR, D-4 |

**Giữ nguyên chỗ:** `main.ts`, `startup.ts`, `lifecycle.ts`, `main-wiring.ts`, `composition-root.ts` (+ test); `server/{app,api-route,viewer}.ts` (+ test; `app.test.ts` là test tích hợp của app đã lắp, ở lại `server/`); `shared/ports/{clock,unit-of-work,setting-store,domain-event-publisher}.port.ts`; `shared/events/domain-event.ts`; `shared/viewer.ts` (người xem là khái niệm nền tảng, 029 thay nguồn); `shared/infrastructure/**` gồm `sqlite/migrations/` (một chuỗi toàn app, ADR-0008), `app-config.ts` (Câu hỏi 1), `build-info.ts`, `data-dir.ts`, `instance-lock.ts`, `logging/`, `events/`; `cli/service/**` (nền tảng); `test-harness/{routes(.test),harness-build-info}.ts` (khung `/__test__`, `/reset`, `/clock`, `/build-info`); `packages/core-translate`; `e2e/**`.

**Sau 028b:** thư mục `contexts/` gốc không còn file (git không giữ thư mục rỗng; 029 tạo lại khi thêm `contexts/identity-access/`). `queries/` gốc không còn.

### D-2. Phần dùng chung và phần của translator
- **Kernel `shared/`** (mọi tool dùng, không mang nghiệp vụ tool nào): port `Clock`, `UnitOfWork`, `SettingStore`, `DomainEventPublisher`; kiểu gốc `DomainEvent`; `ViewerId`/`LOCAL_VIEWER`; hạ tầng sqlite + migration, bus, logging, data dir, khoá instance, build info, đọc `config.json`; đồ giả kỹ thuật `shared/testing/`.
- **Nền tảng ngoài `shared/`:** `server/` (Hono, kiểm Host, CSP, `createApiRouter`, `currentViewer`, file tĩnh, mount `/__test__`), `cli/service/`, file gốc lắp ráp, `test-harness/` gốc.
- **Translator:** mọi thứ khác ở D-1.
- **Composition root:** giữ một file, chỉ sửa import. Không tách hàm lắp ráp theo tool trong 028b (ADR-0028 cho phép "có thể"); tách khi tool thứ hai cần wiring (039), lúc đó có hai ví dụ thật để chọn hình dạng. `Deps` khai báo `extends TranslatorApiDeps` (D-3) để gốc phụ thuộc tool, không ngược lại.

### D-3. Cơ chế nối route của tool (đóng "Việc để mở cho 028b" của ADR-0028)
- `tools/translator/http/translator-api.ts` export:
  - `interface TranslatorApiDeps` (khai trong tool): đúng các trường `server/app.ts` đang dùng (`queries`, `translateNow`, `readState`, `queue`, `openIssueByUrl`, `loadIssue`, `checkEnvironment`, `inspectProject`, `addProject`, `selectViewingProject`), kiểu lấy từ use case/read model của tool.
  - `registerTranslatorApi(api: ApiRouter, deps: TranslatorApiDeps, viewerOf: (c: Context) => ViewerId): void` đăng ký 24 route translator **đúng thứ tự hiện tại**, mọi route `{ tool: "translator", … }`. Schema zod của các route chuyển theo.
- `server/app.ts` giữ middleware Host, CSP, `GET /api/health` (`tool: "app"`), gọi `registerTranslatorApi(api, deps, currentViewer)`, rồi fallback JSON 404 `/api/*`, `/__test__`, file tĩnh. Tool chỉ import `server/api-route.ts` (kiểu `ApiRouter`) và `hono` (kiểu `Context`).
- Người xem truyền vào bằng tham số `viewerOf` thay vì cho tool import `server/viewer.ts`: giữ đúng luật ADR (chỉ `api-route.ts`), và 029 vẫn chỉ sửa thân `currentViewer`.
- Tool thứ hai theo cùng mẫu: `tools/<tool>/http/<tool>-api.ts` export `register<Tool>Api`, `server/app.ts` thêm một dòng gọi.
- `api-route.test.ts` (bảng route theo thứ tự) **không đổi** là bằng chứng không đổi URL, quyền, thứ tự.

### D-4. Đồ giả dùng chung (`shared/testing/`)
- `ControllableClock` → `shared/testing/controllable-clock.ts`; `RecordingEventBus`, `clearAllTables` (+ test) → `shared/testing/`. Được import bởi test của mọi nơi, bởi `composition-root.ts` (nhánh fake) và `test-harness/` gốc.
- Lý do: là đồ giả của port/hạ tầng kernel (`Clock`, `DomainEventPublisher`, sqlite), không của tool; để ở `test-harness/` thì luật "tools không import test-harness" chặn ~20 file test của translator. Tiền lệ: `shared/ports/testing/` đã có.
- Phương án loại: miễn luật cho `*.test.ts` (mở lỗ cho test nối chéo tool), giữ ở `test-harness/` và thêm ngoại lệ đường dẫn (ngoại lệ thường trực trong test kiến trúc).

### D-5. Tách harness `/__test__`
- `tools/translator/test-harness/routes.ts` export `translatorHarness(deps)` trả `{ routes: Hono, resetBeforeStorage(): Promise<void>, resetAfterStorage(): void }`. `routes` gồm `/github/issues`, `/github/failures`, `/github/board`, `/claude-cli/probe`, `/project`, `/projects`, `/poll`, `/translate`, `/translate/start`, `/translator/{failures,outputs,hold,release}`, `/toasts` (URL tương đối như cũ).
- `test-harness/routes.ts` gốc giữ `/reset`, `/clock`, `/build-info`, và `r.route("/", translator.routes)`. URL tuyệt đối `/__test__/*` không đổi; `e2e/support/harness.ts` không đổi.
- `/reset` gốc gọi theo thứ tự: `clock.reset()` → `await translator.resetBeforeStorage()` (FakeGitHub, toast đã ghi, ScriptedTranslator, chờ `TranslationWorker.settle()`, probe Claude CLI, EnvironmentChecks) → `clearAllTables` → `buildInfo.reset()` → `translator.resetAfterStorage()` (nạp lại `org:fake/1`). Tương đương thứ tự hiện tại (đồng hồ đã được reset trước `settle` như bây giờ; mọi việc khác giữ thứ tự).
- `test-harness/routes.test.ts` ở lại gốc (dựng app đầy đủ qua `buildDeps`).

### D-6. Luật import và cách test (ADR-0028 mục 3 + luật DDD hiện có)
**Cách viết:** một file Vitest `apps/app/src/architecture.test.ts` (mẫu `apps/app/web/src/architecture.test.ts`), **không thêm dependency**. Trích import bằng `ts.preProcessFile(text, true, true).importedFiles` của gói `typescript` đã có ở devDependencies gốc (bắt import tĩnh, `import type`, `export … from`, `import("…")` động, nhiều dòng; bỏ qua comment và chuỗi thường) thay vì regex như bản web. Chỉ xét specifier tương đối (`.`/`..`), giải về đường dẫn so với `src/`. Áp cho mọi file `.ts` kể cả test.

Trade-off đã cân nhắc:

| Cách | Được | Mất |
|---|---|---|
| **Vitest + `ts.preProcessFile` (đề xuất)** | không thêm gói; cùng kiểu với test web; chạy trong `pnpm test`; luật viết bằng TS, ngoại lệ có tên và lý do ngay cạnh luật | tự viết giải đường dẫn; không có đồ thị/hình ảnh |
| Vitest + regex (như web) | đơn giản nhất | sót `import()` động; dễ khớp nhầm trong comment |
| dependency-cruiser | giải module thật (alias, `exports`), nhiều kiểu luật, báo cáo đồ thị | thêm devDependency + cây phụ thuộc, file config riêng, chạy chậm hơn, thêm một công cụ cho agent phải học; lợi thế giải alias không dùng tới (repo chỉ có import tương đối + `@app/core-translate`) |

**Luật** (`T` = `tools/<t>/`, `C` = context; "file gốc" = `composition-root.ts`, `main.ts`, `main-wiring.ts`, `startup.ts`, `lifecycle.ts`):
- L1. `shared/**` không import `tools/**`, `contexts/**`, `server/**`, `test-harness/**`, `cli/**`, file gốc.
- L2. `contexts/**` (nền tảng) không import `tools/**`.
- L3. `tools/**` không import `contexts/**` gốc.
- L4. `tools/<a>/**` không import `tools/<b>/**`.
- L5. `tools/**` không import `server/**` ngoài `server/api-route.ts`; không import `test-harness/**` gốc, `cli/**` gốc, file gốc. **Ngoại lệ có tên:** `tools/<t>/cli/**` được import `composition-root.ts` (Phản biện 4).
- L6. `cli/service/**` (CLI nền tảng) không import `tools/**`, `contexts/**`.
- L7 (DDD, trong mỗi context `C` của tool hoặc nền tảng): `C/domain/**` không import `application/`, `infrastructure/` (của bất kỳ context nào), domain của context khác, `shared/infrastructure/**`, `queries/`, `http/`, `test-harness/`. (Dung nạp lệch đang có: được import **kiểu** từ `shared/ports`, `T/shared/{ports,events}`, `shared/events`; `node:crypto` và `@app/core-translate` không bị xét vì không phải import tương đối.)
- L8. `C/application/**` không import `infrastructure/**` (của bất kỳ context nào, kể cả `shared/infrastructure/**`) và không import context khác.
- L9. Context không import context khác, **trừ** `C/infrastructure/**` → `<C2>/application/*.port.ts` (port đọc, mẫu `TrackingIssueContentReader`). L8 và L9 chỉ áp cho file không phải `*.test.ts` (test tích hợp dựng sqlite thật và seed chéo context); L7 áp cho mọi file.
- L10. `T/queries/**` (không phải `*.test.ts`) không import `infrastructure/` của context; được import `domain/` và `application/` (ADR-0013). Test của read model được dựng adapter sqlite thật (hiện đã thế).
- L11. `packages/core-translate/src/**` không có specifier trỏ vào `apps/` hay `@app/app` (test riêng `packages/core-translate/src/architecture.test.ts`).
- L12. Không còn context của translator ở `contexts/` gốc và không còn `queries/` gốc (khoá kết quả dời).

Mỗi vi phạm in `from → to`, test so với mảng rỗng (như bản web). Test có kiểm "quét được > 300 file và > 1000 import" để không pass rỗng khi glob sai.

### D-8. Ngoại lệ `domain-event.ts` (phát hiện ở bước 3, orchestrator chốt)
`shared/events/domain-event.ts` là hợp `TrackingEvent | TranslationEvent` nên import **kiểu** từ `tools/translator/shared/events/`, trái L1. Giữ nguyên, khai ngoại lệ có tên trong `architecture.test.ts` (chỉ file đó, chỉ tới `tools/translator/shared/events/`). Nợ: đảo phụ thuộc (mỗi tool đăng ký event của mình) khi tool thứ hai phát event; ghi vào "Bổ sung 028b" của ADR-0028 ở bước 10.

### D-7. `app-config.ts` (Câu hỏi 1, đề xuất phương án A)
- **A (đề xuất): giữ nguyên** `shared/infrastructure/app-config.ts` trong 028b; ghi vào ADR-0028 "Bổ sung 028b" là nợ: tách khi tool thứ hai cần khoá trong `config.json` (khi đó làm cơ chế mỗi tool khai báo khối config, `startup.ts` và `cli/service/install-service.ts` ghép). Không vi phạm luật import nào (file không import tool), chỉ lệch về ngữ nghĩa.
- B: tách ngay `ProjectConfigEntry` + schema khoá translator sang `tools/translator/shared/translator-config.ts`, `loadAppConfig` nhận schema từ ngoài; `startup.ts` và `install-service.ts` truyền schema. Chi phí: `cli/service` phải lấy schema qua file gốc hoặc tham số (luật L6), đổi chữ ký mà chưa có tool thứ hai để kiểm thiết kế.

## Acceptance criteria
Story hạ tầng: "người dùng" là người phát triển/agent; hành vi người dùng cuối không đổi và được khoá bằng e2e đã có.

```gherkin
Scenario: AC-1 Hành vi người dùng không đổi
  Given nhánh 028b đã dời xong
  Then `git diff main -- e2e/` rỗng (gồm e2e/specs/**, e2e/specs.lock.json, e2e/support/harness.ts)
  And `pnpm verify` xanh (typecheck → unit → e2e:lock:check → e2e)
  And số e2e chạy bằng số trên main trước khi bắt đầu (ghi ở Workflow log bước 4)
  And số unit test không giảm so với main (chỉ cộng thêm test kiến trúc)

Scenario: AC-2 Không đổi migration, URL API, quyền route, URL harness
  Then `git diff main -- apps/app/src/shared/infrastructure/sqlite/migrations/` rỗng
  And bảng route trong `apps/app/src/server/api-route.test.ts` (method, path, tool, access, thứ tự) không đổi so với main
  And mọi URL `/__test__/*` mà `e2e/support/harness.ts` gọi vẫn trả như trước (routes.test.ts xanh, chỉ sửa import)

Scenario: AC-3 Cây thư mục đúng bản đồ D-1
  Then `apps/app/src/tools/translator/` có `contexts/{tracking,translation,notification,operations}`, `queries/`, `http/`, `shared/{ports,events}/`, `cli/{github-check,translate-issue,toast-check}/`, `test-harness/`
  And `apps/app/src/contexts/` và `apps/app/src/queries/` không còn file nào
  And `apps/app/src/shared/ports/` chỉ còn port `clock`, `unit-of-work`, `setting-store`, `domain-event-publisher`; `shared/events/` chỉ còn `domain-event.ts`
  And `server/`, `cli/service/`, `shared/infrastructure/sqlite/migrations/`, file gốc ở nguyên chỗ

Scenario: AC-4 Giữ lịch sử git của file đã dời
  Given các file được dời bằng `git mv`, mỗi commit dời không gộp sửa nội dung lớn
  Then `git log --follow --oneline apps/app/src/tools/translator/contexts/tracking/domain/tracking-decision.ts` có commit từ trước 028b
  And `git diff -M --name-status main -- apps/app/src` liệt kê các file ở D-1 dạng R (rename), không phải cặp D + A

Scenario: AC-5 Route translator đăng ký từ thư mục của tool
  Then `apps/app/src/server/app.ts` không còn route nào khai `tool: "translator"`; chỉ còn health, middleware, fallback 404, `/__test__`, file tĩnh và lời gọi `registerTranslatorApi(api, deps, currentViewer)`
  And `apps/app/src/tools/translator/http/translator-api.ts` export `registerTranslatorApi` và `TranslatorApiDeps`
  And `GET /api/issues` và `GET /api/backlog` vẫn dùng người xem từ `currentViewer` (test 048 trong app.test.ts xanh)

Scenario: AC-6 Harness tách theo tool, URL không đổi
  Then route `/__test__` riêng translator nằm ở `apps/app/src/tools/translator/test-harness/routes.ts`
  And `apps/app/src/test-harness/routes.ts` chỉ còn `/reset`, `/clock`, `/build-info` và mount route của translator
  And sau `POST /__test__/reset` mọi state trở về mặc định như trước (FakeGitHub rỗng, toast rỗng, đồng hồ mặc định, bảng trống trừ `org:fake/1`, BuildInfo `dev`, không có lần dịch treo)

Scenario: AC-7 Lệnh pnpm và đường dẫn runtime giữ đúng
  Then `pnpm translate-issue`, `pnpm github-check`, `pnpm toast-check`, `pnpm -s service` vẫn là tên lệnh cũ
  And một unit test đọc `package.json` gốc: mọi script dạng `tsx <đường dẫn>` trỏ tới file tồn tại
  And một unit test khẳng định đường dẫn cấu hình mặc định của `translate-issue` là `<repo>/config/claude-cli.local.json` (cùng giá trị với `DEFAULT_CLAUDE_CLI_CONFIG` của `app-config.ts`)
  And các test process (`github-check.process.test.ts`, `translate-issue.process.test.ts`) xanh ở chỗ mới

Scenario: AC-8 Test luật tầng: shared / nền tảng / tool
  Given `apps/app/src/architecture.test.ts`
  Then luật L1–L6 của D-6 đều có test và xanh
  And ngoại lệ duy nhất là `tools/<t>/cli/** → composition-root.ts`, khai báo có tên kèm lý do trong test
  When thêm thử vào một file của `apps/app/src/shared/` dòng `import "../tools/translator/queries/unread.ts"`
  Then test báo đúng một vi phạm dạng `shared/… → tools/translator/queries/unread.ts` (kiểm tay ở bước 9, không commit)

Scenario: AC-9 Test luật DDD trong context và read model
  Then luật L7–L10 của D-6 đều có test và xanh trên code đã dời (L8 và L9 chỉ áp cho file không phải `*.test.ts`; L7 áp mọi file)
  When thêm thử vào một file `…/tracking/domain/*.ts` một import tới `…/tracking/infrastructure/sqlite-tracking-repository.ts`
  Then test báo vi phạm (kiểm tay, không commit)

Scenario: AC-10 core-translate không import apps
  Then `packages/core-translate/src/architecture.test.ts` xanh: không file nào có specifier trỏ vào `apps/` hoặc `@app/app`

Scenario: AC-11 Bộ trích import đáng tin
  Given hàm trích import của test kiến trúc
  Then có unit test với chuỗi mẫu gồm: import tĩnh, `import type`, `export { x } from`, `export * from`, `import("…")` động, import trải nhiều dòng, và một chuỗi `"../x.ts"` nằm trong comment
  And hàm trả đúng 6 specifier, không lấy chuỗi trong comment
  And test kiến trúc fail nếu số file quét được ≤ 300 hoặc số import tương đối ≤ 1000

Scenario: AC-12 Tài liệu sống chỉ đúng chỗ mới, có kiểm tự động
  Then `docs/product/tools/translator/README.md` mục "Thư mục code" và bảng màn hình, bảng context, bảng hệ ngoài ghi đường dẫn mới, bỏ câu "Đường dẫn hiện tại … đổi ở story 028b"
  And `apps/app/src/CLAUDE.md` (bản đồ thư mục, luật phụ thuộc trỏ tới `architecture.test.ts`, mục HTTP API nêu `tools/<tool>/http/` + `register<Tool>Api`, mục Test nêu `shared/testing/` và harness theo tool, mục "Khi thêm…"), `docs/architecture/overview.md`, `docs/architecture/testing-harness.md`, `docs/domain/context-map.md` (cột Vị trí code), `docs/domain/bounded-contexts/{tracking,translation,notification,operations}.md`, `CLAUDE.md` gốc (dòng "port + fake"), `.claude/agents/e2e-writer.md` dùng đường dẫn mới
  And `scripts/docs/doc-paths.test.ts` thêm vào tập kiểm: `docs/architecture/overview.md`, `docs/architecture/testing-harness.md`, `docs/domain/context-map.md`, `docs/domain/ubiquitous-language.md`, `docs/domain/bounded-contexts/*.md`
  And `grep -rnE "apps/app/src/(contexts|queries)/|apps/app/src/cli/(github-check|translate-issue|toast-check)|apps/app/src/shared/ports/(github-gateway|notifier)|apps/app/src/shared/events/(tracking|translation)" CLAUDE.md apps/app/src/CLAUDE.md apps/app/web/CLAUDE.md docs/product docs/architecture/overview.md docs/architecture/testing-harness.md docs/domain .claude` rỗng
  And spec và ADR đã xong (lịch sử) không bị sửa, trừ ADR-0028 (mục "Bổ sung 028b")

Scenario: AC-13 Phiên mới tìm đúng chỗ theo đường dẫn mới (lặp 028a AC-10)
  Given một subagent mới chỉ được dặn "bắt đầu từ CLAUDE.md gốc, đi theo link, không grep toàn repo"
  When giao ba việc giả định (chỉ tìm, không sửa):
    | Việc | Phải tìm ra |
    | B. Thêm điều kiện không bắn toast cho issue đã đóng | docs/product/tools/translator/README.md, apps/app/src/tools/translator/contexts/notification/, docs/domain/bounded-contexts/notification.md, ADR-0016 |
    | C. Thêm một route /api mới cho tool prompt-coach | apps/app/src/CLAUDE.md, apps/app/src/server/api-route.ts, apps/app/src/tools/translator/http/translator-api.ts (mẫu), ADR-0028 (thư mục đích tools/prompt-coach/http) |
    | D. Thêm năng lực /__test__ mới cho translator | apps/app/src/tools/translator/test-harness/routes.ts, e2e/support/harness.ts, docs/architecture/testing-harness.md |
  Then mỗi việc subagent trả đủ các mục; orchestrator ghi kết quả vào Workflow log, thiếu thì sửa docs và chạy lại

Scenario: AC-14 Nhánh adapter thật vẫn chạy (Windows, sau merge)
  Given máy Windows thật đã cài dịch vụ (ADR-0026)
  When user chạy `pnpm -s service deploy` từ bản 028b, rồi `pnpm github-check`, `pnpm toast-check`
  Then dịch vụ chạy lại, `/status` hiện `gh` và Claude CLI như trước khi deploy, `github-check` in kết quả kiểm, toast hiện
  And `pnpm -s service rollback` về bản trước 028b vẫn chạy (migration không đổi nên DB dùng được hai chiều)
```

| AC | Khoá bằng | File / lệnh |
|---|---|---|
| AC-1 | `pnpm verify` + lệnh | `git diff main --stat -- e2e/`; số test so với baseline ở Workflow log |
| AC-2 | unit có sẵn + lệnh | `apps/app/src/server/api-route.test.ts` (bảng không đổi), `apps/app/src/test-harness/routes.test.ts`; `git diff main -- apps/app/src/shared/infrastructure/sqlite/migrations/` |
| AC-3 | unit (L12) + review bằng lệnh | `apps/app/src/architecture.test.ts`; `ls apps/app/src/shared/ports apps/app/src/shared/events apps/app/src/tools/translator` |
| AC-4 | lệnh | `git log --follow …`, `git diff -M --name-status main -- apps/app/src \| grep -c ^R` |
| AC-5 | unit có sẵn + review | `apps/app/src/server/app.test.ts`, `api-route.test.ts`; `grep -n '"translator"' apps/app/src/server/app.ts` rỗng |
| AC-6 | unit có sẵn + e2e có sẵn | `apps/app/src/test-harness/routes.test.ts`; toàn bộ `e2e/specs/` (mỗi test gọi `/reset`) |
| AC-7 | unit (mới) + unit có sẵn | test `package.json` scripts (đề xuất trong `apps/app/src/architecture.test.ts`), test `DEFAULT_CONFIG` cạnh `run-translate-issue.ts`, `*.process.test.ts` |
| AC-8 | unit (mới) | `apps/app/src/architecture.test.ts`; vi phạm giả kiểm tay ở bước 9 |
| AC-9 | unit (mới) | `apps/app/src/architecture.test.ts` |
| AC-10 | unit (mới) | `packages/core-translate/src/architecture.test.ts` |
| AC-11 | unit (mới) | `apps/app/src/architecture.test.ts` (hoặc helper `apps/app/src/architecture/import-graph.ts` + test riêng) |
| AC-12 | unit (docs) + lệnh grep | `scripts/docs/doc-paths.test.ts`; lệnh grep trong AC |
| AC-13 | kịch bản bước 5 | orchestrator chạy subagent, ghi Workflow log |
| AC-14 | thủ công (user, Windows) | ghi kết quả vào Workflow log sau merge |

Không có e2e mới: e2e đã khoá là hợp đồng hành vi, 028b chỉ cần chúng giữ nguyên và xanh. Bước 3 (khoá e2e) của workflow thay bằng test kiến trúc viết trước (TDD, bước 1 kế hoạch).

## Tác động domain
- Thuật ngữ mới: không. `ubiquitous-language.md` dòng "Tool" đã ghi `apps/app/src/tools/<tool>/` (từ 028b).
- Aggregate / invariant / event: không đổi. Kiểu event `ContentChanged`, `TranslationReady`… chỉ đổi thư mục (`tools/translator/shared/events/`).
- Port: không đổi hình dạng. `GitHubGateway`, `Notifier` đổi thư mục sang `tools/translator/shared/ports/`. Thêm khái niệm kỹ thuật `TranslatorApiDeps` / `registerTranslatorApi` (HTTP, không phải domain).
- ADR: sửa ADR-0028 (vẫn Proposed) bằng mục "Bổ sung 028b": cơ chế nối route (D-3), đồ giả chung ở `shared/testing/` (D-4), tách harness (D-5), ngoại lệ CLI → composition root (L5), `app-config.ts` giữ chung tới khi có tool thứ hai cần khoá config (D-7, theo Câu hỏi 1). Không viết ADR mới.
- `docs/domain/context-map.md`, `bounded-contexts/*.md`: chỉ đổi đường dẫn code, làm ở bước docs (sau khi code đã dời, để test đường dẫn xanh).

## UI (nếu có)
Không.

## Ngoài phạm vi
- Web `apps/app/web` (đã theo tool, ADR-0017).
- Tách `composition-root.ts` theo tool, tách `server/app.test.ts` thành test của `tools/translator/http/` (để khi có tool thứ hai).
- Tách `app-config.ts` (nếu user chọn A ở Câu hỏi 1).
- Sửa các lệch DDD đang có (domain import kiểu từ port; `toast-check/main.ts` dựng adapter cụ thể ngoài composition root). Test dung nạp chúng như đang có, không mở rộng.
- Alias import (`#shared/*` qua `package.json#imports`): giảm `../../..` nhưng đổi quy ước import toàn repo; không cần cho mục tiêu story.
- Sửa đường dẫn trong spec/ADR đã xong (lịch sử), như 028a.

## Câu hỏi mở
1. [x] **`app-config.ts`: giữ chung (A) hay tách khoá của translator ngay (B)?** (D-7). ADR-0028 ghi tách; đề xuất **A** vì tách đúng cách cần cơ chế "tool khai báo khối config" mà chưa có tool thứ hai để kiểm, và `cli/service install` (nền tảng) đang kiểm cả file. Chọn A thì ADR-0028 sửa dòng ánh xạ đó thành nợ.
2. [x] **Đóng băng merge backend trong lúc làm 028b?** 028b đụng ~300 file backend. Hôm nay không có nhánh backend nào khác đang mở. Đề xuất: không bắt đầu story backend khác (050, 052, 053…) tới khi 028b merge; story chỉ sửa web/docs thì không sao.
3. [x] **ADR-0028 → Accepted khi 028b merge?** Kèm mục "Bổ sung 028b" (lệch bảng ánh xạ ở D-4, D-7 và cơ chế D-3). Đề xuất: user duyệt Accepted ở bước PR.

Trả lời (user, GATE 1, 2026-12-08): (1) **A** — giữ `app-config.ts` chung, ghi nợ trong ADR-0028; (2) **có** — không bắt đầu/merge story backend khác tới khi 028b merge; (3) **có** — ADR-0028 → Accepted ở bước PR kèm mục "Bổ sung 028b"; (4) **một PR** cho cả 11 bước (orchestrator đã đề xuất tách hai PR sau bước 5, user chọn gộp).

## Cần kiểm chứng
- `import ts from "typescript"` trong file test dưới `apps/app/src` chạy được với Vitest và qua `tsc -p apps/app/tsconfig.json` (gói ở devDependencies gốc, pnpm đặt ở `node_modules` gốc; `typescript` có sẵn kiểu). Kiểm ở bước 1; không được thì dùng regex như bản web + thêm nhánh `import(` (AC-11 vẫn giữ).
- Đường dẫn dài nhất sau dời (~117 ký tự tính từ gốc repo, vd. `apps/app/src/tools/translator/contexts/notification/infrastructure/powershell-toast/powershell-toast-notifier.test.ts`) cộng thư mục release trên Windows vẫn dưới 260: kiểm bằng AC-14 (`service deploy` chép và chạy được).

## Kế hoạch implement
Mỗi bước một commit `refactor(<phạm vi>): … (028b)` (dời) hoặc `test(arch): … (028b)`, chạy `pnpm typecheck && pnpm test` xanh trước khi commit; bước có đụng HTTP/harness chạy thêm `pnpm e2e`. Dời bằng `git mv`, **commit dời tách khỏi commit sửa nội dung lớn** (sửa import là sửa nhỏ, đi cùng commit dời được). Sửa import bằng một script tạm trong scratchpad (không commit): nhận bảng cũ → mới, viết lại mọi specifier tương đối trong `apps/app/src/**/*.ts`, `scripts/**/*.ts`; rồi dựa `pnpm typecheck` bắt phần còn lại. `new URL(…, import.meta.url)` và chuỗi đường dẫn sửa tay theo danh sách ở "Hiện trạng".

0. **Baseline** (không commit): trên `main`, `pnpm verify`; ghi số unit test, số e2e, sha `e2e/specs.lock.json` vào Workflow log.
1. **Test kiến trúc trước** (`test(arch)`): `apps/app/src/architecture.test.ts` với bộ trích import (AC-11), luật L1–L11 viết theo đường dẫn đích (L7–L10 chạy trên `contexts/` hiện tại phải xanh), `packages/core-translate/src/architecture.test.ts` (AC-10), test script `package.json` (AC-7). **L3, L5 và L12 để `it.todo`** vì giữa bước 4 và bước 6 có trạng thái trung gian hợp lệ nhưng trái luật đích (test của context đã dời còn import `FakeGitHub` từ `test-harness/` gốc; harness translator đã dời còn import context ở gốc nếu dời trước). Kiểm: `pnpm test` xanh; thử vi phạm giả thấy đỏ.
2. **Đồ giả chung** (D-4): `git mv` `recording-event-bus`, `clear-storage` (+ test) sang `shared/testing/`; tách `ControllableClock` ra `shared/testing/controllable-clock.ts`. Sửa import (~25 file, gồm `cli/service/testing/*`, `composition-root.ts`). Kiểm: typecheck + test.
3. **Port/event của translator**: `git mv` `github-gateway.port.ts`, `notifier.port(.test).ts`, `testing/github-gateway.contract.ts`, `tracking-events.ts`, `translation-events.ts` sang `tools/translator/shared/{ports,events}/`. Kiểm: typecheck + test (L1 vẫn xanh vì `shared/` không còn chứa chúng).
4. **Bốn context** trong một commit (tránh trạng thái trung gian `contexts/` gốc import `tools/`): `git mv contexts/<ctx> tools/translator/contexts/<ctx>` ×4, sửa import và `import.meta.url` (`claude-cli-config-probe.test.ts`, `run-toast-check.test.ts`, `github-check.process.test.ts` trỏ fake `.mjs`); `fake-gh-setup.ts` tạm vẫn import `test-harness/github-fixture.ts` gốc tới bước 6. Kiểm: typecheck + test + `pnpm e2e`.
5. **`queries/`** → `tools/translator/queries/`. Kiểm: typecheck + test.
6. **Harness translator** (D-1, D-5): dời `github-fixture.ts` sang harness translator trước khi bật L5 (contract test và `fake-gh-setup.ts` còn import nó); `git mv` các file riêng translator sang `tools/translator/test-harness/` (commit dời), rồi commit thứ hai tách `routes.ts` thành route gốc + `translatorHarness`. Kiểm: `routes.test.ts`, `pnpm e2e`.
7. **HTTP** (D-3): tạo `tools/translator/http/translator-api.ts`, chuyển route + schema từ `server/app.ts`, `Deps extends TranslatorApiDeps`. Kiểm: `api-route.test.ts` (bảng không đổi), `app.test.ts`, `pnpm e2e`.
8. **CLI translator**: `git mv cli/{github-check,translate-issue,toast-check} tools/translator/cli/`; sửa `package.json` gốc, `DEFAULT_CONFIG` (`../` thêm 2 cấp) + test AC-7, đường dẫn trong `*.process.test.ts`, `run-toast-check.test.ts`. Kiểm: typecheck + test; chạy `pnpm github-check` / `pnpm translate-issue --help` (hoặc lệnh không cần mạng tương đương) thấy khởi động được.
9. **Bật L3, L5, L12**, chạy lại vi phạm giả AC-8/AC-9 bằng tay (không commit). (Nếu user chọn B ở Câu hỏi 1: tách `app-config.ts` ở bước riêng trước bước này.)
10. **Docs** (`docs(028b)`): theo AC-12; mở rộng tập kiểm của `doc-paths.test.ts`; viết mục "Bổ sung 028b" chính thức vào ADR-0028 theo kết quả GATE 1. Kiểm: `pnpm test` (doc-paths) xanh + lệnh grep AC-12.
11. Orchestrator: `pnpm verify` (AC-1), lệnh AC-2/AC-3/AC-4, kịch bản AC-13. Sau merge: user chạy AC-14 trên Windows.

Rủi ro chính và cách giảm:
- **Đụng mọi import / sót đường dẫn runtime** → script sửa import + `typecheck`; danh sách `import.meta.url` ở "Hiện trạng"; test AC-7.
- **Merge conflict** với nhánh khác → Câu hỏi 2; làm liền một mạch, rebase trước PR.
- **Mất lịch sử git** → `git mv`, commit dời riêng, kiểm AC-4 (`-M` phát hiện rename khi nội dung đổi < 50%; file nhỏ đổi nhiều dòng import có thể rơi dưới ngưỡng: kiểm `--name-status` sau mỗi commit dời, file nào thành D+A thì tách sửa import sang commit sau).
- **Thứ tự `/reset` của harness đổi** → D-5 cố định thứ tự; e2e toàn bộ chạy ở bước 6.
- **Test kiến trúc pass rỗng** → ngưỡng số file/import (AC-11) và vi phạm giả kiểm tay.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-08 | Analyst viết spec draft: 14 AC (8 khoá bằng unit/test có sẵn, 3 bằng lệnh/review, 1 kịch bản subagent, 1 thủ công Windows, 1 `pnpm verify`), Cần UI: không. Phạm vi chỉ backend `apps/app/src` (+ test kiến trúc của core-translate, docs). Đề xuất: cơ chế `registerTranslatorApi(api, deps, viewerOf)` cho route tool; đồ giả chung sang `shared/testing/` (lệch bảng ADR-0028); harness translator tách với `/reset` gọi hook theo thứ tự cố định; ngoại lệ `tools/<t>/cli/** → composition-root.ts`; test luật import bằng Vitest + `ts.preProcessFile`, không thêm dependency; `composition-root.ts` chưa tách. 3 câu hỏi mở (app-config, đóng băng merge backend, ADR-0028 Accepted). Thêm mục "Bổ sung 028b (đề xuất)" vào ADR-0028 |
| GATE 1 | 2026-12-08 | User duyệt spec. Chọn: app-config giữ chung (A); đóng băng story backend khác tới khi 028b merge; ADR-0028 → Accepted ở bước PR; **một PR**. Không UI → bỏ bước 2. Không e2e mới → bước 3 thay bằng test kiến trúc viết trước (bước 1 kế hoạch) |
| Implement bước 1-3 | 2026-12-08 | `749c1bc` test kiến trúc (`apps/app/src/architecture.test.ts` L1-L2, L4, L6-L10 + AC-11 + script `package.json`; L3, L5, L12 `it.todo`; `packages/core-translate/src/architecture.test.ts`); vi phạm giả (shared→queries, domain→infrastructure) thấy đỏ. Bước 2 đồ giả chung sang `shared/testing/`; bước 3 port/event sang `tools/translator/shared/`. Unit 2083 xanh (+3 todo; baseline 2071). Lệch: L8/L9 chỉ áp file không phải test (test tích hợp seed chéo context); `shared/events/domain-event.ts` (hợp event) import kiểu từ `tools/translator/shared/events` nên L1 cần ngoại lệ có tên (spec chưa tính); L2 tạm cho phép `tools/translator/shared/` tới bước 4 |
| Implement bước 4-5 | 2026-12-08 | Bốn context và `queries/` dời vào `tools/translator/` (R 156 + 19, không D+A). Bỏ `TEMP_L2_ALLOWED_PREFIX`. Sửa `import.meta.url` của `claude-cli-config-probe.test.ts` (+2 cấp), FAKE trong `github-check.process.test.ts` và `run-toast-check.test.ts`. Sửa đường dẫn context/queries trong README translator để `doc-paths` xanh (phần docs còn lại để bước 10). Unit 2083 xanh (+3 todo); `pnpm e2e` 183 pass sau bước 4. Ghi nhận quyết định: D-8, L8/L9 bỏ test, ghi chú bước 6 |
| Implement bước 6-8 | 2026-12-08 | Bước 6: dời đồ giả/harness riêng translator (R), rồi tách `routes.ts` thành `translatorHarness` + route gốc (`/reset` đúng thứ tự D-5); `pnpm e2e` 183 pass. Bước 7: `registerTranslatorApi` + `TranslatorApiDeps`/`TranslatorQueries` ở `tools/translator/http/translator-api.ts`, `Deps extends TranslatorApiDeps`, `Queries` là alias; `api-route.test.ts` không đổi; e2e 183 pass. Bước 8: CLI dời, `package.json` và `DEFAULT_CONFIG` (+2 cấp, export, test AC-7); `translate-issue --help` và `github-check` (không tham số) khởi động được. Unit 2084 xanh (+3 todo). Sửa câu AC-9 theo L9 |
| Implement bước 9-10 | 2026-12-08 | Bước 9: bật L3, L5 (ngoại lệ `tools/<t>/cli → composition-root.ts`), L12; vi phạm giả kiểm tay đều đỏ đúng một dòng mỗi cái và đã hoàn tác: `shared/viewer.ts → tools/translator/queries/unread.ts` (L1), `tracking/domain → infrastructure/sqlite-tracking-repository.ts` (L7), `queries/unread.ts → composition-root.ts` và `http/translator-api.ts → test-harness/routes.ts` (L5). Bước 10: docs theo AC-12 (CLAUDE.md gốc, `apps/app/src/CLAUDE.md`, overview, testing-harness, context-map, bounded-contexts, ubiquitous-language, README translator, epics, agents e2e-writer/implementer), mở rộng tập kiểm `doc-paths.test.ts`, ADR-0028 mục "Bổ sung 028b" chính thức (vẫn Proposed). Grep AC-12 rỗng. Unit 2087 xanh, 0 todo |
| Fix review 1 | 2026-12-08 | Khôi phục thân test L2 (vi phạm giả `contexts/x/a.ts → tools/…` thấy đỏ, đã xoá; không còn `it(` thân rỗng); thêm test ngoại lệ L1 của `domain-event.ts` chỉ gồm `import type`; đường dẫn đầy đủ trong `testing-harness.md`; xoá JSDoc trùng ở `translator-api.ts`; prompt-coach README trỏ mẫu `register<Tool>Api` |
| 5 Verify | 2026-12-08 | Orchestrator chạy `pnpm verify` sau fix review: xanh — 2088 unit, lock OK 19 file, 183 e2e. `e2e/` và migrations không đổi so với origin/main |
| 6 Review | 2026-12-08 | Reviewer: 1 must-fix (L2 thân rỗng) + 1 should-fix + 3 nit, đã sửa hết ở 18dd057. AC-4 đạt (7 file mẫu còn lịch sử), AC-13 đạt cả B/C/D |
| 7 PR | 2026-12-08 | Spec done, roadmap ✅, ADR-0028 Accepted (theo GATE 1). AC-14 (Windows: service deploy/rollback, github-check, toast-check) chờ user sau merge |
