# 203 — Chuyển dòng nháp, hoặc cả ngày, sang ngày khác

- Trạng thái: done
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): xem trước lô log thêm một khoá; dùng lại use case và route chuyển ngày của 202
- Cần UI: có (phần `f`, phiên Claude Code)
- Epic: `docs/product/epics/worklog-auto-log.md` (V3 lỗ hổng b, mốc 1). Chiến dịch: `worklog-auto-log`, mục 203b (backend) và 203f

## User story
Là người log work vào sáng hôm sau, khi thấy dòng nháp nằm sai ngày ở bảng nháp hoặc ngay trước lúc log lên Jira, tôi muốn chuyển một vài dòng hay cả ngày sang ngày đúng tại chỗ, để không phải nhờ chat, không phải xoá rồi gõ lại, và không ghi sai ngày lên Jira.

## Hành trình
Vai: member log work (`docs/product/users.md`). Sáng thứ Ba mở "Soạn log", thấy ba việc của thứ Hai đang nằm ở nháp hôm nay → chọn chuyển cả ngày sang hôm qua → bảng mở hôm qua với đủ ba dòng. Nếu không để ý mà bấm "Log lên Jira": hộp xác nhận ghi rõ "Hôm nay, thứ Ba 29/12" → chuyển ngay trong hộp → hộp kiểm lại rồi mới log. Lỗi (dòng vừa đổi ở tab khác): không dòng nào chuyển, đọc lại nháp và nói lý do.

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

Scenario: AC-4 (đổi 2026-12-29) Dòng ngày đoán trông như mọi dòng khác
  Given dòng A là ngày đoán (202), B và C thì không
  When mai mở bảng nháp, hộp log hoặc màn chuyển ngày
  Then không chỗ nào có nhãn hay câu đếm nói dòng A do tool tự để ngày
  And A log được như thường; API vẫn trả `dateGuessed` cho A

Scenario: AC-5 Chuyển ngay trong hộp xác nhận
  Given hộp log đang mở cho 29/12, chưa bấm log
  When mai chuyển dòng A, hoặc cả ngày, sang 28/12
  Then chưa dòng nào lên Jira; hộp kiểm lại từ đầu, 28/12 có trong hộp
  And chuyển cả ngày thì 28/12 được chọn; hộp nói rõ còn một dòng có sẵn (X) sẽ log cùng, mai bỏ chọn được cả ngày đó
  And chỉ chuyển A (đổi 2026-12-29) thì 28/12 không tự được chọn, hộp nói A sẽ không log lần này; 28/12 đã có trong hộp từ trước thì giữ nguyên đang chọn hay bỏ chọn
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
- **D-7 (đổi 2026-12-29, user) Ngày đích chỉ tự được chọn khi chuyển cả ngày.** Chuyển vài dòng thì thường là gỡ dòng sai ngày ra khỏi lần log, nên ngày mới vào hộp ở trạng thái bỏ chọn; ngày đã có trong hộp giữ nguyên lựa chọn. Hộp nói rõ khi dòng vừa chuyển không được log, và có bao nhiêu dòng sẵn có đi cùng khi được chọn. Lần chuyển mất trả lời cũng theo luật này.

## Hợp đồng API (cho 203f)

**`GET /api/worklog-assistant/log-batch/preview`**: mỗi phần tử `lines` thêm khoá `dateGuessed: true` **chỉ khi** ngày của dòng đang là ngày đoán; vắng = rõ. Có ở cả dòng bị chặn. Các khoá khác, `today`, mã lỗi không đổi.

**`POST /api/worklog-assistant/drafts/move`**: không đổi, xem "Hợp đồng API" ở `docs/features/202-guessed-date/spec.md`. `toDate` = `fromDate` không đổi gì (từ 205; trước đó xoá dấu ngày đoán, 203f không dùng, AC-7).

