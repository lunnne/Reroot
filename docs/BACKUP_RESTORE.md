# Offline backup and restore (local files only)

Status 2026-12-09: demonstrated with synthetic data on Windows. **Not** run against a hosted D1 database, a real owner database or any remote resource. `private/` is git-ignored; backups never belong in Git, chat or issues.

## What it does
`scripts/db-backup.mjs` works on a local D1 state file (`*.sqlite` under `.wrangler/state` or a `--persist-to` folder). It uses Node's built-in SQLite and no network.

| Command | Effect |
|---|---|
| `npm run db:backup -- backup --db <file.sqlite> --name <new-name>` | Opens the source **read-only**, writes a consistent copy (`VACUUM INTO`) to `private/backups/<new-name>.sqlite` and a manifest next to it. |
| `npm run db:backup -- restore --from <name> --to <new-name>` | Verifies the SHA-256 of the backup, copies it to `private/restore/<new-name>.sqlite` and re-checks it against the manifest. |
| `npm run db:backup -- verify --db <file.sqlite>` | Prints integrity, foreign-key and count information without writing. |

The manifest holds counts per table, the number of rows that join across the key relationships (application to job, draft to application, learning task to job, archive to run, fact to owner), the migration names recorded in `d1_migrations`, the spend ledger totals (rows, micro-USD, held rows) and the SHA-256. It never contains record content.

## Safety rules enforced in code
- Targets are plain names (letters, digits, dot, dash, underscore, no extension, no path). Output goes only below `private/backups` and `private/restore`.
- An existing backup or restore file is **never overwritten**. Choose a new name.
- A restore never writes into `.wrangler` or any live state folder. A restored file is a verification copy.
- Remote databases, URLs, `--remote` and unknown flags are refused. A source that fails `PRAGMA integrity_check` or `foreign_key_check` is refused and nothing is written. A backup or restore that does not match its source or manifest is deleted again.
- Output reports counts, names and codes only; failures print a code, not data.

## Windows walkthrough with a throw-away database
```powershell
$state = Join-Path (Resolve-Path private).Path 'demo-state'
npx wrangler d1 migrations apply DB --local --persist-to $state
$db = (Get-ChildItem "$state\v3\d1\miniflare-D1DatabaseObject\*.sqlite" | Where-Object Name -ne 'metadata.sqlite').FullName
npm run db:backup -- backup --db $db --name demo1
npm run db:backup -- restore --from demo1 --to demo1-check
```
Stop the dev server first when you back up your real local state; copying a file that a running server is writing can miss recent changes. For real owner data, take the backup from `.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<id>.sqlite`.

## Using a restored copy
Do not copy it over a live state file while the server runs. To inspect it, point a **new** folder at it: create `private/restore-state/v3/d1/miniflare-D1DatabaseObject/`, copy the restored file there under the original file name, and start the server with `--persist-to private/restore-state`. Replacing your real local state is a deliberate manual step you take after stopping the server and keeping a second copy.

## Recovery after a failed migration
The unit test `recovers from a migration that fails halfway` simulates the worst case, a non-atomic migration whose first statement lands and second fails: the live file is left half-changed, restoring the backup taken before the migration gives a file with the original schema and identical counts, and the corrected migration then applies cleanly. Always take a backup before `npm run db:migrate:local` on real data. D1's own migration atomicity and Time Travel were **not** exercised.

## Limits
- Hosted D1: restore, Time Travel and `wrangler d1 export` were not run. Backup retention and deletion of backups after an owner deletion are a release decision (SECURITY.md section 3).
- Backups contain personal data and cached model output if the source had them. A reset ([DATA_SCHEMA.md](DATA_SCHEMA.md)) does not delete backups you made earlier.
- Windows file locking can block the copy while a process holds the file open.

**Memory tables (issue #34).** The manifest counts the five new tables and adds five relationship checks (reviews to facts, observations to jobs and families, sample to jobs, terms to families). Restore compares only the relationship keys present in the manifest, so a backup made before 0009 still restores; this is tested with a synthetic old manifest and a real synthetic restore.

## Connection memory (issue #41)

`connection_reviews`, `connection_facts` and `connection_targets` are part of the backup manifest counts and relationship checks (`connectionFactsWithFact`, `connectionFactsWithReview`, `connectionTargetsWithJob`, `connectionTargetsWithReview`). An older backup whose manifest lacks these keys still restores; restore compares only the keys the manifest contains, so a missing key is not checked (it is not reported as a pass). Verified on synthetic data only (`tests/unit/backup-restore.test.ts`).

## CV Studio (issue #45)

`master_entries`, `master_entry_facts`, `document_versions` and `document_version_facts` are in the manifest counts and relationship checks (`masterEntryFactsWithEntry`, `masterEntryFactsWithFact`, `documentVersionFactsWithVersion`, `documentVersionFactsWithFact`, `documentVersionsWithApplication`). A manifest written before these keys existed still restores (only keys the manifest contains are compared). Verified on synthetic data in `tests/unit/backup-restore.test.ts`, including a real restore that reproduces identical counts and relationships.

## Application materials (issue #47)

The backup manifest counts `material_versions` and `material_version_facts` and checks their relationships (`materialVersionFactsWithVersion`, `materialVersionFactsWithFact`, `materialVersionsWithApplication`). A restore of a populated database keeps the versions; the 0013 upgrade test starts from a populated 0012 database and proves existing rows are unchanged. Applying 0013 anywhere remote needs the owner's approval.

## Profile and portfolio (issue #49)

The backup manifest counts `profile_versions` and `profile_version_facts` and checks `profileVersionFactsWithVersion` and `profileVersionFactsWithFact`. The 0014 upgrade test starts from a populated 0013 database and proves existing rows are unchanged; the backup test restores the seeded profile rows with identical counts. Applying 0014 anywhere remote needs the owner's approval.

The backup manifest also counts `interview_versions` and `interview_version_facts` and checks `interviewVersionFactsWithVersion`, `interviewVersionFactsWithFact` and `interviewVersionsWithApplication`. The 0015 upgrade test starts from a populated 0014 database and proves existing rows are unchanged; the backup test restores the seeded interview rows with identical counts. Applying 0015 anywhere remote needs the owner's approval.

The backup manifest also counts `communication_versions` and `communication_version_facts` and checks `communicationVersionFactsWithVersion`, `communicationVersionFactsWithFact` and `communicationVersionsWithApplication`. The 0016 upgrade test starts from a populated 0015 database and proves existing rows are unchanged; the backup test restores the seeded communication rows with identical counts. Applying 0016 anywhere remote needs the owner's approval.
