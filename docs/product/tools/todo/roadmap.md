# Lộ trình — Todo

- Trạng thái: approved (GATE 3, 2026-12-22)
- Ngày: 2026-12-22
- Vision, phạm vi, phương án: [vision.md](vision.md) (GATE 2: hướng 3, sticky issue tự đầy)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-22 | GATE 2: chọn hướng 3, nguyên văn: "Đồng ý sticky tự đầy, chia story đi" | user (qua orchestrator) |
| 2026-12-22 | Thứ tự trong hướng đã trình: bảng gõ tay + Hôm nay → sticky issue → cờ, hạn, gợi ý → dùng thật → AI nhập nhanh | nằm trong hướng user đồng ý |
| 2026-12-22 | GATE 3: duyệt lộ trình 145–153. Nguyên văn: "tôi duyệt lộ trình này, chạy bước tạo campaign và roadmap luôn, không đi vào làm feature ngay". Sau đó cho phép re-lock e2e 088 ở story 145. A1–A3 chưa trả lời, vẫn là giả định | user |
| 2026-12-22 | Phần kỹ thuật ở mục "Quyết định kỹ thuật đi kèm", cổng `mineOpen` trước story 148, các việc hoãn | orchestrator (theo `solution-advisor`) |
| 2026-12-23 | Replan: thêm M1b (157–160, sticky con, vị trí tự do, dây nối), đi trước 148. User: "Duyệt 4 story và cả ba khuyến nghị" (merge phần đã xong trước; việc còn việc con thì chưa tick được; sửa danh sách "Hôm qua còn…") | user |
| 2026-12-24 | Tách 150: 150a (việc gõ tay) làm ngay sau bugfix 161, không chờ K1; 150b (issue) làm sau 149. Gác 160 (dây nối), có thể không làm | user |
| 2026-12-24 | Hai luật "chưa tick được" và "các tầng trên mở lại" chuyển từ 158 sang 157: thiếu chúng thì 157 ghi dữ liệu trái luật của 158 | orchestrator (theo `analyst`, `solution-advisor`) |
| 2026-12-26 | Thêm M3b (194–196: ngày mai, "Đang làm", số việc ở sidebar), kéo "đang làm" và "số việc cạnh sidebar" lên trước K2. Chốt: số ở sidebar là việc **chưa xong của Hôm nay**; được **nhiều việc "Đang làm"** cùng lúc; "ngày mai" là **ngày làm việc kế tiếp** (bỏ thứ Bảy, Chủ nhật, chưa tính ngày lễ) | user |

**Giả định, user chưa trả lời** (làm theo đề xuất, sai thì đổi như cột phải):

| # | Giả định | Nếu sai |
|---|---|---|
| A1 | Issue coding được assign cho user và nằm trên board app theo dõi | 148 về hướng tự chọn từng issue: `/roadmap replan` trước khi viết spec 148 |
| A2 | "Xong" = issue đóng (kể cả ở cột mà board coi là đóng). **Chưa** làm nút "Xong phần tôi" | Thêm một story S sau 149 |
| A3 | Việc ngoài coding đủ nhiều để đáng có tool | Dừng sau M1, thay bằng bộ lọc "Assign cho tôi" ở Backlog (cạnh story 134) |

## Nguyên tắc sắp xếp

1. **Rủi ro lớn nhất là thói quen, không phải kỹ thuật:** user có bỏ sổ giấy không (G2). Chỉ kiểm được bằng thứ dùng được, nên bảng gõ tay đi trước.
2. **Rủi ro dữ liệu có cổng riêng:** kiểm A1 và số issue bằng một lệnh có sẵn (cổng K1), chạy song song M1, không tốn story.
3. **Mỗi story là một lát thấy được trên màn**, cỡ S (khoảng nửa ngày) hoặc M (khoảng một ngày). Không có L. Ngoại lệ duy nhất không có màn: 152.
4. **AI sau cùng:** chỉ làm khi bảng đã được dùng thật.

Không ghi ngày. Tool chưa có Workflow log nên không có số liệu tốc độ riêng.

