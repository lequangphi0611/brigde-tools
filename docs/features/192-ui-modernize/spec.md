# 192 — Menu và bố cục mới

- Trạng thái: done (theo quyền uỷ của chiến dịch `ui-polish`; user chưa duyệt từng mục)
- Tool: platform
- Context: không đổi context nào; chỉ `apps/app/web/src`, `docs/architecture/design-tokens.md`, hướng dẫn các tool
- Cần UI: có

## User story
Là người dùng Bridge Tools cả ngày, tôi muốn menu gọn, nhớ cách tôi bày, và mỗi màn đưa việc chính lên đầu, để đi giữa các tool nhanh mà không mất chỗ đang làm.

## Hành trình
- Vai: member đọc issue, log work, ghi việc; người mới kết nối Jira, đặt key; admin cấu hình và xem Tình trạng.
- Việc hằng ngày luôn thấy, một lần bấm là tới. Kết nối và quản trị tách xuống dưới.
- Sửa sai: mọi chỗ gập đều mở lại được; rời trang, đăng xuất khi chưa lưu đều hỏi.
- Giả định: member thường có 2 đến 3 tool, mỗi tool 1 đến 2 trang dùng hằng ngày.

## Mẫu đã dựng
Mẫu chạy được ở nhánh tạm `wip-ui-mau` (worktree của phiên chiến dịch, chưa push): code trong `apps/app/web/src` là nguồn cho giá trị CSS và copy. Implementer chép được, nhưng phải bỏ `SidebarTiers.*` (phương án thua), viết lại chỗ đọc DOM hoặc chuỗi viết thẳng trong JSX, và thêm unit.

## Acceptance criteria

