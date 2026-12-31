# 221 — Ghi lỗi có giờ, người, tool, mã lỗi

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`)
- Cần UI: không
- Epic: `docs/product/epics/app-operations.md` (mốc 1). Phần `b` (server) xong trước, phần `f` (web báo trang hỏng) làm sau.

## User story
Là admin, tôi muốn app tự ghi lại lỗi nào xảy ra, lúc nào, với ai, ở tool nào, để khi có người báo "app lỗi" tôi nói được nguyên nhân trong vài phút mà không phải mở file log.

Story này chỉ bắt đầu ghi. Chưa có màn hình nào: trang Lỗi là 225.

## Luật
Bốn loại lỗi:

| Loại | Là gì | Ví dụ |
|---|---|---|
| Lỗi hệ thống (`system`) | App tự hỏng | route ném lỗi hoặc trả 500, không ghi được DB, sao lưu lỗi, toast lỗi |
| Lỗi hệ ngoài (`external`) | GitHub, Jira, Slack hoặc AI không trả lời dùng được | Jira hết giờ, GitHub mất mạng, job dịch hỏng vì AI |
| Trang web hỏng (`web`) | Trang hỏng ở máy người dùng, web báo | màn hình không vẽ được, không tải được file của bản cũ |
| Lỗi thao tác (`input`) | Người dùng bấm nút và server từ chối | nhập sai, dòng bị chặn, token của họ hết hạn |

- **Ghi gì:** giờ, người, tool, loại, mã lỗi, chỗ xảy ra (đường khai báo của route, tên tiến trình nền, hoặc vị trí trong file JS của app). **Không ghi:** nội dung, thông điệp lỗi, id issue, tên board, địa chỉ, thứ người dùng gõ.
- **Không tính là lỗi:** chưa đăng nhập hoặc không có quyền (401, 403); đọc dữ liệu (`GET`) trả 4xx, vì đó thường là trạng thái bình thường như "chưa kết nối Jira"; request người dùng đã bỏ giữa chừng (trừ lỗi hệ thống); lỗi thao tác khi chưa biết là ai (đăng nhập sai, đăng ký bằng link mời).
- **Lỗi do hệ ngoài thì tính cho hệ ngoài**, không tính là lỗi thao tác, dù người dùng là người bấm. Ngược lại, hệ ngoài từ chối vì token, key AI riêng hay ticket của chính người đó thì là lỗi thao tác. GitHub thì khác: app dùng một tài khoản chung, nên tài khoản đó mất đăng nhập hay thiếu scope là lỗi hệ ngoài, dù ai bấm. Tài khoản đó không thấy một board hay issue riêng thì GitHub chỉ nói "không tìm thấy", app không phân biệt được với địa chỉ sai, nên vẫn là lỗi thao tác. Giới hạn do app đặt (vd một lần đọc worklog có quá 50 ticket) là lỗi hệ thống.
- **Một request tính mỗi lỗi một lần.** Log lô mười dòng mà Jira từ chối cả mười là một lỗi người dùng gặp, không phải mười.
- **Lỗi không có người:** quét GitHub, dịch tự động, toast, sao lưu. Job dịch do member yêu cầu thì ghi cho member đó.
- **Gộp:** cùng người, tool, loại, mã, chỗ, lặp lại trong 10 phút kể từ lần trước và cùng ngày VN thì là một dòng chi tiết, có lần đầu, lần cuối, số lần.
- **Trần:** mỗi người tối đa 300 dòng chi tiết mỗi ngày; quá thì chỉ cộng số đếm ngày.
- **Giữ:** chi tiết 30 ngày, số đếm theo ngày 365 ngày; tự xoá ở lần ghi đầu tiên của mỗi ngày.

## Acceptance criteria

```gherkin
Scenario: AC-1 App tự hỏng khi xử lý một yêu cầu
  Given người dùng có tool Todo
  When họ thêm một sticky và server không ghi được DB, hoặc route ném lỗi bất ngờ
  Then có một lỗi hệ thống với giờ, người đó, Todo, mã lỗi và đường của route
  And response cho người dùng giữ nguyên như trước

Scenario: AC-2 Hệ ngoài hỏng
  When Jira hết giờ lúc người dùng đọc worklog
  Then có một lỗi hệ ngoài của Jira với mã nói rõ là hết giờ
  When GitHub lỗi lúc quét board
  Then có một lỗi hệ ngoài của GitHub, không gắn với ai
  When job dịch do member yêu cầu hỏng vì AI
  Then có một lỗi hệ ngoài của AI gắn với member đó

