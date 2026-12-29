import { ReviewSession } from "../../contexts/coaching/application/review-session.ts";
import { CRITIQUE_ROOM } from "../../contexts/coaching/domain/coach-prompts.ts";
import { droppedText, findingPage } from "../../contexts/coaching/domain/finding-page.ts";
import { PrepareDossiers, type PreparedDossiers } from "../../contexts/session-reading/application/prepare-dossiers.ts";
import { ReadSessionSource } from "../../contexts/session-reading/application/read-session-source.ts";
import type { SessionSource } from "../../contexts/session-reading/domain/session-source.ts";
import { duration } from "../../shared/dossier/duration.ts";
import type { ReviewCandidate } from "../../shared/timeline/session-timeline.ts";
import type { DistroStatus } from "../../shared/ports/distro-status.port.ts";
import type { SessionFiles } from "../../shared/ports/session-files.port.ts";
import { decodeSetting, hookSettingHelp, type HookSetting } from "../session-scan/hook-setting.ts";
import type { Sink } from "../session-scan/run-session-scan.ts";
import { findSetup } from "./find-setup.ts";
import { USAGE, parseSessionReviewArgv, type SessionReviewArgs } from "./review-input.ts";
import { BROKEN_STATE_FILE, SESSIONS_FILE, STATE_FILE, digest, findingsFile, kept, previewFile, readRecord, readState, recordFile, recordText, reviewed, sentText, stateText, type ReviewState, type SendEntry } from "./review-record.ts";
import type { ReviewRecipient, SessionReviewRuntime } from "./review-runtime.ts";
import { COMMAND, REFUSED, aiFailureText, aiProblemText, changedText, openCommand, recipientText, setupProblemText, sourceProblemText } from "./review-text.ts";
import { codeOf, localTime, projectName, sessionsPage, type ListedSource } from "./sessions-file.ts";
import { SETUP_FILE, mergeSetup, parseSetup, renderSetup, type ReviewSetup } from "./setup-file.ts";

/** Phần của `CoachFolder` mà lệnh dùng; test cài trong bộ nhớ. */
export interface ReviewFolder {
  write(name: string, content: string): Promise<void>;
  read(name: string): Promise<Uint8Array | null>;
  names(): Promise<readonly string[]>;
  clear(keeps: (name: string) => boolean): Promise<number>;
}

/**
 * Lệnh `session-review` (203): AI của app soi một session. Hai bước: dựng hồ sơ đã che, ghi ra file rồi **dừng**; admin đọc rồi mới cho gửi đúng file
 * đó. Thuần theo deps để test. Màn hình không có tên dự án, đường dẫn, id đầy đủ hay lời user.
 * Exit: 0 xong, 1 chưa làm được, 2 sai cách dùng hoặc file cài đặt sai, 3 cần admin quyết (AI đã đổi), 130 Ctrl+C.
 */
export interface RunSessionReviewOptions {
  readonly argv: readonly string[];
  /** `process.platform`. */
  readonly platform: string;
  readonly home: string;
  readonly configDir: string | null;
  readonly stdout: Sink;
  readonly stderr: Sink;
  readonly files: SessionFiles;
  readonly distros: DistroStatus;
  readonly folder: ReviewFolder;
  readonly hookSetting: () => Promise<HookSetting>;
  readonly runtime: SessionReviewRuntime;
  readonly now: () => number;
  readonly today: () => number;
  readonly signal: AbortSignal;
}

const DAY_MS = 86_400_000;
const PROGRESS_EVERY_MS = 5_000;
const ENVIRONMENT: Readonly<Record<SessionSource["environment"], string>> = { windows: "Windows", wsl: "WSL", mac: "Mac", linux: "Linux" };
/** Không có khoảng chờ nào nổi lên thì session có từ ngần này câu sửa hay dặn mới đáng để tool tự chọn. */
const ENOUGH_CORRECTIONS = 3;

