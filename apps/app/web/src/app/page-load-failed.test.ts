import { describe, expect, it, vi } from "vitest";
import { reloadWhenServerAnswers } from "./page-load-failed.ts";

describe("Tải lại ở trang lỗi (199 AC-4, AC-6)", () => {
  it("server trả lời thì tải lại trang", async () => {
    const reload = vi.fn();
    await expect(reloadWhenServerAnswers(() => Promise.resolve("0.1.0"), reload)).resolves.toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("server không trả lời thì đứng yên", async () => {
    const reload = vi.fn();
    await expect(reloadWhenServerAnswers(() => Promise.reject(new Error("health")), reload)).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
