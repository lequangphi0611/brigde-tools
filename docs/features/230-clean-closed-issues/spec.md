# 230 — Tự dọn nội dung issue đã đóng

- Trạng thái: in-progress
- Tool: translator
- Context: Tracking (luật dọn, issue, nội dung), Translation phía app (bản dịch của nội dung bị dọn)
- Cần UI: có
- Epic: `docs/product/epics/app-operations.md` (mốc 3). Phần `b` (server) xong trước, phần `f` (màn hình) làm sau. Bộ đệm bản dịch là của 231.

## User story
Là admin, tôi muốn app tự bỏ nội dung của những issue đã đóng từ lâu mà không ai còn cần, để dữ liệu ngừng phình mãi; và tôi phải thấy trước sẽ mất gì rồi mới bật. Là member, khi cần lại một issue như vậy tôi đọc lại được từ GitHub.

## Hành trình
**Admin:** trang Dữ liệu nói nội dung issue và bản dịch chiếm nhiều nhất → chọn số ngày (gợi ý 30) → xem danh sách issue sẽ bị dọn, tổng dung lượng, và bao nhiêu issue được giữ vì sao → xác nhận → app dọn ngay, rồi mỗi ngày một lượt → trang cho biết lượt vừa rồi dọn bao nhiêu → không thích thì tắt.

**Member:** tìm ra một issue cũ trong Inbox hay Backlog, title vẫn còn → mở ra thấy nội dung đã được dọn → bấm Tải lại → đọc được bản gốc → cần tiếng Việt thì bấm Dịch ngay.

## Luật

**Xoá đúng những thứ sau, không gì khác.**

| Bị xoá | Lấy lại bằng |
|---|---|
| Nội dung (body) của issue | Tải lại từ GitHub |
| Mọi comment của issue | Tải lại từ GitHub; comment đã bị xoá trên GitHub thì mất hẳn |
| Bản dịch của body và comment | Dịch ngay |
| Việc dịch cũ của issue đang nằm ở trạng thái lỗi | Dịch ngay |

**Không bao giờ xoá:** issue và link, title và bản dịch của title, label, assignee, trạng thái, quan hệ cha con; dấu đã đọc, Ghim, Quan tâm của mọi người; "Đóng từ lúc"; và mọi dữ liệu cá nhân: Todo, Worklog Assistant và bộ rule, memo Slack.

**Bộ đệm bản dịch** không đi theo issue: từ 231, cùng công tắc này xoá đoạn đã cũ trong bộ đệm, cũng phải xem trước và xác nhận (`docs/features/231-clean-translation-cache/spec.md`).

**Mặc định tắt.** Chưa bật thì app không dọn gì. Cài đặt hỏng hay ngoài khoảng cho phép cũng coi là tắt.

**Bật phải xem trước.** Bật, hay hạ số ngày, phải gửi kèm dấu của đúng danh sách vừa xem; danh sách đã khác đi thì app từ chối và phải xem lại. Nâng số ngày hay tắt thì không cần xem, vì không làm mất thêm gì. Số ngày từ 14 đến 365, một con số chung cho cả app.

**Issue bị dọn** khi đã đóng ít nhất số ngày đó (theo "Đóng từ lúc" của 229) và không thuộc diện giữ. Issue chưa từng tải nội dung thì không có gì để dọn.

**Được giữ** nếu có một trong các điều sau (đếm theo lý do đầu tiên trong bảng):

| Mã | Nghĩa |
|---|---|
| `pinned` | có người đang Ghim |
| `interested` | có người bấm Quan tâm |
| `unread` | có người bấm Đánh dấu chưa đọc mà chưa mở lại (chỉ chưa đọc vì có bản dịch mới thì không tính) |
| `updated` | trên GitHub vẫn có thay đổi trong số ngày đó (ai đó comment vào issue đã đóng chẳng hạn) |
| `used` | trong số ngày đó có người tải lại, hoặc có bản dịch mới |
| `translating` | còn việc dịch đang chờ, đang chạy, đang bị giữ, hoặc vừa lỗi trong số ngày đó |
| `involved` | nút Quan tâm đang bật với một người vì họ được nhắc tên hay đã comment; họ bấm Bỏ quan tâm thì hết. GitHub login chưa tra được cũng tính, để một lần GitHub lỗi không làm mất lý do giữ |

