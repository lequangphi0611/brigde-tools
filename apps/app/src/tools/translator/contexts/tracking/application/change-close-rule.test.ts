import { beforeEach, describe, expect, it, vi } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { CloseRuleEditor } from "../domain/close-rule-edit.ts";
import type { ProjectAudienceOf } from "../domain/project-removal.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { ChangeCloseRule } from "./change-close-rule.ts";
import type { ProjectAudience } from "./project-audience.port.ts";

const P1 = "org:fake/1";
const P2 = "org:fake/2";
const T0 = "2026-12-01T00:00:00.000Z";
const only = (...ids: string[]): ProjectScope => ({ kind: "only", projectIds: new Set(ids) });
const ADMIN: CloseRuleEditor = { userId: 1, scope: { kind: "all" } };
const MEM7: CloseRuleEditor = { userId: 7, scope: only(P2) };
const MEM8: CloseRuleEditor = { userId: 8, scope: only(P2) };

/** Port `ProjectAudience` giả (120a): người xem theo project; ghi lại lần đọc. */
class FakeAudience implements ProjectAudience {
  viewers = new Map<string, ProjectAudienceOf>();
  calls: string[][] = [];
  audienceOf(projectIds: readonly string[]): Map<string, ProjectAudienceOf> {
    this.calls.push([...projectIds]);
    return new Map(projectIds.flatMap((id) => (this.viewers.has(id) ? [[id, this.viewers.get(id)!] as const] : [])));
  }
  usernamesOf(): Map<number, string> {
    return new Map();
  }
}

describe("ChangeCloseRule (120b AC-9, D-3)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let audience: FakeAudience;
  let change: ChangeCloseRule;

  /** Mọi bảng mà sửa quy tắc không được đụng, và các cột của `tracked_project` ngoài quy tắc. */
  const untouched = () =>
    JSON.stringify([
      db.raw.prepare("SELECT id, seq, source, baselined_at, last_polled_at, added_by_user_id, added_at, removed_at, title FROM tracked_project ORDER BY seq").all(),
      ...["issue", "project_issue", "issue_card", "content", "job", "toast"].map((t) => db.raw.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()),
    ]);
  const everything = () => JSON.stringify([untouched(), db.raw.prepare("SELECT status_field, closed_statuses FROM tracked_project ORDER BY seq").all()]);

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: P1, owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: ["Done"], source: "config", addedBy: null });
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: { userId: 7, at: T0 } });
    repo.markBaselined(P2, T0);
    repo.saveIssue({ id: "I_A", projectId: P2, ghUpdatedAt: T0, closed: true, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
    repo.saveProjectIssue({ projectId: P2, issueId: "I_A", closed: true, onBoard: true });
    audience = new FakeAudience();
    change = new ChangeCloseRule({ repository: repo, audience, unitOfWork: new SqliteUnitOfWork(db) });
  });

  it("admin lưu quy tắc mới: ghi status_field, closed_statuses (khử trùng theo tên chuẩn hoá, giữ lần đầu); không đụng cột/bảng khác", () => {
    const before = untouched();
    const result = change.run(2, { statusField: "Status", closedStatuses: ["Done", "Verified", " done "] }, ADMIN);
    expect(result).toEqual({ kind: "changed", seq: 2, changed: true, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] } });
    expect(repo.getProject(P2)).toMatchObject({ statusField: "Status", closedStatuses: ["Done", "Verified"] });
    expect(untouched()).toBe(before);
  });

  it("\"không dùng field\" lưu { Status, [] }; kết quả trả statusField null", () => {
    expect(change.run(2, { statusField: null, closedStatuses: [] }, ADMIN)).toEqual({ kind: "changed", seq: 2, changed: true, rule: { statusField: null, closedStatuses: [] } });
    expect(repo.getProject(P2)).toMatchObject({ statusField: "Status", closedStatuses: [] });
  });

  it("quy tắc giống quy tắc đang lưu → changed false, không UPDATE", () => {
    const set = vi.spyOn(repo, "setCloseRule");
    expect(change.run(2, { statusField: "Status", closedStatuses: ["Done"] }, ADMIN)).toEqual({ kind: "changed", seq: 2, changed: false, rule: { statusField: "Status", closedStatuses: ["Done"] } });
    // Khác chỉ ở bản trùng (khử trùng) cũng là giống.
    expect(change.run(2, { statusField: "Status", closedStatuses: ["Done", "DONE"] }, ADMIN)).toMatchObject({ changed: false });
    expect(set).not.toHaveBeenCalled();
    // Đổi thứ tự là khác (cùng phép so của đồng bộ cấu hình).
    repo.setCloseRule(P2, { statusField: "Status", closedStatuses: ["Done", "Verified"] });
    expect(change.run(2, { statusField: "Status", closedStatuses: ["Verified", "Done"] }, ADMIN)).toMatchObject({ changed: true });
  });

  it("người thêm, chỉ mình xem → sửa được; project vắng trong kết quả audienceOf → như không ai (NO_AUDIENCE)", () => {
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 0 });
    expect(change.run(2, { statusField: "Status", closedStatuses: ["Done", "Verified"] }, MEM7)).toMatchObject({ kind: "changed", changed: true });
    audience.viewers.clear();
    expect(change.run(2, { statusField: "Status", closedStatuses: ["Verified"] }, MEM7)).toMatchObject({ kind: "changed", changed: true });
    expect(audience.calls).toEqual([[P2], [P2]]);
  });

  it("từ chối (config_project, not_adder, shared_with_others) không ghi gì", () => {
    const before = everything();
    const rule = { statusField: "Status", closedStatuses: ["Verified"] };
    expect(change.run(1, rule, ADMIN)).toEqual({ kind: "denied", reason: "config_project", seq: 1 });
    expect(change.run(2, rule, MEM8)).toEqual({ kind: "denied", reason: "not_adder", seq: 2 });
    audience.viewers.set(P2, { memberIds: [7, 9], activeInviteCount: 0 });
    expect(change.run(2, rule, MEM7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 1 });
    expect(change.run(2, rule, MEM7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    // Admin sửa được bất kể người xem.
    expect(everything()).toBe(before);
    expect(change.run(2, rule, ADMIN)).toMatchObject({ kind: "changed", changed: true });
  });

  it("board không tồn tại, đã gỡ hoặc ngoài phạm vi → project_not_found, không ghi", () => {
    repo.insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: T0 } });
    repo.markProjectRemoved("org:fake/3", T0);
    const before = everything();
    const rule = { statusField: "Status", closedStatuses: ["Verified"] };
    expect(change.run(99, rule, ADMIN)).toEqual({ kind: "project_not_found" });
    expect(change.run(3, rule, ADMIN)).toEqual({ kind: "project_not_found" });
    expect(change.run(1, rule, MEM7)).toEqual({ kind: "project_not_found" });
    expect(everything()).toBe(before);
    expect(audience.calls).toEqual([]);
  });

  it("statusField null mà có closedStatuses → invalid closed_without_field, không ghi, không đọc người xem", () => {
    const before = everything();
    expect(change.run(2, { statusField: null, closedStatuses: ["Done"] }, ADMIN)).toEqual({ kind: "invalid", reason: "closed_without_field" });
    expect(everything()).toBe(before);
    expect(audience.calls).toEqual([]);
  });
});
