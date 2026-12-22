# 127 — Bước nháp "Có gì mới" trong `/bugfix` + bước gom Đợt phát hành khi kết thúc `/campaign`

- Trạng thái: done
- Tool: platform (tooling dùng chung mọi tool; dùng lại agent soạn 123 và skill gom 124, định dạng ADR-0059)
- Context: tooling (`.claude/skills/bugfix/`, `.claude/skills/campaign/`, sửa nhỏ `.claude/agents/whats-new-writer.md`, một mệnh đề ở `.claude/skills/feature/SKILL.md`) + `scripts/whats-new/` (mở rộng test nối dây). Không đổi code app (`apps/`, `packages/`), không đổi context **Có gì mới**, không migration, không route, không harness
- Cần UI: không

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 1 (điểm 3: soạn Mục nháp cuối mỗi `/feature`, `/bugfix`; khi xong campaign hoặc chuẩn bị merge gom thành Đợt phát hành; không thêm cổng; điểm 4: owner/orchestrator quyết phát hành hay bỏ qua; điểm 5: bugfix người dùng thấy được gom thành "Sửa một số lỗi"), mục 2 (người soạn trong `/feature`, `/bugfix`, `/campaign`), 4 (hàng "Soạn nội dung", "Gom"), 5 (chạm skill, không thêm cổng), 10 (dòng 127; M2 "Xong khi" và "Cổng dùng thật": *một chiến dịch hoặc một bugfix người dùng thấy được kết thúc ra một đợt có dòng "Sửa một số lỗi", không ai phải nhớ gọi agent bằng tay*; "Đường cắt" 127). Spec 123, 124. ADR-0059 (mục 2, 3, "Ghi nhận khi triển khai (124)"). Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1).

