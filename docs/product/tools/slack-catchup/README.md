# Hướng dẫn tool: slack-catchup (Slack Catchup, tên tạm)

Trạng thái: MVP đủ luồng trên web: cấu hình (admin), kết nối Slack, chọn channel, tạo memo, đọc và xoá memo, gỡ workspace. Hiện chỉ admin dùng được. Chưa chạy với Slack và gateway AI thật qua giao diện: làm theo mục "Cổng dùng thật". Hai lệnh `slack-check` (170) và `slack-memo-trial` (172) để đo và chấm thử trên máy công ty.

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

## Màn hình

| Đường dẫn | Ai thấy | Nội dung |
|---|---|---|
| `/slack-catchup/channels` (mục sidebar "Chọn channel") | người được dùng tool (hiện chỉ admin) | Một danh sách channel của mọi workspace đã kết nối, tìm theo tên; chọn tối đa số channel cho phép và khoảng ngày nghỉ (giờ Việt Nam; 192: chọn nhanh 3 ngày, 1 tuần, 2 tuần); "Kiểm tra lựa chọn" hỏi Slack xem lựa chọn dùng được không. Ô "cách người khác gọi bạn" (không bắt buộc) và "Tạo memo": hộp xác nhận nói sẽ gửi gì cho ai rồi mới gửi. AI chưa dùng được thì báo ngay đầu trang. Khung "Memo gần nhất" (cột trái, chỉ memo của người xem): tiến độ, huỷ, kết quả đủ/thiếu/hỏng kèm lý do, số lần gọi AI và token, "Chạy lại", "Đọc memo" (memo đã xong có gọi AI, hoặc thiếu một phần). Lựa chọn và cách gọi chỉ ở bộ nhớ của tab: tải lại cả trang hay đăng xuất là mất. Copy và testid: mục "UI (175f)" của spec 175, "UI (176f)" của spec 176 |
| `/slack-catchup` (mục sidebar "Memo") | người được dùng tool (hiện chỉ admin); đọc và xoá được qua LAN | Mọi memo của người xem, mới nhất trước, mọi trạng thái; tự đổi khi memo đang chạy xong; xoá (hỏi lại); "Tạo memo" sang trang Chọn channel (192). Copy và testid: mục "UI (177f)" của spec 177 |
| `/slack-catchup/memos/:id` | như trên, chỉ memo của người xem | Đang chờ bạn rồi bốn nhóm còn lại, mỗi mục về tin gốc trên Slack; ý chờ bạn bị xếp chỗ khác; cuối trang: ý chưa vào memo, tin nhắc tên, đã đọc những gì (chỗ có thể sót), mọi ý theo channel. Mục lục tô mục đang đọc, màn hẹp là hàng cuộn ngang (192). Memo thiếu, chưa ghép được hay không có nội dung đều nói vì sao. Chữ của AI và Slack chỉ là chữ thường; link chỉ tới `*.slack.com` |
| `/slack-catchup/connections` (mục sidebar "Kết nối Slack") | người được dùng tool (hiện chỉ admin) | Kết nối của riêng người xem: hướng dẫn tạo app Slack từ manifest và thu hồi token; mỗi workspace một thẻ (dán, kiểm tra lại, thay, xoá token). Copy và testid: mục "UI (174f)" của spec 174 |
| `/slack-catchup/admin` (mục sidebar "Cài đặt Slack") | chỉ admin | Ba thẻ theo thứ tự: Domain Slack, Workspace được phép (thêm, xoá có xác nhận), Địa chỉ AI nhận nội dung Slack (xác nhận gateway). Copy và testid: mục "UI (173f)" của spec 173 |

Member không thấy tool; mở thẳng URL gặp trang chưa được cấp quyền của shell. Xoá workspace còn người kết nối hoặc còn memo đang chạy thì hộp xác nhận nói trước hậu quả (mục "Gỡ workspace (178)"). Trang không có chủ đề đẩy: tab khác thấy thay đổi khi quay lại cửa sổ hoặc tải lại.

## Cổng dùng thật

