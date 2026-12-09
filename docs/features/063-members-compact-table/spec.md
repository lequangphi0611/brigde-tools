# 063 — Màn Thành viên dạng bảng gọn: một hàng mỗi người, thao tác qua menu ⋯ và hộp thoại

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); màn Thành viên của khu Quản trị (tool hệ thống `admin`, 058/033)
- Context: **Identity & Access** (chỉ phần web `apps/app/web/src/app/admin/members/` + primitive mới trong `apps/app/web/src/shared/ui/`). Server, API, harness, migration **không đổi**.
- Cần UI: **có** (màn `/admin/members` đổi bố cục: bảng, menu ⋯, hộp thoại, thẻ ở 720px; mục UI chờ bước design, xem "Yêu cầu cho designer")

> **Nguồn:** dòng 063 của `docs/product/roadmap.md` và `docs/product/epics/platform.md` (thêm 2026-12-09 sau khi user xem ảnh 033): "Màn Thành viên dạng bảng gọn: mỗi người một dòng (Username · Trạng thái · Quyền · Vào qua · Đăng nhập cuối · ⋯), thao tác qua menu ⋯, sửa quyền/khoá/đặt lại/sửa username mở trong panel hoặc hộp thoại, 720px chuyển thẻ; chừa chỗ cho nút nâng/hạ admin của 062; relock e2e 033". Phụ thuộc 033 ✅. 062 phụ thuộc 063.
>
> **Đã chốt (không hỏi lại):** hướng A (bảng gọn) do user chọn; hành vi nghiệp vụ, API, mã lỗi, log của 033 giữ nguyên; giữ mọi copy đã duyệt ở 033 (mục "UI (GATE 2)" của `docs/features/033-admin-members/spec.md`) trừ chỗ bố cục buộc đổi (liệt kê ở D-7); giữ các phần thêm đã duyệt của 033 (mật khẩu tạm hiện một lần + chặn thao tác tới khi Xong, state theo id member; nhắc link nguồn khi khoá; tải lại khi focus; lỗi tại hàng; câu "không bị đăng xuất"; "Đã khoá" tông trung tính); user đã đồng ý sửa và relock `e2e/specs/033-admin-members.spec.ts` cho thay đổi tương tác này; thứ tự hàng theo `id` tăng dần, không lọc.

