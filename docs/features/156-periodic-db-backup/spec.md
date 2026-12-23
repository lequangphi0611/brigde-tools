# 156 — Sao lưu `app.db` định kỳ khi app đang chạy

- Trạng thái: done
- Tool: platform (nền tảng dùng chung mọi tool; lý do trực tiếp: dữ liệu gõ tay của Todo)
- Context: không có context mới; hạ tầng dùng chung (`shared/`) + Operations (translator, một vấn đề trên `/status`)
- Cần UI: **có, nhỏ** (một hộp lỗi trên `/status`, chỉ khi sao lưu lỗi)
- Cỡ: S

## User story
Là người dùng Bridge Tools (và người giữ máy chạy app trên Windows), tôi muốn `app.db` được sao lưu định kỳ khi app đang chạy, để việc gõ tay trong Todo (không tạo lại được) không mất hết khi DB hỏng, bị xoá nhầm hoặc cần quay lại dữ liệu cũ.

## Story cứu được gì, không cứu được gì

| Ca | Bản sao định kỳ | Ghi chú |
|---|---|---|
| `app.db` hỏng | **Cứu được**, mất phần ghi sau bản gần nhất (tối đa khoảng một ngày làm việc) | Hiện chỉ có bản sao lúc deploy, có thể đã nhiều tuần tuổi |
| Xoá nhầm `app.db` | **Cứu được**, như trên | App tự tạo DB trống khi chạy lại và bản trống cũng được sao lưu; bản tốt còn khoảng 2 đến 3 tuần |
| Dữ liệu bị ghi sai, sau mới thấy | **Cứu được trong khoảng 2 đến 3 tuần**, càng xa càng thưa | Khôi phục cả file là lùi dữ liệu của mọi người; chỉ cần vài dòng thì đọc từ bản sao rồi gõ lại |
| Xoá nhầm một việc trong Todo | Không cần bản sao | Xoá mềm: chữ còn trong chính `app.db` (`deleted_at`, 0044) |
| **Rollback qua bản có migration mới** (ghi chú gốc của chiến dịch) | **Không giải quyết** | Xem dưới |
| Hỏng ổ, mất máy, xoá cả `dataDir` | **Không cứu được** | Bản sao nằm cùng ổ, cùng thư mục dữ liệu |
| Mất khoá chủ `ai-master.key` | **Không cứu được** | Không nằm trong `app.db` (ADR-0040) |

**Vì sao không giải quyết ca rollback.** Bản cũ từ chối DB có schema mới hơn (`schema_too_new`). Mọi bản sao định kỳ lấy sau deploy đều mang schema mới, còn bản lấy trước deploy luôn cũ hơn bản sao mà `deploy` tự lấy ngay lúc đổi bản. Vậy rollback không có bản nào tốt hơn bản đang dùng.

Dữ liệu gõ sau deploy cũng **không biến mất khỏi máy**: `rollback` đã lấy bản sao an toàn trước khi khôi phục và in đường dẫn ở `[rollback] backup=`. Story này làm hai việc nhỏ cho ca đó: câu cảnh báo của `rollback` nói rõ Todo sẽ mất và bảo giữ file (AC-12), và README hướng dẫn lấy lại việc (AC-13). Lệnh chép lại Todo tự động là ứng viên story sau.

Bản sao an toàn không được giữ mãi: sau rollback, `deploy.json` bị xoá nên không còn gì ghim nó, và lần deploy thành công thứ ba sau đó sẽ dọn nó.

## Hiện trạng (đọc code 2026-12-23)
- `deploy` và `rollback` là hai chỗ duy nhất sao lưu DB, đều khi app **đã dừng** (`SqliteDatabaseBackup`, `VACUUM INTO`, ADR-0027).
- Dọn: `backupsToPrune` chỉ xét tên khớp `^app-\d{8}-\d{6}\.db$`. File tên khác không bị đụng, **kể cả với CLI của các bản đã cài**. `parseDeployRecord` cũng chỉ nhận tên theo mẫu này.
- `SqliteDatabaseBackup` gọi **mọi** lỗi khi mở hoặc kiểm nguồn là `corrupt`, kể cả DB chỉ đang bị khoá.
- Lúc khởi động `openDatabase` chạy `quick_check`; DB hỏng thì app không lên (`[storage] FAIL corrupt`). Khi app đang chạy, không có gì kiểm DB hỏng.
- `/api/status` và `/api/status/summary` chỉ admin đọc được. Tiền lệ số liệu nền tảng đi vào đây qua composition root: `pushMetrics` (052).

