import { describe, expect, it } from "vitest";
import { SignalCollector, type CollectorOptions, type Extraction } from "./signal-collector.ts";
import type { LineHeader, SessionEvent } from "./transcript-line.ts";

const S = (n: number): string => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
interface Where {
  readonly session?: string | null;
  readonly project?: string;
  readonly at?: string | null;
  readonly entrypoint?: string;
  readonly file?: string;
  readonly cwd?: string;
}
class Feed {
  readonly collector: SignalCollector;
  private n = 0;
  constructor(o?: CollectorOptions) {
    this.collector = new SignalCollector(o);
  }
  add(e: SessionEvent, w: Where = {}): this {
    const at = w.at === undefined ? `2026-12-20T00:00:${String(this.n++ % 60).padStart(2, "0")}Z` : w.at;
    const header: LineHeader = { uuid: null, at: at === null ? null : Date.parse(at), sessionId: w.session === undefined ? S(1) : w.session, cwd: w.cwd ?? null, version: null, entrypoint: w.entrypoint ?? "cli", sidechain: false, forked: false, branch: null };
    this.collector.take(e, { header, project: w.project ?? "-du-an", file: w.file ?? "/x/f.jsonl" });
    return this;
  }
  use(id: string, command: string, w?: Where, tool = "Bash"): this {
    return this.add({ kind: "tool_use", toolUseId: id, tool, input: { command } }, w);
  }
  result(id: string, text: string, w?: Where, isError = true): this {
    return this.add({ kind: "tool_result", toolUseId: id, isError, text }, w);
  }
  fail(id: string, command: string, text: string, w?: Where, tool = "Bash"): this {
    return this.use(id, command, w, tool).result(id, text, w);
  }
  say(text: string, w?: Where): this {
    return this.add({ kind: "prompt", text, evidence: "marked" }, w);
  }
  done(): Extraction {
    return this.collector.finish();
  }
}
const NO_PNPM = "Exit code 127\n/bin/bash: line 1: pnpm: command not found";

