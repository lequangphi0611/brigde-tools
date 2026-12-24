# 159 — Tự đặt chỗ sticky trên bảng

- Trạng thái: approved (AC-6 và 5 câu hỏi mở chốt ở GATE design, sau bản kéo thử)
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`)
- Cần UI: **có**, bước design phải có bản kéo thử
- Cỡ: **M**, nửa trên. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (M1b), `docs/product/tools/todo/vision.md` (quyết định 2026-12-23: "Nhiều lúc tôi muốn kéo sang chỗ dễ thấy"), ADR-0064 nháp (`docs/architecture/adr/0064-todo-free-board.md`).

## User story
Là người có nhiều sticky trên bảng, tôi muốn kéo từng sticky tới chỗ mình muốn và nó ở yên đó, để việc cần chú ý nằm ở chỗ dễ thấy.

**Từ dùng trong spec.** *Lưới*: bảng như hiện nay, app tự xếp theo thứ tự. *Bảng tự do*: mỗi sticky nằm ở chỗ người dùng đặt. *Toạ độ*: chỗ của một sticky trên bảng tự do. *Màn hẹp*: cửa sổ dưới 900px.

**Giả định G1, user chưa xác nhận.** User nói ngày 2026-12-24, sau khi dùng 157 và 158: "Tôi đã merge và dùng. Tôi nghĩ cần cho user tự sắp xếp". Orchestrator hiểu là tự đặt vị trí sticky. User chưa nói cụ thể đã vướng gì. Xem câu hỏi mở 1.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này. Chưa biết họ mở trên laptop hay màn hình lớn.

1. **Vào từ đâu:** đang ở `/todo`, bảng dạng lưới, muốn đưa sticky "Dự án" ra chỗ dễ thấy.
2. **Kéo:** nắm dải tên của sticky, kéo, thả. Các sticky khác đứng yên (AC-1).
3. **Biết đã xong:** sticky nằm ở chỗ vừa thả, tải lại vẫn ở đó. Thanh trên có nút "Xếp gọn về lưới".
4. **Không dùng chuột:** bấm "Tự xếp chỗ", rồi ⋯ của sticky, rồi "Dời trái", "Dời lên", "Dời xuống", "Dời phải" (AC-5).
5. **Dùng tiếp:** sticky mới và sticky con tự có chỗ, thấy được ngay (AC-6; đứng đâu thì chốt sau bản kéo thử).
6. **Bảng rối:** "Xếp gọn về lưới". Đổi ý thì "Về chỗ đã xếp" (AC-4).
7. **Lần đầu:** không có màn riêng. Bảng chưa kéo vẫn là lưới, chỉ thêm nút "Tự xếp chỗ".
8. **Khi lỗi:** sticky về chỗ cũ, khay báo lỗi, kéo lại được (AC-9).

## Trả lời các câu phải chốt

| Câu | Trả lời | Bằng chứng | AC |
|---|---|---|---|
| Khi nào từ lưới sang tự do? | Lúc thả sticky đầu tiên, hoặc bấm "Tự xếp chỗ". Các sticky còn lại giữ nguyên chỗ đang thấy. Web đo chỗ rồi gửi cả bảng trong một lệnh, vì server không biết chiều cao thẻ | `.grid` dùng `1fr`, thẻ cao theo nội dung (`StickyCard.module.css`). Đã thử: chỗ đo từ lưới đặt lại thành toạ độ thì mọi thẻ khớp | 1 |
| Sticky mới, sticky con mới? | **Chờ T2**: chỗ trống gần nhất, hay cạnh sticky chứa việc gốc dù đè. Cách nào thì form tạo cũng đứng đúng chỗ sticky sẽ nằm | Hiện nay cả hai đứng theo `position` (`add-sticky.ts`, `open-child-sticky.ts`) | 6 |
| Sticky cao lên đè sticky khác? | Được đè, không đẩy sticky nào. Mỗi sticky có trần chiều cao sẵn, tối đa 480px, nên phần đè có giới hạn | `max-height` ở `StickyCard.module.css` | 7 |
| Thứ tự chồng? | Sticky vừa chạm ở trên cùng, tới khi chạm sticky khác hoặc bấm chỗ trống của bảng. Còn lại: sticky đặt thấp hơn nằm trên, nên sticky cao hơn luôn ló phần mép trên để bấm. Không lưu | Suy từ toạ độ, xem ADR-0064 | 7 |
| Cuộn, kéo ra mép? | Dọc: trang cuộn, bảng dài theo sticky thấp nhất. Ngang: chỉ vùng bảng cuộn. Không kéo được qua mép trái, mép trên hay mép phải của bảng. Muốn đi xa hơn màn đang thấy thì lăn chuột lúc đang kéo; không tự cuộn | `.page` rộng tối đa 1440px (`--content-max`) | 3, 8 |
| Cửa sổ nhỏ hơn lúc lưu? | Từ 900px: giữ toạ độ, cuộn ngang tới. Dưới 900px: dùng lưới có sẵn, toạ độ không đổi | Mốc 899px có sẵn ở `PageLayout.module.css` | 8 |
| Sticky đang ẩn, đã xoá, hoàn tác? | Đều giữ toạ độ và về đúng chỗ đó, có thể đè lên sticky vừa đặt vào đấy. Chưa từng có toạ độ thì server cấp | Ẩn chỉ là chuyện của web (158); xoá mềm giữ hàng (`set-sticky-deleted.ts`) | 10 |
| Xếp gọn có hoàn tác? Mất gì? | Có, kể cả sau khi tải lại, vì toạ độ không bị xoá. Chỉ mất khi đang ở lưới mà kéo để xếp lại từ đầu | Trạng thái bảng lưu riêng với toạ độ | 4 |
| Hai tab, lưu lỗi? | Mỗi lần kéo chỉ ghi toạ độ sticky đó, lần lưu sau thắng. Tab cũ không ghi đè được cả bảng. Lỗi thì về chỗ cũ | Không dùng `place` (`board-writes.ts`): nó bỏ lệnh mới khi đang có lệnh gửi. Theo khuôn `tick-sender.ts` | 9 |
| Kéo có phá chọn chữ, sửa, bấm? | Không. Chỉ nắm được ở dải tên, ngoài các nút của dải; dưới 4px coi là bấm. Mất một thứ: không bôi đen được tên sticky bằng chuột | Vùng việc không gắn kéo | 2 |
| Cảm ứng? | Từ 900px: kéo ở dải tên, vuốt chỗ khác vẫn cuộn. Màn hẹp không kéo | `touch-action` chỉ đặt ở dải tên. **Cần thử trên máy thật** | 2 |
| Bàn phím, trình đọc màn hình? | Bốn nút dời, đọc toạ độ mới sau mỗi lần. Không dùng chế độ "phím mũi tên", vì trình đọc màn hình thường giữ phím đó | Dùng lại `ArrangeButton` (`TaskArrange.tsx`) và vùng `aria-live` của trang | 5 |
| Thứ tự Tab? | Theo thứ tự của lưới (`position`), không theo chỗ đang thấy: focus có thể nhảy xa. Chấp nhận ở story này (R7) | Thứ tự thẻ trong DOM không đổi khi kéo | 5 |
| Dải Hôm nay, "Từ: …", tiến độ? | Dải nằm trên bảng, không bị sticky che. Hai lối nhảy cuộn cả ngang lẫn dọc và đưa sticky đích lên trên cùng | `goToParentRow`, `goToSticky` (`focus.ts`) dựa vào focus và `scrollIntoView`. Đã thử: focus kéo vùng cuộn ngang tới nơi | 7, 8 |

## Acceptance criteria

Chữ trong ngoặc kép là đề xuất, designer chốt. Khung nhìn 1280×800 khi không ghi khác. "Chỗ" là góc trên trái so với bảng, sai số 1px. Dữ liệu gieo qua API thật của app fake; lỗi, trễ bằng `page.route`.

```gherkin
Scenario: AC-1 Kéo lần đầu
  Given bảng chưa kéo lần nào có 5 sticky xếp hai hàng
  Then bảng là lưới, "Lên trước", "Xuống sau" vẫn chạy như 146
  When nắm dải tên của sticky thứ hai, kéo tới một chỗ trống rồi thả
  Then sticky đó nằm ở chỗ thả, bốn sticky kia không đổi chỗ và không đổi bề rộng
  And thanh trên có "Xếp gọn về lưới"
  And tải lại trang thì cả 5 sticky ở đúng chỗ đó
  When kéo thêm một sticky khác
  Then chỉ sticky đó đổi chỗ

