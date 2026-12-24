import { describe, expect, it } from "vitest";
import { issue } from "../../shared/ports/testing/github-gateway.contract.ts";
import type { GitHubCommentSnapshot } from "../../shared/ports/github-gateway.port.ts";
import type { ConfigGhHost } from "../../../../shared/infrastructure/app-config.ts";
import { GhCliGateway } from "../../contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import { setupFakeGh } from "../../contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import type { FixtureItem, GitHubFixture } from "../../test-harness/github-fixture.ts";
import {
  compareScans,
  countAssignees,
  countLabels,
  formatAssigneesLine,
  formatLabelsLine,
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
  opts: { mode?: string; configHost?: ConfigGhHost; env?: Record<string, string | undefined>; extra?: Parameters<typeof setupFakeGh>[2]; fakeEnv?: Record<string, string>; wait?: (n: number, fake: Fake) => Promise<boolean> } = {},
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
    createGateway: ({ onStderr, env }) => (gateway = new GhCliGateway({ ...fake.config, env: { ...fake.config.env, ...env }, ...(onStderr ? { onStderr } : {}) })),
    ...(opts.configHost ? { configGhHost: () => opts.configHost! } : {}),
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

  it("181 AC-6: không có GH_HOST thì dùng ghHost của config.json và gh nhận đúng máy chủ đó", async () => {
    const r = await run(BASE, bigFixture(), { env: {}, configHost: { kind: "set", host: "ghes.config.test" } });
    expect(r.code).toBe(0);
    expect([...new Set(r.calls().map((c) => c.env["GH_HOST"]))]).toEqual(["ghes.config.test"]);
    expect(r.out + r.err).not.toContain("ghes.config.test");
  });

  it("181: GH_HOST toàn khoảng trắng coi như không đặt", async () => {
    const r = await run(BASE, bigFixture(), { env: { GH_HOST: "  " }, configHost: { kind: "set", host: "ghes.config.test" } });
    expect([...new Set(r.calls().map((c) => c.env["GH_HOST"]))]).toEqual(["ghes.config.test"]);
  });

  it("181 AC-6: GH_HOST của phiên thắng", async () => {
    const r = await run(BASE, bigFixture(), { configHost: { kind: "set", host: "ghes.config.test" } });
    expect([...new Set(r.calls().map((c) => c.env["GH_HOST"]))]).toEqual([HOST]);
  });

  it("181: không có ở đâu: chỉ khoá ghHost ở stderr; ghHost sai: config_invalid", async () => {
    const unset = await run(BASE, bigFixture(), { env: {}, configHost: { kind: "absent" } });
    expect(unset.out).toBe("github-check FAIL gh_host_unset\n");
    expect(unset.err).toContain('"ghHost"');
    const bad = await run(BASE, bigFixture(), { env: {}, configHost: { kind: "invalid" } });
    expect(bad.out).toBe("github-check FAIL config_invalid field=ghHost\n");
    expect(bad.code).toBe(2);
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

/** 110: project user, issue OPEN; `patch` đổi assignees/updatedAt theo chỉ số. */
function probeFixture(n: number, patch: Record<number, { assignees?: string[]; age?: number }> = {}): GitHubFixture {
  const items: FixtureItem[] = Array.from({ length: n }, (_, i) => ({
    kind: "issue",
    issue: issue(`${MARK}I_${i}`, { number: i + 1, repo: `${MARK}me/repo`, title: `${MARK}t`, assignees: patch[i]?.assignees ?? [], updatedAt: day(patch[i]?.age ?? 10) }),
    state: "OPEN",
  }));
  return { project: { owner: `${MARK}me`, ownerType: "user", number: 3 }, statusField: null, items };
}

const PROBE = ["--owner", `${MARK}me`, "--owner-type", "user", "--number", "3", "--assign-probe"];
/** Sau Enter thứ k, nạp `steps[k-1]` rồi trả true; hết danh sách thì false (EOF). */
const steps = (...fixtures: Array<GitHubFixture | undefined>) => async (k: number, fake: Fake) => {
  if (k > fixtures.length) return false;
  const f = fixtures[k - 1];
  if (f) fake.setFixture(f);
  return true;
};

describe("github-check --assign-probe (110)", () => {
  it("AC-8: assign và bỏ assign đều đẩy mốc -> ba dòng PROBE, hướng dẫn ở stderr, 3 lần quét có assignees, exit 0", async () => {
    const r = await run(PROBE, probeFixture(3), { wait: steps(probeFixture(3, { 1: { assignees: ["fake-user"], age: 1 } }), probeFixture(3, { 1: { assignees: [], age: 0 } })) });
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")).toEqual([
      "github-check PROBE step=assign issues=3 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0",
      "github-check PROBE step=unassign issues=3 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0",
      "github-check PROBE RESULT assign=bumped unassign=bumped",
    ]);
    const errLines = r.err.trim().split("\n");
    expect(errLines).toHaveLength(2);
    expect(errLines[0]).toMatch(/^Bước 1\/2: /);
    expect(errLines[1]).toMatch(/^Bước 2\/2: /);
    const scans = scanCalls(r.calls);
    expect(scans).toHaveLength(3);
    for (const q of scans) expect(q).toContain("assignees");
    expect(r.calls().map((c) => c.operationName)).toEqual(["ScanProject", "ScanProject", "ScanProject"]);
    expect(r.waits()).toBe(2);
  });

  it("AC-9: assignee đổi mà mốc giữ + thay đổi xen vào; bước 2 không đổi -> not_bumped / no_change", async () => {
    const step1 = probeFixture(3, { 0: { assignees: ["fake-user"] }, 2: { age: 1 } });
    const r = await run(PROBE, probeFixture(3), { wait: steps(step1, undefined) });
    expect(r.code).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines[0]).toBe("github-check PROBE step=assign issues=3 open=3 assigneeChanged=1 bumped=0 notBumped=1 bumpedOther=1");
    expect(lines[1]).toBe("github-check PROBE step=unassign issues=3 open=3 assigneeChanged=0 bumped=0 notBumped=0 bumpedOther=0");
    expect(lines[2]).toBe("github-check PROBE RESULT assign=not_bumped unassign=no_change");
  });

  it("AC-9: bước 1 có hai issue đổi assignee, một đẩy mốc một không -> assign=mixed", async () => {
    const step1 = probeFixture(3, { 0: { assignees: ["fake-user"], age: 1 }, 1: { assignees: ["fake-user"] } });
    const r = await run(PROBE, probeFixture(3), { wait: steps(step1, undefined) });
    expect(r.out.trim().split("\n")[2]).toBe("github-check PROBE RESULT assign=mixed unassign=no_change");
  });

  it("AC-11: stdin hết trước Enter thứ hai -> giữ dòng step=assign, dòng cuối PROBE FAIL no_input, exit 2; hết ngay từ đầu cũng vậy", async () => {
    const r = await run(PROBE, probeFixture(3), { wait: steps(undefined) });
    expect(r.code).toBe(2);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^github-check PROBE step=assign /);
    expect(lines[1]).toBe("github-check PROBE FAIL no_input");
    const none = await run(PROBE, probeFixture(3));
    expect(none.code).toBe(2);
    expect(none.out).toBe("github-check PROBE FAIL no_input\n");
    expect(scanCalls(none.calls)).toHaveLength(1);
  });

  it("lỗi gh -> FAIL github:<reason>, exit 1", async () => {
    for (const [mode, code] of [["auth", "github:not_authenticated"], ["assignees-unsupported", "github:process_failed"], ["network", "github:network"]] as const) {
      const r = await run(PROBE, probeFixture(3), { mode, wait: steps(undefined, undefined) });
      expect(r.code, mode).toBe(1);
      expect(r.out, mode).toBe(`github-check FAIL ${code}\n`);
    }
  });

  it("AC-7: --assign-probe không rò ZZMARK hay login của gh (kể cả nhánh lỗi)", async () => {
    for (const mode of ["ok", "auth", "assignees-unsupported", "network", "garbage", "project-null"]) {
      const r = await run(PROBE, probeFixture(3), { mode, wait: steps(probeFixture(3, { 1: { assignees: ["fake-user", `${MARK}x`], age: 1 } }), undefined) });
      expect(r.out + r.err, mode).not.toContain(MARK);
      expect(r.out + r.err, mode).not.toMatch(/fake-user/i);
    }
    const eof = await run(PROBE, probeFixture(3));
    expect(eof.out + eof.err).not.toContain(MARK);
  });
});

