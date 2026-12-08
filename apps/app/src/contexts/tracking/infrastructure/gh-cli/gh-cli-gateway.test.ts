import { describe, expect, it } from "vitest";
import { CONTRACT_PROJECT, contractFixture, issue, runGitHubGatewayContract } from "../../../../tools/translator/shared/ports/testing/github-gateway.contract.ts";
import { GitHubFailure, type GitHubFailureReason, type ProjectRef } from "../../../../tools/translator/shared/ports/github-gateway.port.ts";
import type { FixtureItem, GitHubFixture } from "../../../../test-harness/github-fixture.ts";
import { DETAIL_BATCH, GhCliGateway } from "./gh-cli-gateway.ts";
import { setupFakeGh } from "./testing/fake-gh-setup.ts";

const gateway = (fixture: GitHubFixture, mode = "ok", env: Record<string, string> = {}, extra = {}) => {
  const fake = setupFakeGh(fixture, mode, extra, { GH_HOST: "ghes.example.test", ...env });
  return { gw: new GhCliGateway(fake.config), calls: fake.calls };
};
const N = { statusField: null };

runGitHubGatewayContract("GhCliGateway + fake gh", { create: (fixture) => gateway(fixture).gw });

describe("GhCliGateway.scanProject", () => {
  it("AC-20: title thiếu hoặc không phải chuỗi -> null, scan vẫn OK", async () => {
    for (const title of [undefined, 42, null]) {
      const project = { ...CONTRACT_PROJECT, ...(title !== undefined ? { title } : {}) } as GitHubFixture["project"];
      const { gw } = gateway({ ...contractFixture(), project });
      const scan = await gw.scanProject(CONTRACT_PROJECT, N);
      expect(scan.title).toBeNull();
      expect(scan.issues).toHaveLength(4);
    }
  });

  it("AC-1: 250 issue, Issue.updatedAt (không phải item.updatedAt), 3 trang, cursor của trang trước", async () => {
    const items: FixtureItem[] = Array.from({ length: 250 }, (_, i) => ({
      kind: "issue",
      issue: issue(`I_${i}`, { updatedAt: "2026-10-01T00:00:00Z" }),
      itemUpdatedAt: "2026-11-20T00:00:00Z",
    }));
    const { gw, calls } = gateway({ ...contractFixture(), items });
    const scan = await gw.scanProject(CONTRACT_PROJECT, N);
    expect(scan.issues).toHaveLength(250);
    expect(new Set(scan.issues.map((i) => i.nodeId)).size).toBe(250);
    expect(scan.issues.every((i) => i.updatedAt === "2026-10-01T00:00:00Z")).toBe(true);
    expect(scan.pages).toBe(3);
    const sent = calls().map((c) => JSON.parse(c.stdin).variables.cursor);
    expect(sent).toEqual([null, "c100", "c200"]);
  });

  it("AC-1b: tên field nằm trong variables, không nằm trong chuỗi query; statusField null -> withStatus false", async () => {
    const { gw, calls } = gateway(contractFixture());
    await gw.scanProject(CONTRACT_PROJECT, { statusField: "Trạng thái-marker" });
    const first = JSON.parse(calls()[0]!.stdin);
    expect(first.variables).toMatchObject({ statusField: "Trạng thái-marker", withStatus: true });
    expect(first.query).not.toContain("marker");
    await gw.scanProject(CONTRACT_PROJECT, N);
    expect(JSON.parse(calls()[1]!.stdin).variables.withStatus).toBe(false);
  });

  it("AC-8: ownerType chọn organization(login:) hay user(login:); owner độc hại chỉ nằm trong variables", async () => {
    const { gw, calls } = gateway(contractFixture(), "ok", { GH_HOST: "ghes.example.test" });
    const evil: ProjectRef = { owner: 'o"; drop', ownerType: "org", number: 7 };
    await gw.scanProject(evil, N);
    await gw.scanProject({ ...evil, ownerType: "user" }, N);
    await gw.fetchIssueDetails(["I_1"]);
    const [org, user, det] = calls().map((c) => ({ ...c, body: JSON.parse(c.stdin) }));
    expect(org!.body.query).toMatch(/organization\(login: \$owner\)/);
    expect(user!.body.query).toMatch(/user\(login: \$owner\)/);
    expect(user!.body.query).not.toMatch(/organization\(/);
    for (const c of [org!, user!, det!]) {
      expect(c.argv).toEqual(["api", "graphql", "--input", "-"]);
      expect(c.body.query).not.toContain("drop");
      expect(c.env).toMatchObject({ GH_HOST: "ghes.example.test", GH_PROMPT_DISABLED: "1" });
    }
    expect(org!.body.variables).toMatchObject({ owner: 'o"; drop', number: 7 });
    expect(det!.body.variables).toEqual({ ids: ["I_1"] });
  });

  it("023 AC-1: query ScanProject lấy thẻ issue; item thiếu title hoặc number không nguyên -> bad_output", async () => {
    const { gw, calls } = gateway(contractFixture(), "ok");
    await gw.scanProject(CONTRACT_PROJECT, N);
    expect(JSON.parse(calls()[0]!.stdin).query).toContain("... on Issue { id updatedAt state number url title repository { nameWithOwner } }");
    for (const patch of [{ title: undefined }, { number: 1.5 }]) {
      const fixture = contractFixture();
      const first = fixture.items.find((i) => i.kind === "issue") as unknown as { issue: Record<string, unknown> };
      first.issue = { ...first.issue, ...patch };
      const bad = gateway(fixture, "ok");
      await expect(bad.gw.scanProject(CONTRACT_PROJECT, N)).rejects.toMatchObject({ reason: "bad_output" });
    }
  });

  it("AC-7: projectV2 null (org và user) -> project_not_found", async () => {
    for (const ownerType of ["org", "user"] as const) {
      const { gw } = gateway(contractFixture(), "project-null");
      await expect(gw.scanProject({ ...CONTRACT_PROJECT, ownerType }, N)).rejects.toMatchObject({ reason: "project_not_found" });
    }
  });

  it("thiếu scope: data projectV2 null + errors INSUFFICIENT_SCOPES + exit 1 -> scope_missing, không phải project_not_found", async () => {
    for (const ownerType of ["org", "user"] as const) {
      const { gw } = gateway(contractFixture(), "scope-partial");
      await expect(gw.scanProject({ ...CONTRACT_PROJECT, ownerType }, N)).rejects.toMatchObject({ reason: "scope_missing" });
    }
  });

  it.each<[string, GitHubFailureReason]>([
    ["auth", "not_authenticated"],
    ["scope", "scope_missing"],
    ["not-resolved", "project_not_found"],
    ["unsupported", "projects_v2_unsupported"],
    ["network", "network"],
    ["fail", "process_failed"],
    ["garbage", "bad_output"],
    ["bad-shape", "bad_output"],
  ])("AC-7 chế độ %s -> %s", async (mode, reason) => {
    const { gw } = gateway(contractFixture(), mode);
    const e = await gw.scanProject(CONTRACT_PROJECT, N).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubFailure);
    expect((e as GitHubFailure).reason).toBe(reason);
    expect(`${(e as GitHubFailure).message} ${(e as GitHubFailure).detail ?? ""}`).not.toMatch(/acme|ghes\.example/);
  });

  it("AC-7 treo -> timeout; vượt giới hạn -> bad_output; không có gh -> gh_not_found", async () => {
    const hang = gateway(contractFixture(), "hang", {}, { timeoutMs: 300 });
    await expect(hang.gw.scanProject(CONTRACT_PROJECT, N)).rejects.toMatchObject({ reason: "timeout" });
    const huge = gateway(contractFixture(), "huge", { FAKE_GH_HUGE_BYTES: String(2 * 1024 * 1024) }, { maxStdoutBytes: 1024 * 1024 });
    await expect(huge.gw.scanProject(CONTRACT_PROJECT, N)).rejects.toMatchObject({ reason: "bad_output" });
    const none = new GhCliGateway({ command: "/definitely/not/gh" });
    await expect(none.scanProject(CONTRACT_PROJECT, N)).rejects.toMatchObject({ reason: "gh_not_found" });
  });
});

