import { describe, expect, it } from "vitest";
import { formatAddLine, formatCloseRuleInspectLine, formatCloseRuleLine, formatInspectLine, formatMemberOwnersLine, formatRemoveLine, formatRestrictedLine, formatSelfGrantLine } from "./projects-line.ts";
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

describe("formatCloseRuleLine / formatCloseRuleInspectLine (120b AC-12, D-7)", () => {
  it("đúng các dòng CLOSE_RULE", () => {
    expect(formatCloseRuleLine({ kind: "changed", seq: 2, changed: true, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] } }, 1)).toBe(
      "[projects] CLOSE_RULE project=2 by=1 field=set closed=2 changed=true",
    );
    expect(formatCloseRuleLine({ kind: "changed", seq: 2, changed: false, rule: { statusField: null, closedStatuses: [] } }, 7)).toBe(
      "[projects] CLOSE_RULE project=2 by=7 field=none closed=0 changed=false",
    );
    expect(formatCloseRuleLine({ kind: "denied", reason: "config_project", seq: 1 }, 1)).toBe("[projects] CLOSE_RULE DENIED reason=config_project project=1 by=1");
    expect(formatCloseRuleLine({ kind: "denied", reason: "not_adder", seq: 2 }, 8)).toBe("[projects] CLOSE_RULE DENIED reason=not_adder project=2 by=8");
    expect(formatCloseRuleLine({ kind: "denied", reason: "shared_with_others", seq: 2 }, 7)).toBe("[projects] CLOSE_RULE DENIED reason=shared_with_others project=2 by=7");
    expect(formatCloseRuleLine({ kind: "project_not_found" }, 7)).toBe("[projects] CLOSE_RULE NOT_FOUND by=7");
    expect(formatCloseRuleLine({ kind: "invalid", reason: "closed_without_field" }, 7)).toBe("[projects] CLOSE_RULE INVALID reason=closed_without_field by=7");
  });

  it("đúng các dòng CLOSE_RULE INSPECT", () => {
    const ok = {
      kind: "ok" as const,
      seq: 2,
      title: "ボード秘密",
      rule: { statusField: "ステータス秘密", closedStatuses: ["完了秘密"] },
      fields: [{ name: "ステータス秘密", options: ["完了秘密", "Todo"] }],
      suggestion: { statusField: "ステータス秘密", closedStatuses: ["完了秘密"] },
    };
    expect(formatCloseRuleInspectLine(ok, 7)).toBe("[projects] CLOSE_RULE INSPECT OK project=2 by=7");
    expect(formatCloseRuleInspectLine({ kind: "denied", reason: "config_project", seq: 1 }, 1)).toBe("[projects] CLOSE_RULE INSPECT DENIED reason=config_project project=1 by=1");
    expect(formatCloseRuleInspectLine({ kind: "denied", reason: "not_adder", seq: 2 }, 8)).toBe("[projects] CLOSE_RULE INSPECT DENIED reason=not_adder project=2 by=8");
    expect(formatCloseRuleInspectLine({ kind: "denied", reason: "shared_with_others", seq: 2 }, 7)).toBe(
      "[projects] CLOSE_RULE INSPECT DENIED reason=shared_with_others project=2 by=7",
    );
    expect(formatCloseRuleInspectLine({ kind: "project_not_found" }, 7)).toBe("[projects] CLOSE_RULE INSPECT NOT_FOUND by=7");
    expect(formatCloseRuleInspectLine({ kind: "github_failed", reason: "network", seq: 2 }, 1)).toBe("[projects] CLOSE_RULE INSPECT FAIL reason=network project=2 by=1");
    expect(formatCloseRuleInspectLine({ kind: "github_failed", reason: "project_not_found", seq: 2 }, 1)).toBe(
      "[projects] CLOSE_RULE INSPECT FAIL reason=project_not_found project=2 by=1",
    );
  });

  it("không chứa tên field, tên option, title", () => {
    const line = [
      formatCloseRuleLine({ kind: "changed", seq: 2, changed: true, rule: { statusField: "ステータス秘密", closedStatuses: ["完了秘密"] } }, 7),
      formatCloseRuleInspectLine(
        {
          kind: "ok",
          seq: 2,
          title: "ボード秘密",
          rule: { statusField: "ステータス秘密", closedStatuses: ["完了秘密"] },
          fields: [{ name: "ステータス秘密", options: ["完了秘密"] }],
          suggestion: { statusField: null, closedStatuses: [] },
        },
        7,
      ),
    ].join("\n");
    expect(line).not.toMatch(/秘密|Status/);
  });
});

describe("119 AC-13: INSPECT/ADD SELF_GRANTABLE", () => {
  it("chỉ seq, không title", () => {
    expect(formatInspectLine({ kind: "self_grantable", seq: 2, title: "ボード秘密" }, 3)).toBe("[projects] INSPECT SELF_GRANTABLE project=2");
    expect(formatAddLine({ kind: "self_grantable", seq: 2, title: "ボード秘密" }, 7)).toBe("[projects] ADD SELF_GRANTABLE project=2");
  });
});

describe("119 AC-13: SELF_GRANT", () => {
  it("SELF_GRANT, SELF_GRANT DENIED theo lý do (kèm project khi có hàng)", () => {
    expect(formatSelfGrantLine({ kind: "granted", seq: 2 }, 7)).toBe("[projects] SELF_GRANT project=2 by=7");
    expect(formatSelfGrantLine({ kind: "tracked_not_granted", seq: 1 }, 7)).toBe("[projects] SELF_GRANT DENIED reason=restricted project=1 by=7");
    expect(formatSelfGrantLine({ kind: "not_tracked" }, 7)).toBe("[projects] SELF_GRANT DENIED reason=not_tracked by=7");
    expect(formatSelfGrantLine({ kind: "owner_not_allowed" }, 7)).toBe("[projects] SELF_GRANT DENIED reason=owner_not_allowed by=7");
    expect(formatSelfGrantLine({ kind: "already_tracked", seq: 2, source: "app" }, 7)).toBe("[projects] SELF_GRANT DENIED reason=already_granted project=2 by=7");
    expect(formatSelfGrantLine({ kind: "invalid", reason: "invalid_url" }, 7)).toBe("[projects] SELF_GRANT DENIED reason=invalid by=7");
  });
});

describe("119 AC-13: RESTRICTED", () => {
  it("RESTRICTED project=… value=0|1 by=…, RESTRICTED NOT_FOUND by=…", () => {
    expect(formatRestrictedLine({ kind: "ok", seq: 2, restricted: true }, 1)).toBe("[projects] RESTRICTED project=2 value=1 by=1");
    expect(formatRestrictedLine({ kind: "ok", seq: 2, restricted: false }, 1)).toBe("[projects] RESTRICTED project=2 value=0 by=1");
    expect(formatRestrictedLine({ kind: "project_not_found" }, 1)).toBe("[projects] RESTRICTED NOT_FOUND by=1");
  });
});
