# ADR-0014: Hiển thị markdown không tin cậy trên UI localhost (render, CSP, kiểm Host)

- Trạng thái: Accepted (2026-12-01, sau review 008)
- Ngày: 2026-12-01
- Liên quan: ADR-0005 (toast mở `http://localhost:<port>/issues/<id>`), story 008 (`docs/features/008-issue-page/spec.md`), 010, 012

## Bối cảnh
- Trang issue (008) hiển thị body/comment GitHub (markdown GFM + HTML GitHub cho phép) và bản dịch của chúng. Cả hai là dữ liệu **không tin cậy**: ai có quyền comment trên repo đều viết được; bản dịch là output của model, có thể bị prompt injection.
- UI chạy ở `127.0.0.1`, không auth, API trả nội dung issue công ty. XSS trong trang = đọc được mọi API. Server bind loopback nhưng vẫn có thể bị **DNS rebinding** (trang độc hại phân giải tên miền của nó về 127.0.0.1 rồi đọc API cùng origin).
- Web hiện chỉ có React; máy thật cài gói qua registry công ty (số gói phụ thuộc là chi phí thật).
- Issue tiếng Nhật thường có comment HTML của template (`<!-- … -->`), `<details>`, ảnh dạng `<img>` (GHES chèn khi kéo-thả).

## Các lựa chọn
Render:
1. **`react-markdown` + `remark-gfm` + `rehype-raw` + `rehype-sanitize`** (schema mặc định của `hast-util-sanitize` theo GitHub): ra cây React, không `innerHTML`; HTML được parse rồi lọc theo danh sách cho phép. Nhiều gói bắc cầu (hệ unified).
2. **`marked` + `DOMPurify`** → `dangerouslySetInnerHTML`: 2 gói không phụ thuộc. An toàn phụ thuộc cấu hình DOMPurify; một lỗi cấu hình là XSS.
3. Không render: hiện text thô trong `<pre>`. An toàn nhất, khó đọc (bảng, danh sách, link).

Phòng thủ thêm:
4. Header `Content-Security-Policy` (`script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`).
5. Middleware từ chối request có `Host` không phải `localhost` / `127.0.0.1` / `[::1]` (chặn DNS rebinding).

## Quyết định (đề xuất; lựa chọn đã được user chốt ở GATE 1 của 008, 2026-12-01)
1 + 4 + 5: `react-markdown` + `remark-gfm` + `rehype-raw` + `rehype-sanitize`, CSP, kiểm `Host` ngay ở 008.
- Một component renderer dùng chung cho mọi chỗ hiển thị markdown (cột Việt và cột Nhật, các màn sau).
- URL `href`: chỉ `http:`, `https:`, `mailto:`; `src`: chỉ `http:`, `https:`. Khác → bỏ thuộc tính (link thành chữ, ảnh thành alt). Link mở tab mới `rel="noopener noreferrer"`; ảnh `referrerpolicy="no-referrer"`, `loading="lazy"`.
- Comment HTML không hiện. Title render text thuần.
- Triển khai (008): tắt `htmlFlow` của micromark (plugin `remarkNoHtmlFlow` trong `Markdown.tsx`) để HTML luôn là HTML nội dòng; nếu không, một dòng `<img ...>` đứng riêng (khối HTML loại 7 của CommonMark) nuốt mọi dòng markdown tới dòng trống thì link/chữ phía sau không còn render. Lọc vẫn do `rehype-raw` + `rehype-sanitize` (schema mặc định, giới hạn protocol `href`/`src`). Tắt hẳn `htmlFlow` làm comment/`<pre>`/`<script>` nhiều đoạn (vượt dòng trống) bị cắt thành đoạn văn và hiện thành chữ, nên thêm lại một construct flow nhỏ (`apps/app/web/src/shared/ui/markdown-html-blocks.ts`, trước ADR-0017 là `components/`) chỉ cho khối HTML cần dòng đóng (CommonMark loại 1-2: `<!--`…`-->`, `<pre|script|style|textarea>`…`</…>`): khối kéo dài qua dòng trống tới chuỗi đóng, nội dung vẫn đi qua `rehype-raw` + `rehype-sanitize` (comment bị bỏ, `<pre>` giữ, script bị bỏ cả nội dung). Không có chuỗi đóng thì không nhận. Chỉ nhận khi `<` ở cột 0: khối thụt 1–3 khoảng trắng (CommonMark vẫn nhận) chưa được hỗ trợ và rơi về HTML nội dòng; 4 khoảng trắng là indented code. Loại 1 đóng bằng bất kỳ `</pre|script|style|textarea>` nào như CommonMark. Code block và inline code không bị đụng vì tokenizer chạy theo cú pháp markdown.
- Bổ sung (024): thêm `remark-breaks` sau `remark-gfm` để xuống dòng đơn (`\n`, `\r\n`) thành `<br>` như GitHub render body issue và comment (CommonMark coi là soft break nên các dòng dính thành một đoạn). Plugin chỉ thêm node `break` ở mdast, không tạo HTML thô, nên về an toàn không ảnh hưởng `rehype-raw` + `rehype-sanitize`; code block và khối `<pre>` giữ nguyên xuống dòng. Do `htmlFlow` đã tắt, thẻ khối như `<details>`/`<summary>` là HTML nội dòng nên xuống dòng sát chúng cũng thành `<br>` (thừa dòng trống); plugin `remarkNoBreakBesideBlockHtml` bỏ `break` ngay trước/sau thẻ khối HTML loại 6 của CommonMark, giữ `break` cạnh thẻ nội dòng như GitHub.
- CSP đặt cho response HTML; kiểm `Host` cho mọi route (cả `/__test__` ở chế độ fake), cổng bất kỳ. Tên host cho phép là **một hằng số allowlist** (`localhost`, `127.0.0.1`, `[::1]`) ở một chỗ, để mở rộng sau.

## Hệ quả
- Thêm dependency vào `apps/app` (web). E2E khoá hành vi chống XSS (AC-5 của 008); unit khoá CSP và kiểm Host.
- Link `#123`, `@user` không được autolink như GitHub.
- Ảnh GHES có thể không hiện nếu cần cookie phiên (Cần kiểm chứng ở 008); không ảnh hưởng an toàn.
- Mở app bằng tên máy hay IP LAN (không phải loopback) sẽ bị 403 (ở chế độ `loopback`) — đúng ý (app chỉ cho máy local).
- Định hướng sau MVP (`vision.md`): chia sẻ chỉ xem + đăng nhập. Khi đó vẫn giữ kiểm `Host`, mở rộng allowlist **cùng lúc** với auth (không mở allowlist khi chưa có auth); bind ra ngoài `127.0.0.1` cần đối chiếu chính sách dữ liệu công ty trước.
- **Bổ sung (032, ADR-0038):** allowlist `Host` mở rộng theo chế độ mạng (`lan.hosts` trong `config.json`, so khớp chính xác); bind `0.0.0.0` khi bật LAN, mặc định vẫn `127.0.0.1`. Cổng phiên (029) là điều kiện đã có từ trước.