## Quyết định
- **D-1 Chép trên luồng chính, dùng lại `SqliteDatabaseBackup`** (ADR-0062). Adapter và port `DatabaseBackup` dời xuống `shared/`; CLI import từ đó. Đo trong container Linux (không phải máy user), gồm hai lần `quick_check`: DB 56 MB khoảng 135–150 ms, 278 MB khoảng 630–670 ms, mỗi ngày một lần. `ms` trên máy Windows thật vượt khoảng 1000 thì xét lại worker thread.
- **D-2 Lịch: mỗi ngày UTC một bản.** Kiểm lần đầu 2 phút sau khi app sẵn sàng, rồi mỗi giờ. Đến hạn ⇔ chưa có bản định kỳ nào mang ngày UTC hiện tại (07:00 giờ VN, 09:00 giờ Nhật là sang ngày mới). Trạng thái suy từ **tên file**, nên khởi động lại không sinh thêm bản. Không dùng "đủ 24 giờ kể từ bản trước" vì kiểm mỗi giờ làm giờ sao lưu trôi muộn dần.
- **D-3 Tên và chỗ:** `<dataDir>\backups\auto-<YYYYMMDD-HHmmss>.db` (UTC). Khác tiền tố với bản deploy nên hai cơ chế dọn không thấy file của nhau. File tạm: cùng tên thêm `.tmp`.
- **D-4 Giữ bản:** 7 bản mới nhất **cộng** bản mới nhất của mỗi tuần (thứ Hai đến Chủ nhật, UTC) trong 4 tuần gần nhất **có bản**. Tính theo các file đang có, không theo tuổi so với hôm nay, nên app tắt lâu không mất bản nào. Hàm thuần. Bản vừa tạo không bao giờ bị xoá (đồng hồ máy từng chạy sai có thể để lại file mang ngày tương lai). Mô phỏng 200 ngày: nhiều nhất 10 file; bản cũ nhất 15 đến 21 ngày khi app chạy mỗi ngày.
- **D-5 Thứ tự một lượt:** dọn `auto-*.db.tmp` và `auto-*.db.tmp-journal` sót lại → kiểm chỗ trống → kiểm nguồn → `VACUUM INTO` file tạm → `fsync` → kiểm bản sao → đổi tên → dọn bản thừa. Lỗi ở bước nào thì không bản cũ nào bị xoá. `fsync` đặt trong `snapshot` nên bản sao lúc deploy cũng được hưởng; dòng in và mã thoát của CLI không đổi.
- **D-6 Không làm đầy ổ:** cần trống ít nhất cỡ `app.db` + `app.db-wal` + 500 MiB, thiếu thì bỏ lượt với `low_disk`, vì hết chỗ thì chính app không ghi được DB.
- **D-7 Phân loại lỗi:** `corrupt` chỉ khi mã SQLite là hỏng thật (`isCorruptionCode`) hoặc `quick_check` không đạt. DB bị khoá quá `busy_timeout` 1 giây → `busy`. Lỗi mở khác (quyền, I/O) → `open_failed`. Lỗi ghi → `write_failed`. Ngoại lệ bất ngờ trong lượt định kỳ → `internal`.
- **D-8 Lỗi không làm dừng app.** Thử lại ở lượt kiểm kế (một giờ). Lịch dừng trước khi đóng storage; việc chép đồng bộ nên không có lượt chạy chồng hay dở dang khi tắt êm.
- **D-9 Va chạm với deploy/rollback:** hai lệnh đó dừng hẳn app rồi mới chạm DB, không cần khoá mới.
- **D-10 Người dùng biết qua `/status`, chỉ khi lỗi:** lần thử gần nhất lỗi → vấn đề `backup_failed` (huy hiệu sidebar + một hộp lỗi). Bình thường trang không thêm gì. Lý do lỗi chỉ giữ trong bộ nhớ: khởi động lại thì biết lại sau lượt kiểm đầu, 2 phút.

