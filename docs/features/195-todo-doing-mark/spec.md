# 195 — Đánh dấu "Đang làm"

- Trạng thái: done
- Tool: todo
- Context: Task Board
- Cần UI: có
- Cỡ: **S**, không tách (theo khuôn cờ Quan trọng của 150a)

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (mục M3b, dòng 195); `docs/features/150a-todo-important-due/spec.md`, `docs/features/194-todo-plan-tomorrow/spec.md`, `docs/features/197-todo-plan-from-today/spec.md` (coi như đã xong). Nguyên văn user (2026-12-26): "có thêm badge để đánh dấu việc nào đang làm". User đã chốt: **nhiều việc "Đang làm" cùng lúc**.

## User story
Là người làm xen kẽ vài việc trong ngày, tôi muốn đánh dấu việc nào đang làm, để nhìn bảng là biết mình đang dở việc gì khi quay lại sau cuộc họp hay sang ngày mới.

## Hành trình
**Vai:** người dùng `todo` (`docs/product/users.md` chưa có vai riêng; admin là người dùng chắc chắn duy nhất).

1. **Vào từ đâu:** đang ở `/todo`, sắp bắt tay vào một việc, nhìn dải Hôm nay trước, không có thì tìm ở sticky.
2. **Lần đầu:** chưa có nhãn nào. Mở ⋯ của việc, ở dải hay ở sticky, thấy "Đánh dấu Đang làm" (AC-1, AC-2).
3. **Bấm:** nhãn "Đang làm" hiện dưới tên ở cả hai nơi. Đó là cách biết đã xong (AC-1).
4. **Chuyển việc:** đánh dấu thêm việc khác; việc trước giữ nhãn (AC-3).
5. **Xong:** tick như thường, nhãn mất, không phải gỡ trước (AC-4). Dừng giữa chừng thì ⋯ → "Bỏ Đang làm" (AC-2).
6. **Hôm sau:** nhãn còn ở sticky; việc chưa xong chọn lại vào Hôm nay thì dải cũng có nhãn (AC-5).
7. **Khi lỗi:** nhãn về như trước, khay báo lý do (AC-7).

## Hiện trạng (đọc code 2026-12-26, chưa chạy thử)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| Tín hiệu lưu theo `(user_id, kind, ref_id)`, mỗi lệnh chỉ ghi một cột | `todo_signal`, `sqlite-signal-repository.ts` | Thêm một cột là đủ: độc lập với cờ và hạn, sẵn chỗ cho issue |
| Tick, xoá, chuyển, đổi tên không chạm bảng này | `set-task-done.ts`, `set-task-deleted.ts` | Hoàn tác và bỏ tick trả lại nhãn mà không cần code |
| Dòng chữ dưới tên tự xuống hàng | `TaskSignals.module.css` | Nhãn đứng đầu dòng này; cột phải của dòng việc đã hết chỗ (197) |
| `patched()` ở web gỡ tín hiệu khi không còn cờ và hạn; `list()` ở server lọc cũng vậy | `signal-logic.ts`, `sqlite-signal-repository.ts` | **Phải sửa cả hai**, nếu không bỏ cờ hay hạn làm mất nhãn, hoặc nhãn đứng một mình không hiện |
| Từ ⋯ của việc tới "Xoá" đúng 10 lần Tab | 146a dòng 169 (`i < 10`), 162 dòng 848 | Thêm mục là 11: buộc đổi hai con số |

## Acceptance criteria
Chữ trong ngoặc kép là chữ chốt. Dữ liệu gieo qua API thật của app fake, giờ bằng `harness.setClock`. Hôm nay là Thứ Ba 01/12/2026 trừ khi nói khác. "Dải" là dải Hôm nay, "khu" là khu Ngày mai, "nhãn" là nhãn "Đang làm".

