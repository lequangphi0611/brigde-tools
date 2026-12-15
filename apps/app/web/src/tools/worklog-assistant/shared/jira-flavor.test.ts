import { describe, expect, it } from "vitest";
import { copyFlavorOf, parseJiraFlavor } from "./jira-flavor.ts";

describe("102 AC-13 loại Jira cho web", () => {
  it("parseJiraFlavor: chỉ server/cloud, còn lại null", () => {
    expect(parseJiraFlavor({ flavor: "server" })).toBe("server");
    expect(parseJiraFlavor({ flavor: "cloud" })).toBe("cloud");
    for (const bad of [{ flavor: "dc" }, { flavor: null }, {}, null, "cloud", 1]) expect(parseJiraFlavor(bad)).toBeNull();
  });
  it("câu chưa kết nối: đang tải hay lỗi → server; cloud chỉ khi đã tải cloud", () => {
    expect(copyFlavorOf(undefined)).toBe("server");
    expect(copyFlavorOf("server")).toBe("server");
    expect(copyFlavorOf("cloud")).toBe("cloud");
  });
});
