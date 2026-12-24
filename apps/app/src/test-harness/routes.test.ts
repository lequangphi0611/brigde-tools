import { describe, expect, it, vi } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";

const snap = (nodeId: string, updatedAt: string) => ({ nodeId, repo: "o/r", number: 1, url: "u", title: "t", body: "b", assignees: [], updatedAt });

describe("AC-28 POST /__test__/poll", () => {
  it("BASELINE, rồi new=1, reset lại BASELINE; không chu kỳ nào tự chạy", async () => {
    const app = createApp(buildDeps("fake"));
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    const first = await (await post("/poll")).json();
    expect(first).toMatchObject({ status: "BASELINE", stats: { issues: 1 } });
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z"), snap("B", "2026-11-20T10:30:00Z")]);
    expect(await (await post("/poll")).json()).toMatchObject({ status: "OK", stats: { newIssues: 1 } });
    await post("/reset");
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    expect(await (await post("/poll")).json()).toMatchObject({ status: "BASELINE" });
  });
});

describe("AC-22 chế độ fake: chạy hàng đợi dịch tất định", () => {
  it("poll tạo job, translate dịch, lỗi nạp trước rồi thử lại theo đồng hồ, reset dọn sạch", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n;
    const A = snap("A", "2026-11-20T10:00:00Z");
    const N = snap("N", "2026-11-20T10:30:00Z");

    await post("/github/issues", [A]);
    await post("/poll");
    await post("/github/issues", [A, N]);
    await post("/poll");
    expect(count("job")).toBe(1);
    expect(count("content_translation")).toBe(0);
    expect(deps.storage.raw.prepare("SELECT count(*) n FROM translation").get()).toMatchObject({ n: 0 }); // chưa có lời gọi dịch nào

    expect(await (await post("/translate")).json()).toEqual({ ok: 1, retried: 0, failed: 0, skipped: 0, remaining: 0 });
    expect(count("job")).toBe(0);
    const text = deps.storage.raw.prepare("SELECT text FROM content_translation WHERE content_id = 'title:N'").get() as { text: string };
    expect(text.text).toBe("[vi] t");

    expect((await post("/translator/failures", { count: 1, reason: "timeout" })).status).toBe(200);
    expect((await post("/translator/failures", { count: 1, reason: "bogus" })).status).toBe(400);
    // 116 (D-9): `detail` tuỳ chọn trong tập lý do AI; giá trị lạ → 400 (lỗi đã nạp giữ nguyên).
    expect((await post("/translator/failures", { count: 1, reason: "process_failed", detail: "bogus" })).status).toBe(400);
    expect((await post("/translator/failures", { count: 1, reason: "timeout", detail: "key_rejected" })).status).toBe(200);
    expect((await post("/translator/failures", { count: 1, reason: "timeout" })).status).toBe(200);
    const N2 = { ...snap("N", "2026-11-20T11:00:00Z"), comments: [{ nodeId: "c1", author: "u", body: "コメント", createdAt: "2026-11-20T11:00:00Z", updatedAt: "2026-11-20T11:00:00Z" }] };
    await post("/github/issues", [A, N2]);
    await post("/poll");
    expect(await (await post("/translate")).json()).toMatchObject({ retried: 1, remaining: 1 });
    const next = (deps.storage.raw.prepare("SELECT next_attempt_at n FROM job").get() as { n: string }).n;
    await post("/clock", { now: next });
    expect(await (await post("/translate")).json()).toMatchObject({ ok: 1, remaining: 0 });

    await post("/translator/failures", { count: 2, reason: "bad_output" });
    await post("/github/issues", [A, N]);
    await post("/poll");
    await post("/reset");
    expect(count("job")).toBe(0);
    expect(count("content_translation")).toBe(0);
    expect(deps.harness!.scriptedTranslator.pendingFailures).toBe(0);
  });
});

