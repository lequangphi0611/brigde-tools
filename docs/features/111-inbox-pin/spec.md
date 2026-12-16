# 111 — Ghim ở Inbox

- Trạng thái: done
- Tool: translator (use case + route `http/translator-api.ts` + read model `queries/issue-list.ts`; web `features/inbox`). Không chạm Identity & Access, không chạm shell
- Context: **Tracking** (bản ghi Ghim theo (người xem, issue), migration `0034`; Ghim ghi bản ghi Quan tâm tay `on` của 106 trong cùng transaction; read model Inbox thêm khối "Đã ghim", ADR-0013/ADR-0024/ADR-0050)
- Cần UI: **có** (nút Ghim mới trên mọi dòng Inbox, khối "Đã ghim" trên cùng danh sách, cột danh sách hẹp khi panel 112 mở). Đề xuất **có bước design ngắn** (Câu hỏi 14)

> **Nguồn:** dòng 111 của `docs/product/roadmap.md` ("Ghim ở Inbox, riêng từng người: khối "Đã ghim" trên cùng ở cả hai tab, phía trên các nhóm ngày; Ghim tự bật Quan tâm; tên tách khỏi "Pin" của 056"); epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 GATE 3 (8) (user chốt: "**Thêm 111 Ghim ở Inbox** (S): riêng từng người; khối "Đã ghim" trên cùng Inbox ở cả hai tab, phía trên các nhóm ngày; Ghim **tự bật Quan tâm**"), mục 2 (member có "Quan tâm, Ghim của riêng mình"; ghi trạng thái cá nhân không mâu thuẫn "chỉ xem" của 031), mục 3 mục tiêu 5, mục 4 dòng "Quan tâm" (tự bật khi Ghim) và dòng "Inbox", mục 8 dòng 111 ("Còn mở cho analyst: bỏ ghim có gỡ Quan tâm không (gợi ý: không); ghim có tính vào trần 100 không; tên tách khỏi "Pin" của 056"; e2e "Không dự kiến (harness không ghim thì Inbox như cũ)"), M2 (cổng dùng thật trước 107/111), M3, "Không nên cắt" (tách Ghim khỏi Pin ở mọi tên gọi), "ADR cần viết" 3, Phản biện 12 và 14, "Đề xuất thuật ngữ" (`InboxPin`), Câu hỏi mở 4. ADR-0050 mục "Bổ sung (106)" ("Ghi chú cho 111: Ghim tự bật Quan tâm = ghi bản ghi tay `on` lúc ghim (dùng lại `MarkIssueInterested`/repository), không thêm nguồn tự bật; bỏ ghim không ghi gì. 111 chốt"). Campaign `relevant-inbox`: re-lock được uỷ chỉ gồm 031 AC-9/10/11/16, 052 AC-6, 010, 048, 027 AC-7/AC-22. Spec không đổi quyết định đã chốt trong epic.
>
> **Đã đọc (2026-12-16):** `CLAUDE.md`, `apps/app/src/CLAUDE.md`, `apps/app/web/CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/skills/feature/SKILL.md`, `docs/features/_template.md`, `.claude/campaigns/relevant-inbox.md`, epic relevant-inbox (toàn bộ, cả Nhật ký quyết định), epic issue-split-view (Nhật ký, mục 4, Phản biện 2–6, 056, "Đề xuất thuật ngữ", Câu hỏi 1, 3), roadmap dòng 103–112; spec 105 (mục lục, D-4…D-6), 106 (toàn bộ), 107 (toàn bộ), 112 (đầu, Phản biện 1–13, D-1…D-6); ADR-0050 (cả "Bổ sung (109)", "(106)", "(107)"); UL dòng Inbox, Nhóm ngày Inbox (đã ghi "111 thêm `pinned`"), Tab Inbox, Liên quan tới tôi, Quan tâm, Quan tâm tay, Panel issue; `bounded-contexts/tracking.md` mục read model Inbox. Mã: `queries/issue-list.ts`, `contexts/tracking/application/{relevant-issues.ts,issue-interest.ts,tracking-repository.port.ts}`, `sqlite-tracking-repository.ts` (`getManualInterests` chia lô, dòng 453–470), migration `0033-issue-interest.sql`, `http/translator-api.ts` (route `/api/issues`, `/api/issues/:id/interest`, `relevantLoginOf`), `test-harness/identity.ts:115` (xoá `issue_interest`), `test-harness/routes.ts` (`clearAllTables`); web `features/inbox/{InboxPage.tsx,IssueRow.tsx,IssueRow.module.css,RowMarkReadButton.tsx,InboxGroup.tsx,inbox-sections.ts,inbox-search.ts,InboxViewTabs.tsx,api.ts}`, `issue-reader/{IssueReader.tsx,InterestControl.tsx,interest.ts,use-interest.ts,issue-sequence.ts}`, `shared/ui/IconButton.tsx`. E2E: soát bằng grep toàn `e2e/specs/` (Tab/Shift+Tab, `getByRole("button")` không tên, `getByRole("heading")`, `boundingBox`, `toHaveText`/`toContainText` trên dòng, `api/issues`, `gitHubUserLookups`), đọc kỹ `027:572-588`, `107:560-583`, `108:376-392`, `112:183-205, 495-511, 530-560`, `smoke.spec.ts`.

