# 145 — Khung tool Todo và bảng sticky đầu tiên

- Trạng thái: draft
- Tool: todo
- Context: **Task Board** (`tools/todo/contexts/task-board` dưới `apps/app/src`, mới) + shell (registry web, danh mục tool backend). Không đổi Identity & Access, translator, worklog-assistant, `packages/*`
- Cần UI: **có** (mục UI chờ designer)
- Cỡ: **M, sát trần**. Không tách; phương án tách và thứ tự cắt ở mục "Cỡ"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (dòng 145, "Xong khi" M1, "Quyết định kỹ thuật đi kèm", R6, R8, R9), `docs/product/tools/todo/vision.md` (mục 1, 4 M5, 5.1, 7, 9), `.claude/campaigns/todo.md` (quyền uỷ), ADR-0017, ADR-0028, ADR-0008, ADR-0037; mẫu thêm tool: spec 088.

## User story
Là người đang ghi việc vào sổ giấy, tôi muốn có một bảng riêng của mình gồm các sticky theo chủ đề và ghi một việc chỉ bằng gõ tên rồi Enter, để nhìn một màn là biết mình đang ôm những gì mà không chậm hơn viết ra giấy.

## Hành trình
**Vai:** admin (`docs/product/users.md`, mục Admin), là người dùng chắc chắn duy nhất lúc này. Member chỉ gặp tool khi admin cấp; story này không cấp cho ai.

1. **Vào từ đâu:** đang làm việc khác, nhớ ra một việc → mở Bridge Tools → bấm "Todo" ở sidebar (hoặc mở thẳng `/todo`).
2. **Lần đầu:** bảng trống có lời dẫn ngắn và form tạo sticky mở sẵn, con trỏ ở ô tên. Gõ tên chủ đề, Enter → sticky hiện, con trỏ nhảy vào ô ghi nhanh của nó → gõ tên việc, Enter (AC-1, AC-2).
3. **Hằng ngày:** bấm vào ô ghi nhanh của sticky → gõ, Enter, gõ tiếp (AC-3). Làm xong thì tick (AC-11).
4. **Biết đã xong:** việc hiện ngay trong sticky; dòng nào chưa lưu thì có chữ nói rõ (AC-4, AC-5).
5. **Khi lỗi:** chữ đã gõ không mất, bấm "Thử lại" tại chỗ (AC-5, AC-6).
6. **Gõ nhầm:** 145 chưa sửa hay xoá được, xem Câu hỏi mở 1.

## Hiện trạng (đọc code 2026-12-22)

| Điều | Bằng chứng |
|---|---|
| Thêm tool = một dòng `GRANTABLE_TOOLS`; `KNOWN_TOOLS`, `WHATS_NEW_TOOLS` và quyền của admin suy từ đó | `apps/app/src/server/tool-catalog.ts`, `apps/app/src/server/identity/access-dto.ts` |
| "Có gì mới" **không cần** khai thêm danh sách: server suy từ danh mục, web lấy tên tool từ registry | `apps/app/src/server/tool-catalog.ts`, `apps/app/web/src/app/whats-new/whats-new-logic.ts` |
| Form Link mời và Sửa quyền tự có ô chọn cho tool `scope: "none"` | `apps/app/web/src/app/admin/shared/GrantPicker.tsx`, `apps/app/web/src/app/admin/invites/CreateInviteForm.tsx` |
| Route `self` 2xx tự phát chủ đề `todo.*` tới chính người gọi; chỉ cần đăng ký chủ đề và ánh xạ query key | `apps/app/src/server/push/route-signals.ts`, `createPushHub` ở `apps/app/src/composition-root.ts`, `apps/app/web/src/shared/api/change-feed/topics.ts` |
| Người không có translator được đưa từ `/` tới tool đầu tiên họ thấy | `defaultLanding` ở `apps/app/web/src/app/identity/tool-access.ts` |
| `/__test__/reset` xoá mọi bảng, nên bảng mới tự được dọn; không cần route harness mới | `apps/app/src/shared/testing/clear-storage.ts` |
| 401 giữa chừng điều hướng trong SPA (không tải lại trang) tới `/login?redirect=…` | `apps/app/web/src/app/identity/session-expiry.ts` |
| Chặn Enter khi bộ gõ đang ghép chữ: đã có mẫu `isComposing` | `apps/app/web/src/tools/translator/shared/IssueSearchBox.tsx` |
| Migration mới nhất là 0040 | `apps/app/src/shared/infrastructure/sqlite/migrations/` |

