# 072 — Kiểm môi trường biết provider: `diagnose` (kể cả `--scheduler`) và trang Tình trạng kiểm provider đang chọn, gọi thử LiteLLM dưới Task Scheduler

- Trạng thái: done
- Tool: translator (trang Tình trạng `/status`, context Operations, bản ghi "lần gọi model cuối" của Translation phía app) + platform (lệnh chẩn đoán mới `ai-check` đọc Kho bí mật AI; `scripts/diagnose`)
- Context: **Operations** (`tools/translator/contexts/operations/`: port mới `AiProviderProbe`, `EnvironmentReport` thêm mục AI, `statusProblems` thêm `ai_api`, dòng `[check]`); **Translation (phía app)** (`EngineRunRecord` thêm `provider`, nit 071); **Kho bí mật AI** (`contexts/ai-secrets/`: dùng lại `GetAiProvider` + `CheckAiConnection` của 068/071, thêm `cause` cho lỗi mạng, `by=system`); read model `StatusQuery`; `composition-root.ts` (adapter `AiProviderProbe`); lệnh mới `apps/app/src/cli/ai-check/`; `scripts/diagnose/` (Node thuần); web `tools/translator/features/status`. Không đổi `packages/ai-core` (chỉ dùng `NETWORK_HINTS`, `classifyNetworkError` có sẵn), không đổi `core-translate`. Không migration
- Cần UI: **có** (trang `/status`: chỉ báo provider đang chọn, khối mới "API (LiteLLM)", ghi chú trên khối Claude CLI khi đang dùng API, khối "Lần gọi model cuối" ghi provider). Mục UI để trống chờ bước design, xem "Yêu cầu cho designer". Wizard (013b) **đề xuất cắt** (Câu hỏi 1)

> **Nguồn:** `docs/product/roadmap.md` dòng 195 (cỡ S–M, phụ thuộc 071); `docs/product/epics/claude-sdk-migration.md` mục 11.3 dòng 427 (cỡ **M**, phụ thuộc 071, "phần wizard vẫn cắt được"), 3.1 T4 ("`pnpm diagnose --scheduler` có mục provider `anthropic-api` + LiteLLM (gồm TLS/CA/proxy, G18) và qua"), 4 (hàng "Kiểm môi trường": `diagnose`, Tình trạng (009), wizard (013b) biết provider + gọi thử LiteLLM), 6.2 G18 ("072: kiểm dưới `diagnose --scheduler`"), G5 dạng cũ (hết hiệu lực, phần còn lại là G18), 11.1 đường găng (… → 071 → 072 ═▶ cổng dùng thật M1), 11.3 dòng 065 (bỏ; "chạy dưới Task Scheduler (thu về TLS/proxy, G18) → 072") và "Cổng dùng thật (M1)" dòng 429, 11.7 (cắt được: "072 phần wizard (013b)"; không nên cắt: "phần `diagnose --scheduler` của 072 (T4, G18)"), 11.8 ("`diagnose --scheduler` qua với provider `anthropic-api` (gồm TLS/CA/proxy) trước cổng dùng thật M1"), Nhật ký replan 2026-12-10 (R3, R5). Spike `docs/spikes/litellm-messages-api.md` ("Hệ quả cho 072": ở terminal laptop công ty `tlsEnv=none proxyEnv=none`, `g18=pass`; dưới Task Scheduler vẫn phải kiểm; "Cần kiểm chứng: `cause=` mà proxy (407, chặn CONNECT) tạo ra"), `docs/spikes/diagnose.md` (bảng `--scheduler`, mục "Kiểm trang tình trạng (009)", bảng kiểm A1–A7 của 068). Spec 009 (Operations, `EnvironmentChecks`, `[check]`, `statusProblems`, `EngineRunRecord`, Phản biện 5 "không dùng lại `diagnose`, chấp nhận trùng có kiểm soát"), 013b (bước Môi trường dùng cùng `EnvironmentDto`), 064 (`litellm-check`, D-3 `kind` → gợi ý, "072 quyết định đưa phần nào vào `diagnose --scheduler`"), 067 (AC-18: `/api/status` không chứa token, URL, host, model, dấu vân), 068 (`CheckAiConnection`, `AiConnectionCheck`, `GET /v1/models`, Câu hỏi 3 "một lần gọi `/v1/messages` để khẳng định model: 069/072 hoặc story sau"), 069 (`classifyNetworkError`, `network=… cause=…`), 070 (mở `app.db` chỉ đọc, credential từ kho key), 071 (setting `ai.provider`, D-9, nit Review: `recordEngineRun` chưa ghi provider; Phản biện 10: job API dùng `maxInputChars`/`timeoutSeconds`/`concurrency` của cấu hình CLI). ADR-0019, ADR-0026, ADR-0040, ADR-0042.

## User story
Là admin chuẩn bị bật "API (LiteLLM)" cho dịch thật (cổng dùng thật M1) rồi để app chạy nền nhiều ngày, tôi muốn `pnpm diagnose` (kể cả `--scheduler`) gọi thử LiteLLM bằng base URL + key đã lưu của app ở terminal **và** trong ngữ cảnh Task Scheduler, và trang Tình trạng cho thấy app đang dịch bằng cách nào và cách đó có dùng được không, để biết trước khi bật (và sau mỗi lần máy khởi động lại) rằng Node tới được LiteLLM qua CA nội bộ/proxy công ty, và khi hỏng thì biết ngay lỗi thuộc loại nào (TLS, DNS, proxy, key, quyền model) mà không lộ key hay URL.

