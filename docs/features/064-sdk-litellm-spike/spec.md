# 064 — Spike SDK ↔ LiteLLM + cấu hình máy: lệnh `sdk-check`

- Trạng thái: approved
- Tool: platform (hạ tầng AI, spike M0 của epic claude-sdk-migration)
- Context: **AI core** (`@app/ai-core`: thêm entry phụ `@app/ai-core/agent-sdk` chứa phép thử gọi Agent SDK, không phải provider) + **CLI nền tảng** phía app (`apps/app/src/cli/sdk-check/`, cùng hàng `cli/service`, `cli/user`). Không đụng context nào của translator, không bảng, không migration, không event
- Cần UI: **không**

> **Nguồn:** `docs/product/epics/claude-sdk-migration.md` mục 11.2 (dòng 064 + điểm dừng), 6.1 (D1–D13), 6.2 (G2, G3, G4, G16), 10.1 (bảng M0, đường lùi), 5 (ràng buộc dữ liệu: key, base URL là host nội bộ). Campaign `sdk-admin-verify`: phần code + test bằng fake làm ở đây; user chạy lệnh thật trên laptop công ty một lần chung với 065, rồi điền file spike. Cỡ M.

## User story
Là admin sắp bật provider Agent SDK cho app, tôi muốn một lệnh chẩn đoán chạy trên laptop công ty, gọi LiteLLM (https) bằng virtual key của tôi qua Agent SDK và chỉ in mã + số đếm, để biết trước khi viết code sản phẩm: biến môi trường nào xác thực được (G2), cấu hình Claude Code sẵn có trên máy (settings user / managed) có đè hay chặn credential của app không và `settingSources: []` còn chạy không (G3), LiteLLM có model Claude nào (G4) — rồi quyết định đi tiếp hay dừng epic.

## Hiện trạng (dữ kiện, đọc repo và npm ngày 2026-12-10)
- `@app/ai-core` (066) có port `AiProvider`, provider `claude-cli`, `FakeAiProvider`; `package.json` chỉ phụ thuộc `zod`; `exports` có `"."` và `"./testing"`. Test kiến trúc `packages/ai-core/src/architecture.test.ts`: không import `apps/`/`core-translate`; chỉ `infrastructure/claude-cli/` được import `node:child_process`.
- `apps/app` chưa phụ thuộc `@app/ai-core` (đi qua re-export của `core-translate`).
- Mẫu lệnh chẩn đoán: `github-check` (`apps/app/src/tools/translator/cli/github-check/`): `main.ts` mỏng + `run-github-check.ts` thuần theo deps, một dòng `github-check OK …`/`FAIL <mã>`, exit 2 = đầu vào sai, exit 1 = lỗi; `runGithubCheckSafely` bắt mọi lỗi bất ngờ → `internal`. CLI nền tảng `cli/service/main.ts` tự lắp adapter thật (không qua `composition-root.ts`).
- `scripts/diagnose/` chạy bằng Node thuần, **không cần `pnpm install`** (giải nén zip là chạy) → không import được gói npm như Agent SDK.
- `config/*.local.json` đã nằm trong `.gitignore`.
- npm (`npm view`, 2026-12-10): `@anthropic-ai/claude-agent-sdk` dist-tag `latest` = **0.3.337**, `next` = 0.3.341; `engines.node >=18.14.0`; `exports` `"."` (`sdk.mjs`, `sdk.d.ts`); **peer** (không optional) `zod ^4.0.0`, `@anthropic-ai/sdk >=0.93.0`, `@modelcontextprotocol/sdk ^1.29.0`; **optionalDependencies** 8 gói native theo nền tảng (`-win32-x64`…; epic D6: ~381 MB unpacked trên Windows); không có `scripts` (không postinstall → không cần `onlyBuiltDependencies`).
- Kiểu công khai trong `sdk.d.ts` 0.3.337 (đọc trực tiếp từ gói, không đoán):
  - `query({ prompt, options }) → Query` (async iterable message); `Query.supportedModels(): Promise<ModelInfo[]>` (`value`, `resolvedModel?`, `displayName`…); `Query.accountInfo(): Promise<AccountInfo>` (`email?`, `organization?`, `apiKeySource?`, `apiProvider?` = `firstParty|bedrock|vertex|foundry|anthropicAws|anthropicGoogleCloud|mantle|gateway`).
  - `Options`: `settingSources?: ('user'|'project'|'local')[]` ("omitted = mọi nguồn như CLI; `[]` = tắt settings filesystem"), `env?` (**thay hẳn** env của process con, không gộp với `process.env`), `tools?: string[]` (`[]` = tắt mọi tool có sẵn), `maxTurns?`, `persistSession?`, `strictMcpConfig?`, `cwd?`, `model?`, `abortController?`, `stderr?: (data) => void`, `pathToClaudeCodeExecutable?`, `managedSettings?`.
  - Message `system/init` (`SDKSystemMessage`): `apiKeySource` (`ANTHROPIC_API_KEY` | `apiKeyHelper` | `/login managed key` | `none` (gồm cả bearer token) | …), `claude_code_version`, `model`, `tools[]`, `mcp_servers[]`.
  - `SDKAssistantMessage.error?`: `authentication_failed | oauth_org_not_allowed | account_on_hold | verification_required | billing_error | rate_limit | overloaded | invalid_request | model_not_found | server_error | unknown | max_output_tokens | cloud_credential_error`.
  - Result: `subtype` `success` hoặc `error_during_execution | error_max_turns | error_max_budget_usd | error_max_structured_output_retries`, `is_error`.
  - Mô tả `allowedProviders` (managed settings): `customEndpoint` chỉ nhận đúng giá trị `ANTHROPIC_BASE_URL` ghim trong khối `env` của cùng nguồn managed; managed `env` **thay** giá trị của user.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 064 là phép thử, không phải provider (069). 065 lo khoá phiên (G1, G7), Task Scheduler (G5), gói native (G6), huỷ (G11), phân loại lỗi 401/429 (G8), RAM/CPU. Ranh giới: 064 chỉ trả lời G2, G3, G4 (+ phiên bản LiteLLM nếu đọc được miễn phí); bộ tuỳ chọn 064 dùng (`tools: []`, `maxTurns: 1`…) là để phép thử sạch, **không** phải kết luận G1.
