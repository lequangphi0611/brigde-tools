import { describe, expect, it } from "vitest";
import { ToastFailure } from "./notifier.port.ts";

describe("ToastFailure", () => {
  it("mang mã và exit code, message chỉ là mã", () => {
    const e = new ToastFailure("process_failed", 3);
    expect(e).toBeInstanceOf(Error);
    expect(e).toMatchObject({ name: "ToastFailure", reason: "process_failed", exitCode: 3, message: "process_failed" });
    expect(new ToastFailure("timeout").exitCode).toBeUndefined();
  });
});
