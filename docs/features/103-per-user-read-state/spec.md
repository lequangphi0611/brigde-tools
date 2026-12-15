# 103 — Đọc/chưa đọc riêng từng người + chuông cho member

- Trạng thái: done
- Tool: translator (read model `queries/`, route `translator-api.ts`, web `apps/app/web/src/tools/translator/`); chạm nền tảng: shell web (`ToolBell`), trạm đẩy (`server/push`, người nhận của chủ đề), Identity & Access (thêm một event, không đổi domain)
- Context: **Tracking** (read state theo người xem: dấu đọc, mốc đọc; use case đọc/chưa đọc nhận người xem; một migration mới `0030`); **Identity & Access** (phát event `AccountCreated` ở ba chỗ tạo tài khoản); web shell + web translator
- Cần UI: **có, ít** (không màn mới, không copy mới: hiện cho member các phần tử đã có của 006b). Đề xuất **không cần Design Artifact** (Câu hỏi 7)

> **Nguồn:** dòng 103 của `docs/product/roadmap.md` và epic `docs/product/epics/relevant-inbox.md` (mục 8 dòng 103; Nhật ký quyết định GATE 3, 2026-12-15, user chốt: (3) mốc bắt đầu: read state chung chép cho admin, member hiện có và tài khoản mới coi mọi thứ trước mốc là đã đọc; (4) bản dịch mới chỉ gồm comment của chính tôi vẫn làm chưa đọc với tôi). Epic đã chốt các quyết định này; spec không đổi chúng. Nền: 006b (read state, chuông), 031 (chế độ chỉ xem, read state trung tính), 048 (project đang xem, `unreadCount`), 052 (SSE, ADR-0037), 062 (nhiều admin), 029/030 (người xem `user:<id>`, phạm vi project).

