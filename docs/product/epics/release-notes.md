# Epic: Có gì mới sau mỗi lần deploy (release-notes)

Trạng thái: approved (discovery GATE 1, phương án A GATE 2, lộ trình mục 10 GATE 3 — 2026-12-16)
Ngày: 2026-12-16
Loại: epic nền tảng trong app Bridge Tools đã có (dùng chung mọi tool, không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-16 | Discovery — khởi tạo. Đã thống nhất trước discovery: (1) app tự báo + tóm tắt "Có gì mới" sau mỗi lần deploy, thay việc owner tự đi giới thiệu; (2) nội dung theo góc người dùng (làm được gì, ở đâu), không ghi kỹ thuật (ADR, context, refactor, migration…); (3) **ngoài phạm vi: đo mức sử dụng / telemetry** — hệ quả: không đo được thông báo có hiệu quả không, là rủi ro chấp nhận; (4) toast Windows bị loại (chỉ hiện trên máy server, người dùng LAN không thấy) | user (qua orchestrator) |
| 2026-12-16 | GATE 1 — duyệt phạm vi: (1) kênh hiện tại là nói trực tiếp / nhắn riêng từng người, đúng việc muốn bỏ → cần thông báo **trong app**, không dừng ở bậc 0 "dán chat"; (2) 5–20 người dùng, mở app hằng ngày; deploy vài lần/tuần; (3) agent soạn note riêng, model haiku, đầu vào chỉ AC trong spec + màn hình đổi (không đọc diff); soạn **Mục nháp** cuối mỗi `/feature`, `/bugfix`; khi xong campaign hoặc chuẩn bị merge, owner/orchestrator gọi agent gom nháp chưa phát hành thành một **Đợt phát hành** (~2–4 điểm theo góc người dùng); owner duyệt câu chữ trong PR, không thêm cổng; không agent review bằng model; kiểm "không từ kỹ thuật" bằng unit test danh sách từ cấm trong `pnpm verify`; (4) owner/orchestrator quyết từng đợt phát hành hay bỏ qua (cờ trên đợt); người dùng cuối không có tuỳ chọn tắt; (5) bugfix người dùng thấy được gom thành một dòng "Sửa một số lỗi"; (6) hiển thị: modal căn giữa, cuộn được, tự hiện một lần khi có đợt chưa xem, gộp **mọi** đợt đã phát hành chưa xem (mới nhất trên), không gắn đợt với lần deploy; đóng = đã xem; lọc theo quyền tool + đối tượng (mọi người có tool / chỉ admin); tài khoản mới không thấy đợt cũ (mốc = lúc tạo tài khoản, mẫu ADR-0048); (7) **không** trang lịch sử (lỡ đóng là mất, chấp nhận), **không** SSE, **không** đo sử dụng, không màn "ai đã xem". Rủi ro: A2 đóng (bằng chứng user), A1 giảm (mở hằng ngày), A3 xử lý bằng bước gom đợt | user (qua orchestrator) |
| 2026-12-16 | Options — đề xuất ba hướng (mục 9), khuyến nghị **A** (đợt là file trong repo đọc lúc khởi động; dấu đã xem theo tài khoản ở server; modal + đợt đầu viết tay trước, tooling agent sau). Chờ user chốt ở GATE 2; nếu user nhận A thì có thể gộp GATE 2 vào GATE 3 | strategist (đề xuất) |
| 2026-12-16 | GATE 2 — chọn lưu server (A), làm đủ phạm vi; thứ tự theo ràng buộc đợt đầu. Cụ thể: (1) "làm hết" = đủ phạm vi MVP mục 4; dấu đã xem + mốc theo tài khoản ở server, C bị loại; (2) **không** viết đợt tay cho relevant-inbox (103–112): đợt thật đầu tiên đến từ story người dùng kế tiếp → định dạng nháp/đợt + bước soạn nháp trong `/feature` (agent haiku) phải xong trước hoặc cùng lúc modal lên máy thật; cổng dùng thật mốc đầu = một tính năng mới thật hiện trong modal mà owner không nhắn riêng; (3) gộp vào epic (mốc sau): tab mở từ trước deploy chạy JS cũ → phát hiện bản mới, gợi ý tải lại, sau tải lại modal hiện (orchestrator grep nhanh `apps/app/web/src`: chưa thấy cơ chế báo bản mới — chưa khẳng định); (4) "trước mốc so theo gì": analyst/ADR chốt, strategist ghi khuyến nghị (mục 10) | user (qua orchestrator) |
| 2026-12-16 | Roadmap — viết mục 10: story 122–129, ba mốc M1–M3 | strategist (đề xuất, chờ GATE 3) |
| 2026-12-16 | GATE 3 — duyệt lộ trình 122–129, M1–M3; chạy bằng `/campaign`. Câu mở 1: story người dùng tới PR trước khi 123 merge → orchestrator gọi agent soạn nháp bù (không chặn story khác). Câu mở 3: file đợt lỗi trên máy thật → bỏ đợt đó + ghi log, app vẫn khởi động | user (qua orchestrator) |
| 2026-12-22 | Đổi số story 113–120 → 122–129 (+9, giữ nguyên thứ tự và nội dung): PR #39 (member-self-serve) đã merge vào `main` với 113–121; roadmap đề xuất 2026-12-22 đã chừa 122–129 cho epic này. Mốc G4 ở 128 thành "số ≥ 122"; số story không theo thứ tự thời gian (vd. 130+ có thể ✅ trước 128), analyst 128 chốt lại mốc | orchestrator (theo số đã chừa ở `docs/product/roadmap.md`) |
| 2026-12-22 | 129: tab đọc `build.version` của `GET /api/health` có sẵn, mốc = lần kiểm thành công đầu của lần tải trang; kiểm khi gắn shell, khi quay lại tab, khi luồng đẩy nối lại; `index.html` trả `Cache-Control: no-cache`; thẻ "Có bản mới của Bridge Tools." + nút "Tải lại" ở mọi trang, không tự tải lại, không nút đóng (ADR-0059 mục 19–21) | analyst + solution-advisor (orchestrator duyệt theo quyền uỷ) |
| 2026-12-22 | 128: mốc G4 = tập story miễn đóng băng (96 số ✅ lúc bật kiểm, đều < 122; story số cũ ✅ về sau vẫn phải có nháp), nguồn ✅ = roadmap chung + roadmap tool (không epic) | analyst (orchestrator duyệt theo quyền uỷ) |

## 1. Vấn đề

| Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|
| Mỗi lần release tính năng mới, owner phải tự đi giới thiệu / nhắc từng người dùng | Owner (admin, người deploy) | Nói trực tiếp / nhắn riêng từng người (lời user, GATE 1). Không có kênh nhóm chung để thay → bậc 0 "dán chat" không bỏ được việc nhắn từng người |
| Người dùng không biết app vừa đổi gì: tính năng mới không được dùng, hoặc thay đổi hành vi làm họ bỡ ngỡ (vd. panel issue từ modal sang không modal, 112; chuông chỉ đếm issue liên quan tới tôi, 105) | Member và admin khác | Chờ owner nói; tự phát hiện |
| Owner phải tự nhớ lại "đợt này đổi gì" để kể | Owner | Nhớ; không có chỗ ghi theo góc người dùng |

Tốc độ thay đổi là lý do đau tăng nhanh: `docs/product/roadmap.md` có 68 dòng ✅; riêng epic relevant-inbox (duyệt 2026-12-15, `docs/product/epics/relevant-inbox.md`) có 9 story 103–112 đều ✅ ở `docs/product/roadmap.md:227-236`. Deploy vài lần/tuần (GATE 1) và một zip lấy từ `main` có thể mang 0, 1 hay nhiều đợt.

## 2. Người dùng

- **Người đọc:** 5–20 tài khoản (admin, member), mở app hằng ngày (GATE 1), qua `localhost` hoặc LAN (ADR-0038). Mỗi người chỉ thấy tool được cấp (ADR-0031). Một người có thể dùng nhiều trình duyệt/máy.
- **Người soạn:** agent soạn note (model haiku) trong workflow `/feature`, `/bugfix`, `/campaign`; **người duyệt:** owner (cũng là người deploy, ADR-0027), duyệt câu chữ trong PR.

## 3. Mục tiêu đo được (không có telemetry)

Không đo được "người dùng có đọc / có dùng tính năng mới không" — đã chấp nhận. Mục tiêu dưới đây kiểm được bằng quan sát của owner, máy thật và nội dung repo:

| # | Tín hiệu | Kiểm bằng |
|---|---|---|
| G1 | Sau một lần deploy có thay đổi người dùng thấy được, owner **không phải** nhắn/giới thiệu riêng cho ai | Owner tự xác nhận sau 2–3 lần deploy thật (ghi vào Nhật ký quyết định khi replan) |
| G2 | Mỗi tài khoản, lần mở app đầu tiên sau deploy có đợt mới, thấy modal "Có gì mới" **đúng một lần** (kể cả khi đổi sang trình duyệt khác), gồm mọi đợt chưa xem, chỉ mục của tool mình được cấp và đúng đối tượng | Bảng kiểm trên máy thật: 1 admin + 1 member, hai trình duyệt cho cùng một tài khoản |
| G3 | Tài khoản mới tạo (qua link mời) **không** thấy đợt phát hành trước lúc tạo tài khoản | Bảng kiểm: tạo tài khoản qua link, đăng nhập |
| G4 | Mọi story ✅ kể từ khi epic chạy đều có Mục nháp, hoặc ghi rõ "không có note" (lý do) | Kiểm tự động trong `pnpm verify` (kiểu `scripts/docs`) |
| G5 | Không mục nào chứa từ kỹ thuật (ADR, context, migration, refactor, tên file, tên bảng…) | Unit test danh sách từ cấm trong `pnpm verify` (GATE 1) |
| G6 | Phản hồi không chủ động của người dùng ("cái này có từ bao giờ", "sao nó khác") giảm theo cảm nhận của owner | Định tính, owner kể lại; **không** đặt chỉ tiêu số |

G1 là tín hiệu chính; G2–G5 là điều kiện cần kiểm được.

## 4. Phạm vi (đã duyệt GATE 1)

| Hạng mục | MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|---|
| Soạn nội dung | Agent soạn note (haiku), đầu vào = AC trong spec + màn hình đổi; soạn **Mục nháp** cuối mỗi `/feature`, `/bugfix` (bugfix người dùng thấy được → mục "Sửa một số lỗi"); story không có thay đổi người dùng thấy ghi "không có note" | | Đọc diff code; sinh từ git log lúc deploy (máy chạy không có `.git`, ADR-0026); owner tự viết từ đầu |
| Gom | Owner/orchestrator gọi agent gom nháp chưa phát hành thành một **Đợt phát hành** (~2–4 điểm) khi xong campaign hoặc chuẩn bị merge; cờ phát hành / bỏ qua trên đợt | Bước "xem trước đợt sẽ hiện" trong CLI deploy | Gắn đợt với một lần deploy |
| Duyệt | Owner duyệt câu chữ trong PR (không cổng mới); unit test từ cấm trong `pnpm verify` | | Agent review bằng model |
| Thuộc tính của mục | Tool liên quan (hoặc chung), đối tượng (mọi người có tool / chỉ admin), câu ngắn "giờ bạn làm được gì, ở đâu" | Liên kết tới màn hình; ảnh minh hoạ | Video, tour tương tác; đối tượng theo quyền chi tiết trong tool |
| Hiển thị | Modal căn giữa, cuộn được, tự hiện một lần khi có đợt chưa xem; gộp mọi đợt chưa xem, mới nhất trên; đóng = đã xem | | Trang lịch sử (lỡ đóng là mất); chấm "mới" trên sidebar; toast Windows; thông báo trình duyệt; email/chat |
| Lọc | Quyền tool (ADR-0031) + đối tượng; tài khoản mới không thấy đợt trước lúc tạo tài khoản | | Lọc theo project; cá nhân hoá |
| Tuỳ chọn người dùng | | | Tắt "Có gì mới" |
| Đẩy tới tab đang mở | Không (modal hiện ở lần tải trang/phiên kế tiếp) | | SSE (GATE 1) |
| Đo lường | | | Đo mức đọc/dùng; màn "ai đã xem" |

## 5. Ràng buộc

**Kỹ thuật**
- Máy chạy nhận code bằng zip GitHub (cây repo đầy đủ, không `.git`); deploy giải nén vào `releases\<id>` rồi chạy `pnpm install` và `pnpm build` tại chỗ (`apps/app/src/cli/service/deploy-service.ts:450-455`). → file đặt trong repo có mặt trong thư mục release lúc chạy; không cần cơ chế đóng gói riêng (mục "Cần kiểm chứng" cũ đóng một nửa, còn kiểm đường dẫn đọc lúc chạy ở analyst).
- `version` của `build-info.json` = giờ cài UTC, `commit` có thể `null` (ADR-0026) → không dùng để biết nội dung mới; đợt phải tự mang định danh.
- Rollback khôi phục DB (ADR-0027) → dấu đã xem ghi trong DB lùi theo; sau rollback rồi deploy lại, người đã xem có thể thấy lại một đợt. Chấp nhận (A7).
- Số story không theo thứ tự hoàn thành (`docs/product/roadmap.md:228-229`) và nhiều nhánh chạy song song (PR #34–#38) → một file CHANGELOG chung sẽ conflict; cần **mỗi story một file nháp**, **mỗi đợt một file**.
- Mốc tài khoản đã có tiền lệ: `AccountCreated` → mốc đọc (ADR-0048 mục 3); `user_account` có `created_at` (`apps/app/src/contexts/identity-access/infrastructure/sqlite-user-account-repository.ts:11`).
- Modal là phần nền tảng của shell → `app/` trong web (luật `app → tools → shared`, `apps/app/web/CLAUDE.md`); route khai `{ tool: "app", access: "self" }` qua `createApiRouter` (ADR-0031 mục 4).
- Agent soạn note chạy trong Claude Code ở máy dev (frontmatter `model:` như `.claude/agents/*.md`), không phải code app → không đi qua AI core, không vướng ADR-0003/ADR-0039.
- Migration chỉ tiến, đã merge thì không sửa (ADR-0008) → không hợp để chở nội dung chữ cần sửa câu chữ.

**Dữ liệu**
- Note nằm trong repo và zip; không gửi ra ngoài ngoài ngữ cảnh story mà workflow đã dùng.
- Note không nhắc tên khách hàng/issue thật.

**Quan hệ với cái đã có**
- Dùng lại: Identity & Access (tài khoản, `created_at` / `AccountCreated`, quyền tool), cổng phiên/phân quyền, registry tool (định danh tool trong mục).
- Chạm: skill `/feature`, `/bugfix`, `/campaign` (thêm bước gọi agent, không thêm cổng), template PR (chỗ owner duyệt câu chữ), `scripts/docs` hoặc test tương tự (G4, G5).
- Không chạm: logic tool translator/worklog.

## 6. Dữ kiện / Giả định / Cần kiểm chứng

**Dữ kiện**
1. Owner hiện nói trực tiếp / nhắn riêng từng người (GATE 1).
2. 5–20 người dùng, mở app hằng ngày; deploy vài lần/tuần (GATE 1).
3. Telemetry, trang lịch sử, SSE, tuỳ chọn tắt bị loại (GATE 1).
4. Máy chạy không có `.git`; `version` = giờ cài (ADR-0026).
5. Deploy chạy `pnpm install` + `pnpm build` trên cây repo giải nén (`deploy-service.ts:450-455`).
6. Rollback khôi phục `app.db` (ADR-0027).
7. Người dùng LAN không thấy toast Windows (`ubiquitous-language.md:97`; ADR-0038 mục 4); member vào HTTP LAN không có thông báo trình duyệt (relevant-inbox, GATE dòng 1 mục 5).
8. Tốc độ: 9 story relevant-inbox duyệt 2026-12-15, ✅ tới 2026-12-16 (`roadmap.md:227-236`).

**Giả định**

| # | Giả định | Rủi ro | Trạng thái / Cách kiểm |
|---|---|---|---|
| A1 | Người dùng mở app sau deploy đủ gần để note còn ý nghĩa | ~~Cao~~ → Thấp | **Giảm**: mở hằng ngày (GATE 1) |
| A2 | Thông báo trong app tốt hơn kênh hiện có | ~~Cao~~ | **Đóng**: kênh hiện tại là nhắn từng người, đúng việc muốn bỏ (GATE 1) |
| A3 | Note từng story vụn, lặp, mô tả trạng thái trung gian | ~~Cao~~ → Trung bình | **Xử lý** bằng bước gom Đợt phát hành ~2–4 điểm. Còn lại: chất lượng gom của haiku từ nháp — kiểm ở đợt đầu (owner sửa trong PR, xem số chỗ phải sửa) |
| A4 | Owner sẵn lòng duyệt câu chữ | Thấp | **Đóng**: duyệt trong PR, không cổng mới (GATE 1) |
| A5 | Nhịp deploy hợp với "một lần hiện" | Thấp | **Đóng**: đợt không gắn deploy; modal gộp mọi đợt chưa xem |
| A6 | Hai mức đối tượng (mọi người có tool / chỉ admin) là đủ | Thấp | Đã chốt hai mức (GATE 1); kiểm lại khi gom đợt đầu |
| A7 | Rollback rồi deploy lại hiện lại modal là chấp nhận được | Thấp | Ghi vào ADR; hỏi lại nếu xảy ra thật |
| A8 | Haiku chỉ với AC + màn hình đổi viết được câu đúng góc người dùng, không hứa thứ bị cắt ở review | Trung bình | Soạn ở cuối story (sau review), owner duyệt PR; thử trên đợt đầu |
| A9 | Đợt gom trên nhánh rồi merge vào `main` không đụng nhau giữa các nhánh song song | Thấp | Mỗi đợt một file, nháp không bị sửa khi gom (xem mục 9) |

**Cần kiểm chứng** (việc của analyst story đầu)
- Đường dẫn server đọc thư mục đợt lúc chạy (cwd của process trong thư mục release, ADR-0026 launcher) và nhánh fake/e2e trỏ được thư mục đợt giả.
- Tab đang mở sau deploy chạy JS cũ: đã có cơ chế "tải lại để dùng bản mới" chưa (Câu hỏi 10 cũ, vẫn mở, không chặn epic).

## 7. Phản biện

1. **Giải đúng vấn đề chưa?** Có hai nửa: (a) soạn nội dung, (b) đưa tới người dùng. GATE 1 xác nhận cần cả hai: kênh hiện tại là nhắn từng người nên (b) trong app là chỗ bỏ được công (A2 đóng). Bậc 0 "dán chat" bị loại.
2. **Làm nhỏ hơn được không?** Phạm vi đã gọn: không lịch sử, không SSE, không đo, không tắt. Chỗ còn có thể nhỏ hơn là lưu dấu đã xem ở trình duyệt (hướng C, mục 9) — rẻ hơn nhưng trái G2 (nhiều trình duyệt) và khó giữ G3.
3. **Note theo story là đơn vị sai cho người đọc** → đã xử lý: Mục nháp theo story chỉ là đầu vào; đơn vị hiển thị là Đợt phát hành do agent gom, owner duyệt.
4. **"Lỡ đóng là mất"** là cái giá thật của việc bỏ trang lịch sử: modal tự bật lúc người dùng đang vội sẽ bị đóng không đọc. Không có telemetry để biết. Giảm nhẹ: đợt ngắn (2–4 điểm) để đọc trong vài giây; nếu G1 không đạt sau 2–3 lần deploy, replan xem lại trang lịch sử (rẻ khi dữ liệu đợt đã là file).
5. **Không lén đưa đo lường vào.** Dấu đã xem theo tài khoản ở server về kỹ thuật cho biết ai đã đóng modal; không được hiển thị, xuất, hay ghi log theo người (GATE 1: không màn "ai đã xem"). Ghi vào ADR.
6. **Rủi ro nội dung sai.** Agent soạn cuối story (sau verify/review), owner duyệt trong PR; test từ cấm chỉ bắt từ kỹ thuật, không bắt câu sai nghĩa.
7. **Không trùng thứ đã có.** Chưa có cơ chế "có gì mới" trong repo; không mâu thuẫn ADR nào.

**Đề xuất thuật ngữ** (chưa thêm vào `ubiquitous-language.md`): **Mục nháp Có gì mới** (note theo góc người dùng của một story, hoặc "không có note"), **Đợt phát hành** (tập 2–4 điểm đã gom, có cờ phát hành / bỏ qua; đơn vị hiển thị), **Dấu đã xem Có gì mới** (theo tài khoản: đợt nào người này đã đóng), **Mốc Có gì mới** (lúc tạo tài khoản; đợt trước mốc không hiện). Tránh chữ "Release" trần vì đã là "release" của ADR-0026 (thư mục cài).

## 8. Câu hỏi mở

Đã đóng ở GATE 1: 1 (duyệt: owner trong PR), 2 (deploy vài lần/tuần, có bước gom đợt), 3 (kênh: nhắn từng người → cần trong app), 4 (5–20 người, mở hằng ngày), 5 (không lịch sử), 6 (tài khoản mới không thấy đợt cũ), 7 (hai mức đối tượng), 8 (modal tự bật), 9 (bugfix gom "Sửa một số lỗi").

Đóng ở GATE 2: 1 (chọn A), 2 (không viết đợt tay; đợt đầu đến từ story người dùng kế tiếp), 4 (gộp vào epic, story 129). Câu 3 giao analyst/ADR, khuyến nghị ở mục 10. Câu hỏi còn lại cho lộ trình: mục 10, "Câu hỏi còn mở".

## 9. Phương án

### Những điểm gần như cố định (chung mọi hướng)

| Câu hỏi | Chọn | Lý do loại cái kia |
|---|---|---|
| Nơi lưu nội dung đợt | **File trong repo, mỗi đợt một file** (Markdown có phần đầu hoặc JSON — analyst chọn; zod đã có để kiểm), server đọc + kiểm lúc khởi động | Seed vào DB bằng migration: migration không sửa được sau merge (ADR-0008) nên sửa câu chữ phải thêm migration mới; rollback DB làm mất/đổi nội dung; trộn nội dung với schema. Bảng do app tự nạp từ file lúc khởi động: thêm bước đồng bộ, không có lợi gì khi file đã đọc được thẳng |
| Nơi lưu nháp | **Một file nháp theo story** (vd. trong thư mục spec của story); đợt ghi danh sách số story đã gom → "chưa phát hành" = nháp chưa thuộc đợt nào | File chung (CHANGELOG): conflict ở mọi PR song song. Xoá/chuyển nháp khi gom: nhánh khác đang sửa cùng file sẽ conflict, mất dấu vết cho G4 |
| Đợt ↔ deploy | Không gắn; đợt có định danh + ngày + cờ phát hành/bỏ qua | GATE 1 |
| Kiểm từ cấm, kiểm G4 | Unit test chạy trong `pnpm verify` trên file nháp + đợt | GATE 1 |

### Ba hướng

| | **A. Server + modal trước** (khuyến nghị) | **B. Server + tooling trước** | **C. Trình duyệt (localStorage) + modal trước** |
|---|---|---|---|
| Mô tả | Story 1: server đọc file đợt, lọc theo quyền tool + đối tượng + mốc tài khoản, dấu đã xem theo tài khoản (bảng mới, route `self`); modal ở `app/`. Đợt đầu **viết tay** (Câu hỏi 2). Sau đó: agent soạn nháp + bước trong `/feature`/`/bugfix`; agent gom + bước trong `/campaign`; test từ cấm + G4 | Cùng kỹ thuật với A, đảo thứ tự: agent soạn nháp, agent gom, test từ cấm/G4 trước; nháp tích luỹ từ các story đang chạy; modal + server sau, đợt đầu do agent gom | Không bảng, không route ghi: dấu đã xem lưu `localStorage` theo tài khoản (khoá gồm id người dùng); mốc tài khoản lấy từ `created_at` trả kèm phiên; server chỉ phục vụ đợt đã lọc quyền |
| Giá trị tới sớm nhất | Lần deploy ngay sau story 1: người dùng thấy modal, owner thôi nhắn (G1) | Owner có bản gom "đợt này đổi gì" sớm (dùng để nhắn tay), nhưng người dùng chưa thấy gì tới khi xong modal → G1 muộn hơn A khoảng 2–3 story | Như A, sớm hơn chút (story 1 nhỏ hơn) |
| Rủi ro | Định dạng đợt chốt trước khi có agent gom → có thể chỉnh nhẹ khi làm agent (rẻ: chỉ vài file); đợt đầu viết tay tốn chút công owner một lần | Agent viết cho định dạng chưa ai đọc thật; nháp của các story xen giữa chưa có nơi hiện; dễ thành "tooling xong mà chưa ai thấy" | Trái G2: đổi trình duyệt/máy, xoá dữ liệu trình duyệt → modal hiện lại; người dùng LAN nhiều máy thấy lặp. Rollback không ảnh hưởng (điểm cộng duy nhất). Lệch với quyết định GATE 1 "mẫu ADR-0048" |
| Chi phí tương đối | Trung bình: ~4–5 story S/M (1 migration + 1 route `self`) | Như A | Thấp hơn A một chút (bỏ migration + route ghi); tiết kiệm ≈ nửa story |
| Khó đảo ngược | Bảng dấu đã xem (migration chỉ tiến) — nhỏ, đổi được bằng migration sau; định dạng file đợt — dễ đổi khi còn ít đợt | Như A | Chuyển sang server sau: mọi người thấy lại các đợt đã xem một lần (trừ khi chấp nhận mốc mới lúc chuyển) — rẻ nhưng lộ ra người dùng |

### Khuyến nghị: A

- Giá trị người dùng tới ở lần deploy kế tiếp sau story đầu; đó là thứ duy nhất giải đau G1. Tooling không có modal chỉ giải nửa (a) của vấn đề.
- Lưu ở server là đúng quyết định GATE 1 (mốc lúc tạo tài khoản, một lần cho mỗi tài khoản dù nhiều trình duyệt); chênh chi phí với C chỉ khoảng nửa story, ở quy mô 5–20 người không có rủi ro hiệu năng.
- File trong repo cho đợt là lựa chọn duy nhất hợp lý: đi theo zip, sửa câu chữ bằng PR, không conflict, không dính rollback DB.
- Vì điểm cố định đã rõ và A/B chỉ khác thứ tự, **nếu user nhận A thì gộp GATE 2 vào GATE 3** (strategist viết roadmap ngay).

### ADR cần viết (dự kiến, không viết ở đây)
1. Có gì mới: định dạng + vị trí file nháp và file đợt, quy tắc "chưa phát hành", cách server đọc/kiểm lúc khởi động, dấu đã xem theo tài khoản + mốc tài khoản (so theo ngày trên đợt hay lúc app thấy đợt, Câu hỏi 3), hành vi khi rollback, cấm hiển thị/xuất "ai đã xem".

## 10. Lộ trình (hướng A, làm đủ phạm vi — GATE 2)

Số story 122–129 (lúc viết dùng 113–120; đổi số 2026-12-22 vì PR #39 member-self-serve đã merge với 113–121, xem Nhật ký quyết định). Story chỉ thêm vào `docs/product/roadmap.md` sau khi user duyệt (orchestrator làm). Không ghi ngày. Tốc độ quan sát được: epic relevant-inbox, 10 story (103–112) duyệt 2026-12-15, ✅ tới 2026-12-16 (`docs/product/roadmap.md:227-236`, `docs/product/epics/relevant-inbox.md:11-12`) — chỉ để tham khảo, story tooling ở đây nhỏ hơn.

### Ràng buộc thứ tự (từ GATE 2)

- Không có đợt viết tay. **Đợt thật đầu tiên** = nháp của story người dùng kế tiếp (ngoài epic này) chạy qua `/feature` → gom → merge → deploy.
- Vì vậy bước soạn nháp trong `/feature` (123) phải **merge trước khi story người dùng kế tiếp tới bước 7 (PR)** của nó. Nếu story đó xong trước, orchestrator gọi agent soạn nháp bù cho nó (không chờ, không viết tay).
- Modal (126) lên máy thật **trước hoặc cùng** lần deploy mang đợt đầu. Modal lên trước mà chưa có đợt thì không hiện gì: vô hại, nên không cần giữ lại.
- Story tooling và story nền của epic này (122–125, 127, 128) không có thay đổi người dùng thấy → nháp "không có note". 126 và 129 xem Câu hỏi còn mở 2.

### Đường găng

```
122 định dạng + kiểm (ADR) ─┬─▶ 123 agent soạn nháp + bước /feature ─▶ 124 gom đợt (gọi tay) ─┐
                            │                                                                  ├─▶ [story người dùng kế tiếp: nháp → gom → merge → deploy] ═▶ M1 dùng thật
                            └─▶ 125 server: đọc đợt, lọc, dấu đã xem ─▶ 126 modal ────────────┘
                                                                                     126 ─▶ 129 báo bản mới cho tab cũ (M3)
123, 124 ─▶ 127 bước /bugfix + /campaign ─▶ 128 kiểm G4 trong verify (M2)
```

Đường găng: 122 → 125 → 126 (nhánh dài nhất về code app); nhánh tooling 122 → 123 → 124 phải kịp trước PR của story người dùng kế tiếp. 123 và 125 song song được sau 122.

Chuỗi gợi ý cho `/campaign`: 122 → 123 → 125 → 124 → 126 → **dừng: deploy + chờ story người dùng kế tiếp đi hết vòng (M1 dùng thật)** → 127 → 128 → 129. 129 có thể kéo lên ngay sau 126 nếu muốn (độc lập với 127/128).

### Story

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 122 | **Định dạng Mục nháp và Đợt phát hành + kiểm trong `pnpm verify`.** Một file nháp theo story (chỗ đặt gợi ý: thư mục spec của story), một file đợt theo đợt (thư mục trong repo, đi theo zip); thuộc tính của mục: tool (hoặc chung), đối tượng (mọi người có tool / chỉ admin), loại (tính năng / sửa lỗi), câu "giờ bạn làm được gì, ở đâu"; nháp "không có note" kèm lý do; đợt có định danh, ngày, cờ phát hành / bỏ qua, danh sách số story đã gom. Schema một chỗ để server (125) dùng lại. Unit test: mọi file hợp lệ, **danh sách từ cấm** (G5) trên nháp và đợt, đợt chỉ trỏ tới nháp có thật, một nháp thuộc tối đa một đợt. Viết ADR (mục "ADR cần viết" 1), đề xuất thuật ngữ vào `ubiquitous-language.md` | `whats-new` mới (đề xuất, ADR chốt chỗ đặt theo ADR-0028) + `scripts/` kiểm docs | – | S | – |
| 123 | **Agent soạn nháp (model haiku) + bước trong `/feature`.** Agent mới trong `.claude/agents/` (`model: haiku`), chỉ đọc AC trong spec + mục UI / màn hình đổi, không đọc diff; viết Mục nháp theo định dạng 122 hoặc "không có note" + lý do; chạy ở cuối `/feature` sau verify + review, trước GATE 4, nháp nằm trong PR. Thêm mục "Có gì mới" vào `.github/pull_request_template.md` để owner duyệt câu chữ trong PR (không thêm cổng). Không agent review bằng model | tooling (`.claude/agents`, `.claude/skills/feature`, template PR) | – | S | 122 |
| 124 | **Gom Đợt phát hành, gọi tay.** Chế độ gom của agent 123 (hoặc agent haiku thứ hai — analyst chọn): đọc mọi nháp chưa thuộc đợt nào, viết **một file đợt mới** ~2–4 điểm theo góc người dùng, gộp mọi nháp sửa lỗi thành một dòng "Sửa một số lỗi", giữ tool + đối tượng của từng điểm, đặt cờ phát hành / bỏ qua theo lời owner; không sửa/xoá file nháp. Cách gọi cho owner/orchestrator "chuẩn bị merge" (skill nhỏ hoặc mục trong skill có sẵn, analyst chọn) | tooling | – | S | 122, 123 |
| 125 | **Server: đợt chưa xem của tôi + dấu đã xem.** Đọc và kiểm file đợt lúc khởi động (schema 122; đường dẫn đọc từ thư mục release, mục 6 "Cần kiểm chứng"); lọc theo quyền tool (ADR-0031) + đối tượng + **mốc tài khoản** (`created_at`, mẫu ADR-0048) + cờ phát hành; bảng dấu đã xem theo tài khoản (migration mới, ADR-0008); route `{ tool: "app", access: "self" }` lấy đợt chưa xem và đánh dấu đã xem; không route/log nào lộ "ai đã xem". Harness: nhánh fake trỏ thư mục đợt giả, `/__test__` nạp đợt cho e2e. Nếu analyst thấy quá một ngày: tách "đọc + lọc + lấy" và "dấu đã xem" | `whats-new` mới + Identity & Access (chỉ đọc qua ID / port) + `server` | – | M | 122 |
| 126 | **Modal "Có gì mới".** Ở `app/` của web (shell, luật `app → tools → shared`); tự hiện một lần sau đăng nhập / tải trang khi có đợt chưa xem; gộp mọi đợt chưa xem, mới nhất trên, cuộn được; đóng = đã xem (mọi trình duyệt của tài khoản thôi hiện); không có đợt thì không hiện gì; không hiện trên trang đăng nhập / link mời. Bàn phím, focus, Esc theo mẫu modal có sẵn của shell (designer) | shell web (`app/`) | có | M | 125 |
| 127 | **Bước nháp trong `/bugfix` + bước gom trong `/campaign`.** `/bugfix`: lỗi người dùng thấy được → nháp loại sửa lỗi, không thấy → "không có note"; `/campaign`: khi kết thúc chiến dịch (trước PR) gọi gom 124, owner quyết cờ phát hành / bỏ qua | tooling (`.claude/skills/bugfix`, `.claude/skills/campaign`) | – | S | 123, 124 |
| 128 | **Kiểm G4 trong `pnpm verify`:** mọi story ✅ ngoài tập miễn đóng băng lúc bật kiểm (96 story ✅ trước epic; analyst 128 chốt thay cho "số ≥ 122") có Mục nháp hoặc "không có note"; thông báo lỗi chỉ ra số story thiếu | `scripts/` kiểm docs | – | S | 122, 127 |
| 129 | **Báo bản mới cho tab mở từ trước deploy.** Tab đang chạy JS cũ phát hiện server đã là bản khác (gợi ý: so `version` của build-info, ADR-0026, đã có ở trang Tình trạng — analyst chọn cách và lúc kiểm, ví dụ khi tab được focus lại; không thêm chủ đề SSE riêng cho "Có gì mới", GATE 1); hiện gợi ý "Có bản mới — Tải lại", **không tự tải lại**; sau tải lại, modal 126 hiện nếu có đợt chưa xem. Áp cho mọi tool, cả khi không có đợt. Chưa thấy cơ chế này trong `apps/app/web/src` (grep của orchestrator, chưa khẳng định) — analyst kiểm lại trước | shell web (`app/`) + `server` | có | S–M | 126 |

### M1 — Đợt đầu tới người dùng (walking skeleton)

122 → 123 → 124; 122 → 125 → 126; rồi một story người dùng kế tiếp đi hết vòng.

**Xong khi:** 122–126 đã merge và deploy; story người dùng kế tiếp có Mục nháp do agent soạn trong PR; owner/orchestrator gom ra một đợt, owner duyệt câu chữ trong PR, merge, deploy; test từ cấm chạy trong `pnpm verify`.
**Cổng dùng thật:** trên máy Windows thật, **một tính năng mới thật xuất hiện trong modal của người dùng mà owner không phải nhắn riêng** (G1). Kiểm kèm bảng G2/G3: 1 admin + 1 member, hai trình duyệt cho cùng tài khoản (hiện đúng một lần), member không thấy điểm của tool mình không được cấp hay điểm "chỉ admin", tài khoản tạo qua link mời sau ngày của đợt không thấy đợt đó. Ghi số chỗ owner phải sửa câu chữ của đợt đầu (A3, A8) vào Nhật ký khi replan.

### M2 — Workflow đủ và tự kiểm

127 → 128.

**Xong khi:** `/bugfix` sinh nháp (hoặc "không có note"), `/campaign` kết thúc bằng bước gom; `pnpm verify` đỏ nếu một story ✅ ngoài tập miễn đóng băng (128) thiếu nháp.
**Cổng dùng thật:** một chiến dịch hoặc một bugfix người dùng thấy được kết thúc ra một đợt có dòng "Sửa một số lỗi", không ai phải nhớ gọi agent bằng tay.

### M3 — Tab cũ sau deploy

129.

**Xong khi:** tab mở từ trước deploy hiện gợi ý tải lại; tải lại thì modal hiện (nếu có đợt chưa xem).
**Cổng dùng thật:** deploy thật trong lúc một người đang mở app: người đó thấy gợi ý, tải lại, thấy modal. Sau 2–3 lần deploy có đợt: owner xác nhận G1 (`/roadmap replan`).

### Nghiệm thu epic (máy thật)

- [ ] Story người dùng mới có Mục nháp trong PR; owner duyệt câu chữ ở PR, không có cổng mới
- [ ] Gom ra một đợt 2–4 điểm; bugfix thấy được gộp thành "Sửa một số lỗi"; đợt cờ "bỏ qua" không hiện cho ai
- [ ] Lần mở app đầu tiên sau deploy có đợt mới: modal hiện đúng một lần cho mỗi tài khoản, kể cả khi đổi trình duyệt (G2)
- [ ] Nhiều đợt chưa xem gộp trong một modal, mới nhất trên, cuộn được
- [ ] Member không thấy điểm của tool không được cấp, không thấy điểm "chỉ admin"
- [ ] Tài khoản mới tạo qua link mời không thấy đợt trước mốc (G3)
- [ ] `pnpm verify` đỏ khi nháp/đợt có từ cấm (G5) hoặc story ✅ thiếu nháp (G4)
- [ ] Tab mở từ trước deploy: gợi ý tải lại, tải lại thấy modal
- [ ] Không có màn, route, log nào cho biết ai đã xem
- [ ] Owner xác nhận sau 2–3 lần deploy: không phải nhắn riêng ai (G1)

### Đường cắt nếu cần ra sớm hơn

| Có thể dời | Lý do giữ được |
|---|---|
| 129 Báo bản mới | Người dùng mở app hằng ngày (GATE 1); modal hiện ở lần tải trang kế tiếp |
| 128 Kiểm G4 | Owner thấy thiếu mục "Có gì mới" trong PR (template 123) |
| 127 Bước `/bugfix` + `/campaign` | Orchestrator gọi agent soạn / gom bằng tay; bugfix nhỏ thì bỏ qua được |
| 124 phần gọi tự động | Gom tay theo cách gọi của 124 là đủ cho nhịp vài lần/tuần |

**Không nên cắt:** 122 (định dạng + từ cấm: mọi thứ khác đọc theo nó); 123 (không có nó thì không có đợt nào — GATE 2 bỏ đợt viết tay); 125 với dấu đã xem ở server và mốc tài khoản (quyết định GATE 2, G2, G3); lọc theo quyền tool trong 125 (lộ tính năng của tool người đó không được cấp, trái ADR-0031); 126. Không thêm trang lịch sử, SSE, đo sử dụng, màn "ai đã xem" khi làm bất kỳ story nào (GATE 1).

### Khuyến nghị cho "trước mốc so theo gì" (analyst 125 / ADR chốt)

**So với ngày ghi trên đợt** (đặt lúc gom, trước merge). Lý do: tất định, kiểm được bằng file và e2e, không cần lưu thêm trạng thái; không dính rollback DB. Cái giá: tài khoản tạo giữa lúc gom và lúc deploy (thường vài ngày) lỡ đợt đó — chấp nhận được vì người mới thường được owner hướng dẫn trực tiếp. Phương án "lúc app thấy đợt lần đầu" cần bảng ghi lần đầu thấy mỗi đợt, lùi theo rollback (ADR-0027) và khó dựng trong e2e; chỉ đáng nếu owner thấy người mới hay lỡ đợt.

### ADR cần viết (không viết ở đây)

1. **Có gì mới** (viết ở 122, bổ sung ở 125): định dạng + vị trí file nháp và file đợt; quy tắc "chưa phát hành" (nháp chưa thuộc đợt nào); chỗ đặt context `whats-new` theo ADR-0028; server đọc/kiểm đợt lúc khởi động và **hành vi khi file đợt lỗi** trên máy thật (khuyến nghị: bỏ đợt lỗi, log mã, app chạy tiếp); dấu đã xem theo tài khoản + mốc tài khoản (so ngày trên đợt, mục trên); hành vi khi rollback (A7); cấm hiển thị/xuất/log "ai đã xem".
2. **Phát hiện bản mới ở tab đang mở** (129) — chỉ cần nếu cách chọn chạm mọi request (header phiên bản trên `/api/*`) hoặc thêm endpoint chung của shell; nếu chỉ đọc lại build-info sẵn có thì ghi vào ADR 1 hoặc hướng dẫn shell là đủ.

Không cần ADR cho việc dùng model haiku ở agent soạn/gom: là quyết định tooling, ghi trong skill.

### Đề xuất thuật ngữ (bổ sung, chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code gợi ý | Ghi chú |
|---|---|---|
| Có gì mới (context) | `whats-new` | Context cấp app, không thuộc tool nào |
| Mục nháp Có gì mới | `ReleaseNoteDraft` | Một story một nháp, hoặc "không có note" |
| Đợt phát hành | `ReleaseBatch` | Tránh chữ "Release" trần (đã là thư mục cài của ADR-0026) — cân nhắc `WhatsNewBatch` |
| Dấu đã xem Có gì mới | `WhatsNewSeen` | Theo tài khoản, theo đợt |
| Mốc Có gì mới | (dùng `created_at` của tài khoản) | So với ngày trên đợt |
| Bản mới (tab cũ) | `NewVersionAvailable` | So `version` build-info, không phải đợt |

### Câu hỏi còn mở

1. **(Đóng GATE 3: soạn nháp bù)** Story người dùng kế tiếp (đem đợt đầu) là story nào, và có chạy song song với 122–126 không? Nếu nó tới PR trước khi 123 merge, orchestrator gọi agent soạn nháp bù cho nó — user đồng ý cách này không?
2. (Không chặn) Story của chính epic có nháp không: 126 (modal tự giới thiệu chính nó) khuyến nghị "không có note"; 129 (gợi ý tải lại) khuyến nghị **có** một dòng chung. Đồng ý?
3. **(Đóng GATE 3: bỏ đợt + log)** (Analyst 125) File đợt lỗi định dạng trên máy thật (đã lọt verify): bỏ đợt đó + log hay dừng khởi động? Khuyến nghị bỏ đợt + log.
4. (Analyst 129) Gợi ý tải lại hay tự tải lại; kiểm lúc nào (focus lại tab, chuyển trang, theo chu kỳ). Khuyến nghị gợi ý, kiểm khi tab focus lại.
5. (Analyst 124) Một agent hai chế độ (soạn / gom) hay hai agent; cách owner gọi gom (skill riêng hay mục trong `/feature` bước 7 khi "chuẩn bị merge").
