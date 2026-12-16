# Enrolment Sync

Enrolment Sync imports CSV enrolments into PostgreSQL 16. The React web interface and the PHP 8.4 CLI use the same validation, preview, and apply rules.

See the [team workflow](CONTRIBUTING.md) for planning tasks, creating branches, and opening pull requests.

## Run with Docker Compose

> [!IMPORTANT]
> Start Docker and wait until `docker info` succeeds. On Windows, use Docker Desktop with the Linux engine. Docker must be able to pull the base images on the first build. If port `5173` is already in use, set `WEB_PORT` to a free port and use that port in the app and test URLs.

From the repository root, run:

```sh
docker compose up --build
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite serves the React application and proxies `/api` to PHP. PostgreSQL and PHP are reachable within the Compose network.

The readiness endpoint is `GET /api/health`. It returns HTTP 200 when PostgreSQL responds and HTTP 503 when the connection is unavailable.

Set `WEB_PORT`, `DB_NAME`, `DB_USER`, or `DB_PASSWORD` in the environment or a local `.env` file to override the local defaults. PostgreSQL uses these settings when it first initializes its volume. The default database name, username, and password are all `sync`.

## Use the web interface

1. Click anywhere in the dashed area or drop one CSV up to 64 MiB. You can also paste CSV text with its header. File selection starts upload and preview automatically.
2. In the preview, filter by result or reason and expand an update to see its field changes. Use **Fix** or **Fix all** when an automatic correction is available. Use **Edit manual here** to supply a missing or ambiguous value, or **Resolve role conflict** to compare the rows and select one. The latest correction can be undone before apply.
3. Apply the import. The result includes created, updated, unchanged, skipped, and conflicting counts. The synchronised percentage is created plus updated plus unchanged, divided by all data rows. Snapshot suspensions are reported separately.
4. Download `rejects.csv` for unresolved input errors and conflicts. It includes the effective values for those rows, their original row number, and the reason code. The export prefixes spreadsheet formula-like values with an apostrophe for safer review. Update the source system or CSV if the same correction should carry over to a future export.

For a complete course snapshot, open **Import options**, select **Complete list for one course**, and enter its course code. A changed preview must be reviewed again before apply. Use **EN** or **ID** to switch language. The theme control offers Light, Dark, and System, which follows the device setting. On mobile, the theme selector displays the current choice. The web interface is a localhost reviewer demo. Uploads and reports expire after 24 hours and are cleaned up when later uploads arrive.

## HTTP API

| Endpoint | Behaviour |
| --- | --- |
| `POST /api/imports` | Upload multipart `file` and optional `snapshot_course`. Returns the preview and its ID. |
| `GET /api/imports/{id}` | Read the current preview or result. Supports `page`, `action`, `reason`, `related=<line>`, `view=fixed`, and `view=suspensions`. |
| `POST /api/imports/{id}/repair` | Send the current preview `token` and a `mode` of `fix`, `all`, `edit`, `choose_role`, or `undo`. Supply `line` for row actions and `field` and `value` for an edit. Returns the revised preview. |
| `POST /api/imports/{id}/apply` | Confirm the preview with its `summary.token` as JSON `{"token":"..."}`. Returns HTTP 409 if stored data changed and the preview was refreshed. |
| `GET /api/imports/{id}/rejects` | Download the applied report's invalid and conflicting rows as CSV. |

POST requests use the `X-Import-Request: 1` header. The browser and API use one origin through Vite.

## Use an MCP client

Start Docker Compose as described above. With Node 22.12 or later, install and build the separate stdio server from the repository root:

```sh
npm --prefix mcp ci
npm --prefix mcp run build
```

Configure your MCP client to launch `node` with the absolute path to `mcp/dist/server.js` as its argument. For clients that use an `mcpServers` configuration, an example is:

```json
{
  "mcpServers": {
    "enrolment-sync": {
      "command": "node",
      "args": ["/absolute/path/to/enrolment-sync/mcp/dist/server.js"],
      "env": { "WEB_PORT": "5173" }
    }
  }
}
```

Use the same `WEB_PORT` for Docker Compose and the MCP process. The adapter contacts `127.0.0.1`. Give `preview_import` an absolute path to the CSV, such as the bundled `sample/enrolments_sample.csv`. The client receives the visible report values, including names and email addresses when present. Use the bundled sample or other synthetic data for demonstrations.

| Tool | Operator action |
| --- | --- |
| `preview_import` | Send `path` for a regular import. Add `snapshot_course` only when the file is the confirmed complete list for that course. The response supplies `import_id` and `preview_token`. |
| `get_import_report` | Pass `import_id` and optional `page`. Use one of `action`, `reason`, `related`, or `view` to focus the report. `view` accepts `fixed` or `suspensions`. `related` takes a data row number. |
| `repair_import` | Pass `import_id`, `preview_token`, and `mode`. The modes are `fix`, `all`, `edit`, `choose_role`, and `undo`. Supply `line` for a row action and `field` and `value` for `edit`. Review the new preview and use its new token. |
| `apply_import` | After explicit operator confirmation, pass `import_id` and the reviewed `preview_token`. If the preview changed, read it again through `get_import_report`. Repeating an accepted apply returns the existing result. |
| `export_rejects` | Pass the applied `import_id` to save `rejects.csv` locally. The tool returns the file path. Set `ENROLMENT_SYNC_REJECTS_DIR` to choose the output directory. The default is `enrolment-sync-rejects` under the OS temporary directory. |

Each server process holds its own import IDs and tokens. If the MCP client restarts the process, preview the CSV again. The regular HTTP upload and expiry limits apply. Set a tool timeout of at least three minutes when trying a large file, if your client allows it.

For a quick demo, preview the bundled CSV as a regular import. Inspect rows with `action: "conflict"`, then run `repair_import` with `mode: "all"` to fix the automatically eligible email. Review the result and confirm apply with the new token. Use `export_rejects` for the unresolved rows.

To run the stdio integration checks, point the tests at a disposable localhost Compose stack. The checks write synthetic enrolments:

```sh
npm --prefix mcp test
npm --prefix mcp test -- --large
```

## Operational scope

This importer uses its own PostgreSQL schema with one role per email and course. Apply writes to that schema. The web setup uses the PHP development server and is intended for localhost use. Corrections are specific to an upload preview and its applied report, which expires with the upload. Source systems retain their own records and must receive any correction intended for future exports. [PHP built-in server manual](https://www.php.net/manual/en/features.commandline.webserver.php)

A live Moodle deployment needs a Moodle integration that maps users, courses, enrolment methods, and role assignments. Confirm the institution's role model first. Moodle supports simultaneous role assignments in the same course. [Moodle Enrolment API](https://moodledev.io/docs/5.2/apis/subsystems/enrol) · [Moodle role assignments](https://docs.moodle.org/502/en/Assign_roles#Multiple_assignments)

## Preview a file

Compose initializes the schema before PHP starts. Use the sample export to run a dry-run in the API container:

```sh
docker compose exec api php bin/sync import --file sample/enrolments_sample.csv --dry-run --format=json
```

Dry-run compares valid rows with PostgreSQL in a read-only transaction. JSON output contains each one-based data row with its action and reason code. Use `--format=text` for tab-separated results.

## Apply a file

Run the same command without `--dry-run`:

```sh
docker compose exec api php bin/sync import --file sample/enrolments_sample.csv --format=json
```

A regular import preserves enrolments that are absent from the CSV. To suspend active enrolments absent from a complete single-course snapshot, run a preview and apply using its token:

```sh
php bin/sync import --file complete-math.csv --snapshot-course MATH200 --dry-run --format=json
php bin/sync import --file complete-math.csv --snapshot-course MATH200 --preview-token <token> --format=json
```

Review `snapshot.enrolments` and copy `snapshot.preview_token` from the preview. Supply the same file and course when applying. If the file or relevant database data changes, generate and review a fresh preview. Empty snapshots, snapshots that contain rows for other courses, and snapshots with invalid or conflicting rows block suspension. A regular import can still handle valid rows from those exports.

## Run checks

```sh
php tests/preview.php
php -d memory_limit=128M tests/preview.php --large
php tests/postgres-preview.php
node tests/http.mjs http://127.0.0.1:5173
```

The first two checks use temporary files without requiring PostgreSQL. The PostgreSQL check creates and removes a private test schema in the configured database. Use a test database with permission to create schemas. Run the PHP checks with `docker compose exec api` to use the Compose services. The HTTP check needs the web stack running and creates synthetic enrolments, so point it at a disposable test instance. Let `--large` finish before using the same web stack for a manual demo. The PHP development server can queue other requests while processing a large CSV.

On PHP 8.4.28 and PostgreSQL 16.16, a CLI dry-run with an empty database produced 200,000 verified JSON results under `memory_limit=128M`. Under the same limit, apply stored all 200,000 enrolments and a second apply reported all 200,000 as unchanged. The PostgreSQL check also covers two competing writers, snapshot confirmation and scope, and rollback after a failure in the second write batch.

With PHP running at `memory_limit=128M`, add `--large` to the HTTP check to generate a 200,000-row upload and verify both preview and apply. Both passed in local verification with PostgreSQL 16.16. A separate upload over 64 MiB returned HTTP 413. Run `npm audit` from `web/` to check the current frontend lockfile for known advisories.

A clean export of commit `4233ba5` also passed Docker Compose startup with the Docker Desktop Linux engine. The React page and PostgreSQL readiness endpoint returned HTTP 200. The container CLI preview classified the starter file as 32 creates, two skips, and two conflicts. The PostgreSQL integration checks and the 200,000-row HTTP preview and apply passed with the container's PHP memory limit set to 128 MB.

## Run the setup on your host

Use PHP 8.4 with `pdo_pgsql` and `pdo_sqlite`, Node 22.12 or later in the Node 22 series, and a running PostgreSQL 16 instance for database readiness and dry-run.

Start PHP from the repository root:

```sh
php bin/sync create-schema
php -d memory_limit=128M -d upload_max_filesize=64M -d post_max_size=65M -d max_execution_time=120 -S 127.0.0.1:8080 -t public public/index.php
```

Start Vite in a second terminal:

```sh
cd web
npm ci
npm run dev
```

Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in PHP's environment if your database differs from the defaults. The default host and port are `127.0.0.1:5432`. From `web/`, run `npm run build` for the localization check, TypeScript check, and frontend build. Run `npm run check:i18n` to check catalog parity and direct UI copy on its own.
