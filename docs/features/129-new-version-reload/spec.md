# 129 — Gợi ý "Có bản mới — Tải lại" cho tab mở từ trước deploy

- Trạng thái: done
- Tool: platform (shell web dùng chung mọi tool)
- Context: shell web (`apps/app/web/src/app/new-version/`, feature mới ở `app/`, gắn vào `app/shell/AppShell.tsx`). Server: dùng nguyên `GET /api/health` công khai có `build` (ADR-0026/029 D-11); thay đổi duy nhất: trả `index.html` kèm `Cache-Control: no-cache` (D-8, theo tư vấn `solution-advisor`). Harness, migration, context **Có gì mới**: **không đổi**
- Cần UI: có

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 2 điểm 3 (gộp vào epic: tab mở từ trước deploy chạy JS cũ → phát hiện bản mới, gợi ý tải lại, sau tải lại modal hiện), GATE 1 điểm 7 (không SSE cho "Có gì mới"), mục 4 dòng "Đẩy tới tab đang mở", mục 10 dòng 129, M3, "Câu hỏi còn mở" 2 (129 khuyến nghị **có** một dòng nháp chung) và 4 (gợi ý chứ không tự tải lại, kiểm khi tab focus lại), "ADR cần viết" 2 (không ADR riêng nếu chỉ đọc lại build-info sẵn có), bảng thuật ngữ đề xuất (`NewVersionAvailable`). `docs/product/roadmap.md` dòng 129. Spec 126 (modal, D-1: modal hỏi mỗi lần nhánh có sidebar được gắn). ADR-0026 (`build-info.json`, `version` = id release), ADR-0027 (deploy/rollback), ADR-0037 (luồng đẩy), ADR-0059. Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE).

