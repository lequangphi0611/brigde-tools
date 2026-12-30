# 227 — Trang Cần xử lý và thông báo việc nặng

- Trạng thái: in-progress
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau.

## User story
Là admin, tôi muốn mở một trang là biết hôm nay có việc gì cần mình quyết và việc nào phải làm ngay, và được báo trên máy chạy app khi có việc nặng, để không phải mở lần lượt từng trang vận hành hay đợi người khác kêu.

## Hành trình
**Admin:** thấy số ở mục Cần xử lý trên menu → mở trang → đọc nhóm Nên làm ngay trước, rồi Cần xem → mỗi dòng dẫn sang trang có chi tiết (Lỗi, Tốc độ, Mức sử dụng, Hàng đợi dịch) hoặc mở hộp soạn tin với người nhận điền sẵn. Hết nguyên nhân thì dòng tự mất, không có nút "đã xong".

**Admin không mở app:** Jira hỏng hơn nửa giờ → máy chạy app hiện thông báo → bấm vào thì mở trang Cần xử lý.

## Luật
Trang này **không có luật đo riêng**: lấy kết quả của trang Mức sử dụng (224), Lỗi (225), Tốc độ (226) và tình trạng sao lưu (156), rồi chỉ quyết việc nào đáng nêu và ở mức nào. Vì vậy nó không bao giờ nói khác các trang kia.

**Ba mức:** `now` nên làm ngay (gọi là **việc nặng**, được báo trên máy chạy app); `look` cần xem; `info` để biết. Số ở menu **không tính `info`**: những việc đó chỉ mất khi người khác làm gì đó, hoặc vài ngày sau khi đã sửa, nên để chúng trong số đếm thì số không bao giờ về 0 và admin sẽ thôi nhìn nó.

**Việc được nêu,** theo thứ tự trong cùng một mức:

| Loại | Nêu khi | Mức |
|---|---|---|
| `service` một hệ ngoài | hệ đó cần để ý (226: vượt ngưỡng, hoặc đang có sự cố) | `now` khi sự cố hỏng kéo dài (câu dưới), không thì `look` |
| `disk` ổ đĩa | ổ chứa dữ liệu còn dưới 5 GB | `now` khi dưới 2 GB, không thì `look` |
| `backup` sao lưu | lần sao lưu gần nhất hỏng | `now` khi dữ liệu gốc hỏng (`corrupt`), chưa có bản tốt nào, hoặc bản tốt gần nhất đã quá 26 giờ; không thì `look` |
| `stuck` nhiều lần bị từ chối | có người gặp cùng một lỗi thao tác từ 3 lần hôm nay mà không phải vì sự cố (225) | `look` |
| `queue` hàng đợi dịch | vượt ngưỡng chờ (226), hoặc có job hỏng hẳn; không tính job hỏng vì key AI riêng của người yêu cầu bị từ chối hay hết hạn mức | `look` |
| `app_slow` app chậm | app hôm nay, hoặc một route trong 7 ngày, vượt ngưỡng (226) | `look` khi là app hôm nay; chỉ có route thì `info` |
| `app_error` lỗi của app | cùng một lỗi của app xảy ra từ 3 lần hôm nay | `look` |
| `not_started` chưa bắt đầu | có người ở nhóm này (224) | `info` |
| `idle` lâu không dùng | có người ở nhóm này (224) | `info` |

- **Sự cố hỏng kéo dài** cần đủ ba điều:
  - lần hỏng đầu và lần hỏng cuối cách nhau từ 30 phút;
  - có từ hai người gặp, hoặc có việc nền của app gặp. Một người đọc quá nhiều ticket có thể tự hết hạn chờ. Chỉ đếm người tự mình gặp hệ ngoài hỏng, không đếm người nhập sai trùng giờ;
  - lúc này từ nửa số lần gọi không được, **hoặc** hệ đó vượt ngưỡng và có từ 5 người gặp. Chỉ hỏi "có vượt 5% không" thì hai lần chập chờn cách nhau nửa giờ, hay một board hỏng trong nhiều board, đã thành việc nặng.
  - "Không được" tính cả lần bị bảo gọi chậm lại: key AI chung hết hạn mức thì mọi lần gọi đều là loại này và app ngừng dịch, mà trang Tốc độ vẫn ghi 0% hỏng.
