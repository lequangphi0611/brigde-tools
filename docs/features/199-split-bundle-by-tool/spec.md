# 199 — Tách phần tải lần đầu theo từng tool

- Trạng thái: done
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
2. **Sang tool khác:** bấm là sang; mỗi tool chỉ tải một lần (AC-2). Chậm thì trang cũ còn nguyên và có dòng "Đang tải trang…" (AC-3).
3. **Biết đã xong:** trang mới hiện, mục trong menu sáng theo.
4. **Tab mở từ trước lần deploy:** bấm sang tool chưa mở thì thấy "Không tải được trang"; bấm "Tải lại" là vào đúng trang vừa bấm (AC-4).
5. **Khi app tắt:** cùng trang lỗi đó, menu vẫn còn; bấm "Tải lại" lúc app chưa chạy thì được báo và không mất trang (AC-6).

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

**Tải đầu sau khi tách,** dựng thử đúng cấu hình ở D-1, D-2, D-7:

| Trang thuộc | JS hiện nay | JS sau khi tách | Nếu tách từng trang |
|---|---|---|---|
| Chỉ phần chung | 552 | **152** | 154 |
| `todo` | 552 | **196** | 198 |
| `slack-catchup` | 552 | **205** | 164 đến 179 |
| `worklog-assistant` | 552 | **252** | 163 đến 211 |
| `translator` | 552 | **320** | 157 đến 310; Inbox 287 |
| Quản trị | 552 | **200** | 162 đến 313 |
| Đăng nhập, tài khoản | 552 | **169** | 158 đến 164 |
| Số file JS toàn app | 1 | **15** | 57 |

CSS: một file 32 cho mọi trang, như hiện nay. Tách CSS theo tool thì còn 8 đến 17, xem D-7.

**Nén:** server hiện không nén, nên đường truyền chở 1.861 kB JS và 201 kB CSS chưa nén. Thử `compress()` của `hono/compress` trên file thật: phần chung 479 → 152 kB, file của todo 131 → 42 kB, CSS 201 → 32 kB; tốn 27, 7 và 5 ms cho một lần gửi. Font và file dưới 1 kB được giữ nguyên.

**Thời gian tới khi trang hiện** (Chromium, server giả trên cùng máy, chưa nén, CSS tách theo tool, trung vị 7 lần): `/todo` 243 → 160 ms, `/worklog-assistant/calendar` 221 → 156 ms, `/backlog` 233 → 171 ms. CPU chậm 4 lần: 636 → 546, 638 → 547, 619 → 573 ms.

**Điều đã kiểm bằng chạy thử trên bản sao:**

| Điều | Hệ quả |
|---|---|
| File JS cũ không còn thì server trả `index.html` với mã 200 (đường dự phòng SPA ở `apps/app/src/server/app.ts`) | Trình duyệt báo sai kiểu nội dung. Phải trả 404 (AC-8) |
| `lazyRouteComponent` của TanStack tự tải lại trang khi câu lỗi bắt đầu bằng "Failed to fetch dynamically imported module" (và câu tương đương của trình duyệt khác), rồi hiện "Something went wrong! / Show Error" | Phải bắt lỗi của `import()` và ném lỗi riêng (D-5) |
| Đã thử hàm bọc ở D-5: file mất thì hiện trang lỗi, 0 lần tự tải lại; app tắt rồi bấm "Tải lại" thì đứng yên; app chạy mà file vẫn hỏng thì tải lại đúng một lần rồi hiện lại trang lỗi; có bản mới thì vào đúng trang đã bấm | AC-4, AC-6 làm được |
| Trong lúc chờ, địa chỉ đã đổi, trang cũ còn trên màn, focus ở mục vừa bấm | Giữ nguyên (AC-3) |
| Trong lúc chờ, menu có hai mục mang `aria-current="page"`, vì `Link` tự đặt theo địa chỉ mới | Có sẵn từ trước với guard chậm. Không sửa ở story này |
| Lần tải đầu mà phần của tool về chậm: màn trắng, cả menu cũng chưa có | Giống hiện nay (trắng tới khi tải xong toàn bộ). Giữ nguyên |
| Người không được cấp tool mở thẳng trang của tool: thấy trang chưa được cấp quyền, không tải phần của tool | Guard chạy trước khi tải; không phải thêm gì (AC-7) |
| Bản thử: typecheck sạch, cả 1889 unit web xanh, không phải sửa test kiến trúc hiện có | Chỉ thêm luật, không đổi luật cũ |