## User story
Là admin chạy Bridge Tools, tôi muốn màn Thành viên hiện mỗi người trên một hàng của bảng (username, trạng thái, quyền, vào qua, đăng nhập cuối) và gom thao tác vào menu ⋯ của hàng, để lướt nhanh 15–20 tài khoản mà không bị bốn nút lặp lại trên mỗi người làm rối, và vẫn làm đủ các thao tác của 033 bằng chuột hoặc bàn phím.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** Chỉ đổi trình bày và cách mở thao tác của 033; không thêm hành vi nghiệp vụ. 062 dựa vào 063 để chỉ thêm mục menu "Nâng lên admin / Hạ xuống thành viên".
2. **Cỡ: M, sát dưới một ngày.** Việc: hai primitive dùng chung (menu nút, hộp thoại) + logic phím thuần + bảng/thẻ + đưa bốn vùng thao tác và kết quả mật khẩu tạm vào hộp thoại + sửa e2e 033 + e2e mới 063. Không có server. Không cần tách.
3. **Panel phải hay hộp thoại → đề xuất hộp thoại modal** (Câu hỏi 1). Lý do: (a) bốn thao tác đều ngắn, tập trung, hai cái là xác nhận, bản chất modal; (b) panel trượt phải đã mang nghĩa "đọc issue" (027, ADR-0025), dùng lại cho biểu mẫu quản trị làm lẫn hai mẫu; (c) một mẫu duy nhất cho bốn thao tác + kết quả mật khẩu tạm + (062) xác nhận nâng/hạ admin: một cơ chế focus, một cơ chế Escape; (d) ở 720px panel phải cũng thành gần toàn màn, không còn lợi thế "vẫn thấy danh sách"; (e) mật khẩu tạm cần chặn thao tác khác cho tới khi Xong: modal làm đúng điều đó mà không cần vô hiệu từng nút.
4. **Hộp thoại và menu phải nằm trong DOM của `member-row`** (không portal ra `body`). Đây là điều kiện để e2e đã khoá 033 (định vị bằng `row(page, username).getByTestId(...)`) chỉ cần thêm bước "mở menu". Cách làm đề xuất: `<dialog>` gốc của trình duyệt mở bằng `showModal()` (lớp top layer: hiện trên cùng, phần còn lại của trang thành inert, Escape sinh sự kiện `cancel`) đặt trong ô cuối của hàng. Khác mẫu `IssuePanel` (portal + `#root` `inert`); ghi lý do ở `apps/app/web/CLAUDE.md` khi implement. Không cần ADR (đổi lại dễ: chỉ web, không hợp đồng ngoài ngoài testid).
5. **Rủi ro của `<dialog>` gốc (Cần kiểm chứng):** Chrome/Edge có cơ chế chống "kẹt hộp thoại": huỷ `cancel` chỉ có hiệu lực khi có thao tác người dùng giữa hai lần Escape; Escape lần hai có thể đóng hộp dù đã `preventDefault`. Với hộp mật khẩu tạm, việc đóng ngoài ý muốn không được làm mất mật khẩu: mật khẩu vẫn nằm trong state theo id ở trang (như 033), hộp phải hiện lại (hoặc không đóng) cho tới khi bấm Xong (AC-9). Tab trong `<dialog>` modal có thể đi ra thanh trình duyệt rồi quay lại; yêu cầu là focus **không bao giờ** tới phần tử của trang nằm ngoài hộp (AC-8); nếu kiểm chứng thấy không đạt thì bẫy Tab bằng tay (dùng lại ý `trapTarget` của 027, chuyển hàm thuần xuống `shared/ui`).
6. **Thông tin phụ khi hàng chỉ còn một dòng** (số phiên, giờ khoá, "tạo dd/MM bởi X" của link nguồn): đề xuất một **dòng meta thứ hai trong chính ô** đó, chỉ khi có dữ liệu (khoá → "Khoá lúc …" dưới nhãn trạng thái; có phiên → "{n} phiên đang mở" dưới giờ đăng nhập; qua link → "tạo dd/MM bởi X" dưới "Link mời #N · Đang mời"). Vậy hàng tối đa hai dòng chữ, không có hàng nút. Không dùng tooltip/`title` cho thông tin này (không đọc được bằng bàn phím/cảm ứng). Phương án khác: ô đúng một dòng + mục menu "Chi tiết" mở hộp chỉ đọc (Câu hỏi 2).
7. **Số người lớn:** 15–20 tài khoản vừa một màn bảng; không phân trang, không sắp xếp theo cột, không lọc (giữ 033 Câu hỏi 12). Tiêu đề cột không bấm được. Chữ quyền dài (nhiều project) được xuống dòng trong ô, không cắt bằng dấu "…" (e2e 033 AC-17 kiểm chữ trong `member-access`; cắt bằng CSS vẫn qua e2e nhưng người dùng không đọc được đủ) (Câu hỏi 3).
8. **720px → thẻ:** đề xuất **cùng một DOM** (bảng) đổi trình bày bằng CSS (`display: block/grid` cho `tr`/`td`, ẩn `thead`, mỗi ô có nhãn hiện bằng CSS), không vẽ hai cây DOM (hai cây làm testid trùng, e2e bắt nhầm). Cần kiểm chứng: Chromium có giữ ngữ nghĩa bảng khi đổi `display` không; nếu không, đặt `role="table|row|columnheader|cell"` tường minh.
9. **Menu bị cắt:** menu nằm trong ô cuối, định vị tuyệt đối; khung bao bảng không được `overflow: hidden/auto` (hoặc dùng Popover API cho menu: top layer, vẫn trong DOM của hàng). Hàng cuối: menu lật lên trên nếu thiếu chỗ (designer chốt). AC-10 kiểm menu nằm trong viewport ở 720px.
10. **Tải lại khi focus (033) với menu/hộp đang mở:** hàng phải `key` theo `member.id`, state menu/hộp thoại ở hàng (hoặc ở trang theo id) để danh sách tải lại không đóng hộp, không xoá lựa chọn chưa lưu trong Sửa quyền (AC-11). Hộp thoại đọc dữ liệu member mới nhất theo id.
11. **Chừa chỗ cho 062:** danh sách mục menu do một hàm thuần `memberMenu(member)` trả (nhóm + thứ tự), thay `rowActions` của 033. 062 chỉ thêm mục vào nhóm "vai trò" và một hộp xác nhận dùng primitive hộp thoại. Không vẽ trước mục 062 (không mục bị vô hiệu "sắp có").
12. **E2E:** chỉ `e2e/specs/033-admin-members.spec.ts` chạm màn này (grep `member-row`, `admin/members`, `nav-admin-members` trên `e2e/specs/`). Sidebar không đổi → 008 AC-31/32, 048 AC-24, 049 AC-2, 058 không bị ảnh hưởng (xem "E2E đã khoá: ảnh hưởng").

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Bảng
- `table[data-testid=member-list]` (thay `ul`), `caption` sr-only "Thành viên", `thead` năm cột có chữ + cột cuối tiêu đề sr-only "Thao tác"; `tbody` mỗi tài khoản một `tr[data-testid=member-row]` giữ `data-member-id`, `data-role`, `data-status`; `key` theo id.
- Ô và testid giữ của 033:
  - **Username**: `member-username` (id dùng cho `aria-describedby`), chip `member-self`, vai trò `member-role` ("Admin" / "Thành viên") cùng dòng dạng `t-meta`.
  - **Trạng thái**: `member-status` (nhãn chữ như 033); dòng meta `member-locked-at` "Khoá lúc {formatTime}" khi khoá.
  - **Quyền**: `member-access` ("Mọi quyền" / "Issue Translator · {project}, …" / "Chưa được cấp tool nào"), xuống dòng khi dài.
  - **Vào qua**: `member-source` = "Link mời #{N} · {Đang mời|Đã dừng|Hết hạn}" hoặc "Không qua link mời"; dòng meta `member-source-detail` "tạo {dd/MM} bởi {username}".
  - **Đăng nhập cuối**: `member-last-login` = `formatTime` hoặc "Chưa đăng nhập"; dòng meta `member-sessions` "{n} phiên đang mở" chỉ khi n > 0.
  - **Thao tác**: nút `member-actions` (⋯).
- Lỗi tại hàng `member-row-error` (`role="alert"`) vẫn nằm trong `member-row` (dưới ô Username, chỉ khi có lỗi).
- `member-list-only-self`, `member-list-loading`, `member-list-error`, `member-list-retry` giữ nguyên vị trí và copy.

