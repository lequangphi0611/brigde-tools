# Vision — Todo (tool trong Bridge Tools)

- Trạng thái: approved (2026-12-22; phương án: hướng 3, sticky issue tự đầy)
- Ngày: 2026-12-22
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028: `<tool>` = `todo` ở mọi nơi)
- Lộ trình: [roadmap.md](roadmap.md) (approved)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-22 | Yêu cầu gốc: tool todo dạng sticky ở màn hình tool, nhìn bao quát task của mình, sticky có màu khác nhau, UI hiện đại | user |
| 2026-12-22 | Một sticky là **một chủ đề** (vd. task coding, task common), bên trong có nhiều task con | user |
| 2026-12-22 | Đây là epic: phân tích business và phương pháp ưu tiên trước khi lên plan | user |
| 2026-12-22 | **Quy tắc code lo ưu tiên**, không dùng AI chấm hay xếp. **AI lo nhập nhanh**: văn bản tự do thành task. Nguyên văn: "Đồng ý, quy tắc lo ưu tiên, AI lo nhập nhanh" | user (qua orchestrator) |
| 2026-12-22 | Kèm theo, trong đề xuất mà user đáp "đồng ý": AI chỉ đề xuất, người dùng xác nhận trước khi lưu; tool dùng đủ khi không có AI; chỉ gửi khi người dùng bấm; nhập nhanh làm ngay sau khi bảng cơ bản chạy được, không ở lát đầu | user (qua orchestrator) |
| 2026-12-22 | Hiện ghi task ở đâu: "Tôi note ở notebook giấy hoặc tự nhớ" | user |
| 2026-12-22 | Việc đã có ticket: "100% task coding là ở issue github, tuy nhiên có các task ngoài coding" | user |
| 2026-12-22 | "Neo" = bảng cố định trong trang của tool: "Đúng ở tool". Cửa sổ nổi trên desktop ra ngoài phạm vi | user |
| 2026-12-22 | Phương pháp ưu tiên ở mục 5.4: "Đồng ý" (Top 3 hôm nay có thứ tự, giới hạn mềm; cờ Quan trọng và hạn tuỳ chọn; gợi ý hai nhóm) | user |
| 2026-12-22 | GATE 2: chọn **hướng 3, sticky issue tự đầy** (mục 12). Nguyên văn: "Đồng ý sticky tự đầy, chia story đi" | user (qua orchestrator) |
| 2026-12-23 | **Hai loại sticky:** sticky chủ đề (không đóng) và **sticky con** mở ra từ một việc (đóng được, việc gốc xong theo). Không giới hạn số tầng. Dòng "một sticky là một chủ đề" ở trên chỉ còn đúng với sticky chủ đề | user |
| 2026-12-23 | **Sticky đặt ở vị trí bất kỳ**, kéo thả, có dây nối việc gốc với sticky con. Nguyên văn: "Nhiều lúc tôi muốn kéo sang chỗ dễ thấy" | user |
| 2026-12-23 | Việc còn việc con chưa xong thì **chưa tick được**, chỉ báo còn bao nhiêu việc | user duyệt theo khuyến nghị |

**Giả định, user chưa trả lời** (ba câu ở mục 11, làm theo đề xuất): (1) issue coding được assign cho user và nằm trên board app theo dõi; (2) "xong" = issue đóng, **chưa làm** nút "Xong phần tôi"; (3) việc ngoài coding đủ nhiều để đáng làm.

**Chưa chốt:** các khả năng AI ngoài nhập nhanh. Đề xuất dùng thử Microsoft To Do 5 ngày: **chưa có phản hồi**, không coi là đồng ý hay từ chối.

---

## 1. Vấn đề

**Lời user (dữ kiện):** muốn nhìn bao quát task của mình, gom theo chủ đề, và có cách biết task nào cần ưu tiên.

Đó là hai việc khác nhau:

| # | Việc | Câu hỏi cần trả lời | Thứ giải được |
|---|---|---|---|
| V1 | Bao quát | "Tôi đang ôm những gì, ở mảng nào?" | Bảng sticky theo chủ đề |
| V2 | Ưu tiên | "Bây giờ làm gì?" | Một danh sách ngắn có thứ tự, xuyên qua mọi sticky |

Bảng sticky đẹp chỉ giải V1. Thiếu V2 thì bảng là chỗ chứa việc, vẫn phải đọc hết rồi tự nghĩ.

**Hiện xoay xở thế nào (lời user):** sổ giấy hoặc tự nhớ. Việc coding 100% đã nằm ở issue GitHub; việc ngoài coding thì không có nhà nào ngoài sổ và trí nhớ. Suy ra hai nửa của vấn đề khác nhau:

| Nửa | Đã có ở đâu | Thiếu gì |
|---|---|---|
| Việc coding | Issue GitHub | Không thiếu chỗ ghi. Thiếu cách thấy nó cạnh việc khác và xếp thứ tự |
| Việc ngoài coding | Sổ giấy, trí nhớ | Thiếu chỗ ghi nhanh, không quên, thấy được |

**Đối thủ thật là sổ giấy**: luôn mở sẵn, ghi mất vài giây, không cần chọn gì. Nếu ghi một việc vào tool chậm hơn hẳn viết ra giấy, user sẽ quay về giấy. Tốc độ ghi là điều kiện sống còn, không phải chi tiết giao diện.

**Chưa biết:** việc coding chiếm bao nhiêu trên tổng số việc (100% là *trong nhóm coding*); bao nhiêu issue đang mở; issue có được assign cho user và nằm trên board app theo dõi không; đã lỡ việc nào chưa.

## 2. Người dùng

- **Admin (user):** người yêu cầu, và là người dùng chắc chắn duy nhất lúc này.
- **Member:** chưa ai hỏi xin (`docs/product/users.md` không có phản hồi nào về todo). Đề xuất: lưu dữ liệu theo người ngay từ đầu, vì cơ chế người xem đã có và thêm sau thì tốn hơn. Khi nào cấp cho member là quyết định của admin, không thiết kế riêng cho họ ở bản đầu.

