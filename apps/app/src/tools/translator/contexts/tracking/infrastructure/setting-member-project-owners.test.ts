import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { MEMBER_PROJECT_OWNERS_KEY, SettingMemberProjectOwners } from "./setting-member-project-owners.ts";

describe("SettingMemberProjectOwners (118 AC-8)", () => {
  const setup = () => {
    const settings = new SqliteSettingStore(openAppStorage({ path: ":memory:" }));
    return { settings, owners: new SettingMemberProjectOwners(settings) };
  };

  it("khoá tracking.memberProjectOwners; vắng khoá → []", () => {
    expect(MEMBER_PROJECT_OWNERS_KEY).toBe("tracking.memberProjectOwners");
    expect(setup().owners.list()).toEqual([]);
  });

  it("replace rồi list trả đúng thứ tự; replace [] → []", () => {
    const { settings, owners } = setup();
    owners.replace(["Fake", "acme"]);
    expect(owners.list()).toEqual(["Fake", "acme"]);
    expect(settings.get(MEMBER_PROJECT_OWNERS_KEY)).toBe('["Fake","acme"]');
    owners.replace([]);
    expect(owners.list()).toEqual([]);
  });

  it("JSON hỏng hoặc sai kiểu → []", () => {
    const { settings, owners } = setup();
    for (const raw of ["not json", "{}", '"fake"', "[1]", '["a", 2]', "null"]) {
      settings.set(MEMBER_PROJECT_OWNERS_KEY, raw);
      expect(owners.list()).toEqual([]);
    }
  });
});
