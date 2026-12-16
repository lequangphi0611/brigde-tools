# 112 — Panel issue không modal

- Trạng thái: done
- Tool: translator (web `features/issue-reader`, `features/inbox`, `features/backlog`, `features/queue`; shell web chỉ đụng lớp xếp chồng của chuông)
- Context: Tracking (UI). **Không** đổi domain, port, read model, route `/api/*`, migration, harness
- Cần UI: **có** (bố cục panel cạnh danh sách, chế độ theo bề rộng cửa sổ, bỏ lớp phủ, focus giữa hai vùng)

> **Nguồn:** dòng 112 của `docs/product/roadmap.md` ("Panel issue không modal: khi panel 027 mở, danh sách, ô tìm, chuông, sidebar vẫn dùng được; bấm dòng khác thì panel đổi issue; j/k giữ. Đổi quyết định modal của 027 → re-lock e2e 027 (AC-7, AC-22), bổ sung ADR-0025; đọc lại 055/056 của epic issue-split-view"); epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 GATE 3 (9) (user chốt: "khi panel 027 mở, danh sách, ô tìm, chuông, sidebar vẫn dùng được; bấm dòng khác thì panel đổi sang issue đó (kiểu GitHub Projects); đổi quyết định "modal" của 027 → cần user duyệt re-lock e2e 027; độc lập với chuỗi 103–110"), V5, mục 3 mục tiêu 6, mục 4 dòng "Panel issue", mục 5 (ràng buộc panel modal đã khoá), A9, Phản biện 13, "ADR cần viết" 4, Câu hỏi mở 5. Campaign `relevant-inbox`: re-lock 027 AC-7/AC-22 đã được user uỷ quyền; re-lock khác **không** được uỷ. Spec không đổi các quyết định đã chốt trong epic.
>
> Đã đọc (2026-12-15): `CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/skills/feature/SKILL.md`, `.claude/campaigns/relevant-inbox.md`, epic relevant-inbox (cả Nhật ký quyết định), roadmap dòng 027/055/056/112, epic issue-split-view (mục 2, 4, 8, Phản biện 6, Câu hỏi 3), spec 027 (toàn bộ), spec 104, 108, ADR-0025 (cả "Ghi nhận khi triển khai"), `apps/app/web/CLAUDE.md`, mã `features/issue-reader/{IssuePanel.tsx,IssuePanel.module.css,use-issue-panel.ts,issue-panel-nav.ts,panel-focus.ts,panel-keys.ts}`, `features/inbox/{InboxPage.tsx,IssueRow.tsx,IssueRow.module.css,InboxFilters.module.css}`, `features/backlog/{BacklogRow.tsx,BacklogPage.tsx}`, `features/queue/QueueRow.tsx`, `shared/IssueSearchBox.tsx`, `app/shell/{AppShell.module.css,Bell.tsx,Bell.module.css,Sidebar.module.css}`, `shared/ui/Dialog.tsx`, `tokens.json` (`scrim`, `panel-max`, `panel-peek`, `sidebar-width`), e2e `027-issue-side-panel.spec.ts` (toàn bộ), `031`, `048`, `103` (chỗ mở panel), `e2e/specs.lock.json`.

## User story
Là admin hoặc member đọc issue trong translator, tôi muốn khi panel issue đang mở thì danh sách phía sau, ô tìm, bộ lọc, chuông và sidebar vẫn bấm được, và bấm một dòng khác thì panel đổi sang issue đó, để đọc nối tiếp nhiều issue mà không phải đóng panel rồi mở lại.

## Phản biện story (analyst)
1. **Không trùng, không mâu thuẫn vision.** Chỉ đổi cách tương tác của panel 027; không đổi read model, quyền (031/103), read state (103), nhóm ngày (108). Mở panel vẫn là mở trang issue (tự đánh dấu đã đọc của **chính người xem**, 103).
2. **Đây là đảo một quyết định đã khoá.** 027 Câu 1 chọn modal vì a11y đơn giản (một vùng tương tác) và j/k bù việc "bấm dòng khác". ADR-0025 mục 5 ghi "panel hộp thoại modal". 112 phải tự gánh phần 027 né: hai vùng focus, Esc khi focus không ở panel, lịch sử khi đổi issue bằng bấm dòng, bộ lọc đổi khi panel mở, xếp chồng với chuông, bố cục để danh sách thật sự dùng được.
3. **(Chặn, ngoài quyền uỷ) 027 AC-1 khoá `aria-modal="true"`.** `e2e/specs/027-issue-side-panel.spec.ts:99` kiểm `toHaveAttribute("aria-modal", "true")`. WAI-ARIA 1.2 (tài liệu chính thức, mục `aria-modal`) yêu cầu khi một phần tử khai `aria-modal="true"` thì nội dung bên ngoài phải không tương tác được, tức trái đúng điều 112 làm. Giữ thuộc tính này trên panel không modal là nói sai với trình đọc màn hình (Cần kiểm chứng mức ảnh hưởng thực tế trên trình duyệt/trình đọc màn hình đang dùng; không suy đoán ở đây). Dòng này **không** thuộc 027 AC-7/AC-22 được uỷ, nên cần user quyết (Câu hỏi 1). Ba hướng:
   - a. (khuyến nghị) user duyệt sửa đúng dòng `aria-modal` của 027 AC-1 thành "không có `aria-modal="true"`"; giữ `role="dialog"` (hộp thoại không modal là mẫu hợp lệ của WAI-ARIA APG) và tên truy cập, nên các dòng còn lại của AC-1 giữ nguyên.
   - b. giữ `aria-modal="true"` dù panel không modal: không re-lock, nhưng sai ngữ nghĩa ARIA.
   - c. bật `aria-modal="true"` chỉ khi focus ở trong panel, gỡ khi focus rời panel: qua được AC-1 nguyên văn, nhưng là mẹo lách test, hành vi khó đoán với trình đọc màn hình. Không khuyến nghị.
