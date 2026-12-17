# 117 — Member mở issue bằng URL / Tải nội dung trên board được xem

- Trạng thái: done
- Tool: translator (+ nền tảng: dùng lại mức truy cập `scoped` của ADR-0053, không đổi router)
- Context: **Tracking** (`LoadIssueOnDemand.open` / `load` nhận phạm vi project, kết quả `out_of_scope`; dòng log `[open-issue]` / `[load-issue]`); HTTP translator (`translator-api.ts`: hai route chuyển `write` → `scoped`, ánh xạ kết quả theo phạm vi, helper đăng ký route `scoped`); web translator (Inbox: ô "Mở issue bằng URL" cho member; Backlog: nút "Tải nội dung" cho member; câu lỗi biến thể member)
- Cần UI: **có, ít** (hiện hai phần tử có sẵn cho member + biến thể copy lỗi cho member; không màn mới). Mục UI để trống chờ bước design (Câu hỏi 9: đề xuất designer chỉ chốt copy, không cần canvas)

> **Nguồn:** dòng 117 của `docs/product/roadmap.md` ("Member mở issue bằng URL / Tải nội dung, chỉ board được xem", Tracking, UI có, cỡ S, phụ thuộc 116, 023); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 2 (member có translator được **Mở issue bằng URL / Tải nội dung**, chỉ trong board được xem; không xem hàng đợi, không huỷ job; đổi "member chỉ xem" → ADR), dòng cuối Nhật ký (mục 13: không chạm 117); mục 5 (route `write` chỉ admin là luật của router; `open-by-url`, `load` cần mức truy cập mới có kiểm phạm vi board → ADR B); mục 6 M3 dòng 117 ("ngoài phạm vi trả như 'không tồn tại' (031)") và "Xong khi"; mục 7 "Không nên cắt" (quy tắc "chỉ trong board được xem" ở 116–120); mục 8 ADR B (116, dùng lại ở 117–120b); mục 9 dòng 117 (`031-…` AC-9, AC-13: `open-issue-url`, `backlog-load` vắng với member). Phụ thuộc đã ✅: 116 (ADR-0053 Accepted: mức `scoped`, "Để mở" helper đăng ký route `scoped` chốt ở 117), 023 (`LoadIssueOnDemand.load`, nút "Tải nội dung").
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `09694c8`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve (Nhật ký, mục 4–12), roadmap dòng 240–251; `docs/product/tools/translator/README.md` (dòng 17, 21, 83); spec 116 (D-1, AC-5, AC-15, Re-lock, Câu hỏi, Workflow log), 031 (phản biện, D-1…D-4, AC-9…AC-16), 023 (phản biện 7–8, Q-3), 011 (qua e2e); ADR-0018, ADR-0031, ADR-0053 (cả "Ghi nhận khi triển khai"); `docs/domain/ubiquitous-language.md` (dòng 36, 37, 68, 204), `docs/domain/bounded-contexts/tracking.md` (dòng 36–37, 105–109), `identity-access.md` (dòng 61, 65), `apps/app/src/CLAUDE.md` (dòng 12, 99–100), `docs/operations/README.md` (dòng 104); code: `tools/translator/http/translator-api.ts` (dòng 137–151, 180–194, 270–299), `server/app.ts:77`, `server/api-route.ts`, `server/api-route.test.ts:167–177`, `server/tool-catalog.ts:20`, `contexts/tracking/application/{load-issue-on-demand.ts, open-issue-line.ts, load-issue-line.ts, issue-interest.ts, tracking-repository.port.ts}`, `contexts/tracking/domain/issue-scope.ts`, `contexts/translation/application/enqueue-on-content-changed.ts`, `composition-root.ts` (dòng 1304–1305, 1488–1511), `shared/ports/github-gateway.port.ts` (`GitHubFailureReason`, `fetchIssueByNumber`); web `features/inbox/InboxPage.tsx`, `features/open-issue/{OpenIssueForm.tsx, open-issue-error.ts, use-open-issue.ts}`, `features/backlog/{BacklogPage.tsx, BacklogRow.tsx, backlog-labels.ts, api.ts, use-backlog.ts}`, `features/issue-reader/IssueReader.tsx` (`issue-not-loaded`), `shared/github-hint.ts`; e2e `031` (AC-9, AC-13, AC-16), `103` (AC-11), `011` (AC-15…AC-20), `023` (AC-11, AC-12), `112` (AC-3), `022` (AC-9), `e2e/support/harness.ts` (`seedBoard`, `seedIssues` `onBoard: false`, `failGitHub`, `holdTranslations`, `createAccount`, `setAccess`).

## User story
Là **member có quyền translator**, khi tôi có link một issue thuộc board tôi được xem mà app mới chỉ có mốc (chưa tải nội dung), tôi muốn tự **dán URL để mở** issue đó (Inbox) hoặc bấm **Tải nội dung** ở Backlog, rồi Dịch ngay (116), mà không phải nhắn admin. Issue nằm ngoài các board tôi được xem thì app trả lời như không có, không cho tôi biết board khác có gì.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Hai route vẫn `write` (chỉ admin):** `POST /api/issues/open-by-url` (`translator-api.ts:270`) và `POST /api/issues/:id/load` (`translator-api.ts:288`). Handler **không nhận phạm vi** (`deps.openIssueByUrl(url)`, `deps.loadIssue(id)`), vì hôm nay chỉ admin (phạm vi `all`) tới được. Member gọi → `403 forbidden` ở cổng (`decideRouteAccess`), trước handler.
- **Use case `LoadIssueOnDemand`** (`load-issue-on-demand.ts`): `open(url)` (dòng 47) parse URL → `fetchIssueByNumber` (gh của admin) **ngoài transaction** → `null` thì `issue_not_found`; có snapshot thì `apply` (dòng 82): một `UnitOfWork`, không có hàng `issue` → `issue_not_on_board` (dòng 86), có thì `refreshIssue` (ghi nội dung, có thể phát `ContentChanged`). `load(issueId)` (dòng 65): không có hàng `issue` → `issue_not_found` **không gọi GitHub** (dòng 66), rồi `fetchIssueDetails([id])`, `missing` → `issue_unavailable`, còn lại `apply`. Không kiểm phạm vi ở đâu.
- **Mẫu kiểm phạm vi có sẵn trong Tracking:** `issue-interest.ts:22–30`, `mark-read.ts:29`, `inbox-pin.ts:19`: trong `UnitOfWork`, `getIssue` rồi `isIssueInScope(scope.kind === "all" ? [] : listBoardsOf([id]), scope)` (`domain/issue-scope.ts`). 117 ở cùng context nên dùng thẳng hàm domain này (khác 116: Translation phải viết lại luật qua `IssueContentReader.isInScope`, ADR-0053 "Ghi nhận khi triển khai").
- **Phân biệt lỗi hôm nay (admin):** `issue_not_found` (404, "Không tìm thấy issue trên GitHub."), `issue_not_on_board` (409, "Issue không nằm trên board đang theo dõi."), `github_failed` (502 + `reason`, câu hướng dẫn có lệnh `gh auth login`, `pnpm diagnose`: `shared/github-hint.ts`), `invalid_url`/`wrong_host`/`not_issue_url` (400). Load: `issue_not_found`, `issue_unavailable` (404), `github_failed` (502). Copy khoá ở e2e 011 AC-17…AC-20 và 023 AC-12 (admin).
- **Web ẩn với member** bằng `useIsAdmin()`: `InboxPage.tsx:63` (`{isAdmin ? <OpenIssueForm /> : null}`), `BacklogRow.tsx:83` (nút `backlog-load` chỉ admin) và `backlog-labels.ts:42` `rowTitle(row, isAdmin)`: dòng chỉ có mốc của **admin** là chữ không link (có nút), của **member** là link mở panel (panel hiện `issue-not-loaded`, 031 AC-13). `BacklogRow.tsx:41` thêm class `rowReadonly` cho member.
- **Nội dung mới do lần tải theo yêu cầu phát `ContentChanged`** (chỉ khi issue mở, đang theo dõi và snapshot mới hơn mốc, ADR-0018) → `EnqueueOnContentChanged` gộp như poll: job **không có người yêu cầu** (bảng D-3 của 116: "Poll tạo job mới → null", "Poll gộp vào job `queued` → giữ nguyên").
- **Log:** `[open-issue] OK|NOT_FOUND|NOT_ON_BOARD|INVALID|FAIL` (`open-issue-line.ts`), `[load-issue] OK|NOT_FOUND|UNAVAILABLE|FAIL` (`load-issue-line.ts`); chỉ mã và số (`docs/operations/README.md:104`).
- **Harness đủ dùng:** `seedBoard` hai board như e2e 031, `seedIssues` với `onBoard: false` (issue có trên GitHub, không trên board), `failGitHub(count, reason)`, `holdTranslations`, `createAccount` + `setAccess` + `createSession`. Không có bộ đếm lời gọi `gh` (→ "không gọi GitHub" khoá bằng unit).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 2 và mục 6 M3. 116 đã mở Dịch ngay; 117 chỉ mở hai đường đưa **nội dung** issue chỉ có mốc vào app, để member Dịch ngay được. Thêm board / tự cấp quyền (dán URL **board**) là 118/119, không đụng.
2. **"Ngoài phạm vi trả như 'không tồn tại'" phải định nghĩa theo từng route, vì "không tồn tại" của hai route khác nhau:**
   - `load` theo **node id** (như trang issue 031): "không tồn tại" = `404 issue_not_found`, cùng thân với id không có. Kiểm phạm vi **trước** khi gọi GitHub (không tốn `gh` của admin, không lộ gì), kiểm lại trong transaction (board bị thu hồi / issue rời board trong lúc chờ GitHub).
   - `open-by-url` theo **URL**: app phải gọi GitHub trước mới biết node id (issue chỉ có mốc không có `repo`/`number` trong bảng `issue`, ADR-0018). Với app, "issue không có" ở route này là **"không nằm trên board"** (`409 issue_not_on_board`). Trả `404 issue_not_found` cho issue ngoài phạm vi thì member phân biệt được "issue này nằm trên một board tôi không xem" (404) với "không nằm trên board nào" (409) → **lộ dữ liệu ngoài phạm vi**, trái 031. Vì vậy ngoài phạm vi → `409 issue_not_on_board`, thân giống hệt issue không nằm trên board nào. (Câu hỏi 1)
