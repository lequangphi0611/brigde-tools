/**
 * Đọc đầu ra `launchctl print` / `print-disabled` (ADR-0075). Đây không phải giao diện ổn định của Apple:
 * không đọc ra thì trả "không biết" (null / false), không ném.
 */
export interface LaunchctlJob {
  readonly pid: number | null;
  readonly lastExitCode: number | null;
}

/** Chỉ đọc `pid` và `last exit code` ở mức ngoài cùng; các khối con có khoá trùng tên. */
export function parseLaunchctlPrint(text: string): LaunchctlJob {
  let depth = 0;
  let pid: number | null = null;
  let lastExitCode: number | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "}") {
      depth -= 1;
      continue;
    }
    if (/(?:=|=>) \{$/.test(line)) {
      depth += 1;
      continue;
    }
    if (depth !== 1) continue;
    const p = /^pid = (\d+)$/.exec(line);
    if (p) pid = Number(p[1]);
    // "(never exited)" hay tên tín hiệu không phải số.
    const e = /^last exit code = (-?\d+)(?::.*)?$/.exec(line);
    if (e) lastExitCode = Number(e[1]);
  }
  return { pid, lastExitCode };
}

/** Cả hai dạng `"label" => disabled` và `"label" => true`. */
export function isLabelDisabled(text: string, label: string): boolean {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`"${escaped}"\\s*=>\\s*(?:disabled|true)\\b`).test(text);
}
