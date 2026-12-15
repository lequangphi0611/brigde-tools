import { describe, expect, it } from "vitest";
import { issue } from "../../shared/ports/testing/github-gateway.contract.ts";
import type { GitHubCommentSnapshot } from "../../shared/ports/github-gateway.port.ts";
import { GhCliGateway } from "../../contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import { setupFakeGh } from "../../contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import type { FixtureItem, GitHubFixture } from "../../test-harness/github-fixture.ts";
import {
  compareScans,
  countAssignees,
  formatAssigneesLine,
  formatLoginLine,
  formatProbeLine,
  formatProbeResult,
  formatRatio,
  formatStatusLine,
  measureDetails,
  median,
  probeResult,
  runGithubCheck,
  type CheckFields,
} from "./run-github-check.ts";
import type { ProjectIssueStamp } from "../../shared/ports/github-gateway.port.ts";

const NOW = new Date("2026-11-27T00:00:00Z");
const MARK = "ZZMARK";
const HOST = `${MARK}host.example.test`;

const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const cmt = (id: string, createdAt: string, updatedAt = createdAt, author: string | null = `${MARK}login`): GitHubCommentSnapshot => ({
  nodeId: id,
  author,
  body: `${MARK}コメント本文です`,
  createdAt,
  updatedAt,
});

/** 286 item: 278 Issue (23 mới đổi, 40 CLOSED), 5 PR, 3 draft; 140 comment trên 23 issue gần đây. */
function bigFixture(opts: { recent?: number; statusFieldName?: string } = {}): GitHubFixture {
  const recent = opts.recent ?? 23;
  const fieldName = opts.statusFieldName ?? `${MARK}Status`;
  const options = ["Todo", "In Progress", "Review", "Done", "Closed"].map((n, i) => ({ name: `${MARK}${n}`, optionId: `opt_${i}` }));
  const items: FixtureItem[] = [];
  for (let i = 0; i < 278; i++) {
    const isRecent = i < recent;
    const updatedAt = isRecent ? day(1 + (i % 5) + i / 1000) : day(30 + i);
    let comments: GitHubCommentSnapshot[] = [];
    if (isRecent) {
      const n = i === 0 ? 8 : i < 23 ? 6 : 0;
      comments = Array.from({ length: n }, (_, k) => cmt(`${MARK}C_${i}_${k}`, new Date(Date.parse(updatedAt) - (k + 1) * 60_000).toISOString()));
      if (i === 1 || i === 2) comments[0] = cmt(`${MARK}C_${i}_new`, new Date(Date.parse(updatedAt) + 60_000).toISOString());
      if (i === 3 || i === 4 || i === 5) comments[0] = cmt(`${MARK}C_${i}_ed`, new Date(Date.parse(updatedAt) - 3_600_000).toISOString(), new Date(Date.parse(updatedAt) + 60_000).toISOString());
    }
    items.push({
      kind: "issue",
      issue: issue(`${MARK}I_${i}`, { number: i + 1, repo: `${MARK}acme/web`, title: `${MARK}タイトル`, body: `${MARK}本文`, assignees: [`${MARK}login`], updatedAt, comments }),
      state: i % 7 === 0 && i < 280 ? "CLOSED" : "OPEN",
      ...(i < 270 ? { status: options[i % 5]!.name } : {}),
    });
  }
  const closedCount = items.filter((x) => x.kind === "issue" && x.state === "CLOSED").length;
  expect(closedCount).toBe(40);
  for (let i = 0; i < 5; i++) items.push({ kind: "pullRequest" });
  for (let i = 0; i < 3; i++) items.push({ kind: "draftIssue" });
  return { project: { owner: `${MARK}acme`, ownerType: "org", number: 3 }, statusField: { name: fieldName, kind: "single_select", options }, items };
}

type Fake = ReturnType<typeof setupFakeGh>;