## Hiện trạng (đọc repo ngày 2026-12-11)
- **`scripts/diagnose/index.mjs`** (Node thuần, chạy **trước** `pnpm install`, M0): `os/node/node:sqlite/gh/pnpm`, GitHub + Projects v2, `claude -p` thật (`checkClaude`, tốn quota, 8–154 s), `--scheduler` tạo task tạm (`Register-ScheduledTask`, principal `Interactive`/`Limited`, action `node <index.mjs> --only-claude --out <tmp> --config …`), chờ `SCHED_DONE`, in lại các dòng với tiền tố `[sched]`, tự xoá task. Lượt trong task chỉ chạy `checkClaude` (+ toast). Không biết gì về provider, Kho bí mật AI hay LiteLLM. Không mở `app.db` thật (chỉ thử WAL trên file tạm).
- **`pnpm -s litellm-check`** (064, `apps/app/src/cli/litellm-check/`): gọi LiteLLM bằng key **nhập tay** (lời nhắc ẩn) + base URL qua argv, `/v1/models` + `/v1/messages` (tốn token), in `env … tlsEnv= proxyEnv= systemCa= hash=`, `network=<kind> cause=<mã>`, `hint`. Không đọc kho key, không chạy được không người dưới Task Scheduler (cần nhập key).
- **Kiểm thử kết nối 068** (`CheckAiConnection`, `POST /api/admin/ai-settings/check`): `GET /v1/models` bằng base URL + key **đã lưu** (`source: saved`), timeout 15 s, không tốn token, kết quả là mã (`ok` + `modelListed`, `base_url_not_set|…|key_needs_reentry`, `key_rejected` 401, `access_denied` 403, `not_found`, `rate_limited`, `gateway_error`, `bad_response`, `unreachable` + `GatewayUnreachable` = `NetworkFailureKind` của 064 **không có `cause`**), log `[ai-secrets] CHECK by=<userId> source=… result=… [status=…] [reason=…] models= listed= ms=`. Port `AiGatewayModels`, fake `FakeAiGateway` điều khiển bằng `POST /__test__/ai-secrets/gateway`, đếm bằng `GET /__test__/ai-secrets/gateway`.
- **Provider 071**: `GetAiProvider.read()` → `{ provider: "claude-cli" | "anthropic-api", api: { available } }`, setting `ai.provider`. Job API dùng cấu hình Claude CLI cho `maxInputChars`, `timeoutSeconds`, `concurrency` (cấu hình CLI hỏng → job API cũng `not_configured`).
- **Trang Tình trạng 009** (`/status`, chỉ admin từ 061): `EnvironmentChecks` chạy song song `gh` + `ClaudeCliProbe` (cấu hình + `--version`), giữ kết quả trong bộ nhớ, chạy một lần khi khởi động (nhánh thật) và khi "Kiểm lại" (`POST /api/status/checks`), in `[check] gh=… claude=…`. `StatusView.environment = { state, checkedAt, ghHost, github, claudeCli, claudeCliConfigPath }`. `statusProblems`: `github | claude_cli | poll_failed | poll_overdue | engine_failed`. Khối "Lần gọi Claude cuối" đọc `EngineRunRecord { at, outcome }` (`translation.lastEngineRun`), **chưa ghi provider** (nit 071) nên lần chạy API hiện như lần gọi Claude CLI, và gợi ý theo mã đang viết cho Claude CLI.
- **Wizard 013b**: bước Môi trường chỉ có ở `/onboarding` (chưa có project nào; `/projects/new` không có bước này), hàng `wizard-env-github` + `wizard-env-claude` đọc cùng `EnvironmentDto`; Claude lỗi chỉ cảnh báo.
- **E2e đã khoá liên quan:** 009 (testid `status-claude*`, `status-engine-last`/`status-engine-outcome`, "Chưa gọi lần nào", `nav-status-alert`), 013b (`wizard-env-*`), 067 AC-18 (`/api/status`, `/api/status/summary` không chứa token, đoạn giữa token, URL, host, **model**, **dấu vân 8 hex**), 061 (`/api/status*` chỉ admin). Không assert nguyên dạng JSON của `/api/status`.
- **App chạy nền bằng Task Scheduler** (020a, ADR-0026): launcher `node --import tsx <release>\apps\app\src\main.ts`, cwd `<release>\apps\app`, env = env của task + bù `APPDATA`/`LOCALAPPDATA` + **`service.json.env`** (vd. `GH_HOST`). Bản cài có `node_modules` (kể cả `tsx`).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng, đúng chỗ trên đường găng.** 072 là bước cuối trước cổng dùng thật M1; nhận phần Task Scheduler của 065 (G18). Ranh giới: 064 = phép thử ở terminal bằng key nhập tay (có `/v1/messages`); 068 = nút "Kiểm thử" trên trang Cài đặt AI; 072 = kiểm **bằng credential đã lưu, không người, trong ngữ cảnh Task Scheduler** + trang Tình trạng biết provider. 072 không đổi cách dịch, không đổi trang Cài đặt AI.
2. **Bản thân app đã chạy dưới Task Scheduler.** Khi deploy bằng 020a, mọi lần gọi của app (nút "Kiểm thử" 068, job dịch, kiểm môi trường lúc khởi động) đã chạy trong đúng ngữ cảnh của service. Vì vậy bằng chứng G18/T4 **trung thực nhất** là chính app: dòng `[check] … provider=anthropic-api api=OK` trong `app.log` sau mỗi lần service khởi động (D-4) và khối API trên `/status`. `diagnose --scheduler` (task tạm, cùng principal `Interactive`/`Limited`) vẫn có giá trị riêng: chạy được **trước khi** bật radio và trước/không cần cài service, in dòng gõ lại được kèm biến CA/proxy nhìn thấy trong ngữ cảnh Task Scheduler. Nhưng task tạm **không** nhận `service.json.env` và bù `APPDATA`/`LOCALAPPDATA` của launcher → hai ngữ cảnh có thể lệch nếu biến CA/proxy chỉ đặt trong `service.json` hoặc chỉ trong phiên PowerShell (`$env:`). Đề xuất (D-8, Câu hỏi 7): hướng dẫn đặt biến CA/proxy ở **mức user** (`setx`) để terminal, task tạm và service cùng thấy; `diagnose` không đọc `service.json`.
3. **`diagnose` là Node thuần, không đọc được kho key.** Key/base URL nằm mã hoá trong `app.db` (khoá chủ `<dataDir>\secrets\ai-master.key`); setting `ai.provider` cũng ở `app.db`. Viết lại giải mã AES-GCM trong `.mjs` = nhân đôi định dạng niêm phong (rủi ro lệch, khó đảo). Đề xuất (D-6, Câu hỏi 4): lệnh tsx mới `pnpm -s ai-check` (platform, dùng lại `CheckAiConnection` + mở `app.db` chỉ đọc kiểu 070), `diagnose` spawn nó (`node --import tsx`, như launcher) ở terminal và trong task tạm. Hệ quả: **phần AI của `diagnose` cần `pnpm install`**; thiếu thì `ai-check SKIP needs_pnpm_install`, phần còn lại của `diagnose` vẫn chạy không cần cài (giữ ràng buộc M0 cho phần cũ).
4. **"Kiểm provider đang chọn" không đủ cho cổng M1.** Cổng nằm **trước** lần đầu chọn "API (LiteLLM)", lúc đó provider đang chọn là Claude CLI → nếu `diagnose` chỉ kiểm provider đang chọn thì không bao giờ kiểm LiteLLM trước cổng. Đề xuất (D-6, Câu hỏi 5): `diagnose`/`ai-check` in provider đang chọn **và** gọi thử LiteLLM bất cứ khi nào base URL + key đã lưu, dù đang chọn gì. Trang Tình trạng thì đúng story: chỉ kiểm provider đang chọn (Câu hỏi 2); kiểm API trước khi chọn đã có nút "Kiểm thử" 068.
5. **"Gọi thử LiteLLM" là gọi gì.** `GET /v1/models` (068) đủ cho G18 (bắt tay TLS, proxy, DNS, key 401 giống hệt lần gọi dịch, cùng host), không tốn token, có sẵn port + fake + harness. Không khẳng định được model của key được phép (403 chỉ thấy ở `/v1/messages`, 064); thay bằng cảnh báo `modelListed=false` như 068 và tín hiệu thụ động "Lần gọi model cuối". Một lần gọi `/v1/messages` ngắn (tốn token) chạy mỗi lần khởi động/Kiểm lại thì không đáng; `litellm-check` đã có cho việc đó (Câu hỏi 3).
6. **TLS/CA/proxy phân loại bằng cái đã có, không bịa loại "proxy".** `classifyNetworkError` (064/069) chỉ có `tls_untrusted|tls_hostname|tls_expired|dns|refused|reset|timeout|network` + `cause` (mã Node an toàn). Proxy chặn hiện ra dạng `reset`/`timeout`/`network` + `cause`; 064 ghi "Cần kiểm chứng `cause=` của proxy 407". Đề xuất (D-7): (a) `GatewayModelsOutcome.unreachable` thêm `cause` (cộng thêm, adapter 068 đã gọi `classifyNetworkError`), in ở `ai-check` và cuối dòng `[ai-secrets] CHECK`, không lên UI; (b) `ai-check` in **tên** biến CA/proxy có mặt (`tlsEnv`, `proxyEnv`, `systemCa`, như dòng `env` của 064) để so terminal ↔ `[sched]`; (c) gợi ý theo `kind` dùng `NETWORK_HINTS` của AI core (một nguồn). Không thêm `kind` mới.
7. **067 AC-18 (đã khoá) cấm model, dấu vân, đuôi key trên `/api/status`.** Khối API trên trang Tình trạng chỉ được mang mã (`result`, `status` HTTP, `network`), giờ kiểm, cờ `modelListed`; chi tiết (URL che, dấu vân, model) ở trang Cài đặt AI (link). `ai-check` (dòng gõ lại) được in dấu vân 8 hex như `litellm-check env hash=` (068 A3 đã so hai số này) nhưng không in model.
8. **Khối Claude CLI khi đang dùng API.** Theo 071, job API vẫn đọc cấu hình Claude CLI (`maxInputChars`, `timeoutSeconds`, `concurrency`): cấu hình hỏng thì job API `not_configured`. Nhưng `claude.exe` không chạy được (`not_runnable`) thì không ảnh hưởng job API. Đề xuất (D-3, Câu hỏi 8): khi provider = API, khối Claude CLI vẫn hiện và vẫn kiểm (rẻ), kèm ghi chú "không dùng để dịch lúc này; file cấu hình vẫn dùng cho …"; vấn đề `claude_cli` chỉ tính khi `config_problem`. Khi provider = CLI: như 009.
9. **Provider đổi giữa hai lần kiểm.** Kết quả kiểm giữ trong bộ nhớ (009), provider đọc trực tiếp mỗi request. Đổi radio không tự kiểm (009 GATE 1: không tự kiểm khi mở trang; Câu hỏi 13). Trang hiện provider **hiện tại**; khối API "Chưa kiểm" nếu lần kiểm cuối không kiểm API; không phải vấn đề tới khi kiểm.
10. **Nit 071:** "Lần gọi Claude cuối" ghi cả lần chạy API mà không ghi provider. Đề xuất (D-5): `EngineRunRecord.provider` (tuỳ chọn, bản ghi cũ không có), khối đổi tên "Lần gọi model cuối" + "qua Claude CLI / API (LiteLLM)"; gợi ý theo mã tách theo provider (bước design). E2e 009 chỉ kiểm testid + "Chưa gọi lần nào" + mã `timeout` → không re-lock.
11. **Wizard (013b) là phần cắt đầu tiên, và đề xuất cắt luôn.** Bước Môi trường chỉ hiện khi app **chưa có project nào** (`/onboarding`); admin bật API sau cổng M1 thì gần như luôn đã có project. Hàng "Claude CLI" của wizard sai ngữ cảnh khi đang dùng API chỉ ở ca hiếm đó. Dữ liệu D-2 đủ để làm sau nếu cần (Câu hỏi 1).
12. **Cỡ:** roadmap S–M, epic M. Việc: Operations port + kiểu + `statusProblems` + `[check]` (S); adapter + `StatusQuery` + `EngineRunRecord.provider` (S); khối UI trang Tình trạng (S–M); lệnh `ai-check` (S–M: mở DB chỉ đọc, dòng trạng thái, test process); `diagnose` spawn + scheduler + docs (S). **Đề xuất M**, sửa dòng roadmap thành M (khớp epic), ghi "phần wizard cắt". Thứ tự cắt nếu phình: (a) wizard (đã đề xuất cắt); (b) `cause` mới (D-7a) → `ai-check` in `cause=none`; (c) quy tắc `claude_cli` theo provider (D-3) → tính như 009, chỉ thêm ghi chú UI; (d) gợi ý theo mã tách provider ở khối "Lần gọi model cuối" → chỉ thêm provider. **Không cắt:** `ai-check` trong `diagnose --scheduler` (epic 11.7), khối API trên `/status`, AC không lộ bí mật, kiểm lúc khởi động có API (bằng chứng T4).

## Quyết định thiết kế (duyệt GATE 1 ngày 2026-12-11)

### D-1. Port mới của Operations: `AiProviderProbe`
- Operations khai lại kiểu (không import Kho bí mật AI, ADR-0019/ADR-0028; translator không import `contexts/` nền tảng): `AiProviderName = "claude-cli" | "anthropic-api"`.
- `AiApiCheck` (domain Operations, **chỉ mã**):
  - `{ status: "ok", modelListed: boolean }`
  - `{ status: "not_configured", reason: "base_url_not_set" | "base_url_needs_reentry" | "key_not_set" | "key_needs_reentry" }`
  - `{ status: "fail", result: "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error", httpStatus: number }`
  - `{ status: "fail", result: "bad_response" }`
  - `{ status: "fail", result: "unreachable", network: "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network" }`
  Không model, id model, số model, URL, dấu vân, token, `cause`.
- `AiProviderCheck` = `{ provider: "claude-cli" }` | `{ provider: "anthropic-api", api: AiApiCheck }`.
- Port `AiProviderProbe.check(): Promise<AiProviderCheck>` (không ném cho ca dự kiến). Adapter **ở composition root** (như selector của 071): đọc `GetAiProvider.read().provider`; `claude-cli` → trả ngay, **không gọi gateway**; `anthropic-api` → `CheckAiConnection.check({}, "system")` (`source: saved`, timeout 15 s của 068) rồi ánh xạ `AiConnectionCheck` → `AiApiCheck` (bỏ `models`, `truncated`; với `source: saved` 068 luôn trả `modelListed`, phòng trường hợp vắng thì coi `true`).
- Fake: cùng adapter, cùng `GetAiProvider` + `CheckAiConnection` thật trên `FakeAiGateway` + `InMemoryMasterKeyStore` của nhánh fake (không harness mới).

### D-2. `EnvironmentReport`, `EnvironmentChecks`, `StatusView`
- `EnvironmentReport` thêm `ai: AiProviderCheck` (provider **lúc kiểm**). `EnvironmentChecks` chạy song song ba mục: `gh`, Claude CLI (luôn chạy, như 009), `AiProviderProbe`; lưới timeout mục AI 25 s (lớn hơn 15 s của 068); quá giờ → `{ provider: <đọc lại>, api: { status: "fail", result: "unreachable", network: "timeout" } }`; lỗi bất ngờ → `unreachable network`. Vẫn: một lần chạy tại một thời điểm, không bao giờ reject, giữ kết quả trong bộ nhớ.
- `StatusView.environment` thêm (cộng thêm, không đổi trường cũ):
  - `aiProvider: "claude-cli" | "anthropic-api"`: provider **hiện tại**, đọc mỗi request qua hàm do composition root cấp (như `pushMetrics`), không gọi mạng.
  - `aiApi: AiApiCheck | null`: kết quả API của lần kiểm cuối nếu lần đó kiểm API, ngược lại `null`.
  - `aiCheckedProvider: "claude-cli" | "anthropic-api" | null`: provider của lần kiểm cuối (để UI biết "Chưa kiểm cho cách đang chọn").
- `GET /api/status/summary` không đổi dạng (`{ problems }`).
- Đọc trạng thái vẫn không bao giờ kích hoạt kiểm.

### D-3. `statusProblems` biết provider
- Input thêm `aiProvider` (hiện tại) + `ai` của lần kiểm cuối. Vấn đề mới `ai_api`: `aiProvider = anthropic-api` **và** lần kiểm cuối có `ai.provider = anthropic-api` **và** `api.status ≠ ok`. `modelListed = false` **không** là vấn đề (cảnh báo như 068; Câu hỏi 9).
- `claude_cli`: provider hiện tại = `claude-cli` → như 009 (mọi `status ≠ ok`); = `anthropic-api` → chỉ khi `config_problem` (Câu hỏi 8).
- Thứ tự cố định: `github, claude_cli, ai_api, poll_failed | poll_overdue, engine_failed`. Huy hiệu sidebar đếm như cũ.

