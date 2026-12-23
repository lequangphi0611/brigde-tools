# 146 — Sửa và sắp xếp bảng việc

- Trạng thái: done
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`). Không đổi context khác, `packages/*`, danh mục tool
- Cần UI: **có**
- Cỡ: **vượt M (khoảng hai M)**. Làm thành hai lát, xem mục "Cỡ và cách tách"; mỗi AC ghi rõ thuộc lát **a** hay **b**

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (dòng 146), `docs/product/tools/todo/vision.md` (mục 7), `.claude/campaigns/todo.md`, spec `docs/features/145-todo-sticky-board/spec.md` (mục "Để lại cho story sau"), `docs/domain/bounded-contexts/task-board.md`. User chốt 2026-12-23: 146 trước 147, dùng thật sau 146; không chọn cỡ hay kéo dãn sticky; không kéo thả.

## User story
Là người ghi việc hằng ngày vào bảng Todo, tôi muốn sửa, xoá (lấy lại được), sắp xếp và dán nhiều việc một lần, để gõ nhầm không bị kẹt và bảng luôn đúng với việc tôi đang ôm.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** đang ở `/todo`, thấy một việc gõ sai, đã thừa hoặc nằm sai chỗ.
2. **Sửa:** bấm vào chữ của việc (hoặc nút ⋯ → "Sửa tên"), sửa, Enter (AC-1). Sticky thì ⋯ ở dải tên (AC-3).
3. **Xoá:** ⋯ → "Xoá". Biết đã xong: dòng biến mất và có thanh "Đã xoá … Hoàn tác" (AC-5, AC-6). Hoàn tác xong thì có câu "Đã lấy lại …" (AC-25, AC-26).
4. **Sắp xếp:** ⋯ → "Lên", "Xuống", "Chuyển sang…" (AC-17 … AC-19). Bấm ⋯ thì một hàng nút mở ngay dưới dòng đó.
5. **Tick trong sticky dài:** dòng xuống phần "Đã xong"; dải đáy sticky ghi "Đã xong (n)" và bấm được để tới đó (AC-27, AC-28).
6. **Chép việc từ nơi khác:** dán cả danh sách vào ô ghi nhanh, xem số việc, xác nhận (AC-21).
7. **Lần đầu:** không có bước mới; nút ⋯ chỉ có khi đã có sticky hoặc việc. Câu "Hiện chưa sửa hay xoá được sticky…" trong form tạo được gỡ (AC-3).
8. **Khi lỗi:** chữ đang sửa còn nguyên trong ô, bấm "Lưu" lại (AC-2, AC-4); xoá nhầm thì "Hoàn tác" (AC-5 … AC-7); sửa thứ đã bị xoá ở tab khác thì được báo (AC-29).

## Hiện trạng (đọc code 2026-12-23)

| Điều | Bằng chứng | Hệ quả cho 146 |
|---|---|---|
| Migration mới nhất là 0043, số kế tiếp **0044** (0041, 0042 thuộc PR #45) | `apps/app/src/shared/infrastructure/sqlite/migrations/0043-todo-task-board.sql` | Kiểm lại số lúc implement |
| `AddTask`, `AddSticky` trả mọi hàng khớp `clientKey` | `add-task.ts`, `add-sticky.ts` | Phải xét hàng đã xoá |
| Luật thứ tự (theo `id`) nằm ở ba nơi: `orderTasks` của domain, `orderTasks` và `withSticky` của web | `domain/todo-task.ts`, `board-logic.ts` | Đổi cả ba |
| `withNewTask` đặt việc theo `stickyId` lúc gửi, DTO chưa có `stickyId` | `board-logic.ts`, `http/todo-api.ts` | Việc đã bị chuyển đi mà câu trả lời tới muộn sẽ hiện sai sticky |
| Mỗi việc lưu xong là một lần tải lại bảng | `saved` ở `board-stores.ts` | Dán 100 dòng = 100 lần GET |
| `.sticky` và `.scroller` cắt phần tràn; menu của `MenuButton` là `position: absolute`, không portal | `StickyCard.module.css`, `apps/app/web/src/shared/ui/MenuButton.module.css` | Không dùng `MenuButton` trong sticky; dùng hàng nút tại chỗ, xem Thiết kế |
| Bỏ tick không xét giới hạn 200 | `set-task-done.ts` | Khôi phục việc theo cùng luật |
| `PATCH`, `PUT`, `DELETE` đều có sẵn ở router; `PUT` có thân bắt buộc JSON | `apps/app/src/server/api-route.ts` | Không cần đổi nền |

## Acceptance criteria

Chữ trong ngoặc kép là đề xuất, designer chốt rồi AC cập nhật theo. Dữ liệu "Given" gieo qua API thật của app fake; lỗi và trễ dựng bằng `page.route`; giờ bằng `harness.setClock`.

### Lát a — sửa, xoá, gập

AC-12, AC-13 và AC-17 … AC-29 thuộc lát b.

```gherkin
Scenario: AC-1 Sửa tên việc
  Given sticky "Việc chung" có việc A, "Nôp phiếu", C chưa xong
  When bấm vào chữ "Nôp phiếu" (hoặc nút ⋯ của dòng rồi "Sửa tên", chỉ bằng bàn phím)
  Then ô sửa hiện ngay tại dòng với đúng chữ cũ, con trỏ ở trong ô, có nút "Lưu" và "Huỷ", không hộp thoại
  When sửa thành "Nộp phiếu" rồi Enter
  Then dòng hiện "Nộp phiếu", vẫn đứng giữa A và C, chưa xong; tải lại vẫn đúng
  And focus ở nút ⋯ của dòng đó
  And id, createdAt, doneAt của việc không đổi
  When mở sửa lần nữa, đổi chữ rồi nhấn Escape hoặc bấm "Huỷ"
  Then tên cũ còn nguyên, không request nào
  And việc đã xong cũng sửa được và vẫn là đã xong

Scenario Outline: AC-2 Sửa tên việc không hợp lệ hoặc lỗi
  Given đang sửa việc "Họp"
  When <hành động>
  Then <kết quả>
  Examples:
    | hành động                                        | kết quả                                                                            |
    | xoá hết chữ hoặc chỉ còn khoảng trắng, Enter      | không request, ô còn mở, "Hãy đặt tên cho việc."                                   |
    | 201 ký tự, Enter                                  | không request, chữ còn nguyên, "Tên việc tối đa 200 ký tự, đang có 201."           |
    | không đổi gì (kể cả chỉ thêm khoảng trắng ở đầu), Enter | ô đóng, không request                                                        |
    | Enter hoặc Escape khi bộ gõ đang ghép chữ         | ô còn mở, chữ còn nguyên, không request                                            |
    | bấm ra ngoài ô                                    | ô còn mở, chữ còn nguyên, không request                                            |
    | server trả 500, mất mạng, hoặc quá 15 giây        | ô còn mở với chữ mới, "Chưa lưu được tên mới. Hãy bấm Lưu lần nữa."; Lưu lại thì xong |
    | bấm Lưu hai lần liền                              | một request                                                                        |

Scenario: AC-3 Đổi tên và màu sticky
  Given sticky "Việc chung" màu 1 có hai việc và ô ghi nhanh đang gõ dở "abc"; sticky "Dự án"
  When bấm ⋯ ở dải tên rồi "Đổi tên, màu", chọn màu 3 bằng phím mũi tên, gõ "việc Chung", Enter
  Then dải tên hiện "việc Chung" với màu 3, hai việc và chữ "abc" còn nguyên, sticky không đổi chỗ
  And đổi chỉ chữ hoa thường của chính tên đó không bị báo trùng
  And tải lại vẫn đúng; focus ở nút ⋯ của sticky
  And form tạo sticky không còn câu "Hiện chưa sửa hay xoá được sticky…"

Scenario: AC-4 Đổi tên sticky không hợp lệ hoặc lỗi
  Given đang sửa sticky "Việc chung", có sticky khác tên "Dự án"
  When lưu với tên rỗng, 41 ký tự, hoặc " dự ÁN "
  Then form còn mở, chữ và màu còn nguyên, câu lỗi như form tạo sticky
  When server lỗi
  Then "Chưa lưu được sticky. Hãy bấm Lưu lần nữa."; Lưu lại thì xong
  And "Huỷ" hoặc Escape trả về tên và màu cũ, không request

Scenario: AC-5 Xoá việc và hoàn tác
  Given sticky có A, B, C chưa xong
  When xoá B bằng ⋯ → "Xoá" (chỉ bằng bàn phím)
  Then B biến mất ngay, không hộp thoại hỏi lại, số việc chưa xong là 2, focus ở nút ⋯ của C
  And có thanh "Đã xoá “B”." với nút "Hoàn tác" và nút đóng; ô ghi nhanh không bị đẩy đi vì thanh này
  When bấm "Hoàn tác"
  Then B trở lại đúng giữa A và C, focus ở nút ⋯ của B, tải lại vẫn đúng
  When xoá A rồi xoá C, bấm "Hoàn tác" hai lần
  Then C trở lại trước, rồi A; cả hai đúng chỗ cũ
  And xoá rồi hoàn tác một việc đã xong thì nó vẫn đã xong với doneAt cũ
  And xoá A rồi C, bấm nút đóng thì chỉ bỏ mục của C, thanh hiện tiếp mục của A; đóng mục cuối thì thanh mất
  And thanh ở lại khi sang trang khác trong app rồi quay về; mất khi tải lại trang hoặc đăng xuất
  And đăng xuất rồi người khác đăng nhập trong cùng tab không thấy thanh

Scenario: AC-6 Xoá sticky và hoàn tác
  Given sticky S có 2 việc chưa xong, 1 việc đã xong, và 1 việc đã xoá riêng trước đó; bảng có thêm sticky T sau S
  When ⋯ → "Xoá sticky"
  Then S biến mất cùng các việc của nó, thanh ghi "Đã xoá sticky “S” cùng 2 việc chưa xong."
  When "Hoàn tác"
  Then S trở lại trước T với đủ 2 việc chưa xong và 1 việc đã xong; việc đã xoá riêng vẫn bị xoá
  When xoá S rồi tạo sticky mới tên "S"
  Then tạo được (sticky đã xoá không giữ tên, không tính vào 20)
  When xoá hết sticky
  Then bảng về trạng thái trống như lần đầu và thanh "Hoàn tác" vẫn bấm được
  When "Hoàn tác"
  Then sticky vừa xoá trở lại

Scenario: AC-7 Xoá hoặc hoàn tác không thành
  Given server trả 500 khi xoá việc A
  Then A còn trên bảng, có câu "Chưa xoá được “A”. Hãy thử lại."
  When server đã xoá nhưng câu trả lời bị mất và đọc lại được bảng
  Then A biến mất và thanh "Hoàn tác" vẫn hiện như xoá thành công
  When hoàn tác bị lỗi server
  Then thanh ở lại với câu "Chưa hoàn tác được. Hãy thử lại."; bấm lại thì xong
  When hoàn tác sticky "S" trong khi đã có sticky "S" mới, hoặc bảng đã đủ 20
  Then thanh ở lại và nói rõ cách gỡ: "Đã có sticky “S”. Đổi tên sticky đó rồi hoàn tác lại." / "Đã đủ 20 sticky. Xoá bớt một sticky rồi hoàn tác lại."
  When hoàn tác một việc mà sticky của nó đã bị xoá (ở tab khác, hoặc mục của sticky đã bị đóng)
  Then thanh ở lại với "Sticky chứa việc này đã bị xoá nên chưa lấy lại được việc.", đóng được, không việc nào sống lại
  And hoàn tác một việc không bị chặn bởi giới hạn 200 việc

Scenario: AC-8 Việc chưa có trên server
  Given sticky có một dòng "Đang lưu" và một dòng "Chưa lưu"
  Then hai dòng đó không có nút ⋯ và bấm vào chữ không mở ô sửa
  And nút "Xoá sticky" vô hiệu kèm lý do "Còn 2 việc chưa lưu xong. Hãy thử lại hoặc bỏ chúng trước."
  When không còn dòng nào như vậy
  Then dòng đã lưu có nút ⋯ và xoá được sticky

Scenario: AC-9 Sticky bị xoá ở tab khác khi tab này còn dòng chưa lưu
  Given tab 1 có dòng "Chưa lưu" tên "Gọi khách" trong sticky S; tab 2 xoá S
  Then tab 1 hiện một dải "Việc chưa lưu của sticky đã bị xoá" có chữ "Gọi khách" chép được và nút "Bỏ"
  And dải này hiện cả khi S là sticky cuối cùng và bảng đã về trạng thái trống
  And đóng tab 1 thì trình duyệt vẫn hỏi; bấm "Bỏ" thì dải mất và trình duyệt không hỏi nữa
  When thay vì bỏ, tab 2 hoàn tác S
  Then dòng "Gọi khách" trở lại trong S và "Thử lại" lưu được

Scenario: AC-10 Gửi lại trễ không dựng lại thứ đã xoá
  Given việc V đã lưu với clientKey K nhưng tab 1 không nhận được câu trả lời nên hiện "Chưa lưu"
  And V đã bị xoá ở nơi khác (xoá riêng, hoặc cùng sticky)
  When tab 1 "Thử lại"
  Then không việc nào được tạo hay sống lại; dòng ghi "Việc này đã được lưu rồi bị xoá." và chỉ còn nút "Bỏ"
  And gửi lại sticky đã xoá cùng clientKey cũng không tạo hay dựng lại; form giữ chữ và báo lỗi như server lỗi, bấm "Tạo sticky" lần nữa thì tạo sticky mới

Scenario: AC-11 Việc đã xong gập lại
  Given sticky có 1 việc chưa xong và 25 việc đã xong
  Then phần cuối ghi "Đã xong (25)", hiện 3 việc xong gần nhất và nút "Xem thêm việc đã xong"
  When bấm nút đó (chuột hoặc bàn phím)
  Then hiện 20 việc xong gần nhất, câu "Còn 5 việc xong cũ hơn, không hiện trên bảng.", và nút "Thu gọn" giữ focus
  When bấm "Thu gọn"
  Then còn 3 việc như lúc đầu
  And có từ 3 việc xong trở xuống thì không có nút nào
  When tick một việc
  Then nó đứng đầu phần đã xong, focus vẫn ở ô tick của nó, số ghi 26

Scenario: AC-14 Sửa và xoá khi mở hai tab
  Given cùng người mở "/todo" ở hai tab
  When tab 1 đổi tên việc, đổi màu sticky, xoá một việc rồi hoàn tác
  Then tab 2 hiện theo từng bước mà không tải lại trang, chữ đang gõ dở ở ô ghi nhanh còn nguyên
  When tab 2 đang sửa việc A thì tab 1 ghi thêm việc khác
  Then ô sửa ở tab 2 còn mở với chữ đang gõ
  When hai tab cùng đổi tên A
  Then lần lưu sau thắng, cả hai tab hiện cùng một tên
  When tab 2 lưu tên hoặc tick một việc vừa bị tab 1 xoá
  Then tab 2 nói "Việc này không còn trên bảng." và dòng biến mất, không có việc nào sống lại

Scenario: AC-15 Luật API của lát a
  Given các route ghi mới
  Then mọi route là "self", tool "todo"; thiếu JSON → 415; thân lạ, thừa trường, quá 4 KiB → 400
  And sửa, xoá, khôi phục thứ của người khác, hoặc id không tồn tại → cùng một thân 404, dữ liệu người kia không đổi
  And tick, sửa một việc đã xoá hoặc nằm trong sticky đã xoá → 404
  And xoá lặp lại không đổi deletedAt lần đầu; khôi phục lặp lại là không làm gì; cả hai trả 200
  And server kiểm lại mọi luật tên, màu, trùng tên, giới hạn 20 của AC-2, AC-4, AC-7
  And GET bảng không trả thứ đã xoá; mỗi sticky có tối đa 20 việc đã xong và doneCount là tổng thật
  And gửi lại clientKey của việc đã lưu trả đúng việc đó, kể cả khi sticky trong URL đã xoá mà việc đã chuyển sang sticky còn trên bảng
  And không dòng log nào chứa tên sticky hay tên việc

Scenario: AC-16 Nâng cấp dữ liệu 145
  Given DB ở 0043 có sticky và việc của hai người, gồm việc đã xong
  When chạy migration 0044
  Then mọi hàng và cột cũ giữ nguyên, không hàng nào bị coi là đã xoá
  And thứ tự sticky và việc hiện ra giống hệt trước khi nâng cấp
```

### Lát b — link, dấu hiệu còn việc, sắp xếp, dán nhiều dòng, điểm từ dùng thử 146a

```gherkin
Scenario: AC-12 Link trong tên việc
  Given việc "Xem https://example.com/a?b=1, rồi http://host-noi-bo:8080/x."
  Then hai URL là link mở tab mới; dấu "," và "." cuối không thuộc link; cả tên hiện đúng nguyên văn
  And bấm link chỉ mở link, không tick và không mở ô sửa; Tab tới được link
  And "javascript:alert(1)", "ftp://a.b", "file:///c:/x", "www.a.b", "https://" vẫn là chữ thường
  And sửa tên thì ô sửa hiện chữ nguyên văn gồm cả URL

Scenario: AC-13 Dấu hiệu còn việc bên dưới
  Given khung nhìn 1280×800 và một sticky có 30 việc
  Then cuối sticky có chữ "Còn việc bên dưới"
  When cuộn sticky tới cuối
  Then chữ đó mất, việc cuối hiện trọn
  And bấm vào chữ đó thì danh sách cuộn tiếp xuống
  And sticky không tràn thì không có chữ đó
  And ghi một việc mới thì việc đó hiện trọn, không bị dấu hiệu che

Scenario: AC-17 Đổi thứ tự việc bằng lên và xuống
  Given sticky có A, B, C chưa xong và X đã xong
  When mở ⋯ của A bằng bàn phím rồi bấm "Xuống" hai lần (lần sau khi lần trước đã lưu), không phải mở lại hàng nút
  Then thứ tự là B, C, A; hàng nút vẫn mở dưới A, focus vẫn ở "Xuống", nay báo vô hiệu (aria-disabled); "Lên" dùng được
  And mở ⋯ của dòng khác thì hàng nút của A đóng; Escape đóng hàng nút và trả focus về ⋯
  And trình đọc màn hình được báo vị trí mới, ví dụ "A: vị trí 3 trên 3"
  And tải lại vẫn B, C, A
  When tick C rồi bỏ tick C
  Then C về giữa B và A
  And việc ghi mới vào cuối phần chưa xong; việc đã xong không có "Lên", "Xuống", "Chuyển sang…"

Scenario: AC-18 Chuyển việc sang sticky khác
  Given sticky S có A, B; sticky T có C; sticky U có 200 việc chưa xong
  When ⋯ của A → chọn "T" ở "Chuyển sang…" → bấm "Chuyển" (chỉ đổi lựa chọn bằng phím mũi tên thì chưa chuyển)
  Then T có C, A theo thứ tự đó, S còn B, số việc chưa xong hai bên đúng; focus ở nút ⋯ của dòng kế trong S (không còn dòng nào thì ô ghi nhanh của S)
  And có thông báo "Đã chuyển “A” sang “T”."; id, createdAt của A không đổi; tải lại vẫn đúng
  When chuyển B sang U
  Then B ở nguyên S với câu "“U” đã đủ 200 việc chưa xong."
  And bảng chỉ có một sticky thì không có "Chuyển sang…"

Scenario: AC-19 Đổi thứ tự sticky
  Given sticky S, T, U theo thứ tự đó, ô ghi nhanh của T đang gõ dở
  When ⋯ ở dải tên của U → "Lên trước" hai lần (lần sau khi lần trước đã lưu)
  Then thứ tự là U, S, T; focus ở nguyên nút đó; chữ gõ dở của T còn nguyên; tải lại vẫn đúng
  And sticky đầu không lên được, sticky cuối không xuống được; sticky tạo mới đứng cuối

Scenario: AC-20 Sắp xếp lỗi hoặc đụng tab khác
  Given server trả lời chậm
  When bấm "Xuống" ba lần liền
  Then màn đổi ngay sau lần bấm đầu; các nút sắp xếp báo đang bận (aria-disabled, giữ focus) và bỏ qua lần bấm thêm
  And không có hai lệnh sắp xếp nào gửi chồng nhau; khi server trả lời, thứ tự trên màn khớp server và bấm tiếp được
  When một lần sắp xếp lỗi (500, mất mạng, quá giờ)
  Then bảng về thứ tự trước lần bấm, kể cả khi không tải lại được bảng, có câu "Chưa đổi được thứ tự. Hãy thử lại."
  When câu trả lời bị mất nhưng server đã đổi, và đọc lại được bảng
  Then bảng hiện thứ tự mới của server, không bị dời thêm lần nữa
  When việc mốc vừa bị xoá hoặc chuyển ở tab khác
  Then bảng tải lại với "Bảng vừa đổi ở nơi khác. Hãy thử lại.", không việc nào mất
  When việc mốc vừa được tick xong ở tab khác
  Then lệnh vẫn thành công

Scenario: AC-21 Dán nhiều dòng thành nhiều việc
  Given ô ghi nhanh đang có chữ "gõ dở"
  When dán đoạn 5 dòng, trong đó có dòng trống, xuống dòng kiểu Windows và khoảng trắng hai đầu
  Then chưa gửi gì; dưới ô ghi nhanh có "Dán 4 dòng thành 4 việc?" kèm các dòng sẽ ghi, nút "Thêm 4 việc" (đang giữ focus) và "Huỷ"
  When Enter
  Then sticky có thêm đúng 4 việc theo thứ tự đã dán, chữ "gõ dở" còn nguyên và con trỏ về ô ghi nhanh
  When dán lại rồi "Huỷ" hoặc Escape
  Then không việc nào được ghi, chữ "gõ dở" còn nguyên, con trỏ về ô ghi nhanh
  And dán một dòng (kể cả có xuống dòng ở cuối) thì chữ vào ô như bình thường, không hỏi

Scenario: AC-22 Đoạn dán không hợp lệ
  When dán đoạn có dòng thứ 3 dài 245 ký tự
  Then không ghi việc nào, "Dòng 3 dài 245 ký tự, tối đa 200. Hãy sửa rồi dán lại."
  Given sticky còn chỗ cho 2 việc (tính cả dòng đang lưu và chưa lưu)
  When dán 3 dòng
  Then không ghi việc nào, "Sticky chỉ còn chỗ cho 2 việc, đang dán 3 dòng."
  When sticky đầy lên ở tab khác trong lúc đang gửi
  Then việc nào chưa lưu được thành dòng "Chưa lưu" với lý do đủ 200, không mất chữ

Scenario: AC-23 Dán nhiều dòng khi mạng hoặc server lỗi
  Given ghi việc trả lỗi 500
  When dán và xác nhận 10 dòng
  Then có 10 dòng "Chưa lưu" đúng thứ tự và nút "Thử lại tất cả" ở sticky
  When hết lỗi và bấm "Thử lại tất cả"
  Then đủ 10 việc, mỗi việc một bản, đúng thứ tự
  And nút đó chỉ có khi sticky có từ hai dòng "Chưa lưu"
  And ghi 50 dòng không lỗi, server trả lời nhanh, thì số lần đọc bảng ít hơn hẳn 50 và có một lần đọc sau khi hàng chờ cạn

Scenario: AC-24 Luật API đặt chỗ
  Given route đặt chỗ của việc và của sticky
  Then gửi lại cùng một lệnh cho cùng một thứ tự; việc đã xong và đã xoá giữ vị trí tương đối
  And sticky đích hoặc việc của người khác, đã xoá → 404; việc mốc không ở sticky đích hoặc đã xoá → 409, việc mốc đã xong → vẫn đặt được; đích đủ 200 việc chưa xong → 409
  And đặt chỗ trong cùng sticky không bị chặn bởi giới hạn 200; đặt trước chính nó → 400
  And lỗi giữa chừng không để lại thứ tự dở dang

Scenario: AC-25 Hoàn tác xong thì báo đã lấy lại
  Given vừa xoá việc B
  When bấm "Hoàn tác" và server làm xong
  Then khay có câu "Đã lấy lại “B”." với nút "Đóng"; focus vẫn ở nút ⋯ của B như AC-5
  And với sticky thì câu là "Đã lấy lại sticky “S”."
  And lấy lại một việc đã xong đang nằm trong phần gập thì câu vẫn hiện, focus về ô ghi nhanh của sticky đó
  And câu ở lại tới khi bấm "Đóng", có thông báo hay lỗi mới, xoá thứ khác, tải lại trang hoặc đăng xuất
  And hoàn tác lỗi thì không có câu này

Scenario: AC-26 Bấm đúp "Hoàn tác" chỉ lấy lại một lần xoá
  Given đã xoá A rồi C
  When bấm đúp "Hoàn tác", kể cả khi server trả lời xong giữa hai lần bấm
  Then chỉ C trở lại; A vẫn bị xoá
  And khay có "Đã lấy lại “C”." và thanh "Đã xoá “A”." với "Hoàn tác" ở dạng nút phụ, không chồng lên chỗ nút vừa bấm
  When bấm nút phụ đó
  Then A trở lại
  And còn nhiều lần xoá trước thì bấm đúp nút phụ cũng chỉ lấy lại một lần
  And đóng câu "Đã lấy lại …" hoặc xoá thêm thứ khác thì "Hoàn tác" lại là nút chính ở chỗ cũ

Scenario: AC-27 Tick trong sticky dài thì thấy "Đã xong (n)" ở đáy
  Given khung nhìn 1280×800, sticky có 30 việc chưa xong, chưa có việc đã xong
  Then đáy sticky không có "Đã xong"
  When tick việc đầu tiên
  Then đáy sticky ghi "Đã xong (1)" ngay, không chờ server; ô ghi nhanh không dời chỗ
  When bấm "Đã xong (1)" ở đáy (chuột hoặc bàn phím)
  Then danh sách cuộn bên trong sticky tới phần đã xong và việc vừa tick hiện trọn; trang không cuộn
  And focus ở nút "Xem thêm việc đã xong", không có nút đó thì ở ô tick của việc xong đầu tiên; phần gập không tự mở
  And sticky không tràn thì không có dải đáy: "Đã xong (n)" trong danh sách đã nhìn thấy

Scenario Outline: AC-28 Dải đáy khi vừa có việc đã xong vừa còn việc bên dưới
  Given sticky tràn, có việc đã xong
  When <chỗ đang cuộn>
  Then dải đáy, một dòng cao không đổi, hiện <chữ>
  Examples:
    | chỗ đang cuộn                                                       | chữ                                   |
    | còn việc chưa xong ở dưới, tiêu đề "Đã xong" cũng ở dưới            | "Đã xong (n)" và "Còn việc bên dưới"  |
    | mọi việc chưa xong đã hiện, tiêu đề còn ở dưới                      | chỉ "Đã xong (n)"                     |
    | thấy tiêu đề, còn việc đã xong ở dưới                               | chỉ "Còn việc bên dưới"               |
    | đã mở 20 việc xong, tiêu đề khuất phía trên, chưa tới cuối          | "Đã xong (n)" và "Còn việc bên dưới"  |
    | tới cuối, tiêu đề khuất phía trên                                   | chỉ "Đã xong (n)"                     |
    | tới cuối, thấy tiêu đề                                              | trống                                 |
  And mỗi chữ là một nút riêng: "Đã xong (n)" cuộn tới tiêu đề (lên hoặc xuống), "Còn việc bên dưới" như AC-13
  And nút vừa bấm biến mất thì focus vào một dòng đang hiện, không rơi về đầu trang

Scenario: AC-29 Sửa thứ đã bị xoá ở tab khác
  Given tab 2 đang mở ô sửa việc A, tab 1 xoá A và tab 2 đã nhận được bảng mới
  When tab 2 bấm "Lưu", dù đã đổi chữ hay chưa
  Then khay ghi "Việc này không còn trên bảng.", dòng mất, focus về ô ghi nhanh của sticky đó
  And "Huỷ" hoặc Escape thì dòng mất, không câu nào
  Given tab 2 đang mở form sửa sticky S, tab 1 xoá S
  When tab 2 nhận được bảng mới, hoặc bấm "Lưu" trước khi nhận được
  Then form mất cùng S, khay ghi "Sticky này không còn trên bảng.", không có câu "Hãy bấm Lưu lần nữa."
  And focus về nút ⋯ của sticky kế (không có thì sticky trước, bảng trống thì ô tên của form tạo)
  And trong mọi trường hợp trên, đang gõ ở chỗ khác thì focus không bị kéo đi
```

| AC | Lát | Khoá bằng | File |
|---|---|---|---|
| AC-1 … AC-9, AC-11, AC-14 | a | e2e | `e2e/specs/146a-todo-edit-delete.spec.ts` |
| AC-10 | a | e2e (việc) + unit (sticky, cả hai cách xoá) | như trên; `task-board.test.ts` của context |
| AC-11 (số đã xong khi đang tick) | a | thêm unit | `board-logic.test.ts` của feature `board` |
| AC-2 (phím) | a | thêm unit `quick-add-keys.test.ts` (Escape khi ghép chữ) | như trên |
| AC-15 | a | unit (use case, API với SQLite `:memory:`); 404 chéo người thêm một e2e | `todo-api.test.ts`, `task-board.test.ts` |
| AC-16 | a | unit | `migrations.test.ts` |
| AC-12, AC-13, AC-17 … AC-23, AC-25 … AC-29 | b | e2e | `e2e/specs/146b-todo-arrange.spec.ts` |
| AC-12 (bảng biên URL) | b | thêm unit hàm thuần tách link | `link-parts.test.ts` của feature `board` |
| AC-20 (tính thứ tự), AC-23 (tải lại khi cạn), AC-21/22 (tách dòng) | b | thêm unit thuần | `board-logic.test.ts`, `quick-add-queue.test.ts`, `paste-lines.test.ts` |
| AC-24 | b | unit | `todo-api.test.ts`, `task-board.test.ts`, test repository |
| AC-25, AC-26 (khi nào câu mất, khi nào là nút phụ) | b | thêm unit | `dock-store.test.ts`, `board-writes.test.ts` |
| AC-28 (sáu trường hợp) | b | thêm unit hàm thuần; e2e chỉ cần dòng 1, 3, 6 của bảng | `bottom-strip.test.ts` của feature `board` |
| AC-29 (404 thì bỏ câu lỗi tick của việc đó; luôn gửi khi dòng không còn trên bảng) | b | thêm unit | `board-writes.test.ts`, `board-logic.test.ts` |

Kiểm tay trên Windows, e2e không chứng minh được: Unikey/EVKey trong ô sửa (Enter, Escape giữa từ), và chế độ gửi chữ qua clipboard của bộ gõ không kích hoạt câu hỏi dán.

## E2e đã khoá: rà từng test

Đã đọc toàn bộ `e2e/specs/145-todo-sticky-board.spec.ts` (41 test) và tìm `todo` trong mọi e2e: chỉ thêm `e2e/specs/088-worklog-tool-shell.spec.ts` (dòng 139, 273, danh sách tool; không đổi). Đây là rà bằng đọc, cộng một phép thử nhỏ nêu ở dưới; `pnpm verify` cuối mỗi lát mới là bằng chứng.

**Phải re-lock: đúng một dòng, thuộc lát b, user đã đồng ý (câu 2). Lát a không re-lock e2e nào.**

| Test | Dòng | Hiện tại | Sửa tối thiểu |
|---|---|---|---|
| "AC-8 Thẻ HTML, chữ Nhật và URL hiện nguyên văn" | **654** | trong sticky không có thẻ `a` | có đúng một thẻ `a`, `href` là `https://a.b` |

Dòng 650, 652 (tên hiện nguyên văn) và 653 (không có thẻ `b`) **giữ nguyên**. Đã thử bằng Playwright: bộ chọn `getByText(tên, { exact: true })` vẫn khớp khi URL nằm trong thẻ `a` con, miễn là phần tử chứa tên không có thêm chữ nào (icon link phải ẩn và không có chữ).

**Không phải re-lock, nhưng ràng buộc thiết kế:**

| Test (dòng) | Ràng buộc |
|---|---|
| AC-11 (809–810, 834, 838–841), AC-12 (859, 879), AC-14 (967) | Ngay sau khi tick và sau khi tải lại, **ít nhất hai** việc xong gần nhất phải hiện, chữ "Đã xong (n)" giữ nguyên. Hiện 3 là đủ. Gập hết mặc định thì phải re-lock cả bốn test này |
| AC-11 (814, 822, 829) | Focus ở lại ô tick khi dòng đổi phần; giữ một danh sách chung cho hai phần |
| AC-11 (820) | Bỏ tick về đúng chỗ cũ: tick không được đổi `position` |
| AC-13 (903, 911) | Mỗi tên sticky chỉ xuất hiện **một lần** dưới dạng chữ trong các sticky. Không vẽ sẵn danh sách "Chuyển sang…" hay `<select>` trong từng dòng khi hàng nút đóng; tooltip không lặp tên |
| AC-13 (905, 909) | Dấu hiệu "Còn việc bên dưới" không che việc vừa ghi; việc thứ 60 vẫn ngoài khung nhìn |
| AC-13 (938) | Hiện đủ 200 việc chưa xong; không cắt bớt |
| AC-5 (336–338) | Nút ⋯ ở dải tên có chỗ cố định, không đẩy ô ghi nhanh khi nhãn "chưa lưu" hiện |
| AC-8 (620) | Ô ghi nhanh vẫn là `input` một dòng (test chỉ miễn thẻ `INPUT` khỏi kiểm tràn); dán nhiều dòng bắt ở sự kiện `paste`, không đổi sang `textarea` |
| AC-2, AC-9 (220, 666) | Không dùng `role="dialog"` khi chỉ tạo, ghi |
| AC-1 (198–199) | Bảng trống vẫn ẩn "Thêm sticky" và không có "Huỷ" |
| AC-9, AC-10 (120, 668) | Form sửa sticky dùng testid riêng, không dùng lại `todo-sticky-color`, `todo-sticky-name` |
| AC-15 (1022) | GET trả cùng kết quả khi không có gì đổi |
| `quickAdd` (86), `sticky` (84) | Ô sửa không được có tên truy cập bắt đầu "Ghi việc vào" |

**Rà thêm cho AC-25 … AC-29** (đọc hết `e2e/specs/146a-todo-edit-delete.spec.ts`, 37 test, và các test 145 về "Đã xong", focus, bố cục): **không test nào chắc chắn vỡ, không cần re-lock thêm**, miễn là giữ các ràng buộc sau.

| Test (dòng) | Ràng buộc |
|---|---|
| 146a AC-5 (543–548) | Sau lần hoàn tác đầu, `todo-undo` vẫn ghi nguyên "Đã xoá “A”." và nút phụ vẫn là `todo-undo-action`. Đây là test duy nhất hoàn tác hai lần liền |
| 146a AC-5 (527, 548), AC-7 (722, 746, 820) | Hết mục thì `todo-undo` phải mất hẳn: câu "Đã lấy lại …" là phần tử riêng **ngoài** `todo-undo`, testid riêng |
| 146a AC-5 (546) | Khoá bấm sau khi hoàn tác dùng thuộc tính `disabled` thật (Playwright tự chờ), không im lặng bỏ cú bấm: bỏ im lặng thì dòng 548 đỏ |
| 146a AC-5 (542) | "Còn 1 lần xoá trước đó." giữ nguyên khi chưa hoàn tác lần nào |
| 146a AC-5 (554–558) | Nút đóng vẫn bỏ từng mục |
| 146a AC-5 (506, 521, 526), AC-7 (716, 738, 759) | Khay không đẩy bảng; focus về ⋯; lỗi hoàn tác thì thanh còn đủ chữ |
| 146a AC-5 đăng xuất (612–613) | Xoá cả câu "Đã lấy lại …" khi đăng xuất |
| 146a AC-11 (973–992) | Mỗi sticky chỉ **một** `todo-done-toggle`, giữ focus sau khi bấm: dải đáy không lặp lại nút này |
| 146a AC-11 (977, 1006–1010), 145 AC-11 (809–829) | Gập vẫn hiện 3 việc, "Đã xong (n)" đúng số, focus ở ô tick. Không đổi thành gập hết |
| 145 AC-13 (903–912) | Dải đáy nằm ngoài vùng cuộn, không lặp tên sticky; dòng vừa ghi vẫn hiện trọn sau khi dải xuất hiện |
| 145 AC-8 (613–623) | Dải đáy không làm sticky cuộn ngang |
| 146a AC-2 (345–350) | Lưu không đổi chữ vẫn không gửi request khi việc **còn** trên bảng |
| 146a AC-14 (1073–1092) | Câu "Việc này không còn trên bảng." ở `todo-board-error`, giữ nguyên chữ |

**Unit (không khoá) phải sửa kỳ vọng:** lát b thêm hai route vào bảng ở `apps/app/src/server/api-route.test.ts`. Lát a (đã sửa): bảng route ở `apps/app/src/server/api-route.test.ts` (414–417); `apps/app/src/server/todo-api.test.ts` (61); `user_version` 43 → 44 ở `apps/app/src/cli/user/run-user.test.ts` (190); các test DTO và thứ tự của feature `board` và context `task-board`.

## Thiết kế kỹ thuật (đề xuất)

**API** (tool `todo`, mức `self`, thân tối đa 4 KiB)

| Route | Lát | Thân → kết quả |
|---|---|---|
| `GET /api/todo/board` | a | sticky thêm `position`, `doneCount`; việc thêm `stickyId`, `position`; tối đa 20 việc đã xong mỗi sticky |
| `PATCH /api/todo/tasks/:id` | a | `{ title }` → việc; `400 invalid_title`, `404 task_not_found` |
| `PATCH /api/todo/stickies/:id` | a | `{ name, color }` → sticky; `400 invalid_name` / `invalid_color`, `404 sticky_not_found`, `409 sticky_name_taken` |
| `PUT /api/todo/tasks/:id/deleted` | a | `{ deleted }` → `{ ok: true }`; `404`, khôi phục khi sticky đã xoá `409 sticky_deleted` |
| `PUT /api/todo/stickies/:id/deleted` | a | `{ deleted }` → `{ ok: true }`; `404`, khôi phục `409 sticky_name_taken` / `sticky_limit` |
| hai `POST` của 145 | a | thêm `409 task_deleted` / `sticky_deleted` khi `clientKey` khớp thứ đã xoá |
| `PUT /api/todo/tasks/:id/place` | b | `{ stickyId, beforeId: id \| null }` → `{ ok: true }`; `400 invalid_input`, `404`, `409 place_changed` / `task_limit` |
| `PUT /api/todo/stickies/:id/place` | b | `{ beforeId: id \| null }` → `{ ok: true }`; `400 invalid_input`, `404`, `409 place_changed` |

**Migration 0044**, một file cho cả hai lát (chỉ `ALTER TABLE … ADD COLUMN`, không dựng lại bảng). Đã chạy thử trên SQLite 3.54.1 trong bộ nhớ:
- `todo_sticky`, `todo_task`: thêm `position INTEGER NOT NULL DEFAULT 0`, rồi `UPDATE … SET position = id`; thêm `deleted_at TEXT` (NULL = còn).
- Đặt cả `position` ở lát a dù lát b mới dùng: rollback qua bản có migration mới sẽ khôi phục DB lúc deploy và mất việc ghi sau đó (`docs/operations/README.md`). Lát b không có migration thì rollback b → a không mất gì. Khi 0044 đã cài lên máy thật thì coi là **bất biến kể cả chưa merge**: cần đổi thì thêm 0045. Đổi lại lát a phải ghi `position` khi thêm và xếp theo nó ngay.

**Xoá mềm.** Xoá chỉ đặt `deleted_at`; id và `clientKey` còn nguyên, nên hoàn tác giữ id (147 tham chiếu `{kind, id}`) và gửi lại trễ bị nhận ra.
- Xoá sticky **chỉ đánh dấu sticky**, không đánh dấu từng việc. Việc "còn trên bảng" = việc chưa xoá **và** sticky chưa xoá. Nhờ vậy hoàn tác sticky trả đúng những việc đang có, không dựng lại việc đã xoá riêng.
- Hàng đã xoá không tính vào trùng tên và giới hạn. Khôi phục việc không xét giới hạn 200, như bỏ tick.
- Phương thức đọc và ghi của repository **mặc định bỏ qua** hàng đã xoá và việc trong sticky đã xoá; chỉ khôi phục, tìm `clientKey` và dời vị trí (lát b) có phương thức riêng thấy chúng. Nhờ vậy use case mới không thể quên lọc.
- Gửi lại: tìm `clientKey` **trước** khi kiểm sticky trong URL; "đã xoá" xét theo `deleted_at` của việc và của sticky **hiện tại** của nó, không theo sticky trong URL. Web nhận `sticky_deleted` khi tạo sticky thì bỏ khoá đang giữ trong `use-create-sticky.ts`, nếu không mọi lần bấm sau đều lỗi.
- Chưa dọn hàng đã xoá. Tên việc còn trong `app.db`: ghi vào hướng dẫn tool.
- *Đã cân nhắc:* xoá thật, hoàn tác bằng cách tạo lại → đổi id, mất `createdAt`, gửi lại trễ dựng lại việc. Trì hoãn gửi lệnh xoá tới khi thanh hoàn tác đóng → đóng tab là lệnh mất, tab khác vẫn thấy việc.

**Thứ tự.** `position` tăng dần trong phạm vi một sticky (việc) hoặc một người (sticky), xếp theo `(position, id)`.
- Thêm mới, chuyển tới: `max(position) + 1` trên **mọi** hàng của phạm vi (cả đã xong, đã xoá), tính trong cùng transaction với lần ghi; không bao giờ dựa vào `DEFAULT 0`.
- Việc mốc là việc bất kỳ chưa xoá của sticky đích, kể cả vừa được tick xong ở tab khác.
- Đặt X trước M: trong một transaction, mọi hàng của phạm vi đó có `position >= position(M)` cộng 1, rồi X nhận vị trí cũ của M. Hai câu `UPDATE`; việc đã xong và đã xoá tự giữ chỗ tương đối nên bỏ tick và hoàn tác về đúng chỗ.
- **Port (lát b):** thêm `placeTask(userId, taskId, stickyId, beforeId | null)` và `placeSticky(userId, stickyId, beforeId | null)`; mỗi phương thức tự dời hàng của phạm vi, **gồm cả hàng đã xong và đã xoá**. Không ghép từ phương thức có sẵn: chúng đều lọc `LIVE_TASK`, dời thiếu hàng đã xoá thì hai việc trùng `position` và hoàn tác về sai chỗ. Use case kiểm sticky đích và mốc bằng `findSticky`, `findTask` (chỉ thấy thứ còn trên bảng) rồi mới gọi, trong một `UnitOfWork.run`. Sửa chú thích đầu port. Bản trong bộ nhớ có sẵn `moveTask` chỉ cho test: thay bằng `placeTask`.
- X vừa được tick xong ở tab khác thì vẫn đặt được và không xét giới hạn 200 (chỉ xét khi X chưa xong và sang sticky khác).
- Xoá B giữa A và C rồi đổi thứ tự, hoàn tác B: "Lên" ở C cho C, A, B; "Xuống" ở A cho B, C, A. Cả hai đúng, vì lệnh khác nhau ("trước A" và "cuối"); không trùng vị trí (đã thử trên SQLite).
- Lệnh nói **đích** ("trước M", "cuối"), không nói "lên một": gửi lại cho cùng thứ tự (đã thử). Web tính M từ danh sách đang hiện, tức chỉ tính việc chưa xong.
- *Đã cân nhắc:* lệnh `up`/`down` → gửi lại dời hai lần. Gửi cả danh sách id → hai tab ghi đè nhau, việc mới ở tab kia bị rớt khỏi danh sách. Số thập phân xen giữa → hết độ chính xác, phải đánh số lại.

**Web, sửa và xoá:** không hiện trước khi server trả lời; ô sửa đóng khi đã lưu, nên không cần hàng chờ mới. Thành công thì vá cache bằng `patchBoard` rồi tải lại; sửa sticky **chỉ vá `name` và `color`**, không thay cả sticky (câu trả lời có thể cũ hơn danh sách việc). Kết quả chưa rõ của lệnh xoá: đọc lại bảng, không còn thấy việc thì coi là đã xoá và vẫn đưa vào hoàn tác. Đổi người giữa chừng thì bỏ kết quả, như `use-create-sticky.ts`. Các lần xoá chờ hoàn tác là một ngăn xếp ở store cấp module, gắn theo username, không vào `localStorage`.

**Web, sắp xếp (lát b):** mỗi lúc chỉ một lệnh, không có hàng lệnh. Lệnh đang gửi là **một biến**, áp lên bảng lúc vẽ bằng hàm thuần (như ý định tick), chưa ghi vào cache; thành công thì vá cache bằng chính hàm đó rồi tải lại, lỗi thì bỏ biến và tải lại. Đang gửi thì bỏ qua lần bấm thêm. Không vá cache trước khi server nhận: lần đọc bảng do kênh đẩy hoặc poll trả về giữa chừng sẽ ghi đè làm dòng nhảy về, và khi mất mạng thì không tải lại được để trả về thứ tự cũ. Hàm này phải tính lại `position` của các dòng đang có, không chỉ đảo mảng: `orderTasks` và `withSticky` ở `board-logic.ts` xếp lại theo `position`. Chuyển xong thì đóng hàng nút của việc đó, nếu không nó mở sẵn ở sticky đích (khoá `menuKeys.task` theo `clientKey`).

**Số việc đã xong:** `doneCount` hiện = số của server, cộng hoặc trừ 1 cho mỗi ý định tick **khác** trạng thái đang có trong cache. `withTask` cập nhật `doneCount` theo chênh lệch `doneAt` cũ và mới, nên không đếm hai lần khi bảng đã tải lại trước.

**Hàng chờ ghi nhanh:** `saved` chỉ vá cache; tải lại một lần khi `pump` hết dòng `queued`, kể cả khi dòng cuối lỗi (lát b; hiện `saved` ở `board-stores.ts` tải lại sau mỗi việc). Từ lát a, `withNewTask` kiểm trùng id trên **cả bảng**, đã có thì giữ nguyên chỗ (việc có thể đã được chuyển); chưa có thì đặt theo `task.stickyId` server trả. Dòng có `stickyId` không còn trên bảng thì hiện ở dải AC-9. Mỗi lần ghi vẫn phát chủ đề `todo.board` về chính tab này, gộp theo 200ms (`apps/app/src/server/push/push-hub.ts`), nên bảng vẫn được đọc vài lần trong lúc gửi; chấp nhận, **không sửa kênh đẩy**. Server chậm hơn 200ms mỗi việc thì số lần đọc có thể gần bằng số dòng.

**Dán nhiều dòng:** đi qua đúng hàng chờ này, mỗi dòng một `clientKey`; không thêm API gộp. *Đã cân nhắc:* API ghi cả lô → gọn mạng hơn nhưng có thêm kiểu lỗi "một phần lô" và một đường thử lại thứ hai; server ở localhost hoặc LAN nên không đáng.
- Số còn chỗ = `max(0, 200 − số việc chưa xong đang hiện)`, vì sticky vượt 200 được sau hoàn tác hoặc bỏ tick. Còn 0 thì dùng câu đủ 200 đang có của ô ghi nhanh, không ghi "còn chỗ cho 0 việc".
- Số thứ tự dòng trong câu lỗi đếm theo đoạn dán gốc, **kể cả dòng trống**, để tìm lại được; "đang dán m dòng" chỉ đếm dòng có chữ.
- "Thử lại tất cả" gọi `retry` lần lượt theo thứ tự hiện, bỏ qua dòng `task_deleted` (dòng đó chỉ có "Bỏ", hàng chờ hiện vẫn cho gửi lại). Dòng đó cũng không tính vào "từ hai dòng Chưa lưu".

**Khay sau hoàn tác (AC-25, 26):** `DockState` hiện chỉ có `boardError`, `undoError`; thêm `notice`, dùng chung cho "Đã lấy lại …" và "Đã chuyển …". Ba thứ này thay nhau ở dòng trên, khay vẫn tối đa hai dòng. Khi `notice` là câu lấy lại, thanh `todo-undo` chuyển nút "Hoàn tác" sang **đầu dòng bên trái**, dạng `ghost`; chỗ cũ bên phải để trống. Đổi theo bề ngang, không đổi thứ tự hai dòng, vì chiều cao dòng thay đổi theo độ dài tên nên đổi theo chiều dọc vẫn có thể chồng lên chỗ vừa bấm. Thêm: sau mỗi lần lấy lại, nút `disabled` 500ms (bấm đúp nút phụ thì vị trí không cứu được), và là phần tử mới để giữ phím Enter không bấm tiếp. *Đã cân nhắc:* chỉ khoá 500ms, giữ chỗ → bấm chậm hơn vẫn nhầm, trái với điều user chốt.

**Dải đáy sticky (AC-13, 27, 28):** một dải 28px ngoài vùng cuộn, dưới `.scroller`, có mặt suốt lúc sticky tràn (kể cả khi trống chữ) để cuộn tới cuối không làm vùng cuộn nhảy. Chữ do một hàm thuần quyết từ số đo: "Đã xong (n)" khi n > 0 và tiêu đề khuất; "Còn việc bên dưới" khi còn dòng ở dưới, trừ khi tiêu đề ở dưới mà mọi việc chưa xong đã hiện. Xét tràn theo chiều cao **chưa trừ dải**, nếu không dải tự làm sticky tràn rồi bật tắt liên tục. Đo lại khi cuộn, đổi danh sách, đổi cỡ. Dải xuất hiện làm vùng cuộn thấp đi: bước cuộn tới dòng vừa ghi (`revealKey` ở `StickyCard.tsx`) phải tính sau khi có dải. *Đã cân nhắc:* ghim chính dòng tiêu đề bằng `position: sticky` → không thêm phần tử, nhưng che dòng bên dưới và thành hai dòng ở đáy khi cộng thêm AC-13.

**Sửa thứ đã bị xoá (AC-29):** `renameTask` gặp 404 thì gọi thêm `tickQueue.forget(taskId)`. Dòng chỉ còn hiện nhờ `holdEditing` thì "Lưu" luôn gửi, bỏ qua `skipRename`: server trả 404 thì báo, trả 200 (việc xong cũ bị cắt khỏi 20) thì như lưu thường. Focus về ô ghi nhanh sau 404 phải xét theo kết quả lưu, vì `setRowEditing` đang xét theo bảng lúc bấm. `editSticky` thêm kết quả `gone`. Sticky đang sửa biến mất do bảng mới thì phát hiện ở `TodoBoardPage`, vì `StickyCard` đã bị gỡ.

**Nút ⋯:** bấm thì một **hàng nút mở tại chỗ**, ngay dưới dòng việc hoặc dải tên (`aria-expanded`, không phải `role="menu"`); cả bảng mỗi lúc một hàng mở; Escape đóng và trả focus về ⋯. Mở ở cuối vùng cuộn thì cuộn cho hàng nút hiện trọn. Không đụng `MenuButton`. Mỗi dòng chỉ thêm **một** điểm dừng Tab khi đóng (sticky có thể có 200 dòng).
- "Chuyển sang…" là `<select>`, chỉ vẽ khi hàng nút mở, **kèm nút "Chuyển"**. Không chuyển ngay ở sự kiện đổi lựa chọn: trên Windows phím mũi tên đổi giá trị của `<select>` đang đóng ngay, nên người dùng bàn phím sẽ chuyển nhầm.
- *Đã cân nhắc:* thêm kiểu định vị `fixed` cho `MenuButton` → không đẩy dòng dưới, nhưng phải lo toạ độ, cuộn và sửa component dùng chung.

**Chữ bấm để sửa** không phải `<button>`: lát b đặt `<a>` bên trong. Dùng phần tử thường có `onClick`; đường bàn phím là ⋯ → "Sửa tên".

**Link:** hàm thuần tách tên thành đoạn chữ và đoạn link lúc hiện, không lưu gì. Bắt `http://` hoặc `https://` tới khoảng trắng, `<`, `>`, `"` hoặc ký tự ngoài ASCII (cùng quy ước `packages/core-translate/src/domain/protected-spans.ts`, để chữ Nhật liền sau không dính vào); bỏ dấu câu cuối, giữ ngoặc đóng khi có ngoặc mở tương ứng; kiểm lại bằng `new URL` và giao thức; URL có `user@` thì để chữ thường. `target="_blank" rel="noopener noreferrer"` để không lộ địa chỉ nội bộ của app.

**Tick một việc đã bị xoá (404):** không hiện câu "Hãy tick lại", chỉ báo việc không còn và tải lại.

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Đã xoá, Hoàn tác, Vị trí, Đặt chỗ, Dán nhiều dòng.
- **Invariant thêm, đổi** (đã ghi nháp ở `docs/domain/bounded-contexts/task-board.md`): thứ tự theo `position` thay cho `id`; xoá mềm; hàng đã xoá không tính vào trùng tên, giới hạn; giới hạn 200 xét khi ghi mới và chuyển tới, không xét khi bỏ tick, hoàn tác. AC-25 … AC-29 không thêm thuật ngữ hay invariant.
- **Use case mới:** `RenameTask`, `EditSticky`, `SetTaskDeleted`, `SetStickyDeleted` (a); `PlaceTask`, `PlaceSticky` (b). Port `TaskBoardRepository` thêm phương thức (lát b: `placeTask`, `placeSticky`); không port mới, không hệ ngoài, không event.
- **ADR:** không cần. Migration theo ADR-0008, đồng bộ tab theo ADR-0037; không quyết định nào khó đảo ngược.

## Tương thích story sau
- **147:** id của việc sống sót qua sửa, chuyển, xoá, hoàn tác nên tham chiếu `{kind, id}` luôn đúng. Đề xuất: mục Hôm nay trỏ tới việc đã xoá thì không hiện, hoàn tác thì hiện lại; không xoá hàng tham chiếu. GET bảng chỉ có 20 việc xong mỗi sticky, nên 147 phải trả tên của mục Hôm nay trong chính phần Hôm nay, không tra trong `tasks`. Hàng nút ⋯ là chỗ đặt "Đưa vào Hôm nay".
- **148:** sticky issue ghim ở vị trí cố định, không nằm trong `todo_sticky`, không dùng API đặt chỗ và không làm mốc cho sticky khác.
- **150:** cờ và hạn thêm vào `PATCH /api/todo/tasks/:id`.
- **152:** đếm thẳng từ bảng, **gồm cả hàng đã xoá**, nếu không việc xong rồi xoá sẽ biến mất khỏi số đo. Sửa, sắp xếp không lưu mốc giờ, nên "ngày có thao tác" vẫn chỉ gồm tạo, xong, chọn Hôm nay (đúng định nghĩa M1 của vision).

## UI (nếu có)
Canvas đã duyệt (riêng tư): https://claude.ai/artifact/HDYun3P7md1yAn4cSwsG3h. Khung lát a: `Main`, `ViecMo`, `HoanTac`, `StickyMo`, `XoaHet`, `HepA`, `SuaA`, `DongA`, `ThanhA`; lát b: `BangB`, `ChuyenB`, `DanB`, `ThuTuB`, `HepB`, `HangB`, `DanDongB`, `LinkB`, `BaoB` (đuôi `Toi` là theme tối). Không token mới. Lớp `x-*` trên canvas chỉ để vẽ. **Chờ design:** AC-25 … AC-29 (khay sau hoàn tác, dải đáy gộp, câu sticky không còn); mô tả dưới đây về ba chỗ đó là đề xuất.

**Bố cục**
- ⋯ của việc: cột 3 của dòng, 28×24, luôn hiện, `--ink-muted`; cột `minmax(28px, auto)` để chữ không xuống dòng khác khi "Đang lưu" thành ⋯. ⋯ của sticky: cuối dải tên, 28×28, `--ink`; dải tên không cao thêm.
- Dòng đang mở hàng nút hoặc đang sửa: nền `--sticky-strong`; chữ việc đã xong trên nền này là `--ink`.
- Hàng nút việc: "Sửa tên", (b) "Lên", "Xuống", "Xoá" tách sang phải; dòng dưới (b): select + "Chuyển". Hàng nút sticky: "Đổi tên, màu", "Xoá sticky" tách sang phải; dòng dưới (b): "Lên trước", "Xuống sau". 147 và 150 thêm nhóm ở trên cùng, giờ không vẽ.
- Ô sửa việc: một dòng, thay chữ tại chỗ; lỗi ở giữa, "Lưu"/"Huỷ" ở dưới. Form sửa sticky thay dải tên, nền cả sticky theo màu đang chọn.
- Khay thông báo: `position: fixed`, đáy khung nhìn, giữa vùng nội dung, nền `--bg`, viền `--border-strong`, không bóng. Tối đa hai dòng: thông báo hoặc lỗi mới nhất ở trên, hoàn tác ở dưới. Khi khay hiện, trang có thêm đệm dưới để dòng cuối không bị che. Mọi lỗi của bảng (AC-7, AC-20) hiện ở đây; lỗi tick của 145 giữ trong sticky.
- Việc mồ côi (AC-9): `Notice` cảnh báo trên lưới, trên cả lời dẫn khi bảng trống.
- Đã xong: nút "Xem thêm việc đã xong"/"Thu gọn" cùng hàng với "Đã xong (n)". Dòng AC-10 không có chữ đậm "Chưa lưu".
- (b) Dải đáy sticky: thanh 28px, ngoài vùng cuộn; "Đã xong (n)" bên trái, "Còn việc bên dưới" bên phải, luôn một dòng. Khay sau hoàn tác: dòng trên "Đã lấy lại …" + "Đóng"; dòng dưới nút phụ "Hoàn tác" bên trái rồi tới chữ. Khung dán nền `--bg` dưới ô ghi nhanh, danh sách cuộn sau khoảng 4 dòng; "Thử lại tất cả" dưới ô ghi nhanh. Link `--ai`, gạch chân.
- Thanh cuộn trong sticky: `scrollbar-width: thin`, màu `--sticky-control`. `aria-disabled` đặt ngay khi gửi, chỉ làm mờ sau 400ms.

**Copy**

| Chỗ | Chữ |
|---|---|
| `aria-label` của ⋯ | "Thao tác cho việc {tên}" / "Thao tác cho sticky {tên}" |
| Hàng nút việc | "Sửa tên", "Xoá"; b: "Lên", "Xuống", "Chuyển sang…", "Chuyển" |
| Hàng nút sticky | "Đổi tên, màu", "Xoá sticky"; b: "Lên trước", "Xuống sau" |
| Select (b) | `aria-label` "Chuyển “{tên}” sang sticky" |
| Ô sửa việc | nhãn "Tên việc"; "Lưu", "Đang lưu…", "Huỷ" |
| Lỗi sửa việc | "Hãy đặt tên cho việc." / "Tên việc tối đa 200 ký tự, đang có {n}." / "Chưa lưu được tên mới. Hãy bấm Lưu lần nữa." |
| Lỗi sửa sticky | như form tạo; "Chưa lưu được sticky. Hãy bấm Lưu lần nữa." |
| Hoàn tác | "Đã xoá “{tên}”." / "Đã xoá sticky “{tên}” cùng {n} việc chưa xong." / "Đã xoá sticky “{tên}”." (n = 0); "Còn {n} lần xoá trước đó."; nút "Hoàn tác", "Đóng" |
| Lỗi hoàn tác | "Chưa hoàn tác được. Hãy thử lại." / "Đã có sticky “{tên}”. Đổi tên sticky đó rồi hoàn tác lại." / "Đã đủ 20 sticky. Xoá bớt một sticky rồi hoàn tác lại." / "Sticky chứa việc này đã bị xoá nên chưa lấy lại được việc." |
| Lỗi của bảng | "Chưa xoá được “{tên}”. Hãy thử lại." / "Chưa xoá được sticky “{tên}”. Hãy thử lại." / "Việc này không còn trên bảng." |
| Chưa xoá được sticky | "Còn {n} việc chưa lưu xong. Hãy thử lại hoặc bỏ chúng trước." |
| Gửi lại việc đã xoá | "Việc này đã được lưu rồi bị xoá." + "Bỏ" |
| Mồ côi | "Việc chưa lưu của sticky đã bị xoá" / "Sticky chứa các việc này không còn trên bảng. Hãy chép lại chữ bạn cần rồi bấm Bỏ." / "Bỏ" |
| Đã xong | "Xem thêm việc đã xong", "Thu gọn", "Còn {n} việc xong cũ hơn, không hiện trên bảng." |
| b, cuộn và sắp xếp | "Còn việc bên dưới"; "Đã chuyển “{việc}” sang “{sticky}”." / "“{sticky}” đã đủ 200 việc chưa xong." / "Chưa đổi được thứ tự. Hãy thử lại." / "Chưa chuyển được “{việc}”. Hãy thử lại." / "Bảng vừa đổi ở nơi khác. Hãy thử lại."; `sr-only` "{việc}: vị trí {i} trên {n}" |
| b, dán | "Dán {n} dòng thành {n} việc?", "Thêm {n} việc", "Huỷ" / "Dòng {i} dài {n} ký tự, tối đa 200. Hãy sửa rồi dán lại." / "Sticky chỉ còn chỗ cho {n} việc, đang dán {m} dòng."; "Thử lại tất cả" |
| b, hoàn tác xong | "Đã lấy lại “{tên}”." / "Đã lấy lại sticky “{tên}”."; "Đóng" |
| b, dải đáy | "Đã xong ({n})", "Còn việc bên dưới" |
| b, sửa sticky đã bị xoá | "Sticky này không còn trên bảng." |
| Gỡ bỏ | "Hiện chưa sửa hay xoá được sticky…" |

`data-testid`: `todo-task-actions`, `todo-task-action-row`, `todo-task-edit-input`, `todo-task-edit-save`, `todo-task-edit-cancel`, `todo-task-edit-error`; `todo-sticky-actions`, `todo-sticky-action-row`, `todo-sticky-edit-form`, `todo-sticky-edit-name`, `todo-sticky-edit-color`, `todo-sticky-edit-save`, `todo-sticky-edit-cancel`, `todo-sticky-edit-error`; `todo-undo`, `todo-undo-action`, `todo-undo-close`, `todo-undo-error`; `todo-board-error`; `todo-orphans`, `todo-orphan`; `todo-done-toggle`, `todo-done-older`; lát b: `todo-task-link`, `todo-sticky-more`, `todo-task-up`, `todo-task-down`, `todo-task-move-target`, `todo-task-move`, `todo-sticky-up`, `todo-sticky-down`, `todo-paste-confirm`, `todo-paste-add`, `todo-paste-cancel`, `todo-paste-error`, `todo-retry-all`, `todo-arrange-status`. Thêm ở design, lát a: `todo-task-rename`, `todo-task-delete`, `todo-sticky-edit`, `todo-sticky-delete`, `todo-sticky-delete-reason`, `todo-sticky-edit-color-name`, `todo-dock`, `todo-undo-more`, `todo-board-error-close`, `todo-orphan-discard`; lát b: `todo-paste-lines`, `todo-arrange-status-close`. Thêm cho AC-25 … AC-28: `todo-restored`, `todo-restored-close`, `todo-sticky-done-jump`.

Thuộc tính: `aria-expanded` trên ⋯ và `todo-done-toggle`; `role="group"` cho hàng nút và khung dán; `data-editing="true"` ở dòng đang sửa; `aria-disabled` cho "Xoá sticky", "Lên", "Xuống", "Lên trước", "Xuống sau"; `disabled` cho "Chuyển" khi chưa chọn sticky.

## Ngoài phạm vi
- Kéo thả; chọn cỡ, kéo dãn sticky (user chốt).
- Màn "Đã xoá", xoá vĩnh viễn, dọn hàng cũ, lưu trữ sticky, tìm kiếm, xem việc xong cũ hơn 20.
- Chọn nhiều việc để xoá hoặc chuyển cùng lúc; xoá hết việc đã xong.
- Bỏ dấu đầu dòng ("- ", "1. ") khi dán; dán vào ô sửa; tách ngày.
- Lấy tiêu đề trang từ URL; nhận `www.` không có giao thức.
- Sửa dòng "Chưa lưu": bỏ rồi gõ lại. Hỏi trước khi đóng tab lúc đang sửa.

## Câu hỏi mở
User duyệt mọi đề xuất ở GATE 2 (2026-12-23); câu 2 đồng ý sau đó cùng ngày. Câu 8–10 mới, chờ user.

- [x] **1. Tách hai lát, và bắt đầu dùng thật ngay sau lát a?** **Đề xuất:** có. Lát a gỡ đúng chỗ kẹt (gõ nhầm, xoá). *Hệ quả:* hai vòng khoá e2e, implement, verify; tới 147 không muộn hơn làm liền. *Phương án khác:* một lát lớn → chờ lâu gấp đôi mới dùng được, diff khó review; hoặc chèn 147 giữa a và b → có Hôm nay sớm, nhưng sắp xếp tới muộn.
- [x] **2. Cho đổi e2e đã khoá để link bấm được (lát b)?** Một dòng, 654 của test AC-8 thuộc 145. **Đề xuất:** đồng ý. *Hệ quả:* "URL là chữ thường" thôi là hành vi được khoá; trong thời gian dùng lát a, URL chưa bấm được. *Phương án khác:* bỏ link khỏi 146 → không re-lock, phải chép URL bằng tay. **User đồng ý 2026-12-23**, xem thay đổi trước khi khoá.
- [x] **3. Xoá sticky còn việc thì việc đi đâu?** **Đề xuất:** đi cùng sticky, không hỏi lại, thanh báo số việc chưa xong và "Hoàn tác" trả lại hết. *Hệ quả:* nhanh; bỏ qua thanh rồi tải lại trang thì không tự lấy lại được trên màn. *Phương án khác:* bắt chọn sticky nhận việc trước khi xoá → không mất gì nhưng thêm bước mỗi lần; hoặc chỉ cho xoá sticky không còn việc chưa xong.
- [x] **4. Đường quay lại sau khi xoá ở đâu?** **Đề xuất:** thanh "Hoàn tác" ngay trên bảng, lùi được nhiều lần xoá, còn tới khi đóng thanh hoặc tải lại trang; dữ liệu vẫn giữ trong DB. *Hệ quả:* nhận ra xoá nhầm vào hôm sau thì không có nút lấy lại. *Phương án khác:* thêm màn "Đã xoá" có "Khôi phục" → chắc hơn, thêm khoảng nửa ngày, làm được sau mà không đổi dữ liệu.
- [x] **5. Việc đã xong giữ bao lâu, hiện bao nhiêu?** **Đề xuất:** giữ mãi trong DB; mỗi sticky hiện 3 việc gần nhất, bấm xem tới 20. *Hệ quả:* việc xong cũ hơn 20 không xem hay bỏ tick được trên màn. *Phương án khác:* gập hết mặc định → gọn hơn nhưng tick xong là dòng biến mất và phải re-lock thêm bốn test (AC-11, hai test AC-12, một test AC-14); hoặc tự ẩn sau 7 ngày → bảng tự gọn nhưng số dòng khó đoán.
- [x] **6. Thêm dấu hiệu còn việc bên dưới (AC-13) vào lát b?** **Đề xuất:** có, dạng chữ "Còn việc bên dưới", không kèm số. *Hệ quả:* thêm một AC, mất một phần chiều cao khi sticky tràn; lát a vẫn chưa có dấu hiệu. *Phương án khác:* chỉ mép mờ → nhẹ hơn nhưng dễ bỏ qua; hoặc để sau 146.
- [x] **7. Dán nhiều dòng có hỏi trước không?** **Đề xuất:** có, ngay dưới ô, Enter là xong. *Hệ quả:* thêm một phím; tránh dán nhầm một email thành 40 việc. *Phương án khác:* ghi luôn → nhanh hơn nhưng cần hoàn tác cả lô.
- [x] **8. "Đã xong (n)" ở đáy sticky hiện khi nào?** **Đề xuất:** khi sticky tràn và phần đã xong đang khuất (AC-27, AC-28); chung một dải với "Còn việc bên dưới"; chưa có việc xong thì không ghi "(0)". *Hệ quả:* lúc nào cũng thấy đúng một dòng "Đã xong (n)", nhưng không phải lúc nào cũng nằm sát đáy; sticky tràn mất 28px chiều cao. *Phương án khác:* luôn vẽ ở đáy mọi sticky → đúng nguyên văn điều đã chốt, nhưng sticky ngắn có hai dòng "Đã xong (n)" gần nhau.
- [x] **9. Câu "Đã lấy lại …" ở lại bao lâu?** **Đề xuất:** tới khi đóng hoặc có thông báo mới, giống thanh "Đã xoá" (điểm B đã chốt giữ). *Hệ quả:* thêm một thứ phải tự đóng, có thể che cuối bảng. *Phương án khác:* tự mất sau khoảng 6 giây → gọn hơn, nhưng người đọc chậm có thể lỡ và khay có hai cách biến mất.
- [x] **10. Lát b nay 15 AC, nhỉnh hơn M: giữ một lát?** **Đề xuất:** giữ một lát; lúc làm thấy vượt thì cắt AC-19 (đổi thứ tự sticky) trước và báo user. *Hệ quả:* một vòng design, khoá e2e và verify; có thể chưa có đổi thứ tự sticky. *Phương án khác:* tách b1 (link, dải đáy, hoàn tác, AC-29, dán) rồi b2 (sắp xếp, chuyển) → mỗi phần gọn, thêm một vòng, 147 muộn hơn.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Story gộp tám việc, roadmap ghi M là thấp | Tách a/b; đường cắt ở dưới |
| R2 | Hai tab hoặc hai thiết bị cùng sửa | Cùng một người, nên lần lưu sau thắng, không khoá lạc quan. Sắp xếp dùng "trước M" nên không ghi đè cả danh sách |
| R9 | Bấm sắp xếp quá nhanh khi server chậm thì lần bấm thêm bị bỏ qua | Nút báo đang bận; trên localhost và LAN khoảng chờ rất ngắn |
| R3 | Chữ đang gõ mất khi chính sticky hoặc việc đó bị xoá hay chuyển ở tab khác | Chấp nhận với chữ **chưa Enter**; dòng đã Enter thì giữ (AC-9) |
| R4 | Lệnh quá 15 giây vẫn tới server sau khi web đã bỏ | Mọi lệnh ghi mới gửi lại được; sau kết quả chưa rõ luôn tải lại bảng trước khi cho thao tác tiếp |
| R5 | Dán 200 dòng gửi tuần tự có thể lâu khi mạng LAN chậm | Dòng "Đang lưu" hiện đủ ngay, rời trang trong app vẫn gửi; đóng tab thì trình duyệt hỏi (145) |
| R6 | Bấm vào chữ để sửa dễ mở nhầm khi định bôi đen để chép | Đang có vùng chọn chữ thì không mở ô sửa |
| R7 | Xoá mềm giữ tên việc nhạy cảm trong DB dù người dùng tưởng đã xoá | Ghi trong hướng dẫn tool; xét dọn trước khi cấp cho member |
| R8 | Từ lát a user dùng thật; app chưa có sao lưu `app.db` định kỳ | Deploy đã tự sao lưu DB, và rollback qua bản có migration chỉ mất phần ghi **sau** lần deploy đó. Sao lưu định kỳ là để chống hỏng ổ hoặc hỏng file giữa hai lần deploy; user quyết, ngoài 146 |

## Cỡ và cách tách
145 đã sát trần M với bốn route và khoảng 2.600 dòng (kể cả test). 146 thêm sáu route, một migration, 24 AC, và ở web: ô sửa, form sửa, hàng nút, hoàn tác, gập, link, dấu hiệu cuộn, sắp xếp, dán. Ước lượng hai lần M.

| Lát | Gồm | Cỡ | Dùng được gì |
|---|---|---|---|
| **146a** | AC-1 … AC-11, AC-14 … AC-16: sửa, xoá và hoàn tác, gập việc xong, migration | M | **Dùng thật được**: không còn chỗ kẹt. Không re-lock e2e nào |
| **146b** | AC-12, AC-13, AC-17 … AC-29: link, dải đáy sticky, thứ tự việc và sticky, chuyển sticky, dán nhiều dòng, báo sau hoàn tác, sửa thứ đã bị xoá | Nhỉnh hơn M | Bảng gọn, link bấm được, chép việc hàng loạt |

Một spec, một lần design cho cả hai (hàng nút ⋯ dùng chung), hai lần khoá e2e.

**Lát b sau khi thêm AC-25 … AC-29:** hai route, không migration, 15 AC; ước không quá phần code lát a (khoảng 2.800 dòng kể cả unit), nên làm được trong một lát nhưng không còn dư (câu 10).

Nếu lát b vượt, cắt theo thứ tự, báo user trước: AC-19 (roadmap đã cho phép cắt), rồi "Thử lại tất cả", rồi AC-13. AC-13 không còn đứng đầu vì dùng chung dải đáy với AC-27, cắt tiết kiệm rất ít. Không cắt AC-25 … AC-28 (user đã chốt). Lát a không còn phần nên cắt: AC-9, AC-10 là chỗ mất chữ hoặc dựng lại việc đã xoá.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

**Lát a**
1. **Domain:** `position`, `deletedAt`; thứ tự theo `(position, id)`; quyết định xoá/khôi phục giữ mốc đầu; trùng tên bỏ qua chính nó (AC-3, 4, 15).
2. **Infrastructure:** migration 0044, repository lọc hàng đã xoá, `position` khi thêm, 20 việc xong + `doneCount`; sửa `run-user.test.ts` (AC-15, 16).
3. **Application:** `RenameTask`, `EditSticky`, `SetTaskDeleted`, `SetStickyDeleted`; `AddTask`/`AddSticky` nhận ra thứ đã xoá (AC-10, 15).
4. **HTTP:** bốn route, DTO mới, bảng route (AC-15).
5. **Web, nền:** DTO, thứ tự, `task.stickyId`, lý do `task_deleted`, dải AC-9, tick 404; e2e 145 phải còn xanh.
6. **Web, sửa:** hàng nút ⋯, ô sửa việc, form sửa sticky, gỡ câu nhắc (AC-1 … 4, 8).
7. **Web, xoá và hoàn tác** (AC-5 … 7, 14).
8. **Web, hiển thị:** gập việc xong, `doneCount` (AC-11).
9. **Docs:** hướng dẫn tool todo, `apps/app/web/CLAUDE.md` (store hoàn tác), `apps/app/src/CLAUDE.md`.

**Lát b**
10. **Domain → HTTP:** `placeTask`, `placeSticky` ở port và hai bản cài, `PlaceTask`, `PlaceSticky`, hai route, mã `place_changed` (AC-24). Unit gồm: xoá B, đổi thứ tự A và C, hoàn tác B (cả hai chiều); không hai hàng nào trùng `position`.
11. **Web, khay và sửa thứ đã xoá:** `notice` ở `dock-store.ts`, nút phụ, khoá 500ms; `gone` của sticky, focus, luôn gửi khi dòng không còn trên bảng (AC-25, 26, 29). Làm trước vì bước 12 dùng `notice`. Kiểm: e2e 146a còn xanh.
12. **Web, sắp xếp:** lệnh đang gửi, nút "Lên", "Xuống", "Chuyển sang…" cho việc (AC-17, 18, 20).
13. **Web, dán:** tách dòng, khung xác nhận, tải lại khi hàng cạn, "Thử lại tất cả" (AC-21 … 23).
14. **Web, hiển thị:** link; dải đáy (hàm thuần trước, rồi đo) (AC-12, 13, 27, 28). Kiểm: e2e 145 AC-13 và 146a AC-11 còn xanh.
15. **Web, thứ tự sticky** (AC-19): làm sau cùng vì cắt được.
16. **Docs** như bước 9; gộp mục nháp của `docs/domain/bounded-contexts/task-board.md`.

Dòng 654 của e2e 145 do `e2e-writer` sửa ở lát b; user đã đồng ý, xem thay đổi trước khi khoá.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Spec draft, 24 AC, vượt M: đề xuất hai lát (a: AC-1…16, b: AC-17…24). Một dòng e2e 145 phải re-lock. 7 câu hỏi mở chờ user. Đã thử migration 0042, phép đặt chỗ gửi lại, và bộ chọn e2e với link |
| 1b Tư vấn | 2026-12-23 | advisor (solution): không chặn, 8 nên sửa, 3 gợi ý; quyết theo cả 11. Không cần ADR |
| GATE 1 | 2026-12-23 | Orchestrator duyệt theo quyền uỷ; câu hỏi mở theo đề xuất, trình user ở GATE 2; re-lock dòng 654 chờ user ở GATE e2e lát b |
| 2 Design | 2026-12-23 | Canvas (riêng tư): https://claude.ai/artifact/HDYun3P7md1yAn4cSwsG3h, 32 khung, cả hai lát; không token mới. Orchestrator đã xem các khung chính |
| GATE 2 | 2026-12-23 | **Chờ user:** design; tách a/b; câu hỏi mở 3–7; khay thông báo ở đáy, dải việc mồ côi trên lưới, ⋯ luôn hiện, ô sửa một dòng; câu AC-8 đổi thành "Còn {n} việc chưa lưu xong. Hãy thử lại hoặc bỏ chúng trước." |
| Số migration | 2026-12-23 | PR #45 đã merge, chiếm 0041 và 0042. **Chờ user** cho đổi `0041-todo-task-board` thành 0043; khi đó 146 dùng 0044 và AC-16 sửa theo. Bản thử đã đổi số: unit và 103 e2e liên quan xanh |
| Số migration | 2026-12-23 | User xác nhận chưa cài bản Todo ở máy nào và đồng ý. Đã merge `main`, Todo dùng 0043, 146 dùng 0044 |
| GATE 2 | 2026-12-23 | User duyệt design, tách a/b và mọi đề xuất trong bảng. Kế: khoá e2e lát a |
| 3 E2e lát a | 2026-12-23 | 37 test ở `e2e/specs/146a-todo-edit-delete.spec.ts`. Orchestrator tự chạy lại: 37 đỏ, đều vì chưa có nút, ô sửa hoặc route. **GATE 3 chờ user duyệt, chưa khoá** (lock check và e2e trên CI đỏ tới khi khoá và làm xong) |
| Làm rõ AC | 2026-12-23 | Orchestrator: (1) việc bị xoá cùng sticky mà tab 1 đọc lại được bảng thì dòng nằm ở dải mồ côi (AC-9); đã biết việc từng được lưu thì dòng đó thêm câu "Việc này đã được lưu rồi bị xoá." (2) Xoá dòng cuối: focus về ⋯ của dòng trước, không còn dòng nào thì ô ghi nhanh. Cả hai kiểm bằng unit hoặc tay, chưa khoá e2e |
| GATE 3 lát a | 2026-12-23 | User duyệt 37 test ("Duyệt, khoá e2e rồi code 146a đi"). Đã khoá, chỉ thêm file 146a |
| 4 Implement lát a | 2026-12-23 | Backend (bước 1–4) và web (bước 5–9). Khôi phục việc khi sticky đã xoá → `409 sticky_deleted`; khôi phục sticky vừa đủ 20 vừa trùng tên → báo `sticky_limit` trước |
| 5b Dùng thử | 2026-12-23 | Vai member, 6 việc dọn bảng: xong cả, 29 thao tác, không kẹt. 4 điểm nhỏ, xem "Để lại cho 146b" |
| 6 Review | 2026-12-23 | Vòng 1: 1 must-fix (mất chữ khi dòng đang sửa bị gập), 6 should-fix, đã sửa. Vòng 2: duyệt, còn nit. Advisor (review): không chặn, 0044 đủ cho lát b |
| 6b Có gì mới | 2026-12-23 | Có note (3 câu, chỉ lát a), agent `whats-new-writer` |
| 5 Verify lát a | 2026-12-23 | Orchestrator chạy trên bản sao ở b498cab, e2e chia ba shard: typecheck, lock, 7935 unit xanh; e2e 847 xanh, 9 đỏ chỉ vì bản sao đổi cổng mà test ghi cứng 4317; chạy lại bốn file đó ở cổng 4317: 27/27 xanh |
| Bổ sung lát b | 2026-12-23 | Thêm AC-25 … AC-29 cho điểm A, C và nit từ review; rà e2e 145, 146a: không re-lock thêm ngoài dòng 654. Chờ user câu 8–10 và design phần mới |
| 1b Tư vấn lát b | 2026-12-23 | advisor: bỏ qua — thiết kế đặt chỗ đã được tư vấn ở lượt trước, phần thêm chỉ ở giao diện, không migration hay hệ ngoài mới |
| GATE 1 lát b | 2026-12-23 | Orchestrator duyệt AC-25 … AC-29 theo quyền uỷ; câu 8–10 trình user ở GATE design |
| 2 Design lát b | 2026-12-23 | Cùng canvas (https://claude.ai/artifact/HDYun3P7md1yAn4cSwsG3h). Khung mới: `KhayTruocB`, `KhaySauB`, `KhayHepB`, `KhayViTriB`, `KhayB`, `DaiB`, `DaiCacB`, `CauTamB`. Orchestrator đã xem ảnh `CauTamB`, `KhayViTriB`, `DaiB` |
| GATE 2 lát b | 2026-12-23 | **Chờ user:** duyệt design; câu 8, 9, 10; mũi tên hướng cuộn cạnh "Đã xong (n)" (ngoài AC, thêm một icon) |
| GATE 2 lát b | 2026-12-23 | User duyệt design, câu 8–10 theo đề xuất, giữ mũi tên. User cấp quyền khoá e2e lát b, gồm dòng 654 của 145, không cần dừng xem trước |
| 3 E2e lát b | 2026-12-23 | 48 test ở `e2e/specs/146b-todo-arrange.spec.ts`. Orchestrator tự chạy và đọc hết: 48 đỏ vì thiếu tính năng; 145 chỉ đỏ AC-8 (dòng 654), 40 xanh. Đã khoá theo quyền user cấp. Diễn giải thêm: câu "Đã lấy lại …" còn khi sang trang khác rồi quay về; AC-23 dưới 25 lần đọc bảng cho 50 dòng |
| CI | 2026-12-23 | Ở `6317b24` job `checks` đỏ ở unit có sẵn của Worklog: `http-jira-gateway.test.ts` "không tới được (dns)" dùng DNS thật, hạn 1,5 giây. Không do 146b; lặp lại thì đề xuất `/bugfix` |
| 4 Implement lát b, lượt 1 | 2026-12-23 | Bước 10–12 xong; e2e 146a 37/37 và 30 test 146b của các AC này xanh. Lệch thiết kế, orchestrator chấp nhận: "Chuyển" chờ server rồi mới dời dòng (chỉ "Lên", "Xuống" đổi ngay), để dòng không nhảy sang rồi quay về khi đích đầy |
| 4 Implement lát b, lượt 2 | 2026-12-23 | Bước 13–16 xong, không cắt AC-19. Implementer báo `pnpm verify` xanh (8034 unit, 904 e2e). Lệch design, orchestrator chấp nhận: hàng nút việc không có đệm ngang 8px, vì thêm thì "Xoá" rớt dòng |
| 6 Review lát b, vòng 1 | 2026-12-23 | Chưa đạt. 1 must-fix: dán vào sticky trống ở khung nhìn thấp làm dải đáy bật tắt vô hạn, sập bảng (e2e không bắt được). 1 should-fix: đổi thứ tự sticky làm một sticky dài cuộn về đầu. 6 nit. Giao sửa hết |
| Sửa theo review | 2026-12-23 | Sửa đủ 8 mục. Mục sập bảng: quét 108 ca trên Chromium, trước 25 ca sập, sau 0 |
| Khoá thêm e2e | 2026-12-23 | User đồng ý thêm một test AC-21 "Dán nhiều dòng vào sticky trống trên màn hình thấp". Đỏ trên code `d81183d`, xanh 3/3 sau khi sửa. Không đổi test nào đã khoá |
| 6 Review lát b, vòng 2 | 2026-12-23 | Đạt. 1 should-fix (trang tự cuộn khi tab khác đổi thứ tự sticky) orchestrator sửa luôn |
| 6b Có gì mới | 2026-12-23 | Soạn lại cho cả hai lát: có note (3 câu), agent `whats-new-writer`. Bỏ vì hết chỗ: gập việc xong, link, dải đáy |
| 1b/6 Tư vấn lát b | 2026-12-23 | advisor (review): bỏ qua — không migration, hệ ngoài hay kênh mới |
| 5 Verify lát b | 2026-12-23 | Orchestrator chạy trên `21087aa`, e2e chia ba phần song song: typecheck, khoá, 8039 unit, 905 e2e xanh. CI xanh đủ ở `d96dccb` |
| 5b Dùng thử lát b | 2026-12-23 | Vai nhân viên văn phòng, 7 việc dọn bảng: xong cả, 36 thao tác, không kẹt (link mở thẻ mới nên công cụ của người thử không thấy; e2e AC-12 đã kiểm). Điểm nhỏ ở "Để lại cho story sau" |
| Đóng story | 2026-12-23 | Cả hai lát xong. Ảnh màn thật đã gửi user |

### Design lát b (user duyệt 2026-12-23, bổ sung cho mục UI)
- **Khay:** một khung 560px như code lát a. Sau hoàn tác: câu "Đã lấy lại …" ở trên; dòng "Đã xoá …" ở dưới có "Hoàn tác" là `Button variant="ghost"` ở **đầu dòng bên trái**, tức tách theo chiều ngang khỏi chỗ vừa bấm (cách 346px ở khay 560px, 114px ở khay 328px). 500ms đầu `disabled`. Đệm cuối trang phải theo chiều cao khay, 120px không đủ khi tên dài.
- **Mũi tên** lên/xuống cạnh "Đã xong (n)" theo hướng sẽ cuộn: thêm một icon vào `Icons.tsx`, ẩn với trình đọc màn hình.
- **Dải đáy:** 28px ngoài vùng cuộn, nền `--sticky-strong`, chữ `--ink`, viền focus `--ai` vẽ vào trong; "Đã xong (n)" bên trái, "Còn việc bên dưới" bên phải. Trống thì nền trong suốt, vẫn giữ 28px.
- **Ngưỡng AC-28:** tiêu đề hiện trọn mới tính là thấy; dòng cuối còn bị cắt thì vẫn là còn việc; sai số 1px.
- **Testid thêm:** `todo-restored` (`role="status"`), `todo-restored-close`, `todo-sticky-done-jump`, `todo-sticky-strip` (`data-empty`), `data-direction="up|down"` trên `todo-sticky-done-jump`.
- **Lệch code lát a:** thiếu `scrollbar-width: thin`, thêm ở lát b.
- **Kiểm tay trên Windows:** sticky hẹp 280px với số lớn, vì ảnh design không dùng Segoe UI.

### Để lại cho 146b
Đã đưa hết vào AC-22, AC-25 … AC-29, mục Thiết kế và kế hoạch lát b, trừ dòng cuối. Giữ lại để tra nguồn.
- **Dùng thử, user chốt 2026-12-23** (thêm AC và design ở lát b, user duyệt design trước khi code):
  - **A, làm:** hoàn tác xong thì báo "Đã lấy lại …"; lần xoá trước thành nút phụ, không nằm đúng chỗ vừa bấm. Rà e2e 146a về hoàn tác nhiều lần trước khi đổi: đụng test đã khoá thì hỏi user.
  - **C, làm:** dòng "Đã xong (n)" luôn hiện ở đáy sticky để biết việc vừa tick đi đâu.
  - **B, D, không làm:** thanh thông báo ở lại tới khi đóng; thanh cuộn trang làm sticky hẹp lại.
- **Dời vị trí** phải chạm cả hàng đã xong và đã xoá: phương thức port riêng, không dùng bộ lọc `LIVE_TASK`. Test: xoá B, đổi thứ tự A và C, hoàn tác B.
- **Sticky có thể vượt 200 việc** sau khôi phục hoặc bỏ tick: số "còn chỗ" (AC-22) chặn dưới ở 0, vẫn sắp xếp và chuyển đi được.
- **Nit từ review vòng 2:** đổi tên gặp 404 thì gọi `forget(taskId)`; sửa sticky đã bị tab khác xoá cần câu báo (chốt copy); Lưu gặp 404 thì focus về ô ghi nhanh; Lưu khi chưa đổi chữ mà việc đã bị xoá thì nên báo.
- **Chưa có test tự động:** giữ ô sửa khi dòng bị gập, ở tầng giao diện (chỉ có unit cho hàm thuần).

### Để lại cho story sau
- **Dùng thử 146b** (mục đầu chờ user chốt; mục sau user đồng ý sửa 2026-12-23, là mục 2b-2 của chiến dịch):
  - Đưa một việc từ cuối lên đầu phải bấm "Lên" từng bậc (10 lần cho sticky 11 việc). Đề xuất nút "Lên đầu"; API đặt chỗ đã đủ (`beforeId` = việc đầu), không migration.
  - Thêm nhiều dòng vào sticky trống thì danh sách cuộn xuống cuối, người thử thoáng tưởng thiếu hai việc đầu.
- **Dùng thử, đã chốt trước đó, không làm:** thông báo ở lại tới khi đóng và che cuối bảng (điểm B); "Hoàn tác" chuyển chỗ sau lần đầu (AC-26); tải lại trang thì mất đường hoàn tác (câu 4; phương án khác là màn "Đã xoá").
- **Chưa sửa:** ⋯ của sticky đang mở, tên dài và khung dán cùng hiện thì dải tên khuất tạm tới khi Thêm hoặc Huỷ; hai form sửa sticky cùng mất một lúc chưa có test tự động.
- **Kiểm tay trên Windows:** xem "Việc user phải làm tay" của chiến dịch.
