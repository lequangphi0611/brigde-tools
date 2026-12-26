# 150a — Cờ Quan trọng và hạn cho việc gõ tay

- Trạng thái: done
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`)
- Cần UI: **có**
- Cỡ: **M**. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (M3, K2), `docs/product/tools/todo/vision.md` (mục 5.1, 5.4), `docs/features/147-todo-today-strip/spec.md` ("Tương thích story sau"), `docs/domain/bounded-contexts/task-board.md`. User tách 150 và chốt làm 150a trước K1 ngày 2026-12-24.

## User story
Là người có nhiều việc trên bảng, tôi muốn đánh dấu việc nào quan trọng và việc nào có hạn, để lúc chọn việc nhìn ra ngay việc cần làm trước, mà ghi một việc mới vẫn chỉ cần gõ tên rồi Enter.

**Từ dùng trong spec.** *Cờ*: dấu Quan trọng. *Hạn*: một ngày, không có giờ. *Dòng thường*: dòng việc không có cờ, không có hạn. "Ngày" luôn là ngày giờ VN theo đồng hồ của server.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** đang ở `/todo`, vừa ghi xong một loạt việc, hoặc sáng đang chọn việc cho hôm nay.
2. **Đánh dấu:** ⋯ của việc → "Đánh dấu Quan trọng". Biết đã xong: dưới tên việc có chữ "Quan trọng" (AC-1).
3. **Đặt hạn:** ⋯ → "Đặt hạn" → nhập ngày → đọc lại thứ và ngày bằng chữ → Enter. Biết đã xong: dưới tên việc có "Hạn Thứ Sáu 04/12" (AC-2).
4. **Dùng:** nhìn sticky thấy việc quan trọng, việc hạn hôm nay, việc quá hạn bằng chữ (AC-3). Việc đã chọn cho hôm nay cũng có các chữ đó ở dải (AC-10).
5. **Đổi ý:** "Bỏ Quan trọng"; "Đổi hạn" rồi "Bỏ hạn" (AC-1, AC-5).
6. **Lần đầu:** không có màn riêng hay lời dẫn. Bảng cũ trông y như trước, chỉ thêm hai nút trong ⋯ (AC-6).
7. **Khi lỗi:** cờ về như trước và khay báo; hạn thì ô nhập còn mở, ngày vừa nhập còn nguyên, bấm Lưu lại được (AC-11).

## Hiện trạng (đã kiểm 2026-12-24)

| Điều | Bằng chứng | Hệ quả cho 150a |
|---|---|---|
| Chuỗi migration phải liền số, trùng số thì ném lỗi | `assertContiguous` ở `apps/app/src/shared/infrastructure/sqlite/migration-file-names.ts` | Không "nhảy số" để tránh PR khác được. Số của story là **0051** (lúc phân tích là 0048, đổi sau khi gộp `main`) |
| Nhánh của PR #47 đã gộp `main` và đổi sang **0048–0050** (không còn 0047–0049) | `git fetch`, `git ls-tree` nhánh `origin/claude/brave-ptolemy-oejcix` | Trùng số 0048. PR merge trước giữ số; xem "Migration" |
| Mọi route của việc trả thẳng hàng `todo_task` | `apps/app/src/tools/todo/http/todo-api.ts` (`taskDtoOf`) | Để cờ, hạn ngoài việc thì không route cũ nào phải đổi |
| Hàm vá bảng ở web giữ các trường khác của bảng | `board-logic.ts`, `today-logic.ts` của feature `board` | Thêm một trường cấp bảng không bị mất khi vá |
| Ô `type="date"` của Chromium có **4** điểm dừng Tab; Enter, Escape vẫn tới trang; ngày chưa đủ thì `value` rỗng và `validity.badInput` là `true`; đang gõ năm thì `value` đi qua `0002-12-03` | đã chạy thử bằng Playwright | Không đặt ô ngày trong hàng nút ⋯; chỉ kiểm lúc Lưu |
| Ô ngày hiện theo ngôn ngữ của trình duyệt: gõ `03122026` ra ngày 12/03 khi trình duyệt để tiếng Anh | như trên | Phải viết lại ngày bằng chữ cạnh ô. E2e điền bằng `fill("YYYY-MM-DD")` |
| E2e đã khoá đi bằng Tab từ ⋯ tới nút, tối đa 10 lần | xem "E2e đã khoá" | Thêm hai nút là an toàn; đặt ô ngày vào hàng nút thì đỏ |

## Acceptance criteria

Chữ trong ngoặc kép là đề xuất, designer chốt rồi AC cập nhật theo. Dữ liệu gieo qua API thật của app fake; giờ bằng `harness.setClock`. Hôm nay là Thứ Ba 01/12/2026 trừ khi nói khác.

```gherkin
Scenario: AC-1 Đánh dấu và bỏ Quan trọng
  Given sticky có A, B, C chưa xong
  When mở ⋯ của B rồi bấm "Đánh dấu Quan trọng" (chuột, hoặc chỉ bằng bàn phím)
  Then dưới tên B có chữ "Quan trọng", đọc được bằng trình đọc màn hình trong dòng của B
  And menu còn mở, focus ở mục đó, mục nay là "Bỏ Quan trọng"
  And vùng aria-live ghi "Đã đánh dấu “B” là Quan trọng"
  And thứ tự A, B, C không đổi; tải lại trang vẫn đúng
  And menu đứng yên khi chữ hiện ra hay mất đi; ở 1280×800 chữ "Quan trọng" còn trong tầm nhìn sau khi bấm
  When bấm "Bỏ Quan trọng"
  Then chữ mất, dòng B trở lại như dòng thường, vùng aria-live ghi "Đã bỏ Quan trọng của “B”"

