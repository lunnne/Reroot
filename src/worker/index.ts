import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { accessConfigSchema, verifyAccessToken } from './auth';
import journal, { type Runtime } from './journal';
import { ServiceIssue } from './ai';

const api = new Hono<Runtime>();
const healthSchema = z.object({ status: z.literal('ok') });

function error(code: string, message: string, retryable = false) {
  return { code, message, requestId: crypto.randomUUID(), retryable };
}

api.use('*', secureHeaders());
api.use('*', async (context, next) => {
  context.header('Cache-Control', 'no-store');
  if (
    import.meta.env.DEV &&
    import.meta.env.MODE === 'journal' &&
    ['127.0.0.1', 'localhost'].includes(new URL(context.req.url).hostname)
  ) {
    const localId = 'local-journal-owner';
    await context.env.DB.prepare(
      "INSERT OR IGNORE INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,'local-development','owner',?)",
    )
      .bind(localId, new Date().toISOString())
      .run();
    context.set('userId', localId);
    await next();
    return;
  }
  const config = accessConfigSchema.safeParse(context.env);
  if (!config.success) {
    return context.json(
      error('ACCESS_UNAVAILABLE', 'Access is unavailable.', true),
      503,
    );
  }
  const token = context.req.header('Cf-Access-Jwt-Assertion');
  if (!token) {
    return context.json(
      error('UNAUTHORIZED', 'Authentication is required.'),
      401,
    );
  }
  let actor;
  try {
    actor = await verifyAccessToken(token, config.data);
  } catch {
    return context.json(
      error('UNAUTHORIZED', 'Authentication is required.'),
      401,
    );
  }
  const user = await context.env.DB.prepare(
    'SELECT id FROM users WHERE auth_issuer = ? AND auth_subject = ?',
  )
    .bind(actor.issuer, actor.subject)
    .first<{ id: string }>();
  if (!user) {
    return context.json(error('FORBIDDEN', 'Workspace access is denied.'), 403);
  }
  context.set('userId', user.id);
  await next();
});
api.route('/api/journal', journal);

api.get('/api/health', (context) =>
  context.json(healthSchema.parse({ status: 'ok' })),
);
api.notFound((context) =>
  context.json(error('NOT_FOUND', 'API route not found.'), 404),
);
api.onError((cause, context) => {
  if (cause instanceof ServiceIssue)
    return context.json(
      error(cause.code, 'The operation could not be completed.'),
      cause.status,
    );
  if (cause instanceof z.ZodError || cause instanceof SyntaxError)
    return context.json(error('INVALID_INPUT', 'Invalid request.'), 400);
  if (/journal_revision_conflict/.test(cause.message))
    return context.json(error('STALE_REVISION', 'Reload the workspace.'), 409);
  if (/applications.user_id, applications.job_id/.test(cause.message))
    return context.json(
      error('DUPLICATE_APPLICATION', 'This job is already tracked.'),
      409,
    );
  if (/opportunities.user_id, opportunities.fingerprint/.test(cause.message))
    return context.json(
      error('DUPLICATE_JOB', 'This snapshot is already saved.'),
      409,
    );
  return context.json(
    error('INTERNAL_ERROR', 'The request could not be completed.', true),
    500,
  );
});

export default api;