- **Sao lưu** hỏng thì app tự thử lại mỗi giờ. Hỏng một lần mà bản tốt gần nhất còn mới thì chưa phải việc nặng.
- **`stuck`** gộp theo lỗi: nhiều người cùng gặp một mã ở một tool là một dòng, kèm tên những người khác cũng gặp mã đó hôm nay mà chưa đủ 3 lần. Lỗi trùng sự cố thì đã nằm trong dòng của hệ ngoài.
- **`app_error`** không tính: sao lưu hỏng (có dòng riêng); file trang không tải được (`asset_failed`, thường là tab mở từ bản cũ sau khi deploy); lỗi không rõ nằm ở đâu trong app (`promise_rejected` không kèm vị trí, có thể do tiện ích trình duyệt); toast không gửi được vì máy không có thông báo (`toast_failed:unsupported_platform`, mỗi issue mới lặp lại một lần).
- `stuck` và `app_error` tính theo ngày VN nên mất lúc nửa đêm: chuyện chiều hôm trước thì xem ở trang Lỗi.

**Số ở menu** là số việc `now` và `look`, kèm số việc `now`. Số này có thể cũ tối đa 2 phút; mở trang thì tính lại ngay và số ở menu theo luôn.

**Thông báo trên máy chạy app:**
- Sau mỗi nhịp đo 5 phút (222), app xem có việc nặng nào chưa báo không. Có thì gửi **một** thông báo gộp mọi việc đó.
- Mỗi việc báo tối đa một lần mỗi ngày VN, và hai lần cách nhau ít nhất 8 giờ (hỏng lúc 23:50 thì không báo lại lúc 0:05). "Mỗi việc" là một hệ ngoài, ổ đĩa, sao lưu, hoặc dữ liệu gốc hỏng; hết rồi bị lại trong ngày thì không báo thêm. Nhớ qua lần khởi động lại.
- Ổ đĩa lấy số vừa đọc, không lấy số đã lưu; hệ ngoài, ổ đĩa, sao lưu xét riêng. Ổ đĩa đầy hay DB hỏng thì không đọc và không ghi được gì, mà đó là lúc cần báo nhất.
- Gửi hỏng thì việc đó coi như chưa báo, thử lại sau một giờ. Máy không có thông báo (không phải Windows) thì không thử lại trong ngày.
- Chỉ nói hệ nào, từ lúc nào, bao nhiêu người, còn bao nhiêu GB. Không có tên người: ai đứng trước máy đó cũng đọc được.

## Acceptance criteria

