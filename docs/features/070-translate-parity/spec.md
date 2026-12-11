# 070 — Lệnh so sánh parity `translate-parity`: hai provider trên bộ mẫu local

- Trạng thái: done
- Tool: translator (lệnh riêng của tool; dùng hạ tầng chung AI core + Kho bí mật AI)
- Context: Translation (CLI, `apps/app/src/tools/translator/cli/`) + Translation (`packages/core-translate`: translator chạy trên `AiProvider` bất kỳ). Chỉ đọc Kho bí mật AI qua `AiCredentialSource`; không đổi `packages/ai-core`
- Cần UI: **không** (lệnh terminal; báo cáo là file text/JSON thô theo đường cắt của epic)

> **Nguồn:** `docs/product/roadmap.md` dòng 070 (cỡ S–M, phụ thuộc 069); `docs/product/epics/claude-sdk-migration.md` mục 11.3 dòng 070 (cỡ **M**, phụ thuộc **069, 067**), mục 3.1 T1/T2/T3 (ngưỡng `[…]` để user điền), 6.2 G17 + đoạn trước 7.1 ("dự phòng JSON qua prompt sẽ làm tỉ lệ `bad_output` là thứ phải đo ở 070"), 11.1 đường găng (064 → 069 → 070 → 071 → 072), 11.3 "Cổng dùng thật (M1)" (070 chạy trên bộ mẫu và đạt ngưỡng T1), 11.7 đường cắt ("Báo cáo cạnh nhau đẹp trong 070 → text/JSON thô"; "không nên cắt 070"), 11.8 ("Bộ mẫu qua parity (T1) trước lần đầu bật radio SDK"), Nhật ký 2026-12-10 mục (4) "070 so chất lượng theo từng model đang dùng". Spec 069 (`docs/features/069-anthropic-api-provider/spec.md`) Phản biện 4 ("070 cần translator chạy trên `AiProvider` bất kỳ"), 7 (`max_tokens` 16 384: Cần kiểm chứng ở 070), 9 (mã lỗi hết budget: Cần kiểm chứng ở 070/072), Câu hỏi 3 (độ trễ do lùi JSON qua prompt: "xét lại nếu 070 thấy đáng kể"), D-8 (ánh xạ `ResolvedAiCredential` → `AiCredential` ở composition root 070/071). ADR-0041 mục "Hệ quả". Spec 066 (port `AiProvider`, `ClaudeCliTranslator` qua port), 067 (`AiCredentialSource`, khoá chủ file), 068 (model của key có thể là alias), 003b (lệnh `translate-issue`: dòng trạng thái chống lộ dữ liệu).

## User story
Là admin, tôi muốn chạy một lệnh trên thư mục issue mẫu ở máy mình để dịch từng issue bằng cả **Claude CLI** lẫn **API (LiteLLM)** với cùng prompt, cùng cách chia lô và cùng kiểm tra chặt của adapter, rồi đọc báo cáo cạnh nhau kèm số lỗi theo mã và độ trễ, để quyết định có đủ tin để bật radio "API (LiteLLM)" (071) cho dịch thật hay không (T1, T2, T3), mà key, base URL và nội dung issue không ra khỏi máy ngoài chính lần gọi model.

## Bối cảnh hiện có (đọc từ code)
- `translate-issue` (003b): `apps/app/src/tools/translator/cli/translate-issue/` — `main.ts` mỏng + `run-translate-issue.ts` thuần theo options (argv, env, cwd, stdout/stderr tiêm được); đọc một file JSON `{ title, body }` (`issue-input.ts`: `decodeInputBytes` UTF-8/UTF-8 BOM/UTF-16LE BOM, `parseIssueJson`, `countJapaneseChars`); dịch qua `openRealTranslationRuntime` của composition root (= `CachingTranslator` + `ClaudeCliTranslator`, **có** cache vào `app.db`, mở DB bằng `openAppStorage` có migration); in một dòng trạng thái (`status-line.ts`: chỉ mã + số, giá trị lạ làm hàm ném). Kiến trúc cho phép `tools/<t>/cli/**` import `composition-root.ts` (L5).
- "Kiểm tra chặt của adapter" nằm trong `ClaudeCliTranslator.runBatch` (`packages/core-translate/src/infrastructure/claude-cli/claude-cli-translator.ts`): zod `TranslationOutputSchema` (`invalid_schema`), trùng id (`duplicate_segment`), id lạ (`unexpected_segment`), thiếu id (`missing_segment`), khôi phục chỗ giữ `⟦N⟧` (`placeholder_mismatch`…) → `TranslationFailure("bad_output", …, detail)`. Prompt (`translation-prompt.ts`), chia lô (`chunking.ts`, theo `maxInputChars`) và ánh xạ `AiCallFailure` → `TranslationFailure` (`translationErrorOf`) đều trung tính với provider, nhưng `ClaudeCliTranslator` **tự dựng** `ClaudeCliProvider` từ cấu hình CLI → chưa có cách chạy cùng đường đó trên `AnthropicApiProvider` (069 Phản biện 4).
- "Không sót chữ Nhật" có trong mô tả T1 nhưng **không** nằm trong kiểm tra chặt hiện có.
- `AnthropicApiProvider` (069, entry phụ `@app/ai-core/anthropic-api`): constructor `{ fetch?, loadSdk?, defaultTimeoutMs = 300_000, maxOutputTokens = 16_384 }`; bắt buộc `credential { token, baseUrl https, model, authHeader? }`; tối đa 2 request mỗi lần gọi (2 = đã lùi sang JSON qua prompt); `diagnostic` đã lọc (`status=… type=… mode=…`, `stop=max_tokens …`, `network=… cause=…`); không log, không đọc `ANTHROPIC_*`.
- Kho bí mật AI (067): `AiCredentialSource.resolve("app")` → `ResolvedAiCredential { token, baseUrl, model, authHeader }` hoặc `key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry`; mở bí mật bằng `MasterKeyStore.read()` (không tạo khoá); khoá chủ ở `<dataDir>/secrets/ai-master.key`; bảng ở migration 0019. Mẫu mở `app.db` có sẵn, **không** migrate, kiểm phiên bản schema: `apps/app/src/cli/user/user-database.ts` (060).
- Job dịch thật gửi title + body + comment (glossary rỗng, `hint` = title khi title không nằm trong job) — `translation-worker.ts` dòng 331.
- Cấu hình CLI (`config/claude-cli.local.json`): `timeoutSeconds` (mặc định 300), `maxInputChars` (mặc định 30 000), `args` có thể chứa `--model`.

