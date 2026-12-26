import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FakeDistroStatus } from "../../test-harness/fake-distro-status.ts";
import { FakeSessionFiles } from "../../test-harness/fake-session-files.ts";
import { jsonl, metadata, prompt, toolResult, toolUse, typedPrompt } from "../../contexts/session-reading/domain/testing/transcript-samples.ts";
import { runSessionScanSafely, type RunSessionScanOptions } from "./run-session-scan.ts";

const WSL = "\\\\wsl.localhost\\BIMATdistro\\home\\BIMATten\\.claude\\projects";
const WIN = "C:\\Users\\BIMATten\\.claude\\projects";
const TODAY = Date.parse("2026-12-26T00:00:00Z");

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
      expect.stringMatching(/^SOURCE s2 env=windows status=ok/),
      ...Array.from({ length: 8 }, () => expect.stringMatching(/^[A-Z]+ s2 /) as string),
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
    expect(r).toMatchObject({ code: 130, out: "session-scan ABORTED\n" });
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
    expect(r.lines).toEqual(["DISTRO s1 state=unknown", "PATH s1 env=wsl status=ok projects=1 ms=0", "PATH s2 env=windows status=no_access ms=0", "PARTIAL sources=2 good=1 ms=0"]);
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
    expect(await scan(["--path", WSL], { files: boom })).toMatchObject({ code: 1, lines: ["DISTRO s1 state=unknown", "FAIL internal"] });
  });

  it("chạy thật bằng process con, không TTY, không cần app hay cấu hình (AC-11)", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "session-scan-"));
    try {
      await mkdir(path.join(root, "projects", "p"), { recursive: true });
      await writeFile(path.join(root, "projects", "p", "aaaaaaaa-0000-4000-8000-000000000000.jsonl"), jsonl(prompt("a", { timestamp: new Date().toISOString() })));
      const main = fileURLToPath(new URL("./main.ts", import.meta.url));
      const r = await new Promise<{ code: number; out: string }>((resolve) => {
        const child = execFile(process.execPath, ["--import", "tsx", main, "--path", root], { env: { ...process.env, APP_ADAPTERS: "" } }, (e, out) => resolve({ code: typeof e?.code === "number" ? e.code : 0, out }));
        child.stdin?.end();
      });
      expect(r.out).toContain("status=ok");
      expect(r.out).toMatch(/session-scan OK sources=1 good=1 ms=\d+\n$/);
      expect(r.out).not.toContain(root);
      expect(r.code).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
});