describe("GhCliGateway.fetchIssueDetails", () => {
  it("AC-4: 230 comment -> 1 lần nodes(ids) + 2 lần comment, đủ, đúng thứ tự, không trùng", async () => {
    const comments = Array.from({ length: 230 }, (_, i) => ({
      nodeId: `C_${i}`,
      author: "a",
      body: `コメント${i}`,
      createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString(),
      updatedAt: "2026-11-02T00:00:00Z",
    }));
    const { gw, calls } = gateway({ ...contractFixture(), extraIssues: [issue("I_2", { comments })] });
    const { details: d, stats } = await gw.fetchIssueDetailsWithStats(["I_2"]);
    expect(d.issues[0]!.comments.map((c) => c.nodeId)).toEqual(comments.map((c) => c.nodeId));
    expect(calls().map((c) => c.operationName)).toEqual(["IssueDetails", "IssueComments", "IssueComments"]);
    expect(stats).toEqual({ detailCalls: 1, commentPages: 2 });
  });

  it("số đếm theo từng lần gọi: hai lần chạy song song không đếm lẫn", async () => {
    const comments = Array.from({ length: 230 }, (_, i) => ({
      nodeId: `C_${i}`,
      author: "a",
      body: "x",
      createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString(),
      updatedAt: "2026-11-02T00:00:00Z",
    }));
    const { gw } = gateway({ ...contractFixture(), extraIssues: [issue("I_2", { comments })] });
    const [a, b] = await Promise.all([gw.fetchIssueDetailsWithStats(["I_2"]), gw.fetchIssueDetailsWithStats(["I_open"])]);
    expect(a.stats).toEqual({ detailCalls: 1, commentPages: 2 });
    expect(b.stats).toEqual({ detailCalls: 1, commentPages: 0 });
  });

  it("AC-5: 60 id chia 25/25/10; [] không gọi gh", async () => {
    const extra = Array.from({ length: 60 }, (_, i) => issue(`I_${i}`));
    const { gw, calls } = gateway({ ...contractFixture(), extraIssues: extra });
    expect(DETAIL_BATCH).toBe(25);
    const d = await gw.fetchIssueDetails(extra.map((i) => i.nodeId));
    expect(calls().map((c) => JSON.parse(c.stdin).variables.ids.length)).toEqual([25, 25, 10]);
    expect(d.issues).toHaveLength(60);
    expect(new Set(d.issues.map((i) => i.nodeId)).size).toBe(60);
    const before = calls().length;
    expect(await gw.fetchIssueDetails([])).toEqual({ issues: [], missing: [] });
    expect(calls()).toHaveLength(before);
  });

  it("AC-6: id không còn (gh exit 1 + data + errors) -> missing, phần còn lại vẫn trả", async () => {
    const { gw } = gateway(contractFixture(), "partial");
    const d = await gw.fetchIssueDetails(["I_1", "I_gone"]);
    expect(d.issues.map((i) => i.nodeId)).toEqual(["I_1"]);
    expect(d.missing).toEqual(["I_gone"]);
  });

  it.each<[string, GitHubFailureReason]>([
    ["scope-partial", "scope_missing"],
    ["auth-partial", "not_authenticated"],
  ])("lỗi token một phần (%s: mọi node null + errors + exit 1) -> %s, không coi cả lô là missing", async (mode, reason) => {
    const { gw } = gateway(contractFixture(), mode);
    const e = await gw.fetchIssueDetails(["I_1", "I_2"]).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubFailure);
    expect((e as GitHubFailure).reason).toBe(reason);
  });

  it("AC-3: giữ nguyên từng byte tiếng Nhật, code block, emoji", async () => {
    const { gw } = gateway(contractFixture());
    const fixtureIssue = (contractFixture().items[3] as Extract<FixtureItem, { kind: "issue" }>).issue;
    const d = await gw.fetchIssueDetails(["I_1"]);
    expect(Buffer.from(d.issues[0]!.body).equals(Buffer.from(fixtureIssue.body))).toBe(true);
    expect(d.issues[0]).toEqual(fixtureIssue);
  });

  it("sai shape -> bad_output", async () => {
    const { gw } = gateway(contractFixture(), "bad-shape");
    await expect(gw.fetchIssueDetails(["I_1"])).rejects.toMatchObject({ reason: "bad_output" });
  });
});

