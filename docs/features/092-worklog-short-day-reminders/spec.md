# 092 — Nhắc log work: badge ngày thiếu, tiêu đề tab, banner theo giờ, Web Notification

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: cửa sổ đếm ngày thiếu, bản đếm ngày thiếu theo người trong bộ nhớ server, giờ nhắc theo người, mốc nhắc đã tới; **một migration mới** cho giờ nhắc). Dùng lại `ReadMyWorklogs.range`, `baseStatusOf`/`dayStatusOf`, `DayOffRepository` của 090–091 **không đổi hành vi**. Kernel: dùng port `ChangeSignals` có sẵn (052), thêm một chủ đề của tool. Web: badge trên mục sidebar có sẵn, một điểm mở rộng mới của shell (`ToolDefinition.banner`, ADR-0017 "Bổ sung 092"), một khối "Nhắc log work" trên trang Kết nối Jira. Không đổi Identity & Access, kernel bí mật, translator, `packages/*`, port `JiraGateway`
- Cần UI: **có**: badge trên mục "Worklog theo ngày" (`nav-worklog-day`, **không thêm mục nav**), banner trong trang ở mọi trang của app, tiêu đề tab, khối "Nhắc log work" (giờ nhắc + bật thông báo trình duyệt) trên `/worklog-assistant`. Mục UI để trống chờ designer (yêu cầu ở D-12)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 092 (M1, cỡ M, phụ thuộc 091: "Nhắc: badge trên mục sidebar của tool đếm số ngày thiếu (từ ngày kết nối Jira, không lùi quá tháng trước — GATE 3); khi có ngày thiếu, tiêu đề tab nhấp nháy (vd "(2) Thiếu log"); banner trong trang tới giờ mỗi người tự đặt (nhiều mốc, vd 17:30 và 09:00); Web Notification chỉ tự bật khi origin an toàn (admin qua `localhost`), không xin quyền trên HTTP. Cập nhật qua SSE (052) nếu có, không thì poll chậm"), Nhật ký quyết định (GATE 3 mục 1: "badge đếm ngày thiếu từ ngày người dùng kết nối Jira, không lùi quá tháng trước (tháng hiện tại + tháng trước); lịch vẫn xem được mọi tháng"), bảng "Phụ thuộc ngoài tool" (052: "Badge cập nhật không cần tải lại (không bắt buộc: thiếu thì poll chậm)"), "Xong khi" M1 ("badge, tiêu đề tab và banner hiện đúng"), "Cổng dùng thật 1" ("người dùng có mở tab đủ để thấy nhắc không (R9)"), "Đường cắt" ("Banner theo giờ + Web Notification trong 092 → Chỉ badge + tiêu đề tab"), checklist MVP ("badge, tiêu đề tab, banner hoạt động trên HTTP LAN; Web Notification chỉ khi origin an toàn"), "Sau MVP" (kênh nhắc ngoài email/Teams). Spec 090 (đọc worklog, không cache, giới hạn đọc), spec 091 (luật ngày thiếu, ngày nghỉ, mỗi kỳ một lần đọc, Câu hỏi 15 "092 đếm ngày thiếu trên hai tháng"), ADR-0044 "Bổ sung 090", "Bổ sung 091", ADR-0037/spec 052 (luồng đẩy chỉ mang tên chủ đề, poll dự phòng).

