# 204 — Chuyển ngày một worklog đã log

- Trạng thái: in-progress
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): một use case và một route ghi mới; hai phương thức mới của cổng Jira
- Cần UI: có (phần `f`, phiên Claude Code; mục UI để trống)
- Epic: `docs/product/epics/worklog-auto-log.md` (V3 lỗ hổng c, mốc 1). Chiến dịch: `worklog-auto-log`, mục 204b (backend) và 204f

## User story
Là người vừa nhận ra một worklog đã nằm sai ngày trên Jira, tôi muốn chuyển nó sang ngày đúng ngay trong tool và biết chắc Jira đã đổi, để không phải mở Jira tìm rồi sửa tay.

## Hành trình
Vai: member log work (`docs/product/users.md`). Sáng thứ Ba xem "Đã log trên Jira" của hôm nay, thấy một dòng 1h30 vốn là việc thứ Hai → bấm chuyển, chọn Hôm qua → hộp xác nhận nói rõ ticket, số giờ, mô tả, từ ngày nào sang ngày nào → xác nhận → dòng rời hôm nay, hiện ở hôm qua, giờ bắt đầu và mô tả như cũ. Lỗi (Jira từ chối): dòng ở nguyên chỗ, có câu nói lý do của Jira và link mở ticket. Mất mạng giữa chừng: tool nói chưa rõ và cho đọc lại, không đoán.

## Acceptance criteria

```gherkin
Background:
  Given hôm nay là thứ Ba 29/12/2026, giờ Việt Nam
  And mai đã kết nối Jira
  And Jira có worklog W của mai: ticket SM-1, 09:15 ngày 29/12, 1h30, mô tả "Sửa form"

Scenario: AC-1 Chuyển sang ngày khác
  When mai chuyển W sang 28/12 và xác nhận
  Then trên Jira W ở 28/12, vẫn 09:15, 1h30, mô tả "Sửa form", vẫn là worklog cũ (không tạo thêm, không xoá)
  And tổng giờ 29/12 giảm 1h30, 28/12 tăng 1h30; lời nhắc ngày thiếu tính lại

Scenario: AC-2 Phải xác nhận
  When mai chọn 28/12 cho W
  Then hộp nói rõ ticket, số giờ, mô tả, ngày đang có và ngày đích (kèm "Hôm nay", "Hôm qua")
  And chưa xác nhận thì chưa gì lên Jira; bấm Huỷ thì không gì đổi

Scenario: AC-3 Chỉ worklog của chính mình
  Given SM-1 cũng có worklog của người khác
  Then không ai chuyển được worklog của người khác, kể cả admin của tool, kể cả khi tài khoản Jira của họ có quyền sửa

Scenario: AC-4 Cả worklog log tay
  Given W được log thẳng trên Jira, không qua tool
  Then mai chuyển W được như thường

Scenario: AC-5 Jira từ chối
  Given Jira không cho sửa W (hết quyền, ticket đóng, kỳ đã khoá)
  When mai xác nhận chuyển
  Then W ở nguyên 29/12; mai thấy lý do Jira trả và link mở ticket trên Jira

Scenario: AC-6 Không rõ Jira đã đổi chưa
  Given mất kết nối ngay sau khi lệnh sửa được gửi
  When tool đọc lại được và thấy W ở 28/12
  Then báo đã chuyển
  But đọc lại vẫn thấy 29/12, hoặc không đọc lại được, thì báo chưa rõ, không báo đã chuyển và không báo thất bại
  And chuyển lại là an toàn: không sinh worklog thứ hai

Scenario: AC-7 Jira nhận mà không đổi ngày
  Given Jira trả thành công nhưng W vẫn ở 29/12
  Then tool báo chưa chuyển được, không báo đã chuyển

Scenario: AC-8 Màn đã cũ
  Given W vừa được chuyển hay sửa ngày ở nơi khác, hoặc đã bị xoá
  When mai xác nhận chuyển từ 29/12 sang 28/12
  Then W đang ở ngày thứ ba, hoặc không còn: không sửa gì, nói rõ và đọc lại
  But W đã ở đúng 28/12 thì coi như xong

Scenario: AC-9 Bị từ chối trước khi tới Jira
  Then ngày đích sau hôm nay, ngày đích trùng ngày đang có, hay đang có một lần chuyển khác chưa xong đều bị từ chối, không gọi lệnh sửa

Scenario: AC-10 Worklog giới hạn người xem
  Given W chỉ cho một nhóm hay vai trò xem
  Then tool không chuyển, nói lý do và đưa link để mai sửa trên Jira

Scenario: AC-11 Jira đổi thêm thứ khác
  Given sau khi chuyển, số giờ hay mô tả của W khác lúc trước
  Then tool vẫn báo đã chuyển, kèm lời nhắc mở Jira kiểm lại phần đã khác

Scenario: AC-12 Không lộ dữ liệu
  Then log của app không có mã ticket, id worklog, ngày, mô tả, câu lỗi của Jira, địa chỉ hay token
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-3, AC-5 … AC-11 | e2e (204f) + unit | `e2e/specs/204-move-logged-worklog.spec.ts`; `application/move-logged-worklog.test.ts`, `domain/worklog-move.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-1 (thân gửi đi), AC-6 | hợp đồng cổng, cả Server lẫn Cloud | `shared/ports/testing/jira-gateway.contract.ts` (`runJiraEntryContract`), `infrastructure/jira-http/http-jira-gateway.entry.test.ts` |
| AC-2 | e2e (204f) + unit web | như trên |
| AC-4 | unit | `application/move-logged-worklog.test.ts` (worklog không có bản ghi của tool) |
| AC-12 | unit | `application/move-logged-worklog.test.ts` |