Hoàn cảnh: app là việc phụ chen giữa giờ làm (`docs/product/users.md`). Vì vậy mỗi thao tác bảo trì bắt buộc thêm vào là một lý do để bỏ dùng (giả định G2).

## 3. Có nên làm trong Bridge Tools không

| Thứ có sẵn | Đã làm được | Thiếu so với yêu cầu |
|---|---|---|
| Microsoft To Do | Danh sách theo chủ đề; "My Day" tự làm trống mỗi đêm, việc chưa xong thành gợi ý hôm sau [1]; gợi ý gồm task có hạn và task gắn sao [2] | Theo hiểu biết chung thì không có bảng thấy nhiều danh sách cùng lúc (cần kiểm chứng) |
| Todoist | Bốn mức ưu tiên, lọc một mức xuyên mọi project, xem dạng danh sách hoặc bảng [3] | Dịch vụ ngoài: tên task công ty rời khỏi hạ tầng công ty |
| Trello | Bảng, cột, thẻ kéo thả [4]; cột tương đương sticky | Như trên; danh sách "hôm nay" xuyên cột phải tự dựng |
| Windows Sticky Notes | Có màu, đồng bộ [5] | Là ghi chú, không có lớp ưu tiên; Microsoft ghi rõ không ghim nổi trên ứng dụng khác được [5] |
| Jira, GitHub Projects | Nơi thật của việc đã có ticket | Việc vặt không có ticket; việc nằm ở nhiều nơi |

User đang không dùng cái nào trong bảng này mà dùng giấy. Giấy thắng ở tốc độ ghi; thua ở chỗ không sắp lại được, không tự biết issue đã đóng, và phải chép tay issue.

**Kết luận: nên làm, nhưng nhỏ, và có điều kiện dừng.**

- Phần "chủ đề + hôm nay + sao + hạn" thì Microsoft To Do **đã có gần đủ**. Nó cũng thay được giấy cho việc ngoài coding.
- Lý do mạnh nhất để tự làm, sau câu trả lời của user: **việc coding đã nằm sẵn trong app** (translator quét board, có assignee), nên bảng có thể hiện nó mà không gõ lại; tên issue không phải đưa sang dịch vụ todo bên ngoài. Kèm theo: một màn thấy mọi chủ đề (user yêu cầu). Nếu bỏ phần issue, tool chỉ còn là bản nhỏ hơn của To Do.
- Hướng "không làm" vẫn mở: nếu gần như mọi việc là coding thì thêm bộ lọc trong translator có thể đủ (mục 12.6).

## 4. Mục tiêu đo được

Các ngưỡng là đề xuất, chưa có số nền. Đo bằng mốc thời gian sẵn có trong dữ liệu của tool (tạo, xong, đưa vào Hôm nay), chỉ đếm, không cần hệ thống analytics.

| # | Tín hiệu | Ngưỡng đề xuất | Cách đo rẻ |
|---|---|---|---|
| M1 | Còn được dùng | Có thao tác trong ít nhất 4/5 ngày làm việc, 3 tuần liền | Đếm ngày có task được tạo, xong hoặc chọn |
| M2 | Trả lời được "làm gì tiếp" | Ít nhất 3 ngày/tuần có chọn việc hôm nay, và xong ít nhất một việc đã chọn | Đếm |
| M3 | Việc quan trọng không bị việc gấp lấn | Mỗi tuần xong ít nhất một việc Quan trọng **không có hạn** | Đếm |
| M4 | Bao quát, thay được sổ giấy | Sau 2 tuần không còn ghi việc mới vào sổ khi đang ngồi máy; user không lỡ việc nào vì "không thấy nó trên bảng" | Tự hỏi một câu mỗi cuối tuần |
| M5 | Ghi nhanh như giấy | Trang đang mở: gõ tên, Enter, xong; không hộp thoại, không trường bắt buộc nào khác; khoảng 5 giây (ngưỡng đề xuất) | Bấm giờ 5 lần khi dùng thử |

M1 trượt sau 3 tuần thì dừng, không thêm tính năng để cứu.

Giới hạn của M2 và M3 với issue: translator không phát sự kiện khi issue đóng và không lưu thời điểm đóng, nên bảng chỉ biết "đã đóng khi nhìn thấy", không biết đúng giờ.

## 5. Phương pháp ưu tiên

### 5.1 Hai chiều khác nhau

**Chủ đề** nói task thuộc mảng nào. **Ưu tiên** nói làm lúc nào. Ưu tiên nằm ở từng task con: "Task coding" có thể chứa cả việc gấp nhất lẫn việc để tháng sau. Vì vậy:

- Màu sticky **chỉ** mang nghĩa chủ đề; sticky con mang màu của chủ đề gốc. Không dùng đỏ/vàng/xanh để chỉ mức gấp, nếu không một màu mang hai nghĩa.
- Không xếp hạng sticky thay cho xếp hạng task.
- Một màn cho thấy cả hai: dải **Hôm nay** (có thứ tự, xuyên chủ đề) phía trên, bảng sticky phía dưới. Mỗi việc trong Hôm nay mang màu **và tên** chủ đề; trong sticky, việc đó vẫn ở chỗ cũ và có dấu số thứ tự hôm nay. Một task, hai chỗ nhìn, không phải bản sao.

### 5.2 So sánh

Cột "Làm gì tiếp?" là phân tích của người viết theo cách phương pháp hoạt động, không phải kết quả đo.

