import { DatabaseSync } from 'node:sqlite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../../src/worker/index';
import { addUsers, d1, migrate } from '../support/d1';

// Synthetic identities and keys. The Access certificate endpoint is stubbed; nothing leaves the process.
const ISSUER = 'https://reroot-test.cloudflareaccess.com';
const AUDIENCE = 'synthetic-audience';
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let sql: DatabaseSync;
let certCalls: string[];

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256', { extractable: true })).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), alg: 'RS256', use: 'sig', kid: 'k1' };
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    certCalls.push(url);
    return Promise.resolve(Response.json({ keys: [jwk] }));
  });
});
beforeEach(() => {
  certCalls = [];
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql, []);
  sql.prepare('INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)').run('owner', ISSUER, 'owner-sub', 't');
});
afterEach(() => sql.close());

const sign = (claims: Record<string, unknown> = {}, key = privateKey, alg = 'RS256') =>
  new SignJWT({ iss: ISSUER, aud: AUDIENCE, sub: 'owner-sub', exp: Math.floor(Date.now() / 1000) + 60, ...claims })
    .setProtectedHeader({ alg, kid: 'k1' })
    .sign(key);
const env = (extra: Record<string, unknown> = {}) => ({
  DB: d1(sql),
  ACCESS_ISSUER: ISSUER,
  ACCESS_AUDIENCE: AUDIENCE,
  ...extra,
});
const get = (path: string, token?: string, e = env(), host = 'https://app.example') =>
  api.request(host + path, token ? { headers: { 'Cf-Access-Jwt-Assertion': token } } : {}, e);

