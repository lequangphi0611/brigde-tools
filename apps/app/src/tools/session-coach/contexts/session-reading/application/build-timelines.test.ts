import { describe, expect, it } from "vitest";
import { FakeSessionFiles } from "../../../test-harness/fake-session-files.ts";
import type { SessionTimeline, TimeTotals } from "../../../shared/timeline/session-timeline.ts";
import { parseSessionSource } from "../domain/session-source.ts";
import { SECRET_SAMPLES } from "../domain/testing/secret-samples.ts";
import { START, SessionLog } from "../domain/testing/session-log.ts";
import { toolResult, toolUse } from "../domain/testing/transcript-samples.ts";
import { BuildTimelines, type BuildOptions, type BuiltTimelines } from "./build-timelines.ts";
import { ReadSessionSource } from "./read-session-source.ts";

const M = 60_000;
const S = (n: number): string => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
interface File {
  readonly log: SessionLog;
  readonly project?: string;
  /** Id của agent: file nằm trong thư mục của session. */
  readonly agent?: string;
}
async function build(files: readonly File[], o: Partial<BuildOptions> = {}): Promise<BuiltTimelines> {
  const fs = new FakeSessionFiles();
  fs.chunkBytes = 65_536;
  for (const { log, project = "-w-app", agent } of files) fs.file(`/r/projects/${project}/${log.session}${agent === undefined ? "" : `/subagents/agent-${agent}`}.jsonl`, log.text());
  const source = parseSessionSource("/r/projects", "linux");
  if (!source.ok) throw new Error(source.reason);
  return new BuildTimelines(new ReadSessionSource(fs, () => 0)).run(source.source, { sinceMs: 0, deadline: 60_000, signal: new AbortController().signal, today: START + 100 * 24 * 60 * M, ...o });
}
const only = (b: BuiltTimelines): SessionTimeline => {
  expect(b.timelines).toHaveLength(1);
  return b.timelines[0] as SessionTimeline;
};
const minutes = (t: SessionTimeline["totals"]): Record<string, number> => Object.fromEntries(Object.entries(t).filter(([, v]) => v > 0).map(([k, v]) => [k, Math.round(v / (M / 10)) / 10]));

/** Một task trọn vẹn: đọc 5 phút, sửa, test đỏ hai lần rồi xanh, tạo PR, sau PR nói thêm. */
const fullTask = (session: string, at = 0): SessionLog =>
  new SessionLog(session, at)
    .user()
    .claude(5)
    .edit()
    .claude(3)
    .red("pnpm test", 4)
    .claude(1)
    .edit()
    .red("pnpm test", 4)
    .edit()
    .bash("pnpm test", 4, "Tests  9 passed (9)")
    .bash("git push && gh pr create --fill", 1, "https://github.com/acme/shop/pull/7")
    .claude(1)
    .user("cảm ơn", 2)
    .claude(1);

describe("một session từ nhận task tới PR (211)", () => {
  it("AC-1, AC-4, AC-6: chia thời gian, chặng, vòng đỏ", async () => {
    const b = await build([{ log: fullTask(S(1)) }]);
    const t = only(b);
    expect(b.source.status).toBe("ok");
    expect(minutes(t.totals)).toEqual({ claude: 11, command: 13, user: 2 });
    expect(t.commands.map((c) => [c.label, c.outcome, (c.ms ?? 0) / M])).toEqual([
      ["pnpm test", "failed", 4],
      ["pnpm test", "failed", 4],
      ["pnpm test", "passed", 4],
      ["git push + gh pr create", "passed", 1],
    ]);
    expect(t.loops).toEqual([{ label: "pnpm test", start: expect.any(Number), end: expect.any(Number), ms: expect.any(Number), reds: 2, ownReds: 2, inAgent: false, closed: true, withoutEdit: 0 }]);
    expect(Math.round((t.loops[0]?.ms ?? 0) / M)).toBe(13);
    expect(t.pullRequests).toEqual([{ code: expect.any(String), from: expect.any(Number), at: expect.any(Number), evidence: "created" }]);
    expect(b.items).toHaveLength(1);
    const item = b.items[0];
    expect(item).toMatchObject({ joinedBy: "branch", pullRequest: "created", phasesMissing: null });
    expect(item?.phases.map((p) => [p.phase, minutes(p.totals)])).toEqual([
      ["understand", { claude: 5 }],
      ["change", { claude: 3 }],
      ["check", { claude: 1, command: 13 }],
      ["after_pr", { claude: 2, user: 2 }],
    ]);
    expect(Math.round((item?.toPullRequestMs ?? 0) / M)).toBe(22);
  });

  it("AC-3: đuôi `| tail` che mã thoát mà output không nói gì thì chưa rõ, không thành vòng đỏ hay xanh", async () => {
    const t = only(await build([{ log: new SessionLog(S(1)).user().edit().bash("pnpm test | tail -1", 2, "xong").red("pnpm test", 2).bash("pnpm test | tail -1", 2, "xong").claude() }]));
    expect(t.commands.map((c) => c.outcome)).toEqual(["unknown", "failed", "unknown"]);
    expect(t.loops).toMatchObject([{ reds: 1, closed: false }]);
  });

  it("AC-6: chạy lại mà không sửa gì; chạy một phần xanh không đóng vòng của cả bộ; lệnh ghép xanh thì đóng", async () => {
    const log = new SessionLog(S(1)).user().edit().red("pnpm test", 1).red("pnpm test", 1).edit().bash("pnpm test a.test.ts", 1, "1 passed").bash("pnpm lint && pnpm test", 1).claude();
    expect(only(await build([{ log }])).loops).toMatchObject([{ label: "pnpm test", reds: 2, withoutEdit: 1, closed: true }]);
    const part = new SessionLog(S(1)).user().red("pnpm test a.test.ts", 1).edit().bash("pnpm test a.test.ts", 1, "1 passed").claude();
    expect(only(await build([{ log: part }])).loops).toMatchObject([{ reds: 1, closed: true }]);
  });

  it("AC-3: hook chạy hộ xanh không phải lệnh bị chặn; lệnh tạo PR do hook chạy vẫn nhận ra", async () => {
    const hook = (text: string): string => `PreToolUse:Bash hook error: [node x.mjs]: ${text}`;
    const log = new SessionLog(S(1)).user().edit().bash("make verify", 12, hook("[đã chạy hộ] đạt"), { error: true }).bash("gh pr create", 1, hook("[đã chạy hộ] đạt\nhttps://github.com/acme/shop/pull/7"), { error: true }).claude();
    const b = await build([{ log }], { hookRules: [{ marker: "[đã chạy hộ]", passed: ["đạt"], failed: ["hỏng"] }] });
    expect(only(b).commands.map((c) => [c.label, c.outcome, c.byHook, c.overLimit])).toEqual([
      ["make verify", "passed", true, false],
      ["gh pr create", "passed", true, false],
    ]);
    expect(only(b).pullRequests).toMatchObject([{ evidence: "created" }]);
    expect(b.local.hookSuggestions).toEqual([]);
  });

  it("AC-9: chưa khai câu đánh dấu thì gợi ý từ câu đã thấy", async () => {
    const log = new SessionLog(S(1)).user();
    for (let i = 0; i < 4; i++) log.bash("make verify", 1, `PreToolUse:Bash hook error: [x]: [đã chạy hộ] ${i === 0 ? "hỏng" : "đạt"}`, { error: true });
    const b = await build([{ log: log.claude() }]);
    expect(only(b).commands.every((c) => c.outcome === "unknown")).toBe(true);
    expect(b.local.hookSuggestions).toEqual([{ rule: { marker: "[đã chạy hộ]", passed: ["đạt"], failed: ["hỏng"] }, passed: 3, failed: 1, unclear: 0 }]);
  });
});

