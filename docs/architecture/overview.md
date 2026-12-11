# Kiến trúc

Một process Node nền (Task Scheduler khi đăng nhập) chứa: Poller, Translation queue, Notifier, HTTP server (Hono) phục vụ UI tĩnh (Vite + React).

## Cấu trúc thư mục

```
packages/ai-core/src/{application,infrastructure}                # AI core (port AiProvider, provider claude-cli; provider anthropic-api ở entry phụ @app/ai-core/anthropic-api)
packages/core-translate/src/{domain,application,infrastructure}   # Translation context
apps/app/src/                    # theo tool (ADR-0028); luật import khoá bằng apps/app/src/architecture.test.ts
  tools/<tool>/                  # code của một tool (hiện có: translator)
    contexts/<ctx>/{domain,application,infrastructure}   # domain thuần; application dùng port; infrastructure là adapter
    queries/                     # read model cho UI của tool (ADR-0013)
    http/<tool>-api.ts           # register<Tool>Api: route /api/* của tool (qua createApiRouter)
    shared/{ports,events}/       # port và event dùng trong tool: GitHubGateway, Notifier, TrackingEvent, TranslationEvent
    cli/<lệnh>/                  # lệnh pnpm riêng của tool
    test-harness/                # fake + route /__test__ riêng của tool
  shared/                        # kernel kỹ thuật mọi tool dùng: ports/ (Clock, UnitOfWork, SettingStore, DomainEventPublisher), events/domain-event.ts, infrastructure/ (sqlite, migration, bus, log, config), testing/ (đồ giả chung)
  server/                        # Hono: Host, CSP, health, push/ (luồng đẩy SSE `/api/events`, 052), createApiRouter, gọi register<Tool>Api, /__test__, file tĩnh
  cli/service/                   # CLI nền tảng (cài/chạy nền/deploy/rollback)
  test-harness/                  # khung /__test__ (/reset, /clock, /build-info), mount route của tool; chỉ khi APP_ADAPTERS=fake
  composition-root.ts            # nơi DUY NHẤT chọn adapter thật/fake
  main.ts, startup.ts, lifecycle.ts, main-wiring.ts   # khởi động
apps/app/web/                    # React UI
e2e/                             # Playwright — khoá hành vi người dùng
```

## Luật phụ thuộc (bắt buộc)
- `domain` không import `application`, `infrastructure`, Node API, hay thư viện I/O.
- `application` chỉ import `domain` và port.
- `infrastructure` implement port; chỉ `composition-root.ts` khởi tạo adapter.
- Context không import `domain` của context khác — giao tiếp qua event hoặc ID.
- `packages/core-translate` và `packages/ai-core` không import gì từ `apps/`; `ai-core` không import `core-translate` (một chiều `core-translate` → `ai-core`, chỉ qua tên package `@app/ai-core`). Chỉ `packages/ai-core/src/infrastructure/claude-cli/` được spawn process. Test: `packages/ai-core/src/architecture.test.ts`, `packages/core-translate/src/architecture.test.ts`.
- Luật import theo tầng (`shared/` → nền tảng → `tools/<tool>/`, tool không import nhau, `tools/` chỉ import `server/api-route.ts` và, riêng `tools/<t>/cli/`, `composition-root.ts`) và luật DDD trong context được test tự động: `apps/app/src/architecture.test.ts`, `packages/core-translate/src/architecture.test.ts`. Quyết định: ADR-0028.
