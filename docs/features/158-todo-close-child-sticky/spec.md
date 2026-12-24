# 158 — Đóng sticky con

- Trạng thái: done
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`)
- Cần UI: **có**
- Cỡ: **M nhỏ**, chỉ ở web. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (M1b), ADR-0063 (`docs/architecture/adr/0063-todo-task-tree-child-sticky.md`), `docs/features/157-todo-child-sticky/spec.md` ("158, đọc trước khi viết spec").

## User story
Là người đã chia một việc lớn thành sticky con, tôi muốn làm hết việc con thì đánh dấu xong việc gốc ngay tại đó và sticky con tự ẩn, để bảng chỉ còn việc đang làm.

**Từ dùng trong spec.** *Đóng* là từ của roadmap và ADR; trên màn không dùng chữ này. Sticky con **đã đóng** khi việc gốc đã xong và nó không còn việc chưa xong. Sticky con đã đóng thì **ẩn**, trừ khi đang giữ chữ chưa lưu của người dùng (AC-6).

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** đang ở `/todo`, vừa tick việc cuối trong sticky con "cài docker".
2. **Được nhắc:** sticky con ghi "Đã xong hết 3 việc." kèm nút "Xong việc gốc" (AC-1).
3. **Đóng:** bấm nút. Việc gốc gạch ngang, sticky con ẩn, con trỏ về dòng việc gốc (AC-2).
4. **Biết đã xong:** khay ghi "“cài docker” đã xong, sticky con đã ẩn." kèm "Hiện lại".
5. **Lên tầng trên:** nếu đó cũng là việc cuối của sticky phía trên thì sticky đó hiện nút của nó. Mỗi lần bấm ẩn một tầng (AC-3).
6. **Xem lại sau này:** việc gốc đã xong vẫn ghi "3/3". Bỏ tick nó, hoặc bấm "3/3" rồi "Hiện lại" (AC-4, AC-5).
7. **Lần đầu, khi lỗi:** không có màn riêng. Lệnh lỗi thì sticky con còn nguyên, câu lỗi nằm cạnh nút (AC-9).

## Trả lời các câu phải chốt

| # | Câu | Trả lời | Bằng chứng | AC |
|---|---|---|---|---|
| 1 | Nhánh bên dưới ra sao? | Luôn đã ẩn từ trước: việc gốc chỉ tick được khi mọi việc con đã xong, nên sticky con của chúng cũng đã đóng | `set-task-done.ts` (`subtasks_open`), invariant ADR-0063 | 3 |
| 1 | Focus về đâu? | Bấm nút: ⋯ của dòng việc gốc. Bấm ô tick: ở lại ô tick. Focus đang ở chỗ khác thì không kéo đi | `focusRowActions`, `focusStayed` có sẵn (`focus.ts`) | 2 |
| 1 | Có bị kẹt không? | Không. Server luôn trả việc gốc có sticky con chưa xoá, kể cả ngoài 20 việc gần nhất. Web hôm nay cắt ở 20 khi mở phần "Đã xong"; 158 cho việc gốc vượt mức cắt đó | `get-board.ts` (`kept`), `doneSection` (`board-logic.ts`) | 5 |
| 2 | GET có trả sticky đã đóng? | **Có, giữ nguyên GET.** Mọi thứ cần nó đều lấy từ đó, xem "Thiết kế kỹ thuật" | `todayView`, `progressOf`, `branchOfTask` | 7 |
| 3 | Miễn gập việc gốc đã xong? | Chỉ khi sticky con của nó đang hiện | `StickyCard.tsx` (`roots`) | 5, 6 |
| 4 | Chữ chưa lưu? | Sticky con đang giữ chữ thì chưa ẩn, dù ai đóng, từ tab nào | Chữ ở `useState` của `StickyCard`: gỡ thẻ là mất | 6 |
| 5 | Ô tick có như nút không? | Có, ở sticky và ở Hôm nay: cùng một lệnh, cùng kết quả, cùng câu ở khay | `tickTask` (`board-writes.ts`) | 2 |
| 5 | Sticky con trống? | Không có nút (chưa có gì để xong). Vẫn tick được việc gốc như 157, khi đó sticky trống ẩn theo | 157 AC-5 | 1, 2 |
| 6 | Hoàn tác, hai tab, lỗi, chậm? | "Hiện lại" là bỏ tick việc gốc. Sticky chỉ ẩn, hiện khi server đã lưu | `tick-sender.ts` | 4, 8, 9 |
| 8 | Báo riêng chuyện dữ liệu từ 157 sẽ ẩn? | Không. Ghi một câu ở "Có gì mới" | 157 chưa phát hành | – |
| 9 | Nhãn? | "Xong việc gốc"; trạng thái là "ẩn"; mở lại là "Hiện lại" | "Đóng" đang là nhãn nút tắt câu báo (`copy.ts`, `close`) và là trạng thái issue | 1 |

## Acceptance criteria

Chữ trong ngoặc kép là chữ chốt (design duyệt 2026-12-24). Trong các câu mới của 158 ở khay và cạnh nút, tên quá 60 ký tự thì còn 60 ký tự kèm "…", tên đủ ở `title`. Dữ liệu gieo qua API thật của app fake.

```gherkin
Scenario: AC-1 Xong hết việc con thì có nút
  Given sticky con của P có 2 việc, 1 việc đã xong
  Then chưa có nút "Xong việc gốc"
  When tick việc còn lại và server đã lưu
  Then sticky con ghi "Đã xong hết 2 việc." kèm nút "Xong việc gốc", trình đọc màn hình đọc "Xong việc gốc P"
  And nút không có khi: sticky trống; P đã xong; còn việc chưa xong; lần tick chưa lưu xong;
      có dòng "Đang lưu", "Chưa lưu"; ô ghi nhanh có chữ; đang mở ô sửa tên hay câu hỏi dán
  And sticky chủ đề không bao giờ có nút này
  And hàng này ở chân sticky, dưới dải đáy; nó hiện ra thì ô ghi nhanh và các ô tick không đổi chỗ
  And nút tự mất lúc đang giữ focus thì focus về ô ghi nhanh của sticky đó
  And tải lại trang thì nút vẫn còn

