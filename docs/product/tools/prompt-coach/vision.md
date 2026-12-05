# Vision — Prompt Coach (tool trong Bridge Tools)

- Trạng thái: draft (discovery, chờ user trả lời câu hỏi mở trước bước `options`)
- Ngày: 2026-12-05
- Loại: tool mới trong app "Bridge Tools" (ADR-0017: tool registry, `tools/<tool>/features`)
- Phụ thuộc định hướng: refactor cấu trúc (028) → **AI core dùng chung** (key theo người + proxy LiteLLM, epic `platform`, discovery riêng) → **prompt-coach** → auth/quyền → chatbot

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-05 | Bước 0: prompt cần phân tích là **prompt viết cho Claude Code** | user |
| 2026-12-05 | Bước 0: mục tiêu là **cải thiện từng cá nhân**, có thể share; đi từ cá nhân lên dần team | user |
| 2026-12-05 | Bước 0: app chạy trên **một server do admin (user) chạy**, mọi người truy cập qua mạng nội bộ; đăng nhập + quyền theo tool + key AI riêng mỗi người qua proxy **LiteLLM** (URL mặc định admin đặt) thuộc epic `platform` | user |
| 2026-12-05 | Bước 0: thứ tự 028 → AI core → prompt-coach → auth/quyền → chatbot; prompt-coach phụ thuộc AI core, ban đầu có thể chỉ admin dùng trước khi có auth | user |

---

## 1. Vấn đề

**Lời user (dữ kiện):** muốn một tool "phân tích prompt, đề xuất hướng tốt hơn, lưu lại làm bài học, chấm điểm"; AI là cốt lõi, dùng chung nhiều tool.

**Chưa biết (không đoán, xem câu hỏi mở):** cái đau cụ thể là gì. Các dạng đau có thể có, mỗi dạng dẫn tới sản phẩm khác nhau:

| Giả thuyết đau | Hệ quả quan sát được | Sản phẩm phù hợp |
|---|---|---|
| H1. Prompt mơ hồ → Claude làm sai hướng, phải sửa nhiều vòng | Nhiều lượt "không, ý tôi là…", ngắt giữa chừng, làm lại | Phân tích **một prompt** trước khi gửi / sau khi gửi |
| H2. Không ai cho phản hồi về cách dùng Claude Code; mỗi người tự mò | Kỹ năng chênh lệch trong team, lặp lại cùng lỗi | Phản hồi + **bài học** cá nhân, sau đó share |
| H3. Cách làm tốt của người giỏi không lan ra team | Mỗi người tự viết CLAUDE.md/skill riêng | Thư viện **bài học/mẫu được share** |
| H4. Tốn token/thời gian vì phiên dài, ngữ cảnh đầy | Phiên kéo dài, `/clear` muộn | Phân tích **phiên**, không phải prompt |

Hiện đang xoay xở thế nào: **chưa có thông tin** (câu hỏi Q6).

## 2. Người dùng và job-to-be-done

- **Giai đoạn đầu:** một người (admin = user), chưa có auth (dữ kiện: quyết định Bước 0).
- **Sau auth:** đồng nghiệp trong công ty dùng Claude Code, truy cập server qua mạng nội bộ. Số người, mức thành thạo, ngôn ngữ viết prompt (Việt / Anh / Nhật): **chưa biết**.

JTBD đề xuất (giả định, cần user xác nhận):
1. *Khi vừa viết xong (hoặc vừa dùng xong) một prompt cho Claude Code mà kết quả không như ý, tôi muốn biết prompt thiếu gì và một bản viết lại tốt hơn, để lần sau ít phải sửa đi sửa lại.*
2. *Khi đã nhận phản hồi vài lần, tôi muốn thấy mình hay mắc lỗi gì và đã bớt chưa, để biết mình có tiến bộ.*
3. *Khi tôi rút ra được một cách viết hay, tôi muốn giữ lại và (nếu muốn) chia sẻ cho người khác mà không lộ code/dữ liệu.*

## 3. Mục tiêu đo được — làm sao biết người dùng tiến bộ

Không có thang đo sẵn đáng tin. Các phương án đo, độ tin cậy và chi phí:

