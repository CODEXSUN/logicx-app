# Manual WSL deploy

Use Ubuntu-26.04 and the repository at `/mnt/c/workspace/worktree/logicx-backend`. The small local image contains Bench tooling and setup scripts only. Bench fetches Frappe, ERPNext, LogicX, and enabled optional apps from their GitHub repositories at the refs below.

## Configure

```sh
cd /mnt/c/workspace/worktree/logicx-backend
cp deploy/.env.example deploy/.env
${EDITOR:-vi} deploy/.env
```

Fill credentials privately in the ignored `deploy/.env`. Set `LOGICX_GIT_REF` to an explicit available branch or tag; the verified public repository is `https://github.com/CODEXSUN/logicx-app.git`, where `main` was reachable during review. Optional apps default to `false`; set a switch to `true` to fetch and install that app on the fresh site. Choose all switches before first setup.

If changing the database name, set `FRAPPE_DB_NAME` and `MARIADB_DATABASE` to the same alphanumeric/underscore identifier. The configured `MARIADB_USER` must also be an alphanumeric/underscore identifier.

The Frappe apps use these exact version-16 commit pins:

- Frappe: `1e59ebb8121933131de8bea83d58e8e6c80ac43b`
- ERPNext: `d22758970c61af330a666f1e2720eb8ed78750c4`
- CRM: `3f710ff8f656032a52e9ba7a582d760d78df0d2a`
- HRMS: `e1cfb4c16c6370ef857a32c7898effe4c5387c2d`
- India Compliance: `78587ee0c16d20992cbd35cea940ec54abb1da08`

Only when both configured sites/logs paths are absent, create fresh host directories for them. The Bench container uses UID/GID 1000. If either path already exists, inspect it and stop if it contains any data:

```sh
sudo install -d -o 1000 -g 1000 /home/sundar/logicx/sites /home/sundar/logicx/logs
```

Check the private configuration and run the setup script:

```sh
docker info
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml config --quiet
sh ./deploy/setup.sh --check
sh ./deploy/setup.sh
```

The script stops if either host path has data, the configured site exists, or a dedicated deployment volume already exists. It bootstraps the pinned Bench, creates only a fresh site, and starts the separate MariaDB, Redis, and Frappe services. Existing install refs or optional-app settings cannot be changed by restarting; the script stops for review and never automatically uninstalls an app.

## Verify

The default page is <http://logicx.localhost:4445/logicx-app>; HTTP uses port `4445`, and Socket.IO uses host port `9001`.

For a read-only runtime check against an existing install, run `sh ./deploy/setup.sh --verify`. This checks the ping endpoint, LogicX page, frontend index and referenced JS/CSS bundles, installed apps against the optional-app switches, and Socket.IO handshake. It skips fresh-install preflight and does not build, start, recreate, or initialize services or site data. HTTP checks retry briefly to allow startup to settle.

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml ps
curl -fsS -H 'Host: logicx.localhost' http://127.0.0.1:4445/api/method/ping
curl -fsSI http://127.0.0.1:4445/logicx-app
curl -fsS 'http://127.0.0.1:9001/socket.io/?EIO=4&transport=polling'
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml exec frappe bench --site logicx.localhost list-apps
```

Confirm the ping, LogicX page, and Socket.IO handshake succeed and installed apps match the enabled switches. Do not use `down -v`, delete volumes, or include credentials in this document. Keep `deploy/.env` private and untracked.