## Quyết định
Orchestrator chốt sau khi hỏi cố vấn giải pháp; mọi điểm đều đảo lại được.

- **D-1. Tách ở mức tool, không ở mức trang.** Trong một tool không bao giờ phải chờ và không hỏng giữa chừng vì deploy; 15 file thay vì 57. Đổi lại một số trang tải nhiều hơn (Inbox thêm 33 kB, trang worklog thêm 40 đến 90 kB). Muốn xuống mức trang sau này thì chỉ sửa `pages.ts` và `routes.ts`.
- **D-2. `index.ts` và `tool.ts` giữ nguyên.** Mỗi tool có thêm `pages.ts`, lấy trang qua `index.ts` của feature và chỉ được tải bằng `import()`. Vì `index.ts` xuất cả trang lẫn hook badge, phải nói cho bộ dựng biết file đó không có tác dụng phụ: `build.rollupOptions.treeshake.moduleSideEffects` trả `false` cho `/features/*/index.ts`. **Thiếu dòng này thì phần chung là 303 kB thay vì 152**, và không có gì báo ngoài trần ở AC-9.
  - Điều kiện đúng: các `index.ts` đó chỉ gồm `export … from`. Đã kiểm cả 28 file, tất cả đạt. Test kiến trúc giữ luật này.
  - Bốn `pages.ts` ở `tools/`, một ở `app/admin`, một ở `app/identity`; hai file sau lấy thẳng file trang vì ở đó không có `features/`.
- **D-3. Route vẫn khai tĩnh.** `createRoute`, `validateSearch`, `beforeLoad` ở nguyên trong phần chung; chỉ `component` tải sau. Kiểu của link, param, search và mọi guard không đổi.
- **D-4. Không tải trước, và không bật `preload` của router.** `preload` chạy cả `beforeLoad`, trong đó `applyProjectLink` **đổi project đang xem** khi mới rê chuột. App chạy trên máy của mình hoặc LAN nên lợi ích của tải trước nhỏ.
- **D-5. Không tự tải lại, không `sessionStorage`.** File mất, app tắt hay mất mạng đều dẫn tới một trang lỗi, vì web không phân biệt chắc chắn được. Nút "Tải lại" hỏi `GET /api/health` trước: có trả lời mới tải lại trang, để không rơi vào trang lỗi của trình duyệt khi app còn tắt. Khớp luật "không tự tải lại" của 129.
- **D-6. Trang lỗi thay hẳn trang cũ**, nên `LeaveGuard` của trang cũ đã gỡ và trình duyệt không hỏi lần hai khi tải lại (AC-5).
- **D-7. Một file CSS cho cả app** (`build.cssCodeSplit: false`). Tách CSS thì thứ tự luật phụ thuộc thứ tự người dùng mở tool, và lớp gốc của `composes` bị chép vào nhiều file (đo được 64 luật lặp). Một file thì thứ tự cố định, và không có lỗi thiếu riêng file CSS. Giá là 15 đến 24 kB nén ở lần tải đầu; các lần sau lấy từ cache (AC-8).
- **D-8. Nén ở server** chỉ cho `/assets/*`. Không đặt cho `/api/*`: ở đó có luồng SSE của ADR-0037.

## Acceptance criteria
Chữ trong ngoặc kép là chữ chốt. "File của tool X" là file JS trong `/assets/` có tên bắt đầu bằng `tool-<thư mục>-` (`translator`, `worklog-assistant`, `todo`, `slack-catchup`, `admin`, `identity`); tên này là hợp đồng cho test. Test làm chậm hay chặn file bằng `page.route` trên `/assets/**`.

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

Scenario: AC-3 Chuyển trang chậm
  Given đang ở "/todo", file của worklog về sau 3 giây
  When bấm "Lịch worklog"
  Then trang cũ còn nguyên trên màn, không trắng, không nhảy
  And sau 400 ms có dòng "Đang tải trang…" mang role="status"; tới trang mới thì dòng này mất
  And chuyển trang xong trước 400 ms thì dòng này không hiện
  And focus vẫn ở mục vừa bấm
  When bấm "Memo" trước khi file worklog về
  Then trang mở ra là Memo, không có lúc nào hiện Lịch worklog
  Given file của tool đã có, nhưng API mà trang đích hỏi trước khi mở trả lời sau 3 giây
  When bấm "Backlog"
  Then dòng "Đang tải trang…" cũng hiện sau 400 ms
  And đổi bộ lọc hay mở panel issue trên cùng trang thì dòng này không hiện