Làm trên máy Windows chạy app. Không dán token, domain hay nội dung memo vào chat.

1. **Dọn file chấm cũ:** ở thư mục bản cài, `pnpm -s slack-memo-trial --delete`. Các file đó có chữ của ý, tên người, tên channel; xoá memo trong app không đụng tới.
2. **Proxy, nếu máy cần:** app chạy nền không thấy biến đặt trong phiên PowerShell. Đặt ở mức user: `setx NODE_USE_ENV_PROXY 1`, và `HTTPS_PROXY` nếu chưa có. `setx NO_PROXY` phải gồm host LiteLLM, Jira và GitHub nội bộ nếu chúng không đi qua proxy, vì biến này ảnh hưởng cả các tool khác. Đăng xuất rồi đăng nhập lại Windows. Chi tiết: `docs/operations/README.md`.
3. **Deploy**, giữ lại dòng `[deploy] backup=`. Kiểm dịch và worklog vẫn chạy. Bản này thêm migration: rollback sẽ mất mọi thứ ghi sau lúc deploy, ở mọi tool.
4. **App nền ra được Slack:** chạy đoạn "Chạy `--reach` trong Task Scheduler" bên dưới, cần thấy `REACH OK`.
5. **Cài đặt AI:** có Base URL và key, "Kiểm thử" đạt.
6. **Cài đặt Slack**, từ trên xuống: domain; từng workspace bằng địa chỉ riêng (không biết thì `slack-check --show-host`); so địa chỉ và dấu vân với trang Cài đặt AI rồi xác nhận.
7. **Kết nối Slack**, cho từng workspace: làm theo hướng dẫn trên trang. Màn xin quyền của Slack chỉ được có quyền xem. Nút nào trên Slack không khớp hướng dẫn thì báo lại.
8. **Chạy nhỏ trước:** 1–2 channel, vài ngày.
9. **Chạy thật:** 4–5 channel ở **cả hai** workspace, kỳ nghỉ khác kỳ đã đo. Nên giữ dưới khoảng 1.500 tin: đây là ước lượng, nhiều hơn thì bước ghép có thể lỗi "AI trả lời sai dạng"; khi đó bớt channel hoặc ngày, đừng chạy lại y như cũ. Không restart hay deploy khi memo đang chạy.
10. **Chấm** theo G1–G3 ở `docs/product/tools/slack-catchup/vision.md`: thời gian tới lúc biết việc đầu tiên cần làm; đọc lại channel gốc, đếm việc chờ mình bị sót; mở link 10 ý, đếm ý sai. Xem thêm "Đã đọc những gì" và "Tin nhắc tên bạn".
11. **Báo lại** số chấm và dòng `[catchup] MEMO_FINISHED` trong `app.log` (chỉ có mã và số).

Memo dừng vì key bị từ chối mà key vẫn đúng: đã gặp một lần khi đo, chạy lại một lần trước khi đổi key. Nghi lộ token: thu hồi trên Slack trước; nút xoá token chỉ xoá trong app.

## Thư mục code

