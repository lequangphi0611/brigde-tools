# 027 — Mở issue dạng panel bên phải từ danh sách

- Trạng thái: done
- Context: Tracking (UI tool translator: Inbox `/`, Backlog `/backlog`, Trang hàng đợi `/queue`, Trang issue `/issues/:id`). Không đổi backend, không migration, không đổi port.
- Cần UI: có (panel mới chồng lên danh sách; mục UI chờ bước design)

> **Nguồn:** dòng 027 của `docs/product/roadmap.md` (user đề xuất 2026-12-03): "Mở issue dạng popup (panel bên phải kiểu GitHub Projects) từ Inbox, Backlog, Queue: URL vẫn là `/issues/:id` (deep link/toast/F5 ra trang đầy đủ, Back đóng popup), Esc đóng, giữ trạng thái danh sách; j/k chuyển issue trước/sau." Cỡ M, phụ thuộc 008, 010, 023, 006b (xong).
>
> **User đã chốt (2026-12-03, không hỏi lại):** (1) áp dụng cho mọi danh sách Inbox, Backlog, Hàng đợi; (2) URL đổi thành `/issues/:id` khi mở panel; deep link, link trong toast, F5, mở thẳng URL → trang đầy đủ như hiện tại; Back của trình duyệt đóng panel, danh sách nguyên trạng; (3) Esc đóng, có nút đóng, giữ cuộn, bộ lọc, ô tìm, `?state=`, `?project=`, `?q=`; (4) j/k "được thì tốt"; (5) bên trong panel là nội dung trang issue hiện có (Song song / Chỉ tiếng Việt, Dịch ngay, đã đọc / chưa đọc, Theo dõi lại…); mở panel tính là mở trang issue (tự đánh dấu đã đọc như 006b); (6) 026 (cột Việt 120ch) gộp chung PR với 027.

## User story
Là người dùng đọc issue tiếng Nhật đã dịch, tôi muốn bấm một issue trong Inbox, Backlog hoặc Hàng đợi thì issue mở trong một panel rộng trượt từ bên phải, danh sách vẫn nằm phía sau, đóng bằng Esc hoặc Back là về đúng chỗ đang xem, và chuyển issue trước/sau bằng j/k, để đọc lướt nhiều issue liên tiếp mà không mất bộ lọc, ô tìm và vị trí cuộn.

## Phản biện story (analyst)
Đã đọc ngày 2026-12-03: `apps/app/web/CLAUDE.md`, ADR-0017; web `tools/translator/routes.ts`, `tool.ts`, `app/router.tsx`, `shared/router/root-route.ts`, `app/shell/{AppShell,Sidebar,Bell}.tsx`, `shared/ui/PageLayout.*`, `features/issue-reader/{IssuePage.tsx,IssuePage.module.css,ContentBlock.module.css,use-auto-mark-read.ts,IssueTrail.tsx}`, `features/inbox/IssueRow.tsx`, `features/backlog/{BacklogRow.tsx,use-backlog.ts}`, `features/queue/QueueRow.tsx`, `features/open-issue/use-open-issue.ts`, `features/onboarding/onboarding-guard.ts`; mã nguồn `@tanstack/router-core@1.171.39` (`dist/esm/router.js`: `parseLocation`, `buildLocation`, `commitLocation`); mọi file trong `e2e/specs/`; spec 026.

1. **Không trùng, không mâu thuẫn vision.** Đây là thay đổi cách điều hướng của UI, không đổi read model, port, event. 025 (mở bằng URL trong hộp thoại) là story khác, chỉ chạm vào chỗ đặt ô URL; xem mục 9.
2. **Nơi đang link tới trang issue** (rà `to: "/issues/$id"` trong `web/src`):

   | Nơi | Hiện tại | Đề xuất 027 |
   |---|---|---|
   | Dòng Inbox (`IssueRow`, link phủ dòng) | điều hướng sang trang | **panel** |
   | Title dòng Backlog (`backlog-row-title`, chỉ khi đã tải nội dung) | điều hướng | **panel** |
   | Nút "Tải nội dung" trên Backlog (`use-backlog.ts`, tải xong thì mở issue) | điều hướng | **panel** (người dùng đang ở danh sách) — Câu 3 |
   | Link title dòng Hàng đợi (`QueueRow`) | điều hướng | **panel** |
   | Ô "Mở issue bằng URL" trên Inbox (`use-open-issue.ts`) | điều hướng | **panel** — Câu 3 |
   | Mục chuông (`Bell`, sidebar, mọi trang) | điều hướng | **giữ trang đầy đủ** (chuông không thuộc danh sách nào; trên trang `/status` không có danh sách để nằm sau) — Câu 2 |
   | Toast (007), deep link, F5, mở URL trong tab mới | trang đầy đủ | giữ trang đầy đủ (user chốt) |
   | "Về Inbox" trên trang issue không tìm thấy, link sidebar | — | không đổi |

