# CLAUDE.md: backend (`apps/app/src`)

Quy ước cho process Node (Hono + `node:sqlite` + adapter hệ ngoài). Áp dụng cùng `packages/core-translate` và `packages/ai-core` (riêng hai package đó: **không import gì từ `apps/`**). Quyết định gốc nằm trong `docs/architecture/adr/`. Model, invariant, event: `docs/domain/bounded-contexts/`, `docs/domain/context-map.md`. Tên trong code theo `docs/domain/ubiquitous-language.md`.

## Bản đồ thư mục

```
composition-root.ts   # NƠI DUY NHẤT chọn adapter thật/fake (APP_ADAPTERS), lắp handler event, dựng Queries
startup.ts, lifecycle.ts, main.ts, main-wiring.ts   # khởi động (khoá instance, config, DB), dừng có thứ tự
server/app.ts         # Hono: kiểm Host, CSP, /api/health, gọi register<Tool>Api, /__test__ (chỉ fake), file tĩnh web/dist
server/push/          # luồng đẩy SSE (052, ADR-0037): `GET /api/events` (push-api.ts), PushHub (push-hub.ts: kết nối, lọc người nhận theo quyền, gộp tín hiệu, giữ kết nối 25 giây), route-signals.ts (`afterWrite` của createApiRouter: route ghi 2xx phát tín hiệu theo chủ đề, GET/4xx/5xx không phát), request-rate-meter.ts (request/giây 60 giây cho `/api/status`)
server/api-route.ts   # createApiRouter: đăng ký route /api/* kèm { tool, access } (ADR-0017)
server/viewer.ts      # currentViewer (người xem của request = user:<id> của người dùng hiện tại, 048/029); currentUserId (id số của người dùng hiện tại, 088; `server/app.ts` truyền vào route tool cần ghi người thao tác vào log)
server/tool-catalog.ts  # danh mục tool: APP_TOOL, GRANTABLE_TOOLS, SYSTEM_TOOLS (030)
server/access.ts      # đọc quyền của người dùng hiện tại từ DB mỗi request (030)
server/identity/access-gate.ts  # cổng phân quyền /api/* (030): decideRouteAccess → 403 forbidden
server/identity/      # HTTP nền tảng của danh tính (029): cổng phiên cho /api/* (session-gate.ts), cookie bt_session_<port>, clientAddressOf (địa chỉ socket), identity-api.ts (/api/session, /api/setup, /api/account/password), auth-line.ts (dòng [auth], gồm INVITE_CREATED/INVITE_STOPPED không token)
server/identity/invite-api.ts  # khu Quản trị (058): /api/admin/{grantable-tools,invites,invites/:id/stop} với tool hệ thống `admin` (SYSTEM_TOOLS); `inviteBaseUrl()` do composition root cấp (URL link mời dựng mỗi lần đọc, không lưu); grantable-project-catalog.ts bọc TrackingRepository.listProjects() theo cấu trúc (Identity không import tool)
server/identity/invite-signup-api.ts  # route CÔNG KHAI của link mời (059, ADR-0034): `GET /api/invites/:token` (xem trước), `POST /api/invites/:token/signup` (tạo tài khoản `member`, 201 + cookie phiên); một mã `404 invite_unavailable` cho link sai/dừng/hết hạn; `SignupThrottle` 10 lần/15 phút/địa chỉ; log `INVITE_SIGNUP`/`INVITE_SIGNUP_FAIL`, không token/URL/username/mật khẩu
server/identity/member-api.ts  # màn Thành viên (033): `/api/admin/members*` (list, `PUT :id/access`, `POST :id/lock|unlock|reset-password`, `PUT :id/username`, `PUT :id/role` nâng/hạ admin: 062) với tool hệ thống `admin`; mọi thao tác theo `userId`; `registerMemberApi(api, MemberApiDeps)` (deps dựng ở `wireIdentity`, cả nhánh thật lẫn fake, mật khẩu tạm `CryptoTemporaryPasswords`); `Cache-Control: no-store` cho đặt lại mật khẩu; log `MEMBER_ACCESS_SET`/`ACCOUNT_LOCKED`/`ACCOUNT_UNLOCKED`/`PASSWORD_RESET`/`USERNAME_CHANGED`/`ROLE_CHANGED` (chỉ id) và `LOGIN_FAIL reason=account_locked`
contexts/identity-access/  # context NỀN TẢNG (không thuộc tool nào, không import tools/): tài khoản, mật khẩu scrypt, phiên phía server, thiết lập admin lần đầu, giới hạn đăng nhập sai, link mời (058: Invite, quyền mẫu, token lưu rõ, migration 0015, ADR-0032; 059: `SignUpWithInvite`, `GetInvitePreview`, link nguồn `invite_signup` migration 0017, ADR-0034) (domain/application/infrastructure; ADR-0030, doc docs/domain/bounded-contexts/identity-access.md)
contexts/ai-secrets/  # context NỀN TẢNG Kho bí mật AI (067, ADR-0040): virtual key + base URL https của app (niêm phong qua kernel bí mật `shared/` (087): ngữ cảnh `tokenContext(owner)`, `BASE_URL_CONTEXT` không gian tên `ai`, AAD giữ byte 067, fixture tương thích `infrastructure/testing/sealed-067.fixture.ts`), model + kiểu header theo key; `AiCredentialSource.resolve(owner)` giao bản rõ cho composition root; domain thuần (`parseAiBaseUrl`, `parseAiToken`, `maskAiToken`…), infrastructure (`SqliteAiSecretRepository`, migration 0019); (068) `CheckAiConnection` kiểm thử kết nối qua port `AiGatewayModels` (LiteLLM `GET /v1/models`; adapter `AnthropicApiGatewayModels`, fake `FakeAiGateway`); không import `tools/`, Identity hay `@app/ai-core`, trừ `infrastructure/` (không phải test) được import riêng entry phụ `@app/ai-core/anthropic-api` (L13) (doc docs/domain/bounded-contexts/ai-secrets.md)
server/ai/ai-settings-api.ts  # `/api/admin/ai-settings*` (067): tool hệ thống `admin`, chỉ trả dạng che, `Cache-Control: no-store`, JSON lỗi bắt bằng `.catch`; `registerAiSettingsApi(api, AiSettingsApiDeps)`; (068) `POST …/check` (`write`, zod strict `{ token?, authHeader? }`, gọi `CheckAiConnection` với `c.req.raw.signal`; kết quả kiểm thử luôn 200 + `result`, 400 chỉ cho `invalid_input`/`invalid_token`)
tools/<tool>/         # code của một tool (hiện có: translator, worklog-assistant). Cấu trúc và luật: ADR-0028; hướng dẫn từng tool ở docs/product/tools/<tool>/README.md
  contexts/<ctx>/     # translator: tracking, translation, notification, operations (kiểm môi trường `gh` + Claude CLI + provider AI qua port `AiProviderProbe`, 072; không bảng, không event); worklog-assistant: worklog (088, ADR-0044: địa chỉ Jira trong `SettingStore` khoá `worklog.jiraBaseUrl`, kiểm máy chủ Jira qua port `JiraGateway` ở `tools/worklog-assistant/shared/ports/`, adapter `HttpJiraGateway` ở `infrastructure/jira-http/`; 089: Jira PAT theo người niêm phong qua `SecretCipher` (loại `jira`/`pat`) + liên kết định danh Jira, bảng `worklog_jira_link`/`worklog_jira_pat` (migration 0020), bản rõ PAT chỉ mở trong `application/jira-credentials.ts`, dữ liệu mẫu harness ở `infrastructure/testing/`; luật L17)
    domain/           # thuần: kiểu, invariant, hàm quyết định. Không I/O, không Date.now, không import ngoài domain
    application/      # use case, handler event, worker; *.port.ts khai báo port của context
    infrastructure/   # adapter: sqlite-*-repository, adapter hệ ngoài (gh-cli/, powershell-toast/), testing/ (process giả)
  queries/            # read model cho UI của tool, ghép nhiều context của tool, chỉ đọc (ADR-0013)
  http/<tool>-api.ts  # register<Tool>Api(api, deps, viewerOf, projectScopeOf) + <Tool>ApiDeps: route /api/* của tool (zod schema ở đây)
  shared/{ports,events}/   # port và event dùng trong tool: GitHubGateway, Notifier, TrackingEvent, TranslationEvent
  cli/<lệnh>/         # lệnh pnpm riêng của tool (main.ts mỏng + run-<lệnh>.ts có test)
  test-harness/       # fake riêng tool (FakeGitHub, ScriptedTranslator…) + routes.ts (<tool>Harness: route /__test__ của tool)
shared/               # kernel kỹ thuật mọi tool dùng, không mang nghiệp vụ tool nào
  infrastructure/network-mode.ts  # (032, ADR-0038) NetworkMode (loopback|lan) từ khoá `lan` của config.json, isAllowedHost/hostnameOf, bindAddressOf (127.0.0.1|0.0.0.0), AppAddresses (local() cho toast, share() cho link mời); network-line.ts dựng `[startup] network=…` + `listening on …` (không in host/IP)
  project-scope.ts    # ProjectScope (all | only): phạm vi project truyền từ server vào tool (030)
  seal-aad.ts         # (087, ADR-0043) sealAad: AAD `bt-<namespace>:v1:<field>:<subject>` của ngữ cảnh niêm phong, kiểm dạng (InvalidSealContextError); kernel không biết loại bí mật cụ thể
  ports/              # Clock, UnitOfWork, SettingStore, DomainEventPublisher; (087) SecretCipher (SealContext = loại bí mật + chủ thể), MasterKeyStore
  infrastructure/secrets/  # (087, ADR-0043; mã từ 067) AesGcmSecretCipher, FileMasterKeyStore (`<dataDir>/secrets/ai-master.key`, MỘT khoá chủ cho mọi loại bí mật), InMemoryMasterKeyStore (nhánh fake + harness), masterKeyIdOf. Composition root dựng một kho khoá chủ + một cipher mỗi process (`Deps.secrets`); luật L16 ở architecture.test.ts
  events/             # domain-event.ts (kiểu gốc DomainEvent)
  infrastructure/     # sqlite/ (mở DB, migration, UoW), events/ (bus), logging/ (file log xoay vòng, tee; chỉ nhánh thật), config, data-dir, instance-lock
  testing/            # đồ giả kỹ thuật dùng chung: ControllableClock, RecordingEventBus, clearAllTables
cli/service/          # CLI nền tảng: cài/chạy nền/deploy/rollback (không import tools/, contexts/)
cli/litellm-check/    # CLI chẩn đoán (064): `pnpm -s litellm-check`, gọi LiteLLM qua `@app/ai-core/anthropic-api` (không import trực tiếp `@anthropic-ai/sdk`); main.ts mỏng + run-litellm-check.ts thuần theo deps (`fetch` tiêm được). Chỉ import node built-in, `@app/ai-core/anthropic-api` và file cùng thư mục (luật AC-16 ở architecture.test.ts). Hướng dẫn: docs/spikes/litellm-messages-api.md
cli/ai-check/         # CLI kiểm LiteLLM (072): `pnpm -s ai-check [--data-dir <abs>]`, mở app.db chỉ đọc (không migrate, không tạo khoá chủ), `GET /v1/models` bằng credential đã lưu qua `CheckAiConnection`, in một dòng `ai-check OK|WARN|SKIP|FAIL …` (chỉ mã, tên biến CA/proxy, dấu vân 8 hex); `pnpm diagnose` spawn lệnh này (cả trong task `--scheduler`). main.ts mỏng + run-ai-check.ts thuần theo deps (`fetch` tiêm được) + ai-check-line.ts; testing/seed-ai-store.ts cho test. Chỉ import node built-in, contexts/ai-secrets/, shared/, `@app/ai-core/anthropic-api`, file cùng thư mục (luật L15 ở architecture.test.ts)
cli/user/             # CLI khôi phục (060, ADR-0033): `service user list|reset-password <username> [--yes]`; run-user.ts thuần theo deps, user-database.ts (mở app.db có sẵn, không migrate; phần dùng chung ở shared/infrastructure/sqlite/open-existing-database.ts, 070), user-recovery.ts, main-user.ts (nạp động từ cli/service/main.ts chỉ khi lệnh là `user`). Chỉ import contexts/identity-access/, shared/, cli/service/ (luật L11 ở architecture.test.ts: không tools/, server/, test-harness/, file gốc)
test-harness/         # khung /__test__ (/reset, /clock, /build-info), mount route của tool; chỉ APP_ADAPTERS=fake
  network.ts          # (032) HarnessNetwork + POST /__test__/network: đổi allowlist Host + địa chỉ chia sẻ trong bộ nhớ, KHÔNG đổi bind (app fake luôn 127.0.0.1)
  ai-secrets.ts       # (067) POST /__test__/ai-secrets/master-key { state: lost|corrupt } điều khiển `InMemoryMasterKeyStore`; (068) POST|GET /__test__/ai-secrets/gateway điều khiển/đọc `FakeAiGateway`; `/reset` về khoá rỗng, gateway `{ models: [] }`, bộ đếm 0
  identity.ts         # /__test__/identity/* (admin mặc định fake-user + phiên token cố định, xoá/tạo tài khoản và phiên, ghi đè địa chỉ client; 029)
```

