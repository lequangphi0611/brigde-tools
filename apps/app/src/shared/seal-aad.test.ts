import { describe, expect, it } from "vitest";
import type { SealContext } from "./ports/secret-cipher.port.ts";
import { InvalidSealContextError, sealAad } from "./seal-aad.ts";

const ctx = (namespace: string, field: string, subject: string): SealContext => ({ kind: { namespace, field }, subject });

describe("087 sealAad: AAD bt-<namespace>:v1:<field>:<subject>", () => {
  it("dựng đúng dạng bt-<namespace>:v1:<field>:<subject>; subject được có ':'", () => {
    expect(sealAad(ctx("test-a", "secret", "app"))).toBe("bt-test-a:v1:secret:app");
    expect(sealAad(ctx("test-a", "base_url", "user:7"))).toBe("bt-test-a:v1:base_url:user:7");
  });

  it("biên hợp lệ: namespace 32 ký tự có '-', field 32 ký tự có '_', subject 128 ký tự ASCII nhìn thấy được", () => {
    expect(sealAad(ctx(`a${"-".repeat(30)}9`, `f${"_".repeat(31)}`, "~".repeat(128)))).toBe(`bt-a${"-".repeat(30)}9:v1:f${"_".repeat(31)}:${"~".repeat(128)}`);
  });

  it("ngữ cảnh khác nhau cho AAD khác nhau (loại, field, chủ thể)", () => {
    const all = [ctx("test-a", "secret", "user:7"), ctx("test-b", "secret", "user:7"), ctx("test-a", "other", "user:7"), ctx("test-a", "secret", "user:8"), ctx("test-b", "secret", "user:7:x")].map(sealAad);
    expect(new Set(all).size).toBe(all.length);
  });

  it.each([
    ["namespace rỗng", ctx("", "token", "app"), "namespace"],
    ["namespace có ':'", ctx("test:a", "token", "app"), "namespace"],
    ["namespace chữ hoa", ctx("Test-a", "token", "app"), "namespace"],
    ["namespace có khoảng trắng", ctx("test a", "token", "app"), "namespace"],
    ["namespace dài 33", ctx(`a${"b".repeat(32)}`, "token", "app"), "namespace"],
    ["namespace bắt đầu bằng số", ctx("1test", "token", "app"), "namespace"],
    ["field rỗng", ctx("test-a", "", "app"), "field"],
    ["field có ':'", ctx("test-a", "to:ken", "app"), "field"],
    ["field có '-'", ctx("test-a", "base-url", "app"), "field"],
    ["field dài 33", ctx("test-a", `t${"o".repeat(32)}`, "app"), "field"],
    ["subject rỗng", ctx("test-a", "token", ""), "subject"],
    ["subject có khoảng trắng", ctx("test-a", "token", "user 7"), "subject"],
    ["subject có ký tự điều khiển", ctx("test-a", "token", "user:7\n"), "subject"],
    ["subject có ký tự ngoài ASCII", ctx("test-a", "token", "người"), "subject"],
    ["subject dài 129", ctx("test-a", "token", "a".repeat(129)), "subject"],
  ])("AC-4 %s: ném InvalidSealContextError(%s), thông điệp không chứa giá trị", (_n, c, part) => {
    try {
      sealAad(c);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidSealContextError);
      expect((e as InvalidSealContextError).part).toBe(part);
      expect((e as Error).message).toBe(`invalid_seal_context:${part}`);
    }
  });

  it("AC-4 ngữ cảnh thiếu kind (lỗi kiểu lúc chạy): ném InvalidSealContextError, không TypeError", () => {
    expect(() => sealAad({ subject: "app" } as unknown as SealContext)).toThrow(InvalidSealContextError);
  });
});
