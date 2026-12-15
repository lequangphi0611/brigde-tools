# 067 — Kho bí mật AI: virtual key + base URL https của app + model theo key (admin)

- Trạng thái: done
- Tool: platform (hạ tầng dùng chung gọi model; người dùng đầu tiên: translator qua 069/071, sau đó prompt-coach)
- Context: **Kho bí mật AI** (mới, context nền tảng `contexts/ai-secrets/` dưới `apps/app/src`); HTTP nền tảng `server/ai/`. Không đổi `packages/ai-core`, `packages/core-translate`, Identity & Access (chỉ dùng `userId` của người dùng hiện tại để ghi `by=`)
- Cần UI: **không** (màn Cài đặt AI là 068; 067 dừng ở API admin, port đọc credential, migration, harness)

> **Nguồn:** `docs/product/epics/claude-sdk-migration.md` mục 11.3 (dòng 067), 11.7 ("không nên cắt 067"), 11.8, 11.10 mục 3, mục 5 (Dữ liệu: base URL là host nội bộ), 3.3 K2/K7, 6.2 G15/G16, Nhật ký 2026-12-10 (model theo key, có thể không phải `claude-*`; kết quả 064). Platform 035 (`docs/product/epics/platform.md` dòng 14, 15, 300, 352: AES-GCM qua `node:crypto`, khoá chủ ngoài `app.db` và `backups\`, dạng che, mất khoá chủ → "cần nhập lại", không hứa quá). Kết quả 064: `docs/spikes/litellm-messages-api.md` (Bearer và `x-api-key` đều chạy; 401 = key sai, 403 = model không được phép). Cỡ M.

## User story
Là admin, tôi muốn lưu virtual key LiteLLM của app cùng model của key và base URL https của LiteLLM vào app, được mã hoá khi lưu và chỉ hiện lại ở dạng che, để provider `anthropic-api` (069) gọi được LiteLLM bằng key đó mà key và địa chỉ nội bộ không lộ qua DB, bản sao lưu, log, `/api/status` hay thông báo lỗi.

## Hiện trạng (dữ kiện, đọc repo ngày 2026-12-10)
- `AiCredential { token, baseUrl? }` ở `packages/ai-core/src/application/ai-provider.port.ts` là hình dạng tạm (ADR-0039 mục 4); `ClaudeCliProvider` từ chối credential (`credential_unsupported`). Chưa có provider nào nhận credential; 069 sẽ thêm `anthropic-api` và nới port (thêm `model`).
- `litellm-check` (064, `apps/app/src/cli/litellm-check/litellm-check-input.ts`) đã có `validateBaseUrl` (https, URL tuyệt đối, không user:pass, không `?`/`#` trong chuỗi gốc, chuẩn hoá bỏ `/` cuối), `baseUrlHash` (8 hex đầu sha256 của URL chuẩn hoá; dòng `env hash=` ghi "so khớp với cấu hình 067 sau này") và `basePathOf` (gợi ý bỏ `/v1` cuối vì SDK tự thêm `/v1/messages`). CLI đó chỉ được import node built-in, `@app/ai-core/anthropic-api` và file cùng thư mục (luật kiến trúc), nên context mới không dùng lại code của nó được: viết lại theo cùng quy tắc, khoá bằng cùng vectơ thử.
- Lưu trữ: `node:sqlite`, migration lớn nhất `0018-account-lock.sql` → migration mới là **0019** (số kế tiếp lúc implement). Bảng `setting` chung (khoá `<context>.<tên>`, prefix chỉ chữ thường) có, nhưng 067 dùng bảng riêng (xem D-4).
- `dataDir` (`shared/infrastructure/data-dir.ts`): `APP_DATA_DIR` → `%LOCALAPPDATA%\gh-issue-translator` → XDG. Sao lưu deploy (ADR-0027) chỉ chép `app.db` (`VACUUM INTO`) vào `<dataDir>\backups\app-<giờ>.db`; install/uninstall/deploy/rollback không đụng thư mục khác trong `dataDir`.
- Nhánh fake dùng SQLite `:memory:`, không tạo file nào trong `dataDir` (`composition-root.ts` dòng ~567).
- Route `/api/admin/*` dùng tool hệ thống `admin` (`SYSTEM_TOOLS`), mẫu `server/identity/invite-api.ts`, `member-api.ts` (`c.req.json().catch(() => undefined)` + zod `safeParse`). Route ghi 2xx của tool `admin` tự phát `admin.members`, `admin.invites` + kiểm lại kết nối (`server/push/route-signals.ts`), vô hại cho route mới.
- Hono không có `onError` riêng: exception không bắt sẽ đi `console.error(err)` (tee vào `app.log`). V8 đưa một đoạn input vào thông báo lỗi của `JSON.parse` → body chứa key mà parse lỗi rồi không bắt thì key vào log.
- `architecture.test.ts` L12: `contexts/` gốc chỉ chứa context nền tảng đã khai báo (`PLATFORM_CONTEXTS = ["identity-access"]`) → phải thêm `ai-secrets`.
- ADR lớn nhất: 0039 → ADR mới **0040** (Accepted).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 067 hiện thực phần lõi 035 (đã chuyển sang epic ở GATE 4); 073 dùng lại đúng kho này (key member, chủ `user:<id>`), không dựng kho thứ hai (epic 7.6). Base URL là **của app** (quyết định (i), GATE 1 lần 2), 073 không thêm URL theo người.
2. **Ranh giới 067/068.** Epic để 068 (S) làm màn + nút kiểm thử. Nếu 067 không có API thì các AC "API chỉ trả dạng che", "không lộ qua lỗi" không kiểm được ở 067 và 068 phình ra. Đề xuất: **067 có API admin tối thiểu** (đọc, đặt base URL, lưu/thay key + model + kiểu header, xoá key); 068 chỉ thêm màn, nút kiểm thử `/v1/models` và gợi ý model (Câu hỏi 1).
3. **Cỡ M, sát trần.** Domain (3 VO + dạng che), mã hoá + khoá chủ (2 adapter), repository + migration, 4 route, harness, log, docs vận hành. Không tách, nhưng nếu phải cắt thì cắt theo đường: 067a (kho + port đọc, không HTTP) / 067b (HTTP + e2e) (Câu hỏi 8).
4. **Nơi giữ khoá chủ trên Windows là quyết định khó đảo ngược nhất** (đổi sau = mọi key "cần nhập lại" hoặc phải viết bước chuyển). Trade-off ở D-2 và ADR-0040 nháp. Đề xuất file khoá chủ trong `<dataDir>\secrets\` sau port `MasterKeyStore`; DPAPI bọc thêm được sau mà không đổi dữ liệu đã niêm phong (Câu hỏi 2).
5. **"Base URL không dạng rõ trong `app.db`/bản sao lưu"** (checklist 11.8) kéo theo: base URL cũng niêm phong, và API trả dạng che cho cả admin. Epic mục 5 từng cho admin thấy URL đầy đủ ở trang Quản trị; story 067 ghi "API chỉ trả dạng che". Theo story: trả dạng che + dấu vân 8 hex (so được với `env hash=` của `litellm-check`) (Câu hỏi 3).
6. **Dạng che lộ một phần.** Đuôi 4 ký tự của key được lưu rõ (`token_hint`) để vẫn hiện được khi mất khoá chủ; dạng che URL hiện 2 ký tự đầu + 2 ký tự cuối của host. Chấp nhận được với key ≥ 16 ký tự; key ngắn hơn không hiện đuôi (D-3).
7. **`/v1` ở cuối base URL.** SDK tự thêm `/v1/messages` → lưu `.../v1` sẽ gọi `/v1/v1/messages` (404, khó hiểu). Đề xuất từ chối với lý do `v1_suffix` thay vì tự cắt (không đoán ý người nhập) (Câu hỏi 4).
8. **HTTP trong LAN.** Admin nhập key từ laptop qua HTTP → key đi dạng rõ trong LAN (rủi ro đã chấp nhận ở platform GATE 2). Có thể chặn nhập key ngoài máy server, nhưng 073 (member) sẽ phải nhập từ LAN nên không nhất quán. Đề xuất không chặn ở 067 (Câu hỏi 5).
9. **Không hứa quá** (035): server giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ (admin, process cùng user Windows) về kỹ thuật vẫn lấy được key. "Không lộ" = không qua UI/API, DB, bản sao lưu, log. Ghi ở ADR-0040 và README vận hành; 068 hiện câu giới hạn ở UI.
10. **Model không phải bí mật, nhưng có thể là alias nội bộ.** Lưu rõ, trả nguyên văn cho admin (068 cần hiện), **không** in ra log (log chỉ mã).
11. **Không cần kiểm "key còn hiệu lực" ở 067.** Kiểm thử bằng `/v1/models` là 068; 067 không gọi mạng, không gọi AI.
12. **Khoá hành vi.** Không có UI, nhưng API này là hợp đồng mà 068 và 073 dựa vào, và các cam kết bảo mật (dạng che, 403 cho member, "cần nhập lại", không lộ qua `/api/status`) là hành vi user đã yêu cầu. Đề xuất một file e2e qua HTTP (`page.request`, fixture `harness`) cho hợp đồng API + một endpoint harness mô phỏng mất/hỏng khoá chủ; phần mã hoá, file, log khoá bằng unit/integration (Câu hỏi 6).

## Quyết định thiết kế (đề xuất, chờ duyệt)

### D-1. Context nền tảng mới "Kho bí mật AI" (`contexts/ai-secrets/`)
- Không đặt trong Identity & Access: key của app và base URL không phải danh tính; key member (073) gắn với tài khoản bằng **ID** (`user:<id>`), không import Identity (như Tracking giữ `ViewerId`). Không đặt trong `packages/ai-core`: AI core không lưu trữ (ADR-0039, context map).
- Không event (067). Đọc người dùng hiện tại ở tầng HTTP (`currentUserOf(c)`) chỉ để ghi `by=<userId>`.
- Người tiêu thụ: HTTP admin (067), màn Cài đặt AI + nút kiểm thử (068), composition root khi dựng provider `anthropic-api` cho job (069/071), key member (073).

### D-2. Khoá chủ: file trong `<dataDir>\secrets\`, sau port `MasterKeyStore`
Các lựa chọn (chi tiết ở ADR-0040):

| Lựa chọn | Ưu | Nhược |
|---|---|---|
| (a) File `<dataDir>\secrets\ai-master.key` (32 byte ngẫu nhiên, base64, kèm tiền tố phiên bản) | Đơn giản, đồng bộ, không process con, chạy cả Linux dev; ngoài `app.db` và `backups\`; sống qua deploy/rollback/uninstall (không ai đụng `dataDir`); test bằng thư mục tạm | Ai chép **cả** `dataDir` (vd gửi kèm log khi nhờ hỗ trợ) là chép cả khoá chủ; bảo vệ chỉ bằng ACL thừa hưởng của `%LOCALAPPDATA%` |
| (b) File ngoài `dataDir` (thư mục anh em) | Chép `dataDir` không kéo theo khoá | Thêm một đường dẫn phải tính, ghi tài liệu, cô lập trong test; `APP_DATA_DIR` không có chỗ "anh em" rõ ràng |
| (c) File khoá chủ bọc DPAPI (CurrentUser) | Bản chép sang máy/user khác vô dụng | Node không có DPAPI: cần gói native (deploy `--frozen-lockfile`, epic đã tránh native) hoặc spawn PowerShell `ProtectedData` lúc khởi động (thêm một process con và điểm hỏng lúc khởi động); IT reset mật khẩu/profile → mất khoá; chỉ Windows; chạy dưới Task Scheduler cần profile đã nạp (Cần kiểm chứng) |
| (d) Windows Credential Manager | Có sẵn trên Windows | Không có API Node; phải qua PowerShell/cmdkey; khó test |
| (e) Biến môi trường / `config.json` | – | `config.json` nằm trong `dataDir`, người dùng sửa tay; biến môi trường lộ qua process con, `service.json` |

**Đề xuất (a)**, sau port `MasterKeyStore` để thêm (c) bọc ngoài về sau mà không niêm phong lại (định danh khoá chủ không đổi). README vận hành ghi: chỗ để, cách sao lưu riêng, "không gửi kèm thư mục `secrets\` khi chia sẻ `dataDir`/log", và kiểm ACL bằng `icacls` (bảng kiểm Windows AC-20).
- Tạo **lười**: chỉ khi lần lưu đầu tiên cần niêm phong mà chưa có khoá chủ dùng được. Tạo bằng mở file độc quyền (`wx`), ghi + fsync, rồi mới niêm phong và ghi DB. Không bao giờ ghi đè file khoá chủ đang có.
- File tồn tại nhưng sai định dạng → coi như không dùng được (mọi giá trị đã niêm phong "cần nhập lại"); lần lưu kế tiếp **dời** file hỏng sang `ai-master.key.invalid-<YYYYMMDDTHHmmssZ>` (giờ từ `Clock`) rồi tạo khoá mới. Không xoá.
- Adapter đọc file **mỗi lần** niêm phong/mở (không cache) → khôi phục file khoá chủ từ bản sao riêng có hiệu lực không cần khởi động lại.
- Định danh khoá chủ `keyId` = 8 hex đầu sha256 của khoá (không lộ khoá), ghi trong mỗi giá trị niêm phong để phân biệt "khoá chủ khác" với "dữ liệu hỏng" trong log.
- Nhánh fake: `InMemoryMasterKeyStore` (cùng cipher thật), điều khiển được qua harness (mất / hỏng).

### D-3. Niêm phong, dạng che, quy tắc nhập
- **Niêm phong** (`SecretCipher.seal(plain, context)` / `open(sealed, context)`): AES-256-GCM (`node:crypto`), IV 12 byte ngẫu nhiên mỗi lần, AAD = ngữ cảnh `bt-ai:v1:<field>:<owner>` (`field` = `token` | `base_url`; base URL owner = `app`) để hoán đổi ciphertext giữa trường/chủ không mở được. Chuỗi lưu: `v1:<keyId>:<iv b64url>:<ciphertext b64url>:<tag b64url>`. `open` không ném cho ca dự kiến: trả `{ ok: true, plain }` hoặc `{ ok: false, reason: "master_key_missing" | "master_key_mismatch" | "unreadable" }`. Mọi `Error` do cipher/kho ném ra không chứa bản rõ.
- **Token** (`parseAiToken`): bỏ khoảng trắng đầu/cuối; 8–512 ký tự, chỉ ASCII nhìn thấy được `0x21–0x7E` (không khoảng trắng, không CR/LF → không chèn header được). Sai → `token_invalid`.
- **Dạng che token** (`maskAiToken`, lưu ở `token_hint`): `sk-` nếu token bắt đầu bằng `sk-`, rồi `…`, rồi 4 ký tự cuối khi token ≥ 16 ký tự (ngắn hơn: không hiện đuôi). Vd `sk-…abcd`, `…wxyz`, `sk-…`.
- **Model** (`parseAiKeyModel`): bỏ khoảng trắng đầu/cuối; 1–200 code point; không ký tự điều khiển (U+0000–U+001F, U+007F–U+009F). Tên tuỳ ý (alias, không cần `claude-*`, có thể có `/`, `@`, `:`, `.`, chữ hoa). Sai → `model_invalid`.
- **Kiểu header** (`AiAuthHeader` = `bearer` | `x-api-key`, cùng giá trị `AuthHeaderKind` của AI core): mặc định `bearer` khi lưu lần đầu (064: cả hai chạy, dùng mặc định SDK); vắng khi cập nhật → giữ giá trị cũ.
- **Base URL** (`parseAiBaseUrl`), kiểm theo thứ tự, trả lý do đầu tiên gặp: chuỗi rỗng sau trim → `empty`; > 2048 ký tự → `too_long`; chứa `?` → `has_query`; chứa `#` → `has_fragment`; `new URL` lỗi hoặc không có host → `not_absolute`; scheme khác `https:` → `not_https`; có user hoặc mật khẩu → `has_credentials`; pathname (bỏ `/` cuối) kết thúc bằng `/v1` → `v1_suffix`. Hợp lệ → URL chuẩn hoá = `new URL(s).href` bỏ `/` cuối (giống `normalizeUrl` của `litellm-check`).
- **Dấu vân base URL** (`baseUrlFingerprint`): 8 hex đầu sha256 của URL chuẩn hoá: **bằng** `env hash=` của `litellm-check` cho cùng URL. Tính lúc đọc từ bản đã mở, không lưu.
- **Dạng che base URL** (`maskAiBaseUrl`): `https://` + 2 ký tự đầu + `…` + 2 ký tự cuối của host khi host ≥ 8 ký tự, ngắn hơn: `https://…`; không cổng, không path. Vd `https://li…al`.

### D-4. Lưu trữ (migration `0019-ai-secrets.sql`)
- `ai_key(owner TEXT PRIMARY KEY, sealed_token TEXT NOT NULL, token_hint TEXT NOT NULL, model TEXT NOT NULL, auth_header TEXT NOT NULL CHECK IN ('bearer','x-api-key'), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by INTEGER) STRICT`, `owner` CHECK = `'app'` hoặc `'user:<số nguyên dương>'` (073 dùng; 067 chỉ ghi `app`). Không khoá ngoại sang `user_account` (context không đọc bảng của nhau).
- `ai_base_url(id INTEGER PRIMARY KEY CHECK (id = 1), sealed_url TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by INTEGER) STRICT`: một giá trị toàn app.
- Thời gian ISO UTC từ `Clock`. Không cột nào chứa token hay URL rõ, không lưu dấu vân (URL nội bộ đoán được → băm ngắn trong DB cho phép dò từ điển).
- Repository `SqliteAiSecretRepository` (port `AiSecretRepository`): `baseUrl()`, `saveBaseUrl(sealed, at, by)`, `keyOf(owner)`, `saveKey(record)`, `deleteKey(owner)` (trả có xoá hay không).

### D-5. Trạng thái và port đọc credential
- `SecretState` của mỗi giá trị = `not_set` | `set` | `needs_reentry` (có hàng nhưng không mở được: mất khoá chủ, khoá chủ khác, hỏng).
- Port đọc cho provider: `AiCredentialSource.resolve(owner)` (application của context; 067 chỉ `owner = "app"`), đồng bộ, đọc DB + mở mỗi lần gọi (không cache: thay key có hiệu lực ở lần gọi kế tiếp) → `{ ok: true, credential: { token, baseUrl, model, authHeader } }` hoặc `{ ok: false, reason }`, `reason` = `key_not_set` | `key_needs_reentry` | `base_url_not_set` | `base_url_needs_reentry` (ưu tiên lý do của key, rồi base URL). Không log. Bản rõ chỉ sống trong bộ nhớ của lần gọi. Ánh xạ sang `AiCredential` của AI core là việc của 069/071 (069 quyết định có chở `authHeader` không).

### D-6. API admin (`server/ai/ai-settings-api.ts`, tool `admin`)

| Method | Path | access | Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/admin/ai-settings` | read | – | 200 `AiSettingsView` |
| PUT | `/api/admin/ai-settings/base-url` | write | `{ baseUrl: string }` | 200 `AiSettingsView` · 400 `{ error: "invalid_base_url", reason }` |
| PUT | `/api/admin/ai-settings/app-key` | write | `{ token?: string, model: string, authHeader?: "bearer" \| "x-api-key" }` | 200 `AiSettingsView` · 400 `{ error: "invalid_token" }` / `{ error: "invalid_model" }` / `{ error: "token_required" }` |
| DELETE | `/api/admin/ai-settings/app-key` | write | – (vẫn gửi `content-type: application/json`, body `{}`) | 200 `AiSettingsView` (idempotent) |

```ts
type AiSettingsView = {
  baseUrl:
    | { state: "not_set" }
    | { state: "set"; masked: string; fingerprint: string; updatedAt: string }
    | { state: "needs_reentry"; updatedAt: string };
  appKey:
    | { state: "not_set" }
    | { state: "set" | "needs_reentry"; masked: string; model: string; authHeader: "bearer" | "x-api-key"; updatedAt: string };
};
```
- Body không phải JSON / sai kiểu / `authHeader` lạ / trường thừa → `400 { error: "invalid_input" }` (JSON lỗi bắt bằng `.catch`, không bao giờ tới `console.error`). Không response nào lặp lại giá trị đã gửi.
- `token` vắng khi key đang `not_set` hoặc `needs_reentry` → `token_required`; khi `set` → giữ token, đổi `model`/`authHeader`.
- Lỗi ghi khoá chủ (đĩa, quyền) → `500 { error: "secret_store_unavailable" }`, không ghi DB.
- Thứ tự kiểm khi lưu key: `invalid_input` (zod) → `invalid_token` → `invalid_model` → `token_required`.
- Mọi response do handler của 4 route trả có `Cache-Control: no-store`. Ngoại lệ: response do guard trả trước handler (401 chưa đăng nhập, 403 không phải admin, 415 sai content-type) không có header này; body của chúng không chứa bí mật.
- Không thêm chủ đề đẩy mới (068 thêm `admin.aiSettings` nếu màn cần).

### D-7. Log `[ai-secrets]` (hàm dựng ở `ai-secrets-line.ts`)
- Khởi động (nhánh thật): `[ai-secrets] STATE baseUrl=<not_set|set|needs_reentry> appKey=<…>`.
- `BASE_URL_SAVED by=<userId>`, `KEY_SAVED owner=app by=<userId> token=replaced|kept`, `KEY_DELETED owner=app by=<userId>` (chỉ khi có hàng), `MASTER_KEY_CREATED keyId=<8 hex>`, `MASTER_KEY_SET_ASIDE reason=invalid`, `NEEDS_REENTRY field=<token|base_url> owner=app reason=<master_key_missing|master_key_mismatch|unreadable>` (in khi phát hiện lúc khởi động), `FAIL reason=secret_store_unavailable code=<errno>`.
- Không bao giờ có token, đuôi che, base URL, host, dấu vân, model, đường dẫn file. Lỗi nhập 400 không in.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; `TOKEN` = `sk-test-0123456789abcdefWXYZ` (đuôi `WXYZ`); `URL` = `https://litellm.corp-test.local` (host `litellm.corp-test.local`). "Không chứa bí mật" = chuỗi không chứa `TOKEN`, phần giữa `0123456789abcdef`, `URL`, host `litellm.corp-test.local`.

```gherkin
Scenario: AC-1 Chưa cấu hình gì
  Given app vừa reset
  When admin GET /api/admin/ai-settings
  Then 200 { baseUrl: { state: "not_set" }, appKey: { state: "not_set" } }
  And response có Cache-Control: no-store

Scenario: AC-2 Lưu base URL hợp lệ, chỉ trả dạng che
  When admin PUT /api/admin/ai-settings/base-url { baseUrl: "  https://litellm.corp-test.local/  " }
  Then 200, baseUrl = { state: "set", masked: "https://li…al", fingerprint: <8 hex>, updatedAt: giờ của đồng hồ harness }
  And fingerprint bằng 8 hex đầu sha256("https://litellm.corp-test.local")
  And GET /api/admin/ai-settings trả cùng baseUrl, toàn bộ body không chứa bí mật

Scenario Outline: AC-3 Base URL không hợp lệ bị từ chối kèm lý do, không lặp lại giá trị
  When admin PUT base-url { baseUrl: "<input>" }
  Then 400 { error: "invalid_base_url", reason: "<reason>" } và body không chứa "<input>" (khi input không rỗng)
  And base URL đã lưu trước đó (nếu có) giữ nguyên
  Examples:
    | input                                         | reason          |
    | (chuỗi rỗng / chỉ khoảng trắng)                | empty           |
    | http://litellm.corp-test.local                | not_https       |
    | litellm.corp-test.local                       | not_absolute    |
    | /v1/messages                                  | not_absolute    |
    | https://u:p@litellm.corp-test.local           | has_credentials |
    | https://litellm.corp-test.local/?a=1          | has_query       |
    | https://litellm.corp-test.local/#x            | has_fragment    |
    | https://litellm.corp-test.local/v1            | v1_suffix       |
    | https:// + 2050 ký tự                          | too_long        |

Scenario: AC-4 Lưu key của app lần đầu với model tên tuỳ ý
  When admin PUT /api/admin/ai-settings/app-key { token: TOKEN, model: "corp/Fast-Alias@2" }
  Then 200, appKey = { state: "set", masked: "sk-…WXYZ", model: "corp/Fast-Alias@2", authHeader: "bearer", updatedAt }
  And response không có trường token, toàn bộ body không chứa bí mật

Scenario: AC-5 Token sai dạng bị từ chối, không lưu
  Given chưa có key
  When admin PUT app-key với token lần lượt: "short", "sk-abc def0123456789", "sk-abc\r\nX-Evil: 1", "sk-ｋｅｙ0123456789", 513 ký tự
  Then mỗi lần 400 { error: "invalid_token" }, body không chứa token đã gửi
  And GET vẫn appKey.state = "not_set"

Scenario: AC-6 Model sai dạng bị từ chối
  When admin PUT app-key { token: TOKEN, model: "<m>" } với m = "" | "   " | 201 ký tự | "a\u0000b"
  Then 400 { error: "invalid_model" }, không lưu

Scenario: AC-7 Thay key, đổi model và kiểu header
  Given key của app đã lưu (TOKEN, model "m1", bearer)
  When admin PUT app-key { model: "m2", authHeader: "x-api-key" } (không token)
  Then appKey = { state: "set", masked: "sk-…WXYZ", model: "m2", authHeader: "x-api-key" }
  When admin PUT app-key { token: "sk-other-0123456789abcdefQRST", model: "m2" }
  Then appKey.masked = "sk-…QRST", authHeader vẫn "x-api-key"
  And port đọc credential trả token mới ngay lần gọi kế tiếp

Scenario: AC-8 Cần token khi chưa có key dùng được
  Given chưa có key (hoặc key đang "cần nhập lại")
  When admin PUT app-key { model: "m1" }
  Then 400 { error: "token_required" }, không ghi

Scenario: AC-9 Xoá key
  Given key của app đã lưu
  When admin DELETE /api/admin/ai-settings/app-key
  Then 200, appKey = { state: "not_set" }; gọi lại lần nữa vẫn 200 not_set
  And base URL không đổi

Scenario: AC-10 Chỉ admin
  Given member "mem1" được cấp translator (mọi project)
  When mem1 gọi GET, PUT base-url, PUT app-key, DELETE app-key
  Then mỗi lần 403 { error: "forbidden" } và không có gì được ghi
  And không phiên (cookie bị xoá): 401
  And PUT không có content-type application/json (phiên admin): 415

Scenario: AC-11 Body hỏng không lộ, không 500
  When admin PUT app-key với body "{\"token\":\"sk-test-0123456789abcdefWXYZ\"" (JSON cụt), body "[]", và { token: TOKEN, model: "m", authHeader: "basic" }
  Then 400 { error: "invalid_input" }, body không chứa bí mật; không response 500

Scenario: AC-12 Mất khoá chủ → "cần nhập lại", app vẫn chạy
  Given base URL và key của app đã lưu
  When khoá chủ bị mất (harness: master key lost)
  Then GET 200: baseUrl = { state: "needs_reentry" }, appKey = { state: "needs_reentry", masked: "sk-…WXYZ", model, authHeader }
  And GET /api/status, /api/issues vẫn 200
  And port đọc credential trả { ok: false, reason: "key_needs_reentry" }
  When admin PUT app-key { token: TOKEN, model: "m1" }
  Then appKey.state = "set" (khoá chủ mới được tạo), baseUrl vẫn "needs_reentry"
  And credential trả { ok: false, reason: "base_url_needs_reentry" } tới khi admin PUT base-url lại

Scenario: AC-13 Khoá chủ hỏng hoặc khác
  Given key đã lưu bằng khoá chủ K1
  When file khoá chủ bị thay bằng nội dung sai định dạng (hoặc bằng một khoá hợp lệ K2)
  Then key và base URL ở "needs_reentry" (lý do master_key_missing/unreadable hoặc master_key_mismatch trong log)
  And lần lưu kế tiếp: file sai định dạng được dời sang ai-master.key.invalid-<giờ> (không xoá, không ghi đè), khoá mới được tạo; file K2 hợp lệ thì được dùng tiếp, không dời

Scenario: AC-14 Mã hoá khi lưu: DB và bản sao lưu không có bản rõ
  Given base URL và key của app đã lưu vào app.db trên đĩa (thư mục tạm)
  When đọc toàn bộ byte của app.db (sau checkpoint WAL) và của một bản VACUUM INTO
  Then không chứa TOKEN, phần giữa của token, URL, host (dạng UTF-8), cũng không chứa base64/base64url của chúng
  And cột sealed_token, sealed_url bắt đầu bằng "v1:"
  And khoá chủ chỉ nằm ở <dataDir>/secrets/ai-master.key (không ở app.db, không ở backups/)

Scenario: AC-15 Niêm phong gắn ngữ cảnh, chống sửa
  Given hai giá trị niêm phong: token (owner app) và base URL
  When hoán đổi chuỗi niêm phong giữa hai trường, hoặc đổi một ký tự trong ciphertext/tag/iv
  Then mở trả { ok: false } (không ném, không trả bản rõ sai), trạng thái "needs_reentry"

Scenario: AC-16 Port đọc credential cho provider
  Given base URL và key của app đã lưu
  When resolve("app")
  Then { ok: true, credential: { token: TOKEN, baseUrl: "https://litellm.corp-test.local", model, authHeader } }
  And chưa có key → key_not_set; có key, chưa có base URL → base_url_not_set

Scenario: AC-17 Không lộ qua log
  When chạy lần lượt: lưu base URL, lưu key, thay key, đổi model, xoá key, gửi token sai, gửi JSON cụt chứa token, mất khoá chủ rồi khởi động lại (dòng STATE)
  Then mọi dòng log (kể cả console.error) không chứa bí mật, đuôi che "WXYZ", model, dấu vân, đường dẫn khoá chủ
  And có đúng các dòng [ai-secrets] của D-7 với by=<userId> của admin

Scenario: AC-18 Không lộ qua các response khác
  Given base URL và key của app đã lưu
  When admin GET /api/status, /api/status/summary, /api/session, /api/health, /api/admin/members
  Then body không chứa bí mật, đuôi che, dấu vân

Scenario: AC-19 Dấu vân khớp litellm-check
  Given các URL mẫu (có/không "/" cuối, có path "/litellm", host chữ hoa, có cổng)
  Then baseUrlFingerprint(parseAiBaseUrl(u).url) = baseUrlHash(u) của litellm-check cho cùng u (cùng bảng vectơ thử ở hai test)

Scenario: AC-20 Bảng kiểm Windows (tay, máy công ty)
  Given bản có 067 đã deploy và chạy nền (Task Scheduler)
  When lưu key + base URL qua API (hoặc màn 068 nếu đã có), rồi deploy bản kế, rollback, khởi động lại máy
  Then %LOCALAPPDATA%\gh-issue-translator\secrets\ai-master.key tồn tại, icacls chỉ có user hiện tại, SYSTEM, Administrators
  And sau deploy/rollback/khởi động lại dòng [ai-secrets] STATE vẫn set/set
  And tìm TOKEN/host trong app.db, backups\*.db, logs\*.log bằng findstr không thấy
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (HTTP) | `e2e/specs/067-ai-secret-store.spec.ts` |
| AC-2 | e2e (HTTP) + unit (`maskAiBaseUrl`, chuẩn hoá) | e2e ở trên; `apps/app/src/contexts/ai-secrets/domain/ai-base-url.test.ts` |
| AC-3 | unit (đủ bảng) + e2e (`not_https`, `has_credentials`, `v1_suffix`, giữ giá trị cũ) | `ai-base-url.test.ts`; e2e ở trên |
| AC-4 | e2e (HTTP) + unit (`maskAiToken`) | e2e ở trên; `apps/app/src/contexts/ai-secrets/domain/ai-key.test.ts` |
| AC-5 | unit (đủ ca) + e2e (một ca có CR/LF) | `ai-key.test.ts`; e2e ở trên |
| AC-6 | unit + e2e (một ca) | `ai-key.test.ts`; e2e ở trên |
| AC-7 | e2e (phần API) + unit (phần port) | e2e ở trên; `apps/app/src/contexts/ai-secrets/application/ai-secrets.test.ts` |
| AC-8 | e2e (HTTP) + unit | e2e ở trên; `ai-secrets.test.ts` |
| AC-9 | e2e (HTTP) | e2e ở trên |
| AC-10 | e2e (HTTP) + bảng route | e2e ở trên; `apps/app/src/server/api-route.test.ts` |
| AC-11 | e2e (HTTP) | e2e ở trên |
| AC-12 | e2e (HTTP, harness mất khoá chủ) + unit (port) | e2e ở trên; `ai-secrets.test.ts` |
| AC-13 | integration (adapter file thật, thư mục tạm) | `apps/app/src/shared/infrastructure/secrets/file-master-key-store.test.ts` (087 dời xuống kernel; trước 087 ở `contexts/ai-secrets/infrastructure/`) |
| AC-14 | integration (SQLite file thật + cipher thật + file khoá thật) | `apps/app/src/contexts/ai-secrets/infrastructure/ai-secrets-at-rest.test.ts` |
| AC-15 | unit (cipher thật) | `apps/app/src/shared/infrastructure/secrets/aes-gcm-secret-cipher.test.ts` (087 dời xuống kernel; trước 087 ở `contexts/ai-secrets/infrastructure/`) |
| AC-16 | unit | `ai-secrets.test.ts` |
| AC-17 | unit (dòng log) + integration HTTP (log recorder + `console.error` bị chặn) | `apps/app/src/contexts/ai-secrets/application/ai-secrets.test.ts` (dòng log của use case, không có file `ai-secrets-line.test.ts` riêng); `apps/app/src/server/ai/ai-settings-api.test.ts` |
| AC-18 | e2e (HTTP) | e2e ở trên |
| AC-19 | unit (vectơ thử chung) | `apps/app/src/contexts/ai-secrets/infrastructure/base-url-fingerprint.test.ts` + bảng tương ứng trong `apps/app/src/cli/litellm-check/litellm-check-input.test.ts` |
| AC-20 | bảng kiểm tay | `docs/spikes/diagnose.md` (mục mới "Kiểm kho bí mật AI (067)") |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): Kho bí mật AI, Key AI đã lưu (`StoredAiKey`), Chủ key (`AiKeyOwner`), Key của app, Model của key (`parseAiKeyModel`), Base URL của app (`AiBaseUrl`, `parseAiBaseUrl`), Dấu vân base URL (`baseUrlFingerprint`), Khoá chủ (`MasterKeyStore`), Niêm phong (`SecretCipher`, `SealedSecret`), Trạng thái bí mật (`SecretState`, "cần nhập lại"), Dạng che (`maskAiToken`, `maskAiBaseUrl`), Credential đã giải (`AiCredentialSource`, `ResolvedAiCredential`), Cài đặt AI (API `/api/admin/ai-settings*`). Kiểu header xác thực: thêm tên code `AiAuthHeader` phía app.
- Aggregate / invariant / event: aggregate `StoredAiKey` (một hàng mỗi chủ key), giá trị đơn `AiBaseUrl` của app; invariant ở `docs/domain/bounded-contexts/ai-secrets.md` (mới). Không event.
- Port mới: `MasterKeyStore`, `SecretCipher`, `AiSecretRepository`, `AiCredentialSource` (cho 068/069/071/073). Không đổi `AiProvider`.
- Context map: thêm dòng "Kho bí mật AI" (đã sửa `docs/domain/context-map.md`).
- ADR cần viết: **ADR-0040** (Accepted): `docs/architecture/adr/0040-ai-secret-store-master-key.md`.

## UI (nếu có)
Không. Màn Cài đặt AI là 068 (dùng `AiSettingsView` của D-6).

## Ngoài phạm vi
- Màn Cài đặt AI, nút kiểm thử `/v1/models`, gợi ý model, câu giới hạn "admin máy chủ vẫn lấy được key" trên UI (068).
- Provider `anthropic-api`, nới `AiCredential`/`AiCallRequest` thêm `model`/kiểu header (069). Radio chọn provider, khoá cache gồm model (071). Trạng thái AI trên `/status`, `diagnose` (072).
- Key member, trạng thái key trên trang Tài khoản (073); pool (075+).
- Xoá base URL; xoay khoá chủ (rotate) và niêm phong lại; DPAPI (để sau, ADR-0040 "Để mở"); CLI nhập key (key chỉ nhập qua API, không argv).
- Chủ đề đẩy `admin.aiSettings` (068 nếu cần).
- HTTPS cho chính app (rủi ro HTTP trong LAN đã chấp nhận ở platform GATE 2).

## Câu hỏi mở
Mỗi câu kèm đề xuất mặc định của analyst (orchestrator có uỷ quyền tự quyết).
- [ ] 1. 067 có API admin (D-6) hay để 068 thêm? **Mặc định: 067 có API** (4 route); 068 thêm màn + nút kiểm thử + gợi ý model.
- [ ] 2. Khoá chủ ở đâu? **Mặc định: (a) file `<dataDir>\secrets\ai-master.key`** sau port `MasterKeyStore`; DPAPI bọc sau nếu cần (ADR-0040).
- [ ] 3. Base URL trả cho admin dạng che + dấu vân, hay đầy đủ? **Mặc định: dạng che** (`https://li…al`) + dấu vân 8 hex khớp `litellm-check`; admin nhập lại khi cần sửa.
- [ ] 4. Base URL kết thúc bằng `/v1`: từ chối (`v1_suffix`) hay tự cắt? **Mặc định: từ chối.**
- [ ] 5. Chỉ cho nhập key từ máy server (loopback)? **Mặc định: không chặn** (nhất quán với 073; rủi ro HTTP đã chấp nhận).
- [ ] 6. Khoá hành vi API bằng e2e qua HTTP (`e2e/specs/067-ai-secret-store.spec.ts` + harness mất/hỏng khoá chủ) hay chỉ Vitest? **Mặc định: e2e qua HTTP** cho AC-1…AC-12, AC-18; còn lại unit/integration.
- [ ] 7. Key của app thuộc **app** (mọi admin quản lý, chủ `app`) hay thuộc **tài khoản admin** đã nhập? **Mặc định: thuộc app** (radio 071 và job poll là cấp app; nhiều admin, 062). Key riêng của từng người (kể cả admin) là 073.
- [ ] 8. Nếu 067 vượt một ngày: tách 067a (kho + port + migration, không HTTP) / 067b (HTTP + harness + e2e)? **Mặc định: không tách**, chỉ tách khi implementer báo vượt.
- [ ] 9. Lưu đuôi 4 ký tự của token dạng rõ (`token_hint`) để vẫn hiện dạng che khi mất khoá chủ? **Mặc định: có** (chỉ khi token ≥ 16 ký tự).

## Kế hoạch implement
(Mỗi bước một commit `feat(ai-secrets): … (067)`, kiểm bằng test của bước đó; `pnpm typecheck` xanh sau mỗi bước.)
1. **Domain** `contexts/ai-secrets/domain/`: `ai-base-url.ts` (`parseAiBaseUrl`, `maskAiBaseUrl`), `ai-key.ts` (`parseAiToken`, `parseAiKeyModel`, `maskAiToken`, `AiAuthHeader`, `AiKeyOwner`, `StoredAiKey`), `secret-state.ts` (`SecretState`, quyết định thuần `credentialDecision(baseUrlState, keyState)` → lý do theo thứ tự D-5). Test AC-2, AC-3, AC-4, AC-5, AC-6 (phần thuần). Thêm `ai-secrets` vào `PLATFORM_CONTEXTS` của `architecture.test.ts`.
2. **Port + application**: `master-key-store.port.ts`, `secret-cipher.port.ts`, `ai-secret-repository.port.ts`, `ai-credential-source.port.ts`; use case `GetAiSettings`, `SaveAiBaseUrl`, `SaveAppAiKey`, `DeleteAppAiKey`, `ResolveAiCredential` (cài `AiCredentialSource`), `ReadAiSecretsState` (dòng STATE); `ai-secrets-line.ts`. Test với fake port: AC-7, AC-8, AC-12, AC-16 (phần port), AC-17 (dòng).
3. **Infrastructure**: `aes-gcm-secret-cipher.ts` (AC-15), `file-master-key-store.ts` (tạo lười `wx`, dời file hỏng, đọc mỗi lần; AC-13), `in-memory-master-key-store.ts` (fake: `lose()`, `corrupt()`), `base-url-fingerprint.ts` (AC-19, thêm cùng vectơ vào test của `litellm-check`), migration `0019-ai-secrets.sql` + `sqlite-ai-secret-repository.ts` (test `:memory:`), test at-rest AC-14 trên file DB tạm.
4. **Composition root + harness**: lắp nhánh thật (`FileMasterKeyStore(<dataDir>/secrets)`) và fake (`InMemoryMasterKeyStore`), in dòng STATE lúc khởi động nhánh thật; `apps/app/src/test-harness/ai-secrets.ts`: `POST /__test__/ai-secrets/master-key { state: "lost" | "corrupt" }` (sai → 400), `/reset` về khoá fake rỗng; `Harness.setAiMasterKey(state)` trong `e2e/support/harness.ts`; bảng trong `docs/architecture/testing-harness.md`.
5. **HTTP**: `server/ai/ai-settings-api.ts` (`registerAiSettingsApi(api, deps)`), một dòng trong `server/app.ts`; cập nhật bảng `api-route.test.ts` (4 route, tool `admin`); `ai-settings-api.test.ts` (AC-11, AC-17 phần HTTP: JSON cụt, `console.error` không nhận gì chứa bí mật, `Cache-Control`). Sau bước này e2e của e2e-writer phải xanh.
6. **Docs**: `docs/operations/README.md` (mục "Kho bí mật AI (067)": chỗ để khoá chủ, sao lưu riêng, mất khoá chủ → nhập lại, không gửi kèm `secrets\`, giới hạn "admin máy chủ vẫn lấy được key"; dòng `[ai-secrets]` trong bảng log), `docs/spikes/diagnose.md` (bảng kiểm AC-20), `apps/app/src/CLAUDE.md` (bản đồ thư mục: `contexts/ai-secrets/`, `server/ai/`), `docs/domain/bounded-contexts/ai-secrets.md` (ghi nhận khi implement), ADR-0040 mục "Ghi nhận khi triển khai".

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-10 | analyst: spec draft, 20 AC, 9 câu hỏi mở kèm mặc định; ADR-0040 nháp; thêm context "Kho bí mật AI" vào ubiquitous language, context map, `bounded-contexts/ai-secrets.md` |
| GATE 1 | 2026-12-10 | Orchestrator tự duyệt (campaign sdk-admin-verify, uỷ quyền toàn bộ): chọn mặc định cả 9 câu hỏi mở (4 route admin ở 067; khoá chủ file `<dataDir>\\secrets\\ai-master.key` sau port, DPAPI để sau; URL dạng che + dấu vân; từ chối `/v1`; không chặn nhập từ máy khác; e2e qua HTTP; key thuộc app; không tách 067a/b trừ khi vượt cỡ; lưu đuôi 4 ký tự khi key ≥ 16). Cần UI: không → bỏ bước 2 |
| 3 Khoá hành vi | 2026-12-10 | e2e-writer: `e2e/specs/067-ai-secret-store.spec.ts` 14 test (AC 1–12, 12-corrupt, 18), đỏ đúng lý do (404/thiếu no-store); harness client `setAiMasterKey(lost\|corrupt)` → server `POST /__test__/ai-secrets/master-key` (implementer làm), `/__test__/reset` phải xoá kho. GATE 3 tự duyệt (campaign), `pnpm e2e:lock` |
| 4 Implement | 2026-12-10 | implementer 2 lượt: bước 1–3 (3aaf2a6, 7fe037a, 14b133b), bước 4–6 (composition root/harness, API 9c696d3, docs). e2e 067 11/14: AC-5/6/8 đỏ do spec e2e thiếu fixture `harness` (không reset giữa test). Relock: orchestrator thêm `harness` vào 8 test (AC-1,5,6,7,8,9,11,18) để cô lập, không đổi hành vi → 14/14 xanh (tự duyệt theo uỷ quyền campaign) |
| 5 Verify | 2026-12-10 | Orchestrator: `pnpm verify` xanh (2954 unit, 296 e2e) |
| 6 Review | 2026-12-10 | reviewer APPROVE, không must-fix; 4 should-fix + nit → sửa ở lượt 3 (be3898e, 2bab949, 1e2631d, 6206c2a: bỏ fallback in-memory ở nhánh thật, test tích hợp wiring thật, SealOutcome không mang byte khoá, secrets 0700, docs, ADR-0040 Accepted); relock khoảng trắng 7805e91. Verify lại xanh (2955 unit, 296 e2e) |
| 7 PR | — | Gộp vào PR cuối campaign sdk-admin-verify (nêu rõ 2 lần relock e2e 067). Còn kiểm tay AC-20 trên Windows |
