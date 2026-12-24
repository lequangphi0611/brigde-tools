# 177 — Đọc và xoá memo (177b, 177f)

- Trạng thái: done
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
  And tin nhắc tên hiện đủ số: tin chưa có ý nào trong memo dẫn tới thì hiện sẵn (memo chưa ghép được: chưa có ý nào đang hiện dẫn tới), tin đã có ý thì gập lại kèm số; mỗi tin nói gắn @ hay chỉ có tên, kèm nguồn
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

Scenario: AC-22 Tin không có chữ
  Given channel có tin không có chữ trong khoảng ngày (thẻ của bot, tin chỉ có file hay ảnh); tool không đọc được nội dung của chúng và không gửi chúng tới AI
  Then app đếm các tin này (không tính tin hệ thống vào, rời channel); dòng channel ở phần độ phủ nói "{n} tin không có chữ (thẻ của bot, file, ảnh): Bridge Tools không đọc được nội dung."
  And đó là thông tin, không tính là chỗ có thể sót, trừ khi channel không có tin nào có chữ mà có tin loại này: lúc đó tính là một chỗ có thể sót
  And memo không có tin nào có chữ: câu là "Không có tin nào có chữ trong khoảng ngày này. Bridge Tools chưa gửi gì tới AI.", vẫn hiện độ phủ nếu có tin loại này
  And memo tạo trước khi có số này: không hiện dòng nào, không nói là 0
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
    counts: { messages: number; threadsRead: number; threadsSkipped: number; oldThreads: number; lookbackDays: number; lookbackNeededDays: number; messagesWithoutText: number | null } | null;
    summary: { status: "done" | "partial" | "stopped"; stopReason: string | null; threads: number | null; chunks: number; chunksFailed: number; chunksNotRun: number; truncated: number; messagesUnsummarized: number; messagesUncited: number; discardedPoints: number; threadsUnjudged: MemoSource[]; threadsWithoutPoints: MemoSource[] } | null;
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
- `threads`: số thread trong bản ghi đưa cho AI (`ChannelSummaryCoverage.threads` đã lưu); `null` khi dữ liệu lưu thiếu số này. Khác `counts.threadsRead` khi có thread mà không trả lời nào có chữ trong khoảng ngày (tin gốc thành tin lẻ).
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
Chỉ thêm trường `counts.messagesWithoutText` (AC-22); không route, bảng, event, thuật ngữ hay ADR mới. AC-1 tới AC-7 giữ nguyên. Route memo không có chặn "chỉ máy chạy app"; chỉ thêm unit khoá việc đọc và xoá được từ địa chỉ LAN. `DELETE` đã phát `slack-catchup.memo` tới chủ memo (qua `createRouteSignals`).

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
| Tin nhắc tên đã có ý trong memo | `covered`. Riêng khi `merge.status` khác `done`: thêm tin có link trùng với một nguồn của `points` ở cùng channel, vì server trả `covered = false` cho mọi tin dù ý đang hiện trên trang. Đã ghép thì tin server: ý bị rơi không tính |
| Chỗ có thể sót | `read` khác `ok`, `threadsSkipped`, `lookbackNeededDays >= lookbackDays`, `truncated`, `messagesUnsummarized`, `threadsUnjudged`, `discardedPoints`; cộng `merge.discardedItems` cho cả memo. `summary = null` mà `counts` có: đã đọc nhưng AI chưa tóm |
| Nhãn `ch1`…`ch5` | thay đúng nhãn có trong `memo.channels`, đứng riêng thành từ, bằng tên channel; kết quả vẫn là chữ thường |

- Mã `pointCodes` không tìm thấy trong `points`: bỏ qua ý đó, vẫn hiện mục. Trường, mã lạ: câu chung, không vỡ trang.

### E2E đã khoá phải sửa
Chỉ thêm `"nav-catchup-memos"` vào vị trí thứ hai của mảng nav, vẫn khoá danh sách đủ, rồi khoá lại cùng e2e 177 (user đã cho phép, điểm "Quyền uỷ" của chiến dịch):
- `e2e/specs/173-slack-catchup-settings.spec.ts`, test AC-10
- `e2e/specs/174-slack-connections.spec.ts`, test vào màn từ shell
- `e2e/specs/175-slack-channel-selection.spec.ts`, test AC-10

