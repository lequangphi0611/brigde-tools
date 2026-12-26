# ADR-0017: Shell nhiều tool cho web: tool registry, TanStack Router + Query, cấu trúc `tools/*/features`, quyền read/write theo route

- Trạng thái: Accepted (2026-12-02, user duyệt; triển khai trong cùng PR, trước 011); mục "Bổ sung 092" Accepted (2026-12-12, implement 092)
- Ngày: 2026-12-02
- Liên quan: ADR-0013 (read model `queries/`), ADR-0014 (markdown không tin cậy, CSP, kiểm Host, định hướng auth), ADR-0005 (toast mở `/issues/<id>`), story 008 (app shell "Bridge Tools"), 011, 009, 022, 013, 010, 006b
- Quy ước viết code đi kèm: `apps/app/web/CLAUDE.md` (web), `apps/app/src/CLAUDE.md` (backend)

## Bối cảnh
- Hiện trạng web (sau 008): 3 trang, ~540 dòng TSX, router tự viết (`lib/route.ts`: `/` và `/issues/:id`), polling tự viết (`use-polled` + `poll-scheduler`), một file `app.css` toàn cục, component để chung trong `components/`. Vitest chỉ test `.ts` thuần; component được kiểm bằng e2e.
- Định hướng của user (2026-12-02):
  1. "Bridge Tools" là **một shell chạy nhiều tool**. Issue Translator là tool đầu tiên.
  2. Sau này có **auth và chia sẻ**: user share cho người khác (cùng công ty, qua **mạng LAN**) quyền dùng N tool cụ thể. Riêng tool dịch board, người được share **chỉ xem**, và **chỉ xem các project user chọn**.
- Các story UI sắp tới cần những thứ router tay hiện tại làm vụng: 022 (chưa có project thì `/` chuyển sang onboarding: redirect có điều kiện), 013 (wizard nhiều bước), 010 (lọc Inbox: search params có kiểu), 011/006b/012 (hành động ghi, cần làm mới dữ liệu sau khi ghi).
- E2E khoá hợp đồng bằng `data-testid`, URL trang (`/`, `/issues/<encodeURIComponent(id)>`) và URL API (`e2e/specs/008-issue-page.spec.ts` gọi `/api/issues/...` và `page.route("**/api/issues/**")`). Không spec nào dựa vào class CSS.
- Tra cứu phiên bản (npm, 2026-12-02): `@tanstack/react-router` 1.170.x (peer `react >=18`), `@tanstack/react-query` 5.108.x (peer `react ^18 || ^19`), `react-router` 8.5.x (**peer `react >=19.2.7`**). Dự án đang dùng React 18.3.

## Các lựa chọn

### Router
1. **Giữ router tay.** Không thêm dependency, nhưng phải tự viết redirect, guard, route lồng, search params có kiểu và khai báo quyền. Chi phí tăng theo từng story.
2. **React Router 8.** Phổ biến. Thế mạnh là framework mode/SSR, dự án không dùng. Bắt buộc nâng React 19 trước (thêm một đợt nâng cấp có rủi ro, lại trùng lúc refactor).
3. **TanStack Router (code-based).** Params và search có kiểu, validate search bằng `zod` (đã có trong dự án), `beforeLoad` cho redirect/guard, route lồng làm layout. Code-based (không dùng plugin file-based, không sinh file) để mỗi tool tự export cây route của nó.

### Lấy dữ liệu
a. **Giữ `use-polled`.** Ngữ nghĩa đang được e2e khoá (lần đầu lỗi → `error` + thử lại; lỗi nền giữ dữ liệu + `refreshError`; 404 nền → `not_found`; dừng khi tab ẩn). Nhưng chưa có mutation và invalidate.
b. **TanStack Query.** `refetchInterval`, tạm dừng khi tab ẩn, `structuralSharing` (giữ tham chiếu khi dữ liệu không đổi), `useMutation` + `invalidateQueries` cho 011/006b/012. Ngữ nghĩa `Polled` được dựng lại bằng một hook adapter mỏng.

### Cấu trúc thư mục
- x. **Atomic design toàn app** (atoms/molecules/organisms). Chia theo kích thước, code của một tính năng bị rải nhiều thư mục, hay phải tranh luận một component thuộc tầng nào.
- y. **Theo tool, rồi theo feature** (gần Feature-Sliced Design). Atomic chỉ còn là cách nghĩ bên trong `shared/ui`.

