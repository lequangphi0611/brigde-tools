# 116 — Member Dịch ngay / Dịch lại trên board được xem; job ghi người yêu cầu + nguồn key; lỗi key tách khỏi lỗi job

- Trạng thái: done
- Tool: translator (+ nền tảng: mức truy cập route mới, danh mục tính năng key chung)
- Context: **Translation phía app** (người yêu cầu trên job, luật key của job, chọn engine theo job, mã lỗi key, quyết định thử lại; migration `job`); Tracking (chỉ ACL `IssueContentReader`: kiểm issue thuộc phạm vi); nền tảng HTTP (`server/api-route.ts`, cổng phân quyền `decideRouteAccess`, tín hiệu đẩy: mức `scoped`); Kho bí mật AI (chỉ thêm mục `member-translate` vào danh mục, không đổi luật); composition root (bộ chọn engine, kiểm key lúc bấm, tên người yêu cầu cho Hàng đợi); web translator (trang issue/panel: nút Dịch ngay cho member, Notice thiếu key, nhãn lỗi key; Hàng đợi: cột người yêu cầu + nguồn key; Tình trạng: nhãn mã lỗi mới), web nền tảng (nhãn `member-translate` ở `app/ai-connection/shared-key-features.ts`)
- Cần UI: **có** (trang issue/panel của member: nút Dịch ngay, Notice `ai_unavailable`, Notice lỗi key của người yêu cầu; nhãn ba mã lỗi mới ở khối nội dung; Hàng đợi: người yêu cầu + nguồn key; Cài đặt AI: dòng thứ hai của khối Phạm vi key chung). Mục UI để trống chờ bước design

> **Nguồn:** dòng 116 của `docs/product/roadmap.md` ("Member Dịch ngay / Dịch lại trên board được xem; job ghi người yêu cầu + nguồn key (gộp 076); lỗi key tách khỏi lỗi job (gộp 078); mức truy cập ghi mới có phạm vi board (ADR-0031)", cỡ M, phụ thuộc 114, 011, 071, 031); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 1 (key riêng trước, thiếu thì key app, áp cả cho job dịch do member yêu cầu; key riêng trả cho bản dịch dùng chung; model theo key, khoá cache gồm provider + model), QĐ 2 (member có translator được Dịch ngay / Dịch lại khi lỗi, chỉ trong board được xem; không xem hàng đợi, không huỷ job; đổi "member chỉ xem" → ADR), QĐ 3 (không đụng Claude CLI; member bấm Dịch khi app ở chế độ CLI → analyst chọn cách đơn giản nhất), QĐ 9 (gộp 076, 078 vào 116; 079 thay bằng 116); dòng cuối Nhật ký (trả lời mục 13: không chạm 116); mục 3 mục tiêu 2; mục 5 (route `write` chỉ admin là luật của router → mức truy cập mới, làm ở 116; job chưa có cột người yêu cầu / nguồn key → migration); mục 6 M3 dòng 116 và "Xong khi"; mục 7 "Không nên cắt" (ghi người yêu cầu + nguồn key trong 116; quy tắc "chỉ trong board được xem"); mục 8 ADR B, ADR C; mục 9 dòng 116; mục 10; mục 12 câu 2. Phụ thuộc đã ✅: 114 (ADR-0052), 115 (Bổ sung 115 của ADR-0052: "116 thêm đúng một mục `member-translate`… tính năng mới bật mặc định"), 061, 121.
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `fab0990`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, epic member-self-serve (cả Nhật ký, mục 5–12), epic claude-sdk-migration (dòng 076, 078, 079 và đoạn "Radio = CLI trong M2"), roadmap dòng 238–259; `docs/product/tools/translator/README.md`; spec 011 (phản biện, AC), 114 (D-1…D-7, AC, Re-lock), 115 (D-1…D-7, Câu hỏi mở, Workflow log); `docs/domain/bounded-contexts/translation.md`, `ai-secrets.md`, `identity-access.md` (mục Phân quyền), `docs/domain/ubiquitous-language.md`, `docs/domain/context-map.md`; ADR-0031, ADR-0042 (qua translation.md), ADR-0052 (cả Bổ sung 115); code: `server/api-route.ts`, `server/push/route-signals.ts`, `server/tool-catalog.ts`, `contexts/identity-access/domain/tool-access.ts` (`decideRouteAccess`), `contexts/identity-access/domain/session.ts` (`viewerIdOf`), `tools/translator/http/translator-api.ts`, `contexts/translation/{domain/translation-job.ts, application/translate-now.ts, application/translation-engine-selector.port.ts, application/translation-job-repository.port.ts, application/translation-worker.ts}`, `composition-root.ts` (`buildRealTranslationEngines`, `buildFakeTranslationEngines`, `callWithUserAiKey`), `packages/core-translate/src/infrastructure/ai-translator.ts` (ánh xạ `AiCallFailure` → `process_failed` + `detail`), `packages/ai-core/src/application/ai-call-failure.ts`, web `features/issue-reader/{IssueReader.tsx, TranslateNowControl.tsx, translate-now.ts, ListeningNotices.tsx, status-labels.ts, translation-hint.ts}`; e2e `030` (AC-19), `031` (AC-9…AC-14), `032` (AC-13), `011` (AC-10 `toEqual({ queued: 0 })`), `006b-translation-queue`, `061`, `115` (helper `setWorklogShared`, `expectScopeApi`, AC-1, AC-7), `e2e/support/harness.ts` (`failTranslations`, `translatorEngineCalls`, `holdTranslations`).

