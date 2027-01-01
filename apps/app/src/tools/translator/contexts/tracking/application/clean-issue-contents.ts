import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { GitHubFailure, type GitHubGateway, type IssueState } from "../../../shared/ports/github-gateway.port.ts";
import { cacheCutoff, cleanupCutoff, isStillClosed } from "../domain/content-cleanup.ts";
import { titleContentId } from "../domain/content.ts";
import type { CachedTranslations } from "./cached-translations.port.ts";
import type { CleanupRun, ContentCleanupStore } from "./content-cleanup-store.port.ts";
import type { FindCleanableIssues } from "./find-cleanable-issues.ts";
import type { IssueTranslations } from "./issue-translations.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Số issue dọn trong một transaction; giữa hai lô app được trả lời request. */
export const CLEANUP_BATCH = 50;
/** Số issue hỏi GitHub một lần. */
export const CLEANUP_ASK_BATCH = 100;
/** Số khoá của bộ đệm bản dịch xoá trong một transaction (231). */
export const CLEANUP_CACHE_BATCH = 200;

export interface CleanIssueContentsDeps {
  readonly finder: FindCleanableIssues;
  readonly store: ContentCleanupStore;
  readonly repository: TrackingRepository;
  readonly translations: IssueTranslations;
  readonly cache: CachedTranslations;
  readonly github: Pick<GitHubGateway, "fetchIssueStates">;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
  /** Nhường lượt giữa hai lô. Mặc định `setImmediate`. */
  readonly yieldTurn?: () => Promise<void>;
}

type Asked = Pick<CleanupRun, "unconfirmed" | "githubFailed">;
type Total = { -readonly [K in "cleaned" | "bytes" | "cacheEntries" | "cacheBytes"]: CleanupRun[K] };

const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function* batches<T>(items: readonly T[], size: number): Generator<readonly T[]> {
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size);
}

/**
 * Một lượt dọn nội dung issue đã đóng (230, ADR-0089). Chưa bật thì không đọc, không xoá gì. Mỗi lô một transaction, và trong đó xét lại từ đầu: luật còn
 * bật không, issue còn đủ điều kiện không. Issue app không còn quét thì chỉ dọn khi GitHub vừa xác nhận còn đóng; GitHub không trả lời thì giữ.
 * (231) Lượt đó xoá luôn bản dịch cũ trong bộ đệm, khi admin đã xem trước phần này.
 * Không chạy chồng: gọi khi đang chạy thì nhận lại lượt đó; admin đổi số ngày, hay tắt rồi bật lại, giữa chừng thì lượt đó làm lại trước khi kết thúc.
 */
export class CleanIssueContents {
  private inFlight: Promise<CleanupRun | null> | null = null;
  private stopped = false;

  constructor(private readonly deps: CleanIssueContentsDeps) {}

  isRunning(): boolean {
    return this.inFlight !== null;
  }

  /** Không mở transaction nào nữa (app đang tắt); lô đang dở đã nằm gọn trong một lượt đồng bộ. */
  stop(): void {
    this.stopped = true;
  }

  /** `null` = đang tắt, hoặc app đang tắt giữa chừng. */
  run(): Promise<CleanupRun | null> {
    this.inFlight ??= Promise.resolve()
      .then(() => this.runOnce())
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }

  private async runOnce(): Promise<CleanupRun | null> {
    const { store, unitOfWork, clock } = this.deps;
    let rule = this.stopped ? null : store.rule();
    if (rule === null) return null;
    const startedAt = clock.now().toISOString();
    const total: Total = { cleaned: 0, bytes: 0, cacheEntries: 0, cacheBytes: 0 };
    let asked: Asked = { unconfirmed: 0, githubFailed: null };
    while (rule !== null) {
      await this.cleanCache(rule.afterDays, total);
      if (this.stopped) return null;
      asked = await this.pass(rule.afterDays, total);
      if (this.stopped) return null;
      const now = store.rule();
      rule = now?.enabledAt === rule.enabledAt && now.afterDays === rule.afterDays ? null : now;
    }
    const run = { startedAt, finishedAt: clock.now().toISOString(), ...total, ...asked };
    unitOfWork.run(() => store.saveRun(run));
    return run;
  }

