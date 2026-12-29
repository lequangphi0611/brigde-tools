# CLAUDE.md: web (`apps/app/web`)

Quy ước cho UI của shell "Bridge Tools" (Vite + React 18 + TypeScript strict + TanStack Router/Query + CSS Modules). Quyết định gốc: ADR-0017 (cấu trúc, router, dữ liệu, CSS), ADR-0014 (markdown không tin cậy, CSP), `docs/architecture/design-tokens.md` (token).

`src/architecture.test.ts` kiểm tự động phần lớn luật dưới đây: chiều import, feature chỉ lộ qua `index.ts`, không `dangerouslySetInnerHTML`, CSS module không có mã màu, không import `.css` thường ngoài `main.tsx`. Test đó đỏ thì sửa code, không sửa test để cho qua.

File này chỉ ghi **luật**, có giới hạn độ dài được test (`scripts/docs/doc-paths.test.ts`). Chi tiết từng màn, query, component, story: `docs/architecture/web-reference.md`; sửa vùng nào thì tìm tên file, component hoặc query key của vùng đó ở đấy trước. Không ghi lịch sử story vào đây.

## Cấu trúc

```
src/
  main.tsx                # nạp tokens.css + base.css TRƯỚC, rồi QueryClientProvider + RouterProvider
  app/                    # lắp ráp shell và phần nền tảng
    router.tsx, tool-registry.ts, query-client.ts
    shell/  identity/  ai-connection/  admin/  whats-new/  new-version/
    NotFoundPage.tsx, NoAccessPage.tsx
  tools/<tool-id>/
    tool.ts               # ToolDefinition: id, name, icon, nav, system?, bell?, sidebarHeader?, landing?, banner?
    routes.ts             # createRoute(... getParentRoute: () => rootRoute ...) cho từng trang của tool
    pages.ts              # component route, tải sau (199); app/admin, app/identity cũng có
    features/<feature>/
      index.ts            # public API: chỉ thứ routes.ts / feature khác cần
      <Feature>Page.tsx   # component của route: nối hook dữ liệu với component trình bày
      <Component>.tsx + <Component>.module.css
      use-<x>.ts          # hook (query/mutation, state UI)
      <x>.ts + <x>.test.ts  # logic thuần
      api.ts              # DTO + fetch + query key của feature
    shared/               # chỉ khi ≥ 2 feature của cùng tool cần
  shared/
    ui/                   # primitive theo design system (danh sách bên dưới)
    api/                  # getJson, usePolledQuery, change-feed/ (SSE), session-expiry, viewer-role
    router/               # rootRoute, ToolDefinition, tool-guard.ts (requireTool, requireAdminPage)
    lib/                  # hàm thuần và hook nhỏ không thuộc tool nào (format-time, use-copy…)
  styles/                 # tokens.json → tokens.css (sinh bằng pnpm tokens), base.css (reset, [hidden])
```

**Chiều import (một chiều): `app → tools → shared`.**
- `shared/` không import `app/` hay `tools/`.
- `tools/a` không import `tools/b` hay `app/`. Cần dùng chung giữa các tool thì đưa xuống `shared/`.
- Ngoài một feature chỉ được import feature đó qua `features/<x>/index.ts`.
- Web không import gì ngoài `web/src` (không import server `apps/app/src`). DTO khai báo lại ở `api.ts` của feature.

**Feature** = một màn hình hoặc một cụm hành động người dùng nhìn thấy (inbox, issue-reader, queue, status, onboarding…), đặt tên theo `docs/domain/ubiquitous-language.md`. Không tạo feature theo loại kỹ thuật (`forms/`, `modals/`).

**Thêm trang cho tool có sẵn:** tạo `features/<x>/`, xuất component route qua `index.ts` và `pages.ts`, thêm `createRoute` (`component: page("<Tên>")`) vào `tools/<tool>/routes.ts` (+ mảng `<tool>Routes`), thêm mục `nav` ở `tool.ts` nếu trang có trong sidebar (`activeOn` liệt kê các route làm mục đó sáng).

