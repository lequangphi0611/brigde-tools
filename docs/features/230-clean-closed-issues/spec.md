# 230 — Tự dọn nội dung issue đã đóng

- Trạng thái: done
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
Canvas: https://claude.ai/artifact/TJ2XsL5Yezi1awR9B4wStd (43 artboard). Số liệu trên canvas là giả.

### Hiểu người dùng
- **Khối Tự dọn:** chỉ admin. Vào vì thấy Nội dung issue và Bản dịch chiếm nhiều chỗ; thỉnh thoảng ghé (giả định). Việc chính: biết chắc mất gì, còn gì, rồi bật. Xong khi thấy "Đang bật" và kết quả lượt dọn.
- **Lần đầu:** khoảng 30 ngày đầu danh sách issue thường rỗng, nhưng Bản dịch lưu sẵn có thể đã lớn; phải nói rõ lý do.
- **Dễ hiểu nhầm:** tưởng file nhỏ lại ngay, tưởng mất bản dịch đang đọc.
- **Trang issue đã dọn:** member tìm issue cũ từ Inbox hay Backlog, không biết luật dọn. Việc chính là đọc lại.
- **Giả định:** admin hiểu "key chung", "quy tắc đóng", "label".

### Artboard
- Trang Dữ liệu: `Main` (tắt), `TrangBatToi`, `TrangBatHep`, `TrangTatHepToi`.
- Khối: `KhoiDangTai`, `KhoiLoiTai`, `BatDangDon`, `BatChuaChay`, `BatKhongCoGi`, `BatLuotDo`, `BatLuotDoToi`, `BatTruoc231`, `SoNgaySai`, `SoNgaySaiToi`, `SoNgayTrung`, `DaTang`, `DaTat`, `LuuLoi`.
- Hộp: `HopXemTruoc`, `HopDanhSach`, `HopXemTruocToi`, `HopHep`, `HopHepToi`, `HopDangTinh`, `HopLoiTai`, `HopVuaDoi`, `HopLuuLoi`, `HopDangLuu`, `HopKhongIssue`, `HopGiuHet`, `HopRongHet`, `HopGiamNgay`, `HopThemBanDich`.
- Trang issue: `IssueDaDon`, `IssueDaDonToi`, `IssueTaiXong`, `IssueHep`, `IssueHepToi`, `KhungDaDon`, `KhungLoiToi`, `IssueDangTai`, `IssueLoiTam`, `IssueKhongDoc`.

### Bố cục
- **Khối** ở cuối trang Dữ liệu, sau "Board đang tạm dừng quét". `ops.section`. Thứ tự: `ResultLine`; badge và câu trạng thái; lượt gần nhất; dòng phụ; `Notice` (chỉ khi bật trước 231); ô số ngày (luôn hiện); nút. Trang không có nút primary.
- **Hộp** là một `Dialog size="xl"`, mở ra rồi mới tải xem trước. Thứ tự: tiêu đề, câu tổng, câu hỏi lại GitHub; lưới 2×2 (Xoá khỏi app / Không đụng tới / Cần biết trước / issue được giữ); `More` chứa danh sách; chân dính đáy có Huỷ và nút `danger`. Không có issue được giữ thì "Cần biết trước" trải cả hàng. Màn hẹp một cột.
- **Trang issue đã dọn:** một hộp thay hộp "Đã đóng", nút primary "Tải lại".
- Component có sẵn: `Button, Notice, StatusBadge, ResultLine, Dialog, More, NumberField`. Token không thiếu.

### Copy: khối
Số và ngày là ví dụ; 30 là số ngày đang áp dụng hay đang xem trước. Vế nào bằng 0 thì bỏ. Tiêu đề "Tự dọn dữ liệu cũ".

**Đang tắt**
- Badge "Đang tắt" + "App giữ mọi nội dung, kể cả của issue đã đóng từ lâu."
- "Bật thì app bỏ nội dung và bản dịch của issue đã đóng lâu mà không ai còn cần, cùng phần Bản dịch lưu sẵn đã cũ. Tiêu đề và link vẫn còn; cần lại thì tải từ GitHub."