`apps/app/src/tools/slack-catchup/`: context `catchup` (`contexts/catchup/{domain,application,infrastructure/slack-http}`), port `shared/ports/slack-gateway.port.ts`, fake `test-harness/fake-slack-gateway.ts`, lệnh `cli/slack-check/`, `cli/slack-memo-trial/`; tóm channel (171): `contexts/catchup/domain/{channel-transcript,summary-chunks,summary-prompt,channel-notes,gateway-lock}.ts`, `contexts/catchup/application/{catchup-ai.port,summarize-channel}.ts`, fake `test-harness/scripted-catchup-ai.ts`, adapter AI `catchupAiOf` / `buildRealCatchupAi` ở `apps/app/src/composition-root.ts`; gộp memo (172): `contexts/catchup/domain/{memo-merge,reader-mentions,slack-message-link}.ts`, `contexts/catchup/application/{read-channel-transcript,lookup-people,merge-memo}.ts`, runtime lệnh chấm thử `slackMemoTrialRuntime` ở composition root. cấu hình của admin (173): `contexts/catchup/domain/{allowed-workspace,gateway-confirmation}.ts`, `contexts/catchup/application/source-settings.ts`, bảng `catchup_workspace`, route `http/slack-catchup-api.ts`; kết nối Slack (174): `contexts/catchup/domain/slack-connection.ts`, `contexts/catchup/application/{slack-credentials,slack-connections}.ts`, bảng `catchup_connection`, route `http/slack-connection-api.ts`; chọn channel (175): `contexts/catchup/domain/{channel-list,memo-selection}.ts`, `contexts/catchup/application/{catchup-channels,list-channels}.ts`, route `http/catchup-channels-api.ts`; tạo memo (176): `contexts/catchup/domain/memo-run.ts`, `contexts/catchup/application/{memo-runs,create-memo,memo-ai-calls}.ts`, bảng `catchup_memo`, `catchup_memo_channel`, `catchup_memo_ai_call`, route `http/catchup-memos-api.ts`, AI giả `test-harness/fake-catchup-answer.ts`; đọc và xoá memo (177): `contexts/catchup/application/memo-detail.ts`, cùng route. Context: `docs/domain/bounded-contexts/catchup.md`. Quyết định: ADR-0070 (kết nối Slack chỉ đọc), ADR-0071 (khoá gateway), ADR-0072 (tạo memo hai bước có đối chiếu), ADR-0073 (chạy nền trong process).

Web: `apps/app/web/src/tools/slack-catchup/` gồm `tool.ts` (`system: true`, chỉ admin thấy), `routes.ts`, `shared/{use-focus-request,may-take-focus,format,memo,memo-labels,memo-result}.ts` (`memo`: kiểu và `parseMemo`; `memo-labels`: nhãn và câu theo `status`, `reason`, `read`; `memo-result`: câu kết quả của memo; khung memo và trang đọc dùng chung), `features/memo-reader/` (`MemoListPage`, `MemoPage` + `MemoView`, `MemoGroups`, `MemoAppendix`, `Origin`, `DeleteMemoDialog`; `api.ts`; logic thuần `memo-reader-logic.ts`; copy `memo-reader-copy.ts`; `use-delete-memo.ts`; query `["slack-catchup","memos",username]` và `["slack-catchup","memo",id,username]`), `features/memo-run/` (`MemoSection` + `MemoCard`, `ConfirmDialog`, `CancelDialog`, `AiNotice`, `CreateError`; `api.ts`; logic thuần `memo-run-logic.ts`; copy `memo-run-copy.ts`; `use-memo-latest.ts`, query `["slack-catchup","memo-latest",username]`; `use-create-memo.ts` là đường duy nhất gửi `POST …/memos`), `features/channel-selection/` (`ChannelSelectionPage` + `ChannelList`, `SelectionPanel`, `DateRange`, `SourceBlock`; `api.ts`; logic thuần `channel-selection-logic.ts`, gồm `problemView`: `SelectionProblem` → câu và chỗ hiện; copy `channel-selection-copy.ts`; store lựa chọn `selection-store.ts`; query tắt `["slack-catchup","channels"]`), `features/slack-connections/` (`SlackConnectionsPage` + `ConnectionCard`, `DeleteTokenConfirm`, `SetupGuide`; `api.ts`; logic thuần `slack-connections-logic.ts`; copy `slack-connections-copy.ts`; manifest `slack-app-manifest.ts`, unit `server/slack-app-manifest.test.ts` giữ khớp vision và scope cho phép; query `["slack-catchup","connections"]`), `features/source-settings/` (`SourceSettingsPage` + `DomainBlock`, `WorkspaceBlock`, `RemoveWorkspaceConfirm`, `GatewayBlock`; `api.ts`; logic thuần `source-settings-logic.ts`; copy `source-settings-copy.ts`; query `["slack-catchup","source-settings"]`).

## Cấu hình của admin (173)

Tool ở `ADMIN_ONLY_TOOLS` (`apps/app/src/server/tool-catalog.ts`): chỉ admin, chưa cấp được cho member. Ba phần, đều ở `/api/slack-catchup/admin/*` (hợp đồng: `docs/features/173-admin-source-settings/spec.md`):

