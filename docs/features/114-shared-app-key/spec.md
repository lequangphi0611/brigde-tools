# 114 — Key chung: key của app dùng thay khi người dùng chưa có key AI riêng

- Trạng thái: done
- Tool: platform (nền tảng gọi model dùng chung; người dùng hôm nay: worklog-assistant 095/098/099/101; sau: 115 phạm vi theo tính năng, 116 job dịch do member yêu cầu)
- Context: **Kho bí mật AI** (`contexts/ai-secrets`: luật chọn key, `resolveForUser` trả thêm nguồn key, use case đọc key đang dùng); HTTP nền tảng `server/ai/account-ai-key-api.ts` (một route đọc mới); composition root (adapter gọi AI của worklog); Worklog + Logging Rules của worklog-assistant (chỉ thêm nguồn key vào kết quả port và dòng log; mã lỗi, HTTP, công thức không đổi); web: trang Key AI (`apps/app/web/src/app/identity/`), Notice thiếu key của chat và Cải thiện instruction (worklog-assistant), khối key của app ở Cài đặt AI (`apps/app/web/src/app/admin/ai-settings/`). Không migration, không bảng, không event. Không đổi `packages/*`, Translation, Identity & Access
- Cần UI: **có** (trang `/account/ai-key` cho biết key đang dùng; câu Notice `key_not_set` của chat và Cải thiện instruction; một câu "key chung" + một câu trong hộp xoá ở khối key của app trên Cài đặt AI). Mục UI để trống chờ bước design

> **Nguồn:** dòng 114 của `docs/product/roadmap.md` ("Key app làm key chung: luật key riêng → key app cho mọi tính năng AI của member; ADR thay invariant 073; trang Tài khoản cho biết đang dùng key nào; worklog dùng luật mới"); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 1 (key chung = key của app; key riêng trước, thiếu thì key app; phạm vi mặc định mọi tính năng, admin thu hẹp ở 115; chi phí chỉ bằng budget LiteLLM; đổi invariant 073 → ADR), mục 3 mục tiêu 1, mục 5 (invariant 073, `resolveForUser` ADR-0046, "114 đổi ở composition root, tool không đổi"), mục 6 M2 (114, 115 tách riêng), mục 7 (114 không cắt được), mục 8 ADR A, mục 9 (e2e có thể re-lock), mục 10, mục 12 câu 1 (chỉ `not_set` rơi sang key app; kiểm thử trên trang Key AI vẫn chỉ key cá nhân).
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `6d46977`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve, roadmap dòng 246–248; spec 073 (D-1…D-10, AC-1…AC-19, mục UI), 095, 098 (phần key); `docs/domain/bounded-contexts/ai-secrets.md`, `docs/domain/ubiquitous-language.md` (mục Kho bí mật AI), `docs/domain/context-map.md`; ADR-0040, ADR-0046 (cả Bổ sung 098/099/101); `docs/product/tools/worklog-assistant/README.md`, `docs/operations/README.md` (mục Key AI cá nhân, bảng log); code: `contexts/ai-secrets/domain/secret-state.ts`, `application/ai-secrets.ts` (`ResolveAiCredential`, `ResolveUserAiCredential`, `GetUserAiKey`), `application/user-ai-credential-source.port.ts`, `server/ai/account-ai-key-api.ts`, `composition-root.ts` (`callWithPersonalKey`, `draftAssistantAiOf`, `instructionReviewAiOf`, nhánh fake/thật), `tools/worklog-assistant/contexts/worklog/application/draft-assistant-ai.port.ts`, `apps/app/src/architecture.test.ts` (L17), web `identity/account-ai-key-copy.ts`, `worklog-assistant/features/chat/chat-copy.ts`, `features/rules/rules-copy.ts`, `admin/ai-settings/ai-settings-copy.ts`; e2e `073`, `095` (AC-6), `098` (AC-4), `067`/`068`/`071` (chỗ chạm khối key của app), `e2e/support/harness.ts` (`setWorklogAi`, `worklogAiCalls`, `setAiMasterKey`, `aiGatewayCalls`).

