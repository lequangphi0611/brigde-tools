# 090 — Worklog của tôi theo ngày, tổng giờ ngày

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: ngày theo giờ VN, đọc worklog của chính mình, tổng giờ ngày; không migration) + port ACL `JiraGateway` (thêm `listWorklogs`) ở `tools/worklog-assistant/shared/ports/` + shell web (một mục nav mới của tool). Không đổi Identity & Access, kernel bí mật, translator, `packages/*`
- Cần UI: **có**: trang mới "Worklog theo ngày" `/worklog-assistant/day` (mọi người dùng được cấp tool, kể cả admin) + một mục sidebar. Mục UI để trống chờ designer (yêu cầu ở D-11)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 090 (M1, cỡ M, phụ thuộc 089; "theo cách M0 đo được là chạy nổi (GZ3)", "ngày theo giờ VN (cách xử lý ranh giới theo kết quả GZ4)", "Có cache hay không do analyst chốt theo số đo, và Jira luôn là nguồn sự thật"), Nhật ký 2026-12-11 (bỏ 085: tool tự làm phép thử ở 089/090; GZ3/GZ4/GZ11 chưa đo → "Cần kiểm chứng"; user sẽ đối chiếu tổng ngày với Jira vài ngày sau deploy), "Câu hỏi mở theo story" (090: cache, làm mới khi nào), "Xong khi" của M1 (5 ngày khớp Jira, gồm ngày có log tay và ngày sát nửa đêm), "ADR cần viết" mục 3 (đọc worklog và ranh giới ngày). `vision.md` mục 6.2 GZ3, GZ4, "Giờ VN cố định (UTC+7, không DST)", R3. Spec 088 + ADR-0044 (cổng Jira, `HttpJiraGateway`, harness `/__test__/worklog-assistant/jira`). Spec 089 + ADR-0044 "Bổ sung 089" (`JiraCredentials.forUser` là lối duy nhất lấy PAT, PAT gắn địa chỉ lúc lưu, 401 → cần nhập lại, liên kết theo `key`, harness `/jira/myself`).

## User story
Là một người dùng được cấp Worklog Assistant đã kết nối Jira bằng PAT (member hoặc admin), tôi muốn mở một trang thấy ngay tổng giờ đã log của **hôm nay** (và chọn được ngày khác) cùng danh sách worklog của chính tôi trên Jira (gồm cả worklog tôi log tay trên Jira), mỗi dòng có ticket, giờ bắt đầu, thời lượng và link sang Jira, với ngày tính theo giờ Việt Nam, để biết ngày nào mình log chưa đủ mà không phải mở từng ticket trên Jira.

## Hiện trạng (dữ kiện, đọc repo 2026-12-11, nhánh `claude/code-run-oxqlbq`)
- **089 đã có:** `JiraCredentials.forUser(userId)` → `{ ok: true, userId, baseUrl, token, link: { jiraKey, jiraName }, patRef }` hoặc `{ ok: false, reason: "jira_url_not_set" | "not_connected" | "needs_reentry" }`; `reportUnauthorized(credential)` đánh dấu `jira_rejected` (chỉ khi `patRef` còn khớp) và ghi `[jira] PAT_NEEDS_REENTRY`. Luật L17: `.whoAmI(` trong application chỉ ở `jira-connection.ts` và `check-jira-connection.ts`; chỉ `jira-credentials.ts` gọi `cipher.open`.
- **Port `JiraGateway`** (`shared/ports/jira-gateway.port.ts`): `checkServer`, `whoAmI`; kiểu `JiraBaseUrl`, `JiraPat`, `JiraCallOptions { timeoutMs, signal? }`, `JIRA_UNREACHABLE_REASONS`. **`HttpJiraGateway`**: khung `get()` dùng chung (một `GET`, `redirect: "manual"`, `credentials: "omit"`, `AbortSignal.timeout(opts.timeoutMs)`), `readLimited(res, max)` đã nhận giới hạn theo tham số nhưng hằng duy nhất là `JIRA_MAX_BODY_BYTES = 64 KiB`. Thân search/worklog thật có thể vượt xa 64 KiB (D-4).
- **Fake** `FakeJiraGateway`: kịch bản `checkServer`, bảng token → `myself`, `stats() = { calls, myselfCalls }`. Harness `POST /__test__/worklog-assistant/jira`, `POST …/jira/myself`, `GET …/jira`; fixture `setJiraServer`, `jiraCalls`, `setJiraMyself`, `jiraMyselfCalls`.
- **Đồng hồ harness:** `ControllableClock`, `POST /__test__/clock`; sau `/reset` là `2026-12-01T03:00:00Z` (= 10:00 thứ Ba 01/12/2026 giờ VN). Tiến trình app ở e2e chạy với múi giờ của máy (không đặt `TZ`), nên code không được dựa vào múi giờ của tiến trình.
- **Web:** tool có hai mục nav `nav-worklog-home` ("Kết nối Jira", `/worklog-assistant`) và `nav-worklog-jira-settings` (admin). **e2e đã khoá `088` AC-1** so danh sách testid nav của tool bằng `toEqual(["nav-worklog-home", "nav-worklog-jira-settings"])` → thêm mục nav là đổi hành vi đã khoá (Câu hỏi 1). Không spec khoá nào khác chạm `nav-worklog-*`.
- Không có khái niệm ngày/giờ VN dùng chung ở backend (CLI có `format-local-time.ts` theo giờ máy, không dùng được cho server).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 090. 091 (lịch, ngày thiếu < 7h, ngày nghỉ) và 092 (nhắc) dùng lại đường đọc này; 090 không tính "thiếu" (Câu hỏi 12).
2. **GZ3 chưa đo, nên đường đọc phải đúng mà không dựa vào hành vi chưa đo.** Cách chuẩn trên Jira Server/DC REST v2: JQL `worklogAuthor = currentUser() AND worklogDate >= … AND worklogDate <= …` (`GET /rest/api/2/search`) ra danh sách ticket ứng viên, rồi đọc worklog từng ticket (`GET /rest/api/2/issue/{key}/worklog`) và **lọc bằng code** theo tác giả + thời điểm `started`. Hai điều kiện JQL có thể khớp hai worklog khác nhau của cùng một ticket (hiểu biết chung, **cần kiểm chứng**), nên JQL chỉ dùng để thu hẹp ứng viên (tập lớn hơn cần thiết vẫn đúng), không dùng để tính giờ (D-3).
3. **GZ4 chưa đo: `worklogDate` trong JQL có thể theo múi giờ hồ sơ Jira của người dùng (có thể là giờ Nhật), không theo giờ VN.** Biện pháp không phụ thuộc số đo: nới cửa sổ JQL thêm **một ngày mỗi phía** (mọi lệch múi giờ ≤ 24h đều được phủ), rồi xác định ngày của worklog bằng **thời điểm `started` có offset** đổi sang giờ VN (D-2). Kết quả đúng với mọi múi giờ hồ sơ Jira, đổi lại vài ticket ứng viên thừa.
4. **Ticket "chỉ để log work" (kiểu B) có thể chứa hàng nghìn worklog của cả team.** `issue/{key}/worklog` trả mọi worklog của ticket, mỗi worklog ~1–2 KB JSON (author, updateAuthor có avatarUrls) → vài MB. Giới hạn thân 64 KiB của 088/089 chắc chắn quá nhỏ: 090 thêm giới hạn riêng cho hai endpoint mới (search 1 MiB với `fields=summary`; worklog 8 MiB mỗi trang) và giữ 64 KiB cho `serverInfo`/`myself` (D-4, Câu hỏi 6). Jira Server có phân trang worklog theo `startAt`/`maxResults` hay trả hết một lần: **cần kiểm chứng**; adapter đúng với cả hai cách (D-4).
5. **Không bao giờ hiện tổng thiếu như thể đủ.** Tổng giờ sai là mất lý do tồn tại của tool (R3). Mọi lỗi giữa chừng (một request lỗi, vượt giới hạn, phân trang không như mong đợi) làm **cả lần đọc** thất bại với mã rõ; không có kết quả một phần (Câu hỏi 7).
6. **Cache:** không có số đo GZ3 để biện minh cache, và cache làm lệch khi người dùng vừa log tay trên Jira. Mặc định **không cache phía server**; đọc Jira khi mở trang, đổi ngày, bấm Làm mới (Câu hỏi 3). Dòng log `[jira] WORKLOG_READ` ghi số request, số ticket, thời gian (chỉ số) để thay số đo GZ3 sau deploy (D-9).
7. **Link Jira làm lộ địa chỉ Jira cho người dùng thường.** 088/089 chốt member chỉ biết "đã/chưa đặt" địa chỉ; roadmap 090 bắt buộc "link Jira". Không có link nào tới Jira mà không lộ địa chỉ (redirect qua app cũng hiện địa chỉ trên thanh URL). Đề xuất: response đọc worklog (chỉ của chính người đã kết nối) chứa URL `…/browse/<KEY>`; các API khác giữ nguyên (Câu hỏi 5; sửa ADR-0044 "Bổ sung 089" mục 7).
8. **Thêm mục nav phải sửa một e2e đã khoá (088 AC-1).** Trang tool hiện tên "Kết nối Jira"; trang dùng hằng ngày nên có mục riêng (092 sẽ gắn badge vào mục sidebar). Mặc định: thêm mục, re-lock đúng một khẳng định của 088 (Câu hỏi 1); phương án không re-lock: chỉ link từ trang Kết nối Jira.
9. **Mục mở từ review 089 (PAT qua địa chỉ `http:`)**: 090 không quyết; lời đọc worklog gửi PAT tới đúng địa chỉ đã gắn như 089, nên quyết định sau áp dụng nguyên cho 090.
10. **Cỡ M, sát trần** (domain ngày + phân tích `started` + port/adapter có phân trang + fake/contract/harness + use case + route + trang web + re-lock 088). Đường cắt định sẵn (Câu hỏi 15). Không cắt: cửa sổ ±1 ngày + lọc bằng code, giới hạn có lỗi rõ, không tổng một phần, 401 → cần nhập lại.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Ngày VN (domain Worklog, hàm thuần)
- **Giờ VN cố định UTC+7, không DST** (vision): hằng `VN_UTC_OFFSET_MINUTES = 420`. Mọi phép tính ngày/giờ VN dùng offset cố định này bằng số học trên epoch (không `Intl`, không múi giờ tiến trình hay trình duyệt, không `TZ`).
- **`VnDate`** (VO, chuỗi `YYYY-MM-DD`, `parseVnDate(raw)`): đúng dạng, là ngày lịch có thật (`2026-02-30` sai), từ `2000-01-01` trở đi. `vnDateOf(instant)` = ngày lịch của `instant + 7h` (đọc bằng getter UTC). `addVnDays(date, n)` qua tháng/năm/nhuận. `vnDayBounds(date)` = `[date 00:00+07:00, date+1 00:00+07:00)` = `[date−1 17:00Z, date 17:00Z)`.
- **"Hôm nay"** = `vnDateOf(Clock.now())` tính ở **server** (không theo đồng hồ hay múi giờ trình duyệt). Ví dụ `2026-12-10T17:30:00Z` → hôm nay là `2026-12-11`.
- **Ngày của một worklog** = `vnDateOf(started)`, trong đó `started` là thời điểm tuyệt đối (Jira trả kèm offset). Worklog thuộc ngày D khi `D 00:00+07:00 ≤ started < D+1 00:00+07:00`. **Cả thời lượng** tính cho ngày bắt đầu (worklog 23:30 kéo 2 giờ vẫn thuộc ngày bắt đầu), giống cách Jira gán worklog vào ngày `started`.
- **Giờ bắt đầu hiển thị** `vnTimeOf(instant)` = `HH:mm` giờ VN, server tính.
- Mốc 04:00 ("trước 04:00 thiếu ngày → hỏi lại") là luật chat của 095 (đã bỏ ở 202), không áp dụng ở 090: sau 00:00 giờ VN, "hôm nay" là ngày mới.

