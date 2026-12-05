import path from "node:path";
import { psQuote } from "../domain/task-definition.ts";
import type { UserFolders } from "../user-folders.port.ts";
import type { PowerShell } from "./powershell.ts";

const DOWNLOADS_GUID = "{374DE290-123F-4565-9164-39C4925E467B}";
const USER_SHELL_FOLDERS = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders";

/** Kết quả đi qua base64 của UTF-8 để đường dẫn có chữ Việt không bị code page OEM của stdout làm hỏng. */
function emit(expression: string): string {
  return `$p = ${expression}\nif ($p) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$p)) }`;
}

/** Thư mục Downloads/Desktop của người dùng hiện tại qua PowerShell (ADR-0027). Không ném; không xác định được → null. */
export class PowerShellUserFolders implements UserFolders {
  constructor(
    private readonly powershell: PowerShell,
    private readonly homedir: string,
  ) {}

  async downloads(): Promise<string | null> {
    const script = emit(
      `$(try { [Environment]::ExpandEnvironmentVariables((Get-ItemProperty -Path ${psQuote(USER_SHELL_FOLDERS)} -Name ${psQuote(DOWNLOADS_GUID)}).${psQuote(DOWNLOADS_GUID)}) } catch { '' })`,
    );
    const registry = await this.read(script);
    if (registry.ok) {
      if (registry.value !== "") return registry.value;
      return this.homedir === "" ? null : path.win32.join(this.homedir, "Downloads");
    }
    return null;
  }

  async desktop(): Promise<string | null> {
    const result = await this.read(emit("[Environment]::GetFolderPath('Desktop')"));
    return result.ok && result.value !== "" ? result.value : null;
  }

  private async read(script: string): Promise<{ ok: true; value: string } | { ok: false }> {
    try {
      const outcome = await this.powershell.exec(script);
      if (outcome.code !== 0) return { ok: false };
      const line = outcome.stdout.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== "");
      return { ok: true, value: line ? Buffer.from(line, "base64").toString("utf8").trim() : "" };
    } catch {
      return { ok: false };
    }
  }
}
