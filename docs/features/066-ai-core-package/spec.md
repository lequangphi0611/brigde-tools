# 066 — Tách `ai-core`: port "một lần gọi AI" + provider `claude-cli`, không đổi hành vi

- Trạng thái: done
- Tool: platform (hạ tầng dùng chung gọi model): translator dùng qua `core-translate`; tool dịch chat dùng `core-translate` (không sửa code); prompt-coach và provider `agent-sdk` (069) dùng sau
- Context: **AI core** (mới, package `@app/ai-core`, generic) + **Translation** (`packages/core-translate`: adapter `ClaudeCliTranslator` đổi sang đi qua port, API công khai giữ nguyên). Phía app: chỉ đổi đường dẫn tới script giả trong test
- Cần UI: **không** (không đổi màn hình, route, migration hay định dạng cấu hình)

> **Nguồn:** `docs/product/epics/claude-sdk-migration.md` mục 11.3 (dòng 066), mục 5.1 (package mới, re-export), mục 4 (dòng "AI core", "`core-translate`"), mục 7.2 (port theo nhu cầu tool, không theo hình dạng Agent SDK), 11.9 (dòng ADR-0003/`CLAUDE.md`/context map), 11.10 mục 1. GATE 3: 066 chạy song song M0, không phụ thuộc 064. Cỡ M.

## User story
Là người (hoặc agent) sắp thêm provider `agent-sdk` (069) và tool AI thứ hai (prompt-coach), tôi muốn một package `ai-core` có port "một lần gọi AI có cấu trúc" và provider `claude-cli` là runner hiện tại dời sang, để tool gọi model mà không phải kéo gói dịch, thêm provider mới không phải sửa tool, và translator cùng tool dịch chat chạy y như cũ.

