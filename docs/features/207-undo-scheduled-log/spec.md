# 207 — Hoàn tác lần tự log vừa rồi

- Trạng thái: done
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`)
- Cần UI: có (design và giao diện ở 207f)
- Epic: `docs/product/epics/worklog-auto-log.md` (V1, mốc 2). Chiến dịch `worklog-auto-log`, mục 207b, 207f
- Dựa trên `docs/features/206-run-scheduled-log/spec.md`: lần tự log, kết quả, dấu chưa rõ; và 204: đọc lại, sửa một worklog.

## User story
Là người vừa thấy app tự log sai, tôi muốn bấm một lần để gỡ đúng những worklog đó khỏi Jira và lấy lại dòng nháp, để sửa rồi log lại mà không phải xoá từng cái trên Jira.

## Hành trình
Vai: member log work. Banner "Đã tự log T3 29/12: 3 dòng, 6h" → thấy nhầm ticket → Hoàn tác → hộp hỏi lại một lần → ba worklog rời Jira, ba dòng về nháp thứ Ba, đang giữ lại → sửa, log tay. Xong khi trang ngày nói đã hoàn tác mấy dòng. Lỗi: dòng nào không gỡ được thì nói rõ lý do và link mở Jira.

## Hiện trạng code (đã đọc)

| Điều | Ở đâu | Hệ quả |
|---|---|---|
| Lần tự log → lô → từng worklog đã tạo, kèm id Jira, nội dung đã gửi | `worklog_auto_log_run.batch_id`, `worklog_logged_entry` | Biết đúng worklog nào do lần đó tạo, không phải đoán |
| Chuyển ngày trong tool (204) cập nhật `date`, `started` của bản ghi | `LoggedWorklogRepository.recordMoved` | Vẫn hoàn tác được, dòng về ngày mới |
| Cổng Jira chưa có lệnh xoá | `shared/ports/jira-gateway.port.ts` | Thêm `deleteWorklog` (ADR-0044 "Bổ sung 207") |
| Dấu "chưa rõ đã ghi" chặn tự log và nhắc kiểm trên Jira | `DraftEntry.uncertain` (206) | Dùng lại cho lúc chưa rõ đã xoá: cùng một câu hỏi "Jira còn worklog này không" |
| Mỗi ngày nháp chỉ xét một lần, nhưng dòng 204 chuyển sang ngày khác có thể về nháp của ngày chưa xét | 206 AC-10, 204 | Dòng trả về phải mang dấu giữ lại |

## Acceptance criteria

```gherkin
Background:
  Given lần tự log của mai cho thứ Ba 29/12/2026 đã log ba dòng, tổng 6h, lúc 10:00 ngày 30/12
  And bây giờ là 10:20 ngày 30/12, giờ Việt Nam

Scenario: AC-1 Hoàn tác hết
  When mai bấm Hoàn tác và xác nhận
  Then ba worklog đó không còn trên Jira; worklog khác của mai, kể cả cùng ngày cùng ticket, không đổi
  And ba dòng về cuối nháp 29/12 với đúng ticket, tham chiếu, giờ, mô tả
  And tổng giờ ngày và số ngày thiếu giờ tính lại
  And màn nói đã hoàn tác mấy dòng

Scenario: AC-2 Không tự log lại
  Then các dòng trả về đang giữ lại, không lịch nào tự log chúng cho tới khi mai bỏ giữ
  And log tay được ngay như dòng thường
  And banner của lần tự log đó không hiện lại ở máy nào; trang ngày ghi đã hoàn tác
  And hoàn tác xong thì không còn nút Hoàn tác

