import { createElement, type ComponentType } from "react";
import { describe, expect, it, vi } from "vitest";
import { lazyPages, pageLoadFailed, PageLoadError } from "./lazy-pages.ts";

type Lazy = ComponentType & { preload: () => Promise<void> };
const Page = () => createElement("p");

describe("lazyPages (199)", () => {
  // Câu lỗi gốc của trình duyệt khiến `lazyRouteComponent` tự tải lại trang; phải đổi sang lỗi riêng (D-5).
  it.each([
    "Failed to fetch dynamically imported module: http://localhost/assets/tool-todo-x.js",
    "error loading dynamically imported module",
    "Importing a module script failed.",
  ])("file không tải được → ném PageLoadError, không tự tải lại: %s", async (message) => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => undefined });
    try {
      const page = lazyPages(() => Promise.reject<{ Page: typeof Page }>(new TypeError(message)));
      const component = page("Page") as unknown as Lazy;
      await component.preload();
      expect(() => (component as unknown as (p: object) => unknown)({})).toThrow(PageLoadError);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("chỉ tải khi được hỏi; lần sau thử lại được và dựng đúng component theo tên", async () => {
    let fail = true;
    const load = vi.fn(() => (fail ? Promise.reject(new Error("mất mạng")) : Promise.resolve({ Page })));
    const component = lazyPages(load)("Page") as unknown as Lazy;
    expect(load).not.toHaveBeenCalled();
    await component.preload();
    expect(pageLoadFailed(component)).toBe(true);
    fail = false;
    await component.preload();
    expect(pageLoadFailed(component)).toBe(false);
    expect((component as unknown as (p: object) => { type: unknown })({}).type).toBe(Page);
  });
});
