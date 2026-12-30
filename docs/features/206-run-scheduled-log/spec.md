# 206 — Tự log tới giờ hẹn và báo kết quả

- Trạng thái: done
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`)
- Cần UI: có (design làm trước backend, user duyệt màn)
- Epic: `docs/product/epics/worklog-auto-log.md` (V1, hướng C, mốc 2). Chiến dịch `worklog-auto-log`, mục 10 (design), 206b, 206f
- Dựa trên `docs/features/205-schedule-auto-log/spec.md`: lịch, giờ hẹn, ngưỡng, **dòng sạch**, giữ lại.

## User story
Là người đã hẹn giờ, tôi muốn tới giờ app tự log các dòng sạch và nói rõ đã log gì, còn lại gì, vì sao, để tin được là giờ công đã lên Jira đúng mà không phải mở Jira kiểm.

## Hành trình
Vai: member log work. Nháp thứ Ba hẹn 10:00 thứ Tư, 10:05 mở app → banner nói đã tự log 7h của thứ Ba, còn một dòng → bấm vào, thấy worklog mới và lý do dòng còn lại → sửa, log tay. Xong khi trang ngày có đủ giờ và không còn nháp. Lỗi: banner nói chưa log và việc cần làm, vd. nhập lại token. Không mở app thì lần mở sau vẫn thấy kết quả.

## Hiện trạng code (đã đọc)

| Điều | Ở đâu | Hệ quả |
|---|---|---|
| Lõi ghi lô: kiểm danh tính, ghi tuần tự, dừng khi lỗi chung hoặc chưa rõ, xoá dòng nháp cùng lúc ghi bản ghi | `application/log-draft-batch.ts` trong context Worklog | Dùng lại, không viết đường ghi thứ hai |
| **"Chưa rõ đã ghi chưa" không được lưu.** DB chỉ có số đếm của lô; dòng nào chưa rõ chỉ nằm trong bộ nhớ trang web | migration `0026-worklog-log-batch.sql`, web `features/chat/line-check.ts` | Tải lại trang là mất dấu. Không lưu thì tự log có thể ghi trùng (AC-9) |
| Worklog chưa có hẹn giờ chạy nền nào; nhắc giờ chỉ tính khi trình duyệt hỏi | `application/worklog-reminder.ts` | 206b thêm bộ hẹn giờ |
| **Toast Windows thuộc translator**, hiện trên máy chạy app | `tools/translator/shared/ports/notifier.port.ts` | Member không thấy, và lộ việc của member trên máy admin (D-1) |
| Banner của tool: mọi trang có menu, hỏi lại mỗi 60 giây kể cả tab ẩn; đóng thì chỉ nhớ ở trình duyệt đó | web `features/reminder/WorklogReminderBanner.tsx` | Chỗ báo kết quả cho từng người |
| Thông báo trình duyệt chỉ chạy ở origin an toàn: thực tế là admin mở `localhost`. Member qua HTTP trong LAN không có | web `features/reminder/browser-notification.ts` | Chỉ là phần thêm |
| Nháp tự lưu sau khoảng 1,5 giây ngừng gõ. Một ô sai làm cả ngày chưa lưu được, app giữ bản lưu trước | web `features/chat/draft-session.ts` | AC-6 |
| Mỗi người một lô một lúc; đang log thì lưu nháp và lượt chat bị từ chối | `application/log-batch-gate.ts` | Tự log phải đợi, không chen |

## Acceptance criteria

```gherkin
Background:
  Given mai đã hẹn nháp thứ Ba 29/12/2026 lúc 10:00 thứ Tư 30/12, ngưỡng 6h
  And bây giờ là 10:00 ngày 30/12, giờ Việt Nam

Scenario: AC-1 Log đủ
  Given nháp 29/12 có ba dòng sạch, tổng 7h
  Then Jira có thêm ba worklog ở 29/12, mỗi dòng một worklog, đúng ticket, giờ, mô tả
  And ba dòng rời nháp; mai được báo số dòng, tổng giờ và ngày
  And tổng giờ ngày và số ngày thiếu giờ tính lại

Scenario: AC-2 Log một phần
  Given ngoài ba dòng sạch còn một dòng thiếu ticket và một dòng đang giữ lại
  Then ba dòng sạch được log; hai dòng kia ở lại, mỗi dòng nói lý do
  And kết quả nói đã log mấy dòng, còn mấy dòng, và dẫn tới bảng nháp ngày đó
  And worklog Jira trả về sai ngày hoặc sai người thì vẫn tính đã log, kèm lời nhắc kiểm trên Jira

