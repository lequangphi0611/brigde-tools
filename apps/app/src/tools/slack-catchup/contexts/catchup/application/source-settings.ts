import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { addWorkspaceRefusal, isEnterpriseDomain, parseWorkspaceName, type AddWorkspaceRefusal, type AllowedWorkspace } from "../domain/allowed-workspace.ts";
import { decodeGatewayConfirmation, encodeGatewayConfirmation, gatewayStatusOf, type GatewayStatus } from "../domain/gateway-confirmation.ts";
import { parseGatewayFingerprint } from "../domain/gateway-lock.ts";
import { parseSlackAllowedDomain, type SlackAllowedDomain } from "../domain/slack-workspace.ts";
import type { AllowedWorkspaceRepository } from "./allowed-workspace-repository.port.ts";
import { catchupLine } from "./catchup-line.ts";
import type { MemoRuns } from "./memo-runs.ts";
import type { CurrentAiGateway } from "./current-ai-gateway.port.ts";
import type { SlackConnectionRepository } from "./slack-connection-repository.port.ts";

/**
 * Cấu hình nguồn của Slack Catchup do admin đặt (173): domain Slack được phép, danh sách workspace, xác nhận gateway AI. Domain và xác
 * nhận ở `SettingStore` (không phải bí mật, không vào log); workspace ở bảng riêng. Kiểm và ghi trong một `UnitOfWork.run`.
 */
export const SLACK_DOMAIN_SETTING_KEY = "catchup.slackDomain";
export const GATEWAY_CONFIRMATION_SETTING_KEY = "catchup.gatewayConfirmation";

export interface SourceSettingsDeps {
  readonly settings: SettingStore;
  readonly workspaces: AllowedWorkspaceRepository;
  readonly connections: Pick<SlackConnectionRepository, "countForWorkspace" | "deleteForWorkspace">;
  readonly memoRuns: Pick<MemoRuns, "isRunningIn" | "stopIn">;
  readonly gateway: CurrentAiGateway;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** Chỉ nhận dòng dựng từ `catchupLine`. */
  readonly log: (line: string) => void;
}

/** Domain đang lưu; vắng hay hỏng → `null`. */
export function readSlackDomain(settings: SettingStore): SlackAllowedDomain | null {
  const raw = settings.get(SLACK_DOMAIN_SETTING_KEY);
  return raw === null ? null : parseSlackAllowedDomain(raw);
}

/** Dấu vân gateway admin đã xác nhận, `null` = chưa. Bước tạo memo (176) đưa thẳng vào `confirmedGateway` của adapter AI, đọc lại mỗi lần gọi. */
export function readConfirmedGateway(settings: SettingStore): string | null {
  return decodeGatewayConfirmation(settings.get(GATEWAY_CONFIRMATION_SETTING_KEY))?.fingerprint ?? null;
}

/** Workspace kèm phần sẽ mất khi gỡ (178), để hộp xác nhận nói trước. */
export interface WorkspaceView extends AllowedWorkspace {
  /** Số người đang có token ở đây. */
  readonly connections: number;
  /** Đang có memo chạy (của bất kỳ ai) đọc channel ở đây. */
  readonly memoRunning: boolean;
}

export interface SettingsView {
  readonly domain: string | null;
  readonly workspaces: readonly WorkspaceView[];
  readonly gateway: {
    readonly status: GatewayStatus;
    readonly current: { readonly fingerprint: string; readonly maskedBaseUrl: string } | null;
    readonly confirmed: { readonly fingerprint: string; readonly confirmedAt: string } | null;
  };
}

type Refused<E extends string> = { readonly ok: false; readonly error: E };
type Done = { readonly ok: true };
const refused = <E extends string>(error: E): Refused<E> => ({ ok: false, error });
const DONE: Done = { ok: true };

export class SourceSettings {
  constructor(private readonly deps: SourceSettingsDeps) {}

  /** Không log. */
  view(): SettingsView {
    const { settings, workspaces, connections, memoRuns, gateway } = this.deps;
    const current = gateway.read();
    const confirmed = decodeGatewayConfirmation(settings.get(GATEWAY_CONFIRMATION_SETTING_KEY));
    return {
      domain: readSlackDomain(settings),
      workspaces: workspaces.list().map((w) => ({ ...w, connections: connections.countForWorkspace(w.id), memoRunning: memoRuns.isRunningIn(w.id) })),
      gateway: {
        status: gatewayStatusOf(confirmed, current?.fingerprint ?? null),
        current,
        confirmed: confirmed === null ? null : { fingerprint: confirmed.fingerprint, confirmedAt: confirmed.confirmedAt },
      },
    };
  }

