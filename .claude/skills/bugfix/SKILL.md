---
name: bugfix
description: Workflow rút gọn để sửa một lỗi (mô tả triệu chứng hoặc URL issue): chẩn đoán → spec ngắn → test tái hiện đỏ (khoá nếu là e2e) → sửa → verify → (review) → PR. Dùng khi user gõ /bugfix <triệu chứng | URL issue>, hoặc báo lỗi cỡ S không đổi hành vi đã khoá. Lỗi lớn hơn thì chuyển sang /feature. Hỗ trợ /bugfix resume NNN.
---

# Workflow /bugfix

Luồng rút gọn của `/feature` cho lỗi nhỏ (user chốt 2026-12-02, lần đầu dùng ở 024). Orchestrator tự chẩn đoán, viết spec ngắn và **được tự sửa code nếu diff nhỏ**. Các cổng vẫn là điểm dừng thật.

| Bước | Ai | Cổng |
|---|---|---|
| 0 Chẩn đoán | orchestrator | GATE A |
| 1 Spec ngắn | orchestrator | gộp GATE A |
| 2 Test tái hiện | orchestrator (hoặc `e2e-writer` nếu cần nhiều test) | GATE B |
| 3 Sửa | orchestrator nếu nhỏ, không thì `implementer` | — |
| 4 Verify + review | orchestrator chạy `pnpm verify`; `reviewer` khi bắt buộc | — |
| 4b Có gì mới | `whats-new-writer` (haiku) | — |
| 5 PR | orchestrator | GATE C |

Mỗi bước cập nhật "Workflow log" trong spec để `resume`.

## Bước 0 — Chẩn đoán
1. Đầu vào: mô tả triệu chứng, URL GitHub issue, hoặc `resume NNN`.
2. Tự đọc code, tìm nguyên nhân gốc (không đoán): chỉ ra file:dòng, cơ chế gây lỗi. Có thể chạy thử (unit nhỏ, script trong scratchpad) để xác nhận.
3. Triệu chứng mơ hồ → hỏi user tối đa 3 câu (vd. lỗi hiện ra thế nào, ở đâu, luôn luôn hay đôi khi). Nêu các giả thuyết còn lại nếu chưa loại được.
4. **Kiểm leo thang** — chuyển sang `/feature` (báo user lý do) nếu một trong các điều sau đúng:
   - sửa đòi đổi hành vi đã khoá trong `e2e/specs/**` (phải re-lock spec cũ);
   - cần design UI mới hoặc đổi bố cục/copy;
   - cần port, migration, bounded context mới, hoặc cỡ từ M trở lên.

5. Còn từ hai cách sửa khác nhau đáng kể, hoặc đụng điều kiện của skill `/advise` (`.claude/skills/advise/SKILL.md`) → gọi `solution-advisor` chế độ `solution` trước GATE A, quyết theo mục "Ai quyết". Lỗi thường không cần.

## Bước 1 — Spec ngắn
- `NNN` đánh chung với story: số lớn nhất trong `docs/features/` và `roadmap.md` + 1. `slug` kebab-case tiếng Anh. Thêm dòng vào mốc đang làm của roadmap, mở đầu bằng `(Bugfix, user báo <ngày>)`.
- Branch: đang ở `main` → `git checkout -b fix/NNN-slug`; môi trường chỉ định branch thì dùng branch đó.
- `docs/features/NNN-slug/spec.md` gồm: tiêu đề `NNN — … (bugfix)`, Trạng thái, `Tool:`, Context, `Cần UI: không`, `Loại: bugfix`; mục **Lỗi** (triệu chứng), **Nguyên nhân**, **Acceptance criteria** (Gherkin, gồm ít nhất một AC chặn hồi quy cho hành vi lân cận), bảng AC → test, **Tác động domain** (thường "không"; ghi ADR cần bổ sung), **Ngoài phạm vi**, **Kế hoạch implement** (ngắn), **Workflow log**.
- **GATE A:** trình bày nguyên nhân (file:dòng), cách sửa đề xuất và phương án khác nếu có, AC (1 dòng/AC), ngoài phạm vi. Duyệt → `Trạng thái: approved`, commit `docs(NNN): spec <slug> (bugfix)`.

