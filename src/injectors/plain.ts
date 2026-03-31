/**
 * Plain fallback injector
 *
 * When no supported framework is detected:
 *  - Places certs in .trustlocal/
 *  - Prints cert paths and a short manual-wiring guide
 *  - Still writes trustlocal.json so teammates can run `sync`
 */

import { logger } from '../utils/logger';

export const CERT_DIR = '.trustlocal';

/** Print usage instructions for the plain fallback. */
export function printPlainInstructions(certDir: string = CERT_DIR): void {
  logger.blank();
  logger.info('Certificates have been placed in:');
  logger.info(`  ${certDir}/localhost.pem       — certificate`);
  logger.info(`  ${certDir}/localhost-key.pem   — private key`);
  logger.blank();
  logger.info('Wire them into your server manually. Example (Node https module):');
  logger.blank();
  logger.info("  const https = require('https');");
  logger.info("  const fs    = require('fs');");
  logger.info('');
  logger.info('  https.createServer({');
  logger.info(`    key:  fs.readFileSync('${certDir}/localhost-key.pem'),`);
  logger.info(`    cert: fs.readFileSync('${certDir}/localhost.pem'),`);
  logger.info('  }, app).listen(443);');
  logger.blank();
  logger.info('For NODE_EXTRA_CA_CERTS add this to your .env:');
  logger.info('  NODE_EXTRA_CA_CERTS=<output of: mkcert -CAROOT>/rootCA.pem');
  logger.blank();
}
