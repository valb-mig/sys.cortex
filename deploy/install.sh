#!/usr/bin/env bash
set -euo pipefail

NATS_VERSION=2.15.3

main() {
  local dir
  dir="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
  local bin="${XDG_BIN_HOME:-$HOME/.local/bin}"
  local conf="${XDG_CONFIG_HOME:-$HOME/.config}/sys-cortex"
  local state="${XDG_STATE_HOME:-$HOME/.local/state}/sys-cortex"
  local units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  local data="${CORTEX_DATA:-$HOME/data.cortex}"
  local port="${CORTEX_PORT:-7340}"
  local nport="${CORTEX_NATS_PORT:-4222}"

  for c in node pnpm curl tar sha256sum openssl systemctl; do need "$c"; done
  [ -d "$data" ] || fail "data.cortex not found at $data (set CORTEX_DATA)"

  nats "$bin"
  (cd "$dir" && pnpm install --frozen-lockfile)

  mkdir -p "$conf" "$state/nats" "$units"
  chmod 700 "$conf"

  if [ ! -f "$conf/env" ]; then
    printf 'CORTEX_DATA=%s\nCORTEX_PORT=%s\nCORTEX_NATS=nats://127.0.0.1:%s\nCORTEX_NATS_USER=sys\nCORTEX_NATS_PASS=%s\n' \
      "$data" "$port" "$nport" "$(openssl rand -hex 24)" >"$conf/env"
    chmod 600 "$conf/env"
  fi
  [ -f "$conf/machine.pass" ] || (umask 077 && openssl rand -hex 24 >"$conf/machine.pass")
  local pass
  pass="$(sed -n 's/^CORTEX_NATS_PASS=//p' "$conf/env")"
  nport="$(sed -n 's#^CORTEX_NATS=nats://127.0.0.1:##p' "$conf/env")"
  (
    umask 077
    sed -e "s#__PORT__#$nport#" -e "s#__STATE__#$state/nats#" -e "s#__PASS__#$pass#" -e "s#__MACHINE__#$(cat "$conf/machine.pass")#" \
      "$dir/deploy/nats.conf" >"$conf/nats.conf"
  )

  if [ ! -f "$conf/clients.json" ]; then
    local token
    token="$(openssl rand -hex 32)"
    printf '{\n  "me": { "hash": "%s", "private": true }\n}\n' "$(printf %s "$token" | sha256sum | cut -d' ' -f1)" >"$conf/clients.json"
    chmod 600 "$conf/clients.json"
    printf 'token for client "me", shown only once:\n%s\n' "$token"
  fi

  if [ -n "${CORTEX_PUBLIC_REPO:-}" ]; then public "$conf" "$state"; fi
  if [ -n "${CORTEX_GITHUB_ORGS:-}" ]; then put "$conf/env" CORTEX_GITHUB_ORGS "$CORTEX_GITHUB_ORGS"; fi

  printf '#!/bin/sh\nexec %s --env-file=%s %s "$@"\n' "$(command -v node)" "$conf/env" "$dir/src/cli.ts" >"$bin/cortex"
  chmod 755 "$bin/cortex"

  sed -e "s#__BIN__#$bin#" -e "s#__CONF__#$conf#" "$dir/deploy/sys-cortex-nats.service" >"$units/sys-cortex-nats.service"
  for u in sys-cortex.service sys-cortex-collect.service; do
    sed -e "s#__DIR__#$dir#" -e "s#__CONF__#$conf#" -e "s#__NODE__#$(command -v node)#" "$dir/deploy/$u" >"$units/$u"
  done
  cp "$dir/deploy/sys-cortex-collect.timer" "$units/sys-cortex-collect.timer"
  systemctl --user daemon-reload
  systemctl --user enable --now sys-cortex-nats.service sys-cortex.service sys-cortex-collect.timer
  systemctl --user restart sys-cortex-nats.service sys-cortex.service
  printf 'sys.cortex on http://127.0.0.1:%s\n' "$port"
}

nats() {
  local bin="$1"
  if [ -x "$bin/nats-server" ] && "$bin/nats-server" --version | grep -q "v$NATS_VERSION"; then return; fi
  local arch
  case "$(uname -m)" in
    x86_64) arch=amd64 ;;
    aarch64) arch=arm64 ;;
    *) fail "unsupported architecture $(uname -m)" ;;
  esac
  local name="nats-server-v$NATS_VERSION-linux-$arch"
  local url="https://github.com/nats-io/nats-server/releases/download/v$NATS_VERSION"
  local tmp
  tmp="$(mktemp -d)"
  curl -fsSL --retry 3 -o "$tmp/$name.tar.gz" "$url/$name.tar.gz"
  curl -fsSL --retry 3 -o "$tmp/SHA256SUMS" "$url/SHA256SUMS"
  (cd "$tmp" && grep " $name.tar.gz\$" SHA256SUMS | sha256sum -c --quiet -) || { rm -rf "$tmp"; fail "nats-server checksum mismatch"; }
  tar -xzf "$tmp/$name.tar.gz" -C "$tmp"
  install -Dm755 "$tmp/$name/nats-server" "$bin/nats-server"
  rm -rf "$tmp"
}

public() {
  local conf="$1" state="$2"
  [ -n "${CORTEX_PUBLIC_URL:-}" ] || fail "CORTEX_PUBLIC_URL is required with CORTEX_PUBLIC_REPO"
  for c in git ssh ssh-keygen; do need "$c"; done
  [ -f "$conf/public.key" ] || ssh-keygen -q -t ed25519 -N '' -C sys-cortex -f "$conf/public.key"
  curl -fsSL --retry 3 https://api.github.com/meta |
    node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { for (const k of JSON.parse(s).ssh_keys) console.log(`github.com ${k}`) })' \
      >"$conf/known_hosts.tmp"
  mv "$conf/known_hosts.tmp" "$conf/known_hosts"
  put "$conf/env" CORTEX_STATE "$state"
  put "$conf/env" CORTEX_PUBLIC_REPO "$CORTEX_PUBLIC_REPO"
  put "$conf/env" CORTEX_PUBLIC_URL "$CORTEX_PUBLIC_URL"
  put "$conf/env" CORTEX_PUBLIC_KEY "$conf/public.key"
  printf 'deploy key for %s, add it with write access:\n' "$CORTEX_PUBLIC_REPO"
  cat "$conf/public.key.pub"
}

put() {
  (
    umask 077
    grep -v "^$2=" "$1" >"$1.tmp" || true
    printf '%s=%s\n' "$2" "$3" >>"$1.tmp"
    mv "$1.tmp" "$1"
  )
}

need() { command -v "$1" >/dev/null || fail "$1 is required"; }

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

main "$@"
