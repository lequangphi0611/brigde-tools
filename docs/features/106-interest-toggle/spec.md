# 106 — Nút Quan tâm / Bỏ quan tâm

- Trạng thái: done
- Tool: translator (use case + route `translator-api.ts` + read model trang issue; web `features/issue-reader`). Không chạm Identity & Access (chỉ dùng `githubIdentityOf` đã có của 104)
- Context: **Tracking** (bản ghi Quan tâm tay theo (người xem, issue), hàm Quan tâm/liên quan nhận bản ghi tay, `keepRelevant` theo người xem; migration `0033`); web translator (nút trên thanh điều khiển trang issue và panel)
- Cần UI: **có, nhỏ** (một nút bật/tắt mới trên thanh điều khiển dùng chung của trang issue và panel, một dòng ghi chú khi đang được assign, một dòng lỗi). Đề xuất **có bước design ngắn** (Câu hỏi 9)

> **Nguồn:** dòng 106 của `docs/product/roadmap.md` ("Nút Quan tâm / Bỏ quan tâm (cả member), gỡ được Quan tâm tự bật; tách khỏi "Theo dõi lại"/listen"); epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 (3) (**Quan tâm là khái niệm cá nhân**, nút trong app, không đồng bộ subscribe GitHub, tách khỏi "Theo dõi lại"/listen/unlisten 006b/019; bỏ quan tâm được), GATE 3 (1) (liên quan = đang assign ∨ đang Quan tâm; mention `@tôi` và comment của tôi **tự bật** Quan tâm; **Bỏ quan tâm gỡ được** Quan tâm tự bật), GATE 3 (8) (Ghim 111 **tự bật Quan tâm**), mục 4 dòng "Quan tâm", Phản biện 2, Câu hỏi mở 1 (mention/comment **mới** sau Bỏ quan tâm bật lại: gợi ý có), "ADR cần viết" 3, "Đề xuất thuật ngữ" (không dùng chữ "theo dõi"). Nền đã xong: 105 (Quan tâm tự bật tính lúc đọc, `interestOf({ autoSourceAt, manual })` để sẵn chỗ cho 106, ADR-0050 quyết định 5 "bản ghi mới nhất giữa nguồn tự bật và bản ghi tay thắng"), 104 (`githubIdentityOf`, `FakeGitHub` mặc định không biết login), 103 (route `self`, read state theo người, ADR-0048), 027 (panel dùng chung ruột `IssueReader`). Spec không đổi các quyết định đã chốt.
>
> Đã đọc (2026-12-15): `CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/skills/feature/SKILL.md`, `.claude/campaigns/relevant-inbox.md`, epic relevant-inbox (toàn bộ, cả Nhật ký quyết định), roadmap dòng 103–112, spec 103, 104, 105 (toàn bộ), 109 (draft song song: D-1, D-4, D-6, D-8), 112 (đầu), ADR-0050, mã `contexts/tracking/domain/{relevance.ts,content.ts,diff-contents.ts}`, `contexts/tracking/application/{relevant-issues.ts,relisten-issue.ts,refresh-issue.ts,mark-read.ts}`, `queries/{issue-page.ts,unread.ts}`, `http/translator-api.ts`, `server/push/route-signals.ts`, `shared/change-topics.ts`, migration `0030`, `0032`, web `features/issue-reader/{IssueReader.tsx,MarkReadControl.tsx,ListeningNotices.tsx}`, e2e `027` (AC-7, AC-22), `031` (AC-9…AC-16), `103`, `104` (AC-11, AC-13), `105`, cùng các e2e có `boundingBox`/Tab trên trang issue và panel (`008`, `026`, `027`, `084`).