## User story
Là một người dùng đã đăng nhập (member hoặc admin) **chưa có virtual key LiteLLM riêng**, tôi muốn các tool AI của app (hôm nay: soạn log bằng chat, cải thiện instruction của Worklog Assistant) tự dùng **key chung của app**, và trang Key AI cho tôi biết đang dùng key nào, để tôi dùng được AI ngay mà không phải xin key riêng; khi tôi lưu key riêng thì tool chuyển sang key của tôi.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Luật 073 chặn mọi rơi sang key app:** `ResolveUserAiCredential.resolveForUser(userId)` = `ResolveAiCredential.resolve("user:<id>")`; `credentialDecision(baseUrl, key)` (domain `secret-state.ts`) xét key trước (`key_not_set`, `key_needs_reentry`) rồi base URL. Port `UserAiCredentialSource` "không có tham số nào chọn được chủ `app`" (invariant 073 ở `ai-secrets.md`). Unit 073 AC-14 khoá "`resolveForUser(8)` → `key_not_set` dù key của app đã lưu".
- **Người gọi `resolveForUser` duy nhất là composition root:** `draftAssistantAiOf` (`status` + `draft`) và `instructionReviewAiOf` qua hàm chung `callWithPersonalKey`; nhánh fake dùng cùng adapter với `FakeAiProvider` (hàng đợi `/__test__/worklog-assistant/ai`, `worklogAiCalls()` trả `lastModel` = model của credential đã dùng). Lỗi `AiCallFailure` → `DraftAiFailureReason` (`key_rejected`, `access_denied`, `rate_limited`, …); tool đổi thành HTTP `409 ai_unavailable` (lý do key/base URL) hoặc `502 ai_failed`.
- **Web worklog nói rõ "không dùng key của app":** Notice `key_not_set` của chat (`chat-copy.ts`: "Soạn log bằng chat gọi AI bằng key AI của chính bạn (không dùng key của app). …") và của Cải thiện instruction (`rules-copy.ts`, cùng ý). Notice `key_rejected`/`access_denied` dẫn tới trang Key AI ("Key AI của bạn bị từ chối…"). Câu `turnError.failed` / `failed` đã có: "Gọi AI không thành công. … báo admin."
- **Trang Key AI (073):** `GET|PUT|DELETE /api/account/ai-key` trả `AccountAiKeyView = { key, appBaseUrl }`; e2e 073 khoá **đúng dạng** body này bằng `toEqual` ở AC-1 (dòng 227) và AC-13 (dòng 729). Câu giới thiệu `account-ai-key-intro` khoá bằng `toContainText` ("…Không phải key của app.", "…Bản dịch của Issue Translator vẫn dùng key của app."). Kiểm thử `POST …/check` đi qua `CheckUserAiConnection` → `AiCredentialSource.resolve("user:<id>")`, không qua `resolveForUser`; 073 AC-10 khoá "người chưa có key kiểm thử → `key_not_set`, gateway 0 lần gọi, dù key app đã lưu".
- **Cài đặt AI (068):** khối key của app không nói gì về người dùng khác; hộp xoá key app khoá bằng `toContainText` (068 AC-13). Xoá key app bị chặn chỉ khi radio = `anthropic-api` (`provider_in_use`, 071).
- **Radio provider (071)** chỉ chọn engine của job dịch; port key cá nhân không đọc radio (073 Phản biện 6).
- **Không e2e đã khoá nào** của worklog (095–101) seed key của app (chỉ `PUT /api/admin/ai-settings/base-url`); chỉ 073 seed key app. Nên luật mới không đổi kết quả của e2e worklog đã khoá, chỉ đổi câu chữ Notice (xem "Re-lock").

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng QĐ 1 của epic; 115 (thu hẹp theo tính năng) và 116 (job dịch do member yêu cầu) tách riêng. 114 chỉ đặt luật + port dùng lại được, không làm UI phạm vi, không chạm job dịch.
2. **"Thiếu key riêng" chỉ là `not_set`** (mặc định epic mục 12 câu 1). `needs_reentry` và key bị LiteLLM từ chối lúc gọi vẫn báo lỗi: người đã có key riêng không bao giờ lặng lẽ tiêu key app. Lối ra cho họ: nhập lại, hoặc xoá key riêng để dùng key chung (trang Key AI nói rõ) (Câu hỏi 1).
3. **Luật đặt trong Kho bí mật AI, không ở từng adapter.** Một hàm thuần chọn key + `resolveForUser` áp luật và trả **nguồn key**; trang Key AI đọc "key đang dùng" bằng cùng hàm → một nguồn sự thật, 116 dùng lại (ADR-0052).
4. **Tập lý do thất bại giữ nguyên** (`key_not_set` | `key_needs_reentry` | `base_url_not_set` | `base_url_needs_reentry`): tool, HTTP, mã `data-reason` của worklog không đổi. `key_not_set` giờ nghĩa là "không có key riêng và không có key chung dùng được" (key app `not_set` hoặc `needs_reentry`) → **câu Notice phải đổi** vì đang nói "(không dùng key của app)" → re-lock hai dòng e2e trong phạm vi epic mục 9.
5. **Lỗi của key chung lúc gọi không được dẫn người dùng tới trang Key AI**: câu "Key AI của bạn bị từ chối… thay key ở trang Key AI" sai khi key bị từ chối là key app. Cách đơn giản nhất không đổi tool: adapter đổi `key_rejected`/`access_denied`/`rate_limited` của lần gọi bằng key app thành `failed` (câu sẵn có "… báo admin") (Câu hỏi 4).
6. **Không re-lock e2e 073** nhờ đặt "key đang dùng" ở route đọc riêng `GET /api/account/ai-key/in-use`: thêm trường vào `AccountAiKeyView` phải sửa `toEqual` ở 073 AC-1 dòng 227 (trong quyền uỷ) **và AC-13 dòng 729 (ngoài quyền uỷ, không có trong epic mục 9)** (Câu hỏi 3). Câu giới thiệu 073 vẫn đúng ("Không phải key của app": key của bạn khác key app; bản dịch vẫn dùng key app tới 116); câu về key chung nằm ở phần tử mới. 073 AC-10 vẫn đúng nguyên văn (kiểm thử chỉ key cá nhân).
7. **Radio không tắt key chung** (Câu hỏi 2): radio là cách job dịch của app gọi model (ADR-0042). Admin muốn chặn chi phí thì dùng budget LiteLLM, hoặc 115.
8. **Admin cũng là người dùng:** admin chưa lưu key riêng cũng tiêu key app khi dùng worklog. Đúng luật, ghi để không bất ngờ.
9. **Chi tiêu theo người mất dấu trên LiteLLM** khi nhiều người cùng dùng key app (epic mục 10 đã chấp nhận). Gửi định danh người dùng sang LiteLLM (vd metadata của Messages API) là thay đổi AI core, Ngoài phạm vi; Cần kiểm chứng LiteLLM có dùng trường đó để tách chi tiêu không.
10. **Xoá key app giờ tắt AI của mọi người không key** (không chỉ job dịch): Cài đặt AI phải nói rõ (một câu cố định + một câu trong hộp xoá). Không chặn xoá (Câu hỏi 6).
11. **Cỡ M** (khớp roadmap): domain + application ai-secrets (S), adapter composition root + nguồn key trong port worklog + log (S), một route đọc (S), web: một phần tử trang Key AI, hai câu Notice, hai câu Cài đặt AI (S), docs + ADR (S). Đường cắt nếu phình, theo thứ tự: (a) `key=` trong dòng log (AC-12); (b) câu trên Cài đặt AI (AC-7 phần UI). Không cắt: luật + nguồn key, câu Notice mới, trang Key AI cho biết key đang dùng, lỗi key chung → `failed`.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Domain Kho bí mật AI: luật key chung (hàm thuần)
- `sharedKeyChoice(user: SecretState, app: SecretState)` (tên chốt khi implement) → `{ use: "user" } | { use: "app" } | { blocked: "key_not_set" | "key_needs_reentry" }`:

| Key riêng | Key app | Kết quả |
|---|---|---|
| `set` | bất kỳ | dùng key riêng |
| `needs_reentry` | bất kỳ | `key_needs_reentry` (không rơi) |
| `not_set` | `set` | dùng key app |
| `not_set` | `not_set` / `needs_reentry` | `key_not_set` |

- Sau khi chọn được key, base URL của app xét như `credentialDecision` (`base_url_not_set`, `base_url_needs_reentry`). Thứ tự lý do: key trước, base URL sau (như 073).
- Kiểu mới: `AiKeySource = "user" | "app"`; `AiKeyInUse = { source: "user" } | { source: "app" } | { source: "none"; reason: CredentialUnavailable }`.

### D-2. Application Kho bí mật AI
- `UserAiCredentialSource.resolveForUser(userId)` áp luật D-1; thành công trả thêm `keySource`: `{ ok: true, credential, keySource } | { ok: false, reason }` (tập lý do không đổi). Cài: `resolve("user:<id>")`; `ok` → `user`; lý do `key_not_set` → `resolve("app")`: `ok` → `app`, lý do `key_*` → `key_not_set`, lý do `base_url_*` → giữ; lý do khác của key riêng → giữ. Đồng bộ, không cache, không log (như 073).
- Port vẫn chỉ nhận `userId` số, không tham số chọn chủ key. `AiCredentialSource.resolve(owner)`, `CheckAiConnection`/`CheckUserAiConnection`, `SelectAiProvider`, `DeleteAppAiKey`, `GetUserAiKey` **không đổi**.
- Use case mới `GetAiKeyInUse.read(userId)` → `AiKeyInUse`, tính bằng đúng luật của `resolveForUser` (không trả bản rõ, không dạng che, không model của key app).

### D-3. HTTP (`server/ai/account-ai-key-api.ts`)
- `GET /api/account/ai-key/in-use` (tool `app`, `read`, `Cache-Control: no-store`) → 200 `{ source: "user" } | { source: "app" } | { source: "none", reason: "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry" }`; chưa đăng nhập → 401 (cổng phiên). Mọi người đã đăng nhập (kể cả member chưa được cấp tool nào).
- `GET|PUT|DELETE /api/account/ai-key`, `POST …/check`, `GET /api/admin/ai-settings`: body không đổi.

### D-4. Composition root: adapter gọi AI của worklog
- `callWithPersonalKey` → gọi theo luật key chung (đổi tên khi implement): dùng `keySource` của `resolveForUser`. Lần gọi bằng key **app** thất bại `key_rejected` | `access_denied` | `rate_limited` → lý do `failed`; bằng key **riêng** giữ ánh xạ 095. Các lý do khác giữ nguyên cho cả hai nguồn.
- `draftAssistantAiOf.status(userId)` = `ready` khi có key riêng hoặc key chung dùng được.
- Kết quả `DraftAiCall` (Worklog) và kết quả `InstructionReviewAi.review` (Logging Rules) mang thêm `keySource` khi lần gọi đã tới provider (thành công hoặc lỗi gọi); không ra HTTP.
- Provider, hạn, `max_tokens`, model: theo key đã chọn (key app → model của key app). Không retry, không đổi key giữa lượt.

### D-5. Log
- `[worklog-ai] TURN …` và `[worklog-ai] REVIEW …` nối cuối ` key=user|app` khi có `keySource` (lỗi thiếu key/base URL thì không có `key=`). L17 khoá mẫu mới. Không token, model, dạng che. `[ai-secrets]` không đổi (`resolveForUser` không log).

### D-6. Yêu cầu cho designer (không phải thiết kế)
- **Trang `/account/ai-key`:** một phần tử mới cho biết **key đang dùng** của các tool AI, `data-testid="account-ai-key-in-use"`, thuộc tính `data-source` (`user` | `app` | `none`) và `data-reason` (khi `none`). Nội dung theo nguồn: key của bạn; key chung của app (vì bạn chưa lưu key riêng; LiteLLM tính chi tiêu vào key của app; lưu key riêng thì tool chuyển sang key của bạn); chưa dùng được (theo lý do: chưa có key riêng và app chưa có key chung dùng được → lưu key hoặc báo admin; key của bạn cần nhập lại → app không dùng key chung thay, nhập lại hoặc xoá key của bạn; base URL → designer quyết định gộp với Notice base URL sẵn có hay không). Không hiện dạng che, model, base URL của key app. Cập nhật sau Lưu/Xoá và khi trang được focus lại.
- **Ràng buộc không phá e2e 073 đã khoá:** giữ nguyên chuỗi `INTRO_OWN`, `INTRO_USE` trong `account-ai-key-intro` (có thể thêm câu, không bớt/sửa); không thêm `h2` nào tên "Key AI của bạn"; không đổi testid/thuộc tính `account-ai-key-*` sẵn có; `account-ai-key-base-url-note`, `account-ai-key-check-result`, `account-ai-key-reentry` giữ điều kiện hiện/ẩn của 073. Hộp xoá key cá nhân giữ nguyên chuỗi `DELETE_BODY` (có thể thêm câu "tool sẽ dùng key chung của app nếu có").
- **Notice `key_not_set`** của chat (`worklog-chat-ai-notice`) và Cải thiện instruction (`worklog-rules-review-ai-notice`): đổi **thân** cho đúng luật mới (không còn "không dùng key của app"; nói: chưa có key riêng và app chưa có key chung; lưu key ở trang Key AI, hoặc báo admin). Giữ tiêu đề "Chưa có key AI của bạn" và link "Mở trang Key AI" (`/account/ai-key`) trừ khi designer có lý do đổi (đổi tiêu đề = thêm dòng re-lock). `key_needs_reentry`, `key_rejected`, `access_denied`, `base_url_*` giữ nguyên câu.
- **Cài đặt AI, khối key của app:** một câu cố định (testid đề xuất `ai-key-shared-note`): key này cũng là **key chung** cho người dùng chưa lưu key riêng (tool AI của họ; chi tiêu vào key này). Hộp xoá key app: **thêm** một câu (giữ nguyên chuỗi 068 AC-13): người dùng chưa có key riêng sẽ không dùng được tool AI cho tới khi có key mới.
- Không đổi màn chat/Cải thiện instruction ngoài câu Notice (không hiện "đang dùng key chung" trong tool ở 114, Câu hỏi 9).
- State: đang tải / lỗi tải của phần tử key đang dùng (không làm hỏng khối Key AI), 720px, dark.

