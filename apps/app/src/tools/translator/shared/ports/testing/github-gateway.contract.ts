import { describe, expect, it } from "vitest";
import type { FixtureItem, GitHubFixture } from "../../../test-harness/github-fixture.ts";
import type { GitHubCommentSnapshot, GitHubGateway, GitHubIssueSnapshot, ProjectRef, RelatedIssueRef } from "../github-gateway.port.ts";

/**
 * Bộ hợp đồng chung cho mọi `GitHubGateway` (ADR-0002, AC-9): `FakeGitHub` và `GhCliGateway` + fake gh
 * chạy cùng một bộ case trên cùng fixture. `create` dựng adapter đã nạp sẵn fixture.
 */
export const CONTRACT_PROJECT: ProjectRef = { owner: "acme", ownerType: "org", number: 3 };

const comment = (nodeId: string, author: string | null, body: string, createdAt: string): GitHubCommentSnapshot => ({
  nodeId,
  author,
  body,
  createdAt,
  updatedAt: createdAt,
});

export const JA_BODY = "再現手順:\n```ts\nconst x = 1;\n```\n[リンク](https://example.test/a) @tanaka 👍 修正お願いします";

export function issue(nodeId: string, patch: Partial<GitHubIssueSnapshot> = {}): GitHubIssueSnapshot {
  return {
    nodeId,
    repo: "acme/web",
    number: 1,
    url: `https://ghes.example.test/acme/web/issues/${patch.number ?? 1}`,
    title: "ログイン不具合",
    body: "本文",
    assignees: ["tanaka"],
    updatedAt: "2026-11-01T00:00:00Z",
    comments: [],
    ...patch,
  };
}

const CARD = (number: number, title: string) => ({ repo: "acme/web", number, url: `https://ghes.example.test/acme/web/issues/${number}`, title });

export const CONTRACT_TITLE = "開発ボード";

export const STATUS_OPTIONS = [
  { name: "In Progress", optionId: "opt_1" },
  { name: "Done", optionId: "opt_2" },
] as const;

export function contractFixture(): GitHubFixture {
  const items: FixtureItem[] = [
    { kind: "issue", issue: issue("I_open", { number: 1, updatedAt: "2026-11-03T00:00:00Z" }), itemUpdatedAt: "2026-11-09T00:00:00Z", status: "In Progress" },
    { kind: "issue", issue: issue("I_closed", { number: 2, updatedAt: "2026-11-02T00:00:00Z" }), state: "CLOSED", status: "Done" },
    { kind: "issue", issue: issue("I_nostatus", { number: 3, updatedAt: "2026-11-01T00:00:00Z" }) },
    {
      kind: "issue",
      issue: issue("I_1", {
        number: 4,
        title: "日本語のタイトル 🙂",
        body: JA_BODY,
        updatedAt: "2026-11-04T00:00:00Z",
        comments: [
          comment("C_1", "suzuki", "確認しました\n```\ncode\n```", "2026-11-04T01:00:00Z"),
          comment("C_2", null, "削除されたユーザーのコメント", "2026-11-04T02:00:00Z"),
        ],
      }),
    },
    { kind: "pullRequest" },
    { kind: "pullRequest" },
    { kind: "draftIssue" },
    { kind: "inaccessible" },
  ];
  return {
    project: { ...CONTRACT_PROJECT, title: CONTRACT_TITLE },
    statusField: { name: "Status", kind: "single_select", options: STATUS_OPTIONS },
    items,
    extraIssues: [issue("I_off", { repo: "acme/api", number: 7, title: "ボード外", updatedAt: "2026-10-01T00:00:00Z", comments: [comment("C_off", "sato", "外のコメント", "2026-10-01T01:00:00Z")] })],
  };
}

const manyComments = (n: number): GitHubCommentSnapshot[] =>
  Array.from({ length: n }, (_, i) => comment(`C_${String(i).padStart(3, "0")}`, "suzuki", `コメント ${i}`, new Date(Date.UTC(2026, 10, 5, 0, 0, i)).toISOString()));