## Bước 2 — Test tái hiện
- Lỗi người dùng thấy được trên UI/HTTP → e2e **mới** `e2e/specs/NNN-slug.spec.ts` qua fixture `harness` (không sửa spec đã khoá). Lỗi logic thuần → unit test là đủ.
- Chạy: test tái hiện phải **đỏ đúng lý do** (đúng triệu chứng, không phải lỗi setup); test chặn hồi quy được phép xanh.
- **GATE B:** bảng test (tên, bước chính, đỏ/xanh hiện tại). Duyệt → (e2e) `pnpm e2e:lock`, commit `test(e2e): lock behavior for NNN`.

## Bước 3 — Sửa
- Diff nhỏ (khoảng ≤ 50 dòng code, 1–2 file nguồn, không đổi port/migration): orchestrator tự sửa, TDD (unit đỏ → sửa → xanh). Lớn hơn → giao `implementer` với `NNN-slug`.
- Tuân thủ CLAUDE.md của vùng code (`apps/app/web/CLAUDE.md`, `apps/app/src/CLAUDE.md`; `grep` tên file sắp sửa ở `docs/architecture/web-reference.md`, `docs/architecture/backend-reference.md` để biết ngoại lệ) và hướng dẫn tool liên quan (`docs/product/tools/<tool>/README.md`, tool ghi ở dòng `Tool:` của spec). Ghi bổ sung vào ADR liên quan nếu cách sửa thuộc phạm vi một ADR.
- Commit `fix(<ctx>): … (NNN)`.

## Bước 4 — Verify + review
- Tự chạy `pnpm verify`; không tin báo cáo của agent. Đỏ → sửa, tối đa 3 vòng rồi báo user.
- `reviewer` **bắt buộc** khi diff đụng: render nội dung không tin cậy / bảo mật (ADR-0014, CSP, kiểm Host), gọi Claude CLI (ADR-0003), migration/SQLite, hàng đợi dịch, toast, hoặc do `implementer` viết. Còn lại: orchestrator tự rà diff và ghi "Bỏ review: <lý do>" vào Workflow log. Dòng log phải có tên bước `4 Verify + review`: cột kết quả bắt đầu bằng `Độc lập: …`, `Bỏ review: <lý do>` hoặc `User cho bỏ qua: <lý do>`; test `scripts/docs/story-log.test.ts` đỏ khi story `done` mà thiếu.
- **Review độc lập (ADR-0074):** người review phải ở ngữ cảnh khác với bên viết code. User gọi skill này là đã đồng ý dùng các subagent nêu trong bảng bước. Agent `reviewer` chưa đăng ký trong phiên → giao subagent `general-purpose`, dặn đọc `.claude/agents/reviewer.md` và làm đúng theo đó. Không mở được subagent nào → tự rà diff, ghi "chưa review độc lập" vào Workflow log và chưa đóng story (chưa `done`, chưa ✅) khi review là bắt buộc, trừ khi user nói rõ là bỏ qua.
- Diff đụng CSS hoặc cách hiện của một màn → chụp màn đó bằng `node scripts/user-test/browser.mjs shots <tên>` (`scripts/user-test/README.md`), tự xem đủ bốn ảnh, gửi user ở bước PR.
- Diff đụng điều kiện của `/advise` → gọi thêm `solution-advisor` chế độ `review`, song song `reviewer`.
- `must-fix` (và góp ý `chặn` của advisor) → sửa → quay lại verify (tối đa 2 vòng review). `should-fix`/`nit` → hỏi user.

