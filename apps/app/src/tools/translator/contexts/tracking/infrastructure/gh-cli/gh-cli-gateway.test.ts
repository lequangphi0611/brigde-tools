import { describe, expect, it } from "vitest";
import { CONTRACT_PROJECT, contractFixture, issue, runGitHubGatewayContract } from "../../../../shared/ports/testing/github-gateway.contract.ts";
import { GitHubFailure, type GitHubFailureReason, type ProjectRef } from "../../../../shared/ports/github-gateway.port.ts";
import type { FixtureItem, GitHubFixture } from "../../../../test-harness/github-fixture.ts";
import { DETAIL_BATCH, GhCliGateway } from "./gh-cli-gateway.ts";
import { setupFakeGh } from "./testing/fake-gh-setup.ts";

const gateway = (fixture: GitHubFixture, mode = "ok", env: Record<string, string> = {}, extra = {}) => {
  const fake = setupFakeGh(fixture, mode, extra, { GH_HOST: "ghes.example.test", ...env });
  return { gw: new GhCliGateway(fake.config), calls: fake.calls };
};
const N = { statusField: null, assignees: false, relations: false };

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
    await gw.scanProject(CONTRACT_PROJECT, { statusField: "Trạng thái-marker", assignees: false, relations: false });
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

describe("GhCliGateway.fetchIssueStates (230)", () => {
  it("250 id -> 3 lần gọi, mỗi lần tối đa 100; chỉ hỏi trạng thái, không hỏi nội dung", async () => {
    const items: FixtureItem[] = Array.from({ length: 250 }, (_, i) => ({ kind: "issue", issue: issue(`I_${i}`), state: i % 2 ? "CLOSED" : "OPEN" }));
    const { gw, calls } = gateway({ ...contractFixture(), items });
    const { issues, missing } = await gw.fetchIssueStates(items.map((_, i) => `I_${i}`));
    expect([issues.length, issues.filter((s) => s.state === "CLOSED").length, missing]).toEqual([250, 125, []]);
    const sent = calls().map((c) => JSON.parse(c.stdin));
    expect(sent.map((b) => b.variables.ids.length)).toEqual([100, 100, 50]);
    expect(sent[0].query).not.toMatch(/body|comments|title/);
  });

  // Token hỏng làm mọi node null: coi là "không đọc được" thì issue bị giữ mà không ai biết vì sao.
  it.each<[string, GitHubFailureReason]>([
    ["auth-partial", "not_authenticated"],
    ["scope-partial", "scope_missing"],
    ["network", "network"],
    ["garbage", "bad_output"],
  ])("chế độ %s -> %s, không trả về như issue không đọc được", async (mode, reason) => {
    const e = await gateway(contractFixture(), mode).gw.fetchIssueStates(["I_open"]).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubFailure);
    expect((e as GitHubFailure).reason).toBe(reason);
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

// Chuỗi query ScanProject chụp trước khi có 110 (đường của poller phải giữ nguyên từng byte).
const SCAN_QUERY_BEFORE_110 = `query ScanProject($owner: String!, $number: Int!, $cursor: String, $statusField: String!, $withStatus: Boolean!) {
  organization(login: $owner) {
    projectV2(number: $number) {
      title
      field(name: $statusField) @include(if: $withStatus) { __typename }
      items(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          content { __typename ... on Issue { id updatedAt state number url title repository { nameWithOwner } } }
          fieldValueByName(name: $statusField) @include(if: $withStatus) {
            __typename
            ... on ProjectV2ItemFieldSingleSelectValue { name optionId }
          }
        }
      }
    }
  }
}`;

describe("GhCliGateway: quan hệ cha/con ở pha quét (054a)", () => {
  const R = { statusField: "Status", assignees: true, relations: true } as const;
  const RELATED = "id number url title state repository { nameWithOwner }";
  const kids = (n: number) => Array.from({ length: n }, (_, i) => `I_k${i}`);
  const bigParent = (n: number): GitHubFixture => ({
    ...contractFixture(),
    items: [{ kind: "issue", issue: issue("I_P", { number: 1 }) }, { kind: "issue", issue: issue("I_Q", { number: 2 }) }],
    extraIssues: kids(n).map((id, i) => issue(id, { number: 100 + i })),
    subIssues: { I_P: kids(n), I_Q: ["I_k0"] },
  });

  it("relations true: query quét = query có assignees + parent + subIssues(first: 50) có pageInfo, cùng operationName ScanProject và biến", async () => {
    const { gw, calls } = gateway(contractFixture());
    await gw.scanProject(CONTRACT_PROJECT, R);
    const body = JSON.parse(calls()[0]!.stdin);
    expect(body.operationName).toBe("ScanProject");
    expect(body.query).toBe(
      SCAN_QUERY_BEFORE_110.replace(
        "repository { nameWithOwner } } }",
        `repository { nameWithOwner } assignees(first: 20) { totalCount nodes { login } } parent { ${RELATED} } subIssues(first: 50) { totalCount pageInfo { hasNextPage endCursor } nodes { ${RELATED} } } } }`,
      ),
    );
    expect(body.variables).toEqual({ owner: "acme", number: 3, cursor: null, statusField: "Status", withStatus: true });
  });

  it("cha 120 con: hai lần SubIssuePage (id, cursor là biến), nodes đủ 120 theo thứ tự, subIssuePages 2; cha ≤ 50 con không gọi thêm", async () => {
    const { gw, calls } = gateway(bigParent(120));
    const scan = await gw.scanProject(CONTRACT_PROJECT, R);
    const p = scan.issues.find((i) => i.nodeId === "I_P")!.relations!;
    expect(p.subIssues.total).toBe(120);
    expect(p.subIssues.nodes.map((n) => n?.nodeId)).toEqual(kids(120));
    expect(scan.subIssuePages).toBe(2);
    const pageCalls = calls().filter((c) => c.operationName === "SubIssuePage").map((c) => JSON.parse(c.stdin));
    expect(pageCalls.map((b) => b.variables)).toEqual([
      { id: "I_P", cursor: "c50" },
      { id: "I_P", cursor: "c100" },
    ]);
    expect(pageCalls[0].query).not.toContain("I_P");
    expect(scan.issues.find((i) => i.nodeId === "I_k0")).toBeUndefined();
  });

  it("AC-9 (adapter): trang con phụ lỗi (node null + FORBIDDEN) → GitHubFailure; hình sai → bad_output", async () => {
    await expect(gateway(bigParent(55), "sub-page-error").gw.scanProject(CONTRACT_PROJECT, R)).rejects.toBeInstanceOf(GitHubFailure);
    await expect(gateway(bigParent(55), "sub-page-bad-shape").gw.scanProject(CONTRACT_PROJECT, R)).rejects.toMatchObject({ name: "GitHubFailure", reason: "bad_output" });
  });

  it("AC-7: relations false không gọi SubIssuePage, subIssuePages 0, mọi relations null", async () => {
    const { gw, calls } = gateway(bigParent(55));
    const scan = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: false });
    expect(scan.subIssuePages).toBe(0);
    expect(scan.issues.map((i) => i.relations)).toEqual([null, null]);
    expect(calls().map((c) => c.operationName)).toEqual(["ScanProject"]);
  });
});

describe("GhCliGateway: assignees ở pha quét (110; 105 qua port)", () => {
  it("110 AC-1 (105 AC-5: khi assignees false): scanProject gửi query đúng từng byte như trước 110 (org và user), không có assignees, stamp có assignees null", async () => {
    const { gw, calls } = gateway(contractFixture());
    const org = await gw.scanProject(CONTRACT_PROJECT, N);
    await gw.scanProject({ ...CONTRACT_PROJECT, ownerType: "user" }, { statusField: "Status", assignees: false, relations: false });
    const [q1, q2] = calls().map((c) => JSON.parse(c.stdin).query as string);
    expect(q1).toBe(SCAN_QUERY_BEFORE_110);
    expect(q2).toBe(SCAN_QUERY_BEFORE_110.replace("organization(login: $owner)", "user(login: $owner)"));
    expect(q1).not.toContain("assignees");
    expect(Object.keys(org).sort()).toEqual(["issues", "pages", "skipped", "statusField", "subIssuePages", "title"]);
    expect(org.issues.map((i) => i.assignees)).toEqual([null, null, null, null]);
  });

  it("105 AC-5: scanProject với assignees true gửi query có assignees(first: 20) { totalCount nodes { login } }, stamp có { logins, total } (cắt ở 20)", async () => {
    const many = Array.from({ length: 25 }, (_, i) => `u${i}`);
    const fixture: GitHubFixture = {
      ...contractFixture(),
      items: [
        { kind: "issue", issue: issue("I_a", { assignees: ["Fake-User", "dn-github"] }) },
        { kind: "issue", issue: issue("I_b", { assignees: [] }), state: "CLOSED" },
        { kind: "issue", issue: issue("I_c", { assignees: many }) },
      ],
    };
    const { gw, calls } = gateway(fixture);
    const scan = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: false });
    expect(scan.issues.map((i) => [i.nodeId, i.assignees])).toEqual([
      ["I_a", { logins: ["Fake-User", "dn-github"], total: 2 }],
      ["I_b", { logins: [], total: 0 }],
      ["I_c", { logins: many.slice(0, 20), total: 25 }],
    ]);
    expect(Object.keys(scan).sort()).toEqual(["issues", "pages", "skipped", "statusField", "subIssuePages", "title"]);
    expect(JSON.parse(calls()[0]!.stdin).query).toBe(
      SCAN_QUERY_BEFORE_110.replace("repository { nameWithOwner } } }", "repository { nameWithOwner } assignees(first: 20) { totalCount nodes { login } } } }"),
    );
  });

  it("105 AC-5: assignees-unsupported + assignees true → GitHubFailure (process_failed), như lỗi quét khác", async () => {
    const { gw } = gateway(contractFixture(), "assignees-unsupported");
    await expect(gw.scanProject(CONTRACT_PROJECT, { statusField: null, assignees: true, relations: false })).rejects.toMatchObject({ name: "GitHubFailure", reason: "process_failed" });
  });

  it("scanProjectWithAssignees: cùng operationName và biến, query thêm assignees(first: 20) { totalCount nodes { login } }; bảng nodeId -> { logins, total }", async () => {
    const many = Array.from({ length: 25 }, (_, i) => `u${i}`);
    const fixture: GitHubFixture = {
      ...contractFixture(),
      items: [
        { kind: "issue", issue: issue("I_a", { assignees: ["a", "B"] }) },
        { kind: "issue", issue: issue("I_b", { assignees: [] }), state: "CLOSED" },
        { kind: "issue", issue: issue("I_c", { assignees: many }) },
        { kind: "pullRequest" },
      ],
    };
    const { gw, calls } = gateway(fixture);
    const scan = await gw.scanProjectWithAssignees(CONTRACT_PROJECT, { statusField: "Status" });
    expect(scan.issues.map((i) => i.nodeId)).toEqual(["I_a", "I_b", "I_c"]);
    expect(scan.skipped.pullRequest).toBe(1);
    expect(scan.assignees.get("I_a")).toEqual({ logins: ["a", "B"], total: 2 });
    expect(scan.assignees.get("I_b")).toEqual({ logins: [], total: 0 });
    expect(scan.assignees.get("I_c")!.total).toBe(25);
    expect(scan.assignees.get("I_c")!.logins).toHaveLength(20);
    const body = JSON.parse(calls()[0]!.stdin);
    expect(body.operationName).toBe("ScanProject");
    expect(body.query).toBe(SCAN_QUERY_BEFORE_110.replace("repository { nameWithOwner } } }", "repository { nameWithOwner } assignees(first: 20) { totalCount nodes { login } } } }"));
    expect(body.variables).toEqual({ owner: "acme", number: 3, cursor: null, statusField: "Status", withStatus: true });
  });

  it("scanProjectWithAssignees: GHES không có field assignees -> process_failed; scanProject vẫn chạy", async () => {
    const { gw } = gateway(contractFixture(), "assignees-unsupported");
    await expect(gw.scanProjectWithAssignees(CONTRACT_PROJECT, N)).rejects.toMatchObject({ reason: "process_failed" });
    await expect(gw.scanProject(CONTRACT_PROJECT, N)).resolves.toMatchObject({ pages: 1 });
  });
});

