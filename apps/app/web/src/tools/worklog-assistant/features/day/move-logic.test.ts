import { describe, expect, it } from "vitest";
import type { DayRead, MyWorklogDto } from "./api.ts";
import { moveOutcomeOf, type MoveOutcome, type MoveStop } from "./move-api.ts";
import {
  allDone,
  applyOutcome,
  applyReread,
  autoRereads,
  dayPhrase,
  hasOldCopy,
  leftoverOf,
  leftoverSentence,
  lineHint,
  lineView,
  mainAction,
  markMoving,
  movedSummary,
  newBatch,
  nextWaiting,
  pickedMoveDay,
  requeue,
  resendable,
  resultTitle,
  stopView,
  targetCheck,
  weekdayDate,
  type MoveBatch,
} from "./move-logic.ts";

const TODAY = "2026-12-29";
const FROM = TODAY;
const TO = "2026-12-28";

const wl = (id: string, issueKey = `SM-${id}`, startTime = "09:15", timeSpentSeconds = 5400, description?: string): MyWorklogDto => ({
  id,
  issueKey,
  issueSummary: null,
  startedAt: "",
  startTime,
  timeSpentSeconds,
  issueUrl: `https://jira.test/browse/${issueKey}`,
  ...(description === undefined ? {} : { description }),
});
const batch = (n = 3): MoveBatch => newBatch(Array.from({ length: n }, (_, i) => wl(String(i + 1))), FROM, TO, TODAY);
const moved: MoveOutcome = { kind: "moved", warnings: [] };
const post = (status: number, json: unknown) => moveOutcomeOf({ status, json });
const lost = moveOutcomeOf(null);
/** Chạy lô với các kết quả theo thứ tự gửi, như hook. */
function run(start: MoveBatch, outcomes: MoveOutcome[]): { batch: MoveBatch; sent: string[] } {
  let b = start;
  const sent: string[] = [];
  for (let w = nextWaiting(b); w !== null; w = nextWaiting(b)) {
    sent.push(w.id);
    b = applyOutcome(markMoving(b, w.id), w.id, outcomes[sent.length - 1] ?? moved);
  }
  return { batch: b, sent };
}
const kinds = (b: MoveBatch) => b.lines.map((l) => l.state.kind);
const read = (date: string, ids: string[]): DayRead => ({
  kind: "ok",
  day: { date, today: TODAY, readAt: "", readTime: "10:00", totalSeconds: 0, worklogs: ids.map((id) => wl(id)) },
});
const failedRead: DayRead = { kind: "failed", failure: { kind: "app_error" } };

