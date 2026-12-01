import { describe, expect, it } from "vitest";
import { issuePath, parseRoute } from "./route.ts";

describe("parseRoute", () => {
  it("/ là inbox", () => expect(parseRoute("/")).toEqual({ kind: "inbox" }));
  it("/issues/<id> giải mã id", () => {
    expect(parseRoute("/issues/I_A")).toEqual({ kind: "issue", id: "I_A" });
    const id = "MDU6SXNzdWUx+/ab=";
    expect(parseRoute(issuePath(id))).toEqual({ kind: "issue", id });
  });
  it("đường lạ hoặc id hỏng là unknown", () => {
    expect(parseRoute("/khong-co/trang-nay")).toEqual({ kind: "unknown" });
    expect(parseRoute("/issues/")).toEqual({ kind: "unknown" });
    expect(parseRoute("/issues/a/b")).toEqual({ kind: "unknown" });
    expect(parseRoute("/issues/%E0%A4%A")).toEqual({ kind: "unknown" });
  });
});
