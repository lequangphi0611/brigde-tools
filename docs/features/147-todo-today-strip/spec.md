# 147 — Dải Hôm nay

- Trạng thái: done (GATE 1: orchestrator duyệt theo quyền uỷ spec+review, 2026-12-23)
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`); thêm `shared/vn-date.ts` (nền chung). Worklog chỉ bị di chuyển code ngày giờ, không đổi hành vi
- Cần UI: **có**
- Cỡ: **M, sát trần**. Không tách; phần cắt được nằm ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (dòng 147, "Quyết định kỹ thuật đi kèm", R7), `docs/product/tools/todo/vision.md` (mục 5.4), `docs/features/146-todo-edit-arrange/spec.md` ("Tương thích story sau"), `docs/domain/bounded-contexts/task-board.md`.

## User story
Là người có việc rải ở nhiều sticky, tôi muốn chọn vài việc cho hôm nay và xếp thứ tự, để mở bảng là biết làm gì tiếp mà không phải đọc hết các sticky.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** sáng mở `/todo`. Phía trên các sticky có dải "Hôm nay" kèm thứ và ngày.
2. **Lần đầu:** dải trống có một câu chỉ chỗ bấm (AC-2).
3. **Chọn:** ⋯ của một việc → "Đưa vào Hôm nay". Biết đã xong: việc hiện trong dải kèm tên chủ đề, dòng trong sticky có dấu số thứ tự (AC-1).
4. **Xếp:** ⋯ của mục trong dải → "Lên", "Xuống" (AC-4). Số 1 là việc làm tiếp theo.
5. **Làm:** tick ở dải hoặc ở sticky, hai chỗ đổi cùng lúc (AC-5). Chọn quá ba thì có câu nhắc, không chặn (AC-6).
6. **Đổi ý:** "Bỏ khỏi Hôm nay"; việc vẫn ở sticky (AC-3).
7. **Sáng hôm sau:** dải trống, việc hôm trước chưa xong hiện để chọn lại, mỗi việc một lần bấm (AC-7, AC-8).
8. **Khi lỗi:** dải về như trước lần bấm và có câu báo ở khay (AC-13); trang để qua đêm thì được báo đã sang ngày mới (AC-9).

## Hiện trạng (đọc code và thử 2026-12-23)

| Điều | Bằng chứng | Hệ quả cho 147 |
|---|---|---|
| Migration mới nhất trên nhánh này là 0044; `origin/main` và các nhánh khác tới 0042 | thư mục `apps/app/src/shared/infrastructure/sqlite/migrations`, `git ls-tree` từng nhánh | Số kế tiếp là **0045**; kiểm lại ngay trước merge |
| Id của issue trong app là **chuỗi** (GitHub node id), id của việc là số | `apps/app/src/shared/infrastructure/sqlite/migrations/0003-tracking.sql` | Cột id tham chiếu phải là `TEXT`, nếu không 149 phải đổi dữ liệu |
| Mọi hàm vá bảng ở web trả `{ stickies: … }`, bỏ các trường khác | `board-logic.ts` của feature `board` | Mọi hàm phải trả `{ ...board, … }`; để `today` là trường bắt buộc cho TypeScript chỉ ra chỗ sót |
| GET chỉ trả 20 việc xong gần nhất mỗi sticky | `board-views.ts` (`boardStickyOf`) | Việc đã xong đang ở Hôm nay có thể không nằm trong bảng; phải trả thêm |
| `node:sqlite` ghi số JS vào cột `TEXT` ra `'12.0'` | đã thử | `ref_id` luôn ghi và tìm bằng `String(id)` |
| Bảng được đọc lại khi có tín hiệu đẩy, mỗi 60 giây (30 giây khi mất luồng đẩy), và khi tab hiện lại | `apps/app/web/src/shared/api/use-polled-query.ts` | Sang ngày mới thấy được mà không cần hẹn giờ riêng |
| `vn-date.ts` của Worklog lẫn phần riêng của Jira (`jqlWindowOf`, khoảng 31 ngày) | `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/vn-date.ts` | Không chuyển nguyên file: `shared/` không được import `tools/` |
| Hơn 50 file của Worklog import file đó | `grep` | Giữ file cũ, cho nó xuất lại từ `shared/`: không phải sửa các file kia |

## Acceptance criteria

Chữ trong ngoặc kép là đề xuất, designer chốt rồi AC cập nhật theo. "Ngày" luôn là ngày giờ VN theo đồng hồ của server. Dữ liệu gieo qua API thật của app fake; giờ bằng `harness.setClock`.

```gherkin
Scenario: AC-1 Đưa việc vào Hôm nay
  Given sticky "Việc chung" có A, B; sticky "Dự án" có C; dải đang trống
  When mở ⋯ của B rồi bấm "Đưa vào Hôm nay" (chuột, hoặc chỉ bằng bàn phím), sau đó làm vậy với C
  Then dải có B rồi C, đánh số 1 và 2, mỗi mục có tên chủ đề ("Việc chung", "Dự án") bằng chữ cùng màu của sticky
  And B, C vẫn ở nguyên chỗ trong sticky, kèm dấu "1", "2" mà trình đọc màn hình đọc là "Hôm nay, thứ 1"
  And hàng nút đóng, focus ở nút ⋯ của việc vừa chọn; trình đọc màn hình được báo "Đã đưa “C” vào Hôm nay, vị trí 2 trên 2"
  And mở lại ⋯ của B thì nút là "Bỏ khỏi Hôm nay"
  And tải lại trang vẫn đúng
  And dòng "Đang lưu", "Chưa lưu" không có ⋯ nên chưa đưa vào được; việc đã xong không có "Đưa vào Hôm nay"

Scenario: AC-2 Dải khi chưa chọn gì
  Given bảng có ít nhất một sticky, chưa từng chọn việc nào
  Then dải hiện "Hôm nay", thứ và ngày (ví dụ "Thứ Ba 01/12"), và câu "Chưa chọn việc nào. Bấm ⋯ ở một việc rồi chọn “Đưa vào Hôm nay”."
  And ghi, tick, xoá việc không nằm trong dải thì dải không đổi chiều cao
  Given bảng chưa có sticky nào
  Then không có dải; lời dẫn và form tạo như cũ

