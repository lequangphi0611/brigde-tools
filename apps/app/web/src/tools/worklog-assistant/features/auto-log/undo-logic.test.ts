import { describe, expect, it, vi } from "vitest";
import type { AutoLogResultDto } from "../../shared/auto-log-result.ts";
import { allUndone, confirmView, errorView, lineView, mayHaveChanged, parseUndo, resultView, runChange, runKeyOf, targetOf, undoKeyOf, type UndoLine, type UndoResponse } from "./undo-logic.ts";
import { requestUndo, takeUndoRequest, UNDO_REQUEST_MS } from "./undo-request.ts";
import { onUndoFinished, ownUndo, readUndoTarget, runningUndo, runUndo } from "./undo-run.ts";

const result: AutoLogResultDto = {
  id: 7,
  date: "2026-12-29",
  outcome: "logged",
  dueAt: "2026-12-30T03:00:00.000Z",
  ranAt: "2026-12-30T03:00:00.000Z",
  late: false,
  loggedLines: 3,
  loggedMinutes: 360,
  leftLines: 0,
  uncertainLines: 0,
  checkLines: 0,
  missingMinutes: null,
  stopped: null,
  undo: { available: true, undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 3 },
};
const line = (patch: Partial<UndoLine> = {}): UndoLine => ({
  issueKey: "SM-2",
  date: "2026-12-29",
  minutes: 120,
  description: "朝会",
  issueUrl: "https://jira.e2e.test/browse/SM-2",
  status: "failed",
  ...patch,
});
const response = (results: UndoLine[], stopped: UndoResponse["stopped"] = null, undone = 1): UndoResponse => ({
  results,
  stopped,
  result: { ...result, undo: { available: true, undoneLines: undone, undoneMinutes: 180, uncertainLines: 0, openLines: 2 } },
});

describe("207 hỏi lại", () => {
  it("lần đầu nói ngày và số worklog; phần còn lại thì câu khác", () => {
    expect(confirmView(targetOf(result))).toEqual({ title: "Hoàn tác lần tự log T3 29/12?", action: "Xoá 3 worklog trên Jira" });
    // Dòng chưa rõ người dùng đã tự quyết: chưa dòng nào `undone` mà chỉ còn 2 để thử.
    for (const undo of [{ undoneLines: 1, uncertainLines: 0, openLines: 2 }, { undoneLines: 0, uncertainLines: 1, openLines: 3 }, { undoneLines: 0, uncertainLines: 0, openLines: 2 }])
      expect(confirmView(targetOf({ ...result, undo: { available: true, undoneMinutes: 0, ...undo } }))).toEqual({ title: "Hoàn tác phần còn lại?", action: "Xoá phần còn lại trên Jira" });
  });
});

describe("207 kết quả", () => {
  const view = (r: UndoResponse) => resultView(r, targetOf(result));

  it("tiêu đề theo tổng đã hoàn tác trên số đã log; chỉ liệt kê dòng chưa hoàn tác", () => {
    const v = view(response([line({ status: "undone" }), line()], null, 2));
    expect([v.title, v.texts, v.action, v.lines.length]).toEqual(["Đã hoàn tác 2/3 dòng", [], null, 1]);
    expect(view(response([line()], null, 0)).title).toBe("Chưa hoàn tác được dòng nào");
  });
  it("có chưa rõ thì câu chính là chưa rõ", () => {
    const one = view(response([line({ status: "uncertain" })], "uncertain"));
    expect([one.title, one.texts, one.action]).toEqual(["Chưa rõ SM-2 đã xoá trên Jira chưa", ["Đã hoàn tác 1/3 dòng, app đã dừng."], "again"]);
    const two = view(response([line({ status: "uncertain" }), line({ status: "uncertain" })]));
    expect([two.title, two.texts]).toEqual(["Chưa rõ 2 dòng đã xoá trên Jira chưa", ["Đã hoàn tác 1/3 dòng."]]);
    expect(view(response([line({ status: "uncertain" })], "uncertain", 0)).texts).toEqual([]);
    expect(view(response([line({ status: "uncertain" }), line({ status: "not_attempted" })], "uncertain", 0)).texts).toEqual(["Đã hoàn tác 0/3 dòng, app đã dừng."]);
  });
  it("câu dừng và nút", () => {
    const of = (stopped: UndoResponse["stopped"]) => view(response([line()], stopped));
    expect([of("unauthorized").texts, of("unauthorized").action]).toEqual([["Token Jira không dùng được nữa, app đã dừng."], "connect"]);
    expect([of("unreachable").texts, of("unreachable").action]).toEqual([["Jira đang không dùng được, app đã dừng."], "again"]);
    expect(of("deadline").texts).toEqual(["Jira trả lời chậm, app mới làm tới đây."]);
    expect(of("storage").texts).toEqual(["App không lưu được nên đã dừng. Gặp lại thì báo admin."]);
  });
  it("hết sạch chỉ khi không dừng và mọi dòng đã hoàn tác", () => {
    expect(allUndone(response([line({ status: "undone" })]))).toBe(true);
    expect(allUndone(response([line({ status: "undone" })], "storage"))).toBe(false);
    expect(allUndone(response([line({ status: "kept", reason: "gone" })]))).toBe(false);
  });
  it("nhãn và lý do từng dòng", () => {
    const of = (patch: Partial<UndoLine>) => {
      const v = lineView(line(patch));
      return [v.label, v.why];
    };
    expect(of({ status: "kept", reason: "changed" })).toEqual(["Còn trên Jira", "Đã sửa trên Jira nên app để nguyên."]);
    expect(of({ status: "kept", reason: "gone" })).toEqual(["Không còn trên Jira", "Đã bị xoá từ trước."]);
    expect(of({ status: "kept", reason: "draft_full" })).toEqual(["Còn trên Jira", "Nháp 29/12 đã đủ 30 dòng."]);
    expect(of({ error: { kind: "forbidden", messages: ["権限がありません"] } })).toEqual(["Còn trên Jira", "Jira báo: 権限がありません"]);
    expect(of({ error: { kind: "forbidden" } })).toEqual(["Còn trên Jira", "Jira không cho xoá worklog này."]);
    for (const error of [{ kind: "unauthorized" }, { kind: "unreachable" }, { kind: "http", status: 503 }, undefined]) expect(of({ error })).toEqual(["Còn trên Jira", ""]);
    expect(of({ status: "uncertain" })).toEqual(["Chưa rõ", "Đã về nháp. Hoàn tác tiếp để kiểm lại."]);
    expect(of({ status: "not_attempted" })).toEqual(["Còn trên Jira", ""]);
  });
});

