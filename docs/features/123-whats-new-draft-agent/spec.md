# 123 — Agent soạn Mục nháp "Có gì mới" (haiku) + bước trong `/feature` + mục "Có gì mới" trong template PR

- Trạng thái: done
- Tool: platform (tooling dùng chung mọi tool; viết Mục nháp theo định dạng 122, ADR-0059)
- Context: tooling (`.claude/agents/`, `.claude/skills/feature/`, `.github/pull_request_template.md`) + `scripts/whats-new/` (kiểm nối dây). Không đổi code app (`apps/`, `packages/`), không đổi context **Có gì mới** (`apps/app/src/contexts/whats-new/`), không migration, không route, không harness
- Cần UI: **không** (roadmap ghi UI "–"; người dùng cuối không thấy gì; nháp của chính 123 là "không có note")

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 1 (điểm 3: agent soạn riêng, model haiku, đầu vào chỉ AC + màn hình đổi, không đọc diff, owner duyệt câu chữ trong PR, không thêm cổng, không agent review bằng model), GATE 2 (điểm 2: không có đợt viết tay, 123 phải có trước story người dùng kế tiếp), GATE 3 (câu mở 1: soạn nháp bù); mục 2 (người soạn / người duyệt), 4 (hàng "Soạn nội dung", "Duyệt"), 5 (agent chạy trong Claude Code máy dev, không qua AI core, không vướng ADR-0003/ADR-0039; chạm skill `/feature`, template PR), 6 (A8), 7 (điểm 6), 10 (dòng 123, "Ràng buộc thứ tự", "Đường cắt": 123 không nên cắt, "Câu hỏi còn mở" 1, 2, 5). Spec 122 (`docs/features/122-whats-new-format/spec.md`) và ADR-0059 (định dạng đã chốt). Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1; dòng "Story người dùng ngoài epic tới PR trước khi 123 merge → soạn nháp bù").

