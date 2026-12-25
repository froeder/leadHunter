import type { FastifyInstance } from 'fastify';
import type { LeadRepository } from '../db/repository.js';

export function registerDashboardRoutes(app: FastifyInstance, repo: LeadRepository): void {
  app.get('/api/stats', async () => {
    return repo.getDashboardStats();
  });
}