describe("008 giữ lần dịch, bắt đầu dịch không chờ, seed state", () => {
  const setup = () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { deps, post };
  };
  const jobStatus = (deps: ReturnType<typeof buildDeps>) => (deps.storage.raw.prepare("SELECT status FROM job").get() as { status: string } | undefined)?.status;
  const seedNew = async (post: ReturnType<typeof setup>["post"]) => {
    await post("/github/issues", []);
    await post("/poll");
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    await post("/poll");
  };

  it("hold + translate/start: job running, không chờ xong; release rồi translate dịch xong", async () => {
    const { deps, post } = setup();
    await seedNew(post);
    expect(jobStatus(deps)).toBe("queued");
    expect((await post("/translator/hold")).status).toBe(200);
    expect((await post("/translate/start")).status).toBe(200); // trả ngay dù translator đang treo
    expect(jobStatus(deps)).toBe("running");
    expect((await post("/translator/release")).status).toBe(200);
    expect(await (await post("/translate")).json()).toMatchObject({ remaining: 0 });
    expect(jobStatus(deps)).toBeUndefined();
    expect(deps.storage.raw.prepare("SELECT count(*) n FROM content_translation").get()).toMatchObject({ n: 2 }) // title + body;
  });

  it("reset thả lần gọi đang treo và xoá hold", async () => {
    const { deps, post } = setup();
    await seedNew(post);
    await post("/translator/hold");
    await post("/translate/start");
    await post("/reset");
    await new Promise((r) => setTimeout(r, 20)); // lần treo được thả, không kẹt tiến trình
    await seedNew(post);
    expect(await (await post("/translate")).json()).toMatchObject({ remaining: 0 }); // hold đã tắt, không treo
    expect(jobStatus(deps)).toBeUndefined();
  });

  it("027 reset chờ job đang treo chạy xong: job của test sau không bị job cũ bơm mất trước khi hold", async () => {
    const { deps, post } = setup();
    await seedNew(post);
    await post("/translator/hold");
    await post("/translate/start");
    await post("/reset"); // không chờ thêm: test e2e kế tiếp seed ngay
    await seedNew(post);
    await post("/translator/hold");
    await post("/translate/start");
    await new Promise((r) => setTimeout(r, 20));
    expect(jobStatus(deps)).toBe("running"); // vẫn đang treo, không bị dịch xong ngoài hold
    await post("/translator/release");
  });

  it("027 reset xoá số đếm của job cũ đã chờ xong: báo cáo dịch của test sau chỉ tính job của nó", async () => {
    const { post } = setup();
    await seedNew(post);
    await post("/translator/hold");
    await post("/translate/start");
    await post("/reset");
    await seedNew(post);
    await post("/translator/failures", { count: 1, reason: "input_too_large" });
    expect(await (await post("/translate")).json()).toMatchObject({ ok: 0, failed: 1 });
  });

  it("POST /github/issues nhận state: issue CLOSED được poll ghi nhận đã đóng", async () => {
    const { deps, post } = setup();
    await post("/github/issues", []);
    await post("/poll");
    await post("/github/issues", [{ ...snap("A", "2026-11-20T10:00:00Z"), state: "CLOSED" }]);
    await post("/poll");
    expect(deps.storage.raw.prepare("SELECT closed FROM issue WHERE id = 'A'").get()).toMatchObject({ closed: 1 });
  });
});

describe("007 /__test__/translate gửi toast sau khi dịch xong", () => {
  it("issue mới: dịch xong rồi đúng 1 toast với tên project Fake Project; reset xoá toast và hàng toast", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    await post("/poll");
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z"), snap("B", "2026-11-20T10:30:00Z")]);
    await post("/poll");
    expect(await (await app.request("/__test__/toasts")).json()).toEqual([]);
    await post("/translate");
    expect(await (await app.request("/__test__/toasts")).json()).toEqual([
      { title: "[vi] t", body: "Issue mới · Fake Project", openUrl: "http://localhost:4317/issues/B" },
    ]);
    await post("/reset");
    expect(await (await app.request("/__test__/toasts")).json()).toEqual([]);
    expect(deps.storage.raw.prepare("SELECT count(*) n FROM toast").get()).toEqual({ n: 0 });
  });
});