type Of<K extends SessionReviewArgs["kind"]> = Extract<SessionReviewArgs, { kind: K }>;

export async function runSessionReview(o: RunSessionReviewOptions): Promise<number> {
  const args = parseSessionReviewArgv(o.argv);
  switch (args.kind) {
    case "help":
      o.stdout.write(USAGE);
      return 0;
    case "usage":
      o.stderr.write(USAGE);
      return 2;
    case "delete":
      say(o, `Đã xoá ${await o.folder.clear(kept)} file. Giữ lại file cài đặt và sổ ghi các lần gửi.`);
      return 0;
    case "setup":
      return writeSetup(o, args.days);
    case "send":
      return send(o, args);
    case "prepare":
      return prepare(o, args);
  }
}

const say = (o: RunSessionReviewOptions, ...lines: readonly string[]): void => o.stdout.write(`${lines.join("\n")}\n`);

async function writeSetup(o: RunSessionReviewOptions, days: number): Promise<number> {
  const bytes = await o.folder.read(SETUP_FILE);
  // File đang có lỗi thì không ghi đè: phần viết sai có thể là thứ admin vừa gõ.
  if (bytes !== null && (await loadSetup(o, bytes)) === null) return 2;
  say(o, "Đang tìm thư mục session trên máy này…");
  const found = await findSetup(o.files, o.distros, { platform: o.platform, home: o.home, configDir: o.configDir, sinceMs: o.today() - days * DAY_MS, signal: o.signal, now: o.now });
  if (o.signal.aborted) return stopped(o);
  await o.folder.write(SETUP_FILE, `\uFEFF${renderSetup(mergeSetup(bytes === null ? null : decodeSetting(bytes), found.content)).replaceAll("\n", o.platform === "win32" ? "\r\n" : "\n")}`);
  const { sources, projects, stopped: off, failed } = found.counts;
  say(
    o,
    `Thấy ${sources} nguồn, ${projects} dự án có session trong ${days} ngày.${off === 0 ? "" : ` ${off} distro WSL đang tắt nên chưa xem: mở nó rồi chạy ${COMMAND} --setup.`}${failed === 0 ? "" : ` ${failed} nguồn mở không được.`}`,
    "",
    `1. Mở file cài đặt:  ${openCommand(SETUP_FILE, o.platform)}`,
    "   Mục 2: đổi [ ] thành [x] ở 1 hoặc 2 dự án cho AI đọc. Mục 3: gõ tên khách hàng, tên người cần che. Lưu lại.",
    `2. Chạy lại:  ${COMMAND}`,
  );
  return 0;
}

/** `null`: đã in lỗi. */
async function loadSetup(o: RunSessionReviewOptions, bytes: Uint8Array): Promise<ReviewSetup | null> {
  let text: string;
  try {
    text = decodeSetting(bytes);
  } catch {
    o.stderr.write(`${SETUP_FILE} không phải UTF-8. Mở bằng Notepad, chọn Save as, Encoding là UTF-8.\n`);
    return null;
  }
  const r = parseSetup(text, o.platform);
  if (r.ok) return r.setup;
  o.stderr.write(`${r.problems.slice(0, 10).map((p) => setupProblemText(p, o.platform)).join("\n")}\nSửa rồi lưu:  ${openCommand(SETUP_FILE, o.platform)}\n`);
  return null;
}

async function loadState(o: RunSessionReviewOptions): Promise<ReviewState | null> {
  return readState(await o.folder.read(STATE_FILE));
}

