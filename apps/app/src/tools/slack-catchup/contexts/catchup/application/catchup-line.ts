/** Dòng log `[catchup]` (173). Chỉ mã, userId và id workspace: không domain, host, tên workspace, dấu vân, base URL, token hay nội dung Slack. */
export const catchupLine = {
  domainSet: (by: number, kind: "workspace" | "enterprise"): string => `[catchup] DOMAIN_SET by=${by} kind=${kind}`,
  workspaceAdded: (by: number, id: number): string => `[catchup] WORKSPACE_ADDED by=${by} workspace=${id}`,
  workspaceRemoved: (by: number, id: number): string => `[catchup] WORKSPACE_REMOVED by=${by} workspace=${id}`,
  gatewayConfirmed: (by: number): string => `[catchup] GATEWAY_CONFIRMED by=${by}`,
  fail: (op: string, sqliteCode: number | undefined): string => `[catchup] FAIL op=${op}${sqliteCode === undefined ? "" : ` sqliteCode=${sqliteCode}`}`,
};
