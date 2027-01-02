# 226 — Trang Tốc độ và khối Máy chủ

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau.

## User story
Là admin, khi có người kêu chậm hoặc khi tôi sắp mời thêm người, tôi muốn biết chỗ nghẽn là app, hệ ngoài hay hàng đợi dịch, và máy đã nặng lên bao nhiêu, để sửa đúng chỗ và biết có mời thêm được không.

## Hành trình
**Admin:** mở khu Vận hành, trang Tốc độ → câu đầu trang nói chỗ nào đang nghẽn → xem khối Máy chủ: số người dùng, CPU, RAM, ổ đĩa của tuần này cạnh tuần của 30 ngày trước → xem từng chỗ (Jira, hàng đợi dịch, app) có vượt ngưỡng không, và 7 ngày qua ra sao → app chậm thì xem route nào chậm nhiều nhất; Jira hỏng thì bấm "Báo N người". Thấy ngưỡng quá nhạy hay quá lỏng thì chỉnh ngay trên trang.

## Luật
"Hôm nay" và "7 ngày" (hôm nay và 6 ngày trước) theo ngày giờ VN. Số đo lấy từ 222, trễ tối đa 5 phút.

**Bốn ngưỡng**, chung cho mọi admin. Đổi ngưỡng thì các ngày cũ cũng tính lại theo ngưỡng mới.

| Ngưỡng | Mặc định | Cho phép |
|---|---|---|
| `slowMs`: request chậm hơn chừng này là chậm | 2 giây | một trong 1, 2, 3, 5, 10 giây |
| `slowPercent`: app nghẽn khi quá chừng này request bị chậm | 5% | số nguyên 1–50 |
| `failedPercent`: hệ ngoài nghẽn khi quá chừng này lần gọi hỏng trong một giờ | 5% | số nguyên 1–50 |
| `waitMinutes`: hàng đợi dịch nghẽn khi có job chờ quá chừng này | 15 phút | số nguyên 5–240 |

"Quá" là lớn hơn hẳn: đúng 5% thì chưa vượt.

**App** tính theo ngày: số request chậm chia tổng số request, đã trừ lúc chờ hệ ngoài (222). Vượt ngưỡng khi quá tỷ lệ **và có từ 10 request chậm**, để vài request đầu ngày không báo động. Request web tự hỏi lại rất nhiều và rất nhanh nên tỷ lệ chung luôn thấp; vì vậy trang kèm **route chậm nhiều nhất** trong 7 ngày, và mỗi route tự xét theo cùng ngưỡng (từ 10 lần chậm trong 7 ngày). Kèm lần **app đứng** lâu nhất của từng ngày và số nhịp 5 phút có lần đứng dài hơn mốc chậm, vì lúc đó route không tự thấy mình phải chờ.

**Hệ ngoài** (GitHub, Jira, Slack, AI) tính theo giờ: số lần hỏng chia tổng số lần gọi. Bị bảo gọi chậm lại không phải là hỏng.
- **Lúc này** là giờ đang chạy, nếu riêng nó đã vượt ngưỡng, hoặc có từ 3 lần và từ nửa số lần gọi không được, tính cả bị bảo gọi chậm lại (227); không thì cộng thêm giờ tròn liền trước. Chỉ lấy giờ đang chạy thì lúc 17:01 chưa có gì để nói; luôn cộng cả hai thì giờ trước chạy tốt sẽ che một sự cố vừa bắt đầu.
- Vượt ngưỡng khi quá tỷ lệ **và có từ 3 lần hỏng**: GitHub chỉ được gọi mỗi lượt quét, một lần hỏng đã là vài chục phần trăm.
- Số của một ngày là **giờ tệ nhất** của ngày đó, xét các giờ có từ 3 lần hỏng. Lấy trung bình cả ngày thì một giờ Jira hỏng hẳn sẽ chìm mất. Cả ngày cũng được xét như một khoảng, để hệ được gọi thưa (không giờ nào đủ 3 lần) vẫn có số. Hôm nay còn xét thêm khoảng "lúc này", để biểu đồ không nói khác tình trạng.
- Người bị ảnh hưởng lấy từ sự cố đang diễn ra của trang Lỗi (225), không tính lại ở đây.
- **Cần để ý** khi vượt ngưỡng **hoặc** đang có sự cố: hệ được gọi thưa hỏng hẳn thì chưa đủ 3 lần hỏng để vượt, nhưng sổ lỗi đã thấy.

**Hàng đợi dịch** tính theo job chạy được mà chưa tới lượt. Vượt ngưỡng khi **ngay lúc này** có job chờ quá mốc. Số của một ngày là lần chờ lâu nhất. Hàng đợi đang tạm dừng thì không tính là nghẽn. Job hẹn giờ thử lại không phải là đang chờ, đếm riêng; job đã hỏng hẳn cũng vậy. Hai số đó phải có, vì lúc AI hỏng thì job rời hàng chờ và hàng đợi trông như trống.

**Máy chủ** so hai khoảng 7 ngày, mỗi khoảng lấy **ngày cao nhất**:
- **Tuần này:** hôm nay và 6 ngày trước.
- **Trước đó:** 7 ngày, bắt đầu từ 36 ngày trước, tức là kết thúc 30 ngày trước. Chưa có số đo từ lâu thế thì bắt đầu từ ngày đầu tiên có số đo của máy. Máy tắt vài ngày trong khoảng thì khoảng vẫn giữ nguyên. Chồng lên tuần này thì chưa so được: cần ít nhất 14 ngày số đo.
- Không so một ngày với một ngày như bản phác thảo: sáng nay mới có vài người, và 30 ngày trước có thể là Chủ nhật.
- Số người dùng là số người khác nhau có lượt dùng trong một ngày (220), không phải số tài khoản. Ổ đĩa còn trống, tổng RAM và tổng ổ đĩa lấy lần đọc mới nhất của khoảng: app chuyển máy thì hai khoảng có hai giới hạn khác nhau.
- CPU có thêm **mức thường gặp**: trung vị của đỉnh từng ngày. Đỉnh cả tuần chỉ cần một lần quét virus là chạm trần.
- Kèm số ngày thật sự có số đo của máy trong khoảng: app tắt cả tuần nghỉ lễ thì khoảng đó không nên đem so.

## Acceptance criteria

