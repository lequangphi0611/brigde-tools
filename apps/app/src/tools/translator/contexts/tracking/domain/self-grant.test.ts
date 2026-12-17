import { describe, expect, it } from "vitest";
import { checkTrackedBoard, defaultRestricted, selfGrantDecision } from "./self-grant.ts";

const OPEN = { id: "org:fake/2", seq: 2, restricted: false };
const CLOSED = { id: "org:fake/1", seq: 1, restricted: true };

describe("selfGrantDecision (119 AC-7, D-2)", () => {
  it("tracked + trong phạm vi → already_granted, kể cả owner không được phép, kể cả restricted", () => {
    expect(selfGrantDecision({ tracked: OPEN, inScope: true, ownerAllowed: true })).toBe("already_granted");
    expect(selfGrantDecision({ tracked: OPEN, inScope: true, ownerAllowed: false })).toBe("already_granted");
    expect(selfGrantDecision({ tracked: CLOSED, inScope: true, ownerAllowed: false })).toBe("already_granted");
  });

  it("owner không được phép → owner_not_allowed (tracked ngoài phạm vi kể cả restricted; không tracked)", () => {
    expect(selfGrantDecision({ tracked: OPEN, inScope: false, ownerAllowed: false })).toBe("owner_not_allowed");
    expect(selfGrantDecision({ tracked: CLOSED, inScope: false, ownerAllowed: false })).toBe("owner_not_allowed");
    expect(selfGrantDecision({ tracked: null, inScope: false, ownerAllowed: false })).toBe("owner_not_allowed");
  });

  it("không tracked, owner được phép → not_tracked; tracked restricted → restricted; tracked không restricted → grantable", () => {
    expect(selfGrantDecision({ tracked: null, inScope: false, ownerAllowed: true })).toBe("not_tracked");
    expect(selfGrantDecision({ tracked: CLOSED, inScope: false, ownerAllowed: true })).toBe("restricted");
    expect(selfGrantDecision({ tracked: OPEN, inScope: false, ownerAllowed: true })).toBe("grantable");
  });
});

describe("defaultRestricted (119 AC-7, D-1, câu 1 = Mở sẵn)", () => {
  it("admin thêm → false; member thêm → true; hàng config mới → false", () => {
    expect(defaultRestricted("add_all")).toBe(false);
    expect(defaultRestricted("add_only")).toBe(true);
    expect(defaultRestricted("config_new")).toBe(false);
  });
});

describe("checkTrackedBoard (119 D-2, D-3)", () => {
  const board = (restricted: boolean) =>
    ({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2, seq: 2, title: "Bảng", source: "app", restricted }) as unknown as Parameters<typeof checkTrackedBoard>[0];
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  const ALL = { kind: "all" as const };
  const never = () => {
    throw new Error("không được đọc danh sách owner");
  };

  it("ánh xạ quyết định sang kết quả; phạm vi all và board trong phạm vi không đọc danh sách owner", () => {
    expect(checkTrackedBoard(board(true), only("org:fake/2"), never)).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(checkTrackedBoard(board(false), ALL, never)).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(checkTrackedBoard(null, ALL, never)).toEqual({ kind: "not_tracked" });
    expect(checkTrackedBoard(board(false), only(), () => false)).toEqual({ kind: "owner_not_allowed" });
    expect(checkTrackedBoard(null, only(), () => false)).toEqual({ kind: "owner_not_allowed" });
    expect(checkTrackedBoard(null, only(), () => true)).toEqual({ kind: "not_tracked" });
    expect(checkTrackedBoard(board(true), only(), () => true)).toEqual({ kind: "tracked_not_granted", seq: 2 });
    expect(checkTrackedBoard(board(false), only(), () => true)).toEqual({ kind: "self_grantable", id: "org:fake/2", seq: 2, title: "Bảng" });
  });
});
