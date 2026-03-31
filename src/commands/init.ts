/**
 * `npx trustlocal init`
 *
 * Full execution flow (per spec §5.1):
 *  1. Check Node version >= 18
 *  2. Check if trustlocal.json already exists (require --force to continue)
 *  3. Check / install mkcert
 *  4. Run mkcert -install
 *  5. Detect framework
 *  6. Prompt user to confirm / override
 *  7. Collect domains
 *  8. Create .trustlocal/ and generate certs
 *  9. Backup + inject HTTPS config
 * 10. Add NODE_EXTRA_CA_CERTS to .env
 * 11. Add .trustlocal/ to .gitignore
 * 12. Write trustlocal.json
 * 13. Print success summary
 */

import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import * as readline from 'readline';

import { logger } from '../utils/logger';
import { detectFramework, frameworkDisplayName, type Framework } from '../detector/framework';
import { checkMkcert } from '../mkcert/check';
import { installMkcert } from '../mkcert/install';
import { generateCerts, installCA, getCertExpiry, CERT_FILENAME } from '../mkcert/generate';
import { readConfig, writeConfig, buildConfig, CERT_DIR } from '../config/trustlocal';
import { injectNextjs } from '../injectors/nextjs';
import { injectVite } from '../injectors/vite';
import { injectAstro } from '../injectors/astro';
import { injectNuxt } from '../injectors/nuxt';
import { injectExpress, printExpressSnippet } from '../injectors/express';
import { injectFastify, printFastifySnippet } from '../injectors/fastify';
import { injectNestjs, printNestjsSnippet } from '../injectors/nestjs';
import { injectNginx } from '../injectors/nginx';
import { printPlainInstructions } from '../injectors/plain';
import { getMkcertCARoot } from '../mkcert/check';

export interface InitOptions {
  domains?: string[];
  force?: boolean;
  dryRun?: boolean;
}

/** Prompt the user with a question and return their answer. */
async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`  ${question} `, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** Collect extra .local domains from .env file */
async function collectEnvDomains(cwd: string): Promise<string[]> {
  try {
    const content = await readFile(join(cwd, '.env'), 'utf-8');
    const matches = content.matchAll(/(?:HOST|DOMAIN|URL)[^=]*=\s*([a-zA-Z0-9.-]+\.local)/g);
    return [...matches].map((m) => m[1]);
  } catch {
    return [];
  }
}

/** Add a path to .gitignore if not already present. */
async function ensureGitignore(cwd: string, entry: string): Promise<void> {
  const gitignorePath = join(cwd, '.gitignore');
  let content = '';
  try {
    content = await readFile(gitignorePath, 'utf-8');
  } catch {
    // File doesn't exist — create it
  }

  if (content.includes(entry)) return;

  const newContent = content
    ? `${content.trimEnd()}\n\n# trustlocal — local TLS certs (never commit private keys)\n${entry}/\n`
    : `# trustlocal — local TLS certs (never commit private keys)\n${entry}/\n`;

  await writeFile(gitignorePath, newContent, 'utf-8');
}

/** Add NODE_EXTRA_CA_CERTS to .env */
async function ensureNodeExtraCA(cwd: string, caRootPem: string): Promise<void> {
  const envPath = join(cwd, '.env');
  let content = '';
  try {
    content = await readFile(envPath, 'utf-8');
  } catch {
    // File doesn't exist
  }

  if (content.includes('NODE_EXTRA_CA_CERTS')) return;

  const line = `\n# trustlocal — allow Node.js to trust the local CA\nNODE_EXTRA_CA_CERTS=${caRootPem}\n`;
  await writeFile(envPath, content + line, 'utf-8');
}