```gherkin
Scenario: AC-1 App
  Given hôm nay có 1.000 request, 60 request chậm hơn 2 giây
  Then app vượt ngưỡng, 6%
  When chỉ 50 request chậm
  Then đúng 5%, chưa vượt
  When mới có 20 request mà 9 request chậm
  Then chưa vượt
  When admin đổi mốc chậm thành 5 giây
  Then mọi ngày trong 7 ngày tính lại theo số request chậm hơn 5 giây

Scenario: AC-2 Route chậm nhiều nhất
  Then có tối đa 10 route có request chậm trong 7 ngày, nhiều lần chậm nhất trước, kèm số lần, tỷ lệ, trung bình, lâu nhất
  And route có từ 10 lần chậm và quá 5% thì tự nó vượt ngưỡng, dù app chưa vượt
  And không có số theo giờ hay theo ngày của từng route
  And route không có request chậm nào thì không có trong danh sách

Scenario: AC-3 Hệ ngoài lúc này
  Given lúc 17:20 VN
  When từ 16:00 Jira được gọi 100 lần, hỏng 9
  Then Jira vượt ngưỡng, 9%
  When chỉ được gọi 4 lần, hỏng 2
  Then chưa vượt
  When 20 lần bị bảo gọi chậm lại, không lần nào hỏng
  Then chưa vượt, số bị bảo chậm lại vẫn thấy được
  When giờ 16 gọi được 300 lần đều tốt, từ 17:00 hỏng cả 12 lần
  Then Jira vượt ngưỡng, 100%, tính từ 17:00
  When 18:01 không còn lần hỏng nào từ 17:00
  Then Jira hết vượt ngưỡng

Scenario: AC-4 Hệ ngoài theo ngày
  Given hôm qua Jira hỏng 30 trong 40 lần lúc 9 giờ, cả ngày được gọi 2.000 lần
  Then ngày hôm qua của Jira là 75%, lúc 9 giờ, vượt ngưỡng
  When GitHub chỉ được quét mỗi giờ một lần và hỏng cả 24 lần
  Then ngày đó là 100%, vượt ngưỡng, không có giờ tệ nhất
  When cả ngày chỉ hỏng 2 lần
  Then ngày đó là 0%, vẫn thấy số lần hỏng
  And ngày không gọi lần nào thì không có số
  And hệ không được gọi lần nào trong 7 ngày và không có sự cố thì không có trong danh sách

Scenario: AC-5 Người bị ảnh hưởng
  When Jira có sự cố đang diễn ra, 11 người bị
  Then Jira kèm sự cố đó với 11 tên, đúng như trang Lỗi
  When Jira có sự cố mà chưa vượt ngưỡng, hoặc chưa có số đo nào
  Then Jira vẫn cần để ý
  When sự cố đã qua
  Then không kèm

Scenario: AC-6 Hàng đợi dịch
  When có 9 job đang chờ, lâu nhất 22 phút
  Then hàng đợi vượt ngưỡng, có 9 job và 22 phút, và số của hôm nay ít nhất là 22 phút
  When hàng đợi bị tạm dừng
  Then nói là đang tạm dừng, không vượt ngưỡng
  When job hỏng đang hẹn giờ thử lại
  Then đếm riêng, không phải đang chờ
  When job đã hết lượt thử
  Then đếm riêng là hỏng

Scenario: AC-7 Máy chủ
  Given có số đo hơn 36 ngày
  Then thấy ngày cao nhất của tuần này và của 7 ngày kết thúc 30 ngày trước: số người dùng, cùng lúc, CPU, RAM cả máy, RAM của app; ổ đĩa còn trống; giới hạn của máy, và số ngày có số đo
  When mới đo được 20 ngày
  Then so với 7 ngày đầu tiên có số đo
  When có số đo từ lâu mà máy tắt suốt khoảng trước đó
  Then vẫn trả khoảng đó, với 0 ngày có số đo
  When mới đo được 13 ngày
  Then chưa có gì để so
  When chưa đọc được máy lần nào
  Then số của máy là trống, số người dùng vẫn có

Scenario: AC-8 Đổi ngưỡng
  When admin lưu bốn ngưỡng hợp lệ
  Then mọi admin thấy ngưỡng mới và tình trạng tính lại
  When thiếu một ngưỡng, ngoài khoảng, số lẻ, hay mốc chậm 4 giây
  Then 400 invalid_input, ngưỡng cũ giữ nguyên

Scenario: AC-9 Chỉ admin
  When member đọc trang hoặc đổi ngưỡng
  Then 403
  When chưa đăng nhập
  Then 401

Scenario: AC-10 Trang Tốc độ (phần f)
  When admin mở trang
  Then câu đầu trang nêu những chỗ đang vượt ngưỡng, hoặc nói app và máy vẫn nhẹ
  And thấy bảng Máy chủ, và từng chỗ kèm biểu đồ 7 ngày có đường ngưỡng

Scenario: AC-11 Báo người bị ảnh hưởng (phần f)
  When hệ ngoài đang có sự cố và admin bấm "Báo N người"
  Then hộp soạn tin mở với đúng những người đó, trừ chính admin và tài khoản khoá

Scenario: AC-12 Chỉnh ngưỡng (phần f)
  When admin đổi ngưỡng rồi lưu
  Then tình trạng, câu chữ và đường ngưỡng đổi theo
  When nhập số ngoài khoảng
  Then không lưu và nói rõ khoảng cho phép
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-4, AC-6, AC-7 | unit | `apps/app/src/contexts/monitoring/domain/bottleneck.test.ts`, `apps/app/src/contexts/monitoring/application/speed-overview.test.ts` | b |
| AC-5, AC-8, AC-9 | unit | `apps/app/src/server/monitoring/speed-overview-api.test.ts` | b |
| AC-10 – AC-12 | e2e | `e2e/specs/226-speed-page.spec.ts` | f |

## Hợp đồng API
Hai route của tool `admin`, `Cache-Control: no-store`. Giờ là ISO UTC, dung lượng là byte, tỷ lệ là phần trăm làm tròn một chữ số lẻ.

| Route | Thân | 200 |
|---|---|---|
| `GET /api/admin/speed` | | `SpeedOverview` |
| `PUT /api/admin/speed/thresholds` | `{ "slowMs": 2000, "slowPercent": 5, "failedPercent": 5, "waitMinutes": 15 }` | chính bốn số đó |

```
SpeedOverview = {
  today: "YYYY-MM-DD",
  thresholds: { slowMs, slowPercent, failedPercent, waitMinutes },
  app: {
    over: boolean,                          // hôm nay
    days: [{                                // 7 phần tử, hôm nay ở cuối
      day, requests, slow,
      percent: number | null,               // null: ngày đó không có request nào
      over: boolean,
      longestStallMs: number | null,        // app đứng lâu nhất; null: ngày đó không đo
      stalls: number                        // số nhịp 5 phút có lần đứng dài hơn `slowMs`
    }],
    routes: [{ tool, route, requests, slow, percent, over, averageMs, longestMs }],   // 7 ngày, tối đa 10
    moreRoutes: number                      // còn bao nhiêu route có request chậm
  },
  queue: {
    over: boolean,                          // ngay lúc này
    paused: boolean,
    waiting: number,                        // chạy được, chưa tới lượt
    later: number,                          // hẹn giờ thử lại
    failed: number,                         // hết lượt thử
    failedOwnKey: number,                   // trong `failed`: key AI riêng của người yêu cầu bị từ chối hoặc hết hạn mức, không phải việc của admin
    longestWaitMs: number | null,           // trong các job `waiting`; null: không có, hoặc đang tạm dừng
    days: [{ day, longestWaitMs: number | null, over }]
  },
  services: [{                              // cần để ý trước, rồi vượt ngưỡng trước, rồi tỷ lệ hỏng lúc này cao trước
    service: "github" | "jira" | "slack" | "ai",
    attention: boolean,                     // vượt ngưỡng, hoặc đang có sự cố
    over: boolean,                          // lúc này
    now: { from, calls, failed, limited, percent: number | null, averageMs: number | null, longestMs: number | null },
    days: [{ day, calls, failed, limited, averageMs: number | null,
             percent: number | null,        // của giờ tệ nhất (mục Luật); 0: chưa đủ 3 lần hỏng; null: không gọi
             worstHour: string | null, over }],
    outage: Outage | null                   // sự cố đang diễn ra, dạng ở spec 225
  }],
  machine: { recent: Period, before: Period | null }   // null: chưa đủ 14 ngày số đo
}