Scenario: AC-2 Kéo không phá thao tác khác
  Given ô ghi nhanh của S đang có chữ "gõ dở" và đang giữ con trỏ
  When kéo S, rồi kéo sticky khác
  Then chữ còn nguyên, con trỏ vẫn ở ô đó, không chữ nào bị bôi đen
  And vùng việc đang cuộn dở của S giữ chỗ cuộn
  When nhấn ở dải tên, di chuột dưới 4px rồi thả
  Then không sticky nào đổi chỗ, bảng vẫn là lưới nếu đang là lưới
  When nhấn rồi kéo bắt đầu từ ⋯, "Từ: …", ô ghi nhanh, tên việc hay ô tick
  Then sticky không bị kéo, bôi đen tên việc bằng chuột vẫn được
  When nhấn Escape lúc đang kéo
  Then sticky về chỗ cũ, không gửi lệnh nào
  And lần kéo bị trình duyệt cắt ngang (pointercancel, mất pointer capture) cũng vậy
  When kéo bằng nút phải hay nút giữa
  Then không sticky nào bị kéo
  When dải tên đang là form "Đổi tên, màu"
  Then không kéo được sticky đó

Scenario: AC-3 Kéo tới mép
  When kéo sticky quá mép trái, mép trên hay mép phải của bảng
  Then sticky dừng ở mép, không đè lên dải Hôm nay
  And mép phải là số lớn hơn giữa bề ngang bảng đang thấy và mép phải của sticky xa nhất, tính lúc bắt đầu kéo
  When trang dài hơn cửa sổ, đang giữ sticky mà lăn chuột cho trang cuộn xuống
  Then sticky vẫn theo con trỏ; thả ra thì sticky ở đúng dưới con trỏ, bảng dài đủ để thấy trọn nó, tải lại vẫn ở đó
  And khay ở đáy không bị sticky che, và cuộn hết trang thì khay không che sticky thấp nhất
  And viền focus của sticky sát mép không bị cắt

