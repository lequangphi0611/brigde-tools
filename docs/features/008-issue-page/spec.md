# 008 — Trang issue: tiếng Việt và tiếng Nhật song song

- Trạng thái: approved
- Context: Tracking (issue, nội dung gốc, quy tắc close); đọc thêm từ Translation phía app (`content_translation`, `job`, ADR-0012) qua read model ghép ở tầng query (ADR-0013, Proposed); hạ tầng HTTP (`apps/app/src/server`) và web (`apps/app/web`)
- Cần UI: có

> **Bối cảnh user đã chốt (trước bước 1, 2026-12-01).**
> - Làm 008 **trước** 007. Toast của 007 bấm vào mở `http://localhost:<port>/issues/<id>` (S0.3, ADR-0005), nên 008 định nghĩa route ổn định đó; 007 chỉ dựng URL theo quy ước ở mục "Route" dưới đây.
> - 006b (trang hàng đợi) và 010 (inbox) phụ thuộc 008: trang issue và API thiết kế để mở rộng được, nhưng **không** làm phạm vi của chúng (huỷ job, đánh dấu đã đọc, lọc, nút Dịch ngay…).
> - Chưa có inbox (010) và chưa có toast (007): spec đề xuất cách tới được trang issue trước hai story đó (Câu 1).

## User story
Là người dùng theo dõi board Projects v2 tiếng Nhật, tôi muốn mở một trang trên `localhost` cho mỗi issue, thấy title, body và từng comment bằng tiếng Việt đặt cạnh bản gốc tiếng Nhật, có link sang issue trên GitHub (GHES), và thấy rõ phần nào đang chờ dịch, đang dịch, dịch lỗi (khi nào thử lại) hay bản dịch đã cũ vì nội dung gốc bị sửa, để đọc hiểu issue mà không phải tự dịch, và biết khi nào cần quay lại hoặc mở GitHub.

## Phản biện story (analyst)
1. **Route `/issues/<id>`: chọn `<id>` = GitHub node id (đề xuất).** Bảng so sánh:

   | Phương án | Được | Mất |
   |---|---|---|
   | **a. Node id** `/issues/<encodeURIComponent(nodeId)>` | Đúng định danh của `Issue` trong ubiquitous language và khoá chính bảng `issue`; `TranslationReady.issueId` chính là nó → 007 dựng URL không cần tra cứu; không đổi khi repo đổi tên / issue bị chuyển repo; có ngay cả với issue chỉ có mốc (`repo`/`number` = null); duy nhất qua mọi project | Không đọc/gõ được bằng tay; node id dạng cũ (base64, `MDU6SXNzdWUx…=`) có thể chứa `=`, `+`, `/` → **bắt buộc** `encodeURIComponent` khi dựng và khi đọc (AC-17) |
   | b. `/issues/<owner>/<repo>/<number>` | Dễ đọc, khớp URL GitHub | `repo`/`number` null với issue chỉ có mốc; đổi khi repo đổi tên/chuyển issue (link toast cũ chết); cần index tra cứu; khi có nhiều host/instance thì không duy nhất |
   | c. Id nội bộ dạng số (như URL thử của spike `/issues/123`) | Ngắn | Bảng `issue` không có cột số; phải thêm migration; đổi sau mỗi lần reset DB; không có lợi gì thêm so với a |

   Có thể thêm (b) làm đường dẫn phụ chuyển hướng sang (a) sau này; không làm ở 008 (Câu 2, đã chốt a). Node id duy nhất trên toàn GHES nên URL không chứa project kể cả khi có nhiều board (013).