## Quyết định thiết kế
- **D-1 Sửa worklog tại chỗ, không xoá rồi tạo lại.** Xoá rồi tạo mà hỏng giữa chừng là mất giờ công; tạo rồi xoá mà hỏng là trùng. Sửa tại chỗ chỉ có hai trạng thái, và id worklog giữ nguyên.
- **D-2 Lệnh sửa chỉ gửi thời điểm bắt đầu.** Theo tài liệu Atlassian, số giờ và mô tả là tuỳ chọn khi sửa. Tool chỉ giữ mô tả dạng chữ đã cắt gọn, gửi lại sẽ làm hỏng định dạng trên Jira. `adjustEstimate=leave`: đổi ngày không đụng ước lượng còn lại của ticket.
- **D-3 Đọc trước, sửa một lần, đọc lại khi chưa chắc.** Mỗi lần chuyển: kiểm danh tính (như mọi lần ghi, 096), đọc worklog, sửa. Chỉ báo đã chuyển khi worklog **Jira trả về** ở đúng ngày mới. Kết quả chưa rõ hoặc ngày trả về không đúng thì đọc lại đúng một lần. Không tự gửi lại lệnh sửa. Khác `POST` của 096, gửi lại ở đây an toàn vì `started` là giá trị tuyệt đối; việc gửi lại vẫn để người dùng bấm.
- **D-4 Giữ nguyên giờ bắt đầu.** 09:15 hôm nay thành 09:15 ngày đích, kể cả khi trùng giờ một worklog có sẵn: giờ của worklog log tay là thông tin thật, và Jira cho phép chồng giờ. Xếp lại giờ như 192 là đổi thêm một thứ người dùng không yêu cầu. Hộp xác nhận có thể nhắc khi chồng giờ (xem "Điều web phải lo").
- **D-5 So lại số giờ và mô tả sau khi sửa** (AC-11): lưới an toàn cho D-2 khi chưa thử trên Jira thật. Chỉ nhắc, không tự sửa ngược. Mô tả so ở dạng chữ, 1000 ký tự đầu: không thấy được định dạng bị mất hay thay đổi ở phần sau.
- **D-6 Bản ghi đã log của tool theo ngày mới** (`worklog_logged_entry.date`, `started`), để hoàn tác (207) đưa dòng về đúng ngày. Lỗi ở bước này không đổi kết quả, vì Jira đã đổi xong; chỉ in một dòng log. Không migration.
- **D-7 Không chuyển worklog giới hạn người xem** (AC-10): tài liệu không nói Jira giữ hay bỏ giới hạn khi lệnh sửa không nhắc tới nó. Đoán sai là lộ worklog cho cả dự án, nên từ chối. Trường hợp hiếm.
- **D-8 Một lần chuyển mỗi người tại một lúc,** cổng riêng, không dùng chung cổng của lô log: giữ cổng đó sẽ làm Lưu nháp và lượt chat bị từ chối trong lúc chờ Jira. Một lô log đang chạy chỉ tạo worklog mới nên không vướng.

Phương án đã loại: xoá rồi tạo (D-1); chuyển nhiều worklog một lần (chưa ai cần, và mỗi dòng một kết quả làm phần báo lỗi phức tạp như 096); lấy ngày hiện tại từ màn của người dùng mà không đọc Jira (không phát hiện được AC-3, AC-8, AC-10).

## Hợp đồng API (cho 204f)

**`POST /api/worklog-assistant/worklogs/move`** (`self`, `Cache-Control: no-store`). Thân strict, bốn chuỗi: `{ worklogId, issueKey, fromDate, toDate }`; `worklogId`, `issueKey` lấy nguyên từ `GET /worklogs` (`id`, `issueKey`), `fromDate` là ngày đang xem.