describe("SignalCollector: lỗi shell (201)", () => {
  it("AC-1 chỉ lỗi có mã thoát của tool shell; kết quả tới trước lời gọi vẫn nối được; mỗi id một lần", () => {
    const x = new Feed()
      .result("t1", NO_PNPM)
      .use("t1", "pnpm install")
      .result("t1", NO_PNPM, { session: S(2) })
      .fail("t2", "rm x", "The user doesn't want to proceed with this tool use.")
      .add({ kind: "tool_use", toolUseId: "t3", tool: "mcp__BIMAT", input: { command: "pnpm install" } })
      .result("t3", NO_PNPM)
      .result("t4", NO_PNPM)
      .done();
    expect(x.counts.shell).toMatchObject({ errors: 2, noExitCode: 1, signals: 1 });
    expect(x.report.patterns).toHaveLength(1);
    expect(x.report.patterns[0]).toMatchObject({ kind: "shell_error", id: "e1", error: "command_not_found", subject: "pnpm", shell: "bash", command: null, countable: true, sessions: 1, signals: [{ command: "pnpm install", exitCode: 127, session: S(1) }] });
    expect([...x.toolUseIds.values()]).toEqual(["t1"]);
  });

  it("AC-2 test đỏ, tìm không thấy, dò file không phải tín hiệu; shell báo lỗi hay thiếu biến thì vẫn là", () => {
    const x = new Feed()
      .fail("a", "pnpm test 2>&1", "Exit code 1\nAssertionError")
      .fail("b", "pnpm test", "Exit code 1\nError: Cannot find module 'x'")
      .fail("c", "grep x y", "Exit code 1")
      .fail("d", "cat x", "Exit code 1\ncat: x: No such file or directory")
      .fail("e", "pnpm build", "Exit code 1\nerror: Environment variable not found: DATABASE_URL.")
      .fail("f", "pnpm test", "Exit code 1\nsh: 1: vitest: not found")
      .fail("g", "grep x y", "Exit code 2\nsomething")
      .fail("h", "pnpm test", "Exit code 1\nReferenceError: MAX_RETRIES is not defined")
      .fail("i", "pnpm vitest run", "Exit code 1\nWarning: Setting the NODE_TLS_REJECT_UNAUTHORIZED environment variable to '0' makes TLS insecure")
      .fail("j", "pnpm vitest run", "Exit code 1\nAssertionError: API_KEY is not set")
      .fail("k", "ps aux | grep node", "Exit code 1")
      .fail("l", "[ -f .env ] && cat .env", "Exit code 1")
      .fail("n", "next build", "Exit code 1\nError: DATABASE_URL is not set")
      .fail("o", "pnpm build", "Exit code 1\nerror: ORDER_ID is required")
      .fail("m", "uv run pytest", "Exit code 1\nModuleNotFoundError: No module named 'x'")
      .done();
    expect(x.counts.shell).toMatchObject({ errors: 15, expected: 10, probes: 1, signals: 4, unclassified: 1 });
    expect(x.counts.expectedKinds).toEqual([{ code: "unclassified", count: 5 }, { code: "env_missing", count: 2 }, { code: "module_not_found", count: 2 }, { code: "script_error", count: 1 }]);
    expect(x.report.patterns.map((p) => (p.kind === "shell_error" ? [p.error, p.subject, p.countable] : []))).toEqual(expect.arrayContaining([["env_missing", "DATABASE_URL", true], ["command_not_found", "vitest", true], ["unclassified", null, false]]));
    expect(x.counts.skipped).toContainEqual({ reason: "expected", command: "pnpm test", count: 3 });
  });

  it("AC-5 cùng tên thì một mẫu dù lệnh khác; không có tên thì theo lệnh; đếm theo session", () => {
    const x = new Feed()
      .fail("a", "pnpm install", NO_PNPM)
      .fail("b", "pnpm -v", NO_PNPM)
      .fail("c", "pnpm test", NO_PNPM, { session: S(2), project: "-khac" })
      .fail("d", "docker pull x", "Exit code 1\nECONNREFUSED")
      .fail("e", "curl x", "Exit code 7\nConnection refused")
      .fail("f", "./BIMAT.sh", "Exit code 1\nECONNREFUSED")
      .done();
    const [first] = x.report.patterns;
    expect(first).toMatchObject({ subject: "pnpm", sessions: 2 });
    expect(first?.signals).toHaveLength(3);
    expect(x.report.patterns.filter((p) => p.kind === "shell_error" && p.error === "network").map((p) => (p.kind === "shell_error" ? [p.command, p.countable] : []))).toEqual([["curl", true], ["docker pull", true], ["other", false]]);
    expect(x.counts.shell.unnamed).toBe(1);
  });

  it("AC-13 hook: chạy hộ và xanh thì bỏ, đỏ thì xét như lệnh đỏ thường, chặn thật thì thành nhóm riêng", () => {
    const hook = (t: string): string => `PreToolUse:Bash hook error: [/w/h.sh]: ${t}`;
    const x = new Feed({ hookRules: [{ marker: "[đã chạy hộ]", passed: ["đạt"], failed: ["hỏng"] }] })
      .fail("a", "make check", hook("[đã chạy hộ] make check: đạt\nxong"))
      .fail("b", "make check", hook("[đã chạy hộ] make check: hỏng (mã 2)\nAssertionError"))
      .fail("c", "make check", hook("[đã chạy hộ] make check: hỏng (mã 2)\n/bin/sh: 1: vitest: not found"))
      .fail("d", "make check", hook("[đã chạy hộ] make check"))
      .fail("e", "git push", hook("Không xoá thư mục tạm khi còn 3 file chưa chép\nBIMAT"))
      .fail("f", "git push -f", hook("Không xoá thư mục tạm khi còn 12 file chưa chép"), { session: S(2) })
      .fail("g", "make a b", hook("Ổ đĩa sắp đầy"))
      .done();
    expect(x.counts.shell).toMatchObject({ errors: 7, noExitCode: 7, probes: 0, expected: 0, signals: 0, unclassified: 0 });
    expect(x.counts.noExitCode).toEqual({ hook: 7, permission: 0, invalid_input: 0, user_refused: 0, cancelled: 0, other: 0 });
    expect(x.counts.hooks).toEqual({ rules: 1, passed: 1, failed: 2, blocked: 3, unclear: 1, unsorted: 0, failedSignals: 1, ungrouped: 0 });
    expect(x.report.patterns).toMatchObject([
      { kind: "shell_error", error: "command_not_found", subject: "vitest", signals: [{ command: "make", exitCode: null }] },
      { kind: "refused_call", id: "r1", by: "hook", command: null, countable: true, sessions: 2, signals: [{ command: "git push" }, { command: "git push" }] },
      { kind: "refused_call", id: "r2", by: "hook", sessions: 1 },
    ]);
    expect(x.refusalTexts.get("r1")).toEqual(["Không xoá thư mục tạm khi còn 12 file chưa chép", "Không xoá thư mục tạm khi còn 3 file chưa chép"]);
    expect(x.counts.skipped).toEqual([{ reason: "hook_run", command: "make", count: 1 }]);
    expect(x.unknown).toMatchObject([{ from: "hook", text: "[đã chạy hộ] make check", count: 1 }]);
    expect(JSON.stringify(x.report)).not.toMatch(/thư mục|chạy hộ|BIMAT/);
    expect(x.toolUseIds.size).toBe(5);
  });

  it("AC-13 hook chạy hộ và đỏ: lỗi ở cuối output dài vẫn thấy; chưa hiểu thì hiện ở mục lỗi chưa hiểu", () => {
    const ran = (rest: string): string => `PreToolUse:Bash hook error: [/w/h.sh]: [ran] x: failed\n${rest}`;
    const x = new Feed({ hookRules: [{ marker: "[ran]", passed: ["ok"], failed: ["failed"] }] })
      .fail("a", "make x", ran(`${"building line\n".repeat(2_000)}/bin/sh: 1: jq: not found`))
      .fail("b", "docker pull x", `PreToolUse:Bash hook error: [/w/h.sh]: queue busy\n[ran] x: failed (exit 2)\ncannot open file BIMAT`)
      .fail("c", "docker pull x", "PreToolUse:Bash hook error: [/w/h.sh]: queue busy\n[ran] x: xong")
      .done();
    expect(x.counts.hooks).toMatchObject({ failed: 2, failedSignals: 2 });
    expect(x.report.patterns).toMatchObject([{ error: "command_not_found", subject: "jq" }, { error: "unclassified", command: "docker pull" }]);
    expect(x.unknown).toMatchObject([{ from: "hook", text: "[ran] x: xong" }, { from: "exit_code", text: "cannot open file […]", exitCodes: [] }]);
  });

  it("AC-13 câu của hook: từ khoá bí mật ở dòng dưới hay ở xa trong dòng thì không giữ; chỉ dòng đầu hiện ra", () => {
    const hook = (t: string): string => `PreToolUse:Bash hook error: [/w/h.sh]: ${t}`;
    const far = `Không ghi giá trị hoahongxanh vào file cấu hình. ${"Đây là một câu thường dài dòng. ".repeat(20)}Đây là mật khẩu.`;
    const cases = [far, "Giá trị hoahongxanh sai\nmật khẩu không đúng", "[auto] kết quả\nhoahongxanh", `Deny /srv/${"a".repeat(383)}/x ${["Xk9vQ2mZp7", "Lw4Rt8Yb3N"].join("")}`];
    for (const hookRules of [[], [{ marker: "[khác]", passed: ["đạt"], failed: ["hỏng"] }]]) {
      const f = new Feed({ hookRules });
      cases.forEach((c, i) => void f.fail(`t${i}`, "make x", hook(c)));
      const x = f.done();
      expect(JSON.stringify([x.unknown, [...x.refusalTexts]])).not.toMatch(/hoahongxanh|Xk9v/);
    }
  });

  it("AC-13 rất nhiều câu khác nhau: có trần, phần bỏ được đếm", () => {
    const f = new Feed({ hookRules: [{ marker: "[khác]", passed: ["đạt"], failed: ["hỏng"] }] });
    for (let i = 0; i < 1_300; i++) f.fail(`t${i}`, "make x", `PreToolUse:Bash hook error: [/w/h.sh]: chặn ${String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26), 97 + Math.floor(i / 676)).repeat(4)}`);
    const started = performance.now();
    expect(f.done().counts.hooks).toMatchObject({ blocked: 1_300, ungrouped: 300 });
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it("AC-2 lệnh xem và tìm in ra chữ giống câu lỗi: vẫn là dò file hoặc không tìm thấy", () => {
    const x = new Feed()
      .fail("a", "grep -rn 'unknown option' src lib", "Exit code 2\nsrc/a.ts:1: unknown option\ngrep: lib: No such file or directory")
      .fail("b", "grep -n throw a.ts && grep -n zzz a.ts", "Exit code 1\n12:  throw new Error('Invalid argument')")
      .fail("c", "cat a.log b.log", "Exit code 1\nGET /x returned HTTP 404\ncat: b.log: No such file or directory")
      .fail("d", "head -20 README.md x.md", "Exit code 1\nunknown option\nhead: cannot open 'x.md' for reading: No such file or directory")
      .fail("e", "git diff --exit-code", "Exit code 1\n+ // HTTP 500 rồi thử lại")
      .fail("f", "ls --zz", "Exit code 2\nls: unrecognized option '--zz'")
      .fail("g", "timeout 30 tail -f app.log", "Exit code 124\nGET /x HTTP 500 err")
      .fail("h", "diff a.ts b.ts", "Exit code 1\n> ECONNREFUSED")
      .fail("i", "git show HEAD:a.ts", "Exit code 128\n// HTTP 500\nfatal: x")
      .done();
    expect(x.counts.shell).toMatchObject({ probes: 3, expected: 3, signals: 3, unclassified: 2, unnamed: 0 });
    expect(x.report.patterns).toMatchObject([{ error: "timeout", command: "tail", countable: true }, { countable: false }, { countable: false }]);
    expect(x.unknown).toMatchObject([{ text: "fatal: […]" }, { text: "ls: unrecognized option […]" }]);
  });

  it("AC-14 nhiều câu của hook không đẩy lỗi chưa hiểu ra ngoài", () => {
    const f = new Feed().fail("x", "foo", "Exit code 1\ncannot open file");
    for (let i = 0; i < 150; i++) for (const n of [1, 2]) f.fail(`h${i}-${n}`, "make x", `PreToolUse:Bash hook error: [/w/h.sh]: chặn ${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`, { session: S(n) });
    const { unknown } = f.done();
    expect(unknown.filter((g) => g.from === "hook")).toHaveLength(100);
    expect(unknown.filter((g) => g.from === "exit_code")).toHaveLength(1);
  });

  it("AC-13 chưa khai câu đánh dấu: chỉ đếm chung, không có nhóm bị chặn nào", () => {
    const x = new Feed().fail("a", "make x", "PreToolUse:Bash hook error: [/w/h.sh]: [đã chạy hộ] make x: đạt\nBIMAT").fail("b", "make y", "PreToolUse:Bash hook error: [/w/h.sh]: [đã chạy hộ] make x: đạt\nkhác", { session: S(2) }).done();
    expect(x.counts.hooks).toMatchObject({ rules: 0, unsorted: 2, blocked: 0 });
    expect(x.report.patterns).toEqual([]);
    expect(x.unknown).toMatchObject([{ from: "hook", text: "[đã chạy hộ] make x: đạt", count: 2, sessions: 2, commands: [{ code: "make", count: 2 }], exitCodes: [] }]);
  });

  it("AC-13 sai tham số gom theo kiểu sai, quyền gom theo lệnh; câu xin quyền không được giữ", () => {
    const x = new Feed()
      .fail("a", "pnpm i", "<tool_use_error>InputValidationError: Bash failed due to the following issue:\nAn unexpected parameter `BIMAT` was provided</tool_use_error>")
      .fail("b", "git push", "Permission to use Bash with command git push BIMAT has been denied.")
      .fail("c", "./BIMAT.sh", "This command requires approval")
      .fail("d", "ls", "<tool_use_error>Cancelled: parallel tool call Bash(BIMAT) errored</tool_use_error>")
      .fail("e", "ls", "Lạ hoắc 'BIMAT'")
      .done();
    expect(x.counts.noExitCode).toEqual({ hook: 0, permission: 2, invalid_input: 1, user_refused: 0, cancelled: 1, other: 1 });
    expect(x.report.patterns.map((p) => (p.kind === "refused_call" ? [p.by, p.detail, p.command, p.countable] : []))).toEqual([["permission", null, "git push", true], ["invalid_input", "unexpected", null, true], ["permission", null, "other", false]]);
    expect(x.unknown).toMatchObject([{ from: "no_exit_code", text: "[…]" }]);
    expect(JSON.stringify([x.report, x.unknown, [...x.refusalTexts]])).not.toContain("BIMAT");
  });

  it("AC-14 lỗi chưa hiểu gom theo câu, bỏ qua số; lệnh không in gì đứng riêng; phần bình thường không vào", () => {
    const x = new Feed()
      .fail("a", "foo", "Exit code 1\ncannot open file 12: BIMAT")
      .fail("b", "docker pull x", "Exit code 2\ncannot open file 7: khac", { session: S(2) })
      .fail("c", "foo", "Exit code 3")
      .fail("d", "pnpm test", "Exit code 1\ncannot open file 9")
      .fail("e", "foo", "Exit code 127")
      .fail("f", "a; b; docker pull x; git pull", "Exit code 1\nmật khẩu hoahongxanh")
      .done();
    expect(x.counts.shell).toMatchObject({ signals: 5, unclassified: 4, unnamed: 1, expected: 1 });
    expect(x.counts.unclassified).toEqual({ silent: 1, multi: 1, other: 2, exit1: 2, exit2: 1 });
    expect(x.unknown.map(({ from, text, count, sessions }) => [from, text, count, sessions])).toEqual([["exit_code", "cannot open file N: […]", 2, 2], ["exit_code", "silent", 1, 1], ["exit_code", "withheld", 1, 1]]);
    expect(JSON.stringify(x.report)).not.toContain("cannot open");
    expect(JSON.stringify(x.unknown)).not.toContain("BIMAT");
  });

  it("lỗi bị pipe che và lệnh chạy nền được đếm riêng, không thành tín hiệu", () => {
    const x = new Feed().use("a", "pnpm x | tail").result("a", "/bin/bash: line 1: pnpm: command not found", {}, false).use("b", "sleep 999").result("b", "Command did not complete within its 2m timeout", {}, false).done();
    expect(x.counts.shell).toMatchObject({ errors: 0, hidden: 1, backgrounded: 1, signals: 0 });
    expect(x.report.patterns).toEqual([]);
  });

  it("AC-8 số lệnh theo ngày, dự án, shell; lời gọi trùng id chỉ tính một lần", () => {
    const x = new Feed().use("a", "ls", { at: "2026-12-01T00:00:00Z" }).use("a", "ls", { at: "2026-12-01T00:00:00Z" }).use("b", "ls", { at: "2026-12-02T00:00:00Z" }, "PowerShell").use("c", "ls", { at: null }).done();
    expect(x.report.shellCommands.map(({ day, shell, count }) => ({ day, shell, count }))).toEqual([{ day: null, shell: "bash", count: 1 }, { day: "2026-12-01", shell: "bash", count: 1 }, { day: "2026-12-02", shell: "powershell", count: 1 }]);
  });

  it("session trống thì lấy id trong đường dẫn; không đúng dạng thì băm", () => {
    const x = new Feed()
      .fail("a", "pnpm i", NO_PNPM, { session: null, file: `/p/${S(3)}/subagents/agent-x.jsonl` })
      .fail("b", "pnpm i", NO_PNPM, { session: S(3) })
      .fail("c", "pnpm i", NO_PNPM, { session: "BIMAT" })
      .done();
    expect(x.report.patterns[0]?.sessions).toBe(2);
    expect(JSON.stringify(x.report)).not.toContain("BIMAT");
  });

  it("dự án bị loại trừ không để lại dấu vết nào", () => {
    const x = new Feed({ isExcluded: ({ project, cwd }) => project.startsWith("-khach") || cwd?.startsWith("/khach") === true }).fail("a", "pnpm i", NO_PNPM, { project: "-khach-a" }).say("chạy test rồi commit và push lên", { project: "-khach-b" }).say("chạy test rồi commit và push lên", { project: "-cha", cwd: "/khach/a" }).done();
    expect(x.report).toMatchObject({ shellCommands: [], patterns: [] });
    expect(x.counts.prompts.typed).toBe(0);
  });
});

describe("SignalCollector: prompt lặp (201 AC-6)", () => {
  const ASK = "chạy test rồi commit và push lên nhánh";

  it("gom theo session, bỏ câu ngắn, bỏ bản chép cùng giờ, tách SDK", () => {
    const x = new Feed()
      .say(ASK, { at: "2026-12-01T00:00:00Z" })
      .say(ASK, { at: "2026-12-01T00:00:00Z", session: S(2) })
      .say(`${ASK} nhé`, { at: "2026-12-02T00:00:00Z", session: S(3) })
      .say("tiếp tục")
      .say(ASK, { entrypoint: "sdk-cli", session: S(4) })
      .say(ASK, { entrypoint: "sdk-cli", session: S(5) })
      .done();
    expect(x.counts.prompts).toEqual({ typed: 4, viaSdk: 2, short: 1, duplicates: 1, overCap: 0, withheld: 0 });
    expect(x.report.patterns).toMatchObject([
      { id: "p1", kind: "repeated_prompt", viaSdk: false, sessions: 2, signals: [{ session: S(3), excerpt: `${ASK} nhé` }, {}] },
      { id: "p2", viaSdk: true, sessions: 2 },
    ]);
  });

  it("một câu trong nhóm bị giữ lại thì cả nhóm không có trích đoạn", () => {
    const x = new Feed().say("vào máy thử nghiệm bằng tài khoản chung, mật khẩu hoahongxanh").say("vào máy thử nghiệm bằng tài khoản chung, mật khâu hoahongxanh", { session: S(2) }).done();
    expect(x.report.patterns).toMatchObject([{ sessions: 2, signals: [{ excerpt: null }, { excerpt: null }] }]);
  });

  it("còn nghi bí mật: vẫn gom, không có trích đoạn", () => {
    const x = new Feed().say("đổi mật khẩu của tài khoản thử nghiệm").say("đổi mật khẩu của tài khoản thử nghiệm", { session: S(2) }).done();
    expect(x.report.patterns).toMatchObject([{ sessions: 2, signals: [{ excerpt: null }, { excerpt: null }] }]);
    expect(x.counts.prompts.withheld).toBe(2);
  });
});