## User story
Là **member có quyền translator**, khi một issue trên board tôi được xem còn nội dung chưa dịch, có bản dịch cũ hoặc dịch lỗi, tôi muốn tự bấm **Dịch ngay** (cũng là cách **dịch lại** nội dung dịch lỗi) mà không phải nhắn admin; job do tôi yêu cầu gọi model bằng **key riêng của tôi, thiếu thì key chung của app** (luật 114/115), và khi key của tôi có vấn đề tôi được báo rõ để tự sửa. Là **admin**, tôi muốn thấy **ai yêu cầu** và **job chạy bằng key nào** ở Hàng đợi (và trong log) để đối chiếu chi tiêu trên LiteLLM, và lỗi key không bị tính như lỗi dịch.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Route ghi chỉ admin là luật của router:** `decideRouteAccess` (`tool-access.ts`): member có tool → `read`/`self` cho qua, `write` → `forbidden`. `POST /api/issues/:id/translate-now` là `write` (`translator-api.ts:172`), handler **không** nhận phạm vi project (`deps.translateNow(id)`), vì hôm nay chỉ admin (phạm vi `all`) tới được.
- **Web ẩn Dịch ngay với member** bằng `useIsAdmin()` (`IssueReader.tsx:194, 197, 217, 222`); `TranslateNowControl` không render gì khi `count = 0`. Hộp 121 "Cách khắc phục lỗi dịch" chỉ admin (`translation-hint.ts`).
- **Job:** một job mỗi issue, gộp mục poll và mục `requested` (`applyChange`, `applyRequest`, `mergeRetried`, `mergeFailed`); bảng `job` không có cột người yêu cầu / nguồn key. Job xong là xoá hàng.
- **Chọn engine:** `TranslationEngineSelector.select()` không tham số; nhánh thật/fake: radio `claude-cli` → CLI; `anthropic-api` → `credentials.resolve(APP_OWNER)` (key của app), không giải được → translator ném `not_configured` (job chờ, không tính lượt). Khoá cache phía API `anthropic-api:<model của key>`.
- **Lỗi key hôm nay là lỗi dịch thường:** `AiTranslator` gộp `key_rejected` (401), `access_denied` (403), `rate_limited` (429/hết hạn mức) vào `TranslationFailure("process_failed")` và giữ mã AI ở `detail` (070) → worker thử lại tới `maxAttempts` rồi `failed`, nhãn web "Dịch lỗi (Claude CLI lỗi)".
- **Luật key chung có sẵn:** `UserAiCredentialSource.resolveForUser(userId, feature)` (114/115) trả `{ ok, credential, keySource: user|app }` hoặc lý do (`key_not_set`, `key_needs_reentry`, `shared_key_off`, `base_url_*`); danh mục `SHARED_KEY_FEATURES = ["worklog"]` (`server/tool-catalog.ts:32`); phạm vi lưu dạng "danh sách tắt" nên mục mới bật mặc định.
- **Harness:** `failTranslations(count, reason)` chỉ nhận lý do dịch (không `detail`); `translatorEngineCalls()` trả `{ provider, model }` mỗi lần gọi engine (phân biệt được key riêng "m1" và key app "app-m" qua model); member lưu key riêng bằng `PUT /api/account/ai-key`; radio bằng `PUT /api/admin/ai-settings/provider`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 2 và mục 6 M3. 117 (mở URL / Tải nội dung) dùng lại mức truy cập của 116, không làm ở đây. 079 (xem job đã tiêu key của mình) không thuộc 116: người yêu cầu thấy kết quả và lỗi ngay trên trang issue (epic mục 12 câu 2).
2. **"Dịch lại khi lỗi" đã nằm trong nút Dịch ngay** (011 phản biện 4, 011 AC-4): nội dung của job `failed` được `translateNowSelection` chọn. Không thêm nút "Dịch lại" thứ hai cho member; "Dịch lại" của Hàng đợi vẫn chỉ admin (061).
3. **Mức truy cập mới, không đặt ngoại lệ trong route** (ADR B → **ADR-0053**): thêm mức `scoped` = ghi dữ liệu dùng chung **trong phạm vi project được cấp** của tool. Router cho member có tool qua; handler bắt buộc kiểm phạm vi (ngoài phạm vi = không tồn tại, 404, như 031). 116 chỉ chuyển một route (`translate-now`); 117, 118, 120a dùng lại.
4. **Người yêu cầu / nguồn key khi job gộp mục poll và mục member** (epic mục 12 câu 2): một job = một lần gọi cho cả issue, không tách được chi phí theo mục. Đề xuất **"người bấm gần nhất"**: job mang người yêu cầu của lần Dịch ngay gần nhất đã thêm mục; cả job (kể cả mục poll gộp vào) chạy theo luật key của người đó. Hệ quả đã chấp nhận ở QĐ 1 ("key riêng trả cho bản dịch dùng chung"). (Câu hỏi 1)
5. **Luật key cố định lúc bấm, không theo vai trò lúc chạy:** admin bấm → luật `app` (radio + key app, như 071; ADR-0052 QĐ 8: "Dịch ngay của admin" không thuộc key chung); member bấm → luật `requester` (luật key chung của người đó, tính năng `member-translate`). Lưu luật trên job thì worker không phải tra vai trò (Translation không biết Identity). (Câu hỏi 2)
6. **Chế độ CLI: cách đơn giản nhất là không rẽ nhánh.** Radio = `claude-cli` → mọi job chạy CLI như hôm nay, kể cả job member yêu cầu; không kiểm key lúc bấm, không ẩn nút. Lý do: radio là cách job dịch của app gọi model (ADR-0042, ADR-0052 "không đọc radio" cho key chung), CLI sắp bỏ (roadmap "Để sau"); ẩn/vô hiệu nút cần thêm trạng thái, route đọc provider cho member và xử lý radio đổi giữa lúc bấm và lúc chạy. Đảo một đề xuất cũ của epic claude-sdk-migration (dòng 462: "ẩn hoặc vô hiệu kèm lý do") nhưng QĐ 3 của epic này giao cho analyst. (Câu hỏi 3)
7. **Kiểm key lúc bấm** (radio = API, member, có nội dung để đưa vào hàng đợi): luật key chung của member không cho key nào → `409 ai_unavailable` + lý do, không tạo job; web hiện Notice + nút tới trang Key AI (quy ước 073 D-10, như worklog). Không kiểm khi `count = 0` (bấm không có việc vẫn `200 { queued: 0 }`, giữ e2e 011 AC-10 và hai e2e re-lock dưới). Kiểm **chỉ khi bấm**, không tính sẵn lúc mở trang (Câu hỏi 4).
8. **Lỗi key tách khỏi lỗi job** (gộp 078, không còn pool/đổi key): phân loại từ `TranslationFailure.detail` có sẵn (070), không đổi `packages/core-translate`. Ba mã job mới: `key_rejected` (401/403), `rate_limited` (429/hết hạn mức), `key_unavailable` (lúc chạy, luật key của người yêu cầu không cho key nào). **Không tính lượt thử** trong mọi trường hợp. Theo nguồn key của lần chạy:
   - key **riêng** của người yêu cầu (`user`) lỗi, hoặc `key_unavailable` → job `failed` ngay, không tự thử lại; người yêu cầu thấy lý do trên trang issue và tự sửa rồi bấm lại.
   - key **của app** (job của app, hoặc job member chạy bằng key chung) lỗi → job **chờ** như `not_configured` (`retryMaxDelaySec`), tự chạy lại khi admin sửa key; người dùng thấy "báo admin" (đúng ADR-0052 QĐ 6).
   Không bao giờ rơi từ key riêng lỗi sang key app trong cùng lần chạy (ADR-0052 lựa chọn 3 bị loại). (Câu hỏi 5)
9. **Job của người yêu cầu bị lỗi key không được chặn bản dịch của mọi người:** poll gộp nội dung mới vào job `failed` có mã lỗi key của người yêu cầu → job mở lại **không còn người yêu cầu** (thành job của app). Không làm vậy thì một member có key hỏng làm issue đó không dịch được cho ai cho tới khi họ sửa key. Đánh đổi: mục `requested` cũ đi cùng job của app (app trả). (Câu hỏi 6)
10. **Ghi người yêu cầu + nguồn key ở đâu** (mục 7 "Không nên cắt"): trên **job** (cột mới, hiện ở Hàng đợi khi job còn hàng: chờ, đang chạy, lỗi) và trên **dòng log** `[translate]` của mọi lần chạy (`requester=`, `key=`), là chỗ admin đối chiếu với LiteLLM sau khi job xong (job xong thì xoá hàng, ADR-0012). Không thêm bảng lịch sử chi tiêu (app không đếm chi phí, epic mục 4). (Câu hỏi 7)
11. **Re-lock ngoài mục 9 của epic: e2e 115.** Thêm mục `member-translate` vào danh mục (115 đã chốt) làm đổi body `GET|PUT …/shared-key-scope` và số công tắc mà e2e 115 khoá bằng `toEqual` / `toHaveCount(1)`. Không có cách thêm tính năng vào danh mục mà giữ nguyên các dòng đó. **Cần user duyệt** (Câu hỏi 8, mục "Re-lock e2e").
12. **031 AC-10, AC-14 (mục 9 nêu "có thể") không phải re-lock:** cả hai mở issue đã dịch xong (`translateNow.count = 0`) nên nút vẫn không hiện; câu "Nút “Dịch ngay” vẫn dịch được…" chỉ hiện khi `count > 0`. Ràng buộc cho designer/implementer: trang của member **không gọi route `adminOnly` nào** (031 AC-10 bắt mọi phản hồi 403).
13. **Rủi ro chấp nhận:** member bị thu hồi board / bị khoá sau khi bấm thì job đã xếp vẫn chạy theo luật key của họ (không tra lại quyền lúc chạy); member có thể làm hàng đợi dài thêm (ưu tiên 2 của `requested`, như admin); member bấm ở chế độ CLI tiêu `claude -p` của máy admin như job của app.
14. **Cỡ: lớn hơn M (ước L)**, vượt "~1 ngày implement" của vai analyst. Các phần: ADR-0053 + mức `scoped` ở router/cổng/tín hiệu (S); migration + domain gộp người yêu cầu (S–M); bộ chọn engine theo job + kiểm key lúc bấm + danh mục (M); phân loại lỗi key + quyết định thử lại + log (S–M); web trang issue member + Hàng đợi + nhãn (S–M); re-lock 3 file. **Đề xuất tách (không tự đổi số):** giữ ở 116 phần "không nên cắt" (AC-1…AC-9, AC-14…AC-17, AC-19 phần Hàng đợi, AC-20); tách sang một story mới (số do user/strategist cấp) phần lỗi key: AC-10…AC-13, AC-18 phần phân loại/thử lại, AC-19 phần `requesterKeyProblem`, D-6, D-7. Khi tách, 116 tạm giữ hành vi lỗi hôm nay (`process_failed` thử lại rồi `failed`), kèm hệ quả: key riêng hỏng của member có thể giữ job của issue ở `failed` tới khi poll mở lại (vẫn chạy bằng key đó). (Câu hỏi 9)

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Mức truy cập `scoped` (ADR-0053)
- `ApiAccess = "read" | "self" | "scoped" | "write"`. `scoped` = **ghi dữ liệu dùng chung trong phạm vi project được cấp** của tool. Như `write`: không bao giờ `GET`, bắt buộc `Content-Type: application/json` (415), nhận `maxBodyBytes`/`bodyOptional`, không `adminOnly`, không `public`. Router từ chối khai `scoped` cho tool không thuộc danh mục cấp được với `scope: "project"` (hôm nay chỉ `translator`) và cho `app`/`admin`.
- `decideRouteAccess`: admin (`full`) → `allow`; member có tool → `allow`; member không có tool → `forbidden`. Thứ tự `401 → 403 → 415 → handler` không đổi.
- **Handler `scoped` bắt buộc kiểm phạm vi** bằng `projectScopeOf(c)`; ngoài phạm vi trả đúng như không tồn tại (`404 issue_not_found`). Giữ bằng quy ước + review + e2e (router không xem được thân handler, như `self` ở ADR-0031).
- Tín hiệu đẩy (052): `scoped` 2xx như `write` (mọi chủ đề của tool, mọi người nhận được lọc ở trạm).
- 116 đổi đúng một route: `POST /api/issues/:id/translate-now` → `{ tool: "translator", access: "scoped" }`. Các route ghi khác của translator giữ `write` (huỷ, dừng, tạm dừng, dịch lại ở Hàng đợi, Theo dõi lại, mở URL, Tải nội dung, thêm project, kiểm môi trường).

