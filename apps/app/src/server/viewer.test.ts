import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { setCurrentUser } from "./identity/current-user.ts";
import { currentViewer } from "./viewer.ts";

const user = (userId: number) => ({ userId, username: "u", role: "admin" as const, sessionTokenHash: "h", mustChangePassword: false });

describe("029 AC-15 currentViewer", () => {
  it("là user:<id> của người dùng hiện tại, bất kể header hay cookie", async () => {
    const app = new Hono();
    app.get("/:id", (c) => {
      setCurrentUser(c, user(Number(c.req.param("id"))));
      return c.text(currentViewer(c));
    });
    expect(await (await app.request("/1")).text()).toBe("user:1");
    const res = await app.request("/2", { headers: { cookie: "viewer=admin", authorization: "Bearer x", "x-viewer": "u1" } });
    expect(await res.text()).toBe("user:2");
  });

  it("chưa có người dùng trong context → ném, không rơi về local", async () => {
    const app = new Hono();
    app.get("/", (c) => c.text(currentViewer(c)));
    expect((await app.request("/")).status).toBe(500);
  });
});
