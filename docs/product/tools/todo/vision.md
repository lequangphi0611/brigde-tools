# Vision — Todo (tool trong Bridge Tools)

- Trạng thái: draft (discovery, chờ user trả lời mục 11)
- Ngày: 2026-12-22
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028: `<tool>` = `todo` ở mọi nơi)
- Chưa có: phương án, lộ trình, story

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-22 | Yêu cầu gốc: tool todo dạng sticky ở màn hình tool, nhìn bao quát task của mình, sticky có màu khác nhau, UI hiện đại | user |
| 2026-12-22 | Một sticky là **một chủ đề** (vd. task coding, task common), bên trong có nhiều task con | user |
| 2026-12-22 | Đây là epic: phân tích business và phương pháp ưu tiên trước khi lên plan | user |
| 2026-12-22 | **Quy tắc code lo ưu tiên**, không dùng AI chấm hay xếp. **AI lo nhập nhanh**: văn bản tự do thành task. Nguyên văn: "Đồng ý, quy tắc lo ưu tiên, AI lo nhập nhanh" | user (qua orchestrator) |
| 2026-12-22 | Kèm theo, trong đề xuất mà user đáp "đồng ý": AI chỉ đề xuất, người dùng xác nhận trước khi lưu; tool dùng đủ khi không có AI; chỉ gửi khi người dùng bấm; nhập nhanh làm ngay sau khi bảng cơ bản chạy được, không ở lát đầu | user (qua orchestrator) |

**Chưa chốt:** phương pháp ưu tiên cụ thể (mục 5 là khuyến nghị); "neo" nghĩa là gì; các khả năng AI ngoài nhập nhanh.

---

## 1. Vấn đề

**Lời user (dữ kiện):** muốn nhìn bao quát task của mình, gom theo chủ đề, và có cách biết task nào cần ưu tiên.

Đó là hai việc khác nhau:

| # | Việc | Câu hỏi cần trả lời | Thứ giải được |
|---|---|---|---|
| V1 | Bao quát | "Tôi đang ôm những gì, ở mảng nào?" | Bảng sticky theo chủ đề |
| V2 | Ưu tiên | "Bây giờ làm gì?" | Một danh sách ngắn có thứ tự, xuyên qua mọi sticky |

Bảng sticky đẹp chỉ giải V1. Thiếu V2 thì bảng là chỗ chứa việc, vẫn phải đọc hết rồi tự nghĩ.

**Chưa biết:** user đang ghi task ở đâu, có bao nhiêu task đang mở, bao nhiêu việc trong đó đã có sẵn trên Jira hay GitHub, đã lỡ việc nào chưa (Câu hỏi 1 và 2).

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

**Kết luận: nên làm, nhưng nhỏ, và có điều kiện dừng.**

- Phần "chủ đề + hôm nay + sao + hạn" thì Microsoft To Do **đã có gần đủ**. Nếu chỉ cần vậy, nên dùng nó.
- Ba lý do hợp lệ để tự làm: (a) một màn thấy mọi chủ đề; (b) nằm cạnh translator và worklog, nơi user đã mở hằng ngày; (c) sau này nối được với issue, ticket, worklog mà không đưa dữ liệu sang dịch vụ todo bên ngoài. Hiện (a) là yêu cầu của user; (b) và (c) là giả định.
- Hướng "không làm": nếu dùng thử ở mục 8 cho thấy To Do đủ, dừng ở đây.

## 4. Mục tiêu đo được

Các ngưỡng là đề xuất, chưa có số nền. Đo bằng mốc thời gian sẵn có trong dữ liệu của tool (tạo, xong, đưa vào Hôm nay), chỉ đếm, không cần hệ thống analytics.

| # | Tín hiệu | Ngưỡng đề xuất | Cách đo rẻ |
|---|---|---|---|
| M1 | Còn được dùng | Có thao tác trong ít nhất 4/5 ngày làm việc, 3 tuần liền | Đếm ngày có task được tạo, xong hoặc chọn |
| M2 | Trả lời được "làm gì tiếp" | Ít nhất 3 ngày/tuần có chọn việc hôm nay, và xong ít nhất một việc đã chọn | Đếm |
| M3 | Việc quan trọng không bị việc gấp lấn | Mỗi tuần xong ít nhất một việc Quan trọng **không có hạn** | Đếm |
| M4 | Bao quát | User không lỡ việc nào vì "không thấy nó trên bảng" | Tự hỏi một câu mỗi cuối tuần |

M1 trượt sau 3 tuần thì dừng, không thêm tính năng để cứu.

## 5. Phương pháp ưu tiên

### 5.1 Hai chiều khác nhau

**Chủ đề** nói task thuộc mảng nào. **Ưu tiên** nói làm lúc nào. Ưu tiên nằm ở từng task con: "Task coding" có thể chứa cả việc gấp nhất lẫn việc để tháng sau. Vì vậy:

- Màu sticky **chỉ** mang nghĩa chủ đề. Không dùng đỏ/vàng/xanh để chỉ mức gấp, nếu không một màu mang hai nghĩa.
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

