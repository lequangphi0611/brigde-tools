import { describe, expect, it } from "vitest";
import { bridgeToolsCmd } from "./bridge-tools-cmd.ts";

describe("bridgeToolsCmd", () => {
  const text = bridgeToolsCmd("C:\\Program Files\\nodejs\\node.exe", "C:\\tools\\bridge tools Việt\\");
  it("CRLF, quote đường dẫn có dấu cách, chuyển đối số", () => {
    expect(text).toContain("\r\n");
    expect(text).not.toMatch(/[^\r]\n/);
    expect(text).toContain('set "BRIDGE_TOOLS_ROOT=C:\\tools\\bridge tools Việt"');
    expect(text).toContain('"C:\\Program Files\\nodejs\\node.exe" --import tsx');
    expect(text).toContain("\\apps\\app\\src\\cli\\service\\main.ts\" %*");
    expect(text).toContain("%CURRENT%");
  });
});