3. **Lộ tồn tại trên GHES qua `gh` của admin** (rủi ro mới, epic chưa nêu): `open-by-url` của member chạy `fetchIssueByNumber` bằng token `gh` của admin. Nếu giữ `issue_not_found` riêng khi GitHub trả `null`, member dò được issue/repo nào **tồn tại** trên GHES kể cả repo họ không có quyền đọc (chỉ tồn tại, không nội dung). Epic M4 chủ ý kiểm quyền GHES của member trước khi cho thêm board (QĐ mục 13). Đề xuất **gộp** với phạm vi `only`: GitHub `null`, không trên board, ngoài phạm vi → cùng `409 issue_not_on_board`; câu cho member vẫn đúng cho cả ba ca ("Issue không nằm trên board bạn được xem"). Admin giữ nguyên phân biệt (011 AC-18, AC-19 khoá). (Câu hỏi 1, phương án B: tra thẻ issue trước khi gọi `gh`.)
4. **Không đổi `packages/`, không đổi router, không migration, không event mới.** Dùng lại `scoped` (ADR-0053); use case nhận `scope` như `MarkIssueInterested`. Đóng "Để mở" của ADR-0053 bằng một **helper đăng ký route `scoped` cục bộ trong `translator-api.ts`** (handler nhận `scope` làm tham số), không thêm API vào router nền tảng. (Câu hỏi 5)
5. **Nội dung mới do member tải đi vào job của app, không ghi member là người yêu cầu.** Lần tải theo yêu cầu có ngữ nghĩa của một lần `refresh` sớm (ADR-0018): event `ContentChanged` → job như poll (luật key `app`, người yêu cầu null). Chỉ Dịch ngay (116) mới gắn người yêu cầu. Hệ quả: member mở URL của issue có comment mới làm app dịch comment đó bằng key của app / CLI, sớm hơn chu kỳ poll; chấp nhận (poll cũng sẽ làm). (Câu hỏi 6)
6. **Backlog của member giống admin:** dòng chỉ có mốc hiện chữ không link + nút "Tải nội dung" (bỏ nhánh `isAdmin` ở `rowTitle`, `rowReadonly`, nút). Lý do: panel `issue-not-loaded` không có thao tác nào ("Nội dung sẽ được tải… khi issue có thay đổi"), giờ member có nút thì link đó vô ích. Hệ quả: 031 AC-13 dòng 223–224 (bấm title I_Z → panel `issue-not-loaded`) không còn đúng → re-lock **trong AC-13 (mục 9) nhưng ngoài "chỗ đụng" epic ghi**. Phương án giữ link + thêm nút thì chỉ re-lock dòng 219. (Câu hỏi 3)
7. **Copy lỗi cho member:** câu `github_failed` hiện có hướng dẫn chạy `gh auth login`, `pnpm diagnose` trên máy server, member không làm được. Đề xuất biến thể member "báo admin" (giữ `data-error-code`, `data-reason`); copy của admin không đổi (011 AC-17…AC-20, 023 AC-12 khoá). Câu `issue_not_on_board` của member nói "board bạn được xem" và gợi ý nhờ admin cấp quyền. (Câu hỏi 4)
8. **Re-lock ngoài mục 9 của epic: e2e 103 AC-11 dòng 218** (`m.getByTestId("open-issue-url")` `toHaveCount(0)` cho member). Mục 9 chỉ nêu 031. **Cần user duyệt** (Câu hỏi 7, mục "Re-lock e2e").
9. **Rủi ro chấp nhận:** member có thể gọi `gh` của admin nhiều lần (mỗi lần dán URL / bấm Tải; lời gọi chồng cùng issue đã gộp trong bộ nhớ, ADR-0018); không đặt trần (Câu hỏi 10). Lần tải của member có thể bật toast `ContentChanged` trên máy admin sớm hơn poll (như poll). Member bị thu hồi board trong lúc chờ GitHub → kiểm lại trong transaction, không ghi.
10. **Cỡ: S** (ước nửa ngày đến một ngày): use case + 2 hàm log + HTTP + helper (S−), web ba điểm bỏ cổng `useIsAdmin` + biến thể copy (S−), e2e mới + re-lock 2 file. Không đề xuất tách.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Hai route chuyển sang `scoped` (ADR-0053, Bổ sung 117)
- `POST /api/issues/open-by-url` và `POST /api/issues/:id/load`: `{ tool: "translator", access: "scoped" }`. Body, trần thân, `415`, thứ tự `401 → 403 → 415 → handler` như cũ. Member không có translator → `403`. Tín hiệu đẩy 2xx như `write` (ADR-0053 QĐ 5).
- Các route ghi khác giữ nguyên (Theo dõi lại, huỷ, dừng, tạm dừng, dịch lại ở Hàng đợi, thêm/kiểm project, kiểm môi trường: `write`; `translate-now`: `scoped`).
- **Helper** (đóng "Để mở" của ADR-0053): trong `registerTranslatorApi`, hàm cục bộ `scopedRoute(method, path, handler: (c, scope: ProjectScope) => Response | Promise<Response>, extra?)` gọi `api.route(method, path, { tool: "translator", access: "scoped", ...extra }, (c) => handler(c, projectScopeOf(c)))`. Ba route `scoped` (`translate-now` chuyển sang helper, `open-by-url`, `load`) đăng ký qua helper; `api.route` với `access: "scoped"` không còn được gọi trực tiếp trong file (kiểm bằng unit đọc bảng route + review). Không đổi `createApiRouter`.