## User story
Là admin hoặc member có translator, tôi muốn ghim vài issue tôi đang theo sát để chúng luôn nằm trong khối "Đã ghim" trên cùng Inbox của riêng tôi (ở cả tab "Liên quan tới tôi" lẫn "Tất cả"), và ghim thì app tự Quan tâm issue đó cho tôi, để không phải cuộn hay tìm lại issue quan trọng khi nó trôi xuống theo ngày.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 105/106 đã có Quan tâm (tự bật + bản ghi tay); 107 có tab; 108 có nhóm ngày và để sẵn `InboxSection.kind = "pinned"` (UL dòng 29). 111 thêm một trạng thái cá nhân mới (Ghim) và một mục đầu danh sách. Không thêm: ghim trên Backlog/Hàng đợi/trang issue (Câu hỏi 1), lý do "đã ghim" trên chuông (Câu hỏi 11), kéo thả sắp xếp (Câu hỏi 9).
2. **"Ghim" khác "Pin" của 056 (epic Phản biện 12).** 111 = ghim **bền, theo người**, chỉ đổi vị trí dòng trong Inbox. 056 (chưa làm) = issue **neo tạm trong trang** để mở popup thứ hai cạnh nó, mất khi đổi trang/F5, UI chữ "Pin"/"Bỏ pin", code `anchor`/`pinnedIssueId` (epic issue-split-view "Đề xuất thuật ngữ"). Chốt tách hẳn: code `InboxPin`, bảng `issue_inbox_pin`, route `…/inbox-pin`, chữ UI "Ghim" / "Bỏ ghim" / "Đã ghim", icon ghim (106 đã để icon sao riêng cho Quan tâm). Không dùng chữ "pin" trần trong tên code của 111. Ghi chú cho `/roadmap replan` epic issue-split-view (orchestrator): 056 giữ "Pin"/neo, **không dịch thành "Ghim"**, và ghi cả hai vào UL. 111 không sửa epic đó.
3. **"Ở cả hai tab" va với định nghĩa tab Liên quan.** ADR-0050 "Bổ sung (107)": tab Liên quan = `keepRelevant` (cùng định nghĩa với chuông). Ghim tự bật Quan tâm nên issue vừa ghim là liên quan; nhưng người dùng có thể **Bỏ quan tâm** (106) một issue đang ghim (bỏ ghim không gỡ Quan tâm, nhưng Bỏ quan tâm thì gỡ). Khi đó issue không còn liên quan mà vẫn đang ghim. Để khối "Đã ghim" thật sự ở **cả hai tab** (quyết định epic), tập dòng của tab Liên quan ở **Inbox** = liên quan ∪ đã ghim (D-3). Chuông **không** đổi (chỉ liên quan ∩ chưa đọc). Đây là quy tắc hiển thị của Inbox, ghi vào ADR-0050 "Bổ sung (111)"; không đổi định nghĩa "liên quan tới tôi" của user.
4. **Trần 100 (epic Câu hỏi 4).** Khối "Đã ghim" là danh sách riêng, **không** tính vào trần 100 của danh sách chính và không bị cắt; dòng đã ghim **không lặp lại** ở nhóm ngày (D-3). Hệ quả: `total`, `nextOmittedUpdatedAt`, ghi chú "Đang hiện 100 / N" và ghi chú nhóm cuối thiếu (108) chỉ tính danh sách chính. Lý do: ghim để "luôn ở trên cùng", issue ghim mà biến mất vì trần thì ghim vô nghĩa; khối do người dùng tự chọn nên nhỏ. Rủi ro: người ghim hàng trăm issue làm khối dài (không đặt trần, Câu hỏi 6).
5. **Khi đang tìm, khối ẩn** (D-3). Tìm là "tra": kết quả cần ở một chỗ, đếm `N issue.` (`inbox-result-status`) và nhóm "Khớp số issue" (108) đúng. Dòng đã ghim khớp tìm hiện trong kết quả như dòng thường, nút Ghim ở trạng thái bật. Xoá ô tìm thì khối hiện lại.
6. **Khối theo lọc trạng thái và project đang xem, không theo tab.** Lọc Mở/Đóng/Tất cả (010) và project đang xem (048) là phạm vi của cả trang; số trên nút Mở/Đóng phải khớp những gì hiện. Issue ghim bị đóng thì rời khối khi lọc Mở (mặc định), hiện lại khi lọc Đóng/Tất cả. Ghim ở project P1 không hiện khi đang xem P2. Câu hỏi 7.
7. **Ghim tự bật Quan tâm và bỏ ghim (epic Phản biện 14, Câu hỏi 4).** Theo ADR-0050 ghi chú cho 111: ghim **mới** ghi bản ghi Quan tâm tay `on` (cùng giờ `Clock`, cùng `UnitOfWork`), dùng lại `saveManualInterest` của 106, không thêm nguồn tự bật; bỏ ghim không ghi gì (Quan tâm giữ nguyên; muốn bỏ thì bấm Bỏ quan tâm). Ghim lại một issue đang ghim (PUT lặp) không ghi lại Quan tâm, để không đè một lần Bỏ quan tâm sau đó (Câu hỏi 3, 4). Hệ quả thấy được: ghim một issue chưa đọc không liên quan làm nó vào chuông với lý do "Bạn đang quan tâm" (109).
8. **Người chưa khớp GitHub vẫn có Ghim** (khác 106 ẩn nút Quan tâm). Với người chưa khớp, khối "Đã ghim" **có tác dụng thấy được** (đưa issue lên đầu Inbox) mà không cần login; Quan tâm tự bật vẫn được ghi (route 106 nhận người chưa khớp) và có hiệu lực khi người đó khớp sau. Hệ quả: mọi dòng Inbox của mọi người có thêm một nút, kể cả trong e2e đã khoá (harness chưa khớp). Đã soát: không e2e đã khoá nào vỡ (mục "Re-lock e2e đã khoá"), nhưng phải xác nhận bằng chạy toàn bộ e2e (AC-16). Phương án ẩn như 106: Câu hỏi 2.
9. **Đổi khối làm mất focus.** Bấm Ghim thì dòng chuyển từ nhóm ngày sang khối "Đã ghim" (khác `ul` cha → React dựng lại phần tử), focus trên nút mất về `body`. Phải trả focus về nút Ghim của cùng issue ở chỗ mới; dòng không còn trong danh sách (vd bỏ ghim một issue đã Bỏ quan tâm ở tab Liên quan) thì focus link của dòng kế tiếp theo thứ tự hiển thị, không có thì dòng trước (D-6, AC-13).
10. **Panel 112 và j/k.** Dãy j/k = dòng dàn phẳng từ các mục theo thứ tự hiển thị (108 D-1), nên khối "Đã ghim" đứng đầu dãy. Ghim/bỏ ghim khi panel mở (chế độ cạnh nhau ≥ 1200px, danh sách dùng được) không đổi issue đang xem, không đóng panel. Chế độ phủ (< 1200px) danh sách bị che nên không ghim được từ dòng: chấp nhận vì Câu hỏi 1 chọn chỉ có nút trên dòng.
11. **Cổng dùng thật M2** (như 107 Phản biện 10): campaign đã gồm 111; 111 không có định nghĩa liên quan riêng nên làm ngay (Câu hỏi 13).
12. **Không cần ADR mới.** ADR-0050 (Accepted) đã là "ADR cần viết 3" của epic gồm Ghim và đã để ghi chú cho 111; 111 ghi mục "Bổ sung (111)" lúc implement. Một migration `0034`. Không port mới, không event, không route harness mới.
13. **Cỡ: S** (như roadmap). Một bảng, hai use case, một route, read model tách khối, một nút trên dòng + một mục đầu danh sách. Rủi ro lớn nhất là UI (nút thứ hai trên dòng ở cột hẹp 112, trả focus), nên có design ngắn.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Bản ghi Ghim (Tracking)
- Ghim là trạng thái cá nhân theo (người xem, issue): có hàng = đang ghim, vắng = không ghim. Kiểu domain `InboxPin = { issueId: string; pinnedAt: string }` (`pinnedAt` ISO UTC từ `Clock`).
- **Lưu**: bảng `issue_inbox_pin (viewer_id TEXT NOT NULL, issue_id TEXT NOT NULL REFERENCES issue (id), pinned_at TEXT NOT NULL, PRIMARY KEY (viewer_id, issue_id)) STRICT` (migration `0034`; `viewer_id` dạng `user:<id>` như `issue_interest`, ADR-0029/0048). Không gieo dữ liệu. Không dọn khi quyền xem đổi hay project bị bỏ (phạm vi tính lúc đọc, như dấu đọc và bản ghi Quan tâm tay).
- Theo **người xem**, không theo GitHub login (đổi login giữ ghim).
- `TrackingRepository` thêm: `getInboxPins(viewer, issueIds): Map<issueId, pinnedAt>` (chia lô 500 như `getManualInterests`), `saveInboxPin(viewer, issueId, pinnedAt): boolean` (`true` khi tạo mới; đã có thì giữ `pinned_at` cũ, trả `false`), `deleteInboxPin(viewer, issueId): void`.

### D-2. Use case (Tracking application)
- `PinInboxIssue.run(viewer, issueId, scope)` / `UnpinInboxIssue.run(viewer, issueId, scope)` (`contexts/tracking/application/inbox-pin.ts`), trong một `UnitOfWork`: issue không có hoặc ngoài phạm vi (`isIssueInScope`, như `issue-interest.ts`) → `issue_not_found`; còn lại:
  - Ghim: `created = saveInboxPin(viewer, issueId, now)`; nếu `created` thì `saveManualInterest(viewer, issueId, { state: "on", at: now })` (cùng `now`). Trả `ok`.
  - Bỏ ghim: `deleteInboxPin` (không có hàng cũng `ok`). Không đụng bản ghi Quan tâm.
- Không kiểm GitHub login, nhận cả issue chỉ có mốc (UI không gửi). Không event, không job, không đổi `Issue.listening`, dấu đọc, mốc đọc, `assignedAt`.

