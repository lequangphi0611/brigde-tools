# 157 — Mở một việc thành sticky con

- Trạng thái: done
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`)
- Cần UI: **có**
- Cỡ: **M**. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (M1b), `docs/product/tools/todo/vision.md` (nhật ký 2026-12-23), ADR-0063 (`docs/architecture/adr/0063-todo-task-tree-child-sticky.md`), `docs/features/146-todo-edit-arrange/spec.md`, `docs/features/147-todo-today-strip/spec.md`.

## User story
Là người có việc lớn gồm nhiều bước, tôi muốn mở một việc thành sticky con rồi chia tiếp trong đó, bao nhiêu tầng cũng được, để biết bước kế tiếp mà không phải viết lẫn vào danh sách chung.

**Từ dùng trong spec.** *Việc gốc*: việc đã được mở. *Việc con*: việc nằm trong sticky con. *Nhánh* của một việc: sticky con của nó và mọi thứ bên dưới. "Còn trên bảng": định nghĩa ở ADR-0063.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** đang ở `/todo`, thấy việc "cài môi trường dự án" trong sticky "setup mac" quá to để làm một lần.
2. **Mở:** ⋯ của việc → "Mở sticky con". Sticky con hiện ra, con trỏ ở ô ghi nhanh, gõ tiếp các bước (AC-1).
3. **Chia tiếp:** trong sticky con, mở "cài docker" thành sticky con nữa (AC-2).
4. **Đi lại:** số tiến độ ở việc gốc dẫn xuống sticky con, "Từ: …" dẫn về việc gốc (AC-3).
5. **Làm:** tick từng việc con, số ở việc gốc tăng theo (AC-4). Hết việc con thì tick được việc gốc (AC-5).
6. **Biết đã xong:** việc gốc ghi "2/2", tick được, gạch ngang.
7. **Lần đầu:** không có màn riêng. Người chưa mở việc nào thì bảng như cũ, chỉ thêm một nút trong ⋯.
8. **Khi sai hay lỗi:** xoá nhầm thì "Hoàn tác" trả lại cả nhánh (AC-9, AC-10); lệnh lỗi thì có câu báo ở khay, bảng giữ nguyên (AC-15).

## Trả lời nhanh các câu phải chốt

| Câu | Trả lời | AC |
|---|---|---|
| Việc gốc tick được khi nào, lúc chưa có 158? | Khi sticky con không còn việc chưa xong, kể cả sticky con trống. Tick xong sticky con **vẫn nằm trên bảng**; ẩn nó đi là 158 | 5 |
| Có việc mới dưới một việc gốc đã xong? | Việc gốc và các tầng trên tự về chưa xong | 6 |
| Mở lần hai? | Không tạo thêm; đưa tới sticky con đang có. Đã xoá sticky con thì được sticky trống mới | 7 |
| Mở việc đã xong? | Không có nút; server từ chối | 13 |
| Xoá sticky con? | Việc con đi cùng; việc gốc ở lại và thành việc thường | 9 |
| Xoá việc gốc hoặc sticky cha? | Cả nhánh khỏi bảng, không hỏi trước; "Hoàn tác" một lần trả lại hết | 10 |
| Chuyển việc gốc? | Nhánh đi theo; không chuyển được vào nhánh của chính nó | 11 |
| Sửa tên việc gốc? | Tên sticky con đổi theo | 8 |
| Đổi tên, màu sticky con? | Không có. Tên sửa ở việc gốc, màu theo sticky chủ đề | 8 |
| Tiến độ đếm gì? | Việc con trực tiếp, đã xong trên tổng, theo trạng thái server đã xác nhận; không đếm cháu, việc đã xoá, dòng chưa lưu | 4 |
| Trong Hôm nay? | Việc gốc và việc con đều đưa vào được; khoá tick như ở sticky | 12 |
| Đứng đâu trong lưới? | Sau các sticky của cùng chủ đề, trước sticky chủ đề kế tiếp | 14 |
| Gập việc xong, dán nhiều dòng? | Như mọi sticky; việc gốc đã xong không bị gập | 13, 14 |

## Hiện trạng (đọc code 2026-12-23)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| Migration mới nhất trên mọi nhánh remote là 0045 | `git ls-tree` từng nhánh | Dùng **0046**; kiểm lại ngay trước merge |
| `name`, `color` của `todo_sticky` là `NOT NULL` | migration 0043 | Sticky con ghi giá trị giữ chỗ, không dựng lại bảng |
| "Còn trên bảng" chỉ xét một tầng (`LIVE_TASK`) | `sqlite-task-board-repository.ts` | Phải xét theo cây |
| Trần 20 và trùng tên lấy từ `listStickies` | `add-sticky.ts`, `set-sticky-deleted.ts`, `edit-sticky.ts`, `TodoBoardPage.tsx` | Mỗi chỗ phải lọc còn sticky chủ đề |
| Lỗi tick nào cũng ra câu "Hãy tick lại" | `tick-sender.ts` | Mã từ chối mới cần câu riêng |
| Tick của các việc khác nhau gửi song song | `tick-sender.ts` | Khoá tick tính từ trạng thái đã xác nhận, để lệnh của việc gốc không tới trước lệnh của việc con |
| Route `PUT` không cần thân thì khai `bodyOptional`; khai rồi thì không được khai `maxBodyBytes` | `api-route.ts`, tiền lệ `PUT` ngày nghỉ của Worklog (091) | Route mở sticky con khai riêng, không dùng chung hằng `write` của `todo-api.ts` |

## Acceptance criteria

Chữ trong ngoặc kép là chữ chốt (design duyệt 2026-12-24). Dữ liệu gieo qua API thật của app fake.

```gherkin
Scenario: AC-1 Mở một việc thành sticky con
  Given sticky "setup mac" (màu 2) có "cài môi trường dự án" và "cài font"; sau nó là sticky "Việc chung"
  When mở ⋯ của "cài môi trường dự án" rồi bấm "Mở sticky con" (chuột, hoặc chỉ bằng bàn phím)
  Then có sticky mới tên "cài môi trường dự án", cùng màu 2, có dòng "Từ: setup mac", chưa có việc nào
  And hàng nút đóng, con trỏ ở ô ghi nhanh của sticky mới và ô đó nằm trong khung nhìn
  And "cài môi trường dự án" vẫn ở nguyên chỗ trong "setup mac", chưa xong
  And tải lại trang vẫn đúng
  And dòng "Đang lưu", "Chưa lưu" không có ⋯ nên chưa mở được