### D-7. Harness
- Không endpoint harness mới. e2e seed key app bằng `PUT /api/admin/ai-settings/app-key` (như 073), base URL bằng `PUT /api/admin/ai-settings/base-url`, AI giả bằng `setWorklogAi`, kiểm key đã dùng bằng `worklogAiCalls().lastModel`, khoá chủ bằng `setAiMasterKey("lost")`.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; "mem1" = member được cấp tool worklog-assistant, có kết nối Jira và bộ rule như e2e 095/098 (nếu bước cần); `APPTOKEN` = `sk-app-0123456789abcdefAAAA`, model `"app-m"`; `TOKEN1` = `sk-user1-0123456789abcdefWXYZ`, model `"m1"`; `URL` = `https://litellm.corp-test.local`. "Base URL đã đặt" = admin `PUT /api/admin/ai-settings/base-url { baseUrl: URL }`; "key app đã lưu" = admin `PUT /api/admin/ai-settings/app-key { token: APPTOKEN, model: "app-m" }`. "Không chứa bí mật" = không chứa `APPTOKEN`, `TOKEN1`, `0123456789abcdef`, `URL`, host, `"sk-…AAAA"`, `"app-m"`.

```gherkin
Scenario: AC-1 Chưa có key riêng: tool AI chạy bằng key chung của app
  Given base URL đã đặt, key app đã lưu, mem1 chưa có key riêng, AI giả trả một kết quả hợp lệ cho mỗi lượt
  When mem1 mở trang Soạn log bằng chat
  Then không có worklog-chat-ai-notice; GET /api/worklog-assistant/chat trả ai = "ready"
  When mem1 gửi một tin kể việc
  Then lượt thành công (200) và nháp được cập nhật như 095
  And worklogAiCalls() = { calls: 1, lastModel: "app-m" }
  When mem1 bấm "Cải thiện instruction bằng AI" trên trang bộ rule
  Then đề xuất hiện như 098; worklogAiCalls() = { calls: 2, lastModel: "app-m" }
  And không response, HTML nào của mem1 chứa bí mật

Scenario: AC-2 Có key riêng thì luôn dùng key riêng; xoá key riêng thì lượt sau dùng key chung
  Given base URL đã đặt, key app đã lưu, mem1 đã lưu key riêng (TOKEN1, "m1")
  When mem1 gửi một tin chat
  Then lượt thành công; worklogAiCalls().lastModel = "m1"
  When mem1 xoá key riêng trên /account/ai-key rồi gửi tin chat tiếp (không khởi động lại app)
  Then lượt thành công; worklogAiCalls().lastModel = "app-m"
  When mem1 lưu lại key riêng (TOKEN1, "m1") rồi gửi tin
  Then worklogAiCalls().lastModel = "m1"

Scenario: AC-3 Key riêng cần nhập lại: không rơi sang key chung
  Given base URL đã đặt, key app đã lưu, mem1 đã lưu key riêng
  When khoá chủ bị mất (harness master key lost), rồi admin lưu lại base URL và key app (APPTOKEN, "app-m")
  Then key app "Đã lưu", key riêng của mem1 "Cần nhập lại"
  And trang chat của mem1 hiện worklog-chat-ai-notice data-reason="key_needs_reentry" kèm link "Mở trang Key AI", ô chat vô hiệu
  And POST /api/worklog-assistant/chat/messages trả 409 { error: "ai_unavailable", reason: "key_needs_reentry" }; worklogAiCalls().calls không tăng
  And account-ai-key-in-use của mem1 có data-source="none", data-reason="key_needs_reentry"

Scenario: AC-4 Không có key nào dùng được: Notice key_not_set với câu mới
  Given base URL đã đặt, key app chưa lưu, mem1 chưa có key riêng
  When mem1 mở trang chat
  Then worklog-chat-ai-notice data-reason="key_not_set" có tiêu đề và thân theo mục UI (thân không chứa "không dùng key của app"), link "Mở trang Key AI" tới /account/ai-key
  And POST …/chat/messages trả 409 { error: "ai_unavailable", reason: "key_not_set" }; AI không được gọi
  When mem1 bấm "Cải thiện instruction bằng AI"
  Then 409 { error: "ai_unavailable", reason: "key_not_set" }; worklog-rules-review-ai-notice data-reason="key_not_set" có thân theo mục UI và link tới /account/ai-key
  Given khoá chủ mất rồi admin chỉ lưu lại base URL (key app "Cần nhập lại"), mem1 chưa có key riêng
  When mem1 gửi tin chat
  Then 409 { error: "ai_unavailable", reason: "key_not_set" }; AI không được gọi

Scenario: AC-5 Trang Key AI cho biết key đang dùng; Kiểm thử vẫn chỉ key cá nhân
  Given base URL đã đặt, key app đã lưu, mem1 (chưa được cấp tool nào) chưa có key riêng
  When mem1 mở /account/ai-key
  Then account-ai-key-in-use có data-source="app" với nội dung theo mục UI
  And GET /api/account/ai-key/in-use (phiên mem1) trả 200 đúng { source: "app" } kèm Cache-Control: no-store
  And GET /api/account/ai-key vẫn trả đúng { key: { state: "not_set" }, appBaseUrl: "set" }
  And POST /api/account/ai-key/check body {} trả 200 { result: "key_not_set" }; gateway giả nhận 0 lần gọi
  When mem1 lưu key riêng (TOKEN1, "m1")
  Then account-ai-key-in-use đổi sang data-source="user" không cần tải lại trang; GET …/in-use trả { source: "user" }
  When mem1 xoá key riêng
  Then data-source="app"
  When admin chọn radio "Claude CLI" rồi xoá key app, và mem1 quay lại tab /account/ai-key (focus)
  Then data-source="none", data-reason="key_not_set"; GET …/in-use trả { source: "none", reason: "key_not_set" }
  And trang và mọi body của mem1 không chứa bí mật

Scenario: AC-6 Lỗi của key chung lúc gọi: báo chung "báo admin", không dẫn tới trang Key AI
  Given base URL đã đặt, key app đã lưu, mem1 chưa có key riêng
  And AI giả lần lượt thất bại key_rejected, access_denied, rate_limited
  When mem1 gửi tin chat ba lần
  Then mỗi lần 502 { error: "ai_failed", reason: "failed" }, lỗi lượt hiện câu "failed" của 095, không có worklog-chat-ai-notice, không có worklog-chat-ai-key-link; ô chat giữ chữ
  Given mem1 đã lưu key riêng, AI giả thất bại key_rejected
  When mem1 gửi tin chat
  Then 502 { error: "ai_failed", reason: "key_rejected" } và Notice key_rejected kèm link như 095

Scenario: AC-7 Cài đặt AI nói rõ key của app là key chung
  Given base URL đã đặt, key app đã lưu
  When admin mở /admin/ai-settings
  Then khối key của app có câu key chung (ai-key-shared-note) theo mục UI
  When admin bấm Xoá key của app
  Then hộp xoá vẫn chứa câu 068 và có thêm câu về người dùng chưa có key riêng theo mục UI

Scenario: AC-8 Hợp đồng HTTP của GET /api/account/ai-key/in-use
  Given không có phiên
  Then GET /api/account/ai-key/in-use trả 401
  Given phiên mem1 (chưa được cấp tool nào), base URL chưa đặt, không key nào
  Then 200 { source: "none", reason: "key_not_set" } kèm Cache-Control: no-store
  Given mem1 đã lưu key riêng, base URL chưa đặt
  Then 200 { source: "none", reason: "base_url_not_set" }
  And route nằm trong bảng route: tool "app", access "read"

Scenario: AC-9 Luật key chung (hàm thuần)
  Then sharedKeyChoice cho đủ 9 cặp (key riêng × key app ∈ not_set | set | needs_reentry) đúng bảng D-1
  And với key đã chọn, base URL not_set → base_url_not_set, needs_reentry → base_url_needs_reentry; key bị chặn thì lý do key thắng lý do base URL

Scenario: AC-10 resolveForUser áp luật; phần khác của Kho bí mật AI không đổi
  Given base URL đã lưu, key app đã lưu (APPTOKEN, "app-m", bearer), key của user 7 đã lưu (TOKEN1, "m1", x-api-key)
  Then resolveForUser(7) = { ok: true, credential: { token: TOKEN1, baseUrl: URL, model: "m1", authHeader: "x-api-key" }, keySource: "user" }
  And resolveForUser(8) (chưa có key) = { ok: true, credential: { token: APPTOKEN, …, model: "app-m" }, keySource: "app" }
  And key app xoá → resolveForUser(8) = key_not_set; key app needs_reentry → key_not_set; key của 7 needs_reentry → resolveForUser(7) = key_needs_reentry dù key app đã lưu
  And không bao giờ trả key của người dùng khác (user 9 có key → resolveForUser(8) không bao giờ ra token của 9)
  And GetAiKeyInUse.read(u) cho cùng source/reason với resolveForUser(u) ở mọi tổ hợp trạng thái của AC-9 (và không chứa bí mật)
  And CheckUserAiConnection của user 8 vẫn key_not_set, không gọi gateway; resolve("app"), SelectAiProvider, DeleteAppAiKey cho kết quả như trước 114

Scenario: AC-11 Adapter gọi AI theo nguồn key
  Given adapter của DraftAssistantAi và InstructionReviewAi với provider giả
  Then status(userId) = "ready" khi chỉ có key app dùng được
  And lần gọi bằng key app ném AiCallFailure key_rejected | access_denied | rate_limited → reason "failed", keySource "app"
  And lần gọi bằng key riêng ném các lỗi đó → giữ reason 095, keySource "user"
  And timeout, unreachable, bad_output, aborted giữ reason cho cả hai nguồn; thiếu key/base URL → reason key/base URL, không keySource, provider không được gọi
  And credential truyền cho provider là của key đã chọn (model theo key)

Scenario: AC-12 Dòng log mang nguồn key, không lộ bí mật
  When lượt chat thành công bằng key app, lượt lỗi gọi bằng key riêng, lượt thiếu key, một lần Cải thiện instruction bằng key app
  Then dòng TURN thành công kết thúc " key=app"; dòng TURN lỗi gọi kết thúc " key=user"; dòng TURN thiếu key không có "key="; dòng REVIEW kết thúc " key=app"
  And không dòng nào chứa token, model, dạng che, base URL; L17 khoá mẫu dòng mới

Scenario: AC-13 Bảng kiểm Windows (tay, LiteLLM thật)
  Given bản có 114 đã deploy, admin đã đặt base URL và key app, một member chưa có key riêng
  When member gửi một lượt soạn log bằng chat
  Then lượt chạy; trang Key AI của member hiện "key chung của app"; dòng [worklog-ai] TURN kết thúc key=app
  And LiteLLM ghi chi tiêu vào virtual key của app (Cần kiểm chứng trên giao diện/API chi tiêu của LiteLLM; chỉ ghi có/không vào Workflow log)
  And ghi lại mã HTTP LiteLLM trả khi key app hết budget, nếu tái hiện được (Cần kiểm chứng: 429 hay 400)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/114-shared-app-key.spec.ts` |
