import { describe, expect, it } from "vitest";
import { parseTrialArgv } from "./trial-args.ts";

const BASE = ["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "C0123ABCD", "--gateway", "a1b2c3d4"];

describe("đối số slack-memo-trial (172 AC-9)", () => {
  it("chạy: kênh, cửa sổ, dấu vân gateway, cách gọi, mặc định lookback 30, max-threads 200, max-minutes 15", () => {
    const r = parseTrialArgv([...BASE, "--channel", "G0456EFGH", "--call-name", " anh Phi ", "--call-name", "anh Phi", "--call-name", "PQ"]);
    if (r.kind !== "run") throw new Error(r.kind);
    expect(r.channels).toEqual(["C0123ABCD", "G0456EFGH"]);
    expect(r.gateway).toBe("a1b2c3d4");
    expect(r.callNames).toEqual(["anh Phi", "PQ"]);
    expect([r.window.lookbackDays, r.maxThreads, r.maxMinutes]).toEqual([30, 200, 15]);
  });

  it("--show-host chỉ đi với lần chạy; mặc định tắt (2026-12-24)", () => {
    const on = parseTrialArgv([...BASE, "--show-host"]);
    expect(on.kind === "run" && on.showHost).toBe(true);
    const off = parseTrialArgv(BASE);
    expect(off.kind === "run" && off.showHost).toBe(false);
    expect(parseTrialArgv(["--delete", "--show-host"])).toEqual({ kind: "usage" });
  });

  it("dấu vân gõ lại: bỏ khoảng trắng, chữ hoa thành chữ thường; sai dạng là usage", () => {
    const up = parseTrialArgv([...BASE.slice(0, 6), "--gateway", " A1B2C3D4 "]);
    expect(up.kind === "run" && up.gateway).toBe("a1b2c3d4");
    for (const g of ["a1b2c3", "a1b2c3d4e5", "zzzzzzzz", "https://x"]) expect(parseTrialArgv([...BASE.slice(0, 6), "--gateway", g]).kind).toBe("usage");
  });

  it("help, delete; thiếu cờ bắt buộc, cờ lạ (kể cả --token, --key), lặp cờ, quá 5 channel hay 5 cách gọi: usage", () => {
    expect(parseTrialArgv(["--help"]).kind).toBe("help");
    expect(parseTrialArgv(["--delete"]).kind).toBe("delete");
    expect(parseTrialArgv(BASE.slice(0, 6)).kind).toBe("usage");
    expect(parseTrialArgv([...BASE, "--token", "xoxp-1"]).kind).toBe("usage");
    expect(parseTrialArgv([...BASE, "--key", "sk"]).kind).toBe("usage");
    expect(parseTrialArgv([...BASE, "--gateway", "a1b2c3d4"]).kind).toBe("usage");
    expect(parseTrialArgv([...BASE, "--delete"]).kind).toBe("usage");
    const six = ["C0000001A", "C0000002A", "C0000003A", "C0000004A", "C0000005A"].flatMap((c) => ["--channel", c]);
    expect(parseTrialArgv([...BASE, ...six]).kind).toBe("usage");
    const names = ["a", "b", "c", "d", "e", "f"].flatMap((n) => ["--call-name", n]);
    expect(parseTrialArgv([...BASE, ...names]).kind).toBe("usage");
    expect(parseTrialArgv([...BASE, "--call-name", "x".repeat(41)]).kind).toBe("usage");
    expect(parseTrialArgv([...BASE, "--max-minutes", "0"]).kind).toBe("usage");
  });
});