Scenario: AC-2 Đặt hạn
  Given việc A chưa có hạn
  When mở ⋯ của A rồi bấm "Đặt hạn"
  Then menu đóng, ô nhập ngày hiện trong dòng việc, dưới tên A, và nhận focus; dưới ô có câu "Nhập hạn rồi nhấn Enter"; có "Lưu", "Huỷ", không có "Bỏ hạn"
  When nhập ngày 04/12/2026
  Then dưới ô có chữ "Thứ Sáu 04/12/2026" thay cho câu đó, các nút không đổi chỗ
  When nhấn Enter trong ô, hoặc bấm "Lưu"
  Then ô đóng, dưới tên A có "Hạn Thứ Sáu 04/12", focus ở ⋯ của A, vùng aria-live ghi "Hạn của “A”: Thứ Sáu 04/12/2026"
  And tải lại trang vẫn đúng, thứ tự việc không đổi
  And làm được từ đầu tới cuối chỉ bằng bàn phím
  When mở lại rồi Escape, hoặc bấm "Huỷ"
  Then không gửi gì, hạn như cũ, focus ở ⋯ của A

Scenario: AC-3 Chữ của hạn theo ngày
  Given các việc có hạn 28/11, 30/11, 01/12, 02/12, 04/12/2026 và 05/01/2027
  When mở bảng
  Then lần lượt ghi "Quá hạn 3 ngày", "Quá hạn 1 ngày", "Hạn hôm nay", "Hạn ngày mai", "Hạn Thứ Sáu 04/12", "Hạn Thứ Ba 05/01/2027" (chỉ ghi năm khi khác năm nay)
  And việc quá hạn khác việc còn hạn bằng chữ và một dấu không phải màu; title của chữ quá hạn là ngày đầy đủ "Thứ Bảy 28/11/2026"
  And việc vừa có cờ vừa có hạn thì hiện cả hai, cờ trước

Scenario: AC-4 Ngày không hợp lệ
  Given ô nhập hạn đang mở
  When bấm "Lưu" lúc ô trống hoặc ngày mới nhập một phần
  Then không gửi gì, dưới ô ghi "Hãy nhập đủ ngày, tháng, năm." (role="alert"), focus ở ô
  When ngày trước 01/01/2000 hoặc sau 31/12/2099 (ví dụ năm 0026)
  Then không gửi gì, ghi "Năm phải từ 2000 đến 2099."; dưới ô không có ngày đọc lại
  And đang gõ dở thì chưa báo lỗi; sửa ô thì câu lỗi mất
  When ngày hợp lệ nhưng đã qua, ví dụ 28/11/2026
  Then dưới ô ghi "Thứ Bảy 28/11/2026, đã qua 3 ngày"; vẫn lưu được và hiện "Quá hạn 3 ngày"

Scenario: AC-5 Đổi hạn và bỏ hạn
  Given A có hạn 04/12
  When mở ⋯ của A
  Then nút là "Đổi hạn"; bấm thì ô đang có 04/12/2026, có thêm "Bỏ hạn"
  When lưu với ngày 07/12
  Then hiện "Hạn Thứ Hai 07/12"
  When mở lại rồi bấm "Bỏ hạn"
  Then hạn mất, cờ (nếu có) còn nguyên, focus ở ⋯ của A, vùng aria-live ghi "Đã bỏ hạn của “A”"
  And xoá trắng ô rồi "Lưu" là lỗi ở AC-4, không phải bỏ hạn

Scenario: AC-6 Ghi nhanh và dòng thường không đổi
  When ghi năm việc liên tiếp bằng tên và Enter, rồi dán ba dòng
  Then không có câu hỏi hay ô nào thêm; tên như "mai nộp phiếu" hay "! gấp" lưu nguyên văn, không tự thành hạn hay cờ
  And việc mới không có cờ, không có hạn
  And dòng thường không có phần tử nào của cờ và hạn, cao đúng như trước story này
  And dòng "Đang lưu", "Chưa lưu" không có ⋯ nên chưa đặt được

Scenario: AC-7 Qua nửa đêm
  Given trang mở lúc 23:50 ngày 01/12; A có hạn 01/12, B có hạn 02/12
  When đồng hồ server sang 00:01 ngày 02/12 và trang đọc lại bảng (trong khoảng 60 giây, hoặc ngay khi tab hiện lại)
  Then A từ "Hạn hôm nay" thành "Quá hạn 1 ngày", B từ "Hạn ngày mai" thành "Hạn hôm nay"
  And ô nhập hạn đang mở thì còn mở, ngày vừa nhập còn nguyên
  And lưu hạn trước lần đọc lại đó thì ghi đúng ngày đã nhập
  And chữ đúng theo ngày của server dù trình duyệt đặt múi giờ khác

Scenario: AC-8 Việc đã xong
  Given A có cờ và quá hạn 2 ngày
  When tick A
  Then A sang phần đã xong, không hiện cờ hay hạn; ⋯ của A không có nút cờ và nút hạn
  When bỏ tick
  Then cờ và "Quá hạn 2 ngày" hiện lại ngay
  Given trang này đang mở ô nhập hạn của A, tab khác vừa tick A
  When bấm "Lưu"
  Then không ghi gì, ô còn mở, dưới ô ghi "Việc này đã xong. Bỏ tick rồi đặt hạn."
  And đánh dấu cờ trong tình huống đó thì khay ghi "Việc này đã xong. Bỏ tick rồi đánh dấu."

