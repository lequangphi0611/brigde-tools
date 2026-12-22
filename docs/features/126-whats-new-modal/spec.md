# 126 — Modal "Có gì mới"

- Trạng thái: done
- Tool: platform (shell web dùng chung mọi tool; dùng route của 125)
- Context: shell web (`apps/app/web/src/app/whats-new/`, feature mới ở `app/`, gắn vào `app/shell/AppShell.tsx`). Server, context **Có gì mới** (`whats-new`), migration, harness: **không đổi** (dùng nguyên `GET /api/whats-new`, `PUT /api/whats-new/seen`, `POST /__test__/whats-new/batches` của 125)
- Cần UI: có

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 1 điểm 6 (modal căn giữa, cuộn được, tự hiện một lần khi có đợt chưa xem, gộp **mọi** đợt chưa xem mới nhất trên, đóng = đã xem), điểm 7 (không trang lịch sử, không SSE, không đo sử dụng, không màn "ai đã xem"); mục 3 (G2: đúng một lần mỗi tài khoản kể cả khi đổi trình duyệt), mục 4 (Hiển thị, "Đẩy tới tab đang mở: Không — modal hiện ở lần tải trang/phiên kế tiếp"), mục 5 (modal ở `app/` của web, luật `app → tools → shared`), mục 7 điểm 4 ("lỡ đóng là mất", chấp nhận), mục 10 (dòng 126, "Ràng buộc thứ tự": modal lên trước khi có đợt thì không hiện gì, "Câu hỏi còn mở" 2: nháp 126 khuyến nghị "không có note"). `docs/product/roadmap.md` dòng 126 (cỡ M, phụ thuộc 125). ADR-0059 mục 7–14 + "Ghi nhận khi triển khai (125)". Spec 125 (D-6 hình dạng JSON, D-7 bỏ qua id không thấy được, D-8 harness, D-9 không tín hiệu đẩy). Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1).

## User story
Là người dùng app (admin hoặc member), tôi muốn lần đầu mở app sau khi có thay đổi mới thì tự thấy một hộp "Có gì mới" gom mọi đợt phát hành tôi chưa xem (mới nhất trên, mỗi mục ghi rõ thuộc tool nào), đóng một lần là xong trên mọi trình duyệt của tôi, để biết app vừa đổi gì mà owner không phải nhắn riêng từng người.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- **Route server (125, đã merge trên nhánh):** `GET /api/whats-new` (`app`/`read`, `no-store`) → `200 { "batches": [ { "id", "date", "entries": [ { "tool", "audience", "kind", "text" } ] } ] }`, chỉ đợt chưa xem của người gọi, đã lọc quyền tool + đối tượng + mốc tài khoản + cờ phát hành, **đã sắp mới nhất trên** (`date` giảm, cùng ngày `id` giảm), mục giữ thứ tự file; không có đợt → `{ "batches": [] }`. `PUT /api/whats-new/seen` (`app`/`self`, JSON, trần 8 KiB) thân strict `{ "batchIds": [1–50 id] }` → `200 { "ok": true }`; id không tồn tại / không thấy được bị bỏ qua, idempotent; không phát tín hiệu đẩy (`apps/app/src/server/whats-new/whats-new-api.ts`, `WHATS_NEW_SEEN_MAX_IDS = 50`). Đợt chỉ đọc lúc khởi động server; đợt mới chỉ tới bằng deploy (= khởi động lại).
- **Giá trị `tool`:** `WHATS_NEW_TOOLS` = `"app"` + id tool cấp được (`translator`, `worklog-assistant`), `apps/app/src/server/tool-catalog.ts:47`. Không có `admin`: mục của khu Quản trị là `tool: "app"` + `audience: "admin"` (ubiquitous-language). Tên hiển thị của tool trong web lấy từ registry `apps/app/web/src/app/tool-registry.ts`: `translator` → "Issue Translator", `worklog-assistant` → "Worklog Assistant" (`tools/*/tool.ts` trường `name`).
- **Harness (125):** nhánh fake mặc định **không có đợt nào** (thư mục đợt giả vắng lúc khởi động và sau `/reset`), không bao giờ đọc `apps/app/whats-new` của repo (ADR-0059 mục 7) → mọi e2e đang có (mỗi test `reset` + phiên admin `fake-user`) nhận `{ batches: [] }` và **không thấy modal**. E2E nạp đợt bằng `harness.seedWhatsNewBatches(files)` + `whatsNewBatchFile({ id, entries, … })` (`e2e/support/harness.ts:253-306, 716`); nạp lại khi app đang chạy thay toàn bộ danh sách đợt (mô phỏng deploy). Tài khoản/quyền/phiên/mật khẩu tạm: `createAccount`, `setAccess`, `createSession`, `resetPassword` (bật cờ buộc đổi mật khẩu, 060). E2E có tiền lệ chặn mạng bằng `page.route(...).abort()` (006b, 008, 009, 027).
- **Shell:** `AppShell` vẽ sidebar + banner + `<Outlet/>` khi `hasSidebar(pathname)`; `/setup`, `/login`, `/change-password`, `/invite/*` không có sidebar (`app/shell/shell-layout.ts`) — đúng danh sách trang không được hiện modal. Guard phiên chạy trước mọi điều hướng: nhánh có sidebar chỉ vẽ khi đã đăng nhập và không bị buộc đổi mật khẩu. Đăng xuất (`UserBlock`) điều hướng client sang `/login` rồi `client.clear()`; đăng nhập điều hướng client sang trang đích → nhánh có sidebar được gỡ rồi gắn lại.
- **Dialog của shell:** `shared/ui/Dialog.tsx` (`<dialog>` + `showModal()`, top layer, phần còn lại inert, bấm nền không đóng, Escape → `onDismiss`, `initialFocus`, `role="dialog"`, `data-*`, `wide`/`size="xl"`, `max-height: calc(100vh - 32px); overflow: auto`). Cha tự trả focus khi đóng.
- **Luồng đẩy (052):** `invalidateAll` (khi luồng mở lần đầu, nối lại, chủ đề `app.session`) tải lại **mọi query đang bật** trừ phiên; không tải lại query tắt (`enabled: false`) — `apps/app/web/src/shared/api/change-feed/controller.ts:46`.
- **Panel issue (112):** listener `keydown` ở `document` đóng panel khi Esc mà `defaultPrevented` chưa bật (`panelEscapeAction`). Panel mở theo search `?issue=<id>` → tải trang ở `/?issue=I_A` có thể mở panel cùng lúc modal hiện.

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 126, GATE 1 điểm 6–7. Không thêm trang lịch sử, nút "xem lại", chấm "mới" trên sidebar, SSE, đo sử dụng.
2. **"Một lần sau đăng nhập / tải trang" cần định nghĩa đo được** → D-1: quyết định hiện hay không **mỗi lần nhánh có sidebar của shell được gắn với phiên đã đăng nhập** (tải trang, sau đăng nhập, sau đổi mật khẩu bắt buộc); điều hướng client giữa các trang có sidebar không hỏi lại. Tự nhiên loại các trang không có sidebar (đăng nhập, thiết lập, link mời, đổi mật khẩu).
3. **Luồng đẩy sẽ tải lại query của modal** nếu để query bật (luồng mở lần đầu ngay sau tải trang gọi `invalidateAll`) → modal có thể hiện lại ngay sau khi đóng (PUT chưa xong) hoặc đổi nội dung đang đọc. → query **tắt**, tải đúng một lần khi nhánh shell gắn; modal hiện **bản chụp** (D-2).
4. **Esc của modal không được đóng luôn panel issue phía sau** (listener ở `document`); Dialog primitive hôm nay không chặn lan truyền. → AC-6 khoá; implementer chặn trong feature này (không bắt buộc đổi primitive).
5. **Trần 50 id của PUT:** người lâu không mở app có thể có > 50 đợt chưa xem (hiếm: deploy vài lần/tuần, gom theo chiến dịch). → gửi thành nhiều PUT ≤ 50 id (D-4), không cắt danh sách hiển thị.
6. **Cỡ:** ~0,5–1 ngày (một feature web nhỏ: logic thuần, api, hook, một hộp thoại, gắn vào shell, docs). Không tách.
7. **Không đụng server/harness:** mọi AC kiểm được bằng route + harness của 125 và `page.route` cho ca lỗi mạng. Không sửa e2e đã khoá (125 và các spec khác không thấy modal vì mặc định không có đợt).
8. **Nháp của chính 126:** "không có note" (epic mục 10 "Câu hỏi còn mở" 2, khuyến nghị; xem Câu hỏi mở 7).

