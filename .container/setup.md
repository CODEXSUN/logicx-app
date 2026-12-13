# Manual local Frappe development installation

## Repository `.env` keys

Copy `.env.example` to `.env` in the repository root and fill only the values needed by
your local profile. `DB_PASSWORD` is the standalone PostgreSQL administrator password;
`LOGICX_ADMIN_PASSWORD` sets the initial Frappe administrator password on first setup.
For `dev-standalone.mjs verify`, `LOGICX_VERIFY_USER` and `LOGICX_VERIFY_PASSWORD`
select the login. Process environment values take precedence over `.env`, which takes
precedence over the credentials recorded during setup. Keep `.env` private and untracked.

## Local cx-frappe with CodeShip PostgreSQL

Use the `--cx-frappe-pg` profile with `cx-postgres` and `cx-redis` running
on `cx-network`. It creates a dedicated `logicx_dev` database and role in the
existing PostgreSQL server, reserves Redis databases 10 and 11, and starts
the `cx-frappe` Compose project using `frappe:v1`. The installer uses the
administrator credentials already configured inside the infrastructure
containers. Frappe receives its own generated database and Redis credentials.

```powershell
node .container/dev-standalone.mjs setup --cx-frappe-pg
node .container/dev-standalone.mjs verify --cx-frappe-pg
```

Use the same profile with `start`, `stop`, or `assets`. This profile shares
the Compose project and ports with the MariaDB profile. Run one at a time.
Open `http://127.0.0.1:7450/logicx-app` and sign in as `admin@tenant.com`.
For an existing installation, run `node .container/dev-standalone.mjs start --cx-frappe-pg`.
The helper restores the LogicX Redis account and starts Bench and the project's Nginx proxy using the existing volumes.
Both cx-frappe profiles publish a single loopback port. Nginx serves Desk, LogicX, API requests and assets on
`127.0.0.1:7450` and forwards `/socket.io/` to Bench realtime on the private Compose network.
Desk's development boot port is also 7450. Port 7455 has no host mapping.
The profile's `verify` command checks the Docker bindings, logs in, fetches the app and its assets,
then upgrades a polling session to WebSocket and connects to the authenticated Frappe namespace.
If the configured development login has changed, set `LOGICX_VERIFY_USER` and
`LOGICX_VERIFY_PASSWORD` in the repository `.env` or process environment for verification.
The site uses `LOGICX_ADMIN_PASSWORD` from the repository `.env` when set.
Otherwise read the generated `admin_password` from the ignored
`.cxship/cx-frappe-pg-development/config.json`.

## Local cx-frappe installation

Use this profile when `cx-mariadb` and `cx-redis` are running on the shared
`cx-network` in Docker Desktop. It builds the local `frappe:v1` image and
starts the `cx-frappe` Compose project with a fresh developer-mode site. The
site uses its own `logicx_dev` MariaDB database and database-scoped account.
The existing Redis must have databases 10 and 11 available for this site.
The installer creates a restricted Redis account and restores it on `start`
if the shared Redis container has restarted.

```powershell
node .container/dev-standalone.mjs setup --cx-frappe
node .container/dev-standalone.mjs verify --cx-frappe
node .container/dev-standalone.mjs stop --cx-frappe
node .container/dev-standalone.mjs start --cx-frappe
node .container/dev-standalone.mjs assets --cx-frappe
```

Open `http://127.0.0.1:7450/logicx-app` and sign in as `admin@tenant.com`.
Realtime shares the app's loopback port 7450. Set `LOGICX_ADMIN_PASSWORD` in the
repository `.env` before first setup to choose the site password, or read
the generated `admin_password` from the ignored
`.cxship/cx-frappe-development/config.json`. This fresh site has its own
credentials and data. Complete ERPNext company setup before entering business data.

## Standalone Docker Desktop installation

Use this path with the running `cxapp-redis` container on `cxapp-network`.
It creates the `cx-infra` Compose project with the official `postgres:19`
image and the LogicX development container. Set `DB_PASSWORD` in the repository
`.env` for the PostgreSQL `postgres` administrator. The Frappe site uses its
own `logicx_dev` database role and generated password.

```powershell
node .container/dev-standalone.mjs setup
node .container/dev-standalone.mjs verify
node .container/dev-standalone.mjs stop
node .container/dev-standalone.mjs start
node .container/dev-standalone.mjs assets
```

The first setup reserves empty Redis databases 10 and 11 for LogicX and creates
a restricted Redis account. Redis on this host does not have a persistent ACL
file. If it restarts, run the standalone `start` command to restore the account.
If Docker recreated `cxapp-network`, the same command recreates the Frappe
container on the current network and reuses its named volumes.
The app and realtime ports bind to loopback. PostgreSQL is available inside
the Compose network.

Open `http://127.0.0.1:4445/logicx-app` and sign in as `admin@tenant.com`.
Set `LOGICX_ADMIN_PASSWORD` in `.env` before the first setup to choose the
site password. Otherwise, setup generates it and records it as
`admin_password` in the ignored `.cxship/standalone-development/config.json`.
Complete the ERPNext company setup in Desk when you are ready to enter
business data.

