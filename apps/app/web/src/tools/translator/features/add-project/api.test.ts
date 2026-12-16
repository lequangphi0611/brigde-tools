import { describe, expect, it } from "vitest";
import { parseWizardError } from "./api.ts";

describe("parseWizardError", () => {
  it("mã đã biết kèm seq/source/reason", () => {
    expect(parseWizardError({ error: "already_tracked", seq: 2, source: "app" })).toEqual({ code: "already_tracked", seq: 2, source: "app" });
    expect(parseWizardError({ error: "github_failed", reason: "network" })).toEqual({ code: "github_failed", reason: "network" });
    expect(parseWizardError({ error: "project_not_found" })).toEqual({ code: "project_not_found" });
  });
  it("118: owner_not_allowed, tracked_not_granted (thân chỉ có mã)", () => {
    expect(parseWizardError({ error: "owner_not_allowed" })).toEqual({ code: "owner_not_allowed" });
    expect(parseWizardError({ error: "tracked_not_granted" })).toEqual({ code: "tracked_not_granted" });
  });
  it("mã lạ, hình lạ, không phải object → unknown", () => {
    expect(parseWizardError({ error: "invalid_input" })).toEqual({ code: "unknown" });
    expect(parseWizardError({ error: 5 })).toEqual({ code: "unknown" });
    expect(parseWizardError(undefined)).toEqual({ code: "unknown" });
    expect(parseWizardError(null)).toEqual({ code: "unknown" });
  });
  it("bỏ seq/source sai kiểu", () => {
    expect(parseWizardError({ error: "already_tracked", seq: "1", source: "x" })).toEqual({ code: "already_tracked" });
  });
});
