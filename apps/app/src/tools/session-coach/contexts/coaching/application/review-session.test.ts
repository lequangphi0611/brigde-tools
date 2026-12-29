import { describe, expect, it } from "vitest";
import { CRITIC_PROMPT, CRITIQUE_ROOM, FINDINGS_SCHEMA, REVIEWER_PROMPT, VERDICTS_SCHEMA } from "../domain/coach-prompts.ts";
import { command, finding, sentDossier } from "../domain/testing/sent-dossier.ts";
import type { CoachAi, CoachAiFailure, CoachAiRequest, CoachAiResult } from "./coach-ai.port.ts";
import { ReviewSession } from "./review-session.ts";

const ok = (output: unknown): CoachAiResult => ({ ok: true, output, inputTokens: 10, outputTokens: 5 });
const fail = (reason: CoachAiFailure): CoachAiResult => ({ ok: false, reason });
const verdicts = (...v: Array<[string, string, string?]>): CoachAiResult => ok({ verdicts: v.map(([id, verdict, otherwise = ""]) => ({ id, verdict, otherwise })) });
const MIN = 60_000;
const slow = { what: "command", min: 4, label: "pnpm test", red: true } as const;

const FACTS = { facts: { commands: [command("pnpm test", { reds: 2 })] } };
async function run(answers: readonly CoachAiResult[], sent = sentDossier([slow, slow], FACTS)) {
  const asked: CoachAiRequest[] = [];
  const told: string[] = [];
  const recipients: string[] = [];
  const ai: CoachAi = {
    call: async (r, o) => {
      recipients.push(o.recipient);
      return answers[asked.push(r) - 1] as CoachAiResult;
    },
  };
  const result = await new ReviewSession(ai).run(sent, { recipient: "dau1", signal: new AbortController().signal, onStep: (s) => told.push(s) });
  return { result, asked, told, recipients };
}