/** Run the appropriate injector for the detected framework. */
async function runInjector(
  framework: Framework,
  configFile: string | undefined,
  cwd: string,
  caRootPem: string
): Promise<void> {
  switch (framework) {
    case 'nextjs': {
      const configPath = join(cwd, configFile ?? 'next.config.js');
      const result = await injectNextjs(configPath);
      if (result.alreadyConfigured) {
        logger.warn('HTTPS already configured in Next.js config — skipping injection.');
      } else {
        logger.success(`Config updated${result.created ? ' (new file created)' : ''}`);
      }
      break;
    }
    case 'vite': {
      const configPath = join(cwd, configFile ?? 'vite.config.ts');
      const result = await injectVite(configPath);
      if (result.alreadyConfigured) {
        logger.warn('HTTPS already configured in Vite config — skipping injection.');
      } else {
        logger.success(`Config updated${result.created ? ' (new file created)' : ''}`);
      }
      break;
    }
    case 'astro': {
      const configPath = join(cwd, configFile ?? 'astro.config.mjs');
      const result = await injectAstro(configPath);
      if (result.alreadyConfigured) logger.warn('HTTPS already configured in Astro config — skipping injection.');
      else logger.success(`Config updated${result.created ? ' (new file created)' : ''}`);
      break;
    }
    case 'sveltekit':
    case 'remix': {
      const defaultConfig = 'vite.config.ts';
      const configPath = join(cwd, configFile ?? defaultConfig);
      const result = await injectVite(configPath);
      if (result.alreadyConfigured) logger.warn('HTTPS already configured in Vite config — skipping injection.');
      else logger.success(`Config updated${result.created ? ' (new file created)' : ''}`);
      break;
    }
    case 'nuxt': {
      const configPath = join(cwd, configFile ?? 'nuxt.config.ts');
      const result = await injectNuxt(configPath);
      if (result.alreadyConfigured) logger.warn('HTTPS already configured in Nuxt config — skipping injection.');
      else logger.success(`Config updated${result.created ? ' (new file created)' : ''}`);
      break;
    }
    case 'fastify': {
      const envPath = join(cwd, '.env');
      await injectFastify(envPath, caRootPem);
      logger.success('NODE_EXTRA_CA_CERTS set in .env');
      printFastifySnippet(CERT_DIR);
      break;
    }
    case 'nestjs': {
      const envPath = join(cwd, '.env');
      await injectNestjs(envPath, caRootPem);
      logger.success('NODE_EXTRA_CA_CERTS set in .env');
      printNestjsSnippet(CERT_DIR);
      break;
    }
    case 'express': {
      const envPath = join(cwd, '.env');
      await injectExpress(envPath, caRootPem);
      logger.success('NODE_EXTRA_CA_CERTS set in .env');
      printExpressSnippet(CERT_DIR);
      break;
    }
    case 'nginx': {
      const configPath = join(cwd, configFile ?? 'nginx.conf');
      const result = await injectNginx(configPath);
      if (result.alreadyConfigured) {
        logger.warn('HTTPS already configured in nginx.conf — skipping injection.');
      } else {
        logger.success('nginx.conf updated');
      }
      break;
    }
    case 'plain': {
      printPlainInstructions(CERT_DIR);
      break;
    }
  }
}

