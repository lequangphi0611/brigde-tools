# 190 — Rà soát và đánh bóng UI, vòng 1

- Trạng thái: approved (theo quyền uỷ của chiến dịch `ui-polish`; user chưa duyệt từng mục, xem "Chờ user quyết")
- Tool: platform
- Context: không đổi context nào; chỉ `apps/app/web/src`
- Cần UI: có

## User story
Là người dùng Bridge Tools (member đọc issue và log work, admin quản trị), tôi muốn các màn đang có dễ nhìn, dễ hiểu và không làm mất việc đang làm dở, để làm xong việc mà không phải đi hỏi.

## Hành trình
- Vai và lúc nào: member mở qua LAN hằng ngày; người mới lần đầu; admin khi cần cấu hình hoặc có dấu báo lỗi.
- Bắt đầu từ đâu, xong thì thấy gì: như các story gốc; story này không thêm màn, không đổi luồng.
- Lần đầu dùng / thiếu cấu hình: màn trống nói bước tiếp theo (A12, B5, B6, B12).
- Quay lại, làm lại, sửa sai: rời trang khi còn thay đổi thì được hỏi (B2).

Nguồn mục: **D** = rà soát của designer; **T1** đọc issue và todo, **T2** log work, **T3** người mới, **T4** admin và Slack = báo cáo tester (số là số thứ tự trong báo cáo).

## Acceptance criteria