## User story
Là admin hoặc member có translator đã khớp GitHub login, tôi muốn bấm **Quan tâm** để đưa một issue vào chuông của riêng tôi và **Bỏ quan tâm** để gỡ một issue (kể cả issue app tự quan tâm vì tôi bị `@` hoặc đã comment), để chuông chỉ báo issue tôi thật sự muốn theo sát mà không ảnh hưởng người khác hay việc dịch.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 105 đã có Quan tâm **tự bật** (tính lúc đọc) và để sẵn tham số `manual` trong `interestOf`; 106 chỉ thêm **bản ghi tay** theo (người xem, issue) và nút. Không thêm: lý do trên mục chuông (109), tab Inbox (107), Ghim (111), nút trên dòng Inbox/Backlog (ngoài phạm vi, Câu hỏi 7).
2. **"Bỏ quan tâm" không gỡ được issue đang assign cho tôi.** GATE 3 (1): assign là điều kiện cứng, liên quan = assign ∨ Quan tâm. Người dùng bấm Bỏ quan tâm trên issue đang assign cho mình mà issue vẫn ở trên chuông sẽ thấy như nút hỏng. Cách giải trong phạm vi: nút vẫn bật/tắt Quan tâm đúng nghĩa, kèm **ghi chú** "issue đang assign cho bạn nên vẫn được báo trên chuông" (D-5). Không đổi định nghĩa (đó là quyết định của user).
3. **So thời điểm giữa hai đồng hồ.** Bản ghi tay mang giờ `Clock` của app; nguồn tự bật mang giờ GitHub (`Content.ghUpdatedAt` của mention, `ghCreatedAt` của comment, ADR-0050). "Mới nhất thắng" so hai đồng hồ khác nhau: lệch giờ máy app với GHES vài giây/phút làm một mention đến **ngay sau** Bỏ quan tâm có thể không bật lại. Thêm độ trễ poll: comment `@tôi` viết **trước** lúc tôi Bỏ quan tâm nhưng app thấy **sau** thì không bật lại (đúng: lúc tôi bỏ, nguồn đó đã có trên GitHub). Chấp nhận (Câu hỏi 2); phương án chính xác hơn (giờ app phát hiện nội dung) cần cột mới trên `content` và sửa 105, không đáng ở story S.
4. **Sửa một nội dung cũ có `@tôi` sau khi Bỏ quan tâm sẽ bật lại.** Nguồn `mentioned` dùng `Content.ghUpdatedAt`, cột này chỉ đổi khi text của body/comment đổi (`diffContents` chỉ ghi content mới hoặc hash khác). Người khác sửa lỗi chính tả trong comment cũ có `@tôi` → Quan tâm bật lại. Gần với GitHub (sửa để thêm mention thì GitHub báo), nhưng GitHub không báo khi sửa mà mention đã có từ trước. Chấp nhận ở 106 (Câu hỏi 3); chính xác hơn cần biết "mention mới xuất hiện trong lần sửa", tức lưu tập mention trước đó.
5. **Người chưa khớp GitHub: ẩn nút** (D-6). Khi chưa khớp, chuông và (sau 107) Inbox hiện tất cả, nên Quan tâm không có tác dụng thấy được; nút hiện ra mà không làm gì là gây nhầm. Hệ quả có lợi: admin `fake-user` của harness mặc định chưa khớp, nên trang issue/panel trong mọi e2e đã khoá không có phần tử mới (giữ đúng tinh thần epic Phản biện 6). Route vẫn nhận bản ghi của người chưa khớp (lưu theo người, không cần login) để 111 dùng chung và để lựa chọn đã bấm còn nguyên khi người đó khớp sau.
6. **Lý do (109) cần biết Quan tâm tay; 109 đã đặt sẵn.** Spec 109 (draft, chạy trước 106 theo thứ tự chốt 105 → 109 → 106) đặt sẵn trong `relevance.ts`: mã lý do **`interested`** (nhãn chuông "Bạn đang quan tâm"), tham số `RelevanceInput.manualInterest = { state: "on" | "off"; at } | null` và quy tắc "nguồn tự bật không mới hơn lần Bỏ quan tâm thì không còn là lý do" (109 D-1, D-8). 106 **dùng đúng hình đó** (D-1, D-2), chỉ cấp dữ liệu: bảng bản ghi tay và đọc nó trong cùng snapshot của `keepRelevant`/`UnreadQuery`/`MarkAllRead` và trang issue. Nếu 106 chạy trước 109 thì 106 làm phần domain đó theo đúng 109 D-1 (Câu hỏi 4).
7. **Không cần ADR mới.** ADR-0050 quyết định 5 đã chốt "106 thêm bản ghi tay; bản ghi mới nhất giữa nguồn tự bật và bản ghi tay thắng". 106 chỉ ghi mục "Bổ sung (106)" vào ADR-0050 lúc implement (bảng theo người xem, ghi chú cho 111). Một migration `0033`.
8. **E2E đã khoá: không phải re-lock** (AC-18). Nút chỉ hiện khi đã khớp; chỉ e2e 104 và 105 có người đã khớp, cả hai không đụng thanh điều khiển trang issue/panel (đã soát: Tab, `boundingBox`, đếm nút, theo dõi 403). Nếu GATE 1 chọn hiện nút cả khi chưa khớp (Câu hỏi 1 phương án b) thì phải soát lại 027 AC-22, 031 AC-9…AC-16 (danh sách `forbidden`), 008.
9. **Cỡ: S.** Một bảng, một use case, một route, `keepRelevant` đọc bản ghi tay (hàm liên quan đã có từ 109), thêm trường vào DTO trang issue, một nút web. Không port mới, không event, không harness mới.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Bản ghi Quan tâm tay (Tracking)
- Kiểu domain `ManualInterest = { state: "on" | "off"; at: string }` (`at` = ISO UTC từ `Clock` lúc bấm), đúng hình `manual` của `interestOf` (ADR-0050) và `manualInterest` của 109 D-1. Một bản ghi mỗi (người xem, issue); bấm lại ghi đè (bản ghi mới nhất là bản ghi duy nhất). Vắng = chưa từng bấm (`manualInterest = null`).
- **Lưu**: bảng `issue_interest (viewer_id TEXT NOT NULL, issue_id TEXT NOT NULL REFERENCES issue (id), state TEXT NOT NULL CHECK (state IN ('on','off')), at TEXT NOT NULL, PRIMARY KEY (viewer_id, issue_id)) STRICT` (migration `0033`; `viewer_id` dạng `user:<id>` như `issue_read_mark`, ADR-0029/0048). Không gieo dữ liệu (không ai có bản ghi tay trước 106). Không dọn khi tài khoản hay quyền xem đổi (như dấu đọc, ADR-0048): phạm vi tính lúc đọc.
- Theo **người xem**, không theo login: đổi GitHub login (104) giữ bản ghi tay; nguồn tự bật đi theo login mới (105).
- `TrackingRepository` thêm `getManualInterests(viewer, issueIds): Map<issueId, ManualInterest>` (theo lô như `getAssigneeSets`) và `saveManualInterest(viewer, issueId, interest)`.

### D-2. Quan tâm và liên quan có bản ghi tay (Tracking, domain thuần; quy tắc của 109 D-1)
- Nguồn tự bật **hiệu lực** với bản ghi tay `m`: mọi nguồn khi `m = null` hoặc `m.state = "on"`; khi `m.state = "off"` chỉ nguồn có thời điểm **mới hơn hẳn** `m.at` (bằng nhau thì bản ghi tay thắng).
- **Quan tâm** ⇔ có nguồn hiệu lực ∨ `m.state = "on"`. Tương đương đúng `interestOf` hiện có (ADR-0050): bật tay thì bật tới khi Bỏ quan tâm; Bỏ quan tâm gỡ mọi nguồn đã có; mention/comment của tôi **mới hơn** lần Bỏ quan tâm bật lại (Câu hỏi mở 1 của epic, "có").
- `relevanceFor({ assignees, contents, manualInterest }, loginKey)` (109 D-1): `relevant` ⇔ `assigned` ∨ Quan tâm ⇔ `reasons ≠ []`; `reasons` theo thứ tự ưu tiên `assigned`, `mentioned`, `commented`, `interested`; `mentioned`/`commented` chỉ khi có nguồn **hiệu lực** loại đó; `interested` ⇔ `m.state = "on"`. `manualInterest` vắng/`null` = hành vi 105. 109 đã làm thì 106 không sửa hàm này.
- **Trạng thái nút** (trang issue): `on` ⇔ `reasons` có `mentioned`, `commented` hoặc `interested` (tức Quan tâm), không xét `assigned`. Bỏ quan tâm một issue đang assign thì `reasons = ["assigned"]`, nút `off`.
- **Ghi chú cho 109:** nhãn "Bạn đang quan tâm" của 109 hiện cho issue có `interested` mà không có lý do ưu tiên hơn; 106 không đổi nhãn, thứ tự, DTO chuông.
- **Ghi chú cho 111:** Ghim tự bật Quan tâm = ghi bản ghi tay `on` lúc ghim (dùng lại `MarkIssueInterested`/repository), không thêm nguồn tự bật mới; bỏ ghim không ghi gì (khớp gợi ý "bỏ ghim không gỡ Quan tâm" của epic Câu hỏi mở 4). 111 chốt.

