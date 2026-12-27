import { describe, expect, it, vi } from "vitest";
import { reloadWhenServerAnswers } from "./page-load-failed.ts";

describe("Tải lại ở trang lỗi (199 AC-4, AC-6)", () => {
  it("server trả lời thì tải lại trang", async () => {
    const reload = vi.fn();
    await expect(reloadWhenServerAnswers(() => Promise.resolve("0.1.0"), reload, new AbortController().signal)).resolves.toBe("reloading");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("server không trả lời thì đứng yên", async () => {
    const reload = vi.fn();
    await expect(reloadWhenServerAnswers(() => Promise.reject(new Error("health")), reload, new AbortController().signal)).resolves.toBe("no-reply");
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["server vẫn trả lời", () => Promise.resolve("0.1.0")],
    ["request bị huỷ", () => Promise.reject(new Error("abort"))],
  ])("đã rời trang lỗi trong lúc chờ thì không tải lại: %s", async (_name, answer) => {
    const reload = vi.fn();
    const controller = new AbortController();
    const asked = reloadWhenServerAnswers(
      async () => {
        controller.abort();
        return answer();
      },
      reload,
      controller.signal,
    );
    await expect(asked).resolves.toBe("left");
    expect(reload).not.toHaveBeenCalled();
  });
});