### D-2. Use case nhận phạm vi (Tracking)
- `LoadIssueOnDemand.open(url, scope)` và `load(issueId, scope)` (tham số bắt buộc; composition root và harness truyền `ALL_PROJECTS` cho mọi lời gọi không đến từ HTTP, nếu có). Kết quả thêm `{ kind: "out_of_scope" }` cho cả hai.
- `load(issueId, scope)`: (1) không có hàng `issue` → `issue_not_found`; (2) phạm vi `only` và `!isIssueInScope(listBoardsOf([id]), scope)` → `out_of_scope`; hai bước này **trước** khi gọi GitHub. (3) như cũ (`fetchIssueDetails`, `missing` → `issue_unavailable`). (4) `apply(snapshot, scope)`.
- `open(url, scope)`: parse, gọi GitHub như cũ (`null` → `issue_not_found`), rồi `apply(snapshot, scope)`.
- `apply(snapshot, scope)` trong `UnitOfWork`: đọc lại `current`; không có → `issue_not_on_board`; phạm vi `only` và ngoài phạm vi (tính lại trong transaction) → `out_of_scope`, **không ghi, không event**; còn lại như cũ. Phạm vi `all` không đọc `listBoardsOf` (như `issue-interest.ts`).
- Không đổi `refreshIssue`, quy tắc im lặng, mốc, gộp lời gọi chồng, event.

### D-3. Ánh xạ HTTP theo phạm vi
| Kết quả use case | Phạm vi `all` (admin) | Phạm vi `only` (member) |
|---|---|---|
| `opened` | 200 `{ issueId }` | 200 `{ issueId }` |
| `open`: `invalid_url` (3 lý do) | 400 `{ error: <lý do> }` | như admin |
| `open`: `issue_not_found` (GitHub `null`) | 404 `{ error: "issue_not_found" }` | **409 `{ error: "issue_not_on_board" }`** (Câu hỏi 1) |
| `open`: `issue_not_on_board` | 409 `{ error: "issue_not_on_board" }` | 409, như admin |
| `open`: `out_of_scope` | không xảy ra | **409 `{ error: "issue_not_on_board" }`** |
| `load`: `issue_not_found` | 404 `{ error: "issue_not_found" }` | như admin |
| `load`: `out_of_scope` | không xảy ra | **404 `{ error: "issue_not_found" }`** |
| `load`: `issue_unavailable` | 404 `{ error: "issue_unavailable" }` | như admin |
| `github_failed` | 502 `{ error: "github_failed", reason }` | như admin |
- Ba ca 409 của member có thân **giống hệt** nhau; `load` ngoài phạm vi có thân giống hệt id không có. Ánh xạ là hàm thuần ở `http/` (vd `openIssueResponse(result, scope)`), test bằng bảng.

### D-4. Log
- `[open-issue] OUT_OF_SCOPE` và `[load-issue] OUT_OF_SCOPE` (mã mới, chỉ mã; không người gọi, URL, id). Log giữ mã thật của use case (`NOT_FOUND` khi GitHub `null`) dù HTTP của member đã gộp, để admin đọc log biết chuyện gì xảy ra. Cập nhật bảng log ở `docs/operations/README.md` khi implement. (Câu hỏi 8)

### D-5. Job của nội dung mới
- Không đổi Translation: `ContentChanged` từ lần tải của member → `EnqueueOnContentChanged` như poll (người yêu cầu null, luật key `app`). Dịch nội dung chỉ có mốc vừa tải (lưu im lặng) vẫn qua Dịch ngay của member (116, người yêu cầu = member). (Câu hỏi 6)

### D-6. Yêu cầu cho designer (không phải thiết kế)
- **Inbox:** member có ít nhất một board xem được thấy `OpenIssueForm` (`open-issue-url`, `open-issue-url-input`, `open-issue-url-submit`) ở cùng chỗ admin. Member chưa có board (`translator-no-board`) **không** có form (Câu hỏi 2). Câu hướng dẫn dưới ô (`HINT`): admin giữ nguyên; member có thể dùng câu nói "board bạn được xem" (designer chốt; hôm nay không e2e nào khoá câu này).
- **Lỗi `open-issue-url-error` của member** (`data-error-code`, `data-reason` như admin): `issue_not_on_board` → tiêu đề/câu nói issue không nằm trên board **bạn được xem** (gồm cả ca link sai số), gợi ý kiểm link, chờ chu kỳ poll nếu issue vừa thêm vào board, hoặc nhờ admin cấp quyền xem board chứa issue; `github_failed` → "App không lấy được issue từ GitHub", "Thử lại sau; nếu vẫn lỗi, báo admin" kèm mô tả ngắn theo `reason` **không** có lệnh `gh …`, `pnpm …`; `invalid_url`, `wrong_host`, `not_issue_url`, `network`, `unknown` dùng câu chung (không nhắc lệnh). Admin: không đổi chữ nào.
- **Backlog:** member thấy nút `backlog-load` trên dòng chỉ có mốc và dòng đó **giống admin** (title chữ không link, không class `rowReadonly`) (Câu hỏi 3). Bấm: như admin (đang tải, panel mở issue, làm mới danh sách). Lỗi `backlog-row-error` của member: `github_failed` biến thể "báo admin" không lệnh; `issue_unavailable` câu nói GitHub không trả issue cho app (không "bạn không có quyền đọc"); `issue_not_found` giữ "App không còn issue này. Tải lại trang…" (gồm cả ca board bị thu hồi).
- Không đổi: `issue-not-loaded` trên trang issue (không thêm nút), `backlog-add-project`, `project-switch-add`, `issue-relisten` vẫn chỉ admin.
- Ràng buộc: trang member không gọi route `adminOnly` (031 AC-10); không nhận phản hồi 403 nào trong luồng mở/tải. Biến thể copy chọn theo vai trò bằng `useIsAdmin()` (chưa biết phiên → coi như member: câu "báo admin" an toàn cho cả hai).

## Acceptance criteria
Quy ước (như e2e 031/116): sau `reset` có admin mặc định (phiên sẵn trong context). "Hai board": P1 "Fake Project" (`org:fake/1`) có I_A (`acme/web#12`, đã tải, đã dịch) và **I_W** (`acme/web#22`, chỉ có mốc); P2 "Bảng thứ hai" (`org:fake/2`) có I_Y (`#20`, đã tải, đã dịch), **I_Z** (`#21`, chỉ có mốc) và **I_V** (`#23`, chỉ có mốc); I_W, I_Z, I_V có sẵn từ BASELINE. "mem1" = member `dong-nghiep`, translator, chỉ `org:fake/2`, phiên trong context riêng. URL dạng `https://ghes.example/acme/web/issues/<n>`. Radio dịch mặc định "Claude CLI". Copy là đề xuất (designer chốt); `data-testid`, URL, mã lỗi HTTP là hợp đồng.