describe("GhCliGateway.lookupUser (110, ngoài port)", () => {
  it("AC-4: login chỉ ở biến GraphQL trên stdin, không ở argv hay chuỗi query; ok trả login của GitHub", async () => {
    const { gw, calls } = gateway({ ...contractFixture(), users: ["Sato-K"] });
    expect(await gw.lookupUser("SATO-k")).toEqual({ kind: "ok", login: "Sato-K" });
    expect(await gw.lookupUser("FAKE-USER")).toEqual({ kind: "ok", login: "fake-user" });
    const [call] = calls();
    expect(call!.operationName).toBe("UserLookup");
    expect(call!.argv).toEqual(["api", "graphql", "--input", "-"]);
    const body = JSON.parse(call!.stdin) as { query: string; variables: Record<string, unknown> };
    expect(body.variables).toEqual({ login: "SATO-k" });
    expect(body.query).not.toMatch(/sato/i);
    expect(body.query).toMatch(/user\(login: \$login\)/);
  });

  it("AC-5: user null + NOT_FOUND 'Could not resolve to a User' -> not_found (không phải err:project_not_found)", async () => {
    const { gw } = gateway(contractFixture());
    expect(await gw.lookupUser("bridge-tools-no-such-user-7f3a9c")).toEqual({ kind: "not_found" });
    expect(await gw.lookupUser("acme")).toEqual({ kind: "not_found" }); // owner org không phải user
  });

  it.each<[string, unknown]>([
    ["error-partial", { kind: "err", reason: "process_failed" }],
    ["user-null", { kind: "null" }],
    ["auth", { kind: "err", reason: "not_authenticated" }],
    ["network", { kind: "err", reason: "network" }],
    ["garbage", { kind: "err", reason: "bad_output" }],
    ["bad-shape", { kind: "err", reason: "bad_output" }],
  ])("AC-5 chế độ %s -> %o", async (mode, expected) => {
    const { gw } = gateway(contractFixture(), mode);
    expect(await gw.lookupUser("fake-user")).toEqual(expected);
  });
});