## Acceptance criteria

Dữ liệu e2e tạo qua UI hoặc `page.request` tới API thật của app fake; lỗi và trễ dựng bằng `page.route`. Chữ trong ngoặc kép là đề xuất, designer chốt ở mục UI rồi AC cập nhật theo.

```gherkin
Scenario: AC-1 Admin mở Todo lần đầu
  Given admin đã đăng nhập, chưa có sticky nào
  When mở "/"
  Then sidebar có nhóm "Todo" đứng sau "Worklog Assistant" và trước "Quản trị", có đúng một mục "Bảng việc"
  When bấm "Bảng việc"
  Then URL là "/todo", mục đó có aria-current="page"
  And trang có lời dẫn nói sticky là một chủ đề chứa nhiều việc và bảng chỉ mình người dùng thấy
  And form tạo sticky đang mở, con trỏ ở ô tên, một màu đã được chọn sẵn
  And không có sticky mẫu nào

Scenario: AC-2 Từ trang trống tới việc đầu tiên, không rời bàn phím
  Given bảng trống ở AC-1
  When gõ "Việc chung", Enter, gõ "Nộp phiếu thanh toán", Enter
  Then có sticky "Việc chung" chứa việc "Nộp phiếu thanh toán", chưa xong
  And lời dẫn lần đầu không còn; có nút "Thêm sticky" để tạo tiếp
  And không hộp thoại nào hiện ra
  And tải lại trang vẫn thấy đúng như vậy

Scenario: AC-3 Ghi năm việc liên tiếp
  Given sticky "Việc chung" đang trống, con trỏ ở ô ghi nhanh của nó
  When gõ lần lượt "Việc 1" tới "Việc 5", mỗi tên một Enter, không bấm chuột hay Tab
  Then sticky có đúng năm việc theo thứ tự đã gõ, số việc chưa xong hiện là 5
  And ô ghi nhanh trống và vẫn giữ con trỏ

Scenario: AC-4 Gõ nhanh hơn mạng
  Given server trả lời mỗi lần ghi việc chậm 1 giây
  When gõ "A", Enter, "B", Enter, "C", Enter liền nhau rồi gõ dở "D"
  Then ô ghi nhanh không bị khoá lần nào, chữ "D" còn nguyên khi các lần lưu trả lời
  And A, B, C hiện ngay trong sticky, có dấu "Đang lưu" tới khi lưu xong
  And khi xong sticky có đúng một A, một B, một C theo thứ tự đó, cả sau khi tải lại
  And giữ phím Enter hoặc Enter thêm khi ô trống không tạo thêm việc nào

Scenario: AC-5 Lưu việc thất bại không mất chữ
  Given ghi việc trả lỗi (lần lượt: mất mạng, 500, quá 15 giây không trả lời)
  When gõ "Gọi khách hàng", Enter rồi gõ dở "Việc sau"
  Then dòng "Gọi khách hàng" vẫn ở trong sticky với chữ "Chưa lưu", nút "Thử lại" và nút "Bỏ"
  And ô ghi nhanh vẫn có "Việc sau" và giữ con trỏ
  When hết lỗi và bấm "Thử lại"
  Then việc được lưu, đúng một bản, cả khi lần trước server đã lưu nhưng câu trả lời bị mất
  And với một dòng "Chưa lưu" khác, bấm "Bỏ" thì dòng biến mất và không có việc nào được tạo

Scenario: AC-6 Rời trang khi còn việc đang lưu hoặc chưa lưu
  Given có một việc đang lưu và một dòng "Chưa lưu"
  When chuyển sang trang khác trong app rồi quay lại "/todo" trong cùng tab
  Then việc đang lưu đã được lưu, dòng "Chưa lưu" vẫn còn và "Thử lại" được
  And đóng hoặc tải lại tab khi còn dòng như vậy thì trình duyệt hỏi xác nhận
  And không còn dòng nào như vậy thì trình duyệt không hỏi
  And đăng xuất rồi người khác đăng nhập trong cùng tab thì không thấy và không gửi dòng đó

Scenario: AC-7 Enter của bộ gõ không ghi việc
  Given bộ gõ đang ghép chữ trong ô ghi nhanh hoặc ô tên sticky (sự kiện phím có isComposing = true)
  When nhấn Enter
  Then không có request nào, chữ trong ô giữ nguyên
  When nhấn Enter lần nữa sau khi ghép xong
  Then việc được ghi đúng một lần với chữ có dấu đầy đủ

Scenario Outline: AC-8 Tên việc không hợp lệ
  When gõ <tên> vào ô ghi nhanh rồi Enter
  Then <kết quả>
  Examples:
    | tên                          | kết quả                                                                              |
    | rỗng hoặc toàn khoảng trắng  | không request, không câu lỗi, con trỏ ở lại                                          |
    | "  Họp 1-1  "                | lưu thành "Họp 1-1"                                                                  |
    | đúng 200 ký tự               | lưu đủ 200 ký tự; tên dài không có dấu cách vẫn không tràn khỏi sticky               |
    | 201 ký tự                    | không request, chữ còn nguyên trong ô, câu lỗi nói tối đa 200 và đang có 201 ký tự   |
    | trùng tên một việc đang có   | lưu thành việc thứ hai (hai việc trùng tên là bình thường)                           |
    | "<b>x</b> 日本語 https://a.b" | hiện nguyên văn, không thành thẻ HTML hay link                                       |

Scenario: AC-9 Tạo sticky
  Given đã có sticky "Việc chung" dùng màu thứ nhất
  When bấm "Thêm sticky"
  Then form mở ngay trong trang (không hộp thoại), con trỏ ở ô tên, màu ít được dùng nhất được chọn sẵn
  When chọn màu khác bằng phím mũi tên, gõ "Dự án", Enter
  Then sticky "Dự án" hiện sau "Việc chung" với màu đã chọn, con trỏ ở ô ghi nhanh của nó
  And mỗi lựa chọn màu có tên đọc được, mỗi sticky luôn hiện tên chủ đề bằng chữ
  And bấm "Huỷ" thì form đóng, không tạo gì, focus về "Thêm sticky"

Scenario: AC-10 Tạo sticky không hợp lệ hoặc lỗi
  Given đã có sticky "Việc chung"
  When gửi form với tên rỗng, dài 41 ký tự, hoặc "  việc CHUNG " (trùng, không phân biệt hoa thường)
  Then form còn mở, chữ và màu đã chọn còn nguyên, có câu lỗi riêng cho từng trường hợp
  When server lỗi lúc tạo
  Then form còn mở với chữ còn nguyên và câu lỗi; gửi lại thành công thì chỉ có một sticky
  And bấm gửi hai lần liền chỉ tạo một sticky
  And đã đủ 20 sticky thì nút "Thêm sticky" vô hiệu kèm chữ nói đã đủ 20

Scenario: AC-11 Tick xong và bỏ tick
  Given sticky có việc A, B, C chưa xong
  When tick A (bằng chuột, hoặc bằng phím Space)
  Then A chuyển xuống phần "Đã xong" cuối sticky, có gạch ngang và ô đã tick, số việc chưa xong từ 3 còn 2
  And focus vẫn ở ô tick của A
  When bỏ tick A
  Then A về đúng chỗ cũ (trước B), số việc chưa xong là 3
  And tải lại trang giữ đúng trạng thái; việc xong gần nhất đứng đầu phần "Đã xong"

Scenario: AC-12 Tick thất bại
  Given lưu trạng thái xong trả lỗi
  When tick A
  Then A trở về chưa xong và sticky có câu lỗi nhắc tên A, câu này mất ở lần tick thành công kế tiếp
  And ô ghi nhanh và chữ đang gõ không bị ảnh hưởng

Scenario: AC-13 Sticky nhiều việc không phá cái nhìn bao quát
  Given màn hình 1280×800, bốn sticky, sticky đầu có 60 việc với tên dài ngắn khác nhau
  When mở "/todo"
  Then tên của cả bốn sticky và ô ghi nhanh của sticky đầu nằm trong khung nhìn không cần cuộn trang
  And danh sách việc của sticky đầu cuộn bên trong nó; ghi thêm một việc thì việc đó được cuộn tới
  And ở bề rộng 720px trang không cuộn ngang
  And sticky có 200 việc chưa xong thì ghi thêm bị từ chối bằng câu nói rõ giới hạn, chữ không mất

Scenario: AC-14 Hai tab của cùng một người
  Given cùng người dùng mở "/todo" ở hai tab
  When tab 1 tạo sticky, ghi việc, tick
  Then tab 2 hiện theo mà không tải lại trang, và chữ đang gõ dở ở tab 2 còn nguyên
  When hai tab cùng ghi một việc vào một sticky
  Then cả hai việc đều có ở cả hai tab

Scenario: AC-15 Bảng riêng từng người
  Given "mai" và "an" đều được cấp Todo, mai có sticky S và việc T
  When an mở "/todo"
  Then an thấy bảng trống lần đầu, không có gì của mai; admin mở bảng của mình cũng không thấy
  When an gọi API ghi việc vào S hoặc tick T
  Then nhận 404, cùng thân với id không tồn tại; dữ liệu của mai không đổi
  And thao tác của mai không làm tab của an tải lại bảng

Scenario: AC-16 Cấp quyền dùng Todo
  Given member chưa được cấp Todo
  Then sidebar không có nhóm Todo; mở "/todo" thấy trang chưa được cấp quyền nêu tên "Todo"; mọi API của todo trả 403
  And tài khoản và link mời có trước story này không tự có Todo
  When admin mở form Link mời hoặc hộp Sửa quyền
  Then có ô "Cho dùng Todo" chưa tick, không có danh sách project
  When admin tick và lưu cho member chỉ có mỗi Todo, member tải lại "/"
  Then member được đưa tới "/todo" và dùng được bảng của mình

Scenario: AC-17 Không tải được bảng
  Given đọc bảng trả lỗi ở lần mở đầu
  When mở "/todo"
  Then thấy câu lỗi và nút "Thử lại", không thấy lời dẫn lần đầu hay form tạo sticky
  When hết lỗi và bấm "Thử lại"
  Then bảng hiện ra
  And nếu lỗi ở lần làm mới sau thì bảng đang có vẫn giữ, chỉ báo nhỏ

Scenario: AC-18 Lưu thời điểm tạo và xong
  Given đồng hồ là 2026-12-22T01:00:00Z
  When ghi việc, 2 giờ sau tick xong, 1 giờ sau nữa gửi lại "xong"
  Then createdAt = 01:00Z và doneAt = 03:00Z (lần "xong" lặp lại không đổi doneAt)
  When bỏ tick rồi tick lại lúc 05:00Z
  Then doneAt = null rồi = 05:00Z; createdAt không đổi

Scenario: AC-19 Luật của API và log
  Given các route /api/todo/*
  Then GET là "read", mọi route ghi là "self"; thiếu JSON → 415; thân lạ, thừa trường, quá 4 KiB → 400
  And server kiểm lại mọi luật ở AC-8, AC-10, AC-13 (kể cả ký tự xuống dòng, ký tự điều khiển → 400)
  And gửi lại cùng clientKey trả về đúng sticky/việc đã tạo, không tạo thêm; clientKey của người khác không ảnh hưởng
  And không dòng log nào chứa tên sticky hay tên việc

Scenario: AC-20 Màu sticky đọc được ở cả hai theme
  Given sáu màu sticky trong tokens.json
  Then chữ chính và chữ phụ trên từng màu nền đạt ít nhất 4.5:1, viền ô nhập đạt ít nhất 3:1, ở theme sáng và tối
  And không màu nào trùng giá trị với token trạng thái, --ai, --ai-soft, --shu, --ja-surface
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-6, AC-8 … AC-17 | e2e | `e2e/specs/145-todo-sticky-board.spec.ts` |
| AC-7 | e2e (phát `KeyboardEvent` có `isComposing`) + unit hàm thuần | như trên; `quick-add-keys.test.ts` của feature |
| AC-4, AC-5, AC-6 (hàng chờ) | thêm unit cho reducer thuần | `quick-add-queue.test.ts` của feature |
| AC-1 (thứ tự nhóm), AC-16 (danh mục) | thêm: e2e 088 sửa và re-lock, xem dưới | `e2e/specs/088-worklog-tool-shell.spec.ts` |
| AC-18, AC-19 | unit (domain, use case với SQLite `:memory:`, API) | cạnh code |
| AC-20 | unit đọc `tokens.json` | `scripts/tokens/sticky-colors.test.ts` |

AC-7 không chứng minh được với Unikey/EVKey thật: cần thử tay trên Windows bằng cả hai (Telex, "tuần này" rồi Enter ngay).

## Thiết kế kỹ thuật (đề xuất)

**API** (tool `todo`, `Cache-Control: no-store`; `userId` luôn lấy từ phiên)

| Route | Mức | Thân → kết quả |
|---|---|---|
| `GET /api/todo/board` | read | → `{ stickies: [{ id, name, color, tasks: [{ id, title, clientKey, createdAt, doneAt }] }] }` |
| `POST /api/todo/stickies` | self | `{ name, color, clientKey }` → sticky; `400 invalid_name` / `invalid_color`, `409 sticky_name_taken` / `sticky_limit` |
| `POST /api/todo/stickies/:id/tasks` | self | `{ title, clientKey }` → việc; `400 invalid_title`, `404 sticky_not_found`, `409 task_limit` |
| `PUT /api/todo/tasks/:id/done` | self | `{ done }` → việc; `404 task_not_found`. Idempotent |

**Dữ liệu**, migration 0041 (`STRICT`; không khoá ngoại sang `user_account`, như 0021):
- `todo_sticky(id, user_id, name, color, client_key, created_at)`, `UNIQUE (user_id, client_key)`.
- `todo_task(id, user_id, sticky_id → todo_sticky, title, client_key, created_at, done_at NULL)`, `UNIQUE (user_id, client_key)`.
- Chưa có cột thứ tự: 145 xếp theo `id`; 146 thêm cột và gieo từ `id`.
- `color` là số 1–6, kiểm ở domain, không `CHECK` ở DB, để đổi bảng màu không cần migration.

**`clientKey`:** web sinh một khoá cho mỗi lần Enter, gửi lại khi thử lại. Lý do: câu trả lời mất mà gửi lại sẽ thành hai việc, và 145 chưa xoá được. GET trả `clientKey` để web biết dòng chờ nào đã có trên server, tránh hiện đôi khi tín hiệu đẩy tới trước câu trả lời. **Không dùng `crypto.randomUUID`**: hàm đó chỉ có ở origin an toàn, mà member mở app qua `http` trong LAN; dùng `crypto.getRandomValues`.

**Hàng chờ ghi nhanh (web):** giữ ở store cấp module, không ở state component (tiền lệ `apps/app/web/src/app/new-version/version-store.ts`), vì rời trang ngay sau Enter vẫn phải gửi tiếp. Mỗi sticky gửi tuần tự để giữ thứ tự; hạn 15 giây mỗi lần; một dòng lỗi không chặn dòng sau. Store gắn với người đang đăng nhập, đổi người thì bỏ. Chỉ chứa việc **chưa có** trên server, nên không vi phạm luật "không chép dữ liệu server vào state". Không lưu `localStorage` (tên việc không nên nằm lại trên máy dùng chung).

**Đồng bộ tab:** chủ đề `todo.board`, người nhận `toolTarget` → query `["todo","board"]`. Không poll.

## Test phải sửa vì có tool thứ ba

Cách rà: đăng ký thử tool `todo` trong một bản sao tạm của repo, chạy `pnpm test` và e2e.

**E2e đã khoá, trong quyền user đã cho (088), đúng hai dòng:**

| Dòng | Hiện tại | Sửa tối thiểu |
|---|---|---|
| `e2e/specs/088-worklog-tool-shell.spec.ts:139` (AC-1, nhóm sidebar) | `["translator", TOOL, "admin"]` | `["translator", TOOL, "todo", "admin"]` |
| `e2e/specs/088-worklog-tool-shell.spec.ts:273` (AC-5, form Link mời) | `["translator", TOOL]` | `["translator", TOOL, "todo"]` |

Dòng 331 và 340 **không cần sửa**: chúng đọc quyền của link vừa tạo (chỉ hai tool được tick), không đọc danh mục.

**Kết quả rà e2e (2026-12-22):** với tool `todo` giả (một mục sidebar, trang trống, chưa có API) và đúng hai dòng trên đã sửa, cả bộ e2e qua: 755/755. **Không e2e nào ngoài 088 phải sửa**, nên không cần xin thêm quyền re-lock. `pnpm verify` ở cuối story vẫn là phép kiểm cuối.

**Unit (không khoá), sửa kỳ vọng:**

| File | Dòng | Sửa |
|---|---|---|
| `apps/app/src/server/api-route.test.ts` | 280–283; bảng ở test "bảng hiện tại" | thêm `{ id: "todo", scope: "none" }`; thêm bốn route |
| `apps/app/src/server/identity/identity-api.test.ts` | 67, 71, 106, 113 | `access.tools` của admin thêm `{ tool: "todo" }` |
| `apps/app/src/server/identity/access-gate.test.ts` | 217 | như trên |
| `apps/app/src/server/identity/invite-api.test.ts` | 143, 158 | thêm `"todo"`; thêm `{ tool: "todo", scope: "none", projects: [] }` |
| `apps/app/src/cli/user/run-user.test.ts` | 190 | `user_version` 40 → 41 (do migration, chưa chạy thử) |

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Todo, Sticky, Việc, Ghi nhanh, Khoá phía client. Không dùng `Topic` trong code cho chủ đề vì đã có `ChangeTopic` (Chủ đề thay đổi).
- **Aggregate / invariant:** `Sticky` và `TodoTask` thuộc đúng một người; luật ở `docs/domain/bounded-contexts/task-board.md` (mới).
- **Event:** không. Không context nào khác cần biết.
- **Port mới:** `TaskBoardRepository` (nội bộ context). Không hệ ngoài, nên không cần fake hay route harness.
- **Context map:** thêm hàng Task Board, chưa nối context nào (đã sửa).
- **ADR:** **không cần** ở 145: tool mới theo ADR-0017/0028, migration theo ADR-0008, đồng bộ tab theo ADR-0037, đều đúng khuôn. ADR-0061 (đọc chéo tool) viết trước 148.

## UI (nếu có)
Chờ bước design. Yêu cầu cho designer:
- Hiện đại, nhìn bao quát: mọi sticky trên một màn, tên và số việc chưa xong đọc được khi liếc. Trang phải làm rõ ô ghi nhanh là việc chính.
- **Sáu màu sticky** cho sáng và tối theo AC-20, mỗi màu có tên tiếng Việt. Màu chỉ mang nghĩa chủ đề, không gợi mức gấp hay lỗi.
- **Quyết định kiểu giấy nhớ so với quy tắc "phân tách bằng viền, không đổ bóng"** (`docs/architecture/design-tokens.md`): đề xuất giữ phẳng, nền màu + viền. Muốn có bóng thì sửa quy tắc đó và thêm token, không pha bóng trong component.
- Token thêm ở cả Design System artifact và `tokens.json`.
- State cần vẽ: đang tải, lỗi tải, lỗi làm mới nền, trống lần đầu, có dữ liệu, sticky trống, sticky dài cuộn bên trong, dòng đang lưu, dòng "Chưa lưu", phần "Đã xong", form tạo sticky (kèm lỗi, đang gửi), đủ 20 sticky, bề rộng 720px.
- Chừa chỗ cho dải Hôm nay ở trên (147) và menu của sticky/việc (146); không vẽ trước nút chưa hoạt động.
- Copy: gọi là "sticky" hay "chủ đề" thì thống nhất toàn màn. Không từ kỹ thuật.
- `data-testid` tối thiểu: `nav-todo-board`, `todo-page` (`data-state`), `todo-intro`, `todo-add-sticky`, `todo-sticky-form`, `todo-sticky-name`, `todo-sticky-color`, `todo-sticky` (`data-color`), `todo-sticky-open-count`, `todo-quick-add`, `todo-quick-add-error`, `todo-task` (`data-state` = `open` | `done` | `saving` | `unsaved`), `todo-task-toggle`, `todo-task-retry`, `todo-task-discard`.

## Ngoài phạm vi
- Sửa tên/màu, xoá, chuyển, sắp xếp, gập việc đã xong, dán nhiều dòng, link bấm được: 146. Dán nhiều dòng ở 145 bị ô nhập một dòng gộp lại thành một tên.
- Dải Hôm nay: 147. Issue: 148, 149. Cờ, hạn: 150. AI: 153.
- Ô ghi nhanh từ mọi trang, phím tắt mở tool, huy hiệu ở sidebar, chuông.
- Cấp tool cho member. Trước khi cấp phải nói rõ tên việc nằm dạng rõ trong `app.db` và bản sao lưu (R9).
- Hiện giờ tạo/xong trên màn (chỉ lưu và trả qua API).

## Giả định (làm theo, sai thì báo)
1. Tên tool "Todo", mục "Bảng việc", URL `/todo`; đứng sau Worklog Assistant ở sidebar.
2. Giới hạn: tên việc 200 ký tự, tên sticky 40, 20 sticky mỗi người, 200 việc **chưa xong** mỗi sticky (không tính việc đã xong, để không ai kẹt khi chưa có xoá).
3. Tên sticky không trùng trong bảng của một người, vì tên là thứ phân biệt chủ đề khi không nhìn màu, và 147 hiện tên này cạnh từng việc.
4. Việc mới vào cuối phần chưa xong, như viết ra giấy.

## Câu hỏi mở
Mặc định làm theo phương án đề xuất; user xem ở GATE design.

- [ ] **1. Gõ nhầm tên thì sao khi chưa có sửa/xoá?** Việc gõ nhầm: tick xong rồi ghi lại, còn một dòng thừa ở "Đã xong" và số việc xong dư một. Sticky gõ nhầm tên: nằm lại trên bảng, không có cách gỡ. **Đề xuất:** giữ 145 như phạm vi, coi là bản chạy thử và làm **146 trước 147**, chỉ dùng thật sau 146. *Hệ quả:* dải Hôm nay tới muộn một story. *Phương án khác:* kéo "đổi tên sticky và việc" vào 145 → vượt M, phải tách; hoặc giữ thứ tự 147 rồi 146 → chịu lỗi gõ lâu hơn một story.
- [ ] **2. Việc đã xong nằm ở đâu?** **Đề xuất:** xuống cuối sticky, dưới chữ "Đã xong", gạch ngang; 146 thêm gập. *Hệ quả:* việc còn phải làm luôn ở trên, nhưng dòng nhảy chỗ khi tick. *Phương án khác:* giữ nguyên chỗ và gạch ngang như giấy → không nhảy, nhưng sticky rối dần.
- [ ] **3. Bao nhiêu màu?** **Đề xuất:** 6 màu cố định, tự chọn sẵn màu ít dùng nhất. *Hệ quả:* từ sticky thứ bảy màu lặp lại, phân biệt bằng tên. *Phương án khác:* 8 màu → khó tách nhau và khó tránh đỏ, vàng, xanh lá đang mang nghĩa trạng thái.
- [ ] **4. Có tạo sẵn sticky mẫu không?** **Đề xuất:** không, chỉ có lời dẫn và form mở sẵn. *Hệ quả:* người dùng phải gõ một tên chủ đề trước việc đầu tiên. *Phương án khác:* tạo sẵn "Việc chung" → ghi được ngay, nhưng ai không thích tên đó thì chưa đổi được cho tới 146.

## Cỡ
**M, sát trần:** backend nhỏ (hai bảng, bốn route, không hệ ngoài); phần nặng là hàng chờ ghi nhanh, bố cục sticky và token. Kéo thêm sửa/xoá vào thì vượt.

Nếu lúc implement thấy vượt, cắt theo thứ tự, báo user trước:
1. AC-6 phần hỏi xác nhận khi đóng tab.
2. AC-14 (hai tab tự cập nhật): còn lại tải lại khi quay về tab.

Nếu vẫn vượt thì tách, lát đầu vẫn dùng được trên màn:
- **145a:** khung tool, quyền, token, tạo sticky, ghi việc và tick; lưu lỗi thì giữ chữ và cho thử lại (AC-1, 2, 3, 5, 7–13, 15–20). Ô khoá trong lúc lưu.
- **145b:** hàng chờ gõ nhanh hơn mạng, giữ dòng khi rời trang, hai tab (AC-4, 6, 14).

## Kế hoạch implement
Mỗi bước một commit, theo TDD.
1. **Domain:** kiểu `Sticky`, `TodoTask`; `parseStickyName`, `parseTaskTitle` (NFC, trim, đếm theo ký tự Unicode), `StickyColor`, luật trùng tên, giới hạn, `doneDecision` (AC-8, 10, 18). Kiểm: unit thuần.
2. **Application:** port `TaskBoardRepository`; use case `GetBoard`, `AddSticky`, `AddTask`, `SetTaskDone`; ghi trong `UnitOfWork.run`; giờ từ `Clock` (AC-15, 18, 19). Kiểm: unit.
3. **Infrastructure:** migration 0041 + `SqliteTaskBoardRepository`; sửa `run-user.test.ts`. Kiểm: `migrations.test.ts`, repository trên `:memory:`.
4. **HTTP và nền tảng:** `todo` vào `GRANTABLE_TOOLS`; `registerTodoApi` + dòng gọi ở `server/app.ts`; lắp ở composition root cho cả nhánh thật và fake; chủ đề `todo.board`; sửa unit ở bảng trên (AC-15, 16, 19). Kiểm: `pnpm test`.
5. **Token:** sáu màu theo design, `pnpm tokens`, `sticky-colors.test.ts`, cập nhật `docs/architecture/design-tokens.md` (AC-20).
6. **Web, khung và đọc:** `tools/todo/{tool.ts,routes.ts}`, registry, router, `topics.ts`; feature `board` với các state tải/lỗi/trống; tạo sticky; tick (AC-1, 2, 9–12, 15–17). Kiểm: `router.test.ts`, e2e tương ứng.
7. **Web, ghi nhanh:** `quick-add-keys.ts`, `quick-add-queue.ts`, store, cuộn bên trong (AC-3 … 8, 13, 14).
8. **Docs:** tạo `docs/product/tools/todo/README.md`; sửa dòng todo ở `docs/product/README.md`, hai CLAUDE.md của backend và web, `Tool:` trong `docs/features/_template.md`, và `CLAUDE.md` gốc. **File gốc đang 7987/8000 ký tự** (`scripts/docs/doc-paths.test.ts` chặn ở 8000), nên phải rút gọn trước khi thêm todo: gộp ba dòng "Tool …" của bảng "Sửa gì → đọc gì" thành một dòng.

E2e 088 do `e2e-writer` sửa đúng hai dòng ở trên; user xem rồi mới `pnpm e2e:lock`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | Spec draft, 20 AC, cỡ M sát trần, 4 câu hỏi mở. Rà test bằng bản sao tạm có tool `todo` giả |
