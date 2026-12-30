# 205 — Hẹn giờ tự log nháp

- Trạng thái: draft
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`)
- Cần UI: có (design làm trước backend, user duyệt màn)
- Epic: `docs/product/epics/worklog-auto-log.md` (V1, hướng C, mốc 2). Chiến dịch `worklog-auto-log`, mục 10 (design), 205b, 205f
- Đi liền với `docs/features/206-run-scheduled-log/spec.md`: 205 là đặt hẹn và nhìn trước, 206 là chạy và báo kết quả. 205 chỉ tới tay người dùng khi 206 đã xong.

## User story
Là người đã soạn nháp nhưng hay quên quay lại bấm log, tôi muốn hẹn giờ cho từng ngày trong tuần và thấy trước dòng nào sẽ tự lên Jira lúc nào, để không phải nhớ bấm mà vẫn giữ lại được dòng chưa chắc.

## Hành trình
Vai: member log work (`docs/product/users.md`); sợ nhất là ghi sai lên Jira.
- **Lần đầu:** ở bảng nháp thấy lối vào "tự log" → sang khối cài đặt, đọc app sẽ làm gì thay mình → đặt một giờ cho cả T2–T6, chỉnh riêng thứ Sáu, lưu → thấy lần tự log kế tiếp là lúc nào.
- **Hằng ngày:** soạn xong, nhìn một chỗ trên bảng nháp: lúc nào log, còn bao lâu, đủ ngưỡng chưa, dòng nào ở lại và vì sao → giữ lại dòng chưa chắc → đóng app.
- **Khi lỗi:** mất kết nối Jira thì nơi đặt hẹn và bảng nháp đều nói sẽ không tự log và đưa đường sửa.

## Hiện trạng code (đã đọc)

| Điều | Ở đâu | Hệ quả |
|---|---|---|
| Chỉ log khi người dùng xác nhận. Lô bắt buộc có phiên bản nháp và id dòng | `application/log-draft-batch.ts` trong context Worklog | 206 dùng lại lõi ghi, thay người xác nhận bằng lịch |
| Nháp chỉ có ở hôm nay trở về trước; mỗi ngày tối đa 30 dòng | `domain/worklog-draft.ts` | Lịch gắn theo **ngày của nháp**; một ngày luôn vừa một lô |
| Ngày làm việc là T2–T6. Ngày nghỉ do từng người tự đánh dấu, **không có danh sách ngày lễ chung** | `domain/worklog-calendar.ts`, `domain/day-off.ts` | Quên đánh dấu ngày lễ thì app coi đó là ngày làm việc |
| Giờ nhắc: tối đa 5 giờ mỗi ngày, không theo thứ, không giờ mặc định. Cài ở trang "Kết nối Jira" (`/worklog-assistant`), lưu ngay | `domain/reminder-time.ts`, web `features/reminder/ReminderSettingsBlock.tsx` | Chỗ cài đặt cá nhân duy nhất hiện có của tool |
| Có đúng 4 cảnh báo dòng: `outside_rules`, `ticket_from_ai_outside`, `possible_duplicate`, `time_overlap` | `domain/log-check.ts` | Xem bảng "Dòng sạch" |
| **Chưa có bộ rule thì mọi dòng có ticket đều mang `outside_rules`** | `checkDraftLine` trong file trên | Người đó bật lịch cũng không dòng nào được log (AC-7) |
| Bảng nháp đã đọc worklog của ngày và title ticket; trùng và chồng giờ chỉ tính lúc mở hộp log | `application/preview-log-batch.ts` | Nhìn trước trên bảng cần phép kiểm mới, xem "Ràng buộc cho 205b" |
| `dateGuessed` có trong dữ liệu, không hiện ở màn nào. Sửa tay giữ dấu, gõ tay dòng mới là ngày rõ, dòng trước 202 là ngày rõ | `replaceDraftDay`, `domain/date-guess.ts` | AC-11 |

## Dòng sạch (dùng chung cho 205 và 206)
Dòng nháp được tự log khi **không có lý do nào** dưới đây. Đã kiểm với danh sách mã trong code.

| Lý do ở lại | Mã hiện có | Biết khi nào |
|---|---|---|
| Thiếu ticket, giờ hoặc mô tả | `ticket_missing`, `duration_missing`, `description_missing` | ngay |
| Jira không thấy ticket, hoặc không được xem | `ticket_not_found`, `ticket_forbidden` | sau khi đọc ticket |
| Ngoài bộ rule (hoặc chưa có bộ rule) | `outside_rules` | ngay |
| Ticket do AI chọn, không có trong rule | `ticket_from_ai_outside` | ngay |
| Có thể trùng worklog đã có | `possible_duplicate` | sau khi đọc worklog của ngày |
| Chồng giờ với worklog khác | `time_overlap` | sau khi đọc worklog của ngày |
| Người dùng giữ lại | mới (205) | ngay |
| Chưa rõ lần trước đã ghi lên Jira chưa | mới (206 AC-9) | ngay |

- `future_date` không xảy ra vì nháp không có ngày tương lai.
- `check_day`, `check_author` là cảnh báo **sau** khi ghi, không quyết định dòng sạch (206 AC-2).
- Không đọc được Jira để kiểm trùng thì **chưa biết là sạch**: không log, không coi là sạch.
- Chồng giờ chỉ xét giữa worklog đã có và những dòng thật sự sẽ log, để dòng bị giữ lại không làm dòng khác mang cảnh báo.
- Một dòng có thể có nhiều lý do; hiện đủ để sửa một lần.

## Acceptance criteria

```gherkin
Background:
  Given hôm nay là thứ Ba 29/12/2026, 14:00 giờ Việt Nam
  And mai đã kết nối Jira và có bộ rule đang dùng

