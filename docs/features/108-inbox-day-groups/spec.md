# 108 — Inbox nhóm theo ngày (gộp 050)

- Trạng thái: done
- Tool: translator (web `features/inbox`; read model `queries/issue-list.ts` thêm hai trường)
- Context: Tracking (read model Inbox, ADR-0013; **không** đổi domain, không migration); UI tool translator
- Cần UI: **có** (tiêu đề nhóm trên Inbox, ghi chú nhóm cuối bị cắt, giờ trên dòng)

> **Nguồn:** dòng 108 của `docs/product/roadmap.md` ("(Gộp 050) Inbox nhóm theo ngày của `Issue.updatedAt` theo giờ máy người xem"), dòng ~~050~~ cũ (gộp vào 108, 2026-12-15): "Inbox nhóm theo ngày của `Issue.updatedAt` theo giờ máy người xem (**"Hôm nay / Hôm qua / dd/mm"**)"; epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 (6) ("nhóm theo ngày có hoạt động mới nhất của issue theo giờ máy người xem ("Hôm nay / Hôm qua / dd/mm"), gộp story 050"), V4 ("khó tra "hôm qua có gì" (story 050 đã ghi nhu cầu này)"), mục 3 mục tiêu 5, mục 8 dòng 108 (tương tác trần 100, nhóm cuối có thể thiếu; 107 và 111 sau đó giữ nhóm; j/k giữ thứ tự), Phản biện 11, GATE 3 (8) (111: khối "Đã ghim" phía trên các nhóm ngày, ở cả hai tab), đề xuất thuật ngữ `InboxDayGroup`. User nhắc lại 2026-12-15: 050 phải nằm trong scope. Epic đã chốt các quyết định này; spec không đổi chúng.
>
> **Nhu cầu của 050 được phủ thế nào:** (1) nhóm theo ngày của `Issue.updatedAt` (AC-1); (2) theo giờ máy người xem, không theo giờ server (AC-2, AC-5, D-2); (3) đúng ba dạng nhãn "Hôm nay / Hôm qua / dd/mm" (AC-1), thêm năm khi khác năm để không nhập nhằng (AC-3, Câu hỏi 2); (4) tra "hôm qua có gì" mà không cuộn qua mục cũ hơn (AC-1, AC-14 tiêu đề nhóm là heading để nhảy bằng trình đọc màn hình). Bản gốc 050 trong roadmap chỉ có một dòng (lịch sử git của repo không còn bản trước khi gộp; không có spec hay ghi chú nào khác nhắc 050 ngoài thứ tự "049 → 051 → 048 → 050" ở roadmap/028a/028b/ADR-0028 và epic issue-split-view, không thêm yêu cầu).

## User story
Là admin hoặc member có translator, tôi muốn Inbox chia issue thành nhóm theo ngày có hoạt động mới nhất (`Issue.updatedAt`), ghi "Hôm nay", "Hôm qua" hoặc ngày "dd/mm" theo giờ trên máy tôi, để tra nhanh "hôm qua có gì" mà không phải cuộn qua mục cũ hơn hay đọc giờ từng dòng.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 108 chỉ đổi cách **trình bày** danh sách Inbox hiện có (008, 010, 048): cùng dữ liệu, cùng thứ tự, cùng lọc, tìm, trần 100. Không lọc "liên quan" (105, 107), không tab (107), không ghim (111). Độc lập chuỗi 103–107 (epic mục 8).
2. **Nhóm phải tính ở web, không ở server** (D-2). "Giờ máy người xem" là múi giờ trình duyệt; server không biết (member vào qua LAN, 032; e2e đặt `timezoneId`). Vì vậy read model giữ trả `ghUpdatedAt` ISO UTC như hôm nay, web nhóm bằng hàm thuần. Khác 090 (worklog: "Hôm nay" = ngày VN của **đồng hồ server**) — có chủ ý, vì 050 ghi rõ "giờ máy người xem"; ghi vào UL để không ai "thống nhất" nhầm.
3. **Không đổi thứ tự → không phá e2e đã khoá.** Inbox đã sắp `ghUpdatedAt` giảm dần (F7 của epic). Ngày địa phương của một dãy thời điểm giảm dần cũng không tăng, nên nhóm theo ngày là các **đoạn liền nhau** của đúng thứ tự hiện có: DOM vẫn có các `issue-row` theo thứ tự cũ, chỉ chèn tiêu đề nhóm giữa chúng. Các e2e 008, 010, 027, 029, 048 đọc thứ tự bằng `getByTestId("issue-row").evaluateAll(...)` (thứ tự tài liệu) và đếm `issue-row` → không đổi. j/k (027) đi theo `inboxSequence(data.issues)` → không đổi.
4. **Một ngoại lệ thứ tự: tìm "số hoặc chữ"** (010 Q-1). Với từ khoá chỉ gồm chữ số (vd `12`), dòng khớp **số** issue xếp trước rồi mới tới thứ tự thời gian. Nhóm theo ngày đơn thuần sẽ ra hai nhóm "Hôm nay" (một trong phần khớp số, một ở sau) hoặc phải xếp lại (đổi hành vi 010). Đề xuất D-3: dòng khớp số thành **nhóm riêng đứng đầu** ("Khớp số issue"), phần còn lại nhóm theo ngày. Server cho biết dòng nào khớp số (trường mới `matchedByNumber`), web không tự phân tích lại từ khoá (tránh nhân đôi luật 010). `#12` và `acme/api#12` không có nhóm này (010 coi là "chỉ số", `byNumber = false`), nên 010 AC-7 không đổi.
5. **Trần 100 làm nhóm cuối có thể thiếu** (epic mục 8). Không nói gì thì "29/11 có 3 issue" có thể sai. Nhưng hiện ghi chú "còn thiếu" mọi lúc bị cắt cũng sai khi chỗ cắt rơi đúng ranh ngày. Server không biết ranh ngày theo giờ máy, nên D-4: read model trả thêm `nextOmittedUpdatedAt` (`ghUpdatedAt` của dòng đầu tiên bị cắt); web so ngày địa phương của mốc đó với ngày của nhóm cuối → chỉ ghi chú khi nhóm cuối thật sự thiếu. Ghi chú cắt hiện có (`inbox-truncated`, "Đang hiện 100 / 105 issue…", khoá ở 010 AC-10) giữ nguyên.
6. **Qua nửa đêm khi Inbox đang mở.** "Hôm nay" tính theo giờ lúc render; Inbox để yên qua đêm (máy server luôn bật, tab để mở) thì sáng ra nhãn sai cho tới khi có tín hiệu đẩy (052). D-5: hẹn render lại đúng nửa đêm địa phương kế tiếp. Rẻ (một hook), có e2e (AC-5). Giờ trên dòng (`formatTime`) cũng được làm mới cùng lúc.
7. **Giờ trên dòng thừa ngày.** Hôm nay dòng hiện `HH:mm` (hôm nay) hoặc `dd/MM HH:mm`; trong nhóm "29/11" mà dòng lại ghi "29/11 14:05" là thừa. D-6: dòng trong nhóm ngày chỉ hiện `HH:mm` (ngày ở tiêu đề), `<time dateTime>` giữ ISO đầy đủ; dòng trong nhóm khớp số giữ `formatTime` đầy đủ (không có ngày ở tiêu đề). Không e2e đã khoá nào đọc chữ giờ trên `issue-row` (đã grep `e2e/specs/`). Là đổi copy nhỏ trên màn đã duyệt → Câu hỏi 3.
8. **Ghép 107 và 111 về sau** (yêu cầu orchestrator). D-1 đưa ra kiểu **mục Inbox** tổng quát (`InboxSection`, `kind` = `number_match` | `day`; 111 thêm `pinned`), một hàm thuần `groupInboxRows` trả danh sách mục theo thứ tự hiển thị, và **thứ tự j/k lấy từ danh sách mục đã dàn phẳng** (ở 108 trùng `data.issues`; ở 111 khối "Đã ghim" đứng đầu thì j/k vẫn đúng thứ tự nhìn thấy). `data-testid` dùng chung `inbox-group` + `data-kind`, không đặt tên riêng "day" để 111 thêm `data-kind="pinned"` không phải đổi locator. 107 chỉ đổi nguồn dòng (tab) — nhóm áp lên bất kỳ danh sách nào server trả. Ghi chú "nhóm cuối thiếu" gắn với **nhóm ngày cuối** (không phải mục cuối), để khối ghim (đầu danh sách) không ảnh hưởng.
9. **E2E đã khoá: không cần re-lock** (kể cả 010, 048 được phép). Đã kiểm: (a) không spec nào dùng `getByRole("list")`/`listitem`/`ul > li` trên Inbox; (b) copy "Issue đã tải nội dung, mới cập nhật trước." khoá ở 008 (dòng 428) và 010 AC-13 (dòng 291) → **giữ nguyên chữ và vẫn hiện**; (c) `smoke.spec.ts` dùng `getByRole("heading", { name: "Inbox" })` **không** `exact` → tiêu đề nhóm **không được chứa chữ "Inbox"** (nếu không: strict mode vi phạm); (d) 010 AC-10 (105 issue cùng ngày 01/11) đếm 100 `issue-row` và đọc `inbox-truncated` có "100", "105" → ghi chú nhóm cuối dùng testid khác, không nằm trong `inbox-truncated`; (e) không spec translator nào `getByText("Hôm nay"|"Hôm qua"|"dd/mm")` (chỉ worklog 090/091, màn khác); (f) không spec nào so khớp nguyên JSON `/api/issues` → thêm trường là tương thích. Nếu designer muốn đổi copy (b) hay chèn heading chứa "Inbox" thì phải re-lock 008/010/smoke: **không** làm (008 và smoke ngoài danh sách).
10. **Cỡ S–M như roadmap.** Server: hai trường cộng thêm + unit. Web: hàm thuần + unit, hook nửa đêm, render mục, CSS. Không migration, không port, không ADR. Dưới một ngày.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Mục Inbox và hàm nhóm (web, thuần)
- `InboxSection = { kind: "number_match"; rows } | { kind: "day"; dayKey: string; label: string; rows; partial: boolean }` (111 sẽ thêm `{ kind: "pinned"; rows }`). Ở `apps/app/web/src/tools/translator/features/inbox/inbox-sections.ts`.
- `groupInboxRows(rows, now, { nextOmittedUpdatedAt }): InboxSection[]`:
  1. Dòng `matchedByNumber = true` (luôn ở đầu theo thứ tự server) → một mục `number_match` (nếu có ít nhất một dòng).
  2. Dòng còn lại, **giữ nguyên thứ tự server**, cắt thành các đoạn liền nhau cùng `dayKey` → mỗi đoạn một mục `day`. Không sắp lại, không gộp hai đoạn trùng ngày (không xảy ra khi server sắp đúng; nếu xảy ra vẫn hiện hai nhóm, không đổi thứ tự — an toàn hơn xếp lại).
  3. `partial` của **mục `day` cuối cùng** = `nextOmittedUpdatedAt ≠ null` và `dayKey(nextOmittedUpdatedAt) = dayKey` của mục đó. Mục khác `partial = false`.
