# 054b — Panel cha ↔ con sub-issue

- Trạng thái: done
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
| AC-14 | e2e | `e2e/specs/054b-sub-issue-panel.spec.ts` (thêm ở GATE 2; gherkin ở mục UI "AC đề xuất thêm cho e2e-writer") |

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
Không canvas (GATE 1, Câu 6): đặc tả bằng chữ như 118/120a/119. Hai phần tử mới trong ruột `IssueReader` (dùng chung panel và trang đầy đủ): dòng **Issue cha** ở đầu và khối **Sub-issue**. Chỉ token có sẵn (`--ink`, `--ink-muted`, `--ai`, `--surface-2`, `--border-subtle`, `--status-failed`, `--space-*`, `--radius-md`, `--measure`), không token mới. Primitive dùng lại: `StatusBadge` (`neutral`), `JaTag`, `Button` (`secondary`, `ghost`), `IconExternal`, `IconUser`, `IconWarn`, lớp `sr-only`, `t-meta`, `t-body`, `t-title-section`; panel dùng `PanelRowLink` + `issuePanelNav(..., { panelOpen: true, push: true })`, trang đầy đủ dùng `Link to="/issues/$id"`. Không primitive mới ở `shared/ui` (component khối nằm trong `features/issue-reader`, vd. `IssueRelations.tsx` + `.module.css`; tên do implementer chọn). Implementer chụp ảnh tự kiểm (sáng/tối; panel cạnh nhau 1280, trang đầy đủ 1440, cửa sổ 390).

**Giữ nguyên (không đổi chữ, testid, DOM):** mọi phần tử của ruột ở 008/011/026/027/106/112/116 (`issue-title-vi`, `issue-title-ja`, `issue-github-link`, `issue-refresh-error`, `issue-not-loaded` và hai câu của nó, `issue-load-error`, `issue-not-found`, `issue-closed`, `content*`, tiêu đề "Bình luận (n)", thanh trên của panel). Issue không có quan hệ (hoặc query quan hệ đang tải, lỗi khi tự cập nhật, 404) không thêm phần tử nào, kể cả phần tử focus được (112 AC-10, AC-8 của spec này). Không phần tử nào của hai khối mang `data-issue-id` (D-7).

**Quy tắc nhãn số (dùng chung cho cha và dòng con, hàm thuần AC-13):** `in_app` → `#n` khi `repo` trùng repo của issue đang xem (không phân biệt hoa thường), không thì `owner/repo#n`; `off_board` → **luôn** `owner/repo#n` (D-2 "số kèm repo"; dấu hiệu "ở chỗ khác"). Title: `in_app` có `titleTranslation` (kể cả `stale`) → chữ Việt `lang="vi"`; không thì `JaTag` + `titleSource` `lang="ja"`; `off_board` → `JaTag` + `title` `lang="ja"`. Repo của issue đang xem: `issue.repo` của trang (ở `not_loaded` cũng có; `null` → coi như khác repo, luôn `owner/repo#n`).

### UI-1. Dòng Issue cha (`issue-parent`)
**Khi nào:** `parent` khác `null`, ruột ở `ok` hoặc `not_loaded` (Câu 3), query quan hệ ở `ok` (kể cả đang có `refreshError`).

**Vị trí:**
- `ok`: phần tử **đầu tiên** của `header > .headMain`, trên `h1` (`issue-title-vi` hoặc `issue-title-ja`), ở cả hai chế độ "Chỉ tiếng Việt" / "Song song" (đầu trang không tách cột).
- `not_loaded`: ngay **trước** khối `issue-not-loaded` (anh em, không lồng vào `PageMessage`; `h1` "Issue chưa tải nội dung" và hai câu giữ nguyên), `margin: 0 0 var(--space-3)`.
- Panel và trang đầy đủ giống nhau (cùng ruột).

