# ADR-0086: Số đo vận hành: đo gì, giữ bao lâu, ranh giới riêng tư

- Trạng thái: Accepted (2026-12-29, orchestrator đặt theo quyền uỷ của chiến dịch app-operations; phạm vi đo và thời gian giữ do user chốt ở epic mục 4)
- Ngày: 2026-12-29
- Story: 220 (`docs/features/220-usage-counts/spec.md`), 221 (`docs/features/221-error-log/spec.md`, mục "Bổ sung 221"), 222 (`docs/features/222-speed-machine/spec.md`, mục "Bổ sung 222"), 224 (`docs/features/224-usage-page/spec.md`, mục "Bổ sung 224"), 225 (`docs/features/225-errors-page/spec.md`, mục "Bổ sung 225"), 226 (`docs/features/226-speed-page/spec.md`, mục "Bổ sung 226"), 227 (`docs/features/227-attention-page/spec.md`, mục "Bổ sung 227"), 234 (`docs/features/234-told-already/spec.md`, mục "Bổ sung 234"), 228 (`docs/features/228-data-page/spec.md`, mục "Bổ sung 228").
- Liên quan: ADR-0008 (SQLite), ADR-0017 (`createApiRouter`), ADR-0028 (context nền tảng), ADR-0037 (tín hiệu đẩy), ADR-0059 mục 10 (không lưu "ai xem lúc nào")

## Bối cảnh
Admin cần biết ai dùng tool nào, app có bao nhiêu người dùng cùng lúc, lỗi gì xảy ra, để quyết định tối ưu gì và có mời thêm người được không. Hiện app chỉ có lần đăng nhập cuối (phiên sống 30 ngày nên không nói lên việc có dùng hay không) và số request trong 60 giây gần nhất, giữ trong RAM.

User chọn **mức B**: số đếm theo người, tool, ngày; chi tiết từng lần chỉ ghi cho lỗi. Không chọn mức C (nhật ký từng thao tác).

## Quyết định
1. **Context nền tảng mới `contexts/monitoring`** (tên trong docs: Số đo vận hành). Không dùng lại `Operations`: tên đó là phần kiểm môi trường của translator. Context không import tool, `server/` hay context khác; id tool và id người dùng là dữ liệu mờ truyền vào.
2. **Lượt dùng** gồm hai số đếm riêng: **lượt mở** (web báo khi mở màn hình lúc tab đang hiện) và **lượt thao tác** (server tự đếm route ghi trả 2xx). Web không báo thao tác, nên không có cách nào đếm hai lần, và không phải gắn mã đo vào từng nút.
3. **Request nền không tính.** `GET` không bao giờ tính. Route ghi mà web tự gọi, không do người dùng bấm, khai cờ `notUserAction` ngay chỗ đăng ký route. Route `POST` chỉ kiểm tra để hiện hộp thoại và route cấu hình của admin (mang id tool nhưng nằm ở khu Quản trị) cũng khai cờ này.
4. **Chỉ lưu ngày, không lưu giờ, theo người.** Một hàng mỗi (ngày VN, người, tool). Không màn hình nào, không issue nào, không địa chỉ.
5. **Số người dùng cùng lúc** là số người khác nhau có lượt dùng trong 5 phút gần nhất, tính trong RAM. DB chỉ giữ số cao nhất mỗi ngày và giờ đạt số đó, không kèm tên.
6. **Giữ 365 ngày**, tự xoá ở lượt dùng đầu tiên của mỗi ngày. Không cần tiến trình nền: app không có ai dùng thì cũng không có gì mới để dọn.
7. **Số đo không được làm hỏng việc chính.** Ghi hỏng thì bỏ lượt đó, in một dòng log, response giữ nguyên. Ghi thẳng vào DB trong một transaction riêng, sau khi route đã ghi xong phần của nó. Cách này chỉ dành cho lượt dùng, vì lượt dùng do người bấm nên thưa.
8. **Không phát tín hiệu đẩy** cho lượt dùng: tín hiệu sẽ cho tab admin biết ai vừa làm gì, và làm mọi tab tải lại vô ích.

