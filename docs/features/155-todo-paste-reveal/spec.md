# 155 — Dán nhiều dòng thì danh sách nhảy tới dòng cuối (bugfix)

- Trạng thái: done
- Tool: todo
- Context: không (chỉ web, feature `board`)
- Cần UI: không
- Loại: bugfix

## Lỗi
Dán nhiều dòng vào một sticky rồi bấm "Thêm n việc": đoạn dán dài hơn sticky thì danh sách cuộn xuống dòng cuối, các dòng đầu vừa dán nằm khuất phía trên. Người dùng thử 146b tưởng thiếu hai việc đầu. Không mất dữ liệu.

## Nguyên nhân
`confirmPaste` (`apps/app/web/src/tools/todo/features/board/StickyCard.tsx`) gán `revealKey.current` trong vòng lặp từng dòng, nên khoá còn lại là dòng cuối. `useStickyScroll` chỉ biết cuộn tới một dòng, vì vậy cuộn tới dòng cuối.

## Cách sửa
`revealKey` (một khoá) thành cặp khoá dòng đầu và dòng cuối. Hook cuộn cho dòng cuối hiện ra trước, rồi cho dòng đầu hiện ra: đủ chỗ thì thấy cả đoạn, không đủ thì dòng đầu vừa dán nằm trên cùng. Ghi một việc và đổi chỗ một việc dùng hai khoá bằng nhau, kết quả như cũ.

Đã cân nhắc: chỉ cuộn tới dòng đầu → sửa ít hơn, nhưng dán đoạn ngắn vào sticky dài thì chỉ thấy dòng đầu ở đáy, các dòng sau khuất (hồi quy so với hiện tại).

## Acceptance criteria

```gherkin
Scenario: AC-1 Dán nhiều dòng vào sticky trống
  Given khung nhìn 1280×800 và một sticky trống
  When dán và xác nhận 40 dòng
  Then dòng đầu và dòng thứ hai vừa dán hiện trọn, dòng cuối ở dưới, dải đáy ghi "Còn việc bên dưới"
  And con trỏ về ô ghi nhanh, trang không cuộn

Scenario: AC-2 Dán đoạn dài vào sticky đã dài
  Given sticky có 30 việc
  When dán và xác nhận 40 dòng
  Then dòng đầu vừa dán hiện trọn ở đầu vùng việc, việc cũ khuất phía trên; trang không cuộn

Scenario: AC-3 Dán đoạn ngắn vào sticky đã dài (chặn hồi quy)
  Given sticky có 30 việc, việc cuối đang khuất
  When dán và xác nhận 3 dòng
  Then cả 3 dòng vừa dán hiện trọn; trang không cuộn
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-3 | e2e | `e2e/specs/155-todo-paste-reveal.spec.ts` |
| Ghi một việc thì việc đó hiện trọn | e2e đã khoá (146 AC-13) | `e2e/specs/146b-todo-arrange.spec.ts` |

## Tác động domain
Không.

## Ngoài phạm vi
- "Thử lại tất cả" không cuộn danh sách, giữ như 146.
- Không thêm hiệu ứng hay dấu cho dòng vừa dán.

## Kế hoạch implement
1. `use-sticky-scroll.ts`: nhận cặp khoá đầu và cuối, cuộn cho dòng cuối rồi dòng đầu hiện ra.
2. `StickyCard.tsx`: ba chỗ gán khoá (ghi nhanh, dán, đổi chỗ).
3. Thêm e2e 155 vào hướng dẫn tool todo.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0–1 Chẩn đoán, spec | 2026-12-23 | GATE A: orchestrator tự duyệt theo quyền uỷ chiến dịch todo (spec+review). Không cần `/advise` |
| 2 E2e | 2026-12-23 | AC-1, AC-2 đỏ đúng triệu chứng (dòng đầu vừa dán ngoài khung nhìn), AC-3 xanh (chặn hồi quy). Thử bản sửa theo kế hoạch, chưa commit: typecheck xanh, e2e 155 và 146b xanh (52 test). **GATE B chờ user duyệt, chưa khoá** (lock check và e2e 155 trên CI đỏ tới khi khoá và sửa xong) |
| GATE B | 2026-12-23 | User duyệt 3 test ("Duyệt"). Đã khoá, chỉ thêm file 155 |
| 3 Sửa | 2026-12-23 | Theo kế hoạch, orchestrator tự sửa (2 file web) |
| 4 Verify | 2026-12-23 | `pnpm verify` xanh: typecheck, 8039 unit, khoá e2e, 908 e2e. CI xanh ở `0b36ce0`. Bỏ `reviewer`: diff nhỏ, chỉ web, không đụng nhóm bắt buộc |
| 4b Có gì mới | 2026-12-23 | Có note (agent `whats-new-writer`); user nhờ sửa câu vì nháp ghi sai hướng khuất |
