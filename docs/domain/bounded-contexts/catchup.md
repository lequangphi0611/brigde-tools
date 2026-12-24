# Context: Catchup (tool slack-catchup)

- Vị trí code: `apps/app/src/tools/slack-catchup/contexts/catchup` (tạo ở 170)
- Loại: Core domain của tool
- Quyết định: ADR-0070 (kết nối Slack chỉ đọc), ADR-0071 (khoá gateway), ADR-0072 (tạo memo hai bước có đối chiếu), ADR-0073 (chạy nền trong process)

## Trách nhiệm
Đọc Slack trong phạm vi chỉ đọc đã chốt (170) và, từ 171, tạo memo từ tin đã đọc. 170: domain thuần và phần đọc. 171: tóm từng channel (bước 1 và 2 của hướng B). 172: gộp memo (bước 3 và 4), đọc channel thành bản ghi, tên người viết, lệnh chấm thử. 173: cấu hình của admin (domain, workspace được phép, xác nhận gateway), bảng đầu tiên. 174: kết nối Slack của từng người. 175: danh sách channel gộp các workspace và kiểm lựa chọn. 176: tạo memo chạy nền và lưu memo. 177: đọc, liệt kê, xoá memo. 178: gỡ workspace trọn luồng. Chưa có event.

## Model (170)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Method đọc Slack | `SLACK_READ_METHODS`, `isSlackReadMethod` | Danh sách cố định; lớp vận chuyển chặn method khác |
| Scope cho phép | `ALLOWED_SLACK_USER_SCOPES`, `BACKGROUND_SLACK_USER_SCOPES` (`identify`), `slackScopeCheck` | `ok` / `missing` / `extra` (từ chối) / `unreadable` (từ chối); scope nền được phép không tính thừa hay thiếu |
| User token Slack | `SlackUserToken`, `parseSlackUserToken` | Kiểu có nhãn khai ở port; chỉ `xoxp-` |
| Domain Slack được phép | `SlackAllowedDomain`, `slackWorkspaceMatch` | Host phải đúng `<tên>.slack.com` hoặc `<tên>.enterprise.slack.com` (bổ sung 2026-12-24); lệch chỉ báo dạng host |
| Chọn channel | `selectChannels`, `MAX_SELECTED_CHANNELS` (5) | ID phải có trong danh sách channel của token |
| Cửa sổ đọc | `VnDateWindow`, `vnDateWindow` | Khoảng ngày giờ VN (≤ 60 ngày) + số ngày đọc lùi (0–90) |
| Thread cũ có trả lời mới | `classifyHistory().oldThreads` | Tin gốc trước khoảng ngày có `latest_reply` từ đầu khoảng ngày trở đi |

## Model (171, tạo memo)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Bản ghi channel | `ChannelTranscript`, `buildChannelTranscript` | Tin lẻ và thread theo thời gian; thread = tin gốc + ≥ 1 trả lời trong khoảng; tin gốc trước khoảng chỉ làm bối cảnh (`beforePeriod`); bỏ tin rỗng, vào/ra channel; cắt tin > `MAX_MESSAGE_CHARS` (4 000) |
| Mã tin | `TranscriptMessage.code` (`m<n>`) | Đánh theo thời gian trên cả channel; chỉ sống trong một lần tạo memo; `ts` giữ để dựng link |
| Phần (tóm channel) | `SummaryChunk`, `planSummaryChunks`, `retryChunkOf` | Ngân sách `DEFAULT_CHUNK_CHARS` (40 000); thread trọn một phần khi vừa, quá dài thì chia phần liên tiếp có tin gốc lặp lại (`repeated`) |
| Người đọc memo | `CatchupReader`, `parseCatchupReader` | Mã Slack, tên, cách gọi; nằm trong nội dung gửi AI, không trong system prompt |
| Nhóm của memo | `NOTE_GROUPS` | `waiting_on_me`, `decided`, `deadline_scope_change`, `open_issue`, `fyi` |
| Phán quyết thread | `ThreadVerdict` (`has_points` / `nothing`) | Mỗi thread của phần phải có; ý dẫn tới tin của thread thì là `has_points` |
| Kiểm đầu ra | `CHANNEL_NOTES_SCHEMA`, `parseChunkOutput` | Mã tin phải thuộc phần; mã lạ, ý hỏng, phán quyết lạ bị bỏ và đếm |
| Khoá gateway | `gatewayLockVerdict`, `GatewayFingerprint` | Dấu vân base URL (8 hex) phải khớp đúng dấu vân đã xác nhận |