## User story
Là owner (người deploy, duyệt PR), tôi muốn mỗi story chạy qua `/feature` tự có **Mục nháp Có gì mới** do một agent rẻ (haiku) soạn từ AC và màn hình đổi của spec, nằm sẵn trong PR cùng một mục "Có gì mới" để tôi duyệt câu chữ, để đợt phát hành đầu tiên đến từ story người dùng thật mà không ai phải nhớ viết tay, và tôi không thêm cổng duyệt nào.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- 122 ✅: định dạng Mục nháp `docs/features/<NNN-slug>/whats-new.json` = `{ "entries": [1–3 mục] }` hoặc `{ "noNote": "<lý do 10–300 ký tự, một dòng>" }`; mục `{ tool, audience, kind, text }`; `tool` ∈ `WHATS_NEW_TOOLS` (`apps/app/src/server/tool-catalog.ts:47` = `app` + id tool cấp được, hôm nay `["app", "translator", "worklog-assistant"]`, không có `admin`); `audience` ∈ `everyone` | `admin`; `kind` ∈ `feature` | `fix`; `text` một dòng 10–200 ký tự, không khoảng trắng đầu/cuối, không `` ` ``/`<`/`>`, không từ cấm (giới hạn ở `apps/app/src/contexts/whats-new/domain/whats-new.ts`, từ cấm ở `apps/app/src/contexts/whats-new/domain/forbidden-terms.ts`, comment đầu file đó đã ghi "Agent soạn (123) và gom (124) đọc file này"). ADR-0059 mục 2 là nguồn định dạng.
- Kiểm có sẵn trong `pnpm test`: `scripts/whats-new/whats-new-files.test.ts` kiểm **mọi** `whats-new.json` có mặt hợp lệ + không vấn đề chéo; chưa kiểm story nào **phải** có nháp (G4 là 128). Nháp duy nhất hiện có: `docs/features/122-whats-new-format/whats-new.json` (`noNote`).
- Luật L18 (`apps/app/src/architecture.test.ts:702-717`): mọi file `.ts` trong `scripts/whats-new/` chỉ được import `vitest`, `node:*`, code của `contexts/whats-new` và `server/tool-catalog.ts`; nội dung gộp không được khớp `/\bz\.|new RegExp\(|FORBIDDEN/`.
- `scripts/docs/doc-paths.test.ts`: mọi đường dẫn nhắc trong `.claude/agents/*.md` và `.claude/skills/*/SKILL.md` phải tồn tại (placeholder `NNN-slug`, `<…>` được bỏ qua) → đường dẫn trong agent/skill mới được kiểm tự động.
- Agent hiện có (`.claude/agents/*.md`): frontmatter một dòng mỗi khoá `name`, `description`, `model` (`opus` | `sonnet`), `tools` (danh sách phẩy). Chưa agent nào dùng `haiku`.
- `/feature` (`.claude/skills/feature/SKILL.md`): bước 5 Verify (`pnpm verify`) → bước 6 Review → bước 7 PR (7.1 docs + spec done + roadmap ✅; 7.2 **GATE 4**; 7.3 push + PR theo template). Bảng bước ở đầu file có cột Model.
- `.github/pull_request_template.md`: mục Story, Thay đổi, AC → test, Verify, Còn tồn. Chưa có mục "Có gì mới".
- Chiến dịch chạy subagent theo vai bằng **subagent general-purpose được dặn đọc `.claude/agents/<role>.md`** (tiền lệ: chính bước phân tích này) khi agent của repo không được đăng ký trong phiên. Claude Code nạp agent lúc mở phiên; file agent thêm giữa phiên có thể chưa gọi được theo tên (Cần kiểm chứng ở bước 4: gọi thử theo tên trong phiên implement; không được thì dùng dự phòng, không chặn story).
- `CLAUDE.md` gốc: dòng workflow `/feature` đã 391/400 ký tự (giới hạn khoá ở `scripts/docs/doc-paths.test.ts`) → không thêm chữ vào dòng đó; chi tiết nằm ở SKILL.
- `/bugfix` và bước gom ở `/campaign` là 127; agent/cách gọi gom là 124; kiểm G4 là 128 (ngoài phạm vi 123).

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 123 và GATE 1 điểm 3. Không đụng code app: agent chạy trong Claude Code máy dev, không qua AI core (epic mục 5), không vướng ADR-0003/ADR-0039. Không cần ADR (epic mục 10 "Không cần ADR cho việc dùng model haiku… ghi trong skill").
2. **Cỡ S giữ được**: một file agent, một bước trong SKILL, một mục template PR, một test nối dây nhỏ, vài dòng docs. Không phình nếu không kéo phần gom (124) hay `/bugfix` (127) vào.
3. **"Chỉ đọc AC + màn hình đổi" cần thêm dòng đầu spec.** Agent phải biết `tool` (dòng `Tool:`), story có UI không (`Cần UI:`), bugfix hay không (`Loại:`). Đề xuất đọc thêm mục **User story** (một câu theo góc người dùng, giúp haiku hiểu "để làm gì"). Không đọc: Hiện trạng, Phản biện, Quyết định thiết kế, Tác động domain, Kế hoạch, Workflow log, diff, code. Lệch nhẹ chữ của epic → Câu hỏi mở 2, ghi vào "Cần user xác nhận" của chiến dịch.
4. **"Không đọc diff" chỉ khoá được ở mức tool.** Không cho agent `Bash` (không chạy được `git diff`/`git log`), không `Grep`, không web. `Read` vẫn mở được file code: chỗ này dựa vào lời dặn trong agent + reviewer. Đủ cho rủi ro thật (haiku tự ý mô tả chi tiết kỹ thuật), vì từ cấm (G5) bắt phần lớn lọt kỹ thuật và owner duyệt câu chữ.
5. **Mục UI của spec chứa nhiều chữ kỹ thuật** (tên component, CSS, `data-testid`, vd. `docs/features/111-inbox-pin/spec.md` mục UI). Agent phải chỉ lấy **nhãn người dùng thấy** (copy trong ngoặc kép), bỏ tên file/component/CSS/testid. Từ cấm của 122 bắt tên file, camelCase, đường dẫn; định danh lọt còn lại do owner bắt.
6. **Soạn sau review, trước GATE 4 → nháp không nằm trong lần `pnpm verify` của bước 5.** Cần kiểm lại ngay sau khi soạn: chạy riêng `pnpm test scripts/whats-new/whats-new-files.test.ts` (chỉ một file JSON đổi; CI của PR chạy `pnpm verify` đầy đủ). Không chạy lại cả `verify` (chậm, không thêm thông tin).
7. **Thời điểm "123 merge" thực tế là lúc PR #40 merge** (chiến dịch chung PR, cuối chiến dịch sau 129). Mọi story người dùng chạy trên nhánh khác trước đó **không có** bước 6b trong nhánh của nó → mọi story đó cần soạn nháp bù (GATE 3 đã chốt: orchestrator gọi agent soạn bù). Agent và SKILL phải gọi được riêng với một danh sách story. Sau khi 128 có, `pnpm verify` tự chỉ ra story thiếu nháp. Đây là rủi ro lịch, không phải lỗi thiết kế; ghi vào "Rủi ro".
8. **Kiểm tự động có đáng không?** Hành vi của haiku (câu đúng, đúng góc người dùng) không kiểm bằng máy được: dựa owner duyệt PR + thử khô. Phần **nối dây** thì kiểm được rẻ và khoá đúng các quyết định epic dễ bị trôi khi sửa skill về sau: agent tồn tại, `model: haiku`, không có `Bash`/`Grep`/web (= "không đọc diff" ở mức máy), SKILL có bước gọi agent nằm sau Review và trước GATE 4, template PR có mục "Có gì mới". Phản biện: test trên văn bản prose giòn khi đổi chữ. Đáp: chỉ khoá vài chuỗi chủ chốt (tên agent, tiêu đề mục, thứ tự tiêu đề bước), đổi chúng là đổi quyết định nên đáng đỏ. Tính đúng của `whats-new.json` đã có test 122; đường dẫn trong agent/skill đã có `doc-paths`. **Khuyến nghị: một test nối dây nhỏ** (Câu hỏi mở 6).
9. **Không thêm cổng, không agent review bằng model.** Bước mới không dừng chờ ai; ở `/feature` không chiến dịch, GATE 4 (đã có) chỉ hiển thị thêm câu nháp trong tóm tắt. Không gọi agent nào khác chấm nháp.
10. **Nháp của 123:** "không có note" (story tooling, epic mục 10 "Ràng buộc thứ tự"). Nên do chính bước 6b mới sinh ra ở cuối `/feature` của 123 (dogfood cả đường dự phòng nếu agent chưa đăng ký trong phiên).
11. **Không e2e mới.** Không màn hình, route, hành vi người dùng. Không sửa `e2e/specs/**`, không re-lock.

## Quyết định thiết kế (đề xuất của analyst; orchestrator chốt ở GATE 1)

### D-1. Agent `whats-new-writer`
- File `.claude/agents/whats-new-writer.md`. Frontmatter (một dòng mỗi khoá, như agent có sẵn):
  - `name: whats-new-writer`
  - `description`: soạn Mục nháp "Có gì mới" (`whats-new.json`) của một hoặc nhiều story từ AC + mục UI của spec, theo góc người dùng; dùng ở bước 6b của `/feature` và khi soạn nháp bù / soạn lại.
  - `model: haiku`
  - `tools: Read, Glob, Write, Edit` (không `Bash`, `Grep`, `WebSearch`, `WebFetch`, MCP).
- Tên chung "writer" để 124 tự chọn: thêm chế độ gom vào cùng file hay agent thứ hai (epic Câu hỏi còn mở 5 thuộc 124).

### D-2. Đầu vào và phần được đọc
- Orchestrator đưa: một hoặc nhiều `NNN-slug` (thư mục `docs/features/<NNN-slug>/`), chế độ `soạn` (mặc định) hoặc `soạn lại`.
- Agent chỉ đọc, với mỗi story: trong `spec.md` các dòng đầu `Tool:`, `Cần UI:`, `Loại:` (nếu có), mục **User story**, mục **Acceptance criteria** (Gherkin), mục **UI** (chỉ nhãn/copy người dùng thấy); và hai file luật: ADR-0059 (`docs/architecture/adr/0059-whats-new-format.md`, mục 2 "Định dạng JSON") và danh sách từ cấm `apps/app/src/contexts/whats-new/domain/forbidden-terms.ts`; được đọc `docs/features/122-whats-new-format/whats-new.json` làm mẫu `noNote`. Không đọc phần khác của spec, không đọc code, diff, git, tài liệu tool.
- Agent không chép danh sách từ cấm hay giới hạn vào file của mình (tránh lệch nguồn): ghi tóm tắt định dạng + trỏ tới hai file trên làm nguồn sự thật, dặn đọc lại mỗi lần chạy.

### D-3. Luật soạn (trong file agent)
- **Có note hay không:** có note khi AC/UI cho thấy người dùng (admin hoặc member) thấy hoặc làm được điều gì khác trên app: màn hình, nút, thông báo, câu lỗi, hành vi khi dùng. Không có note khi story chỉ đổi tooling, tài liệu, cấu trúc code, kiểm tự động, spike/đo đạc, hay chỉ đổi thứ chạy ngầm mà người dùng không nhận ra; lý do một câu ngắn (được nói chữ kỹ thuật vì lý do không hiện cho người dùng).
- **`tool`:** theo dòng `Tool:` của spec: `translator` → `translator`, `worklog-assistant` → `worklog-assistant`, `platform` hoặc khu Tài khoản / Quản trị / shell → `app`; giá trị phải nằm trong `WHATS_NEW_TOOLS` (`apps/app/src/server/tool-catalog.ts`); tool không có trong danh sách (vd. `prompt-coach` chưa có code) → không có note, lý do nêu điều đó. Story chạm nhiều tool → mỗi mục một tool (tối đa 3 mục).
- **`audience`:** `admin` khi thay đổi chỉ admin thấy (khu Quản trị, AC chỉ có "tôi là admin"); còn lại `everyone`.
- **`kind`:** `fix` khi spec có `Loại: bugfix` hoặc AC mô tả sửa một hành vi sai; còn lại `feature`.
- **`text`:** tiếng Việt, ngôi "bạn", nói **giờ bạn làm được gì, ở đâu** (gợi ý mở đầu "Giờ bạn…", không bắt buộc); gọi màn hình/nút bằng đúng nhãn trong mục UI (đặt trong ngoặc kép `"` nếu cần, không dùng `` ` ``, `<`, `>`); một dòng 10–200 ký tự; không số story, tên file, đường dẫn, tên component, `data-testid`, từ trong danh sách cấm; không hứa điều AC không có; mỗi mục một ý, không lặp.
- **Ghi file:** `docs/features/<NNN-slug>/whats-new.json`, JSON đúng một khoá `entries` hoặc `noNote`, UTF-8, thụt 2 dấu cách, xuống dòng cuối file. Chế độ `soạn`: file đã có → không ghi đè, báo lại nội dung hiện có. Chế độ `soạn lại`: ghi đè.
- **Dừng, không đoán:** thư mục/spec không có, spec không có mục Acceptance criteria → không ghi file, báo orchestrator lý do.
- **Trả về** (mỗi story một khối ngắn): đường dẫn file, nội dung đã ghi (hoặc lý do không ghi), một dòng căn cứ (AC/mục UI nào), chỗ còn phân vân (vd. không chắc `audience`).

### D-4. Bước 6b trong `/feature`
- Bảng bước ở đầu SKILL thêm dòng `6b Có gì mới | whats-new-writer | haiku`.
- Mục mới `## Bước 6b — Mục nháp Có gì mới (agent whats-new-writer)` đặt **giữa** `## Bước 6` và `## Bước 7`, chạy sau khi review không còn `must-fix`:
  1. Giao agent `NNN-slug` (chế độ `soạn`).
  2. Orchestrator tự chạy `pnpm test scripts/whats-new/whats-new-files.test.ts`. Đỏ → gửi dòng lỗi cho agent (`soạn lại`), tối đa 2 vòng; vẫn đỏ → orchestrator tự sửa câu chữ giữ ý (hoặc chuyển sang `noNote` nếu không viết được câu hợp lệ), ghi vào Workflow log.
  3. Commit `docs(NNN): whats-new draft`. Workflow log thêm dòng `6b Có gì mới` (có note / không có note).
  4. Không là cổng: không dừng chờ user, không agent nào review nháp. Câu nháp đưa vào tóm tắt GATE 4 (đã có) và mục "Có gì mới" của PR; owner sửa câu chữ trong PR.
  5. Sau GATE 4 mà AC/UI đổi → chạy lại bước 6b chế độ `soạn lại`.
- **Dự phòng** (một đoạn ngắn trong bước 6b): agent `whats-new-writer` chưa được đăng ký trong phiên → giao subagent general-purpose, dặn đọc `.claude/agents/whats-new-writer.md` và làm đúng theo đó, chọn model haiku nếu công cụ cho chọn; không có subagent → orchestrator tự soạn theo file agent. Ghi cách đã dùng vào Workflow log.
- **Soạn nháp bù / soạn lại** (một đoạn ngắn): gọi riêng agent với danh sách `NNN-slug`, ngoài vòng `/feature` (vd. story người dùng tới PR trên nhánh chưa có bước 6b; theo GATE 3 của epic release-notes). Story cần bù = story ✅ trong `docs/product/roadmap.md` có số ≥ 122 mà thư mục spec chưa có `whats-new.json` (cùng mốc với 128). Sau đó chạy test như bước 6b.2, commit `docs(NNN): whats-new draft` cho từng story (hoặc một commit `docs: whats-new drafts (NNN, …)`).
- Bước 7.3: body PR có mục "Có gì mới" (theo template); PR đã có sẵn (chiến dịch chung PR) → thêm dòng của story vào mục đó khi cập nhật mô tả PR.
- `/bugfix` không đổi ở 123 (127). Trước khi có 127, bugfix người dùng thấy được dùng đường "soạn nháp bù".

### D-5. Mục "Có gì mới" trong template PR
Thêm vào `.github/pull_request_template.md`, sau "Acceptance criteria → test":
```markdown
## Có gì mới
<!-- Mục nháp của mỗi story (docs/features/<NNN-slug>/whats-new.json, agent whats-new-writer soạn). Owner duyệt câu chữ ở đây; muốn sửa thì sửa file trong PR. Không phải cổng duyệt. -->
| Story | Tool | Đối tượng | Loại | Câu |
|---|---|---|---|---|
| NNN | translator | mọi người | tính năng | Giờ bạn … |
<!-- Không có note: một dòng "NNN — không có note: <lý do>". -->
```

### D-6. Test nối dây `scripts/whats-new/draft-agent-wiring.test.ts`
- Chỉ đọc file văn bản: `.claude/agents/whats-new-writer.md`, `.claude/skills/feature/SKILL.md`, `.github/pull_request_template.md`. Tách frontmatter giữa hai dòng `---` đầu file, đọc từng khoá `key: value` bằng regex literal (repo không có thư viện YAML).
- Tuân L18: chỉ import `vitest`, `node:*` (được import thêm hàm của `contexts/whats-new` nếu cần, không bắt buộc); không viết `new RegExp(`, `z.`, chữ `FORBIDDEN` (viết hoa) trong file.
- Thông báo khi đỏ nêu file + điều thiếu (vd. `".claude/agents/whats-new-writer.md: tools có Bash"`).
- Không kiểm câu chữ của agent ngoài vài chuỗi chủ chốt; không kiểm chất lượng nháp.

## Acceptance criteria
Không UI, không e2e mới. AC cấu trúc khoá bằng unit test (Vitest, `pnpm test`); AC về hành vi soạn của agent (haiku) không kiểm bằng máy được: khoá bằng reviewer đọc file + thử khô + nháp thật của 123, ghi rõ ở bảng.

```gherkin
Scenario: AC-1 Agent soạn nháp tồn tại, model haiku, không có tool đọc diff
  Given file .claude/agents/whats-new-writer.md
  Then frontmatter có name "whats-new-writer", model "haiku", description không rỗng
  And tools là tập con của {Read, Glob, Write, Edit}, có Read và Write
  And tools không có Bash, Grep, WebSearch, WebFetch, không có tool nào bắt đầu bằng "mcp__"

Scenario: AC-2 Agent trỏ tới nguồn định dạng và từ cấm, giới hạn phần được đọc
  Given nội dung file agent
  Then có nhắc "docs/architecture/adr/0059-whats-new-format.md" và "apps/app/src/contexts/whats-new/domain/forbidden-terms.ts"
  And có nhắc "whats-new.json"
  And (đọc) agent chỉ đọc dòng Tool/Cần UI/Loại, User story, Acceptance criteria, mục UI của spec; cấm đọc diff, git, code, phần khác của spec
  And (doc-paths có sẵn) mọi đường dẫn nhắc trong file agent tồn tại

Scenario: AC-3 Agent viết nháp có ghi chú theo định dạng 122
  Given một spec có AC cho thấy người dùng thấy hoặc làm được điều mới
  When orchestrator giao agent NNN-slug ở chế độ "soạn"
  Then agent ghi docs/features/<NNN-slug>/whats-new.json dạng { "entries": [1–3 mục] }
  And tool lấy theo dòng Tool (platform, khu Tài khoản/Quản trị/shell → "app"), audience "admin" khi chỉ admin thấy, kind "fix" khi Loại bugfix
  And text tiếng Việt, ngôi "bạn", nói làm được gì, ở đâu, dùng nhãn trong mục UI, không số story, tên file, data-testid, từ cấm
  And file qua scripts/whats-new/whats-new-files.test.ts

Scenario: AC-4 Agent viết "không có note" khi người dùng không thấy gì khác
  Given spec tooling, tài liệu, cấu trúc code, kiểm tự động, spike, hoặc dòng Tool là tool chưa có trong WHATS_NEW_TOOLS
  When agent soạn
  Then whats-new.json là { "noNote": "<lý do một câu>" } và qua test của 122

Scenario: AC-5 Agent không đoán, không ghi đè
  When thư mục story hoặc spec.md không có, hoặc spec không có mục Acceptance criteria
  Then agent không ghi file và báo lý do
  When whats-new.json đã có và chế độ là "soạn"
  Then agent không ghi đè, báo lại nội dung hiện có
  When chế độ là "soạn lại"
  Then agent ghi đè
  When orchestrator giao nhiều NNN-slug một lần (soạn nháp bù)
  Then agent xử lý từng story độc lập và trả một khối kết quả cho mỗi story

Scenario: AC-6 /feature có bước 6b sau Review, trước GATE 4
  Given .claude/skills/feature/SKILL.md
  Then bảng bước ở đầu file có dòng 6b với "whats-new-writer" và "haiku"
  And có tiêu đề "## Bước 6b" nằm sau tiêu đề "## Bước 6 " và trước tiêu đề "## Bước 7"
  And mục Bước 6b nhắc "whats-new-writer", lệnh "pnpm test scripts/whats-new/whats-new-files.test.ts" và commit "docs(NNN): whats-new draft"
  And (đọc) đỏ → trả agent tối đa 2 vòng rồi orchestrator sửa tay; Workflow log có dòng 6b; câu nháp vào tóm tắt GATE 4; AC/UI đổi sau GATE 4 → soạn lại

Scenario: AC-7 Không thêm cổng, không agent review bằng model
  Then mục Bước 6b không chứa chữ "GATE" ngoài cụm "GATE 4" và không yêu cầu dừng chờ user
  And (đọc) không agent nào khác được giao chấm hay sửa nháp; danh sách cổng của /feature giữ GATE 1–4

Scenario: AC-8 Dự phòng khi agent chưa được đăng ký
  Then mục Bước 6b nhắc "general-purpose" và ".claude/agents/whats-new-writer.md"
  And (đọc) không có subagent → orchestrator tự soạn theo file agent; cách đã dùng ghi vào Workflow log

Scenario: AC-9 Soạn nháp bù gọi riêng được
  Then SKILL có đoạn soạn nháp bù / soạn lại: gọi agent với danh sách NNN-slug ngoài vòng /feature
  And (đọc) story cần bù = story ✅ trong roadmap có số ≥ 122 chưa có whats-new.json; sau đó chạy test như bước 6b

Scenario: AC-10 Template PR có mục "Có gì mới" để owner duyệt câu chữ
  Given .github/pull_request_template.md
  Then có dòng tiêu đề "## Có gì mới", nằm sau "## Acceptance criteria → test" và trước "## Verify"
  And (đọc) hướng dẫn: mỗi story một dòng (tool, đối tượng, loại, câu) hoặc "không có note: <lý do>"; sửa câu chữ bằng cách sửa file trong PR; không phải cổng
  And (đọc) SKILL bước 7.3 nói body PR có mục này; PR đã có sẵn thì thêm dòng của story vào mục đó

Scenario: AC-11 Test nối dây đúng luật kiến trúc
  Then scripts/whats-new/draft-agent-wiring.test.ts chạy trong pnpm test và qua L18 (chỉ import vitest, node:*, code của contexts/whats-new; không "new RegExp(", "z.", "FORBIDDEN")
  And khi đỏ, thông báo nêu đường dẫn file tương đối gốc repo và điều thiếu

Scenario: AC-12 Story 123 có nháp "không có note" do chính bước 6b sinh ra
  Then docs/features/123-whats-new-draft-agent/whats-new.json tồn tại, dạng noNote, qua test của 122
  And Workflow log của 123 có dòng "6b Có gì mới" ghi cách gọi agent (theo tên hay dự phòng)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (nối dây) | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-2 | unit (nối dây: chuỗi đường dẫn) + `scripts/docs/doc-paths.test.ts` có sẵn (đường dẫn tồn tại) + reviewer (phần được đọc) | như trên |
| AC-3 | `scripts/whats-new/whats-new-files.test.ts` có sẵn (định dạng, từ cấm) + reviewer + thử khô (kế hoạch bước 5) | – (không test mới) |
| AC-4 | như AC-3 | – |
| AC-5 | reviewer (đọc file agent) + thử khô | – |
| AC-6 | unit (nối dây: dòng bảng, thứ tự tiêu đề, chuỗi lệnh/commit) + reviewer (phần "(đọc)") | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-7 | unit (nối dây: "GATE" trong mục 6b) + reviewer | như trên |
| AC-8 | unit (nối dây: hai chuỗi) + reviewer | như trên |
| AC-9 | unit (nối dây: SKILL nhắc "nháp bù") + reviewer | như trên |
| AC-10 | unit (nối dây: tiêu đề và thứ tự trong template) + reviewer | như trên |
| AC-11 | `apps/app/src/architecture.test.ts` L18 có sẵn (tự quét mọi `.ts` trong `scripts/whats-new/`) + chính test nối dây | – |
| AC-12 | `scripts/whats-new/whats-new-files.test.ts` có sẵn (hợp lệ) + orchestrator kiểm ở bước 6b của 123 (có mặt, dạng noNote) | – |

**E2E:** không cần. `e2e/specs/**` không đổi, không chạy `pnpm e2e:lock`.

## Tác động domain
- Thuật ngữ mới: không (dùng **Mục nháp Có gì mới**, **Không có note** đã có từ 122). Tên agent `whats-new-writer` là tên tooling, không vào `ubiquitous-language.md`.
- Aggregate / invariant / event / port: không đổi. Context **Có gì mới** không đổi code.
- ADR: không cần (epic mục 10). Thêm một dòng "Ghi nhận (123)" vào ADR-0059 mục Hệ quả không bắt buộc; khuyến nghị không, chỉ cập nhật doc context (kế hoạch bước 4).
- Docs domain: `docs/domain/bounded-contexts/whats-new.md` thêm một dòng "Ai viết Mục nháp: agent `whats-new-writer` ở bước 6b của `/feature` (123)" (implementer, kế hoạch bước 4). Analyst không sửa docs domain ở bước này.

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Gom Đợt phát hành, chế độ gom hoặc agent gom, cách owner gọi gom (124).
- Bước nháp trong `/bugfix`, bước gom khi kết thúc `/campaign` (127). 123 không sửa `.claude/skills/bugfix/SKILL.md` hay `.claude/skills/campaign/SKILL.md`.
- Kiểm G4 "mọi story ✅ từ 122 có nháp" trong `pnpm verify` (128).
- Server, modal, báo bản mới (125, 126, 129).
- Soạn nháp bù cho story đã ✅ trước 122; soạn nháp thật cho story nào khác ngoài 123 trong story này (thử khô không commit).
- Kiểm chất lượng câu chữ bằng máy hay bằng agent khác (GATE 1: không agent review bằng model).
- Sửa `CLAUDE.md` gốc (dòng `/feature` đã sát giới hạn 400 ký tự).

## Câu hỏi mở
Chiến dịch release-notes uỷ quyền toàn bộ cho orchestrator; mỗi câu có **khuyến nghị** để chấp nhận. Không câu nào chặn.
- [ ] 1. Tên agent `whats-new-writer` (124 tự quyết thêm chế độ gom vào cùng file hay agent thứ hai)? **Khuyến nghị: nhận.**
- [ ] 2. Phần agent được đọc: dòng `Tool:`/`Cần UI:`/`Loại:` + User story + AC + mục UI (chỉ nhãn người dùng thấy), không gì khác (D-2)? Epic ghi "chỉ AC + màn hình đổi"; dòng `Tool:` là bắt buộc để chọn `tool`, User story là một câu theo góc người dùng. **Khuyến nghị: nhận**, ghi 1 dòng vào "Cần user xác nhận cuối chiến dịch" (lệch nhẹ chữ của epic).
- [ ] 3. Tools của agent `Read, Glob, Write, Edit`, không `Bash`/`Grep`/web (khoá "không đọc diff" ở mức máy)? **Khuyến nghị: nhận.**
- [ ] 4. Agent tự ghi `whats-new.json` (không trả JSON cho orchestrator chép)? **Khuyến nghị: tự ghi** (ít bước, soạn bù nhiều story một lần gọn hơn); orchestrator vẫn tự chạy test sau đó.
- [ ] 5. Kiểm sau khi soạn: chỉ `pnpm test scripts/whats-new/whats-new-files.test.ts`, đỏ → agent tối đa 2 vòng → orchestrator sửa tay; không chạy lại cả `pnpm verify` (CI chạy đủ)? **Khuyến nghị: nhận.**
- [ ] 6. Thêm test nối dây `scripts/whats-new/draft-agent-wiring.test.ts` (D-6)? Phương án khác: không thêm test, dựa `doc-paths` + test 122 + reviewer (rẻ hơn, nhưng `model: haiku`, "không Bash", vị trí bước có thể trôi âm thầm khi sửa skill về sau). **Khuyến nghị: thêm**, giữ nhỏ (khoảng 8–10 assert, chỉ chuỗi chủ chốt); 127 mở rộng cùng file cho `/bugfix`, `/campaign`.
- [ ] 7. Mục PR dạng bảng (Story, Tool, Đối tượng, Loại, Câu) + dòng "không có note: <lý do>"; ở `/feature` không chiến dịch, câu nháp hiện trong tóm tắt GATE 4 (không cổng mới)? **Khuyến nghị: nhận.**
- [ ] 8. Dự phòng khi agent chưa đăng ký: general-purpose đọc file agent (haiku nếu chọn được) → không có subagent thì orchestrator tự soạn; ghi Workflow log? **Khuyến nghị: nhận** (tiền lệ chiến dịch).
- [ ] 9. Tiêu chí story cần soạn bù: ✅ trong roadmap, số ≥ 122, chưa có `whats-new.json` (cùng mốc G4 của 128)? **Khuyến nghị: nhận.** Hôm nay chưa story người dùng nào ngoài epic ✅ với số ≥ 122 (roadmap 2026-12-22) → chưa có gì cần bù.
- [ ] 10. Thử khô agent trên 3 spec cũ trước khi đóng (không commit nháp: xoá file sau khi đọc kết quả), ví dụ `docs/features/111-inbox-pin/spec.md` (translator, có UI), `docs/features/114-shared-app-key/spec.md` (platform, trang Tài khoản cho mọi người + phần khu Quản trị → kỳ vọng mục `app`/`everyone`, có thể thêm mục `app`/`admin`), `docs/features/110-ghes-assignee-spike/spec.md` (spike → không có note)? **Khuyến nghị: có**; ghi kết quả + chỉnh lời dặn vào Workflow log (giảm A8 sớm, không chờ đợt đầu).
- [ ] 11. `/bugfix` không đổi ở 123; trước 127, bugfix người dùng thấy được đi đường soạn nháp bù? **Khuyến nghị: nhận.**

## Rủi ro
- **Lịch:** 123 chỉ vào `main` khi PR #40 merge (cuối chiến dịch). Story người dùng làm song song trên nhánh khác tới lúc đó không có bước 6b → phải soạn bù bằng tay (đường AC-9); quên thì chỉ bị bắt khi 128 có trong `main`. Giảm: ghi vào "Hẹn kế"/"Cần user xác nhận" của chiến dịch; orchestrator kiểm danh sách cần bù khi gộp `main`.
- **A8 — chất lượng haiku** chỉ với AC + UI: câu có thể chung chung, sai nơi chốn, hoặc hứa điều bị cắt. Giảm: lời dặn cụ thể (D-3), từ cấm bắt chữ kỹ thuật, thử khô (câu 10), owner duyệt trong PR, gom (124) viết lại theo đợt.
- **"Không đọc diff" chỉ khoá ở mức tool:** `Read` vẫn mở được code. Giảm: lời dặn + reviewer; không thêm cơ chế (không đáng ở cỡ S).
- **Agent mới có thể chưa gọi được theo tên trong phiên đang chạy** (Claude Code nạp agent lúc mở phiên): dùng dự phòng D-4; model có thể không phải haiku ở lần đó (tốn hơn, không sai).
- **Test nối dây giòn** khi đổi chữ tiêu đề bước hay tên agent: chấp nhận, đổi đó là đổi quyết định; giữ assert ít.
- **L18 bắt nhầm** nếu test nối dây viết `new RegExp(` hay chữ `FORBIDDEN`: implementer dùng regex literal, đọc thông báo L18 khi đỏ.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit; `pnpm test` xanh sau mỗi bước trừ bước 1 đỏ có chủ ý trong lúc TDD. Commit: `test(whats-new): …(123)` / `chore(tooling): … (123)` / `docs(123): …`.)
1. **Test nối dây đỏ (AC-1, AC-2 phần chuỗi, AC-6..AC-10 phần chuỗi):** `scripts/whats-new/draft-agent-wiring.test.ts` (D-6). Chạy `pnpm test scripts/whats-new/draft-agent-wiring.test.ts`: đỏ vì thiếu file agent, bước 6b, mục template. Chạy `pnpm test apps/app/src/architecture.test.ts`: L18 xanh.
2. **Agent `.claude/agents/whats-new-writer.md` (AC-1..AC-5):** frontmatter D-1; thân theo D-2, D-3 (đầu vào, phần được đọc/cấm đọc, luật có note / không, `tool`/`audience`/`kind`/`text`, ghi file, chế độ `soạn`/`soạn lại`, nhiều story, dừng không đoán, mẫu trả về). Mọi đường dẫn literal phải tồn tại (`doc-paths`). Commit cùng phần test liên quan xanh.
3. **SKILL `/feature` (AC-6..AC-9):** dòng `6b` trong bảng; mục `## Bước 6b` (D-4: các bước 1–5, dự phòng, soạn nháp bù / soạn lại); bước 7.3 nhắc mục "Có gì mới" của PR và trường hợp PR có sẵn. Không sửa GATE nào khác.
4. **Template PR + docs (AC-10):** mục D-5 trong `.github/pull_request_template.md`; một dòng trong `docs/features/README.md` (nháp do agent `whats-new-writer` soạn ở bước 6b của `/feature`, soạn bù gọi riêng); một dòng "Ai viết Mục nháp" trong `docs/domain/bounded-contexts/whats-new.md`. Test nối dây xanh; `pnpm test` xanh (gồm `doc-paths`, L18).
5. **Thử khô (câu 10, không commit nháp):** gọi agent (theo tên; không được thì dự phòng D-4) với 3 spec cũ ở chế độ `soạn`; đọc kết quả, chạy `pnpm test scripts/whats-new/whats-new-files.test.ts`, rồi xoá ba `whats-new.json` vừa tạo. Chỉnh lời dặn trong agent nếu câu sai hướng; ghi tóm tắt (có note/không, số lần đỏ, chỗ chỉnh) vào Workflow log. Ghi kết quả "Cần kiểm chứng: gọi agent mới theo tên trong phiên" vào Workflow log.
6. **(Orchestrator, bước 6b của chính 123 — AC-12):** chạy bước 6b mới cho `123-whats-new-draft-agent`, nhận `noNote`, test 122 xanh, commit `docs(123): whats-new draft`. Cập nhật roadmap ✅ và "Cần user xác nhận" của chiến dịch (câu 2) do orchestrator.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec draft, 12 AC (không UI, không e2e mới; cấu trúc khoá bằng một test nối dây mới ở `scripts/whats-new/` + test 122/`doc-paths`/L18 có sẵn; hành vi soạn của haiku khoá bằng reviewer + thử khô + nháp thật của 123), 11 câu hỏi mở kèm khuyến nghị (không câu nào chặn). Không sửa docs domain, không ADR |
| GATE 1 | 2026-12-22 | orchestrator duyệt theo quyền uỷ toàn bộ của campaign release-notes: nhận cả 11 khuyến nghị ở "Câu hỏi mở" (Câu 2 lệch nhẹ chữ epic → ghi "Cần user xác nhận" của campaign) |
| 4 Implement | 2026-12-22 | implementer (subagent general-purpose đọc `.claude/agents/implementer.md`), kế hoạch bước 1–5: test nối dây `scripts/whats-new/draft-agent-wiring.test.ts` (8 ca, chỉ import `vitest`/`node:*`, đúng L18), agent `.claude/agents/whats-new-writer.md` (haiku; `Read, Glob, Write, Edit`), `/feature` bước 6b + dòng bảng + 7.3, mục "Có gì mới" trong template PR, một dòng ở `docs/features/README.md` và `docs/domain/bounded-contexts/whats-new.md`. Lệch nhỏ D-2: agent được đọc thêm `apps/app/src/server/tool-catalog.ts` chỉ để lấy id tool hợp lệ (D-3 trỏ tới file này). Máy implement không có node_modules: chưa chạy `pnpm test`/`typecheck`; đã chạy logic test nối dây bằng node (shim) đỏ → xanh, quét `doc-paths` trên file đổi (0 thiếu), grep luật L18. Thử khô (câu 10): không gọi được haiku cũng như agent theo tên (subagent không có công cụ gọi agent) → implementer tự đóng vai agent theo file agent, chỉ đọc phần được phép: 111 → 2 mục `translator`/`everyone` (khối "Đã ghim", ghim tự bật Quan tâm), 114 → `app`/`everyone` (key chung, trang "Key AI") + `app`/`admin` ("Cài đặt AI"), 110 → `noNote` (spike, lệnh dòng lệnh). Cả 4 câu qua `forbiddenTermsIn` và giới hạn ký tự (chạy bằng node); chưa chạy `whats-new-files.test.ts` (cần zod). Đã xoá ba file thử, không commit. Chỉnh lời dặn: dòng `Tool:` chỉ lấy từ đầu (phần sau là giải thích kỹ thuật). Nhận xét: AC của spec cũ dày Scenario kỹ thuật (bảng dữ liệu, HTTP, hàm), lời dặn "chỉ lấy Scenario người dùng mở trang, bấm, thấy" là chỗ quyết định chất lượng. Cần kiểm chứng (còn mở): gọi `whats-new-writer` theo tên trong phiên mở sau khi file agent có mặt; 6b của 123 (orchestrator) ghi kết quả |
| 5 Verify | 2026-12-22 | máy orchestrator không có node_modules (không cài gói khi chưa có lời user) → cổng verify là CI (job verify, cả e2e) trên nhánh PR #40 |
| 6 Review | 2026-12-22 | reviewer (subagent general-purpose đọc `.claude/agents/reviewer.md`): APPROVE, không must-fix; 2 nit đã sửa (orchestrator): 7.2 GATE 4 nhắc câu nháp 6b; comment template PR nêu cách đổi giá trị JSON sang chữ bảng |
| 6b Có gì mới | 2026-12-22 | không có note. Gọi bằng dự phòng: `whats-new-writer` chưa đăng ký trong phiên (file agent mới có sau khi phiên mở) → subagent general-purpose đọc file agent, chế độ `soạn` (công cụ không cho chọn haiku). Test `whats-new-files.test.ts` chạy ở CI. Cần kiểm chứng còn mở: gọi agent theo tên ở phiên mở sau khi file agent có mặt |
| 7 Đóng | 2026-12-22 | roadmap ✅; không tạo PR mới: chung PR #40 của campaign (mục "Có gì mới" của mô tả PR thêm dòng 122, 123) |
