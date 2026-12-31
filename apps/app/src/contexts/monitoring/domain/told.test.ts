import { describe, expect, it } from "vitest";
import { isAboutOutage, isAboutOutageOrLater, type ToldAbout, type ToldMessage } from "./told.ts";

const at = (time: string): string => new Date(`2026-12-30T${time}+07:00`).toISOString();
const jira = (from: string, to: string) => ({ service: "jira", fromMs: Date.parse(at(from)), toMs: Date.parse(at(to)) }) as const;
const message = (about: ToldAbout, sentAt = at("12:00:00")): ToldMessage => ({ id: 1, sentAt, sentBy: 1, about, recipientIds: [2] });
const about = (from: string, to: string | null, sentAt?: string) => message({ kind: "outage", service: "jira", from: at(from), to: to === null ? null : at(to) }, sentAt);

describe("tin nói tới sự cố nào (234)", () => {
  const outage = jira("09:00:00", "09:30:00");

  it("hai khoảng chạm nhau, kể cả đúng ở mép", () => {
    expect(isAboutOutage(about("08:00:00", "09:00:00"), outage)).toBe(true);
    expect(isAboutOutage(about("08:00:00", "08:59:59"), outage)).toBe(false);
    expect(isAboutOutage(about("09:30:00", "10:00:00"), outage)).toBe(true);
    expect(isAboutOutage(about("09:30:01", "10:00:00"), outage)).toBe(false);
  });

  it("chưa có giờ kết thúc thì kéo tới lúc gửi", () => {
    expect(isAboutOutage(about("08:00:00", null, at("09:00:00")), outage)).toBe(true);
    expect(isAboutOutage(about("08:00:00", null, at("08:59:59")), outage)).toBe(false);
  });

  it("giờ kết thúc sau lúc gửi thì chỉ tính tới lúc gửi", () => {
    expect(isAboutOutage(about("08:00:00", "23:00:00", at("08:59:59")), outage)).toBe(false);
    expect(isAboutOutageOrLater(about("08:00:00", "23:00:00", at("08:59:59")), outage)).toBe(false);
  });

  it("khác hệ, hoặc tin hỏi về một lỗi, thì không", () => {
    const other = message({ kind: "outage", service: "ai", from: at("09:00:00"), to: null });
    const error = message({ kind: "error", tool: "worklog", code: "jira_failed:timeout" });
    for (const m of [other, error]) expect([isAboutOutage(m, outage), isAboutOutageOrLater(m, outage)]).toEqual([false, false]);
  });

  it("tin về đợt sau thì cũng tính cho đợt trước, không ngược lại", () => {
    expect(isAboutOutageOrLater(about("14:00:00", "14:10:00"), outage)).toBe(true);
    expect(isAboutOutageOrLater(about("08:00:00", "09:00:00"), outage)).toBe(true);
    expect(isAboutOutageOrLater(about("08:00:00", "08:59:59"), outage)).toBe(false);
  });
});
