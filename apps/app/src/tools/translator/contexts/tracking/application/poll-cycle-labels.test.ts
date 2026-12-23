import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import type { GitHubIssueSnapshot, ScanOptions } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { PollCycle, type PollProjectConfig } from "./poll-cycle.ts";

const PROJECT: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };
const issue = (nodeId: string, updatedAt: string): GitHubIssueSnapshot => ({
  nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: [], updatedAt, comments: [],
});

function env() {
  const db = openAppStorage({ path: ":memory:" });
  const github = new FakeGitHub();
  const repo = new SqliteTrackingRepository(db);
  const bus = new RecordingEventBus();
  const clock = new ControllableClock();
  const scanOptions: ScanOptions[] = [];
  const scan = github.scanProject.bind(github);
  github.scanProject = async (p, o) => {
    scanOptions.push(o);
    return scan(p, o);
  };
  const saved: string[] = [];
  const save = repo.saveLabelSet.bind(repo);
  repo.saveLabelSet = (id, set, at) => {
    saved.push(id);
    save(id, set, at);
  };
  const board = (issues: GitHubIssueSnapshot[], labels: Record<string, string[]>) =>
    github.load({ project: PROJECT, statusField: null, items: issues.map((i) => ({ kind: "issue" as const, issue: i })), labels });
  repo.ensureProject({ id: trackedProjectId(PROJECT), owner: PROJECT.owner, ownerType: PROJECT.ownerType, number: PROJECT.number });
  const run = () =>
    new PollCycle({
      github, repository: repo, unitOfWork: new SqliteUnitOfWork(db), publisher: bus, clock, project: PROJECT, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
    }).run();
  return { github, repo, bus, clock, scanOptions, saved, board, run };
}

describe("135 AC-7 PollCycle ghi tập label của lần quét", () => {
  it("poller quét với labels: true; lấy mốc ghi tập label mọi issue (kể cả rỗng), không event", async () => {
    const e = env();
    e.board([issue("I_a", "2026-12-01T01:00:00Z"), issue("I_b", "2026-12-01T02:00:00Z")], { I_a: ["bug", "ui"] });
    expect((await e.run()).status).toBe("BASELINE");
    expect(e.scanOptions.map((o) => o.labels)).toEqual([true]);
    expect(e.repo.getLabelSets(["I_a", "I_b"])).toEqual(
      new Map([
        ["I_a", { names: ["bug", "ui"], total: 2 }],
        ["I_b", { names: [], total: 0 }],
      ]),
    );
    expect(e.bus.published).toEqual([]);
  });

  it("chu kỳ sau chỉ ghi khi khác (tên, thứ tự, total); không đổi mốc; không event", async () => {
    const e = env();
    const issues = [issue("I_a", "2026-12-01T01:00:00Z"), issue("I_b", "2026-12-01T02:00:00Z")];
    e.board(issues, { I_a: ["bug", "ui"] });
    await e.run();
    const marks = [...e.repo.getIssues(["I_a", "I_b"]).values()].map((i) => i.ghUpdatedAt);
    e.saved.length = 0;

    e.clock.set("2026-12-01T04:00:00Z");
    expect((await e.run()).status).toBe("OK");
    expect(e.saved).toEqual([]);

    e.board(issues, { I_a: ["ui", "bug"], I_b: ["backend"] });
    e.clock.set("2026-12-01T05:00:00Z");
    expect((await e.run()).status).toBe("OK");
    expect(e.saved.sort()).toEqual(["I_a", "I_b"]);
    expect(e.repo.getLabelSets(["I_a", "I_b"])).toEqual(
      new Map([
        ["I_a", { names: ["ui", "bug"], total: 2 }],
        ["I_b", { names: ["backend"], total: 1 }],
      ]),
    );
    expect([...e.repo.getIssues(["I_a", "I_b"]).values()].map((i) => i.ghUpdatedAt)).toEqual(marks);
    expect(e.bus.published).toEqual([]);
  });

  it("issue của lần quét chưa có hàng (issue mới chưa lấy được chi tiết) thì không ghi tập label", async () => {
    const e = env();
    e.board([issue("I_a", "2026-12-01T01:00:00Z")], { I_a: ["bug"] });
    await e.run();
    e.github.fetchIssueDetails = async (ids) => ({ issues: [], missing: [...ids] });
    e.board([issue("I_a", "2026-12-01T01:00:00Z"), issue("I_new", "2026-12-01T03:30:00Z")], { I_a: ["bug"], I_new: ["ui"] });
    e.clock.set("2026-12-01T04:00:00Z");
    await e.run();
    expect(e.repo.getIssues(["I_new"]).has("I_new")).toBe(false);
    expect(e.repo.getLabelSets(["I_a", "I_new"])).toEqual(new Map([["I_a", { names: ["bug"], total: 1 }]]));
  });
});