Scenario: AC-2 Nhiều tầng
  Given đã mở "cài môi trường dự án" và ghi vào đó "cài docker", "chạy make verify"
  When mở tiếp "cài docker" rồi ghi "tải bản cài" vào sticky con của nó
  Then sticky "cài docker" có dòng "Từ: cài môi trường dự án" và cùng màu với "setup mac"
  And ghi nhanh, tick, sửa tên việc, sắp xếp, dán trong đó chạy như ở sticky chủ đề
  And tầng thứ tư mở được bằng đúng cách đó

Scenario: AC-3 Đi lại giữa việc gốc và sticky con
  Given sticky con "cài docker" và việc gốc của nó cách nhau hơn một khung nhìn
  When bấm "Từ: cài môi trường dự án"
  Then việc gốc "cài docker" nằm trong khung nhìn, focus ở nút tiến độ của nó
  When bấm nút tiến độ
  Then sticky con nằm trong khung nhìn, focus ở ô ghi nhanh của nó
  And trình đọc màn hình đọc nút tiến độ là "Tới sticky con cài docker, đã xong 1 trên 3 việc"

Scenario: AC-4 Tiến độ
  Given sticky con của P có 5 việc, 2 việc đã xong; một trong 5 việc lại có sticky con riêng với 4 việc
  Then dòng P có nút ghi "2/5" (không cộng 4 việc tầng dưới)
  When tick một việc con
  Then nút ghi "3/5" khi server đã lưu lần tick đó
  When xoá một việc con chưa xong, rồi ghi thêm hai việc
  Then nút ghi "3/4" rồi "3/6"
  And dòng "Đang lưu", "Chưa lưu" chưa tính vào tiến độ; lưu xong mới tính
  And sticky con chưa có việc nào thì nút ghi "Trống", trình đọc màn hình đọc "Tới sticky con {tên}, chưa có việc nào"

Scenario: AC-5 Còn việc con thì chưa tick được
  Given sticky con của P có 3 việc chưa xong
  When tick P ở sticky, hoặc ở dải Hôm nay
  Then P vẫn chưa xong, không request nào được gửi, khay ghi "Còn 3 việc chưa xong trong “P”."
  And câu đó là thông báo thường (role="status", todo-arrange-status), không phải lỗi
  And ô tick của P là aria-disabled, có gạch ngang và title cùng câu đó, vẫn nhận focus; giống nhau ở sticky và ở dải
  When cả 3 việc con đã xong
  Then tick P được; P đã xong, sticky con vẫn ở trên bảng
  And sticky con trống cũng tick được P
  And số ở khay và số ở nút tiến độ lấy từ cùng trạng thái server đã xác nhận: việc con vừa tick mà chưa lưu xong vẫn tính là chưa xong, nên P mở khoá ngay sau khi lần lưu đó xong
  And dòng "Đang lưu", "Chưa lưu" không khoá P; dòng đó lưu xong sau khi P đã xong thì P mở lại theo AC-6
  When bảng đang cũ nên P trông như tick được, nhưng tab khác vừa ghi thêm việc con
  Then P về chưa xong, khay ghi "Còn việc chưa xong trong “P”." (role="alert", todo-board-error), bảng tải lại

Scenario: AC-6 Có việc mở lại thì các việc gốc phía trên mở lại
  Given ba tầng: A có sticky con chứa B, B có sticky con chứa C; A, B, C đều đã xong
  When bỏ tick C
  Then C, B, A đều chưa xong, ở cả sticky và dải Hôm nay, không hỏi gì
  And kết quả như vậy khi, thay cho bỏ tick C: ghi việc mới vào sticky con của B; hoàn tác một việc chưa xong đã xoá ở đó; chuyển một việc chưa xong vào đó
  And hoàn tác sticky con còn việc chưa xong mà việc gốc đã được tick trong lúc nó bị xoá thì việc gốc cũng mở lại
  And giới hạn 200 không chặn việc mở lại này

Scenario: AC-7 Mở lần hai, hai tab, mất câu trả lời
  Given P đã có sticky con
  Then ⋯ của P không có "Mở sticky con"; nút tiến độ là lối tới sticky con
  When hai tab cùng mở P (bảng ở hai tab đều chưa thấy sticky con)
  Then chỉ có một sticky con, cả hai tab đưa con trỏ tới nó
  When server đã mở nhưng câu trả lời bị mất, và đọc lại được bảng
  Then như mở thành công, không câu lỗi
  When xoá sticky con rồi mở lại P
  Then có sticky con mới, trống

