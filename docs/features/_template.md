# <NNN> — <Tên story>

- Trạng thái: draft | approved | in-progress | done
- Tool: translator | worklog-assistant | prompt-coach | todo | platform (cấu trúc repo, dùng chung)
- Context: Tracking | Translation | Notification
- Cần UI: có | không

## User story
Là <người dùng>, tôi muốn <hành động>, để <giá trị>.

## Hành trình (khi Cần UI: có)
Vai theo `docs/product/users.md`. Đang làm dở việc gì, vào từ đâu → các bước → biết đã xong bằng cách nào. Lần đầu dùng thấy gì; lỗi thì quay lại bằng cách nào.

## Acceptance criteria
Mỗi scenario → ít nhất một e2e test (UI) hoặc unit test (logic không có UI). Ghi rõ ở cột "Khoá bằng".

```gherkin
Scenario: <AC-1 tên>
  Given ...
  When ...
  Then ...
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/<nnn>-<slug>.spec.ts |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`):
- Aggregate / invariant / event thay đổi:
- Port mới hoặc đổi:
- ADR cần viết:

## UI (nếu có)
Kết quả design đã chốt: màn hình, state (loading/empty/error), copy, `data-testid` cần có.

## Hiệu năng
Không ảnh hưởng thì ghi một dòng "Không ảnh hưởng: <lý do>". Giới hạn người dùng thấy được thì viết thành AC.
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung):
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack):
- Gọi AI: số lần, cỡ đầu vào/đầu ra, timeout, có dùng lại kết quả không:
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không:

## Ngoài phạm vi

## Câu hỏi mở
- [ ] ...

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit.)
1. ...

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | | |
