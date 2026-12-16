# Epic: Member tự phục vụ (member-self-serve)

Trạng thái: approved (GATE 1–3 qua phỏng vấn BA với orchestrator, 2026-12-16)
Ngày: 2026-12-16
Loại: epic xuyên tool trong app Bridge Tools đã có (worklog-assistant, nền tảng AI, translator), không phải tool mới

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-16 | GATE 1–3 gộp (phỏng vấn BA): (1) **Key chung = key của app** (067/068); luật chọn key cho mọi tính năng AI của member: **key riêng trước, thiếu thì key app**, áp cả cho job dịch do member yêu cầu (key riêng trả cho bản dịch dùng chung; model theo key, khoá cache đã gồm provider + model); phạm vi mặc định mọi tính năng, admin thu hẹp được theo tính năng; chi phí chỉ kiểm bằng budget LiteLLM. Đổi invariant 073 → ADR. (2) Member có translator được **Dịch ngay / Dịch lại khi lỗi** và **Mở issue bằng URL / Tải nội dung**, chỉ trong board được xem; không xem hàng đợi, không huỷ job. Đổi "member chỉ xem" (platform GATE 1, 031) → ADR. (3) Không đụng Claude CLI đợt này; member bấm Dịch khi app ở chế độ CLI → analyst chọn cách đơn giản nhất; "Gỡ provider claude-cli" vào Để sau. (4) Member **thêm board mới** không cần duyệt, poll bằng `gh` của admin; ghi "thêm bởi" + lúc thêm; board mới chỉ người thêm + admin xem; người thêm sửa được quy tắc đóng và gỡ board khi không còn ai khác (ngoài admin) được xem; admin gỡ luôn được (gộp 016). Đổi 013b. (5) Dán URL board **đã theo dõi** mà chưa được cấp → tự cấp quyền xem + báo admin; cờ **board hạn chế** (admin đặt) chặn tự cấp, làm cùng đợt. (6) Giả định của orchestrator, user không sửa: "báo admin" = mục trong chuông của admin + cột "Thêm bởi" trên màn project; chưa đặt trần số board. (7) Sub-issue: **một panel, bấm là đổi**, Back quay lại; spike 053 kiểm cả Sub-issues gốc lẫn tasklist trong body, user chạy tay trên Windows; 055, 056 xuống dưới đường cắt. (8) Worklog: description một dòng + tooltip ở trang Worklog theo ngày và bảng worklog trong chat. (9) Epic claude-sdk-migration: bỏ 075, 077, 080, 081; gộp 076, 078 vào 116; 079 thay bằng 116; 074 dưới đường cắt. (10) Thứ tự: worklog → key chung → dịch member → thêm board → sub-issue; 053 chạy bất cứ lúc nào | user (qua orchestrator) |
| 2026-12-16 | Strategist ghi lộ trình: tách 054 thành 054a (dữ liệu) / 054b (panel) vì hai nguồn quan hệ cha/con có thể cùng tồn tại (được phép theo chỉ dẫn GATE 3) | strategist |
| 2026-12-16 | Trả lời mục 13 (phỏng vấn): (1) **Thay QĐ 4 và QĐ 5:** member chỉ thêm board (118) và chỉ được tự cấp board đã theo dõi (119) khi **chính member có quyền đọc trên GHES**, kiểm theo GitHub login đã khớp (104) bằng `gh` của admin; cờ board hạn chế giữ nguyên. Thêm spike **118s** (user chạy tay) trước 118. Spike thất bại → tạm dùng **danh sách org/owner do admin cho phép**; hướng tương lai: member chứng minh quyền bằng **token GHES của chính mình** (dùng một lần, không lưu) — Để sau. (2) **Tách 120** thành **120a** (màn project của admin + gỡ board, gộp 016) / **120b** (sửa quy tắc đóng, cắt được). (3) **Thay giả định QĐ 6:** báo admin qua **màn project** (cột "Thêm bởi / Tự cấp" + thời điểm, ở 120a) + **huy hiệu trên mục Quản trị**; chuông admin để sau. Hệ quả: thứ tự M4 = 118s → 118 → 120a → 119 → 120b | user (qua orchestrator) |
| 2026-12-16 | **Bỏ hai spike** (user chọn "Bỏ cả hai", 13:29Z): bỏ 118s, 118 và 119 dùng ngay phương án lùi **danh sách org/owner do admin cho phép** (rủi ro mục 10 dòng 1 thành hiện hành); bỏ 053, **gác 054a và 054b** tới khi biết GHES có sub-issue gốc hay không. Thứ tự còn lại: 118 → 120a → 119 → 120b | user (qua orchestrator) |
| 2026-12-16 | **Giữ sub-issue/parent issue** (user 15:43Z "Không bỏ sub issue và parrent issue nha"; 15:53Z chọn "Mình chạy thử trước"): khôi phục 053 (user chạy tay trên Windows, lệnh `github-check --sub-issues`/`--sub-issue-probe`, `docs/spikes/sub-issues.md`), 054a và 054b chạy sau 120b khi có kết quả 053. 118s vẫn bỏ. Thứ tự còn lại: 120a → 119 → 120b → (053 của user) → 054a → 054b | user (qua orchestrator) |

