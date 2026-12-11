# Campaign sdk-admin-verify
- Mục tiêu: admin bật radio "API (LiteLLM)" trên trang Cài đặt AI, bản dịch thật chạy qua `@anthropic-ai/sdk` + LiteLLM công ty, đọc được trên web, chuyển về "Claude CLI" được (M1 epic claude-sdk-migration).
- Quyền uỷ: toàn bộ — orchestrator tự duyệt mọi GATE của /feature (spec, design, e2e kể cả `pnpm e2e:lock`, review); quyết định đáng biết ghi xuống dưới.
- Khoảng chờ giữa story: 0 phút sau story S, 30 phút sau story M.
- Nhánh: claude/jolly-gates-8ges7d · PR: #36 (nháp, mở sớm 2026-12-11 theo user để CI chạy e2e; gộp cuối chiến dịch).
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi đã khoá ngoài quyền uỷ; 064' fail (G4 / không có `/v1/messages`); tới mục user làm tay.

## Thứ tự (replan 2026-12-10: đổi sang `@anthropic-ai/sdk`, bỏ 065, thêm 072)
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 066 tách `packages/ai-core` + provider `claude-cli` | /feature | ✅ | dd21acc |
| 2 | 064' lệnh `litellm-check` (Messages API ↔ LiteLLM; spec viết lại) | /feature | ✅ | f0f250a |
| ⏸ | user chạy `litellm-check` trên máy công ty, báo kết quả | tay | ✅ (7823e1c) | |
| 2b | bugfix `litellm-check`: G4 đạt khi gọi thành công bằng model admin nhập (alias) | /bugfix 082 | ✅ | c6db7aa |
| 3 | 067 kho key mã hoá + base URL https + model theo key | /feature | ✅ | 6206c2a |
| 4 | 068 trang Cài đặt AI | /feature | ✅ | b3e2635 |
| 5 | 069' provider `anthropic-api` | /feature | ✅ | 9e1a675 |
| 6 | 070 lệnh parity trên bộ mẫu | /feature | ✅ | 0dda176 |
| 7 | 071 radio "API (LiteLLM)" / "Claude CLI" | /feature | ✅ | 8136cdf |
| 8 | 072 `diagnose --scheduler` kiểm HTTPS/TLS/proxy tới LiteLLM | /feature | ✅ | 293945d |
| 9 | bugfix CSS 063 AC-4 (hàng bảng thành viên ≤ 64px; user đồng ý thêm 2026-12-11) → 083 | /bugfix | ✅ | 526f603 |

## Hẹn kế
Nghỉ 30 phút sau 072 (M) từ 2026-12-11 13:05Z, rồi làm mục 9 (bugfix CSS 063). Thread tự chờ bằng sleep trong shell (main chat không gửi được tin vào thread). Từ 2026-12-11 09:56Z user cho phép: lúc nghỉ 30 phút giữa story, main chat tự hẹn giờ nhắn thread "làm tiếp", không cần hỏi user.

## Cần user xác nhận cuối chiến dịch
- 066: tool dịch chat nếu dùng `core-translate` ngoài repo thì phải lấy kèm `ai-core`.
- 066: ADR-0039 chuyển Accepted (orchestrator duyệt theo quyền uỷ); nit "038/platform.md:72 vẫn ghi runClaudeCli" để story 038.
- 064: HTTP 200 không phải Message → `bad_output` (sửa theo review, lỗ hổng của spec); dòng `summary WARN` đặt trước RESULT.
- Thêm bugfix 2b (G4 âm tính giả với alias); model có thể không phải Claude → 069 tự lùi JSON qua prompt khi `output_config` bị từ chối.
- Replan (user uỷ): áp dụng R1–R7; tên lệnh `litellm-check`; G17 fail → JSON qua prompt + zod; trần đồng thời mặc định thấp; provider ở entry phụ + peer optional.
- 067: chọn mặc định cả 9 câu hỏi mở (khoá chủ file `<dataDir>\secrets\ai-master.key`, DPAPI để sau; 4 route admin; URL dạng che + dấu vân; từ chối `/v1`; key thuộc app). ADR-0040 Accepted.
- 067: e2e relock 2 lần ngoài commit lock (thêm fixture `harness` để cô lập test; sửa khoảng trắng), không đổi assertion.
- 068: chọn mặc định 12 câu hỏi mở; nới luật: `contexts/ai-secrets/infrastructure/` được import entry phụ `@app/ai-core/anthropic-api` (hàm mới `listLiteLlmModels`); không gọi `/v1/messages`, model không có trong danh sách chỉ là cảnh báo.
- 068: không chụp được màn thật (phiên cloud không có trình duyệt Playwright), e2e 20/20 xanh trên CI thay. 4 nit review để lại. CI đỏ sẵn ở 063 AC-4 (hàng bảng thành viên 71px > 64, đỏ cả trên `main`): user đồng ý thêm bugfix CSS vào cuối chiến dịch (mục 9).