**Tool hệ thống (058):** tool của nền tảng chỉ admin thấy (`system: true`, vd `admin`) đặt ở `app/<id>/` (không `tools/`), vẫn một dòng ở `tool-registry.ts` và `requireTool`; tên tool lấy từ registry. Sidebar: xem "Menu" ngay dưới.

**Menu (192).** Mục mới phải chọn đúng nhóm qua `ToolNavItem.section`: vắng = việc hằng ngày của tool; `"setup"` = "Thiết lập" của từng người; `"admin"` = "Quản trị". Dưới 900px là thanh trên cao `--bar-h` với nút mở menu.
**Nhớ chỗ (192).** Bấm lại một mục menu thì về đúng địa chỉ và chỗ cuộn lúc rời (`shared/router/nav-memory.ts`). State chỉ sống trong component mà cần đi theo thì `registerLeaveState`. Cuộn lại bằng `shared/lib/restore-scroll.ts`, không tự gọi `scrollTo` theo giờ.
**Hỏi trước khi rời (192).** Trang có thay đổi chưa lưu: `useBlocker` chặn điều hướng, và đăng ký thêm `registerLeaveQuestion` cho đăng xuất. Worklog dùng sẵn `LeaveGuard`, không viết hộp hỏi thứ hai.
Chi tiết ba mục trên: tài liệu tra cứu, mục "Menu, nhớ chỗ, hỏi trước khi rời".

**Thêm tool mới:** `tools/<id>/{tool.ts,routes.ts,pages.ts,features/}`. URL dùng tiền tố `/<id>/…`. Thêm một dòng ở `app/tool-registry.ts`, nối `...<id>Routes` trong `app/router.tsx`, đặt trần ở `scripts/bundle/bundle-size.ts`.

**Tải sau (199).** `pages.ts` chỉ tới bằng `import()` qua `lazyPages` trong `routes.ts` cùng thư mục. `features/*/index.ts` chỉ gồm `export … from`. `tool.ts`, `routes.ts`, shell thuộc phần chung: kéo gì vào đó, mọi trang phải tải.

## Router (TanStack Router, code-based)
- Không dùng plugin file-based, không có file sinh tự động.
- Param đọc bằng `getRouteApi("<path>").useParams()` trong component route. Link luôn dùng `<Link to="/issues/$id" params={{ id }}>` (có kiểu), không tự nối chuỗi URL.
- **Panel issue (ADR-0025):** mở issue từ danh sách luôn dùng `issuePanelNav(...)` của `features/issue-reader` và `PanelRowLink`, không tự viết `Link to="/issues/$id"` trong danh sách. Panel **không modal** (không lớp phủ, không bẫy focus); gốc `issue-panel` không dịch chuyển bằng transform; phần tử trong panel không mang `data-issue-id`. Testid `issue-panel*` là hợp đồng.
- **Không đổi URL đã có** (`/`, `/issues/$id`): toast và e2e đã khoá phụ thuộc vào chúng. Id luôn được mã hoá như `encodeURIComponent` (đã có test).
- Bộ lọc, tab, bước wizard để trên **search params** (validate bằng `zod` qua `validateSearch`), không lưu song song trong state.
- Redirect/guard (vd. chưa có project → onboarding ở 022) đặt trong `beforeLoad` của route, không đặt trong `useEffect`.
- **Guard phiên (029)** chạy đầu tiên cho mọi điều hướng, đăng ký bằng `setRootGuard` ở `app/router.tsx` (`rootRoute` ở `shared/` không import `app/`): đọc `GET /api/session` (đã đăng nhập thì dùng cache, còn lại hỏi lại), `setup_required` → `/setup`, `anonymous` → `/login?redirect=…`, đã đăng nhập mà vào `/login`/`/setup` → `redirect` hợp lệ hoặc `/`; lỗi mạng cho qua. `redirect` luôn qua `safeRedirect`. Mọi lời gọi ghi (kể cả `DELETE /api/session`) gửi `Content-Type: application/json`. Feature của tool không tự xử lý 401: `shared/api/session-expiry.ts` lo.