## Đường găng

```
M1:  145 (khung tool, sticky, ghi nhanh) ─▶ 147 (Hôm nay) ─────────┐
        └─▶ 146 (sửa, sắp xếp, dán nhiều dòng)                      │
K1:  [cổng dữ liệu: mineOpen + A1, user chạy] ──────────────────────┤
M2:                                      148 (sticky issue) ◀── 145 + K1
                                            └─▶ 149 (issue vào Hôm nay) ◀── 147
M3:                                                └─▶ 150 (cờ, hạn) ─▶ 151 (gợi ý) ─▶ 152 (lệnh số đo) ═▶ [cổng dùng thật K2]
M4:                                                                                        K2 đạt ─▶ 153 (nhập nhanh bằng AI)
```

- **Đường găng:** 145 → 147 → 149 → 150 → 151 → K2 → 153, với 148 (chờ 145 và K1) phải xong trước 149.
- 146 song song với 147; 148 có thể song song với 147 khi K1 xong. 152 chỉ cần 149 và 150, làm song song 151 được.
- Chạy một người thì theo số: 145, 146, 147, 148, 149, 150, 151, 152, 153. Từ 2026-12-24: 150a chạy trước 148; các chỗ ghi "150" ở mục này là 150b.

---

## M1 — Bảng gõ tay thay được trang sổ

**Mục tiêu:** user ghi việc ngoài coding nhanh gần bằng giấy và biết hôm nay làm gì trước.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 145 ✅ | **Khung tool `todo` và bảng sticky đầu tiên:** đăng ký tool ở web và backend, khai cấp được cho member nhưng chưa cấp cho ai; trang bảng riêng từng người; tạo sticky (tên + màu); **ghi nhanh**: gõ tên, Enter, con trỏ ở lại ô để ghi tiếp, không hộp thoại; tick xong / bỏ tick; lần đầu mở có lời dẫn. **Gồm token màu sticky** cho theme sáng và tối (thêm ở `tokens.json` và bản Design System, đủ tương phản, không trùng nghĩa màu trạng thái) và quyết định kiểu dáng giấy nhớ so với quy tắc "không đổ bóng". Lưu sẵn thời điểm tạo và xong. Tạo hướng dẫn tool | `todo` (context mới, tên chốt ở spec) + shell | có, cần bước design | M | – |
| 146 ✅ | **Sửa và sắp xếp bảng** (hai lát, user duyệt 2026-12-23: 146a sửa, xoá, hoàn tác, gập, dùng thật từ đây; 146b sắp xếp, chuyển, dán, link)**:** đổi tên/màu sticky, sửa tên việc, xoá (có đường quay lại), chuyển việc sang sticky khác, đổi thứ tự sticky và việc bằng nút lên/xuống; việc đã xong gập lại; **dán nhiều dòng** thành nhiều việc; việc có URL thì hiện link bấm được | `todo` | có | M | 145 |
| 147 ✅ | **Dải Hôm nay:** đưa việc từ mọi sticky vào, xếp thứ tự bằng nút lên/xuống, bỏ ra; việc thứ tư trở đi chỉ nhắc; mỗi mục mang màu và tên chủ đề, trong sticky có dấu thứ tự; sang ngày mới (giờ VN) dải trống, việc hôm trước chưa xong hiện để chọn lại bằng một lần bấm. Mục Hôm nay lưu dạng tham chiếu và theo ngày (mục "Quyết định kỹ thuật"); đưa phần ngày giờ VN của worklog xuống `shared/`, không đổi hành vi worklog | `todo`, `shared` | có | M | 145 |

**Xong khi:**
- Mở trang đang trống tới việc đầu tiên được ghi mà không cần hướng dẫn; ghi 5 việc liên tiếp không rời bàn phím.
- Việc của người này không người khác thấy.
- Qua nửa đêm giờ VN, dải Hôm nay trống và việc chưa xong không mất.
- Nhìn được chủ đề của mỗi việc mà không cần phân biệt màu.