## Bước 4b — Mục nháp Có gì mới (agent `whats-new-writer`)
Chạy sau khi verify xanh và review không còn `must-fix` (hoặc đã ghi "bỏ review"). Không là cổng: không dừng lại hỏi user, không agent nào chấm hay sửa nháp.
1. Giao agent `whats-new-writer`: `NNN-slug`, chế độ `soạn`. Agent tự quyết theo mục Lỗi và AC của spec: lỗi người dùng app gặp khi dùng app → nháp có note, `kind: fix`; lỗi chỉ dev/CI gặp (test chập chờn, lệnh dev, script kiểm) → không có note. Agent tự ghi `docs/features/NNN-slug/whats-new.json`.
2. Tự chạy `pnpm test scripts/whats-new/whats-new-files.test.ts`. Đỏ → gửi dòng lỗi cho agent (chế độ `soạn lại`), tối đa 2 vòng; vẫn đỏ → orchestrator tự sửa câu chữ giữ ý (không viết được câu hợp lệ thì chuyển sang không có note), ghi vào Workflow log.
3. Commit `docs(NNN): whats-new draft`. Workflow log thêm dòng `4b Có gì mới` (có note / không có note, cách gọi agent).
4. Sau Bước 5 mục 2 mà AC đổi → chạy lại bước này, chế độ `soạn lại`; đã gom đợt ở Bước 5 mục 3 thì gom lại theo `/whats-new` bước 5.

**Dự phòng:** agent `whats-new-writer` chưa được đăng ký trong phiên (agent nạp lúc mở phiên) → giao subagent `general-purpose`, dặn đọc `.claude/agents/whats-new-writer.md` và làm đúng theo đó, chọn model haiku nếu công cụ cho chọn; không có subagent → orchestrator tự soạn theo file agent. Ghi cách đã dùng vào Workflow log. Luật soạn nằm ở file agent, không chép vào đây.

## Bước 5 — PR
1. Review đã xong hoặc được bỏ đúng luật ở Bước 4 → spec `Trạng thái: done`; ✅ dòng trong roadmap. **Ngoài chiến dịch:** chạy `pnpm -s whats-new-unreleased` (chỉ đọc) để biết story nào sẽ được gom; thoát 1 (`problems` khác rỗng) → nêu các dòng `problems` trong GATE C và sửa repo trước push (chưa gom).
2. **GATE C:** tóm tắt commits, kết quả verify, review/finding còn lại, câu nháp Có gì mới (4b) hoặc "không có note: <lý do>"; ngoài chiến dịch và khi `stories` khác rỗng: liệt kê story sẽ gom và hỏi cờ `phát hành` / `bỏ qua` (gợi ý `phát hành`) trong cùng câu xác nhận. Xác nhận trước khi push. `stories` rỗng → không hỏi cờ.
3. Gom Đợt phát hành (sau GATE C, trước push): **ngoài chiến dịch** → chạy `/whats-new gom <cờ đã chốt>` theo `.claude/skills/whats-new/SKILL.md` (skill tự dừng khi không có nháp chưa phát hành, không tạo đợt); **trong chiến dịch** (bugfix là một mục của `/campaign`) → bỏ mục này, bước kết thúc của `/campaign` gom chung.
4. `git push -u origin <branch>`; PR theo `.github/pull_request_template.md`, title `fix: <mô tả> (NNN)`, base `main`, body có nguyên nhân, bảng AC → test, mục "Có gì mới" (câu nháp, và dòng `Đợt <id> …` nếu vừa gom), kết quả verify.
5. Báo link PR; hỏi có theo dõi PR không.

## Nguyên tắc
- Sửa nguyên nhân gốc, không vá triệu chứng; không skip/xoá test để xanh.
- Phát hiện lỗi khác trong lúc chẩn đoán → ghi vào "Ngoài phạm vi" hoặc đề xuất story mới, không gộp lén vào fix.
- Báo cáo trung thực, chat ngắn: user cần quyết gì.