- **Quyền theo tool (ADR-0031).** Mọi route của tool gọi `requireTool("<id>", context)` ở ĐẦU `beforeLoad`. Trang chỉ admin trong tool: thêm `requireAdminPage(toolId, context)` SAU `requireTool` và `adminOnly: true` ở mục nav. Route nền tảng (`/account`, `/login`…) không gọi `requireTool`.
- **Member không gọi route `adminOnly` nào.** Component ẩn link và không gọi API chỉ admin bằng `useIsAdmin()` (`shared/api/viewer-role.ts`). Thao tác `scoped` (ADR-0053) thì **không** ẩn bằng `useIsAdmin()`: hiện theo điều kiện phạm vi của thao tác đó.
- **Copy theo vai:** câu lỗi khác nhau giữa admin và member chọn bằng `copyRoleOf(useIsAdmin())`, chưa biết phiên → member. Copy member không có lệnh vận hành, biến môi trường, tên máy chủ, `config.json` hay đoạn `code`.
- Mất quyền giữa chừng (`403 forbidden`) và phiên hết hạn (`401`) do `shared/api/session-expiry.ts` lo, feature không tự xử lý. Ẩn UI không phải lớp bảo vệ: server kiểm.
- Trang mặc định của `/`, điều kiện hiện từng thao tác của member: tài liệu tra cứu, mục "Quyền theo tool" và "Trang chỉ admin".

## Dữ liệu (TanStack Query)
- Component không gọi `fetch`. Đọc: hook của feature → `api.ts`. Query key khai báo ở `api.ts`, bắt đầu bằng id tool: `["translator", "issue-page", id]`.
- **Cập nhật nền** đi qua `shared/api/change-feed` (ADR-0037): server đẩy chủ đề, client invalidate query theo chủ đề; poll chỉ là dự phòng khi luồng mất (`pollIntervalMs`). Feature không viết poll/`setInterval`/`EventSource` riêng. Query rẻ mà câu trả lời đang chạy có thể đã cũ khi tín hiệu tới → khai ở `REREAD_AFTER_IN_FLIGHT` (`topics.ts`).
- **Query đắt** (mỗi lần tải là một lần gọi Jira, Slack…) để **tắt** (`enabled: false`, `gcTime: 0`), tải bằng `refetch` khi mở trang, đổi key, bấm nút. Lý do: luồng đẩy tải lại mọi query đang bật mỗi khi mở hoặc nối lại. `invalidateQueries` cũng bỏ qua query tắt.
- **Dữ liệu dùng để xác nhận một hành động** (hộp xác nhận, preview, bản share) chỉ tin bản tải **sau khi** mở; kết quả gắn với phiên bản hay lựa chọn nào thì bỏ khi thứ đó đổi.
- Nội dung nhạy cảm (memo Slack, mật khẩu tạm, token) không vào URL, tiêu đề tab, `localStorage` hay log; query của nó dùng `gcTime: 0`.
- Màn hình tự cập nhật dùng `usePolledQuery` (`shared/api`). Hook này trả `Polled<T>`: `loading` / `error` (có `retry`) / `not_found` / `ok` + `refreshError`. Đừng tự dựng lại logic đó.
- **Ghi:** `useMutation` trong hook của feature. Xong thì `invalidateQueries` đúng key bị ảnh hưởng, không tự sửa cache hay state cho khớp, không hiện như đã lưu trước khi server trả lời (trừ store cấp module bên dưới). Công tắc, radio được hiện giá trị đang gửi khi kèm trạng thái đang lưu; lỗi thì về giá trị đã lưu.
- **Vá cache bằng `setQueryData`** chỉ được khi: query đang tắt vì đắt và ghi là cục bộ, hoặc cần đổi tại chỗ ngay rồi **vẫn** `invalidateQueries`. Giá trị vá lấy từ response của ghi.
- **Chống bấm hai lần** cho hành động không lặp được (log lên Jira, tạo memo…): khoá bằng cờ đồng bộ, không dựa vào `isPending` (báo trễ một nhịp).
- **Không chép dữ liệu server vào `useState`.** Không thêm thư viện state toàn cục khi chưa có ADR. Ngoại lệ có tên (form sửa bộ rule `features/rules/`, bảng nháp ngày `features/chat/board-logic.ts` của worklog): khởi tạo **một lần** từ query vào `useReducer` thuần có test; tải lại nền không bao giờ đổi form đang bẩn; lưu gửi `baseVersion`, xung đột thì báo, không gộp.
- **Store cấp module** (`useSyncExternalStore`) chỉ cho thứ server chưa xác nhận hoặc lựa chọn cần còn khi sang trang khác; phải bỏ khi đăng xuất hoặc đổi người (`shared/api/session-signals.ts`).
- **Ngoại lệ có tên** (chi tiết và lý do ở `docs/architecture/web-reference.md`; sửa file nào trong đây thì đọc mục đó trước): Có gì mới `use-whats-new.ts`; phiên bản server `use-new-version.ts`; Quan tâm `use-interest.ts`; worklog `use-worklog-calendar.ts`, `use-worklog-reminder.ts`, `use-log-batch.ts`, `use-ticket-check.ts`, `use-edit-examples.ts`, `use-rule-set-share.ts`, `shared-rule-set-query.ts`, bảng nháp ngày `board-logic.ts`, `draft-session.ts`, `use-draft-board.ts`, `ticket-titles.ts`, `use-ticket-titles.ts`.
- **Ngoại lệ có tên (tiếp):** Slack Catchup `use-channel-list.ts`, `selection-store.ts`, `use-memo-latest.ts`, `use-memo-queries.ts`, `use-create-memo.ts`, `use-delete-memo.ts`; Todo `board-stores.ts`, `dock-store.ts`, `spot-sender.ts`, `board-tree.ts`. Thêm ngoại lệ → ghi ở đó và thêm tên vào dòng này.
- Thanh dính đáy của trang ở màn hẹp đặt `--page-inset-bottom` ở `html` (`use-bottom-inset.ts`) để thẻ "Có bản mới" nằm phía trên, không che nút.
- `localStorage` chỉ cho tuỳ chọn hiển thị (mẫu `view-mode.ts`), luôn có giá trị mặc định khi đọc lỗi. Ngoại lệ có tên: mốc nhắc đã đóng/đã báo (`reminder-storage.ts`), id memo đã xem (`slack-catchup.memo-seen`); `sessionStorage`: chữ đang gõ ở ô chat Soạn log (`chat-text-store.ts`).