Period = {
  from, to: "YYYY-MM-DD",
  measuredDays: number,                     // số ngày có số đo của máy, 0–7
  users, together: number,                  // số người dùng, và cùng lúc, của ngày cao nhất
  cpuPercent: number | null, cpuPeakAt: string | null,   // cao nhất, và lúc đó
  cpuUsualPercent: number | null,           // trung vị của đỉnh từng ngày
  ramBytes, appRamBytes, ramTotalBytes, diskFreeBytes, diskTotalBytes: number | null
}
```

- `PUT` đòi đủ bốn số, sai → `400 invalid_input`. Lỗi khác: `401`, `403`, `415` như mọi route `admin`.

### Để phần `f` lưu ý
- Từ 225f: trang đặt ở `apps/app/web/src/app/operations/`, dùng `Operations.module.css`, `CopyButton`, `toolName` chung; mục menu nằm giữa Lỗi và Nhắn tin (e2e 224 và 225 khoá danh sách này). Trần còn dư ít: operations 189,1/191 kB, CSS 34,3/35 kB.
- Cột của bảng Máy chủ: "7 ngày qua" và "7 ngày, từ <from> tới <to>", không ghi "Hôm nay" và "30 ngày trước" như canvas. Ghi "cao nhất trong một ngày". `before: null` thì nói cần ít nhất 14 ngày số đo.
- Câu đầu trang: hệ ngoài lấy `attention`, app lấy `over` **hoặc** có route `over` (nói tên việc chậm, không nói cả app chậm), hàng đợi lấy `over`. `later` hay `failed` lớn hơn 0 thì không nói "hàng đợi nhẹ": AI thiếu cấu hình hay hỏng hẳn làm hàng chờ trống. `failed` có thể là job cũ từ lâu, dẫn sang `/queue`.
- `services[].now.from` là đầu giờ đang chạy hoặc đầu giờ liền trước, nên khoảng này dài từ vài phút tới gần 2 giờ: ghi "từ 16:00 tới giờ", không ghi "trong 1 giờ qua".
- Jira vượt ngưỡng mà `outage` là `null`: chỉ một người gặp trong chốc lát, không có ai để báo. Ngược lại `outage` mà không `over`: ít lần gọi, bị bảo gọi chậm lại (Jira 429), hoặc phần lớn vẫn gọi được.
- "Mới xuất hiện hôm nay" suy từ `days[].over` của 6 ngày trước; ngày `null` là không có số đo, đừng nói là dưới ngưỡng.
- Đường ngưỡng của app so với `percent`. Ngày ít request có thể nằm trên đường mà `over: false`.
- `over` tính trên số chưa làm tròn: 5,04% hiện là 5% mà đã vượt.
- App đứng không có ngưỡng; `stalls` từ vài nhịp trở lên thì đáng nói, vì lúc đó mọi người cùng phải chờ mà tỷ lệ chậm vẫn thấp.
- Hệ ngoài chậm mà không hỏng thì không `over`: so `now.averageMs` với `days[].averageMs`.
- GitHub không có `limited`: cổng GitHub chưa phân biệt được bị giới hạn lượt gọi, nên lần đó tính là hỏng.
- Nhiều hệ cùng hỏng một lúc thường là mạng của máy chạy app.
- App vừa chạy lại thì thời gian chờ của hàng đợi tính lại từ đầu (222), nên 15 phút đầu không vượt ngưỡng được.
- `ramTotalBytes` hay `diskTotalBytes` của hai khoảng khác nhau: app đã chuyển máy hoặc máy đã nâng cấp, đừng kết luận là nặng lên. `measuredDays` thấp thì nói khoảng đó ít số đo; bằng 0 thì coi như không có gì để so.
- Trong giờ đầu sau nửa đêm, `services[].over` có thể đúng mà cả hai ngày trên biểu đồ đều chưa vượt: lần hỏng nằm ở hai bên nửa đêm.
- Canvas ghi "6 trong 9 issue là của Portal cũ, board không ai mở 34 ngày": app chưa đo việc mở theo board (228). Dẫn sang trang Hàng đợi (`/queue`) có sẵn. (2027-01-01: 228 đã đo, số nằm ở `queue.idleBoards`; câu chữ do phần `f` của 228 thêm.)
- `route` là đường khai báo (`GET /api/issues`), cho người viết app; nên cho chép được.
- Trang không có tín hiệu đẩy: tải lại khi mở trang và khi quay lại tab. Lưu ngưỡng xong thì tải lại `GET`.
- Harness: `POST /__test__/speed` dựng số đo và số của máy ở giờ bất kỳ, chưa có hàm trong fixture `Harness` vì phần `b` không đụng `e2e/`.

### Để 227 lưu ý
- Chỗ nghẽn lấy từ `app.over`, `queue.over`, `services[].attention` (use case `GetSpeedOverview`), đừng tính lại luật ở chỗ khác. Hệ ngoài hỏng kéo dài thì xem `outage.from`.
- `queue.failed` và `queue.later` lớn trong lúc `over: false` cũng là việc cần xử lý.
- Use case đọc 7 ngày số đo và 7 ngày sổ lỗi. Số đếm ở menu hỏi thường xuyên thì giữ kết quả vài phút, đừng gọi mỗi lần.
- Ổ đĩa sắp đầy: `machine.recent.diskFreeBytes`.

## Tác động domain
- Thuật ngữ mới: Ngưỡng nghẽn, Vượt ngưỡng, Giờ tệ nhất (`docs/domain/ubiquitous-language.md`).
- Port mới: `TranslateQueue` (`apps/app/src/contexts/monitoring/application/translate-queue.port.ts`), composition root cài bằng `TranslationWorker.queueNow`. Port đổi: `SpeedRepository.hoursSince` lọc được theo loại; `TranslationJobRepository` thêm đếm job theo lượt.
- Không migration: bốn ngưỡng nằm ở `SettingStore`, khoá `monitoring.speedThresholds`.
- ADR: bổ sung 226 trong `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Canvas: https://claude.ai/artifact/D588f5YdAAaFToo9aeork4 (19 artboard). Đường dẫn trang: `/admin/speed`. Số liệu và route trên canvas là giả, đừng chép vào test.