Scenario: AC-3 Log cả lô lên Jira hỏng một phần dù server trả 200
  Given một lô ba dòng: một dòng log được, một dòng Jira từ chối ticket, một dòng Jira mất mạng
  Then có một lỗi thao tác cho dòng bị từ chối và một lỗi hệ ngoài cho dòng mất mạng
  And một dòng Jira đã ghi mà app không lưu lại được là lỗi hệ thống
  And không có lời nhắn nào của Jira trong dữ liệu ghi

Scenario: AC-4 Người dùng nhập sai
  When người dùng bấm lưu và server trả 4xx
  Then có một lỗi thao tác với mã server trả
  When một GET trả 4xx không phải lỗi hệ ngoài, một request chưa đăng nhập hay không có quyền
  Then không ghi gì

Scenario: AC-5 Trang web hỏng ở máy người dùng
  When web báo trang của Todo không vẽ được, kèm vị trí trong file JS của app
  Then có một lỗi trang web của người đó ở Todo
  When thân có tool lạ, mã lạ, trường thừa, vị trí không đúng dạng, hoặc quá dài
  Then 400 invalid_input và không ghi gì
  When chưa đăng nhập
  Then 401
  And không trường nào nhận chữ tự do

Scenario: AC-6 Lỗi lặp được gộp
  Given cùng một người gặp cùng một lỗi ba lần, cách nhau dưới 10 phút
  Then chi tiết là một dòng, số lần 3, có lần đầu và lần cuối
  And số đếm của ngày là 3
  When lỗi đó lặp lại sau hơn 10 phút, hoặc sang ngày VN khác
  Then thêm một dòng chi tiết

Scenario: AC-7 Tự xoá
  Given có chi tiết của 30 và 31 ngày trước, số đếm của 365 và 366 ngày trước
  When có lỗi đầu tiên của hôm nay
  Then chi tiết 31 ngày trước và số đếm 366 ngày trước bị xoá, hai loại kia còn

Scenario: AC-8 Ghi lỗi không làm hỏng hay làm chậm việc chính
  Given không ghi được DB
  When một route trả lỗi
  Then response giữ nguyên và không phải chờ lần ghi lỗi
  And log có một dòng báo ghi hỏng, không có tên người dùng
  When DB ghi được trở lại
  Then các lỗi đang chờ được ghi với đúng giờ đã xảy ra

Scenario: AC-9 Một người lỗi liên tục không làm đầy DB
  Given một người đã có 300 dòng chi tiết hôm nay
  When họ gặp thêm lỗi khác
  Then số đếm ngày vẫn tăng, không thêm dòng chi tiết
  And lỗi của người khác vẫn ghi đủ

Scenario: AC-10 App tắt êm thì không mất lỗi vừa xảy ra
  Given một lỗi vừa xảy ra, chưa kịp ghi
  When app nhận tín hiệu tắt (SIGINT, SIGTERM)
  Then lỗi đó có trong DB

Scenario: AC-11 Web tự báo khi trang hỏng
  Given người dùng đã đăng nhập
  When một màn hình của Todo không vẽ được
  Then server có đúng một lỗi trang web của họ ở Todo
  And màn hình hiện như khi chưa có tính năng này

Scenario: AC-12 Báo hỏng thì im lặng
  Given server không nhận được báo cáo
  When một màn hình hỏng
  Then không câu báo lỗi thêm, không gửi lại, không gửi lặp khi cùng lỗi xảy ra liên tục
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1, AC-4 | unit | `apps/app/src/server/monitoring/error-api.test.ts`, `apps/app/src/server/monitoring/api-error.test.ts` | b |
| AC-2 | unit | `apps/app/src/server/monitoring/error-api.test.ts`, và test cạnh từng nơi báo lỗi (mục "Nơi báo lỗi") | b |
| AC-3 | unit | `apps/app/src/server/monitoring/error-api.test.ts`, `apps/app/src/tools/worklog-assistant/contexts/worklog/application/log-draft-batch.test.ts` | b |
| AC-5 | unit | `apps/app/src/server/monitoring/error-api.test.ts` | b |
| AC-6 – AC-9 | unit | `apps/app/src/contexts/monitoring/application/record-errors.test.ts` | b |
| AC-10 | unit | `apps/app/src/lifecycle.test.ts` | b |
| AC-11, AC-12 | e2e | `e2e/specs/221-error-log.spec.ts` | f |

