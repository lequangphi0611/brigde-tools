# 107 — Inbox tab "Liên quan tới tôi" / "Tất cả"

- Trạng thái: done
- Tool: translator (read model `queries/issue-list.ts`, route `GET /api/issues` trong `http/translator-api.ts`; web `features/inbox`). Không chạm Identity & Access (chỉ dùng `githubIdentityOf` đã có của 104), không chạm shell
- Context: **Tracking** (read model Inbox, ADR-0013/ADR-0024; dùng lại `keepRelevant` của 105/106, ADR-0050). **Không** đổi domain, port, event, migration, harness
- Cần UI: **có** (thanh tab mới trên Inbox cho người đã khớp, trạng thái rỗng riêng của tab Liên quan). Đề xuất **có bước design ngắn** (Câu hỏi 8)

> **Nguồn:** dòng 107 của `docs/product/roadmap.md` ("Inbox tab "Liên quan tới tôi" / "Tất cả", mặc định Liên quan; người chưa khớp chỉ thấy Tất cả"); epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 (6) ("**Inbox** mặc định tab "Liên quan tới tôi" cho mọi người, có tab "Tất cả"; người chưa khớp GitHub chỉ thấy "Tất cả""), GATE 3 (1) (liên quan = đang assign cho tôi ∨ đang Quan tâm), mục 4 dòng "Inbox" (cột "Để sau": **bộ đếm theo tab trên `/projects`**), mục 8 dòng 107 ("không có thanh tab: giữ DOM cũ; lọc phía server trước trần 100, kết hợp lọc trạng thái + tìm của 010, project đang xem của 048, nhóm ngày của 108"), M2 ("Cổng dùng thật … Kết quả quyết định có chỉnh định nghĩa ở `/roadmap replan` trước 107/111 không"), M3, Phản biện 6, "Đề xuất thuật ngữ" (`view=relevant | all`). Campaign `relevant-inbox`: re-lock được uỷ chỉ gồm 031 AC-9/10/11/16, 052 AC-6, 010, 048, 027 AC-7/AC-22. Spec không đổi quyết định đã chốt trong epic.
>
> **Đã đọc (2026-12-15):** `CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/campaigns/relevant-inbox.md`, epic relevant-inbox (toàn bộ), roadmap dòng 014, 103–112, spec 105 (toàn bộ), 106 (đầu + e2e), 108 (toàn bộ), 112 (đầu, Phản biện 8, 13), 027 (Phản biện 9, AC-21), ADR-0050 (cả Bổ sung 109/106), UL dòng Inbox/Nhóm ngày/Lọc trạng thái/Tìm issue/Liên quan tới tôi/Panel issue, `bounded-contexts/tracking.md` mục read model Inbox; mã `queries/issue-list.ts`, `contexts/tracking/application/relevant-issues.ts` (`keepRelevant`, `relevanceReasonsOf`), `sqlite-tracking-repository.ts` (`getAssigneeSets`, `listRelevanceContents`, `getManualInterests`: chia lô 500), `http/translator-api.ts` (`relevantLoginOf`, route `/api/issues`, `/api/issues/:id`), `shared/github-identity.ts`, `identity-access/application/github-login.ts` (tra lười, chờ ≤ 5 giây, dùng chung lần tra đang chạy), `identity-access/domain/github-login.ts` (`checkDue`: 24 giờ / 10 phút); web `features/inbox/{InboxPage.tsx,InboxFilters.tsx,api.ts,use-issue-list.ts,inbox-search.ts,IssueRow.tsx}`, `routes.ts` (`inboxSearch`), `issue-reader/{issue-sequence.ts,issue-panel-nav.ts}`, `features/unread/api.ts`, `shared/api/change-feed/topics.ts`, `viewing-project/use-viewing-project.ts`; e2e đã khoá `104`, `105`, `106`, `108`, `109` (mọi chỗ đọc `issue-row`), grep `Tất cả` trên `e2e/specs/` (không spec nào dùng chữ này làm locator).

