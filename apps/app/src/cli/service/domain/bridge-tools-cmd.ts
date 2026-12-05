/**
 * Nội dung `<installRoot>\bridge-tools.cmd` (lệnh vận hành). Đọc `current.txt`, chạy CLI `service` của release hiện hành
 * bằng `node --disable-warning=ExperimentalWarning --import tsx` (không in cảnh báo `node:sqlite`, Node ≥ 22.13), cwd `<release>\apps\app`.
 *
 * cmd.exe đọc .bat theo code page OEM, không phải UTF-8 (sửa theo review 020a, M1), nên:
 * - gốc cài lấy lúc chạy bằng `%~dp0` (bỏ `\` cuối), KHÔNG nhúng `installRoot` vào file;
 * - chỉ `nodePath` buộc phải nhúng: đặt `chcp 65001` ngay trước dòng đó (các dòng trước đều thuần ASCII) và khôi phục
 *   code page cũ sau khi chạy; `%` trong đường dẫn nhân đôi thành `%%`.
 */
export function bridgeToolsCmd(nodePath: string): string {
  const node = nodePath.replaceAll("%", "%%");
  const lines = [
    "@echo off",
    "setlocal",
    'set "BRIDGE_TOOLS_ROOT=%~dp0"',
    'if "%BRIDGE_TOOLS_ROOT:~-1%"=="\\" set "BRIDGE_TOOLS_ROOT=%BRIDGE_TOOLS_ROOT:~0,-1%"',
    `if not exist "%BRIDGE_TOOLS_ROOT%\\current.txt" (`,
    "  echo [service] FAIL current_missing",
    "  exit /b 2",
    ")",
    'set "CURRENT="',
    `set /p CURRENT=<"%BRIDGE_TOOLS_ROOT%\\current.txt"`,
    "if not defined CURRENT (",
    "  echo [service] FAIL current_missing",
    "  exit /b 2",
    ")",
    `cd /d "%BRIDGE_TOOLS_ROOT%\\releases\\%CURRENT%\\apps\\app" || (`,
    "  echo [service] FAIL release_missing",
    "  exit /b 2",
    ")",
    'set "OLDCP="',
    `for /f "tokens=2 delims=:" %%a in ('chcp') do set "OLDCP=%%a"`,
    'if defined OLDCP set "OLDCP=%OLDCP: =%"',
    'if defined OLDCP set "OLDCP=%OLDCP:.=%"',
    "chcp 65001 >nul",
    `"${node}" --disable-warning=ExperimentalWarning --import tsx "%BRIDGE_TOOLS_ROOT%\\releases\\%CURRENT%\\apps\\app\\src\\cli\\service\\main.ts" %*`,
    'set "RC=%ERRORLEVEL%"',
    "if defined OLDCP chcp %OLDCP% >nul",
    "exit /b %RC%",
    "",
  ];
  return lines.join("\r\n");
}
