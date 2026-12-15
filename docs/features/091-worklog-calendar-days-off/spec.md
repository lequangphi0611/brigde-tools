# 091 — Lịch worklog tuần/tháng, ngày thiếu, ngày nghỉ

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: ngày làm việc, ngày thiếu giờ, ngày nghỉ theo người, lịch tuần/tháng; **một migration mới** cho ngày nghỉ). Dùng lại `ReadMyWorklogs.range` và `JiraGateway.listWorklogs` của 090 **không đổi**. Web: trang mới của tool, một link trên trang "Worklog theo ngày". Không đổi Identity & Access, kernel bí mật, translator, `packages/*`, port `JiraGateway`
- Cần UI: **có**: trang mới "Lịch worklog" `/worklog-assistant/calendar` (mọi người dùng được cấp tool, kể cả admin), **không thêm mục sidebar** (Câu hỏi 1); một link "Xem lịch" trên trang ngày của 090. Mục UI để trống chờ designer (yêu cầu ở D-11)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 091 (M1, cỡ M, phụ thuộc 090: "Lịch tuần/tháng: mỗi ngày một tổng; ngày thiếu = ngày làm việc (T2–T6, không tương lai, không phải ngày nghỉ) có tổng < 7h; người dùng tự đánh dấu / bỏ đánh dấu ngày nghỉ; bấm một ngày → trang ngày của 090"), Nhật ký quyết định (GATE 3: "lịch vẫn xem được mọi tháng"; badge 092 đếm từ ngày kết nối, không lùi quá tháng trước), "Điểm dừng" M0 ("GZ3 quá chậm (đọc một tháng không chấp nhận được): replan 090–092, vd thêm cache cục bộ hoặc thu hẹp cửa sổ lịch"), "Xong khi" của M1 ("Lịch đánh dấu đúng ngày thiếu; ngày nghỉ và T7/CN không bị tính"), "Sau MVP" (lịch nghỉ tự động: lễ, nghỉ phép). `vision.md`: quyết định 9 ("lịch tuần/tháng đánh dấu ngày <7h; ngày theo giờ VN; T7/CN không tính thiếu; ngày nghỉ user tự đánh dấu"), quyết định 12 (lịch nghỉ tự động sau MVP), bảng phạm vi "Giờ và lịch", thuật ngữ `ShortDay`, `DayOff`, G1, GZ3, R3. Spec 090 (ngày VN cố định UTC+7, `ReadMyWorklogs.range` 1–31 ngày, giới hạn đọc, không tổng một phần, query tắt + `refetch` vì luồng đẩy 052) + ADR-0044 "Bổ sung 090" và "Ghi nhận khi triển khai (090)".

## User story
Là một người dùng được cấp Worklog Assistant đã kết nối Jira bằng PAT (member hoặc admin), tôi muốn xem lịch theo tháng hoặc theo tuần với tổng giờ đã log của từng ngày, thấy ngay ngày làm việc nào thiếu giờ (< 7h), tự đánh dấu những ngày tôi nghỉ (phép, lễ) để chúng không bị tính thiếu, và bấm vào một ngày để xem chi tiết worklog ngày đó, để biết phải log bù ngày nào mà không phải mở từng ngày.

## Hiện trạng (dữ kiện, đọc repo 2026-12-11, nhánh `claude/code-run-oxqlbq`)
- **090 đã có (không đổi ở 091):** `ReadMyWorklogs.range(userId, from, to, { signal })` (application, `read-my-worklogs.ts`): kiểm khoảng `vnDateRangeOf` (from ≤ to ≤ hôm nay, ≤ 31 ngày) → `invalid_date`; `JiraCredentials.forUser` → `jira_url_not_set` / `not_connected` / `needs_reentry`; một lần `listWorklogs` cửa sổ `jqlWindowOf` (±1 ngày), hạn tổng 30 giây; 401 → `reportUnauthorized`; lỗi khác → `jira_read_failed` với `JiraReadFailureDto`; thành công trả `{ today, readAt, readTime, days: MyWorklogDay[] }` (mỗi ngày của khoảng một phần tử, `totalSeconds`, worklog đã lọc). Một dòng `[jira] WORKLOG_READ by= days=<n> …` mỗi lần gọi Jira. Domain `vn-date.ts`: `VnDate`, `parseVnDate` (≥ `2000-01-01`), `vnDateOf`, `addVnDays`, `vnDaysBetween`, `vnDatesOf`, `MAX_VN_RANGE_DAYS = 31`. **Chưa có**: thứ trong tuần, kỳ tháng/tuần, ngưỡng 7h, ngày nghỉ.
- **Giới hạn đọc (ADR-0044 "Bổ sung 090"):** một search `maxResults=50`, `total > 50` → `too_many_issues`; ≤ 5 trang × 1000 worklog mỗi ticket; tuần tự; 10 giây mỗi request; hạn tổng 30 giây; không cache; không kết quả một phần.
- **HTTP 090:** `GET /api/worklog-assistant/worklogs[?date=]` chỉ một ngày. Route `self` đã có cho kết nối Jira (`PUT/DELETE …/connection`).
- **Web:** nav của tool `["nav-worklog-day", "nav-worklog-home", "nav-worklog-jira-settings"]`; `activeOn` của `nav-worklog-day` là `["/worklog-assistant/day"]`. Trang ngày `features/day` đọc bằng query **tắt** (`enabled: false`, `gcTime: 0`) + `refetch`.
- **e2e đã khoá chạm nav:** `e2e/specs/088-worklog-tool-shell.spec.ts` dòng 141–142 và `e2e/specs/090-my-worklogs-by-day.spec.ts` dòng 926 và 944 so **danh sách testid nav** bằng `toEqual`. Thêm mục nav làm sai cả ba (Câu hỏi 1). `e2e/specs/049-sticky-shell-sidebar.spec.ts` (sidebar admin 720px < 450px) nhạy với số mục nav. Không spec khoá nào khẳng định danh sách link hay nội dung toàn bộ thanh ngày `worklog-day-bar` (chỉ `toHaveCount(0)` ở trạng thái Notice).
- **Harness:** `/__test__/reset` xoá mọi bảng bằng `clearAllTables` (bảng mới tự được xoá). `FakeJiraGateway.listWorklogs` đã giả lập ứng viên theo cửa sổ và `> 50` ứng viên → `too_many_issues` (090 D-10). Migration cuối: `0020-worklog-jira-connection.sql`.
- **GZ3 vẫn chưa đo** trên Jira công ty (090 Câu hỏi 16 là đối chiếu sau deploy).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 091. 092 (badge, tiêu đề tab, banner) sẽ dùng lại luật ngày thiếu và cách đọc theo kỳ của 091; 091 không làm nhắc.
2. **Đọc một tháng nhân số ticket ứng viên (GZ3 chưa đo).** Một tháng có cửa sổ JQL 33 ngày; người log trên nhiều ticket (kiểu A) có thể vượt **50 ticket ứng viên** của một lần đọc, và tổng thời gian có thể sát hạn 30 giây. Phương án đơn giản nhất không đổi cổng Jira: **mỗi kỳ hiển thị (tháng hoặc tuần) là đúng một lần `ReadMyWorklogs.range`**; tháng vượt giới hạn → lỗi có mã + đường thoát **Xem theo tuần** (một tuần = cửa sổ 9 ngày, ít ticket hơn). Đọc tháng thành nhiều tuần ở server, phân trang search hay cache đều tốn hơn hoặc đổi hành vi 090 (D-2, ADR-0044 "Bổ sung 091"). **Cần kiểm chứng** sau deploy (Câu hỏi 15).
3. **Ngày nghỉ lấy từ đâu.** Vision chốt "ngày nghỉ user tự đánh dấu" và "lịch nghỉ tự động (lễ, nghỉ phép) sau MVP". Danh sách lễ Việt Nam cố định không đơn giản (Tết âm lịch, ngày nghỉ bù thay đổi theo quyết định hằng năm → phải có người duy trì), danh sách do admin duy trì là thêm màn quản trị. Mặc định: **ngày nghỉ theo từng người, người dùng tự đánh dấu, kể cả ngày lễ**; không có danh sách chung (Câu hỏi 3).
4. **"Hôm nay" có tính thiếu không.** Roadmap chỉ loại "tương lai". Tính hôm nay là thiếu từ 00:00 làm lịch (và badge 092) báo thiếu suốt giờ làm việc. Mặc định: **hôm nay không tính thiếu** (trạng thái riêng "Hôm nay", vẫn hiện tổng); thành ngày thiếu từ 00:00 hôm sau (Câu hỏi 4). Nhắc trong ngày là việc của banner 092.
5. **Không thêm mục sidebar để khỏi khoá lại e2e.** Lối vào lịch là link "Xem lịch" trên trang "Worklog theo ngày" (trang dùng hằng ngày, đã đứng đầu nhóm), và mục `nav-worklog-day` sáng khi đang ở lịch (chỉ thêm `activeOn`). Phương án có mục nav riêng cần khoá lại 3 khẳng định đã nêu (Câu hỏi 1).
6. **Trạng thái ngày sau khi bấm Nghỉ.** Đánh dấu nghỉ không được gọi lại Jira (mỗi lần đọc tháng tốn nhiều request). Server trả cho mỗi ngày `baseStatus` (trạng thái khi không nghỉ, gồm luật 7h) và `dayOff`; trạng thái hiển thị = luật "nghỉ thắng mọi trạng thái trừ T7/CN", web áp lại sau khi lưu mà **không** lặp luật 7h ở web (D-3).
7. **Ngày trước khi vào công ty / trước khi kết nối Jira** hiện là ngày thiếu khi xem tháng cũ. Chấp nhận (lịch chỉ báo; giới hạn đếm thuộc 092).
8. **T7/CN làm bù** (một số năm có thứ Bảy làm bù) không bao giờ thiếu theo vision; ngoài phạm vi.
9. **Cỡ M, sát trần** (domain kỳ + trạng thái, migration + repository, 3 use case, 3 route, trang lịch hai chế độ, link trên trang ngày). Đường cắt định sẵn (Câu hỏi 14). Không cắt: luật ngày thiếu, ngày nghỉ theo người, một lần đọc mỗi kỳ, không tổng một phần.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Ngày làm việc, kỳ lịch (domain Worklog, hàm thuần, file `domain/worklog-calendar.ts`)
- Dùng nguyên ngày VN của 090 (UTC+7 cố định, `VnDate`, "hôm nay" = `vnDateOf(Clock.now())` ở server). Không `Intl`, không múi giờ tiến trình hay trình duyệt.
- **Thứ trong tuần** `vnWeekdayOf(date)`: `1` = Thứ Hai … `7` = Chủ Nhật (từ 00:00 UTC của chuỗi ngày, getter UTC). **Ngày làm việc** `isWorkday(date)` = thứ 1–5. Tuần bắt đầu **Thứ Hai**.
- **Kỳ lịch** `CalendarPeriod { view: "month" | "week", from, to }`:
  - `monthPeriodOf("YYYY-MM")`: `from` = ngày 1, `to` = ngày cuối tháng (28–31 ngày). Chuỗi tháng: `parseCalendarMonth` đúng `YYYY-MM`, tháng 01–12.
  - `weekPeriodOf(date)`: Thứ Hai … Chủ Nhật của tuần chứa `date` (7 ngày, có thể vắt hai tháng/hai năm).
  - **Kỳ hợp lệ:** `from ≥ 2000-01-01` và `from ≤ maxDate`, với `maxDate = hôm nay + 366 ngày` (`CALENDAR_MAX_AHEAD_DAYS = 366`, Câu hỏi 6). Tuần có Thứ Hai trước `2000-01-01` → không hợp lệ.
