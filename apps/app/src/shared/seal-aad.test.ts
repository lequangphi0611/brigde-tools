import { describe, expect, it } from "vitest";
import type { SealContext } from "./ports/secret-cipher.port.ts";
import { InvalidSealContextError, sealAad } from "./seal-aad.ts";

const ctx = (namespace: string, field: string, subject: string): SealContext => ({ kind: { namespace, field }, subject });

describe("087 sealAad: AAD bt-<namespace>:v1:<field>:<subject>", () => {
  it("ngữ cảnh AI ra đúng byte AAD của 067", () => {
    expect(sealAad(ctx("ai", "token", "app"))).toBe("bt-ai:v1:token:app");
    expect(sealAad(ctx("ai", "token", "user:7"))).toBe("bt-ai:v1:token:user:7");
    expect(sealAad(ctx("ai", "base_url", "app"))).toBe("bt-ai:v1:base_url:app");
  });

  it("AC-4 ngữ cảnh AI hiện có (token/base_url × app, user:<id>) đều hợp lệ", () => {
    for (const field of ["token", "base_url"]) for (const subject of ["app", "user:1", "user:123456789"]) expect(() => sealAad(ctx("ai", field, subject))).not.toThrow();
  });

  it("biên hợp lệ: namespace 32 ký tự có '-', field 32 ký tự có '_', subject 128 ký tự ASCII nhìn thấy được", () => {
    expect(sealAad(ctx(`a${"-".repeat(30)}9`, `f${"_".repeat(31)}`, "~".repeat(128)))).toBe(`bt-a${"-".repeat(30)}9:v1:f${"_".repeat(31)}:${"~".repeat(128)}`);
  });

  it("ngữ cảnh khác nhau cho AAD khác nhau (loại, field, chủ thể)", () => {
    const all = [ctx("test-a", "secret", "user:7"), ctx("test-b", "secret", "user:7"), ctx("test-a", "other", "user:7"), ctx("test-a", "secret", "user:8"), ctx("ai", "token", "user:7")].map(sealAad);
    expect(new Set(all).size).toBe(all.length);
  });

  it.each([
    ["namespace rỗng", ctx("", "token", "app"), "namespace"],
    ["namespace có ':'", ctx("a:b", "token", "app"), "namespace"],
    ["namespace chữ hoa", ctx("Ai", "token", "app"), "namespace"],
    ["namespace có khoảng trắng", ctx("a i", "token", "app"), "namespace"],
    ["namespace dài 33", ctx(`a${"b".repeat(32)}`, "token", "app"), "namespace"],
    ["namespace bắt đầu bằng số", ctx("1ai", "token", "app"), "namespace"],
    ["field rỗng", ctx("ai", "", "app"), "field"],
    ["field có ':'", ctx("ai", "to:ken", "app"), "field"],
    ["field có '-'", ctx("ai", "base-url", "app"), "field"],
    ["field dài 33", ctx("ai", `t${"o".repeat(32)}`, "app"), "field"],
    ["subject rỗng", ctx("ai", "token", ""), "subject"],
    ["subject có khoảng trắng", ctx("ai", "token", "user 7"), "subject"],
    ["subject có ký tự điều khiển", ctx("ai", "token", "user:7\n"), "subject"],
    ["subject có ký tự ngoài ASCII", ctx("ai", "token", "người"), "subject"],
    ["subject dài 129", ctx("ai", "token", "a".repeat(129)), "subject"],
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
