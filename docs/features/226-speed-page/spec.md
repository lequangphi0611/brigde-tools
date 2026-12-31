# 226 — Trang Tốc độ và khối Máy chủ

- Trạng thái: in-progress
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
- Canvas ghi "6 trong 9 issue là của Portal cũ, board không ai mở 34 ngày": app chưa đo việc mở theo board (228). Dẫn sang trang Hàng đợi (`/queue`) có sẵn.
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
Theo canvas của epic, artboard "Tốc độ". Bước design của phần `f` chốt chi tiết; các chỗ canvas khác dữ liệu ghi ở "Để phần `f` lưu ý". Canvas chưa có: route chậm nhiều nhất, app đứng, chỗ chỉnh ngưỡng, lúc chưa đủ số đo.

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