Scenario: AC-8 Tên và màu theo gốc
  Given ba tầng dưới sticky chủ đề S
  When sửa tên việc gốc P thành "cài lại docker"
  Then tên sticky con của P, dòng "Từ: …" của các sticky con ngay dưới nó và nhãn trong dải Hôm nay đổi theo
  When đổi màu S
  Then mọi sticky con dưới S đổi màu theo
  And ⋯ của sticky con chỉ có "Lên trước", "Xuống sau", "Xoá sticky" theo thứ tự đó; không có "Đổi tên, màu"
  And tên việc gốc 200 ký tự, hoặc trùng tên một sticky khác, vẫn mở được
  And đặt tên sticky chủ đề trùng tên một sticky con vẫn được

Scenario: AC-9 Xoá sticky con và hoàn tác
  Given sticky con của P có 2 việc chưa xong, một trong hai có sticky con riêng với 1 việc chưa xong
  When xoá sticky con của P
  Then nó và sticky con bên dưới khỏi bảng, khay ghi "Đã xoá sticky “P” cùng 3 việc chưa xong." kèm "Hoàn tác"
  And P vẫn còn, hết nút tiến độ, tick được, mở lại được; focus ở ⋯ của P
  When "Hoàn tác"
  Then cả nhánh trở lại đúng chỗ, đúng thứ tự, đúng việc đã xong
  And việc con đã bị xoá riêng từ trước vẫn là đã xoá

Scenario: AC-10 Xoá việc gốc hoặc sticky cha khi có cả nhánh
  Given sticky S chứa P và Q chưa xong; nhánh của P có 4 việc chưa xong ở hai tầng
  When xoá P
  Then P và cả nhánh khỏi bảng cùng lúc, khay ghi "Đã xoá “P” cùng 4 việc chưa xong trong sticky con."
  And nhánh không còn việc chưa xong thì chỉ ghi "Đã xoá “P”."
  When "Hoàn tác" một lần
  Then P và cả nhánh trở lại như cũ
  When xoá S
  Then khay ghi "Đã xoá sticky “S” cùng 6 việc chưa xong."; hoàn tác trả lại hết
  And còn dòng đang lưu hay chưa lưu ngay trong S thì chưa xoá được S, như 146
  When một sticky con bên dưới còn dòng "Chưa lưu" rồi xoá P, S hoặc sticky con phía trên nó
  Then vẫn xoá được; dòng đó hiện nguyên chữ ở khối "Việc chưa lưu của sticky đã bị xoá"; hoàn tác thì dòng về lại sticky con và "Thử lại" lưu được
  When xoá sticky con của P, xoá tiếp P, đóng mục của P ở khay rồi hoàn tác sticky con
  Then không gì sống lại, khay ghi "Việc gốc của sticky này đã bị xoá nên chưa lấy lại được."
  When xoá sticky con của P, mở P thành sticky con mới, rồi hoàn tác sticky con cũ
  Then sticky con cũ không trở lại, khay ghi "“P” đang có sticky con khác nên chưa lấy lại được sticky này."

Scenario: AC-11 Chuyển việc gốc
  Given S chứa P có hai tầng bên dưới; T là sticky chủ đề khác, khác màu
  When chuyển P sang T
  Then P ở cuối T; các sticky con giữ nguyên chỗ trong lưới và việc bên trong, đổi sang màu T; sticky con của P ghi "Từ: T"
  And "Chuyển sang…" của P không liệt kê sticky nào trong nhánh của P
  And chuyển được một việc ra khỏi nhánh, vào nhánh khác, và chuyển việc gốc vào sticky con của việc khác
  When tab khác vừa làm cho sticky đích nằm dưới P rồi mới bấm "Chuyển"
  Then không chuyển, khay ghi "Bảng vừa đổi ở nơi khác. Hãy thử lại."
  When hai lệnh tới liền nhau: chuyển A vào nhánh của B, và chuyển B vào nhánh của A
  Then lệnh tới trước thành công, lệnh tới sau bị từ chối
  And sau mọi chuỗi mở, chuyển, xoá, hoàn tác, đi ngược từ sticky nào cũng tới một sticky chủ đề

Scenario: AC-12 Hôm nay
  Given P và một việc con X của P đều đưa vào Hôm nay
  Then nhãn của X là "P" theo màu của sticky chủ đề; P bị khoá tick như AC-5
  When xoá sticky con của P
  Then X rời dải cùng lúc, P ở lại và tick được; hoàn tác thì X về đúng chỗ trong dải
  When P đã xong rồi bị mở lại theo AC-6
  Then P trở lại phần chưa xong của dải và có số thứ tự
  And việc hôm trước nằm trong nhánh đã xoá thì không có trong danh sách chọn lại

Scenario: AC-13 Việc đã xong
  Given P đã xong và chưa có sticky con
  Then ⋯ của P không có "Mở sticky con"
  When tab khác vừa tick P, tab này bấm "Mở sticky con"
  Then không mở, khay ghi "Việc này đã xong. Bỏ tick rồi mở sticky con."
  Given P đã xong và đang có sticky con; sau đó 25 việc khác cùng sticky cũng xong
  Then dòng P vẫn hiện trong phần "Đã xong" dù đang gập, "Từ: …" vẫn dẫn tới được
  And phần "Đã xong" của sticky con gập và mở như mọi sticky