### Ảnh hưởng của mã lỗi mới tới `deploy`/`rollback`
- Bước `backup` in thẳng mã của adapter, nên `[deploy] FAIL step=backup reason=` và `[rollback] FAIL step=backup reason=` có thêm `busy` và `open_failed`, trước đây cũng là `corrupt`. Luồng xử lý, `rollback=`/`revert=` và mã thoát không đổi.
- README, bảng "Xử lý sự cố: `deploy` và `rollback`", dòng `FAIL step=backup reason=<mã>` phải thêm: `busy` (chương trình khác đang khoá `app.db`, vd. DB Browser: đóng nó rồi chạy lại), `open_failed` (không mở được file: xem quyền và phần mềm chặn).
- `db_corrupt` ở bước kiểm trước **không đổi**: `deploy-service.ts` và `rollback-service.ts` bắt mọi lỗi của `schemaVersion` thành mã này. Nghĩa là DB bị khoá lúc kiểm trước vẫn có thể bị báo nhầm là hỏng; để ngoài phạm vi vì giữ nguyên hành vi CLI.

## Hành trình (khi Cần UI: có)
**Vai:** Admin (`docs/product/users.md`), người giữ app chạy. Member không thấy gì mới.

- **Bình thường, kể cả lần đầu:** không phải làm gì, không thấy gì. Muốn chắc chắn thì xem thư mục `backups` hoặc dòng `[backup]` trong log.
- **Khi hỏng:** đang dùng app thì thấy huy hiệu ở mục "Tình trạng" → mở ra đọc lý do, việc cần làm và bản tốt gần nhất là lúc nào → sửa → trong vòng một giờ app tự thử lại, hộp lỗi và huy hiệu mất.
- **Khi cần khôi phục:** app có thể không mở được, nên hướng dẫn nằm ở `docs/operations/README.md`, không ở trong app.

## Acceptance criteria