### D-3. Use case (Tracking application)
- `MarkIssueInterested.run(viewer, issueId, scope)` và `RemoveIssueInterest.run(viewer, issueId, scope)` (tên theo `MarkIssueRead`/`MarkIssueUnread`; dùng chung một hàm nội bộ): trong `UnitOfWork`: issue không có hoặc ngoài phạm vi (`isIssueInScope`) → `issue_not_found`; còn lại ghi `{ state: "on" | "off", at: Clock }` và trả `ok`. Idempotent về kết quả (bấm "on" khi đã on chỉ đổi `at`). Nhận cả issue chỉ có mốc (không có lý do chặn; UI 106 không có nút ở đó). Không event, không job, không đổi `Issue.listening`, dấu đọc, mốc đọc.
- Không kiểm login (bản ghi theo người); người chưa khớp vẫn ghi được (Phản biện 5).

### D-4. Read model và route
| Thành phần | Sau 106 |
|---|---|
| `keepRelevant(repository, viewer, items, relevantTo)` | thêm `viewer`; đọc bản ghi tay của người xem (`getManualInterests`) trong cùng snapshot và truyền `manualInterest` vào `relevanceFor`; issue đang assign hoặc có `m.state = "on"` liên quan không cần đọc siêu dữ liệu content; `m.state = "off"` vẫn đọc content để xét nguồn mới hơn. `relevantTo = null` giữ nguyên (không lọc, không đọc bản ghi tay) |
| `UnreadQuery`, `MarkAllRead` | truyền `viewer` vào `keepRelevant`; `UnreadItem.reasons` của 109 tính với cùng `manualInterest` (một snapshot); hành vi khác không đổi (chuông = liên quan ∩ chưa đọc ∩ phạm vi; "Đánh dấu tất cả" chỉ đụng issue đang đếm) |
| `IssuePageQuery.get(issueId, scope, viewer, relevantTo)` | DTO thêm `interest: { on: boolean; reasons: RelevanceReason[] } \| null`; `null` khi `relevantTo = null` (chưa khớp) hoặc issue chỉ có mốc |
| `GET /api/issues/:id` | gọi `githubIdentityOf` (cache của 104, không thêm lần tra khi kết quả còn hạn) để truyền `relevantTo` |
| **`PUT /api/issues/:id/interest`** (mới, `{ tool: "translator", access: "self" }`) | thân `{ interested: boolean }` (zod; sai → `400 invalid_input`); `issue_not_found` → 404; `200 { interest }` (cùng hình `interest` của trang issue, `null` khi chưa khớp). Không có alias `POST`/`write` (route mới; alias của 103 chỉ để giữ 030 AC-19) |
| `IssueListQuery`, `ViewingProjectQuery`, `/api/unread` (hình JSON) | không đổi |
| Tín hiệu đẩy | không thêm: route `self` 2xx đã phát mọi chủ đề translator **chỉ tới kết nối của người gọi** (`route-signals.ts`, 052 D-3), nên chuông ở tab khác của chính người đó tự làm mới; người khác không nhận |

### D-5. Web (ruột `IssueReader`, dùng chung trang đầy đủ và panel)
- Nút bật/tắt trong `controls` của `IssueReader` (thanh điều khiển cùng chỗ `MarkReadControl`, `ViewModeSwitch`), chỉ khi `interest ≠ null`. `data-testid="issue-interest"`, `aria-pressed` = `interest.on`, `data-state` = `on` \| `off`; tên truy cập luôn chứa "Quan tâm". Bấm khi `off` → `PUT { interested: true }`; khi `on` → `{ interested: false }`. Đang gửi: `aria-busy`, không bấm lặp; xong thì cập nhật DTO trang issue (giá trị trả về) và làm mới chuông (`unread`).
- Đang assign cho tôi (`reasons` có `assigned`): hiện ghi chú `issue-interest-assigned` **"Issue đang assign cho bạn nên vẫn được báo trên chuông."** (vị trí: tooltip/mô tả của nút hoặc dòng nhỏ, designer chốt; phải đọc được bằng trình đọc màn hình và kiểm được bằng testid).
- Lỗi: `issue-interest-error` (`role=status`) **"Không đổi được Quan tâm, hãy thử lại."**; trạng thái nút giữ theo server.
- **Không** dùng chữ "theo dõi" ở bất kỳ copy nào (đó là listen, "Theo dõi lại"). Copy đề xuất: nhãn "Quan tâm" (tắt) / "Đang quan tâm" (bật), tooltip khi bật "Bỏ quan tâm"; designer chốt (Câu hỏi 8).
- Không hiện lý do Quan tâm (`reasons`) trên trang issue ở 106 (109 làm cho chuông; trang issue để sau).
- `/account` (104/105): câu giới thiệu thứ hai đổi thành **"Khi đã khớp, chuông chỉ báo issue liên quan tới bạn: đang assign cho bạn, có @bạn, bạn đã comment, hoặc bạn bấm Quan tâm."** (không e2e nào khoá câu này, 105 D-7). Câu phụ chuông rỗng `emptyHint` của 109 **không** đổi ở 106 (Câu hỏi 11).

### D-6. Người chưa khớp
- `interest = null` → **không có nút**, không ghi chú, không gọi route. Trang issue/panel của người chưa khớp giữ DOM như trước 106.

### D-7. Không đổi
- `Issue.listening`, "Theo dõi lại" (`RelistenIssue`), huỷ dịch, toast Windows, hàng đợi dịch, read state (dấu đọc, mốc đọc, `assignedAt`), định nghĩa nguồn tự bật của 105, `IssueAssigneesChanged`, Inbox/`/projects` (không lọc tới 107).

## Acceptance criteria
Dữ liệu chung e2e (như 105): sau `reset` có admin `fake-user` **chưa khớp**. "Khớp `fake-user`" = `setGitHubUsers(["fake-user"])` rồi mở `/` (lần tra lười ghi `matched`). "Một board" = BASELINE rỗng rồi `seedIssues([...])`, `runPoll`, `runTranslation`. Issue: I_A (`acme/web#12` "ログイン画面が崩れる", `assignees: ["fake-user"]`), I_B (`acme/web#13`, không assignee, không comment), I_C (`acme/web#14`, comment `C_C1` tác giả `dong-nghiep` "@fake-user 確認お願いします", `createdAt` 2026-12-01T01:00:00Z). "Member DN" như 104/105 (`dong-nghiep`, translator, `org:fake/1`, context riêng, khớp "dn-github" trên `/account`). Đồng hồ: `setClock("2026-12-01T03:00:00Z")` trước khi bấm nút (giờ bản ghi tay), nội dung mới sau đó có `createdAt` ≥ 2026-12-01T03:05:00Z. `data-testid`, `data-state`, `aria-pressed`, URL, mã lỗi là hợp đồng; câu khoá: "Issue đang assign cho bạn nên vẫn được báo trên chuông.", "Không đổi được Quan tâm, hãy thử lại.".

