import { describe, expect, it } from "vitest";
import { sameRef } from "./item-ref.ts";
import { importantDecision, parseDue } from "./priority-signal.ts";

describe("150a AC-15 hạn là một ngày có thật từ 2000 đến 2099", () => {
  it("nhận hai đầu khoảng và ngày đã qua", () => {
    expect(["2000-01-01", "2026-11-28", "2099-12-31"].map(parseDue)).toEqual(["2000-01-01", "2026-11-28", "2099-12-31"]);
  });
  it("từ chối ngày không có thật, sai dạng, ngoài khoảng", () => {
    for (const raw of ["2026-02-30", "2026-2-3", "04/12/2026", "", "1999-12-31", "2100-01-01", "0026-12-03", "2026-12-04T00:00:00Z"]) expect(parseDue(raw)).toBeNull();
  });
});

describe("150a AC-15 mốc đánh dấu Quan trọng", () => {
  it("đánh dấu lấy mốc bây giờ; đánh dấu lại giữ mốc cũ", () => {
    expect(importantDecision(null, true, "t2")).toEqual({ changed: true, importantAt: "t2" });
    expect(importantDecision("t1", true, "t2")).toEqual({ changed: false, importantAt: "t1" });
  });
  it("bỏ cờ xoá mốc; bỏ cờ việc chưa có cờ thì không ghi", () => {
    expect(importantDecision("t1", false, "t2")).toEqual({ changed: true, importantAt: null });
    expect(importantDecision(null, false, "t2")).toEqual({ changed: false, importantAt: null });
  });
});

describe("150a tham chiếu dùng chung với Hôm nay", () => {
  it("bằng nhau khi cùng loại và id", () => {
    expect(sameRef({ kind: "task", id: 1 }, { kind: "task", id: 1 })).toBe(true);
    expect(sameRef({ kind: "task", id: 1 }, { kind: "task", id: 2 })).toBe(false);
  });
});