### CSS
- p. Giữ một `app.css` toàn cục (BEM). Nhiều tool thì dễ trùng tên class, khó biết class nào còn dùng.
- q. **CSS Modules** (`*.module.css`, Vite hỗ trợ sẵn, build ra file `.css` nên CSP `style-src 'self'` vẫn đúng). Lớp kiểu chữ `.t-*`, reset và token vẫn toàn cục.

### Quyền (chuẩn bị cho auth, chưa làm auth)
- m. Kiểm quyền theo tiền tố URL (`/api/translator/*`). Phải đổi `/api/issues` → vỡ spec 008 đã khoá.
- n. **Mỗi route API khai báo metadata `{ tool, access: "read" | "write" }`.** Middleware authz sau này đọc metadata, không đổi URL. Phạm vi project (viewer chỉ xem project được chọn) do tầng `queries/` lọc theo tham số phạm vi.

## Quyết định (đề xuất)
Chọn **3 + b + y + q + n**.

### Web
```
apps/app/web/src/
  main.tsx
  app/                     # khởi tạo: router, QueryClient, Shell, tool registry, (sau này) auth context
    router.tsx
    tool-registry.ts
    shell/
  tools/
    translator/            # tool Issue Translator
      tool.ts              # khai báo: id, tên, icon, mục menu, cây route
      features/
        inbox/
        issue-reader/
        (queue/ status/ onboarding/ … theo story)
      shared/              # dùng chung giữa các feature của riêng tool này (nếu có)
  shared/
    ui/                    # primitive bám design system: Button, StatusBadge, Notice, Segmented, Skeleton, Icon, Markdown…
    api/                   # getJson/FetchResult, query client helper
    lib/                   # hàm thuần dùng chung (format-time…)
  styles/                  # tokens.json → tokens.css (sinh), base.css (reset + .t-*)
```
- Chiều import: `app → tools → shared`. `tools/<a>` không import `tools/<b>`. Feature chỉ import feature khác qua `index.ts` của feature đó. Chi tiết quy tắc component: `apps/app/web/CLAUDE.md`.
- **Tool registry:** mỗi tool export `ToolDefinition { id, name, icon, nav: NavItem[], routes, actions }`. Shell dựng sidebar từ registry. Sau này lọc theo quyền của người đang xem. Thêm tool = thêm thư mục `tools/<id>/` + một dòng trong `tool-registry.ts`. Tool hệ thống `admin` (058, ADR-0032; `ToolDefinition.system`) là ngoại lệ có tên: nó thuộc nền tảng nên sống ở `app/admin/` (như `app/identity/`), không ở `tools/`, nhưng vẫn là một dòng trong `tool-registry.ts` và gọi `requireTool("admin")`.
- **Router:** TanStack Router code-based. Route gốc giữ layout Shell. `/` và `/issues/$id` giữ nguyên URL (toast của ADR-0005 và spec 008 phụ thuộc). Tool mới có thể dùng tiền tố `/<tool-id>/…`. Issue Translator giữ URL hiện tại vì là tool mặc định.
- **Dữ liệu:** TanStack Query cho mọi đọc/ghi qua API. Ngữ nghĩa `Polled` của 008 (thử lại, `refreshError`, `not_found` khi đang nền, dừng khi tab ẩn) phải giữ nguyên, và e2e 008 là thước đo.
- **CSS:** CSS Modules cho component của tool và `shared/ui`. `base.css` giữ reset + `.t-*`. Chỉ dùng `var(--token)`.

### Server
- Mọi route `/api/*` đăng ký qua một helper khai báo `{ tool, access }`. Unit test kiểm không có route `/api/*` nào thiếu metadata. Thay đổi dữ liệu luôn là `POST`/`PUT`/`DELETE` có `access: "write"`. `GET` không bao giờ thay đổi dữ liệu.
- Read model `queries/` (ADR-0013) là **điểm lọc duy nhất** theo phạm vi project. Khi có auth, query nhận thêm tham số phạm vi. Không route nào được đọc thẳng repository để trả dữ liệu cho UI.
- Auth là một **bounded context mới** (Identity/Access) khi có story, không nằm trong Tracking.

