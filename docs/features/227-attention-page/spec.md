# 227 — Trang Cần xử lý và thông báo việc nặng

- Trạng thái: done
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
  Then câu đầu trang nói có bao nhiêu việc cần xử lý, mấy việc nên làm ngay
  And mỗi dòng nói chuyện gì, cần làm gì, vì sao được nêu, và có nút dẫn tới chỗ xử lý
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
Hai route `GET` của tool `admin`, `Cache-Control: no-store`. Giờ là ISO UTC, dung lượng là byte. `Person`, `Outage`, `Service` ở spec 225; `SlowRoute` là phần tử của `app.routes` ở spec 226. `stuck.people[].toldAt` và phần đã báo ai của `Outage` thêm ở spec 234.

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
Canvas: https://claude.ai/artifact/QFHxRZKm57jhNW4CRanHmP (17 artboard). Đường dẫn trang: `/admin/attention`. Số liệu và tên trên canvas là giả. Chỗ nào canvas khác bảng dưới đây thì theo bảng.

### Bố cục
- Topbar h1 "Cần xử lý", rồi câu đầu trang (`t-title-page`), câu khuyên nếu có (`t-body`), dòng ghi chú mờ (`t-meta`).
- Ba nhóm h2, nhóm trống thì ẩn:
  - **Nên làm ngay:** khối nền `--status-failed-bg`, điểm nhấn màu duy nhất của trang.
  - **Cần xem**
  - **Để biết:** cuối trang, có dòng "Không cần làm ngay, nên không tính vào số ở menu."
- Mỗi dòng có hai cột. Trái: chuyện gì (h3 `t-body-strong`), cần làm gì (`t-body`), vì sao (`t-meta`, `--ink-muted`). Phải: nút "Báo N người" nếu có, rồi link đích. Dưới 900px xếp dọc.
- Không gắn huy hiệu mức trên từng dòng vì tên nhóm đã nói bằng chữ.
- Chừa chỗ cho story 234: dòng "đã báo" nằm ở cột phải, phía trên nút.
- Giữ thứ tự API trả về trong mỗi nhóm.

**Artboard:**

| Nhóm | Tên |
|---|---|
| Trang đủ loại việc | `Main`, `Toi`, `Hep` (480), `HepToi` |
| Câu đầu trang | `NhieuHe`, `KhongGap`, `ChiDeBiet`, `Trong` |
| Tải và lỗi | `LoiCapNhat`, `DangTai`, `LoiTai` |
| Mọi biến thể câu chữ | `BienTheHeNgoai`, `BienTheMay`, `BienTheApp`, `BienTheDeBiet` |
| Số ở menu | `Menu`, `MenuToi` |

### Copy đầu trang

| Trường hợp | Câu chính |
|---|---|
| count = 0 | Không có việc nào cần xử lý |
| severe = 0 | {count} việc cần xem, chưa việc nào phải làm ngay |
| severe = count | {count} việc nên làm ngay |
| còn lại | {count} việc cần xử lý, trong đó {severe} việc nên làm ngay |

**Câu khuyên (tối đa một):**
- Trống hẳn: "App tự xem GitHub, Jira, Slack, AI, ổ đĩa, sao lưu, lỗi, tốc độ và người dùng. Có việc thì trang này và số trên menu sẽ báo."
- count = 0 nhưng còn việc để biết: "Bên dưới là vài điều nên biết, lúc nào rảnh thì xem."
- Từ 2 hệ ngoài trở lên cùng mức `now`: "Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước." Không tính hệ bị bảo gọi chậm lại nhiều hơn hỏng, key AI bị từ chối, hay GitHub CLI chưa cài, chưa đăng nhập, thiếu quyền.

**Dòng ghi chú:** "Tính lúc HH:mm. Hết nguyên nhân thì dòng tự mất, không cần đánh dấu đã xong. Số đo trễ tối đa 5 phút." Khi trống hẳn: "Tính lúc HH:mm. Số đo trễ tối đa 5 phút."

**Tải và lỗi:**
- Đang tải: "Đang tải số liệu…"
- Tải lỗi: "Không tải được số liệu" / "Kiểm tra app còn chạy rồi thử lại." / nút "Thử lại"
- Cập nhật lỗi: "Chưa cập nhật được. Đang hiện số liệu của lần tải trước."

### Copy từng dòng
T = chuyện gì, L = cần làm gì, V = vì sao, N = nút và đích. Giờ: "HH:mm", "HH:mm hôm qua", hoặc "HH:mm ngày dd/MM".