Scenario: AC-2 Đóng
  Given sticky con của P đã xong hết việc
  When bấm "Xong việc gốc" (chuột, hoặc chỉ bằng bàn phím)
  Then P đã xong ở sticky chứa nó và ở dải Hôm nay; sticky con khỏi lưới; focus ở ⋯ của P
  And khay ghi "“P” đã xong, sticky con đã ẩn." (role="status") kèm nút "Hiện lại"
  And tải lại trang vẫn như vậy, không có câu nào ở khay
  And tick P bằng ô tick ở sticky, hay ở dải, cho cùng kết quả; focus ở lại ô tick
  And tick P khi sticky con trống cũng vậy

Scenario: AC-3 Mỗi lần một tầng
  Given A có sticky con chứa B, B có sticky con chứa C; chỉ C đã xong
  Then chỉ sticky con của B có nút
  When bấm nút đó
  Then chỉ sticky con của B ẩn; B ghi "1/1"; sticky con của A nay có nút; A vẫn chưa xong

Scenario: AC-4 Hiện lại
  Given vừa đóng sticky con của P
  When bấm "Hiện lại"
  Then P chưa xong, sticky con hiện ở đúng chỗ cũ trong lưới, việc bên trong vẫn đã xong, con trỏ ở ô ghi nhanh của nó
  And câu kèm "Hiện lại" biến mất; sticky con lại có nút "Xong việc gốc"
  And bỏ tick P ở sticky hay ở dải cũng cho sticky con hiện lại, focus ở lại ô tick
  When A, B, C đều đã xong, và bỏ tick A
  Then chỉ sticky con của A hiện; bỏ tick B trong đó thì sticky con của B mới hiện

Scenario: AC-5 Tìm lại sticky con đã ẩn sau này
  Given P đã xong có sticky con đã ẩn; sau đó 25 việc khác cùng sticky cũng xong
  Then P bị gập như mọi việc đã xong
  When bấm "Xem thêm việc đã xong"
  Then thấy 20 việc gần nhất và cả P; dòng P ghi tiến độ "3/3", việc đã xong thường thì không có tiến độ
  And câu "Còn n việc xong cũ hơn…" không đếm P
  When bấm "3/3" (trình đọc màn hình đọc "Sticky con P đang ẩn, đã xong 3 trên 3 việc")
  Then khay ghi "Sticky con “P” đang ẩn vì việc gốc đã xong. Hiện lại sẽ bỏ tick việc gốc." kèm "Hiện lại"; P vẫn đã xong
  And nút tiến độ lúc ẩn có title cùng chữ với aria-label

Scenario: AC-6 Không mất chữ đang gõ
  Given sticky con của P đang có một trong các thứ: chữ trong ô ghi nhanh; ô sửa tên việc đang mở;
      câu hỏi dán nhiều dòng; dòng "Đang lưu"; dòng "Chưa lưu"
  When P được tick xong, ở tab này hoặc ở tab khác
  Then sticky con vẫn hiện, ghi "Việc gốc đã xong. Sticky này còn hiện vì có chữ chưa lưu.", chữ còn nguyên, không câu báo đã ẩn; các sticky phía trên nó cũng vẫn hiện
  And dòng P không bị gập, "Từ: …" vẫn dẫn tới được
  When Enter để ghi chữ đó, hoặc "Thử lại" dòng "Chưa lưu"
  Then việc được lưu, P mở lại theo AC-7, sticky con ở lại
  When thay vào đó bỏ hết chữ, đóng ô sửa hoặc bấm "Bỏ", và con trỏ đã rời sticky con
  Then sticky con ẩn, khay ghi như AC-2

