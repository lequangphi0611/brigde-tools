import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { CoachAiFailure, CoachAiRequest, CoachAiResult } from "../../contexts/coaching/application/coach-ai.port.ts";
import { SessionLog, START } from "../../contexts/session-reading/domain/testing/session-log.ts";
import { FakeDistroStatus } from "../../test-harness/fake-distro-status.ts";
import { FakeSessionFiles } from "../../test-harness/fake-session-files.ts";
import { REVIEW_FILES } from "./review-record.ts";
import type { ReviewAiProblem, ReviewRecipient } from "./review-runtime.ts";
import { runSessionReviewSafely, type ReviewFolder, type RunSessionReviewOptions } from "./run-session-review.ts";

const DAY = 24 * 60;
const S = (n: number): string => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const ROOT = "/home/BIMATten/.claude/projects";
const APP = "/home/BIMATten/BIMATduan";
/** Toàn từ thường: không khai thì máy không tự che được, nên test này chứng minh được là từ đã khai có tác dụng. */
const TERM = "hoa mai";
const PARTS = { way: "w1", address: "a1", model: "m1", account: "t1" };

class MemoryFolder implements ReviewFolder {
  readonly files = new Map<string, string>();
  readonly log: string[] = [];
  /** Tên file không ghi được. */
  broken: string | null = null;
  async write(name: string, content: string): Promise<void> {
    if (!REVIEW_FILES.test(name)) throw new Error(`tên lạ ${name}`);
    if (name === this.broken) throw Object.assign(new Error("EACCES BIMAT"), { code: "EACCES" });
    this.log.push(name);
    this.files.set(name, content);
  }
  async read(name: string): Promise<Uint8Array | null> {
    const t = this.files.get(name);
    return t === undefined ? null : new TextEncoder().encode(t);
  }
  async names(): Promise<readonly string[]> {
    return [...this.files.keys()].sort();
  }
  async clear(keeps: (name: string) => boolean): Promise<number> {
    const gone = [...this.files.keys()].filter((n) => !keeps(n));
    for (const n of gone) this.files.delete(n);
    return gone.length;
  }
  get(name: string): string {
    const t = this.files.get(name);
    if (t === undefined) throw new Error(`không có ${name}`);
    return t;
  }
}

/** Session chờ `pnpm test` lâu và đỏ nhiều; càng nhiều phút càng đáng soi. */
const slow = (n: number, minutes: number, o: { cwd?: string; words?: string } = {}): SessionLog => {
  const l = new SessionLog(S(n), n * DAY, { cwd: o.cwd ?? APP }).user(o.words ?? "thêm màn danh sách đơn hàng").claude(3);
  for (let i = 0; i < 3; i++) l.edit(`${APP}/a.ts`).claude(1).red("pnpm test", minutes);
  return l.edit(`${APP}/a.ts`).claude(1).bash("pnpm test", minutes).claude(4);
};

const FINDING = { kind: "bottleneck", title: "Chạy cả bộ test sau mỗi lần sửa", why: "Có vẻ Claude chưa biết cách chạy riêng.", otherwise: "", evidence: [] as string[], fix: { place: "command", text: "Khi đang sửa chỉ chạy `pnpm test <file>`." } };

class Machine {
  readonly files = new FakeSessionFiles();
  readonly distros = new FakeDistroStatus();
  readonly folder = new MemoryFolder();
  readonly asked: CoachAiRequest[] = [];
  readonly recipients: string[] = [];
  recipient: ReviewRecipient = { mark: "aaaa1111", provider: "claude-cli", gateway: false, parts: PARTS, maxChars: 30_000 };
  problem: ReviewAiProblem | null = null;
  /** Thứ đã nằm trên đĩa lúc AI được gọi. */
  stateWhenAsked: string | undefined;
  answer: (r: CoachAiRequest) => CoachAiResult = (r) => {
    const evidence = [...r.content.matchAll(/^(d\d+) \| .*chờ lệnh pnpm test.*$/gm)].map((m) => m[1] as string);
    return { ok: true, output: !r.content.includes("## Phát hiện cần kiểm") ? { findings: [{ ...FINDING, evidence }], note: "" } : { verdicts: [{ id: "f1", verdict: "keep", otherwise: "" }] }, inputTokens: null, outputTokens: 7 };
  };

  constructor(...logs: SessionLog[]) {
    this.files.chunkBytes = 65_536;
    for (const l of logs) this.files.file(`${ROOT}/-home-BIMATten-BIMATduan/${l.session}.jsonl`, l.text());
  }

