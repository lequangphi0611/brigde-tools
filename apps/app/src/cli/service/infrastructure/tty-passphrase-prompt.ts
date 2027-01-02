import type { PassphraseAnswer, PassphrasePrompt } from "../passphrase-prompt.port.ts";

/** Phần của `process.stdin` cần dùng. */
export interface TtyInput {
  readonly isTTY?: boolean;
  setRawMode?(raw: boolean): unknown;
  setEncoding(encoding: "utf8"): unknown;
  on(event: "data", listener: (chunk: string) => void): unknown;
  on(event: "end" | "close", listener: () => void): unknown;
  off(event: "data", listener: (chunk: string) => void): unknown;
  off(event: "end" | "close", listener: () => void): unknown;
  resume(): unknown;
  pause(): unknown;
}

const CTRL_C = "\u0003";
const CTRL_D = "\u0004";
const CTRL_U = "\u0015";
const ESC = "\u001b";
const segmenter = new Intl.Segmenter("vi", { granularity: "grapheme" });

/** Bỏ một chữ cuối, kể cả chữ có dấu gõ dạng tổ hợp: bộ gõ tiếng Việt sửa chữ bằng phím xoá. */
function dropLast(text: string): string {
  return [...segmenter.segment(text)].slice(0, -1).map((s) => s.segment).join("");
}

/** Hỏi mật khẩu trên Terminal ở chế độ raw: không gì hiện ra khi gõ. Enter = xong, Ctrl+C hoặc Ctrl+D = thôi, Ctrl+U = xoá hết. */
export class TtyPassphrasePrompt implements PassphrasePrompt {
  constructor(
    private readonly input: TtyInput = process.stdin,
    private readonly output: { write(text: string): unknown } = process.stdout,
  ) {}

  ask(question: string): Promise<PassphraseAnswer> {
    const { input, output } = this;
    if (!input.isTTY || !input.setRawMode) return Promise.resolve({ kind: "no_terminal" });
    return new Promise((resolve) => {
      let text = "";
      const finish = (answer: PassphraseAnswer): void => {
        input.off("data", onData);
        input.off("end", onEnd);
        input.off("close", onEnd);
        input.setRawMode?.(false);
        input.pause();
        output.write("\n");
        resolve(answer);
      };
      const onEnd = (): void => finish({ kind: "cancelled" });
      const onData = (chunk: string): void => {
        // Phím mũi tên, Home…: chuỗi điều khiển, không phải chữ.
        if (chunk.startsWith(ESC)) return;
        for (const char of chunk) {
          if (char === "\r" || char === "\n") return finish({ kind: "text", text });
          if (char === CTRL_C || char === CTRL_D) return finish({ kind: "cancelled" });
          if (char === CTRL_U) text = "";
          else if (char === "\u007f" || char === "\b") text = dropLast(text);
          else if (char >= " ") text += char;
        }
      };
      output.write(question);
      input.setEncoding("utf8");
      input.setRawMode?.(true);
      input.on("data", onData);
      input.on("end", onEnd);
      input.on("close", onEnd);
      input.resume();
    });
  }
}