**Kiểm nhanh (không phải cổng, không chờ):** user chép việc ngoài coding trong sổ vào bảng và dùng vài ngày. Bấm giờ 5 lần ghi (M5, khoảng 5 giây). Ghi chậm rõ rệt thì sửa trước khi sang M3.

## M1b — Việc nhiều tầng, bảng tự do (replan 2026-12-23)

**Mục tiêu:** chia một việc lớn thành nhiều tầng và đặt nó ở chỗ dễ thấy. Ví dụ của user: setup mac → cài môi trường dự án → cài docker, chạy make verify.

**Thứ tự:** 157 → 158 → 159 → 160 → 148. K1 xong sớm thì chèn 148, 149 ngay sau 158.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 157 ✅ | **Mở một việc thành sticky con**, không giới hạn tầng; sticky con ghi "Từ: …" và bấm về được, việc gốc hiện tiến độ "2/5"; việc còn việc con mở thì chưa tick được; mở lại một việc thì các tầng trên mở lại; xoá, hoàn tác, chuyển việc trong cây không mất việc và không tạo vòng; bảng vẫn là lưới | `todo` | có | M, sát trần | 146, 147, ADR-0063 |
| 158 ✅ | **Đóng sticky con:** xong hết việc con thì có nút đóng, việc gốc xong theo, mỗi lần một tầng; sticky con đã đóng thì ẩn, bỏ tick việc gốc là hiện lại | `todo` | có | M | 157 |
| 159 ✅ | **Kéo sticky tới vị trí bất kỳ**, tải lại vẫn ở đó; làm được bằng bàn phím; có nút xếp gọn về lưới; dưới 900px về lưới như cũ (hai cột, từ khoảng 640px trở xuống một cột; user chốt 2026-12-24), vị trí đã lưu không mất | `todo` | có | M | 146, bản kéo thử, ADR-0064 |
| 160 | **Dây nối** từ việc gốc tới sticky con, đi theo khi kéo hoặc cuộn | `todo` | có | S–M | 157, 159 |

**Xong khi:** cây "setup mac" ba tầng làm được từ đầu tới cuối; nhìn bảng biết việc kế tiếp; quan hệ đọc được cả khi không có dây.

**Điều kiện dừng:** bản kéo thử có dây mà rối thì bỏ 160; 157 vượt M sau khi cắt, hoặc phải đổi e2e đã khoá thì hỏi user; dùng thật sau 158 mà không chia tầng việc nào thì xem lại 159, 160.

**Ghi cho analyst** (đề xuất của `solution-advisor` và `strategist`, chốt ở spec và ADR):
- Liên kết gốc nằm trên `todo_sticky`, cột `parent_task_id`; domain và API dùng `{ kind, id }` như Hôm nay. Mỗi việc tối đa một sticky con chưa xoá. Issue làm việc gốc thì quyết khi làm; đóng sticky con không đóng issue trên GitHub.
- Tên lấy từ việc gốc, màu lấy từ chủ đề, không chép (tên việc tới 200 ký tự và được trùng; tên sticky 40, không trùng).
- Trạng thái đóng suy từ việc gốc đã xong, không lưu riêng. Mở lại lan lên trong cùng transaction. Sticky đã đóng thì ẩn: lối mở lại chính là bỏ tick việc gốc.
- Chống vòng bằng đi ngược từ sticky đích lên gốc. Hoàn tác không tạo được vòng vì chỉ chuyển được tới sticky còn trên bảng (ADR-0063). Không phát hành 157 khi thiếu phần này.
- Trần 20 sticky (e2e 145 AC-10) chỉ đếm sticky chủ đề.
- 159: toạ độ px trong DB; bảng chưa kéo lần nào vẫn là lưới, để e2e 146b AC-19 giữ nguyên; tự viết bằng Pointer Events và SVG; dưới 900px hiện danh sách. Nút "Lên trước", "Xuống sau" của sticky chỉ còn ở lưới và màn hẹp.
- Chữ "Đóng" đang dùng cho nút tắt thông báo và cho issue: designer chọn nhãn không nhầm.
- Ảnh hưởng story sau: 148 sticky issue cũng phải kéo được (thay ghi chú "ghim cố định" ở spec 146); 151 không gợi ý cả việc gốc lẫn việc con; 152 đếm riêng việc gốc xong do đóng sticky.