## Bổ sung 221: lỗi của app (2026-12-29)
9. **Bốn loại:** app tự hỏng, hệ ngoài hỏng, trang web hỏng ở máy người dùng, người dùng thao tác bị từ chối. Chỉ lưu giờ, người, tool, loại, mã, chỗ xảy ra. Mọi mã đi qua một khuôn `snake_case`; thứ không đúng khuôn bị bỏ, nên thông điệp lỗi, tên hay nội dung không vào được dù nơi báo có sơ ý.
10. **Hai nguồn.** Móc bao quanh mọi route đọc response lỗi và lỗi bị ném. Việc không hiện ra ở response thì tự báo qua port `ErrorReporter` (`shared/ports`), vì tool không import được context gốc. Cổng Jira được bọc để báo thay cho use case: nhiều use case nuốt lỗi Jira rồi trả 200. Người và chỗ xảy ra lấy từ request đang xử lý (`AsyncLocalStorage`); việc chạy nền phải khai rõ, vì timer do một request đánh thức cũng thừa kế request đó. Việc nền gọi nhiều hệ ngoài cho một người thì chạy trong `within({ source, userId }, …)`: lỗi bên trong thuộc về người và chỗ đó (tự log, 206).
11. **Gom RAM rồi ghi,** khác mục 7: lỗi hay được báo từ trong transaction của việc khác, và lúc DB bị khoá là lúc nhiều lỗi nhất. Một giây sau lỗi đầu tiên thì ghi cả nhóm; hỏng thì giữ lại, thử lại sau 5, 30, rồi mỗi 60 giây. Trần 500 dòng chờ.
12. **Dòng chi tiết gộp lần lặp** trong 10 phút, tối đa 300 dòng mỗi người mỗi ngày, giữ 30 ngày. Số đếm theo (ngày, người, tool, loại, mã) giữ 365 ngày và không có trần.
13. **Web chỉ gửi mã trong danh sách và vị trí trong file JS đã build.** Không nhận chữ tự do. Vị trí là vị trí trong code của app, không phải màn hình hay dữ liệu.

Đã loại:
- **Chỉ đọc response:** sót mọi chỗ route trả 200 dù Jira hỏng.
- **Bọc mọi cổng hệ ngoài:** GitHub, Slack và AI có thử lại nhiều lần bên trong; ghi từng lần gọi thì ra lỗi không ai gặp. Tỷ lệ lần gọi hỏng là việc của 222.
- **Đọc lại file log:** log đã có mã, nhưng dạng dòng đổi theo từng tool và file bị cắt.

Hệ quả: app bị dừng cứng (deploy và dừng trên Windows, ADR-0026) thì mất lỗi của khoảng một giây cuối, lâu hơn nếu DB đang hỏng. Route mới không phải khai gì; mã lỗi hệ ngoài mới của route phải thêm vào `EXTERNAL_CODES`, quên thì response 5xx bị tính là app hỏng còn 4xx là lỗi thao tác.

Sửa 2026-12-30 (user duyệt): GitHub dùng một tài khoản chung của app, nên mất đăng nhập hay thiếu scope là hệ ngoài hỏng, dù người dùng bấm hay app tự quét. Còn khi GitHub trả "không tìm thấy" vì tài khoản đó không thấy một board hay issue riêng thì app không phân biệt được với địa chỉ sai, nên vẫn là lỗi thao tác. "Từ chối vì quyền của chính người gọi" chỉ áp cho Jira, Slack và key AI riêng.

