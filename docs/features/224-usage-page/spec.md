# 224 — Trang Mức sử dụng

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 2). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau.

## User story
Là admin, tôi muốn biết ai được cấp tool mà chưa dùng, ai lâu rồi không dùng và ai đang dùng đều, để hỏi thăm đúng người và biết tool nào đáng làm tiếp.

## Hành trình
**Admin:** mở khu Vận hành, trang Mức sử dụng → câu đầu trang nói có bao nhiêu người đang dùng → xem bảng theo tool → xem hai danh sách Chưa bắt đầu và Lâu không dùng → bấm "Soạn tin hỏi thăm", hộp soạn tin của trang Nhắn tin mở ra với người nhận điền sẵn. Người đã chuyển nhóm thì sang màn Thành viên khoá lại, app không tự khoá ai. Thấy mốc 7 ngày hay 30 ngày không hợp thì chỉnh ngay ở trang này.

Những tuần đầu sau khi deploy, app chưa đếm đủ lâu để nói ai "lâu không dùng". Trang phải nói rõ là chưa đủ số liệu, không kết luận sai về ai.

## Luật
Mọi mốc tính theo ngày giờ VN. "Có dùng trong ngày" = có hàng số đếm của ngày đó (220).

- **Hai mốc chỉnh được:** `startDays` (mặc định 7, từ 1 đến 90) và `idleDays` (mặc định 30, từ 7 đến 180). Chung cho mọi admin.
- **Bắt đầu đếm từ** ngày cũ nhất còn số đếm (của bất kỳ ai). Trước ngày đó app không biết gì, vì chưa deploy 220 hoặc số đã quá 365 ngày. Người được cấp tool **sau** ngày này mà không có số nào thì chắc chắn chưa dùng **từ lần được cấp gần nhất**; người được cấp từ ngày này trở về trước thì chỉ nói được "không dùng từ ngày đó". Chưa có số nào của ai thì chưa kết luận được gì.
- **Chỉ xét tài khoản không bị khoá.** Tool được cấp của member là quyền đã lưu; admin có mọi tool và không có ngày được cấp.

**Tình trạng của một người ở một tool được cấp,** dòng nào đúng trước thì lấy:

| Tình trạng | Khi nào |
|---|---|
| `active` đang dùng | lần dùng cuối cách đây chưa tới `idleDays` ngày |
| `new` mới được cấp | được cấp chưa quá `startDays` ngày và chưa dùng từ lúc đó, kể cả cấp lại sau khi thu hồi |
| `idle` lâu không dùng | có lần dùng cuối, từ `idleDays` ngày trở lên |
| `unused` chưa dùng (admin) | admin không có số nào ở tool này. Không ai cấp nên không tính là chưa bắt đầu |
| `not_started` chưa bắt đầu | không có số nào, được cấp sau ngày bắt đầu đếm |
| `idle` lâu không dùng | không có số nào, được cấp từ trước, và app đã đếm được từ `idleDays` ngày trở lên |
| `unknown` chưa đủ số liệu | còn lại |

**Mỗi người thuộc đúng một nhóm,** dòng nào đúng trước thì lấy:

| Nhóm | Khi nào |
|---|---|
| `undecided` chưa xếp | không được cấp tool nào |
| `active` đang dùng | dùng bất kỳ tool nào, kể cả tool nay đã thu hồi, trong `idleDays` ngày gần nhất |
| `undecided` chưa xếp | mọi tool đều mới được cấp |
| `idle` lâu không dùng | từng dùng một tool nào đó, hoặc có tool `idle` |
| `undecided` chưa xếp | có tool `unknown` |
| `not_started` chưa bắt đầu | có tool `not_started` |
| `undecided` chưa xếp | còn lại |

Nên "Chưa bắt đầu" chỉ gồm người chắc chắn chưa dùng tool nào, và một người bỏ một tool nhưng vẫn dùng tool khác thì vẫn ở "Đang dùng", ô của tool kia cho biết đã bỏ bao lâu. Epic ghi "tính riêng từng tool": phần đó nằm ở tình trạng từng ô.

**Tổng theo tool** đếm người không bị khoá: được cấp; đang dùng; dùng đều (đang dùng và có dùng từ 10 ngày trở lên trong 30 ngày gần nhất). Vạch theo ngày luôn là 30 ngày, không đổi theo `idleDays`.

## Acceptance criteria

