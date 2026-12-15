# Epic: AI core dùng chung trên Messages API (`@anthropic-ai/sdk`) qua LiteLLM, chạy song song `claude -p`, rồi key theo member (claude-sdk-migration)

Trạng thái: approved (GATE 3, 2026-12-09; replan 2026-12-10)
Ngày: 2026-12-09 (replan 2026-12-10)
Slug giữ `claude-sdk-migration` để khỏi đổi link; từ replan 2026-12-10 "SDK" nghĩa là `@anthropic-ai/sdk` (provider `anthropic-api`), không còn là Claude Agent SDK. Các mục 1–10 giữ lời gốc làm lịch sử, chỗ đã hết hiệu lực có ghi chú "(replan 2026-12-10)".
Loại: epic hạ tầng dùng chung (gọi model), không phải tool mới. Chạm `packages/core-translate` (dùng chung với tool dịch chat), tool translator (hàng đợi job, Dịch ngay), Identity & Access (key theo tài khoản), khu Quản trị (hướng dẫn lấy key). Trùng một phần platform 034/035 và mục "Translator sang AI core, ai dùng key nấy" dưới đường cắt của platform.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-09 | discovery — bắt đầu. Ý tưởng (nguyên văn): "bước chuẩn bị để migrate sang AI sdk, tôi nghĩ là hiện tại song song với claude -p để verify claude sdk hoạt động ok trước, rồi mục tiêu là xoá claude -p và chuyển sang dùng claude sdk". SDK = Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`, TypeScript). Lý do: "giống claude code nhưng dùng code typescript để control flow và virtual key tiện hơn là claude -p" | user |
| 2026-12-09 | Bổ sung 1: (1) "virtual key" = **virtual key của LiteLLM**: Agent SDK trỏ proxy LiteLLM (base URL + virtual key) thay vì đăng nhập subscription; tính tiền theo token; key là bí mật (không log, không trả về UI). (2) **Đổi luôn `packages/core-translate`** (kéo theo tool dịch chat) → phải nêu cách giữ tương thích. (3) Mục tiêu mở rộng: member tự thêm virtual key LiteLLM riêng, dùng cho job dịch của họ; trước đó admin verify SDK song song `claude -p`, chỉ admin bật | user (qua orchestrator) |
| 2026-12-09 | Bổ sung 2: (1) Thứ tự: (a) SDK song song `claude -p`, admin bật + verify bằng virtual key LiteLLM của admin → (b) [chưa nêu, Câu hỏi 2] → (c) member thêm key riêng. (2) **Không bắt buộc xoá `claude -p`**, có thể giữ hai cách dịch; phần Agent SDK build thành **AI core dùng chung** cho nhiều tool (prompt-coach, tool dịch chat…); vẫn giữ luật core-translate không import `apps/`. (3) Tính năng mới ở mốc key-member: admin viết **hướng dẫn Markdown** (cách lấy virtual key LiteLLM), member đọc ở trang cài đặt model | user (qua orchestrator) |
| 2026-12-09 | Bổ sung 3: hướng dẫn Markdown có hai cách đưa vào — **nhập tay** (editor trong app) hoặc **import file `.md`**; giới hạn kích thước, chỉ nhận `.md`, sanitize khi render | user (qua orchestrator) |
| 2026-12-09 | Bổ sung 4: có **URL riêng cho Claude** (base URL của LiteLLM proxy / endpoint riêng) → thêm setting **base URL** bên cạnh virtual key. Chưa chốt: admin đặt chung cho cả app hay mỗi member tự đặt kèm key (Câu hỏi 4). URL là host nội bộ: không log ra ngoài, không đưa vào truy vấn web; cần validate (scheme, chặn SSRF) | user (qua orchestrator) |
| 2026-12-09 | GATE 1: (1) Máy công ty xác thực Claude bằng **key**; LiteLLM do **công ty vận hành**; **được phép** gửi nội dung issue qua LiteLLM. (2) AI core trên Agent SDK **thay** hướng "Claude API thuần" của platform 034. Mốc (b) **ngoài epic** (để sau). (3) Member có key thì **tự dịch được** — đảo 031 có chủ ý. (4) Key ở M1 = virtual key LiteLLM của admin, **mã hoá khi lưu** như 035. (5) Hướng điều phối: app tự điều phối theo từng project; số key trong project tăng thì số job dịch song song của project tăng theo. Chưa trả lời: base URL (i)/(ii)/(iii), http hay https | user |
| 2026-12-09 | GATE 1 — **đề xuất của orchestrator, chờ user duyệt ở GATE 1 lần 2**: **một epic, hai mốc** — M1 admin verify SDK song song `claude -p` (key admin), M2 key member + pool key theo project; platform 034/035 trỏ sang epic này (đổi roadmap đã có → cổng duyệt sau). Mô hình pool key theo project (mục 9): góp key có đồng ý, slot theo key, trần toàn máy thắng, chọn key theo lượt, xử lý key lỗi, không tự rơi sang key admin trừ khi admin bật cho project. Strategist đánh giá ở mục 9 | orchestrator (đề xuất) |
| 2026-12-09 | GATE 1 lần 2 — **duyệt discovery**: (1) Duyệt **một epic, hai mốc** với ba điều kiện ở 7.7. (2) Base URL: **(i) một URL chung do admin cấu hình**, LiteLLM chạy **https**. (3) Issue thuộc nhiều project: lấy key từ **project đầu tiên có key khoẻ, theo thứ tự cố định**. (4) Chỉ member **đã góp key vào pool của project** mới được bấm Dịch ở project đó. (5) Hết key khoẻ: **có toast** "issue mới, chưa dịch được". Các ngưỡng `[…]` ở 3.1, 3.4, 9 để điền ở bước roadmap/spec | user |
| 2026-12-09 | options — trình GATE 2: ba phương án cho M1 và cách nối sang M2 (mục 10). Khuyến nghị **Phương án C** (port trước, chọn provider theo project trên luồng thật, so sánh trên bộ mẫu; kho key mã hoá lên M1). Chạy bóng toàn bộ bị loại ở mọi phương án | strategist (đề xuất) |
| 2026-12-09 | GATE 2: user chọn **Phương án A** (port trước, chọn provider **cho cả app**); lý do: "đằng nào cũng ảnh hưởng". Thêm **trang setting của admin có hai radio**: tool dịch dùng **SDK** hoặc **CLI**, chuyển qua lại tức thì — đây là **cơ chế rollback**. Radio là setting cấp app, chỉ admin; đổi radio áp cho **job mới**, job đang chạy chạy nốt (orchestrator). Verify parity bằng bộ mẫu **trước** khi admin bật SDK. Chạy bóng theo mẫu → dưới đường cắt. Bỏ câu "project nào thử trước" (M1 không theo project). M2 chỉ có nghĩa khi radio = SDK → hành vi khi radio = CLI là ràng buộc mốc + câu hỏi cho analyst (11.6) | user (+ ghi chú orchestrator) |
| 2026-12-09 | roadmap — trình GATE 3: mục 11 (M0, M1, M2a, M2b; story 064–081); thay đổi đề xuất với story/mốc đã có ở 11.9 để trình GATE 4 | strategist (đề xuất) |
| 2026-12-09 | GATE 3 — **duyệt lộ trình** 064–081 kèm: (1) 066 chạy song song M0 (không phụ thuộc 064); (2) radio = CLI → nút Dịch của member ẩn hoặc vô hiệu kèm lý do (analyst chốt chi tiết); (3) các ngưỡng T1–T7, 3.4, số ngày chạy SDK trước M2a, giới hạn `.md` để analyst chốt ở spec từng story, trần toàn máy chờ số đo 065 | user |
| 2026-12-09 | GATE 4 — user xác nhận 7 thay đổi ở 11.9; đã sửa `roadmap.md` (mục epic mới, 034/035 gạch + trỏ sang đây, phụ thuộc 036–047), `platform.md` (M4, dòng 126, ba mục "Để sau" chuyển vào M2a, bỏ URL riêng của người dùng), roadmap prompt-coach. **Sửa mục 6 (031):** "member chỉ xem" là ràng buộc **tạm thời khi chưa có AI core**; có AI core thì **mở cho member** — phạm vi mở (chỉ Dịch hay mọi thao tác ghi; mọi member hay chỉ người góp key) chốt ở spec 079. `CLAUDE.md`, ADR-0003, context map đổi ở 066 | user |
| 2026-12-10 | Bổ sung (user, trong campaign): khi thêm key thì **nhập cả tên model** đi kèm. Áp cho 067/068 (key admin + base URL + model) và 073 (key member). Chưa chốt: model theo từng key hay một model chung cấp app (ảnh hưởng khoá cache G16 và độ đồng đều bản dịch trong pool) | user |
| 2026-12-10 | User chốt: **mỗi key chọn model riêng** (key admin ở 067/068, key member ở 073). Hệ quả cho analyst: khoá cache bản dịch phải gồm model (G16); trong pool, model thay đổi theo key được chọn → bản dịch nên ghi model đã dùng; ô model nên gợi ý từ danh sách `claude-*` của gateway (064) + cho gõ tay | user |
| 2026-12-10 | **User chốt đổi provider: `@anthropic-ai/sdk` (Messages API thuần qua LiteLLM, `baseURL` + virtual key) thay Claude Agent SDK** — đảo GATE 1 "SDK = Claude Agent SDK". Lý do: dịch là một lần gọi JSON theo schema, không tool; không spawn process, không settings máy đè, không gói native, có structured output + lỗi có kiểu. 066 giữ nguyên; 064/065/069 → `/roadmap replan` | user |
| 2026-12-10 | **replan 2026-12-10 — áp dụng R1–R7 + 6 câu trả lời**: (R1) 064 đổi phạm vi thành spike Messages API ↔ LiteLLM (G2', `/v1/messages`, G17 structured output, G4 `/v1/models`, G18 TLS/CA/proxy, lỗi rẻ 401/URL sai), bỏ G3; (R2) revert 5 commit WIP Agent SDK + khung (commit `fd1e837`), lockfile sạch agent-sdk; (R3) **bỏ 065**, phần còn giá trị chia vào 064/069/072; (R4) 069 = provider `anthropic-api`; (R5) kéo 072 vào campaign, trước cổng dùng thật M1; (R6) 067 lưu model theo key, 068 kiểm bằng `/v1/models`, 071 nhãn "API (LiteLLM)" / "Claude CLI"; (R7) 077 trần toàn máy = số lần gọi đồng thời tối đa do admin đặt. Trả lời: tên lệnh `litellm-check`; CA/proxy chưa biết → 064 tự kiểm và in gợi ý; G17 fail → JSON qua prompt + zod là cách chính, vẫn báo bên vận hành LiteLLM; rpm/tpm chưa biết → trần mặc định thấp, admin chỉnh; provider ở entry phụ `@app/ai-core/anthropic-api` + peer optional | orchestrator (theo uỷ quyền user) |
| 2026-12-10 | Kết quả 064 chạy thật (user, laptop công ty): g18 pass (không cần CA/proxy ở terminal); g2 pass (Bearer và x-api-key đều chạy → dùng mặc định SDK); `/v1/messages` pass; g17 pass (`output_config.format` chạy → cách chính); authEnforced=yes; model không được phép → 403. G4: key chỉ thấy 1 model alias không theo `claude-*` → lệnh báo âm tính giả, cần user xác nhận model sau alias là Claude. Quyết định: đi tiếp (có điều kiện). Chi tiết: `docs/spikes/litellm-messages-api.md` | user (chạy) / orchestrator (ghi) |
| 2026-12-10 | User: model sau key **có thể là `claude-*` hoặc không** (alias, có thể không phải Claude). Hệ quả: (1) G4 không còn là điều kiện dừng theo tên — model là chuỗi mờ do admin/member nhập, kiểm bằng một lần gọi thật; (2) `litellm-check` sửa phán quyết G4 (bugfix trước 067); (3) 069: model phía sau có thể không phải Anthropic → `output_config` có thể bị LiteLLM từ chối (issue #22963) → provider phải tự lùi sang JSON qua prompt + zod khi bị 400 vì `output_config`; (4) 070 so chất lượng theo từng model đang dùng; (5) 068 ô model nhận tên tuỳ ý, gợi ý toàn bộ `/v1/models` | user |

## 1. Vấn đề

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| V1 | Gọi Claude = ghép cờ CLI rồi parse stdout: `fixedArgs` nối 9 cờ (`claude-cli-runner.ts:30-41`), `findEnvelope` chịu log của script bọc và mảng event `--verbose` (`claude-cli-runner.ts:66-90`), dự phòng tìm JSON trong `result` bằng regex (`claude-cli-runner.ts:93-108`); danh sách cờ cấm có hai bản phải đồng bộ (`cli-config.ts:20-26`, `scripts/diagnose/checks.mjs`) | User (PO) + agent viết code | Runner ~280 dòng + test |
| V2 | Không có lớp gọi model dùng chung: runner nằm trong `core-translate` (gói dịch), tool khác muốn gọi model phải kéo cả gói dịch. prompt-coach 038 đã định gọi `runClaudeCli` (`docs/product/tools/prompt-coach/roadmap.md:71`); platform 034 định dựng port LLM riêng | User + các tool AI sau này | Mỗi nơi tự tính |
| V3 | Mọi bản dịch chạy bằng **một** tài khoản: `claude -p` của admin, xác thực qua settings công ty (`docs/spikes/claude-cli-windows.md`). Chi phí, hạn mức, thông lượng dồn vào một người; không có khái niệm "key của ai" | Admin | Chấp nhận (platform GATE 0/1) |
| V4 | Member đọc được bản dịch nhưng không tự kích hoạt dịch (031: ẩn Dịch ngay, Tải nội dung) | Member | Nhờ admin, chờ poll, hoặc tự dịch ngoài app |
| V5 | Member không biết lấy virtual key LiteLLM ở đâu, thế nào; admin phải giải thích từng người | Admin + member | (Giả định) nhắn tay |

Vẫn còn sau khi thêm Agent SDK (7.1): process con trên Windows, PATH/biến môi trường dưới Task Scheduler, EPERM ở cwd tạm, độ trễ gateway (8–154 giây mỗi lần gọi, `docs/spikes/claude-cli-windows.md`).

(replan 2026-12-10) Với provider `anthropic-api` (Messages API qua LiteLLM) mất process con, PATH, EPERM, settings máy; còn lại: độ trễ gateway, và TLS/CA/proxy khi Node gọi https tới host nội bộ (G18, trước nay GitHub đi qua `gh` nên chưa ai kiểm).

## 2. Người dùng

- **Admin** (user): chạy server, chủ `claude -p`. Mốc (a) là người duy nhất bật provider SDK và verify bằng virtual key LiteLLM của mình. Mốc (c) viết hướng dẫn lấy key cho member.
- **Member**: mốc (c) đọc hướng dẫn, tự nhập virtual key LiteLLM, dùng cho job dịch của họ. Hôm nay chỉ xem (GATE 1, 031) → mốc (c) đổi quyết định đã chốt (Câu hỏi 3).
- **Tool khác dùng AI core**: prompt-coach (M1+, 039), tool dịch chat (ngoài repo, qua `core-translate`), chatbot (rất xa).
- **Agent trong workflow**: luật "luôn qua `runClaudeCli`" trong `CLAUDE.md` và ADR-0003 sẽ đổi thành "luôn qua AI core".

Số member, ai cấp virtual key LiteLLM: **chưa có dữ liệu**.

## 3. Mục tiêu đo được

Ngưỡng để trống `[…]` cho user điền; không có số nào ở đây là đề xuất. **Xoá `claude -p` không còn là mục tiêu bắt buộc**; mục 3.4 là tiêu chí để quyết định giữ hay xoá.

### 3.1 Mốc (a) — admin verify provider SDK

| # | Tiêu chí | Tín hiệu quan sát được | Ngưỡng (user điền) |
|---|---|---|---|
| T1 | Parity bản dịch | Trên bộ issue mẫu giữ ở máy local, provider SDK qua cùng kiểm tra chặt của adapter như CLI (đủ tập id đoạn, chỗ giữ `⟦N⟧` khôi phục nguyên văn, không sót chữ Nhật); admin đọc so sánh cạnh nhau | Số issue mẫu: […]; tỉ lệ qua kiểm tra: […]; số issue chấm "kém hơn" tối đa: […] |
| T2 | Tỉ lệ lỗi | Job lỗi theo mã (hiện có + mã mới cho key/proxy) trong bảng job / log `[translate]`, so với CLI cùng kỳ | Tối đa: […] |
| T3 | Độ trễ | `ms=` trong log mỗi lần gọi; trung vị và xấu nhất so với CLI | Không chậm hơn: […] |
| T4 | Chạy nền | Dịch thật dưới Task Scheduler (ADR-0026) qua nhiều lần khởi động; `pnpm diagnose --scheduler` có mục provider `anthropic-api` + LiteLLM (gồm TLS/CA/proxy, G18) và qua (072, replan 2026-12-10) | Số ngày / lần khởi động không có mã lỗi mới: […] |
| T5 | An toàn không lùi | (replan 2026-12-10) Request của provider `anthropic-api` không có `tools`, không `tool_choice`; key và base URL không vào log, thông báo lỗi, `diagnostic`; kiểm bằng test tự động trên request body dựng ra. (Bản cũ theo Agent SDK: phiên chỉ có công cụ structured output, không MCP/file phiên/`CLAUDE.md`/hook — hết hiệu lực) | Bắt buộc |
| T6 | Không gọi AI thật trong test | `pnpm test`/`pnpm e2e` xanh không mạng, không key | Bắt buộc |
| T7 | Chọn provider bằng cấu hình | Admin đổi provider (`claude-cli` / `anthropic-api`, nhãn "Claude CLI" / "API (LiteLLM)", replan 2026-12-10) không cần deploy; log ghi provider đã chạy | Bắt buộc |
| T8 | Tool dịch chat không vỡ | Tool dịch chat chạy với phiên bản `core-translate` mới không phải sửa code | Bắt buộc |

### 3.2 AI core dùng chung

| # | Tín hiệu |
|---|---|
| A1 | Một tool thứ hai (prompt-coach 039 hoặc tool mẫu trong test) gọi model qua AI core mà **không import** `core-translate` và không biết provider nào đang chạy |
| A2 | Thêm/đổi provider = thêm một adapter + cấu hình, không sửa code tool; hai provider qua **cùng một bộ test hợp đồng** (chạy với fake) |
| A3 | `core-translate` và AI core không import `apps/` (kiểm được bằng typecheck/lint ranh giới) |

### 3.3 Mốc (c) — key theo member + hướng dẫn

| # | Tín hiệu |
|---|---|
| K1 | Member đọc hướng dẫn ở trang cài đặt model, nhập virtual key, kiểm thử OK, kích hoạt job dịch; LiteLLM ghi chi tiêu vào key của member đó (xem trên LiteLLM) |
| K2 | Key không có dạng rõ trong `app.db`, `backups\`, log, `/status`, thông báo lỗi, response API, và không lọt tới hook/MCP của process con; UI chỉ hiện dạng che (cam kết 035) |
| K7 | Base URL: lưu URL sai dạng/scheme không cho phép → bị từ chối kèm lý do; URL đầy đủ không xuất hiện trong log, thông báo lỗi gửi member, hay bất kỳ request nào ra ngoài LAN ngoài chính lần gọi model; key admin không bao giờ được gửi tới URL do member nhập |
| K3 | Key member sai/hết hạn/hết hạn mức → job lỗi với mã riêng, trang Tài khoản hiện "cần nhập lại/hết hạn mức"; không tự rơi sang key admin trừ khi user chọn khác (Câu hỏi 5) |
| K4 | Job của một người không làm người khác chờ quá […] |
| K5 | Bản dịch do key member trả vẫn là tài sản chung theo board (mô hình hai lớp, `platform.md:311`) |
| K6 | Admin tạo/sửa hướng dẫn (gõ tay hoặc import `.md`) trong một lần thao tác; member thấy bản mới ngay lần mở kế tiếp; nội dung có `<script>`, `javascript:` link, HTML lạ → không chạy, không hiện thành phần nguy hiểm (kiểm bằng e2e chống XSS như 008 AC-5) |

### 3.4 Tiêu chí giữ hay xoá provider `claude-cli`

Đề xuất xét lại ở mỗi `/roadmap replan`; ngưỡng do user điền.

| Giữ khi (bất kỳ) | Xoá khi (tất cả) |
|---|---|
| LiteLLM công ty chưa ổn định hoặc không có model Claude cần dùng (D8) | T1–T8 đạt và provider SDK chạy thật […] ngày |
| Cần đường dự phòng của admin khi LiteLLM sập (Câu hỏi 5b) | Log cho thấy provider `claude-cli` **không được gọi** trong […] ngày (không tool, không cấu hình nào chọn nó) |
| Chính sách công ty chỉ cho dữ liệu đi qua gateway của Claude Code (G12) | Tool dịch chat đã chuyển sang AI core hoặc chủ của nó đồng ý |
| Chi phí token qua LiteLLM cao hơn rõ rệt so với cách tính tiền của `claude -p` hiện tại (user đánh giá) | Không còn lý do nào ở cột trái |

## 4. Phạm vi

Sau GATE 1: mốc (a) = **M1**, mốc (c) = **M2**, mốc (b) **ngoài epic** (cột giữ lại để thấy cái gì đã dời đi). M2 thêm pool key theo project (mục 9).

| Hạng mục | M1 — admin, song song | Mốc (b) — ngoài epic, để sau | M2 — key theo member, pool theo project | Ngoài phạm vi |
|---|---|---|---|---|
| AI core | Port gọi model (một lần gọi, JSON theo schema, timeout, huỷ, lỗi phân loại, log trạng thái không nội dung) + provider `claude-cli` (runner hiện tại chuyển vào) + provider `agent-sdk`; fake + bộ test hợp đồng | Đề xuất: tool thứ hai dùng thật (prompt-coach) hoặc ổn định API của port | Credential theo lần gọi (key của chủ job) | Agent loop có tool, streaming (để khi có tool cần) |
| Chỗ đặt | Package mới, xem 5.1 | | | Đổi tên/di chuyển `core-translate` |
| Translator | Adapter `Translator` dùng AI core thay vì gọi runner trực tiếp; admin chọn provider bằng cấu hình | | Member có key được Dịch ngay trên board được cấp; job ghi người yêu cầu/chủ key; quy tắc job poll; chia suất | Chọn provider theo project |
| Kiểm môi trường | `diagnose`, Tình trạng (009), wizard (013b) biết provider SDK + gọi thử LiteLLM | | Kiểm thử key từng người (trang Tài khoản) | |
| Lưu key | Key admin: lưu mã hoá (chung cơ chế với 035) hoặc cấu hình máy chủ (Câu hỏi 4) | | Key mỗi tài khoản mã hoá, khoá chủ ngoài `app.db`/`backups\`, mất khoá chủ → "cần nhập lại" (platform 035) | Hiện lại key sau khi lưu |
| Base URL (LiteLLM / endpoint Claude) | Setting **base URL mặc định** do admin đặt (khu Quản trị hoặc cấu hình máy chủ), đi cùng key admin; nút kiểm thử gọi URL đó; validate khi lưu (URL tuyệt đối, scheme cho phép, không user:pass trong URL, không query/fragment) | | Theo Câu hỏi 4: (i) chỉ dùng URL mặc định của admin, hoặc (ii) member chọn trong **danh sách URL admin cho phép**, hoặc (iii) member tự nhập URL bất kỳ kèm key. Đề xuất (i), lùi (ii); (iii) chỉ khi có lý do (SSRF, 6.2 G15). Platform 035 đã có "URL riêng tuỳ chọn" nhưng xếp **dưới đường cắt** (`platform.md:340`) | Proxy/URL theo từng tool; tự dò URL |
| Hướng dẫn lấy key | | | Admin soạn trong khu Quản trị: **gõ tay** trong editor hoặc **import file `.md`** (chỉ nhận `.md`, giới hạn kích thước […] KB, UTF-8); lưu một bản hiện hành; member đọc ở trang cài đặt model qua renderer markdown dùng chung (ADR-0014, sanitize) | Nhiều phiên bản/lịch sử; mỗi tool một hướng dẫn; tải ảnh lên |
| Cache | Quyết định khoá cache khi đổi provider (`EngineVersion` = `promptVersion` + `configuredModel`, ADR-0009) | | Bản dịch không phụ thuộc key | |
| `core-translate` | Giữ mọi export hiện có; `runClaudeCli`… thành re-export từ AI core (đánh dấu cũ) | | | |
| `claude -p` | **Giữ** song song | | Theo tiêu chí 3.4 | Xoá bắt buộc |

## 5. Ràng buộc

**Kỹ thuật (từ repo)**
- Gọi Claude qua `runClaudeCli`, không tự `spawn`, không gọi AI thật trong test (`CLAUDE.md`, ADR-0003). Epic đổi luật thành "qua AI core" → ADR mới + sửa `CLAUDE.md`.
- `packages/core-translate` không import `apps/` (`CLAUDE.md`, `docs/domain/context-map.md:21`); AI core cũng phải thế (dùng chung ngoài repo).
- Windows, Task Scheduler `Interactive` (ADR-0026); Node trên máy đo được v24.9.0 (S0.1 lần 4).
- Deploy từ zip chạy `pnpm install --frozen-lockfile` trên máy công ty (ADR-0027).
- Claude Code công ty dùng settings riêng: gateway, hooks, xác thực, model custom; hook `UserPromptSubmit` nhận nội dung issue cả với `-p` (S0.1).
- Hàng đợi: một job mỗi issue, `concurrency` mặc định 2 (ADR-0012, ADR-0003).
- Member hôm nay chỉ xem; Dịch ngay, Hàng đợi, Tình trạng chỉ admin, khoá ở server (031, 061).
- Chỉ HTTP trong LAN, rủi ro đã chấp nhận (platform GATE 2): key member đi dạng rõ khi nhập từ máy khác.
- Markdown hiển thị qua một renderer dùng chung: `react-markdown` + `remark-gfm` + `rehype-raw` + `rehype-sanitize`, URL chỉ `http/https/mailto`, CSP `script-src 'self'`, ảnh `referrerpolicy="no-referrer"` (ADR-0014).

**Dữ liệu**
- Nội dung issue là dữ liệu bên thứ ba (prompt injection). Không đưa dữ liệu công ty vào truy vấn web/dịch vụ ngoài; bộ issue mẫu chỉ ở máy local.
- Virtual key là bí mật (lời user; 035).
- **Base URL là host nội bộ** (lời user): không ghi vào log dạng đầy đủ (log chỉ ghi "mặc định"/"riêng" hoặc mã băm ngắn), không trong thông báo lỗi trả về member khác, không đưa vào truy vấn web hay dịch vụ ngoài; chỉ admin thấy URL mặc định đầy đủ trên trang Tình trạng/Quản trị. Platform chạy HTTP trong LAN (GATE 2), LiteLLM nội bộ có thể chỉ có `http://` → chặn `http:` có thể làm hỏng cấu hình thật (Câu hỏi 4). Khi key đi qua base URL do người khác đặt, key bị gửi tới host đó: **không bao giờ** ghép key admin với URL do member nhập.
- Hướng dẫn của admin sẽ chứa **địa chỉ LiteLLM nội bộ** và quy trình công ty → chỉ trả cho người đã đăng nhập (route có `{ tool, access }`), không trên route công khai (như trang tạo tài khoản qua link mời, ADR-0034), không trong log; ảnh/link ngoài trong hướng dẫn làm trình duyệt member gọi ra ngoài (Câu hỏi 4).