- `inboxSequence` của panel (027) nhận **danh sách dòng dàn phẳng từ các mục** thay cho `data.issues` (ở 108 hai danh sách bằng nhau; giữ đúng khi 111 thêm khối ghim).
- Không có dòng → không có mục (trạng thái rỗng / không kết quả của 010 giữ nguyên).

### D-2. Ngày và nhãn theo giờ máy người xem (web, thuần)
- `localDayKey(iso)`: ngày lịch `YYYY-MM-DD` của thời điểm đó theo **múi giờ trình duyệt** (`getFullYear/getMonth/getDate` của `Date`). ISO không hợp lệ → `"invalid"`.
- `dayGroupLabel(dayKey, now)` (so ngày lịch, không so 24 giờ):
  - = ngày địa phương của `now` → **"Hôm nay"**;
  - = ngày trước đó (lùi một ngày lịch bằng `new Date(y, m, d − 1)`, đúng cả tháng/năm và ngày đổi giờ mùa hè) → **"Hôm qua"**;
  - cùng năm với `now` (kể cả ngày **sau** hôm nay khi đồng hồ máy lùi so với GitHub) → **"dd/mm"** (hai chữ số, vd "29/11", "05/01");
  - khác năm → **"dd/mm/yyyy"** (Câu hỏi 2);
  - `"invalid"` → "Không rõ ngày" (chỉ phòng hờ; `ghUpdatedAt` luôn là ISO hợp lệ).
- "Giờ máy" = đồng hồ và múi giờ của trình duyệt người xem, **không** dùng `Clock` của server (khác 090).

### D-3. Nhóm "Khớp số issue" khi tìm "số hoặc chữ" (read model + web)
- `IssueListRow` thêm `matchedByNumber: boolean` = `byNumber` của `matchIssueSearch` (chỉ có thể `true` với dạng "số hoặc chữ", 010 Q-1); không tìm hoặc dạng khác → `false`. Thứ tự server **không đổi**.
- Web: các dòng này thành mục `number_match` đứng đầu, tiêu đề đề xuất "Khớp số issue" (designer chốt chữ), dòng trong mục giữ `formatTime` đầy đủ (D-6).

### D-4. Mốc của dòng bị cắt (read model + web)
- `IssueListView` thêm `nextOmittedUpdatedAt: string | null` = `ghUpdatedAt` của dòng thứ `INBOX_LIMIT + 1` trong danh sách đã lọc + tìm + sắp (dòng đầu tiên không trả về); `null` khi `total ≤ INBOX_LIMIT`. Không thêm truy vấn (đã có `filtered`).
- Web: khi `partial` (D-1 bước 3), cuối nhóm ngày cuối có một dòng ghi chú (đề xuất: "Ngày này còn issue cũ hơn chưa hiện. Dùng ô tìm để thu hẹp.", designer chốt), testid `inbox-group-partial`. Ghi chú cắt chung `inbox-truncated` của 010 giữ nguyên chữ và chỗ.

### D-5. Làm mới qua nửa đêm (web)
- Hook `useLocalDayTick()` (ở `apps/app/web/src/shared/lib/` vì dùng chung được) hẹn `setTimeout` tới 00:00:00 địa phương kế tiếp (+ vài ms), khi tới thì tăng một bộ đếm để `InboxPage` render lại với `now` mới, rồi hẹn tiếp; huỷ khi unmount. Máy ngủ qua đêm: timer chạy trễ khi máy thức → nhãn đúng lại lúc đó (chấp nhận).
- Không gọi lại server (dữ liệu không đổi theo ngày).

### D-6. Giờ trên dòng
- `IssueRow` nhận cách hiện giờ: trong mục `day` → chỉ `HH:mm` (24 giờ, giờ máy); trong mục `number_match` → `formatTime` như hôm nay. `<time dateTime={ghUpdatedAt}>` giữ; thêm `title` ngày giờ đầy đủ là tuỳ designer.

### D-7. Cấu trúc DOM và truy cập
- Trong `<section aria-label="Danh sách issue">` hiện có: câu "Issue đã tải nội dung, mới cập nhật trước." và `inbox-truncated` giữ chỗ cũ (trên danh sách). Sau đó mỗi mục: phần tử `data-testid="inbox-group"` (`data-kind` = `day` | `number_match`; mục `day` có `data-day="<YYYY-MM-DD theo giờ máy>"`), tiêu đề **`h2`** `data-testid="inbox-group-label"` (dưới `h1` "Inbox" của `TopbarTitle`), rồi `<ul>` có tên = tiêu đề (`aria-labelledby`) chứa các `issue-row` như cũ.
- Tiêu đề nhóm **không chứa chữ "Inbox"** (smoke), không phải nút, không thu gọn được (ngoài phạm vi).
- `data-testid` cuối cùng do designer chốt trước bước e2e; AC dưới đây viết theo tên đề xuất.

## Acceptance criteria
Thời điểm trong AC: `NOW = 2026-12-01T03:00:00Z` (10:00 ngày 01/12 ở `Asia/Ho_Chi_Minh`), trang đặt `page.clock` = `NOW` trừ khi ghi khác, ngữ cảnh trình duyệt `timezoneId = "Asia/Ho_Chi_Minh"` trừ khi ghi khác. Issue mở, đã tải nội dung, cùng project đang xem.