### Thứ tự
1. **Refactor web + metadata route server: làm ngay, trước 011** (user chốt 2026-12-02, cùng PR với ADR này): thêm dependency, chuyển sang cấu trúc trên, **không đổi hành vi**. Toàn bộ e2e đã khoá phải xanh mà không sửa `e2e/specs/**`, giữ nguyên `data-testid` và URL. Không đi qua `/feature` (không đổi hành vi người dùng). Commit `refactor(web): …`.
2. Từ 011 trở đi mọi màn hình viết theo cấu trúc mới; route ghi dữ liệu khai báo `access: "write"`.
3. **Tách server theo tool** (`apps/app/src/tools/<tool>/contexts/…`): khi tool thứ hai có story thật. Xem ADR-0028.
4. **Auth + chia sẻ:** sau MVP.

## Hệ quả
- Thêm 2 dependency web: `@tanstack/react-router`, `@tanstack/react-query`. Không cần nâng React 19.
- Màn hình mới (009, 022, 013, 010, 006b) viết trong `tools/translator/features/<feature>/`, có redirect/guard/search params sẵn.
- `use-polled`/`poll-scheduler` bị thay khi refactor. Unit test của chúng chuyển thành test cho hook adapter (phần thuần vẫn test bằng Vitest `.ts`).
- Quyền nằm ở server (metadata route + phạm vi trong `queries/`). UI chỉ ẩn/hiện cho đẹp (`<Can>`), không phải lớp bảo vệ.
- Rủi ro: refactor chạm mọi file web. Giảm rủi ro bằng e2e đã khoá và làm trong một story riêng, không trộn với tính năng.

## Ghi nhận khi triển khai (2026-12-02)
- `rootRoute` nằm ở `shared/router/root-route.ts` (tool tạo route con mà không import `app/`); `app/router.tsx` gắn `AppShell` và trang không tìm thấy bằng `rootRoute.update`, nối route từng tool.
- Giữ hành vi router cũ ở ca biên (unit `app/router.test.ts` + kiểm tay trên trình duyệt): đường có `/` cuối (`/issues/x/`), thừa đoạn (`/issues/a/b/c`), mã hoá hỏng (`/issues/%E0%A4%A`) đều là trang không tìm thấy và không mục điều hướng nào `aria-current`. `/` cuối do `beforeLoad` của `rootRoute` ném `notFound()`; sidebar bắt lỗi giải mã của `matchRoute`.
- Ngữ nghĩa `Polled` dựng trên TanStack Query bằng `shared/api/use-polled-query.ts` + hàm thuần `toPolled`/`loadWithTimeout` (`polled.ts`, có test); `retry: false` toàn cục, `retry` của màn hình = `resetQueries` (về `loading`).
- CSS toàn cục (`tokens.css`, `base.css`) phải nạp **trước** mọi CSS module trong `main.tsx`, nếu không `.t-*` (cùng độ ưu tiên, nạp sau) đè thuộc tính của module.
- Primitive `shared/ui` nhận thuộc tính gốc (`data-*`, `aria-*`, `role`) nhưng không nhận `className`/`style`.
- So ảnh chụp 9 màn hình (Inbox, Inbox rỗng, issue song song / chỉ tiếng Việt / đã đóng / chưa dịch, cửa sổ hẹp, hai trang không tìm thấy) giữa bản trước và sau refactor: trùng từng pixel.
- Server: `server/api-route.ts` (`createApiRouter`): bắt buộc `{ tool, access }`, `GET` ⇔ `read`; test kiểm mọi route Hono dưới `/api/` đều có metadata.
- Phần đầu sidebar (048): `ToolDefinition.sidebarHeader?: ComponentType`, vẽ dưới dòng thương hiệu và trên nhóm "Công cụ"; component tự lo dữ liệu và tự trả `null` khi không có gì hiện (translator: ô "Project đang xem"). Chỉ tool đầu tiên có trường này được vẽ, như `bell`.
- Chuông chưa đọc (006b): `ToolDefinition.bell?: ToolBell` (`shared/router/tool-definition.ts`), với `useBell()` (trả `Polled<BellData>`, `BellData` = số + mục đã dựng sẵn link/nhãn + `asOf`) và `useMarkAllRead()`. Shell (`app/shell/Bell.tsx`) chỉ vẽ: huy hiệu, dropdown nổi dạng disclosure (Esc / bấm ngoài / đổi route thì đóng), không import tool. Hook dữ liệu ở `tools/translator/features/unread`; Inbox và trang issue dùng các mutation đánh dấu qua `features/unread/index.ts`. Số chưa đọc chỉ ở chuông, không dùng `ToolNavItem.useBadge` (huy hiệu đó là cảnh báo). Sau mọi lệnh đánh dấu: `invalidateQueries` chuông, Inbox, trang issue.
- Primitive mới ở `shared/ui` (006b): `Tooltip` (hiện khi hover và focus, vẽ từ `data-tooltip`, không dùng `title`), `IconButton` (nút vuông chỉ có icon, `aria-label` = tooltip), `Button variant="ghost"`, `IconBell`, `IconUnreadDot`; `shared/lib/bell-count-label.ts` (`bellCountLabel`).