Scenario Outline: AC-3 So với ngưỡng
  Given Jira đã có <đã log>, dòng sạch <sạch>, dòng khác <khác>
  Then <kết quả>
  Examples:
    | đã log | sạch  | khác | kết quả                                              |
    | 1h     | 5h    | 0h   | log các dòng sạch (đúng 6h là đủ)                     |
    | 0h     | 5h30  | 2h   | không log dòng nào, báo còn thiếu 30 phút             |
    | 8h     | 1h    | 0h   | log dòng sạch                                        |
    | 8h     | 0h    | 2h   | không log, báo không có dòng nào sạch và lý do từng dòng |

Scenario: AC-4 Nháp trống
  Given nháp 29/12 không có dòng nào
  Then giờ đã log dưới ngưỡng thì mai được nhắc ngày đó chưa có nháp và còn thiếu bao nhiêu, kèm lối vào soạn
  But đã log đủ ngưỡng, hoặc ngày đó là T7, CN hay ngày mai đánh dấu nghỉ, thì không nhắc

Scenario: AC-5 App tắt lúc tới giờ
  Given app tắt từ 09:00
  When app chạy lại trong vòng 24 giờ sau giờ hẹn
  Then app log bù theo đúng luật như lúc 10:00; banner nói đã log muộn, trang ngày nói giờ chạy thật
  When app chạy lại sau hơn 24 giờ
  Then không log gì, nháp còn nguyên, mai được báo đã lỡ hẹn và lối vào log tay

Scenario: AC-6 Đang soạn hay đang log lúc tới giờ
  Given nháp 29/12 vừa được lưu, hoặc đang chờ AI trả lời, trong 5 phút gần nhất
  Then app đợi tới khi 5 phút liền không có thay đổi rồi mới log bản mới nhất; bảng nháp nói đang đợi
  And mai đang bấm log tay thì app đợi xong rồi mới xét phần còn lại
  And tắt hẹn hoặc giữ lại dòng trong lúc đợi có hiệu lực ngay
  And ô sai chưa lưu được thì bảng nháp cảnh báo trước: tới giờ sẽ log bản đã lưu gần nhất
  When app log xong lúc trang bảng nháp đang mở
  Then bảng tự bỏ dòng đã log, không hiện lỗi xung đột; dòng mai vừa gõ thêm không mất

Scenario: AC-7 Không dùng được kết nối Jira
  Given token hỏng, đã bị xoá, hoặc thuộc tài khoản Jira khác
  Then không ghi gì, mai được báo chưa log vì mất kết nối Jira và lối vào kết nối lại; lý do cụ thể ở trang Kết nối Jira
  And kết nối lại xong thì ngày đã lỡ phải log tay; các ngày sau tự log như thường

Scenario: AC-8 Jira lỗi
  Given Jira không trả lời hoặc lỗi khi app còn đang kiểm, chưa ghi dòng nào
  Then app thử lại mỗi 10 phút trong 1 giờ; hết 1 giờ thì báo chưa log dòng nào
  Given Jira từ chối riêng một dòng
  Then các dòng khác vẫn log, dòng đó ở lại kèm câu của Jira
  Given Jira mất kết nối sau khi đã ghi một dòng
  Then app dừng, không thử lại; banner nói đã log mấy dòng, còn mấy dòng; trang ngày và bảng nháp nói vì mất kết nối Jira

Scenario: AC-9 Dòng chưa rõ đã ghi hay chưa
  Given mất kết nối ngay sau khi gửi một dòng, do tự log hoặc log tay
  Then dòng đó ở lại nháp, ghi rõ là chưa rõ đã lên Jira chưa, kèm lối mở Jira kiểm
  And tải lại trang, khởi động lại app, sửa hay chuyển ngày thì dấu vẫn còn, và app không bao giờ tự log dòng đó
  And mai kiểm xong thì xoá dòng (đã có trên Jira) hoặc xác nhận chưa có để dùng tiếp như dòng thường

Scenario: AC-10 Không ghi hai lần
  Given mai đã log tay hết nháp 29/12 lúc 09:00
  Then lúc 10:00 không có worklog nào thêm
  And app khởi động lại giữa lúc đang log thì không tự ghi lại dòng đang gửi dở; dòng đó thành chưa rõ
  And mỗi ngày nháp chỉ có một lần chạy có kết quả; phần còn lại log tay