Scenario: AC-4 Xếp gọn và trở lại
  Given bảng tự do, S đã được kéo đi xa
  When bấm "Xếp gọn về lưới"
  Then mọi sticky về lưới theo thứ tự của lưới, chữ đang gõ dở còn nguyên, focus ở lại nút, nút đổi thành "Về chỗ đã xếp"
  And tải lại vẫn là lưới
  When bấm "Về chỗ đã xếp"
  Then mọi sticky về đúng chỗ trước khi xếp gọn
  When xếp gọn, rồi "Lên trước" một sticky, rồi "Về chỗ đã xếp"
  Then chỗ đã xếp không đổi; xếp gọn lại thì lưới theo thứ tự mới
  When đang ở lưới sau khi xếp gọn mà kéo một sticky
  Then bảng thành tự do từ lưới đang thấy như AC-1, chỗ đã xếp trước đó không còn

Scenario: AC-5 Chỉ bằng bàn phím
  Given bảng là lưới, chưa kéo lần nào
  When tới "Tự xếp chỗ" bằng Tab rồi Enter
  Then không sticky nào đổi chỗ, nút thành "Xếp gọn về lưới" và giữ focus
  When mở ⋯ của S
  Then có "Dời trái", "Dời lên", "Dời xuống", "Dời phải" thay cho "Lên trước", "Xuống sau"
  When Enter ở "Dời phải"
  Then S sang phải 32px, focus ở lại nút, S còn trong khung nhìn, vùng aria-live đọc tên S và chỗ mới; tải lại vẫn đúng
  And ở sát mép thì nút hướng đó aria-disabled
  When giữ Enter ở "Dời phải" lúc server trả lời chậm
  Then S đi liên tục, nút không bị khoá, chỗ cuối cùng được lưu
  And dời sticky không đổi thứ tự Tab

Scenario: AC-6 Sticky mới và sticky con mới
  Given bảng tự do
  When bấm "Thêm sticky"
  Then form hiện trong khung nhìn và không đẩy sticky nào
  When tạo xong
  Then sticky mới nằm đúng chỗ của form, con trỏ ở ô ghi nhanh; tải lại vẫn ở đó
  When mở sticky con từ một việc của S
  Then sticky con nằm trọn bề ngang của bảng, con trỏ ở ô ghi nhanh của nó, không sticky nào đổi chỗ
  # CHỜ T2, giữ đúng một trong hai dòng dưới:
  And (phương án trống) sticky con và form ở chỗ trống gần nhất, không đè sticky nào
  And (phương án cạnh) sticky con ngay cạnh S, được đè sticky khác; form ở góc trên trái phần đang thấy, được đè
  When sticky được tạo mà không kèm chỗ (tab khác đang hiện lưới cũ, gọi API)
  Then sticky đó vẫn có chỗ, dải tên của nó và của các sticky khác đều thấy được

Scenario: AC-7 Đè nhau
  Given S ở trên T, ghi thêm việc vào S cho tới khi S dài qua mép trên của T
  Then T không đổi chỗ; đang ghi ở S thì S nằm trên T
  When bấm vào T, hoặc Tab vào T
  Then T nằm trên S, dải tên của cả hai đều thấy
  When tải lại trang
  Then sticky thấp hơn nằm trên, không cần nhớ lần chạm trước
  Given S đang nằm trên và che kín T, mép trên của T thấp hơn S
  When bấm vào chỗ trống của bảng
  Then T nằm trên S và bấm được
  When kéo S trong lúc con trỏ đang ở ô ghi nhanh của T, rồi gõ tiếp
  Then T nằm trên S
  When bấm "Từ: …" hay nút tiến độ mà sticky đích đang bị che
  Then sticky đích lên trên cùng, dòng việc gốc hay ô ghi nhanh của nó thấy được

Scenario: AC-8 Cửa sổ nhỏ hơn
  Given S đặt sát mép phải ở khung nhìn 1920; mọi sticky rộng 280px
  When khung nhìn còn 1000
  Then S giữ chỗ, vùng bảng cuộn ngang tới được, trang và dải Hôm nay không cuộn ngang
  And nhảy tới S bằng Tab, "Từ: …" hay nút tiến độ thì vùng bảng tự cuộn tới
  When khung nhìn còn 720 rồi 375
  Then các sticky xếp lưới co giãn như 146, ở 720 là hai cột, ở 375 là một cột, không tràn ngang; không kéo được; không có nút đổi kiểu bảng; ⋯ có "Lên trước", "Xuống sau"
  And chữ đang gõ dở còn nguyên qua mỗi lần đổi cỡ
  When trở lại 1920
  Then mọi sticky ở đúng chỗ cũ

