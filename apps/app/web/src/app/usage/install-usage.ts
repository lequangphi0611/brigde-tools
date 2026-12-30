import type { QueryClient } from "@tanstack/react-query";
import { pageLoadFailed } from "../../shared/router/lazy-pages.ts";
import { sessionQueryKey } from "../../shared/api/viewer-role.ts";
import type { SessionDto } from "../identity/api.ts";
import type { router as appRouter } from "../router.tsx";
import { sendUsage } from "./api.ts";
import { screenOf } from "./screen.ts";
import { createUsageTracker } from "./tracker.ts";

/**
 * Nối `tracker.ts` với router và sự kiện của trình duyệt (220, phần web). Gọi một lần, trước khi render: nghe router chứ không nằm
 * trong component nên StrictMode hay render lại không đếm đôi.
 */
export function installUsageReporting(router: typeof appRouter, client: QueryClient): void {
  const isHidden = () => document.visibilityState === "hidden";
  const tracker = createUsageTracker({ send: sendUsage, now: () => Date.now(), isHidden });

  // `onResolved`: trang đã vào xong (chuyển hướng chỉ phát một lần, ở đích).
  router.subscribe("onResolved", () => {
    const { location, matches } = router.state;
    const session = client.getQueryData<SessionDto>(sessionQueryKey);
    const signedIn = session?.state === "authenticated" && !session.user?.mustChangePassword;
    const leaf = matches.at(-1);
    const broken = leaf !== undefined && pageLoadFailed(router.routesById[leaf.routeId].options.component);
    tracker.screen(signedIn && !broken ? screenOf(location.pathname, matches) : null);
  });

  const back = () => {
    if (!isHidden()) tracker.back(document.hasFocus());
  };
  document.addEventListener("visibilitychange", () => (isHidden() ? tracker.away() : back()));
  window.addEventListener("focus", back);
  window.addEventListener("blur", () => {
    // Focus chuyển vào iframe của chính trang cũng phát `blur`: chưa phải rời đi.
    if (!document.hasFocus()) tracker.away();
  });
}