### D-2. Dịch ngay theo người gọi
- `registerTranslatorApi` nhận thêm `requesterOf(c): TranslationRequester` do `server/` cung cấp từ phiên (translator không import Identity): `{ userId, keyRule: "app" }` khi người gọi là admin, `{ userId, keyRule: "requester" }` khi là member.
- Use case `TranslateNow.run(issueId, { scope, requester })`, trong một `UnitOfWork`:
  1. Issue không có, hoặc không có board nào trong `scope` (`isIssueInScope` qua `IssueContentReader`) → `issue_not_found`.
  2. Chọn nội dung (`translateNowSelection`, không đổi). Rỗng → `queued 0` (không kiểm key, không ghi).
  3. `keyRule = requester` → hỏi port mới `JobKeyCheck.check(requester)` (composition root: radio `claude-cli` → ok; radio `anthropic-api` → `resolveForUser(userId, "member-translate")`): không ok → `ai_unavailable { reason }` (`key_not_set` | `key_needs_reentry` | `shared_key_off` | `base_url_not_set` | `base_url_needs_reentry`), không ghi gì. `keyRule = app` không kiểm (như hôm nay: credential app thiếu → job chờ `not_configured`).
  4. Ghi job với người yêu cầu (D-3) → `queued N`.
- HTTP: `200 { queued }` (body không đổi, e2e 011 AC-10 giữ), `404 { error: "issue_not_found" }`, **mới** `409 { error: "ai_unavailable", reason }`. Nhánh thật nudge worker sau commit như cũ. Không log khi từ chối.

### D-3. Người yêu cầu trên job (migration `0035`)
- `TranslationJob.requester: { userId: number; keyRule: "app" | "requester" } | null` (null = job do poll / app tạo) và `TranslationJob.lastKeySource: "app" | "user" | "cli" | null` (nguồn key của lần chạy gần nhất; null = chưa chạy lần nào). Cột mới trên `job` (tên chốt khi implement), có `CHECK`; không FK sang bảng tài khoản (khác context, như `user_project_grant`). Hàng cũ: null.
- Luật gộp (domain thuần, `translation-job.ts`):

| Thao tác | Người yêu cầu sau thao tác |
|---|---|
| Poll tạo job mới (`enqueue`) | null |
| Dịch ngay tạo job mới / gộp vào job `queued` / mở lại job `failed` (`applyRequest`, có ≥ 1 mục) | người bấm (ghi đè người cũ) |
| Poll gộp vào job `queued` (`applyChange`) | giữ nguyên |
| Poll mở lại job `failed` (`applyChange`) có `lastError` ∈ {`key_rejected`, `rate_limited`, `key_unavailable`} | **null** (phản biện 9) |
| Poll mở lại job `failed` lỗi khác | giữ nguyên |
| Job trả về gộp vào job `queued` cùng issue (`mergeRetried`, `mergeFailed`) | người yêu cầu của job `queued` nếu có, không thì của job trả về |
| Admin "Dịch lại" ở Hàng đợi (`retryFailed`) | admin bấm, `keyRule = app` |
| `recover` khi khởi động | giữ nguyên |

- Issue có job `running` + Dịch ngay → job `queued` riêng mang người bấm (invariant cũ). `lastKeySource` giữ qua gộp của job đích; đổi khi một lần chạy chọn engine.

### D-4. Chọn engine theo job
- Port `TranslationEngineSelector.select(requester: JobRequester | null)` (đổi chữ ký 071). Kết quả thêm `keySource: "app" | "user" | "cli"`.

| Radio | Luật key của job | Engine / credential | `keySource` |
|---|---|---|---|
| `claude-cli` | bất kỳ | CLI như hôm nay | `cli` |
| `anthropic-api` | null hoặc `app` | key của app như 071 (không giải được → `not_configured`, chờ) | `app` |
| `anthropic-api` | `requester` | `resolveForUser(userId, "member-translate")`: ok → credential đó (key riêng hoặc key chung), model theo key | `user` hoặc `app` |
| `anthropic-api` | `requester`, luật không cho key | không gọi engine → `key_unavailable` (D-6) | – |

- Khoá cache như 071: `anthropic-api:<model của key đã dùng>`; trúng cache không gọi engine, không tiêu key. Không cache gì giữa hai lần chạy.
- Danh mục key chung: `SHARED_KEY_FEATURES = ["worklog", "member-translate"]` (hằng `MEMBER_TRANSLATE_AI_FEATURE`); nhãn web ở `app/ai-connection/shared-key-features.ts`. Bật mặc định (Bổ sung 115).
- Worker ghi `lastKeySource` lên job ngay sau `select()` (cùng chỗ ghi `provider` cho log), trước khi dịch.

### D-5. Log và Hàng đợi
- Dòng `[translate] OK|RETRY|FAIL|WAIT|CANCEL …` nối ` requester=<userId>|-` (mọi dòng có job) và ` key=app|user|cli` (khi đã chọn engine), sau ` provider=`. Không username, token, model, dạng che. Kiểm thử luật log hiện có (không chứa bí mật) giữ.
- Read model `QueueQuery` (chỉ admin) thêm mỗi hàng `requester: { userId, name, keyRule } | null` (tên qua port `AccountNames` do composition root cài; tài khoản không còn → `name = null`) và `keySource: "app" | "user" | "cli" | null`.

### D-6. Lỗi key của job (gộp 078)
- `JobErrorCode` thêm `key_rejected`, `rate_limited`, `key_unavailable`. Phân loại thuần (`domain/`): `TranslationFailure("process_failed")` có `detail` `key_rejected` hoặc `access_denied` → `key_rejected`; `detail` `rate_limited` → `rate_limited`; luật `requester` không cho key → `key_unavailable` (bộ chọn trả translator ném `TranslationFailure("not_configured", …, detail = lý do)`, worker nhận ra nhờ luật của job). `not_configured` của luật `app` giữ như 071.
- Quyết định (mở rộng `retry-decision.ts`), **mọi nhánh không cộng lượt thử** (`attempts` trả về giá trị trước lần chạy):

| Mã | `keySource` của lần chạy | Hành động |
|---|---|---|
| `key_rejected`, `rate_limited` | `user` | `failed` ngay |
| `key_rejected`, `rate_limited` | `app` | chờ `retryMaxDelaySec` (như `not_configured`) |
| `key_unavailable` | – | `failed` ngay |

- `failedCountsByReason()` và trang Tình trạng nhận ba mã mới (nhãn web).

### D-7. Read model trang issue
- `GET /api/issues/:id` thêm `translateNow.requesterKeyProblem: { reason: "key_rejected" | "rate_limited" | "key_unavailable" } | null`: khác null **chỉ khi** người xem là người yêu cầu của job `failed` của issue và `lastError` là một trong ba mã (để Notice riêng cho người yêu cầu). Trường `translateNow.count` không đổi.