### D-2. Menu ⋯ (primitive `shared/ui/MenuButton.tsx` + logic phím thuần `shared/ui/menu-keys.ts`)
- Nút `member-actions`: `IconButton` nhãn truy cập "Thao tác cho {username}", `aria-haspopup="menu"`, `aria-expanded`, `aria-controls` → menu.
- Menu `member-actions-menu`: `role="menu"`, `aria-labelledby` nút; mục `role="menuitem"` (link dùng `a[role=menuitem]`), nhóm cách bằng `role="separator"`; nằm trong DOM của `member-row`; mỗi lúc tối đa một menu mở trên trang.
- Mục và testid (giữ testid nút của 033 cho mục menu): `member-edit-access` "Sửa quyền", `member-edit-username` "Sửa username", `member-reset-password` "Đặt lại mật khẩu", `member-lock` "Khoá tài khoản" | `member-unlock` "Mở khoá", `member-self-account` "Đổi mật khẩu của bạn" (link `/account`, chỉ hàng của mình).
- Thứ tự/nhóm (`memberMenu`): nhóm "sửa" [Sửa quyền, Sửa username] → (062: nhóm "vai trò" [Nâng lên admin | Hạ xuống thành viên]) → nhóm "truy cập" [Đặt lại mật khẩu, Khoá tài khoản | Mở khoá]. Hàng của mình: [Sửa username, Đổi mật khẩu của bạn]. Hàng admin khác: [Sửa username]. Quyền hiện mục giữ đúng luật `rowActions` của 033.
- Bàn phím (WAI-ARIA menu button): trên nút, Enter/Space/↓ mở và focus mục đầu, ↑ mở và focus mục cuối; trong menu ↓/↑ đi vòng, Home/End, Enter/Space chọn, Escape đóng và trả focus về nút ⋯, Tab đóng menu (focus đi tiếp tự nhiên). Chuột: bấm ra ngoài đóng menu; mở menu hàng khác đóng menu đang mở.
- Chọn mục: đóng menu; mục có hộp thoại thì mở hộp (D-3); "Mở khoá" gọi API ngay như 033 (không xác nhận), xong thì focus về nút ⋯ và vùng `role="status"` sr-only `member-actions-status` đọc "Đã mở khoá tài khoản {u}."; lỗi → `member-row-error` như 033.

### D-3. Hộp thoại (primitive `shared/ui/Dialog.tsx`, `<dialog>` + `showModal()`)
- Bốn hộp + hộp kết quả, testid gốc giữ của 033, đặt trên chính phần tử `dialog`: `member-access-editor`, `member-username-editor`, `member-lock-group`, `member-reset-group`, `member-temp-password-result`. Ruột (bộ chọn, ô, nút, lỗi, nhắc link, ghi chú) giữ testid, copy và hành vi của 033.
- `aria-labelledby` → tiêu đề hộp (copy tiêu đề vùng của 033, vd. "Sửa quyền của {u}"); `aria-describedby` → câu giải thích chính nếu có.
- Focus khi mở: Sửa username → ô `member-username-input`; Sửa quyền → checkbox đầu tiên (hoặc nút Huỷ khi danh mục đang tải/lỗi); Khoá, Đặt lại → nút Huỷ (giữ 033: tránh xác nhận nhầm bằng Enter); kết quả mật khẩu tạm → nút Sao chép.
- Đóng: Huỷ hoặc Escape (trừ hộp kết quả); bấm nền **không** đóng (tránh mất lựa chọn chưa lưu). Khi đóng (mọi lý do), focus về nút ⋯ của hàng đó; hàng không còn (404) → focus về `h1`.
- Lưu thành công → đóng hộp (như 033). Lỗi riêng của hộp (`member-access-error`, `member-username-error`) → hộp giữ mở, hiện lỗi trong hộp. Lỗi của hàng (404/409 `cannot_target_self`/`target_is_admin`, khoá/đặt lại thất bại) → đóng hộp, hiện `member-row-error`, tải lại danh sách (như 033).
- **Đặt lại mật khẩu:** xác nhận thành công → hộp xác nhận đóng, hộp kết quả `member-temp-password-result` mở ngay (cùng vị trí), focus nút Sao chép. Hộp kết quả: Escape không đóng; nếu trình duyệt vẫn đóng (D-Phản biện 5) thì hộp hiện lại ngay vì mật khẩu còn trong state theo id; chỉ Xong (`member-temp-password-done`) xoá mật khẩu và đóng. Trong khi hộp kết quả mở, phần còn lại của trang inert (thay cho "vô hiệu nút hàng" của 033). Rời trang → mất như 033.
- Mỗi lúc tối đa một hộp mở trên trang.

### D-4. 720px: thẻ
- Dưới ngưỡng hẹp (cùng ngưỡng 720px các spec trước dùng; designer chốt điểm gãy), `thead` ẩn, mỗi `member-row` thành thẻ: đầu thẻ username + chip + vai trò + nút ⋯ ở góc phải; dưới là các cặp nhãn–giá trị "Trạng thái", "Quyền", "Vào qua", "Đăng nhập cuối" (nhãn bằng CSS/`data-label` hoặc phần tử chỉ hiện ở chế độ thẻ; e2e không dựa vào nhãn).
- Trang không cuộn ngang; menu và hộp thoại nằm trọn trong viewport (hộp rộng tối đa viewport trừ lề).

### D-5. Logic thuần (`member-logic.ts`)
- `memberMenu(member)` thay `rowActions` (D-2), trả nhóm có thứ tự; test bảng.
- Nhãn ô: `sourceCell(source)` → `{ main, detail | null }`; `lastLoginCell(iso)`; `sessionsCell(n)` → chuỗi | null; `lockedAtLabel` giữ.
- `shared/ui/menu-keys.ts`: `menuKeyAction(key, index, count)` → `{ focus: number } | "close" | "select" | "close-tab" | null`; test bảng.

### D-6. Không đổi
Server, `/api/admin/members*`, DTO, use case, log, harness, migration, sidebar (`nav-admin-members`), `/login` (`account_locked`), trang chưa được cấp quyền cho member, `GrantPicker` (058 giữ DOM/testid).

### D-7. Copy đổi do bố cục (phần còn lại giữ nguyên 033)
| Chỗ | 033 | 063 |
|---|---|---|
| Tiêu đề cột | (không có) | Username · Trạng thái · Quyền · Vào qua · Đăng nhập cuối · (sr-only) Thao tác |
| Nút ⋯ (nhãn truy cập) | (không có) | Thao tác cho {u} |
| Ô Vào qua | Vào qua Link mời #{N} · tạo {dd/MM} bởi {X} · {trạng thái} | Link mời #{N} · {trạng thái}; dòng meta: tạo {dd/MM} bởi {X} · Không qua link mời |
| Ô Đăng nhập cuối | Đăng nhập lần cuối {t} · Chưa đăng nhập | {t} · Chưa đăng nhập |
| Phiên | {n} phiên đang mở · Không có phiên nào | {n} phiên đang mở (bỏ dòng khi 0) |
| Hàng của bạn | Đổi mật khẩu của bạn ở trang Tài khoản. | mục menu "Đổi mật khẩu của bạn" |
| Mở khoá xong (sr-only) | (không có) | Đã mở khoá tài khoản {u}. |
| Nhãn thẻ 720px | (không có) | Trạng thái · Quyền · Vào qua · Đăng nhập cuối |

