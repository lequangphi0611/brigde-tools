# Kiểm Messages API ↔ LiteLLM (`litellm-check`)

Spike M0 của epic claude-sdk-migration (story 064). Lệnh gọi LiteLLM (https) bằng virtual key qua đúng `@anthropic-ai/sdk` mà provider `anthropic-api` (069) sẽ dùng, và chỉ in mã + số đếm. Không in key, base URL, host, tên model ngoài mẫu `claude-*`, hay nội dung model. Output an toàn để **gõ lại** cho Claude.

## Chuẩn bị

1. Laptop công ty: `pnpm install` ở thư mục repo (cần Node >= 22).
2. Có sẵn: virtual key của admin, base URL LiteLLM (https, **không** kèm `/v1`), và (tuỳ chọn) tên model Claude. Không có model thì chạy chế độ chỉ liệt kê, đọc dòng `models`, rồi chạy lại với `--model <id>`.

## Chạy (PowerShell, ở thư mục repo)

Cách khuyên dùng: để lệnh tự hỏi, key được nhập **không hiện ký tự** và không vào lịch sử lệnh.

```powershell
pnpm -s litellm-check
pnpm -s litellm-check --model claude-sonnet-4-5 --timeout 90
```

Lời nhắc: base URL (hiện ký tự), virtual key (ẩn), model (bỏ trống = chỉ liệt kê). Chạy không tương tác: đặt `LITELLM_CHECK_BASE_URL`, `LITELLM_CHECK_TOKEN`, `LITELLM_CHECK_MODEL` (PSReadLine có thể lưu dòng `$env:...` vào lịch sử; xoá bằng `Clear-History` hoặc tránh). Không có cờ nhận key hay base URL qua dòng lệnh.

Gặp lỗi TLS/proxy (xem `hint`), đặt biến rồi chạy lại, ví dụ:

```powershell
$env:NODE_EXTRA_CA_CERTS = "C:\path\to\ca-cong-ty.pem"
$env:HTTPS_PROXY = "http://<proxy>:<port>"; $env:NODE_USE_ENV_PROXY = "1"
```

Exit: 0 chỉ khi `decision=continue`; 1 các phán quyết khác; 2 đầu vào sai; 130 huỷ khi đang hỏi.

## Đọc từng dòng

| Dòng | Trả lời | Nếu không OK |
|---|---|---|
| `env` | Node, phiên bản SDK, `hash` base URL (so khớp với cấu hình 067 sau này), `basePath`, biến TLS/proxy đang đặt, `systemCa`, `anthropicEnv` (chỉ tên biến) | `sdk=missing`: chạy `pnpm install` |
| `models auth=bearer` / `auth=x-api-key` | G18 (Node tới được LiteLLM), G4 (gateway có model dùng được), header nào được chấp nhận ở route rẻ, `litellm=` phiên bản | `network=<kind>`: xem bảng hint. `status=401`: kiểu header đó bị từ chối |
| `call auth=...` | G2' (header nào chạy), `/v1/messages` có tồn tại | `status=200 code=bad_output`: 200 nhưng body không phải Message (vd. trang SSO/proxy), coi như chưa có `/v1/messages` hợp lệ. 404/405 không `type`: LiteLLM không có `/v1/messages`. 404 có `type` hoặc 400: model sai, chạy lại với model khác |
| `structured mode=output_config` | G17: structured output của SDK có qua LiteLLM không | `FAIL status=400`: ghi `type`/`code` |
| `structured mode=prompt` | Dự phòng G17: ép JSON qua prompt | |
| `cheap kind=fake_token` | LiteLLM có kiểm key không (401 = có) | `WARN status=200`: LiteLLM không kiểm key, báo bên vận hành |
| `cheap kind=bad_url` | URL sai ra `network=` gì (dự kiến `dns`) | |
| `summary WARN` | Cảnh báo trước RESULT: `g17=fail` (cả hai cách ép JSON đều không đạt) và/hoặc `authEnforced=no` (LiteLLM không kiểm key) | Báo bên vận hành |
| `hint code=<kind>` | Gợi ý cấu hình (mỗi kind một lần) | |
| `RESULT` | Phán quyết | xem bảng cuối |

Mẫu output: xem spec `docs/features/064-sdk-litellm-spike/spec.md` mục D-5. Lưu ý: SDK 1.19.0 gửi `Authorization: Bearer` cho cả hai tuỳ chọn `apiKey`/`authToken`; kiểu `x-api-key` chỉ thử được bằng header tường minh, nên lệnh thử hai **kiểu header** (`bearer`, `x-api-key`).