2. **Luật "gọi model luôn qua AI core" (`CLAUDE.md`).** Lệnh ở `apps/` gọi SDK trực tiếp là vi phạm luật bắt buộc. Vì vậy mọi lần gọi SDK nằm trong `@app/ai-core` (entry phụ `./agent-sdk`), giống tiền lệ `probeClaudeCliVersion` (phép thử riêng của provider, không qua port). Phía app chỉ điều phối, đọc file cấu hình tĩnh, in dòng.
3. **G3 không quan sát trực tiếp được nếu không in URL/key.** Không in được "URL nào thắng". Đề xuất **phép thử mồi** (canary): gọi với token giả chắc chắn sai và/hoặc base URL chắc chắn không tới được (`https://sdk-check.invalid`, TLD `.invalid` theo RFC 2606 không bao giờ phân giải). Nếu lần gọi đó **thành công** thì có cấu hình khác đè lên credential/URL của app. Đọc thêm khối `env` của settings user/managed (chỉ **tên** biến, enum, và so khớp băm của URL) để giải thích. Không phép mồi nào mang key thật.
4. **Key thật chỉ đi tới base URL do admin nhập, và chỉ khi `settingSources: []`.** Gọi với nguồn settings mặc định có thể làm key thật đi theo `ANTHROPIC_BASE_URL` trong settings user (D9) → chỉ phép mồi (token giả) mới chạy với nguồn mặc định. Đây cũng là bài học cho 069 (epic 5: không ghép key với URL người khác đặt).
5. **G4 có hai nguồn, chỉ một là bằng chứng.** `supportedModels()` của SDK là danh sách của Claude Code (có thể chỉ alias), **không** phải của LiteLLM. Danh sách LiteLLM lấy bằng `GET <base>/v1/models` với virtual key (không tốn token; Cần kiểm chứng). Bằng chứng mạnh nhất là một lần gọi thành công với model `--model`. Tên model của LiteLLM có thể là alias nội bộ → chỉ in tên khớp mẫu id công khai của Claude, phần còn lại chỉ đếm.
6. **Cỡ: sát trần M.** Phép thử có 2 lần gọi thật + 4 phép mồi + đọc settings + danh sách model + phán quyết. Ước lượng ~1–1,5 ngày. Đường cắt nếu vượt: AC-12 (`supportedModels()` của SDK) và phiên bản LiteLLM (trong AC-11) là phần dời được; không tách story vì campaign gom một lần chạy tay chung với 065 (tách thêm là thêm vòng user chạy).
7. **Dependency ~381 MB vào lockfile từ bây giờ.** Để chạy phép thử trên laptop, gói SDK phải được `pnpm install` ở đó, nên lockfile phải có nó từ 064 (sớm hơn 069). Mọi workspace đều cài khi `pnpm install` ở gốc repo; điều cần giữ là **đồ thị phụ thuộc của `core-translate`/tool dịch chat** không kéo SDK (G9). Nếu tải gói native bị chặn ở máy công ty, cờ `--claude <path>` trỏ `claude.exe` sẵn có (G6 đầy đủ để 065).
8. **Rủi ro phép mồi URL treo lâu.** Claude Code có thể retry lỗi kết nối nhiều lần (Cần kiểm chứng). Phép mồi có hạn giờ riêng (mặc định 60 s); hết giờ được hiểu là "không thành công" (không bị đè) — chỉ "thành công" mới là tín hiệu bị đè, nên hết giờ không làm sai phán quyết.
9. **PowerShell lưu lịch sử lệnh** (PSReadLine `ConsoleHost_history.txt`): `$env:X = "sk-…"` có thể nằm lại trên đĩa. Vì vậy mặc định lệnh **tự hỏi key, không hiện ký tự** khi chạy trong terminal; biến môi trường chỉ là đường cho chạy không tương tác (065 `--scheduler`). Không nhận key qua argv.
10. **Không e2e.** Lệnh CLI không có UI; mọi AC khoá bằng unit/test kiến trúc. Lần chạy thật trên Windows là việc tay (AC-18), không chặn merge.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Chỗ đặt (mặc định câu hỏi 1, 2)
- **Lệnh**: `pnpm -s sdk-check` (script gốc `tsx apps/app/src/cli/sdk-check/main.ts`), thư mục `apps/app/src/cli/sdk-check/`: `main.ts` mỏng (lắp adapter thật như `cli/service/main.ts`) + `run-sdk-check.ts` thuần theo deps + các file nhỏ (`sdk-check-input.ts`, `machine-settings.ts`, `gateway-models.ts`, `sdk-check-verdict.ts`, `sdk-check-line.ts`). Không thêm vào `scripts/diagnose` (Node thuần, không có gói npm). 065 quyết định có thêm `--scheduler` vào chính lệnh này hay gọi nó từ `diagnose`.
- **Gọi SDK**: `packages/ai-core/src/infrastructure/agent-sdk/` (mới), export qua entry phụ **`@app/ai-core/agent-sdk`** (thêm `"./agent-sdk"` vào `exports`). Entry `"."` (`index.ts`) **không** import gì từ thư mục này → `core-translate` và tool dịch chat import `@app/ai-core` không bao giờ nạp SDK. 069 sẽ đặt provider `AgentSdkProvider` vào cùng entry phụ (chốt ở ADR của 069).
- **Dependency**:
  - `packages/ai-core/package.json`: `peerDependencies` `"@anthropic-ai/claude-agent-sdk": "0.3.337"` + `peerDependenciesMeta` `{ optional: true }`; `devDependencies` cùng phiên bản (để typecheck/test của ai-core). Không đặt ở `dependencies`.
  - `apps/app/package.json`: `dependencies` `"@app/ai-core": "workspace:*"` và `"@anthropic-ai/claude-agent-sdk": "0.3.337"` (**ghim đúng**, không `^`: SDK phát hành gần như hằng ngày, D6). Peer của SDK (`@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`): để pnpm tự cài peer (mặc định `auto-install-peers`); nếu `pnpm install` cảnh báo peer thiếu thì thêm tường minh vào `apps/app`. Cần kiểm chứng khi implement bằng `pnpm install` + `pnpm why`.
  - `packages/core-translate/package.json`: **không đổi**.
- **Đánh đổi so với các chỗ khác** (để orchestrator duyệt):

| | (a) Entry phụ trong `ai-core` + lệnh ở `apps/app/src/cli/` (**đề xuất**) | (b) Lệnh và gọi SDK đều ở `apps/app` | (c) Package mới `packages/ai-agent-sdk` |
|---|---|---|---|
| Luật "gọi model qua AI core" | Giữ (tiền lệ `probeClaudeCliVersion`) | **Vi phạm** luật bắt buộc trong `CLAUDE.md` | Giữ nếu coi package mới thuộc AI core, nhưng luật/ADR-0039 chưa nói tới |
| Kéo SDK vào `core-translate`/tool dịch chat | Không (peer optional + entry phụ; G9 Cần kiểm chứng với pnpm) | Không | Không |
| Làm lại ở 069 | Ít: provider thêm cạnh phép thử, cùng chỗ dựng tuỳ chọn và cùng seam `query` tiêm vào | Phải dời code vào ai-core | Phải chốt tên/ranh giới package ngay (quyết định cỡ ADR quá sớm) |
| Đi trước quyết định 069 | Một phần (chỗ đặt entry phụ, peer optional); đảo dễ vì chỉ có phép thử | Không | Nhiều |