  /** `platform` mặc định linux để đọc `~/.claude/projects`. */
  async run(argv: string, o: Partial<RunSessionReviewOptions> = {}) {
    let out = "";
    let err = "";
    const code = await runSessionReviewSafely({
      argv: argv.split(" ").filter((a) => a !== ""),
      platform: "linux",
      home: "/home/BIMATten",
      configDir: null,
      stdout: { write: (c) => void (out += c) },
      stderr: { write: (c) => void (err += c) },
      files: this.files,
      distros: this.distros,
      folder: this.folder,
      hookSetting: async () => ({ status: "none" }),
      runtime: {
        recipient: async () => (this.problem === null ? { ok: true, recipient: this.recipient } : { ok: false, reason: this.problem }),
        ai: () => ({
          call: async (r, { recipient }) => {
            this.stateWhenAsked ??= this.folder.files.get("review-state.json");
            this.recipients.push(recipient);
            this.asked.push(r);
            return this.answer(r);
          },
        }),
      },
      now: () => 0,
      today: () => START + 20 * DAY * 60_000,
      signal: new AbortController().signal,
      ...o,
    });
    // Màn hình là thứ admin dán lại cho người khác: không bao giờ có tên dự án, đường dẫn, từ riêng.
    expect(out + err).not.toMatch(/BIMAT|\/home\/|0000-4000/);
    return { code, out, err };
  }

  /** Chạy lần đầu, đánh dấu dự án, khai từ riêng. */
  async ready(): Promise<this> {
    expect((await this.run("")).code).toBe(0);
    this.folder.files.set("review-setup.txt", `${this.folder.get("review-setup.txt").replace(`[ ] ${APP}`, `[x] ${APP}`)}${TERM}\n`);
    return this;
  }
}

describe("lần đầu: tìm giúp, chưa cho phép dự án nào (203 AC-1, AC-2)", () => {
  it("ghi file cài đặt với dự án chưa đánh dấu; chưa đánh dấu thì không đọc, không gửi", async () => {
    const m = new Machine(slow(1, 6));
    const first = await m.run("");
    expect([first.code, [...m.folder.files.keys()]]).toEqual([0, ["review-setup.txt"]]);
    expect(first.out).toContain("Thấy 1 nguồn, 1 dự án");
    expect(m.folder.get("review-setup.txt")).toContain(`[ ] ${APP}`);
    m.files.calls.length = 0;
    const second = await m.run("");
    expect([second.code, m.files.calls, m.asked]).toEqual([1, [], []]);
    expect(second.out).toContain("Chưa chọn dự án nào");
  });

  it("file cài đặt sai thì báo dòng, không báo nội dung; --setup giữ dấu và từ đã khai", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    const before = m.folder.get("review-setup.txt");
    await m.run("--setup");
    expect(m.folder.get("review-setup.txt")).toBe(before.startsWith("\uFEFF") ? before : `\uFEFF${before}`);
    m.folder.files.set("review-setup.txt", before.replace(`[x] ${APP}`, `[v] ${APP}`));
    const r = await m.run("");
    expect([r.code, m.asked]).toEqual([2, []]);
    expect(r.err).toMatch(/Dòng \d+ của review-setup\.txt: dấu trong ngoặc vuông/);
  });
});