## Bảng để điền (gõ lại output)

| Dòng | Kết quả gõ lại |
|---|---|
| env | node=v24.9.0 sdk=1.19.0 platform=win32 base=https basePath=none tlsEnv=none proxyEnv=none systemCa=no anthropicEnv=none |
| models auth=bearer | OK status=200 total=1 claude=0 other=1 litellm=unknown |
| models auth=x-api-key | OK status=200 total=1 claude=0 other=1 litellm=unknown |
| call auth=bearer | OK status=200 model=custom stop=end_turn in=37 out=3 blocks=1 |
| call auth=x-api-key | OK status=200 model=custom stop=end_turn in=37 out=15 blocks=1 |
| structured mode=output_config | OK auth=bearer json=strict schema=ok |
| structured mode=prompt | OK auth=bearer json=strict schema=ok |
| cheap kind=fake_token | OK status=401 (authEnforced=yes) |
| cheap kind=bad_url | OK network=dns cause=ENOTFOUND |
| hint (nếu có) | không có |
| RESULT | g18=pass g2=pass auth=bearer,x-api-key messages=pass g4=unknown g17=pass structured=output_config authEnforced=yes decision=incomplete (xem ghi chú G4 bên dưới) |

Cần kiểm chứng khi chạy thật: có `has_more` ở `/v1/models` không; tên header phiên bản (`x-litellm-version`); LiteLLM báo model không tồn tại bằng 400 hay 404 (chạy thêm `--model claude-khong-co` và ghi lại); `cause=` mà proxy (407, chặn CONNECT) tạo ra; Node trên máy có `--use-system-ca` / `NODE_USE_ENV_PROXY` không (`node --help`).

## Gợi ý theo `kind` lỗi mạng