```gherkin
Scenario: AC-1 Quan tâm có bản ghi tay (domain, thuần)
  Given khoá "fake-user"; mention M lúc T1 (ghUpdatedAt), comment của tôi C lúc T3 (ghCreatedAt), T1 < T2 < T3 < T4
  Then không nguồn, manualInterest null → không Quan tâm, reasons []
  And không nguồn, manualInterest { on, T2 } → Quan tâm, reasons ["interested"]
  And M, manualInterest { off, T2 } → không Quan tâm, reasons []
  And M, manualInterest { off, T1 } (bằng nhau) → không Quan tâm
  And M và C, manualInterest { off, T2 } → Quan tâm, reasons ["commented"] (M không hiệu lực)
  And M, manualInterest { on, T2 } → Quan tâm, reasons ["mentioned", "interested"]
  And M, manualInterest { off, T4 }, đang assign → relevant, reasons ["assigned"], trạng thái nút off
  And manualInterest null: mọi kết quả AC-2 của 105 giữ nguyên
  And trạng thái nút "on" ⇔ interestOf({ autoSourceAt, manual: manualInterest }) trên mọi ca trên
  (109 đã khoá phần relevanceFor bằng 109 AC-2 thì AC-1 chỉ thêm các ca còn thiếu và trạng thái nút)

Scenario: AC-2 Migration 0033 (SQLite :memory:)
  Given DB ở schema 0032 có issue I1, dấu đọc (user:1, I1)
  When chạy migration 0033
  Then có bảng issue_interest rỗng; state ngoài 'on'/'off' bị từ chối; hàng cũ của các bảng khác không đổi
  And /__test__/reset làm issue_interest rỗng

Scenario: AC-3 Lưu bản ghi tay (repository, SQLite :memory:)
  When saveManualInterest(user:1, I1, { on, T2 }) rồi ({ off, T3 })
  Then getManualInterests(user:1, [I1, I2]) = { I1: { off, T3 } } (I2 vắng)
  And getManualInterests(user:2, [I1]) rỗng (theo người)

Scenario: AC-4 Use case (SQLite :memory:)
  Given member phạm vi only org:fake/1; I1 trên board đó, I2 chỉ ở board khác
  When MarkIssueInterested(member, I1) lúc Clock T
  Then bản ghi (member, I1) = { on, T }; kết quả ok
  And MarkIssueInterested(member, I2) và (member, "khong-co") → issue_not_found, không ghi
  And RemoveIssueInterest(member, I1) lúc T' → { off, T' }
  And Issue.listening, dấu đọc, mốc đọc của I1 không đổi; không event nào được phát
  And RelistenIssue(I1) không đổi bản ghi Quan tâm

Scenario: AC-5 Chuông và Đánh dấu tất cả theo bản ghi tay (read model + use case, SQLite :memory:)
  Given người xem v1, v2 đã khớp "fake-user" / "dn-github", phạm vi all; chưa đọc I_A (assign fake-user), I_B (không gì), I_C (mention @fake-user)
  When v1 có bản ghi { on } với I_B và { off, sau mention } với I_C
  Then UnreadQuery của v1 (relevantTo "fake-user") → items I_A, I_B; v2 (relevantTo "dn-github") → không mục nào (bản ghi của v1 không ảnh hưởng v2)
  When MarkAllRead(v1, asOf, all, "fake-user")
  Then I_A, I_B đã đọc với v1; I_C vẫn chưa đọc với v1
  And relevantTo null → như 105 (không lọc, bản ghi tay không đọc)

Scenario: AC-6 Trang issue (read model, SQLite :memory:)
  Then IssuePageQuery với relevantTo null → interest null
  And I_A, relevantTo "fake-user", không bản ghi → interest { on: false, reasons: ["assigned"] }
  And I_C → { on: true, reasons: ["mentioned"] }; sau bản ghi { off } mới hơn → { on: false, reasons: [] }
  And issue chỉ có mốc → interest null

Scenario: AC-7 HTTP
  Given fake-user khớp; member DN khớp "dn-github"
  Then fake-user PUT /api/issues/I_B/interest { interested: true } → 200 { interest: { on: true, reasons: ["interested"] } }; GET /api/issues/I_B có cùng interest
  And GET /api/unread của fake-user (I_B chưa đọc) có mục I_B với reasons ["interested"] (109)
  And DN PUT cùng route với issue trong phạm vi → 200 (mức self, không 403); issue ngoài phạm vi → 404 { error: "issue_not_found" }
  And thân thiếu/sai kiểu → 400 { error: "invalid_input" }; không có Content-Type JSON → 415
  And người chưa khớp PUT → 200 { interest: null } và bản ghi được lưu
  And route mới phát tín hiệu chỉ tới kết nối của người gọi (route-signals, access self)
  And bảng route /api/* chỉ thêm đúng một dòng PUT /api/issues/:id/interest { tool: "translator", access: "self" }; các dòng cũ không đổi URL, mức, thứ tự

Scenario: AC-8 Web: logic thuần
  Then interest null → không có nút; on → aria-pressed true, data-state "on"; off → false, "off"
  And copy /account intro2 là câu mới (D-5)
  And reasons có "assigned" → có ghi chú; không có → không có
  And bấm on gửi { interested: false }, bấm off gửi { interested: true }

Scenario: AC-9 E2E: Quan tâm tay đưa issue vào chuông, Bỏ quan tâm gỡ ra
  Given khớp fake-user; một board I_A, I_B, I_C; setClock 03:00
  When fake-user mở "/issues/I_B"
  Then "issue-interest" có data-state "off", aria-pressed "false", tên chứa "Quan tâm"
  When bấm "issue-interest"
  Then trong 10 giây data-state "on", aria-pressed "true"
  When bấm "issue-mark-unread"
  Then trong 10 giây (không tải lại) "bell-count" = "3" và có "bell-item" I_B; "bell-item-reason" của I_B có data-reason "interested" (109; bỏ dòng này nếu 106 chạy trước 109)
  When bấm "issue-interest"
  Then trong 10 giây data-state "off"; "bell-count" = "2", không còn "bell-item" I_B
  And trên "/" dòng I_B vẫn có "issue-row-unread"
  When tải lại "/issues/I_B"
  Then "issue-interest" data-state "off"

Scenario: AC-10 E2E: Bỏ quan tâm gỡ Quan tâm tự bật (mention)
  Given khớp fake-user; một board I_C; setClock 03:00
  When fake-user mở "/issues/I_C"
  Then "issue-interest" data-state "on"
  When bấm "issue-interest", rồi bấm "issue-mark-unread"
  Then "issue-interest" data-state "off"; sau 7 giây vẫn không có "bell-count"
  And trên "/" dòng I_C có "issue-row-unread"

Scenario: AC-11 E2E: mention mới sau Bỏ quan tâm bật lại
  Given như AC-10 sau khi Bỏ quan tâm (I_C chưa đọc, không trên chuông)
  When I_C có comment mới C_C2 tác giả "dong-nghiep" "@fake-user もう一度確認を" createdAt 03:05, harness runPoll + runTranslation
  Then trong 10 giây "bell-count" = "1", "bell-item" I_C
  When mở "/issues/I_C"
  Then "issue-interest" data-state "on"

Scenario: AC-12 E2E: Bỏ quan tâm không gỡ issue đang assign
  Given khớp fake-user; một board I_A
  When fake-user mở "/issues/I_A"
  Then "issue-interest" data-state "off"; "issue-interest-assigned" chứa "Issue đang assign cho bạn nên vẫn được báo trên chuông."
  When bấm "issue-interest" (on), bấm lại (off), rồi bấm "issue-mark-unread"
  Then trong 10 giây "bell-count" = "1", "bell-item" I_A
  And "issue-interest-assigned" vẫn hiện
  And mở "/issues/I_B" (không assign) thì không có "issue-interest-assigned"

Scenario: AC-13 E2E: riêng từng người, member bấm được
  Given khớp fake-user; member DN khớp "dn-github"; một board I_B (dịch xong sau khi tạo DN)
  When DN mở "/issues/I_B", bấm "issue-interest", bấm "issue-mark-unread"
  Then context DN: "bell-count" = "1", "bell-item" I_B; không response 403 nào trong context DN
  And context fake-user: mở "/issues/I_B" thấy "issue-interest" data-state "off"; chuông không có "bell-item" I_B

Scenario: AC-14 E2E: nút trong panel, đổi theo issue khi j/k
  Given khớp fake-user; một board I_B, I_C (Inbox: I_C trên, I_B dưới theo thứ tự hiện có)
  When mở "/", bấm dòng I_B (panel)
  Then trong panel "issue-interest" data-state "off"
  When bấm "issue-interest" trong panel
  Then data-state "on"
  When nhấn "k" (sang I_C)
  Then panel là I_C, "issue-interest" data-state "on" (tự bật vì mention)
  When nhấn "j" (về I_B)
  Then "issue-interest" data-state "on"

Scenario: AC-15 E2E: chưa khớp thì không có nút
  Given không setGitHubUsers; một board I_A, I_B; member DN chưa khớp (username "dong-nghiep" không có trên GitHub giả)
  Then fake-user mở "/issues/I_A" và panel I_B: không có "issue-interest", không có "issue-interest-assigned"
  And DN mở "/issues/I_B": không có "issue-interest"

Scenario: AC-16 E2E: tách khỏi Theo dõi lại và toast
  Given khớp fake-user; một board I_B; admin huỷ dịch I_B (POST /api/issues/I_B/cancel-translation)
  When mở "/issues/I_B"
  Then có "issue-unlistened" và "issue-relisten"; "issue-interest" data-state "off"
  When bấm "issue-interest"
  Then data-state "on"; "issue-unlistened" và "issue-relisten" vẫn hiện
  When bấm "issue-relisten"
  Then có "issue-relisten-done"; "issue-interest" vẫn data-state "on"
  And harness toasts() không đổi số lượng trong suốt kịch bản

Scenario: AC-17 E2E: lỗi khi đổi Quan tâm
  Given khớp fake-user; một board I_B; chặn PUT "**/api/issues/I_B/interest" (abort)
  When mở "/issues/I_B", bấm "issue-interest"
  Then trong 10 giây có "issue-interest-error" chứa "Không đổi được Quan tâm, hãy thử lại."; data-state vẫn "off"
  When bỏ chặn, bấm "issue-interest"
  Then data-state "on", không còn "issue-interest-error"

Scenario: AC-18 E2E đã khoá
  Then toàn bộ e2e/specs/** xanh; e2e/specs.lock.json chỉ thêm dòng 106
  And 006b, 008, 010, 011, 023, 026, 027, 030, 031, 048, 052, 084, 103, 104, 105, 108 xanh không sửa

Scenario: AC-19 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản 106 trên máy thật; admin và một member đã khớp login GHES
  When member bấm Quan tâm một issue không liên quan, có comment mới sau đó
  Then chuông member có issue đó; chuông admin không đổi
  When admin Bỏ quan tâm một issue tự bật vì bị @
  Then issue rời chuông admin; khi có @admin mới thì quay lại
  And Bỏ quan tâm / Quan tâm không đổi "Theo dõi lại", toast Windows, hàng đợi; app.log không có login
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/relevance.test.ts` |
| AC-2 | unit (migration) | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts`, test harness reset |
| AC-3 | unit (SQLite `:memory:`) | `contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-4 | unit | `contexts/tracking/application/issue-interest.test.ts` (mới) |
| AC-5 | unit | `contexts/tracking/application/relevant-issues.test.ts`, `queries/unread.test.ts`, `contexts/tracking/application/mark-read.test.ts` |
| AC-6 | unit | `queries/issue-page.test.ts` |
| AC-7 | unit (HTTP `app.request`) | test HTTP translator hiện có, `apps/app/src/server/api-route.test.ts`, `server/push/route-signals.test.ts` |
| AC-8 | unit (web) | `apps/app/web/src/tools/translator/features/issue-reader/interest.test.ts` (mới) |
| AC-9 … AC-17 | e2e | `e2e/specs/106-interest-toggle.spec.ts` (mới) |
| AC-18 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-19 | thủ công | `docs/spikes/diagnose.md` mục "Kiểm liên quan tới tôi (105)" thêm bước 106 |