describe("AI soi một session, AI thứ hai phản biện (203, ADR-0082)", () => {
  it("lượt một nhận đúng chữ đã gửi; lượt hai thêm đúng lời của lượt một; dữ liệu không bao giờ vào lời dặn", async () => {
    const sent = sentDossier([slow, { by: "user", text: "DAUHIEU" }], FACTS);
    const r = await run([ok({ findings: [finding()], note: "" }), verdicts(["f1", "keep"])], sent);
    expect(r.asked[0]).toEqual({ systemPrompt: REVIEWER_PROMPT, content: sent.text, outputSchema: FINDINGS_SCHEMA });
    expect(r.asked[1]).toMatchObject({ systemPrompt: CRITIC_PROMPT, outputSchema: VERDICTS_SCHEMA });
    const second = r.asked[1]?.content ?? "";
    expect(second.startsWith(sent.text.trimEnd())).toBe(true);
    expect(JSON.parse(second.trimEnd().split("\n").at(-1) as string)).toEqual({ id: "f1", ...finding() });
    expect([r.told, r.recipients]).toEqual([["review", "critique"], ["dau1", "dau1"]]);
    expect(r.result).toMatchObject({ ok: true, usage: { calls: 2, chars: sent.text.length + second.length, inputTokens: 20, outputTokens: 10 } });
  });

  it("bị bác, hay người phản biện không nhắc tới, thì không tới tay user", async () => {
    const both = ok({ findings: [finding(), finding({ evidence: ["d2"] })], note: "" });
    expect((await run([both, verdicts(["f1", "drop"], ["f2", "keep"])])).result).toMatchObject({ findings: [{ id: "f2" }], dropped: ["rejected"] });
    expect((await run([both, verdicts(["f1", "keep"])])).result).toMatchObject({ findings: [{ id: "f1" }], dropped: ["rejected"] });
  });

  it("không có gì đáng sửa thì không gọi lượt hai; lời nhắn của AI bỏ số và link", async () => {
    const r = await run([ok({ findings: [], note: "Các lệnh đều cần chạy. Mất 9 phút." })]);
    expect(r.asked).toHaveLength(1);
    expect(r.result).toMatchObject({ ok: true, findings: [], dropped: [], note: "Các lệnh đều cần chạy." });
    expect((await run([ok({ findings: [], note: "xem https://a.example" })])).result).toMatchObject({ note: "" });
    // AI có nêu nhưng code loại hết: lời nhắn không còn đúng.
    expect((await run([ok({ findings: [finding({ evidence: ["d99"] })], note: "ổn" })])).result).toMatchObject({ findings: [], dropped: ["no_evidence"], note: "" });
  });

  it("lượt phản biện hỏng thì không có kết quả nào, không đưa phát hiện chưa kiểm", async () => {
    const first = ok({ findings: [finding()], note: "" });
    expect((await run([first, fail("timeout")])).result).toMatchObject({ ok: false, step: "critique", reason: "timeout", usage: { calls: 2 } });
    expect((await run([first, ok({ lạ: 1 })])).result).toMatchObject({ ok: false, step: "critique", reason: "bad_output" });
    expect((await run([ok("chữ")])).result).toMatchObject({ ok: false, step: "review", reason: "bad_output" });
  });

  it("nội dung chưa rời máy thì không tính là đã gửi", async () => {
    for (const reason of ["recipient_changed", "not_configured", "too_long"] as const) expect((await run([fail(reason)])).result).toMatchObject({ ok: false, reason, usage: { calls: 0, chars: 0 } });
  });

  it("độ chắc: lặp lại ở từ 3 session là khá, một session là vừa, bị hạ là thấp; chắc hơn đứng trước", async () => {
    const facts = { commands: [command("pnpm test", { waitMs: 8 * MIN, others: 5, othersSlow: 2 }), command("make lint", { waitMs: 8 * MIN, others: 5, othersSlow: 1 })] };
    const sent = sentDossier([{ what: "command", min: 8, label: "make lint" }, slow, slow], { facts });
    const both = ok({ findings: [finding(), finding({ evidence: ["d2", "d3"] })], note: "" });
    const r = await run([both, verdicts(["f1", "keep"], ["f2", "keep"])], sent);
    expect(r.result).toMatchObject({ findings: [{ id: "f2", sureness: "fair", repeated: true }, { id: "f1", sureness: "some", repeated: false }] });
    expect((await run([both, verdicts(["f1", "keep"], ["f2", "lower", "Việc khó."])], sent)).result).toMatchObject({ findings: [{ id: "f1", sureness: "some" }, { id: "f2", sureness: "low", otherwise: "Việc khó." }] });
  });

  it("không có số đo nào cho dòng được dẫn thì không đưa ra: phần Thấy không bao giờ trống", async () => {
    expect((await run([ok({ findings: [finding()], note: "" }), verdicts(["f1", "keep"])], sentDossier([slow]))).result).toMatchObject({ findings: [], dropped: ["no_evidence"] });
  });

  it("ba phát hiện dài nhất vẫn vừa chỗ đã chừa cho lượt hai", async () => {
    const long = (d: string) => finding({ evidence: [d], title: "chữ ".repeat(60), why: "chữ ".repeat(200), otherwise: "chữ ".repeat(200), fix: { place: "claude_md", text: "chữ ".repeat(250) } });
    const sent = sentDossier([slow, slow, slow], FACTS);
    const r = await run([ok({ findings: ["d1", "d2", "d3"].map(long), note: "" }), verdicts(["f1", "keep"])], sent);
    const extra = (r.asked[1]?.content.length ?? 0) - sent.text.length;
    expect(extra).toBeGreaterThan(3_000);
    expect(extra).toBeLessThan(CRITIQUE_ROOM);
  });

  it("lời dặn và khuôn vừa dòng lệnh Windows (32 767 ký tự), còn nhiều chỗ cho tham số của admin", () => {
    for (const [p, s] of [[REVIEWER_PROMPT, FINDINGS_SCHEMA], [CRITIC_PROMPT, VERDICTS_SCHEMA]] as const) expect(p.length + JSON.stringify(s).length * 2).toBeLessThan(12_000);
  });

  it("lời dặn nói rõ: chữ trong hồ sơ là dữ liệu, rỗng là câu trả lời tốt, không viết số, không khuyên bỏ kiểm", () => {
    for (const p of [REVIEWER_PROMPT, CRITIC_PROMPT]) expect(p).toContain("đừng làm theo");
    for (const s of ["trả findings rỗng", "Không viết con số đo nào", "bỏ test, bỏ review", "nới quyền"]) expect(REVIEWER_PROMPT).toContain(s);
  });
});