## Luật phụ thuộc (DDD)
Luật được test tự động trong `apps/app/src/architecture.test.ts` (L1-L17; đọc file đó để biết ngoại lệ có tên). Tóm tắt:
- `shared/` không import `tools/`, `server/`, `test-harness/`, `cli/`, file gốc. `tools/<a>` không import `tools/<b>`. `tools/` chỉ import `server/api-route.ts` (không import `test-harness/` gốc, `cli/` gốc, file gốc); ngoại lệ: `tools/<t>/cli/**` được import `composition-root.ts`. `cli/service/` không import `tools/`, `contexts/`. `cli/user/` (L11) chỉ import `contexts/identity-access/`, `shared/`, `cli/service/`. `cli/litellm-check/` chỉ import node built-in, `@app/ai-core/anthropic-api`, file cùng thư mục. `cli/ai-check/` (L15) chỉ import node built-in, `@app/ai-core/anthropic-api`, `contexts/ai-secrets/`, `shared/`, file cùng thư mục. `contexts/ai-secrets/` (L13) không import `@app/ai-core` hay `@anthropic-ai/sdk`; riêng file không phải test dưới `infrastructure/` được import `@app/ai-core/anthropic-api`. `tools/worklog-assistant/` (L17, kể cả test) không import `tools/translator`, `contexts/` gốc, `test-harness/` gốc, `@app/ai-core`, `@anthropic-ai/sdk`; `JiraGateway` chỉ khai ở `tools/worklog-assistant/shared/ports/`, `HttpJiraGateway` chỉ dựng ở `composition-root.ts`; (089) file không phải test của tool không import `shared/infrastructure/secrets/` (nhận `SecretCipher` qua constructor), `JiraConnectionRepository`/`AppAccountNames` chỉ khai ở application của Worklog, bản rõ PAT chỉ mở trong `JiraCredentials` và `whoAmI` bằng PAT đã lưu đi qua nó.
- `domain` → chỉ `domain` của chính context (và kiểu thuần trong `shared/events`, `shared/ports`, `tools/<t>/shared/{ports,events}`; kernel thuần `shared/project-scope.ts` (`ProjectScope`, `inScope`) cũng được import từ domain, vd `issue-scope.ts` của Tracking, 031). `architecture.test.ts` L7 chỉ cấm domain import `shared/infrastructure`, nên không cần danh sách cho phép riêng.
- `application` → `domain` của mình + port (`*.port.ts` của mình, `shared/ports`, `tools/<t>/shared/ports`); không import `infrastructure`.
- `infrastructure` → `application` + `domain` của mình + `shared/infrastructure`. Adapter đọc dữ liệu context khác chỉ qua **port đọc** của context đó (mẫu `TrackingIssueContentReader`, `IssueToastContentReader`).
- Context **không import domain/repository của nhau**. Giao tiếp bằng domain event chứa ID (`tools/<t>/shared/events`), bus đồng bộ trong transaction (ADR-0011). (L8, L9 chỉ áp cho code không phải `*.test.ts`: test tích hợp được seed chéo context.)
- `tools/<t>/queries/` là ngoại lệ chỉ đọc có kiểm soát (ADR-0013): được gọi phương thức đọc của port nhiều context của tool, không import `infrastructure/`, không ghi, không phát event, không chứa quy tắc nghiệp vụ.
- Chỉ `composition-root.ts` biết lớp adapter cụ thể. Nơi khác nhận port qua constructor.