Scenario: AC-1 Mặc định tắt
  Given mai chưa từng đặt hẹn
  Then không ngày nào có giờ hẹn, bảng nháp chỉ có lối vào phần đặt hẹn, log tay như cũ
  And bật lần đầu thì ngưỡng là 6h và mai phải tự lưu; chưa lưu thì chưa có hẹn

Scenario: AC-2 Đặt hẹn cho nhiều ngày một lần
  When mai chọn T2 tới T6, đặt 10:00 ngày làm việc kế tiếp, đổi riêng thứ Năm thành 18:00 cùng ngày, rồi lưu một lần
  Then T2, T3, T4, T6 là 10:00 ngày làm việc kế tiếp; T5 là 18:00 cùng ngày; T7 và CN vẫn tắt
  And màn nói lần tự log kế tiếp là lúc nào, cho nháp ngày nào
  And tắt tất cả bằng một thao tác; bật lại thì giờ đã đặt còn nguyên

Scenario Outline: AC-3 Ngày làm việc kế tiếp
  Given nháp của ngày <ngày nháp> hẹn 10:00 ngày làm việc kế tiếp, mai đánh dấu nghỉ <ngày nghỉ>
  Then giờ hẹn của nháp đó là <giờ hẹn>
  Examples:
    | ngày nháp    | ngày nghỉ    | giờ hẹn            |
    | T3 29/12     | không        | 10:00 T4 30/12     |
    | T6 25/12     | không        | 10:00 T2 28/12     |
    | T6 25/12     | T2 28/12     | 10:00 T3 29/12     |
    | T7 26/12     | không        | 10:00 T2 28/12     |

Scenario: AC-4 Ngưỡng tổng giờ
  Given ngưỡng 6h, ngày có 1h đã log trên Jira và nháp sạch 5h
  Then bảng nháp nói đã đủ ngưỡng (đúng 6h là đủ)
  When dòng sạch 1h bị giữ lại
  Then bảng nháp nói còn thiếu 1h và tới giờ sẽ không log dòng nào
  And ngưỡng sửa được từ 0h30 tới 12h, một số chung cho mọi ngày; ngoài khoảng thì không lưu và nói rõ khoảng

