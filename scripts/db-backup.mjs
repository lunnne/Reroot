/* global process, console */
// Offline backup, verification and isolated restore of a LOCAL SQLite/D1 state file.
// It never contacts a network, never accepts a remote database, never overwrites a file and
// only writes under private/backups and private/restore, which are git-ignored.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';

export class Refused extends Error {}
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const refuse = (message) => {
  throw new Refused(message);
};

export const dirs = (root) => ({
  backups: resolve(root, 'private', 'backups'),
  restore: resolve(root, 'private', 'restore'),
});

function inside(parent, child) {
  const rel = relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}
function target(root, folder, name, suffix) {
  if (!NAME.test(name)) refuse('Use a plain file name (letters, digits, dot, dash, underscore).');
  if (/\.(sqlite|json)$/i.test(name)) refuse('Give the name without an extension.');
  const path = resolve(dirs(root)[folder], name + suffix);
  if (!inside(dirs(root)[folder], path)) refuse('Target is outside the private folder.');
  return path;
}
function sourceFile(path) {
  if (/^[a-z]+:\/\//i.test(path)) refuse('Remote databases are not supported.');
  const full = resolve(path);
  if (!/\.sqlite$/i.test(full)) refuse('The source must be a local .sqlite file.');
  if (!existsSync(full) || !statSync(full).isFile()) refuse('The source file does not exist.');
  return full;
}
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

export function inspect(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check);
    const foreignKeys = db.prepare('PRAGMA foreign_key_check').all().length;
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")
      .all()
      .map((t) => t.name);
    const counts = Object.fromEntries(
      tables.map((t) => [t, Number(db.prepare(`SELECT count(*) AS n FROM "${t}"`).get().n)]),
    );
    const has = (t) => tables.includes(t);
    const joined = (sql, needs) => (needs.every(has) ? Number(db.prepare(sql).get().n) : null);
    const relationships = {
      applicationsWithJob: joined('SELECT count(*) AS n FROM applications a JOIN opportunities o ON o.user_id=a.user_id AND o.id=a.job_id', ['applications', 'opportunities']),
      draftsWithApplication: joined('SELECT count(*) AS n FROM application_drafts d JOIN applications a ON a.user_id=d.user_id AND a.id=d.application_id', ['application_drafts', 'applications']),
      learningTasksWithJob: joined('SELECT count(*) AS n FROM learning_tasks t JOIN opportunities o ON o.user_id=t.user_id AND o.id=t.job_id', ['learning_tasks', 'opportunities']),
      archiveWithRun: joined('SELECT count(*) AS n FROM briefing_archive a JOIN briefing_runs r ON r.user_id=a.user_id AND r.id=a.run_id', ['briefing_archive', 'briefing_runs']),
      identityReviewsWithFact: joined('SELECT count(*) AS n FROM identity_reviews r JOIN career_facts f ON f.user_id=r.user_id AND f.id=r.fact_id', ['identity_reviews', 'career_facts']),
      marketObservationsWithJob: joined('SELECT count(*) AS n FROM market_observations m JOIN opportunities o ON o.user_id=m.user_id AND o.id=m.job_id', ['market_observations', 'opportunities']),
      marketObservationsWithFamily: joined('SELECT count(*) AS n FROM market_observations m JOIN market_role_families f ON f.user_id=m.user_id AND f.id=m.family_id', ['market_observations', 'market_role_families']),
      marketSampleWithJob: joined('SELECT count(*) AS n FROM market_sample_jobs m JOIN opportunities o ON o.user_id=m.user_id AND o.id=m.job_id', ['market_sample_jobs', 'opportunities']),
      marketTermsWithFamily: joined('SELECT count(*) AS n FROM market_terms t JOIN market_role_families f ON f.user_id=t.user_id AND f.id=t.family_id', ['market_terms', 'market_role_families']),
      connectionFactsWithFact: joined('SELECT count(*) AS n FROM connection_facts c JOIN career_facts f ON f.user_id=c.user_id AND f.id=c.fact_id', ['connection_facts', 'career_facts']),
      connectionFactsWithReview: joined('SELECT count(*) AS n FROM connection_facts c JOIN connection_reviews r ON r.user_id=c.user_id AND r.id=c.connection_id', ['connection_facts', 'connection_reviews']),
      connectionTargetsWithJob: joined('SELECT count(*) AS n FROM connection_targets c JOIN opportunities o ON o.user_id=c.user_id AND o.id=c.job_id', ['connection_targets', 'opportunities']),
      connectionTargetsWithReview: joined('SELECT count(*) AS n FROM connection_targets c JOIN connection_reviews r ON r.user_id=c.user_id AND r.id=c.connection_id', ['connection_targets', 'connection_reviews']),
      masterEntryFactsWithEntry: joined('SELECT count(*) AS n FROM master_entry_facts l JOIN master_entries e ON e.user_id=l.user_id AND e.id=l.entry_id', ['master_entry_facts', 'master_entries']),
      masterEntryFactsWithFact: joined('SELECT count(*) AS n FROM master_entry_facts l JOIN career_facts f ON f.user_id=l.user_id AND f.id=l.fact_id', ['master_entry_facts', 'career_facts']),
      documentVersionFactsWithVersion: joined('SELECT count(*) AS n FROM document_version_facts l JOIN document_versions v ON v.user_id=l.user_id AND v.id=l.version_id', ['document_version_facts', 'document_versions']),
      documentVersionFactsWithFact: joined('SELECT count(*) AS n FROM document_version_facts l JOIN career_facts f ON f.user_id=l.user_id AND f.id=l.fact_id', ['document_version_facts', 'career_facts']),
      documentVersionsWithApplication: joined('SELECT count(*) AS n FROM document_versions v JOIN applications a ON a.user_id=v.user_id AND a.id=v.application_id', ['document_versions', 'applications']),
      profileVersionFactsWithVersion: joined('SELECT count(*) AS n FROM profile_version_facts l JOIN profile_versions v ON v.user_id=l.user_id AND v.id=l.version_id', ['profile_version_facts', 'profile_versions']),
      profileVersionFactsWithFact: joined('SELECT count(*) AS n FROM profile_version_facts l JOIN career_facts f ON f.user_id=l.user_id AND f.id=l.fact_id', ['profile_version_facts', 'career_facts']),
      communicationVersionFactsWithVersion: joined('SELECT count(*) AS n FROM communication_version_facts l JOIN communication_versions v ON v.user_id=l.user_id AND v.id=l.version_id', ['communication_version_facts', 'communication_versions']),
      communicationVersionFactsWithFact: joined('SELECT count(*) AS n FROM communication_version_facts l JOIN career_facts f ON f.user_id=l.user_id AND f.id=l.fact_id', ['communication_version_facts', 'career_facts']),
      communicationVersionsWithApplication: joined('SELECT count(*) AS n FROM communication_versions v JOIN applications a ON a.user_id=v.user_id AND a.id=v.application_id', ['communication_versions', 'applications']),
      interviewVersionFactsWithVersion: joined('SELECT count(*) AS n FROM interview_version_facts l JOIN interview_versions v ON v.user_id=l.user_id AND v.id=l.version_id', ['interview_version_facts', 'interview_versions']),
      interviewVersionFactsWithFact: joined('SELECT count(*) AS n FROM interview_version_facts l JOIN career_facts f ON f.user_id=l.user_id AND f.id=l.fact_id', ['interview_version_facts', 'career_facts']),
      interviewVersionsWithApplication: joined('SELECT count(*) AS n FROM interview_versions v JOIN applications a ON a.user_id=v.user_id AND a.id=v.application_id', ['interview_versions', 'applications']),
      materialVersionFactsWithVersion: joined('SELECT count(*) AS n FROM material_version_facts l JOIN material_versions v ON v.user_id=l.user_id AND v.id=l.version_id', ['material_version_facts', 'material_versions']),
      materialVersionFactsWithFact: joined('SELECT count(*) AS n FROM material_version_facts l JOIN career_facts f ON f.user_id=l.user_id AND f.id=l.fact_id', ['material_version_facts', 'career_facts']),
      materialVersionsWithApplication: joined('SELECT count(*) AS n FROM material_versions v JOIN applications a ON a.user_id=v.user_id AND a.id=v.application_id', ['material_versions', 'applications']),
      factsWithOwner: joined('SELECT count(*) AS n FROM career_facts f JOIN users u ON u.id=f.user_id', ['career_facts', 'users']),
    };
    const migrations = has('d1_migrations')
      ? db.prepare('SELECT name FROM d1_migrations ORDER BY id').all().map((r) => r.name)
      : [];
    const ledger = has('ai_usage')
      ? db.prepare('SELECT count(*) AS rows, coalesce(sum(coalesce(actual,reservation)),0) AS micro_usd, coalesce(sum(actual IS NULL),0) AS held FROM ai_usage').get()
      : null;
    return {
      integrity,
      foreignKeyViolations: foreignKeys,
      counts,
      relationships,
      migrations,
      ledger: ledger && { rows: Number(ledger.rows), microUsd: Number(ledger.micro_usd), held: Number(ledger.held) },
    };
  } finally {
    db.close();
  }
}
const healthy = (r) => r.integrity.length === 1 && r.integrity[0] === 'ok' && r.foreignKeyViolations === 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function backup({ root = process.cwd(), db, name }) {
  const source = sourceFile(db);
  const out = target(root, 'backups', name, '.sqlite');
  const manifestPath = target(root, 'backups', name, '.manifest.json');
  if (existsSync(out) || existsSync(manifestPath)) refuse('A backup with this name exists. Choose a new name.');
  const before = inspect(source);
  if (!healthy(before)) refuse('The source failed its integrity check. Nothing was written.');
  mkdirSync(dirs(root).backups, { recursive: true });
  const handle = new DatabaseSync(source, { readOnly: true });
  try {
    // Consistent snapshot; read-only source, so a running local server is not disturbed.
    handle.exec(`VACUUM INTO '${out.replaceAll("'", "''")}'`);
  } finally {
    handle.close();
  }
  const copy = inspect(out);
  if (!healthy(copy) || !same(copy.counts, before.counts)) {
    rmSync(out, { force: true });
    refuse('The backup did not verify and was removed.');
  }
  const manifest = { format: 'reroot-backup', version: 1, createdAt: new Date().toISOString(), sha256: sha256(out), ...copy };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), { flag: 'wx' });
  return { file: relative(root, out), manifest };
}