## Quyết định thiết kế (analyst; orchestrator tự duyệt GATE 1 theo quyền uỷ campaign; tóm tắt vào ADR-0059 mục "Quyết định (126)", Proposed)

### D-1. Khi nào hỏi server và hiện
- Thành phần gốc của feature (`WhatsNewHost`) gắn trong **nhánh có sidebar** của `AppShell` (cạnh `Sidebar`/`ToolBanners`), chỉ hoạt động khi phiên trong cache là `authenticated`.
- Mỗi lần thành phần này gắn: gọi `GET /api/whats-new` **đúng một lần**. Có ≥ 1 đợt → mở modal; `batches: []` → không vẽ gì. Các trường hợp gắn lại = tải trang, đăng nhập (từ `/login`), đổi mật khẩu bắt buộc xong (từ `/change-password`), quay lại từ `/invite/*` hay `/setup`. Đăng xuất rồi đăng nhập tài khoản khác không tải lại trang → tài khoản sau được hỏi riêng (cache đã `clear()`).
- Điều hướng client giữa các trang có sidebar (sidebar, link, Back) **không** gọi lại GET, không mở lại modal. Tín hiệu đẩy (kể cả `app.session`, nối lại luồng) không gọi lại GET. Đợt mới không tới tab đang mở (không SSE, GATE 1); tab cũ sau deploy là việc của 129.
- Trang không có sidebar (`/login`, `/setup`, `/change-password`, `/invite/*`) không bao giờ gọi GET hay hiện modal.

### D-2. Bản chụp và trạng thái một chiều
- Máy trạng thái thuần của modal: `idle → open(batches) → closed`. Chỉ lần trả lời đầu tiên của GET quyết định; sau `open` hay `closed` không có gì đổi nội dung hay mở lại trong lần gắn đó. Nội dung modal = bản chụp danh sách đợt lúc mở.
- Query `["app", "whats-new"]` **tắt** (`enabled: false`, tải bằng `refetch` khi gắn) để `invalidateAll` của luồng đẩy không chạm; ghi thành ngoại lệ có tên trong `apps/app/web/CLAUDE.md` (cùng họ với query tắt 090/100). Không `retry` (mặc định app). Timeout theo `REQUEST_TIMEOUT_MS` (10 giây) của `shared/api`.