## Hiện trạng (dữ kiện, đọc repo ngày 2026-12-09)
- Runner ở `packages/core-translate/src/infrastructure/claude-cli/`: `claude-cli-runner.ts` (`runClaudeCli`, `CliRunFailure`, `fixedArgs`, `findEnvelope`, `readCliResult`, `probeClaudeCliVersion`), `cli-config.ts` (`CliConfigSchema`, `FORBIDDEN_CLI_FLAGS`, `checkCliConfig`, `loadCliConfig`, `extractConfiguredModel`, `CLI_CONFIG_FIELDS`), `kill-process-tree.ts`, `testing/fake-claude-cli.mjs` (mode ok/slow/hang/orphan/garbage/fail/wrapped + batch-*; trả `{ segments }` khi stdin có `<segment`, `{ translation }` khi không). Cùng thư mục là phần **của dịch**: `claude-cli-translator.ts`, `translation-prompt.ts`, `chunking.ts`, `claude-cli-engine-version.ts`.
- `ClaudeCliTranslator(configPath)`: mỗi lần `translate` đọc lại cấu hình (`not_configured` + mã + `field`), chia lô theo `maxInputChars`, gọi `runClaudeCli` tuần tự, map `CliRunFailure` → `TranslationFailure` (thông báo cố định theo `reason`, giữ thông báo riêng khi `hasCustomMessage`, `stderrTail` chỉ để log; `aborted` → `AbortError`), validate output bằng zod (`detail` `invalid_schema`/`duplicate_segment`/`unexpected_segment`/`missing_segment`/khôi phục chỗ giữ).
- `packages/core-translate/src/index.ts` export runtime: `TranslationFailure`, `protect`, `restore`, `hasTranslatableText`, `mergeGlossary`, `relevantTerms`, `termKey`, `normalizeTermText`, `glossaryVersion`, `GLOSSARY_VERSION_EMPTY`, `FakeTranslator`, `ClaudeCliTranslator`, `checkCliConfig`, `loadCliConfig`, `CLI_CONFIG_FIELDS`, `CliRunFailure`, `runClaudeCli`, `probeClaudeCliVersion`, `readCliResult`, `fixedArgs`, `claudeCliEngineVersion`, `extractConfiguredModel`, `CLAUDE_CLI_PROMPT_VERSION`, `translationCacheKey`, `cacheKeyString`, `InMemoryTranslationCache`, `CachingTranslator`; kèm các export `type`. Entry `@app/core-translate/testing`: `runTranslationCacheContract`, `runTranslatorContract`.
- Phía app chỉ import `@app/core-translate` (composition root, `ClaudeCliConfigProbe`, `cli-concurrency.ts`, `translate-issue`, harness). Đường dẫn chữ tới file bên trong package (tsc **không** bắt khi sai): `fake-claude-cli.mjs` trong `apps/app/src/composition-root.test.ts` (3 chỗ), `apps/app/src/tools/translator/cli/translate-issue/run-translate-issue.test.ts`, `apps/app/src/tools/translator/cli/translate-issue/translate-issue.process.test.ts`, `apps/app/src/tools/translator/contexts/operations/infrastructure/claude-cli-config-probe.test.ts`; `scripts/diagnose/checks.test.ts` import thẳng `claude-cli-runner.ts` (`fixedArgs`) và `cli-config.ts` (`checkCliConfig`, `FORBIDDEN_CLI_FLAGS`) để giữ đồng bộ với bản sao trong `scripts/diagnose/checks.mjs`.
- E2E dùng `ScriptedTranslator` và `ScriptedClaudeCliProbe` (nhánh fake), không chạm runner → không e2e nào phụ thuộc vị trí runner.
- Luật import của package: `packages/core-translate/src/architecture.test.ts` (không `apps/`, không `@app/app`). Vitest đã gom `packages/*/src/**/*.test.ts`; `pnpm typecheck` = `pnpm -r typecheck` (package mới có script `typecheck` là tự vào).
- Kiểm đường dẫn docs `scripts/docs/doc-paths.test.ts` quét tài liệu sống (`CLAUDE.md`, `apps/app/src/CLAUDE.md`, `docs/architecture/overview.md`, `docs/architecture/testing-harness.md`, `docs/domain/context-map.md`, `docs/domain/ubiquitous-language.md`, `docs/domain/bounded-contexts/*.md`, hướng dẫn tool…). `CLAUDE.md` gốc: tối đa 100 dòng, 8000 ký tự, dòng ≤ 400 ký tự, không số story ngoài khối code (hiện 78 dòng, 6855 ký tự; dòng luật Claude CLI dài 216 ký tự).
- Deploy chạy `pnpm install --frozen-lockfile` trên máy công ty (ADR-0027): thêm workspace package làm đổi `pnpm-lock.yaml` (importer mới + link `@app/ai-core` của `core-translate`), phải commit cùng.
- ADR lớn nhất hiện có: 0038 → ADR mới là **ADR-0039**.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 064/065 là spike (không viết port), 069 thêm provider `agent-sdk` *trên* port này. Platform 034 đã bị thay (GATE 4). prompt-coach 038 định gọi `runClaudeCli`: re-export giữ chạy được.
2. **Cỡ M hợp lý, không tách.** Phần lớn là `git mv` 4 file nguồn + 4 file test + script giả và sửa import; phần cần nghĩ là hình dạng port (D-2), cách `ClaudeCliTranslator` đọc cấu hình mà không đọc hai lần (D-4), và bộ test hợp đồng. Ước lượng khoảng một ngày.
3. **Credential theo lần gọi là phần đặt trước (YAGNI có chủ ý).** Epic yêu cầu, nhưng hình dạng thật (Bearer `ANTHROPIC_AUTH_TOKEN` hay `x-api-key` `ANTHROPIC_API_KEY`, base URL) chỉ rõ sau 064. Đề xuất: field tối thiểu, provider không hỗ trợ thì **từ chối** (fail closed), không âm thầm bỏ qua. Bỏ qua im lặng là lỗi nguy hiểm về sau: job của member (M2) sẽ chạy bằng `claude -p` của admin, trái GATE 1/GATE 3. Đổi hình dạng trước 067/069 rẻ vì chưa ai truyền credential.
4. **`cli-config` chứa hai khoá không phải của provider** (`concurrency`: hàng đợi của app; `maxInputChars`: chia lô của dịch). Tách là đổi định dạng `claude-cli.local.json` (đổi hành vi, đụng máy thật) → **không** tách ở 066: dời nguyên file, ghi vào ADR-0039 như nợ biết trước (071 xét lại `concurrency` khi chọn provider).
5. **Script giả `fake-claude-cli.mjs` biết định dạng `<segment>` của dịch.** Dời vào `ai-core` là để kiến thức của dịch nằm trong đồ test của package chung. Đề xuất chấp nhận (chỉ là đồ test, giữ nguyên hành vi để test cũ không đổi), thêm một mode trả JSON tuỳ ý cho "tool mẫu" (AC-14). Tách script làm hai là việc không đáng ở story không đổi hành vi (Câu hỏi 2).
6. **Validate output đặt ở đâu.** Epic 5.1 muốn "kết quả đã validate" ở core. Hôm nay validate (zod) và mã `detail` là của adapter dịch. Đưa validate vào port ở 066 có nguy cơ đổi `detail`/thông báo. Đề xuất: port trả `output: unknown` (JSON đã parse, chưa kiểm schema), bên gọi validate; thêm helper validate chung khi có provider thứ hai (069) nếu thấy lặp (Câu hỏi 3).
7. **"Tool dịch chat không sửa code" (T8) chỉ kiểm được bằng mặt API trong repo.** Repo không có code của tool dịch chat; spec 001 ghi lúc đó "chưa được dựng". Nếu tool đó lấy `core-translate` bằng cách chép riêng thư mục package (không qua workspace), nó sẽ phải chép thêm `ai-core`: không sửa code nhưng đổi cách lấy package. Cần kiểm chứng (Câu hỏi 1).
8. **`pnpm verify` không phủ máy thật.** Không đổi cờ, stdin, cwd, env, timeout hay định dạng cấu hình, và test cũ giữ nguyên assertion → rủi ro thấp. Vẫn đề xuất một lần dịch thật + `diagnose` sau deploy, gộp vào việc tay cuối chiến dịch (AC-17), không chặn merge.
9. **Không cần e2e mới.** Story không đổi hành vi người dùng; hợp đồng người dùng là `e2e/specs/**` đã khoá, phải xanh không sửa (AC-16). Mọi AC còn lại khoá bằng unit/test kiến trúc/lệnh.
10. **ADR-0003 không bị huỷ**: các bảo đảm an toàn (không shell, stdin, cwd tạm rỗng, cờ cố định, cờ cấm, `.cmd`/`.bat`, giới hạn 2 MB, kill cây process, test bằng script giả) giữ nguyên chữ; chỉ đổi **chỗ đặt** runner và **luật** "luôn qua `runClaudeCli`" → "qua AI core". ADR-0039 thay phần đó; ADR-0003 ghi "Thay một phần bởi ADR-0039" ở dòng trạng thái.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Package và chiều phụ thuộc
- Package mới `@app/ai-core` ở `packages/ai-core` (private, ESM, `exports` `"."` và `"./testing"` như `core-translate`), dependency `zod` (cấu hình CLI). Không có dependency ngoài mới.
- Chiều: `core-translate` → `ai-core` (một chiều). `ai-core` không import `apps/`, `@app/app`, `@app/core-translate`, `packages/core-translate`. `core-translate` chỉ import `ai-core` qua tên package (`@app/ai-core`, `@app/ai-core/testing` trong test), không đường dẫn tương đối vào `packages/ai-core/src`.
- `apps/app` **không** thêm dependency `@app/ai-core` ở 066: vẫn import qua re-export của `core-translate` (cũng là phép thử T8 trong repo). Phía app import thẳng `ai-core` khi cần (071).
- Cấu trúc (theo mẫu `core-translate`):