### D-3. Read model `IssueListQuery.list`
Thứ tự (thêm vào 107): project đang xem → tìm → **đọc ghim** (`getInboxPins(viewer, idsCandidates)`, một lần, mọi tab, mọi người xem) → tab → `counts` → lọc trạng thái → sắp → **tách khối** → trần 100 → `nextOmittedUpdatedAt`.
- **Tab Liên quan**: `candidates = keepRelevant(…, candidatesKhôngGhim, relevantTo) ∪ candidatesĐãGhim`, giữ thứ tự gốc (issue đã ghim không cần qua `keepRelevant`, bớt lần đọc). Tab Tất cả, người chưa khớp: như 107.
- `counts` tính trên `candidates` (gồm cả dòng ghim). Tab Tất cả / chưa khớp: dòng ghim vốn đã thuộc tập này, nên `counts` y hệt 107.
- **Không tìm** (`q` rỗng): sau lọc trạng thái và sắp, `pinned` = dòng có ghim (thứ tự `Issue.updatedAt` giảm dần, như danh sách); danh sách chính = phần còn lại; trần 100, `total`, `nextOmittedUpdatedAt` chỉ trên danh sách chính. Khối không bị cắt.
- **Đang tìm**: `pinned = []`; dòng ghim nằm trong kết quả như 107.
- `IssueListRow` thêm `pinned: boolean`; `IssueListView` thêm `pinned: IssueListRow[]` (luôn có, `[]` khi tìm hoặc không ghim). Read state, title, bản dịch đọc cho cả dòng ghim (cùng snapshot). Dòng ghim `matchedByNumber = false`.
- Không có project / `seq` không tồn tại: như cũ, `pinned: []`.

### D-4. Route
- **`PUT /api/issues/:id/inbox-pin`** (mới, `{ tool: "translator", access: "self" }`, cả member): thân `{ pinned: boolean }` (zod strict; sai → `400 invalid_input`); `issue_not_found` → 404; `200 { pinned }`. **Không** gọi `githubIdentityOf` (không đổi số lần tra, 104 AC-11). Chú thích "28 route" của `registerTranslatorApi` → 29.
- `GET /api/issues`: chỉ thêm trường (D-3). Không route khác đổi, không tín hiệu mới: route `self` 2xx phát mọi chủ đề translator tới kết nối của người gọi (052 D-3), nên tab khác của cùng người (cùng trình duyệt, SharedWorker) tự tải lại Inbox và chuông; người khác không nhận.

### D-5. Web: dữ liệu và logic
- `api.ts`: `IssueRowDto.pinned`, `IssueListDto.pinned`, `putInboxPin(issueId, pinned)`.
- `inbox-sections.ts`: `InboxSectionKind` thêm `"pinned"`; `groupInboxRows(rows, now, { nextOmittedUpdatedAt, pinned })` đặt mục `pinned` (nhãn "Đã ghim") **đầu tiên** khi `pinned` không rỗng, rồi `number_match`, rồi `day` (hai mục đầu không cùng lúc vì khối ẩn khi tìm). Id tiêu đề `inbox-group-pinned`. `inboxRowTime("pinned", …)` như `number_match` (ngày + giờ, vì khối không có tiêu đề ngày). `flattenSections` giữ thứ tự → dãy j/k bắt đầu từ khối.
- `inbox-search.ts` `listKind`: `"list"` khi `issues.length + pinned.length > 0` (tab Liên quan chỉ có dòng ghim không phải rỗng).
- Logic nút (thuần, `inbox-pin.ts`): `pinButtonView(pinned)` → `{ pressed, tooltip, next }`, copy D-7.
- Hook `use-inbox-pin.ts`: `useMutation` không cập nhật trước; xong thì `invalidateQueries` tiền tố `issueListQueryKeyBase`, chuông (`invalidateBell`) và trang issue của issue đó (`interest` có thể đổi); chống bấm lặp bằng cờ đồng bộ (như `use-interest.ts`). Lỗi gắn theo dòng.

### D-6. Web: UI (designer chốt kiểu và chữ)
- **Nút Ghim** trên **mọi** dòng Inbox (khối "Đã ghim", nhóm ngày, nhóm khớp số), người xem nào cũng có (D-1 không cần login): `button` ngoài `<a>` (anh em của link, cùng vùng `.action` với `RowMarkReadButton`), icon ghim, tên truy cập **cố định "Ghim"** + `aria-pressed` (mẫu nút Quan tâm 106, WCAG 2.5.3), `data-testid="issue-row-pin"`, `data-state="on|off"`; tooltip "Ghim lên đầu Inbox" / "Bỏ ghim". Đang gửi: `aria-busy` + `aria-disabled`, không `disabled` (giữ focus). Lỗi: `issue-row-pin-error` (`role="status"`) dưới dòng như `issue-row-mark-error`.
- **Khối "Đã ghim"**: dùng `InboxGroup` với `data-kind="pinned"`, `h2` "Đã ghim" (`inbox-group-label`), `ul` mang tên nhóm. Tiêu đề **không chứa chữ "Inbox"** (`107:583`, `108:391`, `smoke.spec.ts:6` đếm/khớp heading "Inbox" không `exact`).
- **Trả focus** sau khi ghim/bỏ ghim (Phản biện 9): nút Ghim của cùng issue ở chỗ mới; không còn dòng → link dòng kế tiếp theo thứ tự hiển thị, không có thì dòng trước.
- Cột hẹp (panel 112 mở, ≈ 316px nội dung) và màn 390px: hai nút trên dòng không làm title mất hẳn; designer chốt (ẩn giờ trước như 112, nút 32px).
- Không thêm nút Ghim trên trang issue, panel, Backlog (Câu hỏi 1).

### D-7. Copy (designer có thể chỉnh trước bước e2e)
| Chỗ | Copy |
|---|---|
| Tên truy cập nút (mọi trạng thái) | Ghim |
| Tooltip khi chưa ghim | Ghim lên đầu Inbox |
| Tooltip khi đang ghim | Bỏ ghim |
| Tiêu đề khối | Đã ghim |
| Lỗi khi ghim | Không ghim được, hãy thử lại. |
| Lỗi khi bỏ ghim | Không bỏ ghim được, hãy thử lại. |

### D-8. Không đổi
- Chuông, lý do (109: ghim hiện là "Bạn đang quan tâm" qua bản ghi tay), "Đánh dấu tất cả", số chưa đọc `/projects` (048/103), toast, hàng đợi, Backlog, trang issue (nút Quan tâm 106 phản ánh Quan tâm tự bật do ghim).
- Tab (107), nhóm ngày và nhóm khớp số (108), panel (112), quy tắc 027 AC-21 (issue rời danh sách khi panel mở thì j/k không làm gì).

## Acceptance criteria
Dữ liệu chung e2e (như 107): `NOW = 2026-12-01T03:00:00Z`, `timezoneId = "Asia/Ho_Chi_Minh"`, cửa sổ 1280×800. "Khớp `fake-user`" = `setGitHubUsers(["fake-user"])` rồi mở `/`. **Board R** của 107 (project `org:fake/1`, issue đã tải nội dung, đã dịch, chưa đọc): I_A (`acme/web#12`, assignees `["Fake-User"]`, 02:50Z), I_B (`#13`, không gì, **2026-11-30T05:00Z**, "Hôm qua"), I_C (`#14`, comment "@fake-user …" của `dong-nghiep`, 02:40Z), I_D (`#15`, comment tác giả `fake-user`, 02:30Z), I_E (`#16`, comment "`@fake-user` を参照", 02:20Z), I_G (`#17`, assignees `["fake-user"]`, **đóng**, 02:10Z). Liên quan tới `fake-user`: I_A, I_C, I_D, I_G. "Ghim X" = bấm `issue-row-pin` trong dòng X. `data-testid`, thuộc tính, mã lỗi là hợp đồng; tên mới theo D-6/D-7 trừ khi designer đổi trước bước e2e.