### D-3. GET lỗi → không hiện gì
- Lỗi mạng, timeout, status khác 200, thân sai hình (không có mảng `batches`, phần tử thiếu `id`/`date`/`entries`, mục thiếu `tool`/`audience`/`kind`/`text` dạng chuỗi) → **không mở modal, không thông báo lỗi**, trang chạy bình thường; lần gắn sau (tải lại) thử lại. Lý do: modal là thông tin phụ, tự bật; báo lỗi cho thứ người dùng không yêu cầu chỉ gây nhiễu. `401` giữa chừng vẫn do `shared/api/session-expiry.ts` xử lý như mọi request.
- Giá trị lạ nhưng đúng kiểu chuỗi (tool chưa có trong registry, `kind`/`audience` khác) không làm hỏng cả modal: hiện theo quy tắc dự phòng ở D-5.

### D-4. Đóng = đã xem; PUT lỗi
- Đóng bằng nút đóng (`whats-new-close`) hoặc Escape (cùng hành vi). Bấm nền không đóng (primitive). Không có cách đóng "để sau".
- Khi đóng: modal biến mất **ngay** (không chờ server), gửi `PUT /api/whats-new/seen` với **đúng các `id` đợt đang hiện trong modal** (bản chụp, thứ tự hiển thị), chia nhóm ≤ 50 id mỗi request (D-4 trần của 125); không bao giờ "đánh dấu tất cả".
- **PUT lỗi** (mạng, 4xx, 5xx): **không báo lỗi, không thử lại**; đợt chưa được đánh dấu nên hiện lại ở lần gắn sau (tải lại). Lý do: (a) không có trang lịch sử, nên thấy lại một lần là phía an toàn, lỡ mới là cái giá (epic mục 7 điểm 4); (b) giữ modal mở để báo lỗi / chờ server làm người dùng bị kẹt sau một thông tin phụ; (c) không thử lại tự động để giữ một luồng đơn giản, server idempotent nên lần sau gửi lại vô hại. Không vá cache / invalidate gì sau PUT (query tắt; trạng thái `closed` đã chặn mở lại).
- Khuyến nghị kỹ thuật (không phải AC): gửi PUT với `keepalive: true` để người dùng đóng rồi tải lại ngay vẫn kịp ghi.

### D-5. Trình bày
- Hộp `Dialog` (primitive của shell), tiêu đề "Có gì mới". Thân là **vùng cuộn** riêng (tiêu đề và nút đóng luôn thấy, không cuộn theo thân), cuộn được bằng chuột và bàn phím.
- **Mỗi đợt một nhóm** (`section`), theo thứ tự server trả (mới nhất trên, web không sắp lại). Đầu nhóm là ngày của đợt dạng `dd/MM/yyyy` dựng thẳng từ chuỗi `date` `YYYY-MM-DD` (không đổi múi giờ; chuỗi sai dạng → hiện nguyên chuỗi). Hai đợt cùng ngày → hai nhóm cùng tiêu đề ngày (hiếm, chấp nhận). Mục trong nhóm là danh sách theo thứ tự server trả.
- **Nhãn tool của mỗi mục:** `tool` là id tool có trong registry → tên tool từ registry ("Issue Translator", "Worklog Assistant"); `tool: "app"` → nhãn **"Chung"**; id lạ → hiện chính id (tiền lệ `shared-key-features.ts`). Mọi mục đều có nhãn (kể cả "Chung") để người dùng nhiều tool đọc nhanh.
- **Mục `audience: "admin"`** (chỉ admin nhận được, server đã lọc) có thêm nhãn **"Chỉ admin"** để admin biết member không thấy câu đó. Mục `everyone` không có nhãn đối tượng.
- `kind` (`feature`/`fix`) không có nhãn chữ riêng (dòng sửa lỗi đã tự nói "Sửa một số lỗi."); chỉ ghi vào thuộc tính `data-kind`.
- `text` hiện như văn bản trơn (React text node; không markdown, không HTML).
- Copy (đề xuất, designer chỉnh): tiêu đề "Có gì mới"; câu dẫn "Những thay đổi bạn chưa xem, mới nhất ở trên." (chốt ở design); nút đóng "Đã xem". Copy gom ở `whats-new-copy.ts`.

### D-6. Bàn phím, focus
- Theo `Dialog` primitive: mở bằng `showModal()` (phần còn lại inert), Escape gọi đóng (D-4). Focus khi mở vào trong hộp (designer chọn: nút đóng hoặc vùng cuộn; vùng cuộn phải tới được bằng Tab và cuộn được bằng phím mũi tên/Page Down — `tabindex="0"` + tên truy cập).
- Escape **chỉ** đóng modal: phím không lan tới listener `document` của trang phía sau (vd. panel issue 112 vẫn mở).
- Đóng xong trả focus về phần tử đang có focus ngay trước khi modal mở nếu nó còn trong DOM và không bị vô hiệu; không thì để trình duyệt (không giật focus sang chỗ khác).
- Hộp mở trong lúc một `Dialog` khác đang mở (người dùng mở nhanh trước khi GET trả lời): modal nằm trên cùng (top layer), đóng xong focus về phần tử trong hộp kia. Không có AC riêng (hiếm).