## User story
Là người dùng app (admin hoặc member, ở mọi tool), khi tôi đang để app mở trên trình duyệt mà owner deploy bản mới, tôi muốn trang đang mở báo cho tôi "Có bản mới" kèm nút "Tải lại" (không tự tải lại khi tôi đang làm dở), để tôi chủ động tải lại lúc tiện, dùng đúng bản mới và thấy hộp "Có gì mới" nếu có thay đổi tôi chưa xem.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- **Chưa có cơ chế nào giống vậy trong web.** `grep -rni "version\|reload\|api/health" apps/app/web/src` (bỏ test): không có chỗ nào đọc phiên bản server hay gợi ý tải lại; các listener `focus`/`visibilitychange` có sẵn chỉ để tải lại query của trang (`app/admin/members/use-members.ts:8-19`, `app/identity/use-account-ai-key.ts:18-28`). Web không lazy-load chunk (`grep "import(\|lazy("` rỗng; chỉ có SharedWorker của luồng đẩy).
- **Web không biết phiên bản JS của chính nó lúc build:** `vite.config.ts` không nhúng hằng nào; `version` của `build-info.json` là id release do lệnh deploy ghi **trước** `pnpm build` (`apps/app/src/cli/service/deploy-service.ts:430-455`) nhưng web không đọc file đó. Nhúng lúc build cũng không dùng được cho e2e (e2e build web một lần, phiên bản của app fake đổi lúc chạy qua harness) và chế độ dev.
- **Server đã lộ phiên bản qua route công khai:** `GET /api/health` (`{ tool: "app", access: "read", public: true }`) trả `{ ok: true, app: "bridge-tools", build: { version, commit } }` (`apps/app/src/server/app.ts:62`), không cần phiên (dùng được ở trang đăng nhập), CLI `service` dò app bằng route này (khoá `ok`, `build`). `version`: id release `YYYYMMDD-HHmmss` (mỗi lần deploy một giá trị mới, rollback về id cũ), `dev` khi chạy từ mã nguồn (kể cả `pnpm dev`), `unknown` khi file hỏng (`apps/app/src/shared/infrastructure/build-info.ts`). Đếm vào số đo request/phút của `/status` (`shouldCountRequest`, chỉ bỏ `/api/events`).
- **App fake:** `buildInfo` là `HarnessBuildInfo` (mặc định `dev`, `reset` về `dev`), đặt lúc chạy bằng `POST /__test__/build-info` (`harness.setBuildInfo`, `e2e/support/harness.ts:403`); route này **tự phát mọi chủ đề** đẩy + kiểm lại kết nối (`AUTO_SIGNAL_PATH`, `apps/app/src/test-harness/routes.ts:20,49`). `GET /api/health` của app fake trả `harnessBuildInfo.get()`. Mô phỏng restart: `harness.dropPushConnections()`; chặn nối lại: `harness.refusePush(true)`; đợt Có gì mới nạp khi app đang chạy: `harness.seedWhatsNewBatches` (mô phỏng deploy, 125/126). E2E giả lập "rời tab rồi quay lại" bằng hàm `refocus` (ghi đè `document.visibilityState` + phát `visibilitychange` và `focus`, `e2e/specs/114-shared-app-key.spec.ts:379-388`).
- **Luồng đẩy (052, ADR-0037):** `invalidateAll` (lần `open` đầu, `open` lại sau khi mất luồng, `closed`/`unauthenticated`, chủ đề `app.session`) tải lại **mọi query đang bật** trừ phiên; tab ẩn thì chỉ đánh dấu cũ, tải khi hiện lại (`shared/api/change-feed/controller.ts`). Deploy dừng server → luồng `closed` → nối lại vào server mới → `open`. Trang chưa đăng nhập: luồng `unauthenticated`; sau đăng nhập `reconnectChangeFeed` → `open`.
- **Mặc định query:** `retry: false`, `staleTime: 0`, `refetchOnWindowFocus: true` (`app/query-client.ts`); TanStack 5 chỉ nghe `visibilitychange`, không nghe `focus` của cửa sổ (`use-members.ts:8`).
- **Shell:** `AppShell` là component của route gốc, sống suốt vòng đời trang; nhánh có sidebar (`hasSidebar`) và nhánh không sidebar (`/setup`, `/login`, `/change-password`, `/invite/*`) cùng nằm dưới nó. Modal 126 (`WhatsNewHost`) chỉ ở nhánh có sidebar và hỏi `GET /api/whats-new` mỗi lần nhánh đó được gắn → **tải lại trang là đủ để modal hiện** nếu có đợt chưa xem; không cần đổi gì ở 126.
- **E2E đã khoá chạm phiên bản:** chỉ `020a` (`setBuildInfo` rồi `goto`/`reload`, kiểm `status-build-version`); AC-4 đổi phiên bản trong lúc `/status` đang mở rồi `reload` → gợi ý có thể hiện thoáng qua trước `reload`, không ảnh hưởng điều kiện kiểm của 020a. Spec 114/115/116 ghi thân mọi response `/api/*` để tìm bí mật: thân `/api/health` không có bí mật.

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 129 và M3. Không thêm chủ đề SSE, không tự tải lại, không trang lịch sử.
2. **"Tab biết mình là bản nào" là điểm khó duy nhất.** Ba cách (xem D-2): (a) mốc = phiên bản server trả lời lần kiểm đầu tiên sau khi trang tải; (b) server chèn phiên bản vào `index.html`; (c) Vite nhúng lúc build. Chọn (a): không đổi server, không đổi cách phục vụ tĩnh/CSP, dựng được trong e2e bằng harness có sẵn. Rủi ro còn lại của (a): server đổi bản đúng trong khoảng vài chục ms giữa lúc tải JS và lần kiểm đầu → tab lấy nhầm bản mới làm mốc, không báo. Chấp nhận (deploy dừng server vài giây; JS vừa tải xong từ chính server đó).
3. **"Kiểm khi focus lại" không đủ cho người đang nhìn app lúc deploy** (cổng dùng thật M3: "deploy trong lúc một người đang mở app"): họ không rời tab nên không có sự kiện focus. Nhưng deploy luôn làm luồng đẩy đứt rồi nối lại → `invalidateAll` có sẵn tải lại mọi query đang bật. → Query phiên bản để **bật**: được tải lại khi luồng nối lại mà **không** thêm chủ đề SSE (GATE 1 giữ nguyên) và không thêm khoá vào bảng chủ đề.
4. **Trang đăng nhập/link mời/thiết lập:** người mở trang đăng nhập từ trước deploy rồi đăng nhập bằng JS cũ có thể gặp lỗi khó hiểu nếu API đổi. `/api/health` công khai → gợi ý hiện ở **mọi** trang (D-4), không lộ gì mới (route này đã công khai từ 029).
5. **Mốc không được đặt lại khi điều hướng client/đăng nhập/đăng xuất** (vẫn là cùng JS cũ). → mốc giữ một lần cho mỗi lần tải trang (D-2), AC-6 khoá.
6. **Rollback:** server quay về đúng bản của tab → JS của tab lại khớp → gợi ý biến mất (D-3). Rẻ, đúng.
7. **Chế độ dev / chạy từ mã nguồn:** `version` luôn `dev` qua mọi lần restart (`pnpm dev`) → không bao giờ báo (AC-7). Muốn thấy gợi ý khi dev phải tự tải lại — chấp nhận.
8. **Cỡ:** S–M, ~0,5 ngày: một feature web nhỏ (logic thuần, api, hook, một thanh thông báo), gắn vào shell, docs. Không server, không harness, không migration. Không tách.
9. **Nháp Có gì mới của 129:** có ghi chú, một dòng `tool: "app"`, `audience: "everyone"`, `kind: "feature"` (epic "Câu hỏi còn mở" 2). Câu chữ do bước soạn nháp (6b), không phải analyst.

## Quyết định thiết kế (analyst; khuyến nghị để orchestrator tự duyệt GATE 1 theo quyền uỷ; tóm tắt vào ADR-0059 "Quyết định (129)", Proposed)