describe("bước một: chọn session, ghi bản sắp gửi rồi dừng (203 AC-3, AC-4)", () => {
  it("chọn session đọng nhất, ghi đúng chữ sẽ gửi, chưa gọi AI", async () => {
    const m = await new Machine(slow(1, 6), slow(2, 9), slow(3, 7)).ready();
    const r = await m.run("");
    expect([r.code, m.asked]).toEqual([0, []]);
    for (const s of ["Chọn session 00000002", "CHƯA GỬI GÌ", "Claude CLI trên máy này", "dấu aaaa1111", "--send 00000002"]) expect(r.out).toContain(s);
    const preview = m.folder.get("review-00000002.md");
    expect(preview).toContain("«thêm màn danh sách đơn hàng»");
    expect(preview).not.toContain("BIMAT");
    expect(JSON.parse(m.folder.get("review-00000002.json")).text).toBe(preview);
    expect(m.folder.get("review-sessions.md")).toContain("BIMATduan");
  });

  it("từ riêng đã khai không có trong bản sắp gửi, dù viết hoa thường hay không dấu", async () => {
    const m = await new Machine(slow(1, 6, { words: "sửa trang của hoa mai và HOA MAI giúp mình" })).ready();
    const r = await m.run("");
    expect(m.folder.get("review-00000001.md")).not.toMatch(/hoa mai/i);
    expect(r.out).toContain("Đã nạp 1 từ phải che");
    const without = await new Machine(slow(1, 6, { words: "sửa trang của hoa mai giúp mình" })).ready();
    without.folder.files.set("review-setup.txt", without.folder.get("review-setup.txt").replace(`${TERM}\n`, ""));
    expect((await without.run("")).out).toContain("chưa có từ nào phải che");
    expect(without.folder.get("review-00000001.md")).toContain("hoa mai");
  });

  it("chọn theo mã; mã không có, session bị loại thì nói rõ và chỉ chỗ xem", async () => {
    const outside = slow(3, 6).call("Read", { file_path: "/home/BIMATten/BIMATkhac/x.ts" }, 0.1);
    const m = await new Machine(slow(1, 6), slow(2, 9), outside).ready();
    expect((await m.run("--session 00000001")).out).toContain("Chọn session 00000001");
    const missing = await m.run("--session 0000000f");
    expect([missing.code, missing.out.includes("Không thấy session 0000000f")]).toEqual([1, true]);
    const refused = await m.run("--session 00000003");
    expect([refused.code, refused.out.includes("ở thư mục ngoài dự án")]).toEqual([1, true]);
    expect(m.folder.get("review-sessions.md")).toContain("1 session: /home/BIMATten/BIMATkhac/x.ts");
  });

  it("không có gì nổi lên thì nói thẳng, không dựng, không gửi", async () => {
    const quiet = new SessionLog(S(1), DAY, { cwd: APP }).user().claude(15);
    const r = await (await new Machine(quiet).ready()).run("");
    expect([r.code, r.out.includes("Chưa cần gửi gì cho AI")]).toEqual([1, true]);
  });

  it("app chưa có AI dùng được thì báo trước khi đọc session", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    m.problem = "cli_config_missing";
    m.files.calls.length = 0;
    const r = await m.run("");
    expect([r.code, m.files.calls]).toEqual([1, []]);
    expect(r.out).toContain("claude-cli.local.json");
  });

  it("distro đang tắt thì bỏ qua, không mở", async () => {
    const m = new Machine();
    m.distros.states.set("Ubuntu", "stopped");
    m.folder.files.set("review-setup.txt", `== 1. x\n[x] //wsl.localhost/Ubuntu/home/an/.claude/projects\n== 2. x\n[x] /home/an/app\n`);
    const r = await m.run("", { platform: "win32" });
    expect(r.out).toContain("distro đang tắt nên bỏ qua");
    expect(m.files.calls).toEqual([]);
  });
});