**Đang bật**
- Badge "Đang bật" + "Dọn issue đã đóng đủ 30 ngày và bản dịch lưu sẵn đã đủ 30 ngày, mỗi ngày một lượt." `includesCache: false`: "Dọn issue đã đóng đủ 30 ngày, mỗi ngày một lượt."
- Đang dọn: badge "Đang dọn", giữ câu luật, thêm "App đang dọn. Kết quả hiện ở đây khi xong."
- Có kết quả: "Lượt gần nhất lúc 09:02 ngày 24/09: dọn 12 issue (84 KB chữ) và 96 đoạn trong Bản dịch lưu sẵn (61 KB chữ)."
- Không có gì: "Lượt gần nhất lúc 09:02 ngày 24/09: không có gì tới hạn."
- `unconfirmed` > 0, thêm: "Giữ lại 3 issue vì GitHub báo đang mở, vừa thay đổi, hoặc không đọc được." Lượt đó không dọn gì thì câu đầu là "Lượt gần nhất lúc 09:02 ngày 24/09: không dọn gì."
- Chưa lượt nào: "Chưa dọn lượt nào. Lượt đầu chạy trong khoảng một giờ tới."
- Lượt dở: badge "Còn dở" + "Lượt lúc 09:02 ngày 24/09 chưa xong vì không hỏi được GitHub. Đã dọn 40 issue (312 KB chữ) và 96 đoạn trong Bản dịch lưu sẵn (61 KB chữ). Phần còn lại được giữ, khoảng một giờ sau app thử lại. Lỗi mãi thì xem trang Tình trạng." ("trang Tình trạng" là link `/status`)
- Dòng phụ: "quan-tri đặt lúc 09:14 ngày 10/09." Không có `enabledBy`: "Đặt lúc 09:14 ngày 10/09."
- `cleanedIssues` > 0, kể cả khi tắt: "Hiện có 1.302 issue chỉ còn tiêu đề và link; ai cần đọc lại thì mở issue, bấm Tải lại."
- Bật trước 231: "Bản dịch lưu sẵn chưa được dọn" / "Tự dọn được bật từ trước khi app dọn được phần này. Xem trước rồi xác nhận thì app dọn cả hai, vẫn với 30 ngày." / nút "Xem trước"

**Ô số ngày và nút**
- Nhãn "Số ngày"; "Dọn khi issue đã đóng đủ [30] ngày".
- Gợi ý khi tắt: "Từ 14 đến 365. Xem trước chưa xoá gì." Khi bật: "Từ 14 đến 365. Giảm thì phải xem trước, tăng thì đổi ngay."
- Sai: "Nhập số nguyên từ 14 đến 365." Trùng: "Đang dùng 30 ngày. Nhập số khác để đổi."
- Khi tắt: "Xem trước". Khi bật: "Đổi số ngày" (secondary), "Tắt tự dọn" (ghost). Đang gửi: "Đang lưu…", "Đang tắt…".
- Lưu lỗi: "Chưa lưu được. Kiểm tra app còn chạy trên máy admin rồi thử lại."
- Kết quả: "Đã bật tự dọn với 30 ngày." / "Đã đổi sang 60 ngày." / "Đã gồm cả Bản dịch lưu sẵn." / "Đã tắt tự dọn. Nội dung đã dọn không tự quay lại."

**Tải khối:** "Đang tải cài đặt tự dọn…". Lỗi: "Không tải được cài đặt tự dọn" / "Chưa biết tự dọn đang bật hay tắt. Kiểm tra app còn chạy trên máy admin rồi thử lại." / "Thử lại". Tải nền lỗi khi còn số cũ: `dataCopy.refreshError` có sẵn.

### Copy: hộp

| Trường hợp | Tiêu đề | Nút |
|---|---|---|
| Bật | Bật tự dọn với 30 ngày? | Bật và dọn ngay |
| Giảm ngày | Đổi từ 60 xuống 30 ngày? | Đổi và dọn ngay |
| Thêm bản dịch lưu sẵn | Dọn cả Bản dịch lưu sẵn? | Xác nhận và dọn ngay |

Nút còn lại "Huỷ"; đang gửi "Đang lưu…".