```gherkin
Scenario: AC-1 Thu gọn và nhớ
  Given cửa sổ từ 900px, menu đang mở
  When bấm nút "Thu gọn menu" hoặc Ctrl+B (macOS: Cmd+B)
  Then menu còn cột hình 64px, nút đổi tên thành "Mở rộng menu"
  And tải lại trang hoặc mở tab mới vẫn thu gọn; bấm lần nữa thì mở lại

Scenario: AC-2 Thu gọn vẫn đọc được tên và số
  Given menu đang thu gọn
  Then mỗi mục có tên a11y như khi mở, rê chuột hoặc focus thì hiện tên
  And số ở chuông, "Worklog theo ngày" và "Tình trạng" vẫn thấy; số của mục nằm trong nhóm thì gộp lên hình của nhóm

Scenario: AC-3 Nhóm
  Then mỗi tool là một nhóm có tiêu đề bấm để gập/mở (aria-expanded), tool chỉ một trang thì là một dòng
  And "Thiết lập" (Kết nối Jira, Bộ rule log work, Kết nối Slack) đứng sau các tool, mở sẵn
  And "Quản trị" chỉ admin thấy, gập sẵn, tiêu đề mang tổng số cảnh báo
  And lựa chọn gập/mở được nhớ; vào thẳng một trang trong nhóm đang gập thì nhóm đó hiện mở cho lượt xem này
  And nhóm không còn mục nào người dùng được thấy thì không hiện

Scenario: AC-4 Nhóm khi thu gọn
  Given menu đang thu gọn
  When bấm hình "Thiết lập", "Quản trị" hoặc nhóm đang gập
  Then danh sách mở bên cạnh, focus vào mục đầu; mũi tên lên/xuống đi giữa các mục
  And Escape hoặc bấm ra ngoài thì đóng, focus về hình của nhóm

Scenario: AC-5 Màn hẹp
  Given cửa sổ dưới 900px
  Then có thanh trên 52px gồm nút "Mở menu", tên app, chuông; menu không chiếm chỗ nội dung
  When bấm "Mở menu"
  Then ngăn kéo mở, focus nằm trong ngăn; Escape, bấm nền, nút Đóng hoặc chọn một mục đều đóng

Scenario: AC-6 Quay lại đúng chỗ
  Given đang xem Backlog có bộ lọc và đã cuộn
  When sang mục khác rồi bấm lại Backlog trong cùng tab
  Then địa chỉ, bộ lọc và chỗ cuộn như lúc rời; bấm mục của trang đang mở thì về địa chỉ gốc của mục

Scenario: AC-7 Panel cạnh danh sách ở cửa sổ vừa
  Given cửa sổ 1200 đến 1599px, menu đang mở
  When mở panel issue
  Then menu tạm thu gọn, không ghi vào lựa chọn đã nhớ; đóng panel thì mở lại
  And người dùng mở rộng menu trong lúc đó thì menu mở tới khi đóng panel

Scenario: AC-8 Mở issue bằng link ở ô tìm
  Given Inbox
  When dán link issue vào ô tìm
  Then hiện một dòng "Link issue <repo>#<số>" và nút "Mở issue"; Enter cũng mở; lỗi hiện ngay dưới ô

Scenario: AC-9 Ghim và "chưa đọc" ở nơi đang đọc
  Then panel và trang đầy đủ có nút ghim, trạng thái khớp Inbox
  When bấm "Đánh dấu chưa đọc" ở panel rồi mở trang đầy đủ
  Then issue vẫn là chưa đọc

Scenario: AC-10 Bộ lọc Backlog
  Then Status và label nằm sau nút "Bộ lọc", lựa chọn mở/gập được nhớ
  And đang gập mà có lọc thì hiện từng điều kiện dạng thẻ, bỏ được bằng một lần bấm

Scenario: AC-11 Đăng xuất khi chưa lưu
  Given bảng nháp hoặc Bộ rule còn thay đổi chưa lưu
  When bấm "Đăng xuất"
  Then hộp "Rời trang khi chưa lưu?" hiện trước; "Ở lại" thì còn phiên và còn thay đổi

Scenario: AC-12 Câu chat đang gõ
  Given đã gõ mà chưa gửi ở trang Soạn log
  When sang trang khác rồi quay lại trong cùng tab
  Then chữ còn nguyên; gửi xong hoặc đăng xuất thì hết

# AC-13 (nhắc tham chiếu chưa có trong Description, nút "Chép vào Description") đã bỏ ngày 2026-12-26 theo yêu cầu của user; xem AC-28

Scenario: AC-14 Từ hộp log về đúng ô
  Given hộp "Log lên Jira" có dòng bị chặn
  Then dòng bị chặn đứng trước, mỗi dòng có nút "Sửa dòng này"
  When bấm nút đó
  Then hộp đóng, bảng ở đúng ngày, focus ở ô cần sửa

Scenario: AC-15 Hạn nhanh ở Todo
  When mở ô đặt hạn
  Then có "Hôm nay" và "Ngày mai" theo ngày của server, bấm là lưu; đang có đúng hạn đó thì không hiện nút trùng

Scenario: AC-16 Chọn đủ ba việc không làm bảng nhảy
  Given cửa sổ từ 900px, Gợi ý đang mở
  When chọn việc thứ ba
  Then Gợi ý vẫn mở; chỉ gập khi người dùng bấm

# Thêm sau nghiệm thu của designer và hai tester (vòng 3)

Scenario: AC-17 Back từ trang đầy đủ về đúng chỗ đang đọc
  Given panel issue đang mở trên Inbox hoặc Backlog
  When bấm "Mở trang đầy đủ" rồi Back
  Then danh sách hiện lại với panel issue đó đang mở, dòng và chỗ cuộn như lúc rời
  And link "Inbox" / "Backlog" ở đường dẫn về danh sách đúng bộ lọc và dòng, không mở panel
  # đổi 027 AC-24: trước đây Back về danh sách với panel đóng

Scenario: AC-18 Ghim trong lúc đang đọc
  When bấm nút ghim trong panel
  Then nút đổi trạng thái, danh sách và thứ tự j/k đứng yên
  When đóng panel
  Then issue nằm ở khối "Đã ghim"
  # nút ghim trên dòng vẫn xếp lại ngay (111 AC-13)

Scenario: AC-19 "Đánh dấu chưa đọc" chỉ cho issue đó
  When đánh dấu chưa đọc trong panel rồi bấm j
  Then issue kế vẫn tự đánh dấu đã đọc, issue trước vẫn chưa đọc

Scenario: AC-20 Lý do bị chặn còn trên bảng nháp
  Given hộp "Log lên Jira" báo dòng bị chặn
  When đóng hộp
  Then dòng nháp ghi "Lần kiểm vừa rồi bị chặn:" kèm lý do; sửa dòng thì câu này mất

Scenario: AC-21 "Sửa nháp" ở màn hẹp
  When bấm "Sửa nháp" ở trang ngày
  Then tới thẳng khối "Nháp"; "Soạn log" vẫn vào khung chat

Scenario: AC-22 Bộ rule có ticket cần xem lại
  When lưu bộ rule mà có ticket không tìm thấy trên Jira
  Then cạnh nút Lưu ghi số ticket cần xem lại, bấm "Xem ticket" thì tới danh sách đó

Scenario: AC-23 Tạo link mời xong, mở nhóm menu
  When tạo link mời
  Then link vừa tạo vào tầm nhìn, focus ở nút "Sao chép"
  When mở một nhóm menu nằm sát mép dưới
  Then menu cuộn để thấy các mục của nhóm

# AC-24 đến AC-27: góp ý của user ngày 2026-12-26
Scenario: AC-24 Số issue đứng đầu dòng
  When mở Inbox hoặc Backlog
  Then số issue (#101) đứng đầu dòng, trước tiêu đề, thẳng một cột; tên repo xuống cuối dòng

Scenario: AC-25 Log nháp ngay ở trang ngày
  Given ngày đang xem có nháp và đã kết nối Jira
  When bấm "Log lên Jira" ở khối "Nháp chưa log"
  Then hộp "Log lên Jira" mở ngay tại trang; chưa ghi gì lên Jira tới khi bấm xác nhận trong hộp
  And log xong thì giờ đã log và khối nháp được đọc lại, hộp kết quả vẫn còn
  And "Sửa dòng này" sang trang soạn đúng ngày, đúng ô, kèm lý do bị chặn
  Given không có nháp hoặc chưa kết nối Jira
  Then không có nút

Scenario: AC-26 Danh sách và trang đọc memo Slack
  Then danh sách có nút "Tạo memo"; mỗi memo một hàng: kỳ, channel, tình trạng, xoá
  And mục lục của memo tô mục đang đọc, và có cả ở màn hẹp

Scenario: AC-27 Chọn channel Slack
  When bấm "3 ngày", "1 tuần" hoặc "2 tuần"
  Then từ ngày được tính lùi từ đến ngày, gồm cả hai đầu
  And workspace chỉ chưa kết nối thì đứng sau danh sách channel; workspace đọc lỗi vẫn đứng trước

Scenario: AC-28 Bỏ ô Tham chiếu
  Then bảng nháp, bảng trong chat và khối nháp ở trang ngày không còn ô hay cột "Tham chiếu"
  Given AI ghi một tham chiếu mà Description chưa có
  Then dòng nháp không nhắc gì; Description viết thế nào do instruction của người dùng quyết

Scenario: AC-29 Bỏ mẫu tham chiếu khỏi Bộ rule
  Then trang Bộ rule, bộ rule được share và câu trả lời trong chat không còn "Mẫu tham chiếu"
  And lưu dự án không cần khai mẫu; ticket và dấu hiệu nhận diện giữ nguyên
  Given bộ rule cũ đã khai mẫu
  Then dòng nháp có Description không khớp mẫu vẫn log được, và bộ rule cũ vẫn mở được

Scenario: AC-30 Giờ bắt đầu không chồng worklog đã có
  Then hộp log hiện giờ bắt đầu của từng dòng: chỗ trống đầu tiên từ 09:00, né worklog đã có trên Jira
  And bấm xác nhận thì ghi đúng giờ đang hiện
  And ngày không còn chỗ bắt đầu tới 16:00 thì xếp 16:00 và cảnh báo "Chồng giờ với worklog khác", không chặn

Scenario: AC-31 Báo hết lý do bị chặn một lần
  Given dòng thiếu giờ hoặc thiếu Description mà ticket cũng sai
  Then hộp log nêu mọi lý do ngay lần kiểm đầu

Scenario: AC-32 Biết còn nháp ở nhiều ngày
  Given có nháp ở từ hai ngày trở lên trong 31 ngày tới hôm nay
  Then trang ngày và trang soạn hiện "Còn nháp chưa log ở N ngày", link tới từng ngày và nút "Log cả N ngày…"
  And nút mở hộp log của mọi ngày đó, vẫn phải xem lại và xác nhận; chưa kết nối Jira thì trang ngày không có nút
```