```gherkin
Scenario: AC-1 Migration 0034 (SQLite :memory:)
  Then sau migrate có bảng issue_inbox_pin (viewer_id, issue_id, pinned_at) STRICT, khoá chính (viewer_id, issue_id), issue_id tham chiếu issue(id)
  And phiên bản schema mới nhất là 34 (run-user.test.ts); clearAllTables và /__test__/identity/clear xoá bảng này

Scenario: AC-2 Lưu ghim (repository, SQLite :memory:)
  Given viewer V, W; issue X1…X600
  When saveInboxPin(V, X1, T1) rồi saveInboxPin(V, X1, T2)
  Then lần đầu trả true, lần sau false; getInboxPins(V, [X1]) = { X1 → T1 }
  And getInboxPins(W, [X1]) rỗng; deleteInboxPin(V, X1) rồi getInboxPins(V, [X1]) rỗng; deleteInboxPin khi không có hàng không lỗi
  And getInboxPins(V, 600 id) trả đúng mọi ghim (chia lô, không lỗi giới hạn tham số SQLite)

Scenario: AC-3 Use case Ghim / Bỏ ghim (SQLite :memory:)
  Given issue I trong phạm vi của member M (board B), issue J ngoài phạm vi; Clock = T1
  When PinInboxIssue.run(M, I, scope)
  Then ok; ghim (M, I) pinned_at T1; bản ghi Quan tâm tay của M với I = { on, T1 }
  When Clock = T2, RemoveIssueInterest.run(M, I) rồi Clock = T3, PinInboxIssue.run(M, I) lần nữa
  Then ok; pinned_at vẫn T1; bản ghi Quan tâm tay vẫn { off, T2 } (ghim lặp không đè Bỏ quan tâm)
  When UnpinInboxIssue.run(M, I)
  Then ok; không còn ghim; bản ghi Quan tâm tay không đổi; UnpinInboxIssue lần nữa vẫn ok
  And Pin/Unpin với J, hoặc id không tồn tại → issue_not_found, không ghi gì
  And không phát event, không đổi dấu đọc, mốc đọc, assignedAt, Issue.listening, hàng đợi (so trước/sau)

Scenario: AC-4 Read model Inbox có khối Đã ghim (SQLite :memory:)
  Given project đang xem P: X1 (assign "fake-user", 05:00), X2 (không gì, 04:00), X3 (không gì, 03:00), X4 (không gì, đóng, 02:00), X5 (Quan tâm tay off của viewer, 01:00); viewer ghim X2, X4, X5 và Y1 (project khác); viewer khác ghim X3
  When list({ viewer, scope }) (chưa khớp, không tìm, lọc Mở)
  Then pinned = [X2, X5] (ghUpdatedAt giảm dần), mỗi dòng pinned true; issues = X1, X3 (pinned false); counts = { open: 4, closed: 1 }; total = 2
  And state "closed" → pinned = [X4], issues = []; state "all" → pinned = [X2, X4, X5], issues = [X1, X3]
  When list({ viewer, scope, relevantTo: "fake-user" }) (tab Liên quan)
  Then pinned = [X2, X5] (X5 đang ghim dù đã Bỏ quan tâm); issues = [X1]; counts.open = 3
  When cùng lời gọi với view "all"
  Then pinned = [X2, X5]; issues = [X1, X3]; counts như khi chưa khớp
  When q = "X" (tìm khớp mọi title) ở tab Tất cả
  Then pinned = []; issues gồm X2, X5 với pinned true; total và counts như 107
  And trần: 101 issue không ghim + 3 issue ghim → issues 100 dòng không ghim, pinned 3 dòng, total 101, nextOmittedUpdatedAt = dòng không ghim thứ 101
  And Y1 (project khác) và ghim của viewer khác không hiện; issue chỉ có mốc đang ghim không hiện
  And tab Liên quan: keepRelevant không nhận id của X2, X5 (đã ghim); tab Tất cả không gọi getAssigneeSets, getManualInterests, listRelevanceContents (107 AC-2 giữ); getInboxPins gọi đúng một lần mỗi list

Scenario: AC-5 HTTP
  Then PUT /api/issues/:id/inbox-pin { pinned: true } → 200 { pinned: true }; { pinned: false } → 200 { pinned: false }
  And thân thiếu/sai kiểu/trường thừa → 400 { error: "invalid_input" }; issue không có hoặc ngoài phạm vi member → 404 { error: "issue_not_found" }
  And member (chỉ xem board được cấp) gọi được (mức self, không 403); route không gọi githubIdentityOf
  And GET /api/issues trả pinned[] và issues[].pinned theo D-3; bảng route có route mới mức self

Scenario: AC-6 Web: logic thuần
  Then groupInboxRows(rows, now, { nextOmittedUpdatedAt: null, pinned: [P1, P2] }) có mục đầu kind "pinned" nhãn "Đã ghim" gồm P1, P2, rồi các mục day; pinned rỗng → như 108
  And inboxSectionHeadingIds cho mục pinned = "inbox-group-pinned"; inboxRowTime("pinned", iso, now) = như "number_match"; flattenSections bắt đầu bằng dòng ghim
  And listKind: issues rỗng, pinned 1 dòng → "list"; cả hai rỗng → như 107
  And pinButtonView(false) = { pressed: false, tooltip: "Ghim lên đầu Inbox", next: true }; pinButtonView(true) = { pressed: true, tooltip: "Bỏ ghim", next: false }

Scenario: AC-7 Ghim đưa issue lên khối Đã ghim, bỏ ghim trả về nhóm ngày
  Given fake-user chưa khớp; một board R
  When mở "/"
  Then không có inbox-group data-kind "pinned"; mọi issue-row có "issue-row-pin" aria-pressed "false"
  When ghim I_E
  Then mục inbox-group đầu tiên có data-kind "pinned", nhãn "Đã ghim", chỉ issue-row I_E (issue-row-pin aria-pressed "true")
  And nhóm "Hôm nay" là I_A, I_C, I_D; nhóm "Hôm qua" là I_B; I_E không lặp ở nhóm ngày; "inbox-count-open" = "5"
  When ghim I_B, tải lại trang
  Then khối "Đã ghim" là I_E, I_B (theo cập nhật mới nhất trước)
  When bỏ ghim I_E rồi bỏ ghim I_B
  Then không còn mục data-kind "pinned"; nhóm "Hôm nay" là I_A, I_C, I_D, I_E; nhóm "Hôm qua" là I_B

Scenario: AC-8 Khối Đã ghim ở cả hai tab
  Given khớp fake-user; một board R; fake-user ở tab Liên quan (I_A, I_C, I_D)
  When bấm tab "Tất cả", ghim I_B
  Then khối "Đã ghim" là I_B ở tab Tất cả
  When bấm tab "Liên quan tới tôi"
  Then khối "Đã ghim" là I_B; nhóm "Hôm nay" là I_A, I_C, I_D; "inbox-count-open" = "4"
  When mở panel I_B, bấm "issue-interest" (Bỏ quan tâm), đóng panel
  Then ở tab Liên quan khối "Đã ghim" vẫn là I_B
  When bỏ ghim I_B
  Then không còn issue-row I_B ở tab Liên quan; tab "Tất cả" có I_B ở nhóm "Hôm qua"

Scenario: AC-9 Ghim tự bật Quan tâm; bỏ ghim không gỡ
  Given khớp fake-user; một board R (I_B chưa đọc, không liên quan); mở "/" rồi tab "Tất cả"
  Then chuông không có mục I_B
  When ghim I_B
  Then trong 10 giây chuông có mục I_B với "bell-item-reason" data-reason "interested"
  When bỏ ghim I_B
  Then chuông vẫn có mục I_B
  When mở panel I_B
  Then "issue-interest" có aria-pressed "true"

Scenario: AC-10 Ghim riêng từng người; tab khác của cùng người tự cập nhật
  Given một board R; member DN (board org:fake/1) chưa khớp; fake-user chưa khớp mở "/" ở trang 1 và trang 2 (cùng trình duyệt)
  When ở trang 1 ghim I_A
  Then trong 10 giây trang 2 có khối "Đã ghim" gồm I_A, trang 2 không tải lại
  When DN mở "/"
  Then DN không có mục data-kind "pinned"; dòng I_A của DN có issue-row-pin aria-pressed "false"
  When DN ghim I_D
  Then khối của DN là I_D; tải lại trang 1 của fake-user: khối vẫn chỉ I_A
  And không có response 403 nào trong lúc DN ghim

Scenario: AC-11 Tìm: khối ẩn, dòng ghim ở trong kết quả
  Given fake-user chưa khớp; một board R; đã ghim I_E
  When tìm "課題"
  Then không có mục data-kind "pinned"; có issue-row I_E với issue-row-pin aria-pressed "true"; "inbox-result-status" chứa số dòng kết quả (gồm I_E)
  When tìm "16"
  Then nhóm data-kind "number_match" chỉ gồm I_E
  When xoá ô tìm
  Then khối "Đã ghim" là I_E

Scenario: AC-12 Lọc trạng thái và project đang xem
  Given fake-user chưa khớp; project P1 board R; project P2 board có I_X; đang xem P1
  When bấm "inbox-state-closed", ghim I_G, bấm "inbox-state-open"
  Then không có mục data-kind "pinned"; "inbox-count-closed" = "1"
  When bấm "inbox-state-all"
  Then khối "Đã ghim" là I_G
  When ghim I_A, đổi project đang xem sang P2 bằng ô project trên sidebar
  Then không có mục data-kind "pinned"; có issue-row I_X
  When đổi lại P1 (lọc Tất cả giữ nguyên)
  Then khối "Đã ghim" là I_A, I_G

Scenario: AC-13 Panel, j/k và focus
  Given fake-user chưa khớp; một board R; đã ghim I_D
  When bấm dòng I_A (panel cạnh nhau) rồi nhấn k
  Then panel chuyển sang I_D (đầu dãy là khối Đã ghim); nhấn j về I_A
  When (panel đang mở I_A) ghim I_C bằng nút trên dòng
  Then panel vẫn hiện I_A (URL "/issues/I_A"); khối "Đã ghim" là I_C, I_D; nút issue-row-pin của I_C đang có focus
  When đóng panel, focus nút ghim của I_C, nhấn Enter (bỏ ghim)
  Then I_C về nhóm "Hôm nay"; nút issue-row-pin của I_C có focus, aria-pressed "false"

Scenario: AC-14 Lỗi khi ghim
  Given fake-user chưa khớp; một board R; PUT /api/issues/*/inbox-pin trả 500 (page.route)
  When ghim I_A
  Then có "issue-row-pin-error" chữ "Không ghim được, hãy thử lại." trong dòng I_A; issue-row-pin vẫn aria-pressed "false"; không có mục data-kind "pinned"
  When bỏ chặn, ghim I_A lần nữa
  Then không còn "issue-row-pin-error"; khối "Đã ghim" là I_A

Scenario: AC-15 Truy cập
  Given fake-user chưa khớp; một board R; đã ghim I_E
  Then trong dòng I_A getByRole("button", { name: "Ghim", exact: true }) có aria-pressed "false"; trong dòng I_E có aria-pressed "true"
  And getByRole("heading", { level: 2, name: "Đã ghim", exact: true }) hiện; getByRole("list", { name: "Đã ghim", exact: true }) chỉ chứa issue-row I_E
  And getByRole("heading", { name: "Inbox" }) vẫn đúng một phần tử
  When focus nút Ghim của I_A
  Then tooltip "Ghim lên đầu Inbox" hiện; nhấn Space thì I_A vào khối "Đã ghim"

Scenario: AC-16 E2E đã khoá
  Then toàn bộ e2e/specs/** xanh không sửa; e2e/specs.lock.json chỉ thêm dòng 111

Scenario: AC-17 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản 111 trên máy thật; admin đã khớp, một member qua LAN
  When admin ghim 2 issue, member ghim 1 issue khác
  Then mỗi người chỉ thấy khối của mình ở cả hai tab; issue ghim có trên chuông khi có bản dịch mới (Quan tâm tự bật)
  And cột danh sách khi panel mở (≥ 1200px) và màn hẹp vẫn đọc được title, hai nút không chồng
  And thời gian GET /api/issues (DevTools) trên board thật trước/sau khi có ghim (chỉ số ms)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (SQLite `:memory:`) | test migration hiện có + `apps/app/src/cli/user/run-user.test.ts` (schema 34) |
| AC-2 | unit (SQLite `:memory:`) | `apps/app/src/tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-3 | unit (SQLite `:memory:`) | `apps/app/src/tools/translator/contexts/tracking/application/inbox-pin.test.ts` (mới) |
| AC-4 | unit (SQLite `:memory:` + spy) | `apps/app/src/tools/translator/queries/issue-list.test.ts` |
| AC-5 | unit (HTTP `app.request`) | `apps/app/src/server/identity/identity-api.test.ts` (cạnh 105/106/107, cần member) + `api-route.test.ts` |
| AC-6 | unit (web) | `apps/app/web/src/tools/translator/features/inbox/{inbox-sections,inbox-search,inbox-pin}.test.ts` |
| AC-7 … AC-15 | e2e | `e2e/specs/111-inbox-pin.spec.ts` (mới) |
| AC-16 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-17 | thủ công | `docs/spikes/diagnose.md` mục "Kiểm liên quan tới tôi (105)" thêm phần 111 |

