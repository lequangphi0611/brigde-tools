/**
 * Một dòng lệnh dài đi qua những chỗ nào (212 AC-1). Chỉ tách vừa đủ để biết: đang ở trong nháy hay không, lệnh con nào chạy ở máy khác hay trong
 * container, đoạn nào là nội dung file viết bằng heredoc. Không phải trình phân tích shell.
 */
export interface CommandPart {
  readonly from: number;
  readonly to: number;
  /** `ssh`, `docker`…: đường dẫn trong đó có thể là của máy khác. */
  readonly remote: boolean;
  /** Thân heredoc của một lệnh không phải shell: là chữ, không phải lệnh. */
  readonly text: boolean;
  /** Các đoạn trong nháy có dấu cách: thường là câu chữ (`-m "…"`), không phải đường dẫn. */
  readonly quotes: ReadonlyArray<readonly [number, number]>;
}

const REMOTE = /^\s*(?:\w+=\S*\s+|sudo\s+|time\s+|timeout\s+(?:-\S+\s+)*\S+\s+)*(?:docker(?:-compose)?|podman|kubectl|ssh|scp|rsync|sftp)\s/;
/** `bash -c "…"`, `eval "…"`, `watch "…"`: chữ trong nháy là lệnh, không phải câu. */
const SCRIPT = /((?:^|[\s;&|(/])(?:(?:ba|z|da)?sh(?:\s+-{1,2}[\w-]+(?:\s+pipefail)?)*\s+-\w*c|(?:pwsh|powershell)(?:\.exe)?(?:\s+-\w+)*\s+-[cC](?:ommand)?|eval|watch(?:\s+-{1,2}\S+(?:\s+[\d.]+)?)*)\s+)(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/g;

/** Mở lệnh trong nháy thành một shell con. Lệnh chạy ở máy khác hay container thì để nguyên: đường dẫn trong đó không phải của máy này. */
export function opened(command: string): string {
  return command.replace(SCRIPT, (all: string, before: string, double: string | undefined, single: string | undefined, at: number) => {
    const start = Math.max(...[";", "&", "|", "\n"].map((c) => command.lastIndexOf(c, at))) + 1;
    return REMOTE.test(`${command.slice(start, at)}${before}`) ? all : `${before}(${double?.replace(/\\(["\\$`])/g, "$1") ?? single ?? ""})`;
  });
}

const HEREDOC = /<<-?[^\S\n]*(["']?)([A-Za-z_]\w*)\1/g;

/** Từng thân heredoc: từ đầu dòng sau `<<X` tới hết dòng `X`. */
function heredocs(command: string): ReadonlyArray<{ readonly from: number; readonly to: number; readonly shell: boolean }> {
  const out: Array<{ from: number; to: number; shell: boolean }> = [];
  for (const m of command.matchAll(HEREDOC)) {
    if (command[m.index - 1] === "<" || m.index < (out.at(-1)?.to ?? 0)) continue;
    const line = command.indexOf("\n", m.index);
    if (line < 0) break;
    const rest = command.slice(line);
    const end = new RegExp(String.raw`\n[\t ]*${m[2]}[^\S\n]*(?=\n|$|\))`).exec(rest);
    const before = command.slice(command.lastIndexOf("\n", m.index) + 1, m.index);
    out.push({ from: line, to: end === null ? command.length : line + end.index + end[0].length, shell: /(?:^|[\s;&|(/])(?:ba|z|da)?sh(?:\s+-\w+)*\s*$/.test(before) });
    if (out.length >= 200) break;
  }
  return out;
}

export function commandParts(command: string): readonly CommandPart[] {
  const bodies = heredocs(command);
  const parts: CommandPart[] = [];
  let from = 0;
  let quote = "";
  let opened = 0;
  let quotes: Array<readonly [number, number]> = [];
  const close = (to: number): void => {
    if (to > from) parts.push({ from, to, remote: REMOTE.test(command.slice(from, Math.min(to, from + 400))), text: false, quotes });
    quotes = [];
    from = to + 1;
  };
  let next = 0;
  for (let i = 0; i < command.length; i++) {
    const body = bodies[next];
    if (body !== undefined && i >= body.from) {
      next++;
      close(i);
      parts.push({ from: body.from, to: body.to, remote: parts.at(-1)?.remote === true, text: !body.shell, quotes: [] });
      from = body.to;
      i = Math.max(i, body.to - 1);
      continue;
    }
    const c = command[i] as string;
    if (quote !== "") {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) {
        if (/\s/.test(command.slice(opened, i))) quotes.push([opened, i]);
        quote = "";
      }
    } else if (c === "\\") i++;
    else if (c === '"' || c === "'") [quote, opened] = [c, i];
    else if (/[;&|\n()]/.test(c)) close(i);
  }
  close(command.length);
  return parts;
}