### D-4. Dòng `[check]` và kiểm lúc khởi động
- `formatCheckLine` **nối cuối** ` provider=<claude-cli|anthropic-api>`; khi `anthropic-api` nối thêm ` api=<OK|OK:model_unlisted|FAIL:not_configured:<reason>|FAIL:<result>[:<httpStatus|network>]>`. Phần `gh=… claude=…` không đổi. Không token, URL, host, model, dấu vân.
- Nhánh thật đã kiểm một lần khi server lên (009) → khi đang dùng API, **mỗi lần service khởi động** có một `GET /v1/models` và một dòng `[check] … provider=anthropic-api api=…` trong `app.log`: bằng chứng T4 "qua nhiều lần khởi động" (Câu hỏi 12).
- Dòng `[ai-secrets] CHECK` của lần kiểm từ `EnvironmentChecks` ghi `by=system` (kiểu `by: number | "system"`); nút 068 giữ `by=<userId>` (Câu hỏi 10).

### D-5. "Lần gọi model cuối" ghi provider (nit 071)
- `EngineRunRecord` thêm `provider?: "claude-cli" | "anthropic-api"` (Translation phía app khai `TranslationProviderId` có sẵn từ 071). Worker ghi provider của engine đã chọn cho lần chạy đó (cả `not_configured` do credential API mất). Store đọc bản ghi cũ không có `provider` → `provider` vắng (không lỗi). `StatusView.lastEngineRun` thêm `provider: … | null`.
- `statusProblems` không đổi cho `engine_failed`.

### D-6. Lệnh `pnpm -s ai-check` và `diagnose`
- **Lệnh** `apps/app/src/cli/ai-check/` (platform; `main.ts` mỏng + `run-ai-check.ts` thuần theo deps + `ai-check-line.ts`), script gốc `"ai-check": "tsx apps/app/src/cli/ai-check/main.ts"`. Không tham số bắt buộc; `--data-dir <đường dẫn>` tuỳ chọn (mặc định như app: `resolveDataDir`, `APP_DATA_DIR`/`LOCALAPPDATA`/fallback).
  - Mở `<dataDir>\app.db` **chỉ đọc, không migrate** (dùng chung helper mở DB có sẵn của 070), đọc `ai.provider` và credential của `app` qua `AiCredentialSource`/`CheckAiConnection` thật với adapter `AnthropicApiGatewayModels`; **không tạo khoá chủ**, không ghi DB, không ghi log file.
  - Gọi `GET /v1/models` khi base URL + key đều `set`, **dù provider đang chọn là gì** (Phản biện 4).
  - In **một dòng trạng thái** + tối đa một dòng `hint`, chỉ mã/số/tên biến/băm:
    - `ai-check OK provider=<id> api=ok listed=<yes|no> models=<n> ms=<n> hash=<8 hex> tlsEnv=<tên,…|none> proxyEnv=<tên,…|none> systemCa=<yes|no> data=<nguồn dataDir>` (`listed=no` → mức `WARN` thay `OK`).
    - `ai-check SKIP provider=<id> api=not_configured reason=<base_url_not_set|key_not_set> …` (chưa cấu hình API).
    - `ai-check FAIL provider=<id> api=<not_configured reason=<…_needs_reentry> | key_rejected status=401 | access_denied status=403 | not_found status=<n> | rate_limited status=<n> | gateway_error status=<n> | bad_response | unreachable network=<kind> cause=<mã|other|none>> ms=… hash=… tlsEnv=… proxyEnv=… systemCa=… data=…`
    - `ai-check hint <NETWORK_HINTS[kind]>` (chỉ với `unreachable`).
    - `ai-check FAIL storage:<db_missing|db_corrupt|schema_outdated|schema_too_new|open_failed> data=<nguồn>` (như 070).
    - `ai-check FAIL bad_args` / `ai-check FAIL data_dir_invalid data=<nguồn>` (exit 2), `ai-check FAIL internal` (exit 1); phía `diagnose`: `ai-check FAIL no_output exit=<n>` (ghi nhận khi implement).
  - Exit: 0 = OK/WARN/SKIP, 1 = FAIL, 2 = tham số sai. Không bao giờ in token, đoạn token, base URL, host, model, id model, đường dẫn (khác 064: không in cả model dạng `claude-*`, cho đơn giản).
  - Luật phụ thuộc mới (L15 ở `architecture.test.ts`; L14 đã là luật Translation của 071): `cli/ai-check/` chỉ import node built-in, `contexts/ai-secrets/`, `shared/`, `@app/ai-core/anthropic-api` (cho `NETWORK_HINTS`), file cùng thư mục; không `tools/`, `server/`, `composition-root.ts`, `test-harness/`.
- **`diagnose`** (`scripts/diagnose`, vẫn Node thuần):
  - Mục mới `checkAi()` sau phần Claude, bỏ qua bằng `--skip-ai`. Tìm `tsx` của repo (`<repo>/apps/app/node_modules/tsx` hoặc `<repo>/node_modules/tsx`); không có → dòng `ai-check SKIP needs_pnpm_install`. Có → spawn `process.execPath --disable-warning=ExperimentalWarning --import tsx <repo>/apps/app/src/cli/ai-check/main.ts`, cwd `<repo>/apps/app`, `shell: false`, timeout 60 s, env của process; in lại nguyên các dòng `ai-check …` (đã an toàn) qua `say` (khoá `ai-check`, mức theo chữ thứ hai; `FAIL` đếm vào số FAIL). Timeout/không spawn được → `ai-check FAIL spawn:<timeout|mã>`. `--raw` in stderr của lệnh con (chỉ tự đọc).
  - `--scheduler`: lượt chạy trong task tạm chạy cả `checkAi()` (sau `checkClaude`) → dòng `[sched] ai-check …`. Arg line của task truyền thêm `--skip-claude` và `--skip-ai` nếu có (Câu hỏi 6): `--scheduler --skip-claude` = chỉ kiểm LiteLLM trong task, không tốn quota Claude, hạn chờ ngắn (chỉ phần AI + biên). `scheduler` vẫn tự xoá task, kể cả khi quá hạn.
  - Không đọc `service.json` (Phản biện 2).

### D-7. Lỗi mạng mang `cause` (cộng thêm, Kho bí mật AI)
- `GatewayModelsOutcome` `unreachable` thêm `cause: string | null` (mã an toàn từ `classifyNetworkError`, `other`, hoặc `null`); `AiConnectionCheck` `unreachable` **không** đổi (không lên UI/HTTP 068). `CheckAiConnection` trả kèm `cause` cho người gọi nội bộ (`ai-check`) và nối ` cause=<…>` cuối dòng `[ai-secrets] CHECK` khi `unreachable`. `FakeAiGateway` trả `cause: null`.

### D-8. Vận hành: biến CA/proxy cho service
- `docs/operations/README.md`: nếu `ai-check` ở terminal OK mà `[sched] ai-check` FAIL `unreachable` → đặt biến ở **mức user** (`setx NODE_EXTRA_CA_CERTS …`, `setx HTTPS_PROXY …` + `NODE_USE_ENV_PROXY=1`, hoặc `NO_PROXY`), đăng xuất/đăng nhập (task đọc env khi chạy), chạy lại `diagnose --scheduler --skip-claude`, rồi `bridge-tools.cmd restart`. Không khuyên `service.json.env` (task tạm của `diagnose` không thấy). Tên biến và cờ Node theo `NETWORK_HINTS` (đã có "Cần kiểm chứng trên Node của máy").
- Thứ tự cổng dùng thật M1 (ghi vào hướng dẫn translator/vận hành): (1) 068 "Kiểm thử" OK trên service; (2) `pnpm diagnose --scheduler --skip-claude` → `ai-check OK` và `[sched] ai-check OK`; (3) 070 parity đạt T1; (4) chọn "API (LiteLLM)"; (5) `bridge-tools.cmd restart` → `app.log` có `[check] … provider=anthropic-api api=OK`; `/status` khối API "Kết nối được".

### D-9. Copy, state, testid → bước design (xem "Yêu cầu cho designer").

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; `URL` = `https://litellm.corp-test.local`, `HOST` = `litellm.corp-test.local`, `TOKEN` = `sk-test-0123456789abcdefWXYZ`, `MODEL` = `corp/Fast-Alias@2` (như 067/068); "đủ cấu hình" = base URL `URL` + key `TOKEN` model `MODEL` đã lưu qua API 067; "chọn API" = `PUT /api/admin/ai-settings/provider { provider: "anthropic-api" }`; "Kiểm lại" = bấm `status-recheck` trên `/status` (fake không tự kiểm khi khởi động); gateway giả đặt bằng `harness.setAiGateway(...)`, đếm bằng `harness.aiGatewayCalls()`. Copy chốt ở bước design; AC kiểm theo `data-testid`, `data-*` và ý chính.

