import { describe, expect, it } from "vitest";
import { gatewayLockVerdict, parseGatewayFingerprint } from "./gateway-lock.ts";

describe("khoá gateway (171 AC-8)", () => {
  it("dấu vân đúng 8 hex thường", () => {
    expect(parseGatewayFingerprint("0a1b2c3d")).toBe("0a1b2c3d");
    for (const bad of ["0A1B2C3D", "0a1b2c3", "0a1b2c3d4", " 0a1b2c3d", "0a1b2c3g", ""]) expect(parseGatewayFingerprint(bad)).toBeNull();
  });

  it("khớp đúng từng ký tự → cho gọi", () => {
    expect(gatewayLockVerdict("0a1b2c3d", "0a1b2c3d")).toEqual({ ok: true });
  });

  it("chưa xác nhận hoặc giá trị đã xác nhận sai dạng → gateway_not_confirmed", () => {
    expect(gatewayLockVerdict(null, "0a1b2c3d")).toEqual({ ok: false, reason: "gateway_not_confirmed" });
    expect(gatewayLockVerdict("", "0a1b2c3d")).toEqual({ ok: false, reason: "gateway_not_confirmed" });
    expect(gatewayLockVerdict("0A1B2C3D", "0a1b2c3d")).toEqual({ ok: false, reason: "gateway_not_confirmed" });
  });

  it("base URL đổi (dấu vân khác) hoặc dấu vân hiện tại sai dạng → gateway_changed", () => {
    expect(gatewayLockVerdict("0a1b2c3d", "0a1b2c3e")).toEqual({ ok: false, reason: "gateway_changed" });
    expect(gatewayLockVerdict("0a1b2c3d", "")).toEqual({ ok: false, reason: "gateway_changed" });
  });
});
