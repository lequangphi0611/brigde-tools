# 204 — Chuyển ngày worklog đã log

- Trạng thái: done
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): một use case và một route ghi mới; hai phương thức mới của cổng Jira
- Cần UI: có (phần `f`, phiên Claude Code)
- Epic: `docs/product/epics/worklog-auto-log.md` (V3 lỗ hổng c, mốc 1). Chiến dịch: `worklog-auto-log`, mục 204b (backend) và 204f

## User story
Là người vừa nhận ra một hay nhiều worklog đã nằm sai ngày trên Jira, tôi muốn chuyển chúng sang ngày đúng một lần ngay trong tool và biết chắc Jira đã đổi, để không phải mở Jira tìm rồi sửa tay.

## Hành trình
Vai: member log work (`docs/product/users.md`). Sáng thứ Ba xem "Đã log trên Jira" của hôm nay, thấy ba dòng vốn là việc thứ Hai → tick ba dòng, bấm "Chuyển ngày…", chọn Hôm qua → hộp nói rõ ticket, số giờ, mô tả, từ ngày nào sang ngày nào → xác nhận một lần → ba dòng rời hôm nay, hiện ở hôm qua, giờ bắt đầu và mô tả như cũ. Lỗi (Jira từ chối một dòng): dòng đó ở nguyên chỗ, các dòng khác vẫn chuyển, có câu nói lý do của Jira và link mở ticket. Mất mạng giữa chừng: tool nói chưa rõ và cho đọc lại, không đoán.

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
  When mai tick W, mở hộp và chọn 28/12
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

Scenario: AC-14 Chọn nhiều worklog, chuyển một lần
  Given ngày 29/12 của mai có năm worklog
  When mai tick ba worklog (hoặc chọn tất cả), chọn 28/12 và xác nhận một lần
  Then các worklog đã tick chuyển lần lượt, từng cái theo AC-1; worklog không tick ở nguyên
  And lúc đang chạy: thấy đang chuyển tới cái thứ mấy, không đóng được hộp
  And xong hết thì hộp đóng, trang nói số worklog, tổng giờ và ngày đích

Scenario: AC-15 Một worklog bị từ chối thì các worklog sau vẫn chạy
  Given Jira chỉ từ chối worklog thứ hai trong ba (AC-5, AC-7, AC-8, AC-10)
  Then cái thứ nhất và thứ ba đã chuyển; cái thứ hai ghi lý do ngay ở dòng của nó

