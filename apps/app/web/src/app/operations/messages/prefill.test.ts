import { describe, expect, it } from "vitest";
import { visitState } from "../../../shared/router/nav-memory.ts";
import { messagePrefillState, readMessagePrefill, withoutMessagePrefill } from "./prefill.ts";

describe("điền sẵn qua router state (224–226)", () => {
  it("ghi rồi đọc lại", () => {
    const prefill = { people: [{ userId: 2, username: "an" }], body: "chào" };
    expect(readMessagePrefill(messagePrefillState(prefill))).toEqual(prefill);
  });

  it("mang theo mức khi có (224); mức lạ thì bỏ", () => {
    const people = [{ userId: 2, username: "an" }];
    expect(readMessagePrefill(messagePrefillState({ people, level: "info" }))).toEqual({ people, level: "info" });
    expect(readMessagePrefill({ messagePrefill: { people, level: "khẩn" } })).toEqual({ people });
  });

  it("mang theo việc tin nói tới (234); sai dạng thì bỏ", () => {
    const people = [{ userId: 2, username: "an" }];
    const about = { kind: "error", tool: "todo", code: "internal" } as const;
    expect(readMessagePrefill(messagePrefillState({ people, about }))).toEqual({ people, about });
    expect(readMessagePrefill({ messagePrefill: { people, about: { kind: "lạ" } } })).toEqual({ people });
  });

  it("state sai dạng hay không có người thì bỏ qua", () => {
    for (const state of [null, {}, { messagePrefill: 1 }, { messagePrefill: { people: [] } }, { messagePrefill: { people: [{ userId: "2", username: "an" }] } }]) {
      expect(readMessagePrefill(state)).toBeNull();
    }
  });

  it("đã điền vào form thì bỏ khỏi state, để menu không nhớ lại (192)", () => {
    const state = { ...messagePrefillState({ people: [{ userId: 2, username: "an" }] }), navFrom: "/x" };
    expect(withoutMessagePrefill(state)).toEqual({ navFrom: "/x" });
    expect(readMessagePrefill(visitState(withoutMessagePrefill(state)))).toBeNull();
  });
});

describe("loại lỗi của phần điền sẵn (234)", () => {
  it("đọc lại được; giá trị lạ thì bỏ", () => {
    const people = [{ userId: 2, username: "an" }];
    const about = { kind: "error", tool: "todo", code: "internal" } as const;
    expect(readMessagePrefill(messagePrefillState({ people, about, errorKind: "external" }))).toEqual({ people, about, errorKind: "external" });
    expect(readMessagePrefill({ messagePrefill: { people, about, errorKind: "lạ" } })).toEqual({ people, about });
  });
});
