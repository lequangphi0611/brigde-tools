# 061 — Vận hành translator chỉ admin: Hàng đợi, Tình trạng

- Trạng thái: done
- Tool: translator (route `/api/queue`, `/api/status*` và hai mục sidebar); dùng cơ chế nền tảng của 030 (`adminOnly`, cổng phân quyền, trang chưa được cấp quyền)
- Context: **Identity & Access** (chỉ dùng `adminOnly` có sẵn, không đổi domain); HTTP translator `apps/app/src/tools/translator/http/translator-api.ts`; web shell (`ToolNavItem`, `Sidebar`, guard route, `NoAccessPage`) và `apps/app/web/src/tools/translator/` (`tool.ts`, `routes.ts`)
- Cần UI: **không** (không cần Design Artifact: chỉ ẩn hai mục sidebar có sẵn và thêm một biến thể copy cho trang chưa được cấp quyền có sẵn của 030; copy chốt ở mục UI bên dưới, Câu hỏi 2)

> **Nguồn:** dòng 061 của `docs/product/roadmap.md` và dòng 061 của `docs/product/epics/platform.md` (replan 2026-12-09, mục 1): "Hàng đợi và Tình trạng là vận hành (ai yêu cầu, lỗi, chi phí), không phải bản dịch → `GET /api/queue`, `/api/status`, `/api/status/summary` gắn `adminOnly` (member có phiên → 403); giữ ngoại lệ probe loopback của CLI `service` khi không có phiên (029 D-11, ADR-0030); mục sidebar "Hàng đợi", "Tình trạng" và hai huy hiệu chỉ hiện với admin (member không gọi các API này); vào thẳng `/queue`, `/status` → trang chưa được cấp quyền (030). Không đụng `/api/onboarding` (guard `/` của 022, để 031)". Cỡ S, phụ thuộc 030 (✅).
>
> **Ghi chú lỗi thời:** spec 030 (mục "Phản biện story", ý 2, dòng 19) còn ghi 031 làm "hàng đợi chỉ gồm project được cấp" và gắn `adminOnly` cho `/api/queue`, `/api/status*`, `/api/onboarding`, `/api/unread`. Replan 2026-12-09 thay ý đó: hàng đợi **không lọc theo board**, Hàng đợi/Tình trạng khoá `adminOnly` ở 061; `/api/onboarding` và `/api/unread` vẫn là câu hỏi của 031. Lấy epic làm chuẩn.

## User story
Là admin chạy Bridge Tools, tôi muốn Hàng đợi và Tình trạng (thông tin vận hành: issue của mọi board, lỗi, ai yêu cầu) chỉ admin xem được, khoá ở server, để member được mời vào translator chỉ thấy bản dịch, không thấy vận hành và không bắn request bị từ chối liên tục.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** 030 đã có cơ chế `adminOnly` (chưa gắn route nào), 031 lo lọc dữ liệu đọc theo board. 061 chỉ gắn cờ cho ba route và ẩn hai mục; cỡ S hợp lý (khoảng nửa ngày).
2. **Server: không phải sửa cổng, chỉ đổi metadata.** Đã đọc `session-gate.ts` và `access-gate.ts`. Thứ tự hiện có đúng yêu cầu:
   - `GET /api/status*` từ loopback, **không phiên hợp lệ** (không cookie, token sai, hết hạn) → cổng phiên cho qua, không gắn người dùng → cổng phân quyền bỏ qua (`!user`) → 200. CLI `service` vẫn dò được.
   - Từ loopback **có phiên hợp lệ** → cổng phiên gắn người dùng → cổng phân quyền: buộc đổi mật khẩu → `403 password_change_required`; member → `decideRouteAccess` gặp `adminOnly` → `403 forbidden`; admin → 200.
   - Không phải loopback, không phiên → 401 như route thường.
   - `GET /api/queue` **không** nằm trong `OPERATIONAL_PROBE_PATHS`: không phiên → 401 ở mọi địa chỉ (không đổi).
   Việc phải làm ở server: thêm `adminOnly: true` cho ba route, sửa unit test 030 AC-8 ("không route nào adminOnly") thành danh sách đúng ba route này.