Scenario: AC-9 Xoá, hoàn tác, chuyển sticky, việc nhiều tầng
  Given A có cờ và hạn
  When xoá A rồi "Hoàn tác"; xoá sticky chứa A rồi "Hoàn tác"; chuyển A sang sticky khác; đổi tên A
  Then sau mỗi lần A vẫn đủ cờ và hạn
  Given P là việc gốc có hạn hôm qua, việc con K không có hạn
  Then P ghi "Quá hạn 1 ngày" ở dòng của nó; K và dải tên sticky con không có gì thêm
  And đặt cờ, hạn cho K không đổi P; đặt được cho P dù P đang khoá tick
  When K xong rồi P xong, sau đó K bị bỏ tick nên P tự mở lại
  Then P hiện lại cờ và hạn cũ

Scenario: AC-10 Dải Hôm nay
  Given dải có A (cờ, hạn hôm nay), B (quá hạn 2 ngày) và C (không cờ, không hạn)
  Then A ghi "Quan trọng" và "Hạn hôm nay", B ghi "Quá hạn 2 ngày", cùng chữ với sticky; C không có gì thêm
  When đánh dấu, đổi hạn hoặc bỏ hạn ở sticky
  Then dải đổi theo cùng lúc; thứ tự trong dải không đổi
  And mục đã xong không hiện cờ, hạn; ⋯ trong dải không có nút cờ hay hạn
  And danh sách việc hôm trước không hiện cờ, hạn
  And dải trống cao như trước

Scenario: AC-11 Lỗi ghi và server chậm
  Given server trả lời chậm
  When bấm "Đánh dấu Quan trọng"
  Then chữ hiện ngay; các nút sắp xếp, Hôm nay và cờ báo bận (aria-disabled, giữ focus), bấm thêm bị bỏ qua
  When lệnh lỗi (500, mất mạng, quá 15 giây)
  Then cờ về như trước, kể cả khi không tải lại được bảng, khay ghi "Chưa cập nhật được “A”. Hãy thử lại."
  When lưu hạn mà server chậm
  Then "Lưu" thành "Đang lưu…", bấm thêm không gửi lần hai; bấm "Bỏ hạn" cũng vậy, cả ba nút khoá
  When lưu hoặc bỏ hạn bị lỗi
  Then ô còn mở, ngày vừa nhập còn nguyên, dưới ô ghi "Chưa lưu được hạn. Hãy thử lại." (role="alert")
  And server đã ghi nhưng câu trả lời bị mất: cờ thì đọc lại bảng thấy đúng là xong, không câu lỗi; hạn thì bấm Lưu lần nữa cho đúng kết quả

Scenario: AC-12 Hai tab
  Given cùng người mở "/todo" ở hai tab
  When tab 1 đánh dấu, đặt hạn, bỏ hạn cho A
  Then tab 2 hiện theo từng bước mà không tải lại trang
  When tab 1 đặt cờ và tab 2 đặt hạn cho A cùng lúc
  Then A có cả hai, không lệnh nào ghi đè lệnh kia
  When tab 1 đang mở ô nhập hạn của A, tab 2 xoá A, rồi tab 1 bấm "Lưu"
  Then ô và dòng mất, khay ghi "Việc này không còn trên bảng."
  When tab 1 đang mở ô nhập hạn của A, tab 2 đổi hạn của A
  Then ô ở tab 1 giữ ngày đang nhập

Scenario: AC-13 Ô nhập hạn không mất lặng lẽ
  Given ô nhập hạn của K (việc con cuối cùng chưa xong) đang mở, tab khác tick K rồi tick việc gốc P
  Then sticky con còn hiện, ô còn nguyên
  When bấm "Huỷ" rồi rời sticky
  Then sticky con ẩn như luật 158
  And bấm ra chỗ khác, mở ⋯ của dòng khác, hay bảng đọc lại không đóng ô
  And mỗi dòng mỗi lúc chỉ mở một ô: ô sửa tên hoặc ô nhập hạn; bấm tên lúc ô hạn đang mở không mở ô sửa tên
  And lúc ô hạn đang mở thì chữ hạn cũ tạm ẩn, cờ vẫn hiện

Scenario: AC-14 Màn hẹp, tên dài, tiếng Nhật
  Given việc tên 200 ký tự liền, việc tên tiếng Nhật, việc có URL; cả ba có cờ và quá hạn, cả ba nằm trong dải
  When khung nhìn rộng 1280, 720 và 375, lần lượt mở ⋯ và ô nhập hạn
  Then trang, sticky và dải không cuộn ngang; chữ, nút, ô ngày không tràn khỏi sticky
  And mở ô nhập hạn ở dòng cuối vùng cuộn thì ô và nút "Lưu" cuộn vào tầm nhìn
  And bấm vào chữ cờ hay hạn không mở ô sửa tên; link trong tên vẫn bấm được

Scenario: AC-15 Luật API và riêng tư
  Then hai route ghi mới là "self", tool "todo"; thiếu JSON → 415
  And thân lạ, thừa trường, kind khác "task", ngày sai dạng, không có thật (30/02) hoặc ngoài 2000–2099 → 400
  And việc của người khác, không tồn tại, đã xoá, thuộc sticky đã xoá hoặc nhánh đã xoá → cùng một thân 404 "task_not_found"
  And việc đã xong mà lệnh làm đổi giá trị → 409 "task_done", không ghi gì; lệnh trùng giá trị đang có → 200, không ghi gì
  And đánh dấu lại việc đang có cờ không đổi mốc đánh dấu; bỏ rồi đánh dấu lại thì lấy mốc mới
  And GET bảng chỉ có tín hiệu của chính người gọi, của việc có trong câu trả lời, và còn ít nhất một giá trị
  And không dòng log nào chứa tên việc hay hạn