describe('Worker API authentication boundary', () => {
  it('serves the owner who presents a valid token', async () => {
    const res = await get('/api/journal', await sign());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it.each([
    ['missing token', () => Promise.resolve(undefined)],
    ['expired token', () => sign({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ['wrong issuer', () => sign({ iss: 'https://evil.cloudflareaccess.com' })],
    ['wrong audience', () => sign({ aud: 'other-audience' })],
    ['missing subject', () => sign({ sub: undefined })],
    ['signature from another key', () => sign({}, otherKey)],
    ['garbage', () => Promise.resolve('not.a.jwt')],
  ])('denies %s with a generic 401 and no data', async (_n, make) => {
    const res = await get('/api/journal', await make());
    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json<Record<string, unknown>>();
    expect(Object.keys(body).sort()).toEqual(['code', 'message', 'requestId', 'retryable']);
    expect(JSON.stringify(body)).not.toMatch(/jwt|signature|audience|issuer|expired/i);
  });

  it('refuses an unsigned (alg none) token', async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const token = `${enc({ alg: 'none' })}.${enc({ iss: ISSUER, aud: AUDIENCE, sub: 'owner-sub', exp: 9999999999 })}.`;
    expect((await get('/api/journal', token)).status).toBe(401);
  });

  it('denies a validly signed identity that is not a registered owner, even with a forged email header', async () => {
    const res = await api.request(
      'https://app.example/api/journal',
      { headers: { 'Cf-Access-Jwt-Assertion': await sign({ sub: 'stranger' }), 'Cf-Access-Authenticated-User-Email': 'owner@example.org' } },
      env(),
    );
    expect(res.status).toBe(403);
  });

  it('does not accept the same subject under a different issuer', async () => {
    sql.prepare('DELETE FROM users').run();
    sql.prepare('INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)').run('owner', 'https://other.cloudflareaccess.com', 'owner-sub', 't');
    expect((await get('/api/journal', await sign())).status).toBe(403);
  });

  it('ignores a client supplied user id', async () => {
    sql.prepare('INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)').run('victim', ISSUER, 'victim-sub', 't');
    sql.prepare("INSERT INTO career_facts(user_id,id,content) VALUES('victim','f','{}')").run();
    const res = await api.request(
      'https://app.example/api/journal?userId=victim&user_id=victim',
      { headers: { 'Cf-Access-Jwt-Assertion': await sign(), 'X-User-Id': 'victim' } },
      env(),
    );
    expect(res.status).toBe(200);
    expect((await res.json<{ facts: unknown[] }>()).facts).toEqual([]);
  });

  it.each([
    ['empty issuer', { ACCESS_ISSUER: '' }],
    ['empty audience', { ACCESS_AUDIENCE: '' }],
    ['non-Access issuer', { ACCESS_ISSUER: 'https://example.org' }],
  ])('fails closed with %s', async (_n, extra) => {
    const res = await get('/api/journal', await sign(), env(extra));
    expect(res.status).toBe(503);
  });

  it('protects every private API path, including export, reset and briefing, with the same check', async () => {
    for (const path of ['/api/journal/export', '/api/journal/briefing', '/api/journal/discover/providers', '/api/journal/nope']) {
      const res = await get(path);
      expect(res.status, path).toBe(401);
    }
    for (const path of ['/api/journal', '/api/journal/reset', '/api/journal/briefing', '/api/journal/ai', '/api/journal/discover']) {
      const res = await api.request('https://app.example' + path, { method: 'POST', headers: { Origin: 'https://app.example', 'Content-Type': 'application/json' }, body: '{}' }, env());
      expect(res.status, path).toBe(401);
    }
  });

  it('answers unknown API paths with JSON, never the SPA, and with no-store', async () => {
    const res = await get('/api/unknown', await sign());
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toMatch(/application\/json/);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('puts health behind the same check, so an anonymous caller learns nothing', async () => {
    expect((await get('/api/health')).status).toBe(401);
    expect((await get('/api/health', await sign())).status).toBe(200);
  });

  it('only ever fetches signing keys from the configured Access issuer', async () => {
    await get('/api/journal', await sign());
    expect(certCalls.every((u) => u.startsWith(ISSUER + '/cdn-cgi/access/certs'))).toBe(true);
  });
});

describe('Mutation guards behind authentication', () => {
  const post = async (headers: Record<string, string>, path = '/api/journal/reset') =>
    api.request(
      'https://app.example' + path,
      { method: 'POST', headers: { 'Cf-Access-Jwt-Assertion': await sign(), ...headers }, body: JSON.stringify({ revision: 0, confirm: 'DELETE MY REROOT DATA' }) },
      env(),
    );
  it.each([
    ['cross-site origin', { Origin: 'https://evil.example', 'Content-Type': 'application/json' }],
    ['missing origin', { 'Content-Type': 'application/json' }],
    ['form content type', { Origin: 'https://app.example', 'Content-Type': 'text/plain' }],
  ])('rejects %s', async (_n, headers) => {
    const res = await post(headers);
    expect(res.status).toBe(403);
  });

  it('accepts the same origin with JSON', async () => {
    const res = await post({ Origin: 'https://app.example', 'Content-Type': 'application/json' });
    expect(res.status).toBe(200);
  });

  it('rejects an oversized body before parsing it', async () => {
    const res = await api.request(
      'https://app.example/api/journal',
      { method: 'POST', headers: { 'Cf-Access-Jwt-Assertion': await sign(), Origin: 'https://app.example', 'Content-Type': 'application/json' }, body: JSON.stringify({ pad: 'x'.repeat(300_000) }) },
      env(),
    );
    expect(res.status).toBe(422);
  });
});

describe('Development identity', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('is not available outside the journal development mode', async () => {
    const res = await get('/api/journal', undefined, env(), 'http://127.0.0.1:5173');
    expect(res.status).toBe(401);
  });
  it('is limited to loopback hosts even in journal mode', async () => {
    vi.stubEnv('MODE', 'journal');
    for (const host of ['https://app.example', 'http://127.0.0.2:5173', 'http://localhost.evil.example', 'http://[::1]:5173'])
      expect((await get('/api/journal', undefined, env(), host)).status, host).toBe(401);
    expect((await get('/api/journal', undefined, env(), 'http://127.0.0.1:5173')).status).toBe(200);
  });
  it('is not used when a token is also presented for another identity', async () => {
    vi.stubEnv('MODE', 'journal');
    const res = await get('/api/journal', await sign({ sub: 'stranger' }), env(), 'https://app.example');
    expect(res.status).toBe(403);
  });
});