## Yêu cầu cho designer (mục UI để trống tới GATE 2)
Màn và state cần vẽ (testid ở D-1…D-3 là hợp đồng cho e2e-writer; designer được đổi tên mới trước GATE 2, **không** đổi testid giữ từ 033):
1. **Bảng chính** 1280px, sáng: 3–5 hàng gồm admin (Bạn), member đang hoạt động có phiên, member qua link (Đang mời), member chờ đổi mật khẩu, member đã khoá (dòng "Khoá lúc"), member nhiều project (quyền xuống dòng). Độ rộng cột, căn chữ, hover hàng, chiều cao hàng (đề xuất ngưỡng kiểm e2e: ≤ 72px cho hàng hai dòng; designer chốt số).
2. **Menu ⋯** mở trên: hàng member đang hoạt động, hàng member đã khoá (Mở khoá), hàng của bạn (Sửa username + Đổi mật khẩu của bạn); focus-visible trên mục; hàng cuối bảng (menu lật lên); vị trí chừa cho nhóm 062 (chỉ ghi chú, không vẽ mục).
3. **Hộp thoại**: Sửa quyền (thường, đang tải danh mục, lỗi danh mục, không có project đang theo dõi, project đã thôi theo dõi, lỗi lưu), Sửa username (thường, của mình, lỗi `username_taken`, `invalid_username`), Khoá (có/không nhắc link nguồn), Đặt lại (thường, đang khoá), Kết quả mật khẩu tạm (Đã sao chép, dự phòng Ctrl+C). Kích thước, nền phủ (`--overlay` nếu có trong token), tiêu đề, vị trí nút.
4. **Lỗi tại hàng** (`member-row-error`) trong bảng.
5. **State danh sách**: đang tải, lỗi + Thử lại, chỉ có mình admin (giữ 033).
6. **720px**: thẻ, menu mở trong thẻ, hộp thoại ở 720px. **Dark**: bảng, menu, hộp thoại.
7. Kiểm token: menu nổi (bóng/viền), hộp thoại; thiếu token thì thêm vào `tokens.json` (không mã màu trong component).

## UI (GATE 2, user duyệt 2026-12-09)

Canvas: https://claude.ai/artifact/36SxkcfbpZCdweR8CtwmG7 (18 artboard: Main, Menu-Open, Menu-Variants, Menu-LastRow, RowError, Dlg-Access, Dlg-Access-States, Dlg-Username, Dlg-Lock-Reset, Dlg-TempPassword, Loading, LoadError, OnlySelf, Narrow, Narrow-Menu, Narrow-Dialog, Dark, Dark-Dialog). Copy theo D-7 + 033; testid theo D-1…D-3, không thêm.

- **Bảng 1280:** `table-layout:fixed`, hết bề rộng trang (bỏ giới hạn 880px). Cột Username 176 · Trạng thái 156 · Quyền co giãn · Vào qua 176 · Đăng nhập cuối 140 · ⋯ 48. Tiêu đề `t-label` `--ink-muted`, kẻ dưới `--border`; ô padding `--space-2`×`--space-3`, kẻ hàng `--border-subtle`, hover/menu mở nền `--surface-1`. Dòng 1: tên `t-body-strong` + chip "Bạn" (`--ai-soft`/`--ai`), nhãn trạng thái `t-label`, giá trị `t-meta` `--ink`. Dòng 2 (chỉ khi có dữ liệu, `t-meta` `--ink-muted`): **vai trò dưới tên** (lệch D-1, đã duyệt), "Khoá lúc …", "tạo … bởi …", "{n} phiên đang mở". Quyền xuống dòng, không cắt; tiền tố "Issue Translator ·" muted.
- **Ngưỡng AC-4:** `member-row` ≤ **64px** ở 1280×800 với dữ liệu e2e (đo 59px); hàng có `member-row-error` hoặc quyền rất dài ngoài assert.
- **Menu ⋯:** nút 32×32 icon ba chấm `--ink-muted`, `aria-expanded=true` nền `--surface-2`; menu tuyệt đối dưới nút căn phải, min 208px, nền `--bg`, viền `--border`, `--radius-md`, `--shadow-popover`, padding `--space-1`; mục 32px `t-ui`, focus nền `--surface-2` + viền 2px `--ai`; separator 1px `--border-subtle` giữa nhóm; hàng cuối lật lên. Nút ⋯ `id="member-{id}-actions"`, `aria-controls="member-{id}-menu"`; menu `aria-labelledby` nút; mục `role="menuitem"`, `tabindex="-1"`.
- **Hộp thoại:** `<dialog>` 480px (Sửa quyền 560px), tối đa viewport − 32px; padding `--space-6`, `--radius-lg`, viền `--border`, không bóng; tiêu đề `t-title-section` (dùng lại tiêu đề vùng 033); nút căn phải, primary trước, **Huỷ secondary** (đổi từ ghost, đã duyệt); nền phủ `--scrim` (bấm nền không đóng — sửa mô tả `usage` của `--scrim` trong `tokens.json` rồi `pnpm tokens`). `aria-labelledby="member-{id}-dlg-h"`; Khoá/Đặt lại/Mật khẩu tạm thêm `aria-describedby="member-{id}-dlg-d"`. Câu giải thích chính của Khoá/Đặt lại dùng `t-body`. `h1` `tabindex="-1"` nhận focus khi hàng không còn.
- **Lỗi tại hàng:** trong ô Username, `t-meta` `--status-failed` + icon cảnh báo; hàng được cao hơn 2 dòng.
- **720px:** cùng DOM, ẩn `thead`; `tr` thành thẻ (viền `--border`, `--radius-lg`, cách `--space-2`); đầu thẻ tên + vai trò, ⋯ góc phải; cặp nhãn–giá trị, cột nhãn 112px; menu thẻ cuối lật lên; hộp thoại viewport − 32px.
- **Dark:** chỉ đổi biến token.
- Cần kiểm trên Windows: font Segoe ở cột 156/140px ("Khoá lúc 09/12 10:15", "3 phiên đang mở").