/** 053 AC-3/4/6: 6 issue trên board; A=I0 có 3 con (I1, I2, X1 ngoài board khác repo), B=I3 có I0 (lồng) và một con không đọc được, cha X2 ngoài board có I4; I5 theo dõi I1 và X2. */
function subFixture(ownerType: "org" | "user" = "org", patch: { subIssues?: Record<string, string[]>; ages?: Record<number, number> } = {}): GitHubFixture {
  const repo = `${MARK}acme/web`;
  const bodies: Record<number, string> = {
    0: "- [ ] #2\n- [x] #3\n- [ ] #99",
    5: `- [ ] ${MARK}acme/other#9\n- [ ] https://${HOST}/${MARK}acme/web/issues/5`,
  };
  const items: FixtureItem[] = Array.from({ length: 6 }, (_, i) => ({
    kind: "issue",
    issue: issue(`${MARK}I${i}`, { number: i + 1, repo, title: `${MARK}タイトル`, body: bodies[i] ?? `${MARK}本文`, assignees: [], updatedAt: day(patch.ages?.[i] ?? 10) }),
    state: i === 2 ? "CLOSED" : "OPEN",
  }));
  return {
    project: { owner: `${MARK}acme`, ownerType, number: 3 },
    statusField: null,
    items,
    extraIssues: [issue(`${MARK}X1`, { number: 9, repo: `${MARK}acme/other`, body: "" }), issue(`${MARK}X2`, { number: 10, repo, body: "" })],
    subIssues: patch.subIssues ?? { [`${MARK}I0`]: [`${MARK}I1`, `${MARK}I2`, `${MARK}X1`], [`${MARK}I3`]: [`${MARK}I0`, `${MARK}Zgone`], [`${MARK}X2`]: [`${MARK}I4`] },
    trackedIssues: { [`${MARK}I5`]: [`${MARK}I1`, `${MARK}X2`] },
  };
}