- **Domain:** `<tên>.slack.com` hoặc `<tổ chức>.enterprise.slack.com`. Chỉ đổi được khi danh sách workspace trống.
- **Workspace:** tên gợi nhớ và host mà token phải khớp đúng. Với Slack Enterprise, đây là địa chỉ riêng của workspace (`<workspace>.slack.com`), không phải địa chỉ tổ chức thấy trong link tin nhắn; `slack-check --show-host` in ra host này.
- **Gateway:** xác nhận dấu vân base URL AI hiện tại được nhận nội dung Slack. Đổi base URL ở Cài đặt AI thì phải xác nhận lại.

Log: `[catchup]`, chỉ mã và id.

## Kết nối Slack (174)

Mỗi người dán một user token cho mỗi workspace admin đã khai, qua `/api/slack-catchup/connections*` (hợp đồng và vòng đời token: `docs/features/174-slack-connection/spec.md`).

- **Lưu:** app hỏi Slack một lần, kiểm scope, workspace và tổ chức rồi mới lưu. Token niêm phong bằng khoá chủ của app (`docs/operations/README.md`), web chỉ thấy `…` và 4 ký tự cuối.
- **Dán được từ mọi máy mở được app** (174f, ADR-0070 "Bổ sung 174f"). Qua LAN app chạy HTTP nên token đi trên mạng không mã hoá; trang nói rõ điều này.
- **Cần nhập lại:** Slack từ chối token, quyền đổi, workspace lệch, hoặc mất khoá chủ. Kiểm tra lại đạt thì tự hết.
- **Xoá** chỉ xoá trong app. Muốn token hết tác dụng: vào trang quản lý app Slack, thu hồi token hoặc gỡ app.
- Admin gỡ workspace thì token của mọi người ở đó bị xoá theo (mục "Gỡ workspace").

## Chọn channel và khoảng ngày (175)

`GET /api/slack-catchup/channels` và `POST /api/slack-catchup/selection/check` (hợp đồng: `docs/features/175-channel-selection/spec.md`).

- Một danh sách cho mọi workspace đã kết nối; channel dùng chung giữa hai workspace còn một dòng. Workspace chưa kết nối hay đang lỗi được nêu riêng, không chặn workspace khác.
- Mỗi lần mở là một lần hỏi Slack (không cache), tối đa 20 giây.
- Tối đa 5 channel, 60 ngày, tính theo giờ Việt Nam, không chọn ngày tương lai. Channel phải còn trong danh sách của token lúc kiểm.
- Channel chung với tổ chức khác (Slack Connect) có trong danh sách nhưng **chưa chọn được để tạo memo** (user chốt 2026-12-24, tạm thời): tin của người ngoài công ty không được gửi tới gateway AI. Slack không nói rõ channel có chung hay không thì cũng chặn (`channel_sharing_unknown`).

## Tạo memo (176)

`GET /api/slack-catchup/memos/latest`, `POST /api/slack-catchup/memos`, `POST /api/slack-catchup/memos/:id/cancel` (hợp đồng: `docs/features/176-create-memo/spec.md`).

- **Một memo mỗi lúc cho cả app**, chạy trong process. Đóng trang không dừng; app tắt thì memo thành gián đoạn và phải chạy lại.
- Trước khi đọc tin: kiểm key AI, xác nhận gateway, lựa chọn, và quyền của từng token.
- `latest` trả `{ memo, busy, aiUnavailable }`; `aiUnavailable` là lý do AI của người gọi chưa dùng được (cùng tập mã với `ai_unavailable`), chỉ đọc cấu hình, không gọi AI hay Slack.
- **Trên màn:** không có đường nào gửi tạo memo mà không qua hộp xác nhận; app không tự thử lại hay chạy lại. Tiến độ về qua chủ đề đẩy `slack-catchup.memo`.
- **Gọi AI:** tối đa 3 lần cùng lúc. Gateway bảo chờ (`Retry-After` tối đa 120 giây) thì chờ và gửi lại một lần, phần còn lại chạy từng lần một; không bảo chờ thì dừng và giữ ý đã có.
- **Key AI:** key riêng của người dùng, chưa có thì key chung của app.
- **Lưu:** ý, phán quyết, độ phủ, memo gộp, chỗ của tin được dẫn, số token và thời gian mỗi lần gọi. Không lưu tin gốc. Huỷ thì bỏ nội dung.
- Đọc lùi 30 ngày để bắt thread cũ có trả lời mới; phần đọc Slack tối đa 30 phút.

