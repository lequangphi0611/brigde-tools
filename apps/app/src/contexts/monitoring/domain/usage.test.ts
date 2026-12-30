import { describe, expect, it } from "vitest";
import type { VnDate } from "../../../shared/vn-date.ts";
import { ACTIVE_WINDOW_MS, ActiveUsers, oldestKeptDay } from "./usage.ts";

const at = (ms: number): Date => new Date(Date.UTC(2026, 11, 1, 3) + ms);

describe("ActiveUsers (220, AC-5)", () => {
  it("đếm người khác nhau trong 5 phút; một người dùng nhiều lần vẫn là một", () => {
    const active = new ActiveUsers();
    expect(active.use(1, at(0))).toBe(1);
    expect(active.use(1, at(1000))).toBe(1);
    expect(active.use(2, at(2000))).toBe(2);
    expect(active.use(3, at(3000))).toBe(3);
  });

  it("đủ 5 phút không dùng thì hết tính, dùng lại thì cửa sổ tính từ lần sau", () => {
    const active = new ActiveUsers();
    active.use(1, at(0));
    expect(active.use(2, at(ACTIVE_WINDOW_MS - 1))).toBe(2);
    expect(active.use(2, at(ACTIVE_WINDOW_MS))).toBe(1);
    active.use(1, at(ACTIVE_WINDOW_MS + 1));
    expect(active.use(2, at(2 * ACTIVE_WINDOW_MS))).toBe(2);
  });

  it("đồng hồ máy bị chỉnh lùi: người có lần dùng ở tương lai xa không bị tính mãi", () => {
    const active = new ActiveUsers();
    active.use(1, at(3_600_000));
    expect(active.use(2, at(0))).toBe(1);
  });
});

it("oldestKeptDay: giữ 365 ngày (AC-6)", () => {
  expect(oldestKeptDay("2026-12-29" as VnDate)).toBe("2025-12-29");
});