### D-8. Yêu cầu cho designer (không phải thiết kế)
- **Trang issue / panel của member:** hiện `TranslateNowControl` như admin (`translate-now`, `translate-now-done`, `translate-now-error`); câu `TRANSLATE_NOW_CLOSED_NOTE` trong hộp "Đã đóng" / "Không theo dõi" hiện cho member khi `count > 0`. Không đổi: "Theo dõi lại" (`issue-relisten`) chỉ admin; hộp 121 `translation-error-hint` chỉ admin; câu member của hộp "Không theo dõi" (031 AC-14 khoá) giữ nguyên.
- **Notice `ai_unavailable` sau khi bấm** (`translate-now-ai-notice`, `data-reason`): `key_not_set`, `key_needs_reentry`, `shared_key_off` có nút/link "Mở trang Key AI" (`/account/ai-key`, quy ước 073 D-10, câu theo tinh thần Notice worklog nhưng nói về Dịch issue); `base_url_*` → "báo admin", không link. Nút Dịch ngay giữ nguyên để bấm lại sau khi sửa key.
- **Notice lỗi key của người yêu cầu** (`translate-now-key-problem`, `data-reason`, khi `requesterKeyProblem` khác null): `key_rejected` / `key_unavailable` → link tới trang Key AI; `rate_limited` → key hết hạn mức hoặc bị giới hạn, thử lại sau / báo admin. Cùng chỗ với Notice ở trên (designer chọn), không trùng lặp với nhãn khối.
- **Nhãn khối** (`status-labels.ts` `REASONS`): ba mã mới, ví dụ "key AI bị từ chối", "key AI bị giới hạn hoặc hết hạn mức", "không có key AI dùng được"; dạng câu theo nhãn hiện có ("Dịch lỗi (…)", "… thử lại lúc …"). Không đổi câu của mã cũ (008 khoá).
- **Hàng đợi (admin):** mỗi hàng thêm người yêu cầu (`queue-row-requester`, `data-key-rule`; null → chữ cho job của app/poll) và nguồn key (`queue-row-key-source`, `data-key-source` = `app|user|cli|none`). Phân biệt "key chung của app" (luật `requester` + `app`) với "key của app" (luật `app`). Không đổi testid, nhóm, thứ tự đã khoá ở 006b/112/121.
- **Cài đặt AI:** khối `ai-shared-scope-block` có dòng thứ hai `ai-shared-scope-member-translate` (nhãn + mô tả ngắn: Dịch ngay / Dịch lại của member trên Issue Translator). Câu `lead2` ("Job dịch issue của app không thuộc phạm vi này.") giữ nguyên (e2e 115 khoá bằng `toContainText`); muốn đổi là thêm dòng re-lock.
- **Trang Tình trạng (admin):** nhãn ba mã mới trong bảng job lỗi theo lý do.
- Ràng buộc: trang của member không gọi route `adminOnly` (031 AC-10). State: đang gửi, lỗi mạng (có sẵn), 720px, dark.

### D-9. Harness
- `failTranslations(count, reason, detail?)`: thêm `detail` (lý do AI: `key_rejected`, `access_denied`, `rate_limited`) để làm lần dịch kế tiếp ném `TranslationFailure(reason, …, detail)`. Không endpoint mới khác. Key riêng của member: `PUT /api/account/ai-key` (phiên member); key app, base URL, radio, phạm vi: route admin như 071/114/115; phân biệt key đã dùng bằng `translatorEngineCalls()[].model`.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; "mem1" = member có translator, được cấp board P2 ("Bảng thứ hai") nhưng không P1; issue `I_Y` trên P2, `I_A` chỉ trên P1 (như e2e 031). `APPTOKEN`/`"app-m"`, `TOKEN1`/`"m1"`, `URL` như spec 114. "API sẵn" = base URL đã đặt + key app đã lưu + radio "API (LiteLLM)". "Issue cần dịch" = issue đã tải nội dung, title/body lưu im lặng chưa dịch (như e2e 011 AC-1), `translateNow.count ≥ 1`. "Không chứa bí mật" như 114.