Scenario: AC-11 Thấy kết quả ở đâu
  When mai mở bất kỳ trang nào có menu, ở máy nào, sau khi app chạy xong
  Then một banner nói kết quả và dẫn tới ngày đó; bấm đóng hoặc bấm lối vào của banner thì không hiện lại ở tab hay máy khác
  And chưa đóng thì vẫn còn ở lần mở sau, kể cả hôm sau
  And trang ngày giữ kết quả của lần tự log sau khi đóng banner
  And trùng lúc với giờ nhắc thì chỉ có một banner: kết quả tự log, rồi "Đến giờ log work."
  And trình duyệt đã cho phép thông báo thì có thêm thông báo trình duyệt; không có toast Windows

Scenario: AC-12 Nhiều ngày cùng giờ hẹn
  Given nháp T6, T7 và CN cùng hẹn 10:00 thứ Hai
  Then mỗi ngày xét ngưỡng riêng, chạy từ ngày cũ tới ngày mới
  And một banner gộp cả ba ngày, nêu tên các ngày cần xem; "Xem" mở ngày cần xem đầu tiên
  And lỗi chung ở một ngày (token, Jira không tới được) thì các ngày sau không gửi và được báo cùng lý do

Scenario: AC-13 Tách số đo
  Then số đo phân biệt được lần tự log và lần log tay
  And tỷ lệ giữ ticket AI đề xuất (G3) và thời gian soạn tới log (G2) chỉ tính log tay
  And tự log có số đo riêng: số lần theo từng kết quả, số dòng đã log, số dòng ở lại, số dòng tool tự để ngày

Scenario: AC-14 Đúng người, không lộ dữ liệu
  Given mai bị khoá tài khoản hoặc bị thu quyền dùng tool
  Then app không log gì cho mai
  And log của app không có ticket, ngày, mô tả, câu lỗi của Jira hay token; không ai khác thấy kết quả của mai