## Hợp đồng API
`POST /api/client-errors` — `{ tool: "app", access: "self" }`, `Content-Type: application/json`, trần thân 512 byte.

| | |
|---|---|
| Thân | `{ "tool": "<id>", "code": "<mã>", "at"?: "<file>.js:<dòng>:<cột>" }`, strict |
| `tool` | mọi id trong `KNOWN_TOOLS` (`apps/app/src/server/tool-catalog.ts`), gồm `app` (Tài khoản, khung chung) và `admin` (khu Quản trị) |
| `code` | `render_failed` (màn hình không vẽ được), `script_error` (lỗi JS không ai bắt), `promise_rejected` (promise lỗi không ai bắt), `asset_failed` (không tải được file của app, thường là tab mở từ bản cũ) |
| `at` | vị trí trong file JS đã build: `<tên>-<mã băm 8 ký tự>.js:<dòng>:<cột>`, chỉ tên file, không địa chỉ. Không lấy được, hay file không có mã băm, thì bỏ trường này |
| 200 | `{ "ok": true }` |
| 400 | `invalid_input` |
| 401, 403, 415 | như mọi route `self` |

Người và giờ lấy từ phiên và đồng hồ server. Web gửi một lần rồi thôi: không đọc kết quả, không gửi lại; tự chặn gửi lặp cùng (`tool`, `code`, `at`) trong một lần mở tab. Không bao giờ gửi `message`, `stack` hay địa chỉ trang. Route không phát tín hiệu đẩy và không tính là thao tác.

Harness cho e2e của phần `f`: `GET /__test__/errors` → `{ events: [{ day, userId, tool, kind, code, source, firstAt, lastAt, count }], days: [{ day, userId, tool, kind, code, count }] }`, mới nhất trước; `userId` là `null` khi không của ai. Gọi route này thì ghi ngay các lỗi đang chờ rồi mới đọc. `/__test__/reset` xoá hết.

Mã lỗi (`code`) là `mã` hoặc `mã:lý_do`. Lỗi hệ ngoài luôn là `github_failed`, `jira_failed`, `slack_failed`, `ai_failed` kèm lý do (`jira_failed:timeout`, `jira_failed:http_503`), nên đọc mã là biết hệ nào. Route ném lỗi là `unhandled`, kèm mã SQLite nếu có.

## Nơi báo lỗi
**Route:** móc bao quanh mọi route `/api/*` trong `createApiRouter`, cả cổng lẫn handler, đọc mã `error` và lý do trong `reason`, `check`, `read` của response lỗi (`apps/app/src/server/monitoring/api-error.ts`). Đứng ngoài: `/api/events`, `/api/usage`, `/api/client-errors`.

**Cổng Jira** được bọc (`jira-error-watch.ts`): mọi lần Jira không trả lời dùng được đều được báo cho người của request đang xử lý, kể cả khi use case nuốt lỗi và route trả 200 (kiểm trùng, chat, đếm ngày thiếu, kiểm ticket bộ rule). Đã báo một hệ ngoài rồi thì response lỗi theo sau của đúng hệ đó không ghi lần nữa; hệ khác hỏng trong cùng request thì vẫn ghi.

**Tự báo qua port `ErrorReporter`** (việc không có response lỗi nào để đọc):

| Nơi | Lúc |
|---|---|
| Quét GitHub | board quét hỏng (`github_failed` khi do GitHub, `poll_failed` khi do app); quét xong nhưng app không ghi được một phần (`poll_partial`) |
| Dịch (`TranslationWorker`) | job hỏng hẳn; job phải chờ vì key; worker không đọc/ghi được DB. Lần hẹn thử lại thì không báo |
| Toast (`ToastDispatcher`) | gửi hỏng |
| Sao lưu (`PeriodicBackup`) | lượt sao lưu hỏng |
| Log lô lên Jira (`DraftBatchWriter`, log tay và tự log) | dòng Jira từ chối; app không lưu được trước hay sau lần gửi |
| Tự log tới giờ hẹn (`RunAutoLog`, 206) | mỗi ngày của một người chạy trong `within({ source: "auto-log", userId })`: mỗi lỗi một lần; lỗi bất ngờ là `auto_log_failed` |
| AI của Worklog Assistant | lần gọi hỏng, với lý do thật (màn hình chỉ nói "hỏng" khi do key chung); nháp quá trần nên app không gọi AI (`ai_failed` loại hệ thống) |
| Danh sách channel, memo của Slack Catchup | Slack hoặc AI hỏng; memo hỏng hoặc chỉ xong một phần |

