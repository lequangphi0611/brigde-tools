# ADR-0014: Hiển thị markdown không tin cậy trên UI localhost (render, CSP, kiểm Host)

- Trạng thái: Proposed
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

## Quyết định (đề xuất)
1 + 4 + 5 (thay 1 bằng 2 nếu registry công ty không có đủ gói — user xác nhận ở GATE 1 của 008).
- Một component renderer dùng chung cho mọi chỗ hiển thị markdown (cột Việt và cột Nhật, các màn sau).
- URL `href`: chỉ `http:`, `https:`, `mailto:`; `src`: chỉ `http:`, `https:`. Khác → bỏ thuộc tính (link thành chữ, ảnh thành alt). Link mở tab mới `rel="noopener noreferrer"`; ảnh `referrerpolicy="no-referrer"`, `loading="lazy"`.
- Comment HTML không hiện. Title render text thuần.
- CSP đặt cho response HTML; kiểm `Host` cho mọi route (cả `/__test__` ở chế độ fake), cổng bất kỳ.

## Hệ quả
- Thêm dependency vào `apps/app` (web). E2E khoá hành vi chống XSS (AC-5 của 008); unit khoá CSP và kiểm Host.
- Link `#123`, `@user` không được autolink như GitHub.
- Ảnh GHES có thể không hiện nếu cần cookie phiên (Cần kiểm chứng ở 008); không ảnh hưởng an toàn.
- Mở app bằng tên máy hay IP LAN (không phải loopback) sẽ bị 403 — đúng ý (app chỉ cho máy local).
