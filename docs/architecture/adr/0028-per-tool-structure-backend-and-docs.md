# ADR-0028: Cấu trúc theo tool cho backend và docs, luật import tool / shared

- Trạng thái: Accepted (user duyệt ở GATE 1 của 028b, 2026-12-08)
- Ngày: 2026-12-08
- Liên quan: story 028a (`docs/features/028a-claude-md-navigation/spec.md`, định nghĩa), 028b (thực hiện phần backend), ADR-0017 (shell nhiều tool phía web, metadata `{ tool, access }`; mục "Tách server theo tool"), ADR-0008 (một chuỗi migration toàn app), ADR-0011 (bus event đồng bộ), ADR-0013 (read model `queries/`), epic `docs/product/epics/platform.md` (M1, "ADR cần viết" mục 1)

## Bối cảnh
- Web đã theo tool từ ADR-0017: `apps/app/web/src/{app,tools/<tool>/features,shared}`, chiều import `app → tools → shared`, kiểm bằng `apps/app/web/src/architecture.test.ts`.
- Backend vẫn phẳng: `apps/app/src/{contexts/<ctx>,queries,shared,server,cli,test-harness}`. Mọi context hiện có (tracking, translation phía app, notification, operations) chỉ phục vụ tool translator, nhưng không có gì trong cây thư mục nói điều đó. ADR-0017 hẹn tách server theo tool "khi tool thứ hai có story thật"; epic platform (GATE 0, user) kéo việc này lên làm trước mọi story auth / AI core / prompt-coach để không phải dời file hai lần.
- Tool thứ hai đã có lộ trình (`docs/product/tools/prompt-coach/`, context Coaching từ story 039). Platform sẽ thêm context dùng chung: Identity & Access (029), AI (034).
- Docs: `docs/features/` đánh số `NNN` **chung toàn repo** (story platform 028–035, prompt-coach 036–047 dùng chung dãy số); skill `/feature`, `/bugfix`, `/roadmap` và các agent hard-code `docs/features/`, `docs/product/roadmap.md`, `docs/domain/`. Spec và ADR cũ tham chiếu đường dẫn bằng chữ (khoảng 70 chỗ tới `docs/features/`, 24 tới `docs/domain/`).
- `e2e/specs.lock.json` khoá theo đường dẫn file: dời `e2e/specs/` buộc re-lock.

## Quyết định

### 1. Định danh tool là một chuỗi duy nhất dùng ở mọi nơi
`<tool>` (vd. `translator`, `prompt-coach`) đồng thời là: `ToolDefinition.id` (web), giá trị `tool` trong metadata route (`createApiRouter`), tên thư mục `apps/app/web/src/tools/<tool>/`, `apps/app/src/tools/<tool>/`, `docs/product/tools/<tool>/`, và tiền tố query key web.

### 2. Cấu trúc đích backend (`apps/app/src`, 028b thực hiện)

```
main.ts, startup.ts, lifecycle.ts, main-wiring.ts   # lắp ráp process (tương đương web app/)
composition-root.ts      # vẫn là NƠI DUY NHẤT chọn adapter thật/fake; được gọi hàm lắp ráp của từng tool
server/                  # Hono app, kiểm Host, CSP, createApiRouter, file tĩnh, mount /__test__ (dùng chung)
contexts/<ctx>/          # bounded context của NỀN TẢNG, mọi tool dùng (sau 028b: rỗng; 029 identity-access, 034 ai)
shared/                  # kernel kỹ thuật không mang nghiệp vụ của tool nào
  ports/                 #   Clock, UnitOfWork, SettingStore, DomainEventPublisher
  events/                #   kiểu gốc DomainEvent
  infrastructure/        #   sqlite/ (+ migrations/ một chuỗi toàn app), events/ (bus), logging/, data-dir, instance-lock, build-info, app-config
cli/service/             # CLI của nền tảng (chạy nền, deploy, rollback)
test-harness/            # mount /__test__, reset, đồng hồ; phần riêng tool có thể nằm trong tools/<tool>/test-harness/
tools/<tool>/
  contexts/<ctx>/{domain,application,infrastructure}
  queries/               # read model cho UI của tool (ADR-0013)
  http/                  # đăng ký route /api/* của tool qua createApiRouter
  shared/                # port + kiểu event dùng chung giữa các context CỦA TOOL (vd. GitHubGateway, Notifier, tracking-events)
  cli/<lệnh>/            # lệnh riêng của tool
  test-harness/          # fake + route /__test__ riêng của tool (tuỳ chọn)
```

Ánh xạ cho translator (028b):

