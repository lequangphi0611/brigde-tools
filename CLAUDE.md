# CLAUDE.md

File này chỉ điều hướng và nêu luật bắt buộc; không ghi trạng thái hay danh sách story (sổ story: `docs/product/roadmap.md`). Giao tiếp với user bằng tiếng Việt.

## Dự án

**Bridge Tools**: app localhost (shell nhiều tool, tool registry, ADR-0017) chạy nền trên Windows. Chỉ mục sản phẩm: `docs/product/README.md`. Tool hiện có:

- `translator` (GH Issue Translator): theo dõi GitHub Projects v2 tiếng Nhật, dịch issue/comment sang tiếng Việt bằng `claude -p` local, toast Windows, UI đọc ở `localhost`. Hướng dẫn tool: `docs/product/tools/translator/README.md`.
- `worklog-assistant` (Worklog Assistant): log work hằng ngày lên Jira Server/DC hoặc Cloud bằng thông tin đăng nhập Jira của từng người, AI soạn nháp, người dùng xác nhận. Hướng dẫn tool: `docs/product/tools/worklog-assistant/README.md`.
- `prompt-coach` (Prompt Coach): review prompt Claude Code, chưa có code. Hướng dẫn tool: `docs/product/tools/prompt-coach/README.md`.
- `session-coach` (Session Coach): bot đọc session Claude Code, tìm chỗ vướng lặp lại, đề xuất sửa cấu hình harness. Hướng dẫn tool: `docs/product/tools/session-coach/README.md`.
- `todo` (Todo): bảng việc riêng của từng người, sticky theo chủ đề. Hướng dẫn tool: `docs/product/tools/todo/README.md`.

Vận hành (cài, chạy nền, deploy, rollback, log) trên Windows: `docs/operations/README.md`.

## Sửa gì → đọc gì

| Việc | Đọc |
|---|---|
| Một tool (màn hình, context, lệnh riêng; translator thêm bảng kiểm Windows) | `docs/product/tools/<tool>/README.md` |
| Phần dùng chung backend (server, sqlite, log, bus, CLI service) | `apps/app/src/CLAUDE.md`, `docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md` |
| Shell web, `shared/ui`, component, CSS | `apps/app/web/CLAUDE.md`, `docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md` |
| Thêm tool mới | ADR-0017, ADR-0028 (`docs/architecture/adr/`), skill `/roadmap` |
| Người dùng: vai, hoàn cảnh, phản hồi dùng thật | `docs/product/users.md` |
| Thuật ngữ, context, event | `docs/domain/ubiquitous-language.md`, `docs/domain/context-map.md`, `docs/domain/bounded-contexts/` |
| Harness, e2e | `docs/architecture/testing-harness.md` |
| Kiến trúc tổng, luật phụ thuộc | `docs/architecture/overview.md` |

Spec story: `docs/features/NNN-slug/spec.md` (số `NNN` chung toàn repo, dòng `Tool:` ghi tool sở hữu). Quyết định kiến trúc: `docs/architecture/adr/`.

## Lệnh

```bash
pnpm install
pnpm verify                         # cổng bắt buộc trước PR: typecheck, unit, lock, migration, bundle, e2e
pnpm typecheck                      # tsc từng workspace (server + web riêng)
pnpm test                           # Vitest, mọi *.test.ts (kể cả kiểm đường dẫn trong docs: scripts/docs)
pnpm test path/to/file.test.ts      # một file unit
pnpm test -t "tên test"             # một test theo tên
pnpm e2e                            # Playwright; tự build web và chạy app fake ở :4317
pnpm e2e e2e/specs/<file>.spec.ts   # một file e2e
pnpm tokens                         # sinh apps/app/web/src/styles/tokens.css từ tokens.json
pnpm dev                            # chạy app fake (APP_ADAPTERS=fake) dạng watch
pnpm start                          # nhánh adapter thật (cần GH_HOST, <dataDir>/config.json): xem hướng dẫn tool translator, mục "Lệnh riêng"
pnpm diagnose                       # kiểm các điểm rủi ro trên máy Windows thật: docs/spikes/diagnose.md
pnpm -s service <install|start|stop|restart|status|uninstall|deploy|rollback|user list|user reset-password>  # chạy nền (Windows): docs/operations/README.md
```

Lệnh riêng của translator (`translate-issue`, `translate-parity`, `github-check`, `toast-check`): hướng dẫn tool translator. Chẩn đoán LiteLLM: `pnpm -s litellm-check` (`docs/spikes/litellm-messages-api.md`); kiểm credential đã lưu của app: `pnpm -s ai-check` (cũng chạy trong `pnpm diagnose [--scheduler]`, `scripts/diagnose/README.md`).

## Kiến trúc tổng và luật bắt buộc

pnpm monorepo, TypeScript strict, ESM, import nội bộ có đuôi `.ts` (chạy bằng `tsx`).