E2e 176 chỉ đổi một câu ("không có tin nào có chữ", AC-22), còn lại không phải sửa, với điều kiện đã ghi ở spec 176 "Ranh giới với 177f". Danh sách nhóm ở e2e 088, 145 không đổi. Unit web đổi: `router.test.ts` (hai đường dẫn đang khoá là chưa có), `tool-access.test.ts` (bốn mục nav).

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
Canvas (riêng tư): https://claude.ai/artifact/XVQ1NQ4NcmEobg5dVqCjpS. Lệch giữa canvas và mục này thì theo mục này. Canvas 175f, 176f giữ nguyên; khung, chữ, testid của 175, 176 dùng lại y nguyên, trừ câu tạm `catchup-memo-no-reader` được thay bằng "Đọc memo".

### Hiểu người dùng
- **Vai chính:** người vừa nghỉ về, đang vội. Hiện là admin, sau này là member qua LAN, nên không câu nào bảo người xem tự sửa cấu hình app.
- **Vào từ đâu:** "Đọc memo" ở khung "Memo gần nhất"; hoặc sidebar "Memo" để mở lại memo cũ.
- **Việc chính:** biết việc nào đang chờ mình. **Đã xong** khi đọc hết khối "Đang chờ bạn" và biết memo có chỗ nào có thể sót. App không đánh dấu hộ.
- **Lần đầu:** chưa có memo thì danh sách nói memo là gì và dẫn sang "Chọn channel".
- **Dễ sai:** tin AI là đủ; không thấy việc của mình vì AI xếp sang nhóm khác; tưởng "không thấy việc nào" là chắc chắn không có; xoá nhầm.
- **Quay lại được:** mở ý gốc, nhảy xuống cuối rồi về đầu trang đều không mất chỗ. Xoá thì không quay lại được, nên hỏi trước.
- **Giả định:** (1) thường 20–40 mục, nhóm đang chờ 2–8 việc; (2) người dùng hiểu "channel", "thread", "workspace"; (3) giờ gửi kèm mũi tên là đủ để hiểu đó là link, vì đầu trang đã nói một lần.

### Khung trên canvas
| Khung | Nội dung |
|---|---|
| 1 | Mở memo: màn hình đầu, bốn việc đang chờ |
| 2 | Mở ý gốc của một mục, mục đứng yên |
| 3 | Cả trang, 30 mục, đủ mọi phần cuối; có một tin không có link |
| 4 | Không thấy việc nào đang chờ |
| 5 | AI xếp việc của bạn sang chỗ khác hoặc bỏ ra, theme tối |
| 6 | Thiếu channel |
| 7 | Chưa ghép được: đọc thẳng các ý |
| 8 | Có tin mà AI không rút ra ý nào |
| 9 | Memo không có nội dung: đang tạo, không có tin, không tạo được, bị dừng giữa chừng, đã huỷ, dừng vì gỡ workspace |
| 10 | Danh sách, đủ các trạng thái, có workspace đã gỡ |
| 11, 13 | Hộp hỏi lại khi xoá; đang gửi và lỗi |
| 12 | Vừa xoá xong, theme tối |
| 14 | Chưa có memo, không có memo này, không tải được, đang tải |
| 15 | "Đọc memo" ở bốn dáng của khung "Memo gần nhất" |
| 16, 17, 18 | Hẹp 390px: màn hình đầu; cuối memo, theme tối; danh sách |

### Trả lời ba điểm
1. **Nhóm đang chờ vừa một màn hình đầu:** mỗi mục chỉ có câu của AI và **một** dòng nhỏ: channel, giờ gửi (chính là link), nút mở ý gốc. Mọi ý và nguồn còn lại gập trong nút đó. Bốn việc cùng phần đầu trang hết khoảng 600px ở màn 1280px.
2. **390px:** cùng DOM, một cột, bỏ mục lục; channel và giờ gửi của nó đi thành cặp khi xuống dòng. Sidebar của shell chiếm khoảng 320px trên cùng (có sẵn, ngoài phạm vi), nên khối "Đang chờ bạn" bắt đầu ở khoảng 650px.
3. **Đường tới độ phủ và quay lại:** link "Xem đã đọc những gì" ở đầu trang nhảy tới phần đó. Mỗi phần cuối có "Về đầu trang", đúng nơi các link nhảy xuất phát. Màn từ 1180px có thêm mục lục đứng yên bên phải.