### D-7. Chỗ đặt code (ADR-0017, `apps/app/web/CLAUDE.md`)
```
apps/app/web/src/app/whats-new/
  index.ts                    # export WhatsNewHost
  api.ts                      # DTO WhatsNewBatchDto/WhatsNewEntryDto, whatsNewQueryKey = ["app","whats-new"], fetchWhatsNew (kiểm hình), putWhatsNewSeen(batchIds)
  whats-new-logic.ts (+test)  # whatsNewModalReducer (idle/open/closed), whatsNewView(batches, tools) → nhóm + nhãn, formatBatchDate, toolLabel, seenChunks(ids, 50)
  whats-new-copy.ts
  use-whats-new.ts            # query tắt + refetch một lần khi gắn (phiên authenticated), useMutation PUT (nuốt lỗi), reducer
  WhatsNewHost.tsx            # nối hook với hộp; null khi idle/closed
  WhatsNewDialog.tsx + WhatsNewDialog.module.css
apps/app/web/src/app/shell/AppShell.tsx   # + <WhatsNewHost /> trong nhánh có sidebar
docs/features/126-whats-new-modal/whats-new.json  # noNote
```
- `app/whats-new` chỉ import `shared/` và `app/tool-registry.ts` (trong `app/`: hợp lệ); không import `tools/*` trực tiếp, không import code server. Component không gọi `fetch`.
- Không đổi `shared/ui/Dialog.tsx` trừ khi designer/implementer thấy cần (vd. thêm tuỳ chọn chặn lan truyền Esc dùng chung) — nếu đổi, mặc định của mọi hộp khác giữ nguyên.

## Acceptance criteria
Trừ khi ghi khác: app fake sau `reset`, phiên admin mặc định `fake-user` (tạo `2026-12-01T03:00:00Z`), đợt nạp bằng `harness.seedWhatsNewBatches` + `whatsNewBatchFile` với ngày sau `2026-12-01`, `publish: true`. "Trang chính" = `/`. "Modal" = phần tử `whats-new-dialog`.