## CodeShip-managed installation

This is an independent Frappe/ERPNext/LogicX development environment, not a Platform SDK consumer or a production release deployment. Use only the commands below from the repository root. Node 26 and Docker Desktop `desktop-linux` must already be available.

## Existing infrastructure

The script reuses `codebiz-infra-postgres-1` (PostgreSQL 17, internal `postgres:5432`) and `codebiz-infra-redis-1` (`redis:6379`) on the existing external `codebiz-infra_default` network. It never creates or restarts infrastructure services. Redis maintenance credentials come from CodeShip's existing encrypted local registry; PostgreSQL maintenance authentication stays inside its existing container.

One new application container, `logicx-dev`, is installed. It owns PostgreSQL database/role `logicx_dev`, Redis logical DBs 10 (cache) and 11 (queue), a restricted named Redis user, and volumes `logicx_dev_bench` and `logicx_dev_frontend_modules`. These are app storage within the existing servers, not new database/Redis servers. DBs 10 and 11 must be empty before first installation. Owner markers and the recorded installation ID protect cleanup.

The upstream development commits and base-image digest are fixed in `dev-versions.json`. PostgreSQL support is developmental; no production compatibility is claimed. LogicX currently requires ERPNext's Item DocType, so both upstream apps are installed. No upstream SQL or framework source is patched by this installer.

## Manual commands

```powershell
node .container/dev.mjs audit
node .container/dev.mjs setup
node .container/dev.mjs verify
node .container/dev.mjs stop
node .container/dev.mjs start
node .container/dev.mjs assets
```

To pause an active image build, run `node .container/dev.mjs cancel-build` in a second terminal. This stops only this installer's Docker/buildx clients and prevents later provisioning. If a previous interrupted Windows client left its buildx child orphaned, `node .container/dev.mjs recover-build` stops only the orphan matching this pinned LogicX image. Neither command restarts Docker or prunes shared build caches. Docker may need time to finish cancelling its current image operation.

`setup` audits, builds, provisions only owned app storage, installs the site, starts it, and verifies it. It refuses existing/partial installations rather than overwriting them. `start` never installs or migrates. Python source is editable through the mounted checkout; `assets` explicitly rebuilds the React interface. No watcher, automatic Git pull, deployment, or retry is enabled.

Visit `http://logicx.localhost:4445/logicx-app` (or `http://127.0.0.1:4445/logicx-app`). WebSockets use loopback port 4446. Sign in as `admin@tenant.com` using the previously approved password from Platform's private `.env`. This is a separate Frappe account, not shared Platform authentication. The required Frappe Administrator account uses the same approved password. Complete ERPNext's company/business setup yourself; the script does not invent company data.

The app is installed in developer mode. Frappe, realtime, scheduler and both workers run within the single development container. Redis servers are not started by Bench.

## Failure, cleanup and clean reinstall

Fix the maintained scripts, then explicitly run:

```powershell
node .container/dev.mjs reinstall --confirm-clean-development
```

For cleanup only:

```powershell
node .container/dev.mjs clean --confirm-clean-development
```

These commands permanently delete this recorded development site's database, queue/cache data and two app volumes. They validate container/volume installation labels, PostgreSQL owner comments and Redis reservation markers first. Unknown or changed ownership stops cleanup. Shared servers, shared volumes, other databases, other Redis DB numbers, source files and unrelated containers are retained. Redis FLUSHALL/FLUSHDB are never used. A clean reinstall is a manual destructive action, never an automatic retry.

Private configuration, state, error output and stage history live under ignored `.cxship/development/`, protected for the current Windows account. Infrastructure passwords are never mounted into the application. All mutating commands take CodeShip's existing exclusive operator lock; another owner's lock is never removed. Read failure logs privately because upstream exceptions may include data.

`node .container/dev.mjs diagnose` checks required Redis permissions and reads access failures for this installation's account only, without changing Redis or printing credentials. The required-command checks also run during setup before site creation. Redis `CLIENT LIST` is allowed because the RQ workers require it; global flush and other administration commands remain denied. Use diagnostics to identify a missing key/channel permission before correcting the maintained installer and running a clean reinstall.

Diagnostics also report connection/wait states for `logicx_dev` in PostgreSQL, without query text or application data. Verification checks the connected PostgreSQL server and role, the scheduler heartbeat, both workers, email login, the LogicX API/page, built JavaScript and the realtime endpoint.

The earlier unpublished release/Ubuntu prototypes are not used by this development entry point. Ubuntu remains stopped. No GitHub publication is part of this manual installation.

## Verified local installation — 20 November 2026

The clean script-driven installation passed on the existing PostgreSQL 17.12 and Redis services with Frappe/ERPNext 17 development revisions and LogicX 0.1.6. Verification passed for the connected database/role, all three installed apps, two workers, scheduler heartbeat, requested email login, LogicX page/API, JavaScript asset and realtime endpoint. Manual stop/start passed the same checks without reinstalling or migrating. The development app is running on the loopback ports above; ERPNext company/business setup remains manual.
