import { describe, expect, it } from "vitest";
import { PnpmPackageManager, resolveCmdPath } from "./pnpm-package-manager.ts";
import type { RunProcess } from "./run-process.ts";

function setup(code: number | null, stdout = "", stderr = "") {
  const appended: Array<[string, string]> = [];
  const calls: Array<{ exe: string; args: readonly string[]; cwd?: string | undefined }> = [];
  const run: RunProcess = async (exe, args, options) => {
    calls.push({ exe, args, cwd: options?.cwd });
    return { code, stdout, stderr };
  };
  return { calls, appended, pm: new PnpmPackageManager({ nodePath: "C:\\node\\node.exe", pnpmPath: "C:\\pnpm\\pnpm.cjs", run, appendLog: (f, t) => void appended.push([f, t]) }) };
}

describe("PnpmPackageManager", () => {
  it("install = node <npm_execpath> install --frozen-lockfile trong dir, không shell", async () => {
    const { calls, pm } = setup(0);
    expect(await pm.install("C:\\rel", "C:\\log\\install.log")).toEqual({ ok: true });
    expect(calls[0]).toEqual({ exe: "C:\\node\\node.exe", args: ["C:\\pnpm\\pnpm.cjs", "install", "--frozen-lockfile"], cwd: "C:\\rel" });
  });
  it("build = pnpm build; lỗi trả ok:false kèm exitCode", async () => {
    const { calls, pm } = setup(7);
    expect(await pm.build("C:\\rel", "C:\\log\\install.log")).toEqual({ ok: false, exitCode: 7 });
    expect(calls[0]!.args).toEqual(["C:\\pnpm\\pnpm.cjs", "build"]);
  });
  it("không spawn được (code null) -> ok:false", async () => {
    expect(await setup(null).pm.build("d", "l")).toEqual({ ok: false, exitCode: null });
  });
  it("ghi stdout/stderr và mã thoát vào install.log; lỗi ghi log bị nuốt", async () => {
    const { appended, pm } = setup(7, "out\n", "err\n");
    await pm.build("C:\\rel", "C:\\log\\install.log");
    expect(appended).toEqual([["C:\\log\\install.log", "$ pnpm build (cwd=C:\\rel)\nout\nerr\n[exit=7]\n"]]);
    const throwing = new PnpmPackageManager({
      nodePath: "n",
      pnpmPath: "p.cjs",
      run: async () => ({ code: 0, stdout: "", stderr: "" }),
      appendLog: () => {
        throw new Error("EACCES");
      },
    });
    expect(await throwing.install("d", "l")).toEqual({ ok: true });
  });
  it("npm_execpath .exe: spawn thẳng, không qua node", async () => {
    const calls: Array<{ exe: string; args: readonly string[] }> = [];
    const pm = new PnpmPackageManager({
      nodePath: "C:\\node\\node.exe",
      pnpmPath: "C:\\pnpm\\pnpm.exe",
      run: async (exe, args) => {
        calls.push({ exe, args });
        return { code: 0, stdout: "", stderr: "" };
      },
      appendLog: () => {},
    });
    await pm.install("d", "l");
    expect(calls).toEqual([{ exe: "C:\\pnpm\\pnpm.exe", args: ["install", "--frozen-lockfile"] }]);
  });
  it("không có npm_execpath hợp lệ (rỗng hoặc .cmd): cmd.exe /d /s /c pnpm <đối số cố định> trong dir, ghi log như cũ", async () => {
    for (const pnpmPath of ["", "C:\\pnpm\\pnpm.cmd"]) {
      const calls: Array<{ exe: string; args: readonly string[]; cwd?: string | undefined }> = [];
      const appended: string[] = [];
      const pm = new PnpmPackageManager({
        nodePath: "C:\\node\\node.exe",
        pnpmPath,
        cmdPath: "C:\\Windows\\System32\\cmd.exe",
        run: async (exe, args, options) => {
          calls.push({ exe, args, cwd: options?.cwd });
          return { code: 9009, stdout: "", stderr: "" };
        },
        appendLog: (_f, t) => void appended.push(t),
      });
      expect(await pm.install("C:\\rel", "l")).toEqual({ ok: false, exitCode: 9009 });
      await pm.build("C:\\rel", "l");
      expect(calls).toEqual([
        { exe: "C:\\Windows\\System32\\cmd.exe", args: ["/d", "/s", "/c", "pnpm install --frozen-lockfile"], cwd: "C:\\rel" },
        { exe: "C:\\Windows\\System32\\cmd.exe", args: ["/d", "/s", "/c", "pnpm build"], cwd: "C:\\rel" },
      ]);
      expect(appended[0]).toContain("[exit=9009]");
    }
  });
});

describe("resolveCmdPath", () => {
  it("dùng ComSpec tuyệt đối", () => {
    expect(resolveCmdPath({ ComSpec: "D:\\Win\\System32\\cmd.exe" })).toBe("D:\\Win\\System32\\cmd.exe");
  });
  it("không có ComSpec hợp lệ: <SystemRoot>\\System32\\cmd.exe, rồi C:\\Windows", () => {
    expect(resolveCmdPath({ ComSpec: "cmd.exe", SystemRoot: "E:\\WINNT" })).toBe("E:\\WINNT\\System32\\cmd.exe");
    expect(resolveCmdPath({})).toBe("C:\\Windows\\System32\\cmd.exe");
  });
});