### D-2. Đầu vào (mặc định câu hỏi 3)
- **Base URL**: biến `SDK_CHECK_BASE_URL`; vắng và stdin là TTY → hỏi (hiện ký tự); vắng và không TTY → `FAIL base_url_unset` exit 2. Kiểm như 067 sẽ kiểm: URL tuyệt đối, scheme **`https:`** (GATE 1 lần 2), không `user:pass@`, không query, không fragment; sai → `FAIL base_url_invalid` exit 2 (không in giá trị). Không có cờ argv cho base URL.
- **Key (virtual key admin)**: biến `SDK_CHECK_TOKEN`; vắng và TTY → hỏi **không hiện ký tự** (raw mode, không echo, Enter kết thúc, Ctrl+C huỷ → exit 130); vắng và không TTY → `FAIL token_unset` exit 2. Rỗng/chỉ khoảng trắng → `FAIL token_unset`. **Không** có cờ argv nhận key; mọi cờ lạ (kể cả `--token`, `--key`) → `usage` exit 2. Không đọc key từ file.
- Không đọc biến `ANTHROPIC_*` của shell làm đầu vào (tránh nhầm với cấu hình Claude Code của máy); chỉ báo **tên** các biến `ANTHROPIC_*`/`CLAUDE_*` đang có trong process cha (AC-10, G3).
- Cờ: `--model <tên>` (mặc định `sonnet`; tên model gửi qua `Options.model`), `--timeout <giây 10-600>` cho lần gọi thật (mặc định 180), `--canary-timeout <giây 5-300>` (mặc định 60), `--claude <đường dẫn tuyệt đối>` (→ `pathToClaudeCodeExecutable`; vắng = binary đóng gói của SDK), `--skip-models`, `--raw` (in stderr của process Claude Code ra stderr để tự đọc; key **vẫn bị che**), `--help`.

### D-3. Phép thử trong `@app/ai-core/agent-sdk`
- `probeAgentSdkCall(input, deps?)`:
  - `input`: `{ credentialVar: "ANTHROPIC_AUTH_TOKEN" | "ANTHROPIC_API_KEY", token, baseUrl, settingSources: "none" | "default", model, timeoutMs, claudePath?, passthroughEnv: Record<string,string>, onStderr? }`.
  - `deps`: `{ query?: AgentSdkQueryFn, makeTempDir?, removeDir? }`; vắng `query` → nạp SDK bằng `import()` động (`loadAgentSdkQuery()`); lỗi nạp → `AgentSdkProbeFailure("sdk_not_installed")`.
  - `AgentSdkQueryFn`: kiểu hẹp **của ta** (chỉ phần dùng tới: async iterable message có `type`/`subtype`/`apiKeySource`/`claude_code_version`/`model`/`tools`/`mcp_servers`/`error`/`is_error`/`usage`, cộng `supportedModels()`, `accountInfo()`, `close?()`); adapter thật kiểm khớp kiểu SDK lúc compile (`satisfies` với `Options` của SDK).
  - Tuỳ chọn gửi SDK (cố định, khoá bằng test): `prompt` = hằng số `SDK_PROBE_PROMPT` (một câu cố định không chứa dữ liệu công ty, yêu cầu trả lời một từ); `tools: []`; `maxTurns: 1`; `persistSession: false`; `strictMcpConfig: true`; `settingSources: []` khi `"none"`, **không đặt** khi `"default"`; `cwd` = thư mục tạm rỗng mới (tiền tố `ghit-sdk-`), xoá best-effort có retry sau lần gọi (bài học EPERM S0.1); `abortController` huỷ khi quá `timeoutMs`; `model`; `pathToClaudeCodeExecutable` nếu có; `stderr` → `onStderr` (đã che key). `env` = `passthroughEnv` + `ANTHROPIC_BASE_URL` + **đúng một** biến credential + `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` + `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`.
  - Trả `AgentSdkProbeResult`: `{ outcome: "ok" | "rejected", code: string | null, ms, claudeCodeVersion, apiKeySource, apiProvider, model, toolsCount, mcpCount, inputTokens, outputTokens }`. `ok` = có result `subtype: "success"` và `is_error` không `true`. `code` (khi `rejected`), theo thứ tự ưu tiên: giá trị `error` của assistant message (enum ở Hiện trạng) → `subtype` lỗi của result → `is_error` không có enum → `api_error` → hết giờ → `timeout` → SDK ném lỗi → `sdk_error` → kết thúc không có result → `no_result`. **Không bao giờ** trả/ghi văn bản trả lời, văn bản lỗi, `String(error)`, `email`, `organization`.
  - Chuỗi trả về được lọc: `apiKeySource` chỉ nhận giá trị trong enum của SDK, khác → `other`; `apiProvider` tương tự; `model` và `claudeCodeVersion` qua `safeId()` (mẫu `^[A-Za-z0-9._:/-]{1,64}$`, không chứa `://`), khác → `custom`.
- `probeAgentSdkModels(input, deps?)`: cùng tuỳ chọn khoá (`settingSources: []`), gọi `supportedModels()` trên Query, đóng phiên **trước khi** gửi prompt nếu SDK cho phép (Cần kiểm chứng: `supportedModels()` có cần một lượt chạy không; nếu cần, lấy ngay trong lần gọi `probeAgentSdkCall` đầu tiên thành công và không gọi thêm). Trả `{ total, names }` với `names` = các `value`/`resolvedModel` khớp mẫu id Claude công khai (D-5).
- Kiểm kiến trúc ai-core: chỉ file trong `infrastructure/agent-sdk/` được import `@anthropic-ai/claude-agent-sdk`; đồ thị import từ `index.ts` không chạm `infrastructure/agent-sdk/`; vẫn không file nào ngoài `infrastructure/claude-cli/` import `node:child_process` (SDK tự spawn bên trong gói).

### D-4. Kế hoạch chạy của `sdk-check` (thứ tự cố định)

| # | Dòng | Gọi | Token | Base URL | Nguồn settings | Trả lời |
|---|---|---|---|---|---|---|
| 1 | `env` | không | – | – | – | Node, phiên bản SDK (đọc `package.json` của gói), nền tảng, `executable=bundled\|custom`, `passthrough=<tên biến>`, `parentEnv=<tên ANTHROPIC_*/CLAUDE_* có trong process cha>`, `baseUrl=https hash=<8 hex>` |
| 2 | `settings` | không (đọc file) | – | – | – | G3 tĩnh: AC-10 |
| 3 | `call var=ANTHROPIC_AUTH_TOKEN` | SDK | **thật** | admin nhập | none | G2 (Bearer), G3 (`[]` còn chạy), G4 |
| 4 | `call var=ANTHROPIC_API_KEY` | SDK | **thật** | admin nhập | none | G2 (`x-api-key`) |
| 5 | `canary kind=key sources=none` | SDK | giả | admin nhập | none | G3: managed/`~/.claude.json` đè token? |
| 6 | `canary kind=key sources=default` | SDK | giả | admin nhập | default | D9: settings user đè token? (thông tin) |
| 7 | `canary kind=url sources=none` | SDK | giả | `https://sdk-check.invalid` | none | G3: managed ghim URL? |
| 8 | `canary kind=url sources=default` | SDK | giả | `https://sdk-check.invalid` | default | D9: settings user đè URL? (thông tin) |
| 9 | `models source=gateway` | `fetch` | thật, rồi giả | admin nhập | – | G4 (danh sách LiteLLM), LiteLLM có kiểm key không, phiên bản LiteLLM |
| 10 | `models source=sdk` | SDK | thật | admin nhập | none | Danh sách của Claude Code (thông tin) |
| 11 | `RESULT` | – | – | – | – | Phán quyết G2/G3/G4 + đề xuất |