| Phương pháp | Phải nhập cho mỗi task | Làm gì tiếp? | Công duy trì | Chỗ gãy | Hợp với sticky chủ đề |
|---|---|---|---|---|---|
| **Eisenhower** (gấp × quan trọng) | 2 cờ | Một phần: ra ô, trong ô không có thứ tự | Trung bình: "gấp" đổi theo ngày | Bỏ qua công sức và nguồn lực; hợp khi mỗi ô ít việc [6] | Kém nếu là lưới 2×2, vì giành chỗ với bảng chủ đề. Tốt nếu chỉ lấy hai tín hiệu |
| **MoSCoW** | 1 trong 4 mức, trong một khung thời gian | Không: ra phạm vi | Trung bình | Sinh ra để chốt phạm vi một đợt; DSDM khuyên Must không quá 60% **công sức** [7], tức cần ước lượng | Kém |
| **ABCDE** | 1 chữ, rồi đánh số trong chữ | Có: A1 trước, hết A mới sang B [8] | Cao: đánh lại khi có việc mới | Dễ dồn hết vào A (nhận xét) | Trung bình: chữ trên từng task làm bảng rối |
| **Ivy Lee** (6 việc có thứ tự) | Chọn và xếp cho ngày mai | **Có**, rõ nhất | Thấp, vài phút/ngày | Không nói chọn 6 việc nào; giai thoại nguồn gốc không có nguồn gốc chắc chắn [9] | **Tốt**: danh sách rút từ mọi sticky |
| **1-3-5** | Cỡ to/vừa/nhỏ | Một phần | Thấp đến trung bình | Nhóm cỡ không phản ánh đúng khối lượng thật [10]; 9 việc là nhiều cho ngày bị ngắt quãng (nhận xét) | Tốt, nhưng thêm trường cỡ |
| **MIT / Top 3** | Chọn tối đa 3 | **Có** nếu có thứ tự | Thấp nhất | Không giúp chọn 3 việc nào nếu không có tín hiệu | **Tốt** |
| **Kanban giới hạn WIP** | Trạng thái (chờ/đang/xong) | Một phần: "xong việc dở trước", không nói lấy việc nào | Trung bình: phải kéo thẻ | Một nghiên cứu tình huống (hơn 8.000 việc, 5 nhóm) thấy WIP thấp đi cùng thời gian hoàn thành ngắn, chưa chỉ ra mức tối ưu [11]; đó là nhóm phần mềm, không phải cá nhân | Kém nếu dùng cột (cột tranh chỗ với chủ đề). Lấy được ý "giới hạn" |
| **GTD** | Việc kế tiếp, bối cảnh, thời gian, năng lượng | Có, nhưng người dùng tự lọc: bối cảnh, thời gian, năng lượng, rồi mới tới ưu tiên [12] | **Cao**, cần rà lại định kỳ | Bỏ rà lại thì danh sách hết đáng tin (nhận xét) | Trung bình |
| **Impact/Effort** | 2 ước lượng | Một phần | Trung bình | Dễ thiên về việc nhanh (nhận xét; không tìm được nguồn tốt) | Kém |
| **RICE, WSJF** | RICE 4 số [13]; WSJF chi phí trì hoãn chia cỡ việc [14] | Có, bằng điểm | **Rất cao** | Làm cho ý tưởng sản phẩm của nhóm; "reach" vô nghĩa với "trả lời mail" | Không hợp |
| **Xếp theo hạn** | Hạn | Có, với việc có hạn | Thấp nhất | Việc quan trọng không hạn chìm mãi; đặt hạn giả để nó nổi lên | Tốt làm **một** tín hiệu, không đủ một mình |

### 5.3 Bằng chứng tới đâu

**Có nghiên cứu, theo tóm tắt đọc được:**
- **Người ta chọn việc trông có vẻ gấp dù phần thưởng thấp hơn.** Năm thí nghiệm; rõ hơn ở người thấy mình bận; giảm khi được nhắc về giá trị của việc ngay lúc chọn [15]. Đây là lý do mạnh nhất để **không chỉ xếp theo hạn** và để hiện "Quan trọng" ngay lúc chọn việc.
- **Lập kế hoạch ngày giúp ích, nhưng ít tác dụng vào ngày bị ngắt nhiều**; ngày đó kế hoạch có chừa chỗ cho gián đoạn tốt hơn [16]. Lý do giữ danh sách hôm nay ngắn.
- **Người ta không kém khoản ưu tiên**; họ có sẵn chiến lược của mình [17]. Lý do để tool gợi ý chứ không tự quyết.

**Chỉ là lời khuyên phổ biến:** hiệu quả của Ivy Lee, 1-3-5, Top 3, ABCDE; các con số 3, 6, 9. Không tìm thấy thử nghiệm so sánh trực tiếp các phương pháp này, cũng không thấy thử nghiệm có đối chứng cho riêng ma trận Eisenhower. Không ai chứng minh được 3 tốt hơn 5.

**Giới hạn của lượt nghiên cứu này:** môi trường chặn mở trang ngoài, nên mọi nguồn web ở đây **mới đọc qua tóm tắt kết quả tìm kiếm**, chưa đọc bài gốc. Đủ để chọn hướng, chưa đủ để trích dẫn như dữ kiện chắc chắn.

### 5.4 Đã chốt: "Top 3 hôm nay, có thứ tự", hai tín hiệu gợi ý

Kết hợp tối giản: danh sách ngắn có thứ tự (Ivy Lee, Top 3) + hai chiều của Eisenhower, nhưng không vẽ ma trận.

1. **Nhập:** mỗi task chỉ bắt buộc có tên. Hai thứ tuỳ chọn: cờ **Quan trọng** và **hạn**.
2. **"Gấp" không phải nhập:** suy từ hạn, nên không bao giờ cũ.
3. **Hôm nay:** người dùng tự chọn tối đa 3 việc từ mọi sticky và xếp thứ tự. Việc chưa xong đứng đầu là câu trả lời cho "làm gì tiếp".
4. **3 là giới hạn mềm:** thêm việc thứ tư thì nhắc, không chặn. Việc vặt cứ tick thẳng trong sticky, không cần vào Hôm nay.
5. **Gợi ý bằng hai nhóm tách riêng, không trộn thành một điểm:** "Sắp tới hạn" (quá hạn lên đầu) và "Quan trọng, chưa có hạn" (để lâu nhất lên đầu). Mỗi gợi ý kèm lý do đọc được ("quá hạn 2 ngày", "quan trọng, đã 12 ngày"). Trộn thành một danh sách theo hạn thì nhóm thứ hai luôn chìm, đúng cái bẫy ở [15].
6. **Sang ngày mới:** việc còn lại của ngày cũ không tự sang: phải chọn lại thì danh sách không thành đống tồn. Thứ duy nhất có sẵn trong Hôm nay là việc người dùng đã tự chọn cho đúng ngày đó (Kế hoạch ngày mai, 194).

