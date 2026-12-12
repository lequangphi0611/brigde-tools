# ADR-0045: Context Logging Rules: bộ rule có phiên bản bất biến, Worklog đọc bản chụp theo ID + phiên bản

- Trạng thái: Proposed (2026-12-12, spec 093)
- Ngày: 2026-12-12
- Liên quan: story 093 (`docs/features/093-logging-rules-mapping/spec.md`), 094 (instruction, nhiều bộ), 095/096/099 (người đọc bản chụp), roadmap worklog-assistant mục "ADR cần viết" dòng 4, vision worklog-assistant 10.5 (B2) và quyết định 6; ADR-0028 (context theo tool, luật import), ADR-0008 (một chuỗi migration, thời gian từ `Clock`), ADR-0011 (event chỉ chứa ID), ADR-0044 (cổng Jira dùng chung trong tool)

## Bối cảnh
- GATE 2 của vision chọn B2: hai context trong tool worklog-assistant, **Logging Rules** (bộ rule, bảng ánh xạ, mẫu tham chiếu, instruction, share/copy, phiên bản) và **Worklog** (kết nối Jira, đọc worklog, nháp, kiểm, log, ví dụ sửa).
- Worklog cần bộ rule ở nhiều thời điểm: lúc AI soạn nháp (095), lúc kiểm trước khi log (096), và lâu sau đó khi chọn ví dụ sửa (099: loại ví dụ của phiên bản đã đổi ticket/mẫu) và đo G3 (đứt chuỗi khi rule đổi). Ba việc sau cần biết **chính xác** bộ rule đã dùng, kể cả khi người dùng đã sửa hay xoá bộ (094).
- Context không được import domain/repository của nhau (`apps/app/src/CLAUDE.md`, L9).
- Bộ rule có thể được sửa ở hai tab cùng lúc.

## Các lựa chọn
1. **Bộ rule có phiên bản bất biến**: mỗi lần lưu có thay đổi tạo phiên bản mới (toàn bộ nội dung, JSON đã chuẩn hoá); Worklog chỉ giữ `(ruleSetId, version)` và đọc **bản chụp** qua API đọc của Logging Rules, nối bằng adapter ở composition root. Lưu gửi phiên bản gốc; lệch thì từ chối.
2. Bộ rule sửa tại chỗ (một bản), Worklog sao chép nội dung rule vào mỗi nháp/ví dụ. Không cần phiên bản nhưng nhân bản dữ liệu, không so được "rule đã đổi chưa" giữa hai lần, và share/copy (100) cũng phải tự làm bản chụp.
3. Bảng chuẩn hoá theo dòng (dự án, mẫu, ticket mỗi thứ một bảng) có cột phiên bản. Truy vấn được từng phần nhưng ghi một phiên bản là nhiều bảng, và chưa có nhu cầu truy vấn theo phần.

## Quyết định
Chọn **1**.
- Code ở `apps/app/src/tools/worklog-assistant/contexts/logging-rules/{domain,application,infrastructure}`. Logging Rules và Worklog không import nhau (code không phải test). Logging Rules dùng `JiraGateway` của tool chỉ khi cần kiểm ticket (093b), không dùng gì khác của Worklog.
- `RuleSet { id, ownerUserId, createdAt }` + `RuleSetVersion { ruleSetId, version, savedAt, content }`. `version` tăng liên tục từ 1 theo từng bộ; phiên bản **không bao giờ bị sửa hay xoá** (094 xoá bộ thì giữ phiên bản hoặc đánh dấu bộ đã xoá, để tham chiếu cũ vẫn đọc được; chốt ở 094). ID bộ `AUTOINCREMENT`, không dùng lại.
- Lưu: kiểm + chuẩn hoá toàn bộ nội dung; `baseVersion` phải bằng phiên bản hiện hành (hoặc `null` khi chưa có bộ), không thì `version_conflict`; nội dung chuẩn hoá giống hệt phiên bản hiện hành thì không tạo phiên bản. Một transaction.
- **Bản chụp** `RuleSetSnapshot { ruleSetId, version, savedAt, rows[, instruction (094)] }`: `ReadRuleSetSnapshot.current(ownerUserId)` và `.of(ownerUserId, ruleSetId, version)` (chỉ của chính chủ; khác → `not_found`). Đây là hợp đồng với Worklog: chỉ thêm trường, không đổi nghĩa trường cũ. Port phía Worklog (do Worklog khai) và adapter bọc `ReadRuleSetSnapshot` ở composition root làm ở story đọc đầu tiên (095).
- Nội dung phiên bản lưu JSON một cột (`logging_rule_set_version.content`), đọc bằng schema strict; hỏng là lỗi lưu trữ.
- 093: mỗi người tối đa một bộ (index duy nhất theo owner, 094 xoá bằng migration mới). Không domain event, không dòng log (nội dung là dữ liệu công ty).

## Hệ quả
- Nháp, ví dụ sửa, số đo G3 chỉ cần lưu hai số; so "rule đã đổi chưa" là so `(ruleSetId, version)`.
- Dữ liệu tăng theo số lần lưu có thay đổi (mỗi phiên bản vài KB, tối đa 50 dự án). Chưa dọn phiên bản cũ; nếu cần sau này phải giữ mọi phiên bản còn được tham chiếu.
- Share/copy (100) là tạo bộ mới cho người nhận từ một bản chụp; không theo dõi gốc.
- Ngữ nghĩa khớp mẫu tham chiếu chốt ở spec 093 (D-3) nhưng code khớp nằm ở story dùng đầu tiên (096); 096 chọn chỗ đặt (Logging Rules công bố hàm khớp qua bản chụp hay Worklog tự khớp theo ngữ nghĩa đã chốt) và ghi bổ sung vào ADR này.
- Thêm luật vào L17 (`architecture.test.ts`): không import chéo hai context; `RuleSetRepository` chỉ khai ở application Logging Rules, chỉ `SqliteRuleSetRepository` cài, chỉ composition root dựng.
