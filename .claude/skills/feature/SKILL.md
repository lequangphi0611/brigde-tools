---
name: feature
description: Workflow điều phối một user story (số story trong roadmap, text, hoặc URL issue) từ phân tích yêu cầu → design → khoá e2e → implement → verify → review → tạo PR. Dùng khi user gõ /feature <story hoặc URL GitHub issue>, hoặc nhờ làm một tính năng mới end-to-end. Hỗ trợ tiếp tục dở dang bằng /feature resume NNN.
---

# Workflow /feature

Bạn (session chính) là **orchestrator**. Bạn không tự phân tích sâu hay tự viết code tính năng — bạn giao việc cho subagent, kiểm chứng kết quả, và dừng ở các **cổng (GATE)** để user quyết.

| Bước | Ai | Model |
|---|---|---|
| 1 Phân tích | `analyst` | opus |
| 1b Tư vấn giải pháp (khi đủ điều kiện) | `solution-advisor` | opus |
| 2 Design | `designer` (Design Artifact) | opus |
| 3 Khoá hành vi | `e2e-writer` | sonnet |
| 4 Implement | `implementer` | sonnet |
| 5 Verify | orchestrator chạy `pnpm verify` | — |
| 5b Dùng thử (Cần UI: có) | `user-tester` | opus |
| 5c Soát màn thật (Cần UI: có) | `designer` chế độ `soát` | opus |
| 6 Review | `reviewer`, thêm `solution-advisor` khi đủ điều kiện | opus |
| 6b Có gì mới | `whats-new-writer` | haiku |
| 7 PR | orchestrator | — |

Mỗi khi chuyển bước, cập nhật mục "Workflow log" trong spec (bước, thời điểm, kết quả) để có thể `resume`.

## Bước 0 — Tiếp nhận
1. Đầu vào là một trong:
   - số story trong `docs/product/roadmap.md` (vd. `005`): lấy dòng đó làm user story, `NNN` = số đó; kiểm các story phụ thuộc đã ✅ chưa, chưa thì báo user trước;
   - text story hoặc URL GitHub issue (đọc bằng GitHub MCP);
   - `resume NNN` (đọc spec + Workflow log, nhảy tới bước dở).
2. Story không có trong roadmap: `NNN` = số lớn nhất trong cả `docs/features/` và `roadmap.md` + 1 (3 chữ số), và thêm dòng vào roadmap. `slug` = kebab-case tiếng Anh ngắn.
3. Branch: nếu đang ở `main` → `git checkout -b feature/NNN-slug`. Nếu môi trường chỉ định sẵn branch làm việc, dùng branch đó.
4. Story mơ hồ tới mức không phân tích được (không rõ ai, làm gì) → hỏi user 1–3 câu trước, đừng giao analyst đoán.

## Bước 1 — Phân tích (agent `analyst`)
- Giao: story, `NNN-slug`, câu trả lời trước đó (nếu có).
- Nhận về: spec, AC, phản biện, câu hỏi mở.
- **Tư vấn giải pháp (1b):** tự xét điều kiện trong skill `/advise` (`.claude/skills/advise/SKILL.md`). Đủ → gọi `solution-advisor` chế độ `solution` kèm spec và ADR nháp, quyết theo mục "Ai quyết", giao analyst cập nhật spec/ADR nếu giải pháp đổi. Không đủ → ghi lý do bỏ qua vào Workflow log.
- **GATE 1:** trình bày cho user: tóm tắt AC (1 dòng/AC), giải pháp đã chọn và lý do (1–2 dòng, nếu có tư vấn), mục cần user quyết, phản biện/rủi ro, câu hỏi mở, Cần UI. Hỏi: duyệt / trả lời câu hỏi / sửa.
  - Có câu trả lời hoặc yêu cầu sửa → gửi lại cho analyst (SendMessage nếu còn, không thì Agent mới) → lặp GATE 1.
  - Duyệt → đặt spec `Trạng thái: approved`, commit `docs(NNN): spec <slug>`.

## Bước 2 — Design (chỉ khi `Cần UI: có`)
- Giao agent `designer` (opus): `NNN-slug`. Designer tạo canvas trên Design Artifact (gắn "GH Issue Translator Design System") và trả về URL, bố cục, copy, `data-testid`, chỗ lệch/thêm ngoài AC.
- Mở canvas cho user (Artifact `action: "open"`), ghi URL canvas vào Workflow log để `resume` được.
- **GATE 2:** cho user xem mục "Hiểu người dùng" của designer (nhất là giả định) và canvas; hỏi duyệt / cần sửa, và quyết từng chỗ lệch hoặc thêm ngoài AC. Cần sửa → gửi góp ý cho designer (SendMessage nếu còn, không thì Agent mới kèm URL canvas) → lặp GATE 2. Duyệt → tự cập nhật mục "UI" trong spec: URL canvas, màn hình, state (loading/empty/error), copy chính xác, danh sách `data-testid`. Design đổi hành vi so với AC → cập nhật AC (quay GATE 1 rút gọn). Commit `docs(NNN): ui spec`.
- Dự phòng khi không dùng được Design Artifact: skill `design-brief` in prompt text để user tự chạy (**không lưu prompt vào repo**), user mang kết quả về.
- User nói bỏ qua design → ghi vào Workflow log, đi tiếp với UI tối giản theo AC.