3. **Cơ chế router — chọn route masking của TanStack Router** (ADR-0025 Proposed). Ba hướng đã cân nhắc:
   - a. **Masking + tham số ẩn `issue` trên route danh sách (khuyến nghị).** Bấm dòng = `navigate({ to: <route danh sách hiện tại>, search: { ...search hiện tại, issue: id }, mask: { to: "/issues/$id", params: { id } } })`. Router khớp route danh sách (vẫn render, không unmount, query key không đổi vì không gồm `issue`), danh sách render panel khi `search.issue` có giá trị; thanh địa chỉ và `history` hiện `/issues/<id>`. `Link` có `mask` render `href` = URL mặt nạ (`router.js`: `(location.maskedLocation ?? location).publicHref`), nên Ctrl+click / chuột giữa / "mở trong tab mới" ra trang đầy đủ. Back = mục lịch sử trước (danh sách không có `issue`) → panel đóng, danh sách giữ nguyên. Sidebar (`useMatchRoute` theo vị trí thật) vẫn sáng mục của danh sách đang nằm sau.
     - **Bẫy F5 (đã đọc mã):** vị trí thật được cất trong `history.state.__tempLocation`. `history.state` còn nguyên qua reload, và với mặc định `unmaskOnReload: false` thì `parseLocation` dùng lại `__tempLocation` (`__tempKey` rỗng) → **F5 sẽ hiện lại danh sách + panel**, trái với hành vi user chốt. Phải bật `unmaskOnReload: true` (trên router hoặc từng lần điều hướng): khi đó `__tempKey` = khoá ngẫu nhiên của instance router, reload tạo khoá mới nên không khớp → render đúng URL `/issues/<id>` = trang đầy đủ. Khoá bằng AC-10.
     - Trade-off: dựa vào tính năng masking (ít người dùng) và cấu trúc `history.state` nội bộ của TanStack; nâng phiên bản router phải chạy lại AC-8, AC-10. Mỗi route danh sách thêm tham số `issue` (validate bằng zod); gõ tay `/?issue=I_A` (không mặt nạ) cũng mở panel, chấp nhận được.
   - b. **Location state `background` (mẫu React Router):** điều hướng thật tới `/issues/$id` kèm `state.background`; route issue tự render lại component danh sách ở dưới. TanStack chỉ render một nhánh route, component danh sách đọc `getRouteApi("/").useSearch()` sẽ hỏng khi route `/` không khớp → phải viết lại cả ba trang danh sách để nhận search qua prop; sidebar sáng "Inbox" kể cả khi nằm sau là Backlog; `history.state` qua reload vẫn còn `background` nên F5 cũng phải xử lý riêng. Loại.
   - c. **Route con dưới từng danh sách** (`/backlog/issues/$id`…): một URL không thể có ba cha; vi phạm "URL vẫn là `/issues/:id`". Loại.
   - d. State React + `history.pushState` tự viết, bỏ qua router: lệch state của TanStack, Back/Forward khó đúng. Loại.
4. **Guard onboarding chạy lại ở mỗi lần mở/đóng/j/k.** `beforeLoad` của `/` và `/backlog` gọi `fetchQuery(onboarding, staleTime: 0)`: với hướng a, mỗi lần mở panel, đóng panel và mỗi phím j/k là một điều hướng trong cùng route → thêm một lượt `GET /api/onboarding` trước khi render (trễ, và trễ hơn khi app chậm). Đề xuất: bỏ qua guard khi `cause === "stay"` (đã ở trong route, chỉ đổi search) — `beforeLoad` của TanStack nhận `cause`; **Cần kiểm chứng** giá trị `cause` khi chỉ đổi search (thử trong unit test router hoặc log tạm khi implement). Không đổi hành vi guard khi vào route lần đầu (022/013b đã khoá).
5. **Trang issue phải tách vỏ và ruột.** `IssuePage` hiện tự bọc `PageLayout` (= thẻ `main`, trail "Inbox / …"). Trong panel, danh sách đã có `main` → không được có `main` thứ hai, trail "Inbox / …" sai khi nằm trên Backlog. Tách: `IssueReader` (ruột: đầu trang, thông báo, khối nội dung, mọi trạng thái loading/error/not_found/not_loaded) + hai vỏ: `IssueRoute` (trang đầy đủ, `PageLayout` + trail như cũ, không đổi DOM để 008/024/026 xanh) và `IssuePanel` (hộp thoại). `data-testid="issue-page"` và `data-view-mode` đặt trên phần tử gốc của ruột trong **cả hai** vỏ, để test kiểm chế độ hiển thị dùng được cho cả hai và CSS `[data-view-mode="vi"] …` của `ContentBlock` vẫn ăn.
6. **CSS theo viewport sai trong panel.** `ContentBlock.module.css` và `IssuePage.module.css` xếp một cột theo `@media (max-width: 899px)` (bề rộng cửa sổ). Panel hẹp hơn cửa sổ → ở cửa sổ 1280px, panel ~900px vẫn chia đôi được, nhưng nếu designer chọn panel hẹp (vd. 640px) thì hai cột bị bóp. Đề xuất chuyển sang **container query** (`container-type: inline-size` trên gốc `IssueReader`, `@container (max-width: …)`) để ruột tự xếp theo bề rộng của chính nó, giữ nguyên ngưỡng 899px cho trang đầy đủ (bề rộng vùng nội dung ở cửa sổ 899px là ~899px khi sidebar thành thanh ngang, nên AC-32 của 008 và AC-1..4 của 026 không đổi). **Cần kiểm chứng:** ngưỡng container tương đương; chạy lại 008 AC-32 và 026.
7. **Tương tác với 026 (cột Việt 120ch).** Ở chế độ Chỉ tiếng Việt, khối chưa mở bản gốc dùng `minmax(0, var(--measure-wide))`: trong panel hẹp hơn 120ch, cột Việt tự co bằng bề rộng khối (đúng ý 026: "chiếm gần hết bề rộng"), không tràn ngang. Không cần token mới. Khoá bằng AC-23.
8. **j/k khả thi, chi phí nhỏ.** Trang danh sách đã có mảng dòng đang hiển thị (dữ liệu query), panel do chính trang danh sách render → truyền danh sách id theo thứ tự hiển thị vào panel; chuyển issue = điều hướng như mở dòng nhưng `replace: true` (Back vẫn đóng panel về danh sách, không phải lùi qua từng issue đã xem). Quy tắc đề xuất (Câu 4):
   - j = issue kế tiếp (xuống), k = issue trước (lên), theo thứ tự đang hiển thị (sau lọc, tìm, trần 100 của Inbox); hết đầu/cuối thì đứng yên, không vòng.
   - Inbox: mọi dòng. Backlog: chỉ dòng có link (đã tải nội dung); dòng chỉ có mốc / chưa có thẻ bị bỏ qua. Hàng đợi: thứ tự đang dịch → đang chờ → lỗi, một issue xuất hiện hai lần (một job đang dịch + một job chờ/lỗi, ADR-0012) chỉ tính lần đầu.
   - Issue đang xem không còn trong danh sách (vd. vừa đóng trong khi lọc Mở, job vừa xong và rời Hàng đợi) → j/k không làm gì.
   - Không xử lý khi có phím Ctrl/Alt/Meta, khi đang gõ IME (`isComposing`), khi focus trong ô nhập (`input`, `textarea`, `select`, `contenteditable`) — logic thuần, khoá bằng unit.
   - Trên trang đầy đủ j/k và Esc không làm gì (không có danh sách nào ở sau).
   Đường cắt nếu vượt M: tách **027b "j/k trong panel"** = AC-18..AC-21 + bước 6 kế hoạch.