Scenario: AC-3 Bỏ khỏi Hôm nay
  Given dải có A, B, C
  When bỏ B bằng ⋯ của mục trong dải
  Then dải còn A, C đánh số 1, 2; focus ở ⋯ của C; B vẫn ở sticky, chưa xong, không còn dấu
  When bỏ C bằng ⋯ của việc trong sticky
  Then dải còn A
  When đưa B vào lại
  Then B đứng cuối dải
  When bỏ hết
  Then dải về câu ở AC-2, focus ở tiêu đề dải
  And bỏ được cả mục đã xong

Scenario: AC-4 Xếp thứ tự trong dải
  Given dải có A, B, C
  When mở ⋯ của C trong dải rồi bấm "Lên" hai lần (lần sau khi lần trước đã lưu)
  Then dải là C, A, B, đánh số lại 1, 2, 3 ở cả dải và sticky; hàng nút còn mở, focus vẫn ở "Lên", nay aria-disabled
  And trình đọc màn hình được báo "C: vị trí 1 trên 3"; thứ tự trong các sticky không đổi; tải lại vẫn đúng
  And cả trang mỗi lúc chỉ một hàng nút ⋯ mở; Escape đóng và trả focus về ⋯

Scenario: AC-5 Tick ở dải và ở sticky là một
  Given dải có A, B, C
  When tick A ở dải, server chưa trả lời
  Then A đã xong ở cả dải và sticky ngay; trong dải A xuống dưới các mục chưa xong và không còn số; B là 1, C là 2; focus ở ô tick của A
  When bỏ tick A ở sticky
  Then A chưa xong ở cả hai chỗ và về lại số 1
  When tick B lỗi
  Then B về chưa xong ở cả hai chỗ, cả dải (ngay dưới mục B) và sticky ghi "Chưa cập nhật được “B”. Hãy tick lại."; chỉ câu ở sticky có role="alert"
  And tick rồi bỏ tick thật nhanh ở hai chỗ khác nhau thì lần bấm cuối thắng

Scenario: AC-6 Nhắc khi quá ba việc
  Given dải có 3 việc chưa xong
  When đưa việc thứ tư vào
  Then việc đó vào dải bình thường, không hộp thoại, và dải có câu "Đang có 4 việc chưa xong. Nên giữ khoảng 3."
  When tick xong một việc, hoặc bỏ một việc ra
  Then câu nhắc mất
  And mục đã xong không tính: 3 đã xong và 3 chưa xong thì không nhắc

Scenario: AC-7 Sang ngày mới
  Given 10:00 ngày 01/12 giờ VN dải có A, B; A đã xong
  When mở trang lúc 23:59 ngày 01/12
  Then dải vẫn có A, B
  When mở trang lúc 00:00 ngày 02/12
  Then dải trống, không việc nào trong sticky còn dấu; A vẫn đã xong, B vẫn chưa xong ở sticky
  And cạnh dải (bên phải từ 900px, bên dưới khi hẹp hơn) có "Hôm qua còn 1 việc chưa xong" với B và nút "Chọn lại"; không có A

Scenario: AC-8 Chọn lại việc hôm trước
  Given thứ Sáu 04/12 đã chọn A, B, C, D và chỉ xong A; thứ Bảy, Chủ nhật không chọn gì
  When mở trang thứ Hai 07/12
  Then có "Thứ Sáu 04/12 còn 3 việc chưa xong" với B, C, D theo thứ tự hôm đó, mỗi việc một nút "Chọn lại"
  When bấm "Chọn lại" ở C
  Then C vào dải với số 1 và rời danh sách; focus ở "Chọn lại" của việc kế (không còn thì ở ⋯ của mục vừa vào dải)
  When dải có đủ 3 mục, kể cả mục đã xong
  Then danh sách hôm trước gập còn dòng "… còn n việc chưa xong" và nút "Xem"; bấm thì mở lại (nút thành "Thu gọn"), đã mở thì chọn lại tiếp được mà không bị gập; bỏ bớt còn 2 mục thì hiện đủ, không có nút (đổi 2026-12-23 sau dùng thử)
  And chỉ chọn lại C trong thứ Hai thì thứ Ba danh sách chỉ xét ngày thứ Hai: B, D không còn được nhắc, vẫn ở sticky
  And ngày gần nhất có chọn mà mọi việc đã xong thì không hiện danh sách, không lùi tiếp về ngày cũ hơn
  And ngày mà mọi mục đều đã bị bỏ ra thì không tính là ngày có chọn

Scenario: AC-9 Trang mở qua nửa đêm
  Given trang mở từ 23:50 với dải có A, B; đồng hồ sang 00:01
  When không làm gì
  Then trong khoảng 60 giây (hoặc ngay khi tab hiện lại) dải tự sang ngày mới như AC-7, chữ đang gõ ở ô ghi nhanh còn nguyên
  When bấm đưa vào, bỏ ra, đổi thứ tự hoặc "Chọn lại" trước lúc đó
  Then không ghi gì vào ngày cũ hay ngày mới, khay ghi "Đã sang ngày mới. Hãy chọn lại.", dải sang ngày mới
  And bảng của ngày mới tới trong lúc lệnh của ngày cũ còn đang gửi thì dải ngày mới không bị lệnh đó làm thay đổi
  And lệnh của ngày cũ bị mất câu trả lời, đọc lại thấy đã sang ngày khác, thì cũng báo câu trên
  And thứ, ngày và chữ "Hôm qua" đúng theo ngày của server dù trình duyệt đặt múi giờ khác
  And tick việc ở dải cũ thì vẫn được lưu như tick ở sticky

Scenario: AC-10 Xoá việc hoặc sticky có mục trong Hôm nay
  Given dải có A, B, C; B thuộc sticky S
  When xoá B, hoặc xoá S
  Then mục B biến mất khỏi dải cùng lúc với sticky, số đánh lại, không hỏi thêm
  When "Hoàn tác"
  Then B về đúng chỗ giữa A và C trong dải
  When xoá B, đổi A xuống dưới C, rồi hoàn tác B
  Then không mục nào mất hay trùng chỗ
  And việc hôm trước đã bị xoá thì không nằm trong danh sách chọn lại

Scenario: AC-11 Dải luôn khớp với bảng
  Given dải có A thuộc sticky S
  When sửa tên A, chuyển A sang sticky T, đổi tên và màu T
  Then dải hiện tên mới của A và tên, màu mới của T; A vẫn giữ số thứ tự
  Given A đã xong, sau đó 20 việc khác của T cũng xong
  Then dải vẫn hiện A với đúng tên và đã xong, bỏ tick được
  And trong T vẫn chỉ xem được 20 việc xong gần nhất (không có A), "Đã xong (21)" và "Còn 1 việc xong cũ hơn, không hiện trên bảng."