```gherkin
Scenario: AC-1 Mặc định Claude CLI: trang hiện provider, không gọi LiteLLM
  Given app vừa reset, đủ cấu hình nhưng provider vẫn "claude-cli"
  When admin mở /status và bấm "Kiểm lại"
  Then status-ai-provider có data-value="claude-cli" và nhãn "Claude CLI", kèm link tới /admin/ai-settings (status-ai-provider-link)
  And khối Claude CLI (status-claude) như 009, không có ghi chú status-claude-unused
  And không có khối status-ai-api
  And harness.aiGatewayCalls().calls = 0

Scenario: AC-2 Đang dùng API, LiteLLM trả lời: khối API "Kết nối được"
  Given đủ cấu hình, gateway giả trả models [MODEL, "other"], đã chọn API
  When admin mở /status và bấm "Kiểm lại"
  Then status-ai-provider data-value="anthropic-api"
  And status-ai-api có data-state="ok", có giờ kiểm (status-ai-api-checked-at), không có status-ai-api-model-warning
  And harness.aiGatewayCalls().calls = 1
  And nav-status-alert không có

Scenario Outline: AC-3 Đang dùng API, LiteLLM lỗi: mã, gợi ý và huy hiệu
  Given đủ cấu hình, đã chọn API, gateway giả <kịch bản>
  When admin mở /status và bấm "Kiểm lại"
  Then status-ai-api có data-state="fail" data-result="<result>" <thuộc tính thêm>
  And status-ai-api-message hiện, status-ai-api-hint chứa "<trong gợi ý>"
  And nav-status-alert hiện; GET /api/status/summary có "ai_api" trong problems
  Examples:
    | kịch bản                            | result        | thuộc tính thêm         | trong gợi ý          |
    | { status: 401 }                     | key_rejected  | data-http-status="401"  | Cài đặt AI           |
    | { status: 403 }                     | access_denied | data-http-status="403"  | Cài đặt AI           |
    | { unreachable: "tls_untrusted" }    | unreachable   | data-network="tls_untrusted" | NODE_EXTRA_CA_CERTS |
    | { unreachable: "timeout" }          | unreachable   | data-network="timeout"  | HTTPS_PROXY          |
    | { unreachable: "dns" }              | unreachable   | data-network="dns"      | VPN                  |
    | { badResponse: true }               | bad_response  |                         | base URL             |

Scenario: AC-4 Đang dùng API mà credential mất: không gọi LiteLLM, báo cần nhập lại
  Given đủ cấu hình, đã chọn API, rồi khoá chủ giả mất (harness.setAiMasterKey("lost"))
  When admin mở /status và bấm "Kiểm lại"
  Then status-ai-api có data-state="fail" data-result="not_configured" data-reason="base_url_needs_reentry"
  And status-ai-api-hint có link tới /admin/ai-settings
  And harness.aiGatewayCalls().calls = 0; nav-status-alert hiện

Scenario: AC-5 Model của key không có trong danh sách: cảnh báo, không phải vấn đề
  Given đủ cấu hình, đã chọn API, gateway giả trả models ["other"]
  When admin bấm "Kiểm lại" trên /status
  Then status-ai-api data-state="ok" và status-ai-api-model-warning hiện (ý: lần gọi model có thể bị từ chối 403)
  And nav-status-alert không có

Scenario: AC-6 Đổi provider sau lần kiểm: trang theo provider hiện tại, chờ "Kiểm lại"
  Given provider "claude-cli", admin đã bấm "Kiểm lại" trên /status (gateway 0 lần)
  When chọn API (đủ cấu hình, gateway giả trả [MODEL]) rồi tải lại /status
  Then status-ai-provider data-value="anthropic-api"; status-ai-api có data-state="never" (ý "Chưa kiểm, bấm Kiểm lại"); nav-status-alert không có; gateway vẫn 0 lần
  When bấm "Kiểm lại"
  Then status-ai-api data-state="ok"; gateway 1 lần
  When chọn "Claude CLI" (PUT provider claude-cli) rồi tải lại /status
  Then không có khối status-ai-api; status-ai-provider data-value="claude-cli"

Scenario: AC-7 Đang dùng API: Claude CLI không chạy được chỉ là ghi chú, cấu hình CLI hỏng vẫn là vấn đề
  Given đủ cấu hình, đã chọn API, gateway giả trả [MODEL], harness.setClaudeCliProbe({ status: "not_runnable", reason: "not_found" })
  When admin bấm "Kiểm lại" trên /status
  Then status-claude data-state="fail" và có status-claude-unused (ý: không dùng để dịch lúc này; file cấu hình vẫn dùng cho maxInputChars, timeoutSeconds, concurrency)
  And nav-status-alert không có
  When harness.setClaudeCliProbe({ status: "config_problem", code: "config_missing" }) và bấm "Kiểm lại"
  Then nav-status-alert hiện; GET /api/status/summary có "claude_cli"

Scenario: AC-8 "Lần gọi model cuối" ghi provider
  Given đủ cấu hình, provider "claude-cli"
  When dịch một issue (seedIssues → runPoll → runTranslation) rồi mở /status
  Then status-engine-last có data-provider="claude-cli" và status-engine-provider chứa "Claude CLI"
  When chọn API, dịch một issue khác, tải lại /status
  Then status-engine-last có data-provider="anthropic-api" và status-engine-provider chứa "API (LiteLLM)"

Scenario: AC-9 Trang Tình trạng và summary không lộ bí mật
  Given đủ cấu hình, đã chọn API
  When lần lượt với gateway giả trả [MODEL], { status: 401 }, { unreachable: "tls_untrusted" }: bấm "Kiểm lại", đọc GET /api/status và GET /api/status/summary
  Then không response nào chứa TOKEN, "0123456789abcdef", URL, HOST, MODEL, "WXYZ", dấu vân 8 hex của URL
  And /status trên trình duyệt không hiện các chuỗi đó

Scenario: AC-10 statusProblems theo provider (unit)
  Then provider hiện tại anthropic-api + lần kiểm cuối anthropic-api với api ≠ ok → có "ai_api"; api ok (kể cả modelListed false) → không
  And provider hiện tại anthropic-api nhưng lần kiểm cuối là claude-cli (hoặc chưa kiểm) → không "ai_api"
  And provider hiện tại claude-cli → không bao giờ "ai_api", kể cả lần kiểm cuối là anthropic-api lỗi
  And claude_cli: provider claude-cli → mọi claudeCli ≠ ok; provider anthropic-api → chỉ config_problem
  And thứ tự github, claude_cli, ai_api, poll_*, engine_failed; không trùng

Scenario: AC-11 Dòng [check] (unit)
  Then provider claude-cli → "[check] gh=<…> claude=<…> provider=claude-cli" (phần trước provider giữ nguyên như 009)
  And anthropic-api → thêm " api=OK" | " api=OK:model_unlisted" | " api=FAIL:not_configured:<reason>" | " api=FAIL:key_rejected:401" | " api=FAIL:unreachable:tls_untrusted" | " api=FAIL:bad_response"
  And dòng không chứa token, URL, host, model, dấu vân

Scenario: AC-12 EnvironmentChecks có mục AI (unit)
  Then chạy song song gh, Claude CLI, AiProviderProbe; mục AI treo quá lưới timeout → api fail unreachable timeout, hai mục kia không ảnh hưởng
  And probe ném lỗi bất ngờ → api fail unreachable network; run() không bao giờ reject
  And lời gọi chồng dùng chung một lần chạy (probe gọi một lần)
  And current() giữ ai của lần kiểm cuối; reset() về never

Scenario: AC-13 Adapter AiProviderProbe (wiring, nhánh fake và nhánh thật với fetch giả)
  Then provider claude-cli → không gọi gateway, trả { provider: "claude-cli" }
  And anthropic-api → CheckAiConnection(saved) với base URL + key đã lưu; ánh xạ mọi AiConnectionCheck sang AiApiCheck không mang models/truncated/model/URL/token
  And log "[ai-secrets] CHECK by=system source=saved …" đúng một dòng mỗi lần; khi unreachable có " cause=<mã>" (D-7)
  And nhánh thật: lần kiểm khi khởi động với provider anthropic-api in "[check] … provider=anthropic-api api=…" (fetch giả cho GET <URL>/v1/models)

Scenario: AC-14 EngineRunRecord.provider (unit)
  Then worker ghi provider của engine đã chọn cho mọi lần chạy có ghi EngineRunRecord (ok, lỗi, not_configured)
  And store đọc bản ghi cũ { at, outcome } → provider vắng; StatusView.lastEngineRun.provider = null

Scenario: AC-15 Lệnh ai-check (unit runner + test process)
  Given dataDir tạm có app.db đủ migration và khoá chủ file, fetch giả
  Then chưa có base URL → "ai-check SKIP provider=claude-cli api=not_configured reason=base_url_not_set …", exit 0, fetch 0 lần
  And đủ cấu hình, provider claude-cli, fetch trả 200 { data: [{ id: MODEL }] } → "ai-check OK provider=claude-cli api=ok listed=yes models=1 …", exit 0
  And model không có trong danh sách → mức WARN listed=no, exit 0
  And 401 → "ai-check FAIL … api=key_rejected status=401 …", exit 1
  And lỗi mạng có code SELF_SIGNED_CERT_IN_CHAIN → "api=unreachable network=tls_untrusted cause=SELF_SIGNED_CERT_IN_CHAIN" + dòng "ai-check hint …NODE_EXTRA_CA_CERTS…", exit 1
  And khoá chủ mất → "api=not_configured reason=base_url_needs_reentry", exit 1, KHÔNG tạo file khoá chủ mới
  And không có app.db → "ai-check FAIL storage:db_missing data=<nguồn>", exit 1; app.db không bị tạo
  And env có NODE_EXTRA_CA_CERTS và HTTPS_PROXY → tlsEnv=NODE_EXTRA_CA_CERTS proxyEnv=HTTPS_PROXY (chỉ tên)
  And stdout/stderr không chứa TOKEN, đoạn giữa token, URL, HOST, MODEL, đường dẫn dataDir; mtime/size app.db không đổi
  And tham số lạ → exit 2

Scenario: AC-16 diagnose có mục ai-check (unit checks.mjs + test process trên Linux)
  Then không thấy tsx → dòng "ai-check SKIP needs_pnpm_install", không spawn
  And lệnh con in "ai-check FAIL …" → diagnose in lại nguyên văn với khoá ai-check, số FAIL tăng 1, exit 1
  And "ai-check OK/WARN/SKIP …" → không tăng số FAIL
  And --skip-ai → không có dòng ai-check
  And dựng arg line của task tạm: có --skip-claude / --skip-ai khi người dùng truyền
  And lượt --only-claude (trong task) chạy checkAi và ghi dòng ai-check vào file --out trước SCHED_DONE
  And lệnh con quá 60 s → "ai-check FAIL spawn:timeout" và process con bị kill

Scenario: AC-17 Luật phụ thuộc của cli/ai-check (architecture.test.ts, L15)
  Then file không phải test dưới apps/app/src/cli/ai-check/ chỉ import node built-in, contexts/ai-secrets/, shared/, @app/ai-core/anthropic-api, file cùng thư mục

Scenario: AC-18 Kiểm tay trên Windows thật dưới Task Scheduler (user chạy, không chặn merge; bảng ở docs/spikes/diagnose.md)
  Then các bước S1–S8 của mục "Cần kiểm chứng" cho kết quả mong đợi, gồm "[sched] ai-check OK" và "[check] … provider=anthropic-api api=OK" sau ít nhất hai lần khởi động máy
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-9 | e2e | `e2e/specs/072-provider-aware-diagnose.spec.ts` (14 test: AC-1, AC-2, AC-3 ×6 theo `Examples`, AC-4 … AC-9; tên test = tên scenario) |
| AC-10 | unit | `apps/app/src/tools/translator/contexts/operations/domain/status-problems.test.ts` |
| AC-11 | unit | `apps/app/src/tools/translator/contexts/operations/application/check-line.test.ts` |
| AC-12 | unit | `apps/app/src/tools/translator/contexts/operations/application/environment-checks.test.ts` |
| AC-13 | unit (wiring) | `apps/app/src/composition-root.ai-provider-probe.wiring.test.ts` + `contexts/ai-secrets/application/check-ai-connection.test.ts` (dòng CHECK, `cause`) |
| AC-14 | unit | `translation-worker.test.ts`, `setting-engine-run-record-store.test.ts`, `queries/status.test.ts` |
| AC-15 | unit + process | `apps/app/src/cli/ai-check/run-ai-check.test.ts`, `ai-check-line.test.ts`, `ai-check.process.test.ts` |
| AC-16 | unit + process | `scripts/diagnose/checks.test.ts` (describe "diagnose ai-check (072)": hàm thuần `checks.mjs`, `runAiCheckChild` với spawn giả và lệnh con treo thật → `spawn:timeout`, process `index.mjs --only-claude --skip-claude [--skip-ai]` với `APP_DATA_DIR` rỗng) |
| AC-17 | unit | `apps/app/src/architecture.test.ts` (describe "luật lệnh ai-check (072, AC-17; L15)": nhãn L14 đã dùng cho luật Translation của 071) |
| (UI, bổ trợ AC-1…AC-9) | unit web | `apps/app/web/src/tools/translator/features/status/ai-api-labels.test.ts`, `status-labels.test.ts` (logic thuần: state/`data-*`/copy khối API, Claude khi dùng API, "Lần gọi model cuối" theo provider) |
| AC-18 | tay (Windows) | `docs/spikes/diagnose.md` mục "Kiểm provider dưới Task Scheduler (072)" |

Ghi chú cho e2e-writer: không cần route harness mới (`setAiGateway`, `aiGatewayCalls`, `setAiMasterKey`, `setClaudeCliProbe`, `translatorEngineCalls`, `seedIssues/runPoll/runTranslation` đã có). Fake không tự kiểm khi khởi động: luôn bấm "Kiểm lại". Lỗi tải trang/route không đổi so với 009. E2e 009/013b/067/071 hiện có phải xanh không sửa.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm bản draft): **Kiểm provider AI** (`AiProviderProbe`, `AiProviderCheck`, `AiApiCheck`, Operations); **Lần gọi model cuối** (đổi tên hiển thị của "Lần gọi Claude cuối", `EngineRunRecord.provider`); **Lệnh `ai-check`**; `StatusProblem` thêm `ai_api`.
- Aggregate / invariant / event thay đổi: không aggregate, không event, không bảng. Invariant Operations bổ sung (đã ghi draft ở `operations.md`): kiểm AI chỉ gọi `GET /v1/models` (không tốn token), chỉ khi provider đang chọn là `anthropic-api`; kết quả và `[check]` chỉ mang mã (không model, URL, dấu vân, `cause`); đọc trạng thái không kích hoạt kiểm.
- Port mới hoặc đổi: **mới** `AiProviderProbe` (Operations, adapter ở composition root); **đổi cộng thêm** `GatewayModelsOutcome.unreachable.cause` (Kho bí mật AI, port `AiGatewayModels`, contract test 068 thêm trường), `CheckAiConnection.check(…, by: number | "system")`; `EngineRunRecord.provider?`; `EnvironmentReport.ai`, `StatusProblemsInput.aiProvider`/`ai`.
- ADR cần viết: **không**. Đổi "phần AI của `diagnose` cần `pnpm install`" ghi ở `scripts/diagnose/README.md`, `docs/spikes/diagnose.md` và `operations.md` (draft 072); ADR-0019 không đổi quyết định (Operations vẫn không gọi model, chỉ thêm một port kiểm).

## UI (nếu có)
- **Canvas:** https://claude.ai/artifact/BYa6T3EVppAEctksyyn3sv ("072 Tình trạng biết provider AI", 19 artboard; artboard `<url>#artboard-<tên>`). Stylesheet `project/app.css` = shell của 071 + lớp của các module trang Tình trạng 009 (`StatusSection`, `Facts`, `ProblemBox`, `QueueBlock`, `EngineLast`) + một lớp mới `.providerLine`. Chỉ dùng token có sẵn; không token mới, không spinner mới.
- **Artboard:** trang đầy đủ 1280: `Main` (CLI mặc định, AC-1), `ApiOk` (AC-2), `ApiKeyRejected` (401 + huy hiệu sidebar, "Lần gọi model cuối" lỗi qua API, AC-3), `ApiNever` (vừa đổi sang API, AC-6), `ApiCliNotRunnable` (AC-7), `Dark` (tối, `tls_untrusted`), `Narrow720` (720px, `timeout`); khối API (480px như ô lưới): `ApiChecking`, `ApiModelUnlisted` (AC-5), `FailAccessDenied`, `FailTlsUntrusted`, `FailDns`, `FailBadResponse`, `FailBaseUrlReentry` (AC-4), `FailGatewayError`; "Lần gọi model cuối" và Claude CLI: `EngineApiFailed`, `EngineApiNotConfigured`, `EngineLegacy` (bản ghi cũ không provider), `ClaudeConfigProblemApi` (đang dùng API, cấu hình CLI hỏng: vẫn là vấn đề).
- **Vị trí:** trang `/status` hiện có (009), chỉ admin. Chỉ báo provider là dòng đầu thân trang, sau các Notice lỗi Kiểm lại / badge làm mới nền, trước lưới khối.
- **Bố cục:**
  - Dòng provider: `p.providerLine` (`t-meta`, nền `--surface-1`, bo `--radius-md`, padding `--space-2 --space-3`, rộng tối đa như thân trang 1040px): nhãn `--ink-muted` "Cách gọi model khi dịch:" + tên provider `t-body-strong` + dấu `·` (`aria-hidden`) + link `--ai` "Mở Cài đặt AI" tới `/admin/ai-settings`. Luôn hiện (cả hai provider).
  - Lưới khi **Claude CLI** (như 009, không đổi DOM): [GitHub | Claude CLI], [Poll board | Hàng đợi dịch], [Cập nhật đẩy]. Không có khối API.
  - Lưới khi **API (LiteLLM)**: [GitHub | API (LiteLLM)], [Poll board | Hàng đợi dịch], [Claude CLI | Cập nhật đẩy]. Khối API đứng chỗ khối "cách gọi model" của hàng đầu; Claude CLI xuống hàng cuối vì chỉ còn là phụ (ghi chú). Dưới 900px một cột theo đúng thứ tự DOM đó.
  - Khối "API (LiteLLM)": `StatusSection` (h3 "API (LiteLLM)", `StatusBadge` ở đầu khối) với `data-*` của spec trên `section`. Nội dung theo state (bảng dưới); lỗi dùng `ProblemBox` (`failed`), cảnh báo model dùng `ProblemBox` (`warning`) bọc trong `div` `status-ai-api-model-warning` (mẫu `status-poll-overdue`). Hint có thể gồm: các câu (mã trong backtick → `<code>`), một dòng link "Mở Cài đặt AI" (`<a href="/admin/ai-settings">`), một lệnh chép được (`pre.command`, như hint GitHub 009). `Facts` "Kiểm lúc" (`status-ai-api-checked-at`, `<time>`) khi `ok`/`fail`.
  - Khối Claude CLI khi đang dùng API: như 009, thêm `p` `status-claude-unused` (`t-meta`, `--ink`) ngay dưới đầu khối, trước hộp lỗi / ghi chú OK. `not_runnable`: badge `warning` "Không chạy được" + `ProblemBox` tông `warning` (copy câu lỗi/gợi ý 009 giữ nguyên); `config_problem`: như 009 (badge `failed` "Lỗi", hộp `failed`). `data-state` giữ nguyên quy tắc 009 (`fail` cho cả hai).
  - "Lần gọi model cuối" (`EngineLast`, cuối khối Hàng đợi): đổi tiêu đề h4; dòng `status-engine-outcome` nối ` · <span status-engine-provider>qua …</span>` ở cuối (vd. "Lúc 10:02 · qua API (LiteLLM)", "LiteLLM trả lỗi · mã `process_failed` · lúc 10:02 · qua API (LiteLLM)"); `data-provider` trên `status-engine-last`. Bản ghi cũ (provider vắng) và "Chưa gọi lần nào": không span, không `data-provider`. Nhãn và gợi ý theo mã chọn theo provider của bản ghi (bản ghi cũ dùng bản Claude CLI của 009).