function run(
  argv: string[],
  fixture: GitHubFixture,
  opts: { mode?: string; env?: Record<string, string | undefined>; extra?: Parameters<typeof setupFakeGh>[2]; fakeEnv?: Record<string, string>; wait?: (n: number, fake: Fake) => Promise<boolean> } = {},
) {
  const fake = setupFakeGh(fixture, opts.mode ?? "ok", opts.extra ?? {}, { GH_HOST: HOST, ...opts.fakeEnv });
  let waits = 0;
  const out: string[] = [];
  const err: string[] = [];
  let gateway: GhCliGateway | undefined;
  const done = runGithubCheck({
    argv,
    env: opts.env ?? { GH_HOST: HOST },
    stdout: { write: (c) => void out.push(c) },
    stderr: { write: (c) => void err.push(c) },
    createGateway: ({ onStderr }) => (gateway = new GhCliGateway({ ...fake.config, ...(onStderr ? { onStderr } : {}) })),
    now: () => NOW,
    ...(opts.wait ? { waitForUser: () => opts.wait!(++waits, fake) } : {}),
  });
  return done.then((code) => ({ code, out: out.join(""), err: err.join(""), calls: fake.calls, gateway, waits: () => waits }));
}

const BASE = ["--owner", `${MARK}acme`, "--number", "3", "--status-field", `${MARK}Status`];

describe("github-check", () => {
  it("AC-10: một dòng số đếm, exit 0", async () => {
    const r = await run(BASE, bigFixture());
    expect(r.code).toBe(0);
    expect(r.out.endsWith("\n")).toBe(true);
    expect(r.out.trim().split("\n")).toHaveLength(1);
    const line = r.out.trim();
    expect(line).toMatch(/^github-check OK host=GH_HOST items=286 issues=278 skipped=pr:5,draft:3,noaccess:0 closed=40 statusField=found statusSet=270 statusOptions=5 pages=3 scanMs=\d+ recent=23 details=23 missing=0 detailCalls=1 comments=140 maxComments=8 commentPages=0 jaChars=\d+ newerComment=2 editedComment=5 detailMs=\d+$/);
    expect(Number(/jaChars=(\d+)/.exec(line)![1])).toBeGreaterThan(0);
    expect(r.err).toBe("");
  });

  it("AC-11: --max-details giới hạn, chọn các issue mới nhất", async () => {
    const r = await run([...BASE, "--max-details", "30"], bigFixture({ recent: 80 }));
    expect(r.out).toContain("recent=80 details=30 ");
    const asked = r.calls().filter((c) => c.operationName === "IssueDetails").flatMap((c) => JSON.parse(c.stdin).variables.ids as string[]);
    expect(asked).toHaveLength(30);
    const fx = bigFixture({ recent: 80 });
    const ts = new Map(fx.items.flatMap((x) => (x.kind === "issue" ? [[x.issue.nodeId, Date.parse(x.issue.updatedAt)] as const] : [])));
    const newest30 = [...ts.entries()].filter(([, t]) => t >= NOW.getTime() - 7 * 86_400_000).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([id]) => id);
    expect(new Set(asked)).toEqual(new Set(newest30));
  });

  it("--days thu hẹp, --owner-type user, --status-field mặc định Status", async () => {
    const fx = bigFixture({ statusFieldName: "Status" });
    const r = await run(["--owner", "o", "--number", "3", "--owner-type", "user", "--days", "1"], fx);
    expect(r.out).toContain("statusField=found");
    expect(r.out).toContain("recent=1 details=1");
    expect(JSON.parse(r.calls()[0]!.stdin).query).toMatch(/user\(login/);
  });

  it.each([
    ["thiếu --number", ["--owner", "acme"], { GH_HOST: HOST }, "usage", 2],
    ["--days 0", ["--owner", "acme", "--number", "3", "--days", "0"], { GH_HOST: HOST }, "usage", 2],
    ["--days 31", ["--owner", "acme", "--number", "3", "--days", "31"], { GH_HOST: HOST }, "usage", 2],
    ["--max-details 201", ["--owner", "acme", "--number", "3", "--max-details", "201"], { GH_HOST: HOST }, "usage", 2],
    ["--owner-type lạ", ["--owner", "acme", "--number", "3", "--owner-type", "x"], { GH_HOST: HOST }, "usage", 2],
    ["tham số lạ", ["--owner", "acme", "--number", "3", "--zzz", "1"], { GH_HOST: HOST }, "usage", 2],
    ["GH_HOST chưa đặt", ["--owner", "acme", "--number", "3"], {}, "gh_host_unset", 2],
  ])("AC-12 %s -> FAIL %s exit %i", async (_n, argv, env, code, exit) => {
    const r = await run(argv, bigFixture(), { env });
    expect(r.code).toBe(exit);
    expect(r.out).toBe(`github-check FAIL ${code}\n`);
    expect(r.calls()).toHaveLength(0);
  });

  it.each([
    ["auth", "github:not_authenticated"],
    ["scope", "github:scope_missing"],
    ["project-null", "github:project_not_found"],
    ["scope-partial", "github:scope_missing"],
    ["unsupported", "github:projects_v2_unsupported"],
    ["network", "github:network"],
    ["garbage", "github:bad_output"],
  ])("AC-12 fake gh chế độ %s -> FAIL %s exit 1", async (mode, code) => {
    const r = await run(BASE, bigFixture(), { mode });
    expect(r.code).toBe(1);
    expect(r.out).toBe(`github-check FAIL ${code}\n`);
  });

  it("AC-13: không in chuỗi đánh dấu ở chế độ OK và mọi chế độ lỗi", async () => {
    for (const mode of ["ok", "auth", "scope", "scope-partial", "project-null", "unsupported", "network", "fail", "garbage", "bad-shape"]) {
      const r = await run(BASE, bigFixture(), { mode });
      expect(r.out + r.err, mode).not.toContain(MARK);
    }
    const bad = await run(["--owner", `${MARK}acme`], bigFixture());
    expect(bad.out + bad.err).not.toContain(MARK);
    const nohost = await run(BASE, bigFixture(), { env: {} });
    expect(nohost.out + nohost.err).not.toContain(MARK);
  });

  it("--raw in stderr gốc của gh ra stderr, stdout vẫn chỉ có dòng FAIL", async () => {
    const r = await run([...BASE, "--raw"], bigFixture(), { mode: "auth" });
    expect(r.err).toContain("gh auth login");
    expect(r.out).toBe("github-check FAIL github:not_authenticated\n");
  });
});