## User story
Là admin hoặc member có translator đã khớp GitHub login, tôi muốn Inbox mở ra ở tab "Liên quan tới tôi" (chỉ issue đang assign cho tôi hoặc tôi đang Quan tâm) và chuyển được sang tab "Tất cả", để đọc việc của mình trước mà không lướt qua issue của người khác, vẫn xem được toàn board khi cần.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 105 đã chốt Inbox **không lọc** (105 D-6, Câu hỏi 7) và để tab cho 107; 108 đã dựng `groupInboxRows` áp lên "bất kỳ danh sách nào server trả" (108 Phản biện 8). 107 chỉ thêm một bộ lọc server-side dùng lại `keepRelevant` (cùng định nghĩa với chuông, ADR-0050) và một thanh tab. Không thêm: bộ đếm theo tab trên `/projects` (epic mục 4: "Để sau"; spec 105 mục Ngoài phạm vi ghi "lọc `/projects` (107)" là lệch với epic, theo epic: Câu hỏi 4), Ghim (111), lọc Backlog.
2. **Re-lock ngoài danh sách là KHÔNG tránh được nếu giữ quyết định epic (6): CHẶN.** Epic mục 8 dự đoán "giữ "chưa khớp = chỉ Tất cả" thì có thể không re-lock" — đúng với mọi e2e của người **chưa khớp** (006b, 008, 010, 027, 031, 048, 103, 108, smoke…), nhưng epic viết trước khi có e2e của người **đã khớp**. Các e2e đã khoá 105, 106, 109 mở `/` với `fake-user`/member **đã khớp** rồi đọc dòng Inbox của issue **không liên quan** (dùng làm dữ kiện "Inbox không lọc", hoặc chỉ để chờ trang tải). Mặc định tab Liên quan thì các dòng đó biến mất → 12 test đỏ (bảng "Re-lock e2e đã khoá"). 105, 106, 109 **không** trong danh sách uỷ. Chỉ có hai đường: (a) giữ epic (6), user duyệt re-lock tối thiểu (đổi `page.goto("/")` thành `"/?view=all"` trước các dòng đó, không đổi ý của test); (b) mặc định tab **Tất cả** cho mọi người — không re-lock nhưng **đổi quyết định đã chốt** (6) (ngoài quyền uỷ của campaign). Khuyến nghị (a): AC-15 của 105 tên "Inbox không lọc" khoá đúng hành vi mà 105 cố ý để 107 đổi. Câu hỏi 1, cần user.
3. **Lọc phía server, trước trần 100, cùng snapshot** (epic dòng 107). Thứ tự trong `IssueListQuery.list`: project đang xem (048) → tìm (010) → **liên quan** → `counts` → lọc trạng thái → sắp → trần 100 → `nextOmittedUpdatedAt` (108). Đặt sau tìm (tìm cần title của mọi issue trong project, đã đọc sẵn; liên quan đọc thêm tập assignee, bản ghi tay, siêu dữ liệu content) và **trước** `counts` để số trên nút Mở/Đóng (010) khớp danh sách của tab. `matchedByNumber` và nhóm "Khớp số issue" (108) giữ nguyên, chỉ trên dòng liên quan.
4. **Người xem nào được lọc: theo `GitHubIdentity` của chính người gọi**, như chuông (105) và trang issue (106). Route `GET /api/issues` thành `async`, gọi `githubIdentityOf(c)`; lỗi tra coi như chưa khớp (Inbox không hỏng vì Identity, như 106). Hệ quả: khi tới hạn tra (24 giờ với kết quả `matched`/`not_found`, 10 phút với `unchecked`, ADR-0049) lần tải Inbox đó chờ tối đa 5 giây — cùng lần tra với chuông (dùng chung lần tra đang chạy theo (tài khoản, khoá login)), nên không thêm lần gọi `gh`. E2E 104 AC-11 đếm số lần tra (`gitHubUserLookups() = 1`): Inbox chỉ đọc kết quả đã lưu khi chưa tới hạn → không đổi (đã soát). Phương án không chờ (đọc kết quả đã lưu, không tra) cần thêm API ở Identity: Câu hỏi 6.
5. **Tab là một bộ lọc trên URL, như `state`** (010, 048). `/?view=all` = tab Tất cả; vắng = mặc định (Liên quan khi đã khớp) nên URL `/` của các e2e khoá `/\/$/` (006b, 013b, 022) không đổi. Back/F5/mở panel (panel giữ search, `issuePanelNav`) giữ tab. Đổi tab đi qua đúng đường `go()` của lọc trạng thái (`push`, giữ `state` và `q`), nên khi 112 đổi `go()` (giữ panel khi đổi lọc, 112 D-4) tab tự theo. Đổi project đang xem bằng ô sidebar giữ search của Inbox (048 AC-9) → giữ tab. Lưu tab theo người ở server: không (Câu hỏi 3).
6. **Người chưa khớp: DOM giữ nguyên từng phần tử.** Thanh tab chỉ vẽ khi server báo người xem đã khớp (`relevantTab = true`), không theo URL. Chưa khớp mà URL có `view` → server bỏ qua (không 400 với giá trị hợp lệ), trả như hôm nay. Lý do: giữ mọi e2e đã khoá của người chưa khớp (epic Phản biện 6) và không để link `/?view=all` gửi cho đồng nghiệp chưa khớp hiện ra trang lỗi.
7. **Trùng chữ "Tất cả".** Thanh lọc trạng thái (010) đã có nút "Tất cả" (`inbox-state-all`), trạng thái không kết quả có nút "Xem Tất cả" (`inbox-no-results-show-all`, nghĩa là `state=all`). Tab epic đặt tên "Tất cả" (Nhật ký (6)) → hai control cùng chữ trên một màn với nghĩa khác (mọi issue vs Mở + Đóng). Không đổi tên tab (quyết định epic); giảm nhầm bằng vai trò khác (`role="tab"` trong `tablist` có tên, khác `button` trong nhóm "Trạng thái"), vị trí khác (designer), và trạng thái rỗng của tab Liên quan dùng chữ "tab Tất cả" thay vì "Xem Tất cả". Không e2e đã khoá nào dùng chữ "Tất cả" làm locator (đã grep). Designer chốt (Câu hỏi 8).
8. **Tab Liên quan rỗng khác Inbox rỗng.** Hôm nay `listKind` = `empty` khi không tìm và `counts` = 0 → "Chưa có issue nào. Issue sẽ hiện ở đây khi app tải nội dung…" (008/010 khoá chữ này) — sai nghĩa ở tab Liên quan (project có issue nhưng không cái nào liên quan). Thêm loại `relevant-empty` với câu riêng và lối sang tab Tất cả (D-5). Tab Tất cả giữ `empty` như cũ.
9. **Issue rời tab khi đang mở panel.** Bỏ quan tâm trong panel (106) → route `self` phát mọi chủ đề translator tới kết nối của người gọi (052 D-3) → Inbox tải lại, dòng rời tab Liên quan; bỏ assign trên GitHub cũng vậy (`translator.issues`, 105 D-8). Panel vẫn hiện issue đó; j/k **không làm gì** vì issue không còn trong dãy — đúng quy tắc đã khoá 027 AC-21 (issue rời danh sách vì bị đóng). Giữ issue trong dãy j/k ở vị trí cũ thuận hơn cho luồng "đọc → Bỏ quan tâm → j" nhưng phải làm cho mọi lý do rời danh sách (nếu không thì lệch 027 AC-21) → đổi hành vi đã khoá 027 AC-21 (ngoài danh sách uỷ). Mặc định giữ 027 AC-21 (Câu hỏi 5).
10. **Cổng dùng thật M2 trước 107** (epic M2: "dùng 1 tuần; đo A6 … quyết định có chỉnh định nghĩa ở `/roadmap replan` trước 107/111 không"). Campaign đang chạy liền 105 → 109 → 106 → 107 → 111 trong một phạm vi user đã duyệt. 107 không có định nghĩa liên quan riêng: dùng nguyên `keepRelevant`/`relevanceFor` của 105/106 (một nguồn), nên đổi định nghĩa sau M2 tự áp lên Inbox, phần việc riêng của 107 (tab, URL, trạng thái rỗng) không phải làm lại. Mặc định: làm ngay, để `/roadmap replan` sau M2 chỉnh nếu cần (Câu hỏi 2). Hệ quả: A6 đo trên máy thật sẽ thấy cả tab Liên quan, có thể làm người dùng quen với định nghĩa trước khi đo xong.
11. **Chi phí đọc.** Chuông chỉ xét liên quan trên issue **chưa đọc**; tab Liên quan xét trên **mọi** issue đã tải nội dung của project đang xem (vài trăm), mỗi lần tải Inbox (poll dự phòng 60 giây, tín hiệu đẩy). `keepRelevant` đã tối ưu: issue đang assign hoặc có bản ghi `on` không đọc content; còn lại đọc siêu dữ liệu content (không `text`) theo lô 500. Ước lượng chấp nhận được với SQLite cục bộ; Cần kiểm chứng trên máy thật (AC-17: thời gian `GET /api/issues` trên board thật). Tab Tất cả và người chưa khớp **không** đọc thêm gì (AC-2).
12. **Cỡ: S–M như roadmap.** Server: một tham số, một lời gọi `keepRelevant`, hai trường DTO, route async + unit. Web: thanh tab, loại rỗng mới, tham số URL, query key + unit. E2E 11 test. Không migration, không port, không ADR mới (bổ sung ADR-0050). Dưới một ngày.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Read model `IssueListQuery` lọc theo tab
- `InboxView = "relevant" | "all"` (khai báo cạnh `InboxState` trong `queries/issue-list.ts`).
- `list(input)` nhận thêm `view?: InboxView` và `relevantTo: string | null` (login đã khớp, như `UnreadQuery`; `null` = chưa khớp).
- **Tab hiệu lực** = `relevantTo === null ? "all" : (input.view ?? "relevant")`.
- Tab `relevant`: sau bước tìm, `candidates = keepRelevant(tracking, input.viewer, candidates, relevantTo)` (kiểu `{ issue, byNumber }` đã khớp `T extends { issue: Pick<StoredIssue, "id" | "assignees"> }`), trong cùng `unitOfWork.run`. Mọi bước sau (`counts`, lọc trạng thái, sắp, trần `INBOX_LIMIT`, `nextOmittedUpdatedAt`, `listReadStates`, title/bản dịch) chạy trên tập đã lọc, **không đổi code**.
- Tab `all`: y hệt trước 107, **không** gọi `getAssigneeSets`/`getManualInterests`/`listRelevanceContents`.
- `IssueListView` thêm: `filter.view: InboxView` (tab hiệu lực, luôn `"all"` khi chưa khớp) và `relevantTab: boolean` (= `relevantTo !== null`: web vẽ thanh tab). Mọi trường khác giữ nghĩa, tính trên tập của tab.
- Không có project nào / `seq` không tồn tại: như cũ, thêm hai trường trên.