async function prepare(o: RunSessionReviewOptions, args: Of<"prepare">): Promise<number> {
  const bytes = await o.folder.read(SETUP_FILE);
  if (bytes === null) return writeSetup(o, args.days);
  const setup = await loadSetup(o, bytes);
  if (setup === null) return 2;
  if (setup.sources.length === 0 || setup.allowed.length === 0) {
    say(o, setup.sources.length === 0 ? "File cài đặt chưa chọn nguồn session nào (mục 1)." : "Chưa chọn dự án nào cho AI đọc (mục 2), nên chưa đọc gì.", `Đổi [ ] thành [x] rồi lưu:  ${openCommand(SETUP_FILE, o.platform)}`, `Rồi chạy lại:  ${COMMAND}`);
    return 1;
  }
  const hooks = await o.hookSetting();
  if (hooks.status === "invalid") {
    o.stderr.write(hookSettingHelp(hooks.reason));
    return 2;
  }
  // Hỏi AI trước khi đọc: đọc xong vài phút mới biết app chưa cấu hình AI thì phí công.
  const ai = await o.runtime.recipient(args.dataDir);
  if (!ai.ok) {
    say(o, aiProblemText(ai.reason));
    return 1;
  }
  say(o, setup.terms.length === 0 ? "Lưu ý: mục 3 của file cài đặt chưa có từ nào phải che. Tên khách hàng gõ chữ thường thì máy không tự nhận ra." : `Đã nạp ${setup.terms.length} từ phải che từ mục 3.`);

  const deadline = o.now() + args.maxMinutes * 60_000;
  const preparer = new PrepareDossiers(new ReadSessionSource(o.files, o.now));
  const read: ListedSource[] = [];
  for (const [i, source] of setup.sources.entries()) {
    const name = `Nguồn ${i + 1} (${ENVIRONMENT[source.environment]})`;
    if (source.distro !== null && (await o.distros.stateOf(source.distro)) === "stopped") {
      say(o, `${name}: distro đang tắt nên bỏ qua. Mở nó rồi chạy lại nếu cần.`);
      continue;
    }
    let printedAt = o.now();
    const prepared = await preparer.run(source, {
      sinceMs: o.today() - args.days * DAY_MS,
      deadline,
      signal: o.signal,
      today: o.today(),
      hookRules: hooks.status === "ok" ? hooks.rules : [],
      allowedProjects: setup.allowed,
      deniedProjects: setup.denied,
      privateTerms: setup.terms,
      onProgress: (done, total) => {
        if (o.now() - printedAt < PROGRESS_EVERY_MS) return;
        printedAt = o.now();
        o.stderr.write(`${name}: đã đọc ${done}/${total} file\n`);
      },
    });
    if (o.signal.aborted) return stopped(o);
    const problem = sourceProblemText(prepared.built.source.status);
    if (problem !== null) say(o, `${name}: ${problem}`);
    if (prepared.sessions.length > 0) say(o, accessText(name, prepared));
    read.push({ name, prepared });
  }

  const wrong = setup.allowedLines.filter((_, i) => read.length > 0 && read.every((s) => s.prepared.access.unmatched.includes(i)));
  if (wrong.length > 0) say(o, `Dự án ở dòng ${wrong.join(", ")} của file cài đặt không khớp session nào. Kiểm lại đường dẫn.`);
  const state = await loadState(o);
  const done = state === null ? new Set<string>() : reviewed(state);
  await o.folder.write(SESSIONS_FILE, sessionsPage(read, done));

  const chosen = args.session === null ? pick(read, done) : find(read, args.session);
  if (typeof chosen === "string") {
    say(o, chosen, `Danh sách session trên máy bạn:  ${openCommand(SESSIONS_FILE, o.platform)}`);
    return 1;
  }
  const built = chosen.prepared.dossierOf(chosen.session);
  if (!built.ok) {
    say(o, `Session này không soi được: ${REFUSED[built.reason]}.`, `Xem đường dẫn nào làm nó bị loại:  ${openCommand(SESSIONS_FILE, o.platform)}`);
    return 1;
  }
  const code = codeOf(chosen.session);
  const { timeline, folder } = chosen.prepared.sessions.find((s) => s.timeline.session === chosen.session) as PreparedDossiers["sessions"][number];
  const trimmed = await wasTrimmed(o, code);
  await o.folder.write(recordFile(code), recordText({ session: chosen.session, project: projectName(folder), startedAt: localTime(timeline.startedAt), recipient: ai.recipient.mark, parts: ai.recipient.parts, text: built.text, dossier: built.dossier, facts: built.facts, aliases: [...built.aliases] }));
  await o.folder.write(previewFile(code), forNotepad(built.text, o.platform));

  say(
    o,
    "",
    `Chọn session ${code}, ${duration(built.dossier.ms)}: ${chosen.why}.`,
    `Đã ghi nội dung sắp gửi, ${built.text.length} ký tự. CHƯA GỬI GÌ.`,
    ...(trimmed ? ["Bản trước bạn đã xoá bớt chữ. Bản này dựng lại từ đầu nên các chữ đó CÓ LẠI: đọc và xoá lại, hoặc khai chúng ở mục 3."] : []),
    `Nơi sẽ nhận: ${recipientText(ai.recipient)}.`,
    ...(tooLong(built.text, ai.recipient) ? [`Hồ sơ dài hơn mức AI của app nhận (${ai.recipient.maxChars} ký tự): đặt maxInputChars trong config\\claude-cli.local.json từ 30000 trở lên trước khi gửi.`] : []),
    ...(needsConsent(state, ai.recipient) ? [`AI của app đã đổi so với lần gửi trước. Lúc gửi, lệnh sẽ hỏi lại bạn một lần.`] : []),
    "",
    `1. Đọc:  ${openCommand(previewFile(code), o.platform)}`,
    `2. Ổn thì gửi:  ${COMMAND} --send ${code}`,
    "",
    "Thấy chữ không nên gửi: xoá chữ đó ngay trong file rồi lưu, hoặc thêm nó vào mục 3 của file cài đặt rồi chạy lại từ đầu.",
    `Muốn session khác:  ${openCommand(SESSIONS_FILE, o.platform)}  rồi  ${COMMAND} --session <mã>`,
  );
  return 0;
}