## UI (nếu có, xem mục trên)
(Chờ bước design / GATE 2.)

## E2E đã khoá: ảnh hưởng

### Sửa `e2e/specs/033-admin-members.spec.ts` (user đã đồng ý; relock sau khi user duyệt)
Thêm helper `openActions(r: Locator)` = `r.getByTestId("member-actions").click()` (và chờ `r.getByTestId("member-actions-menu")` hiện).

| Test | Bước đổi |
|---|---|
| helper `editUsername` | thêm `openActions(r)` trước `member-edit-username`.click() (AC-21, AC-22 dùng qua helper) |
| AC-15 | (a) ba assert `toHaveCount(0)` trên hàng admin (`member-lock`, `member-reset-password`, `member-edit-access`) đang qua "vô nghĩa" khi menu đóng → mở `openActions(admin)` trước, giữ ba assert, thêm `expect(admin.getByTestId("member-edit-username")).toBeVisible()`, rồi `page.keyboard.press("Escape")`. (b) `member-last-login` của link-user: bỏ `toContainText("Đăng nhập lần cuối")` (ô không còn chữ dẫn), thay bằng `toContainText(/\d{2}:\d{2}/)`; giữ `not.toContainText("Chưa đăng nhập")`. Các assert `member-source` giữ nguyên ("Link mời #id", "Đang mời", "Không qua link mời") |
| AC-16 | không đổi |
| AC-17 | thêm `openActions(m)` trước hai lần `member-edit-access`.click(); phần còn lại (editor trong hàng, save) giữ nguyên |
| AC-18 | thêm `openActions(m)` trước `member-lock`.click() và trước `member-unlock`.click() |
| AC-19 | thêm `openActions(l)` trước `member-lock` của link-user và `openActions(m)` trước `member-lock` của Octo-Cat |
| AC-20 | thêm `openActions(m)` trước `member-reset-password`.click(); `member-temp-password`, `member-temp-password-done` vẫn trong hàng (hộp kết quả nằm trong DOM của hàng) |
| AC-21 | sau assert lỗi `username_taken` (hộp Sửa username của octo-dog vẫn mở, modal), thêm `await dog.getByTestId("member-username-cancel").click()` trước khi sửa username của fake-user |
| AC-22 | không đổi thân test (chỉ qua helper); hộp lỗi ở P1 còn mở không chặn assert `toHaveCount` |
| AC-23 | không đổi |

Nếu implementer buộc phải đặt hộp thoại/menu ngoài DOM của hàng (portal) thì mọi locator `m.getByTestId("member-…-editor|group|temp-password…")` phải đổi sang mức trang: dừng và báo, không tự sửa e2e.

### Spec khác
- **008 AC-31/32, 048 AC-24, 049 AC-2**: sidebar không đổi → không ảnh hưởng. Chạy lại để chắc (AC-14).
- **058**: `GrantPicker` và testid `invite-*` không đổi; AccessEditor chỉ đổi vỏ (vùng → hộp thoại). Chạy lại.
- **029, 030, 059, 060, 061**: không chạm. Không spec nào khác chứa `member-row`/`admin/members`.

## Acceptance criteria
Dữ liệu chung e2e như 033: sau `reset` có admin `fake-user`; T0 = `2026-12-10T01:00:00Z`; hai project (`twoProjects`); member M "Octo-Cat" (translator `org:fake/1`); member L qua link (`seedMemberL`); member N "other-user". Copy trong AC e2e là tạm (chốt ở design); `data-testid`, role ARIA, URL là hợp đồng.