## Viết code

**Domain**
- Kiểu `interface`/`type` với trường `readonly`. Hàm quyết định thuần (`toastDecision`, `trackingDecision`, `retryDecision`) trả giá trị, không ném lỗi cho ca nghiệp vụ dự kiến (dùng union / `null`).
- Thời gian nhận qua tham số (ISO UTC string lấy từ `Clock` ở application), không gọi `new Date()` trong domain.

**Application**
- Lớp có dependency qua constructor `private readonly`. Handler event là arrow property `handle = (event) => …` (để đăng ký vào bus không mất `this`).
- Handler event chạy **trong transaction của bên phát**: chỉ ghi DB, không I/O ngoài, không `await`. Lỗi ném ra để rollback (ADR-0011). Việc chậm (spawn, mạng) đi theo mẫu "ghi hàng pending → worker/dispatcher xử lý ngoài transaction" (ADR-0012, ADR-0016).
- Đọc nhiều bảng cần nhất quán → trong một `UnitOfWork.run`.

**Port**
- File `<tên>.port.ts`. Phương thức đặt tên theo nghĩa nghiệp vụ (`claimNextPending`, `recordIfAbsent`), không lộ bảng/SQL. JSDoc ghi ngữ nghĩa: idempotent?, gọi trong/ngoài transaction?, trả gì khi không có.
- Đồng bộ khi adapter là `node:sqlite`. Bất đồng bộ chỉ cho hệ ngoài thật (gh, claude, powershell).