const forNotepad = (text: string, platform: string): string => (platform === "win32" ? `\uFEFF${text.replaceAll("\n", "\r\n")}` : text);
/** Tính cả lượt hai, để không gửi lượt một rồi mới biết lượt hai không vừa. */
const tooLong = (text: string, r: ReviewRecipient): boolean => r.maxChars !== null && text.length + CRITIQUE_ROOM > r.maxChars;
/** Sổ ghi hỏng thì không biết đã đồng ý nơi nào: hỏi lại. */
const needsConsent = (state: ReviewState | null, r: ReviewRecipient): boolean => state === null || (state.recipient !== null && state.recipient !== r.mark);

/** Bản đang có trên đĩa đã bị admin xoá bớt chữ. */
async function wasTrimmed(o: RunSessionReviewOptions, code: string): Promise<boolean> {
  const [record, preview] = [await o.folder.read(recordFile(code)), await o.folder.read(previewFile(code))];
  const old = record === null ? null : readRecord(record);
  if (old === null || preview === null) return false;
  const sent = sentText(preview, old.text);
  return !sent.ok || sent.removed > 0;
}

function accessText(name: string, p: PreparedDossiers): string {
  const refused = Object.entries(p.access.refused).sort((a, b) => b[1] - a[1]);
  const why = refused.map(([reason, n]) => `${n} ${REFUSED[reason as keyof typeof REFUSED]}`).join("; ");
  return `${name}: ${p.sessions.length} session, soi được ${p.access.allowed}.${why === "" ? "" : ` Không soi được: ${why}.`}`;
}

interface Chosen {
  readonly prepared: PreparedDossiers;
  readonly session: string;
  readonly why: string;
}

