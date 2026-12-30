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
  return <K extends keyof M & string>(name: K) => {
    // `lazyRouteComponent` nuốt lỗi của lần tải trước và chỉ ném lúc render (match vẫn `success`), nên tự ghi lại ở đây.
    const guarded = (): Promise<M> =>
      load().then(
        (pages) => {
          failed.delete(component);
          return pages;
        },
        (error: unknown) => {
          failed.add(component);
          throw new PageLoadError(error);
        },
      );
    const component = lazyRouteComponent(guarded, name);
    return component;
  };
}

const failed = new WeakSet<object>();

/** Lần tải gần nhất của component route này hỏng: route đang hiện trang "Không tải được trang" (220: không tính lượt mở). */
export const pageLoadFailed = (component: unknown): boolean => typeof component === "function" && failed.has(component);
