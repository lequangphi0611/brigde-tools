# 122 — Định dạng Mục nháp và Đợt phát hành "Có gì mới" + kiểm trong `pnpm verify`

- Trạng thái: done
- Tool: platform (nền tảng dùng chung mọi tool; người dùng định dạng: agent soạn nháp 123, agent gom 124, server 125, kiểm G4 128)
- Context: **Có gì mới** (`whats-new`, context nền tảng mới dưới `apps/app/src/contexts/`; 122 chỉ có `domain/` + `infrastructure/`, `application/` do 125 thêm) + `scripts/` (kiểm nội dung repo). Không đổi Identity & Access, tool translator/worklog-assistant, `packages/*`. Không migration, không route, không harness
- Cần UI: **không** (roadmap ghi UI "–"; story chỉ định nghĩa định dạng file, schema và test; người dùng cuối không thấy gì)

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 1/2/3 và dòng đổi số 2026-12-22 (113–120 → 122–129); mục 3 (G4, G5), 4 (Thuộc tính của mục, Gom, Duyệt), 5 (Ràng buộc kỹ thuật: zip đầy đủ cây repo, mỗi story một nháp / mỗi đợt một file, migration không chở chữ), 6 (Cần kiểm chứng), 7 (Đề xuất thuật ngữ), 9 ("Những điểm gần như cố định", "ADR cần viết" 1), 10 (dòng 122, ràng buộc thứ tự, "ADR cần viết" 1, "Đề xuất thuật ngữ", "Câu hỏi còn mở" 2). `docs/product/roadmap.md` mục "Có gì mới sau mỗi lần deploy — epic release-notes", dòng 122 (cỡ S, không phụ thuộc). Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1).