```gherkin
Scenario: AC-1 Member mở issue chỉ có mốc bằng URL trên board được xem rồi Dịch ngay
  Given hai board; mem1 đăng nhập
  When mem1 mở "/" và dán URL của I_Z (#21) vào open-issue-url-input rồi bấm open-issue-url-submit
  Then trang/panel issue I_Z hiện "issue-title-ja" = title Nhật của I_Z; title, body ở trạng thái "Chưa dịch"; nút translate-now hiện
  When mem1 bấm translate-now và harness chạy hàng đợi
  Then "issue-title-vi" hiện bản dịch; không toast
  And dòng I_Z có trong Inbox của mem1
  And trình duyệt mem1 không nhận phản hồi 403 nào và không gọi route adminOnly nào trong suốt kịch bản

Scenario: AC-2 URL ngoài phạm vi, không trên board, không có trên GitHub: một câu trả lời
  Given hai board; một issue #30 có trên GitHub nhưng không trên board nào (onBoard false); mem1 đăng nhập
  When mem1 dán lần lượt URL của I_W (#22, chỉ trên P1), I_A (#12, chỉ trên P1), #30 và #999 (không tồn tại)
  Then mỗi lần open-issue-url-error có data-error-code="issue_not_on_board", role="alert", câu biến thể member (mục D-6); URL vẫn là "/"
  And trang không hiện title Nhật/Việt của I_W, I_A ở đâu
  And POST /api/issues/open-by-url (phiên mem1) với bốn URL trả cùng 409 và thân giống hệt { "error": "issue_not_on_board" }
  And GET /api/issues/I_W (phiên admin) vẫn có issue.contentsLoaded = false (không ghi gì)

Scenario: AC-3 Member Tải nội dung từ Backlog
  Given hai board; mem1 đăng nhập
  When mem1 mở "/backlog"
  Then dòng I_Z (data-loaded="false") có nút backlog-load "Tải nội dung"; dòng I_Y không có nút
  When mem1 bấm backlog-load của I_Z
  Then panel mở issue I_Z với "issue-title-ja" (như admin, 112 AC-3); nút translate-now hiện
  And sau đó dòng I_Z có data-loaded="true" và không còn backlog-load
  And không có "backlog-add-project"

Scenario: AC-4 Lỗi GitHub với member: câu "báo admin", không lệnh vận hành
  Given hai board; mem1 đăng nhập
  When harness failGitHub(1, "not_authenticated") và mem1 dán URL của I_Z
  Then open-issue-url-error data-error-code="github_failed", data-reason="not_authenticated"; có câu báo admin; không chứa "gh auth login", "pnpm"
  When mem1 bấm lại open-issue-url-submit
  Then mở được I_Z
  When mem1 mở "/backlog", harness failGitHub(1, "network") và mem1 bấm backlog-load của I_V
  Then backlog-row-error data-error-code="github_failed"; không chứa "gh ", "pnpm"; nút backlog-load bật lại; URL vẫn ở "/backlog"
  When GitHub không còn trả chi tiết I_V (như 023 AC-12) và mem1 bấm lại
  Then backlog-row-error data-error-code="issue_unavailable"

Scenario: AC-5 Hợp đồng HTTP của hai route với member
  Then POST /api/issues/I_W/load (mem1, I_W chỉ trên P1) trả 404 và thân giống hệt POST /api/issues/khong-co/load: { "error": "issue_not_found" }
  And GET /api/issues/I_W (admin) vẫn contentsLoaded = false
  And POST /api/issues/I_Z/load (mem1) trả 200 { "issueId": "I_Z" }
  And member không có tool translator → 403 { "error": "forbidden" } ở cả hai route; không phiên → 401; thiếu Content-Type JSON → 415
  And admin: POST open-by-url với #999 vẫn 404 { "error": "issue_not_found" } (011 AC-18 không đổi)

Scenario: AC-6 Issue chỉ có mốc nằm trên cả hai board
  Given issue I_B (#31) chỉ có mốc, nằm trên cả P1 và P2; mem1 (chỉ P2)
  Then mem1 Tải nội dung I_B từ "/backlog" được; mem1 mở I_B bằng URL được
  Given I_B rời P2 (lần quét thành công không còn thấy trên P2, vẫn trên P1)
  Then POST /api/issues/I_B/load (mem1) → 404 issue_not_found; open-by-url URL của I_B (mem1) → 409 issue_not_on_board

Scenario: AC-7 Nội dung mới do member tải đi vào job của app
  Given hai board; I_Y đã tải và đã dịch; trên GitHub I_Y có thêm một comment mới và updatedAt mới hơn mốc (chưa poll)
  When mem1 dán URL của I_Y
  Then trang issue I_Y của mem1 có khối comment mới ở trạng thái "Đang chờ dịch" (không bấm Dịch ngay)
  When harness giữ lần dịch, bơm hàng đợi, admin mở "/queue"
  Then hàng I_Y có queue-row-requester data-key-rule="none" (job của app, không phải mem1)
  When thả lần dịch
  Then comment mới của I_Y có bản dịch trên trang của mem1

Scenario: AC-8 Member không có board xem được thì không có ô mở URL
  Given mem1 có translator nhưng không được cấp board nào
  When mem1 mở "/"
  Then thấy "translator-no-board"; không có "open-issue-url"
  When admin cấp P2 cho mem1
  Then (không tải lại) "open-issue-url" hiện cùng danh sách

Scenario: AC-9 Admin không đổi
  Then e2e đã khoá giữ xanh không sửa: 011 AC-15…AC-21 (mở bằng URL, copy lỗi admin gồm "gh auth login --hostname ghes.example"), 023 AC-11, AC-12 (Tải nội dung, copy lỗi admin), 112 AC-3 (Tải nội dung và Mở bằng URL mở panel), 022 AC-9 (admin chưa có project không có ô URL)

Scenario: AC-10 Use case theo phạm vi (unit, FakeGitHub + SQLite :memory:)
  Given hai board như quy ước
  Then load("I_W", only {org:fake/2}) → out_of_scope và FakeGitHub không nhận lời gọi nào; load("khong-co", only {…}) → issue_not_found, không gọi GitHub
  And load("I_Z", only {org:fake/2}) → opened; load("I_W", all) → opened (admin như cũ)
  And board P2 bị bỏ theo dõi (hoặc I_Z rời P2) trong lúc chờ GitHub (sau fetch, trước UnitOfWork) → load("I_Z", only {org:fake/2}) → out_of_scope; I_Z vẫn contentsLoaded false; không event
  And open(URL #22, only {org:fake/2}) → out_of_scope, không ghi, không event; open(URL #22, all) → opened
  And open(URL #999, only {…}) → issue_not_found (use case giữ mã thật); open(URL #30 không trên board, only {…}) → issue_not_on_board
  And open(URL của I_Y có comment mới, only {org:fake/2}) → opened, events = 1 (ContentChanged như ADR-0018)

Scenario: AC-11 HTTP, bảng route và helper (unit + integration)
  Then bảng route của translator: open-by-url, load, translate-now là scoped (đúng ba route, theo thứ tự đăng ký cũ); các route ghi khác giữ mức cũ
  And openIssueResponse / loadIssueResponse (hàm thuần) cho đúng bảng D-3 với cả hai phạm vi; ba ca 409 của phạm vi only có thân bằng nhau
  And route scoped 2xx phát tín hiệu như write; 4xx không phát
  And handler của ba route scoped nhận phạm vi qua helper scopedRoute (không đọc projectScopeOf trực tiếp)

Scenario: AC-12 Dòng log
  Then formatOpenIssueLine({ kind: "out_of_scope" }) = "[open-issue] OUT_OF_SCOPE"; formatLoadIssueLine({ kind: "out_of_scope" }) = "[load-issue] OUT_OF_SCOPE"
  And các mã cũ không đổi; không dòng nào chứa URL, owner, repo, số issue, node id, tên người dùng

Scenario: AC-13 Web thuần (unit)
  Then rowTitle(row chỉ có mốc) → { kind: "plain" } cho mọi vai trò (bỏ tham số vai trò hoặc giữ mà không còn khác nhau)
  And openIssueErrorCopy(code, reason, host, "member") cho github_failed mọi reason không chứa "gh " và "pnpm"; "admin" giữ đúng chuỗi cũ
  And loadErrorCopy(…, "member") tương tự; "admin" giữ đúng chuỗi cũ
  And showOpenIssueForm({ isAdmin, noBoard }) → admin: true (guard 022 lo trường hợp chưa có project); member: !noBoard
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/117-member-open-load-issue.spec.ts` |
| AC-2 | e2e (UI + `page.request`) | e2e ở trên |
| AC-3 | e2e | e2e ở trên |
| AC-4 | e2e (`failGitHub`) | e2e ở trên |
| AC-5 | e2e (`page.request`) | e2e ở trên |
| AC-6 | e2e | e2e ở trên |
| AC-7 | e2e (`holdTranslations`) | e2e ở trên |
| AC-8 | e2e | e2e ở trên |
| AC-9 | e2e đã khoá (không sửa) | `e2e/specs/011-translate-now.spec.ts`, `023-board-backlog.spec.ts`, `112-issue-panel-non-modal.spec.ts`, `022-start-without-project.spec.ts` |
| AC-10 | unit + integration SQLite | `apps/app/src/tools/translator/contexts/tracking/application/load-issue-on-demand.test.ts` |
| AC-11 | unit + integration HTTP | `apps/app/src/server/api-route.test.ts` (bảng route); test HTTP của translator (cạnh `translator-api.ts`, file do implementer chọn theo mẫu hiện có); `apps/app/src/server/push/route-signals.test.ts` |
| AC-12 | unit | `contexts/tracking/application/open-issue-line.test.ts`, `load-issue-line.test.ts` |
| AC-13 | unit | `apps/app/web/src/tools/translator/features/backlog/backlog-labels.test.ts`, `features/open-issue/open-issue-error.test.ts`, file test của hàm `showOpenIssueForm` (implementer đặt cạnh `InboxPage`) |

