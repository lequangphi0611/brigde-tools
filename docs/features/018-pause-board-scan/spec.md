# 018 — Tạm dừng quét một board

- Trạng thái: in-progress
- Tool: translator
- Context: Tracking (việc quét của board), Translation (giữ và thả job), Số đo vận hành (trang Dữ liệu)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 3). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau.

## User story
Là admin, tôi muốn tạm dừng quét một board đang không ai dùng mà không mất dữ liệu, để app thôi tốn lượt gọi GitHub và lượt dịch cho nó; khi cần thì quét lại, dịch bù phần đã lỡ mà không ai bị báo dồn.

## Hành trình
**Admin:** trang Dữ liệu nêu một board 34 ngày không ai mở → bấm Tạm dừng quét → board chuyển xuống phần đang tạm dừng của trang, hàng đợi dịch bớt các bản dịch của nó → vài tuần sau có người hỏi → bấm Quét lại → vài phút sau board có đủ nội dung mới, bản dịch bù về dần, chuông của mọi người không đổi.

**Member:** mở board đang tạm dừng → vẫn đọc được mọi thứ, thấy dòng nói nội dung là của ngày nào → cần một issue thì mở hoặc bấm Dịch ngay như thường.

## Luật

**Ba trạng thái quét của một board.**

| Trạng thái | Nghĩa | Chuyển |
|---|---|---|
| `on` | đang quét | admin bấm Tạm dừng quét → `paused` |
| `paused` | app không hỏi GitHub về board này nữa | admin bấm Quét lại → `catching_up` |
| `catching_up` | chờ vòng quét bù; dữ liệu vẫn là của lúc tạm dừng | quét bù xong → `on`; quét hỏng thì giữ nguyên, vòng sau thử lại; bấm Tạm dừng → `paused` |

- Chỉ admin. Board khai trong file cấu hình cũng tạm dừng được. Bấm lặp thì không đổi gì. Khởi động lại app không đổi trạng thái.
- Tạm dừng đúng lúc board đang được quét thì bỏ kết quả của lần quét đó.

**Lúc tạm dừng.**
- Dữ liệu, quyền xem, board đang xem, bộ lọc, dấu đã đọc, Ghim, Quan tâm giữ nguyên. Việc có người mở board vẫn được ghi (228).
- **Bản dịch đang chờ** của issue không còn board nào khác đang quét thì app **giữ lại**: không dịch, không tính vào số đang chờ hay thời gian chờ (trang Tốc độ, Cần xử lý, Tình trạng), không hiện "Đang chờ dịch" ở issue. Bản dịch đang chạy thì chạy nốt; hỏng thì giữ lại, không thử tiếp. Job mà có người bấm Dịch ngay thì không giữ.
- Issue còn nằm trên một board khác đang quét thì theo board đó, như chưa có gì xảy ra. Issue đóng hay mở chỉ tính theo các board đang quét, vì trạng thái ở board tạm dừng đã cũ. Issue chỉ nằm trên board tạm dừng thì giữ trạng thái cuối.
- Người dùng tự mở issue bằng URL, tải nội dung, hay bấm Dịch ngay thì app vẫn lấy và dịch issue đó, kể cả bản dịch đang giữ: đó là việc của một người, không phải quét.
- Tạm dừng hết mọi board thì trang Tình trạng không báo quét trễ hay quét lỗi.

