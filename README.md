# Questify

Rails API and React/TypeScript UI, served together from one local origin.
The current implementation covers foundation phases P01–P03, not the full product.

## Run locally

Requires Docker with Compose and GNU Make. Ruby, Node, PostgreSQL and Chromium
run inside the pinned containers; no host Ruby/Node installation is needed.

```sh
make setup   # Install dependencies and prepare development/test databases
make dev     # Build the UI and start Rails + PostgreSQL
```

Open **http://localhost:3000** for the UI. The API is on the same server, for
example **http://localhost:3000/v1/bootstrap**. Guest connection/logout are
available; account forms and product screens are not implemented yet.

Rails reloads Ruby changes in development. After changing the UI, run `make build`
in another terminal and reload the browser. There is no separate Vite dev server
or hot reload. PWA updates follow the browser's normal lifecycle; close all app
tabs and reopen if an older worker is still controlling the page.

`make jobs` runs the optional local queue worker in another terminal. Email uses
the test adapter, so nothing is sent to real recipients. Ctrl-C stops foreground
processes; `make stop` stops Compose services without deleting stored data.

## Verify

```sh
make test       # API + frontend + strict build + integrated browser tests
make test-api   # Rails only
make test-ui    # Frontend unit tests only
make test-e2e   # Built UI + API browser tests
```

Tests use dedicated test databases. Do not run separate API/browser test commands
concurrently against them. `make help` lists commands. The Makefile exports your
host UID/GID for container-created files and never resets databases or deletes
volumes.

## Foundation scope

- **P01:** pinned toolchain/locks, PostgreSQL, durable Solid Queue and test runners.
- **P02:** guest/account APIs, CSRF/session guards, verification/reset tokens,
  shared rate limits and browser namespace boundaries.
- **P03:** branded responsive shell, official assets/fonts, optional installation,
  public-only offline caching and cross-tab logout.

Production proxy/source-IP trust, HTTPS deployment, installed-device/browser and
assistive-technology qualification remain open. Full account screens, tasks,
sync/import/export, companion and sleep features require later phases.

See [foundation evidence](docs/foundation-verification.md) and the
[architecture boundary](docs/adr/0001-foundation.md).