Điều web phải lo:
- **Cả ngày:** gửi id của mọi dòng đã lưu của ngày đó. Hộp nhiều ngày: mỗi ngày nguồn một lần gọi, chạy lần lượt; dừng ở lỗi đầu tiên và đọc lại, vì các lần trước đã chuyển xong.
- **Ngày đích trùng ngày nguồn thì đừng gọi route:** ô chọn ngày không cho chọn ngày hiện tại, và bỏ qua ngày nguồn trùng ngày đích. Nếu không, dấu đoán của cả ngày bị xoá mà người dùng không biết.
- **Trong hộp, sau 200:** gọi lại `preview` với các ngày trong `preview.days` **cộng ngày đích**, không dùng lại `days[].version` cũ. `preview` nhận tối đa 31 ngày và `days` chỉ gồm ngày có dòng, nên chỉ kẹt khi cả 31 ngày đều có nháp: lúc đó vẫn chuyển, nói dòng đã sang ngày nào và không còn trong hộp.
- **Trong hộp, sau `draft_changed`:** gọi lại `preview` như khi `POST /log-batch` trả `draft_changed`.
- **Sau mọi lần chuyển:** đọc lại nháp các ngày trong `changedDates` và `GET /drafts/pending`; chat không cần đọc lại (bảng trong chat là ảnh chụp). Hộp còn mở từ trang ngày (`DayLogDialog`), nên chuyển ở đó cũng phải báo trang ngày đọc lại.
- **AC-9:** các đường mở hộp hiện đã chặn khi bảng có thay đổi chưa lưu, nên trong hộp không cần khoá thêm.
- **AC-10:** trong hộp dựa vào `duplicates` của dòng. Ở bảng dựa vào `failure.status` = `uncertain` mà `checksAfterResult` đã giữ; `checksAfterPreview` hiện chỉ giữ dòng bị chặn, muốn nhắc cả cảnh báo trùng ở bảng thì giữ thêm. Lô dừng vì `uncertain` không có nút "Kiểm lại", nên người dùng thường đi đường bảng. Không nhắc được sau khi tải lại trang, ở tab khác, hay khi `duplicateCheck` là `unavailable`.
- **Dấu ngày đoán** không hiện ở màn nào (user 2026-12-29); web chỉ đọc `dateGuessed`, để dành cho 205/206.
- **Bảng nháp:** `GET /drafts` đã có `dateGuessed` (202). Dòng chưa lưu chưa có id nên không chuyển được (AC-9). Bảng nhảy tới ngày đích khi chuyển cả ngày.
- **Ô chọn ngày:** chặn trên là `today`. Server không chặn dưới, mà nháp cũ hơn 31 ngày không hiện ở "Còn nháp chưa log" và "Log đi", nên gõ nhầm năm là khó thấy lại: nên giới hạn ô chọn, hoặc nói rõ ngày đích sau khi chuyển.

## Tác động domain
- Không thuật ngữ, port, bảng, migration hay route mới. "Chuyển ngày dòng nháp" và "Ngày đoán" đã có từ 202.
- Không cần ADR.

## UI (nếu có)
Canvas: https://claude.ai/artifact/KAK3UZV9aqdyVXxDRiCtzF (32 artboard). Hộp xác nhận là chỗ chính. Canvas còn vẽ nhãn "Tool tự để ngày", đã bỏ sau đó. Token và component có sẵn, không thêm token.

**Hộp log, lúc `ready`**
- Mỗi ngày một thẻ: checkbox, ngày, nhãn `Hôm nay`/`Hôm qua`, nút chữ `Chuyển ngày…` bên phải; dưới là số dòng và giờ. `worklog-log-day` đổi từ `label` sang `div`, bên trong vẫn là label và checkbox; nhãn Hôm nay/Hôm qua nằm ngoài chữ đặt tên checkbox để tên không đổi.
- Thẻ của hôm nay có nút một bấm `Chuyển cả 3 dòng sang hôm qua` (một dòng: `Chuyển sang hôm qua`); ẩn khi ngày đó có dòng đang cảnh báo trùng, để người dùng đi qua màn có lời nhắc.
- Mỗi dòng: icon lịch ở cuối.
- Nút chính vẫn chỉ là `Log N dòng lên Jira`.

