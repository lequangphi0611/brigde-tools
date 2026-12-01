# 008 — Trang issue: tiếng Việt và tiếng Nhật song song

- Trạng thái: done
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
  - Tự cập nhật 3 giây/lần khi tab hiện; dừng khi tab ẩn, tải lại ngay khi hiện lại. Lần tải nền lỗi: giữ nội dung, hiện dòng "Không cập nhật được, đang thử lại…".
  - (GATE 2) App shell tối thiểu "Bridge Tools" (sidebar + thanh trên, vòng 3), "Cập nhật trên GitHub lúc …"; chế độ hiển thị Song song / Chỉ tiếng Việt (nhớ trong `localStorage`, dùng chung mọi issue), nút "Xem bản gốc" từng khối ở chế độ vi.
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

| Nhãn (`content-status`, copy đã chốt GATE 2) | `translation` | `job.state` | Cột Việt |
|---|---|---|---|
| (không nhãn) | hiện hành | `null` | bản dịch |
| "Đang chờ dịch" (`queued`) | `null` | `queued` | "Bản dịch sẽ hiện ở đây khi dịch xong." |
| "Đang dịch" (`running`) | `null` | `running` | "Bản dịch sẽ hiện ở đây khi dịch xong." |
| "Dịch lỗi (*lý do*), thử lại lúc *giờ* (định dạng ở mục UI)" (`retrying`); `nextAttemptAt` null → "Dịch lỗi (*lý do*), thử lại sớm" | `null` | `retrying` | "Bản dịch sẽ hiện ở đây khi dịch xong." |
| "Dịch lỗi (*lý do*)" (`failed`) | `null` | `failed` | "Sẽ dịch lại khi nội dung trên GitHub thay đổi." |
| "Chưa dịch" (`untranslated`) | `null` | `null` | "Nội dung này chưa được dịch." |
| "Bản dịch cũ" (`content-stale`) + nhãn job nếu có | cũ | bất kỳ | "Nội dung gốc đã sửa sau lần dịch này." rồi bản dịch cũ (chữ `--ink-muted`) |
| nhãn job | hiện hành | khác `null` | bản dịch (hiếm: sửa rồi sửa lại như cũ) |

Lý do lỗi (`lastError` → chữ, đã chốt): `timeout` → "quá thời gian", `process_failed` → "Claude CLI lỗi", `bad_output` → "kết quả dịch không hợp lệ", `input_too_large` → "nội dung quá dài", `not_configured` → "Claude CLI chưa được cấu hình", `internal` → "lỗi nội bộ", mã khác → "lỗi không rõ". Mã gốc ở `data-error-code` để e2e không phụ thuộc copy.

Nội dung có `source` rỗng hoặc chỉ khoảng trắng: body → "Không có mô tả.", comment → "Không có nội dung." ở cả hai cột, **không** nhãn trạng thái, không nút "Xem bản gốc".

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

Không thêm endpoint harness cho lỗi tải / lỗi tự cập nhật (AC-18, AC-28): dùng `page.route("**/api/issues/**", r => r.abort())` của Playwright rồi `page.unroute(...)`. Đơn giản nhất (không đụng server, không thêm trạng thái vào app fake), và chỉ chặn request API của trình duyệt, không chặn HTML. Đây là ngoại lệ có chủ đích với quy tắc "e2e chỉ đi qua `harness`": hệ ngoài ở đây là chính API của app nhìn từ trình duyệt.

Giờ trình duyệt: e2e đặt `page.clock.setFixedTime(<giờ của đồng hồ fake>)` (Playwright ≥ 1.45; repo dùng 1.63) **trước** `page.goto`, để quy tắc "hôm nay / khác ngày / khác năm" tất định. `setFixedTime` chỉ cố định `Date`, timer vẫn chạy (tự cập nhật 3 giây không bị ảnh hưởng). Khi test đổi đồng hồ fake qua ngày khác thì đặt lại giờ trình duyệt cho khớp.

`/reset` thả mọi lần gọi đang treo (rồi xoá trạng thái hold) để test sau không bị kẹt. Không cần endpoint nạp thẳng bản dịch/job vào DB: mọi trạng thái đạt được qua đường thật `seedIssues` → `runPoll` → `runTranslation`/`failTranslations`/`setClock` (khoá hành vi, không khoá chi tiết bảng).