### Bố cục
**Trang đọc**
- `PageLayout`. Thanh trên: link "Danh sách memo" bên trái, nút "Xoá memo" (`secondary`) bên phải.
- **Lưới:** cột chữ `minmax(0, var(--measure))`, cách 48px, mục lục 200px `position: sticky`. Dưới 1180px chỉ còn cột chữ.
- **Đầu trang**, từ trên xuống: `h1` khoảng ngày + `StatusBadge`; channel và lúc tạo (`t-meta`); `Notice` nếu memo thiếu; **một câu** về chỗ có thể sót kèm link (`t-body`); câu về AI (`t-meta`, mờ).
- **"Đang chờ bạn":** khối nền `--ai-soft`, khối màu duy nhất trong phần nội dung. Thứ tự: các mục; khối "Có thể cũng đang chờ bạn" ngăn bằng đường `--border-strong`; câu về tin nhắc tên.
- **Bốn nhóm còn lại:** tiêu đề `t-title-section` kèm số mục, các mục cách nhau bằng đường `--border-subtle`. Không khung, icon hay màu.
- **Một mục:** câu `t-body`; dòng `t-meta` có mỗi channel một cặp "channel · workspace, giờ gửi", rồi nút mở ý gốc. Mở ra thì danh sách ý nằm ngay dưới, nền `--surface-1` (trong khối `--ai-soft` là `--bg`).
- **Phần cuối**, ngăn bằng một đường `--border`: Ý chưa vào memo, Tin nhắc tên bạn, Đã đọc những gì, Mọi ý theo channel (mỗi channel một hàng, mặc định gập). Tin nhắc tên gom theo channel, lưới tự chia cột từ 250px.
- **Memo chưa ghép được:** cùng bố cục, mỗi mục là một ý kèm **mọi** nguồn, không có nút mở. Bỏ "Ý chưa vào memo" và "Mọi ý theo channel".
- **AI không rút ra ý nào:** không vẽ nhóm nào. Còn đầu trang, một `Notice` thường, tin nhắc tên, phần đã đọc; chi tiết của channel có thread không có ý nào **mở sẵn**.
- **Memo không có nội dung:** đầu trang (không câu về chỗ sót, không câu về AI), một `Notice`, danh sách channel không đọc được nếu có. Màu `Notice` theo spec 176.

**Danh sách:** rộng tối đa 880px, mỗi memo một hàng. Cả hàng là link (link giãn bằng `::after`), nút "Xoá" (`ghost`) nằm trên link. Memo không phải "Đã xong" có thêm một câu kết quả.

**Màu, chỉ khi đáng**

| Tình huống | Hiện thế nào |
|---|---|
| Memo `partial` | `Notice` `warning` ở đầu trang: chỗ vàng duy nhất trước phần cuối |
| Memo `done` có chỗ có thể sót | một câu chữ thường ở đầu trang; nhãn `warning` chỉ ở dòng channel phía cuối |
| Channel không đọc được | chữ `--status-failed` cạnh tên ở đầu trang; nhãn `failed` ở phía cuối |
| Thread không có ý nào, tin không được dẫn, ý chưa vào memo, tin nhắc tên | không màu |

Ghép từ `PageLayout`, `Notice`, `StatusBadge`, `Button`, `Dialog`, `PageMessage`. Không component `shared/ui` mới, **không thiếu token**. `.sheet177`, `.viewport`, `.stage` trong CSS của canvas chỉ để trình bày, không chép.

### Quy tắc hiện nguồn
- **Giờ gửi** dạng `dd/MM HH:mm`, giờ Việt Nam; khác năm của ngày cuối memo thì `dd/MM/yyyy HH:mm`.
- **Mục đang gập:** mỗi channel hiện một nguồn, là tin sớm nhất **có link**; cả channel không có link thì tin sớm nhất. {n} "tin khác" = tổng nguồn của mục trừ số nguồn đang hiện.
- **Mục đã mở, và mọi chỗ hiện ý riêng lẻ:** đủ mọi nguồn theo thời gian; tin là trả lời thì thêm "trả lời trong thread".
- **Mục không tìm được ý nào:** chỉ hiện câu, không dòng nguồn, không nút.

### Quy tắc chỗ có thể sót
**"Chỗ" là một loại**, không phải tổng số tin và thread: phần tin AI lỗi làm tăng cả "tin chưa tóm" lẫn "thread chưa trả lời", nên cộng lại là đếm hai lần. Số trên nhãn luôn bằng số dòng ở mục "Có thể sót" khi mở ra.

### Copy chính xác
{channel}: tên có `#`; không có tên thì như 175. {tên}: workspace. Tên nhóm: **Đang chờ bạn**, **Quyết định đã chốt**, **Đổi deadline, phạm vi**, **Vấn đề còn mở**, **Nên biết**. Số từ 1.000 có dấu chấm.