4. **Rà toàn bộ 027 e2e** (24 test, `:91–672`) theo hướng a:
   | Test | Phụ thuộc modal? | Kết luận |
   |---|---|---|
   | AC-1 (`:98–99`) | `role="dialog"` + `aria-modal="true"` | `role` giữ; dòng `aria-modal` **re-lock ngoài uỷ quyền** (Phản biện 3) |
   | AC-7 (`:217–235`) | bấm ra ngoài thì đóng, không mở D | **re-lock (đã uỷ)**: thay bằng "bấm dòng D thì panel đổi sang D" (AC-2 của spec này) |
   | AC-22 (`:579–593`) | Tab/Shift+Tab 20 lần không rời panel | **re-lock (đã uỷ)**: thay bằng "không bẫy focus" (AC-10) |
   | AC-5, AC-6, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-21 | Esc/nút đóng ngay sau khi mở (focus đang trong panel), focus về dòng | Xanh nếu giữ "mở → focus vào gốc panel" và "đóng → focus về link dòng" (D-5) |
   | AC-8, AC-19, AC-24 | Back/Esc không thêm lịch sử | Xanh (D-3 chỉ thêm quy tắc cho điều hướng **trong lúc** panel mở) |
   | AC-9 | `scrollY` trước mở = sau đóng (±1px), cửa sổ mặc định 1280×720 | **Rủi ro**: ở chế độ cạnh nhau danh sách co bề rộng, thanh lọc/meta dòng có `flex-wrap` có thể đổi chiều cao, scroll anchoring của trình duyệt có thể dời `scrollY` (Cần kiểm chứng). **Không được re-lock** → ràng buộc D-2 |
   | AC-10, AC-11, AC-20a/b, AC-2, AC-3, AC-4 | F5, chuông, j/k, mở từ Backlog/Hàng đợi | Xanh; chuông phải **giữ** mở trang đầy đủ (AC-11 kiểm `issue-panel` = 0 sau khi bấm mục chuông) |
   | AC-23 | 1280×800: mép trái panel > mép phải sidebar, không cuộn ngang, Song song hai cột cùng hàng; 720×900: panel rộng 720, Song song một cột | **Ràng buộc bố cục** cho designer: ở 1280 panel đủ rộng để Song song còn hai cột (ruột có `@container (max-width: 559px)`); ở 720 panel rộng bằng cửa sổ |
   Không test nào dùng `issue-panel-backdrop`, `inert` hay `getByRole` toàn trang khi panel mở (031/048/103 khoanh locator trong `issue-panel`). 031 AC-11 (`/?issue=I_A`, `getByText(TITLE_A)` = 0) không đổi.
5. **Bố cục là chỗ khó nhất.** Hôm nay ở 1280 panel rộng 880px, danh sách chỉ còn 160px (`--panel-peek`) dưới lớp phủ: đủ "thấy" nhưng không đủ "dùng" (meta dòng, nút "Đánh dấu đã đọc", phần lớn thanh lọc và ô tìm bị che). Chỉ bỏ lớp phủ thì đạt chữ của story nhưng không đạt mục tiêu 6 của epic. Hai hướng (D-2): **cạnh nhau** (danh sách co lại vào phần còn trống, khuyến nghị) hoặc **phủ, chừa phần nhìn thấy rộng hơn**. Cạnh nhau rõ ràng hơn nhưng có rủi ro AC-9 ở trên; phủ không đổi bố cục danh sách nhưng che phần phải của dòng.
6. **Cửa sổ hẹp không có chỗ cho hai vùng.** Ở 900px, sidebar 240px + panel đủ hai cột (~610px) thì danh sách còn ~50px. 027 AC-23 khoá panel 720px rộng bằng cửa sổ. Vì vậy dưới một ngưỡng (D-2, designer chốt) panel **phủ vùng nội dung** và danh sách bị che không được nhận focus (nếu không, Tab rơi vào dòng bị che). Shell (sidebar/thanh trên có chuông) vẫn dùng được: đó là phần "chuông, sidebar vẫn dùng được" của story ở mọi bề rộng; "bấm dòng khác" chỉ có khi đủ rộng. Ghi rõ để không ai nghĩ là lỗi.
7. **Lịch sử khi đổi issue bằng bấm dòng.** Link dòng hôm nay `push` một mục lịch sử có cờ `issuePanel`; đóng panel = `history.back()`. Nếu bấm dòng khác khi panel mở cũng `push`, đóng panel sẽ lùi về issue trước chứ không về danh sách (trái 027 AC-8 về tinh thần). Đề xuất D-3: mọi lần mở issue **khi panel đang mở** dùng `replace` như j/k (027 AC-19).
8. **Bộ lọc, ô tìm khi panel mở.** `InboxPage.go` và `BacklogPage.go` điều hướng bằng `searchFromFilters`, không mang `issue` → hôm nay đổi lọc sẽ đóng panel. Story nói ô tìm "vẫn dùng được"; đề xuất D-4 giữ panel và issue đang xem, đổi lọc trong lúc panel mở dùng `replace`, đóng panel về danh sách với bộ lọc **mới** (không lùi về mục cũ có bộ lọc cũ). Issue đang xem có thể rời danh sách: j/k không làm gì (đúng quy tắc 027 AC-21).
9. **Esc khi focus ngoài panel** (epic Câu hỏi 5). Ô tìm là `<input type="search">` (`shared/IssueSearchBox.tsx:62`): Chromium xoá nội dung ô này khi nhấn Esc (hành vi trình duyệt, Cần kiểm chứng trên bản Chrome/Edge đang dùng). Nếu Esc ở ô tìm vừa xoá ô vừa đóng panel thì người dùng mất cả hai. Đề xuất D-5: Esc đóng panel trừ khi đang gõ ở ô nhập (cùng luật `isTypingTarget` của j/k) hoặc một thành phần khác đã xử lý Esc (chuông đang mở: `Bell.tsx:149–154` gọi `stopPropagation`, Cần kiểm chứng rằng nó chặn được listener ở `document` của panel).
10. **Chuông nằm dưới panel.** Sidebar là stacking context `z-index: 1` (`Sidebar.module.css:40`, 084), panel portal vào `body` với `z-index: 41`. Ở chế độ cạnh nhau panel không đè lên chỗ khung chuông (khung chuông 360px từ mép trái sidebar, panel bắt đầu xa hơn); ở chế độ phủ thì có thể đè. Ràng buộc D-6: khung chuông luôn nằm trên panel. Mục chuông vẫn mở **trang đầy đủ** (giữ 027 AC-11, 006b AC-A14; 027 Câu 2).
11. **Epic issue-split-view (055/056) phải đọc lại** (roadmap 112). (i) Mục 4 của epic đó ghi "Panel không modal" là ngoài phạm vi; 112 làm nó thành hiện trạng. (ii) 056 Câu hỏi 3 ("Esc đóng popup rồi bấm dòng khác") trở nên thừa: bấm dòng trực tiếp được. (iii) 055 hai popup chiếm gấp đôi bề rộng: với bố cục cạnh nhau của 112, hai popup ở 1280 không còn chỗ cho danh sách → 055 phải chọn: hai popup chuyển sang chế độ phủ, hoặc thu một popup. 112 không đổi 055/056; ghi cho `/roadmap replan` của epic issue-split-view (orchestrator), không sửa epic đó ở đây.
12. **Cỡ: M** (như roadmap). Không backend. Web: hook focus/Esc thay `useModalPanel`, quy tắc lịch sử, giữ panel khi lọc (Inbox, Backlog), bố cục hai chế độ + `inert` có điều kiện, lớp chuông, CSS; unit cho ba hàm thuần; e2e mới + re-lock 027. Đường cắt nếu vượt: **112a** chế độ cạnh nhau (AC-1…AC-12, AC-14…AC-17) và **112b** chế độ phủ ở cửa sổ hẹp (AC-13, AC-18); trong lúc chờ 112b, dưới ngưỡng giữ hành vi modal của 027.
13. **Chạy sau 108** (campaign thứ tự 4 → 5): 108 đang sửa `InboxPage.tsx` (mục nhóm ngày, `sequence` = dòng dàn phẳng). 112 sửa cùng file; implementer làm trên bản đã có 108.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Ngữ nghĩa và phần sau
- Panel giữ `role="dialog"`, `aria-labelledby="issue-panel-title"` / `aria-label="Issue"` như 027, **bỏ** `aria-modal` (tuỳ Câu hỏi 1).
- Ở chế độ cạnh nhau: **không** `inert` `#root`, **không** lớp phủ (`issue-panel-backdrop` bỏ), **không** khoá cuộn `body`, **không** bẫy Tab. Thân panel `overscroll-behavior: contain` để cuộn trong panel không kéo danh sách.
- Bấm vào vùng ngoài panel (chỗ trống của danh sách, tiêu đề, khoảng giữa dòng) **không** đóng panel.