```
packages/ai-core/src/
  application/ai-provider.port.ts       # AiProvider, AiCallRequest, AiCallOptions, AiCallResult, AiCredential
  application/ai-call-failure.ts        # AiCallFailure, AiCallFailureReason
  application/ai-provider.contract.ts   # runAiProviderContract (vitest)
  infrastructure/fake-ai-provider.ts    # FakeAiProvider
  infrastructure/claude-cli/            # claude-cli-runner.ts, cli-config.ts, kill-process-tree.ts (git mv), claude-cli-provider.ts (mới), testing/fake-claude-cli.mjs (git mv)
  index.ts, testing.ts, architecture.test.ts
```

### D-2. Port `AiProvider` (theo nhu cầu tool, không theo hình dạng Agent SDK)
```ts
interface AiCallRequest {
  systemPrompt: string;
  content: string;              // dữ liệu không tin cậy: provider không bao giờ đặt vào argv/dòng lệnh/log/thông báo lỗi
  outputSchema: object;         // JSON Schema của output
  timeoutMs?: number;           // vắng → mặc định của provider (claude-cli: timeoutSeconds của cấu hình)
  credential?: AiCredential;    // tuỳ chọn theo lần gọi (067/069); provider không hỗ trợ → credential_unsupported
}
interface AiCredential { token: string; baseUrl?: string }   // tạm, có thể nới ở 067/069 theo kết quả 064
interface AiCallOptions { signal?: AbortSignal }
interface AiCallResult { output: unknown; model: string | null }   // output = JSON đã parse, CHƯA kiểm theo schema
interface AiProvider { readonly id: string; call(request: AiCallRequest, options?: AiCallOptions): Promise<AiCallResult> }
```
- Lỗi: `AiCallFailure extends Error { reason: AiCallFailureReason; hasCustomMessage: boolean; diagnostic: string }` với `AiCallFailureReason = "timeout" | "bad_output" | "process_failed" | "aborted" | "credential_unsupported"`. `diagnostic` (claude-cli: đuôi stderr 4 KB) chỉ để log local, không UI. Thông báo lỗi không bao giờ chứa `content`, `systemPrompt`, `token`, `baseUrl`. 069 thêm lý do mới (key sai, hết hạn mức, proxy không tới) mà không đổi lý do cũ.
- Không streaming, không tool, không nhiều lượt (ngoài phạm vi epic mục 4).

### D-3. Provider `claude-cli`
- `ClaudeCliProvider` (`id = "claude-cli"`) dựng từ một `CliConfig` **đã đọc** (`createClaudeCliProvider(config)` hoặc `new ClaudeCliProvider(config)`): `call()` gọi `runClaudeCli({ config (timeout = request.timeoutMs nếu có), schema: outputSchema, systemPrompt, stdin: content, signal })`, map `CliRunFailure` → `AiCallFailure` cùng `reason`, giữ `message`, `hasCustomMessage`, `stderrTail` → `diagnostic`. Có `credential` → ném `credential_unsupported` **trước khi** tạo thư mục tạm hay spawn.
- `runClaudeCli`, `CliRunFailure`, `fixedArgs`, `findEnvelope`, `readCliResult`, `probeClaudeCliVersion`, `checkCliConfig`, `loadCliConfig`, `extractConfiguredModel`, `FORBIDDEN_CLI_FLAGS`, `CLI_CONFIG_FIELDS`, các kiểu: dời nguyên code (git mv), chữ ký và thông báo không đổi; export từ `@app/ai-core`.
- `probeClaudeCliVersion` (kiểm `--version`, 009) ở lại cạnh runner trong provider `claude-cli` (đặc thù CLI, không qua port).