## Viết component

**Hình dạng**
- Function component, **named export**, không `export default`, không `React.FC`, không class (trừ error boundary). File `.tsx` đặt tên PascalCase theo component, file `.ts` đặt tên kebab-case.
- Mỗi file một component chính. Component con nhỏ, chỉ dùng trong file đó thì để chung file, không export.
- Props: `interface <Tên>Props`, mọi trường `readonly`, callback đặt tên `on<Sự kiện>`. Component của feature khai báo prop có tên rõ, không nhận object "tiện tay" kiểu `Record<string, string>`.

**Phân tầng**
- Component **mỏng**: nhận dữ liệu đã chuẩn bị, render, phát sự kiện. Mọi quyết định (nhãn trạng thái, mặc định mở/đóng, định dạng thời gian, chuyển đổi DTO) nằm trong hàm thuần ở `.ts` cạnh đó, có `*.test.ts`. Mẫu: `status-labels.ts`, `content-block.ts`, `view-mode.ts`, `issue-label.ts`.
- `<Feature>Page` là nơi duy nhất nối hook dữ liệu với component trình bày.

**Thiếu key/kết nối cá nhân (073 D-10).** Tính năng cần key hay kết nối **của chính người dùng** mà chưa có / cần nhập lại / bị từ chối: hiện `Notice` `warning` nói thiếu gì bằng lời người dùng, kèm **một `Link` tới đúng trang cài đặt** (key AI: `/account/ai-key`), không mở hộp nhập key trong tool. `key_not_set` và `shared_key_off` thêm "hoặc báo admin". Lỗi cấu hình app (`base_url_*`) hay lỗi **lúc gọi bằng key chung** thì chỉ nói "báo admin", không dẫn tới trang key. Tool gọi AI theo người dùng xử lý đủ `key_not_set`, `key_needs_reentry`, `shared_key_off` (ADR-0052; mẫu: `aiNoticeView` ở `features/chat/chat-logic.ts` của worklog-assistant).