describe("lô chuyển ngày (204 D-9)", () => {
  it("gửi tuần tự, xong hết thì allDone", () => {
    const r = run(batch(), [moved, moved, moved]);
    expect(r.sent).toEqual(["1", "2", "3"]);
    expect(allDone(r.batch)).toBe(true);
    expect(movedSummary(r.batch)).toMatchObject({ ids: ["1", "2", "3"], seconds: 16200, to: TO });
  });

  it("AC-15 lỗi riêng dòng thì các dòng sau vẫn chạy", () => {
    const r = run(batch(), [moved, post(409, { error: "worklog_restricted" }), moved]);
    expect(r.sent).toEqual(["1", "2", "3"]);
    expect(kinds(r.batch)).toEqual(["moved", "failed", "moved"]);
    expect(r.batch.stop).toBeNull();
    expect(mainAction(r.batch)).toBeNull();
    expect(resultTitle(r.batch)).toBe("Đã chuyển 2/3 worklog sang hôm qua, 28/12");
  });

  const stops: Array<[string, MoveOutcome, MoveStop["kind"]]> = [
    ["unreachable", post(200, { status: "failed", error: { kind: "unreachable" } }), "unreachable"],
    ["http", post(200, { status: "failed", error: { kind: "http", status: 500 } }), "http"],
    ["redirect", post(200, { status: "failed", error: { kind: "redirect" } }), "redirect"],
    ["not_jira", post(200, { status: "failed", error: { kind: "not_jira" } }), "not_jira"],
    ["jira_check_failed", post(422, { error: "jira_check_failed", check: { kind: "unreachable" } }), "unreachable"],
    ["invalid_date", post(400, { error: "invalid_date" }), "invalid"],
    ["invalid_input", post(400, { error: "invalid_input" }), "invalid"],
    ["needs_reentry", post(409, { error: "needs_reentry" }), "needs_reentry"],
    ["identity_changed", post(409, { error: "needs_reentry", reason: "identity_changed" }), "identity_changed"],
    ["not_connected", post(409, { error: "not_connected" }), "not_connected"],
    ["jira_url_not_set", post(409, { error: "jira_url_not_set" }), "jira_url_not_set"],
  ];
  it.each(stops)("AC-16 %s thì dừng, dòng sau chưa gửi", (_, outcome, stop) => {
    const r = run(batch(), [moved, outcome]);
    expect(r.sent).toEqual(["1", "2"]);
    expect(kinds(r.batch)).toEqual(["moved", "failed", "not_sent"]);
    expect(r.batch.stop).toMatchObject({ issueKey: "SM-2", reason: { kind: stop } });
    expect(lineView(r.batch.lines[1]!, FROM, TODAY)).toMatchObject({ status: "Chưa chuyển", reason: null, jira: false });
  });

  it("nút chính và danh sách gửi lại theo loại lỗi chung", () => {
    const after = (outcome: MoveOutcome) => run(batch(), [moved, outcome]).batch;
    const unreachable = after(post(200, { status: "failed", error: { kind: "unreachable" } }));
    expect(mainAction(unreachable)).toEqual({ kind: "retry", count: 2 });
    expect(run(requeue(unreachable), []).sent).toEqual(["2", "3"]);
    for (const error of ["needs_reentry", "not_connected"]) {
      const b = after(post(409, { error }));
      expect(mainAction(b), error).toEqual({ kind: "connect" });
      expect(resendable(b), error).toEqual([]);
    }
    for (const outcome of [post(409, { error: "jira_url_not_set" }), post(400, { error: "invalid_date" })]) expect(mainAction(after(outcome))).toBeNull();
  });

  it("AC-6 server đọc thấy ngày cũ: chuyển lại được; thấy ngày đích: đã chuyển; ngày thứ ba: không gửi lại", () => {
    const uncertain = (jiraDate: string) => post(200, { status: "uncertain", error: { kind: "unreachable" }, jiraDate });
    const old = run(batch(1), [uncertain(FROM)]).batch;
    expect(mainAction(old)).toEqual({ kind: "retry", count: 1 });
    expect(lineView(old.lines[0]!, FROM, TODAY).reason).toBe("Vừa đọc lại thì vẫn ở hôm nay, 29/12. Chuyển lại được, không sinh thêm worklog.");
    expect(resultTitle(old)).toBe("Chưa rõ Jira đã chuyển chưa");
    expect(allDone(run(batch(1), [uncertain(TO)]).batch)).toBe(true);
    const third = run(batch(1), [uncertain("2026-12-25")]).batch;
    expect(mainAction(third)).toBeNull();
    expect(lineView(third.lines[0]!, FROM, TODAY)).toMatchObject({ reason: "Jira đang ghi ở Thứ Sáu, 25/12.", go: "2026-12-25", jira: false });
  });

  it("chưa đọc được: chỉ Đọc lại, không gửi lại khi chưa biết", () => {
    const b = run(batch(), [moved, lost]).batch;
    expect(mainAction(b)).toEqual({ kind: "reread" });
    expect(resendable(b)).toEqual(["3"]);
    expect(autoRereads(b)).toBe(true);
    const busy = run(batch(), [post(409, { error: "move_in_progress" })]).batch;
    expect(autoRereads(busy)).toBe(false);
    expect(kinds(busy)).toEqual(["uncertain", "not_sent", "not_sent"]);
  });

  describe("đọc lại", () => {
    const b = () => run(batch(), [moved, lost]).batch;

    it("thấy ở ngày đích: đã chuyển, câu lỗi mất, còn dòng chưa gửi", () => {
      for (const by of ["auto", "user"] as const) {
        const next = applyReread(b(), { from: failedRead, to: read(TO, ["1", "2"]) }, by);
        expect(kinds(next)).toEqual(["moved", "moved", "not_sent"]);
        expect(next.stop).toBeNull();
        expect(mainAction(next)).toEqual({ kind: "retry", count: 1 });
      }
    });

    it("AC-11 thấy ở ngày đích nhưng Jira đổi số giờ hay mô tả: xem lại, giữ bản trước khi chuyển", () => {
      const start = newBatch([wl("1", "SM-1", "09:15", 5400, "Sửa form")], FROM, TO, TODAY);
      const at = (there: MyWorklogDto) => {
        const to = read(TO, []);
        const reads = { from: failedRead, to: to.kind === "ok" ? { ...to, day: { ...to.day, worklogs: [there] } } : to };
        return applyReread(run(start, [lost]).batch, reads, "auto");
      };
      const both = at(wl("1", "SM-1", "09:15", 3600, "Khác"));
      expect(both.lines[0]!.state).toEqual({ kind: "check", warnings: ["check_time", "check_description"] });
      expect(both.lines[0]!.worklog.timeSpentSeconds).toBe(5400);
      expect(both.stop).toBeNull();
      expect(movedSummary(both).ids).toEqual(["1"]);
      expect(at(wl("1", "SM-1", "09:15", 3600, "Sửa form")).lines[0]!.state).toEqual({ kind: "check", warnings: ["check_time"] });
      expect(at(wl("1", "SM-1", "09:15", 5400)).lines[0]!.state).toEqual({ kind: "check", warnings: ["check_description"] });
      expect(allDone(at(wl("1", "SM-1", "09:15", 5400, "Sửa form")))).toBe(true);
    });

    it("thấy ở ngày cũ: chuyển lại được; chỉ người bấm mới bỏ câu lỗi", () => {
      const reads = { from: read(FROM, ["2", "3"]), to: read(TO, ["1"]) };
      expect(applyReread(b(), reads, "auto").stop).not.toBeNull();
      const next = applyReread(b(), reads, "user");
      expect(next.stop).toBeNull();
      expect(resendable(next)).toEqual(["2", "3"]);
    });

    it("không thấy ở cả hai ngày: không gửi lại", () => {
      const next = applyReread(b(), { from: read(FROM, []), to: read(TO, []) }, "user");
      expect(lineView(next.lines[1]!, FROM, TODAY).reason).toBe("Không thấy ở cả hai ngày: có thể đã bị xoá hoặc đang ở ngày khác.");
      expect(resendable(next)).toEqual(["3"]);
    });

    it("đọc hỏng một hay cả hai ngày mà không thấy: vẫn chưa đọc được", () => {
      for (const reads of [
        { from: failedRead, to: failedRead },
        { from: read(FROM, []), to: failedRead },
        { from: failedRead, to: read(TO, []) },
      ]) {
        const next = applyReread(b(), reads, "user");
        expect(mainAction(next)).toEqual({ kind: "reread" });
        expect(next.stop).not.toBeNull();
      }
    });
  });

  it("tiêu đề khi chưa dòng nào xong", () => {
    const rejected = post(200, { status: "failed", error: { kind: "rejected" } });
    expect(resultTitle(run(batch(1), [rejected]).batch)).toBe("Chưa chuyển được worklog");
    expect(resultTitle(run(batch(2), [rejected, rejected]).batch)).toBe("Chưa chuyển được worklog nào");
  });
});