Scenario: AC-4 Tab mở từ trước lần deploy
  Given tab đang ở "/todo", server đã sang bản khác, file cũ của worklog trả 404
  When bấm "Lịch worklog"
  Then menu còn nguyên, vùng nội dung báo "Không tải được trang" và "Có thể Bridge Tools vừa có bản mới, đang tắt hoặc mất mạng."
  And trình đọc màn hình được báo, không có câu tiếng Anh nào, trang không tự tải lại
  When bấm "Tải lại"
  Then trình duyệt tải lại một lần và "/worklog-assistant/calendar" mở ra

Scenario: AC-5 Rời trang có thay đổi chưa lưu
  Given đang sửa dở một bộ rule, file cũ của todo trả 404
  When bấm "Bảng việc" và chọn "Ở lại"
  Then vẫn ở trang bộ rule, thay đổi còn nguyên, không tải gì
  When bấm "Bảng việc", chọn "Rời trang, bỏ thay đổi", rồi bấm "Tải lại" ở trang lỗi
  Then "/todo" mở ra, trình duyệt không hỏi thêm lần nào

Scenario: AC-6 App đang tắt
  Given đang ở "/todo", mọi request tới server đều hỏng
  When bấm "Lịch worklog"
  Then thấy trang lỗi như AC-4
  When bấm "Tải lại"
  Then trang lỗi đứng yên và báo "Bridge Tools chưa trả lời. Hãy thử lại sau ít phút."
  And trong lúc hỏi server nút bị khoá; quá 10 giây coi như không trả lời
  When server chạy lại và bấm "Tải lại"
  Then Lịch worklog mở ra
  Given server trả lời nhưng file của tool vẫn hỏng
  When bấm "Tải lại"
  Then trang tải lại một lần rồi hiện lại trang lỗi, không lặp

Scenario: AC-7 Quyền và phần chạy ở mọi trang
  Given member chỉ có worklog-assistant
  When mở thẳng "/todo"
  Then thấy trang chưa được cấp quyền, địa chỉ giữ nguyên, không tải file của todo
  Given admin ở "/todo"; có issue chưa đọc, ngày thiếu giờ và hàng đợi đang tạm dừng
  Then chuông, ô project đang xem, số ngày thiếu, dấu tạm dừng và banner nhắc log work hiện như trước
  And file của translator và worklog-assistant không được tải

Scenario: AC-8 Server trả file tĩnh
  When xin một file không có dưới "/assets/"
  Then nhận 404, không phải index.html, kèm Cache-Control "no-store"
  When xin một file JS hoặc CSS có thật từ 1 kB trở lên, Accept-Encoding có gzip
  Then nhận 200 kèm Content-Encoding "gzip", Vary "Accept-Encoding", Cache-Control "public, max-age=31536000, immutable"; giải nén ra đúng nội dung file
  And không nhận gzip thì trả bản gốc, cùng Cache-Control
  And "/", "/index.html" và địa chỉ trang bất kỳ vẫn trả index.html kèm "no-cache" như 129 AC-12
  And "/api/events" không có Content-Encoding dù Accept-Encoding có gzip

Scenario: AC-9 Trần dung lượng
  When chạy "pnpm bundle:check"
  Then in một dòng JS cho phần chung, một dòng JS cho mỗi tool và một dòng CSS cho cả app
  And số của một tool là phần chung cộng mọi file mà pages.ts của tool kéo theo, qua cả import tĩnh lẫn import()
  And vượt trần bất kỳ dòng nào, hoặc dòng nào bằng 0, thì đỏ
  And có pages.ts mà không có trần, hoặc có trần mà không có pages.ts, thì đỏ và nêu tên tool
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-7 | e2e | e2e/specs/199-split-bundle-by-tool.spec.ts |
| AC-8 | unit | `apps/app/src/server/app.test.ts` |
| AC-9 | unit | `scripts/bundle/bundle-size.test.ts` |
| Luật D-2 | unit | `apps/app/web/src/architecture.test.ts` |