**Tổng**
- "Dọn ngay bây giờ: 1.284 issue (6,1 MB chữ) và 4.180 đoạn trong Bản dịch lưu sẵn (2,9 MB chữ)." Cả hai rỗng: "Bây giờ chưa có gì để dọn."
- Có issue phải hỏi lại: "Trong đó 18 issue app không còn quét: app hỏi lại GitHub trước khi dọn. Issue đã mở lại, vừa thay đổi hoặc không đọc được thì giữ."
- `issues` rỗng, không có issue được giữ: "Chưa có issue nào cần dọn. App chỉ đếm ngày đóng từ lúc được cập nhật bản có tính năng này, nên trong 30 ngày đầu danh sách thường trống. Issue nào đủ ngày thì app tự dọn."
- `issues` rỗng, có issue được giữ: "Không có issue nào bị dọn: 8 issue đã đóng đủ 30 ngày đều đang được giữ."

**Xoá khỏi app**
- "Mô tả gốc của issue đã đóng đủ 30 ngày"
- "Mọi bình luận của các issue đó"
- "Bản dịch của mô tả và bình luận"
- "Việc dịch cũ đang lỗi của các issue đó"
- "Bản dịch lưu sẵn đã đủ 30 ngày: bản để dành cho khỏi dịch lại, không phải bản đang đọc"

**Không đụng tới**
- "Tiêu đề và bản dịch tiêu đề, link GitHub, label, người được giao, trạng thái của issue"
- "Dấu đã đọc, Ghim, Quan tâm của mọi người"
- "Todo, worklog, bộ rule, memo Slack"

**Cần biết trước**
- "App dọn ngay, rồi mỗi ngày một lượt cho tới khi bạn tắt."
- "Issue chưa ai đọc vẫn có thể bị dọn: chưa đọc không phải lý do để giữ, trừ khi có người tự bấm Đánh dấu chưa đọc."
- "Cần đọc lại thì mở issue, bấm Tải lại. Bình luận đã bị xoá trên GitHub thì mất hẳn."
- "Dịch lại thì tốn lượt AI: khi có người tải lại rồi bấm Dịch ngay (key của họ, không có thì key chung), hoặc khi issue được mở lại và app tự dịch (key chung). Đổi quy tắc đóng làm nhiều issue mở lại cùng lúc thì tốn nhất."
- "File dữ liệu không nhỏ lại ngay, chỗ trống để dành cho dữ liệu mới. Các bản sao lưu đã có vẫn giữ nội dung cũ tới khi bị thay."

**Được giữ:** tiêu đề "96 issue đã đóng đủ lâu nhưng được giữ". Chỉ hiện lý do lớn hơn 0, xếp giảm dần.

| Mã | Chữ |
|---|---|
| `involved` | Có người được nhắc tên hoặc đã bình luận (dòng phụ: "Người đó bấm Bỏ quan tâm thì issue thôi được giữ.") |
| `interested` | Có người bấm Quan tâm |
| `updated` | GitHub có thay đổi trong 30 ngày qua |
| `pinned` | Có người đang Ghim |
| `used` | Vừa được tải lại hoặc dịch trong 30 ngày qua |
| `unread` | Có người đánh dấu chưa đọc |
| `translating` | Đang chờ dịch hoặc vừa dịch lỗi |

**Danh sách** (gập sẵn, 100 dòng một trang)
- "Xem 1.284 issue sẽ dọn"; "Đóng lâu nhất ở trước. Muốn giữ issue nào thì mở nó ra, bấm Ghim rồi xem trước lại."
- "Trang trước" / "Trang [1] trên 13" (`select`) / "Trang sau". Chỉ một trang thì không hiện thanh trang.
- Mỗi dòng: title dịch (không có thì title gốc, `lang="ja"`), là link tới trang issue của app ở tab mới; `repo#số`; badge "Hỏi lại GitHub"; "Đóng 12/03/2026"; cỡ chữ.

**Tải và lỗi**
- "Đang tìm nội dung sẽ dọn… Chưa xoá gì."
- "Không xem trước được" / "Chưa xoá gì. Kiểm tra app còn chạy trên máy admin rồi thử lại." / "Thử lại"
- 409 `preview_outdated`: "Danh sách vừa đổi, app chưa xoá gì" / "Có issue hoặc bản dịch lưu sẵn đã khác so với lúc bạn xem. Dưới đây là danh sách mới; đúng ý thì bấm lại."
- Lưu lỗi: cùng câu như ở khối.