**Áp cho issue GitHub:** issue chọn vào Hôm nay được như mọi việc khác. Nhưng dữ liệu app lưu không có hạn hay mức ưu tiên của issue (board chỉ được đọc Status), nên issue **không tự vào** hai nhóm gợi ý cho tới khi user gắn cờ hoặc hạn trên bảng. Cờ và hạn đó là của riêng user, không ghi lên GitHub.

**Ví dụ (tự đặt, không phải task thật của user; hôm nay là thứ Ba):**

| Sticky | Task | Quan trọng | Hạn |
|---|---|---|---|
| Task coding | Sửa lỗi màn đăng nhập | có | thứ Tư |
| Task coding | Viết test cho phần xuất file | có | – |
| Task coding | Đổi tên biến cho dễ đọc | – | – |
| Task common | Nộp phiếu thanh toán | – | hôm nay |
| Task common | Chuẩn bị nội dung họp 1-1 | có | thứ Sáu |
| Task common | Dọn hộp thư | – | – |

- Gợi ý "Sắp tới hạn": Nộp phiếu (hôm nay), Sửa lỗi đăng nhập (mai), Chuẩn bị 1-1 (thứ Sáu).
- Gợi ý "Quan trọng, chưa có hạn": Viết test.
- User chọn: **1** Sửa lỗi đăng nhập (Task coding), **2** Nộp phiếu (Task common), **3** Viết test (Task coding).
- Nếu chỉ xếp theo hạn, "Viết test" không bao giờ vào ba việc đầu khi còn việc có hạn. Đó là phần phương pháp này thêm được.

**Khi nào khuyến nghị sẽ đổi:**

| Nếu thấy | Thì đổi sang |
|---|---|
| Hầu hết task có hạn thật | Xếp theo hạn, bỏ cờ Quan trọng |
| Hầu hết task đã là ticket Jira/issue có mức ưu tiên sẵn | Lấy ưu tiên từ nguồn; tool chỉ còn dải Hôm nay |
| Vấn đề chính là quá nhiều việc làm dở | Thêm "đang làm" và giới hạn WIP |
| Hơn nửa số task bị gắn Quan trọng | Cờ hết nghĩa: giới hạn số cờ hoặc bỏ cờ |
| Không chọn Hôm nay sau 2 tuần | Bỏ bước chọn, chỉ giữ hai nhóm gợi ý |
| Cả nhóm phải chọn chung việc | Bài toán khác: lúc đó mới xét MoSCoW, RICE, WSJF |

## 6. Vai trò của AI

Đã chốt: quy tắc lo ưu tiên, AI lo nhập nhanh.

| Khả năng | Giá trị | Chi phí, độ trễ | Rủi ro sai | Quy tắc code làm được không | Xếp |
|---|---|---|---|---|---|
| **Nhập nhanh từ văn bản tự do** (đoạn chat, ghi chú họp → nhiều task + chủ đề + hạn) | Cao nếu việc tới dưới dạng đoạn văn (giả định G5) | Một lần gọi mỗi lần bấm | Hiểu sai hạn, bịa task, chọn sai chủ đề. Thấy được ngay ở bước xác nhận | **Một phần:** dán nhiều dòng = nhiều task, ngày dạng "mai", "25/12". Không tách được đoạn văn | **Ngay sau bảng cơ bản** (đã chốt). Phần dán nhiều dòng thuộc MVP, không AI |
| Gợi ý việc hôm nay kèm lý do | Trung bình | Một lần gọi mỗi sáng | Cao: AI không biết điều chưa ghi ra; nghiên cứu 248 người thấy kế hoạch của LLM nghe hợp lý khiến người dùng tin nhầm [18] | **Được**, lý do lại kiểm chứng được | **Không dùng AI** (đã chốt); quy tắc ở 5.4, trong MVP |
| Chia nhỏ task lớn | Trung bình (giả định) | Một lần gọi theo yêu cầu | Bước chung chung vì chỉ có tên task; làm bảng đầy thêm | Không | Sau, chưa hứa |
| Dọn task tồn, trùng | Thấp khi ít task | Gửi cả danh sách đi | Gộp nhầm hai việc khác nhau | **Phần lớn:** "không đụng tới 30 ngày", trùng tên | Sau, bằng quy tắc trước |
| Tổng kết ngày | Trung bình | – | – | **Được:** liệt kê việc đã tick xong | Sau, không AI |
| Nối sang nháp worklog | Có thể cao nhất về lâu dài: việc đã xong là đầu vào của log work | Một lần gọi, nằm ở worklog | Bịa giờ, sai ticket | Bản rẻ: nút **chép "việc đã xong hôm nay"** để dán vào chat soạn log đã có. Không nối hai tool | Sau, chưa hứa |
| Tự gán ưu tiên, chat hỏi đáp về todo | Thấp | – | – | Lọc và nhìn bảng nhanh hơn hỏi | Không làm |

**Luật cho mọi khả năng AI:**
- Dùng đủ khi không có AI: thêm, sửa, xếp, chọn Hôm nay, gợi ý đều không gọi model. Thiếu key thì chỉ nút nhập nhanh báo lý do.
- AI trả đề xuất có cấu trúc, code kiểm lại, người dùng sửa hoặc bỏ từng dòng rồi mới lưu (cùng kiểu ADR-0046). Hạn AI đọc được phải hiện thành ngày cụ thể để soát; không chắc thì để trống, không đoán.
- Chỉ gọi khi bấm. Không gọi nền.

**Hạ tầng đã có, dùng lại được:** port `AiProvider` (một lần gọi, JSON theo schema, không tool, không streaming) ở `packages/ai-core/src/application/ai-provider.port.ts`; tool khai port riêng, composition root cài (ADR-0046); luật chọn key có sẵn: key riêng trước, chưa có thì key chung của app (ADR-0052). Admin tắt được key chung theo từng tính năng, nên nhập nhanh cần một mã tính năng mới trong danh mục. Chi phí: app không đếm hay chặn theo người, chỉ có budget trên LiteLLM (ADR-0052). Độ trễ: **chưa có số đo** cho loại gọi này; ADR-0046 ghi một lượt chat worklog có thể hàng chục giây và đặt hạn 60 giây.

