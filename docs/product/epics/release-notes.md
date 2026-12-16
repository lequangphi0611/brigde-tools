# Epic: Có gì mới sau mỗi lần deploy (release-notes)

Trạng thái: draft
Ngày: 2026-12-16
Loại: epic nền tảng trong app Bridge Tools đã có (dùng chung mọi tool, không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-16 | Discovery — khởi tạo. Đã thống nhất trước discovery: (1) app tự báo + tóm tắt "Có gì mới" sau mỗi lần deploy, thay việc owner tự đi giới thiệu; (2) nội dung theo góc người dùng (làm được gì, ở đâu), không ghi kỹ thuật (ADR, context, refactor, migration…); (3) **ngoài phạm vi: đo mức sử dụng / telemetry** — hệ quả: không đo được thông báo có hiệu quả không, là rủi ro chấp nhận; (4) toast Windows bị loại (chỉ hiện trên máy server, người dùng LAN không thấy) | user (qua orchestrator) |

## 1. Vấn đề

| Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|
| Mỗi lần release tính năng mới, owner phải tự đi giới thiệu / nhắc từng người dùng | Owner (admin, người deploy) | Tự nhắn / nói trực tiếp (lời user, qua orchestrator; kênh cụ thể chưa rõ, xem Câu hỏi 3) |
| Người dùng không biết app vừa đổi gì: tính năng mới không được dùng, hoặc thay đổi hành vi làm họ bỡ ngỡ (vd. panel issue từ modal sang không modal, 112; chuông chỉ đếm issue liên quan tới tôi, 105) | Member và admin khác | Chờ owner nói; tự phát hiện |

Tốc độ thay đổi là lý do đau tăng nhanh: `docs/product/roadmap.md` có 68 dòng ✅; riêng epic relevant-inbox (duyệt 2026-12-15, `docs/product/epics/relevant-inbox.md`) có 9 story 103–112 đều ✅ ở `docs/product/roadmap.md:227-236`. Nhiều thay đổi người dùng nhìn thấy dồn vào một lần deploy là kịch bản bình thường, không phải ngoại lệ.

## 2. Người dùng

- **Người đọc note:** mọi tài khoản (admin, member) mở app qua `localhost` hoặc LAN (ADR-0038). Mỗi người chỉ thấy tool được cấp (ADR-0031); member translator chỉ xem, không có thao tác ghi (`access: "write"` chỉ admin).
- **Người soạn/duyệt note:** owner (đồng thời là người deploy, chạy `bridge-tools.cmd deploy` trên máy server, ADR-0027) và workflow agent (`/feature`, `/bugfix`).
- Số người dùng thật, tool nào ai dùng: **chưa có dữ liệu** (Câu hỏi 4).

## 3. Mục tiêu đo được (không có telemetry)

Không đo được "người dùng có đọc / có dùng tính năng mới không" — đã chấp nhận. Mục tiêu dưới đây kiểm được bằng quan sát của owner, kiểm tra trên máy thật và nội dung repo, không cần đo trong app:

| # | Tín hiệu | Kiểm bằng |
|---|---|---|
| G1 | Sau một lần deploy có thay đổi người dùng thấy được, owner **không phải** nhắn/giới thiệu riêng cho ai | Owner tự xác nhận sau 2–3 lần deploy thật (ghi vào Nhật ký quyết định khi replan) |
| G2 | Mỗi tài khoản đăng nhập lần đầu sau deploy thấy "Có gì mới" đúng **một lần**, chỉ gồm mục của tool mình được cấp và đúng đối tượng (member không thấy mục chỉ admin) | Bảng kiểm trên máy thật với 1 tài khoản admin + 1 member (hai trình duyệt) |
| G3 | Tài khoản mới tạo (qua link mời) **không** bị dội lịch sử cũ | Bảng kiểm: tạo tài khoản qua link, đăng nhập |
| G4 | Mọi story ✅ có thay đổi người dùng thấy được kể từ khi epic chạy đều có mục note, hoặc có ghi rõ "không có note" (lý do) | Đọc repo: đối chiếu story ✅ trong `roadmap.md` với thư mục note; có thể kiểm tự động như `scripts/docs` |
| G5 | Không mục note nào chứa từ kỹ thuật (ADR, context, migration, refactor, tên file, tên bảng) | Đọc lúc duyệt; có thể thêm kiểm từ khoá đơn giản |
| G6 | Phản hồi không chủ động của người dùng (hỏi "cái này có từ bao giờ", "sao nó khác") giảm theo cảm nhận của owner | Định tính, owner kể lại; **không** đặt chỉ tiêu số |

G1 và G4 là hai tín hiệu chính; G6 chỉ là quan sát phụ.

## 4. Phạm vi

| Hạng mục | MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|---|
| Nguồn nội dung | Mục note dạng file trong repo, soạn trong `/feature` (và `/bugfix` khi người dùng thấy được), đi theo zip deploy | Gom nhiều mục của một epic thành một mục khi phát hành (Câu hỏi 2) | Sinh note tự động từ commit/git log lúc deploy (máy chạy không có `.git`, ADR-0026) |
| Thuộc tính của mục | Tool liên quan (hoặc chung), đối tượng (mọi người có tool / chỉ admin), câu ngắn "giờ bạn làm được gì, ở đâu" | Liên kết tới màn hình trong app; ảnh minh hoạ | Video, hướng dẫn dài, tour tương tác |
| Hiển thị | Panel "Có gì mới" hiện một lần sau deploy, theo mốc đã xem của từng tài khoản; đóng là đã xem | Trang xem lại các lần trước (Câu hỏi 5); chấm "mới" trên sidebar thay vì panel tự bật | Toast Windows; thông báo trình duyệt (member vào HTTP LAN, không phải secure context, `docs/product/epics/relevant-inbox.md` GATE dòng 1 mục 5); email / chat |
| Lọc | Theo quyền tool (ADR-0031) và đối tượng | Theo project được cấp (nếu có note chỉ đúng một board — hiếm) | Cá nhân hoá theo hành vi |
| Đẩy tới tab đang mở | Chưa cần (xem Phản biện 5) | Tín hiệu SSE (ADR-0037) báo "có bản mới, tải lại" | |
| Đo lường | | | Đo mức đọc/dùng, telemetry (user đã loại) |
| Quy trình | Bước soạn note + duyệt nằm trong `/feature`, `/bugfix` | Bước "xem trước note của lần deploy" trong CLI deploy | |

## 5. Ràng buộc

**Kỹ thuật**
- Máy chạy nhận code bằng zip, không có `.git`; `build-info.json` ghi lúc cài, `version` = id release là **giờ cài UTC** `YYYYMMDD-HHmmss`, `commit` có thể `null` (ADR-0026 dòng 35, 44). → `version` cho biết **khi nào** cài, không cho biết **nội dung gì** mới; app phải tự biết mục nào mới so với lần trước.
- Deploy dựng release mới khi bản cũ chạy; rollback **khôi phục DB** từ bản sao (ADR-0027, mục Quyết định). → mốc đã xem và dữ liệu "mục nào đã phát hành" ghi trong DB sẽ lùi theo rollback; deploy lại sau rollback có thể hiện lại panel. Chấp nhận được nhưng phải biết.
- Số story không theo thứ tự thời gian hoàn thành (vd. 110 xong trước 104, `docs/product/roadmap.md:228-229`). → không dùng "số story lớn nhất đã xem" làm mốc.
- Đã có tiền lệ mốc theo tài khoản: **Mốc đọc** `ViewerReadStart` — tài khoản mới lấy mốc lúc tạo qua `AccountCreated` (`docs/domain/ubiquitous-language.md:82`, ADR-0048). Cùng kiểu giải được G3.
- Shell web có sẵn chỗ đặt thứ dùng chung: `ToolBanners` (092) và khối người dùng sidebar (`apps/app/web/CLAUDE.md`, mục Cấu trúc). Panel "Có gì mới" là phần nền tảng → `app/`, không thuộc `tools/` (luật import `app → tools → shared`).
- Nhiều story chạy song song trên nhánh riêng (PR #34–#38 trong git log) → **một file CHANGELOG chung sẽ conflict ở mọi PR**; cần mỗi story một file riêng.
- Route mới khai `{ tool: "app", access: … }` qua `createApiRouter`; ghi "đã xem" là `self` (ADR-0031 mục 4).
- Hiện README sản phẩm ghi worklog-assistant/prompt-coach "chưa có code" (`docs/product/README.md`) trong khi có story 100–102 của worklog → nguồn sự thật về "tool nào đang chạy" cho người dùng cần lấy từ registry, không từ docs.

**Dữ liệu**
- Note nằm trong repo và trong zip; không gửi ra ngoài. Nếu Claude soạn note trong workflow thì đã là ngữ cảnh story sẵn có, không phát sinh luồng dữ liệu mới.
- Note không được nhắc tên khách hàng/issue thật (repo có thể chia sẻ; quy tắc như spec).

**Quan hệ với cái đã có**
- Dùng lại: Identity & Access (tài khoản, `AccountCreated`, quyền tool), cổng phiên/phân quyền, registry tool, `BuildInfo`.
- Chạm: hai skill `/feature`, `/bugfix` (thêm bước + cổng duyệt), template PR, có thể `scripts/docs` (kiểm G4/G5).
- Không chạm: tool translator/worklog (trừ việc có mục note của chúng).

## 6. Dữ kiện / Giả định / Cần kiểm chứng

**Dữ kiện**
1. Owner hiện tự đi giới thiệu tính năng mới (lời user, qua orchestrator).
2. Telemetry đã bị loại khỏi phạm vi (lời user).
3. Máy chạy không có `.git`; `version` = giờ cài (ADR-0026).
4. Rollback khôi phục `app.db` (ADR-0027).
5. Người dùng LAN không thấy toast Windows (toast chỉ hiện trên máy server, `ubiquitous-language.md:97`; ADR-0038 mục 4).
6. Member vào bằng HTTP LAN → không có thông báo trình duyệt (relevant-inbox, GATE dòng 1 mục 5).
7. Có SSE + SharedWorker dùng chung, có chủ đề `app.*` (ADR-0037).
8. Tốc độ: 9 story của relevant-inbox duyệt 2026-12-15, ✅ tới 2026-12-16 (`roadmap.md:227-236`).

**Giả định**

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Người dùng **có mở app** sau deploy trong thời gian đủ gần để note còn ý nghĩa (nếu ít mở, panel tới muộn; nếu không mở, không cách nào trong app tới được họ) | **Cao** | Hỏi user tần suất người dùng mở app (Câu hỏi 4); không đo được trong app |
| A2 | Panel trong app là kênh tốt hơn kênh owner đang dùng (chat nhóm?) — nếu mọi người vốn đọc chat nhóm, một tin nhắn soạn sẵn đạt G1 rẻ hơn nhiều | **Cao** | Hỏi user kênh hiện tại và vì sao không đủ (Câu hỏi 3) |
| A3 | Viết note **theo từng story** cho ra nội dung người dùng đọc được; thực tế một thay đổi người dùng thấy thường trải trên nhiều story (relevant-inbox: 9 story ≈ 2–3 điều người dùng cần biết) → note từng story vụn, lặp, có khi mô tả trạng thái trung gian | **Cao** | Thử: viết tay note cho 103–112 theo từng story và theo epic, cho owner so (spike giấy, không code) |
| A4 | Owner sẵn lòng duyệt thêm một đoạn chữ ở mỗi story (thêm cổng vào `/feature` vốn đã 4 cổng) | Thấp–trung bình | Hỏi (Câu hỏi 1); thử ở 2–3 story đầu |
| A5 | Nhịp deploy đủ thưa để "một lần deploy = một đợt Có gì mới" có nghĩa; nếu deploy nhiều lần/ngày, panel bật liên tục gây phiền | Trung bình | Hỏi (Câu hỏi 2) |
| A6 | Lọc theo tool + "chỉ admin" là đủ; không cần lọc theo vai trò ghi/đọc trong tool (vd. note về nút "Dịch ngay" chỉ admin dùng được) | Thấp | Rà note mẫu của 103–112 xem có mục nào chỉ đúng với một số người |
| A7 | Rollback rồi deploy lại hiện lại panel là chấp nhận được | Thấp | Hỏi khi tới roadmap |

**Cần kiểm chứng**
- Zip deploy có mang theo thư mục chứa note ở vị trí app đọc được lúc chạy (ADR-0027 chỉ kiểm vài file bắt buộc; `pnpm build` có thể chỉ đóng `web/dist`). Kiểm: đọc script deploy/build, hoặc đặt note vào nơi build gói sẵn (vd. sinh JSON lúc `pnpm build`). Việc của analyst story đầu.
- Note gắn với đối tượng/tool bằng định danh tool của registry (ADR-0028 mục 1) — kiểm có hàm lấy danh mục tool được cấp của người xem phía server dùng lại được (`access.tools` của `GET /api/session`, ADR-0031 mục 7).

## 7. Phản biện

1. **Giải đúng vấn đề chưa?** Đau thật là "owner tốn công đi nói". Có hai nửa: (a) **soạn** nội dung cái gì mới — tốn công vì phải nhớ lại; (b) **đưa tới** người dùng. Hướng sơ bộ gộp cả hai và nặng phần (b) (panel, mốc theo tài khoản, lọc quyền). Nhưng nếu owner vẫn dùng một kênh chat mọi người đọc, chỉ cần giải (a): sinh sẵn đoạn "Có gì mới" từ các mục note lúc deploy, owner dán vào chat — gần như không có code app. Không có telemetry nên không chứng minh được panel tốt hơn chat; quyết định phải dựa vào trả lời Câu hỏi 3.

2. **Làm nhỏ hơn được không — ba bậc:**
   - **Bậc 0 (không code app):** mỗi story một file note trong repo; lúc deploy, CLI (hoặc owner nhờ Claude) gom các mục chưa phát hành thành một đoạn văn để dán vào chat. Giải (a) hoàn toàn, (b) giữ thói quen hiện tại.
   - **Bậc 1 (trang tĩnh + chấm mới):** trang "Có gì mới" trong app liệt kê các mục, lọc theo tool được cấp; chấm "mới" trên sidebar so với phiên bản đã xem lưu ở **trình duyệt** (`localStorage`), không migration, không bảng mới. Sai lệch: đổi trình duyệt/máy thì thấy lại; người mới thấy toàn bộ lịch sử (giải bằng mốc = lần mở đầu tiên trên trình duyệt đó). Với ít người dùng, mỗi người một máy, gần như tương đương bậc 2.
   - **Bậc 2 (hướng sơ bộ):** mốc đã xem theo tài khoản ở server, panel tự bật một lần, lọc theo quyền + đối tượng.
   Khuyến nghị sơ bộ (để chốt ở `options`): bậc 0 là nền chung của mọi hướng (định dạng file note + bước soạn trong workflow), làm trước; giữa bậc 1 và 2 quyết sau khi biết số người dùng và kênh hiện tại.

3. **Note theo story là đơn vị sai cho người đọc.** Story được cắt theo độ vừa một lượt `/feature`, không theo thứ người dùng cảm nhận. 105, 106, 107, 109, 111 với người dùng là một điều: "Inbox giờ có tab Liên quan tới tôi, có Quan tâm và Ghim". Viết note lúc story còn ngữ cảnh là đúng (ngữ cảnh rẻ nhất), nhưng cần một bước **biên tập lúc phát hành** (gom, bỏ trạng thái trung gian, bỏ mục đã bị story sau thay thế). Nếu không, panel sẽ là danh sách 9 dòng vụn — người dùng bỏ qua, và không có telemetry để biết. Đề xuất: mục note theo story là **bản nháp**; đơn vị hiển thị là **một đợt phát hành** owner chốt (bậc 0 tạo sẵn bản gom, owner sửa).

4. **Thêm cổng vào `/feature`, `/bugfix` có cái giá.** Workflow đã 4 cổng; thêm "duyệt câu note" ở GATE 4 (PR) là rẻ nhất (một đoạn, không cổng riêng). Story không có thay đổi người dùng thấy (spike, refactor, hạ tầng như 028, 110) cần ghi "không có note" tường minh để G4 kiểm được, thay vì im lặng.

5. **SSE cho tab đang mở: chưa cần.** Deploy luôn dừng app (ADR-0027) → mọi tab mất kết nối; luồng đẩy nối lại (ADR-0037 mục 7) và session/query tải lại. Chỉ cần lúc tab nối lại, app kiểm "có mục chưa xem" trong lần đọc phiên/khởi động kế tiếp là đủ; không cần chủ đề SSE mới. Nhưng tab đang mở vẫn chạy **JS cũ** sau deploy — vấn đề riêng (app cũ gọi API mới), có thể đã có cách xử lý hoặc chưa; nếu chưa, "tải lại để dùng bản mới" là một mục tiêu phụ đáng giá hơn bản thân panel. Ghi vào Câu hỏi mở để analyst kiểm.

6. **Không lén đưa đo lường vào.** Lưu "mốc đã xem" theo tài khoản ở bậc 2 về kỹ thuật là biết ai đã mở panel; không được hiển thị hay xuất số này (không màn "ai đã xem" cho admin) — nếu không là telemetry trá hình, trái quyết định của user. Bậc 1 (lưu ở trình duyệt) tránh hẳn câu hỏi này.

7. **Rủi ro nội dung sai.** Note do Claude soạn có thể mô tả theo AC chứ không theo cái người dùng thật thấy (vd. hứa tính năng bị cắt ở review). Soạn ở bước 7 (sau verify/review) chứ không ở bước 1 (spec), và owner duyệt trong PR.

8. **Không trùng thứ đã có.** Chưa có cơ chế "có gì mới" hay changelog người dùng trong repo (tìm "changelog / có gì mới / release note" chỉ ra spec và epic khác dùng từ chung). Không mâu thuẫn ADR nào; khi làm bậc 2 cần một ADR nhỏ (định dạng note, nơi đặt, cách xác định "mục mới").

**Đề xuất thuật ngữ** (chưa thêm vào `ubiquitous-language.md`): **Mục Có gì mới** (một đoạn note theo góc người dùng, của một story hoặc đã gom), **Đợt phát hành** (tập mục hiện cùng lúc sau một lần deploy), **Mốc đã xem Có gì mới** (theo tài khoản hoặc theo trình duyệt, tuỳ bậc). Tránh chữ "Release" trần vì đã là "release" của ADR-0026 (thư mục cài).

## 8. Câu hỏi mở

Câu chặn quyết định trước.

1. **(Chặn) Ai duyệt nội dung?** (a) Claude soạn trong workflow, owner duyệt câu chữ ở GATE PR; (b) Claude soạn, không duyệt riêng; (c) owner tự viết. Khuyến nghị (a), duyệt ở GATE 4/GATE C, không thêm cổng mới.
2. **(Chặn) Nhịp deploy và đơn vị hiển thị:** owner deploy bao lâu một lần (mỗi PR, mỗi ngày, mỗi epic)? Chấp nhận một bước "biên tập đợt phát hành" (gom nhiều story thành vài dòng, bỏ trạng thái trung gian) trước/lúc deploy không? Nếu không có bước này, note theo từng story sẽ vụn (Phản biện 3).
3. **(Chặn) Kênh hiện tại:** hôm nay owner giới thiệu qua đâu (chat nhóm, nói trực tiếp, họp)? Mọi người có đọc kênh đó không? Nếu có, bậc 0 (gom note → dán chat) có đủ đạt mục tiêu không, vì sao cần thông báo trong app?
4. **(Chặn giữa bậc 1 và 2) Người dùng:** bao nhiêu người, mỗi người thường dùng một máy/trình duyệt hay nhiều; họ mở app bao lâu một lần (hằng ngày hay thỉnh thoảng)?
5. **Lịch sử:** cần trang xem lại các đợt cũ không, hay chỉ panel một lần? (Bậc 1 vốn là trang lịch sử.)
6. **Người dùng mới:** tài khoản mới tạo thấy gì lần đầu — không gì cả, hay đợt gần nhất (vd. "Bridge Tools có những tool này"), hay một đoạn giới thiệu tool được cấp? Khuyến nghị: không dội lịch sử; mốc = lúc tạo tài khoản (cùng kiểu Mốc đọc 103).
7. **Đối tượng:** chỉ hai mức "mọi người có tool" / "chỉ admin" là đủ chưa? Có cần mức "người có quyền X trong tool" (vd. member đã góp key được Dịch, 079)?
8. **Panel tự bật hay chỉ chấm mới?** Panel tự bật dễ bị đóng vội; chấm mới trên sidebar ít phiền hơn nhưng dễ bị bỏ qua. Owner muốn mức "làm phiền" nào?
9. **Bugfix:** bugfix người dùng thấy được có lên note không, hay gom thành một dòng "Sửa một số lỗi"?
10. **Ngoài phạm vi (kiểm cho analyst, không cần user trả lời ngay):** tab đang mở sau deploy chạy JS cũ — hiện có cơ chế báo "tải lại để dùng bản mới" chưa? Nếu chưa, có muốn gộp vào epic này không?