Scenario: AC-14 Trần, thứ tự trong lưới, dán
  Given bảng có đủ 20 sticky chủ đề
  Then vẫn mở được sticky con; "Thêm sticky" vẫn bị khoá
  Given 19 sticky chủ đề và 5 sticky con
  Then vẫn thêm được một sticky chủ đề
  Given thứ tự lưới là S, T; mở lần lượt A rồi B của S, rồi C trong sticky con của A
  Then thứ tự là S, A, B, C, T; "Lên trước", "Xuống sau" dời được sticky con qua mọi sticky
  When dán 10 dòng vào sticky con
  Then thành 10 việc con, tiến độ của việc gốc cộng 10; dán không tự tạo sticky con

Scenario: AC-15 Lỗi và server chậm khi mở
  Given server trả lời chậm
  When bấm "Mở sticky con" hai lần
  Then chỉ một request; nút báo bận; sticky con hiện khi server trả lời
  When lệnh lỗi (500, mất mạng, quá 15 giây mà đọc lại không thấy)
  Then không có sticky con, khay ghi "Chưa mở được sticky con cho “P”. Hãy thử lại."
  And P vừa bị xoá ở tab khác thì khay ghi "Việc này không còn trên bảng." và dòng P biến mất

Scenario: AC-16 Luật API và riêng tư
  Then PUT /api/todo/tasks/:id/child là "self", tool "todo"; không thân hoặc thân "{}" → được; thân khác → 400; có thân mà không phải JSON → 415
  And gọi lại khi đang có sticky con → 200 với đúng sticky con đó, không đổi gì
  And với việc của người khác, không tồn tại, đã xoá hoặc trong nhánh đã xoá → cùng một thân 404
  And đổi tên, màu một sticky con → 409 "not_topic"
  And GET bảng của người khác không có gì của cây này; việc của người khác không thành việc gốc của mình được
  And không dòng log nào chứa tên việc

Scenario: AC-17 Dữ liệu
  Given DB ở 0045 có sticky, việc, mục Hôm nay
  When chạy migration mới
  Then mọi hàng cũ không đổi và mọi sticky cũ là sticky chủ đề
  And DB không nhận hai sticky con chưa xoá cho cùng một việc
  And việc gốc đã xong thì sticky con còn trên bảng của nó không có việc chưa xong, sau mọi thao tác ở trên

Scenario: AC-18 Màn hẹp và tên dài
  Given việc gốc tên 200 ký tự liền, có tiến độ, đang ở Hôm nay và đang mở ⋯; sticky con của nó đang hiện
  When khung nhìn rộng 1280, 720 và 375
  Then trang không cuộn ngang; tên, "Từ: …", tiến độ và nút không tràn khỏi sticky
  And tên có link hoặc chữ Nhật hiện nguyên văn ở tên sticky con
  And tên sticky con cắt sau 2 dòng, "Từ: …" cắt 1 dòng, nhãn chủ đề ở dải Hôm nay cắt sau 2 dòng; cả ba có title là chữ đầy đủ (với "Từ: …" thì gồm cả "Từ: ")
  And trong "Chuyển sang…", tên sticky và tên sau "từ" được cắt riêng: dài hơn 40 ký tự thì còn 40 ký tự kèm "…"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-15, AC-18 | e2e | `e2e/specs/157-todo-child-sticky.spec.ts` |
| AC-4, 5, 8, 10, 11 (tiến độ, khoá tick, tên và màu suy ra, nhánh, đích chuyển) | thêm unit web | test của feature `board` |
| AC-5, 6, 7, 9, 10, 11, 13, 14 (luật ở server) | thêm unit server | test use case của `task-board` |
| AC-16 | unit; riêng tư hai tài khoản thêm một e2e | `todo-api.test.ts` |
| AC-17, câu cuối AC-11 | unit, gồm một test chạy chuỗi thao tác ngẫu nhiên với hạt giống cố định trên SQLite `:memory:` | `migrations.test.ts`, test repository |

## E2e đã khoá
**Không phải đổi dòng nào.** Đã thử trên bản sao của repo: thêm nút "Mở sticky con" cùng hàng với "Đưa vào Hôm nay", chạy cả năm file 145, 146a, 146b, 147, 155 thì 181/181 xanh. Phép thử chỉ có cái nút, chưa có code thật; `pnpm verify` cuối story mới là bằng chứng.

| Test | Ràng buộc |
|---|---|
| 146a, 146b, 147 (`tabTo`, tối đa 10 lần Tab) | Chỉ thêm một điểm dừng trong hàng nút ⋯ |
| 145 AC-10, 146a AC-6, AC-7 (trần 20) | Trần và trùng tên giữ nguyên với sticky chủ đề |
| 146b AC-18 (một sticky thì không có "Chuyển sang") | Danh sách đích rỗng thì không vẽ |
| 146b AC-19 (thứ tự; sticky mới ở cuối) | Tạo sticky chủ đề vẫn đứng cuối bảng |
| 145 (88), 146a, 146b (`getByText(tên, { exact: true })`) | Tiến độ là phần tử riêng, không nằm trong phần tử chứa tên |

**Unit (không khoá) phải sửa kỳ vọng:** `apps/app/src/server/api-route.test.ts` (thêm route), `apps/app/src/server/todo-api.test.ts` (69, thêm `parent`), `apps/app/src/tools/todo/http/todo-api.test.ts`, `apps/app/src/cli/user/run-user.test.ts` (`user_version` 46).

## Thiết kế kỹ thuật
Quyết định và phương án loại: ADR-0063. Dưới đây là phần ADR không nói.

