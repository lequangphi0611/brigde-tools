/** Port: thư mục người dùng của Windows (adapter thật: PowerShell/registry, ADR-0027). null = không xác định được. */
export interface UserFolders {
  downloads(): Promise<string | null>;
  desktop(): Promise<string | null>;
}