| `kind` | Mã nguồn | Việc cần làm |
|---|---|---|
| `tls_untrusted` | `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `UNABLE_TO_GET_ISSUER_CERT(_LOCALLY)`, `DEPTH_ZERO_SELF_SIGNED_CERT` | `NODE_EXTRA_CA_CERTS=<file .pem CA công ty>`, hoặc kho chứng chỉ hệ thống (`--use-system-ca` qua `NODE_OPTIONS`, hoặc `NODE_USE_SYSTEM_CA=1`) |
| `tls_hostname` | `ERR_TLS_CERT_ALTNAME_INVALID` | Dùng đúng tên miền của chứng chỉ |
| `tls_expired` | `CERT_HAS_EXPIRED`, `CERT_NOT_YET_VALID` | Kiểm đồng hồ máy, báo bên vận hành |
| `dns` | `ENOTFOUND`, `EAI_AGAIN` | Kiểm tên host, VPN |
| `refused` | `ECONNREFUSED` | Kiểm cổng, VPN |
| `reset` | `ECONNRESET`, `UND_ERR_SOCKET` | Có thể proxy chặn |
| `timeout` | `ETIMEDOUT`, `UND_ERR_CONNECT_TIMEOUT`, hết giờ của SDK | `HTTPS_PROXY` + `NODE_USE_ENV_PROXY=1`, hoặc `NO_PROXY` |
| `network` | khác | In `cause=<mã>` để bổ sung bảng |

## Phán quyết và hành động

| `decision` | Nghĩa | Hành động |
|---|---|---|
| `continue` | G18, G2', `/v1/messages`, G4 đều pass (G17 pass/fallback/fail) | Đi tiếp epic. `g17=fail`: 069 xử lý JSON qua prompt + zod |
| `stop` | G4 fail (`/v1/models` trả `total=0` và không lần gọi nào OK) hoặc `/v1/messages` không tồn tại | Điểm dừng epic (11.2): dừng, ghi Nhật ký epic |
| `fix_network` | Node không tới được LiteLLM | Đặt biến CA/proxy theo `hint`, chạy lại |
| `ask_litellm_ops` | Key admin bị từ chối theo cả hai kiểu header | Hỏi vận hành LiteLLM |
| `incomplete` | Thiếu model, hoặc một kết quả `unknown` | Chạy lại với `--model <id từ dòng models>` hoặc model khác |

Phán quyết chỉ là gợi ý. `authEnforced=no` chỉ là cảnh báo (báo bên vận hành), không đổi decision.

**Kết quả chạy thật (laptop công ty, 2026-12-10, user):** ba lần chạy — có model hợp lệ (bảng trên), không chỉ định model (`decision=stop` vì `g4=fail`: `claude=0`), model sai (`call` 403 cả hai kiểu header, `decision=stop`).

- **G4 — phán quyết của lệnh bị âm tính giả:** virtual key chỉ thấy **một model, tên là alias không theo mẫu `claude-*`** (`total=1 claude=0 other=1`), nên lệnh không công nhận là model Claude. Lần gọi bằng chính alias đó chạy thật (`messages=pass`, `g17=pass`). Model sau alias là Claude hay không: chờ user xác nhận. Lỗi của `litellm-check`, đã sửa ở bugfix 082: G4 nay là "gateway có model dùng được" (pass khi một lần gọi OK hoặc `/v1/models` có `total>=1`), không dựa vào tên `claude-*`; 403 không còn bị tính là key sai (G2 fail chỉ khi 401). Chạy lại với model hợp lệ sẽ ra `g4=pass decision=continue`.
- **Model không được phép với key → 403** (không phải 400/404); `type=other`. Phân biệt với key sai: key sai → 401.
- `/v1/models` không có model thứ hai để biết `has_more`; header phiên bản LiteLLM không đọc được (`litellm=unknown`).

## Quyết định

**Đi tiếp** (với điều kiện user xác nhận model sau alias là Claude). 2026-12-10, user chạy; orchestrator ghi.

## Hệ quả cho 067 / 068 / 069 / 070 / 072

- 067 (kho key): kiểu header xác thực (`bearer` hay `x-api-key`; nếu chỉ `x-api-key` thì provider đặt header tường minh và xoá `authorization`): **cả hai đều chạy → dùng mặc định của SDK (Bearer), không cần header tường minh**
- 069 (provider): structured output (`output_config`) hay JSON qua prompt: **`output_config.format` chạy (json=strict, schema=ok) → dùng làm cách chính**; JSON qua prompt cũng chạy, giữ làm dự phòng. Map lỗi: 401 = key sai, **403 = model không được phép với key**. **Đã làm (069):** `AnthropicApiProvider` ở entry phụ `@app/ai-core/anthropic-api` (cùng client có rào), structured trước, mọi 400 ở lần structured (trừ dấu hiệu hết hạn mức) → lùi một lần sang JSON qua prompt; 401 → `key_rejected`, 403 → `access_denied`, 429/402/`billing_error`/`budget_exceeded` → `rate_limited`, không có HTTP response → `unreachable`. Chưa nối vào job dịch (071); mã thật khi hết budget và `max_tokens` hợp với model thật vẫn cần kiểm chứng (070/072)
- 070 (parity): **Đã làm (070):** lệnh `pnpm -s translate-parity <thư mục mẫu>` (hướng dẫn tool translator, mục "Lệnh riêng") chạy bộ mẫu qua cả `claude-cli` và `anthropic-api` với credential của Kho bí mật AI; báo cáo làm lộ ba điểm 069 để lại: mã + `diagnostic` khi hết budget (`code/detail/diagnostic` trong `report.json`), `stopMaxTokens` (thử lại với `--max-tokens`), số lần lùi JSON qua prompt (`fallbackCalls`, đếm bằng `fetch` đếm) và trung vị `ms` tách theo 1/2 request. Kết luận cần user chạy trên bộ mẫu thật (spec 070 mục "Cần kiểm chứng"), ghi kết quả vào Nhật ký epic
- 068 (Cài đặt AI): danh sách model `claude-*` trên LiteLLM: **key thấy 1 model dạng alias (không theo `claude-*`)** → ô model nhận tên tuỳ ý, gợi ý lấy **toàn bộ** id từ `/v1/models` (không lọc `claude-*` trong UI admin); nút kiểm thử phân biệt 401/403. **Đã làm (068):** `listLiteLlmModels` ở entry phụ `@app/ai-core/anthropic-api` (cùng client có rào của `probeLiteLlmModels`, trả mọi `data[].id` của một trang); `litellm-check` không đổi. Trang Cài đặt AI gọi qua port `AiGatewayModels` của kho bí mật AI; `has_more` vẫn chưa kiểm chứng (bảng kiểm 068 ở `docs/spikes/diagnose.md`)
- 072 (vận hành): biến CA/proxy cần đặt cho Task Scheduler: **ở terminal không cần gì** (`tlsEnv=none proxyEnv=none`, g18=pass); dưới Task Scheduler vẫn phải kiểm ở 072