```gherkin
Scenario: AC-1 Hành vi đã khoá giữ nguyên
  Given mọi mục ở "Thay đổi" đã làm
  When chạy pnpm verify
  Then mọi e2e khoá xanh, không sửa file nào trong e2e/specs

Scenario: AC-2 Mỗi mục đạt nghiệm thu
  When mở màn của mục đó ở 1280px, 390px và theme tối
  Then thấy đúng dòng "Nghiệm thu"; trang không cuộn ngang ngoài ý muốn

Scenario: AC-3 Rời trang khi còn thay đổi chưa lưu
  Given Bộ rule hoặc bảng nháp chat có thay đổi chưa lưu
  When bấm một link trong app
  Then hiện hộp hỏi; chọn ở lại thì trang và thay đổi còn nguyên
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e đã có | `e2e/specs` |
| AC-2 | chụp trước/sau, tester thử lại | không khoá thêm |
| AC-3 | unit cho luật chặn; tester thử tay | đặt cạnh hook |

## Thay đổi

Viết tắt: `W/` = apps/app/web/src, `T/` = W/tools, `WL/` = T/worklog-assistant/features. `008:629` = e2e spec 008, dòng 629.

**Chia file:** Phần A chỉ sửa `W/app`, `W/shared`, `W/styles`, `T/translator`, `T/todo`. Phần B chỉ sửa `T/worklog-assistant`, `T/slack-catchup`. B cần gì ở `W/shared` thì chờ A: chỉ có **A7** (B15 dùng). Hai bên làm theo thứ tự ghi dưới; A làm A7 đầu tiên.

**Luật chung:** chỉ token đã có; không đổi testid, role, tên a11y đang có; câu mới dùng đúng nguyên văn trong spec; grep `e2e/specs` lại trước khi đổi chữ. "An toàn" nghĩa là grep không thấy khoá, **chưa chạy test**. E2e đỏ thì bỏ hoặc thu nhỏ mục đó và ghi vào Workflow log, không sửa test.

### Phần A — shell, shared/ui, translator, quản trị, tài khoản

**A1. Thanh điều hướng hẹp chiếm 3–5 hàng** (D-1)
- Sửa: `W/app/shell/Sidebar.module.css` ở ≤899px: `.nav { order: 5; flex: 1 0 100%; min-width: 0; overflow-x: auto }`, `.list, .sub { flex-wrap: nowrap }`, `.item { white-space: nowrap; flex: none }`; chuông `order: 3`, người dùng `order: 4`; đầu trang `min-width: 0; flex: 0 1 auto`. `Sidebar.tsx`: đổi route thì cuộn ngang vùng nav (chỉ `scrollLeft`, không cuộn trang) để thấy mục `aria-current`. Chuông nằm ngoài vùng cuộn để panel không bị cắt.
- Nghiệm thu: ở 390px, thanh trên cao tối đa hai hàng cộng khối "Project đang xem"; mục đang mở luôn thấy; panel chuông mở đủ.
- Khoá: chạy lại 008:629, 049:58, 058:183, 084:128, 112:645.

**A2. Tiêu đề issue cắt cụt không có dấu "…"** (D-3, T1-7)
- Sửa: `.title` (IssueRow, inbox) và `.line` (BacklogRow) đang là flex nên `text-overflow` không chạy: đổi `display: block`, khoảng cách bằng `> * + * { margin-left: var(--space-2) }`.
- Nghiệm thu: tiêu đề dài kết thúc bằng "…" ở inbox và backlog, cả khi panel issue mở. Khoá: an toàn.

**A3. Đầu trang Backlog dính nhau** (D-4, T1-6)
- Sửa: `T/translator/features/backlog/BacklogPage.tsx`, khối `aria-busy` không có lớp: thêm `.body { display: flex; flex-direction: column; gap: var(--space-4) }`; hàng tìm và trạng thái `align-items: flex-end`.
- Nghiệm thu: tên project, ô tìm, bộ lọc, câu mô tả và danh sách tách nhau 16px. Khoá: an toàn.

**A4. Mở issue từ Backlog: bộ lọc đẩy danh sách ra khỏi màn** (T1-9, D-6)
- Vấn đề: cột trái còn khoảng 290px, chip xếp thành 8–9 hàng, không thấy dòng đang đọc.
- Sửa: khi `html[data-issue-panel="side"]`, mỗi nhóm chip Status/Label nằm một hàng cuộn ngang (`flex-wrap: nowrap; overflow-x: auto`, chip `flex: none`). Dòng danh sách luôn hai hàng chữ và giữ giờ. Không ẩn điều khiển nào, không tự cuộn trang (027 AC-9 và 112:540 khoá `scrollY`).
- Nghiệm thu: ở 1280×800, mở một issue thì thấy ít nhất ba dòng danh sách mà không cuộn; Tab tới chip bị khuất vẫn cuộn vào khung.
- Khoá: chạy lại 027, 112, 010. Lệch chi tiết "ẩn giờ" ở spec 112 (e2e không khoá).

**A5. Backlog không tìm thấy mà không nói bộ lọc đang giấu** (T1-2)
- Sửa: `NoResults` trong `BacklogPage.tsx`: khi `shownFiltered`, thêm dòng "Đang lọc thêm theo Status, Label hoặc người nhận, nên có thể còn issue khớp bị ẩn." và nút secondary "Bỏ các bộ lọc thêm" (gọi `onFilterChange` với bộ lọc rỗng, giữ chữ đang tìm). Testid mới: `backlog-no-results-filtered`, `backlog-no-results-clear`.
- Nghiệm thu: lọc Status "Doing" rồi tìm "104" thì thấy dòng trên; bấm nút thì issue 104 hiện, chữ tìm còn nguyên. Khoá: chạy lại 010:332.

**A6. Hàng issue: cột lệch, nhãn biến mất khi rê chuột** (D-5, D-25, T1-8, T1-14)
- Sửa: `BacklogRow.module.css` cột `minmax(0, 1fr) fit-content(48%) auto`; `.action:empty { display: none }`; màn hẹp bọc mã, dấu "·" và giờ trong một span `nowrap`. Nền rê chuột của hàng (inbox, backlog) từ `--surface-2` sang `--surface-1` để không trùng nền nhãn trung tính. Kẻ hàng vẽ bằng `::after`, không dính bo góc.
- Nghiệm thu: nhãn trong hàng còn thấy nền khi rê chuột, cả theme tối; không dòng nào bắt đầu bằng "·". Khoá: an toàn; chạy lại 010, 023.

**A7. Nút: rê chuột không đổi, nút chữ thụt lệch** (D-11, D-12, T4-11) — *làm đầu tiên, B15 chờ*
- Sửa: `W/shared/ui/Button.tsx` thêm prop `flush?: "start" | "end"` (margin âm bằng đúng padding ngang, chỉ có nghĩa với `ghost`). Rê chuột: primary `color-mix(in srgb, var(--ai) 88%, var(--ink))`, secondary `border-color: var(--ink-muted)`; không áp cho nút đang khoá.
- Nghiệm thu: rê chuột thấy đổi ở cả hai theme; chữ trên nút primary ≥ 4.5:1. Khoá: an toàn.

**A8. Tình trạng: dấu đỏ "1" cạnh "0 job lỗi", không có lối đi tiếp** (T4-4, D-22)
- Sửa: `T/translator/features/status/EngineLast.tsx`: khi lần gọi cuối là lỗi, thêm link "Mở Hàng đợi" (`/queue`, testid `status-engine-queue-link`) cuối khối. Khối đang có vấn đề đứng trước khối tốt nếu chỉ cần đổi `order` CSS mà không đảo thứ tự Tab; không được thì bỏ ý này. `QueueRow`: gợi ý, lỗi, xác nhận trải `grid-column: 2 / -1` khi có số thứ tự; nút xoá về cột cuối.
- Nghiệm thu: từ khối "Lần gọi model cuối: Lỗi" tới Hàng đợi một lần bấm; câu gợi ý không bị ép trong cột hẹp.
- Khoá: chạy lại 009:85, 009:253, 009:358, 121:183 (chữ gợi ý giữ nguyên).

**A9. Hộp "Cấp thêm quyền" giấu nút dưới mép** (T4-7)
- Sửa: `W/app/admin/members/BulkGrantDialog.tsx` + `MemberPanels.module.css`: lớp riêng cho hàng nút của hộp này: `position: sticky; bottom: calc(-1 * var(--space-6)); margin-bottom: calc(-1 * var(--space-6)); padding: var(--space-2) 0 var(--space-6); background: var(--bg)` (mẫu `.dialogActions` ở memo-run). Không đổi `Dialog` chung.
- Nghiệm thu: ở 1280×600, chọn Issue Translator thì "Cấp thêm" và "Huỷ" vẫn thấy. Khoá: chạy lại 131.

**A10. Link mời: cảnh báo localhost quá nhẹ, tạo xong vẫn nhắc chọn tool** (T4-5, T4-12)
- Sửa: `W/app/admin/invites/InvitesPage.tsx`: `invite-lan-hint` dùng `variant="warning"`, giữ câu. `CreateInviteForm.tsx`: khối "Đã tạo link mời" thêm khi LAN chưa bật (điều kiện như `invite-lan-hint`): "Link này chỉ mở được trên máy cài app. Bật truy cập LAN trước khi gửi cho người khác." (testid `invite-created-lan-note`). Đang hiện khối đó thì ẩn `createDisabled` và bỏ `aria-describedby` tương ứng.
- Nghiệm thu: vừa tạo link khi chưa bật LAN thì thấy cảnh báo ngay cạnh link; không còn "Chọn ít nhất một tool…" bên cạnh. Khoá: 032:258-266 (`invite-lan-hint` duy nhất, 0 khi LAN bật).

**A11. Quên mật khẩu: một dòng lệnh khó hiểu với member** (D-21, T1-20, T3-7)
- Sửa: `W/app/identity/identity-copy.ts` và trang đăng nhập: hai dòng, rộng tối đa 400px: "Quên mật khẩu? Nhờ admin cấp mật khẩu tạm." và (nhạt) "Admin chạy trên máy cài app: `bridge-tools.cmd user reset-password <username>`". Cả hai trong `login-forgot`.
- Nghiệm thu: dòng đầu đứng riêng, đủ nghĩa cho member. Khoá: 060:148 và unit identity-copy cần chuỗi `user reset-password` trong `FORGOT_PASSWORD_COPY`.

**A12. Key AI và Cài đặt AI dùng từ không ai giải thích** (T3-1, T4-1)
- Sửa: trang Key AI (`W/app/identity/AccountAiKeyBlock.tsx`): thêm dưới hai câu giới thiệu: "LiteLLM là cổng gọi AI của công ty. Chưa có key? Hỏi admin để được cấp, rồi dán vào ô Key bên dưới." (testid `account-ai-key-help`). `tokenHints.not_set`: đổi "virtual key LiteLLM" thành "key LiteLLM", phần còn lại giữ. `W/app/admin/ai-settings/ai-settings-copy.ts` intro: "Cách app gọi AI. Dịch issue chạy bằng Claude CLI hoặc qua LiteLLM, chọn ở khối “Cách gọi model khi dịch”. Địa chỉ và key LiteLLM còn dùng cho các tool AI khác."
- Nghiệm thu: người chưa biết LiteLLM đọc màn đầu trang Key AI là biết xin key ở ai.
- Khoá: chỉ thêm quanh hai câu 073:37-38 và khối 114:95; không đổi chúng.

**A13. Bảng Project chật và nhiều chữ giải thích** (D-23)
- Sửa: `ProjectListBlock`: cột thao tác 208px, cột người thêm 144px; đoạn giải thích "Hạn chế" vào `<details>` đóng sẵn **chỉ khi** 119, 120a không đòi nó hiện sẵn; không thì chỉ sửa cột.
- Nghiệm thu: ở 1280px nút trong một hàng không xuống dòng. Khoá: chạy lại 119, 120a.

**A14. Khối nhãn–giá trị lệch hàng** (D-9, T3-13, T4-10)
- Sửa: `.facts { align-items: baseline }` ở AccountPage, AccountGitHubLogin, AiKeyForm; `Facts.module.css` (Tình trạng) `.label { min-width: 144px }`.
- Nghiệm thu: bốn giá trị của "Poll board" thẳng một cột; nhãn và giá trị cùng đường chân chữ. Khoá: an toàn. Phần của B: B14.

**A15. Mép trang, bậc tiêu đề, ô chọn không đều** (D-10, D-15, D-16)
- Sửa: `PageLayout.module.css` topbar padding ngang `--space-8` cho thẳng nội dung; topbar của IssuePanel `--space-6`. `W/styles/base.css`: `accent-color: var(--ai)` cho checkbox và radio; ô chọn 16×16 ở GrantPicker và radio cách gọi AI; `legend { padding: 0 }`. `Sidebar.tsx` gốc là `<header>`; tiêu đề trang Tình trạng h3→h2, h4→h3.
- Nghiệm thu: tiêu đề topbar thẳng mép trái nội dung; "Tool" thẳng ô chọn dưới nó. Khoá: grep `level:` và `banner` trước khi đổi thẻ; chạy lại 009, 112.

**A16. Trạng thái thành viên và link mời khác dáng nhãn chung** (D-14)
- Sửa: `MemberRow.tsx`, `InviteRow.tsx` dùng `StatusBadge`; giữ testid `member-status` và chữ.
- Nghiệm thu: nhãn cùng bo góc với nhãn ở Tình trạng. Khoá: chạy lại 083, 032.

**A17. Chuông: giờ rớt dòng, bắt đầu bằng "·"** (T1-13)
- Sửa: `Bell.module.css` + mục chuông: bọc mã issue, "·" và giờ thành cụm `white-space: nowrap`.
- Nghiệm thu: không dòng nào trong panel bắt đầu bằng "·" ở 1280px và 390px. Khoá: chạy lại 006b; textContent giữ nguyên.

**A18. Dòng chỉ có tiêu đề Nhật không nói vì sao** (T1-4)
- Sửa: Backlog, dòng chưa có tiêu đề Việt: thêm chữ nhạt "Chưa dịch" (testid `backlog-row-untranslated`), trừ dòng đã có nhãn "Chỉ có mốc".
- Nghiệm thu: dòng chỉ có tiếng Nhật có chữ đó, dòng đã dịch không có. Khoá: kiểm 023, 134, 135; test nào so cả chữ của dòng thì bỏ mục này.

### Phần B — Worklog Assistant, Slack Catchup

**B1. Dòng bị chặn "Thiếu tham chiếu đúng mẫu" dù ô Tham chiếu đã đúng** (T2-1 kẹt, T2-2)
- Vấn đề: app kiểm tham chiếu trong Description, vì ô Tham chiếu không gửi lên Jira (spec 096); màn hình không nói điều đó.
- Sửa, hộp log (`WL/chat/LogBatchDialog.tsx`): dưới nhãn chặn của dòng có mã `reference_missing`, thêm "Jira chỉ nhận Description. Ghi tham chiếu đúng mẫu vào Description của dòng này, lưu nháp rồi log lại." (testid `worklog-log-block-help`; nhãn giữ nguyên).
- Sửa, bảng nháp (`WL/chat/DraftForm.tsx`): khi ô Tham chiếu có chữ và Description không chứa đúng chữ đó, hiện chữ nhạt dưới dòng "Tham chiếu này chưa có trong Description. Jira chỉ nhận Description." (testid `worklog-board-entry-ref-note`, gắn thêm vào `aria-describedby` của Description). Chỉ báo, không khoá Lưu/Log, không nói "sẽ bị chặn" (có ticket được miễn).
- Nghiệm thu: ô Tham chiếu `acme/web#101`, Description không có: thấy câu nhắc ở bảng nháp trước khi mở hộp; chép vào Description thì câu biến mất.
- Khoá: 096:153 và 096:595 khoá nhãn; `expectLine` (096:402) đếm nhãn, nên câu mới không dùng testid `worklog-log-block`.

