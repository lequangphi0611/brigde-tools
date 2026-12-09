import { describe, expect, it } from "vitest";
import { runService, type RunServiceDeps } from "./run-service.ts";
import type { InstallRequest } from "./install-service.ts";
import type { DeployRequest } from "./deploy-service.ts";
import type { RollbackRequest } from "./rollback-service.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";

function setup(fromInstallDir = false) {
  const installs: InstallRequest[] = [];
  const operated: string[] = [];
  const deploys: DeployRequest[] = [];
  const rollbacks: RollbackRequest[] = [];
  const users: string[][] = [];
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
    deploy: async (r) => {
      deploys.push(r);
      return 0;
    },
    rollback: async (r) => {
      rollbacks.push(r);
      return 0;
    },
    user: async (args) => {
      users.push([...args]);
      return { lines: [], exitCode: 0 };
    },
    installRoot: "C:\\tools\\bridge-tools",
    fromInstallDir,
  };
  return { deps, installs, operated, deploys, rollbacks, users };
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

  it("AC-21 deploy: một đường dẫn tuỳ chọn và --yes một lần ở vị trí bất kỳ; chạy được cả khi có BRIDGE_TOOLS_ROOT", async () => {
    const { deps, deploys } = setup(true);
    await runService(["deploy"], deps);
    await runService(["deploy", "C:\\tmp\\bản mới.zip", "--yes"], deps);
    await runService(["deploy", "--yes", "x.zip"], deps);
    expect(deploys).toEqual([{ yes: false }, { yes: true, zip: "C:\\tmp\\bản mới.zip" }, { yes: true, zip: "x.zip" }]);
  });

  it("AC-21 deploy/rollback trả mã thoát của use case và không in thêm dòng nào (use case tự in dần)", async () => {
    const { deps } = setup();
    expect(await runService(["deploy"], { ...deps, deploy: async () => 2 })).toEqual({ lines: [], exitCode: 2 });
    expect(await runService(["rollback", "--yes"], { ...deps, rollback: async () => 1 })).toEqual({ lines: [], exitCode: 1 });
  });

  it("AC-21 rollback: chỉ --yes", async () => {
    const { deps, rollbacks } = setup();
    await runService(["rollback"], deps);
    await runService(["rollback", "--yes"], deps);
    expect(rollbacks).toEqual([{ yes: false }, { yes: true }]);
  });

  it("AC-21 cờ lạ, hai đường dẫn, lặp cờ, tham số cho rollback -> usage (có dòng deploy/rollback) exit 2, không chạy gì", async () => {
    const { deps, deploys, rollbacks } = setup();
    for (const argv of [["deploy", "--wat"], ["deploy", "a.zip", "b.zip"], ["deploy", "--yes", "--yes"], ["deploy", "--dir", "x"], ["rollback", "a.zip"], ["rollback", "--yes", "--yes"], ["rollback", "--force"]]) {
      const r = await runService(argv, deps);
      expect(r).toMatchObject(usageFail);
      expect(r.lines.join("\n")).toMatch(/deploy \[/);
      expect(r.lines.join("\n")).toMatch(/rollback \[--yes\]/);
    }
    expect(deploys).toEqual([]);
    expect(rollbacks).toEqual([]);
  });

  it("060 AC-7 user … chuyển nguyên phần sau `user` cho dep, kể cả khi chạy từ thư mục cài; lệnh khác không gọi dep user; cách dùng có hai dòng user", async () => {
    const { deps, users } = setup(true);
    for (const argv of [["user", "list"], ["user", "reset-password", "octo-cat"], ["user", "reset-password", "octo-cat", "--yes"], ["user", "reset-password", "--yes", "octo-cat"], ["user"]]) {
      expect(await runService(argv, deps)).toEqual({ lines: [], exitCode: 0 });
    }
    expect(users).toEqual([["list"], ["reset-password", "octo-cat"], ["reset-password", "octo-cat", "--yes"], ["reset-password", "--yes", "octo-cat"], []]);
    users.length = 0;
    const usage = await runService([], deps);
    expect(usage.lines.join("\n")).toMatch(/user list/);
    expect(usage.lines.join("\n")).toMatch(/user reset-password <username> \[--yes\]/);
    await runService(["status"], deps);
    await runService(["start"], deps);
    expect(users).toEqual([]);
  });
});