Scenario: AC-16 Dữ liệu
  Given DB ở phiên bản ngay trước migration mới, có sticky, việc, mục Hôm nay
  When chạy migration mới
  Then các bảng cũ không đổi, bảng tín hiệu rỗng: không việc nào tự có cờ hay hạn
  And cột id tham chiếu nhận được chuỗi id của issue; đánh dấu việc 12 thì đọc thẳng cột đó ra đúng "12"
  And tick, xoá, chuyển việc không đổi hàng tín hiệu nào
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-14 | e2e | `e2e/specs/150a-todo-important-due.spec.ts` |
| AC-3, AC-4, AC-7 (chữ của hạn, số ngày, kiểm ngày) | thêm unit web | test hàm thuần mới của feature `board` |
| AC-10, AC-11, AC-12 (vá bảng, đọc lại khi mất câu trả lời) | thêm unit web | `board-writes.test.ts`, `today-logic.test.ts` |
| AC-8, AC-9 (việc xong thì từ chối; xoá, hoàn tác, chuyển, mở lại lan lên) | thêm unit server, SQLite `:memory:` | test use case của context `task-board` |
| AC-15 | unit; riêng tư hai tài khoản thêm một e2e | `apps/app/src/tools/todo/http/todo-api.test.ts`, `apps/app/src/server/todo-api.test.ts` |
| AC-16 | unit | `migrations.test.ts`, test repository mới |

## E2e đã khoá: rà và thử

> Số đo dưới đây lấy trên **hàng nút cũ**. Từ 162, ⋯ mở menu nổi: ràng buộc về chỗ của nút đọc theo mục "E2e đã khoá" của spec 162; bằng chứng là `pnpm verify` cuối story.

**Kết luận: không phải re-lock dòng nào**, nếu giữ các ràng buộc dưới. Đã thử trên một bản sao của repo (không đụng cây làm việc), sửa giả giao diện rồi chạy đủ 343 test của 145, 146a, 146b, 147, 155, 157, 158, 159:

| Sửa giả | Kết quả |
|---|---|
| Hàng nút ⋯ thêm một hàng có hai nút, đứng trước "Sửa tên" | 343 xanh |
| Như trên, nhưng ô ngày, "Lưu hạn", "Bỏ hạn" nằm ngay trong hàng nút | **2 đỏ**: 146a AC-5 (dòng 498) và 146b AC-17 (dòng 394), vì quá 10 lần Tab |
| Hai nút, và **mọi** dòng việc cao thêm khoảng 20px | 343 xanh |

Phép thử chỉ đo chỗ của nút và chiều cao dòng, chưa thử mục trong dải Hôm nay cao thêm; dữ liệu của các test đó không có cờ hay hạn nên mục của chúng không đổi. `pnpm verify` cuối story mới là bằng chứng.

| Test (dòng) | Ràng buộc cho designer |
|---|---|
| 145 AC-13 (904, 910), 146b AC-13, AC-27, AC-28, 155 (cả ba), 159 AC-7 (948–994) | Các test này đo dòng việc trong khung nhìn. Dòng cao thêm 20px vẫn xanh, nhưng spec này chặt hơn (AC-6): dòng thường cao đúng như bây giờ, không chừa chỗ, không nút "đặt hạn" hiện sẵn |
| 146a AC-1, AC-5; 146b AC-17; 147 AC-1; 157 AC-1 (`tabTo`, tối đa 10 lần Tab từ ⋯) | Hàng nút thêm **đúng hai** nút. Từ ⋯ tới "Xoá" đang là 6 lần, thành 8. Không đặt ô ngày, "Lưu", "Bỏ hạn" vào hàng nút |
| 146b AC-12 (334–336) | Không thêm điểm dừng Tab giữa ô tick và link trong tên. Chữ cờ, hạn không nhận focus |
| 147 AC-2 (377–390), 147 AC-5 (557–566) | Dải trống không đổi chiều cao; câu lỗi tick vẫn nằm giữa mục bị lỗi và mục kế |
| 147 AC-15, 157 AC-18, 158 AC-11 (đo tràn ở 1280, 720, 375, có mở ⋯) | Nút mới xuống dòng được. Chữ ẩn cho trình đọc màn hình dùng lớp `sr-only`, vì riêng bản đo của 147 không bỏ qua phần tử nào rộng hơn 1px |
| Mọi file: `getByText(tên, { exact: true })` | Chữ cờ và hạn là phần tử riêng, không nằm trong phần tử chứa tên |
| Mọi file: `todo-task`, `todo-task-action-row`, `todo-today-item` được đếm trên cả trang | Testid mới không trùng các tên này |
| 146a AC-5 (506–521), 158 AC-1 | Ô nhập hạn và câu lỗi nằm trong dòng việc, không nằm phía trên ô ghi nhanh |
| 146b AC-17 (`announced`, đếm đúng 1) | Dùng lại vùng `aria-live` đang có; không bọc chữ cờ, hạn trong `aria-live` |

**Unit (không khoá) phải sửa kỳ vọng:** bảng route ở `apps/app/src/tools/todo/http/todo-api.test.ts` (dòng 87), thân GET bảng ở cùng file, danh sách route ở `apps/app/src/server/todo-api.test.ts`, `user_version` ở `apps/app/src/cli/user/run-user.test.ts` (186, 190).

**Không do story này:** nhánh PR #47 ghi rằng 159 AC-7 "Mép trên lệch đủ một dải tên…" đỏ ở CI của `main` và PR #49. Ở máy này test đó xanh. Nên xử lý trước khi dùng CI của 150a làm bằng chứng.

