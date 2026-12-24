import { describe, expect, it } from "vitest";
import { parseSlackCheckArgv, readHiddenLine, type TtyInput } from "./slack-check-input.ts";

describe("đọc tham số slack-check (170 AC-7, AC-9)", () => {
  it("--reach đứng một mình; --help", () => {
    expect(parseSlackCheckArgv(["--reach"])).toEqual({ kind: "reach" });
    expect(parseSlackCheckArgv(["--", "--reach"])).toEqual({ kind: "reach" });
    expect(parseSlackCheckArgv(["--help"])).toEqual({ kind: "help" });
    expect(parseSlackCheckArgv(["--reach", "--from", "2026-11-03"])).toEqual({ kind: "usage" });
  });

  it("đo: channel, khoảng ngày, giá trị mặc định", () => {
    const r = parseSlackCheckArgv(["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "C01AAAAAAA", "--channel", "G01BBBBBBB"]);
    expect(r.kind).toBe("measure");
    if (r.kind !== "measure") return;
    expect(r.channels).toEqual(["C01AAAAAAA", "G01BBBBBBB"]);
    expect(r.window.lookbackDays).toBe(30);
    expect(r.maxThreads).toBe(200);
    expect(r.maxMinutes).toBe(15);
  });

  it("--show-host chỉ đi với chế độ đo", () => {
    const r = parseSlackCheckArgv(["--show-host", "--from", "2026-11-03", "--to", "2026-11-09", "--channel", "C01AAAAAAA"]);
    expect(r.kind === "measure" && r.showHost).toBe(true);
    const plain = parseSlackCheckArgv(["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "C01AAAAAAA"]);
    expect(plain.kind === "measure" && plain.showHost).toBe(false);
    expect(parseSlackCheckArgv(["--reach", "--show-host"])).toEqual({ kind: "usage" });
    expect(parseSlackCheckArgv(["--show-host", "--show-host", "--from", "2026-11-03", "--to", "2026-11-09", "--channel", "C01AAAAAAA"])).toEqual({ kind: "usage" });
  });

  it("sai cách dùng", () => {
    const base = ["--from", "2026-11-03", "--to", "2026-11-09"];
    const bad: string[][] = [
      [],
      base,
      [...base, "--channel", "general"],
      [...base, "--channel", "C01AAAAAAA", "--channel", "C01AAAAAAA"],
      [...base, ...["C01AAAAAA1", "C01AAAAAA2", "C01AAAAAA3", "C01AAAAAA4", "C01AAAAAA5", "C01AAAAAA6"].flatMap((c) => ["--channel", c])],
      ["--from", "2026-11-09", "--to", "2026-11-03", "--channel", "C01AAAAAAA"],
      ["--from", "2026-01-01", "--to", "2026-03-31", "--channel", "C01AAAAAAA"],
      [...base, "--channel", "C01AAAAAAA", "--lookback", "91"],
      [...base, "--channel", "C01AAAAAAA", "--max-threads", "0"],
      [...base, "--channel", "C01AAAAAAA", "--max-minutes", "121"],
      [...base, "--channel", "C01AAAAAAA", "--token", "xoxp-abc"],
      [...base, "--channel", "C01AAAAAAA", "--from", "2026-11-04"],
      [...base, "--channel"],
    ];
    for (const argv of bad) expect(parseSlackCheckArgv(argv), argv.join(" ")).toEqual({ kind: "usage" });
  });
});

function fakeTty(input: string): TtyInput & { raw: boolean[] } {
  const raw: boolean[] = [];
  let cb: ((c: string) => void) | undefined;
  return {
    raw,
    isTTY: true,
    setRawMode: (m) => void raw.push(m),
    setEncoding: () => {},
    resume: () => queueMicrotask(() => cb?.(input)),
    pause: () => {},
    on: (_e, f) => void (cb = f as (c: string) => void),
    removeListener: () => void (cb = undefined),
  };
}

describe("nhập không hiện chữ (170 AC-7)", () => {
  it("không ghi ký tự nào của giá trị ra output, xoá lùi được", async () => {
    let out = "";
    const v = await readHiddenLine(fakeTty("xoxp-abcX\u007f\r"), { write: (c) => void (out += c) }, "Token: ");
    expect(v).toBe("xoxp-abc");
    expect(out).toBe("Token: \n");
  });

  it("Ctrl+C trả null, tắt raw mode", async () => {
    const tty = fakeTty("ab\u0003");
    expect(await readHiddenLine(tty, { write: () => {} }, "")).toBeNull();
    expect(tty.raw).toEqual([true, false]);
  });
});
