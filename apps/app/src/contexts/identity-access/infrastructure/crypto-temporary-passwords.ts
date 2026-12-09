import { randomInt } from "node:crypto";
import type { TemporaryPasswords } from "../application/temporary-passwords.port.ts";

/** Chữ thường và chữ số, bỏ `i l o 0 1` dễ nhầm: 31 ký tự. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 4;
const GROUP_LENGTH = 4;

/** Mật khẩu tạm 16 ký tự đều từ bảng 31 ký tự (≈ 79 bit), `crypto.randomInt` nên không lệch. */
export class CryptoTemporaryPasswords implements TemporaryPasswords {
  generate(): string {
    const groups: string[] = [];
    for (let g = 0; g < GROUPS; g++) {
      let group = "";
      for (let i = 0; i < GROUP_LENGTH; i++) group += ALPHABET[randomInt(ALPHABET.length)];
      groups.push(group);
    }
    return groups.join("-");
  }
}
