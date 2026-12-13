# LogicX

LogicX is a Frappe application foundation for building a custom business system on top of ERPNext.

The application contains no storefront, payment integration, cart, checkout, order, or fulfillment module.
It provides one `LogicX Product` DocType linked one-to-one with the ERPNext `Item` DocType.

The `/logicx-app` administration interface uses React, Vite, and a local CSS surface.
It includes a product overview, product management, responsive navigation, and Frappe session actions.

## Requirements

- Frappe Framework
- ERPNext

## Install

For local Docker Desktop development, follow [the installation guide](.container/setup.md).
Run `node .container/dev-standalone.mjs setup --cx-frappe-pg` to create a new
site using CodeShip's existing `cx-postgres` and `cx-redis` services. The guide
also covers the MariaDB and standalone PostgreSQL profiles. All profiles use the revisions
pinned in `.container/dev-versions.json`.

For the separate WSL Frappe/ERPNext stack backed by the shared `cx-infra`
services, use the [WSL deploy kit](deploy/README.md).

From a Frappe Bench directory:

```bash
bench get-app logicx_app https://github.com/CODEXSUN/logicx-app.git
bench --site <site-name> install-app logicx_app
```

ERPNext must already be installed on the target site.

The internal app name is `logicx_app`; hyphens are not valid in a Python/Frappe package name.

## Migrate and upgrade

```bash
bench --site <site-name> migrate
bench update --apps logicx_app
```

Future schema migrations can be registered in `logicx_app/patches.txt`. Runtime hooks belong in
`logicx_app/hooks.py`.

## Version and release tools

Show and validate the current version:

```bash
npm run version:show
npm run check:versions
```

Choose the next version from GitHub tags and add a changelog section. When no
version tags exist on `origin`, the helper uses `1.0.1`:

```bash
npm run version:bump -- --title "Version title" --no-database-update
```

Use `--database-update` when the release changes a DocType, patch, or database contract.

Review the GitHub publish plan without changing files or Git history:

```bash
npm run github:now -- --dry-run
```

After reviewing the paths, publish a versioned commit from the current branch
with explicit paths. This helper never stages private `.env` files and does
not create a release tag; tags trigger the separate image publication flow.

```bash
npm run github:now -- --title "Release title" --path deploy --path .container --yes
```

The same Python release tools are available as native Bench commands:

```bash
bench --site <site-name> logicx-release show
bench --site <site-name> logicx-release check
bench --site <site-name> logicx-release bump --title "Version title" --no-database-update
bench --site <site-name> logicx-release github-now --dry-run
```

The interactive command reviews the version and commit subject before pull, stage, commit, and push.
The release history is in [`docs/changelog.md`](docs/changelog.md).

## Current domain model

`LogicX Product` adds a small e-commerce projection over an ERPNext
`Item` while keeping ERPNext as the source of truth for the item name and item group.

General Master supplies the production heads `Colour`, `Size`, `Production Process`,
`Machine Type` and `Buyer`. Other heads remain free text. For a new choice, request
`GET /api/resource/General%20Master` with Frappe filters for the exact `type`
and `active = 1`. Display `master_name` and persist `name` in the existing
production Link field. Resolve a saved value by ID and type, including inactive
records. Buyer details use the full `description` field.

The five legacy resources expose the same IDs to existing clients. Document
writes synchronize the corresponding label and Buyer details in the same
transaction. Keep these records and deactivate a General Master to retire it.
The demo fixture ledger continues to point to its original resource IDs.

Before deploying this consolidation, pause writes and take a restorable site
backup. Run `bench --site <site> execute logicx_app.patches.v0_1.consolidate_masters.dry_run`
to inspect the old-to-new ID map, collisions and reference counts. Resolve any
reported collisions before migration. Run `bench --site <site> migrate`, repeat
the dry run and verify that all actions are `mapped` with matching relation
counts and digests. Roll back the source and matching site backup together.

LogicX Order accepts an optional declared `order_qty` immediately after Order Name.
The resource accepts positive whole pieces up to 9,007,199,254,740,991 and returns
decimal digits or null. Detail quantities continue to supply ordered totals in
dashboards and reports. A difference between the declaration and the details is
valid. The one-time migration initializes blank declarations from nonempty details
with valid quantities. After migration, inspect disagreements using
`bench --site <site> execute logicx_app.patches.v0_1.backfill_order_qty.audit`.

On Order creation, send `ocr_mode: "Auto"` with a blank or omitted OCR, or
`ocr_mode: "Manual"` with an entered OCR. Existing callers supplying only an OCR
use Manual mode. The database allocates `OCR-00001`-style codes when saving.
The automatic namespace (OCR, a dash and at least five digits, case-insensitive)
is reserved. Existing occupied codes are skipped. Failed saves may leave gaps.
The response contains the final OCR and the separate permanent Order document
name. For retries, reuse a UUID in `ocr_request_id` for the same creation
attempt. A duplicate request raises a validation or unique-key error. Authorized
clients can look up their original record by that key.

Optional `buyer` links to a Buyer-typed General Master. Optional `style_no` is
the Order's default style. An explicit source detail style takes precedence.
Production suggestions and Variant Report grouping use the originating detail,
and a new Task can default from the Order. A bundle's used source row retains
its effective style. Migration fills a blank header only when every detail row
has the same nonblank style. Existing Orders have no inferred Buyer.

## License

MIT

## Local MCP governance

For local development, connect over Streamable HTTP at `http://127.0.0.1:8081/mcp` using the [local MCP setup](../../mcp-governance/docs/operations/MCP-RUNTIME.md#connect-from-a-workspace-repository). Read `governance://guides/index` and follow the resources for your task alongside this repository's instructions. If MCP is unavailable, use the [checked-in governance index](../../mcp-governance/docs/mcp-governance.md).
