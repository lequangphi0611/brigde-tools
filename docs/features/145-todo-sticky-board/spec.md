# 145 — Khung tool Todo và bảng sticky đầu tiên

- Trạng thái: done
- Tool: todo
- Context: **Task Board** (`tools/todo/contexts/task-board` dưới `apps/app/src`, mới) + shell (registry web, danh mục tool backend). Không đổi Identity & Access, translator, worklog-assistant, `packages/*`
- Cần UI: **có** (design đã duyệt 2026-12-23)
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
  And trang có lời dẫn nói sticky là một chủ đề chứa nhiều việc và trong Bridge Tools chỉ mình người dùng thấy bảng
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
  Then dòng "Gọi khách hàng" vẫn ở trong sticky với chữ "Chưa lưu", lý do, nút "Thử lại" và nút "Bỏ"
  And dải tên sticky có nhãn "1 chưa lưu", và ô ghi nhanh không đổi vị trí khi nhãn hiện ra
  And ô ghi nhanh vẫn có "Việc sau" và giữ con trỏ
  When hết lỗi và bấm "Thử lại"
  Then việc được lưu, đúng một bản, cả khi lần trước server đã lưu nhưng câu trả lời bị mất
  And với một dòng "Chưa lưu" khác mà server đã trả lỗi rõ ràng (500), bấm "Bỏ" thì dòng biến mất và không có việc nào được tạo
  When server đã lưu nhưng câu trả lời bị mất (mất mạng, quá giờ) và đọc lại được bảng
  Then việc hiện là đã lưu, đúng một bản, không thành dòng "Chưa lưu"

Scenario: AC-6 Rời trang khi còn việc đang lưu hoặc chưa lưu
  Given có một việc đang lưu và một dòng "Chưa lưu"
  When chuyển sang trang khác trong app rồi quay lại "/todo" trong cùng tab
  Then việc đang lưu đã được lưu, dòng "Chưa lưu" vẫn còn và "Thử lại" được
  And đóng hoặc tải lại tab khi còn dòng như vậy thì trình duyệt hỏi xác nhận
  And không còn dòng nào như vậy thì trình duyệt không hỏi
  And đăng xuất rồi người khác đăng nhập trong cùng tab thì không thấy và không gửi dòng đó
  When phiên hết hạn (401) lúc đang lưu, rồi chính người đó đăng nhập lại trong cùng tab
  Then dòng vẫn còn, là "Chưa lưu", và "Thử lại" được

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
  When server trả lời chậm và người dùng tick rồi bỏ tick A liền nhau
  Then trạng thái cuối trên màn và sau khi tải lại đều là lần bấm cuối (chưa xong)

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
  And gửi lại một sticky đã lưu không bị báo trùng tên; gửi lại việc thứ 200 hay sticky thứ 20 đã lưu không bị báo đủ giới hạn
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

