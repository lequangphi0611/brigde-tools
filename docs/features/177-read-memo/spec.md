# 177 — Đọc và xoá memo (177b, 177f)

- Trạng thái: in-progress (177b xong; 177f đang làm)
- Tool: slack-catchup
- Context: catchup (tạo memo)
- Cần UI: có (177f)
- Phần: 177b (backend, API): AC-1 tới AC-7. 177f (danh sách memo, trang đọc memo, xoá): AC-8 tới AC-21; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người vừa nghỉ về, tôi muốn mở memo thấy ngay việc đang chờ mình, bấm về đúng tin gốc khi nghi ngờ, và xoá memo khi đọc xong, để bắt đầu làm việc nhanh mà không để nội dung channel riêng tư nằm lại trong app.

## Hành trình
1. Memo xong: mở ra, việc đang chờ tôi đứng đầu; mỗi mục mở được các ý bên dưới, mỗi ý có channel, giờ và link tin gốc.
2. Cuối memo: ý bị rơi lúc gộp, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên chưa có ý nào, và độ phủ từng channel.
3. Muốn kiểm kỹ thì mở danh sách ý của từng channel.
4. Danh sách memo cũ: mở lại hoặc xoá. Xoá là xoá hẳn, app không khôi phục được.

**Bổ sung 177f.** Vai: người vừa nghỉ về, đang vội, cần biết việc đầu tiên phải làm (G1 của vision: dưới 10 phút). Hiện là admin, sau này là member qua LAN, nên màn không giả định người xem là admin.
- **Vào từ đâu:** "Đọc memo" ở khung memo (176) khi memo vừa xong; hoặc sidebar "Slack Catchup" > "Memo" để mở lại memo cũ.
- **Các bước:** đọc việc đang chờ mình → quyết định đã chốt → đổi deadline, phạm vi → vấn đề còn mở → nên biết. Nghi ngờ mục nào thì mở tin gốc trên Slack ngay tại mục đó. Cần chắc hơn thì xem phần cuối: ý chưa vào memo, tin nhắc tên, độ phủ.
- **Biết đã xong:** đọc hết nhóm "Đang chờ bạn" và biết memo có chỗ nào có thể sót. App không đánh dấu đã đọc hay đã xử lý.
- **Lần đầu:** chưa có memo thì danh sách nói cách tạo và dẫn sang "Chọn channel".
- **Khi lỗi:** memo thiếu vẫn đọc được phần đã có; ghép lỗi thì đọc thẳng các ý; không có nội dung thì nói vì sao và đi tiếp thế nào.
- **Dễ sai:** tin memo là đủ; không thấy việc của mình vì AI xếp sang nhóm khác; tưởng "không có việc nào" là chắc chắn; bấm xoá nhầm.

## Acceptance criteria

```gherkin
Scenario: AC-1 Quyền
  Then GET memos, GET memos/:id là read, DELETE memos/:id là self; member 403 khi tool còn ở ADMIN_ONLY_TOOLS, chưa đăng nhập 401
  And mọi response no-store; không response nào có token, mã người Slack, dấu vân hay base URL

Scenario: AC-2 Danh sách
  Then mọi memo của người gọi, mọi trạng thái, mới nhất trước, không kèm nội dung

Scenario: AC-3 Đọc nội dung
  Then mục xếp theo nhóm, việc đang chờ tôi trước; mỗi mục dẫn mã ý
  And mỗi ý có channel, nhóm, chữ, và với từng tin gốc: giờ gửi, link, có phải trả lời trong thread không
  And ý trùng hẳn chỉ hiện một lần; mỗi ý hoặc được một mục dẫn, hoặc nằm ở danh sách ý bị rơi
  And có việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên (đã có ý hay chưa), độ phủ từng channel, thread AI chưa phán quyết kèm link
  And link chỉ do code dựng từ host workspace, mã channel và ts đã lưu; không dựng được thì null, không lấy link trong chữ của AI
  And memo không có kết quả (đang chạy, đã huỷ, gián đoạn, lỗi trước khi có kết quả): detail = null

Scenario: AC-4 Chỉ chủ memo
  Given memo của người khác, kể cả khi người gọi là admin
  Then danh sách không có memo đó; đọc và xoá trả 404 memo_not_found, như id không tồn tại

Scenario: AC-5 Xoá
  Then xoá memo, các channel và số đo gọi AI của nó trong một transaction; các memo khác giữ nguyên; id không cấp lại
  And memo đang chạy: 409 memo_running, phải huỷ trước; memo dở từ lần app trước xoá được ngay
  And xoá memo vừa huỷ khi lần gọi AI chưa dừng hẳn: không ghi lại hàng nào

Scenario: AC-6 Chữ đã xoá không nằm lại trong app.db
  Then sau khi xoá, không chỗ nào trong app.db còn chữ của memo, kể cả bản cũ mà SQLite để lại khi dời hàng lúc ghi
  And đúng với nhiều memo, nhiều cỡ chữ; memo giữ lại còn nguyên

Scenario: AC-7 Thread không có ý nào (thêm 2026-12-24)
  Given AI đã đọc một thread mà không ý nào dẫn tới nó: AI nói "không có gì", hoặc nói có ý nhưng không đưa ý dùng được
  Then chỗ của tin gốc thread được lưu cùng memo, và độ phủ của channel trả thread đó kèm giờ và link
  And độ phủ có số tin trong khoảng ngày mà AI đã đọc nhưng không ý nào dẫn tới, kể cả tin lẻ
  And trạng thái memo không đổi vì việc này
```

