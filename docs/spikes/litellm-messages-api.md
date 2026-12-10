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
| `models auth=bearer` / `auth=x-api-key` | G18 (Node tới được LiteLLM), G4 (có model Claude), header nào được chấp nhận ở route rẻ, `litellm=` phiên bản | `network=<kind>`: xem bảng hint. `status=401`: kiểu header đó bị từ chối |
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
| env | |
| models auth=bearer | |
| models auth=x-api-key | |
| call auth=bearer | |
| call auth=x-api-key | |
| structured mode=output_config | |
| structured mode=prompt | |
| cheap kind=fake_token | |
| cheap kind=bad_url | |
| hint (nếu có) | |
| RESULT | |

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
| `stop` | G4 fail (không có model Claude) hoặc `/v1/messages` không tồn tại | Điểm dừng epic (11.2): dừng, ghi Nhật ký epic |
| `fix_network` | Node không tới được LiteLLM | Đặt biến CA/proxy theo `hint`, chạy lại |
| `ask_litellm_ops` | Key admin bị từ chối theo cả hai kiểu header | Hỏi vận hành LiteLLM |
| `incomplete` | Thiếu model, hoặc một kết quả `unknown` | Chạy lại với `--model <id từ dòng models>` hoặc model khác |

Phán quyết chỉ là gợi ý. `authEnforced=no` chỉ là cảnh báo (báo bên vận hành), không đổi decision.

## Quyết định

Đi tiếp / dừng / hỏi vận hành LiteLLM / sửa mạng. Ngày, người: ______

## Hệ quả cho 067 / 068 / 069 / 072

- 067 (kho key): kiểu header xác thực (`bearer` hay `x-api-key`; nếu chỉ `x-api-key` thì provider đặt header tường minh và xoá `authorization`): ______
- 069 (provider): structured output (`output_config`) hay JSON qua prompt: ______
- 068 (Cài đặt AI): danh sách model `claude-*` trên LiteLLM: ______
- 072 (vận hành): biến CA/proxy cần đặt cho Task Scheduler: ______
