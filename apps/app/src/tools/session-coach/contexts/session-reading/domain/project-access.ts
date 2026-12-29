import { commandParts, opened, type CommandPart } from "./command-places.ts";
import { resolved, splitPath } from "./paths.ts";
import { sessionOf } from "./session-id.ts";
import { shellCallOf, type LineHeader, type SessionEvent } from "./transcript-line.ts";

/**
 * Session nào được đưa cho AI (212 AC-1, ADR-0085). Danh sách cho phép, mặc định trống: quên khai thì thiếu kết quả chứ không lộ. Một session
 * chỉ qua khi **mọi** dòng của nó, kể cả file agent, đọc được và ở trong dự án được phép.
 *
 * `other_project`: có dòng ở thư mục khác; `outside_file`: đọc, sửa file hay chạy lệnh ở thư mục khác; `folder_unknown`: dòng hội thoại không ghi
 * thư mục; `not_fully_read`: có dòng hay file không đọc được nên không kiểm được.
 */
export type AccessRefusal = "no_project_allowed" | "other_project" | "outside_file" | "folder_unknown" | "not_fully_read";

export type AllowedProjectProblem = "not_absolute" | "dot_segment" | "too_broad";
export type AllowedProject = { readonly ok: true; readonly segments: readonly string[] } | { readonly ok: false; readonly reason: AllowedProjectProblem };

/** Windows không phân biệt hoa thường; Linux có. */
const normal = (segments: readonly string[]): readonly string[] => (/^[a-z]:$/.test(segments[0] ?? "") ? segments.map((s) => s.toLowerCase()) : segments);
/** Số đoạn của thư mục người dùng: `/home/ten`, `/Users/ten`, `C:/Users/ten`, `/mnt/c/Users/ten`; `/root` là một. */
function homeDepth(s: readonly string[]): number {
  if (s[0] === "root") return 1;
  const at = s[0] === "mnt" && s[1]?.length === 1 ? 2 : /^[a-z]:$/.test(s[0] ?? "") ? 1 : 0;
  return /^(?:home|users)$/i.test(s[at] ?? "") ? at + 2 : 0;
}

/** Nhận cả `//wsl.localhost/<distro>/home/…`: trong transcript của WSL, thư mục ghi theo kiểu Linux. */
export function parseAllowedProject(raw: string): AllowedProject {
  const text = raw.trim().normalize("NFC").replace(/^[\\/]{2,}(?:wsl\.localhost|wsl\$)[\\/]+[^\\/]+(?=[\\/])/i, "");
  if (!/^(?:[\\/](?![\\/])|[A-Za-z]:[\\/])/.test(text)) return { ok: false, reason: "not_absolute" };
  const segments = splitPath(text);
  if (segments.includes("..")) return { ok: false, reason: "dot_segment" };
  const drive = /^[a-z]:$/.test(segments[0] ?? "") ? 1 : 0;
  if (segments.length <= Math.max(homeDepth(segments), drive) || (segments[0] === "mnt" && segments.length <= 2)) return { ok: false, reason: "too_broad" };
  return { ok: true, segments: normal(segments) };
}

const within = (path: readonly string[], dir: readonly string[]): boolean => path.length >= dir.length && dir.every((s, i) => s === path[i]);

/** `/mnt/c/Viec` ở WSL và `C:/Viec` ở Windows là một chỗ: chặn một thì phải chặn cả hai. */
const oneDrive = (path: readonly string[]): readonly string[] => (path[0] === "mnt" && path[1]?.length === 1 ? [`${path[1]}:`, ...path.slice(2)].map((s) => s.toLowerCase()) : path);

