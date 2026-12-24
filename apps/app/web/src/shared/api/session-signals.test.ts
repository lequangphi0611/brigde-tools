import { describe, expect, it, vi } from "vitest";
import { notifySignIn, notifySignOut, onSignIn, onSignOut } from "./session-signals.ts";

describe("tín hiệu phiên (145 AC-6)", () => {
  it("đăng xuất và đăng nhập báo đúng người nghe của nó", () => {
    const out = vi.fn();
    const into = vi.fn();
    onSignOut(out);
    onSignIn(into);
    notifySignIn("mai");
    expect(into).toHaveBeenCalledWith("mai");
    expect(out).not.toHaveBeenCalled();
    notifySignOut();
    expect(out).toHaveBeenCalledTimes(1);
    expect(into).toHaveBeenCalledTimes(1);
  });
});
