/**
 * `npx trustlocal doctor`
 *
 * Comprehensive diagnostics — checks every component of the trustlocal setup
 * and suggests fixes for each problem found.
 */

import { readFile, access } from 'fs/promises';
import { join } from 'path';
import { execSync } from 'child_process';

import { logger } from '../utils/logger';
import { readConfig } from '../config/trustlocal';
import { checkMkcert } from '../mkcert/check';
import { getCertExpiry, CERT_FILENAME } from '../mkcert/generate';
import chalk from 'chalk';

type CheckLevel = 'OK' | 'WARNING' | 'ERROR' | 'INFO';

function checkLine(level: CheckLevel, label: string, detail: string, fix?: string): void {
  const icon =
    level === 'OK'      ? chalk.green('✓') :
    level === 'WARNING' ? chalk.yellow('⚠') :
    level === 'ERROR'   ? chalk.red('✗') :
    chalk.blue('ℹ');
  const color =
    level === 'OK'      ? chalk.green :
    level === 'WARNING' ? chalk.yellow :
    level === 'ERROR'   ? chalk.red :
    chalk.blue;

  console.log(`  ${icon}  ${label.padEnd(28)} ${color(detail)}`);
  if (fix) {
    console.log(`         ${' '.repeat(28)} ${chalk.dim('→ ' + fix)}`);
  }
}

async function fileExists(p: string): Promise<boolean> {
  try { await access(p); return true; } catch { return false; }
}

async function fileContains(p: string, text: string): Promise<boolean> {
  try {
    const content = await readFile(p, 'utf-8');
    return content.includes(text);
  } catch { return false; }
}