### Copy: trang issue đã dọn
- Badge "Đã đóng" (chỉ khi issue đang đóng) + "Nội dung đã được dọn ngày 10/09/2026"
- "Issue này đóng đã lâu nên app chỉ giữ tiêu đề và link. Bấm Tải lại để lấy mô tả và bình luận từ GitHub."
- "Tải lại", đang gửi "Đang tải…"
- Lỗi tạm: "Chưa tải được từ GitHub. Hãy thử lại sau ít phút."
- `issue_unavailable` (thay dòng "Nội dung đã được dọn…"): "Không lấy lại được nội dung" / "GitHub không cho đọc issue này nữa: có thể issue đã bị xoá, chuyển sang repo khác, hoặc app mất quyền đọc. App chỉ còn tiêu đề và link." / "Tải lại" (secondary) + link "Mở trên GitHub"
- Tải xong: "Đã tải lại từ GitHub." Issue đóng và `translateNow.count` > 0 thì thêm "Bản dịch cũ không còn; cần tiếng Việt thì bấm Dịch ngay." Sau đó hiện hộp "Đã đóng" và nút Dịch ngay như đang có.

**Trang Lỗi**, mã `cleanup_failed`: "App không dọn được dữ liệu cũ"

### testid (mới)
- **Khối:** `data-cleanup`, `data-cleanup-loading`, `data-cleanup-error`, `data-cleanup-retry`, `data-cleanup-state`[`data-state`=`off`|`on`|`running`], `data-cleanup-last-run`[`data-result`=`done`|`empty`|`none`|`partial`|`running`], `data-cleanup-by`, `data-cleanup-cleaned`, `data-cleanup-days`, `data-cleanup-days-error`, `data-cleanup-submit`, `data-cleanup-off`, `data-cleanup-save-error`, `data-cleanup-result`, `data-cleanup-cache-notice`, `data-cleanup-cache-preview`.
- **Hộp:** `cleanup-preview`[`data-kind`=`enable`|`lower`|`cache`], và với tiền tố `cleanup-preview-`: `loading`, `error`, `retry`, `changed`, `summary`, `ask-github`, `no-issues`, `deletes`, `keeps`, `after`, `kept`, `kept-row`[`data-reason`], `list`, `issue`[`data-id`], `prev`, `page`, `next`, `cancel`, `submit`, `submit-error`.
- **Trang issue:** `issue-cleaned`, `issue-reload`, `issue-reload-error`, `issue-reload-unavailable`, `issue-cleaned-github-link`, `issue-reload-done`. Giữ nguyên `issue-closed`, `issue-title-vi`, `issue-title-ja`, `issue-github-link`, `translate-now`.

### Bàn phím, focus
- **Mở hộp:** focus ở Huỷ, kể cả lúc đang tải. Esc hay Huỷ trả focus về nút đã mở. Đang lưu thì không đóng được.
- **Lưu xong:** đóng hộp, focus h2 của khối (`tabindex=-1`), câu kết quả `role="status"`.
- **409:** hộp vẫn mở, tự tải lại xem trước, cuộn lên đầu, focus h2 của hộp. Không tự bật, phải bấm lại.
- **Lưu lỗi trong hộp:** `role="alert"` ở chân hộp, focus nút xác nhận. Thử lại xem trước: focus h2 của hộp.
- **Số sai hay trùng:** focus ô nhập.
- **Tăng số ngày:** `PUT` thẳng, focus giữ nguyên; server trả `preview_required` (admin khác vừa đổi) thì mở hộp.
- **Tắt:** không hỏi lại, focus h2 của khối.
- **Danh sách:** thanh trang dính đỉnh; đổi trang thì cuộn về đầu danh sách, focus giữ ở nút vừa bấm; nút hết trang dùng `aria-disabled`; link có `scroll-margin` để thanh dính không che.
- **Tải lại issue:** `aria-disabled` khi đang tải; xong thì focus `h1#issue-panel-title`.
- **Khi `running`:** hỏi lại `GET /api/issue-cleanup` tới khi xong. Không tự tải lại `/api/admin/data`.

