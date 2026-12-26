import { describe, expect, it } from "vitest";
import { markLogReopen, readLogReopen, takeLogReopen } from "./log-reopen.ts";

function history(state: unknown = { key: "k1" }) {
  const h = { state, replaceState: (next: unknown) => void (h.state = next) };
  return h;
}

describe("192 AC-14 mở lại hộp log khi Back từ Bộ rule", () => {
  it("ghi lên mục lịch sử đang đứng, giữ state sẵn có; đọc một lần rồi bỏ", () => {
    const h = history();
    markLogReopen(h, { dates: ["2026-12-11"], from: "board" });
    expect(h.state).toMatchObject({ key: "k1" });
    expect(readLogReopen(h.state)).toEqual({ dates: ["2026-12-11"], from: "board" });
    takeLogReopen(h);
    expect(readLogReopen(h.state)).toBeNull();
    expect(h.state).toEqual({ key: "k1" });
  });

  it("state vắng hay sai dạng thì không mở gì", () => {
    for (const state of [null, {}, { worklogLogReopen: 1 }, { worklogLogReopen: { dates: [], from: "board" } }, { worklogLogReopen: { dates: [1], from: "chat" } }, { worklogLogReopen: { dates: ["a"], from: "x" } }]) {
      expect(readLogReopen(state), JSON.stringify(state)).toBeNull();
    }
  });
});