#### service, đang có sự cố
- **T:** "{Hệ} lỗi từ {from}, lần lỗi gần nhất lúc {to}". Khi `limited > failed`, hoặc `failed = 0` và mã đầu kết thúc bằng `rate_limited`: "{Hệ} bảo app gọi chậm lại từ {from}, lần gần nhất lúc {to}".
- **L, phần nguyên nhân** (nếu có, đứng trước):
  - Key AI (`key_rejected`, `access_denied`): "Key AI chung bị từ chối hoặc thiếu quyền: kiểm tra hay thay key ở Cài đặt AI."
  - AI bị giới hạn: "Thường là key AI chung hết hạn mức: kiểm tra hạn mức, hoặc thay key ở Cài đặt AI."
  - Hệ khác bị giới hạn: "{Hệ} đang giới hạn số lần app được gọi."
  - `not_authenticated`: "GitHub CLI trên máy chạy app chưa đăng nhập. Đăng nhập lại trên máy đó."
  - `scope_missing`: "Token của GitHub CLI trên máy chạy app thiếu quyền. Cấp lại quyền trên máy đó."
  - `gh_not_found`: "Máy chạy app chưa cài GitHub CLI. Cài, đăng nhập rồi khởi động lại app."
- **L, phần báo người** (N là số người còn lại sau khi bỏ mình và tài khoản khoá):
  - N ≥ 1 và (`directPeople` ≥ 2 hoặc `unattributed` > 0, tức việc app tự chạy cũng hỏng nên không riêng ai): "Chưa báo thì nên báo {N} người bị ảnh hưởng, để họ biết không phải lỗi của mình."
  - N ≥ 1, `directPeople` < 2 và `unattributed` = 0: "Mới một người gặp: xem nguyên nhân trước rồi hãy quyết có báo không."
  - N = 0: "Thử mở {Hệ} trên máy chạy app. Không vào được thì do {Hệ} hoặc do mạng." Riêng AI: "Xem nguyên nhân ở trang Lỗi."
  - Hai câu cuối bỏ đi nếu nguyên nhân đã có đích riêng (Cài đặt AI hoặc Tình trạng).
- **V, câu 1:**
  - "Hỏng {failed} trong {calls} lần gọi từ {now.from} tới giờ ({percent}%, ngưỡng {failedPercent}%)." Ngoặc chỉ có khi `over`; nếu số làm tròn bằng ngưỡng thì ghi "hơn 5%".
  - Bị giới hạn: "{limited} trong {calls} lần gọi từ … tới giờ bị bảo chậm lại." và nếu có, "{failed} lần khác bị hỏng."
  - Hỏng là chính mà cũng có lần bị giới hạn: thêm "{limited} lần khác bị bảo gọi chậm lại."
  - calls = 0: "Chưa có lần gọi nào từ … tới giờ."
  - Không lần nào hỏng: "{calls} lần gọi từ … tới giờ đều được."
- **V, câu 2:** "{n} người bị ảnh hưởng[, tính cả bạn][, tính cả {k} người đã khoá][, tính cả bạn và {k} người đã khoá]." Nếu N = 0 thêm "Không có ai khác để báo." Chỉ việc nền gặp thì thay bằng "Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo."
- **N:** "Báo {N} người" (chỉ khi N ≥ 1), rồi link "Xem nguyên nhân ở trang Lỗi" → `/admin/errors`. Key hoặc giới hạn AI: "Mở Cài đặt AI" → `/admin/ai-settings`. Ba lỗi GitHub CLI: "Mở Tình trạng" → `/status`.

#### service, vượt ngưỡng nhưng chưa thành sự cố
- **T:** "{Hệ} hỏng {failed} trong {calls} lần gọi từ {now.from} tới giờ"
- **L:** "Chưa thành sự cố nên chưa cần báo ai. Xem mấy ngày trước có bị không ở trang Tốc độ."
- **V:** "Tỷ lệ hỏng {percent}%, ngưỡng {failedPercent}%." (cộng câu "lần khác bị bảo gọi chậm lại" nếu có)
- **N:** "Mở trang Tốc độ" → `/admin/speed`

