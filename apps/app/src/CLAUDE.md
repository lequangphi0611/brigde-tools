# CLAUDE.md: backend (`apps/app/src`)

Quy ước cho process Node (Hono + `node:sqlite` + adapter hệ ngoài). Áp dụng cùng `packages/core-translate` và `packages/ai-core` (riêng hai package đó: **không import gì từ `apps/`**). Quyết định gốc nằm trong `docs/architecture/adr/`. Model, invariant, event: `docs/domain/bounded-contexts/`, `docs/domain/context-map.md`. Tên trong code theo `docs/domain/ubiquitous-language.md`.

File này chỉ ghi **luật**, có giới hạn độ dài được test (`scripts/docs/doc-paths.test.ts`). Chi tiết theo file, route, bảng, story: `docs/architecture/backend-reference.md`; sửa vùng nào thì tìm tên file hoặc symbol của vùng đó ở đấy trước. Không ghi lịch sử story vào đây.

## Bản đồ thư mục

```
composition-root.ts   # NƠI DUY NHẤT chọn adapter thật/fake (APP_ADAPTERS), lắp handler event, dựng Queries
startup.ts, lifecycle.ts, main.ts, main-wiring.ts   # khởi động, dừng có thứ tự
server/               # Hono: app.ts (Host, CSP, health, file tĩnh), api-route.ts (createApiRouter), tool-catalog.ts, viewer.ts
  identity/           # cổng phiên, cổng phân quyền, route tài khoản, link mời, Thành viên
  push/  ai/  whats-new/  monitoring/  messaging/   # đẩy SSE; AI và key; Có gì mới; số đo; tin nhắn
contexts/<ctx>/       # context NỀN TẢNG, không import tools/: identity-access, ai-secrets, whats-new, monitoring, messaging
tools/<tool>/         # translator, worklog-assistant, todo, slack-catchup
  contexts/<ctx>/{domain,application,infrastructure}
  queries/            # read model cho UI, chỉ đọc (ADR-0013)
  http/<tool>-api.ts  # register<Tool>Api: route /api/* của tool, zod schema
  shared/{ports,events}/   # port và event dùng trong tool
  cli/<lệnh>/         # main.ts mỏng + run-<lệnh>.ts có test
  test-harness/       # fake riêng tool + route /__test__ của tool
shared/               # kernel kỹ thuật: ports/, events/, infrastructure/ (sqlite, bus, log, secrets, backup), testing/
cli/{service,user,ai-check,litellm-check}/   # CLI nền tảng
test-harness/         # khung /__test__, chỉ khi APP_ADAPTERS=fake
```

## Luật phụ thuộc (DDD)
Luật được test tự động trong `apps/app/src/architecture.test.ts` (L1-L21; đọc file đó để biết ngoại lệ có tên). Test đỏ thì sửa code, không nới luật. Tóm tắt (chi tiết từng luật: `docs/architecture/backend-reference.md`, mục "Luật import chi tiết"):
- `shared/` không import `tools/`, `server/`, `test-harness/`, `cli/`, file gốc. `tools/<a>` không import `tools/<b>`.
- `tools/` chỉ import `server/api-route.ts` từ phần gốc; ngoại lệ: `tools/<t>/cli/**` được import `composition-root.ts`.
- `contexts/` gốc không import `tools/`. Mỗi CLI ở `cli/` có danh sách import cho phép riêng (L11, L15, AC-16).
- `@app/ai-core` và SDK Anthropic: tool và context gọi AI qua port của mình, adapter lắp ở `composition-root.ts`; ngoại lệ có tên: `contexts/ai-secrets/infrastructure/` (L13) và CLI chẩn đoán, so sánh.
- Repository khai ở `application/*.port.ts` của context sở hữu; cổng hệ ngoài của tool khai ở `tools/<tool>/shared/ports/`. Mỗi port một adapter thật (ngoài fake), chỉ `composition-root.ts` dựng.
- Bí mật (key AI, PAT, token Slack): nhận `SecretCipher` qua constructor, không import `shared/infrastructure/secrets/`; bản rõ chỉ mở ở **một** file application của context sở hữu (L16, L17, L19).
- `domain` → chỉ `domain` của chính context (và kiểu thuần trong `shared/events`, `shared/ports`, `tools/<t>/shared/{ports,events}`; kernel thuần `shared/project-scope.ts` (`ProjectScope`, `inScope`) cũng được import từ domain, vd `issue-scope.ts` của Tracking, 031; `shared/vn-date.ts` cũng vậy, 147). `architecture.test.ts` L7 chỉ cấm domain import `shared/infrastructure`, nên không cần danh sách cho phép riêng.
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
- Mở `app.db` qua `openDatabase`: nó bật `secure_delete` cho cả kết nối để chữ đã xoá không nằm lại trong file (177, ADR-0004); không tắt cờ này ở kho nào.
- Migration: `shared/infrastructure/sqlite/migrations/NNNN-<tên>.sql`, một chuỗi toàn app. **File đã merge thì không sửa**, chỉ thêm file mới.
- Thời gian lưu dạng ISO UTC lấy từ `Clock`, không dùng `CURRENT_TIMESTAMP`.
- Repository adapter `sqlite-<x>-repository.ts` nằm trong `infrastructure/` của context sở hữu bảng. Context không đọc bảng của context khác.
- Test repository chạy trên SQLite `:memory:` thật (`openAppStorage`), không mock DB.