**Server**
- Migration `0046-todo-child-sticky.sql`: cột `parent_task_id INTEGER` (`NULL` = chủ đề, không khoá ngoại) và unique index `(user_id, parent_task_id)` cho hàng có `parent_task_id` và chưa xoá. Chỉ `ADD COLUMN`.
- Domain: `Sticky` thành hợp của sticky chủ đề (có `name`, `color`, `parent: null`) và sticky con (`parent: { kind: "task", id }`, không tên, không màu). TypeScript chỉ ra mọi chỗ còn coi sticky nào cũng có tên.
- `OpenChildSticky`: việc còn trên bảng (không thì `task_not_found`), rồi sticky con đang có (trả luôn), rồi việc chưa xong (`task_done`), rồi tạo và đặt chỗ. Giá trị cột `client_key` do server sinh. Mốc đặt chỗ là sticky chủ đề đầu tiên đứng sau sticky chứa việc gốc; không có thì cuối.
- Một hàm "mở lại lan lên" dùng ở `AddTask`, `SetTaskDone`, `SetTaskDeleted`, `PlaceTask`, `SetStickyDeleted`. Dừng ở việc gốc đầu tiên đang chưa xong.
- `SetTaskDone`: chỉ khi chuyển từ chưa xong sang xong mới kiểm việc con (`subtasks_open`). `PlaceTask`: thêm `own_branch`. `SetStickyDeleted`: khôi phục sticky con không xét trần 20 và trùng tên, mà xét `parent_deleted`, `child_sticky_exists`; xoá sticky đã khỏi bảng vì tầng trên bị xoá thì trả 404, như luật của việc ở 146.
- **Đọc cả bảng:** đọc phẳng hai bảng, lọc `deleted_at IS NULL`, rồi một hàm thuần ở domain giữ lại phần còn trên bảng. Bản SQLite và bản trong bộ nhớ dùng chung hàm này. Hàm đi từ sticky chủ đề xuống, nên dữ liệu hỏng có vòng không làm nó chạy mãi.
- **Tìm một thứ:** `findSticky`, `findTask` đi ngược theo khoá chính tới sticky chủ đề; chống vòng và mở lại lan lên dùng chung đường đi này. Gặp lại chỗ đã qua thì báo lỗi.
- `listTasksOfSticky`, `countOpenTasks` chỉ lọc `deleted_at`; port ghi điều kiện "người gọi đã kiểm sticky còn trên bảng". Các nơi đang gọi (`AddTask`, `PlaceTask`, `EditSticky`, `AddSticky`) đều đã kiểm trước.
- Trần 20 và trùng tên chỉ cần sticky chủ đề chưa xoá, không cần dựng cây.

**API**
- `PUT /api/todo/tasks/:id/child`, không thân (`bodyOptional`, hàm ghi sẵn có của web gửi `{}`) → sticky con, mới hay đang có. Mã mới, đều 409: `task_done`, `subtasks_open`, `own_branch`, `parent_deleted`, `child_sticky_exists`, `not_topic`.
- Sticky trong GET thêm `parent: { kind: "task", id } | null`; sticky con có `name: null`, `color: null`. *Đã cân nhắc:* server điền sẵn tên, màu → web ít việc hơn, nhưng cache có bản chép phải vá mỗi lần sửa tên, đổi màu, chuyển việc.
- `GetBoard` luôn trả việc gốc đã xong của sticky con còn trên bảng, như việc đang ở Hôm nay, kể cả ngoài 20 việc gần nhất. Nhờ vậy web luôn tìm được việc gốc.

**Web**
- Một hàm thuần dựng cây từ bảng: tên, màu, sticky chứa việc gốc, nhánh của một việc. Mọi chỗ vẽ lấy từ đó. Gỡ một việc hoặc sticky khỏi cache thì gỡ luôn nhánh.
- Tiến độ và khoá tick tính bằng một hàm từ bảng trong cache (`doneCount` và số việc chưa xong đã lưu), không cộng lần tick đang gửi hay hàng chờ ghi nhanh. Số "n chưa xong" ở đầu sticky vẫn như cũ (tính cả hai thứ đó), nên có thể khác tiến độ trong lúc chờ server.
- `subtasks_open` báo ở khay, không dùng câu "Hãy tick lại".
- Mở sticky con: gửi, đọc lại bảng rồi mới đưa con trỏ tới. Không vẽ trước, vì chưa có id và chỗ đứng.
- `Deleted` của việc có thêm số việc chưa xong đã lưu trong nhánh; của sticky thì cộng thêm phần bên dưới. Lệnh tick của việc trong nhánh vừa bị chính tab này xoá thì không báo "Việc này không còn trên bảng".
- "Chuyển sang…" ghi sticky con là "{tên} (từ {sticky chứa việc gốc})" để phân biệt tên trùng.

## Tác động domain
- **Thuật ngữ:** Sticky chủ đề, Sticky con, Việc gốc, Việc con, Nhánh, Tiến độ, Mở lại lan lên (đã thêm nháp vào `docs/domain/ubiquitous-language.md`).
- **Invariant:** mục "Sticky con (157, nháp)" ở `docs/domain/bounded-contexts/task-board.md`.
- **Port:** `TaskBoardRepository` thêm tạo và tìm sticky con; nghĩa "còn trên bảng" đi theo cây. Không port mới, không event.
- **ADR:** 0063 (Accepted).