- **State khối API** (`data-state`):
  - `never`: lần kiểm cuối không phải `anthropic-api` (`aiCheckedProvider ≠ anthropic-api` hoặc chưa kiểm) và không đang kiểm. Badge `neutral` "Chưa kiểm" + câu chưa kiểm. Không giờ kiểm.
  - `checking`: `environment.state = checking` **và** chưa có kết quả API cho provider hiện tại. Badge `neutral` "Đang kiểm…" + câu đang gọi. Có kết quả cũ thì giữ kết quả cũ trong lúc kiểm (như GitHub/Claude CLI 009), chữ "Đang kiểm…" ở thanh trên.
  - `ok`: badge `ok` "Kết nối được" + câu mô tả (`--ink-muted`) + giờ kiểm; `modelListed = false` → thêm cảnh báo model (badge vẫn "Kết nối được", không huy hiệu sidebar).
  - `fail`: badge `failed` "Lỗi" + hộp lỗi (`status-ai-api-message` + `status-ai-api-hint`) + giờ kiểm. `data-result` luôn có; `data-reason` chỉ với `not_configured`; `data-http-status` với `key_rejected|access_denied|not_found|rate_limited|gateway_error`; `data-network` với `unreachable`.
  - Dark, Narrow720: chỉ đổi theme và độ rộng (một cột, sidebar thành thanh ngang, huy hiệu cạnh "Tình trạng").

#### Copy chính xác
Chữ trong backtick render là `<code>`. Không chuỗi nào chứa URL, host, model, dấu vân hay đuôi key.

