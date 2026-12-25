import { createApp } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig();
  const { app, db, queue } = await createApp({ config, logger: true });

  const shutdown = async (signal: string) => {
    app.log.info(`Recebido ${signal}, encerrando LeadHunter...`);
    queue.shutdown();
    await app.close().catch(() => {});
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.port, host: config.host });
  app.log.info(`LeadHunter rodando em http://${config.host}:${config.port} (DB: ${config.dbPath})`);
}

main().catch((err) => {
  console.error('Falha fatal ao iniciar LeadHunter:', err);
  process.exit(1);
});
