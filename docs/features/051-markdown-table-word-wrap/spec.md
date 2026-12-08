# 051 — Bảng markdown không ngắt giữa từ, rộng thì cuộn ngang (bugfix)

- Trạng thái: done
- Tool: translator
- Context: Tracking (UI đọc issue; renderer dùng chung `shared/ui/Markdown.tsx`)
- Cần UI: không
- Loại: bugfix

## Lỗi
Bảng trong body/comment issue: chữ trong ô bị xuống dòng giữa từ (theo ký tự), cột co rất hẹp, khó đọc.

## Nguyên nhân
`apps/app/web/src/shared/ui/Markdown.module.css:2`: `.md { overflow-wrap: anywhere; }` áp cho cả ô bảng. Với `anywhere`, mọi ký tự là điểm ngắt khi tính độ rộng min-content, nên bảng tự động co cột tới cỡ một ký tự để vừa khung; `overflow-x: auto` của `.md table` (dòng 9) không bao giờ có gì để cuộn. Kiểm bằng Playwright (khung 220px): `anywhere` → cột "Người phụ trách" 34px, bảng không tràn; `normal` → 54px, giữ nguyên từ, bảng tràn 224px và cuộn ngang.

## Cách sửa (user duyệt 2026-12-08)
`.md th, .md td { overflow-wrap: normal; }`. Văn bản ngoài bảng giữ `anywhere` (URL dài không làm tràn trang).

## Acceptance criteria

```gherkin
Scenario: AC-1 Bảng tiếng Việt không bẻ từ, bảng rộng thì cuộn ngang
  Given issue có body là bảng nhiều cột, bản dịch tiếng Việt là bảng nhiều cột chữ dài hơn khung
  When mở trang issue ở cửa sổ hẹp
  Then trong cột Việt không ô nào hẹp hơn từ dài nhất của nó (không từ nào bị bẻ)
  And bảng rộng hơn khung và cuộn ngang được

Scenario: AC-2 URL dài ngoài bảng vẫn xuống dòng (chặn hồi quy)
  Given body có một đoạn văn chứa URL rất dài không có dấu cách
  When mở trang issue
  Then đoạn văn không rộng hơn cột chứa nó (không làm tràn trang)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/051-markdown-table-word-wrap.spec.ts |
| AC-2 | e2e | e2e/specs/051-markdown-table-word-wrap.spec.ts |

## Tác động domain
Không. ADR-0014 không đổi (chỉ CSS, không đụng sanitize).

## Ngoài phạm vi
- Ô chứa tiếng Nhật vẫn ngắt theo ký tự (cách ngắt chuẩn của tiếng Nhật, không có dấu cách); nếu cột tiếng Nhật quá hẹp khi dùng thật → story riêng (vd. `min-width` cho ô). User đồng ý để sau (2026-12-08).

## Kế hoạch implement
1. e2e mới đỏ (AC-1), AC-2 xanh.
2. Thêm quy tắc `overflow-wrap: normal` cho `.md th, .md td`.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-08 | Gộp với 049 trong một lượt, một PR (user); xác nhận cơ chế bằng Playwright |
| 1 Spec ngắn (GATE A) | 2026-12-08 | User duyệt; tiếng Nhật để ngoài phạm vi |
| 2 Test tái hiện (GATE B) | 2026-12-08 | User duyệt; AC-1 đỏ đúng lý do, AC-2 xanh. `pnpm e2e:lock` (lần đầu bị bộ phân loại quyền chặn, chạy lại khi user yêu cầu trực tiếp) |
| 3 Sửa | 2026-12-08 | Orchestrator tự sửa (CSS, 1 file) |
| 4 Verify | 2026-12-08 | typecheck xanh; 2041 unit xanh; 168 e2e xanh; sau khoá: `pnpm verify` xanh (2041 unit, lock OK 18 file, 168 e2e). Bỏ review: chỉ đổi CSS layout, không đụng render không tin cậy/sanitize, Claude CLI, migration, hàng đợi, toast |
| 5 PR (GATE C) | 2026-12-08 | User duyệt; PR #30 (gộp 049 + 051, kèm docs 048) |