**Màn "Chuyển sang ngày khác"** (component chung `MoveDayPanel`): trong hộp thay nội dung và chân hộp (`data-state` vẫn `ready`, thêm `data-view="move"`), ở bảng là Dialog `wide`.
- Mở từ ngày thì tick cả ngày, từ icon dòng thì chỉ tick dòng đó. `Chọn cả ngày` là checkbox ba trạng thái (`indeterminate`). Mỗi lần chuyển từ một ngày nguồn.
- Nút đích `Hôm qua, 28/12`, `Hôm nay, 29/12` bấm là chuyển luôn, ẩn nút trùng ngày nguồn; `Ngày khác` là ô chọn ngày kèm `Chuyển`. Ô nhận từ hôm nay lùi 30 ngày tới hôm nay. Mỗi lúc một nút chính: nút nhanh khi ô trống, `Chuyển` khi ngày hợp lệ. Không tick dòng nào thì khoá nút chuyển.
- Đang chuyển: khoá hết, không đóng được.

**Sau khi chuyển trong hộp:** kiểm lại; thông báo xanh giữ suốt lúc kiểm lại và lúc sẵn sàng; chuyển cả ngày thì ngày đích được chọn, chuyển vài dòng thì không tự chọn (D-7); thẻ ngày đích ghi số dòng sẵn có, hoặc câu chưa chọn; ngày nguồn hết dòng thì mất. Cả ngày đang mở ở bảng phía sau được chuyển thì bảng nhảy theo ngày đích. Focus về tiêu đề hộp mỗi lần đổi màn.

**Bảng nháp:** nút `Chuyển ngày…` ở đầu khối Nháp, icon lịch cạnh nút xoá. Chuyển cả ngày: bảng mở ngày đích. Chuyển vài dòng: ở lại, có link sang ngày đích. Focus về tiêu đề "Nháp". Trang "Worklog theo ngày" không thêm nút (e2e 130).

| Lỗi | Trong hộp | Ở bảng |
|---|---|---|
| `draft_changed` | về hộp, tự kiểm lại | ở lại, nạp danh sách mới |
| `too_many_entries`, `batch_in_progress` | ở lại màn chọn | ở lại màn chọn |
| mạng | về hộp, tự kiểm lại | khoá nút chuyển tới khi bấm `Tải lại nháp` |

**AC-10 ở bảng:** `checksAfterPreview` giữ thêm cảnh báo trùng. Lời nhắc chỉ hiện khi dòng đó đang được tick.

**Chốt thêm khi khoá e2e:** ngày không hợp lệ thì `Chuyển` khoá, không ẩn. `worklog-move-line` bọc checkbox của dòng. Trong hộp, câu `draft_changed` và câu lỗi mạng dùng `worklog-log-notice`; lần kiểm lại sau lỗi mạng gồm cả ngày đích. `Tải lại nháp` đọc lại bảng rồi đóng Dialog. Kẹt 31 ngày gần như không tới được từ màn (ô ngày trùng cửa sổ của "Log đi"), nên chỉ khoá bằng unit.

### Copy
Ngày không phải hôm nay/hôm qua viết đủ, vd. `Thứ Năm, 24/12/2026`.