#### Đầu trang
| Chỗ | Copy |
|---|---|
| Thanh trên | Danh sách memo / nút Xoá memo |
| `h1` | Memo {dd/MM/yyyy} – {dd/MM/yyyy} |
| Channel | {channel} · {tên}, nối bằng ", "; thêm (không đọc được), (workspace đã gỡ) |
| Dòng phụ | {n} ngày, tạo lúc {HH:mm} ngày {dd/MM/yyyy} (giờ Việt Nam) |
| Nhãn trạng thái | đúng nhãn của 176 |
| Câu về AI | AI viết memo này nên có thể sót hoặc sai. Cần chắc thì bấm giờ gửi để mở tin gốc trên Slack. |
| Link | Xem đã đọc những gì |
| Mục lục | Trong memo này; tên từng phần kèm số |

**Câu về chỗ có thể sót.** n: số channel; k: số channel không đọc được; c: số channel đọc được mà có chỗ có thể sót; g: có mục bị bỏ lúc ghép (`merge.discardedItems` > 0). Lấy dòng đúng đầu tiên:

| Khi | Câu |
|---|---|
| k > 0, c > 0 | Trong {n − k} channel còn lại, {c} channel có chỗ có thể sót. |
| k > 0, c = 0, g | Trong {n − k} channel còn lại, chỉ có thể sót vài mục lúc ghép memo. |
| k > 0, c = 0 | {n − k} channel còn lại: không thấy chỗ nào có thể sót. |
| c > 0 | Có thể sót ở {c} trên {n} channel. |
| g | Có thể sót vài mục lúc ghép memo. |
| `partial`, còn lại | Không thấy chỗ nào khác có thể sót. |
| còn lại | Đã đọc đủ {n} channel, không thấy chỗ nào có thể sót. |

**Memo thiếu:** tiêu đề "Memo này chưa đủ" và đúng các dòng `partial` của 176. Lý do có link "Mở Key AI" thì giữ link đó. Chưa ghép được (`merge.status` là `failed`, `stopped`, `too_large`) thì thêm dòng cuối: "Dưới đây là các ý chưa ghép, nên có thể trùng nhau."

#### Nội dung
| Chỗ | Copy |
|---|---|
| Nút mở mục | Xem ý gốc; còn nguồn khác: Xem ý gốc và {n} tin khác. Chữ không đổi khi mở |
| Link nguồn | {dd/MM HH:mm} + icon; phần chỉ cho trình đọc màn hình: ", mở tin ở {channel} trên Slack, tab mới" |
| Nguồn không có link | {dd/MM HH:mm} (không có link) |
| Có link, không rõ giờ | Mở tin (không rõ giờ gửi) |
| Không link, không giờ | Không rõ giờ gửi (không có link) |
| Tin trong thread | trả lời trong thread |
| Không có mục nào đang chờ, không có ý bị xếp chỗ khác | AI không thấy việc nào đang chờ bạn trong các tin đã đọc. AI có thể sót. |
| Không có mục, nhưng có ý bị xếp chỗ khác | AI không xếp việc nào vào nhóm này, nhưng có ý cần bạn xem ở dưới. |
| Khối ý bị xếp chỗ khác | **Có thể cũng đang chờ bạn** / Lúc đọc từng channel, AI thấy các ý này đang chờ bạn. Lúc ghép memo, AI không xếp chúng vào nhóm này. |
| Trước nguồn của từng ý đó | Đang nằm ở “{tên nhóm}”. / Không có trong memo. |
| Còn tin nhắc tên chưa có ý | Có {n} tin nhắc tên bạn mà chưa có ý nào trong memo. / link Xem các tin đó |

#### Phần cuối
| Chỗ | Copy |
|---|---|
| Link ở mỗi phần | Về đầu trang |
| **Ý chưa vào memo** {n} | AI rút ra các ý này từ Slack nhưng không đưa vào memo lúc ghép. (mỗi ý: tên nhóm, rồi nguồn) |
| **Tin nhắc tên bạn** {tổng} | **{n} tin chưa có ý nào trong memo.** Nên tự mở xem. / memo không có ý: **{n} tin chưa có ý nào.** |
| Mỗi tin | gắn @ bạn / có tên bạn; thêm ", trả lời trong thread" |
| Nút tin đã có ý | {n} tin đã có ý trong memo |
| Mọi tin nhắc tên đều đã có ý | Mọi tin nhắc tên bạn đều đã có ý trong memo. |
| Không có tin nhắc tên | Không có tin nào nhắc tên bạn trong các tin đã đọc. Tin gắn @channel, @here không được tính. |
| Có tin nhắc tên, dòng cuối phần (`t-meta`, mờ) | Tin gắn @channel, @here không được tính. |
| **Mọi ý theo channel** {n} | Các ý AI rút ra từ từng channel, trước khi ghép. / {channel} · {tên} {n} ý |

