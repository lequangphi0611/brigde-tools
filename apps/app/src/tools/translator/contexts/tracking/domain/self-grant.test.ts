import { describe, expect, it } from "vitest";
import { defaultRestricted, selfGrantDecision } from "./self-grant.ts";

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
