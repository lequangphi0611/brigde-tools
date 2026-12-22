import { describe, expect, it } from "vitest";
import type { GrantableToolDto } from "../invites/api.ts";
import type { MemberDto } from "./api.ts";
import { alreadyHas, bulkCandidates, bulkGrantBody, bulkResultLines, canBulkGrant, chooseTool, EMPTY_BULK, selectAll, toggleIn } from "./bulk-grant-logic.ts";

const catalog: GrantableToolDto[] = [
  { tool: "translator", scope: "project", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }, { id: "org:fake/2", title: null, ref: "fake/2" }] },
  { tool: "worklog-assistant", scope: "none" },
];

const proj = (id: string) => ({ id, title: null, ref: id.slice(4), tracked: true });
const m = (id: number, over: Partial<MemberDto> = {}): MemberDto => ({
  id,
  username: `u${id}`,
  role: "member",
  status: "active",
  lockedAt: null,
  mustChangePassword: false,
  createdAt: "2026-12-01T00:00:00.000Z",
  lastLoginAt: null,
  activeSessions: 0,
  isSelf: false,
  source: null,
  access: { kind: "granted", tools: [] },
  ...over,
});

describe("131 AC-5 bulkCandidates", () => {
  it("chỉ member chưa khoá, giữ thứ tự (kể cả chờ đổi mật khẩu)", () => {
    const list = [m(1, { role: "admin", isSelf: true, access: { kind: "full" } }), m(2), m(3, { status: "locked", lockedAt: "x" }), m(4, { status: "password_change_required" })];
    expect(bulkCandidates(list).map((x) => x.id)).toEqual([2, 4]);
    expect(bulkCandidates([m(1, { role: "admin" }), m(3, { status: "locked" })])).toEqual([]);
  });
});

describe("131 AC-1 canBulkGrant / bulkGrantBody", () => {
  it("cần tool, board (tool theo board) và người", () => {
    expect(canBulkGrant(EMPTY_BULK, catalog)).toBe(false);
    expect(canBulkGrant({ tool: "translator", projects: [], userIds: [2] }, catalog)).toBe(false);
    expect(canBulkGrant({ tool: "translator", projects: ["org:fake/2"], userIds: [] }, catalog)).toBe(false);
    expect(canBulkGrant({ tool: "translator", projects: ["org:fake/2"], userIds: [2] }, catalog)).toBe(true);
    expect(canBulkGrant({ tool: "worklog-assistant", projects: [], userIds: [2] }, catalog)).toBe(true);
    expect(canBulkGrant({ tool: "lạ", projects: [], userIds: [2] }, catalog)).toBe(false);
  });
  it("board chỉ gửi với tool theo board", () => {
    expect(bulkGrantBody({ tool: "translator", projects: ["org:fake/2"], userIds: [2, 4] }, catalog)).toEqual({ tool: "translator", projects: ["org:fake/2"], userIds: [2, 4] });
    expect(bulkGrantBody({ tool: "worklog-assistant", projects: ["org:fake/2"], userIds: [2] }, catalog)).toEqual({ tool: "worklog-assistant", userIds: [2] });
  });
});

describe("131 AC-3 chọn", () => {
  it("đổi tool bỏ board, giữ người; chọn lại cùng tool không đổi", () => {
    const s = { tool: "translator", projects: ["org:fake/1"], userIds: [2] };
    expect(chooseTool(s, "worklog-assistant")).toEqual({ tool: "worklog-assistant", projects: [], userIds: [2] });
    expect(chooseTool(s, "translator")).toBe(s);
  });
  it("toggleIn không trùng; selectAll", () => {
    expect(toggleIn([2], 2, true)).toEqual([2]);
    expect(toggleIn([2], 4, true)).toEqual([2, 4]);
    expect(toggleIn([2, 4], 2, false)).toEqual([4]);
    expect(selectAll(EMPTY_BULK, [m(2), m(4)], true).userIds).toEqual([2, 4]);
    expect(selectAll({ ...EMPTY_BULK, userIds: [2] }, [m(2), m(4)], false).userIds).toEqual([]);
  });
});

describe("131 AC-2 alreadyHas", () => {
  const withTr = m(2, { access: { kind: "granted", tools: [{ tool: "translator", projects: [proj("org:fake/1")] }, { tool: "worklog-assistant", projects: [] }] } });
  it("tool không theo board: có tool là có", () => {
    expect(alreadyHas(withTr, { tool: "worklog-assistant", projects: [], userIds: [] }, catalog)).toBe(true);
    expect(alreadyHas(m(3), { tool: "worklog-assistant", projects: [], userIds: [] }, catalog)).toBe(false);
  });
  it("tool theo board: cần mọi board đã chọn; chưa chọn board → không", () => {
    expect(alreadyHas(withTr, { tool: "translator", projects: [], userIds: [] }, catalog)).toBe(false);
    expect(alreadyHas(withTr, { tool: "translator", projects: ["org:fake/1"], userIds: [] }, catalog)).toBe(true);
    expect(alreadyHas(withTr, { tool: "translator", projects: ["org:fake/1", "org:fake/2"], userIds: [] }, catalog)).toBe(false);
  });
  it("chưa chọn tool → không", () => {
    expect(alreadyHas(withTr, EMPTY_BULK, catalog)).toBe(false);
  });
});

describe("131 bulkResultLines", () => {
  it("bỏ dòng số 0 trừ dòng đầu", () => {
    expect(bulkResultLines("Issue Translator", [{ userId: 2, outcome: "granted" }, { userId: 4, outcome: "granted" }])).toEqual(["Đã cấp thêm Issue Translator cho 2 người."]);
    expect(
      bulkResultLines("Worklog Assistant", [
        { userId: 2, outcome: "granted" },
        { userId: 3, outcome: "unchanged" },
        { userId: 4, outcome: "skipped_locked" },
        { userId: 1, outcome: "skipped_admin" },
        { userId: 9, outcome: "not_found" },
      ]),
    ).toEqual([
      "Đã cấp thêm Worklog Assistant cho 1 người.",
      "1 người đã có sẵn quyền này.",
      "Bỏ qua 2 tài khoản là admin hoặc đang khoá.",
      "1 tài khoản không còn.",
    ]);
  });
});