Scenario: AC-12 Hai tab và gửi lại
  Given cùng người mở "/todo" ở hai tab
  When tab 1 đưa A vào, đổi thứ tự, bỏ ra
  Then tab 2 hiện theo từng bước mà không tải lại trang
  When hai tab cùng đưa A vào
  Then dải có đúng một mục A
  When tab 1 xếp C trước B trong lúc tab 2 vừa bỏ B ra
  Then khay tab 1 ghi "Bảng vừa đổi ở nơi khác. Hãy thử lại.", dải tải lại, không mục nào mất
  And tab 1 đổi chỗ chính mục B vừa bị bỏ ra thì cũng ghi câu đó, B không trở lại dải
  When server đã đưa A vào nhưng câu trả lời bị mất, và đọc lại được bảng
  Then A có trong dải, không câu lỗi

Scenario: AC-13 Lệnh lỗi hoặc server chậm
  Given server trả lời chậm
  When bấm "Chọn lại" ở B
  Then dải đổi ngay; mọi nút đưa vào, bỏ ra, sắp xếp trên trang báo bận (aria-disabled, giữ focus) và bỏ qua lần bấm thêm
  When lệnh lỗi (500, mất mạng, quá 15 giây)
  Then dải về như trước lần bấm, kể cả khi không tải lại được bảng, khay ghi "Chưa cập nhật được Hôm nay. Hãy thử lại."
  And đưa vào một việc vừa bị xoá ở tab khác thì khay ghi "Việc này không còn trên bảng."

Scenario: AC-14 Trần 20 mục
  Given dải đang hiện 20 mục, kể cả mục đã xong
  When đưa thêm một việc
  Then không vào, khay ghi "Hôm nay đã có 20 việc. Bỏ bớt rồi thêm."
  And đưa lại một việc đang có trong dải vẫn thành công, không đổi gì; hoàn tác một việc đã xoá không bị chặn bởi trần này

Scenario: AC-15 Màn hẹp, tên dài, link
  Given dải có việc tên 200 ký tự liền, việc tên tiếng Nhật, việc có URL, và mục đang mở ⋯; chủ đề tên 40 ký tự
  When khung nhìn rộng 1280, 720 và 375
  Then trang và dải không cuộn ngang, tên và nút không tràn khỏi dải
  And URL http(s) trong dải là link mở tab mới, bấm link không tick; chữ còn lại hiện nguyên văn

Scenario: AC-16 Luật API và riêng tư
  Then route ghi mới là "self", tool "todo"; thiếu JSON → 415; thân lạ, thừa trường, ngày sai dạng, kind khác "task" → 400
  And thứ tự kiểm: dạng thân và đặt trước chính nó (400), rồi ngày khác ngày của server (409 "day_changed", không ghi gì), rồi các luật dưới
  And đưa vào việc của người khác, không tồn tại, đã xoá hoặc thuộc sticky đã xoá → cùng một thân 404; bỏ ra và đặt chỗ không kiểm việc còn hay không
  And đưa vào việc vừa được tick xong ở tab khác → 200
  And đưa vào lần nữa không đổi vị trí; bỏ ra mục không có trong ngày → 200, không làm gì
  And đặt mục không có trong ngày → 404 "today_item_not_found"; mốc không có trong ngày → 409 "place_changed"
  And GET bảng chỉ có mục của chính người gọi; không dòng log nào chứa tên việc

Scenario: AC-17 Dữ liệu và ngày VN
  Given DB ở 0044 có dữ liệu
  When chạy migration mới
  Then bảng cũ không đổi, bảng mục Hôm nay rỗng, cột id tham chiếu nhận được chuỗi id của issue
  And đưa việc 12 vào thì đọc thẳng cột ref_id ra đúng "12"
  And bỏ ra, xoá việc, sang ngày mới đều không xoá hàng nào (story 152 đếm được)
  And mọi test hiện có của Worklog xanh mà không sửa kỳ vọng; ranh giới ngày là 17:00Z với mọi TZ của tiến trình
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-15 | e2e | `e2e/specs/147-todo-today-strip.spec.ts` |
| AC-5, AC-6, AC-8 (việc xong xuống cuối, số thứ tự, câu nhắc, lọc và ẩn danh sách hôm trước), AC-9 (lệnh khác ngày không áp), AC-11 (vá cache giữ `today`) | thêm unit web | `today-logic.test.ts`, `board-writes.test.ts`, `board-logic.test.ts` (vá cache) của feature `board` |
| AC-8 (chọn ngày hôm trước), AC-10 (chỗ sau hoàn tác), AC-11 (việc xong ngoài 20), AC-14 | thêm unit server, SQLite `:memory:` | test use case và repository của context `task-board` |
| AC-9 (hẹn 60 giây) | e2e bằng `page.clock`, không chờ thật | như trên |
| AC-16 | unit; riêng tư hai tài khoản thêm một e2e | `todo-api.test.ts`, test use case |
| AC-17 | unit | `migrations.test.ts`, `vn-date.test.ts` |

## E2e đã khoá: rà và thử

**Kết luận: không phải re-lock dòng nào**, nếu giữ các ràng buộc dưới. Đã thử trên một bản sao của repo (không đụng cây làm việc): chèn một khối giả trên lưới sticky (cách lưới 16px) và một nút "Đưa vào Hôm nay" chiếm một hàng riêng trong hàng nút ⋯, rồi chạy Playwright:

| Khối cao | Bộ chạy | Kết quả |
|---|---|---|
| 250px | 145, 146a, 146b, 155, 088 | 150/150 xanh |
| 120px | 145, 146b, 155 | 93/93 xanh |
| 330px | 145, 146b, 155 | 1 đỏ: 145 AC-13, dòng 904 (tên sticky hàng hai ra ngoài khung nhìn 1280×800) |
| 450px | 145, 146b, 155 | 7 đỏ: thêm 146b dòng 372, 389, 1174, 1191, 1260 và 155 AC-3 (trang cuộn, dòng cần thấy ra ngoài khung nhìn) |

Phép thử chỉ đo chiều cao và chỗ của nút, chưa có code thật; `pnpm verify` cuối story mới là bằng chứng.

