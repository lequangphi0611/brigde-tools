import { describe, expect, it } from "vitest";
import { parseRuleTicketCheck, ticketCheckOutcomeOf, type RuleTicketCheckDto, type TicketCheckOutcome } from "./api.ts";
import type { ProjectMappingDto } from "../../shared/project-mapping-dto.ts";
import { formOf } from "./rules-logic.ts";
import {
  INITIAL_TICKET_CHECK,
  placeRowsOfForm,
  placeRowsOfMappings,
  savedTicketWarning,
  ticketCheckReducer,
  ticketCheckView,
  whereText,
  type TicketCheckContext,
  type TicketCheckState,
  type TicketCheckTarget,
} from "./ticket-check-logic.ts";

function mapping(p: { project: string; kind: "A" | "B"; defaultLogTicket?: string | null; workTypeTickets?: Array<{ workType: string; ticket: string }>; jiraPrefixes?: string[]; patterns: string[] }): ProjectMappingDto {
  return {
    project: p.project,
    kind: p.kind,
    defaultLogTicket: p.defaultLogTicket ?? null,
    workTypeTickets: p.workTypeTickets ?? [],
    signals: { jiraPrefixes: p.jiraPrefixes ?? [], repos: [], keywords: [] },
    referencePatterns: p.patterns,
  };
}

/** RULES_T của spec 093b. */
const RULES_T: ProjectMappingDto[] = [
  mapping({
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SMLOG-1",
    workTypeTickets: [
      { workType: "họp", ticket: "SMLOG-2" },
      { workType: "review", ticket: "SMLOG-1" },
    ],
    jiraPrefixes: ["SM"],
    patterns: ["sao-mai/{tên}#{số}"],
  }),
  mapping({ project: "Core API", kind: "A", workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], jiraPrefixes: ["CORE"], patterns: ["CORE-{số}"] }),
  mapping({ project: "Nội bộ", kind: "B", defaultLogTicket: "ADM-7", patterns: ["ADM-{số}"] }),
];

const target = (ruleSetId: number, version: number, rows = RULES_T): TicketCheckTarget => ({ ruleSetId, version, rows: placeRowsOfMappings(rows) });
const check = (ruleSetId: number, version: number, tickets: Array<[string, RuleTicketCheckDto["tickets"][number]["status"]]>, stopped: RuleTicketCheckDto["stopped"] = null): RuleTicketCheckDto => ({
  ruleSetId,
  version,
  tickets: tickets.map(([key, status]) => ({ key, status })),
  stopped,
});
const done = (c: RuleTicketCheckDto): TicketCheckOutcome => ({ kind: "done", check: c });
const CTX: TicketCheckContext = { setId: 1, baseVersion: 1, dirty: false, saving: false, flavor: "server", isAdmin: false };

function run(actions: Parameters<typeof ticketCheckReducer>[1][], from: TicketCheckState = INITIAL_TICKET_CHECK): TicketCheckState {
  return actions.reduce(ticketCheckReducer, from);
}

