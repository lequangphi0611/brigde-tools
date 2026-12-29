# Sản phẩm — chỉ mục cấp app

Bridge Tools là app localhost gồm nhiều tool trong một shell (ADR-0017). Trang này là điểm vào cho tài liệu sản phẩm; người sửa một tool đọc **hướng dẫn tool** của tool đó trước.

Ai dùng app, trong hoàn cảnh nào, và phản hồi dùng thật: [users.md](users.md).

## Tool

| Tool | Hướng dẫn tool | Vision | Lộ trình | Trạng thái |
|---|---|---|---|---|
| `translator` (GH Issue Translator) | [tools/translator/README.md](tools/translator/README.md) | [tools/translator/vision.md](tools/translator/vision.md) | MVP trong [roadmap.md](roadmap.md) | Đang chạy |
| `prompt-coach` (Prompt Coach) | [tools/prompt-coach/README.md](tools/prompt-coach/README.md) | [tools/prompt-coach/vision.md](tools/prompt-coach/vision.md) | [tools/prompt-coach/roadmap.md](tools/prompt-coach/roadmap.md) | Chưa có code, tạm dừng |
| `worklog-assistant` (Worklog Assistant) | [tools/worklog-assistant/README.md](tools/worklog-assistant/README.md) | [tools/worklog-assistant/vision.md](tools/worklog-assistant/vision.md) | [tools/worklog-assistant/roadmap.md](tools/worklog-assistant/roadmap.md) | Đang chạy |
| `todo` (Todo) | [tools/todo/README.md](tools/todo/README.md) | [tools/todo/vision.md](tools/todo/vision.md) | [tools/todo/roadmap.md](tools/todo/roadmap.md) | Đang làm |
| `slack-catchup` (Slack Catchup, tên tạm) | [tools/slack-catchup/README.md](tools/slack-catchup/README.md) | [tools/slack-catchup/vision.md](tools/slack-catchup/vision.md) | [tools/slack-catchup/roadmap.md](tools/slack-catchup/roadmap.md) | Có lệnh đo và API tới đọc, xoá memo, gỡ workspace; màn hình: cài đặt của admin, kết nối Slack, chọn channel (chưa tạo, đọc memo trên web) |
| `session-coach` (Session Coach) | [tools/session-coach/README.md](tools/session-coach/README.md) | [tools/session-coach/vision.md](tools/session-coach/vision.md) | [tools/session-coach/roadmap.md](tools/session-coach/roadmap.md) | Có lệnh `session-review` cho AI soi một session (chờ user chạy thử ở điểm dừng 1) và lệnh đo `session-scan`; chưa có trong app |

Thêm tool mới: skill `/roadmap` thêm một dòng vào bảng này; định danh `<tool>` dùng chung ở mọi nơi (ADR-0028 mục 1).

## Epic

| Epic | Mô tả |
|---|---|
| [epics/platform.md](epics/platform.md) | Nền tảng dùng chung: cấu trúc theo tool, đăng nhập và quyền, AI core |
| [epics/issue-split-view.md](epics/issue-split-view.md) | Xem issue chia đôi (tool translator) |
| [epics/relevant-inbox.md](epics/relevant-inbox.md) | Chuông và Inbox theo từng người: liên quan tới tôi, Quan tâm, Ghim, panel không modal (tool translator) |
| [epics/release-notes.md](epics/release-notes.md) | Có gì mới sau mỗi lần deploy: note theo góc người dùng, modal hiện một lần (nền tảng, mọi tool) |

## Sổ story

[roadmap.md](roadmap.md) là sổ đăng ký mọi story của toàn app. Số `NNN` đánh chung toàn repo (kể cả story platform và prompt-coach); spec ở `docs/features/NNN-slug/spec.md`, dòng `Tool:` trong spec ghi tool sở hữu.