/** 110 AC-2: 10 issue: 6 OPEN (4 có assignee: 2 cũ hơn --days 7, 1 có login của gh khác hoa thường, 1 có 3 assignee), 4 CLOSED (2 có assignee). */
function relevanceFixture(ownerType: "org" | "user" = "org"): GitHubFixture {
  const a = (n: number) => Array.from({ length: n }, (_, k) => `${MARK}login${k}`);
  const spec: Array<[state: "OPEN" | "CLOSED", assignees: string[], age: number]> = [
    ["OPEN", a(1), 30],
    ["OPEN", a(1), 20],
    ["OPEN", [`${MARK}x`, "FAKE-User"], 1],
    ["OPEN", a(3), 2],
    ["OPEN", [], 1],
    ["OPEN", [], 40],
    ["CLOSED", a(2), 3],
    ["CLOSED", a(1), 50],
    ["CLOSED", [], 1],
    ["CLOSED", [], 60],
  ];
  const items: FixtureItem[] = spec.map(([state, assignees, age], i) => ({
    kind: "issue",
    issue: issue(`${MARK}I_${i}`, { number: i + 1, repo: `${MARK}acme/web`, title: `${MARK}タイトル`, body: `${MARK}本文`, assignees, updatedAt: day(age) }),
    state,
  }));
  return { project: { owner: `${MARK}acme`, ownerType, number: 3 }, statusField: null, items, users: [`${MARK}member`] };
}

const REL = ["--owner", `${MARK}acme`, "--number", "3"];
const scanCalls = (calls: Fake["calls"]) => calls().filter((c) => c.operationName === "ScanProject").map((c) => JSON.parse(c.stdin).query as string);