### D-2. Route `GET /api/issues`
- `issuesQuery` thêm `view: z.enum(["relevant", "all"]).optional()`; giá trị khác → `400 invalid_input` (như `state`).
- Handler `async`: `const identity = await githubIdentityOf(c).catch((): GitHubIdentity => ({ state: "unmatched" }))`; `relevantTo = relevantLoginOf(identity)`; truyền `view` (nếu có) và `relevantTo`. Mức truy cập `read` không đổi; member lọc trong phạm vi như cũ (`projectScopeOf`).
- Không route mới, không tín hiệu mới (Inbox đã tải lại theo `translator.issues`/`translator.unread`, `topics.ts`).

### D-3. URL và dữ liệu ở web
- `routes.ts` `inboxSearch` thêm `view: z.enum(["relevant", "all"]).optional().catch(undefined)`.
- `InboxFilters` (web) thêm `view: InboxView`; `filtersFromSearch`: `view = s.view ?? "relevant"`; `searchFromFilters`: chỉ ghi `view: "all"` (mặc định vắng, URL `/` không đổi); `dataFilters` lấy `view` từ `data.filter.view`.
- `issueListQueryKey` thêm `view`; `fetchIssueList` gửi `view=all` khi `f.view === "all"` (vắng = server tự chọn).
- Đổi tab: `go({ ...filters, view }, false)` (push, giữ `state`, `q`; cùng đường với lọc trạng thái).

### D-4. Thanh tab (web)
- Vẽ khi `data.relevantTab` (theo dữ liệu đang hiện, không theo URL) ở mọi trạng thái của danh sách (có dòng, `relevant-empty`, `no-results`, `empty`); không vẽ ở `NoBoardMessage` (031) và "Không tìm thấy project" (048).
- Hai tab, thứ tự: **"Liên quan tới tôi"**, **"Tất cả"**. Tab chọn = `dataFilters(data).view` (dữ liệu đang hiện; khi đang tải lại giữ tab cũ như lọc trạng thái).
- Đề xuất truy cập (designer chốt): `role="tablist"` có tên (đề xuất `aria-label="Phạm vi Inbox"`, không chứa chữ "Inbox" nếu là heading — tablist không phải heading nên `smoke` không ảnh hưởng; designer có thể đổi), mỗi tab là `button role="tab"` với `aria-selected`, `aria-controls` = section danh sách; một tab trong thứ tự Tab (`tabindex` roving), ←/→ chuyển và kích hoạt. Không thêm `h2`.
- `data-testid` đề xuất: `inbox-view-tabs` (tablist), `inbox-view-relevant`, `inbox-view-all` (tab); designer chốt trước bước e2e.
- Không số đếm trên tab (Câu hỏi 7).

### D-5. Trạng thái rỗng của tab Liên quan (web)
- `listKind(data, q)` thêm `"relevant-empty"`: không có dòng, `q` rỗng, `data.filter.view === "relevant"`, `counts.open + counts.closed === 0`. Thứ tự xét: `list` → `relevant-empty` → `empty` → `no-results`.
- Hiện (đề xuất, designer chốt chữ): tiêu đề "Chưa có issue nào liên quan tới bạn.", dòng phụ "Issue đang assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.", nút phụ "Xem tab Tất cả" (`inbox-relevant-empty-all`) → `go({ ...filters, view: "all" })`. Gốc `data-testid="inbox-relevant-empty"`. Ẩn thanh tìm/lọc trạng thái như `empty`; thanh tab vẫn hiện.
- `no-results` ở tab Liên quan (tìm/lọc trạng thái): giữ copy và nút của 010 (`searchNoResultsCopy`, `stateNoResultsCopy`); thanh tab vẫn hiện để chuyển sang Tất cả.

### D-6. Không đổi
- Chuông, "Đánh dấu tất cả", lý do (105, 109); trang issue, nút Quan tâm (106); số chưa đọc `/projects` (`ViewingProjectQuery`, 048/103); Backlog; toast; hàng đợi.
- Nhóm ngày, nhóm khớp số, ghi chú nhóm cuối thiếu, giờ trên dòng (108): áp lên dòng của tab như áp lên danh sách hôm nay. j/k = dòng dàn phẳng từ các nhóm của tab (108 D-1).
- Panel: issue rời tab khi đang mở → panel giữ issue, j/k không làm gì (027 AC-21).
- Câu "Issue đã tải nội dung, mới cập nhật trước.", `inbox-truncated` (chữ và chỗ) ở cả hai tab.

## Acceptance criteria
Dữ liệu chung e2e (như 105/106/109): `NOW = 2026-12-01T03:00:00Z`, `timezoneId = "Asia/Ho_Chi_Minh"`. "Khớp `fake-user`" = `setGitHubUsers(["fake-user"])` rồi mở `/` (lần tra lười ghi `matched`). "Một board" = BASELINE rỗng rồi `seedIssues([...])`, `runPoll`, `runTranslation`. **Board R** (project `org:fake/1`, issue mở, đã tải nội dung, `updatedAt` giảm dần theo thứ tự): I_A (`acme/web#12` "ログイン画面が崩れる", assignees `["Fake-User"]`, 02:50Z), I_B (`#13` "新しい課題B", không gì, **2026-11-30T05:00Z** — duy nhất ngày "Hôm qua"), I_C (`#14` "課題C", comment của `dong-nghiep` "@fake-user 確認お願いします", 02:40Z), I_D (`#15` "課題D", comment tác giả `fake-user`, 02:30Z), I_E (`#16` "課題E", comment "`@fake-user` を参照", 02:20Z), I_G (`#17` "課題G", assignees `["fake-user"]`, mở lúc phát hiện rồi **đóng** ở vòng poll sau với `updatedAt` 02:10Z, như 108 AC-8 / 010). Liên quan tới `fake-user`: I_A, I_C, I_D (mở), I_G (đóng). Không liên quan: I_B, I_E. Thứ tự Inbox lọc Mở hôm nay: I_A, I_C, I_D, I_E, I_B. `data-testid`, thuộc tính, URL, mã lỗi là hợp đồng; tên testid mới theo D-4/D-5 trừ khi designer đổi trước bước e2e.