2. **Trước 007/010 không có đường nào tới trang** (GATE 1: chọn danh sách tối thiểu). Node id không ai biết; chỉ có toast (chưa có) hoặc inbox (chưa có). Giữa 008 và 007 user không dùng thật được trang. Đề xuất thêm một **danh sách tối thiểu** ở `/` (thay chữ "Chưa có issue nào." hiện tại): issue đã tải nội dung, mới nhất trước, mỗi dòng là title (Việt, thiếu thì Nhật) + `repo#number` + link sang trang issue. Không lọc, không đã đọc/chưa đọc, không nhóm theo project — đó là 010. Giữ nguyên heading "Inbox" và `inbox-empty` khi rỗng để `e2e/specs/smoke.spec.ts` (đã khoá) không đổi (Câu 1).
3. **Context: trang ghép dữ liệu của hai context.** Nội dung gốc ở Tracking (`issue`, `content`), bản dịch và trạng thái job ở Translation phía app (`content_translation`, `job`, `job_content`). `context-map.md` cấm context đọc bảng của nhau và cấm gọi chéo repository. Dùng event để Tracking dựng bảng sao chép (projection) là quá nặng cho một trang đọc. Đề xuất ADR-0013 (Proposed): **read model ở tầng query của app**, nằm trên các context (không thuộc context nào), gọi phương thức chỉ-đọc của port mỗi context rồi ghép theo `ContentId`. Không context nào import context kia. Hàm quyết định trạng thái dịch của một nội dung là logic thuần của Translation (`contentTranslationStatus`). 010 và 006b dùng lại cách này.
4. **Trạng thái theo từng nội dung, không theo cả issue.** Một issue có thể vừa có title đã dịch, body bản dịch cũ đang chờ dịch lại, comment mới đang dịch. Trạng thái suy ra từ dữ liệu có sẵn, không cần cột mới (bảng "Trạng thái dịch của nội dung" ở dưới). Hai chiều độc lập: **bản dịch** (không có / hiện hành / cũ) và **job** (không có / đang chờ / đang dịch / chờ thử lại / dịch lỗi).
5. **Nhiều nội dung sẽ "chưa dịch" vĩnh viễn, và đó là đúng theo 005b/006.** Title, body và comment cũ của issue chỉ có mốc được **lưu im lặng** lần đầu lấy chi tiết (005b), không vào hàng đợi. Nghĩa là: issue cũ có comment mới → toast (007) mở trang, chỉ comment mới có bản dịch, title/body vẫn tiếng Nhật. Đây là trải nghiệm phổ biến nhất ở những ngày đầu dùng thật. 008 chỉ hiển thị trung thực ("Chưa dịch"); cách sửa là 011 (Dịch ngay) hoặc đổi 005b/006 để title/body lưu im lặng cũng vào hàng đợi ở mức ưu tiên thấp. Không làm ở 008, nhưng cần user biết (Câu 6).
6. **Mất dấu "dịch lỗi" của `input_too_large`.** Review 006 đã ghi: job `failed` `input_too_large` gặp thay đổi mới thì mục cũ bị bỏ → nội dung quá dài hiện "Chưa dịch" thay vì "Dịch lỗi (quá dài)". Chấp nhận ở 008 (đã biết, chờ 011); ghi vào "Ngoài phạm vi".
7. **Markdown từ GitHub là dữ liệu không tin cậy; bản dịch cũng vậy** (model có thể bị prompt injection, output vẫn là text tuỳ ý). App chạy trên `127.0.0.1` không auth và chứa dữ liệu công ty. Rủi ro: XSS trong trang localhost đọc được mọi API. Đề xuất ADR-0014 (Proposed): render markdown thành cây React (không `innerHTML` trên text thô), HTML trong markdown đi qua bộ lọc theo danh sách cho phép (giống GitHub), URL chỉ `http:`/`https:`/`mailto:`, link mở tab mới với `rel="noopener noreferrer"`, kèm header `Content-Security-Policy`. Phải thêm thư viện (hiện web chỉ có React) — cân nhắc số gói phụ thuộc vì máy công ty cài qua registry công ty (Câu 3).
8. **Rủi ro DNS rebinding — thêm kiểm `Host`.** 008 là API đầu tiên trả nội dung issue công ty. Server chỉ bind `127.0.0.1`, nhưng một trang web độc hại có thể dùng DNS rebinding để trình duyệt của user gọi `http://evil.example:4317/api/issues/…` (phân giải về 127.0.0.1) và đọc kết quả. Chặn rẻ và chắc: từ chối (403) request có `Host` không phải `localhost`, `127.0.0.1` hoặc `[::1]` (cổng bất kỳ, để dev qua proxy Vite vẫn chạy). Đề xuất làm ngay ở 008 (AC-20, Câu 4).
9. **Link sang GitHub dùng `issue.url` đã lưu, không cần `GH_HOST`.** `fetchIssueDetails` đã trả `url` đầy đủ do GHES sinh (có host), 005b lưu ở `issue.url`. Không tự ghép `https://${GH_HOST}/…`. Link **từng comment** cần URL comment (`#issuecomment-<databaseId>`) mà port hiện chỉ lấy node id → phải đổi query GraphQL, `GitHubCommentSnapshot`, migration mới. Đề xuất để ngoài phạm vi (Câu 5).
10. **Tự cập nhật** (GATE 1: 3 giây, dừng khi tab ẩn). Một lần dịch trên máy thật mất 20–450 giây (spike Lần 6). User mở trang từ toast của comment A trong khi comment B còn đang dịch, hoặc mở từ danh sách khi job còn chờ. Bắt reload tay là trải nghiệm kém. Đề xuất: trang tự tải lại dữ liệu mỗi 3 giây khi tab đang hiện (`document.visibilityState === "visible"`), không phụ thuộc có job hay không (bắt được cả comment mới sau chu kỳ poll); localhost + SQLite nên chi phí không đáng kể. Không SSE/WebSocket (thêm hạ tầng, không cần ở quy mô này) (Câu 7).
11. **Thời gian hiển thị theo múi giờ của trình duyệt.** API trả ISO UTC (ADR-0008); UI hiển thị giờ địa phương `HH:mm` (kèm ngày nếu khác ngày hôm nay theo giờ trình duyệt). E2E cố định `timezoneId: "Asia/Ho_Chi_Minh"` để tất định. Đồng hồ fake của server và đồng hồ trình duyệt khác nhau: UI **không** tính "sau N phút" (cần "bây giờ" của server), chỉ hiện giờ tuyệt đối.
12. **Cỡ: M nhưng sát ngưỡng** (GATE 1: giữ danh sách trong 008, không tách 008b). Phần việc: 2 phương thức đọc ở mỗi port, hàm trạng thái + read model, 2 endpoint, kiểm Host + CSP, router tối thiểu ở web, trang issue + renderer markdown an toàn, tự cập nhật, danh sách tối thiểu, mở rộng harness. Nếu user muốn giữ chặt cỡ M: tách **008b = danh sách tối thiểu ở `/` (AC-19)**. Không đề xuất tách phần an toàn (AC-5, AC-20, AC-21) ra khỏi 008 vì đó là API đầu tiên lộ dữ liệu.

## Phạm vi
- **Có:**
  - Route web `/issues/:id` (id = node id, đã `encodeURIComponent`) và API `GET /api/issues/:id`.
  - Hiển thị title, body, comment (theo `ghCreatedAt` tăng dần) — mỗi nội dung một khối gồm bản Việt và bản Nhật cạnh nhau; comment có tác giả và thời điểm tạo.
  - Trạng thái dịch theo từng nội dung (bảng dưới), lý do lỗi bằng chữ, giờ thử lại.
  - Dấu "Đã đóng" theo `Issue.closed` (quy tắc close của 005b) kèm giải thích không tự dịch/báo.
  - Issue chỉ có mốc: trang có thông báo riêng, không lỗi.
  - Link sang issue trên GitHub (`issue.url`), `repo#number`.
  - Render markdown an toàn (ADR-0014): GFM, code block/inline code nguyên văn, HTML lọc theo danh sách cho phép, comment HTML ẩn, URL lọc scheme.
  - 404 khi id không có trong DB; trạng thái lỗi tải + nút thử lại.
  - Tự cập nhật 3 giây/lần khi tab hiện; dừng khi tab ẩn, tải lại ngay khi hiện lại.
  - Kiểm `Host` cho mọi request; header CSP cho trang HTML.
  - Danh sách tối thiểu ở `/` + `GET /api/issues` (Câu 1), không lọc theo project.
  - Harness: `seedIssues` nhận `state` (và `status` tuỳ chọn) từng issue; giữ một lần dịch ở trạng thái "đang dịch".