- **Phần đọc của kỳ** `readableRangeOf(period, today)` = `[from, min(to, today)]` nếu `from ≤ today`, không thì `null` (cả kỳ ở tương lai: không đọc Jira). Luôn ≤ 31 ngày nên `ReadMyWorklogs.range` nhận được.

### D-2. Đọc một kỳ: đúng một lần `ReadMyWorklogs.range`
- Mỗi lần mở / đổi kỳ / Làm mới / Thử lại = **một** `ReadMyWorklogs.range(userId, from, min(to, today))` (một `listWorklogs`, cửa sổ JQL ±1 ngày quanh phần đọc, cùng giới hạn và hạn 30 giây của 090). Tháng: cửa sổ tối đa 33 ngày; tuần: tối đa 9 ngày.
- Không đọc các ngày sau hôm nay. Kỳ toàn tương lai: không gọi Jira, nhưng vẫn kiểm trạng thái kết nối bằng `JiraCredentials.forUser` (cùng ba lỗi 409 như khi đọc), để trang có cùng trạng thái dù kỳ nào.
- **Không cache, không kết quả một phần** (như 090): lần đọc lỗi → không có lịch nào (không ngày nào có tổng). Không đọc tháng thành nhiều tuần, không phân trang search, không nâng trần 50 ticket (ADR-0044 "Bổ sung 091").
- **Đường thoát khi tháng quá lớn:** lỗi `too_many_issues` hoặc `unreachable timeout` ở chế độ tháng → Notice lỗi có thêm link "Xem theo tuần" tới tuần của `min(to, today)` (D-11).
- Dòng log: dùng nguyên `[jira] WORKLOG_READ` của 090 (`days=<n>` cho biết đọc tháng hay tuần); 091 không thêm dòng log nào.

### D-3. Ngày thiếu giờ, trạng thái ngày (domain, file `domain/worklog-calendar.ts`)
- Ngưỡng **7 giờ** = `SHORT_DAY_THRESHOLD_SECONDS = 25200`, cố định (vision: tối thiểu 7h/ngày; không cấu hình theo người ở 091). `totalSeconds < 25200` là thiếu; đúng 7h là đủ.
- `baseStatusOf(date, today, totalSeconds | null)` (trạng thái khi **không** xét ngày nghỉ), theo thứ tự:
  1. thứ 6–7 (T7/CN) → `weekend`;
  2. `date > today` → `future` (không có tổng);
  3. `date = today` → `today` (không tính thiếu, Câu hỏi 4);
  4. `totalSeconds < 25200` → `short`;
  5. còn lại → `ok`.
- `dayStatusOf(baseStatus, dayOff)` = `day_off` nếu `dayOff` và `baseStatus ≠ weekend`; không thì `baseStatus`. (Ngày nghỉ thắng `future`, `today`, `short`, `ok`.)
- **Ngày thiếu** (`ShortDay`) = ngày có `dayStatusOf = short`. T7/CN có worklog vẫn hiện tổng, không bao giờ thiếu hay "đủ".
- `calendarOf(period, today, dayTotals, daysOff)` → `days[]` (mỗi ngày của kỳ: `date`, `weekday`, `totalSeconds | null` (`null` khi tương lai), `dayOff`, `baseStatus`, `status`), `weeks[]` (mỗi tuần T2–CN giao với kỳ, cắt theo kỳ: `from`, `to`, `totalSeconds | null` = tổng các ngày ≤ hôm nay trong phần giao, `null` nếu cả phần giao ở tương lai), `totalSeconds` (tổng các ngày ≤ hôm nay của kỳ; `null` nếu cả kỳ ở tương lai). Số ngày thiếu **không** nằm trong DTO: web đếm `status = short` (đếm trạng thái, không cộng giờ) để cập nhật ngay sau khi bấm Nghỉ.

### D-4. Ngày nghỉ (`DayOff`, theo người)
- **Nguồn:** chỉ người dùng tự đánh dấu cho chính mình (Câu hỏi 3). Không danh sách lễ chung, không admin đánh dấu thay, không lấy từ Jira hay HR. Người duy trì: từng người dùng.
- **Luật** `dayOffDecisionOf(date, today)`: ngày hợp lệ `parseVnDate`, `≤ maxDate` (hôm nay + 366) → được; T7/CN → `not_a_workday`; sai dạng / trước 2000-01-01 / sau `maxDate` → `invalid_date`. Đánh dấu được cả ngày quá khứ (log bù) và tương lai (nghỉ phép đã biết trước, Câu hỏi 6).
- **Lưu:** bảng mới `worklog_day_off (user_id INTEGER CHECK (user_id > 0), day TEXT, created_at TEXT, PRIMARY KEY (user_id, day)) STRICT, WITHOUT ROWID`, migration kế tiếp sau `0020-worklog-jira-connection.sql` (dự kiến `0021-worklog-day-off.sql`). Không khoá ngoại sang `user_account` (như 0020). `created_at` ISO UTC từ `Clock`. Không lưu lý do nghỉ.
- **Đánh dấu / bỏ là idempotent:** đánh dấu ngày đã nghỉ, bỏ ngày chưa nghỉ → thành công, không lỗi.
- **Độc lập với Jira:** không cần kết nối Jira để lưu; không gọi Jira; gỡ liên kết Jira (089) hay xoá token không xoá ngày nghỉ; khoá tài khoản app giữ nguyên.
- Port `DayOffRepository` (application Worklog): `listBetween(userId, from, to): VnDate[]`, `mark(userId, date, at)`, `unmark(userId, date)`. Cài duy nhất bởi `SqliteDayOffRepository` (infrastructure Worklog).

### D-5. Use case (application Worklog)
- **`ReadWorklogCalendar.read(userId, query, { signal })`** (`read-worklog-calendar.ts`), `query` = `{ month }` | `{ week }` | `{}` (vắng → tháng của hôm nay):
  1. hôm nay từ `Clock`; kỳ từ query; sai → `invalid_period` (kèm `today`, `maxDate`), không gọi Jira;
  2. phần đọc `readableRangeOf`; có → `ReadMyWorklogs.range` (lỗi map nguyên: `jira_url_not_set` / `not_connected` / `needs_reentry` / `jira_read_failed`); không có → `JiraCredentials.forUser` chỉ để lấy trạng thái (không gọi Jira, không dùng token);
  3. `DayOffRepository.listBetween(userId, from, to)`;
  4. `calendarOf(...)`; `today` lấy từ kết quả `range` khi có (một mốc hôm nay cho cả response).
  - Không lưu gì, không cache, không ghi log riêng. Không bao giờ trả tổng khi lần đọc lỗi.
- **`SetDayOff.mark(userId, rawDate)` / `.unmark(userId, rawDate)`** (`day-off.ts`): `dayOffDecisionOf` → `invalid_date` (kèm `today`, `maxDate`) / `not_a_workday`; được thì `mark`/`unmark`. Trả `{ date, dayOff }`. Người được sửa luôn là `currentUserId`.

