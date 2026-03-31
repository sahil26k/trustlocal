/**
 * `npx trustlocal status`
 *
 * Execution flow (per spec §5.4):
 *  1. Read trustlocal.json — show error if missing
 *  2. Print: framework, domains, cert location, expiry, days until expiry
 *  3. Check if config injection is still present in framework config file
 *  4. Check if NODE_EXTRA_CA_CERTS is set in .env
 *  5. Check if .trustlocal/ is in .gitignore
 *  6. Print coloured status line for each check
 */

import { readFile, access } from 'fs/promises';
import { join } from 'path';
import chalk from 'chalk';

import { logger } from '../utils/logger';
import { readConfig } from '../config/trustlocal';
import { getCertExpiry, CERT_FILENAME } from '../mkcert/generate';
import { INJECTION_MARKER as NEXTJS_MARKER } from '../injectors/nextjs';
import { INJECTION_MARKER as VITE_MARKER } from '../injectors/vite';
import { INJECTION_MARKER as NUXT_MARKER } from '../injectors/nuxt';
import { INJECTION_MARKER as NGINX_MARKER } from '../injectors/nginx';
import { ENV_KEY } from '../injectors/express';
import { frameworkDisplayName } from '../detector/framework';

type StatusLevel = 'OK' | 'WARNING' | 'ERROR';

function statusLine(level: StatusLevel, label: string, detail: string): void {
  const icon = level === 'OK' ? chalk.green('✓') : level === 'WARNING' ? chalk.yellow('⚠') : chalk.red('✗');
  const color = level === 'OK' ? chalk.green : level === 'WARNING' ? chalk.yellow : chalk.red;
  console.log(`  ${icon}  ${label.padEnd(30)} ${color(detail)}`);
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function fileContains(p: string, text: string): Promise<boolean> {
  try {
    const content = await readFile(p, 'utf-8');
    return content.includes(text);
  } catch {
    return false;
  }
}

/** Get the injection marker for the given framework config. */
function getInjectionMarker(framework: string): string {
  if (framework === 'nextjs') return NEXTJS_MARKER;
  if (framework === 'vite') return VITE_MARKER;
  if (framework === 'astro') return VITE_MARKER;
  if (framework === 'sveltekit') return VITE_MARKER;
  if (framework === 'remix') return VITE_MARKER;
  if (framework === 'nuxt') return NUXT_MARKER;
  if (framework === 'nginx') return NGINX_MARKER;
  return 'trustlocal:https';
}

export async function runStatus(): Promise<void> {
  const cwd = process.cwd();

  logger.title('trustlocal status');

  // ── 1. Read trustlocal.json ───────────────────────────────────────────────
  const config = await readConfig(cwd);
  if (!config) {
    logger.error('trustlocal.json not found.');
    logger.info('Run `npx trustlocal init` first.');
    process.exit(1);
  }

  // ── 2. Print basic info ───────────────────────────────────────────────────
  logger.info(`Framework : ${frameworkDisplayName(config.framework)}`);
  logger.info(`Domains   : ${config.domains.join(', ')}`);
  logger.info(`Cert dir  : ${config.certDir}`);
  logger.blank();

  // ── Cert expiry ───────────────────────────────────────────────────────────
  const certPath = join(cwd, config.certDir, CERT_FILENAME);
  const certExists = await fileExists(certPath);

  if (!certExists) {
    statusLine('ERROR', 'Certificate file', 'Missing — run `npx trustlocal sync`');
  } else {
    const expiry = getCertExpiry(certPath);
    const now = new Date();
    const daysLeft = Math.floor((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    const expiryStr = `${expiry.toISOString().split('T')[0]} (${daysLeft} days)`;

    if (daysLeft < 0) {
      statusLine('ERROR', 'Certificate expiry', `EXPIRED ${expiryStr}`);
    } else if (daysLeft < 30) {
      statusLine('WARNING', 'Certificate expiry', `Expiring soon: ${expiryStr}`);
    } else {
      statusLine('OK', 'Certificate expiry', expiryStr);
    }
  }

  // ── 3. Config injection check ─────────────────────────────────────────────
  if (['express', 'fastify', 'nestjs', 'plain'].includes(config.framework)) {
    // These frameworks don't inject into a config file — they use .env
    statusLine('OK', 'Config injection', `N/A (${config.framework} — uses .env)`);
  } else {
    const configFile = config.configFiles[0];
    if (!configFile) {
      statusLine('WARNING', 'Config injection', 'No config file recorded');
    } else {
      const configPath = join(cwd, configFile);
      const marker = getInjectionMarker(config.framework);
      const hasInjection = await fileContains(configPath, marker);

      if (hasInjection) {
        statusLine('OK', 'Config injection', `Present in ${configFile}`);
      } else {
        statusLine('WARNING', 'Config injection', `Not found in ${configFile} — run sync`);
      }
    }
  }

  // ── 4. NODE_EXTRA_CA_CERTS in .env ────────────────────────────────────────
  const envPath = join(cwd, '.env');
  const hasEnvKey = await fileContains(envPath, ENV_KEY);
  if (hasEnvKey) {
    statusLine('OK', 'NODE_EXTRA_CA_CERTS', 'Set in .env');
  } else {
    statusLine('WARNING', 'NODE_EXTRA_CA_CERTS', 'Not set in .env');
  }

  // ── 5. .gitignore check ───────────────────────────────────────────────────
  const gitignorePath = join(cwd, '.gitignore');
  const gitignoreOk = await fileContains(gitignorePath, config.certDir);
  if (gitignoreOk) {
    statusLine('OK', '.gitignore', `${config.certDir}/ excluded`);
  } else {
    statusLine('ERROR', '.gitignore', `${config.certDir}/ is NOT in .gitignore — private keys may be committed!`);
  }

  logger.blank();
}