- **Không:** xem ở "Ngoài phạm vi".

## Thiết kế

### Route
- **Web:** `/issues/<encodeURIComponent(issue.id)>`. Đây là hợp đồng với 007: `http://localhost:<port>/issues/${encodeURIComponent(issueId)}` với `issueId` lấy từ `TranslationReady.issueId`. (007 dùng `localhost` hay `127.0.0.1` đều qua được kiểm `Host`.)
- **API:** `GET /api/issues/:id` (Hono giải mã `:id`). Đường `/api/*` không khớp route nào → `404 { "error": "not_found" }` JSON, không rơi xuống `index.html` (hiện tại mọi đường rơi xuống `serveStatic`).
- Web không thêm thư viện router: đọc `location.pathname` (khớp `^/issues/([^/]+)$`, `decodeURIComponent`), link nội bộ là `<a href>` thường (tải lại trang; chấp nhận, app nhỏ). Đường khác `/` và `/issues/:id` → trang "Không tìm thấy" chung.

### API `GET /api/issues/:id` (hợp đồng giữa server và web; không khoá bằng e2e, khoá bằng unit)
```jsonc
// 200
{
  "issue": {
    "id": "I_kwDO…", "projectId": "org:fake/1",
    "repo": "acme/web" | null, "number": 12 | null, "url": "https://ghes.example/acme/web/issues/12" | null,
    "closed": false, "contentsLoaded": true, "ghUpdatedAt": "2026-12-01T03:00:00Z"
  },
  "contents": [
    {
      "id": "title:I_kwDO…", "kind": "title" | "body" | "comment",
      "author": "tanaka" | null, "ghCreatedAt": "…" | null, "ghUpdatedAt": "…",
      "source": "原文…",                          // text gốc nguyên văn
      "translation": { "text": "…", "stale": false, "translatedAt": "…" } | null,
      "job": { "state": "queued" | "running" | "retrying" | "failed", "lastError": "timeout" | … | null, "nextAttemptAt": "…" | null } | null
    }
  ]
}
// 404 { "error": "issue_not_found" }
```
- `contents` theo thứ tự: title, body, rồi comment theo `ghCreatedAt` tăng dần, cùng thời điểm thì theo `id` (giống `TrackingIssueContentReader`, không dựa vào `rowid`).
- Không trả `hash`, `sourceHash`, `model`, `attempts` (UI không cần; 006b/009 sẽ thêm khi cần).
- Issue chỉ có mốc: `contentsLoaded: false`, `contents: []`.

### Trạng thái dịch của nội dung (`contentTranslationStatus`, logic thuần, Translation phía app)
Đầu vào: `{ contentId, hash }` của nội dung, `ContentTranslation | undefined`, các `TranslationJob` của issue. Đầu ra: `translation` (`null` | `{ text, stale, translatedAt }`) + `job` (`null` | `{ state, lastError, nextAttemptAt }`).

- `translation.stale = (translation.sourceHash !== content.hash)`.
- `job`: xét các job của issue có `JobItem.contentId === contentId`, ưu tiên theo thứ tự:
  1. Job `running` → `running` (`lastError` của job, `nextAttemptAt: null`).
  2. Job `queued` có `lastError !== null` → `retrying` (`lastError`, `nextAttemptAt` của job; `nextAttemptAt` có thể null sau `recover` → UI hiện "thử lại sớm").
  3. Job `queued` có `lastError === null` → `queued`.
  4. Job `failed` → `failed` (`lastError`).
  5. Không có → `null`.

  (Theo index unique, một issue có tối đa một job `queued`/`failed` và một job `running`; một nội dung có thể nằm trong cả job `running` lẫn job `queued` khi bị sửa trong lúc đang dịch → hiện `running`.)

| Hiển thị (đề xuất copy, chốt ở bước design) | `translation` | `job.state` | Cột Việt |
|---|---|---|---|
| Đã dịch (không nhãn) | hiện hành | `null` | bản dịch |
| Đang chờ dịch | `null` | `queued` | ô trống có nhãn |
| Đang dịch | `null` | `running` | ô trống có nhãn |
| Dịch lỗi (*lý do*), thử lại lúc *HH:mm* | `null` | `retrying` | ô trống có nhãn |
| Dịch lỗi (*lý do*) | `null` | `failed` | ô trống có nhãn + "Sẽ dịch lại khi nội dung trên GitHub thay đổi." |
| Chưa dịch | `null` | `null` | ô trống có nhãn |
| Bản dịch cũ (nội dung gốc đã sửa) + nhãn job nếu có | cũ | bất kỳ | bản dịch cũ, đánh dấu rõ |
| Đã dịch + nhãn job (vd. "Đang chờ dịch") | hiện hành | khác `null` | bản dịch (hiếm: sửa rồi sửa lại như cũ) |

Lý do lỗi (`lastError` → chữ; đề xuất, chốt ở design): `timeout` → "quá thời gian", `process_failed` → "Claude CLI lỗi", `bad_output` → "kết quả dịch không hợp lệ", `input_too_large` → "nội dung quá dài", `not_configured` → "Claude CLI chưa được cấu hình", `internal` → "lỗi nội bộ". Mã gốc nằm ở thuộc tính `data-error-code` để e2e không phụ thuộc copy.

Nội dung có `source` rỗng hoặc chỉ khoảng trắng (body trống — GitHub cho phép): cả hai cột hiện "Không có mô tả." / tương tự cho comment, **không** có nhãn trạng thái.