**Lúc quét lại: dịch bù, không báo dồn.**
- App quét board ngay, lấy mọi nội dung mới hoặc đổi từ lúc tạm dừng của các issue đang mở, rồi xếp dịch. Issue đã đóng thì không dịch, như thường. Không giới hạn số lượng.
- Bản dịch đang giữ được thả cùng lúc. Issue đóng trong lúc tạm dừng thì job bị bỏ.
- Mọi thứ thấy ở vòng quét bù là **dịch bù**: không toast, không làm issue thành chưa đọc, không lên chuông. Ai được assign trong lúc tạm dừng cũng không được báo; issue vẫn nằm ở tab Liên quan. Cũng **không có** toast tóm tắt "N mục mới" mà bản cũ của roadmap định làm: epic đổi thành không báo dồn, và người bấm Quét lại đang nhìn màn hình nên không cần toast.
- Issue còn đang mở trên một board khác vẫn quét thì không phải dịch bù: board đó chưa từng ngừng báo, nên thay đổi vẫn được báo như thường dù vòng quét bù thấy trước.
- Dịch bù xếp sau mọi việc dịch khác, để một board lâu ngày không làm người đang dùng board khác phải chờ.
- Từ vòng quét sau thì báo như thường.
- Vài issue lỗi lẻ trong vòng quét bù không giữ board lại ở `catching_up`: vòng sau xử lý chúng như nội dung mới bình thường, nên có thể có vài thông báo.

**Board không ai mở (228).** Board tạm dừng ra khỏi danh sách, khỏi dòng ở Cần xử lý và khỏi trang Tốc độ. Quét lại thì đếm 30 ngày lại từ ngày bấm. Issue nằm chung giữa một board không ai mở và một board tạm dừng thì vẫn tính job của nó cho board không ai mở, vì chỉ board đó còn làm nó được dịch.

**Gỡ, thêm lại.** Gỡ board đang tạm dừng như gỡ board thường; thêm lại là board mới, đang quét. Issue được giữ lại vì còn thuộc board khác thì bản dịch đang giữ của nó được thả. Board cấu hình bị bỏ khỏi file lúc đang tạm dừng thì bản dịch của nó vẫn giữ, tới khi issue sang board đang quét hoặc khai lại board; khai lại thì app quét lại, lấy mốc mới như 013a.

## Acceptance criteria