9. **Hộp thoại modal hay panel không modal** (Câu 1). Khuyến nghị **modal**: `role="dialog"` + `aria-modal="true"`, bẫy focus, phần sau không tương tác được (`inert`), bấm vào vùng danh sách còn thấy bên trái (lớp phủ) thì đóng panel. Lý do: a11y đơn giản và chắc (một vùng tương tác), Esc/Back/focus trả về rõ ràng, j/k đã thay cho việc "bấm dòng khác khi panel đang mở". Panel không modal (bấm dòng khác thì đổi issue, danh sách vẫn cuộn được) giống GitHub Projects hơn nhưng phải quản lý hai vùng focus, landmark `complementary`, Esc chỉ khi focus trong panel — không chọn ở 027. Hệ quả: khi panel mở, chuông và sidebar không bấm được (phải đóng panel trước). 025 (hộp thoại mở bằng URL) mở từ topbar Inbox, không chồng lên panel.
10. **Hợp đồng e2e đã khoá — rà 12 assertion `toHaveURL(/\/issues\/…/)` ở 8 file** (danh sách chi tiết ở mục "Spec đã khoá bị ảnh hưởng"). Với hướng a + modal + giữ testid, **không phải sửa spec nào**, với ba điều kiện implementer phải giữ:
    - (i) title trong panel vẫn là `h1` (`023 AC-11`, `011 AC-15/AC-20` dùng `h1[data-testid='issue-title-ja']` sau khi mở từ danh sách / ô URL). Hộp thoại có `h1` riêng là chấp nhận được về a11y (nội dung modal là ngữ cảnh riêng, `aria-labelledby` trỏ vào nó).
    - (ii) mọi testid của trang issue giữ nguyên tên trong panel (`issue-page`, `issue-title-vi`, `issue-title-ja`, `content`, `translate-now`, `issue-closed`…); không testid nào của trang issue trùng với testid của Inbox/Backlog/Hàng đợi (đã đối chiếu: không trùng), nên dù danh sách vẫn trong DOM, `getByTestId` không vi phạm strict mode.
    - (iii) mục chuông vẫn mở trang đầy đủ (`006b AC-A14`).
    Va chạm còn lại chỉ xảy ra với **test mới** dùng `getByRole`/`getByText` toàn trang khi panel mở (title có ở cả dòng lẫn panel; nút "Đánh dấu đã đọc" có ở dòng Inbox lẫn panel). Phần sau `inert` làm `getByRole` bỏ qua danh sách, nhưng `getByText` thì không → e2e-writer phải khoanh locator trong `getByTestId("issue-panel")`.
11. **Cỡ: M (cận trên).** Tách vỏ/ruột trang issue + container query (S), panel + masking + Esc/Back/đóng/focus cho ba danh sách (M−), j/k (S−). Nếu vượt: tách 027b như mục 8.

## Acceptance criteria
Dữ liệu chung: issue I_A (`acme/web#12`, title Nhật `ログイン画面が崩れる`, đã dịch → `[vi] …`), I_D, I_F đã tải nội dung, mới cập nhật trước theo thứ tự I_A, I_D, I_F trên Inbox (trừ khi scenario nói khác). Testid mới (đề xuất, designer chốt tên ở mục UI): `issue-panel` (gốc hộp thoại), `issue-panel-close` (nút đóng), `issue-panel-full-page` (mở trang đầy đủ). "Trang đầy đủ" = trang issue như 008: không có `issue-panel`, không có `issue-row`/`backlog-row`/`queue-row` trong DOM, trail "Inbox / acme/web#12".