Scenario: AC-9 Lỗi, chậm, hai tab
  Given server trả lời chậm
  When kéo S rồi thả
  Then S ở chỗ mới ngay
  When thả S rồi thả T ngay, server chưa trả lời lần nào
  Then cả hai ở chỗ mới và đều được lưu, kể cả khi S là lần kéo đầu tiên từ lưới
  When thả S ba lần liền
  Then chỗ cuối cùng được lưu, không có hai lệnh dời S chạy cùng lúc
  When thả S lúc đang có lệnh khác gửi (đổi thứ tự việc, đưa vào Hôm nay)
  Then S vẫn được lưu
  When kéo S rồi bấm "Xếp gọn về lưới" ngay
  Then bảng về lưới, và "Về chỗ đã xếp" cho thấy S ở chỗ vừa kéo
  When lệnh dời lỗi (500, mất mạng, quá 15 giây mà đọc lại vẫn chỗ cũ)
  Then S về chỗ cũ, khay ghi "Chưa dời được “S”. Hãy thử lại." (role="alert")
  And lỗi ở lần kéo đầu tiên thì cả bảng về lưới, các lần dời đang chờ bị bỏ, khay chỉ có một câu lỗi
  When server đã lưu nhưng mất câu trả lời, và đọc lại được bảng
  Then S ở chỗ mới, không câu lỗi
  Given hai tab cùng hiện bảng tự do
  When tab 1 kéo S, tab 2 kéo T
  Then cả hai tab thấy S và T ở chỗ mới
  When tab 1 kéo S trong lúc tab 2 đang giữ T giữa chừng
  Then T vẫn theo con trỏ của tab 2, thả ra thì lưu được
  When tab 2 còn hiện lưới cũ mà kéo, sau khi tab 1 đã xếp bảng tự do
  Then chỗ tab 1 đã xếp không đổi, các lần dời đang chờ của tab 2 bị bỏ, khay tab 2 ghi "Bảng vừa đổi ở nơi khác. Hãy thử lại.", bảng tab 2 cập nhật
  When sticky đang bị kéo thì bị xoá hoặc ẩn từ tab khác
  Then lần kéo tự huỷ, không lỗi
  When đăng xuất hoặc đổi người lúc còn lệnh dời đang chờ
  Then lệnh đó không được gửi dưới tên người mới

Scenario: AC-10 Ẩn, xoá, hoàn tác
  Given bảng tự do, sticky con của P đã được kéo tới một chỗ
  When đóng sticky con rồi "Hiện lại"
  Then nó ở đúng chỗ cũ, nằm trên cùng, kể cả khi sticky khác đã được đặt vào chỗ đó
  When xoá một sticky, hoặc việc gốc có cả nhánh, kéo sticky khác, rồi "Hoàn tác"
  Then các sticky trở lại đúng chỗ cũ, sticky khác giữ chỗ vừa kéo
  When sticky con đã ẩn từ trước lần kéo đầu tiên được hiện lại
  Then nó có chỗ, dải tên thấy được, trang cuộn tới nó
  When xoá hết sticky rồi tạo sticky mới
  Then sticky mới thấy được ngay, bảng vẫn là tự do

Scenario: AC-11 Luật API và riêng tư
  Then lệnh dời và lệnh đổi kiểu bảng là "self", tool "todo"
  And toạ độ là số nguyên từ 0 tới 20000; số lẻ, số âm, quá trần, trường thừa → 400
  And dời sticky của người khác, không tồn tại hay đã xoá → cùng một thân 404
  And dời sticky khi bảng đang là lưới, hoặc xếp cả bảng khi bảng đang tự do → 409, không ghi gì
  And trong lệnh xếp cả bảng: sticky không tồn tại hoặc của người khác → 404, không ghi gì; stickyId lặp → 400
  And sticky của chính mình đã xoá hay nằm trong nhánh đã xoá → vẫn lưu toạ độ, lệnh thành công
  And sticky còn trên bảng mà lệnh không nhắc tới → server cấp chỗ, sticky chứa việc gốc trước, sticky con sau
  And thân lệnh xếp cả bảng tối đa 64 KB; các route ghi khác vẫn 4 KB
  And đổi kiểu bảng của người này không đổi bảng của người khác
  And sau migration, mọi bảng đang có là lưới với thứ tự như cũ
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-10 | e2e | `159-todo-free-board.spec.ts` trong `e2e/specs/` |
| AC-6 (chọn chỗ), AC-7 (thứ tự chồng), AC-3 (chặn ở mép) | thêm unit web | test của hàm thuần cạnh `board-logic.ts` |
| AC-9 (hàng lệnh dời) | thêm unit web | test của hàng lệnh, theo mẫu `tick-sender.test.ts` |
| AC-6, AC-10 (chỗ do server cấp; mọi sticky còn trên bảng tự do đều có toạ độ) | thêm unit server | `child-sticky.test.ts`, `task-tree.random.test.ts` của `task-board` |
| AC-11 | unit server | `todo-api.test.ts`, test repository SQLite |

## E2e đã khoá
**Không AC nào buộc sửa.** Đã thử trên bản sao của repo: lưới từ 900px đổi sang cột cố định 280px và thanh trên thêm một nút, chạy 145, 146a, 146b, 147, 155, 157, 158: 290/290 xanh. Bản thử chưa có phần kéo, nên code thật vẫn phải qua `pnpm verify`.