## Đọc và xoá memo (177)

`GET /api/slack-catchup/memos`, `GET /api/slack-catchup/memos/:id`, `DELETE /api/slack-catchup/memos/:id` (hợp đồng: `docs/features/177-read-memo/spec.md`).

- **Ai đọc được:** qua web chỉ người tạo memo, admin khác cũng nhận 404. Memo lưu dạng chữ thường trong `app.db`, nên ai mở được file đó hay bản sao lưu trên máy chạy app thì đọc được.
- **Link tin gốc** do code dựng từ host workspace, mã channel và `ts` đã lưu; chữ của AI không bao giờ thành link.
- **Thread AI cho là không có gì** vẫn được lưu chỗ và trả ra ở độ phủ kèm link, cùng số tin không ý nào dẫn tới: AI có thể phán sai.
- **Xoá là xoá hẳn**, cả ý, độ phủ và số token của memo đó; không khôi phục được trong app, và chữ của memo bị ghi đè trong `app.db`. Memo đang chạy phải huỷ trước.
- **Bản sao lưu lấy trước lúc xoá vẫn còn memo** (bản định kỳ khoảng 3 tuần, bản lúc deploy tới khi được dọn): `docs/operations/README.md`, mục "Sao lưu định kỳ (156)".

## Gỡ workspace (178)

`DELETE /api/slack-catchup/admin/workspaces/:id`, chỉ admin (hợp đồng, bảng mất gì còn gì: `docs/features/178-remove-workspace/spec.md`).

- **Mất:** workspace trong danh sách, token của **mọi người** ở đó, và memo đang chạy có channel ở đó (dừng cả memo, giữ số token đã dùng).
- **Còn:** memo đã xong, chỉ chủ đọc được, channel có nhãn "workspace đã gỡ"; token ở workspace khác.
- Còn người kết nối hoặc còn memo chạy thì phải gửi `{ "confirmed": true }`, không thì `workspace_in_use`.
- Trên trang cấu hình: không có gì sẽ mất thì hộp xác nhận ngắn; có thì hộp liệt kê hậu quả và chỉ khi đó mới gửi `confirmed: true`. Server trả 409 thì tải lại rồi hỏi lại, không tự gửi lại.
- **Token trên Slack vẫn sống.** App không báo cho người bị xoá token: admin nhắn họ tự thu hồi trên Slack.
- Thêm lại đúng host đó là workspace mới: mọi người dán token lại.

## Lệnh riêng

### `slack-check` (170): đo Slack trên máy công ty

Chỉ đọc, không lưu gì, không ghi file. Màn hình chỉ có mã, số đếm, thời gian, tên scope và số thứ tự channel (`ch1`…`ch5`); có thể dán lại cho orchestrator.

```bash
pnpm -s slack-check --reach
pnpm -s slack-check --from 2026-11-03 --to 2026-11-09 --channel C0123ABCD --channel C0456EFGH
```

- `--reach`: gọi `auth.test` không token, Slack trả lời là máy gọi ra được. Không cần bàn phím nên chạy được trong Task Scheduler.
- Chế độ đo hỏi domain Slack được phép (vd `tencongty`, hoặc gõ đủ `tencongty.enterprise.slack.com` nếu địa chỉ workspace có chữ enterprise) rồi user token `xoxp-…`; cả hai không hiện chữ, không vào lịch sử shell. Token không bao giờ dán vào chat, issue hay file.
- `--channel`: 1–5 channel ID (mở channel trên Slack, mục About, cuối hộp). Mặc định `--lookback 30`, `--max-threads 200`, `--max-minutes 15`.
- `--show-host` (user đồng ý 2026-12-24): khi lệnh báo `workspace_mismatch`, in thêm dòng `HOST host=<địa chỉ Slack trả về cho token>` để bạn tự xem rồi gõ lại đúng. Dòng này có domain: không dán vào chat. Không có cờ thì không in domain.
- Exit: 0 xong, 1 lỗi hoặc một phần (`PARTIAL`), 2 sai cách dùng hoặc đầu vào, 3 dừng vì kiểm bảo mật (`STOP`), 130 Ctrl+C.