**Hoãn tới sau K2:** tách issue thành sticky con, gập cả nhánh, tự xếp cây, kéo việc giữa các sticky, nối tay hai sticky, phóng to thu nhỏ.

## K1 — Cổng dữ liệu, trước story 148

User làm trên máy công ty, song song M1. Chỉ gõ lại mã và số, ghi vào `docs/spikes/ghes-assignee-login.md` (đang chờ kết quả):

1. Với **từng** board đang theo dõi: `pnpm -s github-check --owner <org> --number <n> --days <d> --relevance`, lấy `mineOpen` (issue đang mở có mình trong assignee) và dòng `LOGIN`. Cách chạy: `docs/spikes/diagnose.md`.
2. Đếm tay issue mình đang thật sự làm; bao nhiêu trong đó được assign cho mình và nằm trên board đã theo dõi (A1).
3. Kiểm GitHub login ở trang Tài khoản đã khớp.
4. Trên project cá nhân: archive một item, chờ một vòng quét, xem issue còn ở Backlog không. Repo chưa ghi nhận item đã archive có nằm trong lần quét không.

| Kết quả | Làm gì |
|---|---|
| A1 đúng, tổng `mineOpen` nhỏ (dưới khoảng 20, ngưỡng đề xuất) | Làm 148 như dưới |
| Tổng `mineOpen` vài chục | Thêm lọc theo Status trên board vào sticky **trước** khi cho dùng; vượt cỡ M thì tách 148b. `mineOpen` tính cả issue ở cột coi là đóng, nên số thật có thể nhỏ hơn |
| Phần lớn issue đang làm không assign hoặc ngoài board | Không làm 148. `/roadmap replan` sang hướng tự chọn issue |
| Login chưa khớp | Sửa login trước, chạy lại |
| Item đã archive vẫn còn trong lần quét | Ghi vào spec 148 cách phân biệt, vì sticky có thể hiện việc đã cất |

## M2 — Việc coding tự có trên bảng

**Mục tiêu:** không gõ lại issue nào mà vẫn thấy và xếp được cùng việc khác.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 148 | **Sticky "issue của tôi":** một sticky chỉ đọc, hiện issue đang mở và đang assign cho tôi trên mọi board tôi được xem (không gồm Quan tâm); mỗi dòng có số, tiêu đề (bản dịch nếu có), tên board; bấm thì sang trang issue của app, issue **chưa tải nội dung thì mở GitHub**. Có trần số dòng + "còn N issue", giờ quét gần nhất. Trạng thái nói rõ lý do khi chưa khớp GitHub login, không được cấp translator, chưa có board, hoặc lỗi đọc; bảng gõ tay vẫn chạy trong mọi trường hợp đó | `todo` (port đọc) + translator (read model) | có | M | 145, **K1**, ADR-0061 |
| 149 | **Issue vào Hôm nay:** đưa issue vào dải, xếp chung với việc gõ tay. Issue đóng thì mục tự thành xong và lưu lúc app thấy điều đó; mở lại thì hết xong. Bị bỏ assign, rời board, board bị gỡ hoặc mất quyền xem thì mục ở lại với câu nói rõ lý do, không lộ tiêu đề khi mất quyền, và bỏ ra được. Issue không có nút tick (A2) | `todo` | có | M | 147, 148 |

**Xong khi:**
- Issue được assign trên GitHub xuất hiện sau vòng quét kế tiếp mà user không làm gì.
- Hôm nay chứa được cả hai loại, một thứ tự chung.
- Gỡ một board có issue đang ở Hôm nay: việc gỡ thành công, bảng không lỗi.
- Tài khoản không có quyền một board không nhận được tiêu đề issue của board đó, ở cả sticky lẫn Hôm nay.
- Đối chiếu tay trên máy thật: danh sách khớp issue mở assign cho user trên các board theo dõi.

## M3 — Biết việc nào nên chọn