Scenario Outline: AC-3 Worklog đã khác thì để yên
  Given sau khi app log, một worklog bị đổi <gì> trên Jira
  Then worklog đó ở lại Jira, không thêm dòng vào nháp, màn nói đã đổi trên Jira kèm link
  And các worklog còn nguyên vẫn được hoàn tác
  Examples:
    | gì                                         |
    | ngày hoặc giờ bắt đầu                       |
    | số giờ                                     |
    | mô tả, kể cả chỉ thêm ảnh, link, định dạng  |
    | giới hạn người xem                          |
    | (Jira ghi lệch ngày hay lệch người từ đầu)  |
  But mai chuyển ngày worklog bằng tool thì vẫn hoàn tác được, dòng về nháp của ngày mới

Scenario: AC-4 Không có gì để xoá, hoặc không có chỗ trả
  Given một worklog đã bị xoá trên Jira từ trước
  Then màn nói không còn trên Jira, không thêm dòng vào nháp
  Given nháp ngày đó đã đủ 30 dòng
  Then worklog ở lại Jira, màn nói nháp đã đầy

Scenario: AC-5 Jira từ chối
  Given Jira không cho xoá một worklog
  Then worklog đó còn trên Jira, dòng không ở nháp, màn nói câu của Jira
  And các dòng khác vẫn hoàn tác; bấm Hoàn tác lần nữa thì chỉ thử phần còn lại
  Given token hỏng hoặc Jira không trả lời trước khi xoá
  Then app dừng, không gửi gì thêm, nói đã hoàn tác mấy dòng, còn mấy dòng

Scenario: AC-6 Chưa rõ đã xoá hay chưa
  Given mất kết nối ngay sau khi gửi lệnh xoá
  Then app đọc lại Jira một lần; worklog không còn mà ticket vẫn xem được thì tính là đã hoàn tác
  And Jira báo từ chối thì cũng đọc lại, còn thấy worklog mới nói là chưa xoá
  And vẫn chưa rõ thì dòng ở nháp, mang dấu "chưa rõ đã ghi chưa" và đang giữ lại; app dừng và không nói "đã hoàn tác"
  And mai kiểm trên Jira rồi chọn như 206: "Đã có, xoá khỏi nháp" hoặc "Chưa có, giữ để log"
  And hoặc bấm Hoàn tác lần nữa: app đọc lại Jira, còn thì xoá, không còn thì bỏ dấu
  And mai đã tự quyết dòng đó, hoặc đã log tay lại, thì hoàn tác không đụng tới nữa

Scenario: AC-7 App tắt giữa lúc hoàn tác
  Given app tắt lúc đang xoá một worklog
  Then khi chạy lại, không giờ công nào mất: dòng đó ở nháp với dấu chưa rõ, các dòng chưa tới lượt còn trên Jira
  And app không tự gửi lại lệnh xoá

Scenario: AC-8 Khi nào hoàn tác được
  Then chỉ hoàn tác được lần tự log, không hoàn tác log tay
  And được trong 7 ngày kể từ lúc tự log xong; quá hạn thì không còn nút
  And đang log tay, tự log hay hoàn tác khác thì phải đợi

Scenario: AC-9 Đúng người, đúng tài khoản, không lộ dữ liệu
  Then người khác, kể cả admin, không hoàn tác được lần tự log của mai và không biết nó có tồn tại
  And token đang thuộc tài khoản Jira khác thì không xoá gì, màn dẫn tới kết nối lại
  And log của app không có ticket, ngày, mô tả, id worklog, câu lỗi của Jira hay token