### D-4. `core-translate` sau 066
- `index.ts` giữ **đúng** danh sách export runtime và kiểu hiện có; nhóm CLI (`checkCliConfig`, `loadCliConfig`, `CliConfig`, `CliConfigResult`, `CliConfigProblemCode`, `CliConfigField`, `CLI_CONFIG_FIELDS`, `CliRunFailure`, `runClaudeCli`, `probeClaudeCliVersion`, `ClaudeCliProbeResult`, `readCliResult`, `fixedArgs`, `CliFailureReason`, `extractConfiguredModel`) thành re-export từ `@app/ai-core`, kèm chú thích JSDoc `@deprecated` (gợi ý import từ `@app/ai-core`). Không export thêm gì mới từ `core-translate`.
- `ClaudeCliTranslator(configPath)` giữ chữ ký. Mỗi `translate`: đọc cấu hình **một lần** (`loadCliConfig` của `ai-core`, như cũ), dựng `ClaudeCliProvider(config)`, mỗi lần gọi con gọi `provider.call({ systemPrompt, content: stdin, outputSchema: TRANSLATION_OUTPUT_JSON_SCHEMA }, { signal })` (không truyền `timeoutMs`, không `credential`), map `AiCallFailure` → `TranslationFailure` y như map `CliRunFailure` hôm nay. Validate zod và mã `detail` giữ trong adapter.
- `claudeCliEngineVersion`, `translation-prompt.ts`, `chunking.ts` ở lại `core-translate` (của dịch).
- Không file nào của `core-translate` import `node:child_process` hay gọi `runClaudeCli` (ngoài dòng re-export trong `index.ts`).

### D-5. Fake và bộ test hợp đồng
- `FakeAiProvider` (export từ `@app/ai-core`, không kéo vitest): kịch bản theo hàng đợi hoặc hàm (trả `{ output, model }`, ném `AiCallFailure` định sẵn, treo tới khi abort), ghi lại mọi request đã nhận (kể cả `credential`, chỉ trong bộ nhớ test), tuỳ chọn `acceptsCredential` (mặc định `false`, hành xử như claude-cli).
- `runAiProviderContract(name, { create(scenario) })` export từ `@app/ai-core/testing`; kịch bản tối thiểu: `ok`, `garbage`, `fail`, `hang`. Chạy cho `FakeAiProvider` và `ClaudeCliProvider` + `fake-claude-cli.mjs`. 069 chạy cùng bộ này cho `agent-sdk`.
- `@app/ai-core/testing` export thêm `FAKE_CLAUDE_CLI_PATH` (đường dẫn tuyệt đối của script giả) để test của `core-translate` không viết cứng đường dẫn tương đối.
- `fake-claude-cli.mjs` giữ mọi mode/cờ hiện có; thêm (chỉ cộng) cờ `--fake-output <json>`: mode `ok` trả `structured_output` là JSON đó (dùng cho tool mẫu).

### D-6. Docs và luật
- `CLAUDE.md` gốc: dòng "Gọi Claude CLI: luôn qua `runClaudeCli` …" → "Gọi model (Claude): luôn qua AI core (`packages/ai-core`, port `AiProvider`); provider `claude-cli` giữ bảo đảm của ADR-0003 (không shell, nội dung qua stdin, cwd tạm rỗng, `--tools ""`); không tự `spawn` claude ở chỗ khác. Không gọi AI thật trong test (`FakeAiProvider`, `fake-claude-cli.mjs`). Lý do: ADR-0003, ADR-0039." Đồng thời câu "`packages/core-translate` … không import `apps/`" thêm `packages/ai-core` (không import `apps/` lẫn `core-translate`). Không ghi số story; giữ giới hạn dòng/ký tự.
- `apps/app/src/CLAUDE.md` (dòng đầu, mục spawn process, mục TDD), `docs/architecture/overview.md` (cây thư mục, luật phụ thuộc, test kiến trúc), `docs/architecture/testing-harness.md` (tầng adapter: `fake-claude-cli.mjs` ở `ai-core`, `FakeAiProvider`, contract `runAiProviderContract`), `docs/product/tools/translator/README.md` (bảng context dòng Translation, bảng hệ ngoài dòng Claude CLI), `docs/domain/context-map.md`, `docs/domain/bounded-contexts/{ai-core,translation,operations}.md` cập nhật đường dẫn thật **sau khi** package tồn tại (bước 7). Bản docs domain viết ở bước phân tích chỉ dùng tên package `@app/ai-core`, không dùng đường dẫn `packages/ai-core/...` (test đường dẫn docs sẽ đỏ khi thư mục chưa có).
- ADR-0039 (mới) và dòng trạng thái ADR-0003, xem "Tác động domain".

## Acceptance criteria

Story không đổi hành vi người dùng: không e2e mới. Mọi AC khoá bằng unit, test kiến trúc hoặc lệnh.