**Mục tiêu:** đủ phương pháp user đã đồng ý (vision 5.4) để dùng thật.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 162 ✅ | **Menu ⋯ gọn:** ⋯ của việc và sticky mở dropdown nổi có icon, không đẩy nội dung; thêm "Lên đầu" cho việc, sticky và mục Hôm nay. Làm trước 150a (user 2026-12-24) | `todo` | có | M | 159 |
| 150a ✅ | **Cờ Quan trọng và hạn cho việc gõ tay**, tuỳ chọn; ghi nhanh vẫn chỉ cần tên. Hạn hiện theo ngày VN; quá hạn có chữ, không chỉ màu. Làm trước K1 (user 2026-12-24). Dữ liệu và API phải chừa chỗ cho issue (tham chiếu `{ kind, id }` như Hôm nay) | `todo` | có | M | 146 |
| 150b | **Cờ Quan trọng và hạn cho issue:** hai giá trị là của riêng user, nói rõ không ghi lên GitHub, và chỉ lưu khi user đặt | `todo` | có | S | 149, 150a |
| 151a ✅ | **Gợi ý cho hôm nay, chỉ việc gõ tay:** hai nhóm "Sắp tới hạn" và "Quan trọng, chưa có hạn" như dòng 151, một lần bấm đưa vào Hôm nay. Tách 2026-12-25 (orchestrator theo quyền uỷ, `solution-advisor` khuyên) để cờ và hạn có ích ngay, không chờ K1. Ràng buộc: quy tắc là hàm thuần ở web nhận ứng viên `{ ref: { kind, id }, … }`, khoá dòng theo `{ kind, id }`; không lưu gợi ý, không route ghi mới; loại việc xong, việc đã ở Hôm nay, việc trong danh sách hôm trước, không gợi ý cả việc gốc lẫn việc con; e2e không giả định "chỉ có việc gõ tay" | `todo` | có | S | 147, 150a |
| 151b | **Gợi ý cho hôm nay (phần còn lại sau 151a: ghép issue và câu nhắc), hai nhóm tách riêng:** "Sắp tới hạn" (quá hạn lên đầu) và "Quan trọng, chưa có hạn" (để lâu nhất lên đầu), cả hai loại việc; mỗi gợi ý có lý do đọc được; một lần bấm đưa vào Hôm nay. Việc hôm trước chưa xong (147) đứng đầu. Quy tắc code, không AI, không điểm tổng. Có câu nhắc khi hơn nửa số việc đang mở bị gắn Quan trọng | `todo` | có | S | 147, 150 |
| 152 | **Lệnh số đo dùng thật** cho người chạy server: số ngày có thao tác, số ngày có chọn Hôm nay và có việc xong, số việc quan trọng không hạn đã xong mỗi tuần. Chỉ in số đếm, không in tên việc hay tiêu đề issue | `todo` (CLI) | – | S | 149, 150 |

**Xong khi:** mỗi sáng user chọn được ba việc từ gợi ý và bảng mà không phải đọc hết mọi sticky; việc quan trọng không hạn không bị việc có hạn đẩy khỏi tầm mắt; lệnh số đo ra đủ M1–M3 của vision.

## M3b — Kế hoạch ngày mai và việc đang làm (user yêu cầu 2026-12-26)