## Bước 3 — Khoá hành vi (agent `e2e-writer`)
- Giao: `NNN-slug`. Nhận về: bảng AC→test, output đỏ.
- Tự kiểm: chạy `pnpm e2e e2e/specs/NNN-slug.spec.ts` — phải đỏ vì thiếu tính năng, không phải lỗi setup. Sai → trả lại e2e-writer.
- **GATE 3:** cho user xem danh sách test (tên + bước chính). Duyệt → `pnpm e2e:lock` → commit `test(e2e): lock behavior for NNN` (gồm spec e2e, harness, `e2e/specs.lock.json`).

## Bước 4 — Implement (agent `implementer`)
- Giao: `NNN-slug`. Kế hoạch dài (> ~5 bước) → chia nhiều lượt implementer tuần tự, mỗi lượt vài bước.
- Implementer báo AC bất khả thi / e2e sai → DỪNG, hỏi user. User đồng ý đổi hành vi → cập nhật spec, giao e2e-writer sửa, user duyệt lại, `pnpm e2e:lock`, commit `test(e2e): relock NNN — <lý do>`.

## Bước 5 — Verify (orchestrator tự chạy)
- Chạy `pnpm verify`. **Không tin báo cáo của agent thay cho việc tự chạy.**
- Đỏ → gửi output lỗi cho implementer sửa. Tối đa 3 vòng; quá → dừng, báo user tình trạng + giả thuyết.

## Bước 5b — Dùng thử (chỉ khi `Cần UI: có`)
- Dựng tình huống theo `scripts/user-test/README.md`, giao `user-tester` một vai trong `docs/product/users.md` và việc chính của story. Không đưa spec, tên nút hay đường đi. Story đụng nhiều vai → chọn vai ít biết app nhất.
- Tự đối chiếu từng vấn đề, loại thứ do app giả. **Không làm được việc chính** → xử lý như `must-fix`; cách sửa đổi hành vi đã khoá thì hỏi user. Còn lại liệt kê ở GATE 4 cho user chọn, không tự sửa.
- Chỉ đổi copy/CSS nhỏ hoặc không dựng được tình huống → bỏ qua, ghi lý do vào Workflow log.

## Bước 5c — Soát màn thật (chỉ khi `Cần UI: có`, agent `designer`)
- Dùng lại app của 5b. Với mỗi màn hoặc hộp thoại story đổi, và mỗi state trong mục UI của spec (có dữ liệu, trống, lỗi, đang tải nếu giữ được), chạy `node scripts/user-test/browser.mjs shots <tên>`: bốn ảnh rộng/hẹp × sáng/tối, kèm báo tràn ngang. State không dựng được thì ghi rõ, đừng bỏ lặng.
- Giao `designer` chế độ `soát`: `NNN-slug`, URL canvas, đường dẫn ảnh (ghi màn và state của từng ảnh), dòng báo tràn ngang, state chưa chụp được.
- `phải sửa` → implementer sửa → quay bước 5 rồi chụp lại màn đó, tối đa 2 vòng. Cách sửa đổi hành vi đã khoá thì hỏi user. `nên sửa` → liệt kê ở GATE 4.
- Agent `designer` chưa đăng ký → giao `general-purpose` đọc `.claude/agents/designer.md`. Không có subagent → orchestrator tự xem ảnh theo cùng bảng kiểm, ghi "tự soát" vào Workflow log và báo ở GATE 4.
- Chỉ đổi copy → bỏ qua, ghi lý do. Đổi CSS dù nhỏ vẫn soát màn bị đổi.
- Dòng log phải có tên bước `5c Soát màn thật`: cột kết quả bắt đầu bằng `Designer soát: …`, `Tự soát: …` hoặc `Bỏ qua: <lý do>` (cùng test ở Bước 6).

## Bước 6 — Review (agent `reviewer`)
- Diff đụng điều kiện của `/advise` → gọi song song `solution-advisor` chế độ `review`; `chặn` xử lý như `must-fix`, `story sau` đề xuất cho user chứ không gộp vào diff.
- `must-fix` → implementer sửa → quay bước 5. Tối đa 2 vòng review.
- `should-fix`/`nit` → liệt kê cho user chọn sửa hay để lại.
- Dòng log phải có tên bước `6 Review` (làm lại thì `6 Review vòng 2`, dòng sau thắng): cột kết quả bắt đầu bằng `Độc lập: <agent nào> — <kết quả>` hoặc `User cho bỏ qua: <lý do>`; chưa có thì ghi `chưa review độc lập`. Chỉ ghi `Độc lập:` khi thật sự có agent khác review. Test `scripts/docs/story-log.test.ts` đỏ khi story `done` mà thiếu.
- **Review độc lập (ADR-0074):** người review phải ở ngữ cảnh khác với bên viết code. User gọi skill này là đã đồng ý dùng các subagent nêu trong bảng bước. Agent `reviewer` chưa đăng ký trong phiên → giao subagent `general-purpose`, dặn đọc `.claude/agents/reviewer.md` và làm đúng theo đó. Không mở được subagent nào → tự rà diff, ghi "chưa review độc lập" vào Workflow log và báo ở GATE 4: spec giữ `in-progress`, chưa đánh ✅, cho tới khi có review độc lập hoặc **user** nói rõ là bỏ qua. Quyền uỷ không thay được câu trả lời này.