| Dòng | Ý nghĩa |
|---|---|
| `REACH OK ms=… proxyEnv=… tlsEnv=…` / `REACH FAIL unreachable reason=<dns\|refused\|timeout\|tls\|reset\|proxy\|network>` | Đường mạng tới Slack. `proxyEnv`, `tlsEnv` chỉ là tên biến đang đặt. Máy cần proxy: `fetch` của Node chỉ dùng `HTTPS_PROXY` khi đặt thêm `NODE_USE_ENV_PROXY=1` |
| `SCOPES status=ok` / `status=missing scopes=…` | Scope thật của token. Thiếu `groups:*` thì không đọc được channel riêng tư |
| `STOP scope_extra scopes=…` / `STOP scope_unreadable` | Token có quyền ngoài 5 scope đọc (scope nền `identify` mà Slack tự thêm được phép), hoặc Slack không trả danh sách scope: dừng. Báo tên scope cho orchestrator; nới danh sách là quyết định của user |
| `STOP org_wide_token` | Token cài cho cả tổ chức, đọc được cả workspace ngoài danh sách: app cũng từ chối loại này. Cài app Slack vào từng workspace rồi lấy token ở đó |
| `WORKSPACE status=match enterprise=… enterpriseInstall=…` / `STOP workspace_mismatch hostKind=<slack\|enterprise\|other>` | Token có thuộc domain đã gõ không. `hostKind=enterprise` nghĩa là Slack trả địa chỉ dạng `<tên>.enterprise.slack.com`: chạy lại và gõ đủ địa chỉ đó; vẫn lệch thì báo lại |
| `CHANNELS selected=… private=… orgShared=… extShared=… extUnknown=… available=… listCalls=…` / `STOP channel_not_member index=<n>` | Channel đã chọn; `extUnknown` là số channel Slack không nói rõ có chung với tổ chức khác không, app sẽ không cho tạo memo từ các channel này; channel thứ n không có trong danh sách channel của token |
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

Proxy công ty giải mã TLS sẽ thấy token đi qua (ADR-0070): hỏi bộ phận mạng nếu máy dùng proxy kiểu này.

### `slack-memo-trial` (172): chấm thử memo trên máy công ty

Chạy trọn hướng B trên một kỳ nghỉ đã qua rồi ghi file để so **memo gộp** với **danh sách ý** trên cùng dữ liệu (cách chấm, điểm dừng 2: lộ trình). Chạy trên máy cài app, ở thư mục bản cài, cùng tài khoản chạy app (lệnh mở `app.db` chỉ đọc và dùng key của app trong Kho bí mật AI).

```bash
pnpm -s slack-memo-trial --from 2026-11-03 --to 2026-11-09 --channel C0123ABCD --channel C0456EFGH --gateway a1b2c3d4 --call-name "anh Phi"
pnpm -s slack-memo-trial --delete
```

- `--gateway`: dấu vân gateway AI (8 hex) ở trang Cài đặt AI hoặc dòng của `pnpm -s ai-check`; chỉ đưa khi đã kiểm gateway đó được nhận nội dung Slack. Lệch hay sai dạng thì lệnh dừng **trước** khi hỏi token.
- `--call-name`: cách người khác gọi bạn trong tin (tối đa 5); tên Slack của bạn tự thêm. Dùng cho AI và cho danh sách tin nhắc tên.
- Hỏi domain và token như `slack-check`; `--lookback`, `--max-threads`, `--max-minutes` như `slack-check` (`--max-minutes` chỉ tính phần đọc Slack; mỗi lần gọi AI có hạn 180 giây).
- `--show-host`: như `slack-check`.
- Exit: 0 xong, 1 lỗi hoặc một phần (`PARTIAL`), 2 sai cách dùng hoặc đầu vào, 3 dừng vì kiểm bảo mật (`STOP`: scope, workspace, channel, khoá gateway), 130 Ctrl+C (không ghi file).

