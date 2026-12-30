import { describe, expect, it } from "vitest";
import { messagePrefillState, readMessagePrefill } from "./prefill.ts";

describe("điền sẵn qua router state (224–226)", () => {
  it("ghi rồi đọc lại", () => {
    const prefill = { people: [{ userId: 2, username: "an" }], body: "chào" };
    expect(readMessagePrefill(messagePrefillState(prefill))).toEqual(prefill);
  });

  it("state sai dạng hay không có người thì bỏ qua", () => {
    for (const state of [null, {}, { messagePrefill: 1 }, { messagePrefill: { people: [] } }, { messagePrefill: { people: [{ userId: "2", username: "an" }] } }]) {
      expect(readMessagePrefill(state)).toBeNull();
    }
  });
});