### Menu
- Thứ tự: Mức sử dụng, Lỗi, **Tốc độ**, Nhắn tin. `data-testid="nav-speed"`. Danh sách này đang khoá ở e2e 224 và 225.
- Icon mới `IconSpeed`, 16px, nét 1,5: `M3.25 12.75a6.25 6.25 0 1 1 9.5 0M8 9.25l2.75-3.5`.
- `ROUTE_USAGE` thêm `/admin/speed: null`.

### Bố cục
Các khối cách nhau `--space-8`:
1. **Đầu trang:** huy hiệu lỗi cập nhật (nếu có); câu chính `t-title-page`; câu "nên làm gì" `t-body` (không có gì thì ẩn); câu "mời thêm người" `t-body`; dòng phụ `t-meta` mờ.
2. **Từng chỗ trong 7 ngày qua:** dòng ngưỡng kèm nút ghost "Đổi ngưỡng", dòng cách đọc biểu đồ, rồi `<ul>` mỗi chỗ một hàng. Bên trái: tên (h3), huy hiệu, chữ, nút. Bên phải: biểu đồ. Dưới 1100px biểu đồ xuống dưới chữ (cùng mốc với hai bảng).
   - Thứ tự: chỗ có huy hiệu đỏ hoặc "Đang có sự cố" trước; rồi chỗ có cảnh báo hay đang tạm dừng; rồi chỗ còn lại. Trong mỗi nhóm: hệ ngoài (theo thứ tự API), hàng đợi, app.
3. **Máy chủ khi có thêm người dùng:** bảng, cột đầu 184px, ba cột còn lại chia đều.
4. **Việc chậm nhiều nhất trong app:** bảng, cột "Số lần chậm" 160px, ba cột số còn lại 120px, kèm nút chép.

Hai bảng dưới 1100px xếp thành khối có nhãn (`ops.stack`). Màn này không có nút chính, trừ "Lưu ngưỡng" trong form.

### Biểu đồ
- HTML/CSS, 7 cột, khung cao 60px. **Khung luôn bằng 3 lần ngưỡng**, nên đường ngưỡng của mọi biểu đồ nằm ở cùng một chỗ (1/3 chiều cao): `h = min(giá trị / (3 × ngưỡng), 1)`.
- Dưới cột là số thật, rồi ngày (`dd/MM`, cột cuối "Hôm nay").
- Màu theo `over`: `--status-failed`; còn lại `--ai`. Không tự so lại với ngưỡng. Đường ngưỡng nét đứt `--border-strong`, trục `--border`.
- Khung `aria-hidden`, kèm `<ul class="sr-only">` mỗi ngày một câu.
- Cả 7 ngày là `null` thì thay biểu đồ bằng chữ "7 ngày qua chưa có số đo."

### Tái dùng và CSS
- Dùng nguyên: `Operations.module.css` (page, head, section, table, stack, cell, value, lead, actions…), `StatusBadge`, `Notice`, `Button`, `CopyButton`, `recipientsOf`, `joinNames`, `outageMessage`, `messagePrefillState`, `clockText`, `toolName`, và `LoadState` với `testId="speed"`.
- Chuyển `.thresholds .line .sentence .form .fields .field .number .error` từ `UsagePage.module.css` sang `Operations.module.css`, và tách `Field` của `ThresholdsBlock` ra dùng chung. Cách này không thêm CSS.
- CSS mới khoảng 12 luật ngắn: danh sách chỗ, hàng hai cột, biểu đồ, cột 120px. Không cần token mới.

### Câu chính: lấy dòng đúng đầu tiên
`A` là danh sách theo thứ tự: hệ ngoài có `attention`, "hàng đợi dịch" khi `queue.over`, "app" khi `app.over`. Nối bằng `joinNames`.

| # | Khi | Câu |
|---|---|---|
| 1 | Cả 7 ngày app không có request nào, không có hệ ngoài nào, hàng đợi không có gì | Chưa có số đo tốc độ nào |
| 2 | `A` không rỗng | Đang nghẽn ở Jira và hàng đợi dịch, app vẫn nhẹ (bỏ ", app vẫn nhẹ" khi app vượt, có route vượt, hoặc hôm nay `stalls` ≥ 3) |
| 3 | Máy nặng (mục dưới) | Không chỗ nào vượt ngưỡng, nhưng máy đang nặng: CPU thường lên 88% (lý do đầu tiên) |
| 4 | Có route `over` | Không chỗ nào vượt ngưỡng, nhưng một việc của Worklog Assistant hay chậm / …nhưng 3 việc trong app hay chậm |
| 5 | Hôm nay `stalls` ≥ 3 | Không chỗ nào vượt ngưỡng, nhưng hôm nay app có lúc đứng tới 6,2 giây |
| 6 | Hệ ngoài chậm hơn thường ngày (mục dưới) | Không chỗ nào vượt ngưỡng, nhưng Jira trả lời chậm hơn thường ngày |
| 7 | Hàng đợi tạm dừng | Hàng đợi dịch đang tạm dừng, các chỗ khác không nghẽn |
| 8 | `later` > 0 | Không chỗ nào vượt ngưỡng, nhưng 7 bản dịch chưa chạy được |
| 9 | Còn lại | Không chỗ nào nghẽn, app và máy vẫn nhẹ (chưa đọc được CPU: "…, app vẫn nhẹ") |