```

| AC | Khoá bằng |
|---|---|
| AC-1 … AC-12 | e2e (206f), dùng đồng hồ và Jira giả của harness |
| AC-3 … AC-10, AC-12 | thêm unit: luật quyết định và luồng chạy |
| AC-13, AC-14 | unit |

## Kết quả của một lần chạy (cho designer)

| Kết quả | Màn phải nói | Việc kế tiếp |
|---|---|---|
| Log đủ | ngày, số dòng, tổng giờ | xem ngày đó; hoàn tác sẽ thêm ở 207, chừa chỗ |
| Log một phần | đã log bao nhiêu, còn mấy dòng | mở bảng nháp, lý do ở từng dòng |
| Có dòng chưa rõ | dòng nào chưa rõ | mở Jira kiểm |
| Chưa đạt ngưỡng | còn thiếu bao nhiêu, chưa log dòng nào | mở bảng nháp |
| Không dòng nào sạch | mấy dòng ở lại | mở bảng nháp |
| Nháp trống | ngày nào, còn thiếu bao nhiêu | soạn log |
| Lỡ hẹn | app tắt quá 24 giờ | mở bảng nháp, log tay |
| Mất kết nối Jira | chưa log vì token | kết nối lại |
| Jira lỗi | chưa log dòng nào, hoặc dừng ở đâu | mở bảng nháp, log tay |

Trạng thái tạm, chỉ ở bảng nháp: đang đợi sửa xong (AC-6), đang log, Jira lỗi sẽ thử lại lúc mấy giờ (AC-8).

## Dòng do tool tự để ngày
Được tự log như dòng khác (user 2026-12-30, 205 AC-11). Kết quả luôn ghi rõ ngày để thấy ngay nếu sai.

## Phản biện
1. **Không hứa đúng giờ.** App ở trên một máy; máy ngủ thì mọi người trễ. AC-5 báo thật, không che.
2. **Log bù có thể rơi vào lúc không ngờ.** App mở lại lúc 08:30 là ghi ngay phần hẹn tối qua. Chấp nhận trong 24 giờ vì nháp là bản người dùng đã để đó, và AC-6 vẫn đợi nếu họ đang sửa.
3. **Kiểm trùng không bắt hết.** Nó chỉ thấy worklog cùng ticket, giờ gần bằng hoặc cùng mô tả. Vì vậy AC-9 phải lưu dấu, không dựa vào kiểm trùng.
4. **Nhắc nháp trống chồng với badge ngày thiếu giờ.** Epic yêu cầu nhắc; AC-4 bỏ cuối tuần, ngày nghỉ và ngày đã đủ để đỡ phiền.
5. **Bản đã lưu có thể cũ hơn chữ trên màn** (ô sai rồi bỏ đi). Chỉ cảnh báo trước ở bảng nháp. Chặn hẳn cần trang báo "còn dở" cho app; 206b cân nhắc, mặc định không làm.
6. **Cỡ:** nặng nhất epic. Nếu 206b vượt một phiên thì tách AC-9 (lưu dấu chưa rõ) làm trước, vì nó độc lập và có ích cho cả log tay.

## Quyết định đề xuất
- **D-1 Báo bằng banner trong app,** cộng thông báo trình duyệt khi có. Không toast Windows, kể cả cho admin: toast hiện trên máy admin cho việc của mọi người.
- **D-2 Log bù trong 24 giờ kể từ giờ hẹn.** Đủ cho máy tắt qua đêm; tắt cả cuối tuần thì báo lỡ. Chỉ dành cho lúc app không chạy, không dành cho giờ hẹn vừa bị đổi về quá khứ (205 D-6).
- **D-3 Đợi 5 phút không thay đổi** tính theo lần lưu nháp gần nhất của ngày đó. Soạn liên tục thì đợi tiếp, tối đa hết 24 giờ của D-2.
- **D-4 Chỉ tự thử lại khi chắc chắn chưa ghi gì:** mỗi 10 phút, trong 1 giờ. Đã gửi một lần ghi thì không tự thử lại.
- **D-5 Dấu "chưa rõ" lưu ở app, dùng chung cho log tay.** Chỉ người dùng bỏ được, hoặc log tay thành công.
- **D-6 Kết quả và "đã đóng" lưu ở app theo người,** để thấy được ở máy khác và sau khi khởi động lại.
- **D-7 Banner nói tóm tắt, trang ngày giữ kết quả, bảng nháp giữ lý do từng dòng.** Mỗi chỗ một việc, không lặp.
- **D-8 Kiểm lại toàn bộ với Jira lúc chạy,** không dùng kết quả nhìn trước của 205. Không kiểm được trùng thì coi là Jira lỗi (AC-8).

## Tác động domain (đề xuất, chưa sửa file domain)

| Thuật ngữ | Tên trong code | Nghĩa |
|---|---|---|
| Lần tự log | `AutoLogRun` | Một lần app xét nháp của một ngày khi tới giờ hẹn; tối đa một lần có kết quả cho mỗi người mỗi ngày nháp |
| Kết quả tự log | `AutoLogOutcome` | Các dòng của bảng kết quả ở trên |
| Log bù | `catchUp` | Chạy muộn vì app tắt, trong 24 giờ |
| Chưa rõ đã ghi | `DraftEntry.uncertain` | Dấu trên dòng nháp, hiện chỉ có ở kết quả của lô |
| Cách log | `trigger` (`manual`, `scheduled`) | Phân biệt lô log để tách số đo |

Luật cũ giữ nguyên: một lô mỗi người, kiểm danh tính trước khi ghi, không gửi lại dòng chưa rõ. ADR chung với 205b: ADR-0077.

## Hợp đồng API
Mọi route dưới `/api/worklog-assistant`, theo người của phiên, `Cache-Control: no-store`, thân strict (khoá lạ → `400 invalid_input`). Thời điểm là ISO UTC. Cách nhận ngày tới giờ, thứ tự khi đổi cấu hình, ý định ghi: ADR-0077 mục 4, 5.

**Kết quả** (`AutoLogResultDto`), chỉ mã và số, không ticket:
```
{ id, date,
  outcome: "logged" | "partial" | "uncertain" | "below_threshold" | "no_clean_line"
         | "empty_draft" | "missed" | "connection" | "jira_error",
  dueAt, ranAt,                    // giờ hẹn, lúc chạy thật
  late,                            // app không chạy lúc tới giờ (trễ từ 10 phút)
  loggedLines, loggedMinutes,
  leftLines,                       // còn trong nháp, KHÔNG kể uncertainLines
  uncertainLines,                  // dòng lần này gửi mà chưa rõ
  checkLines,                      // dòng đã log mà Jira trả về sai ngày hay sai người
  missingMinutes,                  // chỉ có ở below_threshold, empty_draft; còn lại null
  stopped }                        // null | "unauthorized" | "unreachable" | "uncertain" | "deadline" | "storage" | "interrupted" (app tắt giữa lúc ghi)