### Markdown (ADR-0014)
- Body và comment (cả hai cột) render GFM: đoạn, heading, danh sách, bảng, trích dẫn, code block có fence (giữ nguyên từng ký tự, kể cả tiếng Nhật trong code), inline code, link, ảnh, autolink URL.
- Title: text thuần (không render markdown).
- HTML trong markdown: chỉ giữ thẻ/thuộc tính trong danh sách cho phép (theo schema GitHub: `details`, `summary`, `br`, `img`, `sub`, `sup`, `kbd`, `b`, `i`, `a`, …); bỏ `script`, `style`, `iframe`, mọi `on*`, `style`; comment HTML `<!-- … -->` không hiện.
- URL của `href`/`src`: chỉ `http:`, `https:`, `mailto:` (riêng `src` chỉ `http:`/`https:`). URL tương đối hoặc scheme khác → link thành chữ thường (không `href`), ảnh thành chữ alt.
- Mọi link mở tab mới: `target="_blank" rel="noopener noreferrer"`. Ảnh: `loading="lazy"`, `referrerpolicy="no-referrer"`.
- Cột Nhật có `lang="ja"` (font `--font-ja` qua `:lang(ja)` trong `base.css`), cột Việt `lang="vi"`.
- **Không** autolink `#123`, `@user`, SHA (khác GitHub; ngoài phạm vi).
- Header `Content-Security-Policy` cho response HTML: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' http: https: data:; style-src 'self' 'unsafe-inline'` (đề xuất; implementer kiểm build Vite không cần thêm gì).

### Read model (ADR-0013)
- `apps/app/src/queries/issue-page.ts` (đề xuất tên): `IssuePageQuery.get(issueId): IssuePageView | undefined` — gọi `TrackingRepository.getIssue` + `listContents`, `TranslationJobRepository.listTranslationsForIssue(issueId)` + `listJobsForIssue(issueId)`, ghép theo `ContentId` bằng `contentTranslationStatus`. Đồng bộ, đọc ngoài transaction ghi (đọc nhất quán trong một `UnitOfWork.run` chỉ-đọc nếu cần — đề xuất gọi trong `unitOfWork.run` để 4 câu đọc cùng một snapshot).
- `IssueListQuery.recent(limit = 100)` (Câu 1; mọi project, không lọc): issue có `contentsLoaded = true`, sắp `ghUpdatedAt` giảm dần (so bằng `Date.parse`), mỗi dòng `{ id, repo, number, closed, titleSource, titleTranslation: { text, stale } | null }`. Cần `TrackingRepository.listRecentIssues(limit)` (mọi project) và `TranslationJobRepository.listTranslations(contentIds)`.
- Kiểu trả về là DTO của query, không phải kiểu domain của context.

### Harness cần thêm
| Năng lực | Route | `Harness` | Dùng cho |
|---|---|---|---|
| `seedIssues` nhận thêm `state?: "OPEN" \| "CLOSED"` (mặc định OPEN) và `status?: string` từng issue (tương thích ngược: field cũ giữ nguyên nghĩa) | `POST /__test__/github/issues` (mở rộng) | `seedIssues` (kiểu rộng hơn) | AC-12 |
| Giữ lần dịch: các lần gọi engine kế tiếp treo tới khi thả | `POST /__test__/translator/hold`, `POST /__test__/translator/release` | `holdTranslations()`, `releaseTranslations()` | AC-7 |
| Bắt đầu dịch không chờ xong (`worker.pump()`) | `POST /__test__/translate/start` | `startTranslation()` | AC-7 (sau đó `releaseTranslations()` → `runTranslation()` để chờ xong) |

`/reset` thả mọi lần gọi đang treo (rồi xoá trạng thái hold) để test sau không bị kẹt. Không cần endpoint nạp thẳng bản dịch/job vào DB: mọi trạng thái đạt được qua đường thật `seedIssues` → `runPoll` → `runTranslation`/`failTranslations`/`setClock` (khoá hành vi, không khoá chi tiết bảng).