### D-1. Nguồn phiên bản server: `GET /api/health` có sẵn
- Web đọc `build.version` (chuỗi khác rỗng) của `GET /api/health`. Không thêm route, không thêm header phiên bản lên `/api/*`, không đổi thân `/api/health` (CLI `service` cũng đọc; sau này đổi hình phải giữ `build.version` cho cả hai). Thân sai hình / thiếu `build.version` / không phải chuỗi / chuỗi rỗng = **lần kiểm hỏng** (bỏ qua, như lỗi mạng).
- DTO khai báo lại ở `app/new-version/api.ts` (luật web không import server); `getJson` + timeout `REQUEST_TIMEOUT_MS` (10 giây) của `shared/api`.

### D-2. Mốc phiên bản của tab
- **Mốc** = `build.version` của **lần kiểm thành công đầu tiên** trong vòng đời trang (một lần tải tài liệu). Lần kiểm đầu chạy ngay khi shell gắn lần đầu. Lần đầu hỏng → mốc lấy ở lần thành công kế tiếp.
- Mốc **không đổi** khi điều hướng client, đăng nhập, đăng xuất, đổi mật khẩu, nhánh shell đổi (có/không sidebar), `queryClient.clear()` của đăng xuất. Chỉ tải lại trang (tài liệu mới) mới đặt mốc mới. Cách giữ (khuyến nghị): biến cấp module của `use-new-version.ts` hoặc component gắn ở vị trí ổn định trong `AppShell` (cùng một vị trí ở cả hai nhánh) — implementer chọn, AC-6 khoá hành vi.
- Không so `commit` (có thể `null`, ADR-0026); không diễn giải `version` (không so lớn/nhỏ).

### D-3. Khi nào hiện / ẩn gợi ý
- **Hiện** ⇔ đã có mốc **và** phiên bản của lần kiểm thành công gần nhất **khác** mốc (so chuỗi chính xác). `dev`, `unknown` là chuỗi như mọi chuỗi khác: `dev`→`dev` không hiện; mốc thật → `unknown` hiện (server đã là bản khác).
- **Ẩn lại** khi một lần kiểm thành công sau đó trả đúng mốc (rollback về bản của tab). Lần kiểm hỏng không đổi gì (gợi ý đang hiện vẫn hiện, đang ẩn vẫn ẩn), không báo lỗi.
- **Không bao giờ tự tải lại**, không giữ focus, không chặn thao tác, không có nút đóng/"để sau" (gợi ý nhỏ, không chặn; tải lại lúc tiện). Gợi ý còn đó suốt các lần điều hướng client cho tới khi tải lại hoặc ẩn theo rollback.

### D-4. Lúc kiểm (không thêm chủ đề SSE)
Query `["app", "server-version"]` **bật** (theo mặc định app: `staleTime: 0`, `retry: false`), có nghĩa được kiểm lại ở:
1. lần gắn đầu của shell (tải trang);
2. tab hiện lại (`visibilitychange` → visible, TanStack có sẵn) **và** cửa sổ nhận focus (`focus` của `window`, thêm listener như `use-members.ts`; TanStack 5 không nghe sự kiện này);
3. mọi lần `invalidateAll` của luồng đẩy có sẵn (luồng mở/nối lại sau khi mất — đúng lúc server vừa restart sau deploy —, `closed`/`unauthenticated`, chủ đề `app.session`); tab ẩn thì chờ tới khi hiện lại.
- Không poll theo chu kỳ, không thêm chủ đề vào `topics.ts`, không thêm khoá vào bảng chủ đề, không thêm vào `REREAD_AFTER_IN_FLIGHT`. Kiểm trùng (focus + `visibilitychange` cùng lúc) vô hại: TanStack gộp lần đang chạy.
- Hiện ở **mọi trang**, cả trang không sidebar (`/login`, `/setup`, `/change-password`, `/invite/*`) và cho người chưa đăng nhập (route công khai). Mỗi tab một gợi ý; các tab khác tự kiểm riêng.

### D-5. Tải lại
- Nút "Tải lại" gọi `window.location.reload()` (tải lại đúng URL đang ở; không về `/`). Sau tải lại: mốc mới = bản hiện tại → không còn gợi ý; nhánh có sidebar gắn lại → modal 126 tự hỏi và hiện nếu có đợt chưa xem (không đổi 126). Trang có `beforeunload` (nếu có) để trình duyệt hỏi như bình thường.

### D-6. Trình bày (đề xuất, designer chốt)
- Một thanh/thẻ thông báo **không modal**, vùng `role="status"` (đọc một lần khi hiện, không giật focus), chữ "Có bản mới." + nút "Tải lại" (`Button`). Copy đề xuất: chữ "Có bản mới của Bridge Tools." (chốt ở design; AC chỉ khoá cụm "Có bản mới" và tên nút "Tải lại").
- Cùng một dáng ở trang có và không có sidebar; không đẩy lệch bố cục trang đang làm (khuyến nghị: nổi cố định ở cạnh dưới, kiểu snackbar, không che nút chính của trang và của panel issue 112; ở < 900px vẫn trong khung nhìn). Designer chọn chỗ đặt, token, thứ tự Tab.
- Nằm dưới modal 126 / mọi `Dialog` (top layer): `Dialog` mở thì gợi ý bị phủ như phần còn lại của trang — chấp nhận.