describe("github-check --relevance (110)", () => {
  it("AC-1: không cờ mới -> một dòng OK, mọi ScanProject không có assignees, không UserLookup", async () => {
    const r = await run(REL, relevanceFixture());
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")).toHaveLength(1);
    expect(r.out).toMatch(/^github-check OK host=GH_HOST items=10 issues=10 /);
    const scans = scanCalls(r.calls);
    expect(scans.length).toBeGreaterThan(0);
    for (const q of scans) expect(q).not.toContain("assignees");
    expect(r.calls().some((c) => c.operationName === "UserLookup")).toBe(false);
  });

  it("AC-2: dòng ASSIGNEES với số đếm đúng, 1 + 2×2 lần ScanProject xen kẽ, exit 0", async () => {
    const r = await run([...REL, "--days", "7", "--relevance", "--repeat", "2"], relevanceFixture());
    expect(r.code).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^github-check OK host=GH_HOST /);
    expect(lines[1]).toMatch(
      /^github-check ASSIGNEES OK runs=2 scanMs=\d+ scanMsAssignees=\d+ ratio=(\d+\.\d{2}|-) pages=1 pagesAssignees=1 issues=10 assigned=6 openAssigned=4 openAssignedOld=2 mineOpen=1 maxAssignees=3 over20=0$/,
    );
    expect(scanCalls(r.calls).map((q) => q.includes("assignees"))).toEqual([false, false, true, false, true]);
    expect(r.err).toBe("");
  });

  it("AC-4: dòng LOGIN; login chỉ ở biến GraphQL trên stdin; board user -> ownerAsUser=OK", async () => {
    const r = await run([...REL, "--relevance"], relevanceFixture());
    expect(r.out.trim().split("\n")[2]).toBe("github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=NOT_FOUND");
    const lookups = r.calls().filter((c) => c.operationName === "UserLookup");
    expect(lookups.map((c) => JSON.parse(c.stdin).variables.login)).toEqual(["fake-user", "FAKE-USER", "bridge-tools-no-such-user-7f3a9c", `${MARK}acme`]);
    for (const c of lookups) {
      expect(c.argv).toEqual(["api", "graphql", "--input", "-"]);
      expect(JSON.parse(c.stdin).query).not.toMatch(/fake-user|ZZMARK|no-such/i);
    }
    const u = await run([...REL, "--owner-type", "user", "--relevance"], relevanceFixture("user"));
    expect(u.code).toBe(0);
    expect(u.out.trim().split("\n")[2]).toBe("github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=OK");
  });

  it.each([
    ["error-partial", {}, "self=ERR:process_failed selfUpper=ERR:process_failed selfUpperCanonical=- missing=ERR:process_failed ownerAsUser=ERR:process_failed"],
    ["user-null", {}, "self=NULL selfUpper=NULL selfUpperCanonical=- missing=NULL ownerAsUser=NULL"],
    ["ok", { FAKE_GH_VIEWER_LOGIN: "12345" }, "self=OK selfUpper=SKIP selfUpperCanonical=- missing=NOT_FOUND ownerAsUser=NOT_FOUND"],
  ])("AC-5 chế độ %s %o -> LOGIN %s, exit 0", async (mode, fakeEnv, expected) => {
    const r = await run([...REL, "--relevance", "--repeat", "1"], relevanceFixture(), { mode, fakeEnv });
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")[2]).toBe(`github-check LOGIN OK ${expected}`);
  });

  it("AC-6: assignees-unsupported -> OK, ASSIGNEES FAIL, LOGIN bình thường, exit 1; auth -> chỉ FAIL github:not_authenticated", async () => {
    const r = await run([...REL, "--relevance"], relevanceFixture(), { mode: "assignees-unsupported" });
    expect(r.code).toBe(1);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^github-check OK /);
    expect(lines[1]).toBe("github-check ASSIGNEES FAIL github:process_failed");
    expect(lines[2]).toBe("github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=NOT_FOUND");
    const auth = await run([...REL, "--relevance"], relevanceFixture(), { mode: "auth" });
    expect(auth.code).toBe(1);
    expect(auth.out).toBe("github-check FAIL github:not_authenticated\n");
  });

  it("AC-7: không rò owner, login, repo, title (ZZMARK) hay login của gh ở mọi chế độ", async () => {
    for (const mode of ["ok", "assignees-unsupported", "error-partial", "user-null", "auth", "scope", "network", "fail", "garbage", "bad-shape", "project-null"]) {
      const r = await run([...REL, "--relevance", "--repeat", "1"], relevanceFixture(), { mode });
      expect(r.out + r.err, mode).not.toContain(MARK);
      expect(r.out + r.err, mode).not.toMatch(/fake-user/i);
    }
  });

  it("AC-10: --assign-probe không có --owner-type user -> probe_needs_user_project, exit 2, không gọi gh", async () => {
    for (const argv of [[...REL, "--assign-probe"], [...REL, "--owner-type", "org", "--assign-probe"]]) {
      const r = await run(argv, relevanceFixture());
      expect(r.code).toBe(2);
      expect(r.out).toBe("github-check FAIL probe_needs_user_project\n");
      expect(r.calls()).toHaveLength(0);
    }
  });

  it.each([
    ["--relevance --assign-probe", ["--owner-type", "user", "--relevance", "--assign-probe"]],
    ["--repeat không có --relevance", ["--repeat", "3"]],
    ["--repeat 0", ["--relevance", "--repeat", "0"]],
    ["--repeat 6", ["--relevance", "--repeat", "6"]],
    ["--repeat abc", ["--relevance", "--repeat", "abc"]],
  ])("AC-10 %s -> FAIL usage, cách dùng có cờ mới, exit 2", async (_n, extra) => {
    const r = await run([...REL, ...extra], relevanceFixture());
    expect(r.code).toBe(2);
    expect(r.out).toBe("github-check FAIL usage\n");
    for (const flag of ["--relevance", "--repeat", "--assign-probe"]) expect(r.err).toContain(flag);
    expect(r.calls()).toHaveLength(0);
  });
});

