import { describe, expect, it } from "vitest";
import { PARITY_USAGE, parseMaxTokens, parseModelOverride, parseParityArgv } from "./parity-args.ts";

describe("parseParityArgv (070 D-2, AC-6 phần argv)", () => {
  it("thư mục mẫu và các cờ hợp lệ; `--` của pnpm bị bỏ qua", () => {
    expect(parseParityArgv(["samples"])).toEqual({ ok: true, samplesDir: "samples" });
    expect(
      parseParityArgv(["--", "--config", "c.json", "samples", "--out", "out", "--model", "  corp/Other  ", "--max-tokens", "8192"]),
    ).toEqual({ ok: true, samplesDir: "samples", config: "c.json", out: "out", model: "corp/Other", maxTokens: 8192 });
  });

  it("--help / -h", () => {
    expect(parseParityArgv(["--help"])).toEqual({ help: true });
    expect(parseParityArgv(["samples", "-h"])).toEqual({ help: true });
  });

  it.each([
    ["không có đối số", []],
    ["chỉ `--`", ["--"]],
    ["cờ lạ", ["samples", "--verbose"]],
    ["--key", ["samples", "--key", "sk-test-TOKEN-070"]],
    ["--token", ["samples", "--token", "sk-test-TOKEN-070"]],
    ["--base-url", ["samples", "--base-url", "https://litellm.corp-test.local/gw"]],
    ["--key=…", ["samples", "--key=sk-test-TOKEN-070"]],
    ["--key trước --help", ["--key", "sk-test-TOKEN-070", "--help"]],
    ["hai thư mục mẫu", ["a", "b"]],
    ["cờ thiếu giá trị", ["samples", "--out"]],
    ["giá trị là cờ", ["samples", "--config", "--out", "x"]],
    ["cờ lặp lại", ["samples", "--model", "a", "--model", "b"]],
    ["thư mục rỗng", [""]],
    ["--model chứa ://", ["samples", "--model", "https://litellm.corp-test.local/gw"]],
    ["--model có ký tự điều khiển", ["samples", "--model", "corp/\u0007x"]],
    ["--model rỗng sau khi trim", ["samples", "--model", "   "]],
    ["--max-tokens 100", ["samples", "--max-tokens", "100"]],
    ["--max-tokens 64001", ["samples", "--max-tokens", "64001"]],
    ["--max-tokens không phải số nguyên", ["samples", "--max-tokens", "2048.5"]],
  ])("%s → usage", (_, argv) => {
    expect(parseParityArgv(argv)).toEqual({ usage: true });
  });

  it("kết quả usage không giữ giá trị bị từ chối", () => {
    const r = parseParityArgv(["samples", "--key", "sk-test-TOKEN-070"]);
    expect(JSON.stringify(r)).not.toContain("sk-test");
  });

  it("USAGE không gợi ý cờ nhận key hay base URL", () => {
    expect(PARITY_USAGE).not.toMatch(/--key|--token|--base-url/);
    expect(PARITY_USAGE).toContain("translate-parity");
  });
});

describe("parseModelOverride", () => {
  it("như parseAiKeyModel: trim, 1–200 code point, không ký tự điều khiển; thêm: không chứa ://", () => {
    expect(parseModelOverride(" corp/Fast-Alias@2 ")).toBe("corp/Fast-Alias@2");
    expect(parseModelOverride("あ".repeat(200))).toBe("あ".repeat(200));
    expect(parseModelOverride("𠮷".repeat(200))).toBe("𠮷".repeat(200));
    expect(parseModelOverride("a".repeat(201))).toBeUndefined();
    expect(parseModelOverride("")).toBeUndefined();
    expect(parseModelOverride("a\nb")).toBeUndefined();
    expect(parseModelOverride("a\u0085b")).toBeUndefined();
    expect(parseModelOverride("http://x")).toBeUndefined();
  });
});

describe("parseMaxTokens", () => {
  it("số nguyên thập phân 1024–64000", () => {
    expect(parseMaxTokens("1024")).toBe(1024);
    expect(parseMaxTokens("64000")).toBe(64000);
    expect(parseMaxTokens("8192")).toBe(8192);
    for (const bad of ["1023", "64001", "-2048", "+2048", "0x800", "2e3", "", " 2048", "2048 "]) expect(parseMaxTokens(bad)).toBeUndefined();
  });
});
