import type { AppAccountNames } from "./app-account-names.port.ts";
import type { JiraLinkRowDto } from "./jira-connection-view.ts";
import { jiraConnectionSnapshot, type JiraConnectionDeps } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";

/**
 * Danh sách liên kết định danh Jira cho admin (089 D-4): mọi liên kết theo thời điểm liên kết, tên tài khoản app, `displayName`, trạng
 * thái token. Không `key`, `name` Jira, không dạng che. Chưa đặt địa chỉ Jira: có PAT tính `needs_reentry`. Không log.
 */
export class ListJiraLinks {
  constructor(private readonly deps: JiraConnectionDeps & { readonly accountNames: AppAccountNames }) {}

  list(): JiraLinkRowDto[] {
    const links = this.deps.repository.listLinks();
    if (links.length === 0) return [];
    const names = this.deps.accountNames.usernamesOf(links.map((l) => l.userId));
    return links.map((link) => ({
      userId: link.userId,
      username: names.get(link.userId) ?? `#${link.userId}`,
      displayName: link.displayName,
      linkedAt: link.linkedAt,
      token: this.tokenStateOf(link.userId),
    }));
  }

  private tokenStateOf(userId: number): JiraLinkRowDto["token"] {
    const snapshot = jiraConnectionSnapshot(this.deps, userId);
    if (snapshot === null) return this.deps.repository.patOf(userId) === null ? "not_connected" : "needs_reentry";
    return snapshot.state.state;
  }
}

export type RemoveJiraLinkResult = { readonly ok: true; readonly links: JiraLinkRowDto[] } | { readonly ok: false; readonly error: "link_not_found" };

/** Gỡ liên kết của một người (089 D-4, admin): xoá liên kết và PAT trong một transaction; `[jira] LINK_REMOVED`. */
export class RemoveJiraLink {
  constructor(private readonly deps: JiraConnectionDeps & { readonly list: ListJiraLinks }) {}

  remove(userId: number, by: number): RemoveJiraLinkResult {
    const { repository } = this.deps;
    const outcome = this.deps.unitOfWork.run(() => {
      if (repository.linkOf(userId) === null) return null;
      const pat = repository.deletePat(userId);
      repository.deleteLink(userId);
      return pat;
    });
    if (outcome === null) return { ok: false, error: "link_not_found" };
    this.deps.log(jiraLine.linkRemoved(userId, by, outcome ? "deleted" : "none"));
    return { ok: true, links: this.deps.list.list() };
  }
}