| Test (dòng) | Ràng buộc |
|---|---|
| 145 AC-13 (904), 146b AC-13, AC-27, AC-28, 155 | Dải **trống** cao tối đa 120px ở 1280×800 (đích thiết kế; đã thử an toàn tới 250px). Không ghim dải (`position: sticky`) |
| 145 AC-5 (336–338), 146a AC-5 (506, 521) | Dải có mặt từ khi có sticky, không đợi tới khi có việc: hiện ra muộn sẽ đẩy ô ghi nhanh |
| 145 AC-1 (180–200), 146a AC-6 | Bảng trống: không có dải |
| 145, 146a, 146b: `todo-task`, `todo-task-toggle`, `todo-task-actions`, `todo-task-action-row`, `todo-task-link`, `todo-tick-error`, `todo-task-up`, `todo-task-down` được tìm trên cả trang và đếm số | Phần tử trong dải dùng testid riêng, bắt đầu `todo-today-`; dải nằm ngoài mọi `todo-sticky` |
| 145 (88), 146a, 146b: `getByText(tên, { exact: true })` | Dấu số thứ tự là phần tử riêng, không nằm trong phần tử chứa tên |
| 146a (`stickyMore`), 146b | Nhãn ⋯ của mục không trùng "Thao tác cho sticky …" |
| 146a `tabTo`, 146b `tabTo` (tối đa 10 lần Tab) | Từ ⋯ tới "Xoá" không quá 10 điểm dừng; dấu số thứ tự không nhận focus. Thêm một nút là an toàn |
| 146b AC-12 (từ ô tick, Tab một lần tới link) | Không chèn điểm dừng giữa ô tick và tên |
| 146b AC-17 (`announced`, đếm đúng 1) | Dùng lại vùng `aria-live` đang có, không bọc dải trong `aria-live` |
| 146b AC-20 (`blindUntilWrite`) | Trang không tự gửi `PUT` nào khi mở hay khi sang ngày |
| 146b AC-23 (dưới 25 lần đọc) | Không thêm lần đọc bảng cho mỗi việc |
| 145 AC-15 (1022) | GET không mang giá trị đổi theo từng lần gọi (chỉ `day`, không có giờ hiện tại) |
| 146b AC-26 | Dải không nằm trên khay (`z-index` nhỏ hơn 5) |
| 088 (139, 273) | Chỉ liệt kê tool, không ảnh hưởng |

**Unit (không khoá) phải sửa kỳ vọng:** `apps/app/src/server/api-route.test.ts` (bảng route), `apps/app/src/server/todo-api.test.ts` (45–67), `apps/app/src/tools/todo/http/todo-api.test.ts` (GET bảng thêm `today`), `apps/app/src/cli/user/run-user.test.ts` (190, `user_version` 45).

## Thiết kế kỹ thuật (đề xuất)

### Dữ liệu, migration 0045
Bảng `todo_today_item`: `user_id`, `day` (`YYYY-MM-DD` giờ VN), `kind`, `ref_id TEXT`, `position`, `chosen_at`, `removed_at`; khoá chính `(user_id, day, kind, ref_id)`; `STRICT, WITHOUT ROWID`. Đã thử trên SQLite trong bộ nhớ: đưa vào lặp lại, bỏ ra, đưa lại, id số và id chuỗi, tìm ngày gần nhất.

- **Khoá tự nhiên** thay cho `clientKey`: một việc có tối đa một mục mỗi ngày, gửi lại hay hai tab cùng đưa vào đều ra một hàng.
- **`ref_id` là `TEXT`** vì id issue là chuỗi. Luôn ghi và tìm bằng `String(id)`: đưa thẳng số JS vào thì SQLite lưu `'12.0'`. Không khoá ngoại, không `CHECK` trên `kind` (luật ở domain, như 0043), nên 149 không phải đổi dạng tham chiếu hay dựng lại bảng.
- **Bỏ ra là đặt `removed_at`**, không xoá hàng: người dùng dọn mục đã xong cuối ngày thì 152 vẫn đếm được ngày đó. Đưa lại thì `removed_at` về `NULL`, đứng cuối, giữ `chosen_at` đầu. *Đã cân nhắc:* xoá hàng → gọn hơn, nhưng dọn dải là mất số đo M2.
- **Vị trí** theo cách của 146: thêm mới lấy lớn nhất trong ngày cộng 1; đặt trước M thì dời **mọi** hàng của ngày, kể cả đã bỏ ra và đang trỏ tới việc đã xoá, nên hoàn tác về đúng chỗ.
- Rollback qua bản có 0045 mất phần ghi sau deploy như mọi migration (`docs/operations/README.md`).

### API

| Route | Thân → kết quả |
|---|---|
| `GET /api/todo/board` | thêm `today: { day, items: [{ kind, id }], previous: { day, items: [{ kind, id }] } \| null }` |
| `PUT /api/todo/today/item` | `{ day, item: { kind, id }, chosen }` → `{ ok: true }`; `400`, `404 task_not_found`, `409 day_changed` / `today_limit` |
| `PUT /api/todo/today/place` | `{ day, item, before: { kind, id } \| null }` → `{ ok: true }`; `400`, `404 today_item_not_found`, `409 day_changed` / `place_changed` |

- **Chỉ trả tham chiếu**, theo thứ tự đã lưu. Server chỉ bỏ mục mà việc không còn trên bảng. `previous.items` gồm mọi mục chưa bỏ ra của ngày đó, kể cả việc đã xong hoặc đã có trong hôm nay.
- Web tìm việc trong `stickies` theo id rồi suy ra phần còn lại; không tìm thấy thì không vẽ.
- *Đã cân nhắc:* chép tên, trạng thái, sticky vào từng mục → web vẽ được ngay, nhưng cache có nhiều bản sao phải vá khớp nhau, và ở 149 server không biết issue đã xong hay chưa.
- **`boardStickyOf` trả 20 việc xong gần nhất cộng việc đã xong đang được `today.items` tham chiếu**; `doneCount` không đổi. Đã chạy `board-logic.ts` hiện có với bảng như vậy: `doneSection` tự cắt 20 (gập 3), số "Còn {n} việc xong cũ hơn" và "Đã xong (n)" đúng, ô sửa đang mở không ảnh hưởng, nên **web không phải sửa phần này**. Bỏ tick việc cộng thêm từ dải còn làm số đếm đúng ngay, không phải đợi đọc lại. Một lệch tạm: bỏ tick một trong 20 việc thì dòng thứ 20 là việc cộng thêm, chưa chắc là việc gần nhất kế tiếp, tới lượt đọc sau; chấp nhận. `AddSticky`, `EditSticky` cũng gọi hàm này: không truyền tham chiếu. Chỉ câu trả lời `AddSticky` gửi lại mới thay cả sticky ở web, và ngay sau đó bảng được đọc lại.
- `id` của `task` là số như mọi route Todo; `issue` ở 149 là chuỗi, phân biệt bằng `kind`.
- **`today` nằm trong GET bảng**, không phải endpoint riêng: một ảnh chụp nhất quán, dùng lại đường đọc lại, vá cache, đẩy. *Đã cân nhắc:* endpoint riêng → tách lỗi, nhưng thêm một lượt đọc và có lúc dải lệch bảng. Ở 149, nội dung issue do endpoint issue trả.

