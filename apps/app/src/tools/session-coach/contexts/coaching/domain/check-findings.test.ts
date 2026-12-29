import { describe, expect, it } from "vitest";
import { checkFindings, linesOf, readVerdicts } from "./check-findings.ts";
import { command, finding, sentDossier } from "./testing/sent-dossier.ts";

const test4 = (red = false) => ({ what: "command", min: 4, label: "pnpm test", red }) as const;
const check = (sent: ReturnType<typeof sentDossier>, ...findings: unknown[]) => checkFindings({ findings, note: "" }, sent);

describe("kiểm bằng chứng của từng phát hiện (203 AC-5)", () => {
  const sent = sentDossier([test4(), { by: "user", text: "đừng sửa file đó" }, { what: "user", min: 40 }, { what: "unknown", min: 30 }, { what: "claude", min: 9 }, { what: "command", min: 1, label: "make lint" }, { by: "claude", text: "vâng" }, { by: "user", text: null }], { notes: [["đừng sửa file đó", [1, 2]]] });

  it("giữ phát hiện có dòng làm chứng; mã viết kiểu nào cũng đọc được, mã không có thì bỏ", () => {
    const r = check(sent, finding({ evidence: ["[d1], d99", "d1"] }));
    expect(r?.dropped).toEqual([]);
    expect(r?.kept).toEqual([expect.objectContaining({ id: "f1", evidence: ["d1"], fix: { place: "claude_md", text: "Khi đang sửa, chạy `pnpm test <file>`." } })]);
  });

  it.each([
    ["dẫn dòng không có", { evidence: ["d99"] }, "no_evidence"],
    ["không dẫn dòng nào", { evidence: [] }, "no_evidence"],
    ["chỉ dẫn câu nói mà bảo là nghẽn", { evidence: ["d2"] }, "no_evidence"],
    ["chỉ có lúc Claude tự làm", { evidence: ["d5"] }, "no_evidence"],
    ["chỉ dựa vào lúc chờ user", { evidence: ["d3"] }, "waiting_for_user"],
    ["chỉ dẫn khoảng chưa rõ", { evidence: ["d4"] }, "mostly_unknown"],
    ["quá nhỏ", { evidence: ["d6"] }, "too_small"],
    ["lời sửa mà chỉ dẫn câu của Claude", { kind: "repeated_correction", evidence: ["d7"] }, "no_evidence"],
    ["lời sửa mà dẫn câu đã bị giữ lại", { kind: "repeated_correction", evidence: ["d8"] }, "no_evidence"],
    ["cách sửa có link", { fix: { place: "habit", text: "xem https://a.example" } }, "unsafe_fix"],
    ["link trong lời giải thích", { why: "theo https://a.example" }, "unsafe_fix"],
    ["loại lạ", { kind: "security" }, "bad_shape"],
    ["nơi sửa lạ", { fix: { place: "hook", text: "x" } }, "bad_shape"],
    ["không có cách sửa", { fix: { place: "habit", text: " " } }, "bad_shape"],
    ["không giải thích gì", { why: " " }, "bad_shape"],
    ["cách sửa dài quá", { fix: { place: "skill", text: "x".repeat(1_001) } }, "bad_shape"],
    ["link ghép lại sau khi làm sạch", { fix: { place: "habit", text: "ht```tps://a.example" } }, "unsafe_fix"],
    ["quyền ghép lại sau khi làm sạch", { fix: { place: "habit", text: "bypass«Permissions" } }, "unsafe_fix"],
    ["link trong tiêu đề, ghép lại sau khi bỏ thẻ", { title: "Nên xem trang evil<.>com trước" }, "unsafe_fix"],
    ["thiếu phần", { title: undefined }, "bad_shape"],
  ])("%s", (_name, change, reason) => expect(check(sent, finding(change))).toEqual({ kept: [], dropped: [reason] }));

  it("đỏ nhiều lần thì ngắn vẫn đáng nêu; tính cả các lần chạy khác của cùng lệnh", () => {
    const short = [{ what: "command", min: 1, label: "make lint" }] as const;
    expect(check(sentDossier(short, { facts: { commands: [command("make lint", { waitMs: 60_000, reds: 2 })] } }), finding())?.kept).toHaveLength(1);
    expect(check(sentDossier(short, { facts: { commands: [command("make lint", { waitMs: 9 * 60_000 })] } }), finding())?.kept).toHaveLength(1);
    expect(check(sentDossier(short, { facts: { commands: [command("make lint", { waitMs: 60_000 })] } }), finding())?.dropped).toEqual(["too_small"]);
  });

  it("đỏ một lần và ngắn thì không đáng nêu; câu giống ở session khác mà admin đã xoá thì không nối thêm", () => {
    const short = (reds: number) => check(sentDossier([{ what: "command", min: 2, label: "pnpm test", red: true }], { facts: { commands: [command("pnpm test", { waitMs: 120_000, reds })] } }), finding());
    expect([short(1)?.dropped, short(2)?.dropped]).toEqual([["too_small"], []]);
    const s = sentDossier([{ by: "user", text: "nhớ chạy lint" }], { notes: [["nhớ chạy lint nha", [1], "d1"]] });
    const evidence = (text: string) => check({ ...s, text }, finding({ kind: "repeated_correction" }))?.kept[0]?.evidence;
    expect([evidence(s.text), evidence(s.text.replace(/^n1.*$/m, ""))]).toEqual([["d1", "n1"], ["d1"]]);
  });

  it("dẫn kèm dòng chưa rõ hay chờ user thì chỉ bỏ dòng đó; mã viết hoa cũng được", () => {
    expect(check(sent, finding({ evidence: ["D1", "d3", "d4"] }))?.kept[0]?.evidence).toEqual(["d1"]);
  });

  it("tiêu đề hay lời giải thích chỉ có số đo thì vẫn giữ phát hiện, không giữ con số", () => {
    expect(check(sent, finding({ title: "Mất 24 phút", why: "Mất 24 phút." }))?.kept[0]).toMatchObject({ title: "Chỗ phải chờ hoặc phải làm đi làm lại", why: "" });
  });

  it("skill nhiều bước vẫn vừa", () => {
    const text = Array.from({ length: 20 }, (_, i) => `${i + 1}. Chạy bước ${i + 1} rồi đọc kết quả.`).join("\n");
    expect(check(sent, finding({ fix: { place: "skill", text } }))?.kept[0]?.fix.text).toBe(text);
  });

  it("chờ agent: tính cả tổng thời gian chờ agent đó", () => {
    const short = [{ what: "agent", min: 1, label: "agent-1" }] as const;
    const facts = (waitMs: number) => ({ facts: { agents: [{ label: "agent-1", waitMs, runs: 3, others: 0, othersSlow: 0 }] } });
    expect(check(sentDossier(short, facts(9 * 60_000)), finding())?.kept).toHaveLength(1);
    expect(check(sentDossier(short, facts(60_000)), finding())?.dropped).toEqual(["too_small"]);
  });

  it("câu giống nó ở session khác được nối thêm, dù AI không dẫn; câu đã giữ lại thì không", () => {
    const s = sentDossier([{ by: "user", text: "nhớ chạy lint" }, { by: "user", text: null }], { notes: [["nhớ chạy lint", [1, 2], "d1"], ["chuyện khác", [3]]] });
    expect(check(s, finding({ kind: "repeated_correction", evidence: ["d1", "d2"] }))?.kept[0]?.evidence).toEqual(["d1", "n1"]);
  });

  it("nhắc nhiều lần: câu của user hoặc câu ở session khác đều được", () => {
    expect(check(sent, finding({ kind: "repeated_correction", evidence: ["d2"] }), finding({ kind: "repeated_correction", evidence: ["n1"] }))?.kept.map((f) => f.evidence)).toEqual([["d2"], ["n1"]]);
  });

  it("dòng admin đã xoá trước khi gửi thì không làm chứng được nữa", () => {
    const cut = { ...sent, text: sent.text.replace(/^d1 .*\n/m, "") };
    expect([...linesOf(cut.text).keys()]).not.toContain("d1");
    expect(check(cut, finding())?.dropped).toEqual(["no_evidence"]);
  });

  it("trùng và quá ba thì bỏ", () => {
    const many = sentDossier([test4(), test4(), test4(), test4()]);
    const r = check(many, finding(), finding(), ...["d2", "d3", "d4"].map((d) => finding({ evidence: [d] })));
    expect([r?.kept.map((f) => f.id), r?.dropped]).toEqual([["f1", "f2", "f3"], ["duplicate", "over_limit"]]);
  });

  it("không theo khuôn: null, khác với danh sách rỗng", () => {
    for (const bad of [null, "x", [], {}, { findings: "x" }]) expect(checkFindings(bad, sent)).toBeNull();
    expect(check(sent)).toEqual({ kept: [], dropped: [] });
  });
});

describe("câu trả lời của người phản biện (203 AC-6)", () => {
  const kept = check(sentDossier([test4()]), finding())?.kept ?? [];
  it("đọc theo id; lời lạ coi là bác; nói hai lần thì lấy lời nặng hơn; id lạ bỏ qua", () => {
    expect(readVerdicts({ verdicts: [{ id: "f1", verdict: "keep", otherwise: "Việc này khó. Mất 9 phút." }, { id: "f9", verdict: "keep", otherwise: "" }] }, kept)).toEqual(new Map([["f1", { verdict: "keep", otherwise: "Việc này khó." }]]));
    expect(readVerdicts({ verdicts: [{ id: "f1", verdict: "ok" }] }, kept)?.get("f1")?.verdict).toBe("drop");
    expect(readVerdicts({ verdicts: [{ id: "f1", verdict: "lower" }, { id: "f1", verdict: "keep" }] }, kept)?.get("f1")?.verdict).toBe("lower");
    expect(readVerdicts({ verdicts: [{ id: "f1", verdict: "keep", otherwise: "xem https://a.example" }] }, kept)?.get("f1")?.otherwise).toBe("");
    expect(readVerdicts({ x: 1 }, kept)).toBeNull();
  });
});
