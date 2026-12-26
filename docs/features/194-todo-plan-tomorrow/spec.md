# 194 — Kế hoạch ngày mai

- Trạng thái: done
- Tool: todo
- Context: Task Board
- Cần UI: có
- Cỡ: **M**, không tách (xem "Cỡ và cách cắt")

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (mục M3b, dòng 194), `docs/features/147-todo-today-strip/spec.md`, `docs/features/151a-todo-today-suggestions/spec.md`, `docs/domain/bounded-contexts/task-board.md`. Yêu cầu của user (2026-12-26): "ở todo có thể lên kế hoạch cho ngày mai, badge riêng ở todo để biết có bao nhiêu việc". "Đang làm" là 195, số ở sidebar là 196.

**User đã chốt:** "ngày mai" là ngày làm việc kế tiếp (bỏ thứ Bảy, Chủ nhật, chưa tính ngày lễ), nút ghi rõ thứ và ngày; số việc nằm ở tiêu đề khu: "Ngày mai (n)" kèm thứ và ngày, riêng Thứ Sáu và Thứ Bảy ghi "Thứ Hai 28/12 (n)"; tới ngày thì việc tự ở trong Hôm nay; khu nằm cạnh dải Hôm nay và xếp thứ tự được; chữ khác hẳn nút "Ngày mai" của "Đặt hạn".

## User story
Là người có việc rải ở nhiều sticky, tôi muốn cuối ngày xếp sẵn việc cho ngày làm việc kế tiếp, để sáng hôm đó mở bảng là có ngay danh sách mà không phải chọn lại từ đầu.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất của Todo lúc này.

1. **Vào từ đâu:** cuối giờ chiều, đang ở `/todo` tick nốt việc trong ngày.
2. **Lần đầu:** chưa có kế hoạch thì không có khu nào thêm. Lối vào là ⋯ của việc, ngay dưới "Đưa vào Hôm nay" (AC-1, AC-2).
3. **Chọn:** ⋯ → "Đưa vào Thứ Hai 28/12". Biết đã xong: khu "Ngày mai (1)" (Thứ Sáu, Thứ Bảy: "Thứ Hai 28/12 (1)") hiện ra với việc đó (AC-1, AC-3).
4. **Xếp, đổi ý:** ⋯ của mục trong khu (AC-6).
5. **Sáng hôm đó:** việc đã ở trong Hôm nay, đúng thứ tự; khu "Ngày mai" trống nên không hiện (AC-4).
6. **Khi lỗi:** khu về như trước lần bấm, khay báo lý do (AC-13).

## Hiện trạng (đọc code 2026-12-26, chưa chạy thử)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| Khoá của `todo_today_item` có `day`; repository nhận `day` ở mọi phương thức | `apps/app/src/shared/infrastructure/sqlite/migrations/0045-todo-today.sql`, `sqlite-today-repository.ts` | **Không cần migration.** Mục của ngày kế hoạch là hàng có `day` ở tương lai; tới ngày thì `GetBoard` tự đọc ra, không cần tác vụ nền |
| `latestDayBefore` chỉ tìm `day <` hôm nay | như trên | Hàng ở tương lai không lẫn vào "việc hôm trước" |
| `ChooseForToday`, `PlaceTodayItem` từ chối mọi ngày khác ngày server | `choose-for-today.ts`, `place-today-item.ts` | Phải nới: nhận thêm đúng một ngày nữa |
| Hôm nay hiện cả việc đã xong, không xét xong lúc nào | `today-logic.ts` | Việc lên kế hoạch rồi xong sớm sẽ thành dòng gạch ngang sáng hôm đó, nên cần luật mới (AC-8) |
| Danh sách mục của menu ⋯ bị khoá nguyên văn và theo số lần Tab | `e2e/specs/162-todo-menu-dropdown.spec.ts` (dòng 401, 422, 836, 854, 1060) | Thêm mục vào ⋯ thì **buộc phải đổi** ba test của 162 (xem "E2e đã khoá") |
| Tick xong thì web đọc lại bảng | `board-stores.ts` | Lọc việc đã xong ở server vẫn hiện lại nhanh khi bỏ tick |

## Ngày kế hoạch
Ngày làm việc kế tiếp sau hôm nay (ngày VN theo `Clock` ở server):

| Hôm nay | Ngày kế hoạch |
|---|---|
| Thứ Hai … Thứ Năm | hôm sau |
| Thứ Sáu, Thứ Bảy, Chủ nhật | Thứ Hai tới |

Từ lúc lên kế hoạch cho ngày W tới hết ngày trước W, ngày kế hoạch luôn là W. Vì vậy kế hoạch không bao giờ bị bỏ rơi ở một ngày không ai nhìn thấy, và làm việc cuối tuần không đụng tới nó.

## Acceptance criteria
Chữ trong ngoặc kép là đề xuất, designer chốt rồi AC cập nhật theo. Dữ liệu gieo qua API thật của app fake, giờ bằng `harness.setClock`. Mốc: 01/12/2026 là Thứ Ba, 04/12 Thứ Sáu, 07/12 Thứ Hai. "Khu" là khu Ngày mai, "dải" là dải Hôm nay.