### D-8. HTML không được cache theo heuristic (thêm ở GATE 1 theo `solution-advisor`)
- Mọi response trả `index.html` (đường `/` qua `serveStatic({ root })` và đường dự phòng SPA `app.get("*", …)` ở `apps/app/src/server/app.ts`) mang `Cache-Control: no-cache`; asset có tên băm (`/assets/*`) giữ nguyên. Lý do: response không có `Last-Modified`/`ETag` nên trình duyệt có thể cache theo heuristic khi điều hướng thường → mốc lấy nhầm bản mới cho JS cũ. Không đổi gì khác của phục vụ tĩnh.
- Ràng buộc cài đặt (advisor): giữ `{ mốc, lần kiểm thành công gần nhất }` ở **state cấp module** cập nhật khi fetch thành công, không suy từ `data` của query (`queryClient.clear()` khi đăng xuất xoá cache); gắn `<NewVersionHost />` ở **một** vị trí ổn định của `AppShell` (vd. Fragment `[nội dung nhánh, <NewVersionHost />]`), không gắn riêng vào từng nhánh; lần kiểm hỏng không đổi state, không `retry`, không so `commit`.

### D-7. Chỗ đặt code (ADR-0017, `apps/app/web/CLAUDE.md`)
```
apps/app/web/src/app/new-version/
  index.ts                      # export NewVersionHost
  api.ts                        # DTO HealthBuildDto, serverVersionQueryKey = ["app","server-version"], fetchServerVersion (kiểm hình → string | lỗi)
  new-version-logic.ts (+test)  # parseServerVersion(json), nextBaseline(baseline, latest), newVersionAvailable(baseline, latest)
  new-version-copy.ts
  use-new-version.ts            # query bật + listener focus cửa sổ + giữ mốc (D-2) → { available: boolean, reload }
  NewVersionHost.tsx            # null khi không có gợi ý
  NewVersionNotice.tsx + NewVersionNotice.module.css
apps/app/web/src/app/shell/AppShell.tsx   # + <NewVersionHost /> ở cả hai nhánh, vị trí ổn định
```
- `app/new-version` chỉ import `shared/`; component không gọi `fetch`; không `dangerouslySetInnerHTML`; CSS module không mã màu (`architecture.test.ts` có sẵn).

## Acceptance criteria
Trừ khi ghi khác: app fake sau `reset`, phiên admin mặc định `fake-user`. "V1" = `{ version: "20261222-090000", commit: null }`, "V2" = `{ version: "20261222-100000", commit: null }` đặt bằng `harness.setBuildInfo`. "Gợi ý" = phần tử `new-version-notice`; "nút Tải lại" = `new-version-reload`. "Rời tab rồi quay lại" = hàm `refocus` như e2e 114. "Mô phỏng deploy" = `setBuildInfo(V2)` (+ `seedWhatsNewBatches` khi AC nêu) rồi `dropPushConnections()`.

