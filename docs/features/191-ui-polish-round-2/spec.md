# 191 — Rà soát và đánh bóng UI, vòng 2

- Trạng thái: approved (theo quyền uỷ của chiến dịch `ui-polish`; user chưa duyệt từng mục, xem "Chờ user quyết")
- Tool: platform
- Context: không đổi context nào; chỉ `apps/app/web/src` (và một dòng quy tắc ở `docs/architecture/design-tokens.md`)
- Cần UI: có

## User story
Là người dùng Bridge Tools, tôi muốn các màn dùng chung một nhịp bố cục, thứ cần làm nằm ngay màn đầu và kết quả hiện cạnh nút vừa bấm, để không phải tìm hay đoán.

## Hành trình
- Vai: member đọc issue và log work hằng ngày; người mới đặt key, kết nối Jira; admin cấu hình. Không thêm màn, không đổi luồng.
- Thiếu cấu hình: A5, B6. Sửa sai: rời trang bằng Back (B3), nút xoá nhìn khác nút lưu (N4, A8, B12).

Nguồn: **D** = nháp vòng 2 của designer (số thứ tự); **190-x** = mục vòng 1 chưa đạt; **V1–V4** = báo cáo tester vòng 2; **R** = review code vòng 1.

## Acceptance criteria

```gherkin
Scenario: AC-1 Hành vi đã khoá giữ nguyên
  Given Phần 0, A và B đã làm
  When chạy pnpm verify
  Then mọi e2e khoá xanh, không sửa file nào trong e2e/specs

Scenario: AC-2 Mỗi mục đạt nghiệm thu
  When mở màn của mục đó ở 1280×800, 390px và theme tối
  Then thấy đúng "Nghiệm thu"; trang không cuộn ngang ngoài ý muốn

Scenario: AC-3 Back không làm mất nháp
  Given bảng nháp chat hoặc Bộ rule còn thay đổi chưa lưu
  When bấm Back và địa chỉ chỉ đổi phần sau dấu ?
  Then hiện hộp hỏi; Ở lại thì thay đổi còn nguyên
```

AC-1 khoá bằng e2e đã có; AC-2 bằng ảnh trước/sau và tester; AC-3 bằng unit cho `leave-guard-logic.ts` và thử tay.

## Thay đổi

Viết tắt: `W/` = apps/app/web/src, `T/` = W/tools, `WL/` = T/worklog-assistant/features, `SL/` = T/slack-catchup/features. `008:629` = e2e spec 008, dòng 629.

**Chia file:** Phần 0 một người làm trước, sửa được mọi file web, commit xong A và B mới bắt đầu. Sau đó A chỉ sửa `W/app`, `W/shared`, `W/styles`, `T/translator`, `T/todo`; B chỉ sửa `T/worklog-assistant`, `T/slack-catchup`. B cần gì thêm ở `W/shared` thì dừng và báo, không tự sửa.

**Luật chung** (như 190): chỉ token đã có; không đổi testid, role, tên a11y đang có; câu mới dùng đúng nguyên văn; grep `e2e/specs` lại trước khi đổi chữ. "An toàn" là grep không thấy khoá, **chưa chạy test**. E2e đỏ thì bỏ hoặc thu nhỏ mục, ghi Workflow log, không sửa test.

### Phần 0 — nền chung (làm trước, theo thứ tự)

**N1. Hai bề rộng nội dung** (D4)
- Vấn đề: đang có 681, 880, 976, 1040px; câu giới thiệu 13px rớt một chữ xuống dòng cuối vì `--measure` tính theo `ch`.
- Sửa: `W/shared/ui/PageLayout.tsx` thêm prop `width?: "full" | "form"` (mặc định `full`); `form` giới hạn ruột trang 880px, giá trị chỉ nằm ở `PageLayout.module.css`. `Notice` đọc `max-width: var(--notice-max, var(--measure))`; `form` đặt `--notice-max: 100%`.
- Áp `form`: Tài khoản, Key AI, Link mời, Project, Cài đặt AI, Thêm project, Kết nối Jira, Cài đặt Jira, Kết nối Slack, Cài đặt Slack, danh sách Memo. Xoá `max-width` riêng ở `.body` các trang đó và ở Tình trạng (dùng `full`). Câu giới thiệu đầu trang bỏ `max-width: var(--measure)`. Trang đọc issue, ruột memo, Chọn channel, Đổi project giữ nguyên.
- Nghiệm thu: mép phải khối ở các trang `form` trùng nhau (sai lệch ≤ 1px) ở 1280px; không câu giới thiệu nào kết thúc bằng dòng một chữ ở các trang này.
- Khoá: chạy lại 026, 029, 058, 063, 073, 083, 089.

