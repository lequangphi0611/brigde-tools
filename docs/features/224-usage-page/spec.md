# 224 — Trang Mức sử dụng

- Trạng thái: in-progress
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
| AC-11 – AC-14 | e2e | `e2e/specs/224-usage-page.spec.ts` | f |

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
Theo canvas của epic, artboard "Mức sử dụng". Bước design của phần `f` chốt chi tiết; ba điểm canvas chưa có: nhóm chưa xếp, lúc chưa đủ số liệu, và chỗ chỉnh hai mốc.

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
