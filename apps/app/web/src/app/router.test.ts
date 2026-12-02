import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { queryClient } from "./query-client.ts";
import { routeTree } from "./router.tsx";

async function load(path: string) {
  const router = createRouter({ routeTree, context: { queryClient }, history: createMemoryHistory({ initialEntries: [path] }) });
  await router.load();
  const leaf = router.state.matches.at(-1);
  // Khớp trọn đường: route lá tiêu hết pathname (TanStack khớp mờ rồi hiện trang không tìm thấy khi còn thừa đoạn).
  const fullMatch = leaf !== undefined && leaf.pathname === router.state.location.pathname ? leaf : undefined;
  return { router, routeId: fullMatch?.routeId, params: fullMatch?.params as Record<string, string> | undefined };
}

describe("route của Issue Translator (URL đã khoá bởi toast ADR-0005 và e2e 008)", () => {
  it("/ là Inbox", async () => {
    expect((await load("/")).routeId).toBe("/");
  });

  it("/onboarding là màn thêm project (022)", async () => {
    expect((await load("/onboarding")).routeId).toBe("/onboarding");
  });

  it("/projects/new là wizard thêm project (013b); step và url hợp lệ được giữ", async () => {
    const ok = await load("/projects/new?step=rules&url=https%3A%2F%2Fghes.example%2Forgs%2Fa%2Fprojects%2F1");
    expect(ok.routeId).toBe("/projects/new");
    expect(ok.router.state.matches.at(-1)?.search).toEqual({ step: "rules", url: "https://ghes.example/orgs/a/projects/1" });
    expect((await load("/onboarding?step=confirm")).router.state.matches.at(-1)?.search).toEqual({ step: "confirm" });
  });

  it("/issues/<encodeURIComponent(id)> giải mã id, kể cả + / =", async () => {
    const id = "MDU6SXNzdWUx+/ab=";
    const r = await load(`/issues/${encodeURIComponent(id)}`);
    expect(r.routeId).toBe("/issues/$id");
    expect(r.params?.id).toBe(id);
  });

  it("link tới issue mã hoá id giống encodeURIComponent (cùng dạng URL toast mở)", async () => {
    const { router } = await load("/");
    for (const id of ["MDU6SXNzdWUx+/ab=", "a b?#%", "I_A"]) {
      expect(router.buildLocation({ to: "/issues/$id", params: { id } }).href).toBe(`/issues/${encodeURIComponent(id)}`);
    }
  });

  it.each(["/khong-co", "/issues/a/b/c", "/issues/", "/issues/x/", "/issues/%E0%A4%A"])("%s không khớp trọn route nào (trang không tìm thấy)", async (path) => {
    expect((await load(path)).routeId).toBeUndefined();
  });
});
