import type { Wait } from "../application/slack-retry.ts";

/** `Wait` thật (170, 172, 175): chờ bằng `setTimeout`, xong sớm (không ném) khi `signal` bị huỷ. */
export const abortableWait: Wait = (ms, signal) =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