### Re-lock e2e đã khoá
**Trong phạm vi mục 9 của epic (dòng 117: `031-…` AC-9, AC-13):**
1. `e2e/specs/031-translator-member-readonly.spec.ts` **dòng 118** (test "AC-9 Inbox của member chỉ có board được cấp, không có thao tác ghi"): bỏ `"open-issue-url"` khỏi mảng phần tử vắng (giữ `"issue-row-unread"`, `"issue-row-mark-read"` như hiện tại). Tuỳ e2e-writer thêm `toBeVisible` cho `open-issue-url`.
2. `e2e/specs/031-translator-member-readonly.spec.ts` **dòng 219** (test "AC-13 Backlog của member chỉ xem"): bỏ `"backlog-load"` khỏi mảng (giữ `"backlog-add-project"`, thuộc 118).

**Trong AC-13 (mục 9) nhưng ngoài "chỗ đụng" epic ghi (orchestrator xét có cần user không; phụ thuộc Câu hỏi 3):**
3. `e2e/specs/031-translator-member-readonly.spec.ts` **dòng 223–224**: member bấm `backlog-row-title` của I_Z (chỉ có mốc) rồi thấy panel `issue-not-loaded`. Theo mặc định Câu hỏi 3 (dòng chỉ có mốc của member giống admin: chữ không link), hai dòng này không còn đúng → thay bằng bấm `backlog-load` của I_Z và thấy panel có `issue-title-ja` (hoặc bỏ hai dòng, vì AC-3 của 117 đã khoá luồng này). Nếu chọn phương án "giữ link + thêm nút", không cần re-lock dòng này.

**Ngoài mục 9 của epic (cần user duyệt riêng, Câu hỏi 7):**
4. `e2e/specs/103-per-user-read-state.spec.ts` **dòng 218** (test "AC-11 Member có chuông, đọc/chưa đọc của riêng mình"): `await expect(m.getByTestId("open-issue-url")).toHaveCount(0);` → bỏ dòng (hoặc đổi thành `toBeVisible()`). Ý test (chuông và đọc/chưa đọc của member) giữ nguyên; dòng này chỉ là phần "chế độ chỉ xem" 031 còn sót trong 103.

Đã rà, không re-lock: 030 AC-19 và 032 AC-13 (mảng 403 không có `open-by-url`, `load`); 022 AC-9 (admin chưa có project, guard onboarding); 011, 023, 027, 112 (chạy bằng admin); 116 (không khẳng định gì về hai route này); 031 AC-11, AC-15, AC-16 (`project-switch-add`, `/onboarding`, `/projects/new`, `translator-no-board`: không đổi; AC-16 không kiểm `open-issue-url` và D-6 giữ form ẩn khi chưa có board).

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, draft 117): sửa dòng "Chế độ chỉ xem" (mở bằng URL, Tải nội dung không còn chỉ admin), "Lấy chi tiết theo yêu cầu" (nhận phạm vi, kết quả `out_of_scope`, ánh xạ "như không tồn tại" theo route), "Mức truy cập route" (route `scoped` thứ hai, thứ ba; helper `scopedRoute`). Không thuật ngữ mới.
- Aggregate / invariant: không đổi aggregate. Invariant mới (draft ở `tracking.md`): lần tải theo yêu cầu với phạm vi `only` không ghi gì cho issue ngoài phạm vi (kiểm trong transaction); `load` ngoài phạm vi không gọi GitHub. Không event mới.
- Port mới hoặc đổi: không port mới. `LoadIssueOnDemand.open/load` thêm tham số `scope`; `TranslatorApiDeps.openIssueByUrl(url, scope)`, `loadIssue(issueId, scope)`.
- Migration: không.
- ADR: **ADR-0053 thêm mục "Bổ sung 117" (draft, chờ GATE 1)**: hai route `scoped`, helper đăng ký cục bộ (đóng "Để mở"), nghĩa "như không tồn tại" của từng route, gộp `issue_not_found` cho phạm vi `only`, `gh` của admin chạy cho member. Không ADR mới (quyết định nằm trong khuôn ADR-0053 đã chấp nhận, đảo ngược dễ: đổi lại mức route).

## UI (nếu có)
Không canvas (GATE 1, Câu 9): không màn mới, chỉ hiện phần tử có sẵn cho member và thêm biến thể copy. Bố cục, primitive, token, testid, `role`/`aria-*` giữ đúng 011 (form mở bằng URL) và 023 (dòng Backlog); không token mới. Câu 7 còn chờ user: mục này thiết kế như thể ô mở URL hiện cho member có board.

**Quy tắc chọn biến thể:** biến thể theo vai trò người xem, đọc bằng `useIsAdmin()` (không fetch). `true` → copy admin; `false` (member, hoặc chưa biết phiên) → copy member. Copy admin **giữ nguyên từng chữ** (bảng của 011 mục UI và 023 "UI đã chốt"; khoá ở e2e 011 AC-17…AC-20, 023 AC-12 và `open-issue-error.test.ts`). Gợi ý hình dạng code (implementer chọn tên): `openIssueErrorCopy(code, reason, host, role)`, `loadErrorCopy(code, reason, host, role)` với `role: "admin" | "member"` (AC-13); `githubReasonHint(reason, host)` của admin không đổi, thêm hàm riêng cho member (vd `githubReasonHintMember(reason)`) trong `tools/translator/shared/github-hint.ts`, dùng chung cho mở bằng URL và Tải nội dung. Copy member **không có** đoạn `code` (không dấu huyền, không `<code>`), không chữ "gh ", "pnpm", "GH_HOST", không tên máy chủ.