**B2. Rời trang mất thay đổi chưa lưu** (T2-3)
- Sửa: một hook trong `T/worklog-assistant/shared`, dùng `useBlocker` của router (`withResolver`, `enableBeforeUnload` theo cờ dirty). Dùng ở `WL/rules` (cờ `dirty`) và `WL/chat/WorklogChatPage.tsx` (cờ `board.dirty`). Chặn khi đổi pathname; từ spec 191 B3, Back/Forward chỉ đổi phần `?…` cũng chặn. **Không** chặn khi đích là `/login` hoặc `/setup` (phiên hết hạn, đăng xuất).
- Hộp (`Dialog`): tiêu đề "Rời trang khi chưa lưu?"; thân "Thay đổi trên trang này chưa được lưu và sẽ mất. Không lấy lại được."; nút "Ở lại" (primary, nhận focus, Esc cũng là nút này) và "Rời trang, bỏ thay đổi" (secondary). Testid `worklog-leave-dialog`, `-stay`, `-confirm`.
- Nghiệm thu: sửa một ô rồi bấm "Worklog theo ngày": hộp hiện; Ở lại thì chữ còn; lưu xong rời trang không bị hỏi; tải lại khi dirty thì trình duyệt hỏi.
- Khoá: chạy lại 093–100, 144 (có `page.goto`, `reload` khi dirty). Hộp 094:162 giữ nguyên, không hiện hai hộp cùng lúc.

**B3. Nháp trong ngày mất cột Giờ ở màn hẹp** (D-7)
- Sửa: `WL/day/DayDrafts.tsx` + CSS: ≤599px mỗi dòng thành thẻ (mẫu ProjectListBlock); ticket `flex-wrap: wrap`, tiêu đề ticket `flex-basis: 100%`.
- Nghiệm thu: ở 390px thấy ticket, nội dung và giờ mà không cuộn ngang. Khoá: chạy lại 113:424, 130.

**B4. Trang tràn ngang ở màn hẹp** (D-2)
- Sửa: thêm `position: relative` cho vùng cuộn của lịch, bảng ngày, bảng chat (ChatPanel, DraftBoard, LogBatchDialog), JiraSettings, EditExamplesBlock: chữ ẩn cho trình đọc đang neo ra ngoài vùng cuộn.
- Nghiệm thu: ở 390px `document.documentElement.scrollWidth` bằng `clientWidth` ở lịch và Cài đặt Jira. Khoá: an toàn.

**B5. Trang ngày: không thấy chỗ log, nút chính sai** (D-8, T3-2, T2-7)
- Sửa: `WL/day/DayBar.tsx`: link "Soạn bằng chat" mang dáng nút primary (vẫn là `<a>`, chữ giữ). Ngày trống: dòng riêng dưới câu "Chưa có worklog…": "Bấm Soạn bằng chat để kể việc cho AI hoặc tự nhập từng dòng." (testid `worklog-day-empty-hint`; không hiện ở ngày tương lai hay khi đã có nháp). `DraftForm.tsx`: nháp đã lưu và log được thì "Log ngày này lên Jira" primary, "Lưu nháp" secondary; còn thay đổi chưa lưu thì ngược lại.
- Nghiệm thu: mỗi lúc chỉ một nút primary trên bảng nháp; người mới mở ngày trống biết bấm gì.
- Khoá: tên link 095:125, 095:525; câu trống giữ nguyên.

