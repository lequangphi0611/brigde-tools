# Spike S0.1: Claude CLI trên Windows

Nguồn: `pnpm diagnose` trên máy công ty (người dùng gõ lại kết quả).

## Lần 1–2 (2026-11-26)

| Hạng mục | Kết quả |
|---|---|
| Phiên bản | Claude Code 2.1.329 |
| Lần 1 | `claude -p` NOT_FOUND: `diagnose` tìm claude trong PATH nhưng không spawn được; người dùng có settings riêng |
| Sửa | Thêm `env` vào `CliConfig` (`--settings` đã được phép trong `args`); `diagnose` ưu tiên `claude.exe`, có `--write-config` |
| Lần 2 | `claude path` OK, config OK, `--version` chạy được |
| `claude -p` trong terminal | OK, **gần 100 giây** cho một câu mẫu |
| Qua Task Scheduler | `[sched] claude -p OK`: chạy được trong ngữ cảnh Task Scheduler với config tuyệt đối |
| Settings riêng | Gateway/proxy công ty, hooks, auth. Model custom. Dùng claude tương tác cũng chậm như vậy → do môi trường, không do runner |

**Quyết định:**
- `timeoutSeconds` mặc định 300 (trước là 120, quá sát).
- Thông lượng khoảng 100 giây mỗi lần gọi × 2 song song ≈ 70 lần/giờ → **mỗi issue dịch trong một lần gọi** (gộp title + body + các comment mới), không gọi riêng từng đoạn. Ràng buộc này áp vào story 001 và 006.
- Hook `UserPromptSubmit` của công ty chạy cả với `-p` và nhận nội dung issue. Chấp nhận, nhưng nếu bản dịch lạ thì nghi chỗ này trước.

## Lần 3 (2026-11-27): `--scheduler` sau khi sửa EPERM

| Hạng mục | Kết quả |
|---|---|
| Triệu chứng trước khi sửa | `scheduler FAIL task không ghi kết quả`, gốc là `EPERM` ở `rmSync` khi xoá thư mục tạm/file kết quả → task con crash trước khi ghi |
| Sửa | Xoá best-effort có retry (diagnose và `runClaudeCli`); diagnose báo `claude tmp WARN` thay vì crash; task con ghi từng dòng; hạn chờ = 60s + `timeoutSeconds` + 120s |
| Qua Task Scheduler | `[sched] claude -p` OK, **8331ms**, vi/code/mention đều true |
| `claude tmp WARN` | Không xuất hiện → EPERM lần trước nhiều khả năng do khoá tạm thời (antivirus), không phải process giữ cwd. Chưa chắc chắn: theo dõi tiếp, nếu thấy thư mục `ghit-ai-*` sót trong TEMP thì xem lại |
| `pnpm verify` trên máy chạy | typecheck + unit + lock check xanh; e2e lỗi (chưa ghi nhận nguyên nhân) |

**Ghi chú:**
- 8,3 giây so với ~100 giây ở lần 2: chênh lệch lớn, **chưa rõ nguyên nhân** (gateway, model, tải lúc đo). Chưa đổi quyết định thông lượng ở trên cho tới khi có thêm số đo.
- Theo user: e2e chỉ cần chạy ở máy dev, máy chạy app không cần. Trên máy chạy, `pnpm verify` sẽ đỏ ở bước e2e là chấp nhận được; kiểm ở đó bằng `pnpm typecheck && pnpm test` và `diagnose`.

## Lần 4 (2026-11-27): diagnose đầy đủ `--scheduler --toast`

| Hạng mục | Kết quả |
|---|---|
| Môi trường | Node v24.9.0 (ADR-0004 yêu cầu ≥ 24.15, `node:sqlite` vẫn chạy và in `ExperimentalWarning`), pnpm 10.28.0, `node:sqlite file` OK (WAL, nguồn `LOCALAPPDATA`) |
| `claude -p` trong terminal | OK, **15912ms**, vi/code/mention true, không sót tiếng Nhật |
| Qua Task Scheduler | `[sched] claude -p` OK, **11875ms** |
| `claude tmp` | **WARN EPERM ở cả terminal lẫn Task Scheduler** |

**Số đo thời gian tới nay:** khoảng 100s (lần 2), 8,3s (lần 3), 15,9s và 11,9s (lần 4). Ba lần gần nhất đều dưới 16s, nên lần ~100s có vẻ là ngoại lệ (gateway hoặc tải lúc đo), nhưng mới có 4 mẫu với câu ngắn, chưa đo issue dài. Ràng buộc "một lần gọi cho mỗi issue" vẫn hợp lý (rẻ hơn, ít phụ thuộc thông lượng). Giới hạn 2 job song song của 006 nên xem lại khi làm 006.

**EPERM ở cwd tạm:** lần 3 không thấy, lần 4 thấy ở cả hai ngữ cảnh → không còn coi là khoá tạm thời hiếm gặp. Nguyên nhân chưa rõ: hook của công ty (process con còn giữ cwd) hoặc antivirus. Hệ quả: thư mục `ghit-ai-*` có thể dồn lại trong TEMP sau mỗi lần dịch. Cần một cơ chế dọn bù (vd. lúc khởi động quét và xoá các thư mục `ghit-ai-*` cũ hơn một ngưỡng) trước khi app chạy nền lâu dài.

## Lần 5 (2026-11-27): `pnpm -s translate-issue` (003b) trên issue thật