**N2. Một kiểu ô nhập** (D5)
- Vấn đề: ô nhập có bốn cỡ chữ 13, 13.33, 14, 15px và nhiều bản CSS chép lại.
- Sửa: `W/shared/ui` thêm một CSS Module `TextControl` với `.control` (cao 36px, chữ 15px/24px, viền `--border-strong`, `--radius-md`, viền focus chung), `.mono` (14px), `.invalid`, `.compact` (32px, 13px: ô tìm, ô ngày trên thanh công cụ), `.area` (textarea). Nơi dùng gọi bằng `composes: … from` tới file đó, chỉ giữ lại bề rộng riêng; xoá phần CSS chép. `W/styles/base.css`: `input, select, textarea, button { font: inherit }` đặt trước lớp của component. Ô trong sticky Todo giữ dáng riêng. Bề rộng ô trong form: `width: 100%; max-width: 560px`.
- Nghiệm thu: đo `font-size` mọi ô ở các trang `form` chỉ còn 15px hoặc 14px (mono). Khoá: an toàn; chạy lại 093, 095, 145.

**N3. Một dáng nhãn, một bậc tiêu đề khối** (D18)
- Sửa: `StatusBadge` thêm `tone="accent"` (nền `--ai-soft`, chữ `--ai`); dùng cho "Bạn", "Từ AI", "Hôm nay" và nhãn tự vẽ khác, giữ testid và chữ. Tiêu đề khối cấp trang dùng `t-title-section` (17px), kể cả Tình trạng, "Share bộ rule", "Kiểm ticket trên Jira"; thẻ con bên trong mới dùng `t-body-strong`.
- Nghiệm thu: không còn nhãn bo tròn cạnh nhãn vuông (chấm đếm số vẫn tròn). Khoá: an toàn; chạy lại 063, 090, 095, 100.

**N4. Nút nguy hiểm** (V4-13)
- Vấn đề: "Xoá memo", "Khoá tài khoản" cùng dáng với nút lưu.
- Sửa: `Button` thêm `variant="danger"`: nền `--status-failed`, chữ `--on-ai` (đo: 7.5:1 sáng, 9.2:1 tối), hover `color-mix(in srgb, var(--status-failed) 88%, var(--ink))`. Chỉ dùng cho nút **xác nhận** trong hộp, khi hành động xoá dữ liệu hoặc chặn người. Nút mở hộp vẫn secondary/ghost. Không dùng `--shu`. Ghi một dòng quy tắc vào `docs/architecture/design-tokens.md`.
- Nghiệm thu: nút có ở cả hai theme, có viền focus, khoá thì về dáng khoá chung. Áp dụng ở A8, B12. Khoá: an toàn.

### Phần A — shell, shared, translator, quản trị, tài khoản, Todo

**A1. Thanh trên của issue: nút tròn không chữ, tooltip chồng nhau** (V1-6, V1-8, V4-17, D16; bốn tester báo)
- Sửa: `MarkReadControl.tsx`: chế độ đã đọc hiện chữ "Đánh dấu chưa đọc", chế độ chưa đọc hiện "Đánh dấu đã đọc" cạnh hình (Button ghost, không tooltip vì đã có chữ; cùng một phần tử `<button>` để giữ focus). Nhãn "Hiển thị" thành `sr-only`. Khi ruột panel < 560px (container query) thì chữ của nút ẩn kiểu `sr-only` và tooltip có lại. `W/shared/ui/Tooltip.tsx`: chỉ một tooltip cùng lúc; tắt khi bấm nút, nhấn phím bất kỳ, hoặc chuột rời đi, và chỉ hiện lại sau lần hover/focus kế.
- Nghiệm thu: ở 1280px đọc được chữ của nút; hover Ghim rồi bấm j thì không còn tooltip nào. Topbar panel ở 390px tối đa hai hàng.
- Khoá: tên nút 006b:243-255 (khớp nguyên văn), 098, 106, 111 (chữ ở `data-tooltip`, giữ thuộc tính), 112.

**A2. Inbox cạnh panel: tiêu đề còn 8–12 ký tự** (V1-7, D3)
- Sửa: `IssueRow.module.css`: cột hẹp luôn hai hàng (tiêu đề trên, mã và giờ dưới), bỏ `:not([data-issue-panel="side"])` và luật ẩn giờ. Khi panel nằm cạnh: ẩn câu hướng dẫn dưới ô URL và câu mô tả danh sách bằng CSS (vẫn là `aria-describedby`), khoảng cách khối còn `--space-3`.
- Nghiệm thu: 1280×800 mở issue từ Inbox: tiêu đề có ít nhất 24 ký tự, thấy ít nhất bốn dòng, dòng nào cũng có giờ.
- Khoá: chạy lại 027:443, 108, 111, 112 (112:200 mép dòng; 112:541 cần trang vẫn đủ dài để cuộn được). Không tự cuộn trang.

