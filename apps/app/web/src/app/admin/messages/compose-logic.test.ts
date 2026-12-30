import { describe, expect, it } from "vitest";
import {
  applyPrefill,
  bodyCount,
  EMPTY_DRAFT,
  isDirty,
  recipientsOf,
  matchPeople,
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

  it("quá 1.000 ký tự; đúng 1.000 emoji thì được", () => {
    expect(validateDraft(draft({ mode: "everyone", level: "info", body: "😀".repeat(1000) }))).toEqual({});
    expect(validateDraft(draft({ mode: "everyone", level: "info", body: "あ".repeat(1001) }))).toEqual({ body: "Dài quá 1.000 ký tự. Rút gọn rồi gửi." });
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

describe("isDirty", () => {
  it("chỉ tính nội dung chưa gửi", () => {
    expect(isDirty(draft({ mode: "everyone", level: "info", body: "  " }))).toBe(false);
    expect(isDirty(draft({ body: "a" }))).toBe(true);
  });
});
