# LogicX Frappe on WSL

This kit prepares a local WSL2 Frappe/ERPNext/LogicX deployment as its own
Compose project. It uses the shared `cx-infra` PostgreSQL and Redis services
over `cx-network`; it does not create, restart, or take ownership of those
services. This is a local development/staging setup, not a production recipe.

## Audit before setup

Run from Ubuntu WSL after reviewing [AUDIT.md](AUDIT.md):

```bash
bash /home/sundar/cx/frappe/deploy/deploy.sh audit
```

The audit is read-only. `setup` runs the same audit first and exits before
changing resources when any prerequisite is blocked. It requires the LogicX
checkout to be clean and committed so the built image corresponds to a known
source commit. The intended WSL checkout is `/home/sundar/cx/frappe`.

The shared Redis service is managed by the CX Ship infra kit:

```bash
bash devkits/cxship/deploy/infra/redis/setup.sh
```

Run it separately for infrastructure maintenance. The LogicX app script will
not install Redis or alter `cx-infra`.

## Runtime layout

- Compose project: `logicx-app`.
- Site: `logicx.localhost`; URL: `http://localhost:14445/logicx-app`.
- Published proxy: `127.0.0.1:14445` only. The proxy is the only service with
  a host port.
- Shared services: `cx-postgres` and `cx-redis`, both expected to be healthy,
  attached to `cx-network`, and owned by Compose project `cx-infra`.
- Database: `logicx_app_db`, owned by the existing `cx_app` PostgreSQL role.
  Host, port, username, and password are read from Codexsun's
  `/home/sundar/cx/codexsun/deploy/.env`; the deploy audit checks that these
  credentials match the live `cx-postgres` container. A private database
  ownership comment protects this database from accidental reuse.
- Redis: a generated restricted ACL identity uses cache DB 12 and queue DB
  13. Both databases must be empty for a fresh install. Per-install marker
  keys prevent accidental reuse.
- Containers: `logicx-app-backend`, `logicx-app-websocket`,
  `logicx-app-queue-short`, `logicx-app-queue-long`,
  `logicx-app-scheduler`, and `logicx-app-proxy`.
- Volumes: `logicx-app_sites` and `logicx-app_logs`, labelled for this app.
- Private configuration and generated credentials: `$HOME/.cxship/logicx-app/private`.
  Backups: `$HOME/.cxship/logicx-app/backups`. Keep these on WSL's Linux
  filesystem; do not copy credentials into the Windows checkout.

`admin@admin.com` is the initial LogicX login identity. Setup reads its
password from `deploy/.env`, stores it in the private installation config, and
never prints it. The Frappe `Administrator` account uses the same password.

## Commands

```bash
bash deploy/setup.sh
bash deploy/deploy.sh audit
bash deploy/verify.sh
bash deploy/backup.sh
bash deploy/deploy.sh stop
bash deploy/deploy.sh start
```

`setup` builds from the clean checkout, creates the marked database and Redis
ACL/configuration, initializes the site once, starts the app services, then
verifies the proxy and app list. `start` requires the private installation
record and existing owned app resources. `stop` affects only this Compose
project. `backup` writes a PostgreSQL custom-format dump and sites-volume
archive to the private backup directory; keep backups protected as they may
contain customer data. There is no update/migration command yet: updates need
a separately reviewed, versioned backup and migration procedure.

The deployment script requires Bash, Docker Compose v2, Python 3, `curl`, and
`ss` inside WSL. It does not require Node on the WSL host. A company and
operational ERPNext configuration still need to be completed through the app.