"Người" gồm cả tài khoản đang bị khoá, vì khoá có thể chỉ là tạm. Với admin có từ trước bản 103, dấu chưa đọc chung ngày đó được chép sang và cũng tính là tự đánh dấu, tới khi họ mở issue hoặc bấm đọc hết. Được assign thì không tính: gần như issue nào cũng có người được assign.

**App phải chắc là issue còn đóng.** Issue nằm trên một board mà app quét được trong 24 giờ qua thì app tự biết. Các issue còn lại (đã rời board, board đang tạm dừng quét, board quét lỗi) thì app hỏi GitHub ngay trước khi dọn:
- GitHub nói còn đóng và không đổi trong số ngày đó: dọn.
- Đã mở lại, vừa có thay đổi, hay không đọc được: giữ.
- GitHub không trả lời: giữ hết phần còn lại, một giờ sau thử lại.

Hệ quả: issue chỉ "đóng" theo cột Done của board mà trên GitHub vẫn mở, khi đã rời board, thì không bao giờ bị dọn.

**Lúc nào dọn.** Ngay sau khi bật hay đổi số ngày, rồi mỗi ngày (giờ VN) một lượt. Mỗi lần 50 issue; trước mỗi lần app xét lại từ đầu luật còn bật không và từng issue còn đủ điều kiện không, nên tắt giữa chừng hay vừa Ghim một issue thì có tác dụng ngay.

**Tải lại** dùng nút Tải nội dung đã có (023): ai xem được issue đều tải được. Im lặng, không báo ai, không tự dịch. Dịch ngay trả tiền theo luật đang có (116): key của người bấm, không có thì key của app; đoạn còn trong bộ đệm thì không tốn lượt AI (từ 231, bộ đệm của issue đã dọn thường cũng đã mất). Issue vừa tải lại được giữ thêm đủ số ngày đó.

**Issue mở lại** không phải issue mới: không toast "issue mới", không làm ai có thêm dấu chưa đọc vì nội dung cũ. App tự lấy lại nội dung và dịch bù mọi nội dung cũ, kể cả title (`catch_up` của 018, app trả), kể cả khi đã có người tải lại từ lúc issue còn đóng, vì bản dịch cũ đã mất. Comment tới sau khi mở lại thì vẫn báo như thường. Ngoại lệ, có từ 023: issue vừa mở lại trên GitHub mà có người bấm Tải lại trước khi app kịp quét (vài phút), thì comment mới nằm trong lần tải đó được dịch bù chứ không báo.

## Acceptance criteria