```gherkin
Scenario: AC-1 Bấm dòng Inbox mở panel, danh sách vẫn ở sau
  Given Inbox `/` có I_A, I_D
  When bấm dòng I_A
  Then URL là `/issues/I_A`
  And `issue-panel` hiện, `role="dialog"`, `aria-modal="true"`, tên truy cập là title tiếng Việt của I_A
  And trong `issue-panel` có `issue-page` và `issue-title-vi` = "[vi] ログイン画面が崩れる"
  And 2 `issue-row` vẫn có trong DOM
  And `nav-inbox` có `aria-current="page"`

Scenario: AC-2 Bấm title dòng Backlog mở panel
  Given `/backlog?state=all` có I_A đã tải nội dung
  When bấm `backlog-row-title` của I_A
  Then URL là `/issues/I_A`, `issue-panel` hiện và chứa `issue-title-ja` "ログイン画面が崩れる"
  And `backlog-row` vẫn có trong DOM, `nav-backlog` có `aria-current="page"`

Scenario: AC-3 Bấm link title dòng Hàng đợi mở panel
  Given `/queue` có job đang dịch của I_A
  When bấm link title trong `queue-row` của I_A
  Then URL là `/issues/I_A`, `issue-panel` hiện, `queue-page` vẫn trong DOM, `nav-queue` có `aria-current="page"`

Scenario: AC-4 Link dòng vẫn trỏ tới trang issue (mở tab mới)
  Given Inbox, Backlog, Hàng đợi đều có I_A
  Then link của dòng I_A ở cả ba nơi có `href="/issues/I_A"`
  When mở `href` đó trong một tab mới
  Then tab mới hiện trang đầy đủ của I_A

Scenario: AC-5 Esc đóng panel, giữ nguyên bộ lọc, ô tìm và focus về dòng
  Given Inbox `/?state=all&project=1&q=課題` có I_A (title chứa "課題"), I_D
  And đã bấm dòng I_A (panel mở)
  When nhấn Esc
  Then `issue-panel` biến mất, URL đúng bằng `/?state=all&project=1&q=課題`
  And nút lọc "Tất cả" vẫn `aria-pressed="true"`, bộ chọn project vẫn là project 1, ô "Tìm issue" vẫn là "課題"
  And link của dòng I_A đang có focus

Scenario: AC-6 Nút đóng
  Given `/backlog?project=2&state=closed` có issue I_Y đã tải nội dung, panel I_Y đang mở
  When bấm `issue-panel-close` (tên truy cập "Đóng")
  Then panel đóng, URL đúng bằng `/backlog?project=2&state=closed`, link title dòng I_Y có focus

Scenario: AC-7 Bấm ra ngoài panel thì đóng, không mở dòng bị bấm
  Given cửa sổ 1280×800, Inbox có I_A, I_D, panel I_A đang mở
  When bấm vào vùng danh sách còn thấy bên trái panel, ngay trên dòng I_D
  Then panel đóng, URL là `/`, không mở I_D

Scenario: AC-8 Back đóng panel; đóng panel không thêm lịch sử
  Given đã vào `/status`, rồi vào `/?state=all`, rồi bấm dòng I_A
  When bấm Back của trình duyệt
  Then panel đóng, URL là `/?state=all`, "Tất cả" vẫn được chọn
  When bấm Back lần nữa
  Then URL là `/status`
  Given lại vào `/status`, rồi `/?state=all`, bấm dòng I_A, rồi nhấn Esc
  When bấm Back
  Then URL là `/status` (không mở lại panel)

Scenario: AC-9 Giữ vị trí cuộn của danh sách
  Given Inbox có 40 issue, đã cuộn xuống để dòng thứ 30 nằm trong khung nhìn
  When bấm dòng thứ 30 rồi nhấn Esc
  Then vị trí cuộn của trang bằng lúc trước khi mở (lệch ≤ 1px)
  When bấm lại dòng thứ 30 rồi bấm Back
  Then vị trí cuộn vẫn bằng lúc trước khi mở

Scenario: AC-10 F5 khi panel đang mở thì ra trang đầy đủ
  Given panel I_A đang mở từ Inbox
  When tải lại trang
  Then URL là `/issues/I_A` và hiện trang đầy đủ của I_A

Scenario: AC-11 Mở thẳng URL và mục chuông vẫn ra trang đầy đủ; Esc, j, k trên trang đầy đủ không làm gì
  Given I_A chưa đọc
  When vào thẳng `/issues/I_A`
  Then hiện trang đầy đủ
  When nhấn Esc, j, k
  Then URL vẫn là `/issues/I_A`
  Given đang ở Inbox
  When mở chuông và bấm mục I_A
  Then URL là `/issues/I_A` và hiện trang đầy đủ

Scenario: AC-12 Mở panel là đã đọc; đánh dấu chưa đọc trong panel hiện lại trên dòng
  Given I_A và I_D chưa đọc, chuông "2"
  When bấm dòng I_A
  Then chuông thành "1", dòng I_A (sau panel) không còn `issue-row-unread`
  When bấm `issue-mark-unread` trong panel rồi nhấn Esc
  Then dòng I_A có lại `issue-row-unread`, chuông "2"

Scenario: AC-13 Chế độ hiển thị trong panel dùng chung lựa chọn với trang đầy đủ
  Given chế độ đang là "Song song"
  When mở panel I_A và bấm "Chỉ tiếng Việt"
  Then `issue-page` trong panel có `data-view-mode="vi"`
  When đóng panel và vào thẳng `/issues/I_A`
  Then trang đầy đủ ở chế độ "Chỉ tiếng Việt"

Scenario: AC-14 Dịch ngay trong panel, danh sách phía sau tự cập nhật
  Given issue I_G có title chưa dịch (nội dung cũ lưu im lặng), hiện trên Inbox với title tiếng Nhật
  When mở panel I_G, bấm `translate-now`
  Then `translate-now-done` hiện trong panel
  When harness chạy dịch
  Then `issue-title-vi` trong panel là "[vi] <title I_G>"
  And sau khi đóng panel, dòng I_G hiện title tiếng Việt
  And không có toast nào

Scenario: AC-15 Trạng thái tải và lỗi nằm trong panel
  Given `GET /api/issues/I_A` bị treo
  When bấm dòng I_A
  Then `issue-loading` hiện trong `issue-panel`, Esc vẫn đóng panel
  Given `GET /api/issues/I_A` bị lỗi mạng
  When bấm dòng I_A
  Then `issue-load-error` hiện trong `issue-panel` với nút "Thử lại"
  When gỡ lỗi và bấm "Thử lại"
  Then `issue-title-vi` hiện trong panel

Scenario: AC-16 "Tải nội dung" trên Backlog mở panel
  Given Backlog có I_E chỉ có mốc
  When bấm `backlog-load` của I_E
  Then URL là `/issues/I_E`, `issue-panel` hiện, `h1[data-testid="issue-title-ja"]` = "古い課題E"
  When nhấn Esc
  Then URL là `/backlog`, dòng I_E có `data-loaded="true"`, link title dòng I_E có focus

Scenario: AC-17 "Mở issue bằng URL" trên Inbox mở panel
  Given Inbox có I_A
  When dán URL của I_A vào ô "Mở issue bằng URL" và gửi
  Then URL là `/issues/I_A`, `issue-panel` hiện với `issue-title-vi`
  When nhấn Esc
  Then URL là `/`, danh sách Inbox hiện

Scenario: AC-18 j/k chuyển issue trên Inbox, dừng ở hai đầu
  Given Inbox hiện I_A, I_D, I_F theo thứ tự đó, panel I_D đang mở
  When nhấn j
  Then URL là `/issues/I_F`, panel hiện I_F
  When nhấn j
  Then vẫn I_F
  When nhấn k hai lần
  Then URL là `/issues/I_A`
  When nhấn k
  Then vẫn I_A
  When nhấn Esc
  Then link dòng I_A có focus

Scenario: AC-19 j/k không thêm lịch sử và đánh dấu đã đọc từng issue đã xem
  Given vào `/status`, rồi `/`, I_D và I_F chưa đọc, bấm dòng I_D
  When nhấn j
  Then chuông không còn tính I_D và I_F
  When bấm Back
  Then panel đóng, URL là `/`
  When bấm Back
  Then URL là `/status`

Scenario: AC-20 j/k trên Backlog bỏ qua dòng chưa tải nội dung; trên Hàng đợi theo thứ tự hiển thị
  Given Backlog hiện I_A (đã tải), I_E (chỉ có mốc), I_D (đã tải) theo thứ tự đó, panel I_A đang mở
  When nhấn j
  Then URL là `/issues/I_D`
  Given Hàng đợi có I_A đang dịch, I_D đang chờ, I_G lỗi, panel I_A đang mở
  When nhấn j hai lần
  Then URL lần lượt là `/issues/I_D`, `/issues/I_G`

Scenario: AC-21 j/k không làm gì khi issue đang xem không còn trong danh sách hoặc có phím bổ trợ
  Given Inbox lọc Mở có I_A, I_D, panel I_A đang mở
  When nhấn Control+j
  Then URL vẫn là `/issues/I_A`
  When I_A bị đóng trên GitHub và harness chạy poll (dòng I_A rời danh sách Mở)
  And nhấn j
  Then URL vẫn là `/issues/I_A`, panel vẫn mở
  When nhấn Esc
  Then focus không nằm trên `body` (nằm trên vùng danh sách)

Scenario: AC-22 Bàn phím và focus trong panel
  Given panel I_A đang mở từ Inbox
  Then phần tử đang có focus nằm trong `issue-panel`
  When nhấn Tab 20 lần, rồi Shift+Tab 20 lần
  Then sau mỗi lần nhấn, focus vẫn nằm trong `issue-panel`, không bao giờ trên `app-sidebar` hay `issue-row`

Scenario: AC-23 Bố cục panel và hai chế độ hiển thị
  Given cửa sổ 1280×800, panel I_A đang mở từ Inbox
  Then mép trái của `issue-panel` lớn hơn mép phải của `app-sidebar` (một phần danh sách còn thấy bên trái)
  And `issue-panel` không cuộn ngang (scrollWidth ≤ clientWidth)
  When chế độ "Song song"
  Then trong khối body, `content-vi` và `content-ja` nằm cùng một hàng (cùng toạ độ y)
  When chế độ "Chỉ tiếng Việt" (khối chưa mở bản gốc)
  Then `content-vi` của khối body rộng bằng khối (lệch ≤ 1px) nếu khối hẹp hơn 120ch, không bao giờ quá 120ch và không tràn khối
  Given cửa sổ 720×900
  Then `issue-panel` rộng bằng cửa sổ, ở chế độ "Song song" `content-ja` nằm dưới `content-vi`

Scenario: AC-24 Mở trang đầy đủ từ panel
  Given panel I_A đang mở từ `/?state=all`
  When bấm `issue-panel-full-page`
  Then URL là `/issues/I_A`, hiện trang đầy đủ
  When bấm Back
  Then URL là `/?state=all`, không có panel
```