Scenario: AC-7 Việc gốc tự mở lại thì có lời báo
  Given ba tầng A, B, C đều đã xong; C đang ở dải Hôm nay với nhãn "B", đúng màu sticky chủ đề
  When bỏ tick C ở dải
  Then A, B chưa xong, cả hai sticky con hiện lại
  And khay ghi "“B” và 1 việc gốc khác tự mở lại vì có việc con chưa xong." (role="status")
  And chỉ một việc gốc thì ghi "“B” tự mở lại vì có việc con chưa xong."
  And cũng báo như vậy khi ghi việc mới, chuyển việc tới, hoàn tác việc hoặc hoàn tác sticky con làm tầng trên mở lại
  And người dùng tự bỏ tick một việc gốc thì không báo chính việc đó
  And câu này thay câu báo thường đang có, không thay câu lỗi; "Hoàn tác" vẫn khoá một nhịp chống bấm đúp như 146

Scenario: AC-8 Hai tab
  Given hai tab cùng hiện sticky con của P đã xong hết
  When tab 1 bấm "Xong việc gốc"
  Then sticky con ẩn ở cả hai tab, cả hai có câu báo và "Hiện lại"
  When tab 2 bấm "Hiện lại"
  Then hiện ở cả hai tab, và câu báo ở tab 1 mất
  When tab 2 vừa ghi thêm việc con mà tab 1 chưa thấy, rồi tab 1 bấm "Xong việc gốc"
  Then P chưa xong, khay tab 1 ghi "Còn việc chưa xong trong “P”.", sticky con còn đó với việc mới
  When tab 1 đã mở P thành sticky con rồi đóng, và tab 2 (bảng cũ) bấm "Mở sticky con" ở P
  Then khay tab 2 ghi "Việc này đã xong. Bỏ tick rồi mở sticky con."; sau này sticky con hiện lại không kéo con trỏ

Scenario: AC-9 Lỗi và server chậm
  Given server trả lời chậm
  When bấm "Xong việc gốc" hai lần
  Then chỉ một request, nút aria-disabled, sticky con còn đó tới khi server trả lời
  And quá 400ms thì "Đang lưu…" thay câu "Đã xong hết n việc."
  When một sticky con vừa ẩn, và trong 500ms bấm "Xong việc gốc" ở sticky khác hoặc bấm "Hiện lại"
  Then lần bấm đó không có tác dụng; sau 500ms thì bấm được
  When lệnh lỗi (500, mất mạng, quá 15 giây mà đọc lại P vẫn chưa xong)
  Then sticky con còn đó, cạnh nút ghi "Chưa cập nhật được “P”. Hãy thử lại." (role="alert"), bấm lại được
  When server đã lưu nhưng mất câu trả lời, và đọc lại được bảng
  Then như đóng thành công, không còn câu lỗi nào về P
  When "Hiện lại" lỗi
  Then sticky con vẫn ẩn, câu ở khay đổi thành "Chưa cập nhật được “P”. Hãy thử lại." (role="alert"), "Hiện lại" còn đó để bấm lại

Scenario: AC-10 Xoá, hoàn tác, chuyển khi có sticky con đang ẩn
  Given P đã xong, sticky con đang ẩn có 3 việc đã xong
  When xoá P, hoặc xoá sticky chứa P
  Then câu ở khay không đếm việc trong sticky con ẩn (đều đã xong); "Hoàn tác" trả lại P và sticky con vẫn ẩn, "Hiện lại" được
  And "Chuyển sang…" không liệt kê sticky con đang ẩn
  And "Lên trước", "Xuống sau" chỉ tính sticky đang hiện, mỗi lần bấm đổi chỗ thấy được
  When hoàn tác một việc đã xong nằm trong sticky con đang ẩn của P
  Then khay ghi "Đã lấy lại “{việc}”, nằm trong sticky con đang ẩn." kèm "Hiện lại"
  When hoàn tác một sticky con mà P đã xong và bên trong không còn việc mở
  Then khay ghi "Đã lấy lại sticky “P”, đang ẩn vì việc gốc đã xong." kèm "Hiện lại"