describe("GhCliGateway.fetchIssueByNumber", () => {
  it("AC-24: owner, repo, number chỉ ở biến GraphQL trên stdin, không ở argv hay query", async () => {
    const { gw, calls } = gateway(contractFixture());
    await gw.fetchIssueByNumber({ repo: 'ev"il/we-b', number: 4 });
    const [call] = calls().map((c) => ({ ...c, body: JSON.parse(c.stdin) }));
    expect(call!.operationName).toBe("IssueByNumber");
    expect(call!.argv).toEqual(["api", "graphql", "--input", "-"]);
    expect(call!.body.variables).toEqual({ owner: 'ev"il', name: "we-b", number: 4 });
    expect(call!.body.query).not.toMatch(/ev|we-b/);
  });

  it("comment > 100: một lần IssueByNumber + hai lần IssueComments", async () => {
    const comments = Array.from({ length: 230 }, (_, i) => ({ nodeId: `C_${i}`, author: "a", body: "x", createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString(), updatedAt: "2026-11-02T00:00:00Z" }));
    const { gw, calls } = gateway({ ...contractFixture(), extraIssues: [issue("I_2", { number: 9, comments })] });
    const found = await gw.fetchIssueByNumber({ repo: "acme/web", number: 9 });
    expect(found?.comments).toHaveLength(230);
    expect(calls().map((c) => c.operationName)).toEqual(["IssueByNumber", "IssueComments", "IssueComments"]);
  });

  it("repo hoặc số không đúng dạng -> null, không gọi gh", async () => {
    const { gw, calls } = gateway(contractFixture());
    expect(await gw.fetchIssueByNumber({ repo: "acme", number: 1 })).toBeNull();
    expect(await gw.fetchIssueByNumber({ repo: "a/b/c", number: 1 })).toBeNull();
    expect(calls()).toHaveLength(0);
  });

  it.each<[string, GitHubFailureReason]>([
    ["auth", "not_authenticated"],
    ["scope", "scope_missing"],
    ["scope-partial", "scope_missing"],
    ["auth-partial", "not_authenticated"],
    ["error-partial", "process_failed"],
    ["network", "network"],
    ["fail", "process_failed"],
    ["garbage", "bad_output"],
    ["bad-shape", "bad_output"],
  ])("AC-24 chế độ %s -> %s (không lẫn với 'không tìm thấy')", async (mode, reason) => {
    const { gw } = gateway(contractFixture(), mode);
    const e = await gw.fetchIssueByNumber({ repo: "acme/web", number: 4 }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubFailure);
    expect((e as GitHubFailure).reason).toBe(reason);
    expect(`${(e as GitHubFailure).message} ${(e as GitHubFailure).detail ?? ""}`).not.toMatch(/acme|ghes\.example/);
  });

  it("treo -> timeout", async () => {
    const { gw } = gateway(contractFixture(), "hang", {}, { timeoutMs: 300 });
    await expect(gw.fetchIssueByNumber({ repo: "acme/web", number: 4 })).rejects.toMatchObject({ reason: "timeout" });
  });
});