Scenario: AC-16 Lỗi chung thì dừng
  Given ở worklog thứ hai trong ba: Jira không tới được, trả lỗi máy chủ, token hỏng, kết quả chưa rõ, hoặc mất trả lời từ app
  Then worklog thứ ba không được gửi và được báo là chưa gửi
  And chuyển lại chỉ gửi các worklog chưa chuyển; cái chưa rõ phải đọc lại trước, không gửi lại khi chưa biết
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-3, AC-5 … AC-11 | e2e (204f) + unit | `e2e/specs/204-move-logged-worklog.spec.ts`; `application/move-logged-worklog.test.ts`, `domain/worklog-move.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-1 (thân gửi đi), AC-6 | hợp đồng cổng, cả Server lẫn Cloud | `shared/ports/testing/jira-gateway.contract.ts` (`runJiraEntryContract`), `infrastructure/jira-http/http-jira-gateway.entry.test.ts` |
| AC-2 | e2e (204f) + unit web | như trên |
| AC-4 | unit | `application/move-logged-worklog.test.ts` (worklog không có bản ghi của tool) |
| AC-13 … AC-16 | e2e (204f); AC-15, AC-16 thêm unit web | `e2e/specs/204-move-logged-worklog.spec.ts` |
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
- **D-9 Chuyển nhiều worklog một lần (user, 2026-12-30):** web gọi route tuần tự, mỗi lần một worklog. Đóng trang giữa chừng thì phần chưa tới lượt không chuyển, vẫn nằm ở ngày cũ; hộp nhắc trước. Route chạy cả lô ở server bị loại: thêm trạng thái lô và khôi phục khi app tắt, cho một ngày thường dưới 10 dòng. Lỗi riêng dòng chạy tiếp, lỗi chung dừng (AC-15, AC-16).

Phương án đã loại: xoá rồi tạo (D-1); lấy ngày hiện tại từ màn của người dùng mà không đọc Jira (không phát hiện được AC-3, AC-8, AC-10).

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
**User duyệt 2026-12-30.** Canvas: https://claude.ai/artifact/LDpwvJPNZQvayiaeBXH5SV (27 artboard). Không thêm token.

### Cụm chọn ngày
Đã chọn: mọi lựa chọn là nút cùng dáng, cùng bề rộng, trên một hàng, mỗi nút hai dòng chữ (Hôm qua / 28/12). Ô ngày chỉ hiện ngay dưới khi bấm "Ngày khác". Bỏ dòng lặp lại ngày đã chọn và các đường kẻ giữa nhóm.

Lý do: trước đây nút, ô nhập và chữ nằm lẫn nhau, cùng một ngày nói nhiều lần. Hai hướng không chọn, chỉ phác bằng lời:
- Danh sách dọc kèm tổng giờ từng ngày: tốn thêm lần gọi Jira.
- Hai cột từ → sang: chật ở 390px.

### Màn và hành vi
#### Trang ngày
- Cột đầu là checkbox; tiêu đề cột là "chọn tất cả" ba trạng thái. Vùng bấm 40x40, màn hẹp rộng 28. Dòng chọn có nền `--surface-2`. Bỏ icon lịch từng dòng.
- **Chỗ đặt nút:** góc phải hàng tổng. Khi có chọn, "Cập nhật lúc… / Làm mới" được thay bằng "Đã chọn 3 worklog, 4h 30m" và nút chính "Chuyển ngày…". Desktop cùng chiều cao nên bảng không nhảy. Bỏ chọn hết thì "Làm mới" trở lại.
- Trong lúc có chọn, "Soạn log" chuyển sang dáng phụ để chỉ có một nút chính.
- Câu đếm là `role="status"`. Đổi ngày thì xoá chọn; đọc lại thì giữ theo id còn tồn tại.
- Bàn phím: Tab tới checkbox, Space để tick, Shift+Tab về nút.

#### Hộp: Dialog wide, ba trạng thái
Mỗi lần đổi trạng thái, focus về tiêu đề hộp. Bấm Huỷ thì focus về nút "Chuyển ngày…".

1. **`choose`**
   - Thứ tự: nguồn, danh sách, câu hỏi và cụm ngày, khối ngày đích, câu nhắc, nút.
   - Mỗi dòng danh sách: ticket, giờ, mô tả một dòng (không có mô tả thì dùng tiêu đề ticket). Cao tối đa 204px rồi cuộn, focus được bằng bàn phím.
   - Không chọn sẵn ngày. Đang xem hôm nay hay hôm qua thì bỏ nút của chính ngày đó.
   - Ngày hợp lệ thì gọi `GET /worklogs?date=`; đọc chậm hay lỗi không chặn nút chính.
   - Khối ngày đích nền `--surface-1`, chuyển vàng khi có dòng giống hệt.
   - Mỗi dòng tối đa một nhắc, ưu tiên: giống hệt, chồng giờ, cùng ticket.
2. **`moving`**
   - Gửi tuần tự, có nhãn từng dòng và câu tiến độ.
   - Nút chính khoá, không có Huỷ, Esc và bấm ngoài không đóng.
3. **`result`**
   - Tiêu đề đếm; lỗi chung nói một lần ở đầu; danh sách giữ thứ tự cũ, cao tối đa 420px, tự cuộn tới dòng đầu tiên không ổn; lý do và link nằm ở đúng dòng.
   - Nút chính theo thứ tự ưu tiên: Đọc lại (còn dòng chưa rõ chưa đọc được), Chuyển lại N worklog, Mở trang Kết nối Jira. Chỉ có lỗi riêng dòng thì chỉ có Đóng.
   - Chuyển lại chỉ gửi: dòng chưa gửi, dòng dính lỗi chung, dòng chưa rõ mà đã đọc thấy ở ngày cũ.
   - `uncertain` không đọc lại được hoặc mất trả lời từ app: tự đọc cả hai ngày một lần, nút khoá "Đang đọc lại…". Riêng `move_in_progress` chờ người dùng bấm.
   - Đọc lại thấy ở ngày đích: thành "Đã chuyển". Thấy ở ngày cũ: chuyển lại được.
   - Đang hiện bản cũ (`check_*`) thì Esc không đóng, chỉ nút Đóng.

#### Xong
- Tất cả đã chuyển và không `warnings`: hộp tự đóng, câu xanh ở trang. `changed:false` tính như đã chuyển.
- Đóng màn kết quả khi có ít nhất một dòng đã chuyển: cũng hiện câu xanh với số đã chuyển.
- Bỏ dòng và trừ tổng ngay, rồi đọc lại trang một lần sau cả lô, và làm mới lời nhắc ngày thiếu.

### Copy
#### Trang
- Tên checkbox: `Chọn SM-1, Sửa form`; `Chọn tất cả worklog`
- `Đã chọn 3 worklog, 4h 30m`; nút `Chuyển ngày…`
- `Đã chuyển 3 worklog, 4h 30m, sang hôm qua, 28/12.` ("hôm qua, 28/12" là link sang ngày đó)
- Đóng màn kết quả mà còn dòng chưa xong, câu xanh có thêm câu hai `Còn 2 worklog chưa chuyển, vẫn đang được chọn.`; trong số còn lại có dòng "Chưa rõ" thì `Còn 2 worklog chưa xong, vẫn đang được chọn.` Chỉ đếm dòng còn trên trang và còn được chọn (đã biết bị xoá hay ở ngày khác thì không tính).

#### Chọn ngày
- Tiêu đề: `Chuyển ngày worklog trên Jira`
- Nguồn: `3 worklog, 4h 30m, đang ở` **`Thứ Ba, 29/12/2026`** + nhãn `Hôm nay`
- `Chuyển sang ngày nào?`; các nút `Hôm qua`/`28/12`, `Hôm nay`/`29/12`, `Ngày khác`/`Chọn ngày`
- `Chọn được từ 29/11/2026 tới hôm nay.`
- Lỗi: `Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026.`; trùng ngày (không có artboard): `Worklog đang ở ngày này rồi. Chọn ngày khác.`
- `Tool sửa thẳng trên Jira. Số giờ, mô tả và giờ bắt đầu giữ nguyên.`
- Nút: `Chuyển` (khoá, chưa có ngày); `Chuyển 3 worklog sang Thứ Hai, 28/12` (thêm năm nếu khác năm hiện tại); `Huỷ`

#### Ngày đích và nhắc ở dòng
Ngày không phải hôm nay/hôm qua thì thay "Hôm qua" bằng "Ngày này".

| Khi | Câu |
|---|---|
| Đang đọc | `Đang xem hôm qua có gì trên Jira…` |
| Trống | `Hôm qua chưa có worklog nào. Chuyển xong thành 4h 30m.` |
| Có sẵn | `Hôm qua đang có 1 worklog, 2h 30m. Chuyển xong thành 7h.` |
| Có dòng giống hệt (thêm ở đầu khối) | `1 worklog có thể đã log bù rồi: chuyển sang là bị log hai lần.` |
| Không đọc được | `Không xem được hôm qua có gì trên Jira. Vẫn chuyển được; tool không nhắc được nếu trùng.` |
| Dòng: giống hệt | `Hôm qua đã có worklog giống hệt, lúc 09:15.` |
| Dòng: chồng giờ | `Trùng giờ với SM-20, 09:00–11:30.` / `Trùng giờ với SM-20 và 1 worklog khác.` |
| Dòng: cùng ticket | `Hôm qua đã có SM-1: 1h 30m.` |

#### Đang chuyển
- `Đang chuyển 2/5 sang hôm qua, 28/12. Mỗi worklog có thể mất tới 40 giây. Đừng đóng trang: các worklog sau sẽ không được chuyển.`
- Nút `Đang chuyển 2/5…`; nhãn dòng `Đã chuyển`, `Đang chuyển…`, `Đang chờ`

#### Kết quả: tiêu đề và nút
- `Đã chuyển 2/5 worklog sang hôm qua, 28/12`; `Chưa chuyển được worklog nào`; một worklog: `Chưa chuyển được worklog`; chưa dòng nào xong mà có dòng chưa rõ: `Chưa rõ Jira đã chuyển chưa`
- Nút: `Chuyển lại 3 worklog`, `Đọc lại`, `Đang đọc lại…`, `Mở trang Kết nối Jira`, `Đóng`

#### Kết quả từng dòng
Mọi câu có link `Mở SM-1 trên Jira`, trừ chỗ ghi link khác.

| Mã | Nhãn | Câu | Chuyển lại |
|---|---|---|---|
| `moved` | Đã chuyển | | |
| `moved` + `warnings` | Đã chuyển, xem lại | `Jira đổi luôn {số giờ và mô tả / số giờ / mô tả}. Mở Jira xem lại; nếu sai thì chép lại bản cũ dưới đây. Đóng hộp là mất bản cũ này.` | không |
| Lỗi dòng, Jira có câu | Chưa chuyển | `Jira báo: {câu của Jira}` | không |
| `rejected` | Chưa chuyển | `Jira không nói lý do. Ticket có thể đã đóng hoặc kỳ này đã khoá.` | không |
| `forbidden`, `not_found` | Chưa chuyển | `Jira không cho bạn sửa worklog này.` | không |
| `not_applied` | Chưa chuyển | `Jira nhận lệnh nhưng không đổi ngày. Đổi ngày trên Jira.` | không |
| `worklog_changed` | Chưa chuyển | `Jira đang ghi ở Thứ Sáu, 25/12, có thể vừa được sửa ở nơi khác.` + link `Xem ngày 25/12` | không |
| `worklog_not_found` | Chưa chuyển | `Không tìm thấy trên Jira: có thể đã bị xoá, hoặc bạn không còn quyền xem.` | không |
| `worklog_restricted` | Chưa chuyển | `Chỉ một nhóm được xem worklog này; chuyển bằng tool có thể làm mất giới hạn đó. Đổi ngày trên Jira.` | không |
| Dòng gặp lỗi chung, chắc chắn chưa đổi | Chưa chuyển | (không câu, không link) | có |
| Chưa rõ, đọc thấy ngày cũ | Chưa rõ | `Vừa đọc lại thì vẫn ở hôm nay, 29/12. Chuyển lại được, không sinh thêm worklog.` | có |
| Chưa rõ, chưa đọc được; `move_in_progress` | Chưa rõ | `Bấm Đọc lại để xem nó đang ở ngày nào.` | sau Đọc lại |
| Chưa rõ, thấy ngày thứ ba | Chưa rõ | `Jira đang ghi ở Thứ Sáu, 25/12.` + link `Xem ngày 25/12` | không |
| Đọc lại không thấy ở cả hai ngày | Chưa rõ | `Không thấy ở cả hai ngày: có thể đã bị xoá hoặc đang ở ngày khác.` | không |
| Chưa tới lượt | Chưa gửi | (không câu, không link) | có |

#### Lỗi chung (đầu hộp)
Tiêu đề là `Tool đã dừng ở SM-14`, trừ chỗ ghi khác.

| Mã | Câu | Nút chính |
|---|---|---|
| `unreachable` | `Không kết nối được tới Jira. Thử lại sau.` | Chuyển lại |
| `http` | `Jira trả lỗi {status}. Thử lại sau.` | Chuyển lại |
| `redirect`, `not_jira` | `Địa chỉ Jira của app có thể chưa đúng. Báo admin.` | Chuyển lại |
| `jira_check_failed` | theo `check`, dùng ba câu trên | Chuyển lại |
| Bốn mã trên, Jira có câu | `Jira báo: {câu của Jira}` | Chuyển lại |
| `uncertain` | `Kết nối bị ngắt giữa chừng, chưa rõ Jira đã chuyển chưa.` | Chuyển lại nếu đã đọc thấy ngày cũ; Đọc lại nếu chưa đọc được |
| Mất trả lời, 5xx, thân lạ | `Không nhận được trả lời từ app, chưa rõ Jira đã chuyển chưa.` | Đọc lại |
| `move_in_progress` | `Một lần chuyển khác của bạn chưa xong, có thể ở tab khác. Đợi một lát rồi bấm Đọc lại.` | Đọc lại |
| `needs_reentry` | **`Cần nhập lại token Jira`** `Token Jira đã lưu của bạn không dùng được nữa. Nhập lại token rồi chuyển lại.` | Mở trang Kết nối Jira |
| `identity_changed` | **`Cần nhập lại token Jira`** `Token Jira hiện thuộc một tài khoản Jira khác tài khoản đã liên kết. Nhập lại token rồi chuyển lại.` | Mở trang Kết nối Jira |
| `not_connected` | **`Chưa kết nối Jira`** `Kết nối Jira rồi chuyển lại.` | Mở trang Kết nối Jira |
| `jira_url_not_set` | **`Chưa đặt địa chỉ Jira`** `Báo admin đặt địa chỉ Jira của công ty.` | chỉ Đóng |
| `invalid_date`, `invalid_input` | `Ngày này không chọn được nữa. Đóng hộp, bấm Làm mới rồi thử lại.` | chỉ Đóng |

Sau khi bấm Đọc lại xong, câu lỗi chung ở đầu biến mất vì lý do đã nằm ở dòng (artboard 14).

#### Khối bản cũ
- `Trước khi chuyển`; `Số giờ: 1h 30m`; `Mô tả: …`; nút `Chép mô tả`
- Không có artboard: `Đã chép.`; `Trình duyệt không cho chép tự động. Mô tả đã được chọn sẵn, nhấn Ctrl+C.`; `Tool chỉ giữ 1000 ký tự đầu.`; `Trước đó không có mô tả.`
- Chỉ hiện phần Jira đã đổi.

### data-testid
- **Trang:** `worklog-day-select-all`, `worklog-day-row-select`, `worklog-day-row` (thêm `data-selected`), `worklog-day-selection` (`data-count`), `worklog-day-move-open`, `worklog-day-moved` (`data-count`), `worklog-day-moved-link`
- **Hộp**, tiền tố `worklog-day-move`:
  - `-dialog` (`data-state` = `choose|moving|result`), `-title`, `-from`
  - `-line` (`data-worklog-id`, `data-status` = `waiting|moving|moved|check|failed|uncertain|not_sent`)
  - trong dòng: `-hint` (`data-kind` = `same|overlap|ticket`), `-status`, `-reason`, `-jira`, `-go` (link Xem ngày), `-old`, `-old-time`, `-old-description`, `-copy`
  - chọn ngày: `-to-yesterday`, `-to-today`, `-to-other` (`aria-pressed`), `-date`, `-date-error`, `-target`, `-same`
  - `-progress`, `-stopped`; nút `-confirm`, `-cancel`, `-retry`, `-reread`, `-connect`
- **Bỏ so với bản 1:** `worklog-day-row-move`, `-worklog`, `-picked`, `-notice`, `-check`

### Kèm theo
- E2e 113 (khoảng dòng 420) đổi, user đã đồng ý: sau mô tả, Tab tới checkbox dòng sau rồi mới tới link của nó. AC của 113 không đổi.
- `uncertain` có `error.kind` là `http`: câu đầu hộp là `Jira trả lỗi {status}. Thử lại sau.`, các loại khác dùng câu "Kết nối bị ngắt giữa chừng…"; dòng vẫn mang nhãn "Chưa rõ".
- Đọc lại hoặc Chuyển lại xong mà mọi dòng đã chuyển: hộp tự đóng. Số ở tiêu đề và câu xanh tính cả lô.
- Bảng không nhảy khi bắt đầu chọn, ở cả 390px. `worklog_changed` chỉ có link "Xem ngày".
- `-confirm` giữ nguyên lúc đang chuyển (khoá); "Đóng" là `-cancel`. Hộp nằm ở mức trang: đọc lại trang hỏng thì hộp vẫn còn.
- `move_in_progress` ở dòng: nhãn "Chưa rõ", đọc lại khi người dùng bấm.

## Hiệu năng
- Cỡ dữ liệu thật và trần: một worklog mỗi request, một ngày thường dưới 10 worklog; thân Jira ≤ 1 MiB.
- Mở màn hoặc bấm nút: không thêm request nào khi mở màn; mỗi worklog là ba lần gọi Jira tuần tự, bốn khi phải đọc lại; N worklog chạy lần lượt. Chọn ngày đích đọc ngày đó một lần. Bản ghi của tool sửa qua index `(owner_user_id, jira_worklog_id)`.
- Gọi AI: không.
- Chờ quá 1 giây: có thể, tuỳ Jira. Độ trễ thật chưa đo.

## Ngoài phạm vi
- Chuyển worklog của nhiều ngày trong một lần; sửa giờ bắt đầu, số giờ, mô tả, ticket; xoá worklog (207 chỉ xoá worklog tool vừa tự log).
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
| 204f-4 AC-13 | 2026-12-30 | E2e AC-13 đỏ (hộp treo, có mạng lại thì tự gửi) rồi xanh sau khi thêm `networkMode: "always"` ở `use-log-batch.ts`; không phụ thuộc bản vẽ. Harness có hàm bọc `setJiraWorklogEdits`, `jiraWorklogEdits`, `visibility`. `e2e/specs/204-…` **chưa khoá**, còn phải thêm test luồng chuyển ngày sau khi user duyệt bản vẽ 2 |
| GATE 2 | 2026-12-30 | User: "Duyệt" bản vẽ 2, gồm sửa test 113 theo thứ tự Tab mới. Đã sửa AC-2, thêm AC-14 tới AC-16, D-9 |
| 204f-3 E2e | 2026-12-30 | Agent `e2e-writer`: thêm 31 test, đỏ vì chưa có ô chọn dòng (orchestrator tự chạy lại một phần); sửa một chỗ ở 113. GATE 3 orchestrator tự duyệt theo quyền uỷ; chỗ spec mơ hồ chốt ở "Kèm theo". **Chưa khoá**: khoá sau khi phần sau điểm đỏ đã chạy được; trong lúc đó `e2e:lock:check` đỏ |
| 204f-4 Implement | 2026-12-30 | Agent `implementer`, hai lượt. Trần bundle worklog-assistant 268 lên 280 kB (đo 277,3): trần tính cả phần tải sau (ADR-0074), nên tách hộp ra tải sau không giảm số đo; reviewer đã dựng thử. CSS còn 19 byte dưới trần |
| 204f-5b Dùng thử | 2026-12-30 | Agent `user-tester`, vai member: chuyển đúng ba worklog, một cái bị Jira giả từ chối rồi chuyển lại. Đã sửa: câu xanh không nhắc phần chưa chuyển; "Jira vẫn nhận" nghe như lời hứa. Chưa sửa: dòng bị từ chối không nói bước kế tiếp ngoài link mở Jira |
| 204f-5c Soát màn thật | 2026-12-30 | Designer soát: ĐẠT, 48 ảnh, 0 phải sửa, 3 nên sửa đã sửa cả (đường chia dòng chọn ở nền tối, thanh cuộn danh sách, câu chữ). Orchestrator tự xem ảnh chụp bù: giống hệt, Đọc lại, ba nút ngày ở 390px, chuyển một phần |
| 204f-6 Review | 2026-12-30 | Độc lập: agent `reviewer` — CHANGES_REQUESTED: 1 must-fix (mất cảnh báo AC-11 khi trả lời của app bị rớt), 3 should-fix, 7 nit; đã sửa, thêm e2e mất mạng và rời trang giữa chừng (gỡ chốt thì đỏ) |
| 204f-6 Review vòng 2 | 2026-12-30 | Độc lập: agent `reviewer` — APPROVE; 1 should-fix đã sửa và được xem lại: APPROVE. Để lại 2 nit: đọc lại không thấy ở cả hai ngày thì trang chưa tự làm mới; đóng hộp lúc đang đọc lại thì không thấy cảnh báo AC-11 |
| 204f-6b Có gì mới | 2026-12-30 | Có note, agent `whats-new-writer` |
| 204f-5 Verify | 2026-12-30 | Typecheck, unit 9882, migration, bundle xanh ở bản cuối. E2e cả bộ 1903/1903 trước lần sửa cuối; trên bản cuối chạy lại 38 file có đụng worklog: 571/571 (gồm 204: 36/36) |
| 204f-3 Khoá e2e | 2026-12-30 | User cho phép; `pnpm e2e:lock` đã chạy: 204 mới, khoá lại 113; `e2e:lock:check` xanh. Story đóng. K1 tới K4 trên Jira thật còn chờ user |