const ORG_URL = `https://${HOST}/orgs/${MARK}acme/projects/3/views/1?filterQuery=x`;
const USER_URL = `https://${HOST}/users/${MARK}me/projects/3`;
const SUB = ["--sub-issues", ORG_URL];
const ops = (calls: Fake["calls"]) => calls().map((c) => c.operationName);
const queries = (calls: Fake["calls"], op: string) => calls().filter((c) => c.operationName === op).map((c) => JSON.parse(c.stdin).query as string);
const NATIVE_LINE = "github-check SUBISSUES NATIVE OK issues=6 parents=2 children=5 listed=5 childOnBoard=3 childOffBoard=1 childNoAccess=1 childOtherRepo=1 withParent=4 parentOffBoard=1 nested=1 maxChildren=3 truncated=0 summaryMismatch=0 errPages=0";
const TRACKED_LINE = "github-check SUBISSUES TRACKED OK issues=6 parents=1 refs=2 listed=2 refOnBoard=1 refOffBoard=1 refNoAccess=0 refOtherRepo=0 trackedIn=1 maxRefs=2 truncated=0 errPages=0";
const TASKLIST_RE = /^github-check SUBISSUES TASKLIST OK issues=6 parents=2 refs=5 refOnBoard=3 refOffBoard=2 refOtherRepo=1 viaHash=3 viaRepoHash=1 viaUrl=1 checked=1 maxRefs=3 tasklistBlocks=0 alsoNative=(2|-) bodyMs=\d+ pages=1$/;