## Tương thích story sau
- **158** còn lại: nút đóng sticky con (tick việc gốc hộ), ẩn sticky con của việc gốc đã xong, lối mở lại, chữ. Không migration. Sticky con của việc gốc đã xong từ 157 sẽ ẩn ngay khi có 158; spec 158 phải nói cho người dùng biết.
- **158, đọc trước khi viết spec** (từ review và dùng thử 157; user chốt để 158 làm hai mục đầu):
  - Các tầng trên tự mở lại mà không có lời báo: thêm một câu ở khay.
  - "2/2" rồi mà không có gì nhắc tick nốt việc gốc: nút đóng sticky con phải lo.
  - Việc gốc đã xong đang được miễn gập (`StickyCard.tsx`) và luôn có trong GET (`get-board.ts`). Khi sticky con ẩn thì chỉ miễn gập việc gốc có sticky con đang hiện, và quyết GET có còn trả sticky đã đóng không (nhãn ở Hôm nay lấy tên, màu từ đó).
  - Dòng "Chưa lưu" không khoá việc gốc: sticky con ẩn đi thì dòng đó hiện ở đâu.
- **159:** `open-child-sticky.ts` đặt chỗ theo lưới; ADR-0064 nói sticky con mới đứng đâu khi bảng đã kéo tự do.
- **159, 160:** `parent` trong GET đủ để vẽ dây. Đang ở lưới thì dùng thứ tự của AC-14.
- **151:** không gợi ý cả việc gốc lẫn việc con. **152:** `done_at` của việc gốc có thể bị xoá do mở lại lan lên.

## UI
Canvas đã duyệt (2026-12-24, riêng tư): https://claude.ai/artifact/5D9ndVACKzoCxFMPorgPak. Khung: `Main`, `MainToi`, `MoMenu`, `VuaMo`, `KhoaTick`, `KhayXoa`, `LoiMo`, `ChuyenSang`, `TienDo`, `TienDoToi`, `MenuCon`, `TenDai`, `TenDaiMo`, `Hep375`, `Hep375Toi`, `Hep375Mo`, `Hep375Khoa`, `Hep375Dai`. Lớp `td-*` trong canvas là đề xuất cho CSS module, `x-*` chỉ để vẽ. Không token mới.

- **Sticky con:** dải tên hai hàng: "↰ Từ: …" (`--ink-muted`), số việc, ⋯; rồi tên, rộng hết sticky. Dải không tô đậm, chỉ có đường kẻ `--sticky-strong` ở đáy. "Chưa lưu" nằm ngang cạnh số việc.
- **Dòng việc gốc:** số Hôm nay, nút tiến độ "↳ 2/5", ⋯. Nút cao 24px, nền `--bg`, bo `--radius-sm`, không viền; dòng một hàng chữ vẫn cao 32px. Icon mũi tên `aria-hidden`.
- **Ô tick bị khoá:** nền trong, gạch ngang `--sticky-control`.
- **"Mở sticky con":** cùng hàng, ngay sau "Đưa vào Hôm nay". Đang mở: `aria-disabled`, kiểu báo bận sẵn có. Lỗi mở: hàng nút ⋯ vẫn mở để bấm lại.
- **Trạng thái:** loading và lỗi đọc bảng như 145. Sticky con trống: "Chưa có việc nào." như sticky thường.

| Chỗ | Chữ |
|---|---|
| Nút trong ⋯ | "Mở sticky con" |
| Dải tên sticky con | "Từ: {tên sticky chứa việc gốc}" |
| Tiến độ | "{xong}/{tổng}", "Trống" |
| `aria-label` tiến độ | "Tới sticky con {tên}, đã xong {x} trên {n} việc"; "Tới sticky con {tên}, chưa có việc nào" |
| Tick bị khoá (khay, `title`) | "Còn {n} việc chưa xong trong “{tên}”." |
| Server từ chối tick | "Còn việc chưa xong trong “{tên}”." |
| Xoá việc gốc | "Đã xoá “{tên}” cùng {n} việc chưa xong trong sticky con."; n = 0: "Đã xoá “{tên}”." |
| Xoá sticky con | "Đã xoá sticky “{tên}” cùng {n} việc chưa xong." (câu sẵn có) |
| Lỗi mở | "Chưa mở được sticky con cho “{tên}”. Hãy thử lại." |
| Mở việc đã xong | "Việc này đã xong. Bỏ tick rồi mở sticky con." |
| Hoàn tác, việc gốc đã xoá | "Việc gốc của sticky này đã bị xoá nên chưa lấy lại được." |
| Hoàn tác, đã có sticky con khác | "“{tên}” đang có sticky con khác nên chưa lấy lại được sticky này." |
| "Chuyển sang…" | "{tên} (từ {sticky chứa việc gốc})" |

`data-testid` mới: `todo-task-open-child`, `todo-task-progress`, `todo-sticky-parent` (nút "Từ: …"). `data-parent-task` (id việc gốc) trên `todo-sticky` của sticky con. Dùng lại: `todo-task-toggle`, `todo-today-toggle` (thêm `aria-disabled`, `title`), `todo-arrange-status`, `todo-board-error`, `todo-undo`.

## Ngoài phạm vi
- Đóng, ẩn, gập sticky con hoặc cả nhánh (158, sau K2); vị trí tự do (159); dây nối (160).
- Mở issue thành sticky con; biến sticky chủ đề thành sticky con, hoặc ngược lại; nối tay hai sticky.
- Việc gốc tự xong khi việc con xong hết.
- Tiến độ trong dải Hôm nay; tiến độ cộng dồn nhiều tầng.

