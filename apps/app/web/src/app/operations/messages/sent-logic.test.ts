import { describe, expect, it } from "vitest";
import type { RecipientDto, SentMessageDto } from "./api.ts";
import { consequence, correctionAbout, correctionPeople, readersView, recalledLabel, sentByLine, summaryLine, targetLabel } from "./sent-logic.ts";

const name = (id: string) => (id === "todo" ? "Todo" : id);
const message: SentMessageDto = { id: 1, level: "info", body: "x", sentAt: "2026-12-01T03:00:00Z", sentBy: "sep", to: { kind: "people" }, recipients: 16, read: 9, recalled: null };
const time = () => "10:00";
const recipient = (userId: number, read: boolean, over: Partial<RecipientDto> = {}): RecipientDto => ({ userId, username: `u${userId}`, locked: false, read, ...over });

describe("dòng của mục Đã gửi", () => {
  it("nhãn Gửi tới", () => {
    expect(targetLabel(message, name)).toBe("16 người");
    expect(targetLabel({ ...message, to: { kind: "everyone" } }, name)).toBe("Tất cả, 16 người");
    expect(targetLabel({ ...message, to: { kind: "tool", tool: "todo" } }, name)).toBe("Todo, 16 người");
  });

  it("dòng gom khi hẹp, người gửi, nhãn thu hồi", () => {
    expect(summaryLine(message, name)).toBe("16 người. Thông tin. Đã đọc 9 trong 16.");
    expect(sentByLine(message, time)).toBe("sep gửi 10:00");
    expect(sentByLine({ ...message, sentBy: null }, time)).toBe("Gửi 10:00");
    expect(recalledLabel({ at: "x", by: "sep" }, time)).toBe("Đã thu hồi 10:00 bởi sep");
    expect(recalledLabel({ at: "x", by: null }, time)).toBe("Đã thu hồi 10:00");
  });
});

describe("hộp hỏi thu hồi (233 AC-7)", () => {
  it("theo số người nhận và số đã đọc", () => {
    expect(consequence(2, 1)).toBe("Tin sẽ biến mất với cả 2 người nhận. 1 người đã đọc và không được báo gì.");
    expect(consequence(2, 0)).toBe("Tin sẽ biến mất với cả 2 người nhận. Chưa ai đọc.");
    expect(consequence(1, 1)).toBe("Tin sẽ biến mất với người nhận. Người đó đã đọc và không được báo gì.");
    expect(consequence(1, 0)).toBe("Tin sẽ biến mất với người nhận. Người đó chưa đọc.");
  });
});

describe("gợi ý đính chính (233 AC-9)", () => {
  it("chỉ người đã đọc còn gửi được", () => {
    const recipients = [recipient(2, true), recipient(3, false), recipient(4, true)];
    expect(correctionPeople(recipients, [{ userId: 2, username: "u2" }, { userId: 3, username: "u3" }])).toEqual([{ userId: 2, username: "u2" }]);
  });
});

describe("readersView (AC-14)", () => {
  const recipients = [recipient(2, true), recipient(3, false, { locked: true }), recipient(4, false, { username: null })];

  it("chưa thu hồi: danh sách chính là người chưa đọc", () => {
    expect(readersView(recipients, false)).toEqual({
      title: "2 người chưa đọc",
      main: { kind: "unread", names: ["u3", "người không còn trong app"] },
      more: { kind: "read", summary: "1 người đã đọc", names: ["u2"] },
      locked: ["u3"],
      copy: true,
    });
  });

  it("mọi người đã đọc: hiện người đã đọc, không chép", () => {
    expect(readersView([recipient(2, true)], false)).toEqual({ title: "Mọi người đã đọc", main: { kind: "read", names: ["u2"] }, more: null, locked: [], copy: false });
  });

  it("đã thu hồi: danh sách chính là người đã đọc", () => {
    expect(readersView(recipients, true)).toMatchObject({ title: "1 người đã đọc trước khi thu hồi", main: { kind: "read", names: ["u2"] }, more: { kind: "unread", summary: "2 người chưa đọc" }, locked: [], copy: true });
    expect(readersView([recipient(3, false)], true)).toMatchObject({ title: "Chưa ai đọc trước khi thu hồi", main: { kind: "read", names: [] }, copy: false });
  });
});

describe("việc của tin đính chính (234)", () => {
  const sent = (about: SentMessageDto["about"]) => ({ sentAt: "2026-12-30T10:20:00.000Z", about }) as SentMessageDto;
  const outage = { kind: "outage", service: "jira", from: "2026-12-30T09:20:00.000Z", to: null } as const;

  it("đang hỏng lúc gửi thì chốt ở giờ gửi tin đã thu hồi", () => {
    expect(correctionAbout(sent(outage))).toEqual({ ...outage, to: "2026-12-30T10:20:00.000Z" });
  });
  it("còn lại giữ nguyên; tin không kèm việc thì không có", () => {
    const past = { ...outage, to: "2026-12-30T09:30:00.000Z" };
    const error = { kind: "error", tool: "todo", code: "internal" } as const;
    expect([correctionAbout(sent(past)), correctionAbout(sent(error))]).toEqual([past, error]);
    expect([correctionAbout(sent(null)), correctionAbout(sent(undefined))]).toEqual([null, null]);
  });
});