Chỗ dễ đụng nhất khi làm:
- `e2e/specs/146b-todo-arrange.spec.ts`, "AC-19 Đổi thứ tự sticky": đòi "Lên trước", "Xuống sau" ở bảng chưa kéo, và sticky mới đứng cuối.
- `e2e/specs/145-todo-sticky-board.spec.ts`, "AC-13 Sticky nhiều việc không phá cái nhìn bao quát": đòi không tràn ngang ở 720px.
- `e2e/specs/157-todo-child-sticky.spec.ts`, "AC-16 Sticky con riêng từng người": gọi lệnh mở với thân `{}`, nên chỗ kèm theo phải là tuỳ chọn.

Unit (không khoá) phải sửa: `todo-api.test.ts` so nguyên thân của GET bảng, nay có thêm trường.

## Thiết kế kỹ thuật
Lý do và phương án loại ở ADR-0064.

**Dữ liệu** (migration 0047, chỉ thêm): `todo_sticky.x`, `todo_sticky.y` (số nguyên, cho phép trống); bảng `todo_board (user_id, layout)`, không có hàng là lưới. `position` không đổi khi kéo.

**API**

| Lệnh | Thân | Ý nghĩa |
|---|---|---|
| `PUT /api/todo/stickies/:id/spot` | `{ x, y }` | Dời một sticky trên bảng tự do. Bảng đang là lưới → 409 `layout_changed` |
| `PUT /api/todo/layout` | `{ layout: "grid" }` | Xếp gọn, giữ mọi toạ độ |
| như trên | `{ layout: "free" }` | Về chỗ đã xếp |
| như trên | `{ layout: "free", spots: [{ stickyId, x, y }] }` | Từ lưới sang tự do. Bảng đã tự do → 409 `layout_changed` |
| `POST /api/todo/stickies`, `PUT /api/todo/tasks/:id/child` | thêm `spot` tuỳ chọn | Bỏ qua khi bảng là lưới hoặc khi trả sticky đã có |

GET bảng thêm `layout`, và `spot` (`{ x, y }` hoặc `null`) ở mỗi sticky. Riêng `PUT /api/todo/layout` có trần thân 64 KB, vì sticky con không có trần số lượng. Lệnh này nhận cả sticky đã xoá của chính người gọi: tab chưa kịp biết lần xoá thì vẫn chuyển được bảng.

**Server cấp chỗ.** Một hàm idempotent chạy cuối transaction của: sang tự do, tạo sticky, mở sticky con, hoàn tác sticky, hoàn tác việc. Bảng tự do thì nó cấp toạ độ cho mọi sticky còn trên bảng đang thiếu, đi từ sticky chủ đề xuống; không thiếu cái nào thì không ghi gì. Luật chỉ dựa vào toạ độ: sticky con lệch 32px phải, 48px xuống so với sticky chứa việc gốc; sticky chủ đề dưới mọi sticky; trúng dải tên của sticky khác thì xuống tiếp 48px.

**Hàng lệnh dời (web).** Hàng riêng, theo khuôn `tick-sender.ts`:
- Mỗi sticky giữ toạ độ cuối cùng và có tối đa một `PUT` đang chạy. Các sticky khác nhau gửi song song được.
- Toạ độ đang chờ được áp lên lúc vẽ, nên bảng đọc lại giữa chừng không kéo sticky về chỗ cũ.
- Lệnh đổi kiểu bảng chờ các lần dời trước nó xong. Lần dời thả sau lệnh đó thì chờ nó xong. Chuyển sang tự do lỗi, hoặc server trả `layout_changed`, thì bỏ mọi lần dời đang chờ.
- Đổi người hay đăng xuất thì xoá hàng, nối vào `switchOwner` và `onSignOut` (`board-stores.ts`).
- **Khác `tick-sender.ts` một điểm:** mất câu trả lời thì phải đọc lại bảng rồi mới quyết là lỗi, như `place` đang làm. Hàng tick báo lỗi luôn; chép nguyên thì sticky nhảy về chỗ cũ rồi lại tới chỗ mới, trái AC-9.

**Web, phần còn lại**
- **Bề rộng sticky 280px từ 900px trở lên**, ở cả lưới lẫn tự do, để lúc chuyển không thẻ nào đổi cỡ. Dưới 900px giữ `1fr`. 280px là mức tối thiểu của `.grid` hiện nay nên số cột không đổi ở mọi cỡ cửa sổ; chỉ có thẻ hẹp lại và dư chỗ bên phải:

| Cửa sổ | Vùng bảng | Số cột | Thẻ hiện nay | Hẹp đi | Dư bên phải |
|---|---|---|---|---|---|
| 900 | 581px | 2 | 283px | 3px | 5px |
| 1280 | 961px | 3 | 310px | 30px (10%) | 89px |
| 1366 | 1047px | 3 | 338px | 58px (17%) | 175px |
| **1440** | 1121px | 3 | 363px | **83px (23%)** | 249px |
| 1536 | 1217px | 4 | 292px | 12px (4%) | 49px |
| 1920 | 1376px | 4 | 332px | 52px (16%) | 208px |

  Vùng bảng = cửa sổ trừ sidebar 240px, thanh cuộn 15px và lề 64px, tối đa 1376px. Bề rộng thanh cuộn trên máy Windows của user chưa đo; 17px thì lệch thêm tối đa 2px, số cột vẫn vậy.