| AC-2 | e2e | e2e ở trên |
| AC-3 | e2e | e2e ở trên |
| AC-4 | e2e (câu mới cũng được khoá qua re-lock 095 AC-6, 098 AC-4) | e2e ở trên |
| AC-5 | e2e (UI + `page.request`, `aiGatewayCalls`) | e2e ở trên |
| AC-6 | e2e + unit (AC-11) | e2e ở trên |
| AC-7 | e2e | e2e ở trên |
| AC-8 | integration HTTP + bảng route (+ e2e `page.request` phần 401/200) | `apps/app/src/server/ai/account-ai-key-api.test.ts`; `apps/app/src/server/api-route.test.ts`; e2e ở trên |
| AC-9 | unit | `apps/app/src/contexts/ai-secrets/domain/ai-key.test.ts` (hoặc test cạnh file của hàm) |
| AC-10 | unit | `apps/app/src/contexts/ai-secrets/application/ai-secrets.test.ts`; `apps/app/src/contexts/ai-secrets/application/check-ai-connection.test.ts` |
| AC-11 | unit | `apps/app/src/composition-root.draft-ai.wiring.test.ts` (test sẵn có của `draftAssistantAiOf` / `instructionReviewAiOf`) |
| AC-12 | unit + luật kiến trúc | test của `send-chat-message.ts`, `review-instruction.ts`; `apps/app/src/architecture.test.ts` (L17) |
| AC-13 | bảng kiểm tay | `docs/spikes/diagnose.md` (mục mới "Kiểm key chung (114)") |