```gherkin
Scenario: AC-1 Đưa việc vào kế hoạch
  Given Thứ Ba 01/12, sticky "Việc chung" có A, B; sticky "Dự án" có C; chưa có kế hoạch
  When mở ⋯ của B rồi bấm "Đưa vào Thứ Tư 02/12" (chuột, hoặc chỉ bằng bàn phím), sau đó làm vậy với C
  Then có khu "Ngày mai (2)" kèm "Thứ Tư 02/12", gồm B rồi C, đánh số 1 và 2, mỗi mục có tên chủ đề (ô vuông màu kèm chữ), cờ và hạn (nếu có) cùng chữ như ở dải, không có ô tick
  And menu đóng, focus ở ⋯ của việc vừa chọn; vùng aria-live ghi "Đã đưa “C” vào Thứ Tư 02/12, vị trí 2 trên 2"
  And dải, dấu số thứ tự và thứ tự việc trong sticky không đổi
  And mở lại ⋯ của B thì mục là "Bỏ khỏi Thứ Tư 02/12"; tải lại trang vẫn đúng
  And việc đã xong, dòng "Đang lưu" và "Chưa lưu" không có mục này

Scenario: AC-2 Chưa có kế hoạch
  Given ngày kế hoạch không có việc nào đang hiện
  Then không có khu, không chừa chỗ: dải và mọi sticky ở đúng độ cao như trước story này
  And bảng chưa có sticky nào thì cũng không có khu

Scenario: AC-3 Ngày kế hoạch bỏ qua cuối tuần
  When mở ⋯ của một việc vào Thứ Năm 03/12, Thứ Sáu 04/12, Thứ Bảy 05/12, Chủ nhật 06/12
  Then mục lần lượt ghi "Đưa vào Thứ Sáu 04/12", rồi ba lần "Đưa vào Thứ Hai 07/12"
  And Thứ Năm 31/12/2026 thì ghi "Đưa vào Thứ Sáu 01/01" (ngày lễ chưa được bỏ qua)
  And tiêu đề khu Thứ Sáu 04/12 và Thứ Bảy 05/12 là "Thứ Hai 07/12 (n)", không có chữ "Ngày mai"; Thứ Năm và Chủ nhật là "Ngày mai (n)" kèm thứ và ngày
  And đúng theo ngày của server dù trình duyệt đặt múi giờ hay đồng hồ khác

Scenario: AC-4 Tới ngày thì việc ở trong Hôm nay
  Given Thứ Sáu 04/12 đã đưa A, B, C vào Thứ Hai 07/12 và xếp thành C, A, B
  When mở trang Thứ Hai 07/12
  Then dải có C, A, B đánh số 1, 2, 3, không cần bấm gì; sticky có dấu số; không có khu
  And mục mới của ⋯ ghi "Đưa vào Thứ Ba 08/12"
  And cuối Thứ Hai A chưa xong thì Thứ Ba A nằm ở "Hôm qua còn 1 việc chưa xong", không tự sang Thứ Ba

Scenario: AC-5 Làm việc cuối tuần
  Given Thứ Sáu 04/12 đã đưa A, B vào Thứ Hai 07/12
  When Thứ Bảy 05/12 đưa C vào Hôm nay, và đưa D vào Thứ Hai 07/12
  Then Thứ Bảy dải chỉ có C, khu có A, B, D
  And Chủ nhật 06/12 khu vẫn có A, B, D; dải trống
  And Thứ Hai dải có A, B, D; C chưa xong thì ở "Thứ Bảy 05/12 còn 1 việc chưa xong"

Scenario: AC-6 Xếp thứ tự và bỏ ra
  Given khu có A, B, C
  When mở ⋯ của C trong khu rồi bấm "Lên đầu"; "Lên", "Xuống" ở mục khác
  Then khu đổi thứ tự và đánh số lại như ở dải (147, 162); thứ tự trong dải và sticky không đổi; tải lại vẫn đúng
  When bấm "Bỏ khỏi Thứ Tư 02/12" ở ⋯ của mục trong khu, hoặc ở ⋯ của việc trong sticky
  Then mục rời khu, số ở tiêu đề giảm; việc vẫn ở sticky, chưa xong; đưa lại thì đứng cuối
  And bỏ bằng ⋯ trong khu thì focus sang ⋯ của mục kế, không còn thì mục trên; mục cuối cùng rời khu thì khu mất, focus về tiêu đề "Hôm nay"
  And cả trang mỗi lúc chỉ một menu ⋯ mở

Scenario: AC-7 Một việc ở cả hai ngày
  Given A đang ở Hôm nay, chưa xong
  When đưa A vào Thứ Tư 02/12
  Then A có ở cả dải và khu, mỗi nơi một số thứ tự; dấu trong sticky vẫn là số của Hôm nay
  When bỏ A khỏi Hôm nay
  Then A vẫn ở khu; làm ngược lại thì A vẫn ở dải
  And sang Thứ Tư, dải có đúng một mục A và "việc hôm trước" không nhắc lại A

Scenario: AC-8 Việc xong trước khi tới ngày
  Given khu có A, B, C
  When tick A ở sticky (hoặc ở dải)
  Then A rời khu ngay, tiêu đề thành "Ngày mai (2)"; bỏ tick thì A về đúng chỗ cũ
  When tới ngày kế hoạch mà A đã xong từ hôm trước
  Then dải chỉ có B, C đánh số 1, 2; A không hiện và không tính vào trần 20 hay ngưỡng gập việc hôm trước
  And bỏ tick A trong ngày đó thì A vào dải ở đúng chỗ đã xếp
  And việc tick xong trong chính ngày đó vẫn ở cuối dải như cũ (147 AC-5)

Scenario: AC-9 Việc đã có kế hoạch thì không bị mời chọn cho hôm nay
  Given A ở "việc hôm trước", B ở "Sắp tới hạn"
  When đưa A và B vào ngày kế hoạch
  Then A rời danh sách "việc hôm trước"; B không còn là gợi ý, chỗ của nó giữ nguyên theo luật giữ chỗ của 151a
  And việc gốc của một việc con đã có kế hoạch cũng không được gợi ý (luật nhường của 151a)
  And bỏ khỏi kế hoạch thì A, B trở lại như trước
  And cả hai vẫn đưa vào Hôm nay được bằng ⋯

Scenario: AC-10 Nhắc quá ba và trần 20
  Given khu có 3 việc
  When đưa việc thứ tư vào
  Then việc vào bình thường và khu có câu "Nên giữ khoảng 3 việc."; còn 3 việc thì câu mất
  Given khu đang hiện 20 việc
  When đưa thêm một việc
  Then không vào, khay ghi "Thứ Tư 02/12 đã có 20 việc. Bỏ bớt rồi thêm."
  And trần tính riêng từng ngày: Hôm nay đủ 20 vẫn đưa vào kế hoạch được, và ngược lại

Scenario: AC-11 Trang mở qua nửa đêm
  Given Thứ Ba 01/12 23:50, trang đang mở, khu có A (Thứ Tư 02/12); đồng hồ server sang 00:01
  When không làm gì
  Then trong khoảng 60 giây, hoặc ngay khi tab hiện lại, A sang dải, khu mất; chữ đang gõ ở ô ghi nhanh còn nguyên
  And menu ⋯ của mục đang mở trong khu thì đóng
  When trước lần đọc lại đó bấm "Đưa vào Thứ Tư 02/12" ở B
  Then B vào đúng ngày Thứ Tư 02/12, nay là Hôm nay, không báo lỗi; bỏ ra và đổi chỗ trong khu cũng vậy
  When trang để từ Thứ Ba tới Thứ Năm rồi mới bấm
  Then không ghi gì, khay ghi "Đã sang ngày mới. Hãy chọn lại.", bảng về đúng ngày
  And qua nửa đêm Thứ Sáu sang Thứ Bảy thì khu giữ nguyên và lệnh cho Thứ Hai vẫn được nhận
  And lệnh "Đưa vào Hôm nay" của ngày cũ vẫn bị từ chối như 147 AC-9

Scenario: AC-12 Khu luôn khớp với bảng
  Given khu có A, B, C; B thuộc sticky S; C là việc con của P
  When sửa tên B, chuyển B sang sticky khác, đổi tên và màu sticky
  Then khu hiện theo ngay, thứ tự không đổi; C ghi tên việc gốc P làm chủ đề
  When xoá B, hoặc xoá S, hoặc xoá P
  Then mục tương ứng rời khu, số ở tiêu đề giảm; "Hoàn tác" thì về đúng chỗ
  And P và C cùng có trong khu được

Scenario: AC-13 Server chậm, lệnh lỗi
  Given server trả lời chậm
  When bấm đưa vào, bỏ ra hoặc đổi chỗ
  Then khu đổi ngay; mọi nút Hôm nay, kế hoạch và sắp xếp báo bận (aria-disabled, giữ focus), bấm thêm bị bỏ qua
  When lệnh lỗi (500, mất mạng, quá 15 giây)
  Then khu và số ở tiêu đề về như trước, khay ghi "Chưa cập nhật được Thứ Tư 02/12. Hãy thử lại."
  And việc vừa bị xoá ở tab khác thì khay ghi "Việc này không còn trên bảng."
  And server đã ghi mà mất câu trả lời, đọc lại thấy đúng, thì không báo lỗi

Scenario: AC-14 Hai tab
  Given cùng người mở "/todo" ở hai tab
  When tab 1 đưa A vào, đổi chỗ, bỏ ra
  Then tab 2 hiện theo mà không tải lại trang
  And hai tab cùng đưa A vào thì khu có đúng một mục A
  And tab 1 đặt C trước B đúng lúc tab 2 bỏ B thì khay tab 1 ghi "Bảng vừa đổi ở nơi khác. Hãy thử lại.", không mục nào mất

Scenario: AC-15 Màn hẹp, tên dài
  Given khu có việc tên 200 ký tự liền, việc tên tiếng Nhật, việc có URL; chủ đề tên 40 ký tự
  When khung nhìn rộng 1280, 720 và 375
  Then trang và khu không cuộn ngang, tên, số và ⋯ không tràn khỏi khu; menu ⋯ đang mở được ra ngoài khu nhưng nằm trọn trong cửa sổ
  And URL http(s) là link mở tab mới; chữ còn lại hiện nguyên văn

Scenario: AC-16 Phân biệt với hạn
  Then trong menu ⋯ không mục nào chỉ ghi "Ngày mai"
  And đưa vào kế hoạch không đặt, không đổi hạn; đặt hạn "Ngày mai" không đưa việc vào khu

Scenario: AC-17 Luật API và riêng tư
  Then GET bảng có thêm "plan": { day, items: [{ kind, id }] }, items rỗng khi chưa có kế hoạch
  And hai route "today/item", "today/place" nhận day là hôm nay hoặc ngày kế hoạch; mọi ngày khác → 409 "day_changed", không ghi gì
  And Thứ Sáu gửi day là Thứ Bảy → 409; Thứ Bảy gửi day là chính Thứ Bảy → 200
  And thứ tự kiểm và mã lỗi còn lại như 147 AC-16; quá trần → 409 "today_limit"
  And kế hoạch chỉ có việc của chính người gọi; việc của người khác → 404 như không tồn tại; không dòng log nào chứa tên việc
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-16 | e2e | `194-todo-plan-tomorrow.spec.ts` trong `e2e/specs/` |
| AC-3 (mọi thứ trong tuần, qua tháng, năm, 29/02) và tính chất "ngày kế hoạch không đổi tới khi tới nơi" | thêm unit | test hàm ngày của context `task-board` |
| AC-4, AC-5, AC-7, AC-8, AC-10, AC-11 (ngày được nhận, lọc việc xong trước ngày, trần) | thêm unit server, SQLite `:memory:` | `apps/app/src/tools/todo/contexts/task-board/application/today.test.ts` |
| AC-8, AC-9, AC-11 (vá đúng danh sách theo ngày, lệnh cũ không áp nhầm) | thêm unit web | `today-logic.test.ts`, `suggestions.test.ts`, `board-writes.test.ts` của feature `board` |
| AC-17 | unit; riêng tư hai tài khoản thêm một e2e | `apps/app/src/tools/todo/http/todo-api.test.ts` |

## E2e đã khoá: rà bằng đọc file, chưa chạy

**Kết luận: buộc phải đổi ba test của 162**, vì chúng khoá nguyên văn danh sách mục và số lần Tab của menu ⋯ ở việc. Mọi file khác giữ nguyên nếu theo ràng buộc dưới. User đã đồng ý khoá lại (2026-12-26, câu hỏi 1).

| Test của 162 | Chỗ đổi khi mục mới đứng ngay sau "Đưa vào Hôm nay" |
|---|---|
| AC-2 "việc chưa xong, không ở đầu" | Hai danh sách ở dòng 401, 422 thêm một mục (cần `setVn` sẵn có: "Đưa vào Thứ Tư 02/12"). Phép đo khoảng hở "thường" ở dòng 409–414 đang lấy hai mục kề là Hôm nay và "Mở sticky con", phải lấy cặp kề khác |
| AC-5 "Chỉ bằng bàn phím" | Thứ tự Tab (836) thêm một; "tới Xoá không quá 9" (843) thành 10; 6 lần Tab tới "Lên đầu" (854) thành 7 |
| AC-8 "tab khác ghi thêm, đổi tên, đổi thứ tự" | 5 lần Tab tới "Sửa tên" (1060) thành 6 |

Không có vị trí nào trong menu tránh được: danh sách nút và thứ tự Tab đều so khớp từng mục.

| Ràng buộc để không đụng test khác | Test giữ nó |
|---|---|
| Khu là phần tử riêng, **ngoài** `todo-today`, ngoài mọi `todo-sticky`; testid bắt đầu bằng `todo-plan` | 145–162 đếm `todo-task*`, `todo-today-item` trên cả trang; 147 AC-2, 150a AC-6, 151a AC-10 đo chiều cao dải |
| Không có kế hoạch thì không vẽ gì (AC-2). Các file khoá không gieo kế hoạch nên bố cục của chúng không đổi | 145 AC-13, 146b, 155, 159, 192 AC-16 (bảng không nhảy) |
| Menu ⋯ của **mục trong dải** giữ nguyên bốn mục; việc đã xong giữ "Sửa tên", "Xoá" | 162 dòng 424, 441, 454 |
| Chữ và testid `todo-task-today` giữ nguyên, là điểm Tab đầu tiên của menu | 147, 162 dòng 829 |
| Từ ⋯ tới "Xoá" tối đa 10 lần Tab: sau story này là **đúng 10**, hết chỗ | 146a dòng 511 (`tabTo`) |
| Tên vùng của khu khác "Hôm nay"; không thêm vùng `aria-live` | 147 dòng 372, `announced` ở 147, 150a |
| Dải vẫn trải hết bề ngang nội dung | 159 dòng 175 |

Menu cao thêm một hàng: phải chạy lại cả 162 (nhất là AC-1, AC-10 ở 375×667 và 1280×220), 150a AC-1, 158.

**Báo trước cho 195:** thêm "Đang làm" vào cùng menu sẽ vượt 10 lần Tab của 146a dòng 511 và lại đổi ba test trên. Khi khoá lại 162 ở story này nên viết phần Tab theo thứ tự mục, không theo số đếm cứng.

**Unit (không khoá) phải sửa kỳ vọng:** `today.test.ts` dòng 131 và 188 đang dùng Thứ Tư 02/12 làm "ngày sai" khi hôm nay là Thứ Ba 01/12, phải đổi sang ngày khác; các test so nguyên GET bảng ở `apps/app/src/tools/todo/http/todo-api.test.ts` và `apps/app/src/server/todo-api.test.ts` thêm `plan`.

## Thiết kế kỹ thuật (đề xuất)

**Lưu:** dùng lại `todo_today_item`, không migration. Rollback về bản cũ an toàn: bản cũ không đọc hàng tương lai, tới ngày thì vẫn hiện trong Hôm nay.

**Domain (thuần):**
- `nextWorkingDay(day)`: ngày làm việc kế tiếp.
- Mục được hiện ở ngày D khi việc chưa xong, hoặc xong từ 00:00 ngày D trở đi. Một luật này đủ cho cả hai danh sách: ở ngày kế hoạch, mọi việc đã xong đều là "xong trước ngày".

**Application:** `ChooseForToday` và `PlaceTodayItem` nhận `day` là hôm nay hoặc `nextWorkingDay(hôm nay)`; trần 20 đếm mục đang hiện của chính ngày đó. `GetBoard` trả thêm `plan`, lấy giờ một lần. Port không đổi. Giữ tên use case để không đổi hàng loạt.

**Lệnh nói ngày, không nói "mai":** nút ghi "Thứ Tư 02/12" và gửi đúng `2026-12-02`. Vừa qua nửa đêm, ngày đó đã là hôm nay thì ghi vào đó vẫn đúng ý người bấm (AC-11). *Đã cân nhắc:* route riêng `plan/item` chỉ nhận ngày kế hoạch → tách bạch hơn, nhưng từ chối nhầm lần bấm lúc 00:01 và thêm hai route làm cùng một việc.

**HTTP:** không route mới. `plan` nằm cạnh `today` trong GET bảng, là trường bắt buộc ở DTO của web để TypeScript chỉ ra hàm vá sót.

**Web:**
- `withTodayChoice`, `withPlacedToday` và hai hàm kiểm "đã đúng chưa" tìm danh sách có `day` trùng lệnh (`today` hoặc `plan`); không danh sách nào trùng thì trả nguyên bảng và lệnh coi là cũ.
- Lệnh đi chung `arrangeStore`, nên có sẵn trạng thái bận, hoàn nguyên và đọc lại.
- Khu ẩn việc đang tick theo `intents`, như dải.
- `suggest(…)` và danh sách hôm trước nhận thêm các việc có trong `plan`. Khoá sắp lại của gợi ý **không** đổi: việc vừa lên kế hoạch thành dòng giữ chỗ, bảng không nhích thêm vì khu gợi ý.
- `menuKeys` thêm loại cho mục trong khu, kèm ngày.
- Mục trong khu **không có ô tick**: làm luôn hôm nay thì tick ở sticky.

## Tác động domain
- Thuật ngữ mới (đã thêm vào `docs/domain/ubiquitous-language.md`): Ngày kế hoạch, Kế hoạch ngày mai.
- Invariant mới (đã ghi ở `docs/domain/bounded-contexts/task-board.md`): ngày được nhận; mục của việc xong trước ngày thì không hiện.
- Event, port: không đổi.
- ADR cần viết: không. Không đổi dữ liệu hay hợp đồng cũ, quay lại được.

## UI (nếu có)
Duyệt 2026-12-26 (GATE 2). Canvas: https://claude.ai/artifact/5BgBiHVw9UGRTZbs3yusYL, CSS mẫu ở `plan.css` trên canvas.

**Bố cục**
- Từ 900px: khu ở cột trái, ngay dưới dải, cạnh khu gợi ý. Dưới 900px: dải → gợi ý → Ngày mai → bảng.
- Thứ tự DOM trong vùng Hôm nay: `todo-today`, khu gợi ý, `todo-plan`. `todo-plan` nằm ngoài `todo-today`. Luật CSS mới chỉ áp khi có khu, nên chưa có kế hoạch thì bố cục không đổi.
- Khu là ô nền `--bg` viền `--border` (vẽ bằng `outline`), tiêu đề `.t-body-strong`, số thứ tự `--ink-muted`, chủ đề là ô vuông màu 8px kèm chữ mờ, không có ô tick. 900–1099px và dưới 600px: chủ đề xuống dưới tên. Tên chủ đề dài bị cắt bằng "…", `title` có đủ.
- Biểu tượng mới `IconSunrise` cho mục menu mới; có gạch chéo khi "Bỏ khỏi".
- Số đo của designer ở 1280×800, 3 việc Hôm nay, 3 việc ngày mai: bảng bị đẩy 0px khi gợi ý mở đủ hai nhóm, khoảng 150px khi một nhóm, 158px khi không có gợi ý. **Đo trên màn thật sau khi code:** 76px khi gợi ý hai nhóm có 2 việc mỗi nhóm, 158px khi một nhóm hoặc không có gợi ý; 0px chỉ đạt khi khu gợi ý đầy.

**State:** chưa có kế hoạch (không vẽ gì), có dữ liệu, quá 3 việc, Thứ Sáu và Thứ Bảy, lỗi ở khay, tên dài. Đang gửi: mờ sau 400ms như dải. Không có state tải riêng (cùng GET bảng).

**Copy**

| Chỗ | Chữ |
|---|---|
| Tiêu đề Chủ nhật đến Thứ Năm | `Ngày mai (3)`, cạnh đó `Thứ Tư 02/12` |
| Tiêu đề Thứ Sáu, Thứ Bảy | `Thứ Hai 28/12 (3)`, không có ngày bên cạnh |
| Quá 3 việc | `Nên giữ khoảng 3 việc.` |
| ⋯ của việc, ngay sau mục Hôm nay | `Đưa vào Thứ Tư 02/12` / `Bỏ khỏi Thứ Tư 02/12` |
| ⋯ của mục trong khu | `Lên đầu`, `Lên`, `Xuống`, `Bỏ khỏi Thứ Tư 02/12` |
| Nhãn đọc màn của ⋯ và menu trong khu | `Thao tác trong Thứ Tư 02/12 cho {tên việc}` |
| Tiền tố đọc màn của số thứ tự | `Thứ ` |
| aria-live khi đưa vào, khi đổi chỗ | `Đã đưa “C” vào Thứ Tư 02/12, vị trí 2 trên 2`; `{tên}: vị trí 1 trên 3` |
| Khay | `Chưa cập nhật được Thứ Tư 02/12. Hãy thử lại.`; `Thứ Tư 02/12 đã có 20 việc. Bỏ bớt rồi thêm.`; `Đã sang ngày mới. Hãy chọn lại.`; `Việc này không còn trên bảng.`; `Bảng vừa đổi ở nơi khác. Hãy thử lại.` |

**testid**
- `todo-task-plan` (mục trong ⋯ của việc); `todo-plan` (`section`, `aria-labelledby="todo-plan-title"`); `todo-plan-count` (trong `h2`, nội dung `(3)` kể cả ngoặc); `todo-plan-date` (không có ở Thứ Sáu, Thứ Bảy); `todo-plan-reminder`.
- `todo-plan-item` (`data-task`, `data-signals`, `data-menu="open"`), `todo-plan-rank`, `todo-plan-topic` (`data-color`, `title`), `todo-plan-link`, `todo-plan-important`, `todo-plan-due`.
- `todo-plan-actions`, `todo-plan-action-row`, `todo-plan-top`, `todo-plan-up`, `todo-plan-down`, `todo-plan-remove`.

**Phải kiểm trên màn thật (bản vẽ là phần tử chèn thử):** focus và bàn phím, trạng thái bận, 900–1099px, chỗ đặt menu ở 375×667 và 1280×220, Hôm nay trống mà có kế hoạch.

## Hiệu năng
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung): kế hoạch tối đa 20 mục mỗi người (AC-10), GET bảng thêm dưới 1 KB vì chỉ trả tham chiếu. Số việc thật của user chưa đo.
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack): mở màn không thêm request (thêm một câu SQL theo khoá chính trong GET sẵn có); mỗi lần bấm một PUT và một lần đọc lại bảng như 147. Không gọi hệ ngoài.
- Gọi AI: số lần, cỡ đầu vào/đầu ra, timeout, có dùng lại kết quả không: không gọi AI.
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không: khu đổi ngay, nút sắp xếp mờ đi sau 400ms, ghi nhanh và tick vẫn dùng được; quá 15 giây thì báo lỗi và hoàn nguyên (AC-13).

## Ngoài phạm vi
- "Đang làm" (195), số ở sidebar (196).
- Chọn ngày bất kỳ, xem hay sửa kế hoạch xa hơn một ngày làm việc; ngày lễ, ngày nghỉ riêng (kể cả ngày nghỉ đã đánh dấu ở Worklog: tool khác, không đọc chéo).
- Đưa vào kế hoạch ngay từ ⋯ của mục trong dải, từ khu gợi ý hay "việc hôm trước". Làm được qua ⋯ ở sticky; thêm vào menu của dải thì phải khoá lại thêm chỗ ở 162.
- Dấu "đã có kế hoạch" ở dòng trong sticky; tick trong khu; tự chuyển việc chưa xong sang ngày mai.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Trái chữ của vision 5.4 mục 6 ("Sang ngày mới: Hôm nay trống lại, không tự nhảy vào") | Không trái ý: việc vào vì người dùng đã chọn cho đúng ngày đó, không phải việc tồn tự dồn. Việc chưa xong vẫn phải chọn lại (AC-4). Cần sửa câu đó trong `docs/product/tools/todo/vision.md` khi đóng story |
| R2 | Thứ Sáu, tiêu đề "Ngày mai" đứng cạnh "Thứ Hai", trong khi chữ hạn "Hạn ngày mai" ở cùng khu nghĩa là Thứ Bảy | Hai ngày Thứ Sáu, Thứ Bảy tiêu đề ghi thẳng thứ và ngày (AC-3) |
| R3 | Lên kế hoạch mà cả ngày đó không mở app: "việc hôm trước" lấy ngày kế hoạch, không còn nhắc việc của ngày trước nữa | Chấp nhận, đúng luật "ngày gần nhất có mục" của 147. Việc vẫn ở sticky |
| R4 | Khu xuất hiện làm bảng tụt xuống dưới con trỏ | Chỉ ở lần đưa vào; menu đóng, focus ở lại dòng vừa bấm. Designer chọn chỗ đẩy ít nhất |
| R5 | Kế hoạch từ 3 việc thì sáng hôm sau "việc hôm trước" gập sẵn (147 AC-8) | Giữ: đã đủ việc thì không mời thêm; còn dòng tiêu đề và nút "Xem" |
| R6 | Việc hạn hôm nay mà đã lên kế hoạch ngày mai thì không còn được gợi ý | Hạn vẫn hiện ở khu và ở sticky (AC-1). Người dùng đã tự quyết |
| R7 | 152 đếm "ngày có chọn" theo hàng trong bảng: kế hoạch cũng tính là chọn | Ghi cho 152: `chosen_at` trước ngày của mục là chọn từ kế hoạch, tách được nếu cần |

## Câu hỏi mở
User chốt 2026-12-26: 1 có, 2 giữ cả hai, 3 đổi tiêu đề hai ngày Thứ Sáu và Thứ Bảy.

- [x] **1. Cho phép đổi và khoá lại ba test của 162 (danh sách mục và số lần Tab của menu ⋯)?** Đề xuất: có. Không test nào bị bỏ, chỉ thêm mục mới. *Phương án khác:* đặt lối vào ở khu "Ngày mai" (nút "Thêm việc" mở danh sách) → không đụng 162, nhưng khu phải luôn hiện, nhiều bước hơn và vượt cỡ M.
- [x] **2. Việc đang ở Hôm nay mà đưa vào ngày mai thì giữ ở cả hai hay chuyển hẳn?** Đề xuất: giữ cả hai (AC-7). *Lý do:* chiều nay còn có thể làm tiếp, và một lần bấm chỉ đổi một chỗ. *Hệ quả:* muốn "để mai" hẳn thì phải bấm thêm "Bỏ khỏi Hôm nay"; chưa bỏ thì số ở sidebar (196) vẫn đếm nó. *Phương án khác:* chuyển hẳn → một lần bấm là xong, nhưng dải mất mục mà người dùng có thể không để ý.
- [x] **3. Thứ Sáu và Thứ Bảy, tiêu đề khu có vẫn ghi "Ngày mai (n)"?** Đề xuất đổi (đã nhận): hai ngày đó ghi "Thứ Hai 28/12 (n)", các ngày khác giữ "Ngày mai (n)". *Lý do:* tránh đọc nhầm là Thứ Bảy, nhất là khi cạnh đó có chữ "Hạn ngày mai".

Tự quyết theo đề xuất, user đổi được ở GATE 1: việc xong trước ngày thì không hiện (AC-8); việc đã có kế hoạch thì thôi gợi ý (AC-9); nhắc quá ba và trần 20 áp cho từng ngày (AC-10); không có kế hoạch thì không có khu (AC-2).

## Cỡ và cách cắt
**M.** Không bảng, không route, không port mới; phần tốn nhất là khu mới ở web, luật ngày và e2e. Không cần tách.

Nếu lúc làm thấy vượt, tách **194b: xếp thứ tự trong khu** (phần đầu AC-6, phần đổi chỗ của AC-13, AC-14), cỡ S; tạm thời xếp lại trong Hôm nay khi tới ngày. Phải báo user trước vì thứ tự là điều đã chốt. Không cắt: AC-5, AC-8, AC-11.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Domain:** `nextWorkingDay`, luật "mục hiện ở ngày D" (AC-3, AC-8 bằng unit).
2. **Application:** hai use case nhận thêm ngày kế hoạch, trần theo ngày; `GetBoard` trả `plan` và lọc việc xong trước ngày (AC-4, 5, 7, 8, 10, 11). Infrastructure không đổi, chỉ thêm test repository với ngày tương lai.
3. **HTTP:** `plan` trong GET (AC-17). Kiểm: e2e 147, 150a, 151a, 157, 158 còn xanh.
4. **Web, nền:** DTO, hàm vá theo ngày, lệnh và câu lỗi theo ngày, lọc gợi ý và việc hôm trước (AC-8, 9, 11, 13 bằng unit).
5. **Web, menu:** mục mới ở ⋯ của việc (AC-1, 3, 16). Kiểm: 146a và 162 (bản đã khoá lại).
6. **Web, khu:** danh sách, số ở tiêu đề, menu, focus, câu nhắc, màn hẹp (AC-1, 2, 6, 10, 12, 15).
7. **Docs:** hướng dẫn tool todo (màn hình, context, e2e), vision 5.4 mục 6 (R1), gỡ chữ nháp ở `docs/domain/bounded-contexts/task-board.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Spec draft, 17 AC, cỡ M, không migration, không ADR. Buộc đổi ba test của 162, cần user đồng ý. Rà e2e bằng đọc file, chưa chạy. 3 câu hỏi mở |
| 1b Tư vấn | 2026-12-26 | advisor: bỏ qua — không migration, port, hệ ngoài hay ADR; dùng lại bảng và route của 147. Orchestrator đã đối chiếu các chỗ của 162 và 146a mà spec dẫn: đúng |
| GATE 1 | 2026-12-26 | User duyệt spec và cả ba khuyến nghị; cho đổi và khoá lại ba test của 162 (AC-2, AC-5, AC-8), chỉ để thêm mục mới, không bỏ test |
| 2 Design | 2026-12-26 | Canvas https://claude.ai/artifact/5BgBiHVw9UGRTZbs3yusYL (16 artboard), chờ user duyệt GATE 2. Khu ở cột trái dưới dải Hôm nay: bảng bị đẩy 0px khi gợi ý mở đủ hai nhóm, khoảng 150px khi gợi ý một nhóm hoặc trống. Khu là phần tử chèn thử: chưa kiểm focus, bàn phím, 900–1099px sau khi sửa CSS |
| GATE 2 | 2026-12-26 | User duyệt canvas, nhận chủ đề dạng ô vuông màu kèm chữ và biểu tượng mặt trời mọc |
| 3 Khoá hành vi | 2026-12-26 | e2e-writer viết 46 test, sửa đúng ba test của 162. Orchestrator tự chạy: 194 có 45 đỏ vì thiếu tính năng, 1 xanh sẵn (AC-2 bảng chưa có sticky); 162 có 3 đỏ, 44 xanh. Chưa khoá, chờ user duyệt GATE 3 |
| GATE 3 | 2026-12-26 | User duyệt khoá 46 test của 194 và ba test đã sửa của 162. Cho phép sửa **lỗi kỹ thuật** của riêng `e2e/specs/194-todo-plan-tomorrow.spec.ts` rồi khoá lại (không đổi hành vi, câu chữ hay điều kiện kiểm), báo user từng chỗ |
| 4 Implement | 2026-12-26 | Hai lượt implementer, xong bước 1–7. Sửa lỗi kỹ thuật của e2e 194 AC-9 (bỏ một dòng chờ nút của menu đã đóng; `pressInPlan` ngay sau đã chờ đúng điều đó) và khoá lại theo quyền ở GATE 3. **AC-15 còn đỏ, chờ user:** test đòi menu ⋯ đang mở nằm trong khung khu, còn menu nổi theo 162 mở ra ngoài khu ở 1280; sửa là đổi điều kiện kiểm nên chưa làm |
| 5 Verify | 2026-12-26 | Orchestrator chạy `pnpm verify`: typecheck, 9342 unit, lock, migration, bundle xanh; e2e 1689 xanh, 1 đỏ (194 AC-15, chờ user) |
| 6 Review | 2026-12-26 | Độc lập: agent `reviewer` — không lỗi ở code sản phẩm; một must-fix là test AC-15 (test sai, UI đúng theo 162), chờ user; một nit chú thích ở `place-today-item.ts` |
| 5b Dùng thử | 2026-12-26 | `user-tester` vai member, thứ Sáu: làm được cả ba việc. Chờ user chọn: ⋯ ở dải Hôm nay không có "Đưa vào Thứ Hai"; không báo trước là việc sẽ ở cả hai nơi; sticky không có dấu "đã có kế hoạch"; tiêu đề Hôm nay không có số |
| 5c Soát màn thật | 2026-12-26 | Designer soát: đạt, không `phải sửa`; hai `nên sửa` (việc hôm trước rơi xuống đáy cột phải; dưới 900px ⋯ của dải Hôm nay không sát mép phải, có từ 192), chờ user. Chưa chụp: trạng thái bận, khay đủ 20, tên dài, viền focus |
| GATE 4, vòng 1 | 2026-12-26 | User đồng ý: sửa e2e AC-15 (không tính menu nổi khi đo khung, thêm kiểm menu nằm trọn trong cửa sổ ở 1280, 720, 375) rồi khoá lại; sửa CSS để việc hôm trước đứng ngay dưới gợi ý; thêm story 197 (lên kế hoạch từ dải Hôm nay) và bugfix 198 vào lộ trình. 194: 46/46 xanh |
| 6b Có gì mới | 2026-12-26 | Có note (hai điểm), agent `whats-new-writer`; test file nháp xanh |
| 6 Review vòng 2 | 2026-12-26 | Độc lập: agent `reviewer` — APPROVE, không must-fix hay should-fix; hai nit (chú thích CSS, chữ của AC-15) đã sửa |
| 5 Verify vòng 2 | 2026-12-26 | Đủ các phần của `pnpm verify` (chạy tách): typecheck, 9342 unit, lock, migration, bundle, e2e 1690/1690 xanh |
| 7 Đóng | 2026-12-26 | Story xong; PR để cuối chiến dịch todo-plan |
