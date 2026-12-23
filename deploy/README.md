# LogicX WSL manual deployment

This separate stack runs pinned ERPNext/Frappe `v16.60.0`, MariaDB, Redis, and Frappe. The LogicX app is checked out from `https://github.com/CODEXSUN/logicx-app.git` into a WSL directory and bind-mounted into the Frappe service. The local repository source is not copied into the image. The checked repository currently exposes a `main` branch; choose the ref explicitly for every setup.

## Prepare

Use the Ubuntu-26.04 WSL Docker Engine and install Git in WSL. From the repository root, make the private runtime file and edit it without committing it:

```sh
cp deploy/.env.example deploy/.env
${EDITOR:-vi} deploy/.env
```

Set these values in `deploy/.env`:

- `FRAPPE_SITE_NAME`, `FRAPPE_BIND_ADDRESS`, `FRAPPE_HTTP_PORT`, `FRAPPE_SOCKETIO_PORT`, `FRAPPE_SOCKETIO_HOST_PORT`, and `FRAPPE_DB_NAME`
- `FRAPPE_SITES_PATH`, `FRAPPE_LOGS_PATH`, and `LOGICX_APP_PATH` (WSL absolute paths writable by the Frappe container user)
- `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_ROOT_PASSWORD`, and `MARIADB_PASSWORD`
- `FRAPPE_ADMIN_PASSWORD`, `REDIS_USERNAME`, and `REDIS_PASSWORD`

Choose an explicit branch or tag in the WSL shell. The setup script requires it and does not default to `main`:

```sh
export LOGICX_GIT_REF='main' # replace with the branch or tag you intend to deploy
docker info
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml config --quiet
sh ./deploy/setup.sh
```

The script checks that the GitHub ref exists and that any existing app checkout has the expected origin and no local changes. It then checks out that ref, builds the pinned Frappe image, waits for MariaDB and Redis, creates a fresh site, builds LogicX assets, and starts Frappe. Existing site directories are preserved and cause initialization to stop. The script never deletes volumes or site data.

The expected GitHub repository and its `main` branch were reachable during review. A private repository/ref requires valid GitHub authentication in WSL. The script reports an inaccessible or missing ref before starting services.

## Verify

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml ps
curl -fsS -H 'Host: logicx.localhost' http://127.0.0.1:4445/api/method/ping
curl -fsSI http://127.0.0.1:4445/logicx-app
curl -fsS 'http://127.0.0.1:9001/socket.io/?EIO=4&transport=polling'
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml exec frappe bench --site logicx.localhost list-apps
```

Confirm `logicx_app` appears in the installed app list and that the LogicX page and frontend assets load. The Socket.IO request should return a polling handshake. For a later selected app ref, first inspect the existing site and data; then update the WSL checkout and run `bench --site logicx.localhost migrate` deliberately. Rebuilding or fetching code alone does not migrate a site.

Never commit `deploy/.env`; do not use `down -v` or remove the dedicated volumes during review.
