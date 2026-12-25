import { describe, expect, it } from "vitest";
import { decodeGatewayConfirmation, encodeGatewayConfirmation, gatewayStatusOf } from "./gateway-confirmation.ts";
import { parseGatewayFingerprint } from "./gateway-lock.ts";

const confirmation = { fingerprint: parseGatewayFingerprint("a1b2c3d4")!, confirmedAt: "2026-12-24T01:00:00.000Z", confirmedBy: 1 };

describe("173 AC-5 trạng thái gateway", () => {
  it("bốn trạng thái", () => {
    expect(gatewayStatusOf(confirmation, null)).toBe("no_gateway");
    expect(gatewayStatusOf(null, null)).toBe("no_gateway");
    expect(gatewayStatusOf(null, "a1b2c3d4")).toBe("not_confirmed");
    expect(gatewayStatusOf(confirmation, "00000000")).toBe("changed");
    expect(gatewayStatusOf(confirmation, "a1b2c3d4")).toBe("confirmed");
  });
});

describe("173 AC-5 bản xác nhận đã lưu", () => {
  it("ghi rồi đọc lại đúng", () => {
    expect(decodeGatewayConfirmation(encodeGatewayConfirmation(confirmation))).toEqual(confirmation);
  });

  it("vắng hay hỏng → null (coi như chưa xác nhận)", () => {
    const broken = [null, "", "{", "null", "[]", '"a1b2c3d4"', JSON.stringify({ ...confirmation, fingerprint: "A1B2C3D4" }), JSON.stringify({ fingerprint: "a1b2c3d4" }), JSON.stringify({ ...confirmation, confirmedBy: "1" })];
    for (const raw of broken) expect([raw, decodeGatewayConfirmation(raw)]).toEqual([raw, null]);
  });
});