### Giao diện (177f)
Câu chữ chính xác do bước design chốt. "Câu riêng" như spec 176: mỗi mã một câu tiếng Việt, không hiện mã thô. "Nguồn" của một ý gồm channel, workspace, giờ gửi theo giờ Việt Nam và link tin gốc.

```gherkin
Scenario: AC-8 Vào màn từ shell
  Then nhóm "Slack Catchup" có mục "Memo" ngay sau "Chọn channel", mở /slack-catchup; mục này cũng là trang hiện tại khi đang ở /slack-catchup/memos/:id
  And người được dùng tool là vào được, không đòi admin; member chưa được cấp tool gặp trang chưa được cấp quyền, không request memo nào được gửi
  And mở từ máy khác qua LAN thì đọc và xoá được như trên máy chạy app

Scenario: AC-9 Danh sách memo
  Given tôi có nhiều memo ở các trạng thái khác nhau
  Then thấy tất cả, mới nhất trước; mỗi memo có khoảng ngày, các channel kèm workspace, lúc tạo và trạng thái; "thiếu một phần" không trông như "đã xong"
  And bấm vào memo nào cũng mở được trang của nó
  And memo đang chạy tự đổi trạng thái khi xong, không phải tải lại trang
  And chưa có memo: nói memo là gì và link "Chọn channel"; không đọc được danh sách: báo lỗi kèm "Thử lại", không nói là chưa có memo

Scenario: AC-10 Đọc ngay từ khung memo
  Given memo mới nhất ở "Chọn channel" là done có gọi AI, hoặc partial
  Then khung memo có link "Đọc memo" mở đúng memo đó, kể cả khi khung thu gọn; câu tạm của 176 không còn
  And trạng thái khác, hoặc done mà không có tin nào: không có link này

Scenario: AC-11 Thứ tự đọc
  Given memo đã ghép xong
  Then đầu trang có khoảng ngày, channel, trạng thái và một câu ngắn: AI viết, có thể sót hoặc sai, mở tin gốc khi cần chắc
  And nội dung theo thứ tự: việc đang chờ tôi, quyết định đã chốt, thay đổi deadline và phạm vi, vấn đề còn mở, nên biết; trong nhóm giữ thứ tự API trả
  And nhóm không có mục nào thì không hiện, trừ nhóm đang chờ tôi (AC-13)
  And sau năm nhóm mới tới: ý chưa vào memo, tin nhắc tên, độ phủ, mọi ý theo channel

Scenario: AC-12 Từ mỗi mục về tin gốc
  Then mỗi mục cho thấy ngay, không phải mở gì: channel kèm workspace, và nguồn của ít nhất một tin; còn tin khác thì nói còn bao nhiêu
  And mở mục ra thấy từng ý bên dưới, nguyên chữ, kèm mọi nguồn của ý đó; tin là trả lời trong thread thì nói vậy
  And link mở tab mới tới đúng tin trên Slack; tin không có link thì vẫn hiện channel và giờ, không có link hỏng
  And nhãn ch1…ch5 trong chữ AI hiện thành tên channel

Scenario: AC-13 Việc đang chờ tôi không bị chìm
  Given có ý "đang chờ tôi" mà AI xếp sang nhóm khác, hoặc không đưa vào mục nào
  Then ý đó hiện ngay dưới nhóm đang chờ tôi, trong khối riêng nói AI chưa xếp nó vào nhóm này, kèm nguồn
  Given không có mục hay ý nào đang chờ tôi
  Then nhóm vẫn hiện và nói AI không thấy việc nào, không khẳng định là không có
  And còn tin nhắc tên tôi chưa có ý nào: nhóm này nói bao nhiêu tin và có link nhảy tới danh sách đó

Scenario: AC-14 Ý chưa vào memo, tin nhắc tên
  Then ý bị rơi lúc ghép (trừ ý đã nêu ở AC-13) hiện đủ, kèm nhóm và nguồn; không có thì không có phần này
  And tin nhắc tên hiện đủ số: tin chưa có ý nào trên trang dẫn tới thì hiện sẵn, tin đã có ý thì gập lại kèm số; mỗi tin nói gắn @ hay chỉ có tên, kèm nguồn
  And không có tin nhắc tên nào thì nói vậy, và nói @channel, @here không được tính

Scenario: AC-15 Độ phủ
  Then đầu trang có một câu cho biết có chỗ nào có thể sót không, kèm link tới phần độ phủ; đúng cả khi memo là done
  And chỗ có thể sót là: channel không đọc được, thread chưa đọc, thread cũ có thể ngoài tầm đọc lùi, tin bị cắt bớt, tin AI chưa tóm, thread AI chưa trả lời, ý bị bỏ vì không dẫn được tin thật
  And mỗi channel có một dòng luôn thấy: đọc được hay không, số tin, số thread, số chỗ có thể sót, số thread AI không rút ra ý nào
  And mở ra thấy từng loại kèm số; thread AI chưa trả lời và thread không có ý nào thì có link từng thread
  And số tin không được ý nào dẫn tới hiện như thông tin, không phải cảnh báo; thread không có ý nào cũng vậy, nhưng nói rõ AI có thể phán sai
  And channel không đọc được nêu câu riêng theo lý do, không hiện số 0 như channel không có tin

Scenario: AC-16 Memo thiếu hoặc chưa ghép được
  Given memo partial
  Then đầu trang nói memo chưa đủ và vì sao (cùng câu với 176 AC-22), trước mọi nội dung; phần đọc được vẫn hiện đủ
  And bước ghép không chạy được hoặc lỗi: nội dung chính là mọi ý, vẫn theo năm nhóm và đang chờ tôi trước, kèm nguồn; nói các ý chưa được ghép nên có thể trùng nhau; không hiện lại chúng ở "ý chưa vào memo" hay "mọi ý theo channel"

Scenario Outline: AC-17 Memo không có ý nào để đọc
  When mở trang của memo <tình trạng>
  Then trang <phải nói>, không bao giờ là trang trống
  Examples:
    | tình trạng                             | phải nói                                                                                                   |
    | đang chạy                              | đang tạo, link "Chọn channel" để xem tiến độ hay huỷ; xong thì trang tự hiện nội dung                      |
    | done, không có tin nào                 | không có tin nào trong khoảng ngày, chưa gửi gì tới AI                                                     |
    | done, có tin mà AI không rút ra ý nào  | AI đã đọc bao nhiêu tin mà không thấy ý nào, có thể sai; tin nhắc tên và thread không có ý nào hiện sẵn    |
    | failed, cancelled, interrupted         | không có memo, lý do như 176 AC-22 (channel không đọc được thì nêu từng channel), link "Chọn channel"      |

Scenario: AC-18 Chữ của Slack và AI là chữ thường
  Given chữ của ý, tên channel hay tên workspace chứa thẻ HTML, Markdown, địa chỉ web hoặc địa chỉ ảnh
  Then hiện nguyên văn; không thành thẻ, ảnh, định dạng hay link; không request nào ra ngoài app
  And link ra Slack chỉ dựng từ trường link của API, phải là https tới *.slack.com; khác thì coi như không có link
  And link mở với noopener, noreferrer; nội dung memo không nằm trong URL, tiêu đề tab, localStorage hay sessionStorage

Scenario: AC-19 Xoá memo
  Given memo không còn chạy
  When bấm "Xoá" ở danh sách hoặc ở trang memo
  Then hộp hỏi lại nêu đúng memo (khoảng ngày, channel) và nói: mất hẳn, app không khôi phục được; tin trên Slack không bị đụng tới; bản sao lưu cũ của app còn giữ tới khoảng 3 tuần, có thể lâu hơn
  And đóng hộp thì không request nào được gửi
  When xác nhận
  Then đúng một request; xong thì về danh sách, memo không còn, có câu báo đã xoá; bấm Back không thấy lại nội dung
  And khung memo ở "Chọn channel" và tab khác đang mở memo đó cũng không còn nội dung
  And memo đã bị xoá ở tab khác: coi như xoá xong; lỗi khác: hộp còn mở, nói chưa xoá được, thử lại được
  And memo đang chạy không có nút xoá, nói cần huỷ ở "Chọn channel" trước

Scenario: AC-20 Không có memo đó
  When mở /slack-catchup/memos/:id với id chưa từng có, đã xoá, sai dạng, hoặc của người khác (kể cả khi tôi là admin)
  Then cùng một trang, cùng một câu: không có memo này trong các memo của bạn; link về danh sách
  And lỗi mạng hay 500 thì báo không tải được kèm "Thử lại", không nói là không có memo

Scenario: AC-21 Workspace đã gỡ, và giữ chỗ đọc
  Given memo có channel thuộc workspace đã gỡ
  Then danh sách và trang memo có nhãn "workspace đã gỡ" ở channel đó; nội dung và link tin gốc còn nguyên
  When dữ liệu tự tải lại lúc tôi đang đọc
  Then vị trí cuộn, mục đang mở và focus giữ nguyên; tải lại lỗi thì nội dung đang đọc vẫn còn
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/server/catchup-memos-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-2 | unit | `…/infrastructure/sqlite-memo-repository.test.ts`, `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-3 | unit | `…/application/memo-detail.test.ts`, `…/domain/slack-message-link.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-4 | unit | `…/infrastructure/sqlite-memo-repository.test.ts`, `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-5 | unit | như AC-4 |
| AC-6 | unit | `…/infrastructure/sqlite-memo-repository.test.ts`, `apps/app/src/shared/infrastructure/sqlite/open-database.test.ts` |
| AC-7 | unit | `…/application/summarize-channel.test.ts`, `…/application/memo-runs.test.ts`, `…/application/memo-detail.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-8 | e2e; unit web: route, mục nav; unit server: gọi từ địa chỉ LAN (mẫu `slack-connection-api.test.ts`) | `e2e/specs/177-slack-read-memo.spec.ts`; `router.test.ts`, `tool-access.test.ts`; `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-9, AC-10, AC-19, AC-20, AC-21 | e2e; unit web: nhãn trạng thái, chủ đề đẩy | e2e trên; `memo-reader-logic.test.ts`, `topics.test.ts` |
| AC-11, AC-12, AC-13, AC-14 | e2e: một memo đủ mọi phần, một memo không có gì đang chờ; unit web: xếp phần, bỏ trùng, gộp nguồn, nhãn channel | như trên |
| AC-15 | e2e: channel đọc đủ, channel có chỗ sót, channel lỗi; unit web: từng loại chỗ sót, từng trường `null` | như trên |
| AC-16, AC-17 | e2e: thiếu channel, ghép lỗi, đang chạy rồi xong, không có tin, có tin mà không có ý, `failed`; unit web: mọi `merge.status`, mọi trạng thái | như trên |
| AC-18 | e2e: chữ có HTML, Markdown, URL, ảnh; unit web: kiểm link | như trên |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Ai đọc được memo, xoá thì mất gì