**B6. Chưa có key AI: tưởng là không log được** (T3-3)
- Sửa: dưới Notice `worklog-chat-ai-notice` khi lý do là `key_not_set`, thêm đoạn riêng: "Không cần key vẫn log được: bấm Thêm dòng ở bảng nháp để tự nhập." (testid `worklog-chat-manual-hint`).
- Nghiệm thu: thấy câu ngay dưới khối vàng, cả khi bảng nháp nằm dưới (màn hẹp). Khoá: câu trong Notice (095:163, 114) giữ nguyên.

**B7. Hộp log: phải cuộn mới thấy "không hoàn tác"** (T2-10)
- Sửa: `LogBatchDialog.tsx`: chuyển câu `worklog-log-irreversible` từ thân cuộn xuống `.foot`, ngay trên nút xác nhận; vẫn duy nhất. Trong "Các dòng nháp", dòng bị chặn thụt thẳng cột với nhãn "Bị chặn:".
- Nghiệm thu: ở 1280×600, vừa mở hộp là thấy câu đó cạnh nút. Khoá: chạy lại 096:507, 097, 098.

**B8. Bảng nháp: lỗi ô Giờ ép 6 dòng, tiêu đề cột bị "Dòng 1" chen, ô trống không ví dụ** (T2-9, T3-5, T3-13)
- Sửa: `DraftForm` + CSS: câu lỗi trải hết hàng lưới (`grid-column: 1 / -1`, giữ `aria-describedby`); hàng tiêu đề cột nằm sát trên hàng ô nhập đầu tiên hoặc bỏ hẳn nếu mỗi ô đã có nhãn riêng thấy được. `placeholder`: Ticket "vd. ABC-123", Tham chiếu "vd. #12", Giờ "vd. 1h30".
- Nghiệm thu: nhập giờ sai, câu lỗi tối đa hai dòng ở 1280px; tên a11y của ô không đổi. Khoá: chạy lại 095.