```gherkin
Scenario: AC-1 Gom việc từ các trang
  Given Jira vượt ngưỡng, có job dịch hỏng hẳn, một người chưa bắt đầu, hai người lâu không dùng
  Then trang có 4 việc, mức `now` trước, rồi `look`, rồi `info`, kèm đúng người và số của các trang kia
  When không có gì
  Then danh sách trống

Scenario: AC-2 Hệ ngoài hỏng kéo dài
  When Jira hỏng với hai người từ 16:20 tới 16:50 và nửa số lần gọi không được
  Then dòng Jira là việc nặng
  When lần hỏng cuối là 16:49
  Then dòng Jira chỉ là việc cần xem
  When chỉ một người gặp, dù kéo dài
  Then chỉ là việc cần xem
  When một người gặp Jira hỏng, một người khác chỉ nhập sai trong lúc đó
  Then chỉ là việc cần xem
  When 9% lần gọi hỏng và 11 người bị
  Then là việc nặng
  When 9% lần gọi hỏng và 4 người bị
  Then chỉ là việc cần xem
  When lượt quét GitHub nào cũng hỏng trong 30 phút
  Then dòng GitHub là việc nặng, dù không có tên ai
  When key AI chung hết hạn mức, mọi lần gọi đều bị bảo chậm lại
  Then dòng AI là việc nặng

Scenario: AC-3 Ổ đĩa và sao lưu
  When ổ đĩa còn đúng 5 GB
  Then không nêu
  When còn 4 GB
  Then là việc cần xem
  When còn dưới 2 GB
  Then là việc nặng
  When sao lưu vừa hỏng, bản tốt gần nhất 24 giờ trước
  Then là việc cần xem
  When bản tốt gần nhất đã quá 26 giờ, chưa có bản nào, hoặc dữ liệu gốc hỏng
  Then là việc nặng

Scenario: AC-4 Người bị kẹt
  When hoa-le bị báo sai token 5 lần, đều ngoài sự cố, và 9 người khác cũng gặp mã đó
  Then có một dòng, có hoa-le với 5 lần, và tên 9 người kia
  When cả 5 lần trùng sự cố Jira
  Then không có dòng này

Scenario: AC-5 Lỗi của app
  When cùng một lỗi của app xảy ra 3 lần, dù ở ba người hay ở việc nền
  Then có một dòng, kèm số lần, tên những người gặp và các mã đó
  When đó là sao lưu hỏng, file trang không tải được, lỗi không rõ vị trí, hoặc máy không có thông báo
  Then không có dòng này

Scenario: AC-6 Số ở menu
  Then số ở menu bằng số việc nên làm ngay và cần xem, kèm số việc nên làm ngay
  When chỉ có việc để biết
  Then số là 0
  When hỏi lại trong vòng 2 phút
  Then trả số cũ, không đọc lại số đo
  When admin mở trang
  Then số ở menu theo đúng trang vừa hiện

Scenario: AC-7 Thông báo việc nặng
  When Jira hỏng kéo dài
  Then máy chạy app hiện một thông báo nêu Jira, từ lúc nào, bao nhiêu người, bấm vào mở trang Cần xử lý
  And thông báo không có tên người
  When 5 phút sau vẫn hỏng, hoặc app vừa chạy lại
  Then không báo nữa
  When sang ngày mới và đã quá 8 giờ mà vẫn hỏng
  Then báo lại
  When cùng lúc có thêm ổ đĩa sắp đầy
  Then hai việc nằm trong một thông báo
  When DB hỏng nên không đọc được số đo
  Then vẫn báo được ổ đĩa sắp đầy và dữ liệu hỏng

Scenario: AC-8 Gửi thông báo hỏng
  When máy không hiện được thông báo
  Then app vẫn chạy bình thường, lỗi được ghi vào sổ lỗi của app
  And một giờ sau thử lại, và báo được thì tính là đã báo

Scenario: AC-9 Chỉ admin
  When member đọc trang hoặc số ở menu
  Then 403
  When chưa đăng nhập
  Then 401

Scenario: AC-10 Trang Cần xử lý (phần f)
  When admin mở trang
  Then câu đầu trang nói có bao nhiêu việc cần xem, mấy việc nên làm ngay
  And mỗi dòng nói chuyện gì, vì sao được nêu, và một nút dẫn tới chỗ xử lý
  And việc để biết nằm ở nhóm riêng cuối trang
  And không có việc nào thì nói rõ là không có

Scenario: AC-11 Số ở menu (phần f)
  Then mục Cần xử lý có số việc, đổi kiểu khi có việc nên làm ngay, và không có số khi số là 0
  And member không thấy mục này

Scenario: AC-12 Báo người bị ảnh hưởng (phần f)
  When admin bấm "Báo N người" ở dòng hệ ngoài
  Then hộp soạn tin mở với đúng những người đó, trừ chính admin và tài khoản khoá
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-5 | unit | `apps/app/src/contexts/monitoring/domain/attention.test.ts`, `apps/app/src/contexts/monitoring/application/attention.test.ts` | b |
| AC-6 | unit | `apps/app/src/contexts/monitoring/application/attention.test.ts`, `apps/app/src/server/monitoring/attention-api.test.ts` | b |
| AC-7, AC-8 | unit | `apps/app/src/contexts/monitoring/application/notify-severe.test.ts`, `apps/app/src/server/monitoring/attention-api.test.ts`, `apps/app/src/composition-root.attention.wiring.test.ts` | b |
| AC-9 | unit | `apps/app/src/server/monitoring/attention-api.test.ts` | b |
| AC-10 – AC-12 | e2e | `e2e/specs/227-attention-page.spec.ts` | f |

## Hợp đồng API
Hai route `GET` của tool `admin`, `Cache-Control: no-store`. Giờ là ISO UTC, dung lượng là byte. `Person`, `Outage`, `Service` ở spec 225; `SlowRoute` là phần tử của `app.routes` ở spec 226.

| Route | 200 |
|---|---|
| `GET /api/admin/attention` | `Attention` |
| `GET /api/admin/attention/count` | `{ "count": 4, "severe": 1 }` |

```
Attention = {
  today: "YYYY-MM-DD",
  checkedAt: string,                       // lúc tính
  count, severe: number,                   // như route `count`: `now` + `look`, và riêng `now`
  items: Item[]                            // theo mức, rồi theo thứ tự ở mục Luật
}

