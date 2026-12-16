import { describe, expect, it } from "vitest";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { projectRemovalDecision, removalPlan } from "./project-removal.ts";

const ALL: ProjectScope = { kind: "all" };
const ONLY_P2: ProjectScope = { kind: "only", projectIds: new Set(["org:fake/2"]) };
const APP_BY_7 = { source: "app" as const, addedBy: { userId: 7, at: "2026-12-01T00:00:00.000Z" } };
const NOBODY = { memberIds: [], activeInviteCount: 0 };

describe("projectRemovalDecision (120a AC-9, D-1)", () => {
  it("board nguồn config → config_project, kể cả admin", () => {
    expect(projectRemovalDecision({ source: "config", addedBy: null }, { userId: 1, scope: ALL }, NOBODY)).toEqual({ ok: false, reason: "config_project" });
    expect(projectRemovalDecision({ source: "config", addedBy: { userId: 7, at: "x" } }, { userId: 7, scope: ONLY_P2 }, { memberIds: [7], activeInviteCount: 0 })).toEqual({
      ok: false,
      reason: "config_project",
    });
  });
  it("board app + admin (all) → được, dù còn người khác xem", () => {
    expect(projectRemovalDecision(APP_BY_7, { userId: 1, scope: ALL }, { memberIds: [7, 8], activeInviteCount: 2 })).toEqual({ ok: true });
    expect(projectRemovalDecision({ source: "app", addedBy: null }, { userId: 1, scope: ALL }, NOBODY)).toEqual({ ok: true });
  });
  it("member là người thêm, chỉ mình xem → được", () => {
    expect(projectRemovalDecision(APP_BY_7, { userId: 7, scope: ONLY_P2 }, { memberIds: [7], activeInviteCount: 0 })).toEqual({ ok: true });
    expect(projectRemovalDecision(APP_BY_7, { userId: 7, scope: ONLY_P2 }, NOBODY)).toEqual({ ok: true });
  });
  it("member không phải người thêm → not_adder; addedBy null + member → not_adder", () => {
    expect(projectRemovalDecision(APP_BY_7, { userId: 8, scope: ONLY_P2 }, { memberIds: [8], activeInviteCount: 0 })).toEqual({ ok: false, reason: "not_adder" });
    expect(projectRemovalDecision({ source: "app", addedBy: null }, { userId: 7, scope: ONLY_P2 }, NOBODY)).toEqual({ ok: false, reason: "not_adder" });
  });
  it("người thêm nhưng còn member khác hoặc link mời → shared_with_others", () => {
    expect(projectRemovalDecision(APP_BY_7, { userId: 7, scope: ONLY_P2 }, { memberIds: [7, 9], activeInviteCount: 0 })).toEqual({
      ok: false,
      reason: "shared_with_others",
    });
    expect(projectRemovalDecision(APP_BY_7, { userId: 7, scope: ONLY_P2 }, { memberIds: [7], activeInviteCount: 1 })).toEqual({
      ok: false,
      reason: "shared_with_others",
    });
  });
  it("not_adder thắng shared_with_others", () => {
    expect(projectRemovalDecision(APP_BY_7, { userId: 8, scope: ONLY_P2 }, { memberIds: [7, 8], activeInviteCount: 1 })).toEqual({ ok: false, reason: "not_adder" });
  });
});

const P1 = "org:fake/1";
const P2 = "org:fake/2";
const P5 = "org:fake/5";
const row = (projectId: string, issueId: string, o: { closed?: boolean; onBoard?: boolean; projectActive?: boolean } = {}) => ({
  projectId,
  issueId,
  closed: o.closed ?? false,
  onBoard: o.onBoard ?? true,
  projectActive: o.projectActive ?? true,
});

describe("removalPlan (120a AC-9, D-2)", () => {
  it("issue chỉ có hàng của board gỡ → xoá", () => {
    expect(removalPlan(P2, [row(P2, "I_ONLY")])).toEqual({ purge: ["I_ONLY"], keep: [] });
  });
  it("issue có hàng board đang theo dõi khác → giữ, bất kể onBoard", () => {
    expect(removalPlan(P2, [row(P1, "I_A"), row(P2, "I_A")])).toEqual({ purge: [], keep: [{ issueId: "I_A", closed: false }] });
    expect(removalPlan(P2, [row(P1, "I_B", { onBoard: false }), row(P2, "I_B")]).keep.map((k) => k.issueId)).toEqual(["I_B"]);
  });
  it("issue có hàng board gỡ + board đã bỏ (P5) → xoá", () => {
    expect(removalPlan(P2, [row(P2, "I_X"), row(P5, "I_X", { projectActive: false })])).toEqual({ purge: ["I_X"], keep: [] });
  });
  it("keep.closed = đóng hiệu lực trên board còn lại", () => {
    expect(removalPlan(P2, [row(P1, "I", { closed: false }), row(P2, "I", { closed: true })]).keep).toEqual([{ issueId: "I", closed: false }]);
    expect(removalPlan(P2, [row(P1, "I", { closed: true }), row(P2, "I", { closed: false })]).keep).toEqual([{ issueId: "I", closed: true }]);
    // Board đang tính (onBoard) thắng hàng đã rời board.
    expect(removalPlan(P2, [row(P1, "I", { closed: true }), row("org:fake/3", "I", { closed: false, onBoard: false }), row(P2, "I")]).keep).toEqual([
      { issueId: "I", closed: true },
    ]);
    // Không còn board đang tính: tính trên hàng còn lại của project đang theo dõi.
    expect(removalPlan(P2, [row(P1, "I", { closed: true, onBoard: false }), row(P2, "I")]).keep).toEqual([{ issueId: "I", closed: true }]);
  });
  it("chỉ xét issue có hàng của board gỡ; nhiều issue giữ thứ tự", () => {
    const plan = removalPlan(P2, [row(P1, "I_OTHER"), row(P1, "I_BOTH"), row(P2, "I_BOTH"), row(P2, "I_ONLY")]);
    expect(plan).toEqual({ purge: ["I_ONLY"], keep: [{ issueId: "I_BOTH", closed: false }] });
  });
  it("board không có issue → kế hoạch rỗng", () => {
    expect(removalPlan(P2, [])).toEqual({ purge: [], keep: [] });
  });
});
