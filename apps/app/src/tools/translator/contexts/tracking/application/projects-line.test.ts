import { describe, expect, it } from "vitest";
import { formatAddLine, formatInspectLine, formatMemberOwnersLine, formatRemoveLine } from "./projects-line.ts";
import type { InspectProjectResult } from "./inspect-project.ts";

const ok = (fields: number, items: number): InspectProjectResult => ({
  kind: "ok",
  ref: { owner: "acme-secret", ownerType: "org", number: 4242 },
  description: {
    title: "ボード秘密",
    singleSelectFields: Array.from({ length: fields }, (_, i) => ({ name: `F${i}`, options: [] })),
    itemCount: items,
    sample: { items: Math.min(items, 100), repos: [{ repo: "acme-secret/web", issues: 1 }], inaccessible: 0 },
  },
  suggestion: { statusField: null, closedStatuses: [] },
});

describe("formatInspectLine / formatAddLine (013b AC-7)", () => {
  it("đúng các dòng trong Q-4", () => {
    expect(formatInspectLine(ok(1, 286), 812.4)).toBe("[projects] INSPECT OK fields=1 items=286 ms=812");
    expect(formatInspectLine({ kind: "invalid", reason: "wrong_host" }, 0)).toBe("[projects] INSPECT INVALID reason=wrong_host");
    expect(formatInspectLine({ kind: "already_tracked", seq: 1, source: "config" }, 0)).toBe("[projects] INSPECT DUPLICATE project=1");
    expect(formatInspectLine({ kind: "github_failed", reason: "project_not_found" }, 0)).toBe("[projects] INSPECT FAIL reason=project_not_found");
    expect(formatAddLine({ kind: "added", seq: 4, reactivated: false }, 1)).toBe("[projects] ADD project=4 reactivated=0 by=1");
    expect(formatAddLine({ kind: "added", seq: 3, reactivated: true }, 7)).toBe("[projects] ADD project=3 reactivated=1 by=7");
    expect(formatAddLine({ kind: "already_tracked", seq: 2, source: "app" }, 1)).toBe("[projects] ADD DUPLICATE project=2");
    expect(formatAddLine({ kind: "invalid", reason: "closed_without_field" }, 1)).toBe("[projects] ADD INVALID reason=closed_without_field");
  });

  it("không chứa owner, title, số project GitHub", () => {
    const line = formatInspectLine(ok(2, 7), 5);
    expect(line).not.toMatch(/acme-secret|ボード|4242/);
  });

  it("118 AC-13: OWNER_NOT_ALLOWED, NOT_GRANTED, ADD … by=", () => {
    expect(formatInspectLine({ kind: "owner_not_allowed" }, 3)).toBe("[projects] INSPECT OWNER_NOT_ALLOWED");
    expect(formatInspectLine({ kind: "tracked_not_granted", seq: 2 }, 3)).toBe("[projects] INSPECT NOT_GRANTED project=2");
    expect(formatAddLine({ kind: "added", seq: 3, reactivated: false }, 7)).toBe("[projects] ADD project=3 reactivated=0 by=7");
    expect(formatAddLine({ kind: "owner_not_allowed" }, 7)).toBe("[projects] ADD OWNER_NOT_ALLOWED");
    expect(formatAddLine({ kind: "tracked_not_granted", seq: 2 }, 7)).toBe("[projects] ADD NOT_GRANTED project=2");
  });

  it("118 AC-13: MEMBER_OWNERS chỉ số owner", () => {
    expect(formatMemberOwnersLine(2)).toBe("[projects] MEMBER_OWNERS count=2");
    expect(formatMemberOwnersLine(0)).toBe("[projects] MEMBER_OWNERS count=0");
  });
});

describe("formatRemoveLine (120a AC-15)", () => {
  it("đúng các dòng REMOVE, REMOVE DENIED, REMOVE NOT_FOUND", () => {
    expect(formatRemoveLine({ kind: "removed", seq: 2, purged: 1, kept: 1 }, 7, { grants: 2, invites: 1 })).toBe(
      "[projects] REMOVE project=2 by=7 purged=1 kept=1 grants=2 invites=1",
    );
    expect(formatRemoveLine({ kind: "removed", seq: 3, purged: 0, kept: 0 }, 1)).toBe("[projects] REMOVE project=3 by=1 purged=0 kept=0 grants=0 invites=0");
    expect(formatRemoveLine({ kind: "denied", reason: "shared_with_others", seq: 2 }, 7)).toBe("[projects] REMOVE DENIED reason=shared_with_others project=2 by=7");
    expect(formatRemoveLine({ kind: "denied", reason: "config_project", seq: 1 }, 1)).toBe("[projects] REMOVE DENIED reason=config_project project=1 by=1");
    expect(formatRemoveLine({ kind: "denied", reason: "not_adder", seq: 2 }, 8)).toBe("[projects] REMOVE DENIED reason=not_adder project=2 by=8");
    expect(formatRemoveLine({ kind: "project_not_found" }, 7)).toBe("[projects] REMOVE NOT_FOUND by=7");
  });
});