```gherkin
Scenario: AC-1 Đang dùng và lâu không dùng
  Given app đã đếm từ 60 ngày trước, mốc 30 ngày
  When một member dùng Todo lần cuối 29 ngày trước, một member 30 ngày trước
  Then người thứ nhất ở nhóm đang dùng, người thứ hai ở nhóm lâu không dùng
  And mỗi ô nói lần dùng cuối cách đây bao nhiêu ngày

Scenario: AC-2 Chưa bắt đầu
  Given app đã đếm từ 60 ngày trước, mốc 7 ngày
  When một member được cấp Todo 8 ngày trước và chưa dùng gì, một member được cấp 7 ngày trước
  Then người thứ nhất ở nhóm chưa bắt đầu, người thứ hai ở nhóm chưa xếp với tình trạng mới được cấp

Scenario: AC-3 Chưa đủ số liệu thì không kết luận
  Given app bắt đầu đếm từ 10 ngày trước
  When một member được cấp Todo 100 ngày trước và không có số nào
  Then người đó ở nhóm chưa xếp với tình trạng chưa đủ số liệu
  When app đã đếm được 30 ngày mà người đó vẫn không có số nào
  Then người đó ở nhóm lâu không dùng, không có số ngày của lần dùng cuối
  When chưa có số đếm nào của ai
  Then trang không có ngày bắt đầu đếm và không ai ở nhóm lâu không dùng

Scenario: AC-4 Một người dùng nhiều tool
  Given một member dùng Worklog hôm nay, dùng Translator lần cuối 67 ngày trước, và được cấp Todo 20 ngày trước mà chưa dùng
  Then người đó ở nhóm đang dùng
  And ô Translator nói 67 ngày trước, ô Todo nói chưa bắt đầu

Scenario: AC-5 Thu hồi và cấp lại
  When một member dùng Todo 100 ngày trước, bị thu hồi rồi được cấp lại 3 ngày trước
  Then ô Todo là mới được cấp, và người đó chưa bị xếp vào lâu không dùng
  When một member dùng Todo hôm qua, hôm nay bị thu hồi Todo và chỉ còn Worklog chưa dùng
  Then người đó ở nhóm đang dùng, không ở nhóm chưa bắt đầu, và không có ô Todo

  Given mốc chưa bắt đầu 90 ngày, mốc lâu không dùng 7 ngày
  When một member được cấp Todo 60 ngày trước và dùng lần cuối 20 ngày trước
  Then người đó ở nhóm lâu không dùng, không phải mới được cấp

Scenario: AC-6 Admin và tài khoản bị khoá
  When một admin chưa dùng tool nào
  Then admin đó ở nhóm chưa xếp, không ở nhóm chưa bắt đầu
  And admin được tính là được cấp ở mọi tool
  When một member bị khoá
  Then họ không có trong danh sách và không có trong số đếm nào

Scenario: AC-7 Tổng theo tool
  Given ba member được cấp Todo: một người dùng 10 ngày trong 30 ngày qua, một người 9 ngày, một người chưa dùng
  Then Todo có 3 người được cấp (cộng các admin), 2 người đang dùng, 1 người dùng đều

Scenario: AC-8 Vạch theo ngày
  Then mỗi ô có số lượt dùng của từng ngày trong 30 ngày gần nhất, ngày cũ trước, hôm nay ở cuối, ngày không dùng là 0
  And lượt dùng của ngày 30 ngày trước không có trong vạch

Scenario: AC-9 Chỉnh hai mốc
  When admin đổi mốc chưa bắt đầu thành 14 ngày và mốc lâu không dùng thành 60 ngày
  Then danh sách tính lại theo mốc mới, với cả admin khác, và còn nguyên khi app chạy lại
  When gửi số ngoài khoảng, không phải số nguyên, hoặc thiếu một mốc
  Then 400 invalid_input và mốc cũ giữ nguyên

Scenario: AC-10 Chỉ admin
  When member xem trang hay chỉnh mốc
  Then 403 và không có gì được ghi
  When chưa đăng nhập
  Then 401

Scenario: AC-11 Trang Mức sử dụng (phần f)
  When admin mở trang
  Then thấy số người đang dùng trên tổng số người, bảng theo tool, và ba danh sách Chưa bắt đầu, Lâu không dùng, Đang dùng
  And người ở nhóm chưa xếp cũng xem được, kèm lý do
  And danh sách trống thì nói rõ là không có ai

Scenario: AC-12 Chưa đủ số liệu (phần f)
  Given app mới đếm được ít ngày hơn mốc lâu không dùng
  Then trang nói đếm từ ngày nào và khi nào mới biết được ai lâu không dùng

Scenario: AC-13 Soạn tin hỏi thăm (phần f)
  When admin bấm "Soạn tin hỏi thăm" ở Chưa bắt đầu hoặc Lâu không dùng
  Then hộp soạn tin mở với đúng những người trong danh sách đó, trừ chính admin, mức Thông tin và nội dung gợi ý sửa được
  And danh sách không còn ai để gửi thì không có nút này

Scenario: AC-15 Nhóm menu Vận hành (phần f)
  Then admin thấy nhóm Vận hành đứng ngay trên nhóm Quản trị, gồm Mức sử dụng rồi Nhắn tin
  And member không thấy nhóm này, và mở thẳng đường dẫn thì thấy trang chưa được cấp quyền

Scenario: AC-14 Chỉnh mốc trên trang (phần f)
  When admin đổi mốc rồi lưu
  Then các danh sách và câu chữ có số ngày đổi theo
  When nhập số ngoài khoảng
  Then không lưu và nói rõ khoảng cho phép
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-6 | unit | `apps/app/src/contexts/monitoring/domain/usage-status.test.ts`, `apps/app/src/contexts/monitoring/application/usage-overview.test.ts` | b |
| AC-7, AC-8 | unit | `apps/app/src/contexts/monitoring/application/usage-overview.test.ts` | b |
| AC-9, AC-10 | unit | `apps/app/src/server/monitoring/usage-overview-api.test.ts` | b |
| AC-11 – AC-15 | e2e | `e2e/specs/224-usage-page.spec.ts` | f |

## Hợp đồng API
Hai route của tool `admin`, `Cache-Control: no-store`. "Cách đây N ngày": 0 là hôm nay, 1 là hôm qua, theo ngày VN.

| Route | Thân | 200 |
|---|---|---|
| `GET /api/admin/usage` | | `UsageOverview` |
| `PUT /api/admin/usage/thresholds` | `{ "startDays": 7, "idleDays": 30 }` | `{ "startDays", "idleDays" }` |

```
UsageOverview = {
  today: "YYYY-MM-DD",
  countedSince: "YYYY-MM-DD" | null,       // null: chưa có số đếm nào
  thresholds: { startDays, idleDays },
  regularDays: 10,                         // "dùng đều" là từ bao nhiêu ngày
  tools: [{ tool, adminOnly, granted, active, regular }],   // số người
  people: [{
    userId, username, isAdmin,
    group: "active" | "idle" | "not_started" | "undecided",
    lastUsedDaysAgo: number | null,        // ở mọi tool, kể cả tool nay đã thu hồi
    tools: [{
      tool,
      state: "active" | "idle" | "not_started" | "new" | "unknown" | "unused",
      lastUsedDaysAgo: number | null,      // null: không có số nào còn giữ
      grantedDaysAgo: number | null,       // null: admin
      uses: number[30]                     // lượt mở + lượt thao tác từng ngày, hôm nay ở cuối
    }]
  }]
}
```

- `tools` theo thứ tự danh mục, gồm cả tool chỉ admin (`adminOnly: true`, hôm nay là `slack-catchup`): bỏ qua nó thì admin chỉ dùng tool đó sẽ thành "không dùng gì".
- `people` theo tên tăng dần; `people[].tools` chỉ có tool được cấp, cùng thứ tự với `tools`. Không có trong mảng = chưa cấp.
- `PUT` đòi đủ hai mốc; số nguyên trong khoảng ở mục Luật, sai → `400 invalid_input`.
- Lỗi khác: `401`, `403`, `415` như mọi route `admin`.

### Để phần `f` lưu ý
- Mở form soạn tin (223) với người nhận chọn sẵn: `navigate({ to: "/admin/messages", state: messagePrefillState({ people, body }) as never })`. Chưa có e2e cho đường này, thêm ở story này.
- Bốn nit còn lại của 223f, sửa cùng: `pruneSelected` chỉ báo khi đang chọn từng người; 409 ở "Chọn từng người" bị câu "Chọn ít nhất một người." đè; mã 4xx lạ đang dùng câu "Mất kết nối lúc đang gửi"; hộp Ai đã đọc không có nút chính khi không còn ai để đính chính.
- Trần bundle khu Quản trị còn dư 1,1 kB (214,9/216): tính trước việc tách phần tải riêng hoặc nâng trần (ADR-0074).
- Số ở câu đầu trang: người có `group: "active"` trên `people.length`. Số ngày trong câu là `idleDays`, không viết cứng 30.
- Ô `idle` hoặc `unknown` có `lastUsedDaysAgo: null` thì ghi "không dùng từ <countedSince>", không ghi "chưa dùng lần nào".
- Người ở nhóm `active` hay `idle` mà không ô nào giải thích được là vì họ dùng một tool nay đã thu hồi: hiện `people[].lastUsedDaysAgo`.
- `grantedDaysAgo` chỉ nên hiện ở ô `new` và `not_started`: ngày cấp có từ trước khi deploy 220 có thể là ngày sửa quyền gần nhất.
- Admin chỉ vào khu Quản trị thì không có lượt dùng nào (220), nên vẫn có thể ở "Lâu không dùng".
- Số ngày có dùng của một ô = số phần tử khác 0 của `uses`.
- `uses` chỉ so được trong cùng một ô: lượt của Todo và của Worklog không cùng nghĩa (ADR-0086). Chiều cao vạch tính theo ô.
- Người nhận điền sẵn: lấy `userId` của nhóm, bỏ chính người đang xem, truyền bằng trạng thái của router (spec 223, "Để phần `f` lưu ý"). Nội dung gợi ý có số ngày thì lấy từ mốc.
- Nhóm `undecided` không có trên canvas. Lý do lấy từ ô: `new`, `unknown`, `unused`, hoặc không có tool nào.
- Trang không có tín hiệu đẩy: tải lại khi mở trang và khi quay lại tab. Lưu mốc xong thì tải lại `GET`.
- Harness: `POST /__test__/usage` dựng số đếm của ngày bất kỳ, chưa có hàm trong fixture `Harness` vì phần `b` không đụng `e2e/` (`docs/architecture/testing-harness.md`); ngày được cấp lấy theo đồng hồ harness lúc cấp quyền.

### Để 227 lưu ý
Số người Chưa bắt đầu và Lâu không dùng lấy từ `UsageOverview` (use case `GetUsageOverview`), đừng tính lại luật ở chỗ khác.

## Tác động domain
- Thuật ngữ mới: Bắt đầu đếm từ, Tình trạng dùng, Nhóm sử dụng, Dùng đều, Mốc sử dụng (`docs/domain/ubiquitous-language.md`).
- Port mới: `AccountDirectory` (`apps/app/src/contexts/monitoring/application/account-directory.port.ts`), composition root cài bằng Identity & Access (luật L20: context không import Identity). Trả cả tài khoản bị khoá để 225 dùng lại.
- Port đổi: `UsageRepository` thêm đọc lần dùng cuối và ngày cũ nhất; `UserAccessRepository` thêm đọc ngày được cấp.
- Không migration: hai mốc nằm ở `SettingStore`, khoá `monitoring.usageThresholds`.
- ADR: bổ sung 224 trong `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Canvas: https://claude.ai/artifact/TuU236cnCthYnY7yobaemr (19 artboard; nửa sau `project/app.css` là CSS gợi ý). Đường dẫn trang: `/admin/usage`.

