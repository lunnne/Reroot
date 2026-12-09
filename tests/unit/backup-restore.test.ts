import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backup, restore, inspect, main, Refused, type Inspection } from '../../scripts/db-backup.mjs';
import { addUsers, as, migrate, migrationFiles } from '../support/d1';
import { seed } from '../support/seed';

// Synthetic data only, in a throw-away folder. No D1 service, no network, no real owner state.
let root: string;
let source: string;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'reroot-backup-'));
  source = join(root, 'local-d1.sqlite');
  const db = new DatabaseSync(source);
  db.exec('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, applied_at TEXT)');
  migrate(db);
  migrationFiles().forEach((n) => db.prepare('INSERT INTO d1_migrations(name,applied_at) VALUES(?,?)').run(n, 't'));
  addUsers(db);
  await seed(db, 'owner');
  await seed(db, 'other');
  db.close();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const hash = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const refused = (fn: () => unknown, text?: RegExp) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(Refused);
    if (text) expect((e as Error).message).toMatch(text);
    return;
  }
  throw new Error('expected a refusal');
};

describe('backup and restore of synthetic data', () => {
  it('restores identical counts, relationships, migrations and spend ledger', () => {
    const before = hash(source);
    const made = backup({ root, db: source, name: 'day1' });
    expect(hash(source)).toBe(before); // the source is opened read-only and untouched
    const m = made.manifest;
    expect(m.integrity).toEqual(['ok']);
    expect(m.foreignKeyViolations).toBe(0);
    expect(m.migrations).toEqual(migrationFiles());
    expect(m.counts).toMatchObject({ users: 2, career_facts: 2, opportunities: 2, applications: 2, application_drafts: 2, learning_tasks: 2, briefing_archive: 2, ai_usage: 4, identity_reviews: 2, market_role_families: 2, market_terms: 2, market_sample_jobs: 2, market_observations: 2, connection_reviews: 2, connection_facts: 2, connection_targets: 2, master_entries: 2, master_entry_facts: 2, document_versions: 2, material_versions: 4, profile_versions: 4, interview_versions: 2, communication_versions: 2 });
    expect(m.relationships).toEqual({
      applicationsWithJob: 2, draftsWithApplication: 2, learningTasksWithJob: 2, archiveWithRun: 2,
      // Memory tables (issue #34): the seed saves one market family per owner and skips one identity question.
      identityReviewsWithFact: 0, marketObservationsWithJob: 2, marketObservationsWithFamily: 2, marketSampleWithJob: 2, marketTermsWithFamily: 2,
      // Connection memory (issue #41): one confirmed review per owner citing one fact and one job line.
      connectionFactsWithFact: 2, connectionFactsWithReview: 2, connectionTargetsWithJob: 2, connectionTargetsWithReview: 2,
      // CV Studio (issue #45): one entry with one fact link and one tailored version per owner.
      masterEntryFactsWithEntry: 2, masterEntryFactsWithFact: 2, materialVersionFactsWithVersion: 4, materialVersionFactsWithFact: 4, materialVersionsWithApplication: 4, profileVersionFactsWithVersion: 4, profileVersionFactsWithFact: 4, interviewVersionFactsWithVersion: 2, interviewVersionFactsWithFact: 2, interviewVersionsWithApplication: 2, communicationVersionFactsWithVersion: 2, communicationVersionFactsWithFact: 2, communicationVersionsWithApplication: 2, documentVersionFactsWithVersion: 2, documentVersionFactsWithFact: 2, documentVersionsWithApplication: 2,
      factsWithOwner: 2,
    });
    expect(m.ledger).toEqual({ rows: 4, microUsd: 580000, held: 2 });
    const done = restore({ root, from: 'day1', to: 'check1' });
    expect(done.report).toMatchObject({ counts: m.counts, relationships: m.relationships, ledger: m.ledger });
    expect(existsSync(join(root, done.file))).toBe(true);
  });

  it('still restores a backup whose manifest predates the memory relationship checks', () => {
    const made = backup({ root, db: source, name: 'old1' });
    const path = join(root, 'private', 'backups', 'old1.manifest.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { relationships: Record<string, number> };
    for (const k of ['identityReviewsWithFact', 'marketObservationsWithJob', 'marketObservationsWithFamily', 'marketSampleWithJob', 'marketTermsWithFamily', 'connectionFactsWithFact', 'connectionFactsWithReview', 'connectionTargetsWithJob', 'connectionTargetsWithReview', 'masterEntryFactsWithEntry', 'masterEntryFactsWithFact', 'documentVersionFactsWithVersion', 'documentVersionFactsWithFact', 'documentVersionsWithApplication', 'materialVersionFactsWithVersion', 'materialVersionFactsWithFact', 'materialVersionsWithApplication', 'profileVersionFactsWithVersion', 'profileVersionFactsWithFact', 'interviewVersionFactsWithVersion', 'interviewVersionFactsWithFact', 'interviewVersionsWithApplication', 'communicationVersionFactsWithVersion', 'communicationVersionFactsWithFact', 'communicationVersionsWithApplication']) delete manifest.relationships[k];
    writeFileSync(path, JSON.stringify({ ...made.manifest, relationships: manifest.relationships }));
    expect(restore({ root, from: 'old1', to: 'check-old' }).report.counts).toMatchObject({ market_observations: 2 });
  });

  it('serves the same journal from the restored file as from the original', async () => {
    backup({ root, db: source, name: 'day1' });
    const { file } = restore({ root, from: 'day1', to: 'check1' });
    const original = new DatabaseSync(source, { readOnly: true });
    const restored = new DatabaseSync(join(root, file), { readOnly: true });
    const a = await as(original, 'owner').state();
    const b = await as(restored, 'owner').state();
    expect(b).toEqual(a);
    expect(b.facts).toHaveLength(1);
    original.close();
    restored.close();
  });

  it('keeps manifests and CLI reports free of record content', () => {
    backup({ root, db: source, name: 'day1' });
    const text = readFileSync(join(root, 'private', 'backups', 'day1.manifest.json'), 'utf8');
    for (const secret of ['Synthetic role', 'Synthetic GmbH', 'Synthetischer Entwurf', 'personal']) expect(text).not.toContain(secret);
  });

  it('recovers from a migration that fails halfway', () => {
    const preCounts = inspect(source).counts;
    backup({ root, db: source, name: 'before-0009' });
    const live = new DatabaseSync(source);
    // Worst case: a non-atomic migration whose first statement lands and whose second fails.
    expect(() =>
      live.exec('ALTER TABLE career_facts ADD COLUMN half_applied TEXT; ALTER TABLE no_such_table ADD COLUMN x TEXT;'),
    ).toThrow();
    const damaged = (live.prepare('PRAGMA table_info(career_facts)').all() as { name: string }[]).map((c) => c.name);
    expect(damaged).toContain('half_applied');
    live.close();
    const { file, report } = restore({ root, from: 'before-0009', to: 'recovered' });
    expect(report.counts).toEqual(preCounts);
    const fixed = new DatabaseSync(join(root, file));
    expect((fixed.prepare('PRAGMA table_info(career_facts)').all() as { name: string }[]).map((c) => c.name)).not.toContain('half_applied');
    // The corrected migration then applies cleanly on the restored copy.
    fixed.exec('ALTER TABLE career_facts ADD COLUMN note TEXT');
    expect(fixed.prepare('SELECT count(*) AS n FROM career_facts').get()).toEqual({ n: 2 });
    fixed.close();
  });
});

describe('refusals', () => {
  it('never overwrites a backup or a restore target', () => {
    backup({ root, db: source, name: 'a' });
    refused(() => backup({ root, db: source, name: 'a' }), /exists/);
    restore({ root, from: 'a', to: 'r' });
    const before = hash(join(root, 'private', 'restore', 'r.sqlite'));
    refused(() => restore({ root, from: 'a', to: 'r' }), /never overwritten/);
    expect(hash(join(root, 'private', 'restore', 'r.sqlite'))).toBe(before);
  });

  it.each([
    ['../../escape', /plain file name/],
    ['..', /plain file name/],
    ['a/b', /plain file name/],
    ['a\\b', /plain file name/],
    ['C:evil', /plain file name/],
    ['.hidden', /plain file name/],
    ['name.sqlite', /extension/],
  ])('rejects the target name %s', (name, text) => {
    backup({ root, db: source, name: 'a' });
    refused(() => backup({ root, db: source, name }), text);
    refused(() => restore({ root, from: 'a', to: name }), text);
  });

  it('rejects remote, missing and non-sqlite sources, and writes nothing', () => {
    writeFileSync(join(root, 'notes.txt'), 'x');
    refused(() => backup({ root, db: 'https://example.org/db.sqlite', name: 'a' }), /Remote/);
    refused(() => backup({ root, db: join(root, 'missing.sqlite'), name: 'a' }), /does not exist/);
    refused(() => backup({ root, db: join(root, 'notes.txt'), name: 'a' }), /\.sqlite/);
    expect(existsSync(join(root, 'private'))).toBe(false);
  });

  it('refuses a corrupt source and a tampered or foreign backup', () => {
    const bad = join(root, 'bad.sqlite');
    writeFileSync(bad, Buffer.from('this is not a database'.repeat(200)));
    expect(() => backup({ root, db: bad, name: 'x' })).toThrow();
    expect(existsSync(join(root, 'private', 'backups', 'x.sqlite'))).toBe(false);
    backup({ root, db: source, name: 'a' });
    const file = join(root, 'private', 'backups', 'a.sqlite');
    writeFileSync(file, Buffer.concat([readFileSync(file), Buffer.from('tamper')]));
    refused(() => restore({ root, from: 'a', to: 'r' }), /changed/);
    expect(existsSync(join(root, 'private', 'restore', 'r.sqlite'))).toBe(false);
    refused(() => restore({ root, from: 'nope', to: 'r' }), /No such backup/);
  });

  it('only writes below private/backups and private/restore', () => {
    backup({ root, db: source, name: 'a' });
    restore({ root, from: 'a', to: 'r' });
    expect(readdirSync(root).sort()).toEqual(['local-d1.sqlite', 'private']);
    expect(readdirSync(join(root, 'private')).sort()).toEqual(['backups', 'restore']);
  });

  it('the command line accepts only the documented flags', () => {
    refused(() => main(['backup', '--db', source, '--name', 'a', '--remote', 'true']), /Remote/);
    refused(() => main(['backup', '--db', source]), /Bad arguments/);
    refused(() => main(['backup', '--db', source, '--name', 'a', '--force', 'yes']), /Bad arguments/);
    refused(() => main(['delete']));
    expect((main(["verify", "--db", source]) as Inspection).counts.users).toBe(2);
  });
});