**Dữ liệu đi đâu:** đoạn văn dán vào có thể chứa tên dự án, khách hàng, người. Khi bấm nhập nhanh, nó đi: trình duyệt → server Bridge Tools (trong LAN là HTTP không mã hoá) → **LiteLLM của công ty** → **nhà cung cấp đứng sau model gắn với key**. Tên model là chuỗi mờ, có thể là alias (`docs/domain/bounded-contexts/ai-secrets.md`), nên app **không biết chắc** nhà cung cấp cuối; admin phải tra ở cấu hình LiteLLM. LiteLLM có lưu nội dung không: chưa kiểm chứng. Cùng đường này đã được chấp nhận cho worklog (ADR-0046); áp cho todo là đề xuất. Chỉ gửi đoạn văn, tên các chủ đề và ngày hôm nay; không gửi task đang có; nội dung không vào log.

## 7. Phạm vi

| Hạng mục | MVP | Sau | Ngoài phạm vi |
|---|---|---|---|
| Sticky | Chủ đề có tên và màu từ bảng màu cố định; tạo, sửa, xoá, đổi thứ tự; mọi sticky trên một màn; đặt ở vị trí bất kỳ, được chồng, có dây nối (replan 2026-12-23) | Thu gọn, lưu trữ, tìm | Xoay, kéo dãn, phóng to thu nhỏ bảng |
| Task con | Ghi nhanh: gõ tên, Enter; tuỳ chọn Quan trọng và hạn; xong/chưa; chuyển sticky; dán nhiều dòng thành nhiều task; nhiều tầng qua sticky con (replan 2026-12-23) | Ghi chú, link, việc lặp lại | Phụ thuộc giữa task (A chờ B), Gantt |
| Ưu tiên | Dải Hôm nay có thứ tự, giới hạn mềm 3; hai nhóm gợi ý bằng quy tắc | Xem theo ma trận; "đang làm" | Chấm điểm; AI xếp ưu tiên |
| AI | – | **Đầu tiên sau MVP: nhập nhanh**. Rồi mới xét chia nhỏ, dọn tồn (chưa hứa) | Gọi nền; tự lưu không hỏi |
| Nguồn việc | Nhập tay cho việc ngoài coding; **issue GitHub hiện sẵn, không gõ lại** (cách làm: mục 12, chờ chọn); dán URL thành việc có link | Nút thêm issue bất kỳ; ticket Jira; chép việc đã xong sang worklog | Đồng bộ hai chiều; đóng issue hay sửa GitHub từ bảng |
| Người dùng | Dữ liệu riêng từng người; mở cho admin trước | Cấp cho member | Giao việc cho nhau, bảng chung nhóm |
| Nơi hiện | Trang của tool trong shell | Ô ghi nhanh mở được từ mọi trang của app; số việc hôm nay cạnh mục sidebar | Cửa sổ nổi trên desktop (user chốt) |
| Nhắc | – | Nhắc hạn | App điện thoại |

## 8. Giả định rủi ro và cách kiểm

| # | Giả định | Rủi ro | Kiểm rẻ nhất, trước khi viết code |
|---|---|---|---|
| G1 | Công cụ có sẵn không đủ | Trung bình: phần issue thì To Do không có, phần còn lại thì có | Dùng thử To Do 5 ngày: **đã đề xuất, chưa có phản hồi**. Không chặn |
| G2 | User chịu ghi vào app thay vì sổ giấy | **Cao nhất** | 5 ngày làm việc: mỗi lần ghi vào sổ, đánh dấu lúc đó có đang ngồi máy không. Phần lớn là không thì app khó thay sổ |
| G3 | ~~Phần lớn việc chưa có ticket~~ | **Bác bỏ với nhóm coding** (user: 100% ở issue GitHub); đúng với việc ngoài coding | – |
| G4 | Phương pháp 5.4 hợp cách làm việc | Thấp hơn: user đồng ý, chưa dùng thật | Chọn 3 việc trong sổ theo 5.4 một sáng, cuối ngày so với việc đã làm |
| G5 | Việc tới dưới dạng đoạn văn đủ thường để cần AI | Trung bình | Đếm trong 5 ngày của G2 |
| G6 | ~~"Neo" là bảng trong trang~~ | **Đã xác nhận** | – |
| G7 | Member cũng muốn | Thấp ở bản đầu | Hỏi 1–2 member khi hỏi phản hồi chung |
| G8 | Việc coding của user = issue **đang assign cho user** trên board **app đang theo dõi** | **Cao**, khuyến nghị 12.5 dựa vào nó | Câu hỏi 1 |
| G9 | Số issue đang assign đủ ít để nhìn được trong một sticky | Trung bình | Lệnh `github-check --relevance` in `mineOpen` theo board (chỉ là số, `docs/spikes/ghes-assignee-login.md`) |
| G10 | Bảng nhiều tầng, vị trí tự do và dây nối vẫn dễ nhìn | **Cao**: user từng chê bảng rối; sticky dài ra có thể che nhau | Trước khi code 159: bản kéo thử với cây "Setup mac", có và không có dây. Rối thì bỏ 160 |

**Cần kiểm chứng thêm:** Microsoft To Do có xem nhiều danh sách cùng lúc không; công ty cho dùng tool todo nào; LiteLLM có lưu nội dung không và model trỏ tới nhà cung cấp nào; đọc bài gốc [15], [16], [17].

## 9. Ràng buộc và quan hệ với cái đã có

