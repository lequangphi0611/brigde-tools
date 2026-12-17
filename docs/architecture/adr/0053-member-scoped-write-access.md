# ADR-0053: Mức truy cập `scoped`: member ghi dữ liệu dùng chung trong phạm vi board được cấp

- Trạng thái: Accepted (2026-12-16, implement 116; Bổ sung 117, Bổ sung 118 implement 2026-12-16)
- Ngày: 2026-12-16
- Bổ sung: ADR-0031 (mức truy cập thứ tư `scoped`, đảo "`write` chỉ admin" theo từng route có chủ ý)
- Liên quan: story 116 (`docs/features/116-member-translate/spec.md`, D-1); epic `docs/product/epics/member-self-serve.md` (QĐ 2, mục 5, mục 8 "ADR B"); ADR-0031 (quyền theo tool/project, mức `read`/`self`/`write`, `adminOnly`), ADR-0017 (metadata `{ tool, access }`, `GET ⇔ read`); story 031 (chế độ chỉ xem của member); story sau dùng lại: 117 (mở URL / Tải nội dung), 118, 119, 120a, 120b

## Bối cảnh
- ADR-0031 quyết định 4: `write` = đổi dữ liệu dùng chung, **chỉ admin**; luật nằm ở router (`decideRouteAccess`), không ở từng route. 031 dựng "chế độ chỉ xem" của member trên luật này (web ẩn thao tác ghi, server 403).
- Epic member-self-serve QĐ 2 (user chốt): member có translator được Dịch ngay / Dịch lại, mở issue bằng URL, Tải nội dung, sau đó thêm/gỡ board, **chỉ trong board được xem**; vẫn không xem Hàng đợi, không huỷ job (061). Đây là ghi dữ liệu dùng chung (job, nội dung issue), không phải thiết lập riêng (`self`).
- Phạm vi board của người gọi đã tới tool qua `projectScopeOf(c)` (ADR-0031 quyết định 6); router không biết issue nào thuộc board nào (Tracking).

## Các lựa chọn
1. **Mức mới `scoped`** trong `ApiAccess`: member có tool được gọi; handler bắt buộc kiểm phạm vi bằng `projectScopeOf(c)`; ngoài phạm vi = không tồn tại.
2. **Cờ `memberWrite: true` trên route `write`**: cùng hiệu quả nhưng lặp mẫu `adminOnly` theo chiều ngược, dễ đọc nhầm "`write` chỉ admin"; tín hiệu đẩy và bảng route phải xét thêm một cờ.
3. **Hạ các route đó xuống `self`**: sai nghĩa (`self` chỉ chạm dữ liệu của chính người gọi, tín hiệu đẩy chỉ tới kết nối của họ, ADR-0031 quyết định 4, 052).
4. **Kiểm phạm vi trong cổng phân quyền** (router đọc issue/board): cổng nền tảng phải biết Tracking, trái ADR-0028.

## Quyết định
1. **Lựa chọn 1.** `ApiAccess = "read" | "self" | "scoped" | "write"`. `scoped` = ghi dữ liệu dùng chung **trong phạm vi project được cấp** của tool.
2. Ràng buộc đăng ký (`createApiRouter` ném lỗi): `scoped` không bao giờ `GET`; không đi với `adminOnly`, `public`; chỉ cho tool thuộc danh mục cấp được có `scope: "project"` (hôm nay `translator`), không cho `app`, `admin` hay tool `scope: "none"`. Như `write`: bắt buộc JSON (415), nhận `maxBodyBytes`/`bodyOptional`.
3. `decideRouteAccess`: admin (`full`) → `allow`; member có quyền tool → `allow`; còn lại → `forbidden`. Thứ tự `401 → 403 → 415 → handler` giữ.
4. **Handler `scoped` phải kiểm phạm vi** bằng `projectScopeOf(c)` trước khi ghi; issue/board ngoài phạm vi trả đúng như không tồn tại (cùng mã 404 của route, như 031). Router không kiểm được thân handler: giữ bằng quy ước, review và e2e "ngoài phạm vi" cho từng route `scoped` (như `self` ở ADR-0031).
5. Tín hiệu đẩy (052): `scoped` 2xx như `write` (mọi chủ đề của tool; trạm lọc theo người nhận).
6. 116 chuyển đúng một route: `POST /api/issues/:id/translate-now`. Các route ghi khác giữ `write` cho tới story của chúng (117: `open-by-url`, `load`; 118+: thêm/gỡ board, sửa quy tắc đóng). Route vận hành (huỷ, dừng, tạm dừng, dịch lại ở Hàng đợi, Theo dõi lại, kiểm môi trường) giữ `write` (061, epic mục 4).