## 1. Vấn đề

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| V1 | Member phải tự có key AI mới dùng được tool AI (073 D-10: thiếu key là chặn), dù công ty đã có key của app và budget LiteLLM | Member | Nhờ admin, hoặc không dùng worklog chat |
| V2 | Member gặp issue chưa dịch / dịch lỗi / chỉ có mốc trên board được xem nhưng không bấm được gì (031 ẩn Dịch ngay, Mở bằng URL, Tải nội dung) | Member | Nhắn admin bấm hộ hoặc đọc tiếng Nhật trên GitHub |
| V3 | Board mới chỉ admin thêm (013b), admin cấp từng người (033, 058) | Member, admin | Member chờ admin; admin làm thủ công |
| V4 | Không thấy quan hệ cha/con giữa các issue trong translator | Mọi người | Mở GitHub |
| V5 | Trang Worklog theo ngày và bảng trong chat không có description, không phân biệt được hai worklog cùng ticket | Người dùng worklog | Mở Jira |

Không có số liệu về số member, số lần nhờ admin. Mục 3 chỉ nêu tín hiệu quan sát.

## 2. Người dùng

- **Admin**: vừa dùng vừa vận hành (server, `gh` GHES, key app, Hàng đợi, Tình trạng). Sau epic: thấy ai thêm board, ai tự cấp quyền, job do ai yêu cầu bằng key nào.
- **Member**: vào qua link mời (tool + project), key AI riêng (073) và Jira riêng (089/102) tuỳ chọn. Sau epic: dùng AI bằng key app khi chưa có key riêng, dịch/tải issue và thêm board trong phạm vi của mình.

## 3. Mục tiêu đo được (tín hiệu khi dùng thật)

1. Một member **chưa có key riêng** dùng worklog chat trọn một ngày; LiteLLM ghi chi tiêu vào key app; trang Tài khoản cho biết đang dùng key app.
2. Member bấm Dịch ngay / Tải nội dung trên board của mình mà không nhắn admin; admin thấy người yêu cầu + nguồn key của job.
3. Member thêm một board thật, thấy issue sau chu kỳ poll đầu; admin thấy "Thêm bởi / Tự cấp" trên màn project và huy hiệu trên mục Quản trị.
4. Đọc sub-issue của một issue cha trong cùng panel mà không mở GitHub.
5. Phân biệt được hai worklog cùng ticket trong một ngày nhờ description.

## 4. Phạm vi

| Trong epic | Để sau | Ngoài phạm vi |
|---|---|---|
| Description worklog (113); key chung + luật chọn key + phạm vi theo tính năng (114–115); member Dịch ngay/Dịch lại, mở URL/Tải nội dung (116–117); spike kiểm quyền GHES của member (118s); member thêm board, tự cấp, board hạn chế, gỡ board, sửa quy tắc đóng (118–120b); spike + sub-issue một panel (053, 054a–b) | 074 hướng dẫn lấy key (Markdown); 055 hai panel song song; 056 pin; **gỡ provider `claude-cli`**; member chứng minh quyền GHES bằng token của chính mình (dùng một lần, không lưu); báo admin trong chuông; trần số board / chu kỳ poll khi board do member thêm nhiều lên; tải/dịch sub-issue ngoài board | Pool key theo project, slot theo key, dự phòng key admin theo project (075, 077, 080, 081 đã bỏ); app đếm/chặn chi phí theo người; member xem hàng đợi hoặc huỷ job; duyệt board trước khi theo dõi |

## 5. Ràng buộc và dữ kiện kiểm trên codebase (2026-12-16)

