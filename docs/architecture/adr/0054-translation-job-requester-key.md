# ADR-0054: Job dịch mang người yêu cầu và luật key; chọn credential theo job; lỗi key tách khỏi lỗi job

- Trạng thái: Accepted (2026-12-16, implement 116)
- Ngày: 2026-12-16
- Liên quan: story 116 (`docs/features/116-member-translate/spec.md`, D-2…D-7); epic `docs/product/epics/member-self-serve.md` (QĐ 1, QĐ 3, QĐ 9, mục 5, mục 7, mục 8 "ADR C", mục 12 câu 2); ADR-0012 (hàng đợi dịch bền), ADR-0042 (engine theo lần chạy job, radio provider, khoá cache), ADR-0052 (key chung, Bổ sung 115 phạm vi theo tính năng), ADR-0053 (mức `scoped`); epic claude-sdk-migration (076, 078 cũ, gộp vào 116)

## Bối cảnh
- Job dịch là một job mỗi issue, gộp mục từ poll và mục Dịch ngay (`requested`); một lần chạy = một lần gọi engine cho cả issue (ADR-0012). Engine chọn mỗi lần chạy theo radio của app, phía API dùng key của app (ADR-0042).
- Epic QĐ 1: job do member yêu cầu dùng luật key chung (key riêng trước, thiếu thì key app), key riêng trả cho bản dịch dùng chung, model theo key. ADR-0052 QĐ 8: job của app (poll, Dịch ngay của admin) giữ radio + key app.
- Epic mục 7: ghi người yêu cầu + nguồn key là cơ sở đối chiếu chi tiêu LiteLLM (không cắt). QĐ 9: gộp 078 "lỗi key tách khỏi lỗi job" (không còn pool, không đổi key).
- Hôm nay lỗi key (401/403/429) tới worker dưới dạng `TranslationFailure("process_failed")` với mã AI ở `detail` (070) và bị thử lại như lỗi dịch.

## Các lựa chọn
**Người yêu cầu khi job gộp mục**
- (a) **Mức job, người bấm gần nhất** đã thêm mục; cả job chạy theo luật key của người đó.
- (b) Theo từng mục (`job_content`): không tách được chi phí vì một lần gọi cho cả issue; thêm cột mà không đổi được ai trả.
- (c) Job member tách khỏi job poll: phá invariant "một job `queued`/`failed` mỗi issue".

**Luật key xác định khi nào**
- (a) **Lúc bấm**, lưu trên job (`app` cho admin, `requester` cho member).
- (b) Lúc chạy theo vai trò hiện tại: Translation phải hỏi Identity; đổi vai trò làm đổi job đã xếp.

**Radio = Claude CLI**
- (a) **Không rẽ nhánh**: mọi job chạy CLI, kể cả job member yêu cầu; không kiểm key lúc bấm.
- (b) Ẩn/vô hiệu nút cho member, server `409`: thêm trạng thái, route đọc provider cho member, ca radio đổi giữa bấm và chạy.

**Lỗi key**
- (a) **Phân loại từ `detail` sẵn có; không cộng lượt thử; key riêng lỗi → `failed` ngay, key app lỗi → chờ như `not_configured`.**
- (b) Như (a) nhưng key riêng lỗi thì gọi lại bằng key app: lặng lẽ tiêu key app, che lỗi key riêng (ADR-0052 lựa chọn 3 đã loại).
- (c) Thêm lý do mới vào `TranslationFailureReason` của `core-translate`: đổi package dùng chung với tool khác mà không cần (đã có `detail`).

