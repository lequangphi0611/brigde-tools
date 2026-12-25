import type { SlackAllowedDomain } from "./slack-workspace.ts";

/**
 * Workspace được phép (173, ADR-0070): admin khai workspace mà tool được đọc. Thuần. Đo ở 170: `auth.test` trả host riêng của workspace
 * (`<workspace>.slack.com`), không phải host tổ chức (`<tổ chức>.enterprise.slack.com`), nên mỗi workspace giữ host của chính nó.
 */
export interface AllowedWorkspace {
  readonly id: number;
  /** Tên gợi nhớ admin đặt, hiện cạnh tên channel. */
  readonly name: string;
  /** Host mà token của workspace này phải khớp đúng (174). */
  readonly host: SlackAllowedDomain;
  readonly addedAt: string;
}

export const MAX_WORKSPACES = 10;
export const MAX_WORKSPACE_NAME = 60;

/** Bỏ khoảng trắng đầu cuối, gộp khoảng trắng; 1–60 ký tự, không ký tự điều khiển hay ký tự ẩn đổi chiều chữ. Sai → `null`. */
export function parseWorkspaceName(raw: string): string | null {
  if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(raw)) return null;
  const name = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  const length = [...name].length;
  return length >= 1 && length <= MAX_WORKSPACE_NAME ? name : null;
}

const ENTERPRISE_SUFFIX = ".enterprise.slack.com";
export const isEnterpriseDomain = (domain: SlackAllowedDomain): boolean => domain.endsWith(ENTERPRISE_SUFFIX);

/**
 * Host của workspace có nằm trong domain được phép không. Domain thường: chỉ chính nó. Domain tổ chức: chính nó hoặc một
 * `<workspace>.slack.com`; host này không nói workspace thuộc tổ chức nào, nên 174 còn phải kiểm `enterprise_id` của token.
 */
export function hostWithinDomain(domain: SlackAllowedDomain, host: SlackAllowedDomain): boolean {
  if (host === domain) return true;
  return isEnterpriseDomain(domain) && !isEnterpriseDomain(host);
}

export type AddWorkspaceRefusal = "host_outside_domain" | "workspace_exists" | "workspace_name_taken" | "workspace_limit";

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Lý do không thêm được workspace vào danh sách hiện có; `null` = thêm được. */
export function addWorkspaceRefusal(
  domain: SlackAllowedDomain,
  existing: readonly Pick<AllowedWorkspace, "name" | "host">[],
  next: Pick<AllowedWorkspace, "name" | "host">,
): AddWorkspaceRefusal | null {
  if (!hostWithinDomain(domain, next.host)) return "host_outside_domain";
  if (existing.some((w) => w.host === next.host)) return "workspace_exists";
  if (existing.some((w) => sameName(w.name, next.name))) return "workspace_name_taken";
  return existing.length >= MAX_WORKSPACES ? "workspace_limit" : null;
}