### D-2. Bố cục theo bề rộng cửa sổ (designer chốt số)
- **Cạnh nhau** khi cửa sổ ≥ ngưỡng `B` (gợi ý xuất phát 1200px; bắt buộc 1280×800 và 1280×720 là cạnh nhau, vì e2e 027 AC-9/AC-23 và AC-2 mới chạy ở đó): panel neo phải, danh sách co vào phần còn lại, **không chồng lên nhau**. Ràng buộc:
  - ở 1280: Song song trong panel vẫn hai cột cùng hàng (027 AC-23; ruột một cột khi `≤ 559px`);
  - ở 1280: nút lọc trạng thái, ô tìm (Inbox, Backlog) và **điểm bấm mở issue của mọi dòng** (link phủ dòng Inbox, title Backlog, link title Hàng đợi) nằm trọn bên trái panel;
  - trang không cuộn ngang;
  - **027 AC-9 phải xanh không sửa**: mở rồi đóng panel không đổi `scrollY` quá 1px dù danh sách co/giãn (vd. tắt scroll anchoring cho vùng danh sách trong lúc đổi bố cục, hoặc giữ chiều cao dòng/thanh lọc không đổi khi co; implementer chọn, Cần kiểm chứng).
- **Phủ** khi cửa sổ < `B`: panel phủ **vùng nội dung** và chừa shell: ≥ 900px panel bắt đầu ở mép phải sidebar; < 900px panel rộng bằng cửa sổ (027 AC-23) và bắt đầu dưới thanh trên của shell (sidebar thành thanh ngang, có chuông). Vùng danh sách bị che thì `inert` (không nhận focus, không có trong cây truy cập); shell không `inert`.
- Đổi cỡ cửa sổ khi panel mở thì chuyển chế độ theo (không đóng panel).
- Hướng khác designer có thể đề xuất ở GATE 2 nếu không giữ được 027 AC-9: **phủ ở mọi bề rộng**, chừa phần nhìn thấy rộng hơn 160px (vẫn thoả mọi ràng buộc "nằm trọn bên trái panel" ở 1280).

### D-3. Lịch sử khi mở issue trong lúc panel đang mở
- Mọi cách mở issue từ danh sách **khi panel đã mở** (bấm dòng Inbox, title Backlog, link title Hàng đợi, "Tải nội dung", "Mở issue bằng URL") điều hướng như `issuePanelNav` nhưng `replace: true`, giữ cờ `issuePanel` (như j/k, ADR-0025 mục 4). Panel chưa mở thì vẫn `push` như 027.
- Ctrl/Meta/Shift + bấm, chuột giữa vẫn mở tab mới ra trang đầy đủ (027 AC-4, `href` mặt nạ không đổi).

### D-4. Bộ lọc, ô tìm khi panel mở
- Đổi trạng thái lọc, tìm (Inbox, Backlog), chọn ngoài phạm vi panel: panel **giữ** issue đang xem; URL vẫn `/issues/<id>` (mặt nạ); search thật đổi theo bộ lọc mới và vẫn có `issue`. Điều hướng này `replace` (kể cả đổi trạng thái lọc, hôm nay là `push`) để Back vẫn đóng panel.
- Đóng panel sau khi đã đổi lọc trong lúc mở: về danh sách **với bộ lọc hiện tại**, không thêm mục lịch sử; Back sau đó về mục trước khi mở panel. Quy tắc thuần `closeStrategy(entry, openedSearch, currentSearch)` → `"back"` (cờ `issuePanel` và search không đổi từ lúc mở) | `"replace"` (ngược lại).
- Ô tìm dùng được ở cả hai chế độ? Không: ở chế độ phủ danh sách bị che (D-2), không có ô tìm để bấm.

### D-5. Focus và bàn phím
- **Mở** (lần đầu hoặc đổi issue bằng bấm dòng/Enter trên dòng): focus vào gốc panel (`tabindex="-1"`), như 027. j/k không dời focus (như 027).
- **Đóng**: focus về link dòng của issue đang hiển thị; không còn dòng thì vùng nội dung danh sách (như 027).
- **Tab**: thứ tự tài liệu, không bẫy. Panel nằm sau danh sách trong thứ tự Tab (portal cuối `body`, sau `#root`): Shift+Tab từ gốc panel tới phần tử focus được cuối của danh sách; Tab từ cuối danh sách vào panel.
- **Esc** (`panelEscapeAction`, thuần): đóng panel khi phím không lặp, không IME, không có Ctrl/Alt/Meta, sự kiện chưa bị xử lý (`defaultPrevented`/đã chặn lan truyền), và focus **không** ở ô nhập (`input`, `textarea`, `select`, `contenteditable`). Focus ở bất kỳ đâu khác (panel, dòng, nút lọc, sidebar, `body`) đều đóng.
- **j/k** giữ nguyên `panelKeyAction` của 027: chạy cả khi focus ở danh sách, không chạy khi focus ở ô nhập.

