# 128 — Kiểm G4 trong `pnpm verify`: mọi story ✅ có Mục nháp hoặc "không có note"

- Trạng thái: done
- Tool: platform (tooling dùng chung mọi tool; kiểm nội dung repo của context **Có gì mới**, định dạng ADR-0059)
- Context: **Có gì mới** (`contexts/whats-new`: thêm hàm thuần ở `domain/`, bộ đọc ở `infrastructure/`; không đổi `application/`, server, route, harness, migration) + `scripts/whats-new/` (test toàn repo) + tooling (`.claude/skills/feature/SKILL.md` mục nháp bù, một dòng `.claude/skills/whats-new/SKILL.md` bước 5) + nháp bù cho story 143
- Cần UI: không

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): mục 3 (G4: *mọi story ✅ kể từ khi epic chạy đều có Mục nháp, hoặc ghi rõ "không có note" (lý do); kiểm tự động trong `pnpm verify` (kiểu `scripts/docs`)*), Nhật ký quyết định dòng 2026-12-22 (đổi số 113–120 → 122–129; *số story không theo thứ tự thời gian, analyst 128 chốt lại mốc*), mục 10 dòng 128 (cỡ S, phụ thuộc 122, 127), M2 (*`pnpm verify` đỏ nếu một story ✅ từ 122 trở đi thiếu nháp*). `docs/product/roadmap.md` dòng 128. ADR-0059 mục 3, 6 (*thiếu nháp cho story ✅ (G4) là việc của 128*). Spec 122, 123, 124, 127. Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1).