## Model (172, gộp memo)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Mã ý có tiền tố channel | `MemoPoint.code` (`ch1-p3`), `memoPointCode` | `p<n>` chỉ duy nhất trong một channel; nhãn `ch1`…`ch5` theo thứ tự channel đã chọn |
| Gộp memo | `MERGE_SYSTEM_PROMPT`, `mergeContent`, `MEMO_SCHEMA`, `parseMemoOutput` | AI chỉ thấy chữ của ý; mục `{group, text, pointCodes}`; mã ý lạ, mục hỏng bị bỏ và đếm |
| Ý bị rơi, việc chờ tôi bị gộp sang nhóm khác | `memoCrossCheck` | Ý không mục nào dẫn; ý `waiting_on_me` chỉ được dẫn ở nhóm khác. Cả hai hiện riêng cuối memo |
| Ý trùng hẳn | `dedupeMemoPoints` | Cùng channel, nhóm, tập mã tin, chữ (không phân biệt hoa thường); ý gần giống để AI gộp |
| Tin nhắc tên | `findReaderMentions`, `ReaderMention` | Code lọc: tag `<@mã>`, tên hoặc cách gọi đứng riêng thành từ; bỏ tin của người đọc và tin bối cảnh |
| Link tin gốc | `slackMessageLink` | Code dựng từ địa chỉ workspace đã khớp domain, mã channel, `ts`; không lấy link AI viết |

## Model (173, cấu hình của admin)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Workspace được phép | `AllowedWorkspace`, `addWorkspaceRefusal` | `id` bền, tên, host mà token phải khớp đúng; tối đa 10; host và tên không trùng |
| Host trong domain | `hostWithinDomain` | Domain thường: chỉ chính nó. Domain tổ chức: chính nó hoặc `<workspace>.slack.com`; 174 còn phải kiểm `enterprise_id` |
| Xác nhận gateway | `GatewayConfirmation`, `readConfirmedGateway` | Dấu vân, thời điểm, người xác nhận; giá trị hỏng đọc như chưa xác nhận |
| Trạng thái gateway | `gatewayStatusOf` | `no_gateway` / `not_confirmed` / `changed` / `confirmed`, cùng luật `gatewayLockVerdict` |

Lưu: bảng `catchup_workspace` (migration 0047); `SettingStore` `catchup.slackDomain`, `catchup.gatewayConfirmation`.

## Model (174, kết nối Slack)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Kết nối Slack | `StoredSlackConnection` | Khoá người + workspace; token niêm phong, dạng che, `team_id`, mã người Slack, `enterprise_id` |
| Kiểm token | `checkSlackAuth` | Thứ tự: scope, cài cho cả tổ chức, host, định danh, `enterprise_id` |
| Lỗi gọi Slack | `slackCallRefusal` | Chỉ mã nói về chính token mới là `token_rejected`; mã khác không kết luận token hỏng |
| Trạng thái | `slackConnectionStateOf`, `rejectionOf` | Không mở được niêm phong thắng mọi lý do khác |

Lưu: bảng `catchup_connection` (migration 0048). Bất biến: không kết nối nào thuộc workspace ngoài danh sách (178: gỡ workspace xoá mọi kết nối ở đó trong cùng transaction); mọi kết nối dưới một domain tổ chức có cùng `enterprise_id` lúc lưu.

## Model (175, chọn nguồn của memo)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Channel để chọn | `CatchupChannel`, `mergeChannels`, `findChannel` | Bỏ trùng khi cùng mã và cả hai bên đánh dấu dùng chung; thuộc workspace đứng trước |
| Lựa chọn của memo | `MemoSelection`, `selectionInputProblem`, `resolveSelection` | 1–5 channel, khoảng ngày giờ VN ≤ 60 ngày, không tương lai; channel phải có trong danh sách của token, không trùng, và Slack nói rõ là không chung với tổ chức khác (176: có chung thì `channel_external`, không nói rõ thì `channel_sharing_unknown`) |

