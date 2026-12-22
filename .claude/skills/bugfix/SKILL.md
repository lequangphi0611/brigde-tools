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
- Tuân thủ CLAUDE.md của vùng code (`apps/app/web/CLAUDE.md`, `apps/app/src/CLAUDE.md`) và hướng dẫn tool liên quan (`docs/product/tools/<tool>/README.md`, tool ghi ở dòng `Tool:` của spec). Ghi bổ sung vào ADR liên quan nếu cách sửa thuộc phạm vi một ADR.
- Commit `fix(<ctx>): … (NNN)`.

## Bước 4 — Verify + review
- Tự chạy `pnpm verify`; không tin báo cáo của agent. Đỏ → sửa, tối đa 3 vòng rồi báo user.
- `reviewer` **bắt buộc** khi diff đụng: render nội dung không tin cậy / bảo mật (ADR-0014, CSP, kiểm Host), gọi Claude CLI (ADR-0003), migration/SQLite, hàng đợi dịch, toast, hoặc do `implementer` viết. Còn lại: orchestrator tự rà diff và ghi "bỏ review: <lý do>" vào Workflow log.
- Diff đụng điều kiện của `/advise` → gọi thêm `solution-advisor` chế độ `review`, song song `reviewer`.
- `must-fix` (và góp ý `chặn` của advisor) → sửa → quay lại verify (tối đa 2 vòng review). `should-fix`/`nit` → hỏi user.

## Bước 5 — PR
1. Spec `Trạng thái: done`; ✅ dòng trong roadmap.
2. **GATE C:** tóm tắt commits, kết quả verify, review/finding còn lại; xác nhận trước khi push.
3. `git push -u origin <branch>`; PR theo `.github/pull_request_template.md`, title `fix: <mô tả> (NNN)`, base `main`, body có nguyên nhân, bảng AC → test, kết quả verify.
4. Báo link PR; hỏi có theo dõi PR không.

## Nguyên tắc
- Sửa nguyên nhân gốc, không vá triệu chứng; không skip/xoá test để xanh.
- Phát hiện lỗi khác trong lúc chẩn đoán → ghi vào "Ngoài phạm vi" hoặc đề xuất story mới, không gộp lén vào fix.
- Báo cáo trung thực, chat ngắn: user cần quyết gì.