### Re-lock e2e đã khoá
Không cần. Đã soát:
- Nút chỉ hiện khi đã khớp (D-6); e2e có người đã khớp chỉ là `104-my-github-login.spec.ts` và `105-relevant-to-me-bell.spec.ts` (`setGitHubUsers`). 104 không mở trang issue/panel; 105 AC-17/AC-18 mở panel/trang issue nhưng chỉ kiểm chuông, `issue-row-unread`, `issue-title-ja`, `issue-not-loaded` (không đếm nút, không Tab).
- 027 AC-22 (Tab giữ focus trong panel, `027-issue-side-panel.spec.ts:579-593`), 084 AC-4 (Tab trong panel chuông, không phải trang issue), 104:146-152 (Tab trong panel chuông), `boundingBox` của 008/026/027 (sidebar, title, cột, panel; không đo thanh điều khiển): chạy với người chưa khớp, không có phần tử mới.
- 031 (`031-translator-member-readonly.spec.ts:119, 154-159, 242`): member chưa khớp, không có nút, không gọi route mới (danh sách `forbidden` trống).
- `GET /api/issues/:id` thêm trường `interest`: e2e chỉ đọc `.issue.contentsLoaded` (`023-board-backlog.spec.ts:182-184`) và mã 404 (`008-issue-page.spec.ts:352`).
- `githubIdentityOf` trên `GET /api/issues/:id` dùng cache của 104: 104 AC-11/AC-13 đếm `gitHubUserLookups()` không mở trang issue.

