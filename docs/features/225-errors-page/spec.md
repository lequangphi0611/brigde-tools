# 225 — Trang Lỗi

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau.

## User story
Là admin, khi có người báo "app lỗi" tôi muốn biết trong vài phút lỗi đến từ đâu, ai đang bị và có phải do người đó làm sai không, để nhắn đúng người và không bảo họ sửa thứ không hỏng.

## Hành trình
**Admin:** mở khu Vận hành, trang Lỗi → câu đầu trang nói hôm nay có bao nhiêu lỗi và phần lớn vì đâu → xem ai đang gặp đi gặp lại một lỗi → xem lỗi đến từ hệ ngoài nào, từ người dùng hay từ app, mỗi nguồn mở ra được danh sách tên → bấm "Báo N người", hộp soạn tin của trang Nhắn tin mở ra với người nhận điền sẵn. Muốn biết một người có làm sai không thì bấm "Xem từng lần": trang lỗi của người đó đặt từng lần lỗi cạnh sự cố hệ ngoài cùng lúc.

## Luật
"Hôm nay" và "7 ngày" (hôm nay và 6 ngày trước) theo ngày giờ VN. Mọi số đếm là **số lần**, lấy từ dòng chi tiết lỗi (221). Hệ ngoài là GitHub, Jira, Slack, AI.

**Sự cố hệ ngoài** (`outage`) ghép từ các lỗi hệ ngoài của cùng một hệ:
- Hai lỗi cách nhau không quá **khoảng nối** thì cùng một đợt. Khoảng nối theo nhịp app tự gọi lại hệ đó: Jira và AI 35 phút (lời nhắc log giờ và job dịch chờ key đều 30 phút mới thử lại), GitHub là chu kỳ quét cộng 15 phút, Slack 15 phút.
- Đợt đó là sự cố khi có **từ hai người** gặp (việc nền của app tính là một người), hoặc kéo dài **từ 5 phút**. Một người gặp một lần chập chờn thì chưa phải sự cố; lỗi vẫn được đếm cho hệ ngoài đó.
- Một board không còn trên GitHub (`github_failed:project_not_found`) thì lượt quét nào cũng lỗi, nhưng GitHub không hỏng: vẫn đếm cho GitHub, không tạo sự cố. Tài khoản GitHub chung bị từ chối hay thiếu quyền thì không ai dùng được GitHub, nên vẫn là sự cố.
- Còn **đang diễn ra** khi lần hỏng cuối cách đây chưa quá khoảng nối. App chỉ biết hệ ngoài hỏng khi có người gọi, nên không nói chắc được là đã ổn.

**Trùng sự cố** chỉ xét lỗi thao tác. Dòng lỗi trùng sự cố khi **cả lần đầu và lần cuối** của nó nằm trong khoảng của sự cố; lỗi có từ trước hoặc còn kéo dài sau đó là vấn đề riêng.
- Mã nói rõ là của một hệ (`jira_check_failed:unauthorized`, `translate_failed:key_rejected` là AI) thì chỉ so với hệ đó, và khoảng của sự cố được nới 15 phút ở hai đầu.
- Mã khác (`invalid_input`) thì so với sự cố đã chạm tới cùng tool, không nới.
- Nhiều sự cố cùng hợp thì lấy sự cố có nhiều lần hỏng hơn.

Bảng mã nào của hệ nào nằm ở `apps/app/src/contexts/monitoring/domain/outage.ts`.

**Nguồn:** mỗi lỗi thuộc đúng một nguồn.

| Nguồn | Gồm |
|---|---|
| `github`, `jira`, `slack`, `ai` | lỗi hệ ngoài của hệ đó, **và lỗi thao tác trùng sự cố của hệ đó**: không kết luận người dùng sai (epic mục 9) |
| `input` người dùng thao tác bị từ chối | các lỗi thao tác còn lại |
| `app` lỗi của app | lỗi hệ thống và trang web hỏng |

**Ai đang gặp đi gặp lại:** một người gặp cùng một mã ở cùng một tool **từ 3 lần** trong hôm nay. Tính lỗi thao tác, lỗi hệ thống và trang web hỏng; lỗi hệ ngoài thì đã có ở nguồn và sự cố. Tài khoản đang khoá không có trong danh sách. **Có thể vì sự cố** khi bỏ các lần trùng sự cố ra thì còn dưới 3 lần; còn từ 3 lần trở lên thì không đổ cho sự cố. Danh sách cũng nói hôm nay có bao nhiêu **người khác** gặp đúng mã đó ở tool đó: Jira từ chối token của cả loạt người thì app không thấy là sự cố, nhưng chắc không phải lỗi của từng người.

App không ghi lúc một người làm **được** việc, nên không biết họ đã qua được lỗi hay chưa: trang chỉ nói lần cuối gặp lúc nào.

## Acceptance criteria