```gherkin
Scenario: AC-1 Tự hiện khi tải trang có đợt chưa xem: gộp mọi đợt, mới nhất trên, nhóm theo ngày
  Given ba đợt "2026-12-10-a" (2 mục), "2026-12-20-a" (1 mục), "2026-12-20-b" (3 mục), mọi mục tool "app" audience "everyone"
  When admin mở trang chính
  Then modal hiện, tiêu đề "Có gì mới"
  And có đúng 3 nhóm whats-new-batch theo thứ tự data-batch-id "2026-12-20-b", "2026-12-20-a", "2026-12-10-a"
  And tiêu đề ngày của các nhóm lần lượt "20/12/2026", "20/12/2026", "10/12/2026"
  And mỗi nhóm có đúng số mục của đợt đó, chữ từng mục đúng nguyên văn text và đúng thứ tự trong file
  And GET /api/whats-new được gọi đúng một lần, chưa có PUT /api/whats-new/seen nào

Scenario: AC-2 Nhãn tool và nhãn "Chỉ admin"; member chỉ thấy phần của mình
  Given một đợt có các mục: ("app", "everyone"), ("translator", "everyone"), ("worklog-assistant", "everyone"), ("app", "admin")
  When admin mở trang chính
  Then bốn mục có nhãn tool lần lượt "Chung", "Issue Translator", "Worklog Assistant", "Chung"
  And chỉ mục ("app", "admin") có nhãn whats-new-item-admin "Chỉ admin"
  And mỗi mục mang data-tool, data-audience, data-kind đúng giá trị của nó
  Given member "mem-t" chỉ có translator, có phiên riêng
  When "mem-t" mở trang chính
  Then modal của "mem-t" có đúng hai mục ("app", "everyone") nhãn "Chung" và ("translator", "everyone") nhãn "Issue Translator", không có nhãn "Chỉ admin"

Scenario: AC-3 Đóng = đã xem, áp cho mọi trình duyệt của tài khoản (G2)
  Given hai đợt chưa xem "2026-12-20-a", "2026-12-21-b"; member "mem" có hai trình duyệt A và B (hai browser context, hai phiên)
  When A mở trang chính và bấm whats-new-close
  Then modal của A biến mất
  And A gửi đúng một PUT /api/whats-new/seen thân { "batchIds": ["2026-12-21-b", "2026-12-20-a"] }, server trả 200
  When A tải lại trang
  Then không có modal (GET trả { batches: [] })
  When B mở trang chính lần đầu sau đó
  Then không có modal
  And tài khoản khác chưa đóng vẫn thấy modal với cả hai đợt

Scenario: AC-4 Chỉ đánh dấu đợt đã hiện, không bao giờ "đánh dấu tất cả"
  Given đợt "2026-12-20-a" và admin đang mở trang chính, modal hiện đợt đó
  When harness nạp lại danh sách đợt gồm "2026-12-20-a" và "2026-12-22-moi" (mô phỏng deploy trong lúc tab đang mở)
  Then modal đang mở không đổi (vẫn chỉ nhóm "2026-12-20-a")
  When admin bấm whats-new-close
  Then thân PUT là { "batchIds": ["2026-12-20-a"] }
  When admin tải lại trang
  Then modal hiện đúng một nhóm "2026-12-22-moi"

Scenario: AC-5 Không có đợt nào thì không hiện gì
  Given không nạp đợt nào (mặc định sau reset)
  When admin mở trang chính, rồi trang tài khoản, rồi trang của một tool có quyền
  Then không có modal, không có phần tử dialog nào đang mở do tính năng này
  And GET /api/whats-new trả { batches: [] } đúng một lần (lần tải trang), không có PUT /api/whats-new/seen nào
  And trang dùng được bình thường (vd. sidebar-account bấm được)

Scenario: AC-6 Escape đóng như nút đóng và chỉ đóng modal; focus
  Given một issue "I_A" có trên Inbox và một đợt chưa xem "2026-12-20-a"
  And panel issue của "I_A" đang mở khi modal hiện (mở bằng tải "/?issue=I_A"; nếu cách đó không mở panel khi tải trang thì giữ GET /api/whats-new bằng page.route, bấm dòng "I_A" mở panel, rồi thả GET)
  Then modal hiện trên panel issue, focus nằm trong modal
  When admin nhấn Escape
  Then modal biến mất, PUT /api/whats-new/seen thân { "batchIds": ["2026-12-20-a"] } được gửi
  And issue-panel vẫn hiện (Escape không lan tới listener của panel)
  And tải lại trang không còn modal

Scenario: AC-7 Hiện một lần mỗi lần tải: điều hướng trong app và tín hiệu đẩy không hỏi lại
  Given một đợt chưa xem; admin mở trang chính, modal hiện
  And chặn PUT /api/whats-new/seen bằng page.route (abort) để đợt vẫn chưa xem ở server
  When admin bấm whats-new-close rồi điều hướng bằng sidebar sang "Tài khoản" và quay lại trang chính
  And harness phát tín hiệu thay đổi "all"
  Then không có modal ở bất kỳ bước nào sau khi đóng
  And GET /api/whats-new chỉ được gọi đúng một lần từ lúc tải trang

Scenario: AC-8 PUT lỗi: modal vẫn đóng, không báo lỗi, lần tải sau hiện lại
  Given một đợt chưa xem; PUT /api/whats-new/seen bị chặn bằng page.route (abort)
  When admin mở trang chính và bấm whats-new-close
  Then modal biến mất, không có thông báo lỗi nào trên trang (không role="alert" mới, không Notice lỗi)
  When gỡ chặn và tải lại trang
  Then modal hiện lại với đợt đó
  When admin bấm whats-new-close (PUT thành công) và tải lại
  Then không có modal

Scenario: AC-9 GET lỗi: không hiện gì, trang chạy bình thường
  Given một đợt chưa xem; GET /api/whats-new bị chặn bằng page.route (abort)
  When admin mở trang chính
  Then không có modal, không có thông báo lỗi do tính năng này, sidebar và nội dung trang hiện bình thường
  When gỡ chặn và tải lại trang
  Then modal hiện với đợt đó
  And (unit) GET trả 500, trả 200 nhưng sai hình ({}, batches không phải mảng, mục thiếu text), hay không trả lời trong 10 giây → trạng thái giữ "idle" (không mở)

Scenario: AC-10 Không hiện ở trang đăng nhập, thiết lập, link mời; hiện ngay sau khi đăng nhập
  Given một đợt chưa xem với mục tool "app"
  And một trình duyệt chưa đăng nhập
  When mở "/login", rồi mở "/invite/khong-ton-tai"
  Then không có modal và không có request GET /api/whats-new nào
  When đăng nhập bằng tài khoản admin trên trang đăng nhập
  Then trang đích hiện modal với đợt đó (không cần tải lại)
  Given harness xoá mọi tài khoản (app ở trạng thái setup_required)
  When mở "/setup"
  Then không có modal và không có request GET /api/whats-new nào

Scenario: AC-11 Không hiện ở trang đổi mật khẩu bắt buộc; hiện sau khi đổi xong
  Given member "mem" có translator, một đợt chưa xem có mục ("translator", "everyone")
  And harness đặt mật khẩu tạm cho "mem" (bật buộc đổi mật khẩu)
  When "mem" đăng nhập bằng mật khẩu tạm
  Then trang "/change-password" hiện, không có modal, không có request GET /api/whats-new
  When "mem" đổi mật khẩu thành công
  Then trang đích hiện modal với đợt đó

Scenario: AC-12 Đăng xuất rồi đăng nhập tài khoản khác không tải lại trang: hỏi lại cho tài khoản sau
  Given một đợt chưa xem với mục tool "app"; member "mem2" (không tool nào) chưa xem đợt đó
  When admin mở trang chính, bấm whats-new-close (PUT 200), rồi bấm sidebar-logout
  And đăng nhập "mem2" trên trang đăng nhập (cùng trang, không tải lại)
  Then modal hiện cho "mem2" với đợt đó

Scenario: AC-13 Nội dung dài: cuộn trong thân, nút đóng luôn thấy
  Given sáu đợt chưa xem, mỗi đợt sáu mục text dài ~180 ký tự
  When admin mở trang chính ở khung 1280×800, và ở khung 390×700
  Then ở cả hai khung: whats-new-body có scrollHeight lớn hơn clientHeight
  And whats-new-close nằm trong khung nhìn mà không cần cuộn
  And cuộn whats-new-body tới cuối thì mục cuối cùng của đợt cũ nhất nằm trong khung nhìn
  And hộp không rộng hơn khung nhìn (không cuộn ngang trang)

Scenario: AC-14 Logic thuần của modal (unit)
  Then whatsNewModalReducer: idle + dữ liệu có đợt → open(bản chụp); idle + [] → closed; idle + lỗi → giữ idle (không mở);
       open + dữ liệu mới → không đổi; open + đóng → closed; closed + bất kỳ → closed
  And formatBatchDate: "2026-12-20" → "20/12/2026"; "2027-01-05" → "05/01/2027"; "sai" → "sai"
  And toolLabel: "translator" → "Issue Translator", "worklog-assistant" → "Worklog Assistant" (đọc từ registry truyền vào), "app" → "Chung", "la" → "la"
  And whatsNewView giữ nguyên thứ tự đợt và mục như đầu vào; mục audience "admin" có cờ nhãn "Chỉ admin", "everyone" không
  And seenChunks: 3 id → [[3 id]]; 50 id → [[50]]; 51 id → [[50], [1]]; 120 id → [[50], [50], [20]], giữ thứ tự; batchIds gửi đi = id của bản chụp
  And kiểm hình response: thân hợp lệ của 125 qua; thiếu batches / phần tử sai kiểu / mục thiếu trường → lỗi

Scenario: AC-15 Ranh giới kiến trúc và nháp của 126
  Then (unit, web/src/architecture.test.ts có sẵn) app/whats-new chỉ import shared/ và trong app/; tools/* không import nó; component không gọi fetch; không dangerouslySetInnerHTML; CSS module không có mã màu
  And query ["app","whats-new"] khai báo enabled: false (ngoại lệ có tên ghi trong apps/app/web/CLAUDE.md)
  And docs/features/126-whats-new-modal/whats-new.json là nháp "không có note" kèm lý do và qua kiểm toàn repo của 122
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/126-whats-new-modal.spec.ts` |
| AC-2 | e2e + unit `whats-new-logic.test.ts` (nhãn) | cùng file |
| AC-3 | e2e (hai browser context) | cùng file |
| AC-4 | e2e (`seedWhatsNewBatches` khi tab đang mở) + unit (reducer bản chụp) | cùng file |
| AC-5 | e2e | cùng file |
| AC-6 | e2e (`seedIssues` + `/?issue=I_A`) | cùng file |
| AC-7 | e2e (`page.route` chặn PUT, `harness.signalChange("all")`, đếm request) + unit (reducer) | cùng file |
| AC-8 | e2e (`page.route` abort PUT) | cùng file |
| AC-9 | e2e (`page.route` abort GET) + unit `whats-new-logic.test.ts` / `api.test.ts` (500, sai hình, timeout) | cùng file |
| AC-10 | e2e (context chưa đăng nhập, `clearAccounts`) | cùng file |
| AC-11 | e2e (`resetPassword`) | cùng file |
| AC-12 | e2e | cùng file |
| AC-13 | e2e (hai kích thước khung nhìn) | cùng file |
| AC-14 | unit `apps/app/web/src/app/whats-new/whats-new-logic.test.ts` (+ `api.test.ts` nếu tách kiểm hình) | — |
| AC-15 | unit `apps/app/web/src/architecture.test.ts` (có sẵn) + `scripts/whats-new/whats-new-files.test.ts` (có sẵn) | — |

