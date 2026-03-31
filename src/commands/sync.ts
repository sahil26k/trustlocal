/**
 * `npx trustlocal sync`
 *
 * Execution flow (per spec §5.2):
 *  1. Read trustlocal.json — exit with error if not found
 *  2. Run mkcert -install on this machine
 *  3. Regenerate certs for the same domains into .trustlocal/
 *  4. Re-inject config (idempotent)
 *  5. Set NODE_EXTRA_CA_CERTS in .env
 *  6. Print success message
 */

import { writeFile, readFile } from 'fs/promises';
import { join } from 'path';

import { logger } from '../utils/logger';
import { readConfig } from '../config/trustlocal';
import { checkMkcert, getMkcertCARoot } from '../mkcert/check';
import { installMkcert } from '../mkcert/install';
import { generateCerts, installCA } from '../mkcert/generate';
import { injectNextjs } from '../injectors/nextjs';
import { injectVite } from '../injectors/vite';
import { injectAstro } from '../injectors/astro';
import { injectNuxt } from '../injectors/nuxt';
import { injectExpress, printExpressSnippet } from '../injectors/express';
import { injectFastify, printFastifySnippet } from '../injectors/fastify';
import { injectNestjs, printNestjsSnippet } from '../injectors/nestjs';
import { injectNginx } from '../injectors/nginx';
import { printPlainInstructions } from '../injectors/plain';
import type { Framework } from '../detector/framework';

async function ensureNodeExtraCA(cwd: string, caRootPem: string): Promise<void> {
  const envPath = join(cwd, '.env');
  let content = '';
  try {
    content = await readFile(envPath, 'utf-8');
  } catch {
    // file missing — create it
  }
  if (content.includes('NODE_EXTRA_CA_CERTS')) return;
  const line = `\n# trustlocal — allow Node.js to trust the local CA\nNODE_EXTRA_CA_CERTS=${caRootPem}\n`;
  await writeFile(envPath, content + line, 'utf-8');
}

async function runInjector(
  framework: Framework,
  configFile: string | undefined,
  cwd: string,
  caRootPem: string
): Promise<void> {
  switch (framework) {
    case 'nextjs': {
      const result = await injectNextjs(join(cwd, configFile ?? 'next.config.js'));
      if (!result.alreadyConfigured) logger.success('Next.js config updated');
      break;
    }
    case 'vite': {
      const result = await injectVite(join(cwd, configFile ?? 'vite.config.ts'));
      if (!result.alreadyConfigured) logger.success('Vite config updated');
      break;
    }
    case 'astro': {
      const result = await injectAstro(join(cwd, configFile ?? 'astro.config.mjs'));
      if (!result.alreadyConfigured) logger.success('Astro config updated');
      break;
    }
    case 'sveltekit':
    case 'remix': {
      const result = await injectVite(join(cwd, configFile ?? 'vite.config.ts'));
      if (!result.alreadyConfigured) logger.success('Vite config updated');
      break;
    }
    case 'nuxt': {
      const result = await injectNuxt(join(cwd, configFile ?? 'nuxt.config.ts'));
      if (!result.alreadyConfigured) logger.success('Nuxt config updated');
      break;
    }
    case 'fastify':
      await injectFastify(join(cwd, '.env'), caRootPem);
      logger.success('NODE_EXTRA_CA_CERTS set in .env');
      printFastifySnippet('.trustlocal');
      break;
    case 'nestjs':
      await injectNestjs(join(cwd, '.env'), caRootPem);
      logger.success('NODE_EXTRA_CA_CERTS set in .env');
      printNestjsSnippet('.trustlocal');
      break;
    case 'express':
      await injectExpress(join(cwd, '.env'), caRootPem);
      logger.success('NODE_EXTRA_CA_CERTS set in .env');
      printExpressSnippet('.trustlocal');
      break;
    case 'nginx': {
      const result = await injectNginx(join(cwd, configFile ?? 'nginx.conf'));
      if (!result.alreadyConfigured) logger.success('nginx.conf updated');
      break;
    }
    case 'plain':
      printPlainInstructions('.trustlocal');
      break;
  }
}

export async function runSync(): Promise<void> {
  const cwd = process.cwd();

  logger.title('trustlocal sync');

  // ── 1. Read trustlocal.json ───────────────────────────────────────────────
  const config = await readConfig(cwd);
  if (!config) {
    logger.error('trustlocal.json not found.');
    logger.info('Run `npx trustlocal init` first to set up HTTPS for this project.');
    process.exit(1);
  }

  // ── 2. Check / install mkcert ─────────────────────────────────────────────
  logger.step('Checking mkcert...');
  const mkcertInfo = checkMkcert();
  if (!mkcertInfo.installed) {
    logger.warn('mkcert not found — attempting auto-install...');
    await installMkcert();
  } else {
    logger.success(`mkcert ${mkcertInfo.version ?? ''} found`);
  }

  logger.step('Installing local CA (may prompt for sudo)...');
  installCA();
  logger.success('Local CA registered');

  // ── 3. Regenerate certs ────────────────────────────────────────────────────
  logger.step(`Generating certificates for: ${config.domains.join(', ')}`);
  await generateCerts(config.certDir, config.domains, cwd);
  logger.success(`Certificates generated → ${config.certDir}/`);

  // ── 4. Re-inject config (idempotent) ──────────────────────────────────────
  logger.step('Checking framework config...');
  const caRootPem = `${getMkcertCARoot()}/rootCA.pem`;
  await runInjector(config.framework, config.configFiles[0], cwd, caRootPem);
  logger.success('Config verified');

  // ── 5. NODE_EXTRA_CA_CERTS ────────────────────────────────────────────────
  logger.step('Updating .env...');
  await ensureNodeExtraCA(cwd, caRootPem);
  logger.success('NODE_EXTRA_CA_CERTS set');

  logger.blank();
  logger.success('Done! HTTPS is ready on this machine.');
  logger.blank();
}