```gherkin
Scenario: AC-1 Mục menu theo hàng (logic thuần memberMenu)
  Then member đang hoạt động / chờ đổi mật khẩu → [[edit-access, edit-username], [reset-password, lock]]
  And member đã khoá → [[edit-access, edit-username], [reset-password, unlock]]
  And hàng của mình (admin) → [[edit-username, self-account]]
  And admin khác → [[edit-username]]
  And không hàng nào có cả lock và unlock; mục hiện khớp luật rowActions của 033 (AC-14 của 033 giữ xanh hoặc chuyển sang memberMenu)

Scenario: AC-2 Phím của menu (logic thuần menuKeyAction)
  Given menu 4 mục, focus ở mục i
  Then ArrowDown → i+1 (mục cuối → mục đầu); ArrowUp → i-1 (mục đầu → mục cuối); Home → 0; End → 3
  And Escape → close; Tab / Shift+Tab → close-tab; Enter / Space → select; phím khác → null
  And trên nút ⋯: Enter / Space / ArrowDown → mở + focus 0; ArrowUp → mở + focus mục cuối

Scenario: AC-3 Nhãn ô (logic thuần)
  Then sourceCell(null) → { main "Không qua link mời", detail null }
  And sourceCell(link #3 tạo 05/12 bởi fake-user, active) → { main "Link mời #3 · Đang mời", detail "tạo 05/12 bởi fake-user" }; stopped → "Đã dừng"; expired → "Hết hạn"
  And lastLoginCell(null) → "Chưa đăng nhập"; lastLoginCell(iso) → formatTime(iso)
  And sessionsCell(0) → null; sessionsCell(2) → "2 phiên đang mở"

Scenario: AC-4 E2E: bảng một hàng mỗi người
  Given member M có 1 phiên (harness.createSession), member L qua link, member K đã khoá (khoá qua API admin)
  When admin mở /admin/members ở viewport 1280×800
  Then member-list là bảng có các columnheader "Username", "Trạng thái", "Quyền", "Vào qua", "Đăng nhập cuối" và một columnheader tên "Thao tác"
  And có 4 member-row theo thứ tự fake-user, Octo-Cat, link-user, K (id tăng dần)
  And mỗi member-row có đúng một member-actions (aria-haspopup="menu", aria-expanded="false", tên truy cập chứa username của hàng) và không có button nào khác hiển thị
  And member-sessions của Octo-Cat chứa "1 phiên đang mở"; hàng không có phiên không có member-sessions
  And hàng K có member-locked-at chứa "Khoá lúc"; member-source-detail của link-user chứa "bởi fake-user"
  And mỗi member-row cao không quá ngưỡng chốt ở design (đề xuất 72px)

Scenario: AC-5 E2E: mục menu theo hàng
  When admin mở member-actions của fake-user
  Then member-actions-menu (role menu) hiện với đúng các menuitem member-edit-username và member-self-account (href /account)
  When admin mở member-actions của Octo-Cat
  Then menu của fake-user đóng (chỉ một member-actions-menu hiện trên trang)
  And menuitem theo thứ tự: member-edit-access, member-edit-username, member-reset-password, member-lock; không có member-unlock
  And với K (đã khoá): có member-unlock, không có member-lock

Scenario: AC-6 E2E: menu bằng bàn phím
  Given focus ở member-actions của Octo-Cat
  When nhấn Enter
  Then member-actions-menu hiện, aria-expanded="true", focus ở menuitem đầu (member-edit-access)
  When nhấn ArrowDown rồi ArrowUp rồi ArrowUp
  Then focus lần lượt ở member-edit-username, member-edit-access, member-lock (đi vòng)
  When nhấn Escape
  Then menu đóng, aria-expanded="false", focus ở member-actions của Octo-Cat
  When mở lại menu bằng ArrowDown rồi nhấn Tab
  Then menu đóng
  When mở menu bằng chuột rồi bấm vào h1 của trang
  Then menu đóng

Scenario: AC-7 E2E: hộp thoại mở từ menu, Escape và trả focus
  When admin mở menu của Octo-Cat bằng bàn phím và chọn member-edit-username bằng Enter
  Then member-username-editor là hộp thoại modal (role dialog, aria-modal hoặc :modal) có tên truy cập "Sửa username của Octo-Cat", nằm trong member-row của Octo-Cat
  And focus ở member-username-input
  When nhấn Escape
  Then hộp đóng, username không đổi, focus ở member-actions của Octo-Cat
  When mở member-lock của Octo-Cat từ menu
  Then focus ở member-lock-cancel
  When bấm member-lock-cancel
  Then hộp đóng, data-status vẫn "active", focus ở member-actions của Octo-Cat

Scenario: AC-8 E2E: focus không thoát khỏi hộp thoại
  Given hộp member-access-editor của Octo-Cat đang mở
  When nhấn Tab liên tiếp (số lần = số phần tử focus được trong hộp + 2), và Shift+Tab tương tự
  Then sau mỗi lần nhấn, phần tử đang focus hoặc nằm trong hộp, hoặc là body/không thuộc trang (không bao giờ là phần tử của trang ngoài hộp: sidebar, member-actions hàng khác)
  And bấm vào nền ngoài hộp không đóng hộp, lựa chọn chưa lưu giữ nguyên

Scenario: AC-9 E2E: mật khẩu tạm không mất cho tới khi Xong
  When admin đặt lại mật khẩu Octo-Cat qua menu và xác nhận
  Then member-temp-password-result là hộp thoại modal, member-temp-password có giá trị dạng xxxx-xxxx-xxxx-xxxx, focus ở member-temp-password-copy
  When nhấn Escape hai lần (không thao tác gì giữa hai lần)
  Then member-temp-password vẫn hiện với cùng giá trị
  When bấm member-temp-password-done
  Then hộp đóng, không còn member-temp-password trên trang, focus ở member-actions của Octo-Cat

Scenario: AC-10 E2E: 720px chuyển thẻ
  Given viewport 720×900, member M và member L
  When admin mở /admin/members
  Then không có columnheader nào hiển thị, trang không cuộn ngang (scrollWidth ≤ clientWidth của tài liệu)
  And mỗi member-row rộng bằng member-list (sai số 2px), member-actions của mỗi hàng nằm trong viewport
  And thẻ của Octo-Cat hiện các nhãn "Trạng thái", "Quyền", "Vào qua", "Đăng nhập cuối" cùng giá trị
  When mở member-actions của hàng cuối
  Then member-actions-menu nằm trọn trong viewport
  When chọn member-edit-access
  Then member-access-editor nằm trọn trong viewport theo chiều ngang

Scenario: AC-11 E2E: tải lại danh sách không đóng hộp, không mất lựa chọn
  Given hộp member-access-editor của Octo-Cat đang mở, admin đã bỏ chọn "Fake Project" (chưa lưu)
  When danh sách tải lại (phát sự kiện visibilitychange / focus cửa sổ để TanStack Query refetch; harness đổi username N qua API để dữ liệu khác đi)
  Then hàng other-user đã đổi tên trên bảng, hộp vẫn mở và "Fake Project" vẫn bỏ chọn

Scenario: AC-12 E2E: mở khoá từ menu
  Given member K đã khoá
  When admin chọn member-unlock trong menu của K
  Then hàng data-status="active", không hộp thoại nào mở, focus ở member-actions của K
  And member-actions-status chứa "Đã mở khoá tài khoản" và username của K

Scenario: AC-13 E2E 033 sau khi sửa
  When chạy e2e/specs/033-admin-members.spec.ts đã sửa theo bảng "E2E đã khoá: ảnh hưởng"
  Then AC-15 … AC-23 của 033 xanh, hành vi nghiệp vụ assert giữ nguyên (chỉ thêm bước mở menu, đóng hộp lỗi, bỏ chữ dẫn "Đăng nhập lần cuối")

Scenario: AC-14 E2E đã khoá khác giữ nguyên
  When pnpm e2e
  Then mọi spec khác xanh mà không sửa (đặc biệt 008 AC-31/32, 048 AC-24, 049 AC-2, 058, 029, 060)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/web/src/app/admin/members/member-logic.test.ts` |