describe("câu ở dòng (204, bảng copy)", () => {
  const view = (outcome: MoveOutcome) => lineView(run(batch(1), [outcome]).batch.lines[0]!, FROM, TODAY);
  const failed = (error: unknown) => post(200, { status: "failed", error });

  it.each([
    [failed({ kind: "rejected", messages: ["締め切り"] }), "Jira báo: 締め切り"],
    [failed({ kind: "rejected" }), "Jira không nói lý do. Ticket có thể đã đóng hoặc kỳ này đã khoá."],
    [failed({ kind: "forbidden" }), "Jira không cho bạn sửa worklog này."],
    [failed({ kind: "not_found" }), "Jira không cho bạn sửa worklog này."],
    [failed({ kind: "not_applied" }), "Jira nhận lệnh nhưng không đổi ngày. Đổi ngày trên Jira."],
    [post(404, { error: "worklog_not_found" }), "Không tìm thấy trên Jira: có thể đã bị xoá, hoặc bạn không còn quyền xem."],
    [post(409, { error: "worklog_restricted" }), "Chỉ một nhóm được xem worklog này; chuyển bằng tool có thể làm mất giới hạn đó. Đổi ngày trên Jira."],
    [lost, "Bấm Đọc lại để xem nó đang ở ngày nào."],
  ])("%o", (outcome, sentence) => {
    expect(view(outcome)).toMatchObject({ reason: sentence, jira: true, go: null });
  });

  it("worklog_changed chỉ có link Xem ngày", () => {
    expect(view(post(409, { error: "worklog_changed", date: "2025-12-25" }))).toMatchObject({
      reason: "Jira đang ghi ở Thứ Năm, 25/12/2025, có thể vừa được sửa ở nơi khác.",
      jira: false,
      go: "2025-12-25",
    });
  });

  it("AC-11 chỉ hiện phần Jira đã đổi; giữ bản trước khi chuyển", () => {
    const long = `${"x".repeat(1000)}…`;
    const start = newBatch([wl("1", "SM-1", "09:15", 5400, long)], FROM, TO, TODAY);
    const check = (warnings: unknown) => run(start, [post(200, { status: "moved", warnings })]).batch;
    const both = check(["check_time", "check_description"]);
    expect(hasOldCopy(both)).toBe(true);
    expect(allDone(both)).toBe(false);
    expect(lineView(both.lines[0]!, FROM, TODAY).old).toEqual({ duration: "1h 30m", description: { text: long, truncated: true } });
    expect(lineView(both.lines[0]!, FROM, TODAY).reason).toContain("Jira đổi luôn số giờ và mô tả.");
    expect(lineView(check(["check_time"]).lines[0]!, FROM, TODAY).old).toEqual({ duration: "1h 30m", description: null });
    expect(lineView(check(["check_description"]).lines[0]!, FROM, TODAY).reason).toContain("Jira đổi luôn mô tả.");
  });

  it("chỉ báo cắt khi quá 1000 điểm mã (server thêm …)", () => {
    const truncated = (description: string) => {
      const start = newBatch([wl("1", "SM-1", "09:15", 5400, description)], FROM, TO, TODAY);
      const b = run(start, [post(200, { status: "moved", warnings: ["check_description"] })]).batch;
      return lineView(b.lines[0]!, FROM, TODAY).old?.description?.truncated;
    };
    expect(truncated("x".repeat(1000))).toBe(false);
    expect(truncated("😀".repeat(1000))).toBe(false);
    expect(truncated(`${"😀".repeat(1000)}…`)).toBe(true);
  });
});