describe("agent và việc chạy nền (211 AC-5)", () => {
  const agentLog = (session: string, at: number): SessionLog => new SessionLog(session, at, { isSidechain: true }).user("giao việc").claude(1).bash("pnpm test", 5, "Tests  3 passed (3)").claude(1);

  it("agent phải chờ: thời gian lấy theo file riêng, lệnh của agent gắn với nó, lời giao việc không phải prompt", async () => {
    const main = new SessionLog(S(1)).user().claude(1).call("Agent", { subagent_type: "Explore", prompt: "x" }, 8, { extra: { toolUseResult: { status: "completed", agentId: "a1" } } }).claude(1);
    const t = only(await build([{ log: main }, { log: agentLog(S(1), 1), agent: "a1" }]));
    expect(minutes(t.totals)).toEqual({ claude: 2, agent: 8 });
    expect(t.agents).toEqual([{ start: M, label: "Explore", inAgent: false, background: false, outcome: "passed", ms: 7 * M, totals: expect.objectContaining({ command: 5 * M, claude: 2 * M }) }]);
    expect(t.commands).toMatchObject([{ label: "pnpm test", inAgent: true, agent: 0 }]);
    expect(t.prompts).toHaveLength(1);
    expect(t.unlinkedAgents).toBe(0);
  });

  it("agent chạy nền: lời gọi trả về ngay nhưng thời gian là của file agent; lúc chờ nó là chờ agent", async () => {
    const main = new SessionLog(S(1)).user().claude(1).call("Agent", { subagent_type: "rieng-cua-toi", run_in_background: true }, 0.1, { extra: { toolUseResult: { status: "async_launched", agentId: "a1" } } }).claude(0.4).finished("a1", 7).claude(1);
    const t = only(await build([{ log: main }, { log: agentLog(S(1), 1), agent: "a1" }]));
    expect(t.agents).toMatchObject([{ background: true, ms: 7 * M, outcome: "unknown", label: expect.stringMatching(/^agent#[0-9a-f]{8}$/) }]);
    expect(minutes(t.totals)).toEqual({ claude: 2.4, agent: 7.1 });
  });

  it("không nối được file thì không có thời gian, đếm ở unlinkedAgents", async () => {
    const main = new SessionLog(S(1)).user().call("Agent", {}, 8).claude(1);
    const t = only(await build([{ log: main }, { log: agentLog(S(1), 1), agent: "zz" }]));
    expect(t).toMatchObject({ unlinkedAgents: 1, agents: [{ ms: null, totals: null, label: "general-purpose" }] });
    expect(t.commands).toMatchObject([{ inAgent: true, agent: null }]);
  });

  it("lệnh chạy nền: không có thời gian chạy; lúc Claude dừng chờ nó là chờ lệnh", async () => {
    const log = new SessionLog(S(1)).user().claude(1).bash("make verify", 0.1, "Command running in background with ID: b1", { input: { run_in_background: true }, extra: { toolUseResult: { backgroundTaskId: "b1" } } }).claude(0.4).finished("b1", 20).claude(1);
    const t = only(await build([{ log }]));
    expect(t.commands).toMatchObject([{ label: "make verify", ms: null, background: true, outcome: "unknown", overLimit: false }]);
    expect(t.segments.filter((s) => s.kind === "command").map((s) => [s.label, Math.round(s.ms / M)])).toEqual([
      ["make verify", 0],
      ["make verify", 20],
    ]);
    expect(t.totals.unknown).toBe(0);
  });

  it("quá giờ rồi bị chuyển sang nền: vẫn là chờ lệnh trong lúc gọi, nhưng không coi là đã chạy xong", async () => {
    const log = new SessionLog(S(1)).user().bash("make verify", 2, "Command did not complete within its 120s timeout and was moved to the background (ID: b2)").claude();
    const t = only(await build([{ log }]));
    expect(t.commands).toMatchObject([{ background: true, ms: null, outcome: "unknown" }]);
    expect(minutes(t.totals)).toEqual({ command: 2, claude: 1 });
  });

  it("tool đứng chờ một việc nền tính cho chính việc đó", async () => {
    const log = new SessionLog(S(1)).user().bash("make verify", 0.1, "x", { extra: { toolUseResult: { backgroundTaskId: "b1" } } }).call("TaskOutput", { task_id: "b1" }, 9).claude();
    const t = only(await build([{ log }]));
    expect(minutes(t.totals)).toEqual({ command: 9.1, claude: 1 });
    expect(t.segments[0]).toMatchObject({ kind: "command", label: "make verify" });
  });
});

describe("nối session với PR (211 AC-4)", () => {
  it("một task qua hai session cùng nhánh: cộng thời gian làm, không tính khoảng giữa hai session", async () => {
    const a = new SessionLog(S(1)).user().claude(10).edit().claude(5);
    const c = new SessionLog(S(2), 600).user().claude(5).bash("pnpm test", 5).bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").claude(1);
    const b = await build([{ log: a }, { log: c }]);
    expect(b.items).toHaveLength(1);
    expect(b.items[0]).toMatchObject({ joinedBy: "branch", parts: [{ session: S(1) }, { session: S(2) }] });
    expect(b.items[0]?.phases.map((p) => [p.phase, minutes(p.totals)])).toEqual([
      ["understand", { claude: 10 }],
      ["change", { claude: 10 }],
      ["check", { command: 6 }],
      ["after_pr", { claude: 1 }],
    ]);
  });

  it("một session hai task: chia theo nhánh; lúc nhận task ở main thuộc nhánh kế, dọn dẹp trước đó thuộc nhánh cũ", async () => {
    const log = new SessionLog(S(1));
    log.branch = "main";
    log.user().claude(4);
    log.branch = "feat/a";
    log.edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").claude(1);
    log.branch = "main";
    log.claude(2).user("task kế", 3).claude(6);
    log.branch = "feat/b";
    log.edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/8").claude(1);
    const b = await build([{ log }]);
    const items = [...b.items].sort((x, y) => (x.parts[0]?.from ?? 0) - (y.parts[0]?.from ?? 0));
    expect(items.map((i) => i.phases.map((p) => [p.phase, minutes(p.totals)]))).toEqual([
      [["understand", { claude: 4 }], ["change", { command: 1 }], ["after_pr", { claude: 3, user: 3 }]],
      [["understand", { claude: 6 }], ["change", { command: 1 }], ["after_pr", { claude: 1 }]],
    ]);
  });

  it("chỉ có dòng gắn PR: evidence là linked; không có giờ thì không chia chặng", async () => {
    const linked = await build([{ log: new SessionLog(S(1)).user().claude(2).edit().claude(3).pullRequestLink(9).claude(1) }]);
    expect(linked.items[0]).toMatchObject({ pullRequest: "linked", phasesMissing: null });
    const noTime = await build([{ log: new SessionLog(S(1)).user().claude(2).edit().claude(3).pullRequestLink(9, { timestamp: undefined }).claude(1) }]);
    expect(noTime.items[0]).toMatchObject({ pullRequest: "linked", phases: [], phasesMissing: "pull_request_time_unknown", toPullRequestMs: null });
  });

  it("thấy cả lệnh tạo lẫn dòng gắn: một PR, theo lúc tạo; chạy lại báo đã có thì không phải PR mới", async () => {
    const log = new SessionLog(S(1)).user().edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").wait(1).pullRequestLink(7).bash("gh pr create", 1, "Exit code 1\na pull request for branch already exists: https://github.com/acme/shop/pull/7", { error: true }).claude();
    expect(only(await build([{ log }])).pullRequests).toMatchObject([{ evidence: "created" }]);
  });

  it("PR có từ trước khi sửa: không bịa ra thời gian tới PR", async () => {
    const b = await build([{ log: new SessionLog(S(1)).pullRequestLink(7).user().claude(5).edit().claude(5) }]);
    expect(b.items[0]).toMatchObject({ toPullRequestMs: null, pullRequest: "linked" });
    expect(b.items[0]?.phases.map((p) => p.phase)).toEqual(["after_pr"]);
  });

  it("không thấy PR: vẫn chia tới chỗ kiểm; không sửa gì thì nói rõ là không chia được", async () => {
    const b = await build([{ log: new SessionLog(S(1)).user().claude(2).edit().claude(1).bash("pnpm test", 2).claude(1) }, { log: Object.assign(new SessionLog(S(2)), { branch: null }).user().claude(9) }]);
    const bySession = (s: string) => b.items.find((i) => i.parts[0]?.session === s);
    expect(bySession(S(1))).toMatchObject({ pullRequest: null, toPullRequestMs: null });
    expect(bySession(S(1))?.phases.map((p) => p.phase)).toEqual(["understand", "change", "check"]);
    expect(bySession(S(2))).toMatchObject({ joinedBy: "session", phases: [], phasesMissing: "no_edit" });
  });

  it("nối nhờ cùng PR khi một bên không biết nhánh; hai nhánh khác tên cùng gắn một PR thì không nối", async () => {
    const a = new SessionLog(S(1)).user().edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").claude();
    const detached = Object.assign(new SessionLog(S(2), 90), { branch: null }).user().pullRequestLink(7).claude(4);
    const joined = await build([{ log: a }, { log: detached, project: "-w-khac" }]);
    expect(joined.items).toMatchObject([{ joinedBy: "pull_request", parts: [{ session: S(1) }, { session: S(2) }] }]);
    const other = Object.assign(new SessionLog(S(3), 90), { branch: "review/x" }).user().pullRequestLink(7).claude(4);
    expect((await build([{ log: a }, { log: other }])).items).toHaveLength(2);
  });

  it("cùng tên nhánh ở hai dự án là hai việc; worktree của Claude Code vẫn là dự án gốc", async () => {
    const mk = (n: number): SessionLog => new SessionLog(S(n), n * 100).user().claude(2);
    expect((await build([{ log: mk(1) }, { log: mk(2), project: "-w-khac" }])).items).toHaveLength(2);
    expect((await build([{ log: mk(1) }, { log: mk(2), project: "-w-app--claude-worktrees-x1" }])).items).toHaveLength(1);
  });
});

describe("không nói sai mà tự tin (vòng review 1)", () => {
  const hours = 60;

  it("AC-2: việc nền chờ quá 30 phút là chưa rõ; server bị dừng không phải Claude chờ lệnh", async () => {
    const bg = (command: string, minutes: number): SessionLog =>
      new SessionLog(S(1)).user().claude(6).bash(command, 0.1, "x", { extra: { toolUseResult: { backgroundTaskId: "b1" } } }).claude(1).finished("b1", minutes).claude(1);
    const night = await build([{ log: bg("make verify", 10 * hours) }]);
    expect(minutes(only(night).totals)).toMatchObject({ unknown: 600 });
    expect(only(night).segments.find((s) => s.kind === "unknown")).toMatchObject({ why: "background", label: "make verify" });
    expect(night.candidates).toEqual([]);
    expect(minutes(only(await build([{ log: bg("pnpm dev", 25) }])).totals)).toMatchObject({ unknown: 25 });
  });

  it("AC-2: chờ TaskOutput, web, MCP, agent không nối được file cũng có hạn", async () => {
    const wait = new SessionLog(S(1)).user().bash("make verify", 0.1, "x", { extra: { toolUseResult: { backgroundTaskId: "b1" } } }).call("TaskOutput", { task_id: "b1" }, 600).claude(1);
    expect(minutes(only(await build([{ log: wait }])).totals)).toMatchObject({ command: 10.1, unknown: 590 });
    const web = new SessionLog(S(1)).user().call("mcp__x__y", {}, 25).claude(1);
    expect(minutes(only(await build([{ log: web }])).totals)).toEqual({ tool: 10, unknown: 15, claude: 1 });
    const agent = new SessionLog(S(1)).user().call("Agent", {}, 490).claude(1);
    expect(minutes(only(await build([{ log: agent }])).totals)).toEqual({ agent: 30, unknown: 460, claude: 1 });
  });

  it("AC-5: máy ngủ lúc agent chạy: chỉ tính lúc agent có hoạt động", async () => {
    const main = new SessionLog(S(1)).user().claude(1).call("Agent", {}, 490, { extra: { toolUseResult: { agentId: "a1" } } }).claude(1);
    const sub = new SessionLog(S(1), 1).user().claude(2).claude(480).claude(8);
    const t = only(await build([{ log: main }, { log: sub, agent: "a1" }]));
    expect(t.agents[0]?.ms).toBe(10 * M);
    expect(t.totals.agent).toBeLessThan(14 * M);
    expect(t.segments.find((s) => s.why === "agent_silent")?.ms).toBeGreaterThan(470 * M);
  });

  it("AC-2: lời gọi mất kết quả rồi Claude hay user đi tiếp vẫn là chưa rõ", async () => {
    const lost = (then: (l: SessionLog) => SessionLog): SessionLog => then(new SessionLog(S(1)).user().claude(1).call("Bash", { command: "pnpm test" }, 0, null));
    for (const log of [lost((l) => l.claude(8)), lost((l) => l.user("sao rồi", 8))]) expect(minutes(only(await build([{ log }])).totals)).toMatchObject({ unknown: 8 });
  });

  it("AC-4: tạo PR hỏng mà mã thoát bị che, hay PR có sẵn, thì không phải vừa tạo", async () => {
    const attempt = (command: string, out: string): SessionLog => new SessionLog(S(1)).user().claude(5).edit().claude(2).bash(command, 0.1, out).claude(20);
    for (const [command, out] of [
      ["gh pr create --fill 2>&1 | tail -3", "pull request create failed: GraphQL: No commits between main and feat/a"],
      ["gh pr create --fill; echo xong", "aborted: you must first push the current branch\nxong"],
      ["gh pr view --json url -q .url || gh pr create --fill", "https://github.com/acme/shop/pull/3"],
      ["git push && gh pr create --fill || true", "remote: View pull request for feat/a: https://github.com/acme/shop/pull/3"],
      ["cd ../docs && gh pr create --fill", "https://github.com/acme/docs/pull/3"],
      ["gh pr create -R acme/docs --fill", "https://github.com/acme/docs/pull/3"],
    ] as const) {
      const b = await build([{ log: attempt(command, out) }]);
      expect([command, only(b).pullRequests, b.items[0]?.toPullRequestMs]).toEqual([command, [], null]);
    }
    const real = await build([{ log: attempt("gh pr list --json url | cat; gh pr create --fill", "[{\"url\":\"https://github.com/acme/shop/pull/3\"}]\nhttps://github.com/acme/shop/pull/9").pullRequestLink(9) }]);
    expect(only(real).pullRequests).toMatchObject([{ evidence: "created" }]);
  });

  it("AC-4: tên PR có chữ 'already exists' vẫn là PR mới", async () => {
    const log = new SessionLog(S(1)).user().edit().bash("gh pr create --fill", 1, "Creating pull request for feat/a: user already exists\nhttps://github.com/acme/shop/pull/9").claude(1);
    expect(only(await build([{ log }])).pullRequests).toHaveLength(1);
  });

  it("AC-4: chỉ thấy session gắn với PR thì không có số tới lúc tạo PR", async () => {
    const b = await build([{ log: new SessionLog(S(1)).user().claude(5).edit().bash("gh pr view 12", 0.1).pullRequestLink(12).claude(1) }]);
    expect(b.items[0]).toMatchObject({ pullRequest: "linked", toPullRequestMs: null });
  });

  it("AC-4: tạo PR rồi đổi nhánh trong cùng lệnh: PR thuộc nhánh cũ; dòng gắn PR ghi sau dòng cuối vẫn được tính", async () => {
    const log = new SessionLog(S(1)).user().claude(5).edit();
    log.call("Bash", { command: "gh pr create --fill && git checkout -b feat/b" }, 1, { text: "https://github.com/acme/shop/pull/7", extra: { gitBranch: "feat/b" } });
    log.branch = "feat/b";
    log.user("task kế").claude(4).edit().bash("gh pr create --fill", 1, "https://github.com/acme/shop/pull/8").claude(1);
    const items = (await build([{ log }])).items;
    expect(items.map((i) => Math.round((i.toPullRequestMs ?? 0) / M)).sort()).toEqual([5, 6]);
    const tail = await build([{ log: new SessionLog(S(1)).user().edit().claude(5).wait(0.01).pullRequestLink(7) }]);
    expect(tail.items[0]).toMatchObject({ pullRequest: "linked" });
  });

  it("AC-4: nối qua chuỗi ba session cùng gắn PR, không phụ thuộc thứ tự", async () => {
    const a = new SessionLog(S(1)).user().edit().pullRequestLink(7).claude(1);
    const b = Object.assign(new SessionLog(S(2), 60), { branch: null }).user().pullRequestLink(7).pullRequestLink(8).claude(1);
    const c = Object.assign(new SessionLog(S(3), 120), { branch: null }).user().pullRequestLink(8).claude(1);
    for (const order of [[a, b, c], [c, b, a], [b, c, a]]) expect((await build(order.map((log) => ({ log })))).items.map((i) => i.parts.length)).toEqual([3]);
  });

  it("AC-4: giao task kế khi còn ở nhánh cũ đã có PR thì phần ở main thuộc task kế; quay về main làm chuyện khác thì không thuộc việc cũ", async () => {
    const log = new SessionLog(S(1)).user().claude(2).edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").claude(1).user("task B", 1);
    log.branch = "main";
    log.claude(11).claude(10).claude(10);
    log.branch = "feat/b";
    log.edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/8").claude(1);
    const items = (await build([{ log }])).items;
    expect(items.map((i) => Math.round((i.toPullRequestMs ?? 0) / M)).sort((x, y) => x - y)).toEqual([3, 32]);
    const away = new SessionLog(S(1)).user().claude(2).edit().claude(1);
    away.branch = "main";
    away.claude(1).user("chuyện khác").claude(50);
    expect((await build([{ log: away }])).items[0]?.phases.map((p) => [p.phase, minutes(p.totals)])).toEqual([["understand", { claude: 2 }], ["change", { claude: 2 }]]);
  });

  it("AC-4: phần đầu session không được đọc thì nói rõ, không cho số", async () => {
    const log = new SessionLog(S(1)).user().claude(40).edit().bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").claude(1);
    const b = await build([{ log }], { sinceMs: START + 38 * M });
    expect(only(b).startCut).toBe(true);
    expect(b.items[0]).toMatchObject({ phasesMissing: "start_not_read", toPullRequestMs: null });
  });

  it("AC-4: phần lớn thời gian tới PR là chưa rõ thì không cho số", async () => {
    const log = new SessionLog(S(1)).user().claude(5).edit().bash("git push", 600).bash("gh pr create", 1, "https://github.com/acme/shop/pull/7").claude(1);
    expect((await build([{ log }])).items[0]).toMatchObject({ pullRequest: "created", toPullRequestMs: null });
  });

  it("AC-6: ba agent cùng chạy test không phải chạy lại ba lần; sửa và chạy cùng lượt là có sửa", async () => {
    const main = new SessionLog(S(1)).user().claude(9);
    const sub = (n: number): SessionLog => new SessionLog(S(1), n * 0.1).user().red("pnpm test", 2).claude(1);
    const parallel = await build([{ log: main }, ...[1, 2, 3].map((n) => ({ log: sub(n), agent: `a${n}` }))]);
    expect(only(parallel).loops.map((l) => [l.reds, l.withoutEdit])).toEqual([[1, 0], [1, 0], [1, 0]]);
    const log = new SessionLog(S(1)).user().red("pnpm test", 1);
    const at = (minutes: number): object => ({ sessionId: S(1), gitBranch: "feat/a", timestamp: new Date(START + minutes * M).toISOString() });
    log.lines.push(toolUse("e1", "Edit", { file_path: "/w/app/a.ts" }, at(2) as Record<string, unknown>), toolUse("b1", "Bash", { command: "pnpm test" }, at(2.001) as Record<string, unknown>));
    log.lines.push(toolResult("e1", "ok", false, at(2.01) as Record<string, unknown>), toolResult("b1", "Exit code 1\n1 failed", true, at(3) as Record<string, unknown>));
    expect(only(await build([{ log }])).loops).toMatchObject([{ reds: 2, withoutEdit: 0 }]);
  });

  it("AC-6: test ở hai gói là hai vòng; `cd` tới đúng chỗ đang đứng thì vẫn là một; sang nhánh khác thì vòng cũ đóng lại", async () => {
    const two = new SessionLog(S(1), 0, { cwd: "/w/app" }).user().red("cd a && pnpm test", 1).edit().bash("cd b && pnpm test", 1).claude(1);
    expect(only(await build([{ log: two }])).loops).toMatchObject([{ reds: 1, closed: false }]);
    const same = new SessionLog(S(1), 0, { cwd: "/w/app" }).user().red("pnpm test", 1).edit().bash("cd /w/app && pnpm test", 1).claude(1);
    expect(only(await build([{ log: same }])).loops).toMatchObject([{ reds: 1, closed: true }]);
    const next = new SessionLog(S(1)).user().red("pnpm test", 1);
    next.branch = "feat/b";
    next.user("task kế").red("pnpm test", 1).red("pnpm test", 1).bash("pnpm test", 1).claude(1);
    expect(only(await build([{ log: next }])).loops).toMatchObject([{ reds: 1, closed: false }, { reds: 2, closed: true }]);
  });

  it("AC-7: lần bị chặn, lần quá hạn giờ, lần chạy chồng không vào thời gian một lần chạy", async () => {
    const hook = "PreToolUse:Bash hook error: [x]: không được chạy lúc này";
    const log = new SessionLog(S(1)).user().bash("make verify", 0.02, hook, { error: true }).bash("make verify", 0.02, hook, { error: true }).bash("make verify", 9).bash("make verify", 300).claude(1);
    const b = await build([{ log }], { hookRules: [{ marker: "[chạy hộ]", passed: ["đạt"], failed: ["hỏng"] }] });
    expect(b.baseline.commands).toMatchObject([{ label: "make verify", runs: 4, blocked: 2, runMs: { n: 1, median: 9 * M } }]);
    const both = new SessionLog(S(1)).user();
    const at = (minutes: number): Record<string, unknown> => ({ sessionId: S(1), gitBranch: "feat/a", timestamp: new Date(START + minutes * M).toISOString() });
    both.lines.push(toolUse("l1", "Bash", { command: "pnpm lint" }, at(1)), toolUse("t1", "Bash", { command: "pnpm typecheck" }, at(1)), toolResult("l1", "", false, at(5)), toolResult("t1", "", false, at(6)));
    expect(only(await build([{ log: both }])).commands.map((c) => c.ms)).toEqual([4 * M, null]);
  });

  it("AC-8: lệnh đi cùng một lần sửa file chờ duyệt không phải là lệnh chậm", async () => {
    const log = new SessionLog(S(1)).user().claude(10);
    const at = (minutes: number): Record<string, unknown> => ({ sessionId: S(1), gitBranch: "feat/a", timestamp: new Date(START + minutes * M).toISOString() });
    log.lines.push(toolUse("e1", "Edit", { file_path: "/w/app/a.ts" }, at(10)), toolUse("g1", "Bash", { command: "git status" }, at(10)), toolResult("e1", "ok", false, at(17)), toolResult("g1", "ok", false, at(17.05)));
    const b = await build([{ log }]);
    expect(minutes(only(b).totals)).toMatchObject({ unknown: 7 });
    expect(b.candidates).toEqual([]);
  });

  it("AC-4: sửa ghi nhớ hay file nháp ngoài dự án chưa phải là bắt đầu sửa", async () => {
    const log = new SessionLog(S(1)).user().claude(1).edit("/home/x/.claude/projects/p/memory/a.md").edit("/tmp/nhap.py").claude(30).edit().claude(1);
    expect(minutes(((await build([{ log }])).items[0]?.phases[0] ?? { totals: { claude: 0, command: 0, agent: 0, tool: 0, user: 0, idle: 0, unknown: 0 } }).totals)).toEqual({ claude: 31 });
  });
});

describe("không nói sai mà tự tin (vòng review 2)", () => {
  const pr = (n: number, repo = "shop"): string => `https://github.com/acme/${repo}/pull/${n}`;
  const toPr = (b: BuiltTimelines): readonly (number | null)[] => b.items.map((i) => (i.toPullRequestMs === null ? null : Math.round(i.toPullRequestMs / M)));

  it("AC-4: PR có sẵn, PR của nhánh hay repo khác không phải PR vừa tạo của việc này", async () => {
    const exists = `a pull request for branch "feat/a" into branch "main" already exists:\n${pr(3)}`;
    for (const [command, out] of [
      ["git push && gh pr create --fill 2>&1 | tail -3", exists],
      ["gh pr create --fill || true", exists],
      ['cd "/w/docs" && gh pr create --fill', pr(3, "docs")],
      ["cd $DOCS && gh pr create --fill", pr(3, "docs")],
      ["gh pr create --head feat/z --fill", pr(3)],
    ] as const) {
      const log = new SessionLog(S(1), 0, { cwd: "/w/app" }).user().claude(5).edit().bash(command, 1, out).claude(1);
      expect([command, only(await build([{ log }])).pullRequests]).toEqual([command, []]);
    }
    const known = new SessionLog(S(1)).user().claude(5).edit().pullRequestLink(3).claude(9).bash("gh pr create --fill | cat", 1, pr(3)).claude(1);
    expect(only(await build([{ log: known }])).pullRequests).toMatchObject([{ evidence: "linked" }]);
    for (const command of ["gh pr create --head feat/a --fill", 'cd "$(git rev-parse --show-toplevel)" && gh pr create', "cd /w/app/web && gh pr create"]) {
      const log = new SessionLog(S(1), 0, { cwd: "/w/app" }).user().claude(5).edit().bash(command, 1, pr(9)).claude(1);
      expect([command, toPr(await build([{ log }]))]).toEqual([command, [6]]);
    }
    for (const command of ["cd /c/work/app && gh pr create", 'cd "c:\\work\\app" && gh pr create']) {
      const log = new SessionLog(S(1), 0, { cwd: "C:\\work\\app" }).user().claude(5).edit().bash(command, 1, pr(9)).claude(1);
      expect([command, toPr(await build([{ log }]))]).toEqual([command, [6]]);
    }
  });

  it("AC-4: tool MCP trả JSON nhắc PR khác thì lấy đúng trường địa chỉ; nhánh khác thì không tính", async () => {
    const run = (input: object, out: string): SessionLog => new SessionLog(S(1)).user().claude(5).edit().call("mcp__github__create_pull_request", { ...input }, 1, { text: out }).pullRequestLink(9).claude(1);
    const body = JSON.stringify({ body: `nối tiếp ${pr(3)}`, html_url: pr(9) });
    expect(only(await build([{ log: run({ head: "feat/a" }, body) }])).pullRequests).toMatchObject([{ evidence: "created" }]);
    expect(only(await build([{ log: run({ head: "feat/z" }, body) }])).pullRequests).toMatchObject([{ evidence: "linked" }]);
  });

  it("AC-4: agent ở worktree riêng tạo PR thì không phải PR của session chính; ở cùng nhánh thì phải", async () => {
    const agent = (branch: string, out: string): SessionLog => Object.assign(new SessionLog(S(1), 1), { branch }).user().claude(2).bash("gh pr create --fill", 1, out).claude(1);
    const main = (): SessionLog => new SessionLog(S(1)).user().claude(0.5).edit().call("Agent", {}, 5, { extra: { toolUseResult: { agentId: "a1" } } });
    const other = await build([{ log: main().claude(20).bash("gh pr create --fill", 1, pr(9)).claude(1) }, { log: agent("worktree-x", pr(8)), agent: "a1" }]);
    expect(only(other).pullRequests).toHaveLength(1);
    expect(toPr(other)).toEqual([27]);
    expect(toPr(await build([{ log: main().claude(1) }, { log: agent("feat/a", pr(9)), agent: "a1" }]))).toEqual([4]);
    const shared = Object.assign(main(), { branch: "main" }).bash("gh pr create", 1, pr(1)).bash("gh pr create", 1, pr(2)).claude(1);
    shared.lines.splice(0, shared.lines.length, ...shared.lines.map((l) => l.replaceAll('"feat/a"', '"main"')));
    expect((await build([{ log: shared }])).items).toMatchObject([{ joinedBy: "session", pullRequest: "created", toPullRequestMs: null }]);
  });

  it("AC-4: sang thẳng nhánh mới: tính từ câu giao việc nếu chỉ có một câu, còn mơ hồ thì nói không rõ", async () => {
    const first = (): SessionLog => new SessionLog(S(1)).user().claude(2).edit().bash("gh pr create", 1, pr(7)).claude(1);
    const next = (log: SessionLog): SessionLog => {
      log.claude(15);
      log.call("Bash", { command: "git checkout main && git pull && git checkout -b feat/b" }, 0.1, { extra: { gitBranch: "feat/b" } });
      log.branch = "feat/b";
      return log.edit().bash("gh pr create", 1, pr(8)).claude(1);
    };
    const later = (b: BuiltTimelines): object | undefined => b.items.find((i) => i.parts.some((p) => p.from > 0));
    expect(later(await build([{ log: next(first().user("task B", 1)) }]))).toMatchObject({ phasesMissing: null, toPullRequestMs: expect.closeTo(16.1 * M, -4) as number });
    expect(later(await build([{ log: next(first().user("cảm ơn", 1).claude(1).user("task B", 1)) }]))).toMatchObject({ phasesMissing: "start_unclear", toPullRequestMs: null, pullRequest: "created" });
    // Đứng ở nhánh cũ mà chưa làm gì: cả đoạn đầu là của việc mới.
    const fresh = await build([{ log: next(new SessionLog(S(1)).user("task B").claude(5)) }]);
    expect(fresh.items).toMatchObject([{ parts: [{ from: 0 }], phasesMissing: null }]);
    expect(toPr(fresh)).toEqual([21]);
    // Đã sửa ở nhánh cũ, chưa có PR: có thể việc ấy chỉ được đổi tên nhánh.
    const moved = await build([{ log: next(new SessionLog(S(1)).user().claude(5).edit().user("đưa sang nhánh mới", 1)) }]);
    expect(later(moved)).toMatchObject({ phasesMissing: "start_unclear" });
    const chat = await build([{ log: next(new SessionLog(S(1)).user("câu hỏi khác").claude(20).user("task B", 1)) }]);
    expect(later(chat)).toMatchObject({ phasesMissing: "start_unclear" });
    // "Làm A rồi B" trong một câu, sửa CI của A trước khi sang B: đoạn sửa đó là của A.
    const fixes = await build([{ log: next(first().claude(10).edit().claude(20).edit()) }]);
    expect(later(fixes)).toMatchObject({ phasesMissing: "start_unclear" });
    expect(minutes(fixes.items.find((i) => i.parts[0]?.from === 0)?.phases.find((p) => p.phase === "after_pr")?.totals as TimeTotals)).toEqual({ claude: 46, command: 0.1 });
    expect(later(await build([{ log: next(first().bash("gh pr checks 7 --watch", 9)) }]))).toMatchObject({ phasesMissing: "start_unclear" });
    expect(later(await build([{ log: next(first().user("CI đỏ, sửa đi", 1).claude(9).edit()) }]))).toMatchObject({ phasesMissing: "start_unclear" });
    // Hỏi chuyện khác ở nhánh cũ, về main rồi mới giao việc.
    const back = new SessionLog(S(1)).user("chạy test nhánh này xem").claude(25);
    back.branch = "main";
    expect(later(await build([{ log: next(back.claude(1).user("giờ làm B")) }]))).toMatchObject({ phasesMissing: "start_unclear" });
    // PR của nhánh trước nữa không nói gì về nhánh vừa rời.
    const third = first();
    third.branch = "feat/c";
    third.edit().user("task B", 1);
    expect((await build([{ log: next(third) }])).items.filter((i) => i.phasesMissing === "start_unclear")).toHaveLength(1);
  });

  it("AC-4: lệnh tạo PR lặp lại là một PR; tạo nhánh và PR trong một lệnh; dòng gắn PR không giờ không gán bừa cho nhánh nào", async () => {
    const twice = new SessionLog(S(1)).user().claude(5).edit().bash("gh pr create --fill", 1, pr(9)).claude(1).bash("gh pr create --fill", 1, pr(9)).claude(1);
    expect(only(await build([{ log: twice }])).pullRequests).toHaveLength(1);
    const once = Object.assign(new SessionLog(S(1)), { branch: "main" }).user().claude(5).edit();
    once.call("Bash", { command: "git checkout -b feat/x && git push && gh pr create --head feat/x" }, 1, { text: pr(9), extra: { gitBranch: "feat/x" } });
    once.branch = "feat/x";
    expect(toPr(await build([{ log: once.claude(1) }]))).toEqual([6]);
    const two = new SessionLog(S(1)).user().claude(5).edit().claude(1);
    two.branch = "feat/b";
    two.user().claude(5).edit().pullRequestLink(9, { timestamp: undefined }).claude(1);
    expect((await build([{ log: two }])).items.map((i) => i.pullRequest)).toEqual([null, null]);
  });

  it("AC-4: phần đầu không được đọc ở session thứ hai của việc cũng làm mất số", async () => {
    const a = new SessionLog(S(1), 200).user().claude(5).edit().claude(1);
    const b = new SessionLog(S(2)).user().claude(10).wait(230).user("tiếp").claude(1).bash("gh pr create", 1, pr(7)).claude(1);
    expect((await build([{ log: a }, { log: b }], { sinceMs: START + 190 * M })).items).toMatchObject([{ phasesMissing: "start_not_read", toPullRequestMs: null }]);
  });

  it("AC-4: PR tạo trước lần sửa đầu thì không có số; session do script mở không thành việc", async () => {
    const draft = new SessionLog(S(1)).user().claude(5).bash("gh pr create --draft --fill", 1, pr(1)).claude(10).edit().claude(5);
    expect((await build([{ log: draft }])).items).toMatchObject([{ pullRequest: "created", toPullRequestMs: null }]);
    const sdk = new SessionLog(S(1), 0, { entrypoint: "sdk-cli" }).user().claude(5).edit().claude(1);
    expect((await build([{ log: sdk }])).items).toEqual([]);
  });

  it("AC-5: hai agent song song, một im thì agent còn làm cho biết đang chờ gì", async () => {
    const log = new SessionLog(S(1)).user().claude(1);
    const at = (minutes: number, extra: object = {}): Record<string, unknown> => ({ sessionId: S(1), gitBranch: "feat/a", timestamp: new Date(START + minutes * M).toISOString(), ...extra });
    log.lines.push(toolUse("x1", "Agent", {}, at(1)), toolUse("x2", "Agent", {}, at(1)), toolResult("x1", "ok", false, at(21, { toolUseResult: { agentId: "a1" } })), toolResult("x2", "ok", false, at(21, { toolUseResult: { agentId: "a2" } })));
    const busy = new SessionLog(S(1), 1).user();
    for (let i = 0; i < 20; i++) busy.claude(1);
    const b = await build([{ log }, { log: new SessionLog(S(1), 1).user().claude(3), agent: "a1" }, { log: busy, agent: "a2" }]);
    expect(minutes(only(b).totals)).toEqual({ claude: 1, agent: 20 });
    // Agent chờ duyệt cả đêm một lệnh: phần quá hạn không phải agent làm việc.
    const night = new SessionLog(S(1)).user().claude(1).call("Agent", {}, 485, { extra: { toolUseResult: { agentId: "a1" } } }).claude(1);
    const stuck = new SessionLog(S(1), 1).user().claude(2).bash("git push", 480).claude(2);
    expect(only(await build([{ log: night }, { log: stuck, agent: "a1" }])).agents).toMatchObject([{ ms: 14 * M }]);
  });

  it("AC-6: file test khác nhau là các vòng khác nhau; cả bộ đỏ thì chỉ cả bộ xanh mới đóng", async () => {
    const loops = async (log: SessionLog): Promise<readonly (readonly [string, number, boolean, number])[]> => only(await build([{ log: log.claude(1) }])).loops.map((l) => [l.label, l.reds, l.closed, l.withoutEdit]);
    const go = (): SessionLog => new SessionLog(S(1)).user();
    expect(await loops(go().red("pnpm test a.test.ts", 1).bash("pnpm test b.test.ts", 1))).toEqual([["pnpm test [một phần]", 1, false, 0]]);
    expect((await loops(go().red("pnpm test a.test.ts", 1).red("pnpm test b.test.ts", 1).red("pnpm test c.test.ts", 1))).map((l) => l[1])).toEqual([1, 1, 1]);
    expect(await loops(go().red("pnpm test", 1).edit().bash("pnpm lint && pnpm test a.test.ts", 1))).toEqual([["pnpm test", 1, false, 0]]);
    expect(await loops(go().red("pnpm vitest run a.test.ts", 1).edit().red("pnpm vitest run a.test.ts > /tmp/o.log 2>&1", 1).edit().bash("pnpm vitest run a.test.ts --reporter=dot 2>&1 | tail -5", 1, " Test Files  1 passed (1)"))).toEqual([["vitest [một phần]", 2, true, 0]]);
    expect(await loops(go().red("pytest a.py -k one", 1).edit().bash("pytest a.py -k two", 1))).toEqual([["pytest [một phần]", 1, false, 0]]);
    expect(await loops(go().red("npx eslint src/a.ts", 1).edit().bash("npx eslint src/b.ts", 1))).toEqual([["eslint", 1, false, 0]]);
    expect(await loops(go().red("npx eslint src/a.ts", 1).edit().bash("npx eslint .", 1))).toEqual([["eslint", 1, true, 0]]);
    // Cả bộ đỏ rồi thu hẹp về một file để sửa: vẫn một vòng, và thu hẹp không phải chạy lại vô ích.
    expect(await loops(go().red("pnpm test", 1).red("pnpm test a.test.ts", 1).red("pnpm test a.test.ts", 1).edit().bash("pnpm test a.test.ts", 1).bash("pnpm test", 1))).toEqual([["pnpm test", 3, true, 1]]);
    expect(await loops(go().red("pnpm test", 1).bash("pnpm test a.test.ts", 1).red("pnpm test", 1))).toEqual([["pnpm test", 2, false, 0]]);
    expect(await loops(go().red("pnpm test", 1).bash("npx prettier --write .", 1).red("pnpm test", 1))).toEqual([["pnpm test", 2, false, 0]]);
  });

  it("AC-6: lần xanh chạy chồng với lần đỏ, hay ở gói khác, không đóng vòng; mkdir -p không đổi gì", async () => {
    const at = (minutes: number): Record<string, unknown> => ({ sessionId: S(1), gitBranch: "feat/a", timestamp: new Date(START + minutes * M).toISOString() });
    const both = new SessionLog(S(1)).user();
    both.lines.push(toolUse("r1", "Bash", { command: "pnpm test" }, at(1)), toolUse("g1", "Bash", { command: "pnpm test --bail=1" }, at(2)), toolResult("r1", "Exit code 1\n1 failed", true, at(5)), toolResult("g1", "ok", false, at(6)));
    expect(only(await build([{ log: both }])).loops).toMatchObject([{ closed: false }]);
    const twice = new SessionLog(S(1)).user();
    twice.lines.push(toolUse("r1", "Bash", { command: "pnpm test" }, at(1)), toolUse("r2", "Bash", { command: "pnpm test" }, at(2)), toolResult("r1", "Exit code 1\n1 failed", true, at(5)), toolResult("r2", "Exit code 1\n1 failed", true, at(6)));
    expect(only(await build([{ log: twice }])).loops).toMatchObject([{ reds: 1 }]);
    const elsewhere = new SessionLog(S(1), 0, { cwd: "/w/app" }).user().red('cd "/w/other app" && pnpm test', 1).edit().bash("pnpm test", 1).claude(1);
    expect(only(await build([{ log: elsewhere }])).loops).toMatchObject([{ closed: false }]);
    const made = new SessionLog(S(1)).user().red("pnpm test", 1).edit().bash("mkdir -p dist && pnpm test", 1).claude(1);
    expect(only(await build([{ log: made }])).loops).toMatchObject([{ closed: true }]);
  });

  it("AC-7: hook chưa khai, lệnh bị giết hay không có chương trình không vào thời gian một lần chạy", async () => {
    const hook = "PreToolUse:Bash hook error: [x]: không được chạy lúc này";
    const log = new SessionLog(S(1)).user().bash("make verify", 0.02, hook, { error: true }).bash("make verify", 9, hook, { error: true });
    log.bash("pnpm test", 2, "Exit code 143\nCommand timed out after 2m 0.0s", { error: true }).bash("pnpm test", 0.01, "Exit code 127\n/bin/bash: line 1: pnpm: command not found", { error: true }).bash("pnpm test | tail", 3, "xong").claude(1);
    const row = async (label: string): Promise<object | undefined> => (await build([{ log }])).baseline.commands.find((c) => c.label === label);
    expect(await row("make verify")).toMatchObject({ runs: 2, unclear: 2, runMs: null });
    expect(await row("pnpm test")).toMatchObject({ runs: 3, unclear: 3, runMs: { n: 1, median: 3 * M } });
  });

  it("AC-8: tới PR lâu thì chỉ vào session làm nhiều trước PR, không phải session tạo PR rồi làm tiếp; lần bị chặn không đếm", async () => {
    const quick = [1, 2, 3, 4, 5].map((n) => ({ log: Object.assign(new SessionLog(S(n), n * 1000), { branch: `feat/${n}` }).user().claude(9).edit().bash("gh pr create", 1, pr(n)).claude(1) }));
    const on = (n: number, at: number): SessionLog => Object.assign(new SessionLog(S(n), at), { branch: "feat/20" }).user();
    const long = on(20, 20_000).claude(25).claude(25).claude(25).edit().claude(1);
    const opened = on(21, 30_000).claude(5).bash("gh pr create", 1, pr(20)).claude(25).claude(25).claude(25).claude(25);
    expect((await build([...quick, { log: long }, { log: opened }])).candidates.map((c) => c.session)).toEqual([S(20)]);
    const blocked = new SessionLog(S(1)).user().bash("make verify", 0.1, "Claude requested permissions to use Bash, but you haven't granted it yet.", { error: true }).bash("make verify", 8).claude(1);
    expect((await build([{ log: blocked }])).candidates[0]?.reasons).toMatchObject([{ code: "command_wait", count: 1 }]);
  });

  it("AC-8: chờ agent dưới 30% thời gian không phải lý do; số lần không đếm lần agent gọi", async () => {
    const run = (after: number): SessionLog => {
      return new SessionLog(S(1)).user().call("Agent", {}, 12, { extra: { toolUseResult: { agentId: "a1" } } }).bash("make verify", 7).claude(after);
    };
    const sub = (): SessionLog => new SessionLog(S(1)).user().bash("make verify", 5).bash("make verify", 6.9);
    const codes = async (after: number): Promise<unknown> => (await build([{ log: run(after) }, { log: sub(), agent: "a1" }])).candidates[0]?.reasons.map((r) => [r.code, r.count]);
    expect(await codes(10)).toEqual([["command_wait", 1], ["agent_wait", 1]]);
    expect(await codes(23)).toEqual([["command_wait", 1]]);
  });
});

describe("mức thường gặp và session đáng soi (211 AC-7, AC-8)", () => {
  const normal = (n: number, testMinutes = 2): SessionLog => Object.assign(new SessionLog(S(n), n * 1000), { branch: `feat/${n}` }).user().claude(10).edit().bash("pnpm test", testMinutes, "1 passed").bash("gh pr create", 0.5, `https://github.com/acme/shop/pull/${n}`).claude(1);

  it("tính trên session đã xong, do người mở, đủ dài", async () => {
    const running = new SessionLog(S(8), 9000).user().claude(20);
    const short = new SessionLog(S(7), 7000).user().claude(1);
    const script = new SessionLog(S(9), 8000, { entrypoint: "sdk-cli" }).user().claude(20);
    const b = await build([...[1, 2, 3, 4, 5].map((n) => ({ log: normal(n) })), { log: running }, { log: short }, { log: script }], { today: START + 9030 * M });
    expect(b.baseline).toMatchObject({ sessions: 5, enough: true, toPullRequestMs: { n: 5 }, activeMs: { n: 5 } });
    expect(Math.round((b.baseline.toPullRequestMs?.median ?? 0) / M)).toBe(13);
    expect(b.baseline.commands[0]).toMatchObject({ label: "pnpm test", runs: 5, sessions: 5, failed: 0, runMs: { n: 5, median: 2 * M, high: 2 * M } });
    expect(b.candidates).toEqual([]);
  });

  it("xếp theo thời gian đọng, kèm lý do và mức thường gặp; không cộng trùng", async () => {
    const slow = Object.assign(new SessionLog(S(20), 20_000), { branch: "feat/20" }).user().claude(5).edit();
    for (let i = 0; i < 4; i++) slow.red("pnpm test", 8).edit();
    slow.bash("pnpm test", 8, "1 passed").claude(1);
    const agent = Object.assign(new SessionLog(S(21), 21_000), { branch: "feat/21" }).user().claude(5).call("Agent", {}, 15).claude(1);
    const b = await build([...[1, 2, 3].map((n) => ({ log: normal(n) })), { log: slow }, { log: agent }]);
    expect(b.candidates.map((c) => c.session)).toEqual([S(20), S(21)]);
    expect(b.candidates[0]?.reasons).toMatchObject([
      { code: "command_wait", label: "pnpm test", ms: 40 * M, count: 5, usualMs: 2 * M },
      { code: "red_loop", label: "pnpm test", count: 4 },
    ]);
    expect(Math.round((b.candidates[0]?.ms ?? 0) / M)).toBe(40);
    expect(b.candidates[1]).toMatchObject({ ms: 15 * M, mostlyUnknown: false, reasons: [{ code: "agent_wait", ms: 15 * M, count: 1 }] });
  });

  it("chờ user, lệnh chạy nền, hook chạy hộ xanh: không có gì để soi", async () => {
    const log = new SessionLog(S(1)).user().claude(3).user("a", 25).claude(3).user("b", 28).claude(3).bash("make verify", 0.1, "x", { extra: { toolUseResult: { backgroundTaskId: "b1" } } }).claude(1);
    expect((await build([{ log }])).candidates).toEqual([]);
  });

  it("phần lớn là chưa rõ thì xếp sau dù đọng nhiều hơn", async () => {
    const unclear = Object.assign(new SessionLog(S(1)), { branch: "a" }).user().claude(1).bash("make verify", 300).claude(1);
    const clear = Object.assign(new SessionLog(S(2), 900), { branch: "b" }).user().claude(1).bash("make verify", 9).claude(1);
    const b = await build([{ log: unclear }, { log: clear }]);
    expect(b.candidates.map((c) => [c.session, c.mostlyUnknown])).toEqual([[S(2), false], [S(1), true]]);
    expect(b.timelines[0]?.commands[0]).toMatchObject({ overLimit: true });
  });

  it("việc tới PR lâu hẳn so với các việc khác", async () => {
    const late = Object.assign(new SessionLog(S(9), 9000), { branch: "feat/9" }).user();
    for (let i = 0; i < 8; i++) late.claude(10);
    late.edit().bash("gh pr create", 0.5, "https://github.com/acme/shop/pull/9").claude(1);
    const b = await build([...[1, 2, 3, 4, 5].map((n) => ({ log: normal(n) })), { log: late }]);
    expect(b.candidates).toMatchObject([{ session: S(9), reasons: [{ code: "slow_to_pull_request" }] }]);
  });

  it("số giữa, tỉ lệ, agent, chặng của các session khác nhau; mức thường gặp không gồm chính session đang xét", async () => {
    const files = [2, 6, 10, 40].map((m, i) => ({ log: normal(i + 1, m) }));
    const agents = Object.assign(new SessionLog(S(9), 9000), { branch: "feat/9" }).user().claude(5).call("Agent", { subagent_type: "Explore" }, 5).claude(1);
    const b = await build([...files, { log: agents }]);
    expect(b.baseline.commands[0]).toMatchObject({ label: "pnpm test", waitMs: { n: 4, median: 8 * M, high: 10 * M }, runMs: { n: 3, median: 6 * M } });
    expect(b.baseline.phases.understand).toMatchObject({ n: 3 });
    expect(b.baseline.agents).toMatchObject([{ label: "Explore", runs: 1, sessions: 1, runMs: null }]);
    expect(b.baseline.shares.command).toMatchObject({ n: 5 });
    expect(b.baseline.shares.command?.high).toBeLessThan(0.8);
    expect(b.candidates.find((c) => c.session === S(2))?.reasons).toMatchObject([{ code: "command_wait", ms: 6 * M, usualMs: 10 * M }]);
  });

  it("việc trải hai session: chỉ vào session làm nhiều trước lúc có PR, không phải session để mở lâu", async () => {
    const work = Object.assign(new SessionLog(S(20), 20_000), { branch: "feat/20" }).user();
    for (let i = 0; i < 8; i++) work.claude(10);
    work.edit().bash("gh pr create", 0.5, "https://github.com/acme/shop/pull/20").claude(1);
    const later = Object.assign(new SessionLog(S(21), 30_000), { branch: "feat/20" }).user().claude(6).user("xong chưa", 600).claude(1);
    const b = await build([...[1, 2, 3, 4, 5].map((n) => ({ log: normal(n) })), { log: work }, { log: later }]);
    expect(b.candidates.map((c) => c.session)).toEqual([S(20)]);
  });

  it("nguồn trống", async () => {
    const b = await build([{ log: new SessionLog(S(1)) }]);
    expect(b).toMatchObject({ timelines: [], items: [], candidates: [], baseline: { sessions: 0, enough: false, activeMs: null, commands: [] } });
  });
});

describe("không lộ chữ của transcript (211 AC-10)", () => {
  it("lệnh, prompt, output, tên dự án, nhánh, agent, PR, bí mật giả: không có trong hợp đồng; tên thật chỉ ở local", async () => {
    const log = Object.assign(new SessionLog(S(1), 0, { cwd: "/w/BIMAT-cwd" }), { branch: "BIMAT-nhanh" })
      .user("BIMAT-prompt")
      .bash("make BIMAT-target && ./BIMAT-script.sh BIMAT-arg", 6, "BIMAT-out")
      .bash("BIMATtoken", 1, "Exit code 127\nBIMATtoken: command not found", { error: true })
      .bash("pnpm run BIMAT-task", 1, "PreToolUse:Bash hook error: [BIMAT]: BIMAT-hook", { error: true })
      .call("Agent", { subagent_type: "BIMAT-agent", prompt: "BIMAT" }, 1)
      .call("mcp__BIMAT__x", {}, 1)
      .call("BIMAT-tool", {}, 1)
      .edit("/w/BIMAT.ts")
      .bash("gh pr create -t BIMAT", 1, "https://github.com/BIMAT/BIMAT/pull/1")
      .claude(5);
    for (const s of SECRET_SAMPLES) log.user(s.prompt).bash(s.prompt, 0.1, s.prompt).bash(s.value, 0.1, s.value);
    const { local, ...contract } = await build([{ log: log.claude(1), project: "-w-BIMAT" }]);
    const text = JSON.stringify(contract);
    expect(text).not.toMatch(/BIMAT/i);
    for (const s of SECRET_SAMPLES) expect(text).not.toContain(s.value);
    expect([...local.names.values()]).toEqual(expect.arrayContaining(["BIMAT-target", "bimat-script.sh", "BIMAT-task", "BIMAT-agent"]));
    expect([...local.names.values()]).not.toContain("BIMATtoken");
  });
});

it("nhiều session dài vẫn dựng xong nhanh (211, mục Hiệu năng)", async () => {
  const files = Array.from({ length: 20 }, (_, n) => {
    const log = Object.assign(new SessionLog(S(n + 1), n * 5000), { branch: `b${n}` }).user();
    for (let i = 0; i < 400; i++) log.claude(0.5).edit().bash("pnpm test", 0.5, i % 3 === 0 ? "1 passed" : "Exit code 1\n1 failed", { error: i % 3 !== 0 });
    return { log };
  });
  const started = performance.now();
  expect((await build(files)).timelines).toHaveLength(20);
  expect(performance.now() - started).toBeLessThan(10_000);
});
