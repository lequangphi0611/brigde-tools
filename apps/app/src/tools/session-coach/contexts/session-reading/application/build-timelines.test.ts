import { describe, expect, it } from "vitest";
import { FakeSessionFiles } from "../../../test-harness/fake-session-files.ts";
import type { SessionTimeline } from "../../../shared/timeline/session-timeline.ts";
import { parseSessionSource } from "../domain/session-source.ts";
import { SECRET_SAMPLES } from "../domain/testing/secret-samples.ts";
import { START, SessionLog } from "../domain/testing/session-log.ts";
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
      ["git push + gh pr", "passed", 1],
    ]);
    expect(t.loops).toEqual([{ label: "pnpm test", start: expect.any(Number), end: expect.any(Number), ms: expect.any(Number), reds: 2, closed: true, withoutEdit: 0 }]);
    expect(Math.round((t.loops[0]?.ms ?? 0) / M)).toBe(13);
    expect(t.pullRequests).toEqual([{ code: expect.any(String), at: expect.any(Number), evidence: "created" }]);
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
      ["gh pr", "passed", true, false],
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
    expect(t.agents).toEqual([{ start: M, label: "Explore", background: false, outcome: "passed", ms: 7 * M, totals: expect.objectContaining({ command: 5 * M, claude: 2 * M }) }]);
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