**Bỏ khỏi bản nháp đầu:** tải trước khi rê menu, tự tải lại, e2e so giao diện theo thứ tự mở tool (không còn cần khi chỉ có một file CSS).

**E2e đã khoá:** rà bằng tìm chuỗi (chặn request, `/assets`, `role="status"`, bấm menu), không đọc từng test: không thấy test nào phải đổi hay khoá lại; chỉ khoá thêm file 199. Chưa chạy. Chỗ có thể đỏ là test đọc DOM ngay sau khi bấm menu mà không chờ. Đỏ như vậy thì sửa code trước, không nới test.

## Rủi ro CSS
Một file CSS thì thứ tự luật cố định, nhưng **khác bản trước**, vì Vite ghép theo từng file JS (đã so: cùng bộ luật, khác thứ tự). Hai lớp cùng độ ưu tiên trên một phần tử có thể đổi bên thắng.

- **Đã đo:** trong 79 chuỗi lớp ghép qua `composes`, không cặp nào đặt cùng thuộc tính với giá trị khác nhau ở cùng độ ưu tiên. `tokens.css` và `base.css` vẫn đứng đầu file.
- **Chưa đo:** lớp ghép ngay trong JSX từ hai module (`TaskArrange`, `StickyCard`, `StickyEditForm`, `TaskSignals`, `ProviderBlock`, `SharedScopeBlock`).
- **Kiểm một lần khi implement:** so kiểu đã tính của mọi phần tử giữa bản trước và bản sau, cùng dữ liệu, ở 1280px và 800px, trên `/todo`, `/`, `/backlog`, trang issue, `/worklog-assistant/day`, `/worklog-assistant/rules`, `/slack-catchup/channels`, `/account/ai-key`, `/admin/ai-settings`, `/admin/projects`. Ghi kết quả vào Workflow log. Lệch thì sửa độ ưu tiên của lớp, không chỉnh thứ tự import.

## Tác động domain
- Thuật ngữ, aggregate, event, port, migration: không.
- **ADR cần viết:** không ADR riêng, vì quay lại được bằng cách đổi `import()` thành `import`. Implementer thêm mục "Bổ sung 199" vào ADR-0017 (D-1 … D-8), theo lối của 092 và 192, và cập nhật ADR-0074 (cách đo trần mới).

## UI
Bỏ canvas: dùng lại `PageLayout`, `PageMessage`, `Button`; designer soát trên màn thật.

- **Đang tải trang:** một dòng nhỏ nổi ở mép trên vùng nội dung, không đẩy bố cục, không che nút của trang cũ. Màn hẹp: trong thanh trên, bên trái chuông. Chữ "Đang tải trang…". testid `page-loading`. Hiện cho mọi lần chuyển sang **địa chỉ trang khác** kéo dài quá 400 ms; đổi search trên cùng trang thì không.
- **Không tải được trang:** `PageLayout` với `PageMessage`, `role="alert"`, chữ như AC-4, nút "Tải lại" (lúc đang hỏi server ghi "Đang kiểm tra…"). Câu báo của AC-6 nằm dưới nút, trong vùng `role="status"`. testid `page-load-failed`, `page-load-reload`, `page-load-no-reply`.
- **Focus:** ở lại mục menu vừa bấm, như hiện nay. Sau khi trình duyệt tải lại thì về đầu trang, như mọi lần tải lại.

## Hiệu năng
- **Cỡ và trần (kB nén):** trần mới là số đo lại trên bản cuối cộng khoảng 5%, không vượt bảng này.

  | Dòng | Trần |
  |---|---|
  | JS phần chung | 160 |
  | JS `todo` | 206 |
  | JS `slack-catchup` | 216 |
  | JS `worklog-assistant` | 265 |
  | JS `translator` | 337 |
  | JS `admin` | 210 |
  | JS `identity` | 178 |
  | CSS cả app | 34 (giữ nguyên) |

- **Request:** mở thẳng một trang thêm 3 đến 7 file JS, tải song song, cùng origin. Không thêm request `/api/*`, trừ một lần `GET /api/health` cho mỗi lần bấm "Tải lại". Lần mở sau lấy file từ cache của trình duyệt. Hệ ngoài: không.
- **CPU của server:** nén lại mỗi lần gửi, khoảng 27 ms cho file phần chung; trình duyệt chỉ xin một lần cho mỗi bản.
- **Gọi AI:** không.
- **Chờ quá 1 giây:** từ 400 ms có "Đang tải trang…", trang cũ và menu vẫn dùng được, bấm sang mục khác được (AC-3).