**A3. Song song: dòng Việt và Nhật lệch khoảng 37px** (D1; T1-12 của vòng 1)
- **Ràng buộc:** 112:588 và 027:620 đo mép trên hai cột `content-vi` và `content-ja` lệch ≤ 2px, nên **không** kéo cột Nhật lên hàng meta (bản dựng thử của designer làm vậy, bỏ).
- Sửa: `ContentBlock.module.css`, chỉ khi hai cột và chế độ Song song: hai cột vẫn cùng một hàng lưới và cùng `padding-top: var(--space-2)`; nhãn "JA" (`JaTag`) đưa lên hàng meta bằng `position: absolute` neo theo `.colJa` (`position: relative`, nhãn ở `bottom: 100%`); `.meta { grid-column: 1 }` để không đè nhãn. Padding dưới của khối `--space-4`.
- Nghiệm thu: đo dòng chữ đầu hai bên lệch ≤ 4px ở Tiêu đề, Mô tả, bình luận (trừ khối có nhãn trạng thái bản dịch); một cột và "Chỉ tiếng Việt" không đổi. Cách này **chưa dựng thử**.
- Khoá: 112:588, 027:620; chạy lại 008, 026:93-104.

**A4. Backlog: issue đầu tiên nằm giữa màn** (D2, V1-12, V1-13)
- Sửa: `BacklogPage.tsx`/`BacklogFilters`: "Chưa assign ai", "Việc có thể nhận", "Chọn Status" và cụm "Lưu bộ lọc" chung một hàng (`flex-wrap`, cụm lưu dồn phải bằng `margin-left: auto`); câu mô tả danh sách cách danh sách `--space-2`. "Lưu bộ lọc" và "Bỏ bộ lọc đã lưu" dùng `secondary` để lúc khoá và lúc bấm được cùng dáng. `BacklogRow`: ba cột tiêu đề, nhãn, "mã · giờ"; nhãn rớt hàng thì mã và giờ vẫn ở hàng đầu, thẳng cột.
- Nghiệm thu: 1280×800, dòng đầu ở trên y=380; mã và giờ thẳng một cột kể cả hàng nhiều nhãn.
- Khoá: chạy lại 010, 023, 134, 135 (nút lưu và `backlog-saved-filter-active`).

**A5. Key AI: ô nhập nằm dưới, lưu xong không thấy gì** (V3-2, V3-5, D6, 190-A12)
- Sửa: `AccountAiKeyBlock.tsx`, thứ tự: tiêu đề và nhãn, câu giới thiệu, key đang dùng, cảnh báo (nếu có), dữ kiện đã lưu, **form**, Kiểm thử, rồi "Giới hạn của việc mã hoá" (vẫn hiện, không gập). Câu trợ giúp tách hai: "LiteLLM là cổng gọi AI của công ty." luôn hiện; "Chưa có key? Hỏi admin để được cấp, rồi dán vào ô Key bên dưới." chỉ khi `not_set`.
- Lưu xong: "Đã lưu key." (testid `account-ai-key-saved`, `role="status"`, màu `--status-ok`) ngay cạnh nút Lưu, mất khi sửa ô. Form bị dựng lại theo `keySignature` sau khi lưu, nên trạng thái này để ở khối cha.
- Kiểu header vẫn hiện (e2e đọc radio), đặt cuối form, câu gợi ý thêm "Không rõ thì để nguyên."
- Nghiệm thu: 1280×800, tài khoản chưa có key thấy ô Key trên y=520; bấm Lưu thấy câu báo mà không cuộn.
- Khoá: 073:37-38, 073:206-209, 073:224, 073:325, 114:494-495, 114:578 (thứ tự intro, key đang dùng, nhập lại).

**A6. Key của app: lỗi Model nằm xa ô, chọn model xong lỗi vẫn còn** (V4-7, V4-8)
- Sửa: `AppKeyBlock.tsx` và `AccountAiKeyForm.tsx`: lỗi của ô nào hiện ngay dưới ô đó (phần tử lỗi vẫn duy nhất, cùng testid); lỗi chung mới ở cạnh nút. Sửa ô hoặc chọn gợi ý model thì xoá lỗi của ô. Dưới ô Model thêm "Bắt buộc." đầu dòng gợi ý (span riêng). Lưu xong: "Đã lưu key." cạnh nút (testid `ai-key-saved`), cách làm như A5.
- Nghiệm thu: để trống Model rồi lưu: lỗi ngay dưới ô, focus vào ô; chọn một model thì lỗi biến mất.
- Khoá: câu lỗi giữ nguyên 068:213, 073:52; focus 073:286-293. Câu "1–200 ký tự" xem "Chờ user quyết".