## User story
Là một người dùng được cấp Worklog Assistant đã kết nối Jira bằng PAT (member hoặc admin), tôi muốn thấy ngay trên sidebar và trên tiêu đề tab có bao nhiêu ngày làm việc tôi còn log thiếu (tính từ ngày tôi kết nối Jira, không lùi quá tháng trước), và được nhắc bằng banner trong trang (cùng thông báo trình duyệt khi app chạy ở địa chỉ an toàn) vào những giờ tôi tự đặt, để không quên log work mà không phải tự mở lịch mỗi ngày.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`)
- **091 đã có (không đổi hành vi ở 092):** domain `worklog-calendar.ts` (`vnWeekdayOf`, `isWorkday`, `baseStatusOf`, `dayStatusOf`, `SHORT_DAY_THRESHOLD_SECONDS = 25200`, `monthOf`), `day-off.ts`; `DayOffRepository.listBetween(userId, from, to)`; `ReadWorklogCalendar` (một `ReadMyWorklogs.range` mỗi kỳ); route `GET /calendar`, `PUT`/`DELETE /days-off/:date` (`self`, `bodyOptional`). Web vá cache lịch sau khi bấm Nghỉ, không đọc lại Jira.
- **090:** `ReadMyWorklogs.range(userId, from, to, { signal })` 1–31 ngày, ≤ hôm nay; một `listWorklogs` (1 search ≤ 50 ticket + worklog từng ticket ≤ 5 trang, tuần tự, 10 giây/request, hạn tổng 30 giây; trần 251 request); không cache, không kết quả một phần; 401 → `reportUnauthorized`; mỗi lần gọi Jira một dòng `[jira] WORKLOG_READ`.
- **Kết nối Jira (089):** `JiraCredentials.forUser(userId)` trả `{ userId, baseUrl, token, link: { jiraKey, jiraName }, patRef }` hoặc `jira_url_not_set` / `not_connected` / `needs_reentry`. `StoredJiraLink.linkedAt` (ISO UTC, lần liên kết đầu; giữ khi thay PAT; chỉ đổi khi admin gỡ liên kết rồi người dùng lưu lại) có trong repository nhưng **chưa** có trong credential.
- **Luồng đẩy 052:** `ChangeSignals.signal(topics, { userId }?)` (kernel port, đồng bộ, không I/O); `PushHub.registerTopics` ở `composition-root.ts` (`createPushHub`); chủ đề phải có tiền tố `<tool>.` thì `topicsOf(tool)` mới gom: route `self` 2xx của tool T phát mọi chủ đề của T **tới kết nối của chính người gọi**, route `write` 2xx phát tới mọi người nhận. Worklog Assistant **chưa** có chủ đề nào. Web: `TOPIC_QUERY_KEYS` (`shared/api/change-feed/topics.ts`) ánh xạ chủ đề → query key; lần mở luồng, mất luồng rồi có lại → tải lại **mọi query đang bật** (vì vậy trang ngày/lịch dùng query tắt + `refetch`). `usePolledQuery`: poll dự phòng 60 giây khi luồng mở, 30 giây khi mất, dừng khi tab ẩn.
- **Shell web:** `ToolNavItem.useBadge?: () => NavBadge | null` đã có (translator dùng cho Hàng đợi, Tình trạng): `NavBadge { count?, description, tone?, testId? }`; Sidebar vẽ `span[data-testid=<badge.testId ?? "<item.testId>-alert">]` **bên trong** link, chữ mô tả ở `span.sr-only` ngoài link. `AppShell` = `Sidebar` + `Outlet`, chưa có chỗ cho banner hay hiệu ứng toàn trang. Không chỗ nào đặt `document.title` (tiêu đề tĩnh của `index.html`: "GH Issue Translator"). Không chỗ nào dùng Web Notification.
- **e2e đã khoá chạm phần này:**
  - Danh sách testid nav bằng `toEqual`, chọn bằng `li[data-tool="worklog-assistant"] [data-testid^="nav-worklog-"]`: `088-worklog-tool-shell.spec.ts` dòng 139–141 (admin, chưa kết nối), `090-my-worklogs-by-day.spec.ts` dòng 926 (admin) và 944 (mai), `091-worklog-calendar-days-off.spec.ts` dòng 484–491 (mai **đã kết nối, có ngày thiếu**). Badge mang testid mặc định `nav-worklog-day-alert` sẽ lọt vào bộ chọn và làm đỏ 091 (và 090/088 nếu khi đó có badge).
  - Đếm chính xác số lần đọc Jira (`harness.jiraWorklogReads()`, `worklogReads`): nhiều test của 090 và 091 (vd 091 AC-1, AC-3, AC-6, AC-12; 090 AC-6). Bất kỳ lần đọc Jira tự động nào khi mở trang (để đếm badge) sẽ làm sai các con số này.
  - `049-sticky-shell-sidebar.spec.ts`: sidebar admin ở 720px cao < 450px; header dính khi cuộn. Không spec khoá nào đọc `document.title`.
  - `089` `captureApi` kiểm mọi response `/api/worklog-assistant/*` mà trang nhận không chứa bí mật (endpoint mới cũng phải sạch).
- **Harness:** `/__test__/reset` xoá mọi bảng (`clearAllTables`); `FakeJiraGateway` đếm `worklogReads` mọi token; `POST /__test__/clock`. Migration cuối: `0021-worklog-day-off.sql`.
- **GZ3 vẫn chưa đo** trên Jira công ty (090 Câu hỏi 16, 091 Câu hỏi 15).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 092; dùng lại luật ngày thiếu và ngày nghỉ của 091. 092 không đổi lịch hay trang ngày (chỉ thêm việc làm tươi badge sau khi bấm Nghỉ).
2. **Rủi ro chính: chi phí đọc Jira.** Đếm ngày thiếu "từ ngày kết nối, không lùi quá tháng trước" cần tổng giờ của tới ~41 ngày làm việc trong ~61 ngày lịch: **hai** lần `ReadMyWorklogs.range` (mỗi lần ≤ 31 ngày; tối đa 2 × 251 request, 2 × 30 giây). Badge nằm trên **mọi trang**, ở **mọi tab**, và luồng 052 tải lại mọi query đang bật mỗi lần nối lại. Nếu mỗi tab tự đọc Jira (vd một `GET` đọc thẳng Jira, poll 60 giây), chi phí nhân với số tab × số lần tải × số lần nối lại: không chấp nhận được với Jira công ty. Phương án đơn giản và an toàn nhất: **server giữ một bản đếm theo người trong bộ nhớ**, chỉ đọc Jira khi có tab hỏi mà bản đếm đã cũ (≥ 30 phút, sang ngày mới, hoặc PAT đổi), **một lần đọc chung cho mọi tab** (không chạy song song hai lần cho cùng người), đọc ở nền và báo xong qua 052; tab chỉ đọc bộ nhớ (D-3, ADR-0044 "Bổ sung 092"). Chi phí: tối đa 2 lần đọc Jira mỗi người mỗi 30 phút **khi có ít nhất một tab mở**, không phụ thuộc số tab; không đọc khi không ai mở app, không đọc theo lịch nền.
3. **Đây là cache, trái nguyên tắc "không cache" của 090/091?** Chỉ là bản đếm cho lời nhắc (tổng giây theo ngày, không worklog từng dòng), không bao giờ dùng cho trang ngày hay lịch (hai trang đó vẫn đọc Jira mỗi lần). Để badge không lệch với trang người dùng vừa làm mới: mỗi lần đọc thành công của trang ngày/lịch **vá** tổng các ngày đó vào bản đếm (không đọc thêm Jira) (D-4). Ngày nghỉ luôn lấy mới từ DB mỗi lần hỏi, nên bấm Nghỉ cập nhật badge ngay. Độ trễ tối đa khi log tay trên Jira mà không mở trang nào của tool: 30 phút.
4. **Không làm đỏ e2e đã khoá (không re-lock):** (a) testid badge **không** bắt đầu bằng `nav-worklog-` (đề xuất `worklog-short-days-badge`); (b) trong nhánh fake, **tự đếm tắt mặc định**, e2e 092 bật bằng một route harness (như `refuse` của 052), nên mọi con số `worklogReads` của 090/091 giữ nguyên; (c) không có giờ nhắc mặc định, nên không banner nào xuất hiện trong spec cũ; (d) banner và hiệu ứng không thêm phần tử DOM nào khi không hiện (049). Câu hỏi 12.
5. **Tháng quá lớn (091: `too_many_issues` → "Xem theo tuần").** Badge không có đường thoát tương đương mà không thêm nhiều lần đọc. Mặc định: một trong hai lần đọc lỗi → **không badge** (không đếm một phần), thử lại sau 30 phút; dòng log mới cho thấy tình trạng (Câu hỏi 5, 13). Người log rất nhiều ticket có thể không bao giờ có badge: ghi rủi ro, đo sau deploy (Câu hỏi 15).
6. **"Ngày kết nối Jira" là ngày nào.** Có hai mốc: `linkedAt` (lần liên kết định danh đầu; giữ khi thay PAT) và thời điểm lưu PAT gần nhất. Mặc định `linkedAt`: thay PAT không làm "quên" ngày thiếu cũ; admin gỡ liên kết rồi người dùng kết nối lại thì đếm lại từ đầu (Câu hỏi 4).
7. **Banner "tới giờ" không nên dựa vào đồng hồ trình duyệt** (máy có thể khác múi giờ; e2e chạy trình duyệt ở `America/Los_Angeles`). Server tính "mốc nhắc đã tới" theo giờ VN của `Clock`; tab hỏi định kỳ 60 giây (kể cả khi ẩn, để thông báo trình duyệt kịp giờ); endpoint chỉ đọc bộ nhớ nên rẻ (D-6, D-8).
8. **Tiêu đề tab nhấp nháy là chuyển động liên tục** (a11y, gây khó chịu khi đang nhìn trang). Mặc định chỉ nhấp nháy khi tab **ẩn**; khi tab hiện, tiêu đề tĩnh "(N) <tiêu đề gốc>" (Câu hỏi 7). Trình duyệt hãm hẹn giờ ở tab ẩn (có thể còn ~1 lần/phút): chấp nhận.
9. **Web Notification:** trang chỉ chạy được trên origin an toàn (`isSecureContext`: `https:` hoặc `localhost`); member vào qua HTTP LAN không có. Trình duyệt chặn/hạ cấp lời xin quyền không có thao tác người dùng, nên xin quyền **chỉ khi bấm nút**; "tự bật" = đã được cấp quyền thì tự dùng (Câu hỏi 10). Hành vi của Chromium headless với quyền thông báo trong e2e: **cần kiểm chứng** ở bước e2e (gợi ý ở D-11).
10. **Cỡ: vượt M.** Server (domain cửa sổ/đếm/mốc nhắc, bản đếm trong bộ nhớ có hạn + một lần đọc chung + vá, migration giờ nhắc, 2 route, chủ đề 052, công tắc harness) và web (badge, điểm mở rộng shell, banner, tiêu đề, thông báo, khối giờ nhắc). Mặc định giữ **một story, implement hai lượt**; đường cắt định sẵn **092b** = giờ nhắc + banner + Web Notification (đúng đường cắt roadmap) nếu lượt một vượt ~1 ngày (Câu hỏi 14). Không cắt: badge, tiêu đề tab, bản đếm phía server, không đếm một phần.
11. **Dòng log mới** `[jira] REMINDER_COUNT`: không có nó thì không phân biệt được lần đọc của badge với lần đọc của trang trong `WORKLOG_READ` (cần cho đo GZ3). Không ghi số ngày thiếu (dữ liệu hiệu suất cá nhân, admin đọc được log) (Câu hỏi 13).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Cửa sổ đếm ngày thiếu (domain Worklog, hàm thuần, file `domain/short-day-reminder.ts`)
- `shortDayWindowOf(linkedDate, today)`: `from = max(linkedDate, ngày 1 của tháng trước tháng của today)`, `to = today − 1 ngày`; `from > to` → `null` (không có ngày nào để đếm, không đọc Jira). `linkedDate = vnDateOf(linkedAt)` (ngày VN của lần liên kết đầu, Câu hỏi 4). Hôm nay không bao giờ trong cửa sổ (091: hôm nay không tính thiếu). Ví dụ: hôm nay 11/12/2026, liên kết 15/09/2026 → `[2026-11-01, 2026-12-10]`; liên kết 03/12/2026 → `[2026-12-03, 2026-12-10]`; hôm nay 01/12/2026 → `[2026-11-01, 2026-11-30]`; liên kết hôm nay → `null`.
- `windowChunksOf(window)`: tách theo tháng thành tối đa **hai** khoảng liên tiếp, mỗi khoảng ≤ 31 ngày (phần tháng trước, phần tháng này), theo thứ tự thời gian. Mỗi khoảng = một `ReadMyWorklogs.range`.
- `shortDayCountOf(window, today, dayTotals, daysOff)` = số ngày `d` trong cửa sổ có `dayStatusOf(baseStatusOf(d, today, totalSeconds(d)), daysOff.has(d)) === "short"` (dùng nguyên luật 091; T7/CN, ngày nghỉ không bao giờ đếm). `dayTotals` thiếu một ngày trong cửa sổ là lỗi lập trình (không đếm một phần).

### D-2. Giờ nhắc theo người, mốc nhắc đã tới (domain, file `domain/reminder-time.ts`)
- `ReminderTime` = chuỗi `HH:mm` 24 giờ, giờ VN, `00:00`–`23:59`, phút chẵn (không giây). `parseReminderTime`.
- `reminderTimesOf(raw: unknown[])`: mỗi phần tử qua `parseReminderTime`; trùng → `duplicate_time`; > `MAX_REMINDER_TIMES = 5` → `too_many_times`; sai dạng → `invalid_time` (kèm vị trí); hợp lệ → danh sách **sắp tăng dần**. Danh sách rỗng hợp lệ (tắt banner).
- `dueReminderOf(times, now)` = mốc lớn nhất `t` với `vnDayStart(today) + t ≤ now` (giờ VN của `Clock`), trả `{ time, at }` (`at` ISO UTC của mốc hôm nay), hoặc `null` khi chưa tới mốc nào hôm nay / không có giờ nhắc. Sang 00:00 VN thì về `null` cho tới mốc đầu của ngày mới.
- **Không có giờ mặc định** (Câu hỏi 8): người chưa đặt thì không banner, không thông báo.

### D-3. Bản đếm ngày thiếu theo người (application Worklog, `application/short-day-tracker.ts`)
- `ShortDayTracker` giữ trong **bộ nhớ tiến trình** một bản đếm cho mỗi người: `{ today, patRef, window, readAt, totals: Map<VnDate, number> }` (chỉ tổng giây theo ngày; không worklog, khoá ticket, summary) hoặc `{ today, patRef, window, readAt, failure: JiraReadFailureKind }`. Mất khi app khởi động lại (đọc lại khi có tab hỏi).
- **Còn tươi** khi cùng `today` (ngày VN của `Clock`), cùng `patRef` của credential hiện tại, cùng `window.from` (liên kết không đổi) và `now − readAt` trong `[0, SHORT_DAY_COUNT_TTL_MS = 30 phút)` (Câu hỏi 2). Lỗi đọc cũng giữ 30 phút trước khi thử lại (không dội Jira).
- `statusOf(userId)` (đồng bộ với DB, không chờ Jira):
  1. `JiraCredentials.forUser` → `jira_url_not_set` / `not_connected` / `needs_reentry` → trả trạng thái đó, không đọc Jira, không giữ bản đếm cũ.
  2. Cửa sổ `null` → `ok`, `count = 0`, không đọc Jira; lần đầu (chưa có bản đếm còn tươi) vẫn chạy một lần làm mới ở nền không gọi Jira, ghi bản đếm rỗng và dòng `REMINDER_COUNT result=empty reads=0` (khớp AC-2 và D-9; sửa ở GATE 3).
  3. Bản đếm còn tươi → `ok` với `count = shortDayCountOf(…, DayOffRepository.listBetween(window) đọc mới)` hoặc `error { kind }`.
  4. Không còn tươi (hoặc chưa có): nếu **tự đếm bật** và người này chưa có lần làm mới nào đang chạy → bắt đầu một lần làm mới ở nền (D-3a). Trả bản đếm cũ (nếu có, cùng `patRef`) kèm `refreshing: true`, không thì `counting`.
- **D-3a. Làm mới:** một lần chạy cho mỗi người tại một thời điểm (các tab hỏi cùng lúc dùng chung); đọc tuần tự từng khoảng của `windowChunksOf` bằng `ReadMyWorklogs.range` (hạn 30 giây mỗi khoảng do 090 đặt; không gắn `signal` của request nào); khoảng nào lỗi → dừng, bản đếm `failure` (không giữ tổng của khoảng đã đọc). `unauthorized` đã được `ReadMyWorklogs` báo `reportUnauthorized` → lần hỏi sau thành `needs_reentry`. Xong (thành công hay lỗi) → `ChangeSignals.signal(["worklog-assistant.reminder"], { userId })` và một dòng `[jira] REMINDER_COUNT` (D-9). Không chặn tắt app (không giữ tiến trình sống; lỗi bất ngờ → `failure: unreachable/network`, không ném ra ngoài).
- **Công tắc tự đếm** (`autoRefresh: () => boolean`, nhận ở constructor): nhánh thật luôn `true`; nhánh fake do harness điều khiển, **mặc định `false` sau `/reset`** (Câu hỏi 12). Khi tắt: không bao giờ tự đọc Jira; `statusOf` trả bản đếm còn tươi nếu có, không thì `counting`.

### D-4. Vá bản đếm từ lần đọc của trang ngày và lịch
- `ReadMyWorklogs` nhận thêm phụ thuộc tuỳ chọn `onDayTotals?(credential, today, days: { date, totalSeconds }[])`, gọi sau mỗi lần đọc **thành công** (cả `day` lẫn `range`, gồm lần đọc của chính tracker). Composition root nối vào `ShortDayTracker.record`.
- `record`: chỉ khi có bản đếm thành công cùng `today`, cùng `patRef` của credential; ghi đè tổng của những ngày nằm trong cửa sổ; không đổi `readAt` (không kéo dài hạn 30 phút); có ngày thay đổi → `signal(["worklog-assistant.reminder"], { userId })`. Không có bản đếm phù hợp → bỏ qua (không tạo bản đếm một phần). Không gọi Jira.
- Lần vá đến trong lúc một lần làm mới đang chạy có thể bị kết quả làm mới ghi đè (chênh tối đa một hạn 30 phút): chấp nhận.

### D-5. Use case (application Worklog)
- **`ReadWorklogReminder.read(userId)`** (`application/worklog-reminder.ts`): `today`, `now` từ `Clock`; `times` = `ReminderTimeRepository.listOf(userId)`; `due = dueReminderOf(times, now)`; `shortDays = ShortDayTracker.statusOf(userId)`. Không ghi gì (ngoài việc có thể khởi động làm mới ở nền). Không bao giờ chờ Jira.
- **`SetReminderTimes.set(userId, raw)`**: `reminderTimesOf` → lỗi có mã; hợp lệ → thay **toàn bộ** danh sách của chính `userId` trong một transaction. Trả `{ times }`.
- Port `ReminderTimeRepository` (application Worklog): `listOf(userId): ReminderTime[]` (tăng dần), `replace(userId, times, at)`. Cài duy nhất bởi `SqliteReminderTimeRepository`. Bảng mới `worklog_reminder_time (user_id INTEGER CHECK (user_id > 0), time TEXT, created_at TEXT, PRIMARY KEY (user_id, time)) STRICT, WITHOUT ROWID`, migration kế tiếp (dự kiến `0022-worklog-reminder-time.sql`); không khoá ngoại sang `user_account` (như 0020, 0021). Giờ nhắc không cần kết nối Jira; gỡ liên kết hay xoá PAT không xoá giờ nhắc.
- `JiraCredentials.forUser` thêm `link.linkedAt` (đã có trong repository; không đổi luật nào của 089).

### D-6. HTTP (`/api/worklog-assistant/*`, qua `createApiRouter`, `Cache-Control: no-store`)
| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /reminder` | `read` | không query (khoá nào cũng → `400 invalid_input`) | `200 WorklogReminderDto` |
| `PUT /reminder/times` | `self` | `{ times: string[] }` strict (khoá lạ, `userId`… → `400 invalid_input`) | `200 { times }` · `400 { error: "invalid_time", index }` · `400 { error: "duplicate_time" }` · `400 { error: "too_many_times", max: 5 }` |

```ts
type WorklogReminderDto = {
  today: string;                 // YYYY-MM-DD giờ VN của server
  now: string;                   // ISO UTC của server lúc trả lời
  times: string[];               // giờ nhắc của chính người dùng, HH:mm tăng dần
  due: { time: string; at: string } | null;   // mốc nhắc đã tới gần nhất hôm nay
  shortDays:
    | { state: "ok"; count: number; from: string | null; to: string | null; readAt: string | null; refreshing: boolean }
    | { state: "counting" }
    | { state: "error"; kind: JiraReadFailureDto["kind"]; refreshing: boolean }
    | { state: "unset" | "not_connected" | "needs_reentry" };
};
```
- `from`/`to` = cửa sổ đếm (`null` khi cửa sổ rỗng, khi đó `readAt` cũng `null`). Không có danh sách ngày, worklog, khoá ticket, link hay địa chỉ Jira, token, `jiraKey`/`jiraName`/`displayName`.
- `PUT /reminder/times` là route `self` của tool → luồng 052 tự phát chủ đề `worklog-assistant.reminder` tới các tab của chính người đó (tab khác cập nhật giờ nhắc). `PUT`/`DELETE /days-off/:date` (091, `self`) cũng vậy → badge mọi tab của người đó cập nhật.
- Không đổi route nào của 088–091.

### D-7. Luồng đẩy (052)
- Đăng ký chủ đề `worklog-assistant.reminder`, người nhận `{ kind: "tool", tool: "worklog-assistant" }` (ở `createPushHub`; tiền tố đúng tool id để `topicsOf` gom). Phát có đích `{ userId }` từ tracker (D-3a, D-4); phát tự động sau route `self`/`write` 2xx của tool.
- Web: `TOPIC_QUERY_KEYS["worklog-assistant.reminder"] = [["worklog-assistant", "reminder"]]`. Query lịch và trang ngày vẫn tắt (không bị luồng tải lại). Query nhắc nằm trong `REREAD_AFTER_IN_FLIGHT`: tín hiệu (hay lần bắt kịp khi luồng mở) tới lúc query đang tải → tải lại thêm một lần sau khi lần đó xong. Lý do (CI e2e đầu tiên): lần `GET /reminder` đầu trả `counting` rồi lần đếm nền (fake) xong ngay sau đó; tín hiệu của nó, hoặc lần bắt kịp khi luồng mở sau (trạm bỏ tín hiệu ghi nhận trước khi kết nối mở), tới lúc lần tải đầu còn chạy → TanStack gộp vào lần đó và xoá cờ cũ khi xong → badge kẹt tới lần poll 60 giây.

### D-8. Web
- **Query `["worklog-assistant", "reminder"]`** (một query cho cả badge, banner, tiêu đề, thông báo, khối giờ nhắc): **bật**, poll 60 giây **kể cả khi tab ẩn** (`refetchIntervalInBackground`, để mốc nhắc và thông báo kịp giờ khi tab ẩn; endpoint chỉ đọc bộ nhớ), tải lại khi focus/nối lại luồng/tín hiệu `worklog-assistant.reminder` (đều rẻ). Mount chỉ khi người xem thấy tool (như mọi `useBadge`).
- **Badge** (Câu hỏi 6): `useBadge` trên mục **`nav-worklog-day`** (không thêm mục nav): `shortDays.state = "ok"` và `count > 0` → `NavBadge { count, description: "<N> ngày thiếu giờ, tính từ <DD/MM/YYYY>", testId: "worklog-short-days-badge" }` (testid **không** bắt đầu `nav-worklog-`). Mọi trạng thái khác (0, `counting`, `error`, chưa kết nối) → không badge.
- **Tiêu đề tab** (Câu hỏi 7): `N > 0` → tab hiện: "(N) <tiêu đề gốc>" tĩnh; tab ẩn: luân phiên mỗi 1,5 giây "(N) Thiếu log" ↔ "(N) <tiêu đề gốc>". `N` = 0/không biết → tiêu đề gốc (đọc lúc mount; trả lại khi unmount, đăng xuất, mất quyền tool). Mọi trang có sidebar.
- **Banner** (Câu hỏi 9): `due ≠ null` và chưa đóng → banner ở **mọi trang có sidebar** (mọi tool, không chỉ trang worklog): "Đến giờ log work (<time>)." + (khi `shortDays` ok và `count > 0`) "Bạn còn <N> ngày thiếu giờ." + link "Mở worklog hôm nay" (`/worklog-assistant/day`) + link "Xem lịch" (`/worklog-assistant/calendar`) + nút "Đóng". Đóng → `localStorage["worklog-reminder-dismissed"] = "<today> <time>"` (ẩn ở mọi tab cùng trình duyệt qua sự kiện `storage`, giữ sau tải lại); mốc kế tiếp (khác `today` hoặc `time`) hiện lại. Không phụ thuộc kết nối Jira (chưa kết nối → không có câu số ngày thiếu).
- **Web Notification** (Câu hỏi 10): chỉ khi `window.isSecureContext` và `"Notification" in window`. Khi `due ≠ null`, `now − due.at ≤ 5 phút` (đồng hồ server) và `localStorage["worklog-reminder-notified"] ≠ "<today> <time>"` và `Notification.permission === "granted"` → ghi khoá rồi `new Notification("Worklog Assistant", { body: <câu như banner, không link>, tag: "worklog-reminder-<today>-<time>" })`; bấm thông báo → `window.focus()`. Không bao giờ gọi `Notification.requestPermission()` ngoài lần bấm nút trong khối giờ nhắc; trên origin không an toàn không gọi API `Notification` nào.
- **Khối "Nhắc log work"** trên `/worklog-assistant` (trang Kết nối Jira, chỉ khi trang ở trạng thái đã đặt địa chỉ Jira; không đổi phần tử, copy hay testid nào đang có): danh sách giờ nhắc (xoá từng giờ), ô thêm giờ (`input type="time"`), lưu bằng `PUT /reminder/times` cả danh sách; lỗi theo mã; tối đa 5 (nút thêm vô hiệu khi đủ). Câu "Giờ Việt Nam (UTC+7)". Phần thông báo trình duyệt theo bốn tình huống: không an toàn ("Thông báo trình duyệt chỉ dùng được khi mở app bằng địa chỉ localhost trên máy chạy app. Banner và tiêu đề tab vẫn nhắc bạn."), không hỗ trợ, `default` (nút "Bật thông báo trình duyệt" → `requestPermission()`), `granted` ("Đang bật"), `denied` (hướng dẫn mở quyền trong cài đặt trang trình duyệt).
- Lịch 091: sau khi lưu Nghỉ/Bỏ nghỉ thành công, ngoài vá cache lịch, `invalidateQueries(["worklog-assistant","reminder"])` (rẻ, không đọc Jira).
- Mọi nhãn ngày (`DD/MM/YYYY`) tính trên chuỗi `YYYY-MM-DD` server trả; không dùng đồng hồ hay múi giờ trình duyệt để quyết mốc nhắc hay ngày.

### D-9. Log
- Dòng mới `[jira] REMINDER_COUNT by=<userId> result=<ok|empty|<kind của JiraReadFailureDto>> reads=<0..2> ms=<n>[ days=<n>]` một lần mỗi lần làm mới ở nền (`empty` = cửa sổ rỗng, không gọi Jira; `days` = số ngày của cửa sổ khi `ok`). Không ghi số ngày thiếu, ngày, khoá ticket, token, host. Các lần đọc bên trong vẫn sinh `WORKLOG_READ` của 090. Vá (D-4), đọc `GET /reminder`, lưu giờ nhắc: không log.

### D-10. Shell (ADR-0017 "Bổ sung 092")
- `ToolDefinition.banner?: ComponentType`: shell mount component này **một lần** cho **mỗi** tool hiển thị với người xem có trường này (theo thứ tự registry), ở vùng nội dung của layout có sidebar; component tự lo dữ liệu, tự trả `null` khi không có gì, và được phép chạy hiệu ứng toàn trang của tool (tiêu đề tab, thông báo). Khi mọi banner trả `null`, DOM và layout của shell **không đổi** so với hiện nay (049, layout các trang).

### D-11. Fake + hợp đồng harness e2e
- Route mới `POST /__test__/worklog-assistant/reminder { autoRefresh: boolean }` (bật/tắt tự đếm của nhánh fake) và `GET /__test__/worklog-assistant/reminder` → `{ autoRefresh, refreshes }` (`refreshes` = số lần làm mới đã **xong** kể từ reset). Fixture: `setReminderAutoRefresh(on)`, `reminderRefreshes()`.
- `POST /__test__/reset`: `autoRefresh = false`, xoá mọi bản đếm trong bộ nhớ và mọi lần làm mới đang chờ (kết quả của lần đang chạy dở bị bỏ), bảng `worklog_reminder_time` rỗng (`clearAllTables`).
- Hạn 30 phút dùng `Clock` (e2e đẩy đồng hồ bằng `POST /__test__/clock`). `linkedAt` = đồng hồ harness lúc lưu PAT (e2e đặt đồng hồ trước khi lưu).
- Thông báo trình duyệt trong e2e (gợi ý cho e2e-writer, **cần kiểm chứng**): `http://localhost:4317` là origin an toàn; cấp quyền bằng `context.grantPermissions(["notifications"])` và ghi lại lời gọi `new Notification`/`requestPermission` bằng `addInitScript` bọc `window.Notification`. Nhánh không an toàn chỉ khoá bằng unit.
- Hành vi các route harness của 088–091 giữ nguyên.

### D-12. Yêu cầu cho designer (không phải thiết kế)
- **Badge:** trên mục "Worklog theo ngày" của sidebar, cùng kiểu badge cảnh báo đã có (số + biểu tượng, chữ mô tả cho trình đọc màn hình). Không thêm mục nav, không đổi chiều cao sidebar (049). Hiện cả ở 720px (sidebar ngang).
- **Banner:** vị trí trong vùng nội dung ở mọi trang có sidebar (đầu vùng nội dung, hoặc dính phía trên; không che nội dung khi cuộn; không đổi layout khi không có banner); `role="status"` (không `alert`, không cướp focus); nội dung ở D-8; nút "Đóng" có `aria-label` "Đóng nhắc log work <time>". Token cảnh báo nhẹ (không đỏ lỗi). 720px + theme tối.
- **Khối "Nhắc log work"** trên trang Kết nối Jira (dưới khối kết nối): danh sách giờ, ô thêm, nút lưu/xoá, trạng thái đang lưu, lỗi theo mã (`invalid_time`, `duplicate_time`, `too_many_times`, app không phản hồi), đủ 5 giờ; phần thông báo trình duyệt 5 tình huống (D-8). Tiêu đề h2 đề xuất "Nhắc log work". Không thay đổi các khối 088/089 trên trang.
- **Tiêu đề tab:** copy "(N) Thiếu log" và "(N) <tiêu đề gốc>" (không thiết kế hình).
- **Nội dung thông báo trình duyệt:** tiêu đề "Worklog Assistant", thân như banner (không link).
- **`data-testid` đề xuất** (chốt ở design): `worklog-short-days-badge` (badge; chữ mô tả `worklog-short-days-badge-desc` do shell tự đặt), `worklog-reminder-banner` (`data-time`), `worklog-reminder-banner-short-days` (`data-count`), `worklog-reminder-banner-day-link`, `worklog-reminder-banner-calendar-link`, `worklog-reminder-banner-close`, `worklog-reminder-settings` (`data-state` = ready / saving / error), `worklog-reminder-time` (`data-time`, mỗi giờ), `worklog-reminder-time-remove`, `worklog-reminder-time-input`, `worklog-reminder-time-add`, `worklog-reminder-save` (nếu designer tách lưu), `worklog-reminder-error` (`data-error`), `worklog-reminder-notify` (`data-permission` = insecure / unsupported / default / granted / denied), `worklog-reminder-notify-enable`. **Không** testid mới nào bắt đầu bằng `nav-worklog-`.

## Acceptance criteria
Nhân vật và dữ liệu dùng chung (e2e): như 090/091: địa chỉ Jira `https://jira.e2e.test`; member "mai" chỉ được cấp worklog-assistant, token giả `T_MAI` (`myself` → `{ key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" }`); "an" là người Jira khác (`JIRAUSER10102`, token `T_AN`). Trình duyệt ở múi giờ `America/Los_Angeles` cả file. Tự đếm của harness **bật** (`setReminderAutoRefresh(true)`) ở mọi test trừ khi nói khác. Trừ khi nói khác: mai lưu PAT khi đồng hồ là `2026-09-15T03:00:00Z` (→ `linkedAt` 15/09/2026), sau đó đồng hồ `2026-12-11T03:00:00Z` (= 10:00 **thứ Sáu 11/12/2026** giờ VN). Cửa sổ đếm `[2026-11-01, 2026-12-10]`, đọc hai khoảng `[2026-11-01, 2026-11-30]` và `[2026-12-01, 2026-12-10]`.

Dữ liệu `DATA_CAL` của 091 (T_MAI) không đổi: tháng 11/2026 chỉ có `CAL-3` 30/11 1h; tháng 12: 01 Đủ 7h, 02 Thiếu 6h 59m, 03 Thiếu 0h, 04 Thiếu 0h, 05–06 cuối tuần, 07 Đủ 8h, 08 Đủ 7h, 09 Thiếu 0h, 10 Đủ 7h 30m, 11 hôm nay 3h. **Kết quả đếm:** tháng 11 có 21 ngày làm việc, cả 21 thiếu; 01–10/12 có 4 ngày thiếu (02, 03, 04, 09) → **25**. Liên kết 03/12 → **3** (03, 04, 09). Hôm nay 01/12/2026 → cửa sổ `[2026-11-01, 2026-11-30]` → **21**, một lần đọc.

```gherkin
Scenario: AC-1 Badge đếm ngày thiếu từ đầu tháng trước
  Given mai đã kết nối (liên kết 15/09/2026), dữ liệu DATA_CAL, hôm nay 11/12/2026
  When mai mở /worklog-assistant/day
  Then trong sidebar mục nav-worklog-day có badge worklog-short-days-badge với số "25" (chờ tối đa 10 giây)
  And chữ mô tả cho trình đọc màn hình là "25 ngày thiếu giờ, tính từ 01/11/2026"
  And danh sách testid li[data-tool="worklog-assistant"] [data-testid^="nav-worklog-"] vẫn là ["nav-worklog-day", "nav-worklog-home"]
  And badge vẫn là "25" khi mai sang /worklog-assistant/calendar và /worklog-assistant
  And GET /api/worklog-assistant/reminder trả shortDays { state: "ok", count: 25, from: "2026-11-01", to: "2026-12-10", refreshing: false }, today "2026-12-11"
  And worklogReads tăng đúng 3 (một lần của trang ngày + hai lần đếm), reminderRefreshes là 1
  And worklog tháng 10/2026 của mai (nếu thêm vào dữ liệu) không làm đổi số (cửa sổ JQL của từng khoảng: unit AC-14)

Scenario: AC-2 Từ ngày kết nối, đầu tháng, kết nối hôm nay
  Given dữ liệu DATA_CAL
  When mai lưu PAT lúc 2026-12-03T03:00:00Z rồi đồng hồ là 2026-12-11T03:00:00Z và mai mở /worklog-assistant
  Then badge là "3", mô tả "3 ngày thiếu giờ, tính từ 03/12/2026"; lần đếm chỉ một lần đọc Jira
  When (test khác) mai liên kết 15/09/2026 và đồng hồ là 2026-12-01T03:00:00Z (10:00 thứ Ba 01/12)
  Then badge là "21"; lần đếm chỉ một lần đọc Jira; API trả from "2026-11-01", to "2026-11-30"
  When (test khác) mai lưu PAT và mở trang trong cùng ngày 11/12/2026
  Then không có badge; API trả { state: "ok", count: 0, from: null, to: null }; lần đếm không đọc Jira (reminderRefreshes tăng 1, worklogReads không tăng)
  When (test khác) mai liên kết 15/09/2026 rồi thay PAT bằng token giả T_MAI2 (cùng myself, cùng DATA_CAL) lúc 2026-12-10T03:00:00Z
  Then lúc 11/12/2026 cửa sổ vẫn bắt đầu 01/11/2026 (badge "25"), và bản đếm của PAT cũ không được dùng lại (một lần làm mới mới)

Scenario: AC-3 Badge khớp lịch và cập nhật ngay khi đánh dấu ngày nghỉ
  Given AC-1, mai mở trang 1 /worklog-assistant/calendar?month=2026-11 và /worklog-assistant/calendar?month=2026-12 lần lượt
  Then số "ngày thiếu" của tháng 11 (21) cộng tháng 12 (4) bằng số trên badge (25)
  When mai mở thêm trang 2 /worklog-assistant/day trong cùng ngữ cảnh, rồi ở trang 1 (lịch tháng 12) bấm "Nghỉ" ô 04/12
  Then badge ở trang 1 thành "24" và ở trang 2 thành "24" (chờ tối đa 10 giây, không tải lại trang 2)
  And worklogReads không tăng do việc đánh dấu
  When mai bấm "Bỏ nghỉ" ô 04/12
  Then badge cả hai trang về "25"

Scenario: AC-4 Làm mới trang ngày hay lịch sau khi log tay trên Jira cập nhật badge mà không đọc thêm
  Given AC-1 (badge "25")
  When dữ liệu Jira của T_MAI có thêm worklog CAL-9 của mai ngày 09/12/2026 8h, và mai mở /worklog-assistant/day?date=2026-12-09
  Then trang ngày có tổng "8h", badge thành "24"; worklogReads tăng đúng 1 (chỉ lần đọc của trang ngày)
  When dữ liệu Jira có thêm worklog 7h mỗi ngày 02–04/12 và mai mở lịch tháng 12/2026
  Then badge thành "21" (21 ngày tháng 11); worklogReads tăng đúng 1 (chỉ lần đọc của lịch)

Scenario: AC-5 Chi phí đọc Jira có trần, không phụ thuộc số tab
  Given mai đã kết nối, dữ liệu DATA_CAL, chưa có bản đếm
  When mai mở cùng lúc ba trang /worklog-assistant, /worklog-assistant/calendar?month=2027-01 (tháng tương lai, không đọc Jira) và /worklog-assistant (trang thứ ba)
  Then cả ba có badge "25"; worklogReads tăng đúng 2, reminderRefreshes là 1
  When mai tải lại cả ba trang, chuyển trang, focus lại cửa sổ, và luồng đẩy nối lại, đồng hồ tiến 29 phút
  Then worklogReads không tăng thêm
  When đồng hồ tiến thêm 2 phút (31 phút sau lần đếm) và mai tải lại một trang
  Then worklogReads tăng đúng 2 nữa (một lần làm mới, dùng chung cho mọi trang), badge vẫn "25" trong lúc làm mới (không biến mất)
  When đồng hồ sang 2026-12-12T01:00:00Z (08:00 thứ Bảy 12/12) và mai tải lại
  Then một lần làm mới mới (cửa sổ [2026-11-01, 2026-12-11]; 11/12 có 3h nay là ngày thiếu): badge "26"
  And khi tự đếm tắt (setReminderAutoRefresh(false)) và chưa có bản đếm, mở trang không đọc Jira và không có badge

Scenario: AC-6 Lỗi đọc thì không badge, không đếm một phần
  Given lần lượt: (a) T_MAI có 51 ticket ứng viên trong cửa sổ tháng 11 (khoảng đầu → too_many_issues), dữ liệu tháng 12 bình thường; (b) kịch bản status 429; (c) unreachable timeout; (d) status 401
  When mai mở /worklog-assistant
  Then (a)(b)(c): không có badge; API trả shortDays { state: "error", kind: "too_many_issues" | "http" | "unreachable" }; ở (a) khoảng tháng 12 không được đọc
  And trong 30 phút sau, tải lại không đọc Jira lần nào; sau 31 phút, một lần làm mới mới
  And (d): không badge, API trả { state: "needs_reentry" }; lần hỏi sau không đọc Jira; trang Kết nối Jira ở trạng thái cần nhập lại
  And khi chưa đặt địa chỉ Jira hoặc mai chưa lưu PAT: không badge, API trả "unset" / "not_connected", worklogReads không tăng

Scenario: AC-7 Tiêu đề tab
  Given AC-1 (badge "25"), tiêu đề gốc của trang là T0
  Then khi tab hiện, tiêu đề là "(25) " + T0 và không đổi trong 4 giây
  When tab bị ẩn (visibilityState "hidden")
  Then trong 4 giây tiêu đề có lúc là "(25) Thiếu log" và có lúc là "(25) " + T0
  When tab hiện lại
  Then tiêu đề về "(25) " + T0
  When mai đánh dấu nghỉ đủ để còn 0 ngày thiếu (qua API) hoặc đăng xuất
  Then tiêu đề là T0
  And khi count 0, "counting", lỗi hay chưa kết nối, tiêu đề luôn là T0

Scenario: AC-8 Đặt giờ nhắc
  Given mai đã kết nối, chưa có giờ nhắc
  When mai mở /worklog-assistant
  Then có khối "Nhắc log work" với danh sách giờ trống và câu "Giờ Việt Nam (UTC+7)"; các khối 088/089 trên trang không đổi
  When mai thêm 17:30 rồi 09:00 và lưu
  Then danh sách là 09:00, 17:30 (tăng dần); tải lại vẫn vậy; GET /reminder trả times ["09:00", "17:30"]
  When mai thêm 09:00 lần nữa
  Then lỗi trùng giờ, danh sách đã lưu không đổi
  When mai có 5 giờ
  Then không thêm được giờ thứ sáu (nút thêm vô hiệu); PUT 6 giờ qua API trả 400 { error: "too_many_times", max: 5 }
  When mai xoá 09:00 và lưu
  Then danh sách là 17:30
  And PUT { times: ["25:00"] } trả 400 { error: "invalid_time", index: 0 }; PUT { times: ["9:00"] } cũng 400 invalid_time; PUT { times: [], userId: 2 } trả 400 invalid_input
  And giờ nhắc của an không hiện với mai và ngược lại
  And lưu giờ nhắc không đọc Jira

Scenario: AC-9 Banner tới giờ
  Given AC-1, mai đặt giờ nhắc 09:00 và 17:30, đồng hồ 2026-12-11T00:30:00Z (07:30 VN)
  When mai mở /worklog-assistant/day
  Then không có banner
  When đồng hồ là 2026-12-11T02:05:00Z (09:05 VN) và mai tải lại
  Then có banner worklog-reminder-banner data-time="09:00" với "Đến giờ log work (09:00)." và "Bạn còn 25 ngày thiếu giờ."
  When mai bấm "Mở worklog hôm nay"
  Then URL là /worklog-assistant/day, banner vẫn hiện
  When đồng hồ là 2026-12-11T10:31:00Z (17:31 VN) và trang poll tiếp (không tải lại, chờ tối đa 70 giây) hoặc mai tải lại
  Then banner data-time="17:30"
  And trình duyệt ở America/Los_Angeles không làm lệch mốc (mốc theo giờ VN của server)
  And khi mai chưa kết nối Jira mà có giờ nhắc, banner hiện không có câu số ngày thiếu
  And khi không có giờ nhắc, không bao giờ có banner

Scenario: AC-10 Đóng banner, banner ở mọi trang
  Given AC-9 lúc 17:31 VN, banner 17:30 đang hiện ở hai trang của mai
  When mai bấm "Đóng" ở trang 1
  Then banner biến mất ở trang 1 và trang 2; tải lại không hiện lại
  When đồng hồ là 2026-12-12T02:01:00Z (09:01 VN ngày hôm sau)
  Then banner 09:00 hiện lại
  And admin (đã kết nối T_ADMIN, có giờ nhắc 17:30) thấy banner trên trang Inbox của translator lúc 17:31 VN
  And member chỉ có translator không bao giờ có banner, badge hay request tới /api/worklog-assistant/reminder

Scenario: AC-11 Web Notification chỉ khi origin an toàn và đã được cấp quyền
  Given app ở http://localhost (origin an toàn), quyền thông báo đã cấp, mai có giờ nhắc 17:30, đồng hồ 2026-12-11T10:30:20Z
  When mai mở /worklog-assistant/day
  Then đúng một thông báo được tạo: tiêu đề "Worklog Assistant", thân chứa "Đến giờ log work (17:30)."
  And tải lại, mở thêm trang thứ hai: không có thông báo thứ hai
  And (test khác) mở trang lần đầu lúc 17:40 VN: có banner nhưng không có thông báo
  And (test khác) quyền ở trạng thái mặc định: trang không gọi Notification.requestPermission khi tải; khối "Nhắc log work" có nút "Bật thông báo trình duyệt"; bấm nút gọi requestPermission đúng một lần
  And quyền bị chặn: khối hiện câu hướng dẫn, không có nút, không có thông báo

Scenario: AC-12 Quyền và không lộ dữ liệu
  Then response của GET /reminder và PUT /reminder/times không chứa token, "JIRAUSER101", "mai.jira-zq", "Mai Nguyen (Jira)", "jira.e2e.test", khoá ticket hay summary
  And người không được cấp tool: GET /reminder và PUT /reminder/times trả 403 forbidden; không có badge, banner
  And GET /reminder?userId=2 trả 400 invalid_input; mai không thấy bản đếm hay giờ nhắc của an
  And admin thấy bản đếm của chính admin (dữ liệu worklog của token admin)
```

```gherkin
Scenario: AC-13 Domain (unit)
  Then shortDayWindowOf: liên kết trước tháng trước → ngày 1 tháng trước; liên kết trong cửa sổ → ngày liên kết; liên kết hôm nay hoặc tương lai → null; hôm nay là ngày 1 → chỉ tháng trước; vắt năm (hôm nay 05/01/2027 → [2026-12-01, 2027-01-04])
  And windowChunksOf: ≤ 2 khoảng, mỗi khoảng ≤ 31 ngày, cắt đúng ranh giới tháng (28/29/30/31 ngày)
  And shortDayCountOf khớp luật 091 (T7/CN, ngày nghỉ, 25199/25200 giây); thiếu tổng một ngày → ném lỗi lập trình
  And parseReminderTime/reminderTimesOf: 00:00, 23:59 hợp lệ; 24:00, 9:00, 09:60, "", số → invalid_time kèm vị trí; trùng → duplicate_time; 6 giờ → too_many_times; sắp tăng dần
  And dueReminderOf: trước mốc đầu → null; đúng phút mốc → mốc đó; giữa hai mốc → mốc trước; sau 00:00 VN → null; không giờ nhắc → null
  And kết quả giống nhau với TZ khác nhau (UTC, Asia/Ho_Chi_Minh, America/Los_Angeles)

Scenario: AC-14 ShortDayTracker (unit)
  Then lần hỏi đầu trả counting và khởi động đúng một lần làm mới; hỏi lại trong lúc làm mới không khởi động lần thứ hai
  And làm mới đọc tuần tự từng khoảng qua ReadMyWorklogs.range; khoảng lỗi → dừng, failure, không đếm một phần
  And còn tươi khi cùng today, patRef, window.from và tuổi < 30 phút; ngược lại làm mới; đồng hồ lùi → làm mới; lỗi giữ 30 phút
  And ngày nghỉ đọc mới mỗi lần hỏi; record vá tổng trong cửa sổ, chỉ khi cùng today + patRef, không đổi readAt, phát tín hiệu khi có thay đổi
  And xong làm mới (thành công hay lỗi) phát ChangeSignals ["worklog-assistant.reminder"] có đích userId và một dòng REMINDER_COUNT đúng định dạng D-9 (không số ngày thiếu)
  And autoRefresh false → không bao giờ gọi range; chưa kết nối / needs_reentry / unset → không gọi range
  And lỗi bất ngờ từ range → failure unreachable/network, không ném

Scenario: AC-15 Giờ nhắc: use case, repository, migration (unit)
  Then SetReminderTimes thay toàn bộ danh sách của chính người gọi, lỗi có mã như D-2; ReadWorklogReminder trả times, due, shortDays đúng
  And SqliteReminderTimeRepository: listOf tăng dần theo người, replace trong một transaction, created_at từ Clock
  And migration mới chạy trên schema 0021, không sửa migration cũ; schemaVersion tăng 1
  And JiraCredentials.forUser có link.linkedAt; ReadMyWorklogs gọi onDayTotals sau mỗi lần đọc thành công (day và range), không gọi khi lỗi

Scenario: AC-16 Route, chủ đề và luật kiến trúc (unit)
  Then api-route.test.ts có thêm đúng GET /api/worklog-assistant/reminder { access: "read" } và PUT /api/worklog-assistant/reminder/times { access: "self" }, no-store; query/thân strict như D-6
  And chủ đề worklog-assistant.reminder đăng ký với người nhận tool worklog-assistant; route self của tool phát nó tới chính người gọi
  And L17 mở rộng: ReminderTimeRepository chỉ khai ở application Worklog, chỉ cài bởi SqliteReminderTimeRepository; ShortDayTracker không import cổng Jira, không đụng token/cipher, chỉ đọc Jira qua readMyWorklogs.range(
  And route của 088–091 không đổi

Scenario: AC-17 Logic web (unit)
  Then nội dung badge (số, mô tả, testid không bắt đầu nav-worklog-) và null cho mọi trạng thái khác ok/count>0
  And chuỗi tiêu đề theo (N, hidden, nhịp) và trả tiêu đề gốc
  And banner: hiện khi due và chưa đóng; khoá đóng "<today> <time>"; câu số ngày thiếu chỉ khi ok/count>0
  And quyết định thông báo: isSecureContext false → không gọi Notification; quyền khác granted → không; now − due.at > 5 phút → không; đã ghi khoá → không; tag đúng
  And không dùng Date.now hay múi giờ trình duyệt để quyết mốc nhắc hay nhãn ngày

Scenario: AC-18 Harness (unit + e2e qua fixture)
  Then POST /__test__/reset đặt autoRefresh false, xoá bản đếm trong bộ nhớ, bỏ kết quả làm mới đang chạy dở, xoá giờ nhắc
  And POST/GET /__test__/worklog-assistant/reminder hoạt động như D-11; các route /__test__/worklog-assistant/jira* của 088–091 giữ nguyên hành vi
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-12 | e2e | `e2e/specs/092-worklog-short-day-reminders.spec.ts` (tạo ở bước 3) |
| AC-13 | unit | domain `short-day-reminder.test.ts`, `reminder-time.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/` |
| AC-14, AC-15 | unit | application `short-day-tracker.test.ts`, `worklog-reminder.test.ts`, `read-my-worklogs.test.ts`, `jira-credentials.test.ts`; infrastructure `sqlite-reminder-time-repository.test.ts`; test migration có sẵn |
| AC-16 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts` (L17), `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.test.ts`, `apps/app/src/composition-root.test.ts` (chủ đề) |
| AC-17 | unit | `features/reminder/*-logic.test.ts` dưới `apps/app/web/src/tools/worklog-assistant/`; `apps/app/web/src/shared/api/change-feed/topics.test.ts` |
| AC-18 | unit + e2e | `apps/app/src/tools/worklog-assistant/test-harness/routes.test.ts`; e2e qua fixture |
| 088, 089, 090, 091, 049 | e2e đã khoá | phải xanh, **không re-lock** (D-8 testid badge, D-3 tự đếm tắt mặc định trong fake, D-2 không giờ mặc định, D-10 không đổi DOM khi không banner) |

Tổng: 18 AC (12 e2e + 6 unit/harness).

> Ghi chú cho e2e-writer: (1) AC-5 bước "sang ngày 12/12": cửa sổ mới `[2026-11-01, 2026-12-11]`, 11/12 có 3h → thêm một ngày thiếu → badge **26**. (2) Mọi khẳng định badge chờ bằng `expect.poll`/`toHaveText` có timeout (làm mới chạy ở nền, báo qua 052 hoặc poll 60 giây). (3) `worklogReads` chỉ đếm sau khi `reminderRefreshes()` đã tăng (lần làm mới đã xong). (4) Bước "tab ẩn" của AC-7 có thể giả lập bằng `page.evaluate` ghi đè `document.visibilityState`/`hidden` rồi phát `visibilitychange`.

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`, đánh dấu 092 đề xuất): Nhắc log work (`ReadWorklogReminder`, `WorklogReminderDto`), Cửa sổ đếm ngày thiếu (`shortDayWindowOf`, `windowChunksOf`), Số ngày thiếu cần log (`shortDayCountOf`; badge), Bản đếm ngày thiếu (`ShortDayTracker`, `SHORT_DAY_COUNT_TTL_MS`), Giờ nhắc (`ReminderTime`, `reminderTimesOf`, `MAX_REMINDER_TIMES`, `SetReminderTimes`, `ReminderTimeRepository`), Mốc nhắc đã tới (`dueReminderOf`).
- **Aggregate / invariant:** giờ nhắc theo người (khoá `user_id + time`). Invariant: badge chỉ đếm ngày thiếu trong `[max(ngày liên kết, ngày 1 tháng trước), hôm qua]`; không đếm một phần; mỗi người tối đa một lần làm mới đang chạy, tối đa một lần làm mới mỗi 30 phút trong cùng ngày VN và cùng PAT; tab không bao giờ làm server đọc Jira quá trần đó; bản đếm chỉ phục vụ lời nhắc, không bao giờ là nguồn cho trang ngày/lịch; mốc nhắc theo giờ VN của server; tối đa 5 giờ nhắc.
- **Event:** không domain event mới; một chủ đề 052 `worklog-assistant.reminder` (chỉ tên).
- **Port:** `ReminderTimeRepository` (mới). `JiraGateway`, `DayOffRepository` không đổi. `ReadMyWorklogs` thêm phụ thuộc tuỳ chọn `onDayTotals`; credential thêm `link.linkedAt`.
- **Migration:** một file mới (`worklog_reminder_time`).
- **ADR:** ADR-0044 thêm **"Bổ sung 092" (Proposed)** (bản đếm trong bộ nhớ có hạn, một lần đọc chung, vá từ lần đọc của trang, công tắc harness, dòng log); ADR-0017 thêm **"Bổ sung 092" (Proposed)** (`ToolDefinition.banner`).
- `docs/domain/bounded-contexts/worklog.md`: thêm Model/Invariant (092, đề xuất). `docs/domain/context-map.md`: dòng Worklog thêm nhắc + chủ đề 052.

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-12.)_

- **Canvas:** https://claude.ai/artifact/UUtZ8qWJdfJEXGYLiFJewL (design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; artboard `<url>#artboard-<tên>`; `bt.css` chép từ canvas 091 + một khối "092"). Canvas 088–091 giữ nguyên, không sửa.
- **Artboard (9):** Main (banner 09:00 + badge 25 · trang ngày · mai, DATA_CAL); BannerInbox (banner 17:30 trên Inbox translator · admin · badge 3); BannerNotConnected (chưa kết nối Jira · banner không có câu số ngày · khối nhắc ở HTTP LAN `insecure`); Settings (trang Kết nối Jira · khối "Nhắc log work" 09:00, 17:30 · vừa lưu · quyền `default`); SettingsStates (trống / đang thêm / lỗi trùng / đủ 5 / app không phản hồi / đang xoá / đang tải / không tải được); NotifyStates (`insecure` / `unsupported` / `default` / đang chờ hộp hỏi / `granted` / `denied`); Narrow720Admin (720px · admin · badge trong sidebar ngang · banner xuống dòng); Dark (theme tối · banner · khối nhắc · `granted`); TitleNotify (chuỗi tiêu đề tab, nội dung thông báo, badge cận cảnh).

### Bố cục
- **Badge (`useBadge` trên `nav-worklog-day`, không thêm mục nav, không đổi Sidebar):** `NavBadge { count, description, testId: "worklog-short-days-badge" }`, **không** `tone` → dáng mặc định có sẵn của shell (pill 20px, `--status-failed-bg`/`--status-failed`, `IconWarn` 12px + số, `aria-hidden`), nằm trong link, `margin-left: auto` (cửa sổ rộng) / `0` (< 900px). Chữ mô tả do shell đặt: `span#worklog-short-days-badge-desc.sr-only` ngoài link, link có `aria-describedby`. Chỉ khi `shortDays.state = "ok"` và `count ≥ 1`. Badge cao 20px trong mục 32px: sidebar rộng không đổi chiều cao. 720px: mục rộng thêm ~36px; với admin (ba nhóm tool) có thể đẩy nhóm "Quản trị" xuống một hàng (+~40px, ước tổng ~250px < 450px); e2e 049 không có badge (tự đếm tắt sau reset) nên không đổi.
- **Banner (`ToolDefinition.banner` của worklog-assistant, D-10):** một dải trong cột nội dung, **trên** thanh trên (`topbar`) của trang, rộng cả cột; không dính, cuộn theo trang, không che nội dung. `section` (`worklog-reminder-banner`, `data-time`, `aria-label="Nhắc log work"`): flex `wrap`, `align-items: center`, `gap` `--space-2` `--space-4`, padding `--space-2` `--space-6` (< 900px: `--space-2` `--space-4`), `min-height` `--topbar-h`, nền `--status-warning-bg`, kẻ dưới 1px `--border-subtle`, chữ `--ink`.
  1. Khối chữ (flex `1 1 320px`, `gap` `--space-2`): `IconClock` 16px `--status-warning` `aria-hidden` + `p.t-body role="status"`: `strong` 600 "Đến giờ log work (HH:mm)." + (khi `shortDays` ok và `count ≥ 1`) `span` (`worklog-reminder-banner-short-days`, `data-count`) "Bạn còn N ngày thiếu giờ.".
  2. Hàng hành động (flex `wrap`, `gap` `--space-2` `--space-4`): link `t-ui` `--ai` "Mở worklog hôm nay" (`/worklog-assistant/day`), link "Xem lịch" (`/worklog-assistant/calendar`), `Button secondary` `IconX` + "Đóng" (`aria-label` "Đóng nhắc log work HH:mm").
  3. Đóng: ghi khoá `localStorage` (D-8), banner mất ở mọi tab; focus chuyển về `h1` của trang (`TopbarTitle` đã có `tabIndex=-1`) để focus không rơi về `body`.
  4. **Gắn vào shell (gợi ý cho implementer, không thêm DOM khi không có banner):** `.shell` thêm `grid-template-rows: auto minmax(0, 1fr)`; sidebar `grid-row: 1 / -1`; phần tử banner `grid-column: 2; grid-row: 1`; `main` của trang `grid-column: 2; grid-row: 2`. < 900px: `grid-template-rows: auto auto 1fr` (sidebar hàng 1, banner hàng 2, `main` hàng 3). Không banner thì hàng banner cao 0, layout y như hiện nay. Tương phản trên `--status-warning-bg`: `--ink` 15.7:1 / 11.1:1, `--ai` 7.5:1 / 6.1:1, `--status-warning` 6.3:1 / 7.9:1 (sáng / tối).
- **Tiêu đề tab:** không hình. Tiêu đề gốc đọc lúc mount (hiện là "GH Issue Translator").
- **Khối "Nhắc log work" (trang `/worklog-assistant`):** chỉ ở `data-state="ready"` của trang (đã đặt địa chỉ Jira), **sau** khối "Kết nối Jira của bạn", trong `.body` (tối đa `--measure`), với mọi trạng thái kết nối. Không đổi gì của 088/089. `div.block` (`worklog-reminder-settings`, `data-state` = `loading` | `load_error` | `ready` | `saving` | `error`; **không** là vùng có tên: không `section`/`aria-labelledby`, vì banner đã là vùng `region` "Nhắc log work" và hai vùng trùng tên làm trình đọc màn hình và e2e lẫn; h2 vẫn là tiêu đề của khối), cột `gap` `--space-3`, từ trên xuống:
  1. h2 `t-title-section` "Nhắc log work".
  2. `p.t-meta` muted mô tả.
  3. h3 `t-label` "Giờ nhắc" (đặt tên danh sách) + `ul` flex `wrap` `gap` `--space-2`: mỗi giờ một chip `li` (`worklog-reminder-time`, `data-time`): viền 1px `--border`, `--radius-md`, nền `--bg`, padding trái `--space-3`; giờ 600 15/24 `tabular-nums`; `IconButton` `IconX` (`worklog-reminder-time-remove`, label "Xoá giờ nhắc HH:mm"). Tăng dần theo `times` của server. Danh sách rỗng: `p.t-meta` muted (`worklog-reminder-empty`).
  4. `form` flex `align-items: flex-end` `wrap`: `label t-label` "Thêm giờ nhắc" + `input type="time" step="60"` (`worklog-reminder-time-input`, dáng ô chọn ngày 090: cao `--control-h`, viền `--border-strong`; `aria-describedby` câu múi giờ; `aria-invalid` khi lỗi `invalid_time`/`duplicate_time`) + `Button secondary type="submit"` `IconPlus` "Thêm giờ" (`worklog-reminder-time-add`).
  5. `p.t-meta` muted (`worklog-reminder-tz-note`) "Giờ Việt Nam (UTC+7).".
  6. Đủ 5 giờ: `p.t-meta` muted (`worklog-reminder-full`); ô và nút Thêm giờ `disabled`.
  7. Lỗi lưu: `p.t-meta role="alert"` chữ `--status-failed`, `IconWarn` trước (`worklog-reminder-error`, `data-error` = `invalid_time` | `duplicate_time` | `too_many_times` | `app_error`). Mất khi lần lưu sau thành công hoặc khi đổi giá trị ô.
  8. `div role="status"` (min-height 20px): sau khi lưu thành công `p.t-meta` `--status-ok` (`worklog-reminder-saved-note`).
  9. Vạch 1px `--border-subtle`, rồi phần thông báo trình duyệt (`worklog-reminder-notify`, `data-permission`): h3 `t-label` "Thông báo trình duyệt" + nội dung theo bảng copy; `default`: `Button secondary` `IconBell` "Bật thông báo trình duyệt" (`worklog-reminder-notify-enable`); đang chờ hộp hỏi của trình duyệt: nút `disabled aria-busy="true"`, `data-permission` vẫn `default`; `granted`/`denied`: `StatusBadge` (`worklog-reminder-notify-state`) tone `ok` "Đang bật" / `neutral` "Đã chặn" + câu, không nút.
- **Luật lưu:** không có nút Lưu riêng. Bấm "Thêm giờ" (hoặc Enter trong ô) → `PUT /reminder/times` với `[...times đã lưu, giờ mới]`; bấm X → `PUT` với danh sách bỏ giờ đó. Thành công: cập nhật query nhắc, xoá trống ô, hiện câu đã lưu. Nút Thêm giờ vô hiệu khi ô trống, đang lưu hoặc đủ 5. Đang lưu (`saving`): nút vừa bấm `aria-busy="true"`, mọi nút và ô trong phần giờ nhắc `disabled`. Trùng giờ không kiểm ở client: gửi `PUT`, hiện lỗi theo mã server. `400 invalid_input`, lỗi mạng, 5xx, phản hồi sai dạng → `app_error`.
- **Đang tải / không tải được:** query nhắc chưa có dữ liệu → chỉ h2 + `p.t-meta role="status" aria-busy="true"` (`worklog-reminder-loading`); lỗi và chưa có dữ liệu → `Notice variant="error" role="alert" flush` (`worklog-reminder-load-error`) + `Button secondary` "Thử lại" (`worklog-reminder-retry`).
- **720px:** banner xuống hai dòng (chữ, rồi hàng hành động); khối nhắc giữ nguyên (chip và form tự xuống dòng).
- **Theme tối:** chỉ token; canvas dùng `.theme-dark`, code giữ `prefers-color-scheme`.

### Copy chính xác
| Chỗ | Copy |
|---|---|
| Badge (chữ mô tả) | "N ngày thiếu giờ, tính từ DD/MM/YYYY" (vd "25 ngày thiếu giờ, tính từ 01/11/2026"; ngày = `shortDays.from`) |
| Badge (hiện) | số `N` |
| Tiêu đề tab | tab hiện: "(N) " + tiêu đề gốc; tab ẩn luân phiên 1,5 giây: "(N) Thiếu log" ↔ "(N) " + tiêu đề gốc; còn lại: tiêu đề gốc |
| Banner | "Đến giờ log work (HH:mm)." · "Bạn còn N ngày thiếu giờ." · "Mở worklog hôm nay" · "Xem lịch" · "Đóng" (`aria-label` "Đóng nhắc log work HH:mm") · vùng `aria-label` "Nhắc log work" |
| Thông báo trình duyệt | tiêu đề "Worklog Assistant"; thân "Đến giờ log work (HH:mm)." + (khi có) " Bạn còn N ngày thiếu giờ." |
| Khối: tiêu đề, mô tả | "Nhắc log work" · "Đến mỗi giờ đã đặt, mọi trang của app hiện banner nhắc bạn log work, kèm số ngày còn thiếu giờ. Đặt tối đa 5 giờ." |
| Khối: danh sách | h3 "Giờ nhắc" · rỗng "Chưa có giờ nhắc nào, nên app chưa hiện banner nhắc." · nút xoá label "Xoá giờ nhắc HH:mm" |
| Khối: thêm | nhãn "Thêm giờ nhắc" · nút "Thêm giờ" · "Giờ Việt Nam (UTC+7)." · đủ 5 "Đã đủ 5 giờ nhắc. Xoá một giờ để thêm giờ khác." · đã lưu "Đã lưu giờ nhắc." |
| Lỗi `duplicate_time` | "Giờ HH:mm đã có trong danh sách." (giờ vừa thêm, client biết) |
| Lỗi `too_many_times` | "Tối đa 5 giờ nhắc. Xoá một giờ để thêm giờ khác." |
| Lỗi `invalid_time` | "Giờ không hợp lệ: nhập giờ và phút từ 00:00 đến 23:59." |
| Lỗi `app_error` | "Không lưu được giờ nhắc. App không phản hồi: kiểm tra app còn chạy rồi thử lại." |
| Đang tải / không tải được | "Đang tải giờ nhắc…" · tiêu đề "Không tải được giờ nhắc", thân "Kiểm tra app còn chạy rồi thử lại.", nút "Thử lại" |
| Thông báo: h3 | "Thông báo trình duyệt" |
| `insecure` | "Thông báo trình duyệt chỉ dùng được khi mở app bằng địa chỉ localhost trên máy chạy app. Banner và tiêu đề tab vẫn nhắc bạn." |
| `unsupported` | "Trình duyệt này không hỗ trợ thông báo. Banner và tiêu đề tab vẫn nhắc bạn." |
| `default` | "Trình duyệt hiện thông báo đúng giờ nhắc, kể cả khi tab của app đang ẩn. Bấm nút rồi chọn Cho phép trong hộp hỏi của trình duyệt." · nút "Bật thông báo trình duyệt" |
| `granted` | nhãn "Đang bật" · "Trình duyệt hiện thông báo trong 5 phút sau mỗi giờ nhắc, khi có ít nhất một tab của app đang mở." |
| `denied` | nhãn "Đã chặn" · "Trình duyệt đang chặn thông báo của trang này. Muốn bật: bấm biểu tượng bên trái thanh địa chỉ, cho phép Thông báo, rồi tải lại trang." |

### data-testid
- **Badge:** `worklog-short-days-badge` (span trong link `nav-worklog-day`), chữ mô tả `worklog-short-days-badge-desc` (shell tự đặt). Danh sách `[data-testid^="nav-worklog-"]` không đổi.
- **Banner:** `worklog-reminder-banner` (`data-time`), `worklog-reminder-banner-short-days` (`data-count`), `worklog-reminder-banner-day-link`, `worklog-reminder-banner-calendar-link`, `worklog-reminder-banner-close`.
- **Khối:** `worklog-reminder-settings` (`data-state`), `worklog-reminder-time` (`data-time`), `worklog-reminder-time-remove`, `worklog-reminder-time-input`, `worklog-reminder-time-add`, `worklog-reminder-error` (`data-error`), `worklog-reminder-notify` (`data-permission`), `worklog-reminder-notify-enable`; **mới ngoài D-12:** `worklog-reminder-empty`, `worklog-reminder-tz-note`, `worklog-reminder-full`, `worklog-reminder-saved-note`, `worklog-reminder-loading`, `worklog-reminder-load-error`, `worklog-reminder-retry`, `worklog-reminder-notify-state`. **Bỏ:** `worklog-reminder-save` (không tách nút Lưu).
- **a11y:** badge `aria-hidden` + mô tả qua `aria-describedby`; banner là vùng có tên, chỉ câu nhắc là `role="status"` (link, nút ngoài vùng live), không cướp focus; nút Đóng có tên chứa chữ hiện ra; nút xoá chỉ có biểu tượng có `aria-label` + tooltip; ô giờ có `label`; lỗi `role="alert"`, câu đã lưu trong `role="status"`; trạng thái thông báo có chữ.
- **Ghi chú cho implementer:** dùng lại `Button`, `IconButton`, `Notice`, `StatusBadge`, `IconClock`, `IconX`, `IconPlus`, `IconBell`, `IconWarn`; không primitive hay token mới. Banner + hiệu ứng tiêu đề + thông báo nằm trong một component `banner` của tool (D-10).

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC / D-8 / D-12** (không cái nào đổi API):
1. Banner: `role="status"` đặt trên câu nhắc, không trên cả banner; banner là `section aria-label="Nhắc log work"` (để link và nút Đóng không nằm trong vùng live, người dùng trình đọc màn hình nhảy tới được).
2. Vị trí banner: đầu cột nội dung, trên thanh trên của trang, không dính; shell đổi CSS lưới (hàng cho banner), không thêm DOM khi không có banner.
3. Không có nút Lưu riêng: Thêm giờ và X lưu ngay cả danh sách. AC-8 "thêm … và lưu", "xoá … và lưu" = bấm Thêm giờ / X. Bỏ testid `worklog-reminder-save`.
4. Trùng giờ không kiểm ở client (một đường lỗi theo mã server); câu lỗi chèn giờ vừa thêm. `400 invalid_input`, mạng, 5xx → `app_error`.
5. `data-state` của khối thêm `loading`, `load_error` (D-12 chỉ có ready/saving/error); `error` giữ tới lần lưu thành công sau hoặc khi đổi ô.
6. Lúc chờ hộp hỏi quyền: `data-permission` vẫn `default`, nút `disabled aria-busy`.
7. Badge dùng dáng NavBadge mặc định (đỏ `--status-failed`), không thêm tone vàng (sẽ là đổi shell).
8. Khối nhắc hiện với mọi trạng thái kết nối (chỉ cần đã đặt địa chỉ Jira), đặt sau khối 089.
9. 720px: badge có thể làm sidebar admin thêm một hàng (~40px, vẫn < 450px); e2e 049 không đổi.

**Phần thêm ngoài AC:**
1. Focus về h1 của trang sau khi bấm Đóng.
2. Biểu tượng: `IconClock` ở banner, `IconX` ở Đóng, `IconPlus` ở Thêm giờ, `IconBell` ở Bật thông báo.
3. Câu mô tả khối, câu danh sách rỗng, câu đủ 5 giờ, câu "Đã lưu giờ nhắc.".
4. Toàn bộ copy lỗi lưu và trạng thái tải (D-8 chưa có câu).
5. Copy `unsupported`, `default`, `granted`, `denied` và nhãn "Đang bật"/"Đã chặn".
6. 8 testid mới ở mục data-testid.

**Token thiếu:** không.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn); số hàng thật của sidebar admin ở 720px khi có badge (ước theo bề rộng chữ, font Linux khác Segoe UI); ô `input type="time"` hiện 12 hay 24 giờ tuỳ locale trình duyệt (giá trị luôn `HH:mm`); hình thông báo thật do hệ điều hành vẽ.

## Ngoài phạm vi
- Kênh nhắc ngoài app (email, Teams, toast Windows); nhắc khi không mở tab nào (Sau MVP, R9).
- Đọc Jira theo lịch nền cho mọi người; cache dùng cho trang ngày hay lịch; tự đọc theo tuần khi tháng quá lớn.
- Danh sách ngày thiếu trong badge/banner (chỉ số đếm; chi tiết ở lịch 091).
- Banner chỉ khi hôm nay chưa đủ giờ (cần đọc hôm nay mới mỗi lần nhắc); hoãn nhắc ("nhắc lại sau 15 phút"); giờ nhắc theo thứ trong tuần.
- Xin quyền thông báo tự động không cần bấm; Push API/Service Worker; âm thanh.
- Đổi trang ngày, lịch, chế độ đọc của 090/091 (ngoài làm tươi query nhắc sau khi bấm Nghỉ).
- Mục sidebar mới; badge trên tiêu đề nhóm tool.

## Câu hỏi mở
Chiến dịch uỷ quyền orchestrator duyệt GATE; mỗi câu có **mặc định đề xuất** (phương án đơn giản, an toàn nhất).
- [ ] 1. **Ai đọc Jira cho badge:** **mặc định server**, bản đếm theo người trong bộ nhớ, chỉ làm mới khi có tab hỏi và bản đếm cũ, một lần đọc chung cho mọi tab, chạy nền, báo xong qua 052; tab chỉ đọc bộ nhớ (`GET /reminder` không bao giờ chờ Jira). Phương án mỗi tab tự đọc Jira bị loại vì chi phí nhân theo tab/lần tải/lần nối lại.
- [ ] 2. **Hạn bản đếm:** **mặc định 30 phút** (cả khi lỗi), và làm mới ngay khi sang ngày VN mới hoặc PAT/liên kết đổi. Trần: 2 lần đọc mỗi người mỗi 30 phút khi có tab mở.
- [ ] 3. **Vá từ trang ngày/lịch:** **mặc định có** (lần đọc thành công của trang ghi đè tổng các ngày đó vào bản đếm, không đọc thêm Jira).
- [ ] 4. **"Ngày kết nối":** **mặc định `linkedAt`** (lần liên kết định danh đầu; thay PAT không đổi; admin gỡ liên kết rồi kết nối lại thì đếm lại). Cửa sổ = `[max(ngày liên kết, ngày 1 tháng trước), hôm qua]`.
- [ ] 5. **Lỗi đọc / tháng quá lớn:** **mặc định không badge** (không đếm một phần, không tự đọc theo tuần), thử lại sau 30 phút.
- [ ] 6. **Vị trí badge:** **mặc định trên mục "Worklog theo ngày"** (`nav-worklog-day`), testid `worklog-short-days-badge`, chỉ hiện khi ≥ 1 ngày thiếu; không thêm mục nav, **không re-lock**.
- [ ] 7. **Tiêu đề tab:** **mặc định nhấp nháy chỉ khi tab ẩn** ("(N) Thiếu log" ↔ "(N) <tiêu đề gốc>", 1,5 giây); tab hiện thì "(N) <tiêu đề gốc>" tĩnh; ở mọi trang có sidebar của người có tool.
- [ ] 8. **Giờ nhắc:** **mặc định không có giờ mặc định**; tối đa 5; `HH:mm` giờ VN; đặt ở khối "Nhắc log work" trên trang Kết nối Jira (chỉ khi đã đặt địa chỉ Jira); giờ nhắc không cần kết nối Jira.
- [ ] 9. **Banner:** **mặc định ở mọi trang có sidebar** (cả trang translator), hiện mốc gần nhất đã tới hôm nay cho tới khi "Đóng" (nhớ theo trình duyệt) hoặc hết ngày; luôn hiện tới giờ, không phụ thuộc tổng hôm nay; có câu số ngày thiếu khi biết.
- [ ] 10. **Web Notification:** **mặc định chỉ trên origin an toàn**, xin quyền chỉ khi bấm nút, tự dùng khi đã được cấp; chỉ trong 5 phút sau mốc (không bắn khi mở app muộn); chống trùng bằng khoá `localStorage` + `tag`.
- [ ] 11. **Cập nhật:** **mặc định cả hai**: chủ đề 052 `worklog-assistant.reminder` (có đích theo người) và poll 60 giây kể cả khi tab ẩn (endpoint chỉ đọc bộ nhớ).
- [ ] 12. **Không re-lock e2e đã khoá:** **mặc định tự đếm tắt trong nhánh fake** sau mỗi `/reset` (bật bằng route harness), để số lần đọc Jira trong 090/091 giữ nguyên; badge testid ngoài tiền tố `nav-worklog-`. Phương án tự đếm bật mặc định phải re-lock mọi khẳng định `worklogReads` của 090 và 091.
- [ ] 13. **Log:** **mặc định thêm dòng `[jira] REMINDER_COUNT`** (kết quả, số lần đọc, ms, số ngày cửa sổ; không số ngày thiếu).
- [ ] 14. **Cỡ:** **mặc định giữ một story, implement hai lượt** (lượt 1: server + badge + tiêu đề tab; lượt 2: giờ nhắc + banner + thông báo); đường cắt **092b** = giờ nhắc + banner + Web Notification nếu lượt 1 vượt ~1 ngày (AC-8…AC-11 chuyển sang 092b, làm ngay sau 092).
- [ ] 15. **Cần kiểm chứng (không chặn GATE):** sau deploy, trên máy công ty, với ít nhất hai người (một kiểu A nhiều ticket, một kiểu B): ghi vào Workflow log chỉ `result`, `reads`, `ms`, `days` của `REMINDER_COUNT` và số dòng `WORKLOG_READ` mỗi giờ; badge khớp/lệch tổng "ngày thiếu" của lịch hai tháng. `too_many_issues` hay `ms` > ~20 000 thường xuyên → `/roadmap replan` (vd đếm theo tuần, đổi hạn).

## Kế hoạch implement
(Mỗi bước một commit `feat(worklog): … (092)`; `pnpm test` xanh sau mỗi bước. Không bước nào sửa `e2e/specs/**` của 049, 088–091.)
1. **Domain:** `short-day-reminder.ts` (`shortDayWindowOf`, `windowChunksOf`, `shortDayCountOf`), `reminder-time.ts` (`parseReminderTime`, `reminderTimesOf`, `MAX_REMINDER_TIMES`, `dueReminderOf`) + test, gồm chạy với `TZ` khác nhau (AC-13).
2. **Lưu giờ nhắc:** migration `0022-worklog-reminder-time.sql`; port `ReminderTimeRepository`; `SqliteReminderTimeRepository` + test; L17 (AC-15 phần repository, AC-16 phần kiến trúc).
3. **Application:** `JiraCredentials` thêm `link.linkedAt`; `ReadMyWorklogs` thêm `onDayTotals`; `ShortDayTracker` (hạn, một lần chạy, vá, công tắc, tín hiệu, dòng `REMINDER_COUNT` trong `jira-line.ts`); `ReadWorklogReminder`, `SetReminderTimes` + test (AC-14, AC-15).
4. **HTTP + nối:** `GET /reminder`, `PUT /reminder/times`; chủ đề `worklog-assistant.reminder` trong `createPushHub`; composition root cả hai nhánh (fake: công tắc harness mặc định tắt); route harness + reset; `api-route.test.ts` (AC-16, AC-18). → hết **lượt 1 phần server**.
5. **Web lượt 1:** `ToolDefinition.banner` + `AppShell` (không DOM khi `null`); `topics.ts`; `features/reminder/` (api, query poll 60 giây cả khi ẩn, `useShortDayBadge`, hiệu ứng tiêu đề, logic + test); `useBadge` trên `nav-worklog-day`; lịch làm tươi query nhắc sau khi lưu Nghỉ; chạy e2e 092 (AC-1…AC-7), 088–091, 049.
6. **Web lượt 2:** khối "Nhắc log work" trên trang Kết nối Jira; banner; Web Notification (logic + test); chạy e2e 092 (AC-8…AC-12) và 088–091, 049.
7. **Docs:** hướng dẫn tool `docs/product/tools/worklog-assistant/README.md` (badge, banner, giờ nhắc, API, bảng mới, chủ đề 052); `docs/architecture/testing-harness.md` (route `reminder`, reset); `docs/operations/README.md` (dòng `REMINDER_COUNT`, cách đọc chi phí); ADR-0044 và ADR-0017 mục 092 → Accepted + "Ghi nhận khi triển khai (092)"; `docs/domain/bounded-contexts/worklog.md` đường dẫn file thật.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | analyst: spec draft, 18 AC (12 e2e + 6 unit/harness), cần UI (badge trên mục nav có sẵn, banner mọi trang, tiêu đề tab, khối Nhắc log work trên trang Kết nối Jira; chờ designer), 15 câu hỏi mở kèm mặc định; **không re-lock** e2e đã khoá (Câu hỏi 6, 12); sửa ADR-0044 (mục "Bổ sung 092", Proposed) và ADR-0017 (mục "Bổ sung 092", Proposed); thêm thuật ngữ vào ubiquitous language; cập nhật `bounded-contexts/worklog.md`, `context-map.md` |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 15 câu hỏi mở (server giữ bản đếm theo người trong bộ nhớ, đọc Jira nền khi bản đếm cũ quá 30 phút, tối đa 2 lần đọc mỗi người mỗi 30 phút; đếm từ max(ngày kết nối, ngày 1 tháng trước) tới hôm qua; badge trên `nav-worklog-day`, không thêm mục nav, không re-lock; không giờ nhắc mặc định; đường cắt 092b). Câu 15 đối chiếu sau deploy. |
| 2 Design | 2026-12-12 | designer: canvas https://claude.ai/artifact/UUtZ8qWJdfJEXGYLiFJewL (9 artboard), mục UI trong spec; 9 điểm làm rõ, 6 phần thêm ngoài AC; không đổi API |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 9 điểm làm rõ và 6 phần thêm. Banner nằm trên thanh trên của trang, không có DOM khi không có banner, nên 049 không đổi. |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/092-worklog-short-day-reminders.spec.ts`, 18 test (AC-1…AC-12; AC-13…AC-17 là unit, AC-18 một phần); `e2e/support/harness.ts` thêm `setReminderAutoRefresh`, `reminderState`, `reminderRefreshes`; `docs/architecture/testing-harness.md` thêm `/__test__/worklog-assistant/reminder`. Không re-lock file đã khoá. Orchestrator sửa D-3 bước 2 cho khớp AC-2/D-9 (cửa sổ rỗng vẫn tính một lần làm mới) và chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 3 Khoá lại | 2026-12-12 | orchestrator: e2e 092 dùng khoá ticket `CAL-0` (Jira không có số 0, 090 từ chối khoá này → `not_jira`), đổi thành `CAL-10`, chạy lại `pnpm e2e:lock`. Không đổi hành vi. |
| 4 Triển khai | 2026-12-12 | implementer: 7 bước plan, mỗi bước một commit (server: migration 0022, `ShortDayTracker`, route `/reminder`, harness; web: `ToolDefinition.banner`, `features/reminder`, badge, tiêu đề tab, banner, Web Notification, khối Nhắc log work; docs). Diễn giải ghi ở ADR-0044 và ADR-0017 mục "Ghi nhận khi triển khai (092)". E2e chưa chạy ở môi trường triển khai (không có trình duyệt): chạy lần đầu trên CI. |
| 4 Sửa sau CI | 2026-12-12 | implementer: (1) khối Nhắc log work bỏ vai trò region (`div`, không `aria-labelledby`): trùng tên vùng với banner → strict mode AC-9/10/11; (2) web: query nhắc tải lại thêm một lần khi tín hiệu/lần bắt kịp tới lúc nó đang tải (`REREAD_AFTER_IN_FLIGHT` ở `change-feed/topics.ts`) → AC-1/4/7 badge kẹt `counting`; (3) server: lần làm mới bị bỏ không phát tín hiệu (không thể lặp). Không đổi e2e, không re-lock. |
| 5 Verify | 2026-12-12 | CI a71624e: 6 e2e 092 đỏ (vùng trùng tên; badge kẹt `counting` khi tín hiệu đẩy đến lúc query đang tải). Sau sửa 1e59529..4d03234: local 370 file / 4758 unit, lock 42 file, build OK; CI 4d03234: 430 e2e xanh |
| 6 Review | 2026-12-12 | reviewer REQUEST CHANGES: 1 must-fix (vùng trùng tên, cũng là lỗi CI) đã sửa; nit lần làm mới bị bỏ đã sửa (không phát tín hiệu). Để lại nit: khoá localStorage đóng banner và đã báo không theo người (đúng D-8; trình duyệt dùng chung thì người sau không thấy banner đã bị người trước đóng), hai tab có thể cùng báo một lần (cùng `tag`), `ErrorComponent` chung rơi vào hàng banner (chỉ hình). |
