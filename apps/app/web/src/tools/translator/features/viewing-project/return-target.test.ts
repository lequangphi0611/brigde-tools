import { describe, expect, it } from "vitest";
import { FROM_KEY, fromState, readFrom, withoutProjectParam } from "./return-target.ts";

describe("return-target (048 AC-25/26)", () => {
  it("đọc màn trước; bỏ giá trị lạ", () => {
    expect(readFrom({ [FROM_KEY]: "/backlog?state=all" })).toBe("/backlog?state=all");
    expect(readFrom({})).toBeNull();
    expect(readFrom(undefined)).toBeNull();
    expect(readFrom({ [FROM_KEY]: "//evil.example" })).toBeNull();
    expect(readFrom({ [FROM_KEY]: "https://evil.example" })).toBeNull();
    expect(readFrom({ [FROM_KEY]: 3 })).toBeNull();
  });

  it("ghi màn hiện tại; trên /projects giữ giá trị cũ", () => {
    expect(fromState(false, "/queue", {})).toEqual({ [FROM_KEY]: "/queue" });
    expect(fromState(true, "/projects", { [FROM_KEY]: "/backlog" })).toEqual({ [FROM_KEY]: "/backlog" });
    expect(fromState(true, "/projects", {})).toEqual({});
  });

  it("bỏ tham số project khỏi màn trước, giữ phần còn lại", () => {
    expect(fromState(false, "/backlog?project=2&state=all", {})).toEqual({ [FROM_KEY]: "/backlog?state=all" });
    expect(withoutProjectParam("/backlog?project=2")).toBe("/backlog");
    expect(withoutProjectParam("/queue")).toBe("/queue");
    expect(withoutProjectParam("/inbox?q=a%20b&project=3#x")).toBe("/inbox?q=a+b#x");
  });
});
