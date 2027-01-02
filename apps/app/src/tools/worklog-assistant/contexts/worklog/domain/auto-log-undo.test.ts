import { describe, expect, it } from "vitest";
import type { JiraWorklog } from "../../../shared/ports/jira-gateway.port.ts";
import { AUTO_LOG_UNDO_WINDOW_MS, deleteFailureOf, isAsLogged, isSameWork, isUndoOpen } from "./auto-log-undo.ts";

const ME = { key: "mai.k", name: "mai" };
const SENT = { started: "2026-12-29T09:00:00.000+0700", timeSpentSeconds: 3600, comment: "Sửa  form\nđăng\tnhập " };
const ON_JIRA: JiraWorklog = { id: "5", issueKey: "SM-1", issueSummary: null, author: ME, startedAt: "2026-12-29T02:00:00.000Z", timeSpentSeconds: 3600, comment: "Sửa  form\nđăng nhập" };
const same = (over: Partial<JiraWorklog> = {}, restricted = false, sent = SENT, richComment = false) => isAsLogged(sent, { worklog: { ...ON_JIRA, ...over }, restricted, richComment }, ME);

describe("207 isAsLogged: chỉ xoá worklog còn y như tool đã ghi", () => {
  it("giống hệt, hoặc chỉ lệch khoảng trắng → còn nguyên", () => {
    expect(same()).toBe(true);
    expect(same({ comment: "Sửa form đăng nhập" })).toBe(true);
    expect(same({ author: { key: null, name: "mai" } })).toBe(true);
  });

  it.each([
    ["số giờ", { timeSpentSeconds: 3660 }],
    ["mô tả", { comment: "Sửa form đăng nhập, thêm test" }],
    ["chữ hoa", { comment: "sửa form đăng nhập" }],
    ["mô tả bị xoá", { comment: null }],
    ["giờ bắt đầu", { startedAt: "2026-12-29T02:01:00.000Z" }],
    ["ngày", { startedAt: "2026-12-28T02:00:00.000Z" }],
    ["tác giả", { author: { key: "an.k", name: "mai" } }],
    ["không tác giả", { author: { key: null, name: null } }],
  ] as const)("khác %s → không được xoá", (_what, over) => {
    expect(same(over)).toBe(false);
  });

  it("bị giới hạn người xem, mô tả có ảnh hay định dạng, hoặc giờ đã lưu hỏng → không được xoá", () => {
    expect(same({}, true)).toBe(false);
    expect(same({}, false, SENT, true)).toBe(false);
    expect(same({}, false, { ...SENT, started: "hỏng" })).toBe(false);
  });
});

describe("207 hạn hoàn tác, phân loại lệnh xoá", () => {
  it("đúng 7 ngày còn được, quá thì hết", () => {
    const at = "2026-12-30T03:00:00.000Z";
    const after = (ms: number) => isUndoOpen(at, new Date(Date.parse(at) + ms));
    expect([after(0), after(AUTO_LOG_UNDO_WINDOW_MS), after(AUTO_LOG_UNDO_WINDOW_MS + 1)]).toEqual([true, true, false]);
  });

  it("chỉ lệnh chưa tới Jira hoặc bị từ chối đăng nhập là chắc ngay; Jira từ chối thì đọc lại còn thấy mới tin; còn lại chưa rõ dù còn thấy", () => {
    const messages = [] as string[];
    const of = (r: Parameters<typeof deleteFailureOf>[0]) => [deleteFailureOf(r).certainty, deleteFailureOf(r).stop];
    expect(of({ kind: "unauthorized" })).toEqual(["not_sent", "unauthorized"]);
    for (const reason of ["dns", "refused"] as const) expect(of({ kind: "unreachable", reason })).toEqual(["not_sent", "unreachable"]);
    for (const r of [{ kind: "not_found" }, { kind: "forbidden", messages }, { kind: "rejected", messages }, { kind: "http", status: 409, messages }] as const) expect(of(r), JSON.stringify(r)).toEqual(["refused", null]);
    const unclear = [{ kind: "unreachable", reason: "timeout" }, { kind: "unreachable", reason: "network" }, { kind: "unreachable", reason: "tls" }, { kind: "not_jira" }, { kind: "redirect", status: 302 }, { kind: "http", status: 502, messages }, { kind: "http", status: 408, messages }] as const;
    for (const r of unclear) expect(of(r)[0], JSON.stringify(r)).toBe("unclear");
  });

  it("dòng nháp còn đúng ticket và số giờ mới được coi là phần giờ của worklog đó", () => {
    const sent = { issueKey: "SM-1", timeSpentSeconds: 3600 };
    expect(isSameWork({ logTicket: "SM-1", durationMinutes: 60 }, sent)).toBe(true);
    for (const e of [{ logTicket: "SM-1", durationMinutes: 90 }, { logTicket: "SM-2", durationMinutes: 60 }, { logTicket: null, durationMinutes: null }]) expect(isSameWork(e, sent)).toBe(false);
  });
});
