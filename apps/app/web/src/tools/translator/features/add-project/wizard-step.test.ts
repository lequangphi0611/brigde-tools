import { describe, expect, it } from "vitest";
import { neighbour, resolveStep, stepNumber, stepsOf, stepStatus } from "./wizard-step.ts";

describe("resolveStep", () => {
  it("giá trị sai hoặc thiếu → bước đầu của luồng", () => {
    expect(resolveStep("onboarding", undefined, false)).toBe("env");
    expect(resolveStep("onboarding", "abc", true)).toBe("env");
    expect(resolveStep("add", undefined, false)).toBe("project");
  });
  it("env không thuộc luồng add → bước đầu (project)", () => {
    expect(resolveStep("add", "env", true)).toBe("project");
  });
  it("rules/confirm chưa có kết quả kiểm → project", () => {
    expect(resolveStep("onboarding", "rules", false)).toBe("project");
    expect(resolveStep("add", "confirm", false)).toBe("project");
  });
  it("có kết quả kiểm: giữ bước", () => {
    expect(resolveStep("onboarding", "rules", true)).toBe("rules");
    expect(resolveStep("add", "confirm", true)).toBe("confirm");
    expect(resolveStep("onboarding", "project", false)).toBe("project");
    expect(resolveStep("onboarding", "env", false)).toBe("env");
  });
});

describe("neighbour / stepNumber / stepStatus", () => {
  it("onboarding 4 bước, add 3 bước đánh số từ 1", () => {
    expect(stepsOf("onboarding")).toHaveLength(4);
    expect(stepsOf("add")).toEqual(["project", "rules", "confirm"]);
    expect(stepNumber("add", "project")).toBe(1);
    expect(stepNumber("onboarding", "project")).toBe(2);
  });
  it("bước kế và bước trước; hết đường thì null", () => {
    expect(neighbour("onboarding", "env", "next")).toBe("project");
    expect(neighbour("onboarding", "project", "back")).toBe("env");
    expect(neighbour("add", "project", "back")).toBeNull();
    expect(neighbour("add", "confirm", "next")).toBeNull();
  });
  it("trạng thái mục thanh bước", () => {
    expect(stepStatus("onboarding", "env", "rules")).toBe("done");
    expect(stepStatus("onboarding", "rules", "rules")).toBe("current");
    expect(stepStatus("onboarding", "confirm", "rules")).toBe("upcoming");
  });
});