#### disk
- **T:** "Ổ đĩa của máy chạy app chỉ còn {x} GB" (làm tròn **xuống** 1 số lẻ)
- **L:** "Xoá bớt file không cần trên ổ chứa dữ liệu của app cho tới khi trống hơn {limit} GB. Đừng xoá gì trong thư mục dữ liệu của app."
- **V:** "Cả ổ {total} GB, app nhắc từ khi còn dưới {limit} GB. Hết chỗ thì app không lưu và không sao lưu được dữ liệu. Dòng “File log” ở cuối trang Tình trạng cho biết đó là ổ nào." Không có `totalBytes` thì bắt đầu bằng "App nhắc từ khi…".
- **N:** "Mở Tình trạng" → `/status`

#### backup (N: "Mở Tình trạng" → `/status`)

| Lý do | T | L |
|---|---|---|
| `corrupt` | Dữ liệu của app có thể đã hỏng | Chưa khởi động lại app hay máy, chưa deploy, và đừng xoá các bản sao lưu cũ. Mở Tình trạng để xem cách khôi phục. |
| `low_disk` | Không sao lưu được dữ liệu vì ổ đĩa gần đầy | Xoá bớt file không cần trên ổ chứa dữ liệu của app, đừng xoá gì trong thư mục dữ liệu của app. App tự thử lại mỗi giờ. |
| `busy` | Không sao lưu được vì chương trình khác đang giữ file dữ liệu của app | Đóng chương trình đang mở file đó trên máy chạy app, ví dụ phần mềm xem SQLite. App tự thử lại mỗi giờ. |
| khác, `look` | Lần sao lưu dữ liệu gần nhất bị lỗi | Chưa cần làm gì: app tự thử lại mỗi giờ. Vài giờ nữa vẫn còn dòng này thì mở Tình trạng xem mã lỗi. |
| khác, `now` | như trên | Mở Tình trạng để xem mã lỗi và cách sửa. App vẫn tự thử lại mỗi giờ. |

**V:** "Bản sao lưu tốt gần nhất: {giờ}." Mức `now` và không phải `corrupt` thì thêm ", đã hơn một ngày" trước dấu chấm. Chưa có bản nào: "Chưa có bản sao lưu định kỳ nào."; riêng `corrupt` thêm "Có thể còn bản sao lưu lúc deploy."

#### stuck
- **T, một người:** "{tên} gặp lỗi “{nhãn}” {n} lần hôm nay". Chính mình thì "{tên} (bạn)".
- **T, nhiều người:** "{a} và {b} gặp đi gặp lại lỗi “{nhãn}” hôm nay". Trên 3 người: "{n} người gặp đi gặp lại lỗi…".
- **L:**
  - Một người, không có `others`: "Nên hỏi {tên} đang vướng gì ở {tool}."
  - Chính mình: "Đây là tài khoản của bạn, không cần nhắn ai."
  - Tài khoản khoá: "Tài khoản này đang khoá nên không nhận được tin."
  - Có `others`: "{k} người khác cũng gặp hôm nay, nên có thể không phải lỗi riêng của ai. Tìm nguyên nhân chung ở trang Lỗi trước khi hỏi từng người."
  - Nhiều người, không có `others`: "Nhiều người cùng gặp nên có thể không phải lỗi riêng của ai. Tìm nguyên nhân chung ở trang Lỗi trước khi hỏi từng người."
- **V, một người:** "Ở {tool}, lần cuối lúc {giờ}."
- **V, nhiều người:** "Ở {tool}: {a} {n} lần, lần cuối lúc {giờ}; {b} …" (tối đa 3 người, rồi "; và {k} người khác").
- **V, nối tiếp:** nếu có `others`, "Cũng gặp: {tối đa 5 tên} và {k} người khác."; luôn kết bằng "App không biết sau đó đã được chưa. Dòng này tự mất lúc nửa đêm."
- **N:** một người, không có `others`: "Xem từng lần của {tên}" → `/admin/errors/{userId}`. Còn lại: "Mở trang Lỗi" → `/admin/errors`.

#### queue (N: "Mở Hàng đợi dịch" → `/queue`)
- **Vượt ngưỡng:**
  - T: "{waiting} bản dịch đang chờ, lâu nhất {thời gian}" (bằng đúng ngưỡng sau làm tròn thì "hơn 15 phút")
  - L: "Mở Hàng đợi dịch để xem đang kẹt ở bản nào." Nếu trang cũng có dòng AI: "Có thể do AI đang lỗi, xem dòng AI ở trên. AI chạy lại thì app tự dịch tiếp."
  - V: "App nhắc khi có bản chờ quá {waitMinutes} phút." Có `later` thì thêm "{later} bản dịch chưa được, app đang hẹn giờ thử lại." Có `failed` thì thêm "Ngoài ra {failed} bản đã hỏng hẳn, có thể từ lâu."
