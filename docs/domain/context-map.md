# Context Map

```
                 ┌────────────────────┐
  GitHub ──ACL──▶│      Tracking      │──ContentChanged──▶┌──────────────┐
  (gh CLI)       │ project, issue,    │                   │ Translation  │◀── claude -p (ACL)
                 │ content, listen,   │◀─TranslationReady─│ (core-trans- │
                 │ poller             │                   │  late pkg)   │
                 └─────────┬──────────┘                   └──────┬───────┘
                           │ IssueEvent                          │ TranslationReady
                           ▼                                     ▼
                 ┌──────────────────────────────────────────────────┐
                 │                 Notification                     │──▶ Windows toast (ACL)
                 │ notify rules, pause, toast, summary toast        │
                 └──────────────────────────────────────────────────┘
```

| Context | Tool | Vị trí code | Loại | Ghi chú |
|---|---|---|---|---|
| Tracking | translator | `apps/app/src/tools/translator/contexts/tracking` | Core domain | Logic khó nhất: phát hiện thay đổi, listen 3 mức, backfill |
| Translation | translator | `packages/core-translate` | Generic / shared kernel | Tái dùng cho tool dịch chat → KHÔNG được import gì từ `apps/` |
| AI core | nền tảng (mọi tool AI) | package `@app/ai-core` (`packages/ai-core`) | Generic | Port `AiProvider` (một lần gọi có cấu trúc, JSON theo schema, không tool) + provider `claude-cli` (runner ADR-0003 dời từ `core-translate`), sau thêm `anthropic-api` (069, `@anthropic-ai/sdk` qua LiteLLM). KHÔNG import `apps/` lẫn `core-translate`. Credential theo lần gọi; không lưu trữ |
| Translation (phía app) | translator | `apps/app/src/tools/translator/contexts/translation` | Supporting | (006, draft, ADR-0012) Hàng đợi dịch bền, `content_translation`, adapter cho port của core-translate. Nghe `ContentChanged`, đọc text gốc qua port `IssueContentReader` (adapter bọc `TrackingRepository`), phát `TranslationReady` |
| Operations | translator | `apps/app/src/tools/translator/contexts/operations` | Supporting | (009, draft, ADR-0019 Accepted) Kiểm môi trường dùng chung cho trang tình trạng (009), wizard (013), 021: `EnvironmentChecks` gọi `GitHubGateway.checkAccess()` và port `ClaudeCliProbe` (adapter dùng `loadCliConfig` + `probeClaudeCliVersion` của AI core, re-export ở core-translate). Không bảng, không event; kết quả cuối giữ trong bộ nhớ |
| (006b, draft) | translator | | | Tracking nghe `TranslationReady` (read state: chưa đọc) và `IssueTranslationCancelled` (không theo dõi issue), cả hai đồng bộ trong transaction của Translation phía app (ADR-0011, ADR-0020) |
| Identity & Access | nền tảng (mọi tool) | `contexts/identity-access` dưới `apps/app/src` (HTTP: `server/identity`; tạo ở 029) | Generic / supporting | (029, ADR-0030) Tài khoản, mật khẩu băm scrypt, phiên phía server, thiết lập admin lần đầu chỉ từ máy server, giới hạn đăng nhập sai. Tool không import context này: nhận người xem qua `viewerOf`. Phát `FirstAdminCreated` (kiểu ở `shared/events/identity-events.ts` (dưới `apps/app/src`)), Tracking nghe để chuyển project đang xem của `local` sang admin. Đọc login `gh` qua port `ServerGitHubLogin` (adapter ở composition root bọc `GitHubGateway` của translator). (030, ADR-0031 Accepted) Quyền truy cập tool + project được cấp, cổng phân quyền route; tool nhận **phạm vi project** qua tham số `projectScopeOf` (kiểu kernel `ProjectScope`), không import context; Tracking dùng ở `SelectViewingProject` (030) và read model (031). (058, ADR-0032) Link mời; đọc project đang theo dõi của translator cho bộ chọn qua port `GrantableProjectCatalog` (adapter ở composition root bọc `TrackingRepository.listProjects()` theo cấu trúc, không import tool). (059, ADR-0034 Proposed) Tạo tài khoản qua link mời (route công khai), link nguồn `invite_signup`; không event mới. (060, ADR-0033) Đặt lại mật khẩu + buộc đổi mật khẩu; CLI khôi phục (lệnh `user` của CLI `service`) là process ngoài app ghi thẳng `app.db`, không qua event. (033, ADR-0035) Màn Thành viên: khoá tài khoản, sửa quyền/username, đặt lại mật khẩu từ web; đọc tên project qua `GrantableProjectCatalog` như link mời; không event mới |
| Kho bí mật AI | nền tảng (mọi tool AI) | `contexts/ai-secrets` dưới `apps/app/src` (HTTP: `server/ai`; tạo ở 067) | Supporting | (067, draft, ADR-0040 Proposed) Virtual key LiteLLM theo **chủ key** (`app` ở 067, `user:<id>` ở 073) kèm model và kiểu header, base URL https của app; niêm phong AES-256-GCM, khoá chủ là file `<dataDir>\secrets\ai-master.key` (ngoài `app.db`, `backups\`), mất khoá chủ → "cần nhập lại". API admin chỉ trả dạng che. Bản rõ chỉ ra qua port đọc `AiCredentialSource`, composition root truyền thành `AiCredential` cho AI core theo từng lần gọi (069/071). Không import `tools/`, Identity & Access (chủ key là ID) hay `@app/ai-core` (068: ngoại lệ hẹp, `infrastructure/` được import entry phụ `@app/ai-core/anthropic-api` cho adapter kiểm thử kết nối `/v1/models`); không event. (071, ADR-0042 Proposed) Giữ thêm provider AI của app (`ai.provider`, radio "Claude CLI" / "API (LiteLLM)"); composition root đọc nó cùng `AiCredentialSource` để chọn engine cho mỗi lần chạy job dịch (Translation phía app chỉ thấy port `TranslationEngineSelector`). (073, draft) Key AI cá nhân `user:<id>` do chính người dùng quản lý trên trang Tài khoản (route `/api/account/ai-key*`, tool `app`); tool khác gọi AI bằng key của người đang dùng qua port của tool, composition root cài bằng `UserAiCredentialSource.resolveForUser` (không bao giờ rơi sang key của app) |
| Notification | translator | `apps/app/src/tools/translator/contexts/notification` | Supporting | Chỉ bắn toast khi bản dịch đã sẵn. (007, ADR-0016) Nghe `TranslationReady`, ghi bảng `toast` trong transaction, gửi ngoài transaction; đọc title tiếng Việt qua port `ToastContentReader` (adapter bọc port đọc của Tracking + Translation phía app) |

## Quan hệ & quy tắc

- **Anti-Corruption Layer** cho mọi hệ ngoài: GitHub (`GitHubGateway`), Claude (`Translator`), Windows (`Notifier`). Domain không thấy JSON của GitHub hay stdout của CLI.
- Context giao tiếp qua **domain event** trong process (in-memory bus), không gọi chéo repository của nhau. Bus đồng bộ, handler chạy trong transaction SQLite của bên phát, không outbox (ADR-0011, Accepted, story 005b); kiểu event ở `apps/app/src/tools/translator/shared/events/`, chỉ chứa ID.
- (008, ADR-0013 Proposed) **Ngoại lệ chỉ đọc cho UI:** read model ở `apps/app/src/tools/translator/queries/` (không thuộc context nào) được gọi phương thức đọc của port nhiều context và ghép theo ID cho một màn hình (trang issue 008, sau này 010/006b; 009: `StatusQuery` ghép Operations + Tracking + Translation phía app). Context vẫn không import nhau; query không ghi, không phát event.
- `core-translate` là upstream; `app` là downstream (conformist với API `translate()`).
- (067) Kho bí mật AI không gọi AI core và AI core không biết kho: composition root đọc `AiCredentialSource` rồi truyền credential vào `AiProvider.call` (ADR-0039: AI core không lưu trữ). (068) Ngoại lệ: adapter `AiGatewayModels` của kho gọi `listLiteLlmModels` ở entry phụ của AI core để kiểm thử kết nối; AI core vẫn không biết kho.
- (087, draft, ADR-0043 Proposed) **Niêm phong bí mật + khoá chủ là kernel kỹ thuật** (`shared/ports`: `SecretCipher`, `MasterKeyStore`; adapter ở `shared/infrastructure/secrets/`), không phải context: một khoá chủ cho mọi loại bí mật của app; mỗi context (Kho bí mật AI; worklog từ 089) giữ bảng của mình và tự dựng ngữ cảnh niêm phong (loại bí mật + chủ thể). Tool nhận `SecretCipher` qua constructor từ composition root, không import Kho bí mật AI.
- AI core là upstream của `core-translate` (một chiều, chỉ qua tên package `@app/ai-core`); `core-translate` conformist với port `AiProvider` và re-export API runner cũ (`runClaudeCli`, `CliRunFailure`, `loadCliConfig`…) để tool dịch chat không sửa code. Mọi lần gọi model đi qua AI core.
- (052, draft, ADR-0037 Proposed) **Tín hiệu thay đổi cho UI** không phải domain event: context và tiến trình nền báo "chủ đề nào vừa đổi" qua port kỹ thuật `ChangeSignals` (kernel `shared/ports`, chỉ ghi bộ nhớ, gọi được trong transaction); trạm đẩy của nền tảng phát ra luồng SSE ở tick sau. Handler bus nối domain event có sẵn sang chủ đề ở composition root; route ghi 2xx phát qua `createApiRouter`. Tín hiệu không chứa dữ liệu; context không phụ thuộc trạm đẩy.

## Lưu trữ (hạ tầng dùng chung, không phải context)

- Một file SQLite `app.db` trong thư mục dữ liệu, mở bằng `node:sqlite` (ADR-0004), quy ước ở ADR-0008. Hạ tầng chung: `apps/app/src/shared/infrastructure/sqlite/`.
- Mỗi context giữ bảng của mình qua repository port riêng; adapter nằm trong `infrastructure/` của context, nhận handle DB từ composition root. Context không đọc bảng của context khác.
- `core-translate` không biết SQLite: port (vd cache 003) khai báo trong package, adapter SQLite ở app.
- Cài đặt dùng chung qua `SettingStore` (`shared/ports`), khoá có tiền tố context.