## User story
Là admin hoặc member có translator, tôi muốn đọc/chưa đọc là của riêng tôi và có chuông của riêng tôi (chỉ đếm issue trong phạm vi tôi được xem), để việc người khác đọc không làm mất "chưa đọc" của tôi, và member cũng biết có bản dịch mới mà không phải hỏi admin.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 103 chỉ đổi *chủ sở hữu* read state (chung → theo người) và mở chuông/đọc cho member. Không lọc "liên quan tới tôi" (105), không GitHub login (104), không lý do (109), không Quan tâm (106), không Ghim (111), không nhóm ngày (108). "Vừa được assign → chưa đọc" là của **105** (epic mục 8 dòng 105 và Phản biện 3); 103 chỉ để mô hình làm được "chưa đọc cho riêng một người" (dấu đọc có `unreadSince` theo người) để 105 dùng.
2. **Mô hình lưu không nhân bản theo bản dịch** (gợi ý của epic, ADR cần viết 1): bản dịch mới chỉ cập nhật `Issue.lastTranslatedAt` (sự thật chung của issue). Trạng thái theo người là **dấu đọc** `(người xem, issue) → { readUpTo, unreadSince }` chỉ ghi khi người đó thao tác (đọc, chưa đọc, đánh dấu tất cả) và **mốc đọc** `người xem → startedAt` (một hàng mỗi tài khoản). Chưa đọc được **tính lúc đọc**: `unreadSince ≠ null` hoặc `lastTranslatedAt > max(startedAt, readUpTo)`. Không ghi gì theo người khi worker dịch xong (D-1).
3. **Mốc bắt đầu mà không dùng giờ tường trong migration** (D-3): migration SQL không có `Clock` (ADR-0008) và nhánh fake chạy migration lúc dựng DB, trước khi e2e đặt đồng hồ. Vì vậy mốc của tài khoản có sẵn lúc nâng cấp = `MAX(issue.last_translated_at)` (mọi bản dịch đã có là "trước mốc"), không phải giờ chạy migration; admin có sẵn được chép thêm dấu `unreadSince` cho issue đang chưa đọc trong state chung. Tài khoản tạo sau đó: mốc = thời điểm tạo (`Clock`), qua event mới `AccountCreated` (precedent `FirstAdminCreated` → Tracking, ADR-0029).
4. **Giữ e2e đã khoá của admin đơn lẻ bằng admin mặc định của harness không có mốc** (D-3): `fake-user` được harness tạo thẳng (không qua use case, không phát `AccountCreated`), coi như "admin có sẵn lúc nâng cấp" trên DB rỗng → không có mốc, mọi bản dịch tính như 006b. 006b, 008, 010, 011, 027, 048, 084 không đổi. Ngược lại, nếu mốc của `fake-user` là lúc tạo, `/reset` sau một test đặt đồng hồ muộn (vd 2026-12-11) sẽ làm admin của test sau (2026-12-01) không còn chưa đọc nào.
5. **Hợp đồng route đã khoá ép đường dẫn** (D-4): 030 AC-19 (không trong danh sách re-lock) khoá `POST /api/issues/I_A/read` của member → `403 forbidden`; 006b AC-A15 chặn `**/api/issues/*/read` để thử lỗi đánh dấu của admin. Nên lệnh đọc mới là **`PUT` cùng đường dẫn, mức `self`**, web gọi `PUT` cho mọi người; ba route `POST` cũ giữ mức `write` (chỉ admin, ghi dấu của chính admin gọi), web không dùng nữa. Đổi sang `self` ngay trên `POST` thì 030 AC-19 nhận `400` (thân `{}` sai) thay vì `403`; dùng đường dẫn mới thì 006b AC-A15 hết chặn được lệnh đọc. Phương án gọn hơn (bỏ alias `POST`) cần user duyệt re-lock 030 AC-19 (Câu hỏi 2).
6. **SSE có đích người mà giữ 052 AC-5** (D-5): 052 AC-5 (không trong danh sách re-lock) khoá "tín hiệu `translator.unread` không đích chỉ tới admin, member chỉ nhận `translator.issues`". Nên người nhận của `translator.unread` thành loại mới: **có đích → đúng người đó nếu có translator; không đích → chỉ admin** (giữ hành vi 052). Member biết có bản dịch mới qua `translator.issues` (đã tới member): web thêm `unread` và `viewing-project` vào bảng tải lại của `translator.issues`. Thao tác đọc của một người (route `self`) đã phát có đích người gọi (052 D-3), nên tab khác của chính họ cập nhật, người khác không nhận.
7. **Phạm vi khi tính chuông của member** (D-2): chỉ issue trong phạm vi (`isIssueInScope`, 031). Tên project trên mục chuông của member là board trong phạm vi (`scopedBoardOf`), không phải project gốc ngoài phạm vi (cùng lý do 031 Phản biện 9). Admin (`all`) giữ đúng hành vi chuông 006b (mọi issue, kể cả đã rời board).
8. **Phạm vi tính lúc đọc, mốc theo tài khoản (không theo board).** Board được cấp sau (hoặc cấp lại) → issue trên board đó có bản dịch sau mốc tài khoản và sau dấu đọc hiện chưa đọc. "Đánh dấu tất cả" chỉ ghi dấu cho issue đang đếm trên chuông (trong phạm vi). Đơn giản, đúng câu "bản dịch mới → chưa đọc với mọi người xem có issue trong phạm vi" khi phạm vi đổi theo thời gian (Câu hỏi 4).
9. **E2E đã khoá phải re-lock** (chỉ trong danh sách cho phép): 031 AC-9 (chuông member), AC-10 (member có nút đọc, gọi `/api/unread`), AC-16 (member chưa có board thấy chuông rỗng; Câu hỏi 3); 052 AC-6 (member gọi `/api/unread`). 031 AC-11 **không cần** re-lock: I_Y đã đọc với member (tạo sau bản dịch) nên `viewing-project-unread` vẫn không hiện; e2e-writer kiểm lại khi chạy. Ngoài danh sách: không cần (030 AC-19, 052 AC-5, 006b AC-A15, 060 AC-19 giữ nhờ D-4, D-5).
10. **Cỡ M, sát trần.** Server: 2 bảng + migration chép dữ liệu, hàm domain, 3 use case + handler event, 4 read model, 3 route mới, loại người nhận mới, event Identity. Web: bỏ ~6 nhánh `isAdmin`, đổi 3 mutation sang `PUT`, bảng chủ đề. Nếu vượt một ngày: **103a** server + migration (admin không đổi gì quan sát được; AC-1…AC-8 phần server) và **103b** web member + SSE + re-lock (AC-9…AC-17). 104 cần cả hai.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Read state theo người xem (Tracking, domain thuần)
- Giữ `Issue.lastTranslatedAt` (theo issue, chung): handler `MarkUnreadOnTranslationReady` chỉ đặt `lastTranslatedAt = occurredAt` khi có mục được tính (`countsAsNewTranslation`, 006b), **không còn** ghi `Issue.unreadSince` và không ghi gì theo người. Cột `issue.unread_since` để nguyên (migration đã merge không sửa), không đọc nữa sau migration `0030`.
- **Dấu đọc** `IssueReadMark { viewerId, issueId, readUpTo: string | null, unreadSince: string | null }` (bảng `issue_read_mark`, khoá `(viewer_id, issue_id)`). Vắng hàng = `{ null, null }`.
- **Mốc đọc** `ViewerReadStart { viewerId, startedAt: string | null }` (bảng `viewer_read_start`). Vắng hàng hoặc `null` = không có mốc.
- Hàm thuần (thay phần thân của `read-state.ts`, giữ tên hàm 006b nếu được):
  - `readStateFor(issue: { lastTranslatedAt }, mark, startedAt): IssueReadState` trả `{ unreadSince, lastTranslatedAt }` như 006b: `unreadSince = mark.unreadSince ?? (lastTranslatedAt > max(startedAt, mark.readUpTo) ? lastTranslatedAt : null)` (so bằng `Date.parse`; `null` = −∞). Mọi chỗ cũ dùng `isUnread`, `unreadAt` chạy trên kết quả này.
  - Bản dịch **đúng bằng** mốc là đã đọc (so `>`; Câu hỏi 5).
  - `lastTranslatedAtOnReady` (handler `MarkUnreadOnTranslationReady`) giữ `Issue.lastTranslatedAt` **tăng ngặt** theo issue: bản dịch mới có `occurredAt` ≤ giá trị hiện có → giá trị cũ + 1 ms (lần dịch đầu giữ đúng `occurredAt`). Dấu đọc chỉ ghi `readUpTo` tới `lastTranslatedAt` đã có, nên bản dịch mới luôn mới hơn mọi `readUpTo` và là chưa đọc, kể cả khi cùng thời điểm (006b AC-A5: đọc rồi "Dịch ngay" khi đồng hồ đứng yên); quy tắc "bằng mốc là đã đọc" không đổi. `asOf` của `UnreadQuery` = max(giờ `Clock`, `lastTranslatedAt` mới nhất trong các issue đang đếm), để "Đánh dấu tất cả" xoá được mốc +1 ms vượt giờ `Clock`.
  - `markReadFor(state, mark, upTo)`: giữ quy tắc 006b: `lastTranslatedAt ≠ null` và (`upTo = null` hoặc `lastTranslatedAt > upTo`) → không đổi (`newer_translation`); đã đọc → không đổi (`already_read`); còn lại → dấu mới `{ readUpTo: max(mark.readUpTo, lastTranslatedAt), unreadSince: null }`.
  - `markUnreadFor(mark, now)`: `unreadSince ??= now` (giữ `readUpTo`).
  - `coveredByUpTo` giữ nghĩa 006b trên state theo người.
- Không có author: bản dịch chỉ gồm comment do chính người xem viết **vẫn** làm chưa đọc với người đó (GATE 3 (4)); không đọc `author` ở đâu trong read state.