### Ngày và nửa đêm
- "Hôm nay" là `vnDateOf(Clock.now())` ở server. Web không tính ngày từ đồng hồ trình duyệt; thứ, ngày và "Hôm qua" tính từ chuỗi `day` bằng getter UTC, không theo múi giờ trình duyệt.
- Không hẹn giờ nửa đêm ở server hay web: lượt đọc 60 giây có sẵn đủ. *Đã cân nhắc:* hẹn giờ tới 00:00 ở web → đúng ngay giây đầu, nhưng thêm code và sai khi đồng hồ hai máy lệch.
- Lệnh mang `day` đang hiện; khác ngày của server thì từ chối. *Đã cân nhắc:* tự ghi vào ngày mới → "đưa vào" thì tiện, nhưng "bỏ ra", "đổi chỗ" và lần gửi lại trễ sẽ tác động lên danh sách người dùng chưa thấy.
- "Hôm trước" là ngày lớn nhất trước hôm nay có mục chưa bỏ ra, xét **không** phụ thuộc việc còn hay đã xoá, để xoá một việc giữa ngày không làm danh sách nhảy sang ngày cũ hơn.

### Ngày VN xuống `shared/`
- `shared/vn-date.ts`: `VnDate`, `parseVnDate`, `vnDateOf`, `vnTimeOf`, `addVnDays`, `vnDaysBetween`, `vnDayBounds`, `VN_DATE_MIN`, `VN_UTC_OFFSET_MINUTES`.
- Ở lại Worklog: `VnDateRange`, `MAX_VN_RANGE_DAYS`, `vnDateRangeOf`, `vnDatesOf`, `jqlWindowOf`. File cũ xuất lại phần đã chuyển, nên các file import nó không phải sửa.
- Đã thử trên bản sao: typecheck phần server, `architecture.test.ts` và toàn bộ unit của Worklog (2097 test) xanh.
- *Đã cân nhắc:* đổi import ở mọi file và bỏ xuất lại → một nơi duy nhất, nhưng diff hơn 50 file chỉ để đổi đường dẫn.

### Domain và application
- Domain thuần: tham chiếu, trần 20. Thứ tự hiện, câu nhắc ba việc, lọc danh sách hôm trước là việc của web, vì phụ thuộc các lần tick chưa trả lời.
- Use case: `ChooseForToday` (đưa vào, bỏ ra), `PlaceTodayItem`; `GetBoard` thêm `today`, cần `Clock`. Mọi lệnh bọc trong `UnitOfWork.run`, lấy giờ một lần.
- Đưa vào: kiểm việc còn trên bảng → đã có mục thì xong → trần 20 (đếm mục có việc còn trên bảng) → ghi.
- Port mới `TodayRepository` (mục của một ngày, ngày gần nhất, đưa vào, bỏ ra, đặt chỗ), **không join `todo_task`**: use case lọc bằng `TaskBoardRepository`. Không viết bản trong bộ nhớ (ADR-0008 mục 4); unit dùng SQLite `:memory:`. Bản trong bộ nhớ sẵn có của `TaskBoardRepository` để nguyên; test `GetBoard` cũ nhận thêm `SqliteTodayRepository` rỗng. *Đã cân nhắc:* thêm vào `TaskBoardRepository` → ít file hơn, nhưng port đó đã 19 phương thức và 149 sẽ thêm mục không phải việc.

### Web
- **Hàng lệnh:** đưa vào, bỏ ra, đổi chỗ đi chung `arrangeStore` ở `board-stores.ts` (mỗi lúc một lệnh, áp lên lúc vẽ, chưa ghi cache; xong thì vá cache bằng chính hàm đó rồi đọc lại). Nhờ vậy có sẵn: đăng xuất thì bỏ, mất câu trả lời thì đọc lại, lỗi thì tự về như cũ. *Đã cân nhắc:* store riêng cho Hôm nay → bấm song song với sắp xếp được, nhưng hai lệnh chồng nhau trên cùng một bảng và phải làm lại các nhánh trên.
- **Lệnh mang `day`:** cache đã sang ngày khác thì hàm áp lệnh trả nguyên bảng. Mất câu trả lời mà đọc lại thấy ngày khác thì báo như `day_changed`. `today_item_not_found` và `place_changed` cùng dùng câu "Bảng vừa đổi ở nơi khác. Hãy thử lại."
- **Hàng chờ ghi nhanh** không đổi: việc chưa lưu chưa có id nên chưa đưa vào được; ghi nhanh vẫn chạy trong lúc một lệnh Hôm nay đang gửi.
- **Tick** dùng chung `tickQueue`: dải, số thứ tự, câu nhắc và danh sách hôm trước đều tính từ `stickies` cộng cùng `intents`, không có trạng thái riêng.
- **Hàm vá:** mọi hàm trả `{ ...board, … }`. Không hàm nào phải vá nội dung `today`: sửa tên, chuyển, tick, xoá đều hiện ra từ `stickies`.
- **Cỡ và cách xếp của dải** do design quyết, xem mục UI.

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Hôm nay, Mục Hôm nay, Bỏ khỏi Hôm nay, Việc hôm trước.
- **Aggregate, invariant, port** (đã ghi nháp ở `docs/domain/bounded-contexts/task-board.md`): `TodayItem`, `TodayItemRef`, port `TodayRepository`, bảng `todo_today_item`.
- **Event:** không có. Đồng bộ tab dùng chủ đề `todo.board` có sẵn.
- **ADR:** không cần. Chỗ khó đảo ngược là dạng tham chiếu, đã chốt ở lộ trình; đọc dữ liệu giữa hai tool là ADR-0061, viết trước 148.

