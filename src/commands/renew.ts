/**
 * `npx trustlocal renew`
 *
 * Execution flow (per spec §5.3):
 *  1. Read trustlocal.json
 *  2. Check cert expiry — warn if > 30 days remaining (require --force)
 *  3. Delete old certs from .trustlocal/
 *  4. Generate fresh certs
 *  5. Print new expiry date
 *  (Config injection NOT repeated — cert file paths don't change)
 */

import { join } from 'path';

import { logger } from '../utils/logger';
import { readConfig } from '../config/trustlocal';
import { generateCerts, deleteCerts, getCertExpiry, CERT_FILENAME } from '../mkcert/generate';

export interface RenewOptions {
  force?: boolean;
}

const DAYS_WARN_THRESHOLD = 30;

export async function runRenew(options: RenewOptions = {}): Promise<void> {
  const cwd = process.cwd();

  logger.title('trustlocal renew');

  // ── 1. Read trustlocal.json ───────────────────────────────────────────────
  const config = await readConfig(cwd);
  if (!config) {
    logger.error('trustlocal.json not found.');
    logger.info('Run `npx trustlocal init` first.');
    process.exit(1);
  }

  // ── 2. Check cert expiry ──────────────────────────────────────────────────
  const certPath = join(cwd, config.certDir, CERT_FILENAME);
  const expiry = getCertExpiry(certPath);
  const now = new Date();
  const daysLeft = Math.floor((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  logger.info(`Current cert expires: ${expiry.toISOString().split('T')[0]} (${daysLeft} days remaining)`);

  if (daysLeft > DAYS_WARN_THRESHOLD && !options.force) {
    logger.warn(`Cert is still valid for ${daysLeft} days.`);
    logger.info('Use --force to renew anyway.');
    process.exit(0);
  }

  // ── 3. Delete old certs ───────────────────────────────────────────────────
  logger.step('Removing old certificates...');
  await deleteCerts(config.certDir, cwd);
  logger.success('Old certificates removed');

  // ── 4. Generate fresh certs ────────────────────────────────────────────────
  logger.step(`Generating new certificates for: ${config.domains.join(', ')}`);
  await generateCerts(config.certDir, config.domains, cwd);

  const newExpiry = getCertExpiry(certPath);
  logger.success(`Certificates renewed → ${config.certDir}/`);

  logger.blank();
  logger.success(`New cert expires: ${newExpiry.toISOString().split('T')[0]}`);
  logger.blank();
}