AC-24, đổi ở 192: Back về đúng danh sách với panel I_A đang mở (URL `/issues/I_A`); "Mở trang đầy đủ" thêm một mục lịch sử thay vì `replace`.

| AC | Khoá bằng | File |
|---|---|---|
| AC-1..AC-24 | e2e | e2e/specs/027-issue-side-panel.spec.ts |
| AC-18..AC-21 (quy tắc chọn issue kế tiếp/trước, dedupe Hàng đợi, bỏ dòng Backlog không link) | unit | `apps/app/web/src/tools/translator/features/issue-reader/issue-sequence.test.ts` (tên file đề xuất) |
| AC-21 (lọc phím: bổ trợ, IME, ô nhập, phím lặp) | unit | `…/issue-reader/panel-keys.test.ts` (đề xuất) |
| AC-4, AC-10 (tham số điều hướng có `mask` + `unmaskOnReload`, mã hoá id như `encodeURIComponent`) | unit | `apps/app/web/src/app/router.test.ts` (thêm ca) |

Chặn hồi quy: mọi e2e đã khoá phải xanh không sửa (mục "Spec đã khoá bị ảnh hưởng"), đặc biệt 008 (trang đầy đủ, AC-19, AC-31, AC-32), 024, 026, 006b, 010, 011, 022, 023.