| # | Tín hiệu | Đo cái gì | Độ tin cậy | Chi phí / điều kiện | Ghi chú |
|---|---|---|---|---|---|
| M1 | Điểm rubric của LLM theo thời gian | Prompt về sau đạt nhiều tiêu chí hơn | **Thấp–trung bình** | Rẻ, có ngay | Bị nhiễu bởi độ biến thiên của judge (mục 6b), độ khó task khác nhau, và Goodhart (người dùng học cách "viết cho đạt điểm"). Đổi model/rubric là đứt chuỗi so sánh |
| M2 | Tần suất lặp lại cùng một lỗi (tiêu chí bị trượt) | Lỗi X xuất hiện ít dần sau khi đã có bài học về X | **Trung bình** | Rẻ, cần tiêu chí ổn định | Tốt hơn điểm tổng vì gắn với bài học cụ thể; vẫn phụ thuộc judge |
| M3 | Tỉ lệ dùng bản viết lại / bài học được đánh dấu "đã áp dụng" | Đề xuất có ích không | **Trung bình** (thiên lệch tự báo) | Rẻ, một nút | Đo **giá trị của tool**, không đo kỹ năng |
| M4 | Tín hiệu hành vi trong phiên Claude Code: số lượt sửa hướng sau prompt đầu, số lần ngắt, số lượt tới khi xong | Prompt tốt → ít vòng sửa | **Trung bình–cao** về hướng, nhiễu bởi độ khó | **Cần dữ liệu phiên** (mục 6a) → chi phí và rủi ro dữ liệu cao | Gần với kết quả thật nhất; nhưng phải có nguồn phiên |
| M5 | Người đánh giá mù cặp trước/sau | Prompt sau tốt hơn prompt trước | **Cao** | Đắt, thủ công | Chỉ hợp để **hiệu chuẩn** judge, không đo thường xuyên |
| M6 | Quay lại dùng: số lượt phân tích/tuần/người, số người quay lại tuần sau | Tool có được dùng không | Cao (về mức dùng) | Rẻ | Điều kiện cần, không chứng minh tiến bộ |

**Đề xuất cho MVP:** coi M6 + M3 là tín hiệu chính ("tool có ích không"), M2 là tín hiệu tiến bộ chính, M1 chỉ hiển thị kèm (không xếp hạng). M4 để giai đoạn sau, khi có nguồn phiên. M5 dùng một lần để chốt rubric (bộ hiệu chuẩn).

Tín hiệu quan sát được khi dùng thật (đề xuất làm "cổng dùng thật", chờ user xác nhận ngưỡng):
- Admin tự dùng ≥ vài lần mỗi tuần trong vài tuần mà không phải ép (M6).
- Phần lớn lượt phân tích có ít nhất một đề xuất được admin thấy đáng làm theo (M3).
- Sau khi có bài học về một tiêu chí, tiêu chí đó trượt ít hơn ở các lượt sau (M2).

## 4. Phạm vi

| Hạng mục | MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|---|
| Nguồn prompt | Dán tay vào ô nhập (kèm ô "ngữ cảnh" tuỳ chọn: đang làm gì, CLAUDE.md có gì) | Nhập có chọn lọc từ lịch sử phiên qua công cụ chạy trên máy người dùng (mục 6a); lệnh/skill trong Claude Code gửi prompt vừa viết | Tự động thu mọi prompt (hook gửi mọi lượt lên server) |
| Đơn vị phân tích | Một prompt (có ngữ cảnh tuỳ chọn) | Một đoạn phiên: prompt + các lượt sửa hướng sau đó | Phân tích toàn bộ lịch sử / chi phí token |
| Phản hồi | Checklist tiêu chí đạt/chưa + lý do ngắn, một bản viết lại | Nhiều phương án viết lại; so sánh trước/sau | Tự chạy lại prompt trên Claude Code để kiểm |
| Chấm điểm | Điểm theo từng tiêu chí (thang ngắn, vd. 0–5 hoặc đạt/chưa), điểm tổng chỉ để tham khảo | Bộ hiệu chuẩn chạy lại khi đổi model/rubric | Bảng xếp hạng giữa người |
| Rubric | Một rubric mặc định dựa trên best practices chính thức của Claude Code | Rubric do admin/team chỉnh, có phiên bản | Mỗi người tự định nghĩa rubric |
| Bài học | Lưu bài học từ một lượt phân tích (quy tắc + ví dụ trước/sau + tiêu chí liên quan); lượt sau nhắc khi lặp lỗi | Xuất bài học thành đoạn văn cho CLAUDE.md / skill; share bài học (đã che) cho team | Spaced repetition kiểu flashcard |
| Tiến bộ | Danh sách lỗi hay gặp + số lần lặp theo thời gian | Biểu đồ theo tiêu chí; tín hiệu hành vi từ phiên (M4) | |
| Chia sẻ | Không (một người) | Share bài học đã trừu tượng hoá, xem trước nội dung che bí mật | Share prompt thô mặc định |
| Người dùng | Admin (chưa auth) | Mọi người sau auth/quyền (epic `platform`) | Người ngoài công ty |
| AI | Qua AI core dùng chung (LiteLLM, key theo người) | | Tự gọi API/CLI riêng trong tool |