### Menu
- **Thứ tự nhóm:** các tool, Thiết lập, **Vận hành** (`ops`), Quản trị. Giữ Quản trị cuối cùng.
- **Khoá lại e2e:** 088, 145, 173 thêm `"ops"` vào giữa `"setup"` và `"admin"`.
- **Thứ tự mục:** Mức sử dụng, Nhắn tin. Nhắn tin luôn cuối; các trang sau chen vào trên nó.
- **Mặc định mở.** `groupOpen` hiện chỉ gập `admin` nên không phải sửa. Nếu gập thì e2e 223 đã khoá sẽ hỏng: nó bấm `nav-messages`, còn fixture `NAV_ALL_OPEN` không có `ops`.
- **Icon:** nhóm dùng `IconActivity`. Mục Mức sử dụng cần icon mới `IconUsage`, path: `M2.25 13.75h11.5M4.5 13.75V9M8 13.75V3M11.5 13.75V6.5`.
- **Code phải đụng:**
  - `section` thêm `"ops"`; `NavGroup.kind`, `navGroups`, `navCopy.ops`.
  - Vạch ngăn `[data-nav-group="ops"]` trong `Sidebar.module.css`.
  - `ROUTE_USAGE` thêm `/admin/usage: null`.

### Bố cục từng phần
Từ trên xuống, các khối cách nhau `--space-8`:
1. **Đầu trang:** h1 "Mức sử dụng" ở thanh trên. Câu trả lời bằng `t-title-page`, câu định nghĩa lượt `--ink-muted`, rồi dòng nêu hai mốc kèm nút ghost "Đổi mốc".
2. **Khối Chưa đủ số liệu:** `Notice` mặc định, chỉ hiện khi `countedSince` là null hoặc số ngày đã đếm < `idleDays`.
3. **Số người theo tool:** bảng rộng tối đa 720px, 4 cột.
4. **Chưa bắt đầu**, 5. **Lâu không dùng:** tiêu đề kèm số người, câu giải thích, nút secondary "Soạn tin hỏi thăm" bên phải (màn hẹp thì xuống dưới câu giải thích), bảng người × tool.
6. **Chưa xếp:** gom theo lý do, mỗi lý do một hàng chứa danh sách tên. Tuần đầu có 40 người vẫn chỉ tối đa 4 hàng. Trống thì ẩn cả mục.
7. **Đang dùng:** cùng bảng, dài nhất nên đứng cuối.

