import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

export const accessConfigSchema = z.object({
  ACCESS_ISSUER: z.string().regex(/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/),
  ACCESS_AUDIENCE: z.string().trim().min(1),
});

type AccessConfig = z.infer<typeof accessConfigSchema>;
const subjectSchema = z.string().min(1).refine((value) => value === value.trim());

export async function verifyAccessToken(
  token: string,
  config: AccessConfig,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', config.ACCESS_ISSUER)),
) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: config.ACCESS_ISSUER,
    audience: config.ACCESS_AUDIENCE,
    algorithms: ['RS256'],
    requiredClaims: ['iss', 'aud', 'sub', 'exp'],
  });
  return {
    issuer: config.ACCESS_ISSUER,
    subject: subjectSchema.parse(payload.sub),
  };
}
