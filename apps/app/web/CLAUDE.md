# CLAUDE.md: web (`apps/app/web`)

Quy ước cho UI của shell "Bridge Tools" (Vite + React 18 + TypeScript strict). Quyết định gốc: ADR-0017 (cấu trúc, router, dữ liệu, CSS), ADR-0014 (markdown không tin cậy, CSP), `docs/architecture/design-tokens.md` (token).

## Trạng thái chuyển tiếp: đọc trước

ADR-0017 đang ở trạng thái **Proposed**. Code hiện tại vẫn là cấu trúc cũ (`components/`, `pages/`, `lib/`, `api/`, router tay `lib/route.ts`, `use-polled`, `app.css` toàn cục).
- **Trước story refactor web:** code mới viết theo cấu trúc cũ, nhưng vẫn tuân thủ các quy tắc component bên dưới (props, logic thuần, testid, a11y, token, bảo mật). Không tự refactor từng phần, không thêm TanStack khi chưa có story refactor.
- **Story refactor web** chuyển toàn bộ sang cấu trúc đích, không đổi hành vi. Xong thì xoá mục này.

## Cấu trúc đích (ADR-0017)

```
src/
  app/                    # router.tsx, tool-registry.ts, shell/, providers
  tools/<tool-id>/
    tool.ts               # ToolDefinition: id, name, icon, nav, routes, actions
    features/<feature>/
      index.ts            # public API của feature (route, component cần xuất ra ngoài)
      <Feature>Page.tsx   # component của route
      components/         # component riêng của feature
      use-<x>.ts          # hook (query/mutation, state UI)
      <x>.ts + <x>.test.ts  # logic thuần: chuyển đổi DTO, suy diễn nhãn/trạng thái
      api.ts              # gọi API + query key của feature
      <Feature>.module.css
    shared/               # chỉ khi ≥ 2 feature của cùng tool cần
  shared/
    ui/                   # primitive theo design system
    api/                  # getJson, FetchResult, helper cho QueryClient
    lib/                  # hàm thuần không thuộc tool nào
  styles/                 # tokens.json → tokens.css (sinh), base.css
```

Chiều import (một chiều): `app → tools → shared`.
- `tools/a` không import `tools/b`. Cần dùng chung thì đưa xuống `shared/`.
- Feature khác chỉ được import qua `features/<x>/index.ts`, không vào sâu file bên trong.
- `shared/` không import `tools/` hay `app/`.
- Web không import gì từ `apps/app/src` (server). Kiểu DTO khai báo lại ở `api.ts` hoặc `shared/api` của web.

Feature = một màn hình hoặc một cụm hành động người dùng nhìn thấy (inbox, issue-reader, queue, status, onboarding…), đặt tên theo `docs/domain/ubiquitous-language.md`. Không tạo feature theo loại kỹ thuật (`forms/`, `modals/`).

## Viết component

**Hình dạng**
- Function component, **named export**, không `export default`. File `.tsx` đặt tên PascalCase theo component, file `.ts` đặt tên kebab-case (`use-issue-page.ts`, `format-time.ts`).
- Mỗi file một component chính. Component con nhỏ, chỉ dùng trong file đó thì để chung file, không export.
- Props: `interface <Tên>Props`, mọi trường `readonly`. Callback đặt tên `on<Sự kiện>` (`onToggleJa`, `onRetry`). Không truyền object "tiện tay" kiểu `mainProps: Record<string, string>`: khai báo prop có tên.
- Không dùng `React.FC`. Không dùng class component, trừ `ErrorBoundary`.

**Phân tầng trách nhiệm**
- Component **mỏng**: nhận dữ liệu đã chuẩn bị, render, phát sự kiện. Mọi quyết định (nhãn trạng thái, mặc định mở/đóng, định dạng thời gian, chuyển đổi DTO) nằm trong hàm thuần ở file `.ts` cạnh đó và có `*.test.ts` (Vitest). Mẫu đã có: `status-labels.ts`, `view-mode.ts`, `poll-scheduler.ts`.
- Component không gọi `fetch` trực tiếp. Đọc/ghi đi qua hook của feature (`use-<x>.ts`), và hook dùng `api.ts`. Sau refactor: TanStack Query, query key khai báo ở `api.ts` của feature.
- Ghi dữ liệu (mutation) xong thì invalidate đúng query key bị ảnh hưởng, không tự sửa state cục bộ cho khớp.
- `<Feature>Page` (component của route) là nơi duy nhất nối hook dữ liệu với component trình bày.

**Trạng thái của màn hình.** Mỗi màn hình có dữ liệu xử lý đủ: `loading`, `error` (có "Thử lại"), `not_found`/`empty`, có dữ liệu, và lỗi làm mới nền (giữ dữ liệu cũ, báo nhỏ). Mỗi trạng thái có `data-testid` theo spec. Dùng layout route hoặc `shared/ui` cho phần khung lặp lại, không bọc `Shell` lặp lại ở từng nhánh.