```gherkin
Scenario: AC-1 Sự cố hệ ngoài
  When hai người gặp Jira lỗi lúc 16:20 và 16:30, một người nữa lúc 17:05
  Then có một sự cố Jira từ 16:20 tới 17:05, ba người, kèm mã lỗi và số lần của từng mã
  When 17:40 chưa có thêm lỗi nào
  Then sự cố đó vẫn đang diễn ra; tới 17:41 thì không
  When một người gặp Jira lỗi đúng một lần
  Then không có sự cố, lỗi vẫn được đếm cho Jira
  When một người gặp Jira lỗi lúc 9:00 và 9:05
  Then có sự cố

Scenario: AC-2 GitHub quét thưa
  Given chu kỳ quét 60 phút
  When lượt quét lúc 10:00 và 11:15 đều hỏng
  Then là một sự cố GitHub, không có tên ai
  When một board bị xoá khỏi GitHub nên lượt quét nào cũng báo không tìm thấy board
  Then không có sự cố, lỗi vẫn được đếm cho GitHub

Scenario: AC-3 Lỗi thao tác trùng sự cố
  Given Jira có sự cố từ 16:20 tới 17:12
  When hoa-le bị báo sai token 5 lần từ 16:25 tới 17:12
  Then 5 lần đó thuộc nguồn Jira, hoa-le có trong những người bị sự cố Jira ảnh hưởng, nguồn người dùng nhập sai không có gì
  When người khác nhập sai ở Todo lúc 16:30
  Then lỗi đó vẫn thuộc nguồn người dùng nhập sai
  When AI từ chối key riêng của một người ở Worklog lúc 16:30
  Then lỗi đó không bị coi là do Jira
  When một người bị báo sai token liên tục từ 15:50 tới 16:30, gộp thành một dòng
  Then lỗi đó không bị coi là do Jira, vì có từ trước sự cố

Scenario: AC-4 Ai đang gặp đi gặp lại
  When một người gặp cùng một mã 3 lần trong hôm nay, người khác 2 lần
  Then chỉ người thứ nhất có trong danh sách, kèm số lần và lần cuối
  And 3 lần của hai mã khác nhau, của hai ngày, hay của lỗi hệ ngoài thì không tính

Scenario: AC-5 Có thể vì sự cố
  When cả 5 lần của một người đều trùng sự cố Jira
  Then danh sách nói có thể vì Jira
  When 3 lần trước sự cố và 2 lần trong sự cố
  Then danh sách không đổ cho Jira, và nói 2 trong 5 lần trùng
  When chín người khác cũng bị báo sai token hôm nay mà Jira không có sự cố
  Then danh sách nói có 9 người khác cùng gặp

Scenario: AC-6 Lỗi đến từ đâu
  Then mỗi nguồn có số lần hôm nay, số lần 7 ngày, tên những người gặp hôm nay, và số lần không của ai
  And tổng các nguồn bằng tổng số lỗi, của hôm nay và của 7 ngày
  And nguồn không có lỗi nào trong 7 ngày thì không có trong danh sách
  And mỗi nguồn có các mã lỗi hôm nay, nhiều lần nhất trước, kèm chỗ xảy ra và giờ

Scenario: AC-7 Lỗi hay xảy ra lúc nào
  Then có số lỗi của từng giờ trong 7 ngày theo giờ VN, ngày cũ trước, ngày không có lỗi là 0

Scenario: AC-8 Lỗi của một người
  When admin xem lỗi của hoa-le hôm nay
  Then thấy từng dòng lỗi theo thứ tự thời gian, mỗi dòng nói có trùng sự cố của hệ nào không
  And thấy các sự cố đó, tổng số lần và số lần trùng
  When người đó hôm nay không có lỗi
  Then danh sách trống, vẫn có tên
  When id không có thật
  Then 404 member_not_found

Scenario: AC-9 Chỉ admin
  When member xem một trong hai trang
  Then 403
  When chưa đăng nhập
  Then 401

Scenario: AC-10 Trang Lỗi (phần f)
  When admin mở trang
  Then thấy tổng số lỗi hôm nay, nguồn chiếm phần lớn nếu có, danh sách người gặp đi gặp lại, bảng nguồn và biểu đồ theo giờ
  And số người ở mỗi nguồn mở ra được danh sách tên
  And không có lỗi nào thì nói rõ là hôm nay chưa có lỗi

Scenario: AC-11 Lỗi của app (phần f)
  When admin mở mã lỗi của app
  Then thấy mã, tool, chỗ xảy ra, giờ và số người, và chép được để gửi người viết app

Scenario: AC-12 Trang lỗi của một người (phần f)
  Given mọi lần lỗi của hoa-le đều trùng sự cố Jira
  When admin bấm "Xem từng lần"
  Then trang nói chưa chắc hoa-le sai, và đặt từng lần cạnh khoảng thời gian Jira lỗi

Scenario: AC-13 Soạn tin (phần f)
  When admin bấm "Báo N người" ở một hệ ngoài có sự cố trong hôm nay (đang diễn ra hoặc đã qua), hoặc "Soạn tin" ở trang của một người
  Then hộp soạn tin mở với đúng những người đó, trừ chính admin và tài khoản khoá, mức Quan trọng và nội dung gợi ý sửa được
  When hệ ngoài hôm nay chỉ có lỗi lẻ tẻ, không thành sự cố
  Then không có nút "Báo N người"

Scenario: AC-14 Menu (phần f)
  When admin mở nhóm Vận hành
  Then mục Lỗi nằm giữa Mức sử dụng và Nhắn tin, và sáng ở cả trang Lỗi lẫn trang lỗi của một người
  When member mở app
  Then không thấy mục Lỗi
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-3 | unit | `apps/app/src/contexts/monitoring/domain/outage.test.ts`, `apps/app/src/contexts/monitoring/application/error-overview.test.ts` | b |
| AC-4 – AC-8 | unit | `apps/app/src/contexts/monitoring/application/error-overview.test.ts` | b |
| AC-8, AC-9 | unit | `apps/app/src/server/monitoring/error-overview-api.test.ts` | b |
| AC-2 (chu kỳ quét thật) | unit | `apps/app/src/composition-root.error-overview.wiring.test.ts` | b |
| AC-10 – AC-14 | e2e | `e2e/specs/225-errors-page.spec.ts` | f |

## Hợp đồng API
Hai route `GET` của tool `admin`, `Cache-Control: no-store`. Giờ là ISO UTC. Các trường nói đã báo ai (`told`, `toldAt`) thêm ở spec 234.

| Route | 200 |
|---|---|
| `GET /api/admin/errors` | `ErrorOverview` |
| `GET /api/admin/errors/people/:userId` | `PersonErrors`; id lạ hoặc sai dạng → `404 member_not_found` |

```
Service = "github" | "jira" | "slack" | "ai"
Person  = { userId, username, locked }

ErrorOverview = {
  today: "YYYY-MM-DD",
  total, weekTotal,                        // số lần, hôm nay và 7 ngày
  repeated: [{                             // ai đang gặp đi gặp lại
    person: Person, tool, kind: "input" | "system" | "web", code,
    count, firstAt, lastAt,
    duringOutage: number,                  // bao nhiêu trong `count` lần trùng sự cố
    outage: Service | null,                // có thể vì sự cố của hệ này
    othersToday: number                    // số người khác gặp cùng tool và mã hôm nay
  }],
  sources: [{
    source: Service | "input" | "app",
    today, week,
    people: Person[],                      // gặp hôm nay, theo tên
    unattributed: number,                  // số lần hôm nay không của ai (việc nền)
    errors: [{                             // hôm nay, nhiều lần nhất trước, tối đa 20
      tool, kind, code, source,            // source: route, việc nền, hoặc vị trí trong file JS
      count, people: Person[],
      times: string[],                     // lúc bắt đầu của tối đa 10 dòng gần nhất, cũ trước
      lastAt
    }],
    moreErrors: number                     // còn bao nhiêu nhóm mã không nằm trong `errors`
  }],
  outages: Outage[],                       // của hôm nay (câu dưới), bắt đầu muộn nhất trước
  hours: [{ day: "YYYY-MM-DD", counts: number[24] }],   // 7 phần tử, hôm nay ở cuối, giờ VN
  incomplete: boolean                      // có người chạm trần 300 dòng một ngày (221): số thật cao hơn
}

Outage = {
  service: Service,
  from, to,                                // lần hỏng đầu và cuối; `from` có thể là hôm qua
  ongoing: boolean,
  failures: number,                        // số lỗi hệ ngoài, không gồm lỗi thao tác trùng
  unattributed: number,                    // trong `failures`, số lần không của ai (việc nền)
  codes: [{ code, count }],                // mã của các lỗi hệ ngoài đó, nhiều nhất trước
  people: Person[],                        // gồm cả người có lỗi thao tác trùng
  directPeople: number                     // số người tự mình gặp lần hỏng của hệ ngoài
}

