// Logic thuần của `pnpm diagnose` (không I/O) để unit test được.
// Không phụ thuộc package nào: chạy được bằng `node` ngay sau khi giải nén zip, trước cả `pnpm install`.

/** Đoạn mẫu cố định (không phải dữ liệu công ty) → in bản dịch ra được, không lộ gì. */
export const SAMPLE_JA = "次のリリースでログイン画面のバグを修正します。`npm test` を実行してから @tanaka に確認してください。";

export const CLAUDE_SCHEMA = {
  type: "object",
  properties: { translation: { type: "string" } },
  required: ["translation"],
  additionalProperties: false,
};

export const CLAUDE_SYSTEM_PROMPT =
  "Dịch văn bản tiếng Nhật trong <source> sang tiếng Việt. Giữ nguyên inline code và @mention. Chỉ trả về trường translation.";

/** PHẢI giống `FORBIDDEN_CLI_FLAGS` trong ai-core (cli-config.ts); checks.test.ts giữ hai bên đồng bộ. */
export const CLAUDE_FORBIDDEN_FLAGS = [
  "-p", "--print", "--mcp-config", "--tools", "--allowedtools", "--allowed-tools", "--disallowedtools", "--disallowed-tools",
  "--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--add-dir", "--plugin-dir", "--agents",
  "--permission-mode", "--system-prompt", "--system-prompt-file", "--append-system-prompt", "--append-system-prompt-file",
  "--json-schema", "--output-format", "--input-format", "--resume", "-r", "--continue", "-c",
];

/** Cờ cấm đầu tiên trong args (so như checkCliConfig: phần trước "=", không phân biệt hoa thường), hoặc undefined. */
export function findForbiddenFlag(args) {
  for (const a of args) {
    const flag = String(a).split("=")[0].toLowerCase();
    if (CLAUDE_FORBIDDEN_FLAGS.includes(flag)) return String(a).split("=")[0];
  }
  return undefined;
}

/** PHẢI giống khoảng của CliConfigSchema trong ai-core (cli-config.ts); checks.test.ts giữ đồng bộ. */
export const CLAUDE_CONFIG_RANGES = {
  timeoutSeconds: [10, 1800],
  concurrency: [1, 4],
  maxInputChars: [100, 200_000],
};

/** Trường số đầu tiên sai kiểu/ngoài khoảng, hoặc undefined. Giá trị số in được; giá trị khác kiểu thì không in. */
export function findConfigRangeProblem(cfg) {
  for (const [field, [min, max]] of Object.entries(CLAUDE_CONFIG_RANGES)) {
    const v = cfg?.[field];
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isInteger(v)) return { field, min, max, value: undefined };
    if (v < min || v > max) return { field, min, max, value: v };
  }
  return undefined;
}

/** PHẢI giống `fixedArgs` trong ai-core (claude-cli-runner.ts); checks.test.ts giữ hai bên đồng bộ. */
export function claudeFixedArgs(schema, systemPrompt) {
  return [
    "-p",
    "--tools", "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--output-format", "json",
    "--json-schema", JSON.stringify(schema),
    "--system-prompt", systemPrompt,
  ];
}

export function sampleStdin() {
  return `<source>\n${SAMPLE_JA}\n</source>`;
}

function tryParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Lấy envelope `result` từ stdout (một object, mảng event khi --verbose, hoặc dòng JSON sau log của wrapper). */
export function parseClaudeEnvelope(stdout) {
  const pick = (v) => {
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) if (isObject(v[i]) && v[i].type === "result") return v[i];
      return undefined;
    }
    return isObject(v) ? v : undefined;
  };
  let env = pick(tryParse(stdout.trim()));
  if (!env) {
    const lines = stdout.split(/\r?\n/);
    // Giống findEnvelope của runner: chỉ nhận dòng có `type: "result"` (wrapper có thể in log JSON riêng).
    for (let i = lines.length - 1; i >= 0 && !env; i--) {
      const found = pick(tryParse(lines[i].trim()));
      if (found?.type === "result") env = found;
    }
  }
  if (!env) return { ok: false, reason: "BAD_OUTPUT" };
  if (env.is_error) return { ok: false, reason: "IS_ERROR" };
  let out = env.structured_output;
  if (!isObject(out) && typeof env.result === "string") {
    // Giống readCliResult của runner: JSON có thể nằm giữa text (vd. trong ```json … ```).
    const m = /\{[\s\S]*\}/.exec(env.result);
    out = m ? tryParse(m[0]) : undefined;
  }
  if (!isObject(out) || typeof out.translation !== "string") return { ok: false, reason: "NO_TRANSLATION" };
  return { ok: true, translation: out.translation };
}