**State**
- State UI cục bộ → `useState` trong component hoặc hook của feature.
- State nằm trên URL (bộ lọc, tab, bước wizard) → search params của router (validate bằng `zod`), không lưu song song trong state.
- Dữ liệu server → TanStack Query (sau refactor). Không chép dữ liệu server vào `useState`.
- `localStorage` chỉ cho tuỳ chọn hiển thị (mẫu: `view-mode.ts`), luôn có giá trị mặc định khi đọc lỗi.
- Không thêm thư viện state toàn cục (Redux, Zustand…) khi chưa có ADR.

**`shared/ui`**
- Chỉ đưa một component vào `shared/ui` khi **≥ 2 nơi** dùng (quy tắc hai lần). Trước đó để trong feature.
- Tên và biến thể theo design system (Button `primary|secondary|ghost`, StatusBadge `translating|failed|ok|paused|neutral`, Notice `default|error`…). Không nhận `className` tuỳ ý để vá style. Cần biến thể mới thì thêm prop `variant`.
- Không chứa logic nghiệp vụ, không biết tới tool nào.

## Style
- CSS thường + `var(--token)` từ `styles/tokens.css`. **Không viết mã màu, px font, bóng đổ thẳng**. Thiếu token thì sửa `tokens.json` rồi `pnpm tokens` (không sửa `tokens.css` bằng tay).
- Sau refactor: CSS Modules (`<Component>.module.css`) cho component của tool và `shared/ui`. `base.css` toàn cục chỉ chứa reset và lớp kiểu chữ `.t-*` (dùng trực tiếp `className="t-meta"`).
- `style={{…}}` inline chỉ cho giá trị động tính lúc chạy. Giá trị tĩnh viết trong CSS.
- Quy tắc màu và chữ: `docs/architecture/design-tokens.md`. Tóm tắt: chàm `--ai` là màu chính, son `--shu` chỉ dùng cho nhãn JA, trạng thái luôn có chữ (không chỉ màu), lưới 4px.

## `data-testid` là hợp đồng
- Spec (`docs/features/NNN-*/spec.md`, mục UI) và `e2e/specs/**` quy định testid. **Không đổi tên, không xoá** testid đã có trong spec đã khoá, kể cả khi refactor.
- Đặt tên kebab-case theo `<vùng>-<thứ>`: `issue-title-vi`, `view-mode-parallel`, `nav-inbox`.
- E2E không dựa vào class CSS. Đừng thêm selector class vào e2e.

## Accessibility
- Thẻ đúng nghĩa (`button` cho hành động, `a` cho điều hướng, `h1` một lần mỗi trang, `main`, `nav`, `section` có nhãn).
- Nút toggle dùng `aria-pressed`. Nhóm dùng `role="group"` + `aria-labelledby`. Mục điều hướng hiện tại dùng `aria-current="page"`. Lỗi dùng `role="alert"`, cập nhật nhẹ dùng `role="status"`. Đang tải dùng `aria-busy`.
- Nội dung tiếng Nhật gắn `lang="ja"`, nhãn tiếng Việt gắn `lang="vi"` khi nằm cạnh tiếng Nhật.
- Focus phải nhìn thấy được (dùng token focus). Đạt tương phản 4.5:1 (token đã đảm bảo nếu không tự pha màu).

## Copy
- Tiếng Việt, lấy **nguyên văn** từ mục UI của spec. Không tự viết lại câu đã duyệt. Thiếu copy thì hỏi, không bịa.
- Thời gian hiển thị qua `format-time`, không `toLocaleString` rải rác.

## Bảo mật (ADR-0014)
- Không `dangerouslySetInnerHTML`. Nội dung từ GitHub (title, body, comment, bản dịch) là **không tin cậy**: markdown chỉ render qua component `Markdown` (sanitize), text thường render như text.
- Không script inline, không `eval`/`new Function` (CSP `script-src 'self'`).
- Link ra ngoài: `target="_blank" rel="noopener noreferrer"`.
- Chuẩn bị cho auth (ADR-0017): nút hành động ghi dữ liệu sẽ bọc `<Can action="…">`. Ẩn nút **không phải** lớp bảo vệ, server mới là nơi kiểm quyền.

## Test
- Logic thuần: Vitest `*.test.ts` cạnh file (vitest chỉ quét `apps/*/web/src/**/*.test.ts`).
- Component và luồng người dùng: e2e Playwright (`e2e/specs`, do `e2e-writer` viết và khoá). Chưa dùng React Testing Library. Thêm nó cần ADR hoặc đồng ý của user.
- `pnpm typecheck` kiểm web riêng (`web/tsconfig.json`).

## Lệnh
```bash
pnpm dev        # server fake dạng watch; UI phục vụ từ web/dist (build: pnpm --filter @app/app build). vite.config.ts có proxy /api → :4317 nếu chạy vite dev riêng
pnpm e2e        # tự build web rồi chạy e2e
pnpm tokens     # sinh tokens.css từ tokens.json
```