3. **Web: cơ chế của 030 chỉ lọc theo tool, chưa có mục/route chỉ admin trong một tool được cấp.** `visibleTools`/`toolAccessTarget` chỉ biết "thấy tool hay không"; member có translator vẫn thấy cả bốn mục. Cần mở rộng nhỏ ở shell: cờ `adminOnly` trên `ToolNavItem` (sidebar bỏ mục, nên hook huy hiệu `useBadge` không bao giờ mount → không poll) và một guard route chỉ admin chạy **sau** guard theo tool. Không làm kiểu "tool hệ thống thứ hai" (sẽ tách Hàng đợi/Tình trạng khỏi nhóm translator trên sidebar, đổi bố cục admin đã khoá).
4. **Biến thể copy mới cho trang chưa được cấp quyền.** Hai biến thể của 030 đều sai với trường hợp này: (a) "chưa được cấp tool nào", (b) "Bạn chưa được cấp quyền dùng Issue Translator" trong khi member đang dùng translator. Đề xuất biến thể (c) `data-reason="admin"` (Câu hỏi 2). Thứ tự guard giữ nguyên ưu tiên của 030: member **không** có translator mở `/queue` vẫn thấy biến thể (a)/(b) (030 AC-16 đã khoá).
5. **Fail open phía web khi chưa biết phiên** (như 030 D-8): lỗi mạng khi đọc `GET /api/session` → giữ mục, server vẫn chặn. Không thêm AC riêng.
6. **Rủi ro liền kề, ngoài phạm vi (để 031):** wizard `/onboarding` bước Môi trường đọc `GET /api/status` (`use-env-check.ts`). Member chỉ tới `/onboarding` khi app chưa có project nào (guard 022), lúc đó bước Môi trường sẽ nhận 403. 031 đã định ẩn `/onboarding` với member; 061 không sửa (Câu hỏi 3).
7. **Ngoại lệ probe với cookie sai**: từ loopback, cookie hết hạn vẫn được 200 ở `/api/status*` (hành vi 029, không đổi). Chỉ người trên máy server làm được, mà người đó đọc được `app.db`; chấp nhận như ADR-0030. 032 cân nhắc bỏ ngoại lệ.
8. **E2E đã khoá bị ảnh hưởng: không có.** Đã kiểm mọi spec có `role: "member"` (`030-tool-project-permissions.spec.ts`, `058-admin-area-invite-links.spec.ts`) và mọi spec dùng `/queue`, `/status`, `nav-queue`, `nav-status`: chỉ có 030 AC-15/AC-16 (member **không** tool, mong đợi vắng mục/trang chưa được cấp quyền: giữ nguyên) và 030 AC-19 (member POST `/api/queue/pause` → 403: route `write`, không đổi; phần `/queue` chạy bằng phiên admin). Các spec 006b, 009, 013b, 022 dùng admin mặc định `fake-user` → không đổi. Không cần re-lock.

## Acceptance criteria