## User story
Là owner (người deploy) và các agent soạn/gom "Có gì mới", tôi muốn một định dạng file duy nhất cho **Mục nháp** (mỗi story một file) và **Đợt phát hành** (mỗi đợt một file, đi theo zip) cùng một schema dùng chung và các kiểm tự động trong `pnpm verify`, để nháp và đợt luôn hợp lệ, không lọt từ kỹ thuật tới người dùng, và server (125) đọc đúng thứ mà tooling (123, 124) viết ra.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- Chưa có cơ chế "Có gì mới" nào trong repo (`grep -ri "whats-new\|có gì mới" apps/ scripts/` không có code; epic mục 7 điểm 7).
- Context nền tảng hiện có: `identity-access`, `ai-secrets`; luật L12 ở `apps/app/src/architecture.test.ts` khoá danh sách `PLATFORM_CONTEXTS = ["identity-access", "ai-secrets"]` → context mới phải được thêm vào đó.
- Validation: `zod` ^4.1 là dependency của `@app/app`, `@app/ai-core`, `@app/core-translate`; dùng ở `infrastructure/` và `http/` (vd. `shared/infrastructure/app-config.ts`, `server/identity/*.ts`, `tools/*/http/*.ts`), **không** dùng trong `domain/` (domain tự viết hàm `parse…`, vd. `parseAiBaseUrl`). Repo **không** có thư viện YAML/front-matter.
- Kiểm nội dung repo trong `pnpm test`: `scripts/docs/doc-paths.test.ts` (đường dẫn trong tài liệu sống). `vitest.config.ts` gồm `scripts/**/*.test.ts`. Tiền lệ test ở `scripts/` import thẳng code dưới `apps/app/src` (`scripts/jira-cloud-check/report.test.ts` import domain của worklog). `scripts/**` **không** nằm trong `pnpm typecheck` (chỉ các workspace) → logic phải nằm trong `apps/app/src` (được typecheck), test ở `scripts/` chỉ là vỏ mỏng.
- Định danh tool: `server/tool-catalog.ts` khai `APP_TOOL = "app"` (route nền tảng, mọi người đã đăng nhập), `GRANTABLE_TOOLS` (`translator`, `worklog-assistant`), `SYSTEM_TOOLS` (`admin`). Identity nhận danh mục **như dữ liệu**, không import tool (030, D-1): mẫu để context mới nhận danh sách tool hợp lệ.
- Vị trí file lúc chạy: launcher chạy app với `cwd = <release>\apps\app` (`scripts/service/launcher.mjs`); tiền lệ đọc file trong cây mã nguồn theo `import.meta.url`: `BUILD_INFO_FILE` ở `shared/infrastructure/build-info.ts` (bỏ BOM `\uFEFF`, hỏng → giá trị mặc định, app vẫn chạy). Deploy giải nén **cả cây repo** rồi `pnpm install` + `pnpm build` (`apps/app/src/cli/service/deploy-service.ts:450-455`) → file đặt trong repo có mặt lúc chạy.
- Thư mục story: `/feature` và `/bugfix` đều tạo `docs/features/NNN-slug/` (số có thể có hậu tố chữ: `120a-…`, `054b-…`).
- Thuật ngữ đã chiếm: **Bản phát hành** = `Release` (thư mục cài, ADR-0026); **Bản nháp log** = `WorklogDraft` (worklog). → tên code mới phải tránh `Release…`, `Draft` trần.

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 122 và "Những điểm gần như cố định" của epic mục 9 (file trong repo, mỗi story một nháp, mỗi đợt một file, "chưa phát hành" = nháp chưa thuộc đợt nào, kiểm trong `pnpm verify`).
2. **Cỡ S giữ được** nếu 122 không làm phần server: chỉ kiểu domain + vài hàm thuần, schema zod, bộ đọc file, một test toàn repo, docs/ADR. Việc đọc lúc khởi động, lọc, dấu đã xem, mốc tài khoản, nhánh fake/e2e để nguyên cho 125 (ghi rõ trong ADR là "để 125 bổ sung"). Nếu phình: cắt AC-9 (bộ đọc thư mục đợt) xuống 125, giữ AC-1..AC-8.
3. **Rủi ro chính: danh sách từ cấm chặn nhầm chữ người dùng thật thấy.** UI hiện có chữ "API (LiteLLM)", "Key AI", "Kiểm thử", "GitHub", "Jira"… Nếu cấm "API" hay so chuỗi con ("port" trong "report") thì nháp đúng bị đỏ và agent phải lách câu. → so **theo từ** (ranh giới chữ Unicode), không phân biệt hoa thường, danh sách tối thiểu ban đầu (D-6), có ca test khẳng định các chữ UI đó **qua** được. Không có lối thoát (allow-list theo mục) ở 122: chặn nhầm thì sửa danh sách trong PR (một file).
4. **Định dạng chốt trước khi có agent 123/124** → có thể phải chỉnh nhẹ khi làm agent. Rẻ: khi đó mới có vài file nháp, chưa có đợt nào. Không thêm trường "phiên bản định dạng": file đợt luôn đi cùng code đọc nó trong một zip, rollback đổi cả hai cùng lúc.
5. **JSON hay Markdown có front-matter?** Front-matter cần thư viện YAML mới (repo không có) hoặc tự viết parser; nội dung mỗi mục chỉ là một câu ngắn nên lợi thế đọc của Markdown nhỏ. → JSON (D-2), zod kiểm thẳng; owner vẫn đọc được trong diff PR.
6. **Schema phải dùng chung server và `scripts/`.** Đặt trong `scripts/` thì server không import được (app không phụ thuộc `scripts/`); đặt trong package mới là quá tay cho một schema. → context nền tảng `contexts/whats-new/` dưới `apps/app/src` (ADR-0028: nghiệp vụ dùng cho mọi tool), `scripts/` import như tiền lệ jira-cloud-check (D-7).
7. **Story 122 tự dùng định dạng của mình (dogfood):** có. 122 không có thay đổi người dùng thấy → nháp "không có note" (epic mục 10 "Ràng buộc thứ tự": story tooling/nền của epic là "không có note"). Lợi ích kèm theo: test toàn repo có ít nhất một nháp thật để quét, không pass rỗng (AC-8, AC-11).
8. **G4 (mọi story ✅ có nháp) không thuộc 122** (story 128). Ở 122, nháp là tuỳ chọn với mọi story trừ chính 122; test chỉ kiểm file **có mặt** là hợp lệ.
9. **Không có e2e mới.** Không màn hình, không route, không hành vi người dùng; mọi AC là logic thuần hoặc kiểm nội dung repo → unit test (Vitest) trong `pnpm test`. Hành vi người dùng của "Có gì mới" được khoá bằng e2e ở 125/126. Không sửa `e2e/specs/**`, không re-lock.

## Quyết định thiết kế (đề xuất của analyst; orchestrator chốt ở GATE 1)

### D-1. Vị trí file
- **Mục nháp:** `docs/features/<NNN-slug>/whats-new.json`, cạnh `spec.md` của story (cả `/feature` lẫn `/bugfix`). Số story lấy từ tên thư mục (`^(\d{3}[a-z]?)-`), không lặp lại trong file.
- **Đợt phát hành:** `apps/app/whats-new/<id>.json`, mỗi đợt một file, tên file = `id`. Lý do: là nội dung **chạy** của app (server 125 đọc), nằm trong workspace `apps/app` như `web/dist`; đường dẫn tính theo `import.meta.url` như `BUILD_INFO_FILE` nên không phụ thuộc `cwd`. Thư mục **có thể chưa tồn tại** (chưa có đợt nào) = không có đợt nào, không phải lỗi.
- Phương án đã cân nhắc: `docs/whats-new/` cho đợt (server đọc từ `docs/` là lạ, dễ bị coi là "chỉ tài liệu"); `docs/whats-new/drafts/<NNN>.json` cho nháp (phẳng, dễ quét, nhưng tách khỏi spec và cần đặt tên theo số thủ công) — **khuyến nghị giữ D-1**, xem Câu hỏi mở 2, 3.