  /** Đổi sang domain khác chỉ khi danh sách workspace trống (D-3); gửi lại đúng domain cũ là thành công, không ghi. */
  setDomain(raw: string, by: number): Done | Refused<"invalid_domain" | "workspaces_exist"> {
    const domain = parseSlackAllowedDomain(raw);
    if (domain === null) return refused("invalid_domain");
    const { settings, workspaces, unitOfWork, log } = this.deps;
    const outcome = unitOfWork.run(() => {
      if (readSlackDomain(settings) === domain) return "same" as const;
      if (workspaces.list().length > 0) return "blocked" as const;
      settings.set(SLACK_DOMAIN_SETTING_KEY, domain);
      return "set" as const;
    });
    if (outcome === "blocked") return refused("workspaces_exist");
    if (outcome === "set") log(catchupLine.domainSet(by, isEnterpriseDomain(domain) ? "enterprise" : "workspace"));
    return DONE;
  }

  addWorkspace(
    input: { readonly name: string; readonly host: string },
    by: number,
  ): Done | Refused<"invalid_workspace_name" | "invalid_workspace_host" | "domain_not_set" | AddWorkspaceRefusal> {
    const name = parseWorkspaceName(input.name);
    if (name === null) return refused("invalid_workspace_name");
    const host = parseSlackAllowedDomain(input.host);
    if (host === null) return refused("invalid_workspace_host");
    const { settings, workspaces, unitOfWork, clock, log } = this.deps;
    const outcome = unitOfWork.run(() => {
      const domain = readSlackDomain(settings);
      if (domain === null) return refused("domain_not_set");
      const refusal = addWorkspaceRefusal(domain, workspaces.list(), { name, host });
      if (refusal !== null) return refused(refusal);
      return { ok: true as const, id: workspaces.add({ name, host, addedAt: clock.now().toISOString() }, by) };
    });
    if (!outcome.ok) return outcome;
    log(catchupLine.workspaceAdded(by, outcome.id));
    return DONE;
  }

  /**
   * Gỡ workspace (178): xoá nó và token của **mọi người** ở đó trong một transaction, rồi dừng memo đang chạy có channel ở đó. Memo đã lưu
   * giữ nguyên. Còn người kết nối hoặc còn memo chạy mà admin chưa xác nhận thì từ chối, không xoá gì. Không gọi Slack: token trên Slack
   * vẫn sống tới khi chủ thu hồi.
   */
  removeWorkspace(id: number, by: number, opts: { readonly confirmed: boolean }): Done | Refused<"workspace_not_found" | "workspace_in_use"> {
    const { workspaces, connections, memoRuns, unitOfWork, log } = this.deps;
    const outcome = unitOfWork.run(() => {
      if (!workspaces.list().some((w) => w.id === id)) return refused("workspace_not_found");
      if (!opts.confirmed && (connections.countForWorkspace(id) > 0 || memoRuns.isRunningIn(id))) return refused("workspace_in_use");
      const removed = connections.deleteForWorkspace(id);
      workspaces.remove(id);
      return { ok: true as const, removed };
    });
    if (!outcome.ok) return outcome;
    log(catchupLine.workspaceRemoved(by, id, outcome.removed));
    // Sau khi token đã mất hẳn: gỡ hỏng thì không dừng oan memo của ai.
    memoRuns.stopIn(id);
    return DONE;
  }

  /** `fingerprint` là dấu vân admin đang nhìn; khác giá trị hiện tại thì từ chối, để không xác nhận nhầm một gateway chưa xem (D-5). */
  confirmGateway(fingerprint: string, by: number): Done | Refused<"invalid_input" | "no_gateway" | "gateway_changed"> {
    const seen = parseGatewayFingerprint(fingerprint);
    if (seen === null) return refused("invalid_input");
    const { settings, gateway, unitOfWork, clock, log } = this.deps;
    const outcome = unitOfWork.run(() => {
      const current = gateway.read();
      if (current === null) return refused("no_gateway");
      if (current.fingerprint !== seen) return refused("gateway_changed");
      settings.set(GATEWAY_CONFIRMATION_SETTING_KEY, encodeGatewayConfirmation({ fingerprint: seen, confirmedAt: clock.now().toISOString(), confirmedBy: by }));
      return DONE;
    });
    if (outcome.ok) log(catchupLine.gatewayConfirmed(by));
    return outcome;
  }
}
