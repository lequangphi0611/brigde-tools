# 203 — Chuyển dòng nháp, hoặc cả ngày, sang ngày khác

- Trạng thái: in-progress
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): xem trước lô log thêm một khoá; dùng lại use case và route chuyển ngày của 202
- Cần UI: có (phần `f`, phiên Claude Code; mục UI để trống)
- Epic: `docs/product/epics/worklog-auto-log.md` (V3 lỗ hổng b, mốc 1). Chiến dịch: `worklog-auto-log`, mục 203b (backend) và 203f

## User story
Là người log work vào sáng hôm sau, khi thấy dòng nháp nằm sai ngày ở bảng nháp hoặc ngay trước lúc log lên Jira, tôi muốn chuyển một vài dòng hay cả ngày sang ngày đúng tại chỗ, để không phải nhờ chat, không phải xoá rồi gõ lại, và không ghi sai ngày lên Jira.

## Hành trình
Vai: member log work (`docs/product/users.md`). Sáng thứ Ba mở "Soạn log", thấy ba việc của thứ Hai đang nằm ở nháp hôm nay → chọn chuyển cả ngày sang hôm qua → bảng mở hôm qua với đủ ba dòng. Nếu không để ý mà bấm "Log lên Jira": hộp xác nhận ghi rõ "Hôm nay, thứ Ba 29/12" và dòng nào do tool tự để ngày → chuyển ngay trong hộp → hộp kiểm lại rồi mới log. Lỗi (dòng vừa đổi ở tab khác): không dòng nào chuyển, đọc lại nháp và nói lý do.

## Acceptance criteria

```gherkin
Background:
  Given hôm nay là thứ Ba 29/12/2026, giờ Việt Nam
  And mai dùng được Worklog Assistant, đã kết nối Jira
  And nháp 29/12 của mai có ba dòng A, B, C; nháp 28/12 có một dòng X

Scenario: AC-1 Chuyển một hoặc vài dòng ở bảng nháp
  Given bảng nháp đang mở 29/12, không có thay đổi chưa lưu
  When mai chuyển dòng A và C sang 28/12
  Then nháp 28/12 là X, A, C; nháp 29/12 còn B
  And nội dung, ticket, giờ của A và C giữ nguyên, chưa gì lên Jira

Scenario: AC-2 Chuyển cả ngày
  When mai chuyển cả ngày 29/12 sang 28/12
  Then nháp 28/12 là X, A, B, C theo thứ tự cũ; nháp 29/12 trống; bảng mở 28/12
  But dòng vừa được thêm ở tab khác mà mai chưa thấy thì ở lại 29/12

Scenario: AC-3 Hộp xác nhận nói rõ hôm nay hay hôm qua
  When mai mở hộp log cho 28/12 và 29/12
  Then mỗi ngày có thứ và ngày tháng; 29/12 kèm "Hôm nay", 28/12 kèm "Hôm qua"
  And ngày khác chỉ có thứ và ngày tháng
  And hôm nay, hôm qua tính theo ngày của server, không theo đồng hồ máy của mai

Scenario: AC-4 Hộp xác nhận chỉ ra dòng ngày đoán
  Given dòng A là ngày đoán (202), B và C thì không
  When mai mở hộp log cho 29/12
  Then chỉ dòng A có dấu ngày đoán
  And A vẫn log được như thường, dấu này không chặn và không tính là cảnh báo của lần kiểm

Scenario: AC-5 Chuyển ngay trong hộp xác nhận
  Given hộp log đang mở cho 29/12, chưa bấm log
  When mai chuyển dòng A, hoặc cả ngày, sang 28/12
  Then chưa dòng nào lên Jira; hộp kiểm lại từ đầu, 28/12 có trong hộp và đang được chọn
  And hộp nói rõ 28/12 còn một dòng có sẵn (X) sẽ log cùng, mai bỏ chọn được cả ngày đó
  And log xong thì worklog trên Jira có ngày 28/12

Scenario: AC-6 Hộp đã cũ
  Given hộp log mở ở hai tab, một tab vừa chuyển dòng A sang 28/12
  When mai bấm log ở tab còn lại
  Then không dòng nào lên Jira, hộp báo nháp đã thay đổi và kiểm lại

Scenario: AC-7 (hoãn 2026-12-29) Xác nhận ngày đoán ở bảng nháp mà không chuyển
  # Không làm ở 203f: log tay không cần xác nhận ngày. Chỉ cần tới nếu 205/206 quyết rằng dòng ngày đoán không được tự log.

Scenario: AC-8 Bị từ chối thì không gì đổi
  Then ngày đích sau hôm nay, ngày đích quá 30 dòng, đang log lên Jira, hoặc một dòng không còn ở ngày cũ đều bị từ chối, không dòng nào chuyển, có câu nói lý do
  And không ai chuyển được dòng của người khác

Scenario: AC-9 Bảng còn thay đổi chưa lưu
  Given mai vừa sửa mô tả dòng B mà chưa Lưu
  Then nút chuyển ngày ở bảng khoá, có câu nói phải Lưu hoặc Bỏ thay đổi trước
  And đang chờ AI trả lời một lượt chat thì nút đó cũng khoá

Scenario: AC-10 Dòng có thể đã có trên Jira
  Given lần log vừa rồi "không rõ Jira đã ghi chưa" với dòng A, hoặc hộp đang cảnh báo A có thể trùng với một worklog ngày 29/12
  When mai chuyển A sang 28/12, ở bảng nháp hay trong hộp
  Then trước khi chuyển, tool nói worklog 29/12 trên Jira (nếu có) không chuyển theo, nên mở Jira xem trước
  And ở màn kết quả sau khi log thì không có nút chuyển
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-5, AC-6, AC-8 | e2e (203f) + unit | `e2e/specs/203-move-draft-day.spec.ts`; `application/move-draft-entries.test.ts`, `domain/draft-move.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-3, AC-4 | e2e (203f) + unit | như trên; `application/preview-log-batch.test.ts` |
| AC-7 | hoãn; route đã có unit | `application/move-draft-entries.test.ts` |
| AC-9, AC-10 | e2e (203f) + unit web | như trên |