### D-6. Chuông và sidebar khi panel mở
- Khung chuông hiện **trên** panel ở mọi chế độ và bấm được.
- Mục chuông mở **trang đầy đủ** (không mở trong panel), như 027 Câu 2.
- Bấm mục sidebar sang trang khác: panel đóng theo route (danh sách unmount). Back quay lại mục lịch sử của panel → danh sách + panel hiện lại (cơ chế `__tempLocation` cùng instance router, ADR-0025 mục 3; Cần kiểm chứng bằng e2e AC-9 của spec này).

### D-7. Không đổi
URL mặt nạ, F5 ra trang đầy đủ (`unmaskOnReload`), auto đánh dấu đã đọc theo người (103), `data-panel-current`, j/k và dãy id (108: dòng dàn phẳng từ các nhóm), testid `issue-panel`, `issue-panel-close`, `issue-panel-full-page`, `issue-panel-ref`, `issue-panel-keys`, `issue-not-found-close` và mọi testid ruột trang issue, chuông mở trang đầy đủ, toast/deep link ra trang đầy đủ.

## Acceptance criteria
Dữ liệu chung như 027: I_A (`acme/web#12`, `ログイン画面が崩れる`, đã dịch), I_D (`別の課題D`), I_F (`課題F`) đã tải nội dung, Inbox theo thứ tự I_A, I_D, I_F; cửa sổ **1280×800** (chế độ cạnh nhau) trừ khi ghi khác. Ngưỡng `B`, bề rộng và testid mới do designer chốt ở mục UI; e2e-writer dùng số ở đó.

```gherkin
Scenario: AC-1 Panel mở nhưng phần sau vẫn tương tác được
  Given Inbox có I_A, I_D và đã bấm dòng I_A
  Then `issue-panel` hiện, `role="dialog"`, tên truy cập "[vi] ログイン画面が崩れる", không có `aria-modal="true"`
  And phần tử đang có focus nằm trong `issue-panel`
  And `#root` không có thuộc tính `inert`, không có `issue-panel-backdrop`
  And link dòng I_D tìm được theo vai trò (link tên "[vi] 別の課題D") và điểm giữa phần nhìn thấy của nó không bị panel che
  And `issue-panel` không chồng lên danh sách: mép phải của mọi `issue-row` ≤ mép trái `issue-panel` + 1px

Scenario: AC-2 Bấm dòng khác thì panel đổi sang issue đó, Back vẫn về danh sách
  Given đã vào `/status`, rồi `/?state=all` có I_A, I_D, I_F (I_D chưa đọc), rồi bấm dòng I_A (panel mở)
  When bấm dòng I_D
  Then URL là `/issues/I_D`, chỉ có một `issue-panel`, `issue-title-vi` trong panel là "[vi] 別の課題D"
  And dòng I_D có `data-panel-current="true"`, dòng I_A không có
  And dòng I_D không còn `issue-row-unread`, chuông giảm 1
  And focus nằm trong `issue-panel`
  When bấm Back
  Then panel đóng, URL là `/?state=all`
  When bấm Back lần nữa
  Then URL là `/status` (không mở lại panel I_A)

Scenario: AC-3 Đổi issue trên Backlog, Hàng đợi, bằng "Tải nội dung" và "Mở issue bằng URL"
  Given `/backlog?state=all` có I_A, I_D đã tải nội dung và I_E chỉ có mốc, panel I_A đang mở
  When bấm `backlog-row-title` của I_D
  Then URL là `/issues/I_D`, panel hiện I_D
  When bấm `backlog-load` của I_E
  Then URL là `/issues/I_E`, panel hiện `h1[data-testid="issue-title-ja"]` "古い課題E"
  When nhấn Esc
  Then URL là `/backlog?state=all`, link title dòng I_E có focus
  Given `/queue` có I_A đang dịch và I_D đang chờ, panel I_A đang mở
  When bấm link title của I_D
  Then URL là `/issues/I_D`, panel hiện I_D
  Given Inbox (admin) có I_A, I_D, panel I_A đang mở
  When dán URL của I_D vào "Mở issue bằng URL" và gửi
  Then URL là `/issues/I_D`, panel hiện I_D
  When bấm Back
  Then panel đóng, URL là `/`

Scenario: AC-4 Bấm chỗ trống bên ngoài panel không đóng panel
  Given panel I_A đang mở từ Inbox
  When bấm vào câu "Issue đã tải nội dung, mới cập nhật trước." của danh sách
  Then panel vẫn mở, URL vẫn là `/issues/I_A`

Scenario: AC-5 Lọc và tìm khi panel mở; đóng về danh sách với bộ lọc mới
  Given Inbox `/` có I_A, I_D (mở) và I_C (đóng, title "閉じた課題C"), panel I_A đang mở
  When bấm `inbox-state-all`
  Then danh sách có I_A, I_D, I_C, URL vẫn là `/issues/I_A`, panel vẫn hiện I_A
  When gõ "閉じた" vào `inbox-search-input`
  Then danh sách chỉ còn I_C, panel vẫn hiện I_A, URL vẫn là `/issues/I_A`
  When nhấn j
  Then ô tìm thành "閉じたj" và panel vẫn hiện I_A (j khi đang gõ không chuyển issue)
  When xoá ký tự "j" và bấm `issue-panel-close`
  Then URL là `/?state=all&q=閉じた` (so sau khi giải mã, thứ tự tham số không quan trọng), "Tất cả" vẫn được chọn
  When bấm Back
  Then URL là `/`, không có panel
  Given panel I_A đang mở từ `/backlog?state=all`
  When gõ vào ô tìm Backlog một từ chỉ khớp I_D
  Then panel vẫn hiện I_A, URL vẫn là `/issues/I_A`