PersonErrors = {
  today, person: Person,
  total, duringOutage,                     // số lần; `duringOutage` gồm cả lỗi hệ ngoài nằm trong sự cố
  errors: [{ tool, kind, code, source, firstAt, lastAt, count, outage: Service | null }],   // cũ trước
  outages: Outage[]                        // các sự cố mà `errors` nhắc tới
}
```

- `repeated`: không do sự cố (`outage: null`) trước, rồi nhiều lần trước.
- `sources`: nhiều lần hôm nay trước, rồi nhiều lần 7 ngày trước.
- `outages`: có lần hỏng trong hôm nay, còn đang diễn ra, hoặc có lỗi hôm nay được tính cho nó (sai token lúc 00:05 khi Jira hỏng tới 23:55).
- Lỗi khác: `401`, `403` như mọi route `admin`.

### Để phần `f` lưu ý
- Từ 224f: trang đặt ở `apps/app/web/src/app/operations/`, mục menu trong nhóm Vận hành, ngay trên Nhắn tin. Trần CSS chỉ còn dư 0,1 kB (33,9/34): story này phải nâng trần kèm lý do hoặc dọn CSS (ADR-0074).
- Nit còn lại của 224f, sửa cùng: gửi lại tin mà lại mất kết nối thì cảnh báo ở `ComposeForm.tsx` không được trình đọc màn hình đọc lại (ẩn khối khi đang gửi).
- Câu đầu trang nói "phần lớn vì Jira" chỉ khi nguồn đầu danh sách là hệ ngoài và `today` của nó quá nửa `total`; "từ 16:20" lấy từ `outages` của hệ đó.
- Lỗi nền lặp theo nhịp quét nên một đêm GitHub hỏng ra hàng trăm lần không ai gặp: khi so "phần lớn", dùng `today - unattributed`.
- `repeated` với `kind` là `system` hay `web` là lỗi của app, không phải của người đó. Chỉ `input` mà `outage: null` và `othersToday: 0` mới gần với "vấn đề riêng".
- `ai_failed:key_rejected` trong `codes` là key chung bị từ chối, admin phải thay key; `ai_failed:timeout` là AI chậm. Hai câu khác nhau.
- Người trong `people` của Jira có thể chỉ mở tab Worklog: app tự đọc Jira cho lời nhắc log giờ.
- Canvas ghi "chưa dùng lại được": app không biết điều đó (mục Luật). Ghi "lần cuối lúc 17:12".
- `ongoing: false` nghĩa là một lúc rồi không ai gặp lỗi nữa, không chắc là hệ ngoài đã ổn. Đừng ghi "đã khắc phục".
- `unattributed` lớn hơn 0: nói rõ có N lần không biết ai bị (quét, dịch tự động, sao lưu).
- `code` là mã máy, cần bảng câu chữ ở web; mã lạ thì hiện nguyên mã. Lỗi web chỉ biết tool và vị trí trong file JS, không biết màn nào: canvas ghi "ở màn Inbox" là chưa có dữ liệu.
- `promise_rejected` không kèm vị trí (`source` là `web`) có thể do tiện ích trình duyệt; `asset_failed` thường là tab mở từ bản cũ (spec 221).
- Một dòng ở trang của một người có thể là nhiều lần (`count`) trong khoảng `firstAt`–`lastAt`.
- Một lần Jira hỏng có thể thành nhiều lần ở cùng một người, mỗi route một lần. Nên nói số người trước số lần.
- Biểu đồ theo giờ: cả dòng lặp tính vào giờ của lần đầu. Tuần đầu sau khi deploy 221, ngày trước lúc deploy cũng là 0.
- Người nhận điền sẵn: `userId` của `people`, bỏ chính người đang xem và người `locked`, truyền bằng trạng thái của router (spec 223, "Để phần `f` lưu ý").
- Trang không có tín hiệu đẩy: tải lại khi mở trang và khi quay lại tab. Lỗi vừa xảy ra hiện sau khoảng một giây.
- Harness: `POST /__test__/errors` dựng lỗi ở giờ bất kỳ, chưa có hàm trong fixture `Harness` vì phần `b` không đụng `e2e/`.

- Tài khoản GitHub chung thiếu quyền là lỗi của GitHub, dù người dùng bấm hay app tự quét (sửa 2026-12-30). Dòng `github_failed:scope_missing` ghi trước đó vẫn nằm ở nguồn `app`; trang chỉ đọc 7 ngày nên tự hết sau một tuần.

### Để 227 lưu ý
- Người cần để ý lấy từ `repeated` có `kind: "input"` và `outage: null` (use case `GetErrorOverview`); `system`, `web` là lỗi app (job dịch thiếu cấu hình tự thử lại mỗi 30 phút, một lần bấm cũng thành 3 lần). Đừng tính lại luật ở chỗ khác.
- Sự cố chỉ có một người chưa đủ để báo việc nặng: người đọc quá nhiều ticket có thể tự hết hạn chờ (spec 221).
- Use case đọc 7 ngày. Số đếm ở menu hỏi thường xuyên thì thêm đường đọc hai ngày, đừng gọi thẳng bản này.
- Sự cố ở đây trả lời "lúc đó hệ ngoài có đang lỗi không". Ngưỡng cảnh báo 5% số lần gọi là của 226, đọc từ số đo tốc độ.

## Tác động domain
- Thuật ngữ mới: Sự cố hệ ngoài, Trùng sự cố, Nguồn lỗi, Lỗi lặp lại (`docs/domain/ubiquitous-language.md`).
- Luật thuần ở `apps/app/src/contexts/monitoring/domain/outage.ts`. Không port mới, không migration; tên người đọc qua `AccountDirectory` (224).
- ADR: bổ sung 225 trong `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Canvas: https://claude.ai/artifact/JbDWs51sG8rtGY6538QUyN (20 artboard; cuối `project/app.css` là CSS gợi ý). Đường dẫn trang: `/admin/errors`, `/admin/errors/$userId`.

Dữ liệu trên canvas là giả, giá trị "chỗ xảy ra" (route, `poll`, `translate`, `memo`) chỉ minh hoạ, đừng chép vào test. Chưa có artboard: trang của chính admin; đang tải, lỗi tải, tải lại lỗi ở trang của một người (cùng dáng trang Lỗi).

### Menu và focus
- **Mục menu:** nhãn Lỗi, sáng ở cả hai trang. Thứ tự trong nhóm Vận hành: Mức sử dụng, Lỗi, Nhắn tin.
- **Icon:** tam giác cảnh báo 16px, nét 1,5 (cùng dáng `IconWarn`).
- **`ROUTE_USAGE`** (`apps/app/web/src/app/usage/screen.ts`): thêm hai đường dẫn với giá trị `null`, không thì `screen.test.ts` đỏ.
- **Mở trang của một người:** focus vào h1.
- **Quay về trang Lỗi:** focus vào link "Xem từng lần" của người vừa xem; không còn thì vào h1.
- **"Xem cả N dòng" / "Thu gọn":** `aria-expanded`, focus ở lại nút.
- **"Xem tên", "Xem loại lỗi":** `More` (`<details>`), Enter hoặc Space để mở.
- **Báo, soạn tin:** sang Nhắn tin, focus ở "Gửi tới" (có từ 224). Chỉ điền sẵn, chưa gửi.
- **Chép xong:** focus ở lại nút, câu "Đã sao chép" có `role="status"`.
- **Thử lại:** tải xong mà nút biến mất thì focus về h1.
- **Tải lại** khi mở trang và khi quay lại tab; không tự chạy định kỳ.

### Trang Lỗi: bố cục
Từ trên xuống, các khối cách nhau `--space-8`:
1. **Đầu trang:** huy hiệu lỗi cập nhật (nếu có), câu chính (`t-title-page`), câu "có nên nhắn ai" (`t-body`), dòng phụ. `incomplete` thì thêm `Notice` thường ngay dưới.
2. **Ai gặp đi gặp lại một lỗi hôm nay:** Người dùng 184px, Tool 160px, Lỗi, Có thể vì, link 104px. Quá 10 dòng thì có nút "Xem cả N dòng". Hôm nay không có lỗi thì ẩn khối.
3. **Lỗi hôm nay đến từ đâu:** Nguồn 184px; Số người, Hôm nay, 7 ngày mỗi cột 88px; Nên làm gì. Trong ô cuối: câu, nút báo, rồi hai `More` cạnh nhau, cái nào mở thì chiếm cả hàng. Trong "Xem loại lỗi" của app, nút chép đứng trước danh sách.
4. **Lỗi hay xảy ra lúc nào:** lưới ngày × giờ, trong ô in số.
   - Dưới 900px thì xoay lại: giờ là hàng, ngày là cột; nhãn ngày xuống hai dòng (thứ / ngày).
   - Hiện 8h–18h, nới ra nếu có lỗi ngoài khoảng đó.
   - Mức đậm `ceil(3 × số / số lớn nhất)`, nền `color-mix(in srgb, var(--status-failed) mức × 13%, var(--surface-1))`, chữ `--ink`.
   - Lưới `aria-hidden`, kèm danh sách `sr-only` cho từng ngày.