### UI-1. Inbox `/`: ô "Mở issue bằng URL" cho member
- Vị trí, DOM, thứ tự, nhãn, placeholder, nút, trạng thái đang mở, hộp lỗi: **như admin** (011). Không thêm phần tử, không đổi testid.
- Khi nào hiện (thay `isAdmin ? <OpenIssueForm /> : null`):
  | Người xem | Danh sách `/` | Form `open-issue-url` |
  |---|---|---|
  | admin | mọi state | hiện (như hôm nay; admin chưa có project đã bị guard 022 đưa đi) |
  | member | đang tải lần đầu | **không** (chưa biết có board hay không; tránh form hiện rồi mất khi ra `translator-no-board`) |
  | member | lỗi tải lần đầu (`Notice` "Không tải được danh sách") | **không** |
  | member | `ok`, 0 board (`translator-no-board`) | **không** (Câu 2) |
  | member | `ok`, ≥ 1 board | **hiện**, trên danh sách, cùng chỗ admin |
  - Đổi giữa chừng (luồng đẩy / poll, không tải lại trang): admin cấp board đầu tiên → form hiện cùng lúc danh sách thay `translator-no-board` (AC-8); thu hồi board cuối cùng → form mất cùng danh sách, ô nhập và câu lỗi đang có mất theo. Làm mới nền lỗi (`refreshError`, dữ liệu cũ vẫn `ok`) không ẩn form.
  - Hàm thuần `showOpenIssueForm` (AC-13): với member, `noBoard` hiểu là "chưa biết có board" khi danh sách chưa `ok` (implementer truyền giá trị đó, hoặc thêm tham số trạng thái danh sách; xem mục "Cần duyệt ở GATE 2", điểm 1).
- Câu gợi ý dưới ô (`HINT`, `t-meta`, `--ink-muted`):
  - admin (giữ nguyên): "Dán link issue từ board đang theo dõi, kể cả issue chưa có trong danh sách. App lấy nội dung mới nhất từ GitHub rồi mở trang issue."
  - member: "Dán link issue từ board bạn được xem, kể cả issue chưa có trong danh sách. App lấy nội dung mới nhất từ GitHub rồi mở trang issue."
- Thành công: như admin (mở panel issue, 112; `invalidateQueries` danh sách). Member không nhận 403 trong luồng này; 403 bất ngờ (mất quyền translator giữa chừng) để `shared/api/session-expiry.ts` lo như mọi trang.

### UI-2. Copy lỗi `open-issue-url-error` của member
Dáng như 011: `Notice variant="error"`, `role="alert"`, dòng 1 `t-body-strong` + `IconWarn` (tiêu đề), dòng 2 `t-meta` (câu giải thích); `data-error-code` luôn có, `data-reason` chỉ khi `github_failed`. Server gộp ba ca của member (không trên board nào, trên board member không được xem, GitHub không có issue) thành `issue_not_on_board` (D-3), nên một câu phải đúng cho cả ba.

| `data-error-code` | Tiêu đề (member) | Câu giải thích (member) |
|---|---|---|
| `issue_not_on_board` | "Issue không nằm trên board bạn được xem." | "Kiểm tra lại link. Nếu issue vừa được thêm vào board, chờ lần quét sau rồi thử lại. Nếu issue nằm trên board khác, nhờ admin cấp quyền xem board đó." |
| `github_failed` | "App không lấy được issue từ GitHub." | theo `data-reason`, bảng UI-4 |
| `wrong_host` | "URL không thuộc máy chủ GitHub app đang theo dõi." (như admin) | "App chỉ mở issue trên máy chủ GitHub đã cấu hình cho app. Kiểm tra lại tên máy chủ trong link." (bỏ "GH_HOST"; GATE 2 điểm 2) |
| `unknown` | "Không mở được issue." (như admin) | "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." (member không xem được log của app; GATE 2 điểm 2) |
| `invalid_url`, `not_issue_url`, `network` | như admin | như admin (không nhắc lệnh, member làm được) |
| `issue_not_found` | như admin | như admin. Member không nhận mã này từ `open-by-url` (D-3); giữ nhánh để hàm đủ mã |

### UI-3. Backlog `/backlog`: dòng chỉ có mốc và nút "Tải nội dung" cho member
- Dòng của member **giống admin** (Câu 3): bỏ class `rowReadonly` (lưới `title | meta | hành động` như admin, cột hành động có mặt ở mọi dòng để các cột thẳng nhau); dòng chỉ có mốc có thẻ: `backlog-row-title` là `span` không link (JaTag + Nhật), không còn link mở panel `issue-not-loaded`; dòng chưa có thẻ: `backlog-row-no-card` như admin. `rowTitle` cho cùng kết quả với mọi vai trò.
- Nút `backlog-load` (chỉ dòng `data-loaded="false"`), mọi state như admin (023/112): rảnh `Button secondary` "Tải nội dung", `aria-describedby` → id ô title; đang chạy `disabled` + `aria-busy="true"` "Đang tải…", nút các dòng khác `disabled`; thành công → làm mới backlog + Inbox, mở panel issue (112 AC-3); lỗi → `backlog-row-error` ở hàng 2 của dòng, giữ tới lần bấm sau, nút bật lại, URL giữ `/backlog`.
- Vẫn chỉ admin, không đổi: `backlog-add-project`, link "Xem trang Tình trạng" ở `backlog-not-scanned`, `project-switch-add`.

`backlog-row-error` của member (`role="alert"`, `data-error-code`; dáng như 023: `IconWarn` + **tiêu đề** in đậm + câu):

| `data-error-code` | Tiêu đề (member) | Câu giải thích (member) |
|---|---|---|
| `github_failed` | "App không tải được nội dung từ GitHub." | theo `reason`, bảng UI-4 (dòng không gắn `data-reason`, như admin) |
| `issue_unavailable` | "GitHub không trả issue này cho app." | "Issue có thể đã bị xoá hoặc chuyển sang repo khác. Nếu bạn vẫn mở được issue trên GitHub, báo admin." |
| `issue_not_found` | "App không còn issue này." (như admin) | "Tải lại trang để xem danh sách mới." (như admin; gồm ca board bị thu hồi, `load` ngoài phạm vi) |
| `unknown` | "Không tải được nội dung." (như admin) | "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." (GATE 2 điểm 2) |

### UI-4. Câu theo `reason` của `github_failed` cho member (dùng chung UI-2 và UI-3)
Mỗi câu nói ngắn lỗi nằm ở đâu (máy chạy app, không phải máy của member) rồi việc member làm được. Lỗi do cấu hình máy chạy app: "Báo admin." Lỗi có thể tự hết: "Thử lại …; nếu vẫn lỗi, báo admin." (cùng giọng 073, `account-ai-key-copy.ts`).

| `reason` | Câu (member) |
|---|---|
| `not_authenticated` | "GitHub CLI trên máy chạy app chưa đăng nhập. Báo admin." |
| `scope_missing` | "Token của GitHub CLI trên máy chạy app thiếu quyền. Báo admin." |
| `gh_not_found` | "Máy chạy app chưa cài GitHub CLI. Báo admin." |
| `network` | "Máy chạy app không kết nối được tới máy chủ GitHub. Thử lại sau ít phút; nếu vẫn lỗi, báo admin." |
| `timeout` | "GitHub phản hồi quá lâu. Thử lại sau ít phút; nếu vẫn lỗi, báo admin." |
| `process_failed` | "GitHub CLI trên máy chạy app bị lỗi. Thử lại; nếu vẫn lỗi, báo admin." |
| `bad_output` | "App không đọc được kết quả từ GitHub CLI. Thử lại; nếu vẫn lỗi, báo admin." |
| còn lại (vắng, lạ) | "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." |

Mọi câu chứa "báo admin" (ba câu đầu viết hoa "Báo admin."): e2e AC-4 kiểm không phân biệt hoa thường (vd `/báo admin/i`) và kiểm không chứa "gh auth login", "gh ", "pnpm".

### data-testid
Không testid mới, không thuộc tính mới. Dùng lại: `open-issue-url`, `open-issue-url-input`, `open-issue-url-submit`, `open-issue-url-error` (`data-error-code`, `data-reason`), `translator-no-board`, `backlog-row` (`data-loaded`), `backlog-row-title`, `backlog-row-no-card`, `backlog-load`, `backlog-row-error` (`data-error-code`). Không đổi: `issue-not-loaded` (trang/panel issue chỉ có mốc, không thêm nút), `backlog-add-project`, `project-switch-add`, `issue-relisten`.

