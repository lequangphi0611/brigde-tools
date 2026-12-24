/** Quote chuỗi cho POSIX sh: nháy đơn, nháy đơn bên trong viết thành `'\''`. */
function shQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

const fail = (code: string): string => `{ echo '[service] FAIL ${code}'; exit 2; }`;

/**
 * Nội dung `<installRoot>/bridge-tools` trên macOS (179), tương đương `bridge-tools.cmd`: gốc cài lấy lúc chạy,
 * đọc `current.txt` (có hoặc không có xuống dòng cuối), chạy CLI `service` của release hiện hành.
 * Node đã ghi không còn (gỡ bản cũ của nvm, fnm) thì dùng `node` của phiên, để `status` và `uninstall` vẫn chạy được.
 */
export function bridgeToolsSh(nodePath: string): string {
  return [
    "#!/bin/sh",
    `ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 2`,
    `[ -f "$ROOT/current.txt" ] || ${fail("current_missing")}`,
    "CURRENT=",
    `IFS="$(printf ' \\t\\r')" read -r CURRENT < "$ROOT/current.txt"`,
    `[ -n "$CURRENT" ] || ${fail("current_missing")}`,
    `cd -- "$ROOT/releases/$CURRENT/apps/app" 2>/dev/null || ${fail("release_missing")}`,
    'BRIDGE_TOOLS_ROOT="$ROOT"',
    "export BRIDGE_TOOLS_ROOT",
    `NODE=${shQuote(nodePath)}`,
    `[ -x "$NODE" ] || NODE=$(command -v node) || ${fail("node_missing")}`,
    `exec "$NODE" --disable-warning=ExperimentalWarning --import tsx "$ROOT/releases/$CURRENT/apps/app/src/cli/service/main.ts" "$@"`,
    "",
  ].join("\n");
}
