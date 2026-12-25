import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LeadRepository } from '../db/repository.js';
import type { JobQueue } from '../services/jobQueue.js';

const createJobSchema = z.object({
  query: z.string().trim().min(2, 'Informe o nicho ou palavra-chave').max(120),
  location: z.string().trim().min(2, 'Informe a cidade ou região').max(120),
  maxResults: z.coerce.number().int().min(1).max(200).default(30),
  collectReviews: z.boolean().default(true),
  autoAudit: z.boolean().default(true),
  autoInsight: z.boolean().default(false),
});

export function registerJobRoutes(
  app: FastifyInstance,
  repo: LeadRepository,
  queue: JobQueue,
): void {
  app.get('/api/jobs', async () => {
    return { items: repo.listJobs(50) };
  });

  app.get('/api/jobs/events', async (req, reply) => {
    reply.hijack();
    const raw = reply.raw;

    raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const send = (payload: unknown) => {
      raw.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    send({ type: 'heartbeat' });

    const unsubscribe = queue.subscribe((event) => {
      try {
        send(event);
      } catch {
        // ignore write errors on closed sockets
      }
    });

    const heartbeat = setInterval(() => {
      try {
        raw.write(': keep-alive\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20_000);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.get('/api/jobs/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) {
      return reply.code(400).send({ error: 'ID inválido.' });
    }
    const job = repo.getJob(id);
    if (!job) return reply.code(404).send({ error: 'Busca não encontrada.' });
    return job;
  });

  app.post('/api/jobs', async (req, reply) => {
    const parsed = createJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos.',
        details: parsed.error.issues,
      });
    }
    const job = queue.enqueue(parsed.data);
    return reply.code(201).send(job);
  });

  app.post('/api/jobs/:id/cancel', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) {
      return reply.code(400).send({ error: 'ID inválido.' });
    }
    const job = queue.cancel(id);
    if (!job) return reply.code(404).send({ error: 'Busca não encontrada.' });
    return job;
  });

  app.delete('/api/jobs/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) {
      return reply.code(400).send({ error: 'ID inválido.' });
    }
    const job = repo.getJob(id);
    if (!job) return reply.code(404).send({ error: 'Busca não encontrada.' });
    if (job.status === 'RUNNING') {
      return reply.code(409).send({ error: 'Cancele a busca em execução antes de excluí-la.' });
    }
    repo.deleteJob(id);
    return { ok: true };
  });
}