- **Chỉ có bản hỏng:**
  - T: "{failed} bản dịch hỏng hẳn"
  - L: "Bấm “Dịch lại” ở Hàng đợi dịch. Bản nào huỷ thì app cũng thôi tự dịch issue đó."
  - L khi đang tạm dừng: "Bấm “Dịch lại” ở Hàng đợi dịch. Hàng đợi đang tạm dừng, nên phải bật lại thì app mới dịch."
  - V: "Có thể từ lâu, không chắc là hôm nay. App chỉ tự dịch lại khi issue trên GitHub đổi. Không tính bản hỏng vì key AI riêng của người yêu cầu." Có `later` thì thêm câu `later` như trên.

#### app_slow (N: "Mở trang Tốc độ" → `/admin/speed`)
- **`over` đúng:**
  - T: "Hôm nay app chậm: {percent}% request lâu hơn {s} giây" (bằng ngưỡng sau làm tròn thì "hơn 5%")
  - L: "Chép bảng Việc chậm nhiều nhất ở trang Tốc độ rồi gửi người viết app."
  - V: "App nhắc khi quá {slowPercent}%. Không tính lúc app chờ GitHub, Jira, Slack và AI." Có `routes` thì thêm "Hay chậm nhất là ở {tool}."
- **`over` sai:**
  - T: "Một việc của {tool} hay chậm" hoặc "{n} việc trong app hay chậm"
  - L: "App nói chung vẫn nhanh. Khi rảnh, chép bảng Việc chậm nhiều nhất ở trang Tốc độ gửi người viết app."
  - V: "[Ở {tool}. ]Tính trong 7 ngày qua, nên sửa xong dòng này vẫn còn vài ngày." (phần trong ngoặc chỉ khi nhiều việc)

#### app_error
- **Lỗi thường** (N: "Mở trang Lỗi" → `/admin/errors`):
  - T: "Lỗi “{nhãn}” lặp lại {n} lần hôm nay" hoặc "{k} lỗi của app lặp lại hôm nay, tổng cộng {n} lần"
  - L: "Cần người viết app sửa. Mở trang Lỗi, dòng Lỗi của app, để chép rồi gửi họ."
  - V: "Ở {tool}." hoặc "“{nhãn}” {n} lần, …" (tối đa 3, rồi " và {k} lỗi khác"); "Lần cuối lúc {giờ}."; "Người gặp: {tối đa 5 tên}." hoặc "Không gắn với tài khoản nào."; "Dòng này tự mất lúc nửa đêm, kể cả khi chưa sửa."
- **`translate_failed:not_configured`** (N: "Mở Cài đặt AI" → `/admin/ai-settings`, rồi "Mở Tình trạng" → `/status`; mã này cũng phát ra khi file cấu hình Claude CLI thiếu hoặc sai):
  - T: "Chưa cấu hình xong AI nên app chưa dịch được"
  - L: "Điền cho đủ ở Cài đặt AI. Nếu dịch bằng Claude CLI thì xem khối Claude CLI ở trang Tình trạng. Xong thì app tự dịch tiếp."
  - V: "App thử {n} lần hôm nay đều không được, lần cuối lúc {giờ}. Cấu hình xong thì dòng này vẫn còn tới nửa đêm."
- **`notice_failed`** (và `toast_failed`) (N: "Mở trang Lỗi"):
  - T: "Máy chạy app không hiện được thông báo"
  - L: "Xem thông báo của Windows có đang tắt trên máy đó không. Khi chưa sửa, việc nên làm ngay chỉ hiện ở trang này và ở số trên menu."
  - V: "Hỏng {n} lần hôm nay, lần cuối lúc {giờ}. Dòng này tự mất lúc nửa đêm, kể cả khi chưa sửa."
- **Lẫn nhau:** ưu tiên lỗi thường, rồi cấu hình AI, rồi thông báo. Loại còn lại nối vào cuối L: "AI cũng chưa cấu hình xong nên app chưa dịch được." và "Máy chạy app cũng không hiện được thông báo." Nếu lỗi thường đi kèm cấu hình AI thì có thêm link "Mở Tình trạng" (trang đó nói cả hai nguyên nhân).