**Ghi chú cho e2e-writer:** đếm request bằng `page.on("request")` theo `method` + `pathname` (mẫu 120a `seenPuts`); thân PUT đọc bằng `request.postDataJSON()`. Hai trình duyệt = `browser.newContext()` + cookie từ `harness.createSession` (mẫu 125/052). Không dựa vào chữ copy ngoài các chuỗi đã nêu ở AC ("Có gì mới", "Chung", "Issue Translator", "Worklog Assistant", "Chỉ admin", ngày `dd/MM/yyyy`); chữ nút/câu dẫn do designer chốt. Mọi spec e2e đã khoá khác không đổi.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, dạng draft 126): **Modal Có gì mới** (`WhatsNewHost` / `WhatsNewDialog`, feature `app/whats-new/` của web): hộp tự hiện một lần mỗi lần shell có sidebar được gắn khi có Đợt chưa xem; đóng = ghi Dấu đã xem cho đúng các đợt đã hiện.
- Aggregate / invariant / event: không. Invariant phía web: chỉ gửi id đợt đã hiện; mỗi lần gắn shell tối đa một GET và một lần mở.
- Port mới hoặc đổi: không (dùng route 125).
- ADR: không ADR mới (quyết định đảo ngược dễ, chỉ ở web). Thêm mục ngắn **"Quyết định (126)"** (Proposed) vào ADR-0059 tóm tắt D-1..D-4 để người đọc ADR thấy trọn vòng đời; `bounded-contexts/whats-new.md` thêm một dòng "người dùng của route: modal 126 ở web".

## UI (nếu có)
Design duyệt 2026-12-22 (GATE 2 tự duyệt theo quyền uỷ campaign). Canvas: https://claude.ai/artifact/51Fc8Gj8sK9aL47xbRbmHq ("126 Modal Có gì mới", gắn design system GH Issue Translator). Artboard: Main 1280 (2 đợt), Dark, Narrow 390×700, Long (6 đợt, thân cuộn). Nội dung mục trên canvas là chữ mẫu.

- **Màn hình:** không có route mới; `Dialog` primitive giữ nguyên, `wide` (560px), nổi trên mọi trang có sidebar. Con trực tiếp xếp cột, gap `--space-3`: header → thân → actions.
- **State:** chỉ có "đang mở" (loading/lỗi/rỗng = không vẽ gì, D-1, D-3). Không có trạng thái "đang lưu" (đóng ngay, D-4).
- **Header:** `h2` `t-title-section`; câu dẫn `t-meta`, `--ink-muted`, gap `--space-1`.
- **Thân (vùng cuộn duy nhất):** `flex: 1 1 auto; min-height: 0; overflow-y: auto`; tràn sát mép hộp (`margin: 0 calc(-1 * var(--space-6))`, padding `--space-4` / `--space-6`); kẻ `--border-subtle` trên và dưới; `:focus-visible` `outline-offset: -2px`.
- **Nhóm đợt:** `section`; từ nhóm thứ hai thêm `margin-top` + `padding-top` `--space-4` và kẻ trên `--border-subtle`. Ngày: `h3` `t-label`, `--ink-muted`, cách danh sách `--space-2`.
- **Mục:** `ul` không bullet, gap `--space-3`; `li` xếp cột gap `--space-1`: hàng nhãn (wrap, gap `--space-2`) rồi câu (`t-body`, `--ink`, `overflow-wrap: anywhere`).
- **Nhãn tool** (kể cả "Chung"): chip CSS trong feature (không dùng `StatusBadge`), `t-label`, padding `2px var(--space-2)`, `--radius-sm`, nền `--surface-2`, chữ `--status-paused`. **Nhãn "Chỉ admin":** cùng chip, nền `--ai-soft`, chữ `--ai` (cách dùng mới của token, ghi vào "Cần user xác nhận").
- **Actions:** căn phải, một nút `Button variant="primary"`. Không có nút X: chỉ "Đã xem" và Escape.
- **Focus khi mở:** vùng thân (`initialFocus` = `[data-testid="whats-new-body"]`): mũi tên/Page Down cuộn được ngay, Enter/Space lỡ tay không đóng hộp.
- **Escape (AC-6):** chặn lan bằng `stopPropagation` trên `keydown` trong nội dung hộp; **không** `preventDefault` (sẽ chặn `cancel` của `<dialog>`). Không sửa primitive.