```gherkin
Scenario: AC-1 Package ai-core là workspace package chạy trong cổng verify
  Given repo sau 066
  When chạy "pnpm install --frozen-lockfile", "pnpm typecheck", "pnpm test"
  Then cả ba thành công
  And "pnpm -r typecheck" có chạy typecheck của @app/ai-core
  And Vitest chạy test trong packages/ai-core/src
  And pnpm-lock.yaml có importer packages/ai-core và core-translate phụ thuộc "@app/ai-core": "workspace:*"
  And không thêm dependency ngoài nào mới vào lockfile

Scenario: AC-2 ai-core không import apps/ hay core-translate
  Given mọi file .ts trong packages/ai-core/src
  When test kiến trúc của ai-core đọc specifier import
  Then không specifier nào trỏ vào "apps/", "@app/app", "@app/core-translate" hoặc đường dẫn "core-translate"
  And khi thêm tạm một import "@app/core-translate" vào một file của ai-core thì test đó đỏ

Scenario: AC-3 core-translate đi qua AI core, không tự spawn
  Given mọi file .ts không phải test trong packages/core-translate/src
  When test kiến trúc của core-translate đọc specifier import và định danh
  Then vẫn không specifier nào trỏ vào "apps/" hay "@app/app"
  And mọi import tới ai-core dùng "@app/ai-core" (hoặc "@app/ai-core/testing" trong file test), không đường dẫn tương đối vào packages/ai-core
  And không file nào import "node:child_process" hay "child_process"
  And chỉ index.ts nhắc tới runClaudeCli (dòng re-export)

Scenario: AC-4 Trong ai-core chỉ provider claude-cli được spawn process
  Given mọi file .ts không phải test trong packages/ai-core/src
  Then chỉ file trong infrastructure/claude-cli/ import "node:child_process"

Scenario: AC-5 API công khai của core-translate giữ nguyên
  Given danh sách export runtime của "@app/core-translate" trước 066 (mục Hiện trạng)
  When test đọc Object.keys của module "@app/core-translate" và "@app/core-translate/testing"
  Then hai danh sách bằng đúng danh sách cũ (không thiếu, không thừa)
  And một file kiểm kiểu import mọi kiểu đang export (TranslationRequest, CliConfig, CliFailureReason, ClaudeCliProbeResult, EngineVersion, CachingObserver, …) và qua typecheck
  And CliRunFailure lấy từ "@app/core-translate" là cùng một class với CliRunFailure của "@app/ai-core" (instanceof đúng hai chiều)
  And phía app (apps/app/src) không đổi dòng import nào từ "@app/core-translate"

Scenario: AC-6 Hành vi runner, cấu hình CLI, kill cây process không đổi
  Given claude-cli-runner.test.ts, fake-claude-cli.test.ts, cli-config.test.ts, kill-process-tree.test.ts được dời sang ai-core bằng git mv
  When so diff của các file test đó với bản trước 066
  Then chỉ khác dòng import và cách lấy đường dẫn script giả, không assertion nào đổi
  And tất cả xanh, gồm: nội dung tiếng Nhật có code block và link chỉ đi qua stdin, cờ cố định ở cuối argv với "--tools" "", cwd là thư mục tạm rỗng đã xoá, timeout kill, abort trước khi gọi không spawn, abort khi cháu giữ pipe vẫn trả nhanh, command không tồn tại → process_failed có thông báo hướng dẫn, probe --version không trả stderr
  And scripts/diagnose/checks.test.ts (đồng bộ fixedArgs, FORBIDDEN_CLI_FLAGS, khoảng cấu hình với checks.mjs) xanh với đường dẫn mới, không đổi assertion

Scenario: AC-7 ClaudeCliTranslator gọi qua port, kết quả và lỗi y như cũ
  Given claude-cli-translator.test.ts, caching-claude-cli.test.ts và runTranslatorContract cho ClaudeCliTranslator
  When chạy với fake-claude-cli.mjs ở vị trí mới
  Then chỉ khác dòng lấy đường dẫn script giả, không assertion nào đổi, tất cả xanh
  And cụ thể vẫn đúng: cấu hình thiếu/sai → not_configured kèm mã và field; chia lô tuần tự theo maxInputChars; timeout / process_failed / bad_output mang thông báo cố định cũ; lỗi khởi chạy giữ thông báo "Không chạy được Claude CLI (kiểm tra cấu hình)"; stderrTail chuyển nguyên sang TranslationFailure; abort → AbortError và không bắt đầu lần gọi con sau đó
  And mỗi lần translate đọc file cấu hình đúng một lần (không đọc lại cho provider)

Scenario: AC-8 Hợp đồng AiProvider: lần gọi thành công
  Given runAiProviderContract chạy cho FakeAiProvider và cho ClaudeCliProvider với fake-claude-cli.mjs
  When gọi call({ systemPrompt, content: "バグを修正してください `npm test` [手順](https://example.test/a)", outputSchema })
  Then nhận { output, model } với output là JSON object do engine trả (chưa kiểm schema) và model là chuỗi hoặc null
  And provider có id không rỗng ("claude-cli" cho provider CLI)

Scenario: AC-9 Provider claude-cli giữ bảo đảm ADR-0003
  Given ClaudeCliProvider dựng từ cấu hình trỏ fake-claude-cli.mjs có ghi record
  When gọi call với content tiếng Nhật có code block, link và một dòng "--tools Bash"
  Then argv không chứa content, systemPrompt chỉ nằm sau "--system-prompt", outputSchema chỉ nằm sau "--json-schema"
  And stdin bằng đúng content (UTF-8)
  And argv kết thúc bằng fixedArgs(outputSchema, systemPrompt)
  And cwd là thư mục tạm rỗng và không còn sau lần gọi
  And env của cấu hình được truyền cho process

Scenario: AC-10 Hợp đồng AiProvider: huỷ
  Given runAiProviderContract
  When signal đã abort trước khi gọi
  Then call ném AiCallFailure reason "aborted" và engine không được gọi (fake không ghi request, CLI không spawn)
  When abort sau khi engine bắt đầu (kịch bản hang)
  Then call ném AiCallFailure "aborted" trong vòng 2 giây và (CLI) process giả đã chết

Scenario: AC-11 Hợp đồng AiProvider: hết thời gian
  Given kịch bản hang
  When gọi call với timeoutMs 300
  Then call ném AiCallFailure "timeout" trong vòng 3 giây
  And với ClaudeCliProvider, request không có timeoutMs thì dùng timeoutSeconds của cấu hình (giữ hành vi cũ, kiểm bằng giá trị timeout truyền cho runner)

Scenario: AC-12 Hợp đồng AiProvider: output hỏng và engine lỗi
  When kịch bản garbage (không có envelope/JSON)
  Then AiCallFailure "bad_output"
  When kịch bản fail (engine thoát lỗi, in stderr "not logged in")
  Then AiCallFailure "process_failed", diagnostic chứa đuôi stderr, message không chứa content, systemPrompt hay stderr

Scenario: AC-13 Credential theo lần gọi: claude-cli từ chối, không lộ bí mật
  Given ClaudeCliProvider và FakeAiProvider mặc định
  When gọi call với credential { token: "sk-test-SECRET", baseUrl: "https://llm.internal.test" }
  Then ném AiCallFailure "credential_unsupported" trước khi spawn (record của script giả không có dòng mới, không tạo thư mục tạm)
  And message, diagnostic và String(error) không chứa "sk-test-SECRET" hay "llm.internal.test"
  Given FakeAiProvider với acceptsCredential = true
  When gọi call với credential đó
  Then lần gọi thành công và request đã ghi lại có credential (để test bên gọi ở 067/069)

Scenario: AC-14 Tool mẫu gọi model qua AI core không cần core-translate (A1)
  Given một "tool mẫu" chỉ có trong test của ai-core: hàm nhận AiProvider, gửi schema { verdict: string } và đọc verdict
  When chạy với FakeAiProvider và với ClaudeCliProvider + fake-claude-cli.mjs "--fake-output" '{"verdict":"ok"}'
  Then cả hai trả "ok"
  And file test đó không import "@app/core-translate" và không biết provider nào đang chạy

Scenario: AC-15 Luật và docs đổi tường minh
  Given repo sau 066
  Then CLAUDE.md gốc không còn câu "luôn qua `runClaudeCli`", có luật "qua AI core" kèm bảo đảm ADR-0003 và ADR-0039
  And CLAUDE.md, apps/app/src/CLAUDE.md, overview, testing-harness, context map, bounded context, hướng dẫn translator không còn đường dẫn cũ của runner/script giả
  And docs/architecture/adr/0039-*.md tồn tại, ADR-0003 ghi "Thay một phần bởi ADR-0039"
  And scripts/docs/doc-paths.test.ts xanh (đường dẫn tồn tại; CLAUDE.md ≤ 100 dòng, ≤ 8000 ký tự, dòng ≤ 400 ký tự, không số story)

Scenario: AC-16 Không đổi hành vi người dùng
  Given nhánh của 066
  Then "git diff main -- e2e/" rỗng và "pnpm e2e:lock:check" qua
  And "pnpm verify" xanh, không gọi AI thật, không mạng
  And không thêm migration; config/claude-cli.example.json và định dạng claude-cli.local.json không đổi

Scenario: AC-17 Máy Windows thật (thủ công, sau deploy, không chặn merge)
  Given bản cài đã deploy bản có 066 trên máy công ty
  When "pnpm diagnose" và dịch thật một issue (Dịch ngay hoặc "pnpm translate-issue")
  Then diagnose qua như trước, bản dịch có trên web, log [translate] không có mã lỗi mới
```

