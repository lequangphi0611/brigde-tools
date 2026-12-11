# 087 — Kho bí mật dùng chung ở kernel: niêm phong + khoá chủ theo loại bí mật và chủ thể

- Trạng thái: done
- Tool: platform (kernel `shared/` dùng chung; người dùng: Kho bí mật AI ngay, worklog-assistant từ 089)
- Context: kernel kỹ thuật `shared/` (port + adapter mới) + **Kho bí mật AI** (`contexts/ai-secrets/`: chuyển sang dùng kernel, không đổi hành vi). Không đổi `packages/ai-core`, `packages/core-translate`, Identity & Access, translator. Không migration, không route, không harness mới
- Cần UI: **không** (roadmap ghi UI "–"; story chỉ dời code và thêm kiểm tương thích; không màn hình, không route, không đổi API)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` mục "Platform — kho bí mật dùng chung" (dòng 087, cỡ S, phụ thuộc 067 merge), "Xong khi", checklist nghiệm thu MVP dòng 2, "ADR cần viết" mục 1, Nhật ký 2026-12-11 (bỏ 085, dời 086, làm 087 → 092 trước, 073 sau 094). `docs/product/tools/worklog-assistant/vision.md` Nhật ký GATE 2 mục (3) và 10.4 (một file khoá chủ, AAD tương thích 067, `ai-secrets` và worklog cùng dùng, mất khoá chủ áp mọi loại). Spec 067 (D-2 khoá chủ, D-3 niêm phong, AC-13, AC-15, AC-20), ADR-0040. Spec 073 (draft, làm sau 087): phản biện mục 12.

## User story
Là người phát triển các tool của Bridge Tools, tôi muốn phần niêm phong (AES-256-GCM) và khoá chủ của Kho bí mật AI nằm ở kernel `shared/` với ngữ cảnh niêm phong tổng quát (**loại bí mật + chủ thể**), để worklog-assistant (089) lưu Jira PAT bằng cùng một khoá chủ mà không import context `ai-secrets`, trong khi key và base URL AI đã lưu từ 067 vẫn mở được như cũ.

## Hiện trạng (dữ kiện, đọc repo ngày 2026-12-11, nhánh `claude/code-run-oxqlbq`)
- 067 **đã merge vào `main`** (PR #36, merge `7735645`; spec 067 "done"). Mã cần dời nằm trong `contexts/ai-secrets/`:
  - port `application/secret-cipher.port.ts` (`SealContext { field: "token" | "base_url"; owner: AiKeyOwner }`, `OpenFailure`, `OpenResult`, `SealOutcome`, `SecretCipher`), `application/master-key-store.port.ts` (`MasterKey`, `MasterKeyRead`, `MasterKeyEnsured`, `MasterKeyStoreError`, `MasterKeyStore`);
  - adapter `infrastructure/aes-gcm-secret-cipher.ts` (AAD dựng cứng `bt-ai:v1:${field}:${owner}`; chuỗi lưu `v1:<keyId>:<iv>:<ct>:<tag>` base64url chuẩn; nhận `random` tiêm được), `file-master-key-store.ts` (`MASTER_KEY_FILE_NAME = "ai-master.key"`, nội dung `bt-master-v1:<base64 32 byte>`), `in-memory-master-key-store.ts` (fake điều khiển được), `master-key-id.ts` (`keyId` = 8 hex đầu sha256);
  - test `aes-gcm-secret-cipher.test.ts` (067 AC-15), `file-master-key-store.test.ts` (067 AC-13), `ai-secrets-at-rest.test.ts` (067 AC-14, 073 AC-15 dùng lại);
  - fake application `application/testing/fake-secret-store.ts` (`FakeCipher` cài `SecretCipher` theo `{ field, owner }`).
- Người dùng ngoài context: `composition-root.ts` (một `MasterKeyStore` mỗi nhánh: `FileMasterKeyStore(<dataDir>/secrets)` thật, `InMemoryMasterKeyStore` fake dùng chung với harness; `readOnlyMasterKeys` cho bộ chọn engine), `cli/ai-check/run-ai-check.ts` + `testing/seed-ai-store.ts`, `test-harness/ai-secrets.ts` (`POST /__test__/ai-secrets/master-key`), `server/app.test.ts`, `server/ai/ai-settings-api.test.ts`, `composition-root.ai-provider-probe.wiring.test.ts`, `translation-engine-selector.wiring.test.ts` (`MASTER_KEY_FILE_NAME`).
- Ngữ cảnh AI dựng ở `application/ai-secrets.ts`: `BASE_URL_CONTEXT = { field: "base_url", owner: "app" }`, `tokenContext(owner)`. 073 (draft) dựa vào `tokenContext(owner)` và AAD `bt-ai:v1:token:user:<id>`.
- Luật kiến trúc (`architecture.test.ts`): L1 `shared/` không import `contexts/`, `tools/`…; L3 `tools/` không import `contexts/` gốc (đã chặn tool import `ai-secrets`); L12 `PLATFORM_CONTEXTS = ["identity-access", "ai-secrets"]`; L15 `cli/ai-check/` được import `shared/`. ADR-0028 dòng 62: tool dùng năng lực nền tảng **chỉ qua port ở `shared/ports`**, adapter nối ở composition root.
- Dòng log `[ai-secrets]` (`MASTER_KEY_CREATED keyId=…`, `MASTER_KEY_SET_ASIDE`, `FAIL … code=…`) do use case AI ghi từ `SealOutcome.masterKey`; kernel không log.
- **Chưa có bằng chứng 067 đã chạy thật trên máy công ty:** mục "Kiểm kho bí mật AI (067, AC-20)" trong `docs/spikes/diagnose.md` không có dòng kết quả; Workflow log 067 ghi "Còn kiểm tay AC-20 trên Windows". → Cần kiểm chứng (Câu hỏi 7).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng GATE 2 mục (3) và 10.4 của vision: một kho, một khoá chủ, `ai-secrets` và worklog cùng dùng. 073 không đụng định dạng niêm phong (phản biện 12 của 073), nên thứ tự 087 trước 073 (nhật ký 2026-12-11) không xung đột: implementer 073 chỉ đổi đường import, `tokenContext(owner)` giữ tên.
2. **Rủi ro chính là đổi byte AAD hoặc định dạng âm thầm.** Sai một byte AAD (vd `bt-ai:v1:token:app` thành `bt-ai:v1:ai:token:app`) thì mọi key/base URL đã lưu chuyển "cần nhập lại" ngay sau deploy, test hiện có vẫn xanh vì chúng niêm phong rồi mở bằng cùng code. Chặn bằng **fixture sinh từ code 067 trước khi dời** + kiểm niêm phong lại với IV cố định ra **đúng chuỗi fixture** (AC-1, AC-2), không chỉ "mở được".
3. **Rollback phải an toàn hai chiều.** Sau 087, admin thay key rồi rollback về bản trước 087: code cũ phải mở được giá trị do kernel niêm phong. Định dạng giữ nguyên byte nên đúng; AC-2 khoá điều này, bảng kiểm Windows có bước rollback.
4. **Tên file `ai-master.key` nghe như "chỉ của AI".** Đổi tên = bước chuyển trên máy thật (dời file, xử lý cả hai file tồn tại, rollback về bản tìm tên cũ). Roadmap cho phép giữ tên. Đề xuất **giữ tên và vị trí**, ghi rõ trong ADR/README vận hành là khoá chủ của **mọi** bí mật (Câu hỏi 2).
5. **Kernel không được biết tool.** "Loại bí mật" là chuỗi do context chủ khai, kernel chỉ kiểm dạng; danh sách loại đang dùng ghi ở ubiquitous language + ADR-0043, không phải hằng trong `shared/` (Câu hỏi 3). Thiếu kiểm tự động trùng không gian tên là rủi ro nhỏ (2 người dùng), chấp nhận cho cỡ S.
6. **Cỡ S giữ được** vì không thêm hành vi: dời 4 file + 2 port, thêm kiểu ngữ cảnh tổng quát, một hàm ánh xạ ngữ cảnh AI, fixture + 4 test nhỏ, sửa import ở ~10 file, docs. Không có repository chung, không bảng, không log mới. Nếu phình: cắt AC-4 (kiểm dạng ngữ cảnh) xuống một test, không cắt AC-1, AC-2, AC-5.
7. **Không có e2e mới.** Hành vi người dùng không đổi; e2e 067/068/071/072 đã khoá (không sửa `e2e/specs/**`, không relock) là lưới an toàn, kèm unit/integration cho phần dời.
8. **"Mất khoá chủ áp mọi loại"** đúng tự nhiên khi composition root dựng **một** `MasterKeyStore` + **một** `SecretCipher` mỗi process và đưa cho mọi người dùng (AC-5, AC-9). Harness `POST /__test__/ai-secrets/master-key` giữ tên, tác động mọi loại (Câu hỏi 5).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Ngữ cảnh niêm phong tổng quát và AAD
- Kernel định nghĩa:
  - **Loại bí mật** `SecretKind = { namespace, field }`: `namespace` khớp `^[a-z][a-z0-9-]{0,31}$`, `field` khớp `^[a-z][a-z0-9_]{0,31}$` (không `:`, không chữ hoa, không khoảng trắng).
  - **Chủ thể bí mật** `subject`: 1–128 ký tự ASCII nhìn thấy được (0x21–0x7E), được có `:` (vd `app`, `user:7`).
  - **Ngữ cảnh niêm phong** `SealContext = { kind: SecretKind, subject }`; AAD = `bt-<namespace>:v1:<field>:<subject>` (UTF-8). `namespace` và `field` không có `:`, `subject` đứng cuối, nên hai ngữ cảnh khác nhau luôn cho AAD khác nhau.
- Ngữ cảnh sai dạng là **lỗi lập trình**: `seal` và `open` ném (không phải ca nghiệp vụ), không niêm phong, không trả bản rõ.
- AI ánh xạ: `{ kind: { namespace: "ai", field: "token" | "base_url" }, subject: <AiKeyOwner> }` → AAD **giữ nguyên byte** `bt-ai:v1:<field>:<owner>`. `BASE_URL_CONTEXT`, `tokenContext(owner)` giữ tên trong `application/ai-secrets.ts`, chỉ đổi kiểu trả về.
- Phương án đã cân nhắc: kernel nhận AAD dạng chuỗi mờ do người gọi dựng (đơn giản hơn) → bị loại: kernel không bảo đảm được tiền tố riêng cho từng loại, người gọi mới dễ dựng AAD trùng (Câu hỏi 1).

### D-2. Chỗ đặt trong kernel
- Port: `shared/ports/secret-cipher.port.ts` (`SealedSecret`, `SecretKind`, `SealContext`, `OpenFailure`, `OpenResult`, `SealOutcome`, `SecretCipher`) và `shared/ports/master-key-store.port.ts` (nguyên nội dung port 067, gồm `MasterKeyStoreError`). Hàm thuần dựng/kiểm AAD (vd `sealAad(context)`) đặt cạnh port hoặc thành file kernel thuần như `shared/project-scope.ts`; implementer chọn, miễn domain/application import được.
- Adapter: `shared/infrastructure/secrets/` gồm `aes-gcm-secret-cipher.ts`, `file-master-key-store.ts`, `in-memory-master-key-store.ts`, `master-key-id.ts` (dời nguyên, đổi AAD sang `sealAad`). Test AC-13/AC-15 của 067 đi theo file (đổi ngữ cảnh sang loại thử `test-a`, `test-b`).
- `contexts/ai-secrets/` xoá hai port và bốn adapter cũ, **không để file re-export** (một đường import duy nhất). Giữ ở context: `ai-secrets-at-rest.test.ts` (tích hợp của context, 073 trỏ tới), fixture tương thích 067 (AC-1, AC-2), `FakeCipher` (đổi sang ngữ cảnh mới). `SealedSecret` của domain AI thành bí danh kiểu của kernel.
- Không repository chung: mỗi context giữ bảng và cột niêm phong của mình (worklog 089 có bảng riêng).

### D-3. Khoá chủ: một file, không đổi tên, không đổi vị trí
- `<dataDir>/secrets/ai-master.key`, định dạng `bt-master-v1:<base64>`, mọi quy tắc 067 giữ nguyên (tạo lười `wx` + fsync, không ghi đè, dời file hỏng, đọc mỗi lần, `keyId`).
- Composition root dựng **một** `MasterKeyStore` và **một** `SecretCipher` cho mỗi process (thật: `FileMasterKeyStore(<dataDir>/secrets)`; fake: một `InMemoryMasterKeyStore` dùng chung với harness) và đưa cùng instance cho mọi người dùng (067 nay, 089 sau). `ai-check` và bộ chọn engine giữ bọc chỉ đọc như cũ.

### D-4. Log
- Kernel không log. `SealOutcome.masterKey` giữ nguyên để người gọi tự ghi dòng của mình. Dòng `[ai-secrets]` không đổi một byte. Khi 089 niêm phong PAT và vô tình tạo khoá chủ, 089 ghi dòng với tiền tố của nó (Câu hỏi 4).

## Acceptance criteria
Không UI. Mọi AC khoá bằng unit/integration (Vitest) và bảng kiểm tay; e2e đã khoá của 067/068/071/072 phải xanh mà không sửa `e2e/specs/**`.

```gherkin
Scenario: AC-1 Giá trị niêm phong theo định dạng 067 vẫn mở được (fixture)
  Given fixture sinh bằng code 067 TRƯỚC khi dời: nội dung file khoá chủ tổng hợp (32 byte cố định, không phải khoá thật),
        keyId tương ứng, và ba chuỗi niêm phong: token chủ "app", token chủ "user:7", base URL chủ "app" (bản rõ tổng hợp)
  When ghi nội dung khoá vào <thư mục tạm>/secrets/ai-master.key
  And mở ba chuỗi bằng FileMasterKeyStore + AesGcmSecretCipher của kernel với ngữ cảnh AI (tokenContext / BASE_URL_CONTEXT)
  Then cả ba trả { ok: true } với đúng bản rõ của fixture
  And keyId đọc từ file bằng keyId của fixture

Scenario: AC-2 AAD và định dạng của dữ liệu AI giữ nguyên byte (an toàn khi rollback)
  Given khoá chủ và IV cố định của fixture (random tiêm vào AesGcmSecretCipher)
  When kernel niêm phong lại ba bản rõ của fixture với ngữ cảnh AI tương ứng
  Then mỗi chuỗi niêm phong bằng đúng từng ký tự chuỗi trong fixture
  And giải mã độc lập bằng node:crypto với AAD gõ tay "bt-ai:v1:token:app", "bt-ai:v1:token:user:7", "bt-ai:v1:base_url:app" ra đúng bản rõ

Scenario: AC-3 Loại bí mật và chủ thể khác nhau không mở chéo được
  Given một giá trị niêm phong với loại { namespace: "test-a", field: "secret" } chủ thể "user:7"
  When mở với loại { namespace: "test-b", field: "secret" }, hoặc field "other", hoặc chủ thể "user:8", hoặc ngữ cảnh AI token chủ "user:7"
  Then mọi lần mở trả { ok: false, reason: "unreadable" }, không ném, không trả bản rõ
  And giá trị AI token chủ "user:7" mở bằng loại "test-a" cũng trả unreadable

Scenario: AC-4 Ngữ cảnh sai dạng bị chặn
  Given namespace rỗng, có ":", có chữ hoa hoặc khoảng trắng, dài quá 32; field có ":" hoặc "-"; subject rỗng, có khoảng trắng, ký tự điều khiển hoặc dài quá 128
  When seal hoặc open với ngữ cảnh đó
  Then ném lỗi lập trình (không phải OpenResult), seal không gọi MasterKeyStore.ensure (không tạo khoá chủ), thông điệp lỗi không chứa bản rõ
  And ngữ cảnh AI hiện có (token/base_url × app, user:<id>) đều hợp lệ

Scenario: AC-5 Một khoá chủ cho mọi loại bí mật
  Given một FileMasterKeyStore trên thư mục tạm và một AesGcmSecretCipher
  When niêm phong một giá trị AI và một giá trị loại "test-a"
  Then hai chuỗi mang cùng keyId; thư mục secrets chỉ có đúng một file "ai-master.key"
  When file khoá chủ bị xoá
  Then mở cả hai trả master_key_missing
  When niêm phong lại một giá trị loại "test-a"
  Then khoá mới được tạo đúng một lần (created = true) và giá trị AI cũ vẫn master_key_mismatch (cần nhập lại), không lỗi app

Scenario: AC-6 Tên, vị trí, định dạng file khoá chủ không đổi
  Given dataDir có file secrets/ai-master.key do code 067 tạo (fixture AC-1)
  When app (nhánh thật, dựng qua composition root trên dataDir tạm) khởi động rồi niêm phong/mở
  Then không tạo file khoá mới, không đổi tên, không dời file; dòng "[ai-secrets] STATE baseUrl=set appKey=set" khi DB có giá trị fixture
  And file khoá mới (khi chưa có) vẫn tên "ai-master.key", nội dung bắt đầu "bt-master-v1:"

Scenario: AC-7 Kho bí mật AI không đổi hành vi
  When chạy toàn bộ test của contexts/ai-secrets, server/ai, cli/ai-check, wiring test của composition root và e2e 067, 068, 071, 072
  Then tất cả xanh; không file nào trong e2e/specs/ đổi (pnpm e2e:lock:check xanh)
  And các dòng [ai-secrets] (MASTER_KEY_CREATED, MASTER_KEY_SET_ASIDE, NEEDS_REENTRY, FAIL) giữ đúng chuỗi cũ
  And POST /__test__/ai-secrets/master-key { lost | corrupt } vẫn đưa key và base URL về needs_reentry

Scenario: AC-8 Ranh giới kernel được kiểm bằng test kiến trúc
  Then SecretCipher, MasterKeyStore chỉ được khai báo ở shared/ports/; lớp cài SecretCipher hoặc MasterKeyStore (không phải test, không phải FakeCipher) chỉ nằm ở shared/infrastructure/secrets/
  And contexts/ai-secrets/ (không phải test) import port kernel (luật không pass rỗng) và không còn file secret-cipher.port.ts, master-key-store.port.ts, aes-gcm-secret-cipher.ts, file-master-key-store.ts
  And không file nào dưới shared/ chứa chuỗi "bt-ai"; các file kernel bí mật (port, seal-aad, shared/infrastructure/secrets/) không chứa tên context/tool (kernel không biết loại AI)
  And L1 (shared/ không import contexts/, tools/) và L3 (tools/ không import contexts/ gốc, nên không import ai-secrets) vẫn xanh

Scenario: AC-9 Composition root dựng một khoá chủ, một cipher mỗi process
  Given nhánh fake và nhánh thật (dataDir tạm)
  Then mỗi nhánh dựng đúng một MasterKeyStore và một SecretCipher, Kho bí mật AI nhận cipher đó (wiring test, kiểm hành vi); adapter chỉ được dựng ở composition root, cli/ và kernel (luật L16)
  And ở nhánh fake, harness master-key tác động đúng instance mà cipher dùng

Scenario: AC-10 Bảng kiểm Windows: key cũ vẫn mở được sau deploy (tay, máy công ty)
  Given bản trước 087 đang chạy nền; ghi lại "067 đã lưu key thật trên máy này: có/không"
  And nếu chưa có: lưu base URL + key (thật hoặc thử) trên bản trước 087
  When deploy bản có 087
  Then "[ai-secrets] STATE baseUrl=set appKey=set"; Get-FileHash của ai-master.key không đổi; secrets\ chỉ có ai-master.key; không có MASTER_KEY_CREATED / MASTER_KEY_SET_ASIDE
  And pnpm -s ai-check (hoặc "Kiểm thử" trên trang Cài đặt AI) cho kết quả như trước deploy
  When thay key trên bản 087 rồi rollback về bản trước 087, rồi deploy lại 087
  Then sau mỗi bước STATE vẫn set/set
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | integration (file khoá thật trong thư mục tạm + cipher kernel) | `apps/app/src/contexts/ai-secrets/infrastructure/sealed-067-compat.test.ts` (fixture cạnh test, vd `testing/sealed-067.fixture.ts`) |
| AC-2 | unit (IV cố định, giải mã độc lập bằng `node:crypto`) | cùng file AC-1 |
| AC-3 | unit | `apps/app/src/shared/infrastructure/secrets/aes-gcm-secret-cipher.test.ts` (dời từ 067 AC-15) + một ca ngữ cảnh AI trong `sealed-067-compat.test.ts` |
| AC-4 | unit | test của hàm dựng AAD trong kernel + `aes-gcm-secret-cipher.test.ts` |
| AC-5 | integration (file thật, thư mục tạm) | `apps/app/src/shared/infrastructure/secrets/file-master-key-store.test.ts` (dời từ 067 AC-13, thêm ca hai loại) |
| AC-6 | integration (composition root nhánh thật, dataDir tạm) | `apps/app/src/composition-root.secret-cipher.wiring.test.ts` (mới) hoặc thêm ca vào `translation-engine-selector.wiring.test.ts` |
| AC-7 | test hiện có + e2e đã khoá | `contexts/ai-secrets/**/*.test.ts`, `server/ai/ai-settings-api.test.ts`, `cli/ai-check/*.test.ts`, `e2e/specs/067-ai-secret-store.spec.ts`, `e2e/specs/068-ai-settings-page.spec.ts`, `e2e/specs/071-ai-provider-switch.spec.ts`, `e2e/specs/072-provider-aware-diagnose.spec.ts` |
| AC-8 | unit (kiến trúc) | `apps/app/src/architecture.test.ts` (khối luật mới, đặt tên tiếp theo L15) |
| AC-9 | integration (wiring) | cùng file AC-6 |
| AC-10 | bảng kiểm tay | `docs/spikes/diagnose.md` (mục mới "Kiểm kho bí mật dùng chung (087)") |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm dạng draft): **Loại bí mật** (`SecretKind`), **Chủ thể bí mật** (`subject`), **Ngữ cảnh niêm phong** (`SealContext`, AAD `bt-<namespace>:v1:<field>:<subject>`), bảng **không gian tên bí mật đang dùng**. Dòng "Khoá chủ", "Niêm phong" chuyển context từ "Kho bí mật AI" sang "(kernel) / Kho bí mật AI".
- Aggregate / invariant / event: không đổi. Invariant mới của kernel: một khoá chủ cho mọi loại; AAD duy nhất theo (namespace, field, subject); ngữ cảnh sai dạng không niêm phong.
- Port mới hoặc đổi: `SecretCipher`, `MasterKeyStore` dời từ `contexts/ai-secrets/application/` xuống `shared/ports/`; `SealContext` đổi hình dạng (`{ kind: { namespace, field }, subject }`). Không port mới khác.
- ADR: **ADR-0043 (Proposed)** "Kho bí mật dùng chung ở kernel" (`docs/architecture/adr/0043-shared-secret-cipher-kernel.md`), **bổ sung** ADR-0040 (không thay: các quyết định AI-riêng của 0040 giữ nguyên).
- Docs domain đã sửa: `docs/domain/ubiquitous-language.md`, `docs/domain/bounded-contexts/ai-secrets.md` (mục Ports), `docs/domain/context-map.md` (quy tắc kernel).

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Lưu Jira PAT, bảng của worklog, loại bí mật `jira` (089 chốt tên và làm).
- Đổi tên/vị trí file khoá chủ, xoay khoá chủ, DPAPI (ADR-0040 "Để mở", giữ nguyên).
- Repository/bảng bí mật chung; dòng log `[secrets]` chung; đổi tên route harness `/__test__/ai-secrets/master-key`.
- Migration (không có). Đổi `packages/*`.
- Bất kỳ thay đổi hành vi nào của Kho bí mật AI, API 067/068/071, trang Cài đặt AI, `ai-check`.

## Câu hỏi mở
Chiến dịch `worklog-usable` uỷ quyền toàn bộ cho orchestrator; mỗi câu có **mặc định đề xuất**.
- [ ] 1. Hình dạng ngữ cảnh: `{ kind: { namespace, field }, subject }`, kernel dựng AAD `bt-<namespace>:v1:<field>:<subject>` và kiểm dạng (D-1), hay kernel nhận AAD chuỗi mờ do người gọi dựng? **Mặc định: kernel dựng và kiểm** (AI ánh xạ ra đúng byte 067; loại mới tự có tiền tố riêng).
- [ ] 2. Tên file khoá chủ: giữ `ai-master.key` hay đổi tên (kèm bước chuyển an toàn)? **Mặc định: giữ tên và vị trí**; ADR-0043 + README vận hành ghi rõ đây là khoá chủ của mọi bí mật; đổi tên để mở.
- [ ] 3. Đăng ký không gian tên: chỉ bảng trong ubiquitous language + ADR-0043, hay thêm test tự động chống trùng? **Mặc định: chỉ bảng** (2 người dùng; reviewer kiểm), thêm test khi có người dùng thứ ba.
- [ ] 4. Log khi khoá chủ được tạo bởi loại khác AI (089): kernel không log, mỗi context ghi bằng tiền tố của mình từ `SealOutcome.masterKey`? **Mặc định: đúng vậy**; 087 không thêm log.
- [ ] 5. Harness mất/hỏng khoá chủ: giữ `POST /__test__/ai-secrets/master-key` (đã tác động mọi loại vì cùng instance) hay đổi tên/thêm bí danh `/__test__/secrets/master-key`? **Mặc định: giữ nguyên ở 087**; 089 thêm bí danh nếu e2e của nó cần tên trung tính.
- [ ] 6. Chỗ đặt `InMemoryMasterKeyStore`: `shared/infrastructure/secrets/` (cạnh adapter thật, như 067 đặt ở `infrastructure/`) hay `shared/testing/`? **Mặc định: `shared/infrastructure/secrets/`** (nhánh fake của composition root dùng nó như một adapter).
- [ ] 7. **Cần kiểm chứng:** 067 đã chạy thật và lưu key trên máy công ty chưa (bảng kiểm 067 AC-20 chưa có kết quả)? Cách kiểm: trên máy công ty, `Test-Path "$env:LOCALAPPDATA\gh-issue-translator\secrets\ai-master.key"` và dòng `[ai-secrets] STATE` gần nhất trong `logs\app.log`. **Mặc định: bất kể câu trả lời, AC-1/AC-2 (fixture) là cổng tự động bắt buộc, và bảng kiểm AC-10 bắt buộc có bước "key cũ vẫn mở được sau deploy"**; nếu máy chưa có key thì lưu một key trên bản trước 087 rồi mới deploy. AC-10 không chặn merge 087 nhưng phải chạy **trước khi deploy 089** (từ 089 khoá chủ giữ thêm PAT của đồng nghiệp).
- [ ] 8. ADR: ADR-0043 mới bổ sung ADR-0040, hay sửa thẳng ADR-0040? **Mặc định: ADR-0043 mới (Proposed)**; khi implement thêm dòng "Bổ sung bởi ADR-0043" vào phần "Liên quan" của ADR-0040.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(shared): … (087)` / `refactor(ai-secrets): … (087)`; `pnpm test` xanh sau mỗi bước.)
1. **Fixture trước khi dời (AC-1, AC-2):** với code 067 hiện tại, sinh một lần (script tạm, không commit) khoá chủ tổng hợp 32 byte cố định + IV cố định → ba chuỗi niêm phong + `keyId`; commit fixture (`contexts/ai-secrets/infrastructure/testing/sealed-067.fixture.ts`) và `sealed-067-compat.test.ts` chạy trên code **hiện tại** (xanh). Bản rõ tổng hợp, không phải key/URL thật.
2. **Kernel port + hàm AAD (AC-4):** `shared/ports/secret-cipher.port.ts`, `shared/ports/master-key-store.port.ts`, hàm thuần dựng/kiểm AAD + test. Chưa ai dùng.
3. **Dời adapter (AC-3, AC-5):** chuyển `aes-gcm-secret-cipher.ts`, `file-master-key-store.ts`, `in-memory-master-key-store.ts`, `master-key-id.ts` + hai test sang `shared/infrastructure/secrets/`; cipher dựng AAD qua hàm kernel; test dùng loại thử `test-a`/`test-b`, thêm ca chéo loại và ca hai loại một khoá chủ.
4. **Chuyển Kho bí mật AI sang kernel:** `tokenContext`, `BASE_URL_CONTEXT` trả ngữ cảnh kernel (`namespace: "ai"`); `SealedSecret` thành bí danh; sửa `FakeCipher`, `ai-secrets-line.ts`, mọi import (composition root, `cli/ai-check`, `test-harness/ai-secrets.ts`, các test ở `server/`, wiring test); xoá port/adapter cũ, không re-export. AC-1/AC-2 phải xanh mà không sửa fixture (chỉ đổi import).
5. **Kiến trúc + wiring (AC-8, AC-9, AC-6):** khối luật mới trong `architecture.test.ts`; wiring test một khoá chủ/một cipher mỗi nhánh và khởi động nhánh thật trên dataDir có file khoá fixture.
6. **Docs:** ADR-0043 → Accepted + "Ghi nhận khi triển khai"; ADR-0040 thêm "Bổ sung bởi ADR-0043"; `apps/app/src/CLAUDE.md` (bản đồ thư mục: `shared/infrastructure/secrets/`, `shared/ports/` thêm hai port; mục `contexts/ai-secrets/` bỏ `AesGcmSecretCipher`, `FileMasterKeyStore`, `InMemoryMasterKeyStore`); `docs/domain/bounded-contexts/ai-secrets.md` + `ubiquitous-language.md` bỏ chữ "draft 087"; `docs/operations/README.md` mục Kho bí mật AI ghi "khoá chủ dùng cho mọi bí mật của app (AI, sau này Jira PAT)"; `docs/spikes/diagnose.md` mục "Kiểm kho bí mật dùng chung (087)" theo AC-10; sửa đường dẫn trong bảng "Khoá bằng" của spec 067 (AC-13, AC-15) và câu "chỉ đổi đường import" trong spec 073 nếu cần.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst: spec draft, 10 AC (không UI, không e2e mới), 8 câu hỏi mở kèm mặc định; ADR-0043 nháp (Proposed); thêm Loại bí mật / Chủ thể bí mật / Ngữ cảnh niêm phong vào ubiquitous language; cập nhật `bounded-contexts/ai-secrets.md`, `context-map.md` |
| GATE 1 | 2026-12-11 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 8 câu hỏi mở. Không UI, không e2e mới (bỏ bước 2, 3). |
| 4 Implement | 2026-12-11 | implementer, 6 bước 6 commit: (1) fixture 067 + `sealed-067-compat.test.ts` xanh trên code 067 **trước** khi dời (6e9acce); (2) port kernel + `shared/seal-aad.ts` (4d4b20c); (3) adapter `shared/infrastructure/secrets/` + test AC-3/4/5 (1bcdb0c); (4) Kho bí mật AI chuyển sang kernel, xoá port/adapter cũ, không re-export, fixture không đổi (4a84e5a); (5) `SecretKernel`/`Deps.secrets`, wiring test AC-6/AC-9, luật L16 (c2fdefe); (6) docs: ADR-0043 Accepted + ghi nhận, ADR-0040, CLAUDE.md backend, domain, vận hành, bảng kiểm AC-10 ở `docs/spikes/diagnose.md`. `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh; `pnpm e2e` không chạy được trong phiên cloud (không có trình duyệt Playwright), chạy ở CI của PR. AC-10 (kiểm tay Windows) chưa chạy: bắt buộc trước khi deploy 089 |
| 5 Verify | 2026-12-11 | orchestrator: typecheck, 3592 unit test, e2e lock check xanh; e2e trên CI PR #37 |
| 6 Review | 2026-12-11 | reviewer APPROVE, 0 must-fix. Sửa 2 should-fix: bỏ kiểm đếm chuỗi `new …(` trong wiring test, thay bằng luật L16 "adapter chỉ dựng ở composition root, cli/, kernel"; AC-8 sửa câu cho khớp (luật tên context/tool chỉ áp cho file kernel bí mật, vì file shared/ có sẵn đã nhắc translator…). Để lại 2 nit: `Deps.secrets` route với tới được; `seal` của use case nuốt `InvalidSealContextError` |
