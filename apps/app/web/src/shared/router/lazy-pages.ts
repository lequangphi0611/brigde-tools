import { lazyRouteComponent } from "@tanstack/react-router";

/** File của trang không tải được (bản cũ sau deploy, app tắt, mất mạng). `app/router.tsx` vẽ trang lỗi cho loại này (199). */
export class PageLoadError extends Error {
  constructor(cause: unknown) {
    super("page_load_failed", { cause });
    this.name = "PageLoadError";
  }
}

/**
 * Component route tải sau từ `pages.ts` của tool (199). Mọi lỗi của `import()` đổi thành `PageLoadError`: nếu để nguyên câu lỗi của
 * trình duyệt thì `lazyRouteComponent` tự tải lại trang (D-5: không tự tải lại).
 */
export function lazyPages<M extends Record<string, any>>(load: () => Promise<M>) {
  const guarded = (): Promise<M> =>
    load().catch((error: unknown) => {
      throw new PageLoadError(error);
    });
  return <K extends keyof M & string>(name: K) => lazyRouteComponent(guarded, name);
}