#### not_started, idle (N: "Mở trang Mức sử dụng" → `/admin/usage`)
- **not_started:**
  - T: "{tên / n người} được cấp tool quá {startDays} ngày mà chưa dùng"
  - L: "Có thể họ vướng lúc bắt đầu. Soạn tin hỏi thăm ở trang Mức sử dụng."
  - V: chỉ khi trên 3 người, "Gồm {tối đa 5 tên} và {k} người khác."
- **idle:**
  - T: "{tên / n người} không dùng app từ {idleDays} ngày trở lên"
  - L: "Có thể họ đang nghỉ hoặc đã chuyển nhóm. Soạn tin hỏi thăm ở trang Mức sử dụng trước khi khoá ai."
  - V: "Lần cuối dùng: {tên} {n} ngày trước; {tên} chưa thấy dùng từ lúc app bắt đầu đếm." (tối đa 5, rồi "; và {k} người khác")
- **Chỉ có chính admin:** L là "Chỉ có bạn, không cần nhắn ai."

### Báo N người (AC-12)
- Mở hộp soạn tin có sẵn bằng `messagePrefillState({ people, body, level: "important" })`.
- `people` là `outage.people` bỏ chính mình và tài khoản khoá; N trên nút đúng bằng số này.
- `body` lấy từ `outageMessage(service, [outage], today, [])` của trang Lỗi và Tốc độ, không viết câu mới.
- N = 0 thì không vẽ nút (không để nút mờ) và nói lý do ở V.
- `aria-label`: "Báo {N} người bị {Hệ} ảnh hưởng". Link nguyên nhân của hệ ngoài: "Xem nguyên nhân ở trang Lỗi: {Hệ}".

### Số ở menu (AC-11)
- Mục "Cần xử lý" đứng **đầu** nhóm Vận hành. Icon mới, lá cờ 16px nét 1,5: `M3.5 14V2.75M3.5 3h9l-2 3.25 2 3.25h-9`.
- Số = `count`. severe = 0 thì tone `info`; severe > 0 thì tone `warning`; count = 0 hoặc chưa tải được lần nào thì không có viên số. Hỏi lại bị lỗi thì giữ số gần nhất.
- Mô tả cho trình đọc màn hình: "{count} việc cần xem" / "{count} việc nên làm ngay" / "{count} việc cần xử lý, trong đó {severe} việc nên làm ngay".
- Nhóm gập, menu thu gọn và khung mở ra dùng cơ chế gộp sẵn có. Màn hẹp: chấm ở nút menu chỉ khi có việc nên làm ngay.

### testid
- **Trang:** `attention-page`, `attention-summary`, `attention-advice`, `attention-note`, `attention-refresh-error`, `attention-loading`, `attention-error`, `attention-retry`
- **Nhóm:** `attention-group` (`data-level`)
- **Dòng:** `attention-item` (`data-kind`, `data-level`, `data-id`), `attention-item-title`, `attention-item-todo`, `attention-item-why`, `attention-message` (`data-service`), `attention-link`
- **Menu:** `nav-attention`, `nav-attention-alert` (`data-tone`, thuộc tính mới)

### Tái dùng và CSS
- **Dùng lại:** `Operations.module.css`, `LoadState testId="attention"`, `StatusBadge tone="warning" role="status"`, `Button`, `recipientsOf`, `joinNames`, `codeLabel`, `clockText`, `toolName`, các hàm định dạng số.
- **CSS mới**, chỉ một file nhỏ:
```css
.now { padding: var(--space-4) var(--space-4) 0; border-radius: var(--radius-lg); background: var(--status-failed-bg); }
.items { list-style: none; margin: 0; padding: 0; }
.att { display: grid; grid-template-columns: minmax(0, 720px) minmax(176px, 1fr); gap: var(--space-3) var(--space-8); padding: var(--space-4) 0; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
.att > div:first-child { display: flex; flex-direction: column; gap: var(--space-1); }
.att > .actions { align-self: start; }
@media (max-width: 899px) { .att { grid-template-columns: minmax(0, 1fr); } }
@media (min-width: 900px) { .now { margin-inline: calc(-1 * var(--space-4)); } }
```
- **Token:** không thiếu.