Item = { id: string, level: "now" | "look" | "info" } & (     // `id` ổn định giữa hai lần tải
  { kind: "service", service: Service, over: boolean, failedPercent: number,   // ngưỡng
    now: { from, calls, failed, limited, percent: number | null },
    outage: Outage | null }
| { kind: "disk", freeBytes, totalBytes: number | null, limitBytes }
| { kind: "backup", reason: string, lastGoodAt: string | null }
| { kind: "stuck", tool, code, people: [{ person: Person, count, firstAt, lastAt }], others: Person[] }
| { kind: "queue", over, paused: boolean, waiting, longestWaitMs: number | null, waitMinutes, failed, later }
| { kind: "app_slow", over: boolean, percent: number | null, slowMs, slowPercent, routes: SlowRoute[] }   // chỉ route vượt ngưỡng
| { kind: "app_error", count, people: Person[], errors: [{ tool, kind, code, source, count, lastAt }] }
| { kind: "not_started", startDays, people: Person[] }
| { kind: "idle", idleDays, people: [{ person: Person, lastUsedDaysAgo: number | null }] }
)
```

- Mỗi hệ ngoài một dòng, mỗi (tool, mã) bị kẹt một dòng; các loại khác nhiều nhất một dòng.
- `queue.failed` ở đây không gồm job hỏng vì key riêng của người yêu cầu, nên có thể nhỏ hơn số ở trang Tốc độ.
- Ba chỗ thêm hoặc đổi ở hợp đồng cũ (chưa có màn hình nào dùng): `Outage.unattributed` và `Outage.directPeople` (225, 226), `sources[].errors[].people` thành danh sách tên và thêm `lastAt` (225), `queue.failedOwnKey` (226).
- Lỗi khác: `401`, `403` như mọi route `admin`.

### Để phần `f` lưu ý
- Đường của trang phải là **`/admin/attention`**: thông báo trên máy mở đúng địa chỉ đó (`ATTENTION_PAGE_PATH`). Đừng deploy phần `b` mà chưa có trang này: bấm thông báo sẽ ra màn không tìm thấy.
- Câu đầu trang dùng `count` và `severe`. Nhóm: Nên làm ngay (`now`), Cần xem (`look`), Để biết (`info`). Canvas tính cả người lâu không dùng vào số 6 và để chung ở "Cần xem": đã đổi, lý do ở mục Luật.
- Số ở menu: hỏi lại mỗi 5 phút và khi quay lại tab. Không có tín hiệu đẩy. Đừng theo nhịp 3 giây của huy hiệu Tình trạng. Sau khi tải trang thì đặt số ở menu theo `count`, `severe` của trang.
- `service`: có `outage` thì nói "từ <from>, lần lỗi gần nhất lúc <to>", số người từ `outage.people`; không có thì chỉ nói tỷ lệ, và không có ai để báo. Không nói hệ ngoài "đang hỏng hẳn" hay "đã ổn". `now.percent` là 0 mà `now.limited` lớn: hệ ngoài bảo gọi chậm lại, với AI thường là hết hạn mức của key chung.
- Nhiều dòng `service` cùng mức `now`: thường là mạng của máy chạy app.
- `backup.reason`: bảng câu chữ đã có ở trang Tình trạng (`BackupProblem`). `corrupt` thì nói đừng xoá các bản sao lưu cũ. `low_disk` thường đi cùng dòng `disk`.
- `disk.freeBytes` là số đọc gần nhất, trễ tối đa 5 phút; app vừa chạy lại thì có thể là số của lần chạy trước.
- `stuck`: `others` không trống thì chắc không phải lỗi riêng của từng người. App không biết ai đã qua được lỗi: nói "lần cuối lúc", không nói "chưa làm được".
- `queue.over: false` mà `failed` lớn hơn 0: job hỏng có thể từ lâu, dẫn sang `/queue` để dịch lại hoặc huỷ.
- `app_error` có mã `translate_failed:not_configured` là chưa cấu hình AI: dẫn sang Cài đặt AI, đừng ghi "app lỗi". `notice_failed` là thông báo trên máy không gửi được.
- `app_slow` với `over: false`: số của 7 ngày, sửa xong vẫn còn đó vài ngày.
- `idle`, `not_started`: nút dẫn sang Mức sử dụng, nơi có "Soạn tin hỏi thăm". Danh sách có thể có chính admin đang xem.
- Người nhận điền sẵn: `userId`, bỏ chính người đang xem và người `locked`, truyền bằng trạng thái của router (spec 223, "Để phần `f` lưu ý").
- Dòng "Board không ai mở" trên canvas là của 228.
- Harness: `POST /__test__/attention/check` chạy một lượt xét, thông báo nằm ở `GET /__test__/toasts` (`Harness` đã có hàm đọc toast); app fake không giữ số ở menu 2 phút. Chưa có hàm trong fixture `Harness` vì phần `b` không đụng `e2e/`.

### Để 228, 232 lưu ý
- Thêm loại việc mới (board không ai mở, góp ý chưa trả lời): thêm một kiểu trong `apps/app/src/contexts/monitoring/application/attention.ts` và một dòng ở `GetAttention`. Việc nào chỉ người khác mới làm mất được thì để mức `info`.

## Tác động domain
- Thuật ngữ mới: Việc cần xử lý, Mức của việc, Việc nặng, Thông báo việc nặng (`docs/domain/ubiquitous-language.md`).
- Port mới, composition root cài: `BackupHealth` (trạng thái của `PeriodicBackup`), `MachineNotifier` (nối sang bộ gửi toast có sẵn của translator, nên đổi máy chỉ phải thêm một `Notifier`). Port đổi: `TranslateQueue` thêm `failedOwnKey`. `MeasureMachine` thêm `afterBeat`.
- Không migration: dấu đã báo nằm ở `SettingStore`, khoá `monitoring.severeNotices`.
- ADR: bổ sung 227 trong `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Theo canvas của epic, artboard "Cần xử lý". Bước design của phần `f` chốt chi tiết; các chỗ canvas khác dữ liệu ghi ở "Để phần `f` lưu ý".