Ghi chú cho e2e-writer: dữ liệu và helper (`createMember`, khớp, `seedIssues` có `comments[].author`) lấy theo `e2e/specs/107-inbox-relevant-tab.spec.ts`; cửa sổ chờ 10 giây và dấu "không tải lại" như 105/107; AC-9 chuông mở bằng helper của 109; AC-10 trang 2 là `context.newPage()` cùng context (SharedWorker 052); AC-14 chặn bằng `page.route` như 106 AC-17; AC-13 chạy ở 1280×800 (chế độ cạnh nhau của 112). Không cần route harness mới.

### Re-lock e2e đã khoá
**Không cần.** 111 thêm DOM ở hai chỗ: (a) một nút `issue-row-pin` trên **mọi** dòng Inbox của mọi người (kể cả harness chưa khớp, D-6); (b) mục `data-kind="pinned"` + `h2` chỉ khi có ghim (không e2e nào ghim). Đã soát bằng grep toàn `e2e/specs/` những chỗ nhạy với (a):

| File:dòng | Kiểm gì | Vì sao vẫn xanh |
|---|---|---|
| `027-issue-side-panel.spec.ts:572-588` (AC-22) | Shift+Tab từ panel rơi vào `main` | phần tử focus được cuối của danh sách thành nút Ghim của dòng cuối, vẫn trong `main` |
| `112-issue-panel-non-modal.spec.ts:495-511` (AC-10) | Tab ≤ 40 lần thì focus rời danh sách vào panel | 2 dòng × (link + Ghim [+ đánh dấu đã đọc]) ≤ 6 điểm dừng |
| `112…:183-205` (AC-1) | mép phải mọi `issue-row` ≤ mép trái panel; link dòng D không bị che | nút nằm trong `li`, `li` co theo cột danh sách; link vẫn ở trái nút |
| `112…:532` (AC-11) | `rows.nth(1).locator("a").first().click()` | nút Ghim là `button`, không phải `a` |
| `107-inbox-relevant-tab.spec.ts:582-583` (AC-15), `108-inbox-day-groups.spec.ts:376-392` (AC-1), `smoke.spec.ts:6` | heading trong danh sách chỉ là nhãn ngày; heading "Inbox" (không `exact`) đúng một | không ghim thì không có `h2` mới; tiêu đề khối "Đã ghim" không chứa "Inbox" (D-6) |
| `107…:620` (AC-15) | `getByRole("button", { name: "Tất cả", exact: true })` một phần tử | tên nút là "Ghim" |
| `010-inbox-filter-search.spec.ts:129-130, 171, 205`, `011-translate-now.spec.ts:133, 363`, `027…:382, 391`, `052-sse-push-updates.spec.ts:208, 494` | `toContainText` trên dòng | chỉ thêm chữ tooltip/tên, không bỏ chữ cũ |
| `031-translator-member-readonly.spec.ts:137-159` | không có response 403 khi member dùng trang | member không bấm Ghim trong 031; route mới mức `self` không 403 |
| `104-my-github-login.spec.ts:186, 248-251` | số lần tra GitHub login | route ghim không gọi `githubIdentityOf`; Inbox không đổi cách tra (107) |
| `029:242`, `032:215`, `067:234` | `GET /api/issues` mã/chuỗi JSON | chỉ thêm trường `pinned` |