describe("worklog còn lại sau khi đóng hộp", () => {
  const rejected = post(200, { status: "failed", error: { kind: "rejected" } });

  it("chỉ đếm dòng còn trên trang và còn được chọn", () => {
    const left = leftoverOf(run(batch(), [moved, rejected, rejected]).batch);
    expect(leftoverSentence(left, ["2", "3", "9"])).toBe("Còn 2 worklog chưa chuyển, vẫn đang được chọn.");
    expect(leftoverSentence(left, ["3"])).toBe("Còn 1 worklog chưa chuyển, vẫn đang được chọn.");
    expect(leftoverSentence(left, ["1", "9"])).toBeNull();
  });

  it("có dòng Chưa rõ trong số còn lại thì nói chưa xong", () => {
    const left = leftoverOf(run(batch(), [moved, lost]).batch);
    expect(leftoverSentence(left, ["2", "3"])).toBe("Còn 2 worklog chưa xong, vẫn đang được chọn.");
    expect(leftoverSentence(left, ["3"])).toBe("Còn 1 worklog chưa chuyển, vẫn đang được chọn.");
  });

  it("đã biết bị xoá hay đang ở ngày khác thì không tính", () => {
    const outcomes = [
      post(404, { error: "worklog_not_found" }),
      post(409, { error: "worklog_changed", date: "2026-12-25" }),
      post(200, { status: "uncertain", error: { kind: "unreachable" }, jiraDate: "2026-12-25" }),
    ];
    expect(leftoverSentence(leftoverOf(run(batch(), outcomes).batch), ["1", "2", "3"])).toBeNull();
    const gone = applyReread(run(batch(1), [lost]).batch, { from: read(FROM, []), to: read(TO, []) }, "user");
    expect(leftoverSentence(leftoverOf(gone), ["1"])).toBeNull();
  });
});

