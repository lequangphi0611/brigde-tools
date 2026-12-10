# 082 — litellm-check báo dừng nhầm khi model là alias (bugfix)

- Trạng thái: done
- Tool: platform (CLI chẩn đoán AI)
- Context: AI core / CLI `litellm-check`
- Cần UI: không
- Loại: bugfix

## Lỗi
Chạy thật 2026-12-10 trên laptop công ty (`docs/spikes/litellm-messages-api.md`): virtual key chỉ thấy một model, tên là alias không theo mẫu `claude-*`.
- Có `--model <alias>`: `call`, `structured` đều OK nhưng `RESULT g4=unknown decision=incomplete`.
- Không có `--model`: `RESULT g4=fail decision=stop` (dừng epic nhầm).
- `--model` sai: `call` trả 403 cả hai kiểu header, token giả trả 401 → `g2=fail decision=stop` (vì g4=fail) / lẽ ra `ask_litellm_ops` cũng sai: key hợp lệ, chỉ model không được phép.

## Nguyên nhân
`apps/app/src/cli/litellm-check/litellm-check-verdict.ts` (`decideLiteLlmCheck`):
- G4 chỉ đạt khi tên model khớp `claude-*` (`claudeCount >= 1` hoặc model trả về khác `custom`); `claudeCount === 0` và chưa có call OK → `fail`. User chốt (2026-12-10, Nhật ký epic): model theo key **có thể là `claude-*` hoặc không**, nên tên không phải tiêu chí.
- G2 coi 403 như 401 (`isAuthReject`), trong khi LiteLLM trả 403 cho model không được phép với key (key sai → 401).

## Acceptance criteria
- AC-1: Given call bằng model admin nhập trả 200 (tên alias, `claudeCount=0`) When phán quyết Then `g4=pass`; nếu các mục khác pass thì `decision=continue`.
- AC-2: Given không nhập model và `/v1/models` OK với `total>=1` (dù `claude=0`) When phán quyết Then `g4=pass`, `decision=incomplete` (không `stop`).
- AC-3: Given mọi `/v1/models` OK đều `total=0` và không có call OK When phán quyết Then `g4=fail`, `decision=stop` (chặn hồi quy điểm dừng epic).
- AC-4: Given call 403 cả hai kiểu header và token giả 401 When phán quyết Then `g2=unknown` (key hợp lệ, model không được phép), `decision=incomplete`, không `ask_litellm_ops`.
- AC-5: Given call 401 cả hai kiểu và token giả 401 When phán quyết Then vẫn `g2=fail`, `decision=ask_litellm_ops` (chặn hồi quy).

| AC | Test |
|---|---|
| AC-1…AC-5 | `apps/app/src/cli/litellm-check/litellm-check-verdict.test.ts` |

## Tác động domain
Không. Ngữ nghĩa G4 đổi từ "có model Claude" thành "gateway có model dùng được" — ghi ở file spike và spec 064 (Workflow log).

## Ngoài phạm vi
- Dòng `models` vẫn chỉ in tên `claude-*` (bảo mật output không đổi).
- Phân loại 403 trong provider (069) và nút kiểm thử (068): làm ở story đó.

## Kế hoạch implement
1. Sửa/ thêm unit test AC-1…AC-5 (đỏ).
2. Sửa `decideLiteLlmCheck`: G4 theo call OK / `total`; G2 fail chỉ khi 401.
3. Cập nhật bảng phán quyết trong `docs/spikes/litellm-messages-api.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0–1 Chẩn đoán + spec | 2026-12-10 | Orchestrator; GATE A tự duyệt (campaign sdk-admin-verify, quyền uỷ toàn bộ) |
| 2 Test tái hiện | 2026-12-10 | Unit: AC-1, AC-2, AC-4 đỏ đúng lý do; AC-3, AC-5 xanh (chặn hồi quy). GATE B tự duyệt (campaign) |
| 3 Sửa | 2026-12-10 | Orchestrator sửa `decideLiteLlmCheck` (G2 chỉ 401; G4 theo call OK / `total`); 91/91 test litellm-check xanh |
| 4 Verify + review | 2026-12-10 | `pnpm verify` xanh. Bỏ review: diff ~6 dòng logic thuần của CLI chẩn đoán, không đụng bảo mật/Claude CLI/SQLite/hàng đợi/toast; output vẫn chỉ in mã + số đếm |
| 5 PR | — | Gộp vào PR cuối campaign sdk-admin-verify |