describe("GhCliGateway.describeProject (013b AC-3)", () => {
  it("đúng một lần gọi gh, operationName DescribeProject, owner/number chỉ nằm trong variables; org dùng organization, user dùng user", async () => {
    const { gw, calls } = gateway(contractFixture());
    const evil: ProjectRef = { owner: 'o"; drop', ownerType: "org", number: 7 };
    await gw.describeProject(CONTRACT_PROJECT);
    await gw.describeProject({ ...CONTRACT_PROJECT, ownerType: "user" });
    await gw.describeProject(evil).catch(() => undefined);
    const [org, user, bad] = calls().map((c) => ({ ...c, body: JSON.parse(c.stdin) as { query: string; variables: unknown } }));
    expect(calls()).toHaveLength(3);
    expect(org!.operationName).toBe("DescribeProject");
    expect(org!.argv).toEqual(["api", "graphql", "--input", "-"]);
    expect(org!.body.variables).toEqual({ owner: "acme", number: 3 });
    expect(org!.body.query).not.toContain("acme");
    expect(org!.body.query).toMatch(/organization\(login: \$owner\)/);
    expect(user!.body.query).toMatch(/user\(login: \$owner\)/);
    expect(user!.body.query).not.toMatch(/organization\(/);
    expect(bad!.body.query).not.toContain("drop");
    expect(bad!.body.variables).toEqual({ owner: 'o"; drop', number: 7 });
  });

  it.each<[string, GitHubFailureReason]>([
    ["auth", "not_authenticated"],
    ["scope", "scope_missing"],
    ["scope-partial", "scope_missing"],
    ["project-null", "project_not_found"],
    ["not-resolved", "project_not_found"],
    ["unsupported", "projects_v2_unsupported"],
    ["network", "network"],
    ["fail", "process_failed"],
    ["garbage", "bad_output"],
    ["bad-shape", "bad_output"],
  ])("chế độ %s -> %s, lỗi không chứa owner/host", async (mode, reason) => {
    const { gw } = gateway(contractFixture(), mode);
    const e = await gw.describeProject(CONTRACT_PROJECT).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubFailure);
    expect((e as GitHubFailure).reason).toBe(reason);
    expect(`${(e as GitHubFailure).message} ${(e as GitHubFailure).detail ?? ""}`).not.toMatch(/acme|ghes\.example/);
  });

  it("title không phải chuỗi -> null", async () => {
    const { gw } = gateway({ ...contractFixture(), project: { ...CONTRACT_PROJECT, title: 42 as unknown as string } });
    expect((await gw.describeProject(CONTRACT_PROJECT)).title).toBeNull();
  });

  it("treo -> timeout", async () => {
    const { gw } = gateway(contractFixture(), "hang", {}, { timeoutMs: 300 });
    await expect(gw.describeProject(CONTRACT_PROJECT)).rejects.toMatchObject({ reason: "timeout" });
  });
});