describe("github-check --sub-issues (053)", () => {
  it("AC-1: không cờ mới -> không gọi SubIssueSchema/SubIssueScan", async () => {
    const r = await run(REL, subFixture());
    expect(r.code).toBe(0);
    expect(ops(r.calls).filter((o) => o.startsWith("SubIssue"))).toEqual([]);
  });

  it("AC-2..AC-7: năm dòng SCHEMA, NATIVE, TRACKED, TASKLIST, COST; COST xen kẽ query của poller / SubIssueScan; exit 0", async () => {
    const r = await run([...SUB, "--repeat", "2"], subFixture());
    expect(r.code, r.out).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("github-check SUBISSUES SCHEMA subIssues=yes parent=yes subIssuesSummary=yes trackedIssues=deprecated trackedInIssues=deprecated addSubIssue=yes");
    expect(lines[1]).toBe(NATIVE_LINE);
    expect(lines[2]).toBe(TRACKED_LINE);
    expect(lines[3]).toMatch(TASKLIST_RE);
    expect(lines[3]).toContain(" alsoNative=2 ");
    expect(lines[4]).toMatch(/^github-check SUBISSUES COST OK rel=native runs=2 scanMs=\d+ scanMsRel=\d+ ratio=(\d+\.\d{2}|-) pages=1 pagesRel=1$/);
    expect(r.err).toBe("");
    expect(ops(r.calls)).toEqual(["SubIssueSchema", "SubIssueScan", "SubIssueScan", "SubIssueScan", "ScanProject", "SubIssueScan", "ScanProject", "SubIssueScan"]);
    expect(JSON.parse(r.calls()[0]!.stdin).query).toContain("fields(includeDeprecated: true)");
    const scans = queries(r.calls, "SubIssueScan");
    expect(scans[0]).toMatch(/ parent \{ .* subIssues\(first: 50\) .* subIssuesSummary \{/);
    expect(scans[0]).not.toMatch(/trackedIssues|\bbody\b/);
    expect(scans[1]).toMatch(/ trackedIssues\(first: 50\) .* trackedInIssues\(first: 1\)/);
    expect(scans[1]).not.toMatch(/subIssues|\bbody\b/);
    expect(scans[2]).toMatch(/assignees\(first: 20\) \{ totalCount nodes \{ login \} \} body \} \}/);
    for (const q of [scans[3], scans[4]]) expect(q).toBe(scans[0]);
    // Quét của poller: đúng query scanProject(…, assignees true), gửi qua GhCliGateway.
    const fake2 = setupFakeGh(subFixture(), "ok", {}, { GH_HOST: HOST });
    await new GhCliGateway(fake2.config).scanProject({ owner: `${MARK}acme`, ownerType: "org", number: 3 }, { statusField: "Status", assignees: true, relations: false });
    expect(queries(r.calls, "ScanProject")).toEqual([queries(fake2.calls, "ScanProject")[0], queries(fake2.calls, "ScanProject")[0]]);
    const vars = r.calls().map((c) => JSON.parse(c.stdin).variables);
    for (const v of vars.slice(1)) expect(v).toEqual({ owner: `${MARK}acme`, number: 3, cursor: null, statusField: "Status", withStatus: true });
  });

  it("AC-4: tracked-missing -> TRACKED ERR:field_missing, không query nào có trackedIssues; COST vẫn rel=native", async () => {
    const r = await run(SUB, subFixture(), { mode: "tracked-missing" });
    expect(r.code).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines[0]).toContain(" trackedIssues=no trackedInIssues=no ");
    expect(lines[1]).toBe(NATIVE_LINE);
    expect(lines[2]).toBe("github-check SUBISSUES TRACKED ERR:field_missing");
    expect(lines[4]).toMatch(/^github-check SUBISSUES COST OK rel=native runs=3 /);
    for (const q of queries(r.calls, "SubIssueScan")) expect(q).not.toMatch(/tracked/);
  });

  it("AC-8: GHES thiếu field -> SCHEMA toàn no, NATIVE/TRACKED ERR:field_missing, TASKLIST OK (alsoNative=-), COST SKIP; không query field quan hệ; exit 0", async () => {
    const r = await run(SUB, subFixture(), { mode: "sub-issues-missing" });
    expect(r.code).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines).toEqual([
      "github-check SUBISSUES SCHEMA subIssues=no parent=no subIssuesSummary=no trackedIssues=no trackedInIssues=no addSubIssue=no",
      "github-check SUBISSUES NATIVE ERR:field_missing",
      "github-check SUBISSUES TRACKED ERR:field_missing",
      expect.stringMatching(TASKLIST_RE),
      "github-check SUBISSUES COST SKIP no_graph_source",
    ]);
    expect(lines[3]).toContain(" alsoNative=- ");
    expect(ops(r.calls)).toEqual(["SubIssueSchema", "SubIssueScan"]);
    for (const q of queries(r.calls, "SubIssueScan")) expect(q).not.toMatch(/subIssues|parent \{|trackedIssues/);
  });

  it("AC-9: auth -> một dòng FAIL, exit 1; sub-issues-disabled -> NATIVE FAIL, TRACKED/TASKLIST OK, COST rel=tracked, exit 1", async () => {
    const auth = await run(SUB, subFixture(), { mode: "auth" });
    expect(auth.code).toBe(1);
    expect(auth.out).toBe("github-check FAIL github:not_authenticated\n");
    const r = await run([...SUB, "--repeat", "1"], subFixture(), { mode: "sub-issues-disabled" });
    expect(r.code).toBe(1);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe("github-check SUBISSUES NATIVE FAIL github:process_failed");
    expect(lines[2]).toBe(TRACKED_LINE);
    expect(lines[3]).toMatch(TASKLIST_RE);
    expect(lines[3]).toContain(" alsoNative=- ");
    expect(lines[4]).toMatch(/^github-check SUBISSUES COST OK rel=tracked runs=1 /);
    const net = await run(SUB, subFixture(), { mode: "network" });
    expect(net.out).toBe("github-check FAIL github:network\n");
  });

  it.each([
    ["--owner", ["--owner", "x"]],
    ["--number", ["--number", "3"]],
    ["--owner-type", ["--owner-type", "user"]],
    ["--days", ["--days", "3"]],
    ["--max-details", ["--max-details", "3"]],
    ["--relevance", ["--relevance"]],
    ["--assign-probe", ["--assign-probe"]],
    ["--sub-issue-probe", ["--sub-issue-probe", USER_URL]],
  ])("AC-10 --sub-issues cùng %s -> FAIL usage, exit 2, không gọi gh", async (_n, extra) => {
    const r = await run([...SUB, ...extra], subFixture());
    expect(r.code).toBe(2);
    expect(r.out).toBe("github-check FAIL usage\n");
    for (const flag of ["--sub-issues", "--sub-issue-probe"]) expect(r.err).toContain(flag);
    expect(r.calls()).toHaveLength(0);
  });

  it.each([
    ["thiếu giá trị", ["--sub-issues"], "usage"],
    ["giá trị là cờ", ["--sub-issues", "--raw"], "usage"],
    ["--repeat với --sub-issue-probe", ["--sub-issue-probe", USER_URL, "--repeat", "2"], "usage"],
    ["URL repo", ["--sub-issues", `https://${HOST}/${MARK}acme/web/issues/1`], "project_url:not_project_url"],
    ["sai host", ["--sub-issues", `https://other.example.test/orgs/${MARK}acme/projects/3`], "project_url:wrong_host"],
    ["không phải URL", ["--sub-issues", `${MARK}acme`], "project_url:invalid_url"],
    ["probe trên org", ["--sub-issue-probe", ORG_URL], "probe_needs_user_project"],
  ])("AC-10 %s -> FAIL %s, exit 2, không gọi gh", async (_n, argv, code) => {
    const r = await run(argv, subFixture());
    expect(r.code).toBe(2);
    expect(r.out).toBe(`github-check FAIL ${code}\n`);
    expect(r.calls()).toHaveLength(0);
    expect(r.out + r.err).not.toContain(MARK);
  });

  it("AC-10: GH_HOST chưa đặt -> gh_host_unset", async () => {
    const r = await run(SUB, subFixture(), { env: {} });
    expect(r.out).toBe("github-check FAIL gh_host_unset\n");
  });

  it("AC-11: không rò ZZMARK (owner, repo, title, body, host) ở mọi chế độ", async () => {
    for (const mode of ["ok", "tracked-missing", "sub-issues-missing", "sub-issues-disabled", "auth", "scope", "network", "fail", "garbage", "bad-shape", "project-null"]) {
      const r = await run([...SUB, "--repeat", "1"], subFixture(), { mode });
      expect(r.out + r.err, mode).not.toContain(MARK);
      const p = await run(["--sub-issue-probe", USER_URL], subFixture("user"), { mode, wait: steps(undefined, undefined) });
      expect(p.out + p.err, mode).not.toContain(MARK);
    }
  });
});