Scenario: AC-6 Esc: đóng khi focus ở panel hoặc danh sách, không đóng khi đang gõ hay khi chuông đang mở
  Given panel I_A đang mở từ Inbox
  When đưa focus lên link dòng I_D (không kích hoạt) rồi nhấn Esc
  Then panel đóng, link dòng I_A có focus
  Given panel I_A đang mở lại
  When bấm vào `inbox-search-input` rồi nhấn Esc
  Then panel vẫn mở
  When mở chuông (`bell`) rồi nhấn Esc
  Then `bell-panel` đóng, `issue-panel` vẫn mở
  When bấm vào panel rồi nhấn Esc
  Then panel đóng

Scenario: AC-7 j/k chuyển issue khi focus ở danh sách
  Given Inbox có I_A, I_D, I_F, panel I_A đang mở
  When đưa focus lên link dòng I_F (không kích hoạt) rồi nhấn j
  Then URL là `/issues/I_D` (j theo issue đang xem, không theo dòng có focus), panel hiện I_D
  And focus vẫn ở link dòng I_F

Scenario: AC-8 Chuông dùng được khi panel mở và vẫn mở trang đầy đủ
  Given I_A, I_F chưa đọc, panel I_D đang mở từ Inbox `/`
  When bấm `bell`
  Then `bell-panel` hiện, điểm giữa mục chuông I_F không bị panel che
  When bấm mục chuông I_F
  Then URL là `/issues/I_F`, hiện trang đầy đủ (không `issue-panel`, không `issue-row`)
  When bấm Back
  Then URL là `/issues/I_D`, có `issue-row` và `issue-panel` hiện I_D

Scenario: AC-9 Sidebar dùng được khi panel mở; Back mở lại panel
  Given panel I_A đang mở từ Inbox `/`
  When bấm `nav-backlog`
  Then URL là `/backlog`, không có `issue-panel`
  When bấm Back
  Then URL là `/issues/I_A`, Inbox có `issue-row`, `issue-panel` hiện I_A
  When bấm Back
  Then URL là `/`, không có panel

Scenario: AC-10 Không bẫy focus; Tab đi giữa danh sách và panel
  Given Inbox có I_A, I_D, panel I_A đang mở, focus ở gốc panel
  When nhấn Shift+Tab
  Then focus nằm trong `main` của danh sách (không trên `body`, không trong `issue-panel`), panel vẫn mở
  When nhấn Tab cho tới khi focus rời phần tử focus được cuối của danh sách (tối đa 40 lần)
  Then focus vào một phần tử trong `issue-panel`

Scenario: AC-11 Cuộn danh sách và cuộn panel độc lập
  Given Inbox có 40 issue, dòng thứ 2 là issue có body dài hơn khung panel, panel của nó đang mở, trang ở đầu
  When lăn chuột trên vùng danh sách
  Then `scrollY` của trang tăng, panel vẫn mở
  When cuộn trang về đầu, lăn chuột trên thân panel tới cuối nội dung rồi lăn thêm
  Then thân panel đã cuộn (scrollTop > 0) và `scrollY` của trang vẫn là 0 (cuộn không lan ra trang; Cần kiểm chứng `overscroll-behavior` với panel `position: fixed`)

Scenario: AC-12 Bố cục cạnh nhau ở 1280 giữ đọc được hai cột và dùng được danh sách
  Given cửa sổ 1280×800, panel I_A đang mở từ Inbox, chế độ "Song song"
  Then trong khối body, `content-vi` và `content-ja` cùng hàng (như 027 AC-23)
  And `inbox-state-all`, `inbox-search-input` và link của mọi dòng nằm trọn bên trái mép trái `issue-panel`
  And trang không cuộn ngang (scrollWidth ≤ clientWidth của tài liệu)
  Given `/backlog?state=all` và `/queue` có I_A, panel I_A đang mở
  Then `backlog-row-title` và link title dòng Hàng đợi của I_A nằm trọn bên trái panel

Scenario: AC-13 Cửa sổ dưới ngưỡng: panel phủ vùng nội dung, shell vẫn dùng được
  Given cửa sổ 1024×768 (giả định < B; e2e-writer lấy số dưới B ở mục UI), panel I_A đang mở từ Inbox
  Then mép trái `issue-panel` = mép phải `app-sidebar` (±1px)
  And link dòng I_D không tìm được theo vai trò (vùng danh sách `inert`)
  When bấm `bell`
  Then `bell-panel` hiện và bấm được mục trong đó
  Given cửa sổ 720×900, panel I_A đang mở
  Then `issue-panel` rộng 720px (±1px) và mép trên của nó ≥ mép dưới thanh trên của shell
  And `bell` bấm được
  When đổi cửa sổ sang 1280×800
  Then panel vẫn mở, link dòng I_D tìm được theo vai trò

Scenario: AC-14 Member cũng có panel không modal
  Given member có board xem được chứa I_A, I_D (chưa đọc với member)
  When member bấm dòng I_A rồi bấm dòng I_D
  Then panel hiện I_D, URL `/issues/I_D`, dòng I_D của member không còn chưa đọc
  And số chuông của admin không đổi (103)

Scenario: AC-15 Quy tắc Esc (unit)
  Then panelEscapeAction trả "close" với Escape, focus ở `body`, `a`, `button`, phần tử trong panel
  And trả null khi: focus ở input/textarea/select/contenteditable; isComposing; repeat; Ctrl/Alt/Meta; defaultPrevented; phím khác Escape

Scenario: AC-16 Quy tắc lịch sử (unit)
  Then điều hướng mở issue khi panel đang mở có `replace: true`, giữ cờ `issuePanel`, mask `/issues/$id` + `unmaskOnReload: true`
  And khi panel chưa mở thì không `replace` (như 027)
  And closeStrategy = "back" khi có cờ và search danh sách không đổi từ lúc mở; "replace" khi không có cờ hoặc search đã đổi (bỏ `issue` khi so)

Scenario: AC-17 Chế độ bố cục theo bề rộng (unit)
  Then panelLayoutMode(w) = "side" khi w ≥ B, "cover" khi w < B; 1280 luôn là "side"
  And ở "cover", vùng danh sách bị che (`inert`); ở "side" thì không