Bảng dưới 1100px thành khối có nhãn 120px, như trang Mức sử dụng. Mọi nút trên hai trang là loại phụ.

### Trang Lỗi: câu chính
Số so sánh của mỗi nguồn là `today − unattributed`; "quá nửa" là lớn hơn nửa tổng các số đó. Nguồn chiếm toàn bộ thì thay "phần lớn" bằng "đều".

| Khi | Câu |
|---|---|
| Hệ ngoài quá nửa, đúng 1 sự cố đang diễn ra | 24 lỗi hôm nay, phần lớn vì Jira lỗi từ 16:20 |
| Như trên, sự cố đã qua | …phần lớn vì Jira lỗi từ 16:20 tới 17:11 |
| Hệ ngoài quá nửa, không có sự cố hoặc có từ 2 | …phần lớn vì Jira |
| App quá nửa | …phần lớn là lỗi của app |
| `input` quá nửa | …phần lớn là thao tác bị từ chối |
| Không nguồn nào quá nửa | 6 lỗi hôm nay, không nguồn nào chiếm quá nửa |
| Có lỗi việc nền | 197 lỗi hôm nay, lỗi có người gặp phần lớn vì AI lỗi từ 09:05 tới 10:52 |
| Toàn việc nền | N lỗi hôm nay, đều là việc app tự chạy |
| Hôm nay không có | Hôm nay chưa có lỗi nào |
| Cả 7 ngày không có | 7 ngày qua chưa có lỗi nào |

Giờ của hôm qua: "22:10 hôm qua"; xa hơn: "22:10 ngày 28/12".

### Trang Lỗi: câu "có nên nhắn ai"
Ghép theo thứ tự bảng, cách nhau một dấu cách. Chính admin và tài khoản khoá không được tính vào các câu "Nên hỏi thăm".

| Khi | Câu |
|---|---|
| Một hệ đang lỗi, `directPeople` ≥ 2, có người nhận | Nên báo 11 người đang bị Jira ảnh hưởng. |
| Nhiều hệ đang lỗi | Nên báo những người đang bị Jira và AI ảnh hưởng. |
| Sự cố AI hôm nay có mã đầu là `ai_failed:key_rejected` hay `access_denied`, hoặc `rate_limited` khi còn đang diễn ra | Cần kiểm tra key AI chung. |
| Sự cố GitHub hôm nay có mã đầu là `not_authenticated` hay `scope_missing` (kể cả toàn việc nền) | Cần kiểm tra tài khoản GitHub chung. |
| Như trên, mã đầu là `gh_not_found` | Cần cài lại công cụ gh trên máy chạy app. |
| `repeated` có `kind=input`, `outage=null`, `othersToday=0`, `duringOutage=0`, 1–3 người | Nên hỏi thăm nam-tran. (nhiều người thì cách nhau dấu phẩy) |
| Như trên, từ 4 người | Nên hỏi thăm 5 người gặp lỗi riêng. |
| Không có gì | Chưa có ai cần nhắn ngay. |

### Trang Lỗi: cột "Có thể vì"
| Khi | Dòng chính | Dòng phụ |
|---|---|---|
| `system`, `web` | Lỗi của app | Không phải do người này. |
| `outage=jira`, trùng hết | Jira lỗi cùng lúc | Trùng cả 5 lần. |
| `outage=jira`, trùng một phần | Jira lỗi cùng lúc | Trùng 4 trong 5 lần. |
| `othersToday` > 0 | Nguyên nhân chung | 9 người khác cũng gặp hôm nay. |
| `outage=null`, `duringOutage` > 0 | Chưa rõ | Chỉ 2 trong 5 lần trùng lúc hệ ngoài lỗi. |
| Còn lại | Vấn đề riêng | Hôm nay chưa ai khác gặp. |

### Trang Lỗi: cột "Nên làm gì"
Mỗi hệ hiện tối đa 3 sự cố gần nhất. Nút "Báo N người" chỉ có khi hệ đó có sự cố trong hôm nay và còn người nhận.

| Khi | Câu |
|---|---|
| Đang lỗi | Đang lỗi từ 16:20, gần nhất lúc 17:11. |
| Đã qua | Lỗi từ 16:20 tới 17:11. Từ đó chưa ai gặp lại, nhưng app không biết chắc Jira đã chạy lại chưa. |
| Không có sự cố, có người gặp | Lẻ tẻ, chưa thành sự cố. Chưa cần báo ai. |
| Không có sự cố, chỉ việc nền | Chưa thành sự cố. |
| `ai_failed:key_rejected`, `access_denied` | Key AI chung bị từ chối: thay key ở [Cài đặt AI]. (link `/admin/ai-settings`) |
| Sự cố AI đang diễn ra, mã đầu là `ai_failed:rate_limited` | Key AI chung bị giới hạn hoặc hết hạn mức: kiểm tra hạn mức. |
| `github_failed:not_authenticated` | GitHub CLI trên máy chạy app chưa đăng nhập. Đăng nhập lại trên máy đó. |
| `github_failed:scope_missing` | Token của GitHub CLI trên máy chạy app thiếu quyền. Cấp lại quyền trên máy đó. |
| `github_failed:gh_not_found` | Máy chạy app chưa cài GitHub CLI. Cài, đăng nhập rồi khởi động lại app. |
| `ai_failed:timeout` | AI trả lời quá lâu, không phải do key. |
| Hệ ngoài, có việc nền | 12 lần là việc app tự chạy, không biết ai bị ảnh hưởng. / Cả 96 lần là việc app tự chạy, không biết ai bị ảnh hưởng. |
| `input` | Nhập chưa đúng, dữ liệu vừa đổi, hoặc token của họ hết hạn. |
| `input`, đầu trang có câu "Nên hỏi thăm …" (cùng một điều kiện) | thêm: Người cần hỏi thăm có ở danh sách trên. |
| `input`, danh sách lặp lại có người mà không ai cần hỏi thăm | không thêm câu nào |
| `input`, không ai lặp lại | thêm: Chưa cần làm gì, chưa ai gặp một lỗi từ 3 lần. |
| `app` | Cần người viết app sửa. Mở ra để chép rồi gửi họ. |
| `app`, có việc nền | thêm: 1 lần là việc app tự chạy, không của ai. |
| `today` = 0 | Hôm nay không có. |

### Trang Lỗi: copy cố định
Tên tool lấy từ registry; `app` hiện "Toàn app", riêng trong câu "ở …" của lời khuyên và tin gợi ý thì viết "Bridge Tools".