Không e2e nào dùng `getByRole("button")` không tên trong dòng Inbox, `boundingBox` của `issue-row` ngoài 112 AC-1, hay `toHaveText` (bằng đúng) trên dòng. Phải xác nhận bằng chạy toàn bộ e2e ở bước verify (AC-16). Nếu GATE 1 chọn phương án ẩn nút với người chưa khớp (Câu hỏi 2b) thì (a) không còn trong e2e cũ.

## Tác động domain
- Thuật ngữ mới / sửa (→ `ubiquitous-language.md`, **chưa sửa** theo chỉ dẫn orchestrator lượt này; implementer thêm ở bước docs): **Ghim (Inbox)** (`InboxPin { issueId, pinnedAt }`, bảng `issue_inbox_pin`, `PinInboxIssue`, `UnpinInboxIssue`, route `PUT /api/issues/:id/inbox-pin`, `IssueListView.pinned`, `IssueListRow.pinned`, khối "Đã ghim"; **khác "Pin" của 056** (neo trong trang, `anchor`)); sửa **Inbox** (khối Đã ghim trên cùng, tab Liên quan gồm cả dòng ghim), **Nhóm ngày Inbox** (`kind` `pinned` đã có, bỏ chữ "111 thêm"), **Quan tâm tay** (nguồn: Ghim mới ghi `on`).
- Aggregate / invariant (Tracking): ghim theo (người xem, issue), có hàng = đang ghim; ghim mới ghi Quan tâm tay `on` cùng thời điểm, ghim lặp và bỏ ghim không đổi Quan tâm; ghim không đổi read state, listen, hàng đợi. Invariant read model: khối Đã ghim = dòng ghim ∩ project đang xem ∩ lọc trạng thái (không theo tab), ẩn khi tìm, không lặp ở nhóm ngày, không tính vào trần 100; tab Liên quan ở Inbox = liên quan ∪ đã ghim (chuông không đổi).
- Event: không.
- Port: không port mới; `TrackingRepository` thêm `getInboxPins`, `saveInboxPin`, `deleteInboxPin`. Read model `IssueListQuery.list` đọc ghim; DTO thêm `pinned` → `bounded-contexts/tracking.md` mục read model Inbox.
- Migration: **`0034`** (`issue_inbox_pin`). Không story nào trên nhánh lấy `0034` (mới nhất `0033` của 106).
- ADR: **không ADR mới**. Khi implement: ADR-0050 thêm mục **"Bổ sung (111)"** (bảng ghim theo người xem; ghim mới ghi Quan tâm tay `on`, ghim lặp/bỏ ghim không ghi; tab Liên quan ở Inbox = liên quan ∪ đã ghim; khối ngoài trần 100, ẩn khi tìm; route `self` không tra GitHub identity) và sửa dòng "Ghi chú cho 111" thành đã chốt.

## UI (nếu có)
Canvas: https://claude.ai/artifact/UeBFzq3rXBFM9HamPrtDEv (8 artboard: Main 1440 tab Liên quan tới tôi, TatCa 1440 tab Tất cả, Panel1280 cột danh sách hẹp khi panel 112 mở, Toi theme tối 1280 có panel, Hep390, ChuaKhop người chưa khớp, TrangThai các trạng thái nút, FocusTraVe focus và trả focus). Chờ GATE 2.

**Nút Ghim (`RowPinButton.tsx` trong `features/inbox`, CSS ở `IssueRow.module.css`)**
- Có trên **mọi** dòng Inbox (khối "Đã ghim", nhóm ngày, nhóm khớp số), mọi người xem (đã khớp hay chưa).
- Vị trí: vùng hành động ở mép phải dòng, **sau** nút "Đánh dấu đã đọc". Một wrapper `.action` cho cả hai nút (`display: flex; align-items: center; padding-right: var(--space-2)`; không gap, hai ô 32px liền nhau). Nút Ghim luôn là ô cuối nên **thẳng cột** ở dòng đã đọc và chưa đọc. Thứ tự DOM = thứ tự Tab = thứ tự nhìn: link dòng → `issue-row-mark-read` (nếu chưa đọc) → `issue-row-pin`. Lỗi (`issue-row-mark-error`, `issue-row-pin-error`) là anh em sau `.action`, `grid-column: 1 / -1`.
- `<button type="button">` riêng (không dùng `IconButton`, vì `IconButton` đặt `disabled` khi bận và lấy tooltip từ `label`), bọc `Tooltip` (bên trái, mặc định). Ô vuông `--control-h` (32px), viền 1px trong suốt, `--radius-md`, nền trong suốt, như `IconButton`.
- Thuộc tính: `aria-label="Ghim"` (cố định mọi trạng thái), `aria-pressed="true|false"`, `data-testid="issue-row-pin"`, `data-state="on|off"`. Đang gửi: `aria-busy="true"` + `aria-disabled="true"`, **không** `disabled` (giữ focus); bấm lặp bị bỏ qua.
- **off**: icon nét, màu `--ink-muted`. **on**: thân ghim tô đặc (`fill: currentColor`), màu `--ai`. Khác cả hình lẫn màu. Không nền `--ai-soft` (cột nút trong khối sẽ thành một dải ô màu). Hover cả hai: nền `--surface-2`, off đổi icon sang `--ink`. Đang gửi: `opacity: 0.6; cursor: progress`, `aria-pressed`/`data-state` giữ giá trị server tới khi có response. Focus: `:focus-visible` chung của `base.css`. Selector theo `[aria-pressed="true"]`, `[aria-busy="true"]`.
- Icon mới `IconPin` trong `shared/ui/Icons.tsx`: đinh ghim nghiêng 45°, viewBox 16, nét 1.5px, `aria-hidden`; hai path: thân `M9.5 2.5l4 4-1.25.5-2.5 2.5-.25 3-6-6 3-.25 2.5-2.5z` (path đầu, nơi dùng tô bằng CSS) và kim `M6.5 9.5l-4 4`. Khác sao (106), check, chấm, "Theo dõi lại".
- Lỗi: `<p class="t-meta" role="status" data-testid="issue-row-pin-error">` dưới dòng, màu `--status-failed`, padding như `issue-row-mark-error`. Hiện khi lần gửi cuối lỗi và không còn đang gửi; mất khi gửi lại. Dòng không đổi chỗ, focus giữ trên nút.