**Log dòng trạng thái.** Mỗi tiến trình nền in một dòng tiền tố cố định (`[poll]`, `[queue]`, `[jira]`…). Hàm dựng dòng tách riêng (`*-line.ts`) và có test. Chỉ in mã, số đếm, id: không in nội dung issue, bản dịch, mật khẩu, token, cookie, hash, username đã gõ khi đăng nhập thất bại, host nội bộ. Tiền tố mới → thêm vào bảng "Dòng trạng thái trong log" của `docs/operations/README.md`. Tiền tố hiện có và ai ghi: `docs/architecture/backend-reference.md`.

## HTTP API (`tools/<tool>/http/`, `server/app.ts`)
- Route của tool nằm ở `tools/<tool>/http/<tool>-api.ts`: `register<Tool>Api(api, deps, viewerOf, projectScopeOf)` (mẫu `tools/translator/http/translator-api.ts`); `server/app.ts` chỉ thêm một dòng gọi và truyền `currentViewer`. Tool chỉ import `server/api-route.ts`.
- Route chỉ: parse/validate input (`zod`) → gọi `queries/` (đọc) hoặc use case application (ghi) → trả DTO JSON. Không logic nghiệp vụ, không đọc repository trực tiếp để trả UI.
- **`GET` không bao giờ thay đổi dữ liệu.** Ghi dùng `POST`/`PUT`/`PATCH`/`DELETE` riêng (`ApiMethod`; `PATCH` như `POST`/`PUT`: có thân JSON).
- **Route ghi bắt buộc `Content-Type: application/json`** (chặn CSRF, ADR-0017; `createApiRouter` kiểm, không tự kiểm ở route): sai → `415 unsupported_media_type`. Client và test luôn gửi header này, kể cả body `{}`. Ngoại lệ duy nhất: `PUT`/`DELETE` khai `bodyOptional: true` khi không có thân (ADR-0044).
- **Thân có trần:** khai `maxBodyBytes` ở route rồi đọc bằng `jsonBodyOf(c)`; không tự viết hàm đọc thân có trần.
- Lỗi trả JSON `{ error: "<mã_snake_case>" }` với status đúng nghĩa (404 `issue_not_found`, 400 `invalid_input`…). `/api/*` không khớp route nào trả JSON 404 (không rơi xuống `index.html`).
- **Không đổi URL API đã có** (`/api/issues`, `/api/issues/:id`): e2e đã khoá phụ thuộc vào chúng.
- **Mọi route `/api/*` đăng ký qua `createApiRouter` (`server/api-route.ts`, ADR-0017)**: `api.route("POST", "/api/…", { tool: "translator", access: "write" }, handler)`. Không gọi `app.get/post` thẳng. Thêm route thì chọn đúng mức và cập nhật bảng trong `api-route.test.ts`.
- **Mức truy cập (ADR-0031, ADR-0053):**
  - `read`: luôn `GET`. `adminOnly: true` chỉ đi với `read`.
  - `self`: ghi dữ liệu của chính người gọi. Handler chỉ được ghi dữ liệu gắn với người dùng hiện tại; chủ lấy từ phiên, không từ thân.
  - `scoped`: ghi dữ liệu dùng chung trong phạm vi project được cấp, chỉ tool trong `SCOPED_TOOLS`. **Handler BẮT BUỘC kiểm phạm vi (`projectScopeOf(c)`) trước khi ghi**, ngoài phạm vi trả đúng như "không tồn tại" của route đó (ngoại lệ có tên: thêm board và tự cấp quyền trả `409` riêng, ADR-0055, ADR-0057). Router không kiểm được việc này. Translator đăng ký qua helper `scopedRoute`, không gọi `api.route` với `scoped` trực tiếp.
  - `write`: chỉ admin.
  - `public: true`: route không cần phiên, chỉ `tool: "app"`.
