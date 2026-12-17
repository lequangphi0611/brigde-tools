# 054b — Panel cha ↔ con sub-issue

- Trạng thái: approved
- Tool: translator
- Context: **Tracking (UI)**: web `features/issue-reader` (ruột `IssueReader` dùng chung panel và trang đầy đủ, `IssuePanel`, `issue-panel-nav.ts`, `use-issue-panel.ts`), `shared/api/change-feed/topics.ts` (một query key mới). **Không** đổi domain, port, migration, route `/api/*`, harness: dùng nguyên hợp đồng JSON `GET /api/issues/:id/sub-issues` của 054a
- Cần UI: **có** (link issue cha ở đầu panel / trang đầy đủ, khối danh sách sub-issue, thẻ con ngoài board, dòng "ngoài phạm vi" / "không đọc được"). Mục UI để trống chờ bước design

> **Nguồn:** epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 7 ("Sub-issue: **một panel, bấm là đổi**, Back quay lại"), dòng strategist 2026-12-16 (tách 054a dữ liệu / 054b panel), dòng 15:43Z/15:53Z (giữ sub-issue, 054b sau 054a); mục 3 mục tiêu 4 ("Đọc sub-issue của một issue cha trong cùng panel mà không mở GitHub"); mục 4 (Để sau: 055 hai panel, 056 pin, tải/dịch sub-issue ngoài board); mục 6 M5 dòng 054b ("Panel: đầu panel link issue cha, danh sách sub-issue; bấm là panel đổi sang issue đó, Back quay lại (cả trang đầy đủ); con ngoài board chỉ thẻ title + link GitHub, không tải, không dịch", Tracking (UI), UI có, S, phụ thuộc 054a, 112); mục 7 (054b không cắt riêng, cắt cả M5); mục 9 (không có dòng 054b); mục 12 câu 8 ("Back trong panel đi theo lịch sử trình duyệt (ADR-0025)"); nghiệm thu "Sub-issue đọc được trong một panel, Back quay về cha (M5)". Roadmap dòng 257 ("Panel bấm là đổi cha ↔ con, Back quay lại; dòng con: title Việt, mở/đóng + Status, assignee; con ngoài board chỉ thẻ + link"). Epic cũ `docs/product/epics/issue-split-view.md`, phần còn hiệu lực: mục 2 (member: sub-issue ngoài board được cấp "không lộ title, chỉ hiện '1 sub-issue ngoài phạm vi của bạn'"), mục 4 dòng "Hiển thị con" (số, title Việt nếu có không thì Nhật, mở/đóng, nhãn "chưa tải nội dung" / "ngoài board"; link "Issue cha" ở issue con; trong popup **và** trang đầy đủ), Phản biện 7 (con chỉ có mốc: trạng thái "Chưa tải nội dung" sẵn có), Câu hỏi 5 (con ngoài board chỉ thẻ + link). Phần **không còn hiệu lực** của epic cũ: hai popup song song và pin (055/056, dưới đường cắt), panel modal (112 đã đảo), "bấm con thay issue trong cùng popup" đúng nghĩa nhưng nay có thêm Back theo lịch sử. Hợp đồng dữ liệu: spec 054a (approved, chưa cài) mục D-6 và GATE 1 Câu 1 = (C).
>
> **Đã đọc (2026-12-17, nhánh `claude/clever-wright-5uj7vv`, HEAD `a9723a1`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`; epic member-self-serve (toàn bộ), epic issue-split-view (toàn bộ), roadmap dòng 250–259; spec 054a (toàn bộ), ADR-0058 (Bối cảnh, Lựa chọn, Quyết định), spec 112 (Phản biện, D-1…D-7, AC, Re-lock, UI, Câu hỏi mở), ADR-0025 (toàn bộ, cả "Sửa đổi 112"), spec 120b và 119 (mục lục, đầu spec: mẫu); `docs/domain/ubiquitous-language.md` dòng 161–162 (Trang issue, Panel issue). Code web: `features/issue-reader/{IssuePanel.tsx, IssueRoute.tsx, IssueReader.tsx (dòng 1–250), issue-panel-nav.ts, use-issue-panel.ts, panel-focus.ts, PanelRowLink.tsx, issue-label.ts, use-issue-page.ts, use-auto-mark-read.ts (dòng 1–30), api.ts (dòng 61–70)}`, `features/backlog/BacklogRow.tsx` (dòng 40–95), `features/inbox/IssueRow.tsx` (dòng 50–55), `shared/api/use-polled-query.ts`, `shared/api/change-feed/topics.ts`; server `tools/translator/shared/change-topics.ts` (`SIGNAL_POLL_ROUND` gồm `translator.issues`). E2E: `grep "api/issues"` trên `e2e/specs/` (008 dòng 397, 550; 027 dòng 401, 410; 031 dòng 140; 011 dòng 307), `grep` 404/console trên `e2e/specs`, `e2e/support/harness.ts` (danh sách hàm).

## User story
- Là **người đọc issue** (admin, member có translator), khi đang đọc một issue trong panel hoặc trang đầy đủ, tôi muốn thấy issue cha ở đầu và danh sách sub-issue (title Việt, mở/đóng, Status, assignee), bấm một con thì panel đổi sang con đó và Back quay về cha, để đọc cả cây việc bằng tiếng Việt mà không mở GitHub.
- Là **member**, tôi muốn sub-issue nằm ngoài phạm vi của tôi chỉ hiện thành một dòng đếm, không lộ số hay title (luật 031, quyết định (C) của 054a).

## Hiện trạng (dữ kiện, đọc repo 2026-12-17)
- **054a chưa cài.** Route `GET /api/issues/:id/sub-issues` (`read`) và DTO `IssueSubIssuesView` chỉ có trong spec 054a D-6: `parent: RelatedIssueView | { kind: "hidden" } | null`; `subIssues: { total, items: RelatedIssueView[], hidden, inaccessible } | null` (`null` = chưa quan sát); `RelatedIssueView` là `in_app` (`id, repo, number, url, titleSource, titleTranslation, closed, status, assignees, contentsLoaded, subIssueCount`) hoặc `off_board` (`repo, number, url, title, closed`). 404 `issue_not_found` khi issue không có hoặc ngoài phạm vi. Phân loại member theo (C): thẻ ngoài board chỉ khi cùng repo với issue đang xem; khác repo tính vào `hidden`.
- **Ruột `IssueReader`** dùng chung cho trang đầy đủ (`IssueRoute`, `PageLayout`) và panel (`IssuePanel`, portal vào `body`); vỏ nhận `{ label, controls, mode, children }`. Trạng thái: `loading`, `error` (`issue-load-error`), `not_found`, `not_loaded` (`issue-not-loaded`, `PageMessage` không có repo/số), `ok`. Thân panel có `key={issueId}` nên đổi issue thì ruột dựng lại (cuộn về đầu).
- **Lịch sử panel (ADR-0025 mục 4 + Sửa đổi 112):** mở từ danh sách khi panel đóng = `push` mục có cờ `issuePanel` + `issuePanelFrom` (search lúc mở); khi panel đang mở mọi cách mở issue (bấm dòng, j/k, Tải nội dung, Mở bằng URL, đổi lọc) = `replace`, giữ state. Đóng (Esc, nút Đóng, `issue-not-found-close`) theo `closeStrategy`: có cờ + search chưa đổi → `history.back()`; ngược lại `navigate` bỏ `issue` với `replace`. Nghĩa là hôm nay **Back luôn đóng panel**, không có "Back về issue trước".
- **Focus khi đổi issue** (`focusPanelOnIssueChange`): focus đang trong panel → giữ; focus rơi về `body` → vào gốc panel. Link bị gỡ khỏi DOM khi thân panel dựng lại → focus rơi → vào gốc panel.
- **`data-issue-id`** được `rowLinkOf` và `usePanelFocus` dùng để tìm dòng danh sách (`querySelectorAll("[data-issue-id]")`, `closest("[data-issue-id]")`). Phần tử trong panel không được mang thuộc tính này (D-7).
- **Tự cập nhật:** `usePolledQuery` tải lại theo change-feed; `translator.issues` ánh xạ tới `["translator","issue-list" | "issue-page" | "backlog" | "unread" | "viewing-project"]`; server phát `translator.issues` sau mỗi vòng poll (`SIGNAL_POLL_ROUND`) và khi bản dịch xong.
- **Backlog:** dòng chỉ có mốc không có link title (chỉ nút `backlog-load`); Inbox chỉ có issue đã tải nội dung.
- **E2E đã khoá chặn mọi `/api/issues/**`:** 008 AC-18 (lỗi tải, chặn cả lần đầu) và AC-28 (lỗi khi tự cập nhật, khẳng định `issue-load-error` = 0) chặn bằng glob `**/api/issues/**`, nên cũng chặn route sub-issue. 027 AC-15 chặn đúng `**/api/issues/I_A` (không khớp `/sub-issues`).

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 054b (epic mục 6) và mục tiêu 4. Không đụng 055/056 (dưới đường cắt). Toàn bộ là web; dữ liệu và phạm vi member đã chốt ở 054a, 054b không phân loại lại (chỉ hiện những gì JSON trả).
2. **"Back quay lại" đụng quyết định lịch sử của 112.** 112 D-3 / Câu 5 chọn `replace` cho mọi lần mở issue khi panel đang mở để **Back luôn đóng panel**. 054b cần ngược lại cho đúng một đường: bấm con / bấm link cha trong panel phải `push`, để Back về issue trước (epic QĐ 7, câu 8). Hệ quả: Back và Esc không còn cùng một đường (027: "Esc/Back đóng"). Cần chốt Esc/nút Đóng làm gì sau khi đã đi sâu → **Câu hỏi 1** (đề xuất: đóng hẳn về danh sách). Mọi đường khác giữ nguyên 112 (bấm dòng danh sách, j/k, đổi lọc vẫn `replace`).
3. **Không cần nút "Quay lại" riêng** để đạt chữ của epic: câu 8 ghi Back theo lịch sử trình duyệt; link cha ở đầu panel là đường đi lên. Có nút riêng là quyết định sản phẩm → **Câu hỏi 2** (đề xuất: không).
4. **Issue chưa tải nội dung cũng cần khối quan hệ.** 054a đọc quan hệ ở lần quét nên cả issue chỉ có mốc cũng có cha/con, và trên board công ty đa số issue là chỉ có mốc (054a Phản biện 3). Bấm một con chỉ có mốc sẽ ra trạng thái `issue-not-loaded`; nếu trạng thái đó không có link cha thì người đọc chỉ còn Back. Đề xuất hiện khối ở cả `not_loaded` → **Câu hỏi 3**.
5. **Bấm dòng danh sách khi đang ở issue con** (đã đi sâu bằng `push`): giữ `replace` của 112 nghĩa là issue con bị thay, Back về issue trước nó (vd. cha). Không trực quan hoàn toàn nhưng nhất quán với "bấm dòng = đổi issue đang xem, không thêm lịch sử" của 112 và không cần cơ chế mới → **Câu hỏi 4** (đề xuất: giữ `replace`).
6. **Hai tầng request, một lỗi riêng.** Khối quan hệ tải bằng query riêng (054a chọn route riêng để không đổi DTO trang issue). Lỗi của query này không được làm hỏng trang: không dùng `issue-load-error`, không đổi trạng thái của ruột (008 AC-18/AC-28 đang chặn cả `/api/issues/**`). Lỗi khi tự cập nhật giữ dữ liệu cũ, không báo riêng (trang đã có `issue-refresh-error`).
7. **Số con lớn.** Board công ty có cha tới 55 con (spike 053). Khối phải dùng được với ~60 dòng trong panel 660px (1280, chế độ cạnh nhau) và 390px; cách thu gọn (nếu có) do designer chốt (D-8), không là quyết định sản phẩm.
8. **Thứ tự `subIssues` = thứ tự GitHub web: chưa kiểm chứng** (054a Phản biện 11). 054b hiện đúng thứ tự JSON trả; bảng kiểm Windows của 054a bước 2 kiểm thứ tự, 054b thêm một bước nhìn bằng mắt trên panel.
9. **Cỡ: S–M** (roadmap ghi S). Web: một hook + client, một component khối quan hệ dùng ở hai vỏ, sửa `issuePanelNav` / `closeStrategy` cho độ sâu, một query key vào change-feed, unit cho ba hàm thuần, e2e. Phần rủi ro là lịch sử panel với route masking (`history.go(-n)` qua `__tempLocation`: Cần kiểm chứng, D-3). Không đề xuất tách: phần lịch sử không có giá trị riêng nếu không có khối, và ngược lại (epic QĐ 7 là một ý).
10. **ADR:** không cần ADR mới. Thay đổi là bổ sung mục Quyết định 4 của ADR-0025 (lịch sử panel) như tiền lệ "Sửa đổi 112" (112 Câu 9); implementer thêm mục **"Sửa đổi 054b"** vào ADR-0025 ở bước tài liệu. Số 0059 không dùng.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Dữ liệu (web, không đổi server)
- Client `fetchIssueSubIssues(id)` → `GET /api/issues/<encodeURIComponent(id)>/sub-issues`; kiểu TypeScript chép đúng `IssueSubIssuesView` của 054a D-6 (không thêm trường). Hook `useIssueSubIssues(id)` dùng `usePolledQuery` với key `["translator", "issue-sub-issues", id]`.
- Thêm key `["translator", "issue-sub-issues"]` vào `translator.issues` trong `shared/api/change-feed/topics.ts`: khối cập nhật sau mỗi vòng poll (quan hệ đổi) và khi bản dịch title của con xong, không tải lại trang.
- 404 → không hiện khối (cùng lúc trang thường cũng ra `not_found`). Lỗi lần đầu → dòng lỗi riêng trong khối (D-6). Lỗi khi tự cập nhật → giữ dữ liệu cũ, không báo.

### D-2. Hiện gì, ở đâu
- **Link issue cha** ở **đầu** ruột (trên title), ở cả panel và trang đầy đủ, khi `parent` khác `null`:
  - `in_app` → link trong app tới cha (D-3), nhãn gồm số (kèm repo nếu khác repo issue đang xem) và title (Việt nếu có, không thì Nhật).
  - `off_board` → link GitHub (`url`, tab mới, `rel="noopener noreferrer"`), nhãn số + title Nhật, có dấu "ngoài board"; không mở trong app.
  - `{ kind: "hidden" }` → một dòng chữ (không link, không số, không title): "Issue cha nằm ngoài phạm vi của bạn" (copy chốt ở design).
- **Khối sub-issue** khi `subIssues` khác `null` và `total > 0`: tiêu đề có tổng số (`total`), rồi các dòng theo đúng thứ tự `items`, rồi (nếu > 0) một dòng "`hidden` sub-issue ngoài phạm vi của bạn" và một dòng "`inaccessible` sub-issue app không đọc được trên GitHub" (copy chốt ở design). Không có số, title, repo nào của phần bị ẩn (dữ liệu cũng không có).
  - Dòng `in_app`: số (kèm repo nếu khác repo issue đang xem), title Việt nếu `titleTranslation` có (không phân biệt `stale`, như dòng Inbox), không thì `titleSource` (`lang="ja"`); mở/đóng theo `closed`; `status` nếu khác `null`; `assignees` (login, rỗng thì không hiện); dấu "Chưa tải nội dung" khi `contentsLoaded = false`. Cả dòng là **một** link trong app (D-3). Không hiện `subIssueCount` (Ngoài phạm vi).
  - Dòng `off_board` ("thẻ"): số kèm repo, title Nhật, mở/đóng, dấu "ngoài board", link GitHub mở tab mới. Không có link trong app, không nút "Tải nội dung", "Dịch ngay" hay nút nào khác (epic: "không tải, không dịch").
- `parent = null` và (`subIssues = null` hoặc `total = 0`) → không hiện gì (không tiêu đề rỗng). Issue không có quan hệ trông như hôm nay.
- **Trạng thái ruột:** khối và link cha hiện ở `ok` **và** `not_loaded` (theo Câu hỏi 3); không hiện ở `loading`, `error`, `not_found`. Trong lúc query quan hệ đang tải: không hiện gì hoặc chỗ giữ chỗ (designer chọn), không có `aria-busy` của ruột.
- Vị trí khối trong ruột (trước khối body, sau comment, bên phải…) và cách thu gọn do designer chốt (D-8).

### D-3. Điều hướng và lịch sử (bổ sung ADR-0025 mục 4)
- **Trong panel:** link cha `in_app` và dòng con `in_app` dùng `issuePanelNav(list, search hiện tại, id, { panelOpen: true, push: true })`: **không** `replace`, mục mới giữ cờ `issuePanel` và `issuePanelFrom` của mục đang có, và mang `issuePanelDepth` = độ sâu hiện tại + 1 (mục mở panel có độ sâu 0, vắng = 0). `href` = `/issues/<encodeURIComponent(id)>` (mặt nạ), nên Ctrl/Meta/Shift + bấm, chuột giữa mở tab mới ra trang đầy đủ (như 027 AC-4).
- **Back trình duyệt** (và Forward) đi theo lịch sử: từ con về cha, từ cha (độ sâu 0) đóng panel về danh sách (như hôm nay).
- **Esc / nút Đóng / `issue-not-found-close`** theo Câu hỏi 1. Đề xuất (a) **đóng hẳn về danh sách** ở mọi độ sâu, và Back sau đó về mục trước khi mở panel (như 027 AC-8 / 112): `closeStrategy(entryState, currentSearch)` trả `{ kind: "back", steps: depth + 1 }` khi có cờ và search danh sách chưa đổi từ lúc mở; trả `{ kind: "replace", backFirst: depth }` khi có cờ mà search đã đổi (lùi `depth` bước về mục mở panel rồi `navigate` bỏ `issue` với `replace`); `{ kind: "replace", backFirst: 0 }` khi không cờ. Dạng trả về là gợi ý; implementer giữ ý nghĩa. **Cần kiểm chứng:** `history.go(-n)` với route masking của TanStack (`__tempLocation` từng mục) đưa đúng về danh sách, không nháy panel trung gian; nếu không làm được gọn thì báo lại ở GATE (không tự đổi sang phương án b).
- **Không đổi:** bấm dòng danh sách, "Tải nội dung", "Mở issue bằng URL", đổi lọc/tìm, j/k khi panel mở vẫn `replace` và giữ nguyên state (kể cả `issuePanelDepth`) như 112 D-3/D-4 (Câu hỏi 4). j/k đi theo dãy id của danh sách; issue con không có trong danh sách thì j/k không làm gì (quy tắc 027 AC-21).
- **Trang đầy đủ** (`/issues/:id`): link cha và dòng con `in_app` là `Link` tới `/issues/$id` (`push`), ra trang đầy đủ của issue đó; Back về issue trước. Mục chuông, toast, deep link không đổi.
- Mở issue qua khối quan hệ là mở trang issue: tự đánh dấu đã đọc của chính người xem như mọi lần mở (103, `useAutoMarkRead`), không thêm gì.

### D-4. Focus
- Đổi issue bằng link trong panel: focus vào gốc panel (thân panel dựng lại theo `key`, link vừa bấm bị gỡ, focus rơi → `focusPanelOnIssueChange` đã đưa vào gốc). Implementer bảo đảm điều này, không dựa vào may mắn của thứ tự render.
- Back về cha khi focus đang trong panel: focus ở lại trong panel (gốc). Đóng: trả focus về link dòng của issue đang hiển thị nếu dòng đó có trên danh sách, không thì `main` (như 112).
- Trang đầy đủ: như mọi điều hướng trang đầy đủ hiện có (không thêm quản lý focus).

### D-5. Phạm vi member
- Chỉ hiện những gì JSON 054a trả; web không suy luận phạm vi. Member thấy `hidden` thành dòng đếm, `{ kind: "hidden" }` thành dòng chữ cha ngoài phạm vi. Thẻ ngoài board của member chỉ có khi 054a trả (cùng repo, quyết định (C)).

### D-6. Lỗi và tải
- Lỗi lần đầu của query quan hệ: trong khối, một dòng lỗi riêng (testid đề xuất `issue-relations-error`, có nút "Thử lại" gọi `retry` của hook); phần còn lại của trang hiện bình thường. Không dùng `issue-load-error`, không `role="alert"` trùng của trang (designer chọn `role`).
- Lỗi khi tự cập nhật: giữ dữ liệu cũ, không báo riêng.

### D-7. Ràng buộc kỹ thuật cho UI
- Phần tử trong khối quan hệ **không** mang `data-issue-id` (tránh `rowLinkOf` / `usePanelFocus` nhầm với dòng danh sách); dùng thuộc tính riêng, vd. `data-sub-issue-id` (dòng `in_app`) và `data-kind="in_app" | "off_board"`.
- Testid cũ không đổi. Đề xuất testid mới (designer chốt ở mục UI): `issue-parent` (khối cha, `data-kind="in_app" | "off_board" | "hidden"`), `issue-parent-link` (link trong app), `issue-parent-github-link` (link GitHub của cha ngoài board); `issue-sub-issues` (khối), `issue-sub-issues-total`, `sub-issue-row` (`data-kind`, `data-closed`, `data-loaded` cho `in_app`), `sub-issue-link` (link trong app), `sub-issue-github-link` (link GitHub của thẻ ngoài board), `sub-issue-status`, `sub-issue-assignees`, `issue-sub-issues-hidden`, `issue-sub-issues-inaccessible`, `issue-relations-error`.
- Không thêm phần tử focus được nào khi issue không có quan hệ (giữ đếm Tab của 112 AC-10).

### D-8. Yêu cầu cho designer (không phải thiết kế)
- Ba bề rộng phải đọc được: panel cạnh nhau ở 1280 (≈ 660px), panel phủ / trang đầy đủ ở 1440, cửa sổ 390. Không cuộn ngang trong thân panel.
- 55 con: chọn có thu gọn hay không (vd. hiện N dòng đầu + "Hiện thêm"); nếu thu gọn thì nêu luôn trạng thái mặc định và AC cho e2e-writer.
- Phân biệt rõ dòng mở trong app với thẻ ngoài board (mở GitHub, có biểu tượng link ngoài như `issue-github-link`).
- Màu/trạng thái theo `docs/architecture/design-tokens.md` (mở/đóng như `StatusBadge` sẵn có nếu hợp).
- Link cha trong chế độ "Chỉ tiếng Việt" và "Song song" đều nằm trên title; khối không tách theo cột Việt | Nhật.
- Copy cho: tiêu đề khối, cha ngoài phạm vi, dòng `hidden`, dòng `inaccessible`, dấu "ngoài board", dấu "Chưa tải nội dung", dòng lỗi + "Thử lại".

## Acceptance criteria
Quy ước dữ liệu (theo quy ước của 054a, rút gọn): sau `reset` có admin mặc định (phiên sẵn). **P1** = `org:fake/1` (quy tắc đóng `statusField: "Status", closedStatuses: ["Done"]`), **P2** = `org:fake/2` (cùng quy tắc). Repo `fake/repo` trừ khi ghi khác. Nạp board bằng `harness.seedBoard` (`statusOptions: ["Todo", "Doing", "Done"]`), quan hệ bằng trường harness của 054a (e2e-writer 054a chốt tên).
- Trên P1: **A** (#1, đã tải nội dung và đã dịch title), **B** (#2, đã tải và dịch, Status Doing, assignee `alice`, chưa đọc với admin), **C** (#3, `CLOSED`, chỉ có mốc), **D** (#4, chỉ có mốc, con của B), **E** (#5, đã tải, cha là X), **R** (#6, đã tải, con của S).
- Trên P2: **Q** (#20), **S** (#21).
- Ngoài board (`onBoard: false`): **X** (#10, `fake/repo`), **Y** (#11, repo `fake/other`).
- Con của A theo thứ tự: **C, B, X, Y, Q, N** (N = node id không tồn tại). Con của B: **D**. Con của X: **E**. Con của S: **R**. "Đã tải nội dung / đã dịch" bằng đường e2e-writer chọn (vd. tăng `Issue.updatedAt` rồi `runPoll()` + `runTranslation()`).
- **mem1** = member có translator, chỉ `org:fake/1`. Cửa sổ 1280×800 (panel cạnh nhau) trừ khi ghi khác. Copy và testid cuối cùng lấy ở mục UI; dưới đây dùng testid đề xuất ở D-7.

```gherkin
Scenario: AC-1 Panel của issue cha hiện danh sách sub-issue đúng thứ tự, đủ thông tin; thẻ ngoài board chỉ có link GitHub
  Given dữ liệu như quy ước; admin ở Inbox `/` và bấm dòng A (panel A mở)
  Then trong `issue-panel` có `issue-sub-issues`, `issue-sub-issues-total` cho biết 6
  And `sub-issue-row` theo thứ tự là C, B, X, Y, Q với `data-kind` [in_app, in_app, off_board, off_board, in_app]
  And dòng C có `data-closed="true"`, `data-loaded="false"` và dấu "Chưa tải nội dung"
  And dòng B có số "#2", title Việt của B, `sub-issue-status` "Doing", `sub-issue-assignees` chứa "alice", `data-closed="false"`
  And dòng Y hiện số kèm repo "fake/other#11" (khác repo của A); dòng X hiện số #10 và title Nhật của X
  And dòng X không có `sub-issue-link`, có `sub-issue-github-link` với `href` = url của X, `target="_blank"`, `rel` chứa "noopener"
  And dòng X không có nút nào (không "Tải nội dung", không "Dịch ngay")
  And `issue-sub-issues-inaccessible` cho biết 1; không có `issue-sub-issues-hidden`
  And A không có cha: không có `issue-parent`
  And `sub-issue-link` của B có `href` = "/issues/<node id B>"
  And không phần tử nào trong `issue-panel` mang thuộc tính `data-issue-id`

Scenario: AC-2 Bấm sub-issue thì panel đổi sang issue đó; link cha ở đầu; Back về cha rồi về danh sách
  Given đã vào `/status`, rồi Inbox `/`, rồi bấm dòng A (panel A mở)
  When bấm `sub-issue-link` của B trong panel
  Then URL là `/issues/<node id B>`, chỉ có một `issue-panel`, `issue-title-vi` trong panel là title Việt của B
  And `issue-parent` có `data-kind="in_app"`, `issue-parent-link` chứa "#1" và title Việt của A, nằm trên `issue-title-vi`
  And khối sub-issue của B có đúng một dòng: D
  And focus nằm trong `issue-panel`
  And dòng B trên Inbox có `data-panel-current="true"` và không còn `issue-row-unread`
  When bấm Back
  Then URL là `/issues/<node id A>`, panel hiện A (title Việt của A), dòng A có `data-panel-current="true"`
  When bấm Back
  Then không có `issue-panel`, URL là `/`
  When bấm Back
  Then URL là `/status`

Scenario: AC-3 Bấm link cha trong panel; Esc/Đóng sau khi đi sâu đóng hẳn về danh sách (theo Câu hỏi 1, phương án a)
  Given đã vào `/status`, rồi Inbox `/`, bấm dòng B (panel B mở, độ sâu 0)
  When bấm `issue-parent-link` (A)
  Then URL là `/issues/<node id A>`, panel hiện A
  When bấm `sub-issue-link` của C (chỉ có mốc)
  Then URL là `/issues/<node id C>`, panel hiện `issue-not-loaded`
  When nhấn Esc (focus trong panel)
  Then không có `issue-panel`, URL là `/`, focus nằm trong `main` (C không có dòng trên Inbox)
  When bấm Back
  Then URL là `/status` (không mở lại panel nào)
  Given Inbox `/`, bấm dòng B, rồi bấm `sub-issue-link` của D (độ sâu 1)
  When bấm `issue-panel-close`
  Then không có `issue-panel`, URL là `/`
  Given Inbox `/`, bấm dòng B, bấm `issue-parent-link` (A), rồi bấm `inbox-state-all`
  When bấm `issue-panel-close`
  Then không có `issue-panel`, URL là `/?state=all`

Scenario: AC-4 Issue chưa tải nội dung vẫn có link cha và danh sách con (theo Câu hỏi 3)
  Given panel A đang mở từ Inbox
  When bấm `sub-issue-link` của C
  Then panel hiện `issue-not-loaded`, có `issue-parent` (A, `in_app`)
  When bấm `issue-parent-link`
  Then URL là `/issues/<node id A>`, panel hiện A
  Given admin mở trang đầy đủ `/issues/<node id D>` (D chỉ có mốc)
  Then `issue-not-loaded` hiện, `issue-parent-link` chứa "#2"

Scenario: AC-5 Trang đầy đủ: bấm là đổi, Back quay lại
  Given admin mở `/issues/<node id A>` (trang đầy đủ, không có `issue-panel`)
  When bấm `sub-issue-link` của B
  Then URL là `/issues/<node id B>`, `issue-page` hiện B, không có `issue-panel`
  And `issue-parent-link` chứa "#1"
  When bấm `issue-parent-link`
  Then URL là `/issues/<node id A>`
  When bấm Back
  Then URL là `/issues/<node id B>`, `issue-page` hiện B
  When bấm Back
  Then URL là `/issues/<node id A>`

Scenario: AC-6 Cha ngoài board là link GitHub, không đổi panel
  Given panel E đang mở từ Inbox
  Then `issue-parent` có `data-kind="off_board"`, không có `issue-parent-link`
  And `issue-parent-github-link` có `href` = url của X, `target="_blank"`, chứa "#10"
  And URL vẫn là `/issues/<node id E>` (chỉ kiểm thuộc tính, không bấm)

Scenario: AC-7 Member: phần ngoài phạm vi chỉ là dòng đếm, không lộ
  Given dữ liệu như quy ước; mem1 đăng nhập, mở Inbox và bấm dòng A
  Then `sub-issue-row` theo thứ tự là C, B, X
  And `issue-sub-issues-hidden` cho biết 2; `issue-sub-issues-inaccessible` cho biết 1; `issue-sub-issues-total` cho biết 6
  And chữ trong `issue-panel` không chứa "#20", "#11", "fake/other", title của Q, title của Y
  When mem1 mở trang đầy đủ `/issues/<node id R>`
  Then `issue-parent` có `data-kind="hidden"`, không có link, chữ không chứa "#21" hay title của S

Scenario: AC-8 Issue không có quan hệ trông như hôm nay
  Given P1 có issue F (#7, đã tải nội dung, không cha, không con), đã quét
  When admin mở panel F từ Inbox và mở `/issues/<node id F>`
  Then không có `issue-parent`, `issue-sub-issues`, `issue-relations-error`

Scenario: AC-9 Danh sách cập nhật sau lần quét kế tiếp, không cần tải lại
  Given panel A đang mở từ Inbox
  When trên GitHub giả con của A thành [B, C, Z] (Z là issue mới #8 trên P1, Status Todo) và harness.runPoll()
  Then (không reload trang) `sub-issue-row` thành B, C, Z; `issue-sub-issues-total` cho biết 3; không còn `issue-sub-issues-inaccessible`

Scenario: AC-10 Lỗi tải danh sách không làm hỏng trang
  Given chặn `**/api/issues/*/sub-issues` (abort)
  When admin mở panel A từ Inbox
  Then `issue-title-vi` hiện title Việt của A, không có `issue-load-error`
  And `issue-relations-error` hiện, có nút "Thử lại"
  When bỏ chặn và bấm "Thử lại"
  Then `issue-sub-issues` hiện, `sub-issue-row` có 5 dòng, không còn `issue-relations-error`

Scenario: AC-11 Bố cục: không cuộn ngang trong panel ở 1280 và ở 390
  Given cửa sổ 1280×800, panel A đang mở từ Inbox
  Then thân panel không cuộn ngang (scrollWidth ≤ clientWidth của vùng cuộn panel)
  Given cửa sổ 390×844, panel A đang mở
  Then thân panel không cuộn ngang, `sub-issue-link` của B nằm trọn trong khung nhìn theo chiều ngang

Scenario: AC-12 Lịch sử panel (unit)
  Then issuePanelNav(list, search, id, { panelOpen: true, push: true }) không có `replace`, giữ cờ `issuePanel` và `issuePanelFrom` của mục hiện tại, đặt `issuePanelDepth` = độ sâu hiện tại + 1 (vắng = 0), mask `/issues/$id` + `unmaskOnReload: true`
  And { panelOpen: true } (không push) giữ nguyên state kể cả `issuePanelDepth` (như 112)
  And closeStrategy: có cờ, search chưa đổi, độ sâu n → lùi n + 1 bước; có cờ, search đã đổi, độ sâu n → lùi n bước rồi replace bỏ `issue`; không cờ → replace bỏ `issue`; độ sâu 0 cho kết quả như 112 (AC-16 của 112 giữ xanh)

Scenario: AC-13 Trình bày dòng (unit)
  Then hàm thuần trình bày dòng: title Việt khi có `titleTranslation` (kể cả stale), không thì `titleSource`; nhãn số "#n" khi cùng repo (không phân biệt hoa thường), "owner/repo#n" khi khác; `status` null thì không có Status; `assignees` rỗng thì không có assignee
  And khối hiện khi `parent` khác null hoặc (`subIssues` khác null và `total` > 0); `subIssues = null` và `parent = null` → không hiện
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1…AC-11 | e2e | `e2e/specs/054b-sub-issue-panel.spec.ts` |
| AC-12 | unit | `apps/app/web/src/tools/translator/features/issue-reader/issue-panel-nav.test.ts` (thêm ca) |
| AC-13 | unit | `apps/app/web/src/tools/translator/features/issue-reader/issue-relations.test.ts` (mới; tên file theo implementer) |

### Re-lock e2e đã khoá
- **Không dự kiến.** Không đổi testid, DTO, route, hành vi panel khi không đi qua khối quan hệ. Khi issue không có quan hệ, khối không thêm phần tử nào (D-2, D-7).
- **Phải giữ xanh không sửa (e2e-writer và implementer kiểm):**
  - `008-issue-page.spec.ts` AC-18, AC-28: glob `**/api/issues/**` chặn cả route quan hệ; AC-28 khẳng định `issue-load-error` = 0 và `issue-refresh-error` biến mất sau khi bỏ chặn → lỗi của khối không được dùng `issue-load-error` và không giữ trạng thái lỗi nhìn thấy được khi issue không có quan hệ (D-6).
  - `027-issue-side-panel.spec.ts` AC-8, AC-19, AC-24 (Back/Esc đóng panel ở độ sâu 0), AC-15 (chặn đúng `/api/issues/I_A`).
  - `112-issue-panel-non-modal.spec.ts` AC-2, AC-3, AC-5 (lịch sử khi bấm dòng / đổi lọc), AC-10 (đếm Tab tối đa 40), AC-16 (unit `closeStrategy` ở độ sâu 0).
  - `031-translator-member-readonly.spec.ts` AC-10 (ghi nhận phản hồi 403: route quan hệ là `read`, member có translator nhận 200/404).
- Nếu một test trên đỏ khi implement: dừng và báo user, không sửa test.

## Tác động domain
- **Thuật ngữ** (→ `ubiquitous-language.md`, thêm khi implement): **Khối quan hệ** (link issue cha + danh sách sub-issue trong trang issue / panel issue); **Thẻ ngoài board** (con/cha `off_board`: chỉ số, title Nhật, trạng thái, link GitHub); sửa dòng **Panel issue** và **Trang issue**: bấm con/cha `push` lịch sử, Back về issue trước. Các thuật ngữ dữ liệu (Sub-issue, Issue cha, con ngoài phạm vi, con không đọc được) do 054a thêm.
- **Aggregate / invariant / event / port / migration:** không.
- **ADR:** không ADR mới (số 0059 không dùng). Bổ sung **ADR-0025** bằng mục "Sửa đổi 054b" khi implement: mục Quyết định 4 thêm `push` + `issuePanelDepth` cho điều hướng từ khối quan hệ trong panel, `closeStrategy` theo độ sâu, Back ≠ Esc sau khi đi sâu (theo Câu hỏi 1); Hệ quả: `history.go(-n)` với route masking.

## UI (nếu có)
(Để trống, chờ bước design.)

## Ngoài phạm vi
- Hai panel song song cha | con (055), pin (056): dưới đường cắt.
- Tải nội dung / dịch con ngoài board (epic mục 4 "Để sau"); thẻ ngoài board không có nút.
- Nút "Quay lại" riêng trong panel (Câu hỏi 2), phím tắt lên cha / xuống con.
- Hiện cây lồng nhiều tầng (cháu) trong khối, số con của con (`subIssueCount`), tiến độ x/y, lọc con mở/đóng.
- Số con / tiến độ trên dòng Inbox, Backlog, Hàng đợi; lọc danh sách theo cha.
- Giữ vị trí cuộn của issue cha khi Back (thân panel dựng lại theo `key`, cuộn về đầu như j/k).
- Báo (toast, chuông, chưa đọc) khi quan hệ đổi (054a Câu 2: không báo).
- Mục chuông, toast, deep link mở trong panel (giữ trang đầy đủ).
- Autolink `#123` trong body/comment (ADR-0014).
- Mọi thay đổi dữ liệu, route, phân loại phạm vi (thuộc 054a).

## Câu hỏi mở
(Câu 1–4 là quyết định sản phẩm epic chưa chốt; mỗi câu có phương án đề xuất, analyst không tự chốt. Câu 5–6 là quy trình.)
- [x] 1. **Esc / nút Đóng sau khi đã đi sâu bằng khối quan hệ làm gì?** Epic chỉ nói Back quay lại (theo lịch sử). **Đề xuất (a): Esc / Đóng luôn đóng hẳn panel về danh sách** (giữ bộ lọc hiện tại), Back sau đó về mục trước khi mở panel; Back trình duyệt mới đi lùi từng bước. Lý do: chữ "Esc: đóng" trên panel giữ đúng nghĩa; đã đi sâu 3 tầng không phải nhấn Esc 3 lần; khớp tinh thần 027 AC-8 / 112 ("đóng về danh sách"). Phương án (b): Esc / Đóng = Back (lùi một bước, về cha), như 027 "Esc/Back cùng một đường"; đơn giản hơn (không cần `history.go(-n)`), nhưng đóng panel ở độ sâu n cần n + 1 lần. AC-3 viết theo (a); chọn (b) thì sửa AC-3 và AC-12. **Chốt (GATE 1): theo đề xuất.**
- [x] 2. **Có nút "Quay lại" riêng trong panel không?** **Đề xuất: không.** Back trình duyệt (Alt+←, nút chuột) theo epic câu 8, cộng link cha ở đầu panel là đường đi lên. Phương án: nút "← Quay lại" ở thanh trên của panel, chỉ hiện khi độ sâu > 0, gọi `history.back()` (thêm một nút, một AC; ích lợi khi người dùng không quen Back trình duyệt trong app). **Chốt (GATE 1): theo đề xuất.**
- [x] 3. **Issue chưa tải nội dung (`issue-not-loaded`) có hiện link cha và danh sách con không?** **Đề xuất: có** (cả panel và trang đầy đủ). Lý do: 054a có quan hệ của issue chỉ có mốc, đa số issue trên board công ty là chỉ có mốc; không có link cha thì bấm vào một con chỉ có mốc là ngõ cụt (chỉ còn Back). Phương án: chỉ hiện ở issue đã tải nội dung (ít đụng trạng thái `not_loaded` hơn; AC-4 bỏ). **Chốt (GATE 1): theo đề xuất.**
- [x] 4. **Đang ở issue con (độ sâu > 0) mà bấm một dòng danh sách thì sao?** **Đề xuất: giữ `replace` của 112** (issue con bị thay bằng issue của dòng; Back về issue trước đó, vd. cha). Lý do: nhất quán "bấm dòng = đổi issue đang xem, không thêm lịch sử", không cần cơ chế mới. Phương án: bấm dòng đưa panel về độ sâu 0 (lùi về mục mở panel rồi `replace`): Back luôn đóng panel sau khi bấm dòng, nhưng thêm một đường `history.go(-n)` nữa. **Chốt (GATE 1): theo đề xuất.**
- [x] 5. **Cỡ / tách:** **Đề xuất: giữ một story, S–M, một lượt implementer.** Không tách lịch sử khỏi khối (không có giá trị riêng). **Chốt (GATE 1): theo đề xuất.**
- [x] 6. **Bỏ bước design?** **Đề xuất: không bỏ** (vị trí khối, thu gọn 55 con, thẻ ngoài board, copy các dòng đếm là quyết định nhìn thấy được và chặn AC-1, AC-7, AC-11). Có thể đặc tả bằng chữ không canvas như 118/120a/119 nếu orchestrator muốn nhanh. **Chốt (GATE 1): theo đề xuất.**

## Kế hoạch implement
(Implementer làm theo thứ tự sau khi 054a đã merge; mỗi bước một commit `feat(tracking): … (054b)`, giữ `pnpm verify` xanh. Không có bước domain/application/infrastructure/HTTP.)
1. **Hàm thuần + unit** (AC-12, AC-13): `issue-panel-nav.ts` thêm `push` + `issuePanelDepth`, `closeStrategy` theo độ sâu (giữ ca 112 xanh); hàm trình bày dòng / quyết định hiện khối (file mới trong `features/issue-reader`). Kiểm: `pnpm test apps/app/web/src/tools/translator/features/issue-reader`.
2. **Client + hook + change-feed** (D-1): `fetchIssueSubIssues`, kiểu theo 054a D-6, `useIssueSubIssues`, key vào `translator.issues`. Kiểm: unit `api.test.ts` (đường dẫn, 404) nếu có mẫu sẵn.
3. **Khối quan hệ trong ruột** (D-2, D-5, D-6, D-7): component dùng chung, nhận cách tạo link từ vỏ (panel: `issuePanelNav(..., { panelOpen: true, push: true })` qua `PanelRowLink` hoặc `Link`; trang đầy đủ: `Link` tới `/issues/$id`); hiện ở `ok` và `not_loaded` (theo Câu 3). Kiểm: e2e AC-1, AC-4, AC-5, AC-6, AC-7, AC-8, AC-10, AC-11.
4. **Đóng theo độ sâu + focus** (D-3, D-4): `useCloseIssuePanel` theo `closeStrategy` mới (`history.go`), focus vào gốc panel khi đổi issue bằng khối. Kiểm: e2e AC-2, AC-3, AC-9; hồi quy 027 AC-8/19/24, 112 AC-2/3/5/10, 008 AC-18/28.
5. **Tài liệu:** ADR-0025 "Sửa đổi 054b"; UL (Khối quan hệ, Thẻ ngoài board, sửa Panel issue / Trang issue); hướng dẫn tool translator (màn trang issue / panel: khối quan hệ, spec + e2e 054b); roadmap 054b ✅. Kiểm: `pnpm test` (kiểm đường dẫn docs).

### Bảng kiểm Windows (thủ công, không chặn merge; chỉ nhìn trên máy công ty, không gửi dữ liệu ra ngoài)
1. Mở panel của cha có nhiều con nhất: số con, thứ tự, con đã đóng, thẻ ngoài board khớp mục Sub-issues trên GitHub web (ghi khớp/không khớp, không chép title).
2. Bấm vào một con chỉ có mốc, bấm link cha, Back hai lần, Esc: đúng như AC-2/AC-3 trên trình duyệt đang dùng (Chrome/Edge).
3. Đăng nhập member chỉ xem board công ty: không thấy số/title của con trên board khác.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-17 | analyst: spec draft, 13 AC (11 e2e, 2 unit), Cần UI **có**. Web only, dùng nguyên JSON 054a D-6 (054a approved, chưa cài: 054b implement sau 054a). Cỡ S–M, một lượt. Không ADR mới (bổ sung ADR-0025 "Sửa đổi 054b" khi implement; 0059 không dùng). Không re-lock dự kiến; danh sách phải giữ xanh: 008 AC-18/28, 027 AC-8/15/19/24, 112 AC-2/3/5/10/16, 031 AC-10. 6 câu hỏi mở: Câu 1 Esc sau khi đi sâu (đề xuất đóng hẳn), Câu 2 nút Quay lại (đề xuất không), Câu 3 khối ở issue chưa tải (đề xuất có), Câu 4 bấm dòng khi ở con (đề xuất giữ `replace`), Câu 5 cỡ, Câu 6 không bỏ design. Rủi ro: `history.go(-n)` với route masking (Cần kiểm chứng), thứ tự `subIssues` chưa kiểm trên GHES |
| GATE 1 | 2026-12-17 | orchestrator tự duyệt (uỷ quyền) câu 1–6 theo mặc định analyst: Esc/Đóng sau khi đi sâu đóng hẳn panel về danh sách; không nút "Quay lại" riêng (Back trình duyệt + link cha); issue chưa tải nội dung vẫn hiện link cha và danh sách con; bấm dòng danh sách khi đang ở issue con giữ cách thay mục lịch sử của 112; một story S–M, một lượt; không bỏ design (đặc tả bằng chữ). Phạm vi member theo 054a Câu 1 = (C). Không re-lock dự kiến. Spec approved. |
