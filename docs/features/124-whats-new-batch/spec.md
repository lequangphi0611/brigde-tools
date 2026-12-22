# 124 — Gom Đợt phát hành "Có gì mới" gọi tay: ~2–4 điểm, sửa lỗi gom một dòng, cờ phát hành / bỏ qua

- Trạng thái: done
- Tool: platform (tooling dùng chung mọi tool; viết Đợt phát hành theo định dạng 122, ADR-0059)
- Context: tooling (`.claude/agents/`, skill mới `/whats-new`, `CLAUDE.md` một dòng) + **Có gì mới** (`apps/app/src/contexts/whats-new/`: thêm hàm thuần lập đầu vào gom, không đổi định dạng, không đổi server) + `scripts/whats-new/` (lệnh in đầu vào gom, kiểm nối dây). Không migration, không route, không harness, không web
- Cần UI: **không** (roadmap ghi UI "–"; người dùng cuối không thấy gì; nháp của chính 124 là "không có note")

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 1 (điểm 3: khi xong campaign hoặc chuẩn bị merge, owner/orchestrator gọi agent gom nháp chưa phát hành thành một Đợt phát hành ~2–4 điểm; điểm 4: owner/orchestrator quyết phát hành hay bỏ qua; điểm 5: bugfix người dùng thấy được gom thành một dòng "Sửa một số lỗi"), mục 4 (hàng "Gom"), 6 (A3, A6, A9), 10 (dòng 124, 127; "Đường cắt": "124 phần gọi tự động" dời được; "Câu hỏi còn mở" 5). ADR-0059 (mục 2 định dạng đợt, mục 3 quy tắc chưa phát hành và kiểm chéo, mục 8 mốc theo ngày giờ VN, "Hệ quả"). Spec 122, 123, 125. Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1).

