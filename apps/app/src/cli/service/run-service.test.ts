import { describe, expect, it } from "vitest";
import { runService, type RunServiceDeps } from "./run-service.ts";
import type { InstallRequest } from "./install-service.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";

function setup(fromInstallDir = false) {
  const installs: InstallRequest[] = [];
  const operated: string[] = [];
  const op = (name: string) => async (root: string) => {
    operated.push(`${name}:${root}`);
    return { lines: [`[service] OK ${name}`], exitCode: 0 as const };
  };
  const deps: RunServiceDeps = {
    install: async (r) => {
      installs.push(r);
      return { lines: ["[service] OK install"], exitCode: 0 };
    },
    operate: { start: op("start"), stop: op("stop"), restart: op("restart"), status: op("status"), uninstall: op("uninstall") },
    installRoot: "C:\\tools\\bridge-tools",
    fromInstallDir,
  };
  return { deps, installs, operated };
}
const usageFail = { exitCode: 2, lines: expect.arrayContaining(["[service] FAIL usage"]) };

describe("runService (AC-20)", () => {
  it("lệnh vận hành gọi đúng handler với installRoot", async () => {
    const { deps, operated } = setup(true);
    for (const c of ["start", "stop", "restart", "status", "uninstall"]) expect(await runService([c], deps)).toMatchObject({ exitCode: 0 });
    expect(operated).toEqual(["start", "stop", "restart", "status", "uninstall"].map((c) => `${c}:C:\\tools\\bridge-tools`));
  });

  it("install: không cờ, đủ cờ (cả dạng --k=v), port không phải số -> NaN", async () => {
    const { deps, installs } = setup();
    await runService(["install"], deps);
    await runService(["install", "--dir", "D:\\bt", "--port", "5000", "--commit", "abc1234"], deps);
    await runService(["install", "--port=4400", "--dir=D:\\x"], deps);
    await runService(["install", "--port", "abc"], deps);
    expect(installs[0]).toEqual({});
    expect(installs[1]).toEqual({ dir: "D:\\bt", port: 5000, commit: "abc1234" });
    expect(installs[2]).toEqual({ dir: "D:\\x", port: 4400 });
    expect(installs[3]!.port).toBeNaN();
  });

  it("không lệnh, lệnh lạ, cờ lạ, thiếu giá trị, cờ lặp, tham số thừa -> usage exit 2, không chạy gì", async () => {
    const { deps, installs, operated } = setup();
    for (const argv of [[], ["bogus"], ["install", "--wat"], ["install", "--dir"], ["install", "--port", "1", "--port", "2"], ["install", "extra"], ["status", "--x"], ["stop", "now"]]) {
      expect(await runService(argv, deps)).toMatchObject(usageFail);
    }
    expect(installs).toEqual([]);
    expect(operated).toEqual([]);
  });

  it("install từ thư mục cài -> run_from_source exit 2", async () => {
    const { deps, installs } = setup(true);
    expect(await runService(["install"], deps)).toEqual({ lines: ["[service] FAIL install run_from_source"], exitCode: 2 });
    expect(installs).toEqual([]);
  });

  it("lỗi Task Scheduler hoặc lỗi lạ -> một dòng FAIL exit 1", async () => {
    const { deps } = setup();
    const throwing: RunServiceDeps = { ...deps, operate: { ...deps.operate, status: async () => { throw new TaskSchedulerError("access_denied"); }, stop: async () => { throw new Error("C:\\secret"); } } };
    expect(await runService(["status"], throwing)).toEqual({ lines: ["[service] FAIL status task_scheduler code=access_denied"], exitCode: 1 });
    expect(await runService(["stop"], throwing)).toEqual({ lines: ["[service] FAIL stop unexpected"], exitCode: 1 });
  });
});