## Quyết định
1. `TranslationJob` thêm **người yêu cầu** `requester: { userId, keyRule: "app" | "requester" } | null` (null = job của app/poll) và **nguồn key của lần chạy gần nhất** `lastKeySource: "app" | "user" | "cli" | null`; migration thêm cột trên `job` (không FK sang bảng tài khoản). Luật gộp: Dịch ngay ghi người bấm (ghi đè); poll giữ; gộp job trả về ưu tiên người yêu cầu của job đích; admin "Dịch lại" ở Hàng đợi ghi admin (`app`); **poll mở lại job `failed` vì lỗi key của người yêu cầu thì bỏ người yêu cầu** (một key hỏng không chặn bản dịch của issue cho mọi người).
2. **Luật key cố định lúc bấm**: route Dịch ngay nhận người gọi từ nền tảng (`requesterOf`), admin → `app`, member → `requester`.
3. `TranslationEngineSelector.select(requester)` trả thêm `keySource`. Radio `claude-cli` → CLI (`cli`) cho mọi job. Radio `anthropic-api`: luật `app`/null → key app như ADR-0042 (`app`, thiếu → `not_configured` chờ); luật `requester` → `UserAiCredentialSource.resolveForUser(userId, "member-translate")` (luật key chung có phạm vi, ADR-0052), model theo key, khoá cache `anthropic-api:<model>` như ADR-0042. Một lần chạy dùng đúng một credential.
4. **Kiểm key lúc bấm** chỉ khi radio = API, luật `requester` và có nội dung để xếp: không có key → `409 ai_unavailable` + lý do của luật key chung, không tạo job.
5. **Lỗi key của job:** mã `JobErrorCode` mới `key_rejected` (từ `detail` `key_rejected`/`access_denied`), `rate_limited` (từ `detail` `rate_limited`), `key_unavailable` (luật `requester` không cho key lúc chạy). Không cộng lượt thử. Nguồn `user` lỗi hoặc `key_unavailable` → `failed` ngay, người yêu cầu thấy lý do trên trang issue; nguồn `app` lỗi → chờ `retryMaxDelaySec` như `not_configured`. Không bao giờ rơi từ key riêng sang key app trong cùng lần chạy. `core-translate` không đổi.
6. **Ghi để đối chiếu:** dòng `[translate]` nối `requester=<userId>|-` và `key=app|user|cli`; Hàng đợi (admin) hiện người yêu cầu + nguồn key khi job còn hàng. Không bảng lịch sử chi tiêu.
7. Danh mục key chung thêm `member-translate` (bật mặc định, Bổ sung 115 của ADR-0052).

## Hệ quả
- (+) Admin đối chiếu được chi tiêu LiteLLM theo người yêu cầu và nguồn key qua log; Hàng đợi cho biết job đang chạy bằng key nào.
- (+) Member có key hỏng không làm hỏng lượt thử của job, không chặn bản dịch của người khác lâu dài.
- (−) Key riêng của member trả cho cả mục poll gộp vào job của họ (QĐ 1 đã chấp nhận); mục `requested` của job lỗi key bị poll mở lại thì app trả.
- (−) Ở chế độ CLI, member bấm Dịch tiêu `claude -p` của máy admin như job của app (đảo đề xuất "ẩn/vô hiệu" của epic claude-sdk-migration; CLI sắp bỏ).
- (−) Job xong thì xoá hàng nên người yêu cầu/nguồn key chỉ còn trong log sau đó (ADR-0012 giữ).
- Bổ sung ADR-0042 (chữ ký `select`), ADR-0012 (cột job, mã lỗi, quyết định thử lại), ADR-0052 (job dịch của member là người dùng thứ hai của `resolveForUser`); đã đánh dấu ở cả ba (116).

## Để mở
- LiteLLM báo hết budget bằng 429 hay 400 với virtual key của member (bảng kiểm tay 116); 400 hiện rơi vào `process_failed`.
- Báo lỗi key cho người yêu cầu ngoài trang issue (chuông) để sau (epic: chuông admin để sau).

## Ghi nhận khi triển khai (116)
- **Domain** (`translation-job.ts`): `TranslationRequester { userId, keyRule: JobKeyRule }`, `JobKeySource = "app" | "user" | "cli"`, `JobKeyErrorCode` (ba mã, nằm trong `JobErrorCode`) và `isKeyErrorCode`. Migration `0035-job-requester.sql`: cột `requester_user_id`, `requester_key_rule` (cùng null hoặc cùng có giá trị, `CHECK`), `last_key_source`; hàng cũ null. Repository: `requestTranslation` nhận người bấm, `retryFailed(jobId, now, requester)`, `recordKeySource(jobId, keySource)` (worker gọi ngay sau `select()`, Hàng đợi thấy trong lúc chạy).
- **Luật gộp, chi tiết cài đặt** (bổ sung bảng D-3 của spec):

| Thao tác | Người yêu cầu sau thao tác | `lastKeySource` |
|---|---|---|
| Job vừa `failed` vì lỗi key gộp vào job `queued` cùng issue (`mergeFailed`) | người yêu cầu của job `queued` (null nếu nó là job của app); người yêu cầu của job lỗi key bị bỏ | của job `queued` |
| Poll mở lại job `failed` vì lỗi key (`applyChange`) | null | null (Hàng đợi hiện "Chưa chọn key" tới lần chạy kế) |
| Dịch ngay (`applyRequest`) hoặc "Dịch lại" (`retryFailed`) đổi sang người yêu cầu khác (khác tài khoản hoặc luật key) | người mới | null (nguồn key cũ là của người khác); cùng người thì giữ |

  Các dòng khác của bảng D-3 đúng như spec; `mergeFailed` với job lỗi khác và `mergeRetried` lấy người yêu cầu của job đích nếu có, không thì của job trả về.