**Đã đọc những gì**, mỗi channel:

| Khi | Nhãn | Dòng luôn thấy |
|---|---|---|
| đọc được, không sót | Không thấy chỗ sót (chữ mờ) | {n} tin, {t} thread. AI không rút ra ý nào từ {z} thread. |
| đọc được, có chỗ sót | Có thể sót {x} chỗ | như trên |
| z = 0, t > 0 | như trên | {n} tin, {t} thread. Thread nào cũng có ý. Câu sau chỉ nói khi `threadsSkipped = 0`, `summary.threads = threadsRead`, không còn thread AI chưa trả lời và không còn tin chưa tóm; còn lại chỉ "{n} tin, {t} thread." |
| t = 0 | như trên | {n} tin, không có thread. |
| không có tin | không | Không có tin nào có chữ trong khoảng ngày này. |
| chỉ có tin không có chữ (AC-22) | Có thể sót 1 chỗ, cộng các chỗ khác nếu có | Không có tin nào có chữ trong khoảng ngày này. {n} tin không có chữ (thẻ của bot, file, ảnh): Bridge Tools không đọc được nội dung. |
| có tin có chữ, kèm {n} tin không có chữ (AC-22) | không đổi | nối sau dòng luôn thấy: {n} tin không có chữ (thẻ của bot, file, ảnh): Bridge Tools không đọc được nội dung. |
| AI chưa tóm (`summary = null`, có tin) | Có thể sót 1 chỗ | {n} tin, {t} thread. AI chưa tóm channel này. |
| không đọc được | Không đọc được | câu theo `read` của 176, kèm link **Kết nối Slack** như 176; không số |

{t} là `threadsRead`. Nút: "Chi tiết", cho trình đọc màn hình thêm " của {channel} · {tên}"; không có gì để mở thì không có nút.

| `data-kind` | Mục | Câu |
|---|---|---|
| `without_text` (chỉ khi channel không có tin nào có chữ) | Có thể sót | {n} tin không có chữ (thẻ của bot, file, ảnh): Bridge Tools không đọc được nội dung. |
| `threads_skipped` | Có thể sót | {n} thread chưa được đọc phần trả lời vì channel có quá nhiều thread. |
| `lookback` | Có thể sót | Có thể còn thread bắt đầu sớm hơn mà mới có người trả lời. Bridge Tools chỉ tìm lùi {lookbackDays} ngày. |
| `truncated` | Có thể sót | {n} tin quá dài, AI chỉ được đọc phần đầu. |
| `messages_unsummarized` | Có thể sót | {n} tin AI chưa tóm. |
| `not_summarized` | Có thể sót | AI chưa tóm channel này: cả {n} tin chưa vào memo. |
| `threads_unjudged` | Có thể sót | {n} thread AI không trả lời là có gì hay không. Nên tự mở xem: / link từng thread |
| `points_discarded` | Có thể sót | {n} ý bị bỏ vì AI không chỉ ra được tin có thật. |
| `threads_without_points` | Để tham khảo | {n} thread AI cho là không có gì. AI có thể sai: / link từng thread |
| `messages_uncited` | Để tham khảo | {n} tin không nằm trong ý nào, thường là chào hỏi hoặc trả lời ngắn. |

Cuối phần, khi `merge.discardedItems` > 0: "Lúc ghép memo, {n} mục AI đưa ra bị bỏ vì không dùng được."

#### Memo không có nội dung
| Trạng thái | Câu |
|---|---|
| `running` | **Memo đang được tạo** / Xong thì nội dung tự hiện ở đây, không cần tải lại trang. Muốn xem đang tới bước nào hoặc huỷ thì mở trang Chọn channel. / dưới khối: Memo đang tạo thì chưa xoá được. Huỷ memo ở trang Chọn channel trước. |
| `done`, `ai.calls = 0` | đúng câu 176 |
| có tin, không ý nào | **AI không rút ra ý nào** / AI đã đọc {n} tin mà không thấy ý nào đáng ghi. AI có thể sai, nên xem các tin và thread dưới đây. ({n} = tổng `messages` trừ `messagesUnsummarized`; không có tin nhắc tên hay thread nào để xem thì bỏ từ ", nên xem") |
| `failed` | **Không có memo** / câu 176 theo `reason` / Tạo lại memo ở trang Chọn channel. |
| `interrupted` | **Chưa có memo** / câu 176, bản không có nút / Tạo lại memo ở trang Chọn channel. |
| `cancelled`, kể cả `workspace_removed` | đúng câu 176 |