**Trạng thái màn hình.** Mỗi màn hình có dữ liệu xử lý đủ: `loading`, `error` (Notice lỗi + "Thử lại"), `not_found`/rỗng, có dữ liệu, lỗi làm mới nền (giữ dữ liệu, báo nhỏ bằng `StatusBadge` `role="status"`). Mỗi trạng thái có `data-testid` theo spec. Mọi trạng thái của cùng một trang dùng cùng `PageLayout`.

## `shared/ui`

Hành vi chi tiết (phím, vị trí, thời gian mở): tài liệu tra cứu, mục "`shared/ui`".

| Component | Dùng cho |
|---|---|
| `PageLayout` (+ `TopbarTitle`, `TopbarActions`) | `main` = thanh trên + trang; mọi trang đều bọc bằng nó; `width="form"` cho trang biểu mẫu; phần tử dính hay nổi chừa `--frame-gap` |
| `PageMessage` (+ `PageMessageMuted`) | thông báo chiếm cả trang: không tìm thấy, chưa có dữ liệu |
| `Notice` | hộp thông báo trong trang (`default` / `error` / `warning` / `success`), có `title`, `actions` |
| `Button` | nút `primary` / `secondary` / `ghost`; `danger` cho việc xoá hoặc không lùi được; `size="compact"` cho nút trong hàng tiêu đề; `flush` cho nút `ghost` ở mép khối |
| `IconButton`, `IconLink` | nút / link vuông chỉ có icon, `label` là tên truy cập + tooltip; `busy` |
| `MenuButton` (+ `MenuItem`, `MenuSeparator`) | nút ⋯ + menu WAI-ARIA; trạng thái mở do cha giữ, mỗi lúc một menu |
| `Dialog` | hộp thoại modal (`<dialog>`): có trong DOM = đang mở, bấm nền không đóng; cha tự trả focus khi đóng; `size`, `busy`, `dismissible` |
| `Tooltip` | nhãn ngắn của một phần tử tương tác, hiện khi hover và focus |
| `TruncatedText` | chữ dài hiện một dòng cắt "…", toàn văn trong tooltip |
| `Switch` | công tắc bật/tắt (`role="switch"`), đặt trong `label`; dòng trạng thái có chữ do nơi dùng lo |
| `StatusBadge` | nhãn trạng thái `translating` / `failed` / `neutral` / `accent`, luôn có chữ |
| `More` | phần thu lại (`<details>`) cho việc ít dùng hoặc lời giải thích dài |
| `TextControl.module.css` | dáng chung của ô nhập, ô chọn, textarea: `composes` `control` / `compact` / `area`, chỉ thêm phần riêng |
| `JaTag` | nhãn "JA" cho bản gốc tiếng Nhật |
| `Markdown` | **cách duy nhất** render markdown không tin cậy (sanitize, ADR-0014) |
| `Icons` | icon nét, `aria-hidden`, có `size` |

Huy hiệu sidebar (`NavBadge`): mặc định là cảnh báo có số; `tone: "neutral"` là dấu trạng thái không số; `tone: "info"` là số thông tin.

- Chỉ đưa một component vào `shared/ui` khi **≥ 2 nơi** dùng (quy tắc hai lần). Trước đó để trong feature.
- Biến thể đặt tên theo design system, chọn bằng prop (`variant`, `tone`). Primitive nhận thuộc tính gốc (`data-*`, `aria-*`, `role`, `onClick`…) nhưng **không nhận `className`/`style`**. Cần dáng mới thì thêm biến thể.
- Không chứa logic nghiệp vụ, không biết tới tool nào.

