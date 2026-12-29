import { describe, expect, it } from "vitest";
import { checkFindings } from "./check-findings.ts";
import { measure } from "./seen.ts";
import { command, finding, sentDossier } from "./testing/sent-dossier.ts";

const MIN = 60_000;
type Items = Parameters<typeof sentDossier>[0];
function seen(items: Items, o: Parameters<typeof sentDossier>[1], f: Record<string, unknown> = {}) {
  const sent = sentDossier(items, o);
  const kept = checkFindings({ findings: [finding({ evidence: items.map((_, i) => `d${i + 1}`), ...f })] }, sent)?.kept[0];
  if (kept === undefined) throw new Error("bị loại");
  return measure(kept, sent);
}
const run = (label = "pnpm test"): Items => [{ what: "command", min: 4, label }];

describe("số trong phát hiện do code tính (203 AC-7)", () => {
  it("một lệnh: tổng, số lần, số đỏ, và so với session khác", () => {
    const m = seen(run(), { facts: { workMs: 60 * MIN, commands: [command("pnpm test", { reds: 5, others: 7, othersSlow: 3, othersRed: 2 })] } });
    expect(m.seen).toEqual([
      "Chờ `pnpm test` tổng 24 phút trong 1 giờ làm việc: chạy 6 lần, đỏ 5 lần. Số phút này có thể gồm cả lúc chờ bạn duyệt quyền.",
      "3 trong 7 session khác có chạy lệnh này cũng chờ nó từ 5 phút trở lên.",
      "2 session khác cũng có vòng đỏ từ 3 lần với lệnh này.",
    ]);
    expect([m.repeated, m.recheck]).toEqual([true, "số phút chờ `pnpm test` ở vài session sau có giảm không"]);
  });

  it("lặp lại nghĩa là cùng một chuyện: session này không chờ lâu thì session khác chờ lâu không tính", () => {
    const facts = (o: object) => ({ facts: { commands: [command("pnpm test", { waitMs: 4 * MIN, others: 9, othersSlow: 9, ...o })] } });
    expect(seen(run(), facts({})).repeated).toBe(false);
    expect(seen(run(), facts({ reds: 3, othersRed: 2 })).repeated).toBe(true);
    expect(seen(run(), facts({ waitMs: 5 * MIN })).repeated).toBe(true);
    expect(seen(run(), { facts: { commands: [command("pnpm test", { others: 1, othersSlow: 1 })] } }).repeated).toBe(false);
  });

  it("chưa có gì để so thì nói vậy", () => {
    expect(seen(run(), { facts: { commands: [command("pnpm test")] } }).seen).toContain("Chưa có session khác nào chạy lệnh này để so.");
    expect(seen(run(), { facts: { commands: [command("pnpm test", { others: 4 })] } }).seen).toContain("4 session khác có chạy lệnh này, không session nào chờ nó từ 5 phút trở lên.");
  });

  it("nhãn gom nhiều lệnh không tên thì không so với session khác", () => {
    const m = seen(run("other"), { facts: { commands: [command("other", { others: 9, othersSlow: 9 })] } });
    expect([m.seen.length, m.repeated]).toEqual([1, false]);
    expect(m.seen[0]).toContain("các lệnh tool không nhận ra tên");
  });

  it("agent và tool khác", () => {
    const a = seen([{ what: "agent", min: 20, label: "agent-1" }], { facts: { agent: { waitMs: 20 * MIN, runs: 2, others: 4, othersSlow: 2 } } });
    expect(a).toEqual({ seen: ["Chờ agent tổng 20 phút trong 20 phút làm việc, 2 lần gọi.", "2 trong 4 session khác có gọi agent cũng chờ từ 10 phút trở lên."], repeated: true, recheck: "số phút chờ agent ở vài session sau có giảm không" });
    expect(seen([{ what: "tool", min: 6, label: "web" }], {}).seen).toEqual(["Chờ tool khác (web, MCP) ở các đoạn dưới đây: 6 phút. Tool chưa so loại này với session khác."]);
  });

  it("nhắc nhiều lần: đếm session, hai lời cùng một session chỉ tính một", () => {
    const words = (notes: ReadonlyArray<readonly [string, readonly number[]]>, evidence: string[]) => seen([{ by: "user", text: "nhớ chạy lint" }], { notes }, { kind: "repeated_correction", evidence });
    expect(words([["a", [1]], ["b", [1]]], ["d1", "n1", "n2"])).toEqual({ seen: ["Trong session này: 1 câu của bạn (d1).", "Ở session khác: 1 session có câu được AI coi là cùng ý (n1, n2)."], repeated: false, recheck: "bạn còn phải nhắc điều này ở vài session sau không" });
    expect(words([["a", [1, 2]]], ["d1", "n1"]).repeated).toBe(true);
    expect(words([], ["d1"]).seen[1]).toBe("Chưa thấy câu cùng ý ở session khác.");
  });
});
