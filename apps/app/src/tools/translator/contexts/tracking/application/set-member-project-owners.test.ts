import { describe, expect, it } from "vitest";
import { MemorySettingStore } from "../../../../../shared/testing/memory-setting-store.ts";
import { SettingMemberProjectOwners } from "../infrastructure/setting-member-project-owners.ts";
import { SetMemberProjectOwners } from "./set-member-project-owners.ts";

describe("SetMemberProjectOwners (118 AC-8, AC-13)", () => {
  const setup = () => {
    const settings = new MemorySettingStore();
    const owners = new SettingMemberProjectOwners(settings);
    const lines: string[] = [];
    return { settings, owners, lines, useCase: new SetMemberProjectOwners({ owners, log: (l) => lines.push(l) }) };
  };

  it("chuẩn hoá, thay toàn bộ, log số owner (không tên)", () => {
    const { owners, lines, useCase } = setup();
    owners.replace(["old"]);
    expect(useCase.run(["Fake", "acme", "fake "])).toEqual({ ok: true, owners: ["Fake", "acme"] });
    expect(owners.list()).toEqual(["Fake", "acme"]);
    expect(useCase.run([])).toEqual({ ok: true, owners: [] });
    expect(owners.list()).toEqual([]);
    expect(lines).toEqual(["[projects] MEMBER_OWNERS count=2", "[projects] MEMBER_OWNERS count=0"]);
  });

  it("lỗi → không ghi, không log", () => {
    const { settings, owners, lines, useCase } = setup();
    owners.replace(["keep"]);
    const writes = settings.writes;
    expect(useCase.run(["fake", "", "bad owner"])).toEqual({ ok: false, error: "invalid_owner", index: 2 });
    expect(useCase.run(Array.from({ length: 51 }, (_, i) => `o${i}`))).toEqual({ ok: false, error: "too_many" });
    expect(settings.writes).toBe(writes);
    expect(owners.list()).toEqual(["keep"]);
    expect(lines).toEqual([]);
  });
});