```gherkin
Scenario: AC-1 Inbox nhóm theo ngày của Issue.updatedAt, nhãn Hôm nay / Hôm qua / dd/mm, giữ thứ tự
  Given các issue A (updatedAt 2026-12-01T02:00Z), B (2026-11-30T17:30Z = 00:30 ngày 01/12 giờ VN),
    C (2026-11-30T05:00Z), D (2026-11-29T05:00Z), E (2026-11-29T01:00Z)
  When admin mở Inbox
  Then có 3 nhóm theo thứ tự: "Hôm nay" (A, B), "Hôm qua" (C), "29/11" (D, E)
  And mỗi nhóm có data-kind="day" và data-day lần lượt 2026-12-01, 2026-11-30, 2026-11-29
  And thứ tự mọi issue-row trên trang là A, B, C, D, E (như trước 108)
  And câu "Issue đã tải nội dung, mới cập nhật trước." vẫn hiện
  And không có nhóm nào rỗng, không có nhóm cho ngày không có issue (28/11)

Scenario: AC-2 Nhóm theo múi giờ của máy người xem, không theo server
  Given cùng dữ liệu AC-1 và đồng hồ server (harness) đặt khác NOW (vd 2026-12-05T00:00Z)
  When một ngữ cảnh trình duyệt có timezoneId "UTC" (đồng hồ trang = NOW) mở Inbox
  Then B nằm trong nhóm "Hôm qua" cùng C (30/11 theo UTC), A nằm trong "Hôm nay"
  And ngữ cảnh "Asia/Ho_Chi_Minh" cùng lúc vẫn thấy B trong "Hôm nay" như AC-1
  And nhãn không phụ thuộc đồng hồ server (không có nhóm "Hôm nay" cho 05/12)

Scenario: AC-3 Khác năm thì nhãn có năm (unit)
  Given now = 2026-01-02T03:00Z ở Asia/Ho_Chi_Minh
  Then dayGroupLabel của 2026-01-02 là "Hôm nay", của 2026-01-01 là "Hôm qua", của 2025-12-31 là "31/12/2025",
    của 2025-12-20 là "20/12/2025", của 2026-01-01 khi now = 2026-03-01 là "01/01"
  And lùi một ngày từ 01/03 là 28/02 (năm thường) và từ 01/01 là 31/12 năm trước

Scenario: AC-4 Ranh giới ngày và ngày tương lai (unit)
  Given múi giờ Asia/Ho_Chi_Minh, now = 2026-12-01T03:00Z
  Then 2026-11-30T16:59:59.999Z thuộc 2026-11-30 ("Hôm qua"), 2026-11-30T17:00:00Z thuộc 2026-12-01 ("Hôm nay")
  And một updatedAt ngày 2026-12-02 (đồng hồ máy chậm hơn GitHub) có nhãn "02/12", không phải "Hôm nay"
  And ISO không hợp lệ thuộc nhóm "Không rõ ngày"
  And ở một múi giờ có giờ mùa hè (vd America/New_York, ngày đổi giờ 2026-11-01), "Hôm qua" vẫn là ngày lịch trước đó

Scenario: AC-5 Qua nửa đêm khi Inbox đang mở thì nhãn tự đổi, không tải lại
  Given đồng hồ trang được cài (clock install) ở 2026-12-01T16:58:00Z (23:58 ngày 01/12 giờ VN)
  And issue A (2026-12-01T02:00Z), C (2026-11-30T05:00Z)
  When admin mở Inbox
  Then A ở "Hôm nay", C ở "Hôm qua"
  When đồng hồ trang chạy thêm 3 phút (qua 00:00 ngày 02/12) mà không tải lại trang
  Then A ở "Hôm qua", C ở "30/11" và không có nhóm "Hôm nay"
  And trang không tải lại (cùng document; e2e-writer đánh dấu window trước khi chạy đồng hồ rồi kiểm dấu còn)

Scenario: AC-6 Trần 100: nhóm cuối thiếu thì ghi chú, cắt đúng ranh ngày thì không
  Given 105 issue mở: 60 issue ngày 30/11 (giờ VN) và 45 issue ngày 29/11, updatedAt khác nhau
  When admin mở Inbox
  Then có 100 issue-row, inbox-truncated vẫn chứa "100" và "105"
  And nhóm cuối "29/11" có 40 dòng và có ghi chú inbox-group-partial; nhóm "Hôm qua" không có ghi chú
  Given thay bằng 100 issue ngày 30/11 và 5 issue ngày 29/11
  When admin mở lại Inbox
  Then nhóm duy nhất "Hôm qua" có 100 dòng, không có inbox-group-partial, inbox-truncated vẫn hiện
  And (unit, read model) nextOmittedUpdatedAt = ghUpdatedAt của dòng thứ 101 sau lọc + tìm + sắp; null khi total ≤ 100

Scenario: AC-7 Tìm "số hoặc chữ": dòng khớp số thành nhóm riêng đứng đầu
  Given issue A (acme/web#12, updatedAt 2026-11-30T05:00Z), K (acme/api#12, 2026-11-30T04:00Z),
    M (acme/web#40, title "12月の障害", 2026-12-01T02:00Z)
  When admin tìm "12"
  Then nhóm đầu có data-kind="number_match" gồm A, K; sau đó nhóm "Hôm nay" gồm M
  And thứ tự issue-row là A, K, M (như 010 Q-1)
  And dòng trong nhóm khớp số hiện giờ đầy đủ ("30/11 12:00" theo formatTime), dòng trong nhóm ngày chỉ "HH:mm"
  When admin tìm "#12"
  Then không có nhóm number_match; A, K nằm trong nhóm "Hôm qua"
  And (unit, read model) matchedByNumber = true chỉ với dòng khớp số của dạng "số hoặc chữ"; mọi trường hợp khác false

Scenario: AC-8 Nhóm áp lên danh sách đang hiện theo lọc trạng thái và tìm chữ
  Given issue mở A (Hôm nay), issue đóng C (đóng hôm qua, updatedAt 2026-11-30T05:00Z), issue mở D (29/11)
  When admin mở Inbox (mặc định Mở)
  Then có nhóm "Hôm nay" (A) và "29/11" (D), không có "Hôm qua"
  When chọn "Đóng"
  Then chỉ có nhóm "Hôm qua" (C)
  When chọn "Tất cả" rồi tìm chữ chỉ khớp D
  Then chỉ có nhóm "29/11" (D)
  When tìm từ khoá không khớp gì
  Then hiện inbox-no-results như 010, không có inbox-group nào
  Given không có issue nào
  Then hiện inbox-empty như 010, không có inbox-group nào

Scenario: AC-9 j/k trong panel đi qua ranh nhóm theo thứ tự hiển thị
  Given dữ liệu AC-1
  When admin mở panel issue B (nhóm "Hôm nay", dòng cuối nhóm) rồi nhấn j
  Then panel chuyển sang C (dòng đầu nhóm "Hôm qua")
  When nhấn k
  Then panel về B
  And dòng đang mở có data-panel-current như 027

Scenario: AC-10 Issue có hoạt động mới chuyển sang nhóm Hôm nay mà không tải lại
  Given issue C (updatedAt 2026-11-30T05:00Z) đang ở nhóm "Hôm qua", trang Inbox đang mở
  When GitHub giả đổi C có comment mới, updatedAt 2026-12-01T02:30Z, và poller chạy một vòng
  Then trong 10 giây (cập nhật đẩy 052, không tải lại) C nằm trong nhóm "Hôm nay"
  And nhóm "Hôm qua" biến mất nếu không còn dòng nào

Scenario: AC-11 Dòng trong nhóm ngày chỉ hiện giờ
  Given dữ liệu AC-1
  When admin mở Inbox
  Then dòng D hiện "12:00" (05:00Z giờ VN) trong phần giờ, không có "29/11" trên dòng
  And phần tử time của D có dateTime = "2026-11-29T05:00:00Z" (ISO của GitHub, giữ nguyên)

Scenario: AC-12 Member thấy nhóm như admin
  Given member có board đang xem chứa issue A (Hôm nay) và C (Hôm qua)
  When member mở Inbox
  Then thấy nhóm "Hôm nay" (A) và "Hôm qua" (C), như admin

Scenario: AC-13 Hợp đồng đã khoá của Inbox giữ nguyên
  Then mọi e2e đã khoá của Inbox (008, 010, 011, 013a, 023, 027, 029, 031, 048, 052, 103, smoke) xanh không sửa
  And "Issue đã tải nội dung, mới cập nhật trước." và inbox-truncated giữ chữ và vị trí trên danh sách
  And dòng chưa đọc giữ chấm và nút "Đánh dấu đã đọc" (006b, 103)

Scenario: AC-14 Tiêu đề nhóm là heading, danh sách mang tên nhóm
  Given dữ liệu AC-1
  When admin mở Inbox
  Then có 3 heading cấp 2 "Hôm nay", "Hôm qua", "29/11" (mỗi cái là inbox-group-label)
  And mỗi nhóm có một list có tên truy cập bằng nhãn nhóm (getByRole("list", { name: "Hôm qua" }) chứa đúng C)
  And không heading nào của nhóm chứa chữ "Inbox"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-2 | e2e (2 ngữ cảnh `timezoneId`) | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-3 | unit | `apps/app/web/src/tools/translator/features/inbox/inbox-sections.test.ts` |
| AC-4 | unit (đặt `TZ` cho tiến trình Vitest hoặc ép múi giờ qua tham số hàm, implementer chọn; Cần kiểm chứng) | `apps/app/web/src/tools/translator/features/inbox/inbox-sections.test.ts` |
| AC-5 | e2e (`page.clock.install` + `runFor`; tiền lệ `page.clock.install` ở `e2e/specs/092-worklog-short-day-reminders.spec.ts`) + unit hook (fake timers) | `e2e/specs/108-inbox-day-groups.spec.ts`, `apps/app/web/src/shared/lib/use-local-day-tick.test.ts` (hoặc hàm thuần "ms tới nửa đêm" nếu web chưa có môi trường test hook) |
| AC-6 | e2e + unit read model + unit `groupInboxRows` | `e2e/specs/108-inbox-day-groups.spec.ts`, `apps/app/src/tools/translator/queries/issue-list.test.ts`, `inbox-sections.test.ts` |
| AC-7 | e2e + unit read model | `e2e/specs/108-inbox-day-groups.spec.ts`, `apps/app/src/tools/translator/queries/issue-list.test.ts` |
| AC-8 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-9 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-10 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-11 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-12 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |
| AC-13 | e2e hiện có (không sửa) | `e2e/specs/{008,010,011,013a,023,027,029,031,048,052,103}-*.spec.ts`, `e2e/specs/smoke.spec.ts` |
| AC-14 | e2e | `e2e/specs/108-inbox-day-groups.spec.ts` |

**E2E đã khoá cần re-lock: không có.** 010 và 048 được phép re-lock theo epic nhưng không cần (Phản biện 9). Không chạm 027, 006b, 084, 052.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, draft): **Nhóm ngày Inbox** (`InboxSection` kind `day`, `groupInboxRows`, `localDayKey`, `dayGroupLabel`) — quy tắc **hiển thị** ở web, theo giờ máy người xem; **Nhóm khớp số** (`matchedByNumber`); sửa mục "Inbox" (trình bày theo nhóm ngày) và "Tìm issue" (dòng khớp số có cờ).
- Aggregate / invariant / event thay đổi: không. `Issue.updatedAt` (`ghUpdatedAt`) không đổi nghĩa.
- Port mới hoặc đổi: không. Read model `IssueListQuery` thêm `IssueListRow.matchedByNumber`, `IssueListView.nextOmittedUpdatedAt` (cộng thêm, tương thích) → `docs/domain/bounded-contexts/tracking.md` mục read model Inbox.
- ADR cần viết: không (quy tắc trình bày, không khó đảo ngược). ADR-0024 (lọc và tìm) không đổi.

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-15): https://claude.ai/artifact/F6zG9usYrh1QTb7hzzUTtS — 7 artboard: màn chính (Hôm nay / Hôm qua / dd/mm), theme tối, màn hẹp 390, khác năm (dd/mm/yyyy), tìm "12" (nhóm Khớp số issue), trần 100 (ghi chú nhóm cuối thiếu), rỗng.

**Bố cục.** Phần trên danh sách giữ nguyên: form mở issue (admin), thanh lọc, `<p>` "Issue đã tải nội dung, mới cập nhật trước.", `inbox-truncated` khi bị cắt. Sau đó là các nhóm theo thứ tự `groupInboxRows`, mỗi nhóm là con trực tiếp của `<section aria-label="Danh sách issue">` (`.list`, flex cột, gap `--space-3`).
- Nhóm sau cách nhóm trước thêm `margin-top: var(--space-3)` (`.group + .group`).
- Tiêu đề nhóm: `h2` lớp `t-title-section` (như `worklog-day-label` của 090), `margin: 0`, padding `--space-2` 0 `--space-1`. Không số đếm, không sticky, không thu gọn, không viền riêng; dòng giữ viền `--border-subtle`.
- Ghi chú nhóm cuối thiếu: `t-meta`, `--ink-muted`, padding-top `--space-2`, thụt trái `calc(8px + var(--space-3))` thẳng cột tiêu đề dòng.
- Màn hẹp không đổi riêng cho nhóm; theme tối chỉ thay token; đang tải lại giữ `aria-busy` trên section.

**DOM (mỗi nhóm):**
```html
<div class="group" data-testid="inbox-group" data-kind="day|number_match" data-day="YYYY-MM-DD"> <!-- data-day chỉ ở kind day -->
  <h2 class="groupLabel t-title-section" id="inbox-group-<dayKey>|inbox-group-number-match" data-testid="inbox-group-label">Hôm qua</h2>
  <ul class="rows" aria-labelledby="<id của h2>">…issue-row như cũ…</ul>
  <p class="groupPartial t-meta" role="note" data-testid="inbox-group-partial">…</p> <!-- chỉ ở nhóm ngày cuối khi partial -->