Trạng thái giao diện chỉ lưu ở trình duyệt: `localStorage["bridge-tools.nav"]` = `{rail, open}`, `localStorage["bridge-tools.backlog-filters"]`, `sessionStorage["bridge-tools.worklog-chat-text"]`. Không lưu được thì mọi thứ vẫn chạy, chỉ không nhớ. `worklog-chat-text` phải xoá khi đăng xuất (máy dùng chung) và gắn với người dùng.

## Thay đổi

Viết tắt: `W/` = apps/app/web/src, `T/` = W/tools, `WL/` = T/worklog-assistant/features, `SL/` = T/slack-catchup/features. `008:629` = e2e spec 008, dòng 629.

**Chia việc:**
- **Nền (một người, trước):** N1 đến N4. Sửa `W/app/shell`, `W/app/identity`, `W/app/new-version`, `W/app/NotFoundPage.tsx`, `W/shared`, `W/styles`, `T/*/tool.ts`, `T/translator/features/viewing-project`, fixture e2e. Commit xong mới tới A và B.
- **A:** `T/translator` (trừ viewing-project), `T/todo`.
- **B:** `T/worklog-assistant`, `T/slack-catchup`, `W/app/admin`.
- Cần gì thêm ở `W/shared` thì dừng và báo người điều phối.

### Phần 0 — nền

**N1. Token, font**
- Màu, bo góc: chép từ `tokens.json` của mẫu rồi `pnpm tokens`. Mới: `nav-bg` #1c2f66/#121d45 (tối hơn mẫu; `nav-hover`, `nav-active`, `nav-border` ở theme tối hạ theo, giữ tương phản), `nav-ink` #ffffff/#eef2fc, `nav-ink-muted` #c3cdea/#aab6d8, `nav-hover` #263c7a/#203270, `nav-active` #3a5096/#30478c, `nav-border` #3c5296/#3a4f94, `nav-alert` #ffd3cc/#ffb4a8, `nav-alert-ink` #7c130c/#4a0f0a, `sidebar-rail` 64px, `frame` 8px. Đổi: bg, surface-1, surface-2, border, border-subtle, border-strong, ink, ink-muted, ai, ai-soft, radius 5/8/12, `topbar-h` 60px, title-page 26/34.
- Font Be Vietnam Pro 400, 500, 600, 700 (latin và vietnamese, 131 KB woff2, `font-display: swap`) trong `W/styles/fonts`, kèm `OFL.txt`. Tiếng Nhật vẫn dùng `--font-ja`.
- `design-tokens.md`: khung chàm là chỗ duy nhất dùng `nav-*`; phần đọc và nhập luôn trên `bg`.
- Nghiệm thu: chữ/nền đạt 4.5:1 và viền ô nhập 3:1 ở cả hai theme (unit tính từ `tokens.json`); không request font ra ngoài app.

