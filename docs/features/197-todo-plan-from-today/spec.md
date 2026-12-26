# 197 — Lên kế hoạch từ dải Hôm nay

- Trạng thái: done
- Tool: todo
- Context: Task Board
- Cần UI: có
- Cỡ: **S**, không tách

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (mục M3b, dòng 197); lượt dùng thử ở Workflow log của `docs/features/194-todo-plan-tomorrow/spec.md` (bước 5b). User đã chốt ở 194: đưa vào ngày mai thì việc ở **cả hai nơi**; story này không đổi điều đó.

## User story
Là người cuối ngày còn việc dở trong Hôm nay, tôi muốn đưa việc đó sang ngày làm việc kế tiếp ngay tại dải Hôm nay và biết trước nó vẫn còn ở Hôm nay, để không phải tìm lại việc trong sticky rồi đoán xem nó đi đâu.

## Hành trình
**Vai:** người dùng `todo` (`docs/product/users.md` chưa có vai riêng; admin là người dùng chắc chắn duy nhất, lượt dùng thử đóng vai member).

1. **Vào từ đâu:** cuối giờ chiều ở `/todo`, nhìn dải Hôm nay thấy còn việc chưa xong.
2. **Lần đầu:** mở ⋯ ngay tại mục đó, thấy "Đưa vào Thứ Hai 28/12" và dòng nhắc "Vẫn giữ ở Hôm nay" (AC-1, AC-3).
3. **Bấm:** khu Ngày mai có việc đó, mục trong dải đứng yên (AC-1). Biết đã xong: khu có thêm việc, dòng trong sticky có dấu (AC-5).
4. **Muốn để hẳn sang ngày mai:** mở lại ⋯ và bấm "Bỏ khỏi Hôm nay" (AC-2).
5. **Đổi ý:** cùng chỗ đó, "Bỏ khỏi Thứ Hai 28/12" (AC-2).
6. **Khi lỗi:** khu và dấu về như trước, khay báo lý do như 194 (AC-7).

## Hiện trạng (đọc code 2026-12-26, chưa chạy thử)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| Lệnh `chooseForToday` gửi theo `day`, đã nhận ngày kế hoạch | `StickyCard.tsx` (`planOf`), `today-logic.ts` | Chỉ sửa web. Không đổi server, API, dữ liệu |
| `taskPlanOf` trả `null` cho việc đã xong | `today-logic.ts` | Dùng lại nguyên cho dải |
| Menu đã có kiểu dòng chữ phụ nằm ngoài nút, nối bằng `aria-describedby` (lý do khoá "Xoá sticky") | `MenuItem` ở `TaskArrange.tsx`, lớp `.reason` ở `ActionRow.module.css` | Dòng nhắc dùng lại kiểu này; chữ và tên của nút không đổi nên test đã khoá không thấy khác |
| Sticky rộng 280px, cột phải của dòng đã có số Hôm nay, tiến độ, ⋯ | `TaskRow.module.css` | Dấu mới chỉ được là biểu tượng nhỏ, không phải chữ |

## Acceptance criteria
Chữ trong ngoặc kép là chữ chốt. Dữ liệu gieo qua API thật của app fake, giờ bằng `harness.setClock`. Mốc: 01/12/2026 là Thứ Ba, 04/12 Thứ Sáu, 07/12 Thứ Hai. "Dải" là dải Hôm nay, "khu" là khu Ngày mai.