### Cần duyệt ở GATE 2
1. **Ẩn form với member khi danh sách chưa `ok`** (đang tải lần đầu, lỗi tải lần đầu): làm rõ AC-13 `showOpenIssueForm` (AC chỉ nói member: `!noBoard`; hôm nay `noBoard` là `false` khi chưa `ok`, nên làm đúng chữ AC thì form hiện lúc đang tải rồi mất nếu member không có board). Đề xuất: member chỉ thấy form khi danh sách `ok` và có ≥ 1 board; admin không đổi. Không đổi e2e nào (AC-8 "hiện cùng danh sách" vẫn đúng).
2. **Biến thể member ngoài ba mã D-6 nêu:** `wrong_host` (bỏ "GH_HOST") của mở bằng URL và `unknown` ("báo admin" thay "xem log của app") của cả mở bằng URL và Tải nội dung. D-6 ghi các mã này "dùng câu chung (không nhắc lệnh)"; câu admin không có lệnh nhưng nhắc biến môi trường và log trên máy chạy app mà member không đọc được. Bỏ điểm này thì các mã đó dùng nguyên câu admin.
3. **Tiêu đề `github_failed` của member khác admin** ("App không lấy được…", "App không tải được…": thêm chủ ngữ "App" để rõ lỗi nằm ở kết nối GitHub của app, theo gợi ý D-6) và **tiêu đề `issue_unavailable` thêm "cho app"**. Admin giữ tiêu đề cũ.
4. **Từ "lần quét" thay "chu kỳ poll"** trong câu `issue_not_on_board` của member: member đã quen chữ "quét" ở Backlog ("Quét lần cuối lúc…", "chờ lần quét sau").
5. Ghi chú cho implementer (bước Docs): `apps/app/web/CLAUDE.md` mục "Trang chỉ admin trong tool được cấp (061)" đang ghi "mở bằng URL, Tải nội dung … vẫn chỉ admin": sửa cùng 117 (kế hoạch implement bước 6 chưa liệt kê file này).

Không tự kiểm được: render thật (sáng/tối, màn hẹp) của dòng Backlog member khi bỏ `rowReadonly`; dáng không đổi so với dòng admin nên implementer chụp ảnh tự kiểm là đủ.

## Ngoài phạm vi
- Thêm board, dán URL **board** để tự cấp quyền (118, 119); `backlog-add-project`, `project-switch-add`, `/onboarding`, `/projects/new` vẫn chỉ admin.
- Nút "Tải nội dung" trên trang/panel issue chỉ có mốc (`issue-not-loaded`), cho mọi vai trò (023 phản biện 8 giữ).
- Ghi người gọi vào dòng log `[open-issue]` / `[load-issue]`; đếm hay chặn số lần gọi `gh` theo người (Câu hỏi 10).
- Member kiểm quyền GHES của chính mình khi mở issue (epic "Để sau": token GHES của member).
- Theo dõi lại, Hàng đợi, Tình trạng (061, epic mục 4).