**A7. Cài đặt AI: hai chỗ nói ngược nhau về key** (V4-1, V4-2, V4-6, V4-9)
- Sửa: `ProviderBlock.tsx`, thêm dưới thẻ Claude CLI (ngoài câu đã khoá): "Dùng đăng nhập hoặc key đã cấu hình cho Claude CLI trên máy cài app. Không dùng key của app." (testid `ai-provider-cli-note`). `SharedScopeBlock.tsx`: khi đang chọn Claude CLI, thêm đầu khối "Đang dịch bằng Claude CLI: job tự dịch và Dịch ngay của mọi người không dùng key của app." (testid `ai-shared-scope-cli-note`). Nhãn "Dùng key chung" dùng tông trung tính khi `noAppKey`.
- Nghiệm thu: đang chọn CLI, đọc trang từ trên xuống không gặp câu nào hiểu thành CLI dùng key của app. Đổi sang API thì hai câu mới biến mất hoặc đổi theo.
- Khoá: 068:137-140, 071:30, 071:214, 115:90, 115:432-435, 116:136 (câu mô tả và thứ tự khối giữ nguyên).

**A8. Nút xác nhận xoá, khoá giống nút lưu** (V4-13, V4-16) — dùng N4
- Sửa: `danger` cho nút xác nhận ở `AccountAiKeyDeleteConfirm`, `DeleteKeyConfirm`, `LockConfirm`, dừng link mời (`InviteRow`), `ProjectRemoveDialog`, và `QueueRow` chỉ khi thao tác là xoá job. `RoleConfirm`, `ResetConfirm` giữ primary. Khoá/mở khoá xong: câu báo ngay trong hàng thành viên nếu chỗ báo hiện tại nằm ngoài khung nhìn.
- Nghiệm thu: mở từng hộp ở hai theme, nút xoá đỏ, nút Huỷ vẫn nhận focus trước như cũ. Khoá: chạy lại 032, 063, 068:442, 073:345, 120a.

**A9. Quản trị, Project: không thấy đường thêm; số người xem trông không bấm được** (V4-3, V4-4, V4-15)
- Sửa: `AdminProjectsPage.tsx`: topbar có link dáng nút "Thêm project" tới `/projects/new` (testid `admin-projects-add`). Số member chỉ là chữ (không phải nút): để `--ink`, không dáng nút. Cột cuối có tiêu đề "Thao tác". "Gỡ trong config.json" là chữ nhạt không viền.
- Nghiệm thu: từ Quản trị thêm project được mà không qua Đổi project. Khoá: chạy lại 119, 120a, 120b.

**A10. Tình trạng: chỗ lỗi chìm giữa các thẻ** (D11)
- Sửa: `StatusPage.tsx`: khi lần gọi model cuối lỗi hoặc có job lỗi, hàng "Poll board / Hàng đợi dịch" đứng trước hàng "GitHub / Claude CLI" trong DOM (không dùng `order`). Thẻ cùng hàng cao bằng nhau; thẻ lẻ cuối trải hết hàng.
- Nghiệm thu: có lỗi thì khối lỗi thấy ở 1280×600 không cuộn. Khoá: chạy lại 009, 061, 071.

**A11. Tài khoản và đăng nhập: kết quả khuất, lệnh bị ngắt** (V3-7, 190-A11)
- Sửa: `AccountPage.tsx`: đổi mật khẩu xong, khối báo cuộn vào khung (`scrollIntoView({ block: "nearest" })`, có `scroll-margin`). Trang đăng nhập: `<code>` xuống dòng riêng, `white-space: nowrap`, 390px cuộn trong ô.
- Nghiệm thu: 1280×600 đổi mật khẩu xong thấy trọn khối xanh. Khoá: 029:262, 029:295-299, 060:148.

**A12. Ghim tự bật Quan tâm mà không nói** (V1-2, V1-3, V1-4)
- Sửa (chỉ giao diện): dưới tiêu đề "Đã ghim" ở Inbox, `InboxGroup.tsx`, thêm "Ghim một issue cũng bật Quan tâm. Issue đã ghim luôn ở đây, kể cả khi bạn tắt Quan tâm." (`t-meta` nhạt, testid `inbox-pinned-note`, ngoài `h2`). Chỉ hiện khi người xem đã khớp GitHub login (có tab "Liên quan tới tôi").
- Nghiệm thu: ghim xong thấy câu này ngay dưới tiêu đề khối. Khoá: tooltip 111:22 và ghi chú 106:21 giữ nguyên; 111 so nhãn khối, nên câu không nằm trong nhãn.

**A13. Todo: ô đặt hạn chiếm hết sticky, chữ bị cắt ngang** (V3-1, V3-9) — không đụng trần cao
- Sửa: `TaskDueEditor.module.css`: nút thấp 28px, bỏ khoảng trên thừa, dòng gợi ý và hai nút chung hàng khi đủ chỗ; mở ô thì cuộn cho cả hàng việc và nút Lưu nằm trong khung. `StickyCard`: khi còn việc bên dưới, mép dưới vùng cuộn mờ dần 16px (`mask-image`) thay vì cắt giữa chữ. Menu việc: đường kẻ ngăn "Xoá" với mục chuyển sticky.
- Nghiệm thu: sticky 300px, mở đặt hạn thấy tên việc, ô ngày, Lưu và Huỷ cùng lúc. Khoá: chạy lại 145, 146a, 146b, 150a, 155, 157, 162.