**Khối "Đã ghim"**
- `InboxGroup` với `data-testid="inbox-group"` `data-kind="pinned"`, đứng đầu danh sách (sau câu "Issue đã tải nội dung…", trước mọi nhóm ngày), ở cả hai tab và với người chưa khớp; không vẽ khi không có dòng ghim hoặc đang tìm.
- Tiêu đề `<h2 id="inbox-group-pinned" class="t-title-section" data-testid="inbox-group-label">` gồm `IconPin` 16px màu `--ink-muted` (`aria-hidden`) + chữ "Đã ghim"; `display: flex; align-items: center; gap: var(--space-2)`. Tên truy cập và `textContent` đúng "Đã ghim" (không chứa "Inbox"). `ul` có `aria-labelledby="inbox-group-pinned"`.
- Không nền, không viền riêng (kẻ chứ không đổ bóng): khoảng cách với nhóm sau như giữa hai nhóm (`margin-top: var(--space-3)`). Icon ở tiêu đề là chỗ khác biệt với nhóm ngày.
- Giờ trên dòng trong khối: `inboxRowTime("pinned", …)` = như `number_match` (`HH:mm` nếu hôm nay, `dd/MM HH:mm` nếu ngày khác cùng năm, `dd/MM/yyyy HH:mm` nếu khác năm).

**Cột hẹp và cửa sổ hẹp** (container `.list`, `@container (max-width: 519px)`)
- Panel 112 cạnh nhau (`html[data-issue-panel="side"]`, cột ≈ 316px nội dung): giữ quy tắc 112 (ẩn giờ và dấu `·`, giữ `repo#số`, dòng 44px một hàng). Nút 32px giữ nguyên. Dòng chưa đọc còn ≈ 130px cho title (cắt bằng `…`), dòng đã đọc ≈ 160px. Thanh tab `gap: var(--space-4)` như 107.
- Không phải panel cạnh nhau (cửa sổ 390, `html:not([data-issue-panel="side"])`): link dòng thành hai hàng, `grid-template-columns: 8px minmax(0, 1fr); grid-template-areas: "dot title" ". meta"; row-gap: 2px`, meta căn trái dưới title, **giữ giờ** (108). Dòng ≈ 60px. Hai nút căn giữa theo chiều dọc. Lý do: một hàng ở 390 chỉ còn ≈ 120px cho title.
- Chế độ phủ (< 1200px): danh sách bị che, không ghim được từ dòng (Phản biện 10).

**Theme tối**: chỉ token, không giá trị riêng. Dòng đang mở trong panel (`--ai-soft`) + nút on (`--ai`) đạt tương phản ở cả hai theme.

**Focus và trả focus** (state ở `InboxPage`)
- Lúc bấm: lưu `{ issueId, order }` với `order` = dãy id dàn phẳng (`flattenSections`) đang hiển thị. Focus ở lại nút trong lúc gửi.
- Sau response thành công và danh sách tải lại xong: nếu `document.activeElement` là `body` hoặc vẫn là nút cũ thì
  1. còn dòng của `issueId` → focus `[data-issue-id="<id>"] [data-testid="issue-row-pin"]` (chỗ mới);
  2. không còn → focus link của dòng kế tiếp theo `order` cũ mà còn trong danh sách, không có thì dòng trước;
  3. không còn dòng nào → nút của trạng thái rỗng (vd. `inbox-relevant-empty-all`), không có thì `main`.
  Người dùng đã đưa focus đi chỗ khác thì không giật focus. Lỗi: không đổi focus.
- Ghim/bỏ ghim khi panel mở không đổi issue đang xem, không đóng panel, không đổi `data-panel-current`; j/k bắt đầu từ khối.
- Không thêm vùng thông báo (`aria-live`): nút được focus lại đọc trạng thái mới qua `aria-pressed`.

**Copy** (giữ D-7)

| Chỗ | Copy |
|---|---|
| Tên truy cập nút (mọi trạng thái) | Ghim |
| Tooltip khi chưa ghim | Ghim lên đầu Inbox |
| Tooltip khi đang ghim | Bỏ ghim |
| Tiêu đề khối | Đã ghim |
| Lỗi khi ghim | Không ghim được, hãy thử lại. |
| Lỗi khi bỏ ghim | Không bỏ ghim được, hãy thử lại. |

**Testid / thuộc tính**: giữ đề xuất của spec: `issue-row-pin` (+ `data-state`, `aria-pressed`), `issue-row-pin-error`, `inbox-group` `data-kind="pinned"`, id tiêu đề `inbox-group-pinned`, `inbox-group-label` cho tiêu đề khối. Không testid cũ nào đổi. Không token mới.

## Ngoài phạm vi
- Nút Ghim trên trang issue, panel, Backlog, Hàng đợi; ghim hàng loạt; kéo thả sắp xếp khối.
- Lý do "Đã ghim" trên mục chuông (109); số đếm ghim trên tab, `/projects`, sidebar.
- Trần số ghim mỗi người; đồng bộ ghim với GitHub (pin issue của repo GitHub là khái niệm khác).
- Đổi định nghĩa "liên quan tới tôi" cho chuông; "Pin" / hai popup của epic issue-split-view (055/056).