### D-2. Đọc worklog của chính mình
- **Cửa sổ JQL** `jqlWindowOf(from, to)` = `{ from: from − 1 ngày, to: to + 1 ngày }` (ngày lịch thuần, không múi giờ).
- **JQL** (adapter dựng, không nhận chuỗi JQL từ ngoài): `worklogAuthor = currentUser() AND worklogDate >= "<from−1>" AND worklogDate <= "<to+1>"`. `currentUser()` để không phải gửi username; PAT xác định người. Không `ORDER BY`.
- **Lọc bằng code** (`myWorklogsOf(worklogs, link, range)`, domain): giữ worklog có tác giả là người dùng (`author.key === link.jiraKey`; nếu Jira không trả `author.key` thì `author.name === link.jiraName`; thiếu cả hai → không phải của mình) **và** `started` trong `[vnDayBounds(from).start, vnDayBounds(to).end)`. Worklog của người khác trên cùng ticket bị bỏ trước khi ra khỏi application.
- **Gom theo ngày** (`dayTotalsOf`): mỗi `VnDate` trong khoảng → `{ totalSeconds, worklogs }`; ngày không có worklog → `0` và danh sách rỗng. Tổng là tổng `timeSpentSeconds` (số nguyên, không làm tròn ở server). Sắp xếp trong ngày: `started` tăng dần, rồi `issueKey`, rồi `id`.
- **Khoảng**: application nhận 1–31 ngày liên tiếp (cho 091 dùng lại); HTTP 090 chỉ mở một ngày (Câu hỏi 10). Mọi ngày trong khoảng phải ≤ hôm nay.
- **Không gọi `myself` khi đọc** (Câu hỏi 11): định danh đã được xác nhận lúc lưu PAT; 096 kiểm lại trước khi ghi.
- **Cần kiểm chứng trên Jira công ty** (sau deploy, chỉ ghi mã/số vào Workflow log): (a) JQL `worklogAuthor = currentUser()` + `worklogDate` chạy với PAT; (b) `worklogDate` dùng múi giờ nào; (c) `issue/{key}/worklog` có tôn trọng `startAt`/`maxResults` không, và trả bao nhiêu worklog mỗi trang; (d) worklog có `author.key`; (e) độ trễ chỉ mục: worklog vừa log tay có xuất hiện trong JQL ngay không; (f) số request + thời gian một ngày (từ dòng `WORKLOG_READ`); (g) Jira có bật giới hạn tốc độ (429) không.

### D-3. Port `JiraGateway.listWorklogs` (ACL, thêm vào `shared/ports/jira-gateway.port.ts`)
> **Sửa bởi 113** (`docs/features/113-worklog-description/spec.md` D-1, ADR-0044 "Bổ sung 113"): `JiraWorklog` thêm `comment: string | null` (comment worklog dạng chữ thuần đã chuẩn hoá bằng `worklogDescriptionOf`, trần 1000 điểm mã; Cloud: ADF → chữ trong adapter). Vẫn bỏ email, avatar, `updateAuthor`, `self`. Câu "không giữ comment" ở dưới chỉ đúng tới trước 113.
```ts
/** Ngày lịch thuần YYYY-MM-DD dùng trong JQL (không múi giờ). */
type JqlDate = string & { readonly __brand: "JqlDate" };
interface JiraWorklog {
  readonly id: string;                    // chữ số
  readonly issueKey: string;              // qua isJiraIssueKey
  readonly issueSummary: string | null;   // ≤ 255 ký tự, không ký tự điều khiển; sai/vắng → null
  readonly author: { readonly key: string | null; readonly name: string | null };
  readonly startedAt: string;             // ISO UTC (…Z), từ parseJiraDateTime
  readonly timeSpentSeconds: number;      // số nguyên ≥ 0
}
type JiraWorklogRead = (
  | { readonly kind: "ok"; readonly issues: number; readonly worklogs: readonly JiraWorklog[] }
  | { readonly kind: "unauthorized" }                                 // 401 ở bất kỳ request nào
  | { readonly kind: "forbidden" }                                    // 403
  | { readonly kind: "redirect"; readonly status: number }            // 3xx, không đi theo
  | { readonly kind: "http"; readonly status: number }                // 4xx/5xx khác (400 JQL, 404, 429, 5xx)
  | { readonly kind: "not_jira" }                                     // 2xx sai dạng (thiếu trường, started/key sai dạng)
  | { readonly kind: "too_large" }                                    // thân vượt giới hạn của endpoint
  | { readonly kind: "too_many_issues" }                              // search total > 50
  | { readonly kind: "too_many_worklogs" }                            // một ticket cần > 5 trang worklog
  | { readonly kind: "incomplete" }                                   // Jira không phân trang như mong đợi
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason } // gồm hết hạn tổng 30 giây → timeout
) & { readonly requests: number };                                     // số request HTTP đã gửi (cho log)
interface JiraGateway {
  // checkServer, whoAmI: không đổi
  /** Worklog (mọi tác giả) của các ticket khớp JQL ở D-2 trong cửa sổ đã cho. Bearer PAT; tuần tự; không redirect, không retry. */
  listWorklogs(baseUrl: JiraBaseUrl, token: JiraPat, window: { readonly from: JqlDate; readonly to: JqlDate }, opts: JiraCallOptions): Promise<JiraWorklogRead>;
}
```
- `opts.timeoutMs` của `listWorklogs` là **hạn tổng của cả lần đọc** (application truyền 30 giây); mỗi request còn bị giới hạn 10 giây (hằng của adapter). Hết hạn tổng hoặc `signal` huỷ → `unreachable` `timeout`.
- Hằng dùng chung khai trong file port (adapter và fake cùng dùng): `JIRA_WORKLOG_MAX_ISSUES = 50`, `JIRA_WORKLOG_PAGE_SIZE = 1000`, `JIRA_WORKLOG_MAX_PAGES = 5`.
- Domain thêm `parseJiraDateTime(raw)` (Jira trả dạng `2026-12-11T09:00:00.000+0700`): nhận `YYYY-MM-DDTHH:mm:ss` + phần nghìn giây tuỳ chọn (1–3 chữ số) + `Z` | `±HHMM` | `±HH:MM`, giá trị trong khoảng hợp lệ → instant; khác → không hợp lệ (adapter trả `not_jira`). Không dùng `Date.parse` trực tiếp với chuỗi của Jira.
- Domain thêm `isJiraIssueKey(raw)`: `^[A-Z][A-Z0-9_]{0,254}-[1-9][0-9]{0,17}$` (**cần kiểm chứng** nếu Jira công ty đặt mẫu khoá dự án riêng; key sai → `not_jira`, không bao giờ dựng URL từ key chưa kiểm) và `jiraBrowseUrlOf(baseUrl, key)` = `<baseUrl>/browse/<key>`.

### D-4. Adapter `HttpJiraGateway.listWorklogs`
- Cùng rào của ADR-0044: chỉ `GET`, `Authorization: Bearer <PAT>`, `Accept: application/json`, `redirect: "manual"`, `credentials: "omit"`, không cookie, không retry, URL = địa chỉ đã kiểm + đường dẫn cố định, khoá origin.
- **Bước 1 — search (đúng một request):** `GET <base>/rest/api/2/search?jql=<JQL D-2, encodeURIComponent>&fields=summary&startAt=0&maxResults=50`. Thân ≤ **1 MiB** (vượt → `too_large`). Phải là object có `total` (số nguyên ≥ 0) và `issues` (mảng, mỗi phần tử có `key` qua `isJiraIssueKey`; `fields.summary` tuỳ chọn), sai → `not_jira`. `total > 50` → `too_many_issues` (không đọc worklog). `issues.length < total` → `incomplete`. `total = 0` → `ok` rỗng (1 request).
- **Bước 2 — worklog từng ticket, tuần tự** (tối đa 1 request đang chạy): `GET <base>/rest/api/2/issue/<key>/worklog?startAt=<s>&maxResults=1000` với `s = 0` rồi tiếp. Thân mỗi trang ≤ **8 MiB** (vượt → `too_large`). Phải là object có `total` (số nguyên ≥ 0), `worklogs` (mảng); `startAt` nếu có phải bằng `s` (khác → `incomplete`, tức Jira bỏ qua `startAt`). Mỗi worklog: `id` (chuỗi chữ số, hoặc số nguyên → chuỗi), `started` qua `parseJiraDateTime`, `timeSpentSeconds` số nguyên ≥ 0, `author` tuỳ chọn (`key`, `name` chuỗi 1–255 không ký tự điều khiển, sai/vắng → `null`); sai → `not_jira`. Dừng khi đã nhận đủ `total`; trang rỗng trước khi đủ → `incomplete`; cần trang thứ 6 → `too_many_worklogs`. Jira trả hết một lần (bỏ qua `maxResults`) thì một trang là đủ, miễn dưới 8 MiB.
- 401 ở **bất kỳ** request nào → dừng ngay, `unauthorized`; mã lỗi khác → dừng ngay với kết quả tương ứng. Không thử lại, không đọc thân của response không phải 2xx.
- Chỉ giữ các trường ở D-3: không giữ comment, email, avatar, `updateAuthor`, thân hay URL `self`. Kết quả, lỗi ném và chuỗi phát sinh **không chứa token**, URL, host, thân, `message`.
- Giới hạn số request mỗi lần đọc một ngày: 1 + 50 × 5 = 251 (trường hợp xấu nhất, còn bị hạn 30 giây chặn); thường 1 + số ticket ứng viên (vài request).
- Hằng `JIRA_MAX_BODY_BYTES = 64 KiB` giữ cho `checkServer`/`whoAmI`; thêm `JIRA_SEARCH_MAX_BODY_BYTES = 1 MiB`, `JIRA_WORKLOG_MAX_BODY_BYTES = 8 MiB`.

