import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import { vnDateOf, type VnDate } from "../../../../../shared/vn-date.ts";
import type { SlackGateway } from "../../../shared/ports/slack-gateway.port.ts";
import { mergeChannels, type CatchupChannel, type WorkspaceChannels } from "../domain/channel-list.ts";
import { MAX_SELECTED_CHANNELS } from "../domain/channel-selection.ts";
import { resolveSelection, selectionInputProblem, type MemoSelection, type MemoSelectionInput, type SelectionChannelProblem, type SelectionInputProblem } from "../domain/memo-selection.ts";
import { slackCallRefusal } from "../domain/slack-connection.ts";
import { MAX_RANGE_DAYS } from "../domain/vn-date-window.ts";
import type { AllowedWorkspaceRepository } from "./allowed-workspace-repository.port.ts";
import { catchupLine } from "./catchup-line.ts";
import { listChannels } from "./list-channels.ts";
import type { SlackCredentials } from "./slack-credentials.ts";
import { SlackCallBudget, type Wait } from "./slack-retry.ts";

/** Trần thời gian lấy danh sách channel của mọi workspace: người dùng đang chờ trên màn hình. */
export const CHANNEL_LIST_DEADLINE_MS = 20_000;

export type ChannelSourceFailure =
  | { readonly state: "failed"; readonly reason: "slack_unreachable" | "slack_error" | "timeout" | "too_many_channels" }
  | { readonly state: "failed"; readonly reason: "slack_rate_limited"; readonly retryAfterSec: number | null };

/** Vì sao chưa có channel của một workspace. */
export type UnavailableChannelSource = { readonly state: "not_connected" } | { readonly state: "needs_reentry" } | ChannelSourceFailure;

/** Một workspace trong danh sách của admin: đã lấy được channel, hoặc vì sao chưa. */
export type ChannelSource = { readonly workspaceId: number; readonly name: string } & ({ readonly state: "ready" } | UnavailableChannelSource);

export interface ChannelListView {
  readonly sources: readonly ChannelSource[];
  readonly channels: readonly CatchupChannel[];
  readonly limits: { readonly maxChannels: number; readonly maxRangeDays: number; readonly today: VnDate };
}

export type SelectionProblem =
  | SelectionInputProblem
  | SelectionChannelProblem
  | { readonly reason: "workspace_not_found"; readonly workspaceId: number }
  | { readonly reason: "workspace_unavailable"; readonly workspaceId: number; readonly source: UnavailableChannelSource };

export type CheckSelectionResult = { readonly ok: true; readonly selection: MemoSelection } | { readonly ok: false; readonly problem: SelectionProblem };

export interface CatchupChannelsDeps {
  readonly credentials: Pick<SlackCredentials, "forUser" | "reportFailure">;
  readonly workspaces: Pick<AllowedWorkspaceRepository, "list">;
  readonly slack: Pick<SlackGateway, "listMyChannels">;
  readonly clock: Clock;
  readonly wait: Wait;
  /** Mốc ms đơn điệu. */
  readonly now: () => number;
  /** Báo danh sách channel không đọc được (221): route vẫn trả 200, hoặc 422 như người dùng chọn sai. */
  readonly errors?: ErrorReporter;
  /** Chỉ nhận dòng dựng từ `catchupLine`. */
  readonly log: (line: string) => void;
}

interface CallOptions {
  readonly signal?: AbortSignal;
}

type Loaded = { readonly kind: "ready"; readonly list: WorkspaceChannels } | { readonly kind: "unavailable"; readonly source: UnavailableChannelSource } | { readonly kind: "not_found" };

/**
 * Danh sách channel của chính người gọi ở mọi workspace đã kết nối, và kiểm lựa chọn trước khi tạo memo (175; 176 gọi `checkSelection`).
 * Luôn hỏi Slack lại, không cache: channel vừa rời khỏi thì không chọn được nữa. Một workspace hỏng không chặn workspace khác.
 */
export class CatchupChannels {
  constructor(private readonly deps: CatchupChannelsDeps) {}

  async list(userId: number, opts: CallOptions = {}): Promise<ChannelListView> {
    const workspaces = this.deps.workspaces.list();
    const loaded = await this.load(userId, workspaces.map((w) => w.id), opts);
    const sources = workspaces.flatMap(({ id, name }): readonly ChannelSource[] => {
      const at = loaded.get(id);
      // Workspace vừa bị admin xoá trong lúc đang đọc: không còn là nguồn.
      if (at === undefined || at.kind === "not_found") return [];
      return [{ workspaceId: id, name, ...(at.kind === "ready" ? { state: "ready" } : at.source) }];
    });
    return {
      sources,
      channels: mergeChannels(readyLists(loaded)),
      limits: { maxChannels: MAX_SELECTED_CHANNELS, maxRangeDays: MAX_RANGE_DAYS, today: vnDateOf(this.deps.clock.now()) },
    };
  }