### 5.1 AI core: package mới hay trong `core-translate`

| Tiêu chí | (1) Trong `core-translate` | (2) Package mới `packages/ai-core` (đề xuất) |
|---|---|---|
| Tool khác dùng | prompt-coach phải phụ thuộc gói **dịch** | prompt-coach, chatbot, tool dịch chat phụ thuộc đúng thứ cần |
| Tương thích tool dịch chat | Không đổi gì | `core-translate` phụ thuộc `ai-core` và **re-export** `runClaudeCli`, `CliRunFailure`, `loadCliConfig`… → tool dịch chat không sửa code (T8) |
| Dependency nặng (D6, ~381 MB Windows) | Mọi người dùng `core-translate` gánh | Provider `agent-sdk` ở subpath export riêng hoặc package riêng (`ai-core-agent-sdk`), Agent SDK là dependency tuỳ chọn → ai không dùng thì không cài (Cần kiểm chứng với pnpm) |
| Luật phụ thuộc | Giữ | `ai-core` không import `apps/` lẫn `core-translate`; `core-translate` → `ai-core` (một chiều) |
| Chi phí | Thấp nhất | Một package + một ADR; dời runner (file + test) |
| Khó đảo ngược | Tách sau thì đổi import của tool dịch chat | Gộp lại dễ hơn tách |

