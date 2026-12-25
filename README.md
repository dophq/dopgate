<p align="center">
  <img src="./.github/assets/banner.png" alt="Dopgate by Dopbase. Modern auth for people and AI agents. Two tokens side by side: one for a person with an email, one for an agent with an owner and capabilities." width="100%" />
</p>

<h1 align="center">Dopgate</h1>

<p align="center">
  Modern auth for people and AI agents.<br/>Dopgate by <a href="https://dopbase.com">Dopbase</a>.
</p>

<p align="center">
  <a href="https://github.com/dophq/dopgate/releases/latest"><img src="https://img.shields.io/github/v/release/dophq/dopgate?style=flat-square&label=release&color=FF4053" alt="Latest release" /></a>
  <a href="https://github.com/dophq/dopgate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/dophq/dopgate/ci.yml?branch=main&style=flat-square&label=CI" alt="CI status" /></a>
  <a href="https://sonarcloud.io/summary/new_code?id=dopbasehq_dopgate"><img src="https://img.shields.io/sonar/quality_gate/dopbasehq_dopgate?server=https%3A%2F%2Fsonarcloud.io&style=flat-square&label=quality%20gate" alt="SonarQube Cloud quality gate" /></a>
  <a href="https://hub.docker.com/r/dopbase/dopgate"><img src="https://img.shields.io/docker/v/dopbase/dopgate?sort=semver&style=flat-square&label=docker&color=FF4053" alt="Docker image version" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/dophq/dopgate?style=flat-square&color=FF4053" alt="Apache 2.0 license" /></a>
</p>

Dopgate is an auth server for one app. It signs your users up and in, and gives
AI agents accounts of their own. Every access token says whether a person or an
agent is calling, and your backend checks it without calling Dopgate. It runs
in your infrastructure, next to your app, and keeps its data in your PostgreSQL.

<p align="center">
  <img src="./.github/assets/console.png" alt="Dopgate admin console dashboard with user and agent totals, a list of what needs attention, and sign-ins per day" width="100%" />
</p>

<p align="center">
  <sub>The admin console is built into the Dopgate binary. This one shows sample data.</sub>
</p>

## Contents