## Style
- **CSS Modules**: `<Component>.module.css` cạnh component, `import styles from "./X.module.css"`, class đặt tên camelCase (`styles.colVi`). Không import `.css` thường ngoài `main.tsx`.
- Chỉ dùng `var(--token)` từ `styles/tokens.css`. **Không viết mã màu**, không tự pha bóng đổ. Thiếu token thì sửa `tokens.json` rồi `pnpm tokens` (không sửa `tokens.css` bằng tay).
- Lớp kiểu chữ `.t-*` là toàn cục, dùng trực tiếp cùng class module: ``className={`${styles.meta} t-meta`}``. `main.tsx` nạp `tokens.css`/`base.css` **trước** mọi module. Đừng đảo thứ tự, nếu không `.t-*` sẽ đè module.
- Tuỳ biến con từ cha bằng biến CSS cục bộ trỏ tới token (mẫu `--md-th-bg` của `Markdown`), không chọc vào class của module khác.
- Selector theo trạng thái dùng thuộc tính (`[aria-pressed="true"]`, `[data-view-mode="vi"]`, `[data-ja-open="false"]`). Thuộc tính không bị băm nên dùng được giữa các module.
- Khoảng cách giữa khối dùng `padding` khi có nguy cơ gộp margin với phần tử trước.
- `style={{…}}` inline chỉ cho giá trị tính lúc chạy.
- Quy tắc màu và chữ: `docs/architecture/design-tokens.md` (chàm `--ai` là màu chính, son `--shu` chỉ cho JA, trạng thái luôn có chữ, lưới 4px).

## `data-testid` là hợp đồng
- Spec (`docs/features/NNN-*/spec.md`, mục UI) và `e2e/specs/**` quy định testid. **Không đổi tên, không xoá** testid trong spec đã khoá, kể cả khi refactor.
- Đặt tên kebab-case `<vùng>-<thứ>`: `issue-title-vi`, `view-mode-parallel`, `nav-inbox`. E2E không dựa vào class CSS (class module bị băm).

## Accessibility
- Thẻ đúng nghĩa: `button` cho hành động, `Link`/`a` cho điều hướng, mỗi trang một `h1`, `main`, `nav` có `aria-label`.
- Toggle dùng `aria-pressed`. Nhóm dùng `role="group"` + `aria-labelledby`. Mục điều hướng hiện tại dùng `aria-current="page"` (Sidebar tự tính từ `activeOn`). Lỗi dùng `role="alert"`, cập nhật nhẹ dùng `role="status"`. Đang tải dùng `aria-busy`.
- Nội dung tiếng Nhật gắn `lang="ja"`. Nhãn tiếng Việt cạnh tiếng Nhật gắn `lang="vi"`.
- Focus nhìn thấy được (`:focus-visible` trong `base.css`). Không tự pha màu nên tương phản 4.5:1 được token đảm bảo.

## Copy
- Tiếng Việt, lấy **nguyên văn** từ mục UI của spec. Thiếu copy thì hỏi, không bịa.
- Thời gian hiển thị qua `shared/lib/format-time.ts`.

## Bảo mật (ADR-0014)
- Không `dangerouslySetInnerHTML`. Nội dung từ GitHub (title, body, comment, bản dịch) là không tin cậy: markdown chỉ qua `Markdown`, text thường render như text.
- Không script inline, không `eval` (CSP `script-src 'self'`).
- Link ra ngoài: `target="_blank" rel="noopener noreferrer"`.
- Chuẩn bị cho auth (ADR-0017): nút ghi dữ liệu sau này bọc `<Can action="…">`. Ẩn nút **không phải** lớp bảo vệ, server mới là nơi kiểm quyền (`access: "write"`).

## Test
- Logic thuần + router + kiến trúc: Vitest `*.test.ts` cạnh file (vitest chỉ quét `apps/*/web/src/**/*.test.ts`). Trong Vitest, CSS module trả object rỗng, nên đừng assert tên class.
- Component và luồng người dùng: e2e Playwright (`e2e/specs`, do `e2e-writer` viết và khoá). Chưa dùng React Testing Library. Thêm nó cần ADR hoặc đồng ý của user.
- Refactor UI không đổi hành vi: ngoài e2e, so ảnh chụp trước/sau các màn hình chính (cách làm ở ADR-0017, mục "Ghi nhận khi triển khai").

## Lệnh
```bash
pnpm dev        # server fake dạng watch; UI phục vụ từ web/dist (build: pnpm --filter @app/app build). vite.config.ts có proxy /api → :4317 nếu chạy vite dev riêng
pnpm e2e        # tự build web rồi chạy e2e
pnpm tokens     # sinh tokens.css từ tokens.json
```
