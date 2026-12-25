# 151a — Gợi ý cho hôm nay (việc gõ tay)

- Trạng thái: done
- Tool: todo
- Context: Task Board (`tools/todo/contexts/task-board` dưới `apps/app/src`); phần lớn ở web
- Cần UI: **có**
- Cỡ: **S, sát trần**. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (dòng 151a, 151b), `docs/product/tools/todo/vision.md` (mục 5.4), `docs/features/147-todo-today-strip/spec.md`, `docs/features/150a-todo-important-due/spec.md` ("Để dành cho story sau").

## User story
Là người có việc rải ở nhiều sticky, tôi muốn nhìn dải Hôm nay là biết việc nào đáng chọn, để không phải quét mắt mọi sticky mỗi sáng.

**Từ dùng trong spec.** *Gợi ý*: việc chưa xong mà app đề nghị đưa vào Hôm nay, kèm lý do. *Khu gợi ý*: phần chứa hai nhóm, nằm giữa dải và bảng sticky. *Việc hôm trước*: danh sách "Hôm qua còn…" của 147. "Ngày" luôn là ngày VN theo đồng hồ của server.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** sáng mở `/todo`, dải đang trống. Việc hôm trước chưa xong đứng trước như cũ.
2. **Nhìn:** ngay dưới dải có "Sắp tới hạn" và "Quan trọng, chưa có hạn", mỗi việc có lý do (AC-1, AC-2, AC-3).
3. **Chọn:** bấm "Chọn" một lần. Biết đã xong: việc vào dải kèm số thứ tự và rời khu gợi ý (AC-5).
4. **Đủ việc:** dải có 3 mục thì khu gợi ý tự gập, còn nút "Gợi ý (n)" cạnh ngày (AC-6).
5. **Trong ngày:** đánh dấu, đặt hạn, tick ở sticky thì bảng không nhảy (AC-7).
6. **Lần đầu, hoặc chưa đặt cờ hay hạn nào:** không có gì thêm, trang y như trước (AC-1). Không thêm lời dẫn.
7. **Khi lỗi:** việc trở lại khu gợi ý, khay báo như lệnh Hôm nay sẵn có (AC-8).

## Hiện trạng (đọc code và thử, 2026-12-25)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| GET bảng trả đủ việc chưa xong, hạn, cờ, mục Hôm nay, việc hôm trước và quan hệ gốc, con | `get-board.ts`, `board-tree.ts` | Web đủ dữ liệu để tính; không thêm lượt đọc |
| `signals` chưa có mốc đánh dấu | `signalDtoOf` ở `todo-api.ts` | Thêm `importantAt`, giữ `important` |
| "Đưa vào Hôm nay" đã có đủ nhánh lỗi, chậm, sang ngày | `chooseForToday` ở `board-writes.ts` | Dùng nguyên lệnh đó |
| Sticky con đang ẩn không còn việc chưa xong | `closedStickies` ở `board-tree.ts` | Không việc nào trong sticky ẩn lọt vào gợi ý, không cần luật riêng |
| Khu gợi ý đủ hai nhóm ba dòng cao 144px ở 1280, 276px ở 720 và 375 (kể cả khoảng cách dưới) | bản thử, mục "E2e đã khoá" | Dưới 900px mặc định gập |

## Quy tắc
Một hàm thuần ở web, không đọc đồng hồ, không biết "việc gõ tay" hay "issue". Đầu vào: ngày của server, các ứng viên, các tham chiếu đã ở Hôm nay hoặc việc hôm trước.

Ứng viên: `{ ref: { kind, id }, title, topic: { name, color }, done, due, important, importantAt, parent: ref | null }`.

1. **Loại:** việc đã xong (kể cả lần tick đang gửi), đã ở Hôm nay, đang trong danh sách việc hôm trước (kể cả khi danh sách đó đang gập).
2. **"Sắp tới hạn":** hạn không muộn hơn hôm nay cộng 3 ngày; gồm quá hạn và hôm nay. Xếp theo hạn tăng dần; cùng hạn thì việc Quan trọng trước, rồi theo thứ tự bảng.
3. **"Quan trọng, chưa có hạn":** có cờ, không có hạn. Xếp theo mốc đánh dấu, lâu nhất trước; chưa biết mốc thì cuối.
4. **Quan trọng mà hạn xa hơn 3 ngày:** không gợi ý; tự vào nhóm 2 khi tới gần.
5. **Việc gốc nhường việc con:** bỏ một việc nếu bất kỳ việc chưa xong nào trong nhánh dưới nó cũng đủ điều kiện, đang ở Hôm nay, hoặc là việc hôm trước. Việc gốc ở Hôm nay thì việc con vẫn được gợi ý.
6. Mỗi nhóm hiện tối đa 3 việc; nhiều hơn thì có nút "Xem cả n" để hiện hết nhóm đó, để việc quá hạn lâu không che mất việc hạn hôm nay.
   - Thêm sau dùng thử: nhóm "Sắp tới hạn" đang thu gọn mà ba việc đầu không có việc hạn hôm nay (trong nhóm thì có) thì chỗ thứ ba dành cho việc hạn hôm nay đầu tiên; thứ tự không đổi.
   - Thêm sau dùng thử: số đang hiện nhỏ hơn tổng của nhóm (kể cả khi tổng không quá ba) thì ghi "a trên b" và nút là "Xem cả b"; bấm thì sắp lại nhóm đó và hiện đủ. "Thu gọn" chỉ có khi đang hiện đủ và tổng trên ba.

