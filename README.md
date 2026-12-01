# sys.cortex

[![CI](https://github.com/valb-mig/sys.cortex/actions/workflows/ci.yml/badge.svg)](https://github.com/valb-mig/sys.cortex/actions/workflows/ci.yml)

The nervous system of a personal data folder. sys.cortex serves a [data.cortex](#data) folder as a read-only API and turns every read and every file change into an event on a NATS broker, so local apps can react to each other.

## What it does

- Loads the data folder into memory and validates every file against the folder's own JSON Schemas. A broken file never replaces the last good copy.
- Serves it over HTTP on `127.0.0.1`, one token per client. Private projects only reach clients marked private.
- Publishes `cortex.read.<subject>` for every read, with the client name, and `cortex.changed.<subject>` when a file changes. Events are kept for 30 days in the `CORTEX` JetStream stream.

## Install

Needs Node 26, pnpm, systemd and a data folder at `~/data.cortex` (or `CORTEX_DATA`).

```sh
git clone https://github.com/valb-mig/sys.cortex
cd sys.cortex
deploy/install.sh
```

The installer downloads a pinned `nats-server` into `~/.local/bin` and checks its checksum, writes config and secrets to `~/.config/sys-cortex` (mode 600), creates a `me` client and prints its token once, then starts two systemd user services: `sys-cortex-nats` and `sys-cortex`.

To reach it from other devices on your tailnet:

```sh
tailscale serve --bg --https=7443 http://127.0.0.1:7340
```

## Clients

Every request needs `Authorization: Bearer <token>`. Clients live in `~/.config/sys-cortex/clients.json`, stored as SHA-256 hashes:

```sh
t="$(openssl rand -hex 32)"; echo "$t"; printf %s "$t" | sha256sum
```

```json
{
  "me": { "hash": "…", "private": true },
  "portfolio": { "hash": "…" }
}
```

Restart after editing: `systemctl --user restart sys-cortex`.

## API

| Route | Returns |
|---|---|
| `GET /me` | Profile, stack and about in every language |
| `GET /projects` | Projects the client can see |
| `GET /projects/featured` | Featured projects, in order |
| `GET /projects/:slug` | One project, with asset URLs |
| `GET /projects/:slug/icon` | Icon image |
| `GET /projects/:slug/cover` | Cover image |
| `GET /projects/:slug/shots/:file` | Screenshot |
| `GET /protocols` | Protocols with their topic and stack names |
| `GET /protocols/:name` | One protocol with every topic |
| `GET /protocols/:name/:topic` | Topic as Markdown |
| `GET /protocols/:name/stack/:id` | Stack rules as Markdown |

## Events

```json
{ "id": "…", "type": "read", "subject": ["projects", "corvo"], "client": "portfolio", "time": "2026-12-01T12:00:00.000Z" }
```

Subjects map to topics one part per token, with dots escaped: `projects/social.grid` is `cortex.read.projects.social_grid`.

## Data

The data folder follows its own `schema/` and README: `cortex.json`, `me/`, `projects/<slug>/`, `projects/featured.json` and `development/protocol/<name>/`.

## Development

```sh
pnpm install
pnpm dev
pnpm check
pnpm test
```

`test/data` is a fake data folder. The NATS test runs when `nats-server` is on `PATH` or `NATS_BIN` points to it, and is skipped otherwise.

## License

[MIT](LICENSE)