/** Chỉ nói thứ đã đo được là gì; số phút của vòng đỏ có cả lúc chờ user nên không nói. */
function reasonText(c: ReviewCandidate): string {
  const waits = c.reasons.filter((r) => r.code === "command_wait" || r.code === "agent_wait").sort((a, b) => b.ms - a.ms)[0];
  if (waits !== undefined) return `có ${waits.code === "command_wait" ? "một lệnh" : "lúc chờ agent"} mất tổng ${duration(waits.ms)}`;
  const loop = c.reasons.find((r) => r.code === "red_loop");
  return loop !== undefined ? `có một lệnh kiểm đỏ ${loop.count ?? "nhiều"} lần liền` : "việc này tới lúc tạo PR lâu hơn thường lệ";
}

/** Tự chọn: nhiều phút đọng nhất và chưa soi. Không có thì session user phải sửa hay nhắc nhiều nhất. Không có nữa thì nói thẳng, không gọi AI. */
function pick(read: readonly ListedSource[], done: ReadonlySet<string>): Chosen | string {
  const waits = read.flatMap(({ prepared }) => prepared.candidates.filter((c) => !done.has(c.session) && !c.mostlyUnknown).map((c) => ({ prepared, c }))).sort((a, b) => b.c.ms - a.c.ms);
  const first = waits[0];
  if (first !== undefined) return { prepared: first.prepared, session: first.c.session, why: `tool chọn vì ${reasonText(first.c)}` };
  // Session đang làm dở thì chưa soi: soi xong sẽ bị coi là đã soi, phần sau không ai xem nữa.
  const words = read.flatMap(({ prepared }) => prepared.sessions.filter((s) => s.refusal === null && s.assessed && s.corrections >= ENOUGH_CORRECTIONS && !done.has(s.timeline.session)).map((s) => ({ prepared, s }))).sort((a, b) => b.s.corrections - a.s.corrections)[0];
  if (words !== undefined) return { prepared: words.prepared, session: words.s.timeline.session, why: `tool chọn vì có ${words.s.corrections} câu có vẻ bạn phải sửa hoặc dặn Claude` };
  const open = read.reduce((n, s) => n + s.prepared.access.allowed, 0);
  if (open === 0) return "Không có session nào soi được trong các dự án đã đánh dấu.";
  const unclear = read.reduce((n, s) => n + s.prepared.candidates.filter((c) => c.mostlyUnknown && !done.has(c.session)).length, 0);
  if (unclear > 0) return `Có ${unclear} session có chỗ chờ lâu, nhưng phần lớn thời gian của chúng là chưa rõ nên tool không tự chọn. Vẫn muốn soi thì tự chọn một session.`;
  return `Trong ${open} session soi được${done.size === 0 ? "" : " (trừ session đã soi)"}, không session nào có chỗ nghẽn hay lời nhắc nổi lên. Chưa cần gửi gì cho AI. Vẫn muốn soi thì tự chọn một session.`;
}

function find(read: readonly ListedSource[], code: string): Chosen | string {
  const found = read.flatMap(({ prepared }) => prepared.sessions.filter((s) => codeOf(s.timeline.session) === code).map((s) => ({ prepared, session: s.timeline.session, why: "bạn chọn" })));
  if (found.length > 1) return `Mã ${code} khớp nhiều session. Chọn session khác.`;
  return found[0] ?? `Không thấy session ${code} trong khoảng ngày đang đọc. Session cũ hơn thì thêm --days 60.`;
}