## Acceptance criteria

Chữ trong ngoặc kép là đề xuất, designer chốt rồi AC cập nhật theo. Dữ liệu gieo qua API thật của app fake; giờ bằng `harness.setClock`. Hôm nay là Thứ Ba 01/12/2026, khung nhìn 1280×800, trừ khi nói khác. E2e tìm dòng theo `{ kind, id }` hoặc tên việc nó tự gieo, không khẳng định "mọi gợi ý đều là việc gõ tay" (151b thêm issue).

```gherkin
Scenario: AC-1 Hai nhóm gợi ý
  Given các việc chưa xong: A quá hạn 2 ngày, B hạn hôm nay, C có cờ và hạn 04/12, D có cờ không hạn, E hạn 05/12, F có cờ và hạn 20/12, G không cờ không hạn; dải trống
  When mở "/todo"
  Then dưới dải, trên bảng sticky, có nhóm "Sắp tới hạn" với A, B, C theo thứ tự đó và nhóm "Quan trọng, chưa có hạn" với D
  And E, F, G không có trong gợi ý; ở tiêu đề dải có nút "Gợi ý (4)" với aria-expanded là true
  And câu trống, ngày và việc hôm trước của dải giữ nguyên
  Given không việc nào đủ điều kiện
  Then không có nút, không có khu gợi ý, không chừa chỗ: bảng sticky ở đúng độ cao như trước story này
  And chỉ một nhóm có việc thì không hiện tiêu đề của nhóm kia

Scenario: AC-2 Mỗi gợi ý có lý do và chỗ của nó
  Given như AC-1, D đánh dấu từ 19/11
  Then A ghi "Quá hạn 2 ngày", B "Hạn hôm nay", C "Hạn Thứ Sáu 04/12" và "Quan trọng", D "Đánh dấu 12 ngày trước"
  And việc đánh dấu trong ngày ghi "Đánh dấu hôm nay", tính theo ngày VN: mốc 17:30Z ngày 30/11 là hôm nay
  And mỗi dòng có tên việc và tên chủ đề (việc con: tên việc gốc) bằng chữ
  And hai việc trùng tên ở hai sticky phân biệt được bằng tên chủ đề

Scenario: AC-3 Thứ tự và mức tối đa
  Given năm việc quá hạn 5, 4, 3, 2, 1 ngày và bốn việc có cờ không hạn, đánh dấu ở bốn ngày khác nhau
  Then "Sắp tới hạn" hiện ba việc quá hạn lâu nhất, tiêu đề ghi thêm "3 trên 5"
  And "Quan trọng, chưa có hạn" hiện ba việc đánh dấu lâu nhất, tiêu đề ghi thêm "3 trên 4"; nút ghi "Gợi ý (9)"
  When chọn việc đầu của "Sắp tới hạn"
  Then việc thứ tư vào nhóm, tiêu đề ghi "3 trên 4"
  And nhóm có không quá ba việc thì không ghi "… trên …" và không có nút "Xem cả"
  Given "Sắp tới hạn" đang ghi "3 trên 5"
  When bấm "Xem cả 5" ở nhóm đó
  Then nhóm hiện đủ năm việc đúng thứ tự, nút thành "Thu gọn" với aria-expanded là true và giữ focus, nhóm kia không đổi
  And chọn một việc thì nhóm vẫn hiện đủ; bấm "Thu gọn" thì về ba việc; tải lại trang thì về ba việc
  And hai việc cùng hạn thì việc có cờ đứng trước
  And quá hạn 5, 3, 1 ngày, hạn hôm nay, hạn 04/12 thì nhóm thu gọn hiện quá hạn 5, quá hạn 3, hạn hôm nay, ghi "3 trên 5"
  And nhóm đang "Xem cả" mà có việc mới đủ điều kiện thì ghi "a trên b" và nút thành "Xem cả b", không phải "Thu gọn"
  And lần bấm thứ hai của bấm đúp vào "Chọn" không chọn việc nào

Scenario: AC-4 Việc không gợi ý
  Given việc quá hạn đã xong; việc quá hạn đang ở Hôm nay; việc quá hạn trong danh sách hôm trước
  Then không việc nào trong đó có ở khu gợi ý, kể cả khi danh sách hôm trước đang gập
  Given việc gốc P quá hạn, việc con K hạn hôm nay
  Then chỉ gợi ý K; K ghi tên việc gốc P làm chủ đề
  And K không cờ không hạn thì gợi ý P
  And K đang ở Hôm nay và chưa xong thì không gợi ý P; K đã xong thì gợi ý P
  And ba tầng P, K, M với P và M đủ điều kiện, K không: chỉ gợi ý M

Scenario: AC-5 Chọn bằng một lần bấm
  Given gợi ý có A, B ở "Sắp tới hạn", D ở "Quan trọng, chưa có hạn"; dải trống
  When bấm "Chọn" ở A (chuột, hoặc chỉ bằng bàn phím)
  Then A vào cuối dải với số 1 kèm cờ, hạn như 150a, rời khu gợi ý, dòng của A trong sticky có dấu "1"
  And vùng aria-live ghi "Đã đưa “A” vào Hôm nay, vị trí 1 trên 1"; tải lại trang vẫn đúng
  And focus ở "Chọn" của việc kế trong nhóm (B); hết nhóm thì việc của nhóm kia; hết gợi ý hoặc khu gập lại thì ⋯ của A trong dải
  When bỏ A khỏi Hôm nay
  Then A trở lại gợi ý ở đúng thứ tự

Scenario: AC-6 Gập và mở
  Given dải có 2 mục, khu gợi ý đang mở
  When chọn thêm một gợi ý, dải thành 3 mục (kể cả mục đã xong)
  Then khu gợi ý gập, nút "Gợi ý (n)" ở tiêu đề dải còn, aria-expanded là false
  When bấm nút
  Then khu mở lại, focus ở lại nút; chọn tiếp thì khu không tự gập
  When bấm nút lần nữa, rồi bỏ bớt còn 2 mục
  Then khu vẫn gập, vì người dùng đã tự gập
  When tải lại trang, hoặc sang ngày mới
  Then lựa chọn mở, gập mất, về mặc định: mở khi dải dưới 3 mục
  And khung nhìn dưới 900px thì mặc định luôn gập

Scenario: AC-7 Bảng không nhảy khi thao tác ở bảng
  Given trang mở lúc chưa có gợi ý nào
  When đánh dấu Quan trọng hoặc đặt hạn hôm nay cho một việc trong sticky
  Then nút "Gợi ý (1)" hiện ở tiêu đề dải, khu gợi ý không tự mở; dải và mọi sticky đứng yên (không quá 1px)
  Given khu gợi ý đang mở có A, B
  When tick A, xoá A, bỏ hạn của A hoặc đặt cờ cho việc khác ở sticky (hay ở tab khác)
  Then bảng sticky đứng yên
  And A không còn tên hay nút ở khu gợi ý, chỗ của nó giữ nguyên chiều cao với chữ "Không còn cần gợi ý"
  And số trong nút đổi ngay; việc mới đủ điều kiện vào danh sách ở lần sắp lại kế tiếp
  And nhóm đang có trên màn mà thiếu việc mới thì hiện "a trên b" và "Xem cả b" ở tiêu đề nhóm (tiêu đề không cao thêm, bảng đứng yên)
  When dải Hôm nay đổi mục, khu được mở lại, trang được tải lại hoặc sang ngày mới
  Then khu gợi ý sắp lại đủ, không còn dòng giữ chỗ
  And hoàn tác hoặc bỏ tick A trước lúc đó thì A hiện lại đúng chỗ cũ

Scenario: AC-8 Server chậm, lỗi
  Given server trả lời chậm
  When bấm "Chọn" ở A
  Then A vào dải ngay; mọi "Chọn", "Chọn lại" và nút Hôm nay, sắp xếp báo bận (aria-disabled, giữ focus), bấm thêm bị bỏ qua
  When lệnh lỗi (500, mất mạng, quá 15 giây)
  Then A rời dải và trở lại chỗ cũ trong gợi ý, focus về "Chọn" của A nếu người dùng chưa sang chỗ khác, khay ghi "Chưa cập nhật được Hôm nay. Hãy thử lại."
  And dải đã có 20 mục thì khay ghi "Hôm nay đã có 20 việc. Bỏ bớt rồi thêm.", dải và số trong nút về đúng như trước
  And A vừa bị xoá ở tab khác thì khay ghi "Việc này không còn trên bảng.", A không còn trong gợi ý

Scenario: AC-9 Hai tab và nửa đêm
  Given hai tab cùng hiện A trong gợi ý
  When tab 1 chọn A
  Then A rời gợi ý ở tab 2 mà không tải lại trang
  Given trang mở lúc 23:50 ngày 01/12, B hạn 05/12, A đang ở Hôm nay chưa xong và quá hạn
  When đồng hồ sang 00:01 ngày 02/12 và trang đọc lại bảng
  Then B vào "Sắp tới hạn"; A ở danh sách việc hôm trước, không ở gợi ý
  And bấm "Chọn" trước lần đọc lại đó thì không ghi gì, khay ghi "Đã sang ngày mới. Hãy chọn lại."
  And đúng theo ngày của server dù trình duyệt đặt múi giờ khác

Scenario: AC-10 Màn hẹp, tên dài
  Given gợi ý có việc tên 200 ký tự liền, việc tên tiếng Nhật, việc có URL; chủ đề tên 40 ký tự; khu đang mở
  When khung nhìn rộng 1280, 720 và 375
  Then trang và khu gợi ý không cuộn ngang; lý do và nút "Chọn" luôn thấy đủ; tên cắt bằng "…" và đọc được tên đủ
  And từ 900px hai nhóm đứng cạnh nhau, dưới 900px thì "Sắp tới hạn" ở trên
  And nút "Gợi ý (n)" hiện ra không làm tiêu đề dải cao thêm ở cả ba bề rộng, khi chưa có câu nhắc quá ba việc

Scenario: AC-11 API
  Then GET bảng trả mỗi tín hiệu là { item, important, importantAt, due }; importantAt là mốc ISO UTC, null khi không quan trọng
  And important luôn bằng "importantAt khác null"; đánh dấu lại không đổi mốc, bỏ rồi đánh dấu lại thì mốc mới
  And không route mới, không migration mới, không lượt đọc nào thêm khi mở trang
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-10 | e2e | `151a-todo-today-suggestions.spec.ts` trong `e2e/specs/` |
| Mục "Quy tắc", AC-1 … AC-4 (ranh giới 3 ngày, thứ tự, nhánh gốc và con, qua tháng và năm; một ca có `kind` khác `task`, một ca hai `kind` trùng `id`) | thêm unit web | test hàm thuần mới của feature `board` |
| AC-6, AC-7 (khi nào sắp lại, khi nào giữ chỗ) | thêm unit web | như trên |
| AC-11 (vá cache giữ `importantAt`) | unit | `signal-logic.test.ts`, `board-writes.test.ts`; `apps/app/src/tools/todo/http/todo-api.test.ts` |

## E2e đã khoá: rà và thử
**Kết luận: không phải re-lock dòng nào**, nếu giữ các ràng buộc dưới.

- **Rà bằng `grep`:** chỉ `e2e/specs/150a-todo-important-due.spec.ts` đặt cờ hoặc hạn. 162 chỉ nêu thứ tự mục menu (dòng 836). Các file 145, 146a, 146b, 147, 155, 157, 158, 159 không có tín hiệu nào nên không bao giờ có gợi ý.
- **Thử thật** trên bản sao của repo (giao diện tạm, đúng cách đặt và quy tắc ở spec này, trừ mặc định gập dưới 900px): 443 test của mười file Todo xanh cả. Đo thêm: đánh dấu việc đầu tiên thì bảng và dải không nhích ở 1280, 720, 375; tick một việc đang được gợi ý thì bảng không nhích ở 1280.
- `pnpm verify` cuối story mới là bằng chứng.

| Test (dòng) | Ràng buộc |
|---|---|
| 150a AC-6 "Ghi nhanh và dòng thường không đổi" (đoạn cuối: dải trống hết ngay dưới câu của nó, lúc bảng có một việc đủ điều kiện) | Khu gợi ý là phần tử **riêng, nằm ngoài** `todo-today`; không nằm trong dải hay cột phải của dải |
| 150a AC-1 (24 việc ở 1280×800, chữ "Quan trọng" còn trong tầm nhìn sau khi đánh dấu; menu đứng yên) | Đặt cờ không được làm khu gợi ý tự mở hay dải cao thêm (AC-7) |
| 150a AC-10 (danh sách hôm trước không có chữ cờ, hạn) | Khu gợi ý không nằm trong `todo-today-previous` |
| 147 AC-2 (dải trống không đổi chiều cao), AC-7 (danh sách hôm trước cạnh hoặc dưới dải) | Nút ở tiêu đề dải cao tối đa bằng chỗ sẵn có của tiêu đề (24px). `Button` kiểu `ghost` cao 28px, cần chỉnh |
| 147 AC-14 (trần 20) | Bẫy `setState` lúc vẽ, xem "Thiết kế kỹ thuật" |
| 147, 150a (`announced`, `live`: đếm đúng 1) | Dùng vùng `aria-live` đang có, không thêm vùng mới |
| 145–162: `todo-task*`, `todo-today-item`, `todo-today-previous-item` được đếm trên cả trang | Testid mới bắt đầu bằng `todo-suggestion` |

**Unit (không khoá) phải sửa kỳ vọng:** `apps/app/src/tools/todo/http/todo-api.test.ts` (611, 614), `board-writes.test.ts` (nhóm "cờ Quan trọng và hạn"), `signal-logic.test.ts`.

## Thiết kế kỹ thuật (đề xuất)

**Server:** chỉ thêm `importantAt` vào `signalDtoOf`. Không đổi use case, port, DB.

**Web**
- File mới `suggestions.ts`: khoá `{ kind, id }`, dựng ứng viên từ `boardTree` và `signals`, hàm quy tắc. Bước dựng ứng viên là chỗ duy nhất biết `task`; 151b thêm nguồn issue ở đó. `id` là số hoặc chuỗi, không ép kiểu.
- Tính trên bảng **đã áp lệnh đang gửi** (`shownBoard`) và lần tick đang gửi, như dải.
- Đổi mốc đánh dấu sang ngày VN bằng cộng 7 giờ (múi giờ VN không đổi giờ mùa hè), không dùng múi giờ trình duyệt.
- `withImportant`: đang có cờ thì giữ mốc; vừa đặt thì `importantAt: null` tới lượt đọc sau, coi là "hôm nay", đứng cuối nhóm.
- Chọn: `chooseForToday` sẵn có, không thêm lệnh.

**Giữ bảng đứng yên.** Khu gợi ý nhớ danh sách tham chiếu của lần sắp gần nhất. Chỉ sắp lại khi khoá đổi: ngày, các mục Hôm nay, hoặc lựa chọn mở/gập. Giữa hai lần sắp, tên và lý do vẫn theo bảng mới nhất; việc không còn đủ điều kiện thành dòng giữ chỗ. Lúc dải đổi mục thì chiều cao vốn đã đổi (147), nên sắp lại lúc đó không thêm cú nhảy nào khác loại.

| Phương án khác | Được | Mất |
|---|---|---|
| Luôn vẽ theo bảng mới nhất | Không cần nhớ gì | Mỗi lần đánh dấu, tick hay tab khác đổi là cả bảng nhích 32px trở lên dưới con trỏ |
| Danh sách nổi mở từ nút | Không bao giờ đẩy bảng | Phải bấm mới thấy, trái mục tiêu "nhìn là biết" |
| Luôn chừa đủ ba dòng | Không nhảy, không nhớ gì | Một gợi ý cũng chiếm 120px |

**Bẫy đã gặp khi thử:** gọi `setState` trong lúc vẽ ở chính `TodoBoardPage` làm nó không vẽ lại khi một lệnh Hôm nay bị từ chối, dải kẹt ở 21 mục (147 AC-14 đỏ 8/8 lần). Đưa trạng thái nhớ sang một component bọc dải và khu gợi ý, không dùng `useSyncExternalStore`, thì xanh 4/4 và cả bộ xanh. Nguyên nhân bên trong React là suy đoán, chưa truy; ràng buộc là đặt trạng thái ở component riêng.

## Tác động domain
- **Thuật ngữ mới** (đã thêm nháp vào `docs/domain/ubiquitous-language.md`): Gợi ý cho hôm nay, Ứng viên gợi ý, Sắp tới hạn.
- **Aggregate, invariant, event, port:** không đổi. `docs/domain/bounded-contexts/task-board.md` thêm mục nháp về quy tắc và `importantAt` trong GET.
- **ADR:** không cần. Quy tắc nằm ở web, không lưu gì, đổi lại dễ.

## Tương thích 151b
- Thêm issue là thêm nguồn ứng viên; quy tắc, dòng, nhóm không đổi. `chooseForToday` nhận tham chiếu chung là việc của 149.
- Issue tới từ endpoint riêng, chậm hơn bảng: theo AC-7 nó chỉ vào danh sách ở lần sắp lại. 151b cần thêm "nguồn issue đã tới lần đầu" vào khoá sắp lại, và chấp nhận một lần đổi chiều cao lúc mở trang.
- Câu nhắc quá nhiều cờ: đếm từ cùng tập ứng viên.
- Khoá sắp lại cần thêm "bảng đã đọc lại từ khi vào trang" (`isFetchedAfterMount`; `setQueryData` cũng bật cờ này): rời `/todo` rồi quay lại thì khu đang sắp theo bảng trong cache.

## UI (nếu có)
**Canvas:** https://claude.ai/artifact/PhEmvd3Ao9Hah8o9U5LTbB, 20 khung; CSS mới ở `project/todo-151a.css` của canvas, ghi file CSS Module nào nhận khối nào. Không token mới, không biểu tượng mới.

**Bố cục**
- **Nút ở tiêu đề dải:** sau ngày, trước câu nhắc. "Gợi ý (n)" kèm `IconChevron` (mở thì quay lên). `Button` `ghost` thêm biến thể `size="compact"`: cao 24px, vùng bấm 32px bằng `::before`; "Xem cả n" và "Thu gọn" dùng chung.
- **Khu gợi ý:** phần tử riêng, ngay sau `todo-today`, trước bảng (cả bảng tự do). Không nền, không khung. Lề trên -12px, dưới 24px. Đủ ba dòng thì cao 138px, bảng xuống 150px.
- **Nhóm:** hai cột bằng nhau, tối đa 480px, cách 32px; một nhóm thì vẫn rộng một cột. Tiêu đề `.t-label` cao 24px, "3 trên 5" cạnh tên nhóm, "Xem cả 5" ở mép phải.
- **Mỗi gợi ý cao 38px, hai dòng chữ:** tên trên (`.t-meta`, `--ink`, cắt "…", `title` là tên đủ); dưới là lý do rồi tên chủ đề (`--ink-muted`), sau ô vuông 8px màu sticky. "Chọn" ở bên phải, vùng bấm cao cả dòng. Vạch `--border-subtle` giữa các dòng. Lý do không bao giờ bị cắt, tên chủ đề co lại.
- **Lý do:** hạn trước, "Quan trọng" sau. Quá hạn (`IconClock`), hôm nay, Quan trọng (`IconFlag`) màu `--ink`, không đậm, để tên việc và dải nổi hơn.
- **Dòng giữ chỗ:** cao 38px, chữ `--ink-muted`, không nút.
- **900–1099px:** dòng lý do chạy cả bề ngang dưới nút (mỗi nhóm chỉ rộng khoảng 280px). **Dưới 900px:** một cột, nhóm cách nhau 12px, đủ ba dòng hai nhóm cao 288px.
- **Đang gửi:** "Chọn" mờ sang `--ink-muted` sau 0,4 giây, như "Chọn lại".

**Copy:** "Gợi ý (n)", "Sắp tới hạn", "Quan trọng, chưa có hạn", "3 trên 5", "Xem cả 5", "Thu gọn", "Chọn" (`aria-label` "Chọn “A” cho hôm nay"), "Đánh dấu hôm nay", "Đánh dấu 12 ngày trước", "Không còn cần gợi ý". Chữ của hạn dùng `dueView`. `aria-label` của khu: "Gợi ý cho hôm nay".

**Làm rõ thêm (orchestrator duyệt cùng bản vẽ)**
- Khu đang mở mà mọi gợi ý vừa thành dòng giữ chỗ: nút còn, ghi "Gợi ý (0)", tới lần sắp lại. Khu đang gập thì nút mất ngay khi n về 0.
- "a trên b" khi có dòng giữ chỗ: a là số việc còn hiện, b là số việc còn đủ điều kiện, như số trong nút.
- Bấm "Xem cả n" hoặc "Thu gọn" là một lần sắp lại của nhóm đó.
- "Chọn" đang giữ focus mà dòng của nó thành dòng giữ chỗ: focus sang "Chọn" kế, hết thì nút "Gợi ý (n)".

**Ràng buộc ngoài bảng "E2e đã khoá"**
- `data-testid`: `todo-suggestions` (khu), `todo-suggestions-toggle`, `todo-suggestion-group` (`data-group="soon|important"`), `todo-suggestion-count` ("3 trên 5"), `todo-suggestion-expand` ("Xem cả 5" / "Thu gọn"), `todo-suggestion` (`data-kind`, `data-id`), `todo-suggestion-reason`, `todo-suggestion-topic` (`data-color`), `todo-suggestion-add`, `todo-suggestion-gone` (dòng giữ chỗ).

## Ngoài phạm vi
- Issue trong gợi ý và câu nhắc quá nhiều cờ (151b); số đo (152).
- Sửa cờ, hạn, tick, mở menu ⋯ ngay ở khu gợi ý; bấm tên để nhảy tới sticky.
- "Bỏ qua gợi ý này", "Chọn tất cả", nhớ trạng thái gập qua lần tải trang, cài đặt số ngày.
- Gợi ý việc không cờ không hạn (để lâu, cũ nhất); AI.

## Câu hỏi mở
Orchestrator chốt cả mười câu theo đề xuất (quyền uỷ, 2026-12-25). Câu 3 thêm nút "Xem cả n" (AC-3).

- [x] **1. "Sắp tới" là mấy ngày?** Đề xuất: hôm nay cộng 3 ngày. *Lý do:* ví dụ ở vision 5.4 (Thứ Ba gợi ý việc hạn Thứ Sáu); Thứ Sáu thấy được hạn Thứ Hai. *Khác:* 7 ngày → thấy cả tuần, nhưng nhóm luôn đầy và ít nói lên điều gì.
- [x] **2. Quan trọng mà hạn còn xa thì hiện ở đâu?** Đề xuất: không gợi ý, chờ tới gần. *Lý do:* tên nhóm hai là "chưa có hạn"; người dùng đã tự nói khi nào cần. *Hệ quả:* việc lớn hạn sau 2 tuần chỉ được nhắc 3 ngày trước. *Khác:* cho vào nhóm hai với lý do là hạn → không sót, nhưng lấn việc chưa có hạn.
- [x] **3. Mỗi nhóm tối đa mấy việc?** Đề xuất: 3, kèm "3 trên 5". *Lý do:* khớp "khoảng 3 việc", khu cao không quá 150px. *Khác:* 5 → ít phải chờ lượt, thêm 64px.
- [x] **4. Khi nào tự gập?** Đề xuất: dải đủ 3 mục, cùng luật với việc hôm trước; bấm nút để mở. *Khác:* không tự gập → luôn đẩy bảng xuống sau khi đã chọn xong.
- [x] **5. Dưới 900px?** Đề xuất: mặc định gập, còn nút kèm số. *Lý do:* hai nhóm xếp dọc cao 276px, ở 375 đẩy gần hết bảng khỏi màn đầu. *Khác:* mở với 1 việc mỗi nhóm.
- [x] **6. Việc gốc và việc con cùng đủ điều kiện?** Đề xuất: giữ việc con. *Lý do:* việc gốc chưa tick được khi còn việc con. *Hệ quả:* việc gốc quá hạn mà việc con chỉ có cờ thì chữ "Quá hạn" không có ở gợi ý, chỉ còn ở sticky. *Khác:* giữ việc gấp hơn → không mất chữ đó, nhưng gợi ý việc chưa làm trực tiếp được.
- [x] **7. Việc trong sticky đang ẩn?** Không xảy ra: sticky con chỉ ẩn khi mọi việc bên trong đã xong. Không cần luật.
- [x] **8. Việc đang được gợi ý thôi đủ điều kiện (tick, xoá, bỏ hạn)?** Đề xuất: giữ chỗ bằng dòng "Không còn cần gợi ý" tới lần sắp lại. *Lý do:* bảng không nhảy dưới con trỏ. *Hệ quả:* có thể thấy vài dòng xám tới khi chọn việc kế. *Khác:* bỏ dòng ngay → gọn hơn, bảng nhích lên 32px.
- [x] **9. Qua nửa đêm?** Đề xuất: dùng lượt đọc lại sẵn có (60 giây, hoặc khi tab hiện lại), không hẹn giờ; lựa chọn mở, gập về mặc định.
- [x] **10. Chữ trên nút?** Đề xuất: "Chọn", cạnh "Chọn lại" của việc hôm trước. *Khác:* "Đưa vào Hôm nay" → rõ hơn, dài gần gấp đôi, tên việc còn ít chỗ.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Chưa đặt cờ hay hạn thì không có gợi ý nào; giá trị phụ thuộc thói quen đánh dấu | Đúng phạm vi user chốt. Theo dõi ở K2 (M3) |
| R2 | Khu gợi ý đẩy bảng xuống 144px mỗi sáng | Chỉ khi có gợi ý và dải dưới 3 mục; gập được |
| R3 | Danh sách "chụp lại" có thể chậm hơn bảng một nhịp, người dùng tưởng vừa đặt cờ mà app không thấy | Số trong nút đổi ngay (AC-7). `user-tester` thử riêng điểm này |
| R4 | Nhiều việc quá hạn lâu chiếm hết ba chỗ, việc hạn hôm nay không hiện | "3 trên 8" cho biết còn nữa, "Xem cả 8" hiện hết (AC-3). Theo dõi ở K2 |
| R5 | Người chỉ muốn chọn một việc thấy khu gợi ý cả ngày | Gập bằng nút; tải lại trang thì mở lại. Chưa nhớ lâu hơn để không thêm chỗ lưu |
| R6 | Tới gần 3 mục, sticky và dòng trong dải đều đổi chỗ khi chọn (dải cao thêm, khu gập) | Như 147; focus đi theo AC-5 |

## Cỡ và cách cắt
Một trường API, một hàm thuần, một khối giao diện, không DB. Phần tốn nhất là AC-7 và focus. Nếu vượt S, cắt theo thứ tự và báo orchestrator trước:
1. AC-7: bỏ chữ "Không còn cần gợi ý", chỗ giữ để trống.

Không cắt: khoá `{ kind, id }`, bảng đứng yên, việc gốc nhường việc con.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **HTTP:** `importantAt` trong `signals` (AC-11). Kiểm: unit của `todo-api`.
2. **Web, nền:** DTO, `withImportant` giữ mốc; `suggestions.ts` với quy tắc và bước dựng ứng viên (AC-1 … AC-4 bằng unit).
3. **Web, khi nào sắp lại:** hàm thuần cho khoá, dòng giữ chỗ, mặc định mở hay gập (AC-6, AC-7 bằng unit).
4. **Web, khu gợi ý:** component bọc dải và khu gợi ý, nút ở tiêu đề, hai nhóm, "Chọn" (AC-1, 2, 3, 5, 6, 10). Chạy lại e2e đã khoá, nhất là 147 và 150a.
5. **Web, còn lại:** focus, lỗi, giữ chỗ (AC-5, 7, 8, 9).
6. **Docs:** hướng dẫn tool todo (màn hình, e2e, bẫy `setState` lúc vẽ), gỡ chữ nháp ở `docs/domain/bounded-contexts/task-board.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-25 | Spec draft, 11 AC, cỡ S sát trần, 10 câu hỏi mở kèm đề xuất, không ADR. Đã thử trên bản sao: 443 e2e Todo đã khoá xanh; tìm ra bẫy `setState` lúc vẽ. Không re-lock e2e nào |
| GATE 1 | 2026-12-25 | Orchestrator duyệt theo quyền uỷ; thêm "Xem cả n" vì ba chỗ có thể bị việc quá hạn lâu chiếm hết, che việc hạn hôm nay |
| 2 Design | 2026-12-25 | Canvas 20 khung, mục UI; mỗi gợi ý hai dòng chữ (38px) thay vì một dòng. Chờ orchestrator duyệt |
| GATE 2 | 2026-12-25 | Orchestrator duyệt canvas theo quyền uỷ: mỗi gợi ý hai dòng chữ (38px); "Gợi ý (0)" khi khu đang mở chỉ còn dòng giữ chỗ; cách đếm "a trên b"; "Xem cả n", "Thu gọn" là một lần sắp lại của nhóm; focus rời dòng giữ chỗ |
| 3 E2e | 2026-12-25 | 40 test, AC-1 tới AC-10; đỏ 40/40 vì chưa có khu gợi ý (orchestrator tự chạy lại) |
| GATE 3 | 2026-12-25 | Orchestrator khoá theo quyền uỷ, nhận các chỗ tự hiểu: hôm qua ghi "Đánh dấu 1 ngày trước"; mở trang lúc chưa có gợi ý thì `aria-expanded` là false tới khi bấm nút hoặc sắp lại; tên đủ ở `title` |
| 4 Implement | 2026-12-25 | `13dfc6f9` tới `26e65d47`; sửa theo review `bee274bc`, theo dùng thử `4382866d` |
| 6 Review | 2026-12-25 | Không must-fix; should-fix (việc đổi nhóm bị ghi "Không còn cần gợi ý") và ba nit đã sửa. Để cho 151b: rời trang rồi quay lại thì khu sắp theo cache |
| 5b Dùng thử | 2026-12-25 | Xong 7/7 việc. Đã sửa: việc hạn hôm nay bị ba việc quá hạn che, "Thu gọn" khi còn thiếu việc, bấm đúp chọn nhầm. Chờ user chọn: đặt hạn "hôm nay" bằng một lần bấm; câu trống của dải chưa nhắc nút "Chọn" |
| 5 Verify | 2026-12-25 | Trên `4ef688b8` (đã gộp `main`): typecheck, 9176 unit xanh; e2e 1579 xanh, 2 đỏ không do story: 159 AC-9 (test đọc danh sách request quá sớm, app lưu đúng; sửa cách chờ ở 7 chỗ của 159, khoá lại, 53/53) và 092 AC-5 (Worklog, chưa rõ nguyên nhân) |
| 6b Có gì mới | 2026-12-25 | Có note, một mục |
| Đóng | 2026-12-25 | Story done theo quyền uỷ |