### 5.4 Khuyến nghị: "Top 3 hôm nay, có thứ tự", hai tín hiệu gợi ý

Kết hợp tối giản: danh sách ngắn có thứ tự (Ivy Lee, Top 3) + hai chiều của Eisenhower, nhưng không vẽ ma trận.

1. **Nhập:** mỗi task chỉ bắt buộc có tên. Hai thứ tuỳ chọn: cờ **Quan trọng** và **hạn**.
2. **"Gấp" không phải nhập:** suy từ hạn, nên không bao giờ cũ.
3. **Hôm nay:** người dùng tự chọn tối đa 3 việc từ mọi sticky và xếp thứ tự. Việc chưa xong đứng đầu là câu trả lời cho "làm gì tiếp".
4. **3 là giới hạn mềm:** thêm việc thứ tư thì nhắc, không chặn. Việc vặt cứ tick thẳng trong sticky, không cần vào Hôm nay.
5. **Gợi ý bằng hai nhóm tách riêng, không trộn thành một điểm:** "Sắp tới hạn" (quá hạn lên đầu) và "Quan trọng, chưa có hạn" (để lâu nhất lên đầu). Mỗi gợi ý kèm lý do đọc được ("quá hạn 2 ngày", "quan trọng, đã 12 ngày"). Trộn thành một danh sách theo hạn thì nhóm thứ hai luôn chìm, đúng cái bẫy ở [15].
6. **Sang ngày mới:** Hôm nay trống lại; việc chưa xong hiện đầu gợi ý, không tự nhảy vào. Phải chọn lại thì danh sách không thành đống tồn.

Khác với hướng nghiêng của orchestrator (Top 3 + Quan trọng + hạn) ở ba điểm: có **thứ tự**, giới hạn **mềm**, gợi ý **hai nhóm** thay vì một.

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
| Sticky | Chủ đề có tên và màu từ bảng màu cố định; tạo, sửa, xoá, đổi thứ tự; mọi sticky trên một màn | Thu gọn, lưu trữ, tìm | Kéo tự do theo toạ độ, xoay, chồng lên nhau |
| Task con | Tên; tuỳ chọn Quan trọng và hạn; xong/chưa; chuyển sticky; dán nhiều dòng thành nhiều task | Ghi chú, link, việc lặp lại | Task con nhiều tầng, phụ thuộc giữa task, Gantt |
| Ưu tiên | Dải Hôm nay có thứ tự, giới hạn mềm 3; hai nhóm gợi ý bằng quy tắc | Xem theo ma trận; "đang làm" | Chấm điểm; AI xếp ưu tiên |
| AI | – | **Đầu tiên sau MVP: nhập nhanh**. Rồi mới xét chia nhỏ, dọn tồn (chưa hứa) | Gọi nền; tự lưu không hỏi |
| Nguồn việc | Nhập tay | Đưa một issue/ticket vào bảng; chép việc đã xong sang worklog | Đồng bộ hai chiều với Jira/GitHub |
| Người dùng | Dữ liệu riêng từng người; mở cho admin trước | Cấp cho member | Giao việc cho nhau, bảng chung nhóm |
| Nơi hiện | Trang của tool trong shell | Số việc hôm nay cạnh mục sidebar | Cửa sổ nổi trên desktop (trừ khi Câu hỏi 3 trả lời khác) |
| Nhắc | – | Nhắc hạn | App điện thoại |

## 8. Giả định rủi ro và cách kiểm

| # | Giả định | Rủi ro | Kiểm rẻ nhất, trước khi viết code |
|---|---|---|---|
| G1 | Công cụ có sẵn không đủ | **Cao** | Dùng Microsoft To Do (nếu công ty cho phép) 5 ngày: hai danh sách "Task coding", "Task common", dùng My Day và sao. Ghi lại lúc thấy thiếu gì |
| G2 | User chịu cập nhật bảng mỗi ngày | **Cao** | Cùng 5 ngày đó: đếm ngày có mở và có chọn việc. Bỏ sau 2 ngày thì tool mới cũng khó khác |
| G3 | Phần lớn việc chưa có ở Jira/GitHub nên nhập tay không trùng | **Cao** | Liệt kê việc đang mở một lần, đếm bao nhiêu đã có ticket. Quá nửa thì nguồn việc phải lên trước. Chỉ báo con số, không gửi tên việc |
| G4 | Top 3 + hai tín hiệu hợp cách làm việc của user | Trung bình | Lấy danh sách ở G3, chọn 3 việc theo 5.4, so với việc thật sự làm hôm đó |
| G5 | Việc tới dưới dạng đoạn văn đủ thường để cần AI | Trung bình | Đếm trong 5 ngày: bao nhiêu việc đến từ chat, mail, họp |
| G6 | "Neo" là bảng trong trang | **Cao**, đổi hẳn sản phẩm | Câu hỏi 3 |
| G7 | Member cũng muốn | Thấp ở bản đầu | Hỏi 1–2 member khi hỏi phản hồi chung |