## Quyết định thiết kế
- **D-1 Dùng lại route của 202, không thêm route.** `POST /drafts/move` đã nhận 1–30 dòng của một ngày, đủ cho cả "chuyển cả ngày" (trần nháp là 30 dòng mỗi ngày). "Cả ngày" = web gửi mọi id đang thấy của ngày đó.
- **D-2 Không cần `baseVersion`.** Chuyển chỉ đổi ngày, không ghi đè nội dung, nên bản cũ trên màn không làm mất gì: dòng sửa ở tab khác đi cùng nội dung mới; dòng thêm ở tab khác không có trong danh sách nên ở lại ngày cũ và hiện ra khi đọc lại; dòng đã xoá, đã log hay đã chuyển → `draft_changed` cho cả lần. Đòi phiên bản chỉ làm tăng số lần bị từ chối vô cớ. Cái giá: chuyển làm tăng phiên bản cả hai ngày, nên lượt chat đang chạy có thể nhận `draft_changed` và mất một lần gọi AI; vì vậy web khoá nút trong lúc đó (AC-9).
- **D-3 `dateGuessed` là khoá riêng của dòng, không phải `warnings`.** Hộp hiện có dùng `warnings` cho lỗi dữ liệu và 206 xét "ngày rõ" riêng với "không cảnh báo"; thêm mã vào `warnings` sẽ đổi hành vi đã khoá của 096, 097.
- **D-4 Bấm log không đổi dấu ngày đoán.** Dòng log xong thì rời nháp nên không cần. Dòng log lỗi ở lại nháp và giữ dấu, log lại được như thường.
- **D-5 Nhãn "Hôm nay", "Hôm qua" do web tính** từ `today` có sẵn trong `GET /drafts` và `GET /log-batch/preview`, như 202.
- **D-6 AC-10 chỉ nhắc, không chặn.** Kiểm trùng (097) so cùng ticket và cùng ngày, nên dòng chuyển sang ngày khác không còn được so với worklog của ngày cũ: log lại là có hai worklog. Tool không biết chắc worklog đó có phải của dòng này không, nên để người dùng quyết.
- **D-7 Ngày đích vào hộp ở trạng thái được chọn,** như mọi ngày khác của hộp, kể cả khi trước đó đang bỏ chọn: nếu không, dòng vừa chuyển âm thầm không được log. Hộp chỉ chọn theo ngày, nên phải nói rõ có bao nhiêu dòng sẵn có đi cùng.

## Hợp đồng API (cho 203f)

**`GET /api/worklog-assistant/log-batch/preview`**: mỗi phần tử `lines` thêm khoá `dateGuessed: true` **chỉ khi** ngày của dòng đang là ngày đoán; vắng = rõ. Có ở cả dòng bị chặn. Các khoá khác, `today`, mã lỗi không đổi.

**`POST /api/worklog-assistant/drafts/move`**: không đổi, xem "Hợp đồng API" ở `docs/features/202-guessed-date/spec.md`. `toDate` = `fromDate` chỉ xoá dấu ngày đoán, 203f không dùng (AC-7).