## Hệ quả
- (+) "Member chỉ xem" (platform GATE 1, 031) được đảo có chủ ý, theo từng route, không đổi luật cho route khác; thêm route ghi cho member là đổi một dòng khai báo + kiểm phạm vi trong handler.
- (+) Bảng route (`api-route.test.ts`) cho biết ngay route nào member ghi được.
- (−) Quên kiểm phạm vi trong handler `scoped` là lỗ quyền (member ghi vào board không được cấp); không có máy kiểm tự động, chỉ review + e2e. Ghi chú bắt buộc trong `apps/app/src/CLAUDE.md` khi implement.
- (−) Thêm một giá trị cho mọi nơi `switch` theo `ApiAccess` (router, cổng, tín hiệu, test bảng route).
- e2e đã khoá khẳng định member bị 403 ở `translate-now` phải re-lock (030 AC-19, 032 AC-13; epic mục 9).

## Để mở
- ~~Có nên đưa kiểm phạm vi vào một helper đăng ký route (`api.scopedRoute(…, (c, scope) => …)`) để không quên: chốt khi 117 thêm route `scoped` thứ hai.~~ Đã chốt ở 117: helper cục bộ `scopedRoute` trong `registerTranslatorApi` (mục "Bổ sung 117"). Xem lại khi tool thứ hai có route `scoped`.

## Ghi nhận khi triển khai (116)
- Router: `createApiRouter(app, { …, scopedTools })` nhận danh sách tool được khai `scoped`; `server/app.ts` truyền `SCOPED_TOOLS` (`server/tool-catalog.ts`, tính từ `GRANTABLE_TOOLS` có `scope: "project"`, hôm nay `["translator"]`; test bảng route giữ đẳng thức này). Route `scoped` bị từ chối lúc dựng khi đi với `GET` (luật `GET ⇔ read` có sẵn), `public`, `adminOnly` (`adminOnly` chỉ đi với `read`), hoặc tool ngoài `SCOPED_TOOLS` (`app`, `admin`, tool `scope: "none"` như `worklog-assistant`). Kiểm JSON/415 và trần thân áp cho mọi mức khác `read`.
- `decideRouteAccess`: member có tool → `allow` cho `scoped`; route tool `app` với `scoped` → `forbidden` (phòng thủ, router đã chặn lúc dựng). Tín hiệu đẩy: `scoped` 2xx như `write` (`route-signals.ts`).
- Kiểm phạm vi của route đầu tiên (`POST /api/issues/:id/translate-now`): handler truyền `projectScopeOf(c)` vào use case `TranslateNow.run(issueId, { scope, requester })`; use case hỏi port đọc mới `IssueContentReader.isInScope(issueId, scope)`. Adapter `TrackingIssueContentReader.isInScope` **viết lại** luật `isIssueInScope` của Tracking (031: `all` luôn đúng; `only` cần một board đang chứa issue, của project đang theo dõi, trong phạm vi) trên port đọc của Tracking (`getIssue`, `listBoardsOf`), không import `tracking/domain` (luật L9 của `architecture.test.ts`: context chỉ chạm `tracking/application/*.port.ts`). Hai bản luật được giữ khớp bằng test của adapter và e2e "ngoài phạm vi" của 116; đổi luật phạm vi của Tracking phải sửa cả hai.
- Người gọi tới tool qua tham số `requesterOf(c)` của `registerTranslatorApi` (`currentRequester` ở `server/viewer.ts`: admin → luật key `app`, member → `requester`; ADR-0054), translator không import Identity.
- Web: member thấy Dịch ngay trên trang issue/panel (bỏ cổng `useIsAdmin` ở 3 chỗ); trang của member vẫn không gọi route `adminOnly` nào (031 AC-10 giữ). Re-lock: 030 AC-19 (bỏ `translate-now` khỏi mảng 403), 032 AC-13 (`200 { queued: 0 }`).
- "Để mở" (helper đăng ký route `scoped`) giữ nguyên, chốt ở 117.