describe("hàm thuần", () => {
  it("measureDetails đếm comment mới/sửa theo Issue.updatedAt", () => {
    const i = issue("I", {
      updatedAt: "2026-11-10T00:00:00Z",
      title: "日本",
      body: "ab",
      comments: [cmt("a", "2026-11-09T00:00:00Z"), cmt("b", "2026-11-11T00:00:00Z"), cmt("c", "2026-11-09T00:00:00Z", "2026-11-12T00:00:00Z")],
    });
    const m = measureDetails([i, issue("J")]);
    expect(m).toMatchObject({ comments: 3, maxComments: 3, newerComment: 1, editedComment: 1 });
    expect(m.jaChars).toBe(2 + 3 * 8 + 9); 
  });

  it("formatStatusLine theo mẫu trong spec", () => {
    const f: CheckFields = { items: 286, issues: 278, skipped: { pullRequest: 5, draftIssue: 3, inaccessible: 0 }, closed: 40, statusField: "found", statusSet: 270, statusOptions: 5, pages: 3, scanMs: 4100, recent: 23, details: 23, missing: 0, detailCalls: 1, comments: 140, maxComments: 31, commentPages: 0, jaChars: 51234, newerComment: 0, editedComment: 2, detailMs: 2900 };
    expect(formatStatusLine(f)).toBe(
      "github-check OK host=GH_HOST items=286 issues=278 skipped=pr:5,draft:3,noaccess:0 closed=40 statusField=found statusSet=270 statusOptions=5 pages=3 scanMs=4100 recent=23 details=23 missing=0 detailCalls=1 comments=140 maxComments=31 commentPages=0 jaChars=51234 newerComment=0 editedComment=2 detailMs=2900",
    );
  });

  it("110 AC-3: trung vị, ratio, over20, maxAssignees", () => {
    expect(median([500, 700, 600])).toBe(600);
    expect(median([900, 800, 1000])).toBe(900);
    expect(median([100, 201])).toBe(151);
    expect(formatRatio(600, 900)).toBe("1.50");
    expect(formatRatio(0, 900)).toBe("-");
    const s = { issues: [stamp("A")], assignees: new Map([["A", { logins: Array.from({ length: 20 }, (_, i) => `u${i}`), total: 25 }]]) };
    const c = countAssignees(s, { since: 0, selfLogin: null });
    expect(c).toMatchObject({ over20: 1, maxAssignees: 25, mineOpen: null });
    const line = formatAssigneesLine({ ...c, runs: 3, scanMs: 600, scanMsAssignees: 900, pages: 1, pagesAssignees: 1 });
    expect(line).toBe("github-check ASSIGNEES OK runs=3 scanMs=600 scanMsAssignees=900 ratio=1.50 pages=1 pagesAssignees=1 issues=1 assigned=1 openAssigned=1 openAssignedOld=0 mineOpen=- maxAssignees=25 over20=1");
    expect(formatAssigneesLine({ ...c, runs: 1, scanMs: 0, scanMsAssignees: 3, pages: 1, pagesAssignees: 1 })).toContain(" ratio=- ");
  });

  it("110 formatLoginLine: mã từng lần tra, SKIP, selfUpperCanonical", () => {
    const ok = (login: string) => ({ kind: "ok" as const, login });
    const nf = { kind: "not_found" as const };
    expect(formatLoginLine({ self: ok("me"), selfUpper: ok("me"), selfLogin: "me", missing: nf, ownerAsUser: nf })).toBe(
      "github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=NOT_FOUND",
    );
    expect(formatLoginLine({ self: ok("me"), selfUpper: ok("ME"), selfLogin: "me", missing: { kind: "null" }, ownerAsUser: ok("o") })).toBe(
      "github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=no missing=NULL ownerAsUser=OK",
    );
    expect(formatLoginLine({ self: { kind: "err", reason: "network" }, selfUpper: null, selfLogin: "123", missing: nf, ownerAsUser: nf })).toBe(
      "github-check LOGIN OK self=ERR:network selfUpper=SKIP selfUpperCanonical=- missing=NOT_FOUND ownerAsUser=NOT_FOUND",
    );
    expect(formatLoginLine({ self: ok("me"), selfUpper: nf, selfLogin: "me", missing: nf, ownerAsUser: nf })).toContain("selfUpper=NOT_FOUND selfUpperCanonical=- ");
  });

  it("110 AC-9 (thuần): compareScans + probeResult", () => {
    const a = (...logins: string[]) => ({ logins, total: logins.length });
    const before = { issues: [stamp("A", "t1"), stamp("B", "t1"), stamp("C", "t1"), stamp("D", "t1", "CLOSED")], assignees: new Map([["A", a()], ["B", a("x")], ["C", a()], ["D", a()]]) };
    // A: thêm assignee, mốc mới hơn · B: đổi assignee, mốc giữ · C: mốc mới, assignee giữ · D: không đổi
    const after = { issues: [stamp("A", "t2"), stamp("B", "t1"), stamp("C", "t2"), stamp("D", "t1", "CLOSED"), stamp("E", "t2")], assignees: new Map([["A", a("me")], ["B", a("y")], ["C", a()], ["D", a()], ["E", a("me")]]) };
    const c = compareScans(before, after);
    expect(c).toEqual({ issues: 5, open: 4, assigneeChanged: 2, bumped: 1, notBumped: 1, bumpedOther: 1 });
    expect(probeResult(c)).toBe("mixed");
    expect(probeResult({ assigneeChanged: 1, bumped: 1, notBumped: 0 })).toBe("bumped");
    expect(probeResult({ assigneeChanged: 1, bumped: 0, notBumped: 1 })).toBe("not_bumped");
    expect(probeResult({ assigneeChanged: 0, bumped: 0, notBumped: 0 })).toBe("no_change");
    expect(compareScans(before, before)).toMatchObject({ assigneeChanged: 0, bumped: 0, notBumped: 0, bumpedOther: 0 });
    expect(compareScans({ ...before, assignees: new Map([["B", a("x", "z")]]) }, { ...before, assignees: new Map([["B", a("z", "x")]]) }).assigneeChanged).toBe(0); // thứ tự không tính
    expect(formatProbeLine("assign", c)).toBe("github-check PROBE step=assign issues=5 open=4 assigneeChanged=2 bumped=1 notBumped=1 bumpedOther=1");
    expect(formatProbeResult("bumped", "no_change")).toBe("github-check PROBE RESULT assign=bumped unassign=no_change");
  });
});

function stamp(nodeId: string, t: "t1" | "t2" = "t1", state: "OPEN" | "CLOSED" = "OPEN"): ProjectIssueStamp {
  const updatedAt = t === "t1" ? "2026-11-01T00:00:00Z" : "2026-11-02T00:00:00Z";
  return { nodeId, updatedAt, state, repo: "r/r", number: 1, url: "u", title: "t", status: null };
}