  /** Sai số lượng hay ngày thì không gọi Slack; còn lại chỉ hỏi những workspace được chọn. */
  async checkSelection(userId: number, input: MemoSelectionInput, opts: CallOptions = {}): Promise<CheckSelectionResult> {
    const problem = selectionInputProblem(input, vnDateOf(this.deps.clock.now()));
    if (problem !== null) return { ok: false, problem };
    const wanted = new Set(input.channels.map((c) => c.workspaceId));
    const known = this.deps.workspaces.list().map((w) => w.id);
    const missing = [...wanted].find((id) => !known.includes(id));
    if (missing !== undefined) return { ok: false, problem: { reason: "workspace_not_found", workspaceId: missing } };
    const loaded = await this.load(userId, known.filter((id) => wanted.has(id)), opts);
    for (const [workspaceId, at] of loaded) {
      if (at.kind === "not_found") return { ok: false, problem: { reason: "workspace_not_found", workspaceId } };
      if (at.kind === "unavailable") return { ok: false, problem: { reason: "workspace_unavailable", workspaceId, source: at.source } };
    }
    return resolveSelection(input, mergeChannels(readyLists(loaded)));
  }

  /** Mỗi workspace một token và một hạn mức Slack riêng nên hỏi song song. Giữ thứ tự `ids`. */
  private async load(userId: number, ids: readonly number[], opts: CallOptions): Promise<ReadonlyMap<number, Loaded>> {
    const deadline = this.deps.now() + CHANNEL_LIST_DEADLINE_MS;
    const signal = opts.signal ?? new AbortController().signal;
    const entries = await Promise.all(ids.map(async (id) => [id, await this.loadOne(userId, id, deadline, signal)] as const));
    return new Map(entries);
  }

  private async loadOne(userId: number, workspaceId: number, deadline: number, signal: AbortSignal): Promise<Loaded> {
    const { credentials, slack, wait, now } = this.deps;
    const credential = credentials.forUser(userId, workspaceId);
    if (!credential.ok) return credential.reason === "workspace_not_found" ? { kind: "not_found" } : { kind: "unavailable", source: { state: credential.reason } };
    const budget = new SlackCallBudget({ wait, now, deadline, signal });
    const r = await listChannels(slack, credential.token, budget);
    if (r.kind === "ok") return { kind: "ready", list: { workspaceId, channels: r.value.channels } };
    if (r.kind === "failed") {
      credentials.reportFailure(credential, r.failure);
      const refusal = slackCallRefusal(r.failure);
      if (refusal.reason === "token_rejected") return { kind: "unavailable", source: { state: "needs_reentry" } };
      return this.failed(userId, workspaceId, refusal.reason === "slack_rate_limited" ? { state: "failed", ...refusal } : { state: "failed", reason: refusal.reason });
    }
    // Slack bảo chờ lâu hơn trần: nói đúng lý do và số giây thay vì "hết giờ".
    if (r.reason === "deadline" && budget.stats.rateLimited > 0) return this.failed(userId, workspaceId, { state: "failed", reason: "slack_rate_limited", retryAfterSec: budget.stats.maxRetryAfterSec });
    if (r.reason === "page_cap") return this.failed(userId, workspaceId, { state: "failed", reason: "too_many_channels" });
    const timeout: ChannelSourceFailure = { state: "failed", reason: "timeout" };
    // Người dùng đóng trang: không phải lỗi, không log.
    return r.reason === "aborted" ? { kind: "unavailable", source: timeout } : this.failed(userId, workspaceId, timeout);
  }

  private failed(userId: number, workspaceId: number, source: ChannelSourceFailure): Loaded {
    this.deps.log(catchupLine.channelsFailed(userId, workspaceId, source.reason));
    // Quá nhiều channel là giới hạn của app, không phải Slack hỏng.
    const kind = source.reason === "too_many_channels" ? "system" : "external";
    this.deps.errors?.report({ kind, tool: "slack-catchup", code: kind === "system" ? "channel_list_failed" : "slack_failed", detail: source.reason, userId });
    return { kind: "unavailable", source };
  }
}

const readyLists = (loaded: ReadonlyMap<number, Loaded>): readonly WorkspaceChannels[] => [...loaded.values()].flatMap((at) => (at.kind === "ready" ? [at.list] : []));