```gherkin
Scenario: AC-1 Read model lọc theo tab Liên quan (unit, SQLite :memory:)
  Given project đang xem P có issue đã tải nội dung: X1 tập assignee quan sát ["Fake-User"]; X2 chưa từng được quét, issue.assignees ["fake-user"];
    X3 comment có mentions ["fake-user"]; X4 comment tác giả "FAKE-USER"; X5 bản ghi Quan tâm tay on của viewer; X6 comment mentions ["fake-user"] lúc T1 và bản ghi tay off lúc T2 > T1;
    X7 không gì; X8 đóng, assignees ["fake-user"]; Y1 ở project khác, assignees ["fake-user"]
  When list({ viewer, scope, relevantTo: "fake-user" }) (không truyền view)
  Then filter.view = "relevant", relevantTab = true; issues = X1, X2, X3, X4, X5 (mở, theo ghUpdatedAt giảm dần); không có X6, X7, Y1
  And counts = { open: 5, closed: 1 }; total = 5; với state "closed" issues = [X8]; với state "all" có cả X8
  And bản ghi tay on của người xem khác không làm X7 liên quan với viewer
  And tìm "12" khi X1 là #12 và một issue không liên quan cũng là #12: chỉ X1 có matchedByNumber true, issue không liên quan không có
  And trần: 103 issue liên quan + 5 không liên quan mới hơn → 100 dòng đều liên quan, total 103, nextOmittedUpdatedAt = ghUpdatedAt của dòng liên quan thứ 101

Scenario: AC-2 Tab Tất cả và người chưa khớp giữ nguyên hành vi (unit)
  Given cùng dữ liệu AC-1
  When list({ …, relevantTo: "fake-user", view: "all" })
  Then issues, total, counts, nextOmittedUpdatedAt, matchedByNumber bằng đúng kết quả của list trước 107 (cùng đầu vào, không relevantTo); filter.view = "all"; relevantTab = true
  When list({ …, relevantTo: null, view: "relevant" }) hoặc không view
  Then kết quả như trên, filter.view = "all", relevantTab = false
  And ở cả hai lời gọi, repository không nhận lời gọi getAssigneeSets, getManualInterests, listRelevanceContents (spy)
  And ở tab relevant, listRelevanceContents không nhận id của X1, X2 (đang assign) và X5 (bản ghi on); không đọc cột text

Scenario: AC-3 Route GET /api/issues (unit, HTTP app.request)
  Given githubIdentityOf trả matched "fake-user"
  Then GET /api/issues → filter.view "relevant", relevantTab true, chỉ dòng liên quan; ?view=all → filter.view "all"; ?view=relevant như không view
  And ?view=mine → 400 { error: "invalid_input" }
  Given githubIdentityOf trả unmatched, hoặc ném lỗi
  Then 200; ?view=relevant và ?view=all đều trả mọi dòng, filter.view "all", relevantTab false
  And member (scope một board) đã khớp chỉ thấy dòng liên quan trong phạm vi; access vẫn "read" (member không 403)

Scenario: AC-4 Tab trên URL và loại rỗng (unit, web)
  Then filtersFromSearch({}) có view "relevant"; filtersFromSearch({ view: "all" }) có view "all"
  And searchFromFilters({ view: "relevant", state: "open", q: "" }) = {}; với view "all" = { view: "all" }; giữ state, q như 010
  And issueListQueryKey khác nhau giữa hai view; fetchIssueList gửi view=all chỉ khi view "all"
  And listKind: không dòng, q rỗng, filter.view "relevant", counts 0/0 → "relevant-empty"; filter.view "all" → "empty"; có q → "no-results"
  And route Inbox: view sai ("mine") bị bỏ (catch), không lỗi

Scenario: AC-5 Người đã khớp mở Inbox ở tab Liên quan tới tôi
  Given khớp fake-user; một board R
  When fake-user mở "/"
  Then có "inbox-view-tabs" với hai tab "Liên quan tới tôi", "Tất cả"; tab "Liên quan tới tôi" đang chọn
  And issue-row theo thứ tự là I_A, I_C, I_D; không có I_B, I_E, I_G
  And "inbox-count-open" = "3", "inbox-count-closed" = "1"
  And chỉ có nhóm "Hôm nay" (không có nhóm "Hôm qua": I_B không liên quan)
  And URL là "/" (không tham số)

Scenario: AC-6 Chuyển tab Tất cả, URL, Back, F5, giữ lọc và tìm
  Given như AC-5
  When bấm tab "Tất cả"
  Then tab "Tất cả" đang chọn; issue-row là I_A, I_C, I_D, I_E (nhóm "Hôm nay") rồi I_B (nhóm "Hôm qua"); "inbox-count-open" = "5", "inbox-count-closed" = "1"
  And URL có "view=all"
  When tải lại trang
  Then vẫn tab "Tất cả" với 5 dòng
  When bấm "inbox-state-closed"
  Then chỉ có I_G; URL có cả "view=all" và "state=closed"
  When bấm tab "Liên quan tới tôi"
  Then vẫn lọc Đóng: chỉ I_G; URL có "state=closed", không có "view"
  When Back
  Then tab "Tất cả", lọc Đóng, chỉ I_G

Scenario: AC-7 Tìm trong tab Liên quan, đổi tab giữ từ khoá
  Given như AC-5
  When tìm "課題"
  Then issue-row là I_C, I_D (không I_B, I_E); "inbox-result-status" chứa "2"
  When bấm tab "Tất cả"
  Then ô tìm vẫn "課題"; issue-row là I_C, I_D, I_E, I_B
  When về tab "Liên quan tới tôi" và tìm "12"
  Then có nhóm data-kind="number_match" chỉ gồm I_A
  When tìm "課題B"
  Then hiện "inbox-no-results" (data-reason "search"); thanh tab vẫn hiện; bấm tab "Tất cả" thì có I_B

Scenario: AC-8 Lọc trước trần 100
  Given khớp fake-user; một board: 101 issue mở assign "fake-user" (updatedAt 30/11 giờ VN, khác nhau) và 3 issue mở không liên quan mới hơn (01/12)
  When fake-user mở "/"
  Then có 100 issue-row, không dòng nào là 3 issue không liên quan; "inbox-truncated" chứa "100" và "101"
  And nhóm cuối "Hôm qua" có "inbox-group-partial" (issue bị cắt cùng ngày)
  When bấm tab "Tất cả"
  Then có 100 issue-row, 3 dòng đầu là 3 issue không liên quan (nhóm "Hôm nay"); "inbox-truncated" chứa "100" và "104"

Scenario: AC-9 Tab Liên quan rỗng
  Given khớp fake-user; một board chỉ có I_B, I_E
  When fake-user mở "/"
  Then có "inbox-relevant-empty" và thanh tab (tab Liên quan đang chọn); không có "inbox-empty", không có issue-row, không có "inbox-search-input"
  When bấm "inbox-relevant-empty-all"
  Then tab "Tất cả" đang chọn, có 2 issue-row (I_E, I_B), URL có "view=all"
  Given project đang xem không có issue nào đã tải nội dung
  When mở "/" (tab Liên quan) rồi bấm tab "Tất cả"
  Then lần lượt hiện "inbox-relevant-empty" rồi "inbox-empty" như 010

Scenario: AC-10 Người chưa khớp không có thanh tab, như trước 107
  Given không setGitHubUsers; một board R
  When fake-user mở "/", "/?view=relevant", "/?view=all"
  Then cả ba: không có "inbox-view-tabs", không có "inbox-relevant-empty"; issue-row là I_A, I_C, I_D, I_E, I_B; "inbox-count-open" = "5"
  And member DN chưa khớp (board org:fake/1) mở "/": không có "inbox-view-tabs", thấy đủ dòng trong phạm vi

Scenario: AC-11 Member đã khớp có tab của riêng mình
  Given member DN khớp "dn-github" (đặt trên /account); một board: I_A assignees ["dn-github"], I_B không gì
  When DN mở "/"
  Then có "inbox-view-tabs", tab Liên quan chọn, chỉ issue-row I_A; tab "Tất cả" có I_A, I_B
  And fake-user (chưa khớp) cùng lúc: không có "inbox-view-tabs", thấy I_A, I_B

Scenario: AC-12 Issue vào và rời tab Liên quan không cần tải lại
  Given khớp fake-user; một board R; fake-user mở "/" (tab Liên quan, I_A, I_C, I_D); đánh dấu window để kiểm không tải lại
  When I_B đổi assignees ["fake-user"] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây có issue-row I_B (nhóm "Hôm qua")
  When I_A đổi assignees [] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây không còn issue-row I_A; "inbox-count-open" = "3" (I_B, I_C, I_D)
  And trang không tải lại

Scenario: AC-13 Quan tâm trong panel đổi tab; j/k theo dòng của tab
  Given khớp fake-user; một board R (comment "@fake-user" của I_C có thời điểm trước NOW, như 106); fake-user ở tab Liên quan
  When bấm dòng I_A (panel) rồi nhấn j
  Then panel chuyển sang I_C (bỏ qua I_B, I_E không liên quan); nhấn k về I_A
  When nhấn j (panel I_C), bấm Bỏ quan tâm ("issue-interest") trong panel
  Then trong 10 giây không còn issue-row I_C; panel vẫn hiện I_C (URL "/issues/I_C")
  When nhấn j
  Then URL vẫn "/issues/I_C" (027 AC-21)
  When đóng panel, bấm tab "Tất cả", mở panel I_B, bấm Quan tâm, đóng panel, bấm tab "Liên quan tới tôi"
  Then issue-row là I_A, I_D (nhóm "Hôm nay") rồi I_B (nhóm "Hôm qua"); không có I_C

Scenario: AC-14 Project đang xem (048)
  Given khớp fake-user; project P1 board: I_A (assign fake-user), I_B; project P2 board: I_X (assign fake-user), I_Y; đang xem P1
  When mở "/" (tab Liên quan)
  Then chỉ I_A
  When đổi project đang xem sang P2 bằng ô project trên sidebar
  Then vẫn tab Liên quan, chỉ I_X
  When bấm tab "Tất cả", đổi lại sang P1 bằng sidebar
  Then vẫn tab "Tất cả", có I_A, I_B; URL có "view=all"

Scenario: AC-15 Truy cập của thanh tab
  Given như AC-5
  Then getByRole("tablist") có tên truy cập (designer chốt) chứa đúng hai getByRole("tab") tên "Liên quan tới tôi" và "Tất cả" (exact); tab chọn có aria-selected="true", tab kia "false"
  And không có heading mới; heading cấp 2 vẫn chỉ là nhãn nhóm ngày (108)
  When focus tab "Liên quan tới tôi" và nhấn ArrowRight (mẫu tablist của D-4; designer đổi mẫu thì e2e theo mẫu đã chốt)
  Then tab "Tất cả" có focus và đang chọn (danh sách đổi, URL có "view=all")
  And getByRole("button", { name: "Tất cả", exact: true }) chỉ khớp một phần tử (nút lọc trạng thái), không khớp tab

Scenario: AC-16 E2E đã khoá
  Then toàn bộ e2e/specs/** xanh; e2e/specs.lock.json chỉ thêm dòng 107 và đổi dòng 105, 106, 109 (re-lock ở bảng dưới, chỉ khi user duyệt Câu hỏi 1)
  And 006b, 008, 010, 011, 013a, 023, 027, 029, 030, 031, 048, 052, 084, 103, 104, 108, smoke xanh không sửa

Scenario: AC-17 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản 107 trên máy thật; admin đã khớp login GHES, một member chưa khớp
  When admin mở Inbox
  Then mặc định tab Liên quan tới tôi; tab Tất cả hiện đủ board; member chưa khớp không thấy thanh tab
  And thời gian GET /api/issues (DevTools) ở tab Liên quan trên board thật ghi lại (chỉ số ms), so với tab Tất cả
  And ghi mỗi ngày trong tuần dùng thật: số dòng tab Liên quan và tab Tất cả (lọc Mở) (A6, chỉ số)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (SQLite `:memory:`) | `apps/app/src/tools/translator/queries/issue-list.test.ts` |
| AC-2 | unit (spy repository) | `apps/app/src/tools/translator/queries/issue-list.test.ts` |
| AC-3 | unit (HTTP `app.request`) | `apps/app/src/server/app.test.ts` (hoặc test HTTP translator hiện có của `/api/issues`) |
| AC-4 | unit (web) | `apps/app/web/src/tools/translator/features/inbox/inbox-search.test.ts`, test `routes`/`api.ts` hiện có |
| AC-5 … AC-15 | e2e | `e2e/specs/107-inbox-relevant-tab.spec.ts` (mới) |
| AC-16 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` + re-lock 105/106/109 (chặn, Câu hỏi 1) |
| AC-17 | thủ công | `docs/spikes/diagnose.md` mục "Kiểm liên quan tới tôi (105)" thêm phần 107 |