- Token giả: hằng số cố định `sdk-check-invalid-token` (không giống định dạng key thật).
- Phép mồi `rejected` → dòng `OK result=rejected code=<mã>`; `ok` → dòng `FAIL result=accepted` (bị đè). Phép mồi URL: `code` cho biết request có tới server thật không — mã kiểu xác thực (`authentication_failed`) nghĩa là URL bị đè sang một server thật (mà token giả bị từ chối); mã kết nối/hết giờ nghĩa là URL của app được tôn trọng. Ánh xạ mã nào là "lỗi kết nối" **Cần kiểm chứng** trên máy thật (khả năng `unknown`/`server_error`/`api_error`); không chắc → phán quyết `unknown` cho phần đó.
- `--skip-models` bỏ dòng 9–10.

### D-5. Định dạng dòng (mặc định câu hỏi 4)
- Mỗi dòng: `sdk-check <tên> <OK|FAIL|WARN|INFO> key=value …`; giá trị chỉ là mã, enum, số, phiên bản, tên biến, băm. Dòng cuối luôn là `sdk-check RESULT …` (kể cả khi FAIL sớm ở đầu vào: `sdk-check FAIL <mã>` là dòng cuối, không có RESULT).
- Mẫu id Claude công khai để được in tên: `^(anthropic/)?claude-[a-z0-9][a-z0-9.\-]{0,62}$` (chữ thường). Tên khác chỉ đếm (`other=<n>`). Alias `sonnet`/`opus`/`haiku` (danh sách cố định) cũng được in.
- Băm base URL: 8 ký tự hex đầu của sha256 của URL đã chuẩn hoá (`new URL(x).href` bỏ `/` cuối) — để so khớp với URL trong settings/managed mà không in giá trị, và cho G16.
- Mẫu (số minh hoạ):
```
sdk-check env      INFO node=v24.9.0 sdk=0.3.337 platform=win32 executable=bundled passthrough=PATH,SystemRoot,TEMP,USERPROFILE,HTTPS_PROXY parentEnv=none baseUrl=https hash=1a2b3c4d
sdk-check settings INFO user=present userEnv=ANTHROPIC_BASE_URL,ANTHROPIC_AUTH_TOKEN userBaseUrl=same userApiKeyHelper=no userHooks=UserPromptSubmit managed=absent
sdk-check call     OK   var=ANTHROPIC_AUTH_TOKEN sources=none ms=8300 claudeCode=2.1.329 apiKeySource=none apiProvider=firstParty model=claude-sonnet-4-5 tools=0 mcp=0 in=24 out=3
sdk-check call     FAIL var=ANTHROPIC_API_KEY sources=none code=authentication_failed ms=1200
sdk-check canary   OK   kind=key sources=none result=rejected code=authentication_failed ms=900
sdk-check canary   FAIL kind=key sources=default result=accepted ms=7400
sdk-check canary   OK   kind=url sources=none result=rejected code=timeout ms=60000
sdk-check canary   OK   kind=url sources=default result=rejected code=authentication_failed ms=1100
sdk-check models   OK   source=gateway status=200 total=9 claude=3 names=claude-sonnet-4-5,claude-haiku-4-5,claude-opus-4-1 other=6 authEnforced=yes litellm=1.77.3
sdk-check models   INFO source=sdk total=4 names=sonnet,opus,haiku,claude-sonnet-4-5
sdk-check RESULT   g2=pass g3=pass g4=pass var=ANTHROPIC_AUTH_TOKEN decision=continue
```

### D-6. Phán quyết (dòng `RESULT`, hàm thuần `decideSdkCheck`)
- **G2** `pass` nếu dòng 3 hoặc 4 `OK`; `fail` nếu cả hai `rejected` **và** phép mồi key/none `rejected` (credential của app được dùng nhưng LiteLLM từ chối cả hai cách); còn lại `unknown`. `var=` liệt kê biến chạy được (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, cả hai, hoặc `none`).
- **G3** `fail` nếu phép mồi key/none `accepted` (token của app bị thay ngay cả khi `settingSources: []` → key theo member không thể đúng), **hoặc** phép mồi URL/none tới server thật/`accepted` mà `managedBaseUrl` ≠ `same`; `pass` nếu G2 `pass` và hai phép mồi `none` đều `rejected` với URL không bị đè; `pass_pinned` nếu như `pass` nhưng URL bị managed ghim đúng bằng URL admin nhập (`managedBaseUrl=same`: chạy được, nhưng cài đặt base URL của 067 không có tác dụng trên máy này); còn lại `unknown`. Phép mồi `sources=default` không đổi phán quyết (chỉ xác nhận D9; app luôn chạy `settingSources: []`).
- **G4** `pass` nếu có dòng `call OK` với `model` khớp mẫu Claude hoặc alias (lần gọi thật là bằng chứng); `fail` nếu `models source=gateway` `OK` với `claude=0` và không dòng `call` nào OK; còn lại `unknown`.
- **decision**: `stop` nếu G3 hoặc G4 `fail` (điểm dừng epic 11.2); `ask_litellm_ops` nếu G2 `fail` (epic: nhờ bên vận hành LiteLLM, chưa dừng); `incomplete` nếu có `unknown`; `continue` khi cả ba `pass`/`pass_pinned`.
- Exit: `0` nếu `continue`; `1` cho mọi phán quyết khác hoặc lỗi chạy; `2` đầu vào sai; `130` huỷ khi đang hỏi key. Phán quyết là gợi ý, quyết định cuối ghi trong file spike (user + orchestrator).