## Câu hỏi mở
(Mỗi câu một mặc định + lý do. Không câu nào đổi quyết định sản phẩm đã chốt ở epic: mặc định giữ QĐ 2, mục 7 "chỉ trong board được xem". **Câu 7 cần user** (re-lock ngoài mục 9). **Câu 3** quyết định có re-lock thêm hai dòng trong AC-13 của 031 hay không.)
- [x] 1. **Ngoài phạm vi của `open-by-url` trả gì, và có gộp ca GitHub `null` không:** **mặc định với phạm vi `only` gộp ba ca (ngoài phạm vi, không trên board nào, GitHub `null`) thành `409 { error: "issue_not_on_board" }` thân giống hệt; admin không đổi.** Lý do: trả 404 cho ngoài phạm vi để lộ "issue nằm trên board khác" (trái 031); giữ `issue_not_found` riêng cho member để lộ issue/repo nào tồn tại trên GHES qua `gh` của admin, kể cả repo member không có quyền (epic M4 chủ ý kiểm quyền GHES của member); câu "không nằm trên board bạn được xem" đúng cho cả ba ca. Phương án khác: (a) giữ `issue_not_found` riêng (thông tin rõ hơn khi dán sai số, chấp nhận lộ tồn tại); (b) **tra thẻ issue trước**: phạm vi `only` thì tìm `repo#number` trong issue/thẻ issue (023) của board xem được, không có thì trả 409 **không gọi `gh`**; mạnh hơn (không dò GHES, không tốn `gh`) nhưng thêm port đọc và lệch nhẹ khi thẻ cũ (issue chuyển repo) hoặc chưa có thẻ.
- [x] 2. **Member chưa có board xem được có thấy ô Mở issue bằng URL không:** **mặc định không** (form ẩn cùng danh sách khi `translator-no-board`). Lý do: không issue nào mở được; tránh một ô luôn báo lỗi; 031 AC-16 không đổi.
- [x] 3. **Dòng chỉ có mốc trong Backlog của member:** **mặc định giống admin (chữ không link + nút Tải nội dung)**, kéo theo re-lock 031 dòng 223–224 (trong AC-13 thuộc mục 9 nhưng ngoài "chỗ đụng" epic ghi). Lý do: panel `issue-not-loaded` không có thao tác nào, có nút thì link vô ích; một kiểu dòng cho mọi vai trò, bớt nhánh `isAdmin` (`rowTitle`, `rowReadonly`). Phương án khác: giữ link + thêm nút (chỉ re-lock dòng 219; dòng member khác admin).
- [x] 4. **Copy lỗi biến thể member:** **mặc định có** cho `github_failed` (không lệnh `gh`/`pnpm`, "báo admin") và `issue_not_on_board` ("board bạn được xem", gợi ý nhờ admin cấp quyền), `issue_unavailable` của load (không "bạn không có quyền đọc"); admin giữ nguyên từng chữ. Lý do: member không chạy được lệnh trên máy server; copy admin đã khoá ở 011/023.
- [x] 5. **Helper đăng ký route `scoped` (đóng "Để mở" ADR-0053):** **mặc định hàm cục bộ `scopedRoute` trong `translator-api.ts`** (handler nhận `scope`), không thêm API vào `createApiRouter`. Lý do: ba route cùng một tool; router nền tảng không biết `ProjectScope` của tool nào (phạm vi do `server/` truyền qua `projectScopeOf`), helper nền tảng phải nhận thêm bộ giải phạm vi theo tool; helper cục bộ đủ làm tham số phạm vi hiện rõ ở chữ ký handler. Xem lại khi tool thứ hai có route `scoped`.
- [x] 6. **Job của nội dung mới do member tải:** **mặc định job của app (người yêu cầu null, luật key `app`), như poll.** Lý do: lần tải theo yêu cầu là một lần `refresh` sớm (ADR-0018), event đi qua cùng handler với poll; gắn member là người yêu cầu cần đường riêng từ Tracking sang Translation (event mang người gọi), và nội dung đó poll cũng sẽ dịch bằng key app.
- [x] 7. **(User duyệt "Cho sửa dòng 103" 2026-12-16 11:38Z — CẦN USER — re-lock ngoài mục 9 của epic)** `e2e/specs/103-per-user-read-state.spec.ts` dòng 218 khẳng định member không có `open-issue-url`: **mặc định đề xuất re-lock** (bỏ dòng hoặc đổi thành `toBeVisible`). Lý do: không có cách hiện ô mở URL cho member mà giữ dòng này; ý test 103 (chuông, đọc/chưa đọc của member) không đổi. Không duyệt thì 117 không làm được phần "Mở issue bằng URL" cho member (chỉ còn Tải nội dung).
- [x] 8. **Log mã `OUT_OF_SCOPE`:** **mặc định thêm** cho `[open-issue]` và `[load-issue]`, log giữ mã thật của use case (cả khi HTTP đã gộp). Lý do: admin đọc log phân biệt được ca member dán link board khác với link sai; không lộ gì (log ở máy server, chỉ mã). Phương án khác: không thêm mã (log `NOT_ON_BOARD` / `NOT_FOUND`), không đổi bảng log vận hành.
- [x] 9. **Bước design:** **mặc định designer chỉ chốt copy (D-6) và trạng thái, không cần canvas.** Lý do: không màn mới, chỉ hiện phần tử có sẵn cho member và biến thể câu lỗi (như 031 Câu hỏi 9).
- [x] 10. **Trần số lần gọi `gh` của member:** **mặc định không đặt trần.** Lý do: member là đồng nghiệp trên LAN (032), lời gọi chồng cùng issue đã gộp; `load` ngoài phạm vi không gọi `gh`; theo dõi khi dùng thật (như epic mục 10 với chu kỳ poll).

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, kiểm chứng bằng test nêu kèm.)
1. **Application Tracking.** `LoadIssueOnDemand.open(url, scope)`, `load(issueId, scope)`, `apply(snapshot, scope)` theo D-2 (dùng `isIssueInScope` + `listBoardsOf` như `issue-interest.ts`); kết quả `out_of_scope`. Kiểm: AC-10.
2. **Log.** `formatOpenIssueLine`, `formatLoadIssueLine` thêm `OUT_OF_SCOPE`. Kiểm: AC-12.
3. **Composition root.** `openIssueByUrl(url, scope)`, `loadIssue(issueId, scope)` ở nhánh fake (`composition-root.ts:1304–1305`) và thật (dòng 1488–1511, giữ log + nudge). Kiểm: typecheck, AC-10.
4. **HTTP.** Helper `scopedRoute`; `translate-now`, `open-by-url`, `load` đăng ký qua helper (`scoped`); hàm thuần ánh xạ kết quả theo phạm vi (D-3); cập nhật bảng route ở `api-route.test.ts` (116 AC-15 "chỉ translate-now là scoped" → ba route). Kiểm: AC-11, AC-5 (integration).
5. **Web.** `InboxPage`: form cho member có board (`showOpenIssueForm`); `BacklogRow`/`backlog-labels`: bỏ khác biệt vai trò ở dòng chỉ có mốc, nút cho member; `openIssueErrorCopy`/`loadErrorCopy` nhận vai trò, biến thể member (D-6, copy chốt ở bước design). Kiểm: AC-13, e2e 117 + re-lock 031, 103.
6. **Docs.** ADR-0053 "Bổ sung 117" → ghi nhận khi triển khai; `tracking.md`, `identity-access.md`, UL bỏ chữ "draft"; hướng dẫn tool translator (dòng 17, 21, 83: member mở bằng URL / Tải nội dung); `docs/operations/README.md` (mã `OUT_OF_SCOPE` của `[open-issue]`, thêm dòng `[load-issue]` nếu bảng chưa có); `apps/app/src/CLAUDE.md` dòng 99 (route `scoped` hiện có, helper).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 13 AC (8 e2e mới, 1 khoá bằng e2e đã có, 4 unit/integration), Cần UI có (ít; đề xuất không canvas, Câu 9); không ADR mới, thêm "Bổ sung 117" (draft) vào ADR-0053 (đóng "Để mở" bằng helper cục bộ `scopedRoute`); draft UL, `tracking.md`, `identity-access.md`. Cỡ S. Re-lock: 031 dòng 118, 219 (trong mục 9); 031 dòng 223–224 (trong AC-13 nhưng ngoài "chỗ đụng", theo Câu 3); **103 dòng 218 ngoài mục 9 → cần user (Câu 7)**. Rủi ro mới: lộ tồn tại issue/repo trên GHES qua `gh` của admin → mặc định gộp lỗi cho member (Câu 1) |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ) câu 1–6, 8–10 theo mặc định analyst (member: gộp ba ca thành `409 issue_not_on_board`; ẩn ô URL khi chưa có board; dòng chỉ có mốc giống admin, re-lock 031:223–224 coi là trong mục 9 vì thuộc 031 AC-13 epic đã nêu; biến thể copy member; helper cục bộ `scopedRoute`; nội dung member tải là job của app; log `OUT_OF_SCOPE`; design chỉ chốt copy; không trần `gh`). Câu 7 (re-lock 103:218 ngoài mục 9): **chờ user**. Spec approved. |
| 2 Design | 2026-12-16 | designer: không canvas (Câu 9). Chốt copy biến thể member (`issue_not_on_board`, `github_failed` + 8 câu theo `reason`, `wrong_host`, `unknown` của mở bằng URL; `github_failed`, `issue_unavailable`, `unknown` của Tải nội dung; câu gợi ý dưới ô URL), trạng thái form theo vai trò và state danh sách, dòng Backlog member giống admin. Copy admin giữ nguyên từng chữ. Không testid mới, không token mới. 5 điểm chờ GATE 2 (mục UI "Cần duyệt ở GATE 2"). |
| GATE 2 | 2026-12-16 | orchestrator tự duyệt (uỷ quyền) 5 điểm designer: member ẩn form khi danh sách chưa tải xong (làm rõ AC-13 `showOpenIssueForm`, không đổi e2e); biến thể member thêm cho `wrong_host`, `unknown`; tiêu đề member có chủ ngữ "App"; "lần quét" thay "chu kỳ poll"; bước Docs thêm `apps/app/web/CLAUDE.md` mục 061. Câu 7: user duyệt re-lock `e2e/specs/103-per-user-read-state.spec.ts:218` (11:38Z). |
| 3 Khoá hành vi | 2026-12-16 | e2e-writer: `e2e/specs/117-member-open-load-issue.spec.ts`, 8 test (AC-1…AC-8, mỗi AC một test; AC-9 khoá bằng e2e có sẵn), copy biến thể member theo mục UI ("báo admin" so khớp không phân biệt hoa thường). Không thêm harness hay route `/__test__/…` (dùng `seedBoard` với `onBoard: false`, `failGitHub`, `holdTranslations`/`startTranslation`, `setAccess`). Re-lock đã duyệt: `031` dòng 118 (bỏ `"open-issue-url"`), 219 (bỏ `"backlog-load"`), 223–224 (dòng chỉ có mốc của member: không link + có `backlog-load`, thay cho mở panel `issue-not-loaded`); `103` dòng 218 (bỏ dòng). Không chạy e2e (môi trường không có trình duyệt Playwright); `tsc --noEmit` qua (chỉ còn lỗi có sẵn ở `024-markdown-line-breaks.spec.ts:49`). Orchestrator `pnpm e2e:lock` (69 file, `d5ac986`). |
| 4–5 Implement + verify | 2026-12-16 | implementer 5 commit (`9cd923b` use case + log, `b1f717a` composition root, `3b879ab` HTTP `scopedRoute`, `21326b4` web, `8a0b884` docs). Bước 1–2 gộp một commit (kết quả mới buộc đổi log và HTTP cùng lúc). typecheck, 6871 unit, lock check xanh; CI `8a0b884` xanh (cả e2e 117, 031, 103). |
| 6 Review + 7 Đóng | 2026-12-16 | reviewer APPROVE, không must-fix/should-fix. Sửa nit 4 (`aa321f6`, câu ngoài phạm vi ở `identity-access.md`). Nit 1–3 để lại (test `scopedRoute` đọc mã nguồn bằng regex; điều kiện ẩn ô URL tính inline trong `InboxPage`; tham số `_scope` không dùng). |