- Lưới và tự do dùng **cùng một phần tử cha**, thứ tự thẻ trong DOM luôn theo `position`. Đổi phần tử cha thì React dựng lại thẻ và mất chữ đang gõ.
- Kéo bằng Pointer Events có `setPointerCapture`, không thư viện, chỉ nhận nút chính. `pointercancel` và `lostpointercapture` khi chưa thả thì huỷ lần kéo. Chặn mặc định của `mousedown` ở dải tên để không mất focus và không bôi đen chữ (đã thử). `pointer-gate.ts` vẫn nghe được `pointerup`.
- Trang hay vùng bảng cuộn lúc đang kéo thì tính lại chỗ theo con trỏ, dù con trỏ không di chuyển.
- "Chạm" là nhấn chuột, nhận focus hoặc gõ phím trong sticky. Bấm chỗ trống của bảng thì không còn sticky nào vừa chạm.
- Bốn nút dời phải giữ nút trong khung nhìn. `keepMoveButtonInView` (`use-sticky-scroll.ts`) hiện chỉ chạy khi **thứ tự** sticky đổi và khi `arrangeStore` có lệnh `sticky`; dời không có cả hai, nên phải thêm lối gọi khi toạ độ đổi, không chỉ thêm tên nút.
- Vùng bảng có `isolation: isolate`, để thứ tự chồng của sticky không vượt khay (`z-index: 5`), và có đệm để viền focus ở mép không bị cắt.
- `spot: null` ở bảng tự do vẫn vẽ được: sticky đứng dưới mọi sticky khác.

## Tác động domain
- **Thuật ngữ** (nháp đã thêm vào `docs/domain/ubiquitous-language.md`): Kiểu bảng, Toạ độ. Không gọi toạ độ là "vị trí": từ đó đã là `position`.
- **Invariant** (nháp ở `docs/domain/bounded-contexts/task-board.md`): bảng tự do thì mọi hàng `todo_sticky` còn trên bảng có toạ độ; kéo không đổi `position`, xếp thứ tự không đổi toạ độ.
- **Port:** `TaskBoardRepository` thêm đọc, ghi kiểu bảng và toạ độ. Không port mới, không event.
- **ADR:** 0064 (Proposed).

## Phải thử bằng tay ở bản kéo thử
Dùng cây "Setup mac" ba tầng và khoảng 8 sticky dài ngắn khác nhau, ở 1366 và 1920.

| # | Thử gì | Đề xuất ban đầu |
|---|---|---|
| T1 | User muốn đặt chỗ tự do, hay chỉ cần kéo để đổi thứ tự trong lưới? Cho thử cả hai | Tự do |
| T2 | Sticky con ở chỗ trống gần nhất, hay ngay cạnh sticky chứa việc gốc dù đè sticky khác? | Chỗ trống |
| T3 | Vừa thả lên sticky khác, chạm chỗ khác thì nó có thể chui xuống dưới: có khó chịu không? | Chấp nhận, đổi lại dải tên luôn thấy |
| T4 | Sticky dài ra che sticky dưới: có chịu được không? | Đè, không đẩy |
| T5 | Nắm cả dải tên, hay cần một tay nắm riêng để biết là kéo được? | Cả dải, con trỏ đổi hình |
| T6 | Có cần hít vào mép sticky bên cạnh cho thẳng hàng? | Chưa làm |
| T7 | Bước dời bằng nút 32px, giữ Enter thì đi liên tục | 32px |
| T8 | Bề rộng 280px có quá hẹp ở 1366 và 1440 không? | 280px |
| T9 | Kéo bằng ngón tay trên màn cảm ứng (nếu user có) | – |
| T10 | Lăn chuột lúc đang kéo để đưa sticky xuống dưới màn đang thấy. Với **touchpad**: giữ nút và cuộn hai ngón cùng lúc có làm được không? | Không tự cuộn |
| T11 | Đi bằng Tab khi bảng đã xếp lại: focus nhảy xa có gây lạc không? | Giữ thứ tự của lưới |

## Ngoài phạm vi
- Dây nối (160); kéo việc giữa các sticky; phóng to, thu nhỏ bảng; chọn cỡ, kéo dãn, xoay sticky.
- Kéo nhiều sticky một lúc, kéo cả nhánh theo việc gốc.
- Tự cuộn khi kéo sát mép; thứ tự Tab theo chỗ đang thấy.
- Hoàn tác từng lần kéo (trừ ca ở câu hỏi mở 4); nhiều cách xếp đã lưu; cách xếp riêng cho từng máy.

## Câu hỏi mở
User trả lời sau khi dùng bản kéo thử.