## Phản biện
1. **Không mâu thuẫn vision, không trùng.** `litellm-check` (064) là phép thử kết nối với prompt hằng số; 068 kiểm `/v1/models`; 069 là provider; 071 nối provider vào job dịch. 070 là cổng **chất lượng** trước 071 (GATE 2: verify parity bằng bộ mẫu trước khi admin bật SDK). Không nên cắt (epic 11.7).
2. **Parity chỉ có nghĩa khi hai phía chạy cùng một đường.** Viết lại prompt/chia lô/kiểm tra trong lệnh là so hai thứ khác nhau. Đề xuất (D-1): tách phần trung tính của `ClaudeCliTranslator` thành `AiTranslator` trong `core-translate` nhận `AiProvider` bất kỳ (+ `maxInputChars`, `credential?`); `ClaudeCliTranslator` thành lớp mỏng (đọc cấu hình → dựng `ClaudeCliProvider` → giao cho `AiTranslator`), hành vi không đổi. Export cộng thêm, tool dịch chat không sửa code (T8). 071 sẽ dùng lại đúng lớp này cho job dịch qua `anthropic-api` → việc này không phí.
3. **Cache phải đứng ngoài.** `translate-issue` đi qua `CachingTranslator`. Ở parity: (a) phía CLI trúng cache thì không gọi engine → độ trễ và chất lượng đo sai; (b) ghi bản dịch `anthropic-api` vào bảng `translation` trước khi 071 chốt khoá cache gồm provider + model (G16) sẽ làm job CLI sau đó đọc nhầm bản dịch API. Đề xuất (D-3): lệnh **không** tra và **không** ghi cache, **không** ghi gì vào `app.db`.
4. **Không được migrate hay tạo `app.db` từ lệnh này.** Lệnh chỉ cần đọc Kho bí mật AI. Mở bằng `openAppStorage` (như `translate-issue`) có thể chạy migration lên DB của service đang chạy bản cũ hơn, hoặc tạo DB rỗng. Đề xuất (D-4): mở `app.db` có sẵn chỉ đọc, không migrate, schema ≥ 19 (mẫu 060).
5. **Báo cáo chứa nội dung issue công ty** (nguồn + hai bản dịch) → là file nhạy cảm như chính bộ mẫu. Mặc định ghi trong thư mục repo (cwd) dễ bị commit nhầm. Đề xuất (D-6): mặc định ghi vào `<dataDir>/parity/<UTC>/` (ngoài repo, cạnh `app.db`); `--out` chỉ nhận thư mục chưa có hoặc rỗng, không ghi đè.
6. **"Không sót chữ Nhật" (T1) chưa có trong kiểm tra chặt.** Thêm vào adapter là đổi hành vi job dịch (bản dịch giữ nguyên tên riêng tiếng Nhật sẽ thành `bad_output`) → ngoài phạm vi. Đề xuất (D-7): báo cáo **đếm** chữ Nhật còn lại sau khi che phần giữ nguyên (`jaLeft`), chỉ là số để admin xem, không làm lần dịch thất bại (Câu hỏi 5).
7. **Đo `bad_output` khi lùi JSON qua prompt (G17) và độ trễ của lần lùi (069 Câu hỏi 3)** không thấy được qua port (`AiCallResult` không nói đã lùi). Đề xuất (D-8): lệnh truyền cho `AnthropicApiProvider` một `fetch` **chỉ đếm** (chuyển nguyên request/response, không đọc body); lần gọi có 2 request = đã lùi. Không đổi `ai-core` (Câu hỏi 6).
8. **Các điểm 069 để lại cho 070 không khoá được bằng unit test** (mã hết budget, `max_tokens` 16 384 với model thật, độ trễ lần lùi): lệnh chỉ cần **làm lộ** chúng trong báo cáo (mã + `diagnostic` đã lọc, số lần `stop=max_tokens`, số lần lùi + độ trễ tách riêng); kết luận là việc user chạy tay (mục "Cần kiểm chứng").
9. **"So chất lượng theo từng model đang dùng"** (Nhật ký 2026-12-10): báo cáo ghi model đã yêu cầu (model của key, hoặc `--model`) và model gateway báo; muốn so model khác thì chạy lại với `--model` (một model mỗi lần chạy). So nhiều model trong một lần chạy → ngoài phạm vi (Câu hỏi 3).
10. **Ngưỡng T1–T3 vẫn `[…]`** (user chưa điền). Lệnh chỉ in số, **không** phán đạt/không đạt (Câu hỏi 9).
11. **Cỡ M, sát trần một ngày.** Ba khối: `AiTranslator` (S), runner + báo cáo + dòng trạng thái (M−), runtime ở composition root + test wiring (S). Đường cắt nếu phình, theo thứ tự: (a) Ctrl+C ghi báo cáo dở (AC-15) → Ctrl+C chỉ dừng, không báo cáo; (b) đếm lần lùi + tách độ trễ (AC-11 phần lùi); (c) `--max-tokens`; (d) comment trong file mẫu (chỉ title + body như `translate-issue`); (e) độ trễ theo từng lần gọi (chỉ theo issue). Không cắt: D-1 (cùng đường), D-3 (không cache), AC-12/13 (bí mật), AC-9/10 (số liệu T2/T3).
12. **Lệch giữa roadmap và epic:** roadmap ghi 070 cỡ S–M, phụ thuộc 069; epic ghi M, phụ thuộc 069 + 067. Đề xuất orchestrator sửa dòng roadmap thành M, phụ thuộc 069, 067 (067 đã xong nên không chặn).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. `AiTranslator` trong `core-translate`
- Lớp mới `AiTranslator implements Translator` (tên theo ubiquitous language, Câu hỏi 1), export **cộng thêm** từ `@app/core-translate`. Nhận lúc dựng: `provider: AiProvider`, `maxInputChars: number`, `credential?: AiCredential` (truyền vào **mọi** `provider.call`), `timeoutMs?: number`. Không đọc file, không đọc env, không cache, không log.
- Hành vi = phần trung tính hiện có của `ClaudeCliTranslator`: kiểm request, che, bỏ đoạn rỗng, chia lô theo `maxInputChars`, prompt `translationSystemPrompt` + `buildTranslationStdin`, gọi tuần tự, kiểm tra chặt (zod, trùng/lạ/thiếu id, khôi phục chỗ giữ), `model` của lô đầu, ánh xạ `AiCallFailure` → `TranslationFailure`/`AbortError`.
- Ánh xạ lỗi: như `translationErrorOf` hiện có; với lý do `key_rejected`, `access_denied`, `rate_limited`, `unreachable`, `credential_unsupported` → `TranslationFailure("process_failed")` **kèm `detail` = lý do AI** (cộng thêm, để báo cáo và 071/078 thấy mã thật; tập `TranslationFailureReason` không đổi). `diagnostic` → `stderrTail` như cũ. Message trung tính, không nội dung (CLI giữ message "Claude CLI …" của nó).
- `ClaudeCliTranslator`: đọc cấu hình mỗi lần dịch → `not_configured` như cũ → dựng `ClaudeCliProvider` → giao cho `AiTranslator` với `config.maxInputChars`, giữ nguyên message lỗi. Mọi test hiện có của `ClaudeCliTranslator` không sửa vẫn xanh. Dời `chunking.ts`/`translation-prompt.ts` khỏi thư mục `claude-cli/` là tuỳ implementer (không bắt buộc); `CLAUDE_CLI_PROMPT_VERSION` không đổi (khoá cache là việc của 071).
- `core-translate` vẫn **không** import `@app/ai-core/anthropic-api` (069 AC-15).

### D-2. Lệnh, đầu vào
- `pnpm -s translate-parity <thư mục mẫu> [--config <path>] [--out <thư mục>] [--model <tên>] [--max-tokens <n>]`, `--help`. Chỗ: `apps/app/src/tools/translator/cli/translate-parity/` (`main.ts` mỏng + `run-translate-parity.ts` thuần theo options + file thuần cho báo cáo/dòng trạng thái). Script gốc `translate-parity` trong `package.json` (như `translate-issue`); đường dẫn tương đối tính theo `INIT_CWD`.
- **Không** có cờ nhận key hay base URL (`--key`, `--token`, `--base-url` → `usage`), như 064: key trên dòng lệnh vào lịch sử shell.
- `--config`: cấu hình Claude CLI, mặc định như `translate-issue`. Dùng cho **cả hai phía**: `maxInputChars` (chia lô giống nhau) và `timeoutSeconds` (timeout giống nhau; phía API = `defaultTimeoutMs`).
- `--model`: ghi đè model của key cho lần chạy này (không lưu); kiểm như `parseAiKeyModel` (1–200 ký tự, không ký tự điều khiển, không chứa `://`). Vắng → model của key.
- `--max-tokens`: số nguyên 1 024–64 000 → `maxOutputTokens` của provider; vắng → mặc định của provider (16 384).
- **Bộ mẫu:** mọi file `*.json` ngay trong thư mục (không đệ quy), sắp theo tên (code point); file khác bỏ qua và đếm (`ignored`). Mỗi file là output của `gh issue view <số> --repo <owner/repo> --json title,body,comments` (hoặc chỉ `title,body` như `translate-issue`): object có `title: string`, `body: string`, tuỳ chọn `comments: [{ body: string, … }]`; mọi trường khác bỏ qua (không vào báo cáo). Giải mã như `decodeInputBytes`. Đoạn dịch: `title`, `body`, `comment-1`…`comment-N` theo thứ tự trong file; `glossary` rỗng, không `hint` (như job dịch thật khi title nằm trong job).
- Giới hạn: tối đa **100** file mẫu (`too_many_samples`, Câu hỏi 7) để một lệnh gõ nhầm thư mục không đốt tiền của key.