**Mục tiêu:** cuối ngày xếp sẵn việc cho ngày làm việc kế tiếp, trong ngày thấy việc nào đang làm và còn bao nhiêu việc. Không chờ K1, K2.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 194 ✅ | **Kế hoạch ngày mai:** từ ⋯ của việc đưa vào kế hoạch của ngày làm việc kế tiếp (thứ Sáu, thứ Bảy, Chủ nhật thì là thứ Hai; ghi rõ thứ và ngày); khu "Ngày mai" có số việc, xếp thứ tự, bỏ ra được; tới ngày đó việc tự ở trong Hôm nay. Chữ phải phân biệt với hạn "Ngày mai" (150a) | `todo` | có | M | 147, 150a |
| 195 ✅ | **Đánh dấu "Đang làm":** bật, tắt ở ⋯ của việc chưa xong, nhiều việc cùng lúc được; dấu có chữ, hiện ở sticky và dải Hôm nay; tick xong thì hết dấu | `todo` | có | S | 147 |
| 196 ✅ | **Số việc ở sidebar:** cạnh mục "Bảng việc" là số việc chưa xong của Hôm nay, thấy từ mọi trang; không còn việc thì không có số | `todo`, web | có | S | 147 |
| 197 ✅ | **Lên kế hoạch từ dải Hôm nay** (dùng thử 194, user đồng ý 2026-12-26; làm ngay sau 194): ⋯ của mục trong dải có "Đưa vào Thứ Hai …"; menu cho biết trước việc sẽ ở cả hai nơi; việc đã có kế hoạch có dấu ở sticky. Phải đổi và khoá lại test của 162 | `todo` | có | S | 194 |
| 198 ✅ | (Bugfix, có từ 192) Dưới 900px, ⋯ của dải Hôm nay không sát mép phải vì danh sách co theo chữ (`.today` trong `TodayStrip.module.css`) | `todo` | có | S | 192 |

**Xong khi:** việc xếp hôm thứ Sáu tự có trong Hôm nay sáng thứ Hai, và đứng ở trang khác vẫn biết hôm nay còn mấy việc.

## K2 — Cổng dùng thật (sau M3, trước M4)

User dùng hằng ngày **3 tuần**. Ngưỡng ở vision mục 4, đều là đề xuất:

| Tín hiệu | Ngưỡng | Trượt thì |
|---|---|---|
| M1 Còn dùng | Có thao tác ít nhất 4/5 ngày làm việc, 3 tuần liền | **Dừng**, không làm M4, không thêm tính năng để cứu |
| M2 Biết làm gì tiếp | Ít nhất 3 ngày/tuần có chọn Hôm nay và xong ít nhất một việc đã chọn | Bỏ bước chọn, chỉ giữ gợi ý; replan |
| M3 Việc quan trọng không bị lấn | Mỗi tuần xong ít nhất một việc Quan trọng không hạn | Xem lại hai nhóm gợi ý |
| M4 Thay sổ giấy | Sau 2 tuần không còn ghi việc mới vào sổ khi đang ngồi máy | Hỏi vì sao; ứng viên: ô ghi nhanh từ mọi trang |
| M5 Ghi nhanh | Khoảng 5 giây một việc | Sửa ô ghi nhanh trước mọi việc khác |

Ghi thêm: bao nhiêu lần việc tới dưới dạng đoạn văn (chat, mail, họp). Gần như không có thì **không cần 153** dù cổng đạt (G5). Kết quả ghi vào `docs/product/users.md`, rồi `/roadmap replan`.

## M4 — Nhập nhanh bằng AI

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 153 | **Dán đoạn văn thành nhiều việc:** AI đề xuất tên việc, chủ đề trong các sticky đang có, hạn (hiện thành ngày cụ thể, không chắc thì để trống); user sửa/bỏ từng dòng rồi mới lưu. Chỉ gọi khi bấm; chỉ gửi đoạn văn, tên chủ đề, ngày hôm nay; nói rõ trên màn là nội dung đi qua LiteLLM của công ty. Không có key hay lỗi thì chỉ phần này báo lý do. Theo mẫu ADR-0046 và luật key ADR-0052, cần một mã tính năng mới | `todo` + danh mục key chung | có | M | K2, 146, 150a |

**Xong khi:** không có việc nào được lưu mà user chưa xác nhận; tắt AI thì mọi phần khác của tool không đổi; nội dung không vào log.

**Phải quyết ở spec 153:**
- Tính năng mới trong danh mục key chung **bật mặc định** (`apps/app/src/server/tool-catalog.ts`): vừa deploy là người chưa có key riêng tiêu key của app. Cần nói cho admin, hoặc đổi cách mặc định.
- Thêm mã vào danh mục làm đỏ e2e **đã khoá** của 115, vì test đó kiểm đúng hai tính năng (`e2e/specs/115-shared-key-scope.spec.ts`, dòng 198, 206, 415). Cần user duyệt re-lock.
- LiteLLM có lưu nội dung không và model trỏ tới nhà cung cấp nào: admin tra trước khi bật.

