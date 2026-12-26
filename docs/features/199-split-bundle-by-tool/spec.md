# 199 — Tách phần tải lần đầu theo từng tool

- Trạng thái: draft
- Tool: platform (shell web, mọi tool)
- Context: không đụng bounded context nào
- Cần UI: có (hai trạng thái nhỏ: đang tải trang, không tải được trang)
- Cỡ: **M**, không tách

> **Nguồn:** `docs/product/roadmap.md` dòng 199 (user yêu cầu 2026-12-26); ADR-0074 ("Tách bundle theo tool là việc riêng"); ADR-0017 (shell, registry, chiều import); spec 129 (báo có bản mới).

## User story
Là người dùng app, tôi muốn mở trang nào thì chỉ tải phần chung và tool của trang đó, để trang hiện sớm hơn và app không chậm dần mỗi khi có thêm tool.

## Hành trình
**Vai:** mọi vai trong `docs/product/users.md`. App là việc phụ chen giữa giờ làm: mở ra, xong việc, đóng lại.

1. **Vào từ đâu:** mở app từ dấu trang, toast hoặc link. Trang hiện như cũ, chỉ sớm hơn (AC-1).
2. **Sang tool khác:** rê chuột tới mục menu thì phần của tool đó đã bắt đầu tải (AC-3); bấm là sang. Tải chậm thì trang cũ còn nguyên và có dòng "Đang tải trang…" (AC-4).
3. **Biết đã xong:** trang mới hiện, mục trong menu sáng theo.
4. **Tab mở từ trước lần deploy:** bấm sang tool chưa mở thì app tự tải lại vào đúng trang vừa bấm (AC-5).
5. **Khi lỗi:** app đang tắt thì thấy trang báo lỗi có nút "Thử lại", menu vẫn còn (AC-7).

## Hiện trạng và số đo
Đo ngày 2026-12-26 trên bản sao tại commit `f3963adc`, ngoài cây làm việc. Số là kB nén gzip, 1 kB = 1000 byte, trừ khi ghi khác.

**Phần nặng nhất của file JS duy nhất hiện nay (552,4 kB nén, 1.861 kB chưa nén).** Tỉ lệ theo mã nguồn trước khi rút gọn:

| Phần | Tỉ lệ |
|---|---|
| Bộ đọc markdown và HTML thô (`react-markdown`, `rehype-raw`, `parse5`…), chỉ trang issue của translator dùng | 29,8%, riêng `parse5` 8,4% |
| `worklog-assistant` | 15,4% |
| `translator` | 10,0% |
| `slack-catchup` | 7,6% |
| `zod` | 6,4% |
| `todo` | 6,3% |
| `app/admin` | 4,7% |
| `react-dom`, TanStack Query, TanStack Router | mỗi thứ 3,4 đến 3,6% |

App không có thư viện soạn thảo nào.

**Tải đầu sau khi tách (JS), đã dựng thử:**

| Trang thuộc | Hiện nay | Tách theo tool, gộp cả `index.ts` (T) | **Tách theo tool, trang ra khỏi `index.ts` (chọn)** | Tách từng trang (P) |
|---|---|---|---|---|
| Chỉ phần chung | 552 | 152 | **152** | 154 |
| `todo` | 552 | 196 | **196** | 198 |
| `slack-catchup` | 552 | 205 | **205** | 164 đến 179 |
| `worklog-assistant` | 552 | 253 | **252** | 163 đến 211 |
| `translator` | 552 | 322 | **320** | 157 đến 310; Inbox 287 |
| Quản trị | 552 | 336 | **199** | 162 đến 313 |
| Đăng nhập, tài khoản | 552 | 169 | **169** | 158 đến 164 |
| Số file JS toàn app | 1 | 15 | **15** | 57 |

CSS: hiện 32,1 cho mọi trang; sau khi tách là 8,3 đến 16,5 tuỳ tool.

**Thời gian tới khi trang hiện** (Chromium, server giả trên cùng máy, trung vị 7 lần): `/todo` 243 → 160 ms, `/worklog-assistant/calendar` 221 → 156 ms, `/backlog` 233 → 171 ms. CPU chậm 4 lần: 636 → 546, 638 → 547, 619 → 573 ms.

**Điều đã kiểm bằng chạy thử trên bản sao:**