- **Máy nặng** (số cố định), xét theo thứ tự: `cpuUsualPercent` ≥ 80 → "CPU thường lên 88%"; RAM ≥ 90% tổng → "RAM lên 30,1 GB trên 32 GB"; ổ đĩa < 5 GB (cùng mốc 227) → "ổ đĩa chỉ còn 4,2 GB".
- **Chậm hơn thường ngày:** `now.calls` ≥ 3, `now.averageMs` ≥ 1 giây và ≥ 2 lần trung vị `averageMs` của 6 ngày trước, có ít nhất 3 ngày có số.

### Câu "nên làm gì" (ghép theo thứ tự, không có thì ẩn)
| Khi | Câu |
|---|---|
| Từ 2 hệ ngoài `attention` | Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước. |
| 1 hệ có `outage`, `directPeople` ≥ 2, còn người nhận | Nên báo 11 người đang bị Jira ảnh hưởng. |
| Từ 2 hệ như vậy | Nên báo những người đang bị Jira và AI ảnh hưởng. |
| `failed − failedOwnKey` > 0 và `later` = 0 | Có 4 bản dịch hỏng hẳn, xem ở trang Hàng đợi dịch. |

### Câu "mời thêm người" (dòng đúng đầu tiên)
| Khi | Câu |
|---|---|
| Chưa có số đo tốc độ nào (dòng 1 của câu chính) | App ghi số đo 5 phút một lần. Mở lại trang sau vài phút. |
| Chưa đọc được CPU (máy không nặng vì RAM hay ổ đĩa) | Chưa đọc được số của máy, nên chưa biết có mời thêm người được không. |
| Máy nặng | Chưa nên mời thêm người: CPU thường lên 88%, RAM lên 30,1 GB trên 32 GB và ổ đĩa chỉ còn 4,2 GB. |
| App vượt ngưỡng | Chưa nên mời thêm người khi app còn nghẽn. |
| Hôm nay `stalls` ≥ 3 | Chưa nên mời thêm người khi app còn bị đứng. |
| `before` null hoặc `measuredDays` = 0 | Máy còn chỗ: CPU cao nhất 19%, RAM 6,8 GB trên 16 GB. Chưa có gì để so nên chưa biết thêm người thì máy nặng lên bao nhiêu. |
| Còn lại | Máy còn chỗ: ngày đông nhất tuần này có 20 người dùng, CPU cao nhất 34%, RAM 7,3 GB trên 16 GB. Có thể mời thêm từng nhóm nhỏ rồi xem lại bảng Máy chủ. |

Dòng phụ: "Số đo trễ tối đa 5 phút. Hàng đợi dịch là số ngay lúc này." (ẩn khi chưa có số đo nào)

### Từng chỗ: huy hiệu (dòng đúng đầu tiên)
| Chỗ | Huy hiệu (`tone`) |
|---|---|
| Hệ ngoài | `over` Vượt ngưỡng (failed) → `outage` Đang có sự cố (warning) → Chậm hơn thường ngày (warning) → Bình thường (ok) |
| Hàng đợi dịch | Vượt ngưỡng (failed) → Đang tạm dừng (neutral) → `later` > 0 Đang thử lại (warning) → `failed` > `failedOwnKey` Có bản dịch hỏng (neutral) → Bình thường (ok) |
| App | Vượt ngưỡng (failed) → route `over` Có việc chậm (warning) → `stalls` ≥ 3 Có lúc bị đứng (warning) → 7 ngày không có số Chưa có số đo (neutral) → Bình thường (ok) |

### Từng chỗ: chữ
Dòng đầu `t-body`, các dòng sau `t-meta` mờ, theo thứ tự bảng.

**Hệ ngoài** (`{từ}` = giờ của `now.from`)
| Khi | Câu |
|---|---|
| `over` | **9%** lần gọi hỏng từ 16:00 tới giờ: 9 trong 100 lần. |
| Không gọi lần nào | Chưa có lần gọi nào từ 16:00 tới giờ. |
| Có hỏng, chưa vượt, tỷ lệ dưới hoặc bằng ngưỡng | Hỏng 1 trong 46 lần gọi từ 16:00 tới giờ, chưa vượt ngưỡng. |
| Có hỏng, tỷ lệ trên ngưỡng mà chưa vượt | Hỏng 2 trong 4 lần gọi từ 16:00 tới giờ, chưa đủ 3 lần hỏng để tính là vượt. |
| Không hỏng, có bị bảo chậm lại | Không hỏng lần nào trong 40 lần gọi từ 16:00 tới giờ. |
| Không hỏng | 100 lần gọi từ 16:00 tới giờ đều được. |
| `limited` > 0 | 6 lần AI bảo gọi chậm lại, không tính là hỏng. |
| Chậm hơn thường ngày | Trả lời chậm hơn thường ngày: trung bình 6,2 giây, thường ngày 1,1 giây. |
| `outage`, có người | Đang lỗi từ 16:20, gần nhất lúc 17:11. 11 người bị ảnh hưởng. |
| Như trên, có chính admin hoặc người khoá | …4 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá. |
| Như trên, không còn ai nhận | thêm: Không có ai khác để báo. |
| `outage`, chỉ việc nền | Đang lỗi từ 16:30, gần nhất lúc 17:10. / Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo. |
| `over`, `outage` null | Chưa thành sự cố, không có ai để báo. |
| `over`, 6 ngày trước chưa vượt | Mới vượt hôm nay, 6 ngày trước chưa vượt lần nào. / thiếu ngày: Mới vượt hôm nay, 5 ngày có số đo trước đó chưa vượt lần nào. |
| `over`, trước đó đã vượt | Đã vượt 2 trong 6 ngày trước. / Đã vượt 2 trong 5 ngày có số đo trước đó. |
| `over`, không ngày nào trước đó có số | bỏ câu trên |
| `over` mà cả cột hôm nay lẫn hôm qua đều chưa vượt | Lần hỏng nằm ở hai bên nửa đêm, nên chưa hiện trên biểu đồ. |
| Nút, chỉ khi có `outage` và còn người nhận | Báo 11 người (`aria-label` "Báo 11 người bị Jira ảnh hưởng") |
| Link, khi có `outage` | Xem nguyên nhân ở trang Lỗi (`aria-label` "Xem nguyên nhân Jira lỗi ở trang Lỗi") → `/admin/errors` |

