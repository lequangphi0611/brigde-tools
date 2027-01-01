# 228 — Trang Dữ liệu

- Trạng thái: in-progress
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`), Tracking và Translation của translator (board nào được mở, board đang tốn gì)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 3). Phần `b` (server) xong trước, phần `f` (màn hình, và web báo board nào được mở) làm sau.

## User story
Là admin, tôi muốn biết loại dữ liệu nào đang chiếm chỗ, app phình nhanh cỡ nào, và board nào app vẫn quét và dịch mà không ai mở, để quyết định có cần dọn không và dọn cái gì trước.

## Hành trình
**Admin:** mở khu Vận hành, trang Dữ liệu → câu đầu trang nói app đang lưu bao nhiêu và có phải lo không → xem tăng bao nhiêu mỗi tháng, loại nào chiếm nhiều nhất → thấy board không ai mở: lần mở cuối, đang giữ bao nhiêu chữ, tháng qua tốn bao nhiêu lượt dịch, ai đang có quyền xem → tạm dừng quét (018) hoặc gỡ. Không vào trang này thì trang Cần xử lý vẫn nhắc ở nhóm Để biết.

## Luật
"Hôm nay" và mọi ngày theo giờ VN. Số của máy trễ tối đa 5 phút (222); cỡ từng loại đọc ngay lúc mở trang.

**Loại dữ liệu.** Mỗi bảng (kèm chỉ mục của nó) thuộc đúng một loại:

| Loại | Gồm | 230, 231 có dọn không |
|---|---|---|
| `issue_content` | nội dung gốc của issue và comment | có |
| `issue_translation` | bản dịch đang hiện của issue | có |
| `translation_cache` | bộ đệm bản dịch | có (231) |
| `issue_list` | danh sách board, issue, trạng thái, dấu đã đọc, Ghim, Quan tâm | không |
| `personal` | Todo, Worklog Assistant và bộ rule, memo Slack | không bao giờ |
| `metrics` | số đo vận hành (220–222) | tự xoá theo hạn riêng |
| `other` | tài khoản, cài đặt, tin nhắn, hàng đợi, thông báo | không |
| `free` | chỗ trống trong file, app dùng lại cho dữ liệu mới | |

- Tổng các loại bằng đúng cỡ `app.db`. Xoá dữ liệu thì phần đó chuyển sang `free`, file không nhỏ lại: dọn xong mà cỡ file đứng yên là đúng.
- Node cũ hơn 22.16 không đo được từng loại: trang chỉ có tổng.

**Tốc độ tăng** lấy từ cỡ DB mỗi ngày (222) trong 30 ngày gần nhất: so trung vị của ba ngày đầu với trung vị của ba ngày cuối, quy ra 30 ngày. Lấy trung vị vì file ghi tạm của SQLite làm số của một ngày nhảy vài MB. Cần số đo trải ít nhất 14 ngày và có từ 6 ngày, và hai ngày đem so cách nhau ít nhất 11 ngày (app tắt lâu ngay sau ngày đo đầu thì phải chờ thêm); chưa đủ thì chưa nói.

**Còn đủ chỗ bao lâu** = (ổ đĩa còn trống − 5 GB) chia cho mức tăng mỗi tháng của DB **và của các bản sao lưu**: mỗi bản sao lưu to bằng DB, nên DB thêm 1 MB mà giữ 11 bản thì ổ đĩa mất 12 MB. 5 GB là mốc trang Cần xử lý bắt đầu nhắc (227). DB không tăng, chưa biết tốc độ hay chưa đọc được ổ đĩa thì không có số này. **Cần lo** khi ổ đĩa đã dưới 5 GB, hoặc còn dưới 12 tháng.

**Board được mở** khi có người, kể cả admin, mở Inbox hay Backlog của board đó, hoặc mở một issue nằm trên board đó, lúc tab đang hiện (cùng nghĩa "lượt mở" của 220).
- Web báo, server kiểm người đó có được xem board không. App **chỉ lưu board nào có người mở trong ngày nào**, không lưu ai, không lưu giờ, không lưu issue (ADR-0086). Giữ 365 ngày.
- Issue nằm trên nhiều board thì mọi board người đó xem được đều tính là được mở: app không biết họ vào từ board nào, và tính dư thì chỉ bỏ sót một gợi ý.
- Trang Hàng đợi, Tình trạng, Project, chuông thông báo không phải là mở board.

**Board không ai mở** = đang được theo dõi, đã quét xong lần đầu, và từ 30 ngày trở lên không ai mở. Đếm từ ngày muộn nhất trong ba ngày: lần mở cuối, ngày quét lần đầu (board mới thêm, hoặc gỡ rồi thêm lại), ngày app bắt đầu đếm. Nên 30 ngày đầu sau khi deploy chưa board nào bị nêu. 30 ngày là số cố định.

**Board đang tốn gì** chỉ tính issue **không nằm trên board nào khác đang theo dõi**, vì dừng quét hay gỡ board này thì chỉ bớt được phần đó (cùng cách tính với hộp gỡ board, 120a): số issue, cỡ chữ của nội dung và bản dịch, số mục (tiêu đề, nội dung, comment) AI đã dịch trong 30 ngày qua. Issue đã rời board khác nhưng board đó vẫn đang theo dõi thì vẫn tính là còn nằm ở đó, như 120a; số job đang chờ ở trang Tốc độ thì chỉ xét board issue đang nằm. Cỡ chữ nhỏ hơn chỗ thật trên ổ đĩa một ít.

**Trang Cần xử lý (227)** có thêm một dòng "board không ai mở", mức **để biết**: app chỉ gợi ý, và admin có thể cố ý giữ board đó, nên không được để số ở menu kẹt mãi.

**Trang Tốc độ (226)** biết bao nhiêu job đang chờ dịch là của board không ai mở. Chốt câu còn treo từ 226 ("6 trong 9 issue là của board không ai mở"): làm được từ story này. Issue còn nằm trên một board có người mở thì không tính.

## Acceptance criteria

```gherkin
Scenario: AC-1 Loại nào chiếm chỗ
  Then thấy cỡ của từng loại, loại lớn trước, chỗ trống ở cuối, cộng lại bằng cỡ app.db
  And mọi bảng của app đều được xếp loại; thêm bảng mới mà quên xếp thì test đỏ
  When xoá nhiều nội dung issue
  Then cỡ nội dung giảm, chỗ trống tăng, tổng không đổi
  When Node không đo được từng loại
  Then vẫn có tổng, phần từng loại để trống

