# 162 — Menu ⋯ dạng dropdown có biểu tượng, thêm "Lên đầu"

- Trạng thái: done
- Tool: todo
- Context: Task Board (chỉ phần web; server không đổi)
- Cần UI: **có**
- Cỡ: **M**. Đường cắt ở mục "Cỡ và cách cắt"

> **Nguồn:** user, 2026-12-24, nguyên văn: "Tôi thấy UI chỗ menu burger khi mở ra nó nhảy và chiếm chỗ, đổi sang dùng dropdown và dùng icon hoá để gọn hơn được không, và thêm option lên đầu nữa". Làm trước 150a vì 150a thêm hai mục vào menu này.

## User story
Là người dùng bảng việc hằng ngày, tôi muốn ⋯ mở một menu nổi gọn, có biểu tượng, và đưa được một việc lên đầu bằng một lần chọn, để bảng không nhảy dưới tay và không phải bấm "Lên" nhiều lần.

**Từ dùng trong spec.** *Menu ⋯*: menu của một việc, một sticky, hoặc một mục trong dải Hôm nay. *Đứng yên*: vị trí và cỡ trên màn không đổi quá 1px.

## Hành trình
**Vai:** admin (`docs/product/users.md`), người dùng chắc chắn duy nhất lúc này.

1. **Vào từ đâu:** đang ở `/todo`, đang xếp lại một sticky dài.
2. **Mở menu:** bấm ⋯. Menu hiện cạnh nút, mọi dòng đứng yên (AC-1).
3. **Đưa việc lên đầu:** chọn "Lên đầu". Biết đã xong: menu đóng, việc ở dòng đầu và còn trong tầm nhìn (AC-6).
4. **Chỉnh từng bậc:** "Lên", "Xuống" bấm liền nhiều lần, menu đứng yên dưới con trỏ (AC-4).
5. **Thôi:** bấm ra ngoài, Escape, hoặc cuộn (AC-3).
6. **Lần đầu:** không lời dẫn. Mục nào cũng có chữ cạnh biểu tượng (AC-2).
7. **Khi lỗi:** việc về chỗ cũ, khay báo như hiện nay (AC-7).

## Hiện trạng và kết quả thử (2026-12-24)

| Điều | Bằng chứng | Hệ quả |
|---|---|---|
| Hàng nút mở tại chỗ vì sticky cắt phần tràn | `overflow: hidden` ở `StickyCard.module.css`; "Bẫy đã biết" trong hướng dẫn tool todo | Menu phải lên lớp trên cùng của trình duyệt (top layer) |
| `MenuButton` không dùng được cho việc này | `position: absolute` nên bị cắt; `role="menu"` không chứa được ô chọn "Chuyển sang…"; Tab đóng menu | Không sửa `MenuButton`; hàng member (`MemberRow.tsx`) không bị ảnh hưởng |
| "Trước M" đã đủ cho "Lên đầu" | `PUT …/place` nhận `beforeId`; Hôm nay cũng vậy | Không route, không migration |
| Popover API chạy qua http trong LAN | Chromium 159, địa chỉ IP, `isSecureContext` là `false`: mở được, không bị `overflow: hidden` cắt | Dùng được với cách app đang chạy |
| Mở menu làm bản thử không nhích gì | So vị trí mọi sticky và dòng trước và sau khi mở, ở 1280 và 375 | AC-1 làm được |
| React dời thẻ có menu đang mở thì trình duyệt tự đóng popover | Bản thử, "Xuống" bấm hai lần: popover đóng rồi mở lại trong cùng một lần vẽ, giữ được focus và chỗ | Xem "Bẫy" |
| Dòng biến mất lúc menu mở thì khoá menu còn lại | Bản thử: tab khác xoá rồi khôi phục việc, menu **tự mở lại**, focus rơi về đầu trang | AC-8 |

## Acceptance criteria

Chữ và biểu tượng cụ thể do designer chốt; tên các mục đang có giữ nguyên.

