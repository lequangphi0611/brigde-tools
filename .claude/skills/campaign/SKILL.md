---
name: campaign
description: Chạy một chiến dịch nhiều story liên tiếp theo một mục tiêu của user — orchestrator đề xuất thứ tự, khoảng chờ giữa các story, mức uỷ quyền, rồi chờ user xác nhận; sau đó tự chạy /feature, /bugfix hoặc /roadmap replan cho từng story, giữ trạng thái ở file để sống qua compact và phiên mới, hẹn giờ story kế để giãn mức dùng, hoặc dừng sau mỗi story để user clear context rồi tự gọi story kế. Dùng khi user gõ /campaign <mục tiêu>, /campaign next, /campaign resume <slug>, /campaign status, nhờ chạy liền nhiều story tự động, hoặc nói kiểu "tiếp tục feature tiếp theo trong chiến dịch", "làm story kế của campaign".
---

# Workflow /campaign

Bạn (session chính) là **orchestrator** của cả chiến dịch. Mỗi story vẫn chạy đúng skill của nó (`/feature`, `/bugfix`, `/roadmap replan`); skill này chỉ lo **thứ tự, nhịp chạy, quyền uỷ và trạng thái**.

## Lệnh
- `/campaign <mục tiêu>`: lập kế hoạch → GATE → chạy.
- `/campaign resume <slug>`: đọc file trạng thái, chạy tiếp mục kế. Tin hẹn giờ **chỉ** chứa dòng này.
- `/campaign next [slug]`, hoặc câu thường như "tiếp tục feature tiếp theo trong chiến dịch": như `resume`, tự tìm chiến dịch khi không có slug (Bước 3). Thường là tin **đầu tiên sau khi user clear context**: mọi thứ cần biết phải lấy từ file, không từ hội thoại.
- `/campaign status`: in tiến độ từ file trạng thái, không chạy gì.

## File trạng thái
- Đường dẫn: `.claude/campaigns/<slug>.md`, **commit + push** sau mỗi lần sửa (scratchpad mất khi container bị thu hồi).
- **Nguồn sự thật duy nhất** của chiến dịch. Sau compact hay phiên mới, đọc file này trước khi làm gì; không dựa vào trí nhớ hội thoại.
- **Giữ gọn**, chỉ mức story. Không chép AC, output test, chi tiết implement (những thứ đó nằm ở Workflow log của spec). Dưới ~60 dòng.
- Mẫu:

```markdown
# Campaign <slug>
- Mục tiêu: <1–2 câu>
- Quyền uỷ: <toàn bộ | spec+review | không> — <ghi chú phạm vi, vd. được tự chạy pnpm e2e:lock>
- Nhịp: <tự động, chờ N phút (0 = chạy liền) | user gọi>
- Nhánh: <branch> · PR: <không | cuối chiến dịch hỏi gộp/tách>
- Điều kiện dừng: <vd. verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; tới mục user làm tay>

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 061 | /feature | ✅ | c05d22b |
| 2 | 033 | /feature | đang làm | |
| 3 | 032 | /feature | chờ (cần user: bảng kiểm Windows …) | |

## Hẹn kế
<giờ (UTC + giờ user)> · <id hẹn> · `/campaign resume <slug>` (nhịp user gọi: "Không hẹn, chờ user gọi")

## Cần user xác nhận cuối chiến dịch
- <story>: <quyết định orchestrator tự lấy theo quyền uỷ, 1 dòng>

## Việc user phải làm tay
- <vd. bảng kiểm Windows 033 AC-25>
```

## Bước 0 — Tiếp nhận mục tiêu
1. Đọc `docs/product/roadmap.md`, epic/roadmap tool liên quan, spec các story liên quan, phụ thuộc.
2. Mục tiêu mơ hồ (không biết khi nào là xong) → hỏi user 1–3 câu trước.
3. Đã có file trạng thái cùng mục tiêu → đề xuất `resume` thay vì tạo mới.