export function runGitHubGatewayContract(
  name: string,
  options: { create: (fixture: GitHubFixture) => GitHubGateway | Promise<GitHubGateway>; /** 054a: tạm tắt nhóm quan hệ (adapter chưa có). */ relations?: boolean },
): void {
  const make = async (patch: Partial<GitHubFixture> = {}) => options.create({ ...contractFixture(), ...patch });

  describe(`GitHubGateway contract: ${name}`, () => {
    it("scanProject trả tên project (ProjectV2.title)", async () => {
      const scan = await (await make()).scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
      expect(scan.title).toBe(CONTRACT_TITLE);
    });

    it("scanProject trả state và status, không áp quy tắc close, mốc là Issue.updatedAt", async () => {
      const scan = await (await make()).scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
      expect(scan.statusField).toBe("found");
      expect(scan.issues).toEqual([
        { nodeId: "I_open", updatedAt: "2026-11-03T00:00:00Z", state: "OPEN", ...CARD(1, "ログイン不具合"), status: { name: "In Progress", optionId: "opt_1" }, assignees: null, relations: null },
        { nodeId: "I_closed", updatedAt: "2026-11-02T00:00:00Z", state: "CLOSED", ...CARD(2, "ログイン不具合"), status: { name: "Done", optionId: "opt_2" }, assignees: null, relations: null },
        { nodeId: "I_nostatus", updatedAt: "2026-11-01T00:00:00Z", state: "OPEN", ...CARD(3, "ログイン不具合"), status: null, assignees: null, relations: null },
        { nodeId: "I_1", updatedAt: "2026-11-04T00:00:00Z", state: "OPEN", ...CARD(4, "日本語のタイトル 🙂"), status: null, assignees: null, relations: null },
      ]);
      expect(scan.pages).toBe(1);
    });

    it("105 AC-5: scanProject assignees true → stamp có { logins, total } như GitHub trả; false → null", async () => {
      const fixture = contractFixture();
      const items = fixture.items.map((it) =>
        it.kind === "issue" && it.issue.nodeId === "I_open" ? { ...it, issue: { ...it.issue, assignees: ["Fake-User", "dn-github"] } } : it,
      );
      const gw = await make({ items });
      const withA = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: false });
      expect(withA.issues.map((i) => [i.nodeId, i.assignees])).toEqual([
        ["I_open", { logins: ["Fake-User", "dn-github"], total: 2 }],
        ["I_closed", { logins: ["tanaka"], total: 1 }],
        ["I_nostatus", { logins: ["tanaka"], total: 1 }],
        ["I_1", { logins: ["tanaka"], total: 1 }],
      ]);
      const without = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
      expect(without.issues.map((i) => i.assignees)).toEqual([null, null, null, null]);
    });

    it("135 AC-6: scanProject labels true → stamp có { names, total } như GitHub trả (20 tên đầu); vắng/false → không có labels", async () => {
      const many = Array.from({ length: 21 }, (_, i) => `L${String(i).padStart(2, "0")}`);
      const gw = await make({ labels: { I_open: ["バグ", "frontend"], I_closed: many } });
      const withL = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false, labels: true });
      expect(withL.issues.map((i) => [i.nodeId, i.labels])).toEqual([
        ["I_open", { names: ["バグ", "frontend"], total: 2 }],
        ["I_closed", { names: many.slice(0, 20), total: 21 }],
        ["I_nostatus", { names: [], total: 0 }],
        ["I_1", { names: [], total: 0 }],
      ]);
      const without = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
      expect(without.issues.map((i) => "labels" in i)).toEqual([false, false, false, false]);
      const off = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: true, relations: false, labels: false });
      expect(off.issues.map((i) => "labels" in i)).toEqual([false, false, false, false]);
    });

    it("scanProject đếm PR, draft, item không có quyền vào skipped", async () => {
      const scan = await (await make()).scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
      expect(scan.skipped).toEqual({ pullRequest: 2, draftIssue: 1, inaccessible: 1 });
    });

    it("tên field không có trong project -> missing, mọi status null", async () => {
      const scan = await (await make()).scanProject(CONTRACT_PROJECT, { statusField: "Trạng thái", assignees: false, relations: false });
      expect(scan.statusField).toBe("missing");
      expect(scan.issues.map((i) => i.status)).toEqual([null, null, null, null]);
    });

    it("field Status kiểu text -> not_single_select, mọi status null", async () => {
      const scan = await (await make({ statusField: { name: "Status", kind: "text", options: [] } })).scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
      expect(scan.statusField).toBe("not_single_select");
      expect(scan.issues.map((i) => i.status)).toEqual([null, null, null, null]);
    });

    it("statusField null -> not_requested, mọi status null, state vẫn trả", async () => {
      const scan = await (await make()).scanProject(CONTRACT_PROJECT, { statusField: null, assignees: false, relations: false });
      expect(scan.statusField).toBe("not_requested");
      expect(scan.issues.map((i) => i.status)).toEqual([null, null, null, null]);
      expect(scan.issues.find((i) => i.nodeId === "I_closed")?.state).toBe("CLOSED");
    });

    it("fetchIssueDetails giữ nguyên tiếng Nhật, code block, link, emoji; comment tăng dần; ghost là null", async () => {
      const details = await (await make()).fetchIssueDetails(["I_1"]);
      expect(details.missing).toEqual([]);
      expect(details.issues).toEqual([(contractFixture().items[3] as Extract<FixtureItem, { kind: "issue" }>).issue]);
      const snap = details.issues[0]!;
      expect(snap.title).toBe("日本語のタイトル 🙂");
      expect(snap.body).toBe(JA_BODY);
      expect(snap.comments.map((c) => c.author)).toEqual(["suzuki", null]);
    });

    it("id không còn đọc được vào missing, phần còn lại vẫn trả", async () => {
      const details = await (await make()).fetchIssueDetails(["I_1", "I_gone"]);
      expect(details.issues.map((i) => i.nodeId)).toEqual(["I_1"]);
      expect(details.missing).toEqual(["I_gone"]);
    });

    it("fetchIssueDetails([]) trả rỗng", async () => {
      expect(await (await make()).fetchIssueDetails([])).toEqual({ issues: [], missing: [] });
    });

    it("230: fetchIssueStates trả trạng thái và mốc, không kèm nội dung; id lặp một lần, id không đọc được vào missing", async () => {
      const gateway = await make({ extraIssues: [issue("I_off", { number: 90, updatedAt: "2026-11-07T00:00:00Z" }), issue("I_off2", { number: 91 })], extraIssueStates: { I_off: "CLOSED" } });
      expect(await gateway.fetchIssueStates(["I_closed", "I_open", "I_gone", "I_off", "I_off2", "I_open"])).toEqual({
        issues: [
          { nodeId: "I_closed", state: "CLOSED", updatedAt: "2026-11-02T00:00:00Z" },
          { nodeId: "I_open", state: "OPEN", updatedAt: "2026-11-03T00:00:00Z" },
          { nodeId: "I_off", state: "CLOSED", updatedAt: "2026-11-07T00:00:00Z" },
          { nodeId: "I_off2", state: "OPEN", updatedAt: "2026-11-01T00:00:00Z" },
        ],
        missing: ["I_gone"],
      });
      expect(await gateway.fetchIssueStates([])).toEqual({ issues: [], missing: [] });
    });

    it("fetchIssueByNumber trả snapshot đủ trường của issue trên board (tiếng Nhật, code block, ghost là null)", async () => {
      const found = await (await make()).fetchIssueByNumber({ repo: "acme/web", number: 4 });
      expect(found).toEqual((contractFixture().items[3] as Extract<FixtureItem, { kind: "issue" }>).issue);
    });

    it("fetchIssueByNumber trả cả issue CLOSED (không áp quy tắc close)", async () => {
      const found = await (await make()).fetchIssueByNumber({ repo: "acme/web", number: 2 });
      expect(found?.nodeId).toBe("I_closed");
    });

    it("fetchIssueByNumber trả issue tồn tại nhưng không nằm trên board", async () => {
      const found = await (await make()).fetchIssueByNumber({ repo: "acme/api", number: 7 });
      expect(found?.nodeId).toBe("I_off");
      expect(found?.repo).toBe("acme/api");
      expect(found?.comments.map((c) => c.nodeId)).toEqual(["C_off"]);
    });

    it("fetchIssueByNumber: comment > 100 trả đủ, theo createdAt", async () => {
      const big = issue("I_big", { number: 50, comments: manyComments(230) });
      const found = await (await make({ items: [{ kind: "issue", issue: big }] })).fetchIssueByNumber({ repo: "acme/web", number: 50 });
      expect(found?.comments).toHaveLength(230);
      expect(found?.comments.map((c) => c.nodeId)).toEqual(big.comments.map((c) => c.nodeId));
    });

    it("fetchIssueByNumber: repo không có, số không có (hoặc là PR) → null", async () => {
      const gateway = await make();
      expect(await gateway.fetchIssueByNumber({ repo: "acme/none", number: 4 })).toBeNull();
      expect(await gateway.fetchIssueByNumber({ repo: "acme/web", number: 999 })).toBeNull();
    });

    it("checkAccess trả login của tài khoản đang dùng (009)", async () => {
      expect(await (await make()).checkAccess()).toEqual({ login: "fake-user" });
    });

    describe("describeProject (013b AC-3)", () => {
      const BOARD_TITLE = "案件ボード <b>2</b>";
      const webIssue = (n: number) => ({ kind: "issue" as const, issue: issue(`I_web_${n}`, { number: n }) });
      const describeFixture = (patch: Partial<GitHubFixture> = {}): Partial<GitHubFixture> => ({
        project: { ...CONTRACT_PROJECT, title: BOARD_TITLE },
        statusField: { name: "Status", kind: "single_select", options: [{ name: "未着手", optionId: "o1" }, { name: "対応中", optionId: "o2" }, { name: "完了", optionId: "o3" }] },
        items: [
          webIssue(1),
          webIssue(2),
          { kind: "issue", issue: issue("I_api_1", { repo: "acme/api", number: 5 }) },
          { kind: "pullRequest" },
          { kind: "draftIssue" },
          { kind: "inaccessible" },
        ],
        ...patch,
      });

      it("trả tên nguyên văn, field single select theo thứ tự, itemCount, mẫu repo; PR/draft không vào repos hay inaccessible", async () => {
        const description = await (await make(describeFixture())).describeProject(CONTRACT_PROJECT);
        expect(description).toEqual({
          title: BOARD_TITLE,
          singleSelectFields: [{ name: "Status", options: [{ name: "未着手" }, { name: "対応中" }, { name: "完了" }] }],
          itemCount: 6,
          sample: {
            items: 6,
            repos: [
              { repo: "acme/web", issues: 2 },
              { repo: "acme/api", issues: 1 },
            ],
            inaccessible: 1,
          },
        });
      });

      it("field Status kiểu text -> singleSelectFields rỗng", async () => {
        const description = await (await make(describeFixture({ statusField: { name: "Status", kind: "text", options: [] } }))).describeProject(CONTRACT_PROJECT);
        expect(description.singleSelectFields).toEqual([]);
        expect(description.itemCount).toBe(6);
      });

      it("board không có item -> itemCount 0, mẫu rỗng", async () => {
        const description = await (await make(describeFixture({ items: [] }))).describeProject(CONTRACT_PROJECT);
        expect(description.itemCount).toBe(0);
        expect(description.sample).toEqual({ items: 0, repos: [], inaccessible: 0 });
      });

      it("board 150 item -> itemCount 150, mẫu chỉ 100 item đầu", async () => {
        const items: FixtureItem[] = Array.from({ length: 150 }, (_, i) => webIssue(i + 1));
        const description = await (await make(describeFixture({ items }))).describeProject(CONTRACT_PROJECT);
        expect(description.itemCount).toBe(150);
        expect(description.sample).toEqual({ items: 100, repos: [{ repo: "acme/web", issues: 100 }], inaccessible: 0 });
      });

      it("repo cùng số issue sắp theo tên tăng dần", async () => {
        const items: FixtureItem[] = [
          { kind: "issue", issue: issue("I_z", { repo: "acme/zeta", number: 1 }) },
          { kind: "issue", issue: issue("I_a", { repo: "acme/alpha", number: 1 }) },
        ];
        const description = await (await make(describeFixture({ items }))).describeProject(CONTRACT_PROJECT);
        expect(description.sample.repos.map((r) => r.repo)).toEqual(["acme/alpha", "acme/zeta"]);
      });

      it("project không có -> GitHubFailure project_not_found", async () => {
        const gateway = await make(describeFixture());
        await expect(gateway.describeProject({ ...CONTRACT_PROJECT, number: 99 })).rejects.toMatchObject({ name: "GitHubFailure", reason: "project_not_found" });
      });
    });

    describe("findUser (104 AC-5)", () => {
      it("login có trong users (khác hoa thường) → login như trong users; không có → null", async () => {
        const gateway = await make({ users: ["ZZ-User"] });
        expect(await gateway.findUser("zz-user")).toEqual({ login: "ZZ-User" });
        expect(await gateway.findUser("ZZ-USER")).toEqual({ login: "ZZ-User" });
        expect(await gateway.findUser("khong-co")).toBeNull();
      });
    });

    describe.runIf(options.relations !== false)("054a quan hệ cha/con (AC-8)", () => {
      const R = { statusField: "Status", assignees: true, relations: true } as const;
      const onBoard = (nodeId: string, number: number, patch: Partial<Extract<FixtureItem, { kind: "issue" }>> = {}): FixtureItem => ({
        kind: "issue",
        issue: issue(nodeId, { number, title: `課題 ${number}` }),
        ...patch,
      });
      const refOf = (nodeId: string, number: number, state: "OPEN" | "CLOSED" = "OPEN", repo = "acme/web"): RelatedIssueRef => ({
        nodeId,
        repo,
        number,
        url: `https://ghes.example.test/${repo}/issues/${number}`,
        title: `課題 ${number}`,
        state,
      });
      const relationsOf = async (gw: GitHubGateway, nodeId: string) => (await gw.scanProject(CONTRACT_PROJECT, R)).issues.find((i) => i.nodeId === nodeId)?.relations;

      it("relations false → mọi stamp relations null, subIssuePages 0", async () => {
        const gw = await make({ subIssues: { I_open: ["I_closed"] } });
        const scan = await gw.scanProject(CONTRACT_PROJECT, { statusField: "Status", assignees: false, relations: false });
        expect(scan.issues.map((i) => i.relations)).toEqual([null, null, null, null]);
        expect(scan.subIssuePages).toBe(0);
      });

      it("cha 3 con [trên board, ngoài board (CLOSED), không đọc được] → đúng thứ tự, đủ trường, có null; con trỏ về cha; issue không quan hệ rỗng", async () => {
        const gw = await make({
          items: [onBoard("I_P", 10), onBoard("I_K1", 11, { state: "CLOSED" }), onBoard("I_lone", 12)],
          extraIssues: [{ ...issue("I_K2", { repo: "acme/api", number: 13, title: "課題 13", url: "https://ghes.example.test/acme/api/issues/13" }) }],
          extraIssueStates: { I_K2: "CLOSED" },
          subIssues: { I_P: ["I_K1", "I_K2", "I_gone"] },
        });
        const scan = await gw.scanProject(CONTRACT_PROJECT, R);
        expect(scan.subIssuePages).toBe(0);
        const by = new Map(scan.issues.map((i) => [i.nodeId, i.relations]));
        expect(by.get("I_P")).toEqual({ parent: null, subIssues: { total: 3, nodes: [refOf("I_K1", 11, "CLOSED"), refOf("I_K2", 13, "CLOSED", "acme/api"), null] } });
        expect(by.get("I_K1")).toEqual({ parent: refOf("I_P", 10), subIssues: { total: 0, nodes: [] } });
        expect(by.get("I_lone")).toEqual({ parent: null, subIssues: { total: 0, nodes: [] } });
      });

      it("cha 55 con → nodes đủ 55 đúng thứ tự, total 55, subIssuePages 1", async () => {
        const kids = Array.from({ length: 55 }, (_, i) => `I_kid_${String(54 - i).padStart(2, "0")}`);
        const gw = await make({
          items: [onBoard("I_P", 1)],
          extraIssues: kids.map((id, i) => issue(id, { number: 100 + i, title: `課題 ${100 + i}` })),
          subIssues: { I_P: kids },
        });
        const scan = await gw.scanProject(CONTRACT_PROJECT, R);
        const rel = scan.issues.find((i) => i.nodeId === "I_P")?.relations;
        expect(rel?.subIssues.total).toBe(55);
        expect(rel?.subIssues.nodes.map((n) => n?.nodeId)).toEqual(kids);
        expect(rel?.subIssues.nodes[54]).toEqual(refOf(kids[54]!, 154));
        expect(scan.subIssuePages).toBe(1);
      });

      it("cây 3 tầng A → B → D: B có cha A và con [D]; D có cha B", async () => {
        const gw = await make({ items: [onBoard("I_A", 1), onBoard("I_B", 2), onBoard("I_D", 3)], subIssues: { I_A: ["I_B"], I_B: ["I_D"] } });
        expect(await relationsOf(gw, "I_B")).toEqual({ parent: refOf("I_A", 1), subIssues: { total: 1, nodes: [refOf("I_D", 3)] } });
        expect(await relationsOf(gw, "I_D")).toEqual({ parent: refOf("I_B", 2), subIssues: { total: 0, nodes: [] } });
      });
    });

    it("id lặp chỉ trả một lần", async () => {
      const details = await (await make()).fetchIssueDetails(["I_open", "I_open"]);
      expect(details.issues.map((i) => i.nodeId)).toEqual(["I_open"]);
    });
  });
}