**B9. Bảng trong chat cắt cụt, phải cuộn ngang** (D-19, T2-8)
- Sửa: ChatPanel: cột ticket 84px, tham chiếu 112px mono 12px, trạng thái 64px; phần còn lại cho nội dung.
- Nghiệm thu: ở 1280px bảng một dòng nháp không có thanh cuộn ngang. Khoá: chạy lại 095, 144.

**B10. Lịch: "Đánh dấu nghỉ" lấn át số giờ** (D-18, T2-11)
- Sửa: `.offBtn` nền trong suốt, viền `--border`, chữ đậm 500; viền `--border-strong` khi rê chuột hoặc ô thiếu giờ. Chữ vẫn ≥ 4.5:1, vẫn luôn hiện.
- Nghiệm thu: nhìn lướt thấy số giờ trước nút. Khoá: chữ nút 091:354.

**B11. Vụn đường dẫn không quay lại được** (D-17)
- Sửa: "Worklog của tôi / Soạn log bằng chat", "Worklog của tôi / Lịch worklog", "Kết nối Jira / Bộ rule log work": phần đầu là link. Memo Slack giữ link "Danh sách memo" (177:478).
- Nghiệm thu: ba trang có đường về một lần bấm; ở chat đang dirty thì đi qua hộp B2. Khoá: grep tiêu đề topbar (heading) trước; tên heading giữ nguyên.

**B12. Kết nối Jira xong không biết làm gì tiếp** (T3-8, D-20)
- Sửa: khi `worklog-jira-token-saved-note` hiện "Đã kết nối Jira.", thêm **ngoài** note một link "Mở Worklog theo ngày" (testid `worklog-jira-next-link`). Băng "Đã có địa chỉ Jira" dùng Notice mặc định, không phải màu nổi.
- Nghiệm thu: lưu token lần đầu xong thấy link; thay token thì không. Khoá: 089:373 (toHaveText trên note), 088:28, 089:49, 102:149; kiểm test không chọn link theo cùng tên trong `main`.