**Bảng người × tool** (một component dùng 3 lần):
- `table-layout: fixed`, cột tên 184px, các cột tool chia đều nên thẳng hàng suốt trang.
- Cột tool chỉ admin bỏ khỏi danh sách không có admin nào, giữ chỗ trống ở cuối. Ô của member ở cột đó để trống, chỉ có chữ cho trình đọc màn hình.
- Dưới 1100px (cùng ngưỡng trang Nhắn tin): mỗi người một khối, tên tool bên trái; ẩn ô chưa cấp.

**Vạch:**
- SVG 150×19, 30 vị trí cách 5px, dày 3px, màu `--ai`, trục `--border`, `aria-hidden`.
- Cao = 17 × lượt / lượt cao nhất **của ô đó**, thấp nhất 3px. Cả 30 ngày bằng 0 thì không vẽ.

**Token:** `--status-warning` cho ô idle và not_started (luôn có chữ), `--ink-muted` cho phần phụ, `--border-subtle` giữa hàng, `--surface-1` cho khối đổi mốc.

**Đổi mốc:**
- Khối form thay đúng chỗ dòng nêu mốc, focus vào ô đầu.
- Ô `type="text" inputmode="numeric"`, để "1,5" hay "abc" còn nguyên cho người dùng sửa.
- Lỗi khoảng hiện khi bấm Lưu, thay dòng gợi ý khoảng, focus ô sai đầu tiên, không gọi API.
- Đang lưu: `fieldset disabled`.
- Lỗi mạng (và mọi lỗi khác): giữ số đã nhập.
- Huỷ hoặc lưu xong: focus về "Đổi mốc". Câu đã lưu mất khi mở form lại hoặc rời trang.