Scenario: AC-2 Tốc độ tăng
  Given cỡ DB từng ngày trong 30 ngày, từ 10 MB lên 39 MB, mỗi ngày 1 MB
  Then tăng 30 MB mỗi 30 ngày
  When một ngày ở đầu hay cuối khoảng nhảy vọt vì file ghi tạm
  Then tốc độ gần như không đổi
  When số đo mới trải 13 ngày, hoặc chỉ có 5 ngày có số
  Then chưa nói tốc độ
  When đo một ngày, app tắt 11 ngày, rồi đo năm ngày liền
  Then chưa nói tốc độ
  When DB nhỏ đi
  Then tốc độ là số âm

Scenario: AC-3 Ổ đĩa còn đủ bao lâu
  Given ổ đĩa còn 35 GB, DB tăng 250 MB mỗi tháng, có 11 bản sao lưu
  Then còn 10 tháng, cần lo
  When DB tăng 30 MB mỗi tháng
  Then còn 85 tháng, chưa cần lo
  When ổ đĩa đã dưới 5 GB
  Then còn 0 tháng, cần lo, dù chưa biết tốc độ tăng
  When DB không tăng, hoặc chưa đọc được ổ đĩa
  Then không có số tháng, chưa cần lo

Scenario: AC-4 Ghi board được mở
  When web báo một người mở board đang xem của họ, mở một board theo số, hoặc mở một issue
  Then board đó, hay mọi board đang theo dõi có issue đó mà họ xem được, có dấu "có người mở" của hôm nay
  And lượt mở translator của họ vẫn đếm như 220
  When nhiều người mở nhiều lần trong ngày
  Then vẫn một dấu, không có tên ai, không có giờ
  When có dấu đầu tiên của một board trong ngày mới
  Then dấu cũ hơn 365 ngày bị xoá

Scenario: AC-5 Báo mở mà không ghi gì
  When board ngoài phạm vi của họ, đã gỡ, không có thật, hoặc issue lạ hay đã rời board
  Then 200 như thường, không có dấu nào, không lộ board có thật hay không
  When báo board cho tool không có board, số board không hợp lệ, issue quá dài
  Then 400 invalid_input, không ghi gì
  When không ghi được dấu
  Then vẫn 200, log có một dòng cho cả chuỗi hỏng, không tên người