| Hiện tại | Đích |
|---|---|
| `contexts/{tracking,translation,notification,operations}` | `tools/translator/contexts/…` (operations kiểm `gh` + Claude CLI, phục vụ `/status` của translator; kiểm LiteLLM sau này là của nền tảng) |
| `queries/` | `tools/translator/queries/` |
| route translator trong `server/app.ts` | `tools/translator/http/` |
| `shared/ports/{github-gateway,notifier}.port.ts` (+ `testing/`), `shared/events/{tracking,translation}-events.ts` | `tools/translator/shared/{ports,events}/` |
| `cli/{github-check,translate-issue,toast-check}` | `tools/translator/cli/` (đường dẫn script trong `package.json` gốc đổi theo, tên lệnh `pnpm` giữ nguyên) |
| `shared/infrastructure/app-config.ts`: phần cấu hình project (`ProjectConfigEntry`, `statusField`, khoá `project`/`projects`) | `tools/translator/` (vd. `tools/translator/shared/project-config.ts`); phần kernel giữ chung trong `shared/infrastructure/` (dataDir, đọc `config.json`, port, …) |
| `test-harness/`: file riêng translator (`fakes.ts` gồm FakeGitHub, `github-fixture.ts`, `harness-projects.ts`, `scripted-translator.ts`, `scripted-claude-cli-probe.ts`, `fake-github.test.ts` và route `/__test__` riêng translator như nạp issue, `translator/outputs`) | `tools/translator/test-harness/` |
| `test-harness/`: phần chung (mount `/__test__` gốc, `routes.ts` khung, `clear-storage`, `recording-event-bus`, `harness-build-info`, clock) | **giữ chung** ở `test-harness/` |
| `shared/infrastructure/sqlite/migrations/` | **giữ nguyên** (một chuỗi toàn app, ADR-0008) |
| `packages/core-translate` | **giữ nguyên** (dùng chung với tool dịch chat bên ngoài) |
| `e2e/specs/` | **giữ nguyên** (không re-lock) |

Quy tắc chỗ đặt: chỉ một tool dùng → trong `tools/<tool>/`; ≥ 2 tool dùng → đưa xuống `shared/` (kỹ thuật) hoặc `contexts/` (nghiệp vụ nền tảng). Giống luật web "cần dùng chung giữa các tool thì đưa xuống `shared/`".

### 3. Luật import backend (028b viết test kiến trúc, mẫu `apps/app/web/src/architecture.test.ts`)
- `shared/**` không import `tools/**`, `contexts/**`, `server/**`, `test-harness/**`, file gốc (`composition-root.ts`, `main*.ts`, `startup.ts`, `lifecycle.ts`).
- `contexts/**` (nền tảng) không import `tools/**`.
- `tools/**` không import `contexts/**`: tool dùng năng lực nền tảng (người đang đăng nhập, gọi LLM) chỉ qua port khai báo trong `shared/ports`, adapter nối ở `composition-root.ts`. Test kiến trúc kiểm được luật này.
- `tools/<a>/**` không import `tools/<b>/**`, `server/**` (ngoài `server/api-route.ts` để đăng ký route), `test-harness/**`, file gốc.
- Bên trong một tool và một context: luật DDD hiện có giữ nguyên (`apps/app/src/CLAUDE.md`, mục "Luật phụ thuộc").
- `packages/core-translate` không import `apps/**` (giữ).
- Chỉ file gốc, `server/` và `test-harness/` được import nhiều tool để lắp ráp.
- Hình dạng cụ thể của các port nền tảng (người đang đăng nhập, gọi LLM): quyết định chi tiết ở ADR của 029 / 034.

### 4. Docs
- **Hướng dẫn tool** `docs/product/tools/<tool>/README.md`: điểm vào duy nhất cho người/agent sửa tool đó (nghiệp vụ, context, thư mục code web + backend, e2e, lệnh riêng, bảng kiểm Windows, bẫy đã biết, ADR liên quan). Không chứa danh sách story theo thời gian.
- Vision của tool ở `docs/product/tools/<tool>/vision.md`. Vision translator dời từ `docs/product/vision.md` (git mv); `docs/product/README.md` là trang chỉ mục cấp app (danh sách tool, epic, sổ story).
- **Giữ toàn cục** (không chia theo tool): `docs/features/NNN-slug/` (số chung toàn repo; spec ghi `Tool:`), `docs/product/roadmap.md` (sổ đăng ký mọi story; tool/epic có thể có roadmap chi tiết riêng), `docs/domain/` (bounded context là đơn vị; `context-map.md` ghi tool sở hữu mỗi context), `docs/architecture/adr/` (số chung), `docs/spikes/`, `docs/operations/`.
- `CLAUDE.md` gốc chỉ điều hướng + luật bắt buộc + lệnh chung + workflow; không liệt kê story hay trạng thái.

## Hệ quả
- Story sau (029+, 036+) đặt file theo cấu trúc này; agent tìm đường từ `CLAUDE.md` gốc → hướng dẫn tool.
- 028b đụng gần như mọi import của backend và `package.json` gốc; nhánh song song sửa backend (048, 050…) phải rebase. Không đổi hành vi, không đổi migration, không đổi URL.
- Docs giữ toàn cục nên skill/agent và link trong spec/ADR cũ không gãy; đổi lại, lọc "story của translator" phải qua hướng dẫn tool hoặc dòng `Tool:` của spec chứ không qua thư mục.
- `composition-root.ts` (653 dòng) có thể tách hàm lắp ráp theo tool nhưng quyền chọn adapter thật/fake vẫn chỉ ở đó.
- **Việc để mở cho 028b:** 028b phải chốt cơ chế nối route của tool: `tools/<tool>/http/` export gì (vd. một hàm đăng ký nhận `createApiRouter` và các dependency) và `server/app.ts` / composition root gọi ra sao. Hiện mọi route `/api/*` viết inline trong `server/app.ts`, nên chưa có mẫu để tool thứ hai theo.