Scenario: AC-5 Chưa kết nối, hoặc mất kết nối Jira
  Given mai chưa kết nối Jira
  Then phần đặt hẹn vẫn xem được nhưng không bật được, nói lý do và dẫn tới chỗ kết nối
  Given mai đã bật hẹn rồi token hỏng hoặc bị xoá
  Then giờ đã đặt còn nguyên; phần đặt hẹn và bảng nháp nói sẽ không tự log cho tới khi kết nối lại

Scenario: AC-6 Đi cùng nhắc giờ
  Then giờ nhắc và giờ tự log đặt ở cùng một nơi, nói rõ một bên chỉ nhắc, một bên ghi lên Jira
  When giờ hẹn cùng ngày sớm hơn hoặc trùng mọi giờ nhắc đã đặt
  Then có câu báo tới lúc nhắc thì đã tự log rồi; vẫn lưu được

Scenario: AC-7 Bảng nháp cho thấy trước điều sẽ xảy ra
  Given nháp 29/12 có ba dòng sạch và một dòng thiếu giờ
  When mai mở bảng nháp 29/12
  Then một chỗ nói: tự log 10:00 T4 30/12, còn 20 giờ, ba trong bốn dòng, tổng giờ so với ngưỡng
  And dòng ở lại có lý do ngay tại dòng; dòng sẽ log không lặp lại gì
  And sửa, thêm, xoá, chuyển ngày một dòng thì phần này đổi theo ngay khi nháp lưu xong
  And chưa có bộ rule thì nói một câu chung rằng chưa dòng nào tự log được và dẫn tới Bộ rule, không lặp ở từng dòng

Scenario: AC-8 Chưa kiểm được với Jira
  Given Jira đang lỗi khi mai mở bảng nháp
  Then bảng vẫn nói giờ hẹn và các lý do app tự biết, nói phần nào chưa kiểm được, không nói chắc là đủ ngưỡng hay sẽ log

Scenario: AC-9 Giữ lại dòng
  When mai giữ lại một dòng, hoặc cả ngày bằng một thao tác
  Then dòng đó không được tự log và không tính vào ngưỡng, cho tới khi mai bỏ giữ
  And tải lại trang, sửa dòng, nhờ AI sửa hay chuyển ngày thì vẫn đang giữ
  And log tay không bị ảnh hưởng: hộp xác nhận vẫn có dòng đó

Scenario: AC-10 Giờ hẹn đã qua
  Given 14:00 ngày 29/12 mai mới bật hẹn
  Then nháp có giờ hẹn trước 14:00 hôm nay (kể cả nháp cũ nhiều ngày) không tự log, bảng nháp nói vì sao và để nút log tay
  When mai đổi giờ, hoặc đổi ngày nghỉ, làm giờ hẹn mới của một ngày rơi vào quá khứ
  Then ngày đó không tự log; không bao giờ log ngay lúc lưu
  And ngày chưa chạy mà giờ mới còn ở tương lai thì theo giờ mới; ngày đã chạy thì không chạy lại
  And soạn hay chuyển dòng vào một ngày đã qua giờ hẹn thì phải log tay

Scenario: AC-11 Dòng do tool tự để ngày
  Given mai kể "làm SM-1 2 tiếng" ở bảng 29/12, không nói ngày
  Then dòng đó tự log vào 29/12 như dòng khác, và bảng nói rõ sẽ log vào Thứ Ba, 29/12

Scenario: AC-12 Lưu và tải lỗi
  When lưu hẹn mà app không trả lời
  Then nói chưa lưu, giữ nguyên điều mai vừa chọn, thử lại được; hẹn cũ còn hiệu lực
  And không tải được hẹn thì bảng nháp nói không biết có tự log hay không, không im lặng như đang tắt

