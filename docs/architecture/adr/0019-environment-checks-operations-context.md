# ADR-0019: Kiểm môi trường dùng chung (`gh`, Claude CLI) trong context Operations

- Trạng thái: Accepted (2026-12-02, sau review 009)
- Ngày: 2026-12-02
- Liên quan: story 009 (trang tình trạng), 013 (wizard onboarding, dùng lại), 021 (trang tình trạng đầy đủ), ADR-0003 (runner Claude CLI), ADR-0010 (`GitHubGateway` qua `gh api graphql`), ADR-0013 (read model), ADR-0017 (quyền theo route)

## Bối cảnh
- 009 cần trả lời "`gh` đã đăng nhập chưa" và "Claude CLI đã cấu hình chưa" trên UI; 013 cần đúng hai phép kiểm này ở bước đầu wizard, khi **chưa có project**; 021 mở rộng trang tình trạng.
- `pnpm diagnose` (`scripts/diagnose/`) đã kiểm các thứ này nhưng là Node thuần chạy trước `pnpm install` (ràng buộc M0), dùng `gh auth status` (văn bản cho người đọc) và gọi `claude -p` thật; không import được từ app.
- Port `GitHubGateway` chỉ có phương thức cần project (`scanProject`) hoặc node id/số issue. Core-translate có `loadCliConfig` nhưng spawn Claude chỉ được qua runner (ADR-0003).
- Gọi `claude -p` thật để kiểm mất 30–150s và tốn quota mỗi lần.
- Phép kiểm không thuộc Tracking (không phải theo dõi issue) cũng không thuộc Translation (một mục là GitHub); nó điều phối hai hệ ngoài cho mục đích vận hành.

## Các lựa chọn
1. **Gọi thẳng adapter trong route HTTP / read model.** Ít code; vi phạm ADR-0013 (query không có logic, không I/O ngoài) và không dùng lại được cho wizard.
2. **Đặt logic kiểm vào Tracking (gh) và Translation (Claude) riêng rẽ,** UI ghép. Mỗi bên thêm một use case nhỏ; việc gộp lời gọi, giờ kiểm, dòng log chung bị lặp hai nơi.
3. **Context mới "Operations" (supporting)** với use case `EnvironmentChecks` dùng hai port: `GitHubGateway.checkAccess()` (port dùng chung có sẵn, thêm phương thức) và `ClaudeCliProbe` (port của Operations; adapter dùng `loadCliConfig` + hàm runner mới trong core-translate).

Mức kiểm Claude CLI: (a) chỉ cấu hình; (b) cấu hình + `--version`; (c) gọi `claude -p` thật.
Cách kiểm `gh`: (x) `gh auth status --hostname` + đọc văn bản; (y) GraphQL `viewer { login projectsV2(first: 1) { totalCount } }` qua `runGhCli`.

## Quyết định (đề xuất)
- Chọn **3**: `apps/app/src/contexts/operations/{domain,application,infrastructure}`. Operations không có bảng, không phát/nghe event; chỉ điều phối kiểm và giữ kết quả cuối **trong bộ nhớ**.
- `EnvironmentChecks.run()` chạy song song hai mục, mỗi mục có timeout, gộp lời gọi chồng vào cùng một promise, không bao giờ reject (lỗi bất ngờ → `process_failed`). `current()` trả `never | checking | done` + kết quả cuối. In một dòng `[check]` chỉ mã (không login, host, đường dẫn).
- Claude CLI: mức **(b)**. `probeClaudeCliVersion(config)` thêm vào `claude-cli-runner.ts` (core-translate) để giữ quy tắc "chỉ runner spawn Claude": không shell, cwd tạm rỗng, stdin rỗng, timeout 30s, không trả stderr. Mức (c) không chạy tự động; nếu cần, 013/021 thêm nút riêng có cảnh báo tốn quota. Tín hiệu thật thay cho (c): `EngineRunRecord` (lần gọi engine cuối của job dịch thật).
- `gh`: cách **(y)**. Một lần gọi, cùng runner/ACL/phân loại lỗi với `GhCliGateway` (ADR-0010), không phụ thuộc định dạng văn bản của `gh auth status`; kiểm cả scope `read:project` qua `viewer.projectsV2` (Cần kiểm chứng trên GHES, spec 009).
- Khi nào kiểm: một lần sau khi server lên (nhánh thật), và theo yêu cầu qua `POST /api/status/checks` (`access: "write"` vì spawn process). `GET` không bao giờ kích hoạt kiểm.
- Operations giữ hàm thuần `statusProblems` (gộp kết quả kiểm + bản ghi poll + lần gọi Claude cuối thành danh sách vấn đề), dùng cho trang và huy hiệu sidebar (`GET /api/status/summary`, route đọc nhẹ, không spawn).
- `diagnose` giữ nguyên, không chia sẻ code (trùng có kiểm soát như `classifyGhFailure`/`classifyGhError`).

## Hệ quả
- Web: `ToolNavItem` có thêm `useBadge` tuỳ chọn (hook do tool cung cấp) để shell hiện huy hiệu mà không import tool ngược chiều (ADR-0017).
- 013 gọi `EnvironmentChecks.run()` ở bước 1 wizard mà không cần project; 021 thêm mục kiểm vào cùng use case.
- Port `GitHubGateway` thêm `checkAccess`: mọi adapter (`GhCliGateway`, `FakeGitHub`) + contract test phải theo.
- "Đã cấu hình" **không** bảo đảm Claude còn đăng nhập/gateway còn sống; trang tình trạng phải hiện thêm "lần gọi Claude cuối" để người dùng không hiểu nhầm.
- Kết quả kiểm mất khi restart (kiểm lại lúc khởi động): chấp nhận, vì tốn ít và tránh hiện kết quả cũ như mới.
- Khi có tool thứ hai cũng dùng Claude CLI, phần kiểm Claude có thể chuyển lên trang của shell; Operations vẫn là nơi đặt use case.

## Để mở
- Ca GHES thiếu scope trả lỗi một phần hay toàn phần; `--version` với `args` thật của người dùng (spec 009, "Cần kiểm chứng").

## Ghi nhận khi triển khai (009)
- Web: `ToolNavItem.useBadge?: () => NavBadge | null` (`shared/router`); `Sidebar` gọi hook ở component riêng cho mục có trường này, huy hiệu `aria-hidden` kèm mô tả `.sr-only` nằm ngoài link (tên truy cập của link giữ nguyên) qua `aria-describedby`. Hook `useStatusBadge` ở `tools/translator/features/status` đọc `GET /api/status/summary` mỗi 3s; lỗi tải thì không hiện huy hiệu.
- Token `--status-warning(-bg)` thêm cho khối "Poll đang trễ".
- `ControllableClock.INITIAL` (harness) đổi thành `2026-12-01T03:00:00Z` để giờ fake sau `reset` khớp dữ liệu chung của e2e 009.