## User story
Là owner (người deploy, duyệt PR), khi chuẩn bị merge một PR hoặc xong một chiến dịch, tôi muốn gọi một lệnh gom mọi Mục nháp chưa phát hành thành **một Đợt phát hành** ngắn (~2–4 điểm theo góc người dùng, các lỗi đã sửa gộp thành một dòng "Sửa một số lỗi", giữ tool + đối tượng của từng điểm) và tự quyết đợt đó được phát hành hay bỏ qua, để người dùng đọc một bản tóm tắt gọn thay vì từng nháp vụn của từng story, mà không ai phải viết tay.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- 122 ✅: Đợt phát hành = `apps/app/whats-new/<id>.json` (`WHATS_NEW_BATCH_DIR`), `{ id, date, publish, stories, entries }`; `id` = `YYYY-MM-DD-<slug>` (≤ 60 ký tự, tiền tố = `date`, = tên file); `stories` ≥ 1 số không trùng; `entries` 1–6 khi `publish: true`, 0–6 khi bỏ qua (`apps/app/src/contexts/whats-new/domain/whats-new.ts`, ADR-0059 mục 2). Chưa phát hành = nháp có `entries` mà số story không nằm trong đợt nào, kể cả đợt bỏ qua (`unreleasedStories` ở `apps/app/src/contexts/whats-new/domain/release-rules.ts`). Kiểm chéo `batchReferenceProblems`: story trong đợt phải có nháp có ghi chú, một story tối đa một đợt. Gom không sửa/xoá nháp (ADR-0059 mục 3).
- Kiểm toàn repo `scripts/whats-new/whats-new-files.test.ts` gọi `whatsNewRepoProblems` (`apps/app/src/contexts/whats-new/infrastructure/whats-new-files.ts`): bắt đợt sai định dạng, từ cấm, story gom hai lần, story không có nháp / nháp không có note trong đợt. **Không** bắt "gom sót một nháp chưa phát hành" (sót không sai định dạng: nháp đó chỉ chờ đợt sau).
- 123 ✅: agent `whats-new-writer` (`.claude/agents/whats-new-writer.md`, `model: haiku`, `tools: Read, Glob, Write, Edit`) soạn nháp ở bước 6b của `/feature`; test nối dây `scripts/whats-new/draft-agent-wiring.test.ts` (đọc frontmatter, thứ tự tiêu đề, vài chuỗi chủ chốt).
- 125 ✅: server đọc đợt `publish: true` lúc khởi động; mốc tài khoản = ngày lịch giờ VN (UTC+7 cố định) của `created_at`, đợt có `date` ≥ mốc mới hiện (`whatsNewStartDate` ở `apps/app/src/contexts/whats-new/domain/visibility.ts`); mục giữ thứ tự trong file. → `date` của đợt nên là ngày giờ VN, cùng quy ước với mốc.
- Nháp có mặt hôm nay: chỉ 122, 123, 125, cả ba `noNote` → **không có nháp chưa phát hành**, thư mục `apps/app/whats-new/` chưa có. 124 không có gì thật để gom.
- Luật L18 (`apps/app/src/architecture.test.ts`): mọi `.ts` trong `scripts/whats-new/` chỉ import `vitest`, `node:*`, code dưới `contexts/whats-new` và `server/tool-catalog.ts`; nội dung gộp không khớp `/\bz\.|new RegExp\(|FORBIDDEN/`. Hệ quả: hai file trong `scripts/whats-new/` **không** import lẫn nhau được (import tương đối tới `scripts/` bị cấm) → muốn dùng lại hàm đọc frontmatter/tiêu đề của test nối dây 123 thì viết trong cùng file đó.
- Test "script package.json gốc" (`apps/app/src/architecture.test.ts`): mọi script `tsx <đường dẫn>` phải trỏ tới file có thật.
- `scripts/docs/doc-paths.test.ts`: đường dẫn nhắc trong `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, `CLAUDE.md`, `docs/domain/**`, `docs/features/README.md` phải tồn tại; `CLAUDE.md` ≤ 100 dòng, ≤ 8000 ký tự, mỗi dòng ≤ 400 ký tự (hôm nay 80 dòng, 7572 ký tự; dòng `/feature` sát 400).
- Skill hiện có: `feature`, `bugfix`, `campaign`, `roadmap`, `design-brief`. Gom ở cuối `/campaign` và nháp trong `/bugfix` là việc của 127.
- Agent/skill thêm giữa phiên có thể chưa gọi được theo tên (Claude Code nạp lúc mở phiên; 123 Workflow log: phải dùng dự phòng general-purpose).

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 124, GATE 1 điểm 3–5. Không đụng server/modal (125/126), không đụng `/campaign`, `/bugfix` (127), không kiểm G4 (128). Không cần ADR mới (epic mục 10: chọn model là quyết định tooling); có thêm hàm thuần trong context → một đoạn "Ghi nhận (124)" ở ADR-0059 là đủ.
2. **Phần nào nên tất định, phần nào cho haiku.** Gom có hai loại việc: (a) *chọn* story nào vào đợt, tính `date`, dựng dòng "Sửa một số lỗi" (tool/đối tượng) — việc đếm/so tập, sai thì đợt sai hoặc sót nháp; (b) *viết* 2–4 câu theo góc người dùng từ các mục tính năng — việc chữ. Haiku không có `Bash` (123 đã khoá "không đọc diff" ở mức tool), so tập trên nhiều file bằng `Glob` + `Read` dễ sót, và test toàn repo không bắt sót (Hiện trạng). → Đề xuất: (a) do **code** (hàm thuần trong context + một lệnh in JSON), (b) do agent haiku. Orchestrator chạy lệnh, đưa đầu vào cho agent, rồi chạy lại lệnh để kiểm "không còn nháp chưa phát hành". Phương án rẻ hơn (không code, orchestrator tự quét) ở Câu hỏi mở 2.
3. **Cỡ S có giữ được?** Có, nếu phần code chỉ là: 1 hằng + 2 hàm thuần trong `domain/release-rules.ts`, 1 hàm đọc trong `infrastructure/whats-new-files.ts`, 1 lệnh mỏng ở `scripts/whats-new/`, cộng agent, skill, mở rộng test nối dây. Ước ~nửa ngày. Không thêm: tự động gọi ở `/campaign` (127), "xem trước đợt" trong CLI deploy (giai đoạn 2), kiểm máy "tối đa một dòng sửa lỗi" trong schema (Câu hỏi mở 7).
4. **Một agent hai chế độ hay hai agent?** (Epic Câu hỏi còn mở 5.) Hai việc đọc hai thứ khác nhau: soạn đọc spec (AC, mục UI); gom **không** cần spec, chỉ cần các mục đã soạn + dòng sửa lỗi đã dựng. Gộp một file: mỗi lần gọi haiku nạp cả hai bộ luật, dễ lẫn danh sách "được đọc", tools phải là hợp của hai (gom không cần `Glob`). → Đề xuất **agent thứ hai** `whats-new-batcher`, tools chỉ `Read, Write, Edit` (không `Glob`: không tự quét, chỉ làm trên danh sách được giao). Phần lặp với agent soạn (luật câu chữ) giữ ngắn và trỏ về cùng nguồn (ADR-0059 mục 2, `forbidden-terms.ts`). Câu hỏi mở 1.
5. **Gọi thế nào?** Gom chạy ở nhiều chỗ: owner tự gọi trước khi merge PR một story, cuối chiến dịch (127 nối vào `/campaign`), sau bugfix (127). Đặt trong `/feature` thì `/campaign`, `/bugfix` phải trỏ sang giữa một skill khác. → Đề xuất **skill nhỏ riêng** `/whats-new` (`.claude/skills/whats-new/SKILL.md`), một lệnh con `gom`; 127 chỉ thêm một dòng "gọi `/whats-new gom`" vào `/campaign`, `/bugfix`. Câu hỏi mở 3.
6. **"Sửa một số lỗi" khi các lỗi rải nhiều tool/đối tượng.** Định dạng bắt mỗi mục một `tool` + một `audience`. Đề xuất tất định: cùng một tool → tool đó, khác tool → `app`; mọi mục sửa lỗi đều `admin` → `admin`, còn lại `everyone`; câu cố định "Sửa một số lỗi." Hệ quả chấp nhận: member không dùng translator có thể thấy dòng "Sửa một số lỗi." (chung, vô hại); member không bao giờ thấy dòng chỉ gồm lỗi admin. Phương án "mỗi tool một dòng sửa lỗi" trái GATE 1 điểm 5. Câu hỏi mở 5.
7. **Đợt có phải gom hết nháp chưa phát hành không?** ADR không bắt. Đề xuất mặc định **gom hết** (đợt = mọi thứ sắp vào `main` mà người dùng chưa được báo); chỉ để lại story khi owner nêu tên. Lý do: nháp sót sẽ hiện ở đợt sau, lệch thời điểm với lần deploy mang thay đổi đó. Câu hỏi mở 4.
8. **Bỏ qua thì có viết câu không?** Đề xuất **có**: đợt bỏ qua vẫn soạn `entries` như đợt phát hành, chỉ khác `publish: false`. Lý do: một đường duy nhất cho agent; owner vẫn thấy trong PR mình đang bỏ qua điều gì; đổi ý thì chỉ sửa `publish` (ADR-0059 Hệ quả: đổi `false` → `true` ở bản sau thì đợt hiện với người chưa xem). Tốn thêm một lần gọi haiku, không đáng kể. Câu hỏi mở 6.
9. **Gom lại trên cùng nhánh.** Đã gom mà nhánh có thêm story trước khi merge → nếu file đợt chưa có trong `origin/main` thì xoá file đợt đó rồi gom lại từ đầu (đợt là của nhánh, chưa ai thấy); không tạo đợt thứ hai cho cùng một PR. Nháp không bao giờ bị sửa. Đợt đã vào `main` thì không sửa nội dung (ADR-0059 Hệ quả: người đã xem không thấy lại), gom phần mới thành đợt mới.
10. **Hai nhánh song song gom cùng một nháp sót** → `main` đỏ ở kiểm chéo sau khi merge nhánh thứ hai (ADR-0059 Hệ quả, A9). Đúng tín hiệu cần; không thêm cơ chế.
11. **124 không tạo đợt thật.** Không có nháp chưa phát hành (Hiện trạng). Kiểm hành vi bằng **thử khô** trên nháp tạm (không commit) — Kế hoạch bước 6. Đợt thật đầu tiên đến ở M1 (story người dùng kế tiếp) hoặc cuối chiến dịch (127).
12. **Không thêm cổng, không agent review bằng model** (GATE 1). Cờ phát hành / bỏ qua là đầu vào của owner (theo lời owner), không phải cổng duyệt; owner duyệt câu chữ trong PR như nháp.
13. **Không e2e.** Không màn hình, route, hành vi người dùng. Không sửa `e2e/specs/**`, không re-lock.

## Quyết định thiết kế (đề xuất của analyst; orchestrator chốt ở GATE 1)

### D-1. Đầu vào gom tất định (context **Có gì mới**, thuần)
Trong `apps/app/src/contexts/whats-new/domain/release-rules.ts`:
- `WHATS_NEW_FIX_LINE_TEXT = "Sửa một số lỗi."` (15 ký tự, qua `entryTextProblems`).
- `mergedFixEntry(entries: readonly WhatsNewEntry[]): WhatsNewEntry | null`: lọc `kind: "fix"`; không có → `null`; có → `{ tool: <tool chung nếu mọi mục sửa lỗi cùng tool, không thì "app">, audience: <"admin" nếu mọi mục sửa lỗi là admin, không thì "everyone">, kind: "fix", text: WHATS_NEW_FIX_LINE_TEXT }`.
- `whatsNewGatherPlan(drafts, batches)` → `{ stories, features, fixLine }`: `stories` = `unreleasedStories(drafts, batches)` (giữ thứ tự nháp); `features` = mọi mục `kind: "feature"` của các story đó, mỗi mục kèm `story`, giữ thứ tự; `fixLine` = `mergedFixEntry` trên mọi mục của các story đó.
- Ngày giờ VN của một thời điểm ISO: dùng lại phép tính của `whatsNewStartDate` (`domain/visibility.ts`); implementer có thể tách hàm `whatsNewDateOf(iso)` dùng chung cho cả hai, không đổi hành vi `whatsNewStartDate`.

### D-2. Bộ đọc + lệnh in đầu vào gom
- `readWhatsNewGatherInput({ repoDir, featuresDir, batchDir, knownTools }, nowIso)` trong `infrastructure/whats-new-files.ts` → `{ date, stories, features, fixLine, existingBatchIds, problems }`: `date` = ngày giờ VN của `nowIso`; `existingBatchIds` = `id` các đợt đọc được (để tránh trùng); `problems` = đúng các dòng của `whatsNewRepoProblems` (repo phải sạch trước khi gom). Không ném, không log.
- Lệnh mỏng `scripts/whats-new/unreleased.ts`, script gốc `"whats-new-unreleased": "tsx scripts/whats-new/unreleased.ts"`: gọi hàm trên với `WHATS_NEW_BATCH_DIR`, `docs/features`, `WHATS_NEW_TOOLS`, giờ máy; in JSON (thụt 2) ra stdout; `problems` khác rỗng → mã thoát 1, rỗng → 0. Chỉ đọc, không ghi file. Đúng L18 (chỉ import context, `tool-catalog`, `node:*`).
- Owner chạy tay được: `pnpm -s whats-new-unreleased` cho biết có gì đang chờ gom.

### D-3. Agent `whats-new-batcher`
- File `.claude/agents/whats-new-batcher.md`. Frontmatter (một dòng mỗi khoá): `name: whats-new-batcher`; `description`: gom các mục "Có gì mới" chưa phát hành (đầu vào do orchestrator đưa) thành một file Đợt phát hành ~2–4 điểm theo góc người dùng; dùng trong skill `/whats-new gom`; không đọc spec, diff, code, git; `model: haiku`; `tools: Read, Write, Edit` (không `Glob`, `Grep`, `Bash`, web, MCP).
- **Đầu vào** (orchestrator dán vào lời giao, lấy từ JSON của D-2): `id`, `date`, `publish` (`true`/`false`), `stories` (danh sách), `features` (mục tính năng kèm số story), `fixLine` (hoặc không có), chế độ `gom` (mặc định) hoặc `gom lại` (kèm dòng lỗi `<file>: <trường>: <vấn đề>`).
- **Được đọc:** ADR-0059 mục "2. Định dạng JSON" (`docs/architecture/adr/0059-whats-new-format.md`) và danh sách từ cấm `apps/app/src/contexts/whats-new/domain/forbidden-terms.ts`, đọc lại mỗi lần chạy. **Không đọc:** spec, nháp (đầu vào đã có các mục), code khác, diff, git, đợt khác.
- **Luật gom:**
  - `stories` của file = đúng danh sách được giao (không thêm, không bớt, không đổi thứ tự).
  - Điểm tính năng: viết lại các mục `features` thành **2–4 điểm** (ít hơn khi chỉ có 1 điều đáng kể; tối đa 4, trừ khi các mục thuộc hơn 4 nhóm `(tool, audience)` khác nhau thì mỗi nhóm một điểm, tối đa 5). Chỉ gộp các mục **cùng `tool` và cùng `audience`**; mỗi điểm giữ `tool`, `audience` của nhóm, `kind: "feature"`. Nhiều story cùng đổi một chỗ → tả trạng thái cuối, không tả bước trung gian. Không thêm điều không có trong các mục; điều nhỏ có thể gộp vào câu chung của nhóm; story nào không còn được nhắc riêng thì ghi vào phần trả về.
  - Dòng sửa lỗi: có `fixLine` → chép **nguyên văn** làm mục cuối; không tự viết mục `fix` nào khác.
  - `text` theo cùng luật câu của Mục (ADR-0059 mục 2, từ cấm; ngôi "bạn", "giờ bạn làm được gì, ở đâu", nhãn UI trong ngoặc kép, không số story/tên file/backtick/`<`/`>`).
  - Thứ tự `entries`: điểm tính năng theo thứ tự xuất hiện đầu tiên của nhóm trong `features`, dòng sửa lỗi cuối. Tổng ≤ 6.
  - `publish` đúng giá trị được giao; bỏ qua vẫn soạn `entries` như phát hành (D-4).
  - Đợt chỉ có `fixLine` (không mục tính năng) → `entries` = `[fixLine]`.
- **Ghi file:** `apps/app/whats-new/<id>.json` (tạo thư mục nếu chưa có), JSON `{ "id", "date", "publish", "stories", "entries" }`, UTF-8, thụt 2, xuống dòng cuối. Chế độ `gom`: file đã có → không ghi đè, báo lại. `gom lại`: ghi đè đúng file đó. **Không** tạo, sửa, xoá file nào khác (không nháp, không đợt khác).
- **Dừng, không đoán:** thiếu `id`/`date`/`publish`/`stories`, hoặc `stories` rỗng → không ghi, báo lý do.
- **Trả về:** đường dẫn file, nội dung đã ghi, mỗi điểm một dòng căn cứ (gộp từ mục của story nào), story không được nhắc riêng, chỗ phân vân.

### D-4. Skill `/whats-new` (`.claude/skills/whats-new/SKILL.md`)
- Frontmatter `name: whats-new`, `description`: gom Mục nháp chưa phát hành thành một Đợt phát hành khi chuẩn bị merge hoặc xong chiến dịch; dùng khi user gõ `/whats-new gom [phát hành|bỏ qua] [slug]`.
- **Lệnh `gom`** (orchestrator = session chính):
  1. **Cờ:** lấy `phát hành` / `bỏ qua` từ lời owner. Thiếu → hỏi owner một câu (gợi ý "phát hành"); trong chiến dịch có quyền uỷ, orchestrator tự quyết và ghi vào "Cần user xác nhận" (127 nối phần chiến dịch; 124 chỉ ghi quy tắc).
  2. Chạy `pnpm -s whats-new-unreleased`. Mã thoát 1 → dừng, báo các dòng `problems` (sửa repo trước, không gom). `stories` rỗng → báo "không có nháp chưa phát hành", không tạo đợt, dừng.
  3. Owner nêu story cần để lại → bỏ chúng khỏi `stories` và bỏ mục của chúng khỏi `features`, tính lại dòng sửa lỗi theo luật D-1 (orchestrator làm tay, ghi lý do).
  4. **id:** `<date>-<slug>`; `slug` theo lời owner, không có thì tên chiến dịch hoặc chủ đề chính của PR, kebab-case chữ thường/số, `id` ≤ 60 ký tự; trùng `existingBatchIds` → thêm `-2`, `-3`.
  5. **Gom lại trên cùng nhánh:** nhánh đã có một file đợt chưa có trong `origin/main` → `git rm` file đó rồi làm lại từ bước 2 (giữ `id` cũ nếu muốn); không tạo đợt thứ hai cho cùng PR. Đợt đã vào `main` → không sửa, gom phần mới thành đợt mới.
  6. Giao agent `whats-new-batcher` đầu vào D-3 (chế độ `gom`).
  7. **Kiểm:** chạy lại `pnpm -s whats-new-unreleased`: phải thoát 0 và `stories` rỗng (trừ story owner để lại). `git status` chỉ có một file mới/đổi dưới `apps/app/whats-new/`. Có mục `fix` → đúng một mục và bằng `fixLine`. Đỏ → gửi dòng lỗi cho agent (`gom lại`), tối đa 2 vòng; vẫn đỏ → orchestrator tự sửa câu chữ giữ ý (không viết được câu hợp lệ cho một điểm thì bỏ điểm đó, giữ ≥ 1 mục khi phát hành), ghi lại.
  8. Commit `docs(whats-new): batch <id>`. Mục "Có gì mới" của mô tả PR thêm dòng `Đợt <id> (phát hành | bỏ qua): <số điểm> điểm, story <danh sách>` và các câu của đợt; owner sửa câu chữ bằng cách sửa file đợt trong PR.
  9. Không là cổng: không dừng chờ duyệt câu chữ, không agent nào chấm đợt.
- **Dự phòng:** agent `whats-new-batcher` chưa đăng ký trong phiên → subagent `general-purpose` đọc `.claude/agents/whats-new-batcher.md` và làm đúng theo đó (haiku nếu công cụ cho chọn); không có subagent → orchestrator tự gom theo file agent. Skill chưa gọi được theo tên → orchestrator đọc `.claude/skills/whats-new/SKILL.md` và làm theo. Ghi cách đã dùng vào báo cáo / mô tả PR.
- Không sửa `.claude/skills/feature/SKILL.md`, `.claude/skills/bugfix/SKILL.md`, `.claude/skills/campaign/SKILL.md` (127 nối vào hai skill sau).

### D-5. Điều hướng
- `CLAUDE.md` gốc: **một dòng mới** trong mục Workflow (không sửa dòng `/feature`), ≤ 200 ký tự, vd. "- Trước merge PR có story người dùng thấy (hoặc xong chiến dịch): gom Mục nháp thành Đợt phát hành bằng `/whats-new gom` (`.claude/skills/whats-new/SKILL.md`)." Câu hỏi mở 8.
- `docs/features/README.md`: một dòng "Đợt phát hành do agent `whats-new-batcher` gom qua `/whats-new gom` (124)".
- `docs/domain/bounded-contexts/whats-new.md`: dòng "Ai gom Đợt phát hành" + hai hàm mới trong mục Code (implementer, sau khi file có thật để `doc-paths` không đỏ).
- ADR-0059: đoạn "Ghi nhận khi triển khai (124)": dòng sửa lỗi gộp tất định, `date` = ngày giờ VN lúc gom, gom hết nháp chưa phát hành mặc định, đợt bỏ qua vẫn có `entries`. Không đổi định dạng mục 2.

### D-6. Kiểm nối dây (mở rộng `scripts/whats-new/draft-agent-wiring.test.ts`)
Cùng file với 123 để dùng lại `frontmatter`/`section` (L18 cấm import giữa các file trong `scripts/whats-new/`). Thêm hai `describe` (khoảng 6–8 assert):
- agent `.claude/agents/whats-new-batcher.md`: `name`, `model: haiku`, `description` không rỗng; tools ⊆ {`Read`, `Write`, `Edit`}, có `Read`, `Write`; không `Glob`, `Grep`, `Bash`, `WebSearch`, `WebFetch`, `mcp__*`; nhắc `docs/architecture/adr/0059-whats-new-format.md`, `apps/app/src/contexts/whats-new/domain/forbidden-terms.ts`, `apps/app/whats-new`.
- skill `.claude/skills/whats-new/SKILL.md`: `name: whats-new`; nhắc `whats-new-batcher`, `pnpm -s whats-new-unreleased`, `phát hành`, `bỏ qua`, `docs(whats-new): batch`, `general-purpose`; không chứa chữ `GATE`.
- `package.json` gốc có script `whats-new-unreleased` = `tsx scripts/whats-new/unreleased.ts`.
- Thông báo khi đỏ: `<file tương đối gốc repo>: <điều thiếu>` như 123.

## Acceptance criteria
Không UI, không e2e mới. Logic tất định khoá bằng unit test (Vitest, `pnpm test`); cấu trúc agent/skill khoá bằng test nối dây; hành vi viết câu của haiku khoá bằng reviewer + thử khô (không kiểm bằng máy được).

```gherkin
Scenario: AC-1 Đầu vào gom liệt kê đúng story chưa phát hành
  Given thư mục story tạm có nháp có ghi chú 201 (1 mục feature translator/everyone), 202 (1 feature app/admin, 1 fix translator/everyone), 203 noNote, 204 có ghi chú
  And thư mục đợt tạm có đợt "2026-12-20-a" (publish false) gom story 204
  When gọi readWhatsNewGatherInput với các thư mục đó và nowIso "2026-12-22T03:00:00Z"
  Then stories = ["201", "202"] (203 noNote, 204 đã thuộc đợt bỏ qua)
  And features = mục feature của 201 rồi 202, mỗi mục kèm story, đúng thứ tự
  And existingBatchIds = ["2026-12-20-a"] và problems = []

Scenario: AC-2 Dòng sửa lỗi gộp tất định
  Given các mục sửa lỗi của story chưa phát hành
  Then không có mục fix nào → fixLine = null
  And mọi mục fix cùng tool "translator" → fixLine.tool = "translator"; khác tool → "app"
  And mọi mục fix audience "admin" → fixLine.audience = "admin"; lẫn "everyone" → "everyone"
  And fixLine.kind = "fix", fixLine.text = "Sửa một số lỗi." và text qua entryTextProblems
  And mục fix của story đã thuộc đợt (kể cả bỏ qua) không tính

Scenario: AC-3 Ngày của đợt là ngày giờ VN lúc gom
  When nowIso = "2026-12-29T18:00:00Z"
  Then date = "2026-12-30"
  When nowIso = "2026-12-29T16:59:59Z"
  Then date = "2026-12-29"
  And whatsNewStartDate giữ nguyên kết quả cũ (test 125 xanh)

Scenario: AC-4 Repo không sạch thì không gom
  Given repo có một nháp sai định dạng hoặc vấn đề chéo
  Then readWhatsNewGatherInput trả problems bằng đúng các dòng của whatsNewRepoProblems
  And (đọc) lệnh pnpm -s whats-new-unreleased in JSON và thoát mã 1; problems rỗng thì thoát 0
  And skill /whats-new dừng ở bước 2, báo các dòng problems, không gọi agent

Scenario: AC-5 Không có gì để gom
  Given mọi nháp đều noNote hoặc đã thuộc một đợt
  Then stories = [], features = [], fixLine = null
  And (đọc) skill báo "không có nháp chưa phát hành" và không tạo file đợt
  And (thật, hôm nay) chạy pnpm -s whats-new-unreleased trên repo cho stories [] và thoát 0

Scenario: AC-6 Lệnh in đầu vào gom đúng luật kiến trúc
  Then package.json gốc có script "whats-new-unreleased" = "tsx scripts/whats-new/unreleased.ts" và file tồn tại
  And scripts/whats-new/unreleased.ts chỉ import node:*, code của contexts/whats-new và server/tool-catalog.ts (L18 xanh)
  And lệnh chỉ đọc, không ghi file

Scenario: AC-7 Agent gom tồn tại, model haiku, không tự quét repo
  Given .claude/agents/whats-new-batcher.md
  Then frontmatter có name "whats-new-batcher", model "haiku", description không rỗng
  And tools là tập con của {Read, Write, Edit}, có Read và Write; không Glob, Grep, Bash, WebSearch, WebFetch, mcp__*
  And có nhắc "docs/architecture/adr/0059-whats-new-format.md", "apps/app/src/contexts/whats-new/domain/forbidden-terms.ts" và "apps/app/whats-new"
  And (đọc) agent không đọc spec, nháp, diff, git, đợt khác; chỉ làm trên đầu vào được giao

Scenario: AC-8 Agent viết đợt ~2–4 điểm, giữ tool + đối tượng
  Given đầu vào id, date, publish, stories, features, fixLine
  When agent gom ở chế độ "gom"
  Then ghi apps/app/whats-new/<id>.json đúng { id, date, publish, stories, entries }, stories đúng danh sách được giao
  And 1–4 điểm tính năng (tối đa 5 khi có hơn 4 nhóm (tool, audience)), chỉ gộp mục cùng tool và cùng audience
  And có fixLine thì đúng một mục fix, chép nguyên văn, đứng cuối; tổng entries ≤ 6
  And câu theo luật Mục (góc người dùng, không từ cấm), không thêm điều không có trong features
  And file qua scripts/whats-new/whats-new-files.test.ts
  And không file nào khác đổi (không nháp, không đợt khác)

Scenario: AC-9 Cờ phát hành / bỏ qua theo lời owner
  When owner nói "phát hành"
  Then publish = true
  When owner nói "bỏ qua"
  Then publish = false và entries vẫn được soạn như khi phát hành
  And sau đó readWhatsNewGatherInput không còn liệt kê các story đó (bỏ qua cũng là đã gom)
  When owner không nói
  Then (đọc) skill hỏi owner một câu trước khi gom (trong chiến dịch có quyền uỷ: orchestrator tự quyết, ghi "Cần user xác nhận")

Scenario: AC-10 Agent không đoán, không ghi đè
  When đầu vào thiếu id, date, publish hoặc stories rỗng
  Then agent không ghi file và báo lý do
  When file đợt đã có và chế độ là "gom"
  Then agent không ghi đè, báo lại
  When chế độ là "gom lại" kèm dòng lỗi
  Then agent ghi đè đúng file đó, sửa đúng chỗ lỗi

Scenario: AC-11 Skill /whats-new gom đủ các bước, không thêm cổng
  Given .claude/skills/whats-new/SKILL.md
  Then frontmatter name "whats-new"
  And nhắc "whats-new-batcher", "pnpm -s whats-new-unreleased", "phát hành", "bỏ qua", commit "docs(whats-new): batch", dự phòng "general-purpose"
  And không chứa chữ "GATE"
  And (đọc) thứ tự: cờ → chạy lệnh → dừng nếu problems / không có gì → để lại story theo lời owner → chọn id (tránh trùng) → gom lại trên cùng nhánh → gọi agent → chạy lại lệnh (stories rỗng, thoát 0) + git status chỉ một file đợt → tối đa 2 vòng sửa → commit → dòng trong mục "Có gì mới" của PR

Scenario: AC-12 Không làm việc của 127, không đổi định dạng
  Then .claude/skills/feature/SKILL.md, .claude/skills/bugfix/SKILL.md, .claude/skills/campaign/SKILL.md không đổi trong các commit của 124
  And schema đợt/nháp (whats-new-schema.ts) và các hàm luật có sẵn không đổi hành vi (test 122, 125 xanh không sửa)

Scenario: AC-13 Điều hướng
  Then CLAUDE.md gốc có thêm đúng một dòng trỏ tới "/whats-new gom" và ".claude/skills/whats-new/SKILL.md", dòng /feature không đổi
  And doc-paths xanh (≤ 100 dòng, ≤ 8000 ký tự, mỗi dòng ≤ 400)
  And docs/features/README.md và docs/domain/bounded-contexts/whats-new.md nhắc agent gom và hai hàm mới

Scenario: AC-14 Thử khô (không commit)
  Given nháp tạm cho ba story có spec thật (một translator có UI, một platform có phần admin, một bugfix người dùng thấy được)
  When chạy /whats-new gom phát hành theo skill
  Then đợt tạm qua test 122, lệnh chạy lại cho stories rỗng, các câu được ghi vào Workflow log
  And nháp tạm và file đợt tạm bị xoá, git status sạch trước khi commit bước kế

Scenario: AC-15 Story 124 có nháp "không có note"
  Then docs/features/124-whats-new-batch/whats-new.json tồn tại, dạng noNote, qua test 122 (do bước 6b sinh)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit (thư mục tạm) | `apps/app/src/contexts/whats-new/infrastructure/whats-new-files.test.ts` (thêm ca) |
| AC-2 | unit | `apps/app/src/contexts/whats-new/domain/release-rules.test.ts` (thêm ca) |
| AC-3 | unit | `apps/app/src/contexts/whats-new/domain/visibility.test.ts` hoặc test của hàm ngày tách ra + `whats-new-files.test.ts` |
| AC-4 | unit (`problems`) + reviewer (mã thoát, bước skill) | `apps/app/src/contexts/whats-new/infrastructure/whats-new-files.test.ts` |
| AC-5 | unit + chạy thật lệnh trên repo (implementer, ghi Workflow log) + reviewer | như trên |
| AC-6 | `apps/app/src/architecture.test.ts` có sẵn (L18, script `tsx` trỏ file có thật) + test nối dây (key `package.json`) | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-7 | unit (nối dây) + reviewer (phần "(đọc)") | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-8 | `scripts/whats-new/whats-new-files.test.ts` có sẵn (định dạng, kiểm chéo) + reviewer + thử khô (AC-14) | – |
| AC-9 | unit (đợt bỏ qua tính là đã gom: AC-1) + reviewer + thử khô | – |
| AC-10 | reviewer (đọc file agent) | – |
| AC-11 | unit (nối dây: chuỗi chủ chốt, không "GATE") + reviewer | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-12 | reviewer (`git diff` các skill) + test 122/125 có sẵn | – |
| AC-13 | `scripts/docs/doc-paths.test.ts` có sẵn + reviewer | – |
| AC-14 | implementer ghi Workflow log + reviewer | – |
| AC-15 | `scripts/whats-new/whats-new-files.test.ts` có sẵn + orchestrator ở bước 6b | – |

**E2E:** không cần. `e2e/specs/**` không đổi, không chạy `pnpm e2e:lock`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, analyst thêm dạng đề xuất 124): **Gom Đợt phát hành** (việc tạo một file đợt từ mọi nháp chưa phát hành; đầu vào tất định `whatsNewGatherPlan` / `readWhatsNewGatherInput`, câu chữ do agent gom), **Dòng sửa lỗi gộp** (`mergedFixEntry`, `WHATS_NEW_FIX_LINE_TEXT`). Tên agent `whats-new-batcher`, skill `/whats-new` là tooling, không vào bảng thuật ngữ.
- Aggregate / invariant / event / port: không đổi. Định dạng nháp/đợt, schema, server không đổi. Thêm hai hàm thuần + một hằng ở `domain/release-rules.ts`, một hàm đọc ở `infrastructure/whats-new-files.ts`.
- ADR: không ADR mới; ADR-0059 thêm "Ghi nhận khi triển khai (124)" (implementer, D-5).
- Docs domain: `docs/domain/bounded-contexts/whats-new.md` (implementer, sau khi code có thật).

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Bước gom ở cuối `/campaign`, bước nháp trong `/bugfix` (127). 124 không sửa ba skill có sẵn.
- Kiểm G4 (128); kiểm máy "đợt tối đa một mục `fix`" hay "2–4 điểm" (Câu hỏi mở 7).
- "Xem trước đợt sẽ hiện" trong CLI deploy (epic giai đoạn 2).
- Server, modal, báo bản mới (125, 126, 129). Đổi định dạng ADR-0059 mục 2.
- Tạo đợt thật (không có nháp chưa phát hành); soạn nháp bù cho story khác.
- Gộp "soạn nháp bù" của 123 vào skill `/whats-new` (có thể làm sau, không ở 124).
- Agent hay model chấm câu chữ đợt (GATE 1).

## Câu hỏi mở
Chiến dịch release-notes uỷ quyền toàn bộ cho orchestrator; mỗi câu có **khuyến nghị** để chấp nhận. Không câu nào chặn.
- [x] 1. (Epic Câu hỏi còn mở 5) Agent gom riêng `whats-new-batcher` (haiku, `Read, Write, Edit`) thay vì thêm chế độ gom vào `whats-new-writer`? **Khuyến nghị: agent riêng** (bộ luật nhỏ hơn cho haiku, danh sách "được đọc" khác hẳn: gom không đọc spec; tools hẹp hơn, không `Glob`; test nối dây khoá riêng). Cái giá: luật câu chữ nhắc ở hai file, cả hai trỏ cùng nguồn ADR-0059 + `forbidden-terms.ts`.
- [x] 2. Phần tất định (story nào, ngày, dòng sửa lỗi) làm bằng code (D-1, D-2: hai hàm thuần + một hàm đọc + lệnh `pnpm -s whats-new-unreleased`) hay để orchestrator/agent tự quét `docs/features/*/whats-new.json` và `apps/app/whats-new/*.json`? **Khuyến nghị: code** (test toàn repo không bắt gom sót; haiku không có `Bash`, quét nhiều file dễ sót; lệnh chạy lại sau khi gom là phép kiểm tất định "không còn gì chưa phát hành"; owner tự chạy được). Phương án không code rẻ hơn khoảng 1–2 giờ, chấp nhận sót (nháp sót hiện ở đợt sau).
- [x] 3. Gọi gom bằng skill nhỏ riêng `/whats-new gom [phát hành|bỏ qua] [slug]` thay vì một mục trong `/feature` bước 7? **Khuyến nghị: skill riêng** (gom chạy ở cuối PR story, cuối chiến dịch, sau bugfix; 127 chỉ thêm một dòng gọi skill vào `/campaign`, `/bugfix`).
- [x] 4. Mặc định gom **hết** nháp chưa phát hành; chỉ để lại story khi owner nêu tên? **Khuyến nghị: nhận.**
- [x] 5. Dòng sửa lỗi gộp: câu cố định "Sửa một số lỗi.", `tool` = tool chung nếu mọi lỗi cùng tool, không thì `app`; `audience` = `admin` nếu mọi lỗi là admin, không thì `everyone`; dựng bằng code, agent chép nguyên văn? **Khuyến nghị: nhận.** Cái giá: member có thể thấy "Sửa một số lỗi." cho lỗi ở tool khác (câu chung, vô hại). Có một lỗi duy nhất vẫn dùng câu này (giữ một kiểu, không lộ chi tiết).
- [x] 6. Đợt bỏ qua vẫn soạn `entries` (chỉ khác `publish: false`)? **Khuyến nghị: nhận** (một đường cho agent, owner thấy mình bỏ qua gì, đổi ý chỉ sửa cờ). Phương án khác: `entries: []`, không gọi agent (rẻ hơn một lần gọi haiku; muốn phát hành lại phải gom lại đợt đó).
- [x] 7. Không thêm kiểm máy "đợt tối đa một mục `fix`" / "2–4 điểm" vào schema hay test toàn repo? **Khuyến nghị: không thêm** ở 124 (đó là luật soạn, không phải luật định dạng; thêm vào schema làm server bỏ đợt owner đã sửa tay; skill bước 7 kiểm tay "đúng một mục fix = fixLine"). Xem lại nếu đợt thật lệch.
- [x] 8. Thêm một dòng mới ở `CLAUDE.md` gốc cho `/whats-new gom` (không sửa dòng `/feature`)? **Khuyến nghị: thêm** (owner gọi tay trước merge nên cần thấy; còn ~428 ký tự trong trần 8000). Phương án khác: chỉ ghi ở `docs/features/README.md` (127 sẽ nối vào `/campaign`, `/bugfix`).
- [x] 9. `date` = ngày giờ VN lúc gom (cùng quy ước mốc 125), `id` = `<date>-<slug>`, slug theo lời owner / tên chiến dịch / chủ đề PR, trùng thì `-2`? **Khuyến nghị: nhận.** Cái giá đã chấp nhận ở epic: tài khoản tạo giữa ngày gom và ngày deploy lỡ đợt đó.
- [x] 10. Gom lại trên cùng nhánh = xoá file đợt chưa có trong `origin/main` rồi gom từ đầu (không tạo đợt thứ hai cho một PR); đợt đã vào `main` thì không sửa? **Khuyến nghị: nhận.**
- [x] 11. Mở rộng test nối dây của 123 (`scripts/whats-new/draft-agent-wiring.test.ts`) thay vì file mới? **Khuyến nghị: mở rộng cùng file** (L18 không cho import helper giữa các file trong `scripts/whats-new/`; tên file hơi hẹp, chấp nhận; không đổi tên để tránh churn).
- [x] 12. Thử khô trên nháp tạm của ba spec thật (vd. `docs/features/111-inbox-pin/spec.md`, `docs/features/114-shared-app-key/spec.md`, `docs/features/084-bell-panel-clipped/spec.md` bugfix), không commit? **Khuyến nghị: có** (giảm A3 trước đợt thật; ghi câu ra vào Workflow log).

## Rủi ro
- **A3 — chất lượng gom của haiku:** gộp sai nhóm, tả bước trung gian, bỏ mất điều quan trọng. Giảm: chỉ gộp cùng `(tool, audience)` (luật rõ), agent báo story không được nhắc riêng, owner duyệt trong PR, thử khô.
- **Phần tất định đặt trong context nền tảng:** hai hàm chỉ tooling dùng nằm cạnh luật server dùng. Chấp nhận: cùng tiền lệ `readWhatsNewDrafts` / `whatsNewRepoProblems` (122: "chỉ tooling/test dùng; server không đọc nháp"); không import gì mới.
- **Agent/skill mới chưa gọi được theo tên trong phiên đang chạy:** dự phòng D-4 (như 123); model lần đó có thể không phải haiku (tốn hơn, không sai).
- **`Write` tạo thư mục `apps/app/whats-new/` lần đầu:** Cần kiểm chứng ở thử khô (Claude Code `Write` thường tự tạo thư mục cha); không được thì orchestrator `mkdir` trước khi giao agent (ghi vào skill).
- **Đợt thật đầu tiên chỉ có ở M1:** thử khô là bằng chứng duy nhất trước đó.
- **Lệnh `scripts/whats-new/unreleased.ts` không được typecheck** (`scripts/**` ngoài `tsc`): giữ lệnh mỏng (logic ở context, có test); chạy thật một lần ở bước 3 kế hoạch.
- **Hai nhánh gom cùng nháp sót:** `main` đỏ ở kiểm chéo sau merge thứ hai (ADR-0059 Hệ quả), sửa bằng PR.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit; `pnpm test` xanh sau mỗi bước trừ test đỏ có chủ ý khi TDD. Commit: `feat(whats-new): … (124)`, `test(whats-new): … (124)`, `chore(tooling): … (124)`, `docs(124): …`.)
1. **Domain (AC-2, AC-3):** `WHATS_NEW_FIX_LINE_TEXT`, `mergedFixEntry`, `whatsNewGatherPlan` ở `domain/release-rules.ts`; hàm ngày giờ VN dùng chung với `whatsNewStartDate` (không đổi hành vi). Test trước: các ca AC-2 (không fix, cùng tool, khác tool, toàn admin, lẫn đối tượng, fix của story đã gom không tính, câu qua `entryTextProblems`), AC-3 (biên 17:00Z).
2. **Bộ đọc (AC-1, AC-4, AC-5):** `readWhatsNewGatherInput` ở `infrastructure/whats-new-files.ts` + test thư mục tạm (mẫu test `whatsNewRepoProblems` có sẵn).
3. **Lệnh (AC-6):** `scripts/whats-new/unreleased.ts` + script `whats-new-unreleased` trong `package.json` gốc. Chạy `pnpm -s whats-new-unreleased` trên repo: mong `stories: []`, thoát 0; ghi kết quả vào Workflow log. `pnpm test apps/app/src/architecture.test.ts` xanh (L18, script `tsx`).
4. **Test nối dây đỏ (AC-6, AC-7, AC-11):** thêm hai `describe` + assert `package.json` vào `scripts/whats-new/draft-agent-wiring.test.ts` (D-6). Đỏ vì thiếu agent, skill.
5. **Agent + skill + điều hướng (AC-7..AC-11, AC-13):** `.claude/agents/whats-new-batcher.md` (D-3), `.claude/skills/whats-new/SKILL.md` (D-4), một dòng `CLAUDE.md` (D-5), `docs/features/README.md`, `docs/domain/bounded-contexts/whats-new.md`, ADR-0059 "Ghi nhận khi triển khai (124)". Mọi đường dẫn literal phải tồn tại (`doc-paths`). Test nối dây xanh; `pnpm test` xanh.
6. **Thử khô (AC-14, Câu hỏi mở 12; không commit):** viết nháp tạm `whats-new.json` cho ba story (mỗi nháp theo luật 122; story bugfix dùng `kind: "fix"`), chạy `/whats-new gom phát hành dry-run` theo skill (agent theo tên, không được thì dự phòng), chạy lại lệnh và `pnpm test scripts/whats-new/whats-new-files.test.ts`; ghi đợt ra, số vòng sửa, chỉnh lời dặn agent (nếu có) và kết quả "Cần kiểm chứng" (`Write` tạo thư mục, gọi theo tên) vào Workflow log; xoá ba nháp tạm và file đợt tạm (cả thư mục `apps/app/whats-new/` nếu nó chỉ có file đó), `git status` sạch.
7. **(Orchestrator, bước 6b của chính 124 — AC-15):** `whats-new-writer` → `noNote`; test 122 xanh; commit `docs(124): whats-new draft`. Roadmap ✅, "Cần user xác nhận" của chiến dịch: câu 1, 2, 3, 5, 6, 8 (do orchestrator).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec draft, 15 AC (không UI, không e2e; logic tất định khoá bằng unit trong context, cấu trúc agent/skill bằng mở rộng test nối dây 123, hành vi gom của haiku bằng reviewer + thử khô), 12 câu hỏi mở kèm khuyến nghị (không câu nào chặn). Thuật ngữ đề xuất (124) vào `ubiquitous-language.md`; không ADR mới (ADR-0059 thêm "Ghi nhận (124)" ở bước implement) |
| GATE 1 | 2026-12-22 | orchestrator duyệt theo quyền uỷ toàn bộ của campaign release-notes: nhận cả 12 khuyến nghị ở "Câu hỏi mở" (agent gom riêng `whats-new-batcher`, phần tất định bằng code + lệnh `pnpm -s whats-new-unreleased`, skill riêng `/whats-new gom`); không e2e nên bỏ bước 2, 3 |
| 4 Implement | 2026-12-22 | implementer (bước 1–6 của kế hoạch, TDD): `f6094634` domain (`whatsNewGatherPlan`, `mergedFixEntry`, `WHATS_NEW_FIX_LINE_TEXT`, `whatsNewDateOf` tách từ `whatsNewStartDate`, không đổi hành vi), `fb9ecf03` bộ đọc `readWhatsNewGatherInput` (`problems` dùng chung đường dựng dòng với `whatsNewRepoProblems`, đọc file một lần), `fe419bba` lệnh `pnpm -s whats-new-unreleased`, `5c015219` test nối dây đỏ, `099427a2` agent `whats-new-batcher` + skill `/whats-new` + điều hướng (CLAUDE.md một dòng 160 ký tự, `apps/app/src/CLAUDE.md`, bounded context, ubiquitous-language bỏ "đề xuất", ADR-0059 "Ghi nhận khi triển khai (124)"). Chạy thật lệnh trên repo (bước 3): `stories: []`, `problems: []`, thoát 0; thử làm hỏng tạm nháp 125 → thoát 1 kèm dòng lỗi (đã khôi phục). `pnpm typecheck` xanh; `pnpm test` 516 file, 7607 pass, 1 skip. Thử khô (bước 6, không commit): nháp tạm 111 (2 mục translator/everyone), 114 (2 mục app/everyone + 1 app/admin), 084 (1 fix app/everyone) → lệnh cho `stories` 084, 111, 114, 5 mục tính năng, `fixLine` app/everyone; gom ra đợt `2026-12-22-whats-new-dry-run` (phát hành) 4 mục: (translator, everyone) "Giờ bạn ghim được issue bằng nút "Ghim" trên mỗi dòng Inbox; issue đã ghim nằm trong khối "Đã ghim" trên cùng và tự được bật Quan tâm."; (app, everyone) "Giờ bạn dùng được các tính năng AI ngay bằng key chung của app khi chưa có key riêng; trang "Key AI" cho biết bạn đang dùng key nào."; (app, admin) "Ở "Cài đặt AI", bạn thấy key của app đang là key chung cho người chưa có key riêng."; (app, everyone, fix) "Sửa một số lỗi.". 1 vòng, không chỉnh lời dặn agent; chạy lại lệnh: `stories: []`, thoát 0; `pnpm test scripts/whats-new/whats-new-files.test.ts` xanh; đổi cờ thành bỏ qua → vẫn `stories: []`, test xanh. **Cách gọi:** phiên implementer không có công cụ tạo subagent (không gọi được `whats-new-batcher` theo tên lẫn `general-purpose`) → dùng dự phòng cuối của skill: implementer tự gom theo `.claude/agents/whats-new-batcher.md` (chỉ đọc ADR-0059 mục 2 + `forbidden-terms.ts` + JSON đầu vào), nên thử khô **chưa** đo được chất lượng của haiku (A3 còn mở tới đợt thật). "Cần kiểm chứng" `Write` tạo thư mục: chưa kiểm được (thư mục tạo bằng shell); skill/agent giữ dặn "tạo thư mục nếu chưa có". Đã xoá ba nháp tạm và thư mục đợt tạm, `git status` sạch |
| 5 Verify | 2026-12-22 | orchestrator tại máy: `pnpm typecheck` xanh, `pnpm test` 516 file / 7607 qua / 1 skip, `pnpm e2e:lock:check` OK (76 file), `pnpm -s whats-new-unreleased` → `stories: []`, thoát 0. E2E thật chạy ở CI (máy không có trình duyệt Playwright; story không đổi `e2e/`) |
| 6 Review | 2026-12-22 | reviewer (subagent general-purpose đọc `.claude/agents/reviewer.md`): APPROVE, không must-fix. Đã sửa (`3135608f`): should-fix bước 5 của skill dùng `--diff-filter=A`, bước 7 chấp nhận dòng xoá của đợt đã `git rm`; nit agent dừng khi quá 5 nhóm; nit skill `mkdir -p apps/app/whats-new` trước khi giao agent. Nit còn lại: thử khô chưa đo chất lượng haiku (A3) → theo dõi ở đợt thật (M1) |
| 6b Có gì mới | 2026-12-22 | không có note. Gọi bằng dự phòng: `whats-new-writer` chưa đăng ký theo tên trong phiên → subagent general-purpose đọc file agent, chế độ `soạn` (công cụ không cho chọn haiku). `whats-new-files.test.ts` xanh tại máy |
| 7 PR | 2026-12-22 | roadmap ✅; chung PR #40 (chiến dịch release-notes), thêm dòng 124 vào mô tả PR |