## Thiết kế kỹ thuật (đề xuất)

### Dữ liệu: bảng riêng theo tham chiếu
Bảng `todo_signal`: `user_id`, `kind`, `ref_id TEXT`, `important_at TEXT` (ISO UTC, `NULL` = không quan trọng), `due TEXT` (`YYYY-MM-DD`, `NULL` = không hạn); khoá chính `(user_id, kind, ref_id)`; `STRICT, WITHOUT ROWID`. Cùng kiểu với `todo_today_item`: không khoá ngoại, không `CHECK` trên `kind`, luôn ghi và tìm bằng `String(id)`.

- **Hàng chỉ có khi người dùng đặt.** Bỏ cả hai thì hàng ở lại với hai `NULL`; GET bỏ qua hàng đó.
- **`important_at` là mốc thời gian, không phải 0/1:** 151 cần biết "để lâu nhất", mà issue không có mốc nào khác trong dữ liệu của Todo.
- **`due` là ngày, không phải thời điểm:** không lệch khi đổi múi giờ, so sánh được bằng chuỗi.
- Xoá, chuyển, tick, đổi tên không chạm bảng này nên AC-9 đúng mà không cần code riêng.

| Phương án khác | Được | Mất | Kết luận |
|---|---|---|---|
| Hai cột `important_at`, `due` ở `todo_task`, 150b tạo bảng riêng cho issue | Đọc một bảng, ít code hơn ở 150a | Hai nơi lưu cùng một thứ; 151, 152 đọc hai nơi; mọi route trả việc phải mang thêm trường | Đáng cân nhắc nếu K1 làm bỏ hẳn 148–150b |
| Hai cột ở `todo_task`, API vẫn theo `{ kind, id }` | Hợp đồng web giống phương án chọn, ít code phần lưu; tiền lệ ở ADR-0063 | Dữ liệu chưa chừa chỗ cho issue (user yêu cầu cả dữ liệu lẫn API); có issue thì phải thêm bảng hoặc chuyển dữ liệu | Không, trừ khi bỏ hẳn nhánh issue trước lúc code |
| Bảng riêng, một hàng mỗi loại tín hiệu | Thêm loại mới không cần migration | Không có loại nào sắp tới; đọc và ghép phức tạp hơn | Không |
| Cờ 0/1 | Gọn | 151 không tính được "đã 12 ngày" cho issue | Không |

### API

| Route | Thân → kết quả |
|---|---|
| `GET /api/todo/board` | thêm `signals: [{ item: { kind, id }, important: boolean, due: "YYYY-MM-DD" \| null }]` |
| `PUT /api/todo/signals/important` | `{ item: { kind, id }, important }` → `{ ok: true }`; `400`, `404 task_not_found`, `409 task_done` |
| `PUT /api/todo/signals/due` | `{ item: { kind, id }, due }`, `null` = bỏ hạn → như trên |

- **Hai route, mỗi route một giá trị**, để hai tab đặt hai thứ khác nhau không ghi đè nhau (AC-12). *Khác:* một route nhận cả hai → bớt một route, nhưng tab cũ xoá mất giá trị tab kia vừa đặt.
- **`signals` ở cấp bảng, không ở từng việc.** 150a chỉ cam kết dạng phần tử `{ item, important, due }`; tín hiệu của issue trả ở đâu do 150b chọn (lộ trình đã tách endpoint issue khỏi endpoint bảng). Các route trả việc không đổi. *Khác:* thêm trường vào việc → web khỏi ghép, nhưng issue không nằm trong `stickies`.
- Thay cho ghi chú ở spec 146 ("150: thêm vào `PATCH /api/todo/tasks/:id`"): đường đó không dùng được cho issue.
- Lệnh không mang `day`: hạn là ngày cụ thể người dùng đã đọc lại, đúng dù đã qua nửa đêm.
- Thứ tự kiểm: dạng thân, ngày → việc còn trên bảng → giá trị trùng thì xong → việc đã xong thì từ chối → ghi.

### Vì sao việc đã xong thì không sửa được
152 đếm "việc quan trọng không hạn đã xong mỗi tuần" từ `done_at` và hai giá trị này. Luật này chặn việc sửa cờ hay hạn làm đổi số của tuần cũ mà không ai để ý. Nó không giữ số cố định tuyệt đối: bỏ tick (kể cả việc gốc tự mở lại) vẫn xoá `done_at` như luật sẵn có.

Luật nằm ở use case, nhánh `kind: "task"`; không đặt trong `PrioritySignal`, repository hay DB.