## Bổ sung 117 (`docs/features/117-member-open-load-issue/spec.md`)
- **Route `scoped` thứ hai và thứ ba:** `POST /api/issues/open-by-url`, `POST /api/issues/:id/load` chuyển `write` → `scoped`. Use case `LoadIssueOnDemand.open(url, scope)` / `load(issueId, scope)` kiểm phạm vi bằng luật của chính Tracking (`isIssueInScope` + `listBoardsOf`, như `MarkIssueInterested`), tính lại trong `UnitOfWork` trước khi ghi; ngoài phạm vi → `out_of_scope`, không ghi, không event. `load` kiểm trước khi gọi GitHub.
- **"Như không tồn tại" theo từng route:** route theo node id (`load`) → `404 issue_not_found`, thân giống id không có. Route theo URL (`open-by-url`) không biết node id trước khi gọi GitHub; "không có trong app" ở route này là `409 issue_not_on_board`, nên ngoài phạm vi → `409 issue_not_on_board` (trả 404 thì lộ "issue nằm trên board khác"). Với phạm vi `only`, GitHub trả `null` cũng gộp vào `409 issue_not_on_board` để member không dò được issue/repo nào tồn tại trên GHES bằng `gh` của admin. Phạm vi `all` (admin) giữ phân biệt `404 issue_not_found` / `409 issue_not_on_board` như 011. Ánh xạ là hàm thuần ở `http/` của translator; log giữ mã thật của use case (thêm `OUT_OF_SCOPE`).
- **`gh` của admin chạy cho member:** `open-by-url` của member gọi `fetchIssueByNumber` bằng token của admin (như poll). Chấp nhận: chỉ ghi khi issue trong phạm vi; không đặt trần số lần gọi (lời gọi chồng đã gộp, ADR-0018).
- **Đóng "Để mở" (helper):** hàm cục bộ `scopedRoute(method, path, (c, scope) => …)` trong `registerTranslatorApi` đăng ký mọi route `scoped` của translator (`translate-now`, `open-by-url`, `load`), handler nhận phạm vi làm tham số; không thêm API vào `createApiRouter` (router nền tảng không biết bộ giải phạm vi theo tool). Xem lại khi tool thứ hai có route `scoped`.
- Re-lock: 031 AC-9 (dòng 118), AC-13 (dòng 219, 223–224); 103 AC-11 (dòng 218, ngoài mục 9 epic, user duyệt).

### Ghi nhận khi triển khai (117)
- Use case: `LoadIssueOnDemand.open(url, scope)` / `load(issueId, scope)` (tham số bắt buộc); `load` kiểm `issue_not_found` rồi phạm vi trước `fetchIssueDetails`; phần ghi dùng chung (`apply`) đọc lại issue và kiểm lại phạm vi trong `UnitOfWork` (board bị bỏ theo dõi hoặc issue rời board trong lúc chờ GitHub → `out_of_scope`, không ghi, không event). Phạm vi `all` không đọc `listBoardsOf`. Lời gọi chồng cùng issue vẫn gộp một lần gọi GitHub; mỗi người gọi áp phạm vi của mình. Log `[open-issue] OUT_OF_SCOPE`, `[load-issue] OUT_OF_SCOPE` (chỉ mã).
- HTTP: `TranslatorApiDeps.openIssueByUrl(url, scope)`, `loadIssue(issueId, scope)`; ánh xạ kết quả theo phạm vi là hàm thuần `openIssueResponse` / `loadIssueResponse` (`tools/translator/http/issue-load-response.ts`, test bảng). Helper `scopedRoute(method, path, (c, scope) => …, extra?)` là chỗ duy nhất trong `translator-api.ts` khai `access: "scoped"` (unit đọc mã nguồn khoá điều này và việc handler `scoped` không gọi `projectScopeOf` trực tiếp); bảng route có đúng ba route `scoped` theo thứ tự đăng ký cũ.
- Web: ô "Mở issue bằng URL" hiện cho member khi danh sách Inbox đã tải và có ít nhất một board (`showOpenIssueForm`); dòng chỉ có mốc ở Backlog của member giống admin (chữ không link + nút "Tải nội dung"); copy lỗi biến thể member chọn bằng `useIsAdmin()` (chưa biết phiên → member), không lệnh vận hành. Copy admin không đổi.