Ghi chú cho e2e-writer: "khớp" phải xảy ra trước khi đọc tab (mở `/` hoặc `/account` sau `setGitHubUsers`); đổi assignee bằng `seedIssues` lại cùng `updatedAt`; comment có tác giả qua `SeedComment.author`; cửa sổ chờ 10 giây và dấu "không tải lại" như 105/106; AC-8 cần 104 issue (tiền lệ 105 issue ở 108 AC-6). Không cần route harness mới.

### Re-lock e2e đã khoá
Chỉ cần nếu giữ quyết định epic (6) (tab Liên quan mặc định cho người đã khớp). Đề xuất sửa tối thiểu: trong đúng các test dưới, mở `/?view=all` (hoặc bấm tab "Tất cả") **trước** dòng đọc `issue-row` của issue không liên quan; không đổi assertion về chuông, nút Quan tâm, đọc/chưa đọc. Tên test 105 AC-15 "Inbox không lọc" → "tab Tất cả không lọc".

| File:dòng | Test | Vì sao vỡ | Trong danh sách uỷ? |
|---|---|---|---|
| `105-relevant-to-me-bell.spec.ts:177-178, 188` | AC-15 | đã khớp, Inbox có 5 dòng; tab Liên quan chỉ I_A, I_C, I_D; I_B, I_E không có dòng | **Không** |
| `105…:209` | AC-16 | I_A bị bỏ assign rời tab Liên quan, không còn dòng để thấy chấm chưa đọc | **Không** |
| `105…:225, 251` | AC-17 | dòng I_B (chưa assign, không liên quan với fake-user; không liên quan với quan-tri-2) dùng để chờ trang | **Không** |
| `105…:324, 336` | AC-19 | member DN đã khớp: I_B không liên quan | **Không** |
| `105…:385, 387-388` | AC-21 | I_B chưa liên quan trước khi có comment của fake-user (dòng + nút đọc trên dòng) | **Không** |
| `106-interest-toggle.spec.ts:207-208` | AC-9 | I_B sau Bỏ quan tâm không liên quan | **Không** |
| `106…:219-220` | AC-10 | I_C sau Bỏ quan tâm (mới hơn mention) không liên quan | **Không** |
| `106…:227` | AC-11 | như AC-10 | **Không** |
| `106…:321-322` | AC-13 | I_B không liên quan với fake-user (Quan tâm là của DN) | **Không** |
| `106…:337-338` | AC-14 | 2 dòng → 1 (I_B chưa Quan tâm); bấm dòng I_B | **Không** |
| `109-bell-item-reasons.spec.ts:216` | AC-9 | I_B chưa assign | **Không** |
| `109…:255` | AC-10 | member DN đã khớp: I_B không liên quan | **Không** |

