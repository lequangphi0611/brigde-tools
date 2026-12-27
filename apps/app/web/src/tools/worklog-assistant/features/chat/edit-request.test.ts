import { describe, expect, it } from "vitest";
import { dropEditRequest, editRequestOf, readEditRequest } from "./edit-request.ts";
import { NO_CHECKS } from "./line-check.ts";

const target = { date: "2026-12-11", entryId: 7, field: "ticket" } as const;

describe("sửa dòng nháp từ hộp log của trang ngày (192 AC-25)", () => {
  it("đọc lại đúng ô, bỏ dấu thì giữ state còn lại", () => {
    const h = { state: { key: "k", worklogEditRequest: editRequestOf(target, NO_CHECKS) } as unknown, replaceState: (next: unknown) => void (h.state = next) };
    expect(readEditRequest(h.state)?.target).toEqual(target);
    dropEditRequest(h);
    expect(h.state).toEqual({ key: "k" });
    expect(readEditRequest(h.state)).toBeNull();
  });
  it("state vắng hay sai dạng thì không có gì", () => {
    for (const s of [null, undefined, {}, { worklogEditRequest: 1 }, { worklogEditRequest: { target: {} } }]) expect(readEditRequest(s)).toBeNull();
  });
});
