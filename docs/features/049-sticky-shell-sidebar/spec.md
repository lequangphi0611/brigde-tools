# 049 — Sidebar shell đứng yên khi cuộn nội dung (bugfix)

- Trạng thái: done
- Tool: shell (dùng chung mọi tool)
- Context: shell web (UI), không đụng bounded context backend
- Cần UI: không (không đổi bố cục, chỉ ghim sidebar)
- Loại: bugfix

## Lỗi
Trang có nội dung dài (Inbox nhiều issue, trang issue dài): cuộn xuống thì sidebar cuộn theo và mất khỏi màn hình, muốn chuyển tool phải cuộn ngược lên đầu.

## Nguyên nhân
`apps/app/web/src/app/shell/AppShell.module.css:2`: `.shell` là grid `min-height: 100vh`, cả trang cuộn bằng thanh cuộn của cửa sổ. Sidebar (`apps/app/web/src/app/shell/Sidebar.module.css:1`) là một ô grid bình thường, không ghim, nên trôi theo trang.

## Cách sửa (user duyệt 2026-12-08, phương án A)
Ở cửa sổ rộng (≥ 900px) ghim sidebar: `position: sticky; top: 0; height: 100vh; overflow-y: auto`. Cửa sổ vẫn là phần tử cuộn (giữ `window.scrollY` mà e2e 027 đã khoá dựa vào). Phương án B (khung 100vh, chỉ `main` cuộn) bị loại vì đổi phần tử cuộn → vỡ `e2e/specs/027-issue-side-panel.spec.ts`. Cửa sổ hẹp (< 900px) giữ thanh ngang trên cùng như cũ, không ghim.

## Acceptance criteria

```gherkin
Scenario: AC-1 Cửa sổ rộng: cuộn nội dung dài thì sidebar đứng yên
  Given cửa sổ rộng 1280px, cao 600px, trang issue có body dài hơn màn hình
  When cuộn cửa sổ xuống cuối trang
  Then cửa sổ đã cuộn (scrollY > 0)
  And sidebar vẫn nằm sát mép trên màn hình, mục "Inbox" trong sidebar vẫn thấy được

Scenario: AC-2 Cửa sổ hẹp giữ thanh ngang trên cùng (chặn hồi quy)
  Given cửa sổ rộng 720px, trang issue có body dài
  Then sidebar là thanh ngang ở trên cùng, chiều cao nhỏ hơn nửa màn hình
  When cuộn cửa sổ xuống cuối trang
  Then thanh ngang cuộn theo trang như trước (không ghim)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/049-sticky-shell-sidebar.spec.ts |
| AC-2 | e2e | e2e/specs/049-sticky-shell-sidebar.spec.ts |

## Tác động domain
Không. Không đổi ADR (ADR-0017 không quy định cách cuộn).

## Ngoài phạm vi
- Ghim thanh trên (topbar) của vùng nội dung.
- Ghim thanh ngang ở cửa sổ hẹp.

## Kế hoạch implement
1. e2e mới đỏ (AC-1), AC-2 xanh.
2. Thêm sticky cho `.sidebar` trong media query `min-width: 900px` ở `Sidebar.module.css`.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-08 | Gộp với 051 trong một lượt, một PR (user) |
| 1 Spec ngắn (GATE A) | 2026-12-08 | User duyệt phương án A |
| 2 Test tái hiện (GATE B) | 2026-12-08 | User duyệt; AC-1 đỏ đúng lý do, AC-2 xanh. `pnpm e2e:lock` (lần đầu bị bộ phân loại quyền chặn, chạy lại khi user yêu cầu trực tiếp) |
| 3 Sửa | 2026-12-08 | Orchestrator tự sửa (CSS, 1 file) |
| 4 Verify | 2026-12-08 | typecheck xanh; 2041 unit xanh; 168 e2e xanh; sau khoá: `pnpm verify` xanh (2041 unit, lock OK 18 file, 168 e2e). Bỏ review: chỉ đổi CSS layout, không đụng render không tin cậy/sanitize, Claude CLI, migration, hàng đợi, toast |
| 5 PR (GATE C) | 2026-12-08 | User duyệt; PR #30 (gộp 049 + 051, kèm docs 048) |