### D-7. File spike (mặc định câu hỏi 5)
- File mới **`docs/spikes/claude-agent-sdk.md`**, dùng chung cho 064 và 065 (065 thêm mục của mình vào cùng file): mục "064: SDK ↔ LiteLLM và cấu hình máy" gồm: chuẩn bị (pnpm install, Node), lệnh chạy PowerShell (không gõ key vào dòng lệnh), bảng đọc từng dòng, **bảng để user điền** (một hàng mỗi dòng output, cột "Kết quả gõ lại"), bảng phán quyết G2/G3/G4 → hành động (bản chép của D-6 + đường lùi epic 10.1), ô "Quyết định: đi tiếp / dừng / hỏi vận hành LiteLLM — ngày, người", mục "Hệ quả cho 067/069" (biến credential chọn, có cần `settingSources: []` không, base URL bị ghim không, tên model cho cấu hình). Có câu nhắc: **không** gửi output `--raw`.
- `docs/spikes/diagnose.md` thêm một mục ngắn "Kiểm Agent SDK ↔ LiteLLM (`sdk-check`)" trỏ tới file trên. `apps/app/src/CLAUDE.md` thêm `cli/sdk-check/` vào cây thư mục và luật import. `docs/operations/README.md` không đổi (lệnh không chạy nền).

## Acceptance criteria

Không e2e (lệnh CLI, không UI). "Fake SDK" = `AgentSdkQueryFn` kịch bản tiêm vào; "fake fetch", "fake fs" tương tự; không test nào gọi mạng thật hay Claude thật.