---

## Quyết định kỹ thuật đi kèm (orchestrator chấp nhận; chi tiết thuộc spec và ADR)

| Quyết định | Từ story | Lý do |
|---|---|---|
| Mục Hôm nay tham chiếu `{ kind: task \| issue, id }` ở cả DB và API, dù 147 mới chỉ có `task` | 147 | Thêm issue ở 149 không phải đổi dữ liệu và hợp đồng API |
| Hôm nay lưu theo **ngày giờ VN**, không lưu cờ "đang ở hôm nay" | 147 | Không cần tác vụ dọn lúc nửa đêm; giữ lịch sử cho 152 |
| Dữ liệu khoá theo `user_id` | 145 | Riêng từng người ngay từ đầu |
| Không tạo hàng việc cho issue; chỉ lưu ID và phần riêng của user, không chép tiêu đề, không khoá ngoại tới bảng issue | 148–150 | Không chép đôi; gỡ board xoá hàng issue (ADR-0056) không bị chặn; mất quyền thì không lộ tiêu đề |
| Endpoint issue tách khỏi endpoint bảng gõ tay | 148 | Translator lỗi hay chậm không làm hỏng bảng |
| Tool khai `scope: "none"`, chưa cấp cho member | 145 | Như Worklog Assistant; admin quyết sau K2 |

## Sau MVP (dưới đường cắt, chưa đánh số)

| Việc | Khi nào kéo lên |
|---|---|
| Nút "Xong phần tôi" cho issue | A2 sai: user hay bỏ issue khỏi Hôm nay vì đã gửi PR |
| Ô ghi nhanh mở từ mọi trang của app | K2 cho thấy user vẫn ghi sổ vì phải đổi trang |
| Nút "Thêm vào Todo" ở màn translator | User hay dán URL của issue đã có trong app |
| Kéo thả việc trong và giữa các sticky (kéo sticky: story 159) | Nút lên/xuống bị than là chậm |
| Chép "việc đã xong hôm nay" sang chat soạn worklog | User muốn dùng bảng làm đầu vào log work |
| Nhắc hạn, ticket Jira, cấp cho member | Có nhu cầu thật sau K2 |
| AI chia nhỏ việc, dọn việc tồn | Chưa hứa |

## Checklist nghiệm thu

- [ ] Ghi một việc chỉ cần tên và Enter, ở mọi mốc
- [ ] Việc, cờ, hạn, Hôm nay riêng từng người, đã thử bằng hai tài khoản
- [ ] Ưu tiên hoàn toàn do quy tắc code; tool dùng đủ khi không có key AI
- [ ] Todo không ghi gì lên GitHub; không bảng nào của todo chứa tiêu đề issue
- [ ] Phạm vi board kiểm ở phía translator mỗi lần đọc
- [ ] Gỡ board, mất quyền, rời board, bỏ assign, đóng rồi mở lại: không lỗi, không mất lặng lẽ
- [ ] Màu sticky đủ tương phản ở cả hai theme, luôn kèm tên chủ đề; mọi thao tác sắp xếp làm được bằng bàn phím
- [ ] Hướng dẫn tool, context map, bảng thuật ngữ cập nhật

## Đường cắt nếu cần ra sớm hơn

| Cắt | Thay bằng | Mất gì |
|---|---|---|
| 153 AI nhập nhanh | Dán nhiều dòng (146) | User đã chốt AI lo nhập nhanh: chỉ bỏ khi user đồng ý |
| 152 lệnh số đo | User tự đánh dấu mỗi cuối ngày | Số liệu kém tin hơn |
| 151 gợi ý hai nhóm | Cờ và hạn hiện trên sticky, tự chọn bằng mắt | Một phần phương pháp user đã đồng ý; cần user đồng ý |
| Trong 146: đổi thứ tự sticky, chuyển sticky | Thứ tự tạo | Kém gọn, không mất dữ liệu |