**Copy chính xác**

| Chỗ | Chữ |
|---|---|
| Tiêu đề | Có gì mới |
| Câu dẫn | Những thay đổi bạn chưa xem, mới nhất ở trên. |
| Tên truy cập của thân (`aria-label`) | Các thay đổi |
| Ngày đợt | `dd/MM/yyyy` (vd 22/12/2026) |
| Nhãn tool | tên trong registry (Issue Translator, Worklog Assistant…) · `app` → Chung · id lạ → chính id |
| Nhãn đối tượng | Chỉ admin |
| Nút đóng | Đã xem |

**`data-testid` và thuộc tính**
- `whats-new-dialog` — `<dialog role="dialog">` của primitive; `data-batch-count`, `aria-labelledby` → id tiêu đề, `aria-describedby` → id câu dẫn
- `whats-new-title` — `h2`
- `whats-new-lead` — `p` (có id)
- `whats-new-body` — `div`, `tabindex="0"`, `role="region"`, `aria-label="Các thay đổi"`
- `whats-new-batch` — `section`, `data-batch-id`, `data-date` (chuỗi gốc `YYYY-MM-DD`), `aria-labelledby` → id `h3`
- `whats-new-batch-date` — `h3`
- `whats-new-item` — `li`, `data-tool`, `data-audience`, `data-kind`
- `whats-new-item-tool` — chip nhãn tool, phần tử đầu hàng nhãn
- `whats-new-item-admin` — chip "Chỉ admin", chỉ khi `audience: "admin"`, sau nhãn tool
- `whats-new-item-text` — `p`
- `whats-new-close` — `button` primary "Đã xem"
- Không có `whats-new-dismiss`.

## Ngoài phạm vi
- Trang lịch sử / nút "xem lại Có gì mới", chấm "mới" trên sidebar, tuỳ chọn tắt (GATE 1).
- Đẩy đợt tới tab đang mở (SSE), báo bản mới cho tab cũ sau deploy (129).
- Đo đọc/dùng, màn hay log "ai đã xem" (GATE 1).
- Liên kết từ mục tới màn hình, ảnh minh hoạ (epic: giai đoạn 2).
- Thử lại PUT tự động, thông báo lỗi khi lưu dấu đã xem.
- Đổi server, route, harness, schema đợt; sửa e2e đã khoá.