| Chỗ | Chữ |
|---|---|
| Icon dòng (tooltip, aria) | hộp: `Chuyển ngày SM-1, <mô tả>`; bảng: `Chuyển ngày dòng 1` |
| Tiêu đề màn; ngày nguồn | `Chuyển sang ngày khác`; `Đang ở` |
| Câu hỏi | `Chuyển cả ngày (3 dòng) sang ngày nào?` / `Chuyển 2 dòng sang ngày nào?` / `Chọn ít nhất một dòng để chuyển.` |
| Đang chuyển; thoát | `Đang chuyển…`; hộp `Quay lại`, bảng `Huỷ` |
| Gợi ý ngày | `Chọn được từ 29/11/2026 tới hôm nay.` → `Sẽ chuyển sang Thứ Năm, 24/12/2026.` |
| Ngày ngoài khoảng | `Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026.` |
| Trùng ngày nguồn | `Các dòng đang ở ngày này rồi. Chọn ngày khác.` |
| Xong, trong hộp | `Đã chuyển 3 dòng sang hôm qua, 28/12. Nháp đã lưu ở ngày mới; chưa ghi gì thêm lên Jira.` |
| Dòng sẵn có | `Có sẵn 1 dòng, sẽ log cùng 3 dòng vừa chuyển.` |
| Ngày đích chưa chọn | `Chưa chọn ngày này: 1 dòng vừa chuyển sẽ không log lần này.` |
| Xong ở bảng, cả ngày | `Đã chuyển 3 dòng từ hôm nay, 29/12 sang ngày này.` |
| Xong ở bảng, vài dòng | `Đã chuyển 2 dòng sang hôm qua, 28/12.` (ngày là link) |
| Nhắc Jira | **Worklog ngày 29/12 trên Jira (nếu có) không chuyển theo** · `SM-1 có thể đã log lên Jira ngày 29/12. Mở Jira xem trước: nếu đã có, chuyển rồi log nữa là thành hai worklog.` |
| `draft_changed`, hộp | **Nháp vừa đổi ở nơi khác: kiểm lại** · `Chưa dòng nào được chuyển. Hộp đã kiểm lại theo nháp mới nhất.` |
| `draft_changed`, bảng | **Chưa dòng nào được chuyển** · `Nháp vừa đổi ở nơi khác. Danh sách dưới đây là bản mới nhất: xem lại rồi chuyển.` |
| `too_many_entries` | **Chưa dòng nào được chuyển** · `Hôm qua, 28/12 sẽ quá 30 dòng nháp. Chọn ít dòng hơn, hoặc chọn ngày khác.` |
| `batch_in_progress` | **Chưa dòng nào được chuyển** · `Một lô log khác của bạn đang chạy (có thể ở tab khác). Đợi lô đó xong rồi chuyển lại.` |
| Mạng, hộp | **Không nhận được trả lời khi chuyển ngày** · `Hộp đã kiểm lại: xem các dòng đang ở ngày nào, rồi chuyển lại nếu cần.` |
| Mạng, bảng | **Không nhận được trả lời từ app** · `Có thể dòng đã chuyển rồi. Tải lại nháp để xem trước khi chuyển lần nữa.` · nút `Tải lại nháp` |
| Kẹt 31 ngày | **Đã chuyển 2 dòng sang hôm nay, 29/12** · `Hộp kiểm tối đa 31 ngày mỗi lần nên ngày đó không có ở đây. Log xong các ngày này rồi mở bảng nháp ngày đó để log.` |
| Khoá, chưa Lưu | `Lưu hoặc huỷ thay đổi nháp trước khi chuyển ngày.` |
| Khoá, chờ AI | `Đợi AI soạn xong rồi chuyển ngày.` |

