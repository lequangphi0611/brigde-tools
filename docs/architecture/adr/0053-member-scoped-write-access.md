# ADR-0053: Mức truy cập `scoped`: member ghi dữ liệu dùng chung trong phạm vi board được cấp

- Trạng thái: Proposed (2026-12-16, story 116)
- Ngày: 2026-12-16
- Liên quan: story 116 (`docs/features/116-member-translate/spec.md`, D-1); epic `docs/product/epics/member-self-serve.md` (QĐ 2, mục 5, mục 8 "ADR B"); ADR-0031 (quyền theo tool/project, mức `read`/`self`/`write`, `adminOnly`), ADR-0017 (metadata `{ tool, access }`, `GET ⇔ read`); story 031 (chế độ chỉ xem của member); story sau dùng lại: 117 (mở URL / Tải nội dung), 118, 119, 120a, 120b

## Bối cảnh
- ADR-0031 quyết định 4: `write` = đổi dữ liệu dùng chung, **chỉ admin**; luật nằm ở router (`decideRouteAccess`), không ở từng route. 031 dựng "chế độ chỉ xem" của member trên luật này (web ẩn thao tác ghi, server 403).
- Epic member-self-serve QĐ 2 (user chốt): member có translator được Dịch ngay / Dịch lại, mở issue bằng URL, Tải nội dung, sau đó thêm/gỡ board, **chỉ trong board được xem**; vẫn không xem Hàng đợi, không huỷ job (061). Đây là ghi dữ liệu dùng chung (job, nội dung issue), không phải thiết lập riêng (`self`).
- Phạm vi board của người gọi đã tới tool qua `projectScopeOf(c)` (ADR-0031 quyết định 6); router không biết issue nào thuộc board nào (Tracking).

## Các lựa chọn
1. **Mức mới `scoped`** trong `ApiAccess`: member có tool được gọi; handler bắt buộc kiểm phạm vi bằng `projectScopeOf(c)`; ngoài phạm vi = không tồn tại.
2. **Cờ `memberWrite: true` trên route `write`**: cùng hiệu quả nhưng lặp mẫu `adminOnly` theo chiều ngược, dễ đọc nhầm "`write` chỉ admin"; tín hiệu đẩy và bảng route phải xét thêm một cờ.
3. **Hạ các route đó xuống `self`**: sai nghĩa (`self` chỉ chạm dữ liệu của chính người gọi, tín hiệu đẩy chỉ tới kết nối của họ, ADR-0031 quyết định 4, 052).
4. **Kiểm phạm vi trong cổng phân quyền** (router đọc issue/board): cổng nền tảng phải biết Tracking, trái ADR-0028.

## Quyết định
1. **Lựa chọn 1.** `ApiAccess = "read" | "self" | "scoped" | "write"`. `scoped` = ghi dữ liệu dùng chung **trong phạm vi project được cấp** của tool.
2. Ràng buộc đăng ký (`createApiRouter` ném lỗi): `scoped` không bao giờ `GET`; không đi với `adminOnly`, `public`; chỉ cho tool thuộc danh mục cấp được có `scope: "project"` (hôm nay `translator`), không cho `app`, `admin` hay tool `scope: "none"`. Như `write`: bắt buộc JSON (415), nhận `maxBodyBytes`/`bodyOptional`.
3. `decideRouteAccess`: admin (`full`) → `allow`; member có quyền tool → `allow`; còn lại → `forbidden`. Thứ tự `401 → 403 → 415 → handler` giữ.
4. **Handler `scoped` phải kiểm phạm vi** bằng `projectScopeOf(c)` trước khi ghi; issue/board ngoài phạm vi trả đúng như không tồn tại (cùng mã 404 của route, như 031). Router không kiểm được thân handler: giữ bằng quy ước, review và e2e "ngoài phạm vi" cho từng route `scoped` (như `self` ở ADR-0031).
5. Tín hiệu đẩy (052): `scoped` 2xx như `write` (mọi chủ đề của tool; trạm lọc theo người nhận).
6. 116 chuyển đúng một route: `POST /api/issues/:id/translate-now`. Các route ghi khác giữ `write` cho tới story của chúng (117: `open-by-url`, `load`; 118+: thêm/gỡ board, sửa quy tắc đóng). Route vận hành (huỷ, dừng, tạm dừng, dịch lại ở Hàng đợi, Theo dõi lại, kiểm môi trường) giữ `write` (061, epic mục 4).

## Hệ quả
- (+) "Member chỉ xem" (platform GATE 1, 031) được đảo có chủ ý, theo từng route, không đổi luật cho route khác; thêm route ghi cho member là đổi một dòng khai báo + kiểm phạm vi trong handler.
- (+) Bảng route (`api-route.test.ts`) cho biết ngay route nào member ghi được.
- (−) Quên kiểm phạm vi trong handler `scoped` là lỗ quyền (member ghi vào board không được cấp); không có máy kiểm tự động, chỉ review + e2e. Ghi chú bắt buộc trong `apps/app/src/CLAUDE.md` khi implement.
- (−) Thêm một giá trị cho mọi nơi `switch` theo `ApiAccess` (router, cổng, tín hiệu, test bảng route).
- e2e đã khoá khẳng định member bị 403 ở `translate-now` phải re-lock (030 AC-19, 032 AC-13; epic mục 9).

## Để mở
- Có nên đưa kiểm phạm vi vào một helper đăng ký route (`api.scopedRoute(…, (c, scope) => …)`) để không quên: chốt khi 117 thêm route `scoped` thứ hai.
