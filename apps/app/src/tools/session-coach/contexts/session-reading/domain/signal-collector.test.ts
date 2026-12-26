import { describe, expect, it } from "vitest";
import { SignalCollector, type Extraction, type IsExcluded } from "./signal-collector.ts";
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
  constructor(isExcluded?: IsExcluded) {
    this.collector = new SignalCollector(isExcluded);
  }
  add(e: SessionEvent, w: Where = {}): this {
    const at = w.at === undefined ? `2026-12-20T00:00:${String(this.n++ % 60).padStart(2, "0")}Z` : w.at;
    const header: LineHeader = { uuid: null, at: at === null ? null : Date.parse(at), sessionId: w.session === undefined ? S(1) : w.session, cwd: w.cwd ?? null, version: null, entrypoint: w.entrypoint ?? "cli", sidechain: false, forked: false };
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
    expect(x.counts.expectedKinds).toEqual([{ code: "unclassified", count: 6 }, { code: "env_missing", count: 2 }, { code: "module_not_found", count: 2 }]);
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
    const x = new Feed(({ project, cwd }) => project.startsWith("-khach") || cwd?.startsWith("/khach") === true).fail("a", "pnpm i", NO_PNPM, { project: "-khach-a" }).say("chạy test rồi commit và push lên", { project: "-khach-b" }).say("chạy test rồi commit và push lên", { project: "-cha", cwd: "/khach/a" }).done();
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