### D-2. Định dạng JSON (UTF-8; BOM đầu file được bỏ qua; zod `strict`: trường thừa là lỗi)
Mục (dùng chung cho nháp và đợt):
```json
{ "tool": "translator", "audience": "everyone", "kind": "feature", "text": "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng." }
```
- `tool`: `"app"` (chung, không thuộc tool nào: khu Tài khoản, khu Quản trị, shell) hoặc một id trong `GRANTABLE_TOOLS` (hôm nay `translator`, `worklog-assistant`). Danh sách hợp lệ do nền tảng khai (`WHATS_NEW_TOOLS` mới ở `server/tool-catalog.ts` = `[APP_TOOL, ...GRANTABLE_TOOLS.map(id)]`) và truyền vào bộ kiểm như dữ liệu; context không import `server/`. `"admin"` không hợp lệ: mục về khu Quản trị là `tool: "app"` + `audience: "admin"` (hai chiều độc lập).
- `audience`: `"everyone"` (mọi người có tool; với `tool: "app"` là mọi tài khoản) | `"admin"` (chỉ admin).
- `kind`: `"feature"` (tính năng) | `"fix"` (sửa lỗi).
- `text`: câu ngắn "giờ bạn làm được gì, ở đâu", văn bản trơn: không khoảng trắng đầu/cuối, một dòng (không `\n`, `\r`, tab), 10–200 ký tự, không chứa `` ` ``, `<`, `>`; không chứa từ cấm (D-6).

Mục nháp, một trong hai dạng (đúng một khoá):
```json
{ "entries": [ { "tool": "…", "audience": "…", "kind": "…", "text": "…" } ] }
```
```json
{ "noNote": "Chỉ thêm định dạng và kiểm tự động cho ghi chú 'Có gì mới'; người dùng không thấy gì khác." }
```
- `entries`: 1–3 mục. `noNote`: lý do, một dòng, không khoảng trắng đầu/cuối, 10–300 ký tự. Lý do **không** bị kiểm từ cấm (không bao giờ hiện cho người dùng, thường phải nói tới tooling).

Đợt phát hành:
```json
{
  "id": "2026-12-30-release-notes",
  "date": "2026-12-30",
  "publish": true,
  "stories": ["130", "131"],
  "entries": [ { "tool": "…", "audience": "…", "kind": "…", "text": "…" } ]
}
```
- `id`: `^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 60 ký tự, 10 ký tự đầu = `date`, bằng tên file (bỏ `.json`).
- `date`: `YYYY-MM-DD`, ngày lịch có thật (ngày gom). Ý nghĩa khi so với mốc tài khoản: 125 chốt (khuyến nghị của epic: so với ngày trên đợt).
- `publish`: `true` = phát hành, `false` = bỏ qua (cờ phát hành / bỏ qua).
- `stories`: ≥ 1 số story (`^\d{3}[a-z]?$`), không trùng trong đợt.
- `entries`: `publish: true` → 1–6 mục; `publish: false` → 0–6 mục (owner bỏ đợt mà không cần viết điểm). Mục tiêu 2–4 điểm là hướng dẫn cho agent gom (124), không phải luật của schema.

### D-3. Quy tắc "chưa phát hành"
- Nháp **chưa phát hành** ⇔ nháp có `entries` và số story của nó không nằm trong `stories` của **bất kỳ** đợt nào (kể cả đợt `publish: false`: bỏ qua cũng là đã xử lý).
- Nháp `noNote` không bao giờ "chưa phát hành" và **không được** nằm trong đợt (khuyến nghị, Câu hỏi mở 6): đợt chỉ gom ghi chú.
- Gom không sửa/xoá file nháp (epic mục 9): dấu vết "đã gom" chỉ nằm ở file đợt.
- Hàm thuần `unreleasedStories(drafts, batches)` ở domain khoá quy tắc này (124 dùng lại).

### D-4. Kiểm chéo nháp ↔ đợt (toàn repo)
- Mỗi số trong `stories` của một đợt phải có thư mục `docs/features/<số>-*/` chứa `whats-new.json` hợp lệ dạng `entries`.
- Một số story nằm trong **tối đa một** đợt (thông báo nêu cả hai `id`).
- Không hai thư mục story cùng số mà cùng có `whats-new.json` (số mơ hồ).
- Hàm thuần `batchReferenceProblems(drafts, batches)` ở domain trả danh sách vấn đề; không ném.

### D-5. Đọc file (dùng chung test và server 125)
- `infrastructure/`: `parseWhatsNewDraft(text, knownTools)`, `parseWhatsNewBatch(text, knownTools)` → `{ ok: true, value } | { ok: false, problems: string[] }` (mỗi vấn đề nêu đường dẫn trường, vd. `entries[1].text: từ cấm "migration"`); JSON hỏng → vấn đề `invalid_json`, không ném.
- `readWhatsNewBatchDir(dir, knownTools)` → `{ batches, problems: { file, problems }[] }`: chỉ đọc `*.json` (file khác bỏ qua), thư mục vắng → rỗng, một file lỗi không chặn file khác, kiểm `id` = tên file. Đây là chỗ 125 nối hành vi "bỏ đợt lỗi + log, app chạy tiếp" (đã chốt GATE 3), 122 không log gì.
- `readWhatsNewDrafts(featuresDir, knownTools)` → `{ drafts: { story, file, draft }[], problems }`: quét `docs/features/*/whats-new.json` (thư mục không khớp `^\d{3}[a-z]?-` bỏ qua). Chỉ tooling/test dùng; server không đọc nháp.
- Hằng `WHATS_NEW_BATCH_DIR` tính theo `import.meta.url` (= `apps/app/whats-new`); 125 quyết có dùng thẳng hay cấu hình được cho nhánh fake/e2e.