| Lần chạy | Dòng trạng thái (rút gọn) |
|---|---|
| 1 | `FAIL translate:timeout enc=utf16le-bom jaChars=0 srcChars=1450 … ms=120058` |
| 2 | Giống hệt lần 1 (lỗi không ghi cache, đúng thiết kế) |
| 3 | `FAIL translate:not_configured` sau khi đặt `timeoutSeconds: 3000` (vượt max 1800 của schema) |
| 4 | `OK enc=utf16le-bom jaChars=195 srcChars=1024 segments=2 hits=0 misses=2 engine=called ms=153842 cache=ok tmpLeft=0` |
| 5 | `OK … hits=2 misses=0 engine=skipped ms=4 cache=ok tmpLeft=0` |

**Rút ra:**
- **Tiêu chí xong M1 đạt:** dịch title + body issue thật trên Windows, lần hai lấy từ cache, không gọi engine.
- `jaChars=0` ở lần 1–2: file xuất bằng `>` của PowerShell 5.1 đã mất tiếng Nhật trước khi vào file (rủi ro đã dự báo trong spec 003b). Xuất lại đúng cách thì UTF-16LE có BOM đọc bình thường (`jaChars=195`).
- Timeout 120s đến từ `config/claude-cli.local.json` cũ trên máy, không phải mặc định của code (300). Lần 3 cho thấy `not_configured` không nói lý do → đã thêm `detail=` / `field=` (003b, sửa sau chạy thật).
- **Thời gian:** 1024 ký tự mất **154s**, so với 12–16s cho câu mẫu của diagnose. Thời gian có vẻ tăng theo độ dài nội dung, nhưng mới có 2 điểm đo nên chưa kết luận. Với 300s, timeout chỉ dư khoảng 2 lần; issue dài hoặc job gộp nhiều comment có thể hết giờ. **Cần đo thêm** (một issue dài, một issue ngắn) trước story 006 để chọn: timeout tăng theo số ký tự, hay trần kích thước job.
- **Chất lượng bản dịch:** user tự đọc `vi.md` và xác nhận dịch chuẩn (không gửi nội dung ra ngoài).
- `tmpLeft=0` ở mọi lần: EPERM chưa làm thư mục `ghit-ai-*` dồn lại.
- Node v24.9 vẫn in `ExperimentalWarning` của `node:sqlite` (chấp nhận, nâng Node theo ADR-0004).

## Lần 6 (2026-12-01): `pnpm start` dịch nền (006/006c) trên project cá nhân GHES

Cấu hình: `concurrency` 2, `timeoutSeconds` 900, `pollIntervalMin` 1, `translationQueue.retryMaxDelaySec` 60. Bảng kiểm 8 bước ở `docs/spikes/diagnose.md` (mục "Kiểm hàng đợi dịch").

| Job | Nội dung | `segments` | `chars` | `ms` |
|---|---|---|---|---|
| 1 | Issue mới (title + body) | 2 | 4229 | **451782** |
| 2 | Một nội dung dài | 1 | 4394 | **204757** |
| 3 | Comment ngắn | 1 | 233 | 18417 |
| 4 | Comment ngắn, lần thử 2 sau `RETRY reason=timeout` (`timeoutSeconds` 10) | 1 | 226 | 23460 |

| Bước | Kết quả |
|---|---|
| 1 Khởi động | ✅ `[queue] START recovered=0 queued=0 failed=0`, poll đầu `OK` (migration 0004 chạy trên DB của 005c) |
| 2 Issue mới | ✅ `new=1` → `[translate] OK job=1 segments=2 engine=called attempt=1` |
| 3 Gộp hai comment | Không kiểm (user bỏ qua) |
| 4 Sửa body | Không rõ (có thể là job 2) |
| 5 Tắt khi đang dịch, khôi phục | Không kiểm được: Ctrl+C lúc không có job (`STOP running=0`), user quyết định bỏ qua. Dòng `[queue] STOP` **có hiện trên console Windows** (không mất dòng cuối trước khi exit) |
| 6 Timeout → retry | ✅ `RETRY job=4 reason=timeout attempt=1/3 next=60s`, rồi `OK … attempt=2` không cần restart |
| 7 Hai instance | Chưa rõ: instance thứ hai thoát mã 1 (`ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL`), không có dòng `[startup]` được gõ lại nên chưa phân biệt `port_in_use` với crash. Logic khóa bằng unit test; user quyết định bỏ qua |
| 8 `not_configured` | ✅ `WAIT job=5 reason=not_configured next=60s` (không kiểm dòng `OK` sau khi đổi lại tên) |

**Rút ra:**
- **Đạt mục tiêu cơ bản của 006c:** `pnpm start` poll và dịch nền issue mới/comment bằng `claude -p` thật trên Windows; retry và `not_configured` đúng thiết kế. User chốt (2026-12-01): đủ dùng; các ca biên (3, 5, 7) bỏ qua, gặp lỗi khi chạy thật thì xem lại.
- **Thời gian:** nội dung ngắn ~20s (phần lớn là khởi động `claude`); nội dung ~4000 ký tự mất **3,5–7,5 phút**. Với mặc định `timeoutSeconds` 300, job 1 nhiều khả năng đã hết giờ và retry vô ích → máy thật phải dùng ≥ 900. Hai job cỡ ~4300 ký tự chênh nhau 2 lần (2 segment gọi tuần tự hay tải máy?): chưa đủ dữ liệu để kết luận.
- **Hệ quả cho 007:** một issue dài chiếm một slot 5–8 phút; khi có nhiều issue dài cùng lúc, toast của issue mới đến muộn. Thông lượng thực tế với issue dài ≈ 16 job/giờ (2 slot).
- **Chưa quyết:** nâng mặc định `timeoutSeconds` trong `config/claude-cli.example.json` (300 → ~900).