- **Chọn credential** (`composition-root.ts`): hàm chung `resolveJobCredential(requester, credentials, userCredentials)` cho cả nhánh thật lẫn fake. Luật `requester` → `resolveForUser(userId, "member-translate")` (key riêng → `user`, key chung → `app`); không cho key → translator `not_configured` (câu `REQUESTER_KEY_UNAVAILABLE_MESSAGE`, `detail` = lý do), `keySource: null`, engine không được gọi, **không** rơi sang `resolve(APP_OWNER)`: key app chỉ tới job của member qua luật key chung. Null hoặc luật `app` → `resolve(APP_OWNER)` như ADR-0042 (thiếu → `not_configured`, nguồn `app`). Radio `claude-cli` → `cli`. Kiểm key lúc bấm: `jobKeyCheckOf` cài port `JobKeyCheck` (radio khác API → ok). Nhánh fake dựng `RecordingEngine` theo model của credential đã chọn (`engine-calls` phân biệt key riêng và key app).
- **Phân loại và quyết định thử lại** (`retry-decision.ts`): `classifyJobError(failure, { requesterKeyMissing })` (thuần); `retryDecision(…, keySource)` thêm tham số nguồn key. `RetryDecision.fail` có `attempts?`: chỉ có ở lỗi key, mang số lượt **trước** lần chạy; repository `fail(jobId, lastError, now, attempts?)` ghi lại số đó (vắng = giữ số claim đã cộng, như trước 116). Nhánh `wait` nhận thêm `key_rejected`, `rate_limited` (key của app).
- **Worker** ghi `EngineRunRecord` với mã **đã phân loại** (setting `translation.lastEngineRun`; `OUTCOMES` của adapter thêm ba mã mới, bản ghi lạ vẫn đọc thành null) và `keySource?` (vắng khi bộ chọn không cho key và ở bản ghi trước 116). Dòng `[translate] FAIL` của lỗi key vẫn in `attempt=<n>/<max>` với `n` là số đã cộng của claim, dù DB giữ số trước lần chạy (job mới bấm: log `attempt=1/…`, DB `0`); không sửa để định dạng dòng giữ một nghĩa ("lần thứ n").
- **Dòng log**: ` requester=<userId>|-` trên OK/RETRY/FAIL/WAIT/CANCEL/SKIP (kể cả FAIL/RETRY `internal` trước khi chọn engine), ` key=app|user|cli` khi bộ chọn đã cho key (vắng ở `key_unavailable` và SKIP).
- **Tình trạng**: `statusProblems` không coi `lastEngineRun` là `engine_failed` khi đó là `key_unavailable`, hoặc `key_rejected`/`rate_limited` với `keySource = user` (lỗi key riêng của người yêu cầu, người đó tự sửa); lỗi của key app (hoặc bản ghi không có nguồn key) vẫn là `engine_failed`. Bảng job lỗi theo lý do và `QUEUE_REASONS` có nhãn ba mã.
- **Read model**: `QueueQuery` trả `requester: { userId, name, keyRule } | null` (tên qua port `AccountNames` ở `tools/translator/shared/ports/`, cài bằng `translatorAccountNamesOf` trên kho tài khoản; tài khoản không còn → `name = null`) và `keySource`. `IssuePageQuery.get(…, viewerUserId)` trả `translateNow.requesterKeyProblem`.
- **Giới hạn đã biết** (để sau, không chặn 116):
  - Khối "Lần gọi model cuối" trên trang Tình trạng chưa phân biệt key app với key riêng: lỗi key riêng của người yêu cầu vẫn hiện huy hiệu Lỗi ở khối đó (không thành vấn đề ở sidebar); câu ghi chú của ba mã (UI-4) nói rõ đó là key riêng và job không tự thử lại.
  - Job `queued` sau `mergeFailed` với job lỗi key mang `lastError` lỗi key (nhãn "… thử lại lúc …") tới lần chạy kế, dù lần đó chạy bằng luật key của job `queued`.
  - Khi key của app lỗi lúc chạy (job chờ), trang issue không có câu "báo admin" cho người dùng: cần read model mang nguồn key của job, ngoài AC (quyết định GATE 2); người dùng thấy nhãn "Dịch lỗi (key bị từ chối), thử lại lúc …".