"Báo N người" sang Nhắn tin, mức Quan trọng, nội dung `outageMessage(service, [outage], today, [])`. Tin về AI không biết tên tool nên ghi "Bridge Tools".

**Hàng đợi dịch**
| Khi | Câu |
|---|---|
| Tạm dừng | Đang tạm dừng nên không tính là nghẽn. 9 bản dịch đang chờ bật lại. / …Không có bản dịch nào đang chờ. |
| `over` | **22 phút** là lần chờ lâu nhất, 9 bản dịch đang chờ. |
| Có job chờ | 3 bản dịch đang chờ, lâu nhất 2 phút. |
| Không có | Không có bản dịch nào đang chờ. |
| `later` > 0 | 7 bản dịch chưa được, app đang hẹn giờ thử lại. |
| `failed` > 0 | 4 bản dịch hỏng hẳn, có thể từ lâu. / có key riêng: …có thể từ lâu. Trong đó 2 do key AI riêng của người yêu cầu, họ phải tự sửa key. |
| Mọi job hỏng đều do key riêng | 3 bản dịch hỏng hẳn vì key AI riêng của người yêu cầu. Họ phải tự sửa key. |
| `over` | câu "Mới vượt" / "Đã vượt" như trên |
| Link, khi vượt, tạm dừng, có `later` hoặc `failed` | Mở Hàng đợi dịch → `/queue` |

**App**
| Khi | Câu |
|---|---|
| Có request | **1,2%** request hôm nay chậm hơn 2 giây: 12 trong 1.000. |
| Trên ngưỡng mà chưa vượt | thêm: Chưa đủ 10 request chậm để tính là nghẽn. |
| Không có request | Hôm nay chưa có request nào. |
| `stalls` > 0 | App bị đứng ở 4 lượt đo 5 phút hôm nay, lâu nhất 6,2 giây. Lúc đó mọi người cùng phải chờ. |
| Có route `over` | 1 việc chậm quá ngưỡng trong 7 ngày qua, xem bảng Việc chậm nhiều nhất. |
| App `over`, không route nào `over` | Xem bảng Việc chậm nhiều nhất để gửi người viết app. |
| App `over` | câu "Mới vượt" / "Đã vượt" |
| Luôn có | Không tính lúc app chờ GitHub, Jira, Slack và AI. |

### Biểu đồ: chữ
| Chỗ | Chữ |
|---|---|
| Cách đọc, một lần cho cả khối | Trong biểu đồ, đường đứt là ngưỡng, cột cao kín khung là từ 3 lần ngưỡng trở lên, dấu – là ngày không có số đo. |
| Hệ ngoài | Tỷ lệ gọi hỏng ở giờ tệ nhất mỗi ngày, ngưỡng 5%. |
| Hệ ngoài, có ngày `percent` = 0 mà `failed` > 0 | thêm: Ngày hỏng dưới 3 lần thì ghi số lần. (dưới cột ghi "2 lần" thay "0%") |
| Hàng đợi | Số phút của lần chờ lâu nhất mỗi ngày, ngưỡng 15 phút. |
| App | Tỷ lệ request chậm mỗi ngày, ngưỡng 5%. |
| App, có ngày trên đường mà không `over` | thêm: 26/12 cao hơn đường nhưng chưa đủ 10 request chậm, nên không tính là vượt. |
| `over` mà số làm tròn bằng ngưỡng | hơn 5%, hơn 15 phút (dùng ở mọi chỗ hiện số đó) |

**sr-only từng ngày**
- Hệ ngoài: "29/12: 75%, tệ nhất lúc 9 giờ, vượt ngưỡng." / "28/12: 100%, tính cả ngày, vượt ngưỡng." / "27/12: hỏng 2 lần, chưa đủ 3 lần để tính tỷ lệ." / "26/12: 0%."
- Hàng đợi: "Hôm nay: 22 phút, vượt ngưỡng."
- App: "Hôm nay: 6%, 60 request chậm, vượt ngưỡng." / "26/12: 7,5%, 9 request chậm, chưa đủ 10 request chậm nên không tính là vượt."
- Chung: "25/12: không có số đo."

### Đổi ngưỡng
| Chỗ | Chữ |
|---|---|
| Dòng ngưỡng | Ngưỡng: app quá 5% request chậm hơn 2 giây, hệ ngoài quá 5% lần gọi hỏng, bản dịch chờ quá 15 phút. |
| Nút | Đổi ngưỡng (`aria-label` "Đổi bốn ngưỡng") |
| Hàng 1 | Request chậm / lâu hơn [2 giây ▾] (`select`: 1, 2, 3, 5, 10 giây) |
| Hàng 2 | App nghẽn / khi quá [ ] % request bị chậm / Từ 1 đến 50. Và phải có từ 10 request chậm. |
| Hàng 3 | GitHub, Jira, Slack, AI nghẽn / khi quá [ ] % lần gọi hỏng trong một giờ / Từ 1 đến 50. Và phải có từ 3 lần hỏng. |
| Hàng 4 | Hàng đợi dịch nghẽn / khi có bản dịch chờ quá [ ] phút / Từ 5 đến 240. |
| Lỗi khoảng, thay dòng gợi ý | Nhập số nguyên từ 1 đến 50. / Nhập số nguyên từ 5 đến 240. |
| Chú thích | Mọi admin dùng chung bốn ngưỡng này. Đổi xong, 7 ngày trên biểu đồ cũng tính lại theo ngưỡng mới. |
| Nút form | Lưu ngưỡng / Đang lưu… / Huỷ |
| Lưu hỏng | Chưa lưu được ngưỡng. Kiểm tra mạng rồi bấm lại. |
| Lưu xong | Đã lưu ngưỡng. Số liệu đã tính lại. |
| Lưu được, tải lại hỏng | Đã lưu ngưỡng mới. Số liệu chưa tính lại được, mở lại trang để xem. (dòng ngưỡng nêu số vừa lưu, như 224) |

