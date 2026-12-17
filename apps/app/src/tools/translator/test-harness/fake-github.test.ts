import { describe, expect, it } from "vitest";
import { GitHubFailure } from "../shared/ports/github-gateway.port.ts";
import { runGitHubGatewayContract } from "../shared/ports/testing/github-gateway.contract.ts";
import { FakeGitHub, SCAN_PAGE_SIZE } from "./fakes.ts";
import { issue } from "../shared/ports/testing/github-gateway.contract.ts";

runGitHubGatewayContract("FakeGitHub", {
  create: (fixture) => {
    const fake = new FakeGitHub();
    fake.load(fixture);
    return fake;
  },
});

describe("FakeGitHub.checkAccess (009)", () => {
  it("chịu failNext: ném GitHubFailure đúng mã rồi trở lại bình thường (đếm cả checkAccess)", async () => {
    const fake = new FakeGitHub();
    fake.failNext(1, "not_authenticated");
    await expect(fake.checkAccess()).rejects.toMatchObject({ reason: "not_authenticated" });
    await expect(fake.checkAccess()).resolves.toEqual({ login: "fake-user" });
  });
});

describe("FakeGitHub (harness) 054a: quan hệ cha/con của seedBoard", () => {
  const P1 = { owner: "fake", ownerType: "org" as const, number: 1 };
  const P2 = { owner: "fake", ownerType: "org" as const, number: 2 };
  const REL = { statusField: null, assignees: false, relations: true } as const;
  const rel = async (fake: FakeGitHub, project: typeof P1, nodeId: string) =>
    (await fake.scanProject(project, REL)).issues.find((i) => i.nodeId === nodeId)?.relations;

  it("tra cha/con qua mọi board đã nạp; issue onBoard false giữ state (mặc định OPEN); id không có ở đâu → null", async () => {
    const fake = new FakeGitHub();
    fake.seedBoard(P1, {
      title: "P1",
      issues: [
        { ...issue("I_A", { number: 1 }), subIssues: ["I_X", "I_Q", "I_Y", "I_N"] },
        { ...issue("I_R", { number: 5 }) },
        { ...issue("I_X", { number: 10 }), onBoard: false },
        { ...issue("I_Y", { number: 11 }), onBoard: false, state: "CLOSED" },
      ],
    });
    fake.seedBoard(P2, { title: "P2", issues: [{ ...issue("I_Q", { number: 20 }), state: "CLOSED" }, { ...issue("I_S", { number: 21 }), subIssues: ["I_R"] }] });
    const a = await rel(fake, P1, "I_A");
    expect(a?.subIssues.total).toBe(4);
    expect(a?.subIssues.nodes.map((n) => n && [n.nodeId, n.number, n.state])).toEqual([["I_X", 10, "OPEN"], ["I_Q", 20, "CLOSED"], ["I_Y", 11, "CLOSED"], null]);
    expect((await rel(fake, P1, "I_R"))?.parent).toMatchObject({ nodeId: "I_S", number: 21 });
    expect((await rel(fake, P2, "I_Q"))?.parent).toMatchObject({ nodeId: "I_A" });
    // Issue ngoài board vẫn không nằm trong lần quét.
    expect((await fake.scanProject(P1, REL)).issues.map((i) => i.nodeId)).toEqual(["I_A", "I_R"]);
  });

  it("nạp lại board thay danh sách con (con cũ mất cha)", async () => {
    const fake = new FakeGitHub();
    fake.seedBoard(P1, { title: "P1", issues: [{ ...issue("I_A", { number: 1 }), subIssues: ["I_B"] }, issue("I_B", { number: 2 })] });
    expect((await rel(fake, P1, "I_B"))?.parent).toMatchObject({ nodeId: "I_A" });
    fake.seedBoard(P1, { title: "P1", issues: [{ ...issue("I_A", { number: 1 }), subIssues: [] }, issue("I_B", { number: 2 })] });
    expect(await rel(fake, P1, "I_B")).toEqual({ parent: null, subIssues: { total: 0, nodes: [] } });
    expect(await rel(fake, P1, "I_A")).toEqual({ parent: null, subIssues: { total: 0, nodes: [] } });
  });
});