**A14. Mục vòng 1 chưa đạt và vụn còn lại** (190-A6, 190-A8, 190-A10, R7, D17, D19, D20, V4-12)
- Hàng issue đang chọn: nhãn trung tính nền `--bg`. Hàng đợi ở 390px: nhãn lỗi thụt cùng cột với gợi ý. Khối "Đã tạo link mời": bỏ khoảng hở của vùng báo rỗng. Hộp "Cấp thêm quyền": kẻ `--border-subtle` trên hàng nút.
- R7, `Sidebar.tsx`: người dùng đã tự cuộn nav thì `ResizeObserver` không kéo về mục đang mở nữa, tới lần đổi route kế.
- Thanh bên thấp (cao 600): mép dưới vùng cuộn có bóng nhạt khi còn mục bên dưới (nền chuyển sắc `--border`, không script).
- "Chưa có tool nào" dùng `PageMessage` như trang 404. "Huỷ" ở Thêm project là nút secondary.
- Nghiệm thu: từng ý thấy trên ảnh. Khoá: 008:589, 032, 049, 058, 131.

### Phần B — Worklog Assistant, Slack Catchup

**B1. Hộp Log nói "đúng mẫu" mà không nói mẫu nào** (V2-1, V3-8, 190-B7)
- Sửa: client **có sẵn** mẫu qua `GET /rules` (`loadRules`, `referencePatterns` từng dự án, bộ đang dùng); chưa cần API mới. Hook đọc một lần khi mở hộp, xuất qua `WL/rules/index.ts`. Hàm thuần có unit chọn dự án theo ticket như `projectsOfLine` của server (ticket mặc định, rồi tiền tố Jira với kiểu A). Câu `worklog-log-block-help` thành: "Jira chỉ nhận Description. Mẫu của dự án {tên}: {mẫu 1} hoặc {mẫu 2}. Ghi vào Description của dòng này, lưu nháp rồi log lại." kèm link "Mở Bộ rule" (testid `worklog-log-rules-link`, đóng hộp rồi đi). Chưa đọc được hoặc không khớp dự án: câu cũ và link.
- Nhãn, câu và danh sách trùng thụt thẳng cột nội dung (88 + 64px và hai khoảng `--space-2`; hẹp 80 + 56px). Mọi dòng bị chặn: phần tóm tắt giữ, câu lặp ở chân hộp chỉ hiện một lần nếu e2e cho phép.
- Nghiệm thu: dòng WEB-12 bị chặn đọc được mẫu `acme/web#{số}` ngay trong hộp. Khoá: nhãn 096:153, số khối 096:402, câu 096:507; chạy lại 097.

**B2. Bảng nháp: lưu ở cuối, log ở đầu** (V2-9, V2-14, D8, 190-B5)
- Sửa: `DraftForm.tsx`: "Log ngày này lên Jira" và câu lý do khoá chuyển xuống cùng hàng "Huỷ thay đổi", "Lưu nháp" (giữ `logButtonRef`); hàng này dính đáy khung nháp (`position: sticky; bottom: 0`, nền `--bg`, kẻ trên). Màu: có thay đổi thì Lưu primary; đã lưu và log được thì Log primary; **0 dòng** thì "Thêm dòng" primary, hai nút kia secondary. Ô Description cao một dòng, tự giãn theo nội dung.
- Nghiệm thu: 1280×800, ba dòng nháp, cuộn tới đâu cũng thấy hai nút; mỗi lúc đúng một nút xanh. Khoá: 095, 096:1043-1048 (câu lý do khoá), 130, 144.

**B3. Back làm mất nháp** (R3)
- Sửa: `leave-guard-logic.ts`: thêm loại điều hướng: `BACK`, `FORWARD`, `GO` chặn khi pathname **hoặc** phần `?…` đổi; `PUSH`, `REPLACE` chỉ khi pathname đổi. `/login`, `/setup` vẫn không hỏi. Unit cho từng loại. Sửa câu tương ứng ở `docs/product/tools/worklog-assistant/README.md` (spec 190 B2 do orchestrator sửa).
- Nghiệm thu: AC-3. Khoá: chạy lại 093–100, 130, 144.