## User story
Là owner (người deploy, duyệt PR), tôi muốn `pnpm verify` đỏ khi một story đã ✅ mà thư mục spec của nó chưa có Mục nháp "Có gì mới" (có ghi chú hoặc "không có note" kèm lý do), với thông báo nêu đúng số các story thiếu, để không story nào lọt khỏi đợt phát hành chỉ vì quên soạn nháp.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`, HEAD `66b87696`)
- **Đánh dấu ✅:** ô đầu của dòng bảng, dạng `| 143 ✅ |` (số 3 chữ số, có thể thêm một chữ cái: `120a`, `093b`, `003b`). `/feature` bước 7 và `/bugfix` bước 5 đánh dấu ở `docs/product/roadmap.md`. Riêng tool worklog-assistant: story 087–102 chỉ có dòng ✅ ở `docs/product/tools/worklog-assistant/roadmap.md` (không có trong roadmap chung). Vài epic chép lại dòng ✅ của roadmap (`docs/product/epics/platform.md` 028a, 028b, 032; `claude-sdk-migration.md` 073), không có dòng nào chỉ ở epic. `docs/product/tools/prompt-coach/roadmap.md` chưa có ✅. Mọi dòng chứa ✅ trong `docs/product/roadmap.md` đều đúng dạng trên, trừ `| R1 ✅ |` (không phải số story), một câu văn (dòng 58) và hai dòng nhắc chữ "✅" trong nội dung (dòng 322, 340).
- **Tập story ✅** (roadmap chung + roadmap tool, bỏ trùng): 103 số. 96 số < 122; 7 số ≥ 122: 122–127 và 143. **Mọi** story ✅ đều có thư mục `docs/features/<số>-<slug>/` (kể cả bugfix và spike: `/bugfix` cũng viết spec). Không số nào có hai thư mục.
- **Nháp hiện có:** 122–127 (đều `noNote`). **143** (bugfix CI/test, ✅ 2026-12-22, vào nhánh qua lần merge `main` `66b87696`) **không** có `whats-new.json` → bật kiểm G4 là đỏ ngay.
- **Chưa ✅ mà số < 122:** 012, 014, 015, 017, 018, 019, 021, 025, 053 (dòng spike sub-issue chưa ✅; một dòng 053 khác đã ✅), 036–047 (prompt-coach), 085, 086, 118s. Chưa ✅ mà số ≥ 122: 128, 129, 130–142. Số story **không** theo thứ tự thời gian: một story số cũ (vd. 014) có thể ✅ sau khi epic chạy.
- **Bộ đọc có sẵn** (`apps/app/src/contexts/whats-new/infrastructure/whats-new-files.ts`): `readWhatsNewDrafts(featuresDir, knownTools)` quét thư mục khớp `^\d{3}[a-z]?-` (`storyNumberOfDir`), trả `drafts` (hợp lệ, kèm `story`, `file`) và `problems` theo file (`<dir>/whats-new.json`; thư mục không đọc được → `file: "."`); `whatsNewRepoProblems` dựng dòng `<file tương đối gốc repo>: <đường dẫn trường>: <vấn đề>`; `readWhatsNewGatherInput` (124) trả đúng các dòng đó trong `problems` cho `pnpm -s whats-new-unreleased`.
- **Test toàn repo** `scripts/whats-new/whats-new-files.test.ts`: gọi `whatsNewRepoProblems`, mong `[]`; có assert "không pass rỗng". Luật L18 (`apps/app/src/architecture.test.ts`): file trong `scripts/whats-new/` chỉ import `vitest`, `node:*`, code `contexts/whats-new`, `server/tool-catalog.ts`; không chứa `new RegExp(`, `z.`, `FORBIDDEN` → luật (regex đọc roadmap, tập miễn) phải nằm trong context. `domain/` không import `node:*`.
- **`/feature` "Soạn nháp bù"** định nghĩa: *story ✅ trong `docs/product/roadmap.md` có số ≥ 122 mà thư mục spec chưa có `whats-new.json`*. Test nối dây (`scripts/whats-new/draft-agent-wiring.test.ts`) chỉ khoá chuỗi "nháp bù" trong mục Bước 6b.
- **`/whats-new` bước 5** dùng `git diff --name-only --diff-filter=A origin/main -- apps/app/whats-new`. Bản checkout của phiên 127 không có `origin/main` (Workflow log 127, review); bản checkout hiện tại có (`git branch -r`). Test nối dây khoá chuỗi khác của skill, không khoá bước 5. Spec 127 AC-11 (phạm vi 127) là lý do 127 không sửa; không AC nào của 127 cấm sửa sau.

## Phản biện story (analyst)
1. **Không mâu thuẫn, không trùng.** Đúng G4 và dòng 128; 122 để G4 lại cho 128 (ADR-0059 mục 6). Không đổi định dạng, server, modal.
2. **Mốc "số ≥ 122" bỏ sót story số cũ làm sau.** 22 story số < 122 chưa ✅ (mục Hiện trạng); 014, 015, 017… là tính năng người dùng thấy. Nếu một trong số đó ✅ sau hôm nay mà thiếu nháp, kiểm "≥ 122" không bắt, trái chữ G4 "kể từ khi epic chạy". Đúng điều epic dặn analyst chốt lại. → **D-1**: mốc là **tập đóng băng** các story đã ✅ trước khi bật kiểm (96 số, đều < 122), mọi story ✅ khác phải có nháp. Kết quả giống "≥ 122" cho mọi story hiện có, và bắt thêm story số cũ ✅ về sau.
3. **Nguồn ✅.** Chỉ roadmap chung thì sót mẫu roadmap riêng của tool (worklog 087–102 chỉ ✅ ở roadmap tool). → **D-2**: roadmap chung + `docs/product/tools/*/roadmap.md`; không đọc epic.
4. **Story ✅ mà không có thư mục spec:** hôm nay không có trường hợp nào (mọi bugfix, spike đều có spec). → **D-4**: coi là thiếu nháp, dòng lỗi nói rõ "không có thư mục".
5. **143 sẽ đỏ.** → **D-5**: nháp bù "không có note" cho 143 trong story này, theo mục "Soạn nháp bù" của `/feature` (agent `whats-new-writer`, đọc mục `## Lỗi` vì là bugfix).
6. **Có gộp vào `whatsNewRepoProblems` / `pnpm -s whats-new-unreleased` không?** Gộp thì gom (124) bị chặn bởi story thiếu nháp, và phải đổi hợp đồng `WhatsNewRepoDirs` của 122/124. Gom chỉ cần nháp hợp lệ; thiếu nháp đã đỏ ở `pnpm verify`. → **D-6**: hàm riêng, một `it` riêng trong test toàn repo; không đổi `whatsNewRepoProblems`, `readWhatsNewGatherInput`.
7. **Sửa `/whats-new` bước 5 (`origin/main`).** Một dòng văn bản, cùng epic, không mâu thuẫn AC 127, chạy thật ở cuối chiến dịch này (session 129 gom). → **D-8**: gộp, khoá bằng một chuỗi trong test nối dây.
8. **Cỡ S giữ được:** một file domain nhỏ (đọc dòng ✅, tập miễn, luật thiếu nháp), một bộ đọc + dựng dòng lỗi, một `it` toàn repo, một nháp bù, vài dòng docs. Không code chạy trên server.
9. **Không e2e:** không màn hình, route, hành vi người dùng; kiểm thuần nội dung repo bằng Vitest trong `pnpm test`. `e2e/specs/**` không đổi, không re-lock.
10. **Nháp của 128:** "không có note" (tooling), do bước 6b của `/feature` sinh.

## Quyết định đã chốt (cần user xác nhận cuối chiến dịch)
Quyền uỷ toàn bộ: analyst chốt theo khuyến nghị, orchestrator tự duyệt GATE 1.

### D-1. Mốc = tập story miễn đóng băng (không phải "số ≥ 122")
- Story ✅ **phải có nháp**, trừ khi số của nó nằm trong **tập miễn** `WHATS_NEW_EXEMPT_STORIES`: đúng 96 số story đã ✅ (roadmap chung + roadmap tool) lúc bật kiểm, tất cả < 122:
  `001 002 003 003b 004 005a 005b 005c 006 006b 006c 007 007a 008 009 010 011 013a 013b 020a 020b 022 023 024 026 027 028a 028b 029 030 031 032 033 048 049 051 052 053 054a 054b 057 058 059 060 061 062 063 064 066 067 068 069 070 071 072 073 082 083 084 087 088 089 090 091 092 093 093b 094 095 096 097 098 099 100 101 102 103 104 105 106 107 108 109 110 111 112 113 114 115 116 117 118 119 120a 120b 121`
- Tập **đóng băng**: không thêm số. Unit test khoá: đúng 96 phần tử, đúng dạng số story, không trùng, mọi số (phần 3 chữ số) < 122 (`WHATS_NEW_COVERAGE_START = 122`, mốc epic giữ làm chặn trên). Muốn "miễn" một story mới → viết nháp `noNote` kèm lý do, không sửa tập.
- Hệ quả: story số cũ chưa ✅ hôm nay (014, 036, 118s…) khi ✅ về sau phải có nháp (thường do bước 6b / 4b tự sinh). Story miễn có nháp cũng không sao.
- Phương án loại: "số ≥ 122" (sót story số cũ, mục Phản biện 2); "tập story chưa ✅ có số < 122 cũng phải kiểm" (danh sách nhỏ hơn nhưng sót số mới chen vào dải cũ như `053a`); so theo ngày trong spec (spec không có ngày xong tin được, máy chạy không có `.git`).

### D-2. Nguồn "story ✅"
- File: `docs/product/roadmap.md` (bắt buộc có) + mọi `docs/product/tools/<tool>/roadmap.md` (vắng thì thôi), sắp theo đường dẫn. Không đọc `docs/product/epics/*`.
- Dòng ✅: dòng (sau khi bỏ khoảng trắng đầu) bắt đầu bằng `|`, **ô đầu tiên** (giữa `|` thứ nhất và thứ hai) sau trim khớp `<số story> ✅` với số story theo dạng `\d{3}[a-z]?` (như `storyNumberOfDir`), khoảng trắng giữa số và ✅ tuỳ ý (0 trở lên). Bỏ qua: dòng trong khối code rào (```` ``` ````), ô đầu không phải số story (`R1 ✅`, `–`), ô đầu gạch (`~~016~~`), ✅ ở ô khác hay trong câu văn. Một số ✅ ở nhiều dòng / nhiều file → một story, gắn với file đầu tiên (theo thứ tự file, rồi thứ tự dòng) có dòng ✅ đó.
- `docs/product/roadmap.md` vắng hoặc không đọc được → một dòng lỗi `docs/product/roadmap.md: không đọc được file` (không pass rỗng). Roadmap tool không đọc được (không phải vắng) → cùng dạng dòng lỗi cho file đó.

### D-3. "Có Mục nháp hoặc không có note"
- Story đạt ⇔ có **file** `whats-new.json` (`WHATS_NEW_DRAFT_FILE`) trong **ít nhất một** thư mục `docs/features/<số>-*` có đúng số đó (so chuỗi chính xác, `120a` ≠ `120`). Nội dung `{ entries: [...] }` hay `{ noNote: "..." }` đều đạt (định dạng ADR-0059 mục 2).
- File có mà sai định dạng / không đọc được → chỉ kiểm 122 (`whatsNewRepoProblems`) báo; kiểm G4 coi là có file, không báo thêm (một nguyên nhân, một dòng lỗi).
- Hai thư mục cùng số: một thư mục có nháp → đạt (hai thư mục cùng có nháp đã do `batchReferenceProblems` báo "số story mơ hồ"); không thư mục nào có → **một** dòng lỗi nêu mọi thư mục.

### D-4. Thông báo lỗi
- Hàm trả mảng dòng (rỗng = sạch), mỗi story thiếu **đúng một dòng**, sắp theo số story tăng dần (so chuỗi), mọi story thiếu trong một lần chạy (không dừng ở story đầu). Test toàn repo `expect(lines).toEqual([])` nên Vitest in cả danh sách.
- Dạng (giữ quy ước `<file tương đối gốc repo>: <vấn đề>` của 122):
  - có thư mục, thiếu file: `docs/product/roadmap.md: story 143 đã ✅ nhưng thiếu Mục nháp Có gì mới: chưa có docs/features/143-flaky-054b-089-ci/whats-new.json (nháp có ghi chú hoặc "noNote" kèm lý do)`; nhiều thư mục thì liệt kê các đường dẫn cách nhau `, `.
  - không có thư mục: `docs/product/roadmap.md: story 150 đã ✅ nhưng không có thư mục docs/features/150-*; tạo docs/features/150-<slug>/whats-new.json (nháp có ghi chú hoặc "noNote" kèm lý do)`.
  - Tiền tố là file roadmap chứa dòng ✅ (D-2). Unit test khoá các phần: file roadmap, số story, đường dẫn mong đợi, thứ tự, một dòng mỗi story; câu chữ còn lại implementer chỉnh được.

### D-5. Nháp bù cho 143
- `docs/features/143-flaky-054b-089-ci/whats-new.json` = `noNote` (sửa test e2e chập chờn và cách chạy CI; người dùng app không thấy gì khác), soạn theo `/feature` "Soạn nháp bù" (agent `whats-new-writer`, chế độ `soạn`; dự phòng như bước 6b), commit `docs(143): whats-new draft`. Agent ra nháp có ghi chú (trái dự đoán) → giữ kết quả agent nếu qua kiểm 122, ghi Workflow log.

### D-6. Chỗ đặt code, không gộp vào kiểm 122
- `apps/app/src/contexts/whats-new/domain/draft-coverage.ts` (thuần, không `node:*`): `WHATS_NEW_COVERAGE_START`, `WHATS_NEW_EXEMPT_STORIES`, `doneStoriesIn(markdown): string[]` (dòng ✅ của một file, theo thứ tự, bỏ trùng), `storiesMissingDraft(done, storiesWithDraftFile, exempt): string[]` (sắp tăng dần).
- `infrastructure/whats-new-files.ts` (hoặc file mới `whats-new-coverage.ts` cùng thư mục; implementer chọn): `whatsNewRoadmapFiles(repoDir)` (D-2), `whatsNewCoverageProblems({ repoDir, featuresDir, roadmapFiles })` → `string[]` (D-3, D-4); cần thì một bộ đọc `readDoneStories(...)` → `{ stories: [{ story, file }], problems }` để test toàn repo kiểm "không pass rỗng". Biết thư mục nào có file `whats-new.json` bằng cách quét thư mục (không parse lại), không ném, không log.
- `whatsNewRepoProblems`, `readWhatsNewGatherInput`, `WhatsNewRepoDirs`, `pnpm -s whats-new-unreleased` **không đổi**. Server không import gì mới.
- `scripts/whats-new/whats-new-files.test.ts` thêm `describe` G4 (vỏ mỏng, chỉ gọi hàm export). Không tạo file test mới trong `scripts/whats-new/` (không cần; nếu tạo thì vẫn theo L18).

### D-7. Tài liệu
- `.claude/skills/feature/SKILL.md` "Soạn nháp bù": story cần nháp bù = story mà kiểm G4 báo thiếu (`pnpm test scripts/whats-new/whats-new-files.test.ts`; quy tắc ADR-0059 mục 18), thay câu "số ≥ 122". Giữ chuỗi "nháp bù" trong mục Bước 6b.
- `docs/features/README.md`: một câu về kiểm G4 (story ✅ ngoài tập miễn phải có `whats-new.json`).
- ADR-0059: mục "Quyết định (128)" (đã thêm ở bước phân tích, Proposed) → Accepted khi implement + "Ghi nhận khi triển khai (128)" nếu lệch.
- `docs/domain/ubiquitous-language.md`: dòng "Kiểm đủ nháp (G4)" (đã thêm ở bước phân tích). `docs/domain/bounded-contexts/whats-new.md`: tiêu đề thêm 128, mục Code (file mới, hàm), Invariant (G4).
- `docs/product/epics/release-notes.md` Nhật ký quyết định: một dòng "128: mốc G4 = tập story miễn đóng băng (96 số ✅ lúc bật kiểm), nguồn roadmap chung + roadmap tool" (ai chốt: analyst, orchestrator duyệt theo quyền uỷ). Dòng 128 của `docs/product/roadmap.md`: thay "từ 122 trở đi" bằng "ngoài tập miễn đóng băng lúc bật kiểm" khi đánh ✅.
- Không sửa `CLAUDE.md` gốc (đã nói `pnpm test` gồm kiểm docs).

### D-8. `/whats-new` bước 5 lấy `origin/main` trước khi so
- Thêm vào đầu bước 5: chạy `git fetch origin +main:refs/remotes/origin/main` (phiên cloud / clone nông có thể chưa có ref `origin/main`; refspec tường minh vì clone `--single-branch` không cập nhật `origin/main` với `git fetch origin main`), rồi lệnh `git diff` như cũ. **Không** dùng `--depth` (trên clone đầy đủ của máy owner, `--depth` biến repo thành nông).
- `git diff <commit> -- <thư mục>` so cây của commit với cây làm việc, không cần merge-base, nên clone nông vẫn chạy được sau khi có commit đầu `main`. **Cần kiểm chứng** khi implement: chạy lệnh trên bản checkout của phiên (`git fetch origin +main:refs/remotes/origin/main && git diff --name-only --diff-filter=A origin/main -- apps/app/whats-new` thoát 0); ghi kết quả vào Workflow log. Analyst đã chạy thử trên bản checkout hiện tại (không nông, có sẵn `origin/main`): cả hai lệnh thoát 0; chưa thử trên clone nông `--single-branch`.

## Acceptance criteria
Không UI, không e2e: mọi AC khoá bằng Vitest trong `pnpm test` (nằm trong `pnpm verify`).

```gherkin
Scenario: AC-1 Đọc dòng ✅ của một file roadmap
  Given markdown có các dòng "| 143 ✅ | …", "| 120a ✅ | …", "  |129✅|…" (thụt đầu, không khoảng trắng), "| 012 ✅ | …" hai lần
  And các dòng "| 131 | …", "| ~~016~~ | …", "| R1 ✅ | …", "| – | …", "| 130 | … ✅ … |", câu văn "✅ **Đạt 2026-11-27**"
  And một khối code rào có dòng "| 999 ✅ |"
  When gọi doneStoriesIn(markdown)
  Then trả ["143", "120a", "129", "012"] (theo thứ tự xuất hiện, bỏ trùng)
  And không có "131", "016", "R1", "130", "999"

Scenario: AC-2 Nguồn ✅ là roadmap chung và roadmap của từng tool
  Given repo tạm có docs/product/roadmap.md, docs/product/tools/a/roadmap.md, docs/product/tools/b/README.md và docs/product/epics/x.md đều có dòng ✅
  When gọi whatsNewRoadmapFiles(repo) rồi đọc các story ✅
  Then danh sách file là [docs/product/roadmap.md, docs/product/tools/a/roadmap.md] (không README tool, không epic)
  And một số ✅ ở cả hai file chỉ tính một lần, gắn với docs/product/roadmap.md
  And thiếu thư mục docs/product/tools thì vẫn đọc roadmap chung, không lỗi

Scenario: AC-3 Roadmap chung vắng thì đỏ, không pass rỗng
  Given repo tạm không có docs/product/roadmap.md
  When gọi whatsNewCoverageProblems
  Then trả đúng một dòng "docs/product/roadmap.md: không đọc được file"

Scenario: AC-4 Story ✅ ngoài tập miễn phải có whats-new.json
  Given story ✅ "200" có docs/features/200-a/whats-new.json dạng { "entries": [...] }
  And story ✅ "201" có docs/features/201-b/whats-new.json dạng { "noNote": "..." }
  And story ✅ "202" có docs/features/202-c/ chỉ có spec.md
  And story ✅ "001" (trong tập miễn) không có whats-new.json
  And story "203" có docs/features/203-d/ không có nháp nhưng không ✅
  When gọi whatsNewCoverageProblems
  Then chỉ có một dòng, cho story "202", chứa "docs/product/roadmap.md", "202" và "docs/features/202-c/whats-new.json"

Scenario: AC-5 Story ✅ không có thư mục spec
  Given story ✅ "204" không có thư mục docs/features/204-*
  When gọi whatsNewCoverageProblems
  Then có một dòng cho "204" nói không có thư mục, chứa "docs/features/204-*"

Scenario: AC-6 Liệt kê đủ mọi story thiếu, một lần, theo thứ tự
  Given các story ✅ "210", "205", "207b" đều thiếu nháp (khai ở hai file roadmap, thứ tự lẫn lộn)
  When gọi whatsNewCoverageProblems
  Then trả đúng 3 dòng theo thứ tự "205", "207b", "210", mỗi story một dòng, tiền tố là file roadmap có dòng ✅ đó

Scenario: AC-7 Nháp sai định dạng và số trùng thư mục
  Given story ✅ "220" có docs/features/220-x/whats-new.json là JSON hỏng
  And story ✅ "221" có hai thư mục docs/features/221-a/, docs/features/221-b/, chỉ 221-b có whats-new.json
  And story ✅ "222" có hai thư mục docs/features/222-a/, docs/features/222-b/, không thư mục nào có nháp
  When gọi whatsNewCoverageProblems
  Then không có dòng nào cho "220" và "221"
  And có đúng một dòng cho "222", nêu cả docs/features/222-a/whats-new.json và docs/features/222-b/whats-new.json
  And whatsNewRepoProblems vẫn báo file của "220" như trước (không đổi)

Scenario: AC-8 Tập miễn đóng băng
  When đọc WHATS_NEW_EXEMPT_STORIES
  Then có đúng 96 phần tử, không trùng, mỗi phần tử khớp dạng số story (isStoryNumber)
  And phần 3 chữ số của mọi phần tử < WHATS_NEW_COVERAGE_START (122)
  And có "001", "121", "120a"; không có "122", "143"

Scenario: AC-9 Repo thật sạch, có quét thật
  Given repo ở nhánh story này
  When chạy describe G4 trong scripts/whats-new/whats-new-files.test.ts
  Then whatsNewCoverageProblems trên repo thật trả []
  And tập story ✅ đọc được có ít nhất "122" và "143" (không pass rỗng)
  And trước khi có nháp bù 143 (bước TDD đỏ) test này đỏ với đúng một dòng nêu "143"

Scenario: AC-10 Nháp bù cho 143
  When đọc docs/features/143-flaky-054b-089-ci/whats-new.json
  Then file hợp lệ theo ADR-0059 (kiểm 122 xanh) và là nháp "không có note" kèm lý do (trừ khi agent soạn ra nháp có ghi chú hợp lệ, ghi ở Workflow log)

Scenario: AC-11 Không đổi kiểm 122, lệnh gom, server
  Then whatsNewRepoProblems, readWhatsNewGatherInput, WhatsNewRepoDirs giữ chữ ký và hành vi (test có sẵn của 122, 124 xanh, không sửa)
  And pnpm -s whats-new-unreleased không báo story thiếu nháp trong problems
  And không file nào dưới apps/app/src/server, apps/app/src/composition-root.ts, apps/app/web, e2e/ đổi

Scenario: AC-12 Luật kiến trúc
  Then domain/draft-coverage.ts chỉ import domain của context (không node:*), L18 có sẵn xanh không nới luật
  And scripts/whats-new/*.ts chỉ gọi hàm export của context (không new RegExp(, không tự liệt kê tập miễn hay file roadmap)

Scenario: AC-13 /whats-new bước 5 lấy origin/main trước
  Then mục bước 5 của .claude/skills/whats-new/SKILL.md có "git fetch origin +main:refs/remotes/origin/main" đứng trước lệnh git diff, không có "--depth"
  And test nối dây scripts/whats-new/draft-agent-wiring.test.ts khoá chuỗi này; các assert có sẵn của 123/124/127 xanh, không sửa

Scenario: AC-14 Điều hướng và tài liệu
  Then mục "Soạn nháp bù" của .claude/skills/feature/SKILL.md định nghĩa story cần nháp bù theo kiểm G4 (nhắc scripts/whats-new/whats-new-files.test.ts), không còn câu "có số ≥ 122"
  And docs/features/README.md có một câu về kiểm G4
  And scripts/docs/doc-paths.test.ts xanh (mọi đường dẫn nhắc trong tài liệu sống tồn tại)

Scenario: AC-15 Story 128 có nháp "không có note"
  Then docs/features/128-whats-new-g4-check/whats-new.json là nháp noNote kèm lý do, kiểm 122 và G4 đều xanh sau khi roadmap đánh ✅ 128
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/whats-new/domain/draft-coverage.test.ts` |
| AC-2 | unit (thư mục tạm) | `apps/app/src/contexts/whats-new/infrastructure/whats-new-files.test.ts` (hoặc `whats-new-coverage.test.ts`) |
| AC-3 | unit (thư mục tạm) | như AC-2 |
| AC-4 | unit (thư mục tạm) + `storiesMissingDraft` thuần | như AC-2; `domain/draft-coverage.test.ts` |
| AC-5 | unit (thư mục tạm) | như AC-2 |
| AC-6 | unit (thư mục tạm) | như AC-2 |
| AC-7 | unit (thư mục tạm) | như AC-2 |
| AC-8 | unit | `domain/draft-coverage.test.ts` |
| AC-9 | unit (repo thật) | `scripts/whats-new/whats-new-files.test.ts` |
| AC-10 | unit (repo thật, kiểm 122 có sẵn) | `scripts/whats-new/whats-new-files.test.ts` |
| AC-11 | unit có sẵn (không sửa) + reviewer (diff) | `infrastructure/whats-new-files.test.ts` (122/124), `scripts/whats-new/whats-new-files.test.ts` |
| AC-12 | unit có sẵn | `apps/app/src/architecture.test.ts` (L18) |
| AC-13 | unit | `scripts/whats-new/draft-agent-wiring.test.ts` |
| AC-14 | unit có sẵn + reviewer | `scripts/docs/doc-paths.test.ts`; nội dung skill/README: reviewer |
| AC-15 | unit (repo thật) | `scripts/whats-new/whats-new-files.test.ts` |

Không e2e: story không đổi màn hình, route hay hành vi người dùng; kiểm thuần file trong repo, chạy được trong `pnpm test`. `e2e/specs/**` không đổi, không `pnpm e2e:lock`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm ở bước phân tích): **Kiểm đủ nháp (G4)** — `whatsNewCoverageProblems`, `storiesMissingDraft`, `doneStoriesIn`, tập miễn `WHATS_NEW_EXEMPT_STORIES`.
- Aggregate / invariant / event thay đổi: invariant mới của nội dung repo: mọi story ✅ (roadmap chung + roadmap tool) ngoài tập miễn có `whats-new.json` trong thư mục spec cùng số. Không event.
- Port mới hoặc đổi: không (đọc file ở infrastructure, chỉ tooling/test dùng, server không gọi).
- ADR cần viết: không ADR mới; ADR-0059 thêm mục "Quyết định (128)" (mục 18, Proposed ở bước phân tích).

## UI (nếu có)
Không.

## Ngoài phạm vi
- Kiểm câu chữ / chất lượng nháp (owner duyệt trong PR; từ cấm đã có ở 122).
- Chặn `pnpm -s whats-new-unreleased` / bước gom khi thiếu nháp (D-6).
- Kiểm story ✅ chỉ ghi ở epic; tự đánh ✅ hay tự sinh nháp.
- Kiểm định dạng chung của roadmap (dòng ✅ sai dạng như `| 12 ✅ |` bị bỏ qua lặng lẽ: rủi ro).
- Sửa skill/agent khác ngoài hai chỗ ở D-7, D-8; đổi `/bugfix`, `/campaign`.

## Câu hỏi mở
Không còn câu nào chặn. Các điểm analyst tự chốt (orchestrator duyệt theo quyền uỷ, user xác nhận cuối chiến dịch):
- [x] 1. Mốc = tập miễn đóng băng 96 số thay cho "số ≥ 122" (D-1). **Chốt.**
- [x] 2. Nguồn ✅ = roadmap chung + roadmap tool, không epic (D-2). **Chốt.**
- [x] 3. Story ✅ không có thư mục spec → lỗi (D-4); nháp sai định dạng chỉ báo ở kiểm 122 (D-3). **Chốt.**
- [x] 4. 143 nháp bù `noNote` trong story này (D-5). **Chốt.**
- [x] 5. Không gộp vào `whatsNewRepoProblems` / lệnh gom (D-6). **Chốt.**
- [x] 6. Gộp sửa `/whats-new` bước 5 (`git fetch origin +main:refs/remotes/origin/main`) vào 128 (D-8). **Chốt.**

## Rủi ro
- **Nhánh khác merge vào sau:** story ✅ làm trên nhánh tạo trước khi PR #40 vào `main` (chưa có bước 6b/4b) sẽ làm CI của nhánh đó (sau khi gộp `main`) hoặc `main` đỏ → soạn nháp bù. Đúng tín hiệu G4 muốn, nhưng có thể bất ngờ cho PR #41+ đang mở.
- **Dòng ✅ sai dạng bị bỏ qua** (vd. quên khoảng trắng kiểu `| 12 ✅ |`, hay ✅ đặt ở cột khác): kiểm không thấy story đó. Chấp nhận (mọi dòng hiện có đúng dạng; workflow đánh dấu theo một mẫu).
- **Tập miễn bị thêm số để "cho qua":** test khoá đúng 96 phần tử; muốn thêm phải sửa cả test, lộ trong diff PR.
- **Đánh ✅ trước khi có nháp** trong một lần sửa tay (ngoài workflow) → verify đỏ ngay: chủ ý.
- **D-8 chưa chạy trên clone nông thật:** bản checkout hiện tại không nông; implementer chỉ kiểm được lệnh chạy được, không tái hiện đúng môi trường thiếu `origin/main`. Session 129 (gom cuối chiến dịch) là lần dùng thật.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit, TDD.)
1. **Domain (AC-1, AC-4 phần thuần, AC-8):** `contexts/whats-new/domain/draft-coverage.ts` + test: `WHATS_NEW_COVERAGE_START`, `WHATS_NEW_EXEMPT_STORIES` (đúng 96 số ở D-1), `doneStoriesIn`, `storiesMissingDraft`. Commit `feat(whats-new): G4 rules (128)`.
2. **Infrastructure (AC-2…AC-7):** `whatsNewRoadmapFiles`, `whatsNewCoverageProblems` (+ bộ đọc story ✅ nếu cần) + test trên thư mục tạm; khẳng định `whatsNewRepoProblems` không đổi (test có sẵn xanh, không sửa). Commit `feat(whats-new): G4 coverage reader (128)`.
3. **Test toàn repo (AC-9, đỏ trước):** thêm `describe` G4 vào `scripts/whats-new/whats-new-files.test.ts`; chạy, phải đỏ đúng một dòng "143" (ghi vào Workflow log). Commit chung với bước 4 nếu không muốn để test đỏ trong lịch sử, hoặc commit `test(whats-new): G4 repo check (128)` rồi bước 4 ngay sau.
4. **Nháp bù 143 (AC-10):** gọi `whats-new-writer` chế độ `soạn` cho `143-flaky-054b-089-ci` theo `/feature` "Soạn nháp bù" (dự phòng: subagent general-purpose đọc `.claude/agents/whats-new-writer.md`; không có subagent → tự soạn theo file agent); `pnpm test scripts/whats-new/whats-new-files.test.ts` xanh. Commit `docs(143): whats-new draft`.
5. **`/whats-new` bước 5 (AC-13):** sửa skill (D-8) + một assert trong `scripts/whats-new/draft-agent-wiring.test.ts` (đỏ trước); chạy kiểm chứng lệnh ở D-8 trên bản checkout, ghi kết quả. Commit `chore(tooling): /whats-new fetch origin/main trước khi so (128)`.
6. **Docs (AC-14):** `.claude/skills/feature/SKILL.md` (nháp bù), `docs/features/README.md`, `docs/domain/bounded-contexts/whats-new.md`, ADR-0059 mục 18 → Accepted (+ ghi nhận nếu lệch), dòng Nhật ký ở epic; `pnpm test scripts/docs` xanh. Commit `docs(128): G4 check docs`.
7. **(Orchestrator)** `pnpm verify`; review; bước 6b (AC-15: nháp `noNote` của 128); roadmap ✅ 128 (sửa chữ dòng 128 theo D-7) và chạy lại `pnpm test scripts/whats-new/whats-new-files.test.ts` (G4 phải xanh sau khi ✅ 128 vì đã có nháp).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec 15 AC (unit Vitest, không e2e, không UI); 8 quyết định D-1..D-8 tự chốt theo quyền uỷ (mốc = tập miễn đóng băng 96 số thay "≥ 122"; nguồn roadmap chung + roadmap tool; 143 nháp bù `noNote`; không gộp vào kiểm 122/lệnh gom; gộp sửa một dòng `/whats-new` bước 5). ADR-0059 thêm "Quyết định (128)" (Proposed); thuật ngữ "Kiểm đủ nháp (G4)" vào `ubiquitous-language.md` |
| advisor | 2026-12-22 | advisor: bỏ qua — cỡ S theo khuôn kiểm docs có sẵn |
| GATE 1 | 2026-12-22 | orchestrator tự duyệt theo quyền uỷ toàn bộ của campaign release-notes (`Trạng thái: approved`); không UI, không e2e nên bỏ bước 2, 3 |
| 4 Implement | 2026-12-22 | implementer: bước 1–3, 5, 6 (domain `draft-coverage.ts`, bộ đọc `whats-new-coverage.ts`, `describe` G4 toàn repo, `/whats-new` bước 5, docs). Bước 3 đỏ đúng một dòng: `docs/product/roadmap.md: story 143 đã ✅ nhưng thiếu Mục nháp Có gì mới: chưa có docs/features/143-flaky-054b-089-ci/whats-new.json (…)`. D-8: `git fetch origin +main:refs/remotes/origin/main` thoát 0, `git diff --name-only --diff-filter=A origin/main -- apps/app/whats-new` thoát 0 (không in gì), bản checkout không nông (`git rev-parse --is-shallow-repository` = false). Nháp 143 (bước 4) và 128 (AC-15) để orchestrator làm |
| 5 Verify | 2026-12-22 | tại máy: typecheck xanh, `pnpm test` xanh, e2e lock OK; e2e thật ở CI (máy cloud không có trình duyệt Playwright) |
| 6 Review | 2026-12-22 | reviewer (subagent general-purpose đọc `.claude/agents/reviewer.md`): APPROVE, 0 must-fix. Đã sửa: should-fix dòng 128 + M2 của epic còn ghi "≥ 122"; nit `isDir` không ném, dòng Spec ở bounded context, câu "chưa thử clone nông" ở ADR (reviewer đã thử thành công). Để lại: nit test nhánh `docs/features` không đọc được, nit rào `~~~` (roadmap chỉ dùng ```). advisor review: bỏ qua — cỡ S |
| 6b Có gì mới | 2026-12-22 | subagent general-purpose đọc `.claude/agents/whats-new-writer.md` (model opus, công cụ không cho chọn haiku trong phiên): 128 = noNote; nháp bù 143 = noNote (lỗi chỉ dev/CI gặp) |
| 7 PR | 2026-12-22 | roadmap ✅ 128 (chữ theo D-7); push lên PR #40 (chung chiến dịch) |