## Câu hỏi mở
(Campaign uỷ GATE; mỗi câu có mặc định và lý do. **Không câu nào chặn hay cần user**: không re-lock e2e, không đổi quyết định đã chốt trong epic.)
1. [ ] Nút Ghim đặt ở đâu? **Mặc định: chỉ trên dòng Inbox** (khối và nhóm ngày). Lý do: epic "Ghim ở Inbox"; bỏ ghim ngay trong khối; panel cạnh nhau (≥ 1200px) vẫn thấy dòng; thêm vào thanh điều khiển trang issue/panel là thêm phần tử cạnh nút Quan tâm (soát lại 027/112) và chỉ có ý nghĩa với Inbox. Thêm sau nếu dùng thật thấy thiếu.
2. [ ] Người chưa khớp GitHub: (a) **có Ghim** hay (b) ẩn như nút Quan tâm 106? **Mặc định: (a).** Lý do: khối "Đã ghim" có tác dụng thấy được không cần login (Phản biện 8); đã soát không e2e khoá nào vỡ. (b) giữ DOM cũ tuyệt đối nhưng bỏ tính năng với member chưa khớp mà không có lý do sản phẩm.
3. [ ] Bỏ ghim có gỡ Quan tâm không? **Mặc định: không** (epic gợi ý, ADR-0050 ghi chú cho 111). Lý do: Quan tâm có thể đến từ nguồn khác (mention, comment, bấm tay); gỡ ngầm dễ gây sót.
4. [ ] Ghim lặp (PUT `true` khi đã ghim) có ghi lại Quan tâm `on` không? **Mặc định: không**, chỉ ghim **mới** ghi. Lý do: không đè một lần Bỏ quan tâm người dùng bấm sau khi ghim; PUT lặp chỉ xảy ra từ tab cũ hay bấm lặp.
5. [ ] Khối có tính vào trần 100 không? **Mặc định: không**, khối riêng, không cắt; dòng ghim không lặp ở nhóm ngày (Phản biện 4).
6. [ ] Trần số ghim mỗi người? **Mặc định: không trần.** Lý do: người dùng tự chọn, khối giới hạn bởi số issue đã tải của một project (vài trăm); thêm trần là thêm mã lỗi + UI ở story S. Xem lại nếu dùng thật thấy khối dài.
7. [ ] Khối theo lọc trạng thái và project đang xem? **Mặc định: có; không theo tab** (epic: cả hai tab). Lý do: số trên nút Mở/Đóng khớp thứ đang hiện; Inbox là theo project đang xem (048). Hệ quả: issue ghim bị đóng rời khối khi lọc Mở.
8. [ ] Khi đang tìm? **Mặc định: khối ẩn, dòng ghim khớp tìm ở trong kết quả** (Phản biện 5).
9. [ ] Thứ tự trong khối? **Mặc định: `Issue.updatedAt` giảm dần** như phần còn lại. Lý do: Inbox là "có gì mới", issue ghim có hoạt động nổi lên đầu khối; không cần lưu thứ tự hay kéo thả. Phương án khác: theo lúc ghim (mới ghim trước).
10. [ ] Tab Liên quan ở Inbox gồm cả issue đang ghim mà không còn liên quan (đã Bỏ quan tâm)? **Mặc định: có** (Phản biện 3), để khối ở cả hai tab như epic; chuông không đổi.
11. [ ] Thêm lý do "Đã ghim" (109) trên mục chuông? **Mặc định: không.** Lý do: ghim mới ghi Quan tâm tay nên mục đã có "Bạn đang quan tâm"; thêm mã lý do là đổi thứ tự ưu tiên đã khoá ở 109.
12. [ ] Tên: code `InboxPin`, bảng `issue_inbox_pin`, route `/inbox-pin`, UI "Ghim" / "Bỏ ghim" / "Đã ghim"? **Mặc định: có** (Phản biện 2). Orchestrator ghi cho `/roadmap replan` epic issue-split-view: 056 giữ "Pin"/neo, không dùng chữ "Ghim".
13. [ ] Cổng dùng thật M2 trước 111: làm ngay trong campaign? **Mặc định: làm ngay** (như 107 Câu 2). Lý do: 111 không có định nghĩa liên quan riêng; replan sau M2 không làm lại phần của 111.
14. [ ] Bước design? **Mặc định: có, ngắn.** Lý do: nút thứ hai trên mọi dòng (chật ở cột hẹp 112), icon phải khác sao/check/"Theo dõi lại", kiểu khối, trả focus. Nếu bỏ: `IconButton` 32px cạnh nút đánh dấu đã đọc, khối chỉ `h2` như nhóm ngày, copy D-7.
15. [ ] Cập nhật trước (optimistic) khi bấm Ghim? **Mặc định: không** (như 106): chờ response rồi tải lại danh sách; dòng đổi khối sau một lượt tải (đọc SQLite cục bộ, nhanh).

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit `feat(tracking): … (111)`, test xanh.)
1. **Migration `0034`** (AC-1): `CREATE TABLE issue_inbox_pin (…) STRICT`; `run-user.test.ts` schema 33 → 34; `/__test__/identity/clear` (`test-harness/identity.ts:115`) xoá thêm `issue_inbox_pin`; kiểm `clearAllTables`.
2. **Domain + repository** (AC-2): kiểu `InboxPin` (`contexts/tracking/domain/inbox-pin.ts`); `getInboxPins` (chia lô 500), `saveInboxPin` (`INSERT … ON CONFLICT DO NOTHING`, trả số hàng đổi), `deleteInboxPin` trên port + SQLite + mọi fake repository trong test.
3. **Use case** (AC-3): `PinInboxIssue`, `UnpinInboxIssue` (`application/inbox-pin.ts`), ghim mới ghi Quan tâm tay trong cùng `UnitOfWork`; nối vào `readState` của `TranslatorApiDeps` ở composition root.
4. **Read model** (AC-4): `IssueListQuery.list` đọc ghim, tab Liên quan = `keepRelevant(không ghim) ∪ ghim`, tách khối khi không tìm, `IssueListRow.pinned`, `IssueListView.pinned`. Sửa các unit 107/108 so sánh nguyên dòng (`toEqual`) cho trường mới.
5. **HTTP** (AC-5): route `PUT /api/issues/:id/inbox-pin` (self, zod strict), cập nhật chú thích 29 route và test bảng route.
6. **Web dữ liệu + logic** (AC-6): `api.ts` (`pinned`, `putInboxPin`), `inbox-sections.ts` (mục `pinned`), `inbox-search.ts` (`listKind`), `inbox-pin.ts` (view + copy), `use-inbox-pin.ts`. Unit.
7. **Web UI** (theo thiết kế đã chốt): `RowPinButton` trong `IssueRow` (vùng `.action`), icon ghim mới ở `shared/ui/Icons.tsx`, `InboxGroup` vẽ mục `pinned`, trả focus sau khi đổi khối (state ở `InboxPage`); CSS bằng token. Kiểm tay cột hẹp 112, màn 390, theme tối.
8. **E2E** (AC-7…AC-15) do e2e-writer viết và khoá; không re-lock file nào.
9. **Docs**: UL (Ghim (Inbox), sửa Inbox, Nhóm ngày, Quan tâm tay), `tracking.md` read model Inbox, ADR-0050 "Bổ sung (111)", README translator (Inbox: Ghim), `docs/spikes/diagnose.md` phần AC-17, `web/CLAUDE.md` nếu thêm ngoại lệ dữ liệu, roadmap ✅; báo orchestrator ghi chú tên cho epic issue-split-view.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | Analyst: 17 AC (unit AC-1–6, e2e AC-7–15, AC-16 lock toàn bộ, AC-17 tay); migration `0034` (`issue_inbox_pin`), không ADR mới (bổ sung ADR-0050), không re-lock e2e (đã soát bằng grep, xác nhận ở verify); cần design ngắn. 15 câu hỏi mở đều có mặc định, không câu nào chặn. Chưa sửa UL/`tracking.md` (chỉ dẫn orchestrator: chỉ viết spec) |
| 1b GATE 1 | 2026-12-16 | Orchestrator duyệt mặc định Câu 1–15 theo quyền uỷ: nút Ghim chỉ ở dòng Inbox; người chưa khớp cũng có Ghim; bỏ ghim không gỡ Quan tâm; khối "Đã ghim" ngoài trần 100, theo lọc trạng thái và project, không theo tab, ẩn khi tìm; tab Liên quan của Inbox gồm cả issue đã ghim; tên `InboxPin` tách khỏi "Pin" của 056; làm ngay trước M2; có design ngắn; không cập nhật lạc quan |
| 2 Thiết kế + GATE 2 | 2026-12-16 | Canvas UeBFzq3rXBFM9HamPrtDEv. Orchestrator duyệt: nút Ghim là ô 32px cuối dòng sau "Đánh dấu đã đọc", chung wrapper `.action`; `RowPinButton` riêng (không dùng `IconButton`); ghim = icon đặc màu `--ai`; tiêu đề khối có icon, tên "Đã ghim"; cửa sổ dưới 520px và panel không cạnh nhau: dòng hai tầng (meta xuống dưới tiêu đề); trả focus chỉ khi focus còn ở `body` hoặc nút cũ |
| 3 E2E + GATE 3 | 2026-12-16 | `e2e/specs/111-inbox-pin.spec.ts` (AC-7…15, 9 test), không cần route harness mới. Ghi chú: file harness thật là `apps/app/src/test-harness/identity.ts` (bước 1 ghi sai đường dẫn). Orchestrator khoá |
| 4 Implement | 2026-12-16 | 811ec54..1e4bf49. `PinInboxIssue` gọi thẳng `saveManualInterest` trong cùng giao dịch, chỉ khi ghim mới; mutation đánh dấu đã đọc chuyển lên `IssueRow` để câu lỗi nằm sau wrapper `.action` |
| 5 Review | 2026-12-16 | APPROVE, không must-fix; sửa chú thích `polledQueryFn` (nit 107b) |
| 6 Verify | 2026-12-16 | CI 1e4bf49 xanh: 624 e2e passed (AC-16), unit 6507. AC-17 (bảng kiểm Windows R20–R23) chờ chạy tay |
| 7 Đóng | 2026-12-16 | Spec done, roadmap ✅, campaign ✅ |