Đã soát, không đổi: 105 AC-18, AC-20 (chưa khớp), 105 AC-19 dòng 344 và 109 AC-10 dòng 269 (`fake-user` chưa khớp); 106 AC-12, AC-15, AC-16, AC-17 (không đọc dòng Inbox của issue không liên quan, hoặc chưa khớp); 109 AC-7, AC-8, AC-11 (không đọc dòng Inbox); 104 (không đọc dòng Inbox; AC-11 đếm lần tra: Inbox đọc kết quả đã lưu, không tra thêm); 108 và mọi e2e khác (chưa khớp). 104 AC-11/AC-13 vẫn chờ user re-lock vì 105 (105 Câu hỏi 13), 107 không đổi gì thêm ở 104.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, draft 107): **Tab Inbox** (`InboxView` = `relevant` \| `all`, tham số `view`, `IssueListView.filter.view`, `relevantTab`); sửa **Inbox** (lọc theo tab khi đã khớp) và **Liên quan tới tôi** (áp lên Inbox).
- Aggregate / invariant / event: không đổi. Invariant read model: tab Liên quan = cùng định nghĩa với chuông (`keepRelevant`, cùng snapshot); lọc trước `counts` và trần 100; chưa khớp không bao giờ lọc.
- Port: không đổi (`TrackingRepository` đã có ba hàm đọc của 105/106). Read model `IssueListQuery.list` thêm `view`, `relevantTo`; `IssueListView` thêm `filter.view`, `relevantTab` → `docs/domain/bounded-contexts/tracking.md` mục read model Inbox (draft 107).
- Migration: không.
- ADR: không ADR mới. Khi xong: ADR-0050 quyết định 6 bỏ "Inbox … không lọc ở 105 (107)" và thêm mục **"Bổ sung (107)"** (Inbox lọc bằng `keepRelevant` sau tìm, trước `counts`/trần; route `/api/issues` gọi `githubIdentityOf`, lỗi = chưa khớp; tab trên URL `view`, chưa khớp bỏ qua). ADR-0024 (lọc/tìm Inbox) thêm một dòng hệ quả.

## UI (nếu có)
Canvas: https://claude.ai/artifact/HA4d37PuEi7CCfgJdrpH3G (artboard: Main tab Liên quan, Tất cả, LienQuanRong, LienQuanTimRong, ChuaKhop, Hep390, FocusBanPhim, Toi). Chốt ở GATE 2 (2026-12-16).

**Chỗ đặt**: đầu section "Danh sách issue", trên thanh tìm/lọc trạng thái. Thanh tìm, nhóm "Trạng thái", câu "Issue đã tải nội dung…", nhóm ngày và trạng thái rỗng nằm trong một `tabpanel`. Người chưa khớp: không có tablist, không có tabpanel (DOM như trước 107).

**Cấu trúc truy cập**
- `<div role="tablist" aria-label="Phạm vi Inbox" data-testid="inbox-view-tabs">`.
- Hai `<button type="button" role="tab">`: `id="inbox-view-relevant"` `data-testid="inbox-view-relevant"` chữ "Liên quan tới tôi"; `id="inbox-view-all"` `data-testid="inbox-view-all"` chữ "Tất cả". Mỗi tab `aria-controls="inbox-view-panel"`.
- `<div role="tabpanel" id="inbox-view-panel" data-testid="inbox-view-panel" aria-labelledby="<id tab đang chọn>">`.
- `aria-selected` lấy từ tab trên URL (`filters.view` của `filtersFromSearch`), đổi ngay khi bấm; trong lúc tải dữ liệu tab mới, danh sách cũ giữ `aria-busy="true"` như lọc trạng thái (010). (Khác đề xuất D-4 "theo dữ liệu đang hiện": tab phải phản hồi ngay khi bấm.) Thanh tab chỉ vẽ khi `data.relevantTab` của dữ liệu đang có.
- Roving tabindex: tab chọn `tabindex="0"`, tab kia `-1`. ←/→ chuyển vòng giữa hai tab, Home/End về đầu/cuối; kích hoạt tự động (chuyển focus = đổi tab, `go(…, false)` push).
- Không thêm heading. Không số đếm trên tab.

**Kiểu (gạch chân)**
- `.tabs`: `display:flex; gap: var(--space-6); border-bottom: 1px solid var(--border-subtle)`.
- `.tab`: `min-height: 40px; padding: 0 var(--space-1); margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--ink-muted)`, chữ 15/24 đậm 600 (`font-sans`). Hover → `var(--ink)`. `[aria-selected=true]` → `color: var(--ink); border-bottom-color: var(--ai)`. `:focus-visible` → `outline: 2px solid var(--ai); outline-offset: 2px`.
- `.tabpanel`: `display:flex; flex-direction:column; gap: var(--space-3)`.
- Khác nhóm "Trạng thái" (segmented, nút nhỏ 13px có nền `surface-2`): tab là chữ lớn gạch chân, nằm trên và tách bằng đường kẻ (Phản biện 7).
- Màn hẹp 390 và cột danh sách hẹp của 112 (≈ 316px nội dung): `gap: var(--space-4)`; hai tab cần ≈ 220px, không xuống dòng. Theme tối dùng token, không giá trị riêng.

**Trạng thái `relevant-empty`** (`data-testid="inbox-relevant-empty"`, trong tabpanel, thanh tìm/lọc ẩn như `empty`):
- Icon người (28px, `aria-hidden`), dòng đậm "Chưa có issue nào liên quan tới bạn.", dòng phụ `t-meta muted` "Issue đang assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.", nút phụ (`btn-secondary`) "Xem tab Tất cả" `data-testid="inbox-relevant-empty-all"` → `go({ ...filters, view: "all" }, false)`.
- `no-results` ở tab Liên quan giữ copy và nút của 010 (artboard LienQuanTimRong).

**Testid mới**: `inbox-view-tabs`, `inbox-view-relevant`, `inbox-view-all`, `inbox-view-panel`, `inbox-relevant-empty`, `inbox-relevant-empty-all`.

## Ngoài phạm vi
- Bộ đếm theo tab trên `/projects` và sidebar (epic mục 4: "Để sau").
- Lọc liên quan trên Backlog (023), Hàng đợi, trang issue.
- Lưu tab đã chọn theo người ở server/localStorage (tab theo URL).
- Số đếm trên tab; tab thứ ba (vd "Chưa đọc").
- Giữ issue rời tab trong dãy j/k (Câu hỏi 5); khối "Đã ghim" (111).
- Đổi định nghĩa liên quan (thuộc 105/106; chỉnh sau M2 ở `/roadmap replan`).

