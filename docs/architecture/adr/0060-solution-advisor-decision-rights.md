# ADR-0060: Solution advisor và quyền quyết định kỹ thuật

- Trạng thái: Accepted
- Ngày: 2026-12-22

## Bối cảnh
User muốn Claude tự điều khiển phần giải pháp kỹ thuật. Trước đây `analyst` vừa đề xuất vừa viết ADR nháp mà không có ý kiến thứ hai, còn `reviewer` chỉ xem code khi đã viết xong. Không ai so phương án ở mức toàn hệ (tích hợp, chi phí, vận hành).

## Các lựa chọn
1. Chỉ review kiến trúc ở PR: phát hiện muộn, và trùng phần kiểm luật phụ thuộc của `reviewer`.
2. Nhiều chuyên gia theo công nghệ (Claude, REST, SSE): nhiều lượt gọi, không ai chịu trách nhiệm chỗ các mảng giao nhau.
3. Một solution advisor nhìn toàn cảnh, đọc tài liệu theo mảng bài toán đụng tới.

## Quyết định
1. Chọn 3: agent `solution-advisor`, chỉ đọc, chỉ khuyên.
2. Orchestrator tự gọi theo điều kiện và tự quyết các lựa chọn kỹ thuật; nhóm rủi ro (bảo mật, mất dữ liệu, chi phí, phụ thuộc ngoài, dữ liệu công ty, đảo ADR, đổi hành vi) vẫn hỏi user. Danh sách đầy đủ và điều kiện gọi chỉ ghi ở `.claude/skills/advise/SKILL.md`.
3. Bổ sung ADR-0001: ADR thuộc nhóm orchestrator tự quyết được đặt Accepted mà không chờ user, nhưng phải báo user ở cổng gần nhất.
4. Các GATE hiện có giữ nguyên.

## Hệ quả
- Story có quyết định đáng kể tốn thêm một đến hai lượt opus; story theo khuôn có sẵn thì bỏ qua.
- Advisor cũng là Claude nên có thể cùng điểm mù với `analyst`; vì vậy nhóm rủi ro không uỷ quyền.
- Luật nào kiểm được bằng máy thì nên thành test (như `packages/ai-core/src/architecture.test.ts`) thay vì dựa vào advisor.