describe("FakeGitHub (harness)", () => {
  it("seedIssues: comment mặc định [], board không có Status", async () => {
    const fake = new FakeGitHub();
    const { comments: _c, ...bare } = issue("I_x");
    fake.seedIssues([bare]);
    const details = await fake.fetchIssueDetails(["I_x"]);
    expect(details.issues[0]?.comments).toEqual([]);
    const scan = await fake.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: "Status", assignees: false, relations: false });
    expect(scan.issues.map((i) => i.nodeId)).toEqual(["I_x"]);
    expect(scan.statusField).toBe("missing");
  });

  it("105 AC-5: seedIssues lại cùng updatedAt chỉ đổi tập assignee; assignees true trả { logins, total } (logins tối đa 20)", async () => {
    const fake = new FakeGitHub();
    const P = { owner: "o", ownerType: "org" as const, number: 1 };
    fake.seedIssues([issue("I_x", { assignees: [] })]);
    expect((await fake.scanProject(P, { statusField: null, assignees: true, relations: false })).issues[0]?.assignees).toEqual({ logins: [], total: 0 });
    fake.seedIssues([issue("I_x", { assignees: ["Fake-User"] })]);
    const scan = await fake.scanProject(P, { statusField: null, assignees: true, relations: false });
    expect(scan.issues[0]).toMatchObject({ updatedAt: "2026-11-01T00:00:00Z", assignees: { logins: ["Fake-User"], total: 1 } });
    const many = Array.from({ length: 21 }, (_, i) => `u${i}`);
    fake.seedIssues([issue("I_x", { assignees: many })]);
    expect((await fake.scanProject(P, { statusField: null, assignees: true, relations: false })).issues[0]?.assignees).toEqual({ logins: many.slice(0, 20), total: 21 });
    expect((await fake.scanProject(P, { statusField: null, assignees: false, relations: false })).issues[0]?.assignees).toBeNull();
  });

  it("pages theo cỡ trang 100", async () => {
    const fake = new FakeGitHub();
    fake.seedIssues(Array.from({ length: 250 }, (_, i) => issue(`I_${i}`)));
    const scan = await fake.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: null, assignees: false, relations: false });
    expect(SCAN_PAGE_SIZE).toBe(100);
    expect(scan.issues).toHaveLength(250);
    expect(scan.pages).toBe(3);
  });

  it("reset xoá board", async () => {
    const fake = new FakeGitHub();
    fake.seedIssues([issue("I_x")]);
    fake.reset();
    expect((await fake.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: null, assignees: false, relations: false })).issues).toEqual([]);
  });

  it("seedIssues nhận state/status từng issue; mặc định OPEN và không status", async () => {
    const fake = new FakeGitHub();
    const { comments: _c, ...a } = issue("I_a");
    const { comments: _d, ...b } = issue("I_b");
    fake.seedIssues([a, { ...b, state: "CLOSED", status: "Done" }]);
    fake.fixture = { ...fake.fixture, statusField: { name: "Status", kind: "single_select", options: [{ name: "Done", optionId: "o1" }] } };
    const scan = await fake.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: "Status", assignees: false, relations: false });
    expect(scan.issues.map((i) => [i.nodeId, i.state, i.status?.name ?? null])).toEqual([
      ["I_a", "OPEN", null],
      ["I_b", "CLOSED", "Done"],
    ]);
  });

  it("seedIssues onBoard:false: issue không trên board nhưng fetchIssueByNumber và fetchIssueDetails vẫn thấy", async () => {
    const fake = new FakeGitHub();
    const { comments: _c, ...a } = issue("I_a", { number: 1 });
    const { comments: _d, ...x } = issue("I_x", { number: 30 });
    fake.seedIssues([a, { ...x, onBoard: false }]);
    const scan = await fake.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: null, assignees: false, relations: false });
    expect(scan.issues.map((i) => i.nodeId)).toEqual(["I_a"]);
    expect((await fake.fetchIssueByNumber({ repo: "acme/web", number: 30 }))?.nodeId).toBe("I_x");
    expect((await fake.fetchIssueDetails(["I_x"])).issues).toHaveLength(1);
  });

  it("failNext(count, reason): count lần gọi kế tiếp (mọi method) ném GitHubFailure, rồi trở lại bình thường", async () => {
    const fake = new FakeGitHub();
    fake.seedIssues([]);
    fake.failNext(2, "not_authenticated");
    await expect(fake.fetchIssueByNumber({ repo: "a/b", number: 1 })).rejects.toMatchObject({ name: "GitHubFailure", reason: "not_authenticated" });
    await expect(fake.scanProject({ owner: "o", ownerType: "org", number: 1 }, { statusField: null, assignees: false, relations: false })).rejects.toBeInstanceOf(GitHubFailure);
    await expect(fake.fetchIssueByNumber({ repo: "a/b", number: 1 })).resolves.toBeNull();
  });

  it("fetchIssueByNumber so repo không phân biệt hoa thường (như GitHub)", async () => {
    const fake = new FakeGitHub();
    const { comments: _c, ...a } = issue("I_a", { number: 5 });
    fake.seedIssues([a]);
    expect((await fake.fetchIssueByNumber({ repo: "ACME/Web", number: 5 }))?.nodeId).toBe("I_a");
  });

  it("reset xoá lỗi đã nạp", async () => {
    const fake = new FakeGitHub();
    fake.failNext(5, "network");
    fake.reset();
    await expect(fake.fetchIssueDetails([])).resolves.toEqual({ issues: [], missing: [] });
  });
});

