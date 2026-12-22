---
name: advise
description: Hỏi agent solution-advisor (Solution Architect cố vấn) xem một bài toán nên giải bằng cách nào — so phương án, đánh đổi, khuyến nghị. Dùng khi user gõ /advise <vấn đề>, hỏi nên chọn giải pháp hay tích hợp nào cho Bridge Tools, và khi orchestrator của /feature, /bugfix, /roadmap, /campaign gặp điều kiện gọi advisor. Cũng là nơi ghi luật khi nào gọi và ai được quyết.
---

# /advise — cố vấn giải pháp

**Advisor khuyên, orchestrator (session chính) quyết, `reviewer` kiểm code.** Lý do: ADR-0060 (`docs/architecture/adr/0060-solution-advisor-decision-rights.md`).

## Khi nào orchestrator tự gọi
Không cần chờ user nhắc. Gọi khi việc đang làm có **ít nhất một** điều sau:
- hệ ngoài mới, hoặc cách dùng mới của GitHub, Jira, Claude/LiteLLM;
- gọi AI: thêm tính năng, đổi model, prompt lớn, caching, giới hạn, chi phí;
- port, bounded context, migration, dependency hoặc kênh realtime mới;
- tài khoản, phân quyền, bí mật, LAN;
- cơ chế dùng chung cho nhiều tool, hoặc phải bổ sung/đảo một ADR;
- có từ hai cách làm hợp lý mà khác nhau đáng kể về chi phí hoặc khó đảo ngược.

Không gọi cho việc cỡ S theo đúng khuôn có sẵn, đổi copy/CSS, sửa docs. Bỏ qua thì ghi một dòng `advisor: bỏ qua — <lý do>` vào Workflow log (nếu có spec).

| Workflow | Thời điểm | Chế độ |
|---|---|---|
| `/roadmap` | sau `options`, trước GATE 2 | `solution` |
| `/feature` | sau analyst, trước GATE 1 | `solution` |
| `/feature`, `/bugfix` | bước review, song song `reviewer` | `review` |
| `/bugfix` | trước GATE A | `solution` |
| `/campaign` | trước khi kết thúc | `audit` |

## Cách gọi
1. Giao agent `solution-advisor`: chế độ, bài toán, ràng buộc user đã nêu, đường dẫn spec/ADR nháp hoặc base branch. Không mớm sẵn đáp án mình thích.
2. Mỗi thời điểm một lượt; hỏi lại tối đa một lần khi thiếu thông tin để quyết (SendMessage nếu còn, không thì Agent mới).
3. Tự kiểm bằng chứng của những điểm làm thay đổi quyết định; không chép lại nguyên lời advisor.

## Ai quyết
**Orchestrator tự quyết** rồi báo user: cấu trúc code, port/adapter, refactor, cách gọi API trong `packages/ai-core`, chọn giữa các phương án kỹ thuật không đổi hành vi người dùng. ADR thuộc nhóm này được tự đặt `Accepted`.

**Phải hỏi user** (dừng, kèm khuyến nghị):
- bảo mật, phân quyền, bí mật, mở mạng;
- migration làm mất hoặc không khôi phục được dữ liệu;
- tăng chi phí đáng kể, gồm đổi sang model đắt hơn;
- dependency hoặc dịch vụ ngoài mới;
- đưa dữ liệu công ty ra nơi mới;
- đảo một ADR đã Accepted;
- đổi hành vi người dùng hoặc e2e đã khoá, đổi phạm vi sản phẩm.

Không rõ thuộc nhóm nào thì hỏi user. Các GATE của workflow vẫn giữ nguyên. Lời khuyên của advisor không phải là user đồng ý.

## Ghi lại
- Có spec → một dòng vào Workflow log: `advisor (<chế độ>): khuyên <X>; quyết <Y> — <lý do nếu khác>`.
- Quyết định khó đảo ngược → ADR, gồm cả phương án đã loại.
- Góp ý `review`/`audit`: `chặn` → xử lý như `must-fix`, thuộc nhóm phải hỏi thì hỏi user trước khi push; `story sau` → đề xuất cho user, không gộp vào diff; `gợi ý` → liệt kê cùng `nit`.

## Khi user gõ `/advise <vấn đề>`
1. Vấn đề mơ hồ tới mức không so được phương án → hỏi user 1–3 câu trước.
2. Gọi advisor chế độ `solution`.
3. Trả lời user: khuyến nghị, bảng phương án ngắn, ý kiến của chính bạn nếu khác, điều cần user quyết.
4. Đề xuất bước tiếp (`/feature`, `/bugfix`, `/roadmap`, hoặc không làm). Chưa sửa code trong lệnh này.