```gherkin
Scenario: AC-1 Mỗi ngày một bản khi app đang chạy
  Given app đã sẵn sàng được 2 phút và thư mục backups chưa có bản "auto-" nào mang ngày UTC hôm nay
  When tới lượt kiểm
  Then có thêm đúng một file "auto-<YYYYMMDD-HHmmss>.db" mang giờ UTC của Clock
  And các lượt kiểm mỗi giờ sau đó, hoặc sau khi khởi động lại app, trong cùng ngày UTC không tạo thêm
  And lượt kiểm đầu tiên của ngày UTC kế tiếp tạo một bản mới

Scenario: AC-2 Máy tắt hoặc ngủ nhiều ngày
  Given bản định kỳ gần nhất cách đây 60 ngày
  When app chạy lại và tới lượt kiểm
  Then tạo đúng một bản của hôm nay, không tạo bù các ngày đã lỡ
  And không bản cũ nào bị xoá chỉ vì tuổi

Scenario: AC-3 Bản sao đầy đủ khi app đang mở DB
  Given app.db ở chế độ WAL, kết nối của app đang mở, có dữ liệu đã commit còn nằm trong app.db-wal
  When sao lưu chạy
  Then bản sao là một file đơn qua quick_check, cùng user_version với nguồn, gồm cả dữ liệu còn trong WAL
  And sau đó app ghi tiếp bình thường

Scenario: AC-4 Giữ 7 bản mới nhất và bản mới nhất của mỗi tuần trong 4 tuần
  Given app chạy mỗi ngày trong 60 ngày
  When tạo xong bản của ngày thứ 60
  Then còn 7 bản mới nhất và bản mới nhất của mỗi tuần trong 4 tuần gần nhất có bản, không còn bản nào khác
  And tuần được tính theo các file đang có: app tắt 60 ngày rồi chạy lại thì các tuần cũ có bản vẫn được tính
  And bản vừa tạo không bị xoá kể cả khi có 7 file "auto-" mang ngày tương lai

Scenario: AC-5 Bản định kỳ và bản lúc deploy không đụng nhau
  Given backups có 10 bản "auto-", 4 bản "app-" và một file "ghi-chu.txt"
  When app dọn bản định kỳ, rồi deploy dọn thư mục backups
  Then app chỉ xoá file "auto-", deploy chỉ xoá file "app-", "ghi-chu.txt" còn nguyên
  And deploy.json trỏ tới tên "auto-…" bị coi là không hợp lệ

Scenario: AC-6 DB hỏng không đẩy mất bản tốt
  Given app.db không qua quick_check và đang có các bản "auto-"
  When tới lượt sao lưu
  Then không có bản mới, mọi bản cũ còn nguyên, lý do lỗi là "corrupt"

Scenario: AC-7 Ổ gần đầy hoặc ghi lỗi
  Given chỗ trống nhỏ hơn cỡ app.db + app.db-wal + 500 MiB
  When tới lượt sao lưu
  Then không ghi gì, không xoá bản nào, lý do lỗi là "low_disk"
  And khi việc ghi lỗi giữa chừng thì lý do là "write_failed", không có file mang tên hoàn chỉnh, bản cũ còn nguyên
  And lượt kiểm một giờ sau thử lại; thành công thì hết lỗi

Scenario: AC-8 DB bị khoá không bị gọi là hỏng
  Given chương trình khác đang giữ khoá độc quyền trên app.db
  When snapshot chạy, từ lịch định kỳ hoặc từ deploy/rollback
  Then mã lỗi là "busy" sau khoảng 1 giây chờ, không phải "corrupt"
  And lỗi mở file không phải hỏng cũng không phải khoá cho mã "open_failed"
  And file không phải SQLite hoặc hỏng cấu trúc vẫn cho mã "corrupt"

Scenario: AC-9 File tạm dở
  Given lần trước app bị tắt giữa lúc sao lưu, còn "auto-….db.tmp" và "auto-….db.tmp-journal"
  When lượt sao lưu kế tiếp chạy
  Then hai file đó bị xoá và không được tính là bản của ngày đó

Scenario: AC-10 Sao lưu lỗi không làm dừng app, và có dòng log
  When một lượt sao lưu kết thúc
  Then thành công in "[backup] OK file=<tên file> mb=<n> ms=<n> kept=<n>"
  And lỗi in "[backup] FAIL reason=<corrupt|low_disk|busy|open_failed|write_failed|internal>", kể cả ngoại lệ bất ngờ, và app vẫn chạy, vẫn hẹn lượt sau
  And dọn bản thừa lỗi thì in "[backup] WARN prune_failed" và lượt đó vẫn tính là thành công
  And không dòng nào chứa đường dẫn, message gốc của SQLite hay dữ liệu; lượt chưa đến hạn không in gì
  And khi app tắt, lịch dừng trước khi đóng storage và không còn lượt nào chạy; APP_ADAPTERS=fake không có lịch

Scenario: AC-11 Sao lưu lỗi thì thấy được mà không phải mở log
  Given lần thử gần nhất lỗi
  When admin đang ở trang khác của translator
  Then huy hiệu ở mục "Tình trạng" tính thêm một vấn đề
  And /status hiện một hộp lỗi với một trong ba câu: ổ gần đầy (low_disk), dữ liệu hỏng (corrupt), lỗi khác (mọi lý do còn lại, kể cả lý do lạ), kèm việc cần làm
  And câu lỗi khác hiện mã lỗi; câu dữ liệu hỏng hiện đường dẫn đầy đủ của thư mục backups
  And hộp ghi giờ bản sao tốt gần nhất nếu có, hoặc nói chưa có bản sao định kỳ nào
  And khi lượt sau thành công thì hộp và phần huy hiệu đó biến mất
  And khi không lỗi, /status không hiện gì về sao lưu

Scenario: AC-12 Rollback cảnh báo mất việc Todo
  Given rollback sẽ khôi phục DB (db=restore)
  When lệnh in cảnh báo data_loss, trước câu hỏi xác nhận
  Then câu giải thích nhắc sticky và việc Todo, cùng bản dịch, đã đọc, project thêm từ UI
  And bảo chép file ở dòng "backup=" ra chỗ khác nếu cần lấy lại dữ liệu
  And dòng "[rollback] WARN data_loss" và các dòng khác không đổi

Scenario: AC-13 Hướng dẫn khôi phục
  When đọc docs/operations/README.md
  Then có đủ: khôi phục từ bản "auto-", lấy lại việc Todo sau rollback, những ca bản sao không cứu được, dữ liệu đã xoá sống bao lâu trong bản sao, luật giữ bản, dòng "[backup]" và mã lỗi mới của deploy/rollback
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit (`ControllableClock`, `schedule` tiêm) | test cạnh lịch sao lưu trong `shared/` |
| AC-3, AC-6, AC-8 | integration, SQLite thật, thư mục tạm | `sqlite-database-backup.test.ts` (dời theo adapter; ca cũ giữ nguyên khẳng định) |
| AC-4, AC-9 | unit hàm chọn file xoá + integration thư mục tạm | test cạnh code |
| AC-5 | unit | test trên + `retention.test.ts`, `deploy-record.test.ts` của CLI service |
| AC-7, AC-10 | unit (adapter giả ném lỗi, chỗ trống giả) + `lifecycle.test.ts`, wiring test | test cạnh code |
| AC-11 | **e2e** + unit cho ba câu và `statusProblems` | `e2e/specs/156-periodic-db-backup.spec.ts` |
| AC-12 | unit | `rollback-service.test.ts` |
| AC-13 | người đọc soát ở bước review; kiểm tay trên Windows (bảng dưới) | `docs/operations/README.md` |

**E2e phủ được gì:** chỉ AC-11. App fake dùng DB `:memory:` nên không sao lưu thật; việc đó khoá bằng integration test. Cần route harness mới `POST /__test__/backup-status` (body là trạng thái hoặc `null`; `/reset` về `null`). Mặc định không lỗi nên e2e đang khoá không phải sửa.

## Tác động domain
- **Thuật ngữ mới** (Shared, hạ tầng): Bản sao định kỳ (`PeriodicBackup`), Trạng thái sao lưu (`BackupStatus`). Ghi lại thuật ngữ đã có trong code: Bản sao lúc deploy (`DeployBackup`).
- **Context mới:** không. Operations: `StatusProblem` thêm `backup_failed`; `StatusQuery` nhận hàm `backupStatus()` do composition root cấp.
- **Port:** `DatabaseBackup` dời xuống `shared/`, chữ ký giữ nguyên, thêm hai mã lỗi.
- **Migration:** không.
- **ADR:** `docs/architecture/adr/0062-periodic-db-backup.md` (Accepted). Số 0061 đã giữ cho story 148.

## UI (nếu có)
User duyệt 2026-12-23. Canvas: https://claude.ai/artifact/FyU5PULBfuDDdEzFZAPX6u

**Bố cục.** Một `ProblemBox` tone `failed`, con trực tiếp của `.body`, ngay trên dòng "Cách gọi model khi dịch" (dưới thông báo lỗi tải trang nếu có), không tiêu đề khối. Chỉ hiện khi lần sao lưu gần nhất lỗi; bình thường, đang tải hay chưa chạy lần nào thì không hiện gì. Hộp lỗi khác giữ nguyên chỗ. Thứ tự trong hộp: câu lỗi → việc cần làm → (chỉ `corrupt`) câu dẫn và đường dẫn trong `<pre>` → dòng bản sao gần nhất. `ProblemBox` thêm một chỗ tuỳ chọn (vd. `children`) cho dòng cuối; hộp cũ không đổi. Không token mới, không `role="alert"`.

**Copy chính xác** (backtick = `<code>` qua `RichText`):

| `reason` | Câu lỗi | Việc cần làm |
|---|---|---|
| `low_disk` | Không sao lưu được dữ liệu: ổ đĩa gần đầy | Xoá bớt file không cần trên ổ chứa dữ liệu của app (là ổ ghi ở dòng “File log” cuối trang) cho tới khi trống ít nhất 2 GB. Đừng xoá gì trong thư mục dữ liệu của app. App tự thử lại mỗi giờ; sao lưu được thì hộp này tự mất. |
| `corrupt` | Không sao lưu được: dữ liệu của app bị hỏng | Chưa khởi động lại app hay máy, chưa deploy: app có thể không mở lại được. Chép thư mục `backups` ra chỗ khác trước, rồi làm theo mục “Khôi phục từ bản sao” trong `docs\operations\README.md` ở thư mục bản cài. |
| còn lại, kể cả lý do lạ | Lần sao lưu dữ liệu gần nhất bị lỗi | Mã lỗi `<reason>`. App tự thử lại mỗi giờ. Nếu vài giờ nữa hộp này vẫn còn, mở file log (đường dẫn ở cuối trang), tìm dòng `[backup]` và tra mã lỗi trong `docs\operations\README.md` ở thư mục bản cài. |

- `corrupt`: câu dẫn "Thư mục cần chép, trên máy chạy app:", rồi đường dẫn thật `<dataDir>\backups` (`StatusView.backup.folder`; null thì bỏ cả câu dẫn và `<pre>`).
- Có bản sao: "Bản sao tốt gần nhất: 22/12 09:03" (giờ bằng `StatusTime`). Chưa có: "Chưa có bản sao định kỳ nào." Chưa có và `corrupt`: "Chưa có bản sao định kỳ nào; thư mục trên có thể còn bản sao lúc deploy."
- Huy hiệu `nav-status-alert`: giữ cách hiện, số cộng 1.

**`data-testid`:** `status-backup-problem` (`<p>` câu lỗi, kèm `data-reason`), `status-backup-hint` (`<div>` việc cần làm), `status-backup-last` (`<p>` dòng cuối, có `<time datetime>` khi có bản sao). Ba phần tử ngang hàng, hint không nằm trong problem.

**Hệ quả cho phần khác:** `StatusView.backup` và body của `/__test__/backup-status` có trường `folder`; README vận hành phải có mục tên đúng "Khôi phục từ bản sao" và bảng tra mã lỗi `[backup]` theo từng mã.

## Khôi phục bằng tay (nội dung đưa vào README vận hành khi implement)

**A. Khôi phục cả file** (DB hỏng, mất DB). Dữ liệu của **mọi người** lùi về giờ của bản sao.
1. `bridge-tools.cmd stop`, chờ `status` báo `app=down`.
2. **Chép cả thư mục `<dataDir>\backups` ra chỗ khác** trước khi làm gì tiếp.
3. Chuyển `app.db`, `app.db-wal`, `app.db-shm` hiện có (cả ba, nếu có) sang một thư mục riêng, đừng xoá. Để lại `app.db-wal` cũ cạnh file khôi phục sẽ làm DB hỏng.
4. Chép bản `auto-<…>.db` hoặc `app-<…>.db` mới nhất còn tốt vào `<dataDir>` và đổi tên thành `app.db`. Giờ trong tên file là UTC (VN +7).
5. `bridge-tools.cmd start`. Bản sao từ bản app cũ hơn được tự nâng schema. Log báo `[storage] FAIL schema_too_new` nghĩa là bản sao mới hơn app đang chạy: chọn bản cũ hơn hoặc deploy bản app mới.
6. Kiểm `/status`, mở Todo.

Hệ quả cần ghi rõ: như mục Rollback (dịch lại, báo lại toast), cộng thêm tài khoản, quyền và mật khẩu đổi sau giờ sao lưu bị lùi; **sổ worklog đã log cũng lùi, nên xem Jira trước khi log lại các ngày đó** để tránh log trùng.

**B. Chỉ lấy lại vài việc Todo** (sau rollback, hoặc lỡ mất vài dòng): không khôi phục cả file. Chép bản sao ra chỗ khác (sau rollback là file ở dòng `[rollback] backup=`), mở bằng DB Browser for SQLite, chạy rồi gõ lại vào app:
```sql
SELECT s.name AS sticky, t.title, t.created_at, t.done_at, t.deleted_at, s.deleted_at AS sticky_deleted_at
FROM todo_task t JOIN todo_sticky s ON s.id = t.sticky_id
WHERE t.user_id = (SELECT id FROM user_account WHERE username_key = lower('<tên đăng nhập>'))
ORDER BY s.position, s.id, t.position, t.id;
```
Cột `deleted_at` hoặc `sticky_deleted_at` có giá trị nghĩa là việc đó, hay cả sticky chứa nó, đã được xoá có chủ ý: đừng gõ lại.

**C. Sau rollback mà dữ liệu gõ thêm nhiều:** chép ngay file `[rollback] backup=` ra chỗ khác (nó bị dọn sau ba lần deploy). Khi có bản app đã sửa với schema bằng hoặc mới hơn thì deploy, rồi làm mục A với file đó. Mọi thứ ghi trong thời gian chạy bản cũ sẽ mất; chọn B nếu phần đó đáng giữ hơn.

**Dữ liệu đã xoá còn trong bản sao.** Xoá trong Todo là xoá mềm nên chữ vẫn nằm trong chính `app.db`, và mọi bản sao lấy sau đó cũng có. Thứ bị xoá thật (vd. board bị gỡ) còn trong các bản định kỳ tới khoảng 3 tuần, lâu hơn nếu app tắt, và trong các bản `app-` tới khi deploy dọn. Muốn xoá hẳn phải xoá tay các bản sao. Bản sao chứa mọi thứ có trong `app.db`, gồm token link mời dạng rõ (ADR-0032): không gửi cho người khác.

**Giới hạn.** Bản sao nằm cùng ổ với DB: hỏng ổ hay mất máy là mất cả hai. Thỉnh thoảng chép `backups` sang nơi công ty cho phép, và chép riêng `ai-master.key`.

## Kiểm tay trên Windows (thêm vào `docs/spikes/diagnose.md`)
| # | Làm | Mong đợi |
|---|---|---|
| B1 | Deploy, chờ 3 phút | `app.log` có `[backup] OK`; ghi lại `mb` và `ms`. `ms` trên 1000 → xét lại worker (ADR-0062) |
| B2 | Deploy ba lần | Số bản `auto-` không giảm vì deploy |
| B3 | Làm mục A với một bản `auto-` trên bản chép của `dataDir` | App lên, thấy việc cũ |
| B4 | Để máy ngủ qua đêm | Có bản của ngày mới trong khoảng một giờ sau khi máy thức |

## Ngoài phạm vi
- Sao lưu ra ổ khác, máy khác, cloud; cấu hình thư mục, giờ, số bản.
- **Lệnh chép lại việc Todo từ bản sao** (ứng viên story sau); nút hoặc lệnh khôi phục; nút "Sao lưu ngay".
- Worker thread; dòng "bản sao gần nhất" lúc bình thường trên `/status` hay trong `bridge-tools.cmd status`; toast khi lỗi.
- Đổi cách `deploy`/`rollback` giữ bản sao; ghim bản sao an toàn sau rollback; sửa `db_corrupt` báo nhầm khi DB bị khoá.
- Sao lưu khoá chủ (ADR-0040 cố ý để ngoài); mã hoá bản sao; dọn thật các hàng Todo đã xoá mềm.

## Câu hỏi mở
User đồng ý cả ba ngày 2026-12-23.
- [x] **1. Ca rollback chỉ có cảnh báo và hướng dẫn, không tự động.** Ghi chú gốc nói về rollback, mà bản sao định kỳ **không** che ca đó.
- [x] **2. Mỗi ngày một bản**, giữ 7 bản mới nhất cộng bản cuối của 4 tuần gần nhất. DB hỏng thì mất tối đa khoảng một ngày gõ tay.
- [x] **3. Bản sao cùng ổ với DB**, README nói rõ không cứu được hỏng ổ.

## Cần kiểm chứng
- `ms` và cỡ `app.db` thật trên máy Windows của user; đổi tên file ngay sau khi đóng không bị antivirus chặn (B1). Bị chặn thì thành `write_failed` và thử lại sau một giờ.

## Kế hoạch implement
1. **Dời** port `DatabaseBackup` và `SqliteDatabaseBackup` (kèm test) từ CLI service xuống `shared/`, sửa import. Không đổi hành vi, test cũ xanh nguyên.
2. **Adapter:** phân loại lỗi (D-7), `busy_timeout`, `fsync` trước khi kiểm bản sao. AC-3, 6, 8.
3. **Luật thuần** trong `shared/`: tên file, đến hạn, chọn file xoá, chỗ trống cần có. AC-1, 2, 4, 5, 9.
4. **Lượt sao lưu + lịch** trong `shared/` (hẹn giờ và chỗ trống tiêm vào), `BackupStatus` trong bộ nhớ, dòng `[backup]`. AC-1, 7, 9, 10.
5. **Lắp:** `composition-root.ts` (chỉ nhánh thật), `lifecycle.ts` (`start` sau poller, `stop` trước khi đóng storage). AC-10.
6. **Câu cảnh báo** ở `rollback-service.ts`. AC-12.
7. **HTTP:** `StatusView.backup`, `backup_failed` trong `statusProblems`, route harness `POST /__test__/backup-status`.
8. **UI** `/status`: AC-11.
9. **Tài liệu:** README vận hành (AC-13: mục khôi phục, "Giữ 3 bản…", mục Rollback, bảng dòng log, bảng sự cố), `docs/spikes/diagnose.md`, `docs/architecture/testing-harness.md`, bỏ câu "App chưa có sao lưu định kỳ" ở `docs/product/tools/todo/README.md`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Spec draft, 16 AC, cỡ M. Bản sao định kỳ không giải quyết ca rollback qua migration. Đã đo các cách sao lưu và thử worker ở Node 22.13.0 |
| 1b Tư vấn | 2026-12-23 | advisor (solution): khuyên luồng chính, không context mới, /status chỉ khi lỗi; quyết theo khuyến nghị. Spec còn 13 AC, cỡ S; ADR-0062 Accepted |
| GATE 1 | 2026-12-23 | Orchestrator duyệt theo quyền uỷ spec+review; 3 câu hỏi mở theo đề xuất, trình user ở GATE design |
| Câu hỏi mở | 2026-12-23 | User đồng ý cả ba đề xuất: rollback chỉ cảnh báo + hướng dẫn; mỗi ngày một bản; bản sao cùng ổ. Design chưa duyệt (designer đang vẽ) |
| 2 Design | 2026-12-23 | Canvas https://claude.ai/artifact/FyU5PULBfuDDdEzFZAPX6u (10 khung, copy nằm trên canvas). Một `ProblemBox` đứng riêng trên dòng "Cách gọi model khi dịch". **Chờ user ở GATE 2:** duyệt design; hộp "dữ liệu hỏng" hiện đường dẫn đầy đủ thư mục `backups` (thêm `StatusView.backup.folder`, khuyên có); mốc "trống ít nhất 2 GB" ở hộp "ổ gần đầy" (khuyên giữ). Thêm ngoài AC: hộp "lỗi khác" hiện mã lỗi; README phải có mục tên đúng "Khôi phục từ bản sao" |
| GATE 2 | 2026-12-23 | User duyệt design, giữ cả hai khuyến nghị (đường dẫn `backups`, mốc 2 GB) và phần thêm ngoài AC. Kế tiếp: bước 3, e2e chờ user duyệt trước khi khoá |
| 3 E2e | 2026-12-23 | 3 test cho AC-11, orchestrator chạy lại: 3 đỏ (404 `/__test__/backup-status`). Body route: `null` hoặc `{ reason, lastGoodAt, folder }`, `reason` là chuỗi bất kỳ, sai dạng → 400, `/reset` về `null`. **Chờ user ở GATE 3:** duyệt 3 test rồi mới `pnpm e2e:lock` |
| GATE 3 | 2026-12-23 | User duyệt 3 test; đã `pnpm e2e:lock` (chỉ thêm một dòng 156, không test cũ nào đổi). Kế tiếp: bước 4 implement |
| 4 Implement | 2026-12-23 | Xong (`a4fd6fa`); agent báo verify xanh, orchestrator chạy lại ở bước 5 |
| 6 Review | 2026-12-23 | advisor (review): không `chặn`, 4 gợi ý. reviewer: code không lỗi, 1 must-fix + 1 should-fix ở README khôi phục (chọn nhầm bản trống; SQL hiện việc của sticky đã xoá như còn sống). Đã sửa cả hai, cùng 4 gợi ý và nit (chỉ tài liệu). Diễn tập A và SQL bằng SQLite thật trên Linux: đạt; Windows còn chờ B1–B4 |
| 5 Verify | 2026-12-23 | `pnpm verify` trên máy orchestrator (`a4fd6fa`): typecheck, 8088 unit, lock xanh; e2e 910 xanh, 1 đỏ: 092 AC-9 "Banner tới giờ", đúng lỗi chập chờn có sẵn (Workflow log 145), chạy lại riêng 5/5 xanh. CI ở `6be5452` xanh cả 5 job, gồm 092. Sau đó chỉ đổi tài liệu |
| 5b Dùng thử | 2026-12-23 | user-tester, vai admin, ca dữ liệu hỏng: xong việc, hơi vất vả. Đã sửa README phần A: thứ tự chép/dừng khớp hộp lỗi, `<dataDir>` và `bridge-tools.cmd` ở đâu, giờ UTC, đừng ghi thêm. Để user chọn (đụng chữ hoặc UI đã khoá): hộp lỗi chưa nói việc ghi sau giờ bản sao sẽ mất; "Kiểm lại" không cho biết gì về sao lưu; huy hiệu nằm dưới "Issue Translator" nên dễ tưởng chỉ phần dịch lỗi |
| 6b Có gì mới | 2026-12-23 | Có note (admin), agent `whats-new-writer`; test nháp xanh |
| 7 Đóng | 2026-12-23 | Đã push lên nhánh chiến dịch; PR #46 chờ hết chiến dịch |