## Spec đã khoá bị ảnh hưởng
Rà `toHaveURL(.*issues` (12 chỗ, 8 file) và mọi chỗ điều hướng từ danh sách. Với thiết kế trên: **không phải sửa spec nào**.

| File / test | Hành động sau khi mở | Kết luận |
|---|---|---|
| 008 AC-19 (`:437`) | bấm dòng Inbox → URL → `getByTestId("issue-title-vi")` | Xanh (testid duy nhất, panel giữ testid) |
| 023 AC-11 (`:142`) | "Tải nội dung" → URL → `h1[data-testid='issue-title-ja']`, `content`, `translate-now`, `issue-title-vi`; sau đó `page.goto` | Xanh **nếu title trong panel vẫn là `h1`** |
| 023 AC-13 (`:191`) | bấm title Backlog → URL → `issue-title-ja` | Xanh |
| 006b-translation-queue AC-B1 (`:128`) | bấm link title Hàng đợi → URL, hết test | Xanh |
| 006b-read-state AC-A10 (`:275`) | bấm chữ title trong dòng Inbox → URL, hết test | Xanh |
| 006b-read-state AC-A14 (`:345`) | bấm mục chuông → URL, `bell-panel` ẩn | Xanh **nếu chuông vẫn mở trang đầy đủ** (Câu 2) |
| 010 AC-13 (`:283`) | bấm link dòng → URL; sau đó `page.goto` | Xanh |
| 011 AC-15, AC-20, AC-21 (`:346`, `:455`, `:463`) | gửi ô URL → URL → `h1[data-testid='issue-title-ja']`, `content`, `issue-closed`, `translate-now` | Xanh **nếu `h1` giữ trong panel** (Câu 3: ô URL mở panel) |
| 011 AC-16 (`:377`) | vòng lặp `page.goto("/")` rồi gửi URL | Xanh |
| 022 (`:133`) | `page.goto("/issues/I_A")` | Xanh (trang đầy đủ) |
| 008 AC-25/26/31/32, 023 AC-16, 024, 026, 009 | mở bằng `page.goto` | Xanh (trang đầy đủ không đổi DOM) |

Không spec đã khoá nào dùng `page.goBack`, Esc khi đang ở trang issue, hay `getByRole`/`getByText` toàn trang ngay sau khi mở issue từ danh sách. Nếu Câu 2 hoặc Câu 3 được chọn ngược khuyến nghị: chuông → panel vẫn giữ 006b AC-A14 xanh (URL + `bell-panel` ẩn); ô URL / "Tải nội dung" → trang đầy đủ thì càng không đụng spec.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): **Panel issue** (`IssuePanel`, tham số ẩn `issue` trên route danh sách). Cập nhật dòng **Trang issue** (trang đầy đủ vs panel).
- Aggregate / invariant / event thay đổi: không. "Mở trang issue là đã đọc" (006b) áp cho cả panel, dùng lại `useAutoMarkRead`, không đổi API.
- Port mới hoặc đổi: không. Không migration, không route `/api/*` mới, không thay đổi harness.
- ADR: **ADR-0025 (Proposed)** — mở issue dạng panel bằng route masking của TanStack Router (`docs/architecture/adr/0025-issue-panel-route-masking.md`). Sau khi implement: cập nhật `apps/app/web/CLAUDE.md` mục Router (link mở issue từ danh sách dùng helper có `mask`, không tự viết `Link to="/issues/$id"` trong danh sách).

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-03): https://claude.ai/artifact/TWcWrDkfhYqs7EMjnXH9b8 — artboard `Main` (Inbox + panel, Song song, 1280), `Backlog-vi`, `Queue-dark`, `Inbox-720`, `State-loading|error|notfound|notloaded`.

**Bố cục**
- Panel neo phải, cao bằng cửa sổ, nền `--bg`, viền trái 1px `--border`, không bóng. Bề rộng `min(var(--panel-max), calc(100% - var(--sidebar-width) - var(--panel-peek)))`; cửa sổ < 900px: 100%, bỏ viền trái. 1280 → panel 880px, còn thấy 160px danh sách.
- Lớp phủ `--scrim` phủ sidebar + danh sách; phần sau `inert`; bấm lớp phủ đóng panel, không mở dòng bên dưới.
- Thanh trên panel (cao `--topbar-h`, đáy `--border-subtle`, flex-wrap), trái → phải: `repo#number` (`issue-panel-ref`, thay trail); gợi ý phím (`issue-panel-keys`, ẩn khi < 900px); đẩy phải: nút Đánh dấu đã đọc/chưa đọc, nhóm "Hiển thị"; đường chia 1px; link "Mở trang đầy đủ"; nút "Đóng" (mép phải). Khi tải / lỗi / không tìm thấy / chưa tải: chỉ còn ref (hoặc "Issue"), "Mở trang đầy đủ", "Đóng".
- Thân panel cuộn dọc riêng, không cuộn ngang; ruột `IssueReader` padding `--space-6 --space-6 --space-8` (720: `--space-4`), giữ nguyên CSS 008/026.
- Bố cục một cột: giữ `@media (max-width: 899px)` cho cả hai vỏ, thêm `@container (max-width: 559px)` trên ruột (`container-type: inline-size`) cho panel hẹp (một ngưỡng container không giữ được hành vi trang đầy đủ ở 720 và 900).
- Trượt `translateX(100%)` → 0, 180ms ease-out, lớp phủ hiện dần; chỉ khi `prefers-reduced-motion: no-preference`.
- Focus: mở → gốc hộp thoại (`tabindex="-1"`); bẫy Tab; đóng → link dòng.
- Dòng đang mở trong panel: `data-panel-current="true"`, nền `--ai-soft`, đổi theo j/k (thêm ngoài AC, orchestrator giữ).

