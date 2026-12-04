/**
 * Nội dung `<installRoot>\bridge-tools.cmd` (lệnh vận hành). Đọc `current.txt`, chạy CLI `service` của release hiện hành
 * bằng `node --import tsx`, cwd `<release>\apps\app`. Đặt `BRIDGE_TOOLS_ROOT` (không có `\` cuối) để CLI biết `installRoot`.
 */
export function bridgeToolsCmd(nodePath: string, installRoot: string): string {
  const root = installRoot.replace(/[\\/]+$/, "");
  const lines = [
    "@echo off",
    "setlocal",
    `set "BRIDGE_TOOLS_ROOT=${root}"`,
    `if not exist "%BRIDGE_TOOLS_ROOT%\\current.txt" (`,
    "  echo [service] FAIL current_missing",
    "  exit /b 2",
    ")",
    `set /p CURRENT=<"%BRIDGE_TOOLS_ROOT%\\current.txt"`,
    `cd /d "%BRIDGE_TOOLS_ROOT%\\releases\\%CURRENT%\\apps\\app" || (`,
    "  echo [service] FAIL release_missing",
    "  exit /b 2",
    ")",
    `"${nodePath}" --import tsx "%BRIDGE_TOOLS_ROOT%\\releases\\%CURRENT%\\apps\\app\\src\\cli\\service\\main.ts" %*`,
    "exit /b %ERRORLEVEL%",
    "",
  ];
  return lines.join("\r\n");
}