```

| AC | Khoá bằng |
|---|---|
| AC-1 … AC-6, AC-8 | e2e (207f), dùng đồng hồ và Jira giả của harness; thêm unit |
| AC-7, AC-9 | unit |

## Phản biện
1. **Đây là lần đầu tool xoá dữ liệu trên Jira, và xoá là không lấy lại được.** Vì vậy so từng thứ trước khi xoá và thà để sót còn hơn xoá nhầm; dòng nháp là bản sao để log lại.
2. **"Đã hoàn tác" không có nghĩa là Jira như chưa có gì.** Watcher có thể đã nhận email lúc log và nhận thêm email lúc xoá; lịch sử ticket vẫn còn dấu.
3. **Có khoảng hở nhỏ giữa đọc và xoá.** Ai đó sửa worklog đúng lúc đó thì bản sửa bị xoá. Jira không có lệnh "chỉ xoá nếu chưa đổi". Mỗi worklog đọc ngay trước khi xoá nên khoảng hở chỉ là một request.
4. **Có thể không có quyền xoá.** Quyền xoá worklog của mình tách với quyền log. Không kiểm trước được mà không tốn thêm request, nên báo theo từng dòng (AC-5).

5. **Sửa giờ bắt đầu trên Jira rồi chuyển ngày bằng tool** thì tool nhận giờ mới là của mình, nên vẫn hoàn tác được. Chấp nhận: số giờ và mô tả vẫn được so.
6. **Chuyển ngày worklog (204) ở tab khác đúng lúc worklog đó đang bị xoá** thì dòng về nháp của ngày cũ. Không mất giờ công, chuyển lại được ở bảng nháp.

## Quyết định (orchestrator tự chốt theo quyền uỷ; user duyệt 2026-12-30, xem Workflow log)
- **D-1 Chỉ lần tự log, cả lần một lúc.** Log tay đã có hộp xác nhận. Cần gỡ lẻ thì hoàn tác rồi log lại dòng đúng, hoặc xoá trên Jira.
- **D-2 Trong 7 ngày kể từ lúc tự log xong.** Đủ cho nghỉ cuối tuần rồi mới thấy; lâu hơn thì giờ công có thể đã được báo cáo, chốt kỳ.
- **D-3 Chỉ xoá worklog còn y như tool đã ghi:** của chính mình, cùng thời điểm bắt đầu, số giờ, mô tả (khoảng trắng không tính), không giới hạn người xem, mô tả không có ảnh, link hay định dạng.
- **D-4 Dòng về nháp trước, xoá sau.** Dòng vào nháp với dấu giữ và dấu chưa rõ trong cùng transaction với ý định xoá; Jira chắc chắn đã xoá mới bỏ dấu chưa rõ; đọc lại thấy còn và Jira đã nói không xoá mới lấy dòng ra. App tắt lúc nào cũng không mất giờ công và không log trùng.
- **D-5 Dòng trả về luôn giữ lại.** Người vừa gỡ một dòng thì không muốn máy ghi lại nó.
- **D-6 404 chỉ là "đã xoá" khi ticket còn xem được.** Jira trả 404 cả khi mất quyền xem.
- **D-7 Remaining Estimate cộng trả lại** (`adjustEstimate=auto`), vì lúc log Jira đã tự trừ. Xem "Cần kiểm chứng".
- **D-8 Hoàn tác có đổi gì thì coi như đã xem kết quả:** banner đóng ở mọi máy, trang ngày giữ kết quả kèm số đã hoàn tác.
- **D-9 Ví dụ sửa (099) sinh từ dòng đã hoàn tác bị bỏ,** để AI không học từ lần log mà người dùng đã gỡ.
- **D-10 Không tự gửi lại lệnh xoá.** Người dùng bấm lần nữa mới thử tiếp.

## Tác động domain

| Thuật ngữ | Tên trong code | Nghĩa |
|---|---|---|
| Hoàn tác lần tự log | `UndoAutoLog`, route `POST …/auto-log/results/undo` | Xoá trên Jira đúng các worklog một lần tự log đã tạo và trả dòng về nháp |
| Hạn hoàn tác | `AUTO_LOG_UNDO_WINDOW_MS`, `isUndoOpen` | 7 ngày kể từ lúc tự log xong |
| Còn y như đã ghi | `isAsLogged` | Điều kiện để tool được xoá một worklog |

Port đổi: `JiraGateway.deleteWorklog`; `LoggedWorklogRepository` thêm `undoLinesOf`, `undoCountsOf`, `startUndo`, `cancelUndo`, `finishUndo`; `EditExampleRepository.deleteOfLogged`. Migration `0060-worklog-auto-log-undo.sql`. ADR: ADR-0077 mục 7, ADR-0044 "Bổ sung 207".

## Hợp đồng API
**Kết quả tự log** (`AutoLogResultDto` của 206, ở cả ba route đang trả nó) thêm một khoá:
```
undo: null                         // lần đó không log dòng nào
    | { available,                 // còn trong hạn và còn worklog để thử: chỉ hiện nút khi true
        undoneLines, undoneMinutes,
        uncertainLines,            // lệnh xoá chưa rõ kết quả; bấm Hoàn tác lần nữa thì app kiểm lại
        openLines }                // số dòng còn để thử; ít hơn loggedLines thì bước hỏi lại là "phần còn lại"