## Câu hỏi mở
Không còn.

**User quyết** (2026-12-24, ở bước duyệt design):
- Tick xong việc gốc thì sticky con còn nằm trên bảng tới 158. Bảng phình tạm thời, nên 158 làm ngay sau 157.
- Xoá việc gốc có cả nhánh thì không hỏi trước; khay ghi số việc và "Hoàn tác" trả lại hết. Tải lại trang thì mất nút lấy lại.

**Đã quyết** (orchestrator duyệt theo quyền uỷ, 2026-12-24):

| Quyết định | Hệ quả | Phương án loại |
|---|---|---|
| Việc gốc đã xong tự về chưa xong khi có việc chưa xong bên dưới, ngay từ 157 | Tầng trên bỏ tick mà không hỏi | Để tới 158: có lúc việc đã xong mà ghi "2/5", 158 phải sửa dữ liệu cũ |
| Tiến độ chỉ đếm việc con trực tiếp | "1/2" có thể còn nhiều việc ở tầng dưới | Đếm cả nhánh: số không khớp số dòng trong sticky con |
| Sticky con không có trần số lượng | Bảng có thể dài | Trần 50 |
| Sticky con đứng sau các sticky của cùng chủ đề | Các chủ đề sau bị đẩy xuống | Cuối bảng: xa việc gốc |
| Xoá sticky con rồi mở lại thì được sticky trống | Việc cũ chỉ lấy lại bằng "Hoàn tác" | Mở lại là lấy lại sticky cũ: thứ đã xoá tự trở lại |

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Luật chưa tick được và mở lại lan lên ở dòng 158 của lộ trình, nhưng 157 đứng riêng thì thiếu chúng sẽ ghi dữ liệu trái luật | Đưa vào 157; 158 nhỏ đi. Lộ trình đã sửa theo |
| R2 | Bảng nhiều sticky hơn, trái ý "không chen chúc" | Chấp nhận ở 157; 158 ẩn sticky con đã xong. Theo dõi khi dùng thật |
| R3 | Sót một chỗ còn xét một tầng thì việc trong nhánh đã xoá vẫn hiện hoặc vẫn tick được | Một hàm dựng cây dùng chung, một đường đi ngược dùng chung; test chuỗi thao tác ngẫu nhiên (AC-17) |
| R4 | Dữ liệu hỏng có vòng thì cả nhánh không hiện, và đi ngược có thể chạy mãi | Đi ngược nhớ chỗ đã qua, gặp lại thì báo lỗi |
| R6 | Lệnh mở quá 15 giây tới server sau khi người dùng đã xoá sticky con thì tạo một sticky con trống | Chấp nhận: hiếm, không mất gì, xoá được. Đổi lại không cần khoá phía client |
| R7 | Server chậm thì vừa tick việc con cuối vẫn chưa tick được việc gốc | Khay nói rõ còn mấy việc; bấm lại sau khi lưu xong |
| R5 | PR khác chiếm số 0046 thì migration bị bỏ qua âm thầm | Kiểm lại ngay trước merge |

## Cỡ và cách cắt
Một route, một migration nhỏ, sửa sáu use case và phần đọc của repository; ở web là cây, tiến độ, khoá tick, đi lại, xoá nhánh. Khoảng một M, còn chút dư sau khi bỏ hàng đợi tick, khoá phía client và phần chặn xoá theo nhánh.

Vượt thì cắt theo thứ tự này và báo user trước:
1. AC-14, phần đặt chỗ sau cùng chủ đề: sticky con đứng cuối bảng.
2. AC-3, chiều từ việc gốc xuống sticky con: tiến độ chỉ là chữ.

