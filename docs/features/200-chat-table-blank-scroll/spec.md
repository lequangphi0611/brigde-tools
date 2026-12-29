# 200 — Khoảng trắng khi cuộn trang chat có bảng worklog (bugfix)

- Trạng thái: done
- Tool: worklog-assistant
- Context: web (không đổi backend)
- Cần UI: không
- Loại: bugfix

## Lỗi
Trên trang soạn log bằng chat, hỏi "hôm qua log gì": bot trả lời kèm bảng worklog. Cuộn trang thì hiện một khoảng trắng dài dưới nội dung, càng hỏi càng dài.

## Nguyên nhân
Mỗi bảng ở `apps/app/web/src/tools/worklog-assistant/features/chat/LoggedTable.tsx` có nhãn ẩn `sr-only` dùng `position: absolute`. Khung cuộn `.log` ở `ChatPanel.module.css` không phải khung neo, nên nhãn neo theo cột chat (màn rộng) hoặc cả trang (màn hẹp), không bị khung cuộn cắt và kéo dài trang. Đo ở rộng 1280, cao 800: trang cao 824px, sau 6 câu hỏi là 2997px.

## Cách sửa
Cho `.log` thành khung neo (`position: relative`): mọi phần tử neo tuyệt đối trong tin nhắn cuộn theo khung chat. Không chỉ sửa ở `LoggedTable`, vì nhãn ẩn thêm sau này trong tin nhắn sẽ lặp lại lỗi.

## Acceptance criteria

```gherkin
Scenario: AC-1 Trang không dài thêm vì tin trong khung chat
  Given khung chat đã đầy và tự cuộn bên trong
  When hỏi thêm vài câu có bảng worklog, ở màn rộng, vừa và hẹp
  Then chiều cao cả trang không đổi

Scenario: AC-2 Khung chat vẫn cuộn như cũ
  When bot trả lời câu mới nhất
  Then câu trả lời mới nhất nằm trong tầm nhìn của khung chat
  And cuộn lên trong khung thì thấy câu hỏi đầu tiên
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | e2e | `e2e/specs/200-chat-table-blank-scroll.spec.ts` |

## Tác động domain
Không.

## Ngoài phạm vi
Bố cục bảng trong chat, bảng nháp.

## Kế hoạch implement
Một dòng CSS ở `ChatPanel.module.css`.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-29 | Tái hiện trên app giả ở 1280, 1000, 390 |
| GATE A | 2026-12-29 | User duyệt lộ trình có 200 kèm nguyên nhân; orchestrator chốt cách sửa theo quyền uỷ của campaign |
| 2 Test tái hiện | 2026-12-29 | E2e 200 đỏ 3/3 trước khi sửa (vd. rộng 1280: 1522 → 3127px). User cho khoá 2026-12-29 (GATE B), đã chạy `pnpm e2e:lock` |
| 3 Sửa | 2026-12-29 | Một dòng CSS ở `ChatPanel.module.css`; e2e 200, 095, 101, 192 xanh 82/82 |
| 4b Có gì mới | 2026-12-29 | Có note, agent `whats-new-writer` |
| 4 Verify + review | 2026-12-29 | Bỏ review: một dòng CSS, không đụng nội dung không tin cậy hay backend. Typecheck, 9423 unit, khoá e2e, migration, bundle xanh; e2e đầy đủ 1808/1808. Đã chụp 1280, 1000, 390 |