**Đọc được:**
- Qua web: chỉ tài khoản đã tạo memo. Admin khác cũng nhận 404, vì route lấy người gọi từ phiên.
- Ngoài web: memo nằm dạng chữ thường (không mã hoá) trong `app.db` và các bản sao lưu. Ai mở được file đó trên máy chạy app thì đọc được.
- Admin đặt lại mật khẩu của một tài khoản rồi đăng nhập bằng tài khoản đó thì cũng đọc được. Hiện chỉ admin dùng tool; xét lại khi cấp cho member (M4).
- Chủ memo vẫn đọc được memo cũ sau khi rời channel, xoá token hay workspace bị gỡ.

**Xoá thì mất:** memo gộp, ý của từng channel, tin nhắc tên, độ phủ, link tin gốc, số token đã dùng. App không khôi phục được; muốn có lại phải tạo memo mới, tốn token AI lần nữa và chỉ được nếu Slack còn giữ tin. Tin trên Slack không bị đụng tới.

**Xoá thì chưa mất ở:**
- Bản sao lưu lấy trước lúc xoá: bản định kỳ `auto-*.db` giữ khoảng 3 tuần, bản lúc deploy `app-*.db` tới khi các lần deploy sau dọn. Khôi phục từ bản đó thì memo quay lại. Muốn hết hẳn thì xoá tay các bản sao (`docs/operations/README.md`).
- `app.db-wal`: chữ cũ có thể còn tới khi SQLite ghi đè hoặc app tắt hẳn.
- File của lệnh `slack-memo-trial`: nằm riêng, xoá bằng `slack-memo-trial --delete`.
- Phía gateway AI: app không biết gateway có giữ nội dung đã nhận hay không.