describe("GhCliGateway.checkAccess (009 AC-19)", () => {
  it("operationName Viewer, query qua stdin, không có owner/biến nào ở argv; trả { login }", async () => {
    const { gw, calls } = gateway(contractFixture());
    expect(await gw.checkAccess()).toEqual({ login: "fake-user" });
    const [call] = calls();
    expect(calls()).toHaveLength(1);
    expect(call!.operationName).toBe("Viewer");
    expect(call!.argv).toEqual(["api", "graphql", "--input", "-"]);
    const body = JSON.parse(call!.stdin) as { query: string; variables: Record<string, unknown> };
    expect(body.query).toContain("viewer");
    expect(body.query).toContain("projectsV2(first: 1)");
    expect(body.variables).toEqual({});
  });

  it.each<[string, GitHubFailureReason]>([
    ["auth", "not_authenticated"],
    ["scope", "scope_missing"],
    ["scope-partial", "scope_missing"],
    ["unsupported", "projects_v2_unsupported"],
    ["network", "network"],
    ["fail", "process_failed"],
    ["garbage", "bad_output"],
    ["bad-shape", "bad_output"],
  ])("chế độ %s -> %s, lỗi không chứa host", async (mode, reason) => {
    const { gw } = gateway(contractFixture(), mode);
    const e = await gw.checkAccess().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubFailure);
    expect((e as GitHubFailure).reason).toBe(reason);
    expect(`${(e as GitHubFailure).message} ${(e as GitHubFailure).detail ?? ""}`).not.toMatch(/ghes\.example|fake-user/);
  });

  it("treo -> timeout; lệnh không tồn tại -> gh_not_found", async () => {
    const { gw } = gateway(contractFixture(), "hang", {}, { timeoutMs: 300 });
    await expect(gw.checkAccess()).rejects.toMatchObject({ reason: "timeout" });
    await expect(new GhCliGateway({ command: "/definitely/not/gh" }).checkAccess()).rejects.toMatchObject({ reason: "gh_not_found" });
  });
});