## Bổ sung 092 (Accepted)
Nguồn: spec 092 (`docs/features/092-worklog-short-day-reminders/spec.md`, D-8, D-10). Worklog Assistant cần nhắc ở **mọi trang** của app (không chỉ trang của tool): banner tới giờ, tiêu đề tab, Web Notification. Shell chưa có chỗ cho tool vẽ trong vùng nội dung hay chạy hiệu ứng toàn trang; `sidebarHeader` và `bell` chỉ vẽ cho tool đầu tiên có trường đó.

**Quyết định.**
1. Thêm `ToolDefinition.banner?: ComponentType`. `AppShell` (chỉ layout có sidebar) mount component này **một lần cho mỗi** tool hiển thị với người xem (`visibleTools`) có trường này, theo thứ tự registry, ở vùng nội dung. Component tự lo dữ liệu, tự trả `null` khi không có gì, và được phép chạy hiệu ứng toàn trang của tool (đổi `document.title`, Web Notification) với điều kiện trả lại trạng thái cũ khi unmount.
2. Khi mọi banner trả `null`, DOM và layout của shell **không đổi** (không thêm phần tử bao, không đổi grid): giữ e2e đã khoá về layout (049) và các trang hiện có.
3. Shell không biết nội dung banner hay luật nhắc; tool không import `app/`. Badge ngày thiếu dùng `ToolNavItem.useBadge` có sẵn (không đổi `NavBadge`).

**Hệ quả.** Tool khác có thể dùng cùng điểm mở rộng cho thông báo toàn app; nhiều tool cùng vẽ banner thì xếp theo thứ tự registry. Hiệu ứng tiêu đề tab của nhiều tool có thể giẫm nhau: hôm nay chỉ worklog-assistant dùng (ghi chú khi có tool thứ hai).

## Ghi nhận khi triển khai (092)
- `ToolDefinition.banner?: ComponentType` (`shared/router/tool-definition.ts`). `AppShell` vẽ `<ToolBanners />` giữa `Sidebar` và `Outlet`; danh sách do `bannerTools(tools, session)` (`app/identity/tool-access.ts`, có test): tool hiển thị có `banner`, **chỉ khi phiên đã biết** (khác `visibleTools` vốn fail open), để người không thấy tool không gửi request nào tới API của tool đó (e2e 092 AC-10).
- Quyết định 2 ("không đổi grid") làm theo đề xuất của designer đã duyệt ở GATE 2: DOM không đổi khi banner trả `null`, nhưng `.shell` (`app/shell/AppShell.module.css`) nay có hai hàng `auto 1fr` (< 900px: `auto auto 1fr`), con đầu (sidebar) chiếm cả hai hàng (< 900px: hàng 1), con khác `main` (banner) ở hàng đầu của cột nội dung, `main` của trang ở hàng cuối. Không banner thì hàng banner cao 0 và layout như trước (049 không đổi). Banner nằm trên thanh trên của trang, không dính.
- Worklog Assistant: `WorklogReminderBanner` (`tools/worklog-assistant/features/reminder/`) là chỗ duy nhất poll query nhắc (60 giây, kể cả khi tab ẩn, bằng `refetchInterval` của TanStack Query); nó cũng chạy hiệu ứng tiêu đề tab (đọc tiêu đề gốc trong hiệu ứng lúc mount, trả lại khi unmount) và Web Notification. Nhịp 1,5 giây của tiêu đề khi tab ẩn là `setInterval` của hiệu ứng UI, không phải poll dữ liệu.
- Đóng banner nhớ ở `localStorage` (`worklog-reminder-dismissed`), đồng bộ các tab bằng sự kiện `storage` (`useSyncExternalStore`); đây là trạng thái hiển thị, đúng luật "`localStorage` chỉ cho tuỳ chọn hiển thị". Khoá chống trùng thông báo `worklog-reminder-notified` cũng vậy.