**Hệ ngoài (ACL)**
- Hệ ngoài mới: **port + fake trong `tools/<tool>/test-harness/` trước, adapter thật sau**. Port có contract test chung chạy cho cả fake và adapter thật (mẫu `tools/translator/shared/ports/testing/github-gateway.contract.ts`).
- Spawn process: `shell: false`, dữ liệu không tin cậy qua stdin (không qua argv), có timeout + kill, không in stderr/nội dung người dùng ra log. Gọi model **chỉ** qua AI core (`packages/ai-core`, ADR-0003, ADR-0039). Toast theo ADR-0016.
- Lỗi hệ ngoài được phân loại thành mã (union string, vd. `ToastErrorCode`, `gh-failure.ts`), không để JSON/stdout của hệ ngoài lọt vào domain.

**Lưu trữ (ADR-0004, ADR-0008)**
- Migration: `shared/infrastructure/sqlite/migrations/NNNN-<tên>.sql`, một chuỗi toàn app. **File đã merge thì không sửa**, chỉ thêm file mới.
- Thời gian lưu dạng ISO UTC lấy từ `Clock`, không dùng `CURRENT_TIMESTAMP`.
- Repository adapter `sqlite-<x>-repository.ts` nằm trong `infrastructure/` của context sở hữu bảng. Context không đọc bảng của context khác.
- Test repository chạy trên SQLite `:memory:` thật (`openAppStorage`), không mock DB.

