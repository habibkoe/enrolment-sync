# Decisions

## MCP import workflow

The optional stdio adapter calls the loopback HTTP API. This keeps CSV validation, report pagination, repair rules, snapshot safeguards, and transactional writes in the existing import core. The MCP process uses the same `WEB_PORT` as the local Compose application.

An import in MCP receives a process-local ID and an opaque token tied to its current API preview revision. Apply uses the copy of the CSV that the API stored during preview. Repair issues a new token, and a stale apply requires the operator to read the refreshed report before trying again. A retry with the accepted token returns the API's saved result. Restarting the MCP process requires a fresh preview. These choices keep confirmation tied to the same upload without introducing a second persistent job store.

MCP returns one report page per call and saves rejects in a unique local directory. Report contents are visible to the MCP client, so reviewer demonstrations use synthetic CSVs. Operator confirmation happens in the client before `apply_import`, and the server requires the reviewed token before asking the API to write.

## Web UI language

English is the default and fallback language for the entire web application. Indonesian is available through an explicit language choice. Application-authored copy, including button and field labels, status messages, and text announced by assistive technology, must come from the shared translator and be defined under matching keys in `en.json` and `id.json`. This applies to all pages and components.

The paired catalogs keep both languages complete as the interface changes. Imported values and filenames remain data. API and CLI identifiers and CSV headers remain stable. The web interface translates the labels and messages it presents for them. Hardcoded UI copy and missing translations block approval under the [PR review rules](docs/PR_REVIEW.md#localization).

## Enrolments missing from a CSV

The brief treats the CSV as the source of truth. A CSV can represent a partial export or a complete snapshot, and the file alone does not establish its scope.

By default, an import preserves existing enrolments that are absent from the CSV. An operator can explicitly declare a complete snapshot and select its scope. The preview lists the active enrolments in that scope that are absent from the snapshot. Applying the snapshot after confirmation sets those enrolments to `suspended`.

We chose suspension because it preserves the enrolment record and allows recovery if the operator selected the wrong scope. The trade-off is that the database retains suspended records while the active enrolments reflect the snapshot. An empty or invalid export that makes absence uncertain must block the suspension step. A rejected or stale row that can be associated with an existing enrolment must preserve that enrolment under the normal validation and freshness rules.

The current scope selector supports one course per snapshot. We block suspension if the file is empty, contains a row for another course, or contains an invalid row or role conflict. This lets the operator fix the file and confirm a fresh preview. Duplicates and stale rows with a valid identity count as present. A preview fingerprint covers the normalized import decisions and affected stored records. Apply recomputes it under the writer lock before writing anything so a stale confirmation fails safely.

A suspension preserves the source timestamp and records that the local snapshot caused the status change. If the same active source record reappears, the import can restore its status at the same timestamp. Other equal-timestamp edits still follow the normal freshness rule.

## CSV validation and dry-run

- The normalised email and the trimmed course code identify an enrolment. Two roles for that identity conflict within one export. Valid rows establish the group before duplicate checks, so a role conflict takes precedence over a duplicate. Invalid rows are reported individually and excluded from those checks.
- Extra header columns are accepted and ignored by the import core. The starter uses a `notes` column. Missing or duplicate required header columns and malformed records fail the file. A short data record is validated as a row with missing values. CSV accepts UTF-8 with an optional BOM, quoted fields, and quoted line breaks. Each record has a 256 KiB size limit.
- Email is trimmed and lowercased. Names are trimmed and whitespace runs collapse to one space while preserving spelling and case. Course-code case is preserved. Course codes can be up to 255 bytes, leaving room for the normalized email in the database index. A required value outside its accepted range, such as an unsupported role or status, uses `missing_field` because the fixed JSON contract has no dedicated code for those values.
- Local timestamps use Auckland time. Times that map to zero or two instants at a daylight-saving transition receive `bad_date`. Stored and compared timestamps are UTC. An identical stored version is unchanged. An incoming version with the same timestamp and different data is skipped with `stale_source`, because the timestamp gives no basis for overwriting the stored version.
- Dry-run uses a temporary SQLite database to stage CSV records on disk and resolve conflicts across the entire file. PostgreSQL is read in a read-only transaction. Output is streamed one row at a time to keep PHP memory usage independent of the total row count.

## Transactions and concurrent imports

Apply stages and validates the file before opening a PostgreSQL transaction. A transaction-scoped advisory lock gives each writer a turn to classify against fresh data. One lock suits the throughput of a local operator tool and avoids coordinating overlapping course scopes. The writer uses bounded batches with parameterized PostgreSQL upserts. A failure rolls back every batch, including any snapshot suspension. The CLI returns its staged result only after commit.

## Web previews and reports

The same import runner computes web previews and the CLI dry-run. The web stores temporary CSVs and paginated reports outside the public directory, using a random ID for each upload. This supports filtering large files without sending every result to the browser. A web preview fingerprint includes the import decisions and relevant stored values. If they change, apply returns a conflict and refreshes the preview. Successful applies can be safely retrieved with the same upload ID.

The web interface runs on localhost and uses same-origin requests. Uploads have a 64 MiB limit and reports expire after 24 hours. The PHP request limit is 120 seconds. A 200,000-row integration check exceeded the default 30-second limit on Windows. The PHP memory limit stays at 128 MB. We keep stale and duplicate rows visible in the report. The rejects file includes rows that require corrections, such as invalid input or role conflicts. Values resembling spreadsheet formulas receive an apostrophe for safer review, which can affect their literal text when inspected in a plain editor.

## Corrections in the web preview

The operator can request automatic correction of exact role and status case variants, a single space between otherwise ISO-formatted date and time parts, and one duplicate email domain in the form `name@domain@domain`. The two domain copies must match after the existing case normalization. The retained address must pass the regular email validator. The original Auckland date and daylight-saving rules still determine whether a repaired timestamp is valid. A row qualifies only when all of its validation problems would be resolved and the corrected row would be ready against the stored source version. If another valid row or proposed correction has the same email and course, the system leaves the candidate in review. This preserves the role conflict and first-occurrence rules and gives single-row and bulk actions the same eligibility.

Operators can edit the invalid field in the preview, or either endpoint of an inverted date range. Unsupported corrections remain reviewable in the source file. The upload's SQLite report stores field overrides, explicit role selections, and the previous state for one undo. The report revision changes whenever the server rebuilds the preview. Apply verifies that revision under the upload lock and checks a fresh database fingerprint against the same effective row values. The source CSV retains its original values and line numbers. The applied report retains the correction details, and remaining rejects use the effective field values.

The conflict view shows rows for the same normalized email and course together, with role, status, and dates. The operator selects a full source row so its role, dates, status, and version travel together. Only a row that passes the normal freshness checks can be selected. The other rows for that conflict are explicitly skipped and stay traceable in the report. The rejects download includes unresolved input errors and conflicts. A resolved enrolment still counts as present for the snapshot scope. The role choice applies to the upload preview and its explicit apply action. The original CSV and CLI classification keep the raw conflict.
