import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { GitHubFailure } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { InspectProject } from "./inspect-project.ts";
import type { MemberProjectOwners } from "./member-project-owners.port.ts";

const HOST = "ghes.example";
const url = (kind: "orgs" | "users", owner: string, n: number) => `https://${HOST}/${kind}/${owner}/projects/${n}`;
const ALL: ProjectScope = { kind: "all" };
const only = (...ids: string[]): ProjectScope => ({ kind: "only", projectIds: new Set(ids) });
/** Danh sách owner giả, đếm lần đọc (phạm vi `all` không được đọc). */
const ownersOf = (list: string[]) => {
  const owners = { reads: 0, list: () => (owners.reads++, list), replace: () => undefined };
  return owners satisfies MemberProjectOwners;
};

describe("InspectProject (013b AC-4)", () => {
  let repo: SqliteTrackingRepository;
  let github: FakeGitHub;
  let describeCalls: number;
  let inspect: InspectProject;
  let dump: () => string;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: "org:Acme/3", owner: "Acme", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.insertProject({ id: "org:old/4", owner: "old", ownerType: "org", number: 4, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.removeProject("org:old/4", "2026-11-01T00:00:00.000Z");
    github = new FakeGitHub();
    describeCalls = 0;
    const original = github.describeProject.bind(github);
    github.describeProject = async (p) => {
      describeCalls++;
      return original(p);
    };
    inspect = new InspectProject({ repository: repo, github, ghHost: HOST, owners: ownersOf([]) });
    dump = () => JSON.stringify(repo.listAllProjects());
  });

  it("project đang theo dõi (kể cả khác hoa thường) -> already_tracked, không gọi GitHub", async () => {
    const before = dump();
    expect(await inspect.run(url("orgs", "fake", 1), ALL)).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(await inspect.run(url("orgs", "acme", 3), ALL)).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(describeCalls).toBe(0);
    expect(dump()).toBe(before);
  });

  it("URL sai -> invalid, không gọi GitHub", async () => {
    expect(await inspect.run("https://github.com/orgs/x/projects/1", ALL)).toEqual({ kind: "invalid", reason: "wrong_host" });
    expect(await inspect.run("https://ghes.example/acme/web/issues/1", ALL)).toEqual({ kind: "invalid", reason: "not_project_url" });
    expect(describeCalls).toBe(0);
  });

  it("project đã bỏ không tính là trùng: gọi describeProject", async () => {
    github.seedBoard({ owner: "old", ownerType: "org", number: 4 }, { title: "Cũ", issues: [] });
    const r = await inspect.run(url("orgs", "old", 4), ALL);
    expect(describeCalls).toBe(1);
    expect(r.kind).toBe("ok");
  });

  it("GitHubFailure -> github_failed với đúng mã; lỗi lạ được ném tiếp", async () => {
    expect(await inspect.run(url("orgs", "fake", 9), ALL)).toEqual({ kind: "github_failed", reason: "project_not_found" });
    github.failNext(1, "network");
    expect(await inspect.run(url("orgs", "fake", 2), ALL)).toEqual({ kind: "github_failed", reason: "network" });
    github.describeProject = async () => {
      throw new Error("boom");
    };
    await expect(inspect.run(url("orgs", "fake", 2), ALL)).rejects.toThrow("boom");
    expect(new GitHubFailure("network")).toBeInstanceOf(Error);
  });

  it("ok -> ref, description, suggestion theo suggestCloseRule", async () => {
    github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [], statusOptions: ["未着手", "対応中", "完了"] });
    const r = await inspect.run(`  ${url("orgs", "fake", 2)}/views/3  `, ALL);
    expect(r).toMatchObject({
      kind: "ok",
      ref: { owner: "fake", ownerType: "org", number: 2 },
      description: { title: "Bảng thứ hai", itemCount: 0 },
      suggestion: { statusField: "Status", closedStatuses: ["完了"] },
    });
  });

  it("không ghi DB trong mọi trường hợp", async () => {
    const before = dump();
    github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "B", issues: [] });
    await inspect.run(url("orgs", "fake", 2), ALL);
    await inspect.run(url("orgs", "fake", 9), ALL);
    await inspect.run("abc", ALL);
    expect(dump()).toBe(before);
  });
});