## Bổ sung 028b (đã thực hiện; spec `docs/features/028b-per-tool-backend-structure/spec.md`)
Bảng ánh xạ ở mục 2 được thực hiện với các điều chỉnh sau (D-* là mã quyết định trong spec 028b):
- **Nối route của tool (D-3, đóng "Việc để mở cho 028b"):** `tools/<tool>/http/<tool>-api.ts` export `interface <Tool>ApiDeps` và `register<Tool>Api(api: ApiRouter, deps, viewerOf: (c) => ViewerId)`; `server/app.ts` gọi sau `GET /api/health`, trước fallback 404. Người xem truyền vào bằng tham số nên tool vẫn chỉ import `server/api-route.ts`. `Deps` của composition root `extends` kiểu deps của tool. Mẫu: `tools/translator/http/translator-api.ts`; `api-route.test.ts` không đổi là bằng chứng không đổi URL, quyền, thứ tự.
- **Đồ giả kỹ thuật dùng chung (D-4)** (`ControllableClock`, `RecordingEventBus`, `clearAllTables`) ở `shared/testing/` thay vì `test-harness/` như bảng ánh xạ: test của tool import chúng mà không phạm luật "tools không import `test-harness/**`".
- **Harness theo tool (D-5):** `tools/<tool>/test-harness/routes.ts` export `<tool>Harness(deps)` trả `{ routes, resetBeforeStorage, resetAfterStorage }`; `test-harness/routes.ts` gốc giữ `/reset`, `/clock`, `/build-info`, gọi hook theo thứ tự cố định và mount route của tool; URL `/__test__/*` không đổi.
- **Ngoại lệ có tên (L5):** `tools/<tool>/cli/**` được import `composition-root.ts` (CLI là điểm vào process như `main.ts`; vẫn chỉ composition root biết adapter cụ thể).
- **`shared/infrastructure/app-config.ts` (D-7, phương án A):** giữ chung; mọi khoá hiện có là của translator nhưng `startup.ts` và `cli/service/install-service.ts` (nền tảng) cùng kiểm file. **Nợ:** khi tool thứ hai cần khoá trong `config.json`, thêm cơ chế tool khai báo khối config, `startup.ts` và `cli/service` ghép.
- **Ngoại lệ `shared/events/domain-event.ts` (D-8):** `DomainEvent` là hợp mọi event nên import **kiểu** từ `tools/translator/shared/events/`, trái L1; khai ngoại lệ có tên trong `architecture.test.ts`. **Nợ:** đảo phụ thuộc (mỗi tool đăng ký event của mình) khi tool thứ hai phát event.
- **Phạm vi luật DDD trong test:** L8 (`application` không import `infrastructure`) và L9 (context không import context khác, trừ port đọc) chỉ áp cho file không phải `*.test.ts`, vì test tích hợp dựng sqlite thật và seed chéo context. L7 (domain) áp mọi file.
- **Test luật import:** `apps/app/src/architecture.test.ts` (Vitest, trích import bằng `ts.preProcessFile` của gói `typescript` đã có, không thêm dependency; L1-L12) + `packages/core-translate/src/architecture.test.ts`.
- **Composition root** giữ một file, chỉ sửa import; tách wiring theo tool khi tool thứ hai cần (039).
- **Tool hệ thống `admin` (058, ADR-0032):** tool thuộc nền tảng, không có thư mục `tools/admin/`: backend ở `contexts/identity-access` + `server/identity/invite-api.ts` (route `tool: "admin"`, `SYSTEM_TOOLS` ở `server/tool-catalog.ts`), web ở `apps/app/web/src/app/admin/`.

## Phương án đã cân nhắc
- **Mỗi tool một package** (`packages/translator-app`…): tách cứng nhất, nhưng phải tách cả composition root, harness, build; epic đã loại khỏi phạm vi.
- **Dời cả `docs/features/` và `docs/domain/` vào thư mục tool:** đối xứng nhưng số `NNN` chung toàn repo, story platform không thuộc tool nào, skill/agent hard-code đường dẫn, ~100 tham chiếu trong spec/ADR cũ gãy. Lợi ích điều hướng đạt được bằng hướng dẫn tool + chỉ mục.
- **Đặt context nền tảng ở `platform/contexts/`** thay vì `contexts/` gốc: tên tự giải thích hơn nhưng thêm một khái niệm thư mục thứ ba cạnh `shared/`; **đã loại**: user chọn `contexts/` gốc (2026-12-08, 028a).
- **Giữ backend phẳng tới khi có tool thứ hai** (định hướng cũ của ADR-0017): rẻ hôm nay nhưng 029/034/039 sẽ đặt file vào cây phẳng rồi phải dời lần hai.