Mọi khối trong bảng có link "Mở Chọn channel", trừ khối "AI không rút ra ý nào". `partial` mà không có ý nào: `Notice` "Memo này chưa đủ" trước, rồi khối "AI không rút ra ý nào".

#### Danh sách
| Chỗ | Copy |
|---|---|
| Mục nav, tiêu đề | Memo |
| Mở đầu | Các memo bạn đã tạo, mới nhất ở trên. Tạo memo mới ở trang **Chọn channel**. (link) |
| Hàng | {từ} – {đến}; nhãn 176; câu thu gọn của 176 (bỏ khi `done` có gọi AI); channel như đầu trang; {n} ngày, tạo lúc {HH:mm} ngày {dd/MM/yyyy} |
| Hàng đang tạo | Đang tạo nên chưa xoá được. Muốn bỏ thì huỷ ở trang Chọn channel trước. |
| Nút | Xoá; cho trình đọc màn hình thêm " memo {từ} – {đến}" |
| Đang tải | Đang tải danh sách memo… |
| Chưa có memo | **Chưa có memo nào** / Memo tóm lại những gì xảy ra trong các channel Slack lúc bạn nghỉ, việc đang chờ bạn đứng đầu. Chọn channel và khoảng ngày để tạo memo đầu tiên. / link dáng nút Chọn channel (không hiện câu mở đầu) |
| Lỗi tải | **Không tải được danh sách memo** / Thử lại; vẫn lỗi thì báo admin. / nút Thử lại |
| Vừa xoá | Đã xoá memo {từ} – {đến}. |

#### Trang không mở được
| Chỗ | Copy |
|---|---|
| Đang tải | Đang tải memo… |
| 404, id sai dạng | **Không có memo này** / Không có memo này trong các memo của bạn. Có thể memo đã bị xoá. / link Về danh sách memo |
| Mạng, 500 | **Không tải được memo** / Thử lại; vẫn lỗi thì báo admin. / nút Thử lại |

#### Hộp xoá
**Xoá hẳn memo này?** / **{từ} – {đến} ({n} ngày)** và các channel / Memo biến khỏi app ngay và bạn không lấy lại được. Tin trên Slack không bị đụng tới. / Các file sao lưu cũ trên máy chạy app thì còn giữ memo này khoảng 3 tuần, có thể lâu hơn. / nút **Xoá memo** (đang gửi: Đang xoá…), **Giữ lại**. Lỗi: "Chưa xoá được memo. Thử lại; vẫn lỗi thì báo admin."

409 `memo_running`: cùng hộp, câu lỗi là "Memo đang tạo thì chưa xoá được. Huỷ memo ở trang Chọn channel trước."

#### Khung "Memo gần nhất" (176)
Link dáng nút `primary` "Đọc memo", đứng đầu hàng nút, có ở cả dạng thu gọn; "Chạy lại" vẫn `secondary`. Chỉ khi `done` có gọi AI, hoặc `partial`.

### data-testid và data-*
`nav-catchup-memos`, `catchup-memo-read` do spec đặt, còn lại là đề xuất. Khung memo của 176 vẫn giữ `catchup-memo-status` và các tên cũ; trang đọc dùng `catchup-reader-` ở chỗ dễ trùng.
- **Danh sách:** `catchup-memos-page`, `catchup-memos-list`, `catchup-memos-row` (`data-memo-id`, `data-status`), `catchup-memos-open`, `catchup-memos-status`, `catchup-memos-summary`, `catchup-memos-channels`, `catchup-memos-delete`, `catchup-memos-delete-blocked` (câu ở hàng đang tạo), `catchup-memos-loading`, `catchup-memos-empty`, `catchup-memos-choose`, `catchup-memos-error`, `catchup-memos-retry`, `catchup-memos-deleted`
- **Trang đọc:** `catchup-memo-page` (`data-memo-id`, `data-status`, `data-merge`), `catchup-memo-back`, `catchup-memo-delete`, `catchup-memo-delete-blocked`, `catchup-reader-title`, `catchup-reader-status`, `catchup-reader-channels`, `catchup-reader-result` (`data-status`, `data-reason`), `catchup-reader-channels-link`, `catchup-reader-unmerged` (câu "chưa ghép"), `catchup-coverage-summary` (`data-gaps` = `true` | `false`), `catchup-coverage-link`, `catchup-ai-caveat`, `catchup-toc`, `catchup-memo-no-points`
- **Tải trang:** `catchup-memo-page-loading`, `catchup-memo-page-error`, `catchup-memo-page-retry`, `catchup-memo-not-found`
- **Nội dung:** `catchup-group` (`data-group`), `catchup-item`, `catchup-item-text`, `catchup-item-toggle`, `catchup-point` (`data-group`), `catchup-origin` (`data-linked` = `true` | `false`; là chính thẻ `a` khi có link)
- **Đang chờ bạn:** `catchup-waiting-none`, `catchup-waiting-unsorted`, `catchup-waiting-mentions`, `catchup-waiting-mentions-link`
- **Phần cuối:** `catchup-dropped`, `catchup-dropped-point`, `catchup-mentions`, `catchup-mention` (`data-covered`, `data-kind` = `tag` | `name`), `catchup-mentions-covered-toggle`, `catchup-mentions-none`, `catchup-coverage`, `catchup-coverage-channel` (`data-workspace-id`, `data-channel-id`, `data-read`), `catchup-coverage-gaps` (`data-count`), `catchup-coverage-toggle`, `catchup-coverage-detail`, `catchup-coverage-kind` (`data-kind`), `catchup-coverage-merge`, `catchup-points-by-channel`, `catchup-points-toggle`, `catchup-to-top`
- **Hộp xoá:** `catchup-memo-delete-dialog`, `catchup-memo-delete-target`, `catchup-memo-delete-confirm`, `catchup-memo-delete-close`, `catchup-memo-delete-error`

