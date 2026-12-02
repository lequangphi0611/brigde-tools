import { describe, expect, it } from "vitest";
import { StaticConfiguredProject } from "../contexts/tracking/infrastructure/static-configured-project.ts";
import { OnboardingQuery } from "./onboarding.ts";

const project = { owner: "o", ownerType: "org" as const, number: 1, statusField: "Status", closedStatuses: [] };

describe("OnboardingQuery (022)", () => {
  it("có project", () => {
    expect(new OnboardingQuery({ configuredProject: new StaticConfiguredProject(project), configFile: "/d/config.json" }).get()).toEqual({ hasProject: true, configFile: "/d/config.json" });
  });
  it("chưa có project, không biết file", () => {
    expect(new OnboardingQuery({ configuredProject: new StaticConfiguredProject(null), configFile: null }).get()).toEqual({ hasProject: false, configFile: null });
  });
});