Lưu ý cho e2e-writer: `FakeTranslator` trả `"[vi] " + text`; body bắt đầu bằng cú pháp khối (`#`, `-`, ```` ``` ````) sẽ bị tiền tố `[vi] ` làm hỏng khối đầu tiên của bản Việt → đặt một dòng chữ thường trước. Đoạn chỉ gồm phần giữ nguyên (vd. chỉ code block) được trả nguyên văn không có tiền tố. Chu kỳ poll đầu sau reset là BASELINE (không phát event).

## Acceptance criteria
Dữ liệu chung (trừ khi ghi khác): đồng hồ fake `2026-12-01T03:00:00Z`; trình duyệt `timezoneId: "Asia/Ho_Chi_Minh"`; "issue mới A" = sau `reset`, `seedIssues([])` → `runPoll()` (BASELINE) → `seedIssues([A])` với A: `nodeId "I_A"`, `repo "acme/web"`, `number 12`, `url "https://ghes.example/acme/web/issues/12"`, title `ログイン画面が崩れる`, body có một dòng chữ tiếng Nhật, comment `C1` (tác giả `tanaka`) → `runPoll()` (phát hiện). `RetryPolicy` mặc định của chế độ fake: 3 lần, 60s, trần 1800s.

```gherkin
Scenario: AC-1 Đọc issue đã dịch, Việt và Nhật cạnh nhau
  Given issue mới A đã được dịch (runTranslation)
  When tôi mở "/issues/I_A"
  Then heading của trang là "[vi] ログイン画面が崩れる" và ngay cạnh có title gốc "ログイン画面が崩れる"
  And khối body có bản Việt "[vi] …" và bản Nhật nguyên văn, khối Nhật có lang="ja"
  And có đúng một khối comment, hiện tác giả "tanaka", giờ tạo theo giờ địa phương, bản Việt và bản Nhật
  And không khối nào có nhãn trạng thái dịch

Scenario: AC-2 Thứ tự comment
  Given issue mới A có ba comment với createdAt lần lượt 03:00:30Z, 03:00:10Z, 03:00:20Z (nạp theo thứ tự đó)
  When tôi mở trang của A
  Then các khối theo thứ tự: title, body, comment 03:00:10Z, comment 03:00:20Z, comment 03:00:30Z

Scenario: AC-3 Link sang GitHub
  Given issue mới A
  When tôi mở trang của A
  Then có link "acme/web#12" (data-testid "issue-github-link") với href "https://ghes.example/acme/web/issues/12", target="_blank", rel chứa "noopener" và "noreferrer"

Scenario: AC-4 Code block, inline code và link giữ nguyên
  Given issue mới A có body:
    """
    再現手順は以下です。
    ```ts
    const 値 = "ログイン"; // 日本語コメント
    ```
    `npm run 起動` を実行。詳細は [仕様書](https://ghes.example/acme/web/wiki/spec) を参照。
    """
  And đã dịch
  When tôi mở trang của A
  Then ở cả cột Việt và cột Nhật, body có một <pre><code> với text đúng nguyên văn `const 値 = "ログイン"; // 日本語コメント`
  And có <code> "npm run 起動" ở cả hai cột
  And link "仕様書" (cột Nhật) có href "https://ghes.example/acme/web/wiki/spec", target="_blank"

Scenario: AC-5 Nội dung độc hại không chạy, không thành link nguy hiểm
  Given issue mới A có body chứa:
    """
    危険なテスト
    <script>window.__xss = 1</script>
    <img src="x" onerror="window.__xss = 2">
    [クリック](javascript:window.__xss=3)
    <a href="javascript:window.__xss=4">リンク</a>
    [相対](../secret)
    <!-- 隠しコメント -->
    <details><summary>詳細</summary>中身</details>
    """
  And một comment có cùng nội dung
  And đã dịch
  When tôi mở trang của A và bấm vào chữ "クリック", "リンク", "相対" ở cả hai cột
  Then window.__xss là undefined, không có dialog nào mở và URL trang không đổi
  And trang không có phần tử <script> nào ngoài script của app, không phần tử nào có thuộc tính bắt đầu bằng "on"
  And không có <a> nào có href bắt đầu bằng "javascript:" hoặc href tương đối "../secret"
  And chữ "隠しコメント" không hiện
  And có phần tử <details> với <summary> "詳細" (HTML trong danh sách cho phép vẫn hiện)

Scenario: AC-6 Đang chờ dịch
  Given issue mới A, chưa chạy runTranslation
  When tôi mở trang của A
  Then title, body và comment C1 đều có nhãn "Đang chờ dịch" (data-status "queued")
  And cột Nhật hiện nguyên văn, cột Việt không có bản dịch
  And heading của trang là title gốc "ログイン画面が崩れる"

Scenario: AC-7 Đang dịch
  Given issue mới A
  And harness giữ lần dịch (holdTranslations) rồi bắt đầu dịch (startTranslation)
  When tôi mở trang của A
  Then title, body, C1 có nhãn "Đang dịch" (data-status "running")
  When harness thả lần dịch (releaseTranslations) và chờ dịch xong (runTranslation)
  Then trong vòng 10 giây, không tải lại trang, cả ba khối hiện bản Việt và nhãn biến mất

Scenario: AC-8 Dịch lỗi, sẽ thử lại
  Given issue mới A
  And failTranslations(1, "timeout") rồi runTranslation
  When tôi mở trang của A
  Then các khối có nhãn trạng thái data-status "retrying", data-error-code "timeout", chữ "quá thời gian"
  And hiện giờ thử lại "10:01" (03:01Z theo Asia/Ho_Chi_Minh), thuộc tính data-next-attempt-at "2026-12-01T03:01:00.000Z"
  When đặt đồng hồ "2026-12-01T03:01:00Z" và runTranslation
  Then trong vòng 10 giây, không tải lại trang, các khối hiện bản Việt, nhãn lỗi biến mất

Scenario: AC-9 Dịch lỗi, không tự thử lại
  Given issue mới A
  And failTranslations(1, "input_too_large") rồi runTranslation
  When tôi mở trang của A
  Then các khối có data-status "failed", data-error-code "input_too_large", chữ "nội dung quá dài"
  And có câu "Sẽ dịch lại khi nội dung trên GitHub thay đổi."
  And không có giờ thử lại

Scenario: AC-10 Bản dịch cũ khi nội dung gốc bị sửa
  Given issue mới A đã được dịch
  And seedIssues với A có body mới "修正後の本文" và updatedAt muộn hơn, rồi runPoll
  When tôi mở trang của A
  Then cột Nhật của body là "修正後の本文"
  And cột Việt của body vẫn hiện bản dịch cũ, có nhãn "Bản dịch cũ" (data-stale "true") và nhãn "Đang chờ dịch"
  And title và C1 không có nhãn
  When runTranslation
  Then trong vòng 10 giây, không tải lại trang, cột Việt của body là "[vi] 修正後の本文" và nhãn "Bản dịch cũ" biến mất

Scenario: AC-11 Nội dung lưu im lặng thì "Chưa dịch"
  Given sau reset, seedIssues([B]) với B có comment cũ C0, rồi runPoll (BASELINE)
  And seedIssues([B]) với B có thêm comment mới C2 (createdAt sau mốc) và updatedAt muộn hơn, rồi runPoll
  And runTranslation
  When tôi mở trang của B
  Then title, body và C0 có nhãn "Chưa dịch" (data-status "untranslated"), cột Nhật hiện nguyên văn
  And C2 hiện bản Việt, không nhãn
  And heading của trang là title gốc của B

Scenario: AC-12 Issue đã đóng
  Given issue mới A đã được dịch
  And seedIssues với A state "CLOSED" và updatedAt muộn hơn, rồi runPoll
  When tôi mở trang của A
  Then có dấu "Đã đóng" (data-testid "issue-closed") kèm câu giải thích: không tự dịch và không báo nội dung mới của issue đã đóng
  And title, body, C1 vẫn hiện bản Việt và bản Nhật như trước

Scenario: AC-13 Issue chỉ có mốc
  Given sau reset, seedIssues([B]) rồi runPoll (BASELINE)
  When tôi mở "/issues/" + node id của B
  Then trang hiện thông báo "chưa tải nội dung" (data-testid "issue-not-loaded")
  And không có link GitHub, không có khối nội dung nào

Scenario: AC-14 Issue không tồn tại
  When tôi mở "/issues/khong-co-issue-nay"
  Then trang hiện "Không tìm thấy issue" (data-testid "issue-not-found") và link về "/"
  And GET "/api/issues/khong-co-issue-nay" trả 404 với JSON {"error":"issue_not_found"}

Scenario: AC-15 Body và comment rỗng
  Given issue mới A có body "" và một comment có body "   "
  And đã dịch
  When tôi mở trang của A
  Then khối body hiện "Không có mô tả." ở cả hai cột, không nhãn trạng thái
  And khối comment rỗng hiện chữ tương ứng (chốt ở design), không nhãn trạng thái

Scenario: AC-16 Tự cập nhật khi có comment mới
  Given issue mới A đã được dịch, trang của A đang mở
  When seedIssues với A có thêm comment C3 (createdAt và updatedAt của A muộn hơn mốc đã lưu), rồi runPoll
  Then trong vòng 10 giây, không tải lại trang, khối C3 xuất hiện với nhãn "Đang chờ dịch"

Scenario: AC-17 Node id có ký tự đặc biệt
  Given issue mới có nodeId "MDU6SXNzdWUx+/ab=" (dạng base64 cũ) và đã dịch
  When tôi mở "/issues/" + encodeURIComponent("MDU6SXNzdWUx+/ab=")
  Then trang hiện đúng issue đó với bản Việt

Scenario: AC-18 Lỗi tải dữ liệu
  Given issue mới A
  And mọi request tới "/api/issues/*" bị chặn (page.route abort)
  When tôi mở trang của A
  Then trang hiện "Không tải được issue" (data-testid "issue-load-error") với nút "Thử lại"
  When bỏ chặn và bấm "Thử lại"
  Then trang hiện issue A

Scenario: AC-19 Danh sách tối thiểu ở trang chủ
  Given sau reset, seedIssues([E]) rồi runPoll (BASELINE: E chỉ có mốc)
  And seedIssues([E, A]) rồi runPoll và runTranslation (A đã dịch)
  And seedIssues([E, A, D]) với D có updatedAt sớm hơn A, rồi runPoll (D mới, chưa dịch)
  When tôi mở "/"
  Then heading "Inbox" vẫn hiện, không có "inbox-empty"
  And danh sách có đúng hai dòng theo thứ tự A, D (E không có): dòng A là "[vi] ログイン画面が崩れる" + "acme/web#12", dòng D là title gốc của D
  When tôi bấm dòng A
  Then URL là "/issues/I_A" và trang issue A hiện ra

Scenario: AC-20 Từ chối Host lạ (DNS rebinding)
  Given app đang chạy
  When gửi GET "/api/issues/I_A" với header Host "evil.example:4317"
  Then nhận 403, body không chứa dữ liệu issue
  And Host "localhost:4317", "127.0.0.1:4317", "localhost:5173", "[::1]:4317" thì không bị chặn

Scenario: AC-21 Header CSP cho trang
  When GET "/issues/I_A" (HTML)
  Then response có header Content-Security-Policy chứa "script-src 'self'" và "object-src 'none'"

Scenario: AC-22 Trạng thái dịch của một nội dung (logic thuần)
  Given content { id, hash }, bản dịch (không có / sourceHash = hash / sourceHash ≠ hash) và các job của issue
  Then contentTranslationStatus trả translation.stale đúng theo hash
  And job.state theo thứ tự ưu tiên running > retrying (queued có lastError) > queued > failed > null
  And job không chứa contentId thì không ảnh hưởng
  And queued có lastError nhưng nextAttemptAt null (sau recover) → retrying, nextAttemptAt null

Scenario: AC-23 Read model trang issue
  Given SQLite thật với issue, content (chèn không theo thứ tự thời gian), content_translation, job, job_content của issue đó và của một issue khác
  Then IssuePageQuery.get trả contents theo title, body, comment theo ghCreatedAt rồi id
  And chỉ ghép bản dịch/job của đúng issue
  And id không có → undefined; issue chỉ có mốc → contentsLoaded false, contents rỗng
  And JSON của GET /api/issues/:id đúng hợp đồng (không có hash, sourceHash, model, attempts)

Scenario: AC-24 API không khớp route trả 404 JSON
  When GET "/api/khong-co"
  Then 404 với JSON {"error":"not_found"}, không phải index.html
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-19 | e2e | `e2e/specs/008-issue-page.spec.ts` |
| AC-20 | unit (Hono `app.request` với header Host) — Playwright `request` không đổi Host tin cậy được | `apps/app/src/server/app.test.ts` (đề xuất tên) |
| AC-21 | e2e (đọc header của `page.goto`) + unit | `e2e/specs/008-issue-page.spec.ts`, `apps/app/src/server/app.test.ts` |
| AC-22 | unit | `apps/app/src/contexts/translation/domain/content-translation-status.test.ts` |
| AC-23 | unit (SQLite `:memory:`) | `apps/app/src/queries/issue-page.test.ts`, `apps/app/src/server/app.test.ts` |
| AC-24 | unit | `apps/app/src/server/app.test.ts` |
| Harness mới (hold/release/start, `state` trong `seedIssues`) | unit | `apps/app/src/test-harness/routes.test.ts`, `scripted-translator.test.ts`, `fake-github.test.ts` |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đánh dấu draft 008): **Trang issue** (`IssuePage`, route `/issues/:id`), **Trạng thái dịch của nội dung** (`ContentTranslationStatus` / `contentTranslationStatus`), **Bản dịch cũ** (`stale`), **Read model** (`IssuePageQuery`, `IssueListQuery`).
- Aggregate / invariant / event thay đổi: không. Không event mới, không migration mới. Invariant mới chỉ ở tầng đọc: trạng thái suy ra, không lưu.
- Port mới hoặc đổi (chỉ đọc):
  - `TranslationJobRepository`: `listTranslationsForIssue(issueId)`, `listJobsForIssue(issueId)`, `listTranslations(contentIds)`.
  - `TrackingRepository`: `listRecentIssues(limit)` (mọi project).