## User story
Là owner (người deploy, duyệt PR), tôi muốn mỗi bugfix tự có Mục nháp "Có gì mới" (loại sửa lỗi nếu người dùng thấy được, "không có note" nếu không) và mỗi chiến dịch tự kết thúc bằng bước gom Đợt phát hành (tôi chỉ quyết phát hành hay bỏ qua), để không ai phải nhớ gọi agent bằng tay và không thêm cổng duyệt nào.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- `/bugfix` (`.claude/skills/bugfix/SKILL.md`): bảng bước 0 Chẩn đoán (GATE A) → 1 Spec ngắn (gộp GATE A) → 2 Test tái hiện (GATE B) → 3 Sửa → `## Bước 4 — Verify + review` → `## Bước 5 — PR` (5.1 spec done + roadmap ✅; 5.2 **GATE C** "tóm tắt commits, kết quả verify, review/finding còn lại; xác nhận trước khi push"; 5.3 push + PR theo template, body có nguyên nhân, bảng AC → test, verify; 5.4 báo link). Bảng có cột `Bước | Ai | Cổng`. Cổng duy nhất: GATE A, B, C. Spec bugfix đã bắt buộc dòng `Loại: bugfix` (bước 1) và có mục `## Lỗi` (triệu chứng), **không** có mục `## User story`, `## UI`. Chưa có bước nháp.
- `/feature` bước 6b (`.claude/skills/feature/SKILL.md`, 123) là mẫu: sau review, giao `whats-new-writer` chế độ `soạn` → `pnpm test scripts/whats-new/whats-new-files.test.ts` (đỏ → `soạn lại` tối đa 2 vòng → orchestrator tự sửa hoặc chuyển "không có note") → commit `docs(NNN): whats-new draft` → câu nháp vào tóm tắt GATE 4 và mục "Có gì mới" của PR; đoạn **Dự phòng** (general-purpose đọc file agent; không có subagent thì orchestrator tự soạn) và đoạn **Soạn nháp bù / soạn lại**, trong đó lý do bù còn ghi "hoặc bugfix người dùng thấy được" (đường tạm trước 127).
- Agent `whats-new-writer` (`.claude/agents/whats-new-writer.md`, haiku, `Read, Glob, Write, Edit`): chỉ đọc dòng `- Tool:`, `- Cần UI:`, `- Loại:`, mục `## User story`, `## Acceptance criteria`, `## UI`; `kind: fix` khi spec có `Loại: bugfix`; dừng khi spec thiếu mục AC (thiếu User story thì không dừng). Với spec bugfix, agent hôm nay chỉ có dòng đầu + AC để quyết "người dùng thấy được không".
- `/whats-new gom` (`.claude/skills/whats-new/SKILL.md`, 124): bước 1 lấy cờ `phát hành`/`bỏ qua` từ lời owner, thiếu thì hỏi một câu; **trong chiến dịch có quyền uỷ: orchestrator tự quyết và ghi vào "Cần user xác nhận"**. Bước 2 `pnpm -s whats-new-unreleased`: thoát 1 → dừng; `stories` rỗng → báo "không có nháp chưa phát hành", không tạo file. Bước 5 gom lại trên cùng nhánh (một PR một đợt). Bước 8 commit `docs(whats-new): batch <id>` + dòng `Đợt <id> …` trong mục "Có gì mới" của PR. Không chứa chữ `GATE`.
- `/campaign` (`.claude/skills/campaign/SKILL.md`): `## Bước 4 — Kết thúc` = 1. mọi mục ✅ (hoặc user dừng); 2. báo user các mục, toàn bộ "Cần user xác nhận cuối chiến dịch", "Việc user phải làm tay", hỏi gộp/tách PR; 3. huỷ hẹn, **xoá** file trạng thái, commit `chore(campaign): end <slug>`, push. Bước 4 không có chữ `GATE` (chữ `GATE` chỉ ở bước 1, 2). Quyền uỷ: `toàn bộ | spec+review | không`. Chưa có bước gom.
- Test nối dây `scripts/whats-new/draft-agent-wiring.test.ts` (123, 124): có sẵn `frontmatter`, `lineIndex`, `section`; khoá agent soạn, `/feature` 6b (thứ tự tiêu đề, chuỗi chủ chốt, cổng giữ GATE 1–4), template PR, agent gom, skill `/whats-new`, script `package.json`. Luật L18 (`apps/app/src/architecture.test.ts`): file trong `scripts/whats-new/` chỉ import `vitest`, `node:*`, code `contexts/whats-new`, `server/tool-catalog.ts`, không import lẫn nhau, không chứa `new RegExp(`, `z.`, chữ `FORBIDDEN` → assert mới viết **trong cùng file**.
- `scripts/docs/doc-paths.test.ts`: đường dẫn nhắc trong `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, `CLAUDE.md`, `docs/domain/**`, `docs/features/README.md` phải tồn tại; `CLAUDE.md` ≤ 100 dòng, ≤ 8000 ký tự, dòng ≤ 400 (hôm nay 81 dòng, 7732 ký tự). `CLAUDE.md` gốc dòng 79 đã có "Trước merge PR có story người dùng thấy (hoặc xong chiến dịch): gom … `/whats-new gom`".
- Nháp hiện có: 122–126 đều `noNote`; không có nháp chưa phát hành (`pnpm -s whats-new-unreleased` → `stories: []`). Epic Câu hỏi còn mở 2: 129 khuyến nghị **có** một dòng chung → đợt thật đầu tiên của chiến dịch này rất có thể sinh ở bước kết thúc sau 129.
- Spec bugfix cũ dùng được để thử khô: `docs/features/084-bell-panel-clipped/spec.md` (khung thông báo chuông bị cắt, người dùng thấy), `docs/features/057-flaky-027-ac19/spec.md` (chỉ sửa test chập chờn), `docs/features/082-litellm-check-alias-model/spec.md` (lệnh chẩn đoán dòng lệnh).
- 128 (kiểm G4: mọi story ✅ số ≥ 122 có nháp) phụ thuộc 127: sau 127, bugfix nào cũng tự sinh nháp (có note hoặc không) nên G4 không đỏ vì bugfix.

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 127, GATE 1 điểm 3–5. Không đổi định dạng, server, modal; không kiểm G4 (128). Không cần ADR (tooling; epic mục 10).
2. **"Người dùng thấy được" ai quyết?** Agent soạn đã có luật "có note / không có note" và `kind: fix` theo `Loại: bugfix`. Thiếu là spec bugfix không có User story/UI: AC của bugfix thường dày chi tiết kỹ thuật (CSS, e2e, CLI). Mục `## Lỗi` là triệu chứng theo lời người báo, tín hiệu tốt nhất cho "ai gặp lỗi". → Đề xuất: agent được đọc thêm mục `## Lỗi` khi spec có `Loại: bugfix`, cộng một gợi ý ngắn "lỗi người dùng app gặp → có note `fix`; lỗi chỉ dev/CI gặp (test chập chờn, lệnh dev, script kiểm) → không có note". Không để orchestrator quyết thay (giữ một đường, một luật). Câu hỏi mở 1.
3. **Đặt bước nháp ở đâu trong `/bugfix`.** Như 6b: sau verify + review (AC, cách sửa đã chốt), trước PR. → `## Bước 4b` giữa `## Bước 4` và `## Bước 5`; câu nháp vào tóm tắt GATE C (cổng có sẵn) và mục "Có gì mới" của PR. Không thêm cổng.
4. **`/bugfix` có gọi gom không?** Story chỉ ghi "nháp" cho `/bugfix`, nhưng "Cổng dùng thật" của M2 ghi rõ *một bugfix người dùng thấy được kết thúc ra một đợt có dòng "Sửa một số lỗi", không ai phải nhớ gọi agent bằng tay*. Bugfix đứng riêng thường là một PR riêng, tức đúng lúc "chuẩn bị merge". → Đề xuất: `/bugfix` **ngoài chiến dịch** gọi `/whats-new gom` ở Bước 5, cờ hỏi **gộp vào GATE C** (không câu hỏi riêng, không cổng mới), gom sau khi GATE C duyệt và trước push. Trong chiến dịch → không gom ở bugfix, bước kết thúc của `/campaign` gom chung. Phương án tối thiểu (chỉ một dòng trỏ tới `/whats-new gom`, owner tự nhớ) trái "không ai phải nhớ". Câu hỏi mở 2.
5. **Cờ ở đâu, khi nào.** `/whats-new` bước 1 cần cờ **trước** khi gom. Gom trước GATE C rồi đổi cờ sau thì phải sửa file + commit lại (hai đường). → Cờ hỏi ở điểm dừng có sẵn, gom sau: `/bugfix` hỏi trong GATE C (chỉ khi `pnpm -s whats-new-unreleased` cho `stories` khác rỗng); `/campaign` quyền uỷ toàn bộ → orchestrator tự quyết (mặc định `phát hành`), ghi một dòng "Cần user xác nhận"; uỷ khác → hỏi owner một câu (gợi ý `phát hành`). Commit đợt sinh sau GATE C không được owner xem trước push: chấp nhận, vì câu chữ đợt vốn duyệt trong PR (GATE 1 epic), phần tất định do code. Không sửa skill `/whats-new`.
6. **Đặt bước gom ở đâu trong `/campaign` Bước 4.** Phải (a) sau khi mọi mục ✅ (có đủ nháp), (b) trước báo cáo cuối (báo cáo nêu đợt; dòng cờ nằm trong "Cần user xác nhận" mà báo cáo in ra), (c) trước khi xoá file trạng thái (dòng cờ ghi vào file đó) và trước khi chuyển PR ready. → mục 2 mới "Gom Đợt phát hành", đánh số lại 3, 4. User dừng chiến dịch giữa chừng → vẫn gom (nháp của mục đã ✅ là chưa phát hành).
7. **Không có gì để gom** (mọi nháp `noNote`, như 122–128): `/whats-new` tự báo "không có nháp chưa phát hành", không tạo file. Báo cáo cuối ghi đúng câu đó. Không coi là lỗi.
8. **Chiến dịch tách PR** (bước 4 hỏi gộp/tách): đợt gom trên nhánh chiến dịch nhắc story của mọi PR; PR nào thiếu nháp của story trong đợt sẽ đỏ kiểm chéo (ADR-0059 mục 3). Hiếm (chiến dịch chạy một nhánh). → không thêm cơ chế; ghi "Rủi ro": tách PR thì gom lại theo `/whats-new` bước 5 trên nhánh của PR merge sau cùng.
9. **Chính chiến dịch release-notes** sẽ kết thúc sau 129 và là lần dùng thật đầu tiên của bước gom mới (129 dự kiến có một dòng → đợt thật). Vì mỗi story một session, session của 129 đọc `/campaign` mới. → Đề xuất: session làm 129, sau bước 6b của 129, chạy `/campaign` Bước 4 (gom, cờ do orchestrator quyết theo quyền uỷ toàn bộ, báo cáo, xoá file trạng thái) trước khi bàn giao; PR #40 chuyển ready sau đó. 127 **không** chạy gom. Orchestrator ghi việc này vào "Hẹn kế" của file chiến dịch khi đóng 127. Câu hỏi mở 5.
10. **Kiểm tự động.** Hành vi phân loại của haiku không kiểm bằng máy được (reviewer + thử khô). Phần nối dây kiểm rẻ và khoá đúng quyết định dễ trôi: vị trí bước 4b, các chuỗi chủ chốt, cổng `/bugfix` vẫn A/B/C, Bước 4 của `/campaign` có gom trước `chore(campaign): end`, không chữ `GATE` trong các đoạn mới. Mở rộng cùng file (L18).
11. **Cỡ S giữ được:** chỉ sửa văn bản ở 4 file skill/agent, 2 file docs, một file test (~8–10 assert). Không code.
12. **Không e2e.** Không màn hình, route, hành vi người dùng. `e2e/specs/**` không đổi, không re-lock.
13. **Nháp của 127:** "không có note" (story tooling, epic mục 10), do bước 6b của `/feature` sinh.

## Quyết định thiết kế (đề xuất của analyst; orchestrator chốt ở GATE 1)

### D-1. Bước 4b trong `/bugfix`
- Bảng bước thêm dòng `| 4b Có gì mới | \`whats-new-writer\` (haiku) | — |` giữa dòng 4 và 5.
- Mục mới `## Bước 4b — Mục nháp Có gì mới (agent \`whats-new-writer\`)` đặt **giữa** `## Bước 4 — Verify + review` và `## Bước 5 — PR`, chạy sau khi verify xanh và review không còn `must-fix` (hoặc đã ghi "bỏ review"). Không là cổng.
  1. Giao agent `whats-new-writer`: `NNN-slug`, chế độ `soạn`. Agent quyết: lỗi người dùng app thấy được → nháp có note, `kind: fix`; không thấy (chỉ dev/CI, test, lệnh dev) → không có note.
  2. Tự chạy `pnpm test scripts/whats-new/whats-new-files.test.ts`. Đỏ → `soạn lại` kèm dòng lỗi, tối đa 2 vòng; vẫn đỏ → orchestrator tự sửa câu chữ giữ ý (không viết được câu hợp lệ → không có note), ghi Workflow log.
  3. Commit `docs(NNN): whats-new draft`. Workflow log thêm dòng `4b Có gì mới` (có note / không có note, cách gọi agent).
  4. Sau GATE C mà AC đổi → chạy lại bước này, chế độ `soạn lại`.
- **Dự phòng** (một đoạn, như 6b): agent chưa đăng ký trong phiên → subagent `general-purpose` đọc `.claude/agents/whats-new-writer.md`, haiku nếu chọn được; không có subagent → orchestrator tự soạn theo file agent. Ghi cách đã dùng.
- Không chép lại luật soạn vào skill (nguồn là file agent).

### D-2. Bước 5 của `/bugfix`: câu nháp, cờ, gom
- 5.2 **GATE C** thêm vào tóm tắt: câu nháp Có gì mới (4b) hoặc "không có note: <lý do>"; và, **ngoài chiến dịch** khi `pnpm -s whats-new-unreleased` (chạy trước GATE C, chỉ đọc) cho `stories` khác rỗng: danh sách story sẽ gom + hỏi cờ `phát hành` / `bỏ qua` (gợi ý `phát hành`) trong cùng câu xác nhận.
- Mục mới giữa GATE C và push: **ngoài chiến dịch** → chạy `/whats-new gom <cờ đã chốt ở GATE C>` (`.claude/skills/whats-new/SKILL.md`; skill tự dừng khi không có gì để gom); **trong chiến dịch** (bugfix là một mục của `/campaign`) → bỏ, gom ở bước kết thúc của `/campaign`.
- 5.3 body PR thêm mục "Có gì mới" theo template (câu nháp, và dòng `Đợt <id> …` nếu vừa gom).
- Không thêm cổng: GATE C vẫn là điểm dừng duy nhất của Bước 5.

### D-3. Bước gom trong `/campaign` Bước 4
`## Bước 4 — Kết thúc` thành:
1. Mọi mục ✅ (hoặc user dừng chiến dịch).
2. **Gom Đợt phát hành:** cờ — quyền uỷ toàn bộ → orchestrator tự quyết (mặc định `phát hành`, trừ khi owner đã nói khác) và ghi một dòng vào "Cần user xác nhận cuối chiến dịch"; uỷ khác → hỏi owner một câu (gợi ý `phát hành`). Chạy `/whats-new gom <cờ> <slug chiến dịch>` (`.claude/skills/whats-new/SKILL.md`). Không có nháp chưa phát hành → ghi "không có nháp chưa phát hành", đi tiếp. Lỗi `problems` → sửa repo rồi gom lại (như skill `/whats-new` bước 2).
3. Báo user (như cũ) + đợt: id, cờ, các câu, hoặc "không có nháp chưa phát hành"; hỏi gộp hay tách PR.
4. Huỷ hẹn còn treo, xoá file trạng thái, commit `chore(campaign): end <slug>`, push (như cũ).
- Không chữ `GATE` trong Bước 4; không đổi bước 0–3.

### D-4. Agent `whats-new-writer` (sửa nhỏ)
- Danh sách "được dùng trong spec" thêm: mục `## Lỗi` (chỉ khi spec có `Loại: bugfix`; chỉ để biết ai gặp lỗi, không chép chữ kỹ thuật).
- Mục "Có note hay không" thêm một gạch đầu dòng cho bugfix: người dùng app (member/admin) gặp lỗi khi dùng app → có note, `kind: fix`, câu nói giờ chỗ đó chạy đúng (vd. "Khung thông báo của chuông giờ hiện đầy đủ, không còn bị che."); lỗi chỉ dev/CI gặp (test chập chờn, lệnh dòng lệnh, script kiểm, tài liệu) → không có note. (Đợt gom vẫn thay mọi mục `fix` bằng "Sửa một số lỗi.", nên câu `fix` chủ yếu để owner đọc trong PR.)
- `description` nhắc thêm "bước 4b của `/bugfix`". Frontmatter `model`, `tools` không đổi.
- `.claude/skills/feature/SKILL.md` đoạn "Soạn nháp bù": đổi "hoặc bugfix người dùng thấy được" thành "hoặc bugfix chạy trên nhánh chưa có bước 4b của `/bugfix`". Không đổi gì khác của `/feature`.

### D-5. Test nối dây (mở rộng `scripts/whats-new/draft-agent-wiring.test.ts`)
Thêm hằng `BUGFIX_SKILL`, `CAMPAIGN_SKILL` và hai `describe` (dùng lại `lineIndex`, `section`):
- `/bugfix` (127): (a) bảng có dòng bắt đầu `| 4b` chứa `whats-new-writer` và `haiku`; (b) thứ tự `## Bước 4 ` → `## Bước 4b` → `## Bước 5`; (c) mục Bước 4b chứa `whats-new-writer`, `pnpm test scripts/whats-new/whats-new-files.test.ts`, `docs(NNN): whats-new draft`, `general-purpose`, `.claude/agents/whats-new-writer.md`, `không có note`; (d) mục Bước 5 chứa `Có gì mới`, `/whats-new gom`, `phát hành`, `bỏ qua`; (e) không thêm cổng: mục Bước 4b không chứa `GATE`; tập `GATE <chữ>` trong file đúng là `GATE A, GATE B, GATE C`.
- `/campaign` (127): (a) mục `## Bước 4 ` chứa `/whats-new gom`, `phát hành`, `bỏ qua`, `Cần user xác nhận`, `không có nháp chưa phát hành`; (b) trong mục đó `/whats-new gom` đứng trước `chore(campaign): end`; (c) mục Bước 4 không chứa `GATE`.
- Agent soạn (bổ sung vào `describe` 123 hoặc một `it` mới): file agent chứa `## Lỗi` và `/bugfix`.
- Assert có sẵn của 123/124 giữ nguyên (không nới). Thông báo đỏ dạng `<file>: <điều thiếu>`.

### D-6. Điều hướng, docs
- `docs/features/README.md` dòng 7: thêm "và ở bước 4b của `/bugfix` (127)"; dòng 8: thêm "`/campaign` gọi ở bước kết thúc, `/bugfix` ngoài chiến dịch gọi trước push (127)".
- `docs/domain/bounded-contexts/whats-new.md` dòng "Ai viết Mục nháp" thêm bước 4b `/bugfix` (127); dòng "Ai gom Đợt phát hành" thêm bước kết thúc `/campaign` và Bước 5 `/bugfix` ngoài chiến dịch (127).
- `CLAUDE.md` gốc: **không đổi** (dòng 79 đã nói chung; dòng `/bugfix`, `/campaign` trỏ tới skill). ADR: không mới, không thêm "Ghi nhận (127)" (không đổi định dạng/luật).

## Acceptance criteria
Không UI, không e2e mới. Cấu trúc skill/agent khoá bằng test nối dây (Vitest, `pnpm test`); hành vi phân loại và gom của haiku khoá bằng reviewer + thử khô.

```gherkin
Scenario: AC-1 /bugfix có bước 4b Có gì mới đúng chỗ
  Given .claude/skills/bugfix/SKILL.md
  Then bảng bước có dòng "| 4b …" chứa "whats-new-writer" và "haiku"
  And tiêu đề "## Bước 4b" nằm sau "## Bước 4 " và trước "## Bước 5"

Scenario: AC-2 Bước 4b gọi agent, kiểm nháp, commit, có dự phòng
  Then mục Bước 4b chứa "whats-new-writer", "pnpm test scripts/whats-new/whats-new-files.test.ts", "docs(NNN): whats-new draft", "general-purpose", ".claude/agents/whats-new-writer.md", "không có note"
  And (đọc) chạy sau verify xanh + review không còn must-fix; đỏ → "soạn lại" tối đa 2 vòng → orchestrator tự sửa hoặc không có note; Workflow log có dòng "4b Có gì mới"

Scenario: AC-3 /bugfix không thêm cổng
  Then mục Bước 4b không chứa "GATE"
  And tập "GATE <chữ>" trong .claude/skills/bugfix/SKILL.md đúng là GATE A, GATE B, GATE C

Scenario: AC-4 Agent soạn phân loại bugfix theo người gặp lỗi
  Given spec có "Loại: bugfix"
  Then agent được đọc thêm mục "## Lỗi" (file agent chứa "## Lỗi" và "/bugfix")
  When lỗi do người dùng app gặp (vd. 084 khung thông báo bị cắt)
  Then nháp có note, kind "fix", tool/audience theo nơi người dùng thấy
  When lỗi chỉ dev/CI gặp (vd. 057 test chập chờn, 082 lệnh chẩn đoán)
  Then nháp "không có note" kèm lý do
  And frontmatter agent (name, model haiku, tools) không đổi; test 123 xanh không sửa

Scenario: AC-5 Câu nháp tới GATE C và PR
  Then (đọc) tóm tắt GATE C có câu nháp 4b hoặc "không có note: <lý do>"
  And mục Bước 5 nhắc mục "Có gì mới" của PR (theo .github/pull_request_template.md)

Scenario: AC-6 /bugfix ngoài chiến dịch gom trước push, cờ hỏi trong GATE C
  Given bugfix không chạy trong /campaign
  And pnpm -s whats-new-unreleased cho stories khác rỗng
  Then (đọc) GATE C liệt kê story sẽ gom và hỏi cờ "phát hành" / "bỏ qua" trong cùng câu xác nhận
  And sau GATE C, trước push: chạy "/whats-new gom <cờ>"; body PR có dòng "Đợt <id> …"
  When stories rỗng
  Then GATE C không hỏi cờ, không tạo đợt
  When bugfix là một mục của /campaign
  Then không gom ở bugfix; gom ở bước kết thúc của /campaign
  And mục Bước 5 chứa "/whats-new gom", "phát hành", "bỏ qua" (nối dây)

Scenario: AC-7 /campaign kết thúc bằng bước gom, trước báo cáo và trước xoá file trạng thái
  Given .claude/skills/campaign/SKILL.md
  Then mục "## Bước 4 " chứa "/whats-new gom" và "/whats-new gom" đứng trước "chore(campaign): end"
  And (đọc) thứ tự: mọi mục ✅ → gom → báo user (kèm đợt) + hỏi gộp/tách PR → huỷ hẹn, xoá file trạng thái, commit end

Scenario: AC-8 Cờ và trường hợp rỗng ở /campaign
  Then mục Bước 4 chứa "phát hành", "bỏ qua", "Cần user xác nhận", "không có nháp chưa phát hành"
  And (đọc) quyền uỷ toàn bộ → orchestrator tự quyết (mặc định phát hành), ghi một dòng "Cần user xác nhận cuối chiến dịch"; uỷ khác → hỏi owner một câu
  And (đọc) không có nháp chưa phát hành → báo câu đó, không tạo đợt, đi tiếp bước báo cáo

Scenario: AC-9 /campaign không thêm cổng
  Then mục Bước 4 không chứa "GATE"
  And bước 0–3 của /campaign không đổi (reviewer: git diff)

Scenario: AC-10 Nối dây và luật kiến trúc xanh
  Then pnpm test scripts/whats-new/draft-agent-wiring.test.ts xanh, assert 123/124 giữ nguyên
  And apps/app/src/architecture.test.ts (L18) và scripts/docs/doc-paths.test.ts xanh

Scenario: AC-11 Phạm vi chỉ tooling
  Then không file nào dưới apps/, packages/, e2e/ đổi trong các commit của 127
  And .claude/skills/whats-new/SKILL.md, .claude/agents/whats-new-batcher.md, CLAUDE.md gốc không đổi
  And .claude/skills/feature/SKILL.md chỉ đổi mệnh đề lý do trong đoạn "Soạn nháp bù"

Scenario: AC-12 Thử khô (không commit)
  When gọi whats-new-writer chế độ "soạn" cho 084, 057, 082
  Then 084 có note kind "fix"; 057, 082 "không có note"; cả ba qua scripts/whats-new/whats-new-files.test.ts
  When giữ tạm nháp 084, chạy /whats-new gom phát hành theo skill
  Then đợt tạm có đúng một mục "Sửa một số lỗi." và qua test; lệnh chạy lại cho stories rỗng
  And kết quả ghi vào Workflow log; nháp tạm, file đợt tạm bị xoá, git status sạch

Scenario: AC-13 Điều hướng
  Then docs/features/README.md và docs/domain/bounded-contexts/whats-new.md nhắc bước 4b của /bugfix và bước gom của /campaign (127)
  And doc-paths xanh

Scenario: AC-14 Story 127 có nháp "không có note"
  Then docs/features/127-bugfix-campaign-whats-new/whats-new.json tồn tại, dạng noNote, qua test 122 (do bước 6b của /feature sinh)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (nối dây) | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-2 | unit (nối dây: chuỗi) + reviewer (phần "(đọc)") | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-3 | unit (nối dây) | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-4 | unit (nối dây: `## Lỗi`, `/bugfix`; test 123 có sẵn) + reviewer + thử khô (AC-12) | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-5 | unit (Bước 5 nhắc "Có gì mới") + reviewer | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-6 | unit (chuỗi Bước 5) + reviewer | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-7 | unit (nối dây: thứ tự trong mục) + reviewer | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-8 | unit (chuỗi) + reviewer | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-9 | unit (không `GATE`) + reviewer (`git diff`) | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-10 | test có sẵn | `apps/app/src/architecture.test.ts`, `scripts/docs/doc-paths.test.ts` |
| AC-11 | reviewer (`git diff --stat`) | – |
| AC-12 | implementer ghi Workflow log + reviewer | – |
| AC-13 | `scripts/docs/doc-paths.test.ts` có sẵn + reviewer | – |
| AC-14 | `scripts/whats-new/whats-new-files.test.ts` có sẵn + orchestrator ở bước 6b | – |

**E2E:** không cần. `e2e/specs/**` không đổi, không chạy `pnpm e2e:lock`.

## Tác động domain
- Thuật ngữ mới: không (dùng **Mục nháp Có gì mới**, **Không có note**, **Gom Đợt phát hành**, **Dòng sửa lỗi gộp** đã có ở `docs/domain/ubiquitous-language.md`).
- Aggregate / invariant / event / port: không đổi. Context **Có gì mới** không đổi code.
- ADR: không cần (tooling, epic mục 10; không đổi định dạng hay luật ADR-0059).
- Docs domain: `docs/domain/bounded-contexts/whats-new.md` hai dòng "Ai viết / Ai gom" (implementer, D-6). Analyst không sửa docs domain ở bước này.

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Tự gọi gom ở `/feature` Bước 7 (owner gọi tay theo `CLAUDE.md` dòng 79; Câu hỏi mở 3).
- Kiểm G4 trong `pnpm verify` (128).
- Sửa skill `/whats-new`, agent `whats-new-batcher`, định dạng, server, modal (124–126, 129).
- Chạy gom thật cho chiến dịch release-notes (thuộc bước kết thúc sau 129; Câu hỏi mở 5).
- Soạn nháp bù cho bugfix cũ (< 122) hay bất kỳ story nào khác; nháp thật ngoài 127 (thử khô không commit).
- Agent hay model chấm câu chữ (GATE 1).
- Sửa `CLAUDE.md` gốc.

## Câu hỏi mở
Chiến dịch release-notes uỷ quyền toàn bộ cho orchestrator; mỗi câu có **khuyến nghị** để chấp nhận. Không câu nào chặn.
- [x] 1. Agent soạn đọc thêm mục `## Lỗi` của spec bugfix + một gợi ý "người dùng app gặp → `fix`; chỉ dev/CI gặp → không có note" (D-4), thay vì để nguyên (chỉ dòng đầu + AC)? **Khuyến nghị: nhận** (spec bugfix không có User story/UI; AC bugfix dày chi tiết kỹ thuật). Lệch nhẹ chữ epic "chỉ AC + màn hình đổi" như 123 → ghi một dòng "Cần user xác nhận".
- [x] 2. `/bugfix` ngoài chiến dịch tự gọi `/whats-new gom` sau GATE C, trước push, cờ hỏi trong GATE C (D-2); trong chiến dịch thì không? **Khuyến nghị: nhận** (đúng "Cổng dùng thật" M2: bugfix thấy được kết thúc ra một đợt, không ai phải nhớ). Phương án khác: chỉ một dòng trỏ tới `/whats-new gom`, owner tự gọi (rẻ hơn vài dòng; trái "không ai phải nhớ"). Cái giá: commit đợt sinh sau GATE C, owner duyệt câu chữ trong PR.
- [x] 3. Không thêm bước gom tự động vào `/feature` Bước 7 ở 127? **Khuyến nghị: không thêm** (ngoài dòng 127; `/feature` chạy riêng thì owner gọi tay theo `CLAUDE.md`; trong chiến dịch thì bước kết thúc gom). Nếu muốn đồng bộ với `/bugfix`, đề xuất story nhỏ sau M1.
- [x] 4. Cờ ở `/campaign`: quyền uỷ toàn bộ → orchestrator tự quyết, mặc định `phát hành`, ghi "Cần user xác nhận"; uỷ khác → hỏi một câu; user dừng giữa chừng vẫn gom (D-3)? **Khuyến nghị: nhận.**
- [x] 5. Chiến dịch release-notes: session làm 129, sau 6b của 129, chạy `/campaign` Bước 4 mới (gom với cờ do orchestrator quyết, báo cáo, xoá file trạng thái) trước khi bàn giao; orchestrator ghi việc này vào "Hẹn kế" khi đóng 127? **Khuyến nghị: nhận** (lần dùng thật đầu; 129 dự kiến có một dòng → đợt thật trước khi PR #40 ready và deploy). Phương án khác: một session riêng chỉ để kết thúc chiến dịch.
- [x] 6. Không đổi `CLAUDE.md` gốc, không thêm "Ghi nhận (127)" vào ADR-0059 (D-6)? **Khuyến nghị: nhận.**
- [x] 7. Thử khô trên 084 / 057 / 082 + gom tạm nháp 084 (AC-12), không commit? **Khuyến nghị: có** (kiểm luật phân loại bugfix mới và M2 "đợt có dòng Sửa một số lỗi" trước lần dùng thật).

## Rủi ro
- **A8 — haiku phân loại sai bugfix** (vd. coi lỗi CSS hiếm gặp là chỉ dev thấy, hoặc ngược lại). Giảm: đọc `## Lỗi` + gợi ý (D-4), thử khô, câu nháp hiện trong GATE C và PR. Sai cũng nhẹ: đợt gộp mọi `fix` thành "Sửa một số lỗi.".
- **Commit đợt sau GATE C** không được xem trước push: chấp nhận (câu chữ đợt duyệt trong PR theo GATE 1; phần story/ngày/dòng sửa lỗi tất định).
- **Bugfix đứng riêng gom luôn nháp chưa phát hành từ `main`** (story merge mà chưa gom): đúng ý "gom hết" của 124; GATE C liệt kê story để owner thấy. Hai nhánh gom cùng nháp → kiểm chéo đỏ sau merge thứ hai (ADR-0059 Hệ quả).
- **Chiến dịch tách PR:** đợt nhắc story của PR khác → PR thiếu nháp sẽ đỏ kiểm chéo; gom lại trên nhánh của PR merge sau cùng (`/whats-new` bước 5). Hiếm.
- **Lần dùng thật đầu tiên là kết thúc chính chiến dịch này** (sau 129): bước gom mới chạy trong session 129; skill mới được đọc vì mỗi story một session mới. Agent mới thêm giữa phiên có thể chưa gọi được theo tên → dự phòng có sẵn ở 6b/4b/`/whats-new`.
- **Test nối dây giòn** khi đổi chữ tiêu đề hay chuỗi chủ chốt: chấp nhận (đổi là đổi quyết định); giữ assert ít. Regex tìm `GATE <chữ>` phải là literal (L18 cấm `new RegExp(`).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit; `pnpm test` xanh sau mỗi bước trừ bước 1 đỏ có chủ ý. Commit: `test(whats-new): … (127)`, `chore(tooling): … (127)`, `docs(127): …`.)
1. **Test nối dây đỏ (AC-1..AC-9 phần chuỗi):** thêm `BUGFIX_SKILL`, `CAMPAIGN_SKILL` và hai `describe` + assert `## Lỗi`/`/bugfix` cho agent soạn vào `scripts/whats-new/draft-agent-wiring.test.ts` (D-5). Chạy `pnpm test scripts/whats-new/draft-agent-wiring.test.ts`: đỏ đúng chỗ thiếu; `pnpm test apps/app/src/architecture.test.ts` xanh (L18).
2. **`/bugfix` (AC-1..AC-3, AC-5, AC-6):** `.claude/skills/bugfix/SKILL.md`: dòng `4b` trong bảng; `## Bước 4b` (D-1, kể cả Dự phòng); Bước 5: GATE C thêm câu nháp + cờ khi có story chờ gom, mục gom ngoài chiến dịch (`/whats-new gom`, `.claude/skills/whats-new/SKILL.md`), body PR có mục "Có gì mới" (D-2). Không thêm/đổi GATE.
3. **`/campaign` (AC-7..AC-9):** `.claude/skills/campaign/SKILL.md` Bước 4 theo D-3 (mục 2 gom, đánh số lại). Không đổi bước 0–3.
4. **Agent soạn + `/feature` (AC-4, AC-11):** `.claude/agents/whats-new-writer.md` theo D-4 (đọc `## Lỗi` khi bugfix, gợi ý phân loại, description); `.claude/skills/feature/SKILL.md` đổi mệnh đề lý do trong "Soạn nháp bù". Test nối dây xanh.
5. **Docs (AC-13):** `docs/features/README.md`, `docs/domain/bounded-contexts/whats-new.md` (D-6). `pnpm test` xanh (gồm `doc-paths`, L18).
6. **Thử khô (AC-12, không commit):** agent soạn (theo tên; không được thì dự phòng) cho `084-bell-panel-clipped`, `057-flaky-027-ac19`, `082-litellm-check-alias-model`; chạy `pnpm test scripts/whats-new/whats-new-files.test.ts`; xoá nháp 057, 082; giữ tạm nháp 084, chạy `/whats-new gom phát hành` theo skill (slug `dry-run`), kiểm đợt chỉ có "Sửa một số lỗi.", chạy lại `pnpm -s whats-new-unreleased` (`stories: []`); xoá nháp 084 và file/thư mục đợt tạm, `git status` sạch. Ghi kết quả, chỉnh lời dặn agent (nếu có), cách gọi agent vào Workflow log.
7. **(Orchestrator, bước 6b của chính 127 — AC-14):** `whats-new-writer` → `noNote`; test 122 xanh; commit `docs(127): whats-new draft`. Roadmap ✅; file chiến dịch: "Cần user xác nhận" câu 1, 2, 4 và "Hẹn kế" ghi việc kết thúc chiến dịch sau 129 chạy `/campaign` Bước 4 (gom) (câu 5).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec draft, 14 AC (không UI, không e2e, không code; cấu trúc khoá bằng mở rộng test nối dây 123/124, hành vi phân loại/gom của haiku bằng reviewer + thử khô), 7 câu hỏi mở kèm khuyến nghị (không câu nào chặn). Không thuật ngữ mới, không sửa docs domain, không ADR |
| GATE 1 | 2026-12-22 | orchestrator duyệt theo quyền uỷ toàn bộ của campaign release-notes: nhận cả 7 khuyến nghị ở "Câu hỏi mở" (agent soạn đọc thêm `## Lỗi` khi bugfix, `/bugfix` chạy riêng tự gom sau GATE C, không thêm gom vào `/feature`, cờ ở `/campaign` như AC-8, chiến dịch release-notes gom ở session 129); không UI, không e2e nên bỏ bước 2, 3 |
| 4 Implement | 2026-12-22 | implementer: bước 1–5 theo kế hoạch (test nối dây đỏ → `/bugfix` 4b + Bước 5 → `/campaign` Bước 4 → agent soạn đọc `## Lỗi` + `/feature` nháp bù → docs). Thử khô (AC-12, không commit): không gọi được agent theo tên và không có subagent trong phiên → implementer tự soạn theo `.claude/agents/whats-new-writer.md`, tự gom theo `.claude/agents/whats-new-batcher.md` (dự phòng của skill). 084 → có note `app`/`everyone`/`fix`: "Khung thông báo của chuông giờ hiện đầy đủ trên nội dung trang, không còn bị che."; 057 → không có note "Chỉ sửa một bài kiểm tự động chập chờn trên CI; người dùng không thấy gì khác."; 082 → không có note "Chỉ sửa phán quyết của lệnh chẩn đoán dòng lệnh litellm-check do dev chạy; người dùng app không thấy gì khác."; cả ba qua `whats-new-files.test.ts`. Gom tạm `phát hành`, id `2026-12-22-dry-run`: `stories` ["084"], đúng một mục "Sửa một số lỗi." (= `fixLine`), qua test; `whats-new-unreleased` chạy lại → `stories: []`. `origin/main` không có trong bản checkout nên bước 5 của `/whats-new` (gom lại cùng nhánh) không kiểm được, thư mục đợt chưa tồn tại nên không ảnh hưởng. Đã xoá nháp tạm và thư mục đợt tạm, `git status` sạch. Không chỉnh lời dặn agent |
| 5 Verify | 2026-12-22 | orchestrator tại máy: `pnpm typecheck` xanh, `pnpm test` 518 file / 7635 qua / 1 skip, `pnpm e2e:lock:check` OK (77 file). E2E thật chạy ở CI (máy không có trình duyệt Playwright; story không đổi `e2e/`) |
| 6 Review | 2026-12-22 | reviewer (subagent general-purpose đọc `.claude/agents/reviewer.md`): APPROVE, không must-fix. Đã sửa (`27f4602`): should-fix `/bugfix` Bước 5 mục 1 nêu `problems` trong GATE C; nit test nối dây bắt "tự quyết" ở `/campaign` Bước 4; nit Bước 4b mục 4 gom lại khi AC đổi sau khi đã gom. Còn lại: `/whats-new` bước 5 cần `origin/main` (clone nông không có) → không sửa skill ở 127 (AC-11), ghi vào "Hẹn kế" của chiến dịch cho session gom; đề xuất sửa một dòng skill sau |
| 6b Có gì mới | 2026-12-22 | không có note. Gọi bằng dự phòng: subagent general-purpose đọc `.claude/agents/whats-new-writer.md`, chế độ `soạn` (công cụ không cho chọn haiku). `whats-new-files.test.ts` xanh tại máy |
| 7 PR | 2026-12-22 | roadmap ✅; chung PR #40 (chiến dịch release-notes), thêm dòng 127 vào mô tả PR |