### Copy
`{d}` = idleDays, `{s}` = startDays, `{r}` = regularDays. Ngày `dd/MM`, trong khối Chưa đủ số liệu là `dd/MM/yyyy`. `{cách đây}` = hôm nay / hôm qua / N ngày trước (viết hoa khi đầu câu). Tên tool lấy theo registry.

| Chỗ | Chữ |
|---|---|
| Nhóm, mục, h1 | Vận hành / Mức sử dụng / Mức sử dụng |
| Câu đầu, đủ số liệu | {a} trong {n} người có dùng trong {d} ngày qua |
| Câu đầu, chưa đủ | {a} trong {n} người có dùng từ {ngày bắt đầu đếm} tới nay |
| Câu đầu, chưa có số | Chưa ai trong {n} người có lượt dùng |
| Dưới câu đầu | Mỗi lần mở màn hình hoặc thao tác trong một tool là một lượt. Tab để quên và khu Quản trị không tính. |
| Dòng mốc, nút | Chưa bắt đầu: quá {s} ngày. Lâu không dùng: từ {d} ngày. / Đổi mốc (`aria-label` "Đổi hai mốc") |
| Form, hàng 1 | Chưa bắt đầu / được cấp quá [ ] ngày mà chưa dùng / Từ 1 đến 90 ngày. |
| Form, hàng 2 | Lâu không dùng / không dùng từ [ ] ngày trở lên / Từ 7 đến 180 ngày. |
| Form, chú thích | Mọi admin dùng chung hai mốc này. Đổi xong, các danh sách bên dưới được xếp lại. Số người đang dùng cũng tính theo mốc mới. |
| Form, nút | Lưu mốc / Đang lưu… / Huỷ |
| Lỗi khoảng | Nhập số nguyên từ 1 đến 90. / Nhập số nguyên từ 7 đến 180. |
| Lỗi lưu | Chưa lưu được mốc. Kiểm tra mạng rồi bấm lại. |
| Lưu xong | Đã lưu mốc. Các danh sách đã xếp lại. |
| Lưu xong, tải lại lỗi | Đã lưu mốc mới. Danh sách chưa xếp lại được, mở lại trang để xem. (dòng mốc nêu mốc vừa lưu; câu mất khi tải lại được) |
| Chưa đủ: tiêu đề | Chưa đủ số liệu |
| Chưa đủ: đã đếm N ngày | App đếm lượt dùng từ 20/12/2026, tới nay được 10 ngày. Từ 19/01/2027 mới biết được ai lâu không dùng. Trong lúc chờ, người chưa có lượt dùng nào nằm ở mục Chưa xếp. (ngày = countedSince + {d}) |
| Chưa đủ: chưa có số | App chưa đếm được lượt dùng nào. Số liệu bắt đầu từ lần tới có người mở một tool. Sau đó {d} ngày mới biết được ai lâu không dùng. |
| Bảng tool: tiêu đề, câu | Số người theo tool / Đang dùng là có dùng trong {d} ngày qua. Dùng đều là đang dùng và có dùng từ {r} ngày trở lên trong 30 ngày qua. |
| Bảng tool: cột | Tool / Được cấp / Đang dùng / Dùng đều. Dưới tên tool chỉ admin: Chỉ admin |
| Tiêu đề danh sách | Chưa bắt đầu, N người / Lâu không dùng, N người / Chưa xếp, N người / Đang dùng, N người (trống thì bỏ ", N người") |
| Câu Chưa bắt đầu | Được cấp tool quá {s} ngày mà chưa dùng tool nào. |
| Câu Lâu không dùng | Không dùng tool nào từ {d} ngày trở lên. Có thể họ đang nghỉ hoặc đã chuyển nhóm, nên hãy hỏi trước. Ai không cần nữa thì khoá ở trang [Thành viên], dữ liệu của họ vẫn giữ nguyên. |
| Câu Chưa xếp | Chưa kết luận được gì về những người này, nên chưa cần hỏi thăm. |
| Câu Đang dùng | Mỗi vạch là một ngày trong 30 ngày qua, hôm nay ở bên phải. Vạch cao là hôm đó dùng nhiều. Chỉ so các ngày trong cùng một ô, không so giữa các tool. |
| Cột bảng người | Người dùng / {tên tool} / {tên tool} (chỉ admin) |
| Dưới tên | Admin / Admin, là bạn / Dùng tool đã thu hồi, {cách đây} |
| Ô active, idle có số | {Cách đây}, dùng N ngày (N = 0 thì chỉ {Cách đây}) |
| Ô idle không có số | Không dùng từ {ngày bắt đầu đếm} / Ngày app bắt đầu đếm |
| Ô unknown | Chưa đủ số liệu / Không dùng từ {ngày bắt đầu đếm} (countedSince null thì bỏ dòng hai) |
| Ô not_started | Chưa bắt đầu / Được cấp {cách đây} |
| Ô new | Mới được cấp / Được cấp {cách đây} |
| Ô unused, chưa cấp | Chưa dùng / Chưa cấp |
| Lý do `unknown` | Chưa đủ số liệu / Được cấp tool từ trước khi app bắt đầu đếm và chưa có lượt dùng nào từ đó tới nay. (countedSince null: App chưa đếm được lượt dùng nào.) |
| Lý do `new` | Mới được cấp / tên kèm ({cách đây}), lấy `grantedDaysAgo` lớn nhất / Được cấp chưa quá {s} ngày và chưa dùng. |
| Lý do `no_tool` | Chưa được cấp tool / Cấp tool ở trang [Thành viên]. |
| Lý do `admin` | Admin chưa dùng / Admin có sẵn mọi tool nên không tính là chưa bắt đầu. |
| Trống: Chưa bắt đầu | Không có ai được cấp tool quá {s} ngày mà chưa dùng. |
| Trống: Lâu không dùng | Không có ai ngừng dùng từ {d} ngày trở lên. |
| Trống: Lâu không dùng, chưa đủ số | Chưa biết được. Xem lại từ 19/01/2027. |
| Trống: Đang dùng | Không có ai dùng trong {d} ngày qua. |
| Trống khi chưa có số nào | Chưa bắt đầu và Lâu không dùng: Chưa biết được, vì app chưa đếm được lượt dùng nào. Đang dùng: Chưa ai có lượt dùng. |
| Nút | Soạn tin hỏi thăm |
| Tin gợi ý, Chưa bắt đầu | Chào bạn, bạn đã được cấp tool trong Bridge Tools nhưng chưa dùng lần nào. Bạn có vướng gì lúc bắt đầu không? Nhắn lại cho mình qua chat nhé. |
| Tin gợi ý, Lâu không dùng | Chào bạn, lâu rồi bạn chưa dùng Bridge Tools. Bạn còn cần app không, hay đang vướng chỗ nào? Nhắn lại cho mình qua chat nhé. |
| Đang tải | Đang tải số liệu… |
| Lỗi tải | Không tải được số liệu / Kiểm tra app còn chạy rồi thử lại. / Thử lại |
| Tải lại lỗi, còn số cũ | Chưa cập nhật được. Đang hiện số liệu của lần tải trước. |