### D-3. Thứ tự chạy, không cache
1. argv sai → `usage` (exit 2), chưa đọc gì.
2. Liệt kê bộ mẫu: thư mục không có → `samples_not_found`; 0 file `.json` → `no_samples`; > 100 → `too_many_samples` (exit 2).
3. Đọc cấu hình CLI (`loadCliConfig`) → lỗi → `translate:not_configured` + `field=` (exit 2).
4. `dataDir` (như `translate-issue`) → sai → `data_dir_invalid` (exit 2). Mở `app.db` chỉ đọc (D-4).
5. `AiCredentialSource.resolve("app")` → `ok: false` → `credential:<lý do>` (exit 2). Ánh xạ `ResolvedAiCredential` → `AiCredential` là gán thẳng (069 D-8), `--model` thay `model`.
6. Tạo thư mục báo cáo (D-6) → lỗi → `output_exists` (exit 2) / `output_write` (exit 1).
   Bước 1–6 thất bại → **0** lần gọi engine nào (cả CLI lẫn API).
7. Với từng file mẫu theo thứ tự: lỗi đọc/giải mã/parse → ghi `input_*` cho mẫu đó, không gọi provider nào, sang mẫu kế. Ngược lại: dịch bằng `claude-cli` rồi bằng `anthropic-api`, tuần tự, một lần gọi tại một thời điểm; lỗi của một phía không chặn phía kia hay mẫu kế.
8. Ghi báo cáo (D-6), in một dòng đường dẫn báo cáo và dòng trạng thái (D-9). Exit 0 khi chạy hết và ghi được báo cáo, **dù** có mẫu thất bại (kết quả là số liệu để admin chấm, không phải phán quyết).
- Hai translator dựng **không** có `CachingTranslator`; lệnh không tra, không ghi bảng `translation`, không tạo job, không ghi gì vào `app.db`.

### D-4. Credential và `app.db`
- Nguồn credential **duy nhất**: Kho bí mật AI, chủ key `app` (Câu hỏi 2). Không đọc biến môi trường cho key/base URL; không hỏi tại terminal. Lý do: đúng credential mà 071 sẽ dùng, key không bao giờ được gõ/dán lại ở terminal, admin đã nhập và kiểm thử ở 068.
- Mở `<dataDir>/app.db` có sẵn: không tạo `app.db`, không chạy migration, kiểm phiên bản schema (cần ≥ 19, không mới hơn code) như `openUserDatabase` của 060; lỗi → `storage:db_missing` | `storage:db_corrupt` | `storage:schema_outdated` | `storage:schema_too_new` (exit 2, riêng `db_corrupt` exit 1) | `storage:open_failed` (lỗi mở khác, exit 1, kèm `code=<mã SQLite>`). Kết nối chỉ đọc vào DB ở chế độ WAL khi service không chạy có thể để lại `app.db-wal` (0 byte) và `app.db-shm` (tệp nội bộ SQLite); dữ liệu `app.db` không đổi. Khoá chủ chỉ đọc (`MasterKeyStore.read()` qua `ResolveAiCredential`), không bao giờ tạo. Chạy được khi service đang chạy (WAL, `busy_timeout`; Cần kiểm chứng trên Windows).
- Chỗ lắp: một hàm mới của `composition-root.ts` (vd. `openTranslateParityRuntime({ dataDir, configPath, … })`) trả `AiCredentialSource`, hàm dựng translator phía CLI và phía API, `close()`. `tools/translator/cli/**` không import `contexts/ai-secrets/` trực tiếp. Hàm mở DB chỉ đọc của 060 đang nằm ở `cli/user/` (tool không import `cli/`, L5) → implementer dời phần dùng chung xuống `shared/infrastructure/sqlite/` hoặc để composition root gọi; giữ hành vi 060.

### D-5. Hai translator
- Phía CLI: `ClaudeCliTranslator(configPath)` (đường thật hiện có, không cache).
- Phía API: `AiTranslator({ provider: new AnthropicApiProvider({ fetch: <fetch đếm>, defaultTimeoutMs: timeoutSeconds × 1000, maxOutputTokens: --max-tokens? }), maxInputChars, credential })`.
- Mỗi phía bọc `AiProvider` bằng một lớp đo (trong lệnh, không nội dung): mỗi lần gọi ghi `ms`, kết quả (`ok` hoặc `reason` của `AiCallFailure`), số request HTTP (chỉ phía API). Phía CLI cần dựng được `AiTranslator` với `ClaudeCliProvider` đã bọc — tức là composition root dựng phía CLI bằng `AiTranslator` + `ClaudeCliProvider(config)` thay vì `ClaudeCliTranslator`; cả hai cùng hành vi (D-1). Implementer chọn; AC-8 khoá kết quả.

### D-6. Báo cáo (text/JSON thô, đường cắt epic 11.7)
- Thư mục: mặc định `<dataDir>/parity/<YYYYMMDDTHHmmssZ>/` (giờ UTC từ `Clock`); `--out <thư mục>` phải chưa tồn tại hoặc rỗng (`output_exists`). Thư mục được tạo ở bước 6 (D-3), file ghi ở cuối.
- `report.json` (UTF-8, không BOM): `{ version: 1, startedAt, finishedAt, interrupted, cli: { configuredModel }, api: { requestedModel, maxOutputTokens }, summary, samples: [...] }`. Mỗi mẫu: `file` (tên file), `segments`, `srcChars`, `jaChars`, `inputError?`, và cho mỗi phía `claude-cli` / `anthropic-api`: `outcome` (`ok`|`fail`), `code?` (`translate:<reason>`, hoặc `aborted`/`internal`), `detail?`, `diagnostic?` (chỉ phía API, đã lọc bởi 069), `ms`, `calls` (`[{ ms, result, requests? }]`), `model` (model báo về, hoặc `null`), `jaLeft`, `translations` (`{ <segment id>: text }`, chỉ khi `ok`).
- `side-by-side.txt` (UTF-8 có BOM để Notepad đọc đúng): đầu file là tóm tắt (D-7); sau đó mỗi mẫu một khối `##### <file> (i/N)`, với mỗi đoạn: `--- <id> | nguồn ---`, `--- <id> | claude-cli ---`, `--- <id> | anthropic-api ---` (phía lỗi ghi `(lỗi: <code> <detail>)`); cuối khối một dòng kết quả hai phía (mã, `ms`, `jaLeft`) và dòng `Chấm (tốt hơn / ngang / kém hơn):` để admin điền tay.
- **Không** có trong báo cáo: token, base URL (đầy đủ, host hay path), `stderrTail` của Claude CLI (có thể chứa đường dẫn/host gateway của CLI), trường thừa của file mẫu (vd. `url`, `author`). **Có**: model đã yêu cầu và model báo về (cần để "so theo từng model"; báo cáo vốn đã nhạy cảm như bộ mẫu).

