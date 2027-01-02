# Bounded Context: Số đo vận hành (220, 221, 222, 224, 225, 226, 227, 228, 234)

Vị trí: `apps/app/src/contexts/monitoring/` (context **nền tảng**, ADR-0028). Quyết định: `docs/architecture/adr/0086-operations-metrics.md`. Epic: `docs/product/epics/app-operations.md`.

Mục đích: cho admin biết app được dùng ra sao và đang gánh bao nhiêu. Gồm lượt dùng (220), lỗi (221), tốc độ và máy (222).

Phụ thuộc (luật L20 ở `apps/app/src/architecture.test.ts`): chỉ import chính nó và `shared/`. Id người dùng và id tool là dữ liệu mờ do `server/` đưa vào; tài khoản và ngày được cấp tool đọc qua port `AccountDirectory` (224, 225); hàng đợi dịch hỏi qua port `TranslateQueue` (226); tình trạng sao lưu qua `BackupHealth`, thông báo trên máy qua `MachineNotifier` (227); tin đã báo về sự cố hay lỗi qua `ToldLog` (234); board không ai mở qua `IdleBoards`, cỡ DB qua `StorageSizes` ở `shared/ports` (228).

## Model
- `Use { userId, tool, kind }`: một lượt dùng, `open` (web báo mở màn hình) hoặc `action` (route ghi 2xx, server đếm).
- `UsageDay { day, userId, tool, opens, actions }`: số đếm một ngày VN. Có hàng = có dùng trong ngày.
- `UsagePeak { day, users, at }`: số người dùng cùng lúc cao nhất của ngày.
- `ActiveUsers`: người có lượt dùng trong 5 phút gần nhất, chỉ trong RAM.
- `UsageThresholds { startDays, idleDays }` (224): hai mốc admin chỉnh được, mặc định 7 và 30 ngày.
- `ToolUseState`, `UsageGroup` (224): tình trạng của một người ở một tool được cấp, và nhóm của người đó. Luật đầy đủ: `docs/features/224-usage-page/spec.md`.
- `AppError { userId, tool, kind, code, source }` (221): một lỗi của app. `kind`: `system` (app tự hỏng), `external` (hệ ngoài hỏng), `web` (trang hỏng ở máy người dùng), `input` (người dùng bị từ chối). `userId` là `null` khi không của ai.
- `ErrorEvent`: dòng chi tiết, một lỗi và các lần lặp gần nhau của nó trong một ngày VN (`firstAt`, `lastAt`, `count`).
- `ErrorDay`: số lỗi theo (ngày VN, người, tool, loại, mã).
- `SpeedThresholds` (226): bốn ngưỡng nghẽn. Vượt ngưỡng hay không được tính lúc đọc (`domain/bottleneck.ts`), không lưu. Luật đầy đủ: `docs/features/226-speed-page/spec.md`.
- `Outage` (225): sự cố hệ ngoài, suy ra từ `ErrorEvent` lúc đọc, không lưu. Luật đầy đủ: `docs/features/225-errors-page/spec.md`.
- `ToldMessage` (234): một tin admin đã gửi về một sự cố hoặc một mã lỗi. Khớp với `Outage` theo khoảng giờ lúc đọc (`domain/told.ts`). Luật đầy đủ: `docs/features/234-told-already/spec.md`.
- `KindSize`, `DataGrowth` (228): cỡ từng loại dữ liệu lúc này, và DB lớn thêm bao nhiêu mỗi 30 ngày. Tính lúc đọc, không lưu. Luật đầy đủ: `docs/features/228-data-page/spec.md`.
- `AttentionItem` (227): một việc cần admin quyết, có mức `now` (việc nặng), `look`, `info`. Suy ra lúc đọc, không lưu, không có trạng thái "đã xong". Luật đầy đủ: `docs/features/227-attention-page/spec.md`.
- `SpeedSeries { kind, tool, name }` (222): một chuỗi số đo thời gian. `kind`: `request` (route, đã trừ lúc chờ hệ ngoài), `external` (lần gọi GitHub, Jira, Slack, AI), `wait` (`translate` job dịch chờ tới lượt, `stall` cả app đứng).
- `SpeedTotals { count, failed, limited, totalMs, maxMs, slower }`: số đo gộp; `slower` đếm số lần chậm hơn từng mốc của `SLOW_MARKS_MS`. `SpeedHour`, `SpeedDay`: gộp theo giờ và theo ngày VN.
- `MachineDay` (222): máy chạy app trong một ngày VN. CPU, RAM lấy lúc cao nhất; ổ đĩa, cỡ DB lấy lần đọc mới nhất.