Ghi chú cho e2e-writer: khớp (mở `/` sau `setGitHubUsers`) trước khi mở trang issue; đặt `setClock` trước lần bấm nút và cho nội dung mới `createdAt` sau giờ đó (AC-11); comment có tác giả qua `SeedIssue.comments[].author`; lỗi bằng `page.route` như 006b/011; kiểm "không 403" như 031/103; cửa sổ quan sát 7 giây như 103/105. Thứ tự Inbox ở AC-14 lấy theo `Issue.updatedAt` đã seed (I_C mới hơn I_B), e2e-writer chỉnh `updatedAt` cho khớp.

## Tác động domain
- Thuật ngữ mới / sửa (→ `ubiquitous-language.md`, dạng draft 106): **Quan tâm tay / Bỏ quan tâm** (`ManualInterest`, `issue_interest`, `MarkIssueInterested`, `RemoveIssueInterest`); khi xong sửa **Quan tâm** (có bản ghi tay, nguồn hiệu lực). Lý do `interested` đã do 109 thêm ("Lý do liên quan").
- Aggregate / invariant (Tracking): bản ghi tay theo (người xem, issue), mới nhất là duy nhất; Quan tâm ⇔ bản ghi tay `on` ∨ nguồn tự bật **sau hẳn** lần Bỏ quan tâm gần nhất (hoặc không có bản ghi tay); bản ghi tay không đổi read state, listen, hàng đợi; Quan tâm chỉ có tác dụng lọc khi người xem đã khớp GitHub login.
- Event: không có event mới (trạng thái cá nhân, như dấu đọc).
- Port: không port mới. `TrackingRepository` thêm `getManualInterests`, `saveManualInterest`.
- Migration: **`0033`** (`issue_interest`). Spec 109 (draft) không cần migration; nếu 109 đổi ý và lấy `0033` trước thì 106 dùng số kế tiếp (story merge sau đánh lại số).
- ADR: **không viết ADR mới**; ADR-0050 (Accepted) thêm mục "Bổ sung (106)" khi implement: bảng `issue_interest` theo người xem (không theo login), nguồn hiệu lực "mới hơn hẳn" lần Bỏ quan tâm (như 109), route `self`, ghi chú cho 111.

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-15): https://claude.ai/artifact/Xd9U4JvhvujZtZ9MGsao7H. 9 artboard: trang issue off, trang issue on kèm assign, bốn cận cảnh thanh điều khiển (off, on có focus và tooltip, đang gửi, lỗi), panel 1280, panel hẹp 390, theme tối.

**Nút Quan tâm (`InterestControl.tsx` + `InterestControl.module.css` trong `features/issue-reader`)**
- Chỉ render khi `interest ≠ null`. Nằm **đầu** `controls` của `IssueReader`, trước `MarkReadControl` và `ViewModeSwitch`.
- Thứ tự DOM của controls: `issue-interest-error`? → `issue-interest` → `issue-mark-error`? → `issue-mark-read`/`issue-mark-unread` → `view-mode`. Trang đầy đủ: controls nằm trong `TopbarActions`. Panel: controls trước vạch ngăn, rồi "Mở trang đầy đủ" và "Đóng". Thứ tự Tab theo DOM.
- `<button type="button">` có chữ, cao `--control-h`: icon sao 16px + chữ **cố định "Quan tâm"** (`t-ui`). `data-testid="issue-interest"`, `data-state="on|off"`, `aria-pressed` = `interest.on`. Tên truy cập lấy từ chữ trong nút (không `aria-label`), luôn là "Quan tâm".
- **off**: nền trong suốt, viền 1px `--border-strong`, chữ `--ink`, sao rỗng `--ink-muted`; hover nền `--surface-2`.
- **on**: nền `--ai-soft`, viền `--ai`, chữ `--ai`, sao **đặc** (`fill: currentColor`). Khác nhau cả ở hình, không chỉ màu.
- Selector theo thuộc tính `[aria-pressed="true"]`, `[aria-busy="true"]`. Focus dùng `:focus-visible` chung của `base.css`.
- Bọc `Tooltip` `side="right"`: off "Báo issue này trên chuông của bạn", on "Bỏ quan tâm". Tooltip không thay tên truy cập.
- Icon mới `IconStar` trong `shared/ui/Icons.tsx` (nét 1.5px, viewBox 16, `aria-hidden`; phần tô do CSS nơi dùng).
- Bấm: off gửi `PUT {interested: true}`, on gửi `{interested: false}`.
- Đang gửi: `aria-busy="true"` + `aria-disabled="true"`, mờ 0.6, con trỏ `progress`; bấm lặp bị bỏ qua bằng cờ đồng bộ; **không** đặt `disabled` (giữ focus). `data-state`/`aria-pressed` giữ giá trị server tới khi có response (không cập nhật trước). Xong thì đổi tại chỗ, cùng phần tử, không mất focus.
- Màn hẹp (`@media (max-width: 599px)`): ô vuông 32px chỉ icon; chữ ẩn kiểu `sr-only` (không `display: none`) nên tên truy cập không đổi; tooltip vẫn hiện; thanh dùng `flex-wrap` sẵn có.
- Lỗi và trạng thái đang gửi gắn theo `issueId`: đổi issue (j/k trong panel) thì không còn lỗi của issue cũ (`key={issueId}` hoặc `reset()` mutation).

**Ghi chú đang assign**: khi `interest.reasons` có `"assigned"` (cả on và off), `<p id="issue-interest-assigned" data-testid="issue-interest-assigned" class="t-meta">` trong đầu trang (`headMain`) **ngay dưới dòng meta**; icon người 14px `--ai`, câu `--ink-muted`. Nút có `aria-describedby="issue-interest-assigned"` khi ghi chú hiện. Dùng chung trang đầy đủ và panel, không chặn thao tác.

**Lỗi**: `<span role="status" data-testid="issue-interest-error" class="t-meta">` màu `--status-failed`, ngay trước nút trong controls (cùng mẫu `issue-mark-error`). Hiện khi lần gửi cuối lỗi và không còn đang gửi; mất khi gửi lại hoặc đổi issue. `data-state` giữ theo server.