describe("011 /__test__/github", () => {
  const setup = () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { deps, post };
  };
  it("POST /github/issues nhận onBoard:false: issue không trên board, fetchIssueByNumber vẫn thấy", async () => {
    const { deps, post } = setup();
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z"), { ...snap("X", "2026-11-20T10:00:00Z"), number: 30, onBoard: false }]);
    const scan = await deps.github.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: null, assignees: false, relations: false });
    expect(scan.issues.map((i) => i.nodeId)).toEqual(["A"]);
    expect((await deps.github.fetchIssueByNumber({ repo: "o/r", number: 30 }))?.nodeId).toBe("X");
  });

  it("POST /github/failures: count lần gọi kế tiếp ném GitHubFailure(reason); /reset xoá; tham số sai → 400", async () => {
    const { deps, post } = setup();
    expect((await post("/github/failures", { count: 1, reason: "not_authenticated" })).status).toBe(200);
    await expect(deps.github.fetchIssueByNumber({ repo: "a/b", number: 1 })).rejects.toMatchObject({ reason: "not_authenticated" });
    await expect(deps.github.fetchIssueByNumber({ repo: "a/b", number: 1 })).resolves.toBeNull();
    await post("/github/failures", { count: 3, reason: "network" });
    await post("/reset");
    await expect(deps.github.fetchIssueByNumber({ repo: "a/b", number: 1 })).resolves.toBeNull();
    expect((await post("/github/failures", { count: 1, reason: "lạ" })).status).toBe(400);
    expect((await post("/github/failures", { count: -1, reason: "network" })).status).toBe(400);
  });

  it("104 D-4: /github/users, /github/user-lookup-failures, /github/user-lookups; /reset xoá cả ba; failGitHub không làm findUser lỗi", async () => {
    const { deps, post } = setup();
    const app = createApp(deps);
    const lookups = async () => ((await (await app.request("/__test__/github/user-lookups")).json()) as { lookups: number }).lookups;
    expect(await lookups()).toBe(0);
    expect(await deps.harness!.github.findUser("fake-user")).toBeNull();
    expect((await post("/github/users", { logins: ["Fake-User"] })).status).toBe(200);
    expect(await deps.harness!.github.findUser("fake-user")).toEqual({ login: "Fake-User" });
    await post("/github/failures", { count: 1, reason: "network" });
    expect(await deps.harness!.github.findUser("fake-user")).toEqual({ login: "Fake-User" });
    await expect(deps.harness!.github.checkAccess()).rejects.toMatchObject({ reason: "network" });
    expect((await post("/github/user-lookup-failures", { count: 1, reason: "network" })).status).toBe(200);
    await expect(deps.harness!.github.findUser("fake-user")).rejects.toMatchObject({ reason: "network" });
    expect(await lookups()).toBe(4);
    for (const bad of [{ logins: "x" }, { logins: [""] }, {}, { logins: [], extra: 1 }]) expect((await post("/github/users", bad)).status, JSON.stringify(bad)).toBe(400);
    for (const bad of [{ count: 1, reason: "lạ" }, { count: -1, reason: "network" }, {}]) expect((await post("/github/user-lookup-failures", bad)).status, JSON.stringify(bad)).toBe(400);
    await post("/github/user-lookup-failures", { count: 2, reason: "timeout" });
    await post("/reset");
    expect(await lookups()).toBe(0);
    expect(await deps.harness!.github.findUser("fake-user")).toBeNull();
  });
});

