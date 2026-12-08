# 057 — e2e 027 AC-19 chập chờn trên CI (bugfix test)

- Trạng thái: done
- Tool: translator
- Context: Tracking (đánh dấu đã đọc) — chỉ sửa test
- Cần UI: không
- Loại: bugfix (test đã khoá; user duyệt sửa và re-lock 2026-12-08, gộp vào PR #30)

## Lỗi
`e2e/specs/027-issue-side-panel.spec.ts` AC-19 fail trên CI cả lần retry (`bell-count` còn 1, kỳ vọng 0) ở nhiều nhánh không liên quan (028a, 049/051, các run 2026-12-04); trên máy dev xanh 15/15.

## Nguyên nhân
Test bấm dòng I_D rồi nhấn `j` ngay, không chờ nội dung I_D tải. `use-auto-mark-read.ts` chỉ gửi "đã đọc" khi nội dung đã tải (`contentsLoaded`, 006b). CI chậm → `j` tới trước → I_D không được đánh dấu. Tái hiện bằng test nháp làm chậm `GET /api/issues/I_D` 1,5 s: fail đúng `Expected 0, Received 1`.

Hành vi app đúng ý AC ("đánh dấu đã đọc từng issue **đã xem**": lướt qua trước khi nội dung hiện thì chưa xem). Sửa app để đánh dấu ngay khi mở panel bị loại: đánh dấu cả issue chưa thấy nội dung, và không có `upTo`.

## Cách sửa
AC-19: chờ `issue-title-vi` của I_D hiện trong panel rồi mới nhấn `j` (như AC-18 ngay trên). AC-19 trong spec 027 không đổi chữ.

## Acceptance criteria

```gherkin
Scenario: AC-1 AC-19 của 027 không phụ thuộc tốc độ máy
  Given tải nội dung I_D chậm 1,5 s
  When chạy kịch bản AC-19 (chờ nội dung I_D hiện rồi nhấn j)
  Then chuông không còn tính I_D và I_F
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (đã khoá, sửa) | e2e/specs/027-issue-side-panel.spec.ts (kiểm thêm bằng test nháp làm chậm request, không commit) |

## Tác động domain
Không.

## Ngoài phạm vi
- Rà các e2e khác có cùng mẫu "thao tác trước khi nội dung tải".

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-08 | CI PR #30 fail; xác nhận lỗi có từ trước, tái hiện bằng request chậm |
| 1–2 Spec + test (GATE A/B) | 2026-12-08 | User duyệt sửa trong PR #30; test nháp chậm 1,5 s xanh sau sửa. `pnpm e2e:lock` chạy theo yêu cầu trực tiếp của user |
| 3–4 Sửa + verify | 2026-12-08 | Re-lock 027; `pnpm verify` xanh (2041 unit, lock OK 18 file, 168 e2e). Bỏ review: chỉ thêm một bước chờ trong test |
| 5 PR | 2026-12-08 | Gộp vào PR #30 (user) |