- **Server là laptop Windows của admin** (`docs/product/epics/platform.md`): tắt máy là không xem được bảng. Chấp nhận được với admin, là điểm trừ với member.
- **Dữ liệu:** tên task có thể chứa thông tin công ty, nằm trong `app.db` và bản sao lưu; người giữ máy server đọc được. Phải nói rõ trước khi cấp cho member.
- **Dùng lại:** shell và registry tool (ADR-0017), người xem theo phiên, cấp tool `scope: "none"` như worklog, SQLite và migration (ADR-0008), huy hiệu sidebar.
- **Màu:** `apps/app/web/src/styles/tokens.json` chưa có bảng màu cho sticky; các màu hiện có đều đã mang nghĩa (trạng thái, chàm, son). Cần thêm token cho cả theme sáng lẫn tối, đủ tương phản, và luôn kèm tên chủ đề. Quy tắc hiện hành "phân tách bằng viền, không đổ bóng" (`docs/architecture/design-tokens.md`) trái với kiểu giấy nhớ có bóng: designer cần quyết.
- **Kéo thả:** tự viết, không thêm thư viện (replan 2026-12-23, `solution-advisor`); luôn có cách khác bằng bàn phím.
- **Không import chéo tool** (ADR-0028): nối với translator qua port do Todo khai, lắp ở composition root; chi tiết ở 12.2.
- **Đề xuất thuật ngữ** (chưa thêm vào `docs/domain/ubiquitous-language.md`): Chủ đề (hiện thành sticky), Việc (task con), Quan trọng, Hạn, Hôm nay. Tránh "Ghim": đã dùng cho Inbox (111).

## 10. Phản biện

1. **Sổ giấy có thể vẫn thắng.** Giấy không cần mở trang, không cần máy server bật. Tool chỉ thắng khi ghi nhanh gần bằng giấy **và** làm được điều giấy không làm được (issue tự hiện, tự xong). Phần còn lại vẫn trùng Microsoft To Do.
2. **Nguy cơ thành chỗ nhập thứ ba** sau sổ giấy và GitHub. Issue phải là **tham chiếu**, không phải bản chép. Gõ tay chỉ dành cho việc chưa có nhà.
3. **UI đẹp không giữ người dùng.** Hào hứng tuần đầu không phải bằng chứng; mục 4 đo 3 tuần.
4. **Bảng dễ thành nghĩa địa.** Nhiều sticky nhiều task thì hết bao quát. Dải Hôm nay trả lời được V2 kể cả khi bảng đầy; dọn tồn để sau, bằng quy tắc.
5. **Cờ Quan trọng dễ lạm phát.** Theo dõi tỉ lệ, xem bảng "khi nào đổi".
6. **AI nhập nhanh làm việc thêm vào dễ hơn việc bỏ ra.** Bảng có thể phình nhanh hơn. Thêm lý do để làm sau khi bảng cơ bản được dùng thật.
7. **Giành chỗ trong lộ trình.** Sổ story còn việc đã lên kế hoạch cho hai tool đang chạy. Tool này nên nhỏ tới mức không đẩy lùi chúng đáng kể.

**Lát đầu nhỏ nhất đáng dùng thử:** bảng chủ đề + ghi nhanh + dải Hôm nay, chưa có cờ, hạn, gợi ý. Đủ để kiểm G2, nhưng chưa đủ thay sổ vì thiếu việc coding.

## 11. Câu hỏi mở

Bốn câu của lượt discovery đã trả lời (Nhật ký). Ba câu dưới đây **chưa có câu trả lời**; lộ trình coi đề xuất là giả định A1–A3, riêng câu 2 thì chưa làm nút "Xong phần tôi":

1. **Issue coding của bạn có được assign cho bạn, và nằm trên board app đang theo dõi không?** Đề xuất: giả sử có cả hai. *Hệ quả:* nếu thường không assign hoặc nằm ngoài board thì hướng 3 gần như trống, phải chuyển sang hướng 2 và chấp nhận thêm tay từng issue.
2. **Với bạn, một việc coding "xong" là khi nào: issue đóng (hoặc sang cột đóng trên board), hay sớm hơn, như khi gửi PR?** Đề xuất: issue đóng thì tự xong, kèm nút "Xong phần tôi" cho trường hợp sớm hơn. *Hệ quả:* nếu luôn chỉ là issue đóng thì bỏ nút đó, bảng chỉ hiện trạng thái và đơn giản hơn nhiều.
3. **Trong số việc đang ôm, khoảng bao nhiêu phần là ngoài coding?** Đề xuất: giả sử đáng kể, làm tool riêng. *Hệ quả:* nếu chỉ vài việc mỗi tuần thì hướng nhỏ ở 12.6 hợp lý hơn.

## 12. Phương án: việc coding vào bảng bằng cách nào

### 12.1 Điểm chung của mọi hướng

Việc ngoài coding nhập tay (gõ tên, Enter), bảng sticky, dải Hôm nay theo 5.4. Todo không ghi gì lên GitHub.

### 12.2 Dữ liệu và ràng buộc đang có (đã đối chiếu code)

| Câu hỏi | Thực tế | Bằng chứng |
|---|---|---|
| Biết issue nào assign cho tôi không? | Có, cho **mọi** issue trong lần quét board, kể cả issue chưa tải nội dung. Tối đa 20 người mỗi issue. Quét mặc định 5 phút một lần | ADR-0050 QĐ 1; `apps/app/src/shared/infrastructure/sqlite/migrations/0032-relevant-to-me.sql`; `apps/app/src/shared/infrastructure/app-config.ts` |
| Theo từng người không? | Có, khi GitHub login của tài khoản đã khớp. Chưa khớp thì không biết | ADR-0049, ADR-0050; `apps/app/src/shared/github-identity.ts` |
| Quan tâm? | Có, theo người, nhưng **tự bật** khi có người `@` tôi hoặc tôi từng comment. Nghĩa là "nên đọc", không phải "phải làm" | ADR-0050 QĐ 5, Bổ sung (106) |
| Ghim? | Có, theo người, chỉ là một dấu trên issue. Không thứ tự tự chọn, không hạn | `apps/app/src/shared/infrastructure/sqlite/migrations/0034-issue-inbox-pin.sql` |
| Tiêu đề, số, link? | Có cho mọi issue trên board (thẻ issue); bản dịch tiêu đề có khi đã dịch | ADR-0022; `apps/app/src/tools/translator/queries/backlog.ts` |
| Issue đóng? | Có: đóng trên GitHub, hoặc ở cột mà board coi là đóng; phải đóng trên mọi board đang theo dõi. **Không có sự kiện "issue đóng"**, chỉ đọc được trạng thái | ADR-0021; `apps/app/src/tools/translator/shared/events/tracking-events.ts` |
| Issue ngoài board? | Không có trong app; mở bằng URL cũng bị từ chối | `apps/app/src/tools/translator/contexts/tracking/application/load-issue-on-demand.ts` |
| Issue rời board? | Hàng còn đó nhưng không cập nhật nữa | `docs/domain/bounded-contexts/tracking.md` |