describe("009 harness: kiểm Claude CLI", () => {
  const setup = () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { deps, post };
  };

  it("mặc định ok 0.0.0-fake; đặt kết quả áp dụng cho mọi lần kiểm tới khi reset", async () => {
    const { deps, post } = setup();
    expect((await deps.environmentChecks.run()).claudeCli).toEqual({ status: "ok", version: "0.0.0-fake" });
    expect((await post("/claude-cli/probe", { status: "config_problem", code: "config_invalid", field: "timeoutSeconds" })).status).toBe(200);
    expect((await deps.environmentChecks.run()).claudeCli).toEqual({ status: "config_problem", code: "config_invalid", field: "timeoutSeconds" });
    expect((await deps.environmentChecks.run()).claudeCli.status).toBe("config_problem");
    await post("/reset");
    expect(deps.environmentChecks.current()).toEqual({ state: "never", last: null });
    expect((await deps.environmentChecks.run()).claudeCli).toEqual({ status: "ok", version: "0.0.0-fake" });
  });

  it("body sai dạng → 400 và không đổi kết quả", async () => {
    const { deps, post } = setup();
    for (const bad of [{}, { status: "nope" }, { status: "config_problem", code: "x" }, { status: "not_runnable", reason: "x" }, { status: "ok" }, "text"]) {
      expect((await post("/claude-cli/probe", bad)).status).toBe(400);
    }
    expect((await deps.environmentChecks.run()).claudeCli.status).toBe("ok");
  });

  it("failGitHub áp cho checkAccess; /reset xoá lỗi", async () => {
    const { deps, post } = setup();
    await post("/github/failures", { count: 1, reason: "not_authenticated" });
    expect((await deps.environmentChecks.run()).github).toEqual({ status: "fail", reason: "not_authenticated" });
    expect((await deps.environmentChecks.run()).github).toEqual({ status: "ok", login: "fake-user" });
  });
});

describe("022 AC-8 harness: chưa có project", () => {
  const setup = () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { deps, post };
  };
  it("poll trả 409 no_project, không PollRecord, không gọi FakeGitHub; reset khôi phục", async () => {
    const { deps, post } = setup();
    const scan = vi.spyOn(deps.harness!.github, "scanProject");
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    expect((await post("/project", { configured: false })).status).toBe(200);
    expect(deps.queries.onboarding.get().hasProject).toBe(false);
    const res = await post("/poll");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "no_project" });
    expect(deps.queries.status.get().poll.last).toBeNull();
    expect(scan).not.toHaveBeenCalled();
    await post("/reset");
    expect(deps.queries.onboarding.get().hasProject).toBe(true);
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    expect(await (await post("/poll")).json()).toMatchObject({ status: "BASELINE" });
  });
  it("body sai dạng → 400", async () => {
    const { post } = setup();
    for (const body of [{}, { configured: "no" }, { configured: true, x: 1 }, "x", null]) expect((await post("/project", body)).status).toBe(400);
  });
});