/** Không có `/var/www`, `/srv`: chỗ hay đặt dự án. */
const SYSTEM = new Set(["tmp", "etc", "usr", "opt", "proc", "dev", "bin", "sbin", "lib", "lib64", "sys", "nix", "snap", "run"]);
/** Thư mục hệ thống, thư mục tạm, cấu hình trong thư mục người dùng: không phải dự án nào. */
function isNeutral(path: readonly string[]): boolean {
  const [first = "", second = ""] = path;
  if (first === "var" && second !== "" && !/^(?:www|lib|home)$/.test(second)) return true;
  if (SYSTEM.has(first) || (first === "private" && SYSTEM.has(second))) return true;
  if (first === "private" && second === "var") return isNeutral(path.slice(1));
  const drive = /^[a-z]:$/.test(first) ? second : first === "mnt" && second.length === 1 ? (path[2] ?? "") : "";
  if (/^(?:windows|program files(?: \(x86\))?|programdata|temp|tmp)$/i.test(drive)) return true;
  const home = homeDepth(path);
  const after = path[home] ?? "";
  // `~/.claude/projects/<dự án>` là session của từng dự án; `history.jsonl` có prompt của mọi dự án.
  if (home > 0 && after === ".claude") return !/^(?:projects|history\.jsonl|todos|file-history)$/i.test(path[home + 1] ?? "");
  return home > 0 && (after.startsWith(".") || /^(?:appdata|library|(?:mini|ana)conda3|miniforge3|snap)$/i.test(after) || (after === "go" && /^(?:bin|pkg)$/.test(path[home + 1] ?? "")));
}

/** Claude Code đặt tên thư mục session bằng cách đổi mọi ký tự lạ trong đường dẫn thành `-`. */
const encoded = (path: string): string => path.normalize("NFC").replace(/[^A-Za-z0-9]/g, "-").toLowerCase();
/** `/c/x` là ổ đĩa ở Git Bash nhưng là thư mục thường ở Linux, nên một đường dẫn có thể có hai tên. */
const folderNames = (segments: readonly string[]): readonly string[] => {
  const [first = "", ...rest] = segments;
  return /^[a-z]:$/.test(first) ? [encoded(segments.join("-")), encoded(`-${[first.slice(0, 1), ...rest].join("-")}`)] : [encoded(`-${segments.join("-")}`)];
};
/** Tên dài hơn thế bị Claude Code cắt và thêm mã băm. */
const MAX_FOLDER = 200;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Đi tới thư mục khác, hoặc một đoạn chữ trông như đường dẫn; quét chung một lượt để biết lúc đó đang đứng ở đâu. Ngoặc mở và đóng một shell con:
 * ra khỏi đó thì về lại chỗ cũ.
 */
