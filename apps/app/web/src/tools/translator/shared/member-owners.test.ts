import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canMemberAddProject, newProjectAccess, ownersText, pickMemberOwners, readMemberOwners } from "./member-owners.ts";

describe("118 AC-14 canMemberAddProject", () => {
  it("chưa tải / lỗi tải / rỗng → false; ≥ 1 owner → true", () => {
    expect(canMemberAddProject(undefined)).toBe(false);
    expect(canMemberAddProject(null)).toBe(false);
    expect(canMemberAddProject([])).toBe(false);
    expect(canMemberAddProject(["fake"])).toBe(true);
  });
});

describe("118 AC-14 newProjectAccess (guard /projects/new)", () => {
  it("admin luôn vào, kể cả danh sách rỗng hoặc lỗi", () => {
    expect(newProjectAccess(true, [])).toBe("enter");
    expect(newProjectAccess(true, "error")).toBe("enter");
  });
  it("member: rỗng → admin_only; có owner → vào; lỗi đọc → vào", () => {
    expect(newProjectAccess(false, [])).toBe("admin_only");
    expect(newProjectAccess(false, ["fake"])).toBe("enter");
    expect(newProjectAccess(false, "error")).toBe("enter");
  });
});

describe("ownersText, pickMemberOwners", () => {
  it("liệt kê đủ, cách nhau dấu phẩy", () => {
    expect(ownersText(["Fake", "acme"])).toBe("Fake, acme");
    expect(ownersText(["fake"])).toBe("fake");
  });
  it("thân hợp lệ → mảng; hình lạ → ném", () => {
    expect(pickMemberOwners({ owners: ["a"] })).toEqual(["a"]);
    expect(() => pickMemberOwners({ owners: [1] })).toThrow();
    expect(() => pickMemberOwners(null)).toThrow();
  });
});

describe("readMemberOwners", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("200 → mảng; 500 hoặc mạng hỏng → error", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ owners: ["fake"] }), { status: 200 }));
    expect(await readMemberOwners(new QueryClient({ defaultOptions: { queries: { retry: false } } }))).toEqual(["fake"]);
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    expect(await readMemberOwners(new QueryClient({ defaultOptions: { queries: { retry: false } } }))).toBe("error");
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("network");
    });
    expect(await readMemberOwners(new QueryClient({ defaultOptions: { queries: { retry: false } } }))).toBe("error");
  });
});