### D-2. Read model và use case nhận người xem
| Thành phần | Sau 103 |
|---|---|
| `MarkIssueRead.run(viewer, issueId, upTo, scope)`, `MarkIssueUnread.run(viewer, issueId, scope)` | Ghi dấu của `viewer`. Issue không có hoặc **ngoài phạm vi** → `issue_not_found`; chỉ có mốc → `issue_not_loaded` (409, như 006b). Trả `{ unread }` của chính `viewer` |
| `MarkAllRead.run(viewer, upTo, scope)` | Mọi issue đang chưa đọc với `viewer` **trong phạm vi** mà `coveredByUpTo(state, upTo)` → ghi dấu đã đọc. Trả `{ marked }` |
| `UnreadQuery.get({ viewer, scope })` (`GET /api/unread`) | Đếm + 20 mục mới nhất của `viewer`. `all`: mọi issue `contentsLoaded` như 006b. `only`: chỉ issue trong phạm vi; `projectTitle` = tên `scopedBoardOf(boards, scope)`. Không có board xem được → `{ count: 0, items: [], asOf }` |
| `IssueListQuery.list` | `unread`, `lastTranslatedAt` theo `viewer` (bỏ nhánh trung tính 031) |
| `IssuePageQuery.get(issueId, scope, viewer)` | `read` theo `viewer` (bỏ nhánh trung tính) |
| `ViewingProjectQuery.get` | `unreadCount` theo `viewer` cho từng project xem được (đếm issue chưa đọc với `viewer` đang `onBoard` của project đó, như 048 với admin) |
- Bỏ `seesReadState(scope)` (031). Mọi đọc read state trong **một** `UnitOfWork` như 006b. Port `TrackingRepository`: thay `getReadState`/`updateReadState`/`listReadStates`/`listUnread`/`countUnread`/`countUnreadByProject`/`markAllRead` bằng biến thể nhận `viewerId` (và tập issue trong phạm vi khi cần); tên cụ thể do implementer chọn theo UL.

### D-3. Mốc bắt đầu
| Ai | Mốc đọc | Dấu đọc ban đầu |
|---|---|---|
| Tài khoản có sẵn lúc chạy migration `0030` (mọi vai trò) | `MAX(issue.last_translated_at)` lúc migrate (`null` nếu chưa có bản dịch nào) | — |
| Admin có sẵn lúc migrate (**mọi admin**, 062; Câu hỏi 1) | như trên | Với mỗi issue có `issue.unread_since ≠ null`: `{ readUpTo: null, unreadSince: issue.unread_since }` (chép state chung) |
| Tài khoản tạo sau (link mời 059, thiết lập admin đầu tiên 029, harness `createAccount`) | `occurredAt` của `AccountCreated` (giờ `Clock` lúc tạo) | — |
| Admin mặc định của harness (`fake-user`, tạo bằng `ensureDefault`/`/reset`) | không có | — |
- Hệ quả: với admin có sẵn, số chưa đọc ngay sau nâng cấp **bằng** số trước nâng cấp và đúng các issue đó; member có sẵn: 0. Đổi vai trò (062) không đổi mốc hay dấu của người đó.
- Migration `0030` là SQL thuần (không giờ tường): tạo hai bảng, `INSERT … SELECT` từ `user_account (id, role)` và `issue`. Đây là ngoại lệ một lần của quy tắc "context không đọc bảng của context khác" (context-map mục Lưu trữ), ghi trong ADR-0048; code chạy không đọc chéo.
- Event mới `AccountCreated { userId, viewerId, role, occurredAt }` (kernel `shared/events/identity-events.ts`), phát trong transaction của `SetUpFirstAdmin` (cùng `FirstAdminCreated`), `SignUpWithInvite`, và route harness tạo tài khoản. Tracking nghe bằng handler `StartViewerReadState` (ghi `viewer_read_start` nếu chưa có hàng; idempotent). Không đổi `FirstAdminCreated`.

### D-4. Route translator
| Route | Mức | Member | Admin | Đổi ở 103 |
|---|---|---|---|---|
| `GET /api/unread` | read | 200, chuông của mình theo phạm vi | 200, chuông của mình | **bỏ `adminOnly`**, truyền `viewerOf`, `projectScopeOf` |
| `PUT /api/issues/:id/read` `{ upTo: string \| null }` | **self** | 200 `{ unread }` / 404 ngoài phạm vi / 409 chỉ có mốc | như member | **mới** |
| `PUT /api/issues/:id/unread` `{}` | **self** | 200 `{ unread: true }` / 404 / 409 | như member | **mới** |
| `PUT /api/unread/mark-all-read` `{ upTo }` | **self** | 200 `{ marked }` | như member | **mới** |
| `POST /api/issues/:id/read`, `POST /api/issues/:id/unread`, `POST /api/unread/mark-all-read` | write | 403 `forbidden` (030 AC-19 giữ) | ghi dấu của chính admin gọi (cùng use case) | chỉ đổi sang theo người; web không gọi nữa |
| `GET /api/issues`, `GET /api/issues/:id`, `GET /api/viewing-project` | read | read state của mình | read state của mình | truyền `viewerOf` cho read state |
- Body sai (`upTo` thiếu hoặc không phải ISO) → `400 { error: "invalid_input" }` như 006b. Cổng 401 → 403 → 415 giữ nguyên.

### D-5. Tín hiệu đẩy `translator.unread` có đích người
- `TopicAudience` thêm loại `{ kind: "toolTarget", tool: "translator" }` (tên do implementer chọn): tín hiệu **có đích** → mọi kết nối của người đó nếu có tool (hoặc admin); tín hiệu **không đích** → chỉ admin (đúng hành vi 052 hôm nay, giữ 052 AC-5 và `waitTwoBellRefreshes` của 006b). `translator.unread` dùng loại này; chủ đề khác không đổi.
- Nguồn: route `self` 2xx đã phát mọi chủ đề translator có đích người gọi (052 D-3) → `PUT` đọc/chưa đọc/tất cả của member tới đúng các tab của member, không tới ai khác. `TranslationReady` giữ `SIGNAL_TRANSLATION_READY` (không đích): admin nhận `translator.unread`, member nhận `translator.issues`.
- Web (`change-feed/topics.ts`): `translator.issues` tải lại thêm `["translator","unread"]` và `["translator","viewing-project"]`, để chuông và số `/projects` của member cập nhật khi có bản dịch mới. Không đổi poll dự phòng (60/30 giây).

