import { describe, expect, it } from "vitest";
import { PnpmPackageManager } from "./pnpm-package-manager.ts";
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
      pnpmPath: "p",
      run: async () => ({ code: 0, stdout: "", stderr: "" }),
      appendLog: () => {
        throw new Error("EACCES");
      },
    });
    expect(await throwing.install("d", "l")).toEqual({ ok: true });
  });
});
