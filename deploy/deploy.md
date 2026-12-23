# Manual WSL deploy test

Use Ubuntu-26.04 WSL from the repository path `/mnt/c/workspace/worktree/logicx-backend`. This guide runs the direct Compose commands against a prepared deployment: the private `deploy/.env`, an existing built local image, and a LogicX checkout mounted at `LOGICX_APP_PATH` must already be ready. The commands below do not fetch LogicX from GitHub.

## 1. Check Docker and private config

Keep credentials only in the ignored `deploy/.env`; never paste them into commands or this document. Stop if the configured site path or either `lx-deploy-*` volume already exists with data.

```sh
cd /mnt/c/workspace/worktree/logicx-backend
docker info
test -f deploy/.env
```

## 2. Validate Compose

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml config --quiet
```

## 3. Initialize a fresh site

This uses the existing locally built image and mounted app checkout. It has no `--build` flag and does not fetch LogicX from GitHub.

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml --profile install run --rm init
```

## 4. Start Frappe

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml up -d frappe
```

## 5. Verify services and app

The default site URL is <http://logicx.localhost:4445/logicx-app>. HTTP uses port `4445`; Socket.IO uses host port `9001`.

```sh
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml ps
curl -fsS -H 'Host: logicx.localhost' http://127.0.0.1:4445/api/method/ping
curl -fsSI http://127.0.0.1:4445/logicx-app
curl -fsS 'http://127.0.0.1:9001/socket.io/?EIO=4&transport=polling'
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml exec frappe bench --site logicx.localhost list-apps
```

Confirm the ping succeeds, the LogicX page responds, the Socket.IO request returns a polling handshake, and `logicx_app` appears in the installed app list.

Do not initialize over an existing site or data. Never use `down -v`; it removes deployment volumes. Never include credentials in this guide or commit `deploy/.env`.
