# Campaign sdk-admin-verify
- Mục tiêu: admin bật radio SDK trên trang Cài đặt AI, bản dịch thật chạy qua Claude Agent SDK + LiteLLM công ty, đọc được trên web, chuyển về CLI được (M1 epic claude-sdk-migration).
- Quyền uỷ: toàn bộ — orchestrator tự duyệt mọi GATE của /feature (spec, design, e2e kể cả `pnpm e2e:lock`, review); quyết định đáng biết ghi xuống dưới.
- Khoảng chờ giữa story: 0 phút sau story S, 30 phút sau story M.
- Nhánh: claude/jolly-gates-8ges7d · PR: gộp một PR cuối chiến dịch.
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi đã khoá ngoài quyền uỷ; spike 064/065 fail (G3/G4); tới mục user làm tay.

**TẠM DỪNG 2026-12-10 (user):** user đang cân nhắc đổi provider sang `@anthropic-ai/sdk` (gọi API thuần). Nếu đổi → `/roadmap replan` sửa 064/065/069 trước khi resume; nếu giữ Agent SDK → `/feature resume 064`.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 066 tách `packages/ai-core` + provider `claude-cli` | /feature | ✅ | dd21acc |
| 2 | 064 lệnh chẩn đoán SDK ↔ LiteLLM (code + fake) | /feature | **tạm dừng** (implement dở, 5 commit WIP, test xanh) | |
| 3 | 065 spike khoá phiên / Task Scheduler / RAM-CPU (code) | /feature | chờ | |
| ⏸ | user chạy 064 + 065 trên máy công ty, báo kết quả | tay | chờ | |
| 4 | 067 kho key mã hoá + base URL https | /feature | chờ (cần kết quả 064) | |
| 5 | 068 trang Cài đặt AI | /feature | chờ | |
| 6 | 069 provider `agent-sdk` | /feature | chờ (cần kết quả 065) | |
| 7 | 070 lệnh parity trên bộ mẫu | /feature | chờ | |
| 8 | 071 radio SDK/CLI | /feature | chờ | |

## Hẹn kế
(không có — đang chạy 064)

## Cần user xác nhận cuối chiến dịch
- 066: ADR-0039 chuyển Accepted (orchestrator duyệt theo quyền uỷ); nit "038/platform.md:72 vẫn ghi runClaudeCli" để story 038.
- 064: SDK `@anthropic-ai/claude-agent-sdk@0.3.337` (gói native Windows ~381 MB) vào lockfile từ 064; base URL bắt buộc https.
- 072 để ngoài chiến dịch (user "như đề xuất"; orchestrator chọn để sau vì không cần cho mục tiêu verify).

- 066: tool dịch chat nếu dùng `core-translate` ngoài repo thì phải lấy kèm `ai-core` (T8 chỉ kiểm được bằng mặt API trong repo).

## Việc user phải làm tay
- Chạy spike 064 + 065 trên laptop công ty (terminal + `--scheduler`).
- 066 AC-17: `diagnose` + dịch thật một issue trên Windows sau deploy.
- Chạy 070 trên bộ issue mẫu thật; bảng kiểm Windows của từng story.