**Cách đo:** `bundle:check` dựng bản riêng có manifest ra thư mục tạm, không để manifest lọt vào `web/dist` (server sẽ phục vụ nó).
- **Dồn code sang file khác:** vẫn bị cộng, vì script đi theo mọi tầng import.
- **`import()` lồng trong tool: bị thấy.** Manifest ghi nó ở `dynamicImports`, script đi theo cả đường đó và cộng vào số của tool. Đã thử với bộ đọc markdown: chỉ theo import tĩnh thì translator là 215, theo cả hai thì 318.
- **`import()` trong phần chung: bị thấy.** Mọi đích không phải `pages.ts` cộng vào số phần chung.
- **Hệ quả:** story sau hoãn tải markdown thì số này không giảm. Khi đó phải sửa cách đo một cách công khai, kèm lý do.
- **Bị lọt:** worker của luồng đẩy (2,6 kB, không có trong manifest), font, và file tải bằng `fetch`. Chấp nhận.

## Ngoài phạm vi
Đề xuất cho story sau:
1. **Tải bộ đọc markdown khi mở issue:** translator từ 320 xuống 215 kB (đã đo). Để riêng vì panel issue cần trạng thái chờ và lỗi của nó.
2. **`zod` bản nhỏ ở phần chung:** bỏ hẳn `zod` thì phần chung giảm 26 kB (đã đo); bản nhỏ giảm ít hơn thế.
3. **Server phục vụ thêm file của bản cũ còn trong `releases/`:** bước kế nếu user thấy phiền vì phải bấm "Tải lại" sau deploy. Khi đó tab cũ đi tiếp được mà không gặp trang lỗi.

Cũng không làm: tải trước, tách CSS, khung xương cho từng trang, đổi tiêu đề tab theo trang, sửa hai mục menu cùng sáng trong lúc chờ.

## Câu hỏi mở
Không còn câu hỏi chặn. Chờ user xác nhận cuối chiến dịch: sau deploy phải bấm "Tải lại" (D-5); tách ở mức tool (D-1).

**Biết trước:** Todo còn việc gõ chưa gửi được thì trình duyệt vẫn hỏi khi bấm "Tải lại". Đó là câu hỏi có sẵn của hàng đợi gõ nhanh, sống ngoài trang, và đúng là đang giữ dữ liệu. Bấm "Huỷ" thì ở lại trang lỗi, vẫn bấm "Tải lại" được.

## Kế hoạch implement
Domain, application: không đổi. Mỗi bước một commit, app chạy được sau mỗi bước.

1. **HTTP:** nén, 404 và cache cho `/assets/` (AC-8). `apps/app/src/server/app.ts`.
2. **Web, `pages.ts`:** thêm sáu file; trang worklog theo ngày ghép với `DayLogDialog` bằng một component nhỏ ở mức tool. Test kiến trúc thêm hai luật: `features/*/index.ts` chỉ gồm `export … from`; `pages.ts` chỉ được tới bằng `import()`, từ `routes.ts` cùng thư mục. Bộ đọc import của test phải thấy cả `import()`, nếu không luật chiều import bị lọt.
3. **Web, tải sau:** hàm bọc `lazyRouteComponent` ở `shared/router/`, bắt mọi lỗi của `import()` và ném lỗi riêng; trang lỗi nối vào `RouteError` ở `app/router.tsx`, dùng lại hàm đọc `/api/health` của `app/new-version/`. `vite.config.ts`: `moduleSideEffects`, `cssCodeSplit: false`, tên file `tool-<thư mục>-` (AC-1, AC-2, AC-4 … AC-7).
4. **Web, dòng "Đang tải trang…"** ở `AppShell`: so địa chỉ đang tới với địa chỉ đã vào xong của router (AC-3).
5. **Trần:** `scripts/bundle/` theo AC-9, đo lại rồi đặt số.
6. **CSS:** so kiểu đã tính với bản trước (mục "Rủi ro CSS").
7. **Docs:** `apps/app/web/CLAUDE.md` (cấu trúc tool, thêm trang, thêm tool; file có trần độ dài), `docs/architecture/web-reference.md`, `docs/architecture/backend-reference.md`, `docs/architecture/testing-harness.md`, ADR-0017, ADR-0074.