- **Route `write` chỉ admin là luật của router**, không phải của từng route: `apps/app/src/server/api-route.ts:4-7`, `docs/domain/bounded-contexts/identity-access.md:61` (ADR-0031). Mọi thao tác ghi dữ liệu chung của member (Dịch ngay `POST /api/issues/:id/translate-now`, `open-by-url`, `load`, `projects/inspect`, `POST /api/projects`, các route mới gỡ board / sửa quy tắc đóng) cần một mức truy cập mới có kiểm phạm vi board → ADR B, làm ở story đầu tiên chạm (116).
- **Invariant 073**: "Key cá nhân không bao giờ thay cho key của app và ngược lại", port `UserAiCredentialSource` "không có tham số nào chọn được chủ `app`" (`docs/domain/bounded-contexts/ai-secrets.md`, mục Invariant (073)). Worklog gọi AI qua công thức `resolveForUser` (ADR-0046) → 114 đổi ở composition root, tool không đổi.
- **Job dịch**: một job mỗi issue, gộp mục từ poll và mục `requested` (`docs/domain/bounded-contexts/translation.md`, mục hàng đợi + Dịch ngay); engine chọn theo lần chạy qua `TranslationEngineSelector` theo radio của app (ADR-0042). Job chưa có cột người yêu cầu / nguồn key → migration mới (116).
- **Chưa có**: xoá project (016 chưa làm, không có thư mục spec), sửa quy tắc đóng sau wizard (không route nào ngoài `POST /api/projects/inspect`, `POST /api/projects`), màn quản lý project cho admin (`/projects` hiện là trang chọn project đang xem). 120 là tính năng mới cho cả admin, không chỉ là mở quyền.
- Project nguồn `config` được `SyncConfiguredProjects` thêm lại mỗi lần khởi động (UL, dòng "Đồng bộ cấu hình project") → gỡ board phải xử lý nguồn này.
- **Worklog**: `JiraWorklog` cố ý bỏ comment (090 D-3, `apps/app/src/tools/worklog-assistant/shared/ports/jira-gateway.port.ts:143-145`); 097 có invariant "comment của bản ghi đã log không ra HTTP". 113 phải đổi port + contract test (Server: chuỗi; Cloud: ADF → chữ) và sửa hai quyết định này.
- Grants thuộc Identity & Access, project thuộc Tracking; context không import nhau → "người thêm được xem", "còn ai khác xem không" đi qua domain event (ADR-0011) hoặc port đọc lắp ở composition root.
- Poll dùng `gh` của admin cho mọi board: board do member thêm cũng vậy (QĐ 4); không đưa dữ liệu công ty ra dịch vụ ngoài.

## 6. Lộ trình

### Đường găng

```
113 ══▶[M1]   114 ─▶ 116 ─▶ 117 ══▶[M3] ─▶ 118s ─▶ 118 ─▶ 120a ─▶ 119 ─▶ 120b ══▶[M4] ─▶ 054a ─▶ 054b ══▶[M5]
               └─▶ 115 (ngoài găng)      118s (tay) có thể chạy sớm        053 (tay, bất cứ lúc nào) ─▶ 054a
```

Thứ tự chạy theo user: 113 → 114 → 115 → 116 → 117 → 118s → 118 → 120a → 119 → 120b → 054a → 054b (replan 2026-12-16 sau mục 13). 113 không phụ thuộc gì (chỉ đứng đầu theo ưu tiên). Tốc độ quan sát được: epic relevant-inbox chạy 10 story (103–112) từ phân tích 2026-12-15 tới ✅ trong roadmap ngày 2026-12-16 bằng `/campaign` (`docs/product/roadmap.md` dòng 227–236, Workflow log của 103, 111); không suy ra ngày cho epic này.

### M1 — Worklog có description

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 113 | Description (comment worklog Jira) **một dòng + tooltip** ở trang Worklog theo ngày và bảng worklog trong chat; `JiraGateway` đọc thêm comment (Server chuỗi, Cloud ADF → chữ), chỉ worklog của chính mình; sửa 090 D-3 và invariant 097. Ghi cho designer: tooltip mở được bằng focus bàn phím | Worklog (worklog-assistant) | có | S (có thể S–M vì ADF Cloud) | 090, 095, 102 |

**Xong khi / cổng dùng thật:** user mở một ngày có hai worklog cùng ticket trên Jira thật (Server hoặc Cloud) và phân biệt được bằng description, không mở Jira.