### D-6. Web
- Shell: bỏ `ToolBell.adminOnly` và nhánh của nó trong `visibleBell` (translator là tool duy nhất khai báo). Chuông hiện với mọi người có translator, kể cả member chưa có board xem được (chuông rỗng; Câu hỏi 3).
- Translator: hiện cho member `RowMarkReadButton` + chấm, `MarkReadControl`, tự đánh dấu đã đọc (`shouldAutoMarkRead` bỏ tham số `isAdmin`), số `viewing-project-unread` (bỏ `isAdmin &&`). Ba mutation đọc gọi `PUT` (D-4). Copy, `data-testid`, vị trí giữ nguyên 006b/048.
- Vẫn chỉ admin (031, không đổi): Dịch ngay, mở bằng URL, Tải nội dung, Theo dõi lại, Thêm project, `/onboarding`, `/projects/new`, Hàng đợi, Tình trạng.

### D-7. Không đổi
- Toast Windows (Notification) không đọc read state, không đổi. Hàng đợi, Tình trạng, `/api/onboarding` (vẫn `adminOnly`). Phạm vi xem 031 (issue ngoài phạm vi = không tồn tại). Project đang xem 048. Quy tắc "bản dịch mới" (`countsAsNewTranslation`).

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin `fake-user` (không có mốc đọc, D-3). "Hai board" = `setProjects([P1, P2])`, P1 "Fake Project" (`org:fake/1`) có I_A (`acme/web#12` "ログイン画面が崩れる"), P2 "Bảng thứ hai" (`org:fake/2`) có I_Y (`acme/web#20` "二枚目の課題Y"), BASELINE rỗng rồi phát hiện, `runTranslation`. "Member B2" = `createAccount({ username: "dong-nghiep", role: "member" })` + `setAccess(…, [{ tool: "translator", projects: ["org:fake/2"] }])`, phiên trong browser context riêng (như 031). "Admin thứ hai" = `createAccount({ username: "quan-tri-2", role: "admin" })`. Tạo tài khoản **trước** khi phát hiện/dịch thì bản dịch là sau mốc (chưa đọc với họ); tạo **sau** thì là trước mốc. Đồng hồ: tạo tài khoản ở `NOW`, phát hiện + dịch ở `NOW + 1 phút` khi cần "sau mốc". `data-testid`, URL, mã lỗi API là hợp đồng; copy giữ nguyên 006b.