Scenario: AC-11 Màn hẹp và tên dài
  Given P tên 200 ký tự liền
  When khung nhìn rộng 1280, 720 và 375
  Then hàng "Đã xong hết…", câu lỗi cạnh nút và khay kèm "Hiện lại" không tràn ngang; nút trong khay luôn thấy
  And tên trong các câu đó cắt ở 60 ký tự kèm "…", title là tên đủ
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-11 | e2e | `158-todo-close-child-sticky.spec.ts` trong `e2e/specs/` |
| AC-1, 5, 6, 10 (khi nào có nút, khi nào ẩn, phần "Đã xong", nhánh phía trên) | thêm unit web | `board-tree.test.ts`, `board-logic.test.ts` của feature `board` |
| AC-7, 8 (so hai lần đọc bảng: sticky nào vừa ẩn, việc gốc nào tự mở lại) | thêm unit web | test của hàm so bảng, cùng thư mục |
| AC-7, 9 (câu nào thay câu nào ở khay) | thêm unit web | `dock-store.test.ts` |
| AC-5 (server trả việc gốc ngoài 20 việc gần nhất, sticky con đã đóng vẫn có trong GET) | unit server, thêm ca nếu chưa có | `child-sticky.test.ts` của `task-board` |

## E2e đã khoá phải đổi: CẦN USER DUYỆT
Chỉ `e2e/specs/157-todo-child-sticky.spec.ts`, **8 trên 49 test**. Tất cả vì cùng một lý do: test 157 tìm hoặc thao tác trong sticky con của việc gốc đã xong, nay đã ẩn. Không test nào bị nới luật.

**Đã thử trên bản sao của repo** (code tạm: ẩn sticky, có nút, "Đã xong" luôn kèm việc gốc khi mở; chưa có giữ chữ đang gõ, chưa có câu báo). Chạy sáu file 145, 146a, 146b, 147, 155, 157: 222 xanh, đỏ đúng 8 test dưới đây. Sửa như cột cuối thì cả 49 test của 157 xanh. Code thật còn phải qua `pnpm verify`.

| Test | Dòng | Đang kiểm | Đổi thành |
|---|---|---|---|
| AC-5 Còn việc con thì chưa tick được | 547, 548 | Tick P xong thì sticky con còn thấy, việc theo thứ tự 3, 2, 1 | 548 chuyển lên trước 543 (vẫn kiểm thứ tự, lúc sticky còn hiện); 547 thành `toHaveCount(0)` |
| AC-5 Sticky con trống không khoá việc gốc | 561 | Sticky con còn thấy | `toHaveCount(0)` |
| AC-6 Bỏ tick việc dưới cùng… | 632 | Bỏ tick C trong sticky con | Bỏ tick C ở dải: `itemToggle(page, "việc C")` (C đã ở dải sẵn) |
| AC-6 Ghi việc mới vào sticky con… | 644 | Ghi bằng ô ghi nhanh của sticky con | Ghi từ nơi khác: `apiTask(page.request, t.childB, "việc mới")` |
| AC-6 Chuyển một việc chưa xong vào sticky con… | 668–670 | Tick hết, mở bảng, chờ A đã xong, rồi chuyển | Mở bảng, `blindUntilWrite(page, "PUT")`, rồi mới tick hết; bỏ dòng 670. Bảng cũ nên đích còn trong danh sách |
| AC-6 Giới hạn 200 không chặn việc mở lại | 702 | Ghi bằng ô ghi nhanh của sticky con | `apiTask(page.request, sub.stickyId, "việc mới")` |
| AC-12 Hôm nay | 1036 | Bỏ tick "việc X" trong sticky con | Bỏ tick ở dải: `itemToggle(page, "việc X")` |
| AC-13 Việc gốc đã xong không bị gập | 1076, 1089–1092 | P hiện dù phần "Đã xong" đang gập; "Từ: …" dẫn tới P | Đổi tên "Việc gốc đã xong gập như mọi việc, mở ra thì luôn thấy". P không hiện khi gập; bấm "Xem thêm việc đã xong" thì thấy P; bỏ tick P thì sticky con hiện. Dòng 1094–1099 giữ nguyên, chạy sau bước đó |

145, 146a, 146b, 147, 155 và 088: **không đổi**; chúng không có sticky con.

**Có cách nào không phải đổi không?** Không, nếu giữ ý "đã đóng thì ẩn". Hai cách đã xét:
- Chỉ ẩn khi bấm nút, tick bằng ô tick thì không: 157 giữ nguyên, nhưng cùng "việc gốc đã xong" mà lúc ẩn lúc không, và phải thêm cột trạng thái, trái ADR-0063.
- Thu sticky đã đóng còn dải tên: vẫn phải đổi phần lớn các test này, và bảng vẫn đầy dần.

