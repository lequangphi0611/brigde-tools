import { describe, expect, it } from "vitest";
import { sameProjectRef } from "./project-ref.ts";

const p = (owner: string, ownerType: "org" | "user", number: number) => ({ owner, ownerType, number });

describe("sameProjectRef", () => {
  it("owner không phân biệt hoa thường; ownerType và number phải khớp", () => {
    expect(sameProjectRef(p("Acme", "org", 5), p("acme", "org", 5))).toBe(true);
    expect(sameProjectRef(p("acme", "org", 5), p("acme", "user", 5))).toBe(false);
    expect(sameProjectRef(p("acme", "org", 5), p("acme", "org", 6))).toBe(false);
  });
});
