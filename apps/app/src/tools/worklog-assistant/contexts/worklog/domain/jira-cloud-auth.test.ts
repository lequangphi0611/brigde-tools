import { describe, expect, it } from "vitest";
import type { JiraApiToken, JiraEmail } from "../../../shared/ports/jira-gateway.port.ts";
import { decodeJiraCloudSecret, encodeJiraCloudSecret, maskJiraApiToken, parseJiraApiToken, parseJiraEmail } from "./jira-cloud-auth.ts";
import { maskJiraPat, parseJiraPat } from "./jira-pat.ts";

const TOKEN = "e2e-cloud-mai-0123456789abcdefWXYZ";

describe("parseJiraEmail (102 D-4, AC-9)", () => {
  it.each([
    ["mai@example.test", "mai@example.test"],
    ["  mai@example.test \n", "mai@example.test"],
    ["Mai.Nguyen@Example.TEST", "Mai.Nguyen@Example.TEST"], // không đổi hoa thường
    ["a@b", "a@b"],
    ["nguyễn@ví-dụ.test", "nguyễn@ví-dụ.test"],
    ["x+tag@sub.example.test", "x+tag@sub.example.test"],
  ])("%j → ok %j", (raw, email) => {
    expect(parseJiraEmail(raw)).toEqual({ ok: true, email });
  });

  it("độ dài theo code point: 3 và 254 nhận, 2 và 255 từ chối", () => {
    expect(parseJiraEmail("a@b").ok).toBe(true);
    expect(parseJiraEmail("@b").ok).toBe(false);
    const at254 = `${"a".repeat(64)}@${"b".repeat(189)}`;
    expect([...at254].length).toBe(254);
    expect(parseJiraEmail(at254).ok).toBe(true);
    expect(parseJiraEmail(`a${at254}`).ok).toBe(false);
    // 254 code point nhưng nhiều hơn 254 đơn vị UTF-16 vẫn nhận.
    const astral = `${"𝒶".repeat(100)}@${"b".repeat(153)}`;
    expect([...astral].length).toBe(254);
    expect(parseJiraEmail(astral).ok).toBe(true);
  });

  it.each([
    ["rỗng", ""],
    ["không @", "mai example.test"],
    ["khoảng trắng giữa", "mai @example.test"],
    ["hai @", "mai@x@example.test"],
    ["phần trước rỗng", "@example.test"],
    ["phần sau rỗng", "mai@"],
    ["có dấu hai chấm", "a:b@example.test"],
    ["tab", "mai\t@example.test"],
    ["xuống dòng giữa", "mai@exa\nmple.test"],
    ["C0", "mai\u0001@example.test"],
    ["C1", "mai\u0085@example.test"],
    ["Cf đảo chiều", "mai‮@example.test"],
    ["zero-width", "ma​i@example.test"],
    ["khoảng trắng không ngắt", "mai @example.test"],
    ["khoảng trắng ideographic", "mai　@example.test"],
  ])("%s → không ok", (_name, raw) => {
    expect(parseJiraEmail(raw)).toEqual({ ok: false });
  });

  it("lỗi không mang giá trị", () => {
    expect(JSON.stringify(parseJiraEmail("a:secret-mail@example.test"))).toBe('{"ok":false}');
  });
});

describe("parseJiraApiToken, maskJiraApiToken (102 D-4, AC-9): cùng luật PAT", () => {
  it.each(["short", "", "x".repeat(513), "abc def ghijkl", "tokenwithéaccent", "  \n  ", TOKEN, ` ${TOKEN} `, "x".repeat(8), "x".repeat(512)])("%j giống parseJiraPat", (raw) => {
    const a = parseJiraApiToken(raw);
    const p = parseJiraPat(raw);
    expect(a.ok).toBe(p.ok);
    if (a.ok && p.ok) expect(a.apiToken as string).toBe(p.token as string);
  });

  it("lỗi không mang token", () => {
    expect(JSON.stringify(parseJiraApiToken("bad token value"))).toBe('{"ok":false}');
  });

  it("dạng che như maskJiraPat: …+4 ký tự cuối khi ≥ 16, ngắn hơn chỉ …", () => {
    expect(maskJiraApiToken(TOKEN as JiraApiToken)).toBe("…WXYZ");
    expect(maskJiraApiToken("12345678" as JiraApiToken)).toBe("…");
    for (const t of ["x".repeat(15), "x".repeat(16), TOKEN]) expect(maskJiraApiToken(t as JiraApiToken)).toBe(maskJiraPat(t as never));
  });
});

describe("encode/decodeJiraCloudSecret (102 D-5, AC-9)", () => {
  const secret = { email: "mai@example.test" as JiraEmail, apiToken: TOKEN as JiraApiToken };

  it("mã hoá thành JSON đúng hai khoá; giải lại được", () => {
    const plain = encodeJiraCloudSecret(secret);
    expect(plain).toBe(JSON.stringify({ email: "mai@example.test", apiToken: TOKEN }));
    expect(decodeJiraCloudSecret(plain)).toEqual(secret);
    expect(decodeJiraCloudSecret(JSON.stringify({ apiToken: TOKEN, email: "mai@example.test" }))).toEqual(secret);
  });

  it("trường thừa trong object nguồn không vào bản rõ", () => {
    const sneaky = { ...secret, flavor: "cloud", userId: 2 } as typeof secret;
    expect(JSON.parse(encodeJiraCloudSecret(sneaky))).toEqual({ email: "mai@example.test", apiToken: TOKEN });
  });

  it.each([
    ["JSON hỏng", "{oops"],
    ["mảng", JSON.stringify([secret])],
    ["null", "null"],
    ["chuỗi", JSON.stringify("x")],
    ["thiếu email", JSON.stringify({ apiToken: TOKEN })],
    ["thiếu apiToken", JSON.stringify({ email: "mai@example.test" })],
    ["thừa khoá", JSON.stringify({ email: "mai@example.test", apiToken: TOKEN, x: 1 })],
    ["email không phải chuỗi", JSON.stringify({ email: 1, apiToken: TOKEN })],
    ["apiToken không phải chuỗi", JSON.stringify({ email: "mai@example.test", apiToken: null })],
    ["email sai dạng", JSON.stringify({ email: "a:b@example.test", apiToken: TOKEN })],
    ["apiToken sai dạng", JSON.stringify({ email: "mai@example.test", apiToken: "short" })],
    ["email chưa chuẩn hoá", JSON.stringify({ email: " mai@example.test", apiToken: TOKEN })],
    ["apiToken chưa chuẩn hoá", JSON.stringify({ email: "mai@example.test", apiToken: `${TOKEN} ` })],
    ["PAT thuần (gói Server)", TOKEN],
  ])("%s → null", (_name, plain) => {
    expect(decodeJiraCloudSecret(plain)).toBeNull();
  });
});