### Re-lock e2e đã khoá (trong phạm vi epic mục 9: "095 AC-6, 098 — chỉ khi câu Notice `key_not_set` đổi")
Câu Notice `key_not_set` hiện khẳng định "(không dùng key của app)", sai sau 114 → phải đổi thân câu:
1. `e2e/specs/095-chat-draft-by-day.spec.ts`, hằng `AI_NOTICE.key_not_set.body` **dòng 165** (dùng ở test "AC-6 Thiếu key AI hoặc AI lỗi (quy ước 073 D-10)", dòng 822, qua `expectAiNotice`): thay chuỗi bằng thân mới chốt ở mục UI. Dòng 164 (`title`) chỉ đổi nếu designer đổi tiêu đề.
2. `e2e/specs/098-instruction-ai-improve.spec.ts`, hằng `NOTICE.key_not_set.body` **dòng 167** (dùng ở test "AC-4 Thiếu key → Notice + nút tới trang Key AI; không gọi AI", dòng 597): thay chuỗi bằng thân mới. Dòng 166 (`title`) như trên.
Không đổi gì khác trong hai file (mã lỗi, status, link, số lần gọi AI giữ nguyên: e2e này không seed key app nên vẫn ra `key_not_set`).

**Không re-lock** `e2e/specs/073-member-ai-key.spec.ts` với mặc định Câu hỏi 3: AC-1 (`toEqual` dòng 227, `INTRO_OWN`/`INTRO_USE` dòng 37–38 qua `toContainText`) và AC-10 (kiểm thử chỉ key cá nhân) vẫn đúng nguyên văn. Nếu GATE chọn thêm trường vào `AccountAiKeyView` thì phải sửa dòng 227 (AC-1, trong quyền uỷ) **và dòng 729 (AC-13, ngoài quyền uỷ: cần user duyệt riêng)**.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft 114): **Key chung**, **Luật key chung** (`sharedKeyChoice`), **Nguồn key** (`AiKeySource`), **Key đang dùng** (`AiKeyInUse`, `GetAiKeyInUse`, `GET /api/account/ai-key/in-use`). Sửa dòng "Chủ key", "Key AI cá nhân", "Giải credential theo người dùng".
- Aggregate / invariant / event: không aggregate, bảng, migration, event mới. **Invariant 073 "key cá nhân không bao giờ thay cho key của app và ngược lại" thay bằng** (đã ghi draft ở `docs/domain/bounded-contexts/ai-secrets.md`): key cá nhân không bao giờ thay cho key của app; key của app chỉ thay cho key cá nhân qua luật key chung (key cá nhân `not_set`), cho tính năng AI của chính người dùng; kiểm thử trên trang Key AI chỉ key cá nhân; không API nào trả dạng che/model của key app cho người không phải admin.
- Port đổi: `UserAiCredentialSource.resolveForUser` áp luật key chung, kết quả thành công thêm `keySource`. Port của tool: `DraftAssistantAi.draft` và `InstructionReviewAi.review` trả thêm `keySource` (chỉ để log). `AiCredentialSource`, `AiProvider`, `AiGatewayModels` không đổi.
- Use case mới: `GetAiKeyInUse`. Route mới: `GET /api/account/ai-key/in-use`.
- Context map: dòng Kho bí mật AI và dòng "Kho bí mật AI → Worklog" (đã sửa draft).
- ADR: **ADR-0052** (Proposed, `docs/architecture/adr/0052-shared-app-key-fallback.md`) thay invariant 073, bổ sung ADR-0040, ADR-0046 (ADR A của epic).

## UI (nếu có)
Canvas: https://claude.ai/artifact/GfpzxWRXR8NLRSYf1C7whS (Main, InUseStates sáng/tối, KeyAINarrowDark 720px, KeyAIDelete, WorklogNotice, AiSettings). Duyệt GATE 2 ngày 2026-12-16 (orchestrator, quyền uỷ).
- **Trang `/account/ai-key`**: phần tử `account-ai-key-in-use` ngay sau `account-ai-key-intro`, trước Notice reentry và `account-ai-key-base-url-note`. Ghép từ `Notice` (`flush`, `role="status"`): user/app nền mặc định, none `variant="warning"`. Không heading, không h2 mới. Query riêng (`GET /api/account/ai-key/in-use`); đang tải: `<p>` cùng testid, `aria-busy="true"`, `data-state="loading"`, không `data-source`; lỗi tải: Notice `variant="error"`, `data-state="error"`, nút `account-ai-key-in-use-retry` "Thử lại". Refetch sau Lưu/Xoá key. Thuộc tính: `data-source` = `user|app|none`, `data-reason` chỉ khi `none`.
- **Copy `account-ai-key-in-use`** (tiêu đề · thân):
  - `user`: "Tool AI đang dùng key của bạn" · "Các tool AI của app gọi LiteLLM bằng key bạn đã lưu bên dưới. Nếu bạn xoá key này, tool dùng key chung của app (nếu app có)."
  - `app`: "Tool AI đang dùng key chung của app" · "Bạn chưa lưu key riêng nên các tool AI của app dùng key chung của app; LiteLLM tính chi tiêu vào key của app. Lưu key riêng bên dưới thì tool chuyển sang key của bạn."
  - `none`/`key_not_set`: "Tool AI chưa dùng được" · "Bạn chưa lưu key riêng và app chưa có key chung dùng được. Lưu key của bạn bên dưới, hoặc báo admin."
  - `none`/`key_needs_reentry`: "Tool AI chưa dùng được" · "Key bạn đã lưu cần nhập lại, và app không dùng key chung thay cho key này. Nhập lại key bên dưới, hoặc xoá key của bạn để dùng key chung của app (nếu app có)."
  - `none`/`base_url_not_set`: "Tool AI chưa dùng được" · "Admin chưa đặt địa chỉ LiteLLM của app nên tool AI chưa gọi được. Báo admin."
  - `none`/`base_url_needs_reentry`: "Tool AI chưa dùng được" · "Admin cần nhập lại địa chỉ LiteLLM của app nên tool AI chưa gọi được. Báo admin."
  - đang tải: "Đang tải key đang dùng…"; lỗi tải: "Không tải được key đang dùng" · "Phần còn lại của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại."