| AC-2 | unit | `apps/app/web/src/shared/ui/menu-keys.test.ts` |
| AC-3 | unit | `apps/app/web/src/app/admin/members/member-logic.test.ts` |
| AC-4 … AC-12 | e2e | `e2e/specs/063-members-compact-table.spec.ts` |
| AC-13 | e2e (sửa + relock) | `e2e/specs/033-admin-members.spec.ts` |
| AC-14 | e2e (toàn bộ) | `e2e/specs/**` |

## Tác động domain
- Thuật ngữ mới: không (menu, hộp thoại là thuật ngữ UI). Cập nhật mô tả **Màn Thành viên** trong `ubiquitous-language.md` (dạng bảng, thao tác qua menu ⋯ + hộp thoại, 063).
- Aggregate / invariant / event / port: không đổi.
- ADR: không (chỉ web, đảo lại được; lý do khác mẫu `IssuePanel` ghi ở `apps/app/web/CLAUDE.md`).

## Ngoài phạm vi
- Mục menu nâng/hạ admin và luật nhiều admin (062).
- Sắp xếp theo cột, lọc, tìm, phân trang (Câu hỏi 3).
- Mục "Chi tiết"/hộp chỉ đọc (trừ khi chọn phương án khác ở Câu hỏi 2).
- Đổi copy/hành vi của các thao tác ngoài bảng D-7; đổi API.
- Thay `IssuePanel` (027) sang primitive hộp thoại mới.
- Thao tác hàng loạt (chọn nhiều hàng).

## Câu hỏi mở
(User uỷ quyền cho orchestrator; mỗi câu kèm đề xuất mặc định.)
- [ ] **1. Panel phải hay hộp thoại?** **Đề xuất: hộp thoại modal** (`<dialog>` gốc, trong DOM của hàng) cho cả bốn thao tác + kết quả mật khẩu tạm (lý do: Phản biện 3, 4).
- [ ] **2. Thông tin phụ** (số phiên, giờ khoá, chi tiết link nguồn). **Đề xuất:** dòng meta thứ hai trong ô, chỉ khi có dữ liệu (hàng tối đa hai dòng). Phương án khác: một dòng cứng + mục menu "Chi tiết".
- [ ] **3. Sắp xếp/lọc khi đông người.** **Đề xuất:** không; giữ thứ tự `id`, tiêu đề cột không bấm được, quyền dài thì xuống dòng (không cắt "…").
- [ ] **4. Câu "Đổi mật khẩu của bạn ở trang Tài khoản."** **Đề xuất:** thành mục menu "Đổi mật khẩu của bạn" (link `/account`, giữ testid `member-self-account`) trên hàng của mình.
- [ ] **5. Escape / bấm nền.** **Đề xuất:** Escape đóng mọi hộp trừ hộp mật khẩu tạm; bấm nền không đóng hộp nào.
- [ ] **6. Primitive dùng chung.** **Đề xuất:** `MenuButton`, `Dialog`, `menu-keys` đặt ở `apps/app/web/src/shared/ui/` (062 và màn Link mời dùng lại được); không chuyển `IssuePanel` sang ở story này.
- [ ] **7. Phạm vi sửa e2e 033.** **Đề xuất:** đúng các bước ở bảng "E2E đã khoá: ảnh hưởng" + file mới `063-members-compact-table.spec.ts` cho hành vi mới; relock cả hai sau khi user duyệt.
- [ ] **8. Ngưỡng chiều cao hàng trong e2e (AC-4).** **Đề xuất:** 72px ở 1280px với dữ liệu mẫu; designer chốt số. Phương án khác: bỏ assert chiều cao, chỉ kiểm "không có button nào ngoài ⋯ trong hàng".

## Cần kiểm chứng
- `<dialog>.showModal()` trên Chromium của Playwright và Edge/Chrome trên Windows: Escape lần hai sau `preventDefault` ở `cancel` có đóng hộp không (CloseWatcher); Tab ở hộp modal có ra thanh trình duyệt không. Cách kiểm: e2e AC-8, AC-9 đỏ/xanh trước khi khoá; thử tay trên Edge ở bảng kiểm.
- Ngữ nghĩa bảng khi đổi `display` ở 720px trong Chromium (cây a11y: `page.accessibility`/`getByRole("row")`). Cách kiểm: e2e AC-10 dùng `getByRole`.
- TanStack Query (bản trong `apps/app/web`) refetch khi phát `visibilitychange` trên tài liệu đang `visible` (AC-11). Cách kiểm: đọc `focusManager` của bản đang dùng; nếu không, dùng `window` `focus`.
- Playwright `toHaveAccessibleName` cho `dialog` dùng `aria-labelledby` (AC-7).