## Câu hỏi mở
(Campaign uỷ GATE; mỗi câu có mặc định và lý do. Câu 1 **cần user** — ngoài quyền uỷ.)
1. [x] (User duyệt 2026-12-16) **(Cần user, chặn bước lock)** Re-lock 12 test của e2e 105, 106, 109 (bảng "Re-lock e2e đã khoá") để giữ quyết định epic (6) "mặc định tab Liên quan"? **Mặc định đề xuất: có, sửa tối thiểu** (`/?view=all` trước các dòng đọc issue không liên quan; không đổi ý test). Lý do: không có thiết kế nào vừa giữ (6) vừa không re-lock (Phản biện 2); các assertion vỡ là "Inbox không lọc" mà 105 cố ý để 107 đổi, hoặc chỉ dùng dòng Inbox để chờ trang tải. Phương án không re-lock: mặc định tab **Tất cả** cho mọi người — đổi quyết định đã chốt (6), cũng cần user.
2. [ ] Cổng dùng thật M2 ("1 tuần trước 107"): làm 107 ngay trong campaign hay dừng chờ? **Mặc định: làm ngay**, để `/roadmap replan` sau M2 điều chỉnh. Lý do: campaign đã gồm 107/111 trong phạm vi user duyệt; 107 dùng nguyên `keepRelevant` nên đổi định nghĩa sau M2 tự áp lên Inbox, phần riêng của 107 (tab, URL, trạng thái rỗng) không phải làm lại (Phản biện 10). Hệ quả: số đo A6 trên máy thật lấy khi tab đã có.
3. [ ] Tab giữ trên URL (`view=all`, mặc định vắng) hay lưu theo người? **Mặc định: URL.** Lý do: như lọc trạng thái (010) và tìm; Back/F5/panel giữ tab; epic chốt "mặc định Liên quan" cho mỗi lần mở; lưu theo người cần bảng/migration.
4. [ ] Số chưa đọc trên `/projects` (và sidebar) có lọc theo tab không? **Mặc định: không** (epic mục 4: "Để sau: bộ đếm theo tab trên `/projects`"; 048 khoá). Câu "lọc `/projects` (107)" trong mục Ngoài phạm vi của spec 105 lệch với epic: theo epic.
5. [ ] Issue rời tab Liên quan khi panel đang mở (Bỏ quan tâm, bỏ assign): giữ quy tắc 027 AC-21 (panel giữ issue, j/k không làm gì) hay giữ issue trong dãy j/k ở vị trí cũ? **Mặc định: giữ 027 AC-21.** Lý do: hành vi đã khoá, áp chung mọi lý do rời danh sách; đổi phải re-lock 027 AC-21 (ngoài danh sách). Nếu dùng thật thấy vướng luồng "Bỏ quan tâm → j" thì làm story riêng (cùng lúc với 112 D-4).
6. [ ] `GET /api/issues` gọi `githubIdentityOf` (có thể chờ ≤ 5 giây khi tới hạn tra, dùng chung lần tra với chuông) hay chỉ đọc kết quả đã lưu (không tra)? **Mặc định: gọi `githubIdentityOf`** như trang issue (106). Lý do: không đổi Identity & Access; hạn tra 24 giờ/10 phút nên hiếm; chuông cùng trang đã chờ đúng lần tra đó. Phương án đọc-không-tra cần API mới ở Identity và có thể cho Inbox "chưa khớp" trong khi chuông đã "khớp" ở lần tải đầu.
7. [ ] Số đếm trên tab ("Liên quan tới tôi 3")? **Mặc định: không.** Lý do: epic không yêu cầu; nút Mở/Đóng đã có số của tab đang chọn; đếm tab kia cần chạy lọc liên quan cả khi ở tab Tất cả (mất tối ưu AC-2).
8. [ ] Bước design? **Mặc định: có, ngắn** (một artboard có tab + rỗng, màn hẹp, theme tối). Lý do: control mới trên màn chính, trùng chữ "Tất cả" với nhóm Trạng thái (Phản biện 7), chọn mẫu truy cập (tablist + ←/→ hay link `aria-current`), chữ trạng thái `relevant-empty`.
9. [ ] Đổi tab `push` lịch sử (Back về tab trước) hay `replace`? **Mặc định: push**, như lọc trạng thái (010). Khi 112 xong, đổi tab lúc panel mở theo 112 D-4 (cùng hàm `go`).
10. [ ] Ở tab Liên quan, trạng thái `no-results` có thêm lối "tìm trong tab Tất cả" không? **Mặc định: không** (giữ copy 010; thanh tab vẫn hiện để chuyển). Designer có thể thêm nếu không đụng testid/chữ đã khoá của 010.

## Kế hoạch implement
(Thứ tự read model → HTTP → web; mỗi bước một commit `feat(tracking): … (107)`, test xanh.)
1. **Read model** (AC-1, AC-2): `InboxView`; `IssueListQuery.list` nhận `view`, `relevantTo`; gọi `keepRelevant` sau tìm khi tab hiệu lực là `relevant`; `IssueListView.filter.view`, `relevantTab`. Test SQLite `:memory:` + spy repository.
2. **HTTP** (AC-3): `issuesQuery.view`; handler async gọi `githubIdentityOf` (`.catch` → unmatched), truyền `relevantTo`. Test `app.request`.
3. **Web dữ liệu** (AC-4): `routes.ts` `inboxSearch.view`; `InboxFilters.view`, `filtersFromSearch`/`searchFromFilters`/`dataFilters`; `issueListQueryKey`, `fetchIssueList`; `IssueListDto.filter.view`, `relevantTab`; `listKind` thêm `relevant-empty`. Unit.
4. **Web UI** (theo thiết kế đã chốt): component thanh tab (`InboxViewTabs`), trạng thái `relevant-empty`, đổi tab qua `go()`; CSS bằng token. Kiểm tay màn hẹp + theme tối.
5. **E2E** (AC-5…AC-15) do e2e-writer viết và khoá; re-lock 105/106/109 chỉ sau khi user duyệt Câu hỏi 1.
6. **Docs**: README translator (Inbox: tab), UL/`tracking.md` bỏ chữ "draft 107", ADR-0050 quyết định 6 + "Bổ sung (107)", ADR-0024 hệ quả, `docs/spikes/diagnose.md` phần AC-17, dòng 107 của roadmap.

## Bổ sung 107b (user yêu cầu 2026-12-16)
Product owner yêu cầu đổi hành vi sau khi 107 đã done: tìm mà tab Liên quan không có kết quả thì tự sang tab Tất cả. Chỉ đổi web; read model, route, DTO không đổi.

**Quy tắc**
1. Người dùng gõ tìm (ô tìm đổi `q`) khi đang ở tab "Liên quan tới tôi" và tab đó không có kết quả (0 dòng với lọc trạng thái và project hiện tại) → Inbox tự chuyển sang tab "Tất cả", giữ `q` và `state`, lịch sử `replace` (không thêm mục).
2. Chỉ chuyển khi tab "Tất cả" có ít nhất một dòng với cùng `q`/`state`; cũng không có thì ở lại tab Liên quan với trạng thái không kết quả như cũ (`inbox-no-results`, 010).
3. Tab đang chọn có kết quả → không chuyển.
4. Chỉ lần đổi tìm mới kích. Bấm về tab "Liên quan tới tôi" (hay mở URL có tab đó) thì hiện trạng thái không kết quả, không chuyển lại. Đổi lọc trạng thái cũng không kích.
5. Sau lần tự chuyển, một dòng trong danh sách, trên các dòng: "Không có kết quả trong Liên quan tới tôi, đang hiện tab Tất cả." (`data-testid="inbox-auto-switched"`, `role="status"`, `aria-live="polite"`). Mất khi người dùng đổi tab, tìm hoặc lọc trạng thái.
6. Người chưa khớp (không có thanh tab) không bị ảnh hưởng. Panel issue đang mở (112): lần chuyển đi qua cùng đường `go`/`issuePanelNav` (`replace`).