### D-6. HTTP (`/api/worklog-assistant/*`, qua `createApiRouter`, `Cache-Control: no-store`)
| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /calendar` | `read` | query strict: không khoá nào, hoặc đúng một trong `month=YYYY-MM` / `week=YYYY-MM-DD`, một lần | `200 WorklogCalendarDto` · `400 { error: "invalid_input" }` (khoá lạ, lặp, có cả `month` và `week`) · `400 { error: "invalid_period", today, maxDate }` · `409 { error: "jira_url_not_set" \| "not_connected" \| "needs_reentry" }` · `422 { error: "jira_read_failed", read: JiraReadFailureDto, today, maxDate }` (DTO của 090; `today`, `maxDate` thêm ở GATE 2 để web dựng thanh kỳ và link "Xem theo tuần") |
| `PUT /days-off/:date` | `self` | thân rỗng hoặc `{}` (khác → `400 invalid_input`) | `200 { date, dayOff: true }` · `400 { error: "invalid_date", today, maxDate }` · `400 { error: "not_a_workday" }` |
| `DELETE /days-off/:date` | `self` | không thân | `200 { date, dayOff: false }` · `400` như trên |

```ts
type DayBaseStatus = "weekend" | "future" | "today" | "short" | "ok";
type DayStatus = DayBaseStatus | "day_off";
type WorklogCalendarDto = {
  view: "month" | "week";
  from: string; to: string;          // YYYY-MM-DD, cả kỳ (có thể gồm ngày tương lai)
  today: string; maxDate: string;    // YYYY-MM-DD, giờ VN của server
  read: { readAt: string; readTime: string } | null;   // null khi cả kỳ ở tương lai (không gọi Jira)
  totalSeconds: number | null;       // tổng các ngày ≤ hôm nay; null khi cả kỳ ở tương lai
  weeks: Array<{ from: string; to: string; totalSeconds: number | null }>;
  days: Array<{ date: string; weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7; totalSeconds: number | null; dayOff: boolean; baseStatus: DayBaseStatus; status: DayStatus }>;
};
```
- Không có worklog từng dòng, khoá ticket, link Jira, tác giả, token, `jiraKey`/`jiraName` trong response lịch (chi tiết ở trang ngày 090). Response lịch không chứa địa chỉ Jira.
- `signal` của request truyền vào lần đọc Jira.
- `PUT`/`DELETE` không nhận `userId` hay định danh nào ngoài ngày trên đường dẫn. Admin cũng chỉ sửa ngày nghỉ của chính mình.

### D-7. Web
- Route mới `/worklog-assistant/calendar` (`requireTool`), search `month` | `week` tuỳ chọn, giữ nguyên văn (server quyết đúng/sai, như `?date=` của 090; URL không bị viết lại). Không có → tháng của hôm nay.
- **Không thêm mục nav** (Câu hỏi 1). `nav-worklog-day` thêm `"/worklog-assistant/calendar"` vào `activeOn` (sáng khi ở lịch). Trang mặc định `/` giữ nguyên (`landing`).
- **Trang ngày 090** thêm một link "Xem lịch" (`worklog-day-calendar-link`) tới `/worklog-assistant/calendar?month=<YYYY-MM của ngày đang xem>` (không biết ngày → không `month`). Không đổi gì khác của trang ngày (testid, copy, trạng thái, số lần đọc).
- Đọc lịch giống 090: query **tắt** (`enabled: false`, `gcTime: 0`, không `refetchOnWindowFocus`/`Reconnect`) + `refetch` một lần mỗi lần mở trang / đổi kỳ, Làm mới, Thử lại; luồng đẩy 052 không làm đọc lại. Query key `["worklog-assistant", "calendar", month ?? week ?? "current", view]`.
- Bấm Nghỉ: mutation `PUT`/`DELETE`; thành công → sửa ngày đó trong dữ liệu đang hiện: `dayOff` mới, `status = dayStatusOf(baseStatus, dayOff)` (hàm thuần web lặp đúng luật một dòng của D-3, có unit test), số ngày thiếu đếm lại; **không** đọc lại Jira, không invalidate query lịch. Lỗi → câu lỗi, ngày giữ nguyên.
- Nhãn kỳ, kỳ trước/sau, tuần neo khi đổi chế độ tính bằng số học UTC trên chuỗi `YYYY-MM-DD` server trả (như 090), không dùng đồng hồ hay múi giờ trình duyệt.
- **Đổi chế độ:** Tháng → Tuần: tuần chứa ngày neo = hôm nay nếu hôm nay trong kỳ, `to` nếu kỳ đã qua, `from` nếu kỳ ở tương lai. Tuần → Tháng: tháng của cùng ngày neo. "Hiện tại" (tháng này / tuần này): tháng → bỏ tham số; tuần → `?week=<today>`.
- Thời lượng dùng `formatWorklogDuration` của 090 (`Xh Ym`).

### D-8. Không cache, Jira là nguồn sự thật
Như 090 D-8. Xem lại khi có số đo `WORKLOG_READ days=28..31` (Câu hỏi 15): đọc tháng thường xuyên > ~10 giây hoặc `too_many_issues` → story riêng (cache tổng ngày, hoặc đọc theo tuần), không sửa trong 091.

### D-9. Log
Không dòng mới. Đọc lịch sinh `[jira] WORKLOG_READ` của 090. Đánh dấu nghỉ không ghi log (ngày nghỉ là dữ liệu cá nhân; không cần cho vận hành).

### D-10. Fake + hợp đồng harness e2e
- **Không thêm route harness.** Dùng lại: `POST /__test__/worklog-assistant/jira/worklogs` (dữ liệu worklog theo token; `> 50` ticket ứng viên trong cửa sổ → `too_many_issues`, đúng như 090 D-10), `GET /__test__/worklog-assistant/jira` (`worklogReads` đếm số lần đọc), `POST /__test__/clock` (hôm nay), `POST /__test__/worklog-assistant/jira/myself`.
- `POST /__test__/reset`: bảng `worklog_day_off` rỗng (tự có nhờ `clearAllTables`; ghi thêm vào `docs/architecture/testing-harness.md`).
- Ngày nghỉ trong e2e đặt qua UI hoặc API thật `PUT /api/worklog-assistant/days-off/:date` bằng phiên của người dùng (không route harness riêng).
- Hành vi các route harness của 088–090 giữ nguyên.

### D-11. Yêu cầu cho designer (không phải thiết kế)
- **Chỗ:** trang mới `/worklog-assistant/calendar`, h1 đề xuất "Lịch worklog". Không mục sidebar mới; khi ở trang này `nav-worklog-day` sáng. Link "Xem lịch" trên trang ngày 090 (vị trí designer chọn trong thanh ngày hoặc cạnh nhãn ngày; không đổi phần tử, copy hay testid nào đang có của trang ngày). Giữ 049 (không đổi sidebar).
- **Thanh kỳ:** chuyển chế độ "Tháng" | "Tuần" (nhóm hai lựa chọn, có trạng thái đang chọn bằng chữ/aria, không chỉ màu); nhãn kỳ ("Tháng 12/2026"; tuần: "07/12 – 13/12/2026", vắt năm "28/12/2026 – 03/01/2027"); nút "Tháng trước"/"Tháng sau" hoặc "Tuần trước"/"Tuần sau" (vô hiệu khi kỳ kế tiếp ngoài `[2000-01-01, maxDate]`), "Tháng này"/"Tuần này" (vô hiệu khi đang ở kỳ chứa hôm nay); câu nhỏ "Ngày tính theo giờ Việt Nam (UTC+7)." Đang đọc → mọi nút kỳ và chế độ vô hiệu (mỗi lần đổi kỳ đọc Jira đúng một lần).
- **Tóm tắt:** "Tổng: 41h 29m" (tổng tới hôm nay; kỳ toàn tương lai thì không có dòng tổng) · "3 ngày thiếu" (0 → câu "Không có ngày thiếu") · "Cập nhật lúc HH:mm" + "Làm mới" (kỳ toàn tương lai: không có, vì không đọc Jira).
- **Lưới:** 7 cột T2 … CN + cột "Tổng tuần"; mỗi hàng một tuần. Chế độ tháng: ô của ngày ngoài tháng để trống (không tổng, không nút); "Tổng tuần" chỉ tính ngày trong tháng (ghi chú nhỏ). Chế độ tuần: một hàng 7 ngày (có thể vắt hai tháng). Mỗi ô: số ngày (`DD`, ô đầu tháng/ô vắt tháng có `DD/MM`), tổng (`Xh Ym`; `0h` khi trống; ngày tương lai không tổng), **nhãn trạng thái bằng chữ**: "Thiếu" (`short`, nhấn mạnh bằng token cảnh báo), "Đủ" (`ok`), "Nghỉ" (`day_off`), "Hôm nay" (`today`), "Cuối tuần" (`weekend`, nhạt), tương lai không nhãn. Ngày ≤ hôm nay là link tới `/worklog-assistant/day?date=<ngày>` (tên truy cập gồm thứ, ngày, tổng, trạng thái); ngày tương lai không link.
- **Nút ngày nghỉ** trên mọi ô ngày làm việc (T2–T6, kể cả hôm nay và tương lai tới `maxDate`): "Nghỉ" ↔ "Bỏ nghỉ" (toggle `aria-pressed`, `aria-label` "Đánh dấu nghỉ Thứ Năm, 03/12/2026" / "Bỏ đánh dấu nghỉ …"); T7/CN không có nút. Không đặt nút lồng trong link. Đang lưu → nút đó `disabled aria-busy`; đang đọc lịch → mọi nút Nghỉ vô hiệu. Lỗi lưu → một dòng lỗi `role="alert"` trên lưới, ô giữ nguyên.
- **Chú giải** trạng thái (chữ + màu), một dòng: ngày thiếu = ngày làm việc dưới 7 giờ, không tính T7/CN, ngày nghỉ, hôm nay và ngày tương lai.
- **Trạng thái trang:** đang đọc lần đầu ("Đang đọc worklog từ Jira… Có thể mất tới 30 giây.", không lưới) · ready (có lưới) · Làm mới (giữ lưới cũ, nút "Đang làm mới…", mọi nút kỳ và Nghỉ vô hiệu) · `unset` / `not_connected` / `needs_reentry` (Notice + link tới `/worklog-assistant`, dùng lại câu chữ 090 thay "worklog" bằng "lịch worklog" nếu cần; 401 khi đọc → `needs_reentry`) · lỗi đọc theo `kind` (không lưới, không tổng, "Thử lại"; dùng lại bảng câu lỗi 090 nhưng câu `too_many_issues` nói "trong kỳ này (kể cả một ngày trước và sau)" thay "trong 3 ngày quanh ngày này"; ở chế độ tháng, `too_many_issues` và `unreachable timeout` có thêm link "Xem theo tuần" tới tuần neo) · kỳ không hợp lệ (Notice + "Về tháng này") · app không phản hồi · 720px (cột ô ~70px: tổng xuống dòng dưới số ngày, nhãn trạng thái có thể rút gọn thành biểu tượng **kèm** chữ ẩn cho trình đọc màn hình) · theme tối.
- **`data-testid` đề xuất** (chốt ở design): `worklog-day-calendar-link` (trang ngày); `worklog-calendar` (`data-state` = loading / ready / unset / not_connected / needs_reentry / error / invalid_period; `data-view`; `data-from`; `data-to`), `worklog-calendar-view-month`, `worklog-calendar-view-week`, `worklog-calendar-label`, `worklog-calendar-prev`, `worklog-calendar-next`, `worklog-calendar-current`, `worklog-calendar-tz-note`, `worklog-calendar-total` (`data-seconds`), `worklog-calendar-short-count` (`data-count`), `worklog-calendar-read-at`, `worklog-calendar-refresh`, `worklog-calendar-grid`, `worklog-calendar-week` (`data-from`), `worklog-calendar-week-total` (`data-seconds`), `worklog-calendar-day` (`data-date`, `data-status`, `data-day-off`, `data-seconds`; ô ngoài tháng không có testid này), `worklog-calendar-day-link`, `worklog-calendar-day-total`, `worklog-calendar-day-status`, `worklog-calendar-day-off-toggle`, `worklog-calendar-day-off-error`, `worklog-calendar-legend`, `worklog-calendar-loading`, `worklog-calendar-notice` (`data-reason`), `worklog-calendar-connect-link`, `worklog-calendar-error` (`data-kind`, `data-status`, `data-reason`), `worklog-calendar-retry`, `worklog-calendar-week-fallback`, `worklog-calendar-invalid`, `worklog-calendar-back-current`.
- **a11y:** lưới là `table` (hàng tuần, `th scope="col"` T2…CN + "Tổng tuần", có `caption`/`aria-labelledby` nhãn kỳ) hoặc `role="grid"` nếu designer có lý do; trạng thái luôn có chữ; đang đọc `role="status" aria-busy`; lỗi `role="alert"`.

## Acceptance criteria
Nhân vật và dữ liệu dùng chung (e2e): như 090: địa chỉ Jira `https://jira.e2e.test`; member "mai" chỉ được cấp worklog-assistant, đã kết nối bằng token giả `T_MAI` (`myself` → `{ key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" }`); "an" là người Jira khác (`JIRAUSER10102`). Đồng hồ server `2026-12-11T03:00:00Z` (= 10:00 **thứ Sáu 11/12/2026** giờ VN) trừ khi nói khác; trình duyệt ở múi giờ `America/Los_Angeles` cả file. `maxDate` = `2027-12-12`. Tháng 12/2026: 01/12 là thứ Ba; lưới tháng có 5 hàng tuần bắt đầu 30/11, 07/12, 14/12, 21/12, 28/12.

Dữ liệu `DATA_CAL` (T_MAI, `jqlOffsetMinutes` mặc định), worklog của mai trừ khi ghi "an":
| Ticket | started | giây | Ghi chú |
|---|---|---|---|
| `CAL-3` | `2026-11-30T23:30:00.000+0700` | 3600 | thuộc 30/11 |
| `CAL-1` | `2026-12-01T09:00:00.000+0700` | 25200 | đúng 7h → Đủ |
| `CAL-2` | `2026-12-02T09:00:00.000+0700` | 25140 | 6h 59m → Thiếu |
| `CAL-1` | `2026-12-05T10:00:00.000+0700` | 7200 | thứ Bảy |
| `CAL-1` | `2026-12-07T09:00:00.000+0700` | 14400 | |
| `OPS-7` | `2026-12-07T14:00:00.000+0700` | 14400 | |
| `OPS-7` (an) | `2026-12-07T08:00:00.000+0700` | 28800 | của an, không tính |
| `CAL-2` | `2026-12-08T09:00:00.000+0700` | 14400 | |
| `CAL-2` | `2026-12-08T23:30:00.000+0700` | 10800 | kéo qua nửa đêm, cả 3h thuộc 08/12 |
| `CAL-1` | `2026-12-10T09:00:00.000+0700` | 27000 | 7h 30m |
| `CAL-1` | `2026-12-11T09:00:00.000+0700` | 10800 | hôm nay 3h |
| `CAL-1` | `2026-12-12T00:30:00.000+0700` | 1800 | ngày tương lai, không bao giờ hiện |

Kết quả tháng 12/2026: 01 Đủ 7h · 02 Thiếu 6h 59m · 03 Thiếu 0h · 04 Thiếu 0h · 05 Cuối tuần 2h · 06 Cuối tuần 0h · 07 Đủ 8h · 08 Đủ 7h · 09 Thiếu 0h · 10 Đủ 7h 30m · 11 Hôm nay 3h · 12–31 tương lai. Tổng tháng **41h 29m** (149340 giây); **4 ngày thiếu** (02, 03, 04, 09). Tổng tuần: 30/11–06/12 (chỉ phần trong tháng 01–06) **15h 59m** (57540); 07–13/12 **25h 30m** (91800); ba tuần sau không có tổng.