### Quyết ở GATE 2
Nhận cả các chỗ lệch với canvas epic và phần thêm ngoài AC:
1. Một hộp vừa xem trước vừa xác nhận, thay hai hộp.
2. Ô nhập số thay ba nút chọn; nói "dọn ngay" thay "tối nay lúc 02:00", vì server dọn ngay.
3. Title mở trang issue của app (tab mới) để Ghim được; link GitHub có ở trang đó.
4. Chia trang thay cuộn ảo: không thêm dependency, dùng được bằng bàn phím.
5. "Bộ đệm" gọi là "Bản dịch lưu sẵn", theo tên đang có trên trang.
6. Trang issue đã dọn: hộp `issue-cleaned` thay `issue-closed`; ẩn cảnh báo "có thể đã cũ" (018), nút Dịch ngay và hàng tên cột tới khi tải lại.
7. Nút "Tải lại" vẫn còn khi GitHub không đọc được, vì có thể chỉ mất quyền tạm. App không lưu kết quả này, mở lại trang thì về câu "đã được dọn".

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
| 2 Design | 2027-01-01 | Agent `designer`, canvas https://claude.ai/artifact/TJ2XsL5Yezi1awR9B4wStd. GATE 2 orchestrator tự duyệt theo quyền uỷ của chiến dịch, dựa trên báo cáo của designer (chưa tự mở canvas); xem "Quyết ở GATE 2" |
| 3 Khoá e2e | 2027-01-01 | Agent `e2e-writer`: 33 test AC-12, AC-13. Orchestrator đọc hết và tự chạy: đỏ cả 33 vì chưa có giao diện. Không khoá lại spec nào khác. GATE 3 tự duyệt theo quyền uỷ |
| 4 Implement | 2027-01-01 | Agent `implementer`. Khối và hộp ở trang Dữ liệu, hộp issue đã dọn, câu cho `cleanup_failed`. Trần bundle operations 227 → 234. Orchestrator thêm câu "không dọn gì" cho lượt chỉ giữ lại issue |
| 6 Review | 2027-01-01 | Độc lập: agent `reviewer` — APPROVE `90ff14e8`, không must-fix, 1 should-fix, 7 nit. Không tìm thấy đường nào gửi `previewId` khác danh sách đang hiện. Đã sửa should-fix (mất câu trả lời của `PUT` thì khối vẫn nói "Đang tắt"; đã dựng lại ca này trên app fake sau khi sửa) và 3 nit (câu lỗi cũ còn lại, số gõ tiếp bị xoá, hộp "Không theo dõi" nhắc nút đang ẩn). Để lại: tiêu đề hộp theo luật lúc mở hộp; tải lại xong mà làm mới trang hỏng thì chưa có câu kết quả; kiểu API ở web hẹp hơn server |
| 5b Dùng thử | 2027-01-01 | `user-tester` hai vai, không ai kẹt. Admin nói đúng sẽ mất gì, của issue nào, còn gì, lấy lại ra sao trước khi bấm bật. Member tìm và đọc lại được issue đã dọn sau 5 thao tác. Đã thêm câu "Issue chưa ai đọc vẫn có thể bị dọn…" vì hộp chưa nói điều này. Còn để user chọn: ghi ở file chiến dịch |
| 5c Soát màn thật | 2027-01-01 | Designer soát: đạt, không có `phải sửa`, 108 ảnh, 27 state, không tràn ngang. Đã sửa cả 8 `nên sửa`; orchestrator chụp lại 112 ảnh và xem các màn bị đổi, designer không soát lại. Chưa soát: đang lưu, đang tắt, đang tải lại issue |
| 5 Verify | 2027-01-01 | Chạy từng phần của `pnpm verify`. Trên `e30ed2ff`: e2e đầy đủ 2236 passed, 0 đỏ. Trên `8ef36627`: typecheck, unit 11303 passed 2 skipped, lock (127 file), migrations, bundle đều đạt; e2e 018, 023, 227, 228, 230 là 110 passed |
| 6b Có gì mới | 2027-01-01 | Có note, 2 mục, agent `whats-new-writer`; test `whats-new-files` xanh |
| 6 Review vòng 2 | 2027-01-01 | Độc lập: agent `reviewer` soát `90ff14e8..8ef36627` — APPROVE, không must-fix. Đã sửa 1 should-fix (câu về issue chưa đọc nghe như lý do giữ duy nhất) và 1 nit ở docs. Để lại 1 nit: mất câu trả lời khi tắt hay tăng ngày thì "Chưa lưu được" đứng cạnh trạng thái đã lưu |
