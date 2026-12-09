import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { afterEach, describe, expect, it } from "vitest";
import { HttpAppProbe } from "./cli/service/infrastructure/http-app-probe.ts";
import { buildDeps } from "./composition-root.ts";
import { createApp } from "./server/app.ts";
import { bindAddressOf } from "./shared/infrastructure/network-mode.ts";

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

// Lưu ý: trên Windows, chạy test này (bind 0.0.0.0) có thể bật hộp thoại firewall cho node.exe.
describe("032 AC-7 probe của CLI service qua loopback khi bind 0.0.0.0 (socket thật)", () => {
  it("responds/buildVersion qua 127.0.0.1; /api/status/summary từ loopback không cookie vẫn 200", async () => {
    const fakeDeps = buildDeps("fake");
    fakeDeps.harness!.network.set({ kind: "lan", hosts: ["bridge-pc"] });
    // Dựng app không có harness `/__test__` (như nhánh thật) sau khi đã đặt chế độ lan.
    const { harness: _harness, ...deps } = fakeDeps;
    const app = createApp(deps);
    const server = serve({ fetch: app.fetch, hostname: bindAddressOf(deps.networkMode()), port: 0 });
    await new Promise<void>((r) => server.once("listening", () => r()));
    close = () => new Promise<void>((r) => server.close(() => r()));
    const addr = server.address() as AddressInfo;
    expect(addr.address).toBe("0.0.0.0");

    const probe = new HttpAppProbe();
    expect(await probe.responds(addr.port, 2000)).toBe("app");
    expect(await probe.buildVersion(addr.port)).toBe(deps.buildInfo().version);
    const summary = await fetch(`http://127.0.0.1:${addr.port}/api/status/summary`);
    expect(summary.status).toBe(200);
  });
});