**Log dòng trạng thái.** Mỗi tiến trình nền in một dòng tiền tố cố định (`[poll]`, `[queue]`, `[translate]`, `[toast]`, `[startup]`, `[open-issue]`, `[load-issue]`, `[check]`, `[projects]`, `[storage]`, `[auth]` (đăng nhập, 029), `[jira]` (worklog-assistant, 088: đặt địa chỉ Jira, kết quả Kiểm tra; 089: lưu/xoá/kiểm PAT, PAT cần nhập lại, gỡ liên kết; chỉ mã và `userId`); ngoài process app: `[service]` do CLI `cli/service/` in, `[launcher]` do `scripts/service/launcher.mjs` ghi vào `service.log`; `[deploy]`, `[rollback]` do CLI `deploy`/`rollback` in; `[user]` do CLI khôi phục `cli/user/` in, chỉ ra stdout, không ghi `app.log`). Bảng ý nghĩa từng tiền tố: `docs/operations/README.md` mục "Dòng trạng thái trong log". Hàm dựng dòng tách riêng (`*-line.ts`) và có test. Không in nội dung issue hay bản dịch.

## HTTP API (`tools/<tool>/http/`, `server/app.ts`)
- Route của tool nằm ở `tools/<tool>/http/<tool>-api.ts`: `register<Tool>Api(api, deps, viewerOf, projectScopeOf)` (mẫu `tools/translator/http/translator-api.ts`); `server/app.ts` chỉ thêm một dòng gọi và truyền `currentViewer`. Tool chỉ import `server/api-route.ts`.
- Route chỉ: parse/validate input (`zod`) → gọi `queries/` (đọc) hoặc use case application (ghi) → trả DTO JSON. Không logic nghiệp vụ, không đọc repository trực tiếp để trả UI.
- **`GET` không bao giờ thay đổi dữ liệu.** Ghi dùng `POST`/`PUT`/`DELETE` riêng.
- **Route `access: "write"` bắt buộc `Content-Type: application/json`** (kiểm trong `createApiRouter`, không tự kiểm ở từng route): thiếu hoặc sai kiểu thì `415 { error: "unsupported_media_type" }` và handler không chạy. Form HTML không gửi được kiểu này mà không preflight CORS (server không trả header CORS), nên đây là cách chặn CSRF rẻ tới khi có auth (ADR-0017 "Để mở"). Client luôn gửi header này kể cả body `{}`; test route ghi phải gửi `content-type: application/json`.
- Lỗi trả JSON `{ error: "<mã_snake_case>" }` với status đúng nghĩa (404 `issue_not_found`, 400 `invalid_input`…). `/api/*` không khớp route nào trả JSON 404 (không rơi xuống `index.html`).
- **Không đổi URL API đã có** (`/api/issues`, `/api/issues/:id`): e2e đã khoá phụ thuộc vào chúng.
- **Mức truy cập route (030, ADR-0031): `read` (luôn `GET`), `self` (thiết lập riêng của chính người gọi: đăng xuất, đổi mật khẩu của mình, project đang xem; không `GET`, bắt buộc JSON, handler chỉ được ghi dữ liệu gắn với người dùng hiện tại), `write` (chỉ admin).** `adminOnly: true` chỉ đi với `read` (route đọc chỉ admin; 061: `GET /api/queue`, `/api/status`, `/api/status/summary`; 031 gắn thêm nếu cần). `createApiRouter` ném lúc dựng khi `self` đi với `GET`, `adminOnly` với `self`/`write`, `public` với `self`, hoặc `tool` ngoài `{"app"} ∪ GRANTABLE_TOOLS ∪ SYSTEM_TOOLS` (`server/tool-catalog.ts`). Cổng phân quyền (`server/identity/access-gate.ts`, bọc cổng phiên) đọc quyền từ DB mỗi request rồi `decideRouteAccess` → `403 { error: "forbidden" }`; thứ tự `401` → `403` → `415` → handler; admin có mọi quyền ngầm định (không hàng quyền). Tool nhận phạm vi project qua tham số `projectScopeOf(c)` của `registerTranslatorApi` (kernel `shared/project-scope.ts`), không import context Identity. Thêm route mới phải chọn đúng mức và cập nhật bảng trong `api-route.test.ts`; không có CLI quản trị tài khoản/quyền (cấp quyền qua link mời 058/059 và màn Thành viên 033).
- **Phát tín hiệu đẩy (052):** route ghi KHÔNG tự phát; `createApiRouter` gọi `afterWrite` (`server/push/route-signals.ts`) sau 2xx của route `write`/`self`. Nguồn nền (poll, hàng đợi dịch) phát tín hiệu qua PushHub sau khi `UnitOfWork.run` trả về, không ghi socket trong transaction. Thêm chủ đề mới: cập nhật bảng D-3 trong spec 052 và `route-signals.test.ts`.
- **Mọi route `/api/*` đăng ký qua `createApiRouter` (`server/api-route.ts`, ADR-0017)**: `api.route("POST", "/api/…", { tool: "translator", access: "write" }, handler)`. Không gọi `app.get/post` thẳng cho `/api/*`. Helper ném lỗi nếu `GET` không phải `read` hoặc `read` không phải `GET`. `api-route.test.ts` kiểm mọi route Hono dưới `/api/` đều có metadata và giữ bảng route hiện tại (thêm route thì cập nhật bảng trong test). Cổng phiên (029, `server/identity/session-gate.ts`) đọc bảng này: route không khai `public: true` (chỉ `tool: "app"`) đòi phiên hợp lệ, không thì `401 unauthenticated`/`setup_required`; người dùng hiện tại gắn vào context để `currentViewer` đọc. Dòng `[auth]` không bao giờ in mật khẩu, token, cookie, hash hay username đã gõ khi thất bại. Lọc theo phạm vi project nằm ở `queries/`, nên không được bỏ qua `queries/` cho dữ liệu UI.
- Giữ middleware kiểm `Host` và CSP cho mọi response (ADR-0014). Allowlist Host = loopback + `lan.hosts` khi chế độ mạng `lan` (032, `deps.networkMode()`), so khớp chính xác; `main.ts` hạ chữ thường header `Host` trước hono (`server/host-header.ts`) vì thư viện từ chối `Host` chữ hoa có cổng bằng 400. Nhánh fake luôn bind `127.0.0.1`.