describe("github-check --sub-issue-probe (053)", () => {
  const I = (n: number) => `${MARK}I${n}`;
  const none = { subIssues: {} };

  it("AC-12: thêm rồi bỏ sub-issue đẩy mốc cha và con -> ba dòng SUBPROBE, hướng dẫn ở stderr, 1 SubIssueSchema + 3 SubIssueScan, exit 0", async () => {
    const r = await run(["--sub-issue-probe", USER_URL], subFixture("user", none), {
      wait: steps(subFixture("user", { subIssues: { [I(0)]: [I(1)] }, ages: { 0: 1, 1: 1 } }), subFixture("user", { subIssues: {}, ages: { 0: 0, 1: 0 } })),
    });
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")).toEqual([
      "github-check SUBPROBE step=add issues=6 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=1 childNotBumped=0 bumpedOther=0",
      "github-check SUBPROBE step=remove issues=6 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=1 childNotBumped=0 bumpedOther=0",
      "github-check SUBPROBE RESULT add=bumped remove=bumped childAdd=bumped childRemove=bumped",
    ]);
    const errLines = r.err.trim().split("\n");
    expect(errLines).toHaveLength(2);
    expect(errLines[0]).toMatch(/^Bước 1\/2: /);
    expect(errLines[1]).toMatch(/^Bước 2\/2: /);
    expect(ops(r.calls)).toEqual(["SubIssueSchema", "SubIssueScan", "SubIssueScan", "SubIssueScan"]);
    for (const q of queries(r.calls, "SubIssueScan")) {
      expect(q).toMatch(/ parent \{ .* subIssues\(first: 50\)/);
      expect(q).toMatch(/user\(login: \$owner\)/);
    }
    expect(r.waits()).toBe(2);
  });

  it("AC-13: quan hệ đổi mà mốc giữ + thay đổi xen vào -> not_bumped; bước 2 không đổi -> no_change", async () => {
    const r = await run(["--sub-issue-probe", USER_URL], subFixture("user", none), { wait: steps(subFixture("user", { subIssues: { [I(0)]: [I(1)] }, ages: { 4: 1 } }), undefined) });
    expect(r.code).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines[0]).toBe("github-check SUBPROBE step=add issues=6 parentChanged=1 bumped=0 notBumped=1 childChanged=1 childBumped=0 childNotBumped=1 bumpedOther=1");
    expect(lines[2]).toBe("github-check SUBPROBE RESULT add=not_bumped remove=no_change childAdd=not_bumped childRemove=no_change");
  });

  it("AC-13: GHES thiếu field -> SKIP, exit 0, không chờ Enter; hết stdin -> no_input, exit 2; lỗi gh -> FAIL", async () => {
    const skip = await run(["--sub-issue-probe", USER_URL], subFixture("user"), { mode: "sub-issues-missing", wait: steps(undefined, undefined) });
    expect(skip.code).toBe(0);
    expect(skip.out).toBe("github-check SUBPROBE SKIP native=ERR:field_missing\n");
    expect(skip.waits()).toBe(0);
    expect(ops(skip.calls)).toEqual(["SubIssueSchema"]);
    const eof = await run(["--sub-issue-probe", USER_URL], subFixture("user"), { wait: steps(undefined) });
    expect(eof.code).toBe(2);
    const lines = eof.out.trim().split("\n");
    expect(lines[0]).toMatch(/^github-check SUBPROBE step=add /);
    expect(lines[1]).toBe("github-check SUBPROBE FAIL no_input");
    const none0 = await run(["--sub-issue-probe", USER_URL], subFixture("user"));
    expect(none0.out).toBe("github-check SUBPROBE FAIL no_input\n");
    for (const [mode, code] of [["auth", "github:not_authenticated"], ["sub-issues-disabled", "github:process_failed"]] as const) {
      const f = await run(["--sub-issue-probe", USER_URL], subFixture("user"), { mode, wait: steps(undefined, undefined) });
      expect(f.code, mode).toBe(1);
      expect(f.out, mode).toBe(`github-check FAIL ${code}\n`);
    }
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
  return { nodeId, updatedAt, state, repo: "r/r", number: 1, url: "u", title: "t", status: null, assignees: null, relations: null };
}

// ---- 135a: --labels ----

/** 135a: 6 issue: [A,B] mở · [A] mở · không label mở · [C] đóng · không label đóng · 21 label mở; I_0 có con I_1 (quan hệ 054a). */
function labelsFixture(): GitHubFixture {
  const L = (n: string) => `${MARK}${n}`;
  const spec: Array<[state: "OPEN" | "CLOSED", labels: string[]]> = [
    ["OPEN", [L("A"), L("B")]],
    ["OPEN", [L("A")]],
    ["OPEN", []],
    ["CLOSED", [L("C")]],
    ["CLOSED", []],
    ["OPEN", Array.from({ length: 21 }, (_, k) => L(`L${k}`))],
  ];
  const items: FixtureItem[] = spec.map(([state], i) => ({
    kind: "issue",
    issue: issue(`${MARK}I_${i}`, { number: i + 1, repo: `${MARK}acme/web`, title: `${MARK}タイトル`, body: `${MARK}本文`, assignees: [`${MARK}login`], updatedAt: day(i + 1) }),
    state,
  }));
  const labels = Object.fromEntries(spec.map(([, l], i) => [`${MARK}I_${i}`, l]));
  return { project: { owner: `${MARK}acme`, ownerType: "org", number: 3 }, statusField: null, items, labels, subIssues: { [`${MARK}I_0`]: [`${MARK}I_1`] } };
}

const scanBodies = (calls: Fake["calls"]) =>
  calls()
    .filter((c) => c.operationName === "ScanProject" || c.operationName === "LabelScan")
    .map((c) => ({ op: c.operationName, ...(JSON.parse(c.stdin) as { query: string; variables: Record<string, unknown> }) }));

describe("github-check --labels (135a)", () => {
  it("AC-1: không có --labels -> một dòng OK, không LabelScan, không query nào có labels(", async () => {
    const r = await run(REL, labelsFixture());
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")).toHaveLength(1);
    expect(r.calls().some((c) => c.operationName === "LabelScan")).toBe(false);
    for (const c of r.calls()) expect(JSON.parse(c.stdin).query).not.toContain("labels(");
  });

  it("AC-2: dòng LABELS với số đếm đúng; 1 ScanProject của dòng OK rồi xen kẽ poller / LabelScan; exit 0", async () => {
    const r = await run([...REL, "--labels", "--repeat", "2"], labelsFixture());
    expect(r.code).toBe(0);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^github-check OK host=GH_HOST items=6 issues=6 /);
    expect(lines[1]).toMatch(
      /^github-check LABELS OK runs=2 scanMs=\d+ scanMsLabels=\d+ ratio=(\d+\.\d{2}|-) pages=1 pagesLabels=1 issues=6 labeled=4 openLabeled=3 maxLabels=21 over20=1 distinctLabels=23$/,
    );
    expect(scanBodies(r.calls).map((b) => b.op)).toEqual(["ScanProject", "ScanProject", "LabelScan", "ScanProject", "LabelScan"]);
    expect(r.err).toBe("");
  });

  it("AC-3: lần đối chứng gửi đúng query của poller; LabelScan = query đó đổi tên + labels(first: 20) sau assignees, cùng biến", async () => {
    const r = await run([...REL, "--labels", "--repeat", "1"], labelsFixture());
    const [ok, poller, label] = scanBodies(r.calls);
    expect(ok!.query).not.toContain("assignees");
    expect(poller!.query).toContain(" assignees(first: 20) { totalCount nodes { login } }");
    expect(poller!.query).toContain(" subIssues(first: 50) { totalCount pageInfo");
    expect(poller!.query).not.toContain("labels(");
    expect(label!.query).toBe(
      poller!.query
        .replace("query ScanProject(", "query LabelScan(")
        .replace(" assignees(first: 20) { totalCount nodes { login } }", " assignees(first: 20) { totalCount nodes { login } } labels(first: 20) { totalCount nodes { name } }"),
    );
    expect(label!.variables).toEqual(poller!.variables);
    expect(label!.query).not.toContain(MARK);
  });

  it("AC-4: labels-unsupported -> OK rồi LABELS FAIL, exit 1; auth -> chỉ FAIL github:not_authenticated", async () => {
    const r = await run([...REL, "--labels", "--repeat", "1"], labelsFixture(), { mode: "labels-unsupported" });
    expect(r.code).toBe(1);
    const lines = r.out.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^github-check OK /);
    expect(lines[1]).toBe("github-check LABELS FAIL github:process_failed");
    const auth = await run([...REL, "--labels"], labelsFixture(), { mode: "auth" });
    expect(auth.code).toBe(1);
    expect(auth.out).toBe("github-check FAIL github:not_authenticated\n");
  });

  it.each([
    ["--labels --relevance", ["--labels", "--relevance"]],
    ["--labels --assign-probe", ["--owner-type", "user", "--labels", "--assign-probe"]],
    ["--labels --repeat 0", ["--labels", "--repeat", "0"]],
    ["--labels --repeat 6", ["--labels", "--repeat", "6"]],
  ])("AC-5 %s -> FAIL usage, cách dùng có --labels, exit 2, không gọi gh", async (_n, extra) => {
    const r = await run([...REL, ...extra], labelsFixture());
    expect(r.code).toBe(2);
    expect(r.out).toBe("github-check FAIL usage\n");
    expect(r.err).toContain("--labels");
    expect(r.calls()).toHaveLength(0);
  });

  it("AC-5: --labels đi cùng --sub-issues -> FAIL usage, exit 2", async () => {
    const r = await run(["--sub-issues", `https://${HOST}/orgs/${MARK}acme/projects/3`, "--labels"], labelsFixture());
    expect(r.code).toBe(2);
    expect(r.out).toBe("github-check FAIL usage\n");
    expect(r.calls()).toHaveLength(0);
  });

  it("AC-6: không rò tên label, owner, repo, title (ZZMARK) ở mọi chế độ", async () => {
    for (const mode of ["ok", "labels-unsupported", "auth", "scope", "network", "fail", "garbage", "bad-shape", "project-null"]) {
      const r = await run([...REL, "--labels", "--repeat", "1"], labelsFixture(), { mode });
      expect(r.out + r.err, mode).not.toContain(MARK);
    }
  });

  it("countLabels + formatLabelsLine (thuần)", () => {
    const l = (...names: string[]) => ({ names, total: names.length });
    const scan = {
      issues: [stamp("A"), stamp("B"), stamp("C", "t1", "CLOSED"), stamp("D")],
      labels: new Map([["A", l("x", "y")], ["B", l("x")], ["C", l("z")], ["D", { names: ["x"], total: 25 }]]),
    };
    const c = countLabels(scan);
    expect(c).toEqual({ issues: 4, labeled: 4, openLabeled: 3, maxLabels: 25, over20: 1, distinctLabels: 3 });
    expect(countLabels({ issues: [stamp("E")], labels: new Map() })).toEqual({ issues: 1, labeled: 0, openLabeled: 0, maxLabels: 0, over20: 0, distinctLabels: 0 });
    expect(formatLabelsLine({ runs: 3, scanMs: 2000, scanMsLabels: 2300, pages: 3, pagesLabels: 3, ...c })).toBe(
      "github-check LABELS OK runs=3 scanMs=2000 scanMsLabels=2300 ratio=1.15 pages=3 pagesLabels=3 issues=4 labeled=4 openLabeled=3 maxLabels=25 over20=1 distinctLabels=3",
    );
    expect(formatLabelsLine({ runs: 1, scanMs: 0, scanMsLabels: 5, pages: 1, pagesLabels: 1, ...c })).toContain(" ratio=- ");
  });
});