- [ ] **1. Đặt sticky ở chỗ bất kỳ, hay chỉ cần kéo để đổi thứ tự trong lưới?** Đề xuất: chỗ bất kỳ, theo quyết định 2026-12-23. *Đổi thứ tự trong lưới:* không migration, không đè nhau, dùng lại lệnh của 146; nhưng không để được khoảng trống hay đặt xa nhau.
- [ ] **2. Từ 900px, sticky trong lưới hẹp lại còn 280px, cả với người không kéo?** Đề xuất: đồng ý. *Hệ quả:* số cột không đổi; ở 1440 sticky từ 363px còn 280px, dư 249px bên phải. *Phương án khác:* giữ lưới như cũ và nhớ bề rộng lúc kéo lần đầu → cỡ sticky tuỳ vào cửa sổ hôm đó.
- [ ] **3. Sticky con hiện ở chỗ trống gần nhất, hay ngay cạnh sticky chứa việc gốc?** Đề xuất: chỗ trống. So sánh ở bảng dưới.
- [ ] **4. Đang ở lưới mà lỡ kéo thì cách xếp cũ mất hẳn: chấp nhận, hay cần lối lấy lại?** Đề xuất: có lối lấy lại ở khay ngay sau lần kéo đó, mất khi tải lại trang. Chi phí ở dưới.
- [ ] **5. Từ 640 tới 899px giữ hai cột?** Lộ trình ghi "màn hẹp về một cột". Đề xuất: giữ hai cột như hiện nay, từ khoảng 640px trở xuống mới còn một. Ép một cột ở 720px thì sticky rộng gần 690px.

**Câu 3, hai phương án**

| | Chỗ trống gần nhất | Cạnh sticky chứa việc gốc |
|---|---|---|
| User thấy | Không che gì; bảng chật thì có thể xa việc gốc | Luôn sát việc gốc; hay che sticky bên cạnh |
| Thêm | Hàm tìm chỗ trống từ khung các thẻ đang hiện, kèm unit | Vài dòng chọn bên phải, hết chỗ thì bên trái |
| Bớt | – | Hàm tìm chỗ trống |
| Giống nhau | Web gửi `spot` khi tạo sticky và mở sticky con; server vẫn cấp chỗ khi thiếu | như bên trái |

**Câu 4, lối lấy lại.** Chỉ hiện khi lần kéo đó thay một cách xếp đã lưu: khay ghi "Đã xếp lại từ lưới." kèm nút "Lấy lại cách xếp cũ".
- *Cách làm:* web còn giữ toạ độ cũ từ lần đọc bảng trước, nên gửi hai lệnh có sẵn: về lưới, rồi sang tự do với toạ độ cũ. Không thêm route, cột hay migration.
- *Chi phí:* một loại câu ở khay theo mẫu "Hiện lại", một hàm gửi hai lệnh, khoảng 3 e2e. Cỡ S nhỏ.
- *Giới hạn:* mất khi tải lại trang hoặc khi câu khác thay nó ở khay. Lệnh thứ hai lỗi thì bảng đang ở lưới, câu và nút phải còn để bấm lại.
- User chọn có thì thêm AC-12.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Hiểu sai ý user (G1): họ có thể chỉ thấy nút "Lên trước" nằm khuất sau ⋯ | T1 trước khi viết e2e |
| R2 | Bảng rối hơn thay vì gọn hơn (vision G10; user từng chê bảng rối) | Bản kéo thử; "Xếp gọn về lưới" không mất gì |
| R3 | Một cách xếp cho mọi máy: xếp trên màn lớn, mở laptop thì phải cuộn ngang | Chấp nhận, vì chưa biết user có dùng hai màn không. Vướng thật thì xét cách xếp theo máy |
| R4 | Hai thứ tự (lưới và chỗ đã xếp) có thể gây khó hiểu khi xếp gọn | Lưới về đúng như trước khi kéo; thử ở bản kéo |
| R5 | Rollback qua migration 0047 khôi phục DB lúc deploy, mất việc ghi sau đó | Bẫy đã ghi ở `docs/product/tools/todo/README.md` |
| R6 | Hai sticky có mép trên bằng nhau hoặc chênh vài px, chồng khít lên nhau: cái dưới gần như không còn chỗ bấm, kể cả sau khi bấm chỗ trống | Kéo cái trên ra, hoặc Tab tới cái dưới. Hiếm vì phải thả gần trùng; xem lại ở T3 |
| R7 | Thứ tự Tab theo lưới nên focus có thể nhảy xa trên bảng đã xếp lại | Focus tự cuộn tới và sticky lên trên cùng, nên vẫn thấy focus ở đâu. Xem lại khi dùng thử bàn phím (T11) |
| R8 | Lúc đang kéo bằng ngón tay thì không cuộn được trang; touchpad có thể cũng vậy | Kéo nhiều chặng. T9, T10 cho thấy vướng thì làm tự cuộn |

**Về các đề xuất có sẵn:**
- *Toạ độ px trong DB:* nhận.
- *Tự viết bằng Pointer Events:* nhận. Chỉ kéo một thẻ, không có đích thả nên thư viện kéo thả không giúp nhiều.
- *Dưới 900px hiện danh sách:* nhận mốc, nhưng dùng lưới có sẵn thay vì làm danh sách mới (câu 3).
- *"Lên trước", "Xuống sau" chỉ còn ở lưới và màn hẹp:* nhận. Thiếu một điều: người dùng bàn phím cần lối từ lưới sang tự do, nên có thêm nút "Tự xếp chỗ".