### Máy chủ
| Chỗ | Chữ |
|---|---|
| Tiêu đề, phụ | Máy chủ khi có thêm người dùng / Số cao nhất trong một ngày của mỗi khoảng. Riêng ổ đĩa là lần đọc mới nhất. |
| Cột | Chỉ số / 7 ngày, từ 24/11 tới 30/11 / 7 ngày qua / Giới hạn máy |
| Nhãn màn hẹp | Trước đó / 7 ngày qua / Giới hạn |
| Dưới tên cột, `measuredDays` < 7 | chỉ 3 ngày có số đo / bằng 0: chưa có số đo của máy |
| Hàng | Số người dùng, Cùng lúc, CPU cả máy, RAM cả máy, RAM của app, Ổ đĩa còn trống |
| Dưới số CPU | lúc 16:35 ngày 28/12. Thường ngày 21% (hôm nay, hôm qua: theo `clockText`) |
| Giới hạn | CPU 100%; RAM 16 GB; ổ đĩa 256 GB; khác khoảng trước thì thêm dòng "trước đó 8 GB" |
| Không có số | – |
| `before` null (bỏ cột trước đó) | `Notice` **Chưa đủ số đo để so** / Cần ít nhất 14 ngày số đo. Khi đủ, bảng có thêm cột của tuần trước đó. |
| `before.measuredDays` = 0 (bỏ cột trước đó) | `Notice` **Chưa có gì để so** / Từ 24/11 tới 30/11 app không có số đo ngày nào. |
| Dưới bảng, máy khác nhau | Máy đã đổi hoặc nâng cấp giữa hai khoảng, nên chênh lệch không nói được máy nặng lên bao nhiêu. |
| Dưới bảng, một khoảng dưới 4 ngày số đo | Có khoảng chỉ vài ngày số đo, nên so chưa chắc. |
| Dưới bảng, luôn có, đứng cuối | App không đoán được máy chịu được bao nhiêu người. |

### Việc chậm
| Chỗ | Chữ |
|---|---|
| Tiêu đề, phụ | Việc chậm nhiều nhất trong app / Trong 7 ngày qua, chậm là quá 2 giây. Mỗi dòng là một loại request, xét theo cùng ngưỡng 5% của app và cần từ 10 lần chậm. |
| Cột | Việc / Số lần chậm / Tỷ lệ / Trung bình / Lâu nhất |
| Một dòng | `GET /api/backlog` (`t-code`) + tên tool / 42 trong 380 / 11,1% + huy hiệu Vượt ngưỡng / 1,4 giây / 8,2 giây |
| `moreRoutes` | Còn 6 việc khác, ít lần chậm hơn, không hiện ở đây. |
| Trống | 7 ngày qua không có request nào chậm hơn 2 giây. (ẩn nút chép) |
| Nút | Chép để gửi người viết app |

Nội dung chép:
```
Việc chậm của Bridge Tools, 7 ngày tới 30/12/2026, chậm là quá 2 giây
App đứng hôm nay: 4 lượt đo 5 phút, lâu nhất 6,2 giây
1. GET /api/worklog/month/:month
   Tool: Worklog Assistant (worklog-assistant)
   Chậm: 42 trong 380 lần (11,1%), vượt ngưỡng
   Trung bình 1,4 giây, lâu nhất 8,2 giây
Còn 6 việc khác không có trong danh sách này.
```
Dòng "App đứng" chỉ có khi hôm nay `stalls` > 0. Việc chưa vượt thì bỏ ", vượt ngưỡng".

### Tải
- Đang tải số liệu…
- **Không tải được số liệu** / Kiểm tra app còn chạy rồi thử lại. / Thử lại
- Chưa cập nhật được. Đang hiện số liệu của lần tải trước.

### Định dạng số
- Dấu phẩy thập phân, tối đa 1 số lẻ, bỏ ",0"; hàng nghìn dấu chấm.
- Thời gian đo: "6,2 giây", trên 0 mà làm tròn thành 0 thì "dưới 0,1 giây", từ 60 giây "1 phút 15 giây". Thời gian chờ: "chưa tới 1 phút", "22 phút", "1 giờ 20 phút".
- GB: dưới 100 thì 1 số lẻ, từ 100 thì số nguyên. Giờ và ngày theo `clockText`.

### Focus và a11y
- "Đổi ngưỡng": form thay đúng chỗ dòng ngưỡng, focus vào `select` đầu. Enter là lưu.
- Lưu mà sai khoảng: không gọi API, focus ô sai đầu tiên; ô có `aria-invalid`, `aria-describedby`; lỗi `role="alert"`.
- Đang lưu: `fieldset disabled`. Lưu hỏng: giữ số đã nhập.
- Lưu xong hoặc Huỷ: focus về "Đổi ngưỡng". Câu đã lưu `role="status"`, mất khi mở form lại.
- "Thử lại" tải được: focus về h1. Chép xong: focus ở lại nút.
- "Báo N người": sang Nhắn tin, focus ở "Gửi tới" (có từ 224), chưa gửi.
- Tải lại khi mở trang và khi quay lại tab; không chạy định kỳ.
- Thứ bậc: h1 Tốc độ, h2 ba khối, h3 từng chỗ. Trạng thái luôn có chữ.

### `data-testid`
| Nhóm | testid |
|---|---|
| Menu, trang | `nav-speed`, `speed-page` |
| Đầu trang | `speed-summary`, `speed-advice`, `speed-capacity`, `speed-refresh-error` |
| Tải | `speed-loading`, `speed-error`, `speed-retry` |
| Từng chỗ | `speed-places`; `speed-place` (`data-place="github\|jira\|slack\|ai\|queue\|app"`, `data-attention`); trong đó `speed-place-state`, `speed-place-text`, `speed-chart`, `speed-chart-text` |
| Hành động | `speed-message` (`data-service`), `speed-errors-link`, `speed-queue-link` |
| Ngưỡng | `speed-thresholds`, `-edit`, `-form`, `-save`, `-cancel`, `-error`, `-saved`, `-saved-stale` |
| Ô nhập, lỗi | `speed-slow-ms`, `speed-slow-percent`, `speed-failed-percent`, `speed-wait-minutes`; `speed-slow-percent-error`, `speed-failed-percent-error`, `speed-wait-minutes-error` |
| Máy chủ | `speed-machine`; `speed-machine-row` (`data-metric="users\|together\|cpu\|ram\|app-ram\|disk"`); `speed-machine-before`, `-recent`, `-limit`, `-not-enough`, `-note` |
| Việc chậm | `speed-routes`; `speed-route` (`data-route`); `speed-route-slow`, `-percent`, `-average`, `-longest`, `-over`; `speed-routes-more`, `-copy`, `-empty` |