describe("FakeGitHub nhiều board (013a AC-16)", () => {
  const P1 = { owner: "fake", ownerType: "org" as const, number: 1 };
  const P2 = { owner: "fake", ownerType: "org" as const, number: 2 };
  const P3 = { owner: "fake", ownerType: "org" as const, number: 3 };
  const bare = (id: string, n: number) => {
    const { comments: _c, ...rest } = issue(id, { number: n });
    return rest;
  };

  it("mỗi project một board và một tên; seedIssues là board của fake/1; board chưa nạp là rỗng", async () => {
    const fake = new FakeGitHub();
    fake.seedIssues([bare("I_a", 1)]);
    fake.seedBoard(P2, { title: "Bảng thứ hai", issues: [bare("I_b", 2)] });
    const s1 = await fake.scanProject(P1, { statusField: null, assignees: false, relations: false });
    const s2 = await fake.scanProject(P2, { statusField: null, assignees: false, relations: false });
    const s3 = await fake.scanProject(P3, { statusField: null, assignees: false, relations: false });
    expect([s1.title, s1.issues.map((i) => i.nodeId)]).toEqual(["Fake Project", ["I_a"]]);
    expect([s2.title, s2.issues.map((i) => i.nodeId)]).toEqual(["Bảng thứ hai", ["I_b"]]);
    expect([s3.title, s3.issues]).toEqual([null, []]);
  });

  it("seedBoard cho fake/1 ghi vào board mặc định với tên của nó", async () => {
    const fake = new FakeGitHub();
    fake.seedBoard(P1, { title: "Tên khác", issues: [bare("I_a", 1)] });
    expect((await fake.scanProject(P1, { statusField: null, assignees: false, relations: false })).title).toBe("Tên khác");
    fake.seedIssues([]);
    expect((await fake.scanProject(P1, { statusField: null, assignees: false, relations: false })).title).toBe("Fake Project");
  });

  it("statusOptions đặt field Status, bỏ qua thì giữ field cũ của project đó; Status riêng từng board", async () => {
    const fake = new FakeGitHub();
    fake.seedBoard(P2, { title: "B", issues: [], statusOptions: ["Doing", "Done"] });
    fake.seedBoard(P2, { title: "B", issues: [{ ...bare("I_a", 1), status: "Done" }] });
    fake.seedBoard(P1, { title: "A", issues: [{ ...bare("I_a", 1), status: "Done" }] });
    const s2 = await fake.scanProject(P2, { statusField: "Status", assignees: false, relations: false });
    expect(s2.statusField).toBe("found");
    expect(s2.issues[0]?.status?.name).toBe("Done");
    expect((await fake.scanProject(P1, { statusField: "Status", assignees: false, relations: false })).statusField).toBe("missing");
  });

  it("fetchIssueDetails và fetchIssueByNumber thấy issue của mọi board; reset xoá board", async () => {
    const fake = new FakeGitHub();
    fake.seedIssues([bare("I_a", 1)]);
    fake.seedBoard(P2, { title: "B", issues: [bare("I_b", 2)] });
    expect((await fake.fetchIssueDetails(["I_a", "I_b"])).issues.map((i) => i.nodeId)).toEqual(["I_a", "I_b"]);
    expect((await fake.fetchIssueByNumber({ repo: "acme/web", number: 2 }))?.nodeId).toBe("I_b");
    fake.reset();
    expect((await fake.scanProject(P2, { statusField: null, assignees: false, relations: false })).issues).toEqual([]);
    expect((await fake.fetchIssueDetails(["I_b"])).missing).toEqual(["I_b"]);
  });
});