```gherkin
Scenario: AC-1 Member Dịch ngay trên board được xem (radio Claude CLI)
  Given radio "Claude CLI", I_Y là issue cần dịch, mem1 chưa có key riêng, key app chưa lưu
  When mem1 mở /issues/I_Y
  Then nút translate-now "Dịch ngay (N)" hiện
  When mem1 bấm
  Then translate-now-done hiện; các khối "Đang chờ dịch"; POST trả 200 { queued: N }
  When harness giữ lần dịch rồi bơm hàng đợi, admin mở /queue
  Then hàng I_Y ở nhóm Đang dịch có queue-row-requester là mem1 (data-key-rule="requester") và queue-row-key-source data-key-source="cli"
  When thả lần dịch
  Then trang của mem1 hiện bản dịch; translatorEngineCalls() cuối = { provider: "claude-cli" }; không toast
  And mem1 không nhận phản hồi 403 nào trong suốt kịch bản

Scenario: AC-2 Radio API, member có key riêng: job chạy bằng key riêng
  Given API sẵn, mem1 đã lưu key riêng (TOKEN1, "m1"), I_Y cần dịch
  When mem1 bấm Dịch ngay và hàng đợi chạy
  Then translatorEngineCalls() cuối = { provider: "anthropic-api", model: "m1" }; bản dịch hiện
  And trong lúc job đang chạy (giữ lần dịch), /queue của admin ghi người yêu cầu mem1 và nguồn key "user"

Scenario: AC-3 Radio API, member không key riêng: dùng key chung; admin tắt member-translate thì bị chặn lúc bấm
  Given API sẵn, mem1 chưa có key riêng, I_Y cần dịch
  When mem1 bấm Dịch ngay và hàng đợi chạy
  Then translatorEngineCalls() cuối có model "app-m"; Hàng đợi (lúc đang chạy) ghi nguồn key "app" với luật "requester" (key chung)
  Given I_V (P2) cần dịch, admin PUT shared-key-scope { feature: "member-translate", shared: false }
  When mem1 bấm Dịch ngay
  Then POST trả 409 { error: "ai_unavailable", reason: "shared_key_off" }; translate-now-ai-notice data-reason="shared_key_off" có link "Mở trang Key AI" tới /account/ai-key
  And không job nào được tạo (khối vẫn "Chưa dịch"), engine không được gọi
  And worklog của mem1 vẫn dùng key chung (phạm vi worklog không đổi)

Scenario: AC-4 Kiểm key lúc bấm (radio API) theo luật key chung
  Given API sẵn trừ điều kiện từng bước, I_Y cần dịch
  When key app không dùng được (khoá chủ mất, admin chỉ lưu lại base URL) và mem1 không có key riêng, mem1 bấm
  Then 409 { error: "ai_unavailable", reason: "key_not_set" } và Notice có link tới /account/ai-key
  When key riêng của mem1 "Cần nhập lại" (khoá chủ mất, admin lưu lại base URL + key app), mem1 bấm
  Then 409 reason "key_needs_reentry"
  When mem1 bấm trên issue không còn gì cần dịch (count = 0)
  Then 200 { queued: 0 } (không kiểm key)
  And mọi body không chứa bí mật

Scenario: AC-5 Chỉ trong board được xem; hợp đồng HTTP của translate-now
  Then POST /api/issues/I_A/translate-now (phiên mem1, I_A chỉ trên P1) trả 404 { error: "issue_not_found" }, không job nào của I_A
  And POST /api/issues/khong-co/translate-now (mem1) trả 404 { error: "issue_not_found" }
  And issue nằm trên cả P1 và P2 thì mem1 bấm được (như 031 AC-12)
  And member không có tool translator → 403 { error: "forbidden" }; không phiên → 401; thiếu Content-Type JSON → 415
  And route nằm trong bảng route: tool "translator", access "scoped"

Scenario: AC-6 Dịch ngay của admin và job của poll không đổi luật key
  Given API sẵn, admin không có key riêng, I_A cần dịch
  When admin bấm Dịch ngay và hàng đợi chạy
  Then 200 { queued: N } như 011, engine gọi với model "app-m"; Hàng đợi (lúc đang chạy) ghi người yêu cầu admin, luật "app", nguồn key "app"
  And job tạo bởi poll (issue mới) không có người yêu cầu (chữ cho job của app) và chạy bằng key app
  And admin có key riêng thì job admin yêu cầu vẫn chạy bằng key app (model "app-m")

Scenario: AC-7 Job gộp mục poll và mục member: người bấm gần nhất
  Given API sẵn, mem1 có key riêng ("m1"), I_Y có title/body lưu im lặng chưa dịch và một comment mới đang nằm trong job queued do poll (không người yêu cầu)
  When mem1 bấm Dịch ngay
  Then title/body vào cùng job queued đó; Hàng đợi ghi người yêu cầu mem1
  When hàng đợi chạy
  Then đúng một lần gọi engine, model "m1", dịch cả comment mới lẫn title/body

Scenario: AC-8 Member Dịch lại nội dung dịch lỗi
  Given radio "Claude CLI", job của I_Y (do poll) đã failed sau đủ lượt thử (timeout)
  When mem1 mở /issues/I_Y
  Then khối hiện "Dịch lỗi (quá thời gian)" và nút "Dịch ngay (N)"
  When mem1 bấm và hàng đợi chạy
  Then bản dịch hiện; job mở lại mang người yêu cầu mem1 (kiểm ở Hàng đợi trước khi chạy)

Scenario: AC-9 Member vẫn không vận hành hàng đợi (061, 006b giữ nguyên)
  Then với phiên mem1: GET /api/queue → 403; POST /api/issues/I_Y/cancel-translation, /api/queue/jobs/:id/retry, /api/queue/pause, /api/issues/I_Y/relisten → 403 { error: "forbidden" }
  And trang issue của mem1 không có issue-relisten, translation-error-hint; sidebar không có Hàng đợi, Tình trạng

Scenario: AC-10 Key riêng bị từ chối lúc chạy: failed ngay, không tính lượt, báo người yêu cầu
  Given API sẵn, mem1 có key riêng, I_Y cần dịch, harness làm lần dịch kế tiếp lỗi process_failed detail key_rejected
  When mem1 bấm Dịch ngay và hàng đợi chạy một lần
  Then job failed với lastError "key_rejected", attempts = 0, không có lần chạy thứ hai khi đồng hồ tiến quá base delay
  And các khối hiện nhãn "Dịch lỗi (…key bị từ chối…)" theo mục UI; trang của mem1 có translate-now-key-problem data-reason="key_rejected" với link tới /account/ai-key
  And trang của admin không có translate-now-key-problem; /queue nhóm Lỗi ghi mã key_rejected và người yêu cầu mem1
  And detail access_denied cho cùng kết quả key_rejected
  When I_Y có comment mới trên GitHub và poll chạy
  Then job mở lại không còn người yêu cầu và chạy bằng key app (model "app-m")

Scenario: AC-11 Key riêng hết hạn mức lúc chạy
  Given như AC-10 nhưng lỗi có detail rate_limited
  Then job failed lastError "rate_limited", attempts = 0; Notice của mem1 data-reason="rate_limited" theo mục UI (không link Key AI bắt buộc)
  When mem1 bấm Dịch ngay lại (lần dịch kế tiếp thành công)
  Then job chạy lại bằng key riêng, bản dịch hiện

Scenario: AC-12 Key của app lỗi lúc chạy: chờ, không tính lượt, tự chạy lại
  Given API sẵn, job của I_A do poll (hoặc job member chạy bằng key chung), harness làm lần dịch kế tiếp lỗi detail key_rejected
  When hàng đợi chạy
  Then job queued với lastError "key_rejected", attempts không đổi, nextAttemptAt = bây giờ + retryMaxDelaySec; khối hiện "Dịch lỗi (…), thử lại lúc …"
  And không có translate-now-key-problem cho ai
  When đồng hồ tiến tới nextAttemptAt và lần dịch kế tiếp thành công
  Then bản dịch hiện
  And cùng hành vi với detail rate_limited

Scenario: AC-13 Luật key của người yêu cầu không cho key lúc chạy
  Given API sẵn, mem1 có key riêng, mem1 bấm Dịch ngay (job queued), rồi mem1 xoá key riêng và admin tắt member-translate trước khi hàng đợi chạy
  When hàng đợi chạy
  Then engine không được gọi; job failed lastError "key_unavailable", attempts = 0; Notice của mem1 data-reason="key_unavailable" có link tới /account/ai-key

Scenario: AC-14 Phạm vi key chung có mục "member-translate"
  When admin mở /admin/ai-settings
  Then ai-shared-scope-block có hai công tắc: ai-shared-scope-worklog và ai-shared-scope-member-translate, cả hai bật mặc định
  And GET /api/admin/ai-settings/shared-key-scope trả đúng { features: [{ feature: "worklog", shared: true }, { feature: "member-translate", shared: true }] }
  When admin tắt member-translate
  Then GET /api/account/ai-key/in-use của mem1 (không key riêng, key app có) trả đúng { source: "app", excludedFeatures: ["member-translate"] }

Scenario: AC-15 Mức truy cập scoped (logic thuần + router)
  Then decideRouteAccess: full → allow; member có tool → allow; member không tool → forbidden; với scoped
  And createApiRouter ném lỗi khi khai scoped cho GET, kèm adminOnly, kèm public, cho tool "app"/"admin" hoặc tool có scope "none"
  And route scoped 2xx phát tín hiệu như write; 4xx không phát
  And bảng route của translator: chỉ translate-now là scoped; các route ghi khác giữ write

Scenario: AC-16 Người yêu cầu trên job (domain + repository)
  Then luật gộp đúng bảng D-3 cho enqueue, applyRequest, applyChange (cả mở lại job failed lỗi key → null), mergeRetried, mergeFailed, retryFailed, recover
  And migration 0035 thêm cột với CHECK; hàng job cũ đọc ra requester null, lastKeySource null; repository ghi/đọc đủ hai trường
  And Dịch ngay khi issue có job running tạo job queued riêng mang người bấm

Scenario: AC-17 Chọn engine theo job
  Then select(requester) đúng bảng D-4 cho radio × luật × trạng thái key (key riêng set / not_set + key app set / shared_key_off / needs_reentry / base_url_*)
  And credential truyền cho provider là của key đã chọn; khoá cache "anthropic-api:<model>"; luật app không giải được giữ not_configured (071)
  And JobKeyCheck: radio CLI → ok; radio API + luật key chung không cho key → lý do tương ứng
  And TranslateNow: ngoài phạm vi → issue_not_found không ghi; count 0 → queued 0 không gọi JobKeyCheck; ai_unavailable không ghi

Scenario: AC-18 Phân loại lỗi key và quyết định thử lại
  Then process_failed + detail key_rejected|access_denied → key_rejected; rate_limited → rate_limited; detail khác hoặc không detail → process_failed như cũ
  And quyết định đúng bảng D-6; attempts sau lần chạy lỗi key bằng attempts trước lần chạy
  And dòng [translate] có requester=<id>|- và key=app|user|cli (khi đã chọn engine), không chứa token, model, username

Scenario: AC-19 Hàng đợi và trang issue mang người yêu cầu, nguồn key (read model)
  Then QueueQuery trả requester { userId, name, keyRule } | null và keySource cho mỗi hàng; tài khoản không còn → name null
  And IssuePageQuery trả translateNow.requesterKeyProblem chỉ cho người xem là người yêu cầu của job failed lỗi key; người khác và job lỗi thường → null

Scenario: AC-20 Bảng kiểm Windows (tay, LiteLLM thật)
  Given bản có 116 đã deploy, radio "API (LiteLLM)", một member có key riêng và một member không có
  When mỗi member bấm Dịch ngay trên một issue của board mình được xem
  Then dòng [translate] OK có requester=<id> key=user (member có key) và key=app (member không key)
  And LiteLLM ghi chi tiêu vào đúng virtual key tương ứng (Cần kiểm chứng trên giao diện chi tiêu LiteLLM; chỉ ghi có/không vào Workflow log)
  And ghi mã HTTP LiteLLM trả khi virtual key của member hết budget nếu tái hiện được (Cần kiểm chứng: 429 hay 400; 400 hiện rơi vào process_failed)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/116-member-translate.spec.ts` |
| AC-2 | e2e | e2e ở trên |
| AC-3 | e2e | e2e ở trên |
| AC-4 | e2e (UI + `page.request`) | e2e ở trên |
| AC-5 | e2e (`page.request`) + bảng route | e2e ở trên; `apps/app/src/server/api-route.test.ts` |
| AC-6 | e2e | e2e ở trên |
| AC-7 | e2e + unit (AC-16) | e2e ở trên |
| AC-8 | e2e | e2e ở trên |
| AC-9 | e2e (`page.request`) | e2e ở trên |
| AC-10 | e2e (harness `failTranslations` có `detail`) | e2e ở trên |
| AC-11 | e2e | e2e ở trên |
| AC-12 | e2e | e2e ở trên |
| AC-13 | e2e | e2e ở trên |
| AC-14 | e2e (+ re-lock e2e 115) | e2e ở trên |
| AC-15 | unit + integration HTTP | `apps/app/src/contexts/identity-access/domain/tool-access.test.ts`; `apps/app/src/server/api-route.test.ts`; `apps/app/src/server/push/route-signals.test.ts` |
| AC-16 | unit + integration SQLite | `contexts/translation/domain/translation-job.test.ts`; `contexts/translation/infrastructure/sqlite-translation-job-repository.test.ts` (dưới `apps/app/src/tools/translator/`) |
| AC-17 | unit | `contexts/translation/application/translate-now.test.ts`; `apps/app/src/translation-engine-selector.wiring.test.ts` |
| AC-18 | unit | `contexts/translation/domain/retry-decision.test.ts`; `contexts/translation/application/translation-worker.test.ts`; `contexts/translation/application/translate-line.test.ts` |
| AC-19 | unit | `apps/app/src/tools/translator/queries/queue.test.ts`, `queries/issue-page.test.ts` |
| AC-20 | bảng kiểm tay | `docs/spikes/diagnose.md` (mục mới "Kiểm Dịch ngay của member (116)") |

