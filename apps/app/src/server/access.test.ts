import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { projectScopeOf } from "./access.ts";
import { setUserAccess } from "./identity/current-user.ts";

describe("030 AC-11 projectScopeOf (server)", () => {
  it("đọc quyền đã gắn vào context", async () => {
    const app = new Hono();
    app.get("/full", (c) => (setUserAccess(c, { kind: "full" }), c.json({ ...projectScopeOf("translator")(c) })));
    app.get("/only", (c) => {
      setUserAccess(c, { kind: "granted", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
      const s = projectScopeOf("translator")(c);
      return c.json({ kind: s.kind, ids: s.kind === "only" ? [...s.projectIds] : null });
    });
    expect(await (await app.request("/full")).json()).toEqual({ kind: "all" });
    expect(await (await app.request("/only")).json()).toEqual({ kind: "only", ids: ["org:fake/1"] });
  });

  it("chưa qua cổng hoặc tool không được cấp → ném (500), không mở rộng phạm vi", async () => {
    const app = new Hono();
    app.get("/none", (c) => c.json(projectScopeOf("translator")(c)));
    app.get("/ungranted", (c) => (setUserAccess(c, { kind: "granted", tools: [] }), c.json(projectScopeOf("translator")(c))));
    expect((await app.request("/none")).status).toBe(500);
    expect((await app.request("/ungranted")).status).toBe(500);
  });
});