- ADR cần viết: **ADR-0013** (read model ghép context ở tầng query, Proposed), **ADR-0014** (render markdown không tin cậy + CSP + kiểm Host, Proposed).

## UI (nếu có)
_Chờ bước 2 (design). Yêu cầu cho design:_
- Màn hình: trang issue (`/issues/:id`); danh sách tối thiểu ở `/` (không lọc project).
- Mỗi nội dung một khối, bản Việt và bản Nhật **cạnh nhau theo từng khối** (dòng của khối thẳng hàng, không phải hai cột dài độc lập); cửa sổ hẹp thì xếp chồng Việt trên Nhật. Cột Nhật nền `--ja-surface`, nhãn JA màu `--shu` (design-tokens.md). Độ rộng đọc `--measure`.
- Đầu trang: title Việt (thiếu thì title Nhật), title Nhật, `repo#number` là link GitHub, dấu "Đã đóng".
- Nhãn trạng thái luôn có chữ (không chỉ màu): `--status-translating` cho đang chờ/đang dịch, `--status-failed` cho dịch lỗi/thử lại, nhãn "Bản dịch cũ" (đề xuất `--status-paused`/nền `--surface-2`, design chốt). Không dùng `--shu` cho lỗi.
- State: đang tải, lỗi tải (nút Thử lại), không tìm thấy, chưa tải nội dung, đã đóng; nội dung rỗng.
- Copy cuối cùng cho nhãn, lý do lỗi, câu giải thích.
- `data-testid`/thuộc tính e2e cần có (tối thiểu): `issue-title-vi`, `issue-title-ja`, `issue-github-link`, `issue-closed`, `issue-not-loaded`, `issue-not-found`, `issue-load-error`; mỗi khối `data-testid="content"` + `data-content-id`, `data-kind`; trong khối: `content-vi`, `content-ja`, `content-author`, `content-created-at`; nhãn `content-status` với `data-status` (`queued`/`running`/`retrying`/`failed`/`untranslated`), `data-error-code`, `data-next-attempt-at`; bản dịch cũ `data-stale="true"`. dòng danh sách `issue-row` + `data-issue-id`.

