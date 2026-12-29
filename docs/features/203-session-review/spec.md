# 203 — AI soi một session: lệnh `session-review` (203b)

- Trạng thái: done
- Tool: session-coach
- Context: coaching (mới), session-reading (đọc session)
- Cần UI: không
- Phần: 203b (trọn story 203, là lệnh, không có giao diện; lộ trình `docs/product/tools/session-coach/roadmap.md`)

## User story
Là admin, tôi muốn gõ một lệnh rồi nhận tối đa ba lời khuyên về cách tôi làm việc với Claude Code, mỗi lời có bằng chứng và một cách sửa chép được, để khỏi phải tự đọc log hay đọc bảng số; và tôi thấy đúng nội dung sẽ gửi trước khi nó rời máy.

## Acceptance criteria

```gherkin
Scenario: AC-1 Tool tự tìm nguồn và dự án
  Given chưa có file cài đặt
  When chạy `session-review`
  Then tool tìm thư mục session của Windows (kể cả CLAUDE_CONFIG_DIR) và của mọi người dùng trong từng distro WSL đang chạy
  And distro đang tắt thì không mở, chỉ nói cách xem sau; một nguồn lỗi không làm hỏng nguồn khác
  And ghi `review-setup.txt` có sẵn các nguồn và các dự án có session gần đây, rồi nói phải mở file nào, sửa gì, chạy gì tiếp
  And `--setup` tìm lại mà giữ mọi dấu và từ đã khai

Scenario: AC-2 Mặc định không dự án nào
  Then dự án nào cũng chưa được đánh dấu; chưa đánh dấu thì không đọc session và không gọi AI
  And dự án có dòng `[ ]` thì không được đọc, kể cả khi thư mục chứa nó đã được đánh dấu
  And từ phải che ghi kiểu nào cũng được hiểu (dấu phẩy, nháy, `[x]`); từ không che được (dòng `#`, có ngoặc, có gạch ngang hay hai chấm, một chữ cái) thì báo dòng, không bỏ qua im lặng
  And `--setup` không ghi đè file đang viết sai, và không tự đánh dấu thư mục chỉ khác hoa thường ở Linux
  And dấu lạ, đường dẫn sai, dòng nằm sai mục thì báo số dòng và cách sửa, không đoán
  And file sửa bằng Notepad (BOM, CRLF, đường dẫn có `\` hay ngoặc kép) đọc được

Scenario: AC-3 Xem trước, gửi đúng thứ đã xem
  When dựng hồ sơ xong
  Then tool ghi đúng từng chữ sẽ gửi ra `review-<mã>.md`, nói nơi nhận và số ký tự, rồi dừng; chưa gọi AI
  When `--send`
  Then thứ được gửi là nội dung đang nằm trong file đó, không dựng lại
  And admin xoá bớt chữ thì gửi bản đã xoá; có chữ mới thì không gửi
  And sổ ghi có một dòng (lúc nào, session nào, tới đâu, bao nhiêu ký tự) **trước** khi gửi; không ghi được sổ thì không gửi
  And dựng lại hồ sơ mà admin đã xoá bớt chữ thì nói rõ các chữ đó có lại
  And nơi nhận khác lần đồng ý trước, hoặc khác nơi đã báo lúc dựng, thì dừng (exit 3) tới khi có `--new-ai`, và nói phần nào khác (cách gọi, địa chỉ, model, tài khoản); đồng ý một lần là đủ
  And nơi nhận được kiểm lại ngay trước mỗi lượt gọi

Scenario: AC-4 Chọn session
  When không chỉ session nào
  Then tool chọn session chưa soi có nhiều phút đọng nhất; không có thì session **đã xong** có từ 3 câu có vẻ là lời sửa hay lời dặn
  And không có gì nổi lên thì nói thẳng và không gửi gì
  And `--session <mã>` chọn một session; `review-sessions.md` liệt kê session soi được, và đường dẫn làm session khác bị loại

Scenario: AC-5 Code kiểm bằng chứng
  Then một phát hiện chỉ được giữ khi dẫn dòng có thật trong bản đã gửi và dòng đó hợp với loại phát hiện
  And bỏ phát hiện chỉ dựa vào lúc chờ user hay khoảng "chưa rõ", dưới 3 phút mà không đỏ lặp, không có số đo nào, trùng, hay quá 3
  And bỏ phát hiện có link, lệnh tải về hay cài thêm, nới quyền, thêm hook, xoá file, bỏ test hay bỏ kiểm trong cách sửa; kiểm trên đúng chữ sẽ in
  And lời dặn đúng ("đừng bỏ qua test", `npx vitest run <file>`, tên file có đuôi lạ) không bị bỏ
  And câu trả lời không theo khuôn thì báo lỗi, không coi là "không có gì"

Scenario: AC-6 Phản biện
  Then lượt AI thứ hai đọc lại đúng bản đã gửi và cố bác từng phát hiện
  And phát hiện bị bác, hoặc không được nhắc tới, thì không tới tay admin
  And lượt phản biện hỏng thì không có kết quả nào, không đưa phát hiện chưa kiểm
  And lượt đầu không nêu gì hợp lệ thì không gọi lượt hai

Scenario: AC-7 Con số do code tính
  Then mọi con số ở phần "Thấy" do code tính từ dòng thời gian: tổng phút chờ, số lần chạy, số lần đỏ, bao nhiêu session khác cũng vậy
  And câu nào của AI có số đo thì bị bỏ
  And "lặp lại" nghĩa là cùng một chuyện ở từ 3 session, tính cả session này: cùng lệnh hay cùng agent, cùng dự án, và chính session này cũng như vậy
  And dẫn nhiều thứ thì xét thứ tốn nhiều phút nhất; nhãn gom nhiều lệnh không tên thì không so
  And câu giống câu được dẫn ở session khác thì code tự nối thêm

Scenario: AC-8 Trang phát hiện
  Then mỗi phát hiện có: chuyện gì, thấy gì kèm dòng làm chứng, AI đoán vì sao, cách hiểu khác, một cách sửa trong khung để chép, khi nào biết là có ích
  And bí danh được trả lại tên thật để chép được ngay
  And mới thấy ở một session thì thay đổi lâu dài (CLAUDE.md, skill, agent, env) ghi là "để dành"
  And AI có nêu mà tool loại hết thì nói đúng như vậy, không nói "không có gì"
  And không có gì đáng sửa là một kết quả; trang mời báo lại chỗ tool bỏ sót

Scenario: AC-9 Màn hình dán lại được
  Then màn hình không bao giờ có tên dự án, đường dẫn, id đầy đủ, từ riêng, câu của user hay chữ của AI
  And mỗi lỗi nói phải làm gì tiếp; lỗi lạ chỉ in một mã

Scenario: AC-10 Dọn và dừng
  Then `--delete` xoá hồ sơ, phát hiện, danh sách; giữ file cài đặt và sổ ghi
  And Ctrl+C dừng được ở mọi bước, kể cả khi AI đang chạy
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `cli/session-review/{find-setup,run-session-review}.test.ts`, `…/session-reading/application/list-projects.test.ts`, `…/infrastructure/wsl-distro-status.test.ts` |
| AC-2 | unit | `cli/session-review/{setup-file,run-session-review}.test.ts` |
| AC-3 | unit | `cli/session-review/{review-record,run-session-review}.test.ts`, `apps/app/src/composition-root.session-review.wiring.test.ts` |
| AC-4 | unit | `cli/session-review/run-session-review.test.ts`, `…/session-reading/application/prepare-dossiers.test.ts` |
| AC-5, AC-6 | unit | `…/coaching/domain/{ai-text,check-findings}.test.ts`, `…/coaching/application/review-session.test.ts` |
| AC-7 | unit | `…/coaching/domain/seen.test.ts`, `…/session-reading/application/prepare-dossiers.test.ts` |
| AC-8 | unit | `…/coaching/domain/finding-page.test.ts` |
| AC-9, AC-10 | unit | `cli/session-review/{run-session-review,review-input}.test.ts`, `cli/coach-folder.test.ts` |

Đường dẫn tính từ `apps/app/src/tools/session-coach/`; `…` = `contexts`.

## Hợp đồng cho story sau
- **204:** `findSetup`, `parseSetup` là bản đầu của "Tìm giúp tôi" và chỗ khai dự án, từ riêng. Lệnh để cả hai ở file trên máy; app sẽ lưu DB.
- **205, 206:** `ReviewSession.run(sent, { recipient, signal })` không biết lệnh, ổ đĩa hay provider. `SentDossier` gồm chữ đã gửi, `SessionDossier`, `DossierFacts`.
- **206:** `CoachAi` là một lần gọi, không tự gọi lại. Nơi nhận đổi trả `recipient_changed`, chưa gửi gì.
- **208:** `CoachFinding.evidence` và `DossierFacts` cho biết lệnh nào cần đo lại; nhãn là bí danh theo từng hồ sơ, nên 207 phải lưu tên thật.

## Tác động domain
Context mới `coaching`. Hợp đồng mới `shared/dossier/dossier-facts.ts` (số đo đi kèm hồ sơ, không gửi AI). Port mới `CoachAi`; `DistroStatus` thêm `installed()`. Không bảng, event, dependency mới. ADR-0082.

## Quyết định thiết kế
| # | Quyết định | Cái mất |
|---|---|---|
| D-1 | File cài đặt là chữ thường với `[x]`, không phải JSON | Phải tự viết bộ đọc |
| D-2 | Bản xem trước chỉ được xoá bớt | Không thay chữ tại chỗ được; muốn che thì khai ở mục 3 |
| D-3 | Dấu nơi nhận gồm cách gọi, địa chỉ, model, tài khoản; đọc cả file `--settings` và phần định tuyến trong cài đặt Claude Code của người dùng | Đổi model cũng bị hỏi lại một lần |
| D-4 | Người phản biện im lặng về một phát hiện là bác | Có thể mất một phát hiện đúng |
| D-5 | Câu AI có con số đo thì bỏ cả câu | Đôi khi mất lời giải thích hay |
| D-6 | Từ 3 session mới gọi là lặp lại; chưa lặp thì cách sửa lâu dài để dành | Lời khuyên đúng ngay lần đầu phải chờ |
| D-7 | Hồ sơ cộng 6 000 ký tự của lượt hai dài hơn trần của nơi nhận thì không gửi, không cắt | Đặt `maxInputChars` dưới 30 000 thì hồ sơ dài không gửi được |
| D-8 | Dòng `[ ]` thắng thư mục cha `[x]` | Muốn cho cả thư mục con thì phải đánh dấu từng dòng |

## Hiệu năng
- Đọc: như 211, 212; thêm một lần liệt kê dự án ở `--setup`, chỉ mở phần đầu tối đa 3 file mỗi dự án, trần 2 MB mỗi file.
- Gọi AI: tối đa 2 lần mỗi session, lần lượt; vào tối đa khoảng 24 000 ký tự hồ sơ cộng khoảng 4 000 ký tự lời dặn, lần hai thêm tối đa 3 phát hiện. Hạn mỗi lần 15 phút, không tự gọi lại.
- Chờ quá 1 giây: in đang ở lượt nào; Ctrl+C dừng được.

## Ngoài phạm vi
- Giao diện, chạy nền, lưu quyết định, đo trước và sau (204–209).
- Phát hiện về rule, skill, agent dùng chưa hợp lý, task hiểu sai (215, 216 và sau).
- Gửi lại từng phần khi một lượt hỏng: chạy lại `--send` là gọi lại từ lượt một.

## Chưa kiểm được
- Chưa chạy trên Windows, WSL hay session thật nào; chưa gọi AI thật lần nào. Chất lượng phát hiện chỉ biết ở điểm dừng 1.
- Đăng nhập Claude CLI bằng tài khoản khác, hay đổi model hằng ngày bằng `/model`, thì dấu nơi nhận không đổi. Hook `UserPromptSubmit` khai trong cài đặt Claude Code có thể vẫn chạy khi app gọi CLI.
- Hai distro có cùng đường dẫn dự án thì chọn một là chọn cả hai, vì transcript chỉ ghi đường dẫn trong distro.

## Kết quả điểm dừng 1
Chưa có. Ghi số đếm ở đây, không chép nội dung.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-27 | Orchestrator (phiên Duet) tự viết theo `.claude/agents/analyst.md`; user duyệt kế hoạch và mức AI được đọc 2026-12-27, giao toàn quyền tới điểm dừng 1 nên tự duyệt GATE 1 |
| 1b Tư vấn | 2026-12-27 | advisor: bỏ qua — hai vai AI, xem trước và hỏi lại khi AI đổi nằm trong kế hoạch user vừa duyệt; ADR-0082 ghi các phương án đã loại |
| 2 Design | 2026-12-27 | Bỏ qua: Cần UI không |
| 3 Khoá hành vi | 2026-12-29 | Bỏ qua: không có e2e (không màn hình, mọi AC khoá bằng unit) |
| 4 Implement | 2026-12-29 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-29 | typecheck, unit và luật kiến trúc xanh ở máy cloud; chạy trọn lệnh thật với session bịa và AI giả |
| 5b Dùng thử | 2026-12-29 | Bỏ qua: không có UI |
| 6 Review | 2026-12-29 | Độc lập: hai lượt chỉ đọc (riêng tư và luồng gửi, kèm phần sửa cuối của 212; phát hiện và trang), 51 đột biến, chạy lệnh thật với AI giả — CHANGES_REQUESTED: 12 chỗ phải sửa. Dự án `[ ]` vẫn được đọc khi thư mục cha được chọn, từ phải che bị bỏ qua im lặng, chữ AI ghép lại sau bước kiểm, gần nửa số lời khuyên tốt bị loại, "cũng" và "lặp lại" nói sai, hai lệnh thành một. Đã sửa, mỗi chỗ có test |
| 6 Review vòng 2 | 2026-12-29 | Độc lập: người review khác, chỉ phần vừa sửa, 28 đột biến, dựng lại từng ca bằng script — CHANGES_REQUESTED: 4 chỗ phải sửa. Từ phải che gõ có số thứ tự, ghi chú hay hai tên một dòng không được che; số lần đỏ liền tính cả vòng của agent và của lần chạy một phần; "20-30 phút", "6 agent" do AI viết lọt ra trang; vài cách sửa nới kiểm hay thêm hook ở dạng thường lọt qua. Đã sửa hết cùng các chỗ nên sửa, mỗi chỗ có test; hết hai vòng nên không review lần ba |
| 6b Có gì mới | 2026-12-29 | `whats-new.json` |
