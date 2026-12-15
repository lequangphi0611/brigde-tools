# ADR-0040: Kho bí mật AI phía app: AES-256-GCM, khoá chủ là file trong `<dataDir>\secrets\`, base URL cũng niêm phong, API chỉ trả dạng che

- Trạng thái: Accepted
- Ngày: 2026-12-10
- Liên quan: story 067 (`docs/features/067-ai-secret-store/spec.md`), epic `docs/product/epics/claude-sdk-migration.md` (11.3, 11.10 mục 3, mục 5 "Dữ liệu"), platform 035 (`docs/product/epics/platform.md` dòng 14, 15, 300, 352), ADR-0027 (sao lưu `VACUUM INTO` vào `backups\`, rollback), ADR-0030 (tài khoản, `userId`), ADR-0039 (AI core không lưu trữ, `AiCredential` theo lần gọi), ADR-0008 (migration chỉ tiến). **Bổ sung bởi ADR-0043** (087): niêm phong + khoá chủ dời xuống kernel `shared/`, ngữ cảnh tổng quát theo loại bí mật + chủ thể, một khoá chủ cho mọi loại bí mật; AAD và định dạng của dữ liệu AI giữ nguyên byte, mọi quyết định riêng của AI trong ADR này giữ nguyên

## Bối cảnh
- Provider `anthropic-api` (069) cần virtual key LiteLLM, base URL https của LiteLLM và model của key cho từng lần gọi. AI core không lưu gì (ADR-0039); kho phải ở phía app.
- Cam kết đã chốt (platform 035, GATE 2/3): mã hoá khi lưu, khoá chủ **ngoài `app.db` và ngoài `backups\`**, chỉ hiện dạng che, không vào log/`/status`/thông báo lỗi, mất khoá chủ → "cần nhập lại" (không lỗi app, không khôi phục). Base URL là host nội bộ (epic mục 5); checklist epic 11.8 đòi base URL cũng không dạng rõ trong `app.db` và bản sao lưu.
- Máy chạy thật: Windows, user thường, app chạy nền bằng Task Scheduler `Interactive` (ADR-0026), `dataDir` = `%LOCALAPPDATA%\gh-issue-translator`. Deploy chạy `pnpm install --frozen-lockfile` (ADR-0027): gói native là rủi ro đã tránh trong epic.
- Giới hạn không tránh được: server phải giải mã key để gọi LiteLLM, nên ai kiểm soát máy chủ (admin, process cùng user Windows) về kỹ thuật vẫn lấy được key.

## Các lựa chọn
**Nơi giữ khoá chủ:**
- (a) File `<dataDir>\secrets\ai-master.key`: đơn giản, đồng bộ, không process con, chạy cả Linux dev, test bằng thư mục tạm; ngoài `app.db` và `backups\`; sống qua deploy/rollback/uninstall. Nhược: ai chép cả `dataDir` thì chép luôn khoá; chỉ có ACL thừa hưởng của `%LOCALAPPDATA%`.
- (b) File ngoài `dataDir` (thư mục anh em): chép `dataDir` không kéo theo khoá; thêm một đường dẫn phải tính, tài liệu, cô lập test; `APP_DATA_DIR` không có chỗ "anh em" rõ ràng.
- (c) File khoá chủ bọc DPAPI (CurrentUser): bản chép sang máy/user khác vô dụng. Node không có DPAPI → gói native hoặc spawn PowerShell `ProtectedData` lúc khởi động; IT reset mật khẩu/profile làm mất khoá; chỉ Windows; dưới Task Scheduler cần profile đã nạp (Cần kiểm chứng).
- (d) Windows Credential Manager: không có API Node, phải qua PowerShell/cmdkey.
- (e) Biến môi trường hoặc `config.json`: `config.json` nằm trong `dataDir` và người dùng sửa tay; biến môi trường lộ qua process con và `service.json`.

**Thuật toán:** AES-256-GCM (`node:crypto`, có xác thực) vs AES-CBC + HMAC (tự ghép, dễ sai) vs libsodium (dependency mới).

**Phạm vi niêm phong:** chỉ key vs key + base URL.

**Dạng trả về cho admin:** đầy đủ vs dạng che.

## Quyết định (đề xuất)
1. Context nền tảng mới **Kho bí mật AI** (`contexts/ai-secrets/` dưới `apps/app/src`), không thuộc Identity & Access hay AI core. Chủ key `AiKeyOwner` = `app` (067) | `user:<id>` (073, chỉ ID). Base URL là một giá trị của app (quyết định (i) của epic).
2. Khoá chủ **(a)**, sau port `MasterKeyStore`: 32 byte ngẫu nhiên, file có tiền tố phiên bản; tạo lười ở lần niêm phong đầu (mở độc quyền `wx`, fsync, rồi mới ghi DB); không bao giờ ghi đè; file sai định dạng được dời sang `ai-master.key.invalid-<giờ UTC>` ở lần lưu kế tiếp; đọc lại mỗi lần dùng (khôi phục file có hiệu lực không cần khởi động lại). `keyId` = 8 hex đầu sha256 của khoá.
3. **AES-256-GCM**, IV 12 byte ngẫu nhiên mỗi lần, AAD = `bt-ai:v1:<field>:<owner>`; chuỗi lưu `v1:<keyId>:<iv>:<ciphertext>:<tag>` (base64url). Mở thất bại trả lý do (`master_key_missing` | `master_key_mismatch` | `unreadable`), không ném; lỗi không bao giờ chứa bản rõ.
4. Niêm phong **cả token lẫn base URL**. Model lưu rõ (không bí mật, nhưng không in ra log). Đuôi 4 ký tự của token (dạng che, chỉ khi token ≥ 16 ký tự) lưu rõ để vẫn hiện được khi mất khoá chủ. Không lưu băm của base URL (URL nội bộ đoán được).
5. API admin chỉ trả **dạng che**: token `sk-…abcd`; base URL `https://li…al` + dấu vân 8 hex (= `env hash=` của `litellm-check`). Không route nào trả bản rõ. Bản rõ chỉ ra khỏi kho qua port `AiCredentialSource.resolve(owner)` cho composition root dựng provider, mỗi lần gọi đọc lại.
6. Trạng thái mỗi giá trị: `not_set` | `set` | `needs_reentry`. Mất/hỏng/khác khoá chủ → `needs_reentry`, app chạy bình thường; lưu lại thì tạo khoá chủ mới; giá trị cũ chưa nhập lại vẫn `needs_reentry`.
7. Log `[ai-secrets]` chỉ mã, owner, `by=<userId>`, `keyId`; không token, đuôi che, URL, host, dấu vân, model, đường dẫn.

## Hệ quả
- Bản sao lưu (`backups\app-*.db`) không mang khoá chủ: khôi phục trên cùng máy (cùng file khoá) mở được; khôi phục sang máy khác hoặc khi đã mất file khoá → "cần nhập lại". Rollback khôi phục DB cũ (ADR-0027) có thể đưa key về giá trị cũ hơn (vẫn mở được vì cùng khoá chủ); khôi phục bản trước migration `0019` thì mất bảng → nhập lại.
- Chép cả `dataDir` là chép cả khoá chủ: README vận hành phải dặn không gửi kèm `secrets\` khi chia sẻ `dataDir`/log, và cách sao lưu riêng file khoá.
- Không hứa quá: "không ai thấy" = không qua UI/API, DB, bản sao lưu, log. Admin máy chủ vẫn lấy được key; mã hoá khi lưu không bảo vệ lúc truyền qua HTTP trong LAN (rủi ro đã chấp nhận ở platform GATE 2).
- 073 dùng lại bảng `ai_key` với chủ `user:<id>`, cùng khoá chủ, cùng port; không kho thứ hai.
- Thêm DPAPI sau (c) là bọc file khoá chủ, `keyId` không đổi, không phải niêm phong lại dữ liệu.

## Để mở
- Xoay khoá chủ (rotate) và niêm phong lại.
- DPAPI hoặc khoá chủ ngoài `dataDir` nếu chính sách công ty yêu cầu.
- Kiểm chứng trên Windows: ACL của file tạo trong `%LOCALAPPDATA%` (icacls), đọc được dưới Task Scheduler, sống qua deploy/rollback (bảng kiểm AC-20 của 067).

## Ghi nhận khi triển khai (067)
- Đúng quyết định 1–7: file khoá chủ `<dataDir>/secrets/ai-master.key` (`bt-master-v1:<base64>`), AES-256-GCM với AAD `bt-ai:v1:<field>:<owner>`, niêm phong cả token lẫn base URL, API chỉ trả dạng che.
- Bổ sung: `base64url` của IV/ciphertext/tag được kiểm dạng chuẩn (mã hoá lại phải bằng chuỗi gốc) để đổi bit thừa ở ký tự cuối cũng bị coi là hỏng; tên file dời tránh ghi đè bằng hậu tố `-<n>`; khoá chủ được tạo bằng `wx` + fsync trước khi ghi DB.
- Chưa kiểm trên Windows thật: ACL của file khoá và việc sống qua deploy/rollback/khởi động lại (bảng kiểm AC-20 ở `docs/spikes/diagnose.md`).
- Thư mục `secrets/` tạo với mode 0700 (POSIX; trên Windows ACL thừa hưởng). Nhánh thật luôn cần `dataDir` (hoặc khoá chủ tiêm vào trong test) và luôn in `[ai-secrets] STATE` lúc dựng.