Điều web phải lo:
- **Cả ngày:** gửi id của mọi dòng đã lưu của ngày đó. Hộp nhiều ngày: mỗi ngày nguồn một lần gọi, chạy lần lượt; dừng ở lỗi đầu tiên và đọc lại, vì các lần trước đã chuyển xong.
- **Ngày đích trùng ngày nguồn thì đừng gọi route:** ô chọn ngày không cho chọn ngày hiện tại, và bỏ qua ngày nguồn trùng ngày đích. Nếu không, dấu đoán của cả ngày bị xoá mà người dùng không biết.
- **Trong hộp, sau 200:** gọi lại `preview` với các ngày trong `preview.days` **cộng ngày đích**, không dùng lại `days[].version` cũ. `preview` nhận tối đa 31 ngày và `days` chỉ gồm ngày có dòng, nên chỉ kẹt khi cả 31 ngày đều có nháp: lúc đó vẫn chuyển, nói dòng đã sang ngày nào và không còn trong hộp.
- **Trong hộp, sau `draft_changed`:** gọi lại `preview` như khi `POST /log-batch` trả `draft_changed`.
- **Sau mọi lần chuyển:** đọc lại nháp các ngày trong `changedDates` và `GET /drafts/pending`; chat không cần đọc lại (bảng trong chat là ảnh chụp). Hộp còn mở từ trang ngày (`DayLogDialog`), nên chuyển ở đó cũng phải báo trang ngày đọc lại.
- **AC-9:** các đường mở hộp hiện đã chặn khi bảng có thay đổi chưa lưu, nên trong hộp không cần khoá thêm.
- **AC-10:** trong hộp dựa vào `duplicates` của dòng. Ở bảng dựa vào `failure.status` = `uncertain` mà `checksAfterResult` đã giữ; `checksAfterPreview` hiện chỉ giữ dòng bị chặn, muốn nhắc cả cảnh báo trùng ở bảng thì giữ thêm. Lô dừng vì `uncertain` không có nút "Kiểm lại", nên người dùng thường đi đường bảng. Không nhắc được sau khi tải lại trang, ở tab khác, hay khi `duplicateCheck` là `unavailable`.
- **Dấu ngày đoán** ở bảng và hộp là thông tin, không phải cảnh báo hay câu hỏi; chữ nên nói tool tự để ngày, tránh "Bạn không nói ngày" vì có ca người dùng có nói mà code không chắc (202 AC-4).
- **Bảng nháp:** `GET /drafts` đã có `dateGuessed` (202). Dòng chưa lưu chưa có id nên không chuyển được (AC-9). Bảng nhảy tới ngày đích khi chuyển cả ngày.
- **Ô chọn ngày:** chặn trên là `today`. Server không chặn dưới, mà nháp cũ hơn 31 ngày không hiện ở "Còn nháp chưa log" và "Log đi", nên gõ nhầm năm là khó thấy lại: nên giới hạn ô chọn, hoặc nói rõ ngày đích sau khi chuyển.

## Tác động domain
- Không thuật ngữ, port, bảng, migration hay route mới. "Chuyển ngày dòng nháp" và "Ngày đoán" đã có từ 202.
- Không cần ADR.

## UI (nếu có)
Để trống, 203f làm.

## Hiệu năng
- Cỡ dữ liệu thật và trần: ≤ 30 dòng mỗi lần chuyển, hai ngày; `preview` ≤ 31 ngày, không đổi. Thêm một khoá ngắn mỗi dòng ngày đoán, không thêm truy vấn.
- Mở màn hoặc bấm nút: route chuyển không gọi Jira, không gọi AI; bảng nhảy sang ngày đích thì đọc "Đã log" của ngày đó như mọi lần đổi ngày. Chuyển trong hộp kéo theo một lần `preview`, tức đọc lại từng ticket và worklog trên Jira như khi mở hộp.
- Gọi AI: không.
- Chờ quá 1 giây: lần kiểm lại trong hộp, dùng trạng thái `checking` sẵn có.

## Ngoài phạm vi
- Chuyển ngày worklog đã log: 204.
- Hoàn tác lần chuyển: chuyển ngược lại bằng cùng nút (dòng nằm cuối ngày, và đã là ngày rõ).
- Gợi ý ngày làm việc liền trước: bảng và hộp dùng ô chọn ngày cùng nút Hôm qua, Hôm nay.
- Lưu bền dấu "không rõ đã log chưa" (096 đã cắt): AC-10 dựa vào kết quả kiểm và log mà trang đang giữ.

## Kế hoạch implement
1. `PreviewLogBatch`: `LogLineCheckDto.dateGuessed`; test cho AC-2, AC-4, AC-5, AC-6, AC-8.
2. (203f) design, e2e, web.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet tự soạn spec, không qua agent `analyst`. GATE 1 tự duyệt theo quyền uỷ của campaign |
| 203b-4 Implement | 2026-12-29 | Phiên duet tự viết, không qua agent `implementer` |
| 203b-6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVE, 0 must-fix, 3 should-fix (AC-10 ở bảng nháp, ngày đích có được chọn sẵn không, khoá nút khi đang chờ chat) và 7 nit, đều ở spec hoặc test; đã sửa cả |
| 203b-5 Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy** (phiên duet không có Chromium), phiên `f` chạy `pnpm verify` trước khi làm |
| 202c Đổi hướng | 2026-12-29 | Theo user (spec 202): hộp xác nhận là chỗ đổi ngày. Soát lại hợp đồng: `preview` (`dateGuessed`, `today`, ngày từng dòng) và `POST /drafts/move` đủ để đổi ngày trong hộp, không sửa backend. AC-7 hoãn; 203f khoá e2e luôn cho AC-1, AC-2, AC-5, AC-7 của 202 và đóng cả hai story |
| User duyệt điểm tự chốt | 2026-12-29 | "Duyệt cả 12": ngày đích được chọn sẵn trong hộp; chuyển không đòi phiên bản nháp; dòng có thể đã có trên Jira chỉ nhắc, không chặn |