| Điều | Hệ quả |
|---|---|
| File JS cũ không còn thì server trả `index.html` với mã 200 (đường dự phòng SPA ở `apps/app/src/server/app.ts`) | Trình duyệt báo sai kiểu nội dung. Phải trả 404 (AC-10) |
| `lazyRouteComponent` của TanStack tự tải lại trang một lần, nhưng chỉ khi nhận ra câu lỗi của JS. Thiếu file CSS thì câu lỗi khác, người dùng thấy "Something went wrong! / Show Error" và không có lối đi tiếp | Phải tự bọc, không dựa vào mặc định (AC-5, AC-7) |
| App tắt lúc bấm: cũng là "Something went wrong!" | Như trên |
| Trong Chromium, tải hỏng rồi tải lại cùng địa chỉ thì được | "Thử lại" không cần tải lại cả trang |
| Trong lúc chờ, địa chỉ đã đổi, trang cũ còn trên màn, focus ở mục vừa bấm; menu có **hai** mục mang `aria-current="page"` | `Link` tự đặt thuộc tính này theo địa chỉ mới. Trước đây chỉ lóe rất ngắn, nay phải sửa (AC-4) |
| Lần tải đầu mà phần của tool về chậm: màn trắng hoàn toàn, cả menu cũng chưa có | Giống hiện nay (trắng tới khi tải xong 1.861 kB). Giữ nguyên |
| Người không được cấp tool mở thẳng trang của tool: thấy trang chưa được cấp quyền, không tải phần của tool | Guard ở `beforeLoad` chạy trước khi tải; không phải thêm gì (AC-8) |
| Bản thử: typecheck sạch; unit web 1888 trên 1889 xanh, chỉ đỏ luật "feature chỉ import qua `index.ts`" | Phải đổi luật đó, xem D-2 |
| Server **không nén** và không cho biết asset cache được bao lâu | Trên dây thật là 1.861 kB, không phải 552. AC-10 thêm cache; nén để story khác |

## Quyết định
Người điều phối được uỷ toàn quyền; mọi điểm dưới đây đảo lại được.

- **D-1. Tách ở mức tool, không ở mức trang.** Trong một tool không bao giờ phải chờ và không thể hỏng giữa chừng vì deploy; 15 file thay vì 57. Đổi lại một số trang tải nhiều hơn mức P (Inbox thêm 33 kB, trang worklog thêm 40 đến 90 kB). Muốn xuống mức trang sau này thì chỉ sửa `pages.ts`.
- **D-2. `index.ts` của feature không xuất trang nữa.** Mỗi tool có `pages.ts`, là nơi duy nhất import component trang và chỉ được tải bằng `import()`. `tool.ts` và `routes.ts` vẫn import qua `index.ts` như cũ (badge, chuông, ô project, banner, hàm guard). Phần đó nhẹ: phần chung chỉ có 36 kB mã nguồn chưa rút gọn của translator và 19 kB của worklog. Cách này cũng kéo khu Quản trị từ 336 xuống 199 kB, vì `CloseRuleDialog` không còn kéo theo cả wizard thêm project. Test kiến trúc giữ luật này, kể cả với `import()`.
- **D-3. Route vẫn khai tĩnh.** `createRoute`, `validateSearch`, `beforeLoad` ở nguyên trong phần chung; chỉ `component` là tải sau, qua `lazyRouteComponent`. Kiểu của link, param, search và mọi guard không đổi.
- **D-4. Không bật `preload` của router.** Nó chạy cả `beforeLoad`, trong đó `applyProjectLink` **đổi project đang xem**. Rê chuột chỉ gọi hàm tải file của tool, qua trường mới `loadPages` ở `ToolDefinition`.
- **D-5. Mất file vì có bản mới thì tự tải lại trang, một lần.** 129 cấm tự tải lại khi người dùng đang làm dở. Ở đây họ đã chủ động rời trang và đã qua câu hỏi "Rời trang khi chưa lưu?". Gợi ý "Có bản mới" của 129 giữ nguyên cho người chưa bấm đi đâu. Cách khác, hiện nút "Tải lại", bắt bấm thêm một lần mà kết quả như nhau.
- **D-6. Tải lại từ trang báo lỗi, không từ trang cũ.** Trang cũ còn trên màn trong lúc chờ và `LeaveGuard` còn bắt `beforeunload`, nên tải lại ngay sẽ bị trình duyệt hỏi lần hai; bấm "Huỷ" là kẹt. Trang báo lỗi thay trang cũ trước rồi mới tải lại.
- **D-7. CSS tách theo tool (mặc định của Vite).** Rủi ro và cách kiểm ở mục riêng bên dưới.
- **D-8. Không làm trong story này:** tải bộ đọc markdown khi mở issue, thay `zod` bằng bản nhỏ, nén ở server. Số đo ở "Ngoài phạm vi".