## Bổ sung 222: tốc độ và máy (2026-12-29)
14. **Tốc độ không gắn với ai.** Một chuỗi số đo là (loại, tool, tên): route, hệ ngoài, hoặc hàng chờ. Chỉ giữ số đếm, tổng, lâu nhất và số lần chậm hơn 1, 2, 3, 5, 10 giây. Không lưu từng lần. Lưu nhiều mốc vì admin chỉnh được ngưỡng "chậm", mà số đã gộp thì không tính lại được.
15. **Thời gian của route trừ lúc chờ hệ ngoài,** tính tự động: mọi cổng GitHub, Jira, Slack, AI được bọc ở `composition-root.ts` qua port `ExternalCalls`, và biết request nào đang chờ nhờ `AsyncLocalStorage`. Không route nào phải khai "có chờ Jira".
16. **App đứng được đo riêng.** Node chạy một luồng và SQLite đồng bộ: một việc nặng làm các request khác chờ trước khi đồng hồ của chúng chạy. Đo độ trễ của vòng lặp sự kiện (`monitorEventLoopDelay`) và ghi lần lâu nhất mỗi 5 phút.
17. **Một nhịp 5 phút** đọc máy, hỏi job dịch đang chờ lâu nhất, rồi ghi mọi số đang gộp trong RAM. App bị dừng cứng (deploy và dừng trên Windows, ADR-0026) thì mất tối đa 5 phút số liệu. DB hỏng thì giữ trong RAM tới nhịp sau.
18. **Đọc máy qua port `MachineProbe`,** adapter chỉ dùng API có sẵn của Node (`os`, `fs.statfs`, `perf_hooks`), không gói ngoài, không chạy lệnh của hệ điều hành. CPU và RAM là của cả máy; riêng RAM có thêm phần của app.
19. **Giữ** theo giờ 30 ngày, theo ngày và số của máy 365 ngày.

Đã loại:
- **Khai cờ "chờ hệ ngoài" ở từng route:** dễ quên khi thêm route, và bỏ mất phần app tự làm chậm trong chính route đó.
- **Ghi thời gian theo người dùng:** vượt mức B user đã chọn, và tốc độ là chuyện của app.
- **Lấy thời gian chờ dịch từ `created_at`:** job lỗi được dịch lại giữ `created_at` cũ nên sẽ ra "chờ ba ngày". Thêm cột `waiting_since`.
- **Đọc CPU, RAM, ổ đĩa theo giờ:** epic chỉ cần theo ngày để so trước và sau khi thêm người.

Hệ quả: hệ ngoài mới phải được bọc bằng `ExternalCalls`, và mọi lần chờ vì hệ ngoài mà không phải lần gọi (đợi `Retry-After`, chờ tiến trình con, dùng chung lần gọi của request khác) phải bọc bằng `waitedCall`. Quên thì lúc chờ đó bị tính là app chậm. Trên macOS, RAM đang dùng có thể cao hơn thực tế vì Node không trừ phần hệ điều hành giữ tạm.

## Bổ sung 224: đọc lượt dùng ra (2026-12-30)
20. **Không có số không có nghĩa là không dùng.** App chỉ biết từ ngày cũ nhất còn số đếm, và lấy ngày đó thẳng từ bảng, không lưu riêng ngày deploy. Được cấp tool sau ngày đó mà không có số nào thì là chưa dùng từ lần được cấp gần nhất. Được cấp từ trước thì chỉ nói "không dùng từ ngày đó", và chỉ coi là lâu không dùng khi đã đếm đủ lâu. Một luật này lo cả những tuần đầu sau deploy lẫn người có số đã quá 365 ngày.
21. **Tình trạng tính theo từng tool, nhóm tính theo người.** Người còn dùng một tool là đang dùng app; lần dùng ở tool nay đã thu hồi vẫn tính cho người đó.
22. **Luật nằm ở một chỗ phía server** (`contexts/monitoring/domain/usage-status.ts`). Web chỉ hiện; 227 dùng lại use case `GetUsageOverview`.
23. **Tài khoản và ngày được cấp đọc qua port `AccountDirectory`** do composition root cài, vì context không import Identity.

Đã loại: web tự xếp nhóm từ số thô (227 phải viết lại luật); bảng "lần dùng cuối" riêng (cần migration, mà gộp 73 nghìn hàng chỉ mất vài chục ms).