async function send(o: RunSessionReviewOptions, args: Of<"send">): Promise<number> {
  const names = await o.folder.names();
  const waiting = names.flatMap((n) => /^review-([0-9a-f]{8})\.json$/.exec(n)?.[1] ?? []);
  const state = await loadState(o);
  const finished = state === null ? new Set<string>() : new Set([...reviewed(state)].map(codeOf));
  let code = args.code;
  if (code === null) {
    const open = waiting.filter((c) => !finished.has(c));
    if (open.length !== 1) {
      say(o, open.length === 0 ? `Chưa có hồ sơ nào chờ gửi. Chạy:  ${COMMAND}` : `Có ${open.length} hồ sơ đang chờ. Ghi rõ gửi cái nào:`, ...open.map((c) => `  ${COMMAND} --send ${c}`));
      return 1;
    }
    code = open[0] as string;
  }
  const [recordBytes, previewBytes] = [await o.folder.read(recordFile(code)), await o.folder.read(previewFile(code))];
  if (recordBytes === null || previewBytes === null) {
    say(o, `Chưa có hồ sơ ${code}. Dựng trước:  ${COMMAND} --session ${code}`);
    return 1;
  }
  const record = readRecord(recordBytes);
  if (record === null) {
    say(o, `Hồ sơ ${code} do bản cũ của lệnh ghi hoặc đã hỏng. Dựng lại:  ${COMMAND} --session ${code}`);
    return 1;
  }
  const sent = sentText(previewBytes, record.text);
  if (!sent.ok) {
    say(o, "Chưa gửi gì.", SENT_PROBLEM[sent.reason], `Dựng lại bản sạch:  ${COMMAND} --session ${code}`);
    return 1;
  }
  const ai = await o.runtime.recipient(args.dataDir);
  if (!ai.ok) {
    say(o, "Chưa gửi gì.", aiProblemText(ai.reason));
    return 1;
  }
  const { recipient } = ai;
  // Hỏi lại đúng một lần khi nơi nhận đổi: so với lần đồng ý gần nhất, và với nơi đã báo lúc dựng hồ sơ này.
  const changed = needsConsent(state, recipient) || (recipient.mark !== record.recipient && state?.recipient !== recipient.mark);
  if (changed && !args.newAi) {
    const what = changedText(state?.recipient != null && state.recipient !== recipient.mark ? state.parts : record.parts, recipient.parts);
    say(o, state === null ? "Chưa gửi gì: sổ ghi các lần gửi (review-state.json) không đọc được, nên không biết bạn đã đồng ý nơi nào." : `Chưa gửi gì: AI của app đã đổi so với nơi bạn đồng ý trước đó${what === "" ? "" : `. Khác: ${what}`}.`, `Bây giờ nội dung sẽ tới: ${recipientText(recipient)}.`, `Đồng ý thì chạy:  ${COMMAND} --send ${code} --new-ai`);
    return 3;
  }
  if (tooLong(sent.text, recipient)) {
    say(o, `Chưa gửi gì: hồ sơ ${sent.text.length} ký tự, cộng phần của lượt hai thì hơn mức ${recipient.maxChars} mà AI của app nhận. Đặt maxInputChars trong config\\claude-cli.local.json từ 30000 trở lên rồi chạy lại.`);
    return 1;
  }
  if (o.signal.aborted) return stopped(o);

  // Ghi sổ trước khi gửi: không ghi được thì không gửi, để không bao giờ có lần gửi nào mà sổ không biết.
  const entry: SendEntry = { at: new Date(o.today()).toISOString(), session: record.session, project: record.project, recipient: recipient.mark, sha256: digest(sent.text), chars: sent.text.length, result: "started" };
  const before = state?.sends ?? [];
  if (state === null) {
    const broken = await o.folder.read(STATE_FILE);
    if (broken !== null) await o.folder.write(BROKEN_STATE_FILE, new TextDecoder().decode(broken));
  }
  const log = (result: string): Promise<void> => o.folder.write(STATE_FILE, stateText({ recipient: recipient.mark, parts: recipient.parts, sends: [...before, { ...entry, result }] }));
  await log("started");
  say(o, `Gửi hồ sơ ${code}, ${sent.text.length} ký tự${sent.removed === 0 ? "" : ` (bạn đã xoá ${sent.removed})`}, tới: ${recipientText(recipient)}.`);

  const r = await new ReviewSession(o.runtime.ai(args.dataDir)).run({ text: sent.text, dossier: record.dossier, facts: record.facts }, {
    recipient: recipient.mark,
    signal: o.signal,
    onStep: (step) => say(o, step === "review" ? "Lượt 1/2: AI đang tìm chỗ nghẽn. Có thể mất vài phút…" : "Lượt 2/2: AI thứ hai đang tìm cách bác các phát hiện đó…"),
  });
  const tokens = r.usage.outputTokens === null ? "" : `, ${r.usage.inputTokens === null ? "" : `đọc ${r.usage.inputTokens} token, `}viết ${r.usage.outputTokens} token`;
  if (!r.ok) {
    await log(`${r.step}_${r.reason}`);
    if (r.reason === "aborted") return stopped(o);
    say(o, `Chưa có kết quả (lượt ${r.step === "review" ? 1 : 2}, mã ${r.reason}). ${aiFailureText(r.reason)}`);
    return 1;
  }
  await o.folder.write(findingsFile(code), forNotepad(findingPage({ code, project: record.project, startedAt: record.startedAt, sentText: sent.text, dossier: record.dossier, aliases: new Map(record.aliases), findings: r.findings, dropped: r.dropped, note: r.note }), o.platform));
  await log("ok");
  say(
    o,
    "",
    r.findings.length > 0 ? `Có ${r.findings.length} phát hiện.` : r.dropped.length > 0 ? "Không có phát hiện nào đủ chắc để đưa bạn." : "AI không thấy gì đáng sửa trong session này.",
    ...(r.dropped.length === 0 ? [] : [`AI có nêu nhưng tool loại: ${droppedText(r.dropped)}.`]),
    `Gọi AI ${r.usage.calls} lần, gửi ${r.usage.chars} ký tự${tokens}.`,
    "",
    `Đọc:  ${openCommand(findingsFile(code), o.platform)}`,
    ...(r.findings.length === 0 ? [] : ["Rồi trả lời từng phát hiện: đúng, sẽ sửa / đúng, bỏ qua / đã biết / sai."]),
    `Session kế tiếp:  ${COMMAND}`,
  );
  return 0;
}

