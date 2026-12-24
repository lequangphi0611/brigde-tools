import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { bridgeToolsSh } from "./bridge-tools-sh.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** Thư mục cài thật với node giả ghi lại cwd, biến và đối số. */
function install(current: string | null, rootName = "cài đặt của An") {
  const base = fs.mkdtempSync(path.join(tmpdir(), "bt-sh-"));
  dirs.push(base);
  const root = path.join(base, rootName);
  fs.mkdirSync(path.join(root, "releases", "20261203-101500", "apps", "app"), { recursive: true });
  const node = path.join(base, "it's a node 100%", "node");
  fs.mkdirSync(path.dirname(node), { recursive: true });
  fs.writeFileSync(node, '#!/bin/sh\npwd\nprintf "%s\\n" "$BRIDGE_TOOLS_ROOT" "$@"\nexit 7\n', { mode: 0o755 });
  if (current !== null) fs.writeFileSync(path.join(root, "current.txt"), current);
  const script = path.join(root, "bridge-tools");
  fs.writeFileSync(script, bridgeToolsSh(node), { mode: 0o755 });
  return { base, root, script };
}

describe.skipIf(process.platform === "win32")("bridge-tools (sh) chạy thật bằng /bin/sh", () => {
  it.each([
    ["không xuống dòng cuối", "20261203-101500"],
    ["LF", "20261203-101500\n"],
    ["CRLF", "20261203-101500\r\n"],
  ])("current.txt %s: chạy CLI của release, từ thư mục khác, giữ đối số và mã thoát", (_n, current) => {
    const { base, root, script } = install(current);
    const r = spawnSync("/bin/sh", [script, "user", "list", "a b"], { cwd: tmpdir(), encoding: "utf8" });
    const release = path.join(root, "releases", "20261203-101500", "apps", "app");
    expect(r.status).toBe(7);
    expect(r.stdout.trimEnd().split("\n")).toEqual([
      fs.realpathSync(release),
      root,
      "--disable-warning=ExperimentalWarning",
      "--import",
      "tsx",
      `${release}/src/cli/service/main.ts`,
      "user",
      "list",
      "a b",
    ]);
    expect(base).toBeTruthy();
  });

  it("gọi bằng đường dẫn tương đối", () => {
    const { root } = install("20261203-101500");
    expect(execFileSync("/bin/sh", ["-c", "./bridge-tools status; true"], { cwd: root, encoding: "utf8" })).toContain(root);
  });

  it.each([
    [null, "current_missing"],
    ["", "current_missing"],
    ["\n", "current_missing"],
    ["20990101-000000\n", "release_missing"],
  ])("current.txt %j -> %s, mã 2", (current, code) => {
    const r = spawnSync("/bin/sh", [install(current).script, "status"], { encoding: "utf8" });
    expect([r.stdout, r.status]).toEqual([`[service] FAIL ${code}\n`, 2]);
  });
});