describe("ticketCheckReducer: kết quả cũ không đè kết quả mới (093b AC-16)", () => {
  it("lưu phiên bản 2 khi lần kiểm phiên bản 1 chưa về: response của phiên bản 1 về sau bị bỏ", () => {
    const s = run([
      { type: "start", seq: 1, target: target(1, 1) },
      { type: "start", seq: 2, target: target(1, 2) },
      { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome: done(check(1, 1, [["SMLOG-1", "not_found"]])) },
    ]);
    expect(s).toMatchObject({ phase: "checking", seq: 2, target: { ruleSetId: 1, version: 2 } });
    const after = ticketCheckReducer(s, { type: "result", seq: 2, ruleSetId: 1, version: 2, outcome: done(check(1, 2, [["SMLOG-1", "ok"]])) });
    expect(after).toMatchObject({ phase: "done", target: { version: 2 }, check: { version: 2 } });
    // Response của phiên bản 1 về sau cả phiên bản 2: vẫn bị bỏ.
    expect(ticketCheckReducer(after, { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome: done(check(1, 1, [])) })).toBe(after);
  });

  it("đổi sang bộ 2: response của bộ 1 về sau bị bỏ, khối là idle của bộ 2", () => {
    const s = run([
      { type: "start", seq: 1, target: target(1, 1) },
      { type: "reset" },
      { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome: done(check(1, 1, [["ADM-7", "not_found"]])) },
    ]);
    expect(s.phase).toBe("idle");
    const v = ticketCheckView(s, { ...CTX, setId: 2, baseVersion: 3 });
    expect(v).toMatchObject({ state: "idle", version: 3, idle: "Chưa kiểm phiên bản 3.", items: [], counts: [] });
  });

  it("kết quả của bộ khác bộ đang xem không bao giờ hiện (về idle của bộ đang xem)", () => {
    const s = run([
      { type: "start", seq: 1, target: target(1, 1) },
      { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome: done(check(1, 1, [["ADM-7", "not_found"]])) },
    ]);
    expect(ticketCheckView(s, { ...CTX, setId: 2, baseVersion: null })).toMatchObject({ state: "idle", version: undefined, idle: "Bộ rule này chưa có phiên bản nào.", items: [] });
  });

  it("response nhắm (bộ, phiên bản) khác lần đang kiểm, hoặc về khi không kiểm: bị bỏ", () => {
    const s = run([{ type: "start", seq: 1, target: target(1, 2) }]);
    expect(ticketCheckReducer(s, { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome: done(check(1, 1, [])) })).toBe(s);
    expect(ticketCheckReducer(s, { type: "result", seq: 1, ruleSetId: 9, version: 2, outcome: done(check(9, 2, [])) })).toBe(s);
    expect(ticketCheckReducer(INITIAL_TICKET_CHECK, { type: "result", seq: 0, ruleSetId: 1, version: 1, outcome: done(check(1, 1, [])) })).toBe(INITIAL_TICKET_CHECK);
  });

  it("thân 200 của bộ/phiên bản khác lần kiểm → error app_error", () => {
    const s = run([
      { type: "start", seq: 1, target: target(1, 2) },
      { type: "result", seq: 1, ruleSetId: 1, version: 2, outcome: done(check(1, 1, [])) },
    ]);
    expect(s).toMatchObject({ phase: "error", error: "app_error" });
  });

  it("409, 404 và lỗi app thành not_checked / error", () => {
    const start = run([{ type: "start", seq: 1, target: target(1, 1) }]);
    const r = (outcome: TicketCheckOutcome) => ticketCheckReducer(start, { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome });
    expect(r({ kind: "not_checked", reason: "needs_reentry" })).toMatchObject({ phase: "not_checked", reason: "needs_reentry" });
    expect(r({ kind: "not_found" })).toMatchObject({ phase: "error", error: "not_found" });
    expect(r({ kind: "app_error" })).toMatchObject({ phase: "error", error: "app_error" });
  });
});

describe("whereText: nơi xuất hiện từ bảng đã lưu", () => {
  const rows = placeRowsOfMappings(RULES_T);
  it("một nơi, nhiều nơi, nhiều phần trong một dòng (thứ tự bảng)", () => {
    expect(whereText(rows, "ADM-7")).toBe("Dùng ở: Nội bộ (ticket log mặc định).");
    expect(whereText(rows, "SMLOG-2")).toBe("Dùng ở: Sao Mai (loại việc “họp”); Core API (loại việc “họp”).");
    expect(whereText(rows, "SMLOG-1")).toBe("Dùng ở: Sao Mai (ticket log mặc định, loại việc “review”).");
  });
  it("so khoá không phân biệt hoa thường; khoá không có trong bảng → null", () => {
    expect(whereText(rows, "adm-7")).toBe("Dùng ở: Nội bộ (ticket log mặc định).");
    expect(whereText(rows, "XYZ-1")).toBeNull();
  });
  it("form gốc đã lưu cho cùng kết quả như rows của phiên bản", () => {
    const fromForm = placeRowsOfForm(formOf({ id: 1, version: 1, savedAt: "2026-12-11T03:00:00.000Z", rows: RULES_T }));
    for (const k of ["SMLOG-1", "SMLOG-2", "ADM-7"]) expect(whereText(fromForm, k)).toBe(whereText(rows, k));
  });
});