## Ngoài phạm vi
- Nút Dịch ngay / dịch lại (011, đã kéo lên M2 ngay sau 007), huỷ/dừng job, trang hàng đợi (006b), listen/unlisten issue (006b/019).
- Inbox đầy đủ: lọc theo project / chưa đọc / liên quan tới tôi, đánh dấu đã đọc, nhóm theo project (010). Danh sách ở `/` (nếu có) chỉ là bản tối thiểu, 010 thay thế.
- Link tới từng comment trên GitHub (cần URL comment từ GraphQL + migration; Câu 5: sau M2 nếu cần).
- Lọc theo project ở danh sách (`/?project=…`, 010/013).
- **Một issue trên nhiều board** (phát hiện ở GATE 1): bảng `issue` có PK = node id và chỉ một `project_id` (`0003-tracking.sql`), nên khi có project thứ hai (013) cùng issue trên 2 board sẽ xung đột. Cần tách issue ↔ project nhiều-nhiều bằng migration mới; đã ghi vào dòng 013 của roadmap. 008 không bị ảnh hưởng (route theo node id, không theo project).
- Chia sẻ chỉ xem + đăng nhập, bind ra ngoài `127.0.0.1` (sau MVP, `vision.md`).
- Autolink `#123`, `@user`, SHA kiểu GitHub; emoji shortcode `:smile:`; highlight cú pháp trong code block.
- Phân biệt comment đã bị xoá trên GitHub (005b giữ content biến mất, không có cờ).
- Phân biệt "đóng theo state" và "đóng theo Status" trên UI (chỉ có `closed` boolean).
- Hiện lại dấu "dịch lỗi" của mục `input_too_large` bị bỏ khi job mở lại (Phản biện 6).
- Báo dịch sai thuật ngữ (012), đổi glossary.
- Đường dẫn phụ `/issues/<owner>/<repo>/<number>` (Câu 2).
- SSE/WebSocket.

## Cần kiểm chứng
- **Ảnh đính kèm trên GHES có hiện được từ trang localhost không.** Ảnh kéo-thả trên GHES (thường là `<img src="https://<ghes>/…/assets/…">` hoặc `user-attachments`) có thể cần cookie phiên GHES; cookie `SameSite=Lax` không được gửi cho request ảnh từ trang khác site (`localhost`) → ảnh có thể lỗi 404/redirect đăng nhập. Cách kiểm: trên máy thật, mở trang issue có ảnh đính kèm, xem ảnh có hiện không. Nếu không: hiện ảnh lỗi dưới dạng link (alt text) mở tab GHES — tách thành story sau, không chặn 008.
- **Định dạng node id trên GHES đang dùng** (dạng mới `I_kwDO…` hay dạng cũ base64 có `=`/`+`/`/`). Cách kiểm: `pnpm -s github-check … --raw` hoặc xem một id trong `app.db`. AC-17 đã phòng cả hai dạng.
- **Hono giải mã `%2F` trong `:id`.** Hono khớp route trên path đã giải mã hay chưa ảnh hưởng tới id có `/`. Cách kiểm: unit test với id chứa `/` (AC-17, AC-23); nếu router tách đoạn theo `/` sau giải mã thì dùng route `/api/issues/*` và tự `decodeURIComponent`.

