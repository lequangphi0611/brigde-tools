import { describe, expect, it } from "vitest";
import { StaticConfiguredProject } from "./static-configured-project.ts";

describe("022 StaticConfiguredProject", () => {
  it("trả đúng giá trị đã cấu hình, kể cả null", () => {
    const p = { owner: "o", ownerType: "org" as const, number: 1, statusField: "Status", closedStatuses: [] };
    expect(new StaticConfiguredProject(p).get()).toBe(p);
    expect(new StaticConfiguredProject(null).get()).toBeNull();
  });
});