### D-5. Use case `ReadMyWorklogs` (application Worklog, file `read-my-worklogs.ts`)
- `ReadMyWorklogs.day(userId, rawDate | undefined, opts)` và `.range(userId, from, to, opts)` (091 dùng). Thứ tự: (1) tính hôm nay từ `Clock`; (2) kiểm ngày (`rawDate` vắng → hôm nay; sai dạng, trước `2000-01-01`, sau hôm nay, hoặc khoảng > 31 ngày → `invalid_date`, không gọi Jira); (3) `JiraCredentials.forUser(userId)` → `jira_url_not_set` / `not_connected` / `needs_reentry` (không gọi Jira); (4) `listWorklogs(credential.baseUrl, credential.token, jqlWindowOf(…), { timeoutMs: 30_000, signal })`; (5) `unauthorized` → `credentials.reportUnauthorized(credential)` rồi trả lỗi `unauthorized`; lỗi khác → trả lỗi, không đổi trạng thái kết nối; (6) `ok` → `myWorklogsOf` + `dayTotalsOf` với `link` của credential; (7) một dòng `[jira] WORKLOG_READ` (D-9).
- Kết quả thành công mang `readAt` (ISO UTC từ `Clock`), `today`, theo ngày: `totalSeconds`, danh sách `MyWorklog { id, issueKey, issueSummary, startedAt, startTime, timeSpentSeconds, issueUrl }` (`issueUrl` từ `jiraBrowseUrlOf(credential.baseUrl, key)`).
- Không lưu gì (không bảng mới, không migration). Không cache.

### D-6. HTTP (`/api/worklog-assistant/*`, qua `createApiRouter`, `Cache-Control: no-store`)
| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /worklogs` | `read` | query strict: chỉ `date` (tuỳ chọn, một lần) | `200 MyWorklogDayDto` · `400 { error: "invalid_input" }` (query lạ/lặp) · `400 { error: "invalid_date", today }` · `409 { error: "jira_url_not_set" \| "not_connected" \| "needs_reentry" }` · `422 { error: "jira_read_failed", read: JiraReadFailureDto }` |
```ts
type MyWorklogDayDto = {
  date: string;          // YYYY-MM-DD, ngày VN được hỏi
  today: string;         // YYYY-MM-DD, hôm nay theo giờ VN của server
  readAt: string;        // ISO UTC lúc đọc xong
  readTime: string;      // HH:mm giờ VN của readAt
  totalSeconds: number;
  worklogs: Array<{ id: string; issueKey: string; issueSummary: string | null; startedAt: string; startTime: string; timeSpentSeconds: number; issueUrl: string }>;
};
type JiraReadFailureDto =
  | { kind: "unauthorized" } | { kind: "forbidden" } | { kind: "redirect" } | { kind: "http"; status: number } | { kind: "not_jira" }
  | { kind: "too_large" } | { kind: "too_many_issues" } | { kind: "too_many_worklogs" } | { kind: "incomplete" }
  | { kind: "unreachable"; reason: "timeout" | "dns" | "refused" | "tls" | "network" };
```
- Người được đọc luôn là `currentUserId` (không nhận `userId` hay định danh Jira từ request). `signal` của request truyền vào lời gọi Jira.
- Response không chứa token, `jiraKey`, `jiraName`, `displayName` hay tác giả của bất kỳ worklog nào; worklog của người khác không bao giờ ra khỏi server. Địa chỉ Jira chỉ xuất hiện trong `issueUrl` (Câu hỏi 5).
- `jira_read_failed` với `unauthorized`: kết nối đã chuyển sang "cần nhập lại" `jira_rejected` trước khi trả về; lần gọi sau trả `409 needs_reentry` không gọi Jira.

### D-7. Web
- Route mới `/worklog-assistant/day` (`requireTool`, mọi người dùng được cấp tool), search param `date` tuỳ chọn (chuỗi; trình duyệt không tự kiểm lịch, server quyết). Không `date` → server trả hôm nay; URL không bị viết lại.
- Mục nav mới `nav-worklog-day` (Câu hỏi 1). `/` và trang mặc định sau đăng nhập giữ như 088 (`/worklog-assistant`).
- Query key `["worklog-assistant", "worklogs", date ?? "today"]`, không `refetchOnWindowFocus`, không tự đọc lại theo chu kỳ; đọc khi mở trang, khi đổi ngày, khi bấm Làm mới (Câu hỏi 3).
- Hiển thị dùng `startTime`, `readTime`, `date`, `today` do server tính; nhãn ngày (thứ + `DD/MM/YYYY`) và ngày trước/sau tính từ chuỗi `YYYY-MM-DD` bằng số học UTC, không phụ thuộc múi giờ trình duyệt. Thời lượng `formatWorklogDuration(seconds)`: `"<h>h <m>m"` (bỏ phần 0 trừ khi cả hai bằng 0: `0h`, `45m`, `2h`, `1h 30m`; giây lẻ bỏ đi), không quy đổi sang ngày như Jira (Câu hỏi 14).

### D-8. Không cache, Jira là nguồn sự thật
- Không bảng, không bộ nhớ đệm phía server; mỗi lần đọc gọi Jira. Lý do: chưa có số đo GZ3; worklog log tay trên Jira phải thấy ngay khi Làm mới. Xem lại sau khi có số trong dòng `WORKLOG_READ` (nếu một ngày > ~5 giây thường xuyên → story riêng).

### D-9. Log `[jira]` (thêm vào `jira-line.ts`, bảng trong `docs/operations/README.md`)
- `[jira] WORKLOG_READ by=<userId> days=<n> result=<ok|unauthorized|forbidden|redirect|http|not_jira|too_large|too_many_issues|too_many_worklogs|incomplete|unreachable>[ status=<n>][ cause=<timeout|dns|refused|tls|network>] requests=<n> ms=<n>[ issues=<n> worklogs=<n> mine=<n>]` (ba trường cuối chỉ khi `ok`: số ticket ứng viên, số worklog Jira trả về, số worklog của mình trong khoảng).
- Không ghi khi bị chặn trước khi gọi Jira (`invalid_date`, chưa kết nối…). Không bao giờ có token, ngày được hỏi, khoá ticket, summary, tác giả, địa chỉ/host Jira, JQL.

### D-10. Fake + hợp đồng harness e2e
`FakeJiraGateway.listWorklogs` dùng **bảng `myself` của 089 làm "người đang dùng"** của token: token không có phản hồi `myself` dạng `user` → `unauthorized`. Mỗi token có thể có dữ liệu worklog (mặc định rỗng) hoặc một kịch bản lỗi. Ngữ nghĩa giả lập (cùng hằng giới hạn của port, cùng `parseJiraDateTime`/`isJiraIssueKey` của domain):
- ticket ứng viên = ticket có ít nhất một worklog của người đang dùng (so `author.key`, thiếu thì `author.name`) **và** ít nhất một worklog (bất kỳ tác giả) có "ngày Jira" trong cửa sổ, với ngày Jira = ngày lịch của `started` theo `jqlOffsetMinutes` (mặc định 420; e2e đặt 540 để giả hồ sơ Jira giờ Nhật);
- > 50 ứng viên → `too_many_issues`; trả **mọi** worklog (mọi tác giả) của ứng viên; `requests = 1 + số ứng viên`; key/`started` sai dạng → `not_jira`.

| Endpoint | Hợp đồng |
|---|---|
| `POST /__test__/worklog-assistant/jira/worklogs` | Đặt (thay) dữ liệu worklog **của một token**; token khác giữ nguyên. Body strict, một trong: `{ token, issues: [{ key, summary?, worklogs: [{ id?, author: { key?, name? }, started, timeSpentSeconds }] }], jqlOffsetMinutes? }` (`key` 1–255; `summary` ≤ 255; `id` chuỗi chữ số, vắng thì fake tự đánh số tăng dần; `started` chuỗi 1–64 dạng Jira; `timeSpentSeconds` nguyên 0–604800; `jqlOffsetMinutes` nguyên −720…840; tối đa 100 ticket, 3000 worklog mỗi ticket) · `{ token, status: 400–599 }` (401 → `unauthorized`, 403 → `forbidden`, còn lại `http`) · `{ token, redirect: 300–399 }` · `{ token, notJira: true }` · `{ token, unreachable: "timeout" \| "dns" \| "refused" \| "tls" \| "network" }` · `{ token, limit: "too_large" \| "too_many_issues" \| "too_many_worklogs" \| "incomplete" }`. `token` 1–512 ký tự. Đúng → `200 { ok: true }`; sai → `400 { error: "invalid_body" }`, dữ liệu giữ nguyên. Không xoá bộ đếm, không phát tín hiệu đẩy. `Harness.setJiraWorklogs(script)` |
| `GET /__test__/worklog-assistant/jira` | Thêm trường: `200 { calls, myselfCalls, worklogReads }`; `worklogReads` = số lần app gọi `listWorklogs` từ `/reset` (mọi token, mọi kết quả). `calls`, `myselfCalls` giữ nghĩa 088/089. `Harness.jiraWorklogReads()` (thiếu trường → throw) |
| `POST /__test__/worklog-assistant/jira`, `…/jira/myself` | Không đổi |
| `POST /__test__/clock` | Dùng lại: đặt "bây giờ" của server, quyết định "hôm nay" |
| `POST /__test__/reset` | Thêm: dữ liệu worklog của mọi token rỗng, `worklogReads = 0` |

Cửa sổ JQL và token của lần `listWorklogs` cuối chỉ unit đọc (`lastWorklogWindow()`), không qua HTTP. Token trong e2e luôn là chuỗi giả.

### D-11. Yêu cầu cho designer (không phải thiết kế)
- **Chỗ:** trang mới `/worklog-assistant/day`, mục sidebar mới trong nhóm Worklog Assistant (đề xuất nhãn "Worklog theo ngày", đứng **đầu** nhóm vì là trang dùng hằng ngày; icon có sẵn trong `Icons.tsx` nếu hợp). Tiêu đề trang (h1) đề xuất "Worklog của tôi". Giữ 049 (sidebar admin ở 720px) và 088 (nhãn "Kết nối Jira", "Cài đặt Jira").
- **Thanh chọn ngày:** nhãn ngày đang xem (thứ + `DD/MM/YYYY`, kèm "Hôm nay" khi là hôm nay), nút ngày trước, ngày sau (vô hiệu khi đang ở hôm nay), "Hôm nay" (vô hiệu khi đang ở hôm nay), ô chọn ngày (`type="date"`, `max` = hôm nay). Một câu nhỏ: ngày tính theo giờ Việt Nam (UTC+7).
- **Tổng:** con số lớn "Tổng: 6h 30m" cho ngày đang xem; dòng "Cập nhật lúc HH:mm" + nút "Làm mới". Không có ngưỡng 7h, không màu "thiếu/đủ" (091).
- **Danh sách:** mỗi dòng: giờ bắt đầu `HH:mm`, khoá ticket (là link mở tab mới `target="_blank" rel="noopener noreferrer"`) + summary (rút gọn một dòng, `null` thì không hiện), thời lượng. Bảng có `th scope="col"`.
- **Trạng thái trang:** đang tải ("Đang đọc worklog từ Jira…", có thể tới 30 giây) · có worklog · ngày không có worklog ("Chưa có worklog nào trong ngày này trên Jira.", vẫn hiện tổng 0h) · chưa đặt địa chỉ Jira · chưa kết nối · cần nhập lại (ba trạng thái này: Notice + link tới `/worklog-assistant`; không có thanh tổng) · Jira từ chối token khi đọc (401: chuyển ngay sang cần nhập lại) · lỗi Jira theo `kind` (không hiện tổng hay danh sách cũ của ngày đó, nút Thử lại) · ngày không hợp lệ / tương lai (Notice + link "Về hôm nay") · app không phản hồi · 720px · dark.
- **Câu lỗi theo `kind`** (gợi ý; designer chốt): `forbidden` (Jira từ chối quyền; có thể bị khoá/CAPTCHA), `redirect`/`http` 404/`not_jira` (báo admin kiểm địa chỉ Jira), `http` 400 (Jira không chạy được truy vấn worklog; báo admin), `http` 429 (Jira đang giới hạn số yêu cầu; thử lại sau ít phút), `http` khác, `too_large` / `too_many_worklogs` (một ticket có quá nhiều worklog để đọc; báo admin), `too_many_issues` (quá 50 ticket trong 3 ngày quanh ngày này), `incomplete` (Jira trả thiếu dữ liệu; tổng không hiện để tránh sai), `unreachable` theo `reason` (dùng lại câu 089). Mọi câu lỗi nói rõ "chưa có tổng" để người dùng không hiểu nhầm là 0 giờ.
- **`data-testid` đề xuất** (chốt ở design): `nav-worklog-day`, `worklog-day` (`data-state` = loading / ready / empty / unset / not_connected / needs_reentry / error / invalid_date; `data-date`), `worklog-day-label`, `worklog-day-prev`, `worklog-day-next`, `worklog-day-today`, `worklog-day-picker`, `worklog-day-total` (`data-seconds`), `worklog-day-read-at`, `worklog-day-refresh`, `worklog-day-list`, `worklog-day-row` (`data-worklog-id`), `worklog-day-row-start`, `worklog-day-row-issue` (link), `worklog-day-row-summary`, `worklog-day-row-duration` (`data-seconds`), `worklog-day-empty`, `worklog-day-notice` (`data-reason`), `worklog-day-connect-link`, `worklog-day-error` (`data-kind`, `data-status`, `data-reason`), `worklog-day-retry`, `worklog-day-invalid`, `worklog-day-back-today`, `worklog-day-loading`.
- **a11y:** trạng thái luôn có chữ; lỗi `role="alert"`, đang tải `aria-busy`; nút ngày có `aria-label` đầy đủ ("Ngày trước: …").

## Acceptance criteria
Nhân vật và dữ liệu dùng chung (e2e): địa chỉ Jira `https://jira.e2e.test` (admin đặt qua API); member "mai" chỉ được cấp worklog-assistant, đã kết nối bằng token giả `T_MAI` (`myself` → `{ key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" }`); "an" là người Jira khác (`JIRAUSER10102`, `an.jira-zq`). Đồng hồ server `2026-12-11T03:00:00Z` (= 10:00 thứ Sáu 11/12/2026 giờ VN) trừ khi nói khác. "Bí mật" = token, `JIRAUSER101`, `mai.jira-zq`, `an.jira-zq`, "Mai Nguyen (Jira)".