describe("GhCliGateway.findUser (104 AC-5)", () => {
  it("bọc lookupUser: ok → login của GitHub; not_found/null → null; login chỉ ở biến GraphQL trên stdin", async () => {
    const { gw, calls } = gateway({ ...contractFixture(), users: ["Sato-K"] });
    expect(await gw.findUser("sato-k")).toEqual({ login: "Sato-K" });
    expect(await gw.findUser("bridge-tools-no-such-user-7f3a9c")).toBeNull();
    const body = JSON.parse(calls()[0]!.stdin) as { query: string; variables: Record<string, unknown> };
    expect(body.variables).toEqual({ login: "sato-k" });
    expect(body.query).not.toMatch(/sato/i);
    expect(await gateway(contractFixture(), "user-null").gw.findUser("fake-user")).toBeNull();
  });

  it.each<[string, GitHubFailureReason]>([
    ["network", "network"],
    ["auth", "not_authenticated"],
    ["error-partial", "process_failed"],
    ["garbage", "bad_output"],
  ])("chế độ %s → ném GitHubFailure(%s)", async (mode, reason) => {
    const err = await gateway(contractFixture(), mode).gw.findUser("fake-user").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubFailure);
    expect(err).toMatchObject({ reason });
  });
});

describe("GhCliGateway: sub-issue (053, ngoài port)", () => {
  const ASSIGNEES = " assignees(first: 20) { totalCount nodes { login } }";
  const withRel = (extra: string) =>
    SCAN_QUERY_BEFORE_110.replace("query ScanProject(", "query SubIssueScan(").replace("repository { nameWithOwner } } }", `repository { nameWithOwner }${ASSIGNEES}${extra} } }`);
  const relFixture = (): GitHubFixture => ({
    ...contractFixture(),
    items: [
      { kind: "issue", issue: issue("I_a", { number: 1, repo: "acme/web", body: "- [ ] #2" }) },
      { kind: "issue", issue: issue("I_b", { number: 2, repo: "acme/web" }), state: "CLOSED" },
      { kind: "pullRequest" },
    ],
    extraIssues: [issue("X_c", { number: 9, repo: "acme/other" })],
    subIssues: { I_a: ["I_b", "X_c", "Z_gone"] },
    trackedIssues: { I_b: ["I_a"] },
  });

  it("AC-2: introspection có includeDeprecated, trả field của Issue và Mutation kèm cờ deprecated", async () => {
    const { gw, calls } = gateway(contractFixture());
    const s = await gw.introspectSubIssueSchema();
    expect(s.issueFields.get("subIssues")).toBe(false);
    expect(s.issueFields.get("trackedIssues")).toBe(true);
    expect(s.mutationFields.has("addSubIssue")).toBe(true);
    const body = JSON.parse(calls()[0]!.stdin);
    expect(body.operationName).toBe("SubIssueSchema");
    expect(body.query).toContain('__type(name: "Issue") { fields(includeDeprecated: true) { name isDeprecated } }');
    expect(body.variables).toEqual({});
    const missing = await gateway(contractFixture(), "sub-issues-missing").gw.introspectSubIssueSchema();
    expect(["subIssues", "parent", "subIssuesSummary", "trackedIssues", "trackedInIssues"].filter((f) => missing.issueFields.has(f))).toEqual([]);
    expect(missing.mutationFields.has("addSubIssue")).toBe(false);
    await expect(gateway(contractFixture(), "auth").gw.introspectSubIssueSchema()).rejects.toMatchObject({ reason: "not_authenticated" });
  });

  it("scanProjectWithRelations: operationName SubIssueScan, query = query quét có assignees + đúng các field yêu cầu, cùng biến; bảng quan hệ", async () => {
    const { gw, calls } = gateway(relFixture());
    const scan = await gw.scanProjectWithRelations(CONTRACT_PROJECT, { statusField: "Status", fields: ["body", "subIssues", "parent", "subIssuesSummary", "trackedIssues", "trackedInIssues"] });
    const body = JSON.parse(calls()[0]!.stdin);
    expect(body.operationName).toBe("SubIssueScan");
    expect(body.query).toBe(
      withRel(
        " parent { id number repository { nameWithOwner } } subIssues(first: 50) { totalCount nodes { id number repository { nameWithOwner } } } subIssuesSummary { total completed } trackedIssues(first: 50) { totalCount nodes { id number repository { nameWithOwner } } } trackedInIssues(first: 1) { totalCount } body",
      ),
    );
    expect(body.variables).toEqual({ owner: "acme", number: 3, cursor: null, statusField: "Status", withStatus: true });
    expect(scan.issues.map((i) => i.nodeId)).toEqual(["I_a", "I_b"]);
    expect(scan.errorPages).toBe(0);
    expect(Object.keys(scan).sort()).toEqual(["errorPages", "issues", "pages", "relations", "skipped", "statusField", "subIssuePages", "title"]);
    expect(scan.relations.get("I_a")).toEqual({
      parent: null,
      subIssues: { total: 3, nodes: [{ nodeId: "I_b", repo: "acme/web", number: 2 }, { nodeId: "X_c", repo: "acme/other", number: 9 }, null] },
      subIssuesSummary: { total: 3, completed: 1 },
      trackedIssues: { total: 0, nodes: [] },
      trackedInTotal: 1,
      body: "- [ ] #2",
    });
    expect(scan.relations.get("I_b")).toMatchObject({ parent: { nodeId: "I_a", repo: "acme/web", number: 1 }, trackedIssues: { total: 1 } });
  });

  it("AC-1: chỉ thêm field được yêu cầu; scanProject sau đó vẫn gửi đúng query cũ", async () => {
    const { gw, calls } = gateway(relFixture());
    const scan = await gw.scanProjectWithRelations({ ...CONTRACT_PROJECT, ownerType: "user" }, { statusField: null, fields: ["body"] });
    expect(scan.relations.get("I_a")).toEqual({ body: "- [ ] #2" });
    await gw.scanProject(CONTRACT_PROJECT, N);
    const [q1, q2] = calls().map((c) => JSON.parse(c.stdin).query as string);
    expect(q1).toBe(withRel(" body").replace("organization(login: $owner)", "user(login: $owner)"));
    expect(q2).toBe(SCAN_QUERY_BEFORE_110);
  });

  it("GHES thiếu field / sub-issue bị tắt -> process_failed; query không có field đó vẫn chạy", async () => {
    const missing = gateway(relFixture(), "sub-issues-missing").gw;
    await expect(missing.scanProjectWithRelations(CONTRACT_PROJECT, { statusField: null, fields: ["subIssues"] })).rejects.toMatchObject({ reason: "process_failed" });
    await expect(missing.scanProjectWithRelations(CONTRACT_PROJECT, { statusField: null, fields: ["body"] })).resolves.toMatchObject({ pages: 1 });
    const disabled = gateway(relFixture(), "sub-issues-disabled").gw;
    await expect(disabled.scanProjectWithRelations(CONTRACT_PROJECT, { statusField: null, fields: ["parent"] })).rejects.toMatchObject({ reason: "process_failed" });
    await expect(disabled.scanProjectWithRelations(CONTRACT_PROJECT, { statusField: null, fields: ["trackedIssues"] })).resolves.toMatchObject({ pages: 1 });
  });
});