**Cần kiểm chứng thêm:** Microsoft To Do có xem nhiều danh sách cùng lúc không; công ty cho dùng tool todo nào; LiteLLM có lưu nội dung không và model trỏ tới nhà cung cấp nào; đọc bài gốc [15], [16], [17].

## 9. Ràng buộc và quan hệ với cái đã có

- **Server là laptop Windows của admin** (`docs/product/epics/platform.md`): tắt máy là không xem được bảng. Chấp nhận được với admin, là điểm trừ với member.
- **Dữ liệu:** tên task có thể chứa thông tin công ty, nằm trong `app.db` và bản sao lưu; người giữ máy server đọc được. Phải nói rõ trước khi cấp cho member.
- **Dùng lại:** shell và registry tool (ADR-0017), người xem theo phiên, cấp tool `scope: "none"` như worklog, SQLite và migration (ADR-0008), huy hiệu sidebar.
- **Màu:** `apps/app/web/src/styles/tokens.json` chưa có bảng màu cho sticky; các màu hiện có đều đã mang nghĩa (trạng thái, chàm, son). Cần thêm token cho cả theme sáng lẫn tối, đủ tương phản, và luôn kèm tên chủ đề. Quy tắc hiện hành "phân tách bằng viền, không đổ bóng" (`docs/architecture/design-tokens.md`) trái với kiểu giấy nhớ có bóng: designer cần quyết.
- **Kéo thả:** app chưa có thư viện kéo thả. Nếu có kéo thả vẫn phải có cách khác bằng bàn phím.
- **Không import chéo tool:** nối với translator hay worklog phải qua ID hoặc sự kiện (ADR-0028).
- **Đề xuất thuật ngữ** (chưa thêm vào `docs/domain/ubiquitous-language.md`): Chủ đề (hiện thành sticky), Việc (task con), Quan trọng, Hạn, Hôm nay. Tránh "Ghim": đã dùng cho Inbox (111).

## 10. Phản biện

1. **Trùng Microsoft To Do.** Mục 5.4 gần với My Day + sao + hạn. Khác biệt của MVP chỉ là bảng nhiều chủ đề trên một màn. Nếu đó không phải điều user thiếu, đây là làm lại thứ đã có.
2. **Nguy cơ thành chỗ nhập thứ ba** sau Jira và GitHub. Đề xuất: bảng chỉ chứa việc **chưa có nhà** hoặc bước nhỏ của riêng mình, không chép lại ticket.
3. **UI đẹp không giữ người dùng.** Hào hứng tuần đầu không phải bằng chứng; mục 4 đo 3 tuần.
4. **Bảng dễ thành nghĩa địa.** Nhiều sticky nhiều task thì hết bao quát. Dải Hôm nay trả lời được V2 kể cả khi bảng đầy; dọn tồn để sau, bằng quy tắc.
5. **Cờ Quan trọng dễ lạm phát.** Theo dõi tỉ lệ, xem bảng "khi nào đổi".
6. **AI nhập nhanh làm việc thêm vào dễ hơn việc bỏ ra.** Bảng có thể phình nhanh hơn. Thêm lý do để làm sau khi bảng cơ bản được dùng thật.
7. **Giành chỗ trong lộ trình.** Sổ story còn việc đã lên kế hoạch cho hai tool đang chạy. Tool này nên nhỏ tới mức không đẩy lùi chúng đáng kể.

**Hướng nhỏ hơn đạt phần lớn mục tiêu:** chỉ bảng chủ đề + dải Hôm nay, chưa có cờ, hạn, gợi ý. Đủ để kiểm G2; đổi lại chưa trả lời được câu hỏi về ưu tiên.

## 11. Câu hỏi mở

1. **Bạn đang ghi task ở đâu, và Microsoft To Do (My Day + sao) thiếu gì với bạn?** Đề xuất: thử 5 ngày theo mục 8 trong lúc bàn phương án. *Hệ quả:* nếu nó đủ thì dừng, không làm tool.
2. **Khoảng bao nhiêu phần việc của bạn đã có ticket Jira hoặc issue GitHub?** Đề xuất: giả sử dưới một nửa, bản đầu nhập tay. *Hệ quả:* quá nửa thì đưa ticket/issue vào bảng phải lên MVP, tốn hơn và chạm hai tool kia.
3. **"Neo" là bảng cố định trong trang của tool, hay giấy nhớ nổi trên desktop Windows?** Đề xuất: bảng trong trang. *Hệ quả:* nổi trên desktop cần một ứng dụng riêng cài trên từng máy, là sản phẩm khác.
4. **Bạn chọn cách ưu tiên ở mục 5.4 chứ?** (Top 3 có thứ tự, giới hạn mềm; cờ Quan trọng và hạn tuỳ chọn; gợi ý hai nhóm.) Đề xuất: đồng ý. *Hệ quả:* quyết định mỗi task có trường gì và màn chính trông ra sao. Nếu gần như mọi việc của bạn đều có hạn thật thì chỉ xếp theo hạn là đủ.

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