**N2. Khung và menu** (AC-1 đến AC-7)
- Từ 900px, vùng nội dung là một mặt trắng bo 14px nằm trong khung chàm 8px, khung đứng yên khi trang cuộn. `--frame-gap` (0 ở màn hẹp) là biến duy nhất cho phần tử dính hay nổi: panel issue, thanh lưu, Dock của Todo, thẻ bản mới.
- Menu, từ trên: nút thu gọn, tên app, chuông; ô "Project đang xem"; các tool; đường kẻ; "Thiết lập"; "Quản trị"; đáy là avatar kèm tên (link Tài khoản) và nút đăng xuất. Mục trang đang mở luôn nằm trong khung nhìn của menu.
- `ToolNavItem` thêm `section?: "setup" | "admin"`. Mục mới "Lịch worklog" (`nav-worklog-calendar`), "Bộ rule log work" (`nav-worklog-rules`). Mỗi mục một hình riêng; hình của nhóm "Thiết lập" khi thu gọn không trùng hình "Kết nối Jira".
- Testid mới: `nav-toggle`, `nav-open`, `nav-drawer`, `nav-group-<id>`. Giữ mọi `nav-*`, `app-sidebar`, `sidebar-*`, `li[data-tool]`.
- Rê chuột và đang mở khác nhau: nền `nav-hover` so với `nav-active` kèm chữ `nav-ink`. Phím tắt không dùng phím đơn vì bộ gõ Telex đổi `[` thành chữ.
- `aria-label="Điều hướng"` cho nav (giữ tên cũ); ngăn kéo là `dialog` modal; `prefers-reduced-motion` thì không có chuyển động.
- Nghiệm thu: 1280×800, member thấy đủ menu không cuộn; admin thấy tới dòng "Quản trị"; mỗi mục cao ít nhất 32px, trong ngăn kéo 44px.

**N3. Dùng chung**
- `PageLayout`: topbar cùng nền trang, không viền, tiêu đề 20px, mép trái trùng mép nội dung (dòng 14 spec 191). `Button` secondary: nền trắng, viền `--border`.
- `W/shared/ui/More`: phần thu lại (summary có mũi tên, `<details>` thật). Lỗi của ô nằm bên trong thì phần đó tự mở.
- `W/shared/router/leave-question.ts`: nơi trang đăng ký câu hỏi trước khi rời; `UserBlock` hỏi trước khi gọi đăng xuất (AC-11).
- 404: link "Về trang chính" tới `/` (tự chuyển về trang mặc định của người đó). `landing` của Worklog Assistant là `/worklog-assistant/day`; chưa kết nối Jira thì trang ngày đã có lối sang Kết nối Jira.

**N4. Fixture e2e**
- `e2e/support/harness.ts` đặt sẵn `bridge-tools.nav` với mọi nhóm mở, để các spec không nói về menu khỏi phải mở "Quản trị". Mặc định thật (Quản trị gập) kiểm ở spec e2e mới của 192, dùng context không đặt sẵn.

### Phần A — đọc issue, Todo

**A1. Inbox** (AC-8): ô tìm và Mở/Đóng/Tất cả một hàng; bỏ khối "Mở issue bằng URL" và câu "Issue đã tải nội dung…". Nhãn ngày nhỏ, dính đỉnh khi cuộn. Nút "Đã đọc", ghim của dòng nhạt tới khi rê chuột hoặc focus, cột nút không đổi chỗ. Nghiệm thu: 1280×800, dòng đầu ở y ≤ 190 (trước: 330).

**A2. Panel và trang issue** (AC-9): một hàng gồm mã, nút ‹ › (`issue-panel-prev`, `issue-panel-next`, vẫn có j/k), ghim (`issue-pin`), đọc, song song, mở trang đầy đủ, đóng. Bỏ khối "Tiêu đề" lặp lại khi đã dịch xong. Hàng tên cột dính đỉnh. Mở từ Backlog thì đường dẫn và menu ghi Backlog. Nghiệm thu: 1280px, danh sách ≥ 432px và phần đọc ≥ 760px.

**A3. Backlog** (AC-10): tên board và lần quét lên topbar; một hàng gồm tìm, trạng thái, "Chưa ai nhận", "Việc có thể nhận", "Bộ lọc". Dùng một chữ "Chưa ai nhận" ở mọi nơi. "Lưu bộ lọc" chỉ hiện khi có gì để lưu. "Việc có thể nhận" chưa cấu hình thì mở thẳng phần chọn Status. Dòng năm cột: Status, tiêu đề, label, người, mã kèm giờ. Nghiệm thu: 1280×800 thấy ít nhất 9 dòng; không cuộn ngang trong bộ lọc.