## Thiết kế kỹ thuật
**Không đổi server, API hay DB.** Nút dùng lại `PUT /api/todo/tasks/:id/done`.

**Khi nào ẩn (web, hàm thuần cạnh `boardTree`).** Sticky con ẩn khi cả ba điều đúng:
1. Việc gốc đã xong **theo bảng trong cache**, không theo lần tick đang gửi. Server lỗi thì thẻ không biến mất rồi hiện lại.
2. Không còn việc chưa xong trong cache. Cần điều này vì sau khi lưu một dòng ghi nhanh, cache có việc mới trước khi biết việc gốc đã mở lại (test 157 dòng 564).
3. Không bị giữ. **Giữ** = có dòng trong hàng chờ ghi nhanh, có lần tick đang gửi, hoặc thẻ báo đang có chữ, ô sửa, câu hỏi dán. Đã giữ thì chờ cả con trỏ rời thẻ, để xoá chữ gõ lại không làm thẻ biến mất dưới tay. Giữ một sticky thì giữ cả các sticky phía trên.

Trang giữ tập sticky đang giữ chữ; `StickyCard` báo lên. `tree` đầy đủ vẫn dùng cho tiến độ, nhãn Hôm nay, câu đếm khi xoá, dòng chưa lưu mồ côi. Chỉ lưới, đích chuyển, "Lên trước/Xuống sau" và miễn gập dùng danh sách đang hiện.

**Hai câu báo suy từ chênh lệch giữa hai lần bảng đổi**, tính ở một hook:
- Vừa ẩn: lần trước có trong lưới, lần này không, mà vẫn còn trong cây. Nhiều cái cùng lúc thì báo cái trên cùng.
- Tự mở lại: việc gốc từ đã xong về chưa xong và sticky con của nó **có việc chưa xong**. Tự tay bỏ tick thì sticky con không có việc chưa xong, nên không báo nhầm. Tên trong câu là việc gốc ở tầng thấp nhất.
- Lần đọc đầu không có gì để so nên không báo. Nhờ vậy dữ liệu từ 157 ẩn im lặng.
- Việc gốc đổi trạng thái thì bỏ câu "Hãy tick lại" cũ của nó (`tickQueue.forget`): mất câu trả lời mà server đã lưu thì câu đó sai.

*Phương án loại:* server trả danh sách việc vừa mở lại. Phải sửa câu trả lời của năm lệnh, và vẫn không che được mất câu trả lời hay tab khác.

**Khay.** Thêm loại câu có nút "Hiện lại", gắn với việc gốc. Mất khi việc gốc mở lại hoặc rời bảng. Lỗi của "Hiện lại" đọc từ `ticks.errors` có sẵn. Đóng hay hiện lại thì bỏ câu lỗi cũ trước, như các lệnh khác. Nhịp khoá của "Hoàn tác" phải tách khỏi câu đang hiện, vì câu mới có thể thay "Đã lấy lại…" ngay sau đó.

**Mở sticky con khi việc gốc đã xong ở tab khác:** server trả sticky con đang có với 200 (`open-child-sticky.ts`). Bảng đọc lại cho thấy đã đóng thì báo như `task_done`, không ghi nhớ chỗ đặt con trỏ.

**GET giữ nguyên, và dữ liệu có phình không?**

| Cần sticky đã đóng để làm gì | Nếu GET bỏ nó đi |
|---|---|
| Nhãn, màu của việc con đã xong ở Hôm nay; mắt xích phía trên cũng cần | Mục biến khỏi dải, vì `todayView` tìm việc trong cây |
| Tiến độ "3/3" và biết việc gốc có sticky con | Phải thêm trường mới cho việc |
| Hiện lại không chờ đọc bảng | Thẻ hiện trống rồi mới có việc |

Đo bằng dữ liệu giả: một sticky đã đóng có 5 việc nặng 1,2 KB; 500 cái là 580 KB mỗi lần đọc, phân tích JSON khoảng 1 ms. Bảng được đọc lại sau mỗi lần ghi, nhưng 500 sticky đã đóng còn xa so với mức dùng của một người lúc này. Khi quá 200 sticky đã đóng thì cắt ở `GetBoard`: với sticky đã đóng chỉ trả việc gốc và việc đang ở Hôm nay, `doneCount` vẫn đủ. Không đổi hình dạng API nên không cần làm trước. Đề nghị 152 đếm thêm số này.

## Tác động domain
- **Thuật ngữ:** "Đóng sticky con" (nháp đã thêm vào `docs/domain/ubiquitous-language.md`).
- **Invariant:** không thêm. Ghi hệ quả "đã đóng thì cả nhánh dưới đã đóng" ở `docs/domain/bounded-contexts/task-board.md`.
- **Port, event, migration:** không.
- **ADR:** không cần mới. ADR-0063 thêm ghi chú cho câu "158 phải báo cho người dùng".