Không cắt: chống vòng, "còn trên bảng" theo cây, hoàn tác cả nhánh, AC-5, AC-6. Thiếu chúng thì mất việc hoặc phải sửa dữ liệu ở 158.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Domain:** hai loại sticky, hàm dựng cây, trần và trùng tên chỉ xét chủ đề, luật tick (AC-5, 14).
2. **Infrastructure:** migration 0046; đọc phẳng rồi dùng hàm dựng cây, đi ngược theo khoá chính; tạo, tìm sticky con; bản trong bộ nhớ dùng cùng hàm; `run-user.test.ts` (AC-17). Kiểm: unit cũ còn xanh.
3. **Application, mở và đọc:** `OpenChildSticky`, `GetBoard` trả `parent` và việc gốc đã xong (AC-1, 2, 7, 13, 14).
4. **Application, giữ luật:** mở lại lan lên, khoá tick, chống vòng, hoàn tác sticky con; test chuỗi thao tác ngẫu nhiên (AC-5, 6, 9, 10, 11, 17).
5. **HTTP:** route mới, mã lỗi, DTO (AC-16).
6. **Web, nền:** DTO, hàm dựng cây, vá cache theo nhánh, trần 20 (AC-4, 8, 14). Kiểm: e2e đã khoá còn xanh.
7. **Web, mở và đi lại** (AC-1, 2, 3, 7, 15).
8. **Web, tiến độ và khoá tick**, cả ở dải (AC-4, 5, 6, 12, 13).
9. **Web, xoá, hoàn tác, chuyển** (AC-9, 10, 11).
10. **Docs:** hướng dẫn tool todo; gỡ chữ nháp ở `docs/domain/bounded-contexts/task-board.md` và `docs/domain/ubiquitous-language.md`; ADR-0063 sang Accepted.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 18 AC, cỡ M sát trần, 7 câu hỏi mở. ADR-0063 Proposed. Đã thử ngoài repo: lược đồ và luật cây bằng thao tác ngẫu nhiên; e2e đã khoá với nút giả 181/181 xanh |
| 1b Tư vấn | 2026-12-24 | advisor (solution): khuyên giữ khung, đổi 4, cắt 3; quyết theo hết |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ. 5 câu hỏi mở chốt theo đề xuất; 2 câu còn lại trình user ở bước duyệt design |
| 2 Design | 2026-12-24 | Canvas (riêng tư): https://claude.ai/artifact/5D9ndVACKzoCxFMPorgPak, 18 khung, không token mới. **Chờ user (GATE 2):** duyệt canvas; câu hỏi mở 1 và 2; 7 chỗ làm rõ, orchestrator khuyên nhận hết: (1) câu khoá tick là thông báo thường ở `todo-arrange-status`, `role="status"`; câu server từ chối ở `todo-board-error`. (2) Ô bị khoá có gạch ngang và `title`. (3) Nhãn chủ đề ở dải Hôm nay cắt sau 2 dòng, có `title`. (4) Tên trong "Chuyển sang…" cắt ở 40 ký tự. (5) ⋯ của sticky con: "Lên trước", "Xuống sau", rồi "Xoá sticky" ở mép phải. (6) "Chưa lưu" ở sticky con nằm ngang cạnh số việc. (7) Tiến độ trống đọc là "Tới sticky con {tên}, chưa có việc nào"; xoá việc gốc mà nhánh không còn việc chưa xong thì "Đã xoá “{tên}”." |
| GATE 2 | 2026-12-24 | User duyệt canvas, hai câu hỏi mở theo đề xuất và cả 7 chỗ làm rõ. AC-4, 5, 8, 10, 18 và mục UI đã cập nhật |
| 3 E2e | 2026-12-24 | `e2e/specs/157-todo-child-sticky.spec.ts`, 49 test, orchestrator tự chạy: 49 đỏ (32 vì `PUT …/child` trả 404, 17 vì chưa có nút "Mở sticky con"). **Chưa khoá, chờ user (GATE 3).** Phần lớn test đỏ ngay ở bước gieo dữ liệu nên các bước sau chưa chạy lần nào |
| GATE 3 | 2026-12-24 | User đồng ý khoá 49 test; được sửa **lỗi kỹ thuật** của riêng file e2e 157 rồi khoá lại (không đổi hành vi, câu chữ, điều kiện kiểm), báo user từng chỗ |
| 4 Implement | 2026-12-24 | Server (bước 1–5) và web (bước 6–9), docs (bước 10). ADR-0063 Accepted. Lượt cuối của implementer: unit 8224 xanh; e2e 145–147, 155, 157: 228 xanh, 2 đỏ (AC-3, AC-5 của 157) |
| E2e sửa 1 | 2026-12-24 | AC-3 thêm sticky đệm thứ tư: khoảng cách thật 546px, test đòi hơn 600px. Điều kiện kiểm giữ nguyên, khoá lại theo quyền ở GATE 3 |
| E2e sửa 2, **chờ user** | 2026-12-24 | AC-5: tick lần lượt việc 1, 2, 3 rồi đòi thứ tự 1, 2, 3; luật 145 đã khoá là việc xong gần nhất đứng đầu, nên đúng phải là 3, 2, 1. Sửa là đổi điều kiện kiểm nên ngoài quyền ở GATE 3 |
| 5 Verify | 2026-12-24 | e2e toàn repo 1010 xanh, 1 đỏ (AC-5, chờ user). Sau khi sửa theo review: unit 8227 xanh, e2e 145–147, 155, 157: 229 xanh, 1 đỏ (AC-5) |
| 5b Dùng thử | 2026-12-24 | Vai member "Linh", 6/6 việc xong. Đã xác minh: bấm "Từ: …" bằng chuột khi việc gốc đang trên màn thì không thấy gì đổi (focus không hiện viền). Khác: các tầng trên tự mở lại không có lời báo; "2/2" không nhắc tick nốt; gạch ngang và chữ "Mở sticky con" phải đoán. **Chờ user chọn** |
| 6 Review | 2026-12-24 | reviewer: 1 must-fix (mở sticky con ghi đè cache bằng bản đọc cũ), 2 should-fix, 4 nit, đã sửa hết; 5 ca focus thử tay trên trình duyệt đều đúng. advisor (review): không chặn; để lại cho 158: chỉ miễn gập việc gốc có sticky con **đang hiện**, quyết GET có trả sticky đã đóng không, dòng "Chưa lưu" trong sticky sắp ẩn hiện ở đâu; cho 159: sticky con mới đứng đâu khi bảng đã kéo tự do |
| 6b Có gì mới | 2026-12-24 | Có note, 2 câu, agent `whats-new-writer` |
| E2e sửa 2 | 2026-12-24 | User đồng ý: AC-5 đổi thứ tự mong đợi thành 3, 2, 1, khoá lại riêng file 157 |
| 7 Đóng | 2026-12-24 | User chọn thêm viền nút tiến độ khi bấm "Từ: …" (làm ở 157), hai mục "tự mở lại không báo" và "2/2 không nhắc" để 158. Typecheck, unit 8227 xanh; e2e 145–147, 155, 157: 230/230 xanh; lock OK. E2e còn lại của repo xanh ở `f44f07c`, sau đó chỉ sửa trong Todo nên không chạy lại. Chưa tạo PR |