**Thứ tự xét lý do Chưa xếp:** không có tool; có `unknown`; mọi tool `new`; còn lại là `admin`.

### data-testid
- **Menu:** `nav-group-ops` (`data-nav-group="ops"`), `nav-usage`, `nav-messages` (giữ).
- **Trang:** `usage-page`, `usage-summary`, `usage-not-enough`, `usage-loading`, `usage-error`, `usage-retry`, `usage-refresh-error`.
- **Mốc:** `usage-thresholds`, `usage-thresholds-edit` (`aria-expanded`), `usage-thresholds-form`, `usage-start-days`, `usage-idle-days`, `usage-start-error`, `usage-idle-error`, `usage-thresholds-error`, `usage-thresholds-save`, `usage-thresholds-cancel`, `usage-thresholds-saved`, `usage-thresholds-saved-stale`.
- **Bảng tool:** `usage-tools`, `usage-tool` (`data-tool`), `usage-tool-granted`, `usage-tool-active`, `usage-tool-regular`.
- **Danh sách:** `usage-group` (`data-group` = `not_started` | `idle` | `undecided` | `active`), `usage-count`, `usage-message`, `usage-empty`, `usage-members-link`, `usage-people`.
- **Người:** `usage-person` (`data-user-id`), `usage-person-name`, `usage-person-note`.
- **Ô:** `usage-cell` (`data-tool`, `data-state` = state của API hoặc `none`).
- **Lý do:** `usage-undecided-reason` (`data-reason` = `unknown` | `new` | `no_tool` | `admin`).
- **Nhắn tin, mới:** `message-send-rejected`.
- **ARIA:** lỗi ô nối bằng `aria-invalid` và `aria-describedby`; lỗi dùng `role="alert"`; đang tải và đã lưu dùng `role="status"`.