| AC | Khoá bằng | File / lệnh |
|---|---|---|
| AC-1 | lệnh + unit có sẵn | `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`; review `pnpm-lock.yaml` |
| AC-2 | unit (mới) | `packages/ai-core/src/architecture.test.ts` |
| AC-3 | unit (mở rộng) | `packages/core-translate/src/architecture.test.ts` |
| AC-4 | unit (mới) | `packages/ai-core/src/architecture.test.ts` |
| AC-5 | unit (mới) + typecheck | `packages/core-translate/src/public-api.test.ts` (tên đề xuất); `git diff main -- apps/app/src` chỉ có file test đổi đường dẫn |
| AC-6 | unit có sẵn (dời) | `packages/ai-core/src/infrastructure/claude-cli/*.test.ts`, `scripts/diagnose/checks.test.ts`; `git diff -M main` |
| AC-7 | unit có sẵn + 1 unit mới | `packages/core-translate/src/infrastructure/claude-cli/claude-cli-translator.test.ts`, `caching-claude-cli.test.ts`; test "đọc cấu hình một lần" |
| AC-8, AC-10, AC-11, AC-12 | unit (contract) | `packages/ai-core/src/application/ai-provider.contract.ts`, chạy ở `fake-ai-provider.test.ts` và `claude-cli-provider.test.ts` |
| AC-9 | unit (adapter) | `packages/ai-core/src/infrastructure/claude-cli/claude-cli-provider.test.ts` |
| AC-13 | unit | `claude-cli-provider.test.ts`, `fake-ai-provider.test.ts` |
| AC-14 | unit | `packages/ai-core/src/sample-tool.test.ts` (tên đề xuất) |
| AC-15 | unit (docs) + review | `scripts/docs/doc-paths.test.ts`; `grep -rn "packages/core-translate/src/infrastructure/claude-cli/testing\|claude-cli-runner" CLAUDE.md apps/app/src/CLAUDE.md docs/architecture docs/domain docs/product/tools` rỗng |
| AC-16 | lệnh | `git diff main -- e2e/`, `pnpm verify`, `git diff main --stat -- apps/app/src/shared/infrastructure/sqlite/migrations config` |
| AC-17 | thủ công (user, Windows) | việc tay cuối chiến dịch, ghi Workflow log |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm ở bước phân tích): AI core (`@app/ai-core`), Provider AI (`AiProvider`), Lần gọi AI (`AiCallRequest`/`AiCallResult`), Lỗi gọi AI (`AiCallFailure`/`AiCallFailureReason`), Credential gọi AI (`AiCredential`), Provider `claude-cli` (`ClaudeCliProvider`), `FakeAiProvider`, Hợp đồng provider (`runAiProviderContract`).
- Aggregate / invariant / event: không aggregate, không event, không bảng. Invariant của port (ghi ở `docs/domain/bounded-contexts/ai-core.md`): nội dung không bao giờ vào argv/log/thông báo lỗi; credential không bao giờ vào log/thông báo lỗi; provider không hỗ trợ credential thì từ chối trước khi gọi engine; huỷ trước khi gọi không chạy engine; lỗi luôn là `AiCallFailure` có `reason`.
- Port mới: `AiProvider.call(request, { signal })` trong AI core. Port `Translator` của Translation **không đổi**.
- Context map: thêm AI core (generic, nền tảng, upstream của Translation); Translation (`core-translate`) → AI core: customer/supplier, conformist với port.
- ADR cần viết: **ADR-0039 "AI core: package `ai-core`, port `AiProvider`, provider `claude-cli`"** (Trạng thái Proposed → Accepted ở GATE 1/review): package và chiều phụ thuộc, hình dạng port (theo nhu cầu tool, không theo Agent SDK; mở cho `agent-sdk` 069 và provider API thuần), credential theo lần gọi + fail closed, re-export trong `core-translate` + `@deprecated`, quan hệ với tool dịch chat, nợ `concurrency`/`maxInputChars` trong cấu hình CLI, `fake-claude-cli.mjs` biết định dạng dịch, **thay một phần ADR-0003** (chỗ đặt runner mục "Quyết định" câu đầu, luật "luôn qua `runClaudeCli`"); mục 1–8 của ADR-0003 giữ nguyên. Sửa dòng "Trạng thái" của ADR-0003. Kiểm lại số 0039 lúc viết (nhánh song song có thể đã dùng).

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Provider `agent-sdk` (069), provider API thuần, chọn provider theo cấu hình/radio (071), lưu key/base URL (067).
- Tách `concurrency`/`maxInputChars` khỏi cấu hình CLI; đổi định dạng `claude-cli.local.json`.
- Đổi `ClaudeCliTranslator` thành adapter dịch chung nhận `AiProvider` bất kỳ (071 làm khi có radio).
- Đổi import phía app sang `@app/ai-core`; đổi `ClaudeCliProbe` (Operations) sang port mới; `diagnose` (072).
- Validate output theo schema trong port (Câu hỏi 3); streaming, tool, nhiều lượt.
- Xoá re-export cũ khỏi `core-translate`.