describe("013a AC-16 harness nhiều project", () => {
  const setup = () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const projects = () => deps.storage.raw.prepare("SELECT id, seq, baselined_at FROM tracked_project WHERE removed_at IS NULL ORDER BY seq").all();
    return { deps, post, projects };
  };

  it("sau reset có đúng org:fake/1 (seq 1), kể cả sau khi đổi project", async () => {
    const { post, projects } = setup();
    expect(projects()).toEqual([{ id: "org:fake/1", seq: 1, baselined_at: null }]);
    await post("/projects", { projects: [{ owner: "fake", number: 2 }] });
    await post("/reset");
    expect(projects()).toEqual([{ id: "org:fake/1", seq: 1, baselined_at: null }]);
  });

  it("/projects đồng bộ như SyncConfiguredProjects: fake/2 có seq 2, chưa lấy mốc; trả số đếm", async () => {
    const { post, projects } = setup();
    const res = await post("/projects", { projects: [{ owner: "fake", number: 1 }, { owner: "fake", number: 2 }] });
    expect(await res.json()).toEqual({ ok: true, active: 2, added: 1, updated: 0, removed: 0 });
    expect(projects()).toEqual([
      { id: "org:fake/1", seq: 1, baselined_at: null },
      { id: "org:fake/2", seq: 2, baselined_at: null },
    ]);
  });

  it("/github/board nạp board riêng; /poll trả báo cáo cả vòng với projects theo seq", async () => {
    const { post } = setup();
    await post("/projects", { projects: [{ owner: "fake", number: 1 }, { owner: "fake", number: 2 }] });
    expect((await post("/github/board", { project: { owner: "fake", number: 2 }, title: "Bảng thứ hai", issues: [snap("B", "2026-11-20T10:00:00Z")], statusOptions: ["Doing", "Done"] })).status).toBe(200);
    const report = await (await post("/poll")).json();
    expect(report).toMatchObject({ status: "BASELINE", stats: { issues: 0 } });
    expect(report.projects.map((p: { seq: number; projectId: string; report: { status: string } }) => [p.seq, p.projectId, p.report.status])).toEqual([
      [1, "org:fake/1", "BASELINE"],
      [2, "org:fake/2", "BASELINE"],
    ]);
    expect(report.projects[1].report.stats.issues).toBe(1);
  });

  it("một project: các trường ngoài projects bằng PollReport của project đó", async () => {
    const { post } = setup();
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    const report = await (await post("/poll")).json();
    const { projects, ...rest } = report;
    expect(projects).toHaveLength(1);
    expect(rest).toEqual(projects[0].report);
  });

  it("/project {configured:false} = đồng bộ rỗng, /poll → 409 no_project; true = đồng bộ lại org:fake/1", async () => {
    const { post, projects } = setup();
    await post("/project", { configured: false });
    expect(projects()).toEqual([]);
    const res = await post("/poll");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "no_project" });
    await post("/project", { configured: true });
    expect(projects()).toEqual([{ id: "org:fake/1", seq: 1, baselined_at: null }]);
    expect((await post("/poll")).status).toBe(200);
  });

  it("body sai dạng → 400", async () => {
    const { post } = setup();
    for (const [path, body] of [
      ["/projects", {}],
      ["/projects", { projects: [{ owner: "fake", number: "2" }] }],
      ["/projects", { projects: [{ owner: "fake" }] }],
      ["/github/board", {}],
      ["/github/board", { project: { owner: "fake", number: 2 }, title: "x" }],
      ["/github/board", { project: { owner: "fake", number: 2 }, title: "x", issues: [{ nodeId: "A" }] }],
    ] as const) {
      expect((await post(path, body)).status, path + JSON.stringify(body)).toBe(400);
    }
  });
});

describe("010 AC-15 POST /__test__/translator/outputs", () => {
  it("bản dịch cố định áp cho title khớp, mục khác giữ tiền tố [vi]; sai dạng → 400; reset xoá", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const translated = (id: string) => (deps.storage.raw.prepare("SELECT text FROM content_translation WHERE content_id = ?").get(`title:${id}`) as { text: string } | undefined)?.text;
    expect((await post("/translator/outputs", { outputs: "x" })).status).toBe(400);
    expect((await post("/translator/outputs", { outputs: { a: 1 } })).status).toBe(400);
    expect((await post("/translator/outputs", { outputs: { "ログイン画面が崩れる": "Màn hình đăng nhập bị vỡ" } })).status).toBe(200);
    const A = { ...snap("A", "2026-11-20T10:00:00Z"), title: "ログイン画面が崩れる" };
    const D = { ...snap("D", "2026-11-20T10:00:00Z"), number: 2, title: "別の課題D" };
    await post("/github/issues", []);
    await post("/poll");
    await post("/github/issues", [A, D]);
    await post("/poll");
    await post("/translate");
    expect(translated("A")).toBe("Màn hình đăng nhập bị vỡ");
    expect(translated("D")).toBe("[vi] 別の課題D");

    await post("/reset");
    await post("/github/issues", []);
    await post("/poll");
    await post("/github/issues", [A]);
    await post("/poll");
    await post("/translate");
    expect(translated("A")).toBe("[vi] ログイン画面が崩れる");
  });
});

