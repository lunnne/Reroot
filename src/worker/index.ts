import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { accessConfigSchema, verifyAccessToken } from './auth';

const api = new Hono<{ Bindings: Env }>();
const healthSchema = z.object({ status: z.literal('ok') });

function error(code: string, message: string, retryable = false) {
  return { code, message, requestId: crypto.randomUUID(), retryable };
}

api.use('*', secureHeaders());
api.use('*', async (context, next) => {
  context.header('Cache-Control', 'no-store');
  const config = accessConfigSchema.safeParse(context.env);
  if (!config.success) {
    return context.json(error('ACCESS_UNAVAILABLE', 'Access is unavailable.', true), 503);
  }
  const token = context.req.header('Cf-Access-Jwt-Assertion');
  if (!token) {
    return context.json(error('UNAUTHORIZED', 'Authentication is required.'), 401);
  }
  let actor;
  try {
    actor = await verifyAccessToken(token, config.data);
  } catch {
    return context.json(error('UNAUTHORIZED', 'Authentication is required.'), 401);
  }
  const user = await context.env.DB.prepare(
    'SELECT id FROM users WHERE auth_issuer = ? AND auth_subject = ?',
  ).bind(actor.issuer, actor.subject).first<{ id: string }>();
  if (!user) {
    return context.json(error('FORBIDDEN', 'Workspace access is denied.'), 403);
  }
  await next();
});

api.get('/api/health', (context) => context.json(healthSchema.parse({ status: 'ok' })));
api.notFound((context) => context.json(error('NOT_FOUND', 'API route not found.'), 404));
api.onError((_error, context) =>
  context.json(error('INTERNAL_ERROR', 'The request could not be completed.', true), 500),
);

export default api;