**B4. Nhắc tham chiếu: đúng chỗ, đúng mẫu** (R5, R8, V2-1, V2-10)
- Sửa: `refMissingFromDescription`: không nhắc khi tham chiếu trùng ticket log của dòng; so không phân biệt hoa thường; unit. Chuyển hàm lên trên JSDoc của `boardNav`. Câu nhắc có hình cảnh báo và màu `--status-warning`. `placeholder` của ô Tham chiếu lấy mẫu đầu của dự án khớp ticket ("vd. acme/web#{số}"), không có thì "vd. #12" (dữ liệu của B1).
- Nghiệm thu: ticket ABC-1 và tham chiếu abc-1 không bị nhắc; tham chiếu thật sự thiếu thì thấy ngay. Khoá: chạy lại 095.

**B5. Bảng trong chat: mô tả còn một cột hẹp, mỗi bảng một vùng trùng tên** (V2-6, V2-7, 190-B9, R4)
- Sửa: vẫn sáu cột đúng thứ tự trong DOM (khoá). Khung chat < 640px (container query): mỗi `tr` thành lưới hai hàng: hàng 1 ngày, ticket, tham chiếu, giờ, trạng thái; hàng 2 Description trải hết. Vì đổi `display`, ghi rõ `role` bảng, hàng, ô, tiêu đề cột. "· mới" không đứng đầu dòng.
- R4: vùng cuộn trong tin chat là `role="group"` với nhãn có giờ (`copy.table.label`, `copy.logged.label`); `role="region"` chỉ ở trang ngày và DraftBoard; `tabIndex=0` chỉ khi thật sự cuộn được. "Chụp lúc…" đổi từ nhạt sang `--ink`.
- Nghiệm thu: 1280×600 và 390px không cuộn ngang; mô tả thường ≤ 2 dòng. Khoá: 095:598, 101:405, 113:476 (tên và thứ tự cột).

**B6. Chưa có key: câu "vẫn log được" bị khuất** (V3-3)
- Sửa: `ChatPanel.tsx`: khi `key_not_set`, khối báo key và câu tự nhập đứng đầu khung chat, trước lời giới thiệu; câu tự nhập dùng `t-body`, màu `--ink`. Trang ngày trống: câu gợi ý ngay dưới "Chưa có worklog…" thành chữ `--ink`.
- Nghiệm thu: 1280×800, tài khoản chưa key thấy câu này không cuộn. Khoá: chữ Notice 095:163-165, 114.

**B7. Lịch: nút "Nghỉ" tưởng là trạng thái** (V2-8, D12; ba lượt tester)
- Sửa: `.offBtn` thành nút chữ không viền, màu `--ai`, có hình lịch nhỏ trước chữ, gạch chân khi hover/focus, đẩy xuống đáy ô; nhãn trạng thái vẫn có nền. Chữ và tên a11y giữ nguyên.
- Nghiệm thu: hỏi "ngày 14 đang là gì" thì người mới trả lời "Đủ". Vùng bấm ≥ 24px, tương phản ≥ 4.5:1. Khoá: chữ 091:354-356.

**B8. Hộp share: nút Share dưới mép, ba thanh cuộn** (V2-3, V2-4)
- Sửa: `SharePreviewDialog`: bố cục như hộp Log: tiêu đề đứng yên, **một** thân cuộn chứa bản xem trước và phần không share, chân có nút đứng yên; bỏ `max-height: 440px`. Trang "Bộ rule được share": thêm vào phần giới thiệu "Bộ bạn tự share không hiện ở đây; xem trạng thái share ở trang Bộ rule của bạn." (testid `worklog-shared-own-note`).
- Nghiệm thu: 1280×600 mở hộp thấy nút Share, chỉ một thanh cuộn. Khoá: 100:573-581, 100:705, câu trống 100:239.

**B9. Bộ rule: ba khối trước chỗ khai báo; mẫu bắt buộc mà không nói** (V2-5, V2-11, D10, D19)
- Sửa: `RulesEditor.tsx`: khối Share chuyển xuống sau thanh Lưu; đoạn giải nghĩa Kiểu A/B và Mẫu vào `<details>` đóng sẵn "Kiểu A, Kiểu B và mẫu tham chiếu là gì?" **chỉ khi** 093 không đòi đoạn này hiện sẵn. Gợi ý ô Mẫu thêm đầu câu "Bắt buộc ít nhất một mẫu." (span riêng). Bộ rule được share dùng vụn đường dẫn "Bộ rule log work / Bộ rule được share".
- Nghiệm thu: 1280×800 thấy ô Instruction ở màn đầu. Khoá: chạy lại 093, 094, 098, 100 (link `worklog-shared-mine-link` giữ).