describe("032 AC-16 POST /__test__/network", () => {
  const setup = () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = (path: string, body: unknown = {}) =>
      app.request(`/__test__${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const hostOk = async (host: string) => (await app.request("/api/health", { headers: { host } })).status === 200;
    return { deps, post, hostOk };
  };

  it("lanHosts hợp lệ → 200 {ok:true}, host được nhận; null và /reset về loopback", async () => {
    const { post, hostOk } = setup();
    const res = await post("/network", { lanHosts: ["bridge-pc"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await hostOk("bridge-pc:4317")).toBe(true);
    await post("/network", { lanHosts: null });
    expect(await hostOk("bridge-pc:4317")).toBe(false);
    await post("/network", { lanHosts: ["bridge-pc"] });
    await post("/reset");
    expect(await hostOk("bridge-pc:4317")).toBe(false);
  });

  it.each([[{ lanHosts: ["http://x"] }], [{ lanHosts: [] }], [{ lanHosts: ["localhost"] }], [{}], [{ lanHosts: ["a"], extra: 1 }], [{ lanHosts: "a" }]])("body sai %j → 400 invalid_body, chế độ không đổi", async (body) => {
    const { post, hostOk } = setup();
    await post("/network", { lanHosts: ["keep-me"] });
    const res = await post("/network", body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(await hostOk("keep-me")).toBe(true);
  });

  it("không đổi bind: chỉ đổi allowlist và địa chỉ chia sẻ (link mời), toast giữ localhost", async () => {
    const { deps, post } = setup();
    await post("/network", { lanHosts: ["bridge-pc"] });
    expect(deps.addresses.share()).toBe("http://bridge-pc:4317");
    expect(deps.addresses.local()).toBe("http://localhost:4317");
  });
});

describe("071 D-9 nhánh fake: engine theo provider + GET /__test__/translator/engine-calls", () => {
  const TOKEN = "sk-test-0123456789abcdefWXYZ";
  const URL_ = "https://litellm.corp-test.local";
  const T0 = "2026-12-01T03:00:00Z";
  const AFTER = "2026-12-02T04:00:00Z";

  function setup() {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const calls = async () => {
      const res = await app.request("/__test__/translator/engine-calls");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/json");
      return ((await res.json()) as { calls: unknown[] }).calls;
    };
    let board: unknown[] = [];
    const translate = async (...issues: unknown[]) => {
      board = [...board, ...issues];
      await post("/github/issues", board);
      await post("/poll");
      return (await post("/translate")).json();
    };
    const fullConfig = (model = "team-default") => {
      deps.aiSettings.saveBaseUrl.save(URL_, 1);
      deps.aiSettings.saveAppKey.save({ token: TOKEN, model }, 1);
    };
    return { deps, post, calls, translate, fullConfig, baseline: async () => { await post("/clock", { now: T0 }); await translate(); } };
  }
  const issue = (nodeId: string, title = "t", body = "b") => ({ ...snap(nodeId, T0), title, body });
  const CLI = { provider: "claude-cli", model: null };
  const api = (model: string) => ({ provider: "anthropic-api", model });

  it("mặc định claude-cli; chọn API dùng model của key; cache tách theo provider và model; quay về CLI trúng cache cũ", async () => {
    const { deps, calls, translate, fullConfig, baseline } = setup();
    expect(await calls()).toEqual([]);
    await baseline();
    fullConfig();
    await translate(issue("A"));
    expect(await calls()).toEqual([CLI]);

    expect(deps.aiSettings.selectProvider.select("anthropic-api", 1).ok).toBe(true);
    await translate(issue("B"));
    expect(await calls()).toEqual([CLI, api("team-default")]);
    await translate(issue("B2")); // cùng text, cùng provider + model: trúng cache, không ghi
    expect(await calls()).toEqual([CLI, api("team-default")]);

    deps.aiSettings.saveAppKey.save({ model: "team-other" }, 1);
    expect(deps.aiCredentials.resolve("app")).toMatchObject({ ok: true, credential: { model: "team-other" } });
    await translate(issue("C"));
    expect(await calls()).toEqual([CLI, api("team-default"), api("team-other")]);

    deps.aiSettings.selectProvider.select("claude-cli", 1);
    const report = await translate(issue("D"));
    expect(report).toMatchObject({ ok: 1 });
    expect(await calls()).toEqual([CLI, api("team-default"), api("team-other")]);
  });

  it("lỗi nạp và hold của harness áp cho engine API; lần bị làm lỗi vẫn được ghi", async () => {
    const { deps, post, calls, translate, fullConfig, baseline } = setup();
    await baseline();
    fullConfig();
    deps.aiSettings.selectProvider.select("anthropic-api", 1);
    await post("/translator/failures", { count: 1, reason: "process_failed" });
    expect(await translate(issue("A"))).toMatchObject({ ok: 0, retried: 1 });
    expect(await calls()).toEqual([api("team-default")]);
    deps.aiSettings.selectProvider.select("claude-cli", 1);
    await post("/clock", { now: AFTER });
    expect(await (await post("/translate")).json()).toMatchObject({ ok: 1 });
    expect(await calls()).toEqual([api("team-default"), CLI]);
  });

  it("API đang chọn mà credential mất: not_configured, không gọi engine nào, không rơi sang CLI", async () => {
    const { deps, post, calls, translate, fullConfig, baseline } = setup();
    await baseline();
    fullConfig();
    deps.aiSettings.selectProvider.select("anthropic-api", 1);
    await post("/ai-secrets/master-key", { state: "lost" });
    expect(await translate(issue("A"))).toMatchObject({ ok: 0, failed: 0 });
    expect(await calls()).toEqual([]);
    const job = deps.storage.raw.prepare("SELECT status, last_error, next_attempt_at, attempts FROM job").get() as Record<string, unknown>;
    expect(job).toMatchObject({ status: "queued", last_error: "not_configured", attempts: 0 });
    expect(job["next_attempt_at"]).not.toBeNull();
  });

  it("/reset xoá sổ lần gọi engine", async () => {
    const { post, calls, translate, baseline } = setup();
    await baseline();
    await translate(issue("A"));
    expect(await calls()).toHaveLength(1);
    await post("/reset");
    expect(await calls()).toEqual([]);
  });
});

describe("103 /reset xoá read state theo người xem", () => {
  it("issue_read_mark và viewer_read_start rỗng sau reset; admin mặc định không có mốc đọc", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const db = deps.storage.raw;
    const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    db.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I', 'org:fake/1', 't', 0, 1)").run();
    db.prepare("INSERT INTO issue_read_mark (viewer_id, issue_id, read_up_to, unread_since) VALUES ('user:1', 'I', NULL, 't')").run();
    db.prepare("INSERT INTO viewer_read_start (viewer_id, started_at) VALUES ('user:9', 't')").run();
    await app.request("/__test__/reset", { method: "POST" });
    expect(count("issue_read_mark")).toBe(0);
    expect(count("viewer_read_start")).toBe(0);
    expect(count("user_account")).toBe(1);
  });

  it("105 AC-6: issue_assignee_set rỗng sau reset", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const db = deps.storage.raw;
    db.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I', 'org:fake/1', 't', 0, 1)").run();
    db.prepare("INSERT INTO issue_assignee_set (issue_id, logins, total, observed_at) VALUES ('I', '[\"fake-user\"]', 1, 't')").run();
    await app.request("/__test__/reset", { method: "POST" });
    expect((db.prepare("SELECT COUNT(*) AS n FROM issue_assignee_set").get() as { n: number }).n).toBe(0);
  });
});

describe("156 POST /__test__/backup-status", () => {
  it("giá trị đi qua queries.status; null và /reset về không lỗi; sai dạng → 400, giữ giá trị cũ", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: string) => (await app.request(`/__test__${path}`, { method: "POST", ...(body !== undefined ? { headers: { "content-type": "application/json" }, body } : {}) })).status;
    const seed = { reason: "ly_do_la", lastGoodAt: null, folder: "C:\\x\\backups" };
    expect(await post("/backup-status", JSON.stringify(seed))).toBe(200);
    expect(deps.queries.status.get().backup).toEqual(seed);
    for (const bad of ["{", "", JSON.stringify({ reason: "x" }), JSON.stringify({ ...seed, extra: 1 })]) expect(await post("/backup-status", bad)).toBe(400);
    expect(deps.queries.status.get().backup).toEqual(seed);
    expect(await post("/backup-status", "null")).toBe(200);
    expect(deps.queries.status.get().backup).toBeNull();
    await post("/backup-status", JSON.stringify(seed));
    await post("/reset");
    expect(deps.queries.status.get().backup).toBeNull();
  });
});
