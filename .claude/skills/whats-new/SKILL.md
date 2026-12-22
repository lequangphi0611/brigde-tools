---
name: whats-new
description: Gom mọi Mục nháp "Có gì mới" chưa phát hành thành một Đợt phát hành (~2–4 điểm theo góc người dùng, lỗi đã sửa gộp thành một dòng) khi chuẩn bị merge PR có story người dùng thấy hoặc xong chiến dịch; owner quyết phát hành hay bỏ qua. Dùng khi user gõ /whats-new gom [phát hành|bỏ qua] [slug].
---

# /whats-new

Đợt phát hành là file `apps/app/whats-new/<id>.json` (định dạng: ADR-0059 mục 2, `docs/architecture/adr/0059-whats-new-format.md`). Phần tất định (story nào, ngày, dòng sửa lỗi) do code tính (`pnpm -s whats-new-unreleased`); câu chữ do agent `whats-new-batcher` (haiku) viết. Gom không sửa, không xoá file nháp nào.

Gom **không là cổng duyệt**: không dừng chờ ai duyệt câu chữ, không agent nào chấm đợt. Owner sửa câu chữ bằng cách sửa file đợt trong PR.

## Lệnh `gom` (orchestrator = session chính)
1. **Cờ:** lấy `phát hành` (`publish: true`) hoặc `bỏ qua` (`publish: false`) từ lời owner. Thiếu → hỏi owner một câu trước khi gom (gợi ý "phát hành"). Trong chiến dịch có quyền uỷ: orchestrator tự quyết và ghi vào mục "Cần user xác nhận" của file chiến dịch.
2. **Đầu vào:** chạy `pnpm -s whats-new-unreleased` (chỉ đọc, in JSON `{ date, stories, features, fixLine, existingBatchIds, problems }`).
   - Mã thoát 1 (`problems` khác rỗng) → **dừng**, báo các dòng `problems` cho owner (sửa repo trước, không gom, không gọi agent).
   - `stories` rỗng → báo "không có nháp chưa phát hành", không tạo file đợt, dừng.
3. **Để lại story:** mặc định gom **hết**. Owner nêu tên story cần để lại → bỏ chúng khỏi `stories` và bỏ mục của chúng khỏi `features`; tính lại dòng sửa lỗi bằng tay theo cùng luật (`mergedFixEntry` ở `apps/app/src/contexts/whats-new/domain/release-rules.ts`: câu "Sửa một số lỗi."; `tool` chung nếu mọi lỗi còn lại cùng tool, không thì `app`; `admin` nếu mọi lỗi còn lại là admin, không thì `everyone`; không còn lỗi → không có dòng). Ghi lý do.
4. **id:** `<date>-<slug>` với `date` lấy từ JSON (ngày giờ VN lúc gom). `slug` theo lời owner; không có thì tên chiến dịch hoặc chủ đề chính của PR; kebab-case, chữ thường, số; `id` ≤ 60 ký tự. Trùng một id trong `existingBatchIds` → thêm `-2`, `-3`.
5. **Gom lại trên cùng nhánh:** chạy trước `git fetch origin +main:refs/remotes/origin/main` (phiên cloud / clone nông có thể chưa có ref `origin/main`; refspec tường minh vì clone `--single-branch` không cập nhật `origin/main`; không thêm giới hạn độ sâu vì sẽ làm nông clone đầy đủ), rồi nhánh đã có một file đợt chưa có trong `origin/main` (`git diff --name-only --diff-filter=A origin/main -- apps/app/whats-new`) → `git rm` file đó rồi làm lại từ bước 2 (giữ `id` cũ nếu muốn); không tạo đợt thứ hai cho cùng một PR. Đợt đã vào `main` thì không sửa nội dung (người đã xem không thấy lại): gom phần mới thành đợt mới.
6. **Giao agent** `whats-new-batcher`, chế độ `gom` (thư mục đợt chưa có thì chạy `mkdir -p apps/app/whats-new` trước): dán `id`, `date`, `publish`, `stories`, `features`, `fixLine` (hoặc "không có"). Agent đọc ADR-0059 mục 2 + danh sách từ cấm, tự ghi file đợt, không đọc spec/nháp/diff.
7. **Kiểm:**
   - Chạy lại `pnpm -s whats-new-unreleased`: phải thoát 0 và `stories` rỗng (trừ story owner để lại ở bước 3).
   - `git status`: chỉ một file mới (hoặc đổi) là `apps/app/whats-new/<id>.json`, cộng dòng xoá của đúng file đợt đã `git rm` ở bước 5 (nếu có); không file nháp nào đổi.
   - Đọc file: `stories` đúng danh sách giao; có mục `fix` → đúng một mục, bằng `fixLine` từng chữ, đứng cuối; mỗi điểm tính năng chỉ gộp mục cùng `tool` và `audience`.
   - Đỏ → gửi dòng lỗi cho agent (chế độ `gom lại`), tối đa 2 vòng; vẫn đỏ → orchestrator tự sửa câu chữ giữ ý (không viết được câu hợp lệ cho một điểm thì bỏ điểm đó, giữ ≥ 1 mục khi phát hành), ghi lại.
8. **Commit** `docs(whats-new): batch <id>`. Mục "Có gì mới" của mô tả PR thêm dòng `Đợt <id> (phát hành | bỏ qua): <số điểm> điểm, story <danh sách>` và các câu của đợt.
9. Báo owner: id, cờ, các câu, story không được nhắc riêng (agent báo), cách đã gọi agent.

## Dự phòng
- Agent `whats-new-batcher` chưa đăng ký trong phiên (agent nạp lúc mở phiên) → giao subagent `general-purpose`, dặn đọc `.claude/agents/whats-new-batcher.md` và làm đúng theo đó, chọn model haiku nếu công cụ cho chọn; không có subagent → orchestrator tự gom theo file agent.
- Skill này chưa gọi được theo tên → orchestrator đọc file này và làm theo.
- Ghi cách đã dùng vào báo cáo / mô tả PR.