## 5. Ràng buộc

**Kỹ thuật**
- Hiện trạng app: process Node trên **Windows, localhost**, chạy nền qua Task Scheduler (ADR-0026), UI chỉ chấp nhận `Host` loopback (ADR-0014, dòng 21, 30). Gọi AI hiện chỉ qua `runClaudeCli` với `claude -p --tools "" …` trên máy (ADR-0003, dòng 16). → Triển khai server + truy cập mạng nội bộ + LiteLLM là thay đổi nền tảng thuộc epic `platform`/AI core, **không phải việc của prompt-coach**, nhưng prompt-coach không chạy được cho người khác trước khi có chúng.
- Port `Translator` trong `core-translate` dành cho dịch; prompt-coach cần port "gọi LLM, trả JSON theo schema" tổng quát hơn. Port này nên thuộc AI core (đề xuất cho discovery `platform`), không định nghĩa riêng trong tool.
- Hệ điều hành của server: **chưa biết** (Windows hay Linux ảnh hưởng tới cách chạy nền đã làm ở 020a/020b).

**Dữ liệu**
- Ràng buộc đã có của dự án: không mang dữ liệu công ty ra ngoài (roadmap M0). Prompt Claude Code thường chứa đường dẫn, đoạn code, tên khách hàng, đôi khi token/mật khẩu dán nhầm (giả định, rủi ro cao — mục 6c).
- Prompt đi qua LiteLLM → nhà cung cấp model. Việc gửi code công ty tới model đã diễn ra khi họ dùng Claude Code; nhưng **lưu tập trung trên server và share** là điều mới.
- LiteLLM có thể lưu log request/response tuỳ cấu hình (cần kiểm chứng trong tài liệu LiteLLM khi làm epic `platform`).

**Quan hệ với cái đã có**
- Dùng lại: shell nhiều tool, tool registry, TanStack Router/Query, quyền `{ tool, access }` theo route (ADR-0017); hạ tầng SQLite + migration (ADR-0008); markdown an toàn (ADR-0014) để hiện bản viết lại.
- Chạm: AI core (port + adapter LiteLLM), danh tính người dùng (để gắn lượt phân tích và bài học với người — trước auth thì một người cố định).
- Bounded context mới đề xuất: **Coaching** (tên tạm). Không phụ thuộc Tracking/Translation/Notification.

## 6. Bốn giả định rủi ro cao

### 6a. Prompt được đưa vào bằng cách nào