## Tương thích story sau
- **152:** không phân biệt được việc gốc xong do bấm nút hay do ô tick (cùng một lệnh), trái ghi chú "đếm riêng" ở lộ trình. "Hiện lại" rồi đóng lại làm mất `done_at` cũ: tuần nào có xem lại thì số việc xong bị lệch.
- **Xem lại sticky đã ẩn mà không bỏ tick** (dùng thử 158): chỉ muốn nhìn mà phải bỏ tick việc gốc, làm lại cho từng tầng, xem xong phải đóng lại từng tầng. Ứng viên story sau, chờ user chọn thời điểm.
- **159:** sticky con ẩn vẫn giữ `position`; toạ độ cũng phải giữ để hiện lại đúng chỗ. "Xếp gọn" phải quyết có dời sticky đang ẩn không.
- **160:** không vẽ dây tới sticky đang ẩn.
- **149:** issue làm việc gốc không dùng được nút này; quyết khi làm (ADR-0063, mục 9).

## UI
Canvas đã duyệt (2026-12-24, riêng tư): https://claude.ai/artifact/KTdR5i95wPe623GhkKMWJ5. Khung: `Main`, `MainToi`, `SauKhiDong`, `SauKhiDongToi`, `TrangThaiNut`, `TrangThaiNutToi`, `LenTang`, `TuMoLai`, `KhayHaiDong`, `GiuChuGoiY` (nhận; `GiuChu` chỉ để so), `TienDo`, `TienDoToi`, `BamTienDo`, `MoDaXong`, `TranDay`, `KhayLoi`, `KhayLayLai`, `Hep375`, `Hep375DaiLoi`, `Hep375DaiKhay`, `Hep375DaiKhayToi`. Không token mới.

- **Hàng nút:** chân sticky, dưới vùng cuộn và dải đáy, cao 49px (`--space-2`/`--space-3`, kẻ trên `--sticky-strong`). Chữ `.t-meta` màu `--ink` bên trái, `Button` secondary bên phải; lỗi nằm dưới nút, kiểu `.error` sẵn có. Sticky đầy chiều cao thì hàng lấy chỗ từ đáy vùng cuộn: `measure()` ở `use-sticky-scroll.ts` phải trừ chiều cao hàng khỏi `roomHeight`.
- **Tiến độ lúc ẩn:** nền trong, `IconEyeOff` 14px thay mũi tên, cùng cao 24px.
- **Khay:** dòng "Hiện lại" ở chỗ câu báo thường, "Hoàn tác" ở dưới.
- **Để nguyên:** "Còn việc bên dưới" có thể đứng ngay trên "Đã xong hết n việc." (chữ của 146 đã khoá).

| Chỗ | Chữ |
|---|---|
| Sticky con xong hết | "Đã xong hết {n} việc.", nút "Xong việc gốc"; `aria-label` "Xong việc gốc {tên}" |
| Đang gửi quá 400ms | "Đang lưu…" |
| Đang giữ chữ | "Việc gốc đã xong. Sticky này còn hiện vì có chữ chưa lưu." |
| Lỗi cạnh nút, lỗi "Hiện lại" | "Chưa cập nhật được “{tên}”. Hãy thử lại." |
| Khay, vừa ẩn | "“{tên}” đã xong, sticky con đã ẩn.", nút "Hiện lại" |
| Khay, bấm tiến độ | "Sticky con “{tên}” đang ẩn vì việc gốc đã xong. Hiện lại sẽ bỏ tick việc gốc.", nút "Hiện lại" |
| `aria-label`, `title` tiến độ khi ẩn | "Sticky con {tên} đang ẩn, đã xong {x} trên {n} việc"; "Sticky con {tên} đang ẩn, chưa có việc nào" |
| Khay, tự mở lại | "“{tên}” tự mở lại vì có việc con chưa xong."; "“{tên}” và {n} việc gốc khác tự mở lại vì có việc con chưa xong." |
| Khay, hoàn tác vào chỗ ẩn | "Đã lấy lại “{việc}”, nằm trong sticky con đang ẩn."; "Đã lấy lại sticky “{tên}”, đang ẩn vì việc gốc đã xong." |

`data-testid` mới: `todo-child-finish`, `todo-child-finish-error`, `todo-child-hidden` (dòng khay), `todo-child-show`, `todo-child-hidden-close`, `todo-child-held` (câu "Việc gốc đã xong…"). Câu tự mở lại dùng `todo-arrange-status`.

