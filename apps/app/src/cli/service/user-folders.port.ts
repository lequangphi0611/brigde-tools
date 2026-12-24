/** Port: thư mục của người dùng (adapter thật: PowerShell/registry, ADR-0027; macOS: trong home, 182). null = không xác định được. */
export interface UserFolders {
  downloads(): Promise<string | null>;
  desktop(): Promise<string | null>;
}
