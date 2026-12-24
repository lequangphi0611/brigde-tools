# 159 — Tự đặt chỗ sticky trên bảng

- Trạng thái: done
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`)
- Cần UI: **có**
- Cỡ: **M**, nửa trên. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (M1b), `docs/product/tools/todo/vision.md` (quyết định 2026-12-23: "Nhiều lúc tôi muốn kéo sang chỗ dễ thấy"), ADR-0064 (`docs/architecture/adr/0064-todo-free-board.md`).

## User story
Là người có nhiều sticky trên bảng, tôi muốn kéo từng sticky tới chỗ mình muốn và nó ở yên đó, để việc cần chú ý nằm ở chỗ dễ thấy.

**Từ dùng trong spec.** *Lưới*: bảng như hiện nay, app tự xếp theo thứ tự. *Bảng tự do*: mỗi sticky nằm ở chỗ người dùng đặt. *Toạ độ*: chỗ của một sticky trên bảng tự do. *Màn hẹp*: cửa sổ dưới 900px.

**User chốt** (2026-12-24, sau bản kéo thử): "Chỗ bất kì, người dùng tự kéo ra nếu che". App không tự đẩy sticky nào.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này. Chưa biết họ mở trên laptop hay màn hình lớn.

1. **Vào từ đâu:** đang ở `/todo`, bảng dạng lưới, muốn đưa sticky "Dự án" ra chỗ dễ thấy.
2. **Kéo:** nắm dải tên của sticky, kéo, thả. Các sticky khác đứng yên (AC-1).
3. **Biết đã xong:** sticky nằm ở chỗ vừa thả, tải lại vẫn ở đó. Thanh trên có nút "Xếp gọn về lưới".
4. **Không dùng chuột:** bấm "Xếp tự do", rồi ⋯ của sticky, rồi "Dời trái", "Dời phải", "Dời lên", "Dời xuống" (AC-5).
5. **Dùng tiếp:** sticky con hiện ngay cạnh sticky chứa việc gốc, sticky mới gần góc trên trái phần đang nhìn. Che sticky khác thì tự kéo ra (AC-6).
6. **Bảng rối:** "Xếp gọn về lưới". Đổi ý thì "Về chỗ đã xếp" (AC-4). Lỡ kéo lúc đang ở lưới thì "Lấy lại cách xếp cũ" ở khay (AC-12).
7. **Lần đầu:** không có màn riêng. Bảng chưa kéo vẫn là lưới, chỉ thêm nút "Xếp tự do".
8. **Khi lỗi:** sticky về chỗ cũ, khay báo lỗi, kéo lại được (AC-9).

## Trả lời các câu phải chốt

| Câu | Trả lời | Bằng chứng | AC |
|---|---|---|---|
| Khi nào từ lưới sang tự do? | Lúc thả sticky đầu tiên, hoặc bấm "Xếp tự do". Các sticky còn lại giữ nguyên chỗ đang thấy. Web đo chỗ rồi gửi cả bảng trong một lệnh, vì server không biết chiều cao thẻ | `.grid` dùng `1fr`, thẻ cao theo nội dung (`StickyCard.module.css`). Đã thử: chỗ đo từ lưới đặt lại thành toạ độ thì mọi thẻ khớp | 1 |
| Sticky mới, sticky con mới? | Sticky con: cạnh sticky chứa việc gốc, bên phải, hết chỗ thì bên trái. Sticky mới: gần góc trên trái phần đang nhìn, đúng chỗ của form. Cả hai được đè sticky khác nhưng chừa dải tên. Công thức ở "Chọn chỗ" | Hiện nay cả hai đứng theo `position` (`add-sticky.ts`, `open-child-sticky.ts`) | 6 |
| Sticky cao lên đè sticky khác? | Được đè, không đẩy sticky nào. Mỗi sticky có trần chiều cao sẵn, tối đa 480px, nên phần đè có giới hạn | `max-height` ở `StickyCard.module.css` | 7 |
| Thứ tự chồng? | Sticky vừa chạm ở trên cùng, tới khi chạm sticky khác hoặc bấm chỗ trống của bảng. Còn lại: sticky đặt thấp hơn nằm trên, nên sticky cao hơn luôn ló phần mép trên để bấm. Hai mép trên lệch đủ chiều cao dải tên thì thấy trọn cả hai dải. Không lưu | Suy từ toạ độ, xem ADR-0064 | 7 |
| Cuộn, kéo ra mép? | Dọc: trang cuộn, bảng dài theo sticky thấp nhất. Ngang: chỉ vùng bảng cuộn. Không kéo được qua mép trái, mép trên hay mép phải của bảng. Muốn đi xa hơn màn đang thấy thì lăn chuột lúc đang kéo; không tự cuộn | `.page` rộng tối đa 1440px (`--content-max`) | 3, 8 |
| Cửa sổ nhỏ hơn lúc lưu? | Từ 900px: giữ toạ độ, cuộn ngang tới. Dưới 900px: dùng lưới có sẵn, toạ độ không đổi | Mốc 899px có sẵn ở `PageLayout.module.css` | 8 |
| Sticky đang ẩn, đã xoá, hoàn tác? | Đều giữ toạ độ và về đúng chỗ đó, có thể đè lên sticky vừa đặt vào đấy. Chưa từng có toạ độ thì server cấp | Ẩn chỉ là chuyện của web (158); xoá mềm giữ hàng (`set-sticky-deleted.ts`) | 10 |
| Xếp gọn có hoàn tác? Mất gì? | Có, kể cả sau khi tải lại, vì toạ độ không bị xoá. Đang ở lưới mà kéo thì cách xếp cũ bị thay, lấy lại được ở khay cho tới khi tải lại trang | Trạng thái bảng lưu riêng với toạ độ | 4, 12 |
| Hai tab, lưu lỗi? | Mỗi lần kéo chỉ ghi toạ độ sticky đó, lần lưu sau thắng. Tab cũ không ghi đè được cả bảng. Lỗi thì về chỗ cũ | Không dùng `place` (`board-writes.ts`): nó bỏ lệnh mới khi đang có lệnh gửi. Theo khuôn `tick-sender.ts` | 9 |
| Kéo có phá chọn chữ, sửa, bấm? | Không. Chỉ nắm được ở dải tên, ngoài các nút của dải; dưới 4px coi là bấm. Mất một thứ: không bôi đen được tên sticky bằng chuột | Vùng việc không gắn kéo | 2 |
| Cảm ứng? | Từ 900px: kéo ở dải tên, vuốt chỗ khác vẫn cuộn. Màn hẹp không kéo | `touch-action` chỉ đặt ở dải tên. **Cần thử trên máy thật** | 2 |
| Bàn phím, trình đọc màn hình? | Bốn nút dời, đọc toạ độ mới sau mỗi lần. Không dùng chế độ "phím mũi tên", vì trình đọc màn hình thường giữ phím đó | Dùng lại `ArrangeButton` (`TaskArrange.tsx`) và vùng `aria-live` của trang | 5 |
| Thứ tự Tab? | Theo thứ tự của lưới (`position`), không theo chỗ đang thấy: focus có thể nhảy xa. Chấp nhận ở story này (R7) | Thứ tự thẻ trong DOM không đổi khi kéo | 5 |
| Dải Hôm nay, "Từ: …", tiến độ? | Dải nằm trên bảng, không bị sticky che. Hai lối nhảy cuộn cả ngang lẫn dọc và đưa sticky đích lên trên cùng | `goToParentRow`, `goToSticky` (`focus.ts`) dựa vào focus và `scrollIntoView`. Đã thử: focus kéo vùng cuộn ngang tới nơi | 7, 8 |

## Acceptance criteria

Chữ trong ngoặc kép là chữ chốt, trừ chỗ ghi khác. Khung nhìn 1280×800 khi không ghi khác. "Chỗ" là góc trên trái so với bảng, sai số 1px. Dữ liệu gieo qua API thật của app fake; lỗi, trễ bằng `page.route`.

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
  Then bảng thành tự do từ lưới đang thấy như AC-1, cách xếp trước đó bị thay (lấy lại theo AC-12)

Scenario: AC-5 Chỉ bằng bàn phím
  Given bảng là lưới, chưa kéo lần nào
  When tới "Xếp tự do" bằng Tab rồi Enter
  Then không sticky nào đổi chỗ, nút thành "Xếp gọn về lưới" và giữ focus
  And khay ghi "Đã sang xếp tự do. Nắm dải tên của sticky để kéo." (role="status"); kéo từ lưới thì không có câu này
  When mở ⋯ của S
  Then có bốn nút theo thứ tự "Dời trái", "Dời phải", "Dời lên", "Dời xuống", xếp hai hàng, thay cho "Lên trước", "Xuống sau"
  When Enter ở "Dời phải"
  Then S sang phải 32px, focus ở lại nút, S còn trong khung nhìn, vùng aria-live ghi "S: cách mép trái {x}, cách mép trên {y}"; tải lại vẫn đúng
  And ở sát mép thì nút hướng đó aria-disabled
  When giữ Enter ở "Dời phải" lúc server trả lời chậm
  Then S đi liên tục, nút không bị khoá, chỗ cuối cùng được lưu
  And dời sticky không đổi thứ tự Tab

Scenario: AC-6 Sticky mới và sticky con mới
  Given bảng vừa chuyển từ lưới, S ở cột một, N ở cột hai cùng hàng, tên N dài hai dòng
  When mở sticky con từ một việc của S
  Then sticky con ở ngay bên phải S, thấp hơn mép trên của S ít nhất 48px, được đè lên N
  And con trỏ ở ô ghi nhanh của nó, không sticky nào đổi chỗ, tải lại vẫn ở đó
  And dải tên của S và của N thấy trọn
  When mở thêm hai sticky con từ hai việc khác của S, rồi bấm chỗ trống của bảng
  Then dải tên của S, của N và của cả ba sticky con đều thấy trọn
  When sticky chứa việc gốc ở cột cuối, bên phải không đủ 280px
  Then sticky con ở bên trái nó, cũng thấp hơn ít nhất 48px
  When bấm "Thêm sticky"
  Then form hiện trong khung nhìn, gần góc trên trái của phần đang thấy, không đẩy sticky nào, không che dải tên của sticky nào ở phía trên nó
  And form đứng yên khi bảng cập nhật từ tab khác
  When tạo xong
  Then sticky mới nằm đúng chỗ của form, con trỏ ở ô ghi nhanh; tải lại vẫn ở đó
  When sticky được tạo mà không kèm chỗ (tab khác đang hiện lưới cũ, gọi API)
  Then sticky đó vẫn có chỗ theo cùng công thức

Scenario: AC-7 Đè nhau
  Given S ở trên T, ghi thêm việc vào S cho tới khi S dài qua mép trên của T
  Then T không đổi chỗ; đang ghi ở S thì S nằm trên T
  When bấm vào T, hoặc Tab vào T
  Then T nằm trên S
  And hai mép trên lệch nhau từ chiều cao dải tên của S trở lên thì cả hai dải tên thấy trọn
      (dải một dòng: từ 48px; tên dài hoặc sticky con thì dải cao hơn)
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

Scenario: AC-12 Lấy lại cách xếp cũ
  Given bảng đã từng xếp tự do rồi "Xếp gọn về lưới"
  When kéo một sticky từ lưới và server đã lưu
  Then khay ghi "Đã xếp lại từ lưới." (role="status") kèm nút "Lấy lại cách xếp cũ"
  When bấm nút đó
  Then bảng tự do, mọi sticky về đúng chỗ của cách xếp cũ, câu ở khay mất, vùng aria-live ghi "Đã lấy lại cách xếp cũ."
  And tải lại trang vẫn như vậy
  And sticky tạo sau lần xếp cũ thì giữ chỗ đang đứng
  Given bảng chưa từng xếp tự do
  When kéo một sticky từ lưới
  Then khay không có câu này
  When tải lại trang, đổi kiểu bảng bằng nút ở thanh trên, hoặc khay có câu khác thay vào
  Then câu và nút mất, không còn lối lấy lại
  When lệnh thứ nhất (về lưới) lỗi
  Then bảng giữ cách xếp mới; khay báo lỗi, nút còn đó để bấm lại
  When lệnh thứ hai (sang tự do với chỗ cũ) lỗi
  Then bảng đang ở lưới; khay báo lỗi, nút còn đó; bấm lại thì về đúng cách xếp cũ
  When lệnh thứ hai bị từ chối vì tab khác vừa xếp tự do
  Then khay ghi "Bảng vừa đổi ở nơi khác. Hãy thử lại.", bảng cập nhật theo tab kia, nút mất
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-10, AC-12 | e2e | `159-todo-free-board.spec.ts` trong `e2e/specs/` |
| AC-6 (chọn chỗ), AC-7 (thứ tự chồng), AC-3 (chặn ở mép) | thêm unit web | test của hàm thuần cạnh `board-logic.ts` |
| AC-9, AC-12 (hàng lệnh dời, hai lệnh lấy lại) | thêm unit web | test của hàng lệnh, theo mẫu `tick-sender.test.ts` |
| AC-6, AC-10 (chỗ do server cấp, cùng bảng ca mẫu với web; mọi sticky còn trên bảng tự do đều có toạ độ) | thêm unit server | `child-sticky.test.ts`, `task-tree.random.test.ts` của `task-board` |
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

**Chọn chỗ.** Web và server dùng **cùng một công thức**, viết hai nơi vì web không import server (như cây việc), khoá bằng cùng bảng ca mẫu dưới đây. Web gửi kết quả qua `spot`; server chỉ tự tính khi thiếu.

Ký hiệu: `W` = 280, `G` = 16. `H(o)` = phần phải chừa trống tính từ mép trên của sticky `o` để thấy trọn dải tên. `R` = mép phải của bảng (AC-3).

1. **Điểm bắt đầu.**
   - *Sticky con của `S`:* `y = S.y + 48`. `x = S.x + W + G` nếu `x + W ≤ R`; không thì `S.x − W − G` nếu không âm; không thì `max(0, R − W)`.
   - *Form và sticky mới:* góc trên trái của phần bảng đang thấy. Tính một lần lúc mở form.
2. **Tránh che dải tên.** Sticky `o` vướng khi `|o.x − x| < W` và một trong hai: `o.y ≤ y < o.y + H(o)`, hoặc `y < o.y < y + H(mới)`. Còn sticky vướng thì đặt `y` = số lớn nhất của `o.y + H(o)` trong các sticky vướng, rồi xét lại. Chỉ đi xuống nên luôn dừng.

| `H` | Web | Server |
|---|---|---|
| Sticky đang hiện | `max(48, đáy dải tên đo được + 2)` | chủ đề 67, sticky con 90 |
| Cái sắp đặt | chủ đề 67, sticky con 90 | như bên trái |

Dải tên đo ở app thật, thẻ rộng 280px (Linux): chủ đề một dòng 43px, hai dòng 65px, bốn dòng 113px; sticky con tên một dòng 64px, hai dòng 88px. Cộng 2px vành. Tên cỡ "Dự án nội bộ của phòng" đã là hai dòng. Font trên Windows có thể xuống dòng khác, nên web phải đo.

Khác nhau ở server: không biết phần đang thấy và chiều cao thật, nên sticky chủ đề bắt đầu từ (0, 0), `R` là số lớn hơn giữa 576 và mép phải xa nhất. Tên chủ đề từ ba dòng trở lên có thể bị che một phần. Sticky không có `spot` không được tính là vướng.

| Ca mẫu (`R` = 961 nếu không ghi) | Kết quả |
|---|---|
| Sticky con của S(0,0); N(296,0) dải một dòng, `H` 48 | (296, 48) |
| Như trên, N dải hai dòng, `H` 67 | (296, 67) |
| Đã có sticky con (296,48) `H` 66, N `H` 48 | (296, 114) |
| Như trên, thêm M(296,142) `H` 48 ở hàng dưới | (296, 190) |
| S ở cột cuối (592,0), N(296,0) `H` 48 | (296, 48) |
| S(150,0), `R` = 581, hai bên đều không đủ | (301, 48) |
| Form, phần đang thấy từ (0,0), có S(0,0) `H` 48 | (0, 48) |
| Như trên, thêm sticky (0,48) và (0,142), `H` 48 | (0, 190) |
| Form, bảng trống | (0, 0) |

Đã chạy công thức với 20.000 bảng ngẫu nhiên, mỗi bảng đặt 30 sticky: không cặp nào che dải tên của nhau. Điều này đúng khi không có sticky nào vừa được chạm; sticky đang chạm nằm trên cùng và có thể che dải tên của sticky thấp hơn.

**Server cấp chỗ khi thiếu.** Một hàm idempotent chạy cuối transaction của: sang tự do, tạo sticky, mở sticky con, hoàn tác sticky, hoàn tác việc. Bảng tự do thì nó cấp toạ độ cho mọi sticky còn trên bảng đang thiếu, sticky chứa việc gốc trước, sticky con sau; không thiếu cái nào thì không ghi gì.

**Lấy lại cách xếp cũ (web).** Trước lần kéo đầu từ lưới, web giữ lại các `spot` đang có trong bảng; có ít nhất một cái thì hiện câu ở khay. Bấm nút thì gửi lần lượt hai lệnh có sẵn: `{ layout: "grid" }`, rồi `{ layout: "free", spots }` với các chỗ đã giữ. Đi qua cùng hàng với lệnh dời. Lệnh thứ nhất đã xong thì bấm lại chỉ gửi lệnh thứ hai.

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
- `spot: null` ở bảng tự do vẫn vẽ được: dùng công thức chọn chỗ với điểm bắt đầu (0, 0).

## Tác động domain
- **Thuật ngữ** (đã thêm vào `docs/domain/ubiquitous-language.md`): Kiểu bảng, Toạ độ. Không gọi toạ độ là "vị trí": từ đó đã là `position`.
- **Invariant** (ở `docs/domain/bounded-contexts/task-board.md`): bảng tự do thì mọi hàng `todo_sticky` còn trên bảng có toạ độ; kéo không đổi `position`, xếp thứ tự không đổi toạ độ.
- **Port:** `TaskBoardRepository` thêm đọc, ghi kiểu bảng và toạ độ. Không port mới, không event.
- **ADR:** 0064 (Accepted).

## UI
Canvas đã duyệt (2026-12-24, riêng tư): https://claude.ai/artifact/NyckB9qjF6vEsZHBAXgJdj. Bản kéo thử: https://claude.ai/artifact/Dn6YifXPiiXkGhqMMDDF4i. Không token mới.

- **Sticky ở bảng tự do:** vành 2px `--bg` quanh thẻ để tách các sticky đè nhau; không đổ bóng. Đang kéo thì viền `--ink`.
- **Vùng bảng:** đệm 4px, bù bằng lề âm, nên gốc toạ độ trùng góc của lưới và viền focus không bị cắt.
- **Dải tên:** con trỏ báo kéo được; dưới 900px thì không.
- **Hàng nút ⋯:** bốn nút dời thành nhóm hai hàng.
- **Loading, lỗi đọc bảng, bảng trống:** như 145.

| Chỗ | Chữ |
|---|---|
| Nút ở thanh trên: lưới chưa có cách xếp / lưới đã có cách xếp / tự do | "Xếp tự do" / "Về chỗ đã xếp" / "Xếp gọn về lưới" |
| Khay, sau "Xếp tự do" | "Đã sang xếp tự do. Nắm dải tên của sticky để kéo." |
| Nút dời | "Dời trái", "Dời phải", "Dời lên", "Dời xuống" |
| aria-live, sau khi dời | "{tên}: cách mép trái {x}, cách mép trên {y}" |
| Khay, dời lỗi | "Chưa dời được “{tên}”. Hãy thử lại." |
| Khay, nút kiểu bảng ở thanh trên lỗi | "Chưa đổi được kiểu xếp. Hãy thử lại." |
| Khay, bảng đổi ở tab khác | "Bảng vừa đổi ở nơi khác. Hãy thử lại." (câu sẵn có) |
| Khay, kéo thay cách xếp cũ | "Đã xếp lại từ lưới.", nút "Lấy lại cách xếp cũ" |
| aria-live, lấy lại xong | "Đã lấy lại cách xếp cũ." |
| Khay, lấy lại lỗi | "Chưa lấy lại được cách xếp cũ. Hãy thử lại." |

`data-testid` mới: `todo-board-scroll` (vùng cuộn ngang), `todo-board` (kèm `data-layout="grid|free"`), `todo-layout-toggle`, `todo-sticky-move-group`, `todo-sticky-move-left`, `todo-sticky-move-right`, `todo-sticky-move-up`, `todo-sticky-move-down`, `todo-layout-replaced` (câu ở khay), `todo-layout-restore`. Thuộc tính `data-dragging` trên `todo-sticky`. Đã tìm trong code và e2e: không testid nào trùng; `data-layout` có ở hai chỗ khác ngoài Todo, nên luôn tìm qua `todo-board`.

Dùng lại: `todo-board-error`, `todo-arrange-status`, `todo-sticky-up`, `todo-sticky-down`, `todo-sticky-form`, `todo-undo`.

## Kiểm tay sau khi có code

| # | Kiểm gì |
|---|---|
| T9 | Kéo bằng ngón tay trên màn cảm ứng (nếu user có) |
| T10 | Lăn chuột lúc đang kéo để đưa sticky xuống dưới màn đang thấy. Với touchpad: giữ nút và cuộn hai ngón cùng lúc có làm được không |
| T11 | Đi bằng Tab khi bảng đã xếp lại: focus nhảy xa có gây lạc không |

## Ngoài phạm vi
- Dây nối (160); kéo việc giữa các sticky; phóng to, thu nhỏ bảng; chọn cỡ, kéo dãn, xoay sticky.
- Kéo nhiều sticky một lúc, kéo cả nhánh theo việc gốc.
- Tự cuộn khi kéo sát mép; thứ tự Tab theo chỗ đang thấy.
- App tự đẩy hay tự tìm chỗ trống cho sticky; hít mép cho thẳng hàng.
- Hoàn tác từng lần kéo (trừ AC-12); nhiều cách xếp đã lưu; cách xếp riêng cho từng máy.

## Câu hỏi mở
Không còn. **User quyết** (2026-12-24, sau bản kéo thử):

| Quyết định | Hệ quả |
|---|---|
| Đặt sticky ở chỗ bất kỳ; che nhau thì người dùng tự kéo ra | App không đẩy, không tự tìm chỗ trống |
| Sticky rộng 280px từ 900px, cả ở lưới | Số cột không đổi; ở 1440 sticky từ 363px còn 280px |
| Sticky con ở cạnh sticky chứa việc gốc, lệch xuống 48px | Thường đè lên sticky bên cạnh; lệch nhiều hơn khi dải tên bên cạnh cao hơn 48px |
| Lỡ kéo khi đang ở lưới thì có lối lấy lại ở khay | AC-12; mất khi tải lại trang |
| Từ 640 tới 899px giữ hai cột | Khác chữ "một cột" ở lộ trình |

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R2 | Bảng rối hơn thay vì gọn hơn (vision G10; user từng chê bảng rối) | User đã kéo thử và chấp nhận; "Xếp gọn về lưới" không mất gì |
| R3 | Một cách xếp cho mọi máy: xếp trên màn lớn, mở laptop thì phải cuộn ngang | Chấp nhận, vì chưa biết user có dùng hai màn không. Vướng thật thì xét cách xếp theo máy |
| R4 | Hai thứ tự (lưới và chỗ đã xếp) có thể gây khó hiểu khi xếp gọn | Lưới về đúng như trước khi kéo |
| R5 | Rollback qua migration 0047 khôi phục DB lúc deploy, mất việc ghi sau đó | Bẫy đã ghi ở `docs/product/tools/todo/README.md` |
| R6 | Hai sticky có mép trên bằng nhau hoặc chênh vài px, chồng khít lên nhau: cái dưới gần như không còn chỗ bấm, kể cả sau khi bấm chỗ trống | Kéo cái trên ra, hoặc Tab tới cái dưới. Hiếm vì phải thả gần trùng |
| R7 | Thứ tự Tab theo lưới nên focus có thể nhảy xa trên bảng đã xếp lại | Focus tự cuộn tới và sticky lên trên cùng, nên vẫn thấy focus ở đâu. Xem lại khi dùng thử bàn phím (T11) |
| R8 | Lúc đang kéo bằng ngón tay thì không cuộn được trang; touchpad có thể cũng vậy | Kéo nhiều chặng. T9, T10 cho thấy vướng thì làm tự cuộn |
| R9 | Sticky vừa mở nằm trên cùng nên có thể che dải tên của sticky hàng dưới | Bấm chỗ trống là thấy lại; user chọn đè |

## Tương thích story sau
- **160:** dây nối đọc `spot` và đo chiều cao thẻ ở web; không vẽ ở màn hẹp hay ở lưới. Phải đo thời gian vẽ khi kéo: mỗi lần di chuột cả trang vẽ lại.
- **148:** sticky issue không có hàng `todo_sticky`; spec 148 quyết toạ độ của nó lưu ở đâu. Luật "mọi sticky có toạ độ" không áp cho nó; web đã vẽ được sticky có `spot: null`. 148 phải dùng tham chiếu có loại cho toạ độ (không chỉ một id số), vì `measureSpots` coi mọi `todo-sticky` là hàng `todo_sticky`.

## Cỡ và cách cắt
**M, nửa trên; làm một lát.** Một migration nhỏ, hai route mới, hai route thêm trường; web có kéo, hàng lệnh, đổi kiểu bảng, bốn nút dời, chọn chỗ, lối lấy lại. Ước 40–45 e2e.

Vượt M thì cắt AC-12 trước, sau khi hỏi user. Không cắt: bàn phím, "Về chỗ đã xếp", màn hẹp, hàng lệnh dời, hai tab.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Domain:** kiểu bảng, kiểm toạ độ, công thức chọn chỗ theo bảng ca mẫu (AC-6, 10, 11).
2. **Migration 0047 và repository:** cột, bảng, đọc và ghi; kiểm lại số migration trước khi merge.
3. **Application:** dời sticky, đổi kiểu bảng, hàm cấp chỗ cuối năm transaction; thêm vào test ngẫu nhiên của cây.
4. **HTTP:** hai route mới, trần 64 KB cho một route, trường `spot` tuỳ chọn, GET thêm trường (AC-11).
5. **Web, bề rộng 280px từ 900px:** chạy lại e2e 145–158, phải xanh hết.
6. **Web, hàng lệnh dời và đổi kiểu bảng** (hàm thuần và unit; AC-9).
7. **Web, bảng tự do:** vẽ theo toạ độ, ba nhãn của nút, màn hẹp, thứ tự chồng, mép phải (AC-4, 7, 8, 10).
8. **Web, kéo:** ngưỡng, Escape, bị cắt ngang, chặn mép, lăn chuột, lần kéo đầu (AC-1, 2, 3, 9).
9. **Web, bốn nút dời** (AC-5).
10. **Web, chọn chỗ** cho form, sticky mới và sticky con, cùng bảng ca mẫu với server (AC-6).
11. **Web, lối lấy lại cách xếp cũ** (AC-12).
12. **Docs:** hướng dẫn tool todo; `docs/architecture/design-tokens.md` thêm một dòng về cách dùng mới của token có sẵn (vành `--bg` quanh sticky ở bảng tự do, viền `--ink` khi đang kéo).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 11 AC, ADR-0064 nháp, 5 câu hỏi mở |
| 1b Tư vấn | 2026-12-24 | advisor (solution): khuyên giữ ADR-0064, sửa C1–C3, cắt phạm vi; quyết theo, giữ 5 câu cho user sau bản kéo thử |
| 1c Sửa spec | 2026-12-24 | Cỡ M, nửa trên, một lát. Thử lại trên bản sao với cột 280px từ 900px: e2e Todo cũ 290/290 xanh |
| GATE 1 | 2026-12-24 | Orchestrator duyệt spec theo quyền uỷ của chiến dịch. Chưa có câu trả lời nào của user cho 5 câu hỏi mở. Đang làm bước 2: canvas và bản kéo thử |
| 2 Design | 2026-12-24 | Bản kéo thử (riêng tư): https://claude.ai/artifact/Dn6YifXPiiXkGhqMMDDF4i. Canvas 20 khung (riêng tư): https://claude.ai/artifact/NyckB9qjF6vEsZHBAXgJdj. **Chờ user (GATE 2):** kéo thử, trả lời 5 câu hỏi mở, duyệt canvas và các chỗ lệch. Orchestrator khuyên: (1) chỗ bất kỳ; (2) 280px; (3) cạnh việc gốc, lệch xuống 48px (đổi so với đề xuất trong spec: chỗ trống lệch tới 736px ngang, 522px dọc); (4) có lối lấy lại, thêm AC-12; (5) giữ hai cột. Chỗ lệch: nút "Tự xếp chỗ" đổi thành "Xếp tự do"; thêm câu ở khay "Đã sang xếp tự do. Nắm dải tên của sticky để kéo."; AC-7 thêm điều kiện mép trên lệch ít nhất 48px. Bản thử không thử được lỗi, server chậm, hai tab |
| GATE 2 | 2026-12-24 | User duyệt sau bản kéo thử: "Chỗ bất kì, người dùng tự kéo ra nếu che", đồng ý 280px, "Đồng ý hết các câu dưới". Tức là: (1) chỗ bất kỳ, không đẩy sticky; (2) 280px từ 900px; (3) sticky con cạnh việc gốc, lệch xuống 48px; (4) có lối lấy lại; (5) giữ hai cột; duyệt canvas và cả ba chỗ lệch (chữ "Xếp tự do", câu ở khay, AC-7 lệch từ 48px). Kế: cập nhật AC và mục UI, rồi bước 3 |
| 2b Cập nhật spec | 2026-12-24 | 12 AC, đóng 5 câu hỏi mở, thêm mục UI, ADR-0064 Accepted. Đo dải tên ở app thật: một dòng 43px, cao nhất của sticky con 88px, nên AC-6 và AC-7 theo chiều cao dải thay vì luôn 48px |
| 1d Cập nhật AC | 2026-12-24 | 12 AC, không còn câu hỏi mở, ADR-0064 Accepted. Mốc 48px chỉ đúng với dải tên một dòng nên AC-6, AC-7 theo chiều cao dải thật. Orchestrator nhận, báo user ở GATE 3: câu "Chưa lấy lại được cách xếp cũ. Hãy thử lại."; form thêm sticky đứng gần góc trên trái phần đang nhìn và được đè (khác khung form trong canvas) |
| 1d, user xác nhận | 2026-12-24 | User: "Đồng ý, form thêm sticky được che sticky khác". AC-6 giữ nguyên; khung form trong canvas không còn là chuẩn cho chỗ đứng của form |
| 3 E2e nháp | 2026-12-24 | 53 test, orchestrator tự chạy: 53 đỏ vì thiếu route `layout` (40) và thiếu `todo-board` (13); phần sau cổng đầu chưa chạy lần nào. Đã commit, **chưa khoá. Chờ user (GATE 3):** duyệt danh sách test, câu "Chưa lấy lại được cách xếp cũ. Hãy thử lại.", và quyền sửa lỗi kỹ thuật của riêng file 159 rồi khoá lại như 157, 158 |
| GATE 3 | 2026-12-24 | User: "Đồng ý cả ba, khoá e2e rồi code đi". Khoá 53 e2e; duyệt câu "Chưa lấy lại được cách xếp cũ. Hãy thử lại."; được sửa lỗi kỹ thuật của riêng file 159 rồi khoá lại, báo từng chỗ |
| 4a Implement server | 2026-12-24 | Bước 1–4 xong (`40a5768`, `19de254`, `5258add`, `c3b487b`). Unit 8345 xanh, e2e Todo cũ 293 xanh. Test HTTP viết sau code, reviewer cần thử làm hỏng code xem test có đỏ. Kế: web bước 5–8, rồi 9–12 |
| 4b Implement web chính | 2026-12-24 | Bước 5–8 xong (`7a87922`, `ec20bd6`, `7f99d24`, `2169bbe`). E2e Todo cũ 290 xanh; 159: 42 xanh, 10 chờ bước 9–11, 1 test nghi sai |
| 4b Khoá lại | 2026-12-24 | AC-2 "Dải tên đang là form Đổi tên, màu": thêm bước đưa focus về ô tên trước Escape (form 146 chỉ nghe Escape khi focus ở trong form). Lỗi kỹ thuật, không đổi câu kiểm |
| 4b **Chờ user** | 2026-12-24 | (1) AC-9 "Hai tab": hàm `secondTab` đòi ít nhất 2 kết nối đẩy, app dùng chung một kết nối cho mọi tab (SharedWorker) nên chỉ có 1; 146a, 146b, 147 cũng chỉ đòi có kết nối. Đề xuất hạ còn 1; là đổi điều kiện kiểm nên ngoài quyền đã cho, chưa sửa. (2) Câu báo khi nút xếp gọn, về chỗ đã xếp, xếp tự do bị lỗi: spec chưa có; đề xuất "Chưa đổi được kiểu xếp. Hãy thử lại." |
| 4b User duyệt | 2026-12-24 | Hạ số kết nối ở AC-9 "Hai tab" từ 2 xuống 1, đã khoá lại; duyệt câu báo khi đổi kiểu xếp lỗi |
| 4c Implement web còn lại | 2026-12-24 | Bước 9–12 xong (`dd57aac`, `d34ccb1`, `3c47968`, `5fef4f6`, `b796b3c`, `745431b`) |
| 6 Review | 2026-12-24 | reviewer: đạt, không must-fix; advisor (review): không mục chặn. Sửa S1–S3, N1–N7 và test so hai công thức (`670b74c`, `aef4f28`). Chấp nhận: kéo rồi xoá ngay lúc lần kéo chưa lưu, "Hoàn tác" đưa về chỗ của lần kéo trước. Migration 0047 trùng số với nhánh PR #47: PR sau đánh số lại |
| 5 Verify | 2026-12-24 | Typecheck sạch, unit 8444 xanh, e2e 1124 test chạy đủ (chia ba; file ghi cứng cổng 4317 chạy lại ở cấu hình chuẩn). Mọi e2e Todo xanh. Đỏ ngẫu nhiên: 092 (Worklog), mỗi lần một test; đang so với bản trước 159 |
| 5b Dùng thử | 2026-12-24 | Vai thành viên ít rành máy: xong cả 5 việc, không kẹt. Vướng, chờ user chọn: (1) ở lưới lỡ kéo rồi tải lại thì mất cách xếp cũ; (2) sticky bị che kín không có dấu hiệu gì; (3) form và sticky con hiện đè dù còn chỗ trống; (4) ⋯ của việc mở trong khung cuộn nhỏ ở cửa sổ thấp (có từ 146) |
| 6b Có gì mới | 2026-12-24 | Có note, ba mục (agent `whats-new-writer`), test nháp xanh |
| 5 Verify, 092 | 2026-12-24 | So 8 lượt cùng tải: bản trước 159 đỏ 1/144, bản 159 đỏ 1/144, cùng test AC-5. Lỗi ngẫu nhiên có sẵn, không do 159 |
| Đóng | 2026-12-24 | Story done theo quyền uỷ. Chưa có PR; còn kiểm tay T9–T11 trên máy thật và 4 chỗ vướng từ dùng thử |
| Sau merge: CI đỏ | 2026-12-24 | AC-7 "Mép trên lệch…" đỏ ở CI: `apiFree` đặt sticky dưới ở y = 48, font rộng (DejaVu Sans) làm dải tên cao hơn 48px. Vá, user duyệt và khoá lại 2026-12-24: đặt tạm ở (400, 0), mở bảng, `gap = Math.ceil(await clearance(big))`, `apiSpotPut(t, 0, gap)`, tải lại, thay 48 còn lại bằng `gap`. Đã thử trên bản sao với Inter, DejaVu Sans, Liberation Sans: xanh 5/5 mỗi font. Không đổi hành vi hay điều kiện kiểm |