export function restore({ root = process.cwd(), from, to }) {
  const src = target(root, 'backups', from, '.sqlite');
  const manifestPath = target(root, 'backups', from, '.manifest.json');
  if (!existsSync(src) || !existsSync(manifestPath)) refuse('No such backup.');
  const dest = target(root, 'restore', to, '.sqlite');
  if (existsSync(dest)) refuse('The restore target exists and is never overwritten.');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.format !== 'reroot-backup' || manifest.version !== 1) refuse('Unknown backup format.');
  if (sha256(src) !== manifest.sha256) refuse('The backup file changed since it was created.');
  mkdirSync(dirs(root).restore, { recursive: true });
  copyFileSync(src, dest, 1); // COPYFILE_EXCL
  const restored = inspect(dest);
  const { integrity, foreignKeyViolations, counts, relationships, migrations, ledger } = manifest;
  // A backup made before a relationship check existed has fewer keys: compare the keys it has.
  const seen = Object.fromEntries(Object.keys(relationships).map((k) => [k, restored.relationships[k]]));
  if (
    !healthy(restored) ||
    !same(
      { integrity, foreignKeyViolations, counts, relationships, migrations, ledger },
      { ...restored, relationships: seen },
    )
  ) {
    rmSync(dest, { force: true });
    refuse('The restored copy did not match the backup and was removed.');
  }
  return { file: relative(root, dest), report: restored };
}