Dữ liệu trên có trong code; **kết quả chạy trên máy công ty chưa được ghi lại** (`docs/spikes/ghes-assignee-login.md` còn "chờ user"), nên độ đúng trên board thật là điều cần kiểm.

**Luật giao tiếp:** `tools/<a>` không import `tools/<b>`, kiểm bằng test (L4, `apps/app/src/architecture.test.ts`); web cũng vậy (`apps/app/web/CLAUDE.md`). Đường hợp lệ: Todo khai port đọc của mình, composition root lắp bằng một truy vấn đọc của translator, trả kiểu của Todo. Mẫu này đã dùng giữa nền tảng và tool, **chưa có tiền lệ giữa hai tool**, nên cần một ADR. Đọc lúc mở trang thì không cần sự kiện, tránh được món nợ về kiểu sự kiện chung đã ghi ở ADR-0028.

### 12.3 Ba hướng

**Hướng 1. Chỉ nhập tay.** Dán URL issue thì thành việc có link, không biết gì thêm về issue.

**Hướng 2. Tự chọn từng issue.** Nút "Thêm vào Todo" ở issue, hoặc dán URL; bảng giữ liên kết, hiện tiêu đề và trạng thái sống.

**Hướng 3. Sticky issue tự đầy.** Một sticky đặc biệt hiện mọi issue **đang mở, đang assign cho tôi**, trên mọi board tôi được xem. Không chép: danh sách đọc từ translator mỗi lần mở. Todo chỉ lưu phần của riêng user cho issue nào được chạm tới: cờ, hạn, chỗ trong Hôm nay.

| | 1. Nhập tay | 2. Tự chọn | 3. Tự đầy |
|---|---|---|---|
| Giá trị sớm | Nhanh nhất, nhưng chỉ cho việc ngoài coding | Khi user đã chọn vài issue | Ngay lần mở đầu: bảng đã có việc |
| Công mỗi issue | Chép tay: đúng việc user đang phải làm với sổ | Một lần bấm, và phải nhớ bấm | Không |
| Rủi ro chính | Chép đôi, tiêu đề và trạng thái cũ dần; phần coding bị bỏ | Quên thêm thì bảng thiếu mà không ai biết, hỏng "bao quát" | Assign không đúng thực tế (G8) hoặc quá nhiều (G9) thì sticky sai hoặc ngập |
| Chi phí tương đối | Thấp | Trung bình đến cao: đọc translator **cộng** nút nằm trong giao diện translator, tức nối hai tool cả ở web | Trung bình: đọc translator, một chiều, không sửa màn translator |
| Khó đảo ngược | Bản chép tay đã gõ, sau khó ghép lại với issue thật | Danh sách user tự chọn là dữ liệu phải giữ mãi; hợp đồng hai tool ở cả server và web | Ít: tắt sticky thì chỉ mất cờ, hạn. Hợp đồng đọc giữa hai tool |

### 12.4 Các trường hợp khó (áp cho hướng 2 và 3)

| Tình huống | Đề xuất |
|---|---|
| Issue đóng | Tự chuyển sang "đã xong"; đang ở Hôm nay thì hiện đã xong tới hết ngày. Mở lại thì quay lại bảng |
| Làm xong phần mình, issue còn mở | Bản đầu: chỉ bỏ khỏi Hôm nay được, dòng vẫn ở sticky. Nút "Xong phần tôi" để sau, kéo lên nếu giả định 2 sai |
| Bị bỏ assign | Rời sticky. Nếu đang ở Hôm nay hoặc có cờ/hạn thì ở lại, ghi "không còn assign cho bạn", để user tự bỏ. Không biến mất lặng lẽ |
| Issue rời board | Không coi là xong. Ghi "không còn trên board, trạng thái có thể cũ" |
| Board bị gỡ | Issue bị xoá khỏi app (ADR-0056). Todo chỉ giữ ID nên phải **không** đặt khoá ngoại tới bảng issue, nếu không việc gỡ board sẽ lỗi. Việc ở Hôm nay hiện "issue không còn trong app". Thêm lại board thì khớp lại theo ID |
| Mất quyền xem board | Kiểm phạm vi mỗi lần đọc; issue ngoài phạm vi không trả tiêu đề. Đây là lý do không chép tiêu đề vào Todo |
| Không được cấp translator | Không có sticky issue; phần còn lại dùng bình thường |
| Chưa khớp GitHub login | Sticky issue nói rõ lý do, dẫn tới trang Tài khoản. **Không** hiện tất cả như chuông đang làm, vì đây là danh sách việc của mình |
| Issue ngoài board theo dõi | Dán URL thành việc thường có link; user tự đặt tên và tự tick. Hoặc thêm board đó vào app |
| Translator lỗi hoặc dữ liệu cũ | Bảng và việc gõ tay vẫn chạy; sticky issue ghi giờ quét gần nhất |

### 12.5 Đã chọn (GATE 2): hướng 3, chỉ lấy "đang assign", cộng dán URL của hướng 1

