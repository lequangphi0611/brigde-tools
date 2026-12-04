import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { StdinConfirm } from "./stdin-confirm.ts";

async function answer(input: string | null): Promise<{ result: boolean; out: string }> {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  let out = "";
  stdout.on("data", (c: Buffer) => (out += String(c)));
  const pending = new StdinConfirm(stdin, stdout).ask("Deploy file này? (y/N) ");
  if (input === null) stdin.end();
  else stdin.end(input);
  return { result: await pending, out };
}

describe("StdinConfirm", () => {
  it.each([["y\n", true], ["Y\r\n", true], ["YES\n", true], [" yes \n", true], ["n\n", false], ["\n", false], ["yess\n", false], ["có\n", false]])("%j -> %s", async (input, expected) => {
    expect((await answer(input)).result).toBe(expected);
  });
  it("EOF không có dòng nào -> false; câu hỏi được in ra", async () => {
    const r = await answer(null);
    expect(r.result).toBe(false);
    expect(r.out).toBe("Deploy file này? (y/N) ");
  });
});