Dữ kiện:
- Claude Code ghi transcript mỗi phiên dạng JSONL dưới `~/.claude/projects/<thư mục>/` trên **máy người dùng**. Quan sát trong môi trường này: mỗi dòng có `type` (`user`, `attachment`, `queue-operation`…), `message`, `cwd`, `gitBranch`, `isSidechain`, `sessionId`, `timestamp`. Định dạng này **không được tài liệu hoá chính thức** (không tìm thấy trong docs) → có thể đổi giữa các phiên bản. Công cụ bên thứ ba đều tự đọc file này (claude-hindsight, claude-dt, code-insights — nguồn ở cuối).
- Claude Code có hook `UserPromptSubmit` chạy khi người dùng gửi prompt, input có `session_id`, `transcript_path`, `cwd` (https://code.claude.com/docs/en/hooks); trường chứa nội dung prompt cần kiểm trong schema đầy đủ.
- App sẽ chạy trên server → **không thấy file của máy người dùng**.

| Cách | Mô tả | Ưu | Nhược | Rủi ro |
|---|---|---|---|---|
| A. Dán tay | Người dùng copy prompt vào UI | Không cần gì trên máy người dùng; người dùng tự chọn cái muốn đưa lên (kiểm soát dữ liệu tốt nhất) | Ma sát; mất ngữ cảnh phiên; dễ quên dùng | Thấp |
| B. Công cụ local đọc JSONL rồi tải lên | Lệnh nhỏ chạy trên máy (vd. qua `npx`/zip) liệt kê prompt gần đây, người dùng chọn, gửi lên server | Có ngữ cảnh phiên và tín hiệu M4 | Phải phát hành/cài công cụ trên máy công ty (khó, đã thấy qua M0: lấy code bằng zip); phụ thuộc định dạng không chính thức | Trung bình–cao |
| C. Skill/slash command trong Claude Code | Người dùng gõ một lệnh trong phiên, Claude Code gửi prompt vừa rồi (hoặc tự phân tích tại chỗ) | Đúng chỗ, đúng lúc; có ngữ cảnh | Cần mạng tới server từ máy dev, cần định danh; nếu tự phân tích tại chỗ thì không cần server | Trung bình |
| D. Hook gửi mọi prompt | `UserPromptSubmit` đẩy mỗi prompt lên server | Không ma sát, dữ liệu đầy đủ | Thu toàn bộ, kể cả bí mật; cảm giác bị giám sát; thêm độ trễ mỗi lượt | **Cao** — đề xuất ngoài phạm vi |

Khuyến nghị: **A cho MVP**, đánh giá C (hoặc B) sau khi có tín hiệu dùng thật.

### 6b. Chấm điểm bằng LLM có ổn định, đáng tin không; rubric lấy từ đâu

Dữ kiện (nghiên cứu chung, phần lớn là preprint chưa bình duyệt):
- Judge LLM có vấn đề nhất quán cả khi chấm điểm lẫn so cặp; tác giả đề xuất thước đo riêng cho độ bất ổn (https://www.arxiv.org/pdf/2512.16041).
- Thang 0–5 cho mức khớp người–LLM tốt nhất trong một nghiên cứu (https://arxiv.org/html/2601.03444v1).
- Thứ tự tiêu chí trong rubric và cách đánh số điểm làm lệch điểm (https://arxiv.org/pdf/2506.22316v4).
- Giải mã greedy bỏ được phương sai nhưng có thể kém khớp người hơn (https://arxiv.org/html/2506.13639v1); gộp nhiều lần chạy giảm phương sai (https://www.arxiv.org/pdf/2601.08843).

Nguồn rubric: tài liệu chính thức Claude Code "Best practices" (https://code.claude.com/docs/en/best-practices) nêu các ý có thể thành tiêu chí: ngữ cảnh cụ thể (chỉ file, ràng buộc, mẫu tham chiếu), cho Claude cách tự kiểm chứng (test, build, script so kết quả), lập kế hoạch trước với thay đổi lớn (bỏ qua khi diff mô tả được trong một câu), giữ CLAUDE.md gọn. Cộng thêm quy ước riêng của team (vd. repo này có workflow `/feature`, skill, agent) — **chỉ user biết**.

Giả định (rủi ro cao): checklist tiêu chí nhị phân/thang ngắn, có lý do kèm trích dẫn đoạn prompt, sẽ đủ ổn định để người dùng tin. **Cách kiểm:** spike — bộ ~10–20 prompt mẫu tự viết (không phải dữ liệu công ty), mỗi prompt chạy N lần, đo tỉ lệ tiêu chí đổi kết quả giữa các lần; admin gắn nhãn tay để so (M5).

Phản biện riêng: "chất lượng" của một prompt Claude Code phụ thuộc ngữ cảnh. "Sửa lỗi đó đi" là prompt tốt giữa phiên, tệ khi mở phiên. Chấm prompt tách rời ngữ cảnh dễ cho điểm sai → MVP cần ô ngữ cảnh và để judge được trả "không đủ ngữ cảnh để đánh giá" thay vì đoán.

### 6c. Prompt chứa code/bí mật công ty → lưu và share thế nào

Giả định (rủi ro cao): một phần đáng kể prompt chứa code, đường dẫn nội bộ, tên khách hàng; một số chứa bí mật dán nhầm. **Cách kiểm:** hỏi user về chính sách công ty (Q3); đếm thử trên prompt của chính admin (chỉ đếm, không đưa ra ngoài).

Hướng đề xuất (để chốt ở `options`):
- Lượt phân tích và prompt thô **riêng tư theo người** mặc định; trước auth thì chỉ có admin.
- **Share bài học, không share prompt thô:** bài học là quy tắc trừu tượng + ví dụ trước/sau do người dùng duyệt (AI có thể viết lại ví dụ cho trung tính).
- Bước quét bí mật trước khi lưu/share (regex cho token, key, mật khẩu phổ biến) + xem trước; có nút xoá lượt phân tích; cân nhắc thời hạn giữ prompt thô.
- Đối chiếu với câu hỏi mở đã có trong `docs/product/vision.md` về chia sẻ qua mạng và chính sách dữ liệu công ty.

### 6d. "Bài học" khác gì một ghi chú

Một ghi chú chỉ được lưu. Đề xuất một **bài học** có:
1. **Quy tắc** một câu, hành động được ("Nêu cách kiểm chứng: lệnh test hoặc kết quả mong đợi").
2. **Gắn với một tiêu chí rubric** → hệ thống biết khi nào nó bị vi phạm lại.
3. **Ví dụ trước/sau** lấy từ lượt phân tích gốc (đã che).
4. **Vòng đời:** đang học → đã thuộc (vd. tự chuyển khi tiêu chí đạt liên tiếp vài lượt; ngưỡng cần chốt) → có thể lưu trữ.

Cơ chế áp dụng lại (theo thứ tự đề xuất):
- **Nhắc khi lặp lỗi:** lượt phân tích sau trượt đúng tiêu chí đó → hiện "lặp lại bài học X (lần thứ n)". Đây cũng là dữ liệu cho M2.
- **Xuất ra nơi Claude Code đọc:** chép bài học thành dòng cho `CLAUDE.md` cá nhân/dự án hoặc một skill. Lưu ý: cách này cải thiện **hành vi của Claude**, không nhất thiết kỹ năng của người — vẫn có giá trị, nhưng đo tiến bộ cá nhân phải tách ra.
- **Ôn định kỳ kiểu flashcard:** đề xuất ngoài phạm vi; chưa có bằng chứng người dùng muốn.

## 7. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
1. Bốn quyết định Bước 0 (Nhật ký quyết định) — lời user, 2026-12-05.
2. App hiện chỉ chạy localhost, kiểm `Host` loopback — `docs/architecture/adr/0014-untrusted-markdown-rendering.md` dòng 21, 30.
3. Gọi AI hiện chỉ qua `claude -p` không tool, không lưu session — `docs/architecture/adr/0003-claude-cli-runner.md` dòng 16.
4. Shell nhiều tool, quyền `{ tool, access }` theo route đã có — ADR-0017.
5. Transcript Claude Code nằm ở `~/.claude/projects/*/*.jsonl` trên máy người dùng, định dạng không có tài liệu chính thức (quan sát trực tiếp trong môi trường này; các công cụ bên thứ ba cùng đọc đường dẫn này).
6. Best practices chính thức của Claude Code có các nguyên tắc dùng được làm rubric — https://code.claude.com/docs/en/best-practices.
7. Judge LLM có độ bất ổn đã được ghi nhận — các preprint ở mục 6b.

### Giả định
| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| G1 | Người dùng sẽ chịu dán tay prompt đủ thường xuyên | Cao | Admin dùng thử bản tối thiểu (hoặc skill, xem phản biện) vài tuần; đếm M6 |
| G2 | Phân tích một prompt tách khỏi phiên vẫn cho phản hồi hữu ích | Cao | Spike rubric: tỉ lệ "không đủ ngữ cảnh"; admin đánh giá từng phản hồi có ích/không |
| G3 | Judge đủ ổn định với checklist tiêu chí | Cao | Spike: N lần chạy trên bộ mẫu, đo tỉ lệ tiêu chí đổi; so nhãn tay |
| G4 | Lưu prompt thô trên server được chính sách công ty cho phép | Cao | Hỏi user (Q3) |
| G5 | Đau chính là H1/H2 (mục 1), không phải H4 | Cao | Hỏi user (Q6) |
| G6 | `/insights` có sẵn trong Claude Code chưa che hết nhu cầu | Cao | Admin chạy `/insights` trên máy mình, so với nhu cầu (Q6) |
| G7 | AI core (LiteLLM) xong trước và cung cấp port trả JSON theo schema | Thấp (đã nằm trong thứ tự) | Theo dõi discovery `platform` |
| G8 | Đồng nghiệp muốn được "chấm điểm" | Thấp lúc đầu (chỉ admin), cao khi mở cho team | Hỏi khi mở rộng; mặc định riêng tư, không xếp hạng |

### Cần kiểm chứng
- Lệnh `/insights` của Claude Code: phạm vi (khoảng 30 ngày phiên local), đầu ra (báo cáo HTML, gợi ý CLAUDE.md), có gọi model không — **chỉ có nguồn bên thứ ba và mâu thuẫn nhau** (vd. https://blog.vincentqiao.com/en/posts/claude-code-insights/, https://angelo-lima.fr/en/claude-code-insights-command.md). Cách kiểm: chạy thử trên máy admin; đọc tài liệu chính thức.
- Trường chứa nội dung prompt trong input hook `UserPromptSubmit` — đọc schema đầy đủ ở https://code.claude.com/docs/en/hooks (chỉ cần nếu chọn cách C/D).
- LiteLLM: cấu hình lưu log request/response, giới hạn chi phí theo key — thuộc discovery `platform`.
- Ngôn ngữ viết prompt của người dùng (Việt/Anh/Nhật) và ngôn ngữ phản hồi mong muốn.

## 8. Phản biện

1. **Trùng với thứ có sẵn.** Claude Code có `/insights` (theo nhiều nguồn bên thứ ba) phân tích phiên gần đây và gợi ý cải thiện, chạy ngay trên máy, có đủ ngữ cảnh phiên. Có công cụ bên thứ ba đọc JSONL để phân tích (https://github.com/BioInfo/claude-dt, https://docs.rs/crate/claude-hindsight/latest/source/README.md). Phần prompt-coach thêm được: **lưu bài học bền, theo dõi lặp lỗi theo thời gian, rubric của team, share có kiểm soát**. Nếu đau chính chỉ là "muốn được góp ý", `/insights` có thể đã đủ → nên thử trước khi xây.
2. **Hướng đơn giản hơn đạt cùng mục tiêu.** Một **skill Claude Code** (vd. `/coach`) với rubric trong file markdown + file bài học trong repo/`~/.claude`: không server, không auth, không LiteLLM, có ngữ cảnh phiên, share qua git. Thiếu: lịch sử điểm, theo dõi lặp lỗi, giao diện. Khuyến nghị cân nhắc làm **skill này làm spike M0** để kiểm G2, G3 (và một phần G1) trước khi xây tool trong app — rẻ và không chặn bởi AI core.
3. **Chất lượng prompt ≠ kết quả.** Prompt "đẹp theo rubric" không chắc cho kết quả tốt hơn; tín hiệu đúng nhất (M4) lại nằm ở máy người dùng. Tool chỉ phân tích prompt dán tay có nguy cơ tối ưu sai đích.
4. **Điểm số dễ phản tác dụng khi lên team.** Điểm cá nhân hiển thị cho người khác dễ thành áp lực/so bì, người dùng sẽ ngừng dán prompt thật. Đề xuất: điểm riêng tư, không bảng xếp hạng; share chỉ bài học.
5. **Phụ thuộc dài.** Prompt-coach đứng sau 028 và AI core; với một người (admin) thì có thể chạy qua AI core với key của admin. Rủi ro là đầu tư hạ tầng server/LiteLLM trước khi biết tool có ai dùng. Spike skill (điểm 2) cho phép kiểm giá trị song song với epic `platform`.
6. **Không mâu thuẫn vision** của Bridge Tools (shell nhiều tool, ADR-0017), nhưng **mở rộng mạnh mô hình triển khai** (localhost Windows một người → server nhiều người). Việc đó phải được quyết ở epic `platform` (ADR cần viết ở đó), không ngầm định qua prompt-coach.

## 9. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code (đề xuất) | Context | Định nghĩa |
|---|---|---|---|
| Lượt phân tích | `PromptReview` | Coaching | Một lần phân tích một prompt (+ ngữ cảnh tuỳ chọn): kết quả theo tiêu chí, bản viết lại, phiên bản rubric và model đã dùng |
| Rubric | `Rubric` (có `version`) | Coaching | Tập tiêu chí dùng để phân tích; đổi rubric = phiên bản mới, không sửa lượt cũ |
| Tiêu chí | `RubricCriterion` | Coaching | Một điều kiểm được (vd. "có cách kiểm chứng"), kết quả đạt/chưa/không đủ ngữ cảnh + điểm thang ngắn + lý do |
| Bài học | `Lesson` | Coaching | Quy tắc hành động được, gắn một tiêu chí, có ví dụ trước/sau, vòng đời đang học → đã thuộc |
| Lặp lỗi | `LessonRecurrence` | Coaching | Một lượt phân tích trượt tiêu chí của một bài học đang có |
| Bộ hiệu chuẩn | `CalibrationSet` | Coaching | Bộ prompt mẫu có nhãn tay, chạy lại khi đổi rubric/model để biết judge còn khớp |

## 10. Câu hỏi mở (câu chặn quyết định trước)

1. **Q1 — Cái đau cụ thể và có thử `/insights` chưa?** (chặn) Đau chính là H1 (sửa nhiều vòng), H2 (không ai góp ý), H3 (cách hay không lan) hay H4 (phiên dài/tốn token)? Đã chạy `/insights` trong Claude Code chưa, thiếu gì? — *Khuyến nghị:* admin chạy `/insights` một lần trước bước `options`; nếu nó đủ thì thu hẹp prompt-coach về phần bài học + share.
2. **Q2 — Làm spike dạng skill Claude Code trước?** (chặn thứ tự) Một skill `/coach` + rubric markdown để kiểm rubric và độ ổn định (G2, G3) trong lúc làm 028/AI core. — *Khuyến nghị:* có; kết quả spike quyết định rubric và có nên xây tool trong app.
3. **Q3 — Chính sách dữ liệu:** được lưu prompt thô (có code) trên server nội bộ không, giữ bao lâu; share gì? — *Khuyến nghị:* prompt thô riêng tư theo người, có xoá; chỉ share bài học đã trừu tượng hoá qua bước xem trước + quét bí mật. Cần user đối chiếu chính sách công ty.
4. **Q4 — Nguồn prompt MVP:** dán tay (A) là đủ cho MVP? Có chấp nhận về sau cài công cụ nhỏ trên máy dev (B) hoặc skill gửi lên server (C) không? — *Khuyến nghị:* A cho MVP; quyết định B/C sau cổng dùng thật. Hook gửi mọi prompt (D) ngoài phạm vi.
5. **Q5 — Hình thức chấm điểm:** checklist tiêu chí (đạt/chưa/không đủ ngữ cảnh + thang 0–5 từng tiêu chí) hay một điểm tổng? Rubric chỉ từ best practices chính thức hay thêm quy ước team (workflow `/feature`, skill, CLAUDE.md…)? — *Khuyến nghị:* checklist, điểm tổng chỉ tham khảo, không xếp hạng; rubric mặc định từ best practices + một vài tiêu chí team do admin thêm.
6. **Q6 — Người dùng và ngôn ngữ:** ngoài admin, dự kiến bao nhiêu người, mức thành thạo Claude Code thế nào? Prompt viết bằng tiếng gì và phản hồi muốn tiếng gì? Server chạy Windows hay Linux? — *Khuyến nghị:* trả lời ước lượng thô là đủ; phản hồi theo ngôn ngữ của prompt, mặc định tiếng Việt.

## Nguồn

- Claude Code best practices: https://code.claude.com/docs/en/best-practices ; https://www.anthropic.com/engineering/claude-code-best-practices
- Claude Code hooks: https://code.claude.com/docs/en/hooks
- `/insights` (bên thứ ba): https://blog.vincentqiao.com/en/posts/claude-code-insights/ ; https://angelo-lima.fr/en/claude-code-insights-command.md ; https://spin.atomicobject.com/claude-code-insights/
- Công cụ đọc transcript (bên thứ ba): https://docs.rs/crate/claude-hindsight/latest/source/README.md ; https://github.com/BioInfo/claude-dt ; https://socket.dev/npm/package/@code-insights/cli/overview/1.0.1
- LLM-as-a-judge: https://arxiv.org/html/2601.03444v1 ; https://www.arxiv.org/pdf/2512.16041 ; https://arxiv.org/pdf/2506.22316v4 ; https://arxiv.org/html/2506.13639v1 ; https://www.arxiv.org/pdf/2601.08843