Scenario: AC-18 Hợp đồng đã khoá khác giữ nguyên
  Then e2e 027 xanh sau re-lock chỉ AC-7, AC-22 (đã uỷ) và dòng `aria-modal` của AC-1 (nếu user duyệt Câu hỏi 1), mọi dòng khác không sửa, đặc biệt AC-5, AC-8, AC-9, AC-10, AC-11, AC-19, AC-23
  And 006b, 008, 011, 023, 031, 048, 103, 108 (khi đã khoá), smoke xanh không sửa
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1…AC-14 | e2e | `e2e/specs/112-issue-panel-non-modal.spec.ts` |
| AC-15 | unit | `apps/app/web/src/tools/translator/features/issue-reader/panel-keys.test.ts` (thêm ca `panelEscapeAction`) |
| AC-16 | unit | `apps/app/web/src/tools/translator/features/issue-reader/issue-panel-nav.test.ts` (mới) |
| AC-17 | unit | `apps/app/web/src/tools/translator/features/issue-reader/panel-layout.test.ts` (mới) |
| AC-18 | e2e hiện có | `e2e/specs/027-issue-side-panel.spec.ts` (re-lock một phần) và các file liệt kê |

### E2E đã khoá cần re-lock
| File / test | Thay đổi | Quyền |
|---|---|---|
| `027` AC-7 (`:217–235`) | thay "bấm ra ngoài đóng, không mở D" bằng "bấm dòng D thì panel đổi sang D, URL `/issues/I_D`" (trùng AC-2 ở đây, có thể chỉ giữ một bên) | đã uỷ |
| `027` AC-22 (`:579–593`) | thay "Tab/Shift+Tab không rời panel" bằng "focus vào panel khi mở; Shift+Tab ra danh sách, panel vẫn mở" (như AC-10) | đã uỷ |
| `027` AC-1 (`:99`), một dòng `aria-modal="true"` | đổi thành "không có `aria-modal="true"`" | **ngoài uỷ quyền → chặn, cần user (Câu hỏi 1)** |

Không cần re-lock file nào khác (Phản biện 4). 027 AC-9 và AC-23 là ràng buộc, không được sửa.

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`): sửa dòng **Panel issue**, đã thêm ghi chú "(112, draft)" (không modal khi đủ rộng, bấm dòng khác đổi issue bằng `replace`, không bẫy focus, không lớp phủ, Esc trừ ô nhập, cửa sổ hẹp phủ vùng nội dung). Implementer viết lại câu cũ "hộp thoại… bấm ra ngoài" khi xong.
- Aggregate / invariant / event: không. Port: không. Read model, route, migration, harness: không.
- ADR: **sửa ADR-0025** (vẫn Proposed): mục Quyết định 5 ("panel hộp thoại modal") thay bằng D-1, D-2, D-5; thêm vào mục 4 quy tắc `replace` khi panel đang mở (D-3) và đóng sau khi đổi lọc (D-4); Hệ quả: bỏ `inert`/bẫy focus/lớp phủ, ràng buộc scroll anchoring với 027 AC-9, ảnh hưởng 055/056. Gợi ý thêm mục "Sửa đổi 112 (2026-12-15)" thay vì ADR mới (Câu hỏi 9). Không viết trong lượt analyst (ngoài phạm vi file được giao).
- Tài liệu khác khi implement: `apps/app/web/CLAUDE.md` dòng 59 (bỏ "`#root` `inert`", thêm quy tắc `replace`), chú thích `shared/ui/Dialog.tsx:24–25` và bảng primitive `Dialog` ("Khác `IssuePanel` (portal + `#root` inert)"), `usage` của token `scrim` (không còn dùng cho panel) và `panel-peek` nếu designer bỏ, `docs/product/tools/translator/README.md` (dòng `/`, thêm spec/e2e 112).

## UI (nếu có)
Canvas: https://claude.ai/artifact/SQRCfSVvSFwB2d7wYNX8f8 (artboard: Inbox 1440 cạnh nhau, Side1280, Cover1100, Narrow390, BellOpen, Focus, Dark). Chốt ở GATE 2 (2026-12-16).

**Ngưỡng và chế độ**
- `B = 1200px` (bề rộng cửa sổ). `panelLayoutMode(width)`: `width >= 1200` → `side` (cạnh nhau), `< 1200` → `cover` (phủ). Hằng `PANEL_SIDE_MIN = 1200` trong `panel-layout.ts`; CSS dùng cùng số qua `@media (min-width: 1200px)`. 1280×800 và 1280×720 là `side`.
- Gốc `issue-panel` có `data-layout="side"` hoặc `data-layout="cover"` (testid mới không cần; thuộc tính đổi khi đổi cỡ cửa sổ, theo `matchMedia`).
- Khi panel mở, `<html>` có `data-issue-panel="side"` hoặc `"cover"`; đóng thì bỏ thuộc tính. CSS co danh sách dựa trên thuộc tính này, không dựa trên route.

**Chế độ cạnh nhau (`side`)**
- Panel đặt `position: fixed; top: 0; right: 0; bottom: 0`, bề rộng `min(var(--panel-max), calc(100% - var(--sidebar-width) - var(--list-min)))`.
- Token mới `list-min = 380px` (usage: "Bề rộng tối thiểu của cột danh sách bên trái panel issue khi cạnh nhau (112)."). Bỏ token `panel-peek` (chỉ 027 dùng; cover không còn chừa peek). `scrim`: sửa usage, bỏ "panel issue (027, bấm vào thì đóng)", chỉ còn `<dialog>` (063).
- Vùng `main` co: `padding-right` (hoặc `margin-right`) bằng đúng bề rộng panel, nên danh sách nằm trọn bên trái, không chồng. Ở 1280: panel = 1280 − 240 − 380 = 660px, cột danh sách 380px (nội dung ≈ 316px sau padding trang 32px hai bên).
- Danh sách và thanh lọc trong cột hẹp dùng container query trên `main` (`container-type: inline-size`): dưới 520px thanh lọc xuống dòng, ô tìm chiếm cả hàng, meta dòng rút gọn (ẩn giờ trước, giữ số issue). Chiều cao dòng giữ `min-height: 44px`, không đổi giữa mở/đóng.
- Giữ `scrollY` (027 AC-9): lưu `window.scrollY` ngay trước khi gắn `data-issue-panel` và khôi phục sau khi bố cục đổi (một `requestAnimationFrame`); vùng danh sách đặt `overflow-anchor: none` để trình duyệt không tự neo cuộn.
- Phân tách: viền trái `1px solid var(--border)` như 027, không bóng, không lớp phủ. Hiệu ứng mở giữ `clip-path` (không `transform` trên gốc). `overscroll-behavior: contain` trên vùng cuộn của panel.