export function evaluateTranslation(text) {
  return {
    vietnamese: /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(text),
    keepsCode: text.includes("`npm test`"),
    keepsMention: text.includes("@tanaka"),
    japaneseLeft: /[぀-ヿ]/.test(text),
  };
}

/** Phân loại lỗi Claude CLI thành mã ngắn, không chứa đường dẫn hay nội dung. */
export function classifyClaudeFailure({ spawnErrorCode, stderr = "", timedOut = false }) {
  if (timedOut) return "TIMEOUT";
  if (spawnErrorCode === "ENOENT") return "NOT_FOUND";
  if (spawnErrorCode === "EINVAL") return "CMD_NOT_ALLOWED"; // .cmd/.bat không spawn được khi không có shell
  if (spawnErrorCode) return `SPAWN_${spawnErrorCode}`;
  const flag = /unknown option '?"?(--?[\w-]+)/i.exec(stderr);
  if (flag) return `UNKNOWN_FLAG ${flag[1]}`;
  if (/log ?in|auth|api key|credential|unauthorized/i.test(stderr)) return "AUTH";
  if (/ENOTFOUND|ECONN|ETIMEDOUT|certificate|proxy|network/i.test(stderr)) return "NETWORK";
  return "PROCESS_FAILED";
}

/** Phân loại lỗi `gh` thành mã ngắn. Thông báo gốc có thể chứa owner/hostname → không bao giờ in ra (trừ --raw). */
export function classifyGhError(text = "") {
  if (/argument '?query'? on Field '?items'?|doesn't accept argument '?query'?|Unknown argument "?query"?/i.test(text)) return "ARG_QUERY_UNSUPPORTED";
  if (/projectV2/i.test(text) && /doesn't exist|undefined field/i.test(text)) return "PROJECTS_V2_UNSUPPORTED";
  if (/INSUFFICIENT_SCOPES|read:project|required scopes/i.test(text)) return "SCOPE_MISSING";
  if (/Could not resolve to/i.test(text)) return "NOT_FOUND";
  if (/HTTP 401|Bad credentials|gh auth login|not logged/i.test(text)) return "AUTH";
  if (/rate limit/i.test(text)) return "RATE_LIMIT";
  if (/ENOTFOUND|connect|timeout|certificate|x509|proxy/i.test(text)) return "NETWORK";
  return "OTHER";
}

/** Kiểm checklist filter `updated:` của Projects v2. */
export function evaluateCounts({ base, gt, lt, eq, future }) {
  return {
    partition: gt + lt + eq === base,
    futureZero: future === 0,
    // Server bỏ qua filter: mọi query trả về đúng tổng.
    ignored: base > 0 && gt === base && lt === base,
  };
}

/**
 * So các item server trả cho `updated:>D` với mốc thời gian thật để biết filter dựa trên
 * updatedAt của project item hay của Issue (bẫy đã biết: app theo dõi Issue.updatedAt).
 */
export function compareNodes(nodes, boundaryIso) {
  const b = Date.parse(boundaryIso);
  let itemAfter = 0, issues = 0, issueAfter = 0;
  for (const n of nodes) {
    if (Date.parse(n.updatedAt) >= b) itemAfter++;
    if (n.content && n.content.__typename === "Issue") {
      issues++;
      if (Date.parse(n.content.updatedAt) >= b) issueAfter++;
    }
  }
  return { n: nodes.length, itemAfter, issues, issueAfter };
}

export function hasProjectScope(authStatusText) {
  return /'?(read:project|project)'?/.test(/Token scopes:(.*)/i.exec(authStatusText)?.[1] ?? "");
}

export function isoDay(d) {
  return d.toISOString().slice(0, 10);
}

export function isoSecond(d) {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Chọn claude từ output `where claude` (Windows). Node không spawn được .cmd/.ps1/shim không đuôi khi không có shell:
 * ưu tiên .exe; nếu chỉ có bản npm (.cmd) thì dùng node + cli.js.
 */
export function chooseClaude(whereLines, win = true) {
  const lines = whereLines.map((l) => l.trim()).filter(Boolean);
  if (!win) return lines[0] ? { kind: "exe", path: lines[0] } : undefined;
  const exe = lines.find((l) => /\.exe$/i.test(l));
  if (exe) return { kind: "exe", path: exe };
  const cmd = lines.find((l) => /\.cmd$/i.test(l));
  if (cmd) return { kind: "npm", path: cmd };
  return lines[0] ? { kind: "other", path: lines[0] } : undefined;
}

/**
 * So kết quả filter `updated:>D` với toàn bộ item. `safeMarkIso` cách D đủ xa (≥ 1 ngày) để lệch múi giờ của server
 * không ảnh hưởng: Issue cập nhật sau mốc này mà filter không trả = filter bỏ sót thật.
 */
export function analyzeFilter(allNodes, returnedIds, safeMarkIso) {
  const mark = Date.parse(safeMarkIso);
  const returned = new Set(returnedIds);
  let issuesAfter = 0, missed = 0, missedItemStale = 0;
  for (const n of allNodes) {
    if (!n.content || n.content.__typename !== "Issue") continue;
    if (Date.parse(n.content.updatedAt) < mark) continue;
    issuesAfter++;
    if (!returned.has(n.id)) {
      missed++;
      if (Date.parse(n.updatedAt) < mark) missedItemStale++;
    }
  }
  return { issuesAfter, missed, missedItemStale };
}

/** Item có `updatedAt` > iso (đếm phía client, làm chuẩn để so với server). */
export function countAfter(nodes, iso) {
  const t = Date.parse(iso);
  return nodes.filter((n) => Date.parse(n.updatedAt) > t).length;
}

/** Mốc thời gian để thử độ chi tiết giờ/phút: ngay trước item mới thứ k, lấy từ dữ liệu thật. */
export function pickTimeProbe(nodes, k = 5) {
  const times = nodes.map((n) => Date.parse(n.updatedAt)).filter(Number.isFinite).sort((a, b) => b - a);
  if (times.length === 0) return undefined;
  const t = times[Math.min(k, times.length) - 1] - 1000;
  return isoSecond(new Date(t));
}

/** Giải nghĩa LastTaskResult của Task Scheduler (chỉ mã, không có dữ liệu máy). */
export function describeTaskResult(code) {
  const n = String(code ?? "").trim() === "" ? NaN : Number(code);
  if (!Number.isFinite(n)) return "không đọc được";
  const known = {
    0: "đã chạy xong",
    1: "process thoát mã 1 (có FAIL hoặc crash)",
    0x41301: "vẫn đang chạy (quá hạn chờ)",
    0x41303: "chưa chạy lần nào (task không được khởi động)",
    0x41306: "bị dừng giữa chừng",
    0x8007010b: "thư mục làm việc không hợp lệ",
    0x80070002: "không tìm thấy file chạy (node.exe/script)",
    0x80070005: "bị từ chối quyền (Access denied)",
    0x80070569: "user không có quyền logon cho task (GPO)",
  };
  const hex = "0x" + (n >>> 0).toString(16).toUpperCase();
  return `${hex}: ${known[n >>> 0] ?? known[n] ?? "mã lạ"}`;
}

/**
 * Tổng thời gian chờ task con: phần Claude (--version 60s + claude -p timeoutSeconds) nếu chạy, phần `ai-check` (072: tối đa
 * 60s) nếu chạy, + 120s khởi động/toast. Mặc định (không truyền `parts`) như trước 072: chỉ phần Claude.
 */
export function schedulerDeadlineMs(timeoutSeconds, parts = { claude: true, ai: false }) {
  const t = Number.isFinite(timeoutSeconds) && timeoutSeconds > 0 ? timeoutSeconds : 300;
  return ((parts.claude ? 60 + t : 0) + (parts.ai ? AI_CHECK_TIMEOUT_MS / 1000 : 0) + 120) * 1000;
}

/**
 * Tham số của `node <index.mjs>` trong task tạm (`--scheduler`): lượt `--only-claude` ghi từng dòng vào `out`; truyền tiếp
 * `--skip-claude`/`--skip-ai` (072, D-6) để `--scheduler --skip-claude` chỉ kiểm LiteLLM trong task (không tốn quota Claude).
 */
export function schedulerArgLine({ script, out, claude, config, toast = false, skipClaude = false, skipAi = false }) {
  return (
    `"${script}" --only-claude --out "${out}"` +
    (claude ? ` --claude "${claude}"` : "") +
    ` --config "${config}"` +
    (toast ? " --toast" : "") +
    (skipClaude ? " --skip-claude" : "") +
    (skipAi ? " --skip-ai" : "")
  );
}

// ---------- 072: mục ai-check (gọi thử LiteLLM bằng credential đã lưu, qua lệnh tsx của app) ----------
/** Hạn chờ lệnh con `ai-check` (lệnh tự có timeout 15s cho `GET /v1/models`). */
export const AI_CHECK_TIMEOUT_MS = 60_000;

/** Chỗ tìm `tsx` của repo (đã `pnpm install`): gói của app trước, gốc repo sau. `join` truyền vào để test được cả hai nền tảng. */
export function tsxCandidates(repo, join) {
  return [join(repo, "apps", "app", "node_modules", "tsx"), join(repo, "node_modules", "tsx")];
}

/** `tsx` đầu tiên có mặt, hoặc undefined (→ `ai-check SKIP needs_pnpm_install`). */
export function findTsx(repo, exists, join) {
  return tsxCandidates(repo, join).find((p) => exists(p));
}

/** Lệnh con: `node --disable-warning=ExperimentalWarning --import tsx <repo>/apps/app/src/cli/ai-check/main.ts`, cwd `apps/app` (như launcher). */
export function aiCheckCommand(execPath, repo, join) {
  return {
    cmd: execPath,
    args: ["--disable-warning=ExperimentalWarning", "--import", "tsx", join(repo, "apps", "app", "src", "cli", "ai-check", "main.ts")],
    cwd: join(repo, "apps", "app"),
  };
}

/**
 * Đọc stdout của `ai-check` thành dòng cho `say` (khoá `ai-check`): mức = chữ thứ hai (OK/WARN/SKIP/FAIL), dòng `hint` → INFO
 * (giữ chữ `hint` ở đầu chi tiết). Chỉ nhận dòng bắt đầu bằng `ai-check ` (đã an toàn: chỉ mã). Không có dòng trạng thái nào →
 * một dòng FAIL `no_output exit=<mã>`.
 */
export function aiCheckSayLines(stdout, exitCode) {
  const out = [];
  for (const l of String(stdout ?? "").split(/\r?\n/)) {
    const m = /^ai-check (OK|WARN|SKIP|FAIL|hint)(?: (.*))?$/.exec(l.trim());
    if (!m) continue;
    if (m[1] === "hint") out.push({ level: "INFO", detail: `hint ${m[2] ?? ""}`.trimEnd() });
    else out.push({ level: m[1], detail: m[2] ?? "" });
  }
  if (!out.some((x) => x.level !== "INFO")) out.unshift({ level: "FAIL", detail: `no_output exit=${exitCode ?? "none"}` });
  return out;
}

/** Lỗi spawn/quá hạn của lệnh con thành mã ngắn (không message: có thể chứa đường dẫn). */
export function aiCheckSpawnFailure(error) {
  const code = error?.code;
  return `spawn:${code === "ETIMEDOUT" ? "timeout" : typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? code : "error"}`;
}

export const SCHED_DONE = "done             INFO  hết lượt chạy";

// ---------- 004: kiểm WAL trên file trong dataDir ----------
/** Phản chiếu resolveDataDir (apps/app/src/shared/infrastructure/data-dir.ts), thêm `source` để in mà không lộ đường dẫn. */
export function diagnoseDataDir(env, platform, homedir) {
  const isAbs = (p) => (platform === "win32" ? /^([A-Za-z]:[\\/]|[\\/]{2})/.test(p) : p.startsWith("/"));
  const join = (base, ...parts) => [base.replace(/[\\/]+$/, ""), ...parts].join(platform === "win32" ? "\\" : "/");
  const name = "gh-issue-translator";
  if (env.APP_DATA_DIR) {
    if (!isAbs(env.APP_DATA_DIR)) return { error: "APP_DATA_DIR không phải đường dẫn tuyệt đối", source: "APP_DATA_DIR" };
    return { dir: env.APP_DATA_DIR, source: "APP_DATA_DIR" };
  }
  if (platform === "win32") {
    if (env.LOCALAPPDATA && isAbs(env.LOCALAPPDATA)) return { dir: join(env.LOCALAPPDATA, name), source: "LOCALAPPDATA" };
    return { dir: join(homedir, "AppData", "Local", name), source: "fallback" };
  }
  if (env.XDG_DATA_HOME && isAbs(env.XDG_DATA_HOME)) return { dir: join(env.XDG_DATA_HOME, name), source: "XDG_DATA_HOME" };
  return { dir: join(homedir, ".local", "share", name), source: "fallback" };
}

// ---------- 181: máy chủ GitHub ----------
/**
 * Cùng quy tắc với app (`resolveGhHost`, `readConfigGhHost`): biến `GH_HOST` thắng khoá `ghHost` của `<dataDir>/config.json`.
 * Trả `{ host, source }`, hoặc `{ error: "absent" | "invalid" }`. `readFile` đọc UTF-8 và ném khi không đọc được.
 */
export function resolveDiagnoseGhHost(env, platform, homedir, readFile) {
  if (env.GH_HOST?.trim()) return { host: env.GH_HOST, source: "env" };
  const loc = diagnoseDataDir(env, platform, homedir);
  if (loc.error) return { error: "absent" };
  let raw;
  try {
    raw = JSON.parse(readFile(`${loc.dir.replace(/[\\/]+$/, "")}/config.json`).replace(/^\uFEFF/, ""));
  } catch {
    return { error: "absent" };
  }
  if (typeof raw !== "object" || raw === null || !("ghHost" in raw)) return { error: "absent" };
  const host = typeof raw.ghHost === "string" ? raw.ghHost.trim() : "";
  return /^[A-Za-z0-9][A-Za-z0-9._-]*(:\d{1,5})?$/.test(host) ? { host, source: "config" } : { error: "invalid" };
}

const SQLITE_NAMES = {
  1: "ERROR", 2: "INTERNAL", 3: "PERM", 4: "ABORT", 5: "BUSY", 6: "LOCKED", 7: "NOMEM", 8: "READONLY", 9: "INTERRUPT",
  10: "IOERR", 11: "CORRUPT", 12: "NOTFOUND", 13: "FULL", 14: "CANTOPEN", 15: "PROTOCOL", 16: "EMPTY", 17: "SCHEMA",
  18: "TOOBIG", 19: "CONSTRAINT", 20: "MISMATCH", 21: "MISUSE", 22: "NOLFS", 23: "AUTH", 24: "FORMAT", 25: "RANGE", 26: "NOTADB",
};

/** Mã lỗi an toàn để in (EPERM, SQLITE_CANTOPEN…); không bao giờ in message vì có thể chứa đường dẫn. */
export function fsErrorCode(e) {
  if (typeof e?.errcode === "number") {
    const primary = e.errcode & 0xff;
    return `SQLITE_${SQLITE_NAMES[primary] ?? primary}`;
  }
  if (typeof e?.code === "string" && e.code !== "ERR_SQLITE_ERROR") return e.code;
  return e?.name ?? "lỗi lạ";
}

/** Dòng kết quả cho từng bước thất bại: FAIL (hoặc WARN với bước dọn dẹp) kèm tên bước và mã lỗi. */
export function describeStepFailure(step, e) {
  const level = step === "dọn file tạm" ? "WARN" : "FAIL";
  return { level, detail: `bước "${step}": ${fsErrorCode(e)}` };
}

/** Trạng thái LOCALAPPDATA cho dòng [sched] (không in giá trị). */
export function localAppDataState(env) {
  return env.LOCALAPPDATA ? "set" : "unset";
}

// ---------- 005a: đo cho GhCliGateway (item scan, gql stdin, comments, gql partial) ----------
/** Chia mảng thành lô tối đa `size` phần tử. */
export function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Tóm tắt kết quả quét item (`content{__typename ... on Issue{id updatedAt}}`): chỉ số đếm, không dữ liệu.
 * `state` của Issue (CLOSED) và `status` (alias của fieldValueByName: `{optionId}`) là tuỳ chọn; không in giá trị.
 * `ids` = nodeId của Issue (mỗi id một lần) để dùng cho dòng `comments`/`gql partial`.
 */
export function summarizeItemScan(nodes, pages) {
  const ids = [];
  const seen = new Set();
  let issues = 0, pullRequest = 0, draftIssue = 0, inaccessible = 0, closed = 0, statusSet = 0;
  const options = new Set();
  for (const n of nodes) {
    const opt = n?.status?.optionId;
    if (typeof opt === "string") {
      statusSet++;
      options.add(opt);
    }
    const t = n?.content?.__typename;
    if (!n?.content) inaccessible++;
    else if (t === "Issue") {
      if (typeof n.content.id === "string" && !seen.has(n.content.id)) {
        seen.add(n.content.id);
        ids.push(n.content.id);
        issues++;
        if (n.content.state === "CLOSED") closed++;
      }
    } else if (t === "PullRequest") pullRequest++;
    else if (t === "DraftIssue") draftIssue++;
  }
  return { pages, items: nodes.length, issues, pullRequest, draftIssue, inaccessible, closed, statusSet, statusOptions: options.size, ids };
}

/**
 * Tóm tắt `nodes(ids:)` với `comments(last:1){totalCount nodes{createdAt updatedAt}}` cho từng Issue.
 * newerComment: comment cuối có createdAt > Issue.updatedAt (comment mới KHÔNG đẩy Issue.updatedAt).
 * editedComment: comment cuối có updatedAt > Issue.updatedAt (chỉ nhìn được comment cuối).
 * Phần tử null/không phải Issue (thiếu updatedAt) bị bỏ qua.
 */
export function summarizeComments(issues) {
  let counted = 0, withComments = 0, maxComments = 0, over100 = 0, newerComment = 0, editedComment = 0;
  for (const i of issues) {
    if (!i || typeof i.updatedAt !== "string") continue;
    counted++;
    const total = Number.isInteger(i.comments?.totalCount) ? i.comments.totalCount : 0;
    if (total > 0) withComments++;
    if (total > maxComments) maxComments = total;
    if (total > 100) over100++;
    const last = i.comments?.nodes?.at(-1);
    if (last) {
      const issueAt = Date.parse(i.updatedAt);
      if (Date.parse(last.createdAt) > issueAt) newerComment++;
      if (Date.parse(last.updatedAt) > issueAt) editedComment++;
    }
  }
  return { issues: counted, withComments, maxComments, over100, newerComment, editedComment };
}

/** Đổi ký tự cuối của nodeId thành ký tự khác (cùng độ dài, cú pháp hợp lệ) để thử id không còn tồn tại. */
export function mutateNodeId(id) {
  const last = id.at(-1);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const next = alphabet[(alphabet.indexOf(last) + 1 + alphabet.length) % alphabet.length] ?? "A";
  return id.slice(0, -1) + (next === last ? "A" : next);
}

/** Phân loại kết quả `nodes(ids:[thật, giả])`: exit, stdout có phải JSON có `data` không, số node không null. */
export function classifyPartial({ code, stdout }) {
  let json;
  try {
    json = JSON.parse(stdout ?? "");
  } catch {
    json = undefined;
  }
  const nodes = json?.data?.nodes;
  const hasData = json !== null && typeof json === "object" && json.data !== null && typeof json.data === "object";
  return {
    exit: code,
    stdoutJson: hasData,
    data: Array.isArray(nodes) ? nodes.filter((n) => n !== null && n !== undefined).length : 0,
    hasErrors: Array.isArray(json?.errors) && json.errors.length > 0,
  };
}

/** `statusField=` của dòng item scan: `field` = kết quả `projectV2.field(name:)` (null = không có field), unsupported = query bị từ chối. */
export function statusFieldState({ unsupported = false, field } = {}) {
  if (unsupported) return "unsupported";
  return field ? "found" : "missing";
}