| Chỗ | Copy |
|---|---|
| Dòng provider | "Cách gọi model khi dịch:" + "Claude CLI" / "API (LiteLLM)" + link "Mở Cài đặt AI" |
| Khối API, tiêu đề | API (LiteLLM) |
| Badge khối API | `never` "Chưa kiểm" · `checking` "Đang kiểm…" · `ok` "Kết nối được" · `fail` "Lỗi" |
| `never` | Chưa kiểm cho cách gọi này. Bấm “Kiểm lại” để gọi thử LiteLLM bằng base URL và key đã lưu (lấy danh sách model, không tốn token). |
| `checking` | Đang gọi thử LiteLLM bằng base URL và key đã lưu… |
| `ok` | Lấy được danh sách model của LiteLLM bằng base URL và key đã lưu (không tốn token). |
| Giờ kiểm | Nhãn "Kiểm lúc", giá trị `formatTime` |
| Cảnh báo model, câu | Model của key không có trong danh sách LiteLLM trả về |
| Cảnh báo model, gợi ý | Lần gọi model có thể bị từ chối (403). Kiểm tra tên model ở trang Cài đặt AI hoặc hỏi người quản lý LiteLLM về quyền của key. Alias có thể không có trong danh sách: nếu dịch vẫn chạy, “Lần gọi model cuối” sẽ báo Thành công. + link "Mở Cài đặt AI" |
| `not_configured`, câu | `base_url_not_set` "Base URL của LiteLLM chưa được đặt" · `base_url_needs_reentry` "Base URL đã lưu không giải mã được, cần nhập lại" · `key_not_set` "Key của app chưa được lưu" · `key_needs_reentry` "Key đã lưu không giải mã được, cần nhập lại" |
| `not_configured`, gợi ý | Job dịch đang chờ, không tính vào số lần thử. Sửa ở trang Cài đặt AI, hoặc chọn Claude CLI ở đó. + link "Mở Cài đặt AI" |
| `key_rejected` | Câu "Key bị từ chối (401)"; gợi ý "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở trang Cài đặt AI." + link |
| `access_denied` | Câu "Không có quyền (403)"; gợi ý "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key; key và model xem ở trang Cài đặt AI." + link |
| `not_found` | Câu "Không tìm thấy API của LiteLLM ({httpStatus})"; gợi ý "Base URL có thể sai đường dẫn hoặc không phải LiteLLM. Kiểm tra lại base URL ở trang Cài đặt AI." + link |
| `rate_limited` | Câu "LiteLLM đang giới hạn tần suất ({httpStatus})"; gợi ý "Đợi một lúc rồi bấm “Kiểm lại”. Job dịch tự thử lại theo lịch." |
| `gateway_error` | Câu "LiteLLM trả lỗi (HTTP {httpStatus})"; gợi ý "Lỗi phía LiteLLM hoặc proxy. Bấm “Kiểm lại” sau ít phút; nếu vẫn lỗi, báo người quản lý LiteLLM." |
| `bad_response` | Câu "Địa chỉ không trả về danh sách model của LiteLLM"; gợi ý "Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Kiểm tra lại base URL ở trang Cài đặt AI." + link |
| `unreachable`, câu | Không kết nối được tới LiteLLM |
| `unreachable`, câu đầu gợi ý theo `network` | `tls_untrusted` "Chứng chỉ TLS không được tin cậy, thường do CA nội bộ của công ty. Đặt `NODE_EXTRA_CA_CERTS` trỏ tới file .pem của CA công ty, hoặc bật kho chứng chỉ hệ thống bằng `NODE_USE_SYSTEM_CA=1`." · `tls_hostname` "Tên máy trong chứng chỉ TLS không khớp với base URL. Kiểm tra lại base URL ở trang Cài đặt AI." (+ link) · `tls_expired` "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Kiểm tra đồng hồ của máy, rồi báo người quản lý LiteLLM." · `dns` "Không tìm thấy tên máy trong base URL. Kiểm tra VPN và base URL." · `refused` "Máy chủ từ chối kết nối. Kiểm tra VPN, cổng trong base URL và LiteLLM còn chạy." · `reset` "Kết nối bị ngắt giữa chừng, thường do proxy hoặc tường lửa của công ty. Đặt `HTTPS_PROXY` và `NODE_USE_ENV_PROXY=1`." · `timeout` "LiteLLM không phản hồi kịp, thường do cần đi qua proxy. Đặt `HTTPS_PROXY` và `NODE_USE_ENV_PROXY=1`, hoặc thêm tên máy LiteLLM vào `NO_PROXY` nếu không cần proxy; kiểm tra cả VPN." · `network` "Lỗi mạng không rõ loại. Kiểm tra VPN và các biến `NODE_EXTRA_CA_CERTS`, `NODE_USE_SYSTEM_CA`, `HTTPS_PROXY`, `NODE_USE_ENV_PROXY`, `NO_PROXY`." |
| `unreachable`, câu biến môi trường (chỉ `tls_untrusted`, `reset`, `timeout`, `network`) | Đặt biến ở mức user (`setx`), đăng xuất rồi đăng nhập lại, rồi khởi động lại app. |
| `unreachable`, câu cuối + lệnh (mọi `network`) | "Xem chi tiết, cả trong ngữ cảnh Task Scheduler mà app chạy nền: chạy lệnh dưới trong thư mục bản cài (dòng `ai-check` và `[sched] ai-check`)." + lệnh chép được `pnpm diagnose --scheduler --skip-claude` |
| Ghi chú `status-claude-unused` | Không dùng để dịch lúc này: app đang dịch qua API (LiteLLM). Job API vẫn đọc `maxInputChars`, `timeoutSeconds`, `concurrency` trong file cấu hình này, nên chỉ lỗi file cấu hình mới ảnh hưởng việc dịch. |
| Badge Claude CLI `not_runnable` khi đang dùng API | Không chạy được (tông `warning`; khi đang dùng Claude CLI giữ "Lỗi" như 009) |
| `CLAUDE_OK_NOTE` (009, đổi một chữ) | Chỉ kiểm cấu hình và `--version`. Claude hết đăng nhập sẽ hiện ở “Lần gọi model cuối”. |
| Tiêu đề EngineLast | Lần gọi model cuối (thay "Lần gọi Claude cuối"; "Chưa gọi lần nào", badge "Chưa gọi"/"Thành công"/"Lỗi"/"Nội dung quá dài" giữ nguyên) |
| `status-engine-provider` | qua Claude CLI / qua API (LiteLLM) (nối sau " · " ở cuối dòng `status-engine-outcome`) |
| Nhãn theo mã khi provider = API | `process_failed` "LiteLLM trả lỗi" · `not_configured` "API (LiteLLM) chưa dùng được" · `timeout`, `bad_output`, `internal`, `input_too_large` giữ nhãn 009 |
| Gợi ý theo mã khi provider = API | `process_failed` "Job tự thử lại theo lịch. Key bị từ chối, không có quyền với model, hết hạn mức hoặc lỗi mạng: bấm “Kiểm lại” để xem khối API (LiteLLM); mã chi tiết ở dòng `[translate]` trong file log." · `not_configured` "Job dịch chờ rồi tự thử lại. Base URL hoặc key cần đặt hoặc nhập lại ở trang Cài đặt AI, hoặc file cấu hình Claude CLI hỏng (xem khối Claude CLI)." · `timeout` "Job tự thử lại theo lịch. Tăng `timeoutSeconds` trong file cấu hình Claude CLI (job API dùng chung) nếu lặp lại." · `input_too_large` "Lỗi của một issue, API (LiteLLM) vẫn chạy bình thường." · `bad_output`, `internal` như 009 |

Ghi chú copy: nghĩa từng mã lấy từ kết quả "Kiểm thử" 068 (`ai-settings-copy.ts`), viết lại cho trang Tình trạng (câu ngắn không dấu chấm như hộp lỗi 009, "ở trang Cài đặt AI" thay "ở khối …", có số HTTP thật thay số cứng, gợi ý CA/proxy theo `NETWORK_HINTS` + D-8). Vì câu khác 068, **khai lại** copy ở `tools/translator/features/status/status-labels.ts` (hàm thuần `aiApiProblem(api)`, `aiApiBadge`, `aiApiState`, `engineLeadFor(provider, outcome)`, `engineNoteFor(…)`), không tách `shared/` (Q4). Nhãn hàng "Job lỗi theo nguyên nhân" của khối Hàng đợi không đổi trong 072.

#### `data-testid`
- Mới, như spec: `status-ai-provider` (`p`, `data-value` = provider hiện tại), `status-ai-provider-link` (`a` trong `status-ai-provider`), `status-ai-api` (`section`; `data-state`, `data-result`, `data-reason`, `data-http-status`, `data-network`), `status-ai-api-message` (`p` câu lỗi), `status-ai-api-hint` (`div` gợi ý; link Cài đặt AI và lệnh nằm trong đây), `status-ai-api-checked-at` (`dd`, chứa `<time>`), `status-ai-api-model-warning` (`div` bọc hộp cảnh báo), `status-claude-unused` (`p`), `status-engine-provider` (`span` trong `status-engine-outcome`), `data-provider` trên `status-engine-last`.
- **Mới thêm (do `ProblemBox` cần testid cho câu và gợi ý, mẫu `status-poll-overdue-title`/`-hint`):** `status-ai-api-model-warning-title`, `status-ai-api-model-warning-hint`.
- Không đổi, không xoá testid nào của 009 (`status-claude*`, `status-engine-last`, `status-engine-outcome`, `nav-status-alert`…). DOM khi provider = Claude CLI giữ thứ tự 009.

#### Quyết định cần GATE 2 (mỗi mục kèm đề xuất mặc định)
1. **Chỗ chỉ báo provider:** dòng riêng đầu thân trang, trước lưới, cả hai provider (thay vì dòng trong khối). Mặc định: **có**. Lý do: quyết định khối nào bên dưới có nghĩa; một chỗ, link Cài đặt AI ở ngay đó.
2. **Sắp lưới khi đang dùng API:** [GitHub | API (LiteLLM)], [Poll | Hàng đợi], [Claude CLI | Cập nhật đẩy]. Mặc định: **có**. Phương án khác: giữ Claude CLI hàng đầu, khối API chèn hàng cuối (ít đổi DOM, nhưng khối quan trọng nằm cuối).
3. **Claude CLI `not_runnable` khi đang dùng API dịu tông:** badge `warning` "Không chạy được" + hộp `warning` (sidebar không báo nên khối không đỏ). `config_problem` vẫn đỏ "Lỗi". Mặc định: **có**.
4. **`checking` chỉ khi chưa có kết quả API cho provider hiện tại;** có kết quả cũ thì giữ kết quả cũ, "Đang kiểm…" ở thanh trên (như 009). Mặc định: **có**.
5. **Hint `unreachable` có lệnh chép được `pnpm diagnose --scheduler --skip-claude`** và câu đặt biến mức user (D-8). Mặc định: **có**.
6. **Provider trong "Lần gọi model cuối" nối cuối dòng `status-engine-outcome`** (" · qua …"), không dòng riêng. Mặc định: **có** (gọn, cùng dòng với giờ).
7. **Copy kết quả kiểm khai lại ở `features/status/status-labels.ts`**, không tách `shared/` từ `ai-settings-copy.ts` (câu khác nhau, quy tắc hai lần không thoả). Mặc định: **có**.
8. **Thêm hai testid con của cảnh báo model** (`status-ai-api-model-warning-title`, `-hint`). Mặc định: **có**.
9. **Đổi một chữ trong `CLAUDE_OK_NOTE`** ("Lần gọi Claude cuối" → "Lần gọi model cuối") cho khớp tiêu đề mới; e2e 009 không kiểm câu này. Mặc định: **có**.

### Yêu cầu cho designer (không phải thiết kế)
Trang `/status` (chỉ admin). Ràng buộc: **không** hiện URL (kể cả dạng che), dấu vân, model, đuôi key (067 AC-18 đã khoá); chi tiết đó ở `/admin/ai-settings`. Không spinner mới; trạng thái đang kiểm dùng cơ chế "Đang kiểm…" có sẵn. Màu/trạng thái theo `docs/architecture/design-tokens.md` (có token `--ai`/`--ai-soft` từ 071).
1. **Chỉ báo provider đang chọn** (`status-ai-provider`, `data-value` = provider hiện tại): nhãn "Claude CLI" / "API (LiteLLM)" (nhãn của 071), link tới `/admin/ai-settings` (`status-ai-provider-link`). Designer chọn vị trí (dòng đầu trang, hoặc dòng đầu khối, hoặc khối riêng trong lưới).
2. **Khối "API (LiteLLM)"** (`status-ai-api`, chỉ khi provider hiện tại = `anthropic-api`), `data-state` = `never | checking | ok | fail`; khi `fail` có `data-result` (`not_configured | key_rejected | access_denied | not_found | rate_limited | gateway_error | bad_response | unreachable`), `data-reason` (với `not_configured`), `data-http-status`, `data-network`. Phần tử: câu lỗi `status-ai-api-message`, gợi ý `status-ai-api-hint` (có link Cài đặt AI khi lỗi do key/base URL/quyền model; tên biến CA/proxy khi `unreachable`, theo `NETWORK_HINTS` viết lại tiếng Việt có dấu), giờ kiểm `status-ai-api-checked-at`, cảnh báo model không có trong danh sách `status-ai-api-model-warning` (khi `ok` mà `modelListed=false`; copy gần 068), trạng thái `never` = "Chưa kiểm cho cách gọi này, bấm Kiểm lại" (provider vừa đổi). Copy cho từng mã: dùng chung nghĩa với kết quả "Kiểm thử" của 068 (bảng copy hiện ở `web/src/app/admin/ai-settings/ai-settings-copy.ts`; `tools/` không import `app/` → tách phần copy kết quả kiểm sang `web/src/shared/` hoặc khai lại, designer/implementer chọn).
3. **Khối Claude CLI khi provider = API**: vẫn hiện như 009; thêm ghi chú `status-claude-unused` (ý: "Không dùng để dịch lúc này; file cấu hình vẫn dùng cho `maxInputChars`, `timeoutSeconds`, `concurrency` của job API"). Badge lỗi `not_runnable` có nên dịu tông không: designer quyết.
4. **"Lần gọi model cuối"** (đổi tên từ "Lần gọi Claude cuối"; giữ testid `status-engine-last`, `status-engine-outcome`, câu "Chưa gọi lần nào"): thêm `data-provider` (vắng khi bản ghi cũ) và dòng `status-engine-provider` "qua Claude CLI" / "qua API (LiteLLM)". Gợi ý theo mã (`engineNote`) đang viết cho Claude CLI: cần bản cho API (vd. `process_failed` từ gateway, `timeout`, `not_configured` do credential API mất → trỏ Cài đặt AI).
5. **Huy hiệu sidebar**: không đổi cơ chế; thêm vấn đề `ai_api`.
6. State cần artboard: CLI mặc định; API ok; API ok + model không có trong danh sách; API `never` (vừa đổi); API `checking`; API fail `key_rejected`, `unreachable tls_untrusted`, `unreachable timeout`, `not_configured base_url_needs_reentry`; API + Claude CLI `not_runnable` (ghi chú); "Lần gọi model cuối" với hai provider; Dark; hẹp (720 px).
7. Wizard (013b): **không** thiết kế (đề xuất cắt, Câu hỏi 1).