**Dáng:** `p.parent.t-meta data-testid="issue-parent" data-kind="in_app|off_board|hidden"`: một hàng `display: flex; align-items: baseline; gap: var(--space-2); min-width: 0; margin: 0`, chữ `--ink-muted`. Phần tử đầu: `span id=<useId> class="t-label"` "Issue cha" (`flex: none`).
- **`in_app`:** sau nhãn là link (`flex: 0 1 auto; min-width: 0`), chữ `--ai`, không gạch chân, hover gạch chân; trong link một `span` một dòng (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`) gồm nhãn số (`#1`) + khoảng trắng + title (quy tắc trên). `title` (tooltip) = title đầy đủ (Việt, xuống dòng, rồi Nhật khi có bản dịch). `aria-labelledby="<id nhãn> <id link>"` (tên truy cập "Issue cha #1 …").
  - Panel: `PanelRowLink data-testid="issue-parent-link" {...issuePanelNav(list, search hiện tại, parent.id, { panelOpen: true, push: true })}` (href mặt nạ `/issues/<id>`; Ctrl/Meta/Shift + bấm, chuột giữa mở tab mới ra trang đầy đủ như `issue-panel-full-page`). Không `panelCurrent`, không `aria-current`.
  - Trang đầy đủ: `Link data-testid="issue-parent-link" to="/issues/$id" params={{ id: parent.id }}` (push).
- **`off_board`:** sau nhãn là `a data-testid="issue-parent-github-link" href={url} target="_blank" rel="noopener noreferrer"` cùng dáng link trên, nội dung: `owner/repo#n` + title (`JaTag` + `lang="ja"`) + `IconExternal` (12px, `aria-hidden`) + `span.sr-only` " (mở GitHub ở tab mới)"; sau link `StatusBadge tone="neutral"` "Ngoài board" (`flex: none`). Không link trong app. `aria-labelledby` như trên (nhãn + link).
- **`hidden`:** sau nhãn là `span` "nằm ngoài phạm vi của bạn" (không link, không số, không title). Chữ đầy đủ của `p`: "Issue cha nằm ngoài phạm vi của bạn".
- Không hiện trạng thái mở/đóng hay Status của cha (ngoài AC; GATE 2 điểm 8).

### UI-2. Khối Sub-issue (`issue-sub-issues`)
**Khi nào:** `subIssues` khác `null` và `total > 0`, ruột ở `ok` hoặc `not_loaded`, query quan hệ ở `ok`.

**Vị trí (GATE 2 điểm 1):**
- `ok`: sau các khối không phải comment (title, body: `contents.filter(c => c.kind !== "comment")`), **trước** tiêu đề "Bình luận (n)" và các comment. Ở chế độ "Song song" khối không tách cột: nằm trọn chiều rộng ruột, `max-width: var(--measure)`.
- `not_loaded`: ngay sau khối `issue-not-loaded`.
- Như GitHub web (mục Sub-issues nằm dưới mô tả, trên hoạt động): đọc mô tả xong là thấy cây việc, comment dài không đẩy danh sách xuống cuối.

**Cấu trúc:**
```
section.subIssues data-testid="issue-sub-issues" aria-labelledby=<id h2>      (max-width: var(--measure))
  h2#<useId>.t-title-section tabIndex=-1   "Sub-issue (" span[data-testid=issue-sub-issues-total data-total=6]"6" ")"
  ul#<useId>.list                          (list-style none, margin/padding 0; không có khi items rỗng)
    li[data-testid=sub-issue-row] …        (UI-3, UI-4; theo đúng thứ tự `items`)
  Button ghost data-testid="issue-sub-issues-more"   (UI-5; chỉ khi items > 10)
  p.t-meta[data-testid=issue-sub-issues-hidden data-count=2]        "2 sub-issue ngoài phạm vi của bạn"
  p.t-meta[data-testid=issue-sub-issues-inaccessible data-count=1]  "1 sub-issue app không đọc được trên GitHub"
```
- `h2` cùng lớp `sectionTitle` với "Bình luận (n)" (`margin: var(--space-8) 0 var(--space-2)`; ở `not_loaded` `margin-top: var(--space-6)`). `tabIndex=-1` chỉ để nhận focus theo chương trình (UI-6), không vào thứ tự Tab. Số trong ngoặc = `total` (không phải `items.length`).
- Hai dòng đếm: `margin: var(--space-2) 0 0`, chữ `--ink-muted`, không link, không số issue/title/repo; chỉ hiện khi số > 0; luôn nằm **sau** nút thu gọn (không bị ẩn khi thu gọn). Thứ tự: `hidden` rồi `inaccessible`.
- `items` rỗng mà `total > 0` (vd. member: mọi con ngoài phạm vi): chỉ `h2` + dòng đếm, không `ul`.

### UI-3. Dòng con `in_app`
```
li.row[data-testid=sub-issue-row data-kind=in_app data-sub-issue-id=<id> data-closed=true|false data-loaded=true|false]
  <link data-testid="sub-issue-link" class="rowLink" title=<title đầy đủ>>
    span.line1
      span.ref.t-meta[data-testid=sub-issue-ref]   "#2" | "owner/repo#2"
      " "
      span.title[data-testid=sub-issue-title lang=vi|ja]   (JaTag trước khi là chữ Nhật)
    span.line2.t-meta                              (bỏ hẳn khi không có phần tử nào)
      StatusBadge neutral [data-testid=sub-issue-closed]      "Đã đóng"            (closed)
      StatusBadge neutral [data-testid=sub-issue-not-loaded]  "Chưa tải nội dung"  (!contentsLoaded)
      span.sr-only "Status " + span[data-testid=sub-issue-status]  "Doing"         (status ≠ null)
      span: IconUser 12px aria-hidden + span.sr-only "Giao cho " + span[data-testid=sub-issue-assignees] "alice, bob"  (assignees ≠ [])
```
- **Link = cả dòng** (D-2): panel `PanelRowLink {...issuePanelNav(list, search hiện tại, id, { panelOpen: true, push: true })}`, trang đầy đủ `Link to="/issues/$id"`; `href` = `/issues/<encodeURIComponent(id)>` ở cả hai. Không `aria-current`.
- `rowLink`: `display: flex; flex-direction: column; gap: 2px; min-height: 44px; padding: var(--space-2) var(--space-3); margin: 0 calc(-1 * var(--space-3)); border-radius: var(--radius-md); color: var(--ink); text-decoration: none`; hover nền `--surface-2` và gạch chân `.title`; focus theo vòng focus toàn cục (`--ai`). `li`: `border-bottom: 1px solid var(--border-subtle)` (trang trí, như dòng Inbox/Backlog).
- `line1`: `t-body`, tối đa **2 dòng** rồi "…" (`display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere`); `ref` chữ `--ink-muted` cùng dòng với title. `title` (tooltip của link) = title Việt + xuống dòng + title Nhật khi có bản dịch, không thì title Nhật.
- Dòng đã đóng: `.title` chữ `--ink-muted` (cộng nhãn "Đã đóng": trạng thái có chữ).
- `line2`: `display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-2); align-items: center`, chữ `--ink-muted`; `sub-issue-status`, `sub-issue-assignees` chữ `--ink`. `textContent` của `sub-issue-status` đúng bằng `status`; của `sub-issue-assignees` là các login nối ", " (không "@"); nhãn trình đọc màn hình nằm **ngoài** hai `span` này.
- Dòng mở không có nhãn "Mở" (như Inbox: chỉ issue đã đóng có nhãn; GATE 2 điểm 3). Không hiện `subIssueCount`, giờ, chưa đọc.
- Tên truy cập của link (đọc tự nhiên theo DOM): "#2 Tiêu đề B Status Doing Giao cho alice"; dòng chỉ có mốc đã đóng: "#3 JA … Đã đóng Chưa tải nội dung".

### UI-4. Thẻ ngoài board (`off_board`)
```
li.row[data-testid=sub-issue-row data-kind=off_board data-closed=true|false]      (không data-sub-issue-id, không data-loaded)
  a.rowLink[data-testid=sub-issue-github-link href=<url> target=_blank rel="noopener noreferrer" title=<title>]
    span.line1
      span.ref.t-meta[data-testid=sub-issue-ref]   "owner/repo#10"
      " " JaTag span.title[data-testid=sub-issue-title lang=ja]  <title>
      IconExternal 12px aria-hidden   span.sr-only " (mở GitHub ở tab mới)"
    span.line2.t-meta
      StatusBadge neutral [data-testid=sub-issue-off-board]  "Ngoài board"
      StatusBadge neutral [data-testid=sub-issue-closed]     "Đã đóng"      (closed)
```
- Cùng dáng `rowLink` với dòng `in_app` (cùng hàng, cùng nhịp), khác ở: nhãn "Ngoài board" luôn có, biểu tượng mở ngoài như `issue-github-link`, nhãn số luôn kèm repo. Không link trong app, không nút nào ("Tải nội dung", "Dịch ngay", hay khác; epic: không tải, không dịch), không Status/assignee (dữ liệu cũng không có).

### UI-5. Thu gọn khi nhiều con (GATE 2 điểm 2)
- `items.length ≤ 10`: hiện hết, không nút.
- `items.length > 10`: **mặc định thu gọn**, hiện 10 dòng đầu (theo thứ tự `items`), sau `ul` là `Button variant="ghost" data-testid="issue-sub-issues-more" aria-expanded="false" aria-controls=<id ul>` "Hiện thêm {k} sub-issue" (`k = items.length − 10`). Bấm: hiện hết, nút thành "Thu gọn" (`aria-expanded="true"`), **focus chuyển vào link của dòng thứ 11** (dòng đầu vừa hiện). Bấm "Thu gọn": về 10 dòng, focus ở lại nút.
- Trạng thái mở/thu là state UI của khối, không lưu; đổi issue (thân panel dựng lại theo `key`, trang đầy đủ dựng lại theo `key`) hay Back về issue → về thu gọn. Tự cập nhật (change-feed) giữ trạng thái đang mở; `k` tính lại theo `items` mới; số dòng xuống ≤ 10 thì nút mất (focus đang ở nút → vào `h2` của khối).
- 55 con, thu gọn: khối ≈ 10 × 52px + tiêu đề + nút; mở hết ≈ 2.900px trong thân panel cuộn dọc (không cuộn ngang).

### UI-6. Tải, lỗi, rỗng của query quan hệ
| Trạng thái query (`useIssueSubIssues`) | Hiện gì |
|---|---|
| `loading` (lần đầu, hoặc sau "Thử lại") | **Không hiện gì** (không skeleton, không `aria-busy`; GATE 2 điểm 4). Khi dữ liệu tới, dòng cha chèn trên `h1` và khối chèn trước "Bình luận". Ngoại lệ: sau khi bấm "Thử lại" của khối, dòng lỗi ở lại với nút đang bận (dưới). |
| `ok`, `parent = null` và (`subIssues = null` hoặc `total = 0`) | Không gì (AC-8). |
| `ok` + `refreshError` | Giữ dữ liệu cũ, không báo riêng (trang đã có `issue-refresh-error` khi trang cũng lỗi). |
| `not_found` (404) | Không gì (trang thường cũng ra `not_found`). |
| `error` (lần đầu) | Dòng `issue-relations-error` ở **chỗ của khối Sub-issue** (UI-2: trước "Bình luận"; ở `not_loaded` sau `issue-not-loaded`). Không có dòng cha (chưa biết). |

**`issue-relations-error`:** `div.relError data-testid="issue-relations-error"` (`display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin: var(--space-6) 0 0; max-width: var(--measure)`) gồm:
- `p.t-meta role="status"` (`margin: 0`, chữ `--status-failed`, `display: flex; gap: var(--space-2); align-items: flex-start`): `IconWarn` (`aria-hidden`, `flex: none`, `margin-top: 3px`) + "Không tải được issue cha và sub-issue." (`role="status"` lịch sự; không `role="alert"`, không dùng `Notice`/`issue-load-error`, D-6).
- `Button variant="secondary"` "Thử lại" (anh em sau `p`, ngoài vùng `status`) gọi `retry` của hook. Đang thử lại: dòng lỗi **ở lại**, nút `aria-disabled="true"` + `aria-busy="true"` (không dùng `disabled` vì nút `disabled` mất focus; bấm lặp bị chặn trong handler), chữ "Đang thử lại…" (giữ focus, không để focus rơi về `body`). Kết quả: lỗi lại → như cũ (nút "Thử lại"); thành công → dòng lỗi mất, khối/dòng cha hiện; nếu focus đang ở nút thì chuyển vào `h2` của khối Sub-issue, không có khối thì vào link cha (`issue-parent-link` / `issue-parent-github-link`), không có gì thì vào gốc panel (panel) hoặc `main` (trang đầy đủ).
- Tải song song với trang (gợi ý cho implementer, GATE 2 điểm 5): hook bật ngay khi ruột dựng (không chờ trang tải xong, tránh thêm một vòng chờ trước khi dòng cha hiện), nhưng chỉ render ở `ok` / `not_loaded`. Nút "Thử lại" của `issue-load-error` gọi cả `retry` của query quan hệ khi query đó đang `error` (008 AC-18 chặn `**/api/issues/**` từ đầu: sau khi bỏ chặn và bấm "Thử lại" của trang, khối quan hệ cũng tải lại, không kẹt dòng `issue-relations-error`).

### UI-7. Bố cục theo bề rộng (không cuộn ngang)
- Thân panel cạnh nhau ở 1280 (≈ 660px, nội dung ≈ 612px sau `padding: var(--space-6)`), panel phủ / trang đầy đủ 1440 (khối `max-width: var(--measure)`), cửa sổ 390 (nội dung ≈ 358px sau `padding: var(--space-4)`): **cùng một bố cục** (hai hàng mỗi dòng), không media query riêng cho khối.
- Chống tràn: mọi flex con có `min-width: 0`; `line1` xuống dòng (`overflow-wrap: anywhere`, tối đa 2 dòng) nên nhãn `owner/repo#n` dài cũng không đẩy rộng; `line2` `flex-wrap`; dòng cha một hàng, link co (`min-width: 0`) với "…" (nhãn "Issue cha" và nhãn "Ngoài board" không co). Không phần tử nào có bề rộng cố định. Đủ để `scrollWidth ≤ clientWidth` của `.body` panel (AC-11; `overflow-x: hidden` của `.body` không được dùng để giấu tràn).
- `StatusBadge` giữ `white-space: nowrap` (nhãn dài nhất "Chưa tải nội dung" ≈ 120px < 358px).

### UI-8. Focus và bàn phím
- Mỗi dòng con / link cha là **một** điểm Tab (không phần tử focus được lồng trong link). Thứ tự Tab theo DOM: link cha (đầu ruột) → … nội dung … → các dòng con → nút thu gọn → (dòng đếm không focus được).
- Bấm link cha / dòng con trong panel: thân panel dựng lại theo `key` → focus vào gốc panel (D-4, `focusPanelOnIssueChange`); implementer bảo đảm cả khi link bị gỡ trước/sau render. Trang đầy đủ: như điều hướng trang hiện có.
- j/k và Esc giữ nguyên hành vi 027/112 khi focus ở dòng con (j/k đi theo danh sách nền; Esc đóng hẳn theo Câu 1). Enter trên link = bấm.

### Copy (chính xác)
| Chỗ | Chữ |
|---|---|
| Nhãn dòng cha (`issue-parent`, `span.t-label`) | "Issue cha" |
| Cha ngoài phạm vi (`data-kind="hidden"`) | "nằm ngoài phạm vi của bạn" (cả `p`: "Issue cha nằm ngoài phạm vi của bạn") |
| Nhãn ngoài board (cha và thẻ con) | "Ngoài board" |
| Trình đọc màn hình, link GitHub (cha ngoài board, thẻ con) | " (mở GitHub ở tab mới)" (`sr-only`) |
| Tiêu đề khối | "Sub-issue ({total})" |
| Nhãn dòng đã đóng | "Đã đóng" |
| Nhãn dòng chỉ có mốc | "Chưa tải nội dung" |
| Trình đọc màn hình trước Status / assignee | "Status " / "Giao cho " (`sr-only`) |
| Dòng đếm ngoài phạm vi | "{hidden} sub-issue ngoài phạm vi của bạn" |
| Dòng đếm không đọc được | "{inaccessible} sub-issue app không đọc được trên GitHub" |
| Nút thu gọn | "Hiện thêm {k} sub-issue" / "Thu gọn" |
| Lỗi tải | "Không tải được issue cha và sub-issue." |
| Nút lỗi | "Thử lại" / đang gửi "Đang thử lại…" |

Copy member như admin (không lệnh vận hành, không tên máy chủ). Không câu nào nêu số/title/repo của phần bị ẩn.

### data-testid và thuộc tính
- Mới: `issue-parent` (`data-kind="in_app|off_board|hidden"`), `issue-parent-link`, `issue-parent-github-link`, `issue-sub-issues`, `issue-sub-issues-total` (`data-total`, chữ = số), `sub-issue-row` (`data-kind="in_app|off_board"`, `data-closed`, `data-loaded` chỉ `in_app`, `data-sub-issue-id` chỉ `in_app`), `sub-issue-link`, `sub-issue-github-link`, `sub-issue-ref`, `sub-issue-title`, `sub-issue-status`, `sub-issue-assignees`, `sub-issue-closed`, `sub-issue-not-loaded`, `sub-issue-off-board`, `issue-sub-issues-more` (`aria-expanded`), `issue-sub-issues-hidden` (`data-count`), `issue-sub-issues-inaccessible` (`data-count`), `issue-relations-error`.
- Ngoài D-7 (designer thêm, GATE 2 điểm 8): `sub-issue-ref`, `sub-issue-title`, `sub-issue-closed`, `sub-issue-not-loaded`, `sub-issue-off-board`, `issue-sub-issues-more`, `data-total`, `data-count`.
- Không đổi testid cũ nào. Không testid mới bắt đầu bằng `issue-panel` (027/112 dùng tiền tố đó cho thanh trên) hay `issue-row` (Inbox).

### A11y
- Trạng thái luôn có chữ ("Đã đóng", "Chưa tải nội dung", "Ngoài board", "nằm ngoài phạm vi của bạn"), không chỉ màu; dòng đã đóng thêm `--ink-muted` cho title (phụ trợ).
- Tương phản: `--ink`/`--ink-muted`/`--ai` trên `--bg` và `--surface-2` (hover), `--status-paused` trên `--surface-2` (nhãn `neutral`), `--status-failed` trên `--bg`: các cặp sẵn có, đạt 4.5:1 cả hai theme theo design-tokens.md.
- `section` có `aria-labelledby` trỏ `h2`; `ul` là danh sách thật (trình đọc màn hình báo số mục); nút thu gọn có `aria-expanded` + `aria-controls`.
- Link mở tab mới có chữ ẩn " (mở GitHub ở tab mới)"; link trong app không có.
- Dòng cha: tên truy cập gồm nhãn "Issue cha" (`aria-labelledby` nhãn + link).
- Dòng lỗi `role="status"` (lịch sự), nút nằm ngoài vùng `status`.
- `lang` đúng cho từng title (`vi` / `ja`), `JaTag` trước chữ Nhật như danh sách.

### AC-14 (thêm ở GATE 2 điểm 2; trước là đề xuất của designer)
```gherkin
Scenario: AC-14 Nhiều sub-issue: thu gọn 10 dòng, Hiện thêm, Thu gọn
  Given P1 có issue G (#30, đã tải nội dung) với 12 con trên P1 (#31…#42, chỉ có mốc) theo thứ tự; admin mở panel G từ Inbox
  Then `issue-sub-issues-total` cho biết 12; có đúng 10 `sub-issue-row` (#31…#40)
  And `issue-sub-issues-more` có chữ "Hiện thêm 2 sub-issue", `aria-expanded="false"`
  When bấm `issue-sub-issues-more`
  Then có 12 `sub-issue-row`; nút có chữ "Thu gọn", `aria-expanded="true"`; focus ở `sub-issue-link` của #41
  When bấm `issue-sub-issues-more`
  Then có 10 `sub-issue-row`; focus ở `issue-sub-issues-more`
```
Ghi chú với AC đã có (không đổi AC, chỉ làm rõ): AC-1 "dòng X hiện số #10": theo quy tắc nhãn số, thẻ ngoài board hiện "fake/repo#10" (chứa "#10"; e2e dùng `toContainText`). AC-13 nên thêm ca: `off_board` luôn `owner/repo#n` (cùng repo vẫn kèm repo). AC-1 `sub-issue-status` "Doing" và `sub-issue-assignees` chứa "alice": `textContent` đúng như mục UI-3. AC-10 "có nút Thử lại": nút nằm trong `issue-relations-error`.

### e2e đã khoá (rà lúc design, chỉ báo)
Không file nào đỏ theo giao diện ở trên: mọi dữ liệu e2e đã khoá không có quan hệ (sau 054a: `subIssues` `{ total: 0 }` hoặc `null`, `parent: null`) nên hai khối không thêm DOM. Đã rà: `008…:330–343` (AC-13 `issue-not-loaded`: `getByRole("heading", level 1)` trong hộp, `issue-github-link` = 0: dòng cha dùng testid riêng và nằm ngoài hộp), `008…:394–405` (AC-18: chặn `**/api/issues/**` từ đầu; nút "Thử lại" lấy trong `issue-load-error`; UI-6 thử lại cả query quan hệ), `008…:545–561` (AC-28: lỗi khi tự cập nhật của quan hệ không hiện gì; `issue-load-error` = 0), `008…:642` (vị trí title so với sidebar: không đổi khi không có cha), `027…:395–415` (AC-15 chặn đúng `/api/issues/I_A`, không khớp `/sub-issues`), `027…:606–650` (bề rộng/scrollWidth panel), `027` AC-8/19/24, `112…:492–510` (AC-10 Tab ≤ 40: không thêm điểm Tab khi không quan hệ), `112` AC-2/3/5, `011…:338`, `105…:291` (`issue-not-loaded`), `026` (cột Việt rộng: khối nằm ngoài lưới cột), `031…:135–150` (member: route quan hệ là `read`, không 403), `106…:287`, `116…:348–361`, `:608` (ghi 403 / thân response: thân quan hệ không có bí mật, không 403), `061…:64` (chỉ đếm API vận hành). Không re-lock.

### Cần duyệt ở GATE 2 (kèm mặc định đề xuất)
1. **Vị trí khối Sub-issue:** mặc định **sau mô tả, trước "Bình luận"** (như GitHub web); `not_loaded`: sau `issue-not-loaded`. Phương án: ngay dưới đầu trang (trên các Notice và mô tả; cây việc thấy đầu tiên nhưng đẩy mô tả xuống), hoặc cuối trang sau comment.
2. **Thu gọn:** mặc định **> 10 con thì hiện 10 + "Hiện thêm {k} sub-issue" / "Thu gọn"**, focus vào dòng 11 khi mở; thêm AC-14 (ở trên). Phương án: không thu gọn (55 dòng ≈ 2.900px, không AC mới).
3. **Mở/đóng của dòng con:** mặc định **chỉ nhãn "Đã đóng"** (như Inbox) + title `--ink-muted`; dòng mở không nhãn. Phương án: nhãn "Đang mở" cho mọi dòng mở (rõ hơn, ồn hơn trên 55 dòng).
4. **Đang tải quan hệ:** mặc định **không giữ chỗ** (issue không quan hệ trông như hôm nay; dòng cha chèn trên title khi tải xong, app local nên nhanh). Phương án: một dòng skeleton (nhấp nháy rồi mất ở mọi issue không quan hệ).
5. **Tải song song + "Thử lại" của trang thử lại cả quan hệ** (UI-6). Phương án: chỉ bật query khi trang đã `ok`/`not_loaded` (đơn giản hơn, dòng cha hiện chậm thêm một vòng).
6. **Title dòng con tối đa 2 dòng, link cha 1 dòng "…"** (tooltip có title đầy đủ). Phương án: dòng con 1 dòng như Inbox (ở 390 còn ≈ 40 ký tự).
7. **Nhãn số thẻ ngoài board luôn kèm repo** (theo D-2), khác dòng `in_app` (`#n` khi cùng repo). Phương án: một quy tắc cho cả hai (`#10` khi cùng repo).
8. **Ngoài AC (giữ hoặc bỏ từng mục):** testid `sub-issue-ref`, `sub-issue-title`, `sub-issue-closed`, `sub-issue-not-loaded`, `sub-issue-off-board`, `issue-sub-issues-more`, `data-total`, `data-count`; chữ ẩn "Status " / "Giao cho " / " (mở GitHub ở tab mới)"; `IconUser` trước assignee; tooltip `title`; giữ focus khi "Đang thử lại…" và chuyển focus sau khi thành công; title muted ở dòng đã đóng; không hiện mở/đóng của cha (dữ liệu có `closed`, chưa dùng).
9. **Tiêu đề "Sub-issue ({total})"** giữ thuật ngữ GitHub (như epic, roadmap). Phương án: "Việc con ({total})".

Không tự kiểm được (user/implementer xem ảnh): (a) render thật của dòng cha trên `h1` ở hai chế độ xem và trên `issue-not-loaded`; (b) nhịp hai hàng của dòng con và thẻ ngoài board ở 612px và 358px, sáng/tối; (c) cú nhảy bố cục khi dòng cha chèn trên title sau khi query quan hệ xong (điểm 4); (d) `-webkit-line-clamp` với `JaTag` inline trong Chrome/Edge trên Windows.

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
| 2 Design | 2026-12-17 | designer (đặc tả bằng chữ, không canvas): UI-1…UI-8. Dòng "Issue cha" đầu ruột (trên `h1`; ở `not_loaded` trước `issue-not-loaded`), ba dạng `in_app` / `off_board` (link GitHub + "Ngoài board") / `hidden`; khối "Sub-issue ({total})" sau mô tả, trước "Bình luận" (`not_loaded`: sau `issue-not-loaded`), dòng con hai hàng (số + title ≤ 2 dòng; "Đã đóng", "Chưa tải nội dung", Status, assignee), thẻ ngoài board cùng dáng + "Ngoài board" + mở tab mới, hai dòng đếm sau danh sách; > 10 con thu gọn 10 + "Hiện thêm {k} sub-issue"; tải: không giữ chỗ; lỗi lần đầu: `issue-relations-error` + "Thử lại" ở chỗ của khối; không cuộn ngang ở 612/358px. Token sẵn có, không primitive mới. Testid mới 19 (6 ngoài D-7, cộng `data-total`, `data-count`). Đề xuất AC-14 (thu gọn). e2e đã khoá: không đỏ, không re-lock. GATE 2: 9 điểm |
| GATE 2 | 2026-12-17 | orchestrator tự duyệt (uỷ quyền) điểm 1–9 theo mặc định designer: khối sau mô tả, trước Bình luận; thu gọn khi > 10 con, thêm AC-14 (e2e) vào mục AC; chỉ dòng đã đóng có nhãn; không giữ chỗ khi đang tải; tải quan hệ song song, "Thử lại" của trang thử lại cả quan hệ; title con 2 dòng, link cha 1 dòng; thẻ ngoài board luôn kèm repo (AC-13 thêm ca này); nhận chi tiết ngoài AC; tiêu đề "Sub-issue ({total})". Không re-lock. Cần người nhìn ảnh 4 chỗ (bảng kiểm Windows). |
| 3 e2e | 2026-12-22 | e2e-writer: `e2e/specs/054b-sub-issue-panel.spec.ts`, 12 test (AC-1…AC-11, AC-14, mỗi AC một test), chỉ tương tác như người dùng (testid/copy theo UI-1…UI-8 + bảng Copy; quan sát response `/sub-issues` 200 ở AC-8, chặn `**/api/issues/*/sub-issues` ở AC-10, không gọi API). Dữ liệu: harness sẵn có của 054a (`SeedIssue.subIssues`, `onBoard: false`, cha ngoài board X khai `subIssues: [E]`), `setProjects([P1, P2])`; lấy mốc lúc NOW (C, D, 12 con của G, X, Y, Q, S chỉ có mốc), phát hiện + dịch A, B, E, R, F, G lúc NOW_1 (`setTranslationOutputs`, như 112). AC-1 nhãn số thẻ ngoài board theo GATE 2 điểm 7 (`fake/repo#10`, khẳng định `toContainText("#10")`). Không harness mới. Rà e2e đã khoá: 008 AC-13/18/28, 027 AC-8/15/19/23/24, 112 AC-2/3/5/10, 031 AC-10, 052 (đếm request `/api/issues…` chỉ ở Inbox), 103/106/111/116/117/118/119 (ghi 403 / thân JSON): không thấy test nào đỏ do 054b (issue không quan hệ không thêm DOM) → không re-lock. Không `e2e:lock`. Chỉ kiểm được tsc strict riêng file + `playwright test --list` (không có trình duyệt Playwright trên máy); đỏ mong đợi khi chạy: không thấy `issue-sub-issues`/`issue-parent`/`issue-relations-error` (tính năng chưa có). |
| 4–5 Implement + verify | 2026-12-22 | implementer (một lượt, web only; server/route 054a không đổi): `7e5f0a1` `issuePanelNav` `{ panelOpen, push }` + `issuePanelDepth`, `closeStrategy` → `{ back, steps }` / `{ replace, backFirst }`, `useCloseIssuePanel` dùng `history.go(-n)` và chờ history báo trước khi `replace` (AC-12); `611c98e` `fetchIssueSubIssues` + `useIssueSubIssues` + key `["translator","issue-sub-issues"]` vào `translator.issues`; `26f8e8c` hàm thuần `issue-relations.ts` (AC-13, gồm ca thẻ ngoài board luôn `owner/repo#n`; thu gọn > 10); `4f58294` `IssueRelations.tsx` (dòng cha, khối Sub-issue, thẻ ngoài board, dòng đếm, thu gọn, `issue-relations-error`), `use-issue-relations.ts`, `issue-links.tsx` (panel `panelIssueLink(list)`, trang đầy đủ `PageIssueLink`), nối vào `IssueReader` (ok + `not_loaded`), "Thử lại" của `issue-load-error` thử lại cả quan hệ; docs (ADR-0025 "Sửa đổi 054b", UL Khối quan hệ / Thẻ ngoài board / Trang issue / Panel issue, hướng dẫn tool translator, `apps/app/web/CLAUDE.md`). Lệch nhỏ: nút "Thử lại" đang bận dùng `aria-disabled` + `aria-busy` thay `disabled` để giữ focus (tiền lệ `InterestControl`, `RowPinButton`); mục không cờ (URL gõ `/?issue=X`) đã đi sâu thì Đóng vẫn `replace` tại chỗ (theo chữ D-3/AC-12). `pnpm typecheck`, `pnpm test` (499 file), `pnpm e2e:lock:check` xanh. Không chạy được e2e và không chụp ảnh tự kiểm (máy không có trình duyệt Playwright); e2e 054b + hồi quy 008/027/112/031 chỉ rà bằng đọc. Roadmap ✅ để orchestrator. |
| 6 Review + 7 Đóng | 2026-12-22 | reviewer APPROVE (HEAD f6aaec6; lịch sử panel đọc mã TanStack đã cài). Chấp nhận 3 lệch implementer báo (nút Thử lại `aria-disabled` + `aria-busy` thay `disabled` để giữ focus, đã sửa chữ UI-6; mục không cờ đi sâu thì Đóng `replace` tại chỗ đúng D-3/AC-12; gộp commit). Should-fix: `closingRef` kẹt khi lùi lịch sử không thành hoặc `popstate` tới muộn hơn bản dự phòng (đã sửa 6bfda81). PR #39 xung đột với main ở roadmap nên CI không chạy: đã gộp main (4cef0e1), CI xanh cả e2e trên 4cef0e1 (gồm 12 test 054b và 008/027/112/031). Nit để lại: nút `aria-disabled` chưa có kiểu mờ chung (`Button.module.css` chỉ có `:disabled`; đổi chung ảnh hưởng InterestControl, RowPinButton); focus về `h2` khi khối tự thu còn ≤ 10 con dựa vào `onBlur` lúc gỡ nút (chưa kiểm tay); ca không cờ có thể lùi `backFirst` nếu sửa D-3. |