## Bổ sung 118 (`docs/features/118-member-add-board/spec.md`, ADR-0055)
- **Route `scoped` thứ tư và thứ năm:** `POST /api/projects/inspect`, `POST /api/projects` chuyển `write` → `scoped`, đăng ký qua `scopedRoute`. "Phạm vi" ở hai route này gồm phạm vi board (board đang theo dõi trong phạm vi → `already_tracked` như admin) và **danh sách owner cho phép** của Tracking (board mới chỉ thêm được khi owner có trong danh sách). Board đang theo dõi ngoài phạm vi → `409 tracked_not_granted` không `seq`/`source`; owner không được phép → `409 owner_not_allowed`; cả hai trước mọi lời gọi GitHub. Phạm vi `all` (admin) bỏ qua kiểm owner, hành vi 013b không đổi.
- Người thêm lấy từ `requesterOf(c).userId` (tham số có sẵn). Quyết định về danh sách owner, "Thêm bởi", event `ProjectAdded` và cấp board cho người thêm nằm ở ADR-0055.
- Route mới: `GET /api/projects/member-owners` (`read`, không `adminOnly`), `PUT /api/projects/member-owners` (`write`).
- Re-lock: không cho phần quyền (danh sách owner rỗng sau reset; 031 AC-11, AC-13, AC-15, AC-16 giữ xanh); riêng 068 AC-1 re-lock vì mục nav mới `nav-admin-projects` của trang `/admin/projects`.

### Ghi nhận khi triển khai (118)
- Bảng route translator có đúng năm route `scoped` (thứ tự đăng ký cũ), cả năm đăng ký qua `scopedRoute`: `POST /api/issues/:id/translate-now`, `POST /api/issues/open-by-url`, `POST /api/issues/:id/load`, `POST /api/projects/inspect`, `POST /api/projects`. Handler của hai route project truyền `scope` vào `inspectProject(url, scope)` / `addProject(input, { userId: requesterOf(c).userId, scope })`; ánh xạ `owner_not_allowed`, `tracked_not_granted` → `409 { error }` (thân chỉ có mã).
- Web: member thấy "Thêm project" (Backlog, `/projects`, màn chưa có board) khi danh sách owner cho phép không rỗng; copy lỗi biến thể member như 117 (không lệnh vận hành). `/onboarding` vẫn chỉ admin.

## Bổ sung 120a (ADR-0056)
- Route `scoped` thêm `DELETE /api/projects/:seq` (`bodyOptional`, đăng ký qua `scopedRoute`): ngoài phạm vi → `404 project_not_found` như không tồn tại; từ chối theo quyết định gỡ → `409` với mã lý do. Xem trước `GET /api/projects/:seq/removal` là `read`, handler đưa phạm vi vào use case.

## Bổ sung 119 (`docs/features/119-member-self-grant-board/spec.md`, ADR-0057)
- Route `scoped` thứ chín: `POST /api/projects/self-grant` (thân strict `{ url }`, đăng ký qua `scopedRoute`; tín hiệu đẩy 2xx: mọi chủ đề translator kèm `admin.members`): member tự cấp quyền xem board **đang theo dõi** ngoài phạm vi, owner trong danh sách cho phép, không hạn chế. "Phạm vi" dùng như 118: trong phạm vi → `409 already_tracked { seq, source }`; owner không được phép → `409 owner_not_allowed`; không theo dõi → `409 not_tracked`; hạn chế → `409 tracked_not_granted`; thành công `200 { seq }`. Người tự cấp lấy từ `requesterOf(c).userId`. Không gọi GitHub.
- `POST /api/projects/inspect`, `POST /api/projects` thêm `409 { error: "self_grantable", title }` (board đang theo dõi ngoài phạm vi, không hạn chế); `tracked_not_granted` giữ cho board hạn chế.
- Route `write` mới (chỉ admin): `PUT /api/projects/:seq/restricted` (cờ board hạn chế).
- Re-lock: một chỗ, `e2e/specs/118-member-add-board.spec.ts:372–384` (user duyệt 2026-12-16, câu 1 = Mở sẵn: board `config` và board có sẵn không hạn chế nên AC-3 của 118 chèn bước admin bật hạn chế board `config` trước khi kiểm `tracked_not_granted`); board member thêm vẫn hạn chế sẵn.

## Bổ sung 120b (ADR-0056 Bổ sung 120b, `docs/features/120b-edit-close-rule/spec.md`)
- Route `scoped` thêm `POST /api/projects/:seq/close-rule/inspect` (thân rỗng hoặc `{}`, luôn kèm `Content-Type: application/json`: `POST` không đi với `bodyOptional`, ADR-0044) và `PUT /api/projects/:seq/close-rule` (thân strict `{ statusField: string | null, closedStatuses: string[] }`), cả hai đăng ký qua `scopedRoute`. Ngoài phạm vi → `404 project_not_found` như không tồn tại; từ chối theo quyết định sửa quy tắc (cùng quyết định gỡ của 120a) → `409 config_project | not_adder | shared_with_others`; `inspect` là `POST` vì chạy `gh` theo yêu cầu và `scoped` không nhận `GET`.
