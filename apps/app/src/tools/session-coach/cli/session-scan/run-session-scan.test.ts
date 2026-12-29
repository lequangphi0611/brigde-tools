import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FakeDistroStatus } from "../../test-harness/fake-distro-status.ts";
import { FakeSessionFiles } from "../../test-harness/fake-session-files.ts";
import { jsonl, metadata, prompt, toolResult, toolUse, typedPrompt } from "../../contexts/session-reading/domain/testing/transcript-samples.ts";
import { SECRET_SAMPLES } from "../../contexts/session-reading/domain/testing/secret-samples.ts";
import type { SignalReport } from "../../shared/signals/friction-signal.ts";
import type { ScanOutput } from "./scan-output.ts";
import { runSessionScanSafely, type RunSessionScanOptions } from "./run-session-scan.ts";

const WSL = "\\\\wsl.localhost\\BIMATdistro\\home\\BIMATten\\.claude\\projects";
const WIN = "C:\\Users\\BIMATten\\.claude\\projects";
const TODAY = Date.parse("2026-12-26T00:00:00Z");

class MemoryOutput implements ScanOutput {
  readonly files = new Map<string, string>();
  broken = false;
  async write(name: string, content: string): Promise<void> {
    if (this.broken) throw new Error("EACCES BIMAT");
    this.files.set(name, content);
  }
  async clear(): Promise<number> {
    if (this.broken) throw new Error("EACCES BIMAT");
    const n = this.files.size;
    this.files.clear();
    return n;
  }
}

interface Harness {
  readonly files?: FakeSessionFiles;
  readonly distros?: FakeDistroStatus;
  readonly o?: Partial<RunSessionScanOptions>;
}
async function scan(argv: string[], { files = new FakeSessionFiles(), distros = new FakeDistroStatus(), o = {} }: Harness = {}) {
  let out = "";
  let err = "";
  const code = await runSessionScanSafely({
    argv,
    platform: "win32",
    stdout: { write: (c) => void (out += c) },
    stderr: { write: (c) => void (err += c) },
    files,
    distros,
    output: new MemoryOutput(),
    hookSetting: async () => ({ status: "none" }),
    now: () => 0,
    today: () => TODAY,
    signal: new AbortController().signal,
    ...o,
  });
  return { code, out, err, lines: out.split("\n").filter((l) => l !== "").map((l) => l.replace(/^session-scan /, "")) };
}

/** Transcript có chuỗi đánh dấu ở mọi chỗ chứa chữ của người dùng. */
const marked = (at: string) =>
  jsonl(
    typedPrompt("BIMAT prompt", { cwd: "C:\\BIMATduan", gitBranch: "BIMATnhanh", sessionId: "BIMATsession" }),
    toolUse("BIMATid", "Bash", { command: "BIMAT lệnh" }),
    toolResult("BIMATid", "Exit code 127\nBIMAT: command not found", true),
    toolUse("t2", "mcp__BIMAT__x", {}),
    metadata("BIMAT-loai", { version: "BIMAT" }),
    metadata("loai-moi"),
    prompt("x", { entrypoint: "BIMAT-app", timestamp: at }),
    "BIMAT không phải json",
    JSON.stringify({ type: "user", message: "BIMAT" }),
  );

