import { describe, expect, it } from "vitest";
import {
  afterFailure,
  applyPrefill,
  bodyCount,
  editBody,
  aboutLabel,
  EMPTY_DRAFT,
  sendInput,
  errorOutcome,
  isDirty,
  pruneSelected,
  recipientsOf,
  matchPeople,
  outcomeAfterChange,
  visibleNotice,
  skippedSentence,
  toOptions,
  validateDraft,
  type Draft,
} from "./compose-logic.ts";

const people = [
  { userId: 2, username: "an" },
  { userId: 3, username: "Binh" },
];
const draft = (over: Partial<Draft>): Draft => ({ ...EMPTY_DRAFT, ...over });

describe("bodyCount", () => {
  it("đếm code point sau khi cắt hai đầu", () => {
    expect(bodyCount("  😀a \n")).toBe(2);
    expect(bodyCount(" \n ")).toBe(0);
  });
});

describe("validateDraft (AC-13)", () => {
  it("trống hết thì nêu cả ba", () => {
    expect(validateDraft(EMPTY_DRAFT)).toEqual({ to: "Chọn người nhận.", level: "Chọn mức.", body: "Nhập nội dung." });
  });

  it("chọn từng người mà không chọn ai", () => {
    expect(validateDraft(draft({ mode: "people", level: "info", body: "a" }))).toEqual({ to: "Chọn ít nhất một người." });
  });

  it("quá 1.000 ký tự thì nói số ký tự vượt; đúng 1.000 emoji thì được", () => {
    expect(validateDraft(draft({ mode: "everyone", level: "info", body: "😀".repeat(1000) }))).toEqual({});
    expect(validateDraft(draft({ mode: "everyone", level: "info", body: "あ".repeat(1001) }))).toEqual({ body: "Dài quá 1 ký tự. Rút gọn rồi gửi." });
    expect(validateDraft(draft({ mode: "everyone", level: "info", body: "a".repeat(2234) }))).toEqual({ body: "Dài quá 1.234 ký tự. Rút gọn rồi gửi." });
  });
});

describe("recipientsOf", () => {
  it("dựng `to` theo cách chọn", () => {
    expect(recipientsOf(draft({ mode: "everyone" }))).toEqual({ kind: "everyone" });
    expect(recipientsOf(draft({ mode: "tool:todo" }))).toEqual({ kind: "tool", tool: "todo" });
    expect(recipientsOf(draft({ mode: "people", selected: [3] }))).toEqual({ kind: "people", userIds: [3] });
  });
});

describe("toOptions", () => {
  it("tool không có ai thì khoá, tên lấy từ registry", () => {
    const options = toOptions({ people, tools: [{ tool: "todo", userIds: [2] }, { tool: "x", userIds: [] }] }, (id) => id.toUpperCase());
    expect(options).toEqual([
      { value: "", label: "Chọn người nhận…", disabled: false },
      { value: "tool:todo", label: "Mọi người dùng TODO (1)", disabled: false },
      { value: "tool:x", label: "Mọi người dùng X (0)", disabled: true },
      { value: "everyone", label: "Tất cả (2)", disabled: false },
      { value: "people", label: "Chọn từng người…", disabled: false },
    ]);
  });
});

describe("matchPeople", () => {
  it("lọc theo tên, không phân biệt hoa thường", () => {
    expect(matchPeople(people, " bin ")).toEqual([people[1]]);
    expect(matchPeople(people, "")).toEqual(people);
  });
});

describe("skippedSentence (AC-4, AC-13)", () => {
  it("nêu tên kèm lý do; người không còn thì đếm", () => {
    expect(skippedSentence([])).toBeNull();
    expect(
      skippedSentence([
        { userId: 2, username: "tuan-vo", reason: "locked" },
        { userId: 1, username: "fake-user", reason: "self" },
        { userId: 9, username: null, reason: "not_found" },
      ]),
    ).toBe("Bỏ qua 3 người: tuan-vo (đang khoá), fake-user (chính bạn), 1 người không còn trong app.");
  });
});

describe("applyPrefill (điền sẵn của 224–226)", () => {
  const prefill = { people: [{ userId: 2, username: "an" }, { userId: 7, username: "cu" }], body: "chào" };

  it("chỉ giữ người còn gửi được và nói đã bỏ ai", () => {
    const applied = applyPrefill(draft({ level: "info" }), prefill, people);
    expect(applied.draft).toMatchObject({ mode: "people", selected: [2], body: "chào", level: "info" });
    expect(applied.notice).toBe("Đã bỏ cu: không gửi tin được cho người này.");
  });

  it("bỏ nhiều người, bỏ hết", () => {
    const two = { people: [...prefill.people, { userId: 8, username: "moi" }] };
    expect(applyPrefill(draft({ body: "giữ" }), two, people)).toMatchObject({ notice: "Đã bỏ cu, moi: không gửi tin được cho những người này.", draft: { body: "giữ" } });
    expect(applyPrefill(EMPTY_DRAFT, { people: [{ userId: 7, username: "cu" }] }, people).notice).toBe("Không còn ai trong danh sách nhận được tin. Chọn người khác.");
  });
});

