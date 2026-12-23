# LogicX WSL live test

This stack is isolated from the manual development flow under `.container/`. It uses dedicated `lx-deploy-*` containers, network, and MariaDB/Redis volumes. It binds HTTP and Socket.IO to WSL loopback only.

## Prepare

Use the WSL Ubuntu-26.04 Docker Engine. Keep `deploy/.env` private and ignored. Set the blank username/password entries there, keep the site name `logicx.localhost`, and use new WSL sites/logs directories. Do not reuse or clean an existing site or volume. If the target site directory or either `lx-deploy-*` database volume already exists, stop and review it before continuing.

From the repository root, validate the config:

```sh
docker info
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml config --quiet
```

Create the configured sites/logs directories only after confirming they are unused and writable by the Frappe container user.

## Install and start

The `init` profile creates only a fresh site and refuses an existing site directory. After Sundar confirms the private config is ready:

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml --profile install run --rm --build init
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml up -d --build frappe
```

## Verify

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml ps
curl -fsS -H 'Host: logicx.localhost' http://127.0.0.1:4445/api/method/ping
curl -fsSI http://127.0.0.1:4445/logicx-app
curl -fsS 'http://127.0.0.1:9001/socket.io/?EIO=4&transport=polling'
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml exec frappe bench --site logicx.localhost list-apps
```

Confirm `logicx_app` appears in the installed app list and that the LogicX page and frontend asset load. The last curl should return a Socket.IO polling handshake. Existing site schema changes need `bench --site logicx.localhost migrate`; rebuilding does not migrate a site.

Never commit `deploy/.env`. Do not use `down -v` or remove the dedicated volumes during review.