## Ngoài phạm vi
- Wizard 013b biết provider (đề xuất cắt, Câu hỏi 1; dữ liệu D-2 đủ để làm sau).
- Một lần gọi `/v1/messages` để khẳng định model được phép (Câu hỏi 3; `litellm-check` đã có).
- Kiểm API trên `/status` khi provider đang chọn là Claude CLI (nút "Kiểm thử" 068 làm việc này).
- Tự kiểm lại khi đổi provider, khi mở trang, hay định kỳ (009 GATE 1).
- `diagnose` đọc `service.json` hoặc kiểm chính task "Bridge Tools" (D-8).
- Loại lỗi `proxy` riêng; mã khi hết budget LiteLLM (069/078).
- Toast khi kiểm AI lỗi (021).
- Đổi `litellm-check`, trang Cài đặt AI, cách dịch.

## Câu hỏi mở
Theo quyền uỷ của campaign, orchestrator duyệt; mỗi câu có đề xuất mặc định.
- [x] 1. **Cắt phần wizard (013b)?** **Mặc định: cắt** (không làm trong 072, ghi ở dòng roadmap "phần wizard cắt, epic 11.7"). Lý do: bước Môi trường chỉ hiện khi chưa có project nào; admin bật API sau cổng M1 thì đã có project; epic xếp đây là phần cắt đầu tiên. Làm sau chỉ cần đổi `EnvStep` theo `environment.aiProvider`/`aiApi`.
- [x] 2. **`/status` chỉ kiểm provider đang chọn?** **Mặc định: có** (đúng story; kiểm API khi đang dùng CLI đã có nút 068 và `diagnose`). Phương án khác: luôn kiểm API khi đã cấu hình → thêm một lần gọi gateway mỗi khởi động/Kiểm lại dù không dùng.
- [x] 3. **"Gọi thử LiteLLM" = `GET /v1/models` (068), không `/v1/messages`?** **Mặc định: `/v1/models`**. Lý do: đủ cho G18 (TLS/proxy/DNS/401 cùng host), không tốn token mỗi lần khởi động, dùng lại port + fake + harness 068; 403 do model không được phép hiện qua cảnh báo `modelListed` và "Lần gọi model cuối"; cần chắc hơn thì `litellm-check`.
- [x] 4. **Phần AI của `diagnose` qua lệnh tsx mới `pnpm -s ai-check` (cần `pnpm install`)?** **Mặc định: có**; thiếu `tsx` → `SKIP needs_pnpm_install`, phần cũ vẫn chạy không cần cài. Lý do: không nhân đôi định dạng niêm phong của Kho bí mật AI trong `.mjs`; bản cài (service) luôn có `node_modules`. Phương án khác: giải mã trong `.mjs` (trùng code mã hoá, rủi ro lệch).
- [x] 5. **`ai-check`/`diagnose` gọi LiteLLM khi base URL + key đã lưu, dù provider đang chọn là gì?** **Mặc định: có**; chưa cấu hình → `SKIP`; đã cấu hình mà lỗi (kể cả cần nhập lại) → `FAIL` dù đang dùng CLI. Lý do: cổng M1 nằm trước lần đầu chọn API.
- [x] 6. **`--scheduler --skip-claude` truyền vào task tạm (chỉ kiểm LiteLLM, không `claude -p`)?** **Mặc định: có** (thêm cả `--skip-ai`). Lý do: kiểm G18 không tốn quota Claude và không chờ 8–154 s; hôm nay lượt trong task luôn chạy `claude -p`.
- [x] 7. **Biến CA/proxy cho service đặt ở đâu?** **Mặc định: mức user (`setx`)**, `diagnose` không đọc `service.json`. Lý do: terminal, task tạm và service cùng thấy; `service.json.env` chỉ service thấy nên `diagnose --scheduler` có thể báo sai.
- [x] 8. **Khi đang dùng API, Claude CLI `not_runnable` không thành vấn đề (chỉ `config_problem`)?** **Mặc định: có**, kèm ghi chú trên khối. Lý do: job API không spawn `claude` nhưng vẫn đọc file cấu hình CLI (071). Cắt được (Phản biện 12c).
- [x] 9. **`modelListed=false` chỉ là cảnh báo, không bật huy hiệu?** **Mặc định: có** (như 068; alias có thể không liệt kê).
- [x] 10. **Dòng `[ai-secrets] CHECK` của lần kiểm môi trường ghi `by=system`?** **Mặc định: có** (`EnvironmentChecks` không biết người bấm; lần khởi động không có người).
- [x] 11. **Thêm `cause` vào `GatewayModelsOutcome.unreachable` (cộng thêm), in ở `ai-check` và dòng `CHECK`, không lên UI/HTTP?** **Mặc định: có**. Lý do: 064 để lại "Cần kiểm chứng `cause=` của proxy"; dưới Task Scheduler đây là thông tin phân biệt CA với proxy. Cắt được (Phản biện 12b).
- [x] 12. **Kiểm lúc khởi động gồm API khi đang dùng API?** **Mặc định: có** (một `GET /v1/models` mỗi lần service lên; dòng `[check] … api=` là bằng chứng T4 "nhiều lần khởi động").
- [x] 13. **Đổi provider không tự kiểm lại?** **Mặc định: không tự kiểm**; trang hiện "Chưa kiểm cho cách gọi này". Lý do: giữ quy tắc 009 (đọc không kích hoạt kiểm); PUT provider thuộc nền tảng, không nên gọi use case của tool.
- [x] 14. **Tên lệnh `ai-check`, chỗ `apps/app/src/cli/ai-check/` (platform), luật L15 (L14 đã dùng cho 071)?** **Mặc định: có**. Lý do: provider và kho key là của app, không của translator; cùng họ `github-check`/`toast-check`/`litellm-check`.
- [x] 15. **Cỡ M, sửa roadmap S–M → M?** **Mặc định: có** (khớp epic; không gồm wizard).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit; `pnpm test` xanh sau mỗi bước.)
1. **Domain Operations**: kiểu `AiProviderName`, `AiApiCheck`, `AiProviderCheck`; `EnvironmentReport.ai`; `statusProblems` thêm `aiProvider`/`ai`, vấn đề `ai_api`, quy tắc `claude_cli` theo provider (AC-10). `formatCheckLine` nối `provider=`/`api=` (AC-11).
2. **Application Operations**: port `ai-provider-probe.port.ts`; `EnvironmentChecks` chạy ba mục, lưới timeout AI 25 s (AC-12).
3. **Translation phía app**: `EngineRunRecord.provider?`, worker ghi provider, store đọc bản ghi cũ (AC-14).
4. **Kho bí mật AI**: `GatewayModelsOutcome.unreachable.cause` (adapter `AnthropicApiGatewayModels` lấy từ `classifyNetworkError`, fake `null`, contract test), `CheckAiConnection` trả `cause` cho người gọi nội bộ + nối vào dòng `CHECK`, `by: number | "system"` (AC-13 phần ai-secrets).
5. **Composition root + read model**: adapter `AiProviderProbe` (nhánh thật + fake) từ `GetAiProvider` + `CheckAiConnection`; truyền vào `EnvironmentChecks`; `StatusQuery` thêm `aiProvider` (hàm đọc mỗi request), `aiApi`, `aiCheckedProvider`, `lastEngineRun.provider`; wiring test nhánh thật với `fetch` giả, gồm dòng `[check]` lúc khởi động (AC-13).
6. **Web `/status`** theo design: chỉ báo provider, khối API, ghi chú Claude CLI, "Lần gọi model cuối" + provider, copy kết quả kiểm dùng chung (AC-1…AC-9 xanh trên CI).
7. **Lệnh `ai-check`**: `run-ai-check.ts` thuần theo deps (mở DB chỉ đọc, credential, gateway, env, stdout), `ai-check-line.ts`, `main.ts` mỏng, script gốc `ai-check`, luật L15; test runner + process (AC-15, AC-17).
8. **`diagnose`**: hàm thuần trong `checks.mjs` (tìm `tsx`, dựng lệnh con, đọc mức từ dòng `ai-check`, dựng arg line task tạm với `--skip-claude`/`--skip-ai`), `checkAi()` trong `index.mjs` cho cả terminal và lượt `--only-claude` (AC-16).
9. **Docs**: `docs/spikes/diagnose.md` (dòng `ai-check`/`[sched] ai-check` trong bảng "Đọc kết quả", mục mới "Kiểm provider dưới Task Scheduler (072)" với bảng S1–S8 và ô "Kết quả: (chưa chạy)"), `scripts/diagnose/README.md` (`--skip-ai`, phần AI cần `pnpm install`), `docs/operations/README.md` (D-8: biến CA/proxy mức user, thứ tự cổng M1), hướng dẫn tool translator (trang Tình trạng biết provider, `[check]` mới), `CLAUDE.md` (một dòng điều hướng `pnpm -s ai-check` cạnh `litellm-check`), `apps/app/src/CLAUDE.md` (bản đồ `cli/ai-check/`, L15), roadmap dòng 072 (cỡ M, wizard cắt), bảng AC → test, cập nhật draft ở `ubiquitous-language.md`/`operations.md`.

