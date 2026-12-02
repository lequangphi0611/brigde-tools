import { describe, expect, it } from "vitest";
import { OnboardingQuery } from "./onboarding.ts";

const project = { id: "org:o/1", seq: 1, owner: "o", ownerType: "org" as const, number: 1, statusField: "Status", closedStatuses: [] };

describe("OnboardingQuery (022, 013a)", () => {
  it("có project", () => {
    expect(new OnboardingQuery({ configuredProjects: { list: () => [project] }, configFile: "/d/config.json" }).get()).toEqual({ hasProject: true, configFile: "/d/config.json" });
  });
  it("chưa có project, không biết file", () => {
    expect(new OnboardingQuery({ configuredProjects: { list: () => [] }, configFile: null }).get()).toEqual({ hasProject: false, configFile: null });
  });
});
