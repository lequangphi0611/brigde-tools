import { describe, expect, it } from "vitest";
import { MAX_TICKET_TITLES, ticketTitleKeysOf } from "./ticket-title.ts";

const many = (n: number) => Array.from({ length: n }, (_, i) => `T-${i + 1}`);

describe("201 D-3 ticketTitleKeysOf", () => {
  it("1–30 khoá đúng dạng, không lặp → giữ nguyên thứ tự", () => {
    expect(MAX_TICKET_TITLES).toBe(30);
    expect(ticketTitleKeysOf(["SM-2", "SM-1"])).toEqual(["SM-2", "SM-1"]);
    expect(ticketTitleKeysOf(many(30))).toHaveLength(30);
  });

  it.each<[string, readonly string[]]>([
    ["rỗng", []],
    ["31 khoá", many(31)],
    ["khoá rỗng", ["SM-1", ""]],
    ["chữ thường", ["sm-1"]],
    ["có khoảng trắng", ["SM-1", " SM-2"]],
    ["không phải khoá", ["../myself"]],
    ["lặp", ["SM-1", "SM-2", "SM-1"]],
  ])("%s → null", (_name, raw) => {
    expect(ticketTitleKeysOf(raw)).toBeNull();
  });
});