- **Hộp xoá key cá nhân**: `DELETE_BODY` giữ nguyên; thêm `<p data-testid="account-ai-key-delete-shared">` "Trong lúc đó, các tool AI dùng key chung của app nếu app có key chung dùng được."; `aria-describedby` trỏ cả hai id.
- **Notice `key_not_set`** (tiêu đề "Chưa có key AI của bạn", link "Mở trang Key AI" giữ nguyên):
  - Chat (`chat-copy.ts`): "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin."
  - Cải thiện instruction (`rules-copy.ts`): "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin."
- **Cài đặt AI**: `<p class="muted t-meta" data-testid="ai-key-shared-note">` sau câu mô tả khối Key của app, trước `ai-key-delete-blocked`, luôn hiện: "Key này cũng là key chung: người dùng chưa lưu key AI riêng dùng nó cho các tool AI của app, và LiteLLM tính chi tiêu của họ vào key này." Hộp xoá key app: chuỗi 068 AC-13 giữ nguyên, thêm `<p data-testid="ai-key-delete-shared">` "Người dùng chưa lưu key AI riêng sẽ không dùng được các tool AI của app cho tới khi app có key mới hoặc họ lưu key riêng."
- Không màn nào cho member thấy dạng che, model hay base URL của key app. Không token mới.
- Đã chấp nhận: khi `none/base_url_*` thì phần tử mới và `account-ai-key-base-url-note` cùng nói về base URL (giữ điều kiện 073); `INTRO_USE` không sửa (spec cấm), phần tử mới gánh phần giải thích.

## Ngoài phạm vi
- Admin thu hẹp phạm vi key chung theo tính năng, danh mục tính năng, Notice khi tính năng bị tắt (115).
- Job dịch do member yêu cầu, nguồn key trên job, lỗi key tách khỏi lỗi job, hành vi khi radio = CLI cho job đó (116). Job dịch của app (poll, Dịch ngay của admin) không đổi.
- App đếm/chặn chi phí theo người; trần sử dụng key chung (chỉ budget LiteLLM, epic QĐ 1).
- Gửi định danh người dùng sang LiteLLM để tách chi tiêu trên key app (đổi AI core).
- Hiện "đang dùng key chung" trong màn của tool (chat, Cải thiện instruction).
- Admin xem key đang dùng của từng member.
- 074 hướng dẫn lấy key.