| Chỗ | Chữ |
|---|---|
| Mục menu, h1 | Lỗi / Lỗi |
| Tên nguồn | GitHub, Jira, Slack, AI, Thao tác bị từ chối, Lỗi của app |
| Dòng phụ đầu trang | Chỉ ghi mã lỗi, không ghi nội dung. |
| `incomplete` | **Số thật cao hơn số ở trang này** / Trong 7 ngày qua có người gặp quá nhiều lỗi trong một ngày. App chỉ giữ chi tiết 300 dòng đầu của mỗi người mỗi ngày. |
| Tiêu đề khối 2 | Ai gặp đi gặp lại một lỗi hôm nay |
| Phụ khối 2 | Gặp cùng một lỗi từ 3 lần trong hôm nay. App chỉ biết lần cuối gặp lúc nào, không biết họ đã qua được chưa. |
| Cột khối 2 | Người dùng, Tool, Lỗi, Có thể vì, (sr-only) Chi tiết |
| Dưới tên lỗi | 5 lần, lần cuối lúc 17:12 |
| Link / `aria-label` | Xem từng lần / Xem từng lần lỗi của hoa-le |
| Nút khối 2 | Xem cả 13 dòng / Thu gọn |
| Khối 2 trống | Hôm nay chưa ai gặp một lỗi từ 3 lần. |
| Tiêu đề khối 3 | Lỗi hôm nay đến từ đâu (hôm nay 0 lỗi: Lỗi 7 ngày qua đến từ đâu) |
| Phụ khối 3 | Số lỗi là số lần. Một lần hệ ngoài hỏng có thể thành nhiều lần ở cùng một người, nên nhìn số người trước. |
| Cột khối 3 | Nguồn, Số người, Hôm nay, 7 ngày, Nên làm gì |
| Nút báo / `aria-label` | Báo 11 người / Báo 11 người bị Jira ảnh hưởng |
| Mở danh sách | Xem tên 11 người / Xem 3 loại lỗi |
| Sau tên (tên là link sang trang của người đó) | (bạn) / (đã khoá) |
| Dưới tên của Jira | Gồm cả người chỉ mở Worklog Assistant: app tự đọc Jira để nhắc log giờ. |
| Một loại lỗi | Jira không trả lời kịp / Worklog Assistant, 9 lần, 7 người, gần nhất lúc 17:08 / mã / chỗ xảy ra |
| Loại lỗi không của ai | …, 96 lần, việc app tự chạy, gần nhất lúc 07:40 |
| Loại lỗi chỉ 1 lần | "lúc 10:05" thay cho "gần nhất lúc" |
| Lỗi của app, thêm giờ (AC-11) | Bắt đầu lúc 08:14, 10:20 |
| `moreErrors` | Còn 5 loại lỗi khác, ít lần hơn, không hiện ở đây. |
| Nút chép | Chép để gửi người viết app → Đã sao chép; máy không chép được: câu sẵn có của `CopyButton` |
| Tiêu đề khối 4 | Lỗi hay xảy ra lúc nào |
| Câu khối 4 | 65 lỗi trong 7 ngày. Nhiều nhất từ 16:00 tới trước 18:00: 42 lỗi. |
| Khối 4, không rõ giờ (dưới 10 lỗi, hoặc 2 giờ liền cao nhất chưa tới nửa) | 65 lỗi trong 7 ngày. Chưa thấy giờ nào nhiều hẳn. |
| Phụ khối 4 | Lỗi lặp lại tính vào giờ của lần đầu. Ô trống là không có lỗi, hoặc hôm đó app chưa bắt đầu ghi lỗi. |
| sr-only từng ngày | T3 29/12: 15 lỗi. 8 giờ 2 lỗi, 9 giờ 1 lỗi, … / T2 28/12: không có lỗi. |
| Trang trống | Có người báo app lỗi mà ở đây không thấy: có thể họ chưa đăng nhập, hoặc máy họ không kết nối được tới app. Hai trường hợp đó app không ghi được. |
| Đang tải | Đang tải số liệu… |
| Lỗi tải | **Không tải được số liệu** / Kiểm tra app còn chạy rồi thử lại. / Thử lại |
| Tải lại lỗi | Chưa cập nhật được. Đang hiện số liệu của lần tải trước. |

### Trang Lỗi: nội dung chép
Không có tên người. Mã lạ thì bỏ phần trong ngoặc. Có `moreErrors` thì thêm dòng cuối: `Còn 5 loại lỗi khác không có trong danh sách này.`
```
Lỗi của Bridge Tools, ngày 30/12/2026
1. render_failed (Màn hình không hiện được)
   Tool: Todo (todo)
   Chỗ: pages-C1a2B3d4.js:14:8812
   Số lần: 3, số người: 2
   Lúc (giờ VN): 08:14, 10:20; lần cuối 10:31
2. backup_failed:busy (Sao lưu hỏng vì dữ liệu đang bận)
   Tool: Toàn app (app)
   Chỗ: backup
   Số lần: 1, việc app tự chạy
   Lúc (giờ VN): 03:00
```

### Trang lỗi của một người
Từ trên xuống: `Lỗi / Lỗi của hoa-le hôm nay` ("Lỗi" là link về; đang tải hay tải lỗi mà chưa biết tên: "Lỗi của một người"), câu kết luận, lời khuyên, nút soạn tin, bảng từng lần (Lúc, Tool, Lỗi).

Dòng liền nhau cùng sự cố nằm dưới một dải (`--status-failed-bg`). Ghép dòng với sự cố theo `outage` cùng hệ và giờ lệch tối đa 15 phút. Có `duringOutage` > 0 mà mọi `outage` là null thì viết "một hệ ngoài", không đoán tên.

| Khi | Câu kết luận |
|---|---|
| Mọi lần trùng sự cố | Chưa chắc hoa-le làm sai: cả 5 lần lỗi hôm nay đều trùng lúc Jira lỗi |
| Như trên, 1 lần | Chưa chắc hoa-le làm sai: lần lỗi hôm nay trùng lúc Jira lỗi |
| Có lỗi `input`, lỗi `input` nào cũng trùng sự cố, còn lại là lỗi khác | Chưa chắc hoa-le làm sai: 5 trong 6 lần lỗi hôm nay trùng lúc Jira lỗi, còn lại không phải do hoa-le (nhiều hệ hoặc không rõ hệ: "một hệ ngoài") |
| Không có lỗi `input` nào, và không phải lần nào cũng trùng | Cả 3 lần lỗi hôm nay đều không phải do binh-do (1 lần: Lần lỗi hôm nay không phải do binh-do) |
| `duringOutage` = 0, có lỗi `input` | 5 lần lỗi hôm nay, không lần nào trùng lúc hệ ngoài lỗi |
| Lẫn lộn | 5 trong 7 lần lỗi hôm nay không trùng lúc hệ ngoài lỗi (5 = `total − duringOutage`) |
| Không có lỗi | Hôm nay chi-vu chưa gặp lỗi nào |

Lời khuyên và tin gợi ý nói về cùng một sự cố: đang diễn ra trước, rồi nhiều lần hỏng nhất.