## Bổ sung 225: đọc lỗi ra (2026-12-30)
24. **Sự cố hệ ngoài suy ra lúc đọc,** từ các dòng chi tiết lỗi, không lưu bảng riêng: các lỗi gần nhau của một hệ, từ hai người gặp hoặc kéo dài từ 5 phút. Khoảng nối dài hơn nhịp app tự gọi lại hệ đó (GitHub theo chu kỳ quét, Jira và AI 30 phút), nếu không một sự cố lúc vắng người sẽ vỡ thành nhiều lỗi lẻ.
25. **Lỗi thao tác trùng sự cố thì tính cho hệ ngoài.** Phải nằm trọn trong sự cố. Mã lỗi nói tên hệ nào thì chỉ so với hệ đó, nên cần bảng mã → hệ (`contexts/monitoring/domain/outage.ts`); mã thao tác mới về một hệ ngoài mà không có tên hệ ở đầu thì phải thêm vào bảng.
26. **Không kết luận điều app không ghi:** không nói hệ ngoài "đã ổn" hay người dùng "đã qua được lỗi", vì app chỉ ghi lần hỏng.

Đã loại: dựa vào tỷ lệ gọi hỏng của số đo tốc độ (222): chỉ có theo giờ, không có người và mã, và một sự cố vừa bắt đầu trong giờ đã có nhiều lần gọi được sẽ bị giấu đúng lúc cần. Tỷ lệ đó là của ngưỡng cảnh báo (226).

## Bổ sung 226: ngưỡng nghẽn (2026-12-30)
27. **Xét vượt ngưỡng ở một chỗ phía server** (`contexts/monitoring/domain/bottleneck.ts`), lúc đọc, theo ngưỡng hiện tại; không lưu kết quả. Ngưỡng nằm ở `SettingStore`. Đổi ngưỡng thì ngày cũ tính lại được, vì 222 đã đếm theo mọi mốc.
28. **Tỷ lệ luôn đi kèm số lần tối thiểu** (3 lần gọi hỏng, 10 request chậm): ít mẫu thì một lần hỏng đã vượt 5%.
29. **Hệ ngoài xét theo giờ, và giờ đang chạy được xét riêng trước.** Số của một ngày là giờ tệ nhất. Trung bình dài hơn sẽ che một sự cố ngắn hoặc vừa bắt đầu.
30. **Ngưỡng và sự cố (mục 24) trả lời hai câu khác nhau** nên giữ cả hai, nhưng ghép ở server thành một cờ "cần để ý", để web và 227 không tự ghép.
31. **Máy so hai khoảng 7 ngày,** không so hai ngày: ngày đang chạy chưa đủ, và một ngày có thể là ngày nghỉ.

Đã loại: đánh dấu request web tự hỏi lại để bỏ khỏi tỷ lệ chậm (phải sửa mọi chỗ gọi ở web, và số cũ không tính lại được; thay bằng xét từng route); đưa số theo giờ của từng route ra API (ADR-0087: giờ gọi của route tin nhắn có thể là giờ một người đọc).

## Bổ sung 227: việc cần xử lý và thông báo (2026-12-30)
32. **Trang Cần xử lý không đo gì thêm** (`contexts/monitoring/application/attention.ts`): gọi các use case đọc của 224, 225, 226 và chỉ xếp mức. Việc chỉ người khác mới làm mất được thì là "để biết" và không vào số ở menu.
33. **Việc nặng cần nhiều bằng chứng hơn ngưỡng:** sự cố hệ ngoài phải kéo dài, không phải của riêng một người, và phần lớn lần gọi không được (hoặc nhiều người gặp). Ngưỡng 5% để nhìn ra vấn đề, không để gọi admin dậy. Lần bị bảo gọi chậm lại cũng tính là không được.
34. **Xét ngay sau nhịp đo 222,** không có đồng hồ riêng, và đưa thẳng số vừa đọc của máy: lúc ổ đĩa đầy thì số đó không ghi được vào DB. Ba nguồn xét riêng, nguồn này hỏng không chặn nguồn kia.
35. **Đánh dấu đã báo sau khi gửi được,** ở `SettingStore` và trong RAM. App Windows bị dừng cứng (ADR-0026): đánh dấu trước thì có thể mất báo cả ngày, đánh dấu sau thì tệ nhất là báo trùng một lần. Khác toast issue mới (ADR-0016), nơi báo trùng tệ hơn sót.
36. **Thông báo đi qua port `MachineNotifier`,** nối sang `Notifier` có sẵn ở composition root. Không có tên người trong thông báo.