```gherkin
Scenario: AC-1 Member có translator gọi API vận hành bị từ chối
  Given member "dong-nghiep" được cấp translator (project org:fake/1), có phiên hợp lệ
  When gọi GET /api/queue, GET /api/status, GET /api/status/summary (từ loopback và từ địa chỉ khác)
  Then mỗi lời gọi nhận 403 { "error": "forbidden" }
  And handler (read model queue/status) không chạy

Scenario: AC-2 Admin vẫn đọc được như trước
  Given admin có phiên hợp lệ
  When gọi GET /api/queue, GET /api/status, GET /api/status/summary
  Then mỗi lời gọi nhận 200 với nội dung như trước 061

Scenario: AC-3 Probe loopback không phiên vẫn qua (CLI service)
  Given socket là loopback và request không có cookie phiên (hoặc cookie sai / hết hạn)
  When gọi GET /api/status/summary và GET /api/status
  Then nhận 200 (có `problems`, có `build`)
  And GET /api/queue trong cùng điều kiện nhận 401 { "error": "unauthenticated" }

Scenario: AC-4 Có phiên thì probe không miễn phân quyền
  Given socket là loopback
  When member có phiên hợp lệ gọi GET /api/status/summary và GET /api/status
  Then nhận 403 { "error": "forbidden" }
  And khi tài khoản đó đang buộc đổi mật khẩu (060) thì nhận 403 { "error": "password_change_required" }

Scenario: AC-5 Không phải loopback, không phiên
  Given socket không phải loopback và không có cookie phiên
  When gọi GET /api/status/summary, GET /api/status, GET /api/queue
  Then nhận 401 { "error": "unauthenticated" }

Scenario: AC-6 Bảng route: đúng ba route chỉ admin
  When dựng app và đọc bảng route `/api/*`
  Then các route có adminOnly đúng là GET /api/queue, GET /api/status, GET /api/status/summary (tool "translator")
  And GET /api/onboarding, GET /api/unread và mọi route đọc khác của translator không có adminOnly

Scenario: AC-7 Sidebar của member không có Hàng đợi, Tình trạng và không gọi API vận hành
  Given Tình trạng đang có vấn đề và hàng đợi đang tạm dừng (với admin: huy hiệu "nav-status-alert" và "nav-queue-paused" đang hiện)
  And member có translator đăng nhập, mở "/"
  Then sidebar có "nav-inbox", "nav-backlog"
  And không có "nav-queue", "nav-status", "nav-status-alert", "nav-queue-paused"
  And trong ít nhất 7 giây sau khi trang tải (hơn hai chu kỳ poll 3 giây), trình duyệt không gửi request nào tới /api/queue, /api/status, /api/status/summary

Scenario: AC-8 Sidebar của admin không đổi
  Given cùng trạng thái như AC-7
  When admin mở "/"
  Then sidebar có "nav-inbox", "nav-backlog", "nav-queue", "nav-status" theo đúng thứ tự cũ
  And huy hiệu "nav-status-alert" và "nav-queue-paused" hiện

Scenario: AC-9 Member mở thẳng /queue, /status
  Given member có translator đăng nhập, hàng đợi có job của issue "ログイン画面が崩れる"
  When mở thẳng "/queue", rồi "/status", rồi "/queue?issue=I_A"
  Then mỗi lần thấy "no-access-page" với data-reason="admin" và data-tool="translator"
  And thấy copy biến thể chỉ admin (mục UI), link "no-access-account"
  And URL giữ nguyên, không có "queue-page", "status-page", không có tiêu đề issue
  And trình duyệt không gửi request tới /api/queue, /api/status, /api/status/summary
  And sidebar vẫn có "nav-inbox"; bấm "nav-inbox" mở Inbox bình thường

Scenario: AC-10 Thứ tự guard: không có tool thì vẫn là trang thiếu tool
  Given member không được cấp translator
  When mở thẳng "/queue" hoặc "/status"
  Then "no-access-page" có data-reason "no-tools" (không tool nào) hoặc "tool" (có tool khác), không phải "admin"

Scenario: AC-11 Lọc mục và guard route ở web (logic thuần)
  Given danh sách mục của translator có "Hàng đợi", "Tình trạng" khai adminOnly
  Then admin thấy cả bốn mục; member thấy "Inbox", "Backlog"
  And phiên chưa biết (lỗi mạng, chưa đăng nhập) giữ cả bốn mục (fail open, server vẫn chặn)
  And guard route chỉ admin trả "admin_only" cho member, null cho admin và khi chưa biết phiên
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (HTTP `app.request`, địa chỉ socket giả) | `apps/app/src/server/identity/access-gate.test.ts` |
| AC-2 | unit | `apps/app/src/server/identity/access-gate.test.ts` |
| AC-3 | unit | `apps/app/src/server/identity/access-gate.test.ts` |
| AC-4 | unit | `apps/app/src/server/identity/access-gate.test.ts` |
| AC-5 | unit | `apps/app/src/server/identity/access-gate.test.ts` |
| AC-6 | unit | `apps/app/src/server/api-route.test.ts` (sửa ca 030 AC-8) |
| AC-7 | e2e | `e2e/specs/061-translator-ops-admin-only.spec.ts` |
| AC-8 | e2e | `e2e/specs/061-translator-ops-admin-only.spec.ts` |
| AC-9 | e2e | `e2e/specs/061-translator-ops-admin-only.spec.ts` |
| AC-10 | e2e (một ca mới cho "/status" với member không tool; "/queue" đã có ở 030 AC-16) + unit router | `e2e/specs/061-translator-ops-admin-only.spec.ts`, `apps/app/web/src/app/router.test.ts` |
| AC-11 | unit (web) | `apps/app/web/src/app/identity/tool-access.test.ts` |

Ghi chú cho e2e-writer: phiên member như 030 (`harness.createAccount` + `harness.setAccess` + `harness.createSession`, thay cookie trong context); đếm request bằng `page.on("request")` lọc pathname; trạng thái "tạm dừng" tạo bằng `POST /api/queue/pause` với phiên admin; "Tình trạng có vấn đề" tạo như 009 (vd. `harness.setClaudeCliProbe` lỗi rồi kiểm lại bằng phiên admin). AC-7 kiểm admin thấy huy hiệu trước (cùng trạng thái) để chắc phần "không có" của member không đúng vì lý do khác.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): **Trang chỉ admin** (`ToolNavItem.adminOnly`, guard route chỉ admin, biến thể `admin` của trang chưa được cấp quyền). Sửa dòng **Mức truy cập route** (route `adminOnly` đầu tiên) và **Ngoại lệ probe vận hành** (061: có phiên member → 403).
- Aggregate / invariant / event: không đổi. Invariant mới ở mức HTTP (ghi ở `bounded-contexts/identity-access.md`): Hàng đợi, Tình trạng của translator là vận hành, chỉ admin.
- Port mới hoặc đổi: không.
- Migration: không.
- ADR cần viết: không (áp ADR-0031 đã Accepted; mở rộng web nhỏ, đảo ngược được).

## UI (nếu có)
Không cần Design Artifact. Chỉ:
- Sidebar: member không thấy hai mục `nav-queue`, `nav-status` (và huy hiệu đi kèm). Admin không đổi.
- `NoAccessPage` (030) thêm biến thể `data-reason="admin"`, `data-tool="<toolId>"`, cùng bố cục, cùng link `no-access-account` "Mở trang Tài khoản". Copy đề xuất (Câu hỏi 2):
  - Tiêu đề: "Không có quyền truy cập"
  - Nội dung: "Trang này chỉ dành cho admin. Liên hệ admin nếu bạn cần xem."
  - Dòng mờ: "Các trang khác của {toolName} vẫn dùng bình thường." (`{toolName}` = `ToolDefinition.name`, vd. "Issue Translator")

### Bổ sung sau review (orchestrator, không đổi AC đã khoá)
- Member không gọi API `adminOnly` ở nơi khác của translator: `useEnvCheck` (wizard `/projects/new` và `/onboarding`) chỉ bật `GET /api/status` và tự `POST /api/status/checks` khi `useIsAdmin()`; member dùng nhánh dự phòng `hostOfUrl`. Chưa biết phiên → không gọi. (Thay Câu hỏi 3: phần 403 của wizard được sửa ở 061.)
- `QueuePausedNote` (trang issue): member không có link `/queue`; copy member: "Hàng đợi dịch đang tạm dừng. Admin bật lại thì bản dịch mới sẽ tiếp tục." (admin giữ copy cũ).
- Backlog "Board chưa được quét": ẩn link "Xem trang Tình trạng" với member.

## Ngoài phạm vi
- `/api/onboarding`, `/api/unread`, chuông, ẩn nút ghi, lọc board, wizard `/onboarding` của member (031).
- Job riêng theo người yêu cầu, member thấy job của mình (dưới đường cắt).
- Bỏ ngoại lệ probe (032 cân nhắc).
- Trạng thái key của member (035, ở trang Tài khoản).
- Tải lại query theo SSE (052 đã ghi member không tải lại `queue`/`status`).

## Câu hỏi mở
- [ ] **1. Cơ chế web.** Thêm `adminOnly?: true` vào `ToolNavItem` (sidebar lọc theo `session.user.role`) + guard route chỉ admin (ném lỗi riêng, `RouteError` vẽ `NoAccessPage` biến thể `admin`), gọi sau `requireTool` ở `queueRoute`, `statusRoute`? **Đề xuất: có.** Phương án khác: tách thành tool hệ thống thứ hai (đổi bố cục sidebar, không chọn).
- [ ] **2. Copy biến thể chỉ admin.** Dùng copy ở mục UI, `data-reason="admin"`? **Đề xuất: có.** Phương án khác: dùng lại NotFound (che sự tồn tại của trang); không chọn vì 030 đã chọn "nói rõ thiếu quyền".
- [ ] **3. Wizard `/onboarding` của member (bước Môi trường đọc `/api/status` → 403).** **Đề xuất: để 031** (031 ẩn `/onboarding` với member); 061 không thêm AC.
- [ ] **4. Phạm vi kiểm "không gửi request" ở AC-7, AC-9: 7 giây.** **Đề xuất: giữ 7 giây** (hơn hai chu kỳ 3 giây, không kéo dài e2e quá nhiều).

## Kế hoạch implement
(Mỗi bước một commit `feat(<ctx>): … (061)`; chạy unit liên quan sau mỗi bước.)
1. **HTTP translator**: thêm `adminOnly: true` cho `GET /api/queue`, `GET /api/status`, `GET /api/status/summary` ở `translator-api.ts`; sửa ca 030 AC-8 trong `api-route.test.ts` thành AC-6; thêm ca AC-1…AC-5 vào `access-gate.test.ts`/`session-gate.test.ts`/`app.test.ts` (kiểm `OPERATIONAL_PROBE_PATHS` không đổi). Kiểm: `pnpm test apps/app/src/server`.
2. **Web shell, logic thuần**: `ToolNavItem.adminOnly`; hàm `visibleNavItems(tool, session)` và `adminRouteTarget(session)` cạnh `visibleTools` ở `app/identity/tool-access.ts`; copy biến thể `admin` trong `noAccessCopy`. Unit AC-11.
3. **Web shell, nối**: `Sidebar` dùng `visibleNavItems` (mục ẩn không mount `BadgedNavLink`); guard route chỉ admin trong `shared/router/tool-guard.ts` (đăng ký từ `app/router.tsx`, `shared/` không import `app/`), lỗi riêng; `RouteError` + `NoAccessPage` vẽ biến thể `admin`. Unit router (AC-10 phần thứ tự guard).
4. **Translator web**: `tool.ts` khai `adminOnly: true` cho "Hàng đợi", "Tình trạng"; `routes.ts` `queueRoute`, `statusRoute` gọi guard chỉ admin sau `requireTranslator`. Chạy e2e 061 (AC-7…AC-10) và toàn bộ e2e (006b, 009, 022, 030, 058 phải xanh không sửa).
5. **Docs**: `docs/product/tools/translator/README.md` (bảng màn hình: `/queue`, `/status` chỉ admin; dòng huy hiệu); comment `OPERATIONAL_PROBE_PATHS` ghi 061 (probe chỉ miễn khi không phiên). `pnpm verify`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 11 AC (6 unit server, 1 unit web, 4 e2e), Cần UI: không (copy biến thể chốt trong spec). Server chỉ đổi metadata, thứ tự cổng hiện có đúng (probe không phiên qua, có phiên member → 403). Web cần cờ `adminOnly` cho mục sidebar + guard route chỉ admin (030 chỉ lọc theo tool). Không e2e đã khoá nào bị ảnh hưởng. 4 câu hỏi mở, đều có đề xuất. Sửa `ubiquitous-language.md`, `bounded-contexts/identity-access.md`; không ADR |
| GATE 1 | 2026-12-09 | Orchestrator duyệt (uỷ quyền của user): Q1 cờ `adminOnly` trên `ToolNavItem` + guard route chỉ admin sau `requireTool`; Q2 copy biến thể `admin` như đề xuất; Q3 403 ở bước Môi trường của wizard `/onboarding` → để 031; Q4 cửa sổ kiểm "không request" 7 giây. Bỏ bước 2 design (Cần UI: không, dùng lại `no-access-page`) |
| 3 Khoá hành vi | 2026-12-09 | e2e 4 test (AC-7, AC-9 đỏ đúng lý do thiếu tính năng; AC-8, AC-10 xanh sẵn — ca bảo vệ hồi quy/thứ tự guard). Orchestrator duyệt GATE 3, chạy `pnpm e2e:lock` |
| 4 Implement | 2026-12-09 | 3 commit: 2312628 (server adminOnly + unit), 53abaf1 (web nav/guard/no-access admin), 114981e (docs) |
| 5 Verify | 2026-12-09 | Orchestrator chạy `pnpm verify`: 2411 unit, lock OK 25 file, 227 e2e xanh |
| 6 Review | 2026-12-09 | Reviewer: CHANGES_REQUESTED — should-fix `/projects/new` gọi `/api/status` mỗi 3s với member (hồi quy do 061); link `/queue` trong `issue-queue-paused`; nit link Tình trạng ở Backlog + docs/test. Orchestrator quyết sửa hết trong 061 (không đẩy 031): 4a18999 (`useIsAdmin` ở `shared/api/viewer-role.ts`, `useEnvCheck` chỉ gọi status khi admin — hết 403 ở cả wizard `/onboarding`; copy member cho hộp tạm dừng; ẩn link Backlog). Verify lại: 2413 unit, lock OK, 227 e2e. Vòng 2: orchestrator tự đọc diff sửa (nhỏ, đúng finding), không gọi reviewer lần nữa |
| 7 Đóng | 2026-12-09 | Spec done, roadmap ✅; hướng dẫn translator đã cập nhật (114981e); không ADR mới. Push nhánh, không PR (theo rule phiên) |