## Bổ sung 192: menu theo nhóm và nhớ chỗ (2026-12-25)
- Menu một cột, nhóm gập được. Mặc định mỗi tool một nhóm; `ToolNavItem.section` (`shared/router/tool-definition.ts`) đưa mục của tool vào nhóm chung "Thiết lập" hoặc "Quản trị". Trạng thái gập, thu gọn ở `localStorage["bridge-tools.nav"]`, chỉ là tuỳ chọn hiển thị.
- **Nhớ chỗ:** menu nhớ địa chỉ cuối của từng mục trong bộ nhớ (`shared/router/nav-memory.ts`), bỏ khi đăng xuất hoặc người khác vào. Trang muốn gửi thêm state khi rời thì `registerLeaveState`.
- **Hỏi trước khi rời:** trang còn thay đổi chưa lưu đăng ký qua `shared/router/leave-question.ts`; shell không biết nội dung của tool. Hiện chỉ Worklog dùng; có nơi dùng thứ hai thì chuyển `LeaveGuard` sang `shared/`.
- Nội dung người dùng gõ không vào `localStorage`. Ngoại lệ có tên: câu chat worklog đang gõ ở `sessionStorage`, gắn tên người gõ, bỏ khi đăng xuất hoặc người khác đăng nhập.

## Bổ sung 199: tải sau theo tool (2026-12-26)
Một file JS 552 kB nén cho mọi trang lớn dần theo mỗi tool. Sau khi tách, lần tải đầu là 152 kB phần chung cộng phần của tool đang mở (tổng 170 đến 321 kB).

- **D-1. Tách ở mức tool, không ở mức trang.** Trong một tool không bao giờ phải chờ, không hỏng giữa chừng vì deploy. Đổi lại một số trang tải nhiều hơn mức cần.
- **D-2. `index.ts` và `tool.ts` giữ nguyên.** Mỗi tool có `pages.ts`, chỉ được tải bằng `import()`; `features/*/index.ts` được khai không có tác dụng phụ với bộ dựng. Test kiến trúc giữ hai điều này.
- **D-3. Route vẫn khai tĩnh:** chỉ `component` tải sau; kiểu của link, param, search và mọi guard không đổi.
- **D-4. Không tải trước, không bật `preload` của router:** `preload` chạy cả `beforeLoad`, trong đó link project đổi project đang xem.
- **D-5. Không tự tải lại.** File của tool không tải được thì hiện trang lỗi; "Tải lại" hỏi `/api/health` trước.
- **D-6. Trang lỗi thay hẳn trang cũ,** nên trình duyệt không hỏi lần hai về thay đổi chưa lưu khi tải lại.
- **D-7. Một file CSS cho cả app.** Tách CSS thì thứ tự luật phụ thuộc thứ tự người dùng mở tool.
- **D-8. Server nén `/assets/*`** (không nén `/api/*`, có luồng SSE) cho trình duyệt giữ một năm (`immutable`), và trả 404 cho file không còn. Vì vậy mọi file dưới `/assets/` phải có mã băm trong tên: file tên cố định sẽ bị trình duyệt giữ bản cũ qua cả deploy lẫn rollback.

## Để mở (quyết định khi làm auth, không chặn ADR này)
- Mở ra LAN nghĩa là bind ngoài `127.0.0.1`: cần đối chiếu chính sách dữ liệu công ty (ADR-0014). Cũng cần chọn có HTTPS trên LAN hay không (cookie phiên qua HTTP trong LAN có thể bị nghe lén), mở rộng allowlist `Host` **cùng lúc** với auth, và chống CSRF cho route `write`.
- Lưu người dùng, phiên, quyền theo tool và theo project ở đâu và theo mô hình nào (Identity/Access context, migration mới).
- Toast chỉ dành cho chủ máy. Viewer không có toast (toast là của Windows trên máy chạy app).