describe("GhCliGateway: label ở lần quét đo (135a, ngoài port)", () => {
  const RELATED = "id number url title state repository { nameWithOwner }";
  const POLLER_TAIL = ` assignees(first: 20) { totalCount nodes { login } } parent { ${RELATED} } subIssues(first: 50) { totalCount pageInfo { hasNextPage endCursor } nodes { ${RELATED} } } } }`;
  const labelFixture = (): GitHubFixture => ({
    ...contractFixture(),
    items: [
      { kind: "issue", issue: issue("I_a", { number: 1 }) },
      { kind: "issue", issue: issue("I_b", { number: 2 }), state: "CLOSED" },
      { kind: "pullRequest" },
    ],
    subIssues: { I_a: ["I_b"] },
    labels: { I_a: ["bug", "ui"], I_b: Array.from({ length: 22 }, (_, k) => `l${k}`) },
  });

  it("AC-3: operationName LabelScan, query = query của poller đổi tên + labels(first: 20) sau assignees, cùng biến; bảng nodeId -> { names, total }", async () => {
    const { gw, calls } = gateway(labelFixture());
    const scan = await gw.scanProjectWithLabels(CONTRACT_PROJECT, { statusField: "Status" });
    const body = JSON.parse(calls()[0]!.stdin);
    expect(body.operationName).toBe("LabelScan");
    expect(body.query).toBe(
      SCAN_QUERY_BEFORE_110.replace("query ScanProject(", "query LabelScan(").replace(
        "repository { nameWithOwner } } }",
        `repository { nameWithOwner }${POLLER_TAIL.replace(" assignees(first: 20) { totalCount nodes { login } }", " assignees(first: 20) { totalCount nodes { login } } labels(first: 20) { totalCount nodes { name } }")}`,
      ),
    );
    expect(body.variables).toEqual({ owner: "acme", number: 3, cursor: null, statusField: "Status", withStatus: true });
    expect(scan.issues.map((i) => i.nodeId)).toEqual(["I_a", "I_b"]);
    expect(scan.labels.get("I_a")).toEqual({ names: ["bug", "ui"], total: 2 });
    expect(scan.labels.get("I_b")).toEqual({ names: Array.from({ length: 20 }, (_, k) => `l${k}`), total: 22 });
    expect(scan.issues[0]!.relations?.subIssues.total).toBe(1);
    expect(scan.skipped.pullRequest).toBe(1);
  });

  it("AC-1 (adapter): query quét không yêu cầu label (labels vắng) không có labels; GHES không có field labels -> LabelScan process_failed, scanProject vẫn chạy", async () => {
    const { gw, calls } = gateway(labelFixture(), "labels-unsupported");
    await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: true });
    expect(JSON.parse(calls()[0]!.stdin).query).toBe(SCAN_QUERY_BEFORE_110.replace("repository { nameWithOwner } } }", `repository { nameWithOwner }${POLLER_TAIL}`));
    await expect(gw.scanProjectWithLabels(CONTRACT_PROJECT, { statusField: "Status" })).rejects.toMatchObject({ name: "GitHubFailure", reason: "process_failed" });
  });

  it("135 AC-6: scanProject labels true (poller) = đúng query LabelScan đã đo, tên operation ScanProject; stamp có labels; GHES không có labels → process_failed", async () => {
    const { gw, calls } = gateway(labelFixture());
    await gw.scanProjectWithLabels(CONTRACT_PROJECT, { statusField: "Status" });
    const scan = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: true, labels: true });
    const [measured, poller] = calls().map((c) => JSON.parse(c.stdin) as { operationName: string; query: string; variables: unknown });
    expect(poller!.operationName).toBe("ScanProject");
    expect(poller!.query).toBe(measured!.query.replace("query LabelScan(", "query ScanProject("));
    expect(poller!.variables).toEqual(measured!.variables);
    expect(scan.issues.map((i) => [i.nodeId, i.labels])).toEqual([
      ["I_a", { names: ["bug", "ui"], total: 2 }],
      ["I_b", { names: Array.from({ length: 20 }, (_, k) => `l${k}`), total: 22 }],
    ]);
    const unsupported = gateway(labelFixture(), "labels-unsupported").gw;
    await expect(unsupported.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: true, labels: true })).rejects.toMatchObject({ name: "GitHubFailure", reason: "process_failed" });
  });
});
