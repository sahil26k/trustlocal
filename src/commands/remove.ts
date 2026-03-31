/**
 * `npx trustlocal remove`
 *
 * Removes everything trustlocal added:
 *  1. Read trustlocal.json
 *  2. Confirm with user
 *  3. Remove HTTPS injection from framework config files
 *  4. Remove NODE_EXTRA_CA_CERTS from .env
 *  5. Remove .trustlocal/ from .gitignore
 *  6. Delete .trustlocal/ directory (certs)
 *  7. Delete trustlocal.json
 */

import { readFile, writeFile, rm, unlink } from 'fs/promises';
import { join } from 'path';
import * as readline from 'readline';

import { logger } from '../utils/logger';
import { readConfig, CERT_DIR } from '../config/trustlocal';
import { INJECTION_MARKER as VITE_MARKER } from '../injectors/vite';
import { INJECTION_MARKER as NUXT_MARKER } from '../injectors/nuxt';

export interface RemoveOptions {
  yes?: boolean; // skip confirmation
}

async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`  ${question} `, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/**
 * Remove a trustlocal-injected block from a config file.
 * Finds the marker comment, counts braces to find the end of the block,
 * and removes the entire block.
 */
async function removeInjectionFromFile(filePath: string, marker: string): Promise<boolean> {
  let source: string;
  try {
    source = await readFile(filePath, 'utf-8');
  } catch {
    return false; // file doesn't exist, nothing to remove
  }

  if (!source.includes(marker)) return false;

  const markerIdx = source.indexOf(marker);
  // Find the newline before the marker line (start of preceding blank line or just before marker)
  const lineStart = source.lastIndexOf('\n', markerIdx - 1);
  const start = lineStart === -1 ? 0 : lineStart;

  // After the marker line, count braces to find end of injected block
  const markerLineEnd = source.indexOf('\n', markerIdx);
  if (markerLineEnd === -1) return false;
  let afterMarker = markerLineEnd + 1;

  let depth = 0;
  let foundOpen = false;
  let end = afterMarker;
  let i = afterMarker;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '{') { depth++; foundOpen = true; }
    else if (ch === '}') {
      depth--;
      if (foundOpen && depth === 0) {
        // move past the closing }, and newline
        const eol = source.indexOf('\n', i);
        end = eol === -1 ? source.length : eol + 1;
        break;
      }
    }
    i++;
  }

  const cleaned = source.slice(0, start) + source.slice(end);
  await writeFile(filePath, cleaned, 'utf-8');
  return true;
}

/** Remove NODE_EXTRA_CA_CERTS from .env */
async function removeFromEnv(envPath: string): Promise<boolean> {
  let content: string;
  try {
    content = await readFile(envPath, 'utf-8');
  } catch {
    return false;
  }

  if (!content.includes('NODE_EXTRA_CA_CERTS')) return false;

  // Remove the trustlocal marker comment + NODE_EXTRA_CA_CERTS line
  const cleaned = content
    .split('\n')
    .filter((line) => !line.includes('trustlocal') && !line.includes('NODE_EXTRA_CA_CERTS'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n'); // collapse multiple blank lines

  await writeFile(envPath, cleaned, 'utf-8');
  return true;
}

/** Remove .trustlocal/ from .gitignore */
async function removeFromGitignore(cwd: string): Promise<boolean> {
  const gitignorePath = join(cwd, '.gitignore');
  let content: string;
  try {
    content = await readFile(gitignorePath, 'utf-8');
  } catch {
    return false;
  }

  if (!content.includes(CERT_DIR)) return false;

  const cleaned = content
    .split('\n')
    .filter((line) => !line.includes(CERT_DIR) && !line.includes('trustlocal — local TLS'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  await writeFile(gitignorePath, cleaned, 'utf-8');
  return true;
}

export async function runRemove(options: RemoveOptions = {}): Promise<void> {
  const cwd = process.cwd();

  logger.title('trustlocal remove');

  // ── 1. Read trustlocal.json ───────────────────────────────────────────────
  const config = await readConfig(cwd);
  if (!config) {
    logger.error('trustlocal.json not found — nothing to remove.');
    process.exit(1);
  }

  logger.info(`Framework : ${config.framework}`);
  logger.info(`Cert dir  : ${config.certDir}`);
  logger.blank();

  // ── 2. Confirm ────────────────────────────────────────────────────────────
  if (!options.yes) {
    const answer = await prompt('Remove all trustlocal HTTPS config from this project? [y/N]');
    if (answer.toLowerCase() !== 'y') {
      logger.info('Aborted.');
      process.exit(0);
    }
  }

  // ── 3. Remove injection from framework config files ───────────────────────
  const viteStyleFrameworks = ['vite', 'astro', 'sveltekit', 'remix'];
  for (const configFile of config.configFiles) {
    const configPath = join(cwd, configFile);
    const marker = config.framework === 'nuxt' ? NUXT_MARKER : VITE_MARKER;

    if (viteStyleFrameworks.includes(config.framework) || config.framework === 'nuxt' || config.framework === 'nextjs' || config.framework === 'nginx') {
      const removed = await removeInjectionFromFile(configPath, marker);
      if (removed) {
        logger.success(`Removed HTTPS config from ${configFile}`);
      }
    }
  }

  // ── 4. Remove NODE_EXTRA_CA_CERTS from .env ───────────────────────────────
  const envRemoved = await removeFromEnv(join(cwd, '.env'));
  if (envRemoved) {
    logger.success('Removed NODE_EXTRA_CA_CERTS from .env');
  }

  // ── 5. Remove .trustlocal/ from .gitignore ────────────────────────────────
  const gitignoreUpdated = await removeFromGitignore(cwd);
  if (gitignoreUpdated) {
    logger.success('Removed .trustlocal/ from .gitignore');
  }

  // ── 6. Delete .trustlocal/ directory ─────────────────────────────────────
  try {
    await rm(join(cwd, config.certDir), { recursive: true, force: true });
    logger.success(`Deleted ${config.certDir}/ (certificates removed)`);
  } catch {
    logger.warn(`Could not delete ${config.certDir}/ — remove it manually.`);
  }

  // ── 7. Delete trustlocal.json ─────────────────────────────────────────────
  try {
    await unlink(join(cwd, 'trustlocal.json'));
    logger.success('Deleted trustlocal.json');
  } catch {
    logger.warn('Could not delete trustlocal.json — remove it manually.');
  }

  logger.blank();
  logger.success('trustlocal removed. Your project is back to HTTP.');
  logger.blank();
}
