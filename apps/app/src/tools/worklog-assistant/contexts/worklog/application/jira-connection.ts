import type { JiraBaseUrl, JiraGateway, JiraIdentity, JiraPat, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import { decideIdentityLink } from "../domain/jira-identity.ts";
import { maskJiraPat, parseJiraPat } from "../domain/jira-pat.ts";
import { JIRA_CHECK_TIMEOUT_MS } from "./check-jira-server.ts";
import { tokenCheckOf, whoAmILogDetail, type JiraConnectionView, type JiraTokenCheckDto } from "./jira-connection-view.ts";
import { jiraConnectionSnapshot, jiraConnectionViewOf, type JiraConnectionDeps } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import { jiraPatContext } from "./jira-pat-seal.ts";
import { readJiraBaseUrl } from "./jira-setup.ts";

export type GetJiraConnectionResult = { readonly ok: true; readonly view: JiraConnectionView } | { readonly ok: false; readonly error: "jira_url_not_set" };

/** Đọc Kết nối Jira của chính người gọi (089 D-4). Không gọi Jira, không log. */
export class GetJiraConnection {
  constructor(private readonly deps: JiraConnectionDeps) {}

  read(userId: number): GetJiraConnectionResult {
    const snapshot = jiraConnectionSnapshot(this.deps, userId);
    return snapshot === null ? { ok: false, error: "jira_url_not_set" } : { ok: true, view: jiraConnectionViewOf(snapshot) };
  }
}

export type SaveJiraTokenResult =
  | { readonly ok: true; readonly view: JiraConnectionView }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "invalid_token" | "identity_mismatch" | "identity_linked_elsewhere" | "secret_store_unavailable" }
  | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraTokenCheckDto };

/**
 * Lưu PAT (089 D-4, D-2): hỏi Jira `whoAmI` tới địa chỉ hiện tại (một lần, không thử lại) → quyết định liên kết → niêm phong → trong một
 * transaction: (tạo | làm mới) liên kết + upsert PAT gắn địa chỉ, xoá đánh dấu. Mọi từ chối không ghi gì và ghi một dòng
 * `[jira] PAT_SAVE_REFUSED`; thành công ghi `[jira] PAT_SAVED`. Token không bao giờ vào log hay kết quả.
 */
export class SaveJiraToken {
  constructor(private readonly deps: JiraConnectionDeps & { readonly gateway: JiraGateway }) {}

  async save(userId: number, raw: string, opts: { readonly signal?: AbortSignal } = {}): Promise<SaveJiraTokenResult> {
    const { log } = this.deps;
    const current = readJiraBaseUrl(this.deps.settings);
    if (current === null) return this.refuse(userId, "jira_url_not_set");
    const parsed = parseJiraPat(raw);
    if (!parsed.ok) return this.refuse(userId, "invalid_token");
    const token = parsed.token;
    const who = await this.whoAmI(current.url, token, opts.signal);
    if (who.kind !== "ok") {
      log(jiraLine.patSaveRefused(userId, who.kind, whoAmILogDetail(who)));
      return { ok: false, error: "jira_check_failed", check: tokenCheckOf(who) };
    }
    const identity = who.identity;
    // Quyết định trước khi niêm phong (tránh tạo khoá chủ cho lần lưu sẽ bị từ chối); quyết định lại trong transaction.
    const early = this.decide(userId, identity);
    if (early === "mismatch") return this.refuse(userId, "identity_mismatch");
    if (early === "linked_elsewhere") return this.refuse(userId, "identity_linked_elsewhere");

    let sealed: string;
    try {
      sealed = this.deps.cipher.seal(token, jiraPatContext(userId)).sealed;
    } catch {
      // MasterKeyStoreError (không ghi được khoá chủ) hay lỗi lạ của kernel: không lưu gì, message không đi tiếp.
      return this.refuse(userId, "secret_store_unavailable");
    }

    const now = this.deps.clock.now().toISOString();
    const outcome = this.deps.unitOfWork.run(() => this.write(userId, identity, sealed, maskJiraPat(token), current.url, now));
    if (outcome === "mismatch") return this.refuse(userId, "identity_mismatch");
    if (outcome === "linked_elsewhere") return this.refuse(userId, "identity_linked_elsewhere");
    log(jiraLine.patSaved(userId, outcome === "create" ? "created" : "kept"));
    const snapshot = jiraConnectionSnapshot(this.deps, userId);
    return snapshot === null ? { ok: false, error: "jira_url_not_set" } : { ok: true, view: jiraConnectionViewOf(snapshot) };
  }

  private decide(userId: number, identity: JiraIdentity) {
    const { repository } = this.deps;
    const link = repository.linkOf(userId);
    return decideIdentityLink(link, repository.linkOwnerOf(identity.key), identity);
  }

  private write(userId: number, identity: JiraIdentity, sealedToken: string, tokenHint: string, url: JiraBaseUrl, now: string) {
    const { repository } = this.deps;
    const decision = this.decide(userId, identity);
    if (decision === "mismatch" || decision === "linked_elsewhere") return decision;
    if (decision === "create") {
      const inserted = repository.insertLink({ userId, jiraKey: identity.key, jiraName: identity.name, displayName: identity.displayName, linkedAt: now, refreshedAt: now });
      if (!inserted) return "linked_elsewhere" as const;
    } else {
      repository.refreshLink(userId, identity.name, identity.displayName, now);
    }
    repository.savePat({ userId, sealedToken, tokenHint, jiraBaseUrl: url, rejectedReason: null, createdAt: now, updatedAt: now });
    return decision;
  }

  private async whoAmI(url: JiraBaseUrl, token: JiraPat, signal: AbortSignal | undefined): Promise<JiraWhoAmI> {
    try {
      return await this.deps.gateway.whoAmI(url, token, { timeoutMs: JIRA_CHECK_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    } catch {
      // Adapter không ném theo hợp đồng; lỗi lắp ráp thì coi như không tới được, và message (có thể chứa token, địa chỉ) không đi tiếp.
      return { kind: "unreachable", reason: "network" };
    }
  }

  private refuse(userId: number, error: "jira_url_not_set" | "invalid_token" | "identity_mismatch" | "identity_linked_elsewhere" | "secret_store_unavailable") {
    this.deps.log(jiraLine.patSaveRefused(userId, error));
    return { ok: false, error } as const;
  }
}

/** Xoá PAT của chính người gọi (089 D-4): giữ liên kết; idempotent; `[jira] PAT_DELETED` chỉ khi có PAT bị xoá. */
export class DeleteJiraToken {
  constructor(private readonly deps: JiraConnectionDeps) {}

  delete(userId: number): GetJiraConnectionResult {
    if (this.deps.repository.deletePat(userId)) this.deps.log(jiraLine.patDeleted(userId));
    return new GetJiraConnection(this.deps).read(userId);
  }
}
