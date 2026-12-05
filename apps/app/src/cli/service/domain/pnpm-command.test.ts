import { describe, expect, it } from "vitest";
import { pnpmCommand } from "./pnpm-command.ts";

describe("pnpmCommand", () => {
  it(".exe chạy trực tiếp", () => {
    expect(pnpmCommand("C:\\Users\\an\\AppData\\Local\\pnpm\\pnpm.exe")).toEqual({ viaNode: false });
    expect(pnpmCommand("C:\\P\\PNPM.EXE")).toEqual({ viaNode: false });
  });
  it(".js/.cjs/.mjs chạy bằng node", () => {
    for (const f of ["pnpm.cjs", "pnpm.js", "pnpm.MJS"]) expect(pnpmCommand(`C:\\x\\${f}`)).toEqual({ viaNode: true });
  });
  it("rỗng, thiếu, .cmd, lạ -> null", () => {
    for (const v of [undefined, "", "  ", "C:\\x\\pnpm.cmd", "C:\\x\\pnpm", "C:\\x\\pnpm.ps1"]) expect(pnpmCommand(v)).toBeNull();
  });
});
