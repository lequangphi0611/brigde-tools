# ADR-0043: Kho bí mật dùng chung ở kernel: niêm phong theo loại bí mật + chủ thể, một khoá chủ

- Trạng thái: Proposed
- Ngày: 2026-12-11
- Liên quan: story 087 (`docs/features/087-kernel-secret-cipher/spec.md`), **bổ sung** ADR-0040 (kho bí mật AI, khoá chủ, AES-256-GCM), ADR-0028 (≥ 2 người dùng → đưa xuống `shared/`; tool chỉ dùng năng lực nền tảng qua `shared/ports`), vision worklog-assistant GATE 2 mục (3) và 10.4 (`docs/product/tools/worklog-assistant/vision.md`)

## Bối cảnh
- 067 (ADR-0040) đặt niêm phong AES-256-GCM và khoá chủ trong context `ai-secrets`, ngữ cảnh gắn cứng AI (`field: token | base_url`, `owner: AiKeyOwner`, AAD `bt-ai:v1:<field>:<owner>`).
- worklog-assistant (089) cần lưu Jira PAT theo người với cùng cam kết (mã hoá khi lưu, khoá chủ ngoài `app.db`/`backups\`, mất khoá chủ → cần nhập lại). Tool không được import `contexts/` gốc (L3); user chốt ở GATE 2: **một** khoá chủ, `ai-secrets` và worklog cùng dùng.
- Dữ liệu đã niêm phong bởi 067 có thể đang nằm trên máy công ty (chưa kiểm chứng): đổi một byte AAD hoặc định dạng là mọi key AI thành "cần nhập lại" sau deploy, và rollback về bản cũ phải mở được giá trị niêm phong bởi bản mới.

## Các lựa chọn
**Chỗ đặt:** (a) kernel `shared/ports` + `shared/infrastructure/secrets/` · (b) context nền tảng mới `contexts/secrets/` (tool vẫn không import được `contexts/`, phải thêm port ở `shared/ports` rồi cũng nối ở composition root) · (c) để trong `ai-secrets`, worklog đi qua port do composition root cài bằng `ai-secrets` (kho AI phình thành kho chung, tên lệch nghĩa).

**Ngữ cảnh niêm phong:** (i) kernel nhận AAD chuỗi mờ do người gọi dựng · (ii) kernel nhận `{ kind: { namespace, field }, subject }`, tự dựng và kiểm AAD.

**Khoá chủ:** giữ file `ai-master.key` · đổi tên (vd `master.key`) kèm bước chuyển.

## Quyết định (đề xuất)
1. **(a) Kernel.** Port `SecretCipher`, `MasterKeyStore` (kèm `MasterKeyStoreError`) ở `shared/ports/`; adapter `AesGcmSecretCipher`, `FileMasterKeyStore`, `InMemoryMasterKeyStore`, `masterKeyIdOf` ở `shared/infrastructure/secrets/`. Kernel không chứa tên tool/context hay loại bí mật cụ thể. Không repository chung: mỗi context giữ bảng và cột niêm phong của mình.
2. **(ii) Ngữ cảnh tổng quát.** Loại bí mật `SecretKind = { namespace, field }` (`namespace` `^[a-z][a-z0-9-]{0,31}$`, `field` `^[a-z][a-z0-9_]{0,31}$`), chủ thể `subject` (1–128 ký tự 0x21–0x7E). AAD = `bt-<namespace>:v1:<field>:<subject>`. Ngữ cảnh sai dạng là lỗi lập trình (ném, không niêm phong). Hai ngữ cảnh khác nhau luôn cho AAD khác nhau (namespace/field không có `:`, subject đứng cuối).
3. **Tương thích 067 giữ nguyên byte.** AI dùng `namespace = "ai"`, `field = token | base_url`, `subject = AiKeyOwner` → AAD đúng `bt-ai:v1:<field>:<owner>`; chuỗi lưu vẫn `v1:<keyId>:<iv>:<ct>:<tag>`. Khoá bằng fixture sinh từ code 067 trước khi dời và kiểm niêm phong lại với IV cố định ra đúng chuỗi fixture (an toàn cả khi rollback).
4. **Một khoá chủ, giữ tên và vị trí** `<dataDir>/secrets/ai-master.key`, định dạng `bt-master-v1:<base64>`; mọi quy tắc của ADR-0040 mục 2 giữ nguyên. Composition root dựng một `MasterKeyStore` + một `SecretCipher` mỗi process, đưa cho mọi người dùng. Mất/hỏng/khác khoá chủ áp cho **mọi** loại bí mật.
5. **Kernel không log.** `SealOutcome.masterKey { keyId, created, setAside }` để người gọi ghi dòng với tiền tố của mình (`[ai-secrets]` không đổi).
6. **Không gian tên đang dùng** ghi ở `docs/domain/ubiquitous-language.md` (dòng "Ngữ cảnh niêm phong"); loại mới phải thêm vào đó trước khi implement.

| namespace | field | subject | Context | Story |
|---|---|---|---|---|
| `ai` | `token` | `app`, `user:<id>` | Kho bí mật AI | 067, 073 |
| `ai` | `base_url` | `app` | Kho bí mật AI | 067 |
| (dự kiến) `jira` | (dự kiến) `pat` | `user:<id>` | worklog-assistant `worklog` | 089 chốt |

## Hệ quả
- Tool dùng niêm phong qua `shared/ports` (đúng ADR-0028), không import `ai-secrets`; luật L1/L3 sẵn có giữ ranh giới, thêm luật kiểm port/adapter chỉ ở kernel.
- Tên file `ai-master.key` lệch nghĩa (nay là khoá chủ của mọi bí mật): ghi rõ ở README vận hành. Bản sao lưu riêng file khoá nay giữ cả PAT (từ 089).
- Mất khoá chủ làm **mọi** bí mật cần nhập lại cùng lúc (key AI của app, key cá nhân, PAT): chấp nhận (đã chốt ở vision).
- Không có kiểm tự động chống hai context dùng trùng (namespace, field): chấp nhận khi có 2 người dùng; thêm test khi có người dùng thứ ba.

## Để mở
- Đổi tên file khoá chủ (cần bước chuyển, xử lý rollback); xoay khoá chủ; DPAPI (giữ như ADR-0040).
- Dòng log `[secrets]` chung cho sự kiện khoá chủ nếu nhiều context cùng ghi gây khó đọc.