### Re-lock e2e đã khoá
**Trong phạm vi mục 9 của epic (dòng 116):**
1. `e2e/specs/030-tool-project-permissions.spec.ts` **dòng 186** (test "AC-19 Member không gọi được route ghi…"): bỏ `"/api/issues/I_A/translate-now"` khỏi mảng đường dẫn mong đợi 403 (giữ `/api/issues/I_A/read`, `/api/queue/pause`). Tuỳ e2e-writer thêm một kiểm `200 { queued: 0 }` riêng (I_A đã dịch xong, trong phạm vi `org:fake/1`).
2. `e2e/specs/032-lan-access.spec.ts` **dòng 219–221** (test "AC-13 Member vào và dùng app qua host LAN"): `translate-now` của member trên `I_P2` (trong phạm vi, đã dịch) đổi từ `403 { error: "forbidden" }` thành `200 { queued: 0 }`. Dòng 222–224 (`/api/queue` 403) giữ.
3. `e2e/specs/031-translator-member-readonly.spec.ts` AC-10 (dòng 154), AC-14 (dòng 244): **không re-lock** (phản biện 12): issue đã dịch xong, `count = 0`, nút và câu nhắc không hiện; ràng buộc "không gọi route `adminOnly`" giữ AC-10 xanh.

**Ngoài mục 9 của epic (cần user duyệt riêng, Câu hỏi 8):** `e2e/specs/115-shared-key-scope.spec.ts`, do danh mục có thêm `member-translate`:
4. **dòng 198** (helper `setWorklogShared`, dùng ở AC-2…AC-6): `toEqual({ features: [{ feature: FEATURE, shared }] })` → body có thêm `{ feature: "member-translate", shared: true }` (hoặc so riêng mục `worklog`).
5. **dòng 206** (helper `expectScopeApi`, dùng ở AC-1, AC-5, AC-7): như dòng 198.
6. **dòng 415** (test "AC-1 Admin thấy và đổi phạm vi key chung…"): `block.getByRole("switch")).toHaveCount(1)` → 2.
7. **dòng 713** (test "AC-7 Hợp đồng HTTP của phạm vi key chung"): `toEqual({ features: [{ feature: FEATURE, shared: false }] })` → thêm mục `member-translate`.
Không đổi gì khác của 115 (copy `SCOPE.*`, testid `ai-shared-scope-worklog`, mã lỗi, `excludedFeatures: ["worklog"]` ở dòng 653 vẫn đúng vì `member-translate` bật).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm 116): **Ghi trong phạm vi board** (`access: "scoped"`), **Người yêu cầu job** (`TranslationJob.requester`, `TranslationRequester`), **Luật key của job** (`keyRule` = `app` | `requester`), **Nguồn key của lần chạy** (`lastKeySource`, `keySource` = `app` | `user` | `cli`), **Lỗi key của job** (`key_rejected`, `rate_limited`, `key_unavailable`), tính năng key chung **`member-translate`**. Sửa dòng "Dịch ngay", "Chế độ chỉ xem", "Mức truy cập route", "Danh mục tính năng key chung", "Nguồn key".
- Aggregate / invariant: `TranslationJob` thêm `requester`, `lastKeySource`; invariant mới (draft ở `translation.md`): một lần chạy job dùng đúng một credential, theo luật key của job lúc chạy; key riêng lỗi không bao giờ rơi sang key app trong cùng lần chạy; lỗi key không cộng lượt thử; job lỗi key của người yêu cầu mở lại bởi poll thì mất người yêu cầu. Không event mới; `TranslationReady` không đổi.
- Port mới hoặc đổi: `TranslationEngineSelector.select(requester)` (+ `keySource`); `JobKeyCheck` (mới, Translation khai, composition root cài bằng `resolveForUser`); `IssueContentReader` thêm cách kiểm issue thuộc phạm vi; `TranslationJobRepository` ghi/đọc `requester`, `lastKeySource`, `retryFailed(jobId, now, requester)`; `AccountNames` (đọc tên tài khoản cho Hàng đợi, composition root cài). `registerTranslatorApi` nhận `requesterOf`. Kho bí mật AI: chỉ danh mục thêm `member-translate`.
- Migration: `0035` (cột trên `job`).
- ADR: **ADR-0053** (Proposed) mức truy cập `scoped` (ADR B, sửa ADR-0031, đảo "member chỉ xem" của 031 cho thao tác Dịch); **ADR-0054** (Proposed) người yêu cầu + luật key trên job, chọn credential theo job, lỗi key tách khỏi lỗi job, chế độ CLI (ADR C, bổ sung ADR-0042, ADR-0012, ADR-0052).

## UI (nếu có)
Canvas: https://claude.ai/artifact/SLgSUHqHHZCjojBz3NYums (artboard Main, IssueStates, IssueNarrowDark, Labels, Queue, QueueNarrowDark, AiSettings).

### UI-1. Trang issue / panel của member
- Bố cục như admin. `TranslateNowControl` ở cột phải `.head`. Chỉ bỏ cổng `useIsAdmin` ở 3 chỗ: `TranslateNowControl`, `translate-now-error`, câu `TRANSLATE_NOW_CLOSED_NOTE` (hộp "Đã đóng" và "Không theo dõi"). Không đổi `issue-relisten`, `translation-error-hint`, câu member của hộp Không theo dõi.
- Mọi Notice về key ở một chỗ, ngay dưới đầu trang (chỗ `translate-now-error`). Ưu tiên: `translate-now-error` hoặc `translate-now-ai-notice` (loại trừ nhau), rồi `translate-now-key-problem`; ai-notice đang hiện thì ẩn key-problem. `Notice variant="warning"`, link màu `--ai`.
- Dữ liệu chỉ từ phản hồi 409 của POST và `translateNow.requesterKeyProblem` của `GET /api/issues/:id`; trang member không gọi thêm GET nào, không gọi route `adminOnly`.
- State nút: đang gửi (disabled, `aria-busy`, "Đang gửi…"); đã gửi `translate-now-done`; lỗi mạng/5xx `translate-now-error`. 409 `ai_unavailable`: hiện ai-notice, không hiện done/error, nút vẫn hiện; Notice mất khi bấm lần kế hoặc count về 0 (`use-translate-now` phân biệt 409 có `reason` với lỗi mạng). count = 0: không nút, không câu nhắc, không Notice (giữ 031 AC-10/AC-14).
- `translate-now-ai-notice` (`data-reason`, `role="alert"`; link `translate-now-ai-key-link` "Mở trang Key AI" tới `/account/ai-key` ở 3 lý do đầu):
  - `key_not_set`: "Chưa có key AI của bạn" / "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được nên chưa dịch được. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin."
  - `key_needs_reentry`: "Cần nhập lại key AI" / "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI rồi bấm Dịch ngay lại."
  - `shared_key_off`: "Key chung không dùng cho Dịch ngay" / "Admin đã tắt key chung của app cho Dịch ngay của thành viên, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin."
  - `base_url_not_set` (không link): "AI chưa được cài cho app" / "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dịch được. Báo admin."
  - `base_url_needs_reentry` (không link): "Cài đặt AI của app cần làm lại" / "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa dịch được. Báo admin."
- `translate-now-key-problem` (`data-reason`, `role="note"`; link `translate-now-key-problem-link` khi có):
  - `key_rejected` (có link): "AI từ chối key của bạn" / "Lần dịch issue này bằng key AI riêng của bạn bị từ chối: key có thể đã hết hạn, bị thu hồi hoặc không có quyền gọi model. Kiểm tra hoặc thay key ở trang Key AI rồi bấm Dịch ngay lại."
  - `rate_limited` (không link): "Key AI của bạn đang bị giới hạn" / "Lần dịch issue này bằng key AI riêng của bạn không chạy được vì key đang bị giới hạn số yêu cầu hoặc đã hết hạn mức. Đợi ít phút rồi bấm Dịch ngay lại; nếu vẫn lỗi, báo admin."
  - `key_unavailable` (có link): "Không có key AI để dịch" / "Lúc dịch, bạn không còn key AI riêng dùng được và key chung của app không dùng được cho Dịch ngay của bạn. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin."
- Nhãn khối (`status-labels.ts` `REASONS`): `key_rejected` "key bị từ chối"; `rate_limited` "key bị giới hạn hoặc hết hạn mức"; `key_unavailable` "không có key AI dùng được". Ví dụ "Dịch lỗi (key bị từ chối)", "Dịch lỗi (key bị từ chối), thử lại lúc 10:30". Câu placeholder và các chuỗi 011 giữ nguyên.

### UI-2. Hàng đợi (admin)
- Dòng thứ ba `t-meta` trong `.main`, dưới `rowMeta`: `<p class="requester">` gồm 2 span nối " · ": `queue-row-requester` (`data-key-rule` = `requester|app|none`; tên in đậm `--ink`) và `queue-row-key-source` (`data-key-source` = `user|app|cli|none`; `--ink-muted`). Testid, nhóm, thứ tự đã khoá ở 006b/112/121 không đổi.
- Người yêu cầu: "Yêu cầu bởi {name}"; tài khoản không còn: "Yêu cầu bởi tài khoản không còn (#{userId})"; không có người yêu cầu: "Job của app (tự dịch)".
- Nguồn key: `requester`+`user` "Key riêng của người yêu cầu"; `requester`+`app` "Key chung của app"; `app`/không người yêu cầu + `app` "Key của app"; `cli` "Claude CLI"; null "Chưa chọn key".

