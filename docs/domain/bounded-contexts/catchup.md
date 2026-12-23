# Context: Catchup (tool slack-catchup)

- Vị trí code: `apps/app/src/tools/slack-catchup/contexts/catchup` (tạo ở 145)
- Loại: Core domain của tool
- Quyết định: ADR-0061 (kết nối Slack chỉ đọc)

## Trách nhiệm
Đọc Slack trong phạm vi chỉ đọc đã chốt (145) và, từ 146, tạo memo từ tin đã đọc. Story 145 chỉ có domain thuần và phần đọc; chưa có bảng, event hay migration.

## Model (145)
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Method đọc Slack | `SLACK_READ_METHODS`, `isSlackReadMethod` | Danh sách cố định; lớp vận chuyển chặn method khác |
| Scope cho phép | `ALLOWED_SLACK_USER_SCOPES`, `slackScopeCheck` | `ok` / `missing` / `extra` (từ chối) / `unreadable` (từ chối) |
| User token Slack | `SlackUserToken`, `parseSlackUserToken` | Kiểu có nhãn khai ở port; chỉ `xoxp-` |
| Domain Slack được phép | `SlackAllowedDomain`, `slackWorkspaceMatch` | Host phải đúng `<domain>.slack.com`; lệch chỉ báo dạng host |
| Chọn channel | `selectChannels`, `MAX_SELECTED_CHANNELS` (5) | ID phải có trong danh sách channel của token |
| Cửa sổ đọc | `VnDateWindow`, `vnDateWindow` | Khoảng ngày giờ VN (≤ 60 ngày) + số ngày đọc lùi (0–90) |
| Thread cũ có trả lời mới | `classifyHistory().oldThreads` | Tin gốc trước khoảng ngày có `latest_reply` từ đầu khoảng ngày trở đi |

## Port
- `SlackGateway` (`tools/slack-catchup/shared/ports/slack-gateway.port.ts`): ACL chỉ đọc tới Slack Web API. Fake `FakeSlackGateway` (`tools/slack-catchup/test-harness/`), adapter `HttpSlackGateway` (`infrastructure/slack-http/`, chỉ composition root dựng). Contract test chung: `shared/ports/testing/slack-gateway.contract.ts`.

## Application (145)
- `SlackCallBudget`: chờ khi bị giới hạn tần suất (Retry-After, mặc định 30 giây, trần 120, tối đa 3 lần gọi lại), trần thời gian tổng, huỷ bằng signal.
- `SlackChannelReader`: đọc mọi trang history của một cửa sổ, và trả lời của một thread.

## Luật
- Không import tool khác, `contexts/` gốc, `@app/ai-core` (L19). Từ 146, gọi AI qua port của tool, composition root nối provider API (không `claude` CLI).
- Không lưu tin gốc; token và nội dung không vào log hay output.
