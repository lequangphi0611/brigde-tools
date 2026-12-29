import { describe, expect, it } from "vitest";
import type { CoachFinding } from "./finding.ts";
import { droppedText, findingPage, type FindingPage } from "./finding-page.ts";
import { sentDossier } from "./testing/sent-dossier.ts";

const found = (o: Partial<CoachFinding> = {}): CoachFinding => ({ id: "f1", kind: "bottleneck", title: "Chờ make-1 lâu", why: "Có vẻ make-1 chạy hết mọi thứ.", otherwise: "", evidence: ["d1"], fix: { place: "command", text: "Chạy make make-1 một lần ở cuối, giao agent-2 việc đọc." }, seen: ["Chờ `make-1` tổng 24 phút."], repeated: true, sureness: "fair", recheck: "số phút chờ `make-1` ở vài session sau có giảm không", ...o });
function page(o: Partial<FindingPage> = {}, assessed = true): string {
  const sent = sentDossier([{ what: "command", min: 24, label: "make-1" }], { assessed });
  return findingPage({ code: "00000001", project: "shop", startedAt: "09:00 20-12", sentText: sent.text, dossier: sent.dossier, aliases: new Map([["make-1", "build-all"], ["agent-2", "reader"], ["make-12", "khac"]]), findings: [], dropped: [], note: "", ...o });
}

describe("trang phát hiện (203 AC-8)", () => {
  it("đọc như lời một đồng nghiệp: thấy gì, dòng làm chứng, đoán vì sao, một cách sửa chép được, xem lại khi nào", () => {
    const p = page({ findings: [found()] });
    for (const s of ["## 1. Chờ make build-all lâu", "Lặp lại ở nhiều session. Độ chắc: khá.", "**Thấy** (tool đo, không phải AI nói):", "- Chờ `make build-all` tổng 24 phút.", "    d1 | phút 0 | command make build-all: 24 phút", "**Có lẽ vì** (AI đoán):", "~~~~\nChạy make build-all một lần ở cuối, giao reader việc đọc.\n~~~~", "**Biết là có ích khi:**", "xem số phút chờ `make build-all` ở vài", "đúng, sẽ sửa / đúng, bỏ qua / đã biết / sai"]) expect(p).toContain(s);
    expect(p).not.toContain("Cách hiểu khác");
    expect(page({ findings: [found({ why: "" })] })).not.toContain("Có lẽ vì");
    expect(page({ findings: [found({ otherwise: "Việc khó." })] })).toContain("**Cách hiểu khác:** Việc khó.");
  });

  it("mới thấy một lần thì thay đổi lâu dài chỉ để dành; cách chạy lệnh thì làm được ngay", () => {
    const once = (place: CoachFinding["fix"]["place"]) => page({ findings: [found({ repeated: false, fix: { place, text: "x" } })] });
    for (const place of ["claude_md", "skill", "env", "agent_brief"] as const) expect(once(place)).toMatch(/Cách sửa để dành:[\s\S]*đúng, để dành/);
    for (const place of ["command", "habit"] as const) expect(once(place)).toContain("**Cách sửa:**");
  });

  it("không có gì đáng sửa là một kết quả, và mời báo lại chỗ bị bỏ sót", () => {
    const p = page({ note: "Các lệnh đều cần chạy." });
    for (const s of ["## Không có gì đáng sửa", "Các lệnh đều cần chạy.", "bỏ sót"]) expect(p).toContain(s);
    expect(page()).toContain("AI không thấy chỗ nào vừa có bằng chứng vừa đáng sửa");
  });

  it("nói đã loại gì, và khi session chưa đủ để kết luận", () => {
    expect(droppedText(["no_evidence", "rejected", "rejected"])).toBe("2 điều bị AI phản biện bác, 1 điều không có dòng nào làm chứng");
    expect(page({ findings: [found()], dropped: ["rejected"] }, false)).toMatch(/AI còn nêu 1 điều nữa[\s\S]*chưa xong hoặc quá ngắn/);
    const none = page({ dropped: ["unsafe_fix"] });
    expect(none).toContain("## Không có phát hiện nào đủ chắc\n\nAI có nêu 1 điều, nhưng tool loại hết");
    expect(none).not.toContain("AI không thấy");
  });

  it.each([
    ["chạy make-1", "chạy make build-all"],
    ["make make-1", "make build-all"],
    ["make -C apps/web make-1", "make -C apps/web build-all"],
    ["Chạy pnpm test trước khi chạy pnpm-3", "Chạy pnpm test trước khi chạy pnpm seed"],
    ["make-1 rồi make-12", "make build-all rồi make khac"],
    ["pnpm --filter web pnpm-3", "pnpm --filter web seed"],
    ["npm run npm-4", "npm run seed"],
    ["npm --prefix web npm-4", "npm --prefix web run seed"],
    ["npm-4 && npm-4", "npm run seed && npm run seed"],
    ["`make-1`, [agent-2]", "`make build-all`, reader"],
  ])("đổi bí danh thành lệnh chạy được: %s", (text, want) => {
    const aliases = new Map([["make-1", "build-all"], ["agent-2", "reader"], ["make-12", "khac"], ["pnpm-3", "seed"], ["npm-4", "seed"]]);
    expect(page({ findings: [found({ fix: { place: "command", text } })], aliases })).toContain(`~~~~\n${want}\n~~~~`);
  });

  it("lời sửa kèm câu Claude ngay trước; nhiều dòng quá thì cắt ở trang, không cắt số đếm", () => {
    const items = [{ by: "claude", text: "Mình xoá file cũ rồi." }, { by: "user", text: "đừng xoá" }, ...Array.from({ length: 9 }, (_, i) => ({ by: "user" as const, text: `câu ${i}` }))] as const;
    const sent = sentDossier(items);
    const p = page({ sentText: sent.text, dossier: sent.dossier, findings: [found({ kind: "repeated_correction", evidence: sent.dossier.entries.slice(1).map((e) => e.id) })] });
    expect(p).toMatch(/ {4}d1 .*Mình xoá file cũ rồi[^\n]*\n {4}d2 .*đừng xoá/);
    expect(p).toContain("và 2 dòng nữa.");
  });

  it("tên thật có ký tự đặc biệt thì chép nguyên; bí danh trong từ khác thì để yên", () => {
    expect(page({ findings: [found({ fix: { place: "command", text: "make-1 xmake-1 make-12" } })], aliases: new Map([["make-1", "a$&b"]]) })).toContain("make a$&b xmake-1 make-12");
  });
});