**A4. Hàng đợi, Tình trạng:** job đang chờ thử lại mang nhãn "Sẽ thử lại (lý do)" màu cảnh báo, chỉ job đã dừng hẳn mới là "Dịch lỗi". Tình trạng: bỏ viền thẻ, ngăn bằng đường kẻ.

**A5. Todo** (AC-15, AC-16): khu Hôm nay một nền nhạt, việc đã chọn bên trái, Gợi ý rồi việc hôm trước bên phải; hai cột giữ bề rộng dù Gợi ý mở hay gập. Bảng tối đa ba sticky thì mỗi sticky cao tới `100vh - 320px` (tối đa 720px); từ bốn sticky giữ trần hiện có (AC-13 của 145). Nghiệm thu: 1280×800, sticky 5 việc không cuộn khi bảng có ba sticky.

### Phần B — Worklog, Slack, cài đặt

**B1. Ngày:** một hàng: ‹ ›, tên ngày, ô ngày, "Hôm nay" (chỉ khi ở ngày khác), "Xem lịch", "Soạn log" (nút chính, thay "Soạn bằng chat"). Tổng 30px: "3h đã log". Bảng nằm thẳng trên trang. Khối "Nháp chưa log" là khối duy nhất có nền, một dòng "2h chưa lên Jira. 1 dòng thiếu giờ.", nút "Sửa và log". Câu giờ Việt Nam xuống cuối. Chưa có gì: "Bấm Soạn log để kể việc cho AI hoặc tự nhập từng dòng." Nghiệm thu: 1280×600 thấy tổng và ít nhất 2 dòng; 390×844 thấy tổng trên y=340.

**B2. Lịch:** một hàng như trang ngày, Tháng/Tuần bên phải. Ô "Thiếu" tô nền cảnh báo cả ô, "Đủ" chỉ là chữ nhạt. Nút "Đánh dấu nghỉ" (thay "Nghỉ") hiện khi rê chuột hoặc focus trong ô, luôn hiện ở màn chạm; "Bỏ nghỉ" luôn hiện. Đường dẫn "Worklog của tôi /" bỏ vì đã là mục menu. Nghiệm thu: Tab tới nút thì nút hiện rõ; không có hai chữ "Nghỉ" cạnh nhau mà khác nghĩa.

**B3. Soạn log** (AC-12, AC-13): bỏ hai khung, chat và bảng ngăn bằng một đường kẻ; chat đứng yên khi bảng dài. Dòng nháp là lưới số, Ticket, Tham chiếu, Giờ, xoá, Description ngay dưới; "AI" thay nhãn "Từ AI" (tên a11y của nhóm: "Dòng 1, Từ AI"). Có lỗi thì thanh lưu có "Tới lỗi đầu tiên" (`worklog-board-first-error`) và ô đang focus không bị thanh lưu che (`scroll-padding-bottom`). "Huỷ thay đổi" xong hiện "Đã huỷ thay đổi." kèm "Hoàn tác" (`worklog-board-undo-discard`) tới khi sửa tiếp, lưu hoặc rời trang (chưa có trong mẫu). Nghiệm thu: 1280×800 thấy ít nhất 2 dòng nháp và thanh lưu.

**B4. Hộp log** (AC-14): "Jira không thấy ticket" kèm câu "Kiểm lại khoá ticket (ví dụ WEB-12), hoặc hỏi người quản lý Jira xem bạn có quyền xem ticket này không." Testid mới `worklog-log-edit-line`.

**B5. Kết nối Jira:** đã kết nối thì trang mở đầu bằng khối kết nối; bỏ câu dẫn, băng "Đã có địa chỉ Jira" và khối link Bộ rule (đã ở menu); "Thay token" thu lại. Chưa kết nối thì giữ như cũ.

**B6. Bộ rule, Slack:** khối ngăn bằng đường kẻ, chỉ thẻ từng dự án giữ viền. Bộ rule bỏ đường dẫn "Kết nối Jira /". "Bắt buộc" đứng ngay sau tên ô, không ở dưới ô. Chọn channel: khung lựa chọn nền nhạt, không viền.

**B7. Cài đặt AI, Thành viên:** thứ tự Cách gọi model, Base URL, Key của app, Phạm vi, Kiểm thử, rồi "Bảo mật và kiểm tra nâng cao" (thu lại: giới hạn mã hoá, lệnh so bản dịch). Base URL đã đặt thì ô nhập nằm trong "Đổi base URL". Lỗi model: "Chọn hoặc gõ tên model." Trang Key AI: câu "vẫn dùng key của app" chỉ hiện khi đang dịch qua API. Thành viên: "Mời thành viên" (nút chính, sang Link mời, `member-invite-link`) và "Cấp thêm quyền" ở topbar. Nghiệm thu: 1280×800, Base URL đã đặt thì ô Key thấy ngay hoặc sau một lần cuộn ngắn (y ≤ 900).