describe("ticketCheckView: copy và trạng thái của khối (mục UI 093b)", () => {
  const doneState = (c: RuleTicketCheckDto, rows = RULES_T): TicketCheckState =>
    run([
      { type: "start", seq: 1, target: target(c.ruleSetId, c.version, rows) },
      { type: "result", seq: 1, ruleSetId: c.ruleSetId, version: c.version, outcome: done(c) },
    ]);

  it("idle: chưa có phiên bản → nút vô hiệu + gợi ý, không data-version", () => {
    const v = ticketCheckView(INITIAL_TICKET_CHECK, { ...CTX, baseVersion: null });
    expect(v).toMatchObject({ state: "idle", version: undefined, idle: "Bộ rule này chưa có phiên bản nào.", hint: "Lưu trước rồi kiểm." });
    expect(v.button).toEqual({ label: "Kiểm ticket trên Jira", retryIcon: false, disabled: true, busy: false });
  });

  it("idle có phiên bản: nút bật, không gợi ý; đang lưu: nút vô hiệu, không gợi ý", () => {
    const v = ticketCheckView(INITIAL_TICKET_CHECK, CTX);
    expect(v).toMatchObject({ state: "idle", version: 1, idle: "Chưa kiểm phiên bản 1.", hint: null });
    expect(v.button.disabled).toBe(false);
    const saving = ticketCheckView(INITIAL_TICKET_CHECK, { ...CTX, saving: true });
    expect(saving.button.disabled).toBe(true);
    expect(saving.hint).toBeNull();
  });

  it("checking: nút 'Đang kiểm…' vô hiệu, câu đang kiểm, data-version là phiên bản được kiểm", () => {
    const v = ticketCheckView(run([{ type: "start", seq: 1, target: target(1, 2) }]), { ...CTX, baseVersion: 2 });
    expect(v).toMatchObject({ state: "checking", version: 2, checking: "Đang đọc từng ticket trên Jira, có thể mất tới 30 giây.", idle: null });
    expect(v.button).toEqual({ label: "Đang kiểm…", retryIcon: false, disabled: true, busy: true });
  });

  it("done mọi ticket ok: chỉ dòng đếm ok, không item; nút 'Kiểm lại'", () => {
    const v = ticketCheckView(doneState(check(1, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "ok"]])), CTX);
    expect(v.counts).toEqual([{ id: "ok-count", count: 3, text: "3 ticket xem được trên Jira." }]);
    expect(v.items).toEqual([]);
    expect(v).toMatchObject({ state: "done", version: 1, stale: null, empty: null, reason: null, connectLink: false });
    expect(v.button).toEqual({ label: "Kiểm lại", retryIcon: true, disabled: false, busy: false });
  });

  it("done có cảnh báo: item theo thứ tự server, câu theo trạng thái, nơi xuất hiện", () => {
    const v = ticketCheckView(doneState(check(1, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "forbidden"], ["ADM-7", "not_found"]])), CTX);
    expect(v.counts).toEqual([
      { id: "ok-count", count: 1, text: "1 ticket xem được trên Jira." },
      { id: "warn-count", count: 2, text: "2 ticket cần xem lại." },
    ]);
    expect(v.items).toEqual([
      { key: "SMLOG-2", status: "forbidden", text: "Jira từ chối cho bạn xem ticket này.", where: "Dùng ở: Sao Mai (loại việc “họp”); Core API (loại việc “họp”)." },
      { key: "ADM-7", status: "not_found", text: "Không tìm thấy trên Jira hoặc bạn không có quyền xem.", where: "Dùng ở: Nội bộ (ticket log mặc định)." },
    ]);
    for (const i of v.items) expect(i.text).not.toContain("không tồn tại");
  });

  it.each([
    [{ kind: "unreachable", reason: "timeout" } as const, "unreachable", "Đã dừng kiểm giữa chừng. Jira không trả lời kịp."],
    [{ kind: "unreachable", reason: "refused" } as const, "unreachable", "Đã dừng kiểm giữa chừng. Không kết nối được tới Jira."],
    [{ kind: "http", status: 502 } as const, "http", "Đã dừng kiểm giữa chừng. Jira trả lỗi 502."],
    [{ kind: "redirect" } as const, "redirect", "Đã dừng kiểm giữa chừng. Địa chỉ Jira không trả lời như Jira."],
    [{ kind: "not_jira" } as const, "not_jira", "Đã dừng kiểm giữa chừng. Địa chỉ Jira không trả lời như Jira."],
  ])("done dừng giữa chừng (%j): lý do + phần còn lại 'chưa kiểm'", (stopped, code, text) => {
    const v = ticketCheckView(doneState(check(1, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "unchecked"], ["ADM-7", "unchecked"]], stopped)), CTX);
    expect(v.reason).toEqual({ code, text });
    expect(v.counts.map((x) => [x.id, x.count])).toEqual([
      ["ok-count", 1],
      ["unchecked-count", 2],
    ]);
    expect(v.items.map((i) => [i.key, i.status, i.text])).toEqual([
      ["SMLOG-2", "unchecked", "Chưa kiểm được."],
      ["ADM-7", "unchecked", "Chưa kiểm được."],
    ]);
  });

  it("done có skipped: câu trần 50, đếm chung với chưa kiểm", () => {
    const v = ticketCheckView(doneState(check(1, 1, [["SMLOG-1", "ok"], ["ADM-7", "skipped"]])), CTX);
    expect(v.counts.map((x) => x.text)).toEqual(["1 ticket xem được trên Jira.", "1 ticket chưa kiểm."]);
    expect(v.items[0]).toMatchObject({ key: "ADM-7", status: "skipped", text: "Chưa kiểm: mỗi lần kiểm tối đa 50 ticket." });
  });

  it("done bộ không có ticket: câu trống, không dòng đếm, không link kết nối", () => {
    const v = ticketCheckView(doneState(check(1, 1, [])), CTX);
    expect(v).toMatchObject({ empty: "Bộ rule này chưa có ticket nào để kiểm.", counts: [], items: [], connectLink: false, settingsLink: false });
  });

  it("done khi form bẩn: giữ kết quả, ghi 'của phiên bản N đã lưu', nút vô hiệu + gợi ý", () => {
    const v = ticketCheckView(doneState(check(1, 1, [["ADM-7", "not_found"]])), { ...CTX, dirty: true });
    expect(v).toMatchObject({ state: "done", version: 1, stale: "Kết quả của phiên bản 1 đã lưu.", hint: "Lưu trước rồi kiểm." });
    expect(v.button.disabled).toBe(true);
    expect(v.items).toHaveLength(1);
  });

  it("not_checked: câu theo lý do và loại Jira, link Kết nối Jira / Cài đặt Jira (admin)", () => {
    const nc = (reason: "jira_url_not_set" | "not_connected" | "needs_reentry") =>
      run([
        { type: "start", seq: 1, target: target(1, 1) },
        { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome: { kind: "not_checked", reason } },
      ]);
    expect(ticketCheckView(nc("not_connected"), CTX)).toMatchObject({
      state: "not_checked",
      reason: { code: "not_connected", text: "Chưa kiểm ticket: bạn chưa kết nối Jira (Personal Access Token). Bộ rule vẫn đã lưu." },
      connectLink: true,
      settingsLink: false,
    });
    expect(ticketCheckView(nc("not_connected"), { ...CTX, flavor: "cloud" }).reason?.text).toBe("Chưa kiểm ticket: bạn chưa kết nối Jira (email và API token). Bộ rule vẫn đã lưu.");
    expect(ticketCheckView(nc("needs_reentry"), CTX)).toMatchObject({
      reason: { code: "needs_reentry", text: "Chưa kiểm ticket: cần nhập lại thông tin đăng nhập Jira. Bộ rule vẫn đã lưu." },
      connectLink: true,
    });
    const url = nc("jira_url_not_set");
    expect(ticketCheckView(url, CTX)).toMatchObject({
      reason: { code: "jira_url_not_set", text: "Chưa kiểm ticket: admin chưa đặt địa chỉ Jira. Bộ rule vẫn đã lưu." },
      connectLink: false,
      settingsLink: false,
    });
    expect(ticketCheckView(url, { ...CTX, isAdmin: true }).settingsLink).toBe(true);
    expect(ticketCheckView(url, CTX).button).toMatchObject({ label: "Kiểm lại", retryIcon: true });
  });

  it("error: câu theo mã, nút 'Kiểm lại' là nút thử lại", () => {
    const er = (outcome: TicketCheckOutcome) =>
      ticketCheckView(
        run([
          { type: "start", seq: 1, target: target(1, 1) },
          { type: "result", seq: 1, ruleSetId: 1, version: 1, outcome },
        ]),
        CTX,
      );
    expect(er({ kind: "app_error" })).toMatchObject({ state: "error", error: { code: "app_error", text: "Không kiểm được lúc này. Kiểm tra app còn chạy rồi bấm Kiểm lại." } });
    expect(er({ kind: "not_found" }).error).toEqual({ code: "not_found", text: "Không kiểm được: bộ rule hoặc phiên bản này không còn trên app. Tải lại trang để xem bản hiện tại." });
    expect(er({ kind: "app_error" }).button).toMatchObject({ label: "Kiểm lại", disabled: false });
  });
});

