# 083 — Hàng bảng Thành viên cao quá 64px khi font không phải Segoe (bugfix)

- Trạng thái: done
- Tool: platform (cấu trúc repo, dùng chung)
- Context: Identity & Access (màn Thành viên, 033/063)
- Cần UI: không
- Loại: bugfix

## Lỗi
E2E đã khoá `e2e/specs/063-members-compact-table.spec.ts` AC-4 ("bảng một hàng mỗi người", mỗi `member-row` ≤ 64px ở 1280×800) đỏ trên CI: hàng cao 71px. Đỏ cả trên `main`, từ trước campaign sdk-admin-verify. User đồng ý thêm bugfix CSS vào cuối campaign (2026-12-11).

## Nguyên nhân
Đo trên CI bằng test tái hiện 083 AC-1 (in chiều cao từng ô; run ở commit cfe9484): hàng `link-user` cao 71px vì ô "Vào qua" (cột 176px, nội dung 152px) có dòng chính `member-source` "Link mời #1 · Đang mời" **xuống 2 dòng** (36px) cộng dòng `member-source-detail` (18px): 54 + padding 16 + viền 1 = 71. Sau lần sửa đầu (chỉ ô Vào qua), CI ở 8378847 cho thấy hàng `Khoa-K` cao 77px: ô Trạng thái (cột 156px) có `member-locked-at` "Khoá lúc 10/12 01:00" xuống 2 dòng (16 + 36 + …). Lần đo đầu dừng ở hàng `link-user` nên chưa thấy hàng này.
- Chỗ: `apps/app/web/src/app/admin/members/MemberRow.tsx` (ô Vào qua) và `MemberRow.module.css` (`.row td { overflow-wrap: break-word; }`, chữ được xuống dòng).
- Cơ chế: runner Linux không có Segoe UI, `--font-sans` rơi về font dự phòng rộng hơn; design 063 đo 59px với Segoe. Chữ của ô này còn dài thêm theo số link (`#123`), trạng thái link và username người tạo, nên trên Windows cũng có thể xuống dòng.

## Cách sửa
Ở dạng bảng (≥ 1200px), các dòng meta ở ô Trạng thái (`member-locked-at`), Vào qua (`member-source`, `member-source-detail`) và Đăng nhập cuối (`member-last-login`, `member-sessions`) mỗi dòng một hàng chữ (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`), chữ đủ ở thuộc tính `title`. Dạng thẻ (≤ 1199px) vẫn xuống dòng như cũ. Không đổi copy, độ rộng cột hay DOM (chỉ thêm `title` và class).

Phương án khác đã cân nhắc:
- Nới cột Vào qua (176 → 200px): lấy chỗ của cột Quyền, vẫn phụ thuộc font và độ dài username, chỉ lùi ngưỡng.
- Nới ngưỡng test lên 72px: phải sửa e2e đã khoá 063, ngoài quyền bugfix.

## Acceptance criteria
```gherkin
Scenario: AC-1 Mỗi hàng bảng Thành viên ≤ 64px ở 1280×800 (cùng dữ liệu 063 AC-4)
  Given dữ liệu như 063 AC-4 (member có phiên, member vào qua link, member đã khoá)
  When admin mở /admin/members ở 1280×800
  Then mỗi member-row cao không quá 64px (khi đỏ, thông báo ghi chiều cao từng ô)

Scenario: AC-2 Chặn hồi quy: ở 720px hàng vẫn là thẻ có nhãn cột
  When admin mở /admin/members ở 720×800
  Then không có columnheader hiển thị, thẻ của member đã khoá có nhãn "Trạng thái" và "Khoá lúc …", member có phiên vẫn hiện "1 phiên đang mở"

Scenario: AC-3 E2E đã khoá 063 AC-4 xanh, không sửa
```

| AC | Loại | Test |
|---|---|---|
| AC-1, AC-2 | e2e | `e2e/specs/083-members-row-height.spec.ts` |
| AC-3 | e2e (đã khoá) | `e2e/specs/063-members-compact-table.spec.ts` AC-4 |

## Tác động domain
Không. Không ADR.

## Ngoài phạm vi
- Hàng có `member-row-error` hoặc quyền rất dài (063 đã để ngoài ngưỡng).
- Kiểm trên Windows với Segoe (063 đã ghi "Cần kiểm trên Windows").

## Kế hoạch implement
1. Class `.oneLine` trong `MemberRow.module.css` (huỷ ở media ≤ 1199px), áp cho `member-locked-at`, `member-source`, `member-source-detail`, `member-last-login`, `member-sessions`, thêm `title`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-11 | Phiên không có trình duyệt nên đo trên CI: viết test tái hiện 083 in chiều cao từng ô, khoá (cfe9484, campaign uỷ quyền GATE B) để CI chạy. Kết quả: ô Vào qua xuống dòng (36 + 18px) |
| GATE A + B | 2026-12-11 | Orchestrator duyệt theo quyền uỷ campaign sdk-admin-verify: cắt dòng bằng "…" ở dạng bảng, không đổi copy/độ rộng; e2e 083 khoá ở cfe9484 (AC-1 đỏ 71px đúng lý do, AC-2 xanh) |
| 3 Sửa | 2026-12-11 | orchestrator: `MemberRow.module.css` (`.oneLine`, huỷ ở ≤ 1199px), `MemberRow.tsx` (class + `title` cho hai dòng ô Vào qua) |
| 4 Verify + review | 2026-12-11 | Bỏ review: diff CSS 3 dòng + 2 thuộc tính, không đụng bảo mật, SQLite, hàng đợi, Claude CLI. Orchestrator tự rà diff; typecheck exit 0, unit members xanh; e2e chờ CI |
| 5 Verify (vòng 2) | 2026-12-11 | CI 8378847: hàng `link-user` hết lỗi, hàng `Khoa-K` 77px vì "Khoá lúc …" xuống dòng. Áp `.oneLine` thêm cho `member-locked-at`, `member-last-login`, `member-sessions` (Đăng nhập cuối 116px cũng sát) |
| 5 Verify (vòng 2, xanh) | 2026-12-11 | CI PR #36 ở 526f603: toàn bộ xanh (unit, lock, e2e gồm 063 AC-4 và 083 AC-1/AC-2) |
| 5 PR | 2026-12-11 | Gộp vào PR nháp #36 của campaign sdk-admin-verify; roadmap 083 ✅ (orchestrator duyệt theo quyền uỷ campaign) |