```gherkin
Scenario: AC-1 Mở lịch tháng từ trang ngày
  Given mai đã kết nối, dữ liệu DATA_CAL
  When mai mở /worklog-assistant/day rồi bấm link "Xem lịch"
  Then URL là /worklog-assistant/calendar?month=2026-12, trang ở trạng thái ready, chế độ Tháng, nhãn "Tháng 12/2026"
  And mục nav-worklog-day có aria-current="page"; danh sách mục nav của tool không đổi
  And lưới có 5 hàng tuần; ô 30/11 và 01–03/01 không phải ô ngày
  And mỗi ô ngày 01–11/12 có tổng và nhãn trạng thái đúng như "Kết quả tháng 12/2026"; ô 12–31/12 không có tổng, không có nhãn trạng thái, không phải link
  And tổng là "41h 29m" (data-seconds=149340), "4 ngày thiếu", tổng tuần "15h 59m" và "25h 30m"
  And worklog của an (07/12) và worklog 12/12 không được tính
  And GET /api/worklog-assistant/calendar?month=2026-12 trả view "month", from "2026-12-01", to "2026-12-31", today "2026-12-11", maxDate "2027-12-12", 31 phần tử days
  And worklogReads tăng đúng 1 khi mở lịch

Scenario: AC-2 Luật ngày thiếu
  Given dữ liệu DATA_CAL
  When mai mở lịch tháng 12/2026
  Then 01/12 (đúng 25200 giây) là "Đủ", 02/12 (25140 giây) là "Thiếu"
  And 05/12 (thứ Bảy, 2h) là "Cuối tuần", không phải "Thiếu" hay "Đủ"; 06/12 (Chủ Nhật, 0h) là "Cuối tuần"
  And 08/12 là "Đủ" 7h (worklog 23:30 kéo qua nửa đêm tính cả cho 08/12) và 09/12 là "Thiếu" 0h
  And 11/12 (hôm nay, 3h) là "Hôm nay", không phải "Thiếu"
  And API trả cho 11/12 baseStatus "today", cho 12/12 baseStatus "future" và totalSeconds null

Scenario: AC-3 Đánh dấu và bỏ đánh dấu ngày nghỉ
  Given dữ liệu DATA_CAL, mai đang xem lịch tháng 12/2026
  When mai bấm "Nghỉ" ở ô 04/12
  Then ô 04/12 thành "Nghỉ" (data-day-off="true", tổng vẫn "0h"), số ngày thiếu thành "3 ngày thiếu", tổng tháng giữ "41h 29m"
  And worklogReads không tăng
  When mai tải lại trang
  Then ô 04/12 vẫn là "Nghỉ", "3 ngày thiếu" (worklogReads tăng đúng 1 do tải lại)
  When mai bấm "Bỏ nghỉ" ở ô 04/12
  Then ô 04/12 về "Thiếu", "4 ngày thiếu"; worklogReads không tăng
  And đánh dấu "Nghỉ" ở 01/12 (đủ giờ) cho trạng thái "Nghỉ" và tổng vẫn "7h"; đánh dấu ở 11/12 (hôm nay) cho "Nghỉ"
  And ô 05/12 và 06/12 (T7/CN) không có nút Nghỉ
  And PUT /api/worklog-assistant/days-off/2026-12-05 trả 400 { error: "not_a_workday" }
  And PUT hai lần cùng ngày và DELETE ngày chưa nghỉ đều trả 200 (idempotent)

Scenario: AC-4 Ngày nghỉ là của từng người
  Given an được cấp tool, đã kết nối bằng token giả T_AN, an đánh dấu nghỉ 03/12/2026 qua API
  When mai mở lịch tháng 12/2026
  Then ô 03/12 của mai vẫn là "Thiếu"
  And PUT /api/worklog-assistant/days-off/2026-12-03 kèm thân { "userId": <id của an> } trả 400 invalid_input; ngày nghỉ của an không đổi

Scenario: AC-5 Bấm một ngày mở trang ngày của 090
  Given dữ liệu DATA_CAL, mai đang xem lịch tháng 12/2026
  When mai bấm ô 07/12
  Then URL là /worklog-assistant/day?date=2026-12-07, trang ngày ở trạng thái ready với tổng "8h" và hai dòng của mai
  And ô 12/12 trên lịch không có link

Scenario: AC-6 Chuyển tháng, tháng tương lai, đánh dấu nghỉ trước
  Given dữ liệu DATA_CAL, mai đang xem lịch tháng 12/2026
  When mai bấm "Tháng trước"
  Then URL có ?month=2026-11, nhãn "Tháng 11/2026", 30/11 là "Thiếu" 1h, cả 21 ngày làm việc của tháng 11 là "Thiếu", tổng "1h"; worklogReads tăng đúng 1
  When mai bấm "Tháng sau" hai lần
  Then URL có ?month=2027-01; mọi ô ngày làm việc không có tổng; không có dòng tổng và không có "Cập nhật lúc"; worklogReads không tăng ở lần sang tháng 1/2027
  When mai bấm "Nghỉ" ở ô 04/01/2027
  Then ô đó là "Nghỉ"; tải lại vẫn là "Nghỉ"; worklogReads không tăng
  When mai bấm "Tháng này"
  Then URL là /worklog-assistant/calendar (không tham số), nhãn "Tháng 12/2026"
  And mở thẳng ?month=2027-12 được (tháng chứa maxDate), nút "Tháng sau" vô hiệu ở đó

Scenario: AC-7 Xem theo tuần
  Given dữ liệu DATA_CAL, mai đang xem lịch tháng 12/2026
  When mai chọn chế độ "Tuần"
  Then URL có ?week=2026-12-11, nhãn "07/12 – 13/12/2026", một hàng 7 ô 07–13/12, tổng "25h 30m", "1 ngày thiếu" (09/12), 12–13/12 không có tổng; worklogReads tăng đúng 1
  When mai bấm "Tuần trước"
  Then nhãn "30/11 – 06/12/2026", ô 30/11 là "Thiếu" 1h, tổng "16h 59m" (61140), "4 ngày thiếu" (30/11, 02/12, 03/12, 04/12; test này không đánh dấu nghỉ)
  And GET /api/worklog-assistant/calendar?week=2026-12-03 trả from "2026-11-30", to "2026-12-06"
  When mai chọn chế độ "Tháng"
  Then URL có ?month=2026-11 hoặc ?month=2026-12 theo ngày neo của D-7 (tuần đã qua → tháng của 06/12 là 2026-12)

Scenario: AC-8 Tháng quá nhiều ticket → đường thoát theo tuần
  Given dữ liệu T_MAI có 51 ticket BIG-1…BIG-51, mỗi ticket một worklog 1h của mai: 30 ticket rải 01–04/12, 21 ticket rải 07–11/12
  When mai mở lịch tháng 12/2026
  Then trang ở trạng thái error, data-kind="too_many_issues", không có lưới, không có tổng, có "Thử lại" và link "Xem theo tuần"
  When mai bấm "Xem theo tuần"
  Then URL có ?week=2026-12-11, chế độ Tuần, trạng thái ready, tổng "21h"

Scenario: AC-9 Lỗi đọc Jira không bao giờ cho lịch một phần
  Given T_MAI có kịch bản lỗi lần lượt: status 429, unreachable timeout, status 401
  When mai mở lịch tháng 12/2026 với từng kịch bản
  Then 429: trạng thái error data-kind="http" data-status="429", không lưới, không tổng, không ô ngày; "Thử lại" đọc lại đúng một lần
  And timeout: data-kind="unreachable" data-reason="timeout", có link "Xem theo tuần"
  And 401: trạng thái needs_reentry (Notice + link tới /worklog-assistant); lần mở sau trả 409 needs_reentry, không gọi Jira

Scenario: AC-10 Chưa đặt địa chỉ / chưa kết nối / cần nhập lại
  Given lần lượt: chưa đặt địa chỉ Jira; mai chưa lưu token; token của mai đã bị Jira từ chối
  When mai mở /worklog-assistant/calendar và /worklog-assistant/calendar?month=2027-01
  Then trang ở trạng thái unset / not_connected / needs_reentry với Notice và link tới /worklog-assistant, không có lưới
  And API trả 409 tương ứng; worklogReads không tăng

Scenario: AC-11 Kỳ không hợp lệ
  When mai mở /worklog-assistant/calendar với lần lượt ?month=2026-13, ?month=1999-12, ?month=2028-01, ?week=2026-02-30, ?week=2000-01-01
  Then trang ở trạng thái invalid_period, có link "Về tháng này" tới /worklog-assistant/calendar; worklogReads không tăng
  And API trả 400 { error: "invalid_period", today: "2026-12-11", maxDate: "2027-12-12" }
  And ?month=2026-12&week=2026-12-07, ?month=2026-12&month=2026-11, ?userId=1 trả 400 { error: "invalid_input" }
  And PUT /api/worklog-assistant/days-off/2027-12-13, /1999-12-31, /2026-02-30 trả 400 { error: "invalid_date", today: "2026-12-11", maxDate: "2027-12-12" }

Scenario: AC-12 Đọc Jira đúng một lần mỗi lần cần
  Given dữ liệu DATA_CAL
  Then mở trang, đổi kỳ, đổi chế độ, Làm mới, Thử lại: mỗi lần worklogReads tăng đúng 1
  And focus lại cửa sổ, đánh dấu/bỏ nghỉ, mở/nối lại luồng đẩy: worklogReads không tăng
  And trong lúc đang đọc: nút kỳ, nút chế độ và mọi nút Nghỉ bị vô hiệu
  And Làm mới giữ lưới cũ tới khi có kết quả mới

Scenario: AC-13 "Hôm nay" và tháng hiện tại theo giờ VN của server
  Given trình duyệt ở America/Los_Angeles và đồng hồ server 2026-11-30T17:30:00Z (00:30 ngày 01/12/2026 giờ VN; ở LA vẫn là 30/11)
  When mai mở /worklog-assistant/calendar
  Then nhãn là "Tháng 12/2026", 01/12 là "Hôm nay", 02–31/12 là tương lai
  And GET /api/worklog-assistant/calendar trả today "2026-12-01"

Scenario: AC-14 Quyền và không lộ dữ liệu
  Then response của GET /calendar không chứa token, "JIRAUSER101", "mai.jira-zq", "Mai Nguyen (Jira)", "jira.e2e.test", khoá ticket hay summary
  And người không được cấp tool mở /worklog-assistant/calendar thấy trang chưa được cấp quyền; GET /calendar và PUT/DELETE /days-off trả 403 forbidden
  And admin mở lịch thấy lịch và ngày nghỉ của chính admin (dữ liệu worklog của token admin), không thấy ngày nghỉ của mai
```