### D-6. Từ cấm (G5)
- Danh sách là dữ liệu trong một file domain (`WHATS_NEW_FORBIDDEN_TERMS` + `WHATS_NEW_FORBIDDEN_PATTERNS`), agent 123/124 được trỏ tới file này.
- So **theo từ**: không phân biệt hoa thường, ranh giới là ký tự không phải chữ/số Unicode (`(?<![\p{L}\p{N}_])…(?![\p{L}\p{N}_])`, cờ `u`), nên "port" không khớp "report", "test" không khớp "kiểm thử".
- Danh sách tối thiểu ban đầu (implementer được thêm, không được bớt nếu không có lý do ghi trong ADR): `ADR`, `bounded context`, `context`, `migration`, `refactor`, `schema`, `endpoint`, `route`, `middleware`, `commit`, `merge`, `PR`, `spec`, `story`, `e2e`, `unit test`, `test`, `typecheck`, `SQLite`, `database`, `DB`, `aggregate`, `invariant`, `domain event`, `event`, `port`, `adapter`, `repository`, `harness`, `composition root`, `zod`, `Hono`, `Vitest`, `Playwright`, `TypeScript`, `Vite`, `React`, `pnpm`, `npm`, `JSON`, `CSS`, `frontend`, `backend`, `deploy`, `rollback`, `stack trace`.
- Sửa theo review (6 Review): bỏ `pull request` khỏi danh sách tối thiểu (chữ UI Backlog đang có), giữ `PR`; lý do ở ADR-0059 "Ghi nhận khi triển khai".
- Mẫu: tên file có đuôi (`\.(ts|tsx|js|mjs|json|md|css|sql|ya?ml)\b`), đường dẫn mã nguồn (`apps/`, `docs/`, `packages/`, `scripts/`, `e2e/`, `src/`, `.claude/`, `/api/`, `/__test__`), định danh camelCase (`\b[a-z]+[A-Z]\w*`), snake_case (`\b[a-z0-9]+_[a-z0-9_]+\b`), số story trong ngoặc (`\(\d{3}[a-z]?\)`, trừ mã HTTP trơn 400–599 như "(401)": sửa theo review, ADR-0059).
- **Không** cấm: `API`, `AI`, `Key AI`, `LiteLLM`, `GitHub`, `Jira`, `Inbox`, `Backlog`, `token`, `pull request` (chữ người dùng thấy trên UI hiện có). Không cấm dấu `/` trơn ("T2/T6", "Mở/Đóng").
- Chỉ áp cho `text` của mục (nháp và đợt), không cho `noNote`, `id`.

### D-7. Chỗ đặt code (ADR-0028)
```
apps/app/src/contexts/whats-new/
  domain/whats-new.ts            # kiểu WhatsNewEntry, WhatsNewDraft, WhatsNewBatch, WhatsNewAudience, WhatsNewEntryKind; luật text, id, date
  domain/forbidden-terms.ts      # WHATS_NEW_FORBIDDEN_TERMS, WHATS_NEW_FORBIDDEN_PATTERNS, forbiddenTermsIn(text)
  domain/release-rules.ts        # unreleasedStories, batchReferenceProblems
  infrastructure/whats-new-schema.ts  # zod: parseWhatsNewDraft, parseWhatsNewBatch (gọi luật domain)
  infrastructure/whats-new-files.ts   # WHATS_NEW_BATCH_DIR, readWhatsNewBatchDir, readWhatsNewDrafts
apps/app/src/server/tool-catalog.ts   # + WHATS_NEW_TOOLS
apps/app/whats-new/                   # file đợt (chưa có đợt nào ở 122)
scripts/whats-new/whats-new-files.test.ts   # kiểm toàn repo (vỏ mỏng)
docs/features/122-whats-new-format/whats-new.json   # nháp của chính 122 (noNote)
```
- Domain không import zod, `node:fs` hay gì ngoài domain của context (L7 có sẵn). Context không import `tools/`, `server/`, context khác (L2, L9 có sẵn). L12 thêm `"whats-new"` vào `PLATFORM_CONTEXTS`.
- Tên tệp/hàm trên là đề xuất; implementer được gộp/tách file miễn giữ ranh giới domain/infrastructure và tên export trong bảng "Tác động domain".

## Acceptance criteria
Không UI, không e2e mới. Mọi AC khoá bằng unit test (Vitest) chạy trong `pnpm test` (nằm trong `pnpm verify`).