## Câu hỏi mở
Chiến dịch release-notes uỷ quyền toàn bộ; mỗi câu đã có **quyết định** (orchestrator nhận ở GATE 1), ghi để user xác nhận cuối chiến dịch. Không câu nào chặn.
- [x] 1. "Một lần" = mỗi lần shell có sidebar được gắn với phiên đã đăng nhập (tải trang, sau đăng nhập, sau đổi mật khẩu bắt buộc); điều hướng client và tín hiệu đẩy không hỏi lại. **Quyết định: nhận** (khớp "sau đăng nhập / tải trang" của epic; đo được trong e2e).
- [x] 2. PUT lỗi → modal vẫn đóng, không báo lỗi, không thử lại; đợt hiện lại ở lần tải sau. **Quyết định: nhận** (thấy lại một lần an toàn hơn lỡ; không kẹt người dùng sau thông tin phụ).
- [x] 3. GET lỗi / sai hình / timeout → không hiện gì, không báo lỗi; lần tải sau thử lại. **Quyết định: nhận.**
- [x] 4. Nhãn mục: tên tool từ registry, `app` → "Chung", id lạ → chính id; mục chỉ admin thêm nhãn "Chỉ admin"; không nhãn cho `kind`. **Quyết định: nhận** (designer có thể đổi chữ "Chung"/"Chỉ admin", báo lại).
- [x] 5. Mỗi đợt một nhóm có tiêu đề ngày `dd/MM/yyyy`; hai đợt cùng ngày thành hai nhóm cùng tiêu đề. **Quyết định: nhận** (gộp nhóm theo ngày làm rối `batchIds`/`data-batch-id`, lợi ích nhỏ).
- [x] 6. > 50 đợt chưa xem → nhiều PUT ≤ 50 id, hiển thị đủ. **Quyết định: nhận.**
- [x] 7. Nháp Có gì mới của 126: "không có note" (modal tự giới thiệu chính nó; epic "Câu hỏi còn mở" 2). **Quyết định: nhận** — whats-new-writer ở bước 6b vẫn tự quyết theo file agent; nếu nó viết có note, orchestrator giữ theo khuyến nghị epic hoặc ghi lý do.
- [x] 8. Query tắt (ngoại lệ có tên) thay vì query bật + bỏ qua dữ liệu mới. **Quyết định: nhận** (không có GET thừa mỗi lần luồng đẩy nối lại).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(web): … (126)`; `pnpm typecheck` + `pnpm test` xanh sau mỗi bước.)
1. **Logic thuần (AC-14):** `app/whats-new/whats-new-logic.ts` — `whatsNewModalReducer`, `whatsNewView(batches, tools)` (nhóm, nhãn tool, cờ "Chỉ admin"), `formatBatchDate`, `toolLabel`, `seenChunks(ids, 50)` + test.
2. **API (AC-9 phần unit, AC-14 kiểm hình):** `app/whats-new/api.ts` — DTO, `whatsNewQueryKey`, `fetchWhatsNew` (qua `getJson`/timeout của `shared/api`, kiểm hình chặt → lỗi), `putWhatsNewSeen(batchIds)` (`Content-Type: application/json`, nên `keepalive`) + test.
3. **Hook (AC-1, AC-4, AC-7):** `use-whats-new.ts` — query tắt `gcTime` theo vòng đời shell, `refetch` một lần khi gắn với phiên `authenticated`; `useMutation` PUT gửi các nhóm từ `seenChunks`, nuốt lỗi; trạng thái theo reducer.
4. **Hộp thoại (AC-1, AC-2, AC-6, AC-13):** `WhatsNewDialog.tsx` + `.module.css` (token, vùng cuộn, nhóm/mục/nhãn, testid theo mục UI), `whats-new-copy.ts`; chặn lan truyền Esc tới `document`; lưu/trả focus (D-6). `WhatsNewHost.tsx`, `index.ts`.
5. **Gắn vào shell (AC-5, AC-10, AC-11, AC-12):** `AppShell.tsx` thêm `<WhatsNewHost />` trong nhánh có sidebar. Chạy `e2e/specs/126-whats-new-modal.spec.ts` tới xanh; chạy lại các e2e có `getByRole("dialog")` / `dialog[open]` (063, 100) để chắc không bị ảnh hưởng.
6. **Docs (AC-15):** `docs/features/126-whats-new-modal/whats-new.json` (`noNote`); `apps/app/web/CLAUDE.md` (bản đồ `app/whats-new/`, ngoại lệ có tên query tắt `["app","whats-new"]`); ADR-0059 "Quyết định (126)" → Accepted + "Ghi nhận khi triển khai (126)" nếu lệch; `ubiquitous-language.md` bỏ chữ draft 126; `bounded-contexts/whats-new.md`. Roadmap ✅ do orchestrator.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec 15 AC (13 e2e `e2e/specs/126-whats-new-modal.spec.ts`, 2 unit), Cần UI: có; 8 quyết định ghi ở "Câu hỏi mở" (không câu nào chặn, không tách story); không đổi server/harness; ADR-0059 thêm mục "Quyết định (126)" (Proposed); thuật ngữ draft "Modal Có gì mới" vào `ubiquitous-language.md`; một dòng ở `bounded-contexts/whats-new.md` |
| GATE 1 | 2026-12-22 | GATE 1 tự duyệt theo quyền uỷ campaign release-notes (`Trạng thái: approved`): nhận cả 8 quyết định ở "Câu hỏi mở" |
| 2 Design | 2026-12-22 | designer (subagent general-purpose đọc `.claude/agents/designer.md`), canvas https://claude.ai/artifact/51Fc8Gj8sK9aL47xbRbmHq; GATE 2 tự duyệt theo quyền uỷ; lệch nhỏ: thêm ", mới nhất ở trên.", focus vào thân, không nút X, thân `role="region"` "Các thay đổi", chip "Chỉ admin" dùng `--ai-soft`/`--ai` |
| 3 Khoá hành vi | 2026-12-22 | e2e-writer (subagent): 13 test AC-1…AC-13, không đổi harness; máy cloud không có trình duyệt nên chưa chạy đỏ tại máy (chỉ typecheck + `--list`); GATE 3 tự duyệt, `pnpm e2e:lock` (f62e65e) |
| 4 Implement | 2026-12-22 | implementer (subagent): `app/whats-new/` (logic, api, hook, hộp, host) + gắn `AppShell`; 6 commit; lệch ghi ở ADR-0059 "Ghi nhận khi triển khai (126)" (không `keepalive`, chỉ hỏi khi phiên `authenticated` và không buộc đổi mật khẩu, chặn lan mọi phím trong hộp) |
| 5 Verify | 2026-12-22 | tại máy: typecheck xanh, `pnpm test` 518 file / 7626 qua / 1 skip, lock OK; CI verify trên 03fc160 (cả e2e): xanh, 741 qua, 1 flaky là 054b AC-10 (flaky có từ trước 126, gặp cả ở d9a32dce và 18932824) |
| 6 Review | 2026-12-22 | reviewer (subagent): APPROVE; should-fix "PUT qua `useMutation`" + nit "bấm chuột giữ focus trong hộp" đã sửa (402bc14); để lại 2 nit: tách `canRestoreFocus` ra `.ts`, khoá cứng `enabled: false` bằng test nguồn |
| 6b Có gì mới | 2026-12-22 | không có note (implementer soạn theo `.claude/agents/whats-new-writer.md` và khuyến nghị epic câu hỏi mở 2); `scripts/whats-new` xanh |
| 7 PR | 2026-12-22 | chung PR #40 (chiến dịch); roadmap ✅; mô tả PR thêm dòng 126 |