### Migration
- File là `0051-todo-signal.sql`, chỉ thêm bảng. `main` đã có 0048–0050 của catchup (PR #51, 2026-12-25), nên không còn trùng số.
- Trước merge vẫn `git fetch` rồi xem lại thư mục migration: nhánh khác có thể lấy 0051 trước. Runner bỏ qua mọi số `<= user_version` mà không so tên file.

### Web
- Hàm thuần mới tính chữ của hạn từ `board.today.day` và `due`, dùng lại `dayLabel`; không đọc đồng hồ trình duyệt, không hẹn giờ nửa đêm.
- Cờ đi qua `place()` và `arrangeStore` như lệnh Hôm nay: hiện ngay, lỗi thì tự về, mất câu trả lời thì đọc lại.
- Hạn theo mẫu `renameTask`: chờ server rồi mới đóng ô.
- **Ô nhập hạn dùng chung map `editing` của `StickyCard`** với ô sửa tên, thêm loại ô. Nhờ vậy có sẵn: tính vào `writing` (sticky con không ẩn mất ô, bẫy ở hướng dẫn tool), giữ dòng khi bảng không còn trả nó (`holdEditing`), trả focus về ⋯.
- Ô ngày là `<input type="date">` như `DayBar` của Worklog, thêm `min`, `max`. Lỗi chỉ xét lúc Lưu, bằng `value` và `validity.badInput`.

### Để dành cho story sau
- **150b:** mở `kind: "issue"` với id chuỗi ở API và kiểu tham chiếu. `GetBoard` lọc tín hiệu theo việc trên bảng: chỉ được lọc `kind: "task"`. Luật `task_done` cho issue phải quyết riêng, vì Todo không biết issue đã đóng. Gỡ board xoá hàng issue (ADR-0056) nhưng tín hiệu còn lại: quyết khi thêm lại board thì cờ cũ có hiện lại không, và không trả tín hiệu của issue user không còn quyền xem.
- **151:** "Sắp tới hạn" lấy từ `due`; "Quan trọng, chưa có hạn" xếp theo `important_at`, hoặc theo `created_at` nếu muốn tính từ lúc ghi việc (chỉ có ở việc gõ tay). API chưa trả `important_at`; 151 thêm khi cần. Bỏ cờ rồi đánh dấu lại làm mốc tính lại từ đầu.
- **152:** đếm việc có `done_at` trong tuần, `important_at` khác `NULL`, `due` là `NULL`, gồm cả việc đã xoá. Không biết được việc từng có hạn rồi bị bỏ hạn trước khi xong. Đặt cờ, hạn không tính là "ngày có thao tác" (vision mục 4).

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Tín hiệu ưu tiên, Quan trọng, Hạn, Quá hạn. Không gọi là "dấu" (`mark`): đã là dấu số thứ tự của Hôm nay.
- **Aggregate, invariant, port** (đã ghi nháp ở `docs/domain/bounded-contexts/task-board.md`): `PrioritySignal`, port `SignalRepository`, use case `SetImportant`, `SetDue`.
- **Event:** không có. Đồng bộ tab dùng chủ đề `todo.board` sẵn có.
- **ADR:** không cần. Dạng tham chiếu đã chốt ở lộ trình và đã dùng ở 147; bảng nhỏ, đổi lại bằng một migration. Số 0065–0069 còn trống trên mọi nhánh.

## UI (nếu có)
**Canvas (user duyệt 2026-12-24):** https://claude.ai/artifact/LkXc5UEK2A5P5XYxkNPA82, 17 khung; CSS mới ở `project/todo-150a.css` của canvas, ghi file CSS Module nào nhận khối nào. Không token mới.

**Bố cục**
- Dòng việc: một dòng chữ `.t-meta` cao 18px dưới tên, thẳng mép tên, màu `--ink`; cờ trước, hạn sau, cách 8px. Cờ: `IconFlag` (thêm vào `Icons.tsx`, path ở khung `KieuDong`), chữ đậm. Quá hạn: `IconClock`, chữ đậm. Hôm nay: chữ đậm. Ngày mai và xa hơn: chữ thường. Không dùng `IconWarn` (đang nghĩa là "Chưa lưu"). Cờ cộng hạn khác năm được xuống hai dòng chữ.
- Menu ⋯ (162): nhóm hai mục có biểu tượng và chữ, sau "Mở sticky con", trước "Sửa tên" (chỗ cắm đánh dấu trong `TaskRow.tsx`). Cờ `IconFlag`, hạn `IconCalendar`. Bản vẽ: khung `CacMenu`, `Hep150a` của canvas 162 (https://claude.ai/artifact/MeRFYT4udfyDaXWpjjkgLH), thay các khung có hàng nút của canvas 150a. Không chừa 18px dưới tên khi mở ⋯.
- Ô nhập hạn: đúng chỗ dòng chữ, nền `--sticky-strong` như ô sửa tên. Thứ tự: ô ngày ("Bỏ hạn" bên phải) → dòng câu gợi ý hoặc ngày đọc lại → câu lỗi → "Lưu", "Huỷ". ⋯ ẩn như lúc sửa tên; số thứ tự và tiến độ còn.
- Dải Hôm nay: chữ dưới tên; dưới 600px thì tên → chữ → nhãn chủ đề. Ba mục đều có chữ: khoảng 178px; dải trống vẫn 52px.
- `.more` của `TaskRow` cần `grid-row: 1`.

**Copy:** đúng như trong AC. Nút: "Đánh dấu Quan trọng" / "Bỏ Quan trọng"; "Đặt hạn" / "Đổi hạn"; "Lưu", "Đang lưu…", "Huỷ", "Bỏ hạn". `aria-label` của ô ngày: "Hạn của “A”".

**Thuộc tính:** `data-signals` ở dòng và mục dải có cờ hoặc hạn; `data-editing="due"` ở dòng (ô sửa tên giữ `"true"`); `data-overdue="true|false"` ở chữ hạn; `data-today` ở chữ hạn hôm nay. Ô ngày: `type="date"`, `min="2000-01-01"`, `max="2099-12-31"`.

Ràng buộc ngoài bảng "E2e đã khoá":
- Màu sticky chỉ mang nghĩa chủ đề; vision 5.1 cấm dùng đỏ, vàng, xanh để chỉ mức gấp. Đề xuất phân biệt quá hạn bằng chữ đậm và biểu tượng, chữ `--ink`. Trên nền `-strong` chỉ được dùng `--ink` (`docs/architecture/design-tokens.md`).
- Dòng có cờ hoặc hạn nên cao thêm tối đa một dòng chữ nhỏ. Dải Hôm nay đủ ba mục đều có tín hiệu nên dưới 200px ở 1280×800.
- `data-testid`: `todo-task-important`, `todo-task-due` (chữ trong dòng, `data-overdue`), `todo-task-set-important`, `todo-task-set-due` (nút), `todo-task-due-input`, `todo-task-due-hint` (câu ở ô trống), `todo-task-due-echo` (chỉ khi ngày hợp lệ), `todo-task-due-error`, `todo-task-due-save`, `todo-task-due-cancel`, `todo-task-due-clear`, `todo-today-important`, `todo-today-due`.

## Ngoài phạm vi
- Cờ, hạn cho issue (150b); gợi ý và câu nhắc khi quá nửa số việc bị gắn Quan trọng (151); số đo (152).
- Xếp hay lọc việc theo cờ, hạn; đếm việc quá hạn ở dải tên sticky.
- Giờ trong ngày, nhắc hạn, việc lặp lại, nhiều mức quan trọng.
- Hiểu "mai", "25/12", "!" trong ô ghi nhanh; đặt cờ, hạn cho nhiều việc một lần.
- Đặt cờ, hạn ngay trong dải Hôm nay hoặc danh sách việc hôm trước.

## Câu hỏi mở
User chốt cả năm **theo đề xuất**, 2026-12-24.

- [x] **1. Việc đã xong có hiện cờ và hạn không?** Đề xuất: ẩn cả hai và không cho sửa; bỏ tick thì hiện lại. *Lý do:* phần đã xong gọn như cũ, số đo của 152 không đổi về sau. *Khác:* vẫn hiện, bớt nổi → thấy được việc xong trễ, thêm chữ ít ai đọc.
- [x] **2. Dải Hôm nay có hiện cờ và hạn không?** Đề xuất: có, chỉ để đọc. *Lý do:* lúc xếp thứ tự cần biết việc nào hết hạn hôm nay. *Khác:* không hiện → dải thấp hơn khoảng 20px mỗi việc có cờ hoặc hạn, phải nhìn xuống sticky.
- [x] **3. Có nút nhanh "Hôm nay", "Ngày mai" cạnh ô ngày không?** Đề xuất: chưa. *Lý do:* gõ ngày rồi Enter đã làm được mọi trường hợp; xem dùng thật rồi thêm, không phải đổi dữ liệu. *Khác:* thêm ngay → đặt hạn gần bớt vài phím, thêm nút trong sticky hẹp.
- [x] **4. Có cho đặt hạn đã qua không?** Đề xuất: có, kèm chữ "đã qua n ngày" trước khi lưu. *Lý do:* chép việc trễ từ sổ giấy sang. *Khác:* chặn → tránh gõ nhầm, nhưng việc đang trễ không ghi được.
- [x] **5. Quá hạn có dùng màu đỏ không?** Đề xuất: không, dùng chữ đậm và biểu tượng. *Lý do:* vision 5.1; đỏ trên nền sticky Hồng còn dễ nhầm và chưa đo tương phản. *Khác:* thêm màu lỗi cạnh chữ → nổi hơn, phải sửa vision.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Làm trước K2 nên chưa biết user có dùng cờ, hạn không; mỗi việc mất hai tới bốn thao tác | User đã chốt thứ tự. Cả hai tuỳ chọn, ghi nhanh không đổi. Theo dõi ở K2 |
| R2 | Có cờ, hạn mà chưa có gợi ý (151) thì vẫn phải tự quét mắt mọi sticky | Chấp nhận; 151 nối ngay trên dữ liệu này, nhưng đang chờ 149, 150b. Ở replan nên hỏi: tách phần 151 cho việc gõ tay để làm trước K1 |
| R3 | Ô ngày hiện tháng trước ngày trên trình duyệt tiếng Anh, dễ lưu nhầm 03/12 thành 12/03 | Viết lại ngày bằng chữ trước khi lưu (AC-2) |
| R4 | Menu ⋯ dài thêm hai mục (khoảng 284px) | Vẫn vừa 375×667 theo canvas 162; từ ⋯ tới "Xoá" là 9 lần Tab, trần 10 |
| R5 | Trùng số migration với PR #47 | Mục "Migration" |
| R6 | Cờ bị lạm phát | Câu nhắc thuộc 151; dữ liệu đã đủ để đếm |

**Cần kiểm chứng** (thao tác tay trên Chrome và Edge ở Windows): Escape lúc lịch của ô ngày đang mở chỉ đóng lịch hay đóng luôn ô nhập; ô ngày và Unikey/EVKey; lịch có bị sticky cắt không.

## Cỡ và cách cắt
Ước lượng: một bảng, một port, hai route, một ô nhập, chữ ở hai chỗ. Nhỏ hơn 147 ở phần ngày và thứ tự. Khoảng một M.

Nếu lúc làm thấy vượt, cắt theo thứ tự này và báo user trước:
1. AC-10 (hiện ở dải) thành story S riêng: chỉ là web, không đổi dữ liệu.
2. Chữ "đã qua n ngày" ở AC-4.

Không cắt: bảng theo tham chiếu, `important_at`, luật việc đã xong (sửa sau thì mất số đo), chữ viết lại ngày.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Domain và port:** tham chiếu dùng chung với Hôm nay, `PrioritySignal`, luật ngày 2000–2099, quyết định mốc của cờ, port `SignalRepository` (AC-15).
2. **Infrastructure:** migration, `SqliteSignalRepository`; sửa `migrations.test.ts`, `run-user.test.ts` (AC-16).
3. **Application:** `SetImportant`, `SetDue`, `GetBoard` thêm `signals`; lắp ở composition root (AC-8, 9, 15).
4. **HTTP:** hai route, `signals` trong GET, bảng route (AC-15). Kiểm: e2e của 145–159 còn xanh.
5. **Web, nền:** DTO, hàm thuần chữ của hạn và kiểm ngày, vá bảng, lệnh ghi (AC-3, 4, 7, 11, 12).
6. **Web, dòng việc:** chữ cờ và hạn, nút cờ (AC-1, 3, 6, 8). Chạy lại e2e đã khoá.
7. **Web, ô nhập hạn** (AC-2, 4, 5, 13, 14).
8. **Web, dải Hôm nay** (AC-10): sau cùng vì cắt được.
9. **Docs:** hướng dẫn tool todo (màn hình, bảng, e2e, bẫy ô ngày), gỡ chữ nháp ở `docs/domain/bounded-contexts/task-board.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 16 AC, cỡ M, 5 câu hỏi mở, không ADR. Đã thử trên bản sao: e2e đã khoá với hai nút mới (343 xanh), với ô ngày trong hàng nút (2 đỏ); cách ô ngày của Chromium nhận phím. Không re-lock e2e nào |
| 1b Tư vấn | 2026-12-24 | advisor (solution): khuyên bảng `todo_signal` theo tham chiếu, hai route ghi; quyết theo khuyến nghị, nhận cả bốn chỗ sửa spec. Không ADR |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ "spec+review". Năm câu hỏi mở tạm theo đề xuất, **chờ user xác nhận ở GATE design** |
| 2 Design | 2026-12-24 | Canvas 17 khung: https://claude.ai/artifact/LkXc5UEK2A5P5XYxkNPA82. Không token mới, thêm `IconFlag` |
| GATE 2 | 2026-12-24 | User: "duyệt cả hai" (design kèm đề xuất). Đã duyệt: canvas; năm câu hỏi mở (đề xuất trong spec); các chỗ lệch AC: câu "Nhập hạn rồi nhấn Enter" ở ô trống, dòng đọc lại nằm **dưới** ô, đang nhập thì ẩn chữ hạn cũ và không mở được ô sửa tên, "Bỏ hạn" dùng chung "Đang lưu…", mở ⋯ ở dòng thường thì chừa 18px dưới tên, cờ cộng hạn khác năm thì hai dòng chữ. E2e nên kiểm thêm: ở 1280×800, bấm cờ xong chữ "Quan trọng" còn trong tầm nhìn |
| 3 E2e | 2026-12-24 | `e2e-writer`: 53 test, đỏ hết vì thiếu tính năng. **Chưa khoá**: bản nháp ở `e2e-draft.spec.ts.txt` cùng thư mục |
| Tạm dừng | 2026-12-24 | User yêu cầu đổi ⋯ sang dropdown (story 162). Làm 162 trước; sau đó chỉnh AC-1, AC-2, bố cục hàng nút và e2e nháp theo menu mới, dời nháp về `e2e/specs/`, khoá, rồi implement |
| Chỉnh theo 162 | 2026-12-25 | AC-1, AC-2, UI, R4 và e2e nháp theo menu nổi. Bỏ "chừa 18px khi mở ⋯" (user đã duyệt ở GATE 2): menu đứng yên nên không còn cần |
| 3 E2e | 2026-12-25 | Test nháp dời về `e2e/specs/150a-todo-important-due.spec.ts`; orchestrator tự chạy: đỏ 53/53 vì chưa có route và mục menu |
| GATE 3 | 2026-12-25 | Orchestrator khoá theo quyền uỷ, nhận các chỗ `e2e-writer` tự hiểu (mất câu trả lời khi lưu hạn thì báo lỗi và giữ ô; svg quá hạn nằm trong `todo-task-due`) |
| 4 Implement | 2026-12-25 | `be256142` tới `83e12a9d`; migration 0051. Ba test của 162 kể menu cũ, đã sửa và khoá lại |
| 6 Review (advisor) | 2026-12-25 | advisor (review): không mục chặn. Để lại — 149: `ItemRef` thành union theo `kind`, một hàm chuyển hàng chung cho `sqlite-today-repository.ts` và `sqlite-signal-repository.ts` (`Number(ref_id)` hỏng với id issue); 150b: `GetBoard`, `SetImportant`, `SetDue` rẽ nhánh theo `kind`; 151: API trả thêm mốc đánh dấu |
| 6 Review | 2026-12-25 | Đạt, 4 nit: bỏ nhánh focus thừa và bổ sung tài liệu ở `ff4132b3`; 409 khi tick còn đang gửi ghi vào "Bẫy đã biết"; chữ thò khỏi nền dòng tối đa 12px để lại |
| 5 Verify | 2026-12-25 | E2e 1540 xanh trên `e7cf3985`, sau `ff4132b3` chạy lại 150a (DejaVu Sans) và 157: xanh. Unit: chạy chung với e2e đỏ 3 test vì quá 5 giây; chạy một mình trên mã cuối 9136 xanh. Test chuỗi ngẫu nhiên có giới hạn 20 giây |
| 5b Dùng thử | 2026-12-25 | Xong 7/7 việc. Vướng, chờ user chọn: ô ngày theo locale trình duyệt (MM/DD ở máy thử) ngược với dòng chữ dưới; "Bỏ hạn" chỉ có trong "Đổi hạn"; menu của việc đã xong không nói vì sao thiếu mục hạn; mở ô hạn ở màn thấp có thể khuất nửa nút Lưu |
| 6b Có gì mới | 2026-12-25 | Có note, một mục |
| Đóng | 2026-12-25 | Story done theo quyền uỷ |