```gherkin
Scenario: AC-1 Mặc định tắt
  Given app vừa cài, có issue đóng nhiều năm
  When tới giờ dọn
  Then không có gì bị xoá, không hỏi GitHub
  When cài đặt hỏng hay số ngày ngoài 14 đến 365
  Then coi như tắt

Scenario: AC-2 Xem trước
  When admin xem trước với 30 ngày
  Then thấy đủ mọi issue sẽ dọn, đóng lâu nhất trước, với title, link, đóng từ lúc nào, dung lượng, và issue nào còn phải hỏi lại GitHub
  And thấy tổng dung lượng, và số issue được giữ theo từng lý do
  And chưa có gì bị xoá
  When đổi số ngày
  Then danh sách đổi theo

Scenario: AC-3 Bật, chỉnh, tắt
  When bật mà chưa xem trước
  Then từ chối, không có gì đổi
  When danh sách đã khác so với lúc xem
  Then từ chối, phải xem lại
  When bật với đúng danh sách vừa xem
  Then luật được bật, và app dọn ngay
  When hạ số ngày
  Then phải xem trước như lúc bật
  When nâng số ngày, hoặc tắt
  Then được ngay

Scenario: AC-4 Xoá gì, giữ gì
  When dọn một issue
  Then body, comment, bản dịch của chúng và việc dịch lỗi cũ biến mất
  And title, bản dịch title, link, label, assignee, trạng thái, dấu đã đọc, Ghim, Quan tâm, "Đóng từ lúc" còn nguyên
  And mọi bảng khác của app không đổi một hàng nào, gồm Todo, worklog, rule, memo Slack (bộ đệm bản dịch thì theo luật của 231)

Scenario Outline: AC-5 Issue được giữ
  Given issue đã đóng đủ lâu và <lý do>
  Then không bị dọn, và được đếm ở xem trước
  Examples:
    | lý do |
    | có người Ghim |
    | có người bấm Quan tâm |
    | có người đánh dấu chưa đọc |
    | GitHub có thay đổi trong số ngày đó |
    | vừa có người tải lại hay vừa được dịch |
    | còn việc dịch, hoặc việc dịch vừa lỗi |
    | có người được nhắc tên hay đã comment mà chưa Bỏ quan tâm, kể cả lúc GitHub lỗi nên chưa tra được login của họ |

Scenario: AC-6 Issue app không còn quét
  Given issue đã rời board, hoặc board đang tạm dừng, hoặc board quét lỗi hơn 24 giờ
  When tới lượt dọn
  Then app hỏi GitHub trước
  And GitHub nói còn đóng và lâu không đổi thì dọn; đã mở lại, vừa đổi hay không đọc được thì giữ
  And GitHub không trả lời thì giữ hết, lần sau thử lại

Scenario: AC-7 Đổi ý giữa chừng
  Given đang dọn dở nhiều issue
  When admin tắt, hoặc có người Ghim một issue chưa tới lượt
  Then các issue chưa dọn được giữ
  When app tắt giữa chừng
  Then không issue nào bị dọn một nửa

Scenario: AC-8 Tải lại
  Given issue đã dọn
  When người xem được issue bấm Tải lại
  Then đủ body và comment như trên GitHub, không ai bị báo, không có việc dịch nào tự tạo
  When bấm Dịch ngay
  Then dịch như thường
  And issue không bị dọn lại trước khi đủ số ngày kể từ lúc tải

Scenario: AC-9 Mở lại
  Given issue đã dọn được mở lại, kể cả khi trên GitHub giờ cập nhật không đổi (đổi cột trên board)
  When app quét
  Then nội dung về lại và được dịch bù, không toast, không ai có thêm dấu chưa đọc vì nội dung cũ, không có sự kiện "issue mới"
  And comment viết sau đó thì báo như thường
  When đã có người tải lại từ lúc issue còn đóng
  Then mở lại vẫn được dịch bù như trên

Scenario: AC-10 Dọn mỗi ngày
  Given luật đang bật
  Then mỗi ngày giờ VN dọn một lượt; khởi động lại app không dọn thêm lượt nữa trong ngày
  When lượt trước không hỏi được GitHub
  Then giờ sau làm lại
  And log có một dòng mỗi lượt, chỉ số và mã, không tên issue

Scenario: AC-11 Chỉ admin
  When member xem trước, xem cài đặt hay bật
  Then 403
  When chưa đăng nhập
  Then 401

Scenario: AC-12 Khối Tự dọn dữ liệu cũ ở trang Dữ liệu (phần f)
  When admin mở trang Dữ liệu
  Then thấy đang tắt hay bật với bao nhiêu ngày, ai bật, lượt gần nhất dọn được gì
  When chọn số ngày rồi xem trước
  Then mở được hết danh sách, không chỉ vài dòng đầu, và thấy vì sao có issue được giữ
  And nói rõ sẽ mất gì, không đụng gì, và file dữ liệu không nhỏ lại ngay
  When xác nhận
  Then bật; danh sách vừa đổi thì hiện danh sách mới và hỏi lại

Scenario: AC-13 Trang issue đã dọn (phần f)
  When mở issue đã dọn, ở trang đầy đủ hay trong khung
  Then thấy title, câu nói nội dung đã được dọn ngày nào vì issue đóng lâu, và nút Tải lại
  When bấm Tải lại
  Then hiện bản gốc và nút Dịch ngay
  When GitHub không đọc được issue nữa
  Then nói rõ là không lấy lại được, vẫn còn link
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 – AC-9 | unit | `apps/app/src/tools/translator/contexts/tracking/application/content-cleanup.test.ts` | b |
| AC-2 – AC-5, AC-8, AC-9, AC-11 | unit | `apps/app/src/server/content-cleanup-api.test.ts` | b |
| AC-6 | unit | `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts` | b |
| AC-10 | unit | `apps/app/src/tools/translator/contexts/tracking/application/content-cleanup-loop.test.ts` | b |
| AC-1, AC-3, AC-6 trên nhánh thật | unit | `apps/app/src/composition-root.content-cleanup.wiring.test.ts` | b |
| AC-12, AC-13 | e2e | `e2e/specs/230-clean-closed-issues.spec.ts` | f |

## Hợp đồng API
Tool `translator`, chỉ admin: 401 khi chưa đăng nhập, 403 với member. Giờ là ISO UTC, dung lượng là byte chữ (hơi nhỏ hơn chỗ thật trên đĩa).

### `GET /api/issue-cleanup` (mới)
```
ContentCleanup = {
  rule: { afterDays, enabledAt, enabledBy: string | null, includesCache: boolean } | null,   // null: đang tắt. enabledBy: tên admin, null khi tài khoản không còn. (231) includesCache false: bật trước 231, bộ đệm chưa được dọn
  days: { min: 14, max: 365, suggested: 30 },
  running: boolean,                                                  // đang dọn một lượt
  cleanedIssues: number,                                             // số issue hiện chỉ còn title vì đã dọn
  lastRun: {
    startedAt, finishedAt,
    cleaned: number, bytes: number,                                  // đã dọn trong lượt đó
    cacheEntries: number, cacheBytes: number,                        // (231) số đoạn và dung lượng đã xoá khỏi bộ đệm bản dịch, không nằm trong bytes
    unconfirmed: number,                                             // issue giữ lại vì GitHub nói còn mở, vừa đổi, hay không đọc được
    githubFailed: GitHubFailureReason | null                         // khác null: lượt dở, giờ sau làm lại, và lượt đó ghi đè `lastRun`
  } | null
}
```

### `GET /api/issue-cleanup/preview?days=30` (mới)
Thiếu `days` thì dùng số gợi ý. `days` không phải số nguyên 14–365: `400 invalid_input`. Chỉ đọc.
```
CleanupPreview = {
  afterDays,
  previewId: string,                     // gửi lại khi bật
  issues: [{                             // đủ mọi issue, đóng lâu nhất trước; có thể tới vài nghìn
    id, repo, number, url,
    title: string, titleTranslation: string | null,
    closedSince, bytes,
    askGitHub: boolean                   // app không còn quét issue này: lúc dọn sẽ hỏi lại GitHub, có thể không dọn
  }],
  bytes: number,                         // cộng mọi issue ở trên
  cache: { entries, bytes: number },     // (231) bản dịch cũ trong bộ đệm cũng sẽ xoá; không nằm trong bytes, không có danh sách
  kept: { pinned, interested, unread, involved, updated, used, translating: number }
}
```

### `PUT /api/issue-cleanup` (mới)
Thân strict, tối đa 1 KB: `{ "enabled": false }` hoặc `{ "enabled": true, "afterDays": 30, "previewId"?: "…" }`. Trả về như `GET /api/issue-cleanup`.
- `400 invalid_input`: sai dạng hay số ngày ngoài khoảng.
- `409 preview_required`: bật hay hạ số ngày mà thiếu `previewId`.
- `409 preview_outdated`: danh sách issue, hay hai con số của bộ đệm (231), đã khác lúc xem trước. Xem lại rồi bật.
- (231) Cùng số ngày đang bật: không kèm `previewId` thì không đổi gì; kèm `previewId` khi `rule.includesCache` là `false` thì được kiểm như lúc bật, xong thành `true`. Nâng số ngày mà kèm `previewId` lúc `includesCache` đang `false` cũng vậy; không kèm thì nâng được nhưng vẫn `false`.
- Trả lời ngay, không chờ dọn xong: `running` thường là `true` ngay sau khi bật ở app thật.

### `GET /api/issues/:id` (thêm một trường)
`issue.contentsCleanedAt: string | null`: khác `null` là nội dung đã được dọn lúc đó, `contents` chỉ còn title. Tải lại bằng `POST /api/issues/:id/load` có sẵn; xong thì trường này về `null`.

### Để phần `f` lưu ý
- Khối này nằm ở trang Dữ liệu của 228f (`/admin/data`), phần "Tự dọn dữ liệu cũ" của canvas epic. Canvas có thêm bộ đệm bản dịch: server đã có (231), xem các dòng "(231)" dưới đây.
- (231) Xem trước phải nêu `cache`: bao nhiêu đoạn, bao nhiêu dung lượng, cạnh dung lượng của issue (`bytes` không gồm phần này; cộng hai số nếu muốn một tổng). Không có danh sách để mở ra. Câu giải thích: bản dịch đang đọc được trong app không mất; cái mất là bản để dành để khỏi gọi AI lại.
- (231) Câu xác nhận phải nói việc gì tốn lại tiền AI: issue đã dọn mà có người tải lại rồi bấm Dịch ngay, hoặc mở lại. Bảng đủ ở `docs/features/231-clean-translation-cache/spec.md`.
- (231) `cache.entries` có thể lớn ngay ngày đầu, cả khi `issues` rỗng: bộ đệm có ngày dịch từ đầu, không phải chờ 30 ngày như "Đóng từ lúc". Đừng nói "chưa có gì để dọn" khi chỉ `issues` rỗng.
- (231) `lastRun` chỉ là lượt gần nhất: lượt dở vì GitHub lỗi mà giờ sau làm lại thì `cacheEntries` của lượt sau thường là 0, dù lượt trước đã xoá nhiều. `cleaned` cũng vậy.
- (231) `rule.includesCache` là `false`: nói bộ đệm chưa được dọn và cho xem trước lại với cùng số ngày. Sau đó gửi `PUT` như lúc bật. Bản phát hành đầu tiên đã có cả hai nên ca này hiếm, nhưng server giữ đúng.
- Câu xác nhận phải nói đủ bốn thứ bị xoá ở bảng đầu mục Luật, và một câu về thứ không bao giờ bị đụng.
- `issues` có thể dài hàng nghìn dòng: phải xem được hết (luật của epic), nên cần cuộn ảo hoặc chia trang ở web. API trả đủ một lần.
- `issues` rỗng vẫn bật được. Cài mới hay vừa nâng cấp thì hay gặp: "Đóng từ lúc" của issue cũ chỉ đếm từ ngày cài bản 229, nên 30 ngày đầu danh sách trống. Nói điều đó thay vì để bảng trống.
- `kept.involved` có thể lớn nhất: đây là lý do chính khiến ít issue được dọn. Nên hiện số này cạnh câu giải thích.
- `409 preview_outdated`: tự tải lại xem trước, cho admin thấy danh sách mới, không tự bật.
- Dọn xong thì `issue_content`, `issue_translation` và (231) `translation_cache` ở trang Dữ liệu giảm, `free` tăng, tổng đứng yên. Dữ liệu vừa xoá còn nằm trong các bản sao lưu tới khi bản cũ bị thay (ADR-0062).
- Trang issue: issue đã dọn có `contentsLoaded: true`, khác với "chưa tải nội dung" (`false`) của 023. Phải xét `contentsCleanedAt` trước. `translateNow.count` là 0 khi title đã dịch: đừng hiện "đã dịch hết".
- Sau khi Tải lại, `contents` có bản gốc chưa dịch và `translateNow.count` lớn hơn 0: nút Dịch ngay hiện theo luật có sẵn. Không tự dịch.
- Dọn xong có tín hiệu đẩy `translator.issues`, `translator.queue`, `translator.status`: trang issue đang mở tự đổi. Khối ở trang Dữ liệu thì hỏi lại `GET /api/issue-cleanup` khi `running`.
- Tab Liên quan và ô tìm vẫn thấy issue đã dọn (theo title, số, và vì sao từng liên quan); nhưng ai khớp GitHub login sau khi issue bị dọn thì không thấy nó ở Liên quan, vì comment không còn.
- Trang Lỗi có thể có lỗi `cleanup_failed`, tool `translator`: thêm câu chữ.
- Backend đã có trong `GET /api/admin/data` các loại dữ liệu cần cho con số trước và sau.
- Dựng e2e: app fake không tự dọn. Đóng issue bằng harness có sẵn, tiến đồng hồ, xem trước và bật qua API, rồi `POST /__test__/issue-cleanup` chạy một lượt, trả `{ run }`. Thêm hàm tương ứng vào `e2e/support/harness.ts`.

### Để 231 lưu ý
Đã làm ở `docs/features/231-clean-translation-cache/spec.md`; giữ lại các điểm gốc:
- Cùng một công tắc: đọc luật qua `ContentCleanupStore.rule()`. Xem trước và dấu `previewId` hiện chỉ gồm issue; 231 phải đưa cả bộ đệm vào cả hai, nếu không admin bật mà không biết bộ đệm cũng bị xoá. Ai đã bật trước khi có 231 thì cũng phải được xem rồi mới dọn bộ đệm.
- Bộ đệm (bảng `translation`) chỉ có `created_at`, không biết lần dùng cuối và không biết thuộc issue nào: "cũ" là cũ theo ngày tạo, hoặc phải ghi thêm lần dùng.
- Còn bộ đệm thì Tải lại rồi Dịch ngay, và dịch bù khi issue mở lại, gần như không tốn lượt AI. Dọn bộ đệm xong thì hai việc này tốn lại từ đầu: phải nói ở xem trước.
- Dọn, tải lại, Dịch ngay, rồi issue mới mở lại thì dịch bù xếp lại cả nội dung vừa dịch. Còn bộ đệm thì không tốn gì; dọn bộ đệm rồi thì trả tiền hai lần, nên lúc đó phải bỏ qua nội dung đang có bản dịch đúng.
- Chạy chung lượt với `CleanIssueContents` hay lượt riêng thì cũng dùng `ContentCleanupLoop`, đừng thêm bộ hẹn giờ thứ hai.

## Tác động domain
- Thuật ngữ mới: Dọn nội dung, Luật dọn, Issue đã dọn, Xem trước khi dọn, Tải lại (`docs/domain/ubiquitous-language.md`).
- Tracking: `Issue.contentsCleanedAt`, `Issue.contentsFetchedAt` (migration `0067-issue-content-cleanup`), luật thuần `content-cleanup.ts`, use case `SetContentCleanup`, `CleanIssueContents`, `FindCleanableIssues`, event `IssueContentsCleaned`.
- Translation phía app: nghe `IssueContentsCleaned`, xoá bản dịch trong cùng transaction.
- Port: `GitHubGateway.fetchIssueStates`, `GitHubLoginOwners.possibleViewersOf` mới; `IssueTranslations` mới của Tracking; `TrackingRepository`, `TranslationJobRepository` thêm phương thức.
- ADR: `docs/architecture/adr/0089-clean-closed-issue-contents.md`.

## UI
Canvas epic: khối "Tự dọn dữ liệu cũ" của artboard `DuLieu`. Trang issue đã dọn chưa có artboard. Phần `f` chốt.

## Hiệu năng
- Đo trên máy cloud, 10.000 issue đủ điều kiện, mỗi issue 3 comment (144 MB chữ): tìm danh sách 0,3 giây, tính dung lượng 0,1 giây; app đứng trong lúc đó, chỉ khi admin xem trước hay bật, và một lần mỗi ngày. Dọn cả 10.000 issue mất 1,5 giây, chia thành các lô 50 issue, giữa hai lô app vẫn trả lời. Chưa đo trên máy thật.
- Hỏi GitHub: một lần gọi cho 100 issue, chỉ trạng thái và giờ cập nhật, chỉ với issue app không còn quét. Issue bị giữ vì GitHub nói còn mở thì ngày nào cũng hỏi lại.
- Gọi AI: không, trừ dịch bù khi issue mở lại.

## Ngoài phạm vi
- Bộ đệm bản dịch (231, đã làm riêng).
- Dọn riêng từng board, số ngày riêng cho từng board.
- Xoá hẳn issue, xoá title.
- Làm nhỏ file `app.db` (cần `VACUUM` lúc app dừng).
- Xoá khỏi các bản sao lưu.
- Nút "Dọn ngay" riêng: bật hay đổi số ngày đã dọn ngay.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Migration 0067, luật thuần, đọc và ghi ở repository.
2. `fetchIssueStates` ở port, adapter, fake, contract test.
3. `FindCleanableIssues`, `SetContentCleanup`, `CleanIssueContents`, handler phía Translation.
4. Tải lại và mở lại: `refreshIssue`, `trackingDecision`, `LoadIssueOnDemand`.
5. Bộ hẹn giờ, route, `contentsCleanedAt`, harness, lắp ở `composition-root.ts`, docs, ADR.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2027-01-01 | Phiên duet, orchestrator tự viết spec (không giao `analyst`), đọc "Để 230 lưu ý" của 229, 228, 018. GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 13 AC, phần b giữ AC-1 – AC-11 |
| 1b Giải pháp | 2027-01-01 | Chọn: đánh dấu issue đã dọn bằng cột riêng, xoá body và comment, hỏi GitHub chỉ với issue app không còn quét. Đã loại: dùng lại cờ "chưa tải nội dung", giữ hàng rỗng, xoá cả issue. Ghi ở ADR-0089. Hỏi người review độc lập ở bước 6 |
| 4, 5 Code | 2027-01-01 | Test trước theo AC-1 – AC-11, rồi code. `pnpm typecheck` sạch, `pnpm test` 11208 passed, 2 skipped, `pnpm e2e:lock:check` và `pnpm migrations:check` OK. Chưa chạy trên máy thật, chưa hỏi GitHub thật câu `IssueStates` |
| 6 Review | 2027-01-01 | Người review độc lập (kiêm soát giải pháp): giải pháp đúng hướng; 1 must-fix, 3 should-fix, 5 nit; đã sửa hết. Must-fix: GitHub lỗi lúc tra login thì lý do giữ `involved` biến mất và issue bị dọn. Should-fix: tải lại rồi issue mới mở lại thì không được dịch bù; đánh dấu chưa đọc chưa được tính là còn cần; một test chưa đọc không kiểm được gì |
| 6 Review lần hai | 2027-01-01 | Người review khác, chỉ soát phần sửa (23 đột biến, 5 sống): không còn đường xoá nhầm, không must-fix; 2 should-fix, 4 nit, đã sửa: title cũng được dịch bù khi mở lại, thêm test cho ba chốt chưa có test nào giữ |
| 5 Verify | 2027-01-01 | Sau hai lần sửa: `pnpm typecheck` sạch, `pnpm test` 11217 passed, 2 skipped, `pnpm e2e:lock:check` và `pnpm migrations:check` OK. CI PR #63 ở `2f63bb32`: checks, e2e 1–3, verify đều xanh |
| User duyệt | 2027-01-01 | User giữ cả 9 điểm tự quyết ("Giữ cả chín"), gồm việc giữ issue có người được nhắc tên hoặc đã comment. Danh sách ở file chiến dịch |