Dữ liệu `DATA_MAI` (T_MAI, `jqlOffsetMinutes` mặc định):
- `ABC-1` "Sửa lỗi đăng nhập": mai `2026-12-11T09:00:00.000+0700` 7200 giây; mai `2026-12-11T13:00:00.000+0700` 5400; an `2026-12-11T09:00:00.000+0700` 10800.
- `OPS-7` "Log work chung" (ticket kiểu B): mai `2026-12-11T15:00:00.000+0700` 10800; an `2026-12-11T08:00:00.000+0700` 28800; mai `2026-12-10T10:00:00.000+0700` 7200; 40 worklog của an rải 01–11/12.

```gherkin
Scenario: AC-1 Mở trang thấy tổng giờ hôm nay và worklog của chính mình
  Given mai đã kết nối, dữ liệu DATA_MAI
  When mai bấm mục sidebar "Worklog theo ngày"
  Then URL là /worklog-assistant/day, mục nav-worklog-day có aria-current="page"
  And trang ở trạng thái ready cho ngày 2026-12-11, nhãn có "11/12/2026" và "Hôm nay"
  And tổng là "6h 30m" (data-seconds=23400)
  And danh sách đúng 3 dòng theo thứ tự: 09:00 ABC-1 "Sửa lỗi đăng nhập" 2h · 13:00 ABC-1 1h 30m · 15:00 OPS-7 "Log work chung" 3h
  And link của dòng ABC-1 là "https://jira.e2e.test/browse/ABC-1", mở tab mới
  And worklog của an và worklog 10/12 của mai không xuất hiện
  And GET /api/worklog-assistant/worklogs trả { date: "2026-12-11", today: "2026-12-11", totalSeconds: 23400, … } và worklogReads = 1

Scenario: AC-2 Ranh giới ngày theo giờ VN, không theo múi giờ trình duyệt hay hồ sơ Jira
  Given trình duyệt ở múi giờ America/Los_Angeles
  And dữ liệu T_MAI với jqlOffsetMinutes = 540 (giả hồ sơ Jira giờ Nhật: "ngày Jira" của worklog lệch ngày VN gần nửa đêm), các worklog của mai:
    | ticket | started                         | giây | ngày VN    | ngày Jira (UTC+9) |
    | BND-1  | 2026-12-11T00:15:00.000+0700    | 1800 | 2026-12-11 | 2026-12-11 |
    | BND-1  | 2026-12-10T17:30:00.000+0000    | 3600 | 2026-12-11 | 2026-12-11 |
    | BND-1  | 2026-12-12T00:00:00.000+0700    | 600  | 2026-12-12 | 2026-12-12 |
    | BND-2  | 2026-12-12T01:30:00.000+0900    | 2700 | 2026-12-11 | 2026-12-12 |
    | BND-3  | 2026-12-10T23:30:00.000+0700    | 3600 | 2026-12-10 | 2026-12-11 |
  When mai mở /worklog-assistant/day?date=2026-12-11
  Then tổng là "2h 15m" với ba dòng 00:15 BND-1, 00:30 BND-1, 23:30 BND-2 (BND-2 chỉ có "ngày Jira" 12/12, vẫn được đọc nhờ cửa sổ ±1 ngày)
  When mai mở ngày 2026-12-10
  Then tổng là "1h" với một dòng 23:30 BND-3
  And worklog 2026-12-12 00:00+0700 không thuộc ngày nào trong hai ngày trên

Scenario: AC-3 "Hôm nay" là ngày VN của đồng hồ server
  Given trình duyệt ở múi giờ America/Los_Angeles và đồng hồ server 2026-12-10T17:30:00Z (00:30 ngày 11/12 giờ VN)
  When mai mở /worklog-assistant/day không có date
  Then trang hiện ngày 11/12/2026 là "Hôm nay"; nút ngày sau và "Hôm nay" bị vô hiệu
  And GET /api/worklog-assistant/worklogs (không date) trả today = date = "2026-12-11"
  When đồng hồ server đặt 2026-12-11T17:00:00Z (00:00 ngày 12/12 giờ VN) và mai bấm Làm mới
  Then trang (vẫn không có date trên URL) hiện 12/12/2026 là "Hôm nay"

Scenario: AC-4 Chọn ngày
  Given dữ liệu DATA_MAI
  When mai bấm ngày trước
  Then URL có ?date=2026-12-10, tổng "2h", một dòng 10:00 OPS-7; worklogReads tăng đúng 1
  When mai chọn 2026-12-01 bằng ô chọn ngày
  Then URL có ?date=2026-12-01, trạng thái empty, tổng "0h"
  When mai bấm ngày sau rồi "Hôm nay"
  Then lần lượt là ngày 02/12/2026 rồi 11/12/2026; mỗi lần đổi ngày gọi Jira đúng một lần
  And mở thẳng /worklog-assistant/day?date=2026-12-10 cho cùng kết quả ngày 10/12

Scenario: AC-5 Ngày không có worklog
  Given T_MAI không có dữ liệu worklog
  When mai mở trang
  Then trạng thái empty, câu "Chưa có worklog nào trong ngày này trên Jira.", tổng "0h", không có dòng nào

Scenario: AC-6 Làm mới đọc lại Jira, không cache
  Given mai đang xem hôm nay với DATA_MAI (tổng 6h 30m)
  When harness đặt lại dữ liệu T_MAI = DATA_MAI thêm một worklog của mai trên ABC-1 2026-12-11T16:00:00.000+0700 1800 giây (giả log tay trên Jira), đồng hồ server đặt 2026-12-11T04:15:00Z, và mai bấm Làm mới
  Then tổng là "7h", có dòng 16:00 ABC-1 30m, dòng cập nhật là "Cập nhật lúc 11:15"
  When mai sang trang Kết nối Jira rồi quay lại trang Worklog theo ngày
  Then worklogReads tăng thêm 1 (đọc lại khi mở trang)
  And đổi focus cửa sổ không gọi Jira

Scenario: AC-7 Ngày không hợp lệ hoặc trong tương lai
  When mai mở /worklog-assistant/day?date=2026-12-12, rồi ?date=2026-02-30, rồi ?date=hom-nay, rồi ?date=1999-12-31
  Then mỗi lần trang ở trạng thái invalid_date với link "Về hôm nay" dẫn tới /worklog-assistant/day (không date)
  And GET /api/worklog-assistant/worklogs?date=2026-12-12 trả 400 { error: "invalid_date", today: "2026-12-11" }
  And worklogReads = 0

Scenario: AC-8 Chưa đặt địa chỉ, chưa kết nối, cần nhập lại: không gọi Jira
  Given lần lượt: địa chỉ Jira chưa đặt; mai chưa lưu token; mai cần nhập lại (khoá chủ mất qua harness)
  When mai mở /worklog-assistant/day
  Then trạng thái lần lượt unset / not_connected / needs_reentry, mỗi trạng thái có Notice và link tới /worklog-assistant, không có tổng
  And API trả 409 với jira_url_not_set / not_connected / needs_reentry; worklogReads = 0 và myselfCalls không tăng

Scenario: AC-9 Jira từ chối token khi đọc (401)
  Given mai đã kết nối; dữ liệu worklog T_MAI là { status: 401 }
  When mai mở trang Worklog theo ngày
  Then trang chuyển sang needs_reentry với link tới /worklog-assistant; API lần này trả 422 { error: "jira_read_failed", read: { kind: "unauthorized" } }
  And trang Kết nối Jira của mai ở trạng thái cần nhập lại, lý do jira_rejected
  When mai tải lại trang Worklog theo ngày
  Then API trả 409 needs_reentry và worklogReads vẫn = 1

Scenario: AC-10 Lỗi Jira khác: không hiện tổng, không đổi kết nối
  Given mai đã kết nối
  When dữ liệu worklog T_MAI lần lượt là status 403, status 400, status 429, status 503, redirect 302, notJira, unreachable "timeout", unreachable "dns", limit "too_large", "too_many_issues", "too_many_worklogs", "incomplete", và mỗi lần mai mở hoặc Làm mới trang
  Then mỗi lần trang ở trạng thái error với data-kind (và data-status / data-reason) đúng, câu riêng theo kind, có nút Thử lại, không có tổng hay dòng worklog nào
  And API trả 422 { error: "jira_read_failed", read: { kind, … } } không chứa bí mật
  And trang Kết nối Jira của mai vẫn "đã kết nối"
  When dữ liệu trở lại DATA_MAI và mai bấm Thử lại
  Then tổng "6h 30m"

Scenario: AC-11 Chỉ dữ liệu của chính người dùng, không lộ bí mật
  Given mai và an cùng đã kết nối (T_MAI, T_AN), dữ liệu T_AN có worklog riêng của an ngày 11/12 tổng 8h
  When mai mở trang hôm nay
  Then mai thấy 6h 30m; khi an mở thì an thấy 8h và không thấy worklog nào của mai
  And GET /api/worklog-assistant/worklogs?date=2026-12-11&userId=<id của an> trả 400 { error: "invalid_input" }; ?date=a&date=b cũng vậy
  And mọi response JSON của /api/worklog-assistant/worklogs và HTML trang đã mở không chứa bí mật (kể cả của an) và không có trường tác giả

Scenario: AC-12 Quyền và admin
  Given member "khach" chỉ được cấp translator
  Then GET /api/worklog-assistant/worklogs của khach trả 403 forbidden; /worklog-assistant/day hiện trang chưa được cấp quyền; worklogReads = 0
  Given admin đã kết nối bằng token giả của chính admin với dữ liệu riêng
  When admin mở trang Worklog theo ngày
  Then admin thấy worklog của chính admin, không phải của mai

Scenario: AC-13 Mục sidebar của tool
  When admin mở app
  Then nhóm Worklog Assistant có các mục theo thứ tự nav-worklog-day ("Worklog theo ngày"), nav-worklog-home ("Kết nối Jira"), nav-worklog-jira-settings ("Cài đặt Jira")
  And member mai thấy nav-worklog-day và nav-worklog-home, không thấy Cài đặt Jira
  And mở /worklog-assistant chỉ nav-worklog-home có aria-current="page"
```