describe("bước hai: gửi đúng thứ admin đã xem (203 AC-3, AC-5…AC-8)", () => {
  it("AI nhận đúng từng chữ trong file; sổ ghi có trước khi gửi; phát hiện nằm ở file, màn hình chỉ có số", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    const r = await m.run("--send");
    expect(r.code).toBe(0);
    expect(m.asked[0]?.content).toBe(m.folder.get("review-00000001.md"));
    expect(m.asked.map((a) => a.systemPrompt).join()).not.toMatch(/đơn hàng/);
    expect(m.recipients).toEqual(["aaaa1111", "aaaa1111"]);
    expect(JSON.parse(m.stateWhenAsked ?? "")).toMatchObject({ recipient: "aaaa1111", sends: [{ session: S(1), result: "started" }] });
    expect(JSON.parse(m.folder.get("review-state.json"))).toMatchObject({ sends: [{ result: "ok", recipient: "aaaa1111", chars: m.asked[0]?.content.length }] });
    expect(m.folder.get("review-00000001-findings.md")).toContain("Khi đang sửa chỉ chạy `pnpm test <file>`.");
    expect(r.out).toContain("Có 1 phát hiện.");
    expect(r.out).not.toContain("Chạy cả bộ test");
  });

  it("đã soi rồi thì lần sau chọn session khác", async () => {
    const m = await new Machine(slow(1, 6), slow(2, 9)).ready();
    await m.run("");
    await m.run("--send");
    expect((await m.run("")).out).toContain("Chọn session 00000001");
    expect(m.folder.get("review-sessions.md")).toMatch(/00000002 .*đã soi/);
    await m.run("--send");
    expect(JSON.parse(m.folder.get("review-state.json")).sends.map((x: { session: string }) => x.session)).toEqual([S(2), S(1)]);
  });

  it("admin xoá chữ thì gửi bản đã xoá; thêm chữ thì không gửi", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    const original = m.folder.get("review-00000001.md");
    m.folder.files.set("review-00000001.md", original.replace("màn", "màn mới"));
    const no = await m.run("--send");
    expect([no.code, m.asked.length, no.out.includes("Chưa gửi gì")]).toEqual([1, 0, true]);
    m.folder.files.set("review-00000001.md", original.replace(" đơn hàng", ""));
    expect((await m.run("--send")).out).toContain("(bạn đã xoá 9)");
    expect(m.asked[0]?.content).toBe(original.replace(" đơn hàng", ""));
    expect(JSON.parse(m.folder.get("review-state.json")).sends[0].sha256).toBe(createHash("sha256").update(m.asked[0]?.content ?? "").digest("hex").slice(0, 16));
  });

  it("chưa dựng hồ sơ, hay có hai hồ sơ mà không ghi mã, thì không gửi", async () => {
    const m = await new Machine(slow(1, 6), slow(2, 9)).ready();
    expect((await m.run("--send")).code).toBe(1);
    expect((await m.run("--send 00000001")).code).toBe(1);
    await m.run("--session 00000001");
    await m.run("--session 00000002");
    const r = await m.run("--send");
    expect([r.code, r.out.match(/--send 0000000[12]/g), m.asked]).toEqual([1, ["--send 00000001", "--send 00000002"], []]);
  });

  it("sổ ghi không ghi được thì không gửi", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    m.folder.broken = "review-state.json";
    const r = await m.run("--send");
    expect([r.code, m.asked, r.out.includes("(EACCES)")]).toEqual([1, [], true]);
  });

  it("dài hơn trần của nơi nhận thì không gửi, và đã báo từ lúc dựng", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    // Vừa lượt một nhưng không vừa lượt hai cũng là không vừa.
    m.recipient = { ...m.recipient, maxChars: 4_000 };
    expect((await m.run("")).out).toContain("đặt maxInputChars");
    expect([(await m.run("--send")).code, m.asked]).toEqual([1, []]);
  });

  it.each([["timeout", "quá lâu"], ["bad_output", "không đúng khuôn"], ["recipient_changed", "vừa đổi"], ["failed", "còn đăng nhập không"]] satisfies Array<[CoachAiFailure, string]>)("AI hỏng (%s): nói phải làm gì, ghi sổ, không có trang phát hiện", async (reason, words) => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    m.answer = () => ({ ok: false, reason });
    const r = await m.run("--send");
    expect([r.code, r.out.includes(words), m.folder.files.has("review-00000001-findings.md")]).toEqual([1, true, false]);
    expect(JSON.parse(m.folder.get("review-state.json")).sends[0].result).toBe(`review_${reason}`);
  });
});

describe("đổi AI thì hỏi lại đúng một lần (203 AC-3, vision 9.6)", () => {
  const changed: ReviewRecipient = { mark: "bbbb2222", provider: "anthropic-api", gateway: true, parts: { ...PARTS, address: "a2", model: "m2" }, maxChars: null };
  it("nơi nhận khác lần đồng ý trước: exit 3, không gửi; --new-ai mới gửi; lần sau không hỏi nữa", async () => {
    const m = await new Machine(slow(1, 6), slow(2, 9), slow(3, 8)).ready();
    await m.run("");
    await m.run("--send");
    m.asked.length = 0;
    m.recipient = changed;
    expect((await m.run("")).out).toContain("Lúc gửi, lệnh sẽ hỏi lại bạn một lần");
    const no = await m.run("--send");
    expect([no.code, m.asked]).toEqual([3, []]);
    expect(no.out).toContain("API qua gateway");
    expect(no.out).toContain("Khác: địa chỉ, model.");
    expect((await m.run("--send --new-ai")).code).toBe(0);
    await m.run("");
    expect((await m.run("--send")).code).toBe(0);
  });

  it("đổi giữa lúc xem và lúc gửi cũng hỏi, kể cả lần đầu; sổ hỏng thì hỏi lại", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    m.recipient = changed;
    expect([(await m.run("--send")).code, m.asked]).toEqual([3, []]);
    const n = await new Machine(slow(1, 6)).ready();
    await n.run("");
    n.folder.files.set("review-state.json", "{");
    const broken = await n.run("--send");
    expect([broken.code, n.asked]).toEqual([3, []]);
    expect(broken.out).toContain("không đọc được");
    expect(broken.out).not.toContain("đã đổi");
    expect((await n.run("--send --new-ai")).code).toBe(0);
    expect(n.folder.get("review-state-broken.json")).toBe("{");
  });
});