  /** Xoá bản dịch cũ trong bộ đệm (231). Trước mỗi lô đọc lại luật: vừa tắt thì thôi, vừa nâng số ngày thì theo số mới. */
  private async cleanCache(afterDays: number, total: Total): Promise<void> {
    const { store, cache, unitOfWork, clock } = this.deps;
    if (store.rule()?.includesCache !== true) return;
    for (const keys of batches(cache.listOlder(cacheCutoff(afterDays, clock.now())), CLEANUP_CACHE_BATCH)) {
      if (this.stopped) return;
      const deleted = unitOfWork.run(() => {
        const rule = store.rule();
        return rule?.includesCache === true ? cache.deleteOlder(keys, cacheCutoff(rule.afterDays, clock.now())) : null;
      });
      if (deleted === null) return;
      total.cacheEntries += deleted.entries;
      total.cacheBytes += deleted.bytes;
      await (this.deps.yieldTurn ?? nextTurn)();
    }
  }

  /** Dọn mọi issue đủ điều kiện theo một số ngày, cộng dồn vào `total`. */
  private async pass(afterDays: number, total: Total): Promise<Asked> {
    const { finder, store, github, unitOfWork, clock } = this.deps;
    const { issues } = unitOfWork.run(() => finder.find(afterDays, clock.now()));
    const clean = async (ids: readonly string[], confirmed: ReadonlyMap<string, IssueState> | null): Promise<void> => {
      for (const batch of batches(ids, CLEANUP_BATCH)) {
        if (this.stopped) return;
        const done = this.cleanBatch(batch, confirmed);
        total.cleaned += done.cleaned;
        total.bytes += done.bytes;
        await (this.deps.yieldTurn ?? nextTurn)();
      }
    };
    await clean(issues.filter((i) => !i.askGitHub).map((i) => i.issue.id), null);
    let unconfirmed = 0;
    for (const batch of batches(issues.filter((i) => i.askGitHub).map((i) => i.issue.id), CLEANUP_ASK_BATCH)) {
      if (this.stopped || store.rule() === null) break;
      let states: ReadonlyMap<string, IssueState>;
      try {
        states = new Map((await github.fetchIssueStates(batch)).issues.map((s) => [s.nodeId, s]));
      } catch (e) {
        if (e instanceof GitHubFailure) return { unconfirmed, githubFailed: e.reason };
        throw e;
      }
      const cutoff = cleanupCutoff(afterDays, clock.now());
      const closed = batch.filter((id) => isStillClosed(states.get(id), cutoff));
      unconfirmed += batch.length - closed.length;
      await clean(closed, states);
    }
    return { unconfirmed, githubFailed: null };
  }

  /** `confirmed`: GitHub vừa trả lời về các issue này; `null` = app tự biết vì đang quét. */
  private cleanBatch(batch: readonly string[], confirmed: ReadonlyMap<string, IssueState> | null): { cleaned: number; bytes: number } {
    const { finder, store, repository, translations, unitOfWork, publisher, clock } = this.deps;
    return unitOfWork.run(() => {
      const rule = store.rule();
      if (rule === null) return { cleaned: 0, bytes: 0 };
      const now = clock.now();
      const cutoff = cleanupCutoff(rule.afterDays, now);
      const ids = finder
        .find(rule.afterDays, now, batch)
        .issues.filter((i) => !i.askGitHub || isStillClosed(confirmed?.get(i.issue.id), cutoff))
        .map((i) => i.issue.id);
      if (ids.length === 0) return { cleaned: 0, bytes: 0 };
      const keptContentIds = ids.map(titleContentId);
      const bytes = [...repository.cleanableBytesOf(ids).values(), ...translations.bytesOf(ids, keptContentIds).values()].reduce((a, b) => a + b, 0);
      const occurredAt = now.toISOString();
      repository.cleanContents(ids, occurredAt);
      publisher.publish([{ type: "IssueContentsCleaned", issueIds: ids, keptContentIds, occurredAt }]);
      return { cleaned: ids.length, bytes };
    });
  }
}