## Tương thích story sau
- **148, 149 (ngoài phạm vi):** bảng và API đã chừa `kind: "issue"` với id chuỗi. 149 mở `kind` ở API, thêm cách biết issue đã xong, và quyết dải hiện thế nào khi bảng chưa có sticky nào (147 ẩn dải ở trạng thái đó).
- **150:** cờ và hạn thêm nhóm vào hàng nút ⋯; "Đưa vào Hôm nay" đứng riêng một hàng trên cùng.
- **151:** danh sách hôm trước là chỗ nối nhóm gợi ý; "Chọn lại" và "đưa gợi ý vào" dùng chung một lệnh.
- **152:** ngày có chọn = ngày có hàng trong `todo_today_item`; có việc xong = `done_at` của việc rơi vào chính ngày VN đó. Đếm cả mục đã bỏ ra hay chỉ mục còn lại do 152 quyết, dữ liệu đủ cho cả hai.

## UI (nếu có)
Canvas đã duyệt (2026-12-23, riêng tư): https://claude.ai/artifact/KKyiz6hW7E8FbAa9dt1S2k. Khung: `Main`, `MainToi`, `SangMo`, `SangMoToi`, `HaiMuc`, `MoSticky`, `MoStickyBo`, `Trong`, `MotMuc`, `BonMuc`, `CoXong`, `MoDai`, `MoDaiToi`, `LoiTick`, `TenDai`, `Hep720`, `Hep375`, `Hep375Mo`, `Hep375Truoc`, `Hep375Dai`. Không token mới. User muốn tối giản, không chen chúc: không kéo thả, không nút "Lên đầu".

**Bố cục**
- Dải không khung, không nền, cách lưới sticky 24px, không ghim. Lưới hai cột: dải tối đa 560px, việc hôm trước tối đa 400px bên phải; danh sách hôm trước gập hay hết việc thì cột trái không đổi bề rộng. Dưới 900px: một cột, việc hôm trước nằm dưới dải.
- Mỗi mục một dòng: ô tick 16px (vùng bấm 24px trở lên), số trần, tên, nhãn chủ đề (nền `--sticky-N-strong`, chữ `--ink`, tối đa 200px), ⋯ 28px. Dưới 600px nhãn chủ đề xuống dưới tên.
- Câu nhắc cùng hàng với tiêu đề và ngày, xuống dòng khi hẹp.
- ⋯ trong dải: hàng nút ngay dưới dòng, nền mục đang mở `--surface-1`. Mục đã xong chỉ có "Bỏ khỏi Hôm nay" vì không có thứ tự; "vị trí i trên n" chỉ đếm việc chưa xong.
- ⋯ trong sticky: "Đưa vào Hôm nay" / "Bỏ khỏi Hôm nay" chiếm một hàng riêng trên cùng.
- Dấu số trong sticky: vòng 20px ngay trước ⋯, viền `--sticky-control`, nền `--bg`, `title` "Hôm nay, thứ {i}", không nhận focus.
- Mục đã xong: tên gạch ngang, `--ink-muted`, không số. Lỗi tick: dưới dòng bị lỗi, `--status-failed` trên `--status-failed-bg`. "Chọn lại" là nút ghost.
- Đang gửi: `aria-disabled` ngay, chỉ làm mờ sau 400ms như 146. Dòng "Đã sang ngày mới…" và các lỗi lệnh ở khay có sẵn.
- `h2` "Hôm nay" có `tabindex="-1"` để nhận focus khi bỏ hết (AC-3).
- Focus chỗ AC chưa nói (e2e không khoá): bỏ mục cuối dải thì về ⋯ của mục ngay trên; bỏ bằng ⋯ trong sticky thì ở lại ⋯ của việc đó; "Chọn lại" ở dòng cuối thì về "Chọn lại" của dòng ngay trên.
- Trình đọc màn hình phải đọc được số thứ tự bằng chữ ẩn hoặc `aria-label`, không chỉ `title`.

**Chiều cao đo ở 1280×800** (chưa tính 24px): trống 52, một mục 60, ba mục 124, bốn mục 156, trống + ba việc hôm trước 124, ba mục có ⋯ mở 172. Danh sách hôm trước không có trần; từ 7 việc thì vượt 250px, chấp nhận và theo dõi khi dùng thật.

**Copy**

| Chỗ | Chữ |
|---|---|
| Tiêu đề, ngày | "Hôm nay" · "Thứ Hai 07/12" |
| Trống | "Chưa chọn việc nào. Bấm ⋯ ở một việc rồi chọn “Đưa vào Hôm nay”." |
| Câu nhắc | "Đang có {n} việc chưa xong. Nên giữ khoảng 3." |
| ⋯ trong dải | "Lên" · "Xuống" · "Bỏ khỏi Hôm nay"; `aria-label` của ⋯ "Thao tác trong Hôm nay cho {tên}" |
| ⋯ trong sticky | "Đưa vào Hôm nay" / "Bỏ khỏi Hôm nay" |
| Việc hôm trước | "Hôm qua còn {n} việc chưa xong" / "Thứ Sáu 04/12 còn {n} việc chưa xong"; nút "Chọn lại", `aria-label` "Chọn lại “{tên}”" |
| Lỗi tick | "Chưa cập nhật được “{tên}”. Hãy tick lại." |
| Khay | "Đã sang ngày mới. Hãy chọn lại." · "Chưa cập nhật được Hôm nay. Hãy thử lại." · "Hôm nay đã có 20 việc. Bỏ bớt rồi thêm." · "Việc này không còn trên bảng." · "Bảng vừa đổi ở nơi khác. Hãy thử lại." |
| Trình đọc màn hình | số trong dải "Thứ {i}"; dấu trong sticky "Hôm nay, thứ {i}"; "Đã đưa “{tên}” vào Hôm nay, vị trí {i} trên {n}"; "{tên}: vị trí {i} trên {n}" |

**`data-testid`:** `todo-today` (`section`, `aria-labelledby`), `todo-today-date`, `todo-today-empty`, `todo-today-reminder`, `todo-today-item` (`data-state="open|done"`, `data-menu="open"`), `todo-today-toggle`, `todo-today-rank`, `todo-today-topic` (`data-color`), `todo-today-link`, `todo-today-actions`, `todo-today-action-row` (`role="group"`), `todo-today-up`, `todo-today-down`, `todo-today-remove`, `todo-today-tick-error`, `todo-today-previous`, `todo-today-previous-item`, `todo-today-rechoose`; trong dòng việc: `todo-task-today` (nút), `todo-task-today-rank` (dấu).

