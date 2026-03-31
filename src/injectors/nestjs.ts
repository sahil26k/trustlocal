/**
 * NestJS injector
 * Does NOT modify main.ts — too risky.
 * Sets NODE_EXTRA_CA_CERTS in .env and prints a code snippet.
 */
import { readFile, writeFile } from 'fs/promises';
import { logger } from '../utils/logger';

export const ENV_KEY = 'NODE_EXTRA_CA_CERTS';
export const INJECTION_MARKER = '# trustlocal:NODE_EXTRA_CA_CERTS';

export async function injectNestjs(envPath: string, caRootPem: string): Promise<boolean> {
  let content = '';
  try {
    content = await readFile(envPath, 'utf-8');
  } catch { /* .env doesn't exist */ }

  if (content.includes(INJECTION_MARKER) || content.includes(`${ENV_KEY}=`)) {
    return false;
  }

  const line = `${INJECTION_MARKER}\n${ENV_KEY}=${caRootPem}\n`;
  const newContent = content ? `${content.trimEnd()}\n\n${line}` : line;
  await writeFile(envPath, newContent, 'utf-8');
  return true;
}

export function printNestjsSnippet(certDir: string): void {
  logger.blank();
  logger.info('Add HTTPS to your NestJS app (src/main.ts):');
  logger.blank();
  logger.info("  import * as fs from 'fs';");
  logger.info('');
  logger.info('  const httpsOptions = {');
  logger.info(`    key:  fs.readFileSync('${certDir}/localhost-key.pem'),`);
  logger.info(`    cert: fs.readFileSync('${certDir}/localhost.pem'),`);
  logger.info('  };');
  logger.blank();
  logger.info('  const app = await NestFactory.create(AppModule, { httpsOptions });');
  logger.blank();
}