**B13. Khoảng trống và nhãn lạ** (D-13, D-14, D-24)
- Sửa: `.feedback:empty { min-height: 0 }` cộng margin âm bằng gap ở JiraConnectionBlock, ReminderSettingsBlock, JiraSettings (không `display: none`: vùng live). Nhãn dirty của DraftBoard và RulesSaveBar bo `--radius-sm`. InstructionBlock bỏ `max-width` của khối.
- Nghiệm thu: không còn khoảng hở khi chưa có thông báo; khối hướng dẫn rộng bằng các khối cùng trang. Khoá: chạy lại 063, 089, 094.

**B14. Nhãn–giá trị lệch hàng, vùng cuộn không tới được bằng phím** (D-9, D-16)
- Sửa: `.facts { align-items: baseline }` ở JiraConnectionBlock, JiraSettings, SlackConnections, SourceSettings. Vùng cuộn bảng ở chat và ngày: `tabIndex=0`, `role="region"`, `aria-label` "Bảng nháp" / "Worklog trong ngày".
- Nghiệm thu: Tab tới bảng thấy viền focus, mũi tên cuộn được. Khoá: grep `getByRole("region"` trước; trùng tên thì đổi nhãn.

**B15. Slack: nút chữ thụt lệch dưới đoạn văn** (D-11, T4-11) — *chờ A7*
- Sửa: `flush="start"` cho "Xem đã đọc những gì" và nút ghost đứng đầu dòng ở memo; `flush="end"` cho "Thu gọn", "Mở rộng", "Đóng" ở mép phải khối.
- Nghiệm thu: chữ của nút thẳng mép chữ dòng trên. Khoá: chạy lại 176, 177 (177:616 đo vị trí nút không nhảy khi mở).

## Tác động domain
- Aggregate/entity/event thay đổi: không. API, cấu hình, migration, dependency: không.

## UI
- Sửa trên màn đã có, không có canvas riêng. Testid mới chỉ là các testid nêu ở từng mục. Không thêm token.

## Ngoài phạm vi
- Tính năng, API, dữ liệu mới; mọi sửa đổi trong `e2e/specs`.

### Để vòng 2
- Đọc issue và todo: phân biệt issue của tôi khi chưa khớp GitHub (T1-3); "Việc có thể nhận" lần đầu và số chip (T1-5); nút chưa đọc chỉ có hình tròn (T1-10); tiêu đề lặp (T1-11); dòng Nhật lệch hàng với dòng Việt (T1-12); menu, hạn, "Hôm nay", gợi ý của Todo (T1-16 đến T1-19).
- Log work: chỗ đặt Bộ rule/nhắc log và trang soạn dài (T2-6, T2-7 phần bố cục); banner nhắc (T2-12); tiêu đề ticket cụt (T2-13).
- Người mới: thứ tự khối ở Key AI và Kết nối Jira (T3-4, T3-10); từ ngữ Bộ rule (T3-6); thông báo đổi mật khẩu dưới mép (T3-11); "Lưu lúc" không có ngày (T3-14).
- Admin và Slack: ba nơi nói về key (T4-2); "Xem ý gốc" lặp câu (T4-3); memo trùng tên (T4-6); danh sách channel dưới mép (T4-8); từ Project/Board/Poll board (T4-9); nhóm Quản trị ở màn thấp (T4-13).