### M2 — Key chung

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 114 | Key app làm **key chung**: luật chọn key "key riêng → key app" cho mọi tính năng AI của người dùng (port giải credential trả thêm nguồn key `user`/`app`); ADR thay invariant 073; trang Tài khoản `/account/ai-key` cho biết đang dùng key nào; worklog (095, 098, 099, 101) dùng luật mới; phạm vi mặc định mọi tính năng | Kho bí mật AI + Identity & Access (trang Tài khoản) | có | M | 073, 095 |
| 115 | Admin thu hẹp phạm vi key chung theo tính năng trên Cài đặt AI (danh mục tính năng: worklog, dịch do member yêu cầu, prompt-coach về sau); tính năng bị tắt mà người dùng không có key riêng → Notice + nút tới trang Key AI (073 D-10) | Kho bí mật AI (UI admin) | có | S | 114, 068 |

**Xong khi / cổng dùng thật:** mục tiêu 1 đạt; admin tắt key chung cho worklog thì member không key thấy Notice 073 D-10.

### M3 — Member dịch trên board được xem

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 116 | Member **Dịch ngay / Dịch lại khi lỗi** trên board được xem (mức truy cập mới có kiểm phạm vi board, ADR B); job ghi **người yêu cầu + nguồn key** (gộp 076); job do member yêu cầu dùng luật 114; **lỗi key tách khỏi lỗi job** (gộp 078: key bị từ chối/hết budget không tính lượt thử, báo người yêu cầu); admin thấy người yêu cầu + nguồn key ở Hàng đợi; app ở chế độ CLI → analyst chọn cách đơn giản nhất | Translation (+ Tracking UI) | có | M | 114, 011, 071, 031 |
| 117 | Member **Mở issue bằng URL / Tải nội dung** (ADR-0018), chỉ issue thuộc board được xem; ngoài phạm vi trả như "không tồn tại" (031) | Tracking | có | S | 116, 023 |

**Xong khi / cổng dùng thật:** mục tiêu 2 đạt trên LAN thật; member không gọi được Hàng đợi, Huỷ dịch, Tạm dừng.

### M4 — Member tự phục vụ board

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 118s | Spike (user chạy tay trên Windows, chỉ in mã/số): `gh` của admin có kiểm được **quyền đọc của một login khác** trên repo (vd endpoint quyền collaborator) và trên Projects v2 (org/user) không; repo `internal`/`public` xử lý thế nào; lỗi khi người gọi thiếu quyền ghi. Kết quả chọn: kiểm quyền thật hay lùi về danh sách org do admin cho phép | Tracking (CLI) | – | S | 104 |
| 118 | Member **thêm board mới** bằng wizard 013b (bỏ bước kiểm môi trường cho member), không cần duyệt, **chỉ khi member có quyền đọc trên GHES** (cách kiểm theo 118s; lùi: org admin cho phép); `TrackedProject` ghi người thêm + lúc thêm; người thêm tự được cấp board (Tracking → Identity qua event) | Tracking + Identity & Access | có | M | 117, 118s, 013b, 033 |
| 120a | **Màn project của admin** (danh sách board, cột "Thêm bởi / Tự cấp" + thời điểm, huy hiệu số mục mới trên mục Quản trị) + **gỡ board** (admin luôn; người thêm khi không còn ai khác ngoài admin được xem; gộp 016: dữ liệu, job, quyền liên quan; issue còn trên board khác giữ lại) | Tracking (+ Identity đọc số người được xem) | có | M | 118 |
| 119 | Dán URL board **đã theo dõi** mà chưa được cấp → **tự cấp quyền xem chỉ khi member có quyền trên GHES** (cùng cách kiểm của 118) + báo admin trên màn project (120a); cờ **board hạn chế** do admin đặt, board hạn chế thì không tự cấp | Tracking + Identity & Access | có | S–M | 120a, 118 |
| 120b | **Sửa quy tắc đóng** (field Status / giá trị đóng) cho admin và người thêm | Tracking | có | S–M | 120a |

**Xong khi / cổng dùng thật:** mục tiêu 3 đạt; một member gỡ board mình thêm khi chỉ mình xem, bị từ chối khi đã cấp cho người khác; board hạn chế không tự cấp.