| Lời khuyên, khi | Câu |
|---|---|
| Trùng hết, 1 sự cố, lỗi đầu sau giờ bắt đầu | Trước 16:20 hoa-le không gặp lỗi nào hôm nay. |
| Sự cố đang diễn ra (sự cố chỉ có một người thì bỏ câu này) | hoa-le nằm trong 11 người bị Jira ảnh hưởng. Đã báo cả nhóm thì không cần nhắn riêng. |
| Sự cố đã qua | Có thể nhắn hoa-le thử lại. |
| Sự cố có mã đầu là key AI chung (`key_rejected`, `access_denied`; `rate_limited` chỉ khi còn đang diễn ra) hay `not_authenticated`, `scope_missing`, `gh_not_found` | Bỏ câu "Có thể nhắn … thử lại.", thêm: Cần admin xử lý trước. |
| Mọi trường hợp lời khuyên về sự cố (đứng được một mình, kể cả khi không có hai câu trên) | Khi Jira chạy lại mà hoa-le vẫn gặp lỗi này thì mới là vấn đề riêng. |
| Có lỗi riêng | Nên hỏi nam-tran đang vướng gì ở Worklog Assistant. (tool nhiều lần nhất) |
| Có lỗi riêng và lần trùng sự cố, thêm sau câu trên | 2 lần còn lại trùng lúc Jira lỗi, không cần hỏi về phần đó. (còn lỗi app hay lỗi hệ ngoài lẻ tẻ thì bỏ chữ "còn lại"; nhiều hệ hoặc không rõ hệ: "một hệ ngoài") |
| Chỉ lỗi hệ ngoài lẻ tẻ (không sự cố, không lỗi `input`), có hay không kèm lỗi app | Lỗi của hệ ngoài, chưa thành sự cố. Có thể nhắn hoa-le thử lại. (có lỗi app thì thêm câu "Chỉ lỗi của app") |
| Như trên, thử lại cũng vô ích: key AI chung (`key_rejected`, `access_denied`), `github_failed:project_not_found`, `scope_missing`, `not_authenticated`, `gh_not_found` | Lỗi của hệ ngoài, hoa-le thử lại cũng chưa được. Cần admin xử lý trước. |
| Chỉ lỗi của app | Lỗi của app thì cần người viết app sửa. Chép lỗi ở trang Lỗi, mục Lỗi của app. |
| Đang khoá (ẩn nút) | Tài khoản này đang khoá nên không nhận được tin. |
| Chính admin (ẩn nút) | Đây là tài khoản của bạn. |
| Không có lỗi (ẩn nút) | chi-vu báo lỗi mà ở đây không thấy: có thể chi-vu chưa đăng nhập, hoặc máy của chi-vu không kết nối được tới app. Hai trường hợp đó app không ghi được. |

| Chỗ khác | Chữ |
|---|---|
| Nút | Soạn tin cho hoa-le |
| Tiêu đề bảng | Từng lần lỗi, cạnh lúc hệ ngoài lỗi / không có sự cố: Từng lần lỗi hôm nay |
| Dải sự cố | Jira đang lỗi từ 16:20, gần nhất lúc 17:11 / Jira lỗi từ 16:20 tới 17:11 / phụ: 11 người bị ảnh hưởng |
| Nhóm không trùng | Không trùng lúc hệ ngoài nào lỗi (`t-body-strong`) |
| Dòng gộp | 09:10 – 09:17 / 3 lần |
| Dòng `system`, `web` | thêm "Lỗi của app" |
| 404 | **Không tìm thấy người này** / Đường dẫn có thể sai, hoặc tài khoản không còn. / Về trang Lỗi (đường dẫn trên đầu chỉ còn link "Lỗi", không có dấu "/") |
| Đang tải, lỗi tải, tải lại lỗi | cùng chữ với trang Lỗi |

### Câu chữ cho mã lỗi
Tra `code` đầy đủ, rồi tới phần trước dấu `:`, cuối cùng hiện nguyên mã bằng `t-code`. Mã máy luôn hiện ở "Xem loại lỗi" và trang của một người. Mã không có trong bảng hiện nguyên mã, không cần phủ hết trong story này.

| Mã | Câu |
|---|---|
| `jira_failed:timeout` | Jira không trả lời kịp |
| `jira_failed:network`, `:dns`, `:refused`, `:tls` | Không kết nối được tới Jira |
| `jira_failed:http_429` | Jira bảo gọi chậm lại |
| `jira_failed:http_NNN` | Jira báo lỗi NNN |
| `jira_failed:redirect`, `:not_jira` | Địa chỉ Jira trả về trang khác, không phải Jira |
| `jira_failed:incomplete` | Jira trả thiếu dữ liệu |
| `jira_failed` | Gọi Jira không được |
| `github_failed:timeout` | GitHub không trả lời kịp |
| `github_failed:network` | Không kết nối được tới GitHub |
| `github_failed:gh_not_found` | Máy chạy app thiếu công cụ gh |
| `github_failed:not_authenticated` | Tài khoản GitHub chung mất đăng nhập |
| `github_failed:scope_missing` | Tài khoản GitHub chung thiếu quyền |
| `github_failed:project_not_found` | Không còn thấy board trên GitHub |
| `github_failed` | Gọi GitHub không được |
| `slack_failed:timeout` | Slack không trả lời kịp |
| `slack_failed:slack_unreachable` | Không kết nối được tới Slack |
| `slack_failed:slack_rate_limited` | Slack bảo gọi chậm lại |
| `slack_failed` | Gọi Slack không được |
| `ai_failed:timeout` | AI trả lời quá lâu |
| `ai_failed:key_rejected` | `external`: Key AI chung bị từ chối; `input`: Key AI riêng bị từ chối |
| `ai_failed:access_denied` | `external`: Key AI chung thiếu quyền; `input`: Key AI riêng thiếu quyền |
| `ai_failed:rate_limited` | `external`: Key AI chung bị giới hạn hoặc hết hạn mức; `input`: Key AI riêng bị giới hạn hoặc hết hạn mức |
| `ai_failed:unreachable` | Không kết nối được tới AI |
| `ai_failed:bad_output` | AI trả về kết quả không dùng được |
| `ai_failed` | `external`: Gọi AI không được; `system`: App không soạn được yêu cầu cho AI |
| `needs_reentry` | Token Jira đã lưu không dùng được nữa |
| `jira_check_failed:unauthorized`, `identity_check_failed:unauthorized`, `worklog_refused:unauthorized` | Jira không nhận token |
| `jira_check_failed:forbidden`, `identity_check_failed:forbidden`, `worklog_refused:forbidden` | Jira báo không có quyền |
| `worklog_refused:not_found` | Jira không tìm thấy ticket |
| `worklog_refused:rejected` | Jira không nhận dòng log |
| `jira_read_failed`, `jira_check_failed` + `:too_large`, `:too_many_issues`, `:too_many_worklogs` | Jira trả nhiều dữ liệu hơn giới hạn của app |
| `not_connected`, `jira_url_not_set` | Chưa kết nối Jira (`not_connected` của Slack Catchup: Chưa kết nối Slack) |
| `not_a_workday` | Ngày này không phải ngày làm việc |
| `identity_mismatch`, `identity_linked_elsewhere` | Tài khoản Jira không khớp |
| `lines_blocked` | Dòng log chưa đủ điều kiện để gửi |
| `draft_changed`, `place_changed` | Dữ liệu vừa đổi ở tab khác |
| `batch_in_progress`, `turn_in_progress` | Lần bấm trước chưa xong |
| `future_date` | Log cho ngày chưa tới |
| `invalid_input` | Dữ liệu gửi lên không hợp lệ |
| `ai_unavailable:key_not_set`, `:key_needs_reentry` | Key AI chưa dùng được |
| `ai_unavailable:shared_key_off` | Key AI chung đang tắt |
| `translate_failed:key_unavailable` | Key AI chưa dùng được |
| `translate_failed:key_rejected`, `:rate_limited` | như câu key AI riêng của `ai_failed` |
| `translate_failed` | App không dịch được |
| `token_invalid`, `token_not_user`, `slack_check_failed` | Slack không nhận token |
| `sticky_name_taken` | Tên sticky đã có |
| `already_tracked` | Board đã được theo dõi |
| `render_failed` | Màn hình không hiện được |
| `script_error` | Lỗi trong mã trang web |
| `promise_rejected` | Trang gặp lỗi ngầm. Nếu `source` là `web`, thêm: Có thể do tiện ích trình duyệt. |
| `asset_failed` | Không tải được file của trang. Thêm: Thường do tab mở từ bản cũ. Tải lại trang là hết. |
| `worklog_not_saved` | Jira đã nhận nhưng app không lưu được |
| `backup_failed:low_disk` | Sao lưu hỏng vì ổ đĩa sắp đầy |
| `backup_failed:busy` | Sao lưu hỏng vì dữ liệu đang bận |
| `backup_failed:corrupt` | Sao lưu hỏng vì file dữ liệu bị lỗi |
| `backup_failed` | Sao lưu không được |
| `toast_failed` | Không hiện được thông báo Windows |
| `poll_failed`, `poll_partial` | App quét GitHub không trọn |
| `secret_store_unavailable` | Không mở được kho lưu key |
| `unhandled`, `internal`, `http_5xx` | App gặp lỗi ngoài dự tính |

