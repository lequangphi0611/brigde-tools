---
name: roadmap
description: Workflow định hướng sản phẩm cho một ý tưởng, tool mới trong Bridge Tools, hoặc epic lớn: nghiên cứu business (discovery) → phương án → lộ trình nhiều mốc với story cỡ S/M dùng được ngay với /feature. Có cổng duyệt của user giữa các bước. Dùng khi user gõ /roadmap <ý tưởng | epic | URL issue>, /roadmap replan [tool], /roadmap resume <slug>, hoặc nhờ lên kế hoạch dài hạn / roadmap / chia epic.
---

# Workflow /roadmap

Bạn (session chính) là **orchestrator**. Phần suy nghĩ giao cho agent `strategist` (opus); bạn kiểm kết quả, dừng ở cổng cho user quyết, rồi ghi file và commit. `strategist` dừng ở mức story một dòng; AC và thiết kế domain của từng story là việc của `analyst` trong `/feature`.

| Bước | Chế độ strategist | Cổng |
|---|---|---|
| 1 Discovery | `discovery` | GATE 1: trả lời câu hỏi mở, chốt phạm vi |
| 2 Phương án | `options` | GATE 2: chọn hướng |
| 3 Lộ trình | `roadmap` | GATE 3: duyệt mốc + story |
| 4 Ghi nhận | orchestrator | GATE 4: xác nhận trước khi đụng roadmap đang có / push |

Mỗi bước, ghi một dòng vào "Nhật ký quyết định" của file đích (ngày — bước — quyết định) để `resume` được.

## Bước 0 — Tiếp nhận
1. Đầu vào:
   - ý tưởng / epic dạng text, hoặc URL GitHub issue (đọc bằng `gh api`);
   - `replan [tool]`: nhảy thẳng tới "Replan" bên dưới;
   - `resume <slug>`: đọc file đích + Nhật ký quyết định, nhảy tới bước dở.
2. Xác định **loại**: `tool` mới (đích `docs/product/tools/<slug>/`) hay `epic` trong tool đã có (đích `docs/product/epics/<slug>.md`). Không rõ → hỏi user một câu. `slug` = kebab-case tiếng Anh ngắn.
3. Mơ hồ tới mức không biết vấn đề là gì, cho ai → hỏi user 1–3 câu trước khi giao strategist.
4. Branch: đang ở `main` → `git checkout -b product/<slug>`. Môi trường chỉ định sẵn branch thì dùng branch đó.
5. Ý tưởng thực chất chỉ là một story cỡ S/M → nói với user và đề xuất `/feature` thay vì `/roadmap`.

## Bước 1 — Discovery
- Giao `strategist` chế độ `discovery`: ý tưởng, loại, slug, mọi tài liệu user đưa.
- **GATE 1:** trình bày ngắn: vấn đề + mục tiêu đo được, bảng phạm vi, giả định rủi ro cao, phản biện, câu hỏi mở. Hỏi user trả lời câu hỏi / sửa phạm vi / duyệt.
  - Có trả lời → gửi lại strategist (SendMessage nếu còn, không thì Agent mới kèm câu trả lời) → lặp GATE 1.
  - Strategist kết luận "không nên làm" hoặc "làm nhỏ hơn" → trình bày nguyên văn lập luận, để user quyết.
  - Duyệt → commit `docs(product): discovery <slug>`.

## Bước 2 — Phương án
- Giao `strategist` chế độ `options` kèm quyết định ở GATE 1.
- Các hướng khác nhau về giải pháp kỹ thuật, hoặc đụng điều kiện của skill `/advise` (`.claude/skills/advise/SKILL.md`) → gọi `solution-advisor` chế độ `solution` kèm bản `options`; khả thi, chi phí hay rủi ro thay đổi thì giao strategist cập nhật.
- **GATE 2:** bảng so sánh 2–3 hướng (giá trị sớm, rủi ro, chi phí, khó đảo ngược) + khuyến nghị, kèm ý kiến advisor nếu có. User chọn hoặc trộn. Chỉ có một hướng hợp lý thì strategist nói rõ và có thể gộp GATE 2 vào GATE 3.

## Bước 3 — Lộ trình
- Giao `strategist` chế độ `roadmap` kèm hướng đã chọn.
- Tự kiểm trước khi trình user:
  - không có story cỡ L chưa tách; mỗi story có phụ thuộc, context, cột UI;
  - mốc đầu xử lý giả định rủi ro cao (spike) trước tính năng phụ thuộc;
  - có "cổng dùng thật", "Xong khi" cho mỗi mốc, đường cắt;
  - số story không trùng số đã có trong `docs/features/` và các roadmap;
  - không có ngày bịa, không có AC.
  Sai → trả lại strategist.
- **GATE 3:** cho user xem đường găng, danh sách mốc (1 dòng/mốc), story (1 dòng/story), đường cắt, "ADR cần viết". Duyệt / sửa → lặp.

## Bước 4 — Ghi nhận
1. File đích → `Trạng thái: approved`.
2. Epic trong tool đã có: thêm các story vào `docs/product/roadmap.md` (mốc mới hoặc mốc phù hợp, mô tả 1 dòng + link file epic). Thay đổi với story/mốc **đã có** (đổi thứ tự, tách, cắt) → **GATE 4**: liệt kê từng thay đổi, user xác nhận rồi mới sửa.
3. Tool mới: thêm một dòng trỏ tới `docs/product/tools/<slug>/` (hướng dẫn tool, vision, roadmap) vào bảng tool trong `docs/product/README.md` (hỏi user nếu đổi phạm vi của vision).
4. Commit `docs(product): roadmap <slug>`. Push lên branch làm việc khi user đồng ý; không tạo PR trừ khi user yêu cầu.
5. Hỏi user có cần bản trang (artifact riêng tư) để chia sẻ với team/stakeholder không; có thì xuất từ file đã duyệt, không thêm nội dung mới. Không đưa thông tin nội bộ công ty lên trang mà user chưa xem.
6. Báo user story đầu tiên nên chạy: `/feature <số>`.

## Replan
- Dùng sau mỗi mốc, hoặc khi user thấy roadmap lệch thực tế.
- Trước khi giao: hỏi user kết quả các "cổng dùng thật" đã tới (ai dùng, xong việc không, vướng gì). Ghi vào mục "Kết quả dùng thật" của epic (`ngày — vai — kết quả — vướng`) và phản hồi vào `docs/product/users.md`. User chưa có thì ghi "chưa có", không suy ra là ổn.
- Giao `strategist` chế độ `replan` (đích: roadmap của tool, mặc định `docs/product/roadmap.md`).
- Trình user từng đề xuất (1 dòng + lý do + bằng chứng). User chọn đề xuất nào áp dụng → orchestrator sửa roadmap, ghi "(replan <ngày>)" cạnh dòng bị đổi, commit `docs(product): replan <tool>`.

## Nguyên tắc
- Mọi cổng là điểm dừng thật: kết thúc lượt và chờ user, không trả lời thay.
- Không để strategist hay chính bạn bịa số liệu, nhu cầu người dùng, hành vi API. Giả định phải gắn nhãn giả định.
- Không đưa dữ liệu công ty vào truy vấn web.
- Giữ chat ngắn: user cần quyết gì, không cần đọc lại toàn bộ output agent.