Port: một hàm "chạy một lần gọi có cấu trúc" (system prompt, user content, JSON schema, timeout, huỷ, credential tuỳ chọn) → kết quả đã validate hoặc lỗi phân loại. Phần dùng chung (validate zod, phân loại lỗi, timeout/huỷ, log, fake, bộ test hợp đồng) viết **một lần**; mỗi provider chỉ dịch tham số sang cờ CLI hoặc tuỳ chọn SDK. Đây là cách giữ hai đường mà không nhân đôi phần lớn chi phí — phần không gộp được ở 7.4.

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện

| # | Dữ kiện | Nguồn |
|---|---|---|
| D1 | Agent SDK là thư viện "chạy binary Claude Code": khởi chạy process con CLI; đóng gói binary native theo nền tảng (optional dependency); `pathToClaudeCodeExecutable` trỏ được `claude` cài riêng; có `spawnClaudeCodeProcess` | [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview), [TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript) |
| D2 | Tuỳ chọn `query()`: `tools`, `allowedTools` (chỉ tự duyệt, không giới hạn), `disallowedTools`, `mcpServers`, `strictMcpConfig` (mặc định `false`), `settingSources` (mặc định mọi nguồn như CLI), `systemPrompt`, `persistSession` (mặc định `true`), `cwd` (mặc định `process.cwd()`), `env` (mặc định `process.env`; truyền vào là thay hẳn), `abortController`, `maxTurns`, `model` | [TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript) |
| D3 | `settingSources: []` tắt settings user/project/local, `CLAUDE.md`, skill; vẫn đọc managed policy, server-managed settings, `~/.claude.json`, auto memory (tắt bằng `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`), connector MCP claude.ai (tắt bằng `strictMcpConfig: true`). Docs cảnh báo không dựa vào mặc định để cách ly | [Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features) |
| D4 | Structured output: `outputFormat: { type: "json_schema", schema }` → `structured_output`; JSON Schema draft-07; SDK tự thêm tool `StructuredOutput`; hết lượt → `error_max_structured_output_retries`; phải kiểm `is_error` và có `structured_output` | [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs) |
| D5 | Agent SDK không có tuỳ chọn riêng cho gateway; truyền `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` (`Authorization: Bearer`) hoặc `ANTHROPIC_API_KEY` (`x-api-key`) qua `env` của từng `query()` | [Connect to an LLM gateway — Agent SDK](https://code.claude.com/docs/en/llm-gateway-connect) |
| D6 | npm (tra 2026-12-09): `@anthropic-ai/claude-agent-sdk` 0.3.337, `engines.node >=18.14.0`, gói chính ~5,4 MB; gói native `-win32-x64` ~381 MB unpacked; peer `zod ^4`, `@anthropic-ai/sdk >=0.93.0`, `@modelcontextprotocol/sdk ^1.29.0`; phát hành gần như hằng ngày (0.3.337 ngày 2026-12-04 → 0.3.341 ngày 2026-12-09) | `npm view` |
| D7 | Có credential gateway thì request tính tiền **theo token** cho chủ credential, không dùng hạn mức subscription; chỉ đặt `ANTHROPIC_BASE_URL` thì login claude.ai đã lưu vẫn là credential | [LLM gateways](https://code.claude.com/docs/en/llm-gateway) |
| D8 | Claude Code không hỗ trợ đi qua gateway tới model không phải Claude | [LLM gateways](https://code.claude.com/docs/en/llm-gateway) |
| D9 | `env` trong file settings thắng biến môi trường cùng tên của process | [Connect to an LLM gateway](https://code.claude.com/docs/en/llm-gateway-connect) |
| D10 | Managed settings có thể ghim đích (`allowedProviders: ["customEndpoint"]` + `ANTHROPIC_BASE_URL`) và `forceLoginMethod`/`forceLoginOrgUUID` không đi chung được với credential gateway | [LLM gateways](https://code.claude.com/docs/en/llm-gateway), [Connect — troubleshooting](https://code.claude.com/docs/en/llm-gateway-connect) |
| D11 | `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` tắt lưu lượng ngoài gateway (kiểm phiên bản, telemetry…) | [Connect — Additional configuration](https://code.claude.com/docs/en/llm-gateway-connect) |
| D12 | "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK" | [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview) |
| D13 | LiteLLM phục vụ định dạng Anthropic `/v1/messages`; virtual key cần PostgreSQL; tài liệu LiteLLM không thống nhất cách truyền key | `docs/product/epics/platform.md` D9, D10 |
| D14 | Đã chốt ở platform: virtual key theo tài khoản, mã hoá, chỉ hiện dạng che, admin máy chủ về kỹ thuật vẫn lấy được key (dòng 14); mô hình hai lớp + dịch song song theo số key dưới đường cắt, còn câu hỏi job poll dùng key ai (dòng 19, 310–313); khuyến nghị sơ bộ AI core dùng SDK gọi API thuần, không Agent SDK (dòng 126) | `docs/product/epics/platform.md` |
| D15 | Renderer markdown dùng chung đã có, sanitize theo schema GitHub, e2e khoá chống XSS | ADR-0014, story 008 |
| D16 | (replan 2026-12-10) LiteLLM ghi hỗ trợ `/v1/messages` (passthrough) cho Anthropic; tài liệu structured output của LiteLLM mô tả đường cũ `output_format` + beta header `structured-outputs-2025-11-13`, không nói rõ `output_config.format` có được chuyển nguyên không | [LiteLLM Anthropic](https://docs.litellm.ai/docs/providers/anthropic), [LiteLLM structured output /v1/messages](https://docs.litellm.ai/docs/anthropic_unified/structured_output) |
| D17 | (replan 2026-12-10) Có báo lỗi 400 "Unknown parameter: 'output_config'" khi LiteLLM proxy chuyển tiếp tới backend không phải Anthropic (v1.81.14); đóng 2026-03-18 kèm PR sửa, không ghi bản phát hành | [BerriAI/litellm#22963](https://github.com/BerriAI/litellm/issues/22963) |
| D18 | (replan 2026-12-10) `@anthropic-ai/sdk` là gói JS thuần (không binary, không process con), đã có trong lockfile trước replan dưới dạng peer của Agent SDK (1.19.0); trên model mới, forced `tool_choice` (any/tool) trả 400 → dùng structured output hoặc JSON qua prompt | `pnpm-lock.yaml` trước `fd1e837`; lời orchestrator (2026-12-10) |

D1–D12 mô tả Claude Agent SDK: giữ làm lịch sử của quyết định ban đầu; từ replan 2026-12-10 không còn là ràng buộc của lộ trình.

### 6.2 Giả định

(replan 2026-12-10) Trạng thái sau khi đổi sang `@anthropic-ai/sdk`:
- **Hết hiệu lực:** G1 (tuỳ chọn khoá phiên), G3 (settings máy đè `env`), G5 dạng cũ (PATH, process con dưới Task Scheduler; phần còn lại là G18), G6 (gói native), G7 (key lộ qua hook/MCP/`env` của process con; rủi ro log/lỗi còn lại phủ bằng test T5 ở 069), G10 dạng cũ (nay tiêm `fetch` vào client, không mạng), G11 (cây process trên Windows; huỷ = `AbortSignal`, unit test ở 069).
- **Đổi:** G2 → **G2'** (bên dưới); G8 hạ rủi ro nhờ lỗi có kiểu (401 thật thấy ở 064, 429/hết budget unit test ở 069); G9 còn nhưng nhẹ (gói JS); G15: app tự gửi request nên chặn được ở tầng socket, nhưng (i) đã chốt nên không đổi gì; G16 quan trọng hơn vì model theo key.
- **Giữ:** G4, G12 (đã gỡ), G13, G14. **Mới:** G17, G18.

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| G2' | (replan 2026-12-10) LiteLLM công ty có endpoint Anthropic `/v1/messages` và nhận virtual key qua `Authorization: Bearer` hoặc `x-api-key` (lưu ý: `@anthropic-ai/sdk` 1.19.0 gửi Bearer cho cả `apiKey` lẫn `authToken`; muốn `x-api-key` phải đặt header tường minh — spec 064) | **Cao** (chặn) | 064: một lần gọi ngắn với mỗi kiểu header, ghi kiểu dùng được |
| G17 | (replan 2026-12-10) LiteLLM chuyển `output_config.format` (structured output) tới model; nếu không → JSON qua prompt + zod là cách chính (đã chốt), vẫn báo bên vận hành LiteLLM | **Cao**, không chặn (có dự phòng) | 064: một lần gọi với `output_config.format`, rồi một lần JSON qua prompt; ghi kết quả từng cách. Phụ thuộc phiên bản LiteLLM và backend phía sau (D16, D17) |
| G18 | (replan 2026-12-10) Node gọi được https tới LiteLLM nội bộ ở terminal **và** dưới Task Scheduler: CA nội bộ (Node mặc định không dùng kho chứng chỉ Windows), proxy công ty (`HTTPS_PROXY`) | **Cao** | 064: kiểm ở terminal, phân loại lỗi TLS/proxy và in gợi ý cấu hình (`NODE_EXTRA_CA_CERTS`, cờ dùng kho chứng chỉ hệ thống của Node — Cần kiểm chứng trên v24.9); 072: kiểm dưới `diagnose --scheduler` |
| G1 | Tổ hợp tuỳ chọn SDK (`tools: []` hoặc tương đương, `settingSources: []`, `strictMcpConfig: true`, `persistSession: false`, `maxTurns` nhỏ, cwd tạm rỗng, tắt auto memory) khoá bằng hoặc hơn cờ ADR-0003 mục 4. Ngữ nghĩa `tools: []` chưa thấy câu khẳng định | **Cao** | Spike: đọc message khởi tạo phiên; test tự động (T5) |
| G2 | LiteLLM công ty nhận request của Agent SDK (định dạng, header, beta field) và virtual key qua `ANTHROPIC_AUTH_TOKEN` hoặc `ANTHROPIC_API_KEY` | **Cao** (chặn) | Spike bằng virtual key admin: một lần gọi qua SDK, ghi phiên bản LiteLLM, biến dùng được; trùng bước chẩn đoán đầu của platform 034 |
| G3 | Cấu hình sẵn trên máy không đè base URL/key của app: settings user có `env` gateway thắng `env` của app (D9) → cần `settingSources: []`; managed settings ghim đích hoặc ép kiểu đăng nhập (D10) thì không tắt được từ SDK | **Cao** (chặn) | Hỏi user/IT (Câu hỏi 1); spike trên máy công ty |
| G4 | LiteLLM có model Claude cần dùng cho key admin và key member (D8) | **Cao** | Liệt kê model bằng virtual key thật |
| G5 | SDK chạy dưới Task Scheduler như `claude -p` (S0.1) | **Cao** | Thêm mục provider SDK vào `diagnose --scheduler` |
| G6 | Máy công ty tải được gói native ~381 MB qua `pnpm install`, hoặc bỏ được gói native và trỏ `claude.exe` đã cài với phiên bản tương thích | **Cao** | Thử cài; ghim phiên bản SDK, chạy với `claude.exe` công ty |
| G7 | Key member truyền qua `env` không lộ: hook/MCP/`apiKeyHelper` (nếu còn nạp, nhất là managed) thừa hưởng `env`; process cùng user Windows đọc được biến môi trường của nhau; stderr/log của CLI có thể in lỗi kèm key | **Cao** (bảo mật nhiều người dùng) | Spike: `settingSources: []`, kiểm không hook nào chạy; grep log/`stderrTail` sau lỗi 401 |
| G8 | Lỗi key (401), hết hạn mức LiteLLM, proxy không tới phân biệt được từ result/exception của SDK (K3) | **Cao** cho mốc (c) | Spike: key sai, key hết budget, URL sai |
| G9 | Provider `agent-sdk` để được ở subpath/package tuỳ chọn mà pnpm không cài cho người không dùng | Trung bình | Thử trong monorepo + một project ngoài giả lập tool dịch chat |
| G10 | Test không gọi AI thật vẫn giữ: fake ở mức port; adapter SDK test bằng tiêm hàm `query` hoặc script giả qua `pathToClaudeCodeExecutable`/`spawnClaudeCodeProcess` (giao thức không công khai → dễ vỡ) | Trung bình | Spike test adapter với `query` tiêm vào |
| G11 | Huỷ bằng `abortController` kết thúc cả cây process trên Windows (006b) | Trung bình | Spike huỷ giữa chừng |
| G12 | Gửi nội dung issue qua LiteLLM được chính sách công ty cho phép (hôm nay đi gateway trong settings Claude Code) | Trung bình | Hỏi user (Câu hỏi 1) |
| G13 | Thông lượng: mỗi job 8–154 giây, `concurrency` 2; nhiều member kích hoạt dịch thì hàng đợi dài, cần chia suất. Một job mỗi issue + bản dịch chung → job không thuộc riêng một người | Trung bình | Chốt quy tắc ở Câu hỏi 5; đo khi có member thật |
| G15 | Nếu member tự nhập base URL (phương án iii): server sẽ gửi request (nút kiểm thử, job dịch qua process Claude Code) tới địa chỉ do member chọn → **SSRF**: dò được dịch vụ trong LAN/loopback (kể cả chính app ở `127.0.0.1`), đọc được khác biệt lỗi/thời gian; thông báo lỗi có thể phản chiếu nội dung trả về. Kiểm tên miền lúc lưu không đủ (DNS rebinding: phân giải lại lúc gọi), và request thật do process Claude Code gửi, app không chặn được ở tầng socket | **Cao** nếu chọn (iii); thấp với (i)/(ii) | Chọn (i)/(ii) để né; nếu (iii): allowlist host do admin đặt, chặn loopback/link-local, thông báo lỗi kiểm thử chỉ trả mã phân loại; spike xem Claude Code có tôn trọng proxy/allowlist nào không |
| G16 | Base URL đổi được mà không đổi khoá cache/`EngineVersion`: hai URL trỏ hai LiteLLM khác nhau có thể ra hai model khác nhau dưới cùng tên model | Thấp | Ghi URL (dạng băm) cùng model thực tế trả về; xét lúc chốt cache ở mốc (a) |
| G14 | Renderer ADR-0014 đủ an toàn cho nội dung do admin viết (tin cậy hơn issue nhưng vẫn coi là không tin cậy: tài khoản admin có thể bị chiếm, file `.md` import từ nguồn ngoài) | Thấp | Dùng lại renderer + e2e chống XSS; server kiểm đuôi `.md`, kích thước, UTF-8 hợp lệ trước khi lưu; không tin `Content-Type` từ trình duyệt |

### 6.3 Cần kiểm chứng

- ~~SDK ghi file ngoài cwd khi `persistSession: false` không; D11 có đủ tắt telemetry không.~~ (hết hiệu lực, replan 2026-12-10)
- ~~Hook `UserPromptSubmit` công ty ở settings user hay managed.~~ (hết hiệu lực, replan 2026-12-10)
- ~~`StructuredOutput` còn được thêm khi `tools: []` không.~~ (hết hiệu lực, replan 2026-12-10)
- ~~Chi phí khởi động mỗi lần gọi SDK so với `claude -p`.~~ (hết hiệu lực, replan 2026-12-10)
- LiteLLM có API trả chi tiêu/hạn mức còn lại của một virtual key không (để hiện "sắp hết hạn mức").
- (replan 2026-12-10) LiteLLM có trả header `retry-after` khi 429/hết budget không (đầu vào cho 078; thiếu thì dùng mặc định admin đặt).
- (replan 2026-12-10) Giới hạn rpm/tpm của virtual key trên LiteLLM (đầu vào cho trần toàn máy ở 077; chưa biết → mặc định thấp, admin chỉnh).

## 7. Phản biện

> (replan 2026-12-10) Mục 7.1 và 7.2 đã thành quyết định: provider đổi sang `anthropic-api` trên cùng port 066 (ADR-0039), không đụng tool. 7.3 hết đối tượng (không còn mặc định mở của Agent SDK; T5 kiểm request body). 7.4–7.9 vẫn đúng. Rủi ro mới thay chỗ: G17 (structured output qua LiteLLM, dự phòng JSON qua prompt sẽ làm tỉ lệ `bad_output` là thứ phải đo ở 070) và G18 (TLS/CA/proxy của Node, chặn T4 nếu không ai kiểm).

1. **Agent SDK vẫn chạy Claude Code bên dưới (D1).** Không bỏ được process con, PATH, settings/hook công ty, gateway chậm, EPERM. Thứ mất đi là ghép cờ + parse stdout (V1). Đổi lại: dependency ~381 MB trên Windows, phát hành hằng ngày (D6), và phải spike lại những thứ S0.1 đã trả giá (G1, G5, G6).
2. **Agent SDK làm "AI core dùng chung" là lựa chọn hẹp.** Nó khoá vào model Claude (D8), trong khi LiteLLM được chọn vì nhiều nhà cung cấp (platform GATE 0). Các tool dự kiến (dịch, review prompt) đều là "một lần gọi, JSON theo schema, không tool" — đúng thứ SDK gọi API thuần (`@anthropic-ai/sdk`, `baseURL` = LiteLLM) làm nhẹ hơn, không binary, không settings máy, fake dễ (platform đã khuyến nghị, D14). Port có provider (5.1) làm việc này **đảo ngược được**: thêm provider `anthropic-api` sau mà không đổi tool. Vì vậy port nên thiết kế theo nhu cầu tool, **không** theo hình dạng API của Agent SDK.
3. **Mặc định của SDK mở hơn runner hiện tại** (D2, D3). Có key nhiều người trong `env` thì quên một tuỳ chọn là vừa lùi chống prompt injection vừa lộ key member cho hook công ty (G7).
4. **Giữ hai đường mãi có giá thật**, port chung chỉ gộp được một phần:
   - Hai mô hình xác thực: `claude -p` dùng settings/đăng nhập/gateway của admin trên máy; SDK dùng virtual key LiteLLM. Hai nơi hỏng, hai loại lỗi, hai dòng trên trang Tình trạng.
   - Hai cấu hình an toàn phải giữ tương đương: danh sách cờ cấm (2 bản) vs bộ tuỳ chọn SDK; mỗi bản Claude Code mới phải kiểm cả hai.
   - Hai fake/adapter test, hai mục `diagnose`, hai cách tính `EngineVersion` cho cache.
   - Hai đường tính tiền: subscription/gateway của admin vs token trên LiteLLM (D7) — khó so chi phí.
   - "Dự phòng" dễ thành đường không ai dùng nhưng vẫn phải bảo trì → tiêu chí 3.4 và tín hiệu "0 lần gọi trong […] ngày" để xoá có căn cứ.
5. **Mốc (c) đảo quyết định đã chốt.** Member dùng key riêng để dịch nghĩa là member được kích hoạt dịch, trái GATE 1/031. "Job của họ" va với một job mỗi issue + bản dịch chung (ADR-0012, D14): job poll, job gộp nhiều người cần quy tắc "key ai trả" — câu hỏi đã ghi ở platform, chưa trả lời.
6. **Trùng platform 034/035.** (GATE 1 đã chốt: Agent SDK thay hướng của 034.) Lưu key member **là** 035. Theo đề xuất của orchestrator, 034/035 trỏ sang epic này; khi đó **không** được dựng kho key thứ hai, M2 dùng lại đúng cam kết của 035 (mã hoá, khoá chủ, dạng che, "cần nhập lại").
7. **Một epic hai mốc hay tách hai epic?** (Cập nhật sau GATE 1.) Đề xuất "một epic, hai mốc" của orchestrator **chấp nhận được**, với ba điều kiện: (a) M1 có điều kiện "Xong khi" riêng (T1–T8, A1–A3) và **dùng thật được một mình**: nếu M2 dừng, M1 vẫn là kết quả trọn vẹn; (b) M2 có cổng duyệt riêng trước khi bắt đầu, vì nó đổi quyền (031), hàng đợi (ADR-0012) và lược đồ (chủ key, pool), những thứ khó đảo ngược hơn hẳn M1; (c) M2 nhiều khả năng **vượt cỡ một mốc** (kho key, pool, điều phối, quyền Dịch cho member, hướng dẫn Markdown, base URL) → lúc lập lộ trình có thể phải chia M2a (key member + pool tối thiểu) và M2b (slot chỉnh được, dự phòng key admin, hướng dẫn, báo trạng thái). Lợi ích thật của một epic: một chỗ cho quyết định về key, không phải đồng bộ hai file.
8. **Hướng dẫn Markdown: làm nhỏ.** Một tài liệu hiện hành, một ô soạn + import `.md`, render bằng renderer có sẵn. Không cần editor WYSIWYG, lịch sử phiên bản, tải ảnh. Hướng còn đơn giản hơn: một link tới trang wiki nội bộ do admin đặt — nhưng user đã chọn Markdown trong app, nên giữ bản nhỏ nhất.
9. **Chạy song song có giá.** Chạy bóng nhân đôi chi phí token trên key admin (D7) và chiếm suất `concurrency`; chọn provider bằng cấu hình thì rẻ, parity chỉ đo trên bộ mẫu.

## 8. Câu hỏi đã chốt và câu hỏi còn mở

### 8.1 Đã chốt (GATE 1, 2026-12-09)

| # | Câu hỏi | Trả lời | Hệ quả cho giả định |
|---|---|---|---|
| 1 | Xác thực, LiteLLM, chính sách dữ liệu trên máy công ty | Xác thực Claude bằng **key**; LiteLLM **do công ty vận hành**; **được phép** gửi nội dung issue qua LiteLLM | G12 đã gỡ. G2, G3, G4 vẫn phải spike: "xác thực bằng key" chưa nói key nằm trong settings user hay managed settings (D9, D10), chưa nói LiteLLM có model Claude nào |
| 2 | Mốc (b); quan hệ với platform 034; chỗ đặt AI core | Agent SDK **thay** hướng "Claude API thuần" của 034; mốc (b) **ngoài epic**. Chỗ đặt package: chưa trả lời riêng → giữ đề xuất `packages/ai-core` (5.1), chốt ở `options` / ADR | Phản biện 7.2 (khoá vào model Claude) vẫn đúng; giữ port theo nhu cầu tool để đảo ngược được |
| 3 | Tách epic; member tự dịch | Member có key **tự dịch được** (đảo 031 có chủ ý). Cách tách: đề xuất "một epic, hai mốc" của orchestrator, **chờ user duyệt** | 7.7 cập nhật |
| 4 | Key admin ở M1 | Virtual key LiteLLM, **mã hoá khi lưu** như 035 | Cơ chế mã hoá + khoá chủ phải có ngay ở M1 (kéo một phần 035 lên M1) |
| 5 | Quy tắc key | Hướng: app tự điều phối theo project, số key tăng thì số job song song của project tăng. Chi tiết: đề xuất của orchestrator, đánh giá ở mục 9 | G13 thay bằng mục 9 |

### 8.2 Đã chốt ở GATE 1 lần 2 (2026-12-09)

Trả lời: (1) duyệt; (2) (i) URL chung do admin cấu hình, https; (3) project đầu tiên có key khoẻ theo thứ tự cố định; (4) chỉ người đã góp key; (5) có toast "issue mới, chưa dịch được". Câu hỏi gốc giữ dưới đây để tra.

1. **(Chặn M2, phạm vi)** Duyệt "một epic, hai mốc" với ba điều kiện ở 7.7 (M1 dùng thật được một mình; M2 có cổng duyệt riêng; M2 có thể chia M2a/M2b)?
2. **(Chặn M1, bảo mật)** Base URL: (i) một URL chung do admin đặt (đề xuất), (ii) danh sách URL admin cho phép, hay (iii) member tự nhập (rủi ro SSRF, G15)? LiteLLM công ty dùng `https://` hay chỉ `http://`?
3. **(Chặn M2, dữ liệu)** Một issue thuộc **nhiều project** (ADR-0021, nhiều-nhiều) nhưng chỉ có một job và một bản dịch: job đó lấy key từ pool của project nào (project đầu tiên, project có key rảnh trước, chia đều)? Xem 9.2 mục 2.
4. **(Chặn M2, quyền)** Member **chưa góp key** nhưng ở project có pool: được bấm Dịch ngay (tiêu key người khác) hay chỉ người đã góp key mới được? Đề xuất: chỉ người đã góp key vào pool của project đó.
5. **Hết key khoẻ, project không bật dự phòng key admin:** issue mới không được dịch nên **không có toast** (toast ghi nhận theo `TranslationReady`, ADR-0016). Chấp nhận, hay cần toast "issue mới, chưa dịch được"? Và điền các ngưỡng `[…]` ở 3.1, 3.4, 9.

## 9. Pool key theo project (đề xuất của orchestrator, strategist đánh giá)

### 9.1 Đề xuất (nguyên ý orchestrator)

- Member **góp** key vào project, đồng ý rõ ràng rằng key của mình trả tiền cho bản dịch dùng chung của cả project.
- Mỗi key đóng góp số slot (mặc định 1, admin chỉnh); concurrency của project = tổng slot của các key khoẻ; có **trần toàn máy** vì mỗi lần gọi SDK spawn một process Claude Code (RAM/CPU trên Windows); trần này thắng. (replan 2026-12-10: provider `anthropic-api` không spawn process; trần toàn máy = **số lần gọi đồng thời tối đa** do admin đặt, mặc định thấp, cân theo rpm/tpm của LiteLLM; không còn đo RAM/CPU.)
- Job (poll hoặc Dịch tay) lấy key rảnh trong pool theo lượt (least-recently-used / round-robin); bản dịch vẫn dùng chung, một job mỗi issue.
- Key lỗi 401/403 → đánh dấu hỏng, báo chủ key; 429/hết budget → tạm nghỉ có thời hạn, job thử key khác; hết key khoẻ → job chờ, có báo. Không tự rơi sang key admin trừ khi admin bật cho project.
- Member rời project hoặc xoá key → slot biến mất, job đang chạy chạy nốt.

### 9.2 Đánh giá

**Đồng ý về hướng.** Mô hình này khớp mô hình hai lớp đã ghi ở platform (bản dịch chung theo board, job gắn chủ key; `platform.md:311`) và mục "dịch song song theo số key" (`platform.md:313`). Hạn mức chi tiêu nằm sẵn ở LiteLLM (budget theo virtual key), nên app không phải tự tính tiền. Phản biện và chỗ cần bổ sung:

1. **Trần toàn máy phải chia giữa các project.** Nếu chỉ có "trần thắng", project có nhiều key sẽ chiếm hết suất và project ít key bị đói. Cần một quy tắc xếp lượt **giữa các project** (vd. lần lượt từng project có job chờ), không chỉ giữa các key trong một project. Giá trị trần chưa có số đo: RAM/CPU của một process Claude Code trên laptop chưa ai đo (S0.1 chỉ đo thời gian) → cần đo ở M1 trước khi chốt. (replan 2026-12-10: không còn process mỗi lần gọi; trần = số lần gọi đồng thời, mặc định thấp do admin chỉnh, không cần đo RAM.)
2. **Issue nhiều project** (ADR-0021): một job, một bản dịch, nhưng nhiều pool có thể trả tiền. Chưa có quy tắc thì cùng một issue có thể bị tính vào pool khác nhau tuỳ thời điểm, khó giải thích với người góp key (Câu hỏi 3).
3. **Lỗi do key không được đốt lượt thử của job.** Hàng đợi hôm nay có `maxAttempts` và retry có backoff (`translationQueue`, 006c). Nếu 401/429 tính như lỗi job thì một key hỏng làm job lỗi vĩnh viễn trong khi pool còn key khác. Cần tách "lỗi của key" (đổi key, không tính lượt) khỏi "lỗi của job" (`bad_output`, `input_too_large`, tính lượt).
4. **Một job dùng một key cho mọi lần gọi con.** Job dài bị chia lô (`chunking.ts`, spec 001) thành nhiều lần gọi tuần tự; đổi key giữa chừng làm chi phí của một bản dịch rải ra nhiều người. Đề xuất: giữ key cho cả job, chỉ đổi key khi lần gọi con lỗi do key.
5. **Cache trúng không tiêu key.** `CachingTranslator` (ADR-0009) bỏ qua engine khi trúng cache; chỉ giữ slot khi thật sự gọi engine, nếu không thì slot bị chiếm vô ích.
6. **"Key khoẻ" cần cách kiểm không tốn token.** Kiểm bằng một lần gọi model là tiêu tiền của chủ key. Cần kiểm chứng LiteLLM có endpoint thông tin key hoặc danh sách model dùng được bằng virtual key (6.3). Thời gian tạm nghỉ sau 429: SDK có lộ `Retry-After` hay không là chưa biết (G8) → cần giá trị mặc định do admin đặt.
7. **Đồng ý góp key phải có thể rút lại, có dấu vết.** Lưu lúc nào, ai, góp vào project nào; rút lại thì slot biến mất (như đề xuất). Người góp key nên thấy **job nào đã dùng key của mình** (không thấy nội dung người khác yêu cầu ngoài board họ được cấp) — khớp "member chỉ thấy job của mình" ở mô hình hai lớp. Admin thấy hết.
8. **Mất toast khi hết key** (Câu hỏi 5): giá trị cốt lõi của translator là toast issue mới kèm bản dịch (ADR-0016). Pool rỗng hoặc mọi key hết budget thì im lặng. Ít nhất trạng thái "pool không còn key khoẻ" phải hiện cho admin và người góp key.
9. **Slot chỉnh được là phần có thể dời.** Bản tối thiểu: mỗi key đúng 1 slot, trần toàn máy, xếp lượt giữa project rồi giữa key, xử lý lỗi key. Slot > 1 do admin chỉnh và dự phòng key admin theo project để M2b. Lý do: virtual key LiteLLM có thể có giới hạn rpm/tpm riêng; slot > 1 dễ gây 429 hàng loạt khi chưa có số đo.
10. **Khó đảo ngược:** lược đồ chủ key trên job, bảng pool (key ↔ project, slot, đồng ý), và ngữ nghĩa "góp key = trả tiền cho cả project". Đổi sau khi member đã góp key là đổi cam kết với người dùng → cần ADR trước khi code M2.

### 9.3 Tín hiệu đo được bổ sung cho M2

| # | Tín hiệu | Ngưỡng (user điền) |
|---|---|---|
| P1 | Project có N key khoẻ chạy được tối đa min(N × slot, phần trần chia cho project) job cùng lúc; thêm/bớt một key thì suất đổi ở job kế tiếp, không cần khởi động lại | Bắt buộc |
| P2 | Một key 401 hoặc 429 không làm job lỗi khi pool còn key khoẻ; job không mất lượt thử vì lỗi key | Bắt buộc |
| P3 | Hai project cùng có job chờ thì cả hai đều được chạy trong […] phút, dù một project có nhiều key hơn | […] |
| P4 | (replan 2026-12-10) Chạy đủ trần toàn máy (số lần gọi đồng thời tối đa) không gây 429 hàng loạt trên LiteLLM. (Bản cũ: giữ RAM/CPU laptop dưới ngưỡng — hết hiệu lực) | […] |
| P5 | Người góp key xem được danh sách job đã tiêu key của mình; rút key → không job mới nào dùng key đó | Bắt buộc |

## 10. Phương án (options, trình GATE 2)

Phạm vi: cách đi qua **M1** (admin verify provider SDK song song `claude -p`) và cách M1 nối sang **M2** (key member, pool theo project). Không phải AC, không phải danh sách story.

### 10.1 Chung cho mọi phương án

**M0 — spike trên máy công ty, đứng đầu ở mọi hướng.** Không viết code sản phẩm trước khi có kết quả M0.

| Hỏi | Giả định | Đầu ra cụ thể |
|---|---|---|
| Agent SDK gọi được LiteLLM công ty (https) bằng virtual key admin; biến nào dùng được (`ANTHROPIC_AUTH_TOKEN` hay `ANTHROPIC_API_KEY`); phiên bản LiteLLM | G2 | Một lần gọi OK, ghi mã + số đếm, không in key/URL đầy đủ |
| Key/URL trong settings user hoặc managed settings có đè/chặn `env` của app không; `settingSources: []` còn xác thực được không | G3 | Bảng: cấu hình nào thắng, có managed settings không (D9, D10) |
| LiteLLM có model Claude nào cho virtual key | G4 | Danh sách tên model |
| Phiên khoá đủ chặt (tool, MCP, file phiên, `CLAUDE.md`, hook) | G1, G7 | Kết quả đọc message khởi tạo phiên; có hook nào chạy không |
| Dưới Task Scheduler; `pnpm install` gói native; huỷ giữa chừng; phân loại lỗi 401/429/URL sai | G5, G6, G10, G11, G8 | Mục mới trong `diagnose`, ghi vào một file spike trong `docs/spikes/` |
| RAM/CPU của một process Claude Code khi dịch | P4 | Số đo trên laptop, đầu vào cho trần toàn máy |

> (replan 2026-12-10) Bảng trên là M0 theo Agent SDK, giữ làm lịch sử. M0 mới chỉ còn 064 (spike Messages API ↔ LiteLLM, lệnh `litellm-check`): G2', `/v1/messages`, G17, G4, G18, lỗi rẻ 401/URL sai. G1/G3/G5/G6/G7/G11 và đo RAM/CPU hết đối tượng; 065 bỏ. Đường lùi mới ở 11.2 ("Điểm dừng sau 064").

**Đường lùi nếu M0 fail:** G3 fail (managed settings ghim đích hoặc ép đăng nhập) hoặc G4 fail (không có model Claude) → Agent SDK không dùng được trên máy này; dừng epic, trình user hai lựa chọn: provider gọi API thuần (`@anthropic-ai/sdk` → LiteLLM) trên cùng port, hoặc giữ `claude -p` và chỉ làm M2 bằng `env` theo lần gọi. Phương án nào có port tách sẵn thì lùi rẻ hơn (lý do chính của khuyến nghị).

**Loại ở mọi phương án: chạy bóng toàn bộ** (mỗi job gọi cả hai provider): nhân đôi token trên key admin (D7), chiếm suất `concurrency` vốn đã chậm (8–154 giây mỗi lần gọi), cần chỗ lưu bản dịch bóng. Giá trị thêm so với "bộ mẫu + một project chạy thật" không đủ bù.

**Không đổi ở mọi phương án:** `claude -p` giữ song song (3.4); tool dịch chat không phải sửa code (T8); không gọi AI thật trong test (T6); key và base URL đều không vào log (5).

### 10.2 Ba phương án

**A — Port trước, chọn provider toàn cục, so sánh trên bộ mẫu.**
M0 → tách `packages/ai-core` (port + provider `claude-cli` = runner hiện tại dời sang, `core-translate` re-export; thuần refactor, test cũ giữ hành vi) → kho key mã hoá + setting base URL (phần lõi của 035, cho key admin) → provider `agent-sdk` → admin chọn provider **cho cả app** bằng cấu hình → lệnh so sánh trên bộ issue mẫu local → bật SDK cho cả app một thời gian.
Nối M2: pool key gắn vào kho key đã có; điều phối theo project là phần mới hoàn toàn ở M2.

**B — SDK thẳng trong `core-translate`, rút `ai-core` sau.**
M0 → thêm adapter dịch dùng Agent SDK cạnh `ClaudeCliTranslator` trong `core-translate`, key admin mã hoá (bắt buộc theo GATE 1 mục 4) → chọn provider toàn cục → bộ mẫu → dùng thật. Tách `ai-core` khi prompt-coach (hoặc M2) cần.
Nối M2: phải tách `ai-core` trước hoặc trong M2, tức dời file và import hai lần.

**C — Port trước, chọn provider theo project trên luồng thật (khuyến nghị).**
Như A cho tới provider `agent-sdk`, khác ở cách verify: setting **provider theo project** (mặc định `claude-cli`); admin bật `agent-sdk` cho **một project ít rủi ro** trước, đọc log so với các project còn lại, mở dần; lệnh so sánh trên bộ mẫu vẫn giữ để chấm parity (T1). Issue thuộc nhiều project dùng setting của project đầu tiên theo thứ tự cố định (cùng quy tắc đã chốt cho pool, GATE 1 lần 2 mục 3).
Nối M2: "nguồn key của project" ở M1 là key admin; M2 thay bằng pool của project, key admin thành một key góp vào pool (dự phòng chỉ khi admin bật cho project, đã chốt). Điều phối theo project, quy tắc issue nhiều project, chỗ đặt setting đều đã có từ M1.

### 10.3 So sánh

| | A — Port trước, toàn cục | B — SDK trong `core-translate` trước | **C — Port trước, theo project** |
|---|---|---|---|
| Giá trị tới sớm nhất | Muộn hơn B: refactor + kho key trước khi admin chạy SDK lần đầu | **Sớm nhất**: admin dùng SDK ngay sau M0 + một adapter | Như A, nhưng bản dịch thật qua SDK tới sớm và **an toàn hơn** (một project, không cả app) |
| Chất lượng bằng chứng parity | Bộ mẫu + giai đoạn bật toàn cục (đổi một lần, khó so cùng kỳ) | Như A | Bộ mẫu + **so cùng kỳ** giữa project SDK và project CLI trên luồng thật |
| Rủi ro | Thấp; bật toàn cục là bước nhảy lớn, lỗi ảnh hưởng mọi project | **Cao**: Agent SDK (~381 MB Windows, D6) vào thẳng gói tool dịch chat dùng (G9, T8); port mọc theo hình translator, prompt-coach khó dùng; tách sau là refactor lớn trên mã đang chạy | Thấp; thêm một setting và quy tắc chọn theo project (lỗi cấu hình chỉ hỏng một project) |
| Chi phí tương đối | Trung bình | Thấp ở M1, **cao nhất** tính cả M2 (làm hai lần) | Trung bình, hơn A một chút (setting theo project, hiển thị provider trên Tình trạng theo project) |
| Đường lùi khi M0 fail (G3/G4) | Rẻ: thêm provider API thuần trên port có sẵn | Đắt: chưa có port, phải tách trước | Rẻ như A |
| Khó đảo ngược | Ranh giới `ai-core` + API re-export cho tool dịch chat; lược đồ kho key (migration đã merge không sửa, ADR-0008) | Dependency đã vào `core-translate`: tool dịch chat nâng cấp là kéo theo, rút ra khó | Như A + lược đồ setting theo project (sẽ thành chỗ neo pool ở M2 → muốn đúng ngay, cần ADR) |
| Khớp M2 | Trung bình: điều phối theo project làm mới ở M2 | Kém | **Tốt nhất**: M2 chỉ đổi "nguồn key" của project từ key admin sang pool |
| Kho key mã hoá (phần 035) | Lên M1 | Lên M1 (bắt buộc), nhưng nằm trong `core-translate` hoặc app — chỗ đặt dễ phải dời | Lên M1, chỗ đặt dứt khoát (Identity & Access phía app, AI core chỉ nhận credential theo lần gọi) |

### 10.4 Khuyến nghị: Phương án C

1. **Đường lùi rẻ là quan trọng nhất ở đây.** M0 có ba giả định chặn (G2–G4) chưa kiểm; nếu Agent SDK không chạy được trên máy công ty, port tách sẵn cho phép đổi sang provider API thuần mà không đụng translator. B mất lợi thế này.
2. **Bằng chứng tốt hơn với giá thấp hơn chạy bóng.** Một project chạy SDK trên luồng thật, so cùng kỳ với project chạy CLI, cộng bộ mẫu cho parity: không nhân đôi token, lỗi chỉ ảnh hưởng một project.
3. **M2 là điều phối theo project.** C đặt sẵn đúng trục đó ở M1 (setting theo project, quy tắc issue nhiều project), nên M2 là thay nguồn key chứ không dựng lại điều phối.
4. **Kho key mã hoá lên M1** là bắt buộc theo GATE 1 mục 4 ở mọi phương án; C đặt nó ở phía app (Identity & Access), AI core chỉ nhận credential theo từng lần gọi → `ai-core` và `core-translate` không biết lưu trữ, giữ luật không import `apps/`.
5. **Cái giá phải chấp nhận:** admin chạy SDK thật muộn hơn B (sau refactor + kho key); lược đồ setting theo project và kho key là quyết định khó đảo ngược, phải có ADR trước khi code.

**Biến thể tuỳ chọn (dưới đường cắt):** chạy bóng **theo mẫu** (vd. một phần nhỏ job của một project CLI cũng chạy SDK, chỉ để so, không hiển thị) — chỉ thêm nếu bộ mẫu + project thật vẫn chưa đủ để chấm T1; cần chỗ lưu kết quả bóng (migration) nên không mặc định.

### 10.5 ADR cần viết nếu chọn C (lúc lập lộ trình)

1. AI core: `packages/ai-core`, port và provider, `core-translate` re-export, luật thay ADR-0003 và câu trong `CLAUDE.md`.
2. Cấu hình an toàn của provider `agent-sdk` (bộ tuỳ chọn bắt buộc, kiểm bằng test trên message khởi tạo phiên).
3. Kho key + base URL: mã hoá khi lưu, khoá chủ, dạng che, quan hệ với 035 (thay hay hiện thực 035).
4. Provider và nguồn key theo project, quy tắc issue nhiều project (neo cho pool ở M2).

### 10.6 Câu hỏi cho GATE 2

1. Chọn **C** (khuyến nghị), A hay B?
2. Project nào làm project thử đầu tiên cho provider SDK (ít issue, ít rủi ro)? Hay để admin chọn lúc chạy?
3. Biến thể "chạy bóng theo mẫu" để dưới đường cắt — đồng ý?

> GATE 2 (2026-12-09): user chọn **A**, không chọn khuyến nghị C. Phần "theo project" của C không vào M1; radio SDK/CLI cấp app thay cho bật dần theo project.

## 11. Lộ trình (roadmap, trình GATE 3)

Theo Phương án A + radio SDK/CLI (GATE 2). Không ghi ngày. Tốc độ quan sát được: chưa tính, vì chưa có story nào của epic này có Workflow log; không dùng số của epic khác.

**(replan 2026-12-10)** Provider mới là `anthropic-api` (`@anthropic-ai/sdk`, Messages API qua LiteLLM); radio có hai lựa chọn "API (LiteLLM)" / "Claude CLI". 065 bỏ; 064, 069, 072, 077 đổi phạm vi; 067, 068, 071 bổ sung model theo key. Tiến độ: 066 ✅; 064 bản WIP theo Agent SDK đã revert (`fd1e837`), analyst viết lại spec.

Nguyên tắc sắp xếp:
1. **Rủi ro trước:** M0 spike trên máy công ty; **điểm dừng** sau 064 nếu G3/G4 fail.
2. **Giá trị sớm:** cổng dùng thật của M1 là lần đầu admin bật radio SDK cho dịch thật, sau khi bộ mẫu qua parity.
3. **Story vừa một lượt `/feature`:** cỡ S (≈ nửa ngày) hoặc M (≈ một ngày); cái L đã tách.
4. M2a/M2b mỗi cái có **cổng duyệt riêng** trước khi bắt đầu (điều kiện b của 7.7).

Số story: tiếp nối số lớn nhất đang dùng trong repo là 063 (`docs/features/063-members-compact-table`; các roadmap dùng tới 063) → epic này dùng **064–081**.

### 11.1 Đường găng

(replan 2026-12-10)

```
M0:  064 (Messages API ↔ LiteLLM: header, /v1/messages, structured output, /v1/models, TLS) ──[ĐIỂM DỪNG: G4 fail hoặc không có /v1/messages]
M1:  066 ✅ ─┬─▶ 069 (provider anthropic-api) ─▶ 070 (parity bộ mẫu) ─▶ 071 (radio API/CLI) ─▶ 072 (diagnose --scheduler, TLS) ═▶ [cổng dùng thật M1] ══▶ [M1 xong]
     064 ────┴─▶ 067 (kho bí mật AI: key + base URL + model theo key) ─▶ 068 (trang Cài đặt AI) ──▲ (vào 071)
M2a: [cổng duyệt M2a] ─▶ 073 (key member) ─▶ 075 (pool, góp key) ─▶ 076 (chủ key trên job) ─▶ 077 (suất chạy, trần = số lần gọi đồng thời) ─▶ 078 (lỗi key, toast) ─▶ [M2a xong]
                              └─▶ 074 (hướng dẫn Markdown)            └─▶ 079 (member góp key được Dịch, xem job của key mình)
M2b: [cổng duyệt M2b] ─▶ 080 (slot chỉnh được) · 081 (dự phòng key admin theo project)
```

Đường găng: **064 → 069 → 070 → 071 → 072** (M1); **073 → 075 → 076 → 077 → 078** (M2a). 066 ✅. 067 → 068 chạy song song với 069 sau điểm dừng của 064; 069 chỉ cần kết quả G17 của 064. 072 kéo lên trước cổng dùng thật M1 vì nhận phần kiểm Task Scheduler (G18) của 065 đã bỏ. Bản cũ (theo Agent SDK): 064 → 065 → 069 → 070 → 071.

### 11.2 M0 — Spike trên máy công ty

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 064 | (replan 2026-12-10) Spike Messages API ↔ LiteLLM: lệnh chẩn đoán `litellm-check` (kiểu `github-check`) gọi LiteLLM https bằng virtual key admin, không qua Agent SDK: header nào dùng được (`x-api-key` hay `Authorization: Bearer`; G2'); có `/v1/messages` không, một lần gọi ngắn với model admin nhập; structured output `output_config.format` có qua LiteLLM không, rồi thử JSON qua prompt (G17); danh sách model `GET /v1/models`, không tốn token (G4); TLS/CA/proxy của Node, lỗi phân loại kèm gợi ý cấu hình (G18); lỗi rẻ: token giả → 401, URL sai → không tới được. Bỏ G3 và phép thử mồi. In mã + số đếm, không in key, URL đầy đủ hay nội dung. Kết quả ghi vào một file mới trong `docs/spikes/` (tên trung tính, vd. `litellm-messages-api.md`). Dùng lại được từ bản WIP đã revert (`fd1e837`): đầu vào argv/hỏi ẩn/kiểm base URL, băm URL, dòng kết quả, model của gateway, khung phán quyết | AI (spike) | – | M | – |
| ~~065~~ | **bỏ (replan 2026-12-10).** Khoá phiên (G1, G7), gói native (G6), cây process (G11), RAM/CPU (P4) hết đối tượng khi không còn process Claude Code. Phần còn giá trị: lỗi 401/URL sai → 064; 429/hết budget, huỷ, timeout, retry → 069 (unit test); chạy dưới Task Scheduler (thu về TLS/proxy, G18) → 072 | – | – | – | – |

**Điểm dừng sau 064 (replan 2026-12-10):**
- **Dừng epic** khi G4 fail (không có model Claude) hoặc LiteLLM không có `/v1/messages` → trình user: provider khác trên cùng port (endpoint OpenAI-compatible của LiteLLM) hoặc giữ `claude -p`.
- **Chưa dừng** khi G2' fail do cấu hình LiteLLM → nhờ bên vận hành LiteLLM.
- **Chưa dừng** khi G17 fail → JSON qua prompt + zod là cách chính của 069 (đã chốt), vẫn báo bên vận hành.
- **Chưa dừng** khi G18 fail → sửa cấu hình CA/proxy theo gợi ý của lệnh, ghi vào hướng dẫn vận hành.

**Xong khi (replan 2026-12-10):** file spike ghi đủ kết quả G2', `/v1/messages`, G17, G4, G18 + hai lỗi rẻ; lệnh chạy được ở terminal trên máy công ty; quyết định đi tiếp/dừng ghi vào Nhật ký; có đầu vào cho 067 (kiểu header), 069 (structured output hay JSON qua prompt) và 068 (danh sách model).

**Cổng dùng thật:** không có (spike). Đầu ra là quyết định đi tiếp hay dừng.

### 11.3 M1 — AI core + provider SDK + radio (admin)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 066 | Tách `packages/ai-core`: port "một lần gọi có cấu trúc" (system prompt, nội dung, JSON schema, timeout, huỷ, credential tuỳ chọn) + provider `claude-cli` (dời runner, cấu hình CLI, fake); `core-translate` re-export API cũ, `ClaudeCliTranslator` đi qua port; bộ test hợp đồng chạy với fake; **không đổi hành vi**; sửa luật "luôn qua `runClaudeCli`" trong `CLAUDE.md` thành "qua AI core" | AI core (mới) / Translation | – | M | – (song song M0, GATE 3) |
| 067 | Kho bí mật AI phía app: lưu virtual key + base URL **của app** (admin) + (replan 2026-12-10) **model theo key** và kiểu header theo kết quả G2' của 064, mã hoá khi lưu, khoá chủ ngoài `app.db` và `backups\`, mất khoá chủ → "cần nhập lại"; base URL kiểm hợp lệ (https, URL tuyệt đối, không user:pass, không query/fragment); API chỉ trả dạng che; key/URL không vào log, `/status`, thông báo lỗi. Hiện thực phần lõi của platform 035 cho admin | Identity & Access / AI (phía app) | – | M | 064 |
| 068 | Trang **Cài đặt AI** trong khu Quản trị (chỉ admin): nhập/thay/xoá key, đặt base URL, nút kiểm thử (gọi qua provider, chỉ trả mã phân loại), hiện dạng che; (replan 2026-12-10) ô model gợi ý từ `GET /v1/models` + cho gõ tay, kiểm thử bằng `/v1/models` (không tốn token), một lần gọi ngắn là tuỳ chọn | Quản trị (UI) | có | S | 067 |
| 069 | (replan 2026-12-10) Provider **`anthropic-api`** trong `ai-core`, entry phụ `@app/ai-core/anthropic-api`, `@anthropic-ai/sdk` là peer optional (tool dịch chat không bị kéo theo): `baseURL` + key + model theo từng lần gọi (port nới thêm `model`, cộng thêm không phá, ADR-0039 mục 4); JSON qua prompt + zod là cách chính nếu G17 fail, structured output `output_config.format` nếu G17 qua; **không** dùng forced `tool_choice`; timeout/`maxRetries` tường minh; `AbortSignal` → `aborted`; lỗi có kiểu → lý do mới của `AiCallFailure` (key sai, hết hạn mức/429, không tới được, output sai); test bằng `fetch` tiêm vào client, không mạng; qua bộ test hợp đồng; T5 = test request body không có `tools`/`tool_choice`, key/URL không vào log/lỗi. (Bản cũ: provider `agent-sdk` với bộ tuỳ chọn khoá từ 065) | AI core | – | S–M | 066, 064 |
| 070 | Lệnh so sánh parity trên bộ mẫu (kiểu `translate-issue`): chạy cả hai provider trên thư mục issue mẫu ở máy local, cùng kiểm tra chặt của adapter, xuất báo cáo cạnh nhau cho admin chấm (T1) + số lỗi/độ trễ (T2, T3); dữ liệu không ra khỏi máy ngoài lần gọi LiteLLM | Translation (CLI) | – | M | 069, 067 |
| 071 | **Radio SDK/CLI** (replan 2026-12-10: nhãn "API (LiteLLM)" / "Claude CLI", giá trị `anthropic-api` / `claude-cli`; khoá cache gồm provider **và model**, G16) trên trang Cài đặt AI (setting cấp app, chỉ admin): composition root chọn provider dịch theo setting **cho mỗi job mới**, job đang chạy chạy nốt; mặc định CLI; chọn SDK khi kho chưa có key hợp lệ → từ chối kèm lý do; log `[translate]` ghi provider; quyết định khoá cache (`EngineVersion`) theo provider; cập nhật hướng dẫn tool translator + vận hành | Translation (phía app) / Quản trị (UI) | có | M | 069, 068 |
| 072 | Kiểm môi trường biết provider: `diagnose` (kể cả `--scheduler`), trang Tình trạng (009) và bước kiểm của wizard (013b) hiện provider đang chọn và kiểm provider đó (SDK: gọi thử LiteLLM; CLI: như cũ), không in key/URL đầy đủ. (replan 2026-12-10) **Kéo lên trước cổng dùng thật M1**; nhận phần Task Scheduler của 065: mục `anthropic-api` gọi HTTPS tới LiteLLM trong ngữ cảnh Task Scheduler, phân loại TLS/CA/proxy (G18, T4); phần wizard vẫn cắt được | Operations | có | M | 071 |

**Cổng dùng thật (M1):** 070 chạy trên bộ mẫu và đạt ngưỡng T1, (replan 2026-12-10) `diagnose --scheduler` qua với provider `anthropic-api` (072) → admin bật radio "API (LiteLLM)" cho dịch thật; quay về "Claude CLI" bằng radio nếu thấy lạ.

**Xong khi:** T1–T8 đạt ngưỡng user điền; radio đổi hai chiều không cần khởi động lại, job đang chạy không bị cắt; tool dịch chat chạy với `core-translate` mới không sửa code; `pnpm verify` xanh không gọi AI thật; key và base URL không tìm thấy dạng rõ trong `app.db`, bản sao lưu, log, `/status`, thông báo lỗi, response API.

### 11.4 M2a — Key member + pool tối thiểu (cổng duyệt riêng)

Điều kiện mở cổng: M1 xong và radio SDK đã chạy thật […] ngày (user điền). **Ràng buộc mốc:** pool chỉ dùng khi radio = SDK; hành vi khi radio = CLI xem 11.6.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 073 ✅ | Key member theo tài khoản: trang Tài khoản nhập/thay/xoá virtual key (kho 067), kiểm thử, trạng thái (đã lưu / cần nhập lại / hỏng / tạm nghỉ); base URL là URL chung của app (quyết định (i)), member không đặt được | Identity & Access / AI | có | M | 071 |
| 074 | Hướng dẫn lấy key bằng Markdown: admin gõ tay trong khu Quản trị hoặc import file `.md` (chỉ `.md`, UTF-8, giới hạn […] KB, kiểm ở server); member đọc ngay trên trang Tài khoản qua renderer dùng chung (ADR-0014); chỉ người đã đăng nhập xem được | Quản trị + Identity & Access (UI) | có | M | 073 |
| 075 | Pool key theo project: member góp key vào project được cấp với **đồng ý rõ ràng** (key trả tiền cho bản dịch dùng chung của project), ghi ai/lúc nào; rút lại được; mất quyền project hoặc xoá key → rút khỏi pool, job đang chạy chạy nốt | AI / Identity & Access | có | M | 073 |
| 076 | Chủ key trên job (migration mới): job dịch (poll hoặc Dịch tay) chọn key khoẻ trong pool theo lượt; issue thuộc nhiều project lấy key từ project đầu tiên có key khoẻ theo thứ tự cố định; một key cho mọi lần gọi con của job; trúng cache không tiêu key | Translation (phía app) | – | M | 075 |
| 077 | Suất chạy: mỗi key 1 slot; concurrency của project = số key khoẻ; trần toàn máy thắng — (replan 2026-12-10) trần = **số lần gọi đồng thời tối đa** do admin đặt, mặc định thấp (rpm/tpm của LiteLLM chưa biết), không còn theo số đo RAM/CPU của 065; xếp lượt giữa các project để project ít key không bị đói | Translation (phía app) | – | M | 076 |
| 078 | Lỗi key tách khỏi lỗi job: 401/403 → key hỏng + báo chủ key; 429/hết budget → tạm nghỉ có thời hạn (mặc định admin đặt), job đổi key, **không** tính lượt thử; hết key khoẻ → job chờ + toast "issue mới, chưa dịch được" + trạng thái "pool không còn key khoẻ" cho admin và người góp key | Translation + Notification | có | M | 077 |
| 079 | Member đã góp key vào pool của project được bấm **Dịch** ở project đó (đảo 031 có chủ ý; member chưa góp key vẫn như 031); người góp key xem được danh sách job đã tiêu key của mình (không xem `/queue`, giữ 061) | Tracking / Translation (UI) | có | M | 076 |

**Cổng dùng thật (M2a):** một member thật đọc hướng dẫn, tự lấy key, góp vào một project, bấm Dịch, và LiteLLM ghi chi tiêu vào key của họ.

**Xong khi:** K1–K7 và P1–P3, P5 đạt; key admin không bao giờ bị dùng cho job của project khi admin chưa bật dự phòng (M2b); toast "chưa dịch được" xuất hiện đúng một lần cho issue mới khi pool hết key khoẻ.

### 11.5 M2b — Tinh chỉnh pool (cổng duyệt riêng)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 080 | Slot mỗi key do admin chỉnh (mặc định 1); trần toàn máy vẫn thắng | AI / Quản trị (UI) | có | S | 077 |
| 081 | Dự phòng key admin theo project: admin bật cho từng project; chỉ dùng khi pool hết key khoẻ; job ghi rõ đã dùng key admin | Translation / Quản trị (UI) | có | S | 078 |

**Xong khi:** P4 đạt khi chạy đủ trần với slot > 1; project bật dự phòng không đứng khi pool hết key, project không bật thì vẫn chờ như 078.

### 11.6 Ràng buộc mốc và câu hỏi cho analyst

- **Radio = CLI trong M2:** mọi job dịch chạy bằng `claude -p` của admin; pool **không** được dùng, không tiêu key member. Câu hỏi cho analyst 079/075 (đề xuất của strategist, user chốt lúc làm spec): nút Dịch của member khi radio = CLI — **ẩn hoặc vô hiệu kèm lý do** "đang dùng CLI của admin" (đề xuất), hay cho dịch bằng CLI của admin (trái quyết định GATE 0/1 "member không có `claude -p`")? Key và việc góp key giữ nguyên, chỉ không dùng.
- Đổi radio SDK → CLI khi job đang chạy bằng key member: job chạy nốt (cùng quy tắc 071).
- Toast "issue mới, chưa dịch được" (078) **không** áp khi radio = CLI (pool không liên quan).
- Analyst 071: dịch lại toàn bộ khi đổi provider hay dùng lại cache (quyết định khoá cache).

### 11.7 Đường cắt

| Cắt được nếu cần ra sớm | Khi cắt thì |
|---|---|
| 072 phần wizard (013b) | Kiểm provider chỉ ở `diagnose` + Tình trạng (phần `diagnose --scheduler` không cắt được, replan 2026-12-10) |
| 074 hướng dẫn Markdown | Admin hướng dẫn member bằng tay; user đã yêu cầu tính năng này, chỉ cắt khi user đồng ý |
| 080, 081 (cả M2b) | Mỗi key 1 slot; hết key thì chờ |
| Chạy bóng theo mẫu (không đánh số) | Parity chỉ dựa vào bộ mẫu (070) + giai đoạn bật radio |
| Báo cáo cạnh nhau đẹp trong 070 | Báo cáo dạng text/JSON thô |

**Không nên cắt:** (replan 2026-12-10) 064 (điểm dừng; G17, G18); 067 (mã hoá key, GATE 1 mục 4); 070 (parity trước khi bật SDK, GATE 2; đo `bad_output` nếu dùng JSON qua prompt); 071 (radio = cơ chế rollback, GATE 2); test T5 (request body) trong 069; phần `diagnose --scheduler` của 072 (T4, G18); đồng ý góp key trong 075; tách lỗi key khỏi lỗi job + toast trong 078 (GATE 1 lần 2 mục 5); xếp lượt giữa project trong 077.

### 11.8 Checklist nghiệm thu epic

- [ ] M0 (replan 2026-12-10): file spike đủ G2', `/v1/messages`, G17, G4, G18 + lỗi 401/URL sai; quyết định đi tiếp được ghi vào Nhật ký
- [ ] `packages/ai-core` không import `apps/` hay `core-translate`; `core-translate` không import `apps/`; tool dịch chat không sửa code và không bị kéo `@anthropic-ai/sdk` (entry phụ + peer optional)
- [ ] (replan 2026-12-10) Request của provider `anthropic-api` không có `tools`/`tool_choice`; key/base URL không trong log, lỗi, `diagnostic` (test tự động)
- [ ] Bộ mẫu qua parity (T1) trước lần đầu bật radio SDK
- [ ] Radio SDK/CLI đổi tức thì, áp cho job mới, job đang chạy chạy nốt
- [ ] Key và base URL: mã hoá khi lưu, dạng che trên UI/API, không trong log/`/status`/lỗi/bản sao lưu; mất khoá chủ → "cần nhập lại"
- [ ] `pnpm verify` xanh không gọi AI thật; `diagnose --scheduler` qua với provider `anthropic-api` (gồm TLS/CA/proxy) trước cổng dùng thật M1
- [ ] M2a: member góp key có đồng ý, rút được; job ghi chủ key; một key cho cả job; lỗi key không đốt lượt thử; toast "chưa dịch được"
- [ ] M2a: issue nhiều project lấy key đúng thứ tự cố định; project ít key không bị đói
- [ ] Hướng dẫn Markdown: chỉ `.md`, giới hạn kích thước, sanitize, chỉ người đăng nhập xem

### 11.9 Thay đổi đề xuất với story/mốc ĐÃ CÓ (để orchestrator trình GATE 4)

Strategist **không** sửa các file này; đây chỉ là đề xuất.

| Ở đâu | Hiện tại | Đề xuất | Lý do |
|---|---|---|---|
| `docs/product/roadmap.md` (sổ story) | Không có 064–081 | Thêm 064–081 sau khi user duyệt GATE 3 | Sổ đăng ký chung |
| Platform **034** (`platform.md:297`, `roadmap.md:176`) | AI core: chẩn đoán LiteLLM, port LLM, adapter (hướng SDK gọi API thuần, `platform.md:126`) | **Thay bằng** 064 + 066 + 069 của epic này; ghi "chuyển sang claude-sdk-migration"; dòng 126 ghi đã bị thay (GATE 1) | GATE 1 mục 2 |
| Platform **035** (`platform.md:298`, `roadmap.md:177`) | Virtual key theo tài khoản, URL proxy mặc định + URL riêng | Tách: phần kho key + URL app → 067/068 (M1); key member → 073; bỏ "URL riêng của người dùng" (quyết định (i)); trạng thái key của member ở trang Tài khoản giữ trong 073 | Tránh hai kho key |
| Platform mốc M4 "AI core" + cổng "034 + 035 xong thì prompt-coach bắt đầu" | Nối prompt-coach vào 034/035 | Nối vào **M1 của epic này** (066, 069, 067); member dùng prompt-coach cần thêm 073 | 034/035 không còn |
| Platform dưới đường cắt: "Translator sang AI core, ai dùng key nấy", "Mô hình hai lớp", "Dịch song song theo số key" (`platform.md:310–313`) | Để sau | Chuyển vào M2a (073, 075–079); ghi đã có quy tắc (thứ tự cố định cho issue nhiều project, chỉ người góp key được Dịch) | GATE 1, GATE 1 lần 2 |
| Platform "Phần URL proxy riêng của người dùng trong 035" (`platform.md:340`) | Dưới đường cắt | Bỏ hẳn (quyết định (i)) | GATE 1 lần 2 mục 2 |
| Story **031** (member chỉ xem) và quyết định GATE 0/1 "member không có `claude -p`, không Dịch ngay" | Member không bao giờ Dịch | 079 thêm ngoại lệ: member đã góp key vào pool của project được Dịch ở project đó khi radio = SDK. e2e đã khoá của 031 nếu khẳng định "member không bao giờ thấy nút Dịch" thì phải re-lock khi làm 079 (cần user đồng ý) | GATE 1 mục 3 |
| Story **061** (Hàng đợi, Tình trạng chỉ admin) | Không đổi | Giữ; danh sách "job đã tiêu key của tôi" (079) là màn riêng, không mở `/queue` | Tránh đảo 061 |
| prompt-coach **038** (`tools/prompt-coach/roadmap.md:71`) | Gọi qua `runClaudeCli` | Gọi qua AI core (re-export vẫn chạy nếu làm trước 066) | Luật mới |
| prompt-coach **039+** (phụ thuộc "034, 035") | 034, 035 | 066, 069, 067 (+ 073 khi member dùng) | 034/035 thay |
| ADR-0003, `CLAUDE.md` (luật `runClaudeCli`), `docs/domain/context-map.md` | Runner CLI là đường duy nhất | ADR mới thay một phần ADR-0003; câu luật trong `CLAUDE.md` đổi ở 066; thêm context AI core vào context map | Đổi luật phải tường minh |

### 11.10 ADR cần viết (khi làm story tương ứng)

1. **AI core** (066): `packages/ai-core`, port và provider, `core-translate` re-export, quan hệ với tool dịch chat, luật thay ADR-0003.
2. ~~**Provider `agent-sdk`** (069)~~ → (replan 2026-12-10) **Provider `anthropic-api`** (069): `@anthropic-ai/sdk` qua LiteLLM; credential + model theo lần gọi (nới port, bổ sung ADR-0039, không thay); structured output hay JSON qua prompt + zod; cấm forced `tool_choice`; timeout/retry tường minh; ánh xạ lỗi có kiểu → `AiCallFailure`; entry phụ `@app/ai-core/anthropic-api` + peer optional; TLS/CA/proxy; cách test không gọi AI thật (tiêm `fetch`). ADR-0039 chỉ nhắc `agent-sdk` như ví dụ → ghi chú, không superseded.
3. **Kho bí mật AI + base URL** (067): mã hoá, khoá chủ, dạng che, quan hệ với sao lưu/rollback (ADR-0027), quan hệ với 035.
4. **Chọn provider cấp app** (071): radio, áp cho job mới, khoá cache theo provider.
5. **Pool key theo project** (trước 075/076): đồng ý góp key, chủ key trên job, quy tắc issue nhiều project, suất chạy + trần toàn máy (replan 2026-12-10: số lần gọi đồng thời tối đa), tách lỗi key khỏi lỗi job, hành vi khi radio = CLI.

### 11.11 Câu hỏi cho GATE 3

1. Duyệt lộ trình (M0 có điểm dừng, M1 064–072, M2a 073–079, M2b 080–081)?
2. Điền ngưỡng còn trống: T1–T7, 3.4, thời gian radio SDK chạy thật trước khi mở M2a, giới hạn kích thước `.md`.
3. Đồng ý đề xuất ở 11.6: khi radio = CLI, nút Dịch của member ẩn/vô hiệu kèm lý do (không dùng CLI của admin cho member)?