### D-7. Số liệu tóm tắt (T1, T2, T3, G17)
Cho mỗi phía, trên các mẫu không lỗi đầu vào:
- **T1:** `ok`, `fail`, `passRate` = `ok / số mẫu dịch được` (hai số thập phân); `jaLeftSamples` = số mẫu `ok` có `jaLeft > 0`.
- **T2:** đếm lỗi theo cặp `code` + `detail` (vd. `translate:bad_output/missing_segment`, `translate:process_failed/rate_limited`, `translate:timeout`).
- **T3:** `ms` theo mẫu: trung vị và lớn nhất; `ms` theo lần gọi: trung vị và lớn nhất. Trung vị = phần tử giữa sau khi sắp tăng; số phần tử chẵn → trung bình hai phần tử giữa, làm tròn xuống. Chỉ tính lần gọi/mẫu có kết quả (`ok` hoặc lỗi không phải `aborted`).
- **Riêng API (G17, 069):** `fallbackCalls` = số lần gọi có 2 request; trung vị `ms` của lần gọi 1 request và của lần gọi 2 request (tách riêng); `stopMaxTokens` = số lần gọi lỗi có `diagnostic` chứa `stop=max_tokens`; `modelsReported` = tập model gateway báo.
- `jaLeft` = số ký tự kana/kanji (`countJapaneseChars`) trong `protect(bản dịch).masked` (bỏ phần giữ nguyên như code block, URL), cộng mọi đoạn của mẫu.

### D-8. Đếm request HTTP
- `fetch` truyền cho `AnthropicApiProvider` là lớp bọc `globalThis.fetch` chỉ tăng bộ đếm rồi gọi tiếp với **đúng** đối số; không đọc/clone body, không ghi URL. Bộ đếm đọc trước/sau mỗi lần gọi (lần gọi tuần tự). Không đổi `ai-core`, không đổi rào của client 064 (rào nằm ngoài `fetch` được tiêm).

### D-9. Dòng trạng thái
- Hàm thuần riêng (mẫu `status-line.ts`): `translate-parity OK|FAIL [<mã>] samples=<n> ignored=<n> inputErr=<n> cliOk=<n> cliFail=<n> apiOk=<n> apiFail=<n> cliMsMed=<n> cliMsMax=<n> apiMsMed=<n> apiMsMax=<n> fallback=<n> data=<nguồn dataDir>`; giá trị lạ làm hàm ném (như 003b).
- Mã: `usage`, `samples_not_found`, `no_samples`, `too_many_samples`, `translate:not_configured`, `data_dir_invalid`, `storage:<…>` (`db_missing`, `schema_outdated`, `schema_too_new`: exit 2; `db_corrupt`, `open_failed` kèm `code=<mã SQLite>`: exit 1), `credential:<…>`, `output_exists`, `output_write`, `interrupted`, `internal`.
- Trước dòng trạng thái (khi đã có thư mục báo cáo): một dòng `Báo cáo: <đường dẫn tuyệt đối thư mục>` (đường dẫn máy local do admin chọn hoặc dưới `dataDir`; không chứa nội dung, host, key). Không in model, base URL, tên file mẫu hay nội dung ra stdout/stderr.

### D-10. Huỷ
- Ctrl+C (SIGINT) ở `main.ts` → `AbortSignal` của runner: huỷ lần gọi đang chạy (provider → `aborted`; provider báo lỗi khác sau khi đã huỷ, vd. tiến trình `claude` con cũng nhận SIGINT và thoát trước, vẫn ghi `aborted`), không bắt đầu mẫu mới, ghi báo cáo với `interrupted: true` gồm các mẫu đã xong, in `FAIL interrupted`, exit 130. (Cắt được: Phản biện 11a.)

## Acceptance criteria
Không có UI → mọi AC khoá bằng unit test (Vitest; `FakeAiProvider`, `fetch` giả, `fake-claude-cli.mjs`, thư mục tạm, `AiCredentialSource` giả hoặc kho thật trên DB tạm; không mạng, không AI thật). `CRED` = `{ token: "sk-test-TOKEN-070", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" }`. `SAMPLES` = thư mục tạm có `a.json` (title + body tiếng Nhật có code block và link), `b.json` (title + body + 2 comment), `note.txt`.