**Không render gì** (DOM như trước 106) khi `interest = null` (chưa khớp, issue chỉ có mốc) hoặc `controls = null`.

| Chỗ | Copy |
|---|---|
| Chữ trên nút (mọi trạng thái), tên truy cập | Quan tâm |
| Tooltip khi off | Báo issue này trên chuông của bạn |
| Tooltip khi on | Bỏ quan tâm |
| Ghi chú assign (`issue-interest-assigned`) | Issue đang assign cho bạn nên vẫn được báo trên chuông. |
| Lỗi (`issue-interest-error`) | Không đổi được Quan tâm, hãy thử lại. |
| `/account` câu giới thiệu 2 (D-5) | Khi đã khớp, chuông chỉ báo issue liên quan tới bạn: đang assign cho bạn, có @bạn, bạn đã comment, hoặc bạn bấm Quan tâm. |

Không có chữ "theo dõi". Không testid mới ngoài `issue-interest`, `issue-interest-assigned`, `issue-interest-error`. Icon sao để riêng cho Quan tâm; Ghim (111) dùng icon ghim, không dùng sao.

## Ngoài phạm vi
- Lý do trên mục chuông, kể cả "bạn đang quan tâm" (109); lý do trên trang issue.
- Nút Quan tâm trên dòng Inbox/Backlog/Hàng đợi, thao tác hàng loạt; tab Inbox "Liên quan tới tôi" (107); Ghim (111).
- Đồng bộ subscribe/unsubscribe GitHub; thông báo trình duyệt; toast theo Quan tâm.
- Quan tâm đổi read state (bật Quan tâm không làm issue chưa đọc).
- Chính xác hoá so thời điểm (giờ app phát hiện nội dung, "mention mới trong lần sửa") (Câu hỏi 2, 3).