`catchup-source` là khối workspace của 175 nên nguồn của ý dùng `catchup-origin`. Mã chỉ nằm trong `data-*`.

### Focus và a11y
- Danh sách: `h1` "Memo" ở thanh trên (`TopbarTitle`); câu "Chưa có memo nào" là `h2`. Trang đọc: `h1` khoảng ngày trong thân trang; mỗi nhóm là `section` có `aria-labelledby`, `h2`; "Có thể cũng đang chờ bạn" là `h3`. Mọi `h1`, `h2` này có `tabIndex={-1}`.
- **Mở ý gốc:** `button` có `aria-expanded`, `aria-controls`; nội dung chèn **dưới** nút, không cuộn, không chuyển focus, mở được nhiều mục cùng lúc. Trạng thái mở nằm ở state của trang, giữ qua mọi lần tải lại (AC-21).
- **Link nhảy** ("Xem đã đọc những gì", "Xem các tin đó", mục lục, "Về đầu trang"): cuộn tới và focus tiêu đề của phần đó; không thêm lịch sử trình duyệt, không hoạt ảnh cuộn khi máy đặt giảm chuyển động.
- **Mục lục** là `nav` có `aria-label` "Trong memo này"; không đánh dấu phần đang đọc.
- **Link nguồn:** `target="_blank"`, `rel="noopener noreferrer"`. Bấm được cao 24px, dưới 600px là 32px.
- **Hàng danh sách:** hai điểm Tab: link, rồi "Xoá". Nút xoá không nằm trong link.
- **Hộp xoá:** focus ban đầu ở "Giữ lại"; Escape bằng "Giữ lại"; đang gửi thì không đóng được. Đóng: focus về nút đã mở hộp. Xoá xong: về danh sách, focus `h1`, câu "Đã xoá" trong `role="status"` và mất khi rời trang. Lỗi: `role="alert"`, focus ở lại "Xoá memo".
- **Tự cập nhật:** memo đang tạo mà xong thì nội dung thay vào chỗ đó, nhãn trạng thái ở `role="status"`; focus chỉ chuyển về `h1` khi phần tử đang có focus biến mất. Tải lại lỗi khi đang có nội dung: giữ nguyên, không hiện câu lỗi.
- **Memo bị xoá ở tab khác:** thay cả trang bằng "Không có memo này", focus `h1`; hộp xoá đang mở thì coi như xoá xong.
- Tiêu đề tab không đổi theo memo (AC-18).

### Cần kiểm khi implement
- Bề rộng `72ch` và cách xuống dòng với Segoe UI trên Windows: canvas chụp bằng font thay thế, rộng hơn.
- Chữ rất dài không dấu cách trong ý, tên channel (`overflow-wrap: anywhere`) ở 390px.
- Thẻ "Có bản mới" (góc dưới bên trái) không che nút khi màn hẹp.
- Nhóm đang chờ trên 8 việc: vẫn hiện hết, không gập.