## Câu hỏi mở
(Orchestrator duyệt theo mặc định; mỗi câu một mặc định + lý do.)
- [ ] 1. **Trạng thái nào rơi sang key app:** **mặc định chỉ `not_set`**; `needs_reentry` và key bị từ chối lúc gọi thì báo lỗi. Lý do: mặc định của epic mục 12 câu 1; người có key riêng không lặng lẽ tiêu key app.
- [ ] 2. **Radio "Claude CLI" có tắt key chung không:** **mặc định không** (key chung dùng được khi key app + base URL dùng được, bất kể radio). Lý do: radio chỉ là engine của job dịch (ADR-0042); chi phí chặn bằng budget LiteLLM hoặc 115.
- [ ] 3. **"Key đang dùng" trả ở đâu:** **mặc định route riêng `GET /api/account/ai-key/in-use`**. Lý do: `AccountAiKeyView` giữ đúng dạng, không re-lock 073 (thêm trường vào view phải sửa 073 AC-13 dòng 729, ngoài quyền uỷ).
- [ ] 4. **Lỗi key chung lúc gọi (401/403/429 khi dùng key app):** **mặc định đổi thành `failed`** (câu sẵn có "… báo admin"), tool không thêm mã. Lý do: đơn giản nhất, không dẫn sai người dùng tới trang Key AI. Phương án khác: mã mới `shared_key_*` + Notice riêng (thêm copy, chạm tool + web).
- [ ] 5. **Trang Key AI có hiện dạng che / model của key app không:** **mặc định không** (chỉ "key chung của app"). Lý do: thông tin key app là của admin (067/068 chỉ cho admin); member không cần để dùng.
- [ ] 6. **Câu "key chung" trên Cài đặt AI + câu thêm trong hộp xoá key app:** **mặc định có**, không chặn xoá. Lý do: xoá key app giờ tắt AI của mọi người không key; 068 AC-13 dùng `toContainText` nên thêm câu không re-lock. Cắt được nếu phình (đường cắt b).
- [ ] 7. **`key=user|app` trong dòng `[worklog-ai]`:** **mặc định có**. Lý do: đối chiếu chi tiêu với LiteLLM ở cổng dùng thật M2 mà không lộ bí mật; cắt được (đường cắt a).
- [ ] 8. **Câu Notice `key_not_set`:** **mặc định đổi thân, giữ tiêu đề và link** (re-lock 095 dòng 165, 098 dòng 167). Lý do: câu cũ "(không dùng key của app)" sai sau 114; giữ tiêu đề để re-lock nhỏ nhất.
- [ ] 9. **Tool có hiện "đang dùng key chung" không:** **mặc định không** ở 114. Lý do: roadmap chỉ yêu cầu trang Tài khoản; tránh đổi thêm màn đã khoá.
- [ ] 10. **Tham số tính năng trên port (chuẩn bị 115):** **mặc định không thêm** ở 114. Lý do: danh mục tính năng là câu hỏi của 115 (epic mục 12 câu 3); chỉ một chỗ gọi ở composition root, 115 thêm rẻ.

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit.)
1. **Domain ai-secrets:** `sharedKeyChoice`, `AiKeySource`, `AiKeyInUse` (hàm thuần, cạnh `credentialDecision`). Test: AC-9.
2. **Application ai-secrets:** `ResolveUserAiCredential.resolveForUser` áp luật + `keySource` (kiểu kết quả riêng của port, `AiCredentialSource` giữ nguyên); `GetAiKeyInUse`. Sửa kỳ vọng unit 073 AC-14 theo ADR-0052. Test: AC-10 (gồm kiểm `CheckUserAiConnection`, `resolve("app")`, `SelectAiProvider`, `DeleteAppAiKey` không đổi).
3. **Composition root + port worklog:** adapter gọi theo nguồn key (ánh xạ lỗi key app → `failed`), `status`; `DraftAiCall` / kết quả `InstructionReviewAi` thêm `keySource`; `send-chat-message.ts`, `review-instruction.ts` nối ` key=`; L17 cập nhật mẫu. Test: AC-11, AC-12. Sau bước này phần chat/Cải thiện instruction của e2e AC-1, AC-2, AC-3, AC-6 (phía server) xanh.
4. **HTTP:** `GET /api/account/ai-key/in-use` trong `registerAccountAiKeyApi` (thêm `getKeyInUse` vào `AccountAiKeyApiDeps`), bảng `api-route.test.ts`. Test: AC-8.
5. **Web (theo mục UI sau design):** phần tử `account-ai-key-in-use` + query riêng, refetch sau Lưu/Xoá và khi focus; thân Notice `key_not_set` ở `chat-copy.ts`, `rules-copy.ts`; câu key chung + câu hộp xoá ở `ai-settings-copy.ts`. Test logic/copy web; e2e 114 AC-4, AC-5, AC-7 xanh.
6. **Docs:** `docs/domain/bounded-contexts/ai-secrets.md` (bỏ "draft 114"), `docs/domain/ubiquitous-language.md`, `docs/domain/context-map.md`; `docs/operations/README.md` (mục Key AI cá nhân "Dùng vào đâu", bảng log `[worklog-ai]`, điều kiện của soạn nháp bằng chat); `docs/product/tools/worklog-assistant/README.md` (các chỗ "key AI cá nhân … không bao giờ key của app" → luật key chung); `apps/app/src/CLAUDE.md` (dòng `contexts/ai-secrets/`, route); `apps/app/web/CLAUDE.md` (quy ước 073 D-10: `key_not_set` giờ là "không key riêng, không key chung"); `docs/spikes/diagnose.md` (bảng kiểm AC-13); ADR-0052 → Accepted + "Ghi nhận khi triển khai"; ADR-0046 thêm một dòng "Bổ sung 114" trỏ ADR-0052.
7. **e2e (bước e2e-writer, trước implement):** viết `e2e/specs/114-shared-app-key.spec.ts`; re-lock 095 dòng 165, 098 dòng 167 theo câu đã chốt (orchestrator chạy `pnpm e2e:lock` theo quyền uỷ campaign).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 13 AC (7 e2e, 5 unit/integration, 1 bảng kiểm tay), Cần UI có; ADR-0052 (Proposed) thay invariant 073; cập nhật draft `ai-secrets.md`, UL, context map; re-lock 2 dòng e2e trong phạm vi epic mục 9 (095 dòng 165, 098 dòng 167); không re-lock 073 với mặc định Câu hỏi 3 |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ, campaign member-self-serve): chốt 10 câu hỏi theo mặc định (chỉ `not_set` rơi sang key app; radio CLI không tắt key chung; route riêng `GET /api/account/ai-key/in-use`; lỗi key app → `failed`; không lộ key app cho member; câu "key chung" ở Cài đặt AI; `key=` trong log; đổi thân Notice `key_not_set`; port chưa có tham số tính năng). Re-lock 095 dòng 165 + 098 dòng 167 (thân Notice) nằm trong mục 9 của epic, làm ở bước khoá e2e. Spec approved. (Bản draft của spec lỡ vào commit be13f59 cùng relock 113.) |
| 2 Design + GATE 2 | 2026-12-16 | designer: canvas https://claude.ai/artifact/GfpzxWRXR8NLRSYf1C7whS. Orchestrator tự duyệt (uỷ quyền): nhận copy 8 state, thân Notice mới (re-lock 095 dòng 165, 098 dòng 167), câu key chung + câu hộp xoá; nhận 6 điểm lệch/thêm (base URL nói hai lần; `data-state` loading/error; testid riêng cho câu thêm; `role=status`). |
| 3 Khoá hành vi + GATE 3 | 2026-12-16 | e2e-writer: `e2e/specs/114-shared-app-key.spec.ts` 8 test (AC-1..AC-8), không thêm harness; re-lock đúng 1 dòng thân Notice `key_not_set` ở 095 (dòng 165) và 098 (dòng 167) (quyền uỷ, epic mục 9). Sửa chữ spec: route seed key app là `/api/admin/ai-settings/app-key`. Orchestrator `pnpm e2e:lock` (66 file); kiểm đỏ trên CI PR #39. |
| 4–5 Implement + verify | 2026-12-16 | implementer 2 lượt: backend cb32b9f..2f30a94, web f0dcc43, docs c7a994a. Typecheck + 6675 unit xanh; CI c7a994a xanh toàn bộ (8 e2e 114, 095 AC-6, 098 AC-4). |
| 6 Review + 7 Đóng | 2026-12-16 | reviewer APPROVE, 2 nit: sửa comment `Deps.userAiCredentials` (d5cc840); để lại listener focus trùng `refetchOnWindowFocus` (mẫu sẵn của 073/068, vô hại). Spec done, roadmap ✅, ADR-0052 Accepted, ADR-0046 Bổ sung 114. |
