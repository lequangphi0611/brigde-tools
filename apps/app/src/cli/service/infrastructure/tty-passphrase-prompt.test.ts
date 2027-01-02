import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { TtyPassphrasePrompt, type TtyInput } from "./tty-passphrase-prompt.ts";

class FakeTty extends EventEmitter implements TtyInput {
  isTTY = true;
  raw: boolean[] = [];
  setRawMode(raw: boolean): void {
    this.raw.push(raw);
  }
  setEncoding(): void {}
  resume(): void {}
  pause(): void {}
}

function setup() {
  const tty = new FakeTty();
  const written: string[] = [];
  const prompt = new TtyPassphrasePrompt(tty, { write: (t) => void written.push(t) });
  const type = async (...chunks: string[]) => {
    const answer = prompt.ask("Hỏi: ");
    for (const chunk of chunks) tty.emit("data", chunk);
    return answer;
  };
  return { tty, written, prompt, type };
}

describe("TtyPassphrasePrompt (180, AC-5)", () => {
  it("không in ra chữ nào đã gõ; trả lại chế độ thường và gỡ listener khi xong", async () => {
    const s = setup();
    expect(await s.type("m", "ật ", "khẩu 1\r", "thừa")).toEqual({ kind: "text", text: "mật khẩu 1" });
    expect(s.written).toEqual(["Hỏi: ", "\n"]);
    expect(s.tty.raw).toEqual([true, false]);
    expect(s.tty.listenerCount("data") + s.tty.listenerCount("end") + s.tty.listenerCount("close")).toBe(0);
  });

  it("phím xoá bỏ cả chữ có dấu tổ hợp (bộ gõ tiếng Việt); Ctrl+U xoá hết; phím mũi tên bị bỏ qua", async () => {
    const { type } = setup();
    expect(await type("a", "\u007f", "â", "e\u0302\u0323", "\u007f", "x\r")).toEqual({ kind: "text", text: "âx" });
    expect(await type("sai", "\u0015", "dung", "\u001b[D", "\n")).toEqual({ kind: "text", text: "dung" });
    expect(await type("\u007f", "a\r")).toEqual({ kind: "text", text: "a" });
  });

  it("Ctrl+C, Ctrl+D, hoặc Terminal đóng: thôi", async () => {
    for (const key of ["\u0003", "\u0004"]) expect(await setup().type("abc", key)).toEqual({ kind: "cancelled" });
    const { tty, prompt } = setup();
    const answer = prompt.ask("?");
    tty.emit("end");
    expect(await answer).toEqual({ kind: "cancelled" });
  });

  it("stdin không phải Terminal: no_terminal, không đọc gì", async () => {
    const s = setup();
    s.tty.isTTY = false;
    expect(await s.prompt.ask("?")).toEqual({ kind: "no_terminal" });
    expect(s.written).toEqual([]);
    expect(s.tty.listenerCount("data")).toBe(0);
  });
});