</div>
```
- Vỏ nhóm là `<div>` (không thêm landmark). 111 thêm `data-kind="pinned"`, id `inbox-group-pinned`, cùng kiểu tiêu đề, trên các nhóm ngày.
- `issue-row` giữ nguyên DOM, testid, thứ tự.
- Giờ trên dòng: nhóm ngày `<time dateTime={ghUpdatedAt} title="dd/mm/yyyy HH:mm">HH:mm</time>`; nhóm khớp số `formatTime` như cũ, không `title`. `time` dùng `font-variant-numeric: tabular-nums`.

**Truy cập.** `h2` dưới `h1` "Inbox" của thanh trên; mỗi `ul` có tên truy cập là nhãn nhóm (`getByRole("list", { name: "Hôm qua" })`); tiêu đề và ghi chú không chứa "Inbox"; ghi chú `role="note"`; không thêm control nên Tab và j/k không đổi.

**Testid / thuộc tính:**
| Phần tử | testid / thuộc tính |
|---|---|
| Vỏ nhóm | `inbox-group`, `data-kind` (`day` \| `number_match`), `data-day` (chỉ `day`) |
| Tiêu đề nhóm (h2) | `inbox-group-label`, `id` = `inbox-group-<dayKey>` / `inbox-group-number-match` |
| Ghi chú nhóm cuối thiếu | `inbox-group-partial` |
| Không đổi | `issue-row`, `inbox-truncated`, `inbox-empty`, `inbox-no-results`, `inbox-result-status`, `inbox-search-input`, `inbox-state-*` |

**Copy chính xác:**
| Chỗ | Copy |
|---|---|
| Nhóm ngày = hôm nay | Hôm nay |
| Nhóm ngày = hôm qua | Hôm qua |
| Cùng năm | dd/mm (vd "29/11") |
| Khác năm | dd/mm/yyyy (vd "20/12/2025") |
| ISO không hợp lệ | Không rõ ngày |
| Nhóm khớp số | Khớp số issue |
| Ghi chú nhóm cuối thiếu | Ngày này còn issue chưa hiện vì danh sách dừng ở 100 dòng. Dùng ô tìm để thu hẹp. |
| Giờ dòng nhóm ngày | HH:mm (title: dd/mm/yyyy HH:mm) |
| Giờ dòng nhóm khớp số | như `formatTime` hiện tại |
| Giữ nguyên | "Issue đã tải nội dung, mới cập nhật trước." · "Đang hiện {n} / {total} issue. Dùng ô tìm để thu hẹp." · "Chưa có issue nào." · copy không kết quả của 010 |

Token: không thêm token mới.

## Ngoài phạm vi
- Thu gọn/mở nhóm, nhảy tới ngày, chọn ngày, lọc theo khoảng ngày.
- Nhóm theo ngày trên Backlog (023), Hàng đợi, chuông.
- Đổi thứ tự sắp (vẫn `ghUpdatedAt` giảm dần; khớp số trước khi tìm "số hoặc chữ").
- Đổi trần 100 hay phân trang/tải thêm.
- Tab Liên quan / Tất cả (107), khối "Đã ghim" (111): chỉ chuẩn bị chỗ ghép.
- Chọn múi giờ trong app (luôn theo trình duyệt).

## Câu hỏi mở
(Campaign uỷ toàn bộ: orchestrator chọn mặc định nếu epic không chặn; không câu nào chặn bởi epic.)
1. [ ] **Nhóm "Khớp số issue" khi tìm "số hoặc chữ"** (D-3). Mặc định: **có**, nhóm riêng đứng đầu, server thêm `matchedByNumber`. Lý do: giữ thứ tự đã khoá ở 010 Q-1 mà không có hai nhóm trùng ngày; không nhân đôi luật tìm ở web. Phương án khác: tắt nhóm ngày khi đang tìm (đơn giản hơn nhưng mất nhóm đúng lúc tra "hôm qua có gì" bằng từ khoá).
2. [ ] **Khác năm hiện "dd/mm/yyyy"** (D-2). Mặc định: **có**. Lý do: 050 chỉ ghi "dd/mm" nhưng Inbox có issue cũ hơn một năm (lọc Đóng/Tất cả), "20/12" của năm trước sẽ nhập nhằng; nhất quán với `formatTime` (khác năm có năm). Không trái epic (epic không nói về năm).
3. [ ] **Dòng trong nhóm ngày chỉ hiện `HH:mm`** (D-6). Mặc định: **có**. Lý do: ngày đã ở tiêu đề; đổi copy nhỏ trên màn đã duyệt nhưng không e2e nào khoá; phù hợp mục tiêu "tra theo ngày". Phương án giữ: giữ `formatTime` như cũ.
4. [ ] **Ghi chú "nhóm cuối thiếu" chỉ khi thật sự thiếu** (D-4, server trả `nextOmittedUpdatedAt`). Mặc định: **có**. Lý do: tránh báo sai khi cắt đúng ranh ngày; chi phí một trường. Phương án rẻ hơn: luôn ghi chú khi `total > 100`.
5. [ ] **Tự làm mới qua nửa đêm** (D-5). Mặc định: **có** (timer tới nửa đêm địa phương, không gọi server). Lý do: tab Inbox trên máy server thường để mở qua đêm; "Hôm nay" sai cả buổi sáng là đúng loại lỗi 050 muốn tránh.
6. [ ] **Ngày tương lai (đồng hồ máy chậm hơn GitHub) hiện "dd/mm"**, không gộp vào "Hôm nay" (D-2). Mặc định: **có**. Lý do: không nói sai ngày; hiếm.
7. [ ] **Bỏ bước design?** Mặc định: **không bỏ** (Cần UI có: tiêu đề nhóm, ghi chú, giờ dòng là phần nhìn thấy mới; cần chốt chữ và testid trước e2e).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit. Không có bước domain/application/infrastructure: không đổi domain, port, migration.)
1. **Read model** `apps/app/src/tools/translator/queries/issue-list.ts`: `IssueListRow.matchedByNumber` (từ `byNumber` của candidate), `IssueListView.nextOmittedUpdatedAt` (`filtered[INBOX_LIMIT]?.issue.ghUpdatedAt ?? null`); unit trong `issue-list.test.ts` (AC-6 phần server, AC-7 phần server: "12" → A, K true, M false; "#12" → false; không tìm → false; total ≤ 100 → null). Kiểm: `pnpm test apps/app/src/tools/translator/queries/issue-list.test.ts`.
2. **HTTP**: `GET /api/issues` trả nguyên `IssueListView` (không đổi route); nếu có test route/DTO thì thêm hai trường. Web `features/inbox/api.ts`: thêm hai trường vào `IssueRowDto`, `IssueListDto`. Kiểm: `pnpm typecheck`.
3. **Web thuần** `features/inbox/inbox-sections.ts`: `localDayKey`, `dayGroupLabel`, `groupInboxRows`, `flattenSections`; unit `inbox-sections.test.ts` (AC-3, AC-4, AC-6 phần nhóm, AC-7 phần nhóm). Kiểm: `pnpm test apps/app/web/src/tools/translator/features/inbox/inbox-sections.test.ts`.
4. **Hook nửa đêm** `shared/lib/use-local-day-tick.ts` (+ hàm thuần `msUntilNextLocalMidnight(now)` có unit). Kiểm: unit.
5. **UI**: `InboxPage` dựng mục bằng `groupInboxRows(data.issues, now, …)` với `now` lấy theo `useLocalDayTick`; render từng mục (h2, `ul aria-labelledby`, `IssueRow`), ghi chú `inbox-group-partial`; `IssuePanel sequence` = `inboxSequence(flattenSections(sections))`; `IssueRow` nhận cách hiện giờ (D-6); CSS module theo design, token `tokens.json`. Kiểm: `pnpm e2e e2e/specs/108-inbox-day-groups.spec.ts` rồi toàn bộ e2e Inbox (AC-13).
6. **Docs**: hướng dẫn translator (`docs/product/tools/translator/README.md`, dòng màn `/` thêm "nhóm theo ngày (108)", spec + e2e 108), UL và `tracking.md` bỏ "draft" của mục 108, roadmap 108 ✅. Kiểm: `pnpm test` (kiểm đường dẫn docs).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | Analyst: spec draft, 14 AC (10 e2e mới, 2 unit thuần, 2 e2e+unit; AC-13 = e2e đã khoá giữ xanh), Cần UI có, 7 câu hỏi mở có mặc định. Không đổi domain/port/migration, không ADR; read model thêm `matchedByNumber`, `nextOmittedUpdatedAt`. Không re-lock e2e đã khoá (010, 048 được phép nhưng không cần). UL, `tracking.md` cập nhật dạng draft. Phủ đủ dòng 050 cũ ("Hôm nay / Hôm qua / dd/mm", giờ máy người xem) |
| 1 Phân tích + GATE 1 | 2026-12-15 | Analyst: 14 AC, Cần UI có, gộp 050 (user nhắc giữ 050 trong scope). Orchestrator duyệt theo quyền uỷ: mặc định 7 câu hỏi mở (nhóm "khớp số" đứng đầu; khác năm dd/mm/yyyy; dòng chỉ HH:mm; ghi chú nhóm cuối thiếu chỉ khi thật thiếu; tự đổi nhãn qua nửa đêm; ngày tương lai hiện dd/mm; có bước design). Không re-lock |
| 2 Design + GATE 2 | 2026-12-15 | Canvas https://claude.ai/artifact/F6zG9usYrh1QTb7hzzUTtS. Orchestrator duyệt theo quyền uỷ: nhận 8 chỗ làm rõ (h2 `t-title-section`; không số đếm/sticky/thu gọn; `title` trên giờ dòng; id h2; vỏ `div`; chốt chữ ghi chú nhóm cuối và "Khớp số issue"; tabular-nums). Không đổi AC, không re-lock |
| 3 E2E + GATE 3 | 2026-12-15 | `e2e/specs/108-inbox-day-groups.spec.ts` (13 test: AC-1, 2, 5, 6×2, 7, 8×2, 9, 10, 11, 12, 14; AC-3/4 unit, AC-13 bằng e2e đã khoá). Không thêm harness. Múi giờ trình duyệt Asia/Ho_Chi_Minh (AC-2 thêm UTC); "hôm nay" theo `page.clock`. AC-11 khoá thêm `title="29/11/2026 12:00"` (từ bảng copy UI đã duyệt). Orchestrator duyệt + lock theo quyền uỷ |
| 4 Implement pass 1 | 2026-12-15 | Read model + HTTP: `IssueListRow.matchedByNumber` (= `byNumber` của candidate), `IssueListView.nextOmittedUpdatedAt` (`filtered[INBOX_LIMIT]?.issue.ghUpdatedAt ?? null`, cả nhánh không có project); DTO web `api.ts` thêm hai trường; `app.test.ts` cập nhật hình JSON `/api/issues`. Unit `issue-list.test.ts` +3 (AC-6, AC-7 phần server). `pnpm typecheck && pnpm test` xanh (6280) |
| 4 Implement pass 2 | 2026-12-15 | Web thuần: `features/inbox/inbox-sections.ts` (`localDayKey`, `dayGroupLabel`, `groupInboxRows`, `flattenSections`, `inboxSectionHeadingIds` (trùng id thêm `-2`), `inboxRowTime`, copy "Khớp số issue" + ghi chú nhóm cuối); `shared/lib/format-time.ts` thêm `formatClockTime`, `formatDateTime`; `shared/lib/local-day-tick.ts` (`msUntilNextLocalMidnight`, `startLocalDayTicks`: chỉ báo khi ngày thật sự đổi, tự hẹn lại) + hook `use-local-day-tick.ts`. Unit: `inbox-sections.test.ts` 24 (AC-3, AC-4 qua `process.env.TZ` gồm America/New_York, AC-6/AC-7 phần nhóm), `local-day-tick.test.ts` 5 (fake timers), `format-time.test.ts` +3. Xanh (6312) |
| 4 Implement pass 3 | 2026-12-15 | UI: `InboxGroup` (+ module CSS: `.group + .group`, h2 `t-title-section`, `ul aria-labelledby`, ghi chú `role="note"` thụt `calc(8px + var(--space-3))`); `InboxPage` tính mục bằng `groupInboxRows` với `now = new Date()` mỗi lần render, `useLocalDayTick()` render lại lúc nửa đêm, panel `sequence = inboxSequence(flattenSections(sections))`; `IssueRow` nhận `time { text, title }` thay `now`, `time` tabular-nums; bỏ `.rows` thừa của `InboxPage.module.css`. Giữ câu giới thiệu, `inbox-truncated`, một heading "Inbox". Không chạy được Playwright: đã đối chiếu từng bước e2e 108 (testid, `data-kind`/`data-day`, copy, tên truy cập, `title`, nửa đêm) với code; `vite build` xanh. Xanh (6312) |
| 4 Implement pass 4 | 2026-12-15 | Docs: UL ("Inbox", "Nhóm ngày Inbox" thêm `useLocalDayTick`, "Tìm issue") và `tracking.md` bỏ dấu draft của 108; hướng dẫn translator (dòng `/`: nhóm ngày, file, spec + e2e 108); `apps/app/web/CLAUDE.md` mục `shared/lib`. Roadmap ✅ để orchestrator đánh khi done. `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh |
| 6 Verify lần 1 | 2026-12-15 | CI trên 098deff: 12/13 e2e 108 xanh, 563 passed. AC-7 đỏ vì lỗi viết test: router mã hoá chuỗi trông như số thành `q=%2212%22`, test chờ `/q=12/`. Orchestrator sửa đúng dòng đó thành `/q=/` (như 010) và lock lại spec 108 của chính story này; hành vi không đổi |
| 5 Review | 2026-12-15 | APPROVE, 0 blocker, 0 should-fix, 4 nit. Sửa nit 1 (`startLocalDayTicks` nhận lúc render, đã sang ngày thì báo ngay; thêm unit) và nit 3 (bỏ `?? null` thừa). Nit 2 (máy ngủ: D-5 đã chấp nhận, `refetchOnWindowFocus` render lại) và nit 4 (4 bước gộp 1 commit) chấp nhận |
| 6 Verify lần 2 | 2026-12-15 | CI trên 75bc337 xanh: 564 e2e passed, 0 flaky; unit 6313 |
| 7 Đóng | 2026-12-15 | Spec done, roadmap ✅ (108 và 050), campaign ✅ |