const usage = `Usage (local files only; nothing is sent anywhere):
  node scripts/db-backup.mjs backup  --db <local .sqlite> --name <new-name>
  node scripts/db-backup.mjs restore --from <backup-name> --to <new-name>
  node scripts/db-backup.mjs verify  --db <local .sqlite>
Backups go to private/backups, restores to private/restore. Existing files are never overwritten.`;

function flags(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key?.startsWith('--') || argv[i + 1] === undefined || argv[i + 1].startsWith('--'))
      refuse('Bad arguments.\n' + usage);
    if (key === '--remote') refuse('Remote databases are not supported.');
    out[key.slice(2)] = argv[i + 1];
  }
  return out;
}

export function main(argv) {
  const [cmd, ...rest] = argv;
  const f = flags(rest);
  const only = (...keys) => {
    if (Object.keys(f).sort().join() !== [...keys].sort().join()) refuse('Bad arguments.\n' + usage);
  };
  if (cmd === 'backup') return (only('db', 'name'), backup({ db: f.db, name: f.name }));
  if (cmd === 'restore') return (only('from', 'to'), restore({ from: f.from, to: f.to }));
  if (cmd === 'verify') return (only('db'), inspect(sourceFile(f.db)));
  return refuse(usage);
}

if (process.argv[1] && basename(process.argv[1]) === 'db-backup.mjs') {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
  } catch (e) {
    console.error(e instanceof Refused ? 'Refused: ' + e.message : 'Failed: ' + (e instanceof Error ? e.constructor.name : 'error'));
    process.exitCode = 1;
  }
}