## Câu hỏi mở
(Trả lời ở GATE 1, 2026-12-01.)
- [x] 1. **Đường tới trang trước 007/010.** → **Danh sách tối thiểu ở `/`** (giữ AC-19): issue đã tải nội dung, `ghUpdatedAt` giảm dần, tối đa 100, title Việt (thiếu thì Nhật) + `repo#number` + dấu đã đóng; giữ heading "Inbox" và `inbox-empty` khi rỗng. Không lọc theo project. Sau này lọc là query của trang danh sách (`/?project=…`, 010/013); URL trang issue **không** chứa project.
- [x] 2. **`<id>` của route.** → `/issues/<encodeURIComponent(nodeId)>`. Thêm lý do (user hỏi về đa project): node id duy nhất trên toàn GHES, một issue vẫn là một dù nằm ở nhiều board, nên URL không cần project. Không làm đường dẫn phụ `owner/repo/number`. Phát hiện kèm (ngoài 008): bảng `issue` chỉ có một `project_id` → ghi vào dòng 013 của roadmap (xem "Ngoài phạm vi").
- [x] 3. **Thư viện render markdown.** → `react-markdown` + `remark-gfm` + `rehype-raw` + `rehype-sanitize` (ADR-0014 cập nhật).
- [x] 4. **Kiểm `Host` + CSP ngay ở 008.** → Có (AC-20, AC-21). Tên host cho phép là hằng số allowlist ở một chỗ để mở rộng sau. Định hướng sau MVP: chia sẻ chỉ xem + đăng nhập (ghi vào `vision.md`, kèm câu hỏi mở về chính sách dữ liệu công ty; ADR-0014 phần hệ quả).
- [x] 5. **Link từng comment sang GitHub.** → Không làm ở 008; để sau M2 nếu dùng thật thấy cần.
- [x] 6. **Title/body của issue cũ không bao giờ được dịch.** → Giữ hành vi 008 ("Chưa dịch"). Roadmap: kéo 011 "Dịch ngay" lên M2, làm ngay sau 007, trước 009 (phụ thuộc vẫn là 008).
- [x] 7. **Tự cập nhật.** → Tải lại dữ liệu mỗi 3 giây khi tab đang hiện, dừng khi tab ẩn (chạy lại khi hiện lại), không phụ thuộc có job hay không.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(<ctx>): … (008)`, test xanh sau mỗi bước. Bước có AC e2e chỉ xanh hết ở cuối.)
1. **Domain Translation:** `contentTranslationStatus` thuần (`contexts/translation/domain/content-translation-status.ts`). AC-22.
2. **Port + adapter chỉ đọc:** `TranslationJobRepository.listTranslationsForIssue`, `listJobsForIssue`, `listTranslations(contentIds)`; `TrackingRepository.listRecentIssues(limit)`. Test adapter SQLite.
3. **Read model:** `apps/app/src/queries/issue-page.ts` + `issue-list.ts`, ghép theo `ContentId`, thứ tự nội dung, DTO. AC-23 (phần query).
4. **HTTP:** `GET /api/issues/:id`, `GET /api/issues`, 404 JSON cho `/api/*` lạ, middleware kiểm `Host` (allowlist là hằng số một chỗ), header CSP cho HTML; lắp query vào `Deps` ở `composition-root.ts` (cả fake và thật). AC-20, AC-21 (unit), AC-23 (phần JSON), AC-24; kiểm `%2F` (Cần kiểm chứng).
5. **Harness:** `seedIssues` nhận `state`/`status`; `ScriptedTranslator.hold()/release()`; `POST /__test__/translator/hold|release`, `POST /__test__/translate/start`; `/reset` thả lần gọi treo; `Harness.holdTranslations()`, `releaseTranslations()`, `startTranslation()`; cập nhật bảng endpoint trong `docs/architecture/testing-harness.md`.
6. **Web — khung:** router tối thiểu theo `location.pathname`, client API (fetch, lỗi, 404), tự tải lại 3 giây khi tab hiện, dừng khi ẩn (`visibilitychange`). Trang "Không tìm thấy" chung.
7. **Web — renderer markdown an toàn** theo ADR-0014 (thêm `react-markdown`, `remark-gfm`, `rehype-raw`, `rehype-sanitize`), một component dùng cho cả hai cột. AC-4, AC-5.
8. **Web — trang issue** theo design đã chốt ở mục UI: đầu trang, khối nội dung, nhãn trạng thái, các state. AC-1…3, AC-6…18, AC-21 (e2e).
9. **Web — danh sách tối thiểu** ở `/`. AC-19; smoke vẫn xanh.
10. **Docs:** bỏ dấu draft của thuật ngữ 008 đã làm, ADR-0013/0014 → Accepted sau review, ghi route `/issues/:id` cho 007 trong `docs/domain/bounded-contexts/notification.md`, cập nhật câu trạng thái trong `CLAUDE.md` (cần user đồng ý). `pnpm verify` xanh.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-01 | Spec draft 24 AC (19 e2e, 5 unit + harness). Đề xuất route `/issues/<encodeURIComponent(nodeId)>`, read model ghép context ở tầng query (ADR-0013 Proposed), render markdown an toàn + CSP + kiểm Host (ADR-0014 Proposed), danh sách tối thiểu ở `/`. Cập nhật `ubiquitous-language.md`, `context-map.md`, `bounded-contexts/{tracking,translation}.md` (draft 008). 7 câu hỏi mở |
| GATE 1 — trả lời câu hỏi | 2026-12-01 | User trả lời 7 câu: (1) danh sách tối thiểu ở `/`, không lọc project; (2) route node id, URL không chứa project; (3) react-markdown + remark-gfm + rehype-raw + rehype-sanitize; (4) kiểm Host (allowlist hằng số) + CSP ở 008, định hướng sau MVP chia sẻ chỉ xem + đăng nhập (`vision.md`); (5) không link comment; (6) giữ "Chưa dịch", kéo 011 lên M2 sau 007; (7) tự cập nhật 3s, dừng khi tab ẩn. Không đổi AC (AC-19 thành bắt buộc). Phát hiện: bảng `issue` một `project_id` → ghi vào 013 (roadmap) và `tracking.md`. Spec vẫn draft |
| GATE 1 | 2026-12-01 | User chuyển sang design = duyệt. Spec approved |
| 2 Design | 2026-12-01 | Designer (subagent opus, Design Artifact) vẽ 9 artboard trên canvas https://claude.ai/artifact/U2wjjYvEkbwZ93jMj1H9BJ (gắn GH Issue Translator Design System). User chốt: giữ breadcrumb "Inbox", meta "Cập nhật trên GitHub lúc…", dòng lỗi tự cập nhật (cần thêm AC); câu dưới "Chưa dịch" = "Nội dung này chưa được dịch.". Tạo agent `designer` và đưa vào bước 2 của `/feature`. Chờ user review canvas (GATE 2) |