### data-testid mới (giữ nguyên mọi testid đang có)
- Hộp, thẻ ngày: `worklog-log-day-relative` (`data-day=today|yesterday`), `worklog-log-day-move`, `worklog-log-day-to-yesterday`, `worklog-log-day-joined` (`data-existing`, `data-moved`), `worklog-log-day-not-joined` (`data-moved`).
- Hộp, dòng và thông báo: `worklog-log-line-move`, `worklog-log-moved` (`data-count`; kẹt 31 ngày thêm `data-outside="true"`).
- Màn chuyển, tiền tố `worklog-move`: `-title` (chỉ ở bảng; trong hộp vẫn `worklog-log-title`), `-from-relative`, `-all`, `-line` (`data-entry-id`), `-ask` (`data-count`), `-to-yesterday`, `-to-today`, `-date`, `-date-picked`, `-date-error`, `-confirm`, `-back`, `-jira-note`, `-notice` (`data-error`), `-reload`.
- Bảng: `worklog-move-dialog`, `worklog-board-move`, `worklog-board-move-hint` (`data-reason=draft_dirty|chat_pending`), `worklog-board-entry-move`, `worklog-board-moved`, `worklog-board-moved-link`.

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
| 203f-2 Design | 2026-12-29 | Agent `designer`, canvas ở mục UI. GATE 2 orchestrator tự duyệt theo quyền uỷ; ba điểm thêm (nút một bấm sang hôm qua, bảng nhảy theo hộp, ô ngày giới hạn 31 ngày) ghi ở file campaign để user duyệt |
| 203f-3 Khoá e2e | 2026-12-29 | Agent `e2e-writer`: 24 test, đỏ vì thiếu tính năng. Mốc trước khi làm: `pnpm verify` xanh, e2e 1808/1808. GATE 3 orchestrator tự duyệt và khoá theo quyền uỷ |
| 203f-4 Implement | 2026-12-29 | Agent `implementer`, ba lượt (làm, sửa theo review, sửa theo review vòng 2 cùng soát màn) |
| 203f-5b Dùng thử | 2026-12-29 | Agent `user-tester`, vai member log work: xong việc chính, ba dòng lên Jira đúng 28/12. Đã sửa: câu "Đã chuyển…" còn lại sau khi log. Chờ user chọn (ghi ở file campaign): ngày đích tự chọn sẵn, bỏ một dòng khỏi lần log, bảng trong chat còn ghi ngày cũ, chữ "Tool tự để ngày" |
| 203f-5c Soát màn thật | 2026-12-29 | Designer soát: 2 phải sửa (lời nhắc Jira và ô ngày bị cuộn khuất), 6 nên sửa; đã sửa cả, orchestrator xem lại ảnh sau sửa. Chưa chụp bảng nháp ở màn hẹp sau khi cuộn |
| 203f-6 Review | 2026-12-29 | Độc lập: agent `reviewer` — 2 must-fix (bảng dùng "hôm nay" cũ sau nửa đêm; dòng "không rõ đã log" mất lời nhắc), 6 should-fix, 7 nit; đã sửa, trừ một nit cố ý để lại |
| 203f-6 Review vòng 2 | 2026-12-29 | Độc lập: agent `reviewer` — APPROVE, 0 must-fix; 1 should-fix (treo khi mất mạng) và 3 nit đã sửa, phần sửa được xem lại: APPROVE. Còn 1 nit: trình duyệt offline mà nháp vừa đổi thì danh sách cũ có thể bị gọi là bản mới nhất |
| 203f-5 Verify (sau review) | 2026-12-29 | `pnpm verify` xanh: unit 9761, e2e 1832/1832 |
| 203f-6b Có gì mới | 2026-12-29 | Có note, agent `whats-new-writer` |
| Bỏ nhãn ngày đoán | 2026-12-29 | User: "chắc không cần dòng này". Bỏ nhãn ở bảng, hộp, màn chuyển và câu đếm ở thẻ ngày; dữ liệu `dateGuessed` giữ. Sửa AC-4, khoá lại e2e 203 (AC-4 và 202 AC-1, 2, 5, 7 kiểm dấu qua API) |
| Đổi D-7 | 2026-12-29 | User đồng ý: chuyển vài dòng thì không tự chọn ngày đích (từ dùng thử). Sửa AC-5, thêm hai e2e, sửa một, khoá lại e2e 203 |
| 6 Review (đổi AC-4, D-7) | 2026-12-29 | Độc lập: agent `reviewer` — APPROVE, 0 must-fix; 1 should-fix (mất trả lời thì không nói dòng đã chuyển sẽ không log) đã sửa kèm unit, xem bằng trình duyệt; 2 nit để lại. E2e worklog liên quan xanh; `pnpm verify` đủ chạy ở 201f |
