# Hướng dẫn tool: slack-catchup (Slack Catchup, tên tạm)

Trạng thái: **chỉ có lệnh đo `slack-check`** (145) và phần tóm từng channel bằng AI chưa có lệnh gọi (146; lệnh chấm thử ở 147), chưa có màn hình (từ 148). File này ngắn có chủ ý; khi tool có màn hình và context thật, mở rộng theo mẫu `docs/product/tools/translator/README.md`. Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Tool làm gì

Người vừa nghỉ về chọn 4–5 channel Slack và khoảng ngày nghỉ, nhận một memo chia theo việc cần làm, mỗi ý có link về tin gốc.

## Đọc gì

- Vision, ràng buộc, rủi ro, phương án: `docs/product/tools/slack-catchup/vision.md`.
- Lộ trình, cách tách `b`/`f`, điểm dừng: `docs/product/tools/slack-catchup/roadmap.md`.
- Shell và quyền tool: ADR-0017, ADR-0031. Cấu trúc thư mục: ADR-0028. Key AI: ADR-0040, ADR-0052. Niêm phong token: ADR-0043.

## Luật không được phá

- Slack chỉ đọc: port không có thao tác ghi, method nằm trong danh sách cố định, token có scope ngoài danh sách bị từ chối.
- Chỉ đọc channel người dùng đã chọn, ở workspace admin cho phép.
- Nội dung Slack chỉ đi qua gateway AI admin đã xác nhận; base URL đổi thì dừng. Không qua `claude` CLI.
- Không lưu tin gốc. Token và nội dung không vào log, response hay output của lệnh.

## Thư mục code

`apps/app/src/tools/slack-catchup/`: context `catchup` (`contexts/catchup/{domain,application,infrastructure/slack-http}`), port `shared/ports/slack-gateway.port.ts`, fake `test-harness/fake-slack-gateway.ts`, lệnh `cli/slack-check/`; tóm channel (146): `contexts/catchup/domain/{channel-transcript,summary-chunks,summary-prompt,channel-notes,gateway-lock}.ts`, `contexts/catchup/application/{catchup-ai.port,summarize-channel}.ts`, fake `test-harness/scripted-catchup-ai.ts`, adapter AI `catchupAiOf` / `buildRealCatchupAi` ở `apps/app/src/composition-root.ts`. Context: `docs/domain/bounded-contexts/catchup.md`. Quyết định: ADR-0061 (kết nối Slack chỉ đọc), ADR-0062 (khoá gateway), ADR-0063 (tạo memo hai bước có đối chiếu).

## Lệnh riêng

### `slack-check` (145): đo Slack trên máy công ty

Chỉ đọc, không lưu gì, không ghi file. Màn hình chỉ có mã, số đếm, thời gian, tên scope và số thứ tự channel (`ch1`…`ch5`); có thể dán lại cho orchestrator.

```bash
pnpm -s slack-check --reach
pnpm -s slack-check --from 2026-11-03 --to 2026-11-09 --channel C0123ABCD --channel C0456EFGH
```

- `--reach`: gọi `auth.test` không token, Slack trả lời là máy gọi ra được. Không cần bàn phím nên chạy được trong Task Scheduler.
- Chế độ đo hỏi domain Slack được phép (vd `tencongty`) rồi user token `xoxp-…`; cả hai không hiện chữ, không vào lịch sử shell. Token không bao giờ dán vào chat, issue hay file.
- `--channel`: 1–5 channel ID (mở channel trên Slack, mục About, cuối hộp). Mặc định `--lookback 30`, `--max-threads 200`, `--max-minutes 15`.
- Exit: 0 xong, 1 lỗi hoặc một phần (`PARTIAL`), 2 sai cách dùng hoặc đầu vào, 3 dừng vì kiểm bảo mật (`STOP`), 130 Ctrl+C.

| Dòng | Ý nghĩa |
|---|---|
| `REACH OK ms=… proxyEnv=… tlsEnv=…` / `REACH FAIL unreachable reason=<dns\|refused\|timeout\|tls\|reset\|proxy\|network>` | Đường mạng tới Slack. `proxyEnv`, `tlsEnv` chỉ là tên biến đang đặt. Máy cần proxy: `fetch` của Node chỉ dùng `HTTPS_PROXY` khi đặt thêm `NODE_USE_ENV_PROXY=1` |
| `SCOPES status=ok` / `status=missing scopes=…` | Scope thật của token. Thiếu `groups:*` thì không đọc được channel riêng tư |
| `STOP scope_extra scopes=…` / `STOP scope_unreadable` | Token có quyền ngoài 5 scope đọc, hoặc Slack không trả danh sách scope: dừng. Báo tên scope cho orchestrator; nới danh sách là quyết định của user |
| `WORKSPACE status=match enterprise=… enterpriseInstall=…` / `STOP workspace_mismatch hostKind=<slack\|enterprise\|other>` | Token có thuộc domain đã gõ không. `hostKind=enterprise` nghĩa là Slack trả domain của tổ chức: báo lại |
| `CHANNELS selected=… private=… orgShared=… extShared=… available=… listCalls=…` / `STOP channel_not_member index=<n>` | Channel đã chọn; channel thứ n không có trong danh sách channel của token |
| `CHANNEL ch<n> status=ok messages=… threads=… replies=… oldThreads=… lookbackNeededDays=… latestReplyMissing=… threadsSkipped=… historyCalls=… repliesCalls=… maxPerCall=… limitRequested=… lookbackDays=… ms=…` | Số đo một channel (điểm dừng 1). `lookbackNeededDays` bằng `lookbackDays` thì có thể còn thread cũ hơn: chạy lại với `--lookback` lớn hơn |
| `CHANNEL ch<n> status=<rate_limited\|failed\|deadline\|not_read> …` | Channel không đo xong; dòng có mã lỗi của Slack nếu có |
| `RATE rateLimited=… maxRetryAfterSec=… waitedMs=…` | Bị giới hạn tần suất bao nhiêu lần, chờ bao lâu (`maxRetryAfterSec` gần 60 là dấu hiệu mức 1 lần gọi/phút) |
| `OK …` / `PARTIAL … failed=… notRead=…` / `FAIL <bước> …` / `ABORTED` | Kết quả cả lệnh; `notRead` là channel chưa đọc vì hết `--max-minutes` |

**Chạy `--reach` trong Task Scheduler** (chưa chạy thử trên Windows; chạy trong PowerShell, ở thư mục bản cài, cùng tài khoản chạy app):

```powershell
$out = Join-Path $env:TEMP 'slack-reach.txt'
$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c node --import tsx apps\app\src\tools\slack-catchup\cli\slack-check\main.ts --reach > `"$out`" 2>&1" -WorkingDirectory (Get-Location).Path
Register-ScheduledTask -TaskName 'bridge-tools-slack-reach' -Action $a -Force | Out-Null
Start-ScheduledTask -TaskName 'bridge-tools-slack-reach'; Start-Sleep -Seconds 60
Get-Content $out
Unregister-ScheduledTask -TaskName 'bridge-tools-slack-reach' -Confirm:$false
```

Proxy công ty giải mã TLS sẽ thấy token đi qua (ADR-0061): hỏi bộ phận mạng nếu máy dùng proxy kiểu này.

## Tìm spec của tool

Story 145–153 (hậu tố `b` backend, `f` giao diện) trong lộ trình ở trên; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: slack-catchup`.
