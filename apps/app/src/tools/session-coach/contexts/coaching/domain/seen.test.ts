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
  const one = (c: Parameters<typeof command>[1], items = run()) => seen(items, { facts: { workMs: 74 * MIN, commands: [command("pnpm test", c)] } });

  it("một lệnh: tổng, số lần, vòng đỏ, và so với session khác", () => {
    const m = one({ reds: 6, longestLoop: 5, others: 7, othersSlow: 3, othersRed: 2 });
    expect(m.seen).toEqual([
      "Chờ `pnpm test` tổng 24 phút: chạy 6 lần, đỏ 6 lần. Số phút này có thể gồm cả lúc chờ bạn duyệt quyền.",
      "Có một vòng đỏ 5 lần: đỏ, sửa, chạy lại đúng lệnh đó. 2 session khác cùng dự án cũng có vòng đỏ từ 3 lần với lệnh này.",
      "3 trong 7 session khác cùng dự án có chạy lệnh này cũng chờ từ 5 phút trở lên.",
      "Cả session dài 1 giờ 14 phút, không kể lúc nghỉ.",
    ]);
    expect([m.repeated, m.recheck]).toEqual([true, "số lần `pnpm test` đỏ rồi phải chạy lại ở vài session sau có giảm không"]);
    expect(one({}).recheck).toBe("số phút chờ `pnpm test` ở vài session sau có giảm không");
  });

  it("chỉ nói \"cũng\" khi session này đúng là như vậy", () => {
    const m = one({ waitMs: 4 * MIN, reds: 0, others: 4, othersSlow: 4, othersRed: 4 });
    expect(m.seen.join()).not.toContain("cũng");
    expect(m.seen).toContain("Session này chờ chưa tới 5 phút; 4 trong 4 session khác cùng dự án có chạy lệnh này thì chờ lâu hơn mức đó.");
    expect(m.repeated).toBe(false);
    // So trên số đã in: 4,8 phút in là "5 phút" thì không được nói "chưa tới 5 phút".
    const near = one({ waitMs: 4.8 * MIN, others: 4, othersSlow: 4 }).seen.join(" ");
    expect(near).toContain("tổng 5 phút");
    expect(near).not.toContain("chưa tới 5 phút");
  });

  it("lặp lại nghĩa là cùng một chuyện ở từ 3 session", () => {
    expect(one({ others: 9, othersSlow: 2 }).repeated).toBe(true);
    expect(one({ others: 9, othersSlow: 1 }).repeated).toBe(false);
    // Đỏ ba lần ở ba phần khác nhau không phải là một vòng đỏ.
    expect(one({ waitMs: 4 * MIN, reds: 3, longestLoop: 1, others: 9, othersRed: 9 }).repeated).toBe(false);
    expect(one({ waitMs: 4 * MIN, reds: 3, longestLoop: 3, others: 9, othersRed: 2 }).repeated).toBe(true);
  });

  it("chưa có gì để so thì nói vậy; lệnh bị chặn hết vẫn có số", () => {
    expect(one({}).seen).toContain("Chưa có session khác nào cùng dự án chạy lệnh này để so.");
    expect(one({ others: 4 }).seen).toContain("4 session khác cùng dự án có chạy lệnh này, không session nào chờ từ 5 phút trở lên.");
    expect(one({ runs: 0, stopped: 3, waitMs: 6 * MIN }).seen[0]).toContain("tổng 6 phút: không chạy được lần nào, 3 lần bị chặn hoặc bị từ chối.");
  });

  it("nhãn gom nhiều lệnh không tên thì không so với session khác", () => {
    const m = seen(run("other"), { facts: { commands: [command("other", { others: 9, othersSlow: 9, longestLoop: 4, othersRed: 9 })] } });
    expect(m.repeated).toBe(false);
    expect(m.seen.join()).not.toContain("session khác");
    expect(m.seen[0]).toContain("các lệnh tool không nhận ra tên");
  });

  it("dẫn nhiều thứ thì xét thứ tốn nhiều phút nhất: thứ dẫn kèm không làm nó thành lặp lại", () => {
    const facts = { commands: [command("pnpm test", { waitMs: 6 * MIN, others: 9, othersSlow: 9 })], agents: [{ label: "agent-1", waitMs: 20 * MIN, runs: 2, others: 0, othersSlow: 0 }] };
    const m = seen([{ what: "agent", min: 20, label: "agent-1" }, ...run()], { facts });
    expect([m.repeated, m.recheck]).toEqual([false, "số phút chờ agent `agent-1` ở vài session sau có giảm không"]);
    expect(m.seen[0]).toBe("Chờ agent `agent-1` tổng 20 phút, gọi 2 lần.");
    expect(m.seen[2]).toContain("Chờ `pnpm test` tổng 6 phút");
  });

  it("agent và tool khác", () => {
    const agent = (o: object) => seen([{ what: "agent", min: 9, label: "agent-1" }], { facts: { agents: [{ label: "agent-1", waitMs: 20 * MIN, runs: 2, others: 4, othersSlow: 2, ...o }] } });
    expect([agent({}).seen[1], agent({}).repeated]).toEqual(["2 trong 4 session khác cùng dự án có gọi agent này cũng chờ từ 10 phút trở lên.", true]);
    expect(agent({ waitMs: 9 * MIN }).repeated).toBe(false);
    expect(seen([{ what: "tool", min: 6, label: "web" }], {}).seen[0]).toBe("Chờ tool khác (web, MCP) ở các đoạn dưới đây: 6 phút. Chưa so được loại này với session khác.");
  });

  it("nhắc nhiều lần: đếm session, hai lời cùng một session chỉ tính một", () => {
    const words = (notes: ReadonlyArray<readonly [string, readonly number[], string?]>, evidence: string[]) => seen([{ by: "user", text: "nhớ chạy lint" }], { notes }, { kind: "repeated_correction", evidence });
    expect(words([["a", [1]], ["b", [1]]], ["d1", "n1", "n2"])).toEqual({ seen: ["Trong session này: 1 câu của bạn (d1).", "Ở session khác: 1 session có câu gần giống hoặc được AI coi là cùng ý (n1, n2)."], repeated: false, recheck: "bạn còn phải nhắc điều này ở vài session sau không" });
    expect(words([["a", [1, 2]]], ["d1", "n1"]).repeated).toBe(true);
    // AI chỉ dẫn câu trong session này, code tự thấy câu giống ở hai session khác.
    expect(words([["a", [1, 2], "d1"]], ["d1"]).repeated).toBe(true);
    expect(words([], ["d1"]).seen[1]).toBe("Không có câu nào ở session khác được dẫn ra, nên chưa biết có lặp lại không.");
  });
});