Scenario: AC-6 Board không ai mở
  Given app đã đếm từ 40 ngày trước
  When board mở lần cuối 34 ngày trước
  Then board có trong danh sách, 34 ngày
  When mở lần cuối 29 ngày trước
  Then không có; sang ngày thứ 30 thì có
  When chưa ai mở lần nào từ khi đếm
  Then có, không có ngày mở cuối, 40 ngày
  When board mới quét lần đầu 10 ngày trước, kể cả gỡ rồi thêm lại
  Then không có
  When app mới đếm được 20 ngày, hoặc chưa đếm được gì
  Then danh sách trống, và biết đếm từ ngày nào
  When board đã gỡ
  Then không có

Scenario: AC-7 Board đang tốn gì
  Given board không ai mở có 5 issue, 2 issue còn nằm trên board khác đang theo dõi
  Then thấy 3 issue, cỡ chữ của 3 issue đó, số mục AI dịch trong 30 ngày, tên member có quyền xem
  And biết board khai trong file cấu hình thì không gỡ được từ app

Scenario: AC-8 Trang Cần xử lý
  When có board không ai mở
  Then có một dòng mức để biết, kèm các board và số ngày; số ở menu không đổi
  When không có
  Then không có dòng đó

Scenario: AC-9 Hàng đợi của board không ai mở
  Given 9 job đang chờ, 6 job của issue chỉ nằm trên board không ai mở
  Then trang Tốc độ biết 6 job là của board đó
  When issue còn nằm trên một board có người mở
  Then không tính

Scenario: AC-10 Chỉ admin
  When member đọc trang
  Then 403
  When chưa đăng nhập
  Then 401

Scenario: AC-11 Trang Dữ liệu (phần f)
  When admin mở trang
  Then câu đầu trang nói app đang lưu bao nhiêu và có cần lo không, tăng bao nhiêu mỗi tháng
  And thấy từng loại dữ liệu, và bảng board không ai mở hoặc câu nói vì sao chưa có

Scenario: AC-12 Web báo board nào được mở (phần f)
  When người dùng mở Inbox, Backlog, hay một issue lúc tab đang hiện
  Then board tương ứng có dấu hôm nay, không thêm request nào so với 220
  When mở Hàng đợi hay Tình trạng
  Then không board nào có dấu

Scenario: AC-13 Gỡ board từ trang (phần f)
  When admin bấm Gỡ board
  Then hộp xác nhận nói số issue sẽ xoá và tên người mất quyền; gỡ xong board biến khỏi danh sách