## Hợp đồng API (cho 177f)
Tool `slack-catchup`, `Cache-Control: no-store`. `MemoView`: spec 176.

| Route | Mức | Thân | Trả |
|---|---|---|---|
| `GET /api/slack-catchup/memos` | `read` | – | 200 `{ memos: MemoView[] }`, mới nhất trước, không phân trang |
| `GET /api/slack-catchup/memos/:id` | `read` | – | 200 `{ memo: MemoView, detail: MemoDetail \| null }`; 404 `memo_not_found` |
| `DELETE /api/slack-catchup/memos/:id` | `self` | không, hoặc `{}` | 200 `{ ok: true }`; 404 `memo_not_found`; 409 `memo_running` |

Lỗi chung: 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`.

```ts
type NoteGroup = "waiting_on_me" | "decided" | "deadline_scope_change" | "open_issue" | "fyi";
interface MemoSource { at: string | null; link: string | null; inThread: boolean } // at: ISO UTC
interface MemoDetail {
  merge: { status: "done" | "skipped" | "too_large" | "failed" | "stopped"; reason: string | null; model: string | null; discardedItems: number } | null;
  items: { group: NoteGroup; text: string; pointCodes: string[] }[];        // đã xếp theo nhóm
  points: { code: string; channel: string; group: NoteGroup; text: string; sources: MemoSource[] }[]; // mọi ý; channel = nhãn ch1…ch5
  droppedPoints: string[];                                                  // mã ý
  waitingMoved: string[];                                                   // mã ý
  mentions: { channel: string; kind: "tag" | "name"; covered: boolean; source: MemoSource | null }[];
  coverage: {
    channel: string;
    counts: { messages: number; threadsRead: number; threadsSkipped: number; oldThreads: number; lookbackDays: number; lookbackNeededDays: number } | null;
    summary: { status: "done" | "partial" | "stopped"; stopReason: string | null; chunks: number; chunksFailed: number; chunksNotRun: number; truncated: number; messagesUnsummarized: number; messagesUncited: number; discardedPoints: number; threadsUnjudged: MemoSource[]; threadsWithoutPoints: MemoSource[] } | null;
  }[];
}
```

Cho 177f:
- Tên channel, workspace và lý do không đọc được: tra `memo.channels` theo `label`. Mục không có channel riêng: gộp từ `points` theo `pointCodes`.
- `text` là chữ do AI viết từ tin của người khác: hiện như **chữ thường**, không dựng Markdown, không biến địa chỉ trong chữ thành link. Link duy nhất bấm được là `sources[].link`; mở tab mới kèm `rel="noopener noreferrer"`. `link = null` thì hiện giờ, không hiện link hỏng.
- `merge.status` là `failed`, `stopped`, `too_large`: `items` rỗng, `droppedPoints` là mọi ý. Hiện danh sách ý làm nội dung chính, kèm lý do, đừng hiện trang trống. `skipped`: không có ý nào.
- Tin nhắc tên cần nổi bật: `covered = false`.
- `counts.lookbackNeededDays` bằng `lookbackDays`: có thể còn thread cũ hơn chưa thấy. `threadsSkipped`, `truncated`, `messagesUnsummarized`, `threadsUnjudged` khác 0 hoặc rỗng: phần memo có thể sót.
- `threadsWithoutPoints` (AC-7): thread AI đã đọc mà không ý nào dẫn tới, nguồn là tin gốc của thread. Hiện "N thread AI cho là không có gì" kèm link từng thread ở phần độ phủ, kể cả khi memo `done`: AI có thể phán sai và đây là chỗ duy nhất người đọc thấy các thread này. Khác `threadsUnjudged` (AI không trả lời về thread đó); một thread chỉ nằm ở một trong hai.
- `messagesUncited` (AC-7): số tin AI đã đọc mà không ý nào dẫn tới. Số này thường lớn, vì chào hỏi và trả lời ngắn cũng tính; hiện như thông tin, không phải cảnh báo. Không tính tin AI chưa đọc (`messagesUnsummarized`) và tin gốc trước khoảng ngày.
- Hộp xác nhận xoá nên nói: xoá hẳn, không khôi phục được; bản sao lưu cũ của app còn giữ tới khoảng 3 tuần.
- Sau `DELETE` 200, app phát `slack-catchup.memo` tới các tab của chính người đó: đọc lại danh sách và `memos/latest`.
- Memo xong thì không đổi nữa, nên `GET …/memos/:id` giữ được trong bộ nhớ của trang; đừng lưu xuống `localStorage`.

Cho 178b (đã làm, spec 178):
- Memo cũ đọc được sau khi gỡ workspace mà không cần sửa gì: tên và host đã chụp vào memo. Nhãn "workspace đã gỡ" là `MemoView.channels[].workspaceRemoved`, 178b thêm.
- Dừng memo đang chạy của bất kỳ ai: vẫn như ghi chú ở spec 176.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Nội dung memo (`MemoDetail`), Nguồn của ý (`MemoSource`).
- Context `catchup`: application `memo-detail.ts`; `MemoRuns` thêm `list`, `read`, `delete`; port `MemoRepository` thêm `listOf`, `resultOf`, `remove`; domain `slackMessageTime`.
- Không bảng, không migration, không event, không ADR mới.

## Tác động (177f)
### Backend
Không đổi: không route, trường, bảng, event, thuật ngữ hay ADR mới. AC-1 tới AC-7 giữ nguyên. Route memo không có chặn "chỉ máy chạy app"; chỉ thêm unit khoá việc đọc và xoá được từ địa chỉ LAN. `DELETE` đã phát `slack-catchup.memo` tới chủ memo (qua `createRouteSignals`).

### Web
- **Feature mới** `apps/app/web/src/tools/slack-catchup/features/memo-reader/`: `api.ts`, hook, copy, `memo-reader-logic.ts` (thuần, có test), `MemoListPage`, `MemoPage`, hộp xoá.
- **Route** `/slack-catchup`, `/slack-catchup/memos/$id`, `beforeLoad` chỉ `requireTool("slack-catchup")`. **Nav** `nav-catchup-memos`, nhãn "Memo", không `adminOnly`, `activeOn: ["/slack-catchup", "/slack-catchup/memos/$id"]` (sidebar so khớp cả đường dẫn nên không sáng nhầm ở trang khác).
- **Dữ liệu:** query `["slack-catchup","memos"]` và `["slack-catchup","memo",id]`, đều bật; thêm cả hai vào chủ đề `slack-catchup.memo` và `REREAD_AFTER_IN_FLIGHT`. Dự phòng khi mất luồng đẩy: `pollIntervalMs`, chỉ khi có memo `running`. Không `localStorage`.
- **404 lúc tải lại phải bỏ nội dung đang có** (memo vừa bị xoá ở tab khác), không giữ như lỗi mạng. Xoá xong thì `removeQueries` của memo đó và `replace` khi điều hướng.
- **Dùng chung với 176:** nhãn và câu theo `status`, `reason`, `read` đưa từ `features/memo-run` xuống `tools/slack-catchup/shared/`, không chép lần hai. Khung memo thay `catchup-memo-no-reader` bằng link, testid `catchup-memo-read`.
- **`memo-reader-logic.ts`**, mọi phần đều suy từ trường API có thật:

| Phần | Từ đâu |
|---|---|
| Nội dung chính | `merge.status = done`: `items`. `failed`, `stopped`, `too_large`: `points` xếp theo nhóm. `skipped` hoặc `merge = null`: AC-17 |
| Nguồn của mục | hợp `sources` của các ý trong `pointCodes`, bỏ trùng theo channel và link, theo thời gian; `at = null` đứng cuối |
| Khối dưới "đang chờ tôi" | chỉ khi ghép xong: `waitingMoved`, cộng `droppedPoints` có `group = waiting_on_me` |
| Ý chưa vào memo | chỉ khi ghép xong: `droppedPoints` còn lại |
| Tin nhắc tên đã có ý | `covered`, hoặc link của tin trùng với một nguồn của `points` ở cùng channel. Lý do: ghép lỗi thì server trả `covered = false` cho mọi tin dù ý đang hiện trên trang |
| Chỗ có thể sót | `read` khác `ok`, `threadsSkipped`, `lookbackNeededDays >= lookbackDays`, `truncated`, `messagesUnsummarized`, `threadsUnjudged`, `discardedPoints`; cộng `merge.discardedItems` cho cả memo. `summary = null` mà `counts` có: đã đọc nhưng AI chưa tóm |
| Nhãn `ch1`…`ch5` | thay đúng nhãn có trong `memo.channels`, đứng riêng thành từ, bằng tên channel; kết quả vẫn là chữ thường |

- Mã `pointCodes` không tìm thấy trong `points`: bỏ qua ý đó, vẫn hiện mục. Trường, mã lạ: câu chung, không vỡ trang.

### E2E đã khoá phải sửa
Chỉ thêm `"nav-catchup-memos"` vào vị trí thứ hai của mảng nav, vẫn khoá danh sách đủ, rồi khoá lại cùng e2e 177 (user đã cho phép, điểm "Quyền uỷ" của chiến dịch):
- `e2e/specs/173-slack-catchup-settings.spec.ts`, test AC-10
- `e2e/specs/174-slack-connections.spec.ts`, test vào màn từ shell
- `e2e/specs/175-slack-channel-selection.spec.ts`, test AC-10

E2e 176 không phải sửa, với điều kiện đã ghi ở spec 176 "Ranh giới với 177f". Danh sách nhóm ở e2e 088, 145 không đổi. Unit web đổi: `router.test.ts` (hai đường dẫn đang khoá là chưa có), `tool-access.test.ts` (bốn mục nav).

### Dựng trạng thái trong e2e
Dùng lại của 176f: `holdCatchupAi`, `releaseCatchupAi`, `seedInterruptedMemo`, tài khoản admin thứ hai, gỡ workspace qua API thật, `dropPushConnections`, `page.route` cho 500 và mất mạng. **Ít nhất một test đi hết đường thật**: tạo memo ở "Chọn channel", bấm "Đọc memo", thấy nội dung và link.

AI giả luôn ghép đủ và dẫn đủ nên không dựng được ý bị rơi, ghép lỗi hay độ phủ thiếu. **Phải thêm một route** (`tools/slack-catchup/test-harness/routes.ts`, chỉ nhánh fake; ghi vào `docs/architecture/testing-harness.md`):

| Route | Thân |
|---|---|
| `POST /__test__/slack-catchup/memos` → `{ id }` | strict: `username?`, `from`, `to`, `status` (`done`, `partial`, `failed`), `reason?`, `aiCalls?`; `channels[]`: `workspaceId`, `channelId`, `name?`, `read`, `counts?`, `points[]` (`group`, `text`, `messages`: `{ ts, threadTs? }[]`), `coverage?` (các số đếm; `threadsUnjudged`, `threadsWithoutPoints` là danh sách `ts`), `mentions[]` (`ts`, `threadTs?`, `kind`); `merge?`: `status`, `reason?`, `discardedItems?`, `items[]` (`group`, `text`, `pointCodes`) |

- Ghi qua `MemoRepository.create`, `finish`, `addAiCalls`, giờ lấy từ `Clock` (xếp thứ tự danh sách bằng `setClock`), rồi phát `slack-catchup.memo`. Tên, host workspace lấy từ danh sách được phép.
- Route tự tính `droppedPoints`, `waitingMoved` bằng `memoCrossCheck` và `covered` theo ý được dẫn, nên memo gieo không mâu thuẫn với luật thật. Ghép không `done` thì mọi ý là ý bị rơi.
- `ts` sai dạng được nhận: đó là ca link `null`. Thân sai: 400 `invalid_body`; đang có memo chạy: 409.
- Hàm ở `e2e/support/harness.ts`: `seedMemo`. Unit: `routes.test.ts`. `/reset` đã xoá bảng memo.

E2e không mở Slack thật: kiểm `href`, `target`, `rel`, không bấm link. Kiểm "không request ra ngoài" bằng cách nghe request của trang, trừ cùng origin.

### Docs sửa cùng code
- `docs/product/tools/slack-catchup/README.md`: dòng trạng thái, bảng "Màn hình", câu chừa đường dẫn, "Thư mục code", mục "Đọc và xoá memo (177)".
- `docs/product/tools/slack-catchup/roadmap.md`: ✅ 177f; đóng câu "Trước 177f" về LAN; nhãn "workspace đã gỡ" chuyển từ 178f sang 177f. Spec 178: phần 178f còn hộp gỡ.
- `apps/app/web/CLAUDE.md` (hai query mới), `docs/architecture/testing-harness.md`.

## UI (177f)
Chờ bước design. Cần trả lời: mục dài và nhiều nguồn trình bày sao cho nhóm đang chờ tôi vừa một màn hình đầu; màn 390px; đường nhảy tới độ phủ và quay lại.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Xoá hẳn, không thùng rác.** Khác Todo (xoá mềm): memo chứa nội dung channel riêng tư, người bấm xoá muốn nó biến mất. Đánh đổi: bấm nhầm thì mất, nên 177f phải hỏi lại.
- **D-2 Ghi đè chữ cũ trong `app.db`** bằng `PRAGMA secure_delete`, [đổi 2026-12-24] bật cho cả kết nối ngay lúc mở DB (`openDatabase`) thay vì chỉ trong lần xoá: SQLite dời hàng giữa các trang ngay lúc ghi, nên bật lúc xoá thì bản cũ đã nằm lại. Áp cho mọi tool vì chung một file (ADR-0004, "Bổ sung 2026-12-24", có số đo). Phương án đã cân nhắc: chỉ bật quanh từng lần ghi của kho memo. Đo thấy sạch như nhau, nhưng một chỗ ghi mới hay một migration quên bật là chữ lại sót. Không đụng tới bản sao lưu.
- **D-3 Không tự xoá memo cũ, không giới hạn số memo.** Vision chốt "tới khi chủ xoá".
- **D-4 Xoá memo thì xoá luôn số token đã dùng của nó.** Muốn thống kê lâu dài thì phải tách ra, chưa ai cần.
- **D-5 Admin khác nhận 404, không phải 403**, để không lộ là memo có tồn tại.
- **D-6 Danh sách trả hết, không phân trang**: mỗi kỳ nghỉ một memo. Xem lại khi có người vượt vài trăm memo.
- **D-7 (2026-12-24) Tính "thread không có ý nào" theo ý thật sự dẫn tới**, không chỉ theo phán quyết `nothing`: AI nói có ý mà ý bị bỏ vì sai mã tin thì thread cũng biến mất như vậy. Số liệu nằm trong độ phủ của `ChannelSummary` nên lưu cùng memo, không đổi bảng.

177f:
- **D-8 Danh sách ở `/slack-catchup`, mục nav "Memo" đứng thứ hai**, sau "Chọn channel": theo thứ tự làm việc, và chỉ thêm mục vào mảng đã khoá. Trang mặc định của tool không đổi.
- **D-9 Ý đang chờ tôi mà AI xếp chỗ khác hoặc làm rơi thì đưa lên ngay dưới nhóm đang chờ tôi**, thay vì cuối memo như Hành trình 177b. Sót việc của mình là rủi ro lớn nhất của tool. Khối riêng, để không giả làm kết quả AI đã xếp.
- **D-10 Độ phủ ở cuối, một câu ở đầu trang.** Người vội không phải lội qua số đếm, nhưng luôn biết có chỗ có thể sót. Câu này xét cả memo `done`: trạng thái đó không tính thread chưa đọc, tin bị cắt hay thread AI chưa trả lời.
- **D-11 Thread không có ý nào và số tin không được dẫn là thông tin, không tính là chỗ sót**: thường là chào hỏi. Tính vào thì memo nào cũng cảnh báo và người đọc sẽ bỏ qua.
- **D-12 Memo nào trong danh sách cũng mở được**, kể cả memo hỏng: khung memo chỉ giữ memo mới nhất, nên đây là chỗ duy nhất xem lại lý do cũ.
- **D-13 Đổi `ch1`…`ch5` trong chữ AI thành tên channel.** Lệnh ghép bảo AI ghi nhãn này, người đọc không biết nhãn là gì. Đánh đổi: tin gốc có đúng chữ "ch1" với nghĩa khác thì bị đổi nhầm; ý gốc và link vẫn kiểm được.
- **D-14 Kiểm lại link ở web** dù server đã kiểm: một lớp rẻ, chặn được dữ liệu cũ hay lỗi về sau. API không trả host của workspace nên web chỉ kiểm được `*.slack.com`; đúng workspace nào là việc của server.
- **D-15 Không có Chạy lại, chia sẻ, chép hay đánh dấu đã xử lý ở trang memo.** Chạy lại vẫn ở khung memo (chỉ memo mới nhất); phần còn lại sau MVP.
- **D-16 Nhãn "workspace đã gỡ" làm ở 177f**: API đã trả `workspaceRemoved` và màn này là màn mới. 178f còn hộp xác nhận gỡ.
- **D-17 Không phân trang, không ô tìm** (D-6).

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); quyết định khó đảo ngược nhất là D-1, đổi sang xoá mềm về sau không cứu được memo đã xoá.
advisor (177f): bỏ qua, chỉ thêm giao diện trên API có sẵn, đảo lại được.

## Chưa kiểm được
- Link tin gốc ở workspace 2. Ở workspace 1, user đã mở link do cùng hàm này dựng và thấy đúng tin (lần đo 2026-12-24, spec 172). Kiểm workspace 2 ở cổng dùng thật.

## Ngoài phạm vi
- Gỡ workspace (178).
- Chia sẻ memo, xuất file, đánh dấu ý đã xử lý (sau MVP).
- Mã hoá memo khi lưu; xoá memo khỏi bản sao lưu.

## Câu hỏi mở
- [ ] Memo có cần tự xoá sau một thời gian không (đang là không, D-3).
- [ ] (177f, không chặn) Tin nhắc tên chưa có ý có nhiều quá không: lần đo 172 là 16 trên 25 tin. Hỏi user ở cổng dùng thật; nhiều quá thì cân nhắc hiện tin gắn @ trước, gập tin chỉ có tên.
- [ ] (177f, không chặn) Có cần đánh dấu mục đã xử lý không. Hỏi ở cổng dùng thật.

## Kế hoạch implement
1. Kho: đọc nội dung, liệt kê, xoá (+ test, kể cả file thật cho AC-6).
2. `memo-detail.ts`, `slackMessageTime` (+ test).
3. `MemoRuns` `list`, `read`, `delete`; route (+ test quyền, route).
4. Docs.

**177f:** làm sau khi 176f xong. Route harness `memos` và `seedMemo` làm trước, cùng bước viết e2e (GATE 3), kèm unit.
1. HTTP: unit đọc, xoá từ địa chỉ LAN (không đổi code; đỏ thì dừng và báo).
2. `api.ts`, `memo-reader-logic.ts` (+ test): xếp phần, nguồn, độ phủ, nhãn channel, kiểm link.
3. Route, nav, chủ đề đẩy; trang danh sách (AC-8, AC-9) + unit `router`, `tool-access`, `topics`.
4. Đưa copy trạng thái xuống `shared/`; trang memo: đầu trang, năm nhóm, nguồn (AC-11 tới AC-13, AC-18).
5. Phần cuối trang: ý chưa vào memo, tin nhắc tên, độ phủ, mọi ý theo channel (AC-14, AC-15).
6. Memo thiếu, không có nội dung, không có memo, workspace đã gỡ, giữ chỗ đọc (AC-16, AC-17, AC-20, AC-21).
7. Xoá (AC-19); link "Đọc memo" ở khung memo (AC-10).
8. Docs theo mục "Docs sửa cùng code"; Có gì mới (`audience: "admin"`), gộp với 176f.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1. Phiên điều phối xếp 177b trước 173f–175f, user chưa trả lời riêng về thứ tự này |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package. Tại chỗ: test của tool, route, phân quyền và `architecture.test.ts` chạy bằng Node với vitest tự viết ngoài repo; typecheck bằng `tsc` có sẵn. Cổng chính là CI của PR #47 (typecheck, unit, e2e lock, e2e) |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng |
| 6b Có gì mới | 2026-12-24 | Để 177f soạn: người dùng chưa thấy gì, story 177 chưa ✅ |
| Bổ sung | 2026-12-24 | Rà lại phần backend, user đồng ý sửa ngay ("Chưa mở, sửa ngay"): AC-6 siết lại và đổi D-2; thêm AC-7, D-7 và hai trường độ phủ `threadsWithoutPoints`, `messagesUncited`. Không migration. Test viết trước, đỏ rồi mới sửa |
| 177f-1 Phân tích | 2026-12-24 | Analyst bổ sung AC-8 tới AC-21, D-8 tới D-17. Không đổi backend, AC 177b giữ nguyên. E2e khoá phải sửa: mảng nav ở 173, 174, 175. Harness thiếu một route gieo memo. Không có câu hỏi chặn |
| 177f GATE 1 | 2026-12-24 | Orchestrator duyệt AC-8 tới AC-21, D-8 tới D-17 theo quyền user cấp. Kế: design |