```gherkin
Scenario: AC-1 Tạm dừng thì thôi quét
  Given hai board đang quét
  When admin tạm dừng một board
  Then vòng quét sau chỉ hỏi GitHub về board kia
  And board tạm dừng vẫn còn trong danh sách, issue và bản dịch của nó vẫn đọc được, quyền xem không đổi
  When khởi động lại app
  Then board vẫn tạm dừng

Scenario: AC-2 Tạm dừng đúng lúc đang quét
  When admin tạm dừng trong lúc app chờ GitHub trả lời về board đó
  Then không ghi gì từ lần quét đó

Scenario: AC-3 Giữ bản dịch đang chờ
  Given board có issue A đang chờ dịch, issue B đang chờ dịch mà còn nằm trên board khác đang quét, issue C có người bấm Dịch ngay
  When admin tạm dừng
  Then A bị giữ: không được dịch, không nằm trong số đang chờ, thời gian chờ hay danh sách đang chờ; B và C vẫn được dịch
  When job đang dịch lúc tạm dừng bị lỗi
  Then không được thử lại cho tới khi quét lại
  When có người bấm Dịch ngay ở A
  Then A được dịch ngay

Scenario: AC-4 Quét lại thì dịch bù
  Given trong lúc tạm dừng có issue mới, có comment mới, có nội dung sửa, có issue mới rồi đóng
  When admin quét lại và vòng quét bù xong
  Then ba thứ đầu được xếp dịch, issue đã đóng thì không
  And bản dịch đang giữ được thả, thời gian chờ tính từ lúc thả
  And board về trạng thái đang quét
  When trong lúc tạm dừng có board khác được thêm, chứa cùng issue mới
  Then issue đó vẫn được dịch bù, dù board kia lấy mốc trước hay chờ cùng vòng, miễn là từ lúc đó chưa ai đụng tới issue (giới hạn: ADR-0088, Hệ quả)

Scenario: AC-5 Không báo dồn
  When các bản dịch bù xong
  Then không có toast nào, không issue nào thành chưa đọc, kể cả issue vừa assign cho người xem
  When vòng quét sau có issue mới
  Then báo như thường

Scenario: AC-6 Dịch bù nhường việc mới
  When hàng đợi có dịch bù và một issue sửa nội dung ở board khác
  Then issue kia được dịch trước

Scenario: AC-7 Quét bù hỏng
  When GitHub lỗi ở vòng quét bù
  Then board vẫn chờ quét bù; vòng sau quét được thì vẫn là dịch bù

Scenario: AC-8 Issue nằm trên hai board
  Given issue nằm trên board P tạm dừng và board Q đang quét
  When issue có comment mới
  Then vẫn được dịch và báo nhờ Q
  When Q coi issue là đóng, còn P lúc tạm dừng coi là mở
  Then issue là đóng; quét lại P mà P vẫn coi là mở thì issue mở lại, comment có trong lúc đó được dịch bù
  When một issue đang bị giữ được đưa thêm vào Q
  Then job của nó được thả ở vòng quét sau của Q, kể cả khi P đã bị bỏ khỏi file cấu hình
  When quét lại P, mà issue vừa có comment mới và người được assign mới Q chưa kịp thấy
  Then vẫn báo như thường

Scenario: AC-9 Chỉ admin
  When member gọi API tạm dừng
  Then 403
  When board không có hoặc đã gỡ
  Then 404 project_not_found
  When thân sai dạng
  Then 400 invalid_input

Scenario: AC-10 Board tạm dừng ở các trang vận hành
  Given board không ai mở 34 ngày
  When admin tạm dừng
  Then board rời danh sách không ai mở, rời Cần xử lý và trang Tốc độ, và có trong danh sách tạm dừng của trang Dữ liệu, kèm ai dừng, từ lúc nào, đang giữ bao nhiêu
  When quét lại
  Then 30 ngày sau ngày bấm mới bị nêu lại

Scenario: AC-11 Trang Tình trạng
  When mọi board đều tạm dừng, và lần quét cuối bị lỗi hoặc đã lâu
  Then không có cảnh báo quét lỗi hay quét trễ
  When còn một board đang quét
  Then cảnh báo như cũ
  When quét lại một board sau khi dừng hết
  Then bỏ qua lần quét cũ, chỉ báo trễ tính từ lúc bấm

Scenario: AC-12 Gỡ board đang tạm dừng
  When gỡ rồi thêm lại
  Then board mới đang quét, không mang trạng thái cũ
  And issue còn thuộc board khác thì bản dịch đang giữ được thả

Scenario: AC-13 Tạm dừng và quét lại từ trang Dữ liệu (phần f)
  When admin bấm Tạm dừng quét ở một board không ai mở, xác nhận
  Then board chuyển sang phần đang tạm dừng, có nút Quét lại và câu nói ai dừng, từ ngày nào
  When bấm Quét lại
  Then thấy đang quét bù, xong thì board rời phần đó

Scenario: AC-14 Trang Project (phần f)
  Then mỗi board nói đang quét, tạm dừng hay đang quét bù, và tạm dừng hay quét lại được tại đó, kể cả board khai trong file cấu hình

Scenario: AC-15 Người xem biết nội dung cũ (phần f)
  When mở Inbox, Backlog của board tạm dừng, hay issue không còn board nào quét
  Then có dòng nói board tạm dừng quét từ ngày nào và nội dung có thể đã cũ
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1, AC-2, AC-4 – AC-8, AC-12 | unit | `apps/app/src/tools/translator/contexts/tracking/application/board-scan.test.ts` | b |
| AC-1, AC-12 | unit | `apps/app/src/tools/translator/contexts/tracking/application/set-board-scan.test.ts` | b |
| AC-3, AC-4, AC-6 | unit | `apps/app/src/tools/translator/contexts/translation/application/hold-jobs-on-board-scan.test.ts` | b |
| AC-10 | unit | `apps/app/src/tools/translator/queries/idle-boards.test.ts` | b |
| AC-11 | unit | `apps/app/src/tools/translator/queries/status.test.ts` | b |
| AC-1, AC-3 – AC-5, AC-9 – AC-11 | unit | `apps/app/src/server/board-scan-api.test.ts` | b |
| AC-13 – AC-15 | e2e | `e2e/specs/018-pause-board-scan.spec.ts` | f |

## Hợp đồng API
Giờ là ISO UTC. Hình chung:

```
Scan = { state: "on" | "paused" | "catching_up", pausedAt: string | null }   // pausedAt khác null ⇔ state khác "on": nội dung của board là của lúc này
```

### `PUT /api/projects/:seq/scan` (mới)
Tool `translator`, mức `write` (chỉ admin). Thân strict `{ "paused": boolean }`. Trả `200 { seq, scan: Scan }`, cả khi không đổi gì. `400 invalid_input`, `404 project_not_found`, `401`, `403`, `415` như mọi route ghi. Trả lời ngay, không đợi quét: quét lại thì `state` là `catching_up`; quét xong app phát tín hiệu đẩy như mọi vòng quét, web tải lại là thấy `on`. Bật lại board đang `catching_up` hay `on` không làm gì.

### Trường thêm vào API đã có

| Route | Thêm |
|---|---|
| `GET /api/admin/data` | `boards.paused: [{ seq, title, owner, number, removable, scan: Scan & { pausedBy: string \| null }, issues, bytes, translations, members }]`: board có `state` khác `on`, tạm dừng lâu nhất trước. `issues`, `bytes`, `translations`, `members` như `boards.idle` |
| `GET /api/projects/manage` | mỗi board có `scan: Scan & { pausedBy: string \| null }`; `pausedBy` là tên admin, `null` khi đang quét hoặc tài khoản không còn |
| `GET /api/issues`, `/api/backlog`, `/api/viewing-project` | mọi chỗ trả thông tin board (`projects[]`, `project`) có `scan: Scan`, không có tên ai dừng |
| `GET /api/issues/:id` | `issue.notScannedSince: string \| null`: không board nào đang quét issue này từ lúc đó; `null` khi đang được quét, hoặc issue đã rời mọi board |
| `GET /api/status` | `poll.projects[].scan: Scan` |
| `GET /api/queue` | `held: number`: số bản dịch giữ lại, không nằm trong `waiting`. Mỗi hàng có thêm `reason: "catch_up"` |

### Để phần `f` lưu ý
- **`reason: "catch_up"` ở trang Hàng đợi:** web hiện không có nhãn cho giá trị này (`queue-labels.ts`, kiểu `QueueReason`). Thêm nhãn, gợi ý "Dịch bù". Chưa có 018f thì chưa ai tạm dừng được từ màn hình nên chưa gặp.
- Hộp xác nhận tạm dừng nên nói: ai đang có quyền vẫn xem được, nội dung đứng ở hôm nay, bản dịch đang chờ được giữ lại, quét lại lúc nào cũng được. Không cần số liệu xem trước; việc này hoàn tác được.
- Hộp hay câu ở nút Quét lại nên nói: app dịch bù mọi thứ đã lỡ, không báo cho ai. Board dừng càng lâu thì càng nhiều lượt dịch; app không biết trước là bao nhiêu.
- `catching_up` thường chỉ vài giây tới vài phút. GitHub đang hỏng thì kéo dài: nói "đang chờ quét lại", dẫn sang trang Tình trạng; đừng hiện vòng xoay mãi. Vẫn cho bấm Tạm dừng.
- Trang Dữ liệu không tự tải lại khi có tín hiệu đẩy (228). Sau khi bấm thì tự tải lại trang một lần; muốn theo dõi quét bù thì đọc `GET /api/projects/manage`, nhẹ hơn nhiều.
- `boards.paused[].translations` là số mục đã dịch trong 30 ngày qua, kể cả trước khi dừng. Ít ý nghĩa với board tạm dừng, nên bỏ.
- Trang Hàng đợi: `held > 0` thì một dòng kiểu "N bản dịch đang giữ, chờ board được quét lại". Số này có thể khác 0 khi không board nào đang tạm dừng (board cấu hình bị bỏ khỏi file lúc tạm dừng), nên đừng dẫn sang danh sách board tạm dừng như thể luôn có.
- Trang issue: `notScannedSince` khác `null` thì nói nội dung có thể đã cũ, kèm nút có sẵn để tải nội dung mới và Dịch ngay. Nội dung chưa dịch của issue bị giữ hiện "chưa dịch", không hiện "Đang chờ dịch".
- Trạng thái đóng của issue ở board tạm dừng cũng là của lúc dừng.
- Thêm board đã có mà đang tạm dừng (wizard 013b) vẫn trả `already_tracked`; muốn nói thêm "đang tạm dừng quét" thì tra `seq` ở danh sách board.
- Dựng e2e: `PUT /api/projects/:seq/scan`, `POST /__test__/github/board`, `POST /__test__/poll`, `POST /__test__/translate`. App fake không tự quét khi bấm Quét lại: phải gọi `/__test__/poll`. Không có route harness mới.
- Đóng story thì cập nhật hướng dẫn tool translator (bảng màn hình).

### Để 230 lưu ý
- **Issue của board tạm dừng:** app không biết nó đã mở lại trên GitHub hay chưa, mà mốc "Đóng từ lúc" (229) vẫn chạy. Cư xử như issue đã rời board: hỏi lại GitHub trước khi dọn, hoặc bỏ qua. Cách nhận ra: không board nào của nó có `projectScanned` và `onBoard` (`TrackingRepository.listBoardsOf`).
- Issue nằm ở board tạm dừng (lúc dừng đang mở) và một board đang quét coi là đóng thì tính là đóng, có mốc, và tới hạn dọn được.
- Quét bù dùng nội dung đã lưu để biết comment nào mới. Issue đã dọn nội dung mà quét bù thấy đổi: 230 phải bảo đảm không coi mọi comment cũ là mới, cùng luật với "mở lại issue đã dọn không được coi là issue mới".
- Job bị giữ có thể trỏ tới nội dung sắp dọn. Issue có job `held` thì đang mở theo app, nên không thuộc diện dọn; issue vừa đóng qua board khác thì worker tự bỏ job lúc thả.
- Lý do `catch_up` dùng lại được khi người dùng bấm Tải lại một issue đã dọn mà không muốn báo cho cả nhóm.

## Tác động domain
- Thuật ngữ mới: Tạm dừng quét, Quét bù, Dịch bù (đổi nghĩa), Job đang giữ. Bỏ: Toast tóm tắt, `ProjectResumed` (chưa từng có code).
- Tracking: `BoardScan` trên `TrackedProject`, use case `SetBoardScan`, event `BoardScanPaused` và `PausedIssuesReleased`; `ContentChanged` có thêm `reason = catch_up`; đóng hiệu lực chỉ tính board đang quét.
- Translation: `TranslationJob.held`, `hold` và `release` của `TranslationJobRepository`.
- Migration `0066-board-scan-pause`: cột mới, không đổi dữ liệu cũ.
- ADR: `docs/architecture/adr/0088-pause-board-scan.md`.

## UI
Canvas epic: artboard `DuLieu` có nút Tạm dừng quét. Phần `f` chốt.

## Hiệu năng
- Cỡ dữ liệu thật và trần: như board đang quét. Dịch bù không có trần: board dừng ba tháng có thể ra vài trăm job, xếp sau mọi việc khác.
- Gọi GitHub: tạm dừng bớt đúng phần của board đó. Vòng quét bù như một vòng quét thường, lấy chi tiết của mọi issue đã đổi trong một lượt; GitHub lỗi giữa chừng thì làm lại cả lượt ở vòng sau.
- Gọi AI: chỉ thứ đã đổi, mỗi issue một lần gọi như thường.
- Vòng quét thường: không thêm truy vấn đáng kể khi không có board tạm dừng; có thì thêm một lần đọc board của các issue trong lần quét.
- Bấm Tạm dừng hay Quét lại: một request, trả lời ngay.

## Ngoài phạm vi
- Tự tạm dừng board không ai mở: epic chốt app chỉ gợi ý.
- Hẹn giờ quét lại; quét lại mà bỏ qua phần đã lỡ.
- Dừng theo dõi từng issue (019), chu kỳ quét riêng từng board (014).
- Người có board nhưng không phải admin tự tạm dừng.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Migration 0066, `BoardScan`, `SetBoardScan`, vòng quét bỏ qua board tạm dừng.
2. Giữ và thả job, lý do `catch_up`.
3. Quét bù, đóng hiệu lực theo board đang quét.
4. Trang Dữ liệu, Cần xử lý, Tốc độ, Tình trạng, Hàng đợi, issue, danh sách board.
5. Route, lắp ở `composition-root.ts`, docs, ADR.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2027-01-01 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 15 AC, phần b giữ AC-1 – AC-12. Gộp hai câu lệch nhau: roadmap cũ muốn một toast tóm tắt, epic chốt không báo dồn; chọn không toast nào |
| 1b Giải pháp | 2027-01-01 | Chọn: giữ job bằng một cờ trên job, và một lý do dịch `catch_up` đi suốt từ lúc quét tới lúc báo. Phương án đã loại ở ADR-0088. Nhờ người review độc lập soát giải pháp ở bước 6 |
| 4, 5 Code | 2027-01-01 | Viết code rồi test theo AC-1 – AC-12, migration `0066`. `pnpm typecheck` sạch, test sau khi sửa theo review: 11149 passed, 2 skipped (chạy ba shard song song; hai test của `run-github-check` quá giờ vì máy bận, chạy riêng file đó 80 passed), `pnpm e2e:lock:check` và `pnpm migrations:check` OK. Chưa chạy trên máy thật với GitHub thật |
| 6 Review | 2027-01-01 | Độc lập: người review ở ngữ cảnh riêng, kiêm soát giải pháp, dựng ca thật và phá thử code ở 8 chỗ. Giải pháp giữ nguyên. 1 must-fix (quét bù làm mất thông báo của issue mà board khác vẫn quét nhưng chưa kịp thấy), 3 should-fix (hai đường gỡ board để job giữ mãi; mở issue bằng URL không thả job khi nội dung không đổi), 5 nit; đã sửa hết, mỗi lỗi hành vi có test. Khác đề xuất: vòng thường không báo thả cho mọi issue mà chỉ cho issue còn hàng ở một board không quét |
| 5 Verify | 2027-01-01 | CI PR #62 ở `67f23428`: checks, e2e 1–3, verify đều xanh |
| 6 Review | 2027-01-01 | Độc lập: lần hai, người khác, chỉ soát bản sửa `926316cb`, dựng ca trên SQLite thật và phá thử 21 chỗ. 1 must-fix do chính bản sửa gây ra (xếp board quét bù xuống cuối làm board chưa lấy mốc chạy trước, issue mới mất phần dịch bù), 3 should-fix (thả sớm job của issue chỉ còn ở board tạm dừng khác; tự mở issue của board cấu hình đã bỏ khỏi file không thả job; issue mới mất dịch bù khi một board thêm lúc tạm dừng đã lấy mốc), 5 nit; đã sửa hết, có test, phá thử 10 chỗ đều đỏ |
| 6 Review | 2027-01-01 | Độc lập: lần ba, người khác nữa, chỉ soát `88b94c4d`, chạy 21 ca trên bản sửa và bản trước để so. APPROVE, không must-fix; 1 should-fix và 2 nit là giới hạn còn lại của dịch bù khi có board thêm vào lúc tạm dừng, ghi vào ADR-0088 "Hệ quả" theo đề xuất, không thêm luật |
| User duyệt | 2027-01-01 | User giữ cả 10 điểm tự quyết ("Giữ cả mười"). Danh sách ở file chiến dịch |
