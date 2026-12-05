import { describe, expect, it } from "vitest";
import { StatusService } from "./status-service.ts";
import { makeFakes, ROOT } from "./testing/setup.ts";

function setup(installed = true) {
  const f = makeFakes({ installed });
  return { ...f, service: new StatusService({ scheduler: f.scheduler, probe: f.probe, files: f.files }) };
}

describe("StatusService (AC-18)", () => {
  it("một dòng STATUS đủ trường, giải nghĩa last_result", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.scheduler.lastRunAt = "2026-12-03T10:15:30.000Z";
    s.scheduler.lastResult = 267009;
    s.probe.set("app");
    expect(await s.service.execute(ROOT)).toEqual({
      lines: ["[service] STATUS task=running app=up release=20261203-101500 version=20261203-101500 port=4317 last_run=2026-12-03T10:15:30.000Z last_result=0x41301:vẫn đang chạy (quá hạn chờ)"],
      exitCode: 0,
    });
  });

  it("mã thoát 1 của app có giải nghĩa", async () => {
    const s = setup();
    s.scheduler.lastResult = 1;
    const [line] = (await s.service.execute(ROOT)).lines;
    expect(line).toContain("task=ready app=down");
    expect(line).toContain("last_result=0x1:app thoát mã 1 (already_running, port_in_use, lỗi lưu trữ hoặc crash; xem service.log)");
    expect(line).toContain("last_run=never");
  });

  it("task ready mà app up: thêm note=running_outside_task", async () => {
    const s = setup();
    s.probe.set("app");
    const [line] = (await s.service.execute(ROOT)).lines;
    expect(line).toContain("note=running_outside_task");
  });

  it("cổng bị chương trình khác chiếm: app=other", async () => {
    const s = setup();
    s.probe.set("other");
    expect((await s.service.execute(ROOT)).lines[0]).toContain("app=other");
  });

  it("chưa cài: task=missing vẫn exit 0, không probe", async () => {
    const s = setup(false);
    const r = await s.service.execute(ROOT);
    expect(r.exitCode).toBe(0);
    expect(r.lines[0]).toBe("[service] STATUS task=missing app=down release=none version=unknown port=unknown last_run=never last_result=none");
    expect(s.probe.calls).toHaveLength(0);
  });

  it("build-info của release thiếu hoặc hỏng: version=unknown", async () => {
    const s = setup();
    s.files.files.delete(`${ROOT}\\releases\\20261203-101500\\build-info.json`);
    expect((await s.service.execute(ROOT)).lines[0]).toContain("version=unknown");
    s.files.seed(`${ROOT}\\releases\\20261203-101500\\build-info.json`, "{");
    expect((await s.service.execute(ROOT)).lines[0]).toContain("version=unknown");
  });

  it("current.txt hỏng: release=none", async () => {
    const s = setup();
    s.files.files.set(`${ROOT}\\current.txt`, "..\\x");
    expect((await s.service.execute(ROOT)).lines[0]).toContain("release=none version=unknown");
  });
});