Đã loại: nhịp riêng đọc lại số đã lưu (im đúng lúc DB hỏng); bảng ghi việc cần xử lý có trạng thái đã xong (dòng tự mất khi hết nguyên nhân, và phải thêm migration); tín hiệu đẩy cho số ở menu (nguồn là số đo 5 phút, hỏi lại là đủ).

## Bổ sung 234: đã báo ai (2026-12-31)
37. **Tin khớp với sự cố bằng khoảng giờ, tính lúc đọc.** Sự cố không được lưu (mục 24) nên không có id để tin trỏ tới, và giờ bắt đầu của nó đổi được khi cửa sổ 7 ngày trôi qua hay admin đổi chu kỳ quét. Tin về cùng hệ ngoài có khoảng giờ chạm khoảng của sự cố là đã báo sự cố đó. Luật ở `contexts/monitoring/domain/told.ts`, ghép ở một chỗ (`readWeek`) nên ba trang không nói khác nhau.
38. **Bảng nguồn của trang Lỗi nới hơn:** tin về một đợt sau cũng tính cho người chỉ gặp đợt trước, vì ở đó mọi đợt của một hệ nằm chung một dòng với một nút báo.
39. **Đã báo không phải đã xử lý:** không đổi mức của việc, số ở menu, hay thông báo việc nặng (mục 32–35).

Đã loại: lưu sự cố thành bảng có id và trạng thái (cần khi có ghi chú hay người phụ trách cho từng sự cố, hiện chưa ai cần).

## Bổ sung 228: dữ liệu và board không ai mở (2027-01-01)
40. **Board được mở: chỉ lưu (board, ngày VN), không lưu ai.** Mục 4 chỉ cho lưu lượt dùng theo người và tool, không theo màn hình hay issue; biết "board này có người mở hôm nay không" thì không cần tên. Board chỉ một người xem được thì vẫn suy ra được người đó, nhưng chỉ tới mức ngày, như số đếm lượt dùng đã có. Giữ 365 ngày.
41. **Web báo trong chính `POST /api/usage`,** không thêm request hay route: thừa hưởng mọi ngoại lệ đã có (không tín hiệu đẩy, đứng ngoài số đo lỗi và tốc độ). Server tra board và kiểm phạm vi người gọi; ngoài phạm vi vẫn 200. Translator giữ dấu và giữ luật board nào là không ai mở; Số đo vận hành hỏi qua port `IdleBoards`.
42. **Không có dấu không có nghĩa là không ai mở** (như mục 20): đếm từ ngày muộn nhất trong lần mở cuối, ngày quét lần đầu, ngày có dấu đầu tiên của app.
43. **Cỡ từng loại dữ liệu đọc thẳng từ SQLite lúc mở trang** (`dbstat`), không lưu. Bảng nào thuộc loại nào khai ở một chỗ (`apps/app/src/server/data-catalog.ts`), có test buộc mọi bảng phải được khai. Đo nhanh (1 GB mất 150 ms khi file đã nằm trong bộ nhớ đệm, khoảng 0,7 giây ở lần đọc đầu) nên không cần giữ kết quả, miễn là trang chỉ tải khi mở. Node cũ hơn 22.16 không có `dbstat`: trang chỉ còn tổng.
44. **Ổ đĩa còn đủ bao lâu phải tính cả bản sao lưu:** mỗi bản to bằng DB, nên DB tăng 1 thì ổ đĩa mất 1 cộng số bản.

