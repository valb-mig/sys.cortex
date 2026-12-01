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
    local pass
    pass="$(openssl rand -hex 24)"
    sed -e "s#__PORT__#$nport#" -e "s#__STATE__#$state/nats#" -e "s#__PASS__#$pass#" "$dir/deploy/nats.conf" >"$conf/nats.conf"
    printf 'CORTEX_DATA=%s\nCORTEX_PORT=%s\nCORTEX_NATS=nats://127.0.0.1:%s\nCORTEX_NATS_USER=sys\nCORTEX_NATS_PASS=%s\n' \
      "$data" "$port" "$nport" "$pass" >"$conf/env"
    chmod 600 "$conf/nats.conf" "$conf/env"
  fi

  if [ ! -f "$conf/clients.json" ]; then
    local token
    token="$(openssl rand -hex 32)"
    printf '{\n  "me": { "hash": "%s", "private": true }\n}\n' "$(printf %s "$token" | sha256sum | cut -d' ' -f1)" >"$conf/clients.json"
    chmod 600 "$conf/clients.json"
    printf 'token for client "me", shown only once:\n%s\n' "$token"
  fi

  sed -e "s#__BIN__#$bin#" -e "s#__CONF__#$conf#" "$dir/deploy/sys-cortex-nats.service" >"$units/sys-cortex-nats.service"
  sed -e "s#__DIR__#$dir#" -e "s#__CONF__#$conf#" -e "s#__NODE__#$(command -v node)#" "$dir/deploy/sys-cortex.service" >"$units/sys-cortex.service"
  systemctl --user daemon-reload
  systemctl --user enable --now sys-cortex-nats.service sys-cortex.service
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
  curl -fsSL -o "$tmp/$name.tar.gz" "$url/$name.tar.gz"
  curl -fsSL -o "$tmp/SHA256SUMS" "$url/SHA256SUMS"
  (cd "$tmp" && grep " $name.tar.gz\$" SHA256SUMS | sha256sum -c --quiet -) || { rm -rf "$tmp"; fail "nats-server checksum mismatch"; }
  tar -xzf "$tmp/$name.tar.gz" -C "$tmp"
  install -Dm755 "$tmp/$name/nats-server" "$bin/nats-server"
  rm -rf "$tmp"
}

need() { command -v "$1" >/dev/null || fail "$1 is required"; }

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

main "$@"
