#!/bin/sh
# Khôi phục Bridge Tools trên máy Mac mới từ gói chuyển máy (180, ADR-0076).
# Nằm ở gốc gói đã giải nén; chạy: sh ~/<tên gói>/setup-mac.sh. Hỏng giữa chừng thì chạy lại đúng lệnh này.

say() { printf '[restore] %s\n' "$1"; }

if [ "$(uname -s)" != Darwin ]; then
  say 'FAIL unsupported_platform'
  exit 2
fi
PACKAGE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 2
if [ ! -f "$PACKAGE/manifest.json" ] || [ ! -f "$PACKAGE/source/package.json" ]; then
  say 'FAIL not_in_package'
  exit 2
fi

MISSING=
if ! command -v node >/dev/null 2>&1; then
  MISSING=node
  NODE_NOTE='node: chưa có, cần 22.13 trở lên'
elif ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' >/dev/null 2>&1; then
  MISSING=node
  NODE_NOTE="node: đang có $(node -v 2>/dev/null || echo 'bản không chạy được'), cần 22.13 trở lên"
fi
for TOOL in pnpm gh; do
  command -v "$TOOL" >/dev/null 2>&1 || MISSING="${MISSING:+$MISSING }$TOOL"
done
if [ -n "$MISSING" ]; then
  say 'FAIL tools_missing'
  for TOOL in $MISSING; do
    if [ "$TOOL" = node ]; then say "$NODE_NOTE"; else say "$TOOL: chưa có"; fi
  done
  say "có Homebrew thì chạy: brew install $MISSING"
  say 'không có Homebrew: https://nodejs.org/en/download, https://pnpm.io/installation, https://github.com/cli/cli/releases'
  say 'cài xong thì mở cửa sổ Terminal mới rồi chạy lại đúng lệnh vừa rồi'
  exit 2
fi
if ! command -v claude >/dev/null 2>&1; then
  say 'WARN claude_missing'
  say 'app dùng Claude CLI để dịch thì bấm Ctrl+C, cài claude rồi chạy lại; dùng LiteLLM thì bỏ qua'
fi

# Máy chủ GitHub lấy từ gói, không lấy từ phiên Terminal này.
unset GH_HOST

say 'STEP pnpm_install'
cd -- "$PACKAGE/source" || exit 1
if ! pnpm install --frozen-lockfile; then
  say 'FAIL step=pnpm_install'
  say 'kiểm mạng; mạng công ty cần proxy hay CA riêng thì export HTTPS_PROXY, NODE_EXTRA_CA_CERTS trước, rồi chạy lại'
  exit 1
fi
exec pnpm -s service restore