**Chế độ phủ (`cover`)**
- ≥ 900px: panel từ mép phải sidebar (`left: var(--sidebar-width)`) tới mép phải cửa sổ. < 900px: rộng bằng cửa sổ (027 AC-23), bắt đầu dưới thanh trên của shell.
- Vùng danh sách (phần tử `main` của trang) có `inert` khi `cover`; sidebar và chuông không `inert`. Bỏ `inert` ngay khi đổi sang `side` hoặc đóng panel.
- Không chừa peek, không scrim.

**Dòng đang mở**
- Dòng của issue đang mở trong panel: `data-panel-current="true"` + `aria-current="true"` trên link dòng; nền `var(--ai-soft)`, `box-shadow: inset 3px 0 0 var(--ai)`. Áp cho Inbox, Backlog, Hàng đợi.

**Lớp xếp chồng**
- Panel `z-index: 41`; sidebar (gồm khung chuông) `z-index: 42`, nên chuông mở luôn nằm trên panel ở mọi chế độ (artboard BellOpen).

**Focus và phím**
- Mở panel hoặc đổi issue bằng bấm dòng: focus vào gốc `issue-panel` (`tabIndex=-1`). Đóng: trả focus về link dòng vừa mở (như 027), không có thì về `main`.
- Esc theo `panelEscapeAction`: đóng khi focus không ở ô nhập và chuông không mở; trong ô nhập thì để ô nhập xử lý.
- `issue-panel-keys` giữ chữ "j / k: issue sau / trước · Esc: đóng".
- Trạng thái loading/error/not_found/not_loaded trong panel: như 027. Thanh điều khiển panel giữ nút Quan tâm (106) bên trái nhóm Hiển thị.

**Testid / thuộc tính mới**: `data-layout` trên `issue-panel`, `data-issue-panel` trên `<html>`, `data-panel-current` + `aria-current` trên dòng. Không testid cũ nào đổi; `issue-panel-backdrop` bỏ.

## Ngoài phạm vi
- Mục chuông, toast, deep link mở trong panel (giữ trang đầy đủ).
- Kéo đổi bề rộng panel, nhớ bề rộng, thu gọn danh sách.
- Phím tắt nhảy giữa danh sách và panel (vd. F6), con trỏ chọn dòng bằng j/k khi panel đóng.
- Hai panel cạnh nhau, pin (055/056).
- Bấm dòng khác khi cửa sổ < `B` (danh sách bị che).
- Thông báo trình đọc màn hình khi j/k đổi issue (027 cũng không có).

