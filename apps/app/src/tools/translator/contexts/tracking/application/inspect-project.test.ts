import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { GitHubFailure } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { InspectProject } from "./inspect-project.ts";

const HOST = "ghes.example";
const url = (kind: "orgs" | "users", owner: string, n: number) => `https://${HOST}/${kind}/${owner}/projects/${n}`;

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
    inspect = new InspectProject({ repository: repo, github, ghHost: HOST });
    dump = () => JSON.stringify(repo.listAllProjects());
  });

  it("project đang theo dõi (kể cả khác hoa thường) -> already_tracked, không gọi GitHub", async () => {
    const before = dump();
    expect(await inspect.run(url("orgs", "fake", 1))).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(await inspect.run(url("orgs", "acme", 3))).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(describeCalls).toBe(0);
    expect(dump()).toBe(before);
  });

  it("URL sai -> invalid, không gọi GitHub", async () => {
    expect(await inspect.run("https://github.com/orgs/x/projects/1")).toEqual({ kind: "invalid", reason: "wrong_host" });
    expect(await inspect.run("https://ghes.example/acme/web/issues/1")).toEqual({ kind: "invalid", reason: "not_project_url" });
    expect(describeCalls).toBe(0);
  });

  it("project đã bỏ không tính là trùng: gọi describeProject", async () => {
    github.seedBoard({ owner: "old", ownerType: "org", number: 4 }, { title: "Cũ", issues: [] });
    const r = await inspect.run(url("orgs", "old", 4));
    expect(describeCalls).toBe(1);
    expect(r.kind).toBe("ok");
  });

  it("GitHubFailure -> github_failed với đúng mã; lỗi lạ được ném tiếp", async () => {
    expect(await inspect.run(url("orgs", "fake", 9))).toEqual({ kind: "github_failed", reason: "project_not_found" });
    github.failNext(1, "network");
    expect(await inspect.run(url("orgs", "fake", 2))).toEqual({ kind: "github_failed", reason: "network" });
    github.describeProject = async () => {
      throw new Error("boom");
    };
    await expect(inspect.run(url("orgs", "fake", 2))).rejects.toThrow("boom");
    expect(new GitHubFailure("network")).toBeInstanceOf(Error);
  });

  it("ok -> ref, description, suggestion theo suggestCloseRule", async () => {
    github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [], statusOptions: ["未着手", "対応中", "完了"] });
    const r = await inspect.run(`  ${url("orgs", "fake", 2)}/views/3  `);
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
    await inspect.run(url("orgs", "fake", 2));
    await inspect.run(url("orgs", "fake", 9));
    await inspect.run("abc");
    expect(dump()).toBe(before);
  });
});
