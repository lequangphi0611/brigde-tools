# 196 — Số việc Hôm nay ở sidebar

- Trạng thái: done
- Tool: todo
- Context: Task Board
- Cần UI: có (nhỏ: dùng lại huy hiệu sẵn có của sidebar, không màn mới)
- Cỡ: **S**, không tách

> **Nguồn:** `docs/product/tools/todo/roadmap.md` (mục M3b, dòng 196); `docs/features/147-todo-today-strip/spec.md`, `docs/features/194-todo-plan-tomorrow/spec.md`, `docs/features/192-ui-modernize/spec.md`. Yêu cầu của user (2026-12-26): "badge riêng ở todo để biết có bao nhiêu việc".

**User đã chốt:** số ở sidebar là việc **chưa xong của Hôm nay**, thấy từ mọi trang; không còn việc thì không có số. Số của ngày mai đã ở tiêu đề khu Ngày mai (194), không cộng vào đây.

## User story
Là người đã chọn việc cho hôm nay rồi chuyển sang đọc issue hay log work, tôi muốn thấy ngay ở menu hôm nay còn mấy việc, để biết có cần quay lại bảng không mà không phải mở nó.

## Hành trình
**Vai:** người được cấp `todo` (admin là người dùng chắc chắn duy nhất lúc này, `docs/product/users.md`).

1. **Vào từ đâu:** đang ở Inbox hay trang log work, nhìn menu: mục "Todo" có số 3 (AC-1).
2. **Lần đầu:** chưa chọn việc nào cho hôm nay thì không có số, menu y như trước (AC-2).
3. **Làm xong một việc:** bấm "Todo", tick; số thành 2 cùng lúc với dải (AC-3), sang trang khác vẫn là 2 (AC-4).
4. **Biết đã xong:** hết việc thì số mất (AC-2).
5. **Khi lỗi:** số giữ giá trị gần nhất, hoặc không có; menu và trang đang mở không báo gì thêm (AC-9).

## Hiện trạng (đọc code 2026-12-26, chưa chạy thử)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| Sidebar gọi `useBadge` của từng mục người xem thấy, ở mọi trang, kể cả khi ngăn kéo đóng | `BadgeProbe` ở `apps/app/web/src/app/shell/NavLink.tsx`, `Sidebar.tsx` | Chỉ cần thêm hook vào `todoTool`; người không có tool thì hook không mount, không gọi API |
| Todo chỉ có một trang nên mục mang tên "Todo", không có tiêu đề nhóm để gập | `NavGroupItem.tsx` (`single`) | Không có ca "số gộp của nhóm đang gập" |
| Thanh trên của màn hẹp chỉ có chấm khi có **cảnh báo** | `Sidebar.tsx`, `rollUp` ở `nav-model.ts` | Số việc nằm trong ngăn kéo, không thành chấm đỏ |
| `tone: "info"`: chỉ có số, nền trung tính, không phải màu cảnh báo | `tool-definition.ts`, `Sidebar.module.css` | Dùng lại, không thêm kiểu hay CSS |
| GET bảng đọc **mọi** việc chưa xoá của người đó, kể cả việc xong từ lâu, và trả cả bảng (trần mỗi sticky 200 việc chưa xong) | `readBoard`, `GetBoard` | Không nên poll ở mọi trang |
| Số trong dải tính cả lần tick và lệnh **đang gửi**, chưa vào cache | `todayView` ở `today-logic.ts`; `withCommand` ở `TodoBoardPage.tsx` | Ở `/todo` số phải suy từ cùng chỗ với dải, không hỏi server riêng |
| Route `self` ghi thành công phát `todo.board` tới mọi tab của người đó; sang ngày mới thì không phát gì | `todo-api.ts`, `topics.ts` | Tab khác cập nhật nhờ kênh đẩy, nửa đêm nhờ poll 60 giây |

## Acceptance criteria
Dữ liệu gieo qua API thật của app fake, giờ bằng `harness.setClock`. Mốc: 01/12/2026 là Thứ Ba. "Số" là huy hiệu ở mục "Todo" của menu (`todo-nav-count`), "dải" là dải Hôm nay.