## Thứ tự với story khác

| Story | File chung | Cách xếp |
|---|---|---|
| 197 (đang làm) | Không file nào: 197 chỉ sửa bên trong `tools/todo/features/board/` | Xong 197 rồi mới bắt đầu code 199, vì hai bên dùng chung cổng e2e và `web/dist` |
| 195 | Không file nào | Sau 199, như chiến dịch đã xếp |
| 196 | Không file nào phải sửa ở cả hai | **Sau 199.** Hook số việc nằm ở phần chung: đo thử kéo cả store và logic bảng vào thì phần chung tăng 12,6 kB, vượt trần 160. 196 phải tách phần nhẹ, hoặc nâng trần kèm lý do |

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Agent `analyst`: bản nháp đầu 11 AC, cỡ M; dựng thử và chạy thử trên bản sao; không migration, không ADR riêng, không thấy test đã khoá nào phải đổi (rà bằng tìm chuỗi, chưa chạy) |
| 1b Tư vấn | 2026-12-26 | advisor (solution): khuyên bản gọn kèm nén; quyết theo |
| 1c Sửa spec | 2026-12-26 | Agent `analyst`: còn 9 AC; dựng lại đúng cấu hình đã chốt, số JS như trước, 1889 unit web xanh trên bản thử |
| GATE 1, 2 | 2026-12-26 | Orchestrator duyệt theo quyền uỷ toàn bộ của user; bỏ canvas, soát trên màn thật |
| 3 Khoá hành vi | 2026-12-26 | Agent `e2e-writer`: 16 test đỏ vì thiếu tính năng, không đổi file khoá nào. GATE 3: orchestrator duyệt và khoá theo quyền uỷ của user |
| 4 Implement | 2026-12-26 | Đủ 7 bước. Trần đặt đúng bảng "Hiệu năng" (đo lại: phần chung 152,3; `admin` 200,3; `identity` 169,6; `slack-catchup` 205,6; `todo` 196,2; `translator` 320,6; `worklog-assistant` 252,5; CSS 32,0 kB nén) |
| 4b So CSS | 2026-12-26 | Kiểu đã tính của mọi phần tử (và `::before`/`::after`), bản trước và sau, cùng dữ liệu, 1280 và 800px, sáng và tối, 37 trạng thái trang (gồm menu dòng việc, menu sticky, sửa sticky): 34.030 phần tử, 0 khác biệt. Kiểm tĩnh các cặp luật bị đảo thứ tự: không cặp nào mà hai lớp chủ thể nằm chung được một phần tử (79 chuỗi `composes`, 5 cặp nối trong JSX); không phần tử nào đã mở khớp cả hai luật của một cặp. Không sửa CSS cũ |
| 5 Verify | 2026-12-26 | Orchestrator chạy lại: typecheck, 9370 unit, lock, migration, bundle xanh; e2e toàn bộ 1725/1725 (implementer chạy). Sau phần sửa theo review: 199, 129, 029 xanh 37/37; bộ e2e đầy đủ chạy lại cùng 195 |
| 5b Dùng thử | 2026-12-26 | Bỏ qua: không có việc mới cho người dùng, chỉ một dòng chờ và một trang lỗi, đã có e2e và soát màn |
| 5c Soát màn thật | 2026-12-26 | Designer soát: một `phải sửa` (dòng đang tải che banner ở màn hẹp), một `nên sửa` (nút lúc đang hỏi); đã sửa, orchestrator chụp lại 375 và 320: không còn che |
| 6 Review | 2026-12-26 | Độc lập: agent `reviewer` — một must-fix (tải lại nhầm trang khi đã rời trang lỗi), một should-fix (khung đổi trước trang mới). advisor (review): không điểm chặn, ba gợi ý docs đã làm |
| 6 Review vòng 2 | 2026-12-26 | Độc lập: agent `reviewer` — APPROVE; hai test hồi quy đã thêm vào file 199 và khoá lại theo quyền uỷ |
| 6b Có gì mới | 2026-12-26 | Agent `whats-new-writer`: hai note |
| 7 Đóng | 2026-12-26 | PR để cuối chiến dịch todo-plan |
