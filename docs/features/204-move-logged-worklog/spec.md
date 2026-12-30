# 204 — Chuyển ngày một worklog đã log

- Trạng thái: in-progress
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): một use case và một route ghi mới; hai phương thức mới của cổng Jira
- Cần UI: có (phần `f`, phiên Claude Code)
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

Scenario: AC-13 Mất mạng lúc bấm log (hộp log lên Jira, 096)
  Given trình duyệt vừa mất mạng
  When mai bấm log lên Jira
  Then hộp báo lỗi ngay, không treo
  And có mạng lại thì không tự gửi: chưa gì lên Jira cho tới khi mai bấm lại
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-3, AC-5 … AC-11 | e2e (204f) + unit | `e2e/specs/204-move-logged-worklog.spec.ts`; `application/move-logged-worklog.test.ts`, `domain/worklog-move.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-1 (thân gửi đi), AC-6 | hợp đồng cổng, cả Server lẫn Cloud | `shared/ports/testing/jira-gateway.contract.ts` (`runJiraEntryContract`), `infrastructure/jira-http/http-jira-gateway.entry.test.ts` |
| AC-2 | e2e (204f) + unit web | như trên |
| AC-4 | unit | `application/move-logged-worklog.test.ts` (worklog không có bản ghi của tool) |
| AC-13 | e2e (204f) | như AC-1 |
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
Canvas: https://claude.ai/artifact/LDpwvJPNZQvayiaeBXH5SV (23 artboard, thêm bảng câu). Không thêm token.

### Một hộp, không hai bước
Chọn ngày và xác nhận nằm chung một hộp `Dialog wide`.
- Bấm "Hôm qua, 28/12" chỉ **chọn** (nền chàm nhạt, có dấu tích). Nút chính dưới cùng mới ghi, và đổi chữ thành "Chuyển sang hôm qua, 28/12".
- Lý do: AC-2 cần thấy đồng thời ticket, số giờ, ngày cũ và ngày mới; hộp thứ hai chỉ lặp lại đúng những thứ đó. Đổi ý thì bấm ngày khác, không phải quay lại.
- Không chọn sẵn ngày: đây là lệnh ghi Jira, và đọc ngày đích tốn một lần gọi Jira.
- Tiêu đề là "Chuyển ngày worklog trên Jira", khác "Chuyển sang ngày khác" của nháp, để không lẫn hai màn.

### Màn và hành vi
**Trang ngày**
- Thêm cột cuối 48px (hẹp: 36px và `.cDuration` còn 80px; `td.move` không có padding ngang).
- Trong cột: `IconButton` + `IconCalendar`, luôn hiện, tooltip bên trái. Tiêu đề cột là `sr-only`.
- Ô canh `vertical-align: top`.

**Hộp, dáng A (`data-state="form"`)**, từ trên xuống:
1. (Khi lỗi) `Notice`.
2. Khối worklog nền `--surface-1`: ticket + tiêu đề, số giờ bên phải, mô tả tối đa 2 dòng, màu `--ink-muted`.
3. "Đang ở" và "Chuyển sang", lưới nhãn 96px; hẹp thì nhãn lên trên.
4. Thông tin ngày đích.
5. Câu nhắc, rồi nút chính + Huỷ.

- Nút ngày là `aria-pressed`, cao 36px, viền `--border-strong`. Đang chọn: nền `--ai-soft`, viền và chữ `--ai`, thêm `IconCheck`.
- Có ngày trong ô thì bỏ chọn nút nhanh, và ngược lại. Ẩn nút trùng ngày đang có. Dùng lại `pickedDateView`; riêng câu ngày đã chọn và câu trùng ngày đổi theo bảng dưới.

**Thông tin ngày đích**
- Chỉ đọc `GET /worklogs?date=` khi đã có ngày hợp lệ.
- **Không chặn nút chính** trong lúc đọc, vì có thể mất tới 30 giây.
- Giống hệt = cùng ticket, số giờ và mô tả, không xét giờ bắt đầu.

**Đang chuyển (`moving`)**: khoá mọi thứ, `dismissible={false}` và `busy`, như 203. Trong hộp không có cách nào đóng.

**Đã chuyển (thường)**
- Hộp đóng, `Notice success` hiện dưới thanh ngày, focus vào đó.
- Bỏ dòng và trừ tổng ngay trên bản đang có, rồi `reread()`. Không để dòng cũ nằm đó tới 30 giây.
- Câu này mất khi đổi ngày hoặc mở lần chuyển mới.

**Đã chuyển nhưng cần xem lại (`check`)**
- Hộp ở lại, Esc không đóng, phải bấm Đóng để khỏi mất bản cũ. Đóng rồi vẫn hiện câu xanh ở trang.
- Chỉ hiện phần đã đổi: `check_time` hiện số giờ, `check_description` hiện mô tả.
- "Chép mô tả" dùng `useCopy`. Qua LAN (HTTP) không chép tự động được thì chữ được chọn sẵn.

**Hộp, dáng B (`reread`, `stopped`)**: `Notice`, khối worklog, tối đa hai nút; không có phần chọn ngày.

**"Đọc lại"**
- Đọc cả ngày cũ lẫn ngày đích rồi tìm theo id:
  - ở ngày đích → coi là đã chuyển
  - ở ngày cũ → về dáng A với "Chuyển lại"
  - không thấy ở cả hai → câu riêng
- Đọc hỏng thì giữ nguyên màn.
- Lúc mới gặp "chưa rõ" hoặc mất mạng, tự đọc một lần. Riêng `move_in_progress` thì chờ người dùng bấm.

**Sau mỗi kết quả**: focus về tiêu đề hộp. Đổi ngày đích thì bỏ câu lỗi và nút trở lại chữ thường. Huỷ thì focus về nút của dòng.

### Copy
Tên ngày dùng `dayName()`: `hôm qua, 28/12`, `hôm nay, 29/12`, ngày khác `Thứ Ba, 22/12/2026`.

| Chỗ | Chữ |
|---|---|
| Tooltip và aria của nút dòng | `Chuyển ngày SM-1, Sửa form`; không có mô tả: `Chuyển ngày SM-1` |
| Tiêu đề cột (sr-only) | `Chuyển ngày` |
| Tiêu đề hộp | `Chuyển ngày worklog trên Jira` |
| Ngày nguồn | `Đang ở` · `Thứ Ba, 29/12/2026` · nhãn `Hôm nay`/`Hôm qua` · `lúc 09:15` |
| Ngày đích | `Chuyển sang` · `Hôm qua, 28/12` · `Hôm nay, 29/12` · `Ngày khác` |
| Gợi ý | `Chọn được từ 29/11/2026 tới hôm nay.` |
| Đã chọn | `Thứ Hai, 28/12/2026, vẫn lúc 09:15.` |
| Ngoài khoảng | `Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026.` |
| Trùng ngày | `Worklog đang ở ngày này rồi. Chọn ngày khác.` (không có artboard) |
| Câu nhắc trên nút | `Tool sửa thẳng trên Jira. Số giờ, mô tả và giờ bắt đầu giữ nguyên.` |
| Nút chính | chưa chọn: `Chuyển` (khoá) · `Chuyển sang hôm qua, 28/12` · `Chuyển sang Thứ Ba, 22/12/2026` · sau lỗi, cùng ngày đích: `Chuyển lại` |
| Nút phụ | `Huỷ` (dáng A) · `Đóng` (dáng B và `check`) |
| Đang chuyển | nút `Đang chuyển…` · `Đang chuyển trên Jira, có thể mất tới 40 giây. Lệnh đã gửi thì không dừng được; đợi ở đây để biết kết quả.` |
| Đang đọc lại | nút `Đang đọc lại…` (không có artboard) |
| Đã chuyển | `Đã chuyển SM-1 (1h 30m) sang hôm qua, 28/12.` (ngày là link) |
| `changed: false` | `SM-1 (1h 30m) đã ở hôm qua, 28/12 từ trước.` (ngày là link; không có artboard) |

**Ngày đích đang có gì** (ngày không phải hôm nay/hôm qua: thay "Hôm qua" bằng "Ngày này")

| Khi | Câu |
|---|---|
| Đang đọc | `Đang xem hôm qua có gì trên Jira…` |
| Trống | `Hôm qua chưa có worklog nào. Chuyển xong thành **1h 30m**.` |
| Có sẵn | `Hôm qua đang có 2 worklog, 5h 30m. Chuyển xong thành **7h**.` |
| Cùng ticket | `Đã có SM-1 ở ngày này: 1h.` / `Đã có SM-1 ở ngày này: 2 worklog, 2h.` |
| Chồng giờ | `Trùng giờ với SM-20, 09:00–13:30. Jira vẫn nhận.` / `Trùng giờ với SM-20 và 1 worklog khác. Jira vẫn nhận.` |
| Giống hệt (Notice warning, thay hai dòng trên) | **Hôm qua đã có một worklog giống hệt** · `SM-1, 1h 30m, “Sửa form”, lúc 09:15. Có thể bạn đã log bù rồi: chuyển sang là thành hai.` |
| Không đọc được | `Không xem được hôm qua có gì trên Jira. Vẫn chuyển được; tool không nhắc được nếu trùng.` |

**Cần xem lại (`check`)**
- Tiêu đề hộp: `Đã chuyển, cần xem lại trên Jira`
- Tiêu đề câu: `Jira đổi luôn số giờ và mô tả` / `Jira đổi luôn số giờ` / `Jira đổi luôn mô tả`
- Thân: `Worklog đã sang hôm qua, 28/12. Mở Jira xem lại; nếu sai thì chép lại bản cũ dưới đây. Đóng hộp là không xem lại được bản cũ.`
- Khối cũ: `Trước khi chuyển` · `Số giờ: 1h 30m` · `Mô tả:` · nút `Chép mô tả`
- Không có artboard: `Đã chép.` · `Trình duyệt không cho chép tự động. Mô tả đã được chọn sẵn, nhấn Ctrl+C.` · mô tả bị cắt: `Tool chỉ giữ 1000 ký tự đầu.` · trước đó trống: `Trước đó không có mô tả.` (ẩn nút chép)
- Nút: **`Mở SM-1 trên Jira`**, `Đóng`

**Lỗi và chưa rõ.** Nút in đậm là nút chính. "Link" = `Mở SM-1 trên Jira` nằm trong câu báo.
- T = `Chưa chuyển được, worklog vẫn ở hôm nay, 29/12`
- U = `Chưa rõ Jira đã chuyển chưa`

| Kết quả | Tiêu đề | Câu | Nút |
|---|---|---|---|
| `failed`, có `messages` | T | `Jira báo: {câu}` | **Chuyển lại**, Huỷ, link |
| `rejected`, không câu | T | `Jira không nói lý do. Ticket có thể đã đóng hoặc kỳ này đã khoá: mở Jira xem.` | như trên |
| `forbidden`, `not_found`, không câu | T | `Jira không cho bạn sửa worklog này. Mở Jira xem bạn còn quyền sửa không.` | như trên |
| `not_applied` | T | `Jira nhận lệnh nhưng không đổi ngày. Mở Jira để đổi ở đó.` | như trên |
| `http` | T | `Jira trả lỗi {status}. Thử lại sau.` | như trên |
| `unreachable` | T | `Không kết nối được tới Jira. Thử lại sau.` | như trên |
| `redirect`, `not_jira` | T | `Địa chỉ Jira của app có thể chưa đúng. Báo admin.` | như trên |
| `jira_check_failed` | T | theo `check`, dùng câu `http`/`unreachable`/`redirect` ở trên | như trên |
| `uncertain`, `jiraDate` = ngày cũ | U | `Vừa đọc lại thì worklog vẫn ở hôm nay, 29/12. Bấm Chuyển lại được, không sinh thêm worklog.` | **Chuyển lại**, Huỷ, link |
| `uncertain`, `null` | U | `Không đọc lại được từ Jira. Bấm Đọc lại để xem worklog đang ở ngày nào.` | **Đọc lại**, Đóng, link |
| mất mạng, 5xx, thân lạ | U | `Không nhận được trả lời từ app. Bấm Đọc lại để xem worklog đang ở ngày nào.` | **Đọc lại**, Đóng, link |
| `move_in_progress` | `Lần chuyển trước của bạn chưa xong` | `Có thể nó đang chạy ở tab khác. Đợi một lát rồi bấm Đọc lại.` | **Đọc lại**, Đóng |
| `uncertain`, ngày thứ ba | U | `Jira đang ghi worklog ở Thứ Sáu, 25/12/2026. Xem ngày đó trước khi chuyển tiếp.` | **Xem ngày 25/12/2026**, Đóng, link |
| `worklog_changed` | `Worklog này không còn ở hôm nay` | `Jira đang ghi nó ở Thứ Sáu, 25/12/2026, có thể vừa được sửa ở nơi khác. Tool chưa đổi gì.` | như trên |
| `worklog_not_found` | `Không tìm thấy worklog này trên Jira` | `Có thể nó đã bị xoá, hoặc bạn không còn quyền xem. Tool chưa đổi gì.` | **Mở SM-1 trên Jira**, Đóng |
| Đọc lại không thấy ở cả hai ngày | `Không thấy worklog ở cả hai ngày` | `Có thể nó đã bị xoá hoặc đang ở ngày khác. Mở Jira xem.` | như trên |
| `worklog_restricted` | `Worklog này chỉ một nhóm được xem` | `Chuyển bằng tool có thể làm mất giới hạn đó, nên tool không chuyển. Hãy đổi ngày ngay trên Jira.` | như trên |
| `needs_reentry` | `Cần nhập lại token Jira` | `Token Jira đã lưu của bạn không dùng được nữa. Nhập lại token rồi chuyển lại. Worklog chưa đổi.` | **Mở trang Kết nối Jira**, Đóng |
| `identity_changed` | như trên | `Token Jira hiện thuộc một tài khoản Jira khác tài khoản đã liên kết. Nhập lại token rồi chuyển lại. Worklog chưa đổi.` | như trên |
| `not_connected` | `Chưa kết nối Jira` | `Kết nối Jira rồi chuyển lại. Worklog chưa đổi.` | như trên |
| `jira_url_not_set` | `Chưa đặt địa chỉ Jira` | `Báo admin đặt địa chỉ Jira của công ty. Worklog chưa đổi.` | Đóng |
| `invalid_date`, `invalid_input` | T | `Ngày này không chọn được nữa. Đóng hộp, bấm Làm mới rồi thử lại.` | Đóng |

T dùng `variant="error"`, còn lại `warning`; đều `role="alert"`.

### data-testid
- **Trang:** `worklog-day-row-move`, `worklog-day-moved` (`data-changed`), `worklog-day-moved-link`.
- **Hộp:** `worklog-day-move-dialog` (`data-state` = `form|moving|reread|stopped|check`).
- **Trong hộp, tiền tố `worklog-day-move`:**
  - Nội dung: `-title`, `-worklog`, `-from`.
  - Chọn ngày: `-to-yesterday`, `-to-today` (đọc `aria-pressed`), `-date`, `-picked`, `-date-error`.
  - Ngày đích: `-target`, `-hint` (`data-kind=ticket|overlap`), `-same`.
  - Kết quả: `-notice` (`data-error` = `failed` thì là `kind`, còn lại là `uncertain` hoặc mã lỗi API; lỗi mạng và thân lạ là `uncertain`), `-jira`, `-check`, `-old`, `-old-time`, `-old-description`, `-copy`.
  - Nút: `-confirm`, `-cancel` (cả Huỷ và Đóng), `-reread`, `-go`, `-connect`.
- Trên canvas, khối "Chuyển sang" là `role="group"` có nhãn.

### Quyết định ở GATE 2
- Nhận cả bốn phần thêm ngoài AC: khối "ngày đích đang có gì"; dòng rời danh sách ngay; "Đọc lại" đọc cả hai ngày; nút "Chép mô tả".
- E2e 113 (dòng 420) đổi theo: sau mô tả, Tab tới nút chuyển ngày của dòng đó rồi mới tới link dòng sau. AC của 113 không đổi.
- Gộp vào story: hộp log (`use-log-batch.ts`) đang giữ lệnh khi trình duyệt mất mạng rồi tự gửi muộn; phải báo lỗi ngay và không tự gửi lại khi có mạng.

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
| 204f-2 Design | 2026-12-29 | Agent `designer`, canvas ở mục UI. GATE 2 orchestrator tự duyệt theo quyền uỷ (ngoại lệ chỉ có 205, 206); quyết định ghi cuối mục UI. Thêm AC-13 từ việc user đã đồng ý gộp |
| GATE 2 mở lại | 2026-12-30 | User góp ý trên canvas: "UI chỗ này khá lộn xộn" (cụm chọn ngày) và "Cho người ta chọn dòng bằng check box sau đó bấm chuyển hàng loạt thì ổn hơn không". Đang vẽ lại: chọn nhiều dòng, một hộp ba trạng thái (chọn ngày, đang chuyển, kết quả theo dòng), web gọi route tuần tự, backend không đổi. Thay điểm "từng worklog một" đã duyệt ở "Duyệt cả 12". Mục UI ở trên là bản cũ. **Chờ user duyệt bản vẽ mới**; duyệt xong mới sửa AC, mục UI và viết e2e |