## Ngoài phạm vi
- Kéo tự do (159), dây (160), gập cả nhánh, đóng nhiều tầng một lần.
- Xem sticky đã ẩn mà không bỏ tick; danh sách riêng các sticky đã ẩn.
- Việc gốc tự xong khi việc con xong hết.

## Câu hỏi mở
Không còn. **User quyết** (2026-12-24, ở bước duyệt design):
- Nhãn "Xong việc gốc", "ẩn", "Hiện lại".
- Muốn xem lại sticky đã ẩn thì phải bỏ tick việc gốc, các tầng trên đã xong mở lại theo. Xem lại ở K2.
- 157 và 158 phát hành cùng một PR.
- Đổi 8 test đã khoá của 157: user xem bản sửa trước khi khoá (GATE 3).

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | **Nút không thật cần:** ô tick của việc gốc đã làm đúng việc đó. Nhỏ hơn nữa là chỉ ẩn, kèm câu ở khay khi tick việc con cuối | Giữ nút: việc gốc có thể cách xa một màn, còn câu ở khay mất khi tải lại. Nút gọi lại lệnh sẵn có nên rẻ. Phần đắt là giữ chữ và hai câu báo, bỏ nút cũng không bớt được |
| R2 | Thứ biến mất dễ làm người dùng tưởng mất việc | Câu báo kèm "Hiện lại"; tiến độ còn ở việc gốc; mở "Đã xong" là luôn thấy |
| R3 | Quên một chỗ dùng cây đầy đủ thay danh sách đang hiện, hay ngược lại | Hai tên biến khác nhau; AC-7 và AC-10 đi qua từng chỗ |
| R4 | Sticky còn hiện dù việc gốc đã xong (đang giữ chữ) có thể khó hiểu | Có câu giải thích ở chân sticky (AC-6) |
| R5 | Bỏ tick việc con mà lỗi, đúng lúc việc gốc được đóng: câu lỗi nằm trong sticky vừa ẩn | Chấp nhận: rất hiếm, dữ liệu vẫn đúng luật |

## Cỡ và cách cắt
Không server, không migration, không route. Web: một hàm ẩn/hiện, một hook so bảng, một loại câu ở khay, hàng nút, phần giữ chữ, đổi "Đã xong". Khoảng 25 e2e mới và 8 chỗ sửa.

Vượt thì cắt theo thứ tự này, báo user trước:
1. AC-10, hai câu riêng khi hoàn tác vào chỗ ẩn: dùng câu "Đã lấy lại…" sẵn có.
2. AC-5, bấm tiến độ lúc ẩn: thành chữ không bấm được, chỉ còn đường bỏ tick.