```gherkin
Scenario: AC-1 Thấy số từ mọi trang
  Given Thứ Ba 01/12, A, B, C ở Hôm nay, chưa xong
  When mở Inbox, trang log work, trang Tài khoản
  Then mục "Todo" có số "3" ở mỗi trang, chưa cần mở "/todo" lần nào
  And tên của mục vẫn là "Todo"; mô tả khi đọc màn hình là "Hôm nay còn 3 việc chưa xong"
  And số không có màu cảnh báo, không nhận focus, không tự đọc lên khi đổi
  And khi menu mở đủ chữ, có hay không có số thì mục "Todo" cao như nhau, các mục khác không đổi chỗ

Scenario: AC-2 Không còn việc thì không có số
  Given lần lượt: chưa có sticky nào; có việc nhưng chưa chọn cho hôm nay; mọi việc Hôm nay đã xong; chỉ có việc hôm trước chưa xong; chỉ có kế hoạch ngày mai
  Then không ca nào có số, không hiện "0", mục "Todo" không có mô tả

Scenario: AC-3 Ở trang Todo, số đổi cùng lúc với dải
  Given đang ở "/todo", dải có A, B, C chưa xong, số "3"; server giữ câu trả lời của lệnh ghi
  When tick A
  Then số thành "2" ngay, khi server chưa trả lời; bỏ tick thì "3"
  When đưa D vào Hôm nay, rồi bỏ B ra
  Then số đổi ngay theo từng lệnh, luôn bằng số việc chưa xong trong dải
  When lệnh lỗi
  Then số và dải cùng về như trước
  And xoá việc, xoá sticky, hoàn tác thì số vẫn bằng số việc chưa xong trong dải
  And đổi thứ tự, đổi tên, đưa vào hay bỏ khỏi kế hoạch ngày mai không đổi số

Scenario: AC-4 Rời trang Todo
  Given ở "/todo" vừa tick A, số từ "3" thành "2", server chưa trả lời
  When bấm sang trang khác ngay
  Then số ở trang mới là "2", không lúc nào hiện lại "3"
  And server trả lời xong số vẫn "2"
  And nếu lần tick đó lỗi thì số về "3"

Scenario: AC-5 Tab khác
  Given cùng người mở tab 1 ở "/todo", tab 2 ở Inbox, số "3"
  When tab 1 tick A, đưa D vào, xoá sticky chứa B, hoàn tác
  Then tab 2 đổi số theo sau mỗi thao tác, không cần tải lại trang

Scenario: AC-6 Qua nửa đêm khi ở trang khác
  Given Thứ Ba 01/12 23:50, đang ở Inbox, số "3"; hai việc đã có trong kế hoạch Thứ Tư 02/12
  When đồng hồ server sang 00:01, không làm gì
  Then trong khoảng 60 giây, hoặc ngay khi tab hiện lại, số thành "2"
  And không có kế hoạch cho Thứ Tư thì số mất
  And ngày tính theo server dù trình duyệt đặt múi giờ khác

Scenario: AC-7 Đếm đúng như dải
  Given Hôm nay có: A chưa xong; B đã xong; C đã xoá; D thuộc sticky đã xoá; E là việc con của việc gốc đã xoá; F đã bỏ khỏi Hôm nay; G là việc con chưa xong trong sticky con còn trên bảng
  Then số là "2" (A và G) ở trang khác, và vẫn "2" khi mở "/todo"
  And việc lên kế hoạch hôm trước mà xong sớm thì không tính; bỏ tick trong ngày thì tính lại
  And việc gốc và việc con cùng ở Hôm nay thì tính hai

Scenario: AC-8 Quyền và đổi người
  Given An không được cấp Todo
  Then menu của An không có mục "Todo", không request nào tới "/api/todo/"
  And An gọi thẳng API đếm thì 403; chưa đăng nhập thì 401
  Given Mai có 3 việc Hôm nay, Bình có Todo nhưng chưa có việc
  When Mai đăng xuất rồi Bình đăng nhập trong cùng tab
  Then Bình không lúc nào thấy số của Mai
  And API đếm chỉ tính việc của chính người gọi

Scenario: AC-9 API lỗi hoặc chậm
  Given API đếm trả 500 hoặc mất mạng từ đầu
  When mở Inbox
  Then menu đủ mục và bấm được, mục "Todo" không có số, không có thông báo lỗi
  Given đang có số "3"
  When lần đọc lại lỗi
  Then số vẫn "3"; API trả lời lại được thì số đúng, trong khoảng 60 giây hoặc ngay khi tab hiện lại
  And "/todo" không tải được bảng lần đầu thì trang báo lỗi như 145 AC-17, menu vẫn dùng được

Scenario: AC-10 Menu thu gọn, màn hẹp, số hai chữ số
  Given Hôm nay có 20 việc chưa xong
  When menu thu gọn thành cột hình
  Then số "20" hiện trọn ở góc hình của mục "Todo", không bị cắt; mô tả như AC-1
  When khung nhìn rộng 375
  Then số nằm ở mục "Todo" trong ngăn kéo; nút mở menu không có chấm cảnh báo vì số này
  And số luôn là số thật, không rút thành "9+"

Scenario: AC-11 Không gọi thừa
  When mở một trang khác "/todo"
  Then có một request đếm, không request nào tới GET bảng
  When mở thẳng "/todo"
  Then chỉ đọc bảng, không có request đếm; tick và đưa vào Hôm nay cũng không sinh request đếm ở tab đó
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-11 | e2e | `196-todo-today-nav-badge.spec.ts` trong `e2e/specs/` |
| AC-7 và "đếm bằng số việc chưa xong trong `today.items` của `GetBoard`" trên bảng ngẫu nhiên | thêm unit server, SQLite `:memory:` | test cạnh use case mới; dùng lại cách sinh bảng của `task-tree.random.test.ts` |
| AC-8 (401, 403, riêng tư), dạng câu trả lời, log không có tên việc | thêm unit | `apps/app/src/tools/todo/http/todo-api.test.ts`, `apps/app/src/server/todo-api.test.ts` |
| AC-2, AC-3, AC-4 (số suy từ bảng, lệnh và tick đang gửi; khi nào dùng nguồn nào) | thêm unit web | `today-logic.test.ts` của feature `board` |

## E2e đã khoá: rà bằng đọc file, chưa chạy

**Kết luận: không test nào phải đổi hay khoá lại**, nếu giữ các ràng buộc sau. Chỉ khoá thêm file mới.

| Ràng buộc | Test giữ nó |
|---|---|
| Testid của số không bắt đầu bằng `nav-todo-` (mặc định của `NavLink` là `nav-todo-board-alert`, nên **phải** đặt `testId`) | 145 AC-1 đếm `[data-testid^="nav-todo-"]` trong nhóm là 1 |
| Số `aria-hidden`, câu mô tả nằm ngoài link: tên mục vẫn đúng "Todo" | 192 AC-3 dòng 217 (`name: "Todo", exact`) |
| Không phải cảnh báo | 192 dòng 227: "Quản trị" đang gập ghi tổng cảnh báo; chấm ở nút mở menu |
| Không thêm vùng `aria-live` | `announced` ở 147, 150a |
| Không đọc thêm GET bảng ở trang khác, không thêm lượt đọc ở `/todo` | 145 AC-15 đếm số lần đọc bảng của tab người khác; các test chặn GET bảng để giữ tab ở trạng thái cũ (147, 150a, 157–159, 162, 194) |
| Không thêm chủ đề đẩy | 052 AC-4 so với danh sách chủ đề đã biết |

Request đếm mới chạy một lần khi mở trang rồi mỗi 60 giây, nên cách chờ "API yên" của 052 vẫn đạt; test đếm request của 052 chỉ lọc đường dẫn translator. Vẫn phải chạy cả bộ vì sidebar có ở mọi trang.

## Thiết kế kỹ thuật (đề xuất)

**Server:** use case đọc `CountOpenToday`, route `GET /api/todo/today/open-count` khai `{ tool: "todo", access: "read" }`, trả `{ "openCount": 3 }`, `no-store`. Trong một transaction: `TodayRepository.listItems` của hôm nay theo `Clock`, rồi `TaskBoardRepository.findTask` cho từng mục và đếm việc có `doneAt === null`. `findTask` đã theo đúng luật "còn trên bảng" của cây, việc chưa xong thì luôn hiện (`shownOnDay`), nên không viết lại luật nào, không đổi port, không SQL mới.

**Web, hai nguồn, một số:**
- **Ở `/todo`, hoặc còn tick hay lệnh sắp xếp đang gửi:** suy từ bảng trong cache, qua đúng hàm dải đang dùng. Việc áp lệnh đang gửi (`withCommand`) hiện nằm trong `TodoBoardPage.tsx`, phải tách ra để hai nơi gọi chung.
- **Còn lại:** query đếm (`usePolledQuery`), tắt khi đang dùng bảng.
- Đang dùng bảng thì ghi số đang hiện vào mục cache của query đếm mỗi lần đổi, để lúc chuyển nguồn không hiện số cũ (AC-4).
- Khoá query đếm nằm riêng, **không** dưới `["todo","board"]` (nếu không, `patchBoard` huỷ luôn lượt đếm), và có tên người xem. Chủ đề `todo.board` trỏ thêm tới nó, cũng thêm vào nhóm "tải lại thêm một lần sau lần đang chạy".
- Bảng chưa đọc được thì dùng số gần nhất trong cache đếm; chưa có thì không vẽ.
- Huy hiệu: `tone: "info"`, `testId: "todo-nav-count"`; 0 thì trả `null`. Sửa câu tả `info` ở `tool-definition.ts` và `apps/app/web/CLAUDE.md` thành "số thông tin, không phải cảnh báo".

*Đã cân nhắc:* cho sidebar đọc luôn GET bảng. Một nguồn, ít code hơn, nhưng mọi tab ở mọi trang tải cả bảng mỗi 60 giây và sau mỗi lần tick ở tab khác, chi phí tăng dần theo số việc đã xong. Muốn quay lại cách đó thì chỉ sửa hook và bỏ route.

## Tác động domain
- Thuật ngữ mới (đã thêm vào `docs/domain/ubiquitous-language.md`): Số việc còn lại của Hôm nay.
- Aggregate / invariant / event thay đổi: không. Use case đọc mới `CountOpenToday`, implementer ghi vào `docs/domain/bounded-contexts/task-board.md` khi có code.
- Port mới hoặc đổi: không. Migration: không.
- ADR cần viết: không. Đi đúng `useBadge` của ADR-0017 và kênh đẩy ADR-0037, quay lại được.

## UI (nếu có)
Đề xuất dùng lại nguyên huy hiệu của sidebar, không cần canvas; designer soát trên màn thật.
- Chỗ: cuối dòng mục "Todo"; menu thu gọn thì ở góc hình; màn hẹp thì trong ngăn kéo.
- State: có số; không có số (0 việc, đang tải lần đầu, lỗi lần đầu). Không có khung chờ hay dấu lỗi.
- Copy (chỉ cho trình đọc màn hình): `Hôm nay còn 3 việc chưa xong`.
- testid: `todo-nav-count`.
- Kiểm trên màn thật: tương phản của số ở mục đang mở và khi rê chuột, hai theme; số "20" ở cột hình.

## Hiệu năng
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung): trần 20 mục Hôm nay xét khi đưa vào, bỏ tick hay hoàn tác có thể vượt vài mục. Câu trả lời khoảng 20 byte. Số việc thật của user chưa đo.
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack): ngoài `/todo` thêm 1 request mỗi lần tải trang, 1 mỗi 60 giây khi tab hiện (30 giây khi mất luồng đẩy), 1 sau mỗi đợt ghi Todo ở tab khác; ở `/todo` thêm 0 (AC-11). Mỗi request vài truy vấn theo khoá chính cho mỗi mục Hôm nay; giả định dưới 5 ms với 20 mục, implementer đo bằng unit. Không gọi hệ ngoài.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không: chỉ là chưa có số; không chặn gì.

## Ngoài phạm vi
- Số của kế hoạch ngày mai, việc hôm trước, quá hạn, "Đang làm" (195) ở sidebar.
- Số ở tiêu đề tab trình duyệt, toast, chấm ở nút mở menu trên màn hẹp.
- Số ở tiêu đề dải "Hôm nay".

## Câu hỏi mở
User đã uỷ toàn quyền (2026-12-26); các điểm dưới đã tự quyết, đảo lại được.
- [x] Đếm bằng gì ở trang khác? **Route đếm riêng**, vì GET bảng đọc cả việc xong từ lâu và badge có ở mọi trang.
- [x] Kiểu nào? **Số nền trung tính (`info`)**. Còn việc trong ngày là bình thường, màu cảnh báo để dành cho thiếu log work và lỗi.
- [x] Màn hẹp có dấu ở nút mở menu không? **Không**, chấm ở đó chỉ dành cho cảnh báo (192). Dưới 900px phải mở menu mới thấy số.
- [x] Lỗi thì xoá số hay giữ? **Giữ số gần nhất**, như badge log work, để không nhấp nháy. Mất server qua nửa đêm thì số của hôm trước còn tới khi đọc lại được.
- [x] Việc gốc và việc con cùng ở Hôm nay đếm mấy? **Hai**, vì dải cũng đánh số hai mục.

## Kế hoạch implement
1. **Application:** `CountOpenToday`, unit của AC-7 và phép so với `GetBoard` trên bảng ngẫu nhiên.
2. **HTTP:** route đếm, lắp ở `composition-root.ts`; unit 401, 403, riêng tư, lỗi 500 không lộ tên việc.
3. **Web, logic:** tách `withCommand` khỏi trang; hàm thuần đếm việc chưa xong từ bảng, lệnh và tick đang gửi; trang dùng lại, không đổi hành vi. Unit.
4. **Web, dữ liệu:** query đếm, chủ đề `todo.board` trỏ thêm tới khoá mới (unit `topics.test.ts`), chọn nguồn và giữ số khi rời trang.
5. **Web, menu:** `useBadge` ở `apps/app/web/src/tools/todo/tool.ts`; sửa câu tả `info`.
6. Chạy cả bộ e2e; cập nhật `docs/product/tools/todo/README.md` (màn hình, hai nguồn của số), `docs/domain/bounded-contexts/task-board.md`.

195 cùng sửa menu và lệnh của trang Todo: làm tuần tự, hoặc tách `withCommand` (bước 3) sau khi 195 xong để tránh xung đột.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Agent `analyst`: 11 AC, cỡ S; không migration, không ADR, không test đã khoá nào phải đổi. Chưa chạy gì |
| GATE 1, 2 | 2026-12-26 | Orchestrator duyệt theo quyền uỷ toàn bộ của user; advisor: bỏ qua — cỡ S, một route đọc theo khuôn, không migration; bỏ canvas vì dùng lại huy hiệu `info`, soát trên màn thật |
| Ghi chú cho implementer | 2026-12-26 | Sau 199: `useBadge` nằm trong phần chung (trần 160 kB, đang 152,3). Đo thử kéo cả store và logic bảng vào thì tăng 12,6 kB, vượt trần: tách phần đếm thành file nhẹ, không kéo `board-stores` hay component; không nâng trần nếu chưa thử tách |
| 3 Khoá hành vi | 2026-12-26 | Agent `e2e-writer`: 34 test đỏ vì thiếu tính năng, không đổi file khoá nào. GATE 3: orchestrator duyệt và khoá theo quyền uỷ của user |
| 4 Implement | 2026-12-26 | `CountOpenToday`, route, feature `today-count`, `board/count-publisher.ts`. Phần chung 152,4 → 152,8 kB. Đo với 20 mục: 0,7 ms bảng phẳng, 2,6 ms việc ở tầng 4 |
| 5b Dùng thử | 2026-12-26 | Agent `user-tester` (Lan): làm được cả năm việc, số luôn khớp. Góp ý: ở trang khác chỉ chắc khoảng 60% rằng số là việc của hôm nay, vì không có chữ giải thích |
| 5c Soát màn thật | 2026-12-26 | Designer soát: đạt; hai `nên sửa` (viên số chìm ở mục đang mở, chú thích sai) đã sửa |
| 6 Review | 2026-12-26 | Độc lập: agent `reviewer` — APPROVE. Đã sửa: luồng đẩy treo ở `connecting` (hạn nối 10 giây), tick việc đã bị xoá đưa số về giá trị cũ; thêm test đường tick |
| 6b Có gì mới | 2026-12-26 | Agent `whats-new-writer`: một note |
| 5 Verify | 2026-12-27 | Orchestrator tự chạy: 1795/1795 trước các sửa theo review; e2e toàn bộ lượt cuối 1804/1805. Test đỏ (008 AC-27) do orchestrator mở app thứ hai, dựng lại `web/dist` giữa lượt chạy (đã tái hiện); chạy riêng xanh 40/40. Typecheck, 9422 unit, lock, migration, bundle xanh |
| 7 Đóng | 2026-12-27 | PR để user quyết khi kết thúc chiến dịch todo-plan |