## Câu hỏi mở
(Mặc định đề xuất cho orchestrator duyệt theo quyền uỷ.)
- [ ] 1. **Tool dịch chat lấy `core-translate` thế nào** (workspace của repo này, git, hay chép thư mục)? Nếu chép thư mục thì phải chép thêm `ai-core`. **Mặc định:** coi T8 đạt khi mặt API (AC-5) giữ nguyên; ghi vào ADR-0039 "dùng `core-translate` ngoài repo thì lấy kèm `ai-core`"; báo user cuối chiến dịch (mục "Cần user xác nhận"). Cách kiểm chứng: hỏi user chủ tool dịch chat.
- [ ] 2. **Script giả `fake-claude-cli.mjs`**: dời nguyên (kèm kiến thức `<segment>`) vào `ai-core` hay tách làm hai? **Mặc định:** dời nguyên, chỉ thêm cờ `--fake-output` (D-5).
- [ ] 3. **Validate output theo schema trong port?** **Mặc định:** không ở 066; port trả `output: unknown`, bên gọi validate; xét helper chung ở 069.
- [ ] 4. **Hình dạng `AiCredential`**: `{ token, baseUrl? }` tạm, provider tự quyết gửi Bearer hay `x-api-key` sau 064. **Mặc định:** như D-2; claude-cli và fake mặc định từ chối `credential_unsupported`.
- [ ] 5. **`timeoutMs` trong request**: vắng dùng mặc định của provider, có thì thắng cấu hình. **Mặc định:** như D-2/D-3; `ClaudeCliTranslator` không truyền (giữ `timeoutSeconds` của cấu hình).
- [ ] 6. **Re-export đánh dấu `@deprecated`** (editor gạch chữ ở chỗ dùng phía app, tool dịch chat)? **Mặc định:** có, chỉ JSDoc, không cảnh báo runtime; phía app đổi import ở 071.
- [ ] 7. **AC-17 (máy thật)**: **Mặc định:** gộp vào việc tay cuối chiến dịch, không chặn merge.

## Cần kiểm chứng
- Cách tool dịch chat phụ thuộc `core-translate` (Câu hỏi 1).
- `pnpm install --frozen-lockfile` trên máy công ty với workspace package mới (không có dependency ngoài mới, dự kiến không cần mạng thêm): kiểm ở lần deploy kế tiếp (AC-17).