Scenario: AC-13 Của riêng từng người
  Then mai chỉ thấy và đổi được hẹn của mình; admin không xem hay bật thay được
  And nơi bật hẹn và nơi nhập token nói rõ app sẽ dùng token đã lưu để ghi lên Jira khi không ai ngồi trước máy
```

| AC | Khoá bằng |
|---|---|
| AC-1, AC-2, AC-4 … AC-13 | e2e (205f) |
| AC-3, AC-4, AC-10 | thêm unit: hàm thuần tính giờ hẹn, ngưỡng và giờ đã qua |
| AC-13 | thêm unit HTTP: quyền theo người |

## AC-11: dòng do tool tự để ngày được tự log
User chốt 2026-12-30: được tự log như dòng khác. Từ 202, tin nhắn không nói ngày thì dòng vào ngày của bảng đang mở và mang dấu `dateGuessed`; đây là ca thường gặp.
- **Đã loại:** bắt xác nhận ngày trước. Phần lớn dòng chat sẽ phải bấm mỗi ngày, thành hướng "chốt từng ngày" mà epic đã loại.
- **Rủi ro đã chấp nhận:** sáng hôm sau kể việc hôm qua mà quên nói ngày thì dòng có thể lên Jira sai ngày; sửa bằng 204 hoặc 207.
- Nháp có trước 202 không cần luật riêng. 205b bỏ nhánh `toDate` = `fromDate` của `POST /drafts/move` (202 D-5).
- Đo để đổi ý: 206 đếm số dòng tool tự để ngày đã tự log.

## Phản biện
1. **Không chữa "quên soạn nháp".** Người không soạn gì vẫn chỉ được nhắc (206 AC-4).
2. **"Cùng ngày" dễ hụt.** Người soạn sáng hôm sau mà đặt cùng ngày thì giờ hẹn luôn đã qua. Vì vậy lựa chọn điền sẵn là ngày làm việc kế tiếp.
3. **Một ngưỡng chung không hợp cuối tuần.** Bật T7 mà chỉ làm 2h thì không bao giờ đạt 6h. Giữ một số vì user đã chốt "ngưỡng của ngày"; bảng nháp nói còn thiếu để người dùng log tay.
4. **Ngưỡng không có trần.** AI nghe nhầm thành 16h vẫn đạt ngưỡng. Không thêm luật mới; tổng giờ đang hiện ở bảng nháp.
5. **Bộ rule thành điều kiện bắt buộc.** Hệ quả trực tiếp của "không cảnh báo", kể cả với ticket người dùng tự gõ. Xem câu hỏi 2.
6. **Cỡ:** vừa một ngày cho từng phần `b`, `f`, không cần tách thêm.

## Quyết định đề xuất
- **D-1 Lịch theo ngày của nháp,** không theo ngày chạy: "thứ Sáu" là việc làm ngày thứ Sáu, dù log vào thứ Hai.
- **D-2 "Ngày hôm sau" = ngày làm việc kế tiếp** cho mọi ngày: ngày T2–T6 đầu tiên sau đó mà người dùng không đánh dấu nghỉ. Một luật thay cho ngoại lệ riêng của thứ Sáu và ngày nghỉ. Giờ hẹn tính lại khi đánh dấu hay bỏ ngày nghỉ. Ngày lễ phải tự đánh dấu, chỗ chọn nên dẫn tới Lịch worklog.
- **D-3 Điền sẵn khi bật lần đầu:** T2–T6, 10:00 ngày làm việc kế tiếp, ngưỡng 6h; T7, CN tắt.
- **D-4 Đặt hẹn cạnh "Nhắc log work" ở `/worklog-assistant`,** lưu bằng một nút vì đây là lời đồng ý ghi Jira (khác giờ nhắc lưu ngay). Bảng nháp có lối vào. Trang đang tên "Kết nối Jira": designer xem tên có còn đúng không.
- **D-5 Giữ lại là thuộc tính của dòng nháp,** lưu ở app, đi theo dòng khi chuyển ngày. Chỉ chặn tự log.
- **D-6 Mỗi ngày nháp chạy tối đa một lần;** giờ đã qua do người dùng vừa đổi thì không chạy. Log bù chỉ dành cho lúc app tắt (206 AC-5).
- **D-7 Bảng nháp nói "dự kiến".** Kết quả thật tính lại lúc tới giờ, vì nháp, rule và Jira còn đổi được.
- **D-8 Trang ngày không lặp phần nhìn trước:** chỉ bảng nháp có. Trang ngày dành cho kết quả (206).

## Tác động domain (đề xuất, chưa sửa file domain)

| Thuật ngữ | Tên trong code | Nghĩa |
|---|---|---|
| Lịch tự log | `AutoLogSchedule` | Cấu hình của một người: bật/tắt, giờ theo từng thứ, ngưỡng |
| Giờ hẹn | `autoLogAtOf` | Thời điểm tự log nháp của một ngày, `null` khi tắt hoặc đã qua lúc đặt |
| Ngưỡng tự log | `AutoLogThreshold` | Giờ đã log trên Jira cộng dòng sạch phải đạt. Khác "Ngày thiếu giờ" (7h, cố định) |
| Dòng sạch | `isCleanLine` | Bảng ở trên |
| Giữ lại | `DraftEntry.held` | Người dùng không cho tự log dòng này |

ADR log theo hẹn: 205b viết. Phải nêu: đặt hẹn là lần xác nhận, bổ sung GATE 1 "luôn có bước xác nhận"; sửa luôn dòng "ngoài phạm vi" của vision.

## Hợp đồng API
205b viết sau khi design duyệt. Ràng buộc đã biết:
- Route theo người của phiên, không nhận `userId`; ghi là `self`. Đổi hẹn phải báo các tab khác của chính người đó.
- Kiểm trước cho bảng nháp trả **mã lý do theo từng dòng** cùng nguồn luật với `checkDraftLine`, `duplicatesOf`, `placeStarts`; web không tự suy luật. Bảng nháp không được chờ Jira mới hiện.
- Giờ còn lại tính theo giờ server, như `now` của `GET /reminder`.
- `held` thêm vào nháp không được làm mất dấu khi `PUT /drafts/:date` từ tab cũ không gửi trường này.
- Migration: cột mới của dòng nháp và bảng lịch, chỉ thêm file mới.

## UI
Chờ designer. Cần vẽ:
- Phần đặt hẹn: chưa kết nối, tắt, lần đầu bật, đang bật với một ngày khác các ngày còn lại, chưa lưu, lỗi lưu, mất kết nối sau khi bật, giờ hẹn không sau giờ nhắc.
- Bảng nháp: chưa đặt hẹn, đủ ngưỡng, còn thiếu, không dòng nào sạch, giữ lại một dòng và cả ngày, chưa có bộ rule, chưa kiểm được với Jira, giờ hẹn đã qua, ngày này tắt, mất kết nối, đang đợi sửa xong (206 AC-6).
- Lưu ý: thao tác hàng loạt trước, từng dòng sau; mỗi thông tin nói một lần; không vẽ lại nhãn "Tool tự để ngày". Checkbox ở trang ngày đang nghĩa là "chọn để chuyển ngày" (204), tránh dùng cùng dáng cho nghĩa khác. Màn 390px.
- Bundle worklog-assistant 277,3/280 kB và CSS chung còn 19 byte (theo file campaign): ưu tiên dùng lại `shared/ui`.

## Hiệu năng
- Cỡ dữ liệu: bảy ngày cấu hình mỗi người; nháp tối đa 30 dòng mỗi ngày, thường dưới 10 (giả định).
- Mở bảng nháp: hiện đã đọc worklog một lần và title theo nhóm 5 ticket. Kiểm trước nên dùng lại các lần đọc đó, thêm tối đa một lần đọc worklog; 205b chốt cách. Không đọc lại Jira sau mỗi lần tự lưu.
- Gọi AI: không.
- Chờ quá 1 giây: bảng nháp hiện trước, phần kiểm với Jira hiện sau và nói đang kiểm.

## Ngoài phạm vi
Chạy lúc tới giờ và kết quả (206); hoàn tác (207); ngưỡng riêng từng ngày; nhiều giờ hẹn một ngày; danh sách ngày lễ chung; admin đặt hẹn thay; đổi tên hay gộp các trang của tool.

## Câu hỏi mở
- [x] 1. Dòng do tool tự để ngày có được tự log không? **Được** (user 2026-12-30).
- [x] 2. Ticket ngoài bộ rule, kể cả tự gõ hoặc chưa có bộ rule: **không tự log**, màn nói rõ (user 2026-12-30).

## Kế hoạch implement
205b viết sau khi design duyệt.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Agent `analyst`: spec nháp cùng lúc với 206 để design vẽ trước backend. Chờ user trả lời 2 câu hỏi mở khi duyệt màn |
| 1b Tư vấn | 2026-12-30 | advisor: hoãn tới 205b — cơ chế hẹn giờ và ADR log theo hẹn viết ở phần `b`, gọi advisor chế độ `solution` lúc đó |
| 1 Câu hỏi mở | 2026-12-30 | User đồng ý cả hai khuyến nghị. Còn chờ user duyệt design |
| 2 Design | 2026-12-30 | Agent `designer`: canvas chung cho 205 và 206, bản vẽ 1, 26 khung: https://claude.ai/artifact/89XMBLSGBCZJyhAXL5w4KM (copy và `data-testid` nằm trong HTML của canvas). **Chờ user duyệt**; duyệt xong mới chép copy, testid vào mục UI |
| 2 Đang hỏi user | 2026-12-30 | (1) giữ từng dòng nằm trong dạng sửa, "Giữ lại cả ngày" ở ngoài; (2) 206: bấm lối vào trong banner thì coi như đã xem, ngoài AC-11. Cần sửa ở bản vẽ 2: câu "Ngày bạn đánh dấu nghỉ được bỏ qua" dễ hiểu nhầm là nháp ngày nghỉ không được log. Tên trang "Kết nối Jira" không còn đủ nghĩa: đề xuất story riêng |
| 2 Góp ý bản vẽ 1 | 2026-12-30 | User: chữ quá nhiều, UI chưa tối ưu, và release thì làm sao người dùng biết có tính năng. **Chưa duyệt.** Giao designer bản vẽ 2 trên cùng canvas: mỗi trạng thái một dòng, đặt giờ gọn một câu, bớt nhãn trùng; thêm lối vào thường trực và gợi ý một lần khi còn nháp của ngày làm việc trước chưa log (gợi ý này ngoài AC, chờ user quyết). Modal "Có gì mới" dùng như hiện có |
| 2 Design bản 2 | 2026-12-30 | Cùng link canvas, 15 khung, thay hẳn bản 1 (copy, `data-testid` trong HTML của canvas). Orchestrator đã xem ảnh cả 15 khung. **Chờ user duyệt** và trả lời: (1) gợi ý một lần "Lần sau để app tự log?" khi người chưa bật còn nháp ngày trước, ngoài AC, khuyên làm; (2) bấm "Xem" ở banner thì coi như đã xem, ngoài 206 AC-11, khuyên có; (3) nút giữ từng dòng nằm trong dạng sửa. Duyệt xong: chỉnh AC theo bản ngắn (205 AC-4, 5, 6, 7, 8, 10; 206 AC-5, 7, 8, 11, 12), chép copy và testid vào mục UI. Cần sửa câu: banner "3 dòng, còn 1 dòng" thành "3 dòng, còn 1 dòng chưa log" |