```gherkin
Scenario: AC-1 Mục nháp có ghi chú hợp lệ
  Given nội dung JSON { "entries": [ { "tool": "translator", "audience": "everyone", "kind": "feature", "text": "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng." } ] }
  And danh sách tool hợp lệ ["app", "translator", "worklog-assistant"]
  When parseWhatsNewDraft đọc nội dung
  Then kết quả ok với đúng một mục giữ nguyên bốn thuộc tính
  And nội dung có BOM ở đầu cũng ok
  And 3 mục ok; tool "app" + audience "admin" + kind "fix" ok

Scenario: AC-2 Mục nháp "không có note" kèm lý do
  Given { "noNote": "Chỉ thêm kiểm tự động cho ghi chú, người dùng không thấy gì khác." }
  When parseWhatsNewDraft đọc
  Then kết quả ok, dạng không có note, giữ nguyên lý do
  And lý do có chữ "migration" hay "refactor" vẫn ok (lý do không bị kiểm từ cấm)
  When nội dung là { "noNote": "" }, { "noNote": "  có khoảng trắng đầu" }, lý do dài 301 ký tự, lý do có xuống dòng,
       {} hoặc có cả "entries" lẫn "noNote"
  Then kết quả lỗi, không ném

Scenario: AC-3 Mục sai bị từ chối, thông báo chỉ ra trường
  When parseWhatsNewDraft đọc nháp có: "entries": [] ; 4 mục ; tool "admin" ; tool "prompt-coach" ; audience "member" ;
       kind "chore" ; thiếu text ; text 9 ký tự ; text 201 ký tự ; text có "\n" ; text có khoảng trắng đầu/cuối ;
       text có ký tự "`", "<" hoặc ">" ; mục có trường thừa "link" ; nội dung không phải JSON
  Then mỗi trường hợp trả lỗi (không ném), danh sách vấn đề nêu đường dẫn trường (vd. "entries[0].tool"), JSON hỏng nêu "invalid_json"
  And thông báo lỗi không lặp lại toàn bộ nội dung file

Scenario: AC-4 Đợt phát hành hợp lệ và sai
  Given đợt { "id": "2026-12-30-release-notes", "date": "2026-12-30", "publish": true, "stories": ["130", "120a"], "entries": [ <2 mục hợp lệ> ] }
  When parseWhatsNewBatch đọc
  Then kết quả ok
  And publish false với "entries": [] ok; publish true với 6 mục ok
  When đợt có: publish true và "entries": [] ; 7 mục ; "stories": [] ; "stories" trùng ["130","130"] ; story "13" hoặc "abc" ;
       id "2026-12-31-x" với date "2026-12-30" ; id có chữ hoa hoặc dấu cách ; id dài 61 ký tự ; date "2026-02-30" ;
       publish là chuỗi "true" ; trường thừa ; một mục có từ cấm
  Then mỗi trường hợp trả lỗi kèm đường dẫn trường, không ném

Scenario: AC-5 Danh sách từ cấm (G5) bắt từ kỹ thuật, không bắt nhầm chữ của UI
  Given forbiddenTermsIn(text)
  Then mọi từ trong WHATS_NEW_FORBIDDEN_TERMS, viết hoa/thường lẫn lộn, đứng trong một câu tiếng Việt đều bị bắt (mỗi từ một ca)
  And các mẫu bị bắt: "xem file inbox-sections.ts", "trong apps/app/src", "gọi /api/issues", "hàm groupInboxRows",
      "cột created_at", "đã sửa (112)"
  And các câu sau không bị bắt: "Chọn API (LiteLLM) trong Cài đặt AI", "Bấm Kiểm thử để kiểm key AI", "Xem báo cáo (report) tuần",
      "Giờ T2/T6 hiện đủ", "Mở Inbox trên GitHub", "Nhập token Jira của bạn"
  And kết quả nêu từ hoặc mẫu bị bắt
  And parseWhatsNewDraft và parseWhatsNewBatch trả lỗi khi text của bất kỳ mục nào chứa từ cấm, vấn đề nêu vị trí mục và từ

Scenario: AC-6 Quy tắc "chưa phát hành"
  Given nháp 130 (có ghi chú), 131 (có ghi chú), 132 (không có note), 133 (có ghi chú)
  And đợt A (publish true) gom ["130"], đợt B (publish false) gom ["131"]
  When unreleasedStories(drafts, batches)
  Then kết quả là ["133"]
  And khi không có đợt nào: ["130", "131", "133"]; khi không có nháp nào: []

Scenario: AC-7 Kiểm chéo đợt ↔ nháp
  Given các nháp và đợt (đã parse) đưa vào batchReferenceProblems
  When một đợt gom story "140" không có nháp
  Then có vấn đề nêu id đợt và "140" không có nháp
  When một đợt gom story "132" là nháp không có note
  Then có vấn đề nêu id đợt và "132" không có ghi chú để gom
  When story "130" nằm trong hai đợt A và B
  Then có vấn đề nêu "130" và cả hai id
  When mọi tham chiếu đúng
  Then danh sách vấn đề rỗng