**Bản nhỏ nhất đáng dùng thật:** 145, 147, 148, 149.

**Không nên cắt:**
- K1: rẻ, và tránh làm 148 trên giả định sai.
- 148 và 149: thiếu thì user phải chép issue bằng tay, tool chỉ còn là bản nhỏ của To Do.
- Tham chiếu có loại và ngày VN ở 147; kiểm phạm vi ở 148: sửa sau tốn và rủi ro.
- Lưu thời điểm tạo, xong, chọn: thiếu thì K2 không đo được.

## ADR cần viết (không viết ở đây)

1. **ADR-0061 (số trống kế sau 0060): đọc dữ liệu giữa hai tool.** Tool đọc khai port, composition root lắp; tool sở hữu thêm read model trong `queries/` và tự lọc phạm vi mỗi lần đọc; bên đọc chỉ giữ ID, không khoá ngoại; "đóng" suy lúc đọc, không thêm event; endpoint tách riêng. Cần **trước spec 148**; phần tham chiếu có loại đã được 147 dùng nên nêu hướng này từ spec 147. Chưa có tiền lệ giữa hai tool (ADR-0028 mới nói nền tảng và tool). Kiểm lại số ADR lúc viết.
2. **ADR-0063: cây việc và sticky con** (liên kết gốc, đóng suy ra, mở lại lan lên, chống vòng). Trước spec 157.
3. **ADR-0064: bảng tự do** (toạ độ, tự viết hay thư viện, màn hẹp). Trước spec 159.

Số dành cho Todo: story 157–169, ADR 0063–0069. PR #47 (slack-catchup) giữ story 170–178 và ADR 0070–0072.

## Rủi ro

| # | Rủi ro | Xử lý |
|---|---|---|
| R1 | User vẫn dùng sổ giấy | Lát đầu nhỏ, đo tốc độ ghi sau M1, K2 có điều kiện dừng |
| R2 | A1 sai: sticky issue gần như trống | K1 trước 148 |
| R3 | Quá nhiều issue, hoặc issue đã archive vẫn hiện | K1; trần số dòng; lọc Status |
| R4 | Issue đã gửi PR vẫn nằm lại vì chưa đóng (A2) | Bỏ khỏi Hôm nay được; theo dõi ở K2 |
| R5 | Issue ít khi xuất hiện trong gợi ý, vì app không có hạn hay ưu tiên của issue cho tới khi user đặt | Nói rõ trên màn; theo dõi ở K2 |
| R6 | 145 ôm nhiều: khung tool, token màu, bảng, ghi nhanh | Sửa/xoá/sắp xếp đã dời sang 146. Vượt M ở spec thì tách token màu và khung tool thành story riêng |
| R7 | Đưa phần ngày VN xuống `shared/` chạm nhiều file của worklog | Chỉ di chuyển, không đổi hành vi; làm thành commit riêng trong 147 |
| R8 | Thêm tool thứ ba làm đỏ e2e **đã khoá** 088: AC-1 đòi sidebar đúng ba nhóm (`e2e/specs/088-worklog-tool-shell.spec.ts`, dòng 139), AC-5 đòi form mời đúng hai tool (dòng 273) | Story 145 phải xin user duyệt re-lock; rà thêm test khác liệt kê tool khi viết spec |
| R9 | Tên việc nằm rõ trong `app.db` và bản sao lưu | Nói rõ trước khi cấp cho member |

## Câu hỏi mở theo story (cho analyst, không chặn duyệt)

- 145: có tạo sẵn sticky mẫu cho lần đầu không; bao nhiêu màu.
- 146: xoá sticky còn việc thì việc đi đâu; việc đã xong giữ bao lâu trên bảng.
- 147: việc đã xong ở Hôm nay có tính vào giới hạn ba không; xoá việc đang ở Hôm nay thì sao.
- 148: vị trí và tên sticky issue; trần số dòng; thứ tự dòng.
- 149: thấy issue đóng muộn (app tắt cả ngày) thì tính xong vào ngày nào.
- 151: "sắp tới" là bao nhiêu ngày.