## Hiệu năng
- Cỡ dữ liệu: đọc 7 ngày số đo và sổ lỗi, 30 ngày lượt dùng, như ba trang kia cộng lại (sổ lỗi đọc hai lần). Đo thử trên máy cloud, SQLite trong RAM, 5 nghìn dòng lỗi, chưa có lượt dùng: mở trang khoảng 45 ms, một lượt xét việc nặng khoảng 25 ms. Ở 100 nghìn dòng lỗi (gần trần): khoảng 1 giây và 0,4 giây, app đứng trong lúc đó.
- Mở màn hoặc bấm nút phát bao nhiêu request: mở trang một `GET`. Mỗi tab admin hỏi số ở menu mỗi 5 phút; server tính lại nhiều nhất 2 phút một lần dù bao nhiêu tab. Không gọi hệ ngoài. Response dưới 20 KB.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy ở cỡ dữ liệu dự kiến.

## Ngoài phạm vi
- Nút "đã xong", ẩn hay hoãn một dòng.
- Báo qua Slack, email, điện thoại; chỉnh các con số ở mục Luật trên màn hình.
- Thông báo trên macOS: đi theo bộ gửi toast của app, hôm nay mới có Windows.
- Vấn đề môi trường của translator (`gh`, Claude CLI, lượt quét trễ): trang Tình trạng đã có huy hiệu riêng.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: mức của từng loại việc, khi nào được báo lại.
2. `GetAttention`, `AttentionBoard`; `NotifySevere` chạy sau nhịp đo; hai port mới.
3. Route, lắp ở `composition-root.ts`, harness, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 12 AC, phần b giữ AC-1 – AC-9 |
| 1b Tư vấn | 2026-12-30 | advisor (solution, `general-purpose` theo `solution-advisor.md`): giữ khung, sửa 8 chỗ. Quyết: nhận gần hết: xét ngay sau nhịp đo với số vừa đọc, đánh dấu sau khi gửi, tính cả lần bị bảo chậm lại, "từ nửa số lần gọi", mức `info` không tính vào số, bỏ job hỏng vì key riêng, 5 GB / 2 GB, danh sách tên. Khác hai chỗ: vẫn coi là nặng khi vượt ngưỡng và từ 5 người gặp (canvas: 9%, 11 người là "Nặng"); không đòi nặng ở hai nhịp liền nhau, vì sự cố đã phải kéo dài 30 phút |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`): hai route, luật ở `domain/attention.ts`, `NotifySevere`, harness `POST /__test__/attention/check`. Không migration |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md`, kèm vai solution-advisor. CHANGES_REQUESTED: 0 must-fix, 4 should-fix (đếm cả người nhập sai trùng giờ vào "từ hai người"; `key_unavailable` cũng có thể do admin; key AI hết hạn mức giữa giờ bị báo trễ tới một giờ; bảy đột biến còn sống), 1 nit. Đã sửa hết; phần sửa orchestrator tự soát |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e, kiểm migration xanh. e2e do CI của PR #60 chạy |
| User duyệt | 2026-12-30 | Giữ nguyên cả 8 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