- `packages/core-translate` dùng chung với một tool dịch chat khác → **không được import gì từ `apps/`**; `packages/ai-core` cũng vậy và không import `core-translate`.
- `apps/app/src`: bounded context DDD (domain thuần, application chỉ dùng domain + port, context không import domain của nhau, giao tiếp qua domain event hoặc ID); `shared/` là kernel kỹ thuật; cấu trúc đích theo tool ở ADR-0028. Chi tiết luật: `apps/app/src/CLAUDE.md`.
- `apps/app/src/composition-root.ts` là **nơi duy nhất** chọn adapter thật hay fake, theo `APP_ADAPTERS`.
- Hệ ngoài mới → port + fake trong `apps/app/src/tools/<tool>/test-harness/` (đồ giả kỹ thuật chung: `apps/app/src/shared/testing/`) trước, adapter thật sau.
- Migration: một chuỗi toàn app (ADR-0008); migration đã merge thì không sửa, chỉ thêm file mới; thời gian lưu ISO UTC lấy từ `Clock`.
- Gọi model (Claude): luôn qua AI core (`packages/ai-core`, port `AiProvider`); provider `claude-cli` giữ bảo đảm ADR-0003 (không shell, nội dung qua stdin, cwd tạm rỗng, `--tools ""`); không tự `spawn` claude ở chỗ khác. Không gọi AI thật trong test (`FakeAiProvider`, `fake-claude-cli.mjs`). Lý do: ADR-0003, ADR-0039.
- Tên trong code theo `docs/domain/ubiquitous-language.md` (bắt buộc).
- `apps/app/web/src/styles/tokens.json` là nguồn token (bản sao của Design System); sửa ở đó rồi `pnpm tokens`, không sửa `tokens.css` bằng tay, không viết mã màu thẳng trong component. Quy tắc dùng màu, chữ, trạng thái: `docs/architecture/design-tokens.md`.
- Không đưa dữ liệu công ty (issue, tên repo, host nội bộ) vào truy vấn web hay dịch vụ ngoài.
- `apps/app/src/server` (Hono) phục vụ `/api/*` (mỗi route khai báo `{ tool, access }` qua `createApiRouter`) và build tĩnh của `apps/app/web` (Vite + React 18, TanStack Router + Query, CSS Modules).

## Test harness và e2e lock

Chi tiết: `docs/architecture/testing-harness.md`.

- `APP_ADAPTERS=fake` lắp `FakeGitHub`, `FakeTranslator`, `RecordingNotifier`, `ControllableClock` và mount `/__test__/*`. E2E chỉ đi qua fixture `harness` trong `e2e/support/harness.ts`.
- **`e2e/specs/` là hợp đồng hành vi người dùng đã được user duyệt.** `e2e/specs.lock.json` giữ sha256; `pnpm e2e:lock:check` (trong `verify`/CI) fail nếu spec đổi. Khi implement, không sửa `e2e/specs/**` và không tự chạy `pnpm e2e:lock`; thấy test sai hay AC bất khả thi thì dừng và báo user. Chỉ re-lock sau khi user đồng ý đổi hành vi.

## Workflow

- Ý tưởng, tool mới hoặc epic lớn: skill `/roadmap <ý tưởng | epic | URL issue>` (`.claude/skills/roadmap/SKILL.md`, agent `strategist`) → `docs/product/tools/<slug>/` hoặc `docs/product/epics/<slug>.md`. Strategist không viết AC hay code. Sau mỗi mốc: `/roadmap replan`.
- Chọn giải pháp: skill `/advise <vấn đề>` (`.claude/skills/advise/SKILL.md`, agent `solution-advisor`, chỉ khuyên). Orchestrator **tự gọi** trong các workflow dưới đây khi đủ điều kiện ghi trong skill, tự quyết phần kỹ thuật và hỏi user ở nhóm rủi ro (ADR-0060).
- Tính năng mới: skill `/feature <số story | story | URL issue>` (`.claude/skills/feature/SKILL.md`), có cổng duyệt của user: `analyst` → spec; `designer` → UI; `e2e-writer` → e2e đỏ, user duyệt rồi `pnpm e2e:lock`; `implementer` (TDD); `pnpm verify`; có UI: `user-tester` thử, `designer` soát màn thật; `reviewer` (chỉ đọc); push + PR theo `.github/pull_request_template.md`.
- Sửa lỗi nhỏ (cỡ S, không đổi hành vi đã khoá): `/bugfix <triệu chứng | URL issue>` (`.claude/skills/bugfix/SKILL.md`); commit `fix(<ctx>): … (NNN)`.
- Chạy liền nhiều story theo một mục tiêu (thứ tự, nhịp chạy, quyền uỷ, user xác nhận trước): `/campaign <mục tiêu>` (`.claude/skills/campaign/SKILL.md`); trạng thái ở `.claude/campaigns/<slug>.md` (xoá khi xong), tiếp tục bằng `/campaign next`.
- Trước merge PR có story người dùng thấy: `/whats-new gom` (`.claude/skills/whats-new/SKILL.md`).
- Tiếp tục dở dang: `/feature resume NNN`, `/bugfix resume NNN`, `/roadmap resume <slug>` (đọc "Workflow log" trong spec). Commit: `docs(NNN): …`, `test(e2e): lock behavior for NNN`, `feat(<ctx>): … (NNN)`.
- Story cập nhật hướng dẫn tool liên quan (màn hình, context, lệnh, ADR), không thêm câu trạng thái vào file này.