Đã loại: đoán việc mở board từ `GET` (web tự hỏi lại ở tab để quên, trái mục 3) hay từ dấu đã đọc (chỉ ghi khi issue chưa đọc); cộng độ dài chữ từng bảng để ra dung lượng (thiếu chỉ mục và phần thừa của trang, mà phải biết cột của mọi context); ghi cỡ từng loại mỗi ngày (thêm một bảng, chưa ai cần tốc độ của từng loại).

## Ràng buộc cho 222 (đã áp dụng, giữ cho ai sửa móc quanh route)
- Không dùng móc sau route ghi của 220: móc đó không thấy `GET`, response lỗi, request bị chặn ở cổng hay handler ném. Dùng móc bao quanh route (`ApiAround`).
- 222 phải gộp trong RAM theo giờ rồi mới ghi: `GET` hỏi lại định kỳ nhiều hơn lượt dùng rất nhiều. Tách riêng các route chờ GitHub hay AI, nếu không ngưỡng "chậm hơn 2 giây" luôn vượt.
- `POST /api/usage` đứng ngoài thống kê lỗi và tốc độ.
- Móc quanh route không được đọc `c.req.raw.signal`: thân chưa ai đọc thì node-server kẹt việc xả thân và request kế tiếp trên cùng kết nối bị đứt. Cần biết người dùng đã bỏ request thì hỏi socket (`clientGone` ở `error-api.ts`).
- Đã có sẵn từ 221: móc `ApiAround` của `createApiRouter` (chỉ nhận một móc; thêm móc thứ hai thì gộp như `afterWrites`), và lớp bọc cổng Jira ở `composition-root.ts`.

## Phương án đã loại
- **Đếm số kết nối đẩy (SSE) làm "cùng lúc":** tab để quên cả ngày vẫn có kết nối, trái luật "tab để quên không tính".
- **Đếm mọi request:** phần lớn request là hỏi lại định kỳ, không nói lên việc có người dùng.
- **Gộp trong RAM rồi ghi mỗi phút:** ít lần ghi hơn, nhưng cần thêm tiến trình, mất số khi app tắt đột ngột, và trang admin phải đợi. Với 50 người thì mỗi giây chỉ vài lượt.
- **Web gửi cả thao tác:** phải sửa mọi màn, dễ quên khi thêm nút mới.
- **Bảng "lần dùng cuối" giữ mãi:** giữ quá 12 tháng, trái mốc user đã chốt.

## Hệ quả
- Người mở một màn hình rồi chỉ đọc lâu được tính một lượt, và sau 5 phút không còn tính là "đang dùng". Số cùng lúc vì vậy hơi thấp hơn thực tế, nhưng so được giữa các ngày.
- Người dùng lần cuối cách đây hơn 365 ngày thì không còn hàng nào. Trang Mức sử dụng (224) phân biệt với "chưa bắt đầu" bằng ngày được cấp quyền (mục 20).
- App chạy lại thì danh sách "đang dùng" bắt đầu từ 0; số cao nhất đã ghi của ngày vẫn giữ.
- Tiến trình khác giữ khoá ghi DB (vd lệnh `service user`) thì một lượt dùng có thể chặn cả app tới 5 giây (`busy_timeout`) rồi mới bỏ, như mọi route ghi khác. Khác trước ở chỗ mở màn hình nay cũng ghi. Hiếm, chấp nhận.
- Thêm route ghi mà web tự gọi thì phải khai `notUserAction`; quên thì số thao tác cao hơn thật, không test nào bắt được.
- Ngay sau 0 giờ, số cùng lúc của ngày mới vẫn tính người dùng lúc 23:57, nên có thể lớn hơn số người có hàng trong ngày đó.
- Lượt thao tác không so được giữa các tool; so bằng số người và số ngày có dùng.
- Số đo nằm trong bản sao lưu DB như mọi bảng khác (ADR-0062).

## Khi nào phải đổi
- Dùng thật thấy mức B không đủ để tìm nguyên nhân: hỏi user trước khi sang mức C.
- Ghi số đo chiếm phần đáng kể thời gian xử lý (222 đo được): chuyển sang gộp trong RAM.
- App chạy nhiều process: danh sách "đang dùng" trong RAM không còn đúng.