```gherkin
Scenario: AC-1 Thiếu hoặc sai đầu vào thì dừng trước khi gọi SDK
  Given stdin không phải TTY
  When chạy sdk-check thiếu SDK_CHECK_TOKEN (hoặc rỗng/chỉ khoảng trắng)
  Then dòng cuối là "sdk-check FAIL token_unset", exit 2
  And thiếu SDK_CHECK_BASE_URL thì "sdk-check FAIL base_url_unset", exit 2
  And SDK_CHECK_BASE_URL là "http://…", có "user:pass@", có query, có fragment, hoặc không phải URL tuyệt đối thì "sdk-check FAIL base_url_invalid", exit 2
  And output không chứa giá trị đã nhập
  And fake SDK và fake fetch không nhận lần gọi nào

Scenario: AC-2 Key không bao giờ nhận qua argv, hỏi không hiện ký tự khi chạy tay
  Given argv có "--token x", "--key x" hoặc một cờ không có trong USAGE
  Then in USAGE ra stderr, dòng cuối "sdk-check FAIL usage", exit 2
  Given stdin là TTY và SDK_CHECK_TOKEN vắng
  When người dùng gõ key rồi Enter
  Then không ký tự nào của key được ghi ra stdout/stderr (chỉ dòng nhắc cố định)
  And Ctrl+C khi đang hỏi thì exit 130, không gọi SDK

Scenario: AC-3 SDK chưa cài
  Given nạp "@anthropic-ai/claude-agent-sdk" bằng import động thất bại
  When chạy sdk-check với đầu vào hợp lệ
  Then dòng "sdk-check env" vẫn in (sdk=missing), dòng cuối "sdk-check FAIL sdk_not_installed", exit 1
  And không in stack trace hay thông báo lỗi gốc

Scenario: AC-4 Mọi lần gọi SDK dùng bộ tuỳ chọn cố định
  Given fake SDK ghi lại mọi { prompt, options } nhận được
  When sdk-check chạy đủ kế hoạch (dòng 3–8, 10)
  Then mọi lần gọi có prompt đúng bằng SDK_PROBE_PROMPT, tools = [], maxTurns = 1, persistSession = false, strictMcpConfig = true
  And cwd là thư mục tạm mới, rỗng lúc gọi, đã bị xoá sau lần gọi (kể cả khi lần gọi lỗi hoặc hết giờ)
  And sources=none có settingSources = []; sources=default không có khoá settingSources
  And env chứa đúng một trong ANTHROPIC_AUTH_TOKEN / ANTHROPIC_API_KEY, có ANTHROPIC_BASE_URL, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1, CLAUDE_CODE_DISABLE_AUTO_MEMORY=1
  And env không chứa biến ANTHROPIC_* hay CLAUDE_* nào khác lấy từ process cha (process cha có ANTHROPIC_BASE_URL, ANTHROPIC_API_KEY, CLAUDE_CONFIG_DIR giả)
  And env có các biến hệ thống/proxy/CA trong danh sách cho phép nếu process cha có (PATH, SystemRoot, TEMP, USERPROFILE, HTTPS_PROXY, NODE_EXTRA_CA_CERTS…)
  And có --claude <path> thì pathToClaudeCodeExecutable = path; không có thì không đặt

Scenario: AC-5 Key thật chỉ đi tới base URL admin nhập, với settingSources rỗng
  Given fake SDK và fake fetch ghi lại mọi lần gọi
  When sdk-check chạy đủ kế hoạch
  Then mọi lần gọi SDK mà env chứa key thật đều có ANTHROPIC_BASE_URL bằng URL admin nhập và settingSources = []
  And mọi lần gọi có settingSources mặc định hoặc base URL "https://sdk-check.invalid" đều dùng token giả "sdk-check-invalid-token"
  And fake fetch chỉ nhận URL có origin bằng origin của base URL admin nhập

Scenario: AC-6 G2: thử cả hai biến credential
  Given fake SDK trả success cho ANTHROPIC_AUTH_TOKEN và assistant error "authentication_failed" cho ANTHROPIC_API_KEY
  When sdk-check chạy
  Then có dòng "sdk-check call OK var=ANTHROPIC_AUTH_TOKEN sources=none" kèm ms, claudeCode, apiKeySource, apiProvider, model, tools, mcp, in, out
  And có dòng "sdk-check call FAIL var=ANTHROPIC_API_KEY sources=none code=authentication_failed ms=<n>"
  And dòng RESULT có "g2=pass" và "var=ANTHROPIC_AUTH_TOKEN"
  And khi cả hai OK thì var=ANTHROPIC_AUTH_TOKEN,ANTHROPIC_API_KEY

Scenario: AC-7 Phân loại kết quả lần gọi chỉ ra mã
  Given lần lượt các kịch bản fake SDK: assistant error "model_not_found"; result subtype "error_during_execution"; result is_error=true không có error enum; không có result rồi kết thúc; ném Error có message chứa key và URL; treo quá --timeout
  Then code lần lượt là model_not_found, error_during_execution, api_error, no_result, sdk_error, timeout
  And kịch bản treo bị huỷ qua abortController trong khoảng --timeout (đồng hồ test), lệnh vẫn chạy tiếp các dòng sau
  And apiKeySource ngoài enum của SDK in "other"; model hoặc claudeCode không khớp safeId in "custom"
  And không dòng nào chứa văn bản trả lời của model hay văn bản lỗi

Scenario: AC-8 G3: phép mồi token
  Given fake SDK chấp nhận (success) lần gọi có token giả và settingSources = []
  When sdk-check chạy
  Then có dòng "sdk-check canary FAIL kind=key sources=none result=accepted"
  And RESULT có "g3=fail" và "decision=stop", exit 1
  Given fake SDK từ chối token giả khi settingSources = [] nhưng chấp nhận khi settingSources mặc định
  Then dòng "canary … kind=key sources=none" là OK result=rejected, dòng "kind=key sources=default" là FAIL result=accepted
  And phán quyết G3 không bị dòng sources=default làm thành fail

Scenario: AC-9 G3: phép mồi URL
  Given base URL của phép mồi là "https://sdk-check.invalid"
  When fake SDK trả mã kiểu kết nối (hoặc treo tới --canary-timeout) cho phép mồi URL/none
  Then dòng "canary OK kind=url sources=none result=rejected code=<mã>" và phần URL của G3 là không bị đè
  When fake SDK trả "authentication_failed" hoặc success cho phép mồi URL/none và dòng settings có managedBaseUrl khác "same"
  Then RESULT có "g3=fail"
  When như trên nhưng managedBaseUrl=same và các điều kiện pass khác đạt
  Then RESULT có "g3=pass_pinned"

Scenario: AC-10 Đọc settings user/managed chỉ in tên, enum và so khớp băm
  Given fake fs có settings user với env { ANTHROPIC_BASE_URL: <URL admin>, ANTHROPIC_AUTH_TOKEN: "sk-u-SECRET" }, apiKeyHelper, hooks UserPromptSubmit
  And managed settings có env { ANTHROPIC_BASE_URL: "https://other.example" }, allowedProviders ["customEndpoint"], forceLoginMethod "console", forceLoginOrgUUID "<uuid>"
  When sdk-check chạy
  Then dòng settings có userEnv=ANTHROPIC_AUTH_TOKEN,ANTHROPIC_BASE_URL (tên, sắp xếp), userBaseUrl=same, userApiKeyHelper=yes, userHooks=UserPromptSubmit
  And managed=present, managedEnv=ANTHROPIC_BASE_URL, managedBaseUrl=different, allowedProviders=customEndpoint, forceLoginMethod=console, forceLoginOrgUUID=set
  And output không chứa "sk-u-SECRET", "other.example", giá trị uuid hay URL admin
  And file không có thì =absent; JSON hỏng thì =invalid; tên biến không khớp ^[A-Z][A-Z0-9_]{0,63}$ thì chỉ đếm (envOther=<n>)
  And parentEnv liệt kê tên biến ANTHROPIC_*/CLAUDE_* có trong process cha, không giá trị

Scenario: AC-11 G4: danh sách model của LiteLLM không tốn token
  Given fake fetch trả 200 cho GET <base>/v1/models với Authorization "Bearer <key thật>" gồm id claude-sonnet-4-5, anthropic/claude-haiku-4-5, gpt-x, noi-bo-alias, và header phiên bản LiteLLM "1.77.3"
  And trả 401 cho cùng URL với token giả
  When sdk-check chạy
  Then dòng "sdk-check models OK source=gateway status=200 total=4 claude=2 names=anthropic/claude-haiku-4-5,claude-sonnet-4-5 other=2 authEnforced=yes litellm=1.77.3"
  And không in "gpt-x" hay "noi-bo-alias"
  And fetch lỗi mạng/TLS thì "models WARN source=gateway code=network", HTTP khác 2xx thì "code=http_<status>", JSON không đúng dạng thì "code=bad_output" (không in body)
  And token giả nhận 200 thì authEnforced=no; header phiên bản vắng hoặc không khớp semver thì litellm=unknown
  And --skip-models thì không có dòng models và không gọi fetch

Scenario: AC-12 Danh sách model của Claude Code (thông tin)
  Given fake SDK trả supportedModels() gồm "sonnet", "claude-opus-4-1", "Noi bo"
  Then dòng "sdk-check models INFO source=sdk total=3 names=claude-opus-4-1,sonnet"
  And supportedModels() lỗi thì "models WARN source=sdk code=<mã>"

Scenario: AC-13 Phán quyết và exit code
  Given các tổ hợp kết quả dòng 3–10 (bảng test theo D-6)
  Then RESULT in g2, g3, g4, var, decision đúng bảng D-6
  And decision=stop khi G3 hoặc G4 fail; ask_litellm_ops khi G2 fail; incomplete khi có unknown; continue khi cả ba pass/pass_pinned
  And exit 0 chỉ khi decision=continue; còn lại exit 1

Scenario: AC-14 Không lộ key, URL, host, nội dung
  Given key "sk-admin-SECRET-123", base URL "https://litellm.noibo.example/v1"
  And fake SDK trả văn bản trả lời "CONTENT-CANARY", văn bản lỗi và stderr chứa key, URL và host
  And fake fetch trả body chứa key và host
  When sdk-check chạy không có --raw
  Then stdout + stderr không chứa "sk-admin-SECRET-123", "litellm.noibo.example", "CONTENT-CANARY", "/v1"
  When chạy với --raw
  Then stderr có thể chứa host nhưng không bao giờ chứa key (thay bằng "***")
  And lỗi bất ngờ trong lúc chạy chỉ in "sdk-check FAIL internal", exit 1

Scenario: AC-15 Dependency SDK không vào core-translate và entry chính của ai-core
  Given repo sau 064
  Then chỉ file trong packages/ai-core/src/infrastructure/agent-sdk/ import "@anthropic-ai/claude-agent-sdk" (test kiến trúc ai-core; thêm tạm import vào file khác thì đỏ)
  And đồ thị import tĩnh từ packages/ai-core/src/index.ts không chạm infrastructure/agent-sdk/
  And packages/core-translate/package.json không có "@anthropic-ai/claude-agent-sdk" và không file nào của core-translate import "@app/ai-core/agent-sdk" hay SDK
  And packages/ai-core/package.json có SDK ở peerDependencies (optional) + devDependencies, không ở dependencies; apps/app/package.json ghim "0.3.337"
  And "pnpm install --frozen-lockfile", "pnpm typecheck", "pnpm test" xanh và không test nào cần mạng

Scenario: AC-16 Luật import của CLI sdk-check phía app
  Given mọi file .ts không phải test trong apps/app/src/cli/sdk-check/
  Then chỉ import node built-in, "@app/ai-core/agent-sdk", shared/ và file cùng thư mục
  And không import tools/, contexts/, server/, test-harness/, composition-root.ts, và không import trực tiếp "@anthropic-ai/claude-agent-sdk"

Scenario: AC-17 Tài liệu chạy và file spike để điền
  Given repo sau 064
  Then có docs/spikes/claude-agent-sdk.md với mục 064: cách chạy (không gõ key vào dòng lệnh), bảng đọc từng dòng, bảng để user điền, bảng phán quyết G2/G3/G4 → hành động (gồm đường lùi epic 10.1), ô quyết định, mục hệ quả cho 067/069
  And docs/spikes/diagnose.md có mục trỏ tới file đó; apps/app/src/CLAUDE.md có cli/sdk-check/ và luật import
  And scripts/docs/doc-paths.test.ts xanh

Scenario: AC-18 (thủ công, không chặn merge) Chạy thật trên laptop Windows công ty
  Given pnpm install trên laptop, SDK_CHECK_BASE_URL và key admin
  When user chạy "pnpm -s sdk-check" (một lần chung với 065)
  Then user gõ lại các dòng output vào docs/spikes/claude-agent-sdk.md, orchestrator ghi quyết định đi tiếp/dừng theo D-6
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/cli/sdk-check/sdk-check-input.test.ts`, `run-sdk-check.test.ts` |
| AC-2 | unit + process | `sdk-check-input.test.ts` (prompt ẩn với stdin/TTY giả), `apps/app/src/cli/sdk-check/sdk-check.process.test.ts` (usage, token_unset; không gọi SDK) |
| AC-3 | unit | `packages/ai-core/src/infrastructure/agent-sdk/agent-sdk-probe.test.ts` (loader tiêm vào ném lỗi), `run-sdk-check.test.ts` |
| AC-4 | unit | `agent-sdk-probe.test.ts` |
| AC-5 | unit | `run-sdk-check.test.ts` |
| AC-6 | unit | `run-sdk-check.test.ts` |
| AC-7 | unit | `agent-sdk-probe.test.ts` |
| AC-8 | unit | `run-sdk-check.test.ts`, `sdk-check-verdict.test.ts` |
| AC-9 | unit | `run-sdk-check.test.ts`, `sdk-check-verdict.test.ts` |
| AC-10 | unit | `apps/app/src/cli/sdk-check/machine-settings.test.ts` |
| AC-11 | unit | `apps/app/src/cli/sdk-check/gateway-models.test.ts` |
| AC-12 | unit | `agent-sdk-probe.test.ts`, `run-sdk-check.test.ts` |
| AC-13 | unit | `sdk-check-verdict.test.ts` |
| AC-14 | unit | `run-sdk-check.test.ts`, `agent-sdk-probe.test.ts` |
| AC-15 | test kiến trúc + lệnh | `packages/ai-core/src/architecture.test.ts`, `packages/core-translate/src/architecture.test.ts`, `pnpm verify` |
| AC-16 | test kiến trúc | `apps/app/src/architecture.test.ts` (luật mới cho `cli/sdk-check/`) |
| AC-17 | test docs + review | `scripts/docs/doc-paths.test.ts` |
| AC-18 | thủ công | `docs/spikes/claude-agent-sdk.md` |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Gateway LLM (LiteLLM)**, **Virtual key**, **Kiểm Agent SDK ↔ gateway** (`sdk-check`, `probeAgentSdkCall`), **Phép thử mồi** (canary).
- Aggregate / invariant / event: không aggregate, không event, không bảng. Invariant mới của AI core (đã ghi vào `bounded-contexts/ai-core.md`): entry `@app/ai-core` không bao giờ nạp Agent SDK; chỉ entry phụ `@app/ai-core/agent-sdk` chạm SDK; credential thật chỉ ghép với base URL do bên gọi truyền và chỉ khi `settingSources: []`.
- Port mới hoặc đổi: không đổi `AiProvider`. Thêm seam kỹ thuật `AgentSdkQueryFn` (kiểu hẹp của `query()`, tiêm vào để test) trong entry phụ — 069 dùng lại.
- ADR cần viết: **không** ở 064. Chỗ đặt dependency (peer optional + entry phụ) là tạm, đảo được vì chỉ có phép thử; ADR "Provider `agent-sdk`" của 069 (epic 11.10 mục 2) chốt chính thức kèm kết quả G9.

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Provider `AgentSdkProvider`, structured output, bộ hợp đồng cho SDK (069).
- Khoá phiên G1/G7 (đọc kỹ message init, hook có chạy không), Task Scheduler G5, đo gói native G6, huỷ cây process G11, phân loại 401/429/hết budget G8, RAM/CPU (065). `sdk-check` chỉ in `tools`/`mcp` đếm từ message init như thông tin phụ.
- Biến thể cô lập `CLAUDE_CONFIG_DIR` riêng / HOME giả (đòn bẩy nếu G3 vướng `~/.claude.json`): ghi làm câu hỏi cho 065.
- Đọc policy registry Windows (HKLM/HKCU, MDM): không đọc; phép mồi là bằng chứng hành vi bao trùm cả nguồn này.
- Kho key 067, trang Cài đặt AI 068, mục SDK trong `diagnose`/trang Tình trạng (072).
- Gọi thử với structured output (`outputFormat`) qua LiteLLM (065/069).