## Test phải đổi
Đo bằng cách chạy bộ e2e trên mẫu với menu mở sẵn mọi nhóm: 1.553 test, 105 đỏ do thay đổi có chủ ý; 112 AC-11 đỏ sẵn vì test đua với cuộn mượt, orchestrator đã sửa test và khoá lại. Chưa chạy 007, 013a, 032, 058 (ghi cứng cổng). Một test có thể còn dòng đỏ sau dòng đầu tiên ghi ở đây. Nguyên tắc sửa: giữ nguyên điều test bảo vệ, chỉ đổi cách tới và chữ.

| Vì sao đổi | Chỗ phải đổi | Đáng đổi vì |
|---|---|---|
| Mục Lịch, Bộ rule riêng; nhóm mới; thứ tự mục | 088:139,313; 090:926; 091:1265; 093:425,867; 120a:392; 145:179; 173:188; 174:277; 175:234; 177:389; 068:125; 008:605,638; 048:430 | Hai màn dùng hằng tuần đang phải đi vòng qua trang khác |
| Màn hẹp: menu thành ngăn kéo | 008:636; 009:344; 049:73; 058:44-53,188-196; 027:129 (Quản trị) | Menu cũ chiếm nửa màn đầu ở 390px |
| Trang mặc định của Worklog Assistant | 088:207,399 | Mở app là thấy giờ đã log |
| Bỏ form "Mở issue bằng URL", dán link vào ô tìm | 010:291; 011:91; 022:19; 027:443; 112:297; 117:154,230,270,577; 107:373 (tab trống vẫn có ô tìm) | Một ô thay hai, danh sách lên 140px |
| Bỏ khối "Tiêu đề" lặp và câu mô tả Inbox | 008:70,212,233,323,428,504; 026:74; 108:124; 112:314 | Tiêu đề đang hiện hai lần liền nhau |
| 404 về trang chính | 008:351,589 | Người không có Issue Translator bấm "Về Inbox" là vào ngõ cụt |
| Bộ lọc Backlog gập, "Chưa ai nhận", Lưu bộ lọc | 134:114,130,166,184; 135:123,161,207,256 | Bộ lọc cao tới bảy hàng |
| "Hôm nay", "Tháng này", "Tuần này" chỉ hiện khi dùng được | 090:415; 091:416,476,826,1071,1194 | Bớt nút xám |
| "3h đã log", "Soạn log", "Sửa và log", tổng nháp | 090:248; 091:725; 092:737; 095:125,526; 096:572; 102:887; 113:356,548; 130:41,44,135,159 | Nói đúng con số là gì và bấm vào được gì |
| "Đánh dấu nghỉ" | 091:354,508 (tên a11y), 1160; 092:703 | "Nghỉ" vừa là trạng thái vừa là nút |
| Kết nối Jira gọn khi đã nối | 088:207; 089:237; 102:339,352 | Mở "Thay token" trước khi gõ |
| Cài đặt AI: giới hạn mã hoá xuống cuối, Base URL gập | 068:61,125; 071:202,274; 115:264 | Việc cần làm lên trước |
| Todo: Gợi ý bên phải, không tự gập khi đủ ba việc | 151a:166,259,328,1127 | Bảng nhảy 60px ngay lúc bấm |

**Bắt buộc không đổi test:** 113:381 (tooltip nằm trên thanh 390px), 126:341,399, 145:117, 146a:589, 146b:935, 174:1140, 175:913, 176:276,1025, 177:1144, 162:646, 147:663, 151a:1151. Lần chạy đầu của mẫu đỏ ở các dòng này và đã sửa trong mẫu: địa chỉ nhớ của mục (AC-6) phải lấy từ địa chỉ **đã vào xong** của router, nếu không bấm mục cũ sẽ tới nhầm trang mới. 095:939: "Tới lỗi đầu tiên" đặt ngoài phần tử `worklog-board-issues`.

**Unit đổi theo chữ và cấu trúc:** test của `tool-access` (trang mặc định), `calendar-logic` ("Đánh dấu nghỉ"), `day-drafts-logic` (tổng nháp). `router.test.ts` và `architecture.test.ts` đỏ là lỗi của mẫu, code thật phải xanh mà không sửa test: feature chỉ import nhau qua `index.ts`, menu không import file feature.

**E2e mới:** `192-ui-modernize.spec.ts` cho AC-1 đến AC-12, AC-14 đến AC-25, AC-28 đến AC-32 (AC-26 ở 177, AC-27 ở 175); AC-1, AC-3 dùng context không đặt sẵn localStorage.

## Dòng "Chờ user quyết" của spec 191
- **Làm ở đây:** 1 (A5), 2 (AC-13, người dùng bấm chứ app không tự chép), 5 (N2), 8 (N3), 9 (B2), 10 (B7), 11 (B7), 12 (B5), 13 (N3), 14 (N3), 15 (B1, B3).
- **Để lại vì cần API hoặc đổi luật:** 3 việc không gắn issue; 4 người tạo, assignee, Status, label ở trang issue; 6 giờ bắt đầu app tự đặt; 7 còn thiếu bao nhiêu giờ (client không có số giờ chuẩn).