**Dữ liệu**, migration 0043 (lúc làm là 0041, đổi số khi merge PR #45) (`STRICT`; không khoá ngoại sang `user_account`, như 0021):
- `todo_sticky(id, user_id, name, color, client_key, created_at)`, `UNIQUE (user_id, client_key)`.
- `todo_task(id, user_id, sticky_id → todo_sticky, title, client_key, created_at, done_at NULL)`, `UNIQUE (user_id, client_key)`.
- `id INTEGER PRIMARY KEY AUTOINCREMENT` ở **cả hai bảng**: 146 xoá được việc, 147 lưu `{kind, id}`; thiếu nó SQLite có thể cấp lại id cũ và mục Hôm nay trỏ sang việc khác (tiền lệ migration 0015, 0023).
- Khoá ngoại `sticky_id` không `ON DELETE CASCADE` (ADR-0008: dựng lại bảng cha sẽ xoá dây chuyền). Không `UNIQUE` tên sticky ở DB, luật nằm ở domain.
- Mọi câu SQL, kể cả `UPDATE`, lọc theo `user_id`; thêm việc phải kiểm sticky thuộc người gọi.
- Chưa có cột thứ tự: 145 xếp theo `id`; 146 thêm cột và gieo từ `id`.
- `color` là số 1–6, kiểm ở domain, không `CHECK` ở DB, để đổi bảng màu không cần migration.

**`clientKey`:** web sinh một khoá cho mỗi lần Enter, gửi lại khi thử lại. Lý do: câu trả lời mất mà gửi lại sẽ thành hai việc, và 145 chưa xoá được. GET trả `clientKey` để web biết dòng chờ nào đã có trên server, tránh hiện đôi khi tín hiệu đẩy tới trước câu trả lời. **Không dùng `crypto.randomUUID`**: hàm đó chỉ có ở origin an toàn, mà member mở app qua `http` trong LAN; dùng `crypto.getRandomValues`.

**Thứ tự kiểm ở server:** trong cùng transaction, tìm `clientKey` của người gọi **trước**, rồi mới xét trùng tên và giới hạn.

**Hàng chờ ghi nhanh (web):** giữ ở store cấp module, không ở state component (tiền lệ `apps/app/web/src/app/new-version/version-store.ts`), vì rời trang ngay sau Enter vẫn phải gửi tiếp. Một hàng chờ chung cho cả bảng, gửi tuần tự để giữ thứ tự; hạn 15 giây mỗi lần; một dòng lỗi không chặn dòng sau. Store gắn với `username` đang đăng nhập (`SessionDto` không có id), đổi người hoặc chủ động đăng xuất thì bỏ. Dòng gửi lại muộn đứng sau các việc đã lưu trước nó (xếp theo `id`). Chỉ chứa việc **chưa có** trên server, nên không vi phạm luật "không chép dữ liệu server vào state". Không lưu `localStorage` (tên việc không nên nằm lại trên máy dùng chung).

Khi một lần gửi không thành:

| Kết quả | Xử lý |
|---|---|
| Mất mạng, quá giờ (**chưa rõ** đã lưu chưa) | Đọc lại bảng, đối chiếu `clientKey`: có → coi là đã lưu; không, hoặc không đọc được → "Chưa lưu". Khi không đọc được, "Bỏ" chỉ gỡ dòng ở máy, không hứa là chưa tạo |
| 4xx khác, 5xx | "Chưa lưu" kèm lý do |
| 401 | Dừng hàng chờ, giữ dòng; đúng người đó đăng nhập lại thì "Thử lại" được |
| 403, 404 | Giữ chữ, nói lý do, không tự gửi lại |

Tab khác đổi tài khoản: cookie dùng chung nên lần gửi đi bằng phiên mới, server trả 404 (AC-15), không ghi nhầm bảng.

**Ghi thành công:** huỷ GET đang chạy, gộp kết quả vào cache, gỡ dòng chờ, rồi tải lại. Tab đang ghi không phụ thuộc tín hiệu đẩy.

**Tick:** mỗi việc chỉ một `PUT` đang chạy, giữ ý định cuối và gửi tiếp nếu khác; tránh hai `PUT` tới ngược thứ tự.

**Đồng bộ tab:** chủ đề `todo.board`, người nhận `toolTarget` → query `["todo","board"]`, thêm vào `REREAD_AFTER_IN_FLIGHT` (`apps/app/web/src/shared/api/change-feed/topics.ts`) vì tín hiệu tới lúc GET đang chạy bị gộp mất. Đọc bằng `usePolledQuery`, có poll dự phòng 60/30 giây theo ADR-0037 mục 8.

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
Design user duyệt 2026-12-23. Canvas: https://claude.ai/artifact/FTkQNKjN1xNpXKysr7pwzY (23 khung). Chỗ nào canvas khác mục này thì **theo mục này**.

**Khác canvas:** nhãn "{n} chưa lưu" nằm **cùng hàng** với tên sticky và số việc, không làm dải tên cao thêm, để ô ghi nhanh không bị đẩy xuống lúc đang gõ. Nhãn xếp trên số việc ở góc phải và giữ sẵn chỗ, nên tên không xuống dòng khác đi khi nhãn hiện. Tên dài thì tên xuống dòng, không phải nhãn.

**Bố cục**
- `PageLayout`; thanh trên có "Bảng việc" và nút phụ "Thêm sticky" (ẩn khi đang tải, lỗi tải, bảng trống).
- Lưới `repeat(auto-fill, minmax(280px, 1fr))`, gap `--space-4`: 3 cột ở 1280, 2 cột ở 720; `align-items: start`, sticky cùng hàng thẳng mép trên nhưng **không** kéo cao bằng nhau (khác canvas).
- Sticky cao đúng bằng nội dung, không có chiều cao tối thiểu, tối đa `clamp(300px, calc((100vh - 120px) / 2), 480px)` (công thức chưa thử, chỉnh khi chụp màn thật miễn AC-13 đúng). Quá mức tối đa thì cuộn bên trong. Người dùng không tự đổi cỡ.
- Kiểu **phẳng**: nền `--sticky-N`, viền và dải tên `--sticky-N-strong`, không đổ bóng.
- Trong sticky, trên xuống: dải tên (tên `t-title-section`, nhãn chưa lưu, số việc) → ô ghi nhanh nền `--bg`, đứng yên → vùng cuộn: việc chưa xong, rồi "Đã xong".
- Dòng việc `t-body`, ô tick 16px trong vùng bấm 24px; chỉ ô tick đổi trạng thái, bấm chữ thì không (146 dùng chữ để sửa).
- Form tạo là một sticky đang thành hình ở cuối lưới, nền theo màu đang chọn; mở form thì cuộn tới form.
- "Đang lưu" chỉ hiện sau khoảng 400ms. Tick giữ focus bằng `focus({ preventScroll: true })`.
- Chừa chỗ: dải Hôm nay (147) trên lưới; menu (146) ở bên phải dải tên và cuối dòng việc. Không vẽ nút chưa hoạt động.

**Copy**

| Chỗ | Chữ |
|---|---|
| Sidebar | "Todo" / "Bảng việc" |
| Lời dẫn | "Mỗi sticky là một chủ đề" / "Đặt tên một chủ đề, ví dụ “Việc chung”, rồi ghi các việc của chủ đề đó vào trong. Trong Bridge Tools, chỉ mình bạn thấy bảng này." |
| Nút | "Thêm sticky", "Tạo sticky", "Đang tạo…", "Huỷ" (không có ở lần đầu) |
| Form | "Tên sticky"; placeholder "Ví dụ: Việc chung"; "Màu: {tên màu}" |
| Lưu ý trong form (146 gỡ) | "Hiện chưa sửa hay xoá được sticky, hãy xem lại tên trước khi tạo." |
| Lỗi tên sticky | "Hãy đặt tên cho sticky." / "Tên sticky tối đa 40 ký tự, đang có {n}." / "Đã có sticky “{tên}”. Hãy đặt tên khác." |
| Lỗi server hoặc mạng khi tạo | "Chưa tạo được sticky. Hãy bấm Tạo sticky lần nữa." |
| Đủ 20 | "Đã đủ 20 sticky, không thêm được nữa." |
| Ô ghi nhanh | placeholder "Ghi việc rồi nhấn Enter"; `aria-label` "Ghi việc vào {tên sticky}" |
| Số việc | "{n} chưa xong" (đếm cả dòng đang lưu và chưa lưu); nhãn "{n} chưa lưu" |
| Sticky trống / đã xong | "Chưa có việc nào." / "Đã xong ({n})" |
| Dòng việc | "Đang lưu"; "Chưa lưu" + "Thử lại" + "Bỏ" |
| Tên việc quá dài | "Tên việc tối đa 200 ký tự, đang có {n}." |
| Đủ 200 | "Sticky đã đủ 200 việc chưa xong. Tick xong bớt rồi ghi tiếp." |
| Tick lỗi | "Chưa cập nhật được “{tên}”. Hãy tick lại." |
| Đang tải | "Đang tải bảng việc…" |
| Lỗi tải | "Không tải được bảng việc" / "Có thể do mất mạng hoặc Bridge Tools đang tắt. Hãy thử lại sau ít phút." / "Thử lại" |
| Lỗi làm mới | "Chưa cập nhật được bảng, sẽ tự thử lại." |

Lý do ở dòng "Chưa lưu":

| Kết quả gửi | Chữ |
|---|---|
| Mất mạng, quá giờ; đọc lại bảng không thấy việc | "Mất kết nối khi lưu." |
| Mất mạng, quá giờ; không đọc lại được bảng | "Mất kết nối, có thể việc này đã được lưu." |
| 5xx, 4xx khác | "Bridge Tools gặp lỗi khi lưu." |
| 401 | "Phiên đăng nhập hết hạn khi đang lưu." |
| 403 | "Bạn không còn được cấp quyền dùng Todo." |
| 404 | "Không tìm thấy sticky này trên bảng của bạn." |
| 409 `task_limit` | "Sticky đã đủ 200 việc chưa xong." |

**Token** (thêm vào `tokens.json` và Design System). Trên `-strong` chỉ dùng chữ `--ink` (`--ink-muted` không đủ tương phản), khoá trong `sticky-colors.test.ts`.

| Token | Tên màu | Nền sáng / tối | `-strong` sáng / tối |
|---|---|---|---|
| `sticky-1` | Vàng chanh | `#f5f5b5` / `#393917` | `#e7e689` / `#434213` |
| `sticky-2` | Xanh trời | `#c7edff` / `#163c4b` | `#a4e2fe` / `#04465c` |
| `sticky-3` | Hồng | `#fecce1` / `#3d1f2d` | `#febbd7` / `#57253e` |
| `sticky-4` | Xanh ngọc | `#c5f8ea` / `#153f36` | `#9deed9` / `#024b3e` |
| `sticky-5` | Tím | `#e0d1ff` / `#2f2243` | `#d8c5ff` / `#412b62` |
| `sticky-6` | Nâu cát | `#f5d6bb` / `#382614` | `#f7c69a` / `#51310f` |

`sticky-control` (viền ô nhập, ô tick, ô chọn màu): `#636a79` / `#9aa1ae`.

**`data-testid`**
- Trang: `nav-todo-board`, `todo-page` (`data-state` = `loading` | `error` | `empty` | `ready`), `todo-intro`, `todo-add-sticky`, `todo-sticky-limit`, `todo-loading`, `todo-load-error`, `todo-load-retry`, `todo-refresh-error`.
- Form: `todo-sticky-form`, `todo-sticky-name`, `todo-sticky-color` (từng radio, tên màu ở `aria-label`), `todo-sticky-color-name`, `todo-sticky-form-note`, `todo-sticky-form-error`, `todo-sticky-submit`, `todo-sticky-cancel`.
- Sticky: `todo-sticky` (`data-color` = 1–6), `todo-sticky-open-count`, `todo-sticky-unsaved-count`, `todo-sticky-empty`, `todo-quick-add`, `todo-quick-add-error`, `todo-tick-error`.
- Việc: `todo-task` (`data-state` = `open` | `done` | `saving` | `unsaved`), `todo-task-toggle` (không có ở `unsaved`, `disabled` ở `saving`), `todo-task-retry`, `todo-task-discard`.

## Ngoài phạm vi
- Sửa tên/màu, xoá, chuyển, sắp xếp, gập việc đã xong, dán nhiều dòng, link bấm được: 146. Dán nhiều dòng ở 145 bị ô nhập một dòng gộp lại thành một tên.
- Dải Hôm nay: 147. Issue: 148, 149. Cờ, hạn: 150. AI: 153.
- Ô ghi nhanh từ mọi trang, phím tắt mở tool, huy hiệu ở sidebar, chuông.
- Cấp tool cho member. Trước khi cấp phải nói rõ tên việc nằm dạng rõ trong `app.db` và bản sao lưu (R9).
- Hiện giờ tạo/xong trên màn (chỉ lưu và trả qua API).

## Để lại cho story sau
- **146:** nên xoá mềm (`deleted_at`), vì hoàn tác cần giữ id và lần gửi lại trễ cùng `clientKey` không được dựng lại việc đã xoá. Giới hạn số việc xong trả về mỗi sticky, kèm tổng `doneCount`; e2e 145 không khoá "hiện toàn bộ việc đã xong".
- **146, hỏi user trước:** link bấm được trái với e2e AC-8 đã khoá (việc chứa URL không có thẻ `a`), cần re-lock đúng chỗ đó. Gập việc đã xong phải giữ vài việc xong gần nhất trên màn (e2e AC-11).
- **146, bẫy:** dòng "Chưa lưu" của sticky đã bị xoá ở tab khác không còn chỗ hiện mà trình duyệt vẫn hỏi khi đóng tab; `add-task.ts` trả mọi hàng khớp `clientKey`, kể cả hàng xoá mềm; DTO của việc chưa có `stickyId` (cần khi chuyển việc); luật thứ tự nằm ở cả `domain/todo-task.ts` và web `board-logic.ts`; dán nhiều dòng thì chỉ tải lại bảng khi hàng chờ cạn.
- **146, từ dùng thử 145:** người thử tưởng bấm vào dòng việc là sửa được chữ; ô ghi việc không nói trước là chưa sửa được. Sticky dài bị cắt vừa khít một dòng nên không có dấu hiệu còn việc bên dưới (thấy ở 1280×800, 9 việc hiện 7): cân nhắc mép mờ hoặc dòng "còn n việc".
- **148:** testid riêng cho sticky issue; không đặt chủ đề đẩy issue dưới tiền tố `todo.` (route `self` phát mọi chủ đề của tool), ghi vào ADR-0061.
- **Trước K2:** hỏi user có cần sao lưu `app.db` định kỳ (story riêng).
- **147:** nên trả tham chiếu Hôm nay ngay trong `GET /api/todo/board`. id issue là TEXT, id việc là số; cột tham chiếu của bảng Hôm nay phải chứa được cả hai.

## Giả định (làm theo, sai thì báo)
1. Tên tool "Todo", mục "Bảng việc", URL `/todo`; đứng sau Worklog Assistant ở sidebar.
2. Giới hạn: tên việc 200 ký tự, tên sticky 40, 20 sticky mỗi người, 200 việc **chưa xong** mỗi sticky (không tính việc đã xong, để không ai kẹt khi chưa có xoá).
3. Tên sticky không trùng trong bảng của một người, vì tên là thứ phân biệt chủ đề khi không nhìn màu, và 147 hiện tên này cạnh từng việc.
4. Việc mới vào cuối phần chưa xong, như viết ra giấy.

## Câu hỏi mở
User đồng ý cả bốn phương án đề xuất (2026-12-23), gồm làm 146 trước 147.

- [x] **1. Gõ nhầm tên thì sao khi chưa có sửa/xoá?** Việc gõ nhầm: tick xong rồi ghi lại, còn một dòng thừa ở "Đã xong" và số việc xong dư một. Sticky gõ nhầm tên: nằm lại trên bảng, không có cách gỡ. **Đề xuất:** giữ 145 như phạm vi, coi là bản chạy thử và làm **146 trước 147**, chỉ dùng thật sau 146. *Hệ quả:* dải Hôm nay tới muộn một story. *Phương án khác:* kéo "đổi tên sticky và việc" vào 145 → vượt M, phải tách; hoặc giữ thứ tự 147 rồi 146 → chịu lỗi gõ lâu hơn một story.
- [x] **2. Việc đã xong nằm ở đâu?** **Đề xuất:** xuống cuối sticky, dưới chữ "Đã xong", gạch ngang; 146 thêm gập. *Hệ quả:* việc còn phải làm luôn ở trên, nhưng dòng nhảy chỗ khi tick. *Phương án khác:* giữ nguyên chỗ và gạch ngang như giấy → không nhảy, nhưng sticky rối dần.
- [x] **3. Bao nhiêu màu?** **Đề xuất:** 6 màu cố định, tự chọn sẵn màu ít dùng nhất. *Hệ quả:* từ sticky thứ bảy màu lặp lại, phân biệt bằng tên. *Phương án khác:* 8 màu → khó tách nhau và khó tránh đỏ, vàng, xanh lá đang mang nghĩa trạng thái.
- [x] **4. Có tạo sẵn sticky mẫu không?** **Đề xuất:** không, chỉ có lời dẫn và form mở sẵn. *Hệ quả:* người dùng phải gõ một tên chủ đề trước việc đầu tiên. *Phương án khác:* tạo sẵn "Việc chung" → ghi được ngay, nhưng ai không thích tên đó thì chưa đổi được cho tới 146.

## Cỡ
**M, sát trần:** backend nhỏ (hai bảng, bốn route, không hệ ngoài); phần nặng là hàng chờ ghi nhanh, bố cục sticky và token. Kéo thêm sửa/xoá vào thì vượt.

Nếu lúc implement thấy vượt, cắt theo thứ tự, báo user trước:
1. AC-6 phần hỏi xác nhận khi đóng tab.
2. Không cắt AC-14: cơ chế đẩy có sẵn, cắt tiết kiệm rất ít.

Nếu vẫn vượt thì tách, lát đầu vẫn dùng được trên màn:
**Không tách theo hướng này trước khi hỏi user** (điều kiện dừng của chiến dịch); lát đầu mất tính năng gõ nhanh, tức tiêu chí sống còn. Cách khác: khung tool và token trước, bảng và ghi nhanh sau.
- **145a:** khung tool, quyền, token, tạo sticky, ghi việc và tick; lưu lỗi thì giữ chữ và cho thử lại (AC-1, 2, 3, 5, 7–13, 15–20). Ô khoá trong lúc lưu.
- **145b:** hàng chờ gõ nhanh hơn mạng, giữ dòng khi rời trang, hai tab (AC-4, 6, 14).

## Kế hoạch implement
Mỗi bước một commit, theo TDD.
1. **Domain:** kiểu `Sticky`, `TodoTask`; `parseStickyName`, `parseTaskTitle` (NFC, trim, đếm theo ký tự Unicode), `StickyColor`, luật trùng tên, giới hạn, `doneDecision` (AC-8, 10, 18). Kiểm: unit thuần.
2. **Application:** port `TaskBoardRepository`; use case `GetBoard`, `AddSticky`, `AddTask`, `SetTaskDone`; ghi trong `UnitOfWork.run`; giờ từ `Clock` (AC-15, 18, 19). Kiểm: unit, gồm log ở nhánh lỗi DB.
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
| 1b Tư vấn | 2026-12-22 | advisor (solution): khuyên giữ một story, làm hàng chờ ngay, sửa 7 điểm; quyết theo cả 7 (id không tái dùng, lỗi "chưa rõ" đối chiếu `clientKey`, đọc lại sau GET đang chạy, poll dự phòng, 401/403/404 và đổi người, tick tuần tự, `clientKey` trước giới hạn). Không cần ADR |
| GATE 1 | 2026-12-22 | Orchestrator duyệt theo quyền uỷ. 4 câu hỏi mở theo đề xuất, trình user ở GATE 2; câu 1 (146 trước 147) đổi thứ tự chiến dịch nên chờ user quyết |
| Câu hỏi mở | 2026-12-23 | User đồng ý cả 4 đề xuất; chiến dịch đổi thứ tự 146 trước 147. Design chưa duyệt |
| 2 Design | 2026-12-23 | Canvas (riêng tư): https://claude.ai/artifact/FTkQNKjN1xNpXKysr7pwzY, 23 khung. Orchestrator đã xem đủ khung và tính lại tương phản: đạt AC-20, không trùng token. Đề xuất sửa: nhãn "n chưa lưu" nằm cùng hàng tên để không đẩy ô ghi nhanh xuống lúc đang gõ |
| GATE 2 | 2026-12-23 | **Chờ user:** duyệt design; phẳng (đề xuất) hay có bóng; 13 token màu; bốn phần thêm ngoài AC (nhãn "n chưa lưu", câu nhắc chưa sửa/xoá được, số việc đã xong, tên màu đang chọn); chỗ sửa nhãn ở dòng trên |
| GATE 2 | 2026-12-23 | User duyệt: kiểu phẳng, sáu màu, bốn phần thêm, sửa nhãn "chưa lưu". Thêm chọn cỡ sticky (Vừa / Cao / Rộng gấp đôi) vào story 146; 145 giữ tự co giãn |
| UI chỉnh | 2026-12-23 | User: mỗi sticky cao theo đúng nội dung, vẫn có trần rồi cuộn; bỏ chọn cỡ khỏi 146 (thay quyết định ở dòng GATE 2) |
| 3 E2e | 2026-12-23 | 41 test mới, sửa đúng hai dòng 088. **GATE 3 chờ user duyệt, chưa khoá** (`pnpm e2e:lock:check` và e2e trên CI đỏ tới khi khoá và làm xong). Test giả định: việc thứ 201 bị chặn ngay ở ô ghi nhanh; tick hiện ngay trước khi server trả lời; hạn 15 giây dùng `setTimeout` + `AbortController` (đồng hồ giả của Playwright không điều khiển `AbortSignal.timeout`) |
| GATE 3 | 2026-12-23 | User duyệt bộ test. Chạy lại: 43 đỏ vì thiếu tính năng (41 của 145, 2 của 088), 18 xanh. Đã khoá, chỉ đổi hash 088 và thêm 145 |
| 4 Implement (bước 1–5) | 2026-12-23 | Domain, use case, migration 0041, API, chủ đề đẩy, 13 token. Orchestrator tự chạy: typecheck sạch, 531 file unit xanh (7719 test). E2e chưa chạy, chờ web. Lệch nhỏ chấp nhận: dòng log lỗi DB nằm ở tầng HTTP; xuống dòng/tab ở hai đầu tên bị cắt như khoảng trắng |
| 6 Tư vấn | 2026-12-23 | advisor (review): đủ 7 điểm, không mục chặn. Đã thêm dữ liệu Todo vào cảnh báo mất dữ liệu khi rollback; lưu ý 146–148 ghi ở "Để lại cho story sau" |
| E2e sai | 2026-12-23 | **Chờ user:** AC-6 "người khác đăng nhập trong cùng tab" đỏ vì test gọi `unroute` (dòng 512) trước `abort` (514). Đề xuất chuyển dòng 512 xuống sau 514 rồi khoá lại |
| Re-lock e2e | 2026-12-23 | User đồng ý: AC-6 chuyển `page.unroute` xuống sau `abort` (lỗi thứ tự trong test, không đổi điều được kiểm). Đã khoá lại |
| 6 Review vòng 1 | 2026-12-23 | Chưa đạt: 1 chặn (`reread` ghi bảng người cũ vào cache sau đăng xuất), 4 nên sửa, 3 nhỏ, đều ở web. Giao implementer sửa hết |
| 6 Review vòng 2 | 2026-12-23 | Đạt. Sửa thêm hai mục nhỏ (câu trả lời muộn không bỏ tick; mở khoá form khi đổi người) |
| 6b Có gì mới | 2026-12-23 | Có note (2 mục), agent `whats-new-writer` |
| 5 Verify | 2026-12-23 | `pnpm verify` xanh trên bản cuối: 7755 unit, khoá e2e OK, 796 e2e |
| 5b Dùng thử | 2026-12-23 | `user-tester` vai nhân viên chưa dùng Todo: chép 5 việc vào hai sticky, tick một việc, xong trong 21 thao tác, không đi vòng. Kẹt khi muốn sửa việc gõ nhầm (giới hạn đã chốt, 146). Nhỏ: không có tổng cả bảng; đăng nhập vào thẳng trang Kết nối Jira vì cũng được cấp Worklog |
| Test 092 chập chờn | 2026-12-23 | AC-9 "Banner tới giờ" đỏ 2/64 lần trên bản có Todo, 0/62 trên bản trước. **Không do 145:** trên `2ecfe32`, làm trễ `GET …/reminder` 400ms ngay trước khi ngắt luồng đẩy thì đỏ 2/2 đúng lỗi. Test tua đồng hồ 70 giây khi lần tải lại do mất kết nối còn đang bay, nên nó quá hạn 10 giây và lần sau tới sau 30 giây, dài hơn hạn chờ 20 giây. Chưa sửa (spec đã khoá), đề xuất `/bugfix` |
| Đóng story | 2026-12-23 | Ảnh màn thật đã gửi user. 13 token đã thêm vào Design System artifact. Còn việc tay: thử Unikey/EVKey trên Windows |
| CI sau đóng | 2026-12-23 | Bộ e2e trên CI bắt được lỗi thật mà máy phiên không lộ (font hẹp hơn): nhãn "chưa lưu" ép tên sticky xuống dòng, đẩy ô ghi 24px (AC-5, ba test). Sửa: nhãn xếp trên số việc, giữ sẵn chỗ. Đo 3 font × 7 bề ngang × 3 độ dài tên: 0/63 lệch |
| CI | 2026-12-23 | PR #46 xanh đủ ở 4f1eb37 (checks, 3 nhánh e2e, verify) |