## Câu hỏi mở
(Orchestrator chọn mặc định theo quyền uỷ nếu epic không chặn; mỗi câu có mặc định và lý do. Không câu nào cần user ngoài quyền uỷ.)
1. [ ] Người chưa khớp GitHub: (a) **ẩn nút** hay (b) hiện nút (vô hiệu, kèm "Khớp GitHub login để dùng")? **Mặc định: (a)** (D-6, Phản biện 5). Lý do: chưa khớp thì chuông và Inbox không lọc nên Quan tâm không có tác dụng; giữ DOM trang issue/panel của mọi e2e đã khoá (harness chưa khớp). (b) chỉ dẫn người dùng tới `/account` nhưng thêm phần tử vào mọi e2e cũ (phải soát lại 027 AC-22, 031, 008).
2. [ ] So bản ghi tay (giờ `Clock` app) với nguồn tự bật (giờ GitHub) như ADR-0050, chấp nhận lệch đồng hồ và độ trễ poll (Phản biện 3)? **Mặc định: có.** Lý do: đã chốt ở ADR-0050 quyết định 5; sai số vài giây/phút chỉ ảnh hưởng mention đến sát lúc Bỏ quan tâm; sửa cần cột giờ phát hiện trên `content` (đổi 105).
3. [ ] Sửa một body/comment cũ có `@tôi` sau Bỏ quan tâm thì bật lại (vì `ghUpdatedAt` đổi) (Phản biện 4)? **Mặc định: chấp nhận.** Lý do: chỉ xảy ra khi text thật sự đổi; gần cách GitHub báo khi sửa thêm mention; tránh lưu tập mention trước đó. Dùng thật thấy phiền thì đổi nguồn `mentioned` sang "mention mới xuất hiện" ở replan.
4. [ ] Dùng đúng hình của 109 (`manualInterest = { state, at }`, mã lý do `interested`, quy tắc nguồn hiệu lực ở 109 D-1) và nếu 106 chạy trước 109 thì 106 tự làm phần domain đó theo 109 D-1? **Mặc định: có.** Lý do: một hợp đồng cho cả hai story, 106 chỉ cấp dữ liệu (109 D-8); đổi tên/hình thì cả hai spec đổi trước khi story đầu tiên implement.
5. [ ] Bằng nhau (nguồn tự bật cùng thời điểm với Bỏ quan tâm) thì bản ghi tay thắng? **Mặc định: có** (so "sau hẳn"). Lý do: thao tác của người dùng là ý định rõ nhất; ca này gần như không xảy ra ngoài test.
6. [ ] Route nhận bản ghi của người chưa khớp và issue chỉ có mốc (UI 106 không gửi)? **Mặc định: có.** Lý do: bản ghi theo người, không cần login; 111 (Ghim tự bật Quan tâm) dùng lại; chặn thêm mã lỗi không giúp ai.
7. [ ] Chỉ có nút trên trang issue và panel (không trên dòng Inbox)? **Mặc định: có.** Lý do: epic dòng 106 "trên trang issue và panel"; dòng Inbox đã có nút đánh dấu đọc, thêm nút làm dòng chật (107/111 có thể xem lại).
8. [x] (GATE 2: chữ cố định "Quan tâm", trạng thái báo bằng sao đặc + aria-pressed, theo WCAG 2.5.3) Copy: "Quan tâm" / "Đang quan tâm", tooltip "Bỏ quan tâm"; ghi chú và lỗi như D-5? **Mặc định: có**, designer chỉnh chữ của nút; câu ghi chú và câu lỗi khoá ở e2e.
9. [ ] Có bước Design Artifact? **Mặc định: có, ngắn** (một nút bật/tắt mới trên thanh điều khiển dùng chung, cần chọn icon/chữ không lẫn với "Theo dõi lại", "Ghim" và nút đọc; ghi chú assign; vừa thanh khi panel hẹp). Nếu orchestrator muốn bỏ: dùng `IconButton` như `MarkReadControl` với icon "sao" đầy/rỗng, ghi chú assign là tooltip + `aria-describedby`, copy D-5.
10. [ ] Bật Quan tâm không làm issue chưa đọc (chỉ có tác dụng với bản dịch/assign sau đó hoặc khi issue đang chưa đọc)? **Mặc định: có.** Lý do: epic không yêu cầu; read state là của 103/105; tránh chuông nhảy khi người dùng đang đọc issue.
11. [ ] Câu phụ chuông rỗng khi đã khớp của 109 (`emptyHint` "Issue assign cho bạn, có @bạn hoặc có comment của bạn sẽ hiện ở đây.") thiếu Quan tâm tay sau 106: 106 **không** đổi câu này? **Mặc định: không đổi ở 106.** Lý do: spec 109 dự định khoá câu này bằng e2e; đổi ở 106 là re-lock e2e của 109, **ngoài** danh sách re-lock được uỷ. Đề nghị orchestrator báo analyst/GATE 1 của 109 viết sẵn câu có Quan tâm (vd. "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn quan tâm sẽ hiện ở đây.") trước khi 109 khoá e2e; nếu không kịp thì câu thiếu là chấp nhận được tới replan.

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, test xanh. Commit `feat(tracking): … (106)`.)
1. **Domain** (AC-1): 109 đã xong → chỉ thêm hàm trạng thái nút (`interestOn(reasons)` hoặc tương đương) và ca test còn thiếu. 109 chưa xong → làm 109 D-1 (`ManualInterest`, `RelevanceInput.manualInterest`, nguồn hiệu lực, mã `interested`) đúng như spec 109. Test 105 AC-2 giữ nguyên.
2. **Migration `0033`** + test (AC-2): `CREATE TABLE issue_interest (…) STRICT`; harness `/reset` xoá bảng mới (kiểm `clearAllTables`); `run-user.test.ts` (schema mới nhất 32 → 33) nếu có kiểm số.
3. **Repository** (AC-3): `getManualInterests`, `saveManualInterest` trên `TrackingRepository` + SQLite + mọi fake repository trong test.
4. **Use case** (AC-4): `MarkIssueInterested`, `RemoveIssueInterest` (`contexts/tracking/application/issue-interest.ts`), nối ở composition root (`readState` hoặc nhóm deps mới của `TranslatorApiDeps`).
5. **Read model** (AC-5, AC-6): `keepRelevant` nhận `viewer`, đọc bản ghi tay; `UnreadQuery`, `MarkAllRead` truyền `viewer`; `IssuePageQuery` nhận `relevantTo`, thêm `interest`.
6. **HTTP** (AC-7): `GET /api/issues/:id` gọi `githubIdentityOf`; route mới `PUT /api/issues/:id/interest` (self, zod); cập nhật test bảng route và đếm "27 route" trong chú thích `registerTranslatorApi`.
7. **Web** (AC-8): `api.ts` (kiểu `interest`, `putInterest`), hook `use-interest.ts` (mutation, cập nhật cache trang issue, invalidate `unread`), `InterestControl.tsx` trong `controls` của `IssueReader`; logic thuần `interest.ts` + test. Theo UI đã chốt ở bước design.
8. **E2E** (AC-9…AC-17) do e2e-writer viết và khoá; không re-lock file nào.
9. **Docs**: translator README (nút Quan tâm, khác "Theo dõi lại"), UL/`tracking.md` bỏ chữ "draft 106", ADR-0050 mục "Bổ sung (106)", `docs/spikes/diagnose.md` bước 106 của AC-19, roadmap ✅.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích + GATE 1 | 2026-12-15 | Analyst: 19 AC, migration 0033 (`issue_interest`), không ADR mới (bổ sung ADR-0050 lúc đóng), không re-lock. Orchestrator duyệt theo quyền uỷ mặc định Câu 1–11; Câu 11: câu phụ chuông rỗng của 109 đã gồm Quan tâm nên 106 không đổi. Có bước design ngắn |
| 2 Design + GATE 2 | 2026-12-15 | Designer: canvas 9 artboard. Orchestrator duyệt: chữ nút cố định "Quan tâm" (không "Đang quan tâm", Câu 8), icon sao, tooltip "Báo issue này trên chuông của bạn"/"Bỏ quan tâm", ghi chú assign là dòng dưới meta, đang gửi dùng aria-disabled thay disabled |
| 3 E2E + GATE 3 | 2026-12-15 | e2e-writer: `e2e/specs/106-interest-toggle.spec.ts`, 9 test AC-9…17, không thêm harness (AC-17 chặn PUT bằng `page.route`). Chưa chạy cục bộ (không có trình duyệt). Orchestrator duyệt và khoá |
| 4 Implement | 2026-12-15 | Domain (AC-1): 109 đã có `manualInterest`/`interested` nên chỉ thêm `interestOn(reasons)` (trạng thái nút, tương đương `interestOf`) + bảng ca. Migration `0033-issue-interest` (AC-2; `run-user.test.ts` schema 32 → 33; `/__test__/identity/clear` xoá thêm `issue_interest`). Repository `getManualInterests`/`saveManualInterest` (AC-3). Use case `MarkIssueInterested`/`RemoveIssueInterest` (`issue-interest.ts`, AC-4), nối vào `readState` của `TranslatorApiDeps`. Read model (AC-5, AC-6): `keepRelevant` và `relevanceReasonsOf` nhận `viewer`, đọc bản ghi tay cùng snapshot (bản ghi `on` không cần đọc content); `IssuePageQuery.get(…, relevantTo)` thêm `interest`, `getInterest` cho route. HTTP (AC-7): `GET /api/issues/:id` gọi `githubIdentityOf`; `PUT /api/issues/:id/interest` mức `self` (sau `PUT /api/unread/mark-all-read` trong bảng route); test ở `server/identity/identity-api.test.ts` (cạnh 105/109, cần GitHub users + member) và `api-route.test.ts`. Web (AC-8): `InterestControl.tsx` (+ `InterestAssignedNote` dưới dòng meta, `aria-describedby`), `interest.ts` (logic + copy), `use-interest.ts` (`setQueryData` từ response + tải lại chuông; ngoại lệ ghi ở `web/CLAUDE.md`), `putInterest`, `IconStar`; `/account` `intro2` mới. Docs: UL, `tracking.md`, ADR-0050 "Bổ sung (106)", README translator, `diagnose.md` R13–R16, `web/CLAUDE.md`. `pnpm typecheck && pnpm test` xanh; e2e chưa chạy được ở máy implement (không có trình duyệt). Roadmap ✅ để bước đóng story |
| 5 Review | 2026-12-15 | Reviewer: CHANGES_REQUESTED. Sửa: README translator bị dán hai lần (xoá bản trùng, thêm e2e 106 và ADR 0049/0050, câu tra lười gồm trang issue); `use-interest` vẫn `invalidateQueries` trang issue sau `setQueryData` (tránh lần tải cũ ghi đè), cập nhật ngoại lệ ở `web/CLAUDE.md`; `GET /api/issues/:id` coi lỗi tra identity là chưa khớp (trang không 500), ghi vào ADR-0050; đổi tên `interestViewOf`. Chấp nhận: tín hiệu đẩy của route dựa vào test chung mức `self` |
| 6 Verify | 2026-12-15 | CI trên 2cf199f: 9 e2e 106 xanh, 582 passed, unit 6436. Đỏ còn lại chỉ là 104 AC-11/13 (chờ user duyệt re-lock của 105) và một test 092 flaky không liên quan. Fix review c662b87 không đụng hành vi e2e |
| 7 Đóng | 2026-12-15 | Spec done, roadmap ✅, campaign ✅ |