## Tác động domain
- Aggregate, event, API, cấu hình, migration: không. Dependency: không (font chép vào repo).

## Ngoài phạm vi
- Chấm chưa đọc ở dòng Backlog (DTO không có); địa chỉ Jira trên trang Kết nối Jira cho member (API không trả); vì sao một ticket không cần tham chiếu mà ticket khác bị chặn (luật server).

## Kế hoạch implement (outside-in)
1. Orchestrator đổi các e2e ở "Test phải đổi" và viết e2e mới cho AC-1 đến AC-16, re-lock.
2. Phần 0, chạy toàn bộ e2e, commit. A và B song song; unit cho `nav-model.ts`, leave-question, parse localStorage hỏng, chép tham chiếu, ngày mai.
3. `pnpm verify`, chụp trước/sau ở 1280×800, 1280×600, 390px, theme tối; tester thử lại các luồng log work và đọc issue.
4. Cập nhật hướng dẫn tool (màn hình, menu) và `/whats-new`.

## Câu hỏi mở
- Không có câu nào chặn việc làm.

## Chờ user quyết (cuối chiến dịch `ui-polish`)
Cần đổi server:
1. ~~Giờ bắt đầu khi log chồng worklog đã có~~ (xong, AC-30).
2. ~~Báo hết lý do bị chặn trong một lần~~ (xong, AC-31).
3. Trang ngày ghi còn thiếu bao nhiêu giờ; việc không gắn issue; trang Key AI nói đúng "vẫn dùng key của app"; nút ghim cho issue ngoài project đang xem.

Chỉ giao diện:
4. Một tên cho "Worklog theo ngày" (menu) và "Worklog của tôi" (tiêu đề trang).
5. "Kết nối Jira/Slack" dễ lẫn "Cài đặt Jira/Slack".
6. Gợi ý Todo ghi "Đánh dấu hôm nay" bị đọc thành nút.
7. Thứ tự nút trong hộp thoại (27 file); sticky 264px; rút chữ các trang cài đặt.