### M0 song song + M5 — Sub-issue một panel

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 053 | Spike (user chạy tay trên Windows, chỉ in mã/số): GHES có Sub-issues gốc (`subIssues`, `parent`, `subIssuesSummary`) không; quan hệ qua **tasklist trong body** (danh sách `- [ ] #số`/URL, và trường tracked issues nếu GHES còn) có không; đếm cha/con theo từng nguồn, con ngoài board/repo, max số con, `scanMs`; thêm con có đẩy `Issue.updatedAt` của cha không | Tracking (CLI) | – | S | – |
| 054a | (Thu hẹp từ 054) Dữ liệu quan hệ cha/con theo nguồn spike chọn: port `GitHubGateway` + fake + contract test, migration, làm mới theo poll; read model: cha, danh sách con (title Việt nếu đã dịch, chưa thì Nhật; mở/đóng + Status theo quy tắc đóng; assignee; cờ ngoài board) | Tracking | – | M | 053 |
| 054b | (Thu hẹp từ 054, thay "bấm con thay issue trong cùng popup") Panel: đầu panel link issue cha, danh sách sub-issue; bấm là panel đổi sang issue đó, Back quay lại (cả trang đầy đủ); con ngoài board chỉ thẻ title + link GitHub, không tải, không dịch | Tracking (UI) | có | S | 054a, 112 |

**053 xong khi:** chọn được nguồn (gốc / tasklist / cả hai) và chỗ đọc (quét / chi tiết). Không nguồn nào có dữ liệu → bỏ 054a–b. **M5 xong khi:** mục tiêu 4 đạt vài ngày trên board thật.

### Nghiệm thu epic (máy thật)

- [ ] Member không key dùng worklog chat bằng key app; LiteLLM ghi chi tiêu đúng key (M2).
- [ ] Member có key riêng bấm Dịch ngay: chi tiêu vào key riêng; admin thấy nguồn key trên job (M3).
- [ ] Member thêm board, chỉ người thêm + admin thấy; member không có quyền GHES thì không thêm/tự cấp được; người có quyền dán URL thì tự cấp và admin thấy trên màn project; board hạn chế thì không (M4).
- [ ] Member không xem được Hàng đợi, không huỷ job (061 giữ nguyên).
- [ ] Sub-issue đọc được trong một panel, Back quay về cha (M5).

## 7. Đường cắt

| Cắt được nếu cần ra sớm | Khi cắt thì |
|---|---|
| 115 phạm vi theo tính năng | Mặc định mọi tính năng dùng key chung; admin giữ chi phí bằng budget LiteLLM |
| 120b sửa quy tắc đóng | Admin gỡ rồi thêm lại board để đổi quy tắc |
| 054b (giữ 054a) | Không cắt riêng được giá trị; cắt cả M5 nếu cần |
| 074, 055, 056 (đã dưới đường cắt) | Như hiện tại |

**Không nên cắt:** 114 (nền của 115–116); ghi người yêu cầu + nguồn key trong 116 (cơ sở đối chiếu chi tiêu LiteLLM); kiểm quyền GHES ở 118/119 và cờ board hạn chế (biện pháp user chốt đi cùng tự cấp); quy tắc "chỉ trong board được xem" ở 116–120.

## 8. ADR cần viết (không viết ở đây)

- **A (114)** Key chung = key của app; luật "key riêng → key app" cho mọi tính năng AI; phạm vi theo tính năng; chi phí chỉ bằng budget LiteLLM. Thay invariant 073 ở `ai-secrets.md`, bổ sung ADR-0040, ADR-0046.
- **B (116, dùng lại ở 117–120b)** Member ghi dữ liệu dùng chung có phạm vi board trong translator: mức truy cập route mới; sửa ADR-0031, đảo "member chỉ xem" (platform GATE 1, 031).
- **C (116)** Job dịch mang người yêu cầu + nguồn key, chọn credential theo job, lỗi key tách khỏi lỗi job, hành vi khi radio = CLI; bổ sung ADR-0042, ADR-0012.
- **D (118–120b)** Board do member thêm: "thêm bởi", tự cấp quyền (event Tracking → Identity), board hạn chế, quy tắc gỡ và dữ liệu bị xoá (issue nhiều board); bổ sung ADR-0023 (Proposed), ADR-0021, ADR-0031.
- **E (054a)** Nguồn và chỗ đọc quan hệ cha/con; bổ sung ADR-0010/0022 (đã nêu ở `issue-split-view.md`).

## 9. E2E đã khoá có thể phải re-lock (analyst xác nhận ở GATE 1 từng story)