```
207 thêm khoá `undo` (spec 207, "Hợp đồng API").
- `uncertain` thắng `partial`: có dòng chưa rõ thì luôn là `uncertain`, kể cả đã log vài dòng.
- `partial` kèm `stopped: "unauthorized"` là câu "Đã tự log 1 dòng rồi mất kết nối Jira".
- `missed` với `late: false`: app không tắt, mà nháp bị sửa liên tục hết 24 giờ. Đừng nói "app tắt quá 24 giờ"; đề xuất "nháp đổi liên tục quá 24 giờ".
- `no_clean_line` cũng là ngày giữ lại hết, chưa có bộ rule, hoặc Jira từ chối mọi dòng.

**`GET /reminder`** thêm khoá `autoLogResults: AutoLogResultDto[]`, ngày cũ trước, **chỉ có khi có ít nhất một** kết quả chưa đóng (tối đa 31 ngày gần nhất). Banner dùng nhịp hỏi 60 giây sẵn có; app xong một ngày thì phát tín hiệu `worklog-assistant.reminder` cho đúng người đó, web nên đọc lại cả nháp, kết quả ngày và nhìn trước.

**`POST /auto-log/results/dismiss`** (`self`), thân `{ ids }` 1–100 số → `200 { dismissed: true }`. Id lạ bị bỏ qua, gọi lại được. Dùng cho cả nút đóng và bấm lối vào; banner gộp thì gửi mọi id.

**`GET /auto-log/result?date=`** (`read`) → `200 { result: null | AutoLogResultDto & { checks } }`; còn cả sau khi đóng banner. `checks: [{ issueKey, checks: ("day" | "author")[] }]` cho câu "SM-14 lệch ngày trên Jira". `null`: chưa có lần chạy, hoặc không có gì để báo. `400 invalid_input` · `400 invalid_date`.

**`POST /drafts/confirm-not-logged`** (`self`), thân `{ date, entryIds }` 1–30 id không lặp → `200 { changed }`: "Chưa có, giữ để log". Tất cả hoặc không; không tăng phiên bản nháp. `400 invalid_date` · `409 draft_changed` · `409 batch_in_progress`. "Đã có, xoá khỏi nháp" là xoá dòng như thường.

**`GET /auto-log/preview`** (205) thêm bốn `state`, xét **trước** các trạng thái cũ, kể cả khi lịch nay đã tắt; `at` là giờ hẹn của lần chạy:
- `waiting_idle`: đã tới giờ, đang đợi (nháp chưa yên 5 phút, đang chờ AI, đang log tay, hoặc chưa tới lượt).
- `running`, kèm `plannedLines` khi đã tới bước ghi; trước đó vắng, chỉ nói "Đang tự log…". `lines: []`.
- `retrying`, kèm `retryAt`.
- `done`, kèm `result`. `lines` vẫn tính cho các dòng còn lại, gồm lý do `uncertain`. Dòng Jira từ chối có `failure` (cùng dạng `error` của `POST /log-batch`), mất khi dòng được sửa.
- Đã xét mà không có gì để báo thì vẫn là `passed`.

**Đổi ở route đã có**
- Dòng nháp (`GET /drafts`, xem trước `GET /log-batch/preview`) thêm `uncertain: true`, chỉ có khi đang chưa rõ, do tự log hay log tay. Dòng chưa rõ kèm `uncertainTicket` (ticket đã gửi, lưu cùng dấu, migration 0061) và `issueUrl` của ticket đó; dấu có từ trước không có hai khoá này. "Hoàn tác" gửi lại `uncertainTicket` (phải đúng dạng khoá Jira).
- `PUT /drafts/:date`: như `held`, chỉ dòng mới (`id: null`) nhận `uncertain`. **"Hoàn tác" sau khi xoá phải gửi lại `uncertain: true`**, nếu không dòng đó có thể bị tự log.
- Trong lúc một lô đang chạy, `GET /drafts`, `GET /auto-log/preview`, `GET /log-batch/preview` và bản đọc đầu lượt chat dùng phiên bản **trước lô** cho ngày đang ghi: bản đọc giữa chừng luôn gặp `409` khi lưu sau đó, dù phiên bản chỉ tăng một lần mỗi ngày mỗi lô.
- `POST /log-batch`: đã gửi một dòng thì phiên bản ngày tăng, kể cả khi không dòng nào log được. Dòng chưa rõ vẫn log tay được; web nên hỏi rõ trước khi chọn nó.
- `PUT /auto-log/schedule`, đánh dấu ngày nghỉ: không đổi hình dạng. `next` không còn hứa ngày đã chạy.

**Điều web phải lo**
- Trong lúc `running` (có thể một, hai phút) lưu nháp, giữ dòng và lượt chat trả `batch_in_progress`: giữ chữ đang gõ rồi lưu lại, không báo lỗi. Xong thì phiên bản ngày đã tăng, tự lưu gặp `draft_changed`: đọc lại, bỏ dòng đã log, giữ dòng vừa thêm (AC-6).
- `unsaved_error` và thông báo trình duyệt do web tự lo.
- E2E: nhánh fake không có bộ hẹn giờ, gọi `POST /__test__/worklog-assistant/auto-log/run` sau khi dời đồng hồ (`testing-harness.md`).

## UI
Canvas chung với 205 (user duyệt bản 2, 2026-12-30): https://claude.ai/artifact/89XMBLSGBCZJyhAXL5w4KM

**Banner** mọi trang có menu, một dòng, một lối vào, nút đóng chỉ icon (`aria-label` "Đóng kết quả tự log"):

| Mẫu | Câu | Lối vào |
|---|---|---|
| Đã log đủ (xanh) | Đã tự log T3 29/12: 3 dòng, 6h / Đã tự log muộn T3 29/12: 3 dòng, 6h | Xem |
| Đã log, còn việc (vàng) | Đã tự log T3 29/12: 3 dòng, còn 1 dòng chưa log / …: 1 dòng, 1 dòng chưa rõ / …: 3 dòng, 1 dòng cần kiểm. Trùng giờ nhắc: thêm "Đến giờ log work." | Xem |
| Chưa log (vàng) | Chưa tự log T3 29/12: còn thiếu 30m / 2 dòng cần xem / app tắt quá 24 giờ / Jira không trả lời | Xem |
| | Chưa tự log T3 29/12: chưa có nháp, thiếu 5h | Soạn log |
| | Chưa tự log T3 29/12: mất kết nối Jira | Kết nối lại |
| Nhiều ngày (vàng) | Tự log 3 ngày, cần xem T6 25/12, T7 26/12 | Xem |
| | Chưa tự log 3 ngày: mất kết nối Jira | Kết nối lại |

"Xem" mở trang ngày khi đã xong, mở bảng nháp khi còn việc. Thông báo trình duyệt dùng nguyên câu banner (chưa vẽ).

**Trang ngày** (dưới tổng giờ) và **dòng tự log sau khi chạy** ở bảng nháp dùng chung câu:
- "Tự log 10:00 T4 30/12: 3 dòng, 6h" · "Tự log muộn 13:20 T4 30/12: 3 dòng, 6h"
- "Đã tự log 1 dòng, 1 dòng chưa rõ" · "Đã tự log 3 dòng, SM-14 lệch ngày trên Jira" (hoặc "lệch người") · "Đã tự log 1 dòng rồi mất kết nối Jira"
- "Không tự log: còn thiếu 30m | 2 dòng cần xem | chưa có nháp | app tắt quá 24 giờ | mất kết nối Jira | Jira không trả lời"

**Lúc tới giờ**, `data-state` thêm của `worklog-board-auto-log`:
- `waiting_idle`: "Tới giờ, đợi bạn sửa xong"; mở ra: Sẽ log "sau 5 phút không có thay đổi" · Ghi vào "Thứ Ba, 29/12" · [Giữ lại cả ngày]
- `running`: "Đang tự log 3 dòng…" · `retrying`: "Jira chưa trả lời, thử lại 10:20" · `unsaved_error`: "Dòng 2 chưa lưu, sẽ log bản cũ" · `done` (kèm `data-outcome`): câu của trang ngày

**Dòng chưa rõ:** "Chưa rõ đã ghi chưa" · "Mất kết nối khi đang gửi, app không tự gửi lại. [Mở SM-14 trên Jira] kiểm rồi chọn:" [Đã có, xoá khỏi nháp] [Chưa có, giữ để log]. Dòng Jira từ chối: giữ copy đang có.

**`data-testid`:** `worklog-auto-log-banner` (`data-outcome`: logged, partial, uncertain, below_threshold, no_clean_line, empty_draft, missed, connection, jira_error, multi), `-banner-link`, `-banner-close`; `worklog-reminder-banner-merged`; `worklog-day-auto-log` (`data-outcome`); `worklog-board-entry-uncertain`, `-uncertain-jira`, `-uncertain-logged`, `-uncertain-not-logged`; `worklog-board-entry-check` (có sẵn).

Chỗ cho Hoàn tác (207): trước nút đóng ở banner, cuối dòng kết quả ở trang ngày. Trần bundle và CSS: xem 205.

## Hiệu năng
- Cỡ dữ liệu: một lần chạy là một ngày, tối đa 30 dòng, thường dưới 10; dưới 10 người (giả định, hỏi user khi có số thật).
- Gọi Jira mỗi lần chạy: đọc mỗi ticket khác nhau một lần, đọc worklog của ngày, kiểm danh tính một lần, ghi mỗi dòng một lần. Trần thời gian có sẵn: 30 giây đọc ticket, 120 giây ghi.
- Nhiều người cùng giờ hẹn: chạy lần lượt để không dồn tải lên Jira, nên người cuối có thể trễ vài phút. Bảng nháp nói "đang log" chỉ khi tới lượt.
- Gọi AI: không. Banner dùng nhịp hỏi 60 giây sẵn có, không gọi Jira.

## Ngoài phạm vi
Hoàn tác (207); email hay chat báo kết quả; trang lịch sử mọi lần chạy; đánh thức máy đang ngủ; tự log lại sau khi người dùng sửa dòng còn lại; admin xem kết quả của người khác.

## Cần kiểm chứng
- Máy Windows ngủ rồi thức: bộ hẹn giờ có chạy ngay không. Kiểm tay: đặt hẹn sau 5 phút, cho máy ngủ 10 phút, mở lại, xem có log bù không.

## Câu hỏi mở
- [x] 1. App tắt lúc tới giờ: **log bù trong 24 giờ**, quá hạn thì báo lỡ (user 2026-12-30).

## Kế hoạch implement
206b (xong): migration 0059 → dấu chưa rõ và ý định ghi (AC-9) → tách `DraftBatchWriter` khỏi `LogDraftBatch` → `autoLogDueOf`, `AutoLogClaims` nối vào lịch và ngày nghỉ → `RunAutoLog`, `AutoLogLoop` → kết quả, nhìn trước, HTTP, harness.
206f: banner, trang ngày, bảng nháp, e2e AC-1 tới AC-12. Trang báo "còn dở" cho app (phản biện 5) không làm.

| AC | Unit |
|---|---|
| AC-1 … AC-14 | `application/run-auto-log.test.ts` (Jira giả, SQLite thật), `domain/auto-log-run.test.ts`, `domain/auto-log-schedule.test.ts` |
| AC-9, AC-10 | thêm `application/log-draft-batch.test.ts` (log tay), `domain/draft-operation.test.ts`, `domain/draft-move.test.ts`, `domain/worklog-draft.test.ts` |
| AC-11 | thêm `http/worklog-assistant-api.test.ts`, `composition-root.auto-log.wiring.test.ts` |

Chưa có ở số đo: lần bị cắt ngang (`stopped=interrupted`) luôn ghi `guessed=0`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Agent `analyst`: spec nháp cùng lúc với 205 để design vẽ trước backend. Chờ user trả lời câu hỏi mở khi duyệt màn |
| 1b Tư vấn | 2026-12-30 | advisor: hoãn tới 205b — cơ chế hẹn giờ và ADR log theo hẹn viết ở phần `b`, gọi advisor chế độ `solution` lúc đó |
| 1 Câu hỏi mở | 2026-12-30 | User đồng ý log bù 24 giờ. Còn chờ user duyệt design |
| 2 Design | 2026-12-30 | Agent `designer`: canvas chung cho 205 và 206, bản vẽ 1, 26 khung: https://claude.ai/artifact/89XMBLSGBCZJyhAXL5w4KM (copy và `data-testid` nằm trong HTML của canvas). **Chờ user duyệt**; duyệt xong mới chép copy, testid vào mục UI |
| 2 Góp ý bản vẽ 1 | 2026-12-30 | User: chữ quá nhiều, UI chưa tối ưu. **Chưa duyệt.** Bản vẽ 2 đang làm, xem Workflow log 205 |
| 2 Design bản 2 | 2026-12-30 | Cùng canvas, **chờ user duyệt**; câu hỏi và AC cần chỉnh: Workflow log 205 |
| 1, 2 Duyệt | 2026-12-30 | User duyệt bản vẽ 2; bấm "Xem" coi như đã xem. AC-5, 7, 8, 11, 12 chỉnh theo bản ngắn. Phần spec còn lại orchestrator duyệt theo quyền uỷ. Kế: 206b sau 205b |
| 3–5 Backend (206b) | 2026-12-30 | Phiên duet: AC-1 tới AC-14 phần server, migration 0059, hợp đồng API cho 206f. Typecheck, unit, khoá e2e, migration, bundle xanh. **e2e chưa chạy** (phiên không có Chromium), chưa thử với Jira thật |
| 6 Review (206b) | 2026-12-30 | Độc lập: 2 must-fix, 3 should-fix, 3 nit. Đã sửa cả 5 điểm đầu: hộp log tay mở từ trước gửi lại dòng vừa thành chưa rõ; nháp hỏng của một người chặn mọi người; token bị xoá lúc đang đọc Jira; lịch đổi giữa lúc chạy rồi Jira lỗi; AI gộp dòng làm mất dấu. Hai nit đã sửa, còn `guessed` của lần bị cắt ngang. Lần hai trên bản sửa: APPROVE, sửa thêm ca AI tách dòng hay đổi ticket |
| User duyệt điểm tự chốt 206b | 2026-12-30 | "Duyệt cả 25" (chung 205b, 206b, 207b): 10 điểm của 206b giữ nguyên. Danh sách ở file chiến dịch |
| 3 E2E (206f) | 2026-12-30 | Agent `e2e-writer`: `e2e/specs/206-run-scheduled-log.spec.ts`, 28 test, đỏ vì thiếu giao diện; orchestrator đã chạy lại và đọc hết. **Chưa khoá**, hỏi user lúc đóng. Chốt chỗ spec chưa rõ: dòng log lệch ngày mà nháp đã hết thì "Xem" mở trang ngày; `running`, đang log tay, đang chờ AI chỉ có unit |
| 1b Tư vấn 206f | 2026-12-30 | advisor: bỏ qua — chỉ giao diện theo giải pháp đã duyệt ở ADR-0077; migration 0061 chỉ thêm một cột |
| 4 Implement 206f | 2026-12-30 | Agent `implementer`, hai lượt: banner và trang ngày; bảng nháp và dòng chưa rõ. Trần bundle worklog-assistant 295 → 300 kB (đo 297,0). Migration 0061 lưu ticket đã gửi để link kiểm Jira đúng ticket |
| 5b Dùng thử | 2026-12-30 | Vai member log work: làm được cả việc chính (biết kết quả, xử lý dòng chưa rõ, log nốt, đủ 8h, không trùng). Đã sửa: biểu tượng cảnh báo còn lại sau khi đã xử lý hết. Còn để user chọn: dòng sạch chưa log vì app dừng giữa chừng không nói lý do; hai nút của dòng chưa rõ nằm dưới mép màn ở cửa sổ thấp; câu "1 dòng chưa rõ" ở trang ngày vẫn giữ sau khi xử lý (chỉ hết màu cảnh báo) |
| 5c Soát màn thật | 2026-12-30 | Designer soát: 1 phải sửa (dòng kết quả ở bảng nháp trông như lịch hẹn), 3 nên sửa, đã làm hết; orchestrator xem lại ảnh sau khi sửa. Chưa có ảnh: `running`, `unsaved_error`, lỗi của "Chưa có" |
| 6 Review 206f | 2026-12-30 | Độc lập: reviewer — vòng 1 có 4 must-fix (dòng đã log quay lại nháp, mất dấu chưa rõ, nhầm xung đột tab), vòng 2 có 1 (hộp log mở giữa lúc app log), đã sửa kèm test; vòng 3 APPROVE, 4 nit |
| 6b Có gì mới | 2026-12-30 | Có note (agent `whats-new-writer`) |
| 5 Verify 206f | 2026-12-30 | Ở `524c6d18`: typecheck, migration, bundle xanh; e2e cả bộ 1988/1988 (206: 33 test). |
| 3 Khoá e2e | 2026-12-30 | User cho phép; `pnpm e2e:lock` thêm đúng một dòng cho file 206 (33 test). User cũng cho thêm một dòng vào `apps/app/web/CLAUDE.md`, nhưng file đã chạm trần 19.000 ký tự nên chưa thêm; ghi chú nằm ở `docs/architecture/web-reference.md` |
