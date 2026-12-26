# Hướng dẫn tool: todo (Todo)

Bảng việc riêng của từng người: sticky (một chủ đề có tên và màu) chứa việc gõ tay, ghi bằng gõ tên rồi Enter. Cấp cho member theo cả tool (`scope: "none"`), không theo project. Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Đọc gì

- Vision và lộ trình: `docs/product/tools/todo/vision.md`, `docs/product/tools/todo/roadmap.md`.
- Model và invariant: `docs/domain/bounded-contexts/task-board.md`. Tên trong code: `docs/domain/ubiquitous-language.md`.
- Shell, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`); cấu trúc theo tool: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).
- Màu sticky: `docs/architecture/design-tokens.md`.

## Màn hình

| URL | Mục sidebar | Việc làm được |
|---|---|---|
| `/todo` | Bảng việc | Tạo sticky, ghi nhanh, tick xong và bỏ tick; sửa tên việc (bấm chữ hoặc ⋯), đổi tên và màu sticky; xoá việc, xoá sticky và "Hoàn tác"; việc đã xong gập còn 3, xem được 20 gần nhất (mở ra thì luôn có thêm việc gốc của sticky con đang ẩn); menu ⋯ nổi cạnh nút, mục có biểu tượng và chữ (bảng không nhích khi mở; đóng khi bấm ra ngoài, focus rời, Escape hay cuộn); đổi thứ tự việc ("Lên đầu", "Lên", "Xuống") và sticky ở lưới ("Lên đầu", "Lên trước", "Xuống sau"), chuyển việc sang sticky khác; dán nhiều dòng thành nhiều việc, "Thử lại tất cả"; link `http(s)` trong tên việc; dải đáy "Đã xong (n)" và "Còn việc bên dưới" khi sticky tràn; "Mở sticky con" ở ⋯ của việc để chia việc thành nhiều tầng: "Từ: …" ở sticky con về việc gốc, tiến độ "2/5" ở việc gốc xuống sticky con, còn việc con chưa xong thì chưa tick được việc gốc; xong hết việc con thì chân sticky có "Xong việc gốc"; việc gốc đã xong thì sticky con ẩn (nút hay ô tick như nhau), khay có "Hiện lại" (bỏ tick việc gốc), tiến độ của việc gốc đổi sang dấu ẩn và bấm vào thì nói vì sao; sticky con đang giữ chữ chưa lưu thì còn hiện; việc gốc tự mở lại thì khay báo; dải "Hôm nay" (dòng dưới); bảng tự do (dòng cuối); cờ Quan trọng và hạn ở ⋯ của việc chưa xong ("Đánh dấu Quan trọng" / "Bỏ Quan trọng", menu ở lại; "Đặt hạn" / "Đổi hạn" mở ô ngày dưới tên, có "Lưu", "Huỷ", "Bỏ hạn", và "Hôm nay", "Ngày mai" theo ngày của server, bấm là lưu, 192), chữ dưới tên: "Quan trọng", "Hạn …", "Hạn hôm nay", "Hạn ngày mai", "Quá hạn n ngày" (cũng hiện trong dải Hôm nay, chỉ đọc); bảng tối đa ba sticky thì mỗi sticky cao tới gần hết màn (192) |
| `/todo`, dải "Hôm nay" trên lưới sticky (chỉ khi bảng có sticky) | — | Khu một nền nhạt, từ 900px việc đã chọn bên trái, gợi ý rồi việc hôm trước bên phải (192); "Đưa vào Hôm nay" / "Bỏ khỏi Hôm nay" ở menu ⋯ của việc (kèm dấu số thứ tự trong sticky); trong dải: tick (cùng một trạng thái với sticky), menu ⋯ có "Lên đầu", "Lên", "Xuống", "Bỏ khỏi Hôm nay" và mục kế hoạch ngày mai (197, việc chưa xong); câu nhắc khi quá 3 việc chưa xong; việc chưa xong của ngày gần nhất có chọn kèm "Chọn lại" (ẩn khi dải đủ 3 mục) |
| `/todo`, khu "Ngày mai" (chỉ khi có kế hoạch) | — | Kế hoạch cho ngày làm việc kế tiếp: "Đưa vào Thứ Tư 02/12" / "Bỏ khỏi Thứ Tư 02/12" ở ⋯ của việc chưa xong trong sticky, ngay sau mục Hôm nay; khu có tiêu đề "Ngày mai (n)" kèm thứ và ngày (Thứ Sáu, Thứ Bảy: "Thứ Hai 07/12 (n)"), việc đánh số kèm cờ, hạn (chỉ đọc) và chủ đề, không có ô tick; mục kế hoạch cũng ở ⋯ của việc chưa xong trong dải, và khi việc đang ở Hôm nay thì dưới "Đưa vào …" có dòng "Vẫn giữ ở Hôm nay"; việc đã có kế hoạch mang dấu mặt trời mọc trên dòng trong sticky ("Đã có trong …" khi rê chuột); menu ⋯ của mục có "Lên đầu", "Lên", "Xuống", "Bỏ khỏi …"; câu nhắc khi quá 3 việc, trần 20; tới ngày thì việc tự ở trong Hôm nay. Từ 900px nằm cột trái ngay dưới dải, hẹp hơn thì sau gợi ý |
| `/todo`, khu "Gợi ý cho hôm nay" giữa dải và bảng | — | Hai nhóm việc chưa xong chưa ở Hôm nay: "Sắp tới hạn" (hạn không muộn hơn hôm nay cộng 3 ngày, gồm quá hạn) và "Quan trọng, chưa có hạn", mỗi việc có lý do, tên chủ đề (việc con: tên việc gốc) và nút "Chọn"; mỗi nhóm 3 việc (chỗ thứ ba dành cho việc hạn hôm nay khi ba việc đầu đều quá hạn); đang thiếu việc thì "3 trên 5" và "Xem cả n", hiện đủ và trên ba việc thì "Thu gọn"; bấm đúp "Chọn" chỉ chọn một việc; nút "Gợi ý (n)" ở tiêu đề dải để mở, gập (cửa sổ rộng mặc định mở và chỉ gập khi người dùng bấm, màn hẹp mặc định gập; 192); không có gì đủ điều kiện thì không có nút lẫn khu |
| `/todo`, bảng tự do (từ 900px) | — | Kéo sticky bằng dải tên tới chỗ bất kỳ (lần kéo đầu chuyển cả bảng từ lưới sang tự do); nút ở thanh trên "Xếp tự do" / "Về chỗ đã xếp" / "Xếp gọn về lưới"; ⋯ của sticky có "Dời trái", "Dời phải", "Dời lên", "Dời xuống" thay cho "Lên đầu", "Lên trước", "Xuống sau"; form tạo, sticky mới và sticky con được chọn chỗ sao cho không che dải tên; kéo từ lưới mà đã có cách xếp cũ thì khay có "Lấy lại cách xếp cũ". Dưới 900px luôn là lưới, không kéo |

## Context và thư mục code

- Backend: `apps/app/src/tools/todo/contexts/task-board` (domain, application, infrastructure; bảng `todo_sticky`, `todo_task`, `todo_today_item`, `todo_board`, `todo_signal`), route `/api/todo/*` ở `apps/app/src/tools/todo/http/todo-api.ts`. Không hệ ngoài, không event, không route `/__test__` riêng.
- Web: `apps/app/web/src/tools/todo` (feature `board`).
- Xoá là xoá mềm (`deleted_at`, migration 0044): giữ id và khoá phía client, nên hoàn tác trả đúng việc cũ và lần gửi lại trễ không dựng lại thứ đã xoá. Xoá sticky chỉ đánh dấu sticky, không đánh dấu từng việc.
- Thứ tự theo `(position, id)`; việc đã xong theo lúc xong. Bảng trả tối đa 20 việc đã xong mỗi sticky, cộng việc đã xong đang ở Hôm nay; tổng thật ở `doneCount`. Đổi chỗ là lệnh "đặt trước M hoặc cuối" (`PUT …/place`), mỗi lúc web chỉ gửi một lệnh.
- Link, dán nhiều dòng và dải đáy chỉ ở web: server nhận tên nguyên văn, mỗi dòng dán là một lần ghi việc thường.
- Cây việc (ADR-0063): sticky con nối vào việc gốc bằng `todo_sticky.parent_task_id` (migration 0046), không lưu tên và màu. "Còn trên bảng" suy từ gốc xuống: server ở `domain/tree.ts`, web ở `board-tree.ts`; câu đọc hay chỗ vẽ mới phải đi qua hai chỗ này. Việc chưa xong mới xuất hiện dưới việc gốc đã xong thì server mở lại các việc gốc phía trên, trong cùng transaction.
- Ẩn sticky con (158) chỉ là chuyện của web: server vẫn trả nó đủ việc. Hai câu báo "đã ẩn" và "tự mở lại" suy từ chênh lệch giữa hai lần bảng đổi (`use-board-notices.ts`), không có event hay trường riêng.
- Bảng tự do (ADR-0064): kiểu bảng ở `todo_board`, toạ độ ở cột `x`, `y` của `todo_sticky` (migration 0047); `PUT /api/todo/stickies/:id/spot`, `PUT /api/todo/layout`. Kéo không đổi `position`, đổi thứ tự không đổi toạ độ. Công thức chọn chỗ viết hai nơi (`domain/spot.ts` ở server, `free-board.ts` ở web): đổi một thì đổi cả hai; `scripts/todo/spot-rules.test.ts` chạy bảng ca `domain/spot-cases.ts` qua cả hai bản. Lệnh dời và đổi kiểu bảng đi qua hàng riêng (`spot-sender.ts`), không qua lệnh đặt chỗ.
- Cờ Quan trọng và hạn (150a): bảng `todo_signal` (migration 0051), tách khỏi `todo_task`, khoá theo tham chiếu `ItemRef`; `PUT /api/todo/signals/important`, `PUT /api/todo/signals/due`; GET bảng trả `signals`. Mỗi lệnh chỉ ghi đúng một cột nên hai tab không ghi đè nhau. Web: `signal-logic.ts` (chữ của hạn, kiểm ngày), `TaskSignals.tsx`, `TaskDueEditor.tsx`. Cờ đi qua hàng lệnh sắp xếp (`place`), hạn gửi riêng và chờ trả lời. Hạn không đổi thứ tự việc.
- Gợi ý cho hôm nay (151a): suy hoàn toàn ở web từ GET bảng (`signals` kèm `importantAt`), không route, không lưu. Quy tắc ở `suggestions.ts` (ứng viên `{ ref: { kind, id }, … }`, chỉ `taskCandidates` biết việc gõ tay), khi nào sắp lại và dòng giữ chỗ ở `suggestion-list.ts` (dòng giữ chỗ chỉ cho việc thôi đủ điều kiện; việc chỉ đổi nhóm, do được đặt hạn hay việc có cờ bị bỏ hạn, ở lại chỗ cũ với tên, lý do mới và nút "Chọn" tới lần sắp lại, không tính vào "a trên b"), trạng thái ở `TodayArea.tsx`. "Chọn" là lệnh `chooseForToday`.
- Kế hoạch ngày mai (194): mục `todo_today_item` có `day` là ngày làm việc kế tiếp (`nextWorkingDay`), không migration, không route mới; GET bảng trả `plan { day, items }`, `today/item` và `today/place` nhận `day` là hôm nay hoặc ngày kế hoạch. Web: `planView`, `planTitleOf`, `taskPlanOf` (`today-logic.ts`), `PlanStrip.tsx`, `PlanItemRow.tsx`; mục kế hoạch của sticky và dải chung `row-plan.ts` (lệnh) và `PlanMenuItem.tsx` (nút, dòng nhắc; 197); lệnh đi chung hàng với Hôm nay, chọn danh sách theo `day` (`listOf`). Việc đã có kế hoạch không được gợi ý và không nhắc ở việc hôm trước.
- Đẩy: chủ đề `todo.board`, chỉ tới chính người vừa ghi (ADR-0037).

## Lệnh

Không có lệnh riêng.

## E2e

`e2e/specs/145-todo-sticky-board.spec.ts` (tạo, ghi, tick), `e2e/specs/146a-todo-edit-delete.spec.ts` (sửa, xoá, hoàn tác, gập), `e2e/specs/146b-todo-arrange.spec.ts` (link, dải đáy, sắp xếp, chuyển, dán), `e2e/specs/147-todo-today-strip.spec.ts` (Hôm nay, sang ngày mới, riêng tư hai tài khoản), `e2e/specs/155-todo-paste-reveal.spec.ts` (dán xong thấy từ dòng đầu), `e2e/specs/157-todo-child-sticky.spec.ts` (sticky con: mở, tiến độ, khoá tick, xoá và chuyển cả nhánh), `e2e/specs/158-todo-close-child-sticky.spec.ts` (sticky con đã đóng: nút, ẩn, "Hiện lại", giữ chữ, tự mở lại, hai tab), `e2e/specs/159-todo-free-board.spec.ts` (bảng tự do: kéo, nút dời, chọn chỗ, màn hẹp, lỗi và hai tab, lấy lại cách xếp cũ), `e2e/specs/162-todo-menu-dropdown.spec.ts` (menu ⋯ nổi: không làm bảng nhảy, đóng, đứng yên khi bấm "Lên" liền, bàn phím, "Lên đầu", bảng đổi lúc đang mở, chỗ đặt và màn hẹp), `e2e/specs/150a-todo-important-due.spec.ts` (cờ, hạn: đặt, đổi, bỏ, ngày không hợp lệ, qua ngày, việc đã xong, dải Hôm nay, lỗi và hai tab, màn hẹp, riêng từng người), `e2e/specs/151a-todo-today-suggestions.spec.ts` (gợi ý: hai nhóm, lý do, thứ tự, việc gốc nhường việc con, chọn và focus, gập và mở, bảng đứng yên, lỗi, hai tab và nửa đêm, màn hẹp), `e2e/specs/194-todo-plan-tomorrow.spec.ts` (kế hoạch ngày mai: đưa vào, ngày bỏ cuối tuần, tới ngày, xếp và bỏ ra, việc xong sớm, gợi ý, trần, qua nửa đêm, lỗi và hai tab, màn hẹp, riêng từng người), `e2e/specs/197-todo-plan-from-today.spec.ts` (lên kế hoạch từ dải: đưa vào, bỏ ra, dòng nhắc, dấu kế hoạch ở sticky, dòng đủ dấu, lỗi và trần, menu khít).

## Bẫy đã biết

- App được mở qua http trong LAN: không dùng API chỉ có ở origin an toàn (`crypto.randomUUID`); khoá phía client sinh bằng `crypto.getRandomValues`.
- Hạn 15 giây của lần ghi dùng `setTimeout` + `AbortController`: đồng hồ giả của e2e không điều khiển `AbortSignal.timeout`.
- Hàng chờ ghi nhanh và tick giữ ở cấp module (`board-stores.ts`) để rời trang vẫn gửi tiếp; gắn theo username, bỏ khi đăng xuất (`apps/app/web/src/shared/api/session-signals.ts`), không lưu `localStorage`.
- Tên sticky và tên việc nằm dạng rõ trong `app.db` và bản sao lưu, không đưa vào log. Xoá trên màn **không** xoá chữ khỏi DB và chưa có việc dọn hàng đã xoá. Nói rõ hai điều này trước khi cấp tool cho member.
- Lưới và bảng tự do dùng cùng một phần tử cha, thứ tự thẻ trong DOM theo `position`: đổi phần tử cha hay thứ tự là mất chữ đang gõ và đứt lần kéo. Con trỏ lúc kéo được giữ bởi chính bảng, không phải thẻ (`use-sticky-drag.ts`).
- Bảng đọc lại giữa chừng không được kéo sticky về chỗ cũ: chỗ đang chờ server được áp lên lúc vẽ (`withQueued`, `spot-logic.ts`); chỗ vẽ mới của bảng phải đi qua đó.
- Đường lấy lại việc đã xoá chỉ là thanh "Hoàn tác": đóng mục hoặc tải lại trang thì trên màn không còn cách nào.
- Menu ⋯ (`ActionRow.tsx`) là popover `manual` nằm trong dòng việc hay dải tên, không dùng `MenuButton` hay portal: sticky cắt phần tràn nên phải lên top layer, còn DOM giữ nguyên để `contains`, thứ tự Tab và việc giữ sticky không đổi. Cần Chrome, Edge 114, Firefox 125, Safari 17 trở lên.
- React dời thẻ trong DOM thì trình duyệt đóng popover: mỗi lần vẽ gọi lại `showPopover()`, và CSS phải đặt `display` cho menu (để `display: none` mặc định thì focus không trả lại được).
- Chỗ đặt menu (`menu-placement.ts`) tính lúc mở và khi đổi cỡ cửa sổ, không bám theo dòng: bám thì sau "Lên" cú bấm kế trúng mục khác. Vì vậy trong menu không gọi `scrollIntoView`; lệnh đổi chỗ cuộn vùng việc hay thẻ, không cuộn menu.
- Menu đóng khi người dùng cuộn qua `wheel`, `touchmove`, `pointerdown` (thanh cuộn của Chromium cũng phát) và phím cuộn, không nghe `scroll`: "Lên", "Xuống" tự cuộn cho dòng còn thấy.
- Dòng rời trang lúc menu đang mở (xoá, ẩn ở tab khác) thì phải bỏ khoá menu, không thì hoàn tác làm menu tự mở lại (`onVanished`). Lệnh của chính tab làm dòng rời sticky phải đi qua `leaveRow` để không bị coi là ca đó (mất focus sang dòng kế).
- Menu không tính vào `writing` vì không phải chỗ gõ chữ; thêm ô gõ vào menu thì phải tính. `Tooltip` vẽ bằng `::after` bị menu cắt: mục phải có chữ, không dùng tooltip làm tên.
- Chromium mới cho `scrollIntoView` trả Promise: trong `useEffect` phải viết thân có ngoặc, nếu không React coi Promise là hàm dọn và trang sập.
- Ô sửa không xử lý Enter, Escape khi bộ gõ đang ghép chữ.
- Dải đáy (`bottom-strip.ts`, `use-sticky-scroll.ts`): xét tràn theo chỗ từ mép trên vùng cuộn tới mép dưới bên trong sticky, không theo chiều cao vùng cuộn (nó đổi theo chính dải và không co dưới đệm 8px của nó, dải bật tắt vô hạn làm sập trang); vùng cuộn phải là con trực tiếp của sticky, sau nó chỉ có dải và hàng ở chân sticky con (`data-sticky-footer`), chiều cao hàng này phải trừ khỏi chỗ cuộn, thêm thứ gì dưới vùng cuộn cũng vậy; cuộn tới dòng cần thấy phải đợi dải hiện xong.
- Đổi thứ tự sticky làm React dời thẻ trong DOM, vùng cuộn của thẻ bị dời (có khi là thẻ bên cạnh) về 0: `use-sticky-scroll.ts` nhớ `scrollTop` và trả lại khi thứ tự đổi.
- Rollback qua một bản có migration mới khôi phục DB lúc deploy: sticky và việc ghi sau đó mất (`docs/operations/README.md`, mục Rollback và "Khôi phục từ bản sao"). App sao lưu `app.db` mỗi ngày khi đang chạy (156); bản sao đó không che ca rollback và nằm cùng ổ với DB.
- Enter lúc bộ gõ đang ghép chữ không được gửi; Unikey/EVKey thật chỉ kiểm được bằng tay trên Windows.
- Tick và cờ/hạn đi hai đường gửi: bỏ tick mà server chưa trả lời thì đặt cờ hay hạn có thể nhận 409 `task_done` dù ô đang không tick. Dữ liệu không sai, làm lại là được (150a).

- "Hôm nay" là ngày VN theo `Clock` ở server; web không tính ngày từ đồng hồ trình duyệt và không hẹn giờ nửa đêm (lượt đọc lại sẵn có đủ). Lệnh mang `day` đang hiện: qua nửa đêm mà trang chưa đọc lại thì bị từ chối (`day_changed`), và lệnh của ngày cũ không được áp lên dải của ngày mới (`today-logic.ts`).
- `ref_id` của `todo_today_item` là `TEXT` (149 dùng id chuỗi của issue): luôn ghi và tìm bằng `String(id)`, đưa thẳng số JS vào thì `node:sqlite` lưu `'12.0'`.
- Trần 20 sticky và luật trùng tên chỉ xét sticky chủ đề; `name`, `color` của sticky con là `null` ở API, `''` và `0` trong DB.
- Phần tử trong dải dùng testid `todo-today-*` và nằm ngoài mọi `todo-sticky`; e2e của 145, 146 đếm `todo-task-*` trên cả trang. Dải trống cao hơn khoảng 250px thì các e2e đó có thể đỏ (dòng cần thấy rơi khỏi khung nhìn).

- Sticky: danh sách đang hiện hay cây đầy đủ. `tree.stickies` (`board-tree.ts`) có cả sticky con đang ẩn, `visibleStickies` thì không. Lưới, đích "Chuyển sang…", "Lên trước", "Xuống sau" và việc gốc được miễn gập dùng danh sách đang hiện; tiến độ, nhãn Hôm nay, số việc khi xoá, dòng chưa lưu mồ côi và "vừa xoá hay vừa ẩn" dùng cây đầy đủ. Dùng nhầm thì không có lỗi kiểu nào báo.
- Ẩn là gỡ thẻ khỏi trang: chữ đang gõ nằm ở state của thẻ. Thêm một chỗ gõ mới trong sticky thì phải tính vào `writing` ở `StickyCard`, không thì sticky ẩn và mất chữ.
- Thẻ sticky báo "đang giữ" ở mọi lần vẽ: trang chỉ được `setState` khi tập thật sự đổi (`onKeep`), nếu không React vẽ lại vô hạn khi nhiều tầng cùng nhả.
- Điều kiện ẩn đọc trạng thái xong trong cache, không đọc lần tick đang gửi; theo dõi "tự mở lại" nhớ trạng thái xong của mọi việc, không chỉ việc đang có sticky con (hoàn tác sticky con làm tầng trên mở lại).
- Câu lỗi ở khay chỉ do người dùng bỏ (đóng, hay bắt đầu lệnh mới): "vừa ẩn" và "tự mở lại" có thể đến từ tab khác nên không thay câu lỗi (kể cả "Hiện lại" đang ghi lỗi). Vì vậy lệnh đóng (nút, ô tick việc gốc), "Hiện lại", "Chuyển sang…", "Hoàn tác" phải tự bỏ lỗi cũ lúc bắt đầu (`clearOldErrors`, `board-writes.ts`), không thì thành công mà khay im.
- Lần tick lỗi hiện ở nơi phát lệnh (`TickError.origin`): nút "Xong việc gốc" thì cạnh nút, "Hiện lại" thì ở khay, ô tick (sticky hay dải) thì ở việc, không ghi ở chân sticky con hay khay. Nơi phát lệnh không còn hiện (nút mất, khay đóng) thì câu ở việc hiện lại (`toldElsewhere`), lỗi không bị nuốt.
- Thẻ nhả lúc focus rời phải chờ xong cú bấm đang dở (`pointer-gate.ts`): `blur` xảy ra ở `mousedown`, ẩn ngay thì lưới dồn chỗ và cú bấm trượt.
- Lệnh đang chạy không được đè câu "tự mở lại" bằng "Đã chuyển…", "Đã lấy lại…" (`dockStore.reopens`); nhịp khoá "Hoàn tác" nằm ở `afterUndo`, không ở câu đang hiện.

- Ô `type="date"` nhập dở thì `value` rỗng và không phát sự kiện đổi (`validity.badInput` mới biết): kiểm lúc "Lưu", xoá câu lỗi theo phím, và để ô không kiểm soát (React ghi đè `value` là mất phần đang nhập). Ô chỉ khoá bằng `readOnly` lúc đang gửi; `disabled` làm mất focus.
- "Quá hạn", "hôm nay", "ngày mai" tính từ `day` của server, không từ đồng hồ trình duyệt.
- Dòng chữ cờ, hạn lấn sang đệm phải của sticky: với font rộng (DejaVu Sans) "Quan trọng" và hạn trong năm vừa khít một dòng, thêm chữ hay tăng cỡ thì phải đo lại ở cả hai font.
- Ô nhập hạn tính vào `writing` của `StickyCard` như ô sửa tên, nên sticky con đang nhập hạn không bị ẩn.

- Khu gợi ý phải đứng yên giữa hai lần sắp (151a): chỉ sắp lại khi đổi ngày, đổi các mục Hôm nay, hay người dùng mở, gập, "Xem cả", "Thu gọn". Vẽ thẳng theo bảng mới nhất thì mỗi lần tick hay đặt cờ là cả bảng sticky nhích. Phần tử của khu dùng testid `todo-suggestion*` và nằm ngoài `todo-today`.
- Trạng thái nhớ của khu được chỉnh ngay lúc vẽ và phải nằm ở `TodayArea`. Đưa nó lên `TodoBoardPage` thì trang không vẽ lại khi một lệnh Hôm nay bị từ chối, dải kẹt ở 21 mục (147 AC-14).

- Khu Ngày mai (194) dùng testid `todo-plan*` và nằm ngoài `todo-today`. Mọi luật bố cục của nó ở `TodayStrip.module.css` nằm trong `:has(> .plan)`: chưa có kế hoạch thì bố cục phải y như khi không có khu (các e2e trước 194 đo chỗ của dải và sticky).
- Lệnh của dải và của khu chỉ khác nhau ở `day`. Sau nửa đêm ngày kế hoạch cũ thành hôm nay và vẫn được nhận: đừng thay `day` đang hiện bằng "mai" hay ngày tính lại.
- Menu ⋯ ở việc đã hết chỗ: từ ⋯ tới "Xoá" đúng 10 lần Tab, là giới hạn của `tabTo` trong e2e 146a. Thêm mục vào menu này thì test đó và các danh sách mục ở 162 sẽ đỏ.
- Cột phải của dòng việc đã hết chỗ (197): dòng có đủ dấu kế hoạch, số Hôm nay, tiến độ "2/5" và ⋯ thì cột tên còn khoảng 88px (đo trên Chromium), e2e 197 AC-6 đòi ít nhất 72px. Thêm trạng thái mới phải là chữ ở dòng dưới tên, cạnh cờ và hạn.

## Tìm spec của tool

`docs/features/NNN-slug/spec.md` có dòng `Tool: todo`.