### Bốn nit trang Nhắn tin
1. **`pruneSelected`:** không có copy; chỉ báo khi `mode === "people"`.
2. **(a) 409 khi Chọn từng người:** giữ câu cũ "Không còn ai nhận được tin này. Chọn người khác." ở `message-to-error`.
   - Lỗi server đứng trước lỗi tại chỗ (`outcome.to ?? local.to`) tới khi người dùng chọn lại.
   - Lúc này không hiện thêm `message-dropped` "Không còn ai trong danh sách…", vì hai câu gần trùng.
   - Chỉ bỏ một phần người thì vẫn hiện câu "Đã bỏ {tên}…".
3. **(b) Mã 4xx lạ:** `Notice` error, `role="alert"`, testid `message-send-rejected`.
   - Tiêu đề: "Chưa gửi được tin".
   - Thân: "Chưa ai nhận được tin này. Nội dung vẫn còn nguyên, bấm Gửi tin để thử lại. Vẫn không được thì chép tin rồi gửi qua chat."
   - Không có nút "Xem mục Đã gửi". Mất mạng, 5xx và thân hỏng giữ câu cũ.
   - `MessageCallError` cần phân biệt được 4xx, kể cả khi thân không có `error`.
4. **(c) Hộp Ai đã đọc, tin đã thu hồi, không còn ai để đính chính:** không đổi chữ. "Chép tên" thành nút chính, vì chỉ còn cách báo họ qua chat; "Đóng" là phụ. Còn người để đính chính thì như cũ.

### Quyết ở GATE 2
- AC-13: thêm `level?` vào `MessagePrefill`; tin hỏi thăm chọn sẵn Thông tin, tin đính chính vẫn để trống mức.
- Chưa đủ số liệu thì câu đầu trang nói "từ {ngày bắt đầu đếm} tới nay". Mục Chưa xếp ẩn khi không có ai.
- Giữ ba phần thêm ngoài AC: câu "Đã lưu mốc…", nhãn "Admin, là bạn", trạng thái tải lại lỗi mà còn số cũ.
- Tin gợi ý Lâu không dùng không nêu số ngày: mốc 30 ngày sai với người đã bỏ 67 ngày.
- Trang của nhóm Vận hành ở `apps/app/web/src/app/operations/` với `pages.ts` riêng, gồm cả trang Nhắn tin chuyển từ `app/admin/messages`, để khu Quản trị không phải tải và có trần bundle riêng (ADR-0074). Vẫn là tool `admin` khi kiểm quyền.

## Hiệu năng
- Cỡ dữ liệu thật và trần: 50 người × 4 tool × 365 ngày = tối đa khoảng 73 nghìn hàng. Lần dùng cuối tính bằng một câu gộp trong SQLite; chỉ số của 30 ngày gần nhất (tối đa 6 nghìn hàng) được đọc ra.
- Mở màn hoặc bấm nút phát bao nhiêu request: mở trang một `GET`, lưu mốc một `PUT` và một `GET`. Không gọi hệ ngoài. Response khoảng 20–35 KB với 50 người; đo thử 73 nghìn hàng, 50 người: `execute()` khoảng 35 ms (máy cloud, SQLite trong RAM).
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có việc nào lâu tới vậy.