```gherkin
Scenario: AC-1 Mở và đóng menu không làm bảng nhảy
  Given bảng có sticky dài phải cuộn, sticky con, và dải Hôm nay có mục
  When mở rồi đóng ⋯ của một việc, một việc đã xong, một sticky, một sticky con, một mục trong dải
  Then menu hiện trọn trên mọi thứ khác, không bị sticky cắt
  And mọi sticky, dòng việc, mục trong dải và chỗ cuộn đứng yên khi mở và khi đóng
  And đúng cả ở lưới lẫn bảng tự do có sticky chồng nhau

Scenario: AC-2 Mục có biểu tượng và chữ
  When mở menu của một việc chưa xong, đã lưu, không ở đầu
  Then có các mục như trước: "Đưa vào Hôm nay" (hoặc "Bỏ khỏi Hôm nay"), "Mở sticky con", "Sửa tên", "Lên", "Xuống", "Xoá", "Chuyển sang…", thêm "Lên đầu"
  And mỗi mục có một biểu tượng ẩn với trình đọc màn hình và một tên bằng chữ
  And mục nào trước đây không hiện (việc đã xong, việc đã có sticky con, sticky con, bảng tự do) thì nay cũng không hiện
  And "Xoá" tách khỏi các mục khác

Scenario: AC-3 Đóng menu
  Given menu của A đang mở
  When bấm ra ngoài (kể cả đang gõ ở ô ghi nhanh hay kéo dải tên), hoặc focus rời khỏi ⋯ và menu
  Then menu đóng, và cú bấm đó vẫn có tác dụng ở chỗ được bấm
  When mở lại rồi nhấn Escape, hoặc bấm ⋯ lần nữa
  Then menu đóng, focus ở ⋯ của A
  When mở lại rồi cuộn trang, sticky hay bảng tự do bằng lăn chuột, vuốt, thanh cuộn hoặc phím
  Then menu đóng
  And lăn chuột bên trong menu không đóng menu và không cuộn trang
  When mở menu của A rồi bấm ⋯ của B
  Then menu của A đóng, menu của B mở, chỉ một menu trên cả trang

Scenario: AC-4 Lệnh lặp được thì menu ở lại và đứng yên
  Given A, B, C, D chưa xong, menu của D đang mở
  When bấm "Lên" hai lần liền ở cùng một điểm trên màn, chờ hết báo bận giữa hai lần
  Then thứ tự là A, D, B, C; menu còn mở, đứng yên, focus ở "Lên"
  And dòng D được tô để biết menu thuộc về nó, và còn trong khung nhìn (từ 900px menu không che tên của D; dưới 900px tên có thể nằm một phần dưới menu, vì menu phải đứng yên)
  And đúng như vậy với "Xuống"; "Lên", "Xuống" trong dải; "Lên trước", "Xuống sau" và bốn nút dời của sticky
  And các mục khác chọn xong thì menu đóng như trước

Scenario: AC-5 Chỉ bằng bàn phím
  Given focus ở ⋯ của A
  When nhấn Enter hoặc Space
  Then menu mở, focus còn ở ⋯, aria-expanded là true; Tab đi vào mục đầu của menu
  And đi hết các mục bằng Tab, chọn bằng Enter; từ ⋯ tới "Xoá" không quá 9 lần Tab (8 trước khi 150a thêm hai mục)
  When Tab qua mục cuối
  Then menu đóng, focus tới phần tử kế trong trang

Scenario: AC-6 Lên đầu
  Given sticky có 12 việc chưa xong, đang cuộn ở cuối
  When mở ⋯ của việc cuối rồi chọn "Lên đầu"
  Then việc đó ở dòng đầu ngay, menu đóng, focus ở ⋯ của nó và dòng đó trong tầm nhìn
  And thứ tự các việc còn lại không đổi; tải lại trang vẫn đúng
  And vùng aria-live ghi "<tên>: vị trí 1 trên 12"
  And ở việc đang đứng đầu thì "Lên đầu" là aria-disabled như "Lên"; việc đã xong không có mục này
  When chọn "Lên đầu" ở mục cuối của dải Hôm nay có ba việc chưa xong
  Then mục đó thành số 1, thứ tự trong sticky không đổi
  When chọn "Lên đầu" ở sticky cuối của lưới (kể cả sticky con)
  Then sticky đó đứng đầu lưới, focus ở ⋯ của nó, trang cuộn tới nó nếu cần
  And bảng tự do không có "Lên đầu" ở menu sticky, như "Lên trước" hiện nay

Scenario: AC-7 Lên đầu khi server chậm, lỗi, hai tab
  Given server trả lời chậm
  When chọn "Lên đầu"
  Then việc lên đầu ngay; mở lại menu thì các mục sắp xếp báo bận, bấm thêm bị bỏ qua
  When lệnh lỗi
  Then việc về chỗ cũ, khay báo cùng câu với lệnh "Lên" bị lỗi
  When việc đầu vừa bị xoá ở tab khác mà bảng này chưa đọc lại, rồi chọn "Lên đầu"
  Then khay ghi "Bảng vừa đổi ở nơi khác. Hãy thử lại.", bảng đọc lại, không việc nào mất
  And tab khác hiện thứ tự mới mà không tải lại trang

Scenario: AC-8 Bảng đổi lúc menu đang mở
  Given menu của A đang mở, focus ở một mục trong menu
  When tab khác ghi thêm việc, đổi tên A hoặc đổi thứ tự
  Then menu còn mở, đứng yên, focus không đổi; các mục theo trạng thái mới của A
  When tab khác xoá A, hoặc sticky con chứa A bị ẩn
  Then menu đóng; focus ở ô ghi nhanh của sticky đó, sticky không còn thì theo cách đang có; mục trong dải thì ở tiêu đề dải
  When tab khác hoàn tác để A trở lại
  Then menu không tự mở lại
  And đóng menu bằng cách bấm ra ngoài lúc sticky con sắp ẩn không làm cú bấm trượt

Scenario: AC-9 Các phần cần nhập
  When chọn "Sửa tên" của việc, hoặc "Đổi tên, màu" của sticky
  Then menu đóng, ô sửa hay form mở ở đúng chỗ như hiện nay, focus trong ô
  When chọn sticky ở "Chuyển sang…" (bằng chuột hoặc phím mũi tên)
  Then menu còn mở, chưa chuyển; bấm "Chuyển" mới chuyển rồi đóng menu
  And "Xoá" làm ngay, không hỏi lại, và có "Hoàn tác" như hiện nay
  And sticky còn dòng chưa lưu thì "Xoá sticky" bị khoá và lý do nằm trong menu

Scenario: AC-10 Chỗ hiện và màn hẹp
  Given khung nhìn 1280×800, 720×800, 375×667, sticky có tên dài tiếng Việt và tiếng Nhật
  When mở menu của dòng đầu, dòng cuối, cột đầu, cột cuối, mục trong dải
  Then menu nằm trọn trong khung nhìn; không đủ cao thì cuộn bên trong
  And menu không che ⋯ và tên của chính dòng đó
  And trang không cuộn ngang; đổi cỡ cửa sổ thì menu còn nằm trọn
  And ở 1280×800, menu của việc ở cột đầu không che ⋯ và ô tick của các dòng khác
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-10 | e2e | `e2e/specs/162-todo-menu-dropdown.spec.ts` |
| AC-6 (đích của "Lên đầu") | thêm unit web | `board-logic.test.ts` |
| AC-10 (tính chỗ: phải, trái, lật lên, kẹp mép) | thêm unit web | test hàm thuần mới của feature `board` |

## Các phần cần nhập nằm ở đâu
- **Sửa tên việc:** ô sửa tại dòng, như cũ. **Tên và màu sticky:** form ở chỗ dải tên, như cũ.
- **"Chuyển sang…":** ô chọn và nút "Chuyển" ở trong menu, **sau** "Xoá" theo thứ tự Tab. Mũi tên trên ô chọn đổi giá trị ngay nên vẫn cần nút (146).
- **Xác nhận xoá:** không có; đã có "Hoàn tác".

## Giải pháp kỹ thuật

**Chọn: Popover API (`popover="manual"`), phần tử vẫn nằm trong dòng việc hay dải tên.** Thay bên trong `ActionRow`, giữ `role="group"`, mọi testid, tên nút và thứ tự Tab.

| Phương án khác | Được | Mất |
|---|---|---|
| Portal ra `body` (như `TruncatedText`) | Không phụ thuộc Popover API | Menu ra ngoài sticky trong DOM: `contains`, `focusStayed`, `useStickyKeep` hiểu là focus đã rời, sticky con ẩn dưới tay; Tab sai thứ tự; phải sửa gần hết e2e tìm nút trong dòng |
| Chỉ `position: fixed` | Ít việc nhất | Bảng tự do cho mỗi sticky một `z-index`: sticky nằm trên sẽ đè lên menu |
| Mở rộng `MenuButton` | Một kiểu menu cho cả app | `role="menu"` không chứa ô chọn, Tab đóng menu; phải đổi e2e đi bằng Tab và cả hàng member |
| `popover="auto"` | Trình duyệt tự lo bấm ra ngoài và Escape | Trạng thái mở nằm hai nơi, lệch nhau khi React dời thẻ |

**Chỗ hiện:** bên phải ⋯, mép trên ngang ⋯. Không đủ chỗ thì bên trái ⋯, ngay dưới dòng, lật lên trên khi thiếu chỗ. Cả hai chừa trống cột ⋯ nên mở được ⋯ của dòng khác bằng một cú bấm. Tính một lần lúc mở và khi đổi cỡ cửa sổ, **không** bám theo dòng. Lý do: bám theo thì sau "Lên" menu dịch một dòng, cú bấm kế trúng mục khác, có thể là "Xoá". Dùng lại phần kẹp mép của `shared/ui/tooltip-placement.ts`.

**Cuộn thì đóng:** nghe `wheel`, `touchmove`, `pointerdown` ngoài menu và phím cuộn, không nghe `scroll`, vì "Lên", "Xuống" tự cuộn sticky để dòng còn thấy.

**Bẫy:**
- React dời thẻ thì trình duyệt đóng popover. Sau mỗi lần vẽ phải gọi lại `showPopover()` nếu đang đóng, và CSS đặt `display` riêng cho menu; để `display: none` mặc định thì React không trả được focus.
- `scrollIntoView` lúc mở phải bỏ.
- Menu không phải chỗ gõ chữ nên không tính vào `writing`. Thêm ô gõ vào menu thì phải tính.
- Đóng menu không đổi bố cục nên không cần `pointer-gate`; đường ẩn sticky con vẫn qua gate như cũ.
- `Tooltip` vẽ bằng `::after` bị menu cắt (menu cuộn được): không dùng làm tên duy nhất của mục.
- Kiểu của React 18 chưa có `popover`: truyền thuộc tính qua object. Không nâng React ở story này.

**"Lên đầu":** đặt trước việc chưa xong đầu tiên (Hôm nay: việc chưa xong đầu tiên trong dải; lưới: sticky đang hiện đầu tiên). Dùng nguyên `reorderTask`, `placeTodayItem`, `reorderSticky`. Đưa focus về ⋯, đóng menu, rồi gửi lệnh.

## E2e đã khoá: rà và thử
Đã dựng bản thử trong một bản sao của repo (menu nổi, thêm "Lên đầu" ở cả ba nơi, chưa có biểu tượng) và chạy đủ 343 test của 145, 146a, 146b, 147, 155, 157, 158, 159.

| Cách đặt menu | Kết quả |
|---|---|
| Dưới ⋯, thẳng mép phải (dropdown thường gặp) | **7 đỏ**: 146b:394, 146b:688, 147:341, 147:1147, 157:1053, 158:1084 vì menu che ⋯ hoặc ô tick của dòng dưới; 157:756 |
| Bên phải ⋯, không đủ chỗ thì bên trái và dưới dòng (**chọn**) | **2 đỏ**, đúng hai chỗ dưới đây. Sửa hai chỗ đó trong bản sao thì 343 xanh |

**Phải sửa rồi khoá lại, chỉ ở `e2e/specs/157-todo-child-sticky.spec.ts`:**

| Dòng | Test | Sửa | Loại |
|---|---|---|---|
| 300 | AC-18 "Màn hẹp và tên dài" (hàm `overflowsOf`) | Bỏ qua phần tử trong menu nổi: thêm `[popover]` vào bộ chọn ở `closest` | Chỉ đổi cách đo: menu nổi được phép ra ngoài sticky. Việc "menu trong khung nhìn" do AC-10 khoá |
| 783 | AC-8 "Tên và màu theo gốc" | Thêm "Lên đầu" vào đầu danh sách nút của sticky con | **Đổi hành vi:** thêm mục. Không cần sửa nếu user không muốn "Lên đầu" ở sticky |

Không test nào của 145, 146a, 146b, 147, 155, 158, 159 phải sửa.

**Hành vi đổi mà không test nào khoá:** trước đây hàng nút ở lại khi bấm ra ngoài, gõ chỗ khác hay cuộn; nay menu đóng (AC-3).

**Ràng buộc để giữ con số 2:**
- Giữ `todo-task-action-row`, `todo-sticky-action-row`, `todo-today-action-row`, mọi testid của nút, `data-menu="open"`, `aria-expanded`, và chữ của nút (146a:304, 146b:403, 460, 551–552, 147:476–477, 157:783, 159:747 so nguyên văn).
- Mục chỉ có biểu tượng thì chữ để trong `sr-only`, không để ở `aria-label`.
- Mục là `button`, menu là `group`, focus ở lại ⋯ khi mở (`tabTo` trong 146a, 146b, 147, 157: tối đa 10 lần Tab). Từ ⋯ tới "Xoá": 7 lần; 150a thêm hai thành 9. Không thêm mục nào khác trước "Xoá".
- Bốn nút dời xếp hai hàng, hai cột (159:740).

**Unit (không khoá):** `arrangeTargets` được so nguyên văn trong `board-logic.test.ts`; tính đích "Lên đầu" riêng, hoặc sửa kỳ vọng.

## Tác động domain
- Thuật ngữ mới: không. "Lên đầu" là một cách gọi lệnh đặt chỗ sẵn có.
- Aggregate, invariant, event, port: không đổi.
- ADR: không cần; chỉ là web, đổi lại được.
- Hướng dẫn tool todo phải sửa lúc implement: bảng màn hình (hàng ⋯ → menu, thêm "Lên đầu"), mục E2e, và bẫy "Sticky cắt phần tràn nên hàng nút ⋯ mở tại chỗ" thay bằng các bẫy ở trên.

## UI (nếu có)
**Canvas (orchestrator duyệt theo quyền uỷ 2026-12-25):** https://claude.ai/artifact/MeRFYT4udfyDaXWpjjkgLH, 17 khung; CSS mới ở `project/todo-162.css`, path biểu tượng ở khung `BieuTuong`. Không token mới.

- **Bản chọn:** biểu tượng + chữ, ba mục đổi chỗ chung một hàng. Bỏ hẳn chữ không làm menu của việc thấp hơn (cùng 220px).
- **Menu:** rộng 256px, đệm 4px, `--bg`, viền `--border`, `--radius-md`, `--shadow-popover`; không theo màu sticky. Mục cao `--control-h`, chữ `.t-ui`, hình 16px, cách 8px; rê chuột nền `--surface-2`; focus viền 2px `--ai` nằm trong. Font rộng thì hàng ba mục tự xuống hàng, không cắt chữ.
- **Việc:** Hôm nay / Mở sticky con / [chỗ cắm 150a] / Sửa tên / hàng (Lên đầu, Lên, Xuống) / kẻ / Xoá / kẻ / ô "Chuyển sang…" (chữ 13px) và nút "Chuyển".
- **Sticky ở lưới:** Đổi tên, màu / Lên đầu / hàng (Lên trước, Xuống sau) / kẻ / Xoá sticky; sticky con không có dòng đầu. **Bảng tự do:** Đổi tên, màu / lưới 2×2 bốn nút dời / kẻ / Xoá sticky. Lý do bị khoá xoá nằm ngay dưới mục.
- **Hôm nay:** hàng (Lên đầu, Lên, Xuống) / Bỏ khỏi Hôm nay; mục đã xong chỉ còn "Bỏ khỏi Hôm nay".
- **Chỗ đặt:** cách ⋯ 4px, cách mép khung nhìn 8px. (1) Bên phải, mép trên ngang ⋯, thiếu chỗ dưới thì đẩy lên; mép trái menu = số lớn hơn giữa mép phải ⋯ của dòng và mép phải ⋯ của dải tên sticky đó (thanh cuộn làm ⋯ của dòng lùi vào; có unit cho ca này). (2) Không đủ chỗ phải: bên trái ⋯, dưới dòng; dưới không đủ mà trên rộng hơn thì lật lên.
- **Bận và khoá:** ở đầu hoặc cuối thì mờ ngay; đang gửi thì mờ sau 400ms như hiện nay; "Sửa tên", "Xoá" không báo bận.
- **Biểu tượng:** thêm `IconSun` (có bản `off`), `IconPencil`, `IconArrowTop`, `IconTrash`, `IconMoveInto`; `IconArrow` thêm hướng left, right; dùng lại `IconTurn to="child"`. Hình khung 12 vẽ ở 16px thì `strokeWidth={1.125}`.
- **Mục:** `<button><svg aria-hidden/><span>chữ</span></button>`; lớp bọc bận/khoá dùng `display: contents`.
- **Copy mới:** chỉ "Lên đầu". Testid mới: `todo-task-top`, `todo-today-top`, `todo-sticky-top`; mọi testid cũ giữ nguyên.
- **Chỗ cắm cho 150a:** một nhóm riêng trong menu việc, sau "Mở sticky con", trước "Sửa tên", nhận đúng hai mục "Đánh dấu Quan trọng" / "Bỏ Quan trọng" và "Đặt hạn" / "Đổi hạn". Designer vẽ thêm một khung có hai mục này để chắc còn vừa ở 375×667; 162 không hiện chúng.

## Điểm 150a cần chỉnh sau story này
Không sửa file 150a trong story này.

1. **AC-1:** "hàng nút" thành "menu". Chọn cờ thì menu còn mở, đứng yên, focus ở mục đó.
2. **UI, "mở ⋯ ở dòng thường thì chừa sẵn 18px dưới tên": bỏ.** Trái AC-1 của 162, và không còn cần vì menu đứng yên khi chữ cờ hiện ra. Đây là điểm đã duyệt ở GATE 2 của 150a nên phải ghi lại.
3. **AC-2:** chọn "Đặt hạn" thì menu đóng, ô ngày mở **trong dòng việc** như đã chốt, không nằm trong menu.
4. **UI, "một hàng riêng gồm hai nút":** thành nhóm hai mục có biểu tượng ở "Chỗ cắm". Cờ dùng `IconFlag`, hạn dùng `IconCalendar` (`IconClock` đang nghĩa là quá hạn). Khung canvas có hàng nút cần vẽ lại.
5. **AC-14 và e2e nháp:** `overflowsOf` (dòng 324–336) bỏ qua `[popover]`, thêm kiểm menu trong khung nhìn. Dòng 1034 thêm `todo-task-top`.
6. **Bảng "E2e đã khoá" và rủi ro R4:** số liệu đo trên hàng nút cũ, phải chạy lại. Tab từ ⋯ tới "Xoá" là 9.
7. **AC-13:** "mở ⋯ của dòng khác không đóng ô nhập hạn" vẫn đúng, không đổi.

## Ngoài phạm vi
- Đổi menu của hàng member hay `MenuButton`; menu chuột phải; phím tắt.
- "Xuống cuối"; đi trong menu bằng phím mũi tên.
- Kéo thả việc; thêm mục "Sửa tên", "Xoá" vào menu trong dải Hôm nay.

## Câu hỏi mở
Không hỏi user được lúc này; làm theo đề xuất, ghi vào "Cần user xác nhận".

- [x] **1. "Lên đầu" có ở sticky và dải Hôm nay không, hay chỉ ở việc?** Đề xuất: cả ba. *Lý do:* cùng một lệnh sẵn có, thêm ít code, và chỗ nào có "Lên" thì có "Lên đầu". *Giá:* sửa một dòng e2e (157:783). *Khác:* chỉ ở việc → menu sticky gọn hơn, không phải sửa dòng đó.
- [x] **2. Có mục nào chỉ hiện biểu tượng, không chữ không?** Đề xuất: không, mọi mục có chữ ngắn. *Lý do:* "Lên", "Lên đầu", "Lên trước" khó phân biệt chỉ bằng hình. *Khác:* ba mục sắp xếp chỉ có hình → menu thấp hơn, phải đoán nghĩa.
- [x] **3. Menu hiện bên cạnh ⋯ thay vì ngay dưới, được không?** Đề xuất: bên cạnh. *Lý do:* không che các dòng dưới, sang ⋯ khác chỉ một cú bấm, sửa 2 thay vì 7 test. *Khác:* ngay dưới ⋯ → giống dropdown quen thuộc hơn, muốn bấm dòng dưới phải đóng menu trước.

## Phản biện và rủi ro

| # | Vấn đề | Xử lý |
|---|---|---|
| R1 | "Lên đầu" bị bỏ ở GATE design 147 (2026-12-23) | User nay yêu cầu lại; quyết định mới thay quyết định cũ |
| R2 | Bấm "Lên" liên tiếp trúng "Xoá" nếu menu bám theo dòng | Menu đứng yên (AC-4) |
| R3 | Bên phải ⋯ thì menu che sticky kế | Bấm ra ngoài là đóng, cú bấm vẫn có tác dụng |
| R4 | Trình duyệt quá cũ không có Popover API (cần Chrome hoặc Edge 114, Firefox 125, Safari 17 trở lên) | Chấp nhận, không viết đường dự phòng |
| R5 | Sau 150a menu cao thêm hai mục, màn thấp phải cuộn trong menu | AC-10; designer vẽ khung cho 150a |

**Cần kiểm chứng tay** trên Chrome và Edge ở Windows: danh sách của ô "Chuyển sang…" hiện trên menu và chọn xong menu không đóng; chạm và vuốt trên màn cảm ứng nếu có.

## Cỡ và cách cắt
Khoảng một M: một thành phần đổi ruột, ba lệnh nhỏ, biểu tượng, một file e2e. Vượt thì cắt theo thứ tự:
1. "Lên đầu" ở sticky và dải Hôm nay thành story S.
2. Biểu tượng (giữ chữ).

Không cắt: AC-1, AC-4, AC-8, và "Lên đầu" của việc.

## Kế hoạch implement
Mỗi bước một commit, theo TDD. Không có phần domain, infrastructure, HTTP.

1. **Hàm thuần:** đích của "Lên đầu"; tính chỗ của menu (AC-6, AC-10).
2. **Menu nổi:** đổi ruột `ActionRow`, dùng ở `TaskRow`, `StickyCard`, `TodayItemRow`; bỏ khung bọc cũ; đóng khi bấm ngoài, focus rời, cuộn (AC-1, 3, 4, 5, 9, 10). Kiểm: e2e đã khoá xanh.
3. **Dòng mất lúc menu mở:** bỏ khoá menu và đặt focus (AC-8).
4. **"Lên đầu"** cho việc, rồi dải và sticky (AC-6, 7).
5. **Biểu tượng, bố cục** theo design (AC-2).
6. **Docs:** hướng dẫn tool todo.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 10 AC, cỡ M, 3 câu hỏi mở, không ADR. Bản thử trên bản sao: 343 e2e đã khoá, 2 chỗ của 157 phải sửa |
| 1b Tư vấn | 2026-12-25 | advisor: bỏ qua — chỉ web, đảo lại được, ba phương án (Popover, portal, `position: fixed`) đã được thử trên bản chạy thật |
| GATE 1 | 2026-12-25 | Orchestrator duyệt theo quyền uỷ toàn bộ. Câu 1: "Lên đầu" ở cả việc, sticky, Hôm nay. Câu 2: designer được đề xuất bản gọn hơn cho nhóm đổi chỗ. Câu 3: menu bên cạnh ⋯ |
| 2 Design | 2026-12-25 | Canvas 17 khung; chọn biểu tượng + chữ, ba mục đổi chỗ chung hàng |
| GATE 2 | 2026-12-25 | Orchestrator duyệt theo quyền uỷ; làm rõ AC-4 dưới 900px (tên có thể bị menu che một phần khi bấm "Lên" liên tiếp) |
| 3 E2e | 2026-12-25 | 47 test mới, orchestrator tự chạy: đỏ cả 47 vì chưa có menu nổi. Bản thử thô của `e2e-writer`: 46/47 xanh với hai font |
| GATE 3 | 2026-12-25 | Orchestrator khoá theo quyền uỷ, gồm hai chỗ sửa ở e2e 157 (`overflowsOf` bỏ qua `[popover]`, danh sách nút thêm "Lên đầu") |
| 4 Implement | 2026-12-25 | `88705c0b`, `f39b0384`, `aba08a74`; sửa theo review `eb0f1cd8` |
| 6 Review | 2026-12-25 | Không must-fix; 3 should-fix (tên khuất khi "Dời trái", menu lật tràn đáy, khoá xoá chồng lệnh) và các nit đã sửa. Để lại: luật mờ 400ms lặp ở ba file CSS |
| 5 Verify | 2026-12-25 | Orchestrator chạy trên `eb0f1cd8`: typecheck, 8458 unit, 1171 e2e xanh |
| 5b Dùng thử | 2026-12-25 | Vai thành viên ít rành máy: xong 6/6 việc, không kẹt. Vướng, chờ user chọn: đưa việc vào vị trí thứ hai phải hai lệnh; "Lên đầu" đóng menu còn "Lên", "Xuống" thì không; câu ở khay của lệnh trước còn nằm lại |
| 6b Có gì mới | 2026-12-25 | Có note, một mục |
| Đóng | 2026-12-25 | Story done theo quyền uỷ |
| Khoá lại | 2026-12-25 | AC-2, AC-5, AC-8: thêm hai mục của 150a vào danh sách và số lần Tab (7 thành 9). Theo quyền uỷ |