```gherkin
Scenario: AC-15 Domain lịch (unit)
  Then vnWeekdayOf đúng cho 2026-12-01 (2), 2026-12-06 (7), 2000-01-01 (6), 29/02/2028
  And monthPeriodOf cho 28/29/30/31 ngày; weekPeriodOf vắt tháng (2026-12-03 → 30/11–06/12) và vắt năm (2026-12-31 → 28/12–03/01/2027)
  And kỳ không hợp lệ khi from < 2000-01-01 hoặc from > hôm nay + 366; tháng sai dạng (2026-1, 2026-00, 2026-13) bị từ chối
  And readableRangeOf: kỳ đã qua → [from, to]; kỳ chứa hôm nay → [from, today]; kỳ tương lai → null; luôn ≤ 31 ngày
  And bảng baseStatusOf/dayStatusOf đủ mọi tổ hợp (T7/CN có/không nghỉ, tương lai có/không nghỉ, hôm nay, 25199/25200 giây)
  And calendarOf: weeks cắt theo kỳ, tổng tuần/kỳ chỉ cộng ngày ≤ hôm nay, null khi toàn tương lai
  And kết quả giống nhau khi chạy với TZ khác nhau (UTC, Asia/Ho_Chi_Minh, America/Los_Angeles)

Scenario: AC-16 Use case ReadWorklogCalendar (unit)
  Then gọi ReadMyWorklogs.range đúng một lần với [from, min(to, today)]; kỳ tương lai không gọi gateway nhưng trả lỗi 409 tương ứng khi chưa kết nối
  And lỗi của range map nguyên (gồm unauthorized → kết nối thành needs_reentry); lỗi thì không đọc DayOffRepository và không có tổng
  And ngày nghỉ của người khác không ảnh hưởng; today của response là today của lần đọc
  And không ghi dòng log nào ngoài WORKLOG_READ của 090

Scenario: AC-17 Ngày nghỉ: use case, repository, migration (unit)
  Then SetDayOff.mark/unmark idempotent, từ chối T7/CN (not_a_workday), ngày sai/ngoài [2000-01-01, hôm nay + 366] (invalid_date kèm today, maxDate)
  And SqliteDayOffRepository: listBetween theo người và khoảng (đầu, cuối gồm cả hai), mark lần hai không lỗi, unmark ngày chưa có không lỗi; created_at từ Clock
  And migration mới chạy trên schema 0020, không sửa migration cũ; schemaVersion tăng 1

Scenario: AC-18 Route và luật kiến trúc (unit)
  Then api-route.test.ts có thêm đúng GET /api/worklog-assistant/calendar { access: "read" }, PUT và DELETE /api/worklog-assistant/days-off/:date { access: "self" }, response no-store
  And query/thân strict như D-6; lỗi map đúng status
  And L17 mở rộng: DayOffRepository chỉ khai ở application Worklog, chỉ cài bởi SqliteDayOffRepository; .listWorklogs( trong application vẫn chỉ ở read-my-worklogs.ts; ReadWorklogCalendar không import gateway
  And route và hành vi của GET /api/worklog-assistant/worklogs (090) không đổi

Scenario: AC-19 Logic web (unit)
  Then nhãn kỳ (tháng, tuần, vắt năm), kỳ trước/sau, nút vô hiệu ở biên 2000-01-01 và maxDate, ngày neo khi đổi chế độ, link "Xem theo tuần"
  And dayStatusOf web khớp bảng D-3 cho mọi baseStatus × dayOff; đếm ngày thiếu sau khi bấm Nghỉ
  And không dùng Date.now hay múi giờ trình duyệt (chạy với TZ khác nhau cho cùng kết quả)

Scenario: AC-20 Harness
  Then POST /__test__/reset xoá mọi ngày nghỉ; các route /__test__/worklog-assistant/jira* của 088–090 giữ nguyên hành vi
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-14 | e2e | `e2e/specs/091-worklog-calendar-days-off.spec.ts` (tạo ở bước 3) |
| AC-15 | unit | domain `worklog-calendar.test.ts`, `day-off.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/` |
| AC-16, AC-17 | unit | application `read-worklog-calendar.test.ts`, `day-off.test.ts`; infrastructure `sqlite-day-off-repository.test.ts`; test migration có sẵn |
| AC-18 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts` (L17), `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.test.ts` |
| AC-19 | unit | `features/calendar/*-logic.test.ts` dưới `apps/app/web/src/tools/worklog-assistant/` |
| AC-20 | unit + e2e | `apps/app/src/tools/worklog-assistant/test-harness/routes.test.ts`; e2e qua fixture |
| 088, 089, 090, 049 | e2e đã khoá | phải xanh, **không re-lock** |

Tổng: 20 AC (14 e2e + 6 unit/harness).

> Ghi chú cho e2e-writer: AC-7 không đánh dấu ngày nghỉ (dữ liệu tách khỏi AC-3), nên số ngày thiếu theo bảng dữ liệu chung.

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Ngày làm việc (`isWorkday`, `vnWeekdayOf`), Ngày thiếu giờ (`ShortDay`, `SHORT_DAY_THRESHOLD_SECONDS`, `baseStatusOf`, `dayStatusOf`), Ngày nghỉ (`DayOff`, `DayOffRepository`, `SetDayOff`), Kỳ lịch (`CalendarPeriod`, `monthPeriodOf`, `weekPeriodOf`, `CALENDAR_MAX_AHEAD_DAYS`), Lịch worklog (`ReadWorklogCalendar`, `calendarOf`). Dòng "Tổng giờ ngày" bỏ câu "Ngưỡng 7h và ngày thiếu thuộc 091" (trỏ sang thuật ngữ mới).
- **Aggregate / invariant:** `DayOff` theo người (khoá `user_id + day`), không aggregate phức tạp. Invariant: ngày nghỉ chỉ T2–T6, trong `[2000-01-01, hôm nay + 366]`, chỉ chính chủ sửa; ngày thiếu = T2–T6, không nghỉ, trước hôm nay, tổng < 7h; mỗi kỳ hiển thị là đúng một lần đọc Jira (hoặc không lần nào nếu toàn tương lai); lỗi đọc → không tổng nào. Không domain event (092 đọc lại theo nhu cầu).
- **Port:** `DayOffRepository` (mới, application Worklog). `JiraGateway` không đổi.
- **Migration:** một file mới (bảng `worklog_day_off`).
- **ADR:** sửa ADR-0044, thêm mục **"Bổ sung 091" (Proposed)**: mỗi kỳ lịch là một lần `range`, không đổi giới hạn cổng, đường thoát theo tuần, kỳ tương lai không gọi Jira; ngày nghỉ là dữ liệu cục bộ theo người.
- `docs/domain/bounded-contexts/worklog.md`: thêm Model/Invariant (091, đề xuất). `docs/domain/context-map.md`: dòng Worklog thêm lịch + ngày nghỉ.

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-11.)_

- **Canvas:** https://claude.ai/artifact/1Y4iSRqg4e4Hwd52y3Wss2 (design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; artboard `<url>#artboard-<tên>`; dùng chung `bt.css` chép từ canvas 090 + một khối "091"). Canvas 088–090 giữ nguyên, không sửa.
- **Artboard (15):** Main (UI-1 tháng 12/2026 · ready · 4 ngày thiếu, đúng DATA_CAL); MonthDayOff (đã Nghỉ 04/12 · 3 ngày thiếu · 03/12 đang lưu); DayOffSaveError (lỗi lưu ngày nghỉ); MonthPastRefreshing (tháng 11/2026 · đang làm mới · 21 ngày thiếu); MonthFuture (tháng 1/2027 toàn tương lai · nghỉ trước 01/01, 04/01); Week (07/12 – 13/12/2026 · 1 ngày thiếu); WeekCrossYear (28/12/2026 – 03/01/2027); Loading (đang đọc lần đầu); ErrorMonthFallback (too_many_issues và timeout ở chế độ Tháng · Thử lại + Xem theo tuần); ErrorWeek (429 ở chế độ Tuần · chỉ Thử lại); ConnectionNotices (unset / not_connected / needs_reentry); InvalidPeriod (kỳ không hợp lệ); DayPageLink (UI-2 trang ngày 090 + link "Xem lịch"); Narrow720Admin (UI-3 720px · admin · sidebar ngang 049); MonthDark (UI-3 theme tối · admin).

### Bố cục
- **Sidebar:** không đổi (không mục mới). Ở `/worklog-assistant/calendar` mục `nav-worklog-day` có `aria-current="page"` (thêm route vào `activeOn`). Admin vẫn thấy đủ ba mục; 049 không đổi vì sidebar không đổi.
- **Trang `/worklog-assistant/calendar`:** `PageLayout data-testid="worklog-calendar" data-state="loading|ready|unset|not_connected|needs_reentry|error|invalid_period" data-view="month|week"` (`data-view` luôn có: URL có `week` → `week`, khác → `month`; `data-from`/`data-to` = `from`/`to` của response, chỉ khi `ready`). `TopbarTitle` (h1) "Lịch worklog". Thân là cột `gap` `--space-6`, rộng tối đa `--content-max` (như 090): thanh kỳ, rồi khối lịch. Ba trạng thái kết nối và `invalid_period` chỉ có một Notice (không thanh kỳ, không khối).
- **Thanh kỳ (`worklog-calendar-bar`, cột `gap` `--space-2`, dáng thanh ngày 090):**
  1. h2 `t-title-section` (`worklog-calendar-label`, `id` đặt tên bảng): "Tháng 12/2026" / "07/12 – 13/12/2026" / "28/12/2026 – 03/01/2027". Chưa biết kỳ (đang tải hoặc lỗi khi URL không có tham số và chưa biết `today`): "Tháng này".
  2. Hàng điều khiển flex `wrap`, `gap` `--space-2` `--space-4`:
     - Nhóm chế độ `role="group" aria-label="Chế độ xem lịch"`: hộp viền 1px `--border-strong`, `--radius-md`, hai `button` cao 30px (tổng 32 = `--control-h`) "Tháng" (`worklog-calendar-view-month`), "Tuần" (`worklog-calendar-view-week`), ngăn bằng vạch 1px `--border-strong`. Đang chọn: `aria-pressed="true"`, nền `--ai-soft`, chữ `--ai` 600 và `IconCheck` trước chữ (dấu hiệu không chỉ bằng màu); còn lại `aria-pressed="false"`, nền `--bg`, chữ `--ink-muted` 500 13/20. Bấm nút đang chọn không làm gì.
     - Nhóm kỳ `role="group" aria-label="Chọn kỳ xem lịch"`: Button secondary "Tháng trước"/"Tuần trước" (`IconChevronLeft` trước chữ, `worklog-calendar-prev`), "Tháng sau"/"Tuần sau" (`IconChevronRight` sau chữ, `worklog-calendar-next`), "Tháng này"/"Tuần này" (`worklog-calendar-current`). `aria-label` của nút trước/sau khi bật: "Tháng trước: Tháng 11/2026", "Tuần sau: 14/12 – 20/12/2026" (như 090); nút vô hiệu không có `aria-label`.
  3. `p.t-meta` muted (`worklog-calendar-tz-note`) "Ngày tính theo giờ Việt Nam (UTC+7)."