```gherkin
Scenario: AC-1 Đánh dấu từ sticky
  Given sticky có A, B, C chưa xong; B đang ở Hôm nay
  When mở ⋯ của B trong sticky rồi bấm "Đánh dấu Đang làm" (chuột, hoặc chỉ bằng bàn phím)
  Then dưới tên B có nhãn "Đang làm", ở cả sticky và dải
  And menu đóng, focus ở ⋯ của B; vùng aria-live ghi "Đã đánh dấu “B” là Đang làm"
  And thứ tự A, B, C, dải và số thứ tự không đổi; A, C không có nhãn và không chừa chỗ
  And tải lại trang vẫn đúng
  And việc ở dòng cuối của sticky phải cuộn thì nhãn vừa hiện còn trong tầm nhìn

Scenario: AC-2 Đánh dấu và bỏ từ dải
  Given B chưa xong, ở Hôm nay, chưa có nhãn
  When mở ⋯ của B trong dải rồi bấm "Đánh dấu Đang làm"
  Then nhãn hiện ở cả hai nơi; menu đóng, focus ở ⋯ của B trong dải; vùng aria-live ghi như AC-1
  When mở lại ⋯ của B, ở dải hay ở sticky
  Then mục ghi "Bỏ Đang làm"
  When bấm mục đó
  Then nhãn mất ở cả hai nơi, hai dòng cao lại như trước khi đánh dấu; vùng aria-live ghi "Đã bỏ Đang làm của “B”"

Scenario: AC-3 Nhiều việc, việc ở đâu cũng được
  Given A ở Hôm nay; B không ở Hôm nay; P có sticky con chứa C
  When lần lượt đánh dấu A, B, C
  Then cả ba có nhãn, đánh dấu việc sau không gỡ nhãn việc trước
  And B không tự vào Hôm nay; P không có nhãn (việc gốc và việc con có nhãn riêng)
  And bỏ A khỏi Hôm nay thì A vẫn có nhãn ở sticky

Scenario: AC-4 Tick xong, bỏ tick
  Given B có nhãn, ở Hôm nay
  When tick B ở sticky hoặc ở dải
  Then nhãn mất ngay ở cả hai nơi; ⋯ của B không có mục Đang làm
  When bỏ tick B
  Then nhãn trở lại, như cờ và hạn
  And việc gốc có nhãn được tick rồi tự mở lại thì nhãn cũng trở lại

Scenario: AC-5 Nhãn đi theo việc
  Given B có nhãn
  When đổi tên B, chuyển B sang sticky khác, đổi chỗ
  Then B vẫn có nhãn
  When xoá B, hoặc xoá sticky của B, rồi "Hoàn tác"
  Then B trở lại kèm nhãn
  When sang Thứ Tư 02/12 mà B chưa xong
  Then B vẫn có nhãn ở sticky; "Chọn lại" B vào Hôm nay thì mục trong dải có nhãn

Scenario: AC-6 Nhãn cạnh cờ và hạn
  Given B có nhãn, có cờ Quan trọng và hạn
  Then dòng chữ dưới tên lần lượt là "Đang làm", "Quan trọng", chữ của hạn, ở cả sticky và dải
  And nhãn có chữ và biểu tượng, nhận ra được khi không phân biệt màu, đạt tương phản 4.5:1 trên cả sáu màu sticky và ở dải, cả hai theme
  And trình đọc màn hình đọc "Đang làm" trong dòng của B; nhãn không bấm được, không thêm lần Tab nào
  When đặt hay bỏ cờ, đặt, đổi hay bỏ hạn
  Then nhãn không đổi; bỏ nhãn thì cờ và hạn không đổi
  And lúc đang nhập hạn thì nhãn vẫn hiện
  And việc chỉ có nhãn thì không vì thế mà vào "Gợi ý cho hôm nay"
  And nhãn không hiện ở khu gợi ý, "việc hôm trước" và khu Ngày mai

Scenario: AC-7 Server chậm, lệnh lỗi
  When server trả lời chậm và đánh dấu B
  Then nhãn hiện ngay; các mục sắp xếp, Hôm nay, kế hoạch, cờ và Đang làm ở mọi menu báo bận (aria-disabled), bấm thêm bị bỏ qua; tick và ghi nhanh vẫn dùng được
  When lệnh lỗi (500, mất mạng, quá 15 giây)
  Then nhãn về như trước lần bấm, khay ghi "Chưa cập nhật được “B”. Hãy thử lại."
  And server đã ghi mà mất câu trả lời, đọc lại thấy đúng, thì không báo lỗi

Scenario: AC-8 Hai tab
  Given cùng người mở "/todo" ở hai tab
  When tab 1 đánh dấu rồi bỏ nhãn của B
  Then tab 2 hiện theo mà không tải lại trang
  And tab 1 đánh dấu B và tab 2 đặt cờ cho B thì B có cả hai
  When tab 2 vừa tick B mà tab 1 chưa biết, tab 1 bấm "Đánh dấu Đang làm"
  Then khay tab 1 ghi "Việc này đã xong. Bỏ tick rồi đánh dấu.", B vẫn xong, không có nhãn
  When tab 2 vừa xoá B thì khay tab 1 ghi "Việc này không còn trên bảng."

Scenario: AC-9 Mục trong menu
  When mở ⋯ của việc chưa xong trong sticky
  Then mục Đang làm đứng ngay sau mục kế hoạch ("Đưa vào Thứ Tư 02/12"); từ ⋯ tới "Xoá" không quá 11 lần Tab
  When mở ⋯ của việc chưa xong trong dải
  Then menu lần lượt có "Lên đầu", "Lên", "Xuống", "Đánh dấu Đang làm", "Bỏ khỏi Hôm nay", "Đưa vào Thứ Tư 02/12"
  And việc đã xong, dòng "Đang lưu" và "Chưa lưu" không có mục này; ⋯ của mục trong khu cũng không

Scenario: AC-10 Màn hẹp, tên dài
  Given việc tên 200 ký tự liền, việc tên tiếng Nhật, việc có URL; mỗi việc có nhãn, cờ và hạn đã quá, và ở Hôm nay
  When khung nhìn rộng 1280, 720 và 375
  Then nhãn, cờ, hạn không bị cắt, không tràn khỏi sticky hay dải; nhãn không ngắt giữa "Đang" và "làm"; trang không cuộn ngang
  And menu ⋯ đang mở nằm trọn trong cửa sổ, chữ các mục không bị cắt
  And ở sticky rộng 280px dòng chữ dưới tên cao nhiều nhất hai hàng khi hạn trong năm

Scenario: AC-11 Bảng không nhảy
  When đánh dấu một việc đã có cờ và còn chỗ trong hàng
  Then dòng việc không cao thêm
  When đánh dấu một việc chưa có cờ và hạn
  Then dòng cao thêm đúng bằng khi đánh dấu Quan trọng, không hơn
  And không việc, sticky hay mục nào đổi thứ tự; việc không có nhãn cao đúng như trước story này (trừ dải Hôm nay ở 900–1099px và dưới 600px: mục có cờ hoặc hạn cao thêm vì nhãn chủ đề xuống dưới và cách ra 4px)

Scenario: AC-12 Luật API, dữ liệu, riêng tư
  Then PUT "/api/todo/signals/doing" nhận { item: { kind: "task", id }, doing: boolean }, trả { ok: true }; gửi lại cùng giá trị vẫn thành công
  And thân sai → 400 "invalid_input"; việc không còn trên bảng hoặc của người khác → 404 "task_not_found"; đổi giá trị ở việc đã xong → 409 "task_done"
  And mỗi phần tử "signals" của GET bảng có thêm "doing": boolean; việc chỉ có nhãn cũng có phần tử
  And tín hiệu cũ sau migration có doing là false, cờ và hạn giữ nguyên
  And đánh dấu lặp lại giữ mốc cũ, bỏ rồi đánh dấu lại lấy mốc mới; không dòng log nào chứa tên việc
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-11 | e2e | `195-todo-doing-mark.spec.ts` trong `e2e/specs/` |
| AC-6 (tương phản) | unit nếu dùng cặp màu chưa có trong test token | test trong `scripts/tokens` |
| AC-4, AC-5 (việc xong thì từ chối; bỏ tick, mở lại lan lên, hoàn tác) | thêm unit server, SQLite `:memory:` | `apps/app/src/tools/todo/contexts/task-board/application/signals.test.ts` |
| AC-6, AC-7 (vá nhãn không mất khi bỏ cờ hay hạn và ngược lại; mất câu trả lời) | thêm unit web | `signal-logic.test.ts`, `board-writes.test.ts` của feature `board` |
| AC-12 | unit; riêng tư hai tài khoản thêm một e2e | `apps/app/src/tools/todo/http/todo-api.test.ts`, `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts`, test repository |

## E2e đã khoá: rà bằng đọc file, chưa chạy

**Buộc phải đổi 146a, 162 và file 197** (197 chưa viết lúc rà). Không test nào bị bỏ.

| File, dòng | Cũ | Mới |
|---|---|---|
| `e2e/specs/146a-todo-edit-delete.spec.ts` 169 (`tabTo`, dùng ở 303 và 511) | `i < 10` | `i < 11` |
| `e2e/specs/162-todo-menu-dropdown.spec.ts` khoảng 28 | — | thêm hằng `MARK_DOING = "Đánh dấu Đang làm"` |
| 162 dòng 45 (`TASK_MENU_ORDER`) | `"today", "plan", "open-child", …` | thêm `"set-doing"` ngay sau `"plan"`; hai chỗ dùng `tabsTo` tự đúng |
| 162 dòng 406 và 427 (AC-2, danh sách mục của việc) | `…, ADD_PLAN, OPEN_CHILD, …` | `…, ADD_PLAN, MARK_DOING, OPEN_CHILD, …` |
| 162 dòng 429 (AC-2, mục trong dải; sau khi 197 đã đổi) | `[TOP, UP, DOWN, REMOVE_TODAY, ADD_PLAN]` | `[TOP, UP, DOWN, MARK_DOING, REMOVE_TODAY, ADD_PLAN]` |
| 162 dòng 848 (AC-5) | `toBeLessThanOrEqual(10)` | `toBeLessThanOrEqual(11)` |
| 197 AC-4 (danh sách mục của dải, "đúng 5 lần Tab") | 5 mục | thêm mục như trên, 6 lần Tab |

Số dòng theo bản hiện tại; 197 không đổi số dòng của 162. **Nhắn người viết e2e của 197:** để danh sách mục của dải vào một hằng và suy số lần Tab từ nó, thì ở đây chỉ sửa một dòng.

| Ràng buộc để không đụng test khác | Test giữ nó |
|---|---|
| Mục mới **sau** mục kế hoạch, không chen giữa Hôm nay và kế hoạch | 162 (khoảng hở "thường" đo giữa hai mục đó), 162 dòng 833, 147 dòng 330 (Tab đầu tiên tới mục Hôm nay) |
| Chỉ thêm **một** điểm dừng Tab trong menu của việc | 146b dòng 402: "Xuống" từ lần Tab thứ 9 thành thứ 10, đúng trần của file đó |
| Mục trong dải không đứng đầu | 162 dòng 875 |
| Việc đã xong không có mục mới | 162 dòng 446, 459 |
| Testid riêng, không dùng lại `…-important`, `…-due`, `…-today-rank` | 150a, 147, 194 |
| `data-signals` chỉ có khi dòng có gì để hiện | `expectRow`, `expectItem` của 150a |
| Không có nhãn thì không chừa chỗ | 145 AC-13, 146b, 150a AC-6, 159 |
| Không thêm vùng `aria-live`; nhãn không nhận focus | `announced` ở 146b, 147, 150a, 194; 146b dòng 334 |
| Bảng không có tín hiệu nào thì `signals` vẫn là mảng rỗng | 150a dòng 688, 1413, 1430 |

Cả hai menu cao thêm một mục: chạy lại đủ 146a, 146b, 147, 150a, 151a, 157, 158, 162, 194, 197; dễ vướng nhất là 162 AC-10.

**Unit phải sửa kỳ vọng:** các phép so nguyên phần tử `signals` ở `todo-api.test.ts` của tool, bảng route ở `apps/app/src/server/api-route.test.ts` (dòng 450) và `apps/app/src/server/todo-api.test.ts` (dòng 55).

## Thiết kế kỹ thuật (đề xuất)

- **Dữ liệu:** migration kế tiếp là `0052-todo-doing.sql` (số lớn nhất hiện nay 0051): `ALTER TABLE todo_signal ADD COLUMN doing_at TEXT`, cho phép `NULL`, không giá trị mặc định khác. Đã thử lệnh này trên SQLite trong bộ nhớ: bảng `STRICT, WITHOUT ROWID` nhận cột, hàng cũ giữ nguyên. Nhánh khác merge số 0052 trước thì đổi số (ADR-0008).
  *Khác:* cột ở `todo_task` → bớt một chỗ đọc, nhưng issue (150b) không có hàng ở đó; bảng riêng → thêm port và một câu đọc cho cùng một khoá.
- **Lưu mốc, không lưu cờ:** `doing_at` là ISO UTC từ `Clock`, như `important_at`. Màn chưa dùng mốc; để sau này nói được "đang làm từ hôm nào" mà không thiếu dữ liệu cũ.
- **Domain:** `PrioritySignal` thêm `doingAt`; dùng lại quyết định mốc của cờ (đổi tên cho đúng nghĩa chung).
- **Application:** `SetDoing`, cùng thứ tự kiểm với `SetImportant`; port `SignalRepository` thêm một phương thức ghi đúng một cột; `list` lấy cả hàng chỉ có `doing_at`.
- **Tick không ghi gì vào nhãn:** việc đã xong thì giao diện không hiện, như cờ và hạn. Một luật, không tranh chấp giữa hai đường gửi tick và nhãn.
- **HTTP:** route `PUT /api/todo/signals/doing`, quyền và chủ đề đẩy như hai route kia.
- **Web:** lệnh đi chung hàng `arrangeStore` như cờ, nên có sẵn trạng thái bận, hoàn nguyên, đọc lại. `patched()` giữ tín hiệu khi còn nhãn. Khu Ngày mai không nhận nhãn, kể cả `data-signals`.

## Tác động domain
- Thuật ngữ mới (đã thêm vào `docs/domain/ubiquitous-language.md`): Đang làm (Todo).
- Invariant: mỗi người, mỗi tham chiếu có tối đa một mốc "Đang làm"; không giới hạn số việc; chỉ đổi được ở việc chưa xong; không đổi thứ tự, không đổi Hôm nay, không thừa kế giữa việc gốc và việc con. Ghi vào `docs/domain/bounded-contexts/task-board.md` lúc implement (bước 5).
- Event: không. Port đổi: `SignalRepository` thêm một phương thức.
- ADR cần viết: không. Theo khuôn 150a và ADR-0008, bỏ được bằng cách thôi hiện nhãn.

## UI (nếu có)
Đề xuất cho bước design; có thể bỏ canvas và soát trên màn thật như 197, vì chỉ thêm một mục và một nhãn theo khuôn có sẵn.

- **Nhãn:** viên thuốc `--radius-pill`, nền `--bg`, viền `--sticky-control`, chữ `--ink` đậm 600 cỡ `.t-meta`, `IconPlay` 12px; cùng kiểu với số Hôm nay ở sticky. Cao không quá một hàng chữ 18px (viền tính vào trong), không ngắt dòng. "Quan trọng" không có nền và viền nên hai thứ khác nhau. Không dùng màu trạng thái `--status-*`, không dùng màu sticky để chỉ nghĩa.
- **Chỗ:** đứng đầu dòng chữ dưới tên, thẳng mép tên, ở sticky và ở dải. **Cần kiểm chứng:** nhãn và "Quan trọng" vừa một hàng ở sticky 280px với cả Be Vietnam Pro lẫn font dự phòng rộng (DejaVu Sans); chưa đo. Không vừa thì bớt đệm của nhãn, giữ mức hai hàng của AC-10.
- **Mục menu:** `IconPlay` cỡ của menu; đang có nhãn thì thêm gạch chéo như `IconSun`.
- **Copy:** `Đánh dấu Đang làm`, `Bỏ Đang làm`, `Đang làm`; aria-live `Đã đánh dấu “B” là Đang làm`, `Đã bỏ Đang làm của “B”`; câu lỗi dùng lại `markFailed`, `markTaskDone`, `taskGone`.
- **testid:** `todo-task-set-doing`, `todo-today-set-doing` (mục menu); `todo-task-doing`, `todo-today-doing` (nhãn).
- **State:** không có nhãn (không vẽ gì), có nhãn, kèm cờ và hạn, đang gửi (mờ sau 400ms như các mục khác), lỗi ở khay.

## Hiệu năng
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung): không thêm hàng nào ngoài một hàng `todo_signal` cho việc chưa từng có cờ hay hạn; GET bảng thêm khoảng 15 byte mỗi tín hiệu. Số tín hiệu thật chưa đo; trần theo số việc của bảng.
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack): mở màn không thêm request hay câu SQL; mỗi lần bấm một PUT và một lần đọc lại bảng như cờ. Không gọi hệ ngoài.
- Gọi AI: số lần, cỡ đầu vào/đầu ra, timeout, có dùng lại kết quả không: không gọi AI.
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không: nhãn hiện ngay, các mục sắp xếp mờ sau 400ms, tick và ghi nhanh vẫn dùng được; quá 15 giây thì báo lỗi và hoàn nguyên (AC-7).

## Ngoài phạm vi
- Đo thời gian làm, bấm giờ, nối với worklog; hiện "đang làm từ hôm nào".
- Lọc, gom hay đưa việc đang làm lên đầu; đếm số việc đang làm (số ở sidebar là 196).
- Tự vào Hôm nay khi đánh dấu, tự đánh dấu khi vào Hôm nay, tự gỡ sau một thời gian.
- Nhãn cho issue (theo 150b); nhãn ở khu Ngày mai, khu gợi ý, "việc hôm trước".
- Nút bật tắt hiện sẵn ở dòng việc.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | Quên gỡ: nhãn cũ nằm lại nhiều ngày, nhãn mất nghĩa | Không tự gỡ, vì việc làm nhiều ngày là bình thường và tự gỡ là mất thông tin. Tick xong thì tự hết. Dùng thật mà vẫn tồn thì hiện "từ Thứ Ba 01/12", dữ liệu đã có sẵn |
| R2 | Menu ⋯ của việc nay 12 mục (kể cả "Chuyển sang…"), dài và khó tìm | Mục mới ở nhóm đầu. Dải có menu ngắn hơn và là chỗ người dùng tìm trước. Story sau cần thêm mục nữa thì phải gom menu trước |
| R3 | Dải cao thêm một hàng chữ thì bảng bên dưới dịch xuống chừng đó | Như cờ từ 150a; chỉ khi người dùng tự bấm và việc chưa có cờ hay hạn. Giữ chỗ sẵn thì mọi dòng cao lên, trái e2e đã khoá |
| R4 | Bỏ tick sau nhiều ngày thì nhãn cũ trở lại | Chấp nhận: bấm nhầm tick phổ biến hơn, và gỡ chỉ mất một lần mở menu |
| R5 | "Đánh dấu Đang làm" và "Đánh dấu Quan trọng" gần giống nhau | Biểu tượng khác, có một mục nằm giữa khi việc mở được sticky con; bấm nhầm thì thấy ngay nhãn sai và gỡ được |

## Câu hỏi mở
Không còn câu nào chặn. User giao toàn quyền cho chiến dịch; analyst tự chọn các điều dưới đây, đều đảo lại được:

- [x] **1. Lối bật tắt:** ⋯ ở cả sticky và dải, hai lần bấm. *Phương án khác:* nút hiện sẵn ở mỗi dòng, một lần bấm, nhưng dòng 280px hết chỗ và thêm một điểm dừng Tab cho mọi việc.
- [x] **2. Đổi trần 10 lần Tab thành 11:** có. *Lý do:* mọi vị trí hợp lý trước "Xoá" đều vượt; đặt sau "Xoá" thì tránh được 146a nhưng mục hay dùng nằm dưới mục nguy hiểm.
- [x] **3. Chọn xong thì menu đóng** (khác cờ, menu ở lại): menu của việc hẹp chỗ, đóng lại thì thấy nhãn ngay.
- [x] **4. Bỏ tick thì nhãn trở lại:** có, cùng luật với cờ và hạn. *Phương án khác:* tick thì xoá hẳn mốc → phải ghi chéo hai bảng, và bấm nhầm tick là mất nhãn.
- [x] **5. Sang ngày mới giữ nhãn; việc ngoài Hôm nay đánh dấu được; không giới hạn số việc.**
- [x] **6. Nhãn không hiện ở khu Ngày mai:** "Đang làm" nói về hiện tại, đứng dưới tiêu đề "Ngày mai" dễ hiểu sai.

## Kế hoạch implement
Mỗi bước một commit, theo TDD.

1. **Domain, dữ liệu:** `doingAt`, quyết định mốc dùng chung, migration 0052, repository (AC-12).
2. **Application, HTTP:** `SetDoing`, `GetBoard`, route, `doing` trong GET, lắp ở composition root (AC-4, AC-5, AC-12).
3. **Web, dữ liệu và lệnh:** DTO, `signal-logic.ts`, lệnh trong `arrangeStore`, `chooseDoing` (AC-6, AC-7, AC-8 bằng unit).
4. **Web, giao diện:** nhãn trong `TaskSignals`, mục trong `TaskRow` và `TodayItemRow`, lọc ở khu Ngày mai (AC-1 … AC-3, AC-9 … AC-11).
5. **Docs:** `docs/product/tools/todo/README.md` (màn hình, `todo_signal`, route, e2e, bẫy: trần Tab nay là 11), `docs/domain/bounded-contexts/task-board.md`, `docs/architecture/backend-reference.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Spec draft, 12 AC, cỡ S; migration 0052, không ADR. Đổi e2e 146a, 162, 197. Rà e2e bằng đọc file, chưa chạy. Không còn câu hỏi chặn |
| 1b Tư vấn | 2026-12-26 | advisor: bỏ qua — thêm một cột theo khuôn cờ Quan trọng của 150a |
| GATE 1, 2 | 2026-12-26 | Orchestrator duyệt theo quyền uỷ toàn bộ của user, gồm khoá lại 146a (10 thành 11 lần Tab), 162 và 197; bỏ canvas vì theo khuôn cờ Quan trọng, soát trên màn thật |
| Ghi chú cho implementer | 2026-12-26 | Từ lượt soát 197: ở 900–1099px cột tên của dải chỉ khoảng 95px, `.signals` nên trải `grid-column: 3 / -1` và đẩy `.topic` xuống hàng 3 như `PlanStrip.module.css` (không phá 147, 150a); giữ viền và biểu tượng của nhãn; chụp thêm bề rộng 900 và một dòng đủ mọi dấu |
| 3 Khoá hành vi | 2026-12-26 | Agent `e2e-writer`: 34 test đỏ vì thiếu tính năng. Đổi 146a (trần 11 lần Tab), 162 (thêm mục, trần 11), 197 (hai danh sách mục; `inSticky` spec bỏ sót). GATE 3: orchestrator duyệt và khoá theo quyền uỷ của user |
| 4 Implement | 2026-12-26 | Migration 0052, `SetDoing`, route, nhãn và mục menu; luật cờ và nhãn gom vào `set-mark.ts` |
| 5b Dùng thử | 2026-12-26 | Agent `user-tester` (Lan): làm được cả năm việc, không đoán sai lần nào. Góp ý: việc Đang làm nằm ngoài Hôm nay chỉ thấy ở sticky, dải không nhắc |
| 5c Soát màn thật | 2026-12-26 | Designer soát: đạt; hai `nên sửa` về khoảng cách đã sửa. Cột tên hẹp ở việc gốc đủ dấu: story sau (phải đổi 197 AC-6) |
| 6 Review | 2026-12-26 | Độc lập: agent `reviewer` — APPROVE. Should-fix (AC-11 chưa nói ngoại lệ 900–1099px) đã ghi vào AC; nit chú thích và `export` đã sửa |
| 6b Có gì mới | 2026-12-26 | Agent `whats-new-writer`: một note |
| 5 Verify | 2026-12-26 | Orchestrator tự chạy: e2e toàn bộ 1761/1761 xanh; sau hai sửa CSS nhỏ chạy lại 195, 197, 194, 162, 147, 150a, 151a: 290/290; typecheck, unit, lock, bundle xanh |
| 7 Đóng | 2026-12-26 | PR để cuối chiến dịch todo-plan |
