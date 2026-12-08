import { describe, expect, it } from "vitest";
import { formatProjectsSyncLine } from "./projects-sync-line.ts";

describe("formatProjectsSyncLine (013a AC-4)", () => {
  it("chỉ có số đếm", () => {
    expect(formatProjectsSyncLine({ active: 2, added: 1, updated: 0, removed: 0 })).toBe("[projects] SYNC active=2 added=1 updated=0 removed=0");
  });
  it("không chứa owner/title dù kết quả có mang thêm trường lạ", () => {
    const line = formatProjectsSyncLine({ active: 1, added: 0, updated: 0, removed: 0, owner: "acme-secret", title: "ボード" } as never);
    expect(line).not.toContain("acme-secret");
    expect(line).not.toContain("ボード");
  });
});