- **Chỉ assign, không lấy Quan tâm.** Quan tâm tự bật từ mention và comment; đưa vào là biến việc cần đọc thành việc cần làm. Issue muốn làm mà không được assign thì dán URL.
- **Một sticky cho mọi board**, mỗi dòng ghi tên board. User gọi đó là một chủ đề ("task coding").
- **Thứ tự cắt lát:** (a) bảng gõ tay + ghi nhanh + Hôm nay; (b) sticky issue; (c) cờ, hạn, gợi ý; rồi **dùng thật** theo mục 4; (d) nhập nhanh bằng AI. Đo M1 sau (b), không phải sau (a): thiếu việc coding thì Hôm nay chưa đúng với ngày làm việc của user. AI vẫn ở ngay sau bảng cơ bản như đã chốt; "bảng cơ bản" ở đây gồm (a) tới (c).
- **Để sau:** nút "Thêm vào Todo" của hướng 2, chỉ khi thấy user hay dán URL của issue đã có trong app.

**Khi nào đổi:** G8 sai thì sang hướng 2. `mineOpen` lên tới vài chục thì thêm lọc theo Status trên board (đã lưu, ADR-0058) trước khi hiện. Việc ngoài coding rất ít thì xem 12.6.

**ADR cần viết:** đọc dữ liệu giữa hai tool (port của tool đọc, lắp ở composition root, kiểm phạm vi ở phía translator, chỉ giữ ID, không khoá ngoại).

### 12.6 Trùng với Inbox tới đâu, và Todo có thật sự cần không

| | Inbox "Liên quan tới tôi" | "Đã ghim" | Todo |
|---|---|---|---|
| Trả lời | Có gì mới cần đọc? | Issue nào tôi đang theo sát? | Hôm nay làm gì, theo thứ tự nào? |
| Gồm | Assign **và** Quan tâm | Issue tự ghim | Issue assign + việc ngoài GitHub |
| Phạm vi | Một board đang xem; chỉ issue **đã tải nội dung** | Một board đang xem | Mọi board được xem, cả issue chưa tải nội dung |
| Sắp theo | Cập nhật gần nhất | Cập nhật gần nhất | User tự xếp |

Nguồn: `apps/app/src/tools/translator/queries/issue-list.ts` (chọn một project, `listLoadedIssues`, sắp theo `ghUpdatedAt`).

- **Trùng thật:** danh sách issue assign cho tôi giao với tab Liên quan. Ghim và "đưa vào Hôm nay" cũng gần nhau. Vì vậy Todo **không** làm lại đọc/chưa đọc, nội dung hay bản dịch; bấm issue thì sang trang issue của translator. Ghim không tự đưa vào Hôm nay.
- **Lỗ hổng thật của Inbox:** issue đã assign từ trước khi thêm board và chưa có hoạt động mới thì **không có trong Inbox**, vì app chưa tải nội dung. Đúng loại việc dễ bị quên.
- **Hướng nhỏ hơn, không làm tool mới:** thêm lọc "Assign cho tôi" vào Backlog, cạnh story 134 đã có trong `docs/product/roadmap.md`. Rẻ hơn nhiều và giải gần hết phần bao quát việc coding. Nhưng nó không có việc ngoài coding và không có Hôm nay. Chỉ nên chọn nếu câu 3 cho thấy việc ngoài coding không đáng kể.

**Kết luận:** Todo vẫn cần, vì hai thứ Inbox không có và không nên có: việc ngoài GitHub, và một thứ tự hôm nay xuyên cả hai loại.

## Nguồn

Mọi nguồn web dưới đây mới đọc qua **tóm tắt kết quả tìm kiếm** (2026-12-22), chưa mở được trang gốc.

1. [Microsoft: My Day and suggestions](https://support.microsoft.com/en-us/ToDo/my-day-and-suggestions)
2. [Microsoft Research: Helping Users with Urgent and Important Tasks](https://www.microsoft.com/en-us/research/?p=719803)
3. [Todoist: Set a priority](https://www.todoist.com/hc/en-us/articles/205873321-Priorities)
4. [Atlassian: Create boards, lists, and cards in Trello](https://community.atlassian.com/learning/lesson/create-boards-lists-and-cards-in-trello)
5. [Microsoft: Get started with Sticky Notes](https://support.microsoft.com/en-us/office/get-started-with-sticky-notes-86b36182-fdf5-4f9b-af7a-2846f83263f5)
6. [TechTarget: Eisenhower Matrix](https://www.techtarget.com/whatis/definition/Eisenhower-Matrix)
7. [University of St Andrews: MoSCoW prioritisation is on effort](https://digitalcommunications.wp.st-andrews.ac.uk/2016/08/05/moscow-prioritisation-is-on-effort/) (trích sổ tay DSDM)
8. [ClickUp: ABCDE Method](https://clickup.com/learn/topic/task-management/prioritization/abcde-method/) (nguồn thứ cấp)
9. [James Clear: The Ivy Lee Method](https://jamesclear.com/ivy-lee) (tác giả nói không lần ra nguồn gốc, dấu vết sớm nhất ông thấy là thập niên 1960)
10. [Todoist: 1-3-5 method](https://www.todoist.com/productivity-methods/1-3-5-method), [Fast Company](https://www.fastcompany.com/3007885/1-3-5-rule-more-doable-do-lists)
11. [Nghiên cứu WIP và lead time, ESEM 2018 (SINTEF)](https://www.sintef.no/en/publications/publication/1637884/)
12. [GTD: Choosing what to do](https://gettingthingsdone.com/2023/01/choosing-what-to-do/), [GTD: Priorities and GTD](https://gettingthingsdone.com/2018/03/priorities-and-gtd/)
13. [Intercom: RICE](https://www.intercom.com/blog/rice-prioritization)
14. [SAFe: WSJF](https://framework.scaledagile.com/wsjf/)
15. [Zhu, Yang, Hsee 2018, The Mere Urgency Effect, Journal of Consumer Research](https://academic.oup.com/jcr/advance-article/doi/10.1093/jcr/ucy030/4962206)
16. [Parke và cộng sự 2018, When Daily Planning Improves Employee Performance, Journal of Applied Psychology](https://lbsresearch.london.edu/id/eprint/894)
17. [Bellotti và cộng sự 2004, What a To-Do, CHI](https://hci.stanford.edu/seminar/abstracts/04-05/050415-bellotti.html)
18. [Plan-Then-Execute, CHI 2025](https://arxiv.org/abs/2502.01390) (tác vụ mô phỏng, không phải todo)