export async function runDoctor(): Promise<void> {
  const cwd = process.cwd();
  let issues = 0;

  logger.title('trustlocal doctor');
  logger.info('Checking your setup...');
  logger.blank();

  // ── 1. Node.js version ────────────────────────────────────────────────────
  const [major] = process.versions.node.split('.').map(Number);
  if ((major ?? 0) >= 18) {
    checkLine('OK', 'Node.js version', `v${process.versions.node}`);
  } else {
    checkLine('ERROR', 'Node.js version', `v${process.versions.node} (need >= 18)`,
      'Upgrade Node.js at https://nodejs.org');
    issues++;
  }

  // ── 2. mkcert installed ───────────────────────────────────────────────────
  const mkcertInfo = checkMkcert();
  if (mkcertInfo.installed) {
    checkLine('OK', 'mkcert installed', mkcertInfo.version ?? 'found');
  } else {
    checkLine('ERROR', 'mkcert installed', 'Not found',
      'Run `npx trustlocal init` to auto-install mkcert');
    issues++;
  }

  // ── 3. Local CA trusted ───────────────────────────────────────────────────
  if (mkcertInfo.installed && mkcertInfo.caRoot) {
    const caRootPem = join(mkcertInfo.caRoot, 'rootCA.pem');
    const caExists = await fileExists(caRootPem);
    if (caExists) {
      checkLine('OK', 'Local CA trusted', mkcertInfo.caRoot);
    } else {
      checkLine('WARNING', 'Local CA trusted', 'rootCA.pem not found',
        'Run `npx trustlocal init` or `mkcert -install` to register the local CA');
      issues++;
    }
  } else if (!mkcertInfo.installed) {
    checkLine('INFO', 'Local CA trusted', 'Cannot check (mkcert not installed)');
  }

  // ── 4. trustlocal.json ────────────────────────────────────────────────────
  const config = await readConfig(cwd);
  if (config) {
    checkLine('OK', 'trustlocal.json', `Framework: ${config.framework}, domains: ${config.domains.join(', ')}`);
  } else {
    checkLine('WARNING', 'trustlocal.json', 'Not found — project not initialised',
      'Run `npx trustlocal init` to set up HTTPS');
    issues++;
    // Can't check further without config
    logger.blank();
    printSummary(issues);
    return;
  }

  // ── 5. Certificate files ──────────────────────────────────────────────────
  const certPath = join(cwd, config.certDir, CERT_FILENAME);
  const keyPath = join(cwd, config.certDir, 'localhost-key.pem');
  const certExists = await fileExists(certPath);
  const keyExists = await fileExists(keyPath);

  if (certExists && keyExists) {
    checkLine('OK', 'Certificate files', `Found in ${config.certDir}/`);
  } else {
    checkLine('ERROR', 'Certificate files', 'Missing',
      'Run `npx trustlocal sync` to regenerate certificates');
    issues++;
  }

  // ── 6. Certificate expiry ─────────────────────────────────────────────────
  if (certExists) {
    try {
      const expiry = getCertExpiry(certPath);
      const now = new Date();
      const daysLeft = Math.floor((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const expiryStr = `${expiry.toISOString().split('T')[0]} (${daysLeft} days)`;

      if (daysLeft < 0) {
        checkLine('ERROR', 'Certificate expiry', `EXPIRED ${expiryStr}`,
          'Run `npx trustlocal renew` to regenerate certificates');
        issues++;
      } else if (daysLeft < 30) {
        checkLine('WARNING', 'Certificate expiry', `Expiring soon: ${expiryStr}`,
          'Run `npx trustlocal renew` to renew certificates');
        issues++;
      } else {
        checkLine('OK', 'Certificate expiry', expiryStr);
      }
    } catch {
      checkLine('WARNING', 'Certificate expiry', 'Could not read expiry date');
    }
  }

  // ── 7. Config injection ───────────────────────────────────────────────────
  const noInjectionFrameworks = ['express', 'fastify', 'nestjs', 'plain'];
  if (noInjectionFrameworks.includes(config.framework)) {
    checkLine('OK', 'Config injection', `N/A for ${config.framework} — uses .env`);
  } else {
    const configFile = config.configFiles[0];
    if (!configFile) {
      checkLine('WARNING', 'Config injection', 'No config file recorded',
        'Run `npx trustlocal sync` to re-inject config');
      issues++;
    } else {
      const hasMarker = await fileContains(join(cwd, configFile), '// trustlocal:https');
      if (hasMarker) {
        checkLine('OK', 'Config injection', `Present in ${configFile}`);
      } else {
        checkLine('WARNING', 'Config injection', `Not found in ${configFile}`,
          'Run `npx trustlocal sync` to re-inject HTTPS config');
        issues++;
      }
    }
  }

  // ── 8. NODE_EXTRA_CA_CERTS ────────────────────────────────────────────────
  const hasEnvKey = await fileContains(join(cwd, '.env'), 'NODE_EXTRA_CA_CERTS');
  if (hasEnvKey) {
    checkLine('OK', 'NODE_EXTRA_CA_CERTS', 'Set in .env');
  } else {
    checkLine('WARNING', 'NODE_EXTRA_CA_CERTS', 'Not set in .env',
      'Run `npx trustlocal sync` to add NODE_EXTRA_CA_CERTS to .env');
    issues++;
  }

  // ── 9. .gitignore ─────────────────────────────────────────────────────────
  const gitignoreOk = await fileContains(join(cwd, '.gitignore'), config.certDir);
  if (gitignoreOk) {
    checkLine('OK', '.gitignore', `${config.certDir}/ excluded`);
  } else {
    checkLine('ERROR', '.gitignore', `${config.certDir}/ is NOT excluded — private keys may be committed!`,
      'Add `.trustlocal/` to your .gitignore immediately');
    issues++;
  }

  // ── 10. openssl availability (optional) ───────────────────────────────────
  try {
    execSync('openssl version', { stdio: 'pipe', encoding: 'utf-8' });
    checkLine('OK', 'openssl', 'Available');
  } catch {
    checkLine('INFO', 'openssl', 'Not found (cert expiry parsing may be limited)');
  }

  logger.blank();
  printSummary(issues);
}

function printSummary(issues: number): void {
  if (issues === 0) {
    logger.success('All checks passed! Your HTTPS setup is healthy.');
  } else {
    logger.warn(`${issues} issue${issues === 1 ? '' : 's'} found. Follow the suggestions above to fix them.`);
  }
  logger.blank();
}