## Chờ user quyết
- Ô Tham chiếu có được tính là đủ, hoặc tự chép vào Description khi log (đổi luật spec 096): khuyến nghị **tự chép khi thiếu**, hiện rõ trong hộp log.
- Thêm "Lịch" và "Bộ rule" vào thanh bên (T2-6, T3-12; khoá 088:141, 090:926): khuyến nghị **thêm**, re-lock hai danh sách.
- Hiện ngày còn thiếu bao nhiêu giờ (T2-4; nội dung mới): khuyến nghị **làm** thành story nhỏ.
- Hiện giờ bắt đầu app tự đặt trước khi log (T2-5): khuyến nghị **hiện trong hộp log**, chưa cho sửa.
- Trần cao của sticky chỉ thấy khoảng 2,5 việc (T1-15; user đã chốt ở spec 145): khuyến nghị **nâng trần khi bảng chỉ có một hàng sticky**, giữ AC-13.
- Người tạo, assignee, Status, label ở trang issue (T1-1; cần API): khuyến nghị **story riêng, ưu tiên cao**.
- Ẩn băng "Đã có địa chỉ Jira" khi đã kết nối (khoá 088, 089, 102): khuyến nghị **ẩn**; vòng này chỉ làm nhẹ màu.
- Trang mở sau đăng nhập khi đã kết nối Jira (T3-9): khuyến nghị **Worklog theo ngày**.
- Trang không tồn tại chỉ có đường "Về Inbox", kể cả người không có quyền Issue Translator (khoá 008:589): khuyến nghị **về trang mặc định của người đó**.
- Nút chính ở trang ngày và bảng nháp (B5) đổi thứ bậc nút: đã đưa vào vòng này, cần user **xác nhận khi xem ảnh**.

## Câu hỏi mở
- Không có câu nào chặn việc làm; các câu cần user nằm ở mục trên.

## Kế hoạch implement (outside-in)
1. A7, rồi A và B chạy song song trên hai vùng file tách biệt, theo thứ tự ghi ở mỗi phần.
2. Mỗi mục xong: typecheck, chạy các e2e ghi ở "Khoá". Unit cho A5 (điều kiện câu lọc), B1 (điều kiện câu nhắc), B2 (luật chặn).
3. Cả hai xong: `pnpm verify`, chụp trước/sau, tester thử lại các mục kẹt (B1, B2, A12) rồi mở vòng 2.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| Rà soát | 2026-12-25 | Designer 25 mục, bốn tester T1–T4; chỉ grep code và e2e, chưa chạy test |
| Gộp spec | 2026-12-25 | Phần A 18 mục, Phần B 15 mục; mục đụng khoá chuyển sang "Chờ user quyết" |
| Phần A | 2026-12-25 | A1–A18 đã làm (A7 từ trước). Thu nhỏ: **A8** bỏ ý đổi thứ tự khối ở Tình trạng (chỉ đổi được bằng `order`, lệch thứ tự Tab); **A15** bỏ padding topbar `--space-8` (tiêu đề dời 8px làm đỏ 162 AC-3 "vuốt để cuộn", test chạm cạnh tiêu đề), topbar panel issue vẫn `--space-6`. Lệch: **A1** ô đầu sidebar co `flex: 1 1 0; min-width: 96px`, khung chuông hẹp đổi sang `fixed` neo mép phải; **A4** khi panel nằm cạnh thì ẩn dòng tiêu đề Nhật phụ của hàng đã dịch (không thì chỉ thấy 2 dòng ở 1280×800); **A13** tóm tắt của `<details>` là "Công tắc Hạn chế làm gì?" (spec không cho chữ) |
| E2e Phần A | 2026-12-25 | 101 file spec trừ 007, 013a, 032, 058 (cổng cứng): xanh sau khi bỏ padding topbar (162 chạy lại 47/47). `pnpm test` 649 file xanh, `typecheck` sạch |
| Phần B | 2026-12-25 | B1–B15 đã làm ở nhánh tạm rồi gộp; typecheck sạch, unit 9183 pass, 2 skipped |
| Sau gộp | 2026-12-25 | Toàn bộ e2e: 1571 xanh, 9 đỏ đều ở 007, 013a, 032, 058 (chạy khác cổng 4317 mà spec ghi cứng); chạy lại nhóm đó đúng cổng: 27/27 xanh. Lượt e2e này chạy trước bản sửa R1, R2 |
| Review | 2026-12-25 | R1 (hai banner), R2 (viền focus nav) đã sửa; R3, R4, R5, R7, R8 chuyển sang spec 191 |
| Nghiệm thu | 2026-12-25 | Designer: 24/33 mục đạt; B5, B7, B9, A6, A8, A10, A11, A12 làm tiếp ở 191; A15 chấp nhận lệch 8px |