- **Luật thanh kỳ (hàm thuần, vd `calendar-bar-logic.ts`):** đang đọc (lần đầu hoặc Làm mới) → hai nút chế độ và ba nút kỳ `disabled`. Có `today`/`maxDate`: trước vô hiệu khi `from` của kỳ trước < `2000-01-01`; sau vô hiệu khi `from` của kỳ sau > `maxDate`; hiện tại vô hiệu khi kỳ chứa `today`. Kỳ trước/sau và tuần neo tính bằng số học UTC trên chuỗi (D-7). "Tháng này" → bỏ tham số; "Tuần này" → `?week=<today>`; "Tuần" (từ tháng) → `?week=<ngày neo>`; "Tháng" (từ tuần) → `?month=<YYYY-MM của ngày neo>` (D-7).
- **Khối lịch (`worklog-calendar-summary`, `section.block` như 088–090, `aria-labelledby` dòng tổng; kỳ toàn tương lai thì trỏ h2):**
  1. Hàng tóm tắt flex `wrap` `gap` `--space-2` `--space-4`: `p` tổng (`worklog-calendar-total`, `data-seconds`) 600 24/32 `tabular-nums` "Tổng: 41h 29m"; nhãn số ngày thiếu (`worklog-calendar-short-count`, `data-count`) dạng `StatusBadge` tone `warning` "4 ngày thiếu", hoặc tone `ok` "Không có ngày thiếu"; bên phải (`margin-left: auto`) `p.t-meta` muted "Cập nhật lúc HH:mm" (`worklog-calendar-read-at`, `readTime`) + Button secondary `IconRetry` "Làm mới" (`worklog-calendar-refresh`). **Kỳ toàn tương lai:** cả hàng thay bằng một `p.t-body` muted (`worklog-calendar-future-note`); không tổng, không số ngày thiếu, không "Cập nhật lúc", không Làm mới.
  2. Lỗi lưu ngày nghỉ (khi có): `p.t-meta` `role="alert"` chữ `--status-failed`, `IconWarn` trước (`worklog-calendar-day-off-error`), giữa hàng tóm tắt và lưới. Mất khi lần lưu sau thành công hoặc khi đọc lại kỳ.
  3. Lưới: `table` (`worklog-calendar-grid`, `aria-labelledby` = h2 nhãn kỳ, `table-layout: fixed`, `min-width: 560px`, trong hộp `overflow-x: auto`). `thead`: 7 `th scope="col"` hiện "T2" … "CN" (`aria-hidden`) + chữ ẩn "Thứ Hai" … "Chủ Nhật", rồi `th scope="col"` "Tổng tuần" (rộng 112px, căn phải). `th` 500 13/20 `--ink-muted`, kẻ dưới `--border`. Mỗi `tr` (`worklog-calendar-week`, `data-from` = `weeks[i].from` của DTO, đã cắt theo kỳ) là một tuần T2–CN; chế độ Tuần chỉ một hàng.
  4. Ô: `td` viền 1px `--border-subtle`, `vertical-align: top`, padding 0.
     - Ngoài tháng (chế độ Tháng): `td` rỗng, nền `--bg`, không testid, không nội dung.
     - Ô ngày (`worklog-calendar-day`, `data-date`, `data-status` = `status`, `data-day-off` `true|false`, `data-seconds` khi `totalSeconds ≠ null`): phần trên là khối cột (`gap` 2px, padding `--space-2`, cao tối thiểu 76px): số ngày (500 13/20 `tabular-nums` `--ink-muted`; "DD", riêng ngày 01 và ô đầu hàng ở chế độ Tuần là "DD/MM"), tổng (`worklog-calendar-day-total`, 600 15/24 `tabular-nums`, `formatWorklogDuration`; ngày tương lai không có), nhãn trạng thái (`worklog-calendar-day-status`). Ngày ≤ `today`: khối này là `a` (`worklog-calendar-day-link`, tới `/worklog-assistant/day?date=<ngày>`, chữ `--ink`, không gạch chân; hover nền `--surface-2` + gạch chân số ngày; `aria-label` "<Thứ>, DD/MM/YYYY, <tổng>, <nhãn>"). Ngày tương lai: `div`, không link. Phần dưới (`padding: 0 --space-2 --space-2`) chỉ ở T2–T6 (mọi ngày làm việc của kỳ, kể cả hôm nay và tương lai): nút ngày nghỉ (`worklog-calendar-day-off-toggle`), anh em của link, không lồng trong link.
     - Nhãn trạng thái hiện khi ngày ≤ `today` **hoặc** `status = day_off`: "Thiếu" `StatusBadge warning`; "Đủ" `StatusBadge ok`; "Nghỉ" `StatusBadge neutral`; "Hôm nay" dạng nhãn "Hôm nay" của 090 (`--ai-soft`/`--ai`); "Cuối tuần" chữ `t-label` `--ink-muted`, không nền. T7/CN tương lai (`data-status="weekend"`) và ngày làm việc tương lai không nghỉ: không nhãn.
     - Nhấn theo trạng thái (luôn kèm chữ): `short` tổng chữ `--status-warning`; `weekend` và `day_off` nền ô `--surface-1` (`weekend` tổng 400 `--ink-muted`); `today` viền trong 2px `--ai` (`outline` + `outline-offset: -2px`).
     - Nút ngày nghỉ (CSS riêng của trang, không phải primitive mới): `button` cao 24px, padding 0 `--space-2`, `--radius-sm`, viền 1px `--border-strong`, nền `--bg`, chữ `--ink-muted` 600 12/16. Chưa nghỉ: "Nghỉ", `aria-label` "Nghỉ: <Thứ>, DD/MM/YYYY". Đã nghỉ: "Bỏ nghỉ", nền `--surface-2`, chữ `--ink`, `aria-label` "Bỏ nghỉ: <Thứ>, DD/MM/YYYY". Đang lưu: nút đó `disabled aria-busy="true"`, chữ giữ nguyên; các nút khác vẫn bấm được. Đang đọc lịch (lần đầu/Làm mới): mọi nút `disabled`. Disabled: nền `--surface-2`, chữ `--ink-muted`, viền trong suốt.
     - Cột "Tổng tuần" (`td`, padding `--space-2`, 600 15/24 `tabular-nums`, căn phải): `span` (`worklog-calendar-week-total`, `data-seconds`) khi `weeks[i].totalSeconds ≠ null`; `null` → ô rỗng, không phần tử.
  5. Chú giải (`worklog-calendar-legend`, cột `gap` `--space-2`): `p.t-meta` muted câu luật; `ul` (`aria-label="Chú giải trạng thái ngày"`, flex `wrap`) 5 mục: nhãn đúng dáng trong ô + `t-meta` muted mô tả; chế độ Tháng thêm `p.t-meta` muted (`worklog-calendar-week-note`).
  6. Làm mới: lưới, tổng, số ngày thiếu, "Cập nhật lúc" cũ giữ nguyên; nút thành "Đang làm mới…" `disabled aria-busy="true"`; thanh kỳ và mọi nút Nghỉ vô hiệu; `data-state` vẫn `ready`. Xong: thay bằng kết quả mới. Lỗi: sang `error`, không giữ lưới.
  7. Bấm Nghỉ thành công: chỉ ô đó (`data-day-off`, `data-status`, nhãn, nút, `aria-label` của link) và `worklog-calendar-short-count` đổi; tổng, tổng tuần, "Cập nhật lúc" giữ nguyên.
- **Đang đọc (`loading`):** thanh kỳ (vô hiệu) + `section.block` chỉ chứa `p.t-meta` muted `role="status" aria-busy="true"` (`worklog-calendar-loading`). Không tổng, không lưới.
- **Lỗi (`error`):** thanh kỳ (tính từ tham số URL và `today` của 422, xem lệch 1) + `Notice variant="error" role="alert" flush` (`worklog-calendar-error`, `data-kind`, `data-status` cho `http`, `data-reason` cho `unreachable`) thay khối lịch: tiêu đề + thân theo bảng câu lỗi + dòng `t-meta` cố định; `actions` = Button secondary "Thử lại" (`worklog-calendar-retry`) và, chỉ ở chế độ Tháng với `too_many_issues` hoặc `unreachable`+`timeout`, Link `t-ui` `--ai` "Xem theo tuần" (`worklog-calendar-week-fallback`, tới `?week=<min(to, today)>`). `unauthorized` → `needs_reentry`; lỗi mạng / phản hồi sai dạng / mã ngoài D-6 → `data-kind="app_error"`.
- **Chưa đặt / chưa kết nối / cần nhập lại:** `Notice role="note" flush` (`worklog-calendar-notice`, `data-reason` = `data-state`); `unset`, `not_connected` variant `default`, `needs_reentry` variant `warning`; `actions` = Link `t-ui` `--ai` tới `/worklog-assistant` (`worklog-calendar-connect-link`). Như nhau với mọi kỳ, kể cả tháng tương lai.
- **Kỳ không hợp lệ (`invalid_period`, 400):** `Notice variant="warning" role="note" flush` (`worklog-calendar-invalid`) + Link "Về tháng này" (`worklog-calendar-back-current`) tới `/worklog-assistant/calendar`.
- **Trang ngày 090 (UI-2):** thêm một Link (`worklog-day-calendar-link`) `t-ui` màu `--ai`, `IconCalendar` (16px, `aria-hidden`) trước chữ "Xem lịch", cùng hàng với h2 nhãn ngày, bên phải (`margin-left: auto`): bọc h2 + link trong một `div` flex `align-items: center` `gap` `--space-2` `wrap` trong `worklog-day-bar`. Link **ngoài** h2 (e2e 090 so `toHaveText` / tên heading của h2). Có ở mọi trạng thái có thanh ngày (loading, ready, empty, error), luôn bật (cả lúc đang đọc); `href` = `/worklog-assistant/calendar?month=<YYYY-MM của ngày đang xem>` (ngày từ response, không có thì từ `?date=`), không biết ngày → `/worklog-assistant/calendar`. Không đổi phần tử, copy, testid nào khác của trang ngày.
- **720px (UI-3):** sidebar ngang 088/049 như cũ. Trang padding `--space-4`. Thanh kỳ vừa một dòng ở 720px (≈ 470px) và tự xuống dòng khi hẹp hơn. Lưới: cột "Tổng tuần" 72px, chữ 13/20, padding `--space-2` `--space-1`; khối trong ô và nút Nghỉ padding `--space-1`; ô ~83px vẫn chứa đủ chữ ("Cuối tuần", "6h 59m", "Bỏ nghỉ"), không rút nhãn thành biểu tượng. Dưới ~620px bảng cuộn ngang trong hộp (`min-width: 560px`).
- **Theme tối:** chỉ token; canvas dùng `.theme-dark`, code giữ `prefers-color-scheme` của `tokens.css`. Các cặp chữ/nền dùng đều là cặp token đã đạt 4.5:1 ở hai theme (warning/ok trên `-bg`, `--status-paused` trên `--surface-2`, `--ai` trên `--ai-soft`, `--ink-muted` trên `--bg`/`--surface-1`/`--surface-2`).