### Quy ước e2e dựa vào
`speed-chart-text` là `ul` đủ 7 `li`; `speed-machine-note` và `speed-machine-not-enough` mỗi cái một phần tử chứa mọi câu; `speed-advice` không có trong DOM khi không có câu; `speed-route-over` chỉ có khi vượt; 1 GB = 1024³ byte; hai bảng giữ role `columnheader`.

### Quyết ở GATE 2
- **Nhận:** khối "Từng chỗ" đứng trước "Máy chủ"; câu "mời thêm người" ở đầu trang (không đoán số người); mốc "máy nặng" cố định (CPU thường gặp ≥ 80%, RAM ≥ 90%, ổ đĩa < 5 GB); app đứng từ 3 nhịp mới lên câu chính; huy hiệu "Chậm hơn thường ngày" khi hệ ngoài chậm từ 2 lần.
- **E2e 224, 225:** danh sách mục menu Vận hành thêm `"nav-speed"` giữa Lỗi và Nhắn tin. Chỉ đổi đúng chỗ đó.
- **Trần bundle:** chỉ nâng khi đo thấy vượt, kèm lý do (ADR-0074).

## Hiệu năng
- Cỡ dữ liệu: số theo giờ của hệ ngoài 7 ngày (tối đa khoảng 1.500 hàng), số theo ngày 7 ngày (khoảng 1.200 hàng), lượt dùng 37 ngày (tối đa 7.400 hàng), sổ lỗi 7 ngày như trang Lỗi (225).
- Mở màn hoặc bấm nút phát bao nhiêu request: mở trang một `GET`, lưu ngưỡng một `PUT` và một `GET`. Không gọi hệ ngoài. Response dưới 15 KB.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy ở cỡ dữ liệu dự kiến.

## Ngoài phạm vi
- Dung lượng DB, board không ai mở (228); cảnh báo và số đếm ở menu (227).
- Dự đoán máy chịu được bao nhiêu người.
- Xem khoảng ngày tự chọn, xuất file.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: ngưỡng, xét vượt ngưỡng.
2. `GetSpeedOverview`, `SpeedThresholdSetting`, port `TranslateQueue`; sự cố đang diễn ra từ `error-overview.ts`.
3. Route, lắp ở `composition-root.ts`, harness, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 12 AC, phần b giữ AC-1 – AC-9 |
| 1b Tư vấn | 2026-12-30 | advisor (solution, `general-purpose` theo `solution-advisor.md`): giữ khung, sửa 9 chỗ đang giấu lỗi. Quyết: nhận cả 9 và 4 điểm rẻ: "lúc này" lấy riêng giờ đang chạy khi nó đã vượt; route tự xét ngưỡng; số nhịp app đứng; `queue.failed`; hệ có sự cố mà chưa có số đo vẫn hiện; `attention` ghép ngưỡng với sự cố ở server; hệ gọi thưa lấy tỷ lệ cả ngày; giới hạn máy và số ngày đo theo từng khoảng; CPU thường gặp |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`): hai route, luật ở `domain/bottleneck.ts`, port `TranslateQueue`, harness `POST /__test__/speed`. Không migration |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md`, kèm vai solution-advisor. CHANGES_REQUESTED: 1 must-fix (máy tắt đúng ngày đầu khoảng so sánh thì khoảng bị dời, hoặc báo sai là chưa đủ số đo), 3 should-fix (thiếu test chặn số theo giờ của route lẫn vào hệ ngoài; một giờ tỷ lệ thấp che cả ngày hỏng thưa; thêm test cho các đột biến còn sống), 4 nit. Đã sửa hết; phần sửa orchestrator tự soát |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e, kiểm migration xanh. e2e do CI của PR #60 chạy |
| Bổ sung | 2026-12-30 | 227b, trước khi có màn hình: thêm `queue.failedOwnKey`; "lúc này" lấy riêng giờ đang chạy cả khi phần lớn lần gọi bị bảo chậm lại, để key AI hết hạn mức giữa giờ không bị giờ trước che |
| User duyệt | 2026-12-30 | Giữ nguyên cả 8 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
| 2 Design | 2026-12-31 | Designer dựng canvas https://claude.ai/artifact/D588f5YdAAaFToo9aeork4 (19 artboard). GATE 2 tự duyệt theo quyền uỷ, xem "Quyết ở GATE 2" |
| 3 Khoá hành vi | 2026-12-31 | `e2e-writer`: 21 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. 224, 225 chỉ thêm `"nav-speed"` vào danh sách menu. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-31 | `implementer`: form ngưỡng dùng chung với 224 (`ed3728c0`), luật chọn câu (`4189f21d`), trang (`bcdfee81`) |
| 5b Dùng thử | 2026-12-31 | `user-tester` vai admin: xong cả 5 việc, không kẹt. Báo rồi mà trang vẫn ghi "Nên báo N người": đưa vào 234. Để user chọn: câu "App bị đứng ở 4 lượt đo 5 phút" dễ hiểu nhầm là đứng 5 phút bốn lần; người chỉ bị app chậm thì không có nút báo; AI hỏng 2 trong 4 lần vẫn ghi "Bình thường" |
| 5c Soát màn thật | 2026-12-31 | Designer soát: ĐẠT, 0 phải sửa, 7 nên sửa, nhận cả 7 |
| 6 Review phần f, vòng 1 | 2026-12-31 | Độc lập: `reviewer` — CHANGES_REQUESTED: 1 must-fix (câu "hai bên nửa đêm" sai khi hôm qua đã vượt), 3 should-fix, 4 nit. Nhận hết. Phần gộp `main` không mất gì của bên nào |
| 5c Soát màn thật, sau sửa | 2026-12-31 | Tự soát: sửa đủ 7 điểm; thêm một chỗ, biểu đồ xuống dưới chữ từ 1100px vì nhãn ngày gãy dòng ở 900px. Chưa chụp: đang tải, đang lưu, vừa chép xong |
| 6 Review phần f, vòng 2 | 2026-12-31 | Độc lập: `reviewer` — APPROVE: 0 must-fix; 1 should-fix (thêm test luật nửa đêm) và 1 nit đã sửa ở `c45f34ec` |
| 6b Có gì mới | 2026-12-31 | `whats-new-writer`: 2 câu |
| 5 Verify phần f | 2026-12-31 | Đủ các bước của `pnpm verify` tại chỗ, e2e chia ba phần chạy song song: 2112 e2e (trên `1e7b4e47`; sau đó chỉ thêm test và một câu mã lỗi), 10921 unit, typecheck, khoá, migration, bundle xanh. Trần operations 194 → 204. Đóng story |