Không cắt: AC-6, phần luôn thấy của AC-5, AC-7. Thiếu chúng thì mất chữ, kẹt, hoặc trái điều user đã chốt.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Server, chỉ test:** khoá bằng unit hai điều web dựa vào ở `GetBoard` (AC-5).
2. **Web, hàm thuần:** sticky nào ẩn (ba điều kiện, giữ lan lên trên), "Đã xong" luôn kèm việc gốc khi mở, khi nào có nút (AC-1, 3, 5, 6).
3. **Web, lưới và giữ chữ:** thẻ báo đang giữ chữ; lưới, đích chuyển, thứ tự, miễn gập dùng danh sách đang hiện (AC-2, 4, 6, 10). Kiểm: e2e 145–147, 155 và 157 bản mới xanh.
4. **Web, nút "Xong việc gốc"**, bận, lỗi, focus (AC-1, 2, 3, 9).
5. **Web, hàm so bảng, hook và khay:** vừa ẩn, "Hiện lại", tự mở lại, bỏ câu lỗi cũ, nhịp khoá "Hoàn tác" (AC-2, 4, 7, 8, 9).
6. **Web, các lối còn lại:** tiến độ khi ẩn, hoàn tác vào chỗ ẩn, mở sticky con từ bảng cũ (AC-5, 8, 10); màn hẹp (AC-11).
7. **Docs:** hướng dẫn tool todo (màn hình, e2e, bẫy "danh sách đang hiện hay cây đầy đủ"), gỡ chữ nháp ở docs domain và ADR-0063. "Có gì mới" nói rõ: việc gốc xong thì sticky con ẩn, bỏ tick là hiện lại.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 11 AC, cỡ M nhỏ, chỉ web, 4 câu hỏi mở. Thử trên bản sao: 222/230 e2e cũ xanh, đỏ đúng 8 test của 157 cần đổi |
| 1b Tư vấn | 2026-12-24 | advisor: bỏ qua — chỉ web, không migration, port hay API mới, theo đúng ADR-0063, đảo lại dễ |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ spec. Câu hỏi mở theo đề xuất, trình user ở GATE 2; việc đổi 8 e2e của 157 user duyệt trước khi khoá (GATE 3) |
| 2 Design | 2026-12-24 | Canvas (riêng tư): https://claude.ai/artifact/KTdR5i95wPe623GhkKMWJ5, 22 khung, không token mới. Hàng nút ở **chân sticky**, dưới dải đáy, để không đẩy ô tick và ô ghi nhanh (`use-sticky-scroll.ts` phải trừ chiều cao hàng này khỏi `roomHeight`). **Chờ user (GATE 2):** duyệt canvas; câu hỏi mở 2, 3, 4; 9 chỗ ngoài AC, orchestrator khuyên nhận 1–8, để nguyên 9: (1) bấm tiến độ lúc ẩn: câu ở khay thêm "Hiện lại sẽ bỏ tick việc gốc."; (2) tên quá 60 ký tự cắt "…" trong câu mới của 158, đủ ở `title`; (3) "Đang lưu…" thay câu bên trái khi gửi quá 400ms; (4) sticky còn hiện vì giữ chữ thì ghi "Việc gốc đã xong. Sticky này còn hiện vì có chữ chưa lưu." (`todo-child-held`); (5) khoá 500ms cho "Xong việc gốc" ở mọi sticky và "Hiện lại" sau khi một sticky ẩn; (6) nút tự mất lúc giữ focus thì focus về ô ghi nhanh của sticky đó; (7) `title` cho tiến độ lúc ẩn (icon `IconEyeOff`, nền trong), cùng chữ `aria-label`; (8) lỗi "Hiện lại" là `role="alert"`; (9) "Còn việc bên dưới" có thể đứng ngay trên "Đã xong hết n việc.", chữ thuộc e2e 146 đã khoá |
| GATE 2 | 2026-12-24 | User duyệt canvas, ba câu sản phẩm và 9 chỗ ngoài AC theo khuyến nghị (nhận 1–8, để nguyên 9). AC-1, 5, 6, 9, 11 và mục UI đã cập nhật |
| 3 E2e | 2026-12-24 | `e2e/specs/158-todo-close-child-sticky.spec.ts` 60 test; sửa đúng 8 test của 157 theo bảng (3 đỏ, 46 xanh trước implement). `e2e-writer` thử bằng code tạm trên bản sao: 158 và 157 xanh hết, chạy hai lượt. **Chưa khoá, chờ user (GATE 3)**; tới khi khoá thì `pnpm e2e:lock:check` đỏ |
| GATE 3 | 2026-12-24 | Orchestrator tự chạy 60 test: đỏ cả 60 vì thiếu tính năng. User đồng ý khoá 158 và 8 chỗ sửa của 157; được sửa **lỗi kỹ thuật** của riêng file e2e 158 rồi khoá lại, báo user từng chỗ. "Con trỏ đã rời sticky con" (AC-6) hiểu là focus |
| 4 Implement | 2026-12-24 | Bước 1–7, chỉ web, không đổi server, API, DB. E2e 158 không phải sửa sau khi khoá |
| 5 Verify | 2026-12-24 | Orchestrator tự chạy `pnpm verify` ở `a04300b`: 8255 unit, 1071/1071 e2e. Sau khi sửa theo review (`b2ffbd8`, chỉ trong Todo): typecheck, 8292 unit, e2e 145–158 290/290, thêm một lượt 158 60/60; e2e tool khác không chạy lại |
| 6 Review | 2026-12-24 | reviewer: không must-fix, 2 should-fix (khay im sau hoàn tác; focus về đầu trang), 9 nit. Đã sửa hết trừ N3 (tick việc khác cùng sticky làm mất câu lỗi cạnh nút, nút vẫn bấm được) và N8 ("Hoàn tác" còn ở bên trái dù hết câu). Lỗi tick chỉ ghi ở nơi vừa bấm. N5 (mất cú bấm lúc sticky ẩn) thử bằng chuột thật: đúng, chưa có e2e. advisor: bỏ qua, không đụng điều kiện của `/advise` |
| 5b Dùng thử | 2026-12-24 | Vai member "Linh", 5/5 việc xong. Vướng nhất: xem lại bước cũ phải bỏ tick việc gốc, từng tầng một (user đã chấp nhận ở GATE 2, xem lại ở K2). Khác: gọn cả nhánh thì không còn chữ của tầng dưới và không có ô tìm; xoá việc gốc không nhắc việc con đã xong; ⋯ mở suốt tới khi bấm lại; biểu tượng mắt phải đoán |
| 6b Có gì mới | 2026-12-24 | Có note, 1 câu, agent `whats-new-writer` |
| 7 Đóng | 2026-12-24 | Đóng theo quyền uỷ. Chưa tạo PR; 157 và 158 ra cùng PR |
