# Design tokens

Nguồn chính là Design System artifact của dự án (brand book đầy đủ). Trong repo, `apps/app/web/src/styles/tokens.json` là bản sao, và là **nguồn cho code**: sửa token thì sửa ở cả hai nơi, rồi chạy `pnpm tokens` để sinh lại `tokens.css`. Test `scripts/tokens/tokens-css.test.ts` fail nếu CSS lệch với JSON.

Phạm vi: chỉ token. Component tự viết CSS Modules (`*.module.css`) + `var(--…)`; lớp kiểu chữ `.t-*` và reset là CSS toàn cục, nạp trước CSS module (ADR-0017, quy ước ở `apps/app/web/CLAUDE.md`).

## Quy tắc

- Theme sáng trên `:root`, theme tối trong `@media (prefers-color-scheme: dark)`, nghĩa là theo cài đặt của Windows.
- **Chàm `--ai`** là màu chính: link, nút chính (chữ `--on-ai`), chấm chưa đọc, focus. `--ai-soft` làm nền nhãn "liên quan tới tôi".
- **Nút nguy hiểm** (191, `Button variant="danger"`): nền `--status-failed`, chữ `--on-ai`. Chỉ cho nút xác nhận trong hộp khi hành động xoá dữ liệu hoặc chặn người; nút mở hộp vẫn secondary/ghost. Không dùng `--shu`.
- **Son `--shu`** chỉ dùng để đánh dấu bản gốc tiếng Nhật (nhãn JA). Không dùng cho lỗi.
- Nền: `--bg` (vùng đọc) → `--surface-1` (sidebar, thanh công cụ) → `--surface-2` (hover, đang chọn). Cột tiếng Nhật dùng `--ja-surface`, code dùng `--code-surface`.
- Trạng thái luôn có chữ, không chỉ dựa vào màu: `--status-translating`, `--status-failed`, `--status-ok`, `--status-warning`, `--status-paused`, mỗi cái kèm nền `-bg` (riêng tạm dừng dùng nền `--surface-2`). `--status-warning(-bg)` (009) là cảnh báo chưa phải lỗi (poll đang trễ), cùng giá trị nhóm translating ở cả sáng và tối; cần đồng bộ lại Design System artifact.
- **Màu sticky** (145, tool Todo): sáu cặp `--sticky-1` … `--sticky-6` (nền) và `--sticky-N-strong` (viền, dải tên); theo thứ tự: Vàng chanh, Xanh trời, Hồng, Xanh ngọc, Tím, Nâu cát. Chỉ để phân biệt chủ đề, không mang nghĩa trạng thái; sticky luôn hiện tên bằng chữ. Trên `-strong` **chỉ dùng chữ `--ink`** (`--ink-muted` không đủ tương phản). Viền ô nhập, ô tick, ô chọn màu trên sticky dùng `--sticky-control` (không dùng `--border-strong`). Kiểu phẳng, không đổ bóng. Trên bảng tự do (159) sticky có vành 2px `--bg` để tách các thẻ đè nhau, đang kéo thì viền `--ink`. Luật tương phản và không trùng token trạng thái khoá ở `scripts/tokens/sticky-colors.test.ts`.
- Phân tách bằng `--border` 1px, không đổ bóng. `--border-subtle` (008) chỉ cho đường chia **trang trí** (mép sidebar, đáy thanh trên, giữa khối, giữa hàng danh sách); ranh giới control (ô nhập, nút có viền) vẫn `--border-strong`. `--shadow-popover` chỉ dùng cho menu nổi.
- Font hệ thống Windows, không tải font ngoài: `--font-sans` (Segoe UI, cho tiếng Việt), `--font-ja` (Yu Gothic UI; tự áp cho `:lang(ja)`), `--font-mono` (Cascadia Mono).
- Kiểu chữ là class `.t-title-page`, `.t-title-section`, `.t-body`, `.t-body-strong`, `.t-meta`, `.t-label`, `.t-body-ja`, `.t-code`, `.t-ui` (008: 13px/20px/500, chữ giao diện: sidebar, thanh trên, nút, segmented; không dùng cho nội dung đọc).
- Khoảng cách theo lưới 4px: `--space-1/2/3/4/6/8`. Bo góc: `--radius-sm/md/lg/pill`. Layout: `--measure` (72ch), `--measure-wide` (120ch, cột Việt ở chế độ Chỉ tiếng Việt khi khối chưa mở bản gốc; 026 thêm ở bản sao repo, cần đồng bộ ngược lên Design System artifact), `--sidebar-width` (240px, 008), `--content-max`, `--topbar-h` (48px, thanh trên của vùng nội dung, 008). Panel issue (027, thêm ở bản sao repo, cần đồng bộ ngược lên Design System artifact): `--panel-max` (1120px), `--list-min` (380px, bề rộng tối thiểu của cột danh sách khi panel nằm cạnh, 112; thay `--panel-peek` đã bỏ). `--scrim` (sáng `rgba(22,25,31,0.32)`, tối `rgba(0,0,0,0.6)`) giờ chỉ là lớp phủ sau hộp thoại `<dialog>` (063); panel issue không có lớp phủ (112). Chiều cao control gọn `--control-h` (32px: nút, mục điều hướng; 008); segmented và nút trong hàng meta 28px.
- Mọi cặp chữ/nền đạt 4.5:1 ở cả hai theme. Viền ô nhập `--border-strong` đạt 3:1.
