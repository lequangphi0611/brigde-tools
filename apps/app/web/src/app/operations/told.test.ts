import { describe, expect, it } from "vitest";
import { outage, TODAY, who, at } from "./errors/test-data.ts";
import { askedText, mergedTold, reportAria, reportLabel, tellText, toldState } from "./told.ts";

const ME = "admin";
const tin = (messageId: number, time: string, sentBy: string | null = ME, day?: string) => ({ messageId, sentAt: at(time, day), sentBy, recipients: 1 });
const hit = (username: string, time: string | null, userId = username.length, day?: string) => ({ ...who(username, userId), toldAt: time === null ? null : at(time, day) });
const state = (people: Parameters<typeof toldState>[0], told: Parameters<typeof toldState>[1], viewer = ME) => toldState(people, told, viewer, TODAY);
const names = (s: ReturnType<typeof state>) => s.pending.map((p) => p.username);

describe("chưa báo, báo một phần, báo hết (234)", () => {
  it("thiếu toldAt và told thì coi là chưa báo; bỏ chính mình và người khoá", () => {
    const s = state([who("an", 2), who("binh", 3), who(ME, 9), who("khoa", 4, true)], undefined);
    expect([names(s), s.told, s.line]).toEqual([["an", "binh"], 0, null]);
  });
  it("người gửi không tính vào số đã báo", () => {
    const s = state([hit("an", "17:20"), hit("binh", "17:20"), hit(ME, "17:20"), hit("chi", null)], [tin(1, "17:20")]);
    expect([names(s), s.told, s.line]).toEqual([["chi"], 2, "Bạn đã báo 2 người lúc 17:20."]);
  });
  it("mọi người cùng một giờ: nêu tên người gửi, hoặc không nêu khi không rõ", () => {
    const people = [hit("an", "17:20"), hit("binh", "17:20")];
    expect(state(people, [tin(1, "17:20", "sep")]).line).toBe("sep đã báo 2 người lúc 17:20.");
    expect(state(people, [tin(1, "17:20", null)]).line).toBe("Đã báo 2 người lúc 17:20.");
  });
  it("nhiều giờ khác nhau: nêu lần cuối", () => {
    const people = [hit("an", "17:20"), hit("binh", "17:30")];
    const told = (by: string | null) => [tin(2, "17:30", by), tin(1, "17:20", "cu")];
    expect(state(people, told(ME)).line).toBe("Đã báo 2 người, lần cuối do bạn gửi lúc 17:30.");
    expect(state(people, told("sep")).line).toBe("Đã báo 2 người, lần cuối do sep gửi lúc 17:30.");
    expect(state(people, told(null)).line).toBe("Đã báo 2 người, lần cuối lúc 17:30.");
  });
  it("khác ngày thì giờ ghi kèm ngày", () => {
    expect(state([hit("an", "23:50", 2, "2026-12-29")], [tin(1, "23:50", "sep", "2026-12-29")]).line).toBe("sep đã báo 1 người lúc 23:50 hôm qua.");
  });
  it("gộp nhiều đợt, nhiều hệ: lọc trùng theo messageId, mới nhất trước", () => {
    const merged = mergedTold([outage({ told: [tin(1, "17:00")] }), outage({ told: [tin(2, "17:30"), tin(1, "17:00")] }), outage({ service: "ai" })]);
    expect(merged.map((t) => t.messageId)).toEqual([2, 1]);
  });
});

describe("câu khuyên báo, nút, câu đã hỏi (234)", () => {
  it("một hệ và nhiều hệ, chưa báo và báo một phần", () => {
    expect(tellText([])).toBeNull();
    expect(tellText([{ service: "Jira", count: 2, partial: false }])).toBe("Nên báo 2 người đang bị Jira ảnh hưởng.");
    expect(tellText([{ service: "Jira", count: 1, partial: true }])).toBe("Còn 1 người bị Jira ảnh hưởng chưa được báo.");
    const two = (partial: boolean) => [{ service: "Jira", count: 1, partial }, { service: "AI", count: 2, partial: false }];
    expect(tellText(two(false))).toBe("Nên báo những người đang bị Jira và AI ảnh hưởng.");
    expect(tellText(two(true))).toBe("Còn người bị Jira và AI ảnh hưởng chưa được báo.");
  });
  it("nút", () => {
    expect([reportLabel(2, false), reportAria(2, "Jira", false)]).toEqual(["Báo 2 người", "Báo 2 người bị Jira ảnh hưởng"]);
    expect([reportLabel(1, true), reportAria(1, "Jira", true)]).toEqual(["Báo 1 người còn lại", "Báo 1 người còn lại bị Jira ảnh hưởng"]);
  });
  it("đã hỏi, và sau đó vẫn gặp", () => {
    expect(askedText(null, at("09:00"), TODAY)).toBeNull();
    expect(askedText(undefined, at("09:00"), TODAY)).toBeNull();
    expect(askedText(at("10:05"), at("09:10"), TODAY)).toBe("Đã hỏi lúc 10:05.");
    expect(askedText(at("10:05"), at("11:00"), TODAY)).toBe("Đã hỏi lúc 10:05, sau đó vẫn gặp.");
  });
});

describe("người gửi trong số đã báo (234)", () => {
  const people = [hit("sep", "14:00", 2), hit("chi", "14:00", 3)];
  const told = [tin(2, "14:00"), tin(1, "09:40", "sep")];

  it("người từng gửi mà được người khác báo ở đợt sau thì vẫn tính", () => {
    expect(state(people, told).line).toBe("Bạn đã báo 2 người lúc 14:00.");
    expect(state([people[0]!], told).line).toBe("Bạn đã báo 1 người lúc 14:00.");
  });
  it("người nêu là của tin có giờ đang hiện, không phải tin mới nhất gửi cho người không bị ảnh hưởng", () => {
    expect(state([hit("an", "17:00")], [tin(2, "17:30", "moi"), tin(1, "17:00", "sep")]).line).toBe("sep đã báo 1 người lúc 17:00.");
  });
  it("gặp lần cuối đúng giờ hỏi thì không nói sau đó vẫn gặp", () => {
    expect(askedText(at("10:05"), at("10:05"), TODAY)).toBe("Đã hỏi lúc 10:05.");
  });
});