## Model (176, lần tạo memo)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Trạng thái memo | `MEMO_STATUSES`, `memoOutcome` | `running` → `done` / `partial` / `failed` / `cancelled` / `interrupted`; có ý thì ít nhất là `partial` |
| Đọc channel ra sao | `ChannelReadStatus` | Khác `ok` thì channel không có trong memo |
| Chỗ của tin | `MessageRef`, `messageRefs` | Mã tin, `ts`, `threadTs` của tin được dẫn; phần duy nhất của bản ghi channel được lưu |

Lưu: `catchup_memo`, `catchup_memo_channel`, `catchup_memo_ai_call` (migration 0049). Bất biến: cả app tối đa một memo `running`; không cột nào có chữ hay người viết của tin gốc; tên và host workspace chụp lúc tạo.

## Model (177, đọc memo)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Nội dung memo | `MemoDetail`, `memoDetailOf` | Mục, ý, ý bị rơi, tin nhắc tên, độ phủ; dựng từ phần đã lưu, không hỏi Slack |
| Nguồn của ý | `MemoSource`, `slackMessageTime` | Giờ gửi và link của một tin gốc; không có chữ hay người viết |
| Thread không có ý nào | `ChannelSummaryCoverage.threadsWithoutPoints` | Có phán quyết mà không ý nào dẫn tới; chỗ của tin gốc được lưu để người đọc mở lại. Đi cùng `messagesUncited` |

Bất biến: chỉ chủ memo đọc và xoá được, người khác nhận như không tồn tại; xoá memo xoá cả ba bảng trong một transaction, và chữ của nó không còn trong `app.db` (`secure_delete` bật từ lúc mở DB, ADR-0004); không thread nào AI đã đọc biến mất mà người đọc không thấy.

## Port
- `SlackGateway` (`tools/slack-catchup/shared/ports/slack-gateway.port.ts`): ACL chỉ đọc tới Slack Web API. Fake `FakeSlackGateway` (`tools/slack-catchup/test-harness/`), adapter `HttpSlackGateway` (`infrastructure/slack-http/`, chỉ composition root dựng). Contract test chung: `shared/ports/testing/slack-gateway.contract.ts`. (172) Thêm `userInfo` (`users.info`): chỉ mã và tên hiển thị.

## Application (170)
- `SlackCallBudget`: chờ khi bị giới hạn tần suất (Retry-After, mặc định 30 giây, trần 120, tối đa 3 lần gọi lại), trần thời gian tổng, huỷ bằng signal.
- `SlackChannelReader`: đọc mọi trang history của một cửa sổ, và trả lời của một thread.

## Application (171)
- Port `CatchupAi` (`application/catchup-ai.port.ts`): một lần gọi AI có cấu trúc; tool không thấy key, base URL hay provider. Adapter `catchupAiOf` / `buildRealCatchupAi` ở composition root: credential của Kho bí mật AI (của app ở 172, theo người dùng ở 176), khoá gateway trước mỗi lần gọi, chỉ `AnthropicApiProvider`. Fake `ScriptedCatchupAi` (`tools/slack-catchup/test-harness/`).
- `SummarizeChannel`: mỗi phần một lần gọi, hỏi lại một lần thread thiếu phán quyết; lỗi dừng (`CATCHUP_AI_STOP_REASONS`: khoá gateway, credential, key bị từ chối, gateway giới hạn, huỷ) thì không gọi thêm; (176) `concurrency` cho nhiều phần chạy cùng lúc; lỗi tạm chỉ hỏng phần đó. Trả `ChannelSummary` (ý `p<n>`, phán quyết, độ phủ là số đếm, trạng thái `done` / `partial` / `stopped`). Không log, không lưu.

## Application (172)
- `readChannelTranscript`: history của cửa sổ đọc, trả lời của thread trong khoảng và thread cũ có trả lời mới (tối đa `maxThreads`), dựng bản ghi; trả số đếm cho độ phủ.
- `lookupPeople`: `users.info` cho mỗi mã người qua `SlackCallBudget`; tên làm sạch, cắt 80 ký tự; lỗi một người chỉ thiếu tên người đó.
- `MergeMemo`: ý của mọi channel (bỏ trùng hẳn) → một lần gọi AI → kiểm mã ý, ý bị rơi, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên (`covered` khi một ý được dẫn dựa vào tin đó). Trả `CatchupMemo` (`done` / `skipped` / `too_large` / `failed` / `stopped`). Không log, không lưu (176 lưu).
- Lệnh chấm thử `slack-memo-trial` (`tools/slack-catchup/cli/slack-memo-trial/`): ghép các bước trên với `SummarizeChannel`; runtime ở composition root (`slackMemoTrialRuntime`: app.db chỉ đọc, key của app, kiểm khoá gateway trước khi đọc Slack).