## Câu hỏi mở
Mỗi câu có mặc định; orchestrator duyệt theo quyền uỷ của campaign.
- [ ] 1. **Lệnh đặt ở đâu?** Mặc định: `pnpm -s sdk-check`, `apps/app/src/cli/sdk-check/` (CLI nền tảng), không vào `scripts/diagnose` (Node thuần không nạp được gói npm). 065 tự quyết `--scheduler`.
- [ ] 2. **Gói SDK đặt ở đâu?** Mặc định: phương án (a) ở D-1 — gọi SDK trong `@app/ai-core/agent-sdk` (entry phụ), SDK là peer optional + devDependency của ai-core, dependency ghim `0.3.337` của `apps/app`; `core-translate` không đổi. Lý do chính: giữ luật "gọi model qua AI core" mà không kéo SDK vào tool dịch chat.
- [ ] 3. **Đọc key/base URL từ đâu khi chưa có kho 067?** Mặc định: `SDK_CHECK_BASE_URL` / `SDK_CHECK_TOKEN`; vắng mà chạy trong terminal thì hỏi (key không hiện ký tự); không argv, không file. Phương án khác: file `config/sdk-check.local.json` (đã gitignore) — bị loại vì để key dạng rõ trên đĩa lâu dài.
- [ ] 4. **In tên model nào?** Mặc định: chỉ tên khớp mẫu id Claude công khai (`claude-*`, `anthropic/claude-*`) và alias `sonnet|opus|haiku`; tên khác chỉ đếm. Nếu G4 cần biết alias nội bộ để cấu hình 069, user đọc bằng mắt ở máy (không gõ lại).
- [ ] 5. **File spike**: Mặc định `docs/spikes/claude-agent-sdk.md`, dùng chung 064 + 065, mẫu như D-7.
- [ ] 6. **`https` bắt buộc cho base URL?** Mặc định: có (GATE 1 lần 2 đã chốt https; 067 kiểm cùng luật). Nếu LiteLLM công ty chỉ có `http://` thì lệnh dừng với `base_url_invalid` và user báo lại — khi đó cần quyết định riêng (epic 5: chặn `http:` có thể làm hỏng cấu hình thật).
- [ ] 7. **`--model` mặc định**: `sonnet` (alias của Claude Code; LiteLLM phải có id tương ứng). Nếu lần gọi trả `model_not_found`, user chạy lại với `--model <id từ dòng models source=gateway>`.

