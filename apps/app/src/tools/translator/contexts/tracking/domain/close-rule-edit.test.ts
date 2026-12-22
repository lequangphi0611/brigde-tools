import { describe, expect, it } from "vitest";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { closeRuleEditDecision } from "./close-rule-edit.ts";
import { projectRemovalDecision, type ProjectAudienceOf } from "./project-removal.ts";
import type { AddedBy, ProjectSource } from "./issue.ts";

const ALL: ProjectScope = { kind: "all" };
const ONLY_P2: ProjectScope = { kind: "only", projectIds: new Set(["org:fake/2"]) };
const BY_7: AddedBy = { userId: 7, at: "2026-12-01T00:00:00.000Z" };
const BY_8: AddedBy = { userId: 8, at: "2026-12-01T00:00:00.000Z" };
const NOBODY: ProjectAudienceOf = { memberIds: [], activeInviteCount: 0 };

interface Case {
  readonly name: string;
  readonly project: { readonly source: ProjectSource; readonly addedBy: AddedBy | null };
  readonly editor: { readonly userId: number; readonly scope: ProjectScope };
  readonly audience: ProjectAudienceOf;
  readonly expected: ReturnType<typeof closeRuleEditDecision>;
}

/** Bảng ca dùng chung (120b AC-8): cùng thứ tự và cùng lý do với quyết định gỡ board của 120a. */
const CASES: readonly Case[] = [
  { name: "config + admin", project: { source: "config", addedBy: null }, editor: { userId: 1, scope: ALL }, audience: NOBODY, expected: { ok: false, reason: "config_project" } },
  {
    name: "config + admin, audience có người khác",
    project: { source: "config", addedBy: null },
    editor: { userId: 1, scope: ALL },
    audience: { memberIds: [9], activeInviteCount: 2 },
    expected: { ok: false, reason: "config_project" },
  },
  { name: "config + người thêm", project: { source: "config", addedBy: BY_7 }, editor: { userId: 7, scope: ONLY_P2 }, audience: NOBODY, expected: { ok: false, reason: "config_project" } },
  { name: "app + admin, addedBy null", project: { source: "app", addedBy: null }, editor: { userId: 1, scope: ALL }, audience: NOBODY, expected: { ok: true } },
  {
    name: "app + admin, người khác thêm, audience có người",
    project: { source: "app", addedBy: BY_8 },
    editor: { userId: 1, scope: ALL },
    audience: { memberIds: [9], activeInviteCount: 2 },
    expected: { ok: true },
  },
  { name: "only, addedBy null", project: { source: "app", addedBy: null }, editor: { userId: 7, scope: ONLY_P2 }, audience: NOBODY, expected: { ok: false, reason: "not_adder" } },
  { name: "only, người khác thêm", project: { source: "app", addedBy: BY_8 }, editor: { userId: 7, scope: ONLY_P2 }, audience: NOBODY, expected: { ok: false, reason: "not_adder" } },
  {
    name: "only, người khác thêm, audience có người (not_adder đứng trước)",
    project: { source: "app", addedBy: BY_8 },
    editor: { userId: 7, scope: ONLY_P2 },
    audience: { memberIds: [7, 9], activeInviteCount: 1 },
    expected: { ok: false, reason: "not_adder" },
  },
  { name: "người thêm, không ai xem", project: { source: "app", addedBy: BY_7 }, editor: { userId: 7, scope: ONLY_P2 }, audience: NOBODY, expected: { ok: true } },
  {
    name: "người thêm, chỉ mình xem",
    project: { source: "app", addedBy: BY_7 },
    editor: { userId: 7, scope: ONLY_P2 },
    audience: { memberIds: [7], activeInviteCount: 0 },
    expected: { ok: true },
  },
  {
    name: "người thêm + member khác",
    project: { source: "app", addedBy: BY_7 },
    editor: { userId: 7, scope: ONLY_P2 },
    audience: { memberIds: [7, 9], activeInviteCount: 0 },
    expected: { ok: false, reason: "shared_with_others" },
  },
  {
    name: "người thêm không còn hàng quyền, member khác có",
    project: { source: "app", addedBy: BY_7 },
    editor: { userId: 7, scope: ONLY_P2 },
    audience: { memberIds: [9], activeInviteCount: 0 },
    expected: { ok: false, reason: "shared_with_others" },
  },
  {
    name: "người thêm + link mời còn hiệu lực",
    project: { source: "app", addedBy: BY_7 },
    editor: { userId: 7, scope: ONLY_P2 },
    audience: { memberIds: [7], activeInviteCount: 1 },
    expected: { ok: false, reason: "shared_with_others" },
  },
];

describe("closeRuleEditDecision (120b AC-8, D-1)", () => {
  for (const c of CASES) {
    it(c.name, () => {
      expect(closeRuleEditDecision(c.project, c.editor, c.audience)).toEqual(c.expected);
    });
  }

  it("cùng đầu vào → cùng kết quả với projectRemovalDecision (bảng ca dùng chung)", () => {
    for (const c of CASES) expect(closeRuleEditDecision(c.project, c.editor, c.audience), c.name).toEqual(projectRemovalDecision(c.project, c.editor, c.audience));
  });
});
