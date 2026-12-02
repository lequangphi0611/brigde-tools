# 024 — Markdown: xuống dòng đơn hiển thị như GitHub (bugfix)

- Trạng thái: approved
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
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/024-markdown-line-breaks.spec.ts |
| AC-2 | e2e | e2e/specs/024-markdown-line-breaks.spec.ts |
| AC-3 | e2e + unit | e2e/specs/024-markdown-line-breaks.spec.ts, apps/app/web/src/shared/ui/markdown.test.ts |

## Tác động domain
- Không có thuật ngữ, aggregate, port mới.
- ADR-0014 (render markdown an toàn): ghi thêm một dòng rằng có `remark-breaks` cho giống GitHub; plugin chỉ tạo node `break` ở bước mdast, không ảnh hưởng tới `rehype-raw` + `rehype-sanitize`.

## Ngoài phạm vi
- Chất lượng bản dịch giữ đúng số dòng (Claude gộp dòng khi dịch) — nếu gặp thì tách story riêng về prompt.

## Kế hoạch implement
1. Thêm dependency `remark-breaks` cho `apps/app` (web).
2. Unit test trong `markdown.test.ts` (đỏ) → thêm `remarkBreaks` vào `remarkPlugins` của `Markdown.tsx` (xanh).
3. Ghi chú ADR-0014.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Tiếp nhận | 2026-12-02 | Bug report; orchestrator tự chẩn đoán nguyên nhân (soft break CommonMark), user xác nhận triệu chứng "dòng dính nhau", xảy ra ở cả hai cột |
| 1 Phân tích | 2026-12-02 | Bỏ agent analyst (luồng rút gọn, user đồng ý); spec ngắn do orchestrator viết |
| 2 Design | 2026-12-02 | Bỏ qua: không đổi UI |
| 3 Khoá hành vi | 2026-12-02 | e2e viết xong, chờ user duyệt (GATE 3) |