const SENT_PROBLEM = {
  encoding: "File hồ sơ không phải UTF-8. Mở bằng Notepad, chọn Save as, Encoding là UTF-8.",
  added: "File hồ sơ có chữ mới so với bản tool dựng. Chỉ được xoá bớt chữ: chữ thêm vào cũng sẽ bị gửi đi.",
  empty: "File hồ sơ trống.",
} as const;

function stopped(o: RunSessionReviewOptions): number {
  say(o, "Đã dừng.");
  return 130;
}

/** Bọc ngoài: Ctrl+C có hiệu lực ngay cả khi một thao tác file đang treo; lỗi lạ chỉ thành một mã, vì thông điệp có thể có đường dẫn. */
export async function runSessionReviewSafely(o: RunSessionReviewOptions): Promise<number> {
  const interrupted = new Promise<"interrupted">((resolve) => {
    if (o.signal.aborted) resolve("interrupted");
    o.signal.addEventListener("abort", () => setTimeout(() => resolve("interrupted"), 1_000).unref(), { once: true });
  });
  let finished = false;
  const once: Sink = { write: (c) => void (finished || o.stdout.write(c)) };
  try {
    const work = runSessionReview({ ...o, stdout: once });
    work.catch(() => {});
    const r = await Promise.race([work, interrupted]);
    if (r !== "interrupted") return r;
    finished = true;
    return stopped(o);
  } catch (e) {
    finished = true;
    const code = (e as { code?: unknown } | null)?.code;
    o.stdout.write(`Lỗi ngoài dự kiến${typeof code === "string" && /^[A-Z_]{2,30}$/.test(code) ? ` (${code})` : ""}. Không gửi thêm gì. Chạy lại; vẫn vậy thì báo lại dòng này.\n`);
    return 1;
  }
}
