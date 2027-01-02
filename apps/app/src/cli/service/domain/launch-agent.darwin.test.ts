import { describe, expect, it } from "vitest";
import { LAUNCH_AGENT_LABEL, launchAgentDefinition, launchAgentPlist, launchAgentPlistPath } from "./launch-agent.ts";

/** Đọc ngược XML: mọi `<string>` theo thứ tự, giải thực thể. */
const unescape = (s: string) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");
const strings = (xml: string) => [...xml.matchAll(/<string>([^<]*)<\/string>/g)].map((m) => unescape(m[1]!));

describe("launchAgent (AC-2)", () => {
  const root = "/Users/an/Công cụ & <bt>";
  const node = "/Users/an/my node/bin/node";
  const def = launchAgentDefinition({ installRoot: root, nodePath: node });

  it("định nghĩa: chạy launcher lúc đăng nhập, không tự chạy lại", () => {
    expect(def).toEqual({
      kind: "launch-agent",
      name: "Bridge Tools",
      label: LAUNCH_AGENT_LABEL,
      programArguments: [node, `${root}/launcher.mjs`],
      workingDirectory: root,
      runAtLoad: true,
      keepAlive: false,
      standardErrorPath: `${root}/logs/launchd.log`,
    });
    expect(LAUNCH_AGENT_LABEL).toBe("local.bridge-tools");
  });

  it("plist: XML hợp lệ, đọc ngược đúng đường dẫn, không biến môi trường hay giới hạn thời gian", () => {
    const xml = launchAgentPlist(def);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist')).toBe(true);
    // Ngoài các thực thể hợp lệ không còn `&` trần.
    expect(xml.replace(/&(amp|lt|gt|quot|apos);/g, "")).not.toContain("&");
    expect(strings(xml)).toEqual([LAUNCH_AGENT_LABEL, node, `${root}/launcher.mjs`, root, `${root}/logs/launchd.log`]);
    expect(xml).toContain("<key>RunAtLoad</key>\n\t<true/>");
    expect(xml).toContain("<key>KeepAlive</key>\n\t<false/>");
    for (const key of ["EnvironmentVariables", "TimeOut", "UserName"]) expect(xml).not.toContain(key);
  });

  it("đường dẫn plist của user", () => {
    expect(launchAgentPlistPath("/Users/an")).toBe("/Users/an/Library/LaunchAgents/local.bridge-tools.plist");
  });
});