| Status | Thân | Khi |
|---|---|---|
| 200 | `{ status: "moved", changed, warnings }` | Jira đang ghi ngày mới. `changed: false`: đã ở ngày đó từ trước. `warnings`: `check_time`, `check_description` (AC-11), thường rỗng |
| 200 | `{ status: "failed", error }` | Chắc chắn chưa chuyển |
| 200 | `{ status: "uncertain", error, jiraDate }` | Không rõ. `jiraDate`: ngày Jira đang ghi lúc đọc lại, `null` khi không đọc lại được |
| 400 | `{ error: "invalid_input" \| "invalid_date" }` | Thân sai, ngày đích trùng ngày nguồn / ngày sai dạng, trước 01/01/2000 hoặc sau hôm nay |
| 404 | `{ error: "worklog_not_found" }` | Không còn, không xem được, hoặc không phải của người gọi (không phân biệt) |
| 409 | `{ error: "worklog_changed", date }` | Worklog đang ở `date`, khác cả hai ngày |
| 409 | `{ error: "worklog_restricted" \| "move_in_progress" \| "jira_url_not_set" \| "not_connected" }` | |
| 409 | `{ error: "needs_reentry", reason? }` | Token hỏng, kể cả vừa bị từ chối ở lần này; `reason: "identity_changed"` như 096. Worklog chưa đổi |
| 422 | `{ error: "jira_check_failed", check }` | Jira lỗi **trước** bước sửa; `check` như `POST /log-batch`. Worklog chưa đổi |

`error` của hai dòng 200: cùng dạng với lỗi của một dòng trong `POST /log-batch` (`rejected`, `forbidden`, `not_found`, `http`, `redirect`, `not_jira`, `unreachable`; `messages` là câu của Jira đã làm sạch), thêm `{ kind: "not_applied" }` (AC-7).

Điều web phải lo:
- **Chờ lâu:** tối đa bốn lần gọi Jira, mỗi lần 10 giây. Nút phải khoá trong lúc chờ, và đóng hộp hay rời trang **không** huỷ được: server chạy tới cùng.
- **Mọi thứ ngoài các mã trong bảng** (mất mạng tới server, 5xx, 502/504 của proxy, thân lạ) coi như `uncertain`: đọc lại, đừng báo thất bại. Không dùng `loadWithTimeout` cho lời gọi này: nó tự huỷ sau 10 giây, trong khi một lần chuyển có thể mất tới 40 giây.
- **`move_in_progress`:** lần trước có thể vẫn đang đổi. Chờ rồi đọc lại; đừng nói là chưa chuyển.
- **`check_time`, `check_description`:** giữ số giờ và mô tả của dòng **trước khi chuyển** (đang có trên màn) và hiện ra để người dùng chép lại vào Jira; đọc lại xong là bản cũ mất. Đó là chữ thuần, tối đa 1000 ký tự.
- **Sau mọi kết quả tới được Jira** (200, `worklog_changed`, 404): đọc lại `GET /worklogs` của ngày đang xem (query này tắt sẵn nên phải gọi `reread()`, `invalidateQueries` không đọc lại gì), và lời nhắc (invalidate được). Trang lịch và trang ngày đích đọc lại khi mở. `uncertain` có `jiraDate` bằng ngày cũ thì để người dùng bấm "Chuyển lại".
- **Link Jira:** `issueUrl` của dòng trong `GET /worklogs`; response của route này không có địa chỉ.
- **Câu cho `failed`:** ưu tiên `messages` của Jira. Trên Jira Cloud, thiếu quyền sửa có thể trả 400, 403 hay 404, nên đừng nói chắc "worklog không tồn tại".
- **Ô chọn ngày:** chặn trên là `today` của `GET /worklogs`; không cho chọn ngày đang có. Server chỉ từ chối ngày trước 01/01/2000, nên gõ nhầm năm (2016 thay vì 2026) vẫn chuyển được: nên giới hạn khoảng chọn, và hộp xác nhận ghi đủ ngày tháng năm khi khác năm.
- **Giúp soát trong hộp (không bắt buộc):** đọc `GET /worklogs?date=<ngày đích>` để hiện tổng giờ ngày đích và nhắc khi đã có worklog cùng ticket hoặc chồng giờ. Ngày đích có sẵn worklog giống hệt thường nghĩa là đã log bù rồi.
- **Dòng nháp đang có cảnh báo trùng:** hộp log (097) so theo ngày, nên chuyển worklog đi thì cảnh báo của ngày cũ mất, của ngày mới có thể hiện. Hộp log đang mở phải kiểm lại.
- **Bảng "đã log" trong tin chat (101)** là ảnh chụp lúc hỏi: đừng đặt nút chuyển ở đó, hoặc chấp nhận `worklog_changed`.
- **Harness cho e2e:** `POST /__test__/worklog-assistant/jira/worklog-edits` đặt lỗi cho từng lần đọc và sửa (gồm "đã sửa rồi mới mất phản hồi": `applied: true`), `GET` cùng đường dẫn trả mọi lần sửa; `POST …/jira/worklogs` nhận `visibility`. Chi tiết: `docs/architecture/testing-harness.md`. `e2e/support/harness.ts` chưa có hàm bọc.