describe("ticketCheckOutcomeOf / parseRuleTicketCheck: phản hồi của route", () => {
  const body = { ruleSetId: 1, version: 2, tickets: [{ key: "SMLOG-1", status: "ok" }, { key: "ADM-7", status: "not_found" }], stopped: null };
  it("200 đúng dạng → done; stopped của từng kind", () => {
    expect(ticketCheckOutcomeOf({ status: 200, json: body })).toEqual({ kind: "done", check: body });
    for (const stopped of [{ kind: "redirect" }, { kind: "not_jira" }, { kind: "http", status: 502 }, { kind: "unreachable", reason: "timeout" }]) {
      expect(parseRuleTicketCheck({ ...body, stopped })?.stopped).toEqual(stopped);
    }
  });
  it("200 sai dạng → app_error", () => {
    for (const bad of [
      null,
      { ...body, ruleSetId: 0 },
      { ...body, version: "2" },
      { ...body, tickets: [{ key: "A-1", status: "exists" }] },
      { ...body, tickets: [{ key: "", status: "ok" }] },
      { ...body, stopped: { kind: "boom" } },
      { ...body, stopped: { kind: "http", status: "502" } },
      { ...body, stopped: { kind: "unreachable" } },
      { ...body, stopped: undefined },
    ]) {
      expect(ticketCheckOutcomeOf({ status: 200, json: bad })).toEqual({ kind: "app_error" });
    }
  });
  it("409 theo mã, 404 not_found, còn lại app_error", () => {
    for (const reason of ["jira_url_not_set", "not_connected", "needs_reentry"] as const) {
      expect(ticketCheckOutcomeOf({ status: 409, json: { error: reason } })).toEqual({ kind: "not_checked", reason });
    }
    expect(ticketCheckOutcomeOf({ status: 409, json: { error: "other" } })).toEqual({ kind: "app_error" });
    expect(ticketCheckOutcomeOf({ status: 404, json: { error: "not_found" } })).toEqual({ kind: "not_found" });
    expect(ticketCheckOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ kind: "app_error" });
    expect(ticketCheckOutcomeOf({ status: 500, json: null })).toEqual({ kind: "app_error" });
    expect(ticketCheckOutcomeOf(null)).toEqual({ kind: "app_error" });
  });
});

describe("savedTicketWarning: câu cạnh nút Lưu (192)", () => {
  const state = run([
    { type: "start", seq: 1, target: target(1, 2) },
    { type: "result", seq: 1, ruleSetId: 1, version: 2, outcome: done(check(1, 2, [["SM-1", "ok"], ["SM-2", "not_found"], ["SM-3", "forbidden"], ["SM-4", "unchecked"]])) },
  ]);

  it("đếm ticket không thấy hoặc không có quyền của đúng phiên bản vừa lưu", () => {
    expect(savedTicketWarning(state, 1, 2)).toBe(2);
  });

  it("không nói gì khi khác bộ, khác phiên bản, chưa lưu hay chưa kiểm xong", () => {
    expect(savedTicketWarning(state, 2, 2)).toBe(0);
    expect(savedTicketWarning(state, 1, 3)).toBe(0);
    expect(savedTicketWarning(state, 1, null)).toBe(0);
    expect(savedTicketWarning(INITIAL_TICKET_CHECK, 1, 2)).toBe(0);
  });
});
