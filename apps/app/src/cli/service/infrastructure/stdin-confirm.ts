import readline from "node:readline";
import type { Readable, Writable } from "node:stream";
import type { Confirm } from "../confirm.port.ts";

/** Hỏi có/không: in câu hỏi, đọc một dòng. `y`/`yes` (không phân biệt hoa thường, bỏ khoảng trắng) → true; khác, rỗng, EOF → false. */
export class StdinConfirm implements Confirm {
  constructor(
    private readonly input: Readable = process.stdin,
    private readonly output: Writable = process.stdout,
  ) {}

  ask(question: string): Promise<boolean> {
    return new Promise((resolve) => {
      const rl = readline.createInterface({ input: this.input, terminal: false });
      let answered = false;
      rl.once("line", (line) => {
        answered = true;
        rl.close();
        resolve(/^(?:y|yes)$/i.test(line.trim()));
      });
      rl.once("close", () => {
        if (!answered) resolve(false);
      });
      this.output.write(question);
    });
  }
}