### Copy chính xác
- Tiêu đề trang (h1): "Lịch worklog". Link trang ngày: "Xem lịch".
- Chế độ: "Tháng" · "Tuần" · `aria-label` nhóm "Chế độ xem lịch". Nhóm kỳ `aria-label` "Chọn kỳ xem lịch".
- Nút kỳ: "Tháng trước" · "Tháng sau" · "Tháng này" · "Tuần trước" · "Tuần sau" · "Tuần này"; `aria-label` khi bật "<Nút>: <nhãn kỳ đích>" (vd "Tháng trước: Tháng 11/2026", "Tuần sau: 14/12 – 20/12/2026").
- Nhãn kỳ: tháng "Tháng M/YYYY" (tháng không có số 0 đầu: "Tháng 1/2027", "Tháng 12/2026"); tuần cùng năm "DD/MM – DD/MM/YYYY" (vd "07/12 – 13/12/2026", "30/11 – 06/12/2026"); tuần vắt năm "DD/MM/YYYY – DD/MM/YYYY" ("28/12/2026 – 03/01/2027"); chưa biết kỳ: "Tháng này". Gạch giữa là "–" (U+2013) có cách hai bên.
- Câu múi giờ: "Ngày tính theo giờ Việt Nam (UTC+7)."
- Tóm tắt: "Tổng: <thời lượng>" · "<n> ngày thiếu" (n ≥ 1, vd "1 ngày thiếu", "4 ngày thiếu") · "Không có ngày thiếu" · "Cập nhật lúc HH:mm" · "Làm mới" / "Đang làm mới…".
- Kỳ toàn tương lai: "Kỳ này chưa tới nên app không đọc Jira. Bạn vẫn đánh dấu nghỉ trước được."
- Đầu cột: "T2" "T3" "T4" "T5" "T6" "T7" "CN" (chữ ẩn "Thứ Hai" … "Chủ Nhật") · "Tổng tuần".
- Nhãn ô: "Thiếu" · "Đủ" · "Nghỉ" · "Hôm nay" · "Cuối tuần". Tên link ô: "<Thứ>, DD/MM/YYYY, <tổng>, <nhãn>" (vd "Thứ Tư, 02/12/2026, 6h 59m, Thiếu").
- Nút ô: "Nghỉ" / "Bỏ nghỉ"; `aria-label` "Nghỉ: <Thứ>, DD/MM/YYYY" / "Bỏ nghỉ: <Thứ>, DD/MM/YYYY".
- Lỗi lưu: "Không lưu được ngày nghỉ <Thứ>, DD/MM/YYYY. Bấm lại; nếu vẫn lỗi, kiểm tra app còn chạy." (khi đánh dấu) · "Không bỏ được ngày nghỉ <Thứ>, DD/MM/YYYY. Bấm lại; nếu vẫn lỗi, kiểm tra app còn chạy." (khi bỏ).
- Chú giải: câu "Ngày thiếu: ngày làm việc (Thứ Hai đến Thứ Sáu) đã qua có tổng dưới 7 giờ. Không tính thứ Bảy, Chủ Nhật, ngày nghỉ, hôm nay và ngày chưa tới."; mục "Thiếu" + "dưới 7 giờ" · "Đủ" + "từ 7 giờ" · "Nghỉ" + "bạn đã đánh dấu" · "Hôm nay" + "chưa tính thiếu" · "Cuối tuần" + "không tính"; `aria-label` danh sách "Chú giải trạng thái ngày"; chế độ Tháng thêm "Tổng tuần chỉ cộng các ngày trong tháng đang xem."
- Đang đọc: "Đang đọc worklog từ Jira… Có thể mất tới 30 giây."

**Notice trạng thái kết nối** (link chung "Mở trang Kết nối Jira"; `unset` nguyên 090, hai câu kia đổi "worklog theo ngày"/"worklog" thành "lịch worklog"):

| `data-reason` | Tiêu đề | Thân |
|---|---|---|
| `unset` | Chưa đặt địa chỉ Jira | Admin cần đặt địa chỉ Jira của công ty trước khi app đọc được worklog của bạn. |
| `not_connected` | Chưa kết nối Jira | Kết nối Jira bằng Personal Access Token của chính bạn để xem lịch worklog. |
| `needs_reentry` | Cần nhập lại token Jira | Token Jira đã lưu của bạn không dùng được nữa: có thể đã hết hạn, bị thu hồi, hoặc địa chỉ Jira đã đổi. Nhập lại token ở trang Kết nối Jira để xem lịch worklog. |

**Kỳ không hợp lệ:** tiêu đề "Kỳ không hợp lệ"; thân "Tháng hoặc tuần trên địa chỉ trang sai dạng, không có thật hoặc nằm ngoài khoảng xem được: từ 01/01/2000 tới <maxDate DD/MM/YYYY>." (vd "… tới 12/12/2027."); link "Về tháng này".

**Lỗi khi đọc** (`worklog-calendar-error`): tiêu đề · thân **giữ nguyên bảng câu lỗi của 090** (mục UI 090, cả `unreachable` theo `reason`), trừ `too_many_issues`: tiêu đề "Quá nhiều ticket để đọc", thân "Bạn có worklog trên hơn 50 ticket trong kỳ này (kể cả một ngày trước và sau), vượt giới hạn app đọc một lần. Báo admin." Luôn thêm dòng `t-meta` "Chưa có lịch của kỳ này: app chỉ tính tổng khi đọc đủ worklog từ Jira."; nút "Thử lại"; link "Xem theo tuần" (chỉ chế độ Tháng, `too_many_issues` hoặc `unreachable` `timeout`).

### data-testid
- **Trang ngày (090):** `worklog-day-calendar-link` (mới). Mọi testid khác giữ.
- **Trang lịch:** `worklog-calendar` (main; `data-state`, `data-view`, `data-from`, `data-to`), `worklog-calendar-bar`, `worklog-calendar-label` (h2), `worklog-calendar-view-month`, `worklog-calendar-view-week` (`aria-pressed`), `worklog-calendar-prev`, `worklog-calendar-next`, `worklog-calendar-current`, `worklog-calendar-tz-note`, `worklog-calendar-summary` (section), `worklog-calendar-total` (`data-seconds`), `worklog-calendar-short-count` (`data-count`), `worklog-calendar-read-at`, `worklog-calendar-refresh`, `worklog-calendar-future-note`, `worklog-calendar-day-off-error`, `worklog-calendar-grid` (table), `worklog-calendar-week` (tr, `data-from`), `worklog-calendar-week-total` (`data-seconds`), `worklog-calendar-day` (td; `data-date`, `data-status`, `data-day-off`, `data-seconds` khi có tổng; ô ngoài tháng không có), `worklog-calendar-day-link`, `worklog-calendar-day-total`, `worklog-calendar-day-status`, `worklog-calendar-day-off-toggle`, `worklog-calendar-legend`, `worklog-calendar-week-note`, `worklog-calendar-loading`, `worklog-calendar-notice` (`data-reason`), `worklog-calendar-connect-link`, `worklog-calendar-error` (`data-kind`, `data-status`, `data-reason`), `worklog-calendar-retry`, `worklog-calendar-week-fallback`, `worklog-calendar-invalid`, `worklog-calendar-back-current`.
- **a11y:** một h1; nhãn kỳ là h2 và đặt tên bảng (`aria-labelledby`); `th scope="col"` với tên đầy đủ của thứ (chữ ẩn); hai nhóm nút `role="group"` + `aria-label`; chế độ đang chọn `aria-pressed` + dấu check + chữ đậm; link ô có tên đủ thứ/ngày/tổng/trạng thái (phần chữ hiện ra nằm trong tên); nút Nghỉ là anh em của link, chữ hiện ra đứng đầu tên; nút vô hiệu dùng `disabled`; đang đọc `role="status" aria-busy="true"`; Làm mới và nút Nghỉ đang lưu `aria-busy="true"`; lỗi đọc và lỗi lưu `role="alert"`; Notice kết nối / kỳ sai `role="note"`; trạng thái luôn có chữ.
- **Ghi chú cho implementer:** D-7 sửa dữ liệu đang hiện sau khi bấm Nghỉ mà không invalidate (lệch luật chung "Ghi: invalidateQueries" của `apps/app/web/CLAUDE.md`, có lý do ở D-7: không đọc lại Jira). Dùng lại `StatusBadge`, `Notice`, `Button`, `IconCheck`, `IconWarn`, `IconRetry`, `IconCalendar`, `IconChevronLeft/Right`; không cần primitive hay token mới.

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC / D-11:**
1. **422 của `GET /calendar` cần thêm `today` và `maxDate`** (giữ `error`, `read`): không có `today` thì web không tính được link "Xem theo tuần" tới `?week=min(to, today)` (AC-8 chờ `?week=2026-12-11` khi mở `?month=2026-12`), không biết nhãn kỳ khi URL không có tham số, không bật/tắt được kỳ trước/sau/hiện tại. Đây là đổi hợp đồng API (D-6 chỉ có `read`). Phương án không đổi API: trạng thái lỗi không có "Xem theo tuần" khi không suy được `today` (AC-8 phải sửa).
2. Nút Nghỉ **không dùng `aria-pressed`** vì chữ đổi "Nghỉ" ↔ "Bỏ nghỉ" (APG: nút đổi nhãn không kèm trạng thái nhấn, tránh đọc "Bỏ nghỉ, đã nhấn"); `aria-label` "Nghỉ: <Thứ>, DD/MM/YYYY" / "Bỏ nghỉ: …" thay câu D-11 "Đánh dấu nghỉ …" / "Bỏ đánh dấu nghỉ …" (chữ hiện ra phải nằm trong tên, WCAG 2.5.3). Trạng thái đọc qua `data-day-off` của ô và nhãn "Nghỉ". Nếu giữ D-11: thêm `aria-pressed` và nhãn cố định.
3. Nhãn trạng thái hiện khi ngày ≤ hôm nay **hoặc** ngày là Nghỉ (ngày tương lai đã nghỉ hiện "Nghỉ", khớp AC-6); T7/CN tương lai có `data-status="weekend"` nhưng không nhãn (khớp AC-1 "12–31 không nhãn").
4. Kỳ toàn tương lai: bỏ cả dòng số ngày thiếu (luôn "Không có ngày thiếu", không mang thông tin), thay hàng tóm tắt bằng một câu.
5. Nhãn tháng không có số 0 đầu ("Tháng 1/2027"); số ngày trong ô "DD", riêng ngày 01 và ô đầu hàng ở chế độ Tuần "DD/MM".
6. `worklog-calendar-week` `data-from` = `weeks[i].from` của DTO (đã cắt theo kỳ: hàng đầu tháng 12 là `2026-12-01`); tuần có tổng `null` thì không có `worklog-calendar-week-total`.
7. `data-from`/`data-to` của `worklog-calendar` chỉ có khi `ready`; `data-view` luôn có (theo URL); Làm mới giữ `data-state="ready"`.
8. Đang lưu một ngày: chỉ nút đó `disabled aria-busy`, chữ không đổi, nút khác vẫn bấm được; lỗi lưu là một dòng chung trong khối (không gắn vào ô), mất khi lưu thành công lần sau hoặc đọc lại.
9. Link "Xem lịch" trên trang ngày nằm cùng hàng, **ngoài** h2 nhãn ngày, có ở loading/ready/empty/error và luôn bật; `DayBar` cần bọc h2 + link trong một `div` (không đổi testid, copy hay luật nào của 090).
10. "Xem theo tuần" chỉ ở chế độ Tháng với `too_many_issues` hoặc `unreachable timeout`; chế độ Tuần chỉ có "Thử lại".
11. 720px giữ chữ đầy đủ ở nhãn trạng thái (không dùng phương án biểu tượng D-11 cho phép).
12. Thân Notice `not_connected`/`needs_reentry` nói "lịch worklog"; thân "Kỳ không hợp lệ" ghi `maxDate` từ response 400.