## Kế hoạch implement
(Mỗi bước một commit `feat(ai-core): … (066)` / `refactor(translation): … (066)` / `docs(066): …`; sau mỗi bước `pnpm typecheck && pnpm test` xanh.)
1. **ADR-0039 (Proposed)** + dòng trạng thái ADR-0003 "Thay một phần bởi ADR-0039 (Proposed)". Kiểm số ADR còn trống. Kiểm: đọc lại.
2. **Khung package** `packages/ai-core` (`package.json` `@app/ai-core`, `exports` `.`/`./testing`, `tsconfig.json` như core-translate, `index.ts`, `testing.ts` rỗng), `architecture.test.ts` (AC-2, AC-4); thêm dependency `@app/ai-core: workspace:*` vào `core-translate`, `pnpm install`, commit lockfile. Kiểm: `pnpm install --frozen-lockfile`, typecheck, test kiến trúc đỏ khi thêm import cấm tạm.
3. **Port + lỗi + fake + contract** (application): `ai-provider.port.ts`, `ai-call-failure.ts`, `FakeAiProvider`, `runAiProviderContract`, chạy contract cho fake; test credential của fake (AC-8, AC-10–AC-13 phần fake).
4. **Dời runner** (git mv `claude-cli-runner.ts`, `cli-config.ts`, `kill-process-tree.ts`, test của chúng, `fake-claude-cli.mjs`, `fake-claude-cli.test.ts` sang `packages/ai-core/src/infrastructure/claude-cli/`); export từ `@app/ai-core`; `FAKE_CLAUDE_CLI_PATH` ở `testing.ts`; `core-translate/index.ts` re-export (+ `@deprecated`); sửa import của `claude-cli-translator.ts`, `claude-cli-engine-version.ts` và đường dẫn script giả trong test core-translate, `apps/app/src/**` (6 chỗ), `scripts/diagnose/checks.test.ts`, chú thích trong `scripts/diagnose/checks.mjs`. Kiểm: AC-6, test cũ không đổi assertion (`git diff -M main` chỉ dòng import/đường dẫn).
5. **Provider `claude-cli`**: `ClaudeCliProvider` + test adapter (AC-9, AC-13) + chạy contract (AC-8, AC-10–AC-12); cờ `--fake-output` trong script giả + tool mẫu (AC-14).
6. **`ClaudeCliTranslator` qua port** + test "đọc cấu hình một lần"; mở rộng `core-translate/src/architecture.test.ts` (AC-3); test mặt API `public-api.test.ts` (AC-5). Kiểm: AC-7 không đổi assertion.
7. **Docs**: `CLAUDE.md` gốc (luật, giữ giới hạn), `apps/app/src/CLAUDE.md`, `docs/architecture/overview.md`, `docs/architecture/testing-harness.md`, `docs/product/tools/translator/README.md`, `docs/domain/context-map.md`, `docs/domain/bounded-contexts/{ai-core,translation,operations}.md` (đường dẫn thật), ADR-0039 → Accepted khi review xong. Kiểm: AC-15 (`scripts/docs/doc-paths.test.ts`, grep).
8. **Cổng**: `pnpm verify` (AC-16), `git diff main -- e2e/` rỗng; ghi AC-17 vào việc tay cuối chiến dịch.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 17 AC (16 unit/test kiến trúc/lệnh, 1 thủ công Windows không chặn merge), không e2e mới (không đổi hành vi người dùng; e2e đã khoá phải xanh không sửa), Cần UI: không. Port `AiProvider.call` theo nhu cầu tool; credential theo lần gọi, claude-cli từ chối (fail closed); `core-translate` re-export đủ API cũ. 7 câu hỏi mở, đều có mặc định. Sửa `ubiquitous-language.md`, `context-map.md`, thêm `bounded-contexts/ai-core.md`, ghi chú `bounded-contexts/translation.md`; ADR-0039 nằm trong kế hoạch bước 1 |
| GATE 1 | 2026-12-09 | Orchestrator duyệt (campaign sdk-admin-verify, quyền uỷ toàn bộ): chấp nhận cả 7 mặc định của câu hỏi mở. Câu 1 (tool dịch chat dùng ngoài repo phải lấy kèm ai-core) đưa vào "Cần user xác nhận cuối chiến dịch" |
| 2 Design | 2026-12-09 | Bỏ qua: Cần UI: không |
| 3 e2e | 2026-12-09 | Bỏ qua: không đổi hành vi người dùng; e2e đã khoá phải xanh không sửa (`pnpm e2e:lock:check`) |
| 4 Implement | 2026-12-09 | Implementer: 6 commit (ADR-0039 Proposed; khung package + test kiến trúc; port/fake/contract; dời runner; ClaudeCliProvider + `--fake-output` + tool mẫu; ClaudeCliTranslator qua port + docs). Lệch nhỏ: `cli-config.test.ts` có test `claudeCliEngineVersion` (thuộc dịch) nên tách sang `core-translate/.../claude-cli-engine-version.test.ts`, assertion giữ nguyên. ADR-0039 còn Proposed (chờ review). AC-17 (Windows thật) chưa chạy |
| 5 Verify | 2026-12-10 | Orchestrator chạy `pnpm verify` xanh: 276 file / 2702 test, e2e lock OK, 282 e2e |
| 6 Review | 2026-12-10 | APPROVE, 0 must-fix; đã sửa should-fix và nit 1-6; nit `docs/product/tools/prompt-coach/roadmap.md:72` (038 còn nhắc `runClaudeCli`) để story 038 |
| 7 Đóng | 2026-12-10 | Gộp vào PR cuối chiến dịch |
