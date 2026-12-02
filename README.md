<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-light.svg">
    <img src="docs/logo.svg" width="128" height="128" alt="cortex">
  </picture>
</p>

<h1 align="center">sys.cortex</h1>

<p align="center"><a href="https://github.com/valb-mig/sys.cortex/actions/workflows/ci.yml"><img src="https://github.com/valb-mig/sys.cortex/actions/workflows/ci.yml/badge.svg" alt="CI"></a></p>

The nervous system of a personal data folder. sys.cortex serves a [data.cortex](#data) folder as a read-only API and turns every read and every file change into an event on a NATS broker, so local apps can react to each other.

## What it does

- Loads the data folder into memory and validates every file against the folder's own JSON Schemas. A broken file never replaces the last good copy.
- Serves it over HTTP on `127.0.0.1`, one token per client. Private projects, and private repos of public projects, only reach clients marked private.
- Publishes `cortex.read.<subject>` for every read, with the client name, and `cortex.changed.<subject>` when a file changes. Events are kept for 30 days in the `CORTEX` JetStream stream.
- Optionally keeps a public copy in a git repository, for public sites that should never reach the API or the broker.
- Relays live state (now playing) from local apps to a public site, after checking it.
- Collects GitHub data of your repos into the data folder once a day.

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
| `GET /repos` | Repos the client can see, with GitHub data |
| `GET /repos/<repo>/icon`, `GET /repos/<org>/<repo>/shots/:file` | Repo images |
| `GET /live/:name` | Last live state, like `music` |
| `GET /protocols` | Protocols with their topic and stack names |
| `GET /protocols/:name` | One protocol with every topic |
| `GET /protocols/:name/:topic` | Topic as Markdown |
| `GET /protocols/:name/stack/:id` | Stack rules as Markdown |

## Events

```json
{ "id": "…", "type": "read", "subject": ["projects", "corvo"], "client": "portfolio", "time": "2026-12-01T12:00:00.000Z" }
```

Subjects map to topics one part per token, with dots escaped: `projects/social.grid` is `cortex.read.projects.social_grid`.

To watch them, the installer puts a `cortex` command in `~/.local/bin`:

```sh
cortex tail                      # last 30 minutes, then live
cortex tail live                 # only live state
cortex tail read projects/corvo  # reads of one project
```

## Public copy

When `CORTEX_PUBLIC_REPO` is set, every commit in the data folder publishes its public part to that repository, served as static files (GitHub Pages, for example). Only what is committed goes out, never work in progress, and only public projects with their public repos. Protocols stay private.

```
me.json                  profile, links, stack and about
projects.json            public projects
featured.json            featured projects, in order
projects/<slug>.json     one project, same shape as the API
projects/<slug>/…        icon, cover and shots
repos.json               public repos, with GitHub data
repos/<repo>/…           repo images, also repos/<org>/<repo>/…
```

Asset URLs are absolute, built from `CORTEX_PUBLIC_URL`. Each publish force-pushes a single commit, so the repository holds no history: a project made private is gone on the next publish. Nothing is pushed when the public part did not change, failed pushes retry after 1, 5 and 15 minutes, and every publish fires `cortex.published.public`.

Setup, with an empty repository already created:

```sh
CORTEX_PUBLIC_REPO=git@github.com:<you>/<repo>.git \
CORTEX_PUBLIC_URL=https://<you>.github.io/<repo>/ \
deploy/install.sh
```

The installer creates an SSH key in `~/.config/sys-cortex/public.key`, pins GitHub's host keys and prints the public key. Add it to the repository as a deploy key with write access: it reaches that repository only.

## Repos

`cortex collect` reads every repo you own, plus those of the orgs in `CORTEX_GITHUB_ORGS` (comma separated), in one GraphQL query per owner, and writes `repos/<public|private>/[<org>/]<repo>/gen/github.json`: stars, forks, watchers, open issues, license, languages in bytes, topics, latest release and CI state of the default branch. Forks and repos whose name starts with a dot are left out.

GitHub decides public or private: when a repo flips, or is renamed or moved between your accounts, its whole folder moves with it, hand files and images included. A rename also follows into the projects that point to the repo. A repo gone from GitHub loses its `gen/` data and keeps whatever you wrote by hand.

It then commits only the paths it touched, so the public copy follows, and pushes when the branch has an upstream. Before committing it checks the result against the schemas: if a project would point to a repo that is no longer there (a repo moved to another owner, say), nothing is committed, the unit fails and a desktop notification says which repo moved. It refuses to run while the data folder has staged changes. `--no-commit` writes without committing. The token is `CORTEX_GH_TOKEN`, or `gh auth token` when unset. The installer adds a daily timer: `systemctl --user list-timers sys-cortex-collect`.

## Live

Local apps publish live state as `live` events, for example `cortex.live.music`, with the state in `data`. sys.cortex keeps the last one, serves it on `GET /live/music` and, when `CORTEX_LIVE_URL` is set, posts it to `<url>/music` with `Authorization: Bearer <CORTEX_LIVE_TOKEN>`, only when the track or the play state changes. Failed posts retry after 1, 5 and 15 minutes and every post fires `cortex.published.live.music`.

Only `cortex.live.>` ever leaves the machine, and only after validation: short texts, cover from `i.ytimg.com` or `googleusercontent.com`, link from `music.youtube.com`. The URL must be `https`, or `http` on localhost.

```json
{ "type": "live", "subject": ["music"], "client": "machine", "time": "…", "data": { "state": "playing", "title": "…", "artist": "…", "cover": "https://…", "url": "https://music.youtube.com/watch?v=…", "ms": 332000, "pos": 1000 } }
```

NATS has one identity per app. The installer writes `~/.config/sys-cortex/machine.pass` for the `machine` identity, which may only publish `cortex.live.>`.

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