**Copy mới**
| Chỗ | Copy |
|---|---|
| Nút đóng (tên + tooltip) | `Đóng` |
| Link mở trang đầy đủ (tên + tooltip) | `Mở trang đầy đủ` |
| Gợi ý phím | `j/k: issue sau / trước · Esc: đóng` (`<kbd>` cho j, k, Esc) |
| Ref khi chưa có dữ liệu; `aria-label` hộp thoại khi chưa có h1 | `Issue` |
| Nút trong `issue-not-found` ở panel (thay "Về Inbox") | `Quay lại danh sách` |
Copy khác giữ nguyên trang issue.

**data-testid / thuộc tính**
- `issue-panel`: `role="dialog"`, `aria-modal="true"`, `tabindex="-1"`, `aria-describedby="issue-panel-keys"`, `aria-labelledby="issue-panel-title"` (h1 hiện có mang `id="issue-panel-title"`) hoặc `aria-label="Issue"` khi chưa có h1.
- `issue-panel-close` (`<button>`, IconButton), `issue-panel-full-page` (`<a href="/issues/<id>">`, mở bằng `replace`; cần primitive `IconLink` cùng style), `issue-panel-backdrop` (`aria-hidden`), `issue-panel-ref`, `issue-panel-keys`, `issue-not-found-close`.
- Giữ nguyên trong panel mọi testid trang issue (`issue-page` + `data-view-mode` trên gốc ruột, `issue-title-vi|ja` là `h1`, `issue-github-link`, `issue-mark-read|unread`, `view-mode*`, `translate-now*`, `content*`, `issue-closed`, `issue-loading`, `issue-load-error`, `issue-not-found`, `issue-not-loaded`).

**Token mới** (thêm vào `tokens.json` → `pnpm tokens`; cần đồng bộ ngược Design System artifact): `scrim` (sáng `rgba(22,25,31,0.32)`, tối `rgba(0,0,0,0.6)`), `panel-max` 1120px, `panel-peek` 160px. Thời lượng 180ms viết thẳng (chưa có họ token motion).

## Ngoài phạm vi
- Chuông, toast mở panel (Câu 2).
- Panel không modal / bấm dòng khác khi panel đang mở để đổi issue (Câu 1).
- Kéo đổi bề rộng panel, nhớ bề rộng.
- j/k trên danh sách khi panel đóng (di chuyển con trỏ chọn dòng như GitHub), phím tắt khác (`o`, `Enter`, `?`).
- Nạp thêm dòng ngoài trần 100 của Inbox khi j tới cuối.
- Hộp thoại "Mở bằng URL" (025).

## Câu hỏi mở
Mỗi câu có khuyến nghị; orchestrator có thể chốt theo khuyến nghị.