### Tin gợi ý
Mức Quan trọng, sửa được. Người nhận của "Báo N người" là `sources[].people`, của "Soạn tin" là chính người đó; luôn trừ admin đang xem và người khoá. Luôn ghi ngày vì người nhận có thể đọc muộn. Trang của một người chọn theo thứ tự: có lỗi riêng, rồi sự cố, rồi lỗi hệ ngoài lẻ tẻ, rồi lỗi của app.

| Tình huống | Nội dung |
|---|---|
| Jira đang lỗi | Chào bạn, Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm. Lát nữa bạn thử lại nhé. |
| GitHub, Slack đang lỗi | Chào bạn, GitHub đang lỗi từ {giờ} ngày {ngày} nên Issue Translator có thể báo lỗi. Đây không phải lỗi của bạn. Lát nữa bạn thử lại nhé. (Slack → Slack Catchup) |
| Hệ ngoài đã qua | Chào bạn, từ 16:20 tới 17:11 ngày 30/12 Jira bị lỗi nên có thể bạn đã gặp lỗi ở Worklog Assistant. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé. |
| Nhiều đợt kết thúc trong hôm nay, không còn đợt nào diễn ra | Chào bạn, hôm nay 30/12 Jira lỗi vài lần nên có thể bạn đã gặp lỗi ở Worklog Assistant. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé. |
| Key AI chung bị từ chối hay thiếu quyền (`access_denied`), đang diễn ra hay đã qua; hết hạn mức (`rate_limited`) chỉ khi đang diễn ra, đã qua thì dùng mẫu "Hệ ngoài đã qua" | Chào bạn, phần AI của Bridge Tools đang trục trặc từ {giờ} ngày {ngày} vì key AI chung có vấn đề. Bạn không cần làm gì, mình đang xử lý. Trong lúc chờ, bạn vẫn dùng được các phần không cần AI. |
| Sự cố GitHub có mã đầu là `not_authenticated`, `scope_missing`, `gh_not_found`; đang diễn ra hay đã qua | Chào bạn, phần GitHub của Bridge Tools đang trục trặc từ {giờ} ngày {ngày}. Đây không phải lỗi của bạn. Bạn không cần làm gì, mình đang xử lý. |
| AI chậm (`timeout`) | Chào bạn, AI đang trả lời chậm từ {giờ} ngày {ngày} nên phần dịch và soạn nháp có thể báo lỗi. Đây không phải lỗi của bạn. Bạn chờ vài phút rồi thử lại nhé. |
| Vấn đề riêng | Chào nam-tran, mình thấy ngày 30/12 bạn gặp lỗi "Jira không tìm thấy ticket" 3 lần ở Worklog Assistant. Bạn có đang vướng không? Nhắn mình qua chat nếu cần giúp nhé. |
| Vấn đề riêng về token Jira | thêm trước câu cuối: Nếu Jira không nhận token, bạn tạo token mới rồi dán lại ở trang Kết nối Jira. |
| Vấn đề riêng, mã lạ | bỏ phần trong ngoặc kép: "…bạn gặp lỗi 3 lần ở…" |
| Lỗi hệ ngoài lẻ tẻ, một người | Chào an-pham, ngày 30/12 bạn gặp lỗi "Jira không trả lời kịp" ở Worklog Assistant. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé. (mã lạ: "bạn gặp lỗi ở …") |
| Như trên, thử lại cũng vô ích | câu cuối thành: Bạn không cần làm gì, mình đang xử lý. |
| Lỗi của app, một người | Chào thao-vy, ngày 30/12 bạn gặp lỗi ở Todo. Đây là lỗi của app, không phải do bạn, mình đang nhờ sửa. Bạn thử tải lại trang giúp mình nhé. |

### `data-testid`
- **Trang Lỗi, khung:** `nav-errors`, `errors-page`, `errors-loading`, `errors-error`, `errors-retry`, `errors-refresh-error`.
- **Đầu trang:** `errors-summary`, `errors-advice`, `errors-empty`, `errors-incomplete`.
- **Lặp lại:** `errors-repeated`, `errors-repeated-row` (`data-user-id`, `data-code`), `errors-repeated-reason`, `errors-repeated-all`, `errors-repeated-empty`, `errors-person-open`.
- **Nguồn:** `errors-sources`, `errors-source` (`data-source`), `errors-source-people`, `errors-source-today`, `errors-source-week`, `errors-source-text`, `errors-fix-link`, `errors-message` (`data-source`).
- **Danh sách mở ra:** `errors-people-toggle`, `errors-people`, `errors-person-link`, `errors-codes`, `errors-code` (`data-code`), `errors-more-codes`, `errors-copy`.
- **Biểu đồ:** `errors-hours-summary`, `errors-hours`, `errors-hours-text`.
- **Trang của một người:** `person-errors-page`, `errors-back`, `person-errors-summary`, `person-errors-advice`, `person-errors-message`, `person-errors`, `person-errors-group` (`data-service`), `person-error` (`data-code`, `data-outage`), `person-errors-not-found`, `person-errors-loading`, `person-errors-error`, `person-errors-retry`, `person-errors-refresh-error`.

### Dùng lại và CSS
- **Dùng lại nguyên:** `PageLayout`, `TopbarTitle`, `Notice`, `StatusBadge`, `Button`, `More`, `PageMessage`, `messagePrefillState`, `loadWithTimeout`, `toolDisplayName`. `CopyButton` chuyển từ `messages/` lên `app/operations/`.
- **CSS của 224:** đưa các lớp chung của `UsagePage.module.css` (page, head, section, sub, people, cell, toolLabel, value, reasons, lead, actions) thành `Operations.module.css` trong `app/operations/`, cả hai trang import, để không nhân đôi.
- **CSS mới:** cột số, tool, link; xếp dọc trong ô; hàng hai `More`; dải sự cố; lưới giờ kèm bản hẹp; đường dẫn `Lỗi /`. Ước 0,3–0,5 kB gz, chưa đo.
- **Dung lượng trước story:** CSS 33.816 B gz (trần 34 kB), JS operations 176,3 kB (trần 179). Bảng mã lỗi có thể làm vượt trần JS, nên đo sớm.
- Không thiếu token nào.