```gherkin
Scenario: AC-1 Read state theo người (domain, thuần)
  Given issue có lastTranslatedAt = T2
  Then không dấu, không mốc → chưa đọc, at = T2
  And mốc T2 → đã đọc (bản dịch đúng mốc là đã đọc); mốc T1 < T2 → chưa đọc
  And dấu readUpTo = T2 → đã đọc; readUpTo = T1 → chưa đọc
  And dấu unreadSince = T3 (kể cả readUpTo ≥ T2, kể cả mốc > T2) → chưa đọc, at = T2
  And issue chưa từng dịch (lastTranslatedAt null), dấu unreadSince = T3 → chưa đọc, at = T3; không dấu → đã đọc
  And markReadFor(upTo = T1 < T2) → không đổi, reason newer_translation; upTo null → newer_translation; upTo = T2 → dấu { readUpTo: T2, unreadSince: null }, đã đọc
  And markReadFor trên issue đã đọc → không đổi, already_read; markUnreadFor(now) giữ unreadSince cũ nếu đã có
  And coveredByUpTo khớp markReadFor(...).changed

Scenario: AC-2 Bản dịch mới không ghi gì theo người (use case, SQLite :memory:)
  Given hai người xem v1, v2 không mốc; issue I đã đọc với cả hai
  When TranslationReady của I có một mục new_comment
  Then chỉ Issue.lastTranslatedAt đổi; bảng issue_read_mark và viewer_read_start không có hàng mới
  And I chưa đọc với v1 và v2
  When v1 MarkIssueRead(upTo = lastTranslatedAt)
  Then I đã đọc với v1, vẫn chưa đọc với v2
  And TranslationReady chỉ có mục không tính (countsAsNewTranslation false) → không đổi gì

Scenario: AC-3 Migration 0030 chép state chung (SQLite :memory:)
  Given DB ở schema 0029: user_account có admin A1 (id 1), admin A2 (id 2), member M (id 3); issue I1 unread_since = U1, last_translated_at = L1; I2 đã đọc, last_translated_at = L2 (L2 > L1); I3 chưa từng dịch
  When chạy migration 0030
  Then viewer_read_start có user:1, user:2, user:3 với started_at = L2
  And issue_read_mark có đúng hai hàng (user:1, I1) và (user:2, I1) với unreadSince = U1, readUpTo null
  And với A1, A2: chưa đọc = [I1] (at = L1), I2, I3 đã đọc; với M: không có gì chưa đọc
  And DB không có tài khoản, không có bản dịch → hai bảng rỗng (không hàng mốc)

Scenario: AC-4 Mốc của tài khoản mới (use case + event)
  Given issue I có lastTranslatedAt = T1
  When tạo tài khoản qua SignUpWithInvite lúc T2 > T1
  Then AccountCreated phát trong cùng transaction; viewer_read_start của user mới = T2
  And I đã đọc với người mới
  When TranslationReady của I lúc T3 > T2
  Then I chưa đọc với người mới
  And SetUpFirstAdmin phát cả FirstAdminCreated và AccountCreated; StartViewerReadState gọi hai lần cùng người không đổi hàng đã có
  And harness ensureDefault (fake-user) không phát AccountCreated, không có hàng mốc

Scenario: AC-5 Read model theo người và phạm vi (SQLite :memory:)
  Given hai board; admin a (all), member m (only org:fake/2), cả hai không mốc; I_A, I_Y chưa đọc với cả hai; issue I_B trên cả hai board (project gốc org:fake/1), chưa đọc
  Then UnreadQuery a → count 3; m → count 2 (I_Y, I_B); mục I_B của m có projectTitle "Bảng thứ hai"
  And IssueListQuery của m ở org:fake/2: I_Y unread true, lastTranslatedAt khác null
  And IssuePageQuery("I_Y", m) → read.unread true; ViewingProjectQuery m → unreadCount org:fake/2 = 2
  When m đánh dấu I_Y đã đọc
  Then a vẫn count 3, I_Y vẫn unread true với a; m count 1
  When m MarkAllRead(asOf)
  Then I_A không có dấu của m (ngoài phạm vi); I_B có dấu của m; a vẫn count 3
  And member không có board xem được → UnreadQuery { count 0, items [] }
  And issue đã rời mọi board: vẫn đếm với a (như 006b), không đếm với m

Scenario: AC-6 Bảng route
  When dựng app và đọc bảng route /api/*
  Then route adminOnly đúng là GET /api/queue, GET /api/onboarding, GET /api/status, GET /api/status/summary (tool "translator"); GET /api/unread là read không adminOnly
  And có PUT /api/issues/:id/read, PUT /api/issues/:id/unread, PUT /api/unread/mark-all-read mức self, tool translator
  And POST /api/issues/:id/read, POST /api/issues/:id/unread, POST /api/unread/mark-all-read vẫn mức write
  And mọi route khác không đổi URL, tool, mức, thứ tự

Scenario: AC-7 HTTP: mỗi người chỉ đọc và ghi read state của mình
  Given hai board, dịch xong; member B2 và admin thứ hai tạo trước bản dịch (mốc trước); mỗi người có phiên
  Then B2: GET /api/unread → 200 count 1 (I_Y); PUT /api/issues/I_Y/read { upTo: lastTranslatedAt } → 200 { unread: false }; GET /api/unread → count 0
  And sau đó fake-user GET /api/unread → count 2; admin thứ hai → count 2
  And B2: PUT /api/issues/I_A/read → 404 { error: "issue_not_found" } (thân giống issue không có); PUT /api/issues/I_KHONG_CO/unread → 404
  And B2: POST /api/issues/I_Y/read { upTo } → 403 { error: "forbidden" }
  And fake-user: POST /api/issues/I_A/read { upTo } → 200, chỉ đổi state của fake-user
  And PUT /api/issues/I_Y/read thiếu Content-Type JSON → 415; thân { } → 400 invalid_input; không cookie → 401
  And issue chỉ có mốc: PUT read → 409 { error: "issue_not_loaded" }

Scenario: AC-8 Người nhận của translator.unread (trạm đẩy)
  Given kết nối của admin a1, admin a2, member m (có translator), member n (không có translator)
  When signal(["translator.unread"]) không đích
  Then chỉ a1, a2 nhận
  When signal(["translator.unread"], { userId: m })
  Then chỉ m nhận; signal có đích n → không ai nhận
  And route self 2xx của translator do m gọi → chỉ kết nối của m nhận translator.unread (cùng translator.issues, translator.projects); m không nhận translator.queue, translator.status
  And các chủ đề khác giữ người nhận như 052

Scenario: AC-9 Web: logic thuần
  Then visibleBell([translator], member có translator) → bell của translator; admin → bell; người không có translator → null
  And shouldAutoMarkRead({ contentsLoaded: true, unread: true, suppressed: false, visible: true }) → true (không còn tham số isAdmin)
  And queryKeysForTopics(["translator.issues"]) chứa ["translator","unread"] và ["translator","viewing-project"]
  And mutation đánh dấu đã đọc / chưa đọc / tất cả gửi PUT tới đúng đường dẫn D-4

Scenario: AC-10 E2E: hai admin đọc độc lập
  Given admin thứ hai tạo lúc NOW; một board, I_A và I_B phát hiện + dịch lúc NOW + 1 phút
  When fake-user mở "/" rồi mở "/issues/I_A"
  Then chuông fake-user "bell-count" = "1"
  And trong context của admin thứ hai, "/" có "bell-count" = "2", dòng I_A có "issue-row-unread"
  When admin thứ hai bấm "bell" rồi "bell-mark-all-read"
  Then chuông admin thứ hai không còn "bell-count"
  And fake-user tải lại "/": "bell-count" vẫn "1", dòng I_B có "issue-row-unread"

Scenario: AC-11 E2E: member có chuông, đọc/chưa đọc của riêng mình
  Given member B2 tạo lúc NOW; hai board phát hiện + dịch lúc NOW + 1 phút (fake-user chuông 2)
  When B2 mở "/"
  Then "bell-count" = "1"; mở "bell" có đúng một "bell-item" data-issue-id "I_Y", ghi "Bảng thứ hai"
  And dòng I_Y có "issue-row-unread" và "issue-row-mark-read"; không có "open-issue-url"
  When B2 bấm "issue-row-mark-read" của I_Y
  Then trong 10 giây không còn "bell-count", không còn "issue-row-unread"
  When B2 mở "/issues/I_Y" và bấm "issue-mark-unread"
  Then "bell-count" = "1"; ở lại 7 giây vẫn "1" (không tự đánh dấu lại)
  And context fake-user: "/" có "bell-count" = "2" suốt kịch bản; "/projects" có "viewing-project-unread" theo state của fake-user
  And B2 "/projects" có "viewing-project-unread" = "1" ở "Bảng thứ hai" (khi I_Y chưa đọc với B2)

Scenario: AC-12 E2E: member mở issue là đã đọc với riêng member
  Given như AC-11 (I_Y chưa đọc với B2 và fake-user)
  When B2 bấm dòng I_Y (panel)
  Then panel có "issue-title-vi"; trong 10 giây chuông B2 không còn "bell-count"
  And trình duyệt B2 gửi PUT /api/issues/I_Y/read, không nhận response 403 nào
  And fake-user "bell-count" vẫn "2"

Scenario: AC-13 E2E: mốc bắt đầu và bản dịch comment của chính mình
  Given một board, I_A phát hiện + dịch lúc NOW; sau đó tạo member "dong-nghiep" (translator, org:fake/1) lúc NOW + 1 phút
  When member mở "/"
  Then không có "bell-count", dòng I_A không có "issue-row-unread"
  When I_A có comment mới tác giả "dong-nghiep" được phát hiện + dịch lúc NOW + 2 phút
  Then trong 10 giây (không tải lại) chuông member "bell-count" = "1", dòng I_A có "issue-row-unread"
  And fake-user: comment mới tác giả "fake-user" trên I_A được dịch → I_A chưa đọc với fake-user

Scenario: AC-14 E2E: phạm vi tính lúc đọc
  Given member B2 tạo lúc NOW (chỉ org:fake/2); hai board dịch lúc NOW + 1 phút
  When B2 mở "bell", bấm "bell-mark-all-read"
  Then không còn "bell-count"
  When harness cấp thêm org:fake/1 cho B2
  Then trong 10 giây chuông B2 "bell-count" = "1", "bell-item" là I_A (bản dịch sau mốc, chưa có dấu của B2)
  And fake-user "bell-count" vẫn "2"

Scenario: AC-15 E2E: tín hiệu có đích người
  Given như AC-11; B2 mở hai tab "/" cùng context; fake-user có một recorder EventSource (như 052) mở trước thao tác
  When ở tab 1 B2 bấm "issue-row-mark-read" của I_Y
  Then tab 2 trong 10 giây không còn "bell-count"
  And trong 3 giây sau đó recorder của fake-user không nhận "translator.unread"
  When harness phát hiện + dịch issue mới I_Z trên org:fake/2
  Then trong 10 giây (không tải lại) chuông B2 "bell-count" = "1" ở cả hai tab

Scenario: AC-16 Hành vi admin đơn lẻ và e2e đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** xanh; e2e/specs.lock.json chỉ đổi dòng của 031 (AC-9, AC-10, AC-16 nếu chọn mặc định Câu hỏi 3), 052 (AC-6) và thêm dòng 103
  And 006b-read-state, 008, 010, 011, 027, 030, 048, 052 (trừ AC-6), 060, 084 xanh không sửa

Scenario: AC-17 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản trước 103 đang chạy, admin có N issue chưa đọc trên chuông, có ít nhất một member và (nếu có) admin thứ hai
  When deploy bản 103 (migration 0030)
  Then mọi admin thấy đúng N, đúng các issue cũ; member có sẵn thấy chuông không số
  When có bản dịch mới
  Then mọi người có issue trong phạm vi thấy chưa đọc; admin đọc không đổi số của member (trình duyệt khác qua LAN) và ngược lại
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/read-state.test.ts` |
| AC-2 | unit (SQLite `:memory:`) | `contexts/tracking/application/mark-unread-on-translation-ready.test.ts`, `mark-read.test.ts` |
| AC-3 | unit (migration) | test migration ở `apps/app/src/shared/infrastructure/sqlite/` (cạnh test migration hiện có) |
| AC-4 | unit | `contexts/tracking/application/start-viewer-read-state.test.ts` (mới), test `sign-up-with-invite`, `set-up-first-admin`, harness identity |
| AC-5 | unit | `apps/app/src/tools/translator/queries/{unread,issue-list,issue-page,viewing-project}.test.ts` |
| AC-6 | unit | `apps/app/src/server/api-route.test.ts` |
| AC-7 | unit (HTTP `app.request`) | test HTTP translator hiện có, `apps/app/src/server/identity/access-gate.test.ts` |
| AC-8 | unit | `apps/app/src/server/push/push-hub.test.ts`, `route-signals.test.ts` |
| AC-9 | unit (web) | `apps/app/web/src/app/identity/tool-access.test.ts`, `features/issue-reader/auto-mark-read.test.ts`, `shared/api/change-feed/topics.test.ts`, test API client translator |
| AC-10 … AC-15 | e2e | `e2e/specs/103-per-user-read-state.spec.ts` (mới) |
| AC-16 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` + re-lock bên dưới |
| AC-17 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm read state theo người (103)" |

### Re-lock e2e đã khoá (cần user duyệt; đều trong danh sách cho phép)
| File | Test | Đổi | Lý do |
|---|---|---|---|
| `e2e/specs/031-translator-member-readonly.spec.ts` | `AC-9 Inbox của member chỉ có board được cấp, không có thao tác ghi` | bỏ `"bell"` khỏi danh sách phải vắng (giữ `open-issue-url`, `issue-row-unread`, `issue-row-mark-read`: I_Y đã đọc với member vì tạo sau bản dịch) | member có chuông (D-6) |
| cùng file | `AC-10 Member mở issue không đổi trạng thái đọc của admin` | bỏ kiểm "không request `/api/unread`" và "không có `issue-mark-unread`"; giữ "không gửi `/api/onboarding`, không nhận 403, không có `translate-now`", "admin `bell-count` vẫn 2". Đề xuất thêm: member không gửi `PUT /api/issues/I_Y/read` vì I_Y đã đọc với member | member gọi `/api/unread`, có nút đọc (D-6); giữ ý chính "member không đổi state của admin" |
| cùng file | `AC-16 Member chưa được cấp board nào` | bỏ `"bell"` khỏi danh sách phải vắng (Câu hỏi 3, mặc định) | chuông hiện với mọi người có translator |
| `e2e/specs/052-sse-push-updates.spec.ts` | `AC-6 Member không gọi API chỉ admin khi có tín hiệu` | bỏ `unread` khỏi regex request cấm | `GET /api/unread` không còn chỉ admin; member tải lại chuông theo `translator.issues` |

Không cần: 031 AC-11 (xem Phản biện 9). Ngoài danh sách: **không** (030 AC-19 nhờ alias `POST` D-4; 052 AC-5 nhờ người nhận D-5; 006b AC-A15 nhờ `PUT` cùng đường dẫn).

Ghi chú cho e2e-writer: helper member/hai context, cửa sổ quan sát 7 giây và recorder EventSource như 031/052; phân biệt bản dịch trước/sau mốc bằng `setClock` trước `createAccount` và trước `runPoll`/`runTranslation`. Comment có tác giả: `SeedIssue.comments[].author` (kiểm tên trường trong `e2e/support/harness.ts`; nếu harness chưa có tác giả comment thì AC-13 chỉ cần "comment mới" và implementer thêm trường vào harness, không sửa e2e đã khoá).

## Tác động domain
- Thuật ngữ mới / sửa (→ `ubiquitous-language.md`, đã thêm dạng draft 103): **Dấu đọc** (mới), **Mốc đọc** (mới), **Chưa đọc** (theo người xem), **Chuông** (mọi người có translator), **Chế độ chỉ xem** (bỏ phần đọc/chưa đọc/chuông), **Đánh dấu đã đọc/chưa đọc** (theo người), **Mức truy cập route** (bỏ `/api/unread` khỏi `adminOnly`; ba route `self` mới), **Chủ đề thay đổi** (người nhận "có đích, không đích chỉ admin").
- Aggregate / invariant (Tracking): read state không còn là thuộc tính chung của `Issue`; chưa đọc của người xem tính từ `Issue.lastTranslatedAt` + dấu đọc + mốc đọc. Invariant: bản dịch mới không ghi gì theo người; thao tác đọc của một người không đổi state người khác; issue ngoài phạm vi không đọc/ghi được (404); chuông member chỉ đếm issue trong phạm vi.
- Event: **`AccountCreated`** (Identity & Access → Tracking), mới. `TranslationReady` không đổi.
- Port: `TrackingRepository` đổi nhóm read state sang theo người xem (D-2). `ToolBell` (web shell) bỏ `adminOnly`. `TopicAudience` (trạm đẩy) thêm một loại.
- Migration: `0030` (hai bảng + chép dữ liệu).
- ADR: **ADR-0048 (Accepted) Read state theo người xem** (`docs/architecture/adr/0048-per-viewer-read-state.md`). Khi xong, ADR-0031 và ADR-0037 thêm dòng "Hệ quả đã thực hiện (103)".

## UI (nếu có)
Không màn mới, không copy mới (Câu hỏi 7). Member thấy đúng các phần tử 006b/048 của admin: `bell`, `bell-count`, `bell-panel`, `bell-item`, `bell-mark-all-read`, `bell-empty`/`bell-error` (như 006b), `issue-row-unread`, `issue-row-mark-read`, `issue-mark-read`, `issue-mark-unread`, `issue-mark-error`, `viewing-project-unread`. Admin không đổi gì.

## Ngoài phạm vi
- Lọc chuông/Inbox theo "liên quan tới tôi", vừa được assign → chưa đọc (105); GitHub login (104); lý do (109); Quan tâm (106); tab Inbox (107); nhóm ngày (108); Ghim (111).
- Thông báo trình duyệt, lọc toast theo người (epic: ngoài phạm vi).
- Xoá cột `issue.unread_since` (để nguyên, không đọc).
- Admin xem hoặc sửa read state của người khác.

## Câu hỏi mở
(Orchestrator chọn mặc định nếu epic không chặn; mỗi câu ghi mặc định đề xuất.)
1. [ ] "Read state chung chép cho admin" = **mọi admin hiện có** hay chỉ admin đầu tiên? **Mặc định: mọi admin hiện có** (gợi ý của epic, Phản biện 9; với một admin hai cách như nhau).
2. [ ] Đường dẫn lệnh đọc: **mặc định `PUT` cùng đường dẫn mức `self` + giữ ba `POST` cũ mức `write` làm alias chỉ admin** (không re-lock ngoài danh sách). Phương án gọn: đổi thẳng `POST` thành `self`, bỏ alias, cần user duyệt re-lock `e2e/specs/030-tool-project-permissions.spec.ts` › `AC-19 Member không gọi được route ghi, chưa đọc của admin không đổi` (đổi `/api/issues/I_A/read` sang một route ghi khác, vd `/api/issues/I_A/relisten`). Lý do mặc định: chiến dịch không được re-lock 030.
3. [ ] Member chưa có board xem được có thấy chuông (rỗng) không? **Mặc định: có** (re-lock 031 AC-16 bỏ `bell`). Lý do: chuông là của tool, không phụ thuộc board; ẩn theo board cần shell biết phạm vi. Phương án khác: ẩn chuông khi `GET /api/viewing-project` trả không có project (giữ 031 AC-16, thêm nhánh ở web).
4. [ ] Mốc theo tài khoản, phạm vi tính lúc đọc: board được cấp (lại) sau thì bản dịch sau mốc tài khoản trên board đó hiện chưa đọc (AC-14). **Mặc định: chấp nhận.** Phương án khác: mốc theo (người, board) lúc được cấp, cần Tracking biết thời điểm cấp quyền (thêm event `AccessChanged`), to hơn đáng kể.
5. [ ] Bản dịch có thời điểm **đúng bằng** mốc: đã đọc hay chưa? **Mặc định: đã đọc** (so `>`; "trước hoặc tại mốc" là trước khi có tài khoản). Ảnh hưởng thực tế chỉ ở e2e cùng `NOW`.
6. [ ] Mốc của tài khoản mới = lúc tạo tài khoản hay lần đầu đăng nhập/được cấp translator? **Mặc định: lúc tạo** (event có sẵn chỗ phát; người được mời thường tạo và dùng ngay).
7. [ ] Bỏ qua bước design? **Mặc định: có** (không màn mới, không copy mới; như 031 Câu hỏi 9).
8. [ ] Migration đọc `user_account` (ngoại lệ một lần, ADR-0048) hay seed lúc khởi động qua port `KnownViewers` do composition root cài từ Identity? **Mặc định: migration SQL** (một bước, nguyên tử với tạo bảng; code chạy vẫn không đọc chéo).

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, test xanh.)
1. **Domain** `read-state.ts`: `readStateFor`, `markReadFor`, `markUnreadFor`, `coveredByUpTo` theo người (AC-1). Kiểu `IssueReadMark`, `ViewerReadStart`.
2. **Migration `0030`** + test migration (AC-3): bảng `issue_read_mark (viewer_id TEXT, issue_id TEXT REFERENCES issue(id), read_up_to TEXT, unread_since TEXT, PRIMARY KEY (viewer_id, issue_id)) STRICT`, `viewer_read_start (viewer_id TEXT PRIMARY KEY, started_at TEXT) STRICT`, chỉ mục cần cho đếm; chép theo D-3. Harness `/reset` xoá hai bảng.
3. **Repository + use case** (AC-2, AC-5 phần ghi): `TrackingRepository` nhóm read state theo `viewerId`; `MarkUnreadOnTranslationReady` chỉ ghi `lastTranslatedAt`; `MarkIssueRead`/`MarkIssueUnread`/`MarkAllRead` nhận `viewer`, `scope`.
4. **Event `AccountCreated`** (AC-4): kiểu ở `shared/events/identity-events.ts`; phát ở `SetUpFirstAdmin`, `SignUpWithInvite`, harness `createAccount` (không ở `ensureDefault`); handler `StartViewerReadState` ở Tracking, nối ở composition root.
5. **Read model** (AC-5): `UnreadQuery`, `IssueListQuery`, `IssuePageQuery`, `ViewingProjectQuery` theo người; bỏ `seesReadState`.
6. **HTTP** (AC-6, AC-7): `GET /api/unread` bỏ `adminOnly`; ba route `PUT … self`; ba `POST` cũ gọi cùng use case với người gọi; cập nhật `api-route.test.ts`.
7. **Trạm đẩy** (AC-8): loại người nhận mới cho `translator.unread` ở `push-hub.ts` + `createPushHub`; cập nhật bảng D-2/D-3 của spec 052 (ghi chú 103).
8. **Web** (AC-9): bảng chủ đề; mutation `PUT`; bỏ `ToolBell.adminOnly`, nhánh `isAdmin` của nút đọc/chấm/tự đánh dấu/`viewing-project-unread`. Bước này và bước 6 đi cùng PR (Phản biện 3 của 031: không để web gọi route bị chặn).
9. **E2E** (AC-10…AC-15) do e2e-writer viết và khoá; re-lock bốn test ở bảng trên sau khi user duyệt.
10. **Docs**: `docs/product/tools/translator/README.md` (bỏ "chuông chỉ admin", read state trung tính; thêm read state theo người), `tracking.md`/`identity-access.md`/UL bỏ chữ "draft 103", `docs/operations/README.md` nếu có dòng log mới (dự kiến không), `docs/spikes/diagnose.md` mục AC-17; ADR-0048 → Accepted.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | Analyst: spec draft, 17 AC (6 e2e mới + 9 unit + toàn bộ e2e + thủ công), Cần UI có (ít, đề xuất bỏ design), 8 câu hỏi mở có mặc định; migration `0030`; ADR-0048 nháp (Proposed); UL, `tracking.md`, `identity-access.md`, `context-map.md` cập nhật dạng draft. Re-lock: 031 AC-9, AC-10, AC-16; 052 AC-6 (đều trong danh sách); không re-lock ngoài danh sách |
| GATE 1 | 2026-12-15 | Orchestrator duyệt theo quyền uỷ của campaign relevant-inbox: lấy mặc định cả 8 câu hỏi mở (chép cho mọi admin; `PUT self` + giữ alias `POST write`; member chưa có board vẫn có chuông, re-lock 031 AC-16; mốc theo tài khoản; bằng mốc = đã đọc; mốc lúc tạo tài khoản; migration SQL). Câu 7: bỏ bước design (không màn/copy mới) |
| 3 Khoá e2e | 2026-12-15 | e2e-writer: 6 test mới (AC-10…AC-15); re-lock 031 AC-9/AC-10/AC-16, 052 AC-6 (chỉ bỏ điều kiện kiểm). GATE 3 duyệt theo quyền uỷ, `pnpm e2e:lock`. Phiên cloud không chạy được Playwright: đỏ/xanh xác nhận trên CI PR #38 |
| Verify CI: sửa 006b AC-A5 | 2026-12-15 | CI e2e đỏ duy nhất `006b-read-state` › AC-A5: đồng hồ harness đứng yên, đọc B tới `readUpTo = NOW` rồi "Dịch ngay" xong lúc NOW → `lastTranslatedAt` vẫn NOW = đã đọc. Sửa: `lastTranslatedAt` tăng ngặt (+1 ms) và `asOf` của chuông không nhỏ hơn `lastTranslatedAt` đang đếm (D-1); unit test tái hiện ở `queries/unread.test.ts`. Không sửa e2e |
| 4 Implement | 2026-12-15 | 3 lượt: bdd2b99..ab086f5 (domain, migration 0030, repo/use case, `AccountCreated`), dd72f57..5648d65 (read model, `PUT self`, `toolTarget`), 8040b6b + 042f311 (web, docs) |
| 6 Review | 2026-12-15 | APPROVE, 3 nit: sửa 2 (f4bc8f4: `/identity/clear` xoá dấu/mốc đọc; ADR-0048 ghi đúng cách đếm), nit 3 là dòng log này |
| 5 Verify | 2026-12-15 | Unit 6190 xanh; CI f9a05b3: e2e 545 passed. Không chụp được màn thật (phiên cloud không có trình duyệt) |
| 7 Đóng | 2026-12-15 | Trạng thái done, roadmap ✅; PR chung #38 của campaign relevant-inbox |