## Application (173)
- `SourceSettings`: đọc cấu hình, đặt domain (đổi chỉ khi danh sách workspace trống), thêm/xoá workspace, xác nhận gateway (dấu vân admin đang nhìn phải bằng giá trị hiện tại). Mỗi lần ghi một `UnitOfWork.run`, một dòng `[catchup]` chỉ có mã và id.
- Port `AllowedWorkspaceRepository` (`SqliteAllowedWorkspaceRepository`), `CurrentAiGateway` (composition root bọc `GetAiSettings`: chỉ dấu vân và dạng che).

## Application (174)
- `SlackCredentials`: file duy nhất mở niêm phong. `forUser` (token chỉ khi `connected`, không gọi Slack), `verify` (`auth.test` một lần, đánh dấu hoặc bỏ đánh dấu cần nhập lại, bỏ qua khi token vừa được thay), `reportFailure` (175, 176 báo lỗi giữa chừng).
- `SlackConnections`: xem, lưu hoặc thay, kiểm tra, xoá kết nối của chính người gọi. Từ chối thì không ghi gì và không tạo khoá chủ.
- Port `SlackConnectionRepository` (`SqliteSlackConnectionRepository`). `SourceSettings.removeWorkspace` dùng `countForWorkspace`, `deleteForWorkspace` (178).

## Application (175)
- `CatchupChannels`: `list` (channel và trạng thái từng workspace của chính người gọi, hỏi song song, trần 20 giây, không cache), `checkSelection` (176 gọi trước khi tạo memo). Token qua `SlackCredentials.forUser`, lỗi qua `reportFailure`.
- `listChannels`: mọi trang `users.conversations`; hai lệnh 170, 172 dùng chung.

## Application (176)
- `MemoRuns`: kiểm (cách gọi, AI, lựa chọn, token), tạo hàng `running`, chạy nền, huỷ, memo mới nhất; `recover` lúc app lên, `stop` lúc app tắt. Tiến độ ở bộ nhớ, báo qua chủ đề đẩy `slack-catchup.memo` tới chủ memo.
- `createMemo`: đọc từng channel → tên người theo workspace → tóm song song → gộp → kết luận. Không ghi DB, không log.
- `MemoAiCalls`: mọi lần gọi AI của một memo. Tối đa 3 cùng lúc, chờ và gửi lại một lần khi gateway bảo chờ (≤ 120 giây) rồi chạy từng lần một, lỗi dừng cắt tất cả, ghi số đo. `slack-memo-trial` cũng dùng.
- Port `MemoRepository` (`SqliteMemoRepository`), `MemoAiSource` (`catchupMemoAiOf` ở composition root: key riêng, chưa có thì key app; đọc lại xác nhận gateway mỗi lần gọi).

## Application (177)
- `MemoRuns.list`, `read`, `delete`: của chính người gọi. Xoá từ chối memo đang chạy (`memo_running`); memo dở của lần app trước xoá được.
- Port `MemoRepository` thêm `listOf`, `resultOf`, `remove`.

## Application (178)
- `SourceSettings.removeWorkspace`: còn người kết nối hoặc còn memo chạy thì đòi `confirmed`; xoá kết nối của mọi người và workspace trong một transaction, xong mới gọi `MemoRuns.stopIn`. `view()` kèm số người kết nối và có memo đang chạy hay không.
- `MemoRuns.isRunningIn`, `stopIn`: memo đang chạy của bất kỳ ai có channel ở workspace đó thành `cancelled`, `reason = workspace_removed`, báo chủ memo. `MemoView.channels[].workspaceRemoved` tính lúc đọc từ danh sách workspace hiện tại; id không cấp lại nên nhãn không bao giờ mất.

## Luật
- Không import tool khác, `contexts/` gốc, `@app/ai-core` (L19). Gọi AI chỉ qua port `CatchupAi`; adapter chỉ dựng `AnthropicApiProvider`, tool không nhắc `claude` CLI hay `child_process` (L19, ADR-0071).
- Không lưu tin gốc; token và nội dung không vào log hay output.