```gherkin
Scenario: AC-14 Domain ngày VN
  Then parseVnDate nhận ngày có thật YYYY-MM-DD từ 2000-01-01; từ chối 2026-02-30, 2026-13-01, 2026-1-5, "", có khoảng trắng, 1999-12-31; nhận 2028-02-29, từ chối 2027-02-29
  And vnDateOf(2026-12-10T16:59:59.999Z) = 2026-12-10, vnDateOf(2026-12-10T17:00:00Z) = 2026-12-11, không phụ thuộc TZ của tiến trình (test chạy với process.env.TZ khác nhau)
  And vnDayBounds(2026-12-11) = [2026-12-10T17:00:00Z, 2026-12-11T17:00:00Z)
  And addVnDays qua cuối tháng, cuối năm, 29/02; jqlWindowOf(2026-12-11, 2026-12-11) = 2026-12-10 … 2026-12-12
  And vnTimeOf cho "HH:mm" giờ VN

Scenario: AC-15 Domain đọc worklog
  Then parseJiraDateTime nhận +0700, +07:00, Z, -0330, có/không phần nghìn giây; từ chối thiếu offset, offset > 14h, ngày/giờ ngoài khoảng, chuỗi thừa
  And isJiraIssueKey nhận ABC-1, A1_B-99; từ chối abc-1, ABC-0, ABC1, "ABC-1 ", ../x-1; jiraBrowseUrlOf giữ đường dẫn ngữ cảnh (…/jira/browse/ABC-1)
  And myWorklogsOf giữ đúng worklog có author.key = jiraKey (thiếu key thì so name), bỏ tác giả khác/thiếu, giữ cận dưới và bỏ cận trên của khoảng
  And dayTotalsOf cho mọi ngày trong khoảng (ngày rỗng = 0), tổng = tổng giây, sắp xếp started → issueKey → id
  And formatWorklogDuration: 0 → "0h", 2700 → "45m", 7200 → "2h", 5400 → "1h 30m", 23459 → "6h 30m"

Scenario: AC-16 Adapter listWorklogs: request đúng, có giới hạn, không lộ token
  Given HttpJiraGateway trỏ vào server node:http cục bộ
  Then request đầu là GET <base>/rest/api/2/search với jql đúng D-2 (cửa sổ ±1 ngày), fields=summary, startAt=0, maxResults=50, "Authorization: Bearer <token>", không Cookie
  And mỗi ticket ứng viên đúng một chuỗi GET <base>/rest/api/2/issue/<key>/worklog?startAt=<s>&maxResults=1000, tuần tự (không bao giờ hai request cùng lúc)
  And Jira trả hết một trang → 1 request mỗi ticket; Jira phân trang 2 trang → đọc đủ; startAt trả về khác startAt gửi → incomplete; trang rỗng trước khi đủ total → incomplete; cần trang 6 → too_many_worklogs
  And search total 51 → too_many_issues và không request worklog nào; issues ít hơn total → incomplete; total 0 → ok rỗng với requests = 1
  And thân search > 1 MiB hoặc trang worklog > 8 MiB → too_large; key/started/timeSpentSeconds sai dạng → not_jira (không request tới key sai)
  And 401 ở search hoặc ở worklog → unauthorized và dừng; 403 → forbidden; 302 sang origin khác → redirect, origin kia không nhận request nào
  And vượt hạn tổng (timeoutMs) hoặc một request quá 10 giây → unreachable timeout; requests đếm đúng ở mọi kết quả
  And cùng bộ contract chạy xanh cho FakeJiraGateway và HttpJiraGateway; không kết quả, lỗi ném hay chuỗi nào chứa token, URL, host, comment hay email

Scenario: AC-17 Use case ReadMyWorklogs
  Then invalid_date / jira_url_not_set / not_connected / needs_reentry không gọi gateway và không ghi log
  And gửi listWorklogs tới credential.baseUrl với token của JiraCredentials.forUser, cửa sổ jqlWindowOf, hạn tổng 30 giây và signal của request
  And unauthorized → reportUnauthorized(credential), lần forUser sau trả needs_reentry; lỗi khác không đổi trạng thái kết nối
  And "hôm nay" lấy từ Clock (ControllableClock), range 1–31 ngày, ngày sau hôm nay bị từ chối
  And một dòng WORKLOG_READ đúng dạng D-9 mỗi lần gọi Jira, không chứa token, ngày, khoá ticket, summary, tác giả, địa chỉ

Scenario: AC-18 Route và luật kiến trúc
  Then api-route.test.ts có thêm đúng GET /api/worklog-assistant/worklogs { tool: "worklog-assistant", access: "read" }, response no-store
  And query lạ hoặc lặp → 400 invalid_input; lỗi map đúng status D-6
  And L17 mở rộng: .listWorklogs( trong application chỉ ở read-my-worklogs.ts và chỉ với token lấy qua JiraCredentials.forUser

Scenario: AC-19 Harness
  Then POST /__test__/worklog-assistant/jira/worklogs nhận đủ các dạng thân D-10, từ chối thân sai (400 invalid_body, dữ liệu giữ nguyên)
  And GET /__test__/worklog-assistant/jira trả { calls, myselfCalls, worklogReads }; POST /__test__/reset đưa dữ liệu worklog về rỗng, worklogReads = 0
  And route /jira và /jira/myself của 088/089 giữ nguyên hành vi
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-13 | e2e | `e2e/specs/090-my-worklogs-by-day.spec.ts` |
| AC-13 (danh sách nav) | e2e đã khoá, re-lock | `e2e/specs/088-worklog-tool-shell.spec.ts` AC-1: chỉ đổi danh sách testid nav trong một `toEqual` (Câu hỏi 1) |
| AC-14, AC-15 | unit | `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/*.test.ts` |
| AC-16 | unit/integration | `…/shared/ports/testing/jira-gateway.contract.ts`, `…/infrastructure/jira-http/http-jira-gateway.test.ts`, `…/test-harness/fake-jira-gateway.test.ts` |
| AC-17 | unit | `…/contexts/worklog/application/read-my-worklogs.test.ts`, `jira-line.test.ts` |
| AC-18 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts` (L17), `…/http/worklog-assistant-api.test.ts` |
| AC-19 | unit + e2e | `…/test-harness/routes.test.ts`; e2e qua fixture |
| AC-1, AC-4, AC-7, AC-10 (logic) | unit | `apps/app/web/src/tools/worklog-assistant/features/day/*-logic.test.ts` (nhãn ngày, ngày trước/sau, trạng thái, câu lỗi, thời lượng) |
| 088, 089, 049 | e2e đã khoá | phải xanh (088 sau re-lock) |

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Ngày VN (`VnDate`, `vnDateOf`, `vnDayBounds`, `VN_UTC_OFFSET_MINUTES`), Worklog của tôi (`MyWorklog`, `myWorklogsOf`), Tổng giờ ngày (`dayTotalsOf`, `totalSeconds`), Đọc worklog (`ReadMyWorklogs`, `JiraGateway.listWorklogs` → `JiraWorklogRead`), Cửa sổ JQL (`jqlWindowOf`). Dòng "Cổng Jira" thêm `listWorklogs`.
- **Aggregate / invariant:** không aggregate mới, không lưu trữ. Invariant: ngày của worklog = ngày VN (UTC+7 cố định) của `started`; "hôm nay" do server tính; tổng chỉ hiện khi đọc đủ (không kết quả một phần); chỉ worklog có tác giả là chính người dùng (theo `jiraKey` của liên kết) rời server; mọi lời đọc dùng PAT qua `JiraCredentials`, 401 → `jira_rejected`; số request mỗi lần đọc có trần. Không domain event.
- **Port:** `JiraGateway.listWorklogs` (thêm) + hằng giới hạn; dùng `JiraCredentials`, `Clock`.
- **Migration:** không.
- **ADR:** **sửa ADR-0044** (thêm mục "Bổ sung 090", Proposed): hai endpoint đọc, giới hạn thân theo endpoint, trần request + hạn tổng, cửa sổ JQL ±1 ngày + lọc bằng code, ranh giới ngày VN, không cache, `issueUrl` làm lộ địa chỉ Jira cho chính người đã kết nối (sửa một phần "Bổ sung 089" mục 7). Thay cho ADR riêng "Đọc worklog và ranh giới ngày" trong roadmap.
- `docs/domain/bounded-contexts/worklog.md`: thêm Model/Invariant (090). `docs/domain/context-map.md`: cập nhật dòng Worklog.

## UI (nếu có)
_(GATE 2 duyệt 2026-12-11 bởi orchestrator theo uỷ quyền campaign worklog-usable; nhận cả 10 chỗ làm rõ và 6 phần thêm ngoài AC.)_

- **Canvas:** https://claude.ai/artifact/Ph1H1Xey3Q3jaE8eRC6Ajy (design system "GH Issue Translator"; artboard `<url>#artboard-<tên>`). Canvas 088, 089 giữ nguyên, không sửa.
- **Artboard (12):** Main (UI-1 mai · hôm nay · có worklog (6h 30m)); DayPastRefreshing (UI-1 ngày trước (10/12) · đang làm mới); DayEmpty (UI-1 ngày không có worklog (01/12) · 0h); DayLoading (UI-1 đang đọc (lần đầu, không có date) · tới 30 giây); DayError (UI-1 lỗi Jira (429) · ?date=2026-12-10 · không có tổng); DayInvalid (UI-1 ngày không hợp lệ / tương lai); DayReentry (UI-1 cần nhập lại (sau 401 khi đọc)); ConnectionNotices (UI-1 ba Notice không gọi Jira); ErrorKinds (UI-1 câu lỗi theo kind (17)); Narrow720Admin (UI-2 cửa sổ 720px · admin · sidebar đủ 3 tool (049)); Narrow720Error (UI-2 cửa sổ 720px · member · lỗi timeout); DayDark (UI-2 theme tối · admin · summary dài / null).

### Bố cục
- **Sidebar:** nhóm `li[data-tool="worklog-assistant"]` có ba mục theo thứ tự: "Worklog theo ngày" (`nav-worklog-day`, to `/worklog-assistant/day`, activeOn `["/worklog-assistant/day"]`, icon mới `IconCalendar`), "Kết nối Jira" (`nav-worklog-home`, giữ), "Cài đặt Jira" (`nav-worklog-jira-settings`, adminOnly, giữ). `activeOptions exact` của Sidebar giữ nên ở `/worklog-assistant` chỉ `nav-worklog-home` sáng (AC-13). Icon mới (nét 1.5px, viewBox 16, `aria-hidden`) vào `Icons.tsx`: `IconCalendar` = `<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>`. Hai icon nút ngày (viewBox 14, nét 1.75): `IconChevronLeft` `<path d="M8.5 3.5L5 7l3.5 3.5"/>`, `IconChevronRight` `<path d="M5.5 3.5L9 7l-3.5 3.5"/>`.
- **Trang `/worklog-assistant/day`:** `PageLayout data-testid="worklog-day" data-state="loading|ready|empty|unset|not_connected|needs_reentry|error|invalid_date"`, `data-date` = `date` của response (ready/empty), không có thì `?date=` của URL, không biết thì bỏ thuộc tính. `TopbarTitle` (h1) "Worklog của tôi". Thân trang là cột `gap` `--space-6` (như `.page` 088/089, rộng tối đa `--content-max`), từ trên xuống: thanh ngày, khối tổng. Ba trạng thái kết nối và `invalid_date` chỉ có một Notice, không có thanh ngày, không có khối tổng.
- **Thanh ngày (`worklog-day-bar`, `div` cột `gap` `--space-2`):**
  1. h2 `t-title-section` `id` cho bảng (`worklog-day-label`): "<Thứ>, DD/MM/YYYY" + khi ngày đang xem = `today` của server một nhãn nhỏ "Hôm nay" (`worklog-day-today-mark`, `span` nền `--ai-soft`, chữ `--ai`, 600 12/16, padding 0 `--space-2`, `--radius-sm`, cao 20px). Chưa biết ngày (đang tải hoặc lỗi khi URL không có `date`): h2 chỉ là "Hôm nay", không nhãn.
  2. Hàng điều khiển `role="group" aria-label="Chọn ngày xem worklog"`, flex `gap` `--space-2`, `flex-wrap`: Button secondary "Ngày trước" (`IconChevronLeft` trước chữ), Button secondary "Ngày sau" (`IconChevronRight` sau chữ), Button secondary "Hôm nay", rồi `label` `t-label` "Chọn ngày" + `input type="date"` (cao `--control-h`, viền `--border-strong`, nền `--bg`, chữ 13/20, padding 0 `--space-2`; `min="2000-01-01"`, `max` = `today` khi biết, `value` = ngày đang xem khi biết). Disabled: input nền `--surface-2`, chữ `--ink-muted`, viền trong suốt (như `Button:disabled`).
  3. `p.t-meta` muted (`worklog-day-tz-note`): "Ngày tính theo giờ Việt Nam (UTC+7)."
- **Luật thanh ngày (hàm thuần `day-bar-logic.ts`):** đầu vào `urlDate`, kết quả đọc thành công `{ date, today } | null`, `reading` (đang đọc lần đầu hoặc Làm mới).
  - Đang đọc: mọi nút ngày và ô chọn ngày `disabled`.
  - Có kết quả (ready/empty): "Ngày trước" bật trừ khi `date = 2000-01-01`; "Ngày sau" và "Hôm nay" vô hiệu khi `date = today`; ô chọn ngày có `max = today`.
  - Lỗi (422 không có `today`) hoặc `app_error`: có `?date=` thì "Ngày trước", "Ngày sau", "Hôm nay" bật (tính từ `date` của URL), ô chọn ngày không có `max`; không có `date` thì chỉ ô chọn ngày bật.
  - Điều hướng: "Ngày trước"/"Ngày sau"/ô chọn ngày (sự kiện `change` có giá trị đủ `YYYY-MM-DD`) luôn đặt `?date=<ngày>` (kể cả khi trùng hôm nay); "Hôm nay" và "Về hôm nay" bỏ `date` (URL `/worklog-assistant/day`). Ngày trước/sau tính bằng số học UTC trên chuỗi (D-7).
  - `aria-label` của nút bật: "Ngày trước: <Thứ>, DD/MM/YYYY" và "Ngày sau: <Thứ>, DD/MM/YYYY" (chữ hiện ra là phần đầu của tên, đúng WCAG 2.5.3); nút vô hiệu không có `aria-label`.
- **Khối tổng (`worklog-day-summary`, `section.block` như 088/089, `aria-labelledby` trỏ dòng tổng):**
  1. Hàng đầu flex `flex-wrap`, `gap` `--space-2` `--space-4`: `p` tổng (`worklog-day-total`, `data-seconds`) 600 24/32 (cỡ `t-title-page`), `font-variant-numeric: tabular-nums`, nội dung đúng "Tổng: 6h 30m"; bên phải (`margin-left: auto`) `p.t-meta` muted "Cập nhật lúc HH:mm" (`worklog-day-read-at`, `readTime` của server) + Button secondary `IconRetry` "Làm mới" (`worklog-day-refresh`). Không màu đủ/thiếu, không ngưỡng 7h.
  2. Có worklog: `table` (`worklog-day-list`, `aria-labelledby` = h2 nhãn ngày, `table-layout: fixed`, rộng 100%, trong hộp `overflow-x: auto`). Cột: "Bắt đầu" 88px, "Ticket" (còn lại), "Thời lượng" 112px căn phải; `th scope="col"` như bảng 089 (500 13/20, `--ink-muted`, kẻ dưới `--border`); `td` padding `--space-2` × `--space-3`, kẻ dưới `--border-subtle`, `t-body`, `vertical-align: baseline`. Ô giờ và thời lượng `tabular-nums`, `nowrap`. Ô Ticket là hàng flex `gap` `--space-2`: link khoá (`worklog-day-row-issue`, `href` = `issueUrl`, `target="_blank" rel="noopener noreferrer"`, `aria-describedby` trỏ `span` ẩn "Mở Jira trong tab mới", chữ link chỉ là khoá, `--font-mono` 500 14/24, màu `--ai`, `IconExternal` 12px sau khoá) rồi summary (`worklog-day-row-summary`, một dòng, `text-overflow: ellipsis`, `title` = summary đầy đủ); summary `null` thì không có phần tử này.
  3. Ngày không có worklog: thay bảng bằng `p.t-body` muted (`worklog-day-empty`); dòng tổng vẫn "Tổng: 0h".
  4. Đang Làm mới: tổng, giờ cập nhật và bảng cũ giữ nguyên; nút thành "Đang làm mới…" `disabled aria-busy="true"`; thanh ngày vô hiệu. Xong: thay bằng kết quả mới. Lỗi: chuyển sang trạng thái `error` (không giữ tổng cũ).
- **Đang đọc (`loading`):** thanh ngày (vô hiệu) + khối chứa `p.t-meta` muted `role="status" aria-busy="true"` (`worklog-day-loading`). Không có tổng.
- **Lỗi (`error`):** thanh ngày theo luật trên + `Notice variant="error" role="alert" flush` (`worklog-day-error`, `data-kind`, `data-status` cho `http`, `data-reason` cho `unreachable`) thay chỗ khối tổng: tiêu đề + thân theo bảng dưới + dòng `t-meta` cố định nói chưa có tổng; `actions` = Button secondary "Thử lại" (`worklog-day-retry`, đọc lại cùng ngày). Không có tổng, không có dòng worklog. `unauthorized` không bao giờ hiện ở đây: trang chuyển sang `needs_reentry` (AC-9). Lỗi mạng, phản hồi không đúng dạng hoặc mã HTTP ngoài D-6 → `data-kind="app_error"`.
- **Chưa đặt / chưa kết nối / cần nhập lại** (`unset`, `not_connected`, `needs_reentry`, từ 409 hoặc từ 422 `unauthorized`): một `Notice role="note" flush` (`worklog-day-notice`, `data-reason` = đúng giá trị `data-state`); `unset`, `not_connected` variant `default`, `needs_reentry` variant `warning`; `actions` = Link `t-ui` màu `--ai` tới `/worklog-assistant` (`worklog-day-connect-link`), admin cũng tới đây (trang đó có link Cài đặt Jira). Không có thanh ngày.
- **Ngày không hợp lệ (`invalid_date`, 400):** `Notice variant="warning" role="note" flush` (`worklog-day-invalid`) + Link "Về hôm nay" (`worklog-day-back-today`) tới `/worklog-assistant/day` không `date`. Không có thanh ngày. Trình duyệt không tự kiểm `date` (server quyết, D-7).
- **720px:** sidebar ngang của 088 (dưới 900px). Trang padding `--space-4`; hàng điều khiển ngày vừa một dòng ở 720px (≈ 500px) và tự xuống dòng khi hẹp hơn; hàng tổng xuống dòng khi hẹp (nhóm "Cập nhật lúc" + Làm mới sang dòng dưới); bảng ở 720px còn ~456px cho cột Ticket, summary cắt một dòng.
- **049 AC-2 (sidebar admin 720px < 450px):** thêm mục làm nhóm Worklog rộng ~380px. Ước: Issue Translator ~357px + Worklog ~380px > 688px nên Worklog xuống dòng; Worklog + Quản trị ~694px sát 688px nên nav 2–3 dòng. Cao ≈ 8 + 32 (thương hiệu + ô project) + 8 + nav (2 dòng 72px / 3 dòng 112px) + 8 + 32 (chuông + khối người dùng) + 8 ≈ **168–208px**; trường hợp xấu (4 dòng nav) ~248px. Không đổi CSS sidebar. Implementer vẫn phải để CI chạy 049.
- **Theme tối:** chỉ token; nhãn "Hôm nay" `--ai`/`--ai-soft`, ô ngày theo `color-scheme: light dark` có sẵn trong `tokens.css`.

### Copy chính xác
- Mục sidebar: "Worklog theo ngày". Tiêu đề trang (h1): "Worklog của tôi".
- Nhãn ngày: "<Thứ>, DD/MM/YYYY" với Thứ ∈ "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật" (vd. "Thứ Sáu, 11/12/2026"); nhãn hôm nay "Hôm nay"; chưa biết ngày: "Hôm nay".
- Nút: "Ngày trước" · "Ngày sau" · "Hôm nay" · nhãn ô "Chọn ngày" · `aria-label` nhóm "Chọn ngày xem worklog" · `aria-label` nút "Ngày trước: <nhãn ngày>" / "Ngày sau: <nhãn ngày>".
- Câu múi giờ: "Ngày tính theo giờ Việt Nam (UTC+7)."
- Tổng: "Tổng: <thời lượng>" (`formatWorklogDuration`: "0h", "45m", "2h", "1h 30m") · "Cập nhật lúc HH:mm" · "Làm mới" / "Đang làm mới…".
- Cột: "Bắt đầu" · "Ticket" · "Thời lượng". Ghi chú ẩn cho link: "Mở Jira trong tab mới".
- Trống: "Chưa có worklog nào trong ngày này trên Jira."
- Đang đọc: "Đang đọc worklog từ Jira… Có thể mất tới 30 giây."

**Notice trạng thái kết nối** (link chung "Mở trang Kết nối Jira"):

| `data-reason` | Tiêu đề | Thân |
|---|---|---|
| `unset` | Chưa đặt địa chỉ Jira | Admin cần đặt địa chỉ Jira của công ty trước khi app đọc được worklog của bạn. |
| `not_connected` | Chưa kết nối Jira | Kết nối Jira bằng Personal Access Token của chính bạn để xem worklog theo ngày. |
| `needs_reentry` | Cần nhập lại token Jira | Token Jira đã lưu của bạn không dùng được nữa: có thể đã hết hạn, bị thu hồi, hoặc địa chỉ Jira đã đổi. Nhập lại token ở trang Kết nối Jira để xem worklog. |

**Ngày không hợp lệ:** tiêu đề "Ngày không hợp lệ"; thân "Ngày trên địa chỉ trang sai dạng, không có thật hoặc ở sau hôm nay. Chỉ xem được từ 01/01/2000 tới hôm nay."; link "Về hôm nay".

**Lỗi khi đọc** (`worklog-day-error`): tiêu đề · thân, rồi luôn thêm dòng `t-meta` "Chưa có tổng giờ của ngày này: app chỉ tính tổng khi đọc đủ worklog từ Jira."; nút "Thử lại".

| `kind` (+ status / reason) | Tiêu đề | Thân |
|---|---|---|
| `forbidden` | Jira từ chối quyền truy cập (403) | Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin. |
| `redirect` | Jira chuyển hướng sang trang khác | Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira. |
| `http` 404 | Không tìm thấy API của Jira (404) | Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira. |
| `http` 400 | Jira không chạy được truy vấn worklog (400) | Jira này có thể không nhận cách app tìm worklog. Báo admin. |
| `http` 429 | Jira đang giới hạn số yêu cầu (429) | Đợi ít phút rồi thử lại. |
| `http` khác | Jira trả lỗi (HTTP {status}) | Thử lại sau; nếu vẫn lỗi, báo admin. |
| `not_jira` | Phản hồi không phải của Jira | Có phản hồi nhưng không đúng dạng của Jira, có thể là proxy hoặc một trang khác. Báo admin kiểm tra địa chỉ Jira. |
| `too_large` | Dữ liệu worklog quá lớn để đọc | Một ticket có quá nhiều worklog (thường là ticket log work chung của cả team), vượt giới hạn app đọc một lần. Báo admin. |
| `too_many_worklogs` | Một ticket có quá nhiều worklog | Một ticket có hơn 5000 worklog, vượt giới hạn app đọc một lần. Báo admin. |
| `too_many_issues` | Quá nhiều ticket để đọc | Bạn có worklog trên hơn 50 ticket trong 3 ngày quanh ngày này, vượt giới hạn app đọc một lần. Báo admin. |
| `incomplete` | Jira trả thiếu dữ liệu | Jira không trả đủ worklog theo từng trang như app cần. Thử lại; nếu vẫn lỗi, báo admin. |
| `unreachable` | Không kết nối được tới Jira | theo `reason` bên dưới |
| `app_error` | App không phản hồi | Kiểm tra app còn chạy rồi thử lại. |

`unreachable` theo `reason`: `timeout` "Jira phản hồi quá chậm, chưa đọc xong worklog trong 30 giây. Thử lại sau; nếu vẫn lỗi, báo admin."; `dns`, `refused`, `tls`, `network` dùng nguyên câu 089 ("Máy chạy app không tìm thấy tên máy của Jira. Báo admin." · "Máy chủ Jira từ chối kết nối. Báo admin." · "Chứng chỉ TLS của Jira không được tin cậy hoặc không khớp tên máy. Báo admin." · "Lỗi mạng không rõ loại. Thử lại sau; nếu vẫn lỗi, báo admin.").

### data-testid
- **Sidebar:** `nav-worklog-day` (mới, đầu nhóm); `nav-worklog-home`, `nav-worklog-jira-settings` giữ.
- **Trang:** `worklog-day` (main; `data-state`, `data-date`), `worklog-day-bar`, `worklog-day-label` (h2), `worklog-day-today-mark`, `worklog-day-prev`, `worklog-day-next`, `worklog-day-today`, `worklog-day-picker`, `worklog-day-tz-note`, `worklog-day-summary` (section), `worklog-day-total` (`data-seconds`), `worklog-day-read-at`, `worklog-day-refresh`, `worklog-day-list` (table), `worklog-day-row` (`data-worklog-id`), `worklog-day-row-start`, `worklog-day-row-issue` (link), `worklog-day-row-summary`, `worklog-day-row-duration` (`data-seconds`), `worklog-day-empty`, `worklog-day-loading`, `worklog-day-notice` (`data-reason`), `worklog-day-connect-link`, `worklog-day-error` (`data-kind`, `data-status`, `data-reason`), `worklog-day-retry`, `worklog-day-invalid`, `worklog-day-back-today`.
- **a11y:** một h1 (TopbarTitle), nhãn ngày là h2 và đặt tên bảng (`aria-labelledby`); khối tổng `section aria-labelledby` dòng tổng; nhóm nút ngày `role="group"` + `aria-label`; `label for` cho ô ngày; nút vô hiệu dùng `disabled`; đang đọc `role="status" aria-busy="true"`, nút Làm mới đang chạy `aria-busy="true"`; lỗi `role="alert"`, Notice kết nối/ngày sai `role="note"`; bảng `th scope="col"`; link Jira tab mới có `aria-describedby` tới ghi chú ẩn; trạng thái luôn có chữ (nhãn "Hôm nay", tiêu đề Notice).

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC:**
1. Đang đọc (lần đầu hoặc Làm mới) thì mọi nút ngày và ô chọn ngày vô hiệu, để mỗi lần đổi ngày gọi Jira đúng một lần (AC-4, AC-6).
2. "Ngày trước"/"Ngày sau"/ô chọn ngày luôn đặt `?date=` (kể cả khi tới hôm nay); "Hôm nay" và "Về hôm nay" bỏ `date`. Disabled theo `date = today` của server, không theo URL.
3. 422 không mang `today`: ở trạng thái lỗi thanh ngày tính từ `?date=` (có thì ba nút bật, ô chọn ngày không có `max`; "Ngày sau" có thể dẫn tới `invalid_date`), không có `date` thì chỉ ô chọn ngày bật. Không đổi API.
4. 401 khi đọc hiện cùng Notice `needs_reentry` với 409 (một câu chung nêu ba lý do), không phân biệt lý do.
5. Đang Làm mới giữ tổng/bảng cũ cùng "Cập nhật lúc" cũ; lỗi thì thay bằng Notice lỗi, không giữ tổng cũ (AC-10).
6. Nội dung `worklog-day-total` là "Tổng: 6h 30m"; e2e so cả chuỗi hoặc `toContainText("6h 30m")`.
7. Câu đang đọc thêm "Có thể mất tới 30 giây."; câu `unreachable timeout` nói 30 giây (khác 089 nói 10 giây) vì hạn tổng 30 giây.
8. Link Notice kết nối luôn tới `/worklog-assistant`, cả với admin khi chưa đặt địa chỉ (trang đó có link Cài đặt Jira).
9. Link ticket có tên truy cập là khoá ("ABC-1"); "mở tab mới" qua `aria-describedby`, không thêm chữ vào link.
10. "Ngày trước" vô hiệu ở 01/01/2000.

**Phần thêm ngoài AC:**
1. Ba icon mới trong `Icons.tsx`: `IconCalendar` (mục nav), `IconChevronLeft`, `IconChevronRight` (nút ngày).
2. Nhãn "Hôm nay" dạng chip `--ai-soft`/`--ai` cạnh nhãn ngày (`worklog-day-today-mark`).
3. Dòng cố định "Chưa có tổng giờ của ngày này…" trong mọi Notice lỗi.
4. Câu riêng cho `http` 400, 429, `too_large`, `too_many_worklogs`, `too_many_issues`, `incomplete`; con số "5000 worklog", "50 ticket", "3 ngày" lấy từ D-2/D-3.
5. `title` chứa summary đầy đủ trên ô summary bị cắt.
6. Testid ngoài D-11: `worklog-day-bar`, `worklog-day-tz-note`, `worklog-day-today-mark`, `worklog-day-summary`.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn); giao diện `input type="date"` của trình duyệt (định dạng hiển thị theo locale máy, không theo copy); chiều cao sidebar 049 thật (chỉ ước).

## Ngoài phạm vi
- Ngưỡng 7h, ngày thiếu, lịch tuần/tháng, ngày nghỉ (091); badge, tiêu đề tab, banner (092). HTTP đọc nhiều ngày (091 dùng `ReadMyWorklogs.range`).
- Comment/description của worklog, nháp, ghi/sửa/xoá worklog (095, 096); deep link tới đúng worklog (096).
- Cache cục bộ, đọc nền theo chu kỳ, tự đọc lại khi focus cửa sổ; SSE cho tool.
- Đọc worklog của người khác (kể cả admin xem của member); báo cáo theo dự án/tuần.
- Gọi `myself` khi đọc; tự thử lại khi lỗi/429; đọc song song nhiều ticket.
- Endpoint khác của Jira (`worklog/updated`, `worklog/list`, Tempo); đổi JQL theo cấu hình.
- Quy đổi thời lượng theo cấu hình time tracking của Jira (giờ/ngày làm việc); hiện số thập phân.
- Quyết định về PAT qua địa chỉ `http:` (mục mở của 089, không đổi ở đây).

## Câu hỏi mở
Chiến dịch uỷ quyền orchestrator duyệt GATE; mỗi câu có **mặc định đề xuất**.
- [ ] 1. **Đổi hành vi đã khoá (088 AC-1):** thêm mục nav làm sai `toEqual(["nav-worklog-home", "nav-worklog-jira-settings"])`. **Mặc định: thêm mục `nav-worklog-day` đứng đầu nhóm, re-lock `e2e/specs/088-worklog-tool-shell.spec.ts` chỉ đổi danh sách trong khẳng định đó**; không đổi gì khác của 088. Cần người có quyền duyệt đổi hành vi đã khoá xác nhận ở GATE 3 (commit `test(e2e): relock 088 — thêm mục nav Worklog theo ngày (090)`). Phương án không re-lock: không thêm mục nav, chỉ link từ trang Kết nối Jira.
- [ ] 2. Cách đọc (GZ3 chưa đo): **mặc định JQL `worklogAuthor = currentUser()` + `worklogDate` trong cửa sổ ±1 ngày → worklog từng ticket → lọc bằng code theo `jiraKey` và `started`**. Cần kiểm chứng sau deploy (D-2).
- [ ] 3. Cache: **mặc định không cache**; đọc Jira khi mở trang, đổi ngày, bấm Làm mới/Thử lại; không đọc khi focus cửa sổ, không đọc nền.
- [ ] 4. Ranh giới ngày (GZ4 chưa đo): **mặc định ngày VN cố định UTC+7 của `started`, cả thời lượng thuộc ngày bắt đầu; hôm nay = ngày VN của đồng hồ server**; không theo múi giờ máy chủ, trình duyệt hay hồ sơ Jira. Khi đối chiếu, worklog sát nửa đêm có thể nằm ở ngày khác trên Jira nếu hồ sơ Jira không đặt giờ VN (ghi vào hướng dẫn đối chiếu).
- [ ] 5. Link Jira lộ địa chỉ Jira: **mặc định có**, chỉ trong response đọc worklog của chính người đã kết nối (`issueUrl = <địa chỉ>/browse/<KEY>`); API khác giữ "member chỉ biết đã/chưa đặt". Nếu không chấp nhận: bỏ link (trái roadmap).
- [ ] 6. Giới hạn: **mặc định ≤ 50 ticket ứng viên (một trang search), ≤ 5 trang × 1000 worklog mỗi ticket, thân search ≤ 1 MiB, trang worklog ≤ 8 MiB, tuần tự, 10 giây mỗi request, hạn tổng 30 giây**; vượt → lỗi có mã. Số lấy theo ước lượng (worklog ~1–2 KB), chỉnh sau khi có dòng `WORKLOG_READ`.
- [ ] 7. Lỗi giữa chừng: **mặc định cả lần đọc thất bại, không hiện tổng một phần**.
- [ ] 8. Ngày chọn được: **mặc định `2000-01-01` … hôm nay**; tương lai và ngày sai → `invalid_date`, không gọi Jira.
- [ ] 9. Mỗi dòng hiện gì: **mặc định giờ bắt đầu (VN), khoá ticket (link) + summary, thời lượng**; không comment (095), không tác giả. Summary lấy từ search có sẵn (`fields=summary`), không thêm request.
- [ ] 10. Khoảng nhiều ngày: **mặc định application hỗ trợ 1–31 ngày (091 dùng), HTTP 090 chỉ một ngày.**
- [ ] 11. Gọi `myself` khi đọc: **mặc định không** (định danh đã xác nhận lúc lưu; 096 kiểm trước khi ghi). Đối chiếu tác giả theo `author.key`; Jira không trả `key` thì theo `author.name` (cần kiểm chứng).
- [ ] 12. Ngưỡng 7h trên trang ngày: **mặc định không** (091 định nghĩa ngày thiếu).
- [ ] 13. 429/lỗi tạm: **mặc định không tự thử lại**; người dùng bấm Thử lại.
- [ ] 14. Định dạng thời lượng: **mặc định `Xh Ym`** (không quy đổi ngày/tuần như Jira, bỏ giây lẻ); API trả giây.
- [ ] 15. Cỡ: **mặc định giữ một story**; đường cắt nếu implementer vượt ~1 ngày: **090b** = ô chọn ngày (`type="date"`) và nút Làm mới (giữ ngày trước/sau, "Hôm nay", `?date=`, Thử lại), làm ngay sau 090.
- [ ] 16. **Cần kiểm chứng (không chặn GATE):** sau deploy, trên máy công ty, user đối chiếu tổng ít nhất 5 ngày với Jira (gồm ngày có log tay, ngày có worklog trên ticket kiểu B nhiều worklog, ngày có worklog sát nửa đêm; kiểm múi giờ hồ sơ Jira của mình trước); ghi vào Workflow log chỉ: số ngày khớp/lệch, các mục (a)–(g) của D-2 dạng mã/số, số request và ms lớn nhất từ dòng `WORKLOG_READ`. Lệch > 0 → dừng trước 091 (giống luật cổng dùng thật 1).

## Kế hoạch implement
(Mỗi bước một commit `feat(worklog): … (090)`; `pnpm test` xanh sau mỗi bước. Re-lock 088 do e2e-writer làm ở bước 3 của workflow, không phải implementer.)
1. **Domain:** `vn-date.ts` (`VnDate`, `parseVnDate`, `vnDateOf`, `vnDayBounds`, `addVnDays`, `vnTimeOf`, `jqlWindowOf`), `jira-datetime.ts` (`parseJiraDateTime`), `jira-issue-key.ts` (`isJiraIssueKey`, `jiraBrowseUrlOf`), `my-worklogs.ts` (`myWorklogsOf`, `dayTotalsOf`) + test, gồm test chạy với `TZ` khác nhau (AC-14, AC-15).
2. **Port + fake + contract + harness:** `listWorklogs`, `JiraWorklog`, `JiraWorklogRead`, hằng giới hạn trong `jira-gateway.port.ts`; `FakeJiraGateway` (dữ liệu theo token, ngữ nghĩa D-10, `worklogReads`, `lastWorklogWindow`); ca contract; route `POST /__test__/worklog-assistant/jira/worklogs`, `GET` thêm `worklogReads`, reset (AC-19, một phần AC-16).
3. **Adapter:** `HttpJiraGateway.listWorklogs` (search + worklog tuần tự, phân trang có kiểm `startAt`, giới hạn thân theo endpoint, hạn tổng + 10 giây mỗi request, đếm request) + contract với server `node:http` cục bộ (AC-16).
4. **Application:** `read-my-worklogs.ts` (`ReadMyWorklogs.day/range`), dòng `WORKLOG_READ` trong `jira-line.ts` + test (AC-17).
5. **HTTP + nối:** `GET /api/worklog-assistant/worklogs` trong `worklog-assistant-api.ts`; composition root cả hai nhánh (`ReadMyWorklogs` với `JiraCredentials`, gateway, `Clock`); `api-route.test.ts`; mở rộng L17 (AC-18).
6. **Web:** `tools/worklog-assistant/features/day/` (trang, logic, copy, hook, api), route `/worklog-assistant/day` trong `routes.ts`, mục nav trong `tool.ts`; chạy e2e 090, 088 (đã re-lock), 089, 049.
7. **Docs:** hướng dẫn tool `docs/product/tools/worklog-assistant/README.md` (màn hình, API, harness, trạng thái, hệ ngoài); `docs/operations/README.md` (dòng `WORKLOG_READ`, cách đối chiếu tổng với Jira); `docs/architecture/testing-harness.md` (nếu e2e-writer chưa ghi); ADR-0044 mục 090 → Accepted + "Ghi nhận khi triển khai (090)"; `docs/domain/bounded-contexts/worklog.md` đường dẫn file thật.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst: spec draft, 19 AC (13 e2e + 6 unit/contract/harness), cần UI (trang Worklog theo ngày + mục nav, chờ designer), 16 câu hỏi mở kèm mặc định (câu 1 là re-lock 088 AC-1); sửa ADR-0044 (mục "Bổ sung 090", Proposed); thêm thuật ngữ vào ubiquitous language; cập nhật `bounded-contexts/worklog.md`, `context-map.md` |
| GATE 1 | 2026-12-11 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 16 câu hỏi mở (một story, đường cắt 090b = ô chọn ngày + Làm mới). Câu 1: thêm `nav-worklog-day` đầu nhóm và khoá lại danh sách nav ở 088 AC-1 tại GATE 3 (ghi mục cần user xác nhận). Câu 5: nhận link Jira lộ địa chỉ Jira cho người đã kết nối. Câu 16 đối chiếu sau deploy. |
| 2 Design | 2026-12-11 | designer: canvas https://claude.ai/artifact/Ph1H1Xey3Q3jaE8eRC6Ajy (12 artboard), mục UI điền đủ (bố cục, copy, testid, a11y), 10 chỗ làm rõ + 6 phần thêm ngoài AC; ước 049 sidebar admin 720px ≈ 168–208px. GATE 2 pending GATE 2 orchestrator duyệt theo quyền uỷ, nhận cả 10 chỗ làm rõ + 6 phần thêm. |
| 3 Khoá hành vi | 2026-12-11 | e2e-writer: `e2e/specs/090-my-worklogs-by-day.spec.ts` 13 test (AC-1…AC-13, trình duyệt ở `America/Los_Angeles` cả file, "hôm nay" qua `harness.setClock`); `e2e/support/harness.ts` thêm `setJiraWorklogs`, `jiraWorklogReads` + kiểu `JiraWorklogsScript`/`JiraIssueSeed`/`JiraWorklogSeed` (helper cũ giữ nguyên); `docs/architecture/testing-harness.md` thêm `POST /__test__/worklog-assistant/jira/worklogs`, `worklogReads` của `GET …/jira`. Câu hỏi 1: `088` AC-1 chỉ đổi danh sách nav trong `toEqual` thành `["nav-worklog-day", "nav-worklog-home", "nav-worklog-jira-settings"]` (cần re-lock ở GATE 3). Không spec khoá nào khác khẳng định danh sách nav worklog; 049 AC-2 (sidebar admin 720px < 450px) phải xanh lại sau implement. Kiểm tĩnh `tsc` sạch (trừ lỗi có sẵn `024:49`); chưa chạy trình duyệt: đỏ dự kiến vì chưa có route harness `/jira/worklogs` + `worklogReads`, trang `/worklog-assistant/day`, mục nav `nav-worklog-day`, API `GET /api/worklog-assistant/worklogs`. Chưa chạy `pnpm e2e:lock` GATE 3 orchestrator duyệt theo quyền uỷ (gồm khoá lại danh sách nav ở 088 AC-1), `pnpm e2e:lock`. |
| 4 Implement | 2026-12-11 | implementer 2 lượt: server 13d3dec…f02d690, web + docs 54e6643, dcde43a; thêm `ToolDefinition.landing` để `/` vẫn về `/worklog-assistant`; query trang tắt + `refetch` theo ngày (tránh đọc lại do luồng 052) |
| 5 Verify | 2026-12-11 | local: typecheck, 357 file / 4446 unit test, lock OK, build web OK; CI dcde43a: 398 e2e xanh (gồm 090, 088 khoá lại, 049) |
| 6 Review | 2026-12-11 | reviewer APPROVE, không must-fix; sửa should-fix phân trang (id trùng, `total` đổi, vượt `total` → `incomplete`; một trang vượt `total` của nó → `not_jira`) và các nit (eb608d4). D-4 bổ sung theo ADR-0044 "Ghi nhận khi triển khai (090)" |