### UI-3. Cài đặt AI và trang Key AI
- Khối Phạm vi key chung có thêm hàng `ai-shared-scope-member-translate`; mọi state 115 áp y nguyên; câu dẫn giữ nguyên.
- Nhãn `member-translate` (`app/ai-connection/shared-key-features.ts`): "Issue Translator (Dịch ngay của thành viên)". Mô tả (`ai-settings-copy.ts`): "Dịch ngay của thành viên trên board được xem, cả dịch lại nội dung dịch lỗi. Dịch ngay của admin và job tự dịch vẫn dùng key của app." Nhãn tự chảy vào câu lỗi lưu 115 và câu "Key chung không dùng cho …" ở trang Key AI.

### UI-4. Tình trạng (`QUEUE_REASONS`, `status-queue-reason` `data-reason`)
- `key_rejected` "Key bị từ chối": "Key AI riêng của người yêu cầu bị LiteLLM từ chối (hết hạn, bị thu hồi hoặc không có quyền gọi model). Job không tự thử lại: người đó thay key ở trang Key AI rồi bấm Dịch ngay."
- `rate_limited` "Key bị giới hạn hoặc hết hạn mức": "Key AI riêng của người yêu cầu bị giới hạn số yêu cầu hoặc hết hạn mức trên LiteLLM. Job không tự thử lại: người đó bấm Dịch ngay lại sau."
- `key_unavailable` "Không có key AI dùng được": "Lúc chạy, người yêu cầu không có key riêng dùng được và key chung không dùng được cho họ (chưa lưu, cần nhập lại, hoặc đã tắt ở khối Phạm vi key chung). Job không tự thử lại."
- Implementer kiểm: nếu `lastEngineRun.outcome` mang được 3 mã mới thì `engineNote` không được in "Job tự thử lại theo lịch" cho các mã này.

## Ngoài phạm vi
- Mở issue bằng URL / Tải nội dung cho member (117); thêm board (118+).
- Member xem Hàng đợi, huỷ / dừng job, tạm dừng hàng đợi, Theo dõi lại (061, epic mục 4).
- Danh sách "job đã tiêu key của tôi" (079 cũ), bảng lịch sử chi tiêu, đếm/chặn chi phí theo người (epic mục 4).
- Toast "issue mới, chưa dịch được" của 078 cũ; báo lỗi key qua chuông (chuông admin để sau).
- Gửi định danh người dùng sang LiteLLM trong request (thay đổi AI core; 114 phản biện 9).
- Gỡ provider `claude-cli` (Để sau).
- Đổi copy `lead2` của khối Phạm vi key chung (giữ để không thêm re-lock).