## Acceptance criteria
Chữ trong ngoặc kép là chữ chốt. "File của tool X" là file JS trong `/assets/` có tên bắt đầu bằng `tool-<id>-` (`translator`, `worklog-assistant`, `todo`, `slack-catchup`, `admin`, `account`); tên này là hợp đồng cho test. Test làm chậm, chặn hay xoá file bằng `page.route` trên `/assets/**`.

```gherkin
Scenario: AC-1 Mở thẳng một trang
  Given admin đã đăng nhập, trình duyệt chưa có gì trong cache
  When mở thẳng "/todo"
  Then bảng việc hiện và dùng được
  And có tải file của todo, không tải file của tool nào khác, cả sau khi trang đã yên
  And điều tương tự đúng với "/backlog", "/worklog-assistant/day", "/slack-catchup", "/admin/invites", "/account"

Scenario: AC-2 Mỗi tool chỉ tải một lần
  Given đang ở "/todo"
  When bấm "Lịch worklog", rồi "Bộ rule log work", rồi quay lại "/todo"
  Then file của worklog-assistant được tải đúng một lần, ở lần bấm đầu
  And đi giữa hai trang của cùng tool và quay lại todo không tải thêm file JS hay CSS nào

Scenario: AC-3 Tải trước khi bấm
  Given đang ở "/todo", chưa mở worklog
  When rê chuột tới "Lịch worklog", hoặc đưa focus bàn phím tới đó
  Then file của worklog-assistant được tải
  And không có request "/api/*" nào phát sinh vì việc rê hay focus, địa chỉ không đổi
  And tải trước bị hỏng thì không hiện gì, trang không tải lại; bấm vào vẫn thử lại từ đầu

Scenario: AC-4 Tải chậm
  Given đang ở "/todo", file của worklog về sau 3 giây
  When bấm "Lịch worklog"
  Then trang cũ còn nguyên trên màn, không trắng, không nhảy
  And sau 400 ms có dòng "Đang tải trang…" mang role="status"; tải xong trước 400 ms thì dòng này không hiện
  And trong lúc chờ menu chỉ có một mục aria-current, là mục của trang còn trên màn
  And focus vẫn ở mục vừa bấm
  When bấm "Memo" trước khi file worklog về
  Then trang mở ra là Memo, không có lúc nào hiện Lịch worklog
  And tới trang mới thì dòng "Đang tải trang…" mất

Scenario: AC-5 Tab mở từ trước lần deploy
  Given tab đang ở "/todo", server đã sang bản khác, file cũ của worklog trả 404
  When bấm "Lịch worklog"
  Then trình duyệt tải lại đúng một lần và "/worklog-assistant/calendar" mở ra bằng bản mới
  And không có câu tiếng Anh nào hiện ra, không cần bấm thêm
  And kết quả như vậy khi chỉ file CSS của tool bị mất

Scenario: AC-6 Rời trang có thay đổi chưa lưu, gặp bản mới
  Given đang sửa dở một bộ rule, file cũ của todo trả 404
  When bấm "Bảng việc" và chọn "Rời trang, bỏ thay đổi"
  Then trang tải lại vào "/todo", trình duyệt không hỏi thêm lần nào
  When làm lại và chọn "Ở lại"
  Then vẫn ở trang bộ rule, thay đổi còn nguyên, không tải lại

Scenario: AC-7 App đang tắt hoặc mất mạng
  Given đang ở "/todo", mọi request tới server đều hỏng
  When bấm "Lịch worklog"
  Then menu còn nguyên, vùng nội dung báo "Không tải được trang" và "Có thể do mất mạng hoặc Bridge Tools đang tắt. Hãy thử lại sau ít phút."
  And trình đọc màn hình được báo, trang không tự tải lại
  When server chạy lại và bấm "Thử lại"
  Then Lịch worklog mở ra, không tải lại cả trang
  Given server trả lời nhưng file của tool vẫn hỏng sau lần tự tải lại
  Then trang báo lỗi trên hiện ra và đứng yên, không tải lại liên tục

Scenario: AC-8 Quyền và phần chạy ở mọi trang
  Given member chỉ có worklog-assistant
  When mở thẳng "/todo"
  Then thấy trang chưa được cấp quyền, địa chỉ giữ nguyên, không tải file của todo
  Given admin ở "/todo"; có issue chưa đọc, ngày thiếu giờ và hàng đợi đang tạm dừng
  Then chuông, ô project đang xem, số ngày thiếu, dấu tạm dừng và banner nhắc log work hiện như trước
  And file của translator và worklog-assistant không được tải

Scenario: AC-9 Giao diện không phụ thuộc thứ tự mở
  Given dữ liệu cố định, cửa sổ 1280px và 800px
  When mở thẳng một trang, rồi mở lại trang đó sau khi đã đi qua mọi tool khác trong cùng tab
  Then kiểu đã tính của mọi phần tử trong vùng nội dung và menu giống hệt nhau
  And đúng với "/todo", "/backlog", "/worklog-assistant/rules", "/account/ai-key", "/admin/ai-settings", "/admin/projects"

Scenario: AC-10 Server trả file tĩnh
  When xin một file không có dưới "/assets/"
  Then nhận 404, không phải index.html, kèm Cache-Control "no-store"
  When xin một file có thật dưới "/assets/"
  Then nhận 200 kèm Cache-Control "public, max-age=31536000, immutable"
  And "/", "/index.html" và địa chỉ trang bất kỳ vẫn trả index.html kèm "no-cache" như 129 AC-12

Scenario: AC-11 Trần dung lượng theo từng tool
  When chạy "pnpm bundle:check"
  Then in một dòng cho phần chung và một dòng cho mỗi tool, mỗi dòng gồm JS và CSS
  And số của một tool là phần chung cộng mọi file mà trang của tool đó kéo theo, tính hết các tầng import
  And vượt trần bất kỳ dòng nào thì đỏ
  And có file tải sau mà không thuộc danh sách tool hay danh sách ngoại lệ đã khai thì đỏ
  And tool có trong registry mà không có trần thì đỏ
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-5 | e2e | e2e/specs/199-split-bundle-by-tool.spec.ts |
| AC-6, AC-7 | e2e; luật "tải lại hay báo lỗi, chỉ một lần" thêm unit | như trên; unit cạnh hàm bọc trong `apps/app/web/src/shared/router/` |
| AC-8 | e2e | như trên |
| AC-9 | e2e | như trên |
| AC-10 | unit | `apps/app/src/server/app.test.ts` |
| AC-11 | unit | `scripts/bundle/bundle-size.test.ts` |
| Luật D-2 | unit | `apps/app/web/src/architecture.test.ts` |

**E2e đã khoá:** rà bằng tìm chuỗi (chặn request, `/assets`, `aria-current`, `role="status"`, bấm menu), không đọc từng test: không thấy test nào phải đổi hay khoá lại; chỉ khoá thêm file 199. Chưa chạy. Chỗ có thể đỏ vì trang tới chậm hơn một nhịp: test đọc DOM ngay sau khi bấm menu mà không chờ. Đỏ như vậy thì sửa code trước, không nới test. 129 AC-3 (không tự tải lại khi sang "Tài khoản") vẫn đúng vì ở đó file không mất. Unit phải đổi: `architecture.test.ts` (luật D-2), `bundle-size.test.ts`.

## Rủi ro CSS (AC-9)
Tách CSS thì thứ tự nạp phụ thuộc thứ tự người dùng mở tool, và hai lớp cùng độ ưu tiên thì file nạp sau thắng.

- **Đã đo:** các file có `composes … from` làm lớp gốc (`TextControl`, `Button`, `AiKeyForm`) bị chép vào CSS của nhiều tool, thành 64 luật lặp. Đã so mọi chuỗi lớp ghép trong bản build (79 chuỗi): **không cặp nào đặt cùng thuộc tính với giá trị khác nhau** ở cùng độ ưu tiên, nên đổi thứ tự không đổi kết quả. Code cũ đã giữ luật này, xem chú thích đầu `TextControl.module.css`.
- **Chưa đo:** lớp ghép ngay trong JSX từ hai module (`TaskArrange`, `StickyCard`, `StickyEditForm`, `TaskSignals`, `ProviderBlock`, `SharedScopeBlock`). Chúng cùng nằm trong CSS của một tool nên không đổi theo lượt mở, nhưng có thể lệch một lần so với bản trước.
- **Kiểm:** AC-9 bắt lệch theo thứ tự mở. Lệch so với bản trước thì implementer so kiểu đã tính của các trang ở AC-9 giữa bản trước và bản sau, một lần, rồi `designer` soát màn thật.
- `tokens.css` và `base.css` vẫn nằm trong CSS phần chung, nạp đầu tiên.
- **Đường lui:** `build.cssCodeSplit: false` trả về một file CSS 32 kB cho mọi trang. Đã thử: JS không đổi, nhưng thứ tự luật vẫn khác bản trước, nên không tự nó xoá được rủi ro.

## Tác động domain
- Thuật ngữ, aggregate, event, port, migration: không.
- **ADR cần viết:** không ADR riêng, vì quay lại được bằng cách đổi `import()` thành `import`. Implementer thêm mục "Bổ sung 199" vào ADR-0017 (D-1 … D-6), theo lối của 092 và 192, và cập nhật ADR-0074 (cách đo trần mới).

## UI
Không cần canvas: dùng lại `PageLayout`, `PageMessage`, `Button`; designer soát trên màn thật.

- **Đang tải trang:** một dòng nhỏ nổi ở mép trên vùng nội dung, không đẩy bố cục, không che nút của trang cũ. Màn hẹp: ngay dưới thanh trên. Chữ "Đang tải trang…". testid `page-loading`. Chỉ hiện khi đang chờ file của tool, không hiện khi chờ API.
- **Không tải được trang:** `PageLayout` với `PageMessage`, `role="alert"`, tiêu đề "Không tải được trang", đoạn chữ như AC-7, nút "Thử lại". testid `page-load-failed`, `page-load-retry`.
- **Đang tự tải lại vì có bản mới:** cùng khung, tiêu đề "Đang mở bản mới…", nút "Tải lại" phòng khi trình duyệt hỏi và người dùng bấm "Huỷ" (Todo còn việc gõ chưa gửi). testid `page-reloading`.
- **Focus:** ở lại mục menu vừa bấm, như hiện nay. Sau khi trình duyệt tải lại thì về đầu trang, như mọi lần tải lại.

## Hiệu năng
- **Cỡ và trần:** số đo ở "Hiện trạng". Trần mới = đo lại trên bản cuối cộng khoảng 5%, không vượt bảng này (kB nén):

  | Dòng | JS | CSS |
  |---|---|---|
  | Phần chung | 160 | 7 |
  | `todo` | 206 | 13 |
  | `slack-catchup` | 216 | 12 |
  | `worklog-assistant` | 265 | 18 |
  | `translator` | 337 | 17 |
  | Quản trị | 210 | 13 |
  | Đăng nhập, tài khoản | 178 | 9 |

- **Request:** mở thẳng một trang thêm 3 đến 8 file JS và 2 đến 5 file CSS, tải song song, cùng origin. Không thêm request `/api/*`, trừ một lần `GET /api/health` khi tải hỏng. Hệ ngoài: không.
- **Gọi AI:** không.
- **Chờ quá 1 giây:** từ 400 ms có "Đang tải trang…", trang cũ và menu vẫn dùng được, bấm sang mục khác được (AC-4).

**Cách đo để không lách được:** `bundle:check` dựng bản riêng có manifest ra thư mục tạm, không để manifest lọt vào `web/dist` (server sẽ phục vụ nó). Từ phần chung và `pages.ts` của từng tool, cộng hết file kéo theo qua import tĩnh. Dồn code sang file khác vẫn bị cộng; đẩy sang một `import()` mới thì phải khai vào danh sách ngoại lệ kèm lý do. Worker của luồng đẩy là ngoại lệ đầu tiên.

## Ngoài phạm vi
Đề xuất ba story nhỏ, theo thứ tự lợi:
1. **Server nén file tĩnh.** Đường truyền thật đang chở bản chưa nén: `/todo` sau khi tách vẫn là 613 kB thay vì 196. `serveStatic` có sẵn tuỳ chọn `precompressed` (đọc mã thư viện, chưa thử). Lợi nhất cho member vào qua LAN.
2. **Tải bộ đọc markdown khi mở issue:** translator từ 320 xuống 215 kB (đã đo). Để riêng vì panel issue cần trạng thái chờ và lỗi của nó.
3. **`zod` bản nhỏ ở phần chung:** bỏ hẳn `zod` thì phần chung giảm 26 kB (đã đo); bản nhỏ giảm ít hơn thế.

Cũng không làm: tải sẵn mọi tool lúc rảnh, giữ file của bản cũ sau deploy, khung xương cho từng trang, đổi tiêu đề tab theo trang.

## Câu hỏi mở
Không còn câu hỏi chặn. Đã tự quyết, chờ user xác nhận cuối chiến dịch: tự tải lại khi có bản mới (D-5); mức tool thay vì mức trang (D-1).

**Cần kiểm chứng khi triển khai:** Edge trên Windows xử lý file hỏng rồi "Thử lại" như Chromium (cùng nhân, chưa thử); Firefox có thể nhớ lần tải hỏng, khi đó "Thử lại" vẫn báo lỗi và người dùng phải F5.

## Kế hoạch implement
Domain, application: không đổi. Mỗi bước một commit, app chạy được sau mỗi bước.

1. **HTTP:** 404 cho file không có dưới `/assets/`, cache dài cho file có thật (AC-10). `apps/app/src/server/app.ts`.
2. **Web, ranh giới:** thêm `pages.ts` cho bốn tool, `app/admin`, `app/identity`; bỏ trang khỏi `index.ts`, feature nào `index.ts` rỗng thì xoá file. Trang worklog theo ngày ghép với `DayLogDialog` bằng một component nhỏ ở mức tool. Đổi `architecture.test.ts`: `pages.ts` được import thẳng file trang; chỉ `pages.ts` được làm vậy; chỉ được tới `pages.ts` bằng `import()`; bộ đọc import của test phải thấy cả `import()`. Bước này còn import tĩnh, chưa đổi hành vi.
3. **Web, tải sau:** hàm bọc `lazyRouteComponent` ở `shared/router/`: lỗi thì hỏi `/api/health`, có trả lời và chưa tự tải lại cho địa chỉ này thì báo "cần tải lại", không thì báo "không tải được"; dấu "đã tự tải lại" ở `sessionStorage`, xoá khi tải được hoặc khi bấm "Thử lại". Hai trang trạng thái nối vào `RouteError` ở `app/router.tsx`. Đặt tên file `tool-<id>-` trong `vite.config.ts` (AC-1, AC-2, AC-5 … AC-8).
4. **Web, menu:** `loadPages` ở `ToolDefinition`, gọi khi rê hoặc focus, nuốt lỗi; dòng "Đang tải trang…"; `aria-current` chỉ theo trang đã vào xong (AC-3, AC-4).
5. **Trần:** `scripts/bundle/` theo AC-11, đo lại rồi đặt số.
6. **CSS:** so kiểu đã tính với bản trước, chạy AC-9 (mục "Rủi ro CSS").
7. **Docs:** `apps/app/web/CLAUDE.md` (cấu trúc tool, thêm trang, thêm tool, ngoại lệ `sessionStorage`, luật hai lớp cùng phần tử không đặt cùng thuộc tính; file có trần độ dài), `docs/architecture/web-reference.md`, `docs/architecture/backend-reference.md`, `docs/architecture/testing-harness.md`, ADR-0017, ADR-0074.

## Thứ tự với story khác

| Story | File chung | Cách xếp |
|---|---|---|
| 197 (đang làm) | Không file nào: 197 chỉ sửa bên trong `tools/todo/features/board/` | Xong 197 rồi mới bắt đầu code 199, vì hai bên dùng chung cổng e2e và `web/dist` |
| 195 | Không file nào | Sau 199, như chiến dịch đã xếp |
| 196 | `tools/todo/tool.ts`, `features/board/index.ts` | **Sau 199.** Hook số việc phải xuất qua `index.ts` và nằm ở phần chung: đo thử kéo cả store và logic bảng vào thì phần chung tăng 12,6 kB, vượt trần 160. 196 phải tách phần nhẹ, hoặc nâng trần kèm lý do |

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Agent `analyst`: 11 AC, cỡ M; dựng thử và chạy thử trên bản sao; không migration, không ADR riêng, không test đã khoá nào phải đổi (rà bằng tìm chuỗi, chưa chạy). Không còn câu hỏi chặn |