## Câu hỏi mở
(Campaign uỷ toàn bộ GATE, trừ re-lock ngoài danh sách và đổi quyết định đã chốt trong epic. Câu 1 chặn vì ngoài quyền uỷ.)
1. [x] (User duyệt 2026-12-16) **(Chặn, cần user) Re-lock dòng `aria-modal="true"` của 027 AC-1** (`027-issue-side-panel.spec.ts:99`), ngoài danh sách uỷ quyền (chỉ AC-7, AC-22). Mặc định đề xuất: **xin user duyệt** sửa đúng dòng đó thành "không có `aria-modal="true"`", giữ `role="dialog"` và tên truy cập. Nếu user không duyệt: hướng b (giữ `aria-modal="true"`, ghi nợ a11y vào ADR-0025) trước hướng c (bật/tắt theo focus). Lý do: WAI-ARIA 1.2 yêu cầu nội dung ngoài phần tử `aria-modal="true"` không tương tác được.
2. [ ] **Bố cục rộng: cạnh nhau hay phủ chừa rộng hơn** (D-2). Mặc định: **cạnh nhau** ở ≥ `B`. Lý do: danh sách, ô tìm, meta dòng, nút đọc đều dùng được; phủ thì che nửa phải dòng. Điều kiện: giữ được 027 AC-9; không giữ được thì designer/implementer chuyển sang phủ chừa ≥ phần cần bấm.
3. [ ] **Ngưỡng `B` và chế độ dưới `B`** (D-2). Mặc định: `B` do designer chốt (gợi ý 1200px; 1280 phải là cạnh nhau); dưới `B` panel phủ vùng nội dung, chừa shell, danh sách bị che thì `inert`. Phương án khác: dưới `B` giữ hẳn hành vi modal của 027 (rẻ hơn, nhưng chuông/sidebar không dùng được ở cửa sổ hẹp, trái chữ của story).
4. [ ] **Esc khi focus ngoài panel** (D-5, epic Câu 5). Mặc định: **đóng**, trừ khi đang gõ ở ô nhập hoặc chuông đang mở. Phương án khác: chỉ đóng khi focus trong panel (an toàn hơn nhưng Esc "không làm gì" sau khi bấm vào danh sách, khó đoán).
5. [ ] **Bấm dòng khác khi panel mở: `replace` lịch sử** (D-3). Mặc định: **có**, như j/k; Back luôn đóng panel về danh sách. Phương án khác: `push` (Back đi lùi qua từng issue đã xem, nhưng đóng panel không còn về thẳng danh sách).
6. [ ] **Focus khi đổi issue bằng bấm dòng** (D-5). Mặc định: **vào gốc panel** (như lúc mở; trình đọc màn hình đọc issue mới). Phương án khác: giữ focus ở dòng vừa bấm.
7. [ ] **Đổi lọc/tìm khi panel mở giữ panel** (D-4). Mặc định: **có**, đổi lọc dùng `replace`, đóng về danh sách với bộ lọc mới. Phương án khác: đổi lọc đóng panel (rẻ hơn, nhưng "ô tìm dùng được" chỉ còn là đóng panel).
8. [ ] **Bỏ lớp phủ, bấm chỗ trống không đóng** (D-1). Mặc định: **có**.
9. [ ] **ADR**: sửa ADR-0025 (thêm mục "Sửa đổi 112") hay ADR mới (số kế tiếp 0050). Mặc định: **sửa ADR-0025** vì ADR đó còn Proposed và cùng chủ đề; người viết: orchestrator hoặc implementer bước tài liệu.
10. [ ] **Bỏ bước design?** Mặc định: **không bỏ** (bố cục hai chế độ, ngưỡng `B`, bề rộng, cách giữ `scrollY` là quyết định nhìn thấy được và chặn AC-12/AC-13).
11. [ ] **055/056**: Mặc định: 112 không đổi epic issue-split-view; orchestrator ghi Phản biện 11 vào lần `/roadmap replan` của epic đó (bỏ dòng "Panel không modal" ở Ngoài phạm vi, bỏ Câu hỏi 3 của 056, 055 chọn cách bố trí hai popup với danh sách).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(tracking): … (112)`, giữ `pnpm verify` xanh. Làm trên nhánh đã có 108. Không có bước domain/application/infrastructure/HTTP.)
1. **Hàm thuần + unit.** `panel-keys.ts`: `panelEscapeAction` (AC-15, dùng chung `isTypingTarget`). `issue-panel-nav.ts`: tuỳ chọn `replace` khi panel đang mở, `closeStrategy` (AC-16, `issue-panel-nav.test.ts` mới). `panel-layout.ts`: `panelLayoutMode(width)` + hằng `B` theo mục UI (AC-17). Kiểm: `pnpm test apps/app/web/src/tools/translator/features/issue-reader`.
2. **Lịch sử và bộ lọc.** Link dòng Inbox/Backlog/Hàng đợi, "Tải nội dung", "Mở issue bằng URL" dùng `replace` khi panel đang mở (D-3). `InboxPage.go`, `BacklogPage.go`: khi có `issue` thì giữ `issue` + mask, `replace` (D-4). `useCloseIssuePanel` theo `closeStrategy`. Kiểm: 027 AC-5, AC-8, AC-16, AC-17, AC-19, AC-24 xanh; e2e 112 AC-2, AC-3, AC-5.
3. **Bỏ modal ở chế độ cạnh nhau.** Thay `useModalPanel` bằng hook mới (focus vào gốc khi mở/đổi issue bằng dòng, trả focus khi đóng, Esc theo `panelEscapeAction`); bỏ `inert` `#root`, khoá cuộn `body`, bẫy Tab, backdrop; bỏ `aria-modal` (theo Câu hỏi 1); `overscroll-behavior: contain`. Kiểm: AC-1, AC-4, AC-6, AC-7, AC-10, AC-11.
4. **Bố cục hai chế độ.** CSS theo mục UI: cạnh nhau (danh sách co, không chồng), phủ dưới `B` chừa shell; `inert` vùng danh sách chỉ ở chế độ phủ (theo `matchMedia`, đổi khi đổi cỡ cửa sổ); giữ `scrollY` (027 AC-9); khung chuông trên panel (lớp xếp chồng sidebar/panel, giữ 084 xanh); token theo `tokens.json` → `pnpm tokens`. Kiểm: AC-8, AC-9, AC-12, AC-13; 027 AC-9, AC-23; 084.
5. **Member và hồi quy.** Chạy AC-14, toàn bộ 027 (sau re-lock), 006b, 008, 011, 023, 031, 048, 103, 108, smoke.
6. **Tài liệu.** ADR-0025 mục "Sửa đổi 112"; `apps/app/web/CLAUDE.md` dòng 59; chú thích `Dialog.tsx` + bảng primitive; `usage` token `scrim`/`panel-peek`; UL bỏ "draft" của 112 và sửa câu 027 cũ; hướng dẫn translator (dòng `/`, `/backlog`, `/queue`: panel không modal, spec + e2e 112); roadmap 112 ✅. Kiểm: `pnpm test` (kiểm đường dẫn docs).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích + GATE 1 | 2026-12-16 | User duyệt Câu 1 (re-lock dòng `aria-modal` của 027 AC-1). Orchestrator duyệt mặc định Câu 2–11 theo quyền uỷ: cạnh nhau ở ≥ B, phủ dưới B; Esc đóng trừ khi gõ hoặc chuông mở; bấm dòng `replace`; focus vào gốc panel; đổi lọc giữ panel; bỏ lớp phủ; sửa ADR-0025; có design. Lưu ý cho design: thanh điều khiển panel giờ có nút Quan tâm (106) |
| 2 Thiết kế + GATE 2 | 2026-12-16 | Canvas SQRCfSVvSFwB2d7wYNX8f8. Orchestrator duyệt theo quyền uỷ: B=1200, token mới `list-min` 380px, bỏ `panel-peek`, dòng đang mở có `aria-current`, cover không chừa peek, sidebar z 42 trên panel z 41 |
| 3 E2E + GATE 3 | 2026-12-16 | `e2e/specs/112-issue-panel-non-modal.spec.ts` (AC-1…14, 17 test). Re-lock 027: AC-1 dòng `aria-modal` (user duyệt), AC-7 (bấm dòng khác đổi issue), AC-22 (không bẫy Tab). Thay kiểm "không tìm được theo vai trò" ở AC-13 bằng tổ tiên `[inert]` + không focus được (Playwright không tính `inert` trong `getByRole`). Orchestrator khoá |
| 4 Implement | 2026-12-16 | Commit 240bd79..fcccb1e, CI e2e xanh. Lệch nhỏ so với spec: `closeStrategy(entryState, currentSearch)` đọc search lúc mở từ `history.state.issuePanelFrom`, thay chữ ký 3 tham số ở AC-16 (cùng hành vi); container query đặt trên vỏ danh sách (`.list`/`.page`/`.group`), không trên `main`; `cover` khoá cuộn trang. Sửa theo review: < 900px thanh trên `sticky` khi panel mở và đỉnh panel = `max(đỉnh main, đáy thanh trên)` (trang đã cuộn không còn che chuông, AC-13); không trả focus khi rời trang lúc panel mở; panel đang mở không thêm cờ `issuePanel` vào mục không có cờ (mở bằng URL gõ, đóng thì `replace`); banner của tool chừa `--page-inset-end` ở `side`, panel `cover` bắt đầu dưới banner; ẩn giờ dòng Inbox ở cột hẹp chỉ khi panel mở (108); ADR-0025 cập nhật |
| 5 Review | 2026-12-16 | CHANGES_REQUESTED: 1 must-fix (cửa sổ < 900px, trang đã cuộn, panel phủ che thanh chuông) và 3 should-fix (focus khi đổi route, cờ lịch sử khi mở bằng URL gõ tay, banner bị che); đã sửa ở 6b04c8f, 88d1597 cùng nit giờ cập nhật và ADR |
| 6 Verify | 2026-12-16 | CI 0187059 xanh: 614 e2e passed, unit 6471 |
| 7 Đóng | 2026-12-16 | Spec done, roadmap ✅, campaign ✅ |
