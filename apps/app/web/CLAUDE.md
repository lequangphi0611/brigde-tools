# CLAUDE.md: web (`apps/app/web`)

Quy ước cho UI của shell "Bridge Tools" (Vite + React 18 + TypeScript strict + TanStack Router/Query + CSS Modules). Quyết định gốc: ADR-0017 (cấu trúc, router, dữ liệu, CSS), ADR-0014 (markdown không tin cậy, CSP), `docs/architecture/design-tokens.md` (token).

`src/architecture.test.ts` kiểm tự động phần lớn luật dưới đây: chiều import, feature chỉ lộ qua `index.ts`, không `dangerouslySetInnerHTML`, CSS module không có mã màu, không import `.css` thường ngoài `main.tsx`. Test đó đỏ thì sửa code, không sửa test để cho qua.

## Cấu trúc

```
src/
  main.tsx                # nạp tokens.css + base.css TRƯỚC, rồi QueryClientProvider + RouterProvider
  app/                    # chỉ phần lắp ráp shell
    router.tsx            # nối route của từng tool vào rootRoute, gắn AppShell + NotFoundPage, Register type
    router.test.ts        # khoá URL và cách mã hoá id (toast ADR-0005 phụ thuộc)
    tool-registry.ts      # danh sách tool theo thứ tự sidebar
    query-client.ts       # mặc định TanStack Query (retry: false…)
    shell/                # AppShell (layout gốc; /setup, /login, /change-password và /invite/* không có sidebar: `shell-layout.ts` `hasSidebar`), Sidebar (dựng từ registry + khối người dùng), `ToolBanners` (banner của các tool, hàng trên của cột nội dung, 092)
    identity/             # danh tính nền tảng (029): trang /setup, /login, /account, `/invite/$token` (059: InvitePage, công khai, `invite-page-logic.ts` chọn trạng thái; `isInvitePath` miễn guard phiên và session-expiry), guard phiên của rootRoute (session-guard.ts, root-guard.ts), safe-redirect.ts, session-expiry.ts (401 giữa chừng → /login; 403 forbidden → đọc lại phiên + `router.invalidate()`), tool-access.ts (`visibleTools`, `toolAccessTarget`, copy trang chưa được cấp quyền), use-session.ts, UserBlock (sidebar); khu Tài khoản (073): `/account` (029, Thông tin + Đổi mật khẩu) và `/account/ai-key` (`AccountAiKeyPage`: khối "Key AI của bạn" `AccountAiKeyBlock` + `AccountAiKeyForm` + `AccountAiKeyCheck` + `AccountAiKeyDeleteConfirm`, query riêng `["app","account-ai-key"]` tải lại khi focus; 114: phần tử "key đang dùng" `AccountAiKeyInUse` ngay sau câu giới thiệu, query riêng `["app","account-ai-key-in-use"]` (`GET /api/account/ai-key/in-use`) tải lại khi focus và sau Lưu/Xoá key, đang tải / lỗi tải chỉ ở phần tử đó; 115: `source = app` có `excludedFeatures` thì thêm đoạn thứ hai `account-ai-key-in-use-excluded`; copy `account-ai-key-copy.ts`, logic `account-ai-key-logic.ts`), hai route cùng cấp `rootRoute`, nối bằng thanh con `AccountNav` (qua `AccountArea`, `aria-current` theo đường đi đúng); trang mới của khu thêm route `/account/<x>` + một mục cuối `AccountNav`; `UserBlock` sáng ở mọi `/account/*`
    ai-connection/        # (073) phần dùng chung của key AI giữa Cài đặt AI (admin/ai-settings, key của app) và Key AI của bạn (identity, key cá nhân): kiểu DTO (`AiKeyView`, `AiConnectionCheck`…), copy chung 068 (`ai-connection-copy.ts`: một hằng cho hai nơi), bảng nhãn tính năng key chung theo mã (115, `shared-key-features.ts`: `worklog` → "Worklog Assistant", mã chưa có nhãn hiện chính mã; dùng ở khối Phạm vi key chung và đoạn `account-ai-key-in-use-excluded` của trang Key AI; 116 thêm `member-translate`) và logic thuần (`ai-connection-logic.ts`: `checkResultView`, `modelsMessageView`, `keyErrorMessage`… nhận **bộ copy theo nơi dùng**, không đọc copy cố định). Mỗi nơi gắn bộ copy của mình ở logic của nó; câu khác nhau (vd. "Báo admin" cho người dùng) nằm ở copy của nơi đó
    admin/                # khu Quản trị (058): tool HỆ THỐNG `admin` (tool.ts `system: true`, routes.ts gọi `requireTool("admin")`, /admin chuyển /admin/invites), members/ (màn Thành viên 033, bố cục bảng gọn 063: `MembersPage` (`table`, một menu mở mỗi lúc) + `MemberRow` (`tr` năm ô + ô ⋯; ở < 900px cùng DOM thành thẻ bằng CSS) + năm hộp thoại `AccessEditor`/`LockConfirm`/`ResetConfirm`/`UsernameEditor`/`RoleConfirm` (062: nâng/hạ admin) + hộp kết quả `TempPasswordResult`, đều là `Dialog` đặt trong ô cuối của hàng; logic thuần `member-logic.ts` (`memberMenu` quyết mục menu, gồm mục Nâng lên admin / Hạ xuống thành viên của 062), copy `member-copy.ts`; query `["admin","members"]` tải lại khi focus; mật khẩu tạm giữ theo id member ở state của trang, không lưu ở đâu khác), shared/ (`GrantPicker`: bộ chọn project dùng chung của Link mời và Thành viên, nhận tiền tố `data-testid`; `ToolGrantOption` (088): một ô "Cho dùng <tên tool>" cho tool `scope: "none"`. `Selection` của hai màn là `tool → project[] | true`: `true` = đã chọn tool không theo project, thân gửi `{ tool }` không `projects` (`selectedGrants` ở `invites/invite-logic.ts`); `accessToSelection` cần danh mục tool cấp được để biết scope), invites/ (trang Link mời: logic thuần invite-logic.ts, copy gom ở invite-copy.ts, sao chép bằng navigator.clipboard, dự phòng chọn sẵn ô + hint, không execCommand), ai-settings/ (trang Cài đặt AI 068: `AiSettingsPage` + ba khối `BaseUrlBlock`/`AppKeyBlock`/`ConnectionCheckBlock` + `DeleteKeyConfirm`; 071: khối `ProviderBlock` "Cách gọi model khi dịch" đầu trang (logic thuần `ai-provider-logic.ts`, query con `["admin","ai-settings","provider"]`, chọn radio là gửi `PUT …/provider`; câu lỗi giữ tới lần chọn kế tiếp hoặc tới khi provider đã lưu đổi / API từ vô hiệu sang chọn được (`keepProviderError`); đang dùng API thì `AppKeyBlock` vô hiệu "Xoá key"); 115: khối `SharedScopeBlock` "Phạm vi key chung" sau `AppKeyBlock`, trước `ConnectionCheckBlock` (query con `["admin","ai-settings","shared-key-scope"]` riêng: đang tải / lỗi tải + Thử lại chỉ trong khối; logic thuần `shared-key-scope-logic.ts`; công tắc `input type="checkbox" role="switch"` primitive trong feature, đổi là gửi `PUT …/shared-key-scope`, `data-shared` = giá trị server đã lưu, `checked` = giá trị đang hiện; câu lỗi giữ tới lần đổi kế tiếp); logic thuần `ai-settings-logic.ts` (copy theo lý do/mã, nút Kiểm thử vô hiệu khi chưa đủ cấu hình, ô token trống thì bỏ trường `token`; phần chung với 073 bọc `ai-connection/` bằng copy 068), copy `ai-settings-copy.ts` (chuỗi chung đọc từ `ai-connection/ai-connection-copy.ts`); query `["admin","ai-settings"]` tải lại khi focus và theo chủ đề `admin.aiSettings`; form key và kết quả kiểm thử dựng lại khi giá trị đã lưu đổi (`key` theo chữ ký); mở trang không gọi gateway). Ở `app/` vì là nền tảng, không phải `tools/`
    NotFoundPage.tsx
    NoAccessPage.tsx      # trang "chưa được cấp quyền" (030), vẽ bởi defaultErrorComponent khi ToolAccessDenied
  tools/<tool-id>/
    tool.ts               # ToolDefinition: id, name, icon, nav, system? (030), bell? (chuông của tool hiển thị đầu tiên có chuông, mọi người thấy tool đều có (103 bỏ `adminOnly` của 031); shell chọn qua `visibleBell` ở `app/identity/tool-access.ts`), sidebarHeader? (ô đầu sidebar, 048), landing? (trang mặc định của `/` khi khác mục nav đầu tiên, 090), banner? (component shell đặt trên nội dung trang, ở mọi trang có sidebar, cho người thấy tool; trả `null` thì không thêm DOM nào; lọc qua `bannerTools` ở `app/identity/tool-access.ts`, 092)
    routes.ts             # createRoute(... getParentRoute: () => rootRoute ...) cho từng trang của tool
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
    api/                  # change-feed/ (052: luồng đẩy SSE qua SharedWorker, một kết nối cho mọi tab; `installChangeFeed`, `useFeedStatus`, `pollIntervalMs`), getJson/FetchResult, Polled + usePolledQuery, session-expiry (bọc fetch: 401 unauthenticated/setup_required → callback do app/identity đăng ký)
    router/               # rootRoute dùng chung, kiểu ToolDefinition, tool-guard.ts (requireTool, ToolAccessDenied)
    lib/                  # hàm thuần không thuộc tool nào (format-time, local-day-tick) và hook nhỏ dùng chung (use-local-day-tick: render lại lúc nửa đêm địa phương, 108)
  styles/                 # tokens.json → tokens.css (sinh bằng pnpm tokens), base.css (reset, [hidden])
```

**Chiều import (một chiều): `app → tools → shared`.**
- `shared/` không import `app/` hay `tools/`.
- `tools/a` không import `tools/b` hay `app/`. Cần dùng chung giữa các tool thì đưa xuống `shared/`.
- Ngoài một feature chỉ được import feature đó qua `features/<x>/index.ts`.
- Web không import gì ngoài `web/src` (không import server `apps/app/src`). DTO khai báo lại ở `api.ts` của feature.

**Feature** = một màn hình hoặc một cụm hành động người dùng nhìn thấy (inbox, issue-reader, queue, status, onboarding…), đặt tên theo `docs/domain/ubiquitous-language.md`. Không tạo feature theo loại kỹ thuật (`forms/`, `modals/`).

**Thêm trang cho tool có sẵn:** tạo `features/<x>/`, xuất component route qua `index.ts`, thêm `createRoute` vào `tools/<tool>/routes.ts` (+ mảng `<tool>Routes`), thêm mục `nav` ở `tool.ts` nếu trang có trong sidebar (`activeOn` liệt kê các route làm mục đó sáng).

**Tool hệ thống (058):** tool của nền tảng chỉ admin thấy (`system: true`, vd `admin`) đặt ở `app/<id>/` (không `tools/`), vẫn một dòng ở `tool-registry.ts` và `requireTool`; tên tool lấy từ registry. Sidebar: `li[data-tool]`, `ul.sub` có `aria-labelledby` trỏ tên tool; dưới 900px `.list` xếp ngang có vạch ngăn giữa các tool.

**Thêm tool mới:** `tools/<id>/{tool.ts,routes.ts,features/}`. URL dùng tiền tố `/<id>/…`. Thêm một dòng ở `app/tool-registry.ts` và nối `...<id>Routes` trong `app/router.tsx`.

## Router (TanStack Router, code-based)
- Không dùng plugin file-based, không có file sinh tự động.
- Param đọc bằng `getRouteApi("<path>").useParams()` trong component route. Link luôn dùng `<Link to="/issues/$id" params={{ id }}>` (có kiểu), không tự nối chuỗi URL.
- Mở issue từ danh sách (Inbox, Backlog, Hàng đợi, "Tải nội dung", "Mở issue bằng URL") dùng `issuePanelNav(list, search, id)` (`features/issue-reader`, có `mask` `/issues/$id` + `unmaskOnReload` đặt trong mask), không tự viết `Link to="/issues/$id"` trong danh sách; `IssuePanel` + testid `issue-panel*` là hợp đồng (027, ADR-0025). Panel **không modal** (112): portal, không lớp phủ, không `aria-modal`, không bẫy focus, không `inert` trên `#root`; focus vào gốc panel khi mở, Esc đóng qua `panelEscapeAction` (bỏ qua khi đang gõ hoặc khi phím đã bị xử lý). Panel đang mở thì bấm dòng khác / đổi bộ lọc dùng `issuePanelNav(list, search, id, { panelOpen: true })` (thay mục lịch sử, `replace`); dòng danh sách dùng `PanelRowLink` (`aria-current="true"` trên link của dòng đang xem); đóng theo `closeStrategy` (lùi lịch sử chỉ khi search danh sách chưa đổi). Bố cục `side` (≥1200px, `panel-layout.ts`) / `cover`: `data-layout` trên gốc panel, `data-issue-panel` trên `<html>`, `--page-inset-end` chừa chỗ cho danh sách và hàng banner của tool (092); `main` chỉ `inert` ở `cover`, panel `cover` bắt đầu từ mép trên của `main` (dưới banner; < 900px thanh trên của shell `sticky` trong lúc panel mở). Gốc `issue-panel` không được dịch chuyển bằng transform (e2e đo ngay khi hiện).
- **Không đổi URL đã có** (`/`, `/issues/$id`): toast và e2e đã khoá phụ thuộc vào chúng. Id luôn được mã hoá như `encodeURIComponent` (đã có test).
- Bộ lọc, tab, bước wizard để trên **search params** (validate bằng `zod` qua `validateSearch`), không lưu song song trong state.
- Redirect/guard (vd. chưa có project → onboarding ở 022) đặt trong `beforeLoad` của route, không đặt trong `useEffect`.
- **Guard phiên (029)** chạy đầu tiên cho mọi điều hướng, đăng ký bằng `setRootGuard` ở `app/router.tsx` (`rootRoute` ở `shared/` không import `app/`): đọc `GET /api/session` (đã đăng nhập thì dùng cache, còn lại hỏi lại), `setup_required` → `/setup`, `anonymous` → `/login?redirect=…`, đã đăng nhập mà vào `/login`/`/setup` → `redirect` hợp lệ hoặc `/`; lỗi mạng cho qua. `redirect` luôn qua `safeRedirect`. Mọi lời gọi ghi (kể cả `DELETE /api/session`) gửi `Content-Type: application/json`. Feature của tool không tự xử lý 401: `shared/api/session-expiry.ts` lo.

- **Quyền theo tool (030, ADR-0031).** `GET /api/session` trả `access.tools`; `SessionDto` giữ `access`. `ToolDefinition.system?: true` = tool hệ thống (chỉ admin thấy). `visibleTools(tools, session)` (`app/identity/tool-access.ts`): admin thấy mọi tool, member chỉ tool có trong `access.tools` và không `system`; Sidebar dựng từ tool hiển thị (chuông và `sidebarHeader` lấy từ tool hiển thị đầu tiên có trường đó; không tool nào thì `sidebar-no-tools`, không chuông, không `sidebar-project`). Mọi route của tool gọi `requireTool("<id>", context)` (`shared/router/tool-guard.ts`) ĐẦU `beforeLoad` (sau guard phiên, trước guard riêng như onboarding): không có quyền thì ném `ToolAccessDenied`, `defaultErrorComponent` của router vẽ `NoAccessPage` (`no-access-page`, `data-reason`, `data-tool`) trong shell, URL giữ nguyên, không gọi API của tool. Route nền tảng (`/account`, `/account/ai-key`, `/login`, `/setup`) không gọi `requireTool`. Route tool mới phải gọi `requireTool`. **Trang mặc định của `/` (088):** sau guard phiên, `landingGuard` (`app/identity/root-guard.ts`) chuyển `/` tới mục nav hiển thị đầu tiên của tool hiển thị đầu tiên (`defaultLanding` ở `app/identity/tool-access.ts`) khi người dùng không phải admin, không thấy Issue Translator nhưng thấy tool khác (vd member chỉ có `worklog-assistant` → `/worklog-assistant`; `ToolDefinition.landing` thắng mục nav đầu tiên khi người xem thấy mục đó); còn lại `/` giữ nguyên. Ẩn UI không phải lớp bảo vệ: server kiểm (ADR-0017).
- **Trang chỉ admin trong tool được cấp (061).** `ToolNavItem.adminOnly: true` → `visibleNavItems` bỏ mục với member (hook huy hiệu không mount, không poll); route gọi `requireAdminPage(toolId, context)` (`shared/router/tool-guard.ts`) SAU `requireTool`, member bị ném `AdminOnlyDenied` → `NoAccessPage` biến thể `data-reason="admin"`. Phiên chưa biết → fail open. Component của tool ẩn link tới trang chỉ admin và không gọi API `adminOnly` khi không phải admin bằng `useIsAdmin()` (`shared/api/viewer-role.ts`, đọc cache phiên, không fetch).
- **Bắt 403 giữa chừng (030):** `shared/api/session-expiry.ts` nhận `403 { error: "forbidden" }` từ `/api/*` cùng origin → callback `onAccessLost` do `app/identity/session-expiry.ts` đăng ký: đọc lại `GET /api/session` (bỏ cache), nếu quyền/vai trò đổi thì `router.invalidate()` (guard chạy lại, hiện trang chưa được cấp quyền); quyền không đổi thì không làm gì. Quyền được cấp thêm chỉ hiện sau khi tải lại trang.

## Dữ liệu (TanStack Query)
- Component không gọi `fetch`. Đọc: hook của feature → `api.ts`. Query key khai báo ở `api.ts`, bắt đầu bằng id tool: `["translator", "issue-page", id]`.
- Cập nhật nền đi qua `shared/api/change-feed` (052, ADR-0037): server đẩy chủ đề, client invalidate query theo chủ đề; poll chỉ là dự phòng khi luồng mất (`pollIntervalMs`). Feature không viết poll/`setInterval`/`EventSource` riêng. Query rẻ (đọc bộ nhớ server) mà câu trả lời đang chạy có thể đã cũ khi tín hiệu tới (092 query nhắc) khai báo ở `REREAD_AFTER_IN_FLIGHT` (`topics.ts`): tín hiệu hay lần bắt kịp tới lúc nó đang tải → controller tải lại thêm một lần sau khi lần đó xong (TanStack gộp `invalidateQueries` vào lần đang chạy, kể cả `cancelRefetch: true` khi chưa có dữ liệu).
- Query mà mỗi lần tải là một lần gọi hệ ngoài đắt (vd. đọc worklog từ Jira, 090) để **tắt** (`enabled: false`, `gcTime: 0`) và tải bằng `refetch` khi mở trang/đổi key/bấm nút (cùng mẫu: preview lô log 096 `["worklog-assistant","log-batch-preview",dates]`, tải khi mở hộp xác nhận, "Thử lại", "Kiểm lại dòng còn lại" và sau `draft_changed`/`lines_blocked`; hộp chỉ tin bản tải sau khi mở): luồng đẩy tải lại mọi query đang bật khi mở hoặc nối lại luồng (`invalidateAll`), không tải lại query tắt. Query nhắc log work `["worklog-assistant","reminder"]` (092) **bật** vì chỉ đọc bản đếm trong bộ nhớ server, không chờ Jira; chỉ `WorklogReminderBanner` poll nó (`refetchInterval` 60 giây, `refetchIntervalInBackground`), badge và khối cài đặt chỉ đọc cache.
- Ngoại lệ có tên (100): chi tiết bộ rule được share `["worklog-assistant","shared-rule-sets",id]` (`features/shared-rules/shared-rule-set-query.ts`) **tắt** (`enabled: false`, `gcTime: 0`) để **không bao giờ tự tải lại**, kể cả khi luồng đẩy mở/nối lại/`app.session` (controller tải lại mọi query đang bật, bất kể `staleTime`/`refetchOnMount`): trang đang xem phiên bản nào thì "Copy" gửi đúng phiên bản đó để server trả `409 share_changed` / `404` (e2e 100 AC-4/AC-5 dựa vào điều này). Tải một lần khi dựng (`refetch` trong `useSharedRuleSet`), "Thử lại" (`refetch`), và sau copy `share_changed` / `404` bằng `refetchSharedRuleSet` (`fetchQuery` `staleTime: 0`; `invalidateQueries`/`refetchQueries` bỏ qua query tắt), cùng lúc `invalidateQueries` khoá danh sách `["worklog-assistant","shared-rule-sets"]`. Hộp xem trước bản share (100) luôn `refetch` `["worklog-assistant","rule-sets",id,"share"]` khi mở và chỉ tin bản tải sau khi mở.
- Ngoại lệ có tên (093b): lần kiểm ticket bộ rule (`features/rules/use-ticket-check.ts`) giữ kết quả `GET …/rule-sets/:id/ticket-check` trong `useReducer` (`ticketCheckReducer`, thuần, có test), không qua query cache: kết quả gắn với `(ruleSetId, version)` vừa lưu, mỗi lần chạy cấp `seq` mới và bỏ response cũ (khác `seq` hoặc khác bộ/phiên bản), chạy lại hoặc unmount thì huỷ request; chỉ tự chạy sau lưu `200` có `changed: true`, còn lại bằng nút; không lưu, tải lại trang thì mất.
- Màn hình tự cập nhật dùng `usePolledQuery` (`shared/api`). Hook này trả `Polled<T>`: `loading` / `error` (có `retry`) / `not_found` / `ok` + `refreshError`. Đừng tự dựng lại logic đó.
- Ghi: `useMutation` trong hook của feature. Xong thì `invalidateQueries` đúng key bị ảnh hưởng, không tự sửa cache hay state cho khớp. Ngoại lệ có tên: query tắt vì đắt (đoạn trên) mà tải lại chỉ để phản ánh một ghi cục bộ thì vá bằng `setQueryData` từ response của ghi (091: bấm Nghỉ/Bỏ nghỉ trên lịch worklog, `features/calendar/use-worklog-calendar.ts`; tải lại sẽ là một lần đọc tháng từ Jira). Lưu giờ nhắc (092, `features/reminder/use-worklog-reminder.ts`) đặt `times` từ response bằng `setQueryData` để chip hiện ngay, rồi vẫn `invalidateQueries` key nhắc (rẻ) để `due` khớp server. Đổi Quan tâm (106, `tools/translator/features/issue-reader/use-interest.ts`): không cập nhật trước; response `PUT /api/issues/:id/interest` đặt `interest` của query trang issue bằng `setQueryData` (nút đổi tại chỗ, cùng phần tử) rồi vẫn `invalidateQueries` key trang issue (rẻ, tránh lần tải cũ về sau ghi đè) và chuông. Xoá ví dụ sửa (099, `features/rules/use-edit-examples.ts` `useForgetEditExample`): sau `200`/`404` bỏ thẻ khỏi `["worklog-assistant","edit-examples",ruleSetId]` bằng `setQueryData` (không optimistic trước khi server trả lời) rồi vẫn `invalidateQueries` key đó; lưu bộ rule thành công và "Dùng bộ này" invalidate mọi key `["worklog-assistant","edit-examples"]` để `usable` theo phiên bản mới nhất. Share bộ rule (100, `features/rules/use-rule-set-share.ts`): lưu bộ thành công, đổi tên thành công, share / tắt share invalidate mọi key `["worklog-assistant","rule-sets",id,"share"]` (`refreshRuleSetShares`, predicate `isRuleSetShareKey`); copy `201` (`features/shared-rules`) đợi `["worklog-assistant","rule-sets"]` tải lại rồi mới mở trang bộ rule của bộ mới.
- Không chép dữ liệu server vào `useState`. Không thêm thư viện state toàn cục (Redux, Zustand…) khi chưa có ADR. Ngoại lệ có tên (093, 094): form sửa bộ rule (`tools/worklog-assistant/features/rules/`) khởi tạo **một lần** từ dữ liệu đầu của query chi tiết bộ đang xem `["worklog-assistant","rule-sets",id]` (danh sách bộ: `["worklog-assistant","rule-sets"]`) vào `useReducer` (`rulesReducer`, thuần, có test; gồm `instruction`) và chỉ dựng lại khi lưu `200`, "Huỷ thay đổi", "Tải bản mới nhất", hoặc đổi bộ đang xem (editor remount theo id bộ); tải lại nền (focus, luồng đẩy, kể cả 404) không bao giờ đổi form. Sau lưu `200`, instruction trong form = bản đã gửi qua `normalizeInstruction` bản web (`features/rules/instruction.ts`, cùng bảng ca test với domain) vì response `PUT /rules` không mang instruction. Lưu gửi `baseVersion` = phiên bản form làm gốc; `409 version_conflict` → Notice + tải lại, không gộp. Query bật với `gcTime: 0` để mở lại trang luôn khởi tạo từ một lần tải mới. Cùng mẫu (095): form nháp của bảng ngày (`tools/worklog-assistant/features/chat/`, `boardReducer` ở `board-logic.ts`) dựng từ `["worklog-assistant","drafts",date]` khi form sạch, hoặc khi lưu `200` / "Huỷ thay đổi" / "Tải bản mới nhất" / đổi ngày; form bẩn thì dữ liệu mới từ server (sau lượt chat, tab khác) không đổi form, và chat chặn gửi tới khi lưu hoặc huỷ. Hộp log lên Jira (096, `LogBatchDialog` + `use-log-batch.ts`, logic `log-batch-logic.ts`): ô chọn ngày là trạng thái UI (`DaySelection`, ngày vắng = đang chọn), tóm tắt/ticket/dòng/thân `POST /log-batch` tính lại ở web từ preview; bấm xác nhận khoá ngay bằng cờ đồng bộ + `logging` (TanStack báo `isPending` trễ một nhịp, nên chống bấm hai lần không dựa vào nó); có response thì trang làm mới nháp các ngày, `refetch` khối Đã log đúng một lần, invalidate query nhắc.
- `localStorage` chỉ cho tuỳ chọn hiển thị (mẫu `view-mode.ts`), luôn có giá trị mặc định khi đọc lỗi. Ngoại lệ có tên (092): mốc nhắc đã đóng `worklog-reminder-dismissed` và mốc đã gửi Web Notification `worklog-reminder-notified` (giá trị `<YYYY-MM-DD> <HH:mm>`, nhớ theo trình duyệt, đồng bộ giữa tab qua sự kiện `storage`; `features/reminder/reminder-storage.ts`).

## Viết component

**Hình dạng**
- Function component, **named export**, không `export default`, không `React.FC`, không class (trừ error boundary). File `.tsx` đặt tên PascalCase theo component, file `.ts` đặt tên kebab-case.
- Mỗi file một component chính. Component con nhỏ, chỉ dùng trong file đó thì để chung file, không export.
- Props: `interface <Tên>Props`, mọi trường `readonly`, callback đặt tên `on<Sự kiện>`. Component của feature khai báo prop có tên rõ, không nhận object "tiện tay" kiểu `Record<string, string>`.

**Phân tầng**
- Component **mỏng**: nhận dữ liệu đã chuẩn bị, render, phát sự kiện. Mọi quyết định (nhãn trạng thái, mặc định mở/đóng, định dạng thời gian, chuyển đổi DTO) nằm trong hàm thuần ở `.ts` cạnh đó, có `*.test.ts`. Mẫu: `status-labels.ts`, `content-block.ts`, `view-mode.ts`, `issue-label.ts`.
- `<Feature>Page` là nơi duy nhất nối hook dữ liệu với component trình bày.

**Thiếu key/kết nối cá nhân (073 D-10).** Tính năng của tool cần key hay kết nối **của chính người dùng** (key AI cá nhân, token Jira cá nhân, …) mà người dùng chưa có / cần nhập lại / bị từ chối: màn của tính năng hiện `Notice` `warning` nói thiếu gì bằng lời người dùng, kèm **một nút/link điều hướng thẳng tới trang cài đặt đúng chỗ** (`Link` có kiểu, không chỉ chữ "vào trang Tài khoản"); không mở hộp nhập key ngay trong tool. Key AI cá nhân: đích `/account/ai-key`, lý do lấy từ `reason` của server (`key_not_set`, `key_needs_reentry`); từ 114 (luật key chung, ADR-0052) `key_not_set` nghĩa là "không có key riêng và app không có key chung dùng được", nên câu của Notice nói cả hai và thêm "hoặc báo admin"; lỗi lúc gọi bằng key chung tới web là `failed` ("… báo admin"), không bao giờ Notice dẫn tới trang key; (115, ADR-0052 Bổ sung 115) `shared_key_off` = admin tắt key chung cho tính năng này và người dùng chưa có key riêng: Notice `warning` có nút tới `/account/ai-key` (lối ra là lưu key riêng) và "hoặc báo admin"; tool mới gọi AI theo người dùng thêm `shared_key_off` vào tập lý do Notice của mình (mẫu: `CredentialReason` của `features/chat/api.ts`, `REVIEW_NOTICE_REASONS` của `features/rules/api.ts`); lỗi phía cấu hình app (`base_url_*`) thì nói "báo admin", không dẫn tới trang key. Mẫu đã theo: worklog ngày/lịch khi chưa kết nối Jira ("Mở trang Kết nối Jira", `day-copy.ts`); key AI cá nhân: trang Soạn log bằng chat của worklog-assistant (095, `features/chat/chat-logic.ts` `aiNoticeView`, `worklog-chat-ai-notice` + `worklog-chat-ai-key-link`). Copy và testid do spec của story chốt.

**Trạng thái màn hình.** Mỗi màn hình có dữ liệu xử lý đủ: `loading`, `error` (Notice lỗi + "Thử lại"), `not_found`/rỗng, có dữ liệu, lỗi làm mới nền (giữ dữ liệu, báo nhỏ bằng `StatusBadge` `role="status"`). Mỗi trạng thái có `data-testid` theo spec. Mọi trạng thái của cùng một trang dùng cùng `PageLayout`.

## `shared/ui`

| Component | Dùng cho |
|---|---|
| `PageLayout` (+ `TopbarTitle`, `TopbarActions`) | `main` = thanh trên + trang; mọi trang đều bọc bằng nó. `padding-right: var(--page-inset-end)` (112: panel issue cạnh nhau đặt biến này trên `<html>`) |
| `PageMessage` (+ `PageMessageMuted`) | thông báo chiếm cả trang: không tìm thấy, chưa có dữ liệu |
| `Notice` | hộp thông báo trong trang (`default` / `error` / `warning` / `success`), có `title`, `actions` |
| `Button` | nút `primary` / `secondary` / `ghost`, mặc định `type="button"` |
| `IconLink` | như `IconButton` nhưng là `<a href>` (điều hướng), vd. "Mở trang đầy đủ" của panel. Ngoại lệ quy tắc hai lần: mới một nơi dùng, giữ ở `shared/ui` vì cùng họ `IconButton` (designer yêu cầu) |
| `IconButton` | nút vuông chỉ có icon, `label` làm tên truy cập + tooltip, `busy` → `disabled` + `aria-busy`; `tooltipSide` (mặc định như cũ) đặt phía tooltip |
| `MenuButton` (+ `MenuItem`, `MenuSeparator`, `menuItemClass`, logic phím thuần `menu-keys.ts`) | nút ⋯ + menu WAI-ARIA (`role="menu"`, mục `menuitem`), nằm ngay cạnh nút trong DOM, mở bên trái nút (không che nút hàng dưới) và lật lên khi thiếu chỗ; Escape trả focus nút, bấm ra ngoài đóng; trạng thái mở do cha giữ (mỗi lúc một menu). Dùng ở màn Thành viên (063) |
| `Dialog` | hộp thoại modal bằng `<dialog>` + `showModal()`: có mặt trong DOM = đang mở, bấm nền không đóng, Escape gọi `onDismiss` (hoặc `dismissible={false}`: không đóng, tự mở lại nếu Chrome vẫn đóng ở Escape lần hai). **Khác `IssuePanel`** (portal, không modal từ 112): hộp nằm tại chỗ cha đặt (vd. trong `member-row`) để locator theo hàng hoạt động; top layer lo hiện trên cùng và chặn phần còn lại. Cha tự trả focus khi đóng. Nền phủ `--scrim`. Mang `role="dialog"` tường minh (089). Nhận thuộc tính `data-*` và đặt lên chính `<dialog>` cạnh `data-testid` (vd. `data-kind`); `size="xl"` (960px, 098) và `busy` (`aria-busy`) là tuỳ chọn thêm, mặc định như cũ |
| `Tooltip` | chú thích hiện khi hover và focus, bọc một phần tử tương tác; `side` chọn phía (mặc định như cũ) |
| `TruncatedText` (+ logic thuần `tooltip-placement.ts`: `tooltipPlacement`, `oneLineOf`) | chữ dài (vd. description worklog, 113) hiện **một dòng** cắt "…" trong một `<button type="button">` (tên truy cập = chữ một dòng, không `aria-describedby`), toàn văn trong tooltip `role="tooltip"` portal vào `body`, `position: fixed` (không bị khung cuộn của bảng cắt), testid `<testId>-tooltip`, chỉ có trong DOM khi mở. Hover mở sau 150 ms, focus mở ngay, rê sang tooltip vẫn mở (đóng sau 100 ms khi chuột rời cả hai), Enter/Space/bấm chỉ mở, Esc đóng giữ focus, mất focus đóng, mỗi lúc một tooltip; dưới trigger 4px, lật lên khi thiếu chỗ, kẹp trong khung nhìn (cao quá thì cuộn bên trong). Khác `Tooltip` (nhãn ngắn của nút icon, CSS `::after`). Dùng ở trang Worklog theo ngày, khối "Đã log trên Jira" và bảng worklog đã log 101 của trang chat |
| `StatusBadge` | nhãn trạng thái `translating` / `failed` / `neutral`, luôn có chữ |
| `JaTag` | nhãn "JA" cho bản gốc tiếng Nhật |
| `Markdown` | **cách duy nhất** render markdown không tin cậy (sanitize, ADR-0014) |
| `Icons` | icon nét, `aria-hidden`, có `size` |

Huy hiệu sidebar (`NavBadge`): mặc định là cảnh báo có số; `tone: "neutral"` + `testId` là dấu trạng thái không số (vd. `nav-queue-paused`).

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