- Thứ tự cổng: `401` (phiên) → `403` (quyền, đọc DB mỗi request) → `415` → handler. Admin có mọi quyền ngầm định.
- Tool nhận phạm vi và người gọi qua tham số (`projectScopeOf`, `requesterOf`, `viewerOf`), không import context Identity. Lọc phạm vi project nằm ở `queries/`: không bỏ qua `queries/` khi trả dữ liệu UI.
- **Tín hiệu đẩy (ADR-0037):** route ghi KHÔNG tự phát, `createApiRouter` phát sau 2xx theo `server/push/route-signals.ts`. Nguồn nền phát qua PushHub **sau** khi `UnitOfWork.run` trả về, không ghi socket trong transaction. Chủ đề mới: cập nhật `route-signals.test.ts` và chọn người nhận (`TopicAudience`) ở composition root.
- Route `scoped` hiện có, người nhận từng chủ đề, điều kiện `createApiRouter` ném lúc dựng: `docs/architecture/backend-reference.md`.
- Giữ middleware kiểm `Host` và CSP cho mọi response (ADR-0014). Allowlist Host = loopback + `lan.hosts` khi chế độ mạng `lan` (032, `deps.networkMode()`), so khớp chính xác; `main.ts` hạ chữ thường header `Host` trước hono (`server/host-header.ts`) vì thư viện từ chối `Host` chữ hoa có cổng bằng 400. Nhánh fake luôn bind `127.0.0.1`.

## Test
- TDD với Vitest, `*.test.ts` cạnh file. Domain: test thuần. Application: fake port. Adapter: hệ ngoài giả ở mức process (`fake-claude-cli.mjs` ở `packages/ai-core`, `fake-gh.mjs`, `fake-powershell.mjs`). Không gọi AI/GitHub/Windows thật trong test.
- Đồ giả kỹ thuật dùng chung nhiều tool (`ControllableClock`, `RecordingEventBus`, `clearAllTables`, `MemorySettingStore` (088, `SettingStore` trong bộ nhớ cho unit test)) ở `shared/testing/`; đồ giả của tool ở `tools/<tool>/test-harness/`.
- Năng lực điều khiển mới cho e2e → thêm vào `tools/<tool>/test-harness/routes.ts` (khung chung `/reset`, `/clock`, `/build-info` ở `test-harness/routes.ts`) và fixture `Harness` (`e2e/support/harness.ts`), cập nhật bảng trong `docs/architecture/testing-harness.md`.
- Không sửa `e2e/specs/**`, không chạy `pnpm e2e:lock` (xem CLAUDE.md gốc).

## Khi thêm…
- **Context mới của một tool:** `tools/<tool>/contexts/<ctx>/{domain,application,infrastructure}`, doc `docs/domain/bounded-contexts/<ctx>.md`, cập nhật `context-map.md`. Context nền tảng ở `contexts/<ctx>/` gốc, không import `tools/`.
- **Tool mới trong shell:** route khai báo `tool: "<id>"`; đặt file theo `tools/<tool>/{contexts,queries,http,shared,cli,test-harness}`, thêm `register<Tool>Api` trong `http/` và một dòng gọi trong `server/app.ts`, harness `<tool>Harness` mount trong `test-harness/routes.ts`. Luật và lý do: ADR-0028. Hướng dẫn tool: `docs/product/tools/<tool>/README.md`.