describe("điền sẵn mức (224)", () => {
  it("có mức thì chọn sẵn, không có thì giữ mức của nháp", () => {
    const one = { people: [people[0]!] };
    expect(applyPrefill(EMPTY_DRAFT, { ...one, level: "info" }, people).draft.level).toBe("info");
    expect(applyPrefill(draft({ level: "important" }), one, people).draft.level).toBe("important");
    expect(applyPrefill(EMPTY_DRAFT, one, people).draft.level).toBeNull();
  });
});

describe("lỗi của server khi soạn tiếp", () => {
  const to = errorOutcome("no_recipients");

  it("lỗi người nhận ở lại tới khi chọn lại", () => {
    expect(outcomeAfterChange(to, { body: "a" })).toEqual(to);
    expect(outcomeAfterChange(to, { selected: [3] })).toBeNull();
    expect(outcomeAfterChange(to, { mode: "everyone" })).toBeNull();
  });

  it("lỗi khác mất khi soạn tiếp", () => {
    expect(outcomeAfterChange({ kind: "rejected" }, { body: "a" })).toBeNull();
    expect(outcomeAfterChange(errorOutcome("body_required"), { body: "a" })).toBeNull();
    expect(outcomeAfterChange(null, { body: "a" })).toBeNull();
  });

  it("đang báo lỗi người nhận thì không thêm câu 'không còn ai trong danh sách'; câu bỏ một phần vẫn hiện", () => {
    const all = applyPrefill(EMPTY_DRAFT, { people: [{ userId: 7, username: "cu" }] }, people).notice;
    expect(visibleNotice(all, to)).toBeNull();
    expect(visibleNotice(all, null)).toBe(all);
    expect(visibleNotice("Đã bỏ cu: không gửi tin được cho người này.", to)).toBe("Đã bỏ cu: không gửi tin được cho người này.");
  });
});

describe("afterFailure", () => {
  const rejected = errorOutcome(null, 0, true);
  const unknown = errorOutcome(null);
  const to = errorOutcome("no_recipients");

  it("mất câu trả lời thì chỉ báo chưa rõ", () => {
    expect(afterFailure(false, unknown)).toEqual({ outcome: null, unsure: true });
  });

  it("chưa từng mất câu trả lời thì giữ nguyên lỗi của lần này", () => {
    expect(afterFailure(false, rejected)).toEqual({ outcome: rejected, unsure: false });
    expect(afterFailure(false, to)).toEqual({ outcome: to, unsure: false });
  });

  it("lần trước chưa rõ thì 4xx lần này không nói được là chưa ai nhận; lỗi ô vẫn hiện", () => {
    expect(afterFailure(true, rejected)).toEqual({ outcome: null, unsure: true });
    expect(afterFailure(true, to)).toEqual({ outcome: to, unsure: true });
    expect(afterFailure(true, errorOutcome("body_required"))).toMatchObject({ outcome: { kind: "body" }, unsure: true });
  });
});

describe("isDirty", () => {
  it("chỉ tính nội dung chưa gửi", () => {
    expect(isDirty(draft({ mode: "everyone", level: "info", body: "  " }))).toBe(false);
    expect(isDirty(draft({ body: "a" }))).toBe(true);
  });
});

describe("errorOutcome", () => {
  it("lỗi của người nhận và của nội dung về đúng ô", () => {
    expect(errorOutcome("no_recipients")).toEqual({ kind: "to", text: "Không còn ai nhận được tin này. Chọn người khác." });
    expect(errorOutcome("invalid_input")).toEqual({ kind: "to", text: "Danh sách người nhận vừa đổi. Chọn lại người nhận." });
    expect(errorOutcome("body_required")).toEqual({ kind: "body", text: "Nhập nội dung." });
    expect(errorOutcome("body_too_long", 1005)).toEqual({ kind: "body", text: "Dài quá 5 ký tự. Rút gọn rồi gửi." });
    // Client đếm không vượt mà server vẫn từ chối: không biết số vượt thì nêu trần.
    expect(errorOutcome("body_too_long", 900)).toEqual({ kind: "body", text: "Dài quá 1.000 ký tự. Rút gọn rồi gửi." });
  });

  it("mất câu trả lời hay mã ngoài danh sách thì vẫn có câu báo", () => {
    for (const code of [null, "forbidden", "payload_too_large", "mã lạ"]) expect(errorOutcome(code)).toEqual({ kind: "unknown" });
  });

  it("server từ chối bằng 4xx thì biết chắc chưa ai nhận, kể cả khi thân không có mã", () => {
    for (const code of [null, "mã lạ"]) expect(errorOutcome(code, 0, true)).toEqual({ kind: "rejected" });
    expect(errorOutcome("no_recipients", 0, true).kind).toBe("to");
  });
});