describe("câu lỗi chung (204, bảng copy)", () => {
  const at = (reason: MoveStop) => stopView({ issueKey: "SM-14", reason });

  it.each<[MoveStop, string]>([
    [{ kind: "unreachable", jira: [] }, "Không kết nối được tới Jira. Thử lại sau."],
    [{ kind: "http", status: 503, jira: [] }, "Jira trả lỗi 503. Thử lại sau."],
    [{ kind: "http", status: 503, jira: ["bảo trì"] }, "Jira báo: bảo trì"],
    [{ kind: "redirect", jira: [] }, "Địa chỉ Jira của app có thể chưa đúng. Báo admin."],
    [{ kind: "not_jira", jira: [] }, "Địa chỉ Jira của app có thể chưa đúng. Báo admin."],
    [{ kind: "uncertain" }, "Kết nối bị ngắt giữa chừng, chưa rõ Jira đã chuyển chưa."],
    [{ kind: "uncertain", status: 500 }, "Jira trả lỗi 500. Thử lại sau."],
    [{ kind: "lost" }, "Không nhận được trả lời từ app, chưa rõ Jira đã chuyển chưa."],
    [{ kind: "move_in_progress" }, "Một lần chuyển khác của bạn chưa xong, có thể ở tab khác. Đợi một lát rồi bấm Đọc lại."],
    [{ kind: "invalid" }, "Ngày này không chọn được nữa. Đóng hộp, bấm Làm mới rồi thử lại."],
  ])("%o", (reason, body) => {
    expect(at(reason)).toEqual({ title: "Tool đã dừng ở SM-14", body });
  });

  it.each<[MoveStop, string]>([
    [{ kind: "needs_reentry" }, "Cần nhập lại token Jira"],
    [{ kind: "identity_changed" }, "Cần nhập lại token Jira"],
    [{ kind: "not_connected" }, "Chưa kết nối Jira"],
    [{ kind: "jira_url_not_set" }, "Chưa đặt địa chỉ Jira"],
  ])("%o có tiêu đề riêng", (reason, title) => {
    expect(at(reason).title).toBe(title);
  });
});

describe("ngày", () => {
  it("tên ngày: hôm qua/hôm nay, còn lại thứ và ngày, thêm năm khi khác năm", () => {
    expect(dayPhrase(TO, TODAY)).toBe("hôm qua, 28/12");
    expect(dayPhrase("2026-12-22", TODAY)).toBe("Thứ Ba, 22/12");
    expect(weekdayDate(TO, TODAY)).toBe("Thứ Hai, 28/12");
    expect(weekdayDate("2026-12-31", "2027-01-02")).toBe("Thứ Năm, 31/12/2026");
  });

  it("ô chọn ngày: 30 ngày, không ngày đang có", () => {
    expect(pickedMoveDay("", FROM, TODAY)).toMatchObject({ min: "2026-11-29", date: null, error: null, hint: "Chọn được từ 29/11/2026 tới hôm nay." });
    for (const value of ["2026-11-28", "2026-12-30", "2016-12-28"]) {
      expect(pickedMoveDay(value, FROM, TODAY).error).toBe("Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026.");
    }
    expect(pickedMoveDay(FROM, FROM, TODAY).error).toBe("Worklog đang ở ngày này rồi. Chọn ngày khác.");
    expect(pickedMoveDay("2026-11-29", FROM, TODAY).date).toBe("2026-11-29");
  });
});

describe("soát ngày đích", () => {
  const line = wl("1", "SM-1", "09:15", 5400, "Sửa form");

  it("mỗi dòng một nhắc: giống hệt, chồng giờ, cùng ticket", () => {
    const twin = wl("9", "SM-1", "13:00", 5400, "Sửa form");
    expect(lineHint(line, [wl("8", "SM-2", "09:00", 9000), twin], "hôm qua")).toEqual({ kind: "same", text: "Hôm qua đã có worklog giống hệt, lúc 13:00." });
    expect(lineHint(line, [wl("8", "SM-20", "09:00", 9000)], "hôm qua")?.text).toBe("Trùng giờ với SM-20, 09:00–11:30.");
    expect(lineHint(line, [wl("8", "SM-20", "09:00", 3600), wl("7", "SM-2", "10:00", 1800)], "hôm qua")?.text).toBe(
      "Trùng giờ với SM-20 và 1 worklog khác.",
    );
    expect(lineHint(line, [wl("8", "SM-1", "14:00", 3600)], "hôm qua")?.text).toBe("Hôm qua đã có SM-1: 1h.");
    // Kề nhau thì không chồng.
    expect(lineHint(line, [wl("8", "SM-2", "10:45", 600), wl("7", "SM-3", "08:15", 3600)], "hôm qua")).toBeNull();
  });

  it("khối ngày đích", () => {
    expect(targetCheck([line], undefined, TO, TODAY).view).toEqual({ kind: "reading", text: "Đang xem hôm qua có gì trên Jira…" });
    expect(targetCheck([line], failedRead, "2026-12-22", TODAY).view).toEqual({
      kind: "unreadable",
      text: "Không xem được ngày này có gì trên Jira. Vẫn chuyển được; tool không nhắc được nếu trùng.",
    });
    expect(targetCheck([line], read(TO, []), TO, TODAY).view).toEqual({ kind: "ok", text: "Hôm qua chưa có worklog nào. Chuyển xong thành", total: "1h 30m", same: null });
  });
});