```gherkin
Scenario: AC-1 Đưa vào kế hoạch từ dải
  Given Thứ Ba 01/12, dải có A, B chưa xong; chưa có kế hoạch
  When mở ⋯ của B trong dải rồi bấm "Đưa vào Thứ Tư 02/12" (chuột, hoặc chỉ bằng bàn phím)
  Then khu có B; dải vẫn là A, B, số 1 và 2 không đổi; thứ tự trong sticky không đổi
  And menu đóng, focus ở ⋯ của B trong dải; vùng aria-live ghi "Đã đưa “B” vào Thứ Tư 02/12, vị trí 1 trên 1"
  And tải lại trang vẫn đúng
  And Thứ Sáu 04/12 thì mục ghi "Đưa vào Thứ Hai 07/12"

Scenario: AC-2 Bỏ ra ở dải
  Given B ở cả dải và khu
  When mở ⋯ của B trong dải
  Then mục kế hoạch ghi "Bỏ khỏi Thứ Tư 02/12"
  When bấm mục đó
  Then B rời khu, vẫn ở dải; menu đóng, focus ở ⋯ của B trong dải
  When B lại ở cả hai nơi và bấm "Bỏ khỏi Hôm nay"
  Then B rời dải, vẫn ở khu; focus sang mục kế như 147 AC-3

Scenario: AC-3 Biết trước là việc ở cả hai nơi
  Given B đang ở Hôm nay, chưa có trong kế hoạch
  When mở ⋯ của B, trong dải hoặc trong sticky
  Then ngay dưới "Đưa vào Thứ Tư 02/12" có dòng "Vẫn giữ ở Hôm nay", thấy được mà không cần rê chuột
  And tên của nút vẫn đúng là "Đưa vào Thứ Tư 02/12"; dòng nhắc là mô tả của nút khi đọc màn hình
  And không có dòng nhắc khi việc không ở Hôm nay, hoặc khi mục đang là "Bỏ khỏi Thứ Tư 02/12"

Scenario: AC-4 Thứ tự mục và bàn phím
  When mở ⋯ của việc chưa xong trong dải
  Then menu lần lượt có "Lên đầu", "Lên", "Xuống", "Bỏ khỏi Hôm nay", "Đưa vào Thứ Tư 02/12"
  And từ ⋯ tới mục cuối đúng 5 lần Tab; dòng nhắc không nhận focus
  And việc đã xong trong dải chỉ có "Bỏ khỏi Hôm nay"
  And menu ⋯ của việc trong sticky giữ nguyên các mục và số lần Tab

Scenario: AC-5 Dấu ở sticky
  Given B, C chưa xong trong sticky; B có trong kế hoạch, C không
  Then dòng B có dấu kế hoạch, không có chữ số; dòng C không có dấu và không chừa chỗ
  And rê chuột vào dấu thấy "Đã có trong Thứ Tư 02/12"; trình đọc màn hình đọc đúng câu đó ở dòng B
  And dấu không bấm được, không thêm lần Tab nào
  When đưa vào hay bỏ ra từ dải, sticky hoặc khu, kể cả ở tab khác
  Then dấu hiện hay mất theo mà không tải lại trang
  When tick B thì dấu mất, bỏ tick thì dấu trở lại
  When sang Thứ Tư 02/12
  Then B không còn dấu kế hoạch và có số thứ tự của Hôm nay

Scenario: AC-6 Dòng có đủ các dấu
  Given sticky rộng 280px; việc gốc P có sticky con, ở Hôm nay, có trong kế hoạch, có cờ Quan trọng và hạn
  Then dòng P có dấu kế hoạch, số thứ tự Hôm nay, tiến độ, ⋯ chung một hàng, không đè nhau, không tràn khỏi sticky
  And cột tên còn rộng ít nhất 72px; dòng chữ cờ và hạn vẫn nằm dưới tên như trước
  And số Hôm nay, tiến độ và ⋯ ở đúng chỗ như khi chưa có dấu kế hoạch
  And trình đọc màn hình phân biệt "Đã có trong Thứ Tư 02/12" với "Hôm nay, thứ 1"

Scenario: AC-7 Chậm, lỗi, trần, qua nửa đêm
  When server chậm và đưa vào từ dải
  Then khu và dấu đổi ngay; mục kế hoạch ở mọi menu báo bận, bấm thêm bị bỏ qua
  When lệnh lỗi
  Then khu và dấu về như trước, khay ghi "Chưa cập nhật được Thứ Tư 02/12. Hãy thử lại."
  When khu đã có 20 việc
  Then không vào, khay ghi "Thứ Tư 02/12 đã có 20 việc. Bỏ bớt rồi thêm."
  When trang mở từ 23:50 Thứ Ba, bấm "Đưa vào Thứ Tư 02/12" ở dải lúc 00:01 trước khi trang đọc lại
  Then B ở Hôm nay của Thứ Tư, không báo lỗi

Scenario: AC-8 Menu khít
  Given khung nhìn 1280×800, 720×800 và 375×667
  When mở ⋯ của mục có tên dài và tên tiếng Nhật trong dải
  Then menu vẫn rộng 256px, chữ các mục và dòng nhắc không bị cắt
  And menu nằm trọn trong cửa sổ, không che ⋯ và tên của mục, trang không cuộn ngang
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-8 | e2e | `197-todo-plan-from-today.spec.ts` trong `e2e/specs/` |
| AC-3 (khi nào có dòng nhắc), AC-5 (khi nào có dấu) | thêm unit web | `today-logic.test.ts` của feature `board` |

## E2e đã khoá: rà bằng đọc file, chưa chạy

**Buộc phải đổi đúng một khẳng định, ở `e2e/specs/162-todo-menu-dropdown.spec.ts`:** test "AC-2 Mục có biểu tượng và chữ: việc chưa xong, không ở đầu", dòng 429:

- cũ: `[TOP, UP, DOWN, REMOVE_TODAY]`
- mới: `[TOP, UP, DOWN, REMOVE_TODAY, ADD_PLAN]` (hằng `ADD_PLAN` và ngày 01/12 đã có sẵn trong test)

Không bỏ hay nới test nào. 147, 194 và mọi file khác **không phải đổi** nếu giữ các ràng buộc sau:

| Ràng buộc | Test giữ nó |
|---|---|
| Mục mới không đứng đầu menu của dải | 162 dòng 875: Tab đầu tiên phải tới `todo-today-top` |
| Việc đã xong trong dải chỉ có "Bỏ khỏi Hôm nay" | 162 dòng 459 |
| Không thêm mục vào menu ⋯ của việc trong sticky | 146a dòng 511 (đã đúng 10 lần Tab), 162 AC-2, AC-5 |
| Dòng nhắc nằm **ngoài** nút: chữ và tên của nút giữ nguyên | 162 `expectItems`, 194 `pressTaskPlan` (so khớp cả chuỗi) |
| Chọn xong thì menu đóng, focus ở ⋯ | cùng luật với 162 AC-4, 194 AC-1 |
| Dấu mới có testid riêng, không dùng `todo-task-today-rank` | 194 AC-1 đếm dấu số bằng 0 khi chỉ có kế hoạch |
| Chưa có kế hoạch thì dòng việc không đổi gì | 145–162 đo chiều cao, chỗ của dòng |
| Không thêm vùng `aria-live` | `announced` ở 147, 150a, 194 |

Menu của dải cao thêm một mục và dòng nhắc, menu ở sticky cao thêm dòng nhắc khi việc ở Hôm nay. Phải chạy lại cả file 147, 150a, 151a, 157, 158, 162, 194; dễ vướng nhất là các test mở menu kế khi menu cũ còn mở (147 AC-4, AC-13; 151a AC-8) và 162 AC-10.

## Tác động domain
- Thuật ngữ mới (đã thêm vào `docs/domain/ubiquitous-language.md`): Dấu kế hoạch.
- Aggregate, invariant, event, port: không đổi.
- ADR cần viết: không. Migration: không.

## UI (nếu có)
Không vẽ canvas: chỉ thêm một mục, một dòng chữ và một biểu tượng theo khuôn đã duyệt ở 194 (orchestrator quyết theo quyền uỷ 2026-12-26). Soát trên màn thật ở bước 5c. Các điểm dưới đây là bản chốt:

- **Mục trong menu của dải:** đứng cuối, sau "Bỏ khỏi Hôm nay", cùng thứ tự Hôm nay rồi kế hoạch như menu ở sticky; biểu tượng `IconSunrise` như 194.
- **Dòng nhắc:** một dòng chữ mờ dưới nút, thẳng mép chữ của nút.
- **Dấu:** biểu tượng `IconSunrise` 16px trong ô 20px, không viền viên thuốc, không chữ số, đứng **bên trái** số Hôm nay để số, tiến độ và ⋯ không dịch chỗ.
- **Chừa chỗ cho 195:** cột phải của dòng hết chỗ. Tính từ CSS, chưa đo: cột tên còn khoảng 138px khi có số và dấu kế hoạch, khoảng 90px khi có thêm tiến độ "2/5" (thanh cuộn lấy thêm một ít). Nhãn "Đang làm" có chữ nên phải ở dòng chữ dưới tên, cùng chỗ với cờ và hạn. Bản vẽ của 197 nên có một dòng đủ ba thứ để kiểm.
- **testid:** `todo-today-plan` (mục trong menu của dải), `todo-today-plan-hint`, `todo-task-plan-hint` (dòng nhắc), `todo-task-plan-mark` (dấu).

## Hiệu năng
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung): dữ liệu không đổi; tối đa 20 dấu vì kế hoạch tối đa 20 việc.
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack): mở màn không thêm request; mỗi lần bấm một PUT và một lần đọc lại bảng như 194. Không gọi hệ ngoài.
- Gọi AI: số lần, cỡ đầu vào/đầu ra, timeout, có dùng lại kết quả không: không gọi AI.
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không: như 194: khu và dấu đổi ngay, nút sắp xếp mờ sau 400ms, quá 15 giây thì báo lỗi và hoàn nguyên.

## Ngoài phạm vi
- Một lần bấm để chuyển hẳn (vừa vào ngày mai vừa rời Hôm nay): trái lựa chọn 2A của user ở 194.
- Dấu kế hoạch ở mục trong dải: khu nằm gần dải, và menu ⋯ đã nói trạng thái.
- Đưa vào kế hoạch từ khu gợi ý hay "việc hôm trước"; bấm vào dấu để tới khu.
- "Đang làm" (195), số ở sidebar (196), ⋯ lệch mép dưới 900px (198).

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | "Để mai" hẳn vẫn cần hai lần mở menu | Hệ quả của 2A. Dòng nhắc nói trước, focus ở lại ⋯ của mục nên bước hai làm được ngay. Dùng thật mà vẫn vướng thì đề xuất lại với user |
| R2 | "Bỏ khỏi Hôm nay" và "Bỏ khỏi Thứ Tư 02/12" đứng cạnh nhau, dễ bấm nhầm | Chữ và biểu tượng khác nhau; bấm nhầm thì đưa lại được, nhưng mục đứng cuối danh sách. Menu ở sticky đã có cặp này từ 194 |
| R3 | Dấu chỉ là biểu tượng, dùng màn cảm ứng không có chữ khi rê chuột | Cùng biểu tượng với mục trong ⋯, và ⋯ ghi rõ "Bỏ khỏi Thứ Tư 02/12". Chữ đầy đủ không vừa sticky 280px |
| R4 | Dòng việc gốc có đủ dấu thì cột tên hẹp, tên xuống nhiều hàng | AC-6 đặt mức tối thiểu 72px; không đạt ở font rộng thì designer gộp dấu với số Hôm nay |

## Câu hỏi mở
Không còn câu nào chặn. User giao toàn quyền cho chiến dịch; các điều dưới đây do analyst tự chọn, đều đảo lại được bằng sửa web:

- [x] **1. Vị trí mục mới:** cuối menu của dải. *Lý do:* cùng thứ tự với menu ở sticky, chỉ đổi một khẳng định đã khoá. *Phương án khác:* đầu menu, dễ thấy hơn nhưng đổi thêm test bàn phím của 162 và đẩy các mục quen tay.
- [x] **2. Cách nói trước:** dòng "Vẫn giữ ở Hôm nay" dưới nút, chỉ khi việc đang ở Hôm nay. *Phương án khác:* đổi chữ nút thành "Đưa thêm vào…", vẫn mơ hồ và phá các test so khớp chữ nút; báo sau khi bấm, không giải quyết việc phải đoán trước.
- [x] **3. Dòng nhắc có ở cả menu của sticky:** có, vì lượt dùng thử vướng đúng ở đó.
- [x] **4. Dấu là biểu tượng, không ghi thứ:** vì cột phải hết chỗ và chữ dưới tên để cho 195.

## Kế hoạch implement
Domain, application, infrastructure, HTTP: không đổi. Mỗi bước một commit, theo TDD.

1. **Web, logic:** hàm thuần cho biết việc có dấu và có dòng nhắc, từ `TodayView` và `PlanView` (AC-3, AC-5 bằng unit).
2. **Web, menu:** tách mục kế hoạch cùng dòng nhắc thành một thành phần dùng chung cho `TaskRow` và `TodayItemRow`; đưa phần dựng lệnh (`planOf` ở `StickyCard`) ra chỗ dùng chung; `TodayArea` truyền `plan` xuống `TodayStrip` (AC-1 … AC-4, AC-7, AC-8).
3. **Web, dấu:** thêm vào cột phải của `TaskRow` (AC-5, AC-6).
4. **Docs:** `docs/product/tools/todo/README.md` (màn hình, e2e, bẫy: chỗ còn lại của cột phải).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Spec draft, 8 AC, cỡ S, chỉ sửa web; không migration, không ADR. Đổi một khẳng định của 162 (AC-2). Rà e2e bằng đọc file, chưa chạy. Không còn câu hỏi chặn |
| 1b Tư vấn | 2026-12-26 | advisor: bỏ qua — cỡ S, chỉ web, theo khuôn 194 |
| GATE 1 | 2026-12-26 | Orchestrator duyệt theo quyền uỷ toàn bộ của user (chiến dịch todo-plan), gồm đổi một khẳng định của 162 |
| 2 Design | 2026-12-26 | Bỏ qua canvas: mục menu, dòng nhắc và biểu tượng theo khuôn 194 |
| 3 Khoá hành vi | 2026-12-26 | Agent `e2e-writer`: 19 test đỏ vì thiếu tính năng, 162 đổi một khẳng định. GATE 3: orchestrator duyệt và khoá theo quyền uỷ của user |
| 4 Implement | 2026-12-26 | Agent `implementer`: đủ bốn bước. Cột tên ở dòng đủ các dấu 87,6px |
| 5 Verify | 2026-12-26 | typecheck, 9343 unit, lock, migration, bundle xanh; e2e 1708 xanh, 1 đỏ ở 092 AC-9 (hàm chờ mạng yên của test, chạy lặp riêng 8/8 xanh, không thuộc vùng sửa). Sau hai chỗ sửa nhỏ: 197, 194, 162, 147 xanh 163/163; bộ e2e đầy đủ chạy lại cùng 199 |
| 5b Dùng thử | 2026-12-26 | `user-tester` vai Lan: xong cả bốn việc, tìm thấy mục ngay ở dải. Để hẳn sang ngày kế tiếp vẫn phải mở menu hai lần (hệ quả của 2A, R1); "Bỏ khỏi Hôm nay" chưa nói việc còn ở ngày kế tiếp |
| 5c Soát màn thật | 2026-12-26 | Designer soát: đạt; một `nên sửa` (mực của dấu khi dòng mở menu) đã sửa |
| 6 Review | 2026-12-26 | Độc lập: agent `reviewer` — APPROVE, hai nit: gom bước đóng menu đã sửa; bỏ khỏi kế hoạch không có câu đọc màn hình (có từ 194) để lại |
| 6b Có gì mới | 2026-12-26 | Agent `whats-new-writer`: hai note |
| 7 Đóng | 2026-12-26 | PR để cuối chiến dịch todo-plan |