const STEP =
  /(?:(^|[;&|(\n{])[^\S\n]*(cd|pushd|popd|Set-Location|sl)\b(?:[^\S\n]+(?:\/d|-(?:Literal)?Path)(?=\s))?[^\S\n]*|\s(-C|--cwd|--dir|--directory|--prefix|--git-dir|--work-tree)[^\S\n]*=?[^\S\n]*)(?:"([^"\n]*)"|'([^'\n]*)'|([^\s"';&|<>()]*))|((?<=^|[\s"'=(:<>{,`]|\s-[A-Za-z])(?:[A-Za-z]:[\\/]|~[\\/]|\.\.?[\\/]|\/|(?:~|\.\.)(?=[\s"';&|)]|$))[^\s"'`;&|<>(){},$]*)|([()])/g;
/** Tool của Claude Code nhận đường dẫn file. */
const FILE_TOOLS = new Set(["Read", "Edit", "Write", "MultiEdit", "NotebookEdit", "NotebookRead", "Glob", "Grep", "LS", "LSP"]);
const PATH_KEY = /path|file|dir|folder|cwd|root|uri|url|source|destination|target/i;
const MAX_COMMAND = 100_000;
const MAX_MENTIONS = 5_000;

export interface AccessSource {
  readonly project: string;
  readonly file: string;
}

interface SessionAccess {
  refusal: AccessRefusal | null;
  /** Đường dẫn làm session bị loại, để admin biết phải cho phép thêm thư mục nào. */
  because: string | null;
  /** Đường dẫn ngoài dự án được nhắc tới, chờ biết có phải của dự án khác không. */
  readonly mentions: Map<string, readonly string[]>;
}

export interface AccessLine {
  readonly header: LineHeader;
  /** Dòng có sự kiện của hội thoại nên phải ghi thư mục. */
  readonly spoken: boolean;
  /** Đọc được JSON nhưng không hiểu nội dung. */
  readonly broken?: boolean;
  readonly events: readonly SessionEvent[];
  readonly files?: readonly string[];
}

const shown = (path: readonly string[]): string => (/^[a-z]:$/.test(path[0] ?? "") ? path.join("/") : `/${path.join("/")}`);
/** Lý do nào nói rõ hơn thì thắng. */
const WEIGHT: Readonly<Record<AccessRefusal, number>> = { no_project_allowed: 5, other_project: 4, outside_file: 3, folder_unknown: 2, not_fully_read: 1 };

export class ProjectAccess {
  private readonly allowed: ReadonlyArray<readonly string[]>;
  private readonly denied: ReadonlyArray<readonly string[]>;
  private readonly folders: readonly string[];
  private readonly sessions = new Map<string, SessionAccess>();
  /** Thư mục của mọi dự án khác, và mọi thư mục chứa chúng. */
  private readonly others = new Set<string>();
  private readonly above = new Set<string>();
  private readonly matched = new Set<number>();
  /** File không mang id trong tên (`agent-….jsonl` kiểu cũ): thuộc session nào chỉ biết qua các dòng của nó. */
  private readonly loose = new Map<string, { readonly folder: string; readonly ids: Set<string>; broken: boolean }>();
  private readonly folderOf = new Map<string, Set<string>>();
  /** Thư mục có file không đọc được mà không biết của session nào → lần ghi cuối của file đó; `Infinity` khi không biết. */
  private readonly closedFolders = new Map<string, number>();
  private readonly unopened = new Set<string>();
  /** Dòng sớm nhất của từng session. */
  private readonly began = new Map<string, number>();
  private readonly verdicts = new Map<string, AccessRefusal | null>();

  /** Phần `segments` của `parseAllowedProject`. `denied`: thư mục admin thấy trong danh sách mà không chọn; thắng thư mục cha đã chọn. */
  constructor(allowed: ReadonlyArray<readonly string[]>, denied: ReadonlyArray<readonly string[]> = []) {
    this.allowed = allowed;
    this.denied = denied;
    this.folders = allowed.flatMap(folderNames);
  }

  /** Dòng nói cụ thể hơn thì thắng; ngang nhau thì là không cho. */
  private allows(path: readonly string[]): boolean {
    const at = oneDrive(path);
    const allowed = Math.max(0, ...this.allowed.filter((dir) => within(path, dir)).map((dir) => oneDrive(dir).length));
    return allowed > Math.max(0, ...this.denied.map(oneDrive).filter((dir) => within(at, dir)).map((dir) => dir.length));
  }

  /** Dòng này có nằm trong dự án được phép không; để biết có nên giữ chữ của nó. */
  allowsFolder(cwd: string | null): boolean {
    return cwd !== null && this.allows(normal(splitPath(cwd))) && !splitPath(cwd).includes("..");
  }

  private sessionsOf(header: LineHeader | null, s: AccessSource): readonly SessionAccess[] {
    // Dòng chép từ session khác mang id của session đó: tính cho cả hai.
    const own = s.file.match(UUID)?.at(-1)?.toLowerCase();
    const ids = new Set([...(own === undefined ? [] : [own]), ...(header === null ? [] : [sessionOf({ header, file: s.file })])]);
    return [...ids].map((id) => {
      let a = this.sessions.get(id);
      if (a === undefined) this.sessions.set(id, (a = { refusal: null, because: null, mentions: new Map() }));
      return a;
    });
  }

  private refuse(sessions: readonly SessionAccess[], reason: AccessRefusal, path: readonly string[] | null = null): void {
    for (const a of sessions) {
      const stronger = a.refusal === null || WEIGHT[reason] > WEIGHT[a.refusal];
      if (stronger || (a.refusal === reason && a.because === null)) a.because = path === null ? null : shown(path);
      if (stronger) a.refusal = reason;
    }
  }

  /** Mọi dòng của mọi file, kể cả dòng không được tính ở nơi khác. `null`: không đọc được dòng này. */
  take(line: AccessLine | null, s: AccessSource): void {
    const sessions = this.sessionsOf(line?.header ?? null, s);
    this.remember(line, s);
    if (line === null) return this.refuse(sessions, "not_fully_read");
    if (line.broken === true) this.refuse(sessions, "not_fully_read");
    if (!this.inFolder(s.project)) this.refuse(sessions, "other_project");
    const { cwd } = line.header;
    if (cwd === null) {
      if (line.spoken) this.refuse(sessions, "folder_unknown");
    } else {
      const path = normal(splitPath(cwd));
      if (this.allows(path) && !path.includes("..")) this.allowed.forEach((dir, at) => within(path, dir) && this.matched.add(at));
      else {
        this.refuse(sessions, "other_project", path);
        this.addOther(path);
      }
    }
    for (const f of line.files ?? []) {
      const path = this.outside(f, cwd);
      if (path !== null) this.refuse(sessions, "outside_file", path);
    }
    for (const e of line.events) {
      if (e.kind === "tool_use") this.takeCall(e, cwd, sessions);
      else if (e.kind === "machine_text" && e.command !== undefined) this.takeCommand(e.command, cwd, sessions);
    }
  }

  private inFolder(project: string): boolean {
    const folder = project.normalize("NFC").toLowerCase();
    return folder.length >= MAX_FOLDER || this.folders.some((f) => folder === f || folder.startsWith(`${f}-`));
  }

  private remember(line: AccessLine | null, s: AccessSource): void {
    const own = s.file.match(UUID)?.at(-1)?.toLowerCase();
    const folder = s.project.toLowerCase();
    const ids = [...(own === undefined ? [] : [own]), ...(line === null ? [] : [sessionOf({ header: line.header, file: s.file })])];
    if (ids.length > 0) {
      let known = this.folderOf.get(folder);
      if (known === undefined) this.folderOf.set(folder, (known = new Set()));
      const at = line?.header.at ?? null;
      for (const id of ids) {
        known.add(id);
        if (at !== null && at < (this.began.get(id) ?? Number.POSITIVE_INFINITY)) this.began.set(id, at);
      }
    }
    if (own !== undefined && line !== null) return;
    let file = this.loose.get(s.file);
    if (file === undefined) this.loose.set(s.file, (file = { folder, ids: new Set(), broken: false }));
    if (line === null) file.broken = true;
    else for (const id of ids) file.ids.add(id);
  }

  private addOther(path: readonly string[]): void {
    // Thư mục người dùng, `/tmp`, `/` chứa mọi thứ: session mở ở đó không biến cả vùng thành một dự án.
    if (path.length <= Math.max(1, homeDepth(path))) return;
    this.others.add(path.join("/"));
    if (!isNeutral(path)) for (let n = Math.max(1, homeDepth(path)); n < path.length; n++) this.above.add(path.slice(0, n).join("/"));
  }

  /** Đường dẫn đầy đủ khi nó nằm ngoài dự án được phép, `null` khi ở trong hoặc không đoán được. */
  private place(raw: string, cwd: string | null): readonly string[] | null {
    const text = raw.normalize("NFC").replace(/^file:\/\/(?:localhost)?(?=\/)/i, "").replace(/^\/(?=[A-Za-z]:[\\/])/, "");
    if (text === "" || /^[a-z][a-z0-9+.-]+:\/\//i.test(text)) return null;
    const home = cwd === null ? [] : splitPath(cwd).slice(0, homeDepth(splitPath(cwd)));
    const full = /^~(?=[\\/]|$)/.test(text) ? (home.length === 0 ? null : resolved(null, `/${home.join("/")}${text.slice(1)}`)) : resolved(cwd, text);
    if (full === null) return null;
    const path = normal(full.split("/").filter((x) => x !== ""));
    if (this.allows(path)) return null;
    // Kết quả dài và ghi nhớ của chính dự án được phép nằm trong thư mục session của nó.
    const at = homeDepth(path);
    if (path[at] === ".claude" && path[at + 1] === "projects" && path[at + 2] !== undefined && this.inFolder(path[at + 2] as string)) return null;
    return path;
  }

  /** Chắc chắn là ra ngoài dự án, chưa cần biết các dự án khác. */
  private outside(raw: string, cwd: string | null): readonly string[] | null {
    const path = this.place(raw, cwd);
    return path === null || isNeutral(path) ? null : path;
  }

  private mention(path: readonly string[], sessions: readonly SessionAccess[]): void {
    if (path.length === 0) return;
    for (const a of sessions) {
      if (a.mentions.size < MAX_MENTIONS) a.mentions.set(path.join("/"), path);
      else this.refuse([a], "not_fully_read");
    }
  }

  private takeCall(e: Extract<SessionEvent, { kind: "tool_use" }>, cwd: string | null, sessions: readonly SessionAccess[]): void {
    const shell = shellCallOf(e);
    const command = shell?.command ?? (typeof e.input.command === "string" ? e.input.command : null);
    if (command !== null) this.takeCommand(command, cwd, sessions);
    if (shell !== null) return;
    const builtin = FILE_TOOLS.has(e.tool);
    const look = (key: string, value: unknown, depth: number): void => {
      if (Array.isArray(value) && depth < 3) return value.forEach((v) => look(key, v, depth + 1));
      if (typeof value === "object" && value !== null && depth < 3) return Object.entries(value).forEach(([k, v]) => look(k, v, depth + 1));
      if (typeof value !== "string" || value.length > 4_096) return;
      const glob = (e.tool === "Glob" && key === "pattern") || (e.tool === "Grep" && key === "glob" && /^(?:\.\.|[~\\/]|[A-Za-z]:)/.test(value));
      if (!glob && !PATH_KEY.test(key)) return;
      const path = this.place(glob ? value.replace(/[^\\/]*[*?[{].*$/, "") : value, cwd);
      if (path === null) return;
      this.mention(path, sessions);
      // Tool của bên thứ ba: `path` có thể là đường dẫn API, nên chỉ chắc khi nó ở trong thư mục người dùng hoặc đi ngược ra ngoài.
      if (!isNeutral(path) && (builtin || this.sameHome(path, cwd) || value.startsWith(".."))) this.refuse(sessions, "outside_file", path);
    };
    for (const [k, v] of Object.entries(e.input)) look(k, v, 0);
  }

  private sameHome(path: readonly string[], cwd: string | null): boolean {
    const own = cwd === null ? [] : normal(splitPath(cwd));
    const depth = homeDepth(own);
    return depth > 0 && path.length > depth && within(path, own.slice(0, depth));
  }

  private takeCommand(raw: string, cwd: string | null, sessions: readonly SessionAccess[]): void {
    if (raw.length > MAX_COMMAND) this.refuse(sessions, "not_fully_read");
    const command = opened(raw.slice(0, MAX_COMMAND))
      .replace(/\$(?:HOME\b|\{HOME\}|env:USERPROFILE\b)/g, "~")
      .replace(/\$(?:PWD\b|\{PWD\}|\(pwd\)|\(git rev-parse --show-toplevel\))/g, ".")
      // "$HOME"/x và "$HOME/x" là một; tuỳ chọn và chuyển hướng đứng giữa `cd` và thư mục thì bỏ.
      .replace(/"(~|\.)"(?=[\\/])/g, "$1")
      .replace(/\b(cd|pushd)((?:[^\S\n]+(?:--|-[LPe]{1,3}|\d?>&?[^\s;&|]*))+)(?=[^\S\n]+\S)/g, "$1")
      .replace(/(?<![\w./\\])(?:\.[\\/])+(?=\.\.(?:[\\/]|\s|$))/g, "");
    // `cat khach/a.ts` khi đứng ở thư mục cha: không có `./` nên không giống một đường dẫn, chỉ nhận ra được nhờ đúng tên thư mục không được chọn.
    const here0 = cwd === null ? null : oneDrive(normal(splitPath(cwd)));
    for (const dir of here0 === null ? [] : this.denied) {
      const path = oneDrive(dir);
      if (!within(path, here0 as readonly string[]) || path.length === (here0 as readonly string[]).length) continue;
      const name = path.slice((here0 as readonly string[]).length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\\\/]");
      if (new RegExp(`(?:^|[\\s"'=(])${name}(?=[\\\\/\\s"';&|)]|$)`, "i").test(command)) this.refuse(sessions, "outside_file", dir);
    }
    const own = cwd === null ? "" : normal(splitPath(cwd)).slice(0, homeDepth(splitPath(cwd))).join("/");
    const parts = commandParts(command);
    let n = 0;
    const partAt = (i: number): CommandPart | undefined => {
      while (n < parts.length - 1 && (parts[n] as CommandPart).to <= i) n++;
      return parts[n];
    };
    // Đang đứng ở đâu trong chuỗi lệnh; `null` khi không đoán được nữa.
    let here = cwd;
    const outer: Array<string | null> = [];
    for (const m of command.matchAll(STEP)) {
      const [, before, go, flag, a, b, c, token, paren] = m;
      if (paren === "(" || before === "(") outer.push(here);
      if (paren !== undefined) {
        if (paren === ")" && outer.length > 0) here = outer.pop() ?? null;
        continue;
      }
      const target = token ?? a ?? b ?? c ?? "";
      const absolute = /^(?:[\\/]|[A-Za-z]:|~)/.test(target);
      // Tính tới cuối lần khớp: `cd` khớp cả dấu ngăn đứng trước nó.
      const part = partAt(m.index + Math.max(0, m[0].length - target.length - 1));
      const literal = part?.text === true || part?.remote === true;
      if (go !== undefined && !literal && (go === "popd" || target === "-" || target === "" || target === "~" || target.includes("$") || (!absolute && here === null))) {
        here = null;
        continue;
      }
      if (target === "" || target.includes("$") || (!absolute && here === null)) continue;
      // Đường dẫn trong nháy có thể có dấu cách: "/Users/ten/app copy" không phải "/Users/ten/app".
      const mark = token === undefined ? "" : (command[m.index - 1] ?? "");
      const spaced = /["']/.test(mark) ? /^ [^"'\n;&|<>()$`]{1,300}(?=["'])/.exec(command.slice(m.index + m[0].length, m.index + m[0].length + 400))?.[0] : undefined;
      const path = (spaced === undefined ? null : this.place(target + spaced, here)) ?? this.place(target, here);
      if (path !== null) {
        // Chỉ có tên ổ đĩa: `/c` của `cmd /c` trông y như vậy.
        if (path.length === 1 && /^[a-z]:$/.test(path[0] ?? "") && token !== undefined) continue;
        this.mention(path, sessions);
        if (!isNeutral(path) && this.surely(path, { target, moved: token === undefined, quoted: /["'`]/.test(command[m.index - 1] ?? "") || part?.quotes.some(([a, b]) => m.index > a && m.index < b) === true, part, own })) this.refuse(sessions, "outside_file", path);
      }
      if (go !== undefined && !literal) here = this.follow(here, target, cwd);
    }
  }

  /**
   * Chắc là một thư mục của máy này nằm ngoài dự án, dù chưa thấy session nào ở đó. `/api/users` cũng giống đường dẫn, và `"../x"` trong nháy hay là
   * chữ cần tìm; các loại đó chỉ tính khi trúng một dự án khác đã thấy.
   */
  private surely(path: readonly string[], o: { readonly target: string; readonly moved: boolean; readonly quoted: boolean; readonly part: CommandPart | undefined; readonly own: string }): boolean {
    if (o.part?.text === true) return false;
    const home = homeDepth(path);
    const mine = o.own !== "" && path.length > home && path.slice(0, home).join("/") === o.own;
    const absolute = /^(?:[\\/]|[A-Za-z]:)/.test(o.target);
    if (o.part?.remote === true) return mine && (absolute || !o.quoted);
    if (o.moved) return true;
    if (/^(?:[c-h]:[\\/]|\/mnt\/[a-z]\/)/i.test(o.target)) return true;
    return (mine && (absolute || o.target.startsWith("~") || !o.quoted)) || (/^\.\.(?:[\\/]|$)/.test(o.target) && !o.quoted);
  }

  private follow(here: string | null, target: string, cwd: string | null): string | null {
    if (target.startsWith("~")) {
      const home = cwd === null ? [] : splitPath(cwd).slice(0, homeDepth(splitPath(cwd)));
      return home.length === 0 ? null : `/${home.join("/")}${target.slice(1)}`;
    }
    const full = resolved(here, target);
    // Sâu tới vậy thì không phải thư mục thật, và đi tiếp thì mỗi bước một dài thêm.
    return full === null || full.length > 1_000 ? null : /^[a-z]:/.test(full) ? full : `/${full}`;
  }

  /**
   * File hay thư mục không được mở. `project`: tên thư mục dự án chứa nó; `null` khi chính nó là thư mục dự án. `lastWritten`: biết khi file bị bỏ
   * vì quá cũ; session bắt đầu sau lúc đó thì không thể có dòng nào trong file.
   */
  unread(path: string, project: string | null, lastWritten: number | null): void {
    const folder = (project ?? path.split(/[\\/]/).at(-1) ?? "").toLowerCase();
    if (project === null) this.unopened.add(folder);
    const inside = project === null ? "" : path.slice(path.lastIndexOf(project) + project.length);
    const own = inside.match(UUID)?.at(-1)?.toLowerCase();
    if (own !== undefined) this.refuse(this.sessionsOf(null, { project: "", file: own }), "not_fully_read");
    // Không biết thuộc session nào: có thể là bất cứ session nào của thư mục đó.
    else if (/agent-[^\\/]*\.jsonl$/.test(inside) || inside === "") this.closedFolders.set(folder, Math.max(this.closedFolders.get(folder) ?? 0, lastWritten ?? Number.POSITIVE_INFINITY));
  }

  /** Gọi sau khi đọc hết nguồn. `null`: được phép. */
  refusalOf(session: string): AccessRefusal | null {
    if (this.allowed.length === 0) return "no_project_allowed";
    let v = this.verdicts.get(session);
    if (v === undefined) this.verdicts.set(session, (v = this.judge(session)));
    return v;
  }

  private judge(session: string): AccessRefusal | null {
    const a = this.sessions.get(session);
    if (a === undefined) return "not_fully_read";
    if (a.refusal !== null) return a.refusal;
    for (const path of a.mentions.values()) {
      const other = (!isNeutral(path) && this.above.has(path.join("/"))) || path.some((_, i) => this.others.has(path.slice(0, i + 1).join("/")));
      if (!other) continue;
      a.because = shown(path);
      return "outside_file";
    }
    for (const f of this.loose.values()) if (f.broken && (f.ids.size === 0 ? this.folderOf.get(f.folder)?.has(session) === true : f.ids.has(session))) return "not_fully_read";
    for (const [folder, lastWritten] of this.closedFolders) if (this.folderOf.get(folder)?.has(session) === true && lastWritten >= (this.began.get(session) ?? 0)) return "not_fully_read";
    return null;
  }

  /** Đường dẫn làm session bị loại, chữ thô, chỉ để hiện trên máy admin; `null` khi lý do không phải một thư mục. Gọi sau `refusalOf`. */
  culpritOf(session: string): string | null {
    return this.sessions.get(session)?.because ?? null;
  }

  /** Thư mục dự án không mở được: session có thể còn file agent trong đó mà không ai thấy. */
  unreadFolders(): number {
    return this.unopened.size;
  }

  /** Vị trí các thư mục đã khai mà không dòng nào khớp: thường là gõ sai. */
  unmatched(): readonly number[] {
    return this.allowed.flatMap((_, i) => (this.matched.has(i) ? [] : [i]));
  }
}

const GENERIC = new Set(
  "app apps web api server client frontend backend front back src source sources lib libs package packages test tests doc docs work works working job jobs project projects code codes coding dev develop development repo repos repository workspace workspaces home main master tmp temp desktop documents document downloads github gitlab git www site sites service services tool tools demo demos sandbox playground misc personal private mine company local data users user mnt root admin my new old go python java node js ts".split(" "),
);

/** Tên phải che suy từ thư mục làm việc: tài khoản máy, và mọi thư mục từ đó tới gốc dự án. Tên chung (`app`, `work`) thì không. */
export class FolderNames {
  private readonly names = new Set<string>();
  private readonly roots = new Set<string>();

  take(cwd: string, project: string): void {
    const segments = splitPath(cwd);
    if (this.roots.has(`${project}|${cwd}`)) return;
    this.roots.add(`${project}|${cwd}`);
    const home = homeDepth(segments);
    if (home > 1) this.add(segments[home - 1]);
    // Thư mục con của dự án (`src/orders`) là chuyện của code, không phải tên dự án: dừng ở thư mục trùng tên thư mục session.
    const depth = segments.findIndex((_, i) => folderNames(segments.slice(0, i + 1)).includes(project.toLowerCase()));
    for (const s of segments.slice(home, depth < 0 ? undefined : depth + 1)) if (!s.startsWith(".")) this.add(s);
  }

  add(name: string | undefined): void {
    if (name !== undefined && name.length > 1 && !/^[a-z]:$/i.test(name) && !GENERIC.has(name.toLowerCase())) this.names.add(name);
  }

  all(): readonly string[] {
    return [...this.names].sort();
  }
}

/** Thư mục gốc của dự án, viết như trong transcript, suy từ thư mục làm việc và tên thư mục session. `null` khi hai thứ không khớp nhau. */
export function projectRootOf(cwd: string, project: string): string | null {
  const parts = cwd.split(/(?<=[\\/])/);
  for (let n = 1; n <= parts.length; n++) {
    const root = parts.slice(0, n).join("").replace(/(?<=.)[\\/]+$/, "");
    if (folderNames(splitPath(root)).includes(project.normalize("NFC").toLowerCase())) return root;
  }
  return null;
}
