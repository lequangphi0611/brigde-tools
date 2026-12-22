import { describe, expect, it } from "vitest";
import { parseSelfGrantResult, parseWizardError } from "./api.ts";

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

describe("119 parseWizardError: self_grantable, not_tracked", () => {
  it("self_grantable giữ title (chuỗi hoặc null)", () => {
    expect(parseWizardError({ error: "self_grantable", title: "Bảng thứ hai" })).toEqual({ code: "self_grantable", title: "Bảng thứ hai" });
    expect(parseWizardError({ error: "self_grantable", title: null })).toEqual({ code: "self_grantable", title: null });
    expect(parseWizardError({ error: "self_grantable" })).toEqual({ code: "self_grantable", title: null });
    expect(parseWizardError({ error: "self_grantable", title: 3 })).toEqual({ code: "self_grantable", title: null });
  });
  it("not_tracked là mã đã biết; title chỉ đọc ở self_grantable", () => {
    expect(parseWizardError({ error: "not_tracked" })).toEqual({ code: "not_tracked" });
    expect(parseWizardError({ error: "tracked_not_granted", title: "x" })).toEqual({ code: "tracked_not_granted" });
  });
});

describe("119 parseSelfGrantResult (POST /api/projects/self-grant)", () => {
  it("200 { seq } → granted", () => {
    expect(parseSelfGrantResult(200, { seq: 2 })).toEqual({ kind: "granted", seq: 2 });
  });
  it("409 theo mã; already_tracked kèm seq", () => {
    expect(parseSelfGrantResult(409, { error: "tracked_not_granted" })).toEqual({ kind: "error", code: "tracked_not_granted" });
    expect(parseSelfGrantResult(409, { error: "not_tracked" })).toEqual({ kind: "error", code: "not_tracked" });
    expect(parseSelfGrantResult(409, { error: "owner_not_allowed" })).toEqual({ kind: "error", code: "owner_not_allowed" });
    expect(parseSelfGrantResult(409, { error: "already_tracked", seq: 2, source: "app" })).toEqual({ kind: "error", code: "already_tracked", seq: 2 });
  });
  it("mạng, 5xx, 400 (invalid_input, lỗi parse), phản hồi lạ → unknown", () => {
    expect(parseSelfGrantResult(null, undefined)).toEqual({ kind: "error", code: "unknown" });
    expect(parseSelfGrantResult(500, { error: "internal" })).toEqual({ kind: "error", code: "unknown" });
    expect(parseSelfGrantResult(400, { error: "invalid_input" })).toEqual({ kind: "error", code: "unknown" });
    expect(parseSelfGrantResult(400, { error: "invalid_url" })).toEqual({ kind: "error", code: "unknown" });
    expect(parseSelfGrantResult(200, { seq: "2" })).toEqual({ kind: "error", code: "unknown" });
    expect(parseSelfGrantResult(409, { error: "self_grantable" })).toEqual({ kind: "error", code: "unknown" });
    expect(parseSelfGrantResult(409, { error: "already_tracked" })).toEqual({ kind: "error", code: "unknown" });
  });
});