```gherkin
Scenario: AC-1 AiTranslator chạy trên AiProvider bất kỳ, qua bộ hợp đồng Translator
  Given AiTranslator dựng với FakeAiProvider trả "[vi] " + nội dung từng đoạn theo định dạng stdin của prompt dịch
  When chạy runTranslatorContract
  Then mọi case xanh
  And mọi lần provider.call nhận đúng credential đã truyền lúc dựng (hoặc không có credential khi không truyền)
  And chia lô theo maxInputChars giống ClaudeCliTranslator với cùng maxInputChars (cùng số lô, cùng stdin từng lô)

Scenario: AC-2 Cùng kiểm tra chặt như adapter CLI
  Given FakeAiProvider trả output thiếu một id / thừa id / trùng id / sai schema / mất chỗ giữ ⟦N⟧
  When AiTranslator.translate
  Then TranslationFailure "bad_output" với detail lần lượt "missing_segment" / "unexpected_segment" / "duplicate_segment" / "invalid_schema" / "placeholder_mismatch"
  And không trả kết quả một phần

Scenario Outline: AC-3 Ánh xạ lỗi AI
  Given FakeAiProvider ném AiCallFailure <reason> với diagnostic "status=429"
  When AiTranslator.translate
  Then <kết quả>
  Examples:
    | reason                 | kết quả                                                         |
    | timeout                | TranslationFailure timeout                                      |
    | bad_output             | TranslationFailure bad_output                                   |
    | process_failed         | TranslationFailure process_failed                               |
    | aborted                | lỗi AbortError (name "AbortError")                              |
    | key_rejected           | TranslationFailure process_failed, detail "key_rejected", stderrTail "status=429" |
    | access_denied          | process_failed, detail "access_denied"                          |
    | rate_limited           | process_failed, detail "rate_limited"                           |
    | unreachable            | process_failed, detail "unreachable"                            |
    | credential_unsupported | process_failed, detail "credential_unsupported"                 |
  And message không chứa nội dung đoạn dịch

Scenario: AC-4 ClaudeCliTranslator không đổi hành vi, API công khai cộng thêm
  Then mọi test hiện có của ClaudeCliTranslator, CachingTranslator(ClaudeCliTranslator) và translate-issue xanh không sửa
  And "@app/core-translate" export thêm AiTranslator; mọi export cũ còn nguyên (public-api.test)
  And mã nguồn core-translate không import "@app/ai-core/anthropic-api" hay "@anthropic-ai/sdk"

Scenario: AC-5 AiTranslator + AnthropicApiProvider (fetch giả) qua bộ hợp đồng Translator
  Given AnthropicApiProvider với fetch giả trả 200 Message có JSON dịch "[vi] " + nội dung từng đoạn, credential CRED
  When chạy runTranslatorContract cho AiTranslator(provider, maxInputChars, CRED) (test phía app)
  Then mọi case xanh

Scenario Outline: AC-6 Lỗi đầu lệnh: không gọi engine nào
  Given <tình huống>
  When chạy translate-parity
  Then dòng trạng thái "translate-parity FAIL <mã>", exit <exit>
  And provider CLI và provider API được gọi 0 lần, không tạo thư mục báo cáo mới
  Examples:
    | tình huống                                              | mã                                | exit |
    | không có đối số; cờ lạ; --key/--token/--base-url        | usage                             | 2    |
    | --model chứa "://" hoặc ký tự điều khiển; --max-tokens 100 | usage                         | 2    |
    | thư mục mẫu không tồn tại                               | samples_not_found                 | 2    |
    | thư mục chỉ có note.txt                                  | no_samples                        | 2    |
    | 101 file .json                                          | too_many_samples                  | 2    |
    | cấu hình CLI sai timeoutSeconds                          | translate:not_configured (field=timeoutSeconds) | 2 |
    | APP_DATA_DIR tương đối                                   | data_dir_invalid                  | 2    |
    | không có app.db                                          | storage:db_missing                | 2    |
    | app.db ở schema 18                                       | storage:schema_outdated           | 2    |
    | lỗi mở app.db khác (vd. SQLITE_CANTOPEN)                 | storage:open_failed (code=<mã SQLite>) | 1 |
    | kho chưa có key của app                                  | credential:key_not_set            | 2    |
    | khoá chủ mất (key đã lưu)                                | credential:key_needs_reentry      | 2    |
    | chưa đặt base URL                                        | credential:base_url_not_set       | 2    |
    | --out là thư mục có sẵn không rỗng                       | output_exists                     | 2    |

Scenario: AC-7 Chạy đủ bộ mẫu, hai phía, tuần tự
  Given SAMPLES, kho có CRED, FakeAiProvider-đo cho cả hai phía trả bản dịch đúng
  When chạy translate-parity SAMPLES
  Then exit 0, dòng trạng thái "translate-parity OK samples=2 ignored=1 inputErr=0 cliOk=2 cliFail=0 apiOk=2 apiFail=0 …"
  And thứ tự gọi là a.json/CLI, a.json/API, b.json/CLI, b.json/API; không có hai lần gọi chồng nhau
  And request dịch của b.json có đoạn title, body, comment-1, comment-2; glossary rỗng; không hint
  And phía API nhận credential = CRED (authHeader giữ nguyên); với --model "corp/Other" thì model = "corp/Other", token/baseUrl như CRED
  And phía API dựng với defaultTimeoutMs = timeoutSeconds × 1000 và maxInputChars của cấu hình CLI; --max-tokens 8192 → maxOutputTokens 8192

Scenario: AC-8 Lỗi một phía không chặn phía kia, mã thật vào báo cáo
  Given phía API trả AiCallFailure rate_limited (diagnostic "status=402 type=billing_error mode=output_config") cho a.json
  And phía CLI trả output thiếu một id cho b.json
  When chạy translate-parity SAMPLES
  Then exit 0, cliOk=1 cliFail=1 apiOk=1 apiFail=1
  And report.json: a.json/anthropic-api có code "translate:process_failed", detail "rate_limited", diagnostic "status=402 type=billing_error mode=output_config"
  And b.json/claude-cli có code "translate:bad_output", detail "missing_segment", không có diagnostic
  And summary.errors của mỗi phía đếm theo code/detail đúng như trên

Scenario: AC-9 Số liệu độ trễ (T3)
  Given đồng hồ đo tiêm được cho ra ms theo lần gọi: CLI [100, 300, 200], API [50, 70] trên các mẫu
  When chạy translate-parity
  Then summary có ms theo mẫu (trung vị, lớn nhất) và ms theo lần gọi (trung vị, lớn nhất) cho mỗi phía
  And trung vị của [100, 200, 300] = 200, của [50, 70] = 60, của [1, 2] = 1 (làm tròn xuống)
  And dòng trạng thái có cliMsMed, cliMsMax, apiMsMed, apiMsMax khớp summary (theo mẫu)

Scenario: AC-10 Chữ Nhật còn sót (T1)
  Given bản dịch phía API của a.json còn "確認" ngoài code block, còn code block giữ nguyên có "テスト"
  When chạy translate-parity
  Then a.json/anthropic-api có jaLeft = 2 (chữ trong code block/URL không tính), outcome vẫn "ok"
  And summary anthropic-api.jaLeftSamples = 1

Scenario: AC-11 Lùi JSON qua prompt và max_tokens hiện trong báo cáo (G17, 069)
  Given AnthropicApiProvider với fetch giả (bọc bởi fetch đếm của lệnh): a.json → 400 ở lần structured rồi 200 ở lần lùi; b.json → 200 với stop_reason "max_tokens"
  When chạy translate-parity
  Then a.json/anthropic-api ok, calls[0].requests = 2; summary fallbackCalls = 1; trung vị ms của lần gọi 1 request và 2 request được ghi tách riêng
  And b.json/anthropic-api fail "translate:bad_output", diagnostic chứa "stop=max_tokens"; summary stopMaxTokens = 1
  And fetch đếm chuyển nguyên request (URL, method, header, body) tới fetch bên trong, mọi request tới origin của CRED.baseUrl

Scenario: AC-12 Key, base URL không ra stdout, stderr, báo cáo
  Given CRED và mọi kịch bản của AC-6 đến AC-11 (lỗi có diagnostic, message lỗi gateway chứa token và host)
  When chạy translate-parity
  Then stdout, stderr, report.json, side-by-side.txt không chứa CRED.token, CRED.baseUrl, "litellm.corp-test.local"
  And stdout và stderr không chứa CRED.model, tên file mẫu, hay nội dung (title/body/comment/bản dịch) của mẫu
  And báo cáo không chứa stderrTail của Claude CLI, không chứa trường thừa của file mẫu (vd. "url")
  And lệnh không đọc ANTHROPIC_* hay biến môi trường nào cho key/base URL

Scenario: AC-13 Không cache, không ghi app.db, không tạo khoá chủ
  Given app.db có bảng translation N hàng, job M hàng, khoá chủ có sẵn
  When chạy translate-parity hai lần liên tiếp trên cùng SAMPLES
  Then cả hai lần phía CLI đều gọi engine (không trúng cache)
  And bảng translation vẫn N hàng, job vẫn M hàng, phiên bản schema không đổi, không có câu lệnh ghi nào chạy trên app.db
  And thư mục secrets không có file mới; khi khoá chủ không có thì lệnh trả credential:key_not_set/key_needs_reentry, không tạo khoá

Scenario: AC-14 Lỗi đầu vào của một mẫu
  Given SAMPLES thêm "c.json" là UTF-16BE và "d.json" thiếu body
  When chạy translate-parity
  Then c.json có inputError "input_encoding", d.json có inputError "input_bad_shape", không lần gọi engine nào cho hai mẫu đó
  And exit 0, samples=4 inputErr=2; passRate tính trên 2 mẫu còn lại

Scenario: AC-15 Ctrl+C
  Given đang chạy lần gọi phía API của b.json (provider treo tới khi signal huỷ)
  When signal của runner bị huỷ
  Then lần gọi đang chạy kết thúc "aborted" trong vòng 2 giây, không mẫu nào bắt đầu sau đó
  And report.json có interrupted = true và kết quả đầy đủ của a.json
  And dòng trạng thái "translate-parity FAIL interrupted …", exit 130

Scenario: AC-16 File báo cáo
  When chạy translate-parity SAMPLES không có --out (đồng hồ 2026-12-11T03:04:05Z)
  Then báo cáo nằm ở "<dataDir>/parity/20261211T030405Z/"; stdout có dòng "Báo cáo: <đường dẫn đó>" trước dòng trạng thái
  And report.json là JSON hợp lệ không BOM, version = 1, đủ trường của D-6
  And side-by-side.txt bắt đầu bằng BOM UTF-8; mỗi mẫu có khối "##### <file> (i/N)", mỗi đoạn ba mục nguồn / claude-cli / anthropic-api, một dòng kết quả và một dòng "Chấm (tốt hơn / ngang / kém hơn):"
  And với --out là thư mục chưa có thì báo cáo nằm ở đó; thư mục rỗng có sẵn cũng được

Scenario: AC-17 Lắp thật ở composition root
  Given dataDir tạm có app.db (đủ migration) + kho có CRED niêm phong bằng khoá chủ file, cấu hình CLI trỏ fake-claude-cli.mjs, fetch giả cho phía API
  When chạy runtime thật của translate-parity trên SAMPLES
  Then cả hai phía ok, phía CLI chạy qua ClaudeCliProvider (fake CLI được spawn), phía API qua AnthropicApiProvider (fetch giả nhận request tới CRED.baseUrl + "/v1/messages" với model CRED.model)
  And kiến trúc: tools/translator/cli/translate-parity không import contexts/ai-secrets hay @anthropic-ai/sdk trực tiếp; chỉ composition-root.ts lắp adapter
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-3 | unit (`FakeAiProvider`) | `packages/core-translate/src/infrastructure/ai-translator.test.ts` |
| AC-4 | unit + test API công khai + test kiến trúc | test hiện có của `ClaudeCliTranslator`, `caching-claude-cli.test.ts`, `translate-issue` (không sửa); `packages/core-translate/src/public-api.test.ts`; `packages/core-translate/src/architecture.test.ts` |
| AC-5 | unit phía app: runTranslatorContract cho phía API đúng như composition root lắp (`buildParityTranslators` → `AiTranslator(AnthropicApiProvider(fetch giả), maxInputChars, CRED)`); request tới `<baseUrl>/v1/messages` | `apps/app/src/tools/translator/cli/translate-parity/ai-translator-anthropic.test.ts` |
| AC-6 | unit runner (runtime giả: mọi hàng); wiring với DB/kho thật (`storage:db_missing`, `schema_outdated`, `db_corrupt`, `credential:key_not_set`, `base_url_not_set`, `key_needs_reentry`) | `run-translate-parity.test.ts` ("AC-6 …"); `translate-parity.wiring.test.ts` ("AC-6 …", "AC-13 … khoá chủ mất") |
| AC-7 | unit runner (thứ tự, không chồng, request b.json, credential, `--model`, `--max-tokens`, cấu hình CLI truyền cho runtime); `defaultTimeoutMs = timeoutSeconds × 1000`, `maxOutputTokens` | `run-translate-parity.test.ts` ("AC-7 …"); `ai-translator-anthropic.test.ts` (`parityApiProviderOptions`, `max_tokens` trong body, chia lô theo `maxInputChars`); `translate-parity.wiring.test.ts` ("--model và --max-tokens tới request thật") |
| AC-8 | unit runner | `run-translate-parity.test.ts` ("AC-8 …") |
| AC-9 | unit runner (đồng hồ đo tiêm) + unit trung vị | `run-translate-parity.test.ts` ("AC-9 …"); `parity-report.test.ts` (`median`) |
| AC-10 | unit runner + unit báo cáo | `run-translate-parity.test.ts` ("AC-10 …"); `parity-report.test.ts` |
| AC-11 | unit runner (provider giả gửi qua `fetch` đếm) + `fetch` đếm + wiring qua `AnthropicApiProvider` thật (400 rồi lùi; `stop_reason` max_tokens) | `run-translate-parity.test.ts` ("AC-11 …"); `parity-measure.test.ts`; `translate-parity.wiring.test.ts` ("AC-11 …") |
| AC-12 | unit runner (message gateway chứa token/host, model, tên file, nội dung; env Proxy chỉ đọc biến `dataDir`) + wiring | `run-translate-parity.test.ts` ("AC-12 …"); `translate-parity.wiring.test.ts` ("AC-17 …" phần không lộ); `parity-report.test.ts`, `status-line.test.ts` |
| AC-13 | wiring (DB tạm đủ migration, kho niêm phong bằng khoá chủ file qua nhánh thật): hai lần chạy đều spawn fake CLI; `app.db` không đổi byte/số hàng/schema; secrets không có file mới; khoá chủ mất → `key_needs_reentry` không tạo khoá; mở chỉ đọc từ chối ghi | `translate-parity.wiring.test.ts` ("AC-13 …"); `apps/app/src/shared/infrastructure/sqlite/open-existing-database.test.ts` |
| AC-14 | unit runner | `run-translate-parity.test.ts` ("AC-14 …"); `parity-samples.test.ts` |
| AC-15 | unit runner (`AbortSignal`): huỷ khi đang gọi API của b.json, khi đang gọi CLI, trước mẫu đầu | `run-translate-parity.test.ts` ("AC-15 …") |
| AC-16 | unit runner (thư mục mặc định theo đồng hồ, `--out` mới/rỗng/không rỗng, cùng giây đã có) + unit định dạng | `run-translate-parity.test.ts` ("AC-16 …"); `parity-report.test.ts` |
| AC-17 | test tích hợp wiring + test kiến trúc + test process | `translate-parity.wiring.test.ts` ("AC-17 …"); `apps/app/src/architecture.test.ts` (script `translate-parity` trong `tsxScripts`; "luật lệnh translate-parity (070, AC-17)"); `translate-parity.process.test.ts` |

(File không ghi đường dẫn đầy đủ nằm ở `apps/app/src/tools/translator/cli/translate-parity/`.)

Không e2e: không có hành vi người dùng trên UI, không đổi `e2e/specs/**`.

## Cần kiểm chứng (user chạy tay trên máy công ty, sau khi implement)
Phiên phát triển không có LiteLLM thật. Mỗi mục: cách kiểm + chỗ ghi kết quả (Nhật ký epic hoặc `docs/spikes/litellm-messages-api.md`).
1. **Chạy trên bộ mẫu thật** (số issue theo ngưỡng T1 user điền): `gh issue view … --json title,body,comments > <thư mục mẫu>\<số>.json` cho từng issue, rồi `pnpm -s translate-parity <thư mục mẫu>`; đọc `side-by-side.txt`, điền dòng "Chấm"; ghi T1/T2/T3 vào Nhật ký epic → đầu vào của cổng dùng thật M1.
2. **Mã LiteLLM khi hết budget** (069 Phản biện 9): nếu một lần chạy gặp hết hạn mức, ghi `code/detail/diagnostic` trong `report.json` (vd. `status=… type=…`); hoặc hỏi bên vận hành LiteLLM.
3. **`max_tokens` 16 384 với model thật** (069 Câu hỏi 5): xem `stopMaxTokens` và lỗi `status=400 … mode=prompt` (model có trần thấp hơn → 400 hai lần); thử lại với `--max-tokens` nhỏ hơn nếu cần, ghi giá trị dùng được cho 071.
4. **Độ trễ của lần lùi JSON qua prompt** (069 Câu hỏi 3): xem `fallbackCalls` và trung vị `ms` tách riêng; nếu lùi thường xuyên và chậm đáng kể → mở lại câu "nhớ đã lùi" ở 071.
5. **Định dạng `comments` của `gh issue view --json comments`** trên GHES công ty: mảng object có `body` (giả định của D-2). Sai → mẫu báo `input_bad_shape`.
6. **`dataDir` của service**: service chạy dưới Task Scheduler có thể dùng tài khoản/`dataDir` khác terminal của admin → lệnh không thấy kho key (`storage:db_missing` hoặc `credential:*`); đặt `APP_DATA_DIR` giống service. Kiểm khi service đang chạy: lệnh vẫn đọc được `app.db` (không `SQLITE_BUSY`).
7. Đường dẫn báo cáo có ký tự Unicode (tên tài khoản Windows tiếng Việt) in đúng trên console.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã sửa, đánh dấu draft 070): Lệnh so sánh parity (`translate-parity`), Bộ mẫu, Báo cáo parity, Translator qua AI core (`AiTranslator`), Chữ Nhật còn sót (`jaLeft`).
- Aggregate / invariant / event: không aggregate, không event, không migration. Invariant của lệnh: không tra/ghi cache, không ghi `app.db`, không tạo khoá chủ; lỗi đầu lệnh → 0 lần gọi engine; key/base URL không ra stdout/stderr/báo cáo. Invariant của `AiTranslator`: cùng kiểm tra chặt của port `Translator` (đã có) cho mọi provider (→ `bounded-contexts/translation.md`, đã sửa).
- Port mới hoặc đổi: không port mới. `TranslationFailure.detail` có thêm giá trị (lý do AI) cho `process_failed` — cộng thêm, tập lý do không đổi. Composition root thêm runtime cho lệnh.
- ADR cần viết: **không**. Tách `AiTranslator` là hệ quả đã ghi của ADR-0041 ("070 phải cho translator chạy trên `AiProvider` bất kỳ") và hợp với ADR-0039 (port theo nhu cầu tool); dễ đảo ngược, không đổi dữ liệu lưu.

## UI (nếu có)
Không.

## Ngoài phạm vi
- Nối `anthropic-api` vào job dịch, radio, khoá cache gồm provider + model, log `[translate]` ghi provider (071). `diagnose --scheduler` (072).
- So nhiều model hoặc nhiều chủ key trong một lần chạy; key member (`--owner user:<id>`) (M2).
- Phán đạt/không đạt theo ngưỡng T1–T3 (ngưỡng chưa có); lệnh gộp phiếu chấm; báo cáo HTML/đẹp (đường cắt 11.7).
- Thêm "không sót chữ Nhật" vào kiểm tra chặt của adapter (đổi hành vi job dịch).
- Chạy song song nhiều mẫu; chạy lại một phía dùng kết quả cũ; lấy issue trực tiếp từ GitHub (admin xuất bằng `gh`, dữ liệu ở máy local).
- Nguồn credential khác kho (biến môi trường, hỏi tại terminal).
- Đổi `translate-issue` (vẫn chỉ CLI, có cache).

## Câu hỏi mở
(Mỗi câu có đề xuất mặc định; orchestrator duyệt theo uỷ quyền.)
- [x] 1. **Tên lệnh và tên lớp?** **Mặc định: lệnh `translate-parity`, thư mục spec `070-translate-parity`, lớp `AiTranslator`.** Lý do: cùng họ `translate-issue` (lệnh riêng của translator); `AiTranslator` nói đúng "Translator gọi model qua AI core". Slug gợi ý `provider-parity-command` đổi theo tên lệnh để `/feature resume` và hướng dẫn tool khớp nhau.
- [x] 2. **Credential lấy từ đâu?** **Mặc định: chỉ Kho bí mật AI, chủ key `app`, qua `AiCredentialSource` ở composition root; không cờ, không biến môi trường, không hỏi tại terminal.** Lý do: đúng credential 071 sẽ dùng; key đã mã hoá và đã kiểm thử ở 068; không gõ lại key (lịch sử shell, màn hình). Phương án khác: lùi về `LITELLM_CHECK_*`/hỏi ẩn như 064 khi kho trống — thêm bề mặt bí mật, chỉ cân nhắc nếu admin cần so trước khi lưu key.
- [x] 3. **So nhiều model một lần chạy?** **Mặc định: không; một model mỗi lần chạy, `--model` ghi đè model của key, báo cáo ghi model đã yêu cầu + model báo về.** Lý do: giữ cỡ M; chạy lại theo model là đủ cho "so theo từng model đang dùng".
- [x] 4. **Báo cáo mặc định ở đâu, định dạng nào?** **Mặc định: `<dataDir>/parity/<UTC>/` gồm `report.json` + `side-by-side.txt` (BOM); `--out` chỉ nhận thư mục chưa có hoặc rỗng.** Lý do: báo cáo chứa nội dung công ty, ngoài repo để không commit nhầm; text/JSON thô theo đường cắt epic.
- [x] 5. **"Không sót chữ Nhật" làm lần dịch thất bại?** **Mặc định: không; chỉ đếm `jaLeft` trong báo cáo.** Lý do: thêm vào kiểm tra chặt là đổi hành vi job dịch (tên riêng, trích dẫn tiếng Nhật hợp lệ sẽ fail); quyết định riêng sau khi xem số liệu thật.
- [x] 6. **Đếm lần lùi JSON qua prompt bằng `fetch` đếm tiêm vào provider?** **Mặc định: có.** Lý do: G17/069 Câu hỏi 3 cần số này; không đổi port/ai-core; `fetch` đếm không đọc body. Phương án khác: thêm metadata vào `AiCallResult` (đổi port, để 071 nếu cần).
- [x] 7. **Giới hạn số file mẫu?** **Mặc định: 100.** Lý do: chặn gõ nhầm thư mục làm tốn tiền key và hàng giờ chạy CLI (~100 giây/lần gọi); đủ cho ngưỡng T1 hợp lý. Không thêm bước xác nhận.
- [x] 8. **Exit code khi có mẫu thất bại?** **Mặc định: 0 nếu chạy hết và ghi được báo cáo.** Lý do: lệnh đo, không phán; phán đạt/không do admin theo ngưỡng T1–T3.
- [x] 9. **Lệnh có phán T1–T3 không?** **Mặc định: không** (ngưỡng còn `[…]`). Thêm sau khi user điền ngưỡng nếu cần.
- [x] 10. **Mở `app.db` chỉ đọc không migrate (khác `translate-issue`)?** **Mặc định: có**, theo mẫu 060 (schema ≥ 19). Lý do: lệnh không được migrate/tạo DB của service đang chạy; chỉ cần đọc kho.
- [x] 11. **Comment trong file mẫu?** **Mặc định: có (`comments[].body`, tuỳ chọn).** Lý do: job dịch thật gửi cả comment, nhiều đoạn làm lộ lỗi `missing_segment`/chia lô; cắt được (Phản biện 11d).
- [x] 12. **Thứ tự gọi hai phía?** **Mặc định: mỗi mẫu CLI trước rồi API, tuần tự.** Lý do: đơn giản, độ trễ không bị chồng; xen kẽ thứ tự để khử thiên lệch là thừa với số mẫu nhỏ.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit, TDD.)
1. **`AiTranslator`** (`core-translate`): tách phần trung tính khỏi `ClaudeCliTranslator`, ánh xạ lý do AI vào `detail`, `ClaudeCliTranslator` giao lại; export cộng thêm. Test: AC-1, AC-2, AC-3, AC-4 (test cũ xanh không sửa, `public-api.test`, test kiến trúc).
2. **Đầu vào lệnh** (thuần): parse argv (cấm cờ key/URL, kiểm `--model`, `--max-tokens`), liệt kê bộ mẫu, parse file mẫu có `comments` (dùng lại `decodeInputBytes`; `parseIssueJson` của `translate-issue` không đổi hành vi). Test: phần argv/bộ mẫu của AC-6, AC-14.
3. **Báo cáo + số liệu + dòng trạng thái** (thuần): tóm tắt T1/T2/T3/G17, trung vị, `jaLeft`, `report.json`, `side-by-side.txt`, dòng trạng thái có kiểm giá trị. Test: AC-9, AC-10, AC-16 (phần định dạng), một phần AC-12.
4. **Runner** `run-translate-parity.ts` theo deps tiêm (runtime giả, đồng hồ đo, `AbortSignal`): thứ tự D-3, lớp đo provider, ghi báo cáo, huỷ. Test: AC-6, AC-7, AC-8, AC-11 (với provider giả), AC-12, AC-14, AC-15, AC-16.
5. **Runtime ở composition root**: mở `app.db` chỉ đọc (dời phần dùng chung của 060 nếu cần), `ResolveAiCredential`, dựng hai translator không cache, `fetch` đếm cho `AnthropicApiProvider`; `main.ts` + script `translate-parity`. Test: AC-5, AC-11 (fetch giả thật qua provider), AC-13, AC-17, test kiến trúc.
6. **Docs**: hướng dẫn tool translator mục "Lệnh riêng" (lệnh, định dạng bộ mẫu, chỗ báo cáo, báo cáo nhạy cảm như bộ mẫu), dòng 069/070 trong "Hệ quả" của `docs/spikes/litellm-messages-api.md`, bỏ "draft 070" ở `ubiquitous-language.md` và `bounded-contexts/translation.md`; roadmap/epic đánh dấu khi xong (orchestrator).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | Analyst viết spec draft: lệnh `translate-parity` (lệnh riêng của translator), tách `AiTranslator` trong `core-translate` để hai provider đi cùng prompt/chia lô/kiểm tra chặt; credential chỉ từ Kho bí mật AI (chủ key `app`), không cờ key/URL; không cache, mở `app.db` chỉ đọc không migrate; báo cáo `report.json` + `side-by-side.txt` mặc định dưới `<dataDir>/parity/`; số liệu T1/T2/T3 + lùi JSON qua prompt (đếm request bằng `fetch` đếm) + `jaLeft`. 17 AC (unit/tích hợp wiring/test kiến trúc), không e2e, Cần UI: không. 12 câu hỏi mở đều có mặc định. Sửa `ubiquitous-language.md`, `bounded-contexts/translation.md`; không ADR |
| GATE 1 | 2026-12-11 | Orchestrator tự duyệt theo quyền uỷ campaign: nhận cả 12 đề xuất mặc định. Không UI, không e2e (lệnh terminal): khoá bằng unit + test wiring + test kiến trúc; bỏ bước 2 và 3. Roadmap 070 sửa theo epic: cỡ M, phụ thuộc 069, 067 |
| 4 Implement (lượt 1) | 2026-12-11 | Bước 1–3 xong, mỗi bước một commit. **(1)** `packages/core-translate/src/infrastructure/ai-translator.ts`: `AiTranslator({ provider, maxInputChars, credential?, timeoutMs? })` (export cộng thêm cùng `AiTranslatorOptions`), dùng chung `translateViaAiProvider(request, options, settings)` + `aiTranslationErrorOf(e, messages)` với `ClaudeCliTranslator` (giữ message "Claude CLI …"); lý do gateway → `process_failed` + `detail`, cả ở CLI (cộng thêm). Prompt/chia lô vẫn ở `claude-cli/`. Test: `ai-translator.test.ts` (AC-1–3), `public-api.test.ts` (AC-4). **(2)** `apps/app/src/tools/translator/cli/translate-parity/parity-args.ts`: `parseParityArgv` → `{help}`/`{usage}`/`{ok, samplesDir, config?, out?, model?, maxTokens?}` (đường dẫn chưa resolve), `PARITY_USAGE`, `parseModelOverride`, `parseMaxTokens`; `parity-samples.ts`: `listSamples(dir)` → `{ok, files, ignored}`/`samples_not_found`/`no_samples`/`too_many_samples` (đuôi `.json` không phân biệt hoa thường; chỉ file thường, thư mục/symlink không tính `ignored`), `parseSampleBytes` → `{ok, sample}`/`input_encoding`/`input_not_json`/`input_bad_shape` (đọc file lỗi → runner dùng `input_unreadable`), `sampleRequest`, `sampleStats`. **(3)** `parity-report.ts`: `SampleResult` (có `source` cho side-by-side, không vào JSON), `SideResult`, `CallRecord`, `sideResultOk(result, ms, calls)`, `sideResultFail(side, error, ms, calls)`, `summarize`, `formatReportJson(run)`, `formatSideBySide(run)`, `reportDirName(date)`; mẫu/lần gọi `aborted` không vào T1/T2/T3 (đếm riêng `aborted`); `status-line.ts`: `formatParityStatusLine`, `statusFieldsOf(summary)` (ms phải là số nguyên, runner làm tròn). **Để ngỏ cho lượt 2 (bước 4–6):** runner `run-translate-parity.ts` (thứ tự D-3, lớp đo provider ghi `CallRecord`, `fetch` đếm, huỷ, ghi báo cáo, in `Báo cáo: …`), mẫu bị ngắt giữa chừng có ghi vào báo cáo hay không (gợi ý: ghi với `aborted`), runtime ở composition root + mở `app.db` chỉ đọc, `main.ts`, script `translate-parity`, `DEFAULT_CONFIG` (lấy từ `translate-issue`), AC-5/6/7/8/11–17 phần runner/wiring, docs |
| 4 Implement (lượt 2) | 2026-12-11 | Bước 4–6 xong, mỗi bước một commit. **(4)** `parity-runtime.ts` (hợp đồng runner ↔ chỗ lắp: `ParityRuntimeFactory.open(dataDir)` trả kết quả không ném, `buildTranslators({ config, credential, maxOutputTokens?, fetch, measure })`), `parity-measure.ts` (`createCountingFetch` chuyển nguyên đối số, `createCallMeter` ghi `{ ms làm tròn, result, requests? }`), `run-translate-parity.ts` (`runTranslateParity`/`runTranslateParitySafely`: thứ tự D-3, `--out` chưa có/rỗng, thư mục mặc định lá phải mới → cùng giây đã có = `output_exists`, đồng hồ đo + `Clock` + `fetch` + `signal` tiêm được). **Mẫu bị ngắt giữa chừng** (spec D-10 chỉ nói "gồm các mẫu đã xong", AC-15 chỉ đòi a.json đầy đủ): ghi vào báo cáo, phía đang chạy `aborted` (kèm lần gọi `aborted`), phía chưa bắt đầu cũng `aborted` với `ms: 0, calls: []`; `aborted` không vào T1/T2/T3 (lượt 1), `samples=` đếm cả mẫu đó; mẫu chưa bắt đầu không có trong báo cáo. **(5)** `composition-root.ts`: `openTranslateParityRuntime` (`openExistingDatabase` chỉ đọc, schema ≥ `PARITY_MIN_SCHEMA_VERSION` 19, `ResolveAiCredential` không log, `MasterKeyStore` bọc chỉ đọc: `ensure()` ném), `buildParityTranslators` (cả hai phía `AiTranslator`; CLI: `ClaudeCliProvider(config)` đã đọc một lần; API: `AnthropicApiProvider(parityApiProviderOptions)`), `translateParityRuntime()`; phần mở DB có sẵn của 060 dời xuống `shared/infrastructure/sqlite/open-existing-database.ts` (thêm `readOnly` cho `openDatabase`; `openUserDatabase` giữ hành vi); `main.ts` (SIGINT lần 1 → huỷ, lần 2 → thoát 130), script gốc `translate-parity`; đồ giả `tools/translator/test-harness/fake-messages-fetch.ts`. Kho trong test wiring được nạp qua `buildDeps("real")` (tool không import `contexts/`). Kết nối chỉ đọc có thể để lại `app.db-wal`/`-shm` rỗng (tệp nội bộ SQLite; byte `app.db` không đổi). **(6)** Docs: hướng dẫn tool translator (lệnh, hệ ngoài LiteLLM), `docs/spikes/litellm-messages-api.md` dòng 070, bỏ "draft" 070 ở `ubiquitous-language.md` và `bounded-contexts/translation.md`, `CLAUDE.md`/`apps/app/src/CLAUDE.md` (điều hướng). AC-1–17 phủ (bảng AC → test). Chưa kiểm SIGINT trên process thật (chỉ `AbortSignal` ở runner) |
| 6 Review | 2026-12-11 | APPROVE, sửa 1 should-fix + 3 nit (commit `fix(translation): … (070 review)`): **(should-fix)** Ctrl+C khi `claude` con nhận SIGINT và thoát trước listener huỷ → provider ném `process_failed`; runner nay xem `signal.aborted` trong `catch`: ghi `aborted` (lần gọi cuối cũng `aborted`), không vào T1/T2/T3 (test "claude con nhận SIGINT …"); **(nit)** hướng dẫn tool + D-4: kết nối chỉ đọc có thể để lại `app.db-wal` (0 byte)/`app.db-shm`, dữ liệu không đổi (sửa câu "không tạo file" → "không tạo `app.db`"); **(nit)** `storage:open_failed` (exit 1, `code=<sqlite>`) vào D-4, D-9, bảng AC-6, hướng dẫn tool, kèm test runner; **(nit)** assert `detail` cho lý do gateway ở test `translationErrorOf` của `ClaudeCliTranslator`. Để lại nit import `countJapaneseChars` từ `translate-issue` |
| 5 Verify (sau review) | 2026-12-11 | Orchestrator tự chạy ở 0dda176: typecheck exit 0, `pnpm test` 312 file / 3390 test pass, build xanh, `e2e:lock:check` OK (33 file). Không chạy `pnpm e2e` cục bộ (phiên cloud thiếu trình duyệt Playwright; story không đổi UI/e2e); CI của PR #36 chạy bộ e2e |
| 7 PR | 2026-12-11 | Gộp vào PR nháp #36 của campaign sdk-admin-verify; roadmap 070 ✅ (orchestrator duyệt theo quyền uỷ campaign) |