## Ngoài phạm vi
- Tạm dừng tool của người lâu không dùng, "Xin dùng lại": user đã bỏ (epic, 2026-12-29).
- Số người dùng cùng lúc: trang Tốc độ (226).
- Xem theo khoảng ngày tự chọn, xuất file.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: tình trạng, nhóm, kiểm hai mốc.
2. Port `AccountDirectory`, phương thức đọc của `UsageRepository` và `UserAccessRepository`, adapter SQLite.
3. `GetUsageOverview`, `UsageThresholdSetting`; route; lắp ở `composition-root.ts`; harness.
4. Docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 14 AC, phần b giữ AC-1 – AC-10 |
| 1b Tư vấn | 2026-12-30 | advisor (solution, `general-purpose` theo `solution-advisor.md`): hướng đúng, khuyên 9 điểm. Quyết: nhận cả. Hai điểm đổi hợp đồng: "mới được cấp" chỉ khi chưa dùng từ lúc được cấp (mốc 90/7 che mất người đã bỏ), thêm `people[].lastUsedDaysAgo`; bỏ `daysUsed` vì suy ra được. Đo thử: gộp lần dùng cuối trên 73 nghìn hàng khoảng 22 ms (máy cloud) |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`): hai route, port `AccountDirectory`, luật ở `domain/usage-status.ts`, harness `POST /__test__/usage`. Không migration |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e xanh. Kiểm migration và e2e do CI của PR #60 chạy |
| 6 Review phần b | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVED: 0 must-fix, 3 should-fix (test ngày cấp không bắt được lỗi lấy ngày UTC, thiếu test vai trò admin thật, thiếu docs port), 2 nit. Đã sửa hết; phần sửa orchestrator tự soát |
| User duyệt | 2026-12-30 | Giữ nguyên cả 5 điểm orchestrator tự chốt của story này (danh sách ở `.claude/campaigns/app-operations.md`, "User đã duyệt") |
| 2 Design | 2026-12-30 | Designer dựng canvas https://claude.ai/artifact/TuU236cnCthYnY7yobaemr (19 artboard). GATE 2 tự duyệt theo quyền uỷ, xem "Quyết ở GATE 2". Dựng nhóm menu Vận hành ngay ở story này, thêm AC-15 |
| 3 Khoá hành vi | 2026-12-30 | `e2e-writer`: 17 test, orchestrator tự chạy lại: đỏ hết vì chưa có giao diện. 088, 145, 173 chỉ thêm `"ops"` vào danh sách nhóm menu. GATE 3 tự duyệt theo quyền uỷ, đã khoá |
| 4 Implement phần f | 2026-12-30 | `implementer`: tách `app/operations` khỏi khu Quản trị (`7cab2116`), trang Mức sử dụng (`a5f724d4`), sửa theo góp ý (`ee978f42`). Trần bundle: admin 216 → 208, operations mới 179 |
| 5b Dùng thử | 2026-12-30 | `user-tester` vai admin: xong cả 4 việc, không kẹt. Đã sửa: "Không dùng từ…" bị hiểu là lần dùng cuối, form không báo số đang dùng cũng đổi, trang Nhắn tin tự cuộn qua danh sách người nhận. Để user chọn: nêu tên tool đã thu hồi (phải đổi API); nhắc chép tin sau khi gửi hỏi thăm; trừ chính admin khỏi số đang dùng |
| 5c Soát màn thật | 2026-12-30 | Designer soát: ĐẠT, 6 nên sửa, sửa hết ở `ee978f42`; orchestrator tự xem lại các màn chính. Chưa chụp: hộp Ai đã đọc khi không còn ai để đính chính, 409 khi chọn từng người, menu thu gọn, danh sách 40–50 người |
| 6 Review phần f, vòng 1 | 2026-12-30 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 2 should-fix (tin có thể đã gửi mà báo chưa ai nhận; "tool đã thu hồi" khi tool đã được cấp lại), 3 nit. Sửa hết |
| 6 Review phần f, vòng 2 | 2026-12-30 | Độc lập: `reviewer` — APPROVE: 0 must-fix, 0 should-fix, 1 nit để 225f (xem spec 225, "Để phần `f` lưu ý") |
| 6b Có gì mới | 2026-12-30 | `whats-new-writer`: 2 câu |
| 5 Verify phần f | 2026-12-30 | Đủ các bước của `pnpm verify` tại chỗ, bản cuối, e2e chia ba phần chạy song song: 1869 e2e xanh, typecheck, unit, khoá, migration, bundle xanh. Đóng story |