describe("dọn và dừng (203 AC-10)", () => {
  it("--delete giữ file cài đặt và sổ ghi", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    await m.run("--send");
    expect((await m.run("--delete")).out).toContain("Đã xoá 4 file");
    expect([...m.folder.files.keys()].sort()).toEqual(["review-setup.txt", "review-state.json"]);
  });

  it("Ctrl+C trước khi gửi thì không gửi; trong lúc gửi thì ghi lại là đã dừng", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    const stop = new AbortController();
    m.answer = () => (stop.abort(), { ok: false, reason: "aborted" });
    expect((await m.run("--send", { signal: stop.signal })).code).toBe(130);
    expect(JSON.parse(m.folder.get("review-state.json")).sends[0].result).toBe("review_aborted");
    const asked = m.asked.length;
    expect((await m.run("--send", { signal: AbortSignal.abort() })).code).toBe(130);
    // Vỏ ngoài trả về trước; việc bên trong vẫn chạy tiếp một chút.
    await new Promise((done) => setTimeout(done, 20));
    expect(m.asked.length).toBe(asked);
  });

  it("lỗi lạ chỉ in mã", async () => {
    const m = new Machine(slow(1, 6));
    m.folder.broken = "review-setup.txt";
    const r = await m.run("");
    expect([r.code, r.out.includes("Lỗi ngoài dự kiến (EACCES)")]).toEqual([1, true]);
  });

  it("sai cách dùng: exit 2 và in cách dùng", async () => {
    expect(await new Machine().run("--session abc")).toMatchObject({ code: 2, err: expect.stringContaining("Cách dùng") as string });
    expect((await new Machine().run("--help")).code).toBe(0);
  });
});

describe("các ca dễ làm admin gửi nhầm (203, review vòng 1)", () => {
  it("dự án để [ ] không bị đọc dù thư mục chứa nó được chọn", async () => {
    const m = new Machine(slow(1, 6));
    const child = slow(2, 30, { cwd: `${APP}/khach`, words: "đừng đổi giá ưu đãi nữa" });
    m.files.file(`${ROOT}/-home-BIMATten-BIMATduan-khach/${child.session}.jsonl`, child.text());
    await m.ready();
    expect(m.folder.get("review-setup.txt")).toContain(`[ ] ${APP}/khach`);
    const r = await m.run("");
    expect(r.out).toContain("Chọn session 00000001");
    expect(m.folder.get("review-00000001.md")).not.toContain("giá ưu đãi");
  });

  it("dựng lại hồ sơ đã xoá bớt chữ thì nói rõ các chữ đó có lại", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    expect((await m.run("")).out).not.toContain("CÓ LẠI");
    expect((await m.run("")).out).not.toContain("CÓ LẠI");
    m.folder.files.set("review-00000001.md", m.folder.get("review-00000001.md").replace(" đơn hàng", ""));
    expect((await m.run("")).out).toContain("CÓ LẠI");
  });

  it("--setup gặp file đang viết sai thì báo và không ghi đè", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    const typed = `${m.folder.get("review-setup.txt")}#khách mới\n`;
    m.folder.files.set("review-setup.txt", typed);
    const r = await m.run("--setup");
    expect([r.code, m.folder.get("review-setup.txt")]).toEqual([2, typed]);
    expect(r.err).toContain("bắt đầu bằng #");
  });

  it("không có chỗ chờ nào thì chọn session user phải sửa nhiều; session đang làm dở thì không", async () => {
    const corrected = (n: number, at: number) => {
      const l = new SessionLog(S(n), at, { cwd: APP }).user("làm màn tìm kiếm").claude(6);
      for (const w of ["không phải vậy, làm lại đi", "sai rồi, đừng xoá cột đó", "nhớ hỏi trước khi đổi tên cột"]) l.user(w, 0.5).claude(2);
      return l;
    };
    const m = await new Machine(corrected(1, DAY)).ready();
    expect((await m.run("")).out).toMatch(/Chọn session 00000001.*3 câu có vẻ bạn phải sửa hoặc dặn Claude/);
    const working = await new Machine(corrected(1, 20 * DAY - 15)).ready();
    expect((await working.run("")).out).toContain("Chưa cần gửi gì cho AI");
  });

  it("lý do chọn nói đúng thứ đo được", async () => {
    expect((await (await new Machine(slow(1, 9)).ready()).run("")).out).toContain("tool chọn vì có một lệnh mất tổng 36 phút");
  });

  it("AI có nêu mà tool loại hết thì không nói là AI không thấy gì", async () => {
    const m = await new Machine(slow(1, 6)).ready();
    await m.run("");
    m.answer = () => ({ ok: true, output: { findings: [{ ...FINDING, evidence: ["d999"] }], note: "" }, inputTokens: null, outputTokens: null });
    const r = await m.run("--send");
    expect(r.out).toContain("Không có phát hiện nào đủ chắc");
    expect(r.out).toContain("1 điều không có dòng nào làm chứng");
    expect(r.out).not.toContain("AI không thấy gì");
  });
});
