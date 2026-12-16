import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import type { CloseRuleEditor } from "../domain/close-rule-edit.ts";
import type { ProjectAudienceOf } from "../domain/project-removal.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { InspectCloseRule } from "./inspect-close-rule.ts";
import type { ProjectAudience } from "./project-audience.port.ts";

const P1 = "org:fake/1";
const P2 = "org:fake/2";
const T0 = "2026-12-01T00:00:00.000Z";
const only = (...ids: string[]): ProjectScope => ({ kind: "only", projectIds: new Set(ids) });
const ADMIN: CloseRuleEditor = { userId: 1, scope: { kind: "all" } };
const MEM7: CloseRuleEditor = { userId: 7, scope: only(P2) };
const MEM8: CloseRuleEditor = { userId: 8, scope: only(P2) };

class FakeAudience implements ProjectAudience {
  viewers = new Map<string, ProjectAudienceOf>();
  audienceOf(projectIds: readonly string[]): Map<string, ProjectAudienceOf> {
    return new Map(projectIds.flatMap((id) => (this.viewers.has(id) ? [[id, this.viewers.get(id)!] as const] : [])));
  }
  usernamesOf(): Map<number, string> {
    return new Map();
  }
}

describe("InspectCloseRule (120b AC-9, D-2)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let github: FakeGitHub;
  let audience: FakeAudience;
  let describeCalls: number;
  let inspect: InspectCloseRule;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: P1, owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: ["Done"], source: "config", addedBy: null });
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: { userId: 7, at: T0 } });
    github = new FakeGitHub();
    github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [], statusOptions: ["Todo", "Doing", "Done", "Verified"] });
    describeCalls = 0;
    const original = github.describeProject.bind(github);
    github.describeProject = async (p) => {
      describeCalls++;
      return original(p);
    };
    audience = new FakeAudience();
    inspect = new InspectCloseRule({ repository: repo, github, audience });
  });

  it("ok: quy tắc đang lưu, field single select của board, gợi ý; không ghi DB", async () => {
    const before = JSON.stringify(db.raw.prepare("SELECT * FROM tracked_project").all());
    expect(await inspect.run(2, ADMIN)).toEqual({
      kind: "ok",
      seq: 2,
      title: "Bảng thứ hai",
      rule: { statusField: "Status", closedStatuses: ["Done"] },
      fields: [{ name: "Status", options: ["Todo", "Doing", "Done", "Verified"] }],
      suggestion: { statusField: "Status", closedStatuses: ["Done"] },
    });
    expect(JSON.stringify(db.raw.prepare("SELECT * FROM tracked_project").all())).toBe(before);
  });

  it("title của hàng đang lưu thắng title của GitHub", async () => {
    repo.setProjectTitle(P2, "Tên đã lưu");
    expect(await inspect.run(2, ADMIN)).toMatchObject({ kind: "ok", title: "Tên đã lưu" });
  });

  it("rule.statusField null khi closedStatuses rỗng (dạng \"không dùng field\")", async () => {
    repo.setCloseRule(P2, { statusField: "Status", closedStatuses: [] });
    expect(await inspect.run(2, ADMIN)).toMatchObject({ kind: "ok", rule: { statusField: null, closedStatuses: [] } });
  });

  it("người thêm, chỉ mình xem → ok", async () => {
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 0 });
    expect(await inspect.run(2, MEM7)).toMatchObject({ kind: "ok", seq: 2 });
  });

  it("từ chối (config_project, not_adder, shared_with_others) và project_not_found không gọi describeProject", async () => {
    expect(await inspect.run(1, ADMIN)).toEqual({ kind: "denied", reason: "config_project", seq: 1 });
    expect(await inspect.run(2, MEM8)).toEqual({ kind: "denied", reason: "not_adder", seq: 2 });
    audience.viewers.set(P2, { memberIds: [7, 9], activeInviteCount: 0 });
    expect(await inspect.run(2, MEM7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 1 });
    expect(await inspect.run(2, MEM7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    expect(await inspect.run(99, ADMIN)).toEqual({ kind: "project_not_found" });
    expect(await inspect.run(1, MEM7)).toEqual({ kind: "project_not_found" });
    expect(describeCalls).toBe(0);
  });

  it("GitHub lỗi → github_failed với mã; GitHub không thấy board → github_failed project_not_found", async () => {
    github.failNext(1, "network");
    expect(await inspect.run(2, ADMIN)).toEqual({ kind: "github_failed", reason: "network", seq: 2 });
    repo.insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    expect(await inspect.run(3, ADMIN)).toEqual({ kind: "github_failed", reason: "project_not_found", seq: 3 });
  });

  it("lỗi không phải GitHubFailure ném tiếp", async () => {
    github.describeProject = async () => {
      throw new Error("boom");
    };
    await expect(inspect.run(2, ADMIN)).rejects.toThrow("boom");
  });
});