- 069: tự duyệt 11 câu hỏi mở theo mặc định (model trong `AiCredential`, lùi JSON qua prompt khi mọi 400 trừ hết hạn mức, `maxRetries` 0, `max_tokens` 16 384, timeout 300 s, 4 lý do lỗi mới `key_rejected`/`access_denied`/`rate_limited`/`unreachable`, ADR-0041 Accepted). Cần kiểm chứng trên LiteLLM thật ở 070/072: mã trả về khi hết budget, `max_tokens` 16 384 với model thật. Review APPROVE, đã sửa 1 should-fix + 4 nit.

- 070: tự duyệt 12 câu hỏi mở theo mặc định (lệnh `translate-parity`, lớp `AiTranslator` dùng lại ở 071; credential chỉ từ kho key, không cờ/biến môi trường; báo cáo ở `<dataDir>/parity/<UTC>/`; chữ Nhật sót chỉ đếm; tối đa 100 mẫu; exit 0 khi chạy hết; không phán T1–T3; mở `app.db` chỉ đọc). Roadmap 070 sửa theo epic: cỡ M, phụ thuộc 069 + 067. Thêm một dòng điều hướng `translate-parity` trong `CLAUDE.md`. Review APPROVE, đã sửa 1 should-fix + 3 nit; Ctrl+C trên process thật chưa có test.

- 071: tự duyệt 12 câu hỏi mở theo mặc định (setting `ai.provider` ở Kho bí mật AI; engine chọn theo từng lần chạy job kể cả thử lại; credential mất → job chờ `not_configured`, không tự về CLI; chặn xoá key khi đang dùng API; khoá cache API `anthropic-api:<model>`, CLI giữ nguyên, không migration; không dịch lại khi đổi provider; chọn radio là gửi ngay). GATE 2: canvas https://claude.ai/artifact/RJrXwjpZgFDgkNCWizVGXR, nhận 6 quyết định design. GATE 3: e2e 12 test khoá, CI đỏ trước rồi xanh 12/12. ADR-0042 Accepted. Không chụp được màn thật (không có trình duyệt). Review APPROVE, sửa 4 nit. Để lại cho 072: khối "Lần gọi gần nhất" (009) ghi cả lần chạy API mà chưa ghi provider.

- 072: tự duyệt 15 câu hỏi mở theo mặc định (cắt phần wizard 013b; `/status` chỉ kiểm provider đang chọn; gọi thử bằng `GET /v1/models`, không tốn token; phần AI của `diagnose` qua lệnh mới `pnpm -s ai-check`, thiếu `pnpm install` thì SKIP; `--scheduler --skip-claude` chỉ kiểm LiteLLM trong task; biến CA/proxy đặt mức user bằng `setx`) và 9 quyết định design (canvas https://claude.ai/artifact/BYa6T3EVppAEctksyyn3sv). Luật phụ thuộc mang nhãn L15. `ai-check` mở `app.db` chỉ đọc có thể để lại `-wal`/`-shm` (vô hại). Mục 071 để lại ("Lần gọi model cuối" ghi provider) đã làm ở 072 AC-8. Cần kiểm chứng: `cause` thật khi proxy chặn, `GET /v1/models` vẫn 200 khi model bị cấm, mở `app.db` chỉ đọc lúc service đang ghi.

## Việc user phải làm tay
- 066 AC-17: `diagnose` + dịch thật một issue trên Windows sau deploy.
- Chạy `litellm-check` trên laptop công ty (064').
- Chạy 070 trên bộ issue mẫu thật; `diagnose --scheduler --skip-claude` và bảng S1–S8 trong `docs/spikes/diagnose.md` (072); bảng kiểm Windows của từng story.
- 068 AC-20: bảng kiểm A1–A7 trong `docs/spikes/diagnose.md` với LiteLLM thật.
- 067 AC-20: icacls file `ai-master.key`; file sống qua deploy/rollback/khởi động lại; `findstr` không thấy key/URL trong `app.db`, log. Không gửi kèm thư mục `secrets\` khi nhờ hỗ trợ.
