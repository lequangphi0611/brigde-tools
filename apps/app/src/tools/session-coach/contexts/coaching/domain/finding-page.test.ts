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
    for (const s of ["## 1. Chờ make build-all lâu", "Lặp lại ở nhiều session. Độ chắc: khá.", "**Thấy** (tool đo, không phải AI nói):", "- Chờ `make build-all` tổng 24 phút.", "    d1 | phút 0 | command make build-all: 24 phút", "**Có lẽ vì** (AI đoán):", "~~~\nChạy make build-all một lần ở cuối, giao reader việc đọc.\n~~~", "**Biết là có ích khi:**", "đúng, sẽ sửa / đúng, bỏ qua / đã biết / sai"]) expect(p).toContain(s);
    expect(p).not.toContain("Cũng có thể");
    expect(page({ findings: [found({ otherwise: "Việc khó." })] })).toContain("**Cũng có thể:** Việc khó.");
  });

  it("mới thấy một lần thì thay đổi lâu dài chỉ để dành; cách chạy lệnh thì làm được ngay", () => {
    const once = (place: CoachFinding["fix"]["place"]) => page({ findings: [found({ repeated: false, fix: { place, text: "x" } })] });
    for (const place of ["claude_md", "skill", "env"] as const) expect(once(place)).toContain("**Cách sửa để dành:**");
    for (const place of ["command", "habit", "agent_brief"] as const) expect(once(place)).toContain("**Cách sửa:**");
  });

  it("không có gì đáng sửa là một kết quả, và mời báo lại chỗ bị bỏ sót", () => {
    const p = page({ note: "Các lệnh đều cần chạy." });
    for (const s of ["## Không có gì đáng sửa", "Các lệnh đều cần chạy.", "bỏ sót"]) expect(p).toContain(s);
    expect(page()).toContain("AI không thấy chỗ nào vừa có bằng chứng vừa đáng sửa");
  });

  it("nói đã loại gì, và khi session chưa đủ để kết luận", () => {
    expect(droppedText(["no_evidence", "rejected", "rejected"])).toBe("2 bị AI phản biện bác, 1 không có dòng nào làm chứng");
    expect(page({ dropped: ["rejected"] }, false)).toMatch(/AI còn nêu 1 điều nữa[\s\S]*chưa xong hoặc quá ngắn/);
  });

  it("tên thật có ký tự đặc biệt thì chép nguyên; bí danh trong từ khác thì để yên", () => {
    expect(page({ findings: [found({ fix: { place: "command", text: "make-1 xmake-1 make-12" } })], aliases: new Map([["make-1", "a$&b"]]) })).toContain("make a$&b xmake-1 make-12");
  });
});