describe("FakeGitHub.describeProject (013b AC-3)", () => {
  const P = (number: number) => ({ owner: "fake", ownerType: "org" as const, number });

  it("tồn tại: org:fake/1 và board đã seedBoard; org:fake/9 chưa nạp -> project_not_found", async () => {
    const fake = new FakeGitHub();
    fake.seedBoard(P(2), { title: "Bảng thứ hai", issues: [], statusOptions: ["未着手", "完了"] });
    expect((await fake.describeProject(P(1))).title).toBe("Fake Project");
    const two = await fake.describeProject(P(2));
    expect(two.title).toBe("Bảng thứ hai");
    expect(two.singleSelectFields).toEqual([{ name: "Status", options: [{ name: "未着手" }, { name: "完了" }] }]);
    await expect(fake.describeProject(P(9))).rejects.toMatchObject({ reason: "project_not_found" });
    fake.reset();
    await expect(fake.describeProject(P(2))).rejects.toMatchObject({ reason: "project_not_found" });
  });

  it("chịu failNext", async () => {
    const fake = new FakeGitHub();
    fake.failNext(1, "network");
    await expect(fake.describeProject(P(1))).rejects.toMatchObject({ reason: "network" });
    await expect(fake.describeProject(P(1))).resolves.toMatchObject({ itemCount: 0 });
  });
});

describe("FakeGitHub.findUser (104 AC-5, D-4)", () => {
  const P = { owner: "fake", ownerType: "org" as const, number: 1 };

  it("sau reset không biết login nào, kể cả fake-user; setUsers thay toàn bộ tập, so không phân biệt hoa thường", async () => {
    const fake = new FakeGitHub();
    fake.setUsers(["Fake-User"]);
    fake.reset();
    expect(await fake.findUser("fake-user")).toBeNull();
    fake.setUsers(["Fake-User", "dn-github"]);
    expect(await fake.findUser("FAKE-USER")).toEqual({ login: "Fake-User" });
    fake.setUsers(["dn-github"]);
    expect(await fake.findUser("fake-user")).toBeNull();
    expect(await fake.findUser("DN-GITHUB")).toEqual({ login: "dn-github" });
  });

  it("không chịu failNext: lỗi cài cho poller vẫn còn cho scanProject", async () => {
    const fake = new FakeGitHub();
    fake.failNext(1, "network");
    await expect(fake.findUser("x")).resolves.toBeNull();
    await expect(fake.scanProject(P, { statusField: null, assignees: false, relations: false })).rejects.toMatchObject({ name: "GitHubFailure", reason: "network" });
    await expect(fake.scanProject(P, { statusField: null, assignees: false, relations: false })).resolves.toMatchObject({ issues: [] });
  });

  it("failNextUserLookup: ném đúng số lần rồi trở lại; không làm method khác lỗi; userLookups đếm mọi lần gọi", async () => {
    const fake = new FakeGitHub();
    fake.setUsers(["a"]);
    fake.failNextUserLookup(1, "timeout");
    await expect(fake.scanProject(P, { statusField: null, assignees: false, relations: false })).resolves.toMatchObject({ issues: [] });
    const err = await fake.findUser("a").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubFailure);
    expect(err).toMatchObject({ reason: "timeout" });
    expect(await fake.findUser("a")).toEqual({ login: "a" });
    expect(fake.userLookups).toBe(2);
    fake.failNextUserLookup(3, "network");
    fake.reset();
    expect(fake.userLookups).toBe(0);
    expect(await fake.findUser("a")).toBeNull();
  });
});