**B10. Kết nối Jira khi đã kết nối** (V3-4, V3-6, D9)
- Sửa: `WorklogHomePage.tsx`: đã kết nối thì "Bộ rule log work" và "Nhắc log work" đứng trước khối kết nối; chưa kết nối thì như cũ. Trong khối kết nối, dữ kiện và hai nút trước, form thay token sau, giữ hiện sẵn (089 điền thẳng). Không ẩn đoạn giới thiệu và băng địa chỉ (khoá). Tránh đảo khối ngay lúc vừa lưu token: thứ tự chốt lúc mở trang.
- Nghiệm thu: mở lại trang khi đã kết nối thấy Bộ rule và Nhắc log ở màn đầu 1280×800. Khoá: chạy lại 088:152, 088:207, 089, 092, 093:284.

**B11. Trang ngày ở 390px: bốn hàng điều khiển** (D7)
- Sửa: `DayBar` ≤599px: hàng 1 ngày và "Hôm nay", hàng 2 "Soạn bằng chat" và "Xem lịch", hàng 3 mũi tên trước, ô ngày, mũi tên sau, nút Hôm nay (chữ "Ngày trước/sau" thành `sr-only`; tên a11y giữ). Cột "Thời lượng" không rớt dòng.
- Nghiệm thu: 390×844 thấy khối "Tổng" trên y=400. Khoá: chạy lại 090 (chữ nút), 113, 130.

**B12. Nút xoá của hai tool** (V4-13) — dùng N4
- Sửa: `danger` cho nút xác nhận ở `DeleteMemoDialog`, `DeleteTokenConfirm` (Jira và Slack), `RemoveWorkspaceConfirm`, `RemoveLinkConfirm`, xoá bộ rule. `CancelDialog` của memo và hộp Rời trang giữ như cũ.
- Nghiệm thu: như A8. Khoá: chạy lại 089, 094, 175, 176, 177, 178.

**B13. Chọn channel và đọc memo** (V4-10, V4-11, D13, D14)
- Sửa: memo gần nhất đã xong thì khối của nó đứng **sau** danh sách channel; đang chạy hoặc lỗi thì vẫn trước. Khung "Lựa chọn của bạn": `max-height` chỉ trừ topbar và hai khoảng `--space-6`. Memo: tiêu đề nhóm cách ý 8px, giữa nhóm 24px; "Trong memo này" thẳng mép trên nội dung.
- Nghiệm thu: 1280×800 thấy dòng channel đầu tiên không cuộn; khung lựa chọn không cuộn riêng khi còn chỗ trống dưới nó.
- Khoá: 175, 176:324-434 (`data-compact`), 176:720 (focus tiêu đề memo), 177:616.

## Tác động domain
- Aggregate/entity/event, API, cấu hình, migration, dependency thay đổi: không.

## UI
- Sửa trên màn đã có, không có canvas riêng. Testid mới chỉ là các testid nêu ở từng mục. Không thêm token.

## Ngoài phạm vi
- Tính năng, API, dữ liệu mới; mọi sửa đổi trong `e2e/specs`; "Không dùng: bộ rule đã đổi…" (V2-15, logic).

### Để vòng 3
- Ghim rồi bấm j nhảy về đầu, danh sách không cuộn theo j/k (V1-1, V1-5); "Dịch ngay" làm nhảy nội dung (V1-11); hai thanh cuộn sát nhau (V1-9).
- Tiêu đề ticket cụt (V2-12); chuyển chủ đề hai bước, tên sticky rớt chữ (V3-9, V3-11); Gợi ý và "Hôm nay" của Todo (D15).
- Từ Project/Board/Poll board; key chung có áp cho Slack không (V4-5, cần kiểm dữ kiện trước khi viết chữ); thanh bên sáng "Backlog" khi Thêm project (V4-14).

