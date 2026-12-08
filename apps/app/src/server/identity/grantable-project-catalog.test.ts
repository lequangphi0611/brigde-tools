import { describe, expect, it } from "vitest";
import { createGrantableProjectCatalog } from "./grantable-project-catalog.ts";

describe("058 createGrantableProjectCatalog", () => {
  const catalog = createGrantableProjectCatalog({ translator: { listProjects: () => [{ id: "org:fake/1", owner: "fake", number: 1, title: "Fake Project" }, { id: "org:fake/2", owner: "fake", number: 2, title: null }] } });
  it("translator: project đang theo dõi; tool khác: rỗng", () => {
    expect(catalog.projectsOf("translator")).toEqual([
      { id: "org:fake/1", title: "Fake Project", ref: "fake/1" },
      { id: "org:fake/2", title: null, ref: "fake/2" },
    ]);
    expect(catalog.projectsOf("x")).toEqual([]);
  });
});