1. **Panel modal hay không modal?** Khuyến nghị: **modal** (`role="dialog"`, `aria-modal`, bẫy focus, phần sau `inert`, bấm ra ngoài thì đóng — AC-7, AC-22). Không modal giống GitHub hơn (bấm dòng khác khi panel mở) nhưng a11y và focus phức tạp hơn; j/k đã bù nhu cầu chuyển issue.
2. **Mục chuông có mở panel khi đang ở một danh sách không?** Khuyến nghị: **không**, chuông giữ trang đầy đủ ở 027 (chuông ở sidebar, có mặt cả ở `/status`; khi panel modal mở thì chuông không bấm được). Có thể làm sau nếu dùng thật thấy cần.
3. **"Tải nội dung" (Backlog) và "Mở issue bằng URL" (Inbox) có mở panel không?** Khuyến nghị: **có** (người dùng đang ở danh sách, đóng xong về đúng chỗ — AC-16, AC-17). Điều kiện: title trong panel giữ `h1` để 023 AC-11, 011 AC-15/20/21 đã khoá xanh.
4. **Phạm vi j/k.** Khuyến nghị: làm ở cả ba danh sách theo quy tắc ở Phản biện mục 8 (`replace` lịch sử, không vòng, bỏ dòng Backlog không link, dedupe Hàng đợi, không chạy khi có phím bổ trợ / IME / ô nhập). Đường cắt: tách 027b nếu vượt M.
5. **Có nút "Mở trang đầy đủ" trong panel không?** Khuyến nghị: **có**, điều hướng `replace` mục lịch sử của panel → Back từ trang đầy đủ về danh sách (AC-24). Rẻ, và là lối ra khi muốn đọc rộng (trang đầy đủ có `--content-max` 1440px).
6. **Bề rộng panel.** Khuyến nghị: designer chốt trên canvas với ràng buộc AC-23 (cửa sổ 1280px còn thấy danh sách bên trái, Song song vẫn hai cột). Không cần user trả lời trước GATE 2.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(tracking): … (027)`; bước nào cũng giữ `pnpm verify` xanh.)
1. **Tách vỏ/ruột trang issue, không đổi hành vi.** `IssueReader` (ruột, nhận `issueId` + slot thanh trên) và `IssueRoute` (vỏ trang đầy đủ: `PageLayout` + `IssueTrail` như cũ). DOM trang đầy đủ giữ nguyên (`main[data-testid="issue-page"][data-view-mode]`). Kiểm: e2e 008/024/026 xanh, ảnh chụp trang issue trước/sau trùng (cách làm ADR-0017).
2. **Container query cho ruột.** Gốc ruột `container-type: inline-size`; `ContentBlock.module.css`, `IssuePage.module.css` đổi `@media (max-width: 899px)` sang `@container`. Kiểm: 008 AC-32, 026 xanh.
3. **Logic thuần (unit trước).** `issue-sequence.ts`: `nextIssueId(ids, currentId, dir)`; `inboxSequence`, `backlogSequence` (chỉ dòng có link), `queueSequence` (đang dịch → đang chờ → lỗi, dedupe). `panel-keys.ts`: `panelKeyAction(event-like) → "next" | "prev" | null`. Helper tham số điều hướng mở panel (`to` = route danh sách, `search` + `issue`, `mask` `/issues/$id`, `unmaskOnReload: true`) + ca trong `router.test.ts`.
4. **Router.** Thêm `issue` (zod, chuỗi 1–200 ký tự, sai → bỏ) vào `validateSearch` của `/`, `/backlog`, `/queue` (Hàng đợi chưa có `validateSearch`). `searchFromFilters` của Inbox/Backlog không mang `issue`. Guard onboarding bỏ qua khi `cause === "stay"` (Cần kiểm chứng giá trị `cause`; giữ AC của 022/013b xanh). Query key danh sách không gồm `issue`.
5. **`IssuePanel` + nối ba danh sách.** Hộp thoại modal (bẫy focus, phần sau `inert`, lớp phủ bấm thì đóng, Esc), focus vào panel khi mở, trả focus về link dòng của issue đang hiển thị khi đóng (dòng không còn → vùng danh sách). Đóng = lùi lịch sử khi mục trước là danh sách đã mở panel, ngược lại `navigate` bỏ `issue` với `replace`. Khoá cuộn nền mà không đổi `scrollY`. Dòng Inbox, title Backlog, link Hàng đợi, "Tải nội dung", "Mở issue bằng URL" dùng helper bước 3. Nút mở trang đầy đủ (`replace`). Kiểm: AC-1..AC-17, AC-22..AC-24.
6. **j/k.** Trang danh sách truyền dãy id vào panel; phím → `navigate` với `replace: true`. Kiểm: AC-18..AC-21. (Đường cắt 027b.)
7. **Tài liệu.** `apps/app/web/CLAUDE.md` (Router: mở issue từ danh sách qua helper có `mask`; `issue-panel` là hợp đồng testid), cập nhật ADR-0025 mục "Ghi nhận khi triển khai", CLAUDE.md gốc (trạng thái).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-03 | Spec draft, 24 AC; ADR-0025 Proposed (route masking, `unmaskOnReload: true`); không spec đã khoá nào phải sửa nếu giữ `h1` + testid trong panel và chuông mở trang đầy đủ; 6 câu hỏi mở có khuyến nghị |
| GATE 1 | 2026-12-03 | Orchestrator duyệt (user giao quyền duyệt gate). Chốt 6 câu hỏi theo khuyến nghị: (1) panel modal; (2) chuông mở trang đầy đủ; (3) "Tải nội dung" + "Mở issue bằng URL" mở panel; (4) j/k cả ba danh sách — đường cắt 027b nếu vượt cỡ; (5) có nút "Mở trang đầy đủ" (replace); (6) bề rộng panel do designer chốt theo AC-23 |
| 2 Design / GATE 2 | 2026-12-03 | Canvas https://claude.ai/artifact/TWcWrDkfhYqs7EMjnXH9b8 (8 artboard). Orchestrator duyệt; giữ cả 6 chỗ lệch/thêm của designer (tô dòng đang mở, gợi ý phím, "Quay lại danh sách", link mở trang đầy đủ, media + container query, nút 32px); 3 token mới |
| 3 Khoá hành vi (dở) | 2026-12-03 | e2e-writer viết 25 test (23 đỏ đúng lý do: thiếu `issue-panel`; AC-11 xanh chặn hồi quy). Chưa lock. Còn: AC-4 chập chờn (job đang dịch biến mất khỏi `/queue` khi chạy cả file) — điều tra trước khi lock; sửa dữ liệu AC-5 trong spec (title A phải chứa "課題"). User tạm dừng, làm tiếp 11h30 |
| GATE 3 | 2026-12-03 | AC-4 chập chờn: nguyên nhân là `/__test__/reset` thả lần dịch đang treo nhưng không chờ, `finally → pump()` của job cũ nhận job của test sau trước khi kịp hold. Sửa harness: `TranslationWorker.settle()` + reset chờ (unit `routes.test.ts`); AC-4 xanh 6/6 lần lặp. Sửa dữ liệu AC-5. Orchestrator duyệt, `pnpm e2e:lock` |
| 4 Implement | 2026-12-03 | 3 lượt implementer (bước 1–4, 5, 6–7). Orchestrator sửa thêm harness: reset xoá số đếm sau `settle()` (006b AC-B3) |
| 5 Verify | 2026-12-03 | Orchestrator tự chạy `pnpm verify`: 1629 unit, lock OK (15 file), 162 e2e xanh |
| 6 Review | 2026-12-03 | `reviewer` APPROVE, không must-fix; sửa S1–S4 + N1, N3, N5; để lại N2 (kiểu `search: object`), N4 (tên id h1), N6 (commit lock gộp harness, đã push). Verify lại: 1630 unit, 162 e2e, lock OK |
| 7 PR (GATE 4) | 2026-12-03 | Orchestrator duyệt theo quyền user giao; PR chung với 026 |