export async function runInit(options: InitOptions = {}): Promise<void> {
  const cwd = process.cwd();

  logger.title('trustlocal init');

  // ── 1. Node version check ─────────────────────────────────────────────────
  const [major] = process.versions.node.split('.').map(Number);
  if ((major ?? 0) < 18) {
    logger.error(`Node.js 18+ is required. You are running ${process.versions.node}.`);
    process.exit(1);
  }

  // ── 2. Existing trustlocal.json ────────────────────────────────────────────
  const existing = await readConfig(cwd);
  if (existing && !options.force) {
    logger.warn('trustlocal.json already exists in this project.');
    logger.info('Run with --force to re-initialise, or use `npx trustlocal sync` instead.');
    process.exit(0);
  }

  // ── 3. Check / install mkcert ──────────────────────────────────────────────
  logger.step('Checking mkcert...');
  const mkcertInfo = checkMkcert();
  if (!mkcertInfo.installed) {
    logger.warn('mkcert not found — attempting auto-install...');
    await installMkcert();
  } else {
    logger.success(`mkcert ${mkcertInfo.version ?? ''} found`);
  }

  // ── 4. mkcert -install (register local CA) ────────────────────────────────
  logger.step('Installing local CA (may prompt for sudo)...');
  if (!options.dryRun) {
    installCA();
  }
  logger.success('Local CA registered');

  // ── 5. Detect framework ────────────────────────────────────────────────────
  logger.step('Detecting framework...');
  let detection = await detectFramework(cwd);
  logger.success(`Detected: ${frameworkDisplayName(detection.framework)}${detection.configFile ? ` (${detection.configFile})` : ''}`);

  // ── 6. Confirm / override ─────────────────────────────────────────────────
  if (!options.dryRun) {
    const answer = await prompt(
      `Use ${frameworkDisplayName(detection.framework)}? [Y/n/override]`
    );
    if (answer.toLowerCase() === 'n') {
      logger.info('Aborting. Run again to retry.');
      process.exit(0);
    }
    const overrides: Record<string, Framework> = {
      nextjs: 'nextjs', next: 'nextjs',
      vite: 'vite',
      astro: 'astro',
      sveltekit: 'sveltekit', svelte: 'sveltekit',
      nuxt: 'nuxt',
      remix: 'remix',
      fastify: 'fastify',
      nestjs: 'nestjs', nest: 'nestjs',
      express: 'express', node: 'express',
      nginx: 'nginx',
      plain: 'plain',
    };
    if (answer && answer.toLowerCase() !== 'y' && overrides[answer.toLowerCase()]) {
      detection = { framework: overrides[answer.toLowerCase()] as Framework };
      logger.info(`Using ${frameworkDisplayName(detection.framework)}`);
    }
  }

  // ── 7. Collect domains ─────────────────────────────────────────────────────
  const envDomains = await collectEnvDomains(cwd);
  const extraDomains = options.domains ?? [];
  const domains = ['localhost', '127.0.0.1', ...envDomains, ...extraDomains].filter(
    (d, i, arr) => arr.indexOf(d) === i
  );
  logger.step(`Generating certificates for: ${domains.join(', ')}`);

  // ── 8. Create .trustlocal/ and generate certs ─────────────────────────────
  //    .gitignore must be updated BEFORE writing cert files (per spec)
  logger.step('Updating .gitignore...');
  if (!options.dryRun) {
    await ensureGitignore(cwd, CERT_DIR);
  }
  logger.success(`.trustlocal/ added to .gitignore`);

  if (!options.dryRun) {
    await generateCerts(CERT_DIR, domains, cwd);
  }
  logger.success(`Certificates generated → ${CERT_DIR}/`);

  // ── 9. Inject HTTPS config ────────────────────────────────────────────────
  logger.step(`Injecting HTTPS config into ${detection.configFile ?? detection.framework}...`);
  const caRootPem = mkcertInfo.caRoot
    ? `${mkcertInfo.caRoot}/rootCA.pem`
    : `${getMkcertCARoot()}/rootCA.pem`;

  if (!options.dryRun) {
    await runInjector(detection.framework, detection.configFile, cwd, caRootPem);
  } else {
    logger.success('Config updated (dry-run)');
  }

  // ── 10. NODE_EXTRA_CA_CERTS in .env ──────────────────────────────────────
  logger.step('Updating .env...');
  if (!options.dryRun) {
    await ensureNodeExtraCA(cwd, caRootPem);
  }
  logger.success('NODE_EXTRA_CA_CERTS set');

  // ── 12. Write trustlocal.json ─────────────────────────────────────────────
  const config = buildConfig({
    framework: detection.framework,
    domains,
    certDir: CERT_DIR,
    configFiles: detection.configFile ? [detection.configFile] : [],
  });
  if (!options.dryRun) {
    await writeConfig(cwd, config);
  }

  // ── 13. Success summary ────────────────────────────────────────────────────
  const certPath = join(cwd, CERT_DIR, CERT_FILENAME);
  const expiry = await (async () => {
    if (options.dryRun) return new Date(Date.now() + 2 * 365 * 24 * 3600 * 1000);
    try {
      return getCertExpiry(certPath);
    } catch {
      return new Date(Date.now() + 2 * 365 * 24 * 3600 * 1000);
    }
  })();

  logger.blank();
  logger.success('HTTPS is ready.');
  logger.info('Start your dev server and open https://localhost on your configured port.');
  logger.blank();
  logger.info('Teammates: run  npx trustlocal sync  to get HTTPS on their machines.');
  logger.info(`Cert expires: ${expiry.toISOString().split('T')[0]}`);
  logger.blank();
}
