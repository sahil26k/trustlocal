/**
 * Express / Node injector
 *
 * Does NOT modify server.js — too risky, too variable.
 * Instead:
 *  1. Sets NODE_EXTRA_CA_CERTS in .env (pointing to mkcert's rootCA.pem)
 *  2. Prints a code snippet showing how to add HTTPS to the server
 */

import { readFile, writeFile } from 'fs/promises';
import { logger } from '../utils/logger';

export const ENV_KEY = 'NODE_EXTRA_CA_CERTS';
export const INJECTION_MARKER = '# trustlocal:NODE_EXTRA_CA_CERTS';

/**
 * Ensure NODE_EXTRA_CA_CERTS is present in the .env file.
 * Creates the file if it doesn't exist.
 * Idempotent.
 *
 * @param envPath   Absolute path to the .env file
 * @param caRootPem Absolute path to the mkcert rootCA.pem (from `mkcert -CAROOT`)
 */
export async function injectExpress(envPath: string, caRootPem: string): Promise<boolean> {
  let content = '';

  try {
    content = await readFile(envPath, 'utf-8');
  } catch {
    // .env doesn't exist — we'll create it
  }

  // Idempotency check
  if (content.includes(INJECTION_MARKER) || content.includes(`${ENV_KEY}=`)) {
    return false; // already configured
  }

  const line = `${INJECTION_MARKER}\n${ENV_KEY}=${caRootPem}\n`;
  const newContent = content ? `${content.trimEnd()}\n\n${line}` : line;

  await writeFile(envPath, newContent, 'utf-8');
  return true;
}

/** Print the manual HTTPS server snippet to the terminal. */
export function printExpressSnippet(certDir: string): void {
  logger.blank();
  logger.info('Add HTTPS to your Express/Node server:');
  logger.blank();
  logger.info("  const https = require('https');");
  logger.info("  const fs    = require('fs');");
  logger.info('');
  logger.info('  const server = https.createServer({');
  logger.info(`    key:  fs.readFileSync('${certDir}/localhost-key.pem'),`);
  logger.info(`    cert: fs.readFileSync('${certDir}/localhost.pem'),`);
  logger.info('  }, app);');
  logger.info('');
  logger.info('  server.listen(443);');
  logger.blank();
}
