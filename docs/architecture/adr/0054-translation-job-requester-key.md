# ADR-0054: Job dịch mang người yêu cầu và luật key; chọn credential theo job; lỗi key tách khỏi lỗi job

- Trạng thái: Proposed (2026-12-16, story 116)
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
- Bổ sung ADR-0042 (chữ ký `select`), ADR-0012 (cột job, mã lỗi, quyết định thử lại), ADR-0052 (job dịch của member là người dùng thứ hai của `resolveForUser`).

## Để mở
- LiteLLM báo hết budget bằng 429 hay 400 với virtual key của member (bảng kiểm tay 116); 400 hiện rơi vào `process_failed`.
- Báo lỗi key cho người yêu cầu ngoài trang issue (chuông) để sau (epic: chuông admin để sau).