- [What you get](#what-you-get)
- [Quick start](#quick-start)
- [Docker](#docker)
- [How it works](#how-it-works)
- [Documentation](#documentation)
- [Development](#development)
- [Security](#security) and [License](#license)

## What you get

- Accounts for AI agents. Each one has its own token, an owner, and the
  capabilities that owner gave it. See [auth for AI agents](docs/ai-agents/index.md).
- Sign-up and sign-in by password or emailed 6-digit code, with email
  verification, password reset, and sessions you can end.
- [Single sign-on](docs/guide/single-sign-on.md) with Google, GitHub, Keycloak,
  or any OpenID Connect provider, several at once.
- An admin console for users, agents, settings, and email templates.
- Argon2id password hashes, rate limits, account lockout, and a hash-chained
  audit log that shows when a record was edited or deleted.
- A small footprint: 14 MiB of memory at rest, and 5,803 agent token trades a
  second on two Apple M3 Pro cores shared with PostgreSQL. See the
  [benchmarks](docs/reference/benchmarks.md).

Multi-factor authentication is planned, and its routes answer `501` until then.
[Product status](docs/guide/product-status.md) lists what works today.

## Quick start

You need Docker with Compose 2.24 or newer and a clone of this repository.

The setup has a database password and a service key, which your backend uses to
call the admin API. We recommend keeping both in [Dopbase](https://github.com/dophq/dopbase), our secrets manager. It stores
each value encrypted and hands it to Docker Compose at startup, so no `.env`
file with your passwords sits in the project for a commit or a coding agent to
pick up.

1. Install the Dopbase CLI. On macOS or Linux:

   ```bash
   curl -fsSL https://dopbase.com/install.sh | sh
   ```

   For Windows and npm, see the
   [Dopbase quick start](https://docs.dopbase.com/guide/quick-start).

2. Start a Dopbase server in a second terminal, and open the setup link it
   prints to create your account:

   ```bash
   dopbase server start
   ```

   On Dopbase Cloud, run `dopbase connect <WORKSPACE_URL>` instead.

3. Sign in and store the settings. `init` reads the names and defaults from
   `.env.example`, and `--generate` makes a random value for you:

   ```bash
   dopbase login
   dopbase init dopgate/development --from .env.example
   dopbase secret set POSTGRES_PASSWORD --generate
   dopbase secret set DOPGATE_SERVICE_KEY --generate
   dopbase secret set DOPGATE_ROOT_EMAIL
   ```

   The last command asks for a value: type your email, which shows as `*`. `init` also writes a
   `dopbase.json` that names your server and environment. It holds no secrets.

4. Start PostgreSQL and Dopgate, then read the log:

   ```bash
   dopbase run -- docker compose up -d
   dopbase run -- docker compose logs dopgate
   ```

5. The log shows the root password once. Open http://localhost:8850, sign in
   with your email and that password, and change it on the Account page.

Put `dopbase run --` in front of every `docker compose` command here, `down`
included, because Compose reads the variables each time. The running containers
hold the values as environment variables, so anyone who can use Docker on that
machine can still read them.

<details>
<summary>Set up with a <code>.env</code> file instead</summary>

Copy the template, then set `POSTGRES_PASSWORD` and `DOPGATE_ROOT_EMAIL` in it:

```bash
cp .env.example .env
```

```bash
docker compose up -d
docker compose logs dopgate
```

Git ignores `.env`, but the values in it are plain text. Keep the file off
shared machines and out of backups.

</details>

Until you add an SMTP server, Dopgate writes every email to its log, codes
included. Next, [add Dopgate to your app](docs/guide/add-to-your-app.md).

## Docker

Compose builds the image from your clone. To skip the build, use a release from
[Docker Hub](https://hub.docker.com/r/dopbase/dopgate) with a PostgreSQL you
already run.

Do steps 1 to 3 of the [quick start](#quick-start), then store your PostgreSQL
URL, `postgres://USER:PASSWORD@HOST:5432/DATABASE`. The first command asks for it:

```bash
dopbase secret set DOPGATE_DATABASE_URL

dopbase run -- docker run -d --name dopgate -p 8850:8850 \
  -e DOPGATE_DATABASE_URL \
  -e DOPGATE_PUBLIC_URL \
  -e DOPGATE_ROOT_EMAIL \
  -e DOPGATE_SERVICE_KEY \
  dopbase/dopgate:latest

docker logs dopgate
```

An `-e` with only a name takes its value from Dopbase, so the password stays out
of your shell history. To pass another setting, store it and add its name.

<details>
<summary>Run it without Dopbase</summary>

```bash
docker run -d --name dopgate -p 8850:8850 \
  -e DOPGATE_DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DATABASE \
  -e DOPGATE_PUBLIC_URL=http://localhost:8850 \
  -e DOPGATE_ROOT_EMAIL=you@example.com \
  dopbase/dopgate:latest

docker logs dopgate
```

</details>

Pin a version tag in production. The [Docker image page](docs/self-hosting/docker.md)
covers tags and one-off commands, and [running with your app's stack](docs/self-hosting/with-your-app.md)
shows how to add Dopgate to your own Compose file.

## How it works

1. A person signs in with a password, a code, or single sign-on. An agent trades
   its own token.
2. Dopgate answers with a signed access token (an ES256 JWT) that lasts 15
   minutes by default.
3. Your backend checks the signature against Dopgate's public keys and reads
   `kind`: `human` for a person, `agent` for an agent.

An agent's token carries its owner and capabilities:

```json
{
  "sub": "agt_01JC8Z...",
  "kind": "agent",
  "owner": "usr_01JC8Y...",
  "capabilities": { "repo": "dopgate", "can_merge": false }
}
```

[Check an agent in your backend](docs/ai-agents/verify-in-your-backend.md) has
the code, and [token claims](docs/reference/token-claims.md) explains every
field.

## Documentation

| Page | Read it to |
| --- | --- |
| [Introduction](docs/guide/index.md) | Learn what Dopgate does and where it fits |
| [Quick start guide](docs/guide/quick-start.md) | Go from a clone to your first API call |
| [Add Dopgate to your app](docs/guide/add-to-your-app.md) | Connect your frontend and backend |
| [Environment variables](docs/reference/environment-variables.md) | Look up every setting and its default |
| [REST API](docs/reference/api.md) | Look up an endpoint |
| [Upgrading](docs/self-hosting/upgrading.md) | Move to a new version |

To browse the API in Swagger UI, set `DOPGATE_DOCS` to `true`, restart, and open
http://localhost:8850/api/docs. Every release is described in the
[changelog](CHANGELOG.md).

## Development

You need Rust 1.89 or newer, [Bun](https://bun.sh), and Docker for PostgreSQL.

```bash
bun install
bun install --cwd ui
bun run dev:db
bun run dev
```

`dev:db` starts PostgreSQL 18 in a container on port 55433. `dev` starts the API,
the console, and the docs together, and Ctrl-C stops all three:

| What | Where |
| --- | --- |
| API | http://localhost:8850/api/v1 |
| Swagger UI | http://localhost:8850/api/docs |
| Admin console (Vite) | http://localhost:9000 |
| Docs (VitePress) | http://localhost:9001 |

You don't need any secrets for this. `bun run dev` connects to the `dev:db`
database and creates root as `admin@example.com`. The root password and every
email show up in the same terminal.

### Tests

The tests use their own PostgreSQL container, on port 55432:

```bash
bun run test:db
bun run test
```

The end-to-end suites run the release binary through its CLI, its API, and the
console in Chromium. Install the browsers once:

```bash
bun install --cwd e2e
bun run --cwd e2e install:browsers
bun run test:e2e
```

[`e2e/README.md`](e2e/README.md) covers running one suite, the report, and
writing a spec.

Both database containers have no password and listen on 127.0.0.1 only. If one
from an older checkout still asks for a password, remove it with
`docker rm -f dopgate-dev-pg dopgate-test-pg` and start it again.

<details>
<summary>All scripts</summary>

| Script | Does |
| --- | --- |
| `bun run dev` | API, console, and docs together |
| `bun run dev:db` | Start the development PostgreSQL container on port 55433 |
| `bun run dev:app` | Only the API (`cargo run -- serve`) |
| `bun run dev:ui` | Only the console, with Vite on port 9000 |
| `bun run dev:docs` | Only the docs, with VitePress on port 9001 |
| `bun run build` | The release binary (console included) and the static docs |
| `bun run build:app` | Build the console, then the release binary that embeds it |
| `bun run build:ui` | Only the console, into `ui/dist` |
| `bun run build:docs` | Only the docs, into `docs/.vitepress/dist` |
| `bun run preview:docs` | Serve the built docs |
| `bun run test:db` | Start the test PostgreSQL container on port 55432 |
| `bun run test` | Console tests, then backend tests |
| `bun run test:ui` | Console tests (Vitest) |
| `bun run test:app` | Backend tests (`cargo test`) |
| `bun run test:e2e` | Every end-to-end suite, the coverage check, and the HTML report |
| `bun run test:e2e:cli`, `:api`, `:ui`, `:journeys` | One end-to-end suite |
| `bun run test:e2e:sandbox` | Start a server with sample accounts to click through by hand |
| `bun run test:e2e:help` | Every test script, flag, and tag |
| `bun run clean:test` | Delete test output, leftover test servers, and their schemas |
| `bun run lint` | ESLint for the console, Clippy for the backend |
| `bun run lint:ui` | ESLint for the console |
| `bun run lint:app` | Clippy with warnings as errors |
| `bun run typecheck:ui` | `vue-tsc` for the console |
| `bun run typecheck:e2e` | `tsc` for the end-to-end suites |
| `bun run format:app` | `rustfmt` |
| `bun run format:app:check` | Check formatting without changing files |
| `bun run clean` | Remove build output of the backend, the console, and the docs |
| `bun run docker:build` | Build the Docker image as `dopgate` |

</details>

<details>
<summary>Repository layout</summary>

| Path | What it holds |
| --- | --- |
| `app/` | The Rust backend: the `dopgate` binary, its migrations, and tests |
| `ui/` | The admin console (Vue 3, Vite, Tailwind), embedded into the binary at build time |
| `e2e/` | End-to-end suites that run the release binary: CLI, API, console, and journeys |
| `docs/` | The VitePress documentation site |
| `scripts/` | `dev.ts`, which starts the API, console, and docs together, `clean-test.ts`, `bench.ts` behind `bun run bench`, and the release scripts |
| `public/` | The logo and favicon the docs use |
| `Dockerfile`, `compose.yml`, `.env.example` | The image and the smallest PostgreSQL plus Dopgate stack |

</details>

## Security

Please don't report a vulnerability in a public issue. Use
[private vulnerability reporting](https://github.com/dophq/dopgate/security/advisories/new)
on GitHub, and leave out live credentials and user data. The
[security page](docs/reference/security.md) describes what Dopgate stores and
how it protects it.

## License

Dopgate is licensed under the [Apache License 2.0](LICENSE).
