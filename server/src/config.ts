import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  appPassword: string;
  defaultLlmBaseUrl: string;
  defaultLlmApiKey: string;
  defaultLlmModel: string;
  defaultPagespeedApiKey: string;
  playwrightHeadless: boolean;
  webDistDir: string;
}

export function loadConfig(): ServerConfig {
  const repoRoot = path.resolve(__dirname, '../..');
  const dataDir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(repoRoot, 'data');

  fs.mkdirSync(dataDir, { recursive: true });

  return {
    port: Number(process.env.PORT || 3001),
    host: process.env.HOST || '0.0.0.0',
    dataDir,
    dbPath: path.join(dataDir, 'leadhunter.db'),
    appPassword: (process.env.APP_PASSWORD || '').trim(),
    defaultLlmBaseUrl: (process.env.LLM_BASE_URL || 'http://127.0.0.1:20128/v1').trim(),
    defaultLlmApiKey: (process.env.LLM_API_KEY || '').trim(),
    defaultLlmModel: (process.env.LLM_MODEL || '').trim(),
    defaultPagespeedApiKey: (process.env.PAGESPEED_API_KEY || '').trim(),
    playwrightHeadless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
    webDistDir: path.join(repoRoot, 'web', 'dist'),
  };
}