## Câu hỏi mở
(Orchestrator duyệt theo mặc định; mỗi câu một mặc định + lý do. **Không câu nào đổi quyết định sản phẩm đã chốt ở epic**: các mặc định giữ QĐ 1, QĐ 2, QĐ 3, mục 4 và mục 7 "Không nên cắt". **Câu 8 cần user** vì re-lock e2e ngoài mục 9 của epic (ngoài quyền uỷ). **Câu 9 cần user nếu chọn tách** vì tách làm thêm story/số ngoài lộ trình đã duyệt. Câu 3 đảo một đề xuất cũ của epic claude-sdk-migration nhưng QĐ 3 của epic này giao analyst chọn, nên tự duyệt được.)
- [ ] 1. **Người yêu cầu / nguồn key của job gộp mục poll và mục member** (epic mục 12 câu 2): **mặc định "người bấm gần nhất" ở mức job**; cả job chạy theo luật key của người đó. Lý do: một job = một lần gọi cho cả issue, không tách được chi phí theo mục; QĐ 1 đã chấp nhận key riêng trả cho bản dịch dùng chung; theo dõi người yêu cầu theo từng mục cần cột trên `job_content` mà không đổi được ai trả.
- [ ] 2. **Luật key cố định lúc bấm theo vai trò người bấm** (admin → `app`, member → `requester`): **mặc định có**. Lý do: ADR-0052 QĐ 8 ("Dịch ngay của admin" là job của app); worker không phải tra vai trò lúc chạy (Translation không biết Identity); đổi vai trò sau khi bấm không đổi job đã xếp.
- [ ] 3. **Member bấm khi radio = Claude CLI** (epic QĐ 3, mục 12 câu 2): **mặc định chạy bằng CLI như job của app, không ẩn/vô hiệu nút, không kiểm key**. Lý do: cách đơn giản nhất (không trạng thái mới, không route đọc provider cho member, không ca radio đổi giữa bấm và chạy); radio quyết định engine của job (ADR-0042); CLI sắp bỏ. Ghi rõ: đảo đề xuất "ẩn hoặc vô hiệu kèm lý do" ở epic claude-sdk-migration dòng 462 (đề xuất của strategist, chưa phải QĐ của user; QĐ 3 epic này giao analyst). Phương án khác nếu không muốn member tiêu CLI của admin: `409 { error: "ai_unavailable", reason: "cli_mode" }` + Notice "app đang dịch bằng Claude CLI, chỉ admin bấm được" (thêm 1 AC, không đổi re-lock).
- [ ] 4. **Kiểm key của member khi nào:** **mặc định chỉ khi bấm** (409 + Notice). Lý do: một chỗ kiểm, không thêm trường vào `GET /api/issues/:id` cho mọi lượt mở trang; member sửa key xong bấm lại được ngay. Phương án khác: tính sẵn `translateNow.blockedBy` để thay nút bằng Notice từ đầu (như `ai` của chat worklog).
- [ ] 5. **Lỗi key theo nguồn key** (gộp 078): **mặc định key riêng lỗi → `failed` ngay; key app lỗi → chờ `retryMaxDelaySec`; không cộng lượt thử ở cả hai**. Lý do: key riêng chỉ người yêu cầu sửa được (tự thử lại vô ích, chặn issue); key app do admin sửa, job tự chạy lại như `not_configured` (071); không rơi sang key app (ADR-0052 lựa chọn 3 bị loại). Gộp 403 `access_denied` vào `key_rejected` (ít mã, cùng cách sửa: đổi key/xin quyền model).
- [ ] 6. **Poll mở lại job lỗi key của người yêu cầu:** **mặc định bỏ người yêu cầu (thành job của app)**. Lý do: một key hỏng của member không được chặn bản dịch của issue cho mọi người; poll là việc của app. Đánh đổi: mục `requested` cũ đi cùng job app (app trả).
- [ ] 7. **Ghi người yêu cầu + nguồn key ở đâu:** **mặc định cột trên `job` (Hàng đợi khi job còn hàng) + dòng log `[translate]` (`requester=`, `key=`) cho mọi lần chạy**; không bảng lịch sử. Lý do: job xong thì xoá (ADR-0012); log là nguồn đối chiếu theo thời gian với LiteLLM; app không đếm chi phí (epic mục 4).
- [ ] 8. **(CẦN USER — re-lock ngoài mục 9 của epic)** Thêm `member-translate` vào danh mục làm phải sửa 4 dòng của `e2e/specs/115-shared-key-scope.spec.ts` (198, 206, 415, 713): **mặc định đề xuất re-lock** (chỉ mở rộng body/số công tắc, ý nghĩa test giữ nguyên). Lý do: 115 đã chốt "116 thêm đúng một mục"; không có cách thêm mục mà giữ `toEqual`/`toHaveCount(1)`. Nếu user không duyệt: 116 không đưa `member-translate` vào danh mục, job member dùng luật key chung **không có phạm vi** (cần một đường riêng trong Kho bí mật AI vì `resolveForUser` bắt buộc mã thuộc danh mục), và admin không tắt được key chung cho Dịch của member — trái mục 6 M2 của epic (danh mục gồm "dịch do member yêu cầu"), nên không khuyên.
- [ ] 9. **(CẦN USER nếu tách) Cỡ L, vượt M của roadmap:** **mặc định đề xuất giữ một story 116 và làm hai lượt implementer** (lượt 1: AC-1…AC-9, AC-14…AC-17, AC-19 phần Hàng đợi, AC-18 phần dòng log; lượt 2: lỗi key AC-10…AC-13, AC-18 phần phân loại/thử lại, AC-19 phần `requesterKeyProblem`, D-6, D-7, phần Notice lỗi key và nhãn mã mới của D-8). Lý do: phần lỗi key dùng chung migration, bộ chọn engine và cột nguồn key của lượt 1; một PR giữ e2e và re-lock một lần. Nếu muốn PR nhỏ hơn: tách lượt 2 thành story mới (số do user/strategist cấp, không đổi số 116); 116 khi đó giữ hành vi lỗi hôm nay (phản biện 14). Lượt 2 **không** thuộc "Không nên cắt" của epic.
- [ ] 10. **Admin "Dịch lại" ở Hàng đợi:** **mặc định người yêu cầu thành admin (luật `app`)**. Lý do: cùng nguyên tắc "người bấm gần nhất"; admin không sửa được key riêng của member nên chạy lại bằng key app mới có ích.
- [ ] 11. **Member bị thu hồi board / bị khoá sau khi bấm:** **mặc định job đã xếp vẫn chạy theo luật key đã lưu**, không tra lại quyền lúc chạy. Lý do: Translation không biết Identity; job ngắn; admin vẫn huỷ được ở Hàng đợi.

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, kiểm chứng bằng test nêu kèm. Nếu chọn hai lượt (Câu 9): lượt 1 = bước 1–9 trừ phần đánh dấu (L2); lượt 2 = phần (L2).)
1. **Nền tảng: mức `scoped`.** `ApiAccess` thêm `scoped`; ràng buộc đăng ký ở `createApiRouter` (non-GET, không `adminOnly`/`public`, chỉ tool `scope: "project"`); `decideRouteAccess`; `route-signals` coi như `write`; bảng route test. Kiểm: AC-15 (unit).
2. **Domain Translation.** `JobRequester`, `TranslationJob.requester`, `lastKeySource`; luật gộp D-3 trong `translation-job.ts`; (L2) `JobErrorCode` + phân loại lỗi key + quyết định D-6 trong `retry-decision.ts`. Kiểm: AC-16 phần domain, AC-18 (L2).
3. **Migration `0035` + repository.** Cột + `CHECK`; `SqliteTranslationJobRepository` ghi/đọc, `requestTranslation` nhận người yêu cầu, `retryFailed` nhận người bấm, ghi `lastKeySource`. Kiểm: AC-16 phần SQLite.
4. **Application.** `TranslateNow.run(issueId, { scope, requester })` + port `JobKeyCheck` + kiểm phạm vi qua `IssueContentReader`; `TranslationEngineSelector.select(requester)`; worker truyền người yêu cầu, ghi `lastKeySource`, log `requester=`/`key=`; (L2) nhánh lỗi key. Kiểm: AC-17 phần use case, AC-18.
5. **Danh mục + composition root.** `MEMBER_TRANSLATE_AI_FEATURE` trong `SHARED_KEY_FEATURES`; `buildRealTranslationEngines`/`buildFakeTranslationEngines` theo bảng D-4 (credential theo `resolveForUser`); cài `JobKeyCheck`, `AccountNames`, `requesterOf`. Kiểm: AC-17.
6. **Read model.** `QueueQuery` (người yêu cầu, nguồn key); (L2) `IssuePageQuery.translateNow.requesterKeyProblem`. Kiểm: AC-19.
7. **HTTP.** `translate-now` → `scoped`, nhận phạm vi + người yêu cầu, `409 ai_unavailable`. Kiểm: AC-5 (integration), bảng route.
8. **Harness.** `failTranslations` nhận `detail` (route `/__test__/translator/failures`, `ScriptedTranslator`); cập nhật `docs/architecture/testing-harness.md`.
9. **Web.** Trang issue/panel: bỏ cổng `useIsAdmin` của Dịch ngay và câu nhắc; Notice `ai_unavailable`; (L2) Notice lỗi key + nhãn ba mã; Hàng đợi: người yêu cầu + nguồn key; Tình trạng: nhãn mã mới; nhãn `member-translate` ở `shared-key-features.ts`. Kiểm: e2e 116 + re-lock 030, 032, 115.
10. **Docs.** ADR-0053/0054 → Accepted kèm ghi nhận khi triển khai; `translation.md`, `identity-access.md`, `ai-secrets.md`, UL, context map; hướng dẫn tool translator (màn `/issues/:id`, `/queue`, bảng kiểm Windows "Quyền"); `docs/operations/README.md` (dòng log `[translate]` có `requester=`, `key=`; mã lỗi mới); `docs/spikes/diagnose.md` mục bảng kiểm AC-20.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 20 AC (14 e2e, 5 unit/integration, 1 bảng kiểm tay), Cần UI có; ADR-0053, ADR-0054 (Proposed); draft UL, `translation.md`, `identity-access.md`, `ai-secrets.md`, context map. Cỡ ước L (vượt M): đề xuất một story hai lượt implementer hoặc tách phần lỗi key (Câu 9, cần user nếu tách). Re-lock: 030 dòng 186, 032 dòng 219–221 (trong mục 9); **115 dòng 198, 206, 415, 713 ngoài mục 9 → cần user (Câu 8)**; 031 AC-10, AC-14 không re-lock |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ) các câu 1–7, 10, 11 theo mặc định analyst (người bấm gần nhất ở mức job; luật key cố định lúc bấm; radio CLI member vẫn chạy CLI; kiểm key lúc bấm; key riêng lỗi → failed ngay, key app lỗi → chờ; poll mở lại bỏ người yêu cầu; cột trên job + log; Dịch lại ở Hàng đợi → người yêu cầu là admin; không tra lại quyền lúc chạy). Câu 9: giữ một story 116, hai lượt implementer (không đổi số). Câu 8 (re-lock 4 dòng e2e 115 ngoài mục 9 epic): **chờ user**. Spec approved. |
| 2 Design + GATE 2 | 2026-12-16 | designer: canvas https://claude.ai/artifact/SLgSUHqHHZCjojBz3NYums. Orchestrator tự duyệt (uỷ quyền): nhận nhãn "key bị từ chối" (khớp AC-10), testid link riêng, ai-notice `role=alert`, ẩn key-problem khi ai-notice hiện, nhãn `member-translate` chữ "Dịch ngay của thành viên", `data-key-rule`/`data-key-source` = `none`. Không thêm câu "báo admin" cho người dùng khi key của app lỗi (cần read model mang nguồn key, ngoài AC; ghi để user xem cuối chiến dịch). Implementer kiểm `engineNote` với 3 mã mới. |
| 3 Khoá hành vi + GATE 3 | 2026-12-16 | e2e-writer: `e2e/specs/116-member-translate.spec.ts` 15 test (AC-1..AC-14); harness `failTranslations(count, reason, detail?)` + route `/__test__/translator/failures` nhận `detail`. Re-lock trong mục 9 (uỷ quyền): 030 dòng 186 (bỏ translate-now khỏi mảng 403), 032 dòng 220–221 (200 `{queued:0}`). Sửa chữ spec AC-3 (dùng I_V), AC-4 (key app không dùng được). Re-lock 115 dòng 198/206/415/713 **chờ user** (bản sửa sẵn để ngoài lock; e2e 115 sẽ đỏ trên CI tới khi user duyệt). Orchestrator `pnpm e2e:lock` (68 file). Implementer: bộ chọn engine fake phải dựng `RecordingEngine` theo credential của job; sửa câu `engine-calls` ở testing-harness.md. |
| Re-lock 115 | 2026-12-16 | user duyệt ("Cho sửa", 10:18Z): re-lock `e2e/specs/115-shared-key-scope.spec.ts` dòng 198, 206, 713 (`toEqual` thêm `{ feature: "member-translate", shared: true }`) và 415 (`toHaveCount(2)`); ý test giữ nguyên. |
| 4–5 Implement + verify | 2026-12-16 | implementer 3 lượt + docs: mức `scoped` (ADR-0053), migration 0035, catalog `member-translate`, job ghi người yêu cầu + `lastKeySource`, Dịch ngay kiểm key lúc bấm (409 `ai_unavailable`), mã lỗi key + `classifyJobError`/`retryDecision`, worker log `requester=`/`key=`, Hàng đợi + Tình trạng, web. Orchestrator tự chốt khoảng trống (ghi ADR-0054 mục Ghi nhận): job lỗi key gộp vào job chờ thì bỏ người yêu cầu của nó; bỏ người yêu cầu thì xoá nguồn key; Tình trạng không tính lỗi key riêng của người yêu cầu. ADR-0053, ADR-0054 Accepted. CI `1d46d03` xanh (cả e2e 116 và 115/030/031/032 đã re-lock). |
| 6 Review + 7 Đóng | 2026-12-16 | reviewer APPROVE, không must-fix. Sửa should-fix 1 (`bbb94ae`: Dịch ngay / Dịch lại đổi người yêu cầu thì bỏ nguồn key cũ). Nit 1 (log FAIL lỗi key in `attempt=` theo claim) giữ như ADR-0054 đã ghi; nit 2–3 để lại. Hạn chế đã ghi: khối "Lần gọi model cuối" không tách key app/key riêng; job chờ sau gộp mang `lastError` lỗi key. |