describe("207 phản hồi và lỗi", () => {
  it("200 đúng dạng; 200 hỏng là chưa rõ; mã khác là từ chối", () => {
    const body = { results: [line({ status: "undone" })], stopped: null, days: [], result: null };
    expect(parseUndo(200, body)).toMatchObject({ kind: "done", response: { stopped: null } });
    for (const bad of [null, { ...body, results: [{}] }, { ...body, stopped: "x" }]) expect(parseUndo(200, bad)).toEqual({ kind: "lost" });
    expect(parseUndo(409, { error: "undo_expired" })).toMatchObject({ kind: "refused", error: "undo_expired" });
  });
  it("câu và nút theo mã", () => {
    const of = (error: string, extra: object = {}) => {
      const v = errorView({ kind: "refused", error, ...extra });
      return [v.text, v.action];
    };
    expect(of("batch_in_progress")).toEqual(["Đang log hoặc hoàn tác ở nơi khác. Đợi một lát rồi thử lại.", "retry"]);
    expect(of("needs_reentry")).toEqual(["Token Jira không dùng được nữa.", "connect"]);
    expect(of("needs_reentry", { reason: "identity_changed" })).toEqual(["Token Jira đang thuộc tài khoản khác.", "connect"]);
    expect(of("not_connected")).toEqual(["Chưa kết nối Jira.", "connect"]);
    expect(of("jira_url_not_set")).toEqual(["Chưa có địa chỉ Jira. Báo admin.", null]);
    expect(of("jira_check_failed", { check: { kind: "unreachable" } })).toEqual(["Jira đang không dùng được. Thử lại sau.", "retry"]);
    for (const kind of ["redirect", "not_jira"]) expect(of("jira_check_failed", { check: { kind } })).toEqual(["Địa chỉ Jira có thể chưa đúng. Báo admin.", null]);
    expect(of("undo_expired")).toEqual(["Đã quá 7 ngày. Cần thì xoá trên Jira.", null]);
    for (const error of ["nothing_to_undo", "result_not_found"]) expect(of(error)).toEqual(["Không còn dòng nào để hoàn tác.", null]);
    for (const error of ["invalid_input", "internal", ""]) expect(of(error)).toEqual(["App gặp lỗi. Tải lại trang rồi thử lại.", null]);
    expect(errorView({ kind: "lost" })).toEqual({ title: "Chưa rõ đã hoàn tác chưa", text: "Mất kết nối với app. App có thể vẫn đang làm.", action: "look" });
  });
  it("chỉ lời từ chối trước khi chạy mới khỏi đọc lại worklog", () => {
    expect(mayHaveChanged({ kind: "lost" })).toBe(true);
    expect(mayHaveChanged({ kind: "refused", error: "nothing_to_undo" })).toBe(true);
    expect(mayHaveChanged({ kind: "refused", error: "batch_in_progress" })).toBe(false);
  });
});