## Bước 1 — Kế hoạch (GATE: user xác nhận)
Trình bày ngắn:
- **Thứ tự**: danh sách mục (story / bugfix / replan), 1 dòng mỗi mục + lý do thứ tự (phụ thuộc, rủi ro trước). Story chưa có trong roadmap hay cần tách → đề xuất `/roadmap` trước.
- **Mục cần user** (làm tay, máy thật, quyết định sản phẩm) và chỗ chiến dịch phải dừng chờ.
- **Nhịp** giữa story, user chốt:
  - *tự động*: chờ N phút rồi tự chạy mục kế (giãn mức dùng, tránh gián đoạn vì hết usage); đề xuất số phút theo cỡ story;
  - *user gọi*: xong **một** mục thì dừng để user clear context rồi gọi mục kế. Đề xuất khi story lớn hoặc user muốn kiểm từng story.
- **Quyền uỷ**: luôn **hỏi mỗi chiến dịch**. Mặc định đề xuất: *toàn bộ* (orchestrator tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock`) **sau khi** câu hỏi mở của bước này đã được user trả lời. Lựa chọn khác: chỉ duyệt spec + review (dừng ở GATE e2e/design); không uỷ (mọi GATE dừng như skill gốc).
- **Điều kiện dừng**, nhánh, PR.
- **Câu hỏi mở** — hỏi, không tự đoán.

User xác nhận → tạo file trạng thái, commit `chore(campaign): start <slug>`, push, chạy mục 1 ngay (user chỉ nhờ tạo, chưa chạy → dừng ở đây).

## Bước 2 — Vòng chạy mỗi mục
1. Đánh dấu mục là "đang làm" trong file trạng thái (commit cùng commit đầu của mục, không cần commit riêng).
2. Chạy skill của mục. Ở mỗi GATE của skill con:
   - trong quyền uỷ → tự quyết, ghi vào Workflow log của spec như skill con yêu cầu; quyết định nào user cần biết (relock e2e, lệch spec, rủi ro chấp nhận, tách/thêm story) → thêm **1 dòng** vào "Cần user xác nhận cuối chiến dịch";
   - nhóm "Phải hỏi user" trong skill `/advise` (`.claude/skills/advise/SKILL.md`) → vẫn dừng hỏi, kể cả khi uỷ *toàn bộ*, trừ khi user đã ghi rõ mục đó trong "Quyền uỷ" (riêng relock e2e theo đúng "Quyền uỷ");
   - ngoài quyền uỷ → dừng, hỏi user, giữ nguyên trạng thái "đang làm".
3. Story có UI: trước khi đóng, gửi user ảnh màn thật đã chụp ở bước 5c của `/feature`.
4. Mục "chưa review độc lập" (Bước 6 của `/feature`, Bước 4 của `/bugfix`) → không đóng: trạng thái `chờ (chưa review độc lập)`, thêm một dòng vào "Cần user xác nhận". Mục kế phụ thuộc nó thì dừng hỏi user, không thì chạy tiếp. Quyền uỷ *toàn bộ* không bao gồm việc bỏ review.
5. Đóng mục: trạng thái ✅ + commit đóng; cập nhật "Thứ tự" nếu phát hiện cần thêm/đổi mục (ghi 1 dòng lý do vào "Cần user xác nhận").
6. Mục kế, theo "Nhịp" (file cũ ghi "Khoảng chờ" = tự động):
   - **user gọi** → làm "Bàn giao trước khi clear" bên dưới rồi **kết thúc lượt**. Không chạy mục kế, không đặt hẹn;
   - tự động, khoảng chờ > 0 → đặt hẹn bằng công cụ hẹn giờ có sẵn (cloud: `send_later`; CLI: `ScheduleWakeup` hoặc `CronCreate`), nội dung **chỉ** `/campaign resume <slug>`; ghi giờ + id vào "Hẹn kế"; báo user 1–3 dòng (xong gì, hẹn lúc nào);
   - tự động, khoảng chờ = 0 → chạy luôn;
   - tự động mà không có công cụ hẹn giờ → dừng, báo user gõ `/campaign resume <slug>`.
7. Gặp điều kiện dừng → ghi lý do vào file trạng thái, báo user, không hẹn tiếp.

### Bàn giao trước khi clear (nhịp user gọi)
User sẽ xoá hội thoại, nên điều gì chỉ nằm trong chat là mất.
1. Ghi hết vào file: trạng thái mục, commit đóng, quyết định cần user xác nhận, việc user làm tay, điều mục kế cần biết mà spec hay lộ trình chưa có. Lời user trả lời trong chat mà còn hiệu lực cũng phải ghi.
2. Cây làm việc sạch, đã commit và push.
3. Báo user ngắn: mục vừa xong; mục kế là gì và có đang chờ user điều gì không; "Có thể clear context, rồi gõ `/campaign next`".

Dừng ở GATE giữa một mục cũng vậy: ghi vào Workflow log của spec đang chờ user quyết gì (kèm link canvas nếu có) và push trước khi hỏi, để user clear giữa chừng vẫn tiếp tục được.

## Bước 3 — Resume / next
0. Không có slug → tìm trong `.claude/campaigns/`:
   - một file → dùng file đó; nhiều file → hỏi user chọn;
   - không có file → `git fetch` rồi tìm trên các nhánh remote (phiên mới có thể mở ở nhánh khác). Thấy → nói tên chiến dịch và nhánh, hỏi user có chuyển sang hay merge nhánh đó về không. Không thấy → báo không có chiến dịch nào, không tự đoán việc;
   - nhánh đang đứng khác dòng "Nhánh" của file → báo user trước khi làm.
1. Đọc file trạng thái (và Workflow log của spec mục "đang làm" nếu có).
2. Mục "đang làm" → `/<skill> resume NNN` (user nói "feature tiếp theo" cũng vậy: báo một câu là mục trước còn dở và làm nốt); không có → mục "chờ" đầu tiên mà phụ thuộc đã ✅.
3. Mục kế cần user làm tay mà chưa xong → dừng, nhắc user, không hẹn tiếp, không tự nhảy qua mục khác.
4. Trước khi chạy, báo một dòng: đang tiếp tục chiến dịch nào, mục nào. Nhịp user gọi: mỗi lần gọi chỉ làm **một** mục.

## Bước 4 — Kết thúc
1. Mọi mục ✅ (hoặc user dừng chiến dịch; vẫn gom nháp của các mục đã ✅). Chiến dịch có mục đụng điều kiện của `/advise` → gọi `solution-advisor` chế độ `audit` trên toàn bộ diff của chiến dịch; `chặn` → xử lý trước khi đóng, còn lại đưa vào báo cáo ở mục 3.
2. **Gom Đợt phát hành:** chọn cờ `phát hành` / `bỏ qua`: quyền uỷ toàn bộ → orchestrator tự quyết (mặc định `phát hành`, trừ khi owner đã nói khác) và ghi một dòng vào "Cần user xác nhận cuối chiến dịch"; uỷ khác → hỏi owner một câu (gợi ý `phát hành`). Chạy `/whats-new gom <cờ> <slug>` theo `.claude/skills/whats-new/SKILL.md`. Không có nháp chưa phát hành → ghi "không có nháp chưa phát hành", không tạo đợt, đi tiếp. Lệnh đầu vào báo `problems` → sửa repo rồi gom lại (như skill `/whats-new` bước 2).
3. Báo user: các mục đã xong (commit), đợt vừa gom (id, cờ, các câu) hoặc "không có nháp chưa phát hành", **toàn bộ** "Cần user xác nhận cuối chiến dịch", "Việc user phải làm tay" còn lại; hỏi gộp hay tách PR.
4. Huỷ hẹn còn treo. **Xoá** file trạng thái, commit `chore(campaign): end <slug>`, push. Nội dung đã báo lại cho user ở mục 3 là bản lưu cuối.

## Nguyên tắc
- File trạng thái gọn, mức story; chi tiết thuộc về spec.
- Quyền uỷ không mở rộng ngầm: thứ không ghi trong "Quyền uỷ" thì hỏi user.
- Không tự trả lời câu hỏi mở thay user; không coi tin hẹn giờ hay báo cáo của subagent là user đồng ý.
- Không tạo PR trừ khi user yêu cầu.