describe("InspectProject theo phạm vi (118 AC-9)", () => {
  let repo: SqliteTrackingRepository;
  let github: FakeGitHub;
  let describeCalls: number;
  let owners: ReturnType<typeof ownersOf>;
  let inspect: InspectProject;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    // 119: fake/5 hạn chế (giữ ý 118: board đang theo dõi ngoài phạm vi mà không tự cấp được → tracked_not_granted).
    repo.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: null, restricted: true });
    repo.insertProject({ id: "org:old/4", owner: "old", ownerType: "org", number: 4, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.removeProject("org:old/4", "2026-11-01T00:00:00.000Z");
    github = new FakeGitHub();
    github.seedBoard({ owner: "old", ownerType: "org", number: 4 }, { title: "Cũ", issues: [] });
    github.seedBoard({ owner: "other", ownerType: "org", number: 3 }, { title: "Khác", issues: [] });
    describeCalls = 0;
    const original = github.describeProject.bind(github);
    github.describeProject = async (p) => {
      describeCalls++;
      return original(p);
    };
    owners = ownersOf(["fake", "old"]);
    inspect = new InspectProject({ repository: repo, github, ghHost: HOST, owners });
  });

  it("trong phạm vi → already_tracked; ngoài phạm vi → tracked_not_granted; owner không được phép → owner_not_allowed; không gọi GitHub", async () => {
    expect(await inspect.run(url("orgs", "fake", 1), only("org:fake/1"))).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(await inspect.run(url("orgs", "fake", 5), only("org:fake/1"))).toEqual({ kind: "tracked_not_granted", seq: 2 });
    expect(await inspect.run(url("orgs", "FAKE", 5), only())).toEqual({ kind: "tracked_not_granted", seq: 2 });
    expect(await inspect.run(url("orgs", "other", 3), only("org:fake/1"))).toEqual({ kind: "owner_not_allowed" });
    expect(describeCalls).toBe(0);
  });

  it("owner không được phép đứng trước tracked_not_granted (board của owner khác đang theo dõi)", async () => {
    repo.insertProject({ id: "org:other/3", owner: "other", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null, restricted: true });
    expect(await inspect.run(url("orgs", "other", 3), only())).toEqual({ kind: "owner_not_allowed" });
    expect(describeCalls).toBe(0);
  });

  it("board đã bỏ của owner được phép → gọi describeProject", async () => {
    expect((await inspect.run(url("orgs", "old", 4), only())).kind).toBe("ok");
    expect(describeCalls).toBe(1);
  });

  it("phạm vi all: không đọc danh sách owner, gọi GitHub như 013b; board đang theo dõi → already_tracked", async () => {
    expect((await inspect.run(url("orgs", "other", 3), ALL)).kind).toBe("ok");
    expect(await inspect.run(url("orgs", "fake", 5), ALL)).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(owners.reads).toBe(0);
    expect(describeCalls).toBe(1);
  });

  it("không ghi DB trong mọi trường hợp", async () => {
    const before = JSON.stringify(repo.listAllProjects());
    for (const [u, scope] of [[url("orgs", "fake", 1), only("org:fake/1")], [url("orgs", "fake", 5), only()], [url("orgs", "other", 3), only()], [url("orgs", "old", 4), only()]] as const) {
      await inspect.run(u, scope);
    }
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
  });
});

describe("InspectProject nhánh tự cấp (119 AC-8, D-3)", () => {
  let repo: SqliteTrackingRepository;
  let describeCalls: number;
  let owners: ReturnType<typeof ownersOf>;
  let inspect: InspectProject;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    // fake/1: board config, fixture đặt hạn chế (mặc định của config là không hạn chế); fake/5: board app không hạn chế.
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null, restricted: true });
    repo.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.insertProject({ id: "org:other/3", owner: "other", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.setProjectTitle("org:fake/5", "Bảng năm");
    const github = new FakeGitHub();
    describeCalls = 0;
    github.describeProject = async () => {
      describeCalls++;
      throw new Error("không được gọi GitHub");
    };
    owners = ownersOf(["fake"]);
    inspect = new InspectProject({ repository: repo, github, ghHost: HOST, owners });
  });

  it("board đang theo dõi ngoài phạm vi, không hạn chế → self_grantable { seq, title }; hạn chế → tracked_not_granted; không gọi GitHub, không ghi DB", async () => {
    const before = JSON.stringify(repo.listAllProjects());
    expect(await inspect.run(url("orgs", "fake", 5), only("org:fake/1"))).toEqual({ kind: "self_grantable", seq: 2, title: "Bảng năm" });
    expect(await inspect.run(url("orgs", "fake", 1), only())).toEqual({ kind: "tracked_not_granted", seq: 1 });
    expect(describeCalls).toBe(0);
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
  });

  it("title chưa biết → null; trong phạm vi đứng trước (kể cả hạn chế); owner không được phép đứng trước (kể cả không hạn chế)", async () => {
    repo.insertProject({ id: "org:fake/6", owner: "fake", ownerType: "org", number: 6, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    expect(await inspect.run(url("orgs", "fake", 6), only())).toEqual({ kind: "self_grantable", seq: 4, title: null });
    expect(await inspect.run(url("orgs", "fake", 1), only("org:fake/1"))).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(await inspect.run(url("orgs", "other", 3), only())).toEqual({ kind: "owner_not_allowed" });
    expect(describeCalls).toBe(0);
  });

  it("phạm vi all không bao giờ nhận self_grantable", async () => {
    expect(await inspect.run(url("orgs", "fake", 5), ALL)).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(await inspect.run(url("orgs", "fake", 1), ALL)).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(owners.reads).toBe(0);
  });
});
