# 024 — Markdown: xuống dòng đơn hiển thị như GitHub (bugfix)

- Trạng thái: done
- Context: Tracking (UI đọc issue; renderer dùng chung `shared/ui/Markdown.tsx`)
- Cần UI: không (không đổi bố cục, chỉ sửa cách render)
- Loại: bugfix — luồng rút gọn (user chốt 2026-12-02): bỏ analyst và design

## Lỗi
Body/comment có xuống dòng đơn (`\n` hoặc `\r\n`, không có dòng trống) bị dính thành một đoạn ở cả cột Việt và cột Nhật trên `/issues/:id`.

Nguyên nhân: `react-markdown` + `remark-gfm` theo CommonMark, coi xuống dòng đơn là soft break (hiển thị thành dấu cách). GitHub render body issue và comment với mỗi xuống dòng là `<br>`. Issue tiếng Nhật thường viết từng dòng ngắn không có dòng trống nên lỗi lộ rõ.

## Acceptance criteria

```gherkin
Scenario: AC-1 Xuống dòng đơn trong body hiển thị thành dòng mới ở cả hai cột
  Given issue có body gồm ba dòng nối bằng xuống dòng đơn (cả "\n" và "\r\n"), đã dịch
  When mở trang issue
  Then ở cột Nhật và cột Việt, ba dòng nằm trong cùng một đoạn và cách nhau bằng <br>

Scenario: AC-2 Comment cũng xuống dòng như body
  Given comment có hai dòng nối bằng xuống dòng đơn, đã dịch
  When mở trang issue
  Then ở cả hai cột của comment, hai dòng cách nhau bằng <br>

Scenario: AC-3 Không phá cấu trúc markdown khác
  Given body có dòng trống tách hai đoạn và một khối code nhiều dòng
  When mở trang issue
  Then dòng trống vẫn tách thành hai đoạn <p>, và trong khối code không có <br> (giữ nguyên xuống dòng)

Scenario: AC-4 Không thừa dòng trống quanh thẻ HTML khối (thêm sau review)
  Given body có "<details>\n<summary>ログ</summary>\n本文1\n本文2\n</details>"
  When render markdown
  Then không có <br> ngay trước/sau <details>, <summary>, </details>; giữa 本文1 và 本文2 vẫn có <br>
  And <br> cạnh thẻ nội dòng (vd. <b>) vẫn giữ như GitHub
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/024-markdown-line-breaks.spec.ts |
| AC-2 | e2e | e2e/specs/024-markdown-line-breaks.spec.ts |
| AC-3 | e2e + unit | e2e/specs/024-markdown-line-breaks.spec.ts, apps/app/web/src/shared/ui/markdown.test.ts |
| AC-4 | unit | apps/app/web/src/shared/ui/markdown.test.ts (e2e 024 đã khoá trước review, không re-lock cho ca này) |

## Tác động domain
- Không có thuật ngữ, aggregate, port mới.
- ADR-0014 (render markdown an toàn): ghi thêm một dòng rằng có `remark-breaks` cho giống GitHub; plugin chỉ tạo node `break` ở bước mdast, không ảnh hưởng tới `rehype-raw` + `rehype-sanitize`.

## Ngoài phạm vi
- Chất lượng bản dịch giữ đúng số dòng (Claude gộp dòng khi dịch) — nếu gặp thì tách story riêng về prompt.

## Kế hoạch implement
1. Thêm dependency `remark-breaks` cho `apps/app` (web).
2. Unit test trong `markdown.test.ts` (đỏ) → thêm `remarkBreaks` vào `remarkPlugins` của `Markdown.tsx` (xanh).
2b. (Sau review) plugin `remarkNoBreakBesideBlockHtml` bỏ `<br>` sát thẻ HTML khối (AC-4).
3. Ghi chú ADR-0014.

## Workflow log
Spec này bắt đầu theo `/feature` rồi chuyển sang luồng rút gọn; skill `/bugfix` được tạo trong cùng PR. Đối chiếu bước: 0–1 = GATE A, 3 Khoá hành vi = GATE B, 7 PR = GATE C.

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Tiếp nhận / chẩn đoán | 2026-12-02 | Bug report; orchestrator tự chẩn đoán nguyên nhân (soft break CommonMark), user xác nhận triệu chứng "dòng dính nhau", xảy ra ở cả hai cột |
| 1 Spec ngắn | 2026-12-02 | Bỏ agent analyst (luồng rút gọn, user đồng ý); spec ngắn do orchestrator viết |
| 2 Design | 2026-12-02 | Bỏ qua: không đổi UI |
| 3 Khoá hành vi (GATE B) | 2026-12-02 | User duyệt; AC-1/AC-2 đỏ đúng lý do (0 `<br>`), AC-3 xanh (chặn hồi quy); `pnpm e2e:lock` |
| 4 Sửa | 2026-12-02 | Orchestrator tự sửa (diff nhỏ): `remark-breaks` + unit test |
| 5 Verify | 2026-12-02 | `pnpm verify` xanh (1061 unit, 54 e2e, lock OK); sau sửa review: 1062 unit, 54 e2e, lock OK |
| 6 Review | 2026-12-02 | `reviewer`: không must-fix; should-fix `<details>` thừa `<br>` → sửa (AC-4, unit); nit ADR/CLAUDE.md/log → sửa |
| 7 PR (GATE C) | | Chờ user xác nhận |