## Cần kiểm chứng
- LiteLLM nhận `GET /v1/models` với virtual key qua `Authorization: Bearer` và trả `{ data: [{ id }] }`; có header phiên bản (tên header, vd. `x-litellm-version`). Cách kiểm: dòng `models source=gateway` trên máy thật; `code=http_<status>`/`bad_output` → đọc `--raw` tại chỗ.
- `fetch` của Node trên máy công ty có đi qua proxy (`HTTPS_PROXY`) không (Node chỉ dùng biến proxy khi bật `NODE_USE_ENV_PROXY=1`, tuỳ phiên bản). Cách kiểm: `models WARN code=network` trong khi `call OK` → thử lại với `NODE_USE_ENV_PROXY=1`; ghi vào file spike.
- Lỗi kết nối (phép mồi URL) hiện ra bằng mã nào (`unknown`/`server_error`/không có result) và Claude Code retry bao lâu. Cách kiểm: dòng `canary kind=url` trên máy thật + `ms`.
- `supportedModels()` có cần chạy một lượt không; phản ánh danh sách của gateway hay chỉ alias. Cách kiểm: AC-12 trên máy thật so với dòng gateway.
- Với `ANTHROPIC_API_KEY` trong env và `settingSources: []`, Claude Code có hỏi xác nhận "dùng key này" (lưu ở `~/.claude.json`) hay không ở chế độ SDK. Cách kiểm: dòng `call var=ANTHROPIC_API_KEY` (treo → `timeout`).
- pnpm có bỏ qua peer optional của `@app/ai-core` cho bên tiêu thụ không cài SDK (G9). Cách kiểm khi implement: `pnpm why @anthropic-ai/claude-agent-sdk` chỉ ra `apps/app` và devDependency của ai-core; 069 kiểm thêm với project ngoài.
- Đường dẫn managed settings trên Windows (`C:\Program Files\ClaudeCode\managed-settings.json` theo tài liệu Claude Code; bản cũ dùng `C:\ProgramData\ClaudeCode\`). Cách kiểm: implementer tra tài liệu công khai Claude Code lúc làm bước 5 và đọc cả hai đường dẫn nếu còn nghi; settings user: `%USERPROFILE%\.claude\settings.json`.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(ai-core): … (064)` / `feat(cli): … (064)`, TDD.)
1. **Dependency + khung entry phụ**: thêm SDK (peer optional + devDependency) vào `packages/ai-core`, `"./agent-sdk"` vào `exports` (file `src/agent-sdk.ts` rỗng tạm); `apps/app`: `@app/ai-core` + SDK ghim; `pnpm install`, commit `pnpm-lock.yaml`; mở rộng `packages/ai-core/src/architecture.test.ts` và `packages/core-translate/src/architecture.test.ts` (AC-15). Kiểm: `pnpm typecheck`, `pnpm test`, `pnpm why`.
2. **Tuỳ chọn và env của phép thử (thuần)**: `infrastructure/agent-sdk/probe-options.ts` (`buildProbeOptions`, danh sách env cho phép, `SDK_PROBE_PROMPT`, che key trong stderr) + test (AC-4).
3. **`probeAgentSdkCall` / `probeAgentSdkModels` / `loadAgentSdkQuery`** với `AgentSdkQueryFn` tiêm vào, thư mục tạm, hết giờ, phân loại, lọc chuỗi + test bằng fake SDK (AC-3, AC-7, AC-12, phần ai-core của AC-14). Adapter thật: `satisfies` kiểu SDK lúc compile, không chạy trong test.
4. **Đầu vào CLI**: `sdk-check-input.ts` (argv, env, hỏi ẩn qua stdin giả, kiểm base URL, băm) + test (AC-1, AC-2).
5. **Settings máy**: `machine-settings.ts` (fs + đường dẫn tiêm vào; tên biến, enum, băm so khớp) + test (AC-10).
6. **Model của gateway**: `gateway-models.ts` (fetch tiêm vào) + test (AC-11).
7. **Phán quyết + dòng**: `sdk-check-verdict.ts` (`decideSdkCheck`, bảng D-6), `sdk-check-line.ts` + test (AC-13).
8. **Điều phối**: `run-sdk-check.ts` (kế hoạch D-4, `runSdkCheckSafely`) + test (AC-5, AC-6, AC-8, AC-9, AC-14); luật `cli/sdk-check/` trong `apps/app/src/architecture.test.ts` (AC-16).
9. **Lệnh**: `main.ts`, script `sdk-check` ở `package.json` gốc, `sdk-check.process.test.ts` (usage, token_unset, không gọi SDK) (AC-2).
10. **Docs**: `docs/spikes/claude-agent-sdk.md` (mẫu D-7), mục trỏ trong `docs/spikes/diagnose.md`, `apps/app/src/CLAUDE.md` (cây + luật import), `docs/domain/bounded-contexts/ai-core.md` (thêm đường dẫn thật `packages/ai-core/src/infrastructure/agent-sdk/` sau khi có), dòng lệnh trong `CLAUDE.md` gốc nếu còn chỗ trong giới hạn (không số story). Kiểm: AC-17.
11. **Cổng**: `pnpm verify`, `git diff -- e2e/` rỗng; thêm AC-18 vào "Việc user phải làm tay" của campaign (gom với 065).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-10 | Analyst viết spec draft: 18 AC (16 unit/test kiến trúc, 1 docs, 1 thủ công Windows không chặn merge), không e2e, Cần UI: không. Gọi SDK trong entry phụ `@app/ai-core/agent-sdk` (giữ luật "qua AI core"), lệnh `pnpm -s sdk-check` ở `apps/app/src/cli/sdk-check/`; G3 bằng phép thử mồi (token giả, URL `.invalid`) + đọc tên biến trong settings; key thật chỉ đi tới URL admin nhập với `settingSources: []`. 7 câu hỏi mở đều có mặc định. Sửa `ubiquitous-language.md`, `bounded-contexts/ai-core.md`; không ADR (để 069) |
| GATE 1 | 2026-12-10 | Orchestrator duyệt (campaign sdk-admin-verify, quyền uỷ toàn bộ): chấp nhận 7 mặc định (lệnh `pnpm -s sdk-check`; entry phụ `@app/ai-core/agent-sdk`, SDK ghim 0.3.337 ở `apps/app`; key/URL từ `SDK_CHECK_*` hoặc hỏi ẩn; chỉ in tên `claude-*`; file spike `docs/spikes/claude-agent-sdk.md`; https bắt buộc; `--model sonnet`). Lockfile có SDK native từ 064 → ghi "Cần user xác nhận" |
| 2 Design | 2026-12-10 | Bỏ qua: Cần UI: không |
| 3 e2e | 2026-12-10 | Bỏ qua: lệnh CLI, không đổi hành vi người dùng trên web |