```gherkin
Scenario: AC-1 Đang nhìn app lúc deploy: gợi ý hiện không cần rời tab; tải lại thì modal Có gì mới hiện
  Given server ở V1, không có đợt nào; admin mở trang chính
  Then không có gợi ý
  When mô phỏng deploy: nạp đợt "2026-12-22-moi" (một mục tool "app" audience "everyone") rồi setBuildInfo(V2) rồi dropPushConnections, không rời tab
  Then gợi ý hiện, chứa "Có bản mới", có nút "Tải lại"
  And không có modal whats-new-dialog (tab cũ không tự hỏi lại Có gì mới)
  When admin bấm nút Tải lại
  Then trang tải lại đúng URL trước đó
  And không còn gợi ý
  And modal whats-new-dialog hiện với nhóm "2026-12-22-moi"

Scenario: AC-2 Kiểm khi rời tab rồi quay lại (luồng đẩy không nối lại được)
  Given server ở V1; admin mở trang chính
  And refusePush(true) rồi dropPushConnections (luồng đẩy mất, không nối lại)
  When setBuildInfo(V2)
  And admin rời tab rồi quay lại
  Then gợi ý hiện
  And có ít nhất một GET /api/health sau lần quay lại

Scenario: AC-3 Không tự tải lại; gợi ý theo người dùng qua điều hướng
  Given server ở V1; admin mở trang chính; trang được đánh dấu bằng page.evaluate (vd. window.__mark = 1)
  When setBuildInfo(V2) và admin rời tab rồi quay lại
  Then gợi ý hiện
  When chờ 5 giây, rời tab rồi quay lại thêm một lần, phát signalChange("all")
  Then dấu window.__mark vẫn còn (trang chưa bị tải lại)
  When admin điều hướng bằng sidebar sang "Tài khoản"
  Then gợi ý vẫn hiện, dấu window.__mark vẫn còn

Scenario: AC-4 Không có đợt nào: tải lại không hiện modal, áp cho member ở mọi tool
  Given server ở V1, không có đợt; member "mem-w" chỉ có worklog-assistant, có phiên riêng, mở trang chính (về /worklog-assistant)
  When setBuildInfo(V2), mem-w rời tab rồi quay lại
  Then gợi ý hiện
  When mem-w bấm nút Tải lại
  Then không còn gợi ý, URL vẫn là trang trước khi tải lại, không có modal whats-new-dialog

Scenario: AC-5 Trang đăng nhập cũng có gợi ý
  Given server ở V1; một trình duyệt chưa đăng nhập mở "/login"
  When setBuildInfo(V2) và rời tab rồi quay lại
  Then gợi ý hiện trên trang đăng nhập
  When bấm nút Tải lại
  Then vẫn ở trang "/login", không còn gợi ý

Scenario: AC-6 Mốc không đặt lại khi đăng nhập trong cùng tab
  Given server ở V1; một trình duyệt chưa đăng nhập mở "/login", không có gợi ý
  When setBuildInfo(V2) (không rời tab)
  And đăng nhập bằng tài khoản admin trên trang đăng nhập (không tải lại trang)
  Then trang đích hiện gợi ý (không cần rời tab), không cần tải lại

Scenario: AC-7 Chạy từ mã nguồn / cùng phiên bản: không báo nhầm
  Given server ở "dev" (mặc định sau reset); admin mở trang chính
  When dropPushConnections (mô phỏng restart, luồng nối lại), rồi admin rời tab rồi quay lại
  Then không có gợi ý
  Given server ở V1; admin tải lại trang chính
  When setBuildInfo(V1) lần nữa (cùng phiên bản), rời tab rồi quay lại
  Then không có gợi ý

Scenario: AC-8 Lần kiểm lỗi: không báo, không đổi; quay về bản của tab thì gợi ý biến mất
  Given server ở V1; admin mở trang chính
  And GET /api/health bị chặn bằng page.route (abort)
  When setBuildInfo(V2), rời tab rồi quay lại
  Then không có gợi ý, không có thông báo lỗi mới trên trang (không role="alert" mới)
  When gỡ chặn, rời tab rồi quay lại
  Then gợi ý hiện
  When chặn lại GET /api/health, rời tab rồi quay lại
  Then gợi ý vẫn hiện
  When gỡ chặn, setBuildInfo(V1) (mô phỏng rollback về bản của tab), rời tab rồi quay lại
  Then không còn gợi ý

Scenario: AC-9 Gợi ý nằm trong khung nhìn, dùng được bằng bàn phím
  Given server ở V1; admin mở trang chính ở khung 1280×800, và ở khung 390×700
  When setBuildInfo(V2), rời tab rồi quay lại
  Then ở cả hai khung: gợi ý nằm trong khung nhìn mà không cần cuộn, không gây cuộn ngang trang
  And gợi ý có role="status"; focus không bị chuyển vào gợi ý khi nó hiện
  And nút Tải lại tới được bằng phím Tab và kích hoạt được bằng Enter (trang tải lại, không còn gợi ý)

Scenario: AC-10 Logic thuần (unit)
  Then parseServerVersion: { ok: true, app: "bridge-tools", build: { version: "20261222-100000", commit: null } } → "20261222-100000";
       build.version "dev" / "unknown" → chính chuỗi đó; {} / build null / version số / version "" → lỗi (lần kiểm hỏng)
  And nextBaseline: (null, "A") → "A"; ("A", "B") → "A"; (null, lỗi) → null
  And newVersionAvailable: (null, "A") → false; ("A", "A") → false; ("A", "B") → true; ("dev", "dev") → false;
       ("20261222-090000", "unknown") → true; ("A", null — chưa có lần kiểm thành công sau mốc) → false

Scenario: AC-11 Ranh giới kiến trúc
  Then (unit, web/src/architecture.test.ts có sẵn) app/new-version chỉ import shared/ và trong app/; component không gọi fetch; không dangerouslySetInnerHTML; CSS module không mã màu
  And shared/api/change-feed/topics.ts không có chủ đề hay khoá query mới cho 129 (reviewer kiểm diff; không test riêng)

Scenario: AC-12 index.html không cache theo heuristic (unit)
  Given app server có web/dist/index.html
  When GET "/" và GET "/mot-duong-spa" (đường dự phòng)
  Then cả hai trả index.html với header Cache-Control: no-cache
  And GET một file /assets/<tên băm>.js không mang Cache-Control: no-cache
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (`seedWhatsNewBatches`, `setBuildInfo`, `dropPushConnections`) | `e2e/specs/129-new-version-reload.spec.ts` |
| AC-2 | e2e (`refusePush`, `dropPushConnections`, `refocus`, đếm request) | cùng file |
| AC-3 | e2e (`page.evaluate` dấu cửa sổ, `signalChange("all")`) | cùng file |
| AC-4 | e2e (`createAccount`, `setAccess`, `createSession`, browser context riêng) | cùng file |
| AC-5 | e2e (context chưa đăng nhập) | cùng file |
| AC-6 | e2e (context chưa đăng nhập, đăng nhập qua form) | cùng file |
| AC-7 | e2e + unit (`newVersionAvailable("dev","dev")`) | cùng file |
| AC-8 | e2e (`page.route` abort `/api/health`) + unit | cùng file |
| AC-9 | e2e (hai kích thước khung nhìn, phím) | cùng file |
| AC-10 | unit `apps/app/web/src/app/new-version/new-version-logic.test.ts` (+ `api.test.ts` nếu tách kiểm hình) | — |
| AC-11 | unit `apps/app/web/src/architecture.test.ts` (có sẵn) + review | — |
| AC-12 | unit `apps/app/src/server/app.test.ts` | — |

**Ghi chú cho e2e-writer:** không sửa harness (mọi thứ cần đã có: `setBuildInfo`, `dropPushConnections`, `refusePush`, `signalChange`, `seedWhatsNewBatches`, `createAccount`/`setAccess`/`createSession`). `setBuildInfo` tự phát mọi chủ đề đẩy (→ `invalidateAll` → query bật có thể kiểm ngay): AC-2 tắt luồng trước để cô lập lần kiểm do quay lại tab; các AC khác không phụ thuộc lần kiểm nào gây ra gợi ý, chỉ chờ gợi ý hiện (`T10`). Đặt V1 bằng `setBuildInfo` **trước** `goto` để mốc là V1. Đếm request bằng `page.on("request")` theo `method` + `pathname`. Không dựa vào chữ copy ngoài "Có bản mới" và tên nút "Tải lại". Mọi spec e2e đã khoá khác không đổi (020a vẫn qua: chỉ kiểm `status-build-*`).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, draft 129): **Gợi ý bản mới** (`NewVersionHost`, `NewVersionNotice`, feature `app/new-version/` của web) và **Mốc phiên bản của tab** (`build.version` của lần kiểm thành công đầu tiên trong một lần tải trang). Khác **Đợt phát hành**: gợi ý chỉ nói "server đã là bản khác", không nói nội dung.
- Aggregate / invariant / event: không. Invariant phía web: không bao giờ tự tải lại; mốc một lần mỗi lần tải trang.
- Port mới hoặc đổi: không. Route: không mới; web thành người dùng thứ hai của `GET /api/health` (sau CLI `service`).
- ADR: **không ADR riêng** (epic "ADR cần viết" 2: không chạm mọi request, không thêm endpoint chung; chỉ đọc lại build-info có sẵn). Thêm mục **"Quyết định (129)"** (Proposed) vào ADR-0059: nguồn phiên bản, mốc, lúc kiểm, không tự tải lại, phương án đã loại. `bounded-contexts/whats-new.md`: một dòng "129 không thuộc context này".

## UI (nếu có)
Canvas (GATE 2 tự duyệt theo quyền uỷ): https://claude.ai/artifact/8iaFZLA4UefvqnBZJ5Eg5v — artboard `Main` (sidebar 1280×800), `Panel` (panel issue `side`), `Login`, `Dark` (focus bàn phím trên nút), `Narrow` (390×700). Stylesheet đề xuất `project/new-version.css` trên canvas (phần "ĐỀ XUẤT NewVersionNotice.module.css").

- **Dáng:** thẻ nổi một hàng: chấm `--ai` 8px (`aria-hidden`), câu `.t-ui` màu `--ink`, nút `Button` primary. `display:flex; align-items:center; gap: var(--space-3)`; padding `--space-2 --space-2 --space-2 --space-4`; viền `1px var(--border)`, bo `--radius-lg`, nền `--bg`, bóng `--shadow-popover`.
- **Vị trí:** `position: fixed; z-index: 43; bottom: var(--space-4)`, góc dưới-trái vùng nội dung (không che nút Lưu dính đáy bên phải của trang Quy tắc worklog). `data-layout="sidebar"` → `left: calc(var(--sidebar-width) + var(--space-4))`; `data-layout="plain"` → `left: var(--space-4)`. Dưới 900px: `left`/`bottom` = `--space-3`, `max-width: calc(100% - 2 * var(--space-3))`. `html[data-issue-panel="side"] .notice[data-layout="sidebar"]` → `max-width: calc(var(--list-min) - 2 * var(--space-4))`. z-index 43 trên panel (41) và sidebar (42); modal 126 ở top layer phủ lên thẻ.
- **State:** chỉ một state hiện (có bản mới); không có bản mới → không render gì. Không loading/error hiển thị (lần kiểm hỏng không đổi gì, D-3).
- **Copy:** câu `Có bản mới của Bridge Tools.`; nút `Tải lại` (không `aria-label`). Không tiêu đề, không nút đóng, không chữ phụ.
- **Thuộc tính:** gốc `<div role="status" data-testid="new-version-notice" data-layout="sidebar|plain">`; chấm `<span aria-hidden="true">`; câu `<p>`; nút `<Button variant="primary" type="button" data-testid="new-version-reload">`. `NewVersionNotice` nhận prop `layout`, `AppShell` truyền theo `hasSidebar(pathname)`; thẻ gắn một lần ở vị trí ổn định (D-8), gắn sau nội dung nên đứng cuối thứ tự Tab; focus không bị chuyển vào thẻ.
- **Quyết định GATE 2 (orchestrator, ghi vào "Cần user xác nhận"):** giữ bóng `--shadow-popover` (nới quy tắc "chỉ menu/popover đổ bóng" vì thẻ nổi trên nội dung); giữ chấm `--ai`; vùng `role="status"` chèn vào DOM cùng nội dung (giữ D-7; một số trình đọc màn hình có thể không đọc, ghi nhận); chỗ thẻ còn che (khung hẹp che một phần thanh Lưu worklog, panel kiểu phủ/khung hẹp che góc dưới-trái panel) → chấp nhận, story sau nếu phiền.

## Ngoài phạm vi
- Tự tải lại (kể cả "tải lại khi rảnh"), đếm ngược, nút đóng/"để sau".
- Chủ đề SSE / tín hiệu đẩy riêng cho phiên bản hay "Có gì mới"; poll theo chu kỳ.
- Header phiên bản trên `/api/*`, chèn phiên bản vào `index.html`, nhúng phiên bản lúc build Vite.
- Hiện nội dung bản mới trong gợi ý (đó là việc của modal 126 sau tải lại); hiện phiên bản/commit cho người dùng.
- Tải lại mọi tab cùng lúc; đồng bộ giữa các tab.
- Thay đổi `/api/health`, CLI `service`, harness, 126.
- Đo xem ai đã thấy/bấm gợi ý (epic: không telemetry).

## Câu hỏi mở
Không câu nào chặn. Mỗi câu kèm khuyến nghị; orchestrator chốt theo khuyến nghị trừ khi có lý do khác.
- [x] 1. **Gợi ý hay tự tải lại; kiểm lúc nào** (epic câu 4). Khuyến nghị: gợi ý, không tự tải lại; kiểm khi gắn, khi tab hiện lại / cửa sổ focus, và khi luồng đẩy nối lại (qua `invalidateAll` có sẵn, không chủ đề mới) — D-3, D-4. Lý do thêm "luồng nối lại": người đang nhìn app lúc deploy không có sự kiện focus (cổng dùng thật M3).
- [x] 2. **Nguồn phiên bản.** Khuyến nghị: `GET /api/health` công khai có sẵn, mốc = lần kiểm thành công đầu tiên của trang (D-1, D-2). Loại: chèn vào `index.html` (đổi phục vụ tĩnh), nhúng lúc build (không dựng được trong e2e/dev), header trên mọi `/api/*` (chạm mọi request, cần ADR riêng).
- [x] 3. **Hiện ở trang đăng nhập/thiết lập/link mời?** Khuyến nghị: có, mọi trang (D-4). Không lộ gì mới (route đã công khai từ 029, cùng `version`/`commit`). Không route mới nên không có câu "mở cho ai".
- [x] 4. **Nút đóng / "để sau"?** Khuyến nghị: không (D-3): gợi ý nhỏ, không chặn, cùng hướng "không nút X" đã chốt ở 126. Nếu owner thấy phiền khi dùng thật → story sau.
- [x] 5. **Rollback về đúng bản của tab làm gợi ý biến mất?** Khuyến nghị: có (D-3), so chuỗi khác mốc chứ không "đã từng khác".
- [x] 6. **Nháp Có gì mới của 129.** Khuyến nghị: có ghi chú, một dòng `app`/`everyone`/`feature` (epic câu 2); câu chữ do bước 6b.
- [x] 7. **ADR.** Khuyến nghị: không ADR mới; mục "Quyết định (129)" trong ADR-0059 (đã thêm, Proposed) — epic "ADR cần viết" 2.

## Cần kiểm chứng (máy Windows thật, không chặn implement)
- Sau "Tải lại", trình duyệt lấy `index.html` mới (tên file JS băm mới) chứ không dùng bản cache: `serveStatic` không đặt `Cache-Control`; tải lại thường của Chrome/Edge kiểm lại tài liệu chính. Kiểm: deploy thật lúc đang mở app → bấm "Tải lại" → DevTools Network thấy `index-*.js` tên mới; hoặc có modal của đợt mới. Ghi vào bảng kiểm M3 của epic. E2E không kiểm được (build web không đổi giữa hai lần tải).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit.)
1. **Logic thuần** `app/new-version/new-version-logic.ts` + test (AC-10): `parseServerVersion`, `nextBaseline`, `newVersionAvailable`.
2. **API** `app/new-version/api.ts`: DTO, `serverVersionQueryKey`, `fetchServerVersion` qua `getJson` (kiểm hình bằng `parseServerVersion`).
3. **Hook** `use-new-version.ts`: query bật `["app","server-version"]`; listener `focus` của `window` gọi `invalidateQueries` khoá đó (mẫu `use-members.ts`); giữ mốc theo D-2 (không đặt lại theo remount/`clear()`); trả `{ available, reload }` (`reload` = `window.location.reload()`).
0. **Server** (AC-12): `serveStatic` với `onFound` (hoặc middleware tương đương) đặt `Cache-Control: no-cache` khi file trả về là `index.html`, ở cả `/` và đường dự phòng; test trong `apps/app/src/server/app.test.ts`.
4. **UI** `NewVersionNotice.tsx` + CSS theo design; `NewVersionHost.tsx`; copy `new-version-copy.ts`; gắn `<NewVersionHost />` vào `AppShell` ở **một** vị trí ổn định chung cho cả hai nhánh (D-8) (AC-1…AC-9 xanh).
5. **Docs**: `apps/app/web/CLAUDE.md` (cây `app/new-version/`, câu ở mục Dữ liệu: query phiên bản bật, kiểm khi focus/luồng nối lại, không chủ đề), ADR-0059 "Ghi nhận khi triển khai (129)" + trạng thái, `ubiquitous-language.md` (bỏ draft nếu cần), `docs/operations/README.md` một câu ở phần deploy ("tab đang mở thấy gợi ý Có bản mới — Tải lại"), nháp `docs/features/129-new-version-reload/whats-new.json` (bước 6b).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec 11 AC (9 e2e `e2e/specs/129-new-version-reload.spec.ts`, 2 unit), Cần UI: có; 7 câu hỏi mở đều có khuyến nghị, không câu nào chặn, không tách story; không đổi server/harness/126; ADR-0059 thêm "Quyết định (129)" (Proposed); thuật ngữ draft "Gợi ý bản mới", "Mốc phiên bản của tab" vào `ubiquitous-language.md`; một dòng ở `bounded-contexts/whats-new.md`. Điều kiện `/advise`: có (cơ chế dùng chung mọi tool ở shell; bổ sung ADR-0059) |
| 1b Tư vấn | 2026-12-22 | advisor (solution): khuyên giữ `/api/health` + mốc lần kiểm đầu (A), kèm `Cache-Control: no-cache` cho `index.html`; lúc kiểm như D-4; ràng buộc state cấp module + một vị trí gắn ổn định. Quyết: theo khuyên (D-8, AC-12); đổi sang chèn meta vào `index.html` (B) nếu kiểm tay thấy trình duyệt lấy `index.html` cũ. Thuộc nhóm orchestrator tự quyết |
| GATE 1 | 2026-12-22 | orchestrator tự duyệt theo quyền uỷ toàn bộ của chiến dịch: 12 AC; 7 câu hỏi mở chốt theo khuyến nghị của analyst; Trạng thái approved |
| 2 Design / GATE 2 | 2026-12-22 | designer (subagent general-purpose theo `.claude/agents/designer.md`, MCP claude-artifacts): canvas https://claude.ai/artifact/8iaFZLA4UefvqnBZJ5Eg5v; orchestrator tự duyệt; mục UI đã cập nhật |
| 3 Khoá e2e / GATE 3 | 2026-12-22 | e2e-writer (subagent theo `.claude/agents/e2e-writer.md`): 9 test AC-1…AC-9, không đổi harness; máy cloud không có trình duyệt Playwright nên chưa chạy đỏ được: thay bằng kiểm kiểu riêng (tsc strict) + `playwright test --list` (9 test) + soát mỗi test chờ `GET /api/health` trước bước dương; chạy thật ở CI. Orchestrator tự duyệt, `pnpm e2e:lock` |
| 5 Verify (CI) / relock | 2026-12-22 | CI trên 835aa874: e2e 129 8/9 xanh; AC-3 đỏ cả hai lần ở bước chờ `GET /api/health` sau `signalChange("all")`. Nguyên nhân: lỗi của test, không phải code: `"all"` chỉ gồm chủ đề đã đăng ký, không có `app.session` (chỉ gửi riêng khi kiểm lại quyền) nên không kích `invalidateAll`, mà query phiên bản không gắn chủ đề nào (AC-11). Tương tự, câu "setBuildInfo tự phát mọi chủ đề → invalidateAll" trong ghi chú cho e2e-writer là sai: chỉ các chủ đề đã đăng ký. Sửa test: bỏ chờ `/api/health` ở bước đó, thay bằng dò dấu cửa sổ 2 giây sau tín hiệu (AC-3 không đổi chữ). Relock `test(e2e): relock 129` theo quyền uỷ toàn bộ của chiến dịch (ghi vào "Cần user xác nhận") |
| 6 Review | 2026-12-22 | reviewer: code 129 APPROVE; must-fix duy nhất do gộp main (CLAUDE.md gốc 8058 > 8000 ký tự) → rút gọn dòng `/whats-new gom`; nit `apps/app/src/CLAUDE.md` đã sửa; để lại nit đường dẫn tạm khác ổ đĩa trên Windows ở `app.test.ts`. advisor (review): giữ đúng 5 ràng buộc, không chặn; gợi ý `cache: "no-store"` cho fetch `/api/health` để lại (chạm `shared/api/get-json.ts`), story sau: thêm bước Back/điều hướng thường vào kiểm tay |
| 6b Có gì mới | 2026-12-22 | có note (`app`, `everyone`, `feature`), subagent general-purpose theo `.claude/agents/whats-new-writer.md` (không chọn được haiku) |
| 7 Đóng | 2026-12-22 | roadmap ✅ 129; ADR-0059 "Quyết định (129)" Accepted (nhóm orchestrator tự quyết); không có README tool riêng (Tool: platform); push chung PR #40 |