## Kế hoạch implement
(Bước e2e-writer trước: sửa `033-admin-members.spec.ts` theo bảng ảnh hưởng + viết `063-members-compact-table.spec.ts` đỏ; user duyệt; `pnpm e2e:lock`. Implementer TDD, mỗi bước một commit, `pnpm test` xanh mỗi bước; không sửa `e2e/specs/**`.)
1. **Logic thuần:** `memberMenu`, `sourceCell`, `lastLoginCell`, `sessionsCell` trong `member-logic.ts` + test (AC-1, AC-3); bỏ `rowActions` (chuyển test 033 AC-14 sang `memberMenu`). `shared/ui/menu-keys.ts` + test (AC-2).
2. **Primitive:** `shared/ui/MenuButton.tsx` (+ CSS module, token) và `shared/ui/Dialog.tsx` (`<dialog>` + `showModal`, focus đầu, trả focus, `cancel` theo prop, không đóng khi bấm nền); thiếu token thì thêm vào `tokens.json` + `pnpm tokens`. `src/architecture.test.ts` xanh.
3. **Bảng:** `MembersPage` → `table`; `MemberRow` → `tr` với năm ô + ô ⋯ (D-1); menu (D-2), `member-actions-status`; state mở menu/hộp theo hàng, `key` theo id.
4. **Hộp thoại:** bọc `AccessEditor`, `UsernameEditor`, `LockConfirm`, `ResetConfirm`, `TempPasswordResult` bằng `Dialog` (testid gốc lên `dialog`), luồng đặt lại → kết quả, hộp kết quả không đóng bằng Escape và hiện lại nếu bị đóng (D-3). Chạy e2e 033 + 063.
5. **720px + dark:** CSS thẻ (D-4); chạy e2e 063 AC-10, 049 AC-2, 008 AC-32.
6. **Toàn bộ:** `pnpm e2e` (AC-13, AC-14).
7. **Docs:** `apps/app/web/CLAUDE.md` (cấu trúc `members/` mới, `shared/ui` có `MenuButton`/`Dialog`/`menu-keys`, lý do `<dialog>` trong DOM thay vì portal), mục UI spec 033 ghi "bố cục thay bởi 063", `ubiquitous-language.md` bỏ chữ draft nếu có, roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 14 AC (3 unit, 9 e2e mới ở `063-members-compact-table.spec.ts`, 1 sửa + relock 033, 1 toàn bộ), Cần UI: có. Đề xuất hộp thoại `<dialog>` modal trong DOM của hàng (giữ locator theo hàng của e2e 033), menu ⋯ theo mẫu WAI-ARIA menu button, thông tin phụ ở dòng meta thứ hai, 720px cùng DOM đổi CSS. Chỉ web; không ADR. 8 câu hỏi mở kèm đề xuất |
| GATE 1 | 2026-12-09 | Orchestrator duyệt (uỷ quyền; user đã chọn hướng A "bảng gọn + menu ⋯", làm trước 062). Q1 hộp thoại modal `<dialog>` trong DOM của hàng (không panel phải); Q2 dòng meta thứ hai trong ô, chỉ khi có dữ liệu; Q3 không sắp/lọc, giữ thứ tự id, quyền dài xuống dòng; Q4 mục menu "Đổi mật khẩu của bạn" giữ `member-self-account`; Q5 Escape đóng mọi hộp trừ hộp mật khẩu tạm, bấm nền không đóng; Q6 `MenuButton`/`Dialog`/`menu-keys` ở `shared/ui/`, không chuyển `IssuePanel`; Q7 sửa e2e 033 theo danh sách + file e2e 063 mới, relock; Q8 ngưỡng chiều cao hàng do designer chốt, đặt rộng (assert "≤ 2 dòng", không bó sát pixel). Canvas sẽ gửi user xem trước khi khoá e2e |
| 2 Design / GATE 2 | 2026-12-09 | Designer: canvas https://claude.ai/artifact/36SxkcfbpZCdweR8CtwmG7 (18 artboard, có ảnh PNG kiểm không cắt frame). **User tự duyệt** ("Ok") 7 ảnh. Chấp nhận lệch: vai trò dưới tên, ngưỡng hàng 64px, Huỷ secondary, hàng lỗi cao hơn 2 dòng, icon cảnh báo, sửa mô tả `--scrim` |
| 3 Khoá hành vi | 2026-12-09 | e2e 063 mới 9 test (AC-4…AC-12, mọi test dùng fixture `harness`), sửa e2e 033 theo danh sách trong spec (`openActions`, AC-15/17–21). Đỏ 16/18 đúng lý do thiếu menu/bảng; 033 AC-16, AC-23 xanh. User đã đồng ý đổi hành vi (chọn hướng A, "impl đi"); orchestrator chạy `pnpm e2e:lock` |
| 4 Implement | 2026-12-09 | d4fd397 (một commit: bỏ `rowActions` làm typecheck đỏ tới khi viết lại `MemberRow`). Lệch đã chấp nhận: menu mở sang trái nút ⋯ (menu bên dưới che nút ⋯ hàng kế), listener `focus`/`visibilitychange` riêng trong `use-members.ts`, `member-actions-status` mỗi hàng, nhãn thẻ là span thật |
| 5 Verify | 2026-12-09 | Orchestrator chạy `pnpm verify`: 2458 unit, lock OK 27 file, 245 e2e xanh |
| 6 Review | 2026-12-09 | Reviewer: CHANGES_REQUESTED (should-fix: focus `h1` khi 404 lúc hộp mở; `AccessEditor` không đóng khi 404/409; menu mở bằng chuột không đóng bằng Escape/Tab; tràn ngang 900–1150px). Orchestrator chụp màn thật thêm 3 lỗi: tooltip `IconButton` đè menu, thẻ xếp dọc (~370px), kẻ `thead` cụt. Sửa hết + nits ở 4461bcd: ngưỡng chuyển thẻ **1199px** (lệch spec 720px — đo không tràn ở 900/1000/1100/1200/1280), `ResetConfirm` chặn Huỷ/Escape khi đang chờ (lỗi có từ 033). Verify lại: 2458 unit, lock OK 27, 245 e2e. Orchestrator xem lại ảnh: menu, thẻ 720px đúng design. Không gọi reviewer vòng 2 |
| 7 Đóng | 2026-12-09 | Spec done, roadmap ✅; spec 033 mục UI ghi "Bố cục thay bởi 063"; không ADR. Còn kiểm tay Edge/Windows (Escape lần 2, Tab trong `<dialog>`, font Segoe) — gộp vào bảng kiểm Windows của 033 |