describe("session-scan (200)", () => {
  it("đọc theo thứ tự gõ, mỗi nguồn một nhóm dòng số đếm", async () => {
    const files = new FakeSessionFiles().file(`${WSL}\\BIMATp\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, marked("2026-12-21T00:00:00Z")).file(`${WIN}\\BIMATp\\bbbbbbbb-0000-4000-8000-000000000000.jsonl`, jsonl(prompt("a")));
    const distros = new FakeDistroStatus();
    distros.states.set("BIMATdistro", "stopped");
    const r = await scan(["--path", WSL, "--path", WIN], { files, distros });
    expect(r.code).toBe(0);
    expect(r.lines).toEqual([
      "HOOK_SETTING status=none rules=0",
      "DISTRO s1 state=stopped",
      "SOURCE s1 env=wsl status=ok days=30",
      "TIME s1 listMs=0 readMs=0 mib=0.0",
      "FILES s1 sessions=1 subagents=0 old=0 orphaned=0 other=0 links=0 failed=none",
      "SESSIONS s1 sessions=1 from=2026-12-20 to=2026-12-21 activeDays=2 forkedFiles=0",
      "ENTRYPOINTS s1 cli=1",
      "PROMPTS s1 marked=1 inferred=1 queued=0 machine=0 slashCommands=0 viaSdk=0",
      "TOOLS s1 bash=1 powershell=0 other=1 results=1 unlinked=0 repeatedIds=0 shellErrors=1 shellErrorsWithExitCode=1",
      "LINES s1 total=9 messages=5 metadata=0 copied=0 older=0 unknownType=2 badShape=1 badJson=1 tooLong=0 partialTails=0",
      "VERSION s1 v=2.1.358 lines=7 unknownType=0 badShape=1 badJson=1",
      "VERSION s1 v=other lines=2 unknownType=2 badShape=0 badJson=0",
      "UNKNOWN_TYPE s1 type=loai-moi lines=1",
      "UNKNOWN_TYPE s1 type=other lines=1",
      "BAD_SHAPE s1 reason=no_message lines=1",
      "SIGNALS s1 rules=2 shellCommands=1 errors=1 noExitCode=0 probes=0 expected=0 signals=1 unclassified=0 unnamed=1 hidden=0 backgrounded=0",
      "NO_EXIT_CODE s1 hook=0 permission=0 invalidInput=0 userRefused=0 cancelled=0 other=0",
      "HOOKS s1 rules=0 passed=0 failed=0 blocked=0 unclear=0 unsorted=0 failedSignals=0 ungrouped=0",
      "ERROR_KIND s1 kind=command_not_found errors=1 sessions=1 patterns=0 candidates=0",
      "PROMPT_GROUPS s1 typed=2 viaSdk=0 short=1 duplicates=0 overCap=0 withheld=0",
      "REPEATED s1 kind=shell sessions2=0 sessions3to5=0 sessions6to10=0 over10=0",
      "REPEATED s1 kind=prompt sessions2=0 sessions3to5=0 sessions6to10=0 over10=0",
      "REPEATED s1 kind=prompt_sdk sessions2=0 sessions3to5=0 sessions6to10=0 over10=0",
      "G1 s1 candidates=0 shell=0 prompt=0 enough=no",
      expect.stringMatching(/^SOURCE s2 env=windows status=ok/),
      ...Array.from({ length: 16 }, () => expect.stringMatching(/^[A-Z0-9_]+ s2 /) as string),
      "OK sources=2 good=2 ms=0",
    ]);
  });

  it("một đường dẫn bị từ chối thì không chạm hệ file cho nguồn nào (AC-1)", async () => {
    const files = new FakeSessionFiles().file(`${WIN}\\p\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, "x");
    const distros = new FakeDistroStatus();
    const r = await scan(["--path", WIN, "--path", "\\\\BIMATmay\\share\\x"], { files, distros });
    expect(r).toMatchObject({ code: 2, lines: ["PATH_REJECTED index=2 reason=network_path"] });
    expect(files.calls).toEqual([]);
    expect(distros.asked).toEqual([]);
  });

  it("đường dẫn bị từ chối: nói sai ở đâu và mẫu đúng, không in lại chữ đã gõ; mất dấu ở đầu thì tự thêm (200 AC-1)", async () => {
    const cases: Array<[string, string]> = [["~/BIMAT", "win32"], ["BIMAT\\x", "win32"], ["/home/BIMAT/x", "win32"], ["\\\\BIMAT\\x", "win32"], ["\\\\?\\C:\\BIMAT", "win32"], ["C:\\BIMAT\\..\\x", "win32"], ["C:\\BIMAT?", "win32"], ["C:\\", "win32"], ["\\\\wsl.localhost\\BI MAT\\x", "win32"], [" ", "win32"], [`C:\\${"BIMAT".repeat(300)}`, "win32"], ["C:\\BIMAT", "darwin"], ["BIMAT/x", "linux"]];
    for (const [raw, platform] of cases) {
      const r = await scan(["--path", raw], { o: { platform } });
      expect(r).toMatchObject({ code: 2, lines: [expect.stringMatching(/^PATH_REJECTED index=1 reason=[a-z_]+$/)] });
      expect(r.err).toMatch(/^Đường dẫn thứ 1 \S.*\n {2}Mẫu đúng:\n.*\.claude\/projects"/);
      expect(r.err).not.toContain("BIMAT");
    }
    const files = new FakeSessionFiles().file(`${WSL}\\p\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, "x");
    const fixed = await scan(["--check-path", "--path", WSL.slice(1)], { files });
    expect(fixed).toMatchObject({ code: 0, err: "" });
    expect(fixed.lines.slice(0, 2)).toEqual(["PATH_REPAIRED index=1 reason=leading_separator", "HOOK_SETTING status=none rules=0"]);
  });

  it("nguồn lỗi không chặn nguồn sau; exit 1 (AC-8)", async () => {
    const files = new FakeSessionFiles().file(`${WIN}\\p\\bbbbbbbb-0000-4000-8000-000000000000.jsonl`, jsonl(prompt("a")));
    const r = await scan(["--path", WSL, "--path", WIN], { files });
    expect(r.code).toBe(1);
    expect(r.lines.filter((l) => l.startsWith("SOURCE"))).toEqual(["SOURCE s1 env=wsl status=not_found days=30", "SOURCE s2 env=windows status=ok days=30"]);
    expect(r.lines.at(-1)).toBe("PARTIAL sources=2 good=1 ms=0");
  });

  it("hết giờ: nguồn đang đọc là deadline, nguồn sau not_read (AC-10)", async () => {
    let t = 0;
    const files = new FakeSessionFiles().file(`${WSL}\\p\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, jsonl(prompt("a"))).file(`${WIN}\\p\\bbbbbbbb-0000-4000-8000-000000000000.jsonl`, jsonl(prompt("a")));
    files.beforeChunk = () => void (t = 60_000);
    const r = await scan(["--path", WSL, "--path", WIN, "--max-minutes", "1"], { files, o: { now: () => t } });
    expect(r.code).toBe(1);
    expect(r.lines).toContain("SOURCE s1 env=wsl status=deadline days=30");
    expect(r.lines).toContain("SOURCE s2 env=windows status=not_read");
    expect(r.lines.at(-1)).toMatch(/^PARTIAL/);
  });

  it("Ctrl+C dừng ngay cả khi thao tác file đang treo, không in gì sau đó (AC-10)", async () => {
    const c = new AbortController();
    const files = new FakeSessionFiles().file(`${WIN}\\p\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, "x");
    let release = (): void => {};
    files.info = () => new Promise((resolve) => { release = () => resolve({ size: 1, mtimeMs: TODAY }); setTimeout(() => c.abort(), 5); });
    const r = await scan(["--path", WIN], { files, o: { signal: c.signal } });
    release();
    await new Promise((x) => setTimeout(x, 20));
    expect(r).toMatchObject({ code: 130, out: "session-scan HOOK_SETTING status=none rules=0\nsession-scan ABORTED\n" });
  });

  it("tiến độ ở stderr, mỗi 5 giây", async () => {
    let t = 0;
    const files = new FakeSessionFiles();
    for (const n of ["a", "b", "c"]) files.file(`${WIN}\\p\\${n.repeat(8)}-0000-4000-8000-000000000000.jsonl`, jsonl(prompt(n)));
    files.chunkBytes = 100_000;
    files.beforeChunk = () => void (t += 3_000);
    expect((await scan(["--path", WIN], { files, o: { now: () => t } })).err).toBe("session-scan PROGRESS s1 files=2/3\n");
  });

  it("--check-path chỉ mở thư mục, không đọc file", async () => {
    const files = new FakeSessionFiles().file(`${WSL}\\p\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, "x").fail(WIN, "no_access");
    const r = await scan(["--check-path", "--path", WSL, "--path", WIN], { files });
    expect(r.lines).toEqual(["HOOK_SETTING status=none rules=0", "DISTRO s1 state=unknown", "PATH s1 env=wsl status=ok projects=1 ms=0", "PATH s2 env=windows status=no_access ms=0", "PARTIAL sources=2 good=1 ms=0"]);
    expect(files.calls.filter((c) => !c.startsWith("list "))).toEqual([]);
  });

  it("chỉ tính số ngày đã chọn", async () => {
    const files = new FakeSessionFiles().file(`${WIN}\\p\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, jsonl(prompt("a", { timestamp: "2026-12-10T00:00:00Z" }), prompt("b", { timestamp: "2026-12-25T00:00:00Z" })));
    expect((await scan(["--path", WIN, "--days", "7"], { files })).lines).toContainEqual(expect.stringContaining("from=2026-12-25 to=2026-12-25"));
  });

  it("sai cách dùng: hướng dẫn ở stderr, exit 2; --help exit 0", async () => {
    expect(await scan([])).toMatchObject({ code: 2, out: "", err: expect.stringContaining("Cách dùng") as string });
    expect(await scan(["--help"])).toMatchObject({ code: 0, err: "" });
  });

  it("mọi kết cục đều không lộ chuỗi của người dùng (AC-12)", async () => {
    const full = () => new FakeSessionFiles().file(`${WSL}\\BIMATp\\aaaaaaaa-0000-4000-8000-000000000000.jsonl`, marked("2026-12-21T00:00:00Z")).file(`${WSL}\\BIMATp\\bbbbbbbb-0000-4000-8000-000000000000.jsonl`, "BIMAT");
    const boom = full();
    boom.info = () => Promise.reject(new Error("ENOENT BIMAT"));
    const cases: Array<[string[], FakeSessionFiles]> = [
      [["--path", WSL], full()],
      [["--check-path", "--path", WSL], full()],
      [["--path", WSL], boom],
      ...(["not_found", "no_access", "timeout", "io_error"] as const).map((c): [string[], FakeSessionFiles] => [["--path", WSL], full().fail(WSL, c)]),
      [["--path", WSL], full().fail(`${WSL}\\BIMATp\\bbbbbbbb-0000-4000-8000-000000000000.jsonl`, "io_error")],
      [["--path", "\\\\BIMAT\\x\\y"], full()],
      [["--BIMAT", "x"], full()],
    ];
    for (const [argv, files] of cases) {
      const r = await scan(argv, { files });
      expect(r.out + r.err).not.toMatch(/BIMAT/i);
      expect(r.out + r.err).not.toBe("");
    }
    expect(await scan(["--path", WSL], { files: boom })).toMatchObject({ code: 1, lines: ["HOOK_SETTING status=none rules=0", "DISTRO s1 state=unknown", "FAIL internal"] });
  });

  describe("tín hiệu và file mẫu (201)", () => {
    const uuid = (n: number): string => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
    const NO_PNPM = "Exit code 127\n/bin/bash: line 1: pnpm: command not found";
    /** Ba session, mỗi session: một lỗi thiếu `pnpm`, một lỗi thiếu biến, một prompt giống nhau. */
    const repeated = (dir: string, files = new FakeSessionFiles()): FakeSessionFiles => {
      for (const n of [1, 2, 3]) {
        const o = { sessionId: uuid(n), timestamp: `2026-12-2${n}T00:00:00Z` };
        files.file(
          `${dir}\\BIMATp${n}\\${uuid(n)}.jsonl`,
          jsonl(typedPrompt(`chạy test rồi commit và push lên nhánh ${n}`, o), toolUse(`a${n}`, "Bash", { command: "pnpm install BIMAT" }, o), toolResult(`a${n}`, NO_PNPM, true, o), toolUse(`b${n}`, "Bash", { command: "node BIMAT.js" }, o), toolResult(`b${n}`, "Exit code 1\nBIMAT: APP_PORT is not set", true, o)),
        );
      }
      return files;
    };

    it("AC-9 ba mẫu ở ba session thì enough=yes; đọc thiếu hay khác 30 ngày thì unknown", async () => {
      expect((await scan(["--path", WIN], { files: repeated(WIN) })).lines).toContain("G1 s1 candidates=3 shell=2 prompt=1 enough=yes");
      expect((await scan(["--path", WIN, "--days", "20"], { files: repeated(WIN) })).lines).toContain("G1 s1 candidates=3 shell=2 prompt=1 enough=unknown");
      const partial = repeated(WIN).fail(`${WIN}\\BIMATp3\\${uuid(3)}.jsonl`, "io_error");
      expect((await scan(["--path", WIN], { files: partial })).lines).toContain("G1 s1 candidates=0 shell=0 prompt=0 enough=unknown");
    });

    it("AC-10 mặc định không ghi gì; --samples ghi file mẫu, --signals ghi file tín hiệu, mỗi nguồn một tên", async () => {
      const output = new MemoryOutput();
      await scan(["--path", WIN], { files: repeated(WIN), o: { output } });
      expect(output.files.size).toBe(0);
      const r = await scan(["--samples", "--signals", "--path", WSL, "--path", WIN], { files: repeated(WSL, repeated(WIN)), o: { output } });
      expect(r.code).toBe(0);
      expect([...output.files.keys()].map((n) => n.replace(/[0-9a-f]{6}/, "#"))).toEqual(["samples-wsl-#-20261226T000000.md", "signals-wsl-#.json", "samples-windows-#-20261226T000000.md", "signals-windows-#.json"]);
      expect(r.lines).toContainEqual(expect.stringMatching(/^SAMPLES s1 written=yes file=samples-wsl-[0-9a-f]{6}-20261226T000000\.md count=3$/));
      const [md = "", json = ""] = [...output.files.values()];
      expect(md).toContain("### 1. Lỗi shell: ");
      expect(md).toContain("- Tên: `APP_PORT`");
      expect(md).toContain("- Nội dung: `chạy test rồi commit và push lên nhánh 3`");
      expect(md).toContain(`2026-12-23 00:00 UTC, session \`${uuid(3)}\`, mã \`a3\``);
      expect(md).not.toContain("- **Chưa đủ lặp**");
      const report = JSON.parse(json) as SignalReport & { source: unknown };
      expect(report).toMatchObject({ version: 2, rulesVersion: 2, owner: "admin", source: { environment: "wsl", days: 30, status: "ok" } });
      expect(report.patterns.map((p) => p.sessions)).toEqual([3, 3, 3]);
      expect(md + json + r.out).not.toMatch(/BIMAT/i);
    });

    it("ghi hỏng: vẫn in số đếm, exit 1, không in thông điệp lỗi", async () => {
      const output = new MemoryOutput();
      output.broken = true;
      const r = await scan(["--samples", "--path", WIN], { files: repeated(WIN), o: { output } });
      expect(r.code).toBe(1);
      expect(r.lines).toContain("SAMPLES s1 written=no");
      expect(r.lines).toContainEqual(expect.stringMatching(/^G1 s1/));
      expect(await scan(["--delete-samples"], { o: { output } })).toMatchObject({ code: 1, lines: ["DELETED status=failed"], err: "" });
    });

    it("chạy lại không đè file mẫu đã chấm; file tín hiệu thì đè", async () => {
      const output = new MemoryOutput();
      for (const day of [0, 1]) await scan(["--samples", "--signals", "--path", WIN], { files: repeated(WIN), o: { output, today: () => TODAY + day * 86_400_000 } });
      expect([...output.files.keys()].map((n) => n.split("-")[0])).toEqual(["samples", "signals", "samples"]);
    });

    it("AC-13 khai câu của hook: file sai thì dừng trước khi đọc, không in lại chữ trong file; đúng thì tách được", async () => {
      const bad = new FakeSessionFiles();
      const r = await scan(["--path", WIN], { files: bad, o: { hookSetting: async () => ({ status: "invalid", reason: "json" }) } });
      expect(r).toMatchObject({ code: 2, lines: ["HOOK_SETTING status=invalid reason=json"], err: expect.stringContaining("hook-runs.json") as string });
      expect(bad.calls).toEqual([]);
      const files = new FakeSessionFiles().file(`${WIN}\\p\\${uuid(1)}.jsonl`, jsonl(
        ...["[BIMAT] make x: đạt", "[BIMAT] make x: hỏng", "BIMAT không cho push"].flatMap((t, i) => [toolUse(`h${i}`, "Bash", { command: "make x" }), toolResult(`h${i}`, `PreToolUse:Bash hook error: [/BIMAT/h.sh]: ${t}`, true)]),
      ));
      const ok = await scan(["--path", WIN], { files, o: { hookSetting: async () => ({ status: "ok", rules: [{ marker: "[BIMAT]", passed: ["đạt"], failed: ["hỏng"] }] }) } });
      expect(ok.lines).toContain("HOOK_SETTING status=ok rules=1");
      expect(ok.lines).toContain("HOOKS s1 rules=1 passed=1 failed=1 blocked=1 unclear=0 unsorted=0 failedSignals=0 ungrouped=0");
      expect(ok.lines).toContain("REFUSED s1 by=hook calls=1 sessions=1 patterns=1 repeated=0");
      expect(ok.lines).toContain("G1 s1 candidates=0 shell=0 prompt=0 enough=no");
      expect(ok.out + ok.err).not.toContain("BIMAT");
    });

    it("nguồn không có session nào thì không đè file của lần trước", async () => {
      const output = new MemoryOutput();
      await scan(["--samples", "--path", WIN], { files: repeated(WIN), o: { output } });
      const before = [...output.files];
      const r = await scan(["--samples", "--path", WIN], { files: new FakeSessionFiles().directory(WIN), o: { output } });
      expect(r.lines).toContain("SAMPLES s1 written=no reason=no_sessions");
      expect([...output.files]).toEqual(before);
      expect(before).toHaveLength(1);
    });

    it("AC-11 --delete-samples xoá và in số file, không đọc nguồn nào", async () => {
      const output = new MemoryOutput();
      await output.write("x", "");
      const files = new FakeSessionFiles();
      expect(await scan(["--delete-samples"], { files, o: { output } })).toMatchObject({ code: 0, lines: ["DELETED files=1"] });
      expect(await scan(["--delete-samples"], { files, o: { output } })).toMatchObject({ code: 0, lines: ["DELETED files=0"] });
      expect(files.calls).toEqual([]);
    });

    it("AC-7 bộ bí mật giả: không giá trị nào lọt ra màn hình hay file, dù ở prompt, lệnh, output hay tên biến", async () => {
      const files = new FakeSessionFiles();
      for (const n of [1, 2, 3]) {
        const o = { sessionId: uuid(n), timestamp: `2026-12-2${n}T00:00:00Z` };
        const lines = SECRET_SAMPLES.flatMap(({ prompt: text, value }, i) => {
          const id = `t${n}x${i}`;
          const bad = [`Exit code 1\n${text}`, `PreToolUse:Bash hook error: [/w/h.sh]: ${text}`, `Lạ: ${text}`, "Exit code 127\n/bin/bash: line 1: V: command not found", "Exit code 1\n/bin/bash: line 1: V: unbound variable", "Exit code 1\nenvironment variable V is not set", "Exit code 1\nKeyError: 'V' environ", "Exit code 1\nCannot find module 'V'"][(i + n) % 8] ?? "";
          return [typedPrompt(text, { ...o, timestamp: `2026-12-2${n}T00:00:${String(i).padStart(2, "0")}Z` }), toolUse(id, "Bash", { command: `V ${value} && curl -H "x: ${value}"` }, o), toolResult(id, bad.replace("V", value), true, o)];
        });
        files.file(`${WIN}\\p\\${uuid(n)}.jsonl`, jsonl(...lines));
      }
      const output = new MemoryOutput();
      const r = await scan(["--samples", "--signals", "--path", WIN], { files, o: { output } });
      const all = [r.out, r.err, ...output.files.values()].join("\n").normalize("NFKC").toLowerCase();
      expect(output.files.size).toBe(2);
      expect(r.lines).toContainEqual(expect.stringMatching(/^REPEATED s1 kind=prompt sessions2=0 sessions3to5=[1-9]/));
      expect(SECRET_SAMPLES.filter((s) => all.includes(s.value.normalize("NFKC").toLowerCase())).map((s) => s.name)).toEqual([]);
    });
  });

  it("chạy thật bằng process con, không TTY, không cần app hay cấu hình (AC-11)", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "session-scan-"));
    try {
      await mkdir(path.join(root, "projects", "p"), { recursive: true });
      await writeFile(path.join(root, "projects", "p", "aaaaaaaa-0000-4000-8000-000000000000.jsonl"), jsonl(prompt("a", { timestamp: new Date().toISOString() })));
      const main = fileURLToPath(new URL("./main.ts", import.meta.url));
      const r = await new Promise<{ code: number; out: string }>((resolve) => {
        const child = execFile(process.execPath, ["--import", "tsx", main, "--samples", "--path", root], { env: { ...process.env, APP_ADAPTERS: "", HOME: root, USERPROFILE: root } }, (e, out) => resolve({ code: typeof e?.code === "number" ? e.code : 0, out }));
        child.stdin?.end();
      });
      expect(r.out).toContain("status=ok");
      expect(r.out).toMatch(/session-scan OK sources=1 good=1 ms=\d+\n$/);
      expect(r.out).not.toContain(root);
      const [name = ""] = await readdir(path.join(root, ".session-coach"));
      expect(await readFile(path.join(root, ".session-coach", name), "utf8")).toContain("# Session Coach: 0 mẫu");
      expect(r.code).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
});