Scenario: AC-14 Nhắc ở hai trang khác (phần f)
  When có board không ai mở
  Then trang Cần xử lý có dòng dẫn sang trang Dữ liệu
  And trang Tốc độ nói bao nhiêu bản dịch đang chờ là của board đó
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 | unit | `apps/app/src/shared/infrastructure/sqlite/sqlite-storage-sizes.test.ts`, `apps/app/src/server/data-catalog.test.ts`, `apps/app/src/contexts/monitoring/application/data-overview.test.ts` | b |
| AC-2, AC-3 | unit | `apps/app/src/contexts/monitoring/domain/data-growth.test.ts`, `apps/app/src/contexts/monitoring/application/data-overview.test.ts` | b |
| AC-4, AC-5 | unit | `apps/app/src/tools/translator/contexts/tracking/application/record-board-open.test.ts`, `apps/app/src/server/monitoring/data-overview-api.test.ts` | b |
| AC-6, AC-7, AC-9 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/board-idle.test.ts`, `apps/app/src/tools/translator/queries/idle-boards.test.ts` | b |
| AC-8 | unit | `apps/app/src/contexts/monitoring/application/attention.test.ts` | b |
| AC-7 – AC-10 | unit | `apps/app/src/server/monitoring/data-overview-api.test.ts` | b |
| AC-11 – AC-14 | e2e | `e2e/specs/228-data-page.spec.ts` | f |

## Hợp đồng API
Giờ là ISO UTC, ngày là ngày VN `YYYY-MM-DD`, dung lượng là byte.

### `GET /api/admin/data` (mới)
Tool `admin`, `Cache-Control: no-store`. 401, 403 như mọi route `admin`.

```
DataOverview = {
  today: "YYYY-MM-DD",
  totalBytes: number,                       // cỡ app.db lúc này, không gồm file ghi tạm
  kinds: [{ kind, bytes }] | null,          // đủ 8 loại, lớn trước, `free` luôn ở cuối; cộng lại = totalBytes. null: Node không đo được
  growth: {                                 // null: chưa đủ số đo
    from, to: "YYYY-MM-DD",                 // hai ngày đem so
    bytes: number,                          // tăng bao nhiêu giữa hai ngày đó; âm khi nhỏ đi
    perMonthBytes: number                   // quy ra 30 ngày
  } | null,
  disk: { freeBytes, totalBytes: number | null } | null,      // null: chưa đọc được
  backups: { files: number, bytes: number } | null,           // mọi file trong thư mục sao lưu; null: không đọc được
  monthsLeft: number | null,                // tròn xuống; xem mục Luật
  tight: boolean,                           // cần lo
  boards: {
    countedSince: "YYYY-MM-DD" | null,      // app đếm việc mở board từ ngày này; null: chưa có ai mở board nào từ bản này
    idleAfterDays: 30,
    idle: [{                                // lâu không mở nhất trước
      seq, title: string | null, owner, number,
      removable: boolean,                   // false: board khai trong config.json, gỡ ở đó
      lastOpenedOn: "YYYY-MM-DD" | null,    // null: không ai mở từ khi đếm, hoặc từ khi thêm board
      idleDays: number,
      issues: number,                       // chỉ issue không nằm trên board khác đang theo dõi
      bytes: number,                        // cỡ chữ nội dung và bản dịch của các issue đó
      translations: number,                 // số mục AI dịch trong 30 ngày qua, của các issue đó
      members: string[]                     // tên member có quyền xem, kể cả tài khoản khoá; không gồm admin
    }]
  }
}
```

### `POST /api/usage` (220, thêm hai trường không bắt buộc)
`{ "tool": "translator", "board"?: "viewing" | <seq>, "issue"?: "<id issue>" }`, chỉ hợp lệ khi `tool` có board (`SCOPED_TOOLS`). `board: "viewing"` là board đang xem của người gọi, server tự tra. `issue` tối đa 150 ký tự; trần thân vẫn 256 byte. Trả lời không đổi: `200 { ok: true }` cả khi không ghi gì.

### `GET /api/admin/attention` (227, thêm một loại việc)
`{ id: "idle_board", kind: "idle_board", level: "info", idleAfterDays: 30, boards: [{ seq, title, owner, number, lastOpenedOn, idleDays }] }`, đứng cuối danh sách.

### `GET /api/admin/speed` (226, thêm một trường)
`queue.idleBoards: [{ seq, title, idleDays, waiting }]`: trong `queue.waiting`, số job của issue mà mọi board đang theo dõi của nó đều không ai mở. Mỗi job tính cho một board. Rỗng khi không có.

### Để phần `f` lưu ý
- **Web phải báo board thì số liệu mới bắt đầu**, và 30 ngày sau đó mới nêu được board đầu tiên. Nơi sửa: `apps/app/web/src/app/usage/` (`screenOf`, `sendUsage`), vẫn một request mỗi lượt mở. Inbox `/` và `/backlog`: `board` = `?project=` nếu có, không thì `"viewing"`. `/issues/$id`, và `?issue=` ở màn không phải Inbox hay Backlog (vd `/queue`): gửi `issue`. `/queue`, `/status`, `/projects`, `/projects/new`, `/onboarding` không có issue: không gửi gì thêm. Inbox và Backlog đang mở khung đọc (`?issue=`): gửi **cả** `board` và `issue`, vì khung đọc có thể đang hiện issue của board khác (dán URL vào ô tìm, bấm issue cha hoặc con). `issue` dài hơn 150 ký tự thì bỏ trường đó: server trả 400 thì mất luôn lượt mở của 220 (`issueParam` của web cho tới 200).
- Đổi board ở ô project trên sidebar mà đường dẫn không đổi (Inbox sang Inbox của board khác): `tracker.ts` hiện không coi là lượt mới. Phải báo board mới, mà không được làm tăng lượt mở của 220 đã khoá ở e2e: cách làm do phần `f` chọn, cần đổi hợp đồng thì báo lại.
- Trang đặt ở `apps/app/web/src/app/operations/data/`, đường `/admin/data`, mục menu giữa Tốc độ và Nhắn tin (e2e 224–227 khoá danh sách này). Thêm vào `ROUTE_USAGE` với `null`.
- Canvas gộp năm loại; API có tám. Gợi ý: gộp `issue_list`, `metrics`, `other` vào "Khác", tách `free` thành "Chỗ trống trong file". Nói rõ `free` không phải rác cần dọn.
- Câu đầu trang theo `tight`. `growth: null` thì nói cần số đo của ít nhất 14 ngày, đừng nói "không tăng". Dự tính một năm = `totalBytes + 12 × perMonthBytes`. `totalBytes` lệch vài MB so với cỡ DB ở nơi khác vì không gồm file ghi tạm.
- `tight` mà `growth` là `null`: ổ đĩa đã gần đầy, không phải do app phình. Dẫn theo số ổ đĩa.
- Bảng board trống có ba lý do khác nhau: `countedSince` là `null` (chưa bắt đầu đếm), đếm chưa đủ 30 ngày (nói ngày sẽ đủ), và mọi board đều có người mở.
- `lastOpenedOn: null` thì nói "Chưa ai mở từ <today − idleDays>", không nói "chưa từng mở".
- "Lượt dịch mỗi tuần" của canvas: đổi thành số mục đã dịch trong 30 ngày qua. Đừng quy ra lượt mỗi tuần: một mục dịch lại nhiều lần chỉ đếm một.
- Gỡ board dùng `GET /api/projects/:seq/removal` và `DELETE /api/projects/:seq` có sẵn (120a). `removable: false` thì không có nút, nói gỡ trong file cấu hình. `members` đủ cho câu "ai mất quyền xem".
- Nút Tạm dừng quét là của 018. Khối Tự dọn dữ liệu cũ trên canvas là của 230: đừng dựng trước.
- Admin tự mở board để xem nó là gì thì board hết bị coi là không ai mở, từ 30 ngày sau mới nêu lại. Nên nói điều này ở trang.
- Dòng `idle_board` ở Cần xử lý: bản web hiện tại bỏ qua loại lạ nên không vỡ. Đích là `/admin/data`.
- `queue.idleBoards` chỉ đáng nói khi `queue.over`.
- Trang không có tín hiệu đẩy: tải lại khi mở trang, **không** tự tải lại khi quay lại tab, vì mỗi lần tải phải đọc cả file DB và app đứng trong lúc đó.
- Dựng e2e: `POST /api/usage` với đồng hồ của harness lùi về trước là ra board không ai mở; `POST /__test__/speed` với `machine[].dbBytes` ra tốc độ tăng. Không có route harness mới. App fake không có thư mục sao lưu nên `backups` là `null`.

### Để 018 lưu ý
- Board đang tạm dừng quét phải ra khỏi `boards.idle`, dòng `idle_board` và `queue.idleBoards`: nó không còn tốn gì. Chỗ lọc duy nhất: `IdleBoardsQuery` (`apps/app/src/tools/translator/queries/idle-boards.ts`).
- Quét lại thì nên đếm 30 ngày lại từ đầu, nếu không board vừa bật lại bị nêu ngay. Luật đếm từ ngày nào nằm ở `apps/app/src/tools/translator/contexts/tracking/domain/board-idle.ts`.
- Vẫn ghi dấu "có người mở" cho board đang tạm dừng: dữ liệu còn đó và người ta vẫn xem.

### Để 230, 231 lưu ý
- Cỡ của nhóm issue sắp dọn: `TrackingRepository.contentBytesOf` và `TranslationJobRepository.translationFootprint`, nhận danh sách id. Là cỡ chữ, hơi nhỏ hơn chỗ thật trên đĩa.
- Dọn xong thì `issue_content`, `issue_translation`, `translation_cache` giảm, `free` tăng, `totalBytes` đứng yên. Muốn file nhỏ lại thì phải `VACUUM` lúc app dừng; epic chỉ đòi "ngừng tăng đều" (M-3).
- `issue_list` giữ nguyên sau khi dọn, vì hàng issue, tiêu đề và link vẫn còn.
- Bảng mới phải khai loại ở `apps/app/src/server/data-catalog.ts`.

## Tác động domain
- Thuật ngữ mới: Loại dữ liệu, Tốc độ tăng dữ liệu, Board được mở, Board không ai mở (`docs/domain/ubiquitous-language.md`).
- Tracking: port mới `BoardOpenLog`, use case `RecordBoardOpen`, luật `boardIdleness`. Bảng `project_open_day`, migration `0065-project-open-day`. Không event.
- Port mới: `StorageSizes` (`apps/app/src/shared/ports/storage-sizes.port.ts`), `BackupFiles` và `IdleBoards` của Số đo vận hành. Port đổi: `TranslateQueue` thêm `idleBoards`; `TrackingRepository`, `TranslationJobRepository` thêm phương thức đọc.
- ADR: bổ sung 228 trong `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Canvas epic: artboard `DuLieu`. Phần `f` chốt.

