import { describe, expect, it } from "vitest";
import { inScope } from "./project-scope.ts";

describe("inScope", () => {
  it("all: mọi project; only: chỉ project trong tập (tập rỗng: không project nào)", () => {
    expect(inScope({ kind: "all" }, "org:a/1")).toBe(true);
    expect(inScope({ kind: "only", projectIds: new Set(["org:a/1"]) }, "org:a/1")).toBe(true);
    expect(inScope({ kind: "only", projectIds: new Set(["org:a/1"]) }, "org:a/2")).toBe(false);
    expect(inScope({ kind: "only", projectIds: new Set() }, "org:a/1")).toBe(false);
  });
});