## Ngoài phạm vi
- Issue trong Hôm nay (149), gợi ý (151), số đo (152).
- Kéo thả, nút "Lên đầu", nút "Chọn lại tất cả".
- Xem lại Hôm nay của các ngày cũ; chọn trước cho ngày mai; đặt giờ, nhắc giờ.
- Sửa tên, xoá, chuyển sticky ngay trong dải; bấm mục để nhảy tới dòng trong sticky.
- Ghi việc mới thẳng vào Hôm nay.

## Câu hỏi mở
**User duyệt cả 8 ở GATE design, 2026-12-23.**

- [x] **1. Việc đã xong có tính vào giới hạn ba không?** Không, chỉ đếm việc chưa xong. *Hệ quả:* xong ba việc rồi chọn tiếp thì không bị nhắc. *Phương án khác:* tính cả → đúng nghĩa "ba việc một ngày" hơn, nhưng nhắc cả người đang làm tốt.
- [x] **2. "Hôm trước" là ngày nào?** Ngày gần nhất có chọn việc, ghi rõ thứ và ngày; không lùi tiếp nếu ngày đó đã xong hết. *Hệ quả:* thứ Hai thấy việc của thứ Sáu; nhưng thứ Hai chỉ chọn lại C thì từ thứ Ba B, D không còn được nhắc (vẫn ở sticky), và lỡ chọn một việc vào thứ Bảy cũng thay mất danh sách thứ Sáu. *Phương án khác:* đúng hôm qua → đơn giản hơn, nhưng thứ Hai luôn trống.
- [x] **3. Chọn lại từng việc hay tất cả một lần?** Từng việc, mỗi việc một lần bấm. *Hệ quả:* phải nghĩ lại từng việc, danh sách không tự dồn (vision 5.4). *Phương án khác:* thêm "Chọn lại tất cả" → nhanh hơn, thêm nút và dễ kéo cả đống cũ sang.
- [x] **4. Danh sách hôm trước ẩn khi nào?** (Đổi 2026-12-23: gập còn một dòng, không ẩn hẳn.) Khi dải đủ 3 mục, kể cả đã xong. *Hệ quả:* không cần nút đóng; xong đủ 3 việc thì danh sách vẫn ẩn; ai chỉ chọn một việc thì còn thấy nó cả ngày. *Phương án khác:* thêm nút "Ẩn" → chủ động hơn, phải nhớ trạng thái đó.
- [x] **5. Mục đã xong nằm đâu trong dải?** Xuống cuối, hết số, tới hết ngày. *Hệ quả:* số 1 luôn là việc làm tiếp. *Phương án khác:* đứng yên, gạch ngang → không nhảy chỗ, nhưng việc cần làm có thể nằm dưới các việc đã xong.
- [x] **6. Bấm vào dải của ngày cũ lúc vừa qua nửa đêm?** Không ghi, báo đã sang ngày mới. *Hệ quả:* hiếm gặp, phải bấm lại. *Phương án khác:* tự hiểu là ngày mới.
- [x] **7. Trần số mục?** 20 mục đang hiện mỗi ngày. *Hệ quả:* gần như không ai chạm tới. *Phương án khác:* 10 → gọn hơn, có thể chặn người làm nhiều việc nhỏ.
- [x] **8. Bỏ hẳn đề xuất nút "Lên đầu" trong sticky (từ dùng thử 146b)?** Bỏ. *Hệ quả:* muốn đưa một việc lên đầu **sticky** vẫn phải bấm "Lên" từng bậc.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Đưa một việc vào mất hai lần bấm (⋯ rồi nút); sáng chọn ba việc là sáu lần | Chấp nhận để dòng việc không thêm nút. Việc hôm trước chỉ một lần bấm. Theo dõi khi dùng thật |
| R2 | Dải đẩy các sticky xuống; ngày có việc hôm trước thì dải cao nhất, đúng lúc cần nhìn bảng | Trần 120px khi trống, ẩn danh sách khi đủ 3 mục, ba mục nằm ngang ở màn rộng. Designer đo với 3 mục và 3 việc hôm trước |
| R3 | Dải cao lên khi thêm mục, dòng đang bấm trong sticky dời theo | Hàng nút đóng sau khi chọn; focus ở lại dòng vừa bấm |
| R4 | Sót một hàm vá trả thiếu `today` thì dải biến mất tới lần đọc sau | `today` là trường bắt buộc; unit kiểm mọi hàm vá giữ nguyên `today`. Tên và trạng thái không có bản sao nên không lệch được |
| R5 | "Chọn hôm nay, xong lúc 00:30" tính vào ngày sau | Chấp nhận; ghi cho 152 |
| R6 | Đổi giờ máy chủ sai làm sai ngày | Như mọi mốc giờ của app; không xử lý riêng |
| R7 | PR khác chiếm số 0045 thì migration bị bỏ qua âm thầm | Kiểm lại ngay trước merge, như 0043 và 0044 |

## Cỡ và cách cắt
Ước lượng: hai route, một bảng, một port, một file chuyển chỗ, một khối giao diện mới; nhỏ hơn 146a về số route nhưng thêm phần ngày. Khoảng một M, không dư.

Nếu lúc làm thấy vượt, tách theo thứ tự này và báo user trước:
1. **147b: việc hôm trước** (AC-8, phần cuối AC-7), cỡ S. Dữ liệu đã có từ 147 nên không migration. Mất: sáng ra phải tự tìm lại việc cũ trong sticky.
2. AC-14 (trần 20) chỉ còn kiểm ở server.

