/** Phần chạm trình duyệt và router của menu (192); logic thuần ở `nav-model.ts`. */
import { useMatchRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { readNavFrom } from "../../shared/router/nav-from.ts";
import { recallVisit, rememberVisit, setVisitOwner, visitState } from "../../shared/router/nav-memory.ts";
import type { ToolDefinition, ToolNavItem } from "../../shared/router/tool-definition.ts";
import { DEFAULT_PREFS, isToggleKey, NAV_STORAGE_KEY, parsePrefs, type NavPrefs } from "./nav-model.ts";

const readPrefs = (): NavPrefs => {
  try {
    return parsePrefs(window.localStorage.getItem(NAV_STORAGE_KEY));
  } catch {
    return DEFAULT_PREFS; // trình duyệt chặn lưu trữ: vẫn dùng được, chỉ không nhớ
  }
};

/** Lựa chọn menu, nhớ ở trình duyệt. */
export function useNavPrefs(): readonly [NavPrefs, (change: (p: NavPrefs) => NavPrefs) => void] {
  const [prefs, setPrefs] = useState(readPrefs);
  const update = useCallback((change: (p: NavPrefs) => NavPrefs) => {
    setPrefs((p) => {
      const next = change(p);
      try {
        window.localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* như trên */
      }
      return next;
    });
  }, []);
  return [prefs, update];
}

/** Cùng ngưỡng 900px với CSS của shell. */
export const NARROW_QUERY = "(max-width: 899px)";

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = (): void => setMatches(list.matches);
    list.addEventListener("change", update);
    update();
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export const useNarrow = (): boolean => useMediaQuery(NARROW_QUERY);

export const isMac = (): boolean => /Mac|iPhone|iPad/.test(window.navigator.platform);

export function useToggleShortcut(toggle: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isToggleKey(e, isMac())) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
}

/**
 * Panel nằm cạnh danh sách ở cửa sổ 1200 đến 1599px. Menu không biết panel nào: trang có panel cạnh tự báo bằng `<html data-issue-panel="side">`
 * (112), cùng hợp đồng mà CSS đang dùng. Observer chạy trước lần vẽ kế nên menu không nháy.
 */
export function useSidePanel(): boolean {
  const fits = useMediaQuery("(max-width: 1599px)");
  const read = (): boolean => document.documentElement.getAttribute("data-issue-panel") === "side";
  const [side, setSide] = useState(read);
  useEffect(() => {
    const update = (): void => setSide(read());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-issue-panel"] });
    update(); // mở thẳng địa chỉ có panel: thuộc tính đã đặt trước khi observer gắn
    return () => observer.disconnect();
  }, []);
  return side && fits;
}

/** `<html data-nav>`: `--sidebar-width` đổi theo ở mọi nơi (base.css). `wide` = mở rộng trong lúc panel nằm cạnh. */
export function useRailAttribute(rail: boolean, forcedWide: boolean): void {
  useLayoutEffect(() => {
    const value = rail ? "rail" : forcedWide ? "wide" : null;
    if (value === null) return;
    document.documentElement.setAttribute("data-nav", value);
    return () => document.documentElement.removeAttribute("data-nav");
  }, [rail, forcedWide]);
}

/**
 * Mục của trang đang mở, tính theo địa chỉ router **đã vào xong**: trong lúc đang chuyển trang, địa chỉ mới đã đổi nhưng trang cũ còn trên màn.
 */
export function useCurrentItem(): { readonly pathname: string; readonly isCurrent: (item: ToolNavItem) => boolean } {
  const matchRoute = useMatchRoute();
  const location = useRouterState({ select: (s) => s.resolvedLocation ?? s.location });
  const from = readNavFrom(location.state);
  const isCurrent = (item: ToolNavItem): boolean =>
    from !== undefined
      ? item.to === from
      : item.activeOn.some((to) => {
          try {
            return matchRoute({ to }) !== false;
          } catch {
            return false; // URL mã hoá hỏng (vd. `%E0%A4%A`): không mục nào là trang hiện tại
          }
        });
  return { pathname: location.pathname, isCurrent };
}

/** Cuộn lại `y` khi nội dung đủ cao (dữ liệu về sau); người dùng tự cuộn hay gõ thì thôi. */
function restoreScroll(y: number): void {
  const until = performance.now() + 2000;
  const inputs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  let stopped = false;
  const stop = (): void => {
    stopped = true;
  };
  inputs.forEach((type) => window.addEventListener(type, stop, { passive: true, once: true }));
  const done = (): void => inputs.forEach((type) => window.removeEventListener(type, stop));
  const step = (): void => {
    if (stopped) return done();
    const reachable = document.documentElement.scrollHeight - window.innerHeight >= y;
    if (!reachable && performance.now() < until) return void requestAnimationFrame(step);
    window.scrollTo(0, y);
    done();
  };
  requestAnimationFrame(step);
}

/**
 * AC-6: rời một mục thì nhớ địa chỉ và chỗ cuộn của nó; bấm lại mục đó thì về đúng chỗ. Bấm mục đang mở thì `Link` đưa về địa chỉ gốc.
 * Trả `onClick` cho link của mục.
 */
export function useVisitMemory(username: string | null, current: { readonly tool: string; readonly itemId: string } | null): (item: ToolNavItem, e: MouseEvent) => void {
  const router = useRouter();
  const live = useRef(current);
  live.current = current;
  useEffect(() => {
    if (username !== null) setVisitOwner(username);
  }, [username]);
  useEffect(
    () =>
      // Ghi ngay trước khi rời: địa chỉ đã vào xong và chỗ cuộn của trang còn nguyên trên màn.
      router.subscribe("onBeforeNavigate", ({ fromLocation }) => {
        if (live.current !== null && fromLocation !== undefined) rememberVisit(live.current.tool, live.current.itemId, { href: fromLocation.href, y: window.scrollY, state: visitState(fromLocation.state) });
      }),
    [router],
  );
  const pending = useRef<() => void>(() => {});
  return (item, e) => {
    // Lần bấm trước có thể bị chặn ("Ở lại") nên còn chờ: bỏ, không thì lần chuyển trang sau bị cuộn nhầm.
    pending.current();
    if (item.testId === live.current?.itemId || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const visit = recallVisit(item.testId);
    if (visit === undefined) return;
    e.preventDefault();
    if (visit.y > 0) {
      const off = router.subscribe("onResolved", ({ toLocation }) => {
        off();
        if (toLocation.href === visit.href) restoreScroll(visit.y);
      });
      pending.current = off;
    }
    router.history.push(visit.href, visit.state as never);
  };
}

export type ToolOf = (item: ToolNavItem) => string;

export const toolOfItems = (tools: readonly ToolDefinition[]): ToolOf => {
  const byId = new Map(tools.flatMap((t) => t.nav.map((i) => [i.testId, t.id] as const)));
  return (item) => byId.get(item.testId) ?? "";
};