### Quyết ở GATE 2
Orchestrator duyệt 2026-12-31 theo quyền uỷ của chiến dịch.
- Nhận: mục Cần xử lý đứng đầu nhóm Vận hành (khoá lại danh sách menu ở e2e 224, 225, 226, chỉ thêm `"nav-attention"`); câu đầu trang nói "cần xử lý" khi có cả hai mức; trang tự tải lại mỗi 5 phút, và khi đang ở trang thì số ở menu lấy theo trang; "Tính lúc" lấy từ `checkedAt`; câu khuyên kiểm tra mạng; hai link khi `app_error` lẫn cấu hình AI.
- Nhận: thêm nhãn `notice_failed` "Không hiện được thông báo trên máy chạy app"; thêm `/admin/attention: null` vào `ROUTE_USAGE`; nâng trần bundle theo số đo thật.
- Sửa so với canvas: "App lỗi “…” n lần hôm nay" thành "Lỗi “…” lặp lại n lần hôm nay" (nhãn "App gặp lỗi ngoài dự tính" làm câu bị lặp); "đang bị ảnh hưởng" thành "bị ảnh hưởng" (sự cố có thể đã ngớt).
- Giữ thứ tự của API: "Dữ liệu của app có thể đã hỏng" đứng sau hệ ngoài và ổ đĩa trong nhóm Nên làm ngay.
- Không làm: "đã báo ai, lúc nào" (234).

### Luật ghép câu
- Ghép tên: "a", "a và b", "a, b và c". Quá giới hạn thì "a, b, c, d, e và {k} người khác". Tiêu đề nêu tên khi có tối đa 3 người, từ 4 người thì ghi "{n} người".
- T, L, V mỗi phần là một phần tử; các câu trong một phần nối bằng một dấu cách. V rỗng thì không vẽ.
- `{tool}` khi có nhiều route: tên các tool khác nhau theo thứ tự API, ghép như tên người. Riêng "Hay chậm nhất là ở {tool}" chỉ nêu tool của route đứng đầu (làm theo e2e).
- `app_error` lẫn loại: số lần, số lỗi và "Lần cuối" chỉ tính các lỗi thường.
- Chỉ có việc để biết vẫn dùng dòng ghi chú đầy đủ. Số GB tròn thì không có số lẻ.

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
| 2 Design | 2026-12-31 | Designer dựng canvas https://claude.ai/artifact/QFHxRZKm57jhNW4CRanHmP (17 artboard). GATE 2 tự duyệt theo quyền uỷ, xem "Quyết ở GATE 2" |
| 3 Khoá hành vi | 2026-12-31 | `e2e-writer`: 26 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. 224, 225, 226 chỉ thêm `"nav-attention"` vào đầu danh sách menu Vận hành. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-31 | `implementer`: luật chọn câu (`b5e28f66`), trang, số ở menu, nút Báo (`5f12e721`), docs và trần bundle (`1efcf0e7`) |
| 5b Dùng thử | 2026-12-31 | `user-tester` vai admin: xong cả 5 việc. Báo rồi mà dòng vẫn giục báo: đưa vào 234. Để user chọn: cửa sổ thấp thì số ở menu nằm dưới mép; Tình trạng có vấn đề mà trang này không nhắc. "File log" không thấy là do app giả |
| 5c Soát màn thật | 2026-12-31 | Designer soát: ĐẠT, 0 phải sửa, 3 nên sửa, nhận cả 3; chụp lại sau sửa, orchestrator xem. Chưa chụp: nhiều hệ cùng nặng, menu thu gọn, focus |
| 6 Review phần f, vòng 1 | 2026-12-31 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 4 should-fix (câu "Mới một người gặp" ở việc nặng; chưa cấu hình AI khi dùng Claude CLI; số ở menu đứng yên khi mất mạng; hai hành vi thiếu test), sửa cả 4. Khoá lại e2e 227 theo quyền uỷ (`ef018c2d`) |
| 6 Review phần f, vòng 2 | 2026-12-31 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 0 should-fix, 2 nit đã sửa ở `4b7b6bdf` |
| 6b Có gì mới | 2026-12-31 | `whats-new-writer`: 2 câu; orchestrator sửa tên nhóm menu |
| 5 Verify phần f | 2026-12-31 | Đủ các bước của `pnpm verify` tại chỗ, e2e chia ba phần chạy song song: 2138 e2e (trên `31c56a64`; sau đó chỉ thêm test và docs), 10953 unit, typecheck, khoá, migration, bundle xanh. Trần operations 204 → 211, worklog-assistant 305 → 306, css 37 → 38. E2e 145 AC-6 đỏ một lần ở lượt trước, lượt này xanh. Đóng story |