describe("pruneSelected (danh sách người nhận tải lại)", () => {
  const names = new Map([[2, "an"], [7, "cu"]]);

  it("bỏ người không còn gửi được và nói tên", () => {
    const pruned = pruneSelected(draft({ mode: "people", selected: [2, 7], body: "a" }), names, people);
    expect(pruned).toEqual({ draft: draft({ mode: "people", selected: [2], body: "a" }), notice: "Đã bỏ cu: không gửi tin được cho người này." });
  });

  it("không chọn từng người thì bỏ lặng lẽ", () => {
    const pruned = pruneSelected(draft({ mode: "everyone", selected: [2, 7] }), names, people);
    expect(pruned).toEqual({ draft: draft({ mode: "everyone", selected: [2] }), notice: null });
  });

  it("không ai bị bỏ thì không đổi gì", () => {
    expect(pruneSelected(draft({ mode: "people", selected: [2] }), names, people)).toBeNull();
  });
});

describe('ô "Ghi là đã …" (234)', () => {
  const at = (time: string, day = "30") => new Date(`2026-12-${day}T${time}:00+07:00`).toISOString();
  const toolName = (id: string) => ({ "worklog-assistant": "Worklog Assistant" })[id] ?? id;
  const outage = { kind: "outage", service: "jira", from: at("16:20"), to: null } as const;
  const one = { people: [people[0]!] };

  it("điền sẵn có việc thì tick sẵn; không có việc thì ô mất", () => {
    const filled = applyPrefill(EMPTY_DRAFT, { ...one, about: outage }, people).draft;
    expect(filled.about).toEqual({ value: outage, on: true });
    expect(applyPrefill(filled, one, people).draft.about).toBeNull();
  });

  it("chỉ gửi việc khi đang chọn", () => {
    const base = draft({ mode: "everyone", level: "info", body: " a " });
    expect(sendInput(base)).toEqual({ to: { kind: "everyone" }, level: "info", body: "a" });
    expect(sendInput({ ...base, about: { value: outage, on: false } })).not.toHaveProperty("about");
    expect(sendInput({ ...base, about: { value: outage, on: true } })).toMatchObject({ about: outage });
  });

  it("danh sách người nhận tải lại thì ô vẫn còn, kể cả khi đang bỏ chọn", () => {
    const about = { value: outage, on: false };
    const pruned = pruneSelected(draft({ mode: "people", selected: [2, 7], about }), new Map([[2, "an"], [7, "cu"]]), people);
    expect(pruned?.draft.about).toEqual(about);
  });

  it("nhãn theo loại việc, cùng ngày hay khác ngày", () => {
    expect(aboutLabel(outage, toolName)).toBe("Ghi là đã báo lần Jira lỗi từ 16:20 ngày 30/12");
    expect(aboutLabel({ ...outage, to: at("16:40") }, toolName)).toBe("Ghi là đã báo lần Jira lỗi từ 16:20 tới 16:40 ngày 30/12");
    expect(aboutLabel({ ...outage, service: "ai", from: at("23:10", "29"), to: at("00:40") }, toolName)).toBe("Ghi là đã báo lần AI lỗi từ 23:10 ngày 29/12 tới 00:40 ngày 30/12");
    expect(aboutLabel({ kind: "error", tool: "worklog-assistant", code: "jira_check_failed:unauthorized" }, toolName)).toBe("Ghi là đã hỏi về lỗi “Jira không nhận token” ở Worklog Assistant");
    expect(aboutLabel({ kind: "error", tool: "app", code: "ma_la" }, toolName)).toBe("Ghi là đã hỏi về lỗi “ma_la” ở Bridge Tools");
  });
});