## Invariant
- Lượt dùng: không lưu giờ theo người, không lưu màn hình. Chỉ lỗi mới có giờ.
- Không nói một người "chưa dùng" cho khoảng thời gian app chưa đếm (224): mốc là ngày cũ nhất còn số đếm.
- Mỗi người thuộc đúng một nhóm sử dụng; admin không bao giờ là "chưa bắt đầu"; tài khoản bị khoá không được tính.
- Không lưu nội dung, thông điệp lỗi, tên hay địa chỉ. Mã lỗi dựng bằng `errorCodeOf`, bỏ thứ không đúng dạng mã.
- Mỗi lỗi thuộc đúng một nguồn (225); lỗi thao tác trùng sự cố hệ ngoài không bao giờ tính là người dùng sai.
- Dòng chi tiết lỗi giữ 30 ngày, tối đa 300 dòng mỗi người mỗi ngày; số đếm lỗi giữ 365 ngày và không có trần. Hơn 500 dòng chờ ghi trong RAM (DB hỏng lâu) thì phần thừa bị bỏ hẳn.
- Tỷ lệ chỉ được coi là vượt ngưỡng khi đủ số lần tối thiểu (226).
- Đã báo người bị ảnh hưởng (234) không đổi mức của việc, số ở menu hay thông báo trên máy.
- Mỗi việc nặng được báo tối đa một lần mỗi ngày VN; thông báo không có tên người (227).
- Số đo tốc độ không gắn với người dùng, và số theo giờ hay theo ngày của từng route không ra khỏi server (226, ADR-0087). Theo giờ giữ 30 ngày, theo ngày và số của máy giữ 365 ngày. Hơn 2.000 chuỗi chờ ghi (DB hỏng nhiều giờ) thì chuỗi mới bị bỏ.
- Thời gian không thể có thật vì máy đã ngủ thì bị bỏ (`MAX_BELIEVABLE_MS`, `MAX_STALL_MS`).
- Số cùng lúc cao nhất trong một ngày chỉ tăng.
- Số quá 365 ngày bị xoá ở lượt dùng đầu tiên của ngày.
- Ghi số đo không bao giờ ném lỗi ra ngoài và không nằm trong transaction của việc chính.

## Use case
- `RecordUsage.execute(use)`: gọi từ route `POST /api/usage` và từ móc sau route ghi (`apps/app/src/server/monitoring/usage-api.ts`).
- `RecordErrors.record(error)` (221): chỉ gom vào RAM, một giây sau ghi cả nhóm; gọi được trong transaction của việc khác. Bên ngoài context báo qua port `ErrorReporter` (`apps/app/src/shared/ports/error-reporter.port.ts`), lắp ở `apps/app/src/server/monitoring/error-api.ts`.
- `RecordSpeed` (222): `record`, `raise`, `machine` chỉ gộp trong RAM, gọi được ở mọi nơi; `flush` ghi. Nguồn: `apps/app/src/server/monitoring/speed-watch.ts` (route, và port `ExternalCalls` cho hệ ngoài), `TranslationWorker.onJobStarted` (thời gian chờ).
- `MeasureMachine` (222): nhịp 5 phút ở app thật: đọc máy qua `MachineProbe`, hỏi job đang chờ lâu nhất, rồi `flush`. `lifecycle.ts` gọi `start` và `stop`.

- `GetUsageOverview` (224): đọc lượt dùng ra theo tool và theo người, trong một `UnitOfWork`. Route `GET /api/admin/usage` (`apps/app/src/server/monitoring/usage-overview-api.ts`).
- `UsageThresholdSetting` (224): hai mốc ở `SettingStore`, khoá `monitoring.usageThresholds`.
- `GetErrorOverview`, `GetPersonErrors` (225): lỗi 7 ngày theo nguồn, người gặp lặp lại, sự cố; và lỗi hôm nay của một người. Route `GET /api/admin/errors`, `GET /api/admin/errors/people/:userId` (`apps/app/src/server/monitoring/error-overview-api.ts`).

- `GetSpeedOverview` (226): app, hàng đợi dịch, từng hệ ngoài có vượt ngưỡng không, và máy của tuần này cạnh 30 ngày trước. Nơi duy nhất ghép số đo với ngưỡng và sự cố (`GetOngoingOutages`). Route `GET /api/admin/speed` (`apps/app/src/server/monitoring/speed-overview-api.ts`).
- `SpeedThresholdSetting` (226): bốn ngưỡng ở `SettingStore`, khoá `monitoring.speedThresholds`.

- `GetAttention` (227): gom kết quả của `GetSpeedOverview`, `GetErrorOverview`, `GetUsageOverview` và `BackupHealth` thành danh sách việc. `AttentionBoard` giữ số ở menu 2 phút. Route `GET /api/admin/attention`, `GET /api/admin/attention/count` (`apps/app/src/server/monitoring/attention-api.ts`).
- `NotifySevere` (227): báo việc nặng trên máy chạy app, `MeasureMachine` gọi sau mỗi nhịp. Dấu đã báo ở `SettingStore`, khoá `monitoring.severeNotices`.

- `GetDataOverview` (228): loại nào chiếm chỗ, tốc độ tăng, ổ đĩa còn đủ bao lâu, board không ai mở. Route `GET /api/admin/data` (`apps/app/src/server/monitoring/data-overview-api.ts`).

## Lưu trữ
Bảng `usage_day`, `usage_peak` (migration `0053-usage-counts.sql`), port `UsageRepository`. Bảng `error_event`, `error_day` (migration `0054-error-log.sql`), port `ErrorLogRepository`. Bảng `speed_hour`, `speed_day`, `machine_day` (migration `0055-speed-machine.sql`), port `SpeedRepository`.

## Event
Không.
