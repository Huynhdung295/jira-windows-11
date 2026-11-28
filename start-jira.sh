#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

RT_EXE=""
RT_KIND=""

for cand in \
  "$SCRIPT_DIR/.runtime/node/node.exe" \
  "$SCRIPT_DIR/.runtime/node/bin/node" \
  "$HOME/.bun/bin/bun" \
  "$HOME/.bun/bin/bun.exe" \
  "$(command -v node 2>/dev/null || true)" \
  "$(command -v bun 2>/dev/null || true)"
do
  if [[ -n "$cand" && -x "$cand" ]]; then
    if [[ "$cand" == *bun* ]]; then
      line="$("$cand" run "$SCRIPT_DIR/scripts/runtime-resolver.mjs" --print-best 2>/dev/null || true)"
    else
      line="$("$cand" "$SCRIPT_DIR/scripts/runtime-resolver.mjs" --print-best 2>/dev/null || true)"
    fi
    if [[ -n "$line" ]]; then
      IFS='|' read -r RT_KIND RT_EXE _rest <<< "$line"
      break
    fi
  fi
done

if [[ -z "$RT_EXE" ]]; then
  echo "[jira-controller] Requires Node.js >= 22.5 or Bun."
  exit 1
fi

export PATH="$(dirname "$RT_EXE"):$HOME/.bun/bin:$PATH"
if [[ ! -f "$SCRIPT_DIR/node_modules/jiti/lib/jiti.mjs" ]]; then
  echo "[jira-controller] Installing dependencies on first run..."
  if command -v bun >/dev/null 2>&1; then
    bun install
  elif command -v yarn >/dev/null 2>&1; then
    yarn install
  elif command -v npm >/dev/null 2>&1; then
    npm install --no-audit --no-fund
  else
    echo "[jira-controller] Requires bun, yarn, or npm to install dependencies."
    exit 1
  fi
fi

"$RT_EXE" "$SCRIPT_DIR/scripts/restart-cleanup.mjs"
if command -v bun >/dev/null 2>&1; then
  bun run "$SCRIPT_DIR/server/build.ts" --build-only >/dev/null 2>&1 || true
fi

if [[ "${1:-}" == "--bg" ]]; then
  if [[ "$RT_KIND" == "bun" ]]; then
    nohup "$RT_EXE" run "$SCRIPT_DIR/server.ts" --open >/dev/null 2>&1 &
  else
    nohup "$RT_EXE" "$SCRIPT_DIR/bin/serve.mjs" --open >/dev/null 2>&1 &
  fi
else
  if [[ "$RT_KIND" == "bun" ]]; then
    exec "$RT_EXE" run "$SCRIPT_DIR/server.ts" --open
  else
    exec "$RT_EXE" "$SCRIPT_DIR/bin/serve.mjs" --open
  fi
fi