Không cắt: tham chiếu có loại, ngày VN, bỏ ra không xoá hàng, AC-9 (sửa sau tốn hoặc mất số đo).

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Ngày VN xuống `shared/`** (commit riêng, chỉ di chuyển): `shared/vn-date.ts` và phần test tương ứng; file cũ của Worklog xuất lại; cập nhật `docs/domain/bounded-contexts/worklog.md` và `apps/app/src/CLAUDE.md`. Kiểm: typecheck, `architecture.test.ts`, mọi unit Worklog xanh, không sửa kỳ vọng.
2. **Domain và port:** tham chiếu, trần, port `TodayRepository` (AC-14).
3. **Infrastructure:** migration 0045, `SqliteTodayRepository`; sửa `run-user.test.ts` (AC-10, 17). Làm trước use case vì unit của use case chạy trên SQLite `:memory:`.
4. **Application:** `ChooseForToday`, `PlaceTodayItem`, `GetBoard` thêm `today`, `boardStickyOf` trả thêm việc xong đang ở Hôm nay; lắp ở composition root (AC-3, 4, 7, 8, 10, 11, 14, 16).
5. **HTTP:** hai route, `today` trong GET, bảng route (AC-16). Kiểm: e2e 145, 146a, 146b, 155 còn xanh.
6. **Web, nền:** DTO, mọi hàm vá giữ `today`; hàm thuần dựng dải, số thứ tự, câu nhắc, danh sách hôm trước, chữ thứ ngày (AC-5, 6, 8); lệnh Hôm nay trong `arrangeStore` và `board-writes.ts` (AC-9, 11, 12, 13).
7. **Web, dải:** trống, mục, tick, ⋯, câu nhắc (AC-2 … AC-6, 15).
8. **Web, trong sticky:** nút ở hàng ⋯, dấu số thứ tự (AC-1, 3). Kiểm lại e2e đã khoá.
9. **Web, việc hôm trước** (AC-7, 8): sau cùng vì cắt được.
10. **Docs:** hướng dẫn tool todo (màn hình, bảng, e2e, bẫy nửa đêm), `apps/app/web/CLAUDE.md`; gỡ chữ nháp ở `docs/domain/bounded-contexts/task-board.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Spec draft, 17 AC, cỡ M sát trần, 8 câu hỏi mở. Đã thử trên bản sao: e2e đã khoá với dải giả (an toàn tới 250px, đỏ từ 330px), chuyển ngày VN xuống `shared/`, lược đồ bảng. Không re-lock e2e nào |
| 1b Tư vấn | 2026-12-23 | advisor (solution): khuyên today chỉ trả tham chiếu, server giữ ngày, bảng 0045 khoá tự nhiên; quyết theo |
| GATE 1 | 2026-12-23 | Orchestrator duyệt theo quyền uỷ spec+review; 8 câu hỏi mở theo đề xuất, trình user ở GATE design (câu 8 chờ user xác nhận) |
| 2 Design | 2026-12-23 | Canvas (riêng tư): https://claude.ai/artifact/KKyiz6hW7E8FbAa9dt1S2k, 20 khung. Dải không khung, mỗi việc một dòng; 3 mục cao 124px, trống 52px ở 1280×800. **GATE 2 chờ user:** duyệt canvas; việc hôm trước nằm bên phải ở màn ≥ 900px (lệch chữ AC-7); lỗi tick hiện cả ở dải lẫn sticky, chỉ câu ở sticky có `role="alert"`; mục đã xong ⋯ chỉ có "Bỏ khỏi Hôm nay"; danh sách hôm trước không trần (từ 7 việc thì dải quá 250px), theo dõi; `title` khi rê chuột vào vòng số; 8 câu hỏi mở theo đề xuất, câu 8 (bỏ nút "Lên đầu") cần user xác nhận |
| GATE 2 | 2026-12-23 | User duyệt canvas, các chỗ lệch và cả 8 câu hỏi mở. AC-5, AC-7 và mục UI đã cập nhật |
| 3 E2e | 2026-12-23 | `e2e/specs/147-todo-today-strip.spec.ts`, 51 test đỏ hết vì thiếu tính năng (43 test dừng ở bước gieo vì chưa có API). Chưa khoá. **GATE 3 chờ user:** duyệt danh sách test; quyền sửa và khoá lại lỗi kỹ thuật của test lúc implement, không đổi hành vi |
| GATE 3 | 2026-12-23 | User duyệt khoá 51 test và cho sửa lỗi kỹ thuật của riêng file này rồi khoá lại (không đổi hành vi, câu chữ, điều kiện kiểm; báo từng chỗ) |
| 4 Implement (1–7) | 2026-12-23 | Backend, nền web và dải xong (`21d4be0` … `34e281d`). Bộ kiểm auto mode cảnh báo lượt web; orchestrator rà diff, file khoá, cấu hình: không có gì ngoài phạm vi |
| Relock 147 | 2026-12-23 | Theo quyền ở GATE 3, hai lỗi kỹ thuật: AC-5 thả request đang giữ rồi mới gỡ route (thứ tự cũ làm Playwright báo lỗi); AC-10 "đổi chỗ" chờ hết bận ở nút "Lên" thay vì "Xuống" (A đã ở cuối nên "Xuống" luôn `aria-disabled` theo AC-4) |
| 4 Implement (8–10) | 2026-12-23 | `94ff08c`, `4008b23`, `84170bf`: nút và dấu số trong sticky, việc hôm trước, docs |
| 5 Verify | 2026-12-23 | `84170bf`: typecheck, 8161 unit, khoá e2e chạy ở máy; toàn bộ 962 e2e xanh trên CI (lượt e2e ở máy dừng giữa chừng vì trùng CI). Bản cuối sau sửa nhỏ: CI chạy lại đủ |
| 5b Dùng thử | 2026-12-23 | Vai nhân viên văn phòng, 6 việc buổi sáng: xong cả, 11 thao tác chính, không kẹt. Điểm lưu ý ở "Để lại cho story sau" |
| 6 Review | 2026-12-23 | reviewer: duyệt, 3 nit đã sửa (`10c54cd`). advisor (review): không chặn; góp ý cho 149 ở dưới. Orchestrator thêm: số thứ tự về chữ đậm như design |
| 6b Có gì mới | 2026-12-23 | Hai note, agent `whats-new-writer` |
| Sửa sau dùng thử | 2026-12-23 | Danh sách hôm trước ẩn khi dải đủ 3 mục làm người thử tưởng mất việc. User duyệt gập còn một dòng, bấm mở lại, và khoá lại AC-8 |

### Để lại cho story sau
- **Dùng thử, theo dõi ở K2:** "Bỏ khỏi Hôm nay" không nói việc vẫn còn ở sticky; không có cách ghi "để mai".
- **149, đọc trước khi viết spec:**
  - `GetBoard` và `ChooseForToday` lọc mục theo bảng việc: chỉ được lọc `kind: "task"`; mục issue luôn trả dạng tham chiếu và tính vào trần 20.
  - `TodayItemRef` mới có `{ kind: "task", id: number }` và repository đọc bằng `Number(ref_id)`: đổi thành union theo `kind`, không ép kiểu id issue.
  - Web nhận diện mục bằng `taskId` (`today-logic.ts`, `board-writes.ts`, `menuKeys.today`): cần khoá chung `{ kind, id }` và dạng dòng không có ô tick. Tính vào cỡ của 149.
  - Lưu lúc issue xong cần thêm một cột cho phép NULL (`ADD COLUMN`), 152 cũng dùng.
  - Bảng chưa có sticky thì không có dải: người chỉ dùng issue sẽ không thấy Hôm nay.