## Test
- TDD với Vitest, `*.test.ts` cạnh file. Domain: test thuần. Application: fake port. Adapter: hệ ngoài giả ở mức process (`fake-claude-cli.mjs` ở `packages/ai-core`, `fake-gh.mjs`, `fake-powershell.mjs`). Không gọi AI/GitHub/Windows thật trong test.
- Đồ giả kỹ thuật dùng chung nhiều tool (`ControllableClock`, `RecordingEventBus`, `clearAllTables`, `MemorySettingStore` (088, `SettingStore` trong bộ nhớ cho unit test)) ở `shared/testing/`; đồ giả của tool ở `tools/<tool>/test-harness/`.
- Năng lực điều khiển mới cho e2e → thêm vào `tools/<tool>/test-harness/routes.ts` (khung chung `/reset`, `/clock`, `/build-info` ở `test-harness/routes.ts`) và fixture `Harness` (`e2e/support/harness.ts`), cập nhật bảng trong `docs/architecture/testing-harness.md`.
- Không sửa `e2e/specs/**`, không chạy `pnpm e2e:lock` (xem CLAUDE.md gốc).

## Khi thêm…
- **Context mới của một tool:** `tools/<tool>/contexts/<ctx>/{domain,application,infrastructure}`, doc `docs/domain/bounded-contexts/<ctx>.md`, cập nhật `context-map.md`. Context nền tảng (vd Identity/Access cho auth) ở `contexts/<ctx>/` gốc (đã có `identity-access`, 029; không import `tools/`).
- **Tool mới trong shell:** route khai báo `tool: "<id>"`; đặt file theo `tools/<tool>/{contexts,queries,http,shared,cli,test-harness}`, thêm `register<Tool>Api` trong `http/` và một dòng gọi trong `server/app.ts`, harness `<tool>Harness` mount trong `test-harness/routes.ts`. Luật và lý do: ADR-0028. Hướng dẫn tool: `docs/product/tools/<tool>/README.md`.
