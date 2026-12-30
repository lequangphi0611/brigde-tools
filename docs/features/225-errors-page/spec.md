# 225 — Trang Lỗi

- Trạng thái: in-progress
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
  When admin bấm "Báo N người" ở một hệ ngoài, hoặc "Soạn tin" ở trang của một người
  Then hộp soạn tin mở với đúng những người đó, trừ chính admin và tài khoản khoá, mức Quan trọng và nội dung gợi ý sửa được
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-3 | unit | `apps/app/src/contexts/monitoring/domain/outage.test.ts`, `apps/app/src/contexts/monitoring/application/error-overview.test.ts` | b |
| AC-4 – AC-8 | unit | `apps/app/src/contexts/monitoring/application/error-overview.test.ts` | b |
| AC-8, AC-9 | unit | `apps/app/src/server/monitoring/error-overview-api.test.ts` | b |
| AC-2 (chu kỳ quét thật) | unit | `apps/app/src/composition-root.error-overview.wiring.test.ts` | b |
| AC-10 – AC-13 | e2e | `e2e/specs/225-errors-page.spec.ts` | f |

## Hợp đồng API
Hai route `GET` của tool `admin`, `Cache-Control: no-store`. Giờ là ISO UTC.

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
Theo canvas của epic, artboard "Lỗi" và "Lỗi của một người". Bước design của phần `f` chốt chi tiết; hai chỗ canvas khác dữ liệu ghi ở "Để phần `f` lưu ý".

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
