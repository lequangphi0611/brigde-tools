import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { currentViewer } from "./viewer.ts";

describe("048 AC-6 currentViewer", () => {
  it("luôn là local, bất kể header hay cookie", async () => {
    const app = new Hono();
    app.get("/", (c) => c.text(currentViewer(c)));
    expect(await (await app.request("/")).text()).toBe("local");
    const res = await app.request("/", { headers: { cookie: "viewer=admin", authorization: "Bearer x", "x-viewer": "u1" } });
    expect(await res.text()).toBe("local");
  });
});