## Tác động domain
- Thuật ngữ mới: Lỗi của app, Loại lỗi, Dòng chi tiết lỗi, Số lỗi theo ngày (`docs/domain/ubiquitous-language.md`).
- Context Số đo vận hành thêm model lỗi (`docs/domain/bounded-contexts/monitoring.md`). Không event.
- Port mới: `ErrorReporter` (`apps/app/src/shared/ports/error-reporter.port.ts`, để tool báo mà không import context), `ErrorLogRepository` (`apps/app/src/contexts/monitoring/application/error-log-repository.port.ts`), adapter SQLite, migration `0054-error-log`.
- ADR: bổ sung `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Không có màn hình.

## Hiệu năng
- Cỡ dữ liệu thật và trần: chi tiết tối đa 300 dòng × 51 (50 người và app) × 30 ngày, khoảng 460 nghìn hàng trong ca xấu nhất; thực tế dự kiến vài nghìn. Số đếm ngày: vài mã mỗi người mỗi ngày, dưới 100 nghìn hàng một năm.
- Mở màn hoặc bấm nút phát bao nhiêu request: không thêm. Response lỗi được đọc thêm một lần trong RAM; response thành công không tốn gì. Lỗi gom trong RAM rồi một giây sau ghi cả nhóm trong một transaction, nên request không chờ ghi. DB đang khoá thì thử lại thưa dần (1, 5, 30, 60 giây), vì mỗi lần thử có thể chặn app tới 5 giây. RAM giữ tối đa 500 lỗi khác nhau.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có gì để chờ.

## Ngoài phạm vi
- Đọc lỗi ra API hay màn hình (225). Số lần gọi hệ ngoài và tỷ lệ lỗi (222).
- App chết đột ngột: không ghi được gì vào DB lúc đó, launcher đã ghi trong `service.log`. Deploy và dừng trên Windows cũng dừng cứng (`taskkill /F`, ADR-0026) nên mất các lỗi của khoảng một giây cuối.
- Trang hỏng khi chưa đăng nhập: không biết là ai.

## Để 225 và 227 lưu ý
- Lỗi thao tác chỉ nổi lên khi một người gặp cùng mã từ 3 lần trong ngày. Lấy từ chi tiết, không từ số đếm ngày, để bỏ các lần trùng lúc hệ ngoài đang hỏng (so `firstAt`–`lastAt` với lỗi hệ ngoài cùng tool). Lỗi quét GitHub và job chờ key thưa hơn 10 phút nên thành nhiều dòng rời: nới khoảng so theo chu kỳ quét (tới 60 phút) và nhịp chờ của job (30 phút).
- Chi tiết của người đã chạm trần 300 dòng trong ngày là không đủ; số đếm ngày vẫn đúng.
- Số người bị ảnh hưởng = số `userId` khác nhau của cùng mã; lỗi nền không có người nên không nói được ai bị.
- Một lần Jira hỏng có thể ra nhiều dòng ở cùng một người, mỗi route một dòng. Đếm sự cố thì gộp theo mã và thời gian, đừng cộng số dòng.
- `jira_failed:timeout` cũng gồm lần app tự hết hạn chờ khi đọc nhiều ticket.
- Vị trí trong file JS chỉ đọc được khi có bản build đúng phiên bản; `lastAt` cho biết lúc đó đang chạy bản nào.

- `promise_rejected` không kèm vị trí có thể đến từ tiện ích trình duyệt, không chắc là lỗi của app.
- `asset_failed` trên Chrome, Edge: kèm vị trí là file tải được nhưng ném lúc chạy; không kèm vị trí là không tải được (tab mở từ bản cũ, mất mạng) hoặc file sai cú pháp. Trình duyệt khác chưa kiểm.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: loại lỗi, làm sạch mã, mốc gộp và xoá; migration 0054; port và adapter SQLite.
2. `RecordErrors` (gom RAM, ghi mỗi giây, thử lại), dòng log `[errors]`, dừng trong `lifecycle`.
3. Móc quanh route trong `createApiRouter`, phân loại response, `POST /api/client-errors`.
4. Port `ErrorReporter`, bọc cổng Jira, và các nơi tự báo.
5. Lắp ở `composition-root.ts`, harness, test kiến trúc, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 12 AC, phần b giữ AC-1 – AC-10 |
| 1b Tư vấn | 2026-12-29 | advisor (solution): khuyên bọc cổng hệ ngoài thay vì chỉ đọc response, và gom RAM rồi ghi. Quyết: gom RAM như khuyên; bọc cổng Jira và chỗ gọi AI của Worklog Assistant (nơi use case hay nuốt lỗi). GitHub, Slack và AI của Slack Catchup thì đọc kết quả cuối, vì lần gọi bị giới hạn tần suất rồi thử lại được không phải lỗi người dùng gặp; số lần gọi để 222 đếm. Nhận thêm: quét một phần là lỗi app, dòng Jira đã ghi mà không lưu được, bảng phân loại job dịch, giới hạn của app không tính cho Jira, thử lại thưa dần, bỏ ngoại lệ cho `notUserAction` |
| 4 Implement | 2026-12-29 | Orchestrator tự viết (không giao `implementer`): model lỗi, migration 0054, `RecordErrors`, móc quanh route, `POST /api/client-errors`, bọc cổng Jira, các nơi tự báo, harness. Luật L17 thêm một ngoại lệ có tên cho lớp bọc cổng Jira |
| 5 Verify | 2026-12-29 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e xanh. Kiểm migration và e2e do CI của PR #59 chạy |
| 6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md`, kèm vai solution-advisor. CHANGES_REQUESTED: 1 must-fix (móc đọc signal của request làm đứt kết nối của request kế tiếp khi thân bị từ chối lúc chưa đọc), 3 should-fix, 3 nit. Đã sửa hết, thêm test trên server HTTP thật; phần sửa do orchestrator tự soát, chưa review lại |
| 1f Phạm vi phần f | 2026-12-30 | Không màn hình: bỏ bước 2, 5b, 5c. advisor: bỏ qua — ADR-0086 đã chốt. Làm rõ: tool là tool của màn đang mở (tải file hỏng thì của trang đang mở tới; trang cấu hình tính cho tool đó); không báo ResizeObserver loop, AbortError, lỗi từ file ngoài app |
| 3 Khoá hành vi | 2026-12-30 | `e2e-writer`: 8 test cho AC-11, AC-12, đỏ cả 8 vì web chưa báo. User duyệt 2026-12-30, khoá ở `50f10244` |
| 4 Implement phần f | 2026-12-30 | `implementer` ở `34a77df1`: `apps/app/web/src/app/client-errors/` |
| 6 Review phần f, vòng 1 | 2026-12-30 | Độc lập: `reviewer` — CHANGES_REQUESTED: 1 must-fix (lỗi code trong `beforeLoad` làm hỏng màn mà không báo), 1 should-fix (đường lạ dưới route có thật tính nhầm cho tool), 5 nit. Đã sửa cả hai và ba nit; chạy lại kịch bản của reviewer trên Chromium đúng hết. Để lại: phần chống báo hai mã chỉ có tác dụng ở bản dev nên không có test |
| 6b Có gì mới | 2026-12-30 | `whats-new-writer`: không có note; orchestrator sửa câu chữ |
| 6 Review phần f, vòng 2 | 2026-12-30 | Độc lập: `reviewer` — APPROVED. Đã sửa 1 should-fix (khung stack Firefox, Safari có khoảng trắng trong tên hàm) và 2 nit; phần sửa này orchestrator tự soát |
| 5 Verify phần f | 2026-12-30 | CI của PR #59 xanh toàn bộ ở `b54507d1`: typecheck, unit, khoá, migration, bundle, e2e. Đóng story |
| Sửa sau khi đóng | 2026-12-30 | User duyệt: GitHub thiếu quyền (`scope_missing`) lúc người dùng bấm từng ghi là lỗi của app, nay là lỗi của GitHub như lúc quét. Sửa ở `apps/app/src/server/monitoring/api-error.ts`; test viết trước. Lỗi đã ghi từ trước không đổi |