## Hiệu năng
- Cỡ dữ liệu: đo từng loại phải đọc mọi trang của `app.db`. Đo trên máy cloud, file đã nằm trong bộ nhớ đệm: 32 MB mất 5 ms, 315 MB mất 48 ms, 1 GB mất 150 ms. App đứng trong lúc đó, chỉ khi admin mở trang. Lần đọc đầu chậm hơn: 1,2 GB mất khoảng 0,7 giây (người review đo trên máy cloud). Chưa đo trên máy thật.
- Cỡ chữ của board: chỉ tính cho board không ai mở, không nạp chữ vào RAM. Xếp issue theo board một lượt (`removalPlan`), không dò lại cả danh sách cho từng issue.
- Mở màn phát bao nhiêu request: báo mở board nằm trong request đã có của 220. Mỗi lượt mở thêm một transaction nhỏ. Tối đa một hàng mỗi board mỗi ngày: 20 board là khoảng 7.300 hàng một năm.
- Trang Cần xử lý và số ở menu đọc thêm danh sách board và ngày mở cuối, không đọc cỡ dữ liệu.
- Gọi AI: không. Gọi hệ ngoài: không.

## Ngoài phạm vi
- Tốc độ tăng của từng loại: cần ghi cỡ từng loại mỗi ngày. Chỉ có tốc độ của cả DB.
- Cỡ của file log và các bản phát hành cũ.
- Tạm dừng quét (018), dọn nội dung và bộ đệm (230, 231).
- Chỉnh mốc 30 ngày trên màn hình.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Migration 0065, `BoardOpenLog`, `RecordBoardOpen`, thêm trường cho `POST /api/usage`.
2. `boardIdleness`, `IdleBoardsQuery`, phương thức đọc cỡ chữ và job đang chờ.
3. `StorageSizes`, danh mục loại dữ liệu, `BackupFiles`, luật tốc độ tăng, `GetDataOverview`, route.
4. Dòng ở trang Cần xử lý, trường ở trang Tốc độ.
5. Lắp ở `composition-root.ts`, docs, ADR.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2027-01-01 | Phiên duet, orchestrator tự viết spec (không giao `analyst`), đối chiếu artboard Dữ liệu của canvas epic. GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 14 AC, phần b giữ AC-1 – AC-10 |
| 1b Giải pháp | 2027-01-01 | Chọn: web báo board trong tín hiệu dùng có sẵn, server chỉ lưu (board, ngày); cỡ từng loại đọc từ `dbstat` lúc mở trang. Đã loại: đoán từ `GET` hay dấu đã đọc, bảng cỡ từng loại mỗi ngày. Ghi ở ADR-0086 "Bổ sung 228". Hỏi người review độc lập ở bước 6 |
| 4, 5 Code | 2027-01-01 | Test trước theo AC-1 – AC-10, rồi code. `pnpm typecheck` sạch, `pnpm test` 11096 passed, 2 skipped, `pnpm e2e:lock:check` và `pnpm migrations:check` OK. Chưa chạy trên máy thật, chưa đo `dbstat` với ổ đĩa nguội |
| 6 Review | 2027-01-01 | Người review độc lập (kiêm soát giải pháp): giải pháp ổn, không must-fix, 3 should-fix, 6 nit; đã sửa hết. Đáng nhớ: `removalPlan` chậm theo bình phương số issue (20.000 issue mất 1,5 giây, nay 6 ms; dùng chung với gỡ board 120a, kết quả không đổi); tốc độ tăng có thể bị thổi lên khi app tắt lâu ngay sau ngày đo đầu; phần `f` phải gửi cả `board` và `issue` khi mở khung đọc |
| 5 Verify | 2027-01-01 | CI PR #62 ở `2c613946`: checks, e2e 1–3, verify đều xanh |
| User duyệt | 2027-01-01 | User giữ cả 9 điểm tự quyết ("Giữ cả chín"), gồm việc admin mở cũng tính là board có người mở. Danh sách ở file chiến dịch |