Scenario: AC-8 Kiểm toàn repo trong pnpm verify
  Given cây repo thật
  When chạy scripts/whats-new/whats-new-files.test.ts
  Then mọi docs/features/*/whats-new.json hợp lệ, mọi apps/app/whats-new/*.json hợp lệ (id = tên file), không có vấn đề chéo (AC-7),
       không hai thư mục story cùng số cùng có whats-new.json
  And danh sách tool hợp lệ lấy từ WHATS_NEW_TOOLS của server/tool-catalog.ts
  And thư mục apps/app/whats-new vắng được tính là không có đợt nào (test không đỏ)
  And test quét được ít nhất một nháp (không pass rỗng)
  And khi đỏ, thông báo gom mọi vấn đề, mỗi dòng nêu đường dẫn file tương đối gốc repo + đường dẫn trường

Scenario: AC-9 Đọc thư mục đợt có file lỗi (dùng lại ở 125)
  Given thư mục tạm có: a.json nội dung hợp lệ nhưng id "2026-12-30-a" khác tên file; 2026-12-30-b.json hợp lệ; 2026-12-31-c.json JSON hỏng; ghi-chu.txt
  When readWhatsNewBatchDir(thư mục, tool hợp lệ)
  Then batches chỉ gồm đợt "2026-12-30-b"; problems gồm a.json (id khác tên file) và 2026-12-31-c.json (invalid_json); ghi-chu.txt bị bỏ qua
  And hàm không ném, không ghi log
  When thư mục không tồn tại
  Then batches rỗng, problems rỗng
  And WHATS_NEW_BATCH_DIR trỏ tới apps/app/whats-new của cây mã nguồn (không phụ thuộc cwd)

Scenario: AC-10 Một schema dùng chung, đúng ranh giới kiến trúc
  Then context whats-new nằm ở contexts/ gốc dưới apps/app/src và có trong PLATFORM_CONTEXTS của luật L12
  And domain/ của whats-new không import zod, node:fs, node:path hay file ngoài domain của nó (luật mới, không pass rỗng)
  And whats-new (kể cả test) không import tools/, server/, test-harness/, context khác
  And WHATS_NEW_TOOLS bằng ["app", ...id của GRANTABLE_TOOLS] theo thứ tự, không chứa "admin"
  And test ở scripts/whats-new chỉ gọi hàm export của context (không tự viết lại luật kiểm)

Scenario: AC-11 Story 122 dùng chính định dạng của mình
  Then docs/features/122-whats-new-format/whats-new.json tồn tại, là nháp "không có note" kèm lý do, và qua AC-8
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/whats-new/infrastructure/whats-new-schema.test.ts` |
| AC-2 | unit | cùng file AC-1 |
| AC-3 | unit | cùng file AC-1 (+ luật text ở `apps/app/src/contexts/whats-new/domain/whats-new.test.ts`) |
| AC-4 | unit | cùng file AC-1 (+ luật id/date ở `domain/whats-new.test.ts`) |
| AC-5 | unit | `apps/app/src/contexts/whats-new/domain/forbidden-terms.test.ts` + một ca trong `whats-new-schema.test.ts` |
| AC-6 | unit | `apps/app/src/contexts/whats-new/domain/release-rules.test.ts` |
| AC-7 | unit | cùng file AC-6 |
| AC-8 | unit (nội dung repo) | `scripts/whats-new/whats-new-files.test.ts` |
| AC-9 | unit (thư mục tạm) | `apps/app/src/contexts/whats-new/infrastructure/whats-new-files.test.ts` |
| AC-10 | unit (kiến trúc) | `apps/app/src/architecture.test.ts` (L12 + khối luật mới, tên tiếp theo L17) + ca `WHATS_NEW_TOOLS` trong `apps/app/src/server/tool-catalog.test.ts` (nếu chưa có file thì tạo) |
| AC-11 | unit (nội dung repo) | cùng file AC-8 |

**E2E:** không cần. 122 không có màn hình, route hay hành vi người dùng; `e2e/specs/**` không đổi, không chạy `pnpm e2e:lock`. Đọc đợt + lọc + modal được khoá bằng e2e ở 125/126 (fixture đợt giả qua harness của 125).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft 122): **Có gì mới** (context, `whats-new`), **Mục Có gì mới** (`WhatsNewEntry`), **Đối tượng của mục** (`WhatsNewAudience`: `everyone` | `admin`), **Loại mục** (`WhatsNewEntryKind`: `feature` | `fix`), **Mục nháp Có gì mới** (`WhatsNewDraft`, file `whats-new.json` trong thư mục story), **Không có note** (`noNote`), **Đợt phát hành** (`WhatsNewBatch`), **Cờ phát hành** (`WhatsNewBatch.publish`), **Chưa phát hành** (`unreleasedStories`), **Từ cấm Có gì mới** (`WHATS_NEW_FORBIDDEN_TERMS`, `forbiddenTermsIn`). Dấu đã xem, Mốc Có gì mới: 125 thêm.
- Tên code tránh `Release…` (đã là `Release` của ADR-0026) và `Draft` trần (đã là `WorklogDraft`): dùng tiền tố `WhatsNew` (epic mục 10 "Đề xuất thuật ngữ" gợi ý `ReleaseBatch` hoặc `WhatsNewBatch`; chọn `WhatsNew…` cho đồng bộ với tên context).
- Aggregate / invariant / event: không aggregate lưu DB, không event. Invariant (kiểm bằng test): mục hợp lệ theo D-2; không mục nào chứa từ cấm; một story trong tối đa một đợt; đợt chỉ gom nháp có ghi chú tồn tại; `id` đợt = tên file.
- Port mới hoặc đổi: không port. Danh sách tool hợp lệ truyền vào hàm kiểm như dữ liệu (`WHATS_NEW_TOOLS`, mẫu `GRANTABLE_TOOLS` → Identity).
- ADR: **ADR-0059 (Proposed)** "Có gì mới: định dạng Mục nháp và Đợt phát hành, quy tắc chưa phát hành" (`docs/architecture/adr/0059-whats-new-format.md`); phần đọc lúc khởi động, file lỗi, dấu đã xem, mốc tài khoản, rollback, cấm lộ "ai đã xem" ghi là **để 125 bổ sung**.
- Docs domain đã sửa ở bước phân tích: `docs/domain/ubiquitous-language.md` (thuật ngữ draft), `docs/domain/context-map.md` (dòng context Có gì mới), `docs/domain/bounded-contexts/whats-new.md` (mới, draft).

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Server đọc đợt lúc khởi động, lọc theo quyền tool/đối tượng/mốc, dấu đã xem, route, migration, harness/fixture e2e (125).
- Agent soạn nháp, bước trong `/feature`, mục "Có gì mới" trong template PR (123); agent/cách gọi gom đợt (124); bước trong `/bugfix`, `/campaign` (127).
- Kiểm G4 "mọi story ✅ có nháp" (128). Ở 122 nháp là tuỳ chọn (trừ chính 122).
- Modal (126), báo bản mới cho tab cũ (129).
- Liên kết tới màn hình, ảnh minh hoạ (giai đoạn 2 của epic); lối thoát cho từ cấm theo từng mục.
- Viết nháp bù cho các story đã ✅ trước 122.

## Câu hỏi mở
Chiến dịch release-notes uỷ quyền toàn bộ cho orchestrator; mỗi câu có **khuyến nghị** để chấp nhận. Không câu nào chặn.
- [x] 1. Định dạng file: JSON (zod kiểm thẳng, không thêm dependency) hay Markdown có front-matter (cần thư viện YAML)? **Khuyến nghị: JSON** (D-2).
- [x] 2. Vị trí đợt: `apps/app/whats-new/<id>.json` hay `docs/whats-new/<id>.json`? **Khuyến nghị: `apps/app/whats-new/`** (nội dung chạy của app, đọc theo `import.meta.url`; D-1).
- [x] 3. Vị trí nháp: `docs/features/<NNN-slug>/whats-new.json` (cạnh spec) hay thư mục phẳng `docs/whats-new/drafts/<NNN>.json`? **Khuyến nghị: cạnh spec** (gợi ý của epic; số lấy từ tên thư mục).
- [x] 4. Tên code: tiền tố `WhatsNew…` (`WhatsNewEntry`, `WhatsNewDraft`, `WhatsNewBatch`) hay `ReleaseNoteDraft`/`ReleaseBatch`? **Khuyến nghị: `WhatsNew…`** (tránh trùng `Release` của ADR-0026, khớp tên context).
- [x] 5. Giá trị `tool` cho mục chung: `"app"` (đúng `APP_TOOL`) và không cho `"admin"` (mục khu Quản trị = `app` + `admin`)? **Khuyến nghị: đúng vậy.**
- [x] 6. Đợt có được gom nháp "không có note" không? **Khuyến nghị: không** (lỗi ở AC-7; nháp không có note không bao giờ "chưa phát hành", không cần gom).
- [x] 7. Giới hạn: nháp 1–3 mục; đợt phát hành 1–6 mục, đợt bỏ qua 0–6; `text` 10–200 ký tự; `noNote` 10–300 ký tự? **Khuyến nghị: nhận**; 2–4 điểm là hướng dẫn cho agent gom, không phải luật schema.
- [x] 8. Từ cấm chỉ áp cho `text` của mục, không cho lý do `noNote`? **Khuyến nghị: đúng vậy** (lý do không hiện cho người dùng).
- [x] 9. Danh sách từ cấm ban đầu theo D-6, không có lối thoát theo mục? **Khuyến nghị: nhận**; chặn nhầm thì sửa danh sách trong PR, ghi lý do vào ADR.
- [x] 10. 122 tự có nháp "không có note"? **Khuyến nghị: có** (dogfood + test toàn repo không pass rỗng).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(whats-new): … (122)`; `pnpm test` xanh sau mỗi bước.)
1. **Domain: kiểu + luật mục + từ cấm (AC-3 phần text, AC-4 phần id/date, AC-5):** `contexts/whats-new/domain/whats-new.ts`, `forbidden-terms.ts` + test. Hàm trả vấn đề, không ném.
2. **Domain: quy tắc chưa phát hành + kiểm chéo (AC-6, AC-7):** `domain/release-rules.ts` + test.
3. **Danh mục tool + schema zod (AC-1..AC-5):** `WHATS_NEW_TOOLS` ở `server/tool-catalog.ts` (+ test); `infrastructure/whats-new-schema.ts` (`parseWhatsNewDraft`, `parseWhatsNewBatch`, bỏ BOM, `invalid_json`, đường dẫn trường trong vấn đề) + test.
4. **Bộ đọc file (AC-9):** `infrastructure/whats-new-files.ts` (`WHATS_NEW_BATCH_DIR`, `readWhatsNewBatchDir`, `readWhatsNewDrafts`) + test trên thư mục tạm.
5. **Kiểm toàn repo + nháp của 122 (AC-8, AC-11):** `scripts/whats-new/whats-new-files.test.ts`; `docs/features/122-whats-new-format/whats-new.json` (`noNote`). Chưa tạo `apps/app/whats-new/` (chưa có đợt).
6. **Kiến trúc (AC-10):** thêm `"whats-new"` vào `PLATFORM_CONTEXTS` (L12); khối luật mới trong `architecture.test.ts` (domain whats-new không import zod/`node:*`/ngoài domain; whats-new không import `tools/`, `server/`, `test-harness/`, context khác; không pass rỗng).
7. **Docs:** ADR-0059 → Accepted + "Ghi nhận khi triển khai"; `apps/app/src/CLAUDE.md` (bản đồ thư mục: `contexts/whats-new/`, `apps/app/whats-new/`, `WHATS_NEW_TOOLS` trong dòng `server/tool-catalog.ts`); `docs/domain/bounded-contexts/whats-new.md`, `ubiquitous-language.md`, `context-map.md` bỏ chữ "draft", thêm đường dẫn code thật; `docs/features/README.md` thêm một dòng về `whats-new.json` (định dạng ở ADR-0059). Cập nhật roadmap ✅ do orchestrator.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec draft, 11 AC (không UI, không e2e mới: chỉ unit + kiểm nội dung repo), 10 câu hỏi mở kèm khuyến nghị (không câu nào chặn); ADR-0059 nháp (Proposed, phần server để 125); thêm thuật ngữ draft vào `ubiquitous-language.md`, dòng context Có gì mới vào `context-map.md`, tạo `bounded-contexts/whats-new.md` (draft) |
| GATE 1 | 2026-12-22 | orchestrator duyệt theo quyền uỷ toàn bộ của campaign release-notes: nhận cả 10 khuyến nghị ở "Câu hỏi mở" |
| 2 Design | 2026-12-22 | bỏ qua: Cần UI = không |
| 3 Khoá hành vi | 2026-12-22 | bỏ qua: không có hành vi người dùng; e2e khoá ở 125/126. AC khoá bằng unit test |
| 4 Implement | 2026-12-22 | implementer: 7 bước TDD, mỗi bước một commit `feat(whats-new): … (122)`; context `apps/app/src/contexts/whats-new` (domain: kiểu, luật, từ cấm, chưa phát hành, kiểm chéo; infrastructure: schema zod, bộ đọc file), `WHATS_NEW_TOOLS`, test toàn repo `scripts/whats-new/`, nháp `noNote` của 122, luật kiến trúc L18, docs + ADR-0059 Accepted. Lệch nhỏ: thêm `whats-new` vào `PLATFORM_CONTEXTS` ngay bước 1 (không thì L12 đỏ từ bước 1); `batchReferenceProblems` trả vấn đề có cấu trúc `{ story, batchIds, message }` để gắn dòng lỗi với file (ghi ở ADR-0059 "Ghi nhận khi triển khai"). `pnpm typecheck` + `pnpm test` xanh |
| 6 Review | 2026-12-22 | reviewer: APPROVE kèm 3 điểm nên sửa, đã sửa (implementer): (1) dòng lỗi AC-8 dời vào `whatsNewRepoProblems` (`infrastructure/whats-new-files.ts`) + unit test trên thư mục tạm (nháp lỗi, đợt lỗi, vấn đề chéo), `scripts/whats-new/` chỉ gọi và mong `[]`; (2) mẫu số story trong ngoặc không bắt mã HTTP 400–599 ("(401)"); (3) bỏ `pull request` khỏi từ cấm (chữ UI), giữ `PR` (D-6 cập nhật, lý do ở ADR-0059). Nit: ranh giới thêm `\p{M}` + test khoá lựa chọn không dùng `\b`; cắt giá trị `tool` sai còn 40 ký tự; mục không phải object báo tiếng Việt; thuật ngữ nháp trong `ubiquitous-language.md`; dời dòng `../whats-new/` trong `apps/app/src/CLAUDE.md` |
| 7 Đóng | 2026-12-22 | CI verify (cả e2e) xanh trên bc2b3c7b; typecheck + 7498 unit + khoá e2e xanh trên e7695c89; roadmap ✅. Không tạo PR mới: chung PR #40 của campaign |