**Phần thêm ngoài AC:**
1. Câu "Kỳ này chưa tới nên app không đọc Jira. Bạn vẫn đánh dấu nghỉ trước được." (`worklog-calendar-future-note`).
2. Chú giải dạng câu luật + danh sách 5 nhãn; câu "Tổng tuần chỉ cộng các ngày trong tháng đang xem." (`worklog-calendar-week-note`) ở chế độ Tháng.
3. Dấu `IconCheck` + chữ đậm ở nút chế độ đang chọn (dấu hiệu ngoài màu).
4. Nhấn ô: tổng ngày thiếu màu `--status-warning`; nền `--surface-1` cho Cuối tuần và Nghỉ; viền trong 2px `--ai` cho hôm nay.
5. Nút Nghỉ cỡ nhỏ 24px (CSS riêng của trang), đạt mức tối thiểu 24px của WCAG 2.5.8, dưới 32px `--control-h`.
6. Copy lỗi lưu ngày nghỉ (D-11 chưa có câu) và `aria-label` có nhãn kỳ đích cho nút trước/sau.
7. Testid ngoài D-11: `worklog-calendar-bar`, `worklog-calendar-summary`, `worklog-calendar-future-note`, `worklog-calendar-week-note`.

**Token thiếu:** không.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn, ước chiều cao/rộng); độ rộng chữ thật trong ô ~83px ở 720px (ước theo cỡ chữ); cảm giác "ồn" của 23 nút Nghỉ trên một tháng (nên xem trên canvas).

## Ngoài phạm vi
- Badge, tiêu đề tab, banner, Web Notification (092); đếm ngày thiếu "từ ngày kết nối Jira" (092).
- Danh sách ngày lễ chung / do admin duy trì / tự động; nghỉ phép từ HR; nghỉ nửa ngày; ngưỡng giờ khác 7h hay theo người; T7/CN làm bù.
- Cache tổng ngày; đọc tháng thành nhiều tuần; phân trang search hay nâng trần 50 ticket; đọc nền theo chu kỳ.
- Worklog từng dòng trên lịch (xem ở trang ngày 090); ghi/sửa/xoá worklog; nháp.
- Hiện ngày nghỉ trên trang ngày 090 (trang ngày không đổi ngoài link "Xem lịch").
- Mục sidebar riêng cho lịch (Câu hỏi 1); xem lịch của người khác (kể cả admin).
- Báo cáo theo dự án/ticket; xuất file.

## Câu hỏi mở
Chiến dịch uỷ quyền orchestrator duyệt GATE; mỗi câu có **mặc định đề xuất** (phương án đơn giản, an toàn nhất).
- [ ] 1. **Lối vào lịch / re-lock:** **mặc định không thêm mục sidebar, không re-lock**: link "Xem lịch" trên trang ngày + `nav-worklog-day` sáng ở trang lịch. Phương án có mục nav riêng `nav-worklog-calendar` phải khoá lại đúng 3 khẳng định danh sách nav: `e2e/specs/088-worklog-tool-shell.spec.ts` dòng 141–142 và `e2e/specs/090-my-worklogs-by-day.spec.ts` dòng 926, 944 (thêm testid mới vào `toEqual`), và để CI chạy lại 049 (sidebar admin 720px < 450px).
- [ ] 2. **Cách đọc một kỳ (GZ3 chưa đo):** **mặc định một lần `ReadMyWorklogs.range` cho cả kỳ hiển thị** (tháng ≤ 31 ngày, tuần 7 ngày), giữ nguyên giới hạn 090 (50 ticket, 30 giây); tháng vượt giới hạn → lỗi + link "Xem theo tuần". Không đọc nhiều tuần ở server, không cache.
- [ ] 3. **Nguồn ngày nghỉ:** **mặc định mỗi người tự đánh dấu cho chính mình, gồm cả ngày lễ**; không danh sách lễ chung, không admin. Người duy trì: từng người dùng. (Danh sách lễ tự động: sau MVP như vision.)
- [ ] 4. **Hôm nay có tính thiếu không:** **mặc định không** (trạng thái "Hôm nay", hiện tổng); thành "Thiếu" từ 00:00 hôm sau. Phương án theo nghĩa đen của roadmap: hôm nay < 7h là "Thiếu".
- [ ] 5. **Ngưỡng:** **mặc định 7h cố định, `< 7h` là thiếu, đúng 7h là đủ**; không cấu hình.
- [ ] 6. **Ngày tương lai:** **mặc định xem được và đánh dấu nghỉ trước được tới hôm nay + 366 ngày**; kỳ toàn tương lai không gọi Jira. Phương án hẹp hơn: chỉ đánh dấu ngày ≤ hôm nay, không xem tháng sau tháng hiện tại.
- [ ] 7. **Hai chế độ tháng/tuần:** **mặc định cả hai trên một trang** (roadmap "tuần/tháng"; tuần cũng là đường thoát khi tháng quá lớn). Tuần bắt đầu Thứ Hai.
- [ ] 8. **Trạng thái sau khi bấm Nghỉ:** **mặc định không đọc lại Jira**; server gửi `baseStatus` + `dayOff`, web áp luật "nghỉ thắng mọi trạng thái trừ T7/CN"; số ngày thiếu đếm ở web.
- [ ] 9. **T7/CN và ngày nghỉ:** **mặc định không cho đánh dấu nghỉ T7/CN** (`not_a_workday`); T7/CN có worklog vẫn hiện tổng, nhãn "Cuối tuần".
- [ ] 10. **Ô ngoài tháng** trong lưới tháng: **mặc định để trống**; "Tổng tuần" chỉ tính ngày trong tháng.
- [ ] 11. **Lịch khi chưa kết nối Jira:** **mặc định Notice như 090, không lưới** (kể cả tháng tương lai), dù API ngày nghỉ không cần Jira.
- [ ] 12. **Dữ liệu trong response lịch:** **mặc định chỉ tổng theo ngày/tuần/kỳ + trạng thái + ngày nghỉ**; không worklog từng dòng, không link Jira (chi tiết ở trang ngày).
- [ ] 13. **Log:** **mặc định không dòng mới**; dùng `WORKLOG_READ` của 090 (`days=` phân biệt tháng/tuần).
- [ ] 14. **Cỡ:** **mặc định giữ một story**; đường cắt nếu implementer vượt ~1 ngày: **091b** = chế độ Tuần + link "Xem theo tuần" (091 giữ tháng, ngày nghỉ, link trang ngày; lỗi tháng chỉ có "Thử lại"), làm ngay sau 091 và trước 092.
- [ ] 15. **Cần kiểm chứng (không chặn GATE):** sau deploy, trên máy công ty: mở lịch tháng hiện tại và tháng trước của ít nhất hai người (một người log nhiều ticket kiểu A, một người dùng ticket kiểu B); ghi vào Workflow log chỉ: `result`, `requests`, `ms`, `issues` của dòng `WORKLOG_READ days=28..31` và `days=7`; số ngày thiếu trên lịch khớp/lệch đối chiếu tay. `too_many_issues` hay `ms` > ~10 000 thường xuyên ở chế độ tháng → `/roadmap replan` trước 092 (vì 092 đếm ngày thiếu trên hai tháng).

## Kế hoạch implement
(Mỗi bước một commit `feat(worklog): … (091)`; `pnpm test` xanh sau mỗi bước. Không bước nào sửa `e2e/specs/**` của 088–090.)
1. **Domain:** `worklog-calendar.ts` (`vnWeekdayOf`, `isWorkday`, `parseCalendarMonth`, `monthPeriodOf`, `weekPeriodOf`, `calendarPeriodOf(query, today)`, `CALENDAR_MAX_AHEAD_DAYS`, `readableRangeOf`, `SHORT_DAY_THRESHOLD_SECONDS`, `baseStatusOf`, `dayStatusOf`, `calendarOf`), `day-off.ts` (`dayOffDecisionOf`) + test, gồm test chạy với `TZ` khác nhau (AC-15).
2. **Lưu ngày nghỉ:** migration mới `worklog_day_off`; port `DayOffRepository` (application); `SqliteDayOffRepository` + test; L17 (AC-17 phần repository, AC-18 phần kiến trúc).
3. **Application:** `SetDayOff` (`day-off.ts`), `ReadWorklogCalendar` (`read-worklog-calendar.ts`, dùng `ReadMyWorklogs` + `DayOffRepository` + `JiraCredentials` + `Clock`) + test (AC-16, AC-17).
4. **HTTP + nối:** `GET /calendar`, `PUT`/`DELETE /days-off/:date` trong `worklog-assistant-api.ts`; composition root cả hai nhánh; `api-route.test.ts`; test harness reset (AC-18, AC-20).
5. **Web:** `features/calendar/` (trang, `calendar-logic.ts`, copy, hook đọc tắt + `refetch`, mutation ngày nghỉ, api), route `/worklog-assistant/calendar` trong `routes.ts`, `activeOn` của `nav-worklog-day`, link "Xem lịch" trên trang ngày; chạy e2e 091, 090, 088, 089, 049 (AC-1…AC-14, AC-19).
6. **Docs:** hướng dẫn tool `docs/product/tools/worklog-assistant/README.md` (màn hình, API, bảng mới, trạng thái); `docs/architecture/testing-harness.md` (reset xoá ngày nghỉ); `docs/operations/README.md` (đọc `WORKLOG_READ days=` khi đối chiếu lịch); ADR-0044 mục 091 → Accepted + "Ghi nhận khi triển khai (091)"; `docs/domain/bounded-contexts/worklog.md` đường dẫn file thật.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst: spec draft, 20 AC (14 e2e + 6 unit/harness), cần UI (trang Lịch worklog + link trên trang ngày, chờ designer), 15 câu hỏi mở kèm mặc định; **không re-lock** e2e đã khoá (Câu hỏi 1: không thêm mục nav); sửa ADR-0044 (mục "Bổ sung 091", Proposed); thêm thuật ngữ vào ubiquitous language; cập nhật `bounded-contexts/worklog.md`, `context-map.md` |
| GATE 1 | 2026-12-11 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 15 câu hỏi mở (một story, đường cắt 091b = chế độ Tuần). Câu 1: không thêm mục nav, không re-lock e2e đã khoá. Câu 4: hôm nay không tính thiếu. Câu 15 đối chiếu sau deploy. Sửa AC-7 cho khớp bảng dữ liệu (tuần 07–13/12 có 1 ngày thiếu, tuần 30/11–06/12 có 4). |
| 2 Design | 2026-12-11 | designer: canvas https://claude.ai/artifact/1Y4iSRqg4e4Hwd52y3Wss2 (15 artboard), mục UI trong spec; 12 điểm làm rõ, 7 phần thêm ngoài AC |
| GATE 2 | 2026-12-11 | orchestrator duyệt theo quyền uỷ: nhận cả 12 điểm làm rõ và 7 phần thêm. Điểm 1 đổi API: 422 của `GET /calendar` mang thêm `today`, `maxDate` (đã ghi vào D-6). |
| 3 Khoá hành vi | 2026-12-11 | e2e-writer: `e2e/specs/091-worklog-calendar-days-off.spec.ts`, 14 test (AC-1…AC-14; AC-15…AC-20 là unit). Không re-lock file đã khoá. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer 2 lượt: server 0b79eae..1d08920 (migration 0021, `bodyOptional` cho PUT/DELETE không thân), web + docs ed049b3, 7175cf2. typecheck, 363 file / 4613 unit, lock 41 file, build xanh. |
| 5 Verify | 2026-12-12 | local: typecheck, 363 file / 4614 unit, lock 41 file, build OK; CI cb74171 (verify gồm e2e) xanh |
| 6 Review | 2026-12-12 | reviewer APPROVE, không must-fix; sửa should-fix nút Nghỉ chỉ hiện tới `maxDate` và nit DELETE không gửi thân (7e0b632). Để lại nit: `bodyOptional` đọc cả thân không phải JSON để biết rỗng (chỉ sau khi qua kiểm phiên và quyền tool). |