Tài liệu và test:
8. (xong 2026-12-26) `apps/app/web/CLAUDE.md`: bỏ mô tả ô "Mở issue bằng URL" và menu hẹp "một hàng cuộn ngang"; thêm `section`, `nav-memory`, `leave-question`, `More`, `restore-scroll`, `--frame-gap`, `--bar-h`, TextControl, Button `danger`, StatusBadge `accent`, PageLayout `width="form"`, ngoại lệ `sessionStorage` của câu chat.
9. (xong 2026-12-26) ADR-0025 từ Proposed sang Accepted.
10. 092 AC-9 chập chờn hiếm (2 lần, qua khi thử lại; chạy lặp 73 lần không tái hiện, ở cả bản trước chiến dịch).

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| Thiết kế, mẫu | 2026-12-25 | Dựng thật hai phương án menu và mọi màn ở trên, chụp sáng, tối, 390px. Chọn phương án một cột |
| Duyệt | 2026-12-25 | Orchestrator duyệt theo quyền uỷ toàn bộ: menu "Một cột"; "Thiết lập" mở sẵn; Todo từ bốn sticky giữ trần cũ; khung chàm ở theme tối hạ sáng |
| E2e 112 AC-11 | 2026-12-25 | Đỏ 4/4 ở cây chính sau khi máy khởi động lại, đo ra test đặt `scrollY` về 0 khi cú lăn trước còn chạy; thêm bước chờ cuộn đứng yên, xanh 8/8, khoá lại. Không đổi điều kiểm tra |
| Phần 0 (nền) | 2026-12-25 | Khung chàm, menu một cột, font, token, `More`, `leave-question`, `nav-from`. `router.test.ts` đổi một kỳ vọng (redirect tới `/worklog-assistant/day`) vì `landing` đổi theo N3. `008:351` là trang "Không tìm thấy issue", giữ "Về Inbox" |
| E2e | 2026-12-25 | 37 file đổi theo bảng + `192-ui-modernize.spec.ts`, khoá lại. Bổ sung ngoài bảng: 062 AC-14, 095:541, 008 AC-31, 117 (câu gợi ý member), 145 nhãn "Todo" |
| Phần A | 2026-12-25 | A1 đến A5 xong. Đo ở 1280: dòng đầu Inbox y=164, danh sách 432px, panel 776px, Backlog thấy 10 dòng. Nút ghim ẩn với issue ngoài project đang xem (không có API trạng thái ghim). E2e translator, todo, 192: 899 xanh, 9 đỏ đều của phần B |
| Phần B | 2026-12-25 | B1 đến B7 xong, gộp. Chưa làm: câu "vẫn dùng key của app" ở trang Key AI (API cho member không nói đang dịch bằng cách nào); báo sớm "thiếu tham chiếu theo mẫu" trên bảng nháp (bộ khớp mẫu ở server, client đoán có thể sai). "Sửa dòng này" ẩn với dòng của ngày khác khi bảng còn thay đổi chưa lưu. Lỗi model: "Chọn hoặc gõ tên model (1–200 ký tự)." (068 khoá lại) |
| Review | 2026-12-25 | 1 phải sửa, 5 nên sửa; sửa hết trừ tài liệu `apps/app/web/CLAUDE.md` (chờ user). Menu nhớ cả state của app; ô chat khoá khi lượt gửi còn chạy; "log đi" không mở hộp log khi bảng chưa lưu; `k` không đưa dòng vào dưới nhãn ngày. 192 thêm ca cho từng lỗi, khoá lại |
| Nghiệm thu, tester | 2026-12-25 | Designer: desktop đạt, 390px và trang đăng nhập phải sửa. Tester đọc issue xong 7/7 việc; tester log work log đủ 4/4 dòng, không mất chữ. Sửa thành AC-17 đến AC-23. Log 8 giờ vẫn khoảng 17 lần bấm vì server báo từng lý do chặn một (chờ user) |
| Sửa test | 2026-12-25 | 027 AC-24 đổi theo AC-17. 062 AC-18: kênh đẩy chạy trong SharedWorker nên phải bỏ SharedWorker ở trang đó mới giữ được trang cũ; kiểm hai chiều. 092 AC-9 chập chờn hiếm, chưa tái hiện, không sửa |
| advisor (audit) | 2026-12-25 | Không có điểm chặn. Làm ngay: bỏ câu chat và chỗ đọc của người trước khi người khác đăng nhập sau lúc phiên hết hạn; bổ sung ADR-0017, ADR-0025. Story sau: gom cờ "đang giữ chưa đọc" về một nơi; đổi tên trung tính cho dấu panel ở phần dùng chung |
| 6b Có gì mới | 2026-12-25 | Có note cho 190, 191, 192 (agent `whats-new-writer`) |
| Verify | 2026-12-26 | `pnpm verify` xanh ở 7d5c181: unit 9308, e2e 1635, khoá e2e khớp |
| Góp ý sau chiến dịch | 2026-12-26 | User: số issue lên đầu dòng, log nháp ngay ở trang ngày, làm lại các màn Slack → AC-24 đến AC-27. Giữ hộp xác nhận khi log vì ghi Jira không hoàn tác được. Kết nối Slack: workspace lên trước hướng dẫn khi đã có kết nối. Test đổi có chủ ý, khoá lại: 008 AC-19, 010 AC-7 và AC-10, 023 AC-9 và AC-14 (số và repo tách chỗ), 130 ("Sửa nháp", có một nút log) |
| Plugin cho designer | 2026-12-26 | User yêu cầu: khai báo `frontend-design` ở `.claude/settings.json`, agent `designer` nạp sẵn skill này |
| Verify | 2026-12-26 | Bản 30c9a72: unit 9310, khoá e2e khớp, e2e xanh hết (nhóm ghi cứng cổng 4317 chạy riêng, 27/27) |
| Bỏ ô Tham chiếu | 2026-12-26 | User: không bao giờ dùng → AC-28. API, `workRef` trong DB và prompt AI giữ nguyên. "Mẫu tham chiếu" ở Bộ rule (luật chặn theo Description) và cột Tham chiếu ở "Ví dụ AI học" (ví dụ cũ) giữ nguyên. Đổi test: 095, 099, 130, 192 |
| Bỏ mẫu tham chiếu | 2026-12-26 | User: không biết cấu hình nên khai bừa; đã xác nhận đúng ô "Mẫu tham chiếu" → AC-29, gồm luật chặn `reference_missing`. Link "Mở Bộ rule" trong hộp log và việc Back mở lại hộp bỏ theo (chỉ dùng cho lý do này). Đổi test: 092 đến 102, 113 đến 115, 192. Không migration |
| Giờ log, nháp nhiều ngày | 2026-12-26 | User đồng ý sửa giờ bắt đầu và báo hết lý do → AC-30, AC-31; user hỏi cách biết còn nháp nhiều ngày, chọn hiện ở trang ngày và trang soạn → AC-32. API: `startTime` trong preview, `starts` tuỳ chọn trong `POST /log-batch`, `GET /drafts/pending` chỉ đọc; không migration. Cách viết Description do instruction của người dùng quyết, không sửa prompt. Đổi 096, 097 (kỳ vọng cũ ghi chồng lên worklog có sẵn) |
| advisor | 2026-12-26 | bỏ qua cho AC-30 đến AC-32: hành vi do user chốt, theo khuôn sẵn có của 096/130, không hệ ngoài, migration hay quyền mới; lý do và đánh đổi ghi ở ADR-0044 "Bổ sung 192" |
| Bỏ nhắc tham chiếu | 2026-12-26 | User: bỏ câu nhắc "Description chưa có …" vì Description do instruction quyết → bỏ AC-13, sửa AC-28; gỡ cả "Chép vào Description" và "Bỏ". `workRef` của AI vẫn lưu, không hiện ở bảng nháp. Đổi 095, khoá lại |