## Bước 6b — Mục nháp Có gì mới (agent `whats-new-writer`)
Chạy sau khi review không còn `must-fix`. Không là cổng: không dừng lại hỏi user, không agent nào chấm hay sửa nháp.
1. Giao agent `whats-new-writer`: `NNN-slug`, chế độ `soạn`. Agent chỉ đọc dòng `Tool:`/`Cần UI:`/`Loại:`, User story, AC, mục UI của spec (không diff, không code) và tự ghi `docs/features/NNN-slug/whats-new.json` (có note hoặc không có note).
2. Tự chạy `pnpm test scripts/whats-new/whats-new-files.test.ts` (không chạy lại cả `pnpm verify`; CI của PR chạy đủ). Đỏ → gửi dòng lỗi cho agent (chế độ `soạn lại`), tối đa 2 vòng; vẫn đỏ → orchestrator tự sửa câu chữ giữ ý (không viết được câu hợp lệ thì chuyển sang không có note), ghi vào Workflow log.
3. Commit `docs(NNN): whats-new draft`. Workflow log thêm dòng `6b Có gì mới` (có note / không có note, cách gọi agent).
4. Câu nháp đưa vào tóm tắt GATE 4 và mục "Có gì mới" của PR; owner sửa câu chữ trong PR.
5. Sau GATE 4 mà AC/UI đổi → chạy lại bước này, chế độ `soạn lại`.

**Dự phòng:** agent `whats-new-writer` chưa được đăng ký trong phiên (agent nạp lúc mở phiên) → giao subagent `general-purpose`, dặn đọc `.claude/agents/whats-new-writer.md` và làm đúng theo đó, chọn model haiku nếu công cụ cho chọn; không có subagent → orchestrator tự soạn theo file agent. Ghi cách đã dùng vào Workflow log.

**Soạn nháp bù / soạn lại** (ngoài vòng `/feature`, vd. story người dùng tới PR trên nhánh chưa có bước này, hoặc bugfix chạy trên nhánh chưa có bước 4b của `/bugfix`): gọi riêng agent với danh sách `NNN-slug` (chế độ `soạn`, hoặc `soạn lại` để viết lại). Story cần nháp bù = story mà Kiểm đủ nháp (G4) báo thiếu: chạy `pnpm test scripts/whats-new/whats-new-files.test.ts`, mỗi story ✅ (roadmap chung + roadmap tool) ngoài tập miễn đóng băng mà thư mục spec chưa có `whats-new.json` là một dòng lỗi (quy tắc: ADR-0059 mục 18). Sau đó chạy test như mục 2, commit `docs(NNN): whats-new draft` cho từng story (hoặc một commit `docs: whats-new drafts (NNN, …)`).

## Bước 7 — PR
1. Story đổi màn hình/context/lệnh/ADR → cập nhật `docs/product/tools/<tool>/README.md`. Đã review độc lập, hoặc user cho bỏ qua (Bước 6), thì spec → `Trạng thái: done` và đánh dấu ✅ story trong `docs/product/roadmap.md`; chưa thì để nguyên cả hai; ADR Proposed liên quan → Accepted: tự đặt nếu thuộc nhóm orchestrator tự quyết (`/advise`), còn lại khi user đồng ý.
2. **GATE 4:** tóm tắt cho user: commits, kết quả verify, đã review độc lập hay chưa, finding còn lại (gồm `nên sửa` của 5c, kèm ảnh màn thật khi có UI), câu nháp Có gì mới (6b). Xác nhận trước khi push.
3. `git push -u origin <branch>`. Tạo PR bằng GitHub MCP theo `.github/pull_request_template.md`: title `feat: <story> (NNN)`, body link spec, bảng AC→test, mục "Có gì mới" (câu nháp của bước 6b hoặc dòng không có note), kết quả verify, finding còn lại. Base = `main`. PR đã có sẵn (chiến dịch chung PR) → thêm dòng của story vào mục "Có gì mới" khi cập nhật mô tả PR.
4. Báo link PR cho user; hỏi có muốn theo dõi PR (CI/review) không.

## Nguyên tắc
- Mọi cổng là điểm dừng thật: kết thúc lượt và chờ user, không tự trả lời thay.
- Báo cáo trung thực: test đỏ thì nói đỏ, bước bị bỏ thì nói bỏ.
- Giữ chat ngắn: user cần quyết định gì, không cần đọc lại toàn bộ output agent.