```
`loggedLines`, `loggedMinutes`, `outcome` vẫn là của lúc tự log, không trừ đi. Worklog đã đổi trên Jira vẫn tính là "còn để thử" (bấm lại thì lại báo `changed`). `checks` bỏ worklog đã hoàn tác.

**`POST /api/worklog-assistant/auto-log/results/undo`** (`self`), thân strict `{ id }` (id của kết quả). Có thể chạy tới khoảng hai phút; trang đóng giữa chừng thì server vẫn làm tiếp.
```
200 { results: [{ issueKey, date, minutes, description, issueUrl,   // description: mô tả lúc log (207f)
                  status: "undone" | "kept" | "failed" | "uncertain" | "not_attempted",
                  reason?: "changed" | "gone" | "draft_full",   // chỉ với kept
                  error? }],                                     // failed, uncertain: cùng dạng error của POST /log-batch
      stopped: null | "unauthorized" | "unreachable" | "uncertain" | "deadline" | "storage",
      days: [{ date, version }],    // ngày nháp đã đổi; có thể khác ngày của kết quả (204)
      result: AutoLogResultDto }    // sau khi hoàn tác
```
`results` theo thứ tự đã log, chỉ gồm worklog còn để thử, nên lần bấm thứ hai trả ít dòng hơn. Trước khi tới Jira:
`400 invalid_input` · `404 result_not_found` · `409 undo_expired` · `409 nothing_to_undo` · `409 batch_in_progress` · `409 jira_url_not_set` · `409 not_connected` · `409 needs_reentry` (kèm `reason: "identity_changed"`) · `422 jira_check_failed` (kèm `check`, như `POST /log-batch`).

**Điều web phải lo (207f)**
- Hỏi lại một lần trước khi gọi, nói rõ sẽ xoá mấy worklog trên Jira.
- **Chỉ nói "Đã hoàn tác" theo `status: "undone"`**, không theo mã 200. Có `uncertain` thì câu chính là chưa rõ.
- Trong lúc chạy, lưu nháp, giữ dòng và lượt chat trả `batch_in_progress`: giữ chữ đang gõ rồi lưu lại, như 206.
- Xong thì đọc lại nháp các ngày trong `days`, worklog của ngày, kết quả ngày, nhìn trước, lời nhắc. Phiên bản nháp đã tăng cả khi dòng được trả rồi lấy lại (`failed`).
- `undone` mà dòng ở nháp vẫn `uncertain: true`: dòng đó đã bị gộp hay đổi giờ sau lần hoàn tác trước; giữ câu hỏi của 206.
- Hoàn tác lần nữa mà ra `failed`: dòng trả về từ lần trước vẫn ở nháp với dấu chưa rõ (người dùng có thể đã sửa nó); nói câu của Jira và giữ câu hỏi của 206.
- Dòng `uncertain` dùng nguyên giao diện dòng chưa rõ của 206; `error` không phải lúc nào cũng có câu của Jira.
- Kết quả lỗi mạng của chính lời gọi này: đọc lại kết quả ngày rồi mới nói, đừng tự gọi lại.
- Banner và trang ngày: đã hoàn tác hết thì câu cũ "Đã tự log 3 dòng" gây hiểu nhầm; câu mới ở mục UI.

**E2E:** `POST /__test__/worklog-assistant/jira/worklog-edits` nhận thêm `deletes`; `GET /__test__/worklog-assistant/jira/worklog-deletes` (`testing-harness.md`).

## UI
User duyệt 2026-12-30. Canvas: https://claude.ai/artifact/AG5e25okyzZ5F5gPtQEQYs (12 khung)

Một hộp duy nhất, ở trang ngày.
- **Banner một ngày**, khi `undo.available`: link "Hoàn tác" sau "Xem", sang trang ngày với hộp hỏi lại mở sẵn, banner đóng như khi bấm "Xem". Banner nhiều ngày không có Hoàn tác.
- **Trang ngày**, cuối dòng kết quả: nút "Hoàn tác"; đã có dòng hoàn tác hay chưa rõ thì "Hoàn tác tiếp".

**Hỏi lại:** "Hoàn tác lần tự log T3 29/12?" · "Xoá trên Jira rồi không lấy lại được. Các dòng về nháp và được giữ lại." · [Xoá 3 worklog trên Jira] [Huỷ]. Hoàn tác tiếp: "Hoàn tác phần còn lại?" · cùng câu · [Xoá 1 worklog còn lại trên Jira] [Huỷ].

**Đang chạy:** "Đang hoàn tác…" · "Có thể mất tới 2 phút. Đóng trang thì app vẫn làm tiếp." Không có nút, Escape không đóng.

**Kết quả:** hết sạch thì hộp tự đóng. Còn lại chỉ liệt kê dòng chưa hoàn tác, mã ticket là link Jira, kèm mô tả một dòng (cắt bớt khi dài, cách hiện như hộp chuyển ngày 204; chưa có trong bản vẽ, user duyệt thêm). "Hoàn tác tiếp" trong hộp kết quả chạy luôn; ở trang ngày thì qua bước hỏi lại. Mẫu số là `loggedLines`, tử số là tổng đã hoàn tác.
- Tiêu đề: "Đã hoàn tác 2/5 dòng" / "Chưa hoàn tác được dòng nào". Có `uncertain`: "Chưa rõ SM-2 đã xoá trên Jira chưa" / "Chưa rõ 2 dòng đã xoá trên Jira chưa", dưới là "Đã hoàn tác 1/3 dòng, app đã dừng." (`stopped: null` thì bỏ ", app đã dừng").

| `stopped` | Câu | Nút |
|---|---|---|
| `unauthorized` | Token Jira không dùng được nữa, app đã dừng. | Kết nối lại, Đóng |
| `unreachable` | Jira đang không dùng được, app đã dừng. | Hoàn tác tiếp, Đóng |
| `deadline` | Jira trả lời chậm, app mới làm tới đây. | Hoàn tác tiếp, Đóng |
| `storage` | App không lưu được nên đã dừng. Gặp lại thì báo admin. | Hoàn tác tiếp, Đóng |
| `uncertain` | (câu chưa rõ ở trên) | Hoàn tác tiếp, Đóng |
| `null` | | Đóng |

| Dòng | Nhãn | Lý do |
|---|---|---|
| `kept` / `changed` | Còn trên Jira | Đã sửa trên Jira nên app để nguyên. |
| `kept` / `gone` | Không còn trên Jira | Đã bị xoá từ trước. |
| `kept` / `draft_full` | Còn trên Jira | Nháp 29/12 đã đủ 30 dòng. |
| `failed` | Còn trên Jira | Jira báo: … / Jira không cho xoá worklog này. (trống ở dòng làm app dừng) |
| `uncertain` | Chưa rõ | Đã về nháp. Hoàn tác tiếp để kiểm lại. |
| `not_attempted` | Còn trên Jira | (trống) |

**Lỗi trước khi chạy**, tiêu đề "Chưa hoàn tác được":

| Mã | Câu | Nút |
|---|---|---|
| `batch_in_progress` | Đang log hoặc hoàn tác ở nơi khác. Đợi một lát rồi thử lại. | Thử lại |
| `needs_reentry` | Token Jira không dùng được nữa. / Token Jira đang thuộc tài khoản khác. (`identity_changed`) | Kết nối lại |
| `not_connected` | Chưa kết nối Jira. | Kết nối lại |
| `jira_url_not_set` | Chưa có địa chỉ Jira. Báo admin. | Đóng |
| `jira_check_failed` | Jira đang không dùng được. Thử lại sau. / Địa chỉ Jira có thể chưa đúng. Báo admin. (redirect, not_jira: chỉ Đóng) | Thử lại |
| `undo_expired` | Đã quá 7 ngày. Cần thì xoá trên Jira. | Đóng |
| `nothing_to_undo`, `result_not_found` | Không còn dòng nào để hoàn tác. | Đóng |
| `invalid_input`, 5xx | App gặp lỗi. Tải lại trang rồi thử lại. | Đóng |
| mất mạng khi đang gọi | Tiêu đề "Chưa rõ đã hoàn tác chưa": "Mất kết nối với app. App có thể vẫn đang làm." | Xem lại (đọc lại kết quả ngày, không gọi lại hoàn tác) |

**Dòng kết quả sau hoàn tác** (trang ngày và bảng nháp), dáng trung tính, có chưa rõ thì vàng: "Đã hoàn tác 3 dòng tự log" · "Đã hoàn tác 2/5 dòng tự log" (không ghi số giờ) · "Đã hoàn tác 1/3 dòng tự log, 1 dòng chưa rõ" · "Hoàn tác: 1 dòng chưa rõ".

**Dòng tự log ở bảng nháp khi app dừng giữa chừng** (sót từ 206f, user duyệt): `stopped` là `uncertain`, `deadline`, `storage` hay `interrupted`, `leftLines > 0` và nháp còn dòng thì thêm cuối câu ", app đã dừng nên còn dòng chưa log". Vd. "Đã tự log 1 dòng, 1 dòng chưa rõ, app đã dừng nên còn dòng chưa log". Chỉ ở bảng nháp: câu trang ngày đã khoá ở e2e 206. Mất kết nối đã có câu riêng. Đã hoàn tác dòng nào thì không thêm.

**`data-testid`:** `worklog-auto-log-banner-undo`, `worklog-day-auto-log-undo`; `worklog-undo-dialog` (`data-state`: confirm, running, result, error), `worklog-undo-title`, `-text`, `-progress`, `-line` (`data-status`, `data-reason`), `-description`, `-reason`, `-jira`, `-confirm`, `-cancel` (Huỷ), `-again` (Hoàn tác tiếp), `-retry` (Thử lại), `-connect` (Kết nối lại). "Đóng" và "Xem lại" tìm theo tên nút.

**Cho implementer:** `resultTone`, `resultText` và `board-view.test.ts` đang coi đã hoàn tác là xong (tích xanh); parser web mới đọc `undoneLines`, thiếu `available`, `undoneMinutes`, `uncertainLines`. Hộp đóng thì focus về nút hoặc dòng kết quả. Dùng lại class của `MoveLoggedDialog.module.css` và `AutoLog.module.css`.

## Hiệu năng
- Cỡ dữ liệu: một lần tự log, tối đa 30 worklog, thường dưới 10.
- Gọi Jira: một lần kiểm danh tính, rồi mỗi worklog một lần đọc và một lần xoá, tuần tự. Jira không trả 204 thì thêm tối đa hai lần đọc. Mỗi request 10 giây; hết 100 giây thì không bắt đầu worklog mới (`deadline`).
- Banner hỏi lại mỗi 60 giây: thêm một câu đếm theo chỉ mục cho mỗi kết quả chưa đóng, không gọi Jira.
- Gọi AI: không.
- Người dùng chờ quá 1 giây: 207f hiện đang hoàn tác, không cần huỷ.

## Ngoài phạm vi
Hoàn tác log tay; chọn từng dòng để hoàn tác; hoàn tác quá 7 ngày; khôi phục worklog đã xoá trên Jira; tự log lại sau khi hoàn tác; admin hoàn tác thay.

## Cần kiểm chứng trên Jira thật
Chưa lần nào chạy với Jira thật. Làm được sau 207f, với một worklog 30 phút bỏ đi được:
- K1 Worklog biến mất, worklog khác cùng ngày còn nguyên.
- K2 Remaining Estimate trở lại số trước khi log. Tài liệu Atlassian tả `auto` của lệnh xoá không rõ là cộng hay trừ. Sai thì đổi sang `leave` ở `WORKLOG_DELETE_QUERY` (`jira-http/jira-responses.ts`).
- K3 Tài khoản có quyền xoá worklog của mình; thiếu thì Jira trả gì (403 hay 404), màn nói có đúng không.
- K4 Watcher có nhận email không.
- K5 Mô tả có xuống dòng, ký tự đặc biệt: tool có nhầm là đã đổi không (thấy `changed` dù không ai sửa).

## Kế hoạch implement
207b (xong): migration 0060 → `deleteWorklog` ở cổng, adapter Server/DC và Cloud, fake, contract → `domain/auto-log-undo.ts` → `UndoAutoLog` → khoá `undo` của kết quả, route, harness.
207f: design, e2e AC-1 tới AC-6 và AC-8, banner, trang ngày, hộp hỏi lại, "Có gì mới" chung với 205, 206.

| AC | Unit |
|---|---|
| AC-1 … AC-9 | `application/undo-auto-log.test.ts` (Jira giả, SQLite thật) |
| AC-3, AC-6, AC-8 | thêm `domain/auto-log-undo.test.ts`, `jira-http/jira-adf.test.ts` |
| AC-1, AC-9 | thêm `composition-root.auto-log.wiring.test.ts`, `http/worklog-assistant-api.test.ts`, `jira-http/http-jira-gateway.entry.test.ts` |

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet viết spec cùng backend. Không có câu hỏi mở chặn; D-1 tới D-10 tự chốt theo quyền uỷ, chờ user xác nhận cuối chiến dịch |
| 3–5 Backend (207b) | 2026-12-30 | AC-1 tới AC-9 phần server, migration 0060, hợp đồng API cho 207f. Typecheck, unit, khoá e2e, migration, bundle xanh. **e2e chưa chạy** (phiên không có Chromium), chưa thử với Jira thật |
| 6 Review (207b) | 2026-12-30 | Độc lập: 1 must-fix, 3 should-fix, 5 nit. Đã sửa cả 4 điểm đầu: mô tả Cloud thêm ảnh hay link vẫn bị coi là chưa sửa; hoàn tác lần hai bỏ nhầm dấu chưa rõ của dòng khác gộp vào; Jira báo lỗi mà thật ra đã xoá thì mất giờ công; 200 thân rỗng bị coi là đã xoá. Nit: sửa ba; hai điểm chấp nhận (phản biện 5, 6). Dấu giữ mất khi AI xoá rồi thêm lại dòng là hành vi của 205b, user đã duyệt giữ nguyên (2026-12-30). Lần hai trên bản sửa: APPROVE; sửa thêm: bỏ dấu chưa rõ thì tăng phiên bản ngày, để tab cũ không xoá mất dòng |
| User duyệt điểm tự chốt 207b | 2026-12-30 | "Duyệt cả 25" (chung 205b, 206b, 207b): 9 điểm của 207b giữ nguyên. D-4 và D-6 là cách làm bên trong, không nằm trong danh sách hỏi. Danh sách ở file chiến dịch |
| 2 Design (207f) | 2026-12-30 | Agent `designer`: canvas ở mục UI, orchestrator đã xem ảnh. **Chờ user duyệt.** Đang hỏi: (1) giữ Hoàn tác ở banner một ngày, đề xuất giữ; (2) thêm mô tả vào `results[]` để phân biệt hai dòng cùng ticket, đề xuất thêm; (3) dòng sạch chưa log vì app dừng giữa chừng: thêm một câu lý do (sót từ 206f), đề xuất thêm. Đề xuất giữ nguyên, không hỏi riêng: không liệt kê worklog trước khi xoá vì API chỉ trả số đếm; worklog đã đổi hay đã mất trên Jira làm nút "Hoàn tác tiếp" còn tới hết 7 ngày |
| 2 Duyệt design (207f) | 2026-12-30 | User duyệt bản vẽ và cả ba đề xuất: giữ Hoàn tác ở banner một ngày; thêm mô tả vào `results[]`; thêm câu "app đã dừng". Hai câu cuối chưa có trong bản vẽ, copy ở mục UI |
| 1b Tư vấn (207f) | 2026-12-30 | advisor: bỏ qua — chỉ giao diện theo giải pháp đã duyệt ở ADR-0077, thêm một trường có sẵn vào phản hồi |
| 3 E2E (207f) | 2026-12-30 | Agent `e2e-writer`: `e2e/specs/207-undo-scheduled-log.spec.ts`, 37 test, đỏ vì thiếu giao diện; orchestrator đã đọc hết và chạy lại một phần. **Chưa khoá**, hỏi user lúc đóng. `batch_in_progress` và lỗi 5xx giả bằng `page.route` vì Jira giả không treo được. Số giờ ở câu sau hoàn tác là giờ của các dòng đã hoàn tác |
| 4 Implement (207f) | 2026-12-30 | Agent `implementer`: hộp hoàn tác, nút ở banner và trang ngày, `results[].description`, `undo.openLines` (hợp đồng thêm khoá), tự gộp nháp đang gõ ở tab khác. Trần bundle worklog-assistant 300 → 305 kB (đo 301,5) |
| 5b Dùng thử | 2026-12-30 | Vai member log work: làm được cả việc chính (gỡ, sửa ticket, log lại, không thiếu, không trùng), 12 thao tác. User duyệt hai chỗ đổi 2026-12-30: (1) log lại xong mà trang ngày vẫn ghi "Đã hoàn tác 3/4 dòng tự log, 6h 30m", tưởng còn dở: đề xuất bỏ số giờ khỏi câu; (2) hộp "Hoàn tác phần còn lại?" không nói mấy dòng: đề xuất nút "Xoá 1 worklog còn lại trên Jira". Để nguyên: câu "Ghi lên Jira không hoàn tác được trong tool" ở hộp log tay (096 đã khoá, vẫn đúng với log tay); hộp hỏi lại không báo trước dòng đã sửa trên Jira |
| 5c Soát màn thật | 2026-12-30 | Designer soát: ĐẠT, 1 nên sửa (nút "Hoàn tác tiếp" xuống dòng ở màn hẹp), đã sửa và chụp lại. Chưa có ảnh: banner nhiều ngày, dừng vì `deadline`, `storage`, `unreachable`, các lỗi trước khi chạy ngoài `needs_reentry` |
| 6 Review 207f | 2026-12-30 | Độc lập: reviewer — vòng 1 có 3 must-fix (hộp kẹt, sai số worklog trên nút, hộp nhắm ngày cũ), vòng 2 có 1 (tự gộp làm mất dòng chưa rõ), đã sửa kèm test; vòng 3 APPROVE, 2 nit để lại (đôi khi đọc Jira thừa một lần) |
| 6b Có gì mới | 2026-12-30 | Có note (agent `whats-new-writer`) |
| 5 Verify (207f) | 2026-12-30 | Bản cuối (code 14cb4cf1): typecheck, unit 10516, migration, bundle xanh; e2e cả bộ 2032/2032. User cho chạy `pnpm e2e:lock`, chỉ thêm dòng 207; lock:check xanh |
