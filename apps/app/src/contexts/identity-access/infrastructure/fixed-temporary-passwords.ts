import type { TemporaryPasswords } from "../application/temporary-passwords.port.ts";

/** Fake: trả lần lượt các mật khẩu cho trước (lần cuối lặp lại). Dùng ở test và harness e2e. */
export class FixedTemporaryPasswords implements TemporaryPasswords {
  private index = 0;
  constructor(private passwords: readonly string[]) {}
  set(...passwords: string[]): void {
    this.passwords = passwords;
    this.index = 0;
  }
  generate(): string {
    const p = this.passwords[Math.min(this.index, this.passwords.length - 1)];
    if (p === undefined) throw new Error("FixedTemporaryPasswords chưa có mật khẩu nào");
    this.index++;
    return p;
  }
}