Lưu ý cho e2e-writer: `FakeTranslator` trả `"[vi] " + text`; body bắt đầu bằng cú pháp khối (`#`, `-`, ```` ``` ````) sẽ bị tiền tố `[vi] ` làm hỏng khối đầu tiên của bản Việt → đặt một dòng chữ thường trước. Đoạn chỉ gồm phần giữ nguyên (vd. chỉ code block) được trả nguyên văn không có tiền tố. Chu kỳ poll đầu sau reset là BASELINE (không phát event).

## Acceptance criteria
Dữ liệu chung (trừ khi ghi khác): đồng hồ fake `2026-12-01T03:00:00Z`; trình duyệt `timezoneId: "Asia/Ho_Chi_Minh"` và `page.clock.setFixedTime("2026-12-01T03:00:00Z")` (hôm nay = 01/12 theo giờ trình duyệt); localStorage trống (mặc định chế độ Song song); "issue mới A" = sau `reset`, `seedIssues([])` → `runPoll()` (BASELINE) → `seedIssues([A])` với A: `nodeId "I_A"`, `repo "acme/web"`, `number 12`, `url "https://ghes.example/acme/web/issues/12"`, title `ログイン画面が崩れる`, body có một dòng chữ tiếng Nhật, comment `C1` (tác giả `tanaka`) → `runPoll()` (phát hiện). `RetryPolicy` mặc định của chế độ fake: 3 lần, 60s, trần 1800s.

```gherkin
Scenario: AC-1 Đọc issue đã dịch, Việt và Nhật cạnh nhau
  Given issue mới A đã được dịch (runTranslation)
  When tôi mở "/issues/I_A"
  Then h1 là "[vi] ログイン画面が崩れる" (data-testid "issue-title-vi", lang="vi") và dòng dưới có title gốc "ログイン画面が崩れる" (data-testid "issue-title-ja", lang="ja")
  And các khối có tên "Tiêu đề", "Mô tả", và có heading "Bình luận (1)"
  And khối body có bản Việt "[vi] …" và bản Nhật nguyên văn, khối Nhật có lang="ja"
  And có đúng một khối comment, hiện tác giả "tanaka" (content-author) và giờ tạo theo giờ trình duyệt (content-created-at, vd. "10:00" với createdAt 03:00:00Z), bản Việt và bản Nhật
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
  And cột Nhật hiện nguyên văn, cột Việt hiện "Bản dịch sẽ hiện ở đây khi dịch xong."
  And h1 là title gốc "ログイン画面が崩れる" với data-testid "issue-title-ja" và lang="ja", không có phần tử "issue-title-vi"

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
  Then nhãn của các khối là "Dịch lỗi (quá thời gian), thử lại lúc 10:01" với data-status "retrying", data-error-code "timeout", data-next-attempt-at "2026-12-01T03:01:00.000Z" (03:01Z là 10:01 Asia/Ho_Chi_Minh, cùng ngày với giờ trình duyệt nên chỉ HH:mm)
  When đặt đồng hồ "2026-12-01T03:01:00Z" và runTranslation
  Then trong vòng 10 giây, không tải lại trang, các khối hiện bản Việt, nhãn lỗi biến mất

Scenario: AC-9 Dịch lỗi, không tự thử lại
  Given issue mới A
  And failTranslations(1, "input_too_large") rồi runTranslation
  When tôi mở trang của A
  Then nhãn của các khối là "Dịch lỗi (nội dung quá dài)" với data-status "failed", data-error-code "input_too_large"
  And cột Việt có câu "Sẽ dịch lại khi nội dung trên GitHub thay đổi."
  And không có giờ thử lại

Scenario: AC-10 Bản dịch cũ khi nội dung gốc bị sửa
  Given issue mới A đã được dịch
  And seedIssues với A có body mới "修正後の本文" và updatedAt muộn hơn, rồi runPoll
  When tôi mở trang của A
  Then cột Nhật của body là "修正後の本文"
  And cột Việt của body (data-stale="true") có nhãn "Bản dịch cũ" (data-testid "content-stale"), nhãn "Đang chờ dịch", câu "Nội dung gốc đã sửa sau lần dịch này." và vẫn hiện bản dịch cũ
  And title và C1 không có nhãn
  When runTranslation
  Then trong vòng 10 giây, không tải lại trang, cột Việt của body là "[vi] 修正後の本文" và nhãn "Bản dịch cũ" biến mất

Scenario: AC-11 Nội dung lưu im lặng thì "Chưa dịch"
  Given sau reset, seedIssues([B]) với B có comment cũ C0, rồi runPoll (BASELINE)
  And seedIssues([B]) với B có thêm comment mới C2 (createdAt sau mốc) và updatedAt muộn hơn, rồi runPoll
  And runTranslation
  When tôi mở trang của B
  Then title, body và C0 có nhãn "Chưa dịch" (data-status "untranslated"), cột Việt hiện "Nội dung này chưa được dịch.", cột Nhật hiện nguyên văn
  And C2 hiện bản Việt, không nhãn
  And h1 là title gốc của B (data-testid "issue-title-ja", lang="ja"), không có "issue-title-vi"

Scenario: AC-12 Issue đã đóng
  Given issue mới A đã được dịch
  And seedIssues với A state "CLOSED" và updatedAt muộn hơn, rồi runPoll
  When tôi mở trang của A
  Then hộp "issue-closed" có nhãn "Đã đóng" và câu "Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng."
  And title, body, C1 vẫn hiện bản Việt và bản Nhật như trước

Scenario: AC-13 Issue chỉ có mốc
  Given sau reset, seedIssues([B]) rồi runPoll (BASELINE)
  When tôi mở "/issues/" + node id của B
  Then "issue-not-loaded" có h1 "Issue chưa tải nội dung" và hai câu "App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment." / "Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub."
  And có link "Inbox" (sidebar); không có link GitHub, không có thanh "Hiển thị", không có khối nội dung nào

Scenario: AC-14 Issue không tồn tại
  When tôi mở "/issues/khong-co-issue-nay"
  Then "issue-not-found" có h1 "Không tìm thấy issue", câu "App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board." và link "Về Inbox" tới "/"
  And GET "/api/issues/khong-co-issue-nay" trả 404 với JSON {"error":"issue_not_found"}

Scenario: AC-15 Body và comment rỗng
  Given issue mới A có body "" và một comment có body "   "
  And đã dịch
  When tôi mở trang của A
  Then khối body hiện "Không có mô tả." ở cả hai cột, không nhãn trạng thái
  And khối comment rỗng hiện "Không có nội dung." ở cả hai cột, không nhãn trạng thái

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
  Then "issue-load-error" có "Không tải được issue", câu "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." và nút "Thử lại"
  When bỏ chặn và bấm "Thử lại"
  Then trang hiện issue A

Scenario: AC-19 Danh sách tối thiểu ở trang chủ
  Given sau reset, seedIssues([E]) rồi runPoll (BASELINE: E chỉ có mốc)
  And seedIssues([E, A]) rồi runPoll và runTranslation (A đã dịch)
  And seedIssues([E, A, D]) với D có updatedAt sớm hơn A, rồi runPoll (D mới, chưa dịch)
  When tôi mở "/"
  Then heading "Inbox" vẫn hiện kèm câu "Issue đã tải nội dung, mới cập nhật trước.", không có "inbox-empty"
  And danh sách có đúng hai dòng theo thứ tự A, D (E không có): dòng A là "[vi] ログイン画面が崩れる" + "acme/web#12", dòng D là title gốc của D
  When tôi bấm dòng A
  Then URL là "/issues/I_A" và trang issue A hiện ra

Scenario: AC-25 Về Inbox từ điều hướng và giờ cập nhật trên GitHub
  Given issue mới A với updatedAt "2026-12-01T02:59:00Z" đã được dịch
  When tôi mở trang của A
  Then mục "Inbox" trong điều hướng (sidebar, nav aria-label "Điều hướng") là link tới "/"
  And dòng meta có "acme/web#12" và "Cập nhật trên GitHub lúc 09:59"
  When tôi bấm "Inbox" trong điều hướng
  Then URL là "/" và heading "Inbox" hiện

Scenario: AC-26 Chọn chế độ hiển thị và nhớ lựa chọn
  Given issue mới A đã được dịch, và issue mới F đã được dịch
  When tôi mở trang của A
  Then "issue-page" có data-view-mode "parallel", "view-mode-parallel" có aria-pressed "true", "view-mode-vi" có aria-pressed "false"
  And không có nút "content-toggle-ja" nào
  When tôi bấm "Chỉ tiếng Việt"
  Then "issue-page" có data-view-mode "vi", "view-mode-vi" có aria-pressed "true"
  When tôi tải lại trang
  Then vẫn ở chế độ "vi"
  When tôi mở trang của F
  Then F cũng ở chế độ "vi" (lựa chọn dùng chung mọi issue)
  When tôi bấm "Song song"
  Then data-view-mode "parallel" và mọi cột Nhật hiện

Scenario: AC-27 Chế độ Chỉ tiếng Việt
  Given issue mới A có comment C1 và comment rỗng C9; A được dịch
  And seedIssues với A có thêm comment C3 (updatedAt muộn hơn), rồi runPoll (C3 đang chờ dịch)
  And chế độ "vi" đã chọn
  When tôi mở trang của A
  Then không có hàng tiêu đề cột "Tiếng Việt" / "Bản gốc tiếng Nhật"
  And title gốc ở đầu trang ("issue-title-ja") vẫn hiện
  And khối title, body, C1 có data-ja-open "false", cột Nhật ẩn, nút "Xem bản gốc" với aria-expanded "false" và aria-controls trỏ tới id của cột Nhật của khối đó
  And khối C9 (rỗng) không có nút "content-toggle-ja"
  And khối C3 (chưa có bản Việt) có data-ja-open "true", cột Nhật hiện, nút "Ẩn bản gốc" với aria-expanded "true"
  When tôi bấm "Xem bản gốc" ở khối C1
  Then khối C1 có data-ja-open "true", cột Nhật hiện, nút đổi thành "Ẩn bản gốc" với aria-expanded "true"
  When tôi bấm "Ẩn bản gốc" ở khối C1
  Then cột Nhật của C1 ẩn lại
  When tôi bấm "Xem bản gốc" ở khối C1 rồi tải lại trang
  Then khối C1 lại có data-ja-open "false" (trạng thái mở không được nhớ)

Scenario: AC-28 Lỗi khi tự cập nhật
  Given issue mới A đã được dịch, trang của A đang mở và hiện đủ nội dung
  When mọi request tới "/api/issues/*" bị chặn (page.route abort)
  Then trong vòng 10 giây "issue-refresh-error" (role="status") hiện "Không cập nhật được, đang thử lại…"
  And title, body, C1 vẫn hiện như trước, không có "issue-load-error"
  When bỏ chặn
  Then trong vòng 10 giây "issue-refresh-error" biến mất

Scenario: AC-29 Định dạng giờ
  Given issue mới A có comment Ca createdAt "2026-12-01T01:05:00Z", Cb createdAt "2026-11-28T07:20:00Z", Cc createdAt "2025-12-31T16:30:00Z" (A updatedAt muộn hơn cả ba)
  When tôi mở trang của A (giờ trình duyệt "2026-12-01T03:00:00Z", Asia/Ho_Chi_Minh)
  Then giờ tạo hiện lần lượt "08:05" (cùng ngày), "28/11 14:20" (khác ngày, cùng năm), "31/12/2025 23:30" (khác năm)
  And mỗi phần tử giờ là <time> với datetime là ISO gốc

Scenario: AC-30 Đường lạ
  When tôi mở "/khong-co/trang-nay"
  Then trang hiện "Không tìm thấy trang" và link "Về Inbox" tới "/"

Scenario: AC-31 App shell
  Given issue mới A đã được dịch
  When tôi mở "/"
  Then "app-sidebar" hiện brand "Bridge Tools"
  And trong navigation "Điều hướng" có nhóm "Công cụ" (danh sách có tên "Công cụ") chứa "Issue Translator" (không phải link) và link "Inbox" ("nav-inbox", href "/")
  And "nav-inbox" có aria-current "page"
  When tôi mở "/issues/I_A"
  Then "nav-inbox" có aria-current "page"
  And thanh trên có trail "Inbox / acme/web#12", trong đó "Inbox" không phải link
  When tôi mở "/issues/khong-co-issue-nay"
  Then "nav-inbox" có aria-current "page" và trail là "Inbox / Issue"
  When tôi mở "/khong-co/trang-nay"
  Then "app-sidebar" vẫn hiện và "nav-inbox" không có thuộc tính aria-current

Scenario: AC-32 Shell ở cửa sổ hẹp
  Given issue mới A đã được dịch
  And cửa sổ rộng 720px
  When tôi mở trang của A
  Then "app-sidebar" hiện, brand "Bridge Tools" và link "Inbox" hiện
  And chữ "Công cụ" và "Issue Translator" bị ẩn
  And "app-sidebar" nằm trên vùng nội dung (cạnh dưới của sidebar ≤ cạnh trên của khối title)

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
| AC-1 … AC-19, AC-25 … AC-32 | e2e | `e2e/specs/008-issue-page.spec.ts` (AC-18, AC-28 dùng `page.route`; mọi test đặt `page.clock.setFixedTime`) |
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
Kết quả design đã chốt ở GATE 2 (2026-12-01): canvas https://claude.ai/artifact/U2wjjYvEkbwZ93jMj1H9BJ, **version 8** (GATE 2 vòng 3: app shell kiểu dashboard, kiểu Linear). Artboard: 1 Main 1280 (trộn trạng thái, Song song), 1b Narrow 720, 1c Chỉ tiếng Việt, 1d Lỗi tự cập nhật, 2 Closed (theme tối), 3a Đang tải, 3b Lỗi tải, 3c Không tìm thấy, 3d Chưa tải nội dung, 4a Inbox, 4b Inbox rỗng. HTML/CSS của canvas chỉ để tham khảo; nguồn sự thật là mục này + AC. Mọi màu/khoảng cách lấy từ token (`tokens.css`), không viết mã màu; theme tối theo `prefers-color-scheme`.

### App shell (GATE 2 vòng 3)
App là "Bridge Tools" chứa nhiều tool (`vision.md`); tool hiện tại là "Issue Translator". 008 làm shell tối thiểu, chưa có cơ chế đăng ký tool.
- `.shell`: lưới `var(--sidebar-width) | minmax(0, 1fr)`, cao tối thiểu 100vh.
- **Sidebar** `<div data-testid="app-sidebar">` (không dùng `<aside>`): nền `--surface-1`, mép phải 1px `--border-subtle`, padding `--space-3 --space-2`.
  - Brand: ô vuông 20px nền `--ai` chữ `--on-ai` (`aria-hidden="true"`) + "Bridge Tools" (`.t-ui`, đậm 600).
  - `<nav aria-label="Điều hướng">` (nhãn "Điều hướng" chỉ dùng ở sidebar): nhãn nhóm `<p id="nav-tools-label" class="t-label">Công cụ</p>` (`--ink-muted`) → `<ul aria-labelledby="nav-tools-label">` → mục tool "Issue Translator" (chữ + icon, **không** là link) → danh sách con: `<a data-testid="nav-inbox" href="/">Inbox</a>` (icon + chữ `.t-ui`, cao `--control-h`, bo `--radius-md`, chữ `--ink-muted`; hover/đang chọn nền `--surface-2` chữ `--ink`).
  - `aria-current="page"` trên `nav-inbox` ở `/` và mọi `/issues/*` (kể cả issue không tồn tại / chỉ có mốc / lỗi tải); **không** có ở đường lạ.
- **Vùng nội dung** `<main>` (cột phải):
  - Thanh trên `.topbar`: cao tối thiểu `--topbar-h`, viền dưới 1px `--border-subtle`, nền `--bg`, padding `--space-2 --space-6`.
    - Trang issue: trái là trail `<p class="t-ui">`: "Inbox" (`--ink-muted`, **chữ, không link**) + "/" (`aria-hidden`) + `repo#number` (`--ink`); khi chưa biết `repo#number` (đang tải, lỗi tải, không tìm thấy, chỉ có mốc) là "Inbox / Issue". Phải là nhóm "Hiển thị" (chỉ khi issue đã tải nội dung).
    - `/`: `<h1 class="t-ui">Inbox</h1>` (15px/24px, đậm 600) nằm trong thanh trên.
    - Đường lạ: thanh trên trống.
  - Vùng cuộn `.page`: `max-width: var(--content-max)`, padding `--space-6 --space-8 --space-8`.
- Trang issue: `data-testid="issue-page"` + `data-view-mode` đặt trên `<main>`.
- **Bỏ breadcrumb riêng** của vòng 2: điều hướng về Inbox là `nav-inbox` của sidebar.
- **Breakpoint 900px (literal):** `@media (max-width: 899px)`, chỉ CSS, không JS:
  - sidebar thành thanh ngang trên cùng (brand + link Inbox), viền dưới `--border-subtle`, ẩn nhãn "Công cụ" và tên tool;
  - thanh trên và `.page` padding `--space-4`;
  - ẩn hàng tiêu đề cột; khối một cột (Việt trên, Nhật dưới).
- Đường chia trang trí (mép sidebar, đáy thanh trên, giữa khối, giữa hàng Inbox) dùng `--border-subtle`; ranh giới control (ô nhập, nút viền) vẫn `--border-strong`.

### Trang issue `/issues/:id`
- `<main data-testid="issue-page" data-view-mode="parallel|vi">` (xem App shell).
- **Đầu trang** (`header`, dọc, gap `--space-1`, đệm dưới `--space-6`):
  - Có bản dịch title (hiện hành hoặc cũ): `<h1 class="t-title-page" lang="vi" data-testid="issue-title-vi">` = bản Việt; dòng dưới `t-body-ja` màu `--ink-muted`: nhãn "JA" (`--shu`, `t-label`) + `<span lang="ja" data-testid="issue-title-ja">` title gốc.
  - Chưa có bản dịch title: `<h1 lang="ja" data-testid="issue-title-ja">` = title gốc, **không** có `issue-title-vi`, không có dòng title Nhật thứ hai.
  - Dòng meta `t-meta` `--ink-muted`: link `issue-github-link` "`repo#number`" + icon mở ngoài (`target="_blank" rel="noopener noreferrer"`) · "Cập nhật trên GitHub lúc <time datetime=ghUpdatedAt>…</time>" · (khi có) `issue-refresh-error`.
- **Đã đóng:** hộp `.notice` (`role="note"`, `data-testid="issue-closed"`, chỉ nền `--surface-1`, **không viền**, bo `--radius-lg`, padding `--space-3 --space-4`, rộng tối đa `--measure`) ngay dưới đầu trang: nhãn trung tính "Đã đóng" + câu giải thích.
- **Nhóm "Hiển thị"** (ở **thanh trên**, bên phải; chỉ khi issue đã tải nội dung): nhãn `t-label` "Hiển thị" (`id="view-mode-label"`) + segmented control (`role="group"`, `aria-labelledby="view-mode-label"`, `data-testid="view-mode"`): nhóm nền `--surface-2`, padding 2px; nút "Song song" (`view-mode-parallel`), "Chỉ tiếng Việt" (`view-mode-vi`), `aria-pressed`, cao 28px, chữ 13px/20px/500 `--ink-muted`; nút đang chọn nền `--bg` + viền 1px `--border` (box-shadow 0 0 0 1px), chữ `--ink`, dấu tích màu `--ai`.
- **Hàng tiêu đề cột** (chỉ Song song, ≥ 900px, `aria-hidden`): "Tiếng Việt" | "JA Bản gốc tiếng Nhật".
- **Khối nội dung** `<section data-testid="content" data-content-id data-kind>`: lưới 2 cột bằng nhau, gap `--space-6`, viền trên 1px `--border-subtle`; hàng meta `t-meta` chiếm cả hai cột: tên khối **"Tiêu đề"** / **"Mô tả"**; comment: `<strong data-testid="content-author">` · `<time data-testid="content-created-at" datetime>`. Body không hiện tác giả (dữ liệu không có: `Content.author` của title/body luôn null — khác bản vẽ "Mô tả · tanaka"). Comment có `author` null hiện "Tài khoản đã xoá" (đề xuất, chưa có trong canvas).
  - Cột Việt `content-vi` (`lang="vi"`, rộng tối đa `--measure`): khối nhãn (nếu có) rồi câu placeholder `t-meta` `--ink-muted` (nếu có) rồi markdown. `data-stale="true"` khi bản dịch cũ (chữ bản dịch `--ink-muted`).
  - Cột Nhật `content-ja`: nền `--ja-surface`, bo `--radius-md`, padding `--space-4`, nhãn "JA" trên cùng, nội dung `lang="ja"` (`t-body-ja`).
  - Nhãn: `content-status` (`data-status`, `data-error-code`, `data-next-attempt-at`): đang chờ/đang dịch màu `--status-translating` trên `--status-translating-bg`; dịch lỗi/thử lại `--status-failed` trên `--status-failed-bg`; "Chưa dịch" và "Bản dịch cũ" (`content-stale`) trung tính `--status-paused` trên `--surface-2`. Không dùng `--shu` cho lỗi.
  - Trước các comment: `<h2 class="t-title-section">Bình luận (N)</h2>` (N = số comment). Không có comment → không có heading (đề xuất).
- **Chế độ "Chỉ tiếng Việt"** (`data-view-mode="vi"`): ẩn hàng tiêu đề cột và cột Nhật của mọi khối; khối chỉ còn cột Việt rộng tới `--measure`; title Nhật ở đầu trang vẫn hiện. Mỗi khối không rỗng có nút `content-toggle-ja` ở cuối hàng meta (cao 28px; "Xem bản gốc" / "Ẩn bản gốc", `aria-expanded`, `aria-controls` = id cột Nhật của khối, chữ `--ai`, icon mũi tên xoay khi mở); khối mang `data-ja-open="true|false"`; khi mở thì khối hiện như Song song (màn hẹp: Nhật dưới Việt). Khối chưa có bản Việt (`translation = null`: untranslated/queued/running/retrying/failed) mặc định mở. Trạng thái mở không lưu: tải lại trang hoặc đổi chế độ thì về mặc định. Mặc định của một khối tính theo dữ liệu hiện tại cho tới khi user bấm nút của khối đó (bản dịch tới lúc tự cập nhật thì khối chưa bấm sẽ tự đóng bản gốc). Chế độ Song song không render nút.
- **Lưu chế độ:** `localStorage` khoá `issuePage.viewMode` (đề xuất tên), giá trị `parallel`/`vi`, dùng chung mọi issue; đọc/ghi trong `try/catch`, lỗi hoặc giá trị lạ → `parallel`.
- **Tự cập nhật:** 3 giây/lần khi tab hiện. Lần tải nền lỗi (đã có dữ liệu): giữ nội dung, hiện `issue-refresh-error` (`role="status"`, nhãn lỗi `--status-failed` có icon) trong dòng meta; lần tải sau thành công thì biến mất. Lần tải nền trả 404 (issue bị xoá khỏi DB, hiếm) → chuyển sang "Không tìm thấy issue".

### State toàn trang
| State | Nội dung |
|---|---|
| Đang tải (lần đầu) | khung xương `.skel` nền `--surface-2` + chữ "Đang tải issue…" (`data-testid="issue-loading"`, tuỳ chọn, không AC) |
| Lỗi tải (lần đầu) | `.notice--error` (`role="alert"`, `data-testid="issue-load-error"`, chỉ nền `--status-failed-bg`, **không viền**, tiêu đề `--status-failed`): "Không tải được issue" + "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." + nút chính "Thử lại" (`--ai`/`--on-ai`, cao `--control-h`) |
| Không tìm thấy issue | `data-testid="issue-not-found"`: h1 "Không tìm thấy issue" + "App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board." + link "Về Inbox" |
| Đường lạ | shell đầy đủ, thanh trên trống, `nav-inbox` không có `aria-current`; h1 "Không tìm thấy trang" + link "Về Inbox" |
| Chưa tải nội dung | trail "Inbox / Issue", không có nhóm "Hiển thị"; `data-testid="issue-not-loaded"`: h1 "Issue chưa tải nội dung" + "App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment." + (màu `--ink-muted`) "Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub." |

### Danh sách ở `/`
- Thanh trên: `<h1>Inbox</h1>`. Vùng nội dung: câu phụ `t-meta` `--ink-muted` "Issue đã tải nội dung, mới cập nhật trước."; `<ul>` không viền ngoài, mỗi hàng viền dưới `--border-subtle`, **rộng cả vùng nội dung**.
- Hàng `data-testid="issue-row"` `data-issue-id` là một link cả hàng, **một dòng**, cao ≥ 44px, hover `--surface-2`:
  - trái: title (Việt `lang="vi"`; thiếu thì nhãn "JA" + title Nhật `lang="ja"`), cắt bằng dấu "…" khi dài;
  - phải: meta `--ink-muted`: nhãn "Đã đóng" (`issue-row-closed`, trung tính, tuỳ chọn) · `repo#number` · `<time datetime=ghUpdatedAt>` theo quy tắc giờ. DTO của `IssueListQuery` cần thêm `ghUpdatedAt`.
- Rỗng: khối căn giữa có icon hộp thư (`--ink-muted`, `aria-hidden`) + `<p data-testid="inbox-empty">Chưa có issue nào.</p>` (`t-body-strong`) + câu phụ "Issue sẽ hiện ở đây khi app tải nội dung của issue từ board." (`t-meta`, `--ink-muted`).

### Copy đã chốt
| Chỗ | Copy |
|---|---|
| Tên khối | "Tiêu đề", "Mô tả"; comment "<tác giả> · <giờ>"; heading "Bình luận (N)" |
| Giờ (theo giờ trình duyệt) | hôm nay `HH:mm`; khác ngày cùng năm `dd/MM HH:mm`; khác năm `dd/MM/yyyy HH:mm` (24 giờ). Dùng cho giờ tạo comment, "Cập nhật trên GitHub lúc …", "thử lại lúc …" |
| Meta đầu trang | "Cập nhật trên GitHub lúc <giờ>" |
| Hiển thị | "Hiển thị", "Song song", "Chỉ tiếng Việt"; nút khối "Xem bản gốc" / "Ẩn bản gốc"; tiêu đề cột "Tiếng Việt", "Bản gốc tiếng Nhật" |
| Nhãn / placeholder | xem bảng "Trạng thái dịch của nội dung" ở mục Thiết kế; lý do lỗi + "lỗi không rõ" |
| Rỗng | body "Không có mô tả.", comment "Không có nội dung." |
| Đã đóng | "Đã đóng" + "Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng." |
| Tải | "Đang tải issue…"; lỗi "Không tải được issue" + "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." + "Thử lại"; lỗi tự cập nhật "Không cập nhật được, đang thử lại…" |
| Không tìm thấy | "Không tìm thấy issue" + "App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board." + "Về Inbox"; đường lạ "Không tìm thấy trang" |
| Chưa tải nội dung | "Issue chưa tải nội dung" + "App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment." + "Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub." |
| Danh sách | "Inbox", "Issue đã tải nội dung, mới cập nhật trước.", rỗng "Chưa có issue nào." + "Issue sẽ hiện ở đây khi app tải nội dung của issue từ board." |
| Shell | "Bridge Tools", "Điều hướng" (aria-label), "Công cụ", "Issue Translator", "Inbox"; trail "Inbox / <repo#number>" hoặc "Inbox / Issue" |

### Phần tử → `data-testid` / thuộc tính
| Phần tử | testid / thuộc tính |
|---|---|
| Shell | `app-sidebar`, `nav-inbox` (`aria-current="page"`) |
| Trang issue | `issue-page`, `data-view-mode` (trên `<main>`) |
| Title | `issue-title-vi` (h1, `lang="vi"`, chỉ khi có bản dịch), `issue-title-ja` (dòng dưới, hoặc h1 `lang="ja"` khi chưa dịch) |
| Link GitHub | `issue-github-link` |
| Đã đóng | `issue-closed` |
| Chế độ | `view-mode`, `view-mode-parallel`, `view-mode-vi` (`aria-pressed`) |
| Khối | `content` + `data-content-id`, `data-kind`, `data-ja-open` (chỉ chế độ vi) |
| Trong khối | `content-vi` (`data-stale`), `content-ja` (`id` cho `aria-controls`), `content-author`, `content-created-at` (`<time datetime>`), `content-status` (`data-status`, `data-error-code`, `data-next-attempt-at`), `content-stale`, `content-toggle-ja` (`aria-expanded`, `aria-controls`) |
| State | `issue-loading` (tuỳ chọn), `issue-load-error`, `issue-refresh-error` (`role="status"`), `issue-not-found`, `issue-not-loaded` |
| Danh sách | `issue-row` + `data-issue-id`, `issue-row-closed` (tuỳ chọn), `inbox-empty` |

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
5. **Harness** (lỗi tải / lỗi tự cập nhật dùng `page.route`, không thêm endpoint): `seedIssues` nhận `state`/`status`; `ScriptedTranslator.hold()/release()`; `POST /__test__/translator/hold|release`, `POST /__test__/translate/start`; `/reset` thả lần gọi treo; `Harness.holdTranslations()`, `releaseTranslations()`, `startTranslation()`; cập nhật bảng endpoint trong `docs/architecture/testing-harness.md`.
5b. ✅ **Token** (đã làm, commit 867fb77 — đồng bộ từ Design System v4): sửa `apps/app/web/src/styles/tokens.json`: `--sidebar-width` 280px → 240px; thêm `--border-subtle` (#e6e8ed sáng / #23272f tối), `--topbar-h` 48px, `--control-h` 32px, kiểu chữ `.t-ui` 13px/20px/500; chạy `pnpm tokens`, kiểm `scripts/tokens/tokens-css.test.ts` xanh (cập nhật kỳ vọng của test nếu nó liệt kê token cố định). Không sửa `tokens.css` bằng tay. Orchestrator cập nhật Design System artifact song song.
6. **Web — app shell + khung:** shell (sidebar `app-sidebar`, `nav-inbox` + `aria-current`, thanh trên với trail / h1 / nhóm "Hiển thị", breakpoint 900px chỉ CSS) — AC-31, AC-32; router tối thiểu theo `location.pathname`, client API (fetch, lỗi, 404), tự tải lại 3 giây khi tab hiện, dừng khi ẩn (`visibilitychange`), dòng lỗi tự cập nhật; hàm định dạng giờ (hôm nay / khác ngày / khác năm); trang "Không tìm thấy trang". AC-28, AC-29, AC-30.
7. **Web — renderer markdown an toàn** theo ADR-0014 (thêm `react-markdown`, `remark-gfm`, `rehype-raw`, `rehype-sanitize`), một component dùng cho cả hai cột. AC-4, AC-5.
8. **Web — trang issue** theo design đã chốt ở mục UI: trail ở thanh trên, đầu trang (quy ước title), khối nội dung, nhãn trạng thái, các state, breakpoint 900px. AC-1…3, AC-6…18, AC-21, AC-25 (e2e).
8b. **Web — chế độ hiển thị:** nhóm "Hiển thị", `localStorage` (try/catch), chế độ vi + nút "Xem bản gốc" từng khối, tự mở khối chưa có bản Việt. AC-26, AC-27.
9. **Web — danh sách tối thiểu** ở `/` (hàng một dòng, rỗng căn giữa có icon; DTO thêm `ghUpdatedAt`). AC-19; smoke vẫn xanh.
10. **Docs:** bỏ dấu draft của thuật ngữ 008 đã làm, ADR-0013/0014 → Accepted sau review, ghi route `/issues/:id` cho 007 trong `docs/domain/bounded-contexts/notification.md`, cập nhật câu trạng thái trong `CLAUDE.md` (cần user đồng ý). `pnpm verify` xanh.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-01 | Spec draft 24 AC (19 e2e, 5 unit + harness). Đề xuất route `/issues/<encodeURIComponent(nodeId)>`, read model ghép context ở tầng query (ADR-0013 Proposed), render markdown an toàn + CSP + kiểm Host (ADR-0014 Proposed), danh sách tối thiểu ở `/`. Cập nhật `ubiquitous-language.md`, `context-map.md`, `bounded-contexts/{tracking,translation}.md` (draft 008). 7 câu hỏi mở |
| GATE 1 — trả lời câu hỏi | 2026-12-01 | User trả lời 7 câu: (1) danh sách tối thiểu ở `/`, không lọc project; (2) route node id, URL không chứa project; (3) react-markdown + remark-gfm + rehype-raw + rehype-sanitize; (4) kiểm Host (allowlist hằng số) + CSP ở 008, định hướng sau MVP chia sẻ chỉ xem + đăng nhập (`vision.md`); (5) không link comment; (6) giữ "Chưa dịch", kéo 011 lên M2 sau 007; (7) tự cập nhật 3s, dừng khi tab ẩn. Không đổi AC (AC-19 thành bắt buộc). Phát hiện: bảng `issue` một `project_id` → ghi vào 013 (roadmap) và `tracking.md`. Spec vẫn draft |
| GATE 1 | 2026-12-01 | User chuyển sang design = duyệt. Spec approved |
| 2 Design | 2026-12-01 | Designer (subagent opus, Design Artifact) vẽ 9 artboard trên canvas https://claude.ai/artifact/U2wjjYvEkbwZ93jMj1H9BJ (gắn GH Issue Translator Design System). User chốt: giữ breadcrumb "Inbox", meta "Cập nhật trên GitHub lúc…", dòng lỗi tự cập nhật (cần thêm AC); câu dưới "Chưa dịch" = "Nội dung này chưa được dịch.". Tạo agent `designer` và đưa vào bước 2 của `/feature`. Chờ user review canvas (GATE 2) |
| GATE 2 | 2026-12-01 | User duyệt design canvas version 7 (https://claude.ai/artifact/U2wjjYvEkbwZ93jMj1H9BJ); designer chạy 2 vòng (vòng 2 bằng agent `designer`). Mục UI ghi bố cục, token, copy, testid. Quyết định thêm: breadcrumb "Inbox" + "Cập nhật trên GitHub lúc …" (AC-25); chế độ Song song / Chỉ tiếng Việt nhớ trong localStorage dùng chung (AC-26); chế độ vi ẩn cột Nhật, nút "Xem bản gốc" từng khối, khối chưa có bản Việt tự mở (AC-27); dòng lỗi tự cập nhật (AC-28, dùng `page.route`); thêm AC-29 định dạng giờ, AC-30 đường lạ. AC-1, 6, 8–15, 18, 19 sửa theo copy đã chốt. E2E đặt `page.clock.setFixedTime` |
| GATE 2 (vòng 3, shell) | 2026-12-01 | User duyệt canvas version 8: app shell kiểu dashboard, kiểu Linear. Tên bộ tool "Bridge Tools", tool "Issue Translator"; nhiều tool chung một app/cổng ghi vào `vision.md` (chưa làm cơ chế đăng ký tool). Bỏ breadcrumb; sidebar `app-sidebar` + `nav-inbox` (`aria-current`), thanh trên có trail và nhóm "Hiển thị"; segmented, hộp đóng/lỗi không viền, đường chia `--border-subtle`, Inbox hàng một dòng, rỗng căn giữa. Token mới `--border-subtle`, `--topbar-h`, `--control-h`, `.t-ui`; `--sidebar-width` 240px (`design-tokens.md`, bước 5b). Sửa AC-13, AC-25; thêm AC-31 (shell), AC-32 (màn hẹp) |
| 3 Khoá hành vi | 2026-12-01 | e2e-writer viết 28 test (`e2e/specs/008-issue-page.spec.ts`), 28/28 đỏ vì thiếu tính năng (orchestrator tự chạy lại); harness thêm `translator/hold`/`release`, `translate/start`, `seedIssues` nhận `state`/`status`. Token đã đồng bộ từ Design System v4. GATE 3 user duyệt, `pnpm e2e:lock` |
| 4 Implement | 2026-12-01 | Hai lượt implementer: server (bước 1–5, 5 commit), UI (bước 6–9 + docs bước 10, 4 commit). Gói mới: react-markdown 10.1, remark-gfm 4.0, rehype-raw 7.0, rehype-sanitize 6.0. Lệch: tắt `htmlFlow` của micromark (HTML khối nuốt dòng sau → link AC-5 thành chữ thô; ghi vào ADR-0014), `allowImportingTsExtensions` cho web, vitest gom `apps/*/web/src`, lỗi tải danh sách `/` có hộp "Không tải được danh sách" + Thử lại (ngoài AC). Bundle > 500 kB (cảnh báo Vite) |
| 5 Verify | 2026-12-01 | Orchestrator chạy `pnpm verify`: typecheck sạch, unit 799/799, lock OK, e2e 29/29 |
| 6 Review | 2026-12-01 | Vòng 1 CHANGES_REQUESTED: must-fix comment HTML nhiều đoạn (do tắt `htmlFlow`) + 4 should-fix (parse lại mỗi 3s, N+1 danh sách, fetch không timeout, thiếu test tự cập nhật); user chọn sửa cả, kèm 2 lỗi UI orchestrator thấy qua ảnh chụp (nút "Xem bản gốc" lệch, khoảng trắng dọc). Vòng 2 APPROVE; user chọn sửa nit: ErrorBoundary quanh Markdown (orchestrator kiểm runtime: 6000 `<pre>` lồng → chỉ khối đó hiện chữ thô), ca biên `<!-->`, dọn dẹp. Nit vòng 1 không sửa: `<style>` hiện chữ CSS, scheme viết hoa, footnote GFM vỡ, title bản dịch cũ không mờ, style inline, Inbox cũng tự cập nhật 3s, `IssueListQuery` thiếu trong ubiquitous-language, ảnh tải thẳng lộ IP (CSP `img-src http: https:`) |
| 7 PR | 2026-12-01 | ADR-0013/0014 Accepted, CLAUDE.md cập nhật trạng thái, spec done, roadmap ✅ (user đồng ý). Push + PR |