describe("nhãn ô hỏi thăm theo loại lỗi của dòng được nêu (234)", () => {
  const about = { kind: "error", tool: "translator", code: "ai_failed:key_rejected" } as const;
  const label = (errorKind?: "input" | "external") => aboutLabel(about, () => "Issue Translator", errorKind);

  it("key chung, key riêng, và không rõ (tin đính chính)", () => {
    expect(label("external")).toBe("Ghi là đã hỏi về lỗi “Key AI chung bị từ chối” ở Issue Translator");
    expect(label("input")).toBe("Ghi là đã hỏi về lỗi “Key AI riêng bị từ chối” ở Issue Translator");
    expect(label()).toBe("Ghi là đã hỏi về lỗi “Key AI bị từ chối” ở Issue Translator");
  });
  it("loại lỗi đi theo phần điền sẵn, không nằm trong thân gửi đi", () => {
    const filled = applyPrefill(EMPTY_DRAFT, { people: [people[0]!], about, errorKind: "external" }, people).draft;
    expect(filled.about).toEqual({ value: about, on: true, errorKind: "external" });
    expect(sendInput({ ...filled, level: "info", body: "a" })).toMatchObject({ about });
  });
});

describe("tin đính chính khi nháp đang có chữ (234)", () => {
  const about = { kind: "error", tool: "todo", code: "internal" } as const;
  const correction = { people: [people[0]!], about };

  it("ô hiện nhưng không tick sẵn; nháp trống thì tick", () => {
    expect(applyPrefill(draft({ body: "chuyện khác" }), correction, people).draft.about).toEqual({ value: about, on: false });
    expect(applyPrefill(draft({ body: "  " }), correction, people).draft.about).toEqual({ value: about, on: true });
  });
  it("điền sẵn có nội dung riêng thì tick, dù nháp đang có chữ", () => {
    expect(applyPrefill(draft({ body: "cũ" }), { ...correction, body: "mới" }, people).draft.about?.on).toBe(true);
  });
});

describe("viết chuyện khác từ nháp soạn sẵn (234, AC-14)", () => {
  const about = { kind: "outage", service: "jira", from: "2026-12-30T09:20:00.000Z", to: null } as const;
  const body = "Chào bạn, Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Lát nữa bạn thử lại nhé.";
  const filled = applyPrefill(EMPTY_DRAFT, { people: [people[0]!], about, body }, people).draft;
  const edit = (from: typeof filled, next: string) => ({ ...from, ...editBody(from, next) });

  it.each([
    ["xoá hết", ""],
    ["chỉ còn khoảng trắng", " \n"],
    ["gõ đè", "M"],
    ["dán đè, trùng lời chào", "Chào bạn, mai họp lúc 9 giờ"],
  ])("%s thì bỏ tick, ô vẫn còn", (_name, next) => {
    expect(edit(filled, next)).toMatchObject({ body: next, about: { value: about, on: false } });
  });
  it.each([
    ["thêm chữ", `${body} Cảm ơn bạn.`],
    ["sửa ở giữa", body.replace("16:20", "16:30")],
    ["bỏ câu cuối", body.slice(0, 80)],
    ["chỉ giữ khoảng 15% ở đầu", body.slice(0, 16)],
    ["thay đoạn đầu, giữ đoạn cuối", `Jira hỏng. ${body.slice(-28)}`],
  ])("%s thì vẫn tick", (_name, next) => {
    expect(edit(filled, next).about?.on).toBe(true);
  });
  it("xoá dần từng chữ tới hết thì cũng bỏ tick", () => {
    let d = filled;
    while (d.body !== "") d = edit(d, d.body.slice(0, -1));
    expect(d.about?.on).toBe(false);
  });
  it("xoá dần tới khi chỉ còn khoảng trắng thì cũng bỏ tick", () => {
    const short = { ...filled, body: "C  " };
    expect(edit(short, "  ").about?.on).toBe(false);
  });
  it("danh sách người nhận vừa tải lại, bỏ bớt người, thì vẫn áp dụng", () => {
    const pruned = pruneSelected({ ...filled, selected: [...filled.selected, 7] }, new Map([[7, "cu"]]), people);
    expect(edit(pruned!.draft, "").about?.on).toBe(false);
  });
  it("tick lại rồi viết hay xoá tiếp thì giữ", () => {
    const again = edit(filled, "");
    const on = { ...again, about: { ...again.about!, on: true } };
    expect(edit(edit(edit(on, "d"), ""), "đ").about?.on).toBe(true);
  });
  it("tin đính chính và tin gõ tay không áp dụng", () => {
    const correction = applyPrefill(EMPTY_DRAFT, { people: [people[0]!], about }, people).draft;
    expect(edit(edit(correction, "d"), "").about?.on).toBe(true);
    expect(editBody(draft({ body: "a" }), "")).toEqual({ body: "", about: null });
  });
});