## Chờ user quyết
Danh sách duy nhất, thay mục cùng tên ở spec 190; xếp theo độ đáng làm.
1. **Trần cao sticky** (chốt ở spec 145; đã **ba lượt tester** báo chỉ thấy 2,5–3 việc dù còn chỗ trống): khuyến nghị nâng trần khi bảng chỉ có một hàng sticky, giữ AC-13 của 145.
2. **Tham chiếu gõ hai lần** (luật spec 096): khuyến nghị tự chép ô Tham chiếu vào Description khi thiếu, hiện rõ trong hộp Log.
3. **Việc không gắn issue** (họp, hỗ trợ) phải bịa tham chiếu mới log được: khuyến nghị cho dự án có lựa chọn "không bắt buộc tham chiếu" (sửa 093, 096).
4. **Người tạo, assignee, Status, label ở trang issue** (cần API): khuyến nghị story riêng, ưu tiên cao.
5. **Lịch và Bộ rule trên thanh bên** (khoá 088:141, 090:926): khuyến nghị thêm, re-lock hai danh sách.
6. **Giờ bắt đầu app tự đặt**, có thể trùng 09:00: khuyến nghị hiện trong hộp Log, chưa cho sửa.
7. **Ngày còn thiếu bao nhiêu giờ** (nội dung mới): khuyến nghị làm thành story nhỏ.
8. **Trang mở sau đăng nhập khi đã kết nối Jira:** khuyến nghị Worklog theo ngày.
9. **Chữ nút "Nghỉ"** (khoá 091:354): khuyến nghị "Đánh dấu nghỉ" nếu B7 chưa đủ rõ.
10. **Câu chữ khoá khó hiểu:** "1–200 ký tự, không có ký tự điều khiển" (068:213, 073:52) thành "Chọn hoặc gõ tên model."; mô tả phạm vi key (116:136) theo cách dịch đang chọn; mô tả key cá nhân "vẫn dùng key của app" (073:38), sai khi đang dịch bằng Claude CLI: khuyến nghị đổi cùng một lần re-lock.
11. **Khối "Giới hạn của việc mã hoá" đứng đầu Cài đặt AI** (khoá 068, 071:214, 115:432): khuyến nghị xuống cuối trang.
12. **Ẩn băng "Đã có địa chỉ Jira"** khi đã kết nối (khoá 088, 089, 102): khuyến nghị ẩn.
13. **404 chỉ có "Về Inbox"** (khoá 008:589): khuyến nghị về trang mặc định của người đó.
14. **Tiêu đề topbar lệch nội dung 8px** (chỉnh làm đỏ 162 AC-3): khuyến nghị sửa điểm chạm của test rồi chỉnh.
15. **Thứ bậc nút ở trang ngày và bảng nháp** (190 B5, B2 ở đây): đã làm, cần user xác nhận khi xem ảnh.

## Câu hỏi mở
- Không có câu nào chặn việc làm.

## Kế hoạch implement (outside-in)
1. Phần 0 (một người): N4, N2, N3, N1; chạy e2e ghi ở "Khoá", commit.
2. A và B song song. Unit cho A7 (câu theo cách dịch), B1 (chọn dự án, mẫu), B3, B4.
3. `pnpm verify`, chụp trước/sau, tester thử lại B1, B2, A2, A3, A5.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| Gộp spec | 2026-12-25 | Phần 0: 4, Phần A: 14, Phần B: 13 mục; chỉ đọc code và grep e2e, chưa chạy test. A3 phải đổi cách làm vì vướng 112:588 |
| Phần 0 | 2026-12-25 | N4, N2, N3, N1 đã làm (N4 chưa áp vào hộp nào, để A8/B12); typecheck xanh, unit 9184 đạt 2 bỏ qua, e2e các spec ghi ở "Khoá" 139/139 và 25 file liên quan 506/506; chưa chạy pnpm verify đủ bộ |
| Phần A | 2026-12-25 | A1 đến A14 đã làm. Thu nhỏ: A2 giữ hiện dòng "Issue đã tải nội dung, mới cập nhật trước." khi panel nằm cạnh (112 AC-4 bấm vào dòng này, ẩn đi thì đỏ); A8 không thêm câu báo sau khi khoá tài khoản (spec không có câu). A3 đo lệch dòng đầu 1px (112:588, 027:620 xanh). Unit 9184 đạt 2 bỏ qua, sau đó thêm 1 test (web 1753/1753); e2e các spec ở "Khoá" cùng file liên quan xanh (trừ 007, 013a, 032, 058 ghi cứng cổng, chưa chạy ở bước này); chưa chạy pnpm verify đủ bộ |
| Phần B | 2026-12-25 | B1–B9, B11, B12 đã làm. Thu nhỏ: B10 chỉ đưa "Bộ rule log work" lên trước khối kết nối, khối "Nhắc log work" ở nguyên sau khối kết nối (092 AC-8 khoá thứ tự này); B1 giữ câu chân hộp và câu tóm tắt "dòng bị chặn" (096 khoá chữ), khớp nhiều dự án thì dùng câu cũ; B13 chốt chỗ khung memo lúc thấy memo lần đầu (memo vừa chạy xong trước mắt không nhảy xuống), "đã xong" chỉ tính `done`, ở bố cục hai cột memo đã xong đứng sau khung lựa chọn trong DOM. B2: Description tự giãn bằng CSS `field-sizing` (trình duyệt không hỗ trợ thì cao một dòng, cuộn trong ô) |
| Review | 2026-12-25 | Đã sửa: link "Mở Bộ rule" ẩn khi đang ghi lên Jira (bấm lúc đó mất kết quả lô); "Đã lưu key." tắt khi mở hộp xoá key; AI trả lời không tự chuyển ngày khi bảng còn thay đổi (lỗi có từ trước); hai câu A7 viết lại cho đúng server; "Dừng" ở Hàng đợi cũng là nút danger; trang issue 390px ẩn chữ nút đánh dấu đọc như panel hẹp. Để lại: Back giữa `/chat` và `/chat?date=<hôm nay>` vẫn hỏi (không mất dữ liệu); "Nháp · mới" gãy dòng ở 390px (vòng 3) |
