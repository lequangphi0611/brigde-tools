import type { QueryClient } from "@tanstack/react-query";
import { sessionQueryKey } from "../../shared/api/viewer-role.ts";
import type { SessionDto } from "../identity/api.ts";
import type { router as appRouter } from "../router.tsx";
import { sendClientError } from "./api.ts";
import { createReporter, fromCaught, fromRejection, fromWindowError, toolOfScreen, type Found } from "./report.ts";

/** Lỗi boundary đã nhận: React có thể còn phát `window.error` cho cùng lỗi đó, không báo lần hai dưới mã khác. */
const caught = new WeakSet<object>();
let onCaught: ((error: unknown) => void) | null = null;

/** `defaultOnCatch` của router: mọi lỗi lúc vẽ (cả sidebar, vốn là component của route gốc) đi qua đây. */
export function reportCaughtError(error: unknown): void {
  if (typeof error === "object" && error !== null) caught.add(error);
  onCaught?.(error);
}

/** Nối `report.ts` với trình duyệt và router (221, phần web). Gọi một lần, trước khi render. */
export function installClientErrorReporting(router: typeof appRouter, client: QueryClient): void {
  const report = createReporter({
    send: sendClientError,
    session: () => client.getQueryData<SessionDto>(sessionQueryKey),
    tool: () => toolOfScreen(router.state.matches),
  });
  // Việc báo lỗi không được sinh lỗi mới: nó sẽ quay lại chính chỗ nghe này.
  const safely = (find: () => Found | null): void => {
    try {
      const found = find();
      if (found) report(found);
    } catch {
      // Bỏ.
    }
  };
  const origin = window.location.origin;
  /** Chờ một nhịp để boundary kịp nhận lỗi trước (bản dev của React phát `window.error` trước khi boundary chạy). */
  const uncaught = (error: unknown, find: () => Found | null): void =>
    queueMicrotask(() => {
      if (typeof error !== "object" || error === null || !caught.has(error)) safely(find);
    });

  onCaught = (error) => safely(() => fromCaught(error, router.state.matches.map((m) => m.error), origin));
  window.addEventListener("error", (event) => uncaught(event.error, () => fromWindowError(event, origin)));
  window.addEventListener("unhandledrejection", (event) => uncaught(event.reason, () => fromRejection(event.reason, origin)));
}