## Tương thích story sau
- **160:** dây nối đọc `spot` và đo chiều cao thẻ ở web; không vẽ ở màn hẹp hay ở lưới.
- **148:** sticky issue không có hàng `todo_sticky`; spec 148 quyết toạ độ của nó lưu ở đâu. Luật "mọi sticky có toạ độ" không áp cho nó; web đã vẽ được sticky có `spot: null`.

## Cỡ và cách cắt
**M, nửa trên; làm một lát.** Bỏ thứ tự Tab theo toạ độ và tự cuộn thì nhẹ đi, hàng lệnh dời thì nặng thêm. Còn lại: một migration nhỏ, hai route mới, hai route thêm trường; web có kéo, hàng lệnh, đổi kiểu bảng, bốn nút dời. Ước 35–40 e2e.

Vượt M thì cắt theo thứ tự này, báo user trước:
1. Lối lấy lại ở câu 4.
2. Tìm chỗ trống: dùng phương án "cạnh sticky chứa việc gốc".

Không cắt: bàn phím, "Về chỗ đã xếp", màn hẹp, hàng lệnh dời, hai tab.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Domain:** kiểu bảng, kiểm toạ độ, hàm cấp chỗ (AC-6, 10, 11).
2. **Migration 0047 và repository:** cột, bảng, đọc và ghi; kiểm lại số migration trước khi merge.
3. **Application:** dời sticky, đổi kiểu bảng, hàm cấp chỗ cuối năm transaction; thêm vào test ngẫu nhiên của cây.
4. **HTTP:** hai route mới, trần 64 KB cho một route, trường `spot` tuỳ chọn, GET thêm trường (AC-11).
5. **Web, bề rộng 280px từ 900px:** chạy lại e2e 145–158, phải xanh hết.
6. **Web, hàng lệnh dời và đổi kiểu bảng** (hàm thuần và unit; AC-9).
7. **Web, bảng tự do:** vẽ theo toạ độ, ba nhãn của nút, màn hẹp, thứ tự chồng, mép phải (AC-4, 7, 8, 10).
8. **Web, kéo:** ngưỡng, Escape, bị cắt ngang, chặn mép, lăn chuột, lần kéo đầu (AC-1, 2, 3, 9).
9. **Web, bốn nút dời** (AC-5).
10. **Web, chỗ của form, sticky mới và sticky con**, theo kết quả T2 (AC-6).
11. **Docs:** hướng dẫn tool todo, gỡ chữ nháp ở docs domain và ADR.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 11 AC, ADR-0064 nháp, 5 câu hỏi mở |
| 1b Tư vấn | 2026-12-24 | advisor (solution): khuyên giữ ADR-0064, sửa C1–C3, cắt phạm vi; quyết theo, giữ 5 câu cho user sau bản kéo thử |
| 1c Sửa spec | 2026-12-24 | Cỡ M, nửa trên, một lát. Thử lại trên bản sao với cột 280px từ 900px: e2e Todo cũ 290/290 xanh |
| GATE 1 | 2026-12-24 | Orchestrator duyệt spec theo quyền uỷ của chiến dịch. Chưa có câu trả lời nào của user cho 5 câu hỏi mở. Đang làm bước 2: canvas và bản kéo thử |
| 2 Design | 2026-12-24 | Bản kéo thử (riêng tư): https://claude.ai/artifact/Dn6YifXPiiXkGhqMMDDF4i. Canvas 20 khung (riêng tư): https://claude.ai/artifact/NyckB9qjF6vEsZHBAXgJdj. **Chờ user (GATE 2):** kéo thử, trả lời 5 câu hỏi mở, duyệt canvas và các chỗ lệch. Orchestrator khuyên: (1) chỗ bất kỳ; (2) 280px; (3) cạnh việc gốc, lệch xuống 48px (đổi so với đề xuất trong spec: chỗ trống lệch tới 736px ngang, 522px dọc); (4) có lối lấy lại, thêm AC-12; (5) giữ hai cột. Chỗ lệch: nút "Tự xếp chỗ" đổi thành "Xếp tự do"; thêm câu ở khay "Đã sang xếp tự do. Nắm dải tên của sticky để kéo."; AC-7 thêm điều kiện mép trên lệch ít nhất 48px. Bản thử không thử được lỗi, server chậm, hai tab |
| GATE 2 | 2026-12-24 | User duyệt sau bản kéo thử: "Chỗ bất kì, người dùng tự kéo ra nếu che", đồng ý 280px, "Đồng ý hết các câu dưới". Tức là: (1) chỗ bất kỳ, không đẩy sticky; (2) 280px từ 900px; (3) sticky con cạnh việc gốc, lệch xuống 48px; (4) có lối lấy lại; (5) giữ hai cột; duyệt canvas và cả ba chỗ lệch (chữ "Xếp tự do", câu ở khay, AC-7 lệch từ 48px). Kế: cập nhật AC và mục UI, rồi bước 3 |
