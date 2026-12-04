import { describe, expect, it } from "vitest";
import { isValidPort, parseServiceConfig, serializeServiceConfig } from "./service-config.ts";

const CFG = { port: 4317, nodePath: "C:\\n\\node.exe", taskName: "Bridge Tools", env: { GH_HOST: "h" }, installedAt: "2026-12-03T10:15:00.000Z" };

describe("service.json", () => {
  it("serialize rồi parse trả lại nguyên", () => {
    expect(parseServiceConfig(serializeServiceConfig(CFG))).toEqual(CFG);
    expect(parseServiceConfig("\uFEFF" + JSON.stringify(CFG))).toEqual(CFG);
  });
  it.each([null, "", "{", "[]", JSON.stringify({ ...CFG, port: "4317" }), JSON.stringify({ ...CFG, env: { A: 1 } }), JSON.stringify({ ...CFG, nodePath: "" })])("hỏng %j: null", (t) => {
    expect(parseServiceConfig(t)).toBeNull();
  });
});

describe("isValidPort", () => {
  it("1024–65535", () => {
    expect([1023, 1024, 4317, 65535, 65536, 1.5, NaN].map(isValidPort)).toEqual([false, true, true, true, false, false, false]);
  });
});