**Cách biết tab Tất cả có kết quả:** chỉ khi kết quả tab Liên quan của lần tìm đó rỗng và `q` khác rỗng, web tải `GET /api/issues?view=all` cùng `q`/`state` bằng **đúng query key của tab Tất cả** (`issueListQueryKey`, `fetchIssueList`, `polledQueryFn` dùng chung với `usePolledQuery`; luôn tải mới, không quyết định theo cache cũ), nên sau khi chuyển danh sách hiện ngay. Quyết định ở hàm thuần `autoSwitchStep` (`inbox-search.ts`: `idle` / `wait` / `stay` / `check-all` / `switch`), trạng thái chờ ở hook `use-view-auto-switch.ts`; quyết định xong (chuyển hay ở lại) thì bỏ lần chờ, nên không lặp.

```gherkin
Scenario: AC-18 Tìm không có kết quả ở tab Liên quan thì tự chuyển sang tab Tất cả (107b)
  Given như AC-5; bấm "inbox-state-all" (mục lịch sử mới, tab Liên quan: I_A, I_C, I_D, I_G)
  When tìm "課題"
  Then ở lại tab Liên quan: issue-row là I_C, I_D, I_G; không có "inbox-auto-switched"; URL không có "view"
  When tìm "存在しない課題"
  Then ở lại tab Liên quan: "inbox-no-results" (data-reason "search"); không có "inbox-auto-switched"; URL không có "view"
  When tìm "課題B"
  Then tab "Tất cả" đang chọn; "inbox-auto-switched" có chữ "Không có kết quả trong Liên quan tới tôi, đang hiện tab Tất cả." (role status); URL có "view=all", "state=all", q "課題B"; issue-row chỉ I_B
  When bấm tab "Liên quan tới tôi"
  Then "inbox-no-results" (data-reason "search"), không chuyển lại; không có "inbox-auto-switched"; URL không có "view", vẫn q "課題B"
  When Back
  Then tab "Tất cả" với I_B (mục đã tự chuyển)
  When Back
  Then URL "/" không tham số, tab Liên quan, I_A, I_C, I_D (lần tự chuyển là replace: không có mục "tab Liên quan + 課題B rỗng")
  When mở "/?q=課題B"
  Then tab Liên quan, "inbox-no-results", không chuyển
  When bấm "inbox-state-all"
  Then vẫn tab Liên quan, "inbox-no-results"; URL có "state=all", không có "view"; không có "inbox-auto-switched"

Scenario: AC-19 Quyết định tự chuyển (unit, hàm thuần autoSwitchStep)
  Then không có lần đổi tìm đang chờ → idle
  And dữ liệu đang hiện chưa phải kết quả của lần tìm (null/placeholder, q hoặc state khác) → wait
  And tab Liên quan có dòng → stay; tab Liên quan rỗng, chưa biết tab Tất cả → check-all
  And tab Tất cả có ≥ 1 dòng → switch; 0 dòng → stay
  And chưa khớp (relevantTab false, view all) hoặc dữ liệu đã ở tab Tất cả → stay; từ khoá rỗng → stay
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-18 | e2e | `e2e/specs/107-inbox-relevant-tab.spec.ts` |
| AC-19 | unit (web) | `apps/app/web/src/tools/translator/features/inbox/inbox-search.test.ts` |

**Re-lock AC-7 (user yêu cầu trực tiếp, 2026-12-16):** bước cuối của AC-7 (`tìm "課題B"` → `inbox-no-results` ở tab Liên quan, rồi bấm tab Tất cả thấy I_B) đổi thành: tìm "課題B" → tự chuyển sang tab Tất cả, có `inbox-auto-switched`, URL có `view=all` và q "課題B", issue-row chỉ I_B, ô tìm vẫn "課題B", không có `inbox-no-results`. Bỏ bước bấm tab Tất cả (đã ở Tất cả). Các bước khác của AC-7 và mọi test khác của 107 không đổi. Scenario AC-7 ở trên đọc theo ghi chú này. Orchestrator khoá lại.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | Analyst: 17 AC (unit AC-1–4, e2e AC-5–15, AC-16 lock, AC-17 tay); không migration, không ADR mới (bổ sung ADR-0050), cần design ngắn. Chặn: re-lock 12 test của 105/106/109 (ngoài danh sách uỷ) nếu giữ mặc định tab Liên quan (Câu hỏi 1, cần user) |
| 1b GATE 1 | 2026-12-16 | User duyệt Câu 1 (re-lock 12 test 105/106/109 bằng `/?view=all`). Orchestrator duyệt mặc định Câu 2–10: làm 107 trước mốc M2, replan sau điều chỉnh; tab trên URL; `/projects` không đếm theo tab; giữ 027 AC-21; gọi `githubIdentityOf` (lỗi = chưa khớp); không số trên tab; có design ngắn; push lịch sử; không thêm lối "tìm trong tab Tất cả". Làm sau 112 (cùng sửa InboxPage) |
| 2 Thiết kế + GATE 2 | 2026-12-16 | Canvas HA4d37PuEi7CCfgJdrpH3G. Orchestrator duyệt theo quyền uỷ: tablist + tabpanel `inbox-view-panel`, roving tabindex, ←/→ và Home/End, kích hoạt tự động; `aria-selected` theo URL (khác đề xuất D-4 "theo dữ liệu"); tab gạch chân; chữ rỗng giữ như D-5 |
| 3 E2E + GATE 3 | 2026-12-16 | `e2e/specs/107-inbox-relevant-tab.spec.ts` (AC-5…15, 11 test). Re-lock 12 test 105/106/109 (user duyệt): chỉ mở `/?view=all` trước dòng đọc issue không liên quan, không đổi assertion. Orchestrator khoá |
| 3b Re-lock 107 | 2026-12-16 | CI 4a7c385: chỉ 107 AC-7 đỏ vì test chờ `/q=12/` mà router mã hoá số thành `%2212%22` (như 108 AC-7). Sửa một dòng thành `/q=(%22)?12(%22)?(&|$)/`, không đổi hành vi. Orchestrator khoá lại |
| 5 Review | 2026-12-16 | APPROVE, không must-fix. Sửa docs: `tracking.md` đoạn 105 (Inbox lọc theo tab từ 107), UL dòng Inbox thêm `&view=`, `diagnose.md` câu mở bảng ghi bản 107 cho R17–R19. Bỏ qua nit: thêm project thứ hai vào test member AC-3, đổi cách kiểm router, lớp chữ của tab |
| 6 Verify | 2026-12-16 | CI 0187059 xanh: 614 e2e passed, unit 6471 |
| 7 Đóng | 2026-12-16 | Spec done, roadmap ✅, campaign ✅ |
| 8 Bổ sung 107b | 2026-12-16 | User (product owner) yêu cầu: tìm không có kết quả ở tab Liên quan mà tab Tất cả có thì tự chuyển (`replace`), dòng `inbox-auto-switched`. Thêm mục "Bổ sung 107b", AC-18 (e2e), AC-19 (unit); đổi bước cuối 107 AC-7 theo yêu cầu (chờ orchestrator re-lock). Chỉ web, không đổi server |
| 8b Implement 107b | 2026-12-16 | `autoSwitchStep` (thuần) + `useViewAutoSwitch` (hỏi tab Tất cả bằng đúng query key của tab đó khi tab Liên quan rỗng), `InboxPage` nối vào `go`; README translator, ADR-0050 "Bổ sung (107)" một câu. `pnpm typecheck`, `pnpm test` xanh; e2e chạy trên CI |
| 8 Đóng 107b | 2026-12-16 | CI 4fa806d và 1e4bf49 xanh (107 AC-7, AC-18); review APPROVE |
