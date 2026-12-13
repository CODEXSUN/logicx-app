# LogicX WSL deployment audit

Snapshot recorded 2026-12-13. This is an inventory and deployment plan; no
LogicX container, database, Redis ACL, volume, or site was provisioned.
Secret values are intentionally omitted.

## WSL and Docker

- Distribution: Ubuntu 26.04.1 LTS under WSL2; kernel
  `6.18.58.1-microsoft-standard-WSL2`; Linux user `sundar`.
- WSL Docker Engine is available with Docker Compose 2.40.3. Docker Desktop's
  Windows engine was stopped during the audit; commands must target the WSL
  engine.
- WSL has no Node executable. The LogicX deployment script uses Bash, Python,
  and Docker CLI on the host instead.
- Shared external bridge `cx-network` exists (`172.18.0.0/16`, gateway
  `172.18.0.1`).
- `cx-postgres` is healthy, owned by Compose project `cx-infra`, uses image
  `cx-postgres:19.0`, and is attached to `cx-network`. It has the
  `cx-infra_postgres-data` volume and publishes PostgreSQL on
  `127.0.0.1:5432`.
- PostgreSQL currently contains `coditz_db`, `cx_aaran_db`, `cx_demo_db`,
  `cx_digiter_db`, `cx_master_db`, and `postgres`. The configured shared
  connection identity is `cx_app`. No `logicx_app` role or database was found.
- No `cx-redis` container or Redis volume exists in this WSL Docker engine.
  Its maintained CX Ship setup kit is at
  `devkits/cxship/deploy/infra/redis`; the Redis setup has not been run.
- Other existing app containers were healthy during the snapshot, including
  `cx-aaran`, `cx-billing`, `cx-ecommerce`, `cx-zuno`, `cx-digiter`,
  `cx-coditz`, `codexsun-platform`, `cx-mcp-server`, and `cx-postgres`.
  Their state is outside this LogicX deployment's ownership.
- Loopback port `14445` was free. Existing services use other ports, including
  `4180/5180`, `4190/5190`, `15130/15135`, `15140/15145`, `15170/15175`,
  `5432`, and `6180/6185`.

## Source and blockers

- LogicX checkout: `/mnt/d/workspace/apps/logicx-app`, sourced from the
  Windows workspace mount. Its Git working tree contains pending changes and
  untracked files; the deployment script therefore refuses to build it until
  the owner finalizes and commits the intended source.
- The WSL Linux filesystem has ample space for a private install and backups;
  the deployment kit places those under `$HOME/.cxship/logicx-app`, rather
  than on `/mnt/d`.
- The planned deploy audit is expected to block on the missing `cx-redis` and
  dirty LogicX checkout. Redis must first be provisioned by the owner through
  the existing shared `cx-infra` kit. This app kit will not bootstrap it.

## Planned deployment boundary

The app is a separate Compose project named `logicx-app`, connected to
`cx-network`; infrastructure remains owned by `cx-infra`. PostgreSQL database
and role are both `logicx_app`. Redis cache/queue use DB indices 12 and 13.
The sole host-published app port is `127.0.0.1:14445`, served by
`logicx-app-proxy`; the remaining services are backend, websocket, two queue
workers, and scheduler. Persistent sites/logs volumes are named
`logicx-app_sites` and `logicx-app_logs`.

The planned site is `logicx.localhost`, reachable at
`http://localhost:14445/logicx-app`. Generated admin and service credentials
are kept only in mode-restricted files under the WSL user's private
`.cxship/logicx-app/private` directory. No credentials are recorded here.

The WSL Docker root filesystem was approximately 1 TB total, with about 43 GB
used and 914 GB free. The `/mnt/d` mount was approximately 466 GB total, with
about 400 GB used and 67 GB free at audit time.