### Quyết ở GATE 2
- **e2e 224:** `e2e/specs/224-usage-page.spec.ts:615`, danh sách mục menu Vận hành thêm `"nav-errors"` ở giữa: `["nav-usage","nav-errors","nav-messages"]`. Chỉ đổi đúng chỗ đó.
- **Trần CSS:** 34 → 35 là mức tối đa. Dùng chung CSS của 224 trước, đo rồi mới nâng, kèm lý do (ADR-0074).
- **Trần JS operations:** chỉ nâng khi đo thấy vượt, kèm lý do.
- **Khác canvas của epic:** bảng từng lần dưới dải sự cố thay cho dòng thời gian có chấm.
- **"Báo N người":** chỉ khi hệ đó có sự cố trong hôm nay (AC-13).
- **Nhận:** tên "Thao tác bị từ chối", cột Số người đứng trước, câu "có nên nhắn ai", link Cài đặt AI, gợi ý khi trang trống, tên người là link.
- **Nhận thêm testid:** `person-errors-loading`, `person-errors-error`, `person-errors-retry`, `person-errors-refresh-error`.
- **Làm kèm, việc sót của 224f:** `ComposeForm.tsx` ẩn khối cảnh báo mất kết nối trong lúc gửi lại, để trình đọc màn hình đọc lại khi hỏng lần nữa.
- "Nên báo N người đang bị … ảnh hưởng": N bằng số ở nút "Báo N người", tức đã trừ chính admin và tài khoản khoá.
- `errors-empty` chứa gợi ý "Có người báo app lỗi mà ở đây không thấy…", hiện cả khi chỉ hôm nay chưa có lỗi lẫn khi 7 ngày chưa có.
- Loại lỗi của app chỉ có 1 lần thì không hiện thêm dòng "Bắt đầu lúc …", vì đã có "lúc 03:00".

## Hiệu năng
- Cỡ dữ liệu: đọc 7 ngày dòng chi tiết; dự kiến vài trăm tới vài nghìn hàng, trần 300 × 51 × 7 = 107 nghìn hàng. Lọc theo `day`, có index `error_event_day_user`. Đo thử (máy cloud, SQLite trong RAM): 5 nghìn hàng khoảng 55 ms; ở trần khoảng 0,8 giây và app đứng trong lúc đó, chỉ tới được khi mọi người cùng chạm trần 300 dòng cả tuần.
- Mở màn hoặc bấm nút phát bao nhiêu request: mỗi trang một `GET`, dưới 20 KB. Không gọi hệ ngoài.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy ở cỡ dữ liệu dự kiến.

## Ngoài phạm vi
- Xem lỗi của ngày khác (chi tiết còn giữ 30 ngày), xuất file.
- Chỉnh các con số ở mục Luật trên màn hình.
- Tỷ lệ lần gọi hệ ngoài hỏng (226), cảnh báo (227).

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: ghép sự cố, trùng sự cố.
2. `GetErrorOverview`, `GetPersonErrors`; route; lắp ở `composition-root.ts`; harness.
3. Docs.

Phần `f`:
1. Dùng chung CSS và `CopyButton` trong `app/operations`; bảng câu chữ mã lỗi và luật chọn câu là hàm thuần có unit test.
2. Trang Lỗi: route, menu, đầu trang, danh sách lặp lại, bảng nguồn, chép lỗi, biểu đồ giờ, các state tải.
3. Trang lỗi của một người; soạn tin điền sẵn; focus khi đi và về; nit `ComposeForm`.
4. Đo bundle, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 13 AC, phần b giữ AC-1 – AC-9 |
| 1b Tư vấn | 2026-12-30 | advisor (solution, `general-purpose` theo `solution-advisor.md`): giữ cách ghép từ dòng lỗi, không dùng số đo tốc độ (chỉ theo giờ, sự cố mới bắt đầu sẽ bị giấu); 10 điểm. Quyết: nhận cả, trừ hai chỗ. Chỉ `project_not_found` không tạo sự cố; `scope_missing`, `gh_not_found`, `projects_v2_unsupported` hỏng với mọi board nên vẫn tạo. Trang của một người vẫn đọc 7 ngày để giờ bắt đầu sự cố khớp trang Lỗi; đường đọc hai ngày để 227 thêm khi cần |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`): hai route, luật ở `domain/outage.ts`, harness `POST /__test__/errors`. Không migration, không port mới |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md` — CHANGES_REQUESTED: 1 must-fix (sự cố hỏng lần cuối trước nửa đêm mất khỏi `outages` dù lỗi hôm nay được tính cho nó), 3 should-fix, 3 nit. Đã sửa hết trừ một should-fix ở `api-error.ts` (từ 221, chạm điểm user đã duyệt nên để user quyết); phần sửa orchestrator tự soát |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e, kiểm migration xanh. e2e do CI của PR #60 chạy |
| Bổ sung | 2026-12-30 | 227b thêm vào hợp đồng, trước khi có màn hình: `Outage.unattributed`, `Outage.directPeople`, `errors[].lastAt`, và `errors[].people` thành danh sách tên |
| User duyệt | 2026-12-30 | Giữ nguyên cả 5 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
| 2 Design | 2026-12-30 | Designer dựng canvas https://claude.ai/artifact/JbDWs51sG8rtGY6538QUyN (20 artboard). GATE 2 tự duyệt theo quyền uỷ, xem "Quyết ở GATE 2" |
| 3 Khoá hành vi | 2026-12-30 | `e2e-writer`: 19 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. 224 chỉ thêm `"nav-errors"` vào danh sách menu ở AC-15. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-31 | `implementer`: tách CSS chung (`d176aab0`), hai trang (`e4d9bfc9`), sửa theo góp ý (`0243bde2`, `b565a040`, `59bbb555`, `8c703e92`). Đụng backend một chỗ: key AI riêng bị từ chối ở Slack Catchup ghi nhầm là lỗi key chung, từ 221 (`8dfc2b30`); dòng cũ không sửa lại. Trần bundle: operations 179 → 191, CSS 34 → 35 |
| 5b Dùng thử | 2026-12-31 | `user-tester` vai admin: xong cả 5 việc, không kẹt. Đã sửa: trang người có lỗi riêng lẫn lỗi trùng sự cố không nhắc Jira; `not_a_workday` hiện nguyên mã. Để user chọn: báo rồi mà trang vẫn ghi "Nên báo N người" (phải đổi API); câu "Chưa thấy giờ nào nhiều hẳn" khi một cột khá đậm. Menu Lỗi mở lại trang của một người là cách nhớ trang chung (192), để nguyên |
| 5c Soát màn thật | 2026-12-31 | Designer soát: ĐẠT, 6 nên sửa, sửa hết ở `59bbb555`; orchestrator tự xem lại các màn chính. Chưa chụp: vừa chép xong, danh sách sau "Xem cả N dòng", bề rộng 900–1100px |
| 6 Review phần f, vòng 1 | 2026-12-31 | Độc lập: `reviewer` — CHANGES_REQUESTED: 2 must-fix, 6 should-fix, 6 nit. Sửa hết trừ 3 nit để nguyên (chữ "đang bị" ở lời khuyên, focus của dòng lặp thứ hai và từ dòng 11, câu "chưa ai gặp" khi chỉ có tài khoản khoá) |
| 6 Review phần f, vòng 2 | 2026-12-31 | Độc lập: `reviewer` — APPROVE ở `8c703e92`: 0 must-fix, 0 should-fix (should-fix của các lượt sau vòng 1 đã sửa); còn 2 nit hiếm quanh nhiều đợt GitHub hỏng và lúc nửa đêm |
| 6b Có gì mới | 2026-12-31 | `whats-new-writer`: 2 câu |
| 5 Verify phần f | 2026-12-31 | Đủ các bước của `pnpm verify` tại chỗ, bản cuối, e2e chia ba phần chạy song song: 1888 e2e, 9943 unit, typecheck, khoá, migration, bundle xanh. Đóng story |