## Tác động domain
- Thuật ngữ mới: Chuyển ngày worklog đã log (`ubiquitous-language.md`); "Worklog đã log" thêm ghi chú về ngày.
- Cổng Jira: `readWorklog`, `updateWorklogStarted` (ADR-0044 "Bổ sung 204"). `LoggedWorklogRepository.recordMoved`. Không event, bảng hay migration mới.

## UI (nếu có)
Để trống, 204f làm.

## Hiệu năng
- Cỡ dữ liệu thật và trần: một worklog mỗi lần, thân Jira ≤ 1 MiB.
- Mở màn hoặc bấm nút: không thêm request nào khi mở màn; bấm xác nhận là ba lần gọi Jira tuần tự, bốn khi phải đọc lại. Bản ghi của tool sửa qua index `(owner_user_id, jira_worklog_id)`.
- Gọi AI: không.
- Chờ quá 1 giây: có thể, tuỳ Jira. Độ trễ thật chưa đo.

## Ngoài phạm vi
- Chuyển nhiều worklog hay cả ngày một lần; sửa giờ bắt đầu, số giờ, mô tả, ticket; xoá worklog (207 chỉ xoá worklog tool vừa tự log).
- Chuyển worklog sang ngày tương lai, hoặc worklog đang ở ngày tương lai (tool không hiện ngày đó).
- Nút hoàn tác: chuyển ngược lại bằng cùng nút.

## Cần kiểm chứng trên Jira thật
Chưa thử lần nào trên Jira thật; test chỉ dùng Jira giả. Làm K1, K2 trước khi dùng thật, bằng **một worklog nhỏ của chính mình có mô tả bỏ đi được**; ghi lại mã và có/không:

| # | Kiểm | Nếu sai |
|---|---|---|
| K1 | Chuyển được, Jira hiện đúng ngày và giờ mới | Tool báo `not_applied` hoặc lý do của Jira |
| K2 | Số giờ, mô tả (có xuống dòng, chữ đậm, link) và Remaining Estimate giữ nguyên | Tool nhắc `check_time`, `check_description`; định dạng và ước lượng thì phải nhìn bằng mắt |
| K3 | Watcher có nhận email khi worklog bị sửa không | Ghi lại. Cloud có tham số `notifyUsers` để tắt, tool chưa dùng (096 cũng vậy); Server thì chưa thấy cách tắt |
| K4 | Ticket đã đóng hoặc không có quyền sửa: mã và câu Jira trả | Chỉnh câu ở 204f |

## Kế hoạch implement
1. Cổng: `readWorklog`, `updateWorklogStarted` cho Server và Cloud, fake, hợp đồng, harness.
2. `domain/worklog-move.ts`, `application/move-logged-worklog.ts`, `application/jira-identity-check.ts` (tách từ 096), `recordMoved`, dòng log `WORKLOG_MOVE`, route, composition root, luật L17.
3. (204f) design, e2e, web.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet tự soạn spec, không qua agent `analyst`. GATE 1 tự duyệt theo quyền uỷ của campaign |
| tài liệu | 2026-12-29 | Tài liệu Atlassian đọc được cho Cloud: có `PUT …/worklog/{id}`, `started`/`comment`/`timeSpentSeconds` tuỳ chọn khi sửa, quyền "Edit own worklogs". Trang của Server/DC không đọc được; không trang nào nói rõ về `visibility` khi vắng → D-7 và K1, K2 |
| 204b-4 Implement | 2026-12-29 | Phiên duet tự viết, không qua agent `implementer` |
| 204b-6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md`, được phản biện cả giải pháp (thay cho `solution-advisor`) — APPROVE, 0 must-fix, 3 should-fix ở "Điều web phải lo" (lỗi ngoài bảng mã và timeout của web, `move_in_progress`, giữ lại mô tả cũ), 5 nit. Đã sửa cả, trừ test use case bằng tài khoản Cloud (đã phủ ở hợp đồng cổng). Thêm từ review: lỗi lưu dấu 401 không còn che kết quả của lần sửa. Phần sửa chưa review lại |
| 204b-5 Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy** (phiên duet không có Chromium), phiên `f` chạy `pnpm verify` trước khi làm |
| User duyệt điểm tự chốt | 2026-12-29 | "Duyệt cả 12": giữ giờ bắt đầu dù trùng giờ; không chuyển worklog giới hạn người xem; từng worklog một, cả log tay; chưa rõ thì đọc lại một lần, không tự gửi lại |