| Story | File spec | Chỗ đụng |
|---|---|---|
| 114 | `e2e/specs/073-member-ai-key.spec.ts` | AC-1 (câu `INTRO_OWN`/`INTRO_USE` "Bản dịch … vẫn dùng key của app", `toEqual` của GET nếu thêm nguồn key); có thể AC-10 |
| 114 | `095-chat-draft-by-day.spec.ts` AC-6, `098-instruction-ai-improve.spec.ts` | Chỉ khi câu Notice `key_not_set` đổi (e2e này không seed key app nên mã lỗi vẫn đúng) |
| 116 | `030-tool-project-permissions.spec.ts` AC-19, `032-lan-access.spec.ts` AC-13, `031-translator-member-readonly.spec.ts` AC-10, AC-14 | Đang khẳng định member bị 403 / không có `translate-now` |
| 117 | `031-…` AC-9, AC-13 | `open-issue-url`, `backlog-load` vắng với member |
| 118 | `031-…` AC-11, AC-13, AC-15, có thể AC-16 | `project-switch-add`, `backlog-add-project`, `/onboarding` và `/projects/new` là `no-access`; câu "Liên hệ admin…" |
| 113 | `095-…` | Chỉ khi bảng trong chat đổi cách cắt description 80 ký tự |

## 10. Rủi ro đã chấp nhận

- Nếu 118s thất bại và lùi về danh sách org: member có quyền trong org nhưng không có quyền trên một repo cụ thể vẫn thêm/tự cấp được board đó (tạm, tới khi có token GHES của member).
- Member có key riêng trả cho bản dịch dùng chung (QĐ 1).
- App không đếm, không chặn chi phí theo người; chỉ budget LiteLLM (QĐ 1).
- Board do member thêm kéo dài chu kỳ poll cho mọi người; chưa đặt trần, theo dõi khi dùng thật (QĐ 6).

## 11. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

Key chung (key của app dùng khi người dùng không có key riêng); Nguồn key (`user` | `app`); Phạm vi key chung (tập tính năng được dùng key chung); Người yêu cầu job; Thêm bởi (`TrackedProject.addedBy`, `addedAt`); Board hạn chế (`TrackedProject.restricted`); Tự cấp quyền xem; Gỡ board.

## 12. Câu hỏi mở cho analyst (mặc định đề xuất trong ngoặc)

1. **114:** "thiếu key riêng" gồm những trạng thái nào? (chỉ `not_set` rơi sang key app; `needs_reentry` hay key bị từ chối thì báo lỗi, không lặng lẽ tiêu key app). Kiểm thử trên trang Key AI vẫn chỉ kiểm key cá nhân? (có).
2. **116:** job gộp mục poll và mục member yêu cầu thì người yêu cầu / nguồn key là ai? Member không xem Hàng đợi thì thấy kết quả và lỗi key ở đâu (trang issue)? Chế độ CLI: ẩn/vô hiệu nút kèm lý do hay chạy bằng CLI của admin?
3. **115:** danh mục tính năng là dữ liệu do nền tảng khai (như `GrantableTool`)? Worklog tính là một tính năng hay theo từng chức năng 095/098/099/101? (một).
4. **118:** member không có tool translator thì không thêm được; người thêm là member có quyền translator nhưng chưa có board nào (031 AC-16) thì màn trống có nút thêm board?
5. **119:** admin bật "hạn chế" có thu hồi quyền đã tự cấp trước đó không? (không, admin gỡ tay trên màn Thành viên). Báo admin trên màn project (120a), không vào chuông (user 2026-12-16).
6. **120a/120b:** board nguồn `config` (chỉ admin, hoặc không gỡ được từ UI)? Xoá những gì (issue chỉ thuộc board này, job, trạng thái đọc/Quan tâm/Ghim, quyền, link mời chứa board)? Sửa quy tắc đóng thì tính lại `ProjectIssue.closed` ngay hay ở chu kỳ poll sau?
7. **113:** "bảng worklog trong chat" là khối "Đã log" của bảng ngày hay bảng trong tin AI (đang cắt 80 ký tự)? (cả hai nơi đang hiện worklog/dòng).
8. **053/054a:** cả hai nguồn đều có dữ liệu thì gộp hay ưu tiên một? (ưu tiên Sub-issues gốc). Back trong panel đi theo lịch sử trình duyệt (ADR-0025).

## 13. Cần user xác nhận

Đã trả lời cả ba ngày 2026-12-16 (Nhật ký quyết định, dòng cuối).

Nguồn web (kiến thức chung, chưa kiểm chứng trên GHES của công ty): tài liệu GraphQL Issues của GHES 3.20 có nhóm mutation sub-issue: https://docs.github.com/en/enterprise-server@3.20/graphql/reference/issues ; spike 053 kiểm bằng introspection.