### Lệch, làm rõ, thêm ngoài AC
| # | Nội dung | Khuyến nghị |
|---|---|---|
| 1 | "Số chỗ có thể sót" (AC-15) là số **loại**, không phải tổng tin và thread. Số tin, số thread nằm ở từng dòng khi mở "Chi tiết" | Nhận: cộng thì đếm trùng khi AI lỗi một phần, và số lớn làm người đọc sợ sai chỗ |
| 2 | Câu "có {n} tin nhắc tên bạn mà chưa có ý" hiện trong khối "Đang chờ bạn" **cả khi khối đã có việc**; AC-13 chỉ yêu cầu khi không có việc nào | Nhận: người vội thường dừng ở khối này, mà tin nhắc tên chưa có ý là dấu hiệu sót rõ nhất. Một dòng nhỏ, không màu |
| 3 | Thêm mục lục bên phải từ 1180px | Nhận: memo 30 mục dài khoảng 4.000px. Bỏ được mà không ảnh hưởng phần còn lại |
| 4 | Trên màn không có chữ "độ phủ"; phần này tên là "Đã đọc những gì" | Nhận: "độ phủ" là từ của người viết app |
| 5 | Ý bị xếp chỗ khác nói thêm nó đang nằm ở nhóm nào, hay không có trong memo | Nhận: suy được từ `pointCodes`, giúp hiểu vì sao cùng một việc xuất hiện hai lần |
| 6 | Mục có nhiều channel hiện mỗi channel một nguồn, nhiều hơn mức tối thiểu của AC-12 | Nhận: nếu không thì không biết giờ gửi thuộc channel nào |
| 7 | `failed`, `interrupted` thêm "Tạo lại memo ở trang Chọn channel." Câu 176 nói "chạy lại" nhưng trang này không có nút đó (D-15), và memo cũ thì không còn nút ở đâu | Nhận |
| 8 | Tải lại lỗi khi đang đọc: không hiện câu nào | Nhận: memo đã xong không đổi nữa nên không có gì để báo |
| 9 | "Đọc memo" là nút `primary`; ở trang Chọn channel sẽ có hai nút `primary` ("Đọc memo", "Tạo memo") | Nhận: hai khung khác nhau, và memo vừa xong thì đọc là việc chính. Phương án khác: `secondary` |
| 10 | 409 khi xoá có câu riêng thay cho "chưa xoá được, thử lại" | Nhận: thử lại lúc đó chắc chắn lỗi tiếp |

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
| 177f-2 Design, GATE 2 | 2026-12-24 | Canvas 18 khung ở mục UI. Orchestrator duyệt theo quyền user cấp, nhận cả 10 chỗ lệch; mục UI thắng khi khác chữ AC. Kế: xong 176f thì viết e2e cùng harness gieo memo |
| 177f Bổ sung | 2026-12-24 | Thêm AC-22 sau review 176f: tin không có chữ đang bị bỏ qua mà không báo. API thêm `counts.messagesWithoutText` (`null` ở memo cũ), không migration. Không đọc thêm thẻ, file hay ảnh: đổi thứ gửi tới AI là quyết định của user |
| 177f-3 Khoá hành vi, GATE 3 | 2026-12-24 | `e2e/specs/177-slack-read-memo.spec.ts` 63 test, đỏ cả 63 vì màn chưa có. Khoá theo quyền user cấp, kèm mảng nav ở 173, 174, 175 và câu "không có tin nào có chữ" ở 176. Harness `seedMemo`. Backend AC-22 đã có |
| 177f-4 Implement | 2026-12-24 | `features/memo-reader`, e2e 173–177 299/299. Lệch có chủ ý: memo `done` không gọi AI mà có chỗ sót bất kỳ thì vẫn hiện phần độ phủ; `detail = null` ở memo có nội dung báo lỗi tải, không hiện như memo rỗng |
| 177f-5 Verify | 2026-12-24 | Commit 97364aa, bản sao riêng: 1440/1440 e2e, 9078 unit, typecheck, lock đều xanh. Sau đó chỉ đổi chữ "AI của công ty" ở hộp xác nhận của 176 (e2e AC-16, AC-24 xanh lại) và tài liệu |
| 177f-6 Review | 2026-12-24 | Hai should-fix về trung thực đã sửa: "Thread nào cũng có ý" khi còn thread chưa đọc; tin nhắc tên của ý bị rơi bị báo là đã có trong memo. Kèm các nit về số chỗ sót, focus, aria |
| 177f-5b Dùng thử (kèm 176f) | 2026-12-24 | Vai vừa nghỉ về: xong cả bốn việc, nhận đúng chỗ phải tự đọc lại. Sửa: hai câu ở hộp xoá nghe mâu thuẫn. Để lại: thread chưa đọc phần trả lời không có link; "Xem ý gốc" dễ tưởng là tin gốc; "Không thấy chỗ sót" đứng cạnh số tin không có chữ; tên "Memo", "Slack Catchup" chưa nói rõ là bản tóm |
| 177f-6b Có gì mới | 2026-12-24 | Có note cho 176 và 177 |
