import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

const loginSchema = z.object({
  password: z.string().min(1),
});

export function computeAuthToken(password: string): string {
  return crypto
    .createHmac('sha256', 'leadhunter-session-v1')
    .update(password)
    .digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function extractTokenFromRequest(req: FastifyRequest): string | null {
  const headerToken = req.headers['x-auth-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const query = req.query as Record<string, unknown> | undefined;
  if (query && typeof query.token === 'string' && query.token.trim()) {
    return query.token.trim();
  }
  return null;
}

export function registerAuth(app: FastifyInstance, appPassword: string): void {
  const expectedToken = appPassword ? computeAuthToken(appPassword) : null;

  app.get('/api/auth/status', async (req) => {
    if (!expectedToken) {
      return { authEnabled: false, authenticated: true };
    }
    const token = extractTokenFromRequest(req);
    const authenticated = Boolean(token && safeEqual(token, expectedToken));
    return { authEnabled: true, authenticated };
  });

  app.post('/api/auth/login', async (req, reply) => {
    if (!expectedToken) {
      return { ok: true, token: '' };
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Informe a senha.' });
    }
    if (!safeEqual(parsed.data.password, appPassword)) {
      return reply.code(401).send({ error: 'Senha incorreta.' });
    }
    return { ok: true, token: expectedToken };
  });

  if (expectedToken) {
    app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
      const url = req.url.split('?')[0];
      if (!url.startsWith('/api/')) return;
      if (url === '/api/health' || url === '/api/auth/status' || url === '/api/auth/login') {
        return;
      }

      const token = extractTokenFromRequest(req);
      if (!token || !safeEqual(token, expectedToken)) {
        return reply.code(401).send({ error: 'Não autenticado.' });
      }
    });
  }
}