| Dòng | Ý nghĩa |
|---|---|
| `AI status=ok gateway=match` / `STOP gateway_changed\|gateway_not_confirmed` / `FAIL credential:<lý do>` / `FAIL storage:<lý do>` | Key của app dùng được và base URL AI khớp dấu vân đã đưa; chưa gọi AI |
| `SCOPES …`, `WORKSPACE status=match`, `CHANNELS selected=… private=…`, `STOP …` | Như `slack-check`; thêm `STOP channel_external index=<n>`: channel thứ n chung với tổ chức khác, tạm không được gửi tới AI; `STOP channel_sharing_unknown index=<n>`: Slack không nói rõ nên cũng dừng |
| `READ ch<n> status=ok messages=… threads=… truncated=… threadsSkipped=… oldThreads=… lookbackNeededDays=… lookbackDays=… calls=… ms=…` | Đọc Slack thành bản ghi; `threadsSkipped` > 0 thì tăng `--max-threads` |
| `PEOPLE named=… missing=… calls=… stopped=…` / `RATE …` | Tra tên người viết bằng `users.info`; giới hạn tần suất của Slack |
| `SUMMARY ch<n> status=<done\|partial\|stopped\|not_run> stopReason=… points=… chunks=… chunksFailed=… chunksNotRun=… aiCalls=… retries=… threadsUnjudged=… messagesUnsummarized=… invalidCodes=… droppedPoints=… ms=…` | AI tóm các channel song song (171, 176); `stopReason` khác `none` là lỗi dừng (khoá gateway, key, gateway giới hạn), channel đang chạy cùng lúc cũng dừng theo |
| `MERGE status=<done\|skipped\|too_large\|failed\|stopped> reason=… items=… points=… dropped=… waitingMoved=… duplicates=… invalidCodes=… droppedItems=… mentions=… mentionsUncovered=… aiCalls=… ms=…` | AI gộp memo; `dropped` = ý bị rơi, `waitingMoved` = việc chờ tôi bị gộp sang nhóm khác, `mentionsUncovered` = tin nhắc tên chưa có ý nào |
| `AI_STATS calls=… resent=… waits=… waitedMs=… inputTokens=… outputTokens=… slowestMs=…` | (176) Số request tới gateway, gửi lại, số lần và thời gian gateway bảo chờ, số token (`none` = gateway không báo), lần gọi chậm nhất |
| `FILES count=3 out=<thư mục>` | Ba file chấm: `memo.md`, `points.md`, `scoring.md` |
| `OK channels=… aiCalls=… points=… dropped=… waitingMoved=… mentionsUncovered=… model=… ms=…` / `PARTIAL … stopReason=…` / `ABORTED` | Kết quả cả lệnh |

File ở `<dataDir>/catchup-trial/<giờ UTC>/` có chữ của các ý, tên channel và tên người, **không** có chữ của tin gốc (mỗi mã tin là link về Slack). Chữ do AI hay người khác viết chỉ hiện như chữ thường, địa chỉ trong chữ bị tách ra (`https: //…`). Không gửi file đi, không dán nội dung vào chat; chỉ báo lại số đếm theo `scoring.md`. Chấm xong thì `--delete` (xoá cả thư mục `catchup-trial`).

Máy cần proxy để ra Slack: đặt `NODE_USE_ENV_PROXY=1` cùng `HTTPS_PROXY`. Biến này làm cả lần gọi AI đi qua proxy; gateway AI nằm trong mạng nội bộ thì thêm host gateway vào `NO_PROXY` (chưa thử trên máy công ty).

## Tìm spec của tool

Story 170–178 (hậu tố `b` backend, `f` giao diện) trong lộ trình ở trên; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: slack-catchup`.
