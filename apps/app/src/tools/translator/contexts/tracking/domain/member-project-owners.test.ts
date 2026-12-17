import { describe, expect, it } from "vitest";
import { isOwnerAllowed, normalizeMemberProjectOwners } from "./member-project-owners.ts";

describe("normalizeMemberProjectOwners (118 AC-8)", () => {
  it("trim, bỏ rỗng, khử trùng không phân biệt hoa thường, giữ cách viết đầu và thứ tự", () => {
    expect(normalizeMemberProjectOwners([" Fake ", "acme", "FAKE", ""])).toEqual({ ok: true, owners: ["Fake", "acme"] });
    expect(normalizeMemberProjectOwners([])).toEqual({ ok: true, owners: [] });
    expect(normalizeMemberProjectOwners(["", "  "])).toEqual({ ok: true, owners: [] });
    expect(normalizeMemberProjectOwners(["a.b", "c_d", "e-f", "9x"])).toEqual({ ok: true, owners: ["a.b", "c_d", "e-f", "9x"] });
  });

  it("owner sai → invalid_owner với index trong mảng đầu vào (tính cả dòng trống)", () => {
    expect(normalizeMemberProjectOwners(["a b"])).toEqual({ ok: false, error: "invalid_owner", index: 0 });
    expect(normalizeMemberProjectOwners(["ok", "-bad"])).toEqual({ ok: false, error: "invalid_owner", index: 1 });
    expect(normalizeMemberProjectOwners(["fake", "", "bad owner"])).toEqual({ ok: false, error: "invalid_owner", index: 2 });
    expect(normalizeMemberProjectOwners(["a".repeat(101)])).toEqual({ ok: false, error: "invalid_owner", index: 0 });
    expect(normalizeMemberProjectOwners(["a".repeat(100)])).toEqual({ ok: true, owners: ["a".repeat(100)] });
    expect(normalizeMemberProjectOwners([".x"])).toMatchObject({ error: "invalid_owner" });
  });

  it("quá 50 owner khác nhau → too_many; 50 owner và trùng thì được", () => {
    const fifty = Array.from({ length: 50 }, (_, i) => `o${i}`);
    expect(normalizeMemberProjectOwners([...fifty, "o51"])).toEqual({ ok: false, error: "too_many" });
    expect(normalizeMemberProjectOwners([...fifty, "O0"])).toEqual({ ok: true, owners: fifty });
  });
});

describe("isOwnerAllowed (118 AC-8)", () => {
  it("so không phân biệt hoa thường; rỗng → false; không so tiền tố", () => {
    expect(isOwnerAllowed(["Fake"], "fake")).toBe(true);
    expect(isOwnerAllowed([], "fake")).toBe(false);
    expect(isOwnerAllowed(["fake"], "fake2")).toBe(false);
  });
});
