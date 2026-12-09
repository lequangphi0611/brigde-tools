import { describe, expect, it } from "vitest";
import { bindAddressOf, createAppAddresses, hostnameOf, isAllowedHost, parseLanConfig, parseLanHosts, type NetworkMode } from "./network-mode.ts";
import { listeningLine, networkLine } from "./network-line.ts";

const lan = (...hosts: string[]): NetworkMode => ({ kind: "lan", hosts });
const loop: NetworkMode = { kind: "loopback" };

describe("isAllowedHost (AC-4)", () => {
  it("lan: nhận loopback và host đã khai, không phân biệt hoa thường, bỏ cổng", () => {
    for (const h of ["localhost:4317", "127.0.0.1:4317", "[::1]:4317", "bridge-pc", "BRIDGE-PC:4317", "192.168.1.20:4317"]) expect(isAllowedHost(h, lan("bridge-pc", "192.168.1.20")), h).toBe(true);
  });
  it("lan: từ chối host lạ, hậu tố, tiền tố, dấu chấm cuối, rỗng", () => {
    for (const h of ["evil.example", "bridge-pc.evil.example", "xbridge-pc", "bridge-pc.", "192.168.1.21:4317", "0.0.0.0:4317", ""]) expect(isAllowedHost(h, lan("bridge-pc", "192.168.1.20")), h).toBe(false);
  });
  it("loopback: chỉ localhost", () => {
    for (const h of ["localhost", "localhost:1", "127.0.0.1:4317", "[::1]", "[::1]:4317"]) expect(isAllowedHost(h, loop), h).toBe(true);
    for (const h of ["bridge-pc:4317", "192.168.1.20:4317"]) expect(isAllowedHost(h, loop), h).toBe(false);
  });
  it("lan: từ chối Host có dấu phẩy hoặc khoảng trắng bên trong (Host trùng bị gộp)", () => {
    for (const h of ["bridge-pc, evil.example", "bridge-pc,evil.example", "bridge-pc evil.example", "evil.example, bridge-pc:4317"]) expect(isAllowedHost(h, lan("bridge-pc")), h).toBe(false);
  });
  it("hostnameOf bỏ cổng, giữ ngoặc IPv6", () => {
    expect(hostnameOf(" Foo:80 ")).toBe("foo");
    expect(hostnameOf("[::1]:4317")).toBe("[::1]");
  });
});

describe("bindAddressOf", () => {
  it("loopback 127.0.0.1, lan 0.0.0.0", () => {
    expect(bindAddressOf(loop)).toBe("127.0.0.1");
    expect(bindAddressOf(lan("a"))).toBe("0.0.0.0");
  });
});

describe("parseLanConfig (AC-1..AC-3)", () => {
  it("thiếu khoá hoặc enabled=false → loopback", () => {
    expect(parseLanConfig(undefined)).toEqual({ ok: true, mode: loop });
    expect(parseLanConfig({ enabled: false, hosts: ["bridge-pc"] })).toEqual({ ok: true, mode: loop });
    expect(parseLanConfig({})).toEqual({ ok: true, mode: loop });
  });
  it("bật hợp lệ: chuẩn hoá", () => {
    expect(parseLanConfig({ enabled: true, hosts: [" Bridge-PC ", "bridge-pc.corp.example", "192.168.1.20"] })).toEqual({
      ok: true,
      mode: lan("bridge-pc", "bridge-pc.corp.example", "192.168.1.20"),
    });
  });
  const eleven = Array.from({ length: 11 }, (_, i) => `h${i}`);
  const cases: Array<[unknown, string]> = [
    [{ enabled: true }, "lan.hosts"],
    [{ enabled: true, hosts: [] }, "lan.hosts"],
    [{ enabled: "yes", hosts: ["bridge-pc"] }, "lan.enabled"],
    [{ enabled: true, hosts: ["http://bridge-pc"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["bridge-pc:4317"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["localhost"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["foo.localhost"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["127.0.0.2"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["0.0.0.0"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["255.255.255.255"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["*.corp.example"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["fe80::1"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["[::1]"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["-bad-.example"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["256.1.1.1"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["1.2.3"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["192.168.01.20"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["010.0.0.1"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["bridge-pc."] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["a b"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: [5] }, "lan.hosts.0"],
    [{ enabled: true, hosts: ["bridge-pc", "BRIDGE-PC"] }, "lan.hosts.1"],
    [{ enabled: false, hosts: ["bad host"] }, "lan.hosts.0"],
    [{ enabled: true, hosts: eleven }, "lan.hosts"],
    [{ enabled: true, hosts: "bridge-pc" }, "lan.hosts"],
    ["yes", "lan"],
    [null, "lan"],
  ];
  it.each(cases)("%j → %s", (raw, field) => {
    expect(parseLanConfig(raw)).toEqual({ ok: false, field });
  });
});

describe("parseLanHosts", () => {
  it("cho phép mảng rỗng (harness tự kiểm rỗng)", () => {
    expect(parseLanHosts([])).toEqual({ ok: true, hosts: [] });
  });
});

describe("AppAddresses (AC-1, AC-2)", () => {
  it("loopback: cả hai là localhost", () => {
    const a = createAppAddresses(() => loop, 4317);
    expect(a.local()).toBe("http://localhost:4317");
    expect(a.share()).toBe("http://localhost:4317");
  });
  it("lan: share dùng host đầu, local giữ localhost, tính mỗi lần gọi", () => {
    let mode: NetworkMode = lan("bridge-pc", "1.2.3.4");
    const a = createAppAddresses(() => mode, 4317);
    expect(a.share()).toBe("http://bridge-pc:4317");
    expect(a.local()).toBe("http://localhost:4317");
    mode = loop;
    expect(a.share()).toBe("http://localhost:4317");
  });
});

describe("network line (AC-5)", () => {
  it("loopback", () => {
    expect(networkLine(loop, 4317)).toBe("[startup] network=loopback bind=127.0.0.1 port=4317");
    expect(listeningLine("127.0.0.1", 4317, undefined)).toBe("listening on http://127.0.0.1:4317 (adapters=real)");
  });
  it("lan không in host", () => {
    const l = networkLine(lan("bridge-pc", "10.0.0.5", "x"), 4317);
    expect(l).toBe("[startup] network=lan bind=0.0.0.0 port=4317 hosts=3");
    expect(l).not.toContain("bridge");
    expect(listeningLine("0.0.0.0", 4317, "fake")).toBe("listening on http://0.0.0.0:4317 (adapters=fake)");
  });
});
