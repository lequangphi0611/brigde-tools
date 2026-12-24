import path from "node:path";
import { TASK_NAME } from "./task-definition.ts";

export const LAUNCH_AGENT_LABEL = "local.bridge-tools";

/** LaunchAgent của macOS (179, ADR-0075). `kind` phân biệt với `TaskDefinition` của Windows. */
export interface LaunchAgentDefinition {
  readonly kind: "launch-agent";
  /** Tên tác vụ dùng chung (`TASK_NAME`); adapter đổi sang `label`. */
  readonly name: string;
  readonly label: string;
  readonly programArguments: readonly string[];
  readonly workingDirectory: string;
  readonly runAtLoad: true;
  readonly keepAlive: false;
  readonly standardErrorPath: string;
}

export function launchAgentDefinition(options: { readonly installRoot: string; readonly nodePath: string }): LaunchAgentDefinition {
  const { installRoot, nodePath } = options;
  return {
    kind: "launch-agent",
    name: TASK_NAME,
    label: LAUNCH_AGENT_LABEL,
    programArguments: [nodePath, path.posix.join(installRoot, "launcher.mjs")],
    workingDirectory: installRoot,
    runAtLoad: true,
    keepAlive: false,
    standardErrorPath: path.posix.join(installRoot, "logs", "launchd.log"),
  };
}

export function launchAgentPlistPath(home: string): string {
  return path.posix.join(home, "Library", "LaunchAgents", `${LAUNCH_AGENT_LABEL}.plist`);
}

const xml = (value: string): string => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function launchAgentPlist(d: LaunchAgentDefinition): string {
  const string = (value: string) => `<string>${xml(value)}</string>`;
  const entry = (key: string, value: string) => `\t<key>${key}</key>\n\t${value}`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    entry("Label", string(d.label)),
    entry("ProgramArguments", `<array>\n${d.programArguments.map((a) => `\t\t${string(a)}`).join("\n")}\n\t</array>`),
    entry("WorkingDirectory", string(d.workingDirectory)),
    entry("RunAtLoad", `<${d.runAtLoad}/>`),
    entry("KeepAlive", `<${d.keepAlive}/>`),
    entry("StandardErrorPath", string(d.standardErrorPath)),
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}