## Cần kiểm chứng (user chạy tay trên Windows công ty, sau khi implement; ghi vào `docs/spikes/diagnose.md`)
Không gõ lại key, URL, host, model. Chỉ gõ lại các dòng `ai-check …`, `[sched] ai-check …`, `[check] …`.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| S1 | Ở thư mục bản cài (hoặc nguồn đã `pnpm install`), provider đang là Claude CLI: `pnpm diagnose --skip-claude` | `ai-check OK provider=claude-cli api=ok listed=yes …` (hoặc `WARN listed=no`); ghi `tlsEnv`, `proxyEnv`, `systemCa`, `hash` (so với dấu vân trên trang Cài đặt AI: bằng nhau) |
| S2 | `pnpm diagnose --scheduler --skip-claude` | `[sched] ai-check OK …`; ghi `tlsEnv`/`proxyEnv`/`data` của dòng `[sched]` so với S1 (G18 dưới Task Scheduler) |
| S3 | Nếu S1 OK mà S2 FAIL `unreachable`: đặt biến theo dòng `hint` bằng `setx`, đăng xuất/đăng nhập, chạy lại S2 | `[sched] ai-check OK`; ghi biến đã đặt (tên, không giá trị) vào hướng dẫn vận hành |
| S4 | Service đã deploy bản 072: Cài đặt AI → "Kiểm thử" OK; chọn "API (LiteLLM)"; `bridge-tools.cmd restart`; mở `logs\app.log` và `/status` | `[check] gh=OK claude=… provider=anthropic-api api=OK`; `/status` khối API "Kết nối được", chỉ báo "API (LiteLLM)" |
| S5 | Khởi động lại máy hai lần (hoặc qua hai ngày), mỗi lần xem `app.log`; dịch một issue | Mỗi lần có `[check] … api=OK`; `[translate] OK … provider=anthropic-api`; "Lần gọi model cuối" ghi "qua API (LiteLLM)" (T4) |
| S6 | Tắt VPN, bấm "Kiểm lại" trên `/status`; chạy `pnpm diagnose --skip-claude` | Khối API lỗi `unreachable` + gợi ý, huy hiệu sidebar; `ai-check FAIL … network=<kind> cause=<mã>` + `hint`; ghi `kind`/`cause` thực tế (bổ sung bảng `kind` của 064) |
| S7 | `findstr /s /i /c:"<một đoạn giữa của key>" /c:"<host LiteLLM>" "$env:LOCALAPPDATA\gh-issue-translator\logs\*.log"`; rà output `diagnose` | Không thấy gì; dòng `[ai-secrets] CHECK by=system …` có mặt |
| S8 | Chọn lại "Claude CLI", "Kiểm lại" | Chỉ báo "Claude CLI", không còn khối API, không có dòng `CHECK` mới |

Điểm cần kiểm chứng kỹ thuật (đã nêu trong bảng): (1) biến mức user có trong env của task tạm và của service, biến `$env:` của phiên thì không; (2) `node --import tsx` chạy được từ task tạm với cwd `apps\app` (launcher đã làm vậy cho app); (3) mở `app.db` chỉ đọc khi service đang chạy (WAL) không lỗi và không chặn service (070 đã mở chỉ đọc, chưa kiểm cùng lúc service ghi); (4) `cause` thật khi proxy chặn (407/CONNECT); (5) `GET /v1/models` vẫn 200 khi model của key bị cấm (403 chỉ ở `/v1/messages`).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst viết spec (draft): 18 AC (AC-1…AC-9 e2e, AC-10…AC-17 unit/process, AC-18 tay Windows), Cần UI: có (trang `/status`), wizard đề xuất cắt, đề xuất cỡ M, 15 câu hỏi mở kèm mặc định; cập nhật draft `ubiquitous-language.md`, `bounded-contexts/operations.md`; không ADR |
| GATE 1 | 2026-12-11 | Orchestrator tự duyệt theo quyền uỷ campaign: nhận cả 15 đề xuất mặc định (cắt phần wizard 013b; `/status` chỉ kiểm provider đang chọn; gọi thử bằng `GET /v1/models`; phần AI của `diagnose` qua lệnh tsx `pnpm -s ai-check`, thiếu tsx thì SKIP; `--scheduler` truyền `--skip-claude`/`--skip-ai`; biến CA/proxy mức user; thêm `cause` không lên UI; kiểm lúc khởi động gồm API; đổi provider không tự kiểm). Roadmap 072 sửa: cỡ M, phần wizard cắt |
| 2 Design | 2026-12-11 | designer: canvas https://claude.ai/artifact/BYa6T3EVppAEctksyyn3sv (19 artboard: 7 trang đầy đủ gồm Dark và Narrow720, 8 state khối API, 4 state "Lần gọi model cuối"/Claude CLI); ghi mục UI: dòng provider đầu trang, lưới đổi khi dùng API, bảng copy theo mã/`network`, testid như spec + `status-ai-api-model-warning-title`/`-hint`; 9 quyết định chờ GATE 2 |
| GATE 2 | 2026-12-11 | Orchestrator duyệt theo uỷ quyền campaign: nhận cả 9 quyết định mặc định của designer (dòng chỉ báo provider đầu trang; lưới xếp lại khi dùng API, giữ nguyên 009 khi dùng CLI; CLI `not_runnable` khi dùng API là cảnh báo vàng; giữ kết quả cũ khi đang kiểm; gợi ý `unreachable` có lệnh `diagnose --scheduler --skip-claude` và `setx`; provider nối cuối `status-engine-outcome`; copy khai lại ở `status-labels.ts`; thêm testid `status-ai-api-model-warning-title`/`-hint`; đổi thành "Lần gọi model cuối") |
| 3 Khoá hành vi | 2026-12-11 | e2e-writer: `e2e/specs/072-provider-aware-diagnose.spec.ts`, 14 test cho AC-1…AC-9 (AC-3 tách 6 test theo `Examples`); chỉ dùng harness có sẵn (`setAiGateway`, `aiGatewayCalls`, `setAiMasterKey`, `setClaudeCliProbe`, `translatorEngineCalls`, `seedIssues`/`runPoll`/`runTranslation`, `failTranslations`), không thêm helper hay route harness; Given dựng qua API 067/071 (`PUT …/base-url`, `…/app-key`, `…/provider`). Khoá thêm theo mục UI/GATE 2: copy chính xác (câu lỗi theo mã, `never`/`ok`, ghi chú `status-claude-unused`, tiêu đề "Lần gọi model cuối", "qua …"), thứ tự DOM (dòng provider trước lưới; lưới khi dùng API), lệnh `pnpm diagnose --scheduler --skip-claude` và câu `setx` trong gợi ý `unreachable`, summary đúng bằng `["ai_api"]`/`["claude_cli"]`/`[]`, nhãn `process_failed` qua API "LiteLLM trả lỗi" (AC-8). `pnpm -s typecheck` exit 0; `tsc` riêng cho file e2e exit 0; `playwright test --list` 14 test. Chưa chạy được trình duyệt trong phiên này; đã kiểm bằng app fake + curl rằng bước Given chạy được trên code hiện tại (đỏ vì thiếu UI/`ai_api`, không vì harness) |
| GATE 3 | 2026-12-11 | Orchestrator duyệt theo uỷ quyền campaign: nhận 14 test e2e (AC-1…AC-9, AC-3 tách 6 test theo Examples), gồm phần khoá thêm đã có trong mục UI/GATE 2 (thứ tự DOM lưới khi dùng API, lệnh `diagnose --scheduler --skip-claude` + `setx` trong gợi ý `unreachable`, nhãn "LiteLLM trả lỗi"); `pnpm e2e:lock` (35 file) |
| 4 Implement (lượt 1) | 2026-12-11 | implementer, bước 1–5 của kế hoạch: domain Operations (`AiProviderName`, `AiApiCheck`, `AiProviderCheck`, `EnvironmentReport.ai`, `statusProblems` có `ai_api` và quy tắc `claude_cli` theo provider, `[check] … provider=… [api=…]`; AC-10, AC-11); port `AiProviderProbe` (`selected()` + `check()`), `EnvironmentChecks` ba mục song song, lưới AI 25 s (AC-12); `EngineRunRecord.provider` (AC-14); Kho bí mật AI: `GatewayModelsOutcome.unreachable.cause`, `CheckAiConnection` trả `cause` nội bộ + ` cause=` cuối dòng `CHECK`, `by=system`; adapter `buildAiProviderProbe`/`aiApiCheckOf` ở composition root (thật + fake, `RealWiring.aiGatewayFetch` cho test), `/api/status` thêm `environment.aiProvider`/`aiApi`/`aiCheckedProvider`, `lastEngineRun.provider` (AC-13, wiring test `composition-root.ai-provider-probe.wiring.test.ts`). Docs domain cập nhật. Chưa làm: web `/status`, `ai-check`, `diagnose`, docs vận hành (lượt 2) |
| 4 Implement (lượt 2) | 2026-12-11 | implementer, bước 6–9: web `/status` theo design (dòng "Cách gọi model" + link Cài đặt AI, khối `AiApiBlock` `data-state` never/checking/ok/fail + cảnh báo model + "Kiểm lúc", lưới xếp lại khi dùng API, `status-claude-unused`, "Lần gọi model cuối" có `data-provider`/`status-engine-provider`, `ProblemBox` có link và lệnh kèm câu dẫn; huy hiệu sidebar đếm `ai_api` sẵn qua `problems`); lệnh `pnpm -s ai-check` (`apps/app/src/cli/ai-check/`, luật **L15** vì L14 đã dùng ở 071; thêm `bad_args`/`data_dir_invalid` exit 2 và `FAIL internal`); `diagnose` mục `ai-check` (`ai-check-child.mjs`, `--skip-ai`, arg line task tạm truyền `--skip-claude`/`--skip-ai`, hạn chờ theo phần chạy; `--skip-claude` nay áp cả lượt trong task); docs: `docs/operations/README.md` (bảng `[check]`/`ai-check`, D-8 biến CA/proxy mức user, cổng M1), `docs/spikes/diagnose.md` (bảng S1–S8, "Kết quả: (chưa chạy)"), `scripts/diagnose/README.md`, hướng dẫn tool translator, `CLAUDE.md`, `apps/app/src/CLAUDE.md`, docs domain bỏ chữ draft 072. E2e chưa chạy trong phiên (không trình duyệt), đối chiếu tay với spec e2e đã khoá |
| 6 Review | 2026-12-11 | APPROVE, 0 must-fix. Sửa 3 should-fix (docs: file `app.db-wal`/`-shm` có thể còn lại sau khi mở chỉ đọc; các mã `bad_args`, `data_dir_invalid`, `internal`, `no_output` vào docs và D-6; spec đổi L14 → L15) và nit dữ liệu mẫu `tlsEnv=none`. Nit để lại: khi lệnh con quá 60 s chỉ còn `FAIL spawn:timeout`, bỏ các dòng đã in. CI 658f4b6 đỏ unit vì `node_modules/.cache` chưa có trên runner: test tạo thư mục trước `mkdtemp` |
| 5 Verify | 2026-12-11 | CI PR #36: ở bb249c4 (chưa implement) 14/14 test 072 đỏ đúng lý do; ở 658f4b6 unit đỏ vì `node_modules/.cache` chưa có trên runner (sửa ở 293945d); ở 293945d e2e 341 passed, chỉ đỏ 063 AC-4 (đỏ sẵn cả trên main). Orchestrator tự chạy ở 658f4b6: typecheck exit 0, `pnpm test` 323 file / 3555 test, build xanh, `e2e:lock:check` OK (35 file) |
| 7 PR | 2026-12-11 | Gộp vào PR nháp #36 của campaign sdk-admin-verify. Roadmap 072 ✅ (orchestrator duyệt theo quyền uỷ campaign). Phần Task Scheduler thật (AC-18, bảng S1–S8) để user chạy tay |
