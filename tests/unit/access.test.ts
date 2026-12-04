import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { verifyAccessToken } from '../../src/worker/auth';

const config = {
  ACCESS_ISSUER: 'https://reroot-test.cloudflareaccess.com',
  ACCESS_AUDIENCE: 'synthetic-audience',
};

let signingKey: CryptoKey;
let keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  signingKey = privateKey;
  keys = createLocalJWKSet({ keys: [await exportJWK(publicKey)] });
});

function token(claims = {}) {
  return new SignJWT({
    iss: config.ACCESS_ISSUER,
    aud: config.ACCESS_AUDIENCE,
    sub: 'synthetic-owner',
    exp: Math.floor(Date.now() / 1000) + 60,
    ...claims,
  }).setProtectedHeader({ alg: 'RS256' }).sign(signingKey);
}

describe('Access JWT verification', () => {
  it('derives identity from signed claims', async () => {
    await expect(verifyAccessToken(await token(), config, keys)).resolves.toEqual({
      issuer: config.ACCESS_ISSUER,
      subject: 'synthetic-owner',
    });
  });

  it.each([
    { iss: 'https://untrusted.cloudflareaccess.com' },
    { aud: 'wrong-audience' },
    { exp: 1 },
    { exp: undefined },
    { sub: undefined },
    { sub: ' ' },
  ])('rejects invalid claims %j', async (claims) => {
    await expect(verifyAccessToken(await token(claims), config, keys)).rejects.toThrow();
  });

  it('rejects a tampered signature', async () => {
    const [header, payload, signature] = (await token()).split('.');
    const changed = signature?.startsWith('A') ? 'B' : 'A';
    await expect(
      verifyAccessToken(`${header}.${payload}.${changed}${signature?.slice(1)}`, config, keys),
    ).rejects.toThrow();
  });
});
