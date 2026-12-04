import { describe, expect, it } from "vitest";
import { formatDeployDetail, formatDeployLine } from "./format-deploy-line.ts";

describe("formatDeployLine", () => {
  it("ghép phần, bỏ phần rỗng, tiền tố theo lệnh", () => {
    expect(formatDeployLine("deploy", "STEP", "extract")).toBe("[deploy] STEP extract");
    expect(formatDeployLine("rollback", "FAIL", "no_previous")).toBe("[rollback] FAIL no_previous");
    expect(formatDeployLine("deploy", "FAIL", "step=stop", undefined, "rollback=ok")).toBe("[deploy] FAIL step=stop rollback=ok");
    expect(formatDeployLine("deploy", "CANCEL")).toBe("[deploy] CANCEL");
  });
  it("dòng phụ cho đường dẫn", () => {
    expect(formatDeployDetail("deploy", "log", "C:\\x\\install.log")).toBe("[deploy] log=C:\\x\\install.log");
    expect(formatDeployDetail("rollback", "backup", "b")).toBe("[rollback] backup=b");
  });
});