describe("207 yêu cầu mở hộp và lời gọi", () => {
  it("lấy đúng một lần, đúng ngày, có hạn", () => {
    requestUndo("2026-12-29", 0);
    expect(takeUndoRequest("2026-12-28", 0)).toBe(false);
    expect(takeUndoRequest("2026-12-29", 0)).toBe(true);
    expect(takeUndoRequest("2026-12-29", 0)).toBe(false);
    requestUndo("2026-12-29", 0);
    expect(takeUndoRequest("2026-12-29", UNDO_REQUEST_MS + 1)).toBe(false);
  });
  it("gọi lần nữa khi đang chạy nhận lại đúng lời gọi đó; mất mạng vẫn làm mới, không gọi lại", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("network"));
    vi.stubGlobal("fetch", fetch);
    const client = { invalidateQueries: vi.fn().mockResolvedValue(undefined) };
    const settled = vi.fn();
    const off = onUndoFinished(settled);
    const first = runUndo(client, 7);
    expect(runningUndo(7)).toBe(first);
    expect(runUndo(client, 7)).toBe(first);
    expect(await first).toEqual({ kind: "lost" });
    expect(runningUndo(7)).toBeUndefined();
    off();
    vi.unstubAllGlobals();
    expect([fetch.mock.calls.length, client.invalidateQueries.mock.calls.length, settled.mock.calls.length]).toEqual([1, 1, 1]);
  });
});

describe("207 mở hộp theo bản đọc sau yêu cầu", () => {
  const signal = () => new AbortController().signal;
  const dayResult = { ...result, checks: [] };

  it("đọc đúng một lần sau yêu cầu; còn hoàn tác được thì mở", async () => {
    requestUndo(result.date);
    const read = vi.fn().mockResolvedValue(dayResult);
    expect(await readUndoTarget(result.date, signal(), read)).toEqual(targetOf(result));
    expect(read).toHaveBeenCalledTimes(1);
    expect(takeUndoRequest(result.date)).toBe(false);
  });
  it("không còn gì: lấy yêu cầu, không mở; đọc lỗi: mở hộp báo lỗi; bị huỷ thì để yêu cầu lại", async () => {
    requestUndo(result.date);
    expect(await readUndoTarget(result.date, signal(), () => Promise.resolve(null))).toBeNull();
    expect(takeUndoRequest(result.date)).toBe(false);
    requestUndo(result.date);
    expect(await readUndoTarget(result.date, signal(), () => Promise.reject(new Error("x")))).toMatchObject({ date: result.date, failed: true });
    expect(takeUndoRequest(result.date)).toBe(false);
    requestUndo(result.date);
    const aborted = new AbortController();
    aborted.abort();
    expect(await readUndoTarget(result.date, aborted.signal, () => Promise.resolve(dayResult))).toBeNull();
    expect(takeUndoRequest(result.date)).toBe(true);
  });
});

describe("207 kết quả đổi do chính tab này vừa hoàn tác", () => {
  it("đúng số app vừa trả lời thì trang đã tự đọc lại; số khác là thay đổi từ nơi khác", async () => {
    const after = { ...result, id: 21, undo: { ...result.undo!, undoneLines: 2, openLines: 1 } };
    const body = { results: [], stopped: null, days: [], result: after };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(body) }));
    await runUndo({ invalidateQueries: vi.fn().mockResolvedValue(undefined) }, 21);
    vi.unstubAllGlobals();
    expect(ownUndo(after)).toBe(true);
    expect(ownUndo({ ...after, undo: { ...after.undo, undoneLines: 3 } })).toBe(false);
    expect(ownUndo(result)).toBe(false);
  });
});

describe("207 trang đọc lại khi kết quả đổi", () => {
  const at = (undoneLines: number, uncertainLines = 0, id = 7) => ({ ...result, id, undo: { ...result.undo!, undoneLines, uncertainLines } });

  it("lần chạy mới, hay số đã hoàn tác hoặc chưa rõ đổi", () => {
    expect(runChange(undefined, at(0))).toBeNull();
    expect(runChange(runKeyOf(null), at(0))).toBe("run");
    expect(runChange(runKeyOf(at(0)), at(0, 0, 8))).toBe("run");
    expect(runChange(runKeyOf(at(0)), at(1))).toBe("undo");
    expect(runChange(runKeyOf(at(0)), at(0, 1))).toBe("undo");
    expect(runChange(runKeyOf(at(1)), at(1))).toBeNull();
    expect(runChange(runKeyOf(at(1)), null)).toBeNull();
  });
});

describe("207 bảng nháp đọc lại khối Đã log", () => {
  it("chỉ số đã hoàn tác và chưa rõ làm đổi dấu", () => {
    const key = (undoneLines: number, uncertainLines: number) => undoKeyOf({ ...result, undo: { ...result.undo!, undoneLines, uncertainLines } });
    expect(new Set([key(0, 0), key(1, 0), key(0, 1)]).size).toBe(3);
    expect(undoKeyOf({ ...result, undo: null })).toBe(key(0, 0));
  });
});
